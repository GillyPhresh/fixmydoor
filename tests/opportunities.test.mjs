import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import {registerOpportunities} from "../server/opportunities.ts";

test("staff opportunity search keeps an absent feed explicit and filters attributed source records", async()=>{
 const app=express();
 registerOpportunities(app,(req,res,next)=>req.headers.authorization==="synthetic-staff"?next():res.sendStatus(401));
 const listener=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s))});
 const dir=await mkdtemp(path.join(os.tmpdir(),"fmd-opportunities-"));
 const previous=process.env.FMD_APPROVED_OPPORTUNITIES_FILE;
 const url="http://127.0.0.1:"+listener.address().port+"/api/admin/opportunities";
 const get=(query="")=>fetch(url+query,{headers:{authorization:"synthetic-staff"}});
 try{
 delete process.env.FMD_APPROVED_OPPORTUNITIES_FILE;
 assert.equal((await fetch(url)).status,401);
 assert.deepEqual(await (await get()).json(),{configured:false,opportunities:[]});
 const file=path.join(dir,"approved.json");process.env.FMD_APPROVED_OPPORTUNITIES_FILE=file;
 const item={id:"synthetic-1",type:"Property manager",name:"Example office",location:"Montréal",region:"Québec",fit:"Door repairs",source:"Synthetic public bulletin",signal:"Entry door renewal"};
 await writeFile(file,JSON.stringify([item,item]));
 const r=await get("?region=quebec&q=montreal&serviceFit=door");assert.match(r.headers.get("cache-control"),/no-store/);assert.deepEqual(await r.json(),{configured:true,total:1,opportunities:[{...item,readiness:"REVIEW"}]});
 assert.equal((await (await get("?q=unmatched")).json()).total,0);
 assert.equal((await get("?unknown=true")).status,400);
 await writeFile(file,"[]invalid");assert.equal((await get()).status,503);
 }finally{if(previous===undefined)delete process.env.FMD_APPROVED_OPPORTUNITIES_FILE;else process.env.FMD_APPROVED_OPPORTUNITIES_FILE=previous;await new Promise(resolve=>listener.close(resolve));await rm(dir,{recursive:true,force:true})}
});
