import assert from "node:assert/strict";
import {cityPages,regionalPages} from "../shared/service-guide.ts";
const host="https://www.fixmydoor.ca";
async function get(url){
 const res=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(30000)});
 assert.equal(res.status,200,url);
 assert.doesNotMatch(res.headers.get("x-robots-tag")||"",/noindex/i);
 return res.text();
}
const map=await get(host+"/sitemap.xml");
const todo=[...cityPages,...regionalPages].flatMap(p=>[p.path,p.path+"?lang=fr"]);
let count=0;
await Promise.all(Array.from({length:3},async()=>{
 while(todo.length){
 const path=todo.shift(),url=host+path;
 assert.ok(map.includes(host+path.split("?")[0]+"<"),path);
 const html=await get(url);
 assert.ok(html.includes('rel="canonical" href="'+url+'"'),path);
 for(const locale of ["fr-ca","en-ca"])assert.ok(html.toLowerCase().includes('hreflang="'+locale+'"'),path);
 assert.ok(html.includes("BreadcrumbList")&&html.includes("areaServed"),path);
 assert.doesNotMatch(html,/<meta name="robots" content="[^"]*noindex/i);
 count++;
 }
}));
console.log(count,"live regional pages passed");
