import test from "node:test";
import assert from "node:assert/strict";
import { upcoming, regionalLanguage } from "../shared/upcoming.ts";
test("upcoming excludes elapsed, malformed, closed and stale appointments", () => {
  const now = Date.parse("2026-12-22T14:00:00Z");
  const r = { status: "CONFIRMED", reminderAt: "2026-12-22T09:01:00-05:00" };
  assert.ok(upcoming(r, now));
  for (const patch of [
    { reminderAt: "bad" },
    { reminderAt: null },
    { reminderAt: "2026-12-22T09:00:00-05:00" },
    { reminderAt: "2026-12-22T08:59:59-05:00", appointmentTime: "2026-12-23T15:00:00Z" },
    { status: "COMPLETED" },
    { status: "CANCELLED" },
    { appointmentTime: "2026-07-01T14:00Z" },
  ])
    assert.equal(upcoming({ ...r, ...patch }, now), false);
  assert.equal(upcoming(r, now + 60000), false);
});
test("Montréal defaults to French, explicit choices win", () => {
  for (const name of [" Montréal ", "MONTREAL", "Montreal"])
    assert.equal(regionalLanguage(name, "QC"), "fr");
  assert.equal(regionalLanguage("Montréal", "QC", "en"), "en");
  assert.equal(regionalLanguage("Toronto", "ON", "fr"), "fr");
  for (const city of ["Laval", "Quebec", "Montréal-Est", ""])
    assert.equal(regionalLanguage(city, "QC"), "en");
  assert.equal(regionalLanguage("Montreal", "ON"), "en");
  for (const province of ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "SK", "YT"])
    assert.equal(regionalLanguage("", province), "en");
});
