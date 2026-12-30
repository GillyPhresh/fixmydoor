import { chromium } from "@playwright/test";
import express from "express";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const app = express();
app.get("/fixture.webm",(q,r)=>r.sendFile(resolve("tests/fixtures/promotion.webm")));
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
  const items=["Door repair","Furniture assembly"].map((title,i)=>({id:String(i),title,category:"advert",active:true,sortOrder:i,image:i===1?"/fixture.webm":"/service-photography/door-repair-hero.webp"}));
  await page.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname==="/api/content")return r.fulfill({json:{items}});if(u.pathname==="/api/google-reviews" || u.pathname==="/api/reviews")return r.fulfill({json:{reviews:[]}});if(u.pathname.startsWith("/api/"))return r.fulfill({json:[]});return r.continue()});
  await page.goto(base);
  const promo=page.locator(".fd-promo");
  await promo.waitFor();
  const box=await promo.boundingBox();
  assert.ok(box.width<=350 && box.height<=130 && box.x>=0 && box.x+box.width<=width);
  await promo.getByRole("button",{name:"Next promotion"}).click();
  await promo.getByText("Furniture assembly").waitFor();
  const video=promo.locator("video");await video.waitFor();await page.waitForFunction(()=>{const v=document.querySelector(".fd-promo video");return v && !v.paused && v.currentTime>0});
  if(width===390 || width===1366) await page.screenshot({path:"test-results/promotion-compact-"+width+".png"});
  await promo.getByRole("button",{name:"Pause video"}).click();assert.equal(await video.evaluate(v=>v.paused),true);
  await promo.getByRole("button",{name:"Play video"}).click();
  await promo.getByRole("button",{name:"Notification settings"}).click();await page.getByRole("dialog",{name:"FixMyDoor notifications"}).waitFor();await page.keyboard.press("Escape");
  await promo.getByRole("button",{name:"Enlarge promotion"}).click();
  await page.getByRole("dialog",{name:"Furniture assembly"}).waitFor();
  assert.equal(await page.locator(".fd-promo-dialog video").getAttribute("controls"),"");
  if(width===390 || width===1366) await page.screenshot({path:"test-results/promotion-expanded-"+width+".png"});
  await page.keyboard.press("Escape");
  await promo.getByRole("button",{name:"Dismiss promotion"}).click();
  await promo.waitFor({state:"hidden"});
  await page.reload();
  await promo.waitFor({state:"hidden"});
  await page.close();
  console.log("Promotion passed",width);
 }
} finally {await browser.close();server.close();}
