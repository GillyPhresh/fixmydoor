import test from "node:test";
import assert from "node:assert/strict";
import {inspectPlatform, destinationState, transferMatches} from "../server/connect.ts";
test("Connect readiness permits only the Canadian platform and read-only probes",async()=>{
 const paths=[];
 const p={id:"acct_1Uf1Np0ejcQw6HhB",country:"CA",default_currency:"cad",charges_enabled:true,payouts_enabled:true};
 const read=async(key,path,fields)=>{
  assert.equal(fields,undefined);
  paths.push(path);
  return path==="account"?p:{object:"list",data:[]};
 };
 assert.equal(await inspectPlatform("",read),"missing");
 assert.equal(await inspectPlatform("fixture",read),"verified");
 assert.deepEqual(paths,["account","accounts?limit=1","transfers?limit=1"]);
 assert.equal(await inspectPlatform("fixture",async()=>({...p,id:"acct_other"})),"mismatch");
 assert.equal(await inspectPlatform("fixture",async()=>({...p,payouts_enabled:false})),"restricted");
 assert.equal(await inspectPlatform("fixture",async()=>{throw Error("permission")}),"unavailable");
});
test("Stripe verification is scoped to an approved Canadian Express account",()=>{
 const a={id:"acct_synthetic",type:"express",country:"CA",metadata:{technician:"demo"},details_submitted:true,capabilities:{transfers:"active"},payouts_enabled:true};
 const state=patch=>destinationState({...a,...patch},"demo",a.id);
 assert.equal(state({}),"ready");
 for(const patch of [{capabilities:{}},{details_submitted:false},{payouts_enabled:false},{requirements:{disabled_reason:"review"}}])assert.equal(state(patch),"pending");
 assert.equal(state({requirements:{currently_due:["verification"]}}),"action");
 for(const patch of [{country:"US"},{type:"standard"},{metadata:{technician:"other"}},{id:"acct_other"}])assert.throws(()=>state(patch));
 assert.equal(transferMatches({object:"transfer",livemode:true,amount:9000,amount_reversed:1,destination:a.id,currency:"cad",metadata:{job:"demo"}},a.id,"demo",9000),false);
});