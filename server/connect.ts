import { liveStripe } from "./stripe-test-config";
import { stripe, redirectUrl } from "./memberships";
import { prisma } from "./prisma";

export function connectKey() {
  const key = process.env.FMD_CONNECT_KEY;
  return liveStripe() && key && /^rk_live_[a-zA-Z0-9]{20,}$/.test(key)
    ? key
    : undefined;
}
export async function connectAccount(key: string, tech: string) {
  const platform = await stripe(key, "account");
  if (platform.id !== "acct_1Uf1Np0ejcQw6HhB" || !platform.payouts_enabled)
    throw Error("Check platform");
  const id = "connect-" + tech;
  const previous = await prisma.auditEvent.findUnique({ where: { id } });
  if (previous) return JSON.parse(previous.metadata).account as string;
  const account = await stripe(
    key,
    "accounts",
    {
      type: "express",
      country: "CA",
      "capabilities[transfers][requested]": "true",
      "metadata[technician]": tech,
    },
    id
  );
  if (
    !/^acct_[a-zA-Z0-9]+$/.test(account.id) ||
    account.metadata.technician !== tech
  )
    throw Error("Account mismatch");
  await prisma.auditEvent.create({
    data: {
      id,
      actorType: "TECHNICIAN",
      actorId: tech,
      entityType: "ConnectAccount",
      entityId: tech,
      action: "CREATED",
      metadata: JSON.stringify({ account: account.id }),
    },
  });
  return account.id as string;
}
export async function onboard(key: string, tech: string) {
  const account = await connectAccount(key, tech);
  const back = "https://www.fixmydoor.ca/portal#portal-statement";
  const link = await stripe(key, "account_links", {
    account,
    refresh_url: back,
    return_url: back,
    type: "account_onboarding",
  });
  return redirectUrl(link.url, "connect.stripe.com");
}
export function transferMatches(
  t: any,
  account: string,
  job: string,
  cents: number
) {
  return (
    !!t &&
    t.object === "transfer" &&
    t.livemode === true &&
    t.destination === account &&
    t.amount === cents &&
    t.currency === "cad" &&
    t.amount_reversed === 0 &&
    !t.reversed &&
    t.metadata?.job === job
  );
}
