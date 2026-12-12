import data from "../shared/data/canada-fsa-centroids.json";

type FsaPoint = { province: string; x: number; y: number };
const points = data.records as Record<string, FsaPoint>;

export function fsaPoint(province: string, fsa: string) {
  const point = points[fsa.trim().toUpperCase()];
  return point?.province === province.trim().toUpperCase() ? point : null;
}

/** Straight-line distance between 2021 census FSA representative points. */
export function fsaDistanceKm(
  fromFsa: string,
  fromProvince: string,
  toFsa: string,
  toProvince: string
) {
  const from = fsaPoint(fromProvince, fromFsa);
  const to = fsaPoint(toProvince, toFsa);
  if (!from || !to) return null;
  // EPSG:3347 is a metre-based Canada Lambert projection. FSA points are
  // deliberately coarse; this ranks service-area proximity, not drive time.
  return Math.hypot(from.x - to.x, from.y - to.y) / 1000;
}
