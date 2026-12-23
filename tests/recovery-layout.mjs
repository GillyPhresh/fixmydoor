import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { paymentPage } from "../server/service-pay-page.ts";
const app = express();
app.use(express.static("dist/public"));
app.use((req, res) => res.sendFile(resolve("dist/public/index.html")));
const server = app.listen(0, "127.0.0.1");
await new Promise(r => server.once("listening", r));
const base = "http://127.0.0.1:" + server.address().port;
const dir = process.env.FMD_PREVIEW_DIR;
if (dir) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const entry = {
    id: "sample",
    name: "Demo customer",
    phone: "5145550100",
    number: "INV-SAMPLE-0159",
    email: "demo@example.invalid",
    when: new Date().toISOString(),
    total: 15900,
    due: 15900,
    eligible: true,
    mail: true,
    attempts: [],
    history: [{ action: "completion", at: new Date().toISOString() }],
    notices: [],
  };
  await page.route("**/*", r => {
    const { origin, pathname: p } = new URL(r.request().url());
    if (origin !== base) return r.abort();
    if (p === "/api/pay-service") {
      if (r.request().method() === "GET")
        return r.fulfill({
          contentType: "text/html",
          body: paymentPage("test"),
        });
      const body = r.request().postDataJSON();
      assert.ok(!body.pay);
      return r.fulfill({
        json: {
          number: "INV-DEMO",
          total: 29900,
          due: 29900,
          deposit: 7475,
          paid: 0,
          canPay: true,
          request: body.assistance,
        },
      });
    }
    if (!p.startsWith("/api/")) return r.continue();
    const json =
      p === "/api/auth/status"
        ? {
            authenticated: true,
            manager: { name: "Demo Manager", role: "CEO", initials: "DM" },
          }
        : p === "/api/admin/recovery"
          ? {
              policy: { limit: 200, enabled: true, percent: 25 },
              rows: [entry],
            }
          : p.endsWith("alerts")
            ? { ids: [] }
            : {};
    return r.fulfill({ json });
  });
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 850 });
    async function check(name) {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        name
      );
      if (dir)
        await page.screenshot({
          path: dir + "/" + name + width + ".png",
          fullPage: true,
        });
      console.log(name, width);
    }
    await page.goto(base + "/admin?tab=recovery");
    await page.getByText("Collection options & history").click();
    await page.getByText("Approve on completion").waitFor();
    await check("recovery");
    await page.goto(base + "/api/pay-service#demo");
    await page.getByText(/Pay deposit/).waitFor();
    await check("customer");
    await page.getByText("Request payment help").click();
    await page.getByText(/request is with our team/).waitFor();
  }
  assert.deepEqual(errors, []);
} finally {
  server.closeAllConnections();
  server.close();
  await browser.close();
}
