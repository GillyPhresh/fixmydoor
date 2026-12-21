import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {payable,liveCheckout} from "../server/stripe-invoice.ts";
import {liveStripe} from "../server/stripe-test-config.ts";
import {verifyStripeTestEvent,assertStripeCheckoutMatchesAttempt} from "../server/stripe-test-events.ts";
const key="rk_live_"+"x".repeat(30), signing="whsec_"+"x".repeat(30);
const env={NODE_ENV:"production",RAILWAY_SERVICE_ID:"3f70cb91-a528-4931-80b3-5b2e47839a48",RAILWAY_ENVIRONMENT_ID:"29134135-d1e0-4cc7-a9c2-3d376c692b74",FMD_STRIPE_LIVE:JSON.stringify({key,signing})};
test("live checkout requires both credentials on the exact production service",()=>{
 assert.deepEqual(liveStripe(env),{key,signing});
 for(const patch of [{STAGING_MODE:"true"},{RAILWAY_SERVICE_ID:"other"},{RAILWAY_ENVIRONMENT_ID:"other"},{FMD_STRIPE_LIVE:"{}"}])assert.equal(liveStripe({...env,...patch}),undefined);
});
test("only issued CAD balances and billing roles qualify",()=>{
 const i={issuedAt:new Date(),status:"PARTIALLY_PAID",paidCents:100,totalCents:250,currency:"CAD"};
 for(const role of ["ORG_ADMIN","BILLING","CUSTOMER"])assert.ok(payable(i,role));
 for(const patch of [{status:"VOID"},{issuedAt:null},{paidCents:250},{currency:"USD"}])assert.equal(payable({...i,...patch},"CUSTOMER"),false);
 assert.equal(payable(i,"REQUESTER"),false);
});
const attempt={id:"a1",cents:150,checkoutSessionId:null};
const session={object:"checkout.session",id:"cs_live_abc",client_reference_id:"a1",amount_total:150,livemode:true,currency:"cad",url:"https://checkout.stripe.com/c/pay/abc",payment_status:"unpaid",status:"open"};
test("live guest and portal invoices use Endive card parameters for the full CA$159",async()=>{
 for(const guest of [true,false]){
  const result=await liveCheckout(key,{...attempt,cents:15900},"INV-TEST","",async(url,{method,headers,body})=>{
   assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");
   assert.equal(method,"POST");
   assert.equal(body.has("payment_method_types[0]"),false);
   assert.equal(body.get("allowed_payment_method_types[0]"),"card");
   assert.equal(headers["Stripe-Version"],"2026-11-18.endive");
   assert.equal(body.get("line_items[0][price_data][unit_amount]"),"15900");
   assert.equal(body.get("line_items[0][price_data][currency]"),"cad");
   assert.equal(body.get("line_items[0][quantity]"),"1");
   return Response.json({...session,amount_total:15900});
  },guest);
  assert.equal(result.payment_status,"unpaid");
 }
});
test("invoice creates one idempotent session and resumes it without another POST",async()=>{
 const run=(a,request)=>liveCheckout(key,a,"INV1","",request);
 await run(attempt,async(_,opts)=>{assert.equal(opts.headers["Idempotency-Key"],"fmd-invoice-a1");assert.equal(opts.body.get("line_items[0][price_data][unit_amount]"),"150");return Response.json(session)});
 await run({...attempt,checkoutSessionId:session.id},async(_,opts)=>{assert.equal(opts.method,"GET");return Response.json(session)});
 for(const patch of [{amount_total:100},{status:"expired"},{livemode:false},{url:"https://example.org"}])await assert.rejects(run(attempt,async()=>Response.json({...session,...patch})));
});
test("signed live payment is isolated from staging",()=>{
 const now=Math.floor(Date.now()/1000);
 const body=Buffer.from(JSON.stringify({id:"evt_1",type:"checkout.session.completed",livemode:true,data:{object:{...session,metadata:{fixmydoor:"a1"},payment_status:"paid",payment_intent:"pi_123"}}}));
 const sig="t="+now+",v1="+createHmac("sha256",signing).update(now+".").update(body).digest("hex");
 assert.throws(()=>verifyStripeTestEvent(body,sig,signing,now));
 const event=verifyStripeTestEvent(body,sig,signing,now,true);
 const a={...attempt,currency:"CAD",checkoutSessionId:session.id,provider:"STRIPE"};
 assertStripeCheckoutMatchesAttempt(event,a);
 assert.throws(()=>assertStripeCheckoutMatchesAttempt(event,{...a,provider:"STRIPE_TEST"}));
});
test("only a confirmed legacy parameter rejection permits a stable replacement key",async()=>{
 const conflict=()=>Response.json({error:{type:"idempotency_error"}},{status:400});
 for(const original of ["unsupported","created","unknown","mismatch"]){
  const calls=[];
  const run=()=>liveCheckout(key,attempt,"INV1","",async(_,o)=>{
   calls.push(o.headers["Idempotency-Key"]);
   if(calls.length===1)return conflict();
   if(calls.length===2){
    assert.equal(o.body.get("payment_method_types[0]"),"card");
    if(original==="created")return Response.json(session);
    if(original==="unknown")return new Response(null,{status:503});
    if(original==="mismatch")return conflict();
    return Response.json({error:{type:"invalid_request_error",param:"payment_method_types",message:"The parameter is no longer supported"}},{status:400});
   }
   assert.equal(o.body.get("allowed_payment_method_types[0]"),"card");
   assert.equal(o.body.has("payment_method_types[0]"),false);
   assert.equal(o.body.get("client_reference_id"),attempt.id);
   return Response.json(session);
  },true);
  if(["unknown","mismatch"].includes(original))await assert.rejects(run);
  else assert.equal((await run()).id,session.id);
  assert.deepEqual(calls,["fmd-invoice-a1","fmd-invoice-a1",...(original==="unsupported"?["fmd-invoice-endive-a1"]:[])]);
 }
});
