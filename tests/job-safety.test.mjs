import assert from "node:assert/strict";
import test from "node:test";
import { siteDistanceMeters, verifyJobSiteLocation } from "../server/job-safety.ts";

test("site distance and completion location checks enforce pin, precision and radius", () => {
  const pin = { latitude: 45.5019, longitude: -73.5674 };
  assert.equal(siteDistanceMeters(pin, pin), 0);
  assert.equal(verifyJobSiteLocation({ siteLatitude: null, siteLongitude: null, ...pin, accuracyMeters: 5 }).reason, "SITE_PIN_REQUIRED");
  assert.equal(verifyJobSiteLocation({ siteLatitude: pin.latitude, siteLongitude: pin.longitude, latitude: pin.latitude, longitude: pin.longitude, accuracyMeters: 30 }).ok, true);
  assert.equal(verifyJobSiteLocation({ siteLatitude: pin.latitude, siteLongitude: pin.longitude, latitude: pin.latitude, longitude: pin.longitude, accuracyMeters: 30.1 }).reason, "LOCATION_ACCURACY_TOO_LOW");
  const outside = verifyJobSiteLocation({ siteLatitude: pin.latitude, siteLongitude: pin.longitude, latitude: 45.5035, longitude: pin.longitude, accuracyMeters: 10 });
  assert.equal(outside.reason, "OUTSIDE_JOB_SITE");
  assert.ok(outside.distanceMeters > 50);
});

test("nonfinite or invalid phone coordinates never pass",()=>{for(const latitude of [NaN,Infinity,95]) assert.equal(verifyJobSiteLocation({siteLatitude:45,siteLongitude:-73,latitude,longitude:-73,accuracyMeters:5}).ok,false)});
