import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayKey,
  visitCalendar,
  visitClock,
  taskState,
  noticeMatches,
} from "../shared/workday.ts";
test("Canadian calendar dates use the selected zone and handle clock changes", () => {
  const instant = new Date("2026-07-02T06:30:00Z");
  assert.equal(dayKey(instant, "America/Vancouver"), "2026-07-01");
  assert.equal(dayKey(instant, "America/Toronto"), "2026-07-02");
  assert.notEqual(
    visitClock("2026-11-01T05:30:00Z", "America/Toronto"),
    visitClock("2026-11-01T06:30:00Z", "America/Toronto")
  );
  assert.match(visitClock("", "missing"), /unavailable/);
});
test("calendar reminders use UTC, stable identifiers and reject injected fields", () => {
  const text = visitCalendar("b-123", "2026-12-20T12:00:00-05:00");
  assert.match(text, /DTSTART:20261220T170000Z\r\n/);
  assert.ok(text.includes("UID:b-123@fixmydoor.ca"));
  assert.throws(() => visitCalendar("x\r\nSUMMARY:other", "2026-12-20"));
});
test("completed tasks never appear late and message filters combine", () => {
  const today = "2026-12-18";
  assert.equal(
    taskState({ done: true, due: "2026-12-17" }, today),
    "Completed"
  );
  assert.equal(taskState({ done: false, due: today }, today), "Today");
  assert.equal(taskState({ done: false, due: "2026-12-17" }, today), "Overdue");
  assert.ok(
    noticeMatches({ state: "failed", billing: false }, "Attention", "Booking")
  );
  assert.ok(
    !noticeMatches({ state: "queued", billing: false }, "failed", "All")
  );
  assert.ok(
    !noticeMatches({ state: "failed", billing: true }, "Attention", "Booking")
  );
});
