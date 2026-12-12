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
    await expect(
      page.getByText(/On-site appointments are confirmed only where an approved local technician is available/i)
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
  await page.locator('input[name="requestedCategories"][value="MAINTENANCE"]').check();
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
  await page.getByLabel("Username", { exact: true }).fill(process.env.FMD_ADMIN_USER);
  await page.getByLabel("Password", { exact: true }).fill(process.env.FMD_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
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
