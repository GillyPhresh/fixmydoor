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
    if (req.path === "/api/stats")
      return res.json({ recentBookings: [], recentReminderBookings: [] });
    if (req.path === "/api/bookings")
      return res.json({ bookings: [], total: 0, totalPages: 1 });
    if (req.path === "/api/reviews") return res.json({ reviews: [] });
    return res.status(503).json({ error: "Offline fixture" });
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
  for (const width of [360, 1366]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      isMobile: width < 600,
      hasTouch: width < 600,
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
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(30000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, r => r.abort());
    await page.goto(base + "/admin?tab=recovery", {
      waitUntil: "domcontentloaded",
    });
    await page.locator(".mg-body").waitFor();
    if (width < 600) {
      await page.locator(".mg-bar button[aria-label='Open menu']").tap();
      await page.locator("dialog[open] .mg-brand").tap();
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
      await page.waitForURL(base + "/admin");
    }
    const items = await page
      .locator(".mg-rail a")
      .evaluateAll(as => [
        ...new Set(
          as
            .map(a => a.getAttribute("href"))
            .filter(h => h.startsWith("/admin"))
        ),
      ]);
    assert.ok(items.length >= 25);
    let documents = 0;
    page.on("request", r => {
      if (r.resourceType() === "document") documents++;
    });
    for (const target of items) {
      if (page.url() === base + target) continue;
      if (width < 600)
        await page.locator(".mg-bar button[aria-label='Open menu']").tap();
      const a = page
        .locator(
          (width < 600 ? "dialog[open]" : ".mg-rail") +
            ' a:not(.mg-brand)[href="' +
            target +
            '"]'
        )
        .first();
      if (width < 600) await a.tap();
      else await a.click();
      await page.waitForURL(base + target, { waitUntil: "commit" });
      await page.locator(".mg-body").waitFor();
      await page.waitForTimeout(240);
      const info = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.querySelector(".mg-body")?.innerText.slice(0, 35),
      ]);
      console.log(width, target, ...info);
      if (target.includes("action=password")) {
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "hidden" });
      }
      if (info[0] > width) errors.push("overflow " + target);
      if (errors.length) console.log(errors.at(-1));
    }
    assert.equal(documents, 0);
    for (const path of [
      "/",
      "/services",
      "/services/door-repair",
      "/services/furniture",
      "/services/commercial",
      "/services/property-care",
      "/services/home-repairs",
      "/services/remote",
      "/contact",
      "/about",
      "/faq",
      "/coverage",
      "/technician-application",
      "/portal/login",
      "/privacy-policy",
      "/terms-and-conditions",
      "/request-a-repair",
    ]) {
      await page.goto(base + path, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () =>
          document.body.innerText.trim().length > 65 &&
          !document.body.innerText.startsWith("Loading FixMyDoor")
      );
      await page.waitForTimeout(220);
      const size = await page.evaluate(
        () => document.documentElement.scrollWidth
      );
      console.log(width, path, size);
      if (size > width) errors.push("overflow " + path);
    }
    console.log("issues", errors);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
