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
