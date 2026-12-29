import express from "express"
import {chromium} from "@playwright/test"
import {resolve} from "node:path"
import {mkdirSync} from "node:fs"
import assert from "node:assert/strict"
const app=express()
app.use(express.static("dist/public"))
app.use((req,res)=>res.sendFile(resolve("dist/public/index.html")))
const server=app.listen(0,"127.0.0.1")
await new Promise(r=>server.once("listening",r))
const base="http://127.0.0.1:"+server.address().port
const out=process.env.FMD_PREVIEW_DIR
if(out)mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
try{
 const page=await browser.newPage({serviceWorkers:"block"})
 await page.route("**/*",r=>{
 const u=new URL(r.request().url())
 if(u.origin!==base)return r.abort()
 return u.pathname.startsWith("/api/")?r.fulfill({json:{reviews:[]}}):r.continue()
 })
 for(const width of [320,390,1366]){
 await page.setViewportSize({width,height:850})
 for(const route of ["/","/about","/contact"]){
 await page.goto(base+route)
 const mark=page.locator("footer").getByText(/NEQ 2282809146/).first()
 await mark.waitFor({timeout:45000})
 await mark.scrollIntoViewIfNeeded()
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
 if(out&&route==="/")await page.screenshot({path:out+"/footer"+width+".png"})
 console.log(route,width)
 }
 }
}finally{await browser.close();server.close()}
