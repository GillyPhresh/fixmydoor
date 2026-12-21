import { cardOnly, checkoutVersion } from "./stripe-checkout-contract";
import {z} from "zod";

type Invoice = {issuedAt: Date|null; status:string; currency:string; paidCents:number;totalCents:number};
export function payable(i: Invoice, role:string){
 const amount=i.totalCents-i.paidCents;
 return ["CUSTOMER","ORG_ADMIN","BILLING"].includes(role) && !!i.issuedAt &&
 ["ISSUED","PARTIALLY_PAID"].includes(i.status) && i.currency==="CAD" &&
 Number.isSafeInteger(amount) && amount>=50 && amount<=99999999 && i.paidCents>=0;
}

export async function liveCheckout(key:string, attempt:{id:string;cents:number;checkoutSessionId:string|null}, number:string, org:string, request=fetch,guest=false) {
 const {id,cents,checkoutSessionId:session}=attempt;
 if(!/^(rk|sk)_live_[a-zA-Z0-9]+$/.test(key)||!Number.isSafeInteger(cents)||cents<50||cents>99999999||
 !/^[a-zA-Z0-9_-]{1,100}$/.test(id)|| (session && !/^cs_live_[a-zA-Z0-9]+$/.test(session))) throw Error("Invalid checkout");
 const back=guest?"https://www.fixmydoor.ca/api/pay-service?attempt="+encodeURIComponent(id)+"&payment=":"https://www.fixmydoor.ca/portal?org="+encodeURIComponent(org)+"&payment=";
 const body=new URLSearchParams({
 mode:"payment",client_reference_id:id,
 success_url:back+(guest?"return":"return#portal-invoices"),cancel_url:back+(guest?"cancel":"cancel#portal-invoices"),
 ...cardOnly,
 "line_items[0][quantity]":"1","line_items[0][price_data][currency]":"cad",
 "line_items[0][price_data][unit_amount]":String(cents),
 "line_items[0][price_data][product_data][name]":"FixMyDoor Services · "+number,
 "metadata[fixmydoor]":id,"payment_intent_data[metadata][fixmydoor]":id
 });
 const response=await request("https://api.stripe.com/v1/checkout/sessions"+(session?"/"+session:""),{
 method:session?"GET":"POST",redirect:"error",signal:AbortSignal.timeout(12000),
 headers:{"Stripe-Version":checkoutVersion,Authorization:"Bearer "+key,...(session?{}:{"Idempotency-Key":"fmd-invoice-"+id})},body:session?undefined:body});
 if(!response.ok)throw Error("Stripe checkout unavailable");
 const result=z.object({id:z.string().regex(/^cs_live_[a-zA-Z0-9]+$/),livemode:z.literal(true),currency:z.literal("cad"),amount_total:z.literal(cents),client_reference_id:z.literal(id),status:z.literal("open"),payment_status:z.literal("unpaid"),url:z.url()}).parse(await response.json());
 const url=new URL(result.url);
 if((session&&result.id!==session)||url.origin!=="https://checkout.stripe.com"||url.username||url.password)throw Error("Unexpected checkout");
 return result;
}
