import {supplierWatch} from "./supplier";
import express, { type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";
import { defaults, tiers, type Rates } from "../shared/plans";
import { liveStripe } from "./stripe-test-config";
import { signedEnvelope } from "./stripe-test-events";
import type { PlanMembership } from "@prisma/client";

const root = "https://www.fixmydoor.ca";
const accountId = "acct_1Uf1Np0ejcQw6HhB";
const priceLimit = z.number().int().min(500).max(5000000);
export const rateSchema = z
  .array(
    z
      .object({
        id: z.enum(["essential", "premium", "landlord", "commercial"]),
        month: priceLimit,
        year: priceLimit,
      })
      .strict()
  )
  .length(4)
  .refine(list =>
    list.every(
      (r, i) =>
        r.id === tiers[i].id && r.year >= r.month * 8 && r.year <= r.month * 12
    )
  );
type Catalogue = { rates: Rates; revision: string };
export async function catalogue(
  db: Pick<typeof prisma, "auditEvent"> = prisma
): Promise<Catalogue> {
  const row = await db.auditEvent.findFirst({
    where: { entityType: "PlanRates" },
    orderBy: { createdAt: "desc" },
  });
  return row
    ? { rates: rateSchema.parse(JSON.parse(row.metadata)), revision: row.id }
    : { rates: defaults, revision: "v1" };
}
export function billingConfig(env = process.env) {
  if (!liveStripe(env)) return;
  try {
    const b = JSON.parse(env.FMD_BILLING_LIVE || "{}");
    if (
      !/^rk_live_[a-zA-Z0-9]{20,}$/.test(b.key) ||
      !/^whsec_[a-zA-Z0-9_]{16,}$/.test(b.signing) ||
      !/^txcd_\d{8}$/.test(b.taxCode)
    )
      return;
    if (
      !tiers.every(t => /^prod_[a-zA-Z0-9]+$/.test(b.products?.[t.id])) ||
      new Set(tiers.map(t => b.products[t.id])).size !== 4
    )
      return;
    return {
      key: String(b.key),
      signing: String(b.signing),
      taxCode: String(b.taxCode),
      products: b.products as Record<string, string>,
      enabled: b.enabled === true,
      smallSupplier: b.smallSupplier === true,
    };
  } catch {
    return;
  }
}
type Config = NonNullable<ReturnType<typeof billingConfig>>;
export async function stripe(
  key: string,
  path: string,
  form?: Record<string, string>,
  nonce?: string
) {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: form ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      Authorization: "Bearer " + key,
      "Stripe-Version": "2024-06-20",
      ...(nonce ? { "Idempotency-Key": "fmd-" + nonce } : {}),
    },
    body: form ? new URLSearchParams(form) : undefined,
  });
  if (!response.ok) throw Error("Provider unavailable");
  return await response.json();
}
async function check(c: Config) {
  const a = await stripe(c.key, "account");
  if (
    a.id !== accountId ||
    !a.charges_enabled ||
    !a.payouts_enabled ||
    a.default_currency !== "cad"
  )
    throw Error("Billing unavailable");
}
export function redirectUrl(url: string, host: string) {
  const u = new URL(url);
  if (u.origin !== "https://" + host || u.username || u.password)
    throw Error("Invalid destination");
  return u.href;
}
async function price(
  c: Config,
  cat: Catalogue,
  tier: string,
  cycle: "month" | "year"
) {
  const product = await stripe(c.key, "products/" + c.products[tier]);
  if (!product.active || !product.livemode || product.tax_code !== c.taxCode)
    throw Error("Check product");
  const amount = cat.rates.find(t => t.id === tier)![cycle];
  const lookup = ["fmd", tier, cycle, cat.revision].join("_");
  const existing = await stripe(c.key, "prices?lookup_keys[]=" + lookup);
  const p =
    existing.data[0] ??
    (await stripe(
      c.key,
      "prices",
      {
        product: c.products[tier],
        currency: "cad",
        tax_behavior: "exclusive",
        unit_amount: String(amount),
        "recurring[interval]": cycle,
        lookup_key: lookup,
        "metadata[tier]": tier,
        "metadata[revision]": cat.revision,
      },
      lookup
    ));
  if (
    !p.active ||
    !p.livemode ||
    p.product !== c.products[tier] ||
    p.currency !== "cad" ||
    p.unit_amount !== amount ||
    p.recurring?.interval !== cycle ||
    p.recurring.interval_count !== 1 ||
    p.tax_behavior !== "exclusive"
  )
    throw Error("Price unavailable");
  return p.id as string;
}
export const selection = z
  .object({
    revision: z.string().max(80),
    tier: z.enum(["essential", "premium", "landlord", "commercial"]),
    cycle: z.enum(["month", "year"]),
    cents: priceLimit,
    accepted: z.literal(true),
  })
  .strict();
export async function reserve(
  owner: string,
  actorId: string,
  input: z.infer<typeof selection>
) {
  return prisma.$transaction(async db => {
    const cat = await catalogue(db);
    const current = await db.planMembership.findUnique({
      where: { slot: owner },
    });
    if (current) {
      if (
        current.state !== "pending" ||
        current.tier !== input.tier ||
        current.cycle !== input.cycle ||
        current.revision !== input.revision ||
        current.cents !== input.cents
      )
        return null;
      return current;
    }
    if (
      input.revision !== cat.revision ||
      input.cents !== cat.rates.find(r => r.id === input.tier)?.[input.cycle]
    )
      return null;
    const row = await db.planMembership.create({
      data: {
        owner,
        slot: owner,
        tier: input.tier,
        cycle: input.cycle,
        cents: input.cents,
        revision: input.revision,
      },
    });
    await db.auditEvent.create({
      data: {
        actorType: "PORTAL",
        actorId,
        entityType: "PlanConsent",
        entityId: row.id,
        action: "ACCEPTED_V1",
        metadata: JSON.stringify(input),
      },
    });
    return row;
  });
}
export async function preflight(
  c: Config,
  owner: string,
  input: z.infer<typeof selection>
) {
  const cat = await catalogue();
  if (await prisma.planMembership.findUnique({ where: { slot: owner } }))
    return;
  if (
    input.revision !== cat.revision ||
    input.cents !== cat.rates.find(r => r.id === input.tier)?.[input.cycle]
  )
    return;
  await check(c);
  return price(c, cat, input.tier, input.cycle);
}
export async function launch(
  c: Config,
  row: PlanMembership,
  back: string,
  verifiedPrice?: string
) {
  if (!verifiedPrice) await check(c);
  if (!row.session && Date.now() - row.createdAt.getTime() > 23 * 3600000)
    throw Error("Reconcile checkout");
  const rates = defaults.map(r =>
    r.id === row.tier ? { ...r, [row.cycle]: row.cents } : r
  );
  const session = row.session
    ? await stripe(c.key, "checkout/sessions/" + row.session)
    : await stripe(
        c.key,
        "checkout/sessions",
        {
          mode: "subscription",
          client_reference_id: row.id,
          "metadata[fmd_plan]": row.id,
          "subscription_data[metadata][fmd_plan]": row.id,
          "line_items[0][price]":
            verifiedPrice ??
            (await price(
              c,
              { rates, revision: row.revision },
              row.tier,
              row.cycle as "month" | "year"
            )),
          "line_items[0][quantity]": "1",
          "payment_method_types[0]": "card",
          "automatic_tax[enabled]": "true",
          billing_address_collection: "required",
          success_url: back,
          cancel_url: back,
        },
        "join-" + row.id
      );
  if (
    !session.livemode ||
    session.mode !== "subscription" ||
    session.client_reference_id !== row.id ||
    session.status !== "open" ||
    !/^cs_live_[a-zA-Z0-9]+$/.test(session.id)
  )
    throw Error("Refresh membership");
  await prisma.planMembership.update({
    where: { id: row.id },
    data: { session: session.id },
  });
  return redirectUrl(session.url, "checkout.stripe.com");
}
export function portalOptions(
  products: Record<string, string>,
  prices: string[],
  back: string
) {
  const opts: Record<string, string> = {
    default_return_url: back,
    "features[invoice_history][enabled]": "true",
    "features[payment_method_update][enabled]": "true",
    "features[subscription_cancel][enabled]": "true",
    "features[subscription_cancel][mode]": "at_period_end",
    "features[subscription_update][enabled]": "true",
    "features[subscription_update][default_allowed_updates][0]": "price",
    "features[subscription_update][proration_behavior]": "always_invoice",
    "business_profile[headline]": "FixMyDoor Services",
  };
  tiers.forEach((t, i) => {
    opts["features[subscription_update][products][" + i + "][product]"] =
      products[t.id];
    opts["features[subscription_update][products][" + i + "][prices][0]"] =
      prices[i];
  });
  return opts;
}
export async function manage(c: Config, row: PlanMembership, back: string) {
  const cat = await catalogue();
  let config;
  try {
    const prices = await Promise.all(
      tiers.map(t => price(c, cat, t.id, row.cycle as "month" | "year"))
    );
    const opts = portalOptions(
      c.products,
      prices,
      root + "/portal#portal-invoices"
    );
    config = await stripe(
      c.key,
      "billing_portal/configurations",
      opts,
      "config-" +
        cat.revision +
        "-" +
        row.cycle +
        "-" +
        Math.floor(Date.now() / 86400000)
    );
  } catch {
    // Keep cancellation and card changes available during catalogue failures.
    config = await stripe(
      c.key,
      "billing_portal/configurations",
      {
        default_return_url: root + "/portal#portal-invoices",
        "features[invoice_history][enabled]": "true",
        "features[payment_method_update][enabled]": "true",
        "features[subscription_cancel][enabled]": "true",
        "features[subscription_cancel][mode]": "at_period_end",
        "business_profile[headline]": "FixMyDoor Services",
      },
      "basic-" + Math.floor(Date.now() / 86400000)
    );
  }
  const result = await stripe(c.key, "billing_portal/sessions", {
    customer: row.stripeCustomer!,
    return_url: back,
    configuration: config.id,
  });
  return redirectUrl(result.url, "billing.stripe.com");
}
export function returnUrl(org: string | null) {
  return (
    root +
    "/portal?org=" +
    encodeURIComponent(org || "") +
    "&membership=1#portal-invoices"
  );
}

const accepted =
  /^(customer\.subscription\.(created|updated|deleted|paused|resumed)|invoice\.(paid|payment_failed|voided|marked_uncollectible)|checkout\.session\.(completed|expired))$/;
export async function reconcilePlan(
  c: Config,
  event: { type: string; id: string; data: { object: unknown } },
  read = stripe
) {
  if (!accepted.test(event.type)) return;
  const obj = z
    .object({ id: z.string().regex(/^[a-zA-Z0-9_]+$/) })
    .parse(event.data.object);
  if (await prisma.auditEvent.findUnique({ where: { id: "plan-" + event.id } }))
    return;
  let subId = obj.id,
    session,
    invoice:
      | undefined
      | {
          id: string;
          created: number;
          amount_paid: number;
          tax: number;
          status: string;
          customer: string;
          livemode: boolean;
          currency: string;
          subscription: string;
        };
  if (event.type.startsWith("checkout.")) {
    session = await read(c.key, "checkout/sessions/" + obj.id);
    if (session.mode !== "subscription" || !session.metadata?.fmd_plan) return;
    if (
      !session.livemode ||
      session.client_reference_id !== session.metadata.fmd_plan
    )
      throw Error();
    if (session.status === "expired") {
      await prisma.planMembership.updateMany({
        where: {
          id: session.client_reference_id,
          state: "pending",
          OR: [{ session: null }, { session: session.id }],
        },
        data: { state: "expired", slot: null },
      });
      return;
    }
    subId = session.subscription;
  } else if (event.type.startsWith("invoice.")) {
    invoice = await read(c.key, "invoices/" + obj.id);
    if (!invoice) throw Error();
    subId = invoice.subscription;
    if (!subId) return;
  }
  if (!/^sub_[a-zA-Z0-9]+$/.test(subId)) throw Error();
  const sub = await read(c.key, "subscriptions/" + subId);
  const id = sub.metadata?.fmd_plan;
  if (!id) return;
  const row = await prisma.planMembership.findUniqueOrThrow({ where: { id } });
  const item = sub.items.data[0],
    p = item.price;
  const tier = tiers.find(t => c.products[t.id] === p.product);
  if (
    sub.id !== subId ||
    !sub.livemode ||
    !tier ||
    sub.items.data.length !== 1 ||
    item.quantity !== 1 ||
    p.currency !== "cad" ||
    p.recurring.interval !== row.cycle ||
    p.recurring.interval_count !== 1 ||
    !/^cus_[a-zA-Z0-9]+$/.test(sub.customer) ||
    (row.subscription && row.subscription !== subId) ||
    (row.stripeCustomer && row.stripeCustomer !== sub.customer) ||
    (session &&
      (session.client_reference_id !== id ||
        (row.session && session.id !== row.session))) ||
    (invoice &&
      (!invoice.livemode ||
        invoice.currency !== "cad" ||
        invoice.customer !== sub.customer))
  )
    throw Error("Membership mismatch");
  const revision = p.metadata?.revision;
  const version =
    revision === "v1"
      ? defaults
      : rateSchema.parse(
          JSON.parse(
            (
              await prisma.auditEvent.findFirstOrThrow({
                where: { entityType: "PlanRates", id: revision || "" },
              })
            ).metadata
          )
        );
  if (
    version.find(t => t.id === tier.id)?.[row.cycle as "month" | "year"] !==
    p.unit_amount
  )
    throw Error("Unknown price");
  const released = ["canceled", "incomplete_expired"].includes(sub.status);
  await prisma.$transaction(async db => {
    if (await db.auditEvent.findUnique({ where: { id: "plan-" + event.id } }))
      return;
    const changed = await db.planMembership.updateMany({
      where: { id, updatedAt: row.updatedAt },
      data: {
        subscription: subId,
        stripeCustomer: sub.customer,
        tier: tier.id,
        revision,
        cents: p.unit_amount,
        state: sub.status,
        ends: sub.cancel_at_period_end,
        renews: sub.current_period_end,
        slot: released ? null : row.owner,
      },
    });
    if (changed.count !== 1) throw Error("Retry");
    if (invoice) {
      const data = {
        membership: id,
        issued: invoice.created,
        paid: invoice.amount_paid,
        tax: invoice.tax ?? 0,
        state: invoice.status,
      };
      await db.planInvoice.upsert({
        where: { id: invoice.id },
        create: { id: invoice.id, ...data },
        update: data,
      });
    }
    await db.auditEvent.create({
      data: {
        id: "plan-" + event.id,
        entityType: "PlanMembership",
        entityId: id,
        action: event.type,
        actorType: "SYSTEM",
        actorId: "stripe",
      },
    });
  });
}
export function billingWebhook(app: express.Express) {
  app.post(
    "/api/payments/billing/events",
    express.raw({ type: "application/json", limit: "256kb", inflate: false }),
    async (req, res) => {
      const c = billingConfig();
      if (!c) {
        res.sendStatus(404);
        return;
      }
      let ev;
      try {
        if (
          req.rawHeaders.filter(
            (s, i) => i % 2 === 0 && s.toLowerCase() === "stripe-signature"
          ).length !== 1
        )
          throw Error();
        ev = signedEnvelope(
          req.body,
          req.get("stripe-signature") || "",
          c.signing,
          undefined,
          true
        );
      } catch {
        res.sendStatus(400);
        return;
      }
      try {
        await reconcilePlan(c, ev);
        res.sendStatus(204);
      } catch {
        res.sendStatus(503);
      }
    }
  );
}
export function billingAdmin(app: express.Express, auth: RequestHandler) {
  const url = "/api/admin/billing";
  app.get(url + "/member/:customer", auth, async (req, res, next) => {
    try {
      const row = await prisma.planMembership.findUnique({
        where: { slot: req.params.customer },
      });
      res
        .set("Cache-Control", "no-store")
        .json({
          tier:
            row?.state === "active" &&
            row.renews &&
            row.renews > Date.now() / 1000
              ? row.tier
              : null,
        });
    } catch (e) {
      next(e);
    }
  });
  app.get(url, auth, async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const [cat, plans, paid, pending, overdue] = await Promise.all([
        catalogue(),
        prisma.planMembership.findMany({
          where: { slot: { not: null } },
          select: {
            tier: true,
            cycle: true,
            cents: true,
            state: true,
            ends: true,
            renews: true,
          },
        }),
        prisma.planInvoice.aggregate({
          where: { state: "paid" },
          _sum: { paid: true, tax: true },
        }),
        prisma.paymentAttempt.findMany({
          where: { provider: "STRIPE", status: { in: ["FAILED", "PENDING"] } },
          select: {
            cents: true,
            status: true,
            invoice: { select: { number: true, id: true } },
          },
          take: 50,
        }),
        prisma.planInvoice.count({
          where: { state: { in: ["open", "uncollectible"] } },
        }),
      ]);
      res.json({
        ...cat,
        supplier: billingConfig()?.smallSupplier ? await supplierWatch() : null,
        enabled: !!billingConfig()?.enabled,
        plans,
        paid: paid._sum.paid || 0,
        tax: paid._sum.tax || 0,
        pending,
        overdue,
      });
    } catch (e) {
      next(e);
    }
  });
  app.put(url, auth, async (req, res, next) => {
    const parsed = z
      .object({ rates: rateSchema, revision: z.string().max(80) })
      .strict()
      .safeParse(req.body);
    if (!req.is("application/json") || !parsed.success) {
      res.sendStatus(400);
      return;
    }
    try {
      const saved = await prisma.$transaction(async db => {
        const cat = await catalogue(db);
        if (cat.revision !== parsed.data.revision) return false;
        await db.auditEvent.create({
          data: {
            id: randomUUID(),
            entityType: "PlanRates",
            entityId: "CAD",
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: "PUBLISHED",
            metadata: JSON.stringify(parsed.data.rates),
          },
        });
        return true;
      });
      res.sendStatus(saved ? 204 : 409);
    } catch (e) {
      next(e);
    }
  });
}
