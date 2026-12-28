import {portalAlert} from "./booking-alerts";
import express from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "./prisma";
import { z } from "zod";

export function inbox(staff: boolean) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!(staff ? req.session.adminId : req.session.portalAccountId))
      return res.sendStatus(401);
    next();
  });
  router.get("/unread",async(req,res,next)=>{
    try {
      const unread=await prisma.supportMessage.count({where:{staff:!staff,readAt:null,...(staff?{}:{accountId:req.session.portalAccountId!})}});
      res.json({unread});
    }catch(err){next(err)}
  });
  router.get("/", async (req, res, next) => {
    try {
      const accountId = staff
        ? String(req.query.account || "")
        : req.session.portalAccountId!;
      if (!accountId) {
        const threads = await prisma.supportMessage.groupBy({
          by: ["accountId"],
          _max: { createdAt: true },
          orderBy: { _max: { createdAt: "desc" } },
        });
        const profiles = await prisma.portalAccount.findMany({
          where: { id: { in: threads.map(t => t.accountId) } },
          select: { id: true, name: true, kind: true, email: true },
        });
        const pending = await prisma.supportMessage.groupBy({
          by: ["accountId"],
          where: { staff: false, readAt: null },
          _count: true,
        });
        return res.json({
          threads: threads
            .map(t => ({
              ...profiles.find(p => p.id === t.accountId),
              updated: t._max.createdAt,
              unread:
                pending.find(p => p.accountId === t.accountId)?._count || 0,
            }))
            .filter(t => t.id),
        });
      }
      const before = Number(req.query.before);
      const rows = await prisma.supportMessage.findMany({
        where: {
          accountId,
          ...(Number.isSafeInteger(before) && before > 0
            ? { id: { lt: before } }
            : {}),
        },
        orderBy: { id: "desc" },
        take: 51,
        select: {
          id: true,
          staff: true,
          body: true,
          createdAt: true,
          readAt: true,
        },
      });
      res.json({
        more: rows.length > 50,
        messages: rows.slice(0, 50).reverse(),
      });
    } catch (err) {
      next(err);
    }
  });
  router.post(
    "/",
    rateLimit({ windowMs: 60000, max: 30 }),
    async (req, res, next) => {
      const parsed = z
        .object({
          account: z.string().max(100).optional(),
          body: z.string().trim().min(1).max(1500),
          token: z.string().uuid(),
        })
        .strict()
        .safeParse(req.body);
      if (!parsed.success) return res.sendStatus(400);
      const accountId = staff
        ? parsed.data.account
        : req.session.portalAccountId;
      if (!accountId) return res.sendStatus(400);
      try {
        if (
          staff &&
          !(await prisma.supportMessage.findFirst({
            where: { accountId, staff: false },
          }))
        )
          return res.sendStatus(404);
        const token =
          (staff ? req.session.adminId : req.session.portalAccountId) +
          ":" +
          accountId +
          ":" +
          parsed.data.token;
        const message=await prisma.supportMessage.upsert({
          where: { token },
          create: { accountId, staff, token, body: parsed.data.body },
          update: {},
        });
        if(staff)await portalAlert("message",String(message.id));
        res.sendStatus(204);
      } catch (err) {
        next(err);
      }
    }
  );
  router.post("/read", async (req, res, next) => {
    const accountId = staff ? req.body?.account : req.session.portalAccountId;
    const ids = req.body?.ids;
    if (
      typeof accountId !== "string" ||
      !Array.isArray(ids) ||
      ids.length > 50 ||
      !ids.every(Number.isSafeInteger)
    )
      return res.sendStatus(400);
    try {
      await prisma.supportMessage.updateMany({
        where: { accountId, id: { in: ids }, staff: !staff, readAt: null },
        data: { readAt: new Date() },
      });
      res.sendStatus(204);
    } catch (err) {
      next(err);
    }
  });
  return router;
}
