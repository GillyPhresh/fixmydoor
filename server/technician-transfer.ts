import { connectKey, destinationState, inspectPlatform, transferMatches } from "./connect";
import { stripe } from "./memberships";

// Onboarding and money movement are separate permissions. No fallback to checkout.
export function transferKey() {
  const onboarding = connectKey();
  const key = process.env.FMD_TRANSFER_KEY;
  return onboarding && key && key !== onboarding && /^rk_live_[A-Za-z0-9]{20,}$/.test(key)
    && process.env.FMD_ENABLE_TECHNICIAN_TRANSFERS === "true" ? key : undefined;
}

export type TransferOrder = {
  job: string; token: string; technician: string; destination: string;
  intent: string; attempt: string; gross: number; cents: number;
};

export async function prepareTransfer(order: TransferOrder, key: string, api = stripe) {
  const {job, destination, technician, intent, attempt, cents, gross} = order;
  if (!/^acct_[a-zA-Z0-9]+$/.test(destination) || !/^pi_[a-zA-Z0-9]+$/.test(intent)
      || !Number.isSafeInteger(cents) || cents <= 0 || cents > gross || !Number.isSafeInteger(gross)
      || await inspectPlatform(key,api) !== "verified") throw Error("Check platform");
  const account = await api(key, "accounts/" + destination);
  if (destinationState(account, technician, destination) !== "ready") throw Error("Check account");
  // A manual transfer bearing this job reference must be reconciled first.
  let after = "";
  for (let page = 0; ; page++) {
    if (page >= 10) throw Error("Reconcile transfer history");
    const list = await api(key,"transfers?limit=100&destination="+destination+after);
    if (!Array.isArray(list.data) || list.data.some((t:any)=>t.metadata?.job===job))
      throw Error("Check prior transfer");
    if (list.has_more === false) break;
    const last = list.data.at(-1)?.id;
    if (!/^tr_[a-zA-Z0-9]+$/.test(last)) throw Error("Incomplete history");
    after = "&starting_after="+last;
  }
  const payment = await api(key, "payment_intents/"+intent+"?expand[]=latest_charge");
  const ch = payment.latest_charge;
  if (payment.id!==intent || payment.livemode!==true || payment.status!=="succeeded"
      || payment.currency!=="cad" || payment.amount_received!==gross || payment.metadata?.fixmydoor!==attempt
      || payment.transfer_data || payment.on_behalf_of || !/^ch_[A-Za-z0-9]+$/.test(ch?.id)
      || ch.payment_intent!==intent || ch.currency!=="cad" || ch.livemode!==true || ch.paid!==true
      || ch.captured!==true || ch.amount_captured!==gross || ch.amount_refunded!==0 || ch.disputed!==false
      || ch.transfer || ch.transfer_data || ch.payment_method_details?.type!=="card")
    throw Error("Check charge");
  return { ...order, charge: String(ch.id) };
}

export async function sendReservedTransfer(order: TransferOrder & { charge:string }, key:string, api=stripe) {
  const {job, token, destination, cents, charge} = order;
  const transfer = await api(key,"transfers",{
    currency:"cad", amount:String(cents), destination, source_transaction:charge,
    transfer_group:"fmd-"+job, "metadata[job]":job, "metadata[approval]":token
  }, "technician-"+token);
  if (!/^tr_[a-zA-Z0-9]+$/.test(transfer.id) || transfer.source_transaction!==charge
      || transfer.metadata?.approval!==token || !transferMatches(transfer,destination,job,cents))
    throw Error("Reconcile transfer");
  return String(transfer.id);
}
