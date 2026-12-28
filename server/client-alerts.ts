import { createHash, ECDH } from "node:crypto";
import type { Request, Response } from "express";
import type { Booking, ClientDevice } from "@prisma/client";
import { prisma } from "./prisma";

export type ClientScope =
  | { bookingId: string }
  | { accountId: string; credentialVersion: number };
const digest = (v: string) => createHash("sha256").update(v).digest("hex");

export async function registerClient(
  req: Request,
  res: Response,
  scope: ClientScope,
  valid: (url: unknown) => boolean
) {
  const { endpoint, keys, action } = req.body ?? {};
  if (!valid(endpoint)) return res.sendStatus(400);
  const id = digest(JSON.stringify(scope) + "|" + endpoint);
  const cookie = {
    path: "/api/client-push/open/" + id,
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
  };
  if (action === "remove") {
    if ("bookingId" in scope) res.clearCookie("fmd_visit", cookie);
    await prisma.clientDevice.deleteMany({ where: { id } });
    return res.sendStatus(204);
  }
  if (action === "check") {
    const registered=await prisma.clientDevice.findUnique({where:{id}});
    const current=registered&&JSON.parse(registered.keys);
    const enabled=!!registered&&!!keys&&current.auth===keys.auth&&current.p256dh===keys.p256dh&&
      ("bookingId" in scope || registered.credentialVersion===scope.credentialVersion);
    return res.json({enabled});
  }
  if (
    action !== "enable" ||
    !/^[-_a-zA-Z0-9]{87}$/.test(keys?.p256dh) ||
    !/^[-_a-zA-Z0-9]{22}$/.test(keys?.auth)
  )
    return res.sendStatus(400);
  try {
    ECDH.convertKey(Buffer.from(keys.p256dh, "base64url"), "prime256v1");
  } catch {
    return res.sendStatus(400);
  }
  const data = {
    ...scope,
    endpoint,
    keys: JSON.stringify({ auth: keys.auth, p256dh: keys.p256dh }),
  };
  await prisma.clientDevice.upsert({
    where: { id },
    create: { id, ...data },
    update: data,
  });
  if ("bookingId" in scope) {
    const row = await prisma.booking.findUnique({
      where: { id: scope.bookingId },
    });
    if (row?.customerToken) {
      res.cookie("fmd_visit", row.customerToken, {
        ...cookie,
        maxAge: 30 * 86400000,
      });
      await queueClient(row, "SUBSCRIBED", id);
    }
  }
  return res.json({ enabled: true, id });
}

export async function eligible(device: ClientDevice, b: Booking) {
  if (device.bookingId) return device.bookingId === b.id && !!b.customerToken;
  if (!device.accountId || !b.customerId) return false;
  const a = await prisma.portalAccount.findUnique({
    where: { id: device.accountId },
  });
  if (
    !a ||
    a.status !== "ACTIVE" ||
    a.credentialVersion !== device.credentialVersion
  )
    return false;
  if (a.kind === "CUSTOMER" && a.customerId === b.customerId) return true;
  if (a.id !== b.requestedByPortalAccountId) return false;
  return !!(await prisma.portalAccount.count({
    where: {
      id: a.id,
      organizationMemberships: {
        some: {
          status: "ACTIVE",
          revokedAt: null,
          role: { not: "BILLING" },
          organization: { status: "ACTIVE", customerId: b.customerId },
        },
      },
    },
  }));
}
export async function queueClient(b: Booking, event: string, only?: string) {
  const owner = b.customerId
    ? await prisma.portalAccount.findFirst({
        where: { customerId: b.customerId, kind: "CUSTOMER" },
        select: { id: true },
      })
    : null;
  const devices = await prisma.clientDevice.findMany({
    where: only
      ? { id: only }
      : {
          OR: [
            { bookingId: b.id },
            {
              accountId: {
                in: [owner?.id, b.requestedByPortalAccountId].filter(
                  (id): id is string => !!id
                ),
              },
            },
          ],
        },
  });
  const seen = new Set<string>();
  for (const device of devices) {
    if (seen.has(device.endpoint) || !(await eligible(device, b))) continue;
    seen.add(device.endpoint);
    const id = digest("client|" + b.id + "|" + event + "|" + device.id);
    const status =
      "CLIENT_PUSH:" +
      device.id +
      ":" +
      b.status +
      ":" +
      (event.startsWith("REMOTE_") ? event.split(":")[0] : event.startsWith("REMINDER_") ? "reminder" : "update");
    await prisma.bookingNotice.upsert({
      where: { id },
      create: { id, status, bookingId: b.id, appointment: b.appointmentTime },
      update: {},
    });
  }
}
