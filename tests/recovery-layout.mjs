import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { paymentPage } from "../server/service-pay-page.ts";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvoiceSheet } from "../shared/InvoiceSheet.tsx";
import { registerCommercial } from "../server/commercial.ts";
const app = express();
registerCommercial(app, (_, res) => res.sendStatus(401));
const bill = {
  customerName: "Alex Sample",
  number: "INV-2026-0123",
  description: "Front door repair",
  status: "PARTIALLY_PAID",
  issuedAt: "2026-12-21T18:00:00Z",
  dueOn: "2030-01-05",
  totalCents: 29900,
  paidCents: 7475,
  subtotalCents: 29900,
  lines: JSON.stringify([
    {
      description: "Door alignment and hinge repair",
      quantity: 1,
      unitCents: 24900,
    },
    { description: "Replacement hinges", quantity: 2, unitCents: 2500 },
  ]),
};
const malicious = renderToStaticMarkup(
  React.createElement(InvoiceSheet, {
    bill: { ...bill, customerName: "<svg onload=alert()>", lines: "invalid" },
    pay: "javascript:void(0)",
  })
);
assert.ok(!malicious.includes("<svg") && !malicious.includes("javascript:"));
for (const status of ["DRAFT", "VOIDED", "PAID"]) {
  const view = renderToStaticMarkup(React.createElement(InvoiceSheet, {
    bill: { ...bill, status, paidCents: status === "PAID" ? bill.totalCents : 0 },
    pay: "/api/pay-service#sample",
  }));
  assert.doesNotMatch(view, /fi-action|pay-service/);
  assert.equal(view.includes('data-state="paid"'), status === "PAID");
}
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
    if (p === "/api/invoice-view") {
      if (r.request().method() === "GET") return r.continue();
      assert.equal(r.request().postDataJSON().token, "test");
      return r.fulfill({
        contentType: "text/html",
        body: renderToStaticMarkup(
          React.createElement(InvoiceSheet, {
            bill,
            pay: "/api/pay-service#demo",
            fr: r.request().headers()["x-invoice-language"] === "fr",
          })
        ),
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
    await page.getByRole("button", { name: "Payment settings" }).click();
    await page.getByText("Example · $300 visit").waitFor();
    await page.getByLabel(/Deposit on/).selectOption("30");
    await page.getByText("$90.00", { exact: true }).waitFor();
    await check("settings");
    await page.getByText("Undo changes").click();
    await page.getByText("$75.00", { exact: true }).waitFor();
    await page.goto(base + "/api/invoice-view#test");
    await page.locator(".fi-sheet").waitFor();
    assert.equal(new URL(page.url()).hash, "");
    assert.match(await page.locator(".fi-head").innerText(), /224.25/);
    assert.equal(await page.locator(".fi-top").evaluate(el => getComputedStyle(el).borderBottomWidth), "4px");
    assert.ok(await page.locator(".fi-brand img").evaluate(el => el.naturalWidth > 0));
    await check("invoice");
    await page.locator("#lang").click();
    await page.locator(".fi-sheet[lang=fr]").waitFor();
    await check("facture");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".fi-action").isVisible(), false);
    if (dir && width === 1366) await check("print");
    await page.emulateMedia({ media: "screen" });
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
