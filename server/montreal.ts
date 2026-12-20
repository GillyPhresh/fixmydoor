import type { Prisma } from "@prisma/client";
import { bookingCategory, cityKey, onsiteCategories } from "../shared/regions";
import { restricted } from "./compliance";
import { regionInput } from "./regions";
import { fsaPoint } from "./geography";

type Address = {city?:string|null;serviceProvince?:string|null;country?:string|null};
export function defaultStaff(b:Address){
  if(process.env.FMD_MONTREAL_OWNER==="off")return;
  if(cityKey(b.city||"")==="MONTREAL" && (!b.serviceProvince || b.serviceProvince==="QC") &&
    ["CA","CANADA"].includes(cityKey(b.country||"Canada")))return "Richard";
}

export async function assignOpen(tx:Prisma.TransactionClient){
  if(process.env.FMD_MONTREAL_OWNER==="off")return;
  const id="montreal-owner-v1";
  if(await tx.auditEvent.findUnique({where:{id}}))return;
  const where={status:{in:["PENDING","CONFIRMED","IN_PROGRESS"]},OR:[{staffAssigned:null},{staffAssigned:""},{staffAssigned:"Not assigned"}]};
  const rows=await tx.booking.findMany({where,select:{id:true,city:true,serviceProvince:true,country:true}});
  const ids=rows.filter(defaultStaff).map(b=>b.id);
  const {count}=await tx.booking.updateMany({where:{...where,id:{in:ids}},data:{staffAssigned:"Richard"}});
  await tx.auditEvent.create({data:{id,entityId:id,entityType:"Booking",actorType:"system",actorId:"owner-routing",action:"ASSIGN_OPEN",metadata:JSON.stringify({count,ids})}});
}

export async function ownerSlot(tx:Prisma.TransactionClient,b:Address & {id?:string;serviceFsa?:string|null;repairType:string;message?:string|null},date:Date){
  const category=bookingCategory(b.repairType);
  const parsed=regionInput.safeParse({province:b.serviceProvince,city:b.city,fsa:b.serviceFsa,category});
  if(!defaultStaff(b)||!parsed.success||!/^H[123489]/.test(parsed.data.fsa)||!fsaPoint("QC",parsed.data.fsa)||
    !onsiteCategories.some(c=>c===category)||restricted.test(b.repairType+" "+(b.message||""))||!Number.isFinite(+date))return false;
  if(await tx.regionalCoverage.count({where:{active:false,province:"QC",category,city:{in:["","MONTREAL"]},fsa:{in:["",parsed.data.fsa]}}}))return false;
  const bookings=await tx.booking.findMany({where:{staffAssigned:"Richard",status:{in:["PENDING","CONFIRMED","IN_PROGRESS"]},appointmentTime:{not:null}},select:{id:true,appointmentTime:true}});
  return !bookings.some(other=>other.id!==b.id&&Math.abs(Date.parse(other.appointmentTime!)-date.valueOf())<7200000);
}
