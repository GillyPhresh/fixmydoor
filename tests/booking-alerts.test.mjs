import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import { validEndpoint } from "../server/booking-alerts.ts";
test("only supported browser push destinations are accepted", () => {
  for (const host of [
    "web.push.apple.com",
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
    "abc.notify.windows.com",
  ])
    assert.ok(validEndpoint("https://" + host + "/send/abcdef"));
  for (const bad of [
    "https://localhost/api/send",
    "https://fcm.googleapis.com.example.com/send/key",
    "http://web.push.apple.com/send/token",
    "https://foo@web.push.apple.com/send/test",
    "https://fcm.googleapis.com:444/send/aaa",
  ])
    assert.ok(!validEndpoint(bad));
});
test("push clicks open the exact management request without displaying customer details", async () => {
  const listeners = {};
  let notification, url, ack;
  const self = {
    location: { origin: "https://www.fixmydoor.ca" },
    addEventListener: (key, fn) => (listeners[key] = fn),
    clients: {
      matchAll: async () => [{url:"https://www.fixmydoor.ca/admin/notify",postMessage:m=>ack=m.type}],
      openWindow: async u => {
        url = u;
      },
    },
    registration: {
      showNotification: async (title, payload) => {
        notification = payload;
      },
    },
  };
  vm.runInNewContext(fs.readFileSync("client/public/sw.js", "utf8"), {
    self,
    URL,
    encodeURIComponent,
  });
  let task;
  const waitUntil = p => {
    task = p;
  };
  for (const booking of ["abc-123", "https://example.com", null]) {
    listeners.push({
      waitUntil,
      data: {
        json: () => ({ booking, name: "Private", phone: "private telephone" }),
      },
    });
    await task;
    if(booking===null)assert.equal(ack,"FMD_TEST_RECEIVED");
    assert.ok(!JSON.stringify(notification).includes("Private"));
    listeners.notificationclick({
      waitUntil,
      notification: { ...notification, close() {} },
    });
    await task;
    assert.equal(
      url,
      "https://www.fixmydoor.ca/admin" +
        (booking === "abc-123" ? "?tab=jobs&booking=abc-123" : "")
    );
  }
});
import { instant, zones, local } from "../shared/appointment.ts";
test("Canadian appointment times include half-hours and reject daylight-saving gaps and repeats", () => {
  for (const z of zones)
    assert.equal(local(instant("2027-01-08T14:00", z), z), "2027-01-08T14:00");
  assert.equal(
    instant("2027-01-08T14:00", "America/St_Johns").toISOString(),
    "2027-01-08T17:30:00.000Z"
  );
  for (const t of ["2027-03-14T02:30", "2027-11-07T01:30"])
    assert.ok(Number.isNaN(instant(t, "America/Toronto").getTime()));
});
import {defaultStaff,ownerSlot,assignOpen} from "../server/montreal.ts";

test("Montréal owner routing preserves staff, suspensions, restricted scopes and two-hour reservations",async()=>{
  const b={city:" MONTRÉAL ",serviceProvince:"QC",serviceFsa:"H2X",repairType:"door-repair"};
  assert.equal(defaultStaff(b),"Richard");
  assert.equal(defaultStaff({city:"Montreal"}),"Richard");
  for(const other of [{city:"Montreal West"},{city:"Laval"},{country:"US"},{serviceProvince:"ON"}])assert.equal(defaultStaff({...b,...other}),undefined);
  const slot=new Date("2030-05-11T13:00:00Z");
  const db={regionalCoverage:{count:async()=>0},booking:{findMany:async()=>[]}};
  assert.equal(await ownerSlot(db,b,slot),true);
  for(const extra of [{repairType:"lock-rekeying"},{message:"replace the lock"},{serviceFsa:"G1A"}])assert.equal(await ownerSlot(db,{...b,...extra},slot),false);
  const nearby={...b,city:"Saint-Constant",serviceFsa:"J5A"};
  assert.equal(defaultStaff(nearby),undefined);
  assert.equal(await ownerSlot(db,nearby,slot),true);
  for (const extra of [{city:"Laval"},{serviceFsa:"H9H"},{country:"US"},{message:"replace the lock"}])
    assert.equal(await ownerSlot(db,{...nearby,...extra},slot),false);
  db.regionalCoverage.count=async({where})=>Number(where.city.in.includes("SAINT-CONSTANT"));
  assert.equal(await ownerSlot(db,nearby,slot),false);
  db.regionalCoverage.count=async()=>1;
  assert.equal(await ownerSlot(db,b,slot),false);
  db.regionalCoverage.count=async()=>0;
  db.booking.findMany=async()=>[{id:"other",appointmentTime:"2030-05-11T14:59:00Z"}];
  assert.equal(await ownerSlot(db,b,slot),false);
  let recorded=false;
  db.auditEvent={findUnique:async()=>recorded,create:async()=>{recorded=true}};
  db.booking.findMany=async()=>[{...b,id:"one"},{city:"Laval",id:"two"}];
  db.booking.updateMany=async({where,data})=>{
    assert.deepEqual(where.id.in,["one"]);
    assert.ok(where.OR.every(v=>!v.staffAssigned||v.staffAssigned==="Not assigned"));
    assert.ok(!where.status.in.includes("COMPLETED"));
    assert.equal(data.staffAssigned,"Richard");
    assert.equal(recorded,false);
    return {count:1};
  };
  await assignOpen(db);await assignOpen(db);
  assert.equal(recorded,true);
});

test("booking push receipt is sent only after posting and carries no booking details",async()=>{
  const calls=[],listeners={};
  const self={addEventListener:(k,f)=>listeners[k]=f,registration:{showNotification:async()=>calls.push("posted")}};
  vm.runInNewContext(fs.readFileSync("client/public/sw.js","utf8"),{self,fetch:async(url,o)=>calls.push([url,o.credentials,JSON.parse(o.body)])});
  const notice="a".repeat(64),proof="b".repeat(64);
  let task;
  listeners.push({data:{json:()=>({booking:"private",notice,proof})},waitUntil:p=>task=p});
  await task;
  assert.deepEqual(calls,["posted",["/api/push/received","omit",{notice,proof}]]);
});

test("client push routes to the client portal and never includes customer data",async()=>{
  const listeners={};let task,notification,opened;
  const self={location:{origin:"https://www.fixmydoor.ca"},clients:{matchAll:async()=>[],openWindow:async url=>opened=url},addEventListener:(k,f)=>listeners[k]=f,registration:{showNotification:async(_,options)=>notification=options}};
  vm.runInNewContext(fs.readFileSync("client/public/sw.js","utf8"),{self,URL});
  const waitUntil=p=>task=p;
  listeners.push({data:{json:()=>({client:true,status:"CONFIRMED",name:"Private"})},waitUntil});
  await task;
  assert.match(notification.body,/appointment is confirmed/);
  assert.ok(!JSON.stringify(notification).includes("Private"));
  listeners.notificationclick({notification:{...notification,close(){}},waitUntil});
  await task;
  assert.equal(opened,"https://www.fixmydoor.ca/portal#portal-bookings");
  listeners.notificationclick({notification:{data:{client:true,guest:"d".repeat(64)},close(){}},waitUntil});
  await task;
  assert.equal(opened,"https://www.fixmydoor.ca/api/client-push/open/"+"d".repeat(64));
});
test("preferred calendar day never shifts with browser zone",async()=>{
 const {preferred}=await import("../client/src/components/bookingDates.ts");
 assert.match(preferred("2027-01-05"),/Jan.*5.*2027/);
 assert.match(preferred("2026-12-22 09:00"),/22.*09:00/);
});

import {visitWarnings} from "../shared/visit-followups.ts";
test("visit warnings use the service date and exact preparation window",()=>{
 const now=new Date("2030-07-02T05:30Z");
 const row={status:"CONFIRMED",staff:"Richard",zone:"America/Vancouver",wall:"2030-07-02T22:30",start:+now+86400000,checks:{},followups:{parts:{due:"2030-07-01"}}};
 assert.deepEqual(visitWarnings(row,now),["due","prep"]);
 assert.deepEqual(visitWarnings({...row,start:row.start+1},now),["due"]);
 assert.deepEqual(visitWarnings({...row,start:+now-1},now),["due","past"]);
 assert.deepEqual(visitWarnings({...row,start:null,staff:null},now),["due","staff","time"]);
 assert.deepEqual(visitWarnings({...row,status:"COMPLETED",zone:"America/Toronto"},now),["late"]);
});

test("weekly, morning and preparation pushes use separate wording and role-specific links",async()=>{
 const listeners={};let task,notification,opened;
 const self={location:{origin:"https://www.fixmydoor.ca"},clients:{matchAll:async()=>[],openWindow:async url=>opened=url},addEventListener:(k,f)=>listeners[k]=f,registration:{showNotification:async(_,options)=>notification=options}};
 vm.runInNewContext(fs.readFileSync("client/public/sw.js","utf8"),{self,URL});
 const waitUntil=p=>task=p;
 for(const [role,period,body,url] of [
 ["owner","week",/this week/,"/admin?tab=visits&schedule=week"],
 ["owner","day",/today/,"/admin?tab=visits"],
 ["owner","prepare",/Start preparing/,"/admin?tab=jobs&booking=abc"],
 ["tech","prepare",/tools/,"/portal#visit-abc"],
 ["tech","week",/this week/,"/portal#portal-work"],
 ["customer","prepare",/your visit/,"/portal#portal-bookings"],
 ["guest","day",/today/,"/api/client-push/open/"+"a".repeat(64)]]){
 listeners.push({data:{json:()=>({period,role,booking:period==="prepare"?"abc":undefined,guest:role==="guest"?"a".repeat(64):undefined,time:"7 AM",count:2})},waitUntil});
 await task;assert.match(notification.body,body);
 listeners.notificationclick({notification:{...notification,close(){}},waitUntil});await task;
 assert.equal(opened,self.location.origin+url);
 }
});

test("reminder review uses local Mondays, DST and a bounded receipt window",async()=>{
 const {timings,deliveryState}=await import("../server/reminder-review.ts")
 const slots=timings(Date.parse("2027-03-14T10:00Z"),"America/Toronto",new Date("2027-03-08T08:00Z"))
 assert.deepEqual(slots,[["Weekly","2027-03-08T05:00"],["Daily","2027-03-14T05:00"],["Preparation","2027-03-14T04:00"]])
 assert.equal(deliveryState("accepted",899999),"Provider accepted")
 assert.equal(deliveryState("accepted",900000),"No device receipt")
 assert.equal(deliveryState("scheduled",900000),"Window closed")
 assert.equal(deliveryState("failed",0),"Send failed")
 assert.equal(deliveryState("received",900001),"Device receipt")
})

test("Management deliveries are isolated per executive device",async()=>{
  const {executiveTargets}=await import("../server/booking-alerts.ts");
  const targets=executiveTargets(["CEO","CTO"].map(role=>({endpoint:"https://example.invalid/"+role,stamp:"synthetic"})),{finance:"paid",invoice:"abc"});
  assert.equal(targets.length,2);
  assert.notEqual(targets[0].id,targets[1].id);
  assert.notEqual(targets[0].status,targets[1].status);
  for(const t of targets){
    assert.ok(!t.status.includes("https:"));
    assert.equal(JSON.parse(t.status.slice(74)).invoice,"abc");
  }
});

test("Notification taps reach specific staff and portal records, with receipts after display",async()=>{
  const listeners={},events=[],opened=[];
  let notification,pending;
  const self={navigator:{language:"fr-CA"},location:{origin:"https://example.invalid"},clients:{matchAll:async()=>[],openWindow:async u=>opened.push(u)},addEventListener:(k,f)=>listeners[k]=f,registration:{showNotification:async(_,n)=>{notification=n;events.push("shown")}}};
  vm.runInNewContext(fs.readFileSync("client/public/sw.js","utf8"),{self,URL,fetch:async u=>events.push(u)});
  const waitUntil=p=>pending=p;
  for(const [payload,path] of [
    [{finance:"paid",invoice:"inv1"},"/admin/commercial#invoice/inv1"],
    [{update:{title:"test",fr:"Test",url:"/admin/commercial#delivery/q1"}},"/admin/commercial#delivery/q1"],
    [{client:true,status:"CONFIRMED",record:"b1",kind:"REMOTE_CONFIRMATION"},"/portal#booking-b1"],
    [{portal:"quote",record:"q1"},"/portal#quote-q1"],
    [{portal:"receipt",record:"inv1"},"/portal#invoice-inv1"],
    [{portal:"message"},"/portal?inbox=1"],
    [{portal:"offer",record:"job1"},"/portal#visit-job1"],
    [{portal:"ON_SITE",record:"job1"},"/portal#visit-job1"],
    [{portal:"invoice",record:"../../bad"},"/portal#portal-invoices"],
    [{update:{url:"/admin/../logout",fr:"Test"}},"/admin"]
  ]){
    listeners.push({data:{json:()=>({...payload,notice:"a".repeat(64),proof:"b".repeat(64)})},waitUntil});
    await pending;
    assert.deepEqual(events.splice(0),["shown","/api/push/received"]);
    listeners.notificationclick({notification:{...notification,close(){}},waitUntil});
    await pending;
    assert.equal(opened.at(-1),self.location.origin+path);
  }
});
