import { test } from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

test("Management push opens the correct admin view and ignores foreign destinations",async()=>{
 const handlers={},shown=[],opened=[];
 const self={navigator:{language:"fr-CA"},location:{origin:"https://example.invalid"},
 addEventListener:(name,fn)=>{handlers[name]=fn},
 registration:{showNotification:async(_,options)=>shown.push(options)},
 clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
 runInNewContext(readFileSync("client/public/sw.js","utf8"),{self,URL});
 async function dispatch(name,event){
 let pending;
 handlers[name]({...event,waitUntil:p=>{pending=p}});
 await pending;
 }
 for(const url of ["/admin/opportunities?view=drafts","https://other.invalid/", "/admin?tab=recovery"]){
 await dispatch("push",{data:{json:()=>({update:{title:"New leads",fr:"Nouvelles pistes",url}})}});
 const current=shown.at(-1);
 assert.equal(current.body,"Nouvelles pistes");
 await dispatch("notificationclick",{notification:{data:current.data,close(){}}});
 assert.equal(opened.at(-1),self.location.origin+(url.startsWith("/")?url:"/admin"));
 }
});