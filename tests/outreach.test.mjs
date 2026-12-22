import test from "node:test";
import assert from "node:assert/strict";
import {recipientKey,nextWindow,draft,registerOutreach} from "../server/outreach.ts";
import {tenders} from "../server/tenders.ts";
import express from "express";
test("open tenders preserve quoted fields, filter closed notices and deduplicate references",()=>{
 const h="title-titre-eng,referenceNumber-numeroReference,tenderStatus-eng,tenderClosingDate-date,noticeURL-eng,contractingEntityName-eng";
 const item='"Office furniture, repair",x,Open,2099-01-01,javascript:evil,"School, Board"';
 const r=tenders([h,item,item,item.replace("Open","Closed").replace(",x,",",y,"),item.replace("2099","2000").replace(",x,",",z,")].join("\n"));
 assert.equal(r.length,1);assert.equal(r[0].buyer,"School, Board");assert.match(r[0].link,/^https:\/\/canadabuys/);
 assert.throws(()=>tenders("bad headers"));
});
test("recipient keys, regional timing, draft audience and language",()=>{
 assert.equal(recipientKey("First.Last+test@gmail.com"),recipientKey("firstlast@googlemail.com"));
 assert.equal(recipientKey(" Person@example.org "),recipientKey("person@example.org"));
 assert.equal(new Date(nextWindow(Date.parse("2026-03-06T23:00:00Z"),"America/Toronto",18)).toISOString(),"2026-03-09T14:18:00.000Z");
 assert.match(draft({topic:"trade",fr:true,province:"QC"}).url,/technician-application/);
 assert.doesNotMatch(draft({topic:"home",fr:false,province:"BC"}).body,/Montréal/);
});
test("outreach requires management and rejects approval while paused",async()=>{
 const app=express();app.use(express.json());
 registerOutreach(app,(req,res,next)=>{if(!req.headers.authorization)return res.sendStatus(401);req.session={adminId:"test"};next()});
 const s=app.listen(0,"127.0.0.1");await new Promise(r=>s.once("listening",r));
 try{
 const url="http://127.0.0.1:"+s.address().port+"/api/admin/outreach";
 assert.equal((await fetch(url)).status,401);
 assert.equal((await fetch(url+"/market")).status,401);
 const res=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",authorization:"demo"},body:JSON.stringify({action:"approve",targets:[{key:"a".repeat(64),revision:"test"}]})});
 assert.equal(res.status,409);
 }finally{s.close()}
});