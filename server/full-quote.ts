import type { Booking, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { billingConfig } from "./memberships";
import {policy} from "./recovery";
import { payPath } from "./service-pay";
import { permittedTax } from "./supplier";

type Tx = Prisma.TransactionClient;
type Offer = {id:string;version:number;cents:number};

// Only expose the customer-facing scope of a sent quote on its own private booking link.
export async function fullQuote(tx:Tx,b:Booking){
 if(!billingConfig()?.smallSupplier || !b.customerId || b.requestedByPortalAccountId ||
    !b.customerConsent || !["PENDING","CONFIRMED"].includes(b.status))return;
 const rows=await tx.quotation.findMany({
   where:{bookingId:b.id,customerId:b.customerId,status:{in:["SENT","ACCEPTED"]}},
   select:{id:true,description:true,version:true,totalCents:true,currency:true,expiresOn:true,status:true,
     taxLabel:true,taxCents:true,customer:{select:{category:true,email:true,organization:{select:{id:true}}}}},
   take:2
 });
 const q=rows[0];
 if(rows.length!==1||q.status!=="SENT"||q.customer.category!=="Individual"||q.customer.organization||
    q.customer.email.trim().toLowerCase()!==b.email.trim().toLowerCase()||
    q.currency!=="CAD"||q.totalCents<50||q.totalCents>99999999||
    q.expiresOn<new Date().toISOString().slice(0,10)||!permittedTax(q.taxCents,q.taxLabel))return;
 return {id:q.id,version:q.version,cents:q.totalCents,scope:q.description};
}

export async function acceptFullQuote(tx:Tx,offer:Offer,customerId:string,actorId:string){
 const today=new Date().toISOString().slice(0,10);
 const q=await tx.quotation.findFirstOrThrow({
   where:{id:offer.id,customerId,status:"SENT",currency:"CAD",version:offer.version,totalCents:offer.cents,expiresOn:{gte:today},
     customer:{category:"Individual",organization:null},depositRequest:null,invoice:null,job:null},
   include:{lines:{orderBy:{position:"asc"}},customer:{select:{name:true}},booking:{select:{status:true,customerId:true,visitMode:true}}}
 });
 if(!billingConfig()?.smallSupplier||q.totalCents<50||q.totalCents>99999999||
   !permittedTax(q.taxCents,q.taxLabel)||q.subtotalCents+q.taxCents!==q.totalCents||
   q.lines.reduce((sum,l)=>sum+l.quantity*l.unitCents,0)!==q.subtotalCents||
   (q.bookingId&&(q.booking?.customerId!==customerId||q.booking.status==="CANCELLED"||
   await tx.quotation.count({where:{bookingId:q.bookingId,status:"ACCEPTED"}}))))throw Error("Review quote before billing");
 const result=await tx.quotation.updateMany({where:{id:q.id,version:q.version,status:"SENT"},data:{status:"ACCEPTED",version:{increment:1}}});
 if(result.count!==1)throw Error("Quote changed");
 const i=await tx.invoice.create({data:{
   quoteId:q.id,number:"INV-"+randomUUID().toUpperCase(),customerName:q.customer.name,
   description:q.description,lines:JSON.stringify(q.lines.map(({kind,description,quantity,unitCents})=>({kind,description,quantity,unitCents}))),
   subtotalCents:q.subtotalCents,taxLabel:q.taxLabel,taxCents:q.taxCents,totalCents:q.totalCents,
   dueOn:today,status:"ISSUED",issuedAt:new Date(),createdBy:"accepted-online"
 }});
 await tx.auditEvent.create({data:{id:"prepay-"+q.id,actorType:"CUSTOMER",actorId,entityType:"Invoice",entityId:i.id,action:"PREPAYMENT_REQUIRED",metadata:JSON.stringify(offer)}});
 if(q.booking?.visitMode==="ONSITE"&&q.totalCents>50000&&(await policy(tx)).enabled){
   const materials=q.lines.filter(l=>l.kind==="Material").reduce((s,l)=>s+l.unitCents*l.quantity,0);
   const amountCents=Math.max(materials,Math.round(q.totalCents*0.30));
   if(amountCents<q.totalCents)await tx.quotationDeposit.create({data:{quoteId:q.id,amountCents,dueOn:new Date(Date.now()+7*86400000).toISOString().slice(0,10),agreedTermsReference:"Optional 30% or materials minimum. Balance upon completion.",createdBy:actorId}});
 }
 return payPath(i.id);
}
