import test from "node:test";
import assert from "node:assert/strict";
import {
  advance,
  angleAt,
  destination,
  hitsLeaf,
  poseAt,
  DETAIL,
  OPEN,
} from "../client/src/components/apex/motion.ts";

test("entry, moving pull and threshold share a collision-free path", () => {
  for (const phone of [false, true]) {
    let previous = 0;
    for (let i = 0; i <= 960; i++) {
      const t = i / 960;
      const p = poseAt(t, phone);
      assert.ok(Object.values(p).every(Number.isFinite));
      assert.ok(p.angle >= previous - 1e-9);
      if (t <= DETAIL) assert.equal(p.angle, 0.035);
      if (p.eyeZ <= 0.4) {
        assert.ok(p.angle > 1.38);
        assert.ok(p.eyeX > -0.45 && p.eyeX < 0.62);
      }
      previous = p.angle;
    }
    assert.ok(poseAt(1, phone).eyeZ < 0);
    assert.equal(angleAt(1), angleAt(OPEN));
  }
});

test("reversal preserves momentum and settles from different frame rates", () => {
  for (const hz of [24, 30, 60, 120]) {
    const m = { t: 0, velocity: 0 };
    for (let i = 0; i < hz; i++) advance(m, 1, 1 / hz);
    const before = { ...m };
    advance(m, 0, 1 / hz);
    assert.ok(m.t >= before.t && m.t - before.t < 0.02);
    for (let i = 0; i < 5 * hz; i++) advance(m, 0, 1 / hz);
    assert.deepEqual(m, { t: 0, velocity: 0 });
  }
});

test("a cold tap selects the walnut leaf and manual inspection overrides scroll", () => {
  assert.ok(hitsLeaf(-0.17, 0.05, 390 / 371, 0, true));
  assert.equal(hitsLeaf(0.98, -0.93, 390 / 371, 0, true), false);
  const state = {
    open: false,
    view: "entry",
    orbit: 0,
    tilt: 0,
    scroll: 0,
    scrub: null,
  };
  assert.equal(destination({ ...state, view: "hardware" }), DETAIL);
  assert.equal(destination({ ...state, open: true }), OPEN);
  assert.equal(
    destination({ ...state, view: "interior", scrub: 0.42, scroll: 1 }),
    0.42
  );
});
