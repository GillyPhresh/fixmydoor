import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../server/recovery.ts";
function fixture() {
  const rows = [],
    deposits = [];
  const tx = {
    auditEvent: { findFirst: async () => null, create: async () => {} },
    billingNotice: { create: async ({ data }) => rows.push(data) },
    quotationDeposit: { create: async ({ data }) => deposits.push(data) },
  };
  const order = (
    totalCents,
    method,
    expected,
    visitMode = "ONSITE",
    emailOptOut = false,
    createdBy = "fixed-service"
  ) =>
    schedule(
      tx,
      { id: "demo", createdBy, totalCents, paidCents: 0, status: "ISSUED" },
      { visitMode, customerConsent: true, emailOptOut },
      "sample",
      method,
      expected,
      "quote",
      "2030-01-01"
    );
  return { order, rows, deposits };
}
test("Recovery validates amount and visit type before writing a deposit", async () => {
  const { order, deposits } = fixture();
  for (const cents of [19999, 50001])
    await assert.rejects(order(cents, "deposit", Math.round(cents / 4)));
  await assert.rejects(order(29900, "deposit", 7000));
  await assert.rejects(order(29900, "deposit", 7475, "REMOTE"));
  await assert.rejects(
    order(29900, "deposit", 7475, "ONSITE", false, "booking-advance")
  );
  await order(29900, "deposit", 7475);
  assert.deepEqual(
    deposits.map(x => x.amountCents),
    [7475]
  );
});
test("Approval requests alert management without sending collection reminders", async () => {
  const { order, rows } = fixture();
  await assert.rejects(order(20000, "completion"));
  await assert.rejects(order(4900, "arrival", undefined, "REMOTE"));
  await order(15900, "completion");
  assert.deepEqual(
    rows.map(r => r.kind),
    ["Office", "Office"]
  );
});
test("Email opt-out prevents checkout links and recovery notices", async () => {
  const { order, rows } = fixture();
  await assert.rejects(order(15900, "link", undefined, "ONSITE", true));
  await order(15900, "full", undefined, "ONSITE", true);
  assert.deepEqual(
    rows.map(r => r.kind),
    ["Office"]
  );
});
