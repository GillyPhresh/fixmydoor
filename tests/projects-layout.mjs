import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const out = "test-results/gallery";
mkdirSync(out, { recursive: true });
const app = express();
app.use(express.static("dist/public"));
app.use((req, res) => res.sendFile(resolve("dist/public/index.html")));
const server = app.listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch();
try {
  for (const width of [390, 1366, 320, 768]) {
    const page = await browser.newPage({
      viewport: { width, height: 850 },
      serviceWorkers: "block",
      hasTouch: width < 800,
      isMobile: width < 800,
    });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() =>
      localStorage.setItem("fixmydoor-language", "en")
    );
    let published = false;
    await page.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin !== base) return r.abort();
      if (u.pathname === "/api/content" && u.search) {
        assert.equal(u.searchParams.get("category"), "projectGallery");
        if (!published) return r.fulfill({ status: 503, body: "Unavailable" });
        const photo = {
          title: "Sample cabinet",
          category: "projectGallery",
          image: "/service-photography/door-repair-hero.webp",
          active: true,
        };
        return r.fulfill({
          json: {
            items: [photo, { ...photo, title: "Hidden", active: false }],
          },
        });
      }
      if (u.pathname.startsWith("/api/")) return r.fulfill({ json: [] });
      return r.continue();
    });
    await page.goto(base + "/#before-after");
    await page.locator(".pg-tile").first().waitFor();
    assert.equal(await page.locator(".pg-tile").count(), 6);
    assert.equal(await page.locator("#before-after").count(), 0);
    await page.locator(".pg img").evaluateAll(imgs =>
      Promise.all(
        imgs.map(i => {
          i.loading = "eager";
          return i.decode();
        })
      )
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width
    );
    await page.screenshot({ path: out + "/gallery" + width + ".png" });
    await page.locator(".pg-cover").click();
    await page.getByLabel("Next photo").click();
    await page.keyboard.press("ArrowLeft");
    await page.locator("dialog[open]").waitFor();
    await page.screenshot({ path: out + "/viewer" + width + ".png" });
    assert.equal(
      await page
        .locator(".pg-modal")
        .evaluate(el => el.scrollWidth <= el.clientWidth + 1),
      true
    );
    await page.keyboard.press("Escape");
    await page
      .locator(".pg-tools")
      .getByText("Furniture", { exact: true })
      .click();
    assert.equal(await page.locator(".pg-tile").count(), 2);
    await page.locator(".pg-tile").first().click();
    await page.locator(".pg-modal a").click();
    await page.locator(".fd-book-choices").first().waitFor();
    published = true;
    await page.goto(base + "/about");
    await page.getByText("View project gallery", { exact: true }).click();
    await page.waitForURL(base + "/projects");
    await page.getByText("Sample cabinet", { exact: true }).waitFor();
    assert.equal(await page.getByText("Hidden", { exact: true }).count(), 0);
    await page
      .locator("header button")
      .filter({ hasText: /^FR$/i })
      .first()
      .click();
    await page.getByRole("heading", { name: "Nos réalisations" }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width
    );
    assert.deepEqual(errors, []);
    console.log("Gallery passed", width);
    await page.close();
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
