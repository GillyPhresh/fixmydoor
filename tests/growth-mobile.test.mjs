import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {campaignCopy,discountedUnit,consolePages} from "../shared/growth.ts";
import {regionalPages,cityPages} from "../shared/service-guide.ts";
import {sitemapRoutes,resolveSeoPage} from "../shared/seo.ts";
test("line discounts round to cents and reject invalid percentages",()=>{
 assert.equal(discountedUnit(105,10),95);
 assert.equal(discountedUnit(100,100),0);
 for(const v of [-1,0,NaN,Infinity,101,10.1])assert.throws(()=>discountedUnit(100,v));
});
test("all Canadian regions have unique bilingual pages and campaign messages",()=>{
 const pages=[...regionalPages,...cityPages];
 assert.equal(new Set(pages.map(p=>p.path)).size,52);
 for(const p of pages){
 assert.equal(sitemapRoutes.filter(x=>x===p.path).length,1);
 const page=resolveSeoPage(p.path);
 for(const key of ["title","description","frenchTitle","frenchDescription"])assert.ok(page[key]?.length>10);
 for(const fr of [true,false])for(const tag of ["commercial","recruit"])assert.ok(campaignCopy(p.code,fr,tag).includes(p.code));
 }
});
test("offline schedule serves only the static shell with an exact URL",async()=>{
 const listeners={},origin="https://example.test";
 const self={location:{origin},addEventListener:(name,fn)=>listeners[name]=fn};
 const cached=[];
 vm.runInNewContext(fs.readFileSync("client/public/sw.js","utf8"),{self,URL,caches:{open:async()=>({match:async path=>{cached.push(path);return "copy"}})}});
 for(const path of ["/portal-offline.html","/shift-v1.js","/portal","/api/portal/dashboard"]){
 let task;listeners.fetch({request:{url:origin+path,method:"GET",headers:{has:()=>false},mode:"navigate"},respondWith:v=>task=v});
 if(task)assert.equal(await task,"copy");
 }
 assert.deepEqual(cached,["/portal-offline.html","/shift-v1.js"]);
});

test("local Search Console import drops third parties, tokens and private routes",()=>{
 const csv="Pages,Clicks,Impressions,CTR\\nhttps://www.fixmydoor.ca/coverage/on?lang=fr&x=123,4,42,10%\\nhttps://www.fixmydoor.ca/portal/invite,1,5,20%\\nhttps://fixmydoor.ca.evil.test/,2,1,50%";
 assert.deepEqual(consolePages(csv.replaceAll("\\n","\n")),[{url:"/coverage/on?lang=fr",clicks:4,impressions:42}]);
});