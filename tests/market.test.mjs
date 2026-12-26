import test from "node:test";
import assert from "node:assert/strict";
import {detect,region,publicDirectory,scan} from "../server/market.ts";
import {provinces,jurisdictionNames} from "../shared/regions.ts";
test("regional aliases and fixed supplier coverage",()=>{
 const rows=publicDirectory();
 assert.equal(new Set(rows.map(d=>d.url)).size,rows.length);
 for(const r of rows)assert.equal(new URL(r.url).protocol,"https:");
 for(const p of provinces){
 for(const name of [p,...jurisdictionNames[p]])assert.equal(region(" "+name.toUpperCase()+" "),p);
 if(!["NT","NU","YT"].includes(p))assert.ok(rows.some(d=>d.province===p));
 }
 assert.equal(region(null),"");
});
test("closed pages and script-only signals require review",()=>{
 assert.equal(detect("<script>register contractor</script>"),"review");
 assert.equal(detect("Not currently accepting vendor applications"),"review");
 assert.equal(detect("Devenez <b>partenaire</b>"),"matched");
});
test("scan caches, coalesces and isolates outages",async t=>{
 let calls=0;
 t.mock.method(globalThis,"fetch",async url=>{if(String(url).endsWith("/robots.txt"))return new Response("User-agent: *");if(++calls===1)throw Error();return new Response("Become a vendor",{headers:{"content-type":"text/html"}})});
 await Promise.all([scan(),scan()]);await scan();
 assert.equal(calls,publicDirectory().filter(x=>x.kind!=="portal").length);
 assert.equal(publicDirectory()[0].state,"unavailable");
 assert.equal(publicDirectory()[1].state,"matched");
});
