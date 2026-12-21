import {z} from "zod";
import type {Prisma} from "@prisma/client";
import {memberSavings} from "../shared/plans";
import {progress} from "./rewards";
type DB=Prisma.TransactionClient;
export const settings=z.object({
 commission:z.number().int().min(0).max(100),
 credit:z.number().int().min(0).max(5000),
 limit:z.number().int().min(0).max(5000)
}).strict();
const defaults={commission:20,credit:1000,limit:1000};
export async function policy(db:DB){
 const last=await db.auditEvent.findFirst({where:{entityType:"BenefitPolicy"},orderBy:[{createdAt:"desc"},{id:"desc"}]});
 return {revision:last?.id??"initial",...last?settings.parse(JSON.parse(last.metadata)):defaults};
}
export async function wallet(db:DB,id:string){
 const {member,earnedDates,...summary}=await progress(db,id);
 const rates=await db.auditEvent.findMany({where:{entityType:"BenefitPolicy"},orderBy:[{createdAt:"desc"},{id:"desc"}]});
 const rules=rates.map(r=>({...settings.parse(JSON.parse(r.metadata)),date:r.createdAt}));
 const earned=earnedDates.reduce((n,date)=>n+(rules.find(r=>r.date<=date)?.credit??defaults.credit),0);
 const history=await db.auditEvent.findMany({where:{entityType:"ReferralUse",actorId:id}});
 const used=new Map(history.map(h=>[h.entityId,Number(JSON.parse(h.metadata).cents)]));
 const quotes=used.size?await db.quotation.findMany({where:{customerId:id,id:{in:[...used.keys()]}},select:{id:true,status:true,expiresOn:true,invoice:{select:{status:true}}}}):[];
 const today=new Date().toISOString().slice(0,10);
 const spent=quotes.reduce((n,q)=>n+(q.invoice?.status!=="VOIDED"&&(q.status==="ACCEPTED"||q.status==="SENT"&&q.expiresOn>=today)?used.get(q.id)!:0),0);
 return {...summary,member,available:Math.max(0,earned-spent),reversed:Math.max(0,spent-earned),limit:(rules[0]??defaults).limit,credit:(rules[0]??defaults).credit};
}
export function best(labour:number,w:Pick<Awaited<ReturnType<typeof wallet>>,"member"|"available"|"limit">){
 const member=w.member?memberSavings(w.member.tier,labour,0):0;
 const referral=Math.min(w.available,w.limit,Math.floor(labour/5));
 return member>=referral?{kind:"MemberSaving",cents:member}:{kind:"ReferralUse",cents:referral};
}
type Saving=ReturnType<typeof best>;
export async function reserve(db:DB,id:string,quote:string,s:Saving){
 if(s.cents)await db.auditEvent.create({data:{id:"saving-"+quote,actorType:"CUSTOMER",actorId:id,entityId:quote,entityType:s.kind,action:"APPLIED",metadata:JSON.stringify({cents:s.cents})}});
}
export function label(s:Saving){
 return (s.kind==="MemberSaving"?"Member / Membre":"Referral / Parrainage")+" −CA$"+(s.cents/100).toFixed(2)
}
export async function applyQuote(db:DB,id:string){
 const q=await db.quotation.findUniqueOrThrow({where:{id},include:{lines:{orderBy:{position:"asc"}},depositRequest:true,invoice:true}});
 if(/Applied to draft lines|Appliqué aux lignes du devis|\[manual-discount\]/i.test(q.notes)||q.currency!=="CAD"||q.status!=="SENT"||q.taxCents||q.invoice||q.depositRequest)return;
 const labour=q.lines.filter(l=>l.kind==="Labour").reduce((n,l)=>n+l.quantity*l.unitCents,0);
 if(!labour)return;
 const saving=best(labour,await wallet(db,q.customerId));
 if(!saving.cents)return;
 const total=q.totalCents-saving.cents;
 if(total<500||q.subtotalCents!==q.totalCents||q.lines.reduce((n,l)=>n+l.quantity*l.unitCents,0)!==q.totalCents)return;
 if(q.bookingId&&await db.invoice.count({where:{createdBy:"booking-advance",quote:{bookingId:q.bookingId},paidCents:{gt:total}}}))return;
 await reserve(db,q.customerId,id,saving);
 // Split fractional unit discounts into two whole-cent lines, preserving quantity and materials.
 let remaining=saving.cents,position=0;
 const lines=q.lines.flatMap(({kind,description,quantity,unitCents})=>{
   const take=kind==="Labour"?Math.min(remaining,unitCents*quantity):0;
   remaining-=take;
   const net=unitCents*quantity-take,unit=Math.floor(net/quantity),extra=net%quantity;
   const rows=[{kind,description,position:position++,quantity:quantity-extra,unitCents:unit}];
   if(extra)rows.push({kind,description,position:position++,quantity:extra,unitCents:unit+1});
   return rows;
 });
 if(remaining)throw Error("Invalid benefit");
 await db.quoteLine.deleteMany({where:{quotationId:id}});
 await db.quotation.update({where:{id},data:{lines:{create:lines},subtotalCents:total,totalCents:total,description:q.description+" · "+label(saving)}});
}