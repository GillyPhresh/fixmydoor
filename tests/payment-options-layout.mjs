import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const app=express();
app.use(express.static("dist/public"));
app.use((q,r)=>r.sendFile(resolve("dist/public/index.html")));
const server=app.listen(0,"127.0.0.1");
await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch();
try {
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});
  await page.addInitScript(()=>{localStorage.setItem("fixmydoor-language","en");localStorage.setItem("fixmydoor-cookie-choice-v2","denied");localStorage.setItem("fixmydoor-push-offer-v1","dismissed")});
  await page.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==="/api/google-reviews"||u.pathname==="/api/reviews")return r.fulfill({json:{reviews:[]}});if(u.pathname==="/api/content")return r.fulfill({json:{items:[]}});if(u.pathname.startsWith("/api/"))return r.fulfill({status:503});return r.continue()});
  await page.goto(base);
  for(const name of ["Stripe","Visa","Mastercard","American Express","Discover"]){
   const button=page.getByRole("button",{name:"Payment options with "+name,exact:true});
   await button.click();
   const dialog=page.getByRole("dialog",{name:new RegExp(name)});
   await dialog.waitFor();
   if(name==="Visa"){const box=await dialog.boundingBox();assert.ok(box.width<=width && box.x>=0);const colors=await dialog.locator("p").evaluate(el=>({text:getComputedStyle(el).color,background:getComputedStyle(el.closest("dialog")).backgroundColor}));assert.notEqual(colors.text,colors.background);await page.screenshot({path:"test-results/payment-dialog-"+width+".png"});}
   assert.equal(await dialog.getByRole("link",{name:"Pay an existing invoice"}).getAttribute("href"),"/portal/login");
   assert.equal(await dialog.getByRole("link",{name:"Request a new service"}).getAttribute("href"),"/request-a-repair");
   await page.keyboard.press("Escape");
   await dialog.waitFor({state:"hidden"});
   assert.equal(await button.evaluate(el=>el===document.activeElement),true);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.close();
  console.log("Payment options passed",width);
 }
}finally{await browser.close();server.close();}
