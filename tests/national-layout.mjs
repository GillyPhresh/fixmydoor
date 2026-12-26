// Smoke-test the production UI locally, without contacting any external provider.
import {chromium} from "@playwright/test";
import express from "express";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const app=express();
app.use(express.static("dist/public"));
app.get(["/technician-application","/work-confirmation","/material-approval"],(_,res)=>res.sendFile(resolve("dist/public/index.html")));
const server=app.listen(0,"127.0.0.1");
await new Promise(resolve=>server.once("listening",resolve));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch();
try{
  for(const [width,lang] of [[320,"fr"],[375,"en"],[768,"fr"],[1366,"en"]]){
    const page=await browser.newPage({viewport:{width,height:800},serviceWorkers:"block",hasTouch:width<1000});
    const applications=[],decisions=[],errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    page.setDefaultTimeout(15000);
    await page.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      if(url.pathname==="/api/technician-applications"){
        applications.push(req.postDataJSON());
        return route.fulfill({json:{},status:202});
      }
      if(url.pathname==="/api/portal/public/work-confirmation"){
        const body=req.postDataJSON();
        if(body.decision)decisions.push(body.decision);
        return route.fulfill({json:{reference:"TEST-1",summary:"The door closes properly."}});
      }
      if(url.pathname.endsWith("/material-approval/lookup"))
        return route.fulfill({json:{valid:true,reference:"TEST-1",description:"Replacement hinges",amountCents:1900,status:"REQUESTED",expiresAt:new Date(Date.now()+60000).toISOString()}});
      return route.fulfill({status:401,json:{}});
    });
    const fits=async label=>{
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.ok(overflow<=1,label+" at "+width+" overflow "+overflow);
    };
    await page.goto(origin+"/technician-application?lang="+lang);
    const form=page.locator(".fd-apply form");
    await form.waitFor();
    await fits("Application");
    await page.locator(".recruit-start").click();
    for(const [key,value] of Object.entries({name:"Test Applicant",email:"applicant@example.invalid",phone:"4035550101",city:"Calgary",serviceFsa:"t2p 1a1",experience:"Experience in door alignment and maintenance."}))
      await form.locator("[name="+key+"]").fill(value);
    assert.equal(await form.locator("select[name=province]").inputValue(),"AB");
    await form.locator("[name=accepted]").check();
    await form.locator("button[type=submit]").click();
    await form.getByRole("alert").waitFor();
    assert.equal(applications.length,0);
    await form.locator(".scope-picker summary").first().click();
    await form.locator(".scope-picker input[type=checkbox]").first().check();
    await form.locator(".chosen-skills button").first().waitFor();
    await fits("Skills");
    await form.locator("button[type=submit]").click();
    await page.locator(".fd-apply .fd-success").waitFor();
    assert.equal(applications.length,1);
    assert.equal(applications[0].serviceFsa,"T2P");
    assert.equal(applications[0].requestedCategories.length,1);
    await fits("Application success");
    const token="A".repeat(43);
    await page.goto(origin+"/work-confirmation?lang="+lang+"#"+token);
    const buttons=page.locator(".customer-access button");
    await buttons.first().waitFor();
    await fits("Work confirmation");
    assert.equal(new URL(page.url()).hash,"");
    assert.deepEqual(decisions,[]);
    await buttons.nth(lang==="fr"?1:0).click();
    await buttons.first().waitFor({state:"hidden"});
    assert.deepEqual(decisions,[lang==="fr"?"DISPUTE":"CONFIRM"]);
    await page.goto(origin+"/material-approval?lang="+lang+"#"+token);
    await page.getByText("Replacement hinges",{exact:false}).waitFor();
    await fits("Materials");
    assert.deepEqual(errors,[]);
    await page.close();
    console.log("PASS",width,lang,"application, completion decision and materials review");
  }
}finally{
  await browser.close();
  server.close();
}
