import { liveStripe } from "./stripe-test-config";
import { stripe, redirectUrl } from "./memberships";
import { prisma } from "./prisma";

export function connectKey() {
  const key = process.env.FMD_CONNECT_KEY;
  return liveStripe() && key && /^rk_live_[a-zA-Z0-9]{20,}$/.test(key)
    ? key
    : undefined;
}
// Only a dedicated platform key may initiate hosted onboarding. All status probes use GET.
export async function inspectPlatform(key=connectKey(), read=stripe) {
  if (!key) return "missing";
  try {
    const p=await read(key,"account");
    if(p.id!=="acct_1Uf1Np0ejcQw6HhB"||p.country!=="CA"||p.default_currency!=="cad") return "mismatch";
    if(!p.payouts_enabled||!p.charges_enabled)return "restricted";
    const lists=await Promise.all(["accounts?limit=1","transfers?limit=1"].map(path=>read(key,path)));
    return lists.every(l=>l.object==="list"&&Array.isArray(l.data))?"verified":"unavailable";
  }catch{return "unavailable"}
}
export function destinationState(a:any,tech:string,id:string){
  if(!/^acct_[a-zA-Z0-9]+$/.test(id)||a?.id!==id||a.country!=="CA"||a.type!=="express"||a.metadata?.technician!==tech)throw Error("Account mismatch");
  if(a.requirements?.currently_due?.length||a.requirements?.past_due?.length)return "action";
  if(a.requirements?.disabled_reason||!a.details_submitted||a.capabilities?.transfers!=="active"||!a.payouts_enabled)return "pending";
  return "ready";
}
async function linkedAccount(tech:string){
 const row=await prisma.auditEvent.findUnique({where:{id:"connect-"+tech}});
 if(!row)return;
 const id=JSON.parse(row.metadata).account;
 if(row.entityType!=="ConnectAccount"||row.entityId!==tech||!/^acct_[a-zA-Z0-9]+$/.test(id))throw Error("Check account");
 return String(id);
}
export async function technicianState(tech:string,key=connectKey()){
 if(!key)return "missing";
 try{
  if(await inspectPlatform(key)!=="verified")return "unavailable";
  const id=await linkedAccount(tech);
  if(!id)return "start";
  return destinationState(await stripe(key,"accounts/"+id),tech,id);
 }catch{return "unavailable"}
}
export async function connectAccount(key: string, tech: string) {
  if(await inspectPlatform(key)!=="verified")throw Error("Check platform");
  const id = "connect-" + tech;
  const previous=await linkedAccount(tech);
  if(previous){
    destinationState(await stripe(key,"accounts/"+previous),tech,previous);
    return previous;
  }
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
  destinationState(account,tech,account.id);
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
