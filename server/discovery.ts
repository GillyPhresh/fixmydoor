import { z } from "zod";
import { createHash } from "node:crypto";
import type { Express } from "express";
import { prisma } from "./prisma";
import { provinces } from "../shared/regions";

const day = 86400000;
const clean = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    .refine(v => !/@|https?:|[\x00-\x1f]|\d(?:[\s().-]*\d){9}/i.test(v));
export const report = z
  .array(
    z
      .object({
        province: z.enum(provinces),
        kind: z.enum(["home", "business", "trade"]),
        city: clean(60),
        need: clean(180),
        date: z
          .string()
          .regex(/^\d{4}-\d\d-\d\d$/)
          .refine(s => {
            const at = Date.parse(s),
              today = Math.floor(Date.now() / day) * day;
            return (
              at <= today &&
              at >= today - 14 * day &&
              new Date(at).toISOString().startsWith(s)
            );
          }),
        url: z
          .string()
          .max(650)
          .url()
          .refine(v => {
            if (!URL.canParse(v)) return false;
            const u = new URL(v);
            return (
              u.protocol === "https:" &&
              !u.username &&
              !u.password &&
              !u.port &&
              /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
              !u.hostname.endsWith(".local") &&
              u.pathname !== "/" &&
              !/%40|@/i.test(v)
            );
          })
          .transform(v => {
            const u = new URL(v);
            u.hash = "";
            for (const k of [...u.searchParams.keys()])
              if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
            u.searchParams.sort();
            return u.href.replace(/\/$/, "");
          }),
      })
      .strict()
  )
  .max(80);
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const type = "Discovery";
export async function fresh() {
  const rows = await prisma.auditEvent.findMany({
    where: {
      entityType: type,
      action: "FOUND",
      createdAt: { gte: new Date(Date.now() - 16 * day) },
    },
    orderBy: { createdAt: "desc" },
    take: 1200,
  });
  const decisions = await prisma.auditEvent.findMany({
    where: {
      entityType: type,
      action: "REVIEWED",
      createdAt: { gte: new Date(Date.now() - 16 * day) },
    },
    select: { entityId: true, metadata: true },
  });
  const approved = new Map(decisions.map(d => [d.entityId, d.metadata]));
  return rows
    .flatMap(r => {
      const data = report.safeParse([JSON.parse(r.metadata)]);
      return data.success
        ? [
            {
              ...data.data[0],
              id: r.id,
              approved: approved.get(r.id) || "",
              foundAt: r.createdAt.toISOString(),
            },
          ]
        : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}
export function registerDiscovery(app: Express, path: string) {
  app.get(path, async (_, res) => {
    try {
      res.json(await fresh());
    } catch {
      res.sendStatus(503);
    }
  });
  app.post(path, async (req, res) => {
    const actorId = req.session?.adminId;
    if (!actorId || !req.is("application/json")) return res.sendStatus(400);
    const input = z
      .union([
        z.object({ rows: report }).strict(),
        z
          .object({
            id: z.string().regex(/^lead-[a-f0-9]{64}$/),
            body: z.string().trim().min(15).max(1500),
          })
          .strict(),
      ])
      .safeParse(req.body);
    if (!input.success) return res.sendStatus(400);
    const actor = { actorType: "admin", actorId, entityType: type };
    try {
      if ("rows" in input.data) {
        const rows = input.data.rows;
        const count = await prisma.$transaction(async tx => {
          let count = 0;
          for (const row of rows) {
            const id = "lead-" + sha(row.url);
            if (await tx.auditEvent.findUnique({ where: { id } })) continue;
            await tx.auditEvent.create({
              data: {
                ...actor,
                id,
                entityId: id,
                action: "FOUND",
                metadata: JSON.stringify(row),
              },
            });
            count++;
          }
          return count;
        });
        return res.json({ count });
      }
      const { id, body } = input.data;
      if (!(await fresh()).some(r => r.id === id && !r.approved))
        return res.sendStatus(409);
      await prisma.auditEvent.create({
        data: {
          ...actor,
          id: "review-" + id,
          entityId: id,
          action: "REVIEWED",
          metadata: body,
        },
      });
      res.json({ ok: true });
    } catch {
      res.sendStatus(503);
    }
  });
}
