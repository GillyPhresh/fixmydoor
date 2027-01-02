import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const app=express();app.use(express.static("dist/public"));app.use((q,r)=>r.sendFile(resolve("dist/public/index.html")));
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port;const browser=await chromium.launch();
try {
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});
  await page.addInitScript(()=>{localStorage.setItem("fixmydoor-language","en");localStorage.setItem("fixmydoor-cookie-choice-v2","denied");localStorage.setItem("fixmydoor-push-offer-v1","dismissed")});
  await page.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==="/api/google-reviews"||u.pathname==="/api/reviews")return r.fulfill({json:{reviews:[]}});if(u.pathname==="/api/content")return r.fulfill({json:{items:[]}});if(u.pathname.startsWith("/api/"))return r.fulfill({status:503});return r.continue()});
  await page.goto(base);
  const section=page.locator(".fd-front .fd-coverage");await section.waitFor();
  const countryMap=section.locator("a.country-link img[src='/brand-scenes/canada.svg']");
  assert.equal(await countryMap.count(),1);
  assert.equal(await countryMap.isVisible(),true);
  assert.equal(await section.locator("a[href='/coverage']").count(),2);
  assert.equal(await section.locator(":scope > img").isVisible(),width>920);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.close();console.log("Homepage coverage passed",width);
 }
}finally{await browser.close();server.close();}
