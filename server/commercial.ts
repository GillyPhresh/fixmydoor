import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { InvoiceSheet } from "../shared/InvoiceSheet";
import { deferred } from "./recovery";
import { payable as validBalance } from "./stripe-invoice";
import {applyQuote} from "./benefits";
import {payPath,registerPayments,cleared} from "./service-pay";
import {liveStripe} from "./stripe-test-config";
import {billingConfig} from "./memberships";
import {permittedTax} from "./supplier";
import { propertyTechnicians } from "./regions";
import { deliveryRoutes } from "./delivery";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express, { RequestHandler, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { assessmentInvoice, stripePaid, callAvailable, scheduleNotices } from "./remote-consultation";
import { sandboxKey } from "./payment-sandbox";
import { handleNotice,portalAlert } from "./booking-alerts";
import { instant, zoneFor } from "../shared/appointment";

const required = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max).default("");
const id = required(100);
const customer = z
  .object({
    name: required(120),
    category: z.enum(["Individual", "Business"]),
    email: z.string().trim().toLowerCase().pipe(z.union([z.email().max(160), z.literal("")])).default(""),
    phone: optional(35),
    preferredContactMethod: optional(80),
    notes: optional(3000),
  })
  .strict()
  .refine(c => Boolean(c.phone || c.email));
const property = z
  .object({
    label: required(120),
    type: z.enum(["Residential", "Commercial", "Multi-unit", "Other"]),
    address: required(250),
    city: required(100),
    province: required(100),
    postalCode: optional(20),
    country: required(80),
    accessInstructions: optional(1500),
    notes: optional(3000),
  })
  .strict();
const link = z.object({ customerId: id, propertyId: id.nullable() }).strict();
const amount = z.number().int().min(0).max(2_000_000_000);
const draft = z
  .object({
    customerId: id,
    propertyId: id.nullable(),
    bookingId: id.nullable(),
    description: required(2000),
    notes: optional(3000),
    expiresOn: z.iso.date(),
    taxLabel: optional(100),
    taxCents: amount,
    lines: z
      .array(
        z
          .object({
            kind: z.enum(["Labour", "Material"]),
            description: required(300),
            quantity: z.number().int().min(1).max(10000),
            unitCents: amount,
          })
          .strict()
      )
      .min(1)
      .max(100),
    version: z.number().int().positive().optional(),
  })
  .strict();
const summary = {
  id: true,
  name: true,
  repairType: true,
  visitMode: true,
  status: true,
  createdAt: true,
  customerId: true,
  propertyId: true,
  preferredDate: true,
  appointmentTime: true,
  timeZone: true,
} as const;
const quoteSummary = {
  invoice:{select:{id:true,status:true}},
  id: true,
  description: true,
  status: true,
  totalCents: true,
  customerId: true,
  propertyId: true,
} as const;
class Conflict extends Error {}
function checkSupplierTax(cents:number,label:string) {
  if (billingConfig()?.smallSupplier && !permittedTax(cents,label))
    throw new Conflict("GST/HST and QST collection is off. Leave tax at zero or identify separately verified PST or RST.");
}
const route =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await action(req, res);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({ error: "Check the form fields." });
        return;
      }
      if (error instanceof Conflict) {
        res.status(409).json({ error: error.message });
        return;
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        res.sendStatus(404);
        return;
      }
      res
        .status(500)
        .json({ error: "The record could not be saved or loaded." });
    }
  };
async function checkLinks(
  tx: Prisma.TransactionClient,
  data: z.infer<typeof link>,
  bookingId?: string | null
) {
  await tx.customer.findUniqueOrThrow({
    where: { id: data.customerId },
    select: { id: true },
  });
  if (
    data.propertyId &&
    !(await tx.property.count({
      where: { id: data.propertyId, customerId: data.customerId },
    }))
  )
    throw new Conflict("Choose a property belonging to this customer.");
  if (
    bookingId &&
    !(await tx.booking.count({
      where: {
        id: bookingId,
        customerId: data.customerId,
        propertyId: data.propertyId,
      },
    }))
  )
    throw new Conflict("Link the booking to this customer and property first.");
}
function periodDate(startOn: string, months: number, period: number) {
  const anchor = new Date(startOn + "T00:00:00Z");
  const first = new Date(
    Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + months * period, 1)
  );
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)
  ).getUTCDate();
  first.setUTCDate(Math.min(anchor.getUTCDate(), last));
  return first.toISOString().slice(0, 10);
}
export function registerCommercial(app: express.Express, auth: RequestHandler) {
  registerPayments(app);
  const r = express.Router();
  app.use("/api/admin/commercial", r);
  r.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  }, auth);
  r.use("/delivery", deliveryRoutes());
  r.put("/quotes/:id/deposit-request", (_req,res)=>{
    res.status(409).json({error:"Only an on-site inspection can take a deposit. Collect the full quote balance."});
  });
  r.post(
    "/bookings/:id/consultation",
    route(async (req, res) => {
      const config = z
        .object({
          quoteId: id,
          serviceType: required(120),
          durationMinutes: z.literal(20),
          availability: optional(400),
          scheduledLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
          meetingUrl: z.string().trim().url().max(500).refine(value => {
            try {
              const url = new URL(value);
              return url.origin === "https://meet.google.com" && /^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(url.pathname) && !url.username && !url.password;
            } catch {
              return false;
            }
          }, "Enter a secure Google Meet link.").transform(value => "https://meet.google.com" + new URL(value).pathname.replace(/\/$/, "")),
        })
        .strict()
        .parse(req.body);
      const bookingId = req.params.id;
      const consult = await prisma.$transaction(async tx => {
        const quote = await tx.quotation.findFirst({
          where: {
            id: config.quoteId,
            bookingId,
            status: "ACCEPTED",
            booking: { visitMode: "REMOTE" },
          },
          include: {
            invoice: { select: assessmentInvoice },
            booking: { select: { id: true, status: true, statusHistory: true, timeZone: true, serviceProvince: true, email: true, emailOptOut: true } },
          },
        });
        if (!quote || !quote.booking)
          throw new Conflict(
            "Select an accepted quotation for this remote request."
          );
        if (!["PENDING", "CONFIRMED"].includes(quote.booking.status))
          throw new Conflict("Only a pending or confirmed remote request can be scheduled.");
        if (!stripePaid(quote.invoice) || quote.invoice?.totalCents !== quote.totalCents)
          throw new Conflict(
            "Stripe must verify full payment of the assessment before confirmation."
          );
        const existingConsultation = await tx.remoteConsultation.findUnique({ where: { bookingId } });
        if (existingConsultation?.completedAt)
          throw new Conflict("A completed consultation cannot be rescheduled.");
        if (existingConsultation && existingConsultation.quoteId !== quote.id)
          throw new Conflict("Keep the original assessment invoice for rescheduling.");
        const timeZone = zoneFor(quote.booking.serviceProvince || "", quote.booking.timeZone || undefined);
        const scheduledAt = instant(config.scheduledLocal, timeZone);
        if (!Number.isFinite(scheduledAt.getTime()))
          throw new Conflict("Choose a valid local time. Times skipped or repeated at a daylight-saving change cannot be booked.");
        if (scheduledAt <= new Date())
          throw new Conflict("Choose a future appointment.");
        if (!await callAvailable(tx, bookingId, scheduledAt, config.meetingUrl))
          throw new Conflict("This time or Meet link is in use. Choose an open time and a unique link.");
        const history = (() => {
          try {
            const parsed = JSON.parse(quote.booking.statusHistory || "[]");
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })();
        if (quote.booking.status !== "CONFIRMED")
          history.push({ status: "CONFIRMED", changedAt: new Date().toISOString() });
        const consultationData = {
            bookingId,
            quoteId: config.quoteId,
            serviceType: config.serviceType,
            durationMinutes: 20,
            availability: config.availability,
            requiresPayment: true,
            scheduledAt,
            meetingUrl: config.meetingUrl,
        };
        const created = existingConsultation
          ? await tx.remoteConsultation.update({ where: { bookingId }, data: consultationData })
          : await tx.remoteConsultation.create({ data: consultationData });
        await tx.booking.update({
          where: { id: bookingId },
          data: {
            status: "CONFIRMED",
            appointmentTime: scheduledAt.toISOString(),
            timeZone,
            statusHistory: JSON.stringify(history),
          },
        });
        return { consultation: created, noticeId: await scheduleNotices(tx, bookingId, scheduledAt) };
      });
      void handleNotice(consult.noticeId).catch(() => console.warn("Remote consultation email deferred"));
      res.status(201).json(consult.consultation);
    })
  );
  r.post(
    "/bookings/:id/consultation/complete",
    route(async (req, res) => {
      const { outcome, customerSummary } = z
        .object({ outcome: required(2000), customerSummary: required(1600) })
        .strict()
        .parse(req.body);
      const result = await prisma.$transaction(async tx => {
        const call = await tx.remoteConsultation.findUnique({
          where: { bookingId: req.params.id },
          include: {
            booking: { select: { status: true, appointmentTime: true, statusHistory: true } },
            quote: { select: { status: true, invoice: { select: assessmentInvoice } } },
          },
        });
        if (!call || !call.meetingUrl || !["CONFIRMED", "IN_PROGRESS"].includes(call.booking.status) ||
            call.booking.appointmentTime !== call.scheduledAt.toISOString() ||
            call.quote.status !== "ACCEPTED" || !stripePaid(call.quote.invoice)) return null;
        const updated = await tx.remoteConsultation.updateMany({
          where: {
            bookingId: req.params.id,
            completedAt: null,
            scheduledAt: { lte: new Date() },
          },
          data: { outcome, customerSummary, completedAt: new Date() },
        });
        if (!updated.count) return null;
        const history = JSON.parse(call.booking.statusHistory || "[]");
        await tx.booking.update({
          where: { id: req.params.id },
          data: { status: "COMPLETED", statusHistory: JSON.stringify([
            ...(Array.isArray(history) ? history : []), { status: "COMPLETED", changedAt: new Date().toISOString() },
          ]) },
        });
        await tx.bookingNotice.updateMany({
          where: { bookingId: req.params.id, status: { startsWith: "REMOTE_" }, state: "queued" },
          data: { state: "skipped" },
        });
        return tx.bookingNotice.create({ data: { bookingId: req.params.id, status: "REMOTE_COMPLETION" } });
      });
      if (!result)
        throw new Conflict(
          "A confirmed consultation must have started before completion."
        );
      void handleNotice(result.id).catch(() => console.warn("Remote consultation follow-up email deferred"));
      res.sendStatus(204);
    })
  );
  r.get(
    "/properties/:id/agreements",
    route(async (req, res) => {
      const records = await prisma.maintenanceAgreement.findMany({
        where: { propertyId: req.params.id },
        include: {
          occurrences: {
            orderBy: { period: "asc" },
            include: {
              quote: {
                select: {
                  invoice: { select: { id: true } },
                  job: { select: { id: true, status: true } },
                },
              },
            },
          },
        },
      });
      res.json(
        records.map(a => ({
          ...a,
          nextOn: periodDate(a.startOn, a.months, a.occurrences.length),
        }))
      );
    })
  );
  r.post(
    "/properties/:id/agreements",
    route(async (req, res) => {
      const input = z
        .object({
          scope: required(1000),
          startOn: z.iso.date(),
          endOn: z.iso.date(),
          months: z.union([
            z.literal(1),
            z.literal(3),
            z.literal(6),
            z.literal(12),
          ]),
          cents: z.number().int().positive().max(2000000000),
          notes: optional(2000),
          authorization: required(200),
        })
        .strict()
        .parse(req.body);
      if (input.endOn < input.startOn)
        throw new Conflict("End date precedes start.");
      const agreement = await prisma.$transaction(async tx => {
        const property = await tx.property.findUniqueOrThrow({where:{id:req.params.id}});
        if (!(await propertyTechnicians(tx,property,"MAINTENANCE")).length) throw new Conflict("Verified maintenance coverage is required.");
        return tx.maintenanceAgreement.create({
          data: {
            ...input,
            propertyId: req.params.id,
            staff: String(req.session.adminId),
          },
        });
      });
      res.status(201).json(agreement);
    })
  );
  r.patch(
    "/agreements/:id",
    route(async (req, res) => {
      const input = z
        .object({
          status: z.enum(["ACTIVE", "SUSPENDED", "CANCELLED"]),
          endOn: z.iso.date().optional(),
        })
        .strict()
        .parse(req.body);
      const saved = await prisma.$transaction(async tx => {
        if(input.status==="ACTIVE"){
          const agreement = await tx.maintenanceAgreement.findUniqueOrThrow({where:{id:req.params.id},include:{property:true}});
          if (!(await propertyTechnicians(tx,agreement.property,"MAINTENANCE")).length) throw new Conflict("Verified maintenance coverage is required.");
        }
        return tx.maintenanceAgreement.updateMany({
        where: {
          id: req.params.id,
          status: { not: "CANCELLED" },
          ...(input.endOn ? { endOn: { lte: input.endOn } } : {}),
        },
        data: input,
      });
      });
      if (!saved.count)
        throw new Conflict("Agreement closed or renewal date invalid.");
      res.sendStatus(204);
    })
  );
  r.post(
    "/agreements/:id/occurrences",
    route(async (req, res) => {
      const { period } = z
        .object({ period: z.number().int().min(0).max(1200) })
        .strict()
        .parse(req.body);
      const record = await prisma.$transaction(async tx => {
        const a = await tx.maintenanceAgreement.findUniqueOrThrow({
          where: { id: req.params.id },
          include: {
            property: true,
            _count: { select: { occurrences: true } },
          },
        });
        const previous = await tx.maintenanceOccurrence.findUnique({
          where: { agreementId_period: { agreementId: a.id, period } },
        });
        if (previous) return previous;
        if (!(await propertyTechnicians(tx,a.property,"MAINTENANCE")).length) throw new Conflict("Verified maintenance coverage is required.");
        const dueOn = periodDate(a.startOn, a.months, period);
        if (
          a.status !== "ACTIVE" ||
          dueOn > a.endOn ||
          period !== a._count.occurrences
        )
          throw new Conflict(
            "This occurrence is outside the active agreement."
          );
        const quote = await tx.quotation.create({
          data: {
            customerId: a.property.customerId,
            propertyId: a.propertyId,
            description: a.scope,
            notes: "",
            status: "ACCEPTED",
            expiresOn: a.endOn,
            taxLabel: "",
            taxCents: 0,
            subtotalCents: a.cents,
            totalCents: a.cents,
            lines: {
              create: {
                position: 0,
                kind: "Labour",
                description: a.scope,
                quantity: 1,
                unitCents: a.cents,
              },
            },
          },
          include: { lines: true },
        });
        const { notes, ...snapshot } = quote;
        await tx.job.create({
          data: {
            quoteId: quote.id,
            reference: "FMD-" + randomUUID(),
            category: "MAINTENANCE",
            province: a.property.province.trim().normalize("NFC").toUpperCase(),
            city: a.property.city.trim().normalize("NFC").toUpperCase(),
            location: a.property.address,
            description: a.scope,
            agreement: JSON.stringify(snapshot),
            history: {
              create: { status: "DRAFT", actor: String(req.session.adminId) },
            },
          },
        });
        return tx.maintenanceOccurrence.create({
          data: { agreementId: a.id, period, dueOn, quoteId: quote.id },
        });
      });
      res.json(record);
    })
  );
  r.get(
    "/invoices",
    route(async (req, res) => {
      const f = z
        .object({
          q: z.string().max(150).default(""),
          status: z
            .enum(["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID"])
            .optional(),
          page: z.coerce.number().int().min(0).max(100000).default(0),
        })
        .parse(req.query);
      const invoices = await prisma.invoice.findMany({
        where: {
          status: f.status,
          OR: [
            { number: { contains: f.q } },
            { customerName: { contains: f.q } },
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 25,
        skip: f.page * 25,
        select: {
          id: true,
          number: true,
          status: true,
          customerName: true,
          totalCents: true,
          paidCents: true,
        },
      });
      res.json(invoices);
    })
  );
  r.post(
    "/invoices/:id/sandbox-attempts",
    route(async (req, res) => {
      if (!sandboxKey()) {
        res.sendStatus(404);
        return;
      }
      const { requestKey } = z
        .object({ requestKey: required(120) })
        .strict()
        .parse(req.body);
      const a = await prisma.$transaction(async tx => {
        const invoice = await tx.invoice.findUniqueOrThrow({
          where: { id: req.params.id },
        });
        const prior = await tx.paymentAttempt.findUnique({
          where: {
            invoiceId_requestKey: { invoiceId: invoice.id, requestKey },
          },
        });
        if (prior) return prior;
        if (await tx.paymentAttempt.count({ where: { invoiceId: invoice.id, provider: {in:["STRIPE_TEST","STRIPE"]}, status: "PENDING" } })) throw new Conflict("A Stripe checkout is in progress.");
        const cents = invoice.totalCents - invoice.paidCents;
        if (
          !["ISSUED", "PARTIALLY_PAID"].includes(invoice.status) ||
          cents <= 0
        )
          throw new Conflict("Invoice has no payable balance.");
        return tx.paymentAttempt.create({
          data: {
            invoiceId: invoice.id,
            requestKey,
            provider: "SYNTHETIC",
            cents,
          },
        });
      });
      res.json(a);
    })
  );
  r.get(
    "/overview",
    route(async (_req, res) => {
      const [
        requests,
        remote,
        pendingQuotes,
        acceptedQuotes,
        ready,
        scheduled,
        unbilled,
        outstanding,
        paid,
        agreements,
      ] = await prisma.$transaction([
        prisma.booking.count({ where: { status: "PENDING" } }),
        prisma.booking.count({
          where: {
            visitMode: "REMOTE",
            consultation: null,
            status: { notIn: ["CANCELLED", "COMPLETED"] },
          },
        }),
        prisma.quotation.count({
          where: { status: { in: ["DRAFT", "SENT"] } },
        }),
        prisma.quotation.count({ where: { status: "ACCEPTED" } }),
        prisma.job.count({
          where: { status: { in: ["DRAFT", "READY"] }, technicianId: null },
        }),
        prisma.job.count({ where: { status: "SCHEDULED" } }),
        prisma.job.count({
          where: { status: "COMPLETED", quote: { invoice: null } },
        }),
        prisma.invoice.count({
          where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        }),
        prisma.invoice.count({ where: { status: "PAID" } }),
        prisma.maintenanceAgreement.findMany({
          where: { status: "ACTIVE" },
          select: {
            startOn: true,
            endOn: true,
            months: true,
            scope: true,
            propertyId: true,
            property: { select: { customerId: true } },
            _count: { select: { occurrences: true } },
          },
        }),
      ]);
      const upcoming = agreements
        .map(a => ({
          due: periodDate(a.startOn, a.months, a._count.occurrences),
          end: a.endOn,
          scope: a.scope,
          customerId: a.property.customerId,
          propertyId: a.propertyId,
        }))
        .filter(a => a.due <= a.end)
        .sort((a, b) => a.due.localeCompare(b.due));
      res.json({
        counts: [
          requests,
          remote,
          pendingQuotes,
          acceptedQuotes,
          ready,
          scheduled,
          unbilled,
          outstanding,
          paid,
        ],
        upcoming,
      });
    })
  );
  r.patch(
    "/invoices/:id/draft",
    route(async (req, res) => {
      const data = z
        .object({
          description: required(2000),
          dueOn: z.iso.date(),
          gstRegistration: optional(80),
          qstRegistration: optional(80),
          gstCents: amount.default(0),
          qstCents: amount.default(0),
        })
        .strict()
        .parse(req.body);
      const totalTax = data.gstCents + data.qstCents;
      if (billingConfig()?.smallSupplier && (totalTax || data.gstRegistration || data.qstRegistration))
        throw new Conflict("Leave GST/HST and QST amounts at zero and registration fields blank.");
      if (
        (data.gstCents && !data.gstRegistration) ||
        (data.qstCents && !data.qstRegistration)
      )
        throw new Conflict(
          "Enter the verified registration for each applicable tax."
        );
      const updated = await prisma.invoice.updateMany({
        where: {
          id: req.params.id,
          status: "DRAFT",
          ...(totalTax ? { taxCents: totalTax } : {}),
        },
        data,
      });
      if (!updated.count) throw new Conflict("Only drafts can be edited.");
      res.sendStatus(204);
    })
  );
  r.post(
    "/invoices/:id/void",
    route(async (req, res) => {
      const updated = await prisma.invoice.updateMany({
        where: {
          id: req.params.id,
          status: { in: ["DRAFT", "ISSUED"] },
          paidCents: 0,
          payments: { none: {} },
          attempts: { none: { provider: {in:["STRIPE_TEST","STRIPE"]}, status: "PENDING" } },
        },
        data: { status: "VOIDED" },
      });
      if (!updated.count)
        throw new Conflict(
          "Only unpaid invoices without receipts can be voided."
        );
      res.sendStatus(204);
    })
  );
  r.post("/invoices/:id/payment-link",route(async(req,res)=>{
    const i=await prisma.invoice.findUniqueOrThrow({where:{id:req.params.id},include:{quote:{select:{status:true,booking:{select:{status:true}}}}}});
    if(!liveStripe()||!validBalance(i,"CUSTOMER")||i.quote.status!=="ACCEPTED"||i.quote.booking?.status==="CANCELLED")throw new Conflict("Issue a payable invoice first.");
    res.json({path:payPath(i.id)})
  }));
  const signInvoice = (payload: string) =>
    createHmac("sha256", process.env.SESSION_SECRET!)
      .update("invoice-view-v1/" + payload)
      .digest("base64url");
  r.post(
    "/invoices/:id/link",
    route(async (req, res) => {
      const invoice = await prisma.invoice.findUniqueOrThrow({
        where: { id: req.params.id },
      });
      if (!["ISSUED", "PAID", "PARTIALLY_PAID"].includes(invoice.status))
        throw new Conflict("Issue the invoice before sharing.");
      const payload = invoice.id + "." + String(Date.now() + 7 * 86400000);
      res.json({
        path: "/api/invoice-view#" + payload + "." + signInvoice(payload),
      });
    })
  );
  app.post(
    "/api/invoice-view",
    route(async (req, res) => {
      res.set({
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      });
      const { token } = z
        .object({ token: required(220) })
        .strict()
        .parse(req.body);
      const parts = token.split(".");
      const [invoiceId, expires, sig] = parts;
      const expected = Buffer.from(signInvoice(invoiceId + "." + expires));
      if (
        parts.length !== 3 ||
        !/^\d{13}$/.test(expires) ||
        Number(expires) <= Date.now() ||
        Buffer.byteLength(sig) !== expected.length ||
        !timingSafeEqual(expected, Buffer.from(sig))
      ) {
        res.sendStatus(403);
        return;
      }
      const viewed=await prisma.invoice.findFirstOrThrow({
          where: {
            id: invoiceId,
            status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
          },
          select: {
          quote:{select:{status:true,booking:{select:{status:true}},customer:{select:{category:true,organization:{select:{id:true}}}}}},
          status: true,
            number: true,
            customerName: true,
            description: true,
            lines: true,
            currency: true,
            subtotalCents: true,
            taxCents: true,
            taxLabel: true,
            gstRegistration: true,
            qstRegistration: true,
            gstCents: true,
            qstCents: true,
            issuedAt: true,
            totalCents: true,
            paidCents: true,
            dueOn: true,
          },
        });
      const {quote:approval,status,...publicInvoice}=viewed;
      const pay=approval.status==="ACCEPTED"&&approval.booking?.status!=="CANCELLED"&&approval.customer.category==="Individual"&&!approval.customer.organization&&liveStripe()&&validBalance(viewed,"CUSTOMER")?payPath(invoiceId):undefined;
      if(req.get("Accept")==="text/html"){
        res.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
        res.type("html").send(renderToStaticMarkup(createElement(InvoiceSheet,{bill:{...publicInvoice,status,issuedAt:viewed.issuedAt?.toISOString()},fr:req.get("X-Invoice-Language")==="fr",pay})));
        return;
      }
      res.json({...publicInvoice,status,pay});
    })
  );
  app.get("/api/invoice-view", (_req, res) => {
    const nonce = randomUUID();
    res.set({
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'nonce-" +
        nonce +
        "'; connect-src 'self'; img-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    res.type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FixMyDoor · Invoice / Facture</title><link rel="stylesheet" href="/invoice.css"></head><body class="fi-page"><main><div class="fi-tools"><button id="lang">FR</button><button id="print" disabled>Print / Imprimer</button></div><div id="sheet" aria-live="polite"></div></main><script nonce="${nonce}">
    const token=location.hash.slice(1);history.replaceState(null,"",location.pathname);const el=id=>document.getElementById(id);let fr=navigator.language.startsWith("fr");try{const lang=localStorage.getItem("fixmydoor-language");if(lang)fr=lang==="fr"}catch{}
    el("print").onclick=()=>window.print();el("lang").onclick=()=>{fr=!fr;load()};async function load(){document.documentElement.lang=fr?"fr":"en";el("lang").textContent=fr?"EN":"FR";el("lang").disabled=true;el("print").textContent=fr?"Imprimer ou enregistrer PDF":"Print or save PDF";el("print").disabled=true;const host=el("sheet");host.textContent=fr?"Chargement…":"Loading invoice…";try{if(!token)throw Error();const r=await fetch(location.pathname,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json",Accept:"text/html","X-Invoice-Language":fr?"fr":"en"},body:JSON.stringify({token})});if(!r.ok)throw Error();const doc=new DOMParser().parseFromString(await r.text(),"text/html");const sheet=doc.querySelector("article.fi-sheet");if(!sheet)throw Error();host.replaceChildren(sheet);el("print").disabled=false}catch{host.textContent=fr?"Facture indisponible. Demandez un nouveau lien à booking@fixmydoor.ca.":"Invoice unavailable. Request a new link from booking@fixmydoor.ca."}finally{el("lang").disabled=false}}load();
    </script></body></html>`);
  });
  r.get("/invoice-options",route(async(req,res)=>{
    const q = z.string().trim().max(120).parse(req.query.q ?? "");
    res.json(await prisma.quotation.findMany({
      where:{status:"ACCEPTED",invoice:null,totalCents:{gt:0},
        ...(q?{OR:[{customer:{name:{contains:q}}},{description:{contains:q}}]}:{})},
      select:{id:true,description:true,totalCents:true,createdAt:true,customer:{select:{name:true}}},
      orderBy:{createdAt:"desc"},take:30
    }));
  }));
  r.get(
    "/invoices/:id",
    route(async (req, res) => {
      const i=await prisma.invoice.findUniqueOrThrow({where:{id:req.params.id},include:{payments:{orderBy:{createdAt:"asc"}},quote:{select:{customer:{select:{email:true,category:true,organization:{select:{id:true}}}},booking:{select:{emailOptOut:true,visitMode:true,status:true}},status:true,depositRequest:{select:{amountCents:true,dueOn:true}}}}}});
      const rule=await prisma.auditEvent.findUnique({where:{id:"prepay-"+i.quoteId}});
      const c=i.quote.customer;
      const guestEmail=c.category==="Individual"&&!c.organization&&!i.quote.booking?.emailOptOut&&z.email().safeParse(c.email).success?c.email:"";
      const booking=i.quote.booking;
      const cancelled=booking?.status==="CANCELLED";
      const later=!cancelled&&await deferred(prisma,i,booking?.visitMode);
      const pending=!!(await prisma.paymentAttempt.count({where:{invoiceId:i.id,status:"PENDING"}}));
      res.set("Cache-Control","private, no-store").json({...i,guestEmail,online:!!liveStripe(),prepay:!!rule,cleared:cleared(i),later,pending,cancelled});
    })
  );
  r.post(
    "/invoices",
    route(async (req, res) => {
      const { quoteId, dueOn,applyAdvance } = z
        .object({ quoteId: id, dueOn: z.iso.date(),applyAdvance:z.string().max(120).optional() })
        .strict()
        .parse(req.body);
      const invoice = await prisma.$transaction(async tx => {
        const quote = await tx.quotation.findUniqueOrThrow({
          where: { id: quoteId },
          include: {
            customer: { select: { name: true } },
            lines: { orderBy: { position: "asc" } },
          },
        });
        if (quote.status !== "ACCEPTED")
          throw new Conflict("Accept the quotation before billing.");
        checkSupplierTax(quote.taxCents,quote.taxLabel);
        const existing=await tx.invoice.findUnique({where:{quoteId}});
        if(existing)return existing;
        if(quote.bookingId){
          if(await tx.stripePaymentRequest.count({where:{bookingId:quote.bookingId,status:{in:["CREATING","OPEN","PAID"]}}}))
            throw new Conflict("Reconcile the separate Stripe payment request before issuing another bill.");
          const prior=await tx.invoice.findFirst({where:{createdBy:"booking-advance",quote:{bookingId:quote.bookingId},status:{not:"VOIDED"}},include:{attempts:true,payments:true,quote:true}});
          if(prior){
            if(quote.totalCents>99999999||await tx.booking.count({where:{id:quote.bookingId,status:"CANCELLED"}}))throw new Conflict("Review the service status and invoice total before applying payment.");
            if(prior.quote.customerId!==quote.customerId||prior.quoteId===quoteId||prior.currency!==quote.currency||prior.quote.bookingId!==quote.bookingId||prior.attempts.some(a=>a.status==="PENDING"))throw new Conflict("Review the booking deposit and any pending Stripe payment before billing.");
            if(prior.status!=="PAID"||prior.paidCents!==prior.totalCents||prior.payments.some(p=>p.cents<0)||prior.payments.reduce((sum,p)=>sum+p.cents,0)!==prior.paidCents)throw new Conflict("Review or void the unpaid booking deposit before billing.");
            const balance=quote.totalCents-prior.paidCents;
            if(balance<0||balance>0&&balance<50)throw new Conflict("Review the deposit and refund or adjust the quote before billing.");
            if(applyAdvance!==[prior.id,prior.paidCents,balance].join("-"))throw new Conflict("APPLY_ADVANCE "+prior.id+" "+prior.paidCents+" "+balance);
            const updated=await tx.invoice.update({where:{id:prior.id},data:{quoteId,createdBy:"booking-balance",description:quote.description,lines:JSON.stringify(quote.lines.map(({kind,description,quantity,unitCents})=>({kind,description,quantity,unitCents}))),subtotalCents:quote.subtotalCents,taxLabel:quote.taxLabel,taxCents:quote.taxCents,totalCents:quote.totalCents,dueOn,status:balance?"PARTIALLY_PAID":"PAID"}});
            await tx.auditEvent.create({data:{id:"apply-"+prior.id,actorType:"ADMIN",actorId:String(req.session.adminId),entityType:"Invoice",entityId:prior.id,action:"BOOKING_DEPOSIT_APPLIED",metadata:JSON.stringify({originalQuote:prior.quoteId,originalCents:prior.totalCents,quoteId,total:quote.totalCents})}});
            await tx.auditEvent.create({data:{id:"prepay-"+quoteId,actorType:"ADMIN",actorId:String(req.session.adminId),entityType:"Invoice",entityId:prior.id,action:"PREPAYMENT_REQUIRED"}});
            if(balance)await tx.billingNotice.create({data:{id:"balance-"+prior.id,invoiceId:prior.id,kind:"Invoice"}});
            return updated;
          }
          if(await tx.auditEvent.findFirst({where:{id:"prepay-"+quote.id,action:"PREPAYMENT_REQUIRED"}})||await tx.invoice.count({where:{createdBy:"booking-balance",quote:{bookingId:quote.bookingId}}}))throw new Conflict("This booking already has a deposit invoice. Review its payment record.");
        }
        return tx.invoice.upsert({
          where: { quoteId },
          update: {},
          create: {
            number: "INV-" + randomUUID().toUpperCase(),
            quoteId,
            customerName: quote.customer.name,
            description: quote.description,
            lines: JSON.stringify(
              quote.lines.map(({ kind, description, quantity, unitCents }) => ({
                kind,
                description,
                quantity,
                unitCents,
              }))
            ),
            subtotalCents: quote.subtotalCents,
            taxLabel: quote.taxLabel,
            taxCents: quote.taxCents,
            totalCents: quote.totalCents,
            dueOn,
            createdBy: String(req.session.adminId),
          },
        });
      });
      res.json(invoice);
    })
  );
  r.post(
    "/invoices/:id/offline",
    route(async (req, res) => {
      const input = z
        .object({
          method: z.enum(["CASH", "CHEQUE", "BANK_TRANSFER"]),
          reference: required(100),
          cents: z.number().int().positive().max(2000000000),
        })
        .strict()
        .parse(req.body);
      await prisma.$transaction(async tx => {
        const invoice = await tx.invoice.findUniqueOrThrow({
          where: { id: req.params.id },
        });
        const previous = await tx.invoicePayment.findUnique({
          where: {
            method_reference: {
              method: input.method,
              reference: input.reference,
            },
          },
        });
        if (previous) {
          if (
            previous.invoiceId === invoice.id &&
            previous.cents === input.cents
          )
            return;
          throw new Conflict("Payment reference already recorded.");
        }
        if (
          !["ISSUED", "PARTIALLY_PAID"].includes(invoice.status) ||
          input.cents > invoice.totalCents - invoice.paidCents
        )
          throw new Conflict(
            "Payment exceeds the open balance or invoice is closed."
          );
        if (await tx.paymentAttempt.count({ where: { invoiceId: invoice.id, provider: {in:["STRIPE_TEST","STRIPE"]}, status: "PENDING" } })) {
          throw new Conflict("A Stripe checkout is in progress for this invoice.");
        }
        const paidCents = invoice.paidCents + input.cents;
        const saved = await tx.invoice.updateMany({
          where: {
            id: invoice.id,
            status: invoice.status,
            paidCents: invoice.paidCents,
          },
          data: {
            paidCents,
            status:
              paidCents === invoice.totalCents ? "PAID" : "PARTIALLY_PAID",
          },
        });
        if (!saved.count)
          throw new Conflict("Invoice changed. Refresh the balance.");
        const receipt=await tx.invoicePayment.create({
          data: {
            ...input,
            invoiceId: invoice.id,
            actor: String(req.session.adminId),
          },
        });
        await tx.billingNotice.create({data:{id:"receipt-"+receipt.id,invoiceId:invoice.id,paymentId:receipt.id,kind:"Receipt"}});
      });
      res.sendStatus(204);
    })
  );
  r.post(
    "/invoices/:id/issue",
    route(async (req, res) => {
      await prisma.$transaction(async tx=>{
      if (billingConfig()?.smallSupplier) {
        const draft = await tx.invoice.findUniqueOrThrow({where:{id:req.params.id}});
        checkSupplierTax(draft.taxCents,draft.taxLabel);
        if(draft.gstCents || draft.qstCents || draft.gstRegistration || draft.qstRegistration)
          throw new Conflict("Review the tax on this draft before issuing it.");
      }
      const linked = await tx.invoice.findUniqueOrThrow({where:{id:req.params.id},select:{quote:{select:{booking:{select:{status:true,email:true,requestScope:true}}}}}});
      const source=linked.quote.booking;
      if(source?.status==="CANCELLED")throw new Conflict("Cancelled service requests cannot be billed.");
      if(source && ["Manual phone request","Manual email request"].includes(source.requestScope||"") &&
         req.body?.guestEmail && req.body.guestEmail!==source.email)
        throw new Conflict("Verify the email against the original booking before billing.");
      const result = await tx.invoice.updateMany({
        where: { id: req.params.id, status: "DRAFT" },
        data: { status: "ISSUED", issuedAt: new Date() },
      });
      if (!result.count)
        throw new Conflict("Only draft invoices can be issued.");
      if (liveStripe()) {
        const i=await tx.invoice.findUniqueOrThrow({where:{id:req.params.id},include:{quote:{include:{job:true,depositRequest:true}}}});
        if(i.quote.job && !["DRAFT","READY"].includes(i.quote.job.status))throw new Conflict("Review the existing assignment before requiring prepayment.");
        if(i.totalCents<50||i.totalCents>99999999)throw new Conflict("Review the invoice amount before requiring prepayment.");
        const d=i.quote.depositRequest;
        if(d && (d.amountCents<50||d.amountCents>i.totalCents||d.dueOn<new Date().toISOString().slice(0,10)))throw new Conflict("Review the agreed deposit amount and date.");
        await tx.auditEvent.create({data:{id:"prepay-"+i.quoteId,actorType:"ADMIN",actorId:req.session.adminId!,entityType:"Invoice",entityId:i.id,action:"PREPAYMENT_REQUIRED"}});
      }
      if(req.body?.guestEmail){
        const i=await tx.invoice.findUniqueOrThrow({where:{id:req.params.id},include:{quote:{include:{customer:{include:{organization:true}},booking:true}}}});
        const c=i.quote.customer;
        if(!liveStripe()||c.category!=="Individual"||c.organization||i.quote.booking?.emailOptOut||!z.email().safeParse(c.email).success||c.email!==req.body.guestEmail)
          throw new Conflict("Review the customer email before issuing.");
        await tx.auditEvent.create({data:{id:"guest-pay-"+i.id,actorType:"ADMIN",actorId:req.session.adminId!,entityType:"Invoice",entityId:i.id,action:"GUEST_PAYMENT_EMAIL_APPROVED",metadata:JSON.stringify({addressHash:createHmac("sha256",process.env.SESSION_SECRET!).update(c.email.trim().toLowerCase()).digest("hex")})}});
      }
      await tx.billingNotice.create({data:{id:"issue-"+req.params.id,invoiceId:req.params.id,kind:"Invoice"}});
      });
      res.sendStatus(204);
    })
  );
  r.get(
    "/customers",
    route(async (req, res) => {
      const { q, category, page } = z
        .object({
          q: optional(120),
          category: z.enum(["Individual", "Business"]).optional(),
          page: z.coerce.number().int().min(0).max(100000).default(0),
        })
        .parse(req.query);
      res.json(
        await prisma.customer.findMany({
          where: {
            category,
            OR: ["name", "email", "phone"].map(key => ({
              [key]: { contains: q },
            })),
          },
          select: { id: true, name: true, category: true },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          skip: page * 40,
          take: 40,
        })
      );
    })
  );
  r.post(
    "/customers",
    route(async (req, res) =>
      res
        .status(201)
        .json(await prisma.customer.create({ data: customer.parse(req.body) }))
    )
  );
  r.put(
    "/customers/:id",
    route(async (req, res) =>
      res.json(
        await prisma.customer.update({
          where: { id: req.params.id },
          data: customer.parse(req.body),
        })
      )
    )
  );
  r.get(
    "/customers/:id",
    route(async (req, res) =>
      res.json(
        await prisma.customer.findUniqueOrThrow({
          where: { id: req.params.id },
          include: {
            properties: { orderBy: { label: "asc" } },
            bookings: { select: summary, orderBy: { createdAt: "desc" } },
            quotations: {
              select: quoteSummary,
              orderBy: { createdAt: "desc" },
            },
          },
        })
      )
    )
  );
  r.post(
    "/customers/:id/properties",
    route(async (req, res) =>
      res.status(201).json(
        await prisma.property.create({
          data: {
            ...property.parse(req.body),
            customer: { connect: { id: req.params.id } },
          },
        })
      )
    )
  );
  r.put(
    "/properties/:id",
    route(async (req, res) =>
      res.json(
        await prisma.property.update({
          where: { id: req.params.id },
          data: property.parse(req.body),
        })
      )
    )
  );
  const directoryQuery = z.object({
    q: optional(120),
    page: z.coerce.number().int().min(0).max(100000).default(0),
  });
  r.get(
    "/properties",
    route(async (req, res) => {
      const { q, page } = directoryQuery.parse(req.query);
      res.json(
        await prisma.property.findMany({
          where: {
            OR: [{ label: { contains: q } }, { address: { contains: q } }],
          },
          select: { id: true, label: true, customerId: true, address: true },
          orderBy: [{ label: "asc" }, { id: "asc" }],
          skip: page * 40,
          take: 40,
        })
      );
    })
  );
  r.get(
    "/quotes",
    route(async (req, res) => {
      const { q, page } = directoryQuery.parse(req.query);
      res.json(
        await prisma.quotation.findMany({
          where: {
            OR: [{ description: { contains: q } }, { id: { contains: q } }],
          },
          select: quoteSummary,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: page * 40,
          take: 40,
        })
      );
    })
  );
  r.get(
    "/bookings",
    route(async (req, res) => {
      const { remote, q, page } = z
        .object({
          remote: z.enum(["yes", "no"]).default("no"),
          q: optional(120),
          page: z.coerce.number().int().min(0).max(100000).default(0),
        })
        .parse(req.query);
      res.json(
        await prisma.booking.findMany({
          where: {
            visitMode: remote === "yes" ? "REMOTE" : undefined,
            OR: [{ name: { contains: q } }, { id: { contains: q } }],
          },
          select: summary,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          take: 40,
          skip: page * 40,
        })
      );
    })
  );
  // One agreed labour line for staff intake. Issuing and sending still require invoice review.
  r.post("/bookings/:id/payment-draft",route(async (req,res)=>{
    const data=z.object({
      description:z.string().trim().min(3).max(160),
      amountCents:z.number().int().min(50).max(2500000),
      email:z.email().max(100),agreed:z.literal(true),
    }).strict().parse(req.body);
    const actorId=String(req.session.adminId);
    const draft=await prisma.$transaction(async tx=>{
      const b=await tx.booking.findUniqueOrThrow({where:{id:req.params.id},include:{customer:{include:{organization:true}}}});
      const c=b.customer;
      if(!["Manual phone request","Manual email request"].includes(b.requestScope||"")||
         !c||c.category!=="Individual"||c.organization||b.emailOptOut||((b.email||c.email)&&(b.email!==data.email||c.email!==data.email))||
         !["PENDING","CONFIRMED"].includes(b.status)||b.paymentStatus||b.invoiceStatus||b.quoteAmount)
        throw new Conflict("Check the request, customer email and existing payment details before billing.");
      if(await tx.quotation.count({where:{bookingId:b.id}})||
         await tx.stripePaymentRequest.count({where:{bookingId:b.id,status:{in:["CREATING","OPEN","PAID"]}}}))
        throw new Conflict("Review the existing quote or payment link for this request.");
      if(!b.email){
        // Complete a new, isolated phone intake only. Never redirect an existing account's invoices.
        const added=await tx.customer.updateMany({
          where:{id:c.id,email:"",portalAccounts:{none:{}},invitations:{none:{}},quotations:{none:{}},bookings:{none:{id:{not:b.id}}}},
          data:{email:data.email}
        });
        if(!added.count)throw new Conflict("Confirm this email on the customer profile first.");
        await tx.booking.update({where:{id:b.id},data:{email:data.email}});
      }
      checkSupplierTax(0,"");
      const line={kind:"Labour",description:data.description,quantity:1,unitCents:data.amountCents};
      const totals={description:data.description,taxLabel:"",taxCents:0,subtotalCents:data.amountCents,totalCents:data.amountCents};
      const dueOn=new Date(Date.now()+86400000).toISOString().slice(0,10);
      const q=await tx.quotation.create({data:{
        ...totals,customerId:c.id,bookingId:b.id,propertyId:b.propertyId,
        status:"ACCEPTED",notes:"Management confirmed the customer agreed to the service and price by phone or email.",
        expiresOn:dueOn,lines:{create:{...line,position:0}},
      }});
      const invoice=await tx.invoice.create({data:{
        ...totals,number:"INV-"+randomUUID().toUpperCase(),quoteId:q.id,customerName:c.name,
        lines:JSON.stringify([line]),dueOn,createdBy:actorId,
      }});
      await tx.auditEvent.create({data:{actorType:"ADMIN",actorId,entityType:"Invoice",entityId:invoice.id,
        action:"STAFF_PRICE_AGREEMENT_RECORDED",metadata:JSON.stringify({bookingId:b.id,amountCents:data.amountCents})}});
      return {id:invoice.id};
    });
    res.status(201).json(draft);
  }));
  r.get(
    "/bookings/:id",
    route(async (req, res) => {
      const b = await prisma.booking.findUniqueOrThrow({
        where: { id: req.params.id },
        select: {
          ...summary,
          email: true,
          phone: true,
          address: true,
          message: true,
          preferredContactMethod: true,
          photos: true,
          adminNotes: true,
          requestScope:true, emailOptOut:true, paymentStatus:true, invoiceStatus:true, quoteAmount:true,
          consultation: true,
          quotations: {
            where: { status: "ACCEPTED" },
            select: {
              id: true,
              description: true,
              totalCents: true,
              invoice: { select: assessmentInvoice },
            },
          },
        },
      });
      const photos: unknown = b.photos ? JSON.parse(b.photos) : [];
      res.json({
        ...b,
        quotations: b.quotations.map(q => ({
          ...q, invoice: q.invoice && { id: q.invoice.id, status: q.invoice.status,
            verified: stripePaid(q.invoice) && q.invoice.totalCents === q.totalCents },
        })),
        photos: Array.isArray(photos)
          ? photos.map(
              (_, i) =>
                "/api/admin/bookings/" +
                encodeURIComponent(b.id) +
                "/photos/" +
                i
            )
          : [],
      });
    })
  );
  r.put(
    "/bookings/:id/link",
    route(async (req, res) => {
      const data = link.parse(req.body);
      await prisma.$transaction(async tx => {
        await checkLinks(tx, data);
        if (await tx.quotation.count({ where: { bookingId: req.params.id } }))
          throw new Conflict(
            "A quotation already uses this booking association."
          );
        await tx.booking.update({ where: { id: req.params.id }, data });
      });
      res.sendStatus(204);
    })
  );
  r.get(
    "/quotes/:id",
    route(async (req, res) =>
      res.json(
        await prisma.quotation.findUniqueOrThrow({
          where: { id: req.params.id },
          include: {
            lines: { orderBy: { position: "asc" } },
            customer: { select: { id: true, name: true } },
            property: { select: { id: true, label: true } }, depositRequest: { select: { amountCents: true, dueOn: true, agreedTermsReference: true } },
          },
        })
      )
    )
  );
  const saveDraft = route(async (req, res) => {
    const data = draft.parse(req.body);
    const { lines, version, ...header } = data;
    const subtotalCents = lines.reduce(
      (sum, line) => sum + line.quantity * line.unitCents,
      0
    );
    const totalCents = subtotalCents + header.taxCents;
    amount.parse(totalCents);
    checkSupplierTax(header.taxCents,header.taxLabel);
    if (header.taxCents && !header.taxLabel)
      throw new Conflict("Identify the tax being applied.");
    const result = await prisma.$transaction(async tx => {
      await checkLinks(tx, header, header.bookingId);
      const record = { ...header, subtotalCents, totalCents };
      const items = lines.map((line, position) => ({ ...line, position }));
      if (!req.params.id)
        return tx.quotation.create({
          data: { ...record, lines: { create: items } },
        });
      if (
        !version ||
        !(
          await tx.quotation.updateMany({
            where: { id: req.params.id, status: "DRAFT", version },
            data: { ...record, version: { increment: 1 } },
          })
        ).count
      )
        throw new Conflict("This draft has changed. Reload the quotation.");
      await tx.quoteLine.deleteMany({ where: { quotationId: req.params.id } });
      return tx.quotation.update({
        where: { id: req.params.id },
        data: { lines: { create: items } },
      });
    });
    res.status(req.params.id ? 200 : 201).json(result);
  });
  r.post("/quotes", saveDraft);
  r.put("/quotes/:id", saveDraft);
  r.patch(
    "/quotes/:id/status",
    route(async (req, res) => {
      const { status, version } = z
        .object({
          status: z.enum(["SENT", "ACCEPTED", "DECLINED", "EXPIRED"]),
          version: z.number().int().positive(),
        })
        .strict()
        .parse(req.body);
      const today = new Date().toISOString().slice(0, 10);
      const expiry =
        status === "EXPIRED"
          ? { lt: today }
          : status === "DECLINED"
            ? undefined
            : { gte: today };
      if (billingConfig()?.smallSupplier && (status==="SENT" || status==="ACCEPTED")) {
        const draft=await prisma.quotation.findUniqueOrThrow({where:{id:req.params.id}});
        checkSupplierTax(draft.taxCents,draft.taxLabel);
      }
      const result = await prisma.$transaction(async tx=>{
        const changed = await tx.quotation.updateMany({
        where: {
          id: req.params.id,
          status: status === "SENT" ? "DRAFT" : "SENT",
          expiresOn: expiry,
          version,
        },
        data: { status, version: { increment: 1 } },
      });
      if(changed.count&&status==="SENT")await applyQuote(tx,req.params.id);
      return changed;
      });
      if (!result.count)
        throw new Conflict(
          "This status change is unavailable. Check the expiry and reload."
        );
      if(status==="SENT")await portalAlert("quote",req.params.id);
      res.sendStatus(204);
    })
  );
}
