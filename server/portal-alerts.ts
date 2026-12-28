import {createHash} from "node:crypto";
import {prisma} from "./prisma";
import {jobTechnicians} from "./regions";

export const topics=["message","job","arrival","quote","invoice","receipt"] as const;
type Topic=typeof topics[number];
const valid=(id:string)=>/^[a-zA-Z0-9_-]{1,64}$/.test(id);

// Resolve ownership again for each delivery, including delayed retries.
export async function audience(topic:Topic,id:string) {
  if(!valid(id))return null;
  if(topic==="message"){
    const m=await prisma.supportMessage.findFirst({where:{id:Number(id),staff:true,readAt:null}});
    return m?{where:{id:m.accountId},version:m.id,kind:"message"}:null;
  }
  if(topic==="arrival"){
    const job=await prisma.job.findUnique({where:{id},include:{quote:true}});
    if(!job||!["EN_ROUTE","ON_SITE","IN_PROGRESS"].includes(job.status))return null;
    return {where:{kind:"CUSTOMER",customerId:job.quote.customerId},version:job.version,kind:job.status};
  }
  if(topic==="job"){
    const job=await prisma.job.findUnique({where:{id}});
    if(!job?.technicianId||(job.status==="ASSIGNED"&&(job.technicianResponse!=="PENDING"||(job.technicianResponseDueAt&&job.technicianResponseDueAt<=new Date())))||!["ASSIGNED","SCHEDULED"].includes(job.status)||
        !(await jobTechnicians(prisma,job)).includes(job.technicianId))return null;
    return {where:{technicianId:job.technicianId,kind:"TECHNICIAN",technician:{status:"APPROVED"}},
      version:job.version,kind:job.status==="ASSIGNED"?"offer":"schedule"};
  }
  if(topic==="quote"){
    const q=await prisma.quotation.findUnique({where:{id}});
    if(!q||q.status!=="SENT"||q.expiresOn<new Date().toLocaleDateString("en-CA",{timeZone:"America/Toronto"}))return null;
    return {where:{kind:"CUSTOMER",customerId:q.customerId},version:q.version,kind:topic};
  }
  const bill=await prisma.invoice.findUnique({where:{id},include:{quote:true}});
  if(!bill||bill.quote.status!=="ACCEPTED"||
    (topic==="receipt"?bill.paidCents<=0||!["PAID","PARTIALLY_PAID"].includes(bill.status):
    !["ISSUED","PARTIALLY_PAID"].includes(bill.status)||bill.paidCents>=bill.totalCents))return null;
  return {where:{kind:"CUSTOMER",customerId:bill.quote.customerId},version:bill.paidCents,kind:topic};
}

export async function enqueuePortal(topic:Topic,id:string) {
  const target=await audience(topic,id);
  if(!target)return;
  const accounts=await prisma.portalAccount.findMany({where:{...target.where,status:"ACTIVE"},select:{id:true,credentialVersion:true}});
  for(const a of accounts){
    const devices=await prisma.clientDevice.findMany({where:{accountId:a.id,credentialVersion:a.credentialVersion},select:{id:true}});
    for(const device of devices){
      const status=["PORTAL_PUSH",topic,id,target.version,device.id].join(":");
      const key=createHash("sha256").update(status).digest("hex");
      await prisma.bookingNotice.upsert({where:{id:key},create:{id:key,status,bookingId:""},update:{}});
    }
  }
}

export async function portalDestination(status:string) {
  const [,topic,id,version,key]=status.split(":");
  if(!topics.includes(topic as Topic))return null;
  const device=await prisma.clientDevice.findUnique({where:{id:key}});
  if(!device?.accountId||device.credentialVersion===null)return null;
  const target=await audience(topic as Topic,id);
  if(!target||String(target.version)!==version)return null;
  const allowed=await prisma.portalAccount.count({where:{AND:[target.where,{id:device.accountId,status:"ACTIVE",credentialVersion:device.credentialVersion}]}});
  return allowed?{device,kind:target.kind,id}:null;
}
