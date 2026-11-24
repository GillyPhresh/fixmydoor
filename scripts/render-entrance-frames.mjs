// Export the authored camera path from WebGL. Inputs are local model geometry and material maps.
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";

const origin = "http://127.0.0.1:" + (process.env.FMD_APEX_PORT || "4186");
const media = resolve("client/entrance-media");
const plates = resolve("client/public/apex");
await mkdir(media, { recursive: true });
const bundle = await build({
  stdin: {
    contents: `
    import { DefaultLoadingManager } from "three";
    import { mountEntrance } from "./client/src/components/apex/renderer";
    const ready = new Promise(r => DefaultLoadingManager.onLoad = r);
    const scene = mountEntrance(document.body, () => { throw Error("WebGL context lost during export"); });
    ready.then(() => requestAnimationFrame(() => window.capture = t => scene.capturePose(t)));
  `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  minify: true,
});
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const layouts = process.argv.includes("--desktop") ? [false] : [false, true];
  for (const phone of layouts) {
    const width = phone ? 480 : 736,
      height = phone ? 460 : 512;
    const p = await browser.newPage({ viewport: { width, height } });
    await p.route("**/*", r => {
      const { origin: remote, pathname } = new URL(r.request().url());
      if (remote !== origin) return r.abort();
      if (pathname === "/capture")
        return r.fulfill({
          contentType: "text/html",
          body: '<style>*{margin:0}body{width:100vw;height:100vh}</style><script defer src="/capture.js"></script>',
        });
      if (pathname === "/capture.js")
        return r.fulfill({
          contentType: "text/javascript",
          body: bundle.outputFiles[0].text,
        });
      if (/^\/apex\/[\w-]+\.webp$/.test(pathname))
        return r.fulfill({ path: join(plates, pathname.split("/").at(-1)) });
      return r.abort();
    });
    p.on("pageerror", e => console.error("Export page:", e.message));
    await p.goto(origin + "/capture", { waitUntil: "commit" });
    await p.waitForFunction(() => typeof window.capture === "function");
    const stops = new Map([
      [0, "entry"],
      [24, "hardware"],
      [64, "open"],
      [96, "interior"],
    ]);
    let tiles = [];
    for (let i = 0; i <= 96; i++) {
      const data = await p.evaluate(frame => window.capture(frame / 96), i);
      const pixels = Buffer.from(data.split(",")[1], "base64");
      if (stops.has(i)) {
        const filename = (phone ? "m-" : "") + stops.get(i) + ".webp";
        await sharp(pixels)
          .webp({ quality: 88 })
          .toFile(join(plates, filename));
      }
      const k = i % 8;
      tiles.push({
        input: pixels,
        left: (k % 4) * width,
        top: Math.floor(k / 4) * height,
      });
      if (k === 7 || i === 96) {
        const filename =
          (phone ? "rail-" : "wide-") + Math.floor(i / 8) + ".webp";
        await sharp({
          create: {
            width: width * 4,
            height: height * 2,
            channels: 3,
            background: "#211d18",
          },
        })
          .composite(tiles)
          .webp({ quality: 79, effort: 4 })
          .toFile(join(media, filename));
        tiles = [];
        console.log("Rendered", filename);
      }
    }
    await p.close();
  }
} finally {
  await browser.close();
}
