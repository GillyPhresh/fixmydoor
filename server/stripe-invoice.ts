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
 const endpoint="https://api.stripe.com/v1/checkout/sessions";
 const headers={"Stripe-Version":checkoutVersion,Authorization:"Bearer "+key};
 const originalKey="fmd-invoice-"+id;
 const signal=AbortSignal.timeout(12000);
 const create=(params:URLSearchParams,requestKey:string)=>request(endpoint,{
   method:"POST",redirect:"error",signal,headers:{...headers,"Idempotency-Key":requestKey},body:params
 });
 let response=session
   ? await request(endpoint+"/"+session,{method:"GET",redirect:"error",signal,headers})
   : await create(body,originalKey);
 if(!session && response.status===400 && (await response.clone().json()).error?.type==="idempotency_error"){
   // Recover a cached pre-migration response. Never rotate on an uncertain outcome.
   const legacy=new URLSearchParams(body);
   legacy.delete("allowed_payment_method_types[0]");
   legacy.set("payment_method_types[0]","card");
   response=await create(legacy,originalKey);
   if(response.status===400){
     const error=(await response.json()).error;
     if(error?.type!=="invalid_request_error" || error.param!=="payment_method_types" ||
       !error.message?.includes("no longer supported"))throw Error("Review original Stripe request");
     response=await create(body,"fmd-invoice-endive-"+id);
   }
 }
 if(!response.ok)throw Error("Stripe checkout unavailable");
 const result=z.object({id:z.string().regex(/^cs_live_[a-zA-Z0-9]+$/),livemode:z.literal(true),currency:z.literal("cad"),amount_total:z.literal(cents),client_reference_id:z.literal(id),status:z.literal("open"),payment_status:z.literal("unpaid"),url:z.url()}).parse(await response.json());
 const url=new URL(result.url);
 if((session&&result.id!==session)||url.origin!=="https://checkout.stripe.com"||url.username||url.password)throw Error("Unexpected checkout");
 return result;
}
