import { chromium, expect } from "@playwright/test";
export async function checkReviews(base){
  const browser=await chromium.launch();
  try{
    for(const width of [390,1366]){
      const ctx=await browser.newContext({viewport:{width,height:880},serviceWorkers:"block"});
      await ctx.route("**/*",route=>{
        const req=route.request();
        return new URL(req.url()).origin===base&&req.method()==="GET"?route.continue():route.abort();
      });
      const page=await ctx.newPage();
      const fr=width===390;
      await page.addInitScript(lang=>localStorage.setItem("fixmydoor-language",lang),fr?"fr":"en");
      await page.goto(base+"/#google-reviews",{waitUntil:"domcontentloaded"});
      const panel=page.locator("#google-reviews");
      await expect(panel.locator("a").first()).toHaveAttribute("href","https://g.page/r/CeZinY_kV0VcEAI/review");
      await expect(panel.locator("a").last()).toHaveAttribute("href",/query_place_id=ChIJlT77IkgZyUwR5mKdj-RXRVw/);
      await expect(panel).toContainText(fr?"Avis Google":"Google reviews");
      await panel.locator(".gr-intro").screenshot({path:"test-results/reviews/"+width+".png"});
      await page.route("**/api/google-reviews*",route=>{
        const more=route.request().url().includes("?cursor=");
        route.fulfill({json:{reviews:[1,2,3].map(stars=>({stars,author:"Sample "+stars,text:"Test <b>text</b>",date:"2026-02-02T12:00:00Z"})),next:more?undefined:"next"}});
      });
      await page.reload({waitUntil:"domcontentloaded"});
      await expect(panel.locator("article")).toHaveCount(3);
      await expect(panel.locator("article b")).toHaveCount(0);
      await panel.locator("button").click();
      await expect(panel.locator("article")).toHaveCount(6);
      expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
      await ctx.close();
    }
  }finally{await browser.close()}
}
