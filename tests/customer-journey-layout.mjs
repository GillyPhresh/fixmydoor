import express from "express";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { paymentPage } from "../server/service-pay-page.ts";

const app = express();
app.use(express.static("dist/public"));
app.get(["/track/:id", "/request-a-repair"], (_, res) =>
  res.sendFile(resolve("dist/public/index.html"))
);
const service = app.listen(0, "127.0.0.1");
await new Promise(r => service.once("listening", r));
const base = "http://127.0.0.1:" + service.address().port;
const browser = await chromium.launch();
const dir = process.env.MAIL_PREVIEW_DIR;
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(16000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    if (location.protocol !== "http:") return;
    for (const [k, v] of [
      ["language","en"],
      ["cookie-choice-v2", "denied"],
      ["human-check-v2", "verified"],
      ["push-offer-v1", "dismissed"],
    ])
      localStorage.setItem("fixmydoor-" + k, v);
  });
  let paid = false;
  await page.route("**/*", route => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if(url.pathname==="/api/collection-policy")return route.fulfill({json:{limit:200,enabled:true,percent:25}});
    if (url.pathname === "/api/pay-service") {
      if (req.method() === "GET")
        return route.fulfill({
          contentType: "text/html",
          body: paymentPage("demo"),
        });
      assert.equal(req.postDataJSON().pay, undefined);
      return route.fulfill({
        json: {
          number: "INV-DEMO-0105",
          packageInfo:[{scope:"One door · minor repairs up to 75 min",terms:"Includes the local visit and labour. Parts, materials and extra work cost more and need your approval."},{scope:"Une porte · réparations mineures, 75 min max.",terms:"La visite locale et la main-d’œuvre sont incluses. Les pièces, matériaux et travaux supplémentaires exigent votre accord et sont facturés séparément."}],
          awaitingVisit:true,
          total: 15900,
          paid: paid ? 15900 : 0,
          due: paid ? 0 : 15900,
          canPay: !paid,
          cleared: paid,
          prepay: true,
        },
      });
    }
    if(url.pathname==="/api/booking-offer")return route.fulfill({json:{rate:{code:"door-repair",cents:15900,scope:"One door · minor repairs up to 75 min",enabled:true}}});
    if (url.pathname === "/api/visit")
      return route.fulfill({
        json: {
          messages: [],
          zone: "America/Toronto",
          slots: [],
          rate: {
            scope:
              "One door · minor repairs up to 75 min / Une porte · réparations mineures, 75 min max.",
            code: "door-repair",
            cents: 15900,
            enabled: true,
          },
        },
      });
    if (url.pathname.startsWith("/api/bookings/track/"))
      return route.fulfill({
        json: {
          booking: {
            repairType: "Door repair",
            status: "PENDING",
            preferredDate: "2027-01-05",
            statusHistory: [
              { status: "PENDING", changedAt: "2026-12-21T22:59:52Z" },
            ],
          },
        },
      });
    return route.fulfill({ json: [] });
  });
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 820 });
    async function inspect(name) {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        name + " overflow at " + width
      );
      if (dir && [390, 1366].includes(width))
        await page.screenshot({
          path: dir + "/" + name + width + ".png",
          fullPage: true,
        });
    }
    await page.goto(base + "/request-a-repair");
    await page.locator(".fd-book-choices").first().waitFor({ timeout: 12000 });
    await inspect("request");
    const next=async name=>page.getByRole("button",{name:new RegExp("Continue to "+name)}).click();
    await page.locator(".fd-book-choices button").first().click();
    await next("Details");
    await page.locator('textarea[name="message"]').fill("My door is sticking.");
    await next("Address");
    await page.getByPlaceholder("Where is the job located?").fill("123 Sample Street");
    await page.locator('[name="serviceProvince"]').selectOption("BC");
    await page.locator('[name="serviceFsa"]').fill("V5K");
    const city=page.getByPlaceholder("Where is the service needed?");
    await city.fill("Vancouver");
    await next("Schedule");
    await page.getByRole("button",{name:/Continue to Your information/}).waitFor();
    await inspect("vancouver");
    await page.getByRole("button",{name:/Back to Address/}).click();
    await page.locator('[name="serviceFsa"]').fill("H2X");
    await page.getByText("Check the city, province and postal code.").first().waitFor();
    await page.locator('[name="serviceProvince"]').selectOption("QC");
    await page.locator('[name="serviceFsa"]').fill("H2X");
    await city.fill("Montréal");
    await next("Schedule");
    await next("Your information");
    await page.getByPlaceholder("Your full name").fill("Alex Sample");
    await page.locator('input[name="phone"]').fill("5145550100");
    await page.getByPlaceholder("your.email@example.com").fill("example@example.invalid");
    await next("Review");
    await page.getByText("Pay in full with Stripe").waitFor();
    await inspect("review");
    const choices=page.getByLabel("How would you like to pay?");
    assert.equal(await choices.inputValue(),"full");
    await choices.selectOption("completion");
    await page.getByText("Submit for approval").waitFor();
    await inspect("approval");
    await choices.selectOption("link");
    await page.getByRole("button",{name:"Email payment link"}).waitFor();
    await choices.selectOption("full");
    if(dir&&width===390)await page.locator(".fd-booking [aria-live=polite]").filter({hasText:"Service total"}).last().screenshot({path:dir+"/before.png"});
    await page.goto(base + "/track/sample");
    await page
      .getByText(/Pay with Stripe/)
      .first()
      .waitFor({ timeout: 20000 });
    await inspect("tracking");
    await page.locator("header button").first().click();
    await page
      .getByText(/Payer avec Stripe/)
      .first()
      .waitFor({ timeout: 4000 });
    await inspect("tracking-fr");
    paid = false;
    await page.goto(base + "/api/pay-service#synthetic");
    await page.locator("#buttons .main").waitFor();
    assert.match(await page.locator("#buttons .main").innerText(), /159.00/);
    await inspect("payment");
    await page.locator("#lang").click();
    await page.locator("html[lang=fr]").waitFor();
    await inspect("payment-fr");
    paid = true;
    await page.goto("about:blank");
    await page.goto(base + "/api/pay-service#synthetic");
    if (!(await page.locator("#ref").innerText()))
      await page.waitForFunction(
        () => document.getElementById("ref").innerText.length > 0,
        null,
        { timeout: 3000 }
      );
    assert.equal(await page.locator("#buttons .main").count(), 0);
    assert.match(await page.locator("#package").innerText(),/75 min/);
    await inspect("paid");
  }
  assert.deepEqual(errors, []);
  console.log("Customer layouts and payment options passed");
} finally {
  await browser.close();
  service.close();
}
