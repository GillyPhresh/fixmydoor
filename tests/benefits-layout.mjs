// Run against the locally built client, with synthetic responses and all outbound traffic blocked.
import express from "express";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {mkdir} from "node:fs/promises";
const dir=process.env.FMD_DESIGN_ARTIFACTS;
assert(dir);
await mkdir(dir,{recursive:true});
const app=express();
app.use(express.static("dist/public"));
app.get("/admin",(_,r)=>r.sendFile(resolve("dist/public/index.html")));
const service=app.listen(0,"127.0.0.1");
await new Promise(r=>service.once("listening",r));
const base="http://127.0.0.1:"+service.address().port;
let browser;
try{
 browser=await chromium.launch();
 const page=await browser.newPage({serviceWorkers:"block"});
 const errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>{for(const [k,v] of [["cookie-choice-v2","denied"],["human-check-v2","verified"],["push-choice-v1","denied"]])localStorage.setItem("fixmydoor-"+k,v)});
 await page.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(!url.pathname.startsWith("/api/"))return route.continue();
   return route.fulfill({json:url.pathname==="/api/auth/status"?{manager:{name:"Demo Manager",title:"CEO"}}:url.pathname.endsWith("/benefits/connect")?{platform:"missing",approved:0,linked:0}:url.pathname.endsWith("/benefits")?{rules:{revision:"initial",credit:1000,limit:1000,commission:20},summary:{gross:15900,refunds:0,net:15400,processing:500,pending:0,count:1},connect:false}:[]});
 });
 await page.goto(base+"/admin?tab=earnings");
 await page.getByRole("button",{name:"Check Connect access"}).click({timeout:15000});
 await page.getByText(/0 \/ 0 approved technicians linked/).waitFor({timeout:5000});
 const panel=page.locator("section").filter({has:page.locator("summary")}).last();
 await page.locator("summary").first().click({timeout:12000});
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  await page.waitForTimeout(180);
  assert(await page.getByText(/154\.00|154,00/).count());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),String(width));
  assert(await panel.locator("input").evaluateAll(nodes=>nodes.length===3&&nodes.every(n=>n.getBoundingClientRect().right<=innerWidth)));
  await page.screenshot({path:resolve(dir,"payments-"+width+".png"),fullPage:true});
  console.log("Layout passed",width);
 }
 await page.route("**/api/admin/earnings",route=>route.fulfill({json:[{
   id:"fixture",token:"a".repeat(64),invoiceId:"inv",name:"Demo Technician",job:"DEMO-42",invoice:"INV-42",
   approvedOn:"2026-12-01T12:00:00Z",cap:10000,commission:20,approved:{labour:10000,percent:20,fee:2000,technician:8000},
   canTransfer:true,completionEmailState:"confirmed",review:false,payoutApproved:false,reconciled:false
 }]}));
 await page.reload();
 const summary=page.locator("summary").filter({hasText:"Pay through Stripe"});
 await summary.click({timeout:12000});
 const details=summary.locator("..");
 for(const width of [390,1366]){
   await page.setViewportSize({width,height:900});
   await details.scrollIntoViewIfNeeded();
   assert(await details.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await details.screenshot({path:resolve(dir,"transfer-"+width+".png")});
 }
 assert.deepEqual(errors,[]);
}finally{await browser?.close();service.close()}