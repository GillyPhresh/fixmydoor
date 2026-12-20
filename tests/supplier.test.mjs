import { test } from "node:test";
import assert from "node:assert/strict";
import { permittedTax, quarterStarts, thresholds } from "../server/supplier.ts";
test("Canadian supplier tax guard permits zero and separate provincial amounts", () => {
  for (const s of [
    "GST",
    "TPS",
    "HST",
    "TVH",
    "QST",
    "TVQ",
    "tax",
    "PST + GST",
    "",
  ])
    assert.equal(permittedTax(1, s), false);
  for (const s of ["PST", "RST", "TVP", "TVD"])
    assert.equal(permittedTax(1, s), true);
  assert.equal(permittedTax(0, ""), true);
});
test("Toronto report changes at local quarter boundaries", () => {
  const starts = s => quarterStarts(new Date(s))[4].toISOString();
  assert.equal(starts("2026-04-01T03:59:59Z"), "2026-01-01T05:00:00.000Z");
  assert.equal(starts("2026-04-01T04:00:00Z"), "2026-04-01T04:00:00.000Z");
  assert.equal(starts("2027-01-01T04:59:59Z"), "2026-10-01T04:00:00.000Z");
});
test("supplier reminders retain previous four quarters and separate exceeding from reaching", () => {
  for (const n of [2000000, 2500000, 2800000, 3000000])
    assert.equal(thresholds([0, 0, 0, 0, n]).level, n);
  assert.equal(thresholds([3000000, 0, 0, 0, 1]).exceeded, false);
  assert.equal(thresholds([1000000, 1000000, 1000001, 0, 0]).exceeded, true);
  assert.equal(thresholds([0, 0, 0, 0, 3000001]).exceeded, true);
});
