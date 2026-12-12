import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const endpoint = new URL(
  "https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Digital_boundary_files/MapServer/14/query"
);
for (const [key, value] of Object.entries({
  where: "1=1",
  outFields: "CFSAUID,PRUID",
  returnGeometry: "true",
  outSR: "3347",
  maxAllowableOffset: "1000",
  geometryPrecision: "0",
  resultRecordCount: "6000",
  f: "json",
})) endpoint.searchParams.set(key, value);

const response = await fetch(endpoint, { signal: AbortSignal.timeout(90_000) });
if (!response.ok) throw new Error(`Statistics Canada returned HTTP ${response.status}`);
const layer = await response.json();
if (layer.error) throw new Error(`Statistics Canada query failed: ${layer.error.message}`);
if (layer.spatialReference?.wkid !== 3347 || !Array.isArray(layer.features)) {
  throw new Error("Unexpected Statistics Canada FSA response");
}

function centroid(rings) {
  let weightedX = 0;
  let weightedY = 0;
  let signedArea2 = 0;
  for (const ring of rings) {
    let ringArea2 = 0;
    let ringX = 0;
    let ringY = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % ring.length];
      const cross = x1 * y2 - x2 * y1;
      ringArea2 += cross;
      ringX += (x1 + x2) * cross;
      ringY += (y1 + y2) * cross;
    }
    if (Math.abs(ringArea2) < 1) continue;
    weightedX += (ringX / (3 * ringArea2)) * ringArea2;
    weightedY += (ringY / (3 * ringArea2)) * ringArea2;
    signedArea2 += ringArea2;
  }
  if (Math.abs(signedArea2) < 1) return null;
  return [Math.round(weightedX / signedArea2), Math.round(weightedY / signedArea2)];
}

const provinceById = {
  "10": "NL", "11": "PE", "12": "NS", "13": "NB", "24": "QC",
  "35": "ON", "46": "MB", "47": "SK", "48": "AB", "59": "BC",
  "60": "YT", "61": "NT", "62": "NU",
};
const result = {};
for (const feature of layer.features) {
  const fsa = String(feature.attributes?.CFSAUID || "").toUpperCase();
  const province = provinceById[String(feature.attributes?.PRUID || "")];
  const point = centroid(feature.geometry?.rings || []);
  if (!/^[A-Z][0-9][A-Z]$/.test(fsa) || !province || !point) continue;
  result[fsa] = { province, x: point[0], y: point[1] };
}
if (Object.keys(result).length < 1500 || layer.exceededTransferLimit) {
  throw new Error(`Incomplete FSA data (${Object.keys(result).length} records)`);
}

const destination = resolve(root, "shared/data/canada-fsa-centroids.json");
await mkdir(dirname(destination), { recursive: true });
await writeFile(
  destination,
  JSON.stringify({
    source: "Statistics Canada 2021 Census Forward Sortation Area Boundary File, layer lfsa000a21s_e",
    sourceUrl: "https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Digital_boundary_files/MapServer/14",
    licence: "Statistics Canada Open Licence",
    spatialReference: "EPSG:3347",
    simplifiedForMatchingMetres: 1000,
    records: result,
  }) + "\n"
);
console.log(`Wrote ${Object.keys(result).length} FSA representative points to ${destination}`);
