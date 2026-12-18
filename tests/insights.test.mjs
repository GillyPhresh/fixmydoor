import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../server/insights.ts";
import fs from "node:fs";
import vm from "node:vm";
test("Monthly request cohort uses Toronto time and keeps net collections independent", () => {
  const row = {
    createdAt: new Date("2026-02-01T04:59Z"),
    serviceProvince: "QC",
    repairType: "door-repair",
    status: "COMPLETED",
    customerId: "a",
  };
  const invoice = { quote: { booking: { serviceProvince: "ON" } } };
  const report = summarize(
    "2026-01",
    [
      row,
      { ...row, status: "CANCELLED" },
      { ...row, createdAt: new Date("2026-02-01T05:00Z") },
    ],
    [
      { invoice, cents: 800 },
      { invoice, cents: -200 },
      { invoice: { quote: { booking: null } }, cents: 70 },
    ]
  );
  assert.deepEqual(
    [report.requests, report.completed, report.cancelled, report.repeat],
    [2, 1, 1, 1]
  );
  assert.deepEqual(
    report.regions.map(r => r.net),
    [0, 600, 70]
  );
  assert.equal(report.services[0].count, 2);
});
test("Private routes and authorized downloads bypass offline storage", () => {
  const handlers = {};
  const self = {
    location: { origin: "https://example.test" },
    addEventListener: (k, v) => (handlers[k] = v),
  };
  vm.runInNewContext(fs.readFileSync("client/public/sw.js", "utf8"), {
    self,
    URL,
  });
  for (const path of [
    "/portal",
    "/portal/recover?token=x",
    "/admin",
    "/track/private",
    "/api/bookings",
    "/assets/secure.js",
  ]) {
    handlers.fetch({
      request: {
        url: self.location.origin + path,
        method: "GET",
        mode: "navigate",
        headers: { has: () => path.startsWith("/assets") },
      },
      respondWith: () => assert.fail(path),
    });
  }
});
test("App shortcuts stay in their respective scopes", () => {
  for (const file of ["manifest", "portal-manifest", "admin-manifest"]) {
    const m = JSON.parse(
      fs.readFileSync("client/public/" + file + ".json", "utf8")
    );
    for (const item of m.shortcuts) assert.ok(item.url.startsWith(m.scope));
  }
});
