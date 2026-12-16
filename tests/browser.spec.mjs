import { test, expect } from "@playwright/test";

const base = process.env.FMD_BROWSER_URL;
if (
  !base ||
  !/^https?:\/\/(127\.0\.0\.1|localhost|fixmydoor-staging-staging\.up\.railway\.app)(:|\/|$)/.test(
    base
  )
)
  throw new Error("Explicit isolated browser URL required");

test.use({
  baseURL: base,
  httpCredentials: process.env.FMD_BASIC_USER
    ? {
        username: process.env.FMD_BASIC_USER,
        password: process.env.FMD_BASIC_PASSWORD,
      }
    : undefined,
});

test.beforeEach(async ({ page }) => {
  await page.route("**/*", route =>
    new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue()
      : route.abort()
  );
});

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
]) {
  test(`Canada-wide homepage and language controls at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: "Door, Furniture & Property Repairs You Can Trust",
      })
    ).toBeVisible();
    await expect(page).toHaveTitle(/Home & Property Services Across Canada/);
    const social = page.locator(".fd-footer-social > *");
    await expect(social).toHaveCount(6);
    expect(await social.evaluateAll(nodes => nodes.map(n => n.getAttribute("aria-label")))).toEqual(["Instagram","Facebook","X","TikTok","LinkedIn","WhatsApp"]);
    await expect(page.locator("body")).not.toContainText("Expanding Across Canada");
    await expect(page.locator(".fd-photo-disclosure")).toHaveCount(0);
    await expect(
      page.getByText(/We serve all 10 provinces and 3 territories/i)
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      )
    ).toBe(true);

    if (viewport.width < 768) {
      await page.getByRole("button", { name: "Navigation menu" }).click();
      await expect(page.locator("#fd-public-nav")).toContainText("Services");
      await expect(page.locator("#fd-public-nav")).toHaveAttribute("data-open", "true");
      await page.getByRole("button", { name: "Navigation menu" }).click();
    }

    await page.screenshot({
      path: `test-results/national-home-${viewport.width}.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "FR", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
    expect(pageErrors).toEqual([]);
  });
}

test("postal coverage check does not promise unapproved areas", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/coverage");
  await expect(
    page.getByRole("heading", { name: "Check on-site service coverage" })
  ).toBeVisible();
  await page.getByLabel(/Province/).selectOption("BC");
  await page.getByLabel("City").fill("Vancouver");
  await page.getByLabel(/First three postal code characters/).fill("V5K");
  await page.getByLabel("Service category").selectOption("MAINTENANCE");
  await page.getByRole("button", { name: "Check availability" }).click();
  await expect(page.getByRole("status")).toContainText(
    "On-site availability is unconfirmed for this request."
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    )
  ).toBe(true);
  await page.screenshot({ path: "test-results/national-coverage-375.png", fullPage: true });
});

test("customer can submit a Canadian request outside active coverage as an enquiry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/request-a-repair");
  await expect(page.getByRole("heading", { name: "Request a Repair" })).toBeVisible();
  await page.getByRole("button", { name: "Door repair", exact: true }).click();
  await page.getByRole("button", { name: /Continue to Details/ }).click();
  await page.locator('textarea[name="message"]').fill(
    "Synthetic browser request: door is sticking and needs an inspection."
  );
  await page.getByRole("button", { name: /Continue to Address/ }).click();

  await page.getByPlaceholder("Where is the job located?").fill("123 Synthetic Road");
  await page.locator('select[name="serviceProvince"]').selectOption("BC");
  await page.locator('input[name="serviceFsa"]').fill("V5K");
  await page.getByPlaceholder("Where is the service needed?").fill("Vancouver");
  await page.locator('input[name="country"]').fill("Canada");
  await page.getByRole("button", { name: /Continue to Schedule/ }).click();
  await page.getByRole("button", { name: /Continue to Your information/ }).click();
  await page.getByPlaceholder("Your full name").fill("Synthetic Browser Customer");
  await page.locator('input[name="phone"]').fill("6045550110");
  await page.getByPlaceholder("your.email@example.com").fill(
    `browser-customer-${Date.now()}@example.invalid`
  );
  await page.getByRole("button", { name: /Continue to Review/ }).click();
  await page.getByRole("checkbox").check();

  const responsePromise = page.waitForResponse(
    response =>
      response.url().endsWith("/api/bookings") &&
      response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Send Request", exact: true }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const result = await response.json();
  expect(result.coverage).toBe("ENQUIRY");
  await expect(page.getByRole("status")).toContainText(
    "On-site coverage is unconfirmed. Your request is recorded as an enquiry."
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    )
  ).toBe(true);
  await page.screenshot({ path: "test-results/national-request-confirmation-375.png", fullPage: true });
});

test("technician applications accept a Canadian service region and remain pending review", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/technician-application");
  await expect(
    page.getByRole("heading", { name: "Join the FixMyDoor Technician Network" })
  ).toBeVisible();
  await page.locator('input[name="name"]').fill("Synthetic Calgary Technician");
  await page.locator('input[name="email"]').fill(
    `browser-technician-${Date.now()}@example.invalid`
  );
  await page.locator('input[name="phone"]').fill("4035550110");
  await page.locator('input[name="city"]').fill("Calgary");
  await page.locator('select[name="province"]').selectOption("AB");
  await page.locator('input[name="serviceFsa"]').fill("T2P");
  await page.locator('select[name="serviceRadiusKm"]').selectOption("100");
  await page.locator(".scope-picker input[type=search]").fill("hinge");
  await page.locator(".scope-picker input[type=checkbox]").first().check();
  await page.locator('input[name="accepted"]').check();
  await page.locator('textarea[name="experience"]').fill(
    "Synthetic experience summary for responsive browser verification."
  );
  const responsePromise = page.waitForResponse(
    response =>
      response.url().endsWith("/api/technician-applications") &&
      response.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Submit application" }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(202);
  await expect(page.getByRole("status")).toContainText("Application received.");
  await expect(page.getByRole("status")).toContainText(
    "Our team will review your details"
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    )
  ).toBe(true);
  await page.screenshot({ path: "test-results/national-technician-application-375.png", fullPage: true });
});

test("staff can review nationwide demand and regional coverage controls on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/admin");
  await page.getByLabel("Email address", { exact: true }).fill(process.env.FMD_ADMIN_USER);
  await page.getByLabel("Password", { exact: true }).fill(process.env.FMD_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Welcome,/ })).toBeVisible();
  await page.goto("/admin/coverage");
  await expect(
    page.getByRole("heading", { name: "Regional service controls" })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Regional demand and recruiting" })
  ).toBeVisible();
  await expect(page.getByLabel("Decision")).toBeVisible();
  await expect(page.getByLabel(/I verified licensing/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    )
  ).toBe(true);
  await page.screenshot({ path: "test-results/national-admin-coverage-375.png", fullPage: true });
});

const photoReviewPages = [
  ["home", "/"],
  ["service-directory", "/services"],
  ["door-repair", "/services/door-repair"],
  ["furniture", "/services/furniture"],
  ["home-repairs", "/services/home-repairs"],
  ["property-care", "/services/property-care"],
  ["commercial", "/services/commercial"],
  ["remote", "/services/remote"],
  ["recurring", "/services/recurring"],
  ["hardware-parts", "/services/parts"],
  ["technicians", "/services/technicians"],
  ["service-areas", "/services/regions"],
  ["booking", "/request-a-repair"],
  ["technician-application", "/technician-application"],
  ["entrance-preview", "/entrance.html"],
];

for (const [name, path] of photoReviewPages) {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 375, height: 812 },
  ]) {
    test(`approved photos load on ${name} at ${viewport.width}px without layout shift`, async ({
      page,
    }) => {
      test.setTimeout(60000);
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        let total = 0;
        new PerformanceObserver(entries => {
          for (const entry of entries.getEntries()) {
            if (!entry.hadRecentInput) total += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
        Object.defineProperty(window, "__photoLayoutShift", {
          get: () => total,
        });
      });
      const badPhotoResponses = [];
      page.on("response", response => {
        if (
          new URL(response.url()).pathname.startsWith("/service-photography/") &&
          response.status() !== 200
        ) {
          badPhotoResponses.push(`${response.status()} ${response.url()}`);
        }
      });

      await page.goto(path);
      await page.evaluate(async () => {
        await document.fonts.ready;
        const step = Math.max(300, Math.floor(window.innerHeight * 0.7));
        for (let top = 0; top < document.documentElement.scrollHeight; top += step) {
          window.scrollTo(0, top);
          await new Promise(resolve => setTimeout(resolve, 80));
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
      });
      await page.waitForLoadState("networkidle");

      const failedPhotos = await page.evaluate(() =>
        [...document.images]
          .filter(
            photo =>
              photo.src.includes("/service-photography/") &&
              photo.complete && photo.naturalWidth === 0
          )
          .map(photo => ({
            src: photo.currentSrc || photo.src,
            complete: photo.complete,
            width: photo.naturalWidth,
            loading: photo.loading,
          }))
      );
      expect(failedPhotos).toEqual([]);
      expect(badPhotoResponses).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
      ).toBe(true);
      expect(await page.evaluate(() => window.__photoLayoutShift ?? 0)).toBeLessThan(0.1);
      await page.screenshot({
        path: `test-results/real-photo-${name}-${viewport.width}.png`,
        fullPage: true,
      });
    });
  }
}
test.describe("Phone navigation and booking", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [width, height] of [[320, 568], [390, 844], [430, 932], [667, 375]]) {
    test(`Service selection at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const checkWidth = async () => {
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      };
      await page.goto("/");
      const menu = page.locator(".fd-menu-toggle");
      await menu.tap();
      await expect(page.locator(".fd-phone-account")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await page.locator(".fd-lang").tap();
      await expect(page.locator("html")).toHaveAttribute("lang", "fr-CA");
      await checkWidth();
      await page.locator('.fd-mobile-dock a[href="/services"]').tap();
      await page.locator(".fd-phone-filter select").selectOption("furniture");
      const cards = page.locator(".fd-directory .service-card");
      await expect(cards).toHaveCount(1);
      await checkWidth();
      await cards.first().tap();
      await expect(page.locator("#service-request form")).toBeVisible();
      await checkWidth();
      await page.locator('.fd-mobile-dock a[href="/request-a-repair"]').tap();
      await expect(page.locator(".booking-path [aria-current=step]")).toHaveCount(1);
      await expect(page.locator(".fd-phone-step")).toContainText("1 / 6");
      await checkWidth();
    });
  }
});
