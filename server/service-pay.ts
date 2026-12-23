import { invoicePackage,localizedScope,packageTerms } from "../shared/service-prices";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "./prisma";
import { liveStripe } from "./stripe-test-config";
import { liveCheckout, payable } from "./stripe-invoice";
import { paymentPage } from "./service-pay-page";

function sign(value: string) {
  if (!process.env.SESSION_SECRET) throw Error("Missing session secret");
  return createHmac("sha256", process.env.SESSION_SECRET)
    .update("service-payment-v1/" + value)
    .digest("base64url");
}
export function payPath(id: string, now = Date.now()) {
  const value = id + "." + (now + 7 * 86400000);
  return "/api/pay-service#" + value + "." + sign(value);
}
export function paymentId(token: string, now = Date.now()) {
  const parts = /^([a-zA-Z0-9_-]{1,100})\.(\d{13})\.([\w-]{43})$/.exec(token);
  if (!parts || Number(parts[2]) <= now) return null;
  return timingSafeEqual(
    Buffer.from(parts[3]),
    Buffer.from(sign(parts[1] + "." + parts[2]))
  )
    ? parts[1]
    : null;
}

type Terms = {
  totalCents: number;
  paidCents: number;
  status: string;
  quote: {
    status: string;
    depositRequest: { amountCents: number; dueOn: string } | null;
  };
};
export function amounts(i: Terms) {
  const due = i.totalCents - i.paidCents;
  const d = i.quote.depositRequest;
  const deposit =
    !i.paidCents &&
    i.quote.status === "ACCEPTED" &&
    d &&
    d.amountCents >= 50 &&
    d.amountCents < due &&
    d.dueOn >= new Date().toISOString().slice(0, 10)
      ? d.amountCents
      : null;
  return { due, deposit };
}
export function cleared(i: Terms) {
  const required = i.quote.depositRequest?.amountCents ?? i.totalCents;
  return (
    ["PARTIALLY_PAID", "PAID"].includes(i.status) &&
    required > 0 &&
    i.paidCents >= required
  );
}
import {state,deferred,requestHelp,policy} from "./recovery";
export async function ready(tx: Prisma.TransactionClient, quoteId: string) {
  const rule = await tx.auditEvent.findUnique({
    where: { id: "prepay-" + quoteId },
  });
  if (!rule) {
    if(!liveStripe())return true;
    const quote=await tx.quotation.findUnique({where:{id:quoteId},select:{totalCents:true,invoice:{select:{status:true,paidCents:true}}}});
    return !!quote && (quote.totalCents===0 || (quote.invoice?.status==="PAID"&&quote.invoice.paidCents>=quote.totalCents));
  }
  const invoice = await tx.invoice.findUnique({
    where: { quoteId },
    include: { quote: { include: { depositRequest: true,booking:{select:{status:true,requestScope:true,visitMode:true}} } } },
  });
  if(!invoice||invoice.quote.booking?.status==="CANCELLED")return false;
  if(invoice.createdBy==="booking-advance")return invoice.status==="PAID"&&invoice.paidCents===invoice.totalCents&&invoice.quote.booking?.requestScope==="On-site inspection";
  return cleared(invoice)||await deferred(tx,invoice,invoice.quote.booking?.visitMode);
}

export async function startPayment(
  key: string,
  id: string,
  input: { deposit: boolean; cents: number },
  scope?: { customerId: string; role: string; organizationId?: string | null }
) {
  const order = await prisma.$transaction(async tx => {
    const i = await tx.invoice.findFirst({
      where: {
        id,
        ...(scope ? { quote: { customerId: scope.customerId } } : {}),
      },
      include: { quote: { include: { depositRequest: true,booking:{select:{status:true}} } } },
    });
    if (
      !i ||
      i.quote.booking?.status==="CANCELLED" || !payable(i, scope ? scope.role : "CUSTOMER") ||
      i.quote.status !== "ACCEPTED"
    )
      return null;
    const { due, deposit } = amounts(i);
    if (input.cents !== (input.deposit ? deposit : due)) return null;
    const existing = await tx.paymentAttempt.findFirst({
      where: { invoiceId: id, status: "PENDING" },
    });
    if (
      existing &&
      (existing.provider !== "STRIPE" || existing.cents !== input.cents)
    )
      return null;
    const attempt =
      existing ??
      (await tx.paymentAttempt.create({
        data: {
          invoiceId: id,
          requestKey:
            (scope ? "live-stripe-" : "link-stripe-") +
            randomUUID() +
            "-" +
            Date.now(),
          provider: "STRIPE",
          cents: input.cents,
        },
      }));
    return { attempt, number: i.number };
  });
  if (!order) return null;
  const { attempt, number } = order;
  // Keep browser return URLs stable for both retried requests and already open sessions.
  if (
    !attempt.checkoutSessionId &&
    Date.now() - Number(attempt.requestKey.split("-").pop()) > 23 * 3600000
  )
    return null;
  const session = await liveCheckout(
    key,
    attempt,
    number,
    scope?.organizationId || "",
    fetch,
    attempt.requestKey.startsWith("link-stripe-")
  );
  const saved = await prisma.paymentAttempt.updateMany({
    where: {
      id: attempt.id,
      status: "PENDING",
      OR: [{ checkoutSessionId: null }, { checkoutSessionId: session.id }],
    },
    data: { checkoutSessionId: session.id },
  });
  return saved.count === 1 ? { url: session.url, attempt: attempt.id } : null;
}

export function registerPayments(app: Express) {
  const path = "/api/pay-service";
  app.get(path, (_, res) => {
    const nonce = randomUUID();
    res.set({
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'nonce-" +
        nonce +
        "'; script-src 'nonce-" +
        nonce +
        "'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    });
    res.type("html").send(paymentPage(nonce));
  });
  app.post(path, rateLimit({ windowMs: 60000, max: 60 }), async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const input = z
      .object({
        token: z.string().max(220),assistance:z.enum(['help','stop','arrival','completion']).optional(),
        pay: z
          .object({ cents: z.number().int().positive(), deposit: z.boolean() })
          .strict()
          .optional(),
      })
      .strict()
      .safeParse(req.body);
    if (!req.is("application/json") || !input.success)
      return void res.sendStatus(400);
    try {
      const id = paymentId(input.data.token);
      if (!id) return void res.sendStatus(403);
      const config = liveStripe();
      const action=input.data.assistance;
      if(action){if(input.data.pay)return void res.sendStatus(400);await prisma.$transaction(tx=>requestHelp(tx,id,action))}
      if (input.data.pay) {
        if (!config) return void res.sendStatus(404);
        const url = await startPayment(config.key, id, input.data.pay);
        if (!url) return void res.sendStatus(409);
        return void res.json(url);
      }
      const i = await prisma.invoice.findFirst({
        where: { id, status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] } },
        include: {
          quote: { include: { depositRequest: true,booking:{select:{status:true,visitMode:true}} } },
          attempts: {
            where: { status: "PENDING" },
            select: { cents: true },
            take: 1,
          },
        },
      });
      if (!i) return void res.sendStatus(404);
      const { due, deposit } = amounts(i);
      const rule = await prisma.auditEvent.findUnique({
        where: { id: "prepay-" + i.quoteId },
      });
      const flow=await state(prisma,id);
      const pack=invoicePackage(i,i.quote.booking?.visitMode==="REMOTE");
      res.json({
        later:i.createdBy==="fixed-service"&&i.quote.booking?.visitMode==="ONSITE"&&i.quote.booking.status!=="CANCELLED"&&!i.paidCents&&!i.quote.depositRequest&&i.totalCents<(await policy(prisma)).limit*100,
        request:flow.request,approved:flow.approved?.action,stopped:flow.stop,
        packageInfo:pack?[false,true].map(fr=>({scope:localizedScope(pack.scope,fr),terms:packageTerms(pack.code,fr)})):undefined,
        awaitingVisit:i.quote.booking?.status==="PENDING",
        number: i.number,
        advance:i.createdBy==="booking-advance",
        total: i.totalCents,
        paid: i.paidCents,
        due,
        deposit,
        pending: i.attempts[0]?.cents,
        prepay: !!rule,
        cleared: cleared(i),
        canPay:
          !!config && i.quote.booking?.status!=="CANCELLED" && payable(i, "CUSTOMER") && i.quote.status === "ACCEPTED",
      });
    } catch {
      res.sendStatus(503);
    }
  });
}
