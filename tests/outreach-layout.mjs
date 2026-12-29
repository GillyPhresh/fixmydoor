import {chromium} from "@playwright/test";
import express from "express";
import {resolve} from "node:path";
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {publicDirectory} from "../server/market.ts";
import {draft} from "../server/outreach.ts";
const dir=process.env.MAIL_PREVIEW_DIR;
if(dir)mkdirSync(dir,{recursive:true});
const app=express();app.use(express.static("dist/public"));app.get("/admin/opportunities",(_,res)=>res.sendFile(resolve("dist/public/index.html")));
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch();
try{
const page=await browser.newPage({serviceWorkers:"block"});
page.setDefaultTimeout(35000);
const samples=["home","business","trade"].flatMap(topic=>[false,true].map(fr=>({topic,fr,...draft({topic,province:"QC",fr})})));
const data={feed:{checked:Date.now(),rows:[{id:"DEMO-1",fit:"Doors",title:"Door repairs and accessibility upgrades",fr:"Réparation des portes",buyer:"Example Housing Society",region:"Montréal · Québec",address:"123 Example Road",email:"procurement@example.invalid",close:"2027-03-20",link:"https://canadabuys.canada.ca"}]},ready:false,total:1,accepted:0,review:0,people:[{topic:"home",province:"QC",name:"Alex Sample",draft:samples[0],email:"client@example.invalid",zone:"America/Toronto",campaign:{heading:"Repair options",services:["Door repair"],socialLinks:[],consent:"Portal opt-in"},captured:new Date().toISOString(),revision:"demo"}],samples,queue:[]};
const partnerExample=(id, status, requirement)=>({
  name: id === "history" ? "Example Housing Co-op" : "Example Vendor Network",
  kind:"property",city:"Calgary",province:"AB",url:"https://example.invalid/"+id,state:"matched",
  en:"Supplier applications",fr:"Candidatures de fournisseurs",checked:Date.now(),
  partner:{id,revision:"revision-"+id,status,email:id+"@example.invalid",title:"Vendor application",body:"Please review our application.",fr:false,requirement}
});
let sent=0,claim="READY";
await page.route("**/*",r=>{
const u=new URL(r.request().url());
if(u.origin!==base)return r.abort();
if(!u.pathname.startsWith("/api"))return r.continue();
if(u.pathname.endsWith("/outreach/partner")){
 const {action}=r.request().postDataJSON();claim=action==="reserve"?"MINE":action==="sent"?"SENT":"READY";return r.fulfill({json:{ok:true}})
}
if(u.pathname.endsWith("/outreach/reply")){
 assert.deepEqual(r.request().postDataJSON(),{id:"fixture",kind:"request",revision:"fixture-revision"});sent++;return r.fulfill({json:{accepted:true}})
}
return r.fulfill({json:u.pathname==="/api/auth/status"?{authenticated:true,manager:{name:"Demo Manager",role:"CEO",initials:"DM"}}:u.pathname==="/api/admin/outreach"?data:u.pathname.endsWith("/discovery")?[{province:"QC",kind:"business",city:"Montréal",id:"test",need:"Door alignment for two suites",date:new Date().toISOString().slice(0,10),url:"https://example.invalid/doors"}]:u.pathname.endsWith("/market")?{daily:{day:"2026-12-26",checked:Date.now(),current:true,search:{enabled:true,completed:78,total:78,items:[]}},directory:[{name:"Example Condo Board",kind:"condo",city:"Toronto",province:"ON",url:"https://example.invalid/partners",state:"matched",en:"Vendor enquiries",fr:"Fournisseurs",checked:Date.now(),partner:{id:"partner-demo",revision:"demo",status:claim,email:"vendors@example.invalid",title:"Future vendor eligibility in Toronto",body:"Hello, what coverage would you require for future vendor applications?",fr:false}},partnerExample("history","SENT"),partnerExample("documents","READY",["Attach your documents.","Joignez vos documents."]),...publicDirectory()],canReply:true,leads:[{id:"fixture",kind:"request",province:"QC",city:"Montréal",detail:"Door repair",date:new Date().toISOString(),name:"Alex Sample",reply:{email:"alex@example.invalid",fr:false,status:"READY",title:"A quick question about your service request",body:"Hello Alex, could you confirm whether you still need assistance and suggest two convenient times to reach you?",revision:"fixture-revision"}}],scanning:false}:{configured:false,opportunities:[]}});
});
for(const width of [320,390,768,1366]){
claim="READY";await page.setViewportSize({width,height:852});await page.goto(base+"/admin/opportunities");
await page.getByText("Alex Sample",{exact:true}).waitFor();
for(const [index,name] of ["tenders","drafts","schedule","local"].entries()){
await page.locator(".reach nav button").nth(index).click();
if(index===3){
 assert.equal(await page.getByText("Ville de Montréal",{exact:true}).count(),0);
 assert.equal(await page.locator(".partner-address strong").innerText().then(s=>s.trim()),"vendors@example.invalid");
 assert.equal(await page.locator(".compose-gmail").count(),0);
 await page.getByText("Review enquiry · EN",{exact:true}).click();
 await page.getByText("Take this enquiry",{exact:true}).click();
 const link=page.locator(".compose-mail");
 await link.waitFor();
 const gmail=new URL(await page.locator(".compose-gmail").getAttribute("href"));
 assert.equal(gmail.origin,"https://mail.google.com");
 assert.equal(gmail.searchParams.get("to"),"vendors@example.invalid");
 assert.equal(gmail.searchParams.get("su"),"Future vendor eligibility in Toronto");
 assert.match(gmail.searchParams.get("body"),/coverage.*future vendor applications\?[\s\S]+booking@fixmydoor\.ca$/);
 assert.match(await link.getAttribute("href"),/^mailto:vendors@example.invalid\?subject=/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 if(dir&&[390,1366].includes(width)){
 if(width===390){
   await page.locator(".partner-address").evaluate(el=>window.scrollTo(0,window.scrollY+el.getBoundingClientRect().top-85));
   await page.waitForTimeout(450);
   await page.screenshot({path:dir+"/partner"+width+".png"});
 }else{
   await page.locator(".reach article").filter({hasText:"Example Condo Board"}).first().screenshot({path:dir+"/partner"+width+".png"});
 }
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:dir+"/inbox"+width+".png",fullPage:true});
 }
 if(width===390){
   await page.getByRole("button",{name:"Français",exact:true}).first().click();
   await page.getByText("Ouvrir dans Gmail",{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   await page.getByRole("button",{name:"English",exact:true}).first().click();
 }
 await page.getByText("Release unsent draft",{exact:true}).click();
 await link.waitFor({state:"hidden"});
 await page.getByRole("button",{name:/^Sent 1$/}).click();
 await page.getByText("history@example.invalid",{exact:true}).waitFor();
 assert.equal(await page.locator(".partner-mail a,.partner-mail button").count(),0);
 await page.getByRole("button",{name:/^Documents 1$/}).click();
 await page.getByText("Review enquiry · EN",{exact:true}).click();
 const reserve=page.getByText("Take this enquiry",{exact:true});
 assert.ok(await reserve.isDisabled());
 await page.locator(".document-check input").check();
 assert.ok(await reserve.isEnabled());
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 await page.locator(".daily-filters summary").click();
 await page.locator(".market-tools select").first().selectOption("QC");
 await page.getByText("Clear filters",{exact:true}).waitFor();
 await page.locator(".reply-tabs button").first().click();
 await page.getByText("Ville de Montréal",{exact:true}).waitFor();
 assert.equal(await page.getByText("Ridgely",{exact:true}).count(),0);
 await page.getByText("Review reply · EN",{exact:true}).click()
 await page.getByText("Send email",{exact:true}).waitFor()
 if(dir&&width===390)await page.locator(".reach article").filter({hasText:"Alex Sample"}).first().screenshot({path:dir+"/reply.png"})
 await page.getByText("Send email",{exact:true}).click()
 await page.getByText("Accepted by email provider").waitFor()
}
if(index===1)assert.ok(await page.locator(".reach .approve").isDisabled());
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
if(dir&&[390,1366].includes(width))await page.screenshot({path:dir+"/"+name+width+".png",fullPage:true});
if(index===3){await page.getByText("Supplier checks & campaigns",{exact:true}).click();await page.locator(".reach .reach-note .approve").click();await page.getByText(/QC.*Clear region/).waitFor();}
}
}
assert.equal(sent,4);console.log("4 reservation, Gmail, document and sent-history flows, 16 layouts and four simulated sends passed");
}finally{await browser.close();server.close()}
