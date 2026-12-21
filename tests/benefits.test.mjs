import test from "node:test";
import assert from "node:assert/strict";
import {best} from "../server/benefits.ts";
import {chargeFee} from "../server/receipts.ts";
test("larger saving wins and referral funds never exceed 20 percent",()=>{
 const wallet={member:{tier:"essential"},available:3000,limit:1000};
 assert.deepEqual(best(15900,wallet),{kind:"ReferralUse",cents:1000});
 assert.deepEqual(best(15900,{...wallet,member:{tier:"premium"}}),{kind:"MemberSaving",cents:1590});
 assert.equal(best(999,wallet).cents,199);
 assert.equal(best(1000000,wallet).cents,3000);
});
test("accept verified CAD processing fees only",()=>{
 const c={id:"ch_test",livemode:true,paid:true,captured:true,amount:15900,amount_refunded:0,currency:"cad",balance_transaction:{source:"ch_test",net:15400,fee:500,amount:15900,currency:"cad"}};
 assert.equal(chargeFee(c,15900,0),500);
 for(const patch of [{livemode:false},{currency:"usd"},{disputed:true},{amount_refunded:250},{balance_transaction:null},{balance_transaction:{...c.balance_transaction,net:15900}}])assert.throws(()=>chargeFee({...c,...patch},15900,0));
});