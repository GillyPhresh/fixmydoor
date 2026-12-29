import express from "express";
import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const app = express();
const delay = () => new Promise(r => setTimeout(r, 150));
app.use(async (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    await delay();
    if (req.path === "/api/auth/status")
      return res.json({
        authenticated: true,
        manager: { name: "Demo Manager", role: "CEO", initials: "DM" },
      });
    if (req.path === "/api/admin/recovery")
      return res.json({
        policy: { limit: 200, enabled: true, percent: 25 },
        rows: [],
      });
    if (req.path.endsWith("alerts")) return res.json({ ids: [] });
    if (req.path === "/api/google-reviews") return res.json({ reviews: [] });
    return res.json([]);
  }
  if (req.headers.accept?.includes("text/html")) await delay();
  next();
});
app.use(
  express.static(process.env.SPEED_DIST || "dist/public", {
    maxAge: "1h",
    setHeaders(res, path) {
      if (path.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
    },
  })
);
app.use((req, res) =>
  res
    .set("Cache-Control", "no-store")
    .sendFile(resolve(process.env.SPEED_DIST || "dist/public", "index.html"))
);
const server = app.listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch();
const mode = process.argv[2] || "after";
mkdirSync("test-results/speed", { recursive: true });
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(45000);
    await page.addInitScript(() => {
      for (const [k, v] of Object.entries({
        language: "en",
        "cookie-choice-v2": "denied",
        "human-check-v2": "verified",
        "push-offer-v1": "dismissed",
      }))
        localStorage.setItem("fixmydoor-" + k, v);
    });
    const errors = [];
    page.on("pageerror", e => console.log(e.message) || errors.push(e.message));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, r => r.abort());
    let docs = 0,
      auth = 0;
    page.on("request", r => {
      if (r.resourceType() === "document") docs++;
      if (r.url().endsWith("/api/auth/status")) auth++;
    });
    for (const [start, target, selector] of [
      ["/", "/request-a-repair", "form"],
      [
        "/admin?tab=recovery",
        "/admin?tab=recovery&settings=1",
        "text=Example · $300 visit",
      ],
    ]) {
      await page.goto(base + start, { waitUntil: "domcontentloaded" });
      if (start === "/")
        await page
          .locator(".fd-mobile-dock, .fd-hot")
          .first()
          .waitFor({ state: "attached" });
      const link = page.locator('a[href="' + target + '"]:visible').first();
      if (start !== "/") {
        await page
          .getByRole("button", { name: "Payment settings" })
          .first()
          .waitFor();
        if (width === 390) await page.getByLabel("Open menu").first().click();
      }
      await link.waitFor();
      await link.click({ trial: true });
      await page.waitForTimeout(350);
      docs = auth = 0;
      const t = Date.now();
      await link.click();
      await page.waitForURL(base + target, { waitUntil: "commit" });
      await page.locator(selector).first().waitFor({ state: "visible" });
      console.log(
        mode,
        width,
        target,
        Date.now() - t,
        "ms",
        docs,
        "documents",
        auth,
        "auth checks",
        errors
      );
      await page.screenshot({
        path:
          "test-results/speed/" +
          mode +
          width +
          (start === "/" ? "booking" : "admin") +
          ".png",
      });
      if (mode === "after") {
        assert.equal(docs, 0);
        assert.equal(auth, start === "/" ? 0 : 1);
      }
      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL(base + start, { waitUntil: "commit" });
      if (start === "/") await page.locator(".fd-front").waitFor();
      else {
        await page
          .getByRole("button", { name: "Payment settings" })
          .first()
          .waitFor();
        await page
          .getByText("Example · $300 visit")
          .waitFor({ state: "hidden" });
      }
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
