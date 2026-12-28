import type {Express,RequestHandler} from "express";
import {prisma} from "./prisma";
import {z} from "zod";
import {stripe,billingConfig} from "./memberships";
import {liveStripe} from "./stripe-test-config";
import {transferKey} from "./technician-transfer";
import {connectKey,inspectPlatform} from "./connect";
import {policy,settings} from "./benefits";

export function chargeFee(c:any,amount:number,refund:number){
 const b=c?.balance_transaction;
 if(!c?.livemode||!c.paid||!c.captured||c.disputed||c.amount!==amount||c.amount_refunded!==refund||c.currency!=="cad"||
 !b||b.source!==c.id||b.amount!==amount||b.currency!=="cad"||!Number.isSafeInteger(b.fee)||b.fee<0||b.net!==amount-b.fee)throw Error("Unverified fee");
 return b.fee as number;
}
async function receipts(){
 const jobs=await prisma.paymentAttempt.findMany({where:{provider:"STRIPE",status:"SUCCEEDED"},select:{cents:true,refundedCents:true,paymentIntentId:true}});
 const plans=await prisma.planInvoice.findMany({where:{state:"paid",paid:{gt:0}}});
 const all=[...jobs.map(j=>({id:j.paymentIntentId!,gross:j.cents,refund:j.refundedCents,plan:false})),...plans.map(i=>({id:i.id,gross:i.paid,refund:0,plan:true}))];
 const fees=await prisma.auditEvent.findMany({where:{entityType:"StripeProcessingFee"}});
 const verified=new Map(fees.map(f=>[f.entityId,JSON.parse(f.metadata)]));
 let gross=0,refunds=0,processing=0,pending=0,net=0;
 for(const a of all){
   gross+=a.gross; refunds+=a.refund;
   const f=verified.get(a.id);
   if(!f||f.gross!==a.gross||f.refund!==a.refund){pending++;continue}
   processing+=f.fee;
   net+=a.gross-a.refund-f.fee;
 }
 return {gross,refunds,processing,pending,net,count:all.length,missing:all.filter(a=>verified.get(a.id)?.refund!==a.refund)};
}
export function registerReceipts(app:Express,auth:RequestHandler){
 const path="/api/admin/earnings/benefits";
 app.get(path+"/connect",auth,async(_,res,next)=>{
   try{
    const [platform,approved,links]=await Promise.all([
      inspectPlatform(),
      prisma.technician.findMany({where:{status:"APPROVED"},select:{id:true}}),
      prisma.auditEvent.findMany({where:{entityType:"ConnectAccount"},select:{entityId:true}})
    ]);
    const linked=new Set(links.map(l=>l.entityId));
    res.set("Cache-Control","private,no-store").json({platform,approved:approved.length,linked:approved.filter(t=>linked.has(t.id)).length});
   }catch(e){next(e)}
 });
 app.get(path,auth,async(_,res,next)=>{
   try{
    const {missing,...summary}=await receipts();
    res.set("Cache-Control","no-store").json({rules:await policy(prisma),summary,connect:!!connectKey(),transfers:!!transferKey()});
   }catch(e){next(e)}
 });
 app.post(path,auth,async(req,res,next)=>{
   const input=settings.extend({revision:z.string().max(100)}).safeParse(req.body);
   if(!req.is("application/json")||!input.success)return void res.sendStatus(400);
   const {revision,...rules}=input.data;
   try{
    const changed=await prisma.$transaction(async tx=>{
      if((await policy(tx)).revision!==revision)return false;
      await tx.auditEvent.create({data:{actorId:req.session.adminId!,actorType:"ADMIN",entityType:"BenefitPolicy",entityId:"CAD",action:"UPDATED",metadata:JSON.stringify(rules)}});
      return true;
    });
    res.sendStatus(changed?204:409)
   }catch(e){next(e)}
 });
 app.post(path+"/fees",auth,async(req,res,next)=>{
   if(!req.is("application/json"))return void res.sendStatus(400);
   try{
    res.json({recorded:await syncFees(req.session.adminId!)})
   }catch(e){next(e)}
 });
}
let cursor=0;
export async function syncFees(actorId="scheduler"){
    const {missing}=await receipts();
    if(!missing.length)return 0;
    cursor%=missing.length;
    const batch=missing.slice(cursor,cursor+8);
    cursor+=batch.length;
    let recorded=0;
    await Promise.all(batch.map(async a=>{
     try{
       const key=a.plan?billingConfig()?.key:liveStripe()?.key;
       if(!key||!a.id||!(a.plan?/^in_[a-zA-Z0-9]+$/:/^pi_[a-zA-Z0-9]+$/).test(a.id))return;
       const data=await stripe(key,(a.plan?"invoices/":"payment_intents/")+a.id+"?expand[]="+(a.plan?"charge":"latest_charge")+".balance_transaction");
       if(!data.livemode||data.id!==a.id||data.currency!=="cad"||data.status!==(a.plan?"paid":"succeeded"))return;
       const charge=a.plan?data.charge:data.latest_charge;
       const fee=chargeFee(charge,a.gross,a.refund);
       await prisma.auditEvent.upsert({where:{id:"processing-"+a.id},create:{id:"processing-"+a.id,entityId:a.id,entityType:"StripeProcessingFee",actorId,actorType:actorId==="scheduler"?"SYSTEM":"ADMIN",action:"VERIFIED",metadata:JSON.stringify({...a,fee})},update:{metadata:JSON.stringify({...a,fee})}});
       recorded++;
     }catch{/* Keep unverified fees out of net receipts. */}
    }));
    return recorded;
}