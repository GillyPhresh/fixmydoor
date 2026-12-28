import {
  createHmac,
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
import type { Express, RequestHandler } from "express";
import { prisma } from "./prisma";
import { verifyPassword } from "./auth";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const key = () =>
  createHmac("sha256", process.env.SESSION_SECRET!)
    .update("fmd:authenticator:v1")
    .digest();
function seal(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
function open(value: string) {
  const b = Buffer.from(value, "base64"),
    dec = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  dec.setAuthTag(b.subarray(-16));
  return Buffer.concat([
    dec.update(b.subarray(12, -16)),
    dec.final(),
  ]).toString();
}
export function totp(secret: string, step: number) {
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw Error("Invalid key");
  const bits = Array.from(secret, c =>
    alphabet.indexOf(c).toString(2).padStart(5, "0")
  ).join("");
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac(
    "sha1",
    Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)))
  )
    .update(counter)
    .digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000
  ).padStart(6, "0");
}
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const factor = (id: string) =>
  prisma.auditEvent.findUnique({ where: { id: "mfa-" + id } });
function match(secret: string, code: string) {
  const step = Math.floor(Date.now() / 30000);
  return /^\d{6}$/.test(code)
    ? [step, step - 1, step + 1].find(t =>
        timingSafeEqual(Buffer.from(totp(secret, t)), Buffer.from(code))
      )
    : undefined;
}
export async function secondFactor(id: string, input: unknown, required = false) {
  const row = await factor(id);
  if (!row) return !required;
  const code = typeof input === "string" ? input.trim() : "";
  const { encrypted, recovery } = JSON.parse(row.metadata);
  const backup = recovery.includes(digest(code));
  const step = backup ? undefined : match(open(encrypted), code);
  if (!backup && !step) return false;
  try {
    await prisma.auditEvent.create({
      data: {
        id: "used-" + digest(id + ":" + (backup ? digest(code) : step)),
        actorType: "ADMIN",
        actorId: id,
        entityType: "SignIn",
        entityId: id,
        action: backup ? "RECOVERY_CODE_USED" : "AUTHENTICATOR_VERIFIED",
      },
    });
    return true;
  } catch (e: any) {
    if (e.code === "P2002") return false;
    throw e;
  }
}
export function registerFactor(
  app: Express,
  auth: RequestHandler,
  limit: RequestHandler
) {
  const path = "/api/admin/authenticator";
  app.get(path, auth, async (req, res, next) => {
    try {
      res
        .set("Cache-Control", "no-store")
        .json({ enabled: !!(await factor(req.session.adminId!)) });
    } catch (e) {
      next(e);
    }
  });
  app.post(path, auth, limit, async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store");
      const id = req.session.adminId!;
      const admin = await prisma.admin.findUniqueOrThrow({ where: { id } });
      const { password, code, challenge } = req.body ?? {};
      if (
        !req.is("application/json") ||
        typeof password !== "string" ||
        !(await verifyPassword(password, admin.password)) ||
        (await factor(id))
      ) {
        res.sendStatus(403);
        return;
      }
      if (!challenge) {
        const secret = Array.from(randomBytes(32), n => alphabet[n % 32]).join(
          ""
        );
        res.json({
          secret,
          challenge: seal(
            JSON.stringify({
              id,
              secret,
              sid: req.sessionID,
              until: Date.now() + 600000,
            })
          ),
        });
        return;
      }
      let data;
      try {
        data = JSON.parse(open(challenge));
      } catch {
        res.sendStatus(400);
        return;
      }
      const step = typeof code === "string" && match(data.secret, code);
      if (
        !step ||
        data.id !== id ||
        data.sid !== req.sessionID ||
        data.until < Date.now()
      ) {
        res.sendStatus(400);
        return;
      }
      const recovery = Array.from({ length: 6 }, () =>
        randomBytes(10).toString("hex")
      );
      await prisma.$transaction(async tx => {
        await tx.auditEvent.create({
          data: {
            id: "mfa-" + id,
            actorType: "ADMIN",
            actorId: id,
            entityType: "Authenticator",
            entityId: id,
            action: "ENROLLED",
            metadata: JSON.stringify({
              encrypted: seal(data.secret),
              recovery: recovery.map(digest),
            }),
          },
        });
        await tx.auditEvent.create({
          data: {
            id: "used-" + digest(id + ":" + step),
            actorType: "ADMIN",
            actorId: id,
            entityType: "SignIn",
            entityId: id,
            action: "AUTHENTICATOR_VERIFIED",
          },
        });
        const { ownSessions } = await import("./insights");
        for (const s of await ownSessions(tx, id, req.sessionID))
          if (!s.public.current)
            await tx.$executeRaw`DELETE FROM "Session" WHERE sid=${s.sid}`;
      });
      res.json({ recovery });
    } catch (e) {
      next(e);
    }
  });
}
