import assert from "node:assert/strict";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  stat,
  readdir,
} from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = "http://127.0.0.1:" + (process.env.FMD_APEX_PORT || "4186");
const link = base + "/entrance.html";
const mode = process.argv[2] || "verify";
const output = process.env.FMD_APEX_ARTIFACTS;
assert.ok(
  output &&
    !resolve(output).toLowerCase().startsWith(process.cwd().toLowerCase()),
  "Choose an artifact directory outside the checkout"
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const report = { checks: [], measurements: [], consoleErrors: [] };
const screen = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
async function context(kind, options = {}) {
  const mobile = kind === "mobile";
  const c = await browser.newContext({
    viewport: screen[kind],
    hasTouch: mobile,
    isMobile: mobile,
    serviceWorkers: "block",
    ...options,
  });
  c.setDefaultTimeout(30000);
  await c.route("**/*", r =>
    new URL(r.request().url()).origin === base ? r.continue() : r.abort()
  );
  await c.addInitScript(() => {
    for (const [key, value] of [
      ["fixmydoor-cookie-choice-v2", "denied"],
      ["fixmydoor-human-check-v2", "verified"],
      ["fixmydoor-push-choice-v1", "denied"],
    ])
      localStorage.setItem(key, value);
  });
  return c;
}
async function pageFor(c) {
  const p = await c.newPage();
  p.on("pageerror", e => report.consoleErrors.push(e.message));
  assert.equal(
    (await p.goto(link, { waitUntil: "domcontentloaded" })).status(),
    200
  );
  await p.locator("#ax-book").waitFor();
  await p.evaluate(() => document.fonts.ready);
  return p;
}
async function settle(p, view, opened) {
  await p.waitForFunction(
    ([v, angle]) => {
      const el = document.querySelector(".ax-canvas");
      return (
        el?.dataset.view === v &&
        Math.abs(Number(el.dataset.angle) - angle) < 0.015
      );
    },
    [view, opened ? 1.39 : 0.035],
    { timeout: 45000 }
  );
}
async function plates(kind) {
  const c = await context(kind);
  const p = await pageFor(c);
  if (kind === "mobile") {
    await p.locator(".ax-door-button").tap();
    await p.locator(".ax-door-button").tap();
  }
  await settle(p, "entry", false);
  await p.addStyleTag({
    content:
      ".ax-scene-shell:after,.ax-cinematic-caption,.ax-scene-label{visibility:hidden!important}",
  });
  for (const plate of ["entry", "open", "hardware", "interior"]) {
    if (plate === "open")
      await p.locator(".ax-door-button").evaluate(e => e.click());
    if (plate === "hardware" || plate === "interior") {
      await p
        .locator(".ax-rail button")
        .nth(plate === "hardware" ? 1 : 2)
        .evaluate(e => e.click());
    }
    await settle(
      p,
      plate === "open" ? "entry" : plate,
      ["open", "interior"].includes(plate)
    );
    await p.waitForTimeout(1600);
    const frame = await p.locator(".ax-canvas").screenshot();
    const name = (kind === "mobile" ? "m-" : "") + plate + ".webp";
    await sharp(frame)
      .webp({ quality: 86 })
      .toFile(join("client/public/apex", name));
    await copyFile(
      join("client/public/apex", name),
      join("dist/public/apex", name)
    );
    console.log("Rendered", name);
  }
  await c.close();
}
async function recordViewport(c, p, kind) {
  // CDP supplies real composited browser frames. Trim long idle holds for the owner's short review.
  const session = await c.newCDPSession(p),
    frames = [];
  session.on("Page.screencastFrame", event => {
    void session
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => {});
    const time = event.metadata.timestamp;
    if (!frames.length || time - frames.at(-1).time >= 1 / 20)
      frames.push({ time, image: Buffer.from(event.data, "base64") });
  });
  await session.send("Page.startScreencast", {
    format: "jpeg",
    quality: 78,
    maxWidth: kind === "mobile" ? 390 : 1120,
    maxHeight: kind === "mobile" ? 844 : 700,
    everyNthFrame: 1,
  });
  return async () => {
    await session.send("Page.stopScreencast");
    await session.detach();
    assert.ok(frames.length > 12, "Live motion must produce distinct frames");
    const root = resolve(dirname(chromium.executablePath()), "../..");
    const ffDir = (await readdir(root))
      .filter(n => n.startsWith("ffmpeg-"))
      .sort()
      .at(-1);
    const tool =
      process.env.FMD_FFMPEG ||
      join(
        root,
        ffDir,
        process.platform === "win32"
          ? "ffmpeg-win64.exe"
          : process.platform === "darwin"
            ? "ffmpeg-mac"
            : "ffmpeg-linux"
      );
    const dest = join(output, kind + "-walkthrough.webm");
    const encoder = spawn(
      tool,
      [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-c:v",
        "mjpeg",
        "-r",
        "16",
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libvpx-vp9",
        "-deadline",
        "realtime",
        "-cpu-used",
        "8",
        "-threads",
        "2",
        "-b:v",
        "1000k",
        dest,
      ],
      { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] }
    );
    const finished = once(encoder, "close");
    const durations = frames.map((f, i) =>
      i + 1 < frames.length ? Math.min(0.45, frames[i + 1].time - f.time) : 0.65
    );
    const length = durations.reduce((a, b) => a + b, 0),
      scale = Math.min(1, 24 / length);
    let seconds = 0,
      count = 0;
    for (let i = 0; i < frames.length; i++) {
      seconds += durations[i] * scale;
      while (count < Math.round(seconds * 16)) {
        if (!encoder.stdin.write(frames[i].image))
          await once(encoder.stdin, "drain");
        count++;
      }
    }
    encoder.stdin.end();
    assert.equal((await finished)[0], 0);
    assert.ok((await stat(dest)).size > 35000);
    console.log(
      kind,
      "screen recording",
      frames.length,
      "captured frames,",
      count / 16,
      "seconds"
    );
  };
}
async function record(kind) {
  const c = await context(kind);
  const p = await pageFor(c);
  const finishVideo = await recordViewport(c, p, kind);
  const mobile = kind === "mobile";
  const btn = p.locator(".ax-door-button");
  if (!mobile) {
    await settle(p, "entry", false);
    const box = await p.locator(".ax-canvas").boundingBox();
    await p.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.45, {
      steps: 14,
    });
    await p.mouse.move(box.x + box.width * 0.76, box.y + box.height * 0.53, {
      steps: 22,
    });
  }
  await p.screenshot({ path: join(output, kind + "-entrance.png") });
  const press = async loc => (mobile ? loc.tap() : loc.click());
  await press(btn);
  await settle(p, "entry", true);
  await p.waitForTimeout(350);
  await p.screenshot({ path: join(output, kind + "-open.png") });
  await press(p.locator(".ax-rail button").nth(1));
  await settle(p, "hardware", false);
  await p.waitForTimeout(650);
  await press(p.locator(".ax-rail button").nth(2));
  await settle(p, "interior", true);
  await p.waitForTimeout(650);
  await press(p.locator(".ax-rail button").nth(0));
  await settle(p, "entry", false);
  await p.evaluate(() => window.scrollTo({ top: 200, behavior: "smooth" }));
  await p.waitForFunction(
    () => Number(document.querySelector(".ax-canvas")?.dataset.angle) > 0.15
  );
  await p
    .locator("#ax-services")
    .evaluate(el => el.scrollIntoView({ behavior: "smooth" }));
  await p.waitForTimeout(750);
  await press(p.locator(".ax-disclosure h3 button").nth(2));
  await p.waitForTimeout(400);
  await p.screenshot({ path: join(output, kind + "-services.png") });
  console.log(
    kind,
    "rendered entrance, open leaf, material details and service directory"
  );
  await press(
    p
      .locator(".ax-disclosure")
      .nth(2)
      .getByRole("link", { name: "Request this service" })
  );
  await p.locator("#booking-form input[name=name]").waitFor();
  await p
    .locator("#booking-form [role=combobox]")
    .getByText("Furniture Repairs", { exact: true })
    .waitFor();
  assert.equal(new URL(p.url()).searchParams.get("book"), "furniture-repair");
  await finishVideo();
  await p.close();
  await c.close();
  report.checks.push(
    kind +
      " real 3D opening, camera views, scroll hinge and service-specific booking"
  );
}
async function accessibility() {
  const c = await context("mobile", { reducedMotion: "reduce" });
  const p = await pageFor(c);
  await p.keyboard.press("Tab");
  assert.equal(await p.locator(":focus").getAttribute("class"), "ax-skip");
  await p.keyboard.press("Enter");
  assert.equal(await p.locator(":focus").getAttribute("id"), "ax-book");
  await p.locator(".ax-menu-button").click();
  await p.keyboard.press("Escape");
  assert.equal(
    await p.locator(".ax-menu-button").getAttribute("aria-expanded"),
    "false"
  );
  if (process.env.FMD_AXE_PATH) {
    // Inject locally without permitting provider requests or relaxing the application's CSP.
    const audit = await p.evaluateHandle(
      (await readFile(process.env.FMD_AXE_PATH, "utf8")) + "; window.axe"
    );
    const violations = await audit.evaluate(async axe =>
      (
        await axe.run(document.querySelector(".ax"), {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) }))
    );
    assert.deepEqual(violations, []);
    report.checks.push("Automated axe WCAG A/AA scan");
  }
  for (const language of ["en", "fr"]) {
    if (language === "fr")
      await p.getByRole("button", { name: "Français" }).click();
    for (const width of [320, 360, 390, 430, 600, 768, 1024, 1440, 1680]) {
      await p.setViewportSize({ width, height: 844 });
      assert.ok(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll(".ax h1,.ax a,.ax button")]
              .filter(
                e => e.offsetWidth > 0 && !e.classList.contains("ax-skip")
              )
              .every(e => {
                const r = e.getBoundingClientRect();
                return r.right <= innerWidth + 1 && r.left >= -1;
              })
        ),
        language + " overflow at " + width
      );
    }
  }
  await p.locator(".ax-door-button").click();
  assert.equal(await p.locator("canvas").count(), 0);
  await p.waitForFunction(() => {
    const i = document.querySelector(".ax-stage img");
    return (
      i.complete && i.naturalWidth > 0 && i.currentSrc.endsWith("open.webp")
    );
  });
  await p.locator(".ax-remote").click();
  await p.waitForFunction(
    () => document.activeElement?.getAttribute("name") === "name"
  );
  await p
    .locator("#booking-form [role=combobox]")
    .first()
    .getByText(/Remote consultation|Consultation à distance/i)
    .waitFor();
  report.checks.push(
    "English/French layouts at nine widths, keyboard, reduced motion, remote consultation form"
  );
  await c.close();
  const fallback = await context("desktop");
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes("webgl") ? null : original.call(this, type, ...args);
    };
  });
  const q = await pageFor(fallback);
  await q.locator(".ax-door-button").click();
  await q.waitForTimeout(1100);
  assert.equal(await q.locator("canvas").count(), 0);
  await q.waitForFunction(
    () => document.querySelector(".ax-stage img").naturalWidth > 0
  );
  await q.locator("#ax-book").click();
  await q.waitForFunction(
    () => document.activeElement?.getAttribute("name") === "name"
  );
  report.checks.push("Unavailable WebGL render fallback and primary booking");
  await fallback.close();
  const noScript = await context("mobile", { javaScriptEnabled: false });
  const staticPage = await noScript.newPage();
  assert.equal((await staticPage.goto(link)).status(), 200);
  assert.equal(
    await staticPage.locator("#ax-book").getAttribute("href"),
    "/#booking-form"
  );
  await staticPage.locator("#ax-title").waitFor();
  report.checks.push(
    "Pre-rendered service link and heading available before JavaScript"
  );
  await noScript.close();
}
async function measure() {
  const c = await context("mobile", { deviceScaleFactor: 2 });
  const p = await c.newPage();
  const session = await c.newCDPSession(p);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 1600000 / 8,
    uploadThroughput: 750000 / 8,
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.addInitScript(() => {
    const m = (window.apexTimings = {
      lcp: 0,
      cls: 0,
      slowestObservedInteraction: 0,
    });
    for (const type of ["largest-contentful-paint", "layout-shift", "event"])
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (type === "largest-contentful-paint") m.lcp = e.startTime;
          if (type === "layout-shift" && !e.hadRecentInput) m.cls += e.value;
          if (type === "event" && e.interactionId)
            m.slowestObservedInteraction = Math.max(
              m.slowestObservedInteraction,
              e.duration
            );
        }
      }).observe({
        type,
        buffered: true,
        ...(type === "event" ? { durationThreshold: 16 } : {}),
      });
  });
  await p.goto(link, { waitUntil: "load" });
  await p.locator(".ax-stage img").evaluate(i => i.decode());
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1000);
  await p.locator(".ax-menu-button").tap();
  await p.locator(".ax-menu-button").tap();
  await p.locator(".ax-door-button").tap();
  await settle(p, "entry", true);
  await p.waitForTimeout(500);
  report.measurements.push({
    profile:
      "390x844; DPR 2; CPU 4x; 1.6/0.75 Mbps; 150ms latency; loopback, external requests blocked",
    ...(await p.evaluate(() => window.apexTimings)),
  });
  await c.close();
}
try {
  if (mode === "plates") {
    for (const k of Object.keys(screen)) await plates(k);
  } else {
    if (mode === "verify" || mode === "record")
      for (const k of Object.keys(screen)) await record(k);
    if (mode === "verify" || mode === "accessibility") await accessibility();
    if (mode === "verify" || mode === "measure") {
      for (let run = 0; run < 3; run++) await measure();
    }
    assert.deepEqual(report.consoleErrors, []);
  }
} finally {
  await browser.close();
  if (mode !== "plates") {
    await writeFile(
      join(output, mode === "verify" ? "verification.json" : mode + ".json"),
      JSON.stringify(report, null, 2)
    );
    console.log(JSON.stringify(report));
  }
}
