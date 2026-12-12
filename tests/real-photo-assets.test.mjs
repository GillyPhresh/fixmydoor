import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

const root = path.resolve("client/public/service-photography");
const slugs = [
  "business-contracts",
  "commercial-services",
  "door-installation",
  "door-repair",
  "furniture-assembly",
  "furniture-repair",
  "hardware-parts",
  "home-repairs",
  "property-maintenance",
  "recurring-maintenance",
  "remote-consultations",
  "service-areas",
  "technician-network",
  "technician-recruitment",
];
const variants = {
  hero: [1920, 1080],
  card: [960, 720],
  mobile: [760, 960],
};

test("all licensed service photos are present as optimized responsive WebP crops", async () => {
  for (const slug of slugs) {
    for (const [variant, [width, height]] of Object.entries(variants)) {
      const file = path.join(root, `${slug}-${variant}.webp`);
      const info = await stat(file);
      const image = await sharp(file).metadata();
      assert.ok(info.size > 1000, `${path.basename(file)} should contain image data`);
      assert.equal(image.format, "webp", `${path.basename(file)} should be WebP`);
      assert.equal(image.width, width, `${path.basename(file)} width`);
      assert.equal(image.height, height, `${path.basename(file)} height`);
    }
  }
});

test("the official app icon variants use the kit mark at their advertised sizes", async () => {
  for (const size of [32, 48, 72, 96, 128, 180, 192, 512]) {
    const file = path.resolve(`client/public/icons/fixmydoor-app-${size}.png`);
    const image = await sharp(file).metadata();
    assert.equal(image.format, "png");
    assert.equal(image.width, size);
    assert.equal(image.height, size);
  }
});
