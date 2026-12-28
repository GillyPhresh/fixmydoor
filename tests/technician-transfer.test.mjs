import test from "node:test";
import assert from "node:assert/strict";
import {prepareTransfer,sendReservedTransfer,transferKey} from "../server/technician-transfer.ts";
const order={job:"job1",token:"a".repeat(64),technician:"tech",destination:"acct_demo",intent:"pi_demo",attempt:"attempt",gross:10000,cents:6400};
function fixture({charge={},payment={},account={},prior=[]}={}){
 return async (_,path,form)=>{
   assert.equal(form,undefined);
   if(path==="account")return {id:"acct_1Uf1Np0ejcQw6HhB",country:"CA",default_currency:"cad",charges_enabled:true,payouts_enabled:true};
   if(path==="accounts/acct_demo")return {id:"acct_demo",country:"CA",type:"express",metadata:{technician:"tech"},details_submitted:true,capabilities:{transfers:"active"},payouts_enabled:true,...account};
   if(path==="payment_intents/pi_demo?expand[]=latest_charge")return {id:"pi_demo",livemode:true,status:"succeeded",currency:"cad",amount_received:10000,metadata:{fixmydoor:"attempt"},
     latest_charge:{id:"ch_demo",payment_intent:"pi_demo",currency:"cad",livemode:true,paid:true,captured:true,amount_captured:10000,amount_refunded:0,disputed:false,payment_method_details:{type:"card"},...charge},...payment};
   return {object:"list",data:prior,has_more:false};
 };
}
test("transfer requires an eligible source, correct platform and verified technician",async()=>{
 assert.equal(transferKey(),undefined);
 for(const overrides of [{charge:{disputed:true}},{charge:{amount_refunded:1}},{charge:{captured:false}},{charge:{transfer:"tr_existing"}},{payment:{metadata:{}}},{payment:{amount_received:1}},{account:{metadata:{technician:"other"}}},{account:{payouts_enabled:false}},{prior:[{metadata:{job:"job1"}}]}]){
   await assert.rejects(prepareTransfer(order,"demo",fixture(overrides)));
 }
});
test("one source-linked CAD transfer with stable idempotency and exact response checks",async()=>{
 const prepared=await prepareTransfer(order,"demo",fixture());
 const api=async (key,path,data,nonce)=>{
   assert.equal(path,"transfers");
   assert.equal(nonce,"technician-"+order.token);
   assert.equal(data.amount,"6400");
   assert.equal(data.currency,"cad");
   assert.equal(data.destination,"acct_demo");
   assert.equal(data.source_transaction,"ch_demo");
   assert.equal(data.transfer_group,"fmd-job1");
   return {id:"tr_example",object:"transfer",livemode:true,amount:6400,amount_reversed:0,currency:"cad",destination:data.destination,source_transaction:data.source_transaction,metadata:{job:data["metadata[job]"],approval:data["metadata[approval]"]}};
 };
 assert.equal(await sendReservedTransfer(prepared,"demo",api),"tr_example");
 await assert.rejects(sendReservedTransfer(prepared,"demo",async(...args)=>({...await api(...args),amount:1})));
 let sends=0;
 await assert.rejects(sendReservedTransfer(prepared,"demo",async()=>{sends++;throw Error("timeout")}));
 assert.equal(sends,1);
});
