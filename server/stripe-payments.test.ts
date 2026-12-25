import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { parseCadAmount, stripeCredentials, verifyStripeSignature } from "./stripe-payments";

for (const [value, expected] of [
  ["CA$159.00", 15900],
  ["$1,234.56", 123456],
  ["49", 4900],
  ["0.50", 50],
] as const) {
  test(`parses ${value} into CAD cents`, () => {
    assert.equal(parseCadAmount(value), expected);
  });
}

for (const value of ["0.49", "25,000.01", "12.345", "-1", "1e3", "not a price", ""]) {
  test(`rejects invalid or out-of-range amount ${value || "(empty)"}`, () => {
    assert.equal(parseCadAmount(value), null);
  });
}

const secret = "whsec_test_signing_secret";

function signedHeader(body: Buffer, timestamp: number) {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(body)
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

test("accepts a matching signature within the timestamp tolerance", () => {
  const now = 1_800_000_000_000;
  const body = Buffer.from('{"type":"checkout.session.completed"}');
  assert.equal(verifyStripeSignature(body, signedHeader(body, now / 1000), secret, now), true);
});

test("rejects a modified body, stale timestamp, and malformed signature", () => {
  const now = 1_800_000_000_000;
  const body = Buffer.from('{"type":"checkout.session.completed"}');
  const header = signedHeader(body, now / 1000);
  assert.equal(verifyStripeSignature(Buffer.from(`${body.toString()} `), header, secret, now), false);
  assert.equal(verifyStripeSignature(body, signedHeader(body, now / 1000 - 301), secret, now), false);
  assert.equal(verifyStripeSignature(body, "t=broken,v1=nope", secret, now), false);
});

test("uses the existing guarded live Stripe configuration for production", () => {
  const configured = stripeCredentials({
    NODE_ENV: "production",
    RAILWAY_SERVICE_ID: "3f70cb91-a528-4931-80b3-5b2e47839a48",
    RAILWAY_ENVIRONMENT_ID: "29134135-d1e0-4cc7-a9c2-3d376c692b74",
    FMD_STRIPE_LIVE: JSON.stringify({ key: `sk_live_${"x".repeat(24)}`, signing: `whsec_${"s".repeat(24)}` }),
  });
  assert.equal(configured?.mode, "live");
});

test("keeps live Stripe credentials unavailable to staging and other services", () => {
  const base = {
    NODE_ENV: "production",
    RAILWAY_SERVICE_ID: "3f70cb91-a528-4931-80b3-5b2e47839a48",
    RAILWAY_ENVIRONMENT_ID: "29134135-d1e0-4cc7-a9c2-3d376c692b74",
    FMD_STRIPE_LIVE: JSON.stringify({ key: `sk_live_${"x".repeat(24)}`, signing: `whsec_${"s".repeat(24)}` }),
  };
  assert.equal(stripeCredentials({ ...base, STAGING_MODE: "true", FMD_STRIPE_TEST_SECRET_KEY: "sk_test_fixture", FMD_STRIPE_TEST_WEBHOOK_SECRET: "whsec_test_fixture_secret" })?.mode, "test");
  assert.equal(stripeCredentials({ ...base, RAILWAY_SERVICE_ID: "another-service" }), null);
  assert.equal(stripeCredentials({ ...base, RAILWAY_ENVIRONMENT_ID: "another-environment" }), null);
});

test("uses only test Stripe credentials outside the guarded production service", () => {
  const configured = stripeCredentials({
    NODE_ENV: "production",
    STAGING_MODE: "true",
    RAILWAY_SERVICE_ID: "staging-service",
    RAILWAY_ENVIRONMENT_ID: "staging-environment",
    FMD_STRIPE_LIVE: JSON.stringify({ key: `sk_live_${"x".repeat(24)}`, signing: `whsec_${"s".repeat(24)}` }),
    FMD_STRIPE_TEST_SECRET_KEY: `sk_test_${"t".repeat(24)}`,
    FMD_STRIPE_TEST_WEBHOOK_SECRET: `whsec_${"u".repeat(24)}`,
  });
  assert.equal(configured?.mode, "test");
});
