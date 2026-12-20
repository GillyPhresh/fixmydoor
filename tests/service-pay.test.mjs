import test from "node:test";
import assert from "node:assert/strict";
import {
  payPath,
  paymentId,
  amounts,
  cleared,
  ready,
} from "../server/service-pay.ts";
import { liveCheckout } from "../server/stripe-invoice.ts";
test("guest link is invoice-specific, signed and expires in seven days", () => {
  process.env.SESSION_SECRET = "synthetic-test-secret-local-only";
  const token = payPath("invoice123", 1800000000000).split("#")[1];
  assert.equal(paymentId(token, 1800000000001), "invoice123");
  assert.equal(paymentId(token.replace("123", "456"), 1800000000001), null);
  assert.equal(paymentId(token, 1800604800000), null);
  assert.equal(paymentId(token + "x", 1800000000001), null);
});
test("dispatch follows the recorded payment including refunds, not a checkout redirect", async () => {
  const i = {
    status: "ISSUED",
    totalCents: 30000,
    paidCents: 0,
    quote: {
      status: "ACCEPTED",
      depositRequest: { amountCents: 9000, dueOn: "2099-11-11" },
    },
  };
  const tx = {
    auditEvent: { findUnique: async () => ({}) },
    invoice: { findUnique: async () => i },
  };
  assert.deepEqual(amounts(i), { due: 30000, deposit: 9000 });
  assert.equal(await ready(tx, "quote"), false);
  i.status = "PARTIALLY_PAID";
  i.paidCents = 9000;
  assert.equal(await ready(tx, "quote"), true);
  assert.deepEqual(amounts(i), { due: 21000, deposit: null });
  i.paidCents--;
  assert.equal(cleared(i), false);
  i.quote.depositRequest = null;
  assert.equal(cleared(i), false);
  i.status = "PAID";
  i.paidCents = 30000;
  assert.equal(cleared(i), true);
});
test("guest Stripe return stays on the secure payment page without exposing its token", async () => {
  const attempt = { id: "attempt123", cents: 7500, checkoutSessionId: null };
  await liveCheckout(
    "rk_live_" + "a".repeat(25),
    attempt,
    "INV-TEST",
    "",
    async (url, { body }) => {
      for (const field of ["success_url", "cancel_url"]) {
        const target = new URL(body.get(field));
        assert.equal(
          target.origin + target.pathname,
          "https://www.fixmydoor.ca/api/pay-service"
        );
        assert.equal(target.searchParams.get("attempt"), attempt.id);
        assert.equal(target.hash, "");
      }
      return Response.json({
        id: "cs_live_ABC123",
        livemode: true,
        client_reference_id: attempt.id,
        currency: "cad",
        amount_total: 7500,
        status: "open",
        payment_status: "unpaid",
        url: "https://checkout.stripe.com/example",
      });
    },
    true
  );
});
