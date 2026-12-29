import { emailService, getPublicBaseUrl } from "../server/email.ts";
import { standardRate } from "../shared/service-prices.ts";
import { chromium } from "@playwright/test";
import { bookingMail } from "../server/mail-design.ts";
import { offerPreview } from "../server/offer-mail.ts";
import { followUpAt } from "../server/service-desk.ts";
import assert from "node:assert/strict";
const out = (process.env.MAIL_PREVIEW_DIR || "") + "/";
const base = "https://www.fixmydoor.ca",
  address = "booking@fixmydoor.ca";
const b = {
  name: "Alex Martin",
  repairType: "Door repair",
  message: "The door catches on the frame when closing.",
  customerToken: "sample",
  serviceProvince: "QC",
  id: "example",
  preferredDate: "2027-01-05",
  createdAt: "2026-12-21T22:59:52Z",
  status: "PENDING",
  phone: "514-555-0101",
  email: "alex@example.invalid",
  city: "Montréal",
};
const browser = await chromium.launch();
try {
  for (const zone of [
    "America/Toronto",
    "America/St_Johns",
    "America/Vancouver",
  ])
    for (let i = 0; i < 24; i++) {
      const d = new Date(Date.UTC(2027, 2, 14, i)),
        after = followUpAt(d, zone);
      const hr = Number(
        new Intl.DateTimeFormat("en-CA", {
          hour: "2-digit",
          hourCycle: "h23",
          timeZone: zone,
        }).format(after)
      );
      assert.ok(hr >= 9 && hr < 19 && after - d >= 21600000);
    }
  const page = await browser.newPage();
  const receipts = {};
  for (const fr of [false,true]) {
    const stub = {
      canSendEmail:()=>true,
      sendEmail:async msg=>{
        receipts[fr?"recu":"receipt"]=msg.html.replace(/https?:\/\/[^/"]+\/email-/g,base+"/email-");
        assert.match(msg.html,fr?/Montant reçu/:/Amount received/);
        assert.match(msg.text,/159.00/);
        assert.match(msg.text,/75 min/);
        assert.doesNotMatch(msg.html,/Amount due|Montant à payer|Review and pay/);
        return true;
      }
    };
    await emailService.sendBillingNotice.call(stub,"demo@example.invalid","fixture","Receipt","INV-DEMO",15900,"","/api/pay-service#sample",true,standardRate("door-repair"),fr,true);
  }
  for (const [kind, fr, label] of [
    ["Refund", true, "Montant du remboursement"],
    ["Refund", false, "Refund amount"],
    ["Receipt", false, "Amount received"],
    ["Retry", false, "Amount due"],
  ]) {
    const stub = {
      canSendEmail: () => true,
      sendEmail: async msg => {
        for (const body of [msg.html, msg.text]) {
          assert.ok(body.includes(label) && body.includes("159.00"));
          if (kind !== "Retry") assert.doesNotMatch(body, /Amount due|Montant à payer|Review and pay/);
        }
        receipts[kind + (fr ? "FR" : "EN")] = msg.html.replace(/https?:\/\/[^/"]+\/email-/g,base+"/email-");
        return true;
      },
    };
    assert.ok(await emailService.sendBillingNotice.call(stub,"demo@example.invalid","fixture",kind,"INV-DEMO",15900,"","/api/pay-service#sample",true,undefined,fr));
  }
  for (const [name, method, args, expected] of [
    ["invite", "sendPortalInvitation", [b.email, getPublicBaseUrl() + "/portal/invite#" + "a".repeat(48), "TECHNICIAN"], /48 hours/],
    ["reset", "sendPortalPasswordReset", [b.email, getPublicBaseUrl() + "/portal/recover#" + "b".repeat(48)], /30 minutes/],
    ["request", "sendPaymentRequest", [b,15900,"SERVICE","https://checkout.stripe.com/sample"], /Review and pay with Stripe/],
    ["confirmed", "sendPaymentConfirmation", [b,15900,"SERVICE"], /Amount received/],
  ]) {
    const stub = {
      canSendEmail: () => true,
      getProviderName: () => "resend",
      sendEmail: async msg => {
        assert.match(msg.html, expected);
        receipts[name] = msg.html.replace(/https?:\/\/[^/"]+\/email-/g,base+"/email-");
        return true;
      },
    };
    assert.ok(await emailService[method].call(stub, ...args), name);
  }
  await page.route("**/*", route =>
    route.request().url() === base + "/email-mark-v1.png"
      ? route.fulfill({ path: "client/public/email-mark-v1.png" })
      : route.abort()
  );
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [name, html] of Object.entries({
      ...receipts,
      booking: bookingMail(
        b,
        { kind: "full", ...standardRate("door-repair") },
        "new",
        base,
        address
      ).html,
      fr: bookingMail(
        { ...b, mailLanguage: "fr" },
        { kind: "advance", ...standardRate("advance") },
        "new",
        base,
        address
      ).html,
      office: bookingMail(
        b,
        { kind: "full", cents: 15900 },
        "admin",
        base,
        address,
        base + "/admin"
      ).html,
      offers: offerPreview(base, address),
      offres: offerPreview(base, address, true),
    })) {
      await page.setContent(html);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width
      );
      assert.ok(
        await page
          .locator("img")
          .first()
          .evaluate(img => img.naturalWidth > 0)
      );
      if (process.env.MAIL_PREVIEW_DIR && (width === 390 || width === 768))
        await page.screenshot({
          path: out + name + width + ".png",
          fullPage: true,
        });
    }
  }
  console.log("60 layouts and 72 local reminder times passed");
} finally {
  await browser.close();
}
