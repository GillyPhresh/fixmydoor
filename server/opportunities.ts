import { readFile, stat } from "node:fs/promises";
import type { Express, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { regionInput, coversLocation } from "./regions";
import { cityKey } from "../shared/regions";
import { prisma } from "./prisma";
const field = z.string().trim().min(1).max(300);
const row = z.object({
  id: field,
  name: field,
  businessEmail: z.email().optional(),
  businessPhone: field.optional(),
  type: field,
  region: field,
  location: field,
  fit: field,
  signal: field,
  source: field,
  serviceRegion: regionInput.optional(),
});
const invitation = z
  .object({
    purpose: z.literal("VENDOR_ENQUIRIES"),
    verifiedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    evidence: z
      .string()
      .trim()
      .min(12)
      .max(180)
      .refine(s => !/@|\d{4}|https?:/i.test(s)),
  })
  .strict();
const catalog = z
  .array(row.extend({ invitation: invitation.optional() }))
  .max(5000);
export async function approvedRows(file: string) {
  if ((await stat(file)).size > 2000000) throw Error("Oversize feed");
  return catalog.parse(JSON.parse(await readFile(file, "utf8")));
}
export function approvedPartner(
  r: z.infer<typeof catalog>[number],
  now: number
) {
  const email = r.businessEmail?.trim().toLowerCase(),
    inv = r.invitation;
  if (
    !email ||
    !inv ||
    !URL.canParse(r.source) ||
    !/^https:\/\//.test(r.source)
  )
    return;
  const url = new URL(r.source);
  if (
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    url.pathname === "/" ||
    (!url.hostname.endsWith(".ca") && !url.hostname.endsWith(".com")) ||
    /@|%40/.test(r.source)
  )
    return;
  const [role, domain] = email.split("@");
  if (
    !/^(?:vendors?|procurement|maintenance|partnerships|achats|fournisseurs|approvisionnement|contractors|partenaires)$/.test(
      role
    ) ||
    url.hostname.replace(/^www\./, "") !== domain
  )
    return;
  const checked = Date.parse(inv.verifiedOn);
  if (
    !(
      checked <= now &&
      checked >= now - 14 * 86400000 &&
      Date.parse(inv.expiresOn) >= now
    ) ||
    [inv.verifiedOn, inv.expiresOn].some(
      v => !new Date(v).toISOString().startsWith(v)
    )
  )
    return;
  if (
    !/vendor|supplier|contractor|fournisseur|entrepreneur|partenair/i.test(
      inv.evidence
    ) ||
    !/email|e-mail|courriel/i.test(inv.evidence) ||
    /do not|no longer|not accepting|aucun|refus/i.test(inv.evidence)
  )
    return;
  return {
    name: r.name,
    city: r.location,
    province: r.region,
    kind: /condo|strata|copropri/i.test(r.type)
      ? "condo"
      : /property|owner|immo/i.test(r.type)
        ? "property"
        : "business",
    en: r.fit,
    fr: r.fit,
    url: r.source,
    state: "matched",
    checked: now,
    verifiedOn: inv.verifiedOn,
    expiresOn: inv.expiresOn,
    email,
    evidence: inv.evidence,
  };
}
const filters = z
  .object({
    q: z.string().trim().max(120).default(""),
    region: z.string().trim().max(120).default(""),
    serviceFit: z.string().trim().max(120).default(""),
  })
  .strict();
const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function registerOpportunities(app: Express, staff: RequestHandler) {
  app.get(
    "/api/admin/opportunities",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    staff,
    rateLimit({
      windowMs: 60_000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    async (req, res) => {
      const params = filters.safeParse(req.query);
      if (!params.success) {
        res.sendStatus(400);
        return;
      }
      const file = process.env.FMD_APPROVED_OPPORTUNITIES_FILE;
      if (!file) {
        res.json({ configured: false, opportunities: [] });
        return;
      }
      try {
        const rows = await approvedRows(file);
        const { q, region, serviceFit } = params.data;
        const unique = new Map(rows.map(item => [item.id, item]));
        const matches = [...unique.values()].filter(
          item =>
            normalize(item.region).includes(normalize(region)) &&
            normalize(item.fit).includes(normalize(serviceFit)) &&
            normalize(
              [
                item.name,
                item.location,
                item.signal,
                item.source,
                item.fit,
              ].join(" ")
            ).includes(normalize(q))
        );
        const scoped = matches.some(item => item.serviceRegion);
        const [rules, grants] = scoped
          ? await Promise.all([
              prisma.regionalCoverage.findMany({
                select: {
                  province: true,
                  city: true,
                  category: true,
                  fsa: true,
                  active: true,
                },
              }),
              prisma.serviceGrant.findMany({
                where: {
                  technician: { status: "APPROVED", available: true },
                  expiresOn: { gte: new Date().toISOString().slice(0, 10) },
                },
                select: { province: true, city: true, category: true },
              }),
            ])
          : [[], []];
        const ranked = matches
          .map(item => {
            const s = item.serviceRegion;
            const available =
              !!s &&
              !!s.city &&
              coversLocation(
                rules.filter(
                  r =>
                    r.category === s.category &&
                    r.province === s.province &&
                    (!r.city || r.city === s.city)
                ),
                s.fsa
              ) &&
              grants.some(
                g =>
                  g.category === s.category &&
                  g.province === s.province &&
                  cityKey(g.city) === s.city
              );
            return {
              ...item,
              businessEmail: approvedPartner(item, Date.now())?.email,
              readiness: s
                ? available
                  ? "LOCAL_CAPACITY"
                  : "EXPANSION"
                : "REVIEW",
            };
          })
          .sort(
            (a, b) =>
              Number(b.readiness === "LOCAL_CAPACITY") -
              Number(a.readiness === "LOCAL_CAPACITY")
          );
        res.json({
          configured: true,
          total: matches.length,
          opportunities: ranked.slice(0, 100),
        });
      } catch {
        res
          .status(503)
          .json({ error: "Approved opportunity source unavailable." });
      }
    }
  );
}
