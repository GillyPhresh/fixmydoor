import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
export async function verifyCommercialBrowser(base, cookie, jobId) {
  const browser = await chromium.launch({ headless: true });
  const previewDir = process.env.FMD_PREVIEWS;
  if (previewDir) mkdirSync(previewDir, { recursive: true });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 850 },
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", route =>
          new URL(route.request().url()).origin === base
            ? route.continue()
            : route.abort()
        );
        const cut = cookie.indexOf("=");
        await context.addCookies([
          {
            name: cookie.slice(0, cut),
            value: cookie.slice(cut + 1),
            url: base,
          },
        ]);
        const page = await context.newPage();
        const navigate = async name => {
          const menu = page.getByRole("button", { name: "Open menu", exact: true });
          if (await menu.isVisible()) await menu.click();
          await page.getByRole("link", { name, exact: true }).click();
        };
        page.setDefaultTimeout(12000);
        const response = await page.goto(base + "/admin/commercial");
        assert.equal(response.status(), 200);
        const customerName = "Property team " + width;
        await page.getByRole("link", { name: "New customer" }).click();
        await page.getByLabel("Customer name").fill(customerName);
        await page
          .getByLabel("Email", { exact: true })
          .fill("team@example.invalid");
        await page.getByLabel("Category").selectOption("Business");
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(
          page.getByRole("heading", { name: customerName })
        ).toBeVisible();
        await page.getByRole("link", { name: "Add property" }).click();
        await page.getByLabel("Property name", { exact: true }).fill("Demo office");
        await page.getByLabel("Street address", { exact: true }).fill("1 Example Street");
        await page.locator('select[name="city"]').selectOption("Montréal");
        await page.locator('select[name="province"]').selectOption("QC");
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(
          page.getByRole("heading", { name: "Demo office" })
        ).toBeVisible();
        await page.getByRole("link", { name: "Edit property" }).click();
        await page
          .getByLabel("Maintenance notes")
          .fill("Internal property test");
        await page.getByRole("button", { name: "Save", exact: true }).click();
        await expect(page.getByText("Internal property test")).toBeVisible();
        await navigate("Consultations");
        await page.getByRole("link", { name: "Remote fixture · Door" }).click();
        assert.ok(page.url().endsWith(jobId));
        await expect(
          page.getByRole("heading", { name: "Consultation appointment" })
        ).toBeVisible();
        await expect(page.getByRole("link", { name: "Open Google Meet" })).toHaveCount(0);
        await expect(page.getByText(/Synthetic customer summary/)).toBeVisible();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1
          )
        );
        if (previewDir) {
          await page.screenshot({
            path: join(previewDir, `remote-management-${width}.png`),
            fullPage: true,
          });
        }
        await page.getByRole("link", { name: "Customer profile" }).click();
        await expect(
          page.getByRole("heading", { name: "Facility Manager" })
        ).toBeVisible();
        await page.getByRole("link", { name: "Warehouse" }).click();
        await page.getByRole("link", { name: "New quotation" }).click();
        await page
          .getByLabel("Service description")
          .fill("Browser quote " + width);
        await page.getByLabel("Item description").fill("Door review");
        await page.getByLabel("Unit price (CAD)").fill("12.34");
        await page.getByLabel("Staff notes").fill("Private quote margin");
        await page.getByLabel("Valid through").fill("2099-01-01");
        await page.getByRole("button", { name: "Save draft" }).click();
        await expect(page.locator(".cm-print")).toContainText("12.34");
        await page.emulateMedia({ media: "print" });
        await expect(page.getByText("Private quote margin")).toBeHidden();
        await expect(page.locator(".cm-print")).toBeVisible();
        await page.emulateMedia({ media: "screen" });
        await navigate("Dispatch");
        await page.getByLabel("Full name").fill("Browser Tech " + width);
        await page
          .getByLabel("Email", { exact: true })
          .fill("browser@example.invalid");
        await page.getByLabel("Phone", { exact: true }).fill("5145550199");
        const editor = page.locator("form").filter({has: page.getByRole("button", {name:"Save technician"})});
        await editor.locator('select[name="province"]').selectOption("QC");
        await editor.locator('select[name="city"]').selectOption("Montréal");
        await editor.locator('select[name="baseFsa"]').selectOption("H2X");
        await page.getByRole("button", { name: "Save technician" }).click();
        await expect(
          page.getByRole("heading", {
            name: "Browser Tech " + width + " · APPLICANT",
          })
        ).toBeVisible();
        await navigate("Service overview");
        await expect(
          page.getByRole("heading", { name: "Operations overview" })
        ).toBeVisible();
        await navigate("Invoices");
        await page
          .getByRole("combobox", { name: "Invoice status" })
          .selectOption("PAID");
        await page.getByRole("link", { name: /^INV-/ }).first().click();
        await expect(
          page.getByRole("heading", { name: "Payment history" })
        ).toBeVisible();
        await page
          .getByRole("button", { name: "Get view-only invoice link" })
          .click();
        const invoiceLink = page.getByRole("textbox", {
          name: "Customer invoice link",
        });
        await expect(invoiceLink).toBeVisible();
        const guest = await context.newPage();
        await guest.goto(await invoiceLink.inputValue());
        await expect(guest.getByRole("article")).toContainText(/Remaining balance\s*\$0\.00/);
        await expect(guest.getByRole("article")).toContainText("Paid");
        await guest.close();
        await navigate("Service overview");
        await page.getByRole("button", { name: "Français" }).click();
        await expect(
          page.getByRole("heading", { name: "Gestion des services" })
        ).toBeVisible();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
        await page.goto(base + "/request-a-repair?visit=remote");
        await expect(page.getByText(/Remote assessment · 20 minutes|Évaluation à distance · 20 minutes/)).toBeVisible();
        await expect(
          page.getByText(/Pay the full assessment price securely through Stripe at review|Payez le prix complet de l’évaluation sur Stripe à l’étape de révision/)
        ).toBeVisible();
        await expect(page.getByLabel(/Your time zone for the call|Votre fuseau horaire pour l’appel/)).toBeVisible();
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
