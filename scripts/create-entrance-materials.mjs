// Original, deterministic albedo textures. Run from the repository root.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
const dir = "client/public/apex";
await mkdir(dir, { recursive: true });
let seed = 307;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
function field(cols, rows) {
  const grid = Float32Array.from({ length: cols * rows }, random);
  const sample = (x, y) =>
    grid[(((y % rows) + rows) % rows) * cols + (((x % cols) + cols) % cols)];
  const ease = t => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * cols,
      y = v * rows,
      i = Math.floor(x),
      j = Math.floor(y);
    const a = ease(x - i),
      b = ease(y - j);
    return (
      (sample(i, j) * (1 - a) + sample(i + 1, j) * a) * (1 - b) +
      (sample(i, j + 1) * (1 - a) + sample(i + 1, j + 1) * a) * b
    );
  };
}
const broad = field(12, 7),
  fibres = field(325, 8),
  narrow = field(81, 3);
const stone = field(50, 125),
  wisps = field(5, 38),
  pores = field(235, 370);
for (const material of ["walnut", "travertine", "basalt"]) {
  const width = 640,
    height = 896,
    data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const warp =
        u + Math.sin(v * 6.283 + u * 5) * 0.018 + (broad(u, v) - 0.5) * 0.031;
      const grain = fibres(warp, v),
        ribbon = narrow(warp, v);
      const s = stone(u, v),
        vein = wisps(u, v + (broad(u, v) - 0.5) * 0.035),
        pin = pores(u, v);
      let color;
      if (material === "walnut") {
        const annual = Math.sin(6.283 * (warp * 22 + ribbon * 0.9));
        const t =
          (grain - 0.5) * 37 +
          (ribbon - 0.5) * 42 +
          annual * 8 -
          Math.max(0, annual - 0.72) * 48 +
          (random() - 0.5) * 12;
        color = [137 + t, 82 + t * 0.76, 48 + t * 0.53];
      } else if (material === "travertine") {
        const t =
          (s - 0.5) * 25 +
          (vein - 0.5) * 32 +
          (broad(u, v) - 0.5) * 17 -
          Math.max(0, pin - 0.71) * 170 +
          (random() - 0.5) * 20;
        color = [187 + t, 172 + t * 0.97, 147 + t * 0.9];
      } else {
        const t = (s - 0.5) * 13 + (vein - 0.5) * 8 + (random() - 0.5) * 22;
        color = [74 + t, 72 + t, 69 + t];
      }
      for (let channel = 0; channel < 3; channel++)
        data[(y * width + x) * 3 + channel] = Math.round(color[channel]);
    }
  await sharp(data, { raw: { width, height, channels: 3 } })
    .webp({ quality: 85 })
    .toFile(dir + "/" + material + ".webp");
}
