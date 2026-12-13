import assert from "node:assert/strict";
import test from "node:test";
import { emailService } from "../server/email.ts";

test("activation email can use verified SMTP after a sender rejection", async t => {
  process.env.RESEND_API_KEY = "test-key";
  process.env.RESEND_FROM_EMAIL = "service@example.invalid";
  process.env.PUBLIC_SITE_URL = "https://example.invalid";
  const smtp = t.mock.fn(async () => ({}));
  Object.assign(emailService, { transporter: { sendMail: smtp }, verified: true, config: { from: "service@example.invalid" } });
  const provider = t.mock.method(globalThis, "fetch", async () => new Response('{"message":"The example.invalid domain is not verified."}', { status: 403 }));
  const send = () => emailService.sendPortalInvitation("client@example.invalid", "https://example.invalid/portal/invite#" + "x".repeat(43), "CUSTOMER");
  assert.equal(await send(), true);
  assert.equal(smtp.mock.callCount(), 1);
  provider.mock.mockImplementation(async () => new Response("Unavailable", { status: 503 }));
  assert.equal(await send(), false);
  assert.equal(smtp.mock.callCount(), 1);
});
