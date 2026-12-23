import {chromium} from "@playwright/test"
import express from "express"
import assert from "node:assert/strict"
import {resolve} from "node:path"
import {mkdirSync} from "node:fs"
const app=express()
app.use(express.static("dist/public"))
app.use((req,res)=>res.sendFile(resolve("dist/public/index.html")))
const server=app.listen(0,"127.0.0.1")
await new Promise(r=>server.once("listening",r))
const base="http://127.0.0.1:"+server.address().port
const dir=process.env.FMD_PREVIEW_DIR
if(dir)mkdirSync(dir,{recursive:true})
const browser=await chromium.launch()
try{
const page=await browser.newPage({serviceWorkers:"block"})
page.setDefaultTimeout(45000)
page.on("pageerror",e=>console.log("page error",e.message.slice(0,140)))
const entry={id:"sample",name:"Demo booking",phone:"5145550100",address:"Example",city:"Montréal",email:"demo@example.invalid",repairType:"door-repair",status:"CONFIRMED",createdAt:new Date().toISOString(),reminderAt:"2024-01-01T09:00:00Z"}
await page.route("**/*",r=>{
 const {origin,pathname:p}=new URL(r.request().url())
 if(origin!==base)return r.abort()
 if(!p.startsWith("/api/"))return r.continue()
 const json=p==="/api/auth/status"?{authenticated:true,manager:{name:"Demo Manager",role:"CEO",initials:"DM"}}:p==="/api/stats"?{recentBookings:[entry],recentReminderBookings:[],dueReminderBookings:0}:p==="/api/bookings"?{bookings:[entry],pagination:{pages:1}}:p.startsWith("/api/admin/requests/")?entry:p.endsWith("alerts")?{ids:[]}:p.includes("commercial")||p.includes("compliance")?[]:{}
 return r.fulfill({json})
})
for(const width of [320,390,1366]){
 await page.setViewportSize({width,height:850})
 async function check(name){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name)
 if(dir)await page.screenshot({path:dir+"/"+name+width+".png"})
 console.log(name,width)
 }
 await page.goto(base+"/admin?tab=jobs&flow=REMINDERS")
 const link=page.locator('a[href="/admin?tab=jobs&booking=sample"]').first()
 await link.waitFor()
 assert.equal(await page.locator('a[href="/admin?tab=overview&action=password"]').count(),2)
 assert.equal(await page.getByText("Demo booking",{exact:true}).count(),1)
 assert.equal(await page.getByText("No requests match these filters.",{exact:true}).count(),1)
 await check("recent")
 await link.click()
 await page.waitForURL("**/admin?tab=jobs&booking=sample")
 const passwordLink=page.locator('a[href="/admin?tab=overview&action=password"]:visible').first()
 if(await passwordLink.count())await passwordLink.click()
 else await page.goto(base+"/admin?tab=overview&action=password")
 await page.waitForURL("**/admin?tab=overview&action=password")
 await page.locator("#current-admin-password").waitFor()
 await page.goto(base+"/admin?tab=overview")

 await page.getByText("Settings",{exact:true}).last().waitFor()
 await page.locator('button').filter({hasText:/Change Password/i}).first().click()
 await page.locator("#current-admin-password").waitFor()
 await check("settings")
 await page.goto(base+"/admin/commercial#delivery")
 const form=page.locator("form").filter({has:page.locator('[name="baseFsa"]')})
 await form.locator('select[name="province"]').selectOption("QC")
 assert.equal(await form.locator('select[name="city"] option').filter({hasText:"Montréal"}).count(),1)
 await form.locator('select[name="province"]').selectOption("ON")
 assert.equal(await form.locator('select[name="city"] option').filter({hasText:"Toronto"}).count(),1)
 assert.equal(await form.locator('select[name="city"] option').filter({hasText:"Montréal"}).count(),0)
 await form.locator('select[name="province"]').selectOption("QC")
 await form.locator('select[name="city"]').selectOption({label:"Montréal"})
 await form.locator('select[name="baseFsa"]').selectOption("H2X")
 assert.equal(await form.locator('select[name="baseFsa"] option[value="other-value"]').count(),0)
 await form.locator('select[name="serviceRadiusKm"]').selectOption("75")
 await form.locator('select[name="experience"]').selectOption({index:2})
 assert.equal(await form.locator('select[name="baseFsa"]').evaluate(e=>[...e.options].some(o=>o.value==="H2X")),true)
 await form.scrollIntoViewIfNeeded()
 await check("dispatch")
 await page.goto(base+"/technician-application")
 const city=page.locator('input[name="city"]')
 await city.fill("Montréal")

 await page.waitForFunction(()=>document.querySelector('select[name="province"]').innerText.includes("Québec"))
 await city.fill("Laval")
 await page.waitForFunction(()=>document.querySelector('select[name="province"]').innerText.includes("Quebec"))
 await check("language")
}
}finally{await browser.close();server.close()}
