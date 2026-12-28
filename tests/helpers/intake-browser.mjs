import assert from "node:assert/strict";
import {chromium,expect} from "@playwright/test";
export async function verifyIntake(base,cookie){
 const browser=await chromium.launch();
 try{
 for(const width of [320,390,1366]){
 const ctx=await browser.newContext({viewport:{width,height:820},serviceWorkers:"block"});
 await ctx.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
 const page=await ctx.newPage();
 page.setDefaultTimeout(18000);
 page.on("pageerror",err=>console.log("Browser error",err.message.slice(0,140)));
 const check=async name=>{
   if(process.env.FMD_PREVIEWS)await page.screenshot({path:process.env.FMD_PREVIEWS+"/"+name+width+".png"});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 };
 await page.goto(base+"/request-a-repair");
 await page.locator(".fd-book-choices").first().waitFor();
 await check("guest");
 await page.goto(base+"/request-a-repair?visit=remote");
 const remoteCard=page.getByTestId("remote-assessment-card");
 await expect(remoteCard).toBeVisible();
 const remoteCardBox=await remoteCard.boundingBox();
 assert.ok(remoteCardBox&&remoteCardBox.y<page.viewportSize().height-100,"remote price and booking option should appear before the fold");
 await page.getByText(/Pay the full assessment price securely through Stripe at review/).waitFor();
 await page.getByLabel(/Your time zone for the call/).waitFor();
 await check("remote-assessment");
 const i=cookie.indexOf("=");
 await ctx.addCookies([{name:cookie.slice(0,i),value:cookie.slice(i+1),url:base}]);
 await page.goto(base+"/admin/commercial#newCustomer");
 await page.getByLabel("Customer name").fill("Test Caller "+width);
 await page.locator('input[name=phone]').fill("5145550134");
 await check("customer");
 await page.getByRole("button",{name:"Save",exact:true}).click();
 await page.getByRole("heading",{name:"Test Caller "+width}).waitFor();
 await page.goto(base+"/admin/commercial#invoices");
 await page.locator('a[href="#newInvoice"]').click();
 await page.getByRole("button",{name:"Create draft"}).first().waitFor();
 await check("invoice");
 await page.goto(base+"/admin?tab=overview&add=1");
 await page.locator("#manual-booking-name").fill("Sample phone client "+width);
 await page.locator("#manual-booking-phone").fill("5145550133");
 await page.getByPlaceholder("H3G 1H6").fill("H3G 1H6");
 await check("call");
 await page.getByRole("button",{name:"Save request",exact:true}).click();
 await page.waitForURL("**/admin/commercial#booking/*");
 await page.getByRole("link",{name:"Customer profile"}).waitFor();
 const panel=page.locator(".cm-intake-pay");
 await panel.waitFor();
 await panel.locator('[name=email]').fill("intake"+width+"@example.invalid");
 await panel.locator('[name=amount]').fill("159.00");
 await panel.locator('[type=checkbox]').check();
 await check("agreed-price");
 await panel.getByRole("button",{name:"Review invoice draft"}).click();
 await page.waitForURL("**/admin/commercial#invoice/*");
 await page.getByRole("button",{name:/Issue invoice/}).waitFor();
 await check("invoice-review");
 await ctx.close();
 }
 }finally{await browser.close()}
}
