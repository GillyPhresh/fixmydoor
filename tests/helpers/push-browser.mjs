import {chromium,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import assert from "node:assert/strict";

export async function checkTaps(base,cookie,booking,invoice){
  assert.equal(new URL(base).hostname,"127.0.0.1");
  const browser=await chromium.launch();
  try{
    for(const width of [390,1366]){
      const ctx=await browser.newContext({viewport:{width,height:860},serviceWorkers:"block"});
      const i=cookie.indexOf("=");
      await ctx.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:base}]);
      await ctx.route("**/*",route=>{
        const req=route.request();
        return new URL(req.url()).origin===base&&req.method()==="GET"?route.continue():route.abort();
      });
      const page=await ctx.newPage();
      const handlers={};
      let task,notification;
      const self={location:{origin:base},registration:{showNotification:async(_,options)=>notification=options},
        addEventListener:(event,fn)=>handlers[event]=fn,
        clients:{matchAll:async()=>[],openWindow:url=>page.goto(url,{waitUntil:"domcontentloaded"})}};
      runInNewContext(readFileSync("client/public/sw.js","utf8"),{self,URL});
      const waitUntil=p=>task=p;
      for(const [label,payload,selector] of [
        ["request",{booking},".mg-body a[href='/admin/commercial#booking/"+booking+"']"],
        ["invoice",{finance:"paid",invoice},".mg-body .cm-panel"],
        ["alerts",{update:{title:"Management",fr:"Gestion",url:"/admin/notify"}},".phone-alerts"],
        ["messages",{update:{title:"Support",fr:"Soutien",url:"/admin?inbox=1"}},".fmd-account dialog[open]"]
      ]){
        handlers.push({data:{json:()=>payload},waitUntil});
        await task;
        handlers.notificationclick({notification:{...notification,close(){}},waitUntil});
        await task;
        await expect(page.locator(selector).first()).toBeVisible({timeout:15000});
        if(label==="alerts")await expect(page.getByRole("region",{name:"Executive delivery"})).toContainText("CTO");
        if(label==="invoice")await expect(page.locator(".mg-body")).toContainText(/invoice/i);
        await page.waitForTimeout(450);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label);
        await page.screenshot({path:"test-results/push/"+label+"-"+width+".png"});
      }
      await ctx.close();
    }
  }finally{await browser.close()}
}
