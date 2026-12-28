import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

export async function verifyRemoteConsultationBrowser(base, trackingUrl, phase) {
  assert.ok(["scheduled", "completed"].includes(phase));
  assert.equal(new URL(trackingUrl).origin, base);
  const browser = await chromium.launch({ headless: true });
  const previewDir = process.env.FMD_PREVIEWS;
  if (previewDir) mkdirSync(previewDir, { recursive: true });
  try {
    for (const width of [390, 768, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", route =>
          new URL(route.request().url()).origin === base
            ? route.continue()
            : route.abort()
        );
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const response = await page.goto(trackingUrl);
        assert.equal(response.status(), 200);
        await expect(
          page.getByRole("heading", { name: "20-minute video assessment" })
        ).toBeVisible();
        if (phase === "scheduled") {
          const join = page.getByRole("link", { name: "Join consultation" });
          await expect(join).toBeVisible();
          assert.match(await join.getAttribute("href"), /^https:\/\/meet\.google\.com\//);
        } else {
          await expect(
            page.getByRole("link", { name: "Join consultation" })
          ).toHaveCount(0);
          await expect(page.getByText("Synthetic customer summary")).toBeVisible();
        }
        await expect(
          page.getByText(/Calls are not recorded by FixMyDoor by default/)
        ).toBeVisible();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1
          ),
          `Remote consultation page overflows at ${width}px during ${phase}`
        );
        if (previewDir) {
          await page.screenshot({
            path: join(previewDir, `remote-consultation-${phase}-${width}.png`),
            fullPage: true,
          });
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

export async function verifyRemoteManagementBrowser(base, cookie, bookingId) {
  const browser = await chromium.launch({ headless: true });
  const previewDir = process.env.FMD_PREVIEWS;
  if (previewDir) mkdirSync(previewDir, { recursive: true });
  try {
    for (const width of [390, 768, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", route =>
          new URL(route.request().url()).origin === base
            ? route.continue()
            : route.abort()
        );
        const cut = cookie.indexOf("=");
        await context.addCookies([{
          name: cookie.slice(0, cut),
          value: cookie.slice(cut + 1),
          url: base,
        }]);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const response = await page.goto(`${base}/admin/commercial#booking/${bookingId}`);
        assert.equal(response.status(), 200);
        await expect(page.getByRole("heading", { name: "Consultation appointment" })).toBeVisible();
        await expect(page.getByLabel(/Appointment time in the customer/)).toBeVisible();
        await expect(page.getByLabel("Google Meet link")).toBeVisible();
        await expect(page.getByRole("link", { name: "Open Google Meet" })).toHaveCSS("color", "rgb(255, 255, 255)");
        await expect(page.getByRole("button", { name: "Save new time and Meet link" })).toBeVisible();
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          `Remote management page overflows at ${width}px`
        );
        if (previewDir) {
          await page.screenshot({
            path: join(previewDir, `remote-management-scheduled-${width}.png`),
            fullPage: true,
          });
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
