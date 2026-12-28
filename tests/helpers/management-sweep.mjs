import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

// Run only inside the disposable integration fixture. Never allow an external
// request, a real provider, or a write during exploratory button checks.
export async function managementSweep(base, cookie) {
  assert.equal(new URL(base).hostname,"127.0.0.1");
  const browser = await chromium.launch();
  const folder="test-results/admin-sweep";
  mkdirSync(folder,{recursive:true});
  const report=[];
  try {
    // Keep high-volume click checks in a separate disposable server run
    // from desktop navigation so production request limits stay intact.
    const clicks=process.env.FMD_BUTTON_CHECK==="1";
    const widths=clicks?[390]:process.env.FMD_DESKTOP_ONLY==="1"?[1366]:[390,1366];
    for (const width of widths) {
      const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:"block"});
      const i=cookie.indexOf("=");
      await ctx.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:base}]);
      let row;
      await ctx.route("**/*",route=>{
        const req=route.request(), url=new URL(req.url());
        if(url.origin!==base)return route.abort();
        if(!["GET","HEAD"].includes(req.method())) {
          row?.blocked.push(url.pathname);
          return route.fulfill({status:409,json:{error:"Paused in local preview"}});
        }
        return route.continue();
      });
      const page=await ctx.newPage();
      page.setDefaultTimeout(12000);
      await page.addInitScript(()=>{
        localStorage.removeItem("fixmydoor-admin-reminder-watch-dismissed-v1");
        window.open=()=>{window.previewPopup=true;return null;};
        window.print=()=>{window.previewPopup=true};
        document.addEventListener("click",e=>{
          const link=e.target.closest?.("a");
          if(link && !["http:","https:","blob:","data:"].includes(link.protocol)) e.preventDefault();
        },true);
      });
      page.on("dialog",d=>d.dismiss());
      page.on("pageerror",e=>row?.errors.push(e.message.slice(0,120)));
      let missingPhotos=0;
      page.on("response",r=>{
        if(r.status()===404 && /\/photos\/\d+$/.test(r.url())){missingPhotos++;return;}
        if(r.status()>=400&&r.request().method()==="GET")row?.errors.push(r.status()+" "+new URL(r.url()).pathname);
      });
      await page.goto(base+"/admin");
      await page.locator(".mg-rail").waitFor({state:"attached"});
      const urls=await page.locator(".mg-rail a:not(.mg-brand)").evaluateAll(links=>links.map(a=>a.getAttribute("href")));
      assert.ok(urls.length>=33);
      const search=page.getByRole("searchbox",{name:"Find a section"});
      if(width===390)await page.getByRole("button",{name:"Open menu",exact:true}).click();
      await search.fill("invoice");
      await expect(page.locator(width===390?"dialog[open] nav":".mg-rail").getByRole("link",{name:"Invoices",exact:true})).toHaveCount(1);
      await search.fill("");
      if(width===390)await page.getByRole("button",{name:"Close menu"}).click();
      for(const href of urls) {
        row={width,href,buttons:[],errors:[],blocked:[]};
        report.push(row);
        try {
          if(width===390)await page.getByRole("button",{name:"Open menu",exact:true}).click();
          const menu=width===390?"dialog[open] nav":".mg-rail";
          await page.locator(menu+' a:not(.mg-brand)[href="'+href+'"]').click();
          await page.waitForURL(base+href);
          await page.locator(".mg-body :is(h1,h2,h3,form,section)").first().waitFor({state:"attached"});
          await page.waitForTimeout(330);
          const body=page.locator(".mg-body");
          row.title=(await body.innerText()).trim().slice(0,55);
          row.overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
          row.active=await page.locator(".mg-rail [aria-current]").getAttribute("href",{timeout:150}).catch(()=>null);
          row.buttons=await body.locator("button:visible").evaluateAll(bs=>bs.map(b=>({label:(b.innerText||b.ariaLabel||b.title||"").trim().slice(0,55),disabled:b.disabled})));
          await page.screenshot({path:folder+"/"+width+"-"+urls.indexOf(href)+".png"});
          if(href==="/admin?tab=visits"){
            const date=body.locator(".v-date input[type=date]");
            const initial=await date.inputValue();
            await body.locator(".v-date button").last().click();
            await expect(date).not.toHaveValue(initial);
            await body.locator(".v-date button").first().click();
            await expect(date).toHaveValue(initial);
          }
          if(href==="/admin?tab=recovery&settings=1"){
            const toggle=body.getByRole("checkbox",{name:/Offer optional deposits|Proposer un acompte/});
            const initial=await toggle.isChecked();
            await toggle.click();
            await expect(toggle).toBeChecked({checked:!initial});
            await body.getByRole("button",{name:/Undo changes|Annuler les modifications/}).click();
            await expect(toggle).toBeChecked({checked:initial});
          }
          if(href.includes("action=password")){
            await expect(page.getByRole("dialog")).toBeVisible();
            await page.keyboard.press("Escape");
            await expect(page.getByRole("dialog")).toBeHidden();
          }
          if(clicks && !href.includes("action=password")){
            const buttons=body.locator("button:visible");
            // Start from the last control so opening a panel won't shift earlier buttons.
            for(let j=row.buttons.length-1;j>=0;j--){
              const item=row.buttons[j];
              if(item.disabled)continue;
              const target=buttons.nth(j);
              try {
                const getLabel=()=>buttons.evaluateAll((bs,index)=>{
                  const b=bs[index];
                  return b?(b.innerText||b.ariaLabel||b.title||"").trim().slice(0,55):null;
                },j);
                const label=j<await buttons.count()?await getLabel().catch(()=>""):"";
                if(label!==item.label) {
                  await page.goto(base+href);
                  await expect.poll(getLabel,{timeout:10000}).toBe(item.label);
                }
                const requests=[];
                const record=req=>{if(req.url().startsWith(base+"/api/"))requests.push(req.method()+" "+new URL(req.url()).pathname)};
                const snapshot=()=>page.evaluate(()=>document.body.innerText+"|"+Array.from(document.querySelectorAll("input,select,[aria-pressed=true],[aria-selected=true],[data-state=active],:invalid:focus")).map(e=>e.value+e.checked+e.innerText+e.className).join("|"));
                const before=await snapshot();
                page.on("request",record);
                try{
                  const missingBefore=missingPhotos;
                  await target.click({timeout:8000});
                  await page.waitForTimeout(item.label==="View"?450:120);
                  if(missingPhotos>missingBefore) {
                    const retry=page.getByRole("button",{name:"Retry photo 1"});
                    await expect(retry).toBeVisible();
                    const failed=missingPhotos;
                    await retry.click();
                    await expect.poll(()=>missingPhotos).toBeGreaterThan(failed);
                    await expect(retry).toBeVisible();
                    item.fallback=true;
                  }
                  item.result=page.url()!==base+href?"navigation":requests.length?"request":before!==await snapshot()?"screen change":"click";
                }finally{page.off("request",record)}
                await page.keyboard.press("Escape");
                if(page.url()!==base+href||await page.locator('[role="dialog"]:visible').count()){
                  await page.goto(base+href);
                  await page.waitForTimeout(350);
                }
              } catch(e) {
                item.result="inspect";
                item.detail=e.message.slice(0,400);
                await page.goto(base+href);
                await page.waitForTimeout(350);
              }
            }
          }
        } catch(e) {
          row.errors.push(e.message.slice(0,170));
          await page.goto(base+"/admin");
        }
        writeFileSync(folder+"/report-"+width+".json",JSON.stringify(report.filter(r=>r.width===width)));
      }
      await page.goto(base+"/admin");
      if(width===390) await page.locator(".mg-bottom button").click();
      else await page.getByRole("button",{name:"Account menu"}).click();
      await expect(page.locator("dialog[open] nav")).toBeVisible();
      await page.keyboard.press("Escape");
      const quick=page.locator(".mg-actions a");
      await expect(quick).toHaveCount(9);
      const routes=await quick.evaluateAll(links=>links.map(a=>a.href));
      for(const [index,url] of routes.entries()){
        assert.equal(new URL(url).origin,base);
        await quick.nth(index).click();
        await page.waitForURL(url);
        try {
          await page.locator(".mg-body :is(h1,h2,h3,form,section),[role=dialog],dialog[open]").first().waitFor({state:"attached"});
        } catch(e) {
          throw Error("Shortcut "+url+" "+page.url()+" "+row.errors.join(",")+" "+(await page.locator("body").innerText()).slice(0,120),{cause:e});
        }
        await page.goto(base+"/admin");
      }
      assert.deepEqual(row.errors,[]);
      await ctx.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(report.flatMap(r=>r.buttons.filter(b=>b.result==="inspect").map(b=>[r.href,b.label,b.detail])),[]);
  assert.deepEqual(report.filter(r=>r.errors.length||r.overflow>1||!r.title||r.href!==r.active).map(r=>[r.width,r.href,r.active,r.errors]),[]);
}
