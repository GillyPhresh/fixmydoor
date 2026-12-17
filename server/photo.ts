import express from "express";
import rateLimit from "express-rate-limit";
import sharp from "sharp";
import { prisma } from "./prisma";

export function photoRouter(kind: "admin" | "portal") {
  const router = express.Router();
  const uploads = rateLimit({ windowMs: 60000, max: 10 });
  router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const id =
      kind === "admin" ? req.session.adminId : req.session.portalAccountId;
    if (!id) return res.sendStatus(401);
    res.locals.photoOwner = kind + ":" + id;
    next();
  });
  router.get("/", async (_, res, next) => {
    try {
      const row = await prisma.accountPhoto.findUnique({
        where: { owner: res.locals.photoOwner },
      });
      res.json({ image: row?.image ?? null });
    } catch (err) {
      next(err);
    }
  });
  router.delete("/", uploads, async (_, res, next) => {
    try {
      await prisma.accountPhoto.deleteMany({
        where: { owner: res.locals.photoOwner },
      });
      res.sendStatus(204);
    } catch (err) {
      next(err);
    }
  });
  router.put("/", uploads, async (req, res, next) => {
    const input = req.body?.image;
    if (typeof input !== "string" || input.length > 7000000)
      return res.sendStatus(413);
    let image: string;
    try {
      const photo = sharp(Buffer.from(input, "base64"), {
        limitInputPixels: 32000000,
        failOn: "error",
      });
      const meta = await photo.metadata();
      if (
        !["jpeg", "png", "webp"].includes(meta.format || "") ||
        (meta.pages ?? 1) > 1
      )
        return res.sendStatus(415);
      const bytes = await photo
        .rotate()
        .resize(320, 320, { fit: "cover" })
        .webp({ quality: 87 })
        .toBuffer();
      image = "data:image/webp;base64," + bytes.toString("base64");
    } catch {
      return res.sendStatus(415);
    }
    const owner = res.locals.photoOwner;
    try {
      await prisma.accountPhoto.upsert({
        where: { owner },
        create: { owner, image },
        update: { image },
      });
      res.json({ image });
    } catch (err) {
      next(err);
    }
  });
  return router;
}
