import { test, after } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaults, estimate, memberSavings, tiers } from "../shared/plans.ts";
const dir = mkdtempSync(path.join(os.tmpdir(), "fmd-membership-"));
const file = path.join(dir, "memberships.db");
process.env.NODE_ENV = "test";
process.env.DATABASE_URL =
  "file:" + path.relative(path.resolve("prisma"), file).replaceAll("\\", "/");
const db = new DatabaseSync(file);
for (const m of readdirSync("prisma/migrations")
  .sort()
  .filter(m => /^\d/.test(m)))
  db.exec(readFileSync("prisma/migrations/" + m + "/migration.sql", "utf8"));
db.close();
const { prisma } = await import("../server/prisma.ts");
const {
  selection,
  reserve,
  redirectUrl,
  rateSchema,
  billingConfig,
  reconcilePlan,
  catalogue,
} = await import("../server/memberships.ts");
after(async () => {
  await prisma.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});
const order = {
  tier: "essential",
  cycle: "month",
  revision: "v1",
  cents: 1999,
  accepted: true,
};
test("prices, consent, commission exclusions and redirects", () => {
  assert.equal(estimate(1999).net, 1897);
  assert.equal(memberSavings("essential", 100000, 0), 3000);
  assert.equal(memberSavings("premium", 30000, 5400), 600);
  assert.equal(
    selection.safeParse({ ...order, accepted: false }).success,
    false
  );
  assert.equal(rateSchema.safeParse(defaults).success, true);
  assert.equal(
    rateSchema.safeParse(defaults.map(r => ({ ...r, year: 1000 }))).success,
    false
  );
  assert.equal(billingConfig({ STAGING_MODE: "true" }), undefined);
  assert.throws(() =>
    redirectUrl(
      "https://checkout.stripe.com.evil.example",
      "checkout.stripe.com"
    )
  );
});
test("new prices, duplicate checkout, ownership and renewal reconciliation", async () => {
  assert.equal(await reserve("a", "actor", { ...order, cents: 100 }), null);
  const row = await reserve("a", "actor", order);
  assert.equal((await reserve("a", "actor", order)).id, row.id);
  assert.equal(await reserve("a", "actor", { ...order, cycle: "year" }), null);
  const rates = defaults.map(r => ({ ...r, month: r.month + 100 }));
  await prisma.auditEvent.create({
    data: {
      entityType: "PlanRates",
      entityId: "CAD",
      actorType: "ADMIN",
      actorId: "demo",
      action: "PUBLISHED",
      metadata: JSON.stringify(rates),
    },
  });
  assert.equal(await reserve("b", "actor", order), null);
  assert.equal((await catalogue()).rates[0].month, 2099);
  const price = {
    product: "prod_demo",
    currency: "cad",
    unit_amount: 1999,
    recurring: { interval: "month", interval_count: 1 },
    metadata: { revision: "v1" },
  };
  const sub = {
    id: "sub_demo",
    customer: "cus_demo",
    livemode: true,
    metadata: { fmd_plan: row.id },
    items: { data: [{ quantity: 1, price }] },
    status: "active",
    current_period_end: 1900000000,
    cancel_at_period_end: false,
  };
  const invoice = {
    id: "in_demo",
    customer: "cus_demo",
    currency: "cad",
    subscription: sub.id,
    amount_paid: 1999,
    status: "paid",
    created: 1800000000,
    livemode: true,
  };
  const read = async (_, path) =>
    path.startsWith("invoices/") ? invoice : sub;
  const cfg = { products: { essential: "prod_demo" } };
  const ev = {
    id: "evt_A",
    type: "invoice.paid",
    data: { object: { id: invoice.id } },
  };
  invoice.customer = "cus_wrong";
  await assert.rejects(reconcilePlan(cfg, ev, read));
  invoice.customer = sub.customer;
  await reconcilePlan(cfg, ev, read);
  await reconcilePlan(cfg, ev, read);
  assert.equal(await prisma.planInvoice.count(), 1);
  assert.equal(await reserve("a", "actor", order), null);
  sub.status = "past_due";
  invoice.status = "open";
  invoice.amount_paid = 0;
  invoice.id = "in_retry";
  await reconcilePlan(
    cfg,
    {
      id: "evt_B",
      type: "invoice.payment_failed",
      data: { object: { id: invoice.id } },
    },
    read
  );
  assert.equal(
    (await prisma.planMembership.findUnique({ where: { id: row.id } })).state,
    "past_due"
  );
  sub.status = "canceled";
  await reconcilePlan(
    cfg,
    {
      id: "evt_C",
      type: "customer.subscription.deleted",
      data: { object: { id: sub.id } },
    },
    read
  );
  assert.equal(await prisma.planMembership.count({ where: { slot: "a" } }), 0);
});

test("labour excludes materials and mismatched totals, transfers require correct destination, job, net and currency", async () => {
  const { eligibleLabour } = await import("../server/earnings.ts");
  const { transferMatches } = await import("../server/connect.ts");
  const lines = JSON.stringify([
    { kind: "Labour", unitCents: 2500, quantity: 2 },
    { kind: "Material", unitCents: 3500, quantity: 1 },
  ]);
  assert.equal(eligibleLabour(lines, 8500), 5000);
  assert.equal(eligibleLabour(lines, 8900), 0);
  assert.equal(eligibleLabour("[]", 8500), 0);
  const t = {
    object: "transfer",
    livemode: true,
    destination: "acct_demo",
    amount: 4000,
    currency: "cad",
    amount_reversed: 0,
    reversed: false,
    metadata: { job: "J1" },
  };
  assert.equal(transferMatches(t, "acct_demo", "J1", 4000), true);
  for (const patch of [
    { destination: "wrong" },
    { currency: "usd" },
    { metadata: {} },
    { amount: 4001 },
    { amount_reversed: 1 },
    { livemode: false },
  ])
    assert.equal(
      transferMatches({ ...t, ...patch }, "acct_demo", "J1", 4000),
      false
    );
});
