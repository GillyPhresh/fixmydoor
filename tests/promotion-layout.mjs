import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const app = express();
app.use(express.static("dist/public"));
app.use((req,res)=>res.sendFile(resolve("dist/public/index.html")));
const server=app.listen(0,"127.0.0.1");
await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch();
try {
 for(const width of [320,390,1366]){
  const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:"block"});
  await page.addInitScript(()=>{localStorage.setItem("fixmydoor-language","en");localStorage.setItem("fixmydoor-cookie-choice-v2","denied");localStorage.setItem("fixmydoor-human-check-v2","verified");localStorage.setItem("fixmydoor-push-offer-v1","dismissed");});
  const items=["Door repair","Furniture assembly"].map((title,i)=>({id:String(i),title,category:"advert",active:true,sortOrder:i,image:"/service-photography/door-repair-hero.webp"}));
  await page.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==="/api/content")return r.fulfill({json:{items}});if(u.pathname==="/api/google-reviews" || u.pathname==="/api/reviews")return r.fulfill({json:{reviews:[]}});if(u.pathname.startsWith("/api/"))return r.fulfill({json:[]});return r.continue()});
  await page.goto(base);
  const promo=page.locator(".fd-promo");
  await promo.waitFor();
  const box=await promo.boundingBox();
  assert.ok(box.width<=310 && box.height<=110 && box.x>=0 && box.x+box.width<=width);
  await promo.getByRole("button",{name:"Next promotion"}).click();
  await promo.getByText("Furniture assembly").waitFor();
  await promo.getByRole("button",{name:"Preview promotion"}).click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await promo.getByRole("button",{name:"Dismiss promotion"}).click();
  await promo.waitFor({state:"hidden"});
  await page.reload();
  await promo.waitFor({state:"hidden"});
  await page.close();
  console.log("Promotion passed",width);
 }
} finally {await browser.close();server.close();}
