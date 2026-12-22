import test from "node:test"
import assert from "node:assert/strict"
import {randomUUID} from 'node:crypto';import {unlinkSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';const db=join(tmpdir(),'discovery-'+randomUUID()+'.db');process.env.DATABASE_URL='file:'+db.split(String.fromCharCode(92)).join('/');process.env.NODE_ENV='test';
const {report}=await import('../server/discovery.ts')
import {provinces} from "../shared/regions.ts"
const d=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
const sample={kind:"business",province:"QC",city:"Montréal",need:"Replace hinges",date:d(0),url:"https://example.org/test?utm_source=campaign#title"}
test("dated reports validate regions, remove trackers and reject contact harvesting",()=>{
 for(const province of provinces)assert.equal(report.parse([{...sample,province}])[0].url,"https://example.org/test")
 for(const patch of [{province:"CA"},{date:d(1)},{date:d(-15)},{url:"broken"},{url:"javascript:alert(1)"},{url:"https://example.invalid/"},{email:"user@example.invalid"},{need:"hello@example.org"},{city:"555-555-5555"}])assert.equal(report.safeParse([{...sample,...patch}]).success,false)
 assert.equal(report.safeParse(Array(81).fill(sample)).success,false)
})
import express from "express"
const {prisma}=await import('../server/prisma.ts');const {registerOutreach}=await import('../server/outreach.ts');
test("management review is idempotent, preserves text and cannot enqueue an email",async t=>{
 assert.match(process.env.DATABASE_URL,/discovery-/);await prisma.$executeRawUnsafe('CREATE TABLE AuditEvent (id TEXT PRIMARY KEY, entityType TEXT, entityId TEXT, actorType TEXT, actorId TEXT, action TEXT, metadata TEXT, createdAt DATETIME DEFAULT CURRENT_TIMESTAMP)');
 const app=express(); app.use(express.json())
 registerOutreach(app,(req,res,next)=>{if(!req.headers.authorization)return res.sendStatus(401);req.session={adminId:"test"};next()})
 const server=app.listen(0,"127.0.0.1")
 await new Promise(r=>server.once("listening",r))
 try{
 const url="http://127.0.0.1:"+server.address().port+"/api/admin/outreach/discovery"
 const headers={"Content-Type":"application/json",authorization:"demo"}
 const post=body=>fetch(url,{method:"POST",headers,body:JSON.stringify(body)})
 assert.equal((await fetch(url)).status,401)
 assert.equal((await (await post({rows:[sample,sample]})).json()).count,1)
 assert.equal((await (await post({rows:[sample]})).json()).count,0)
 const reply={id:(await prisma.auditEvent.findFirst()).id,body:"Please confirm the scope."}
 assert.equal((await post(reply)).status,200)
 assert.equal((await post(reply)).status,409)
 assert.equal((await (await fetch(url,{headers})).json())[0].approved,reply.body)
 assert.deepEqual((await prisma.auditEvent.findMany()).map(r=>r.action),["FOUND","REVIEWED"])
 }finally{server.close();await prisma.$disconnect();unlinkSync(db)}
})
