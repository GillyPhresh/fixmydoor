import assert from "node:assert/strict";
import test from "node:test";
import { provinces, validFsa, bookingCategory } from "../shared/regions.ts";
import { regionalTechnicians, regionInput } from "../server/regions.ts";

test("all 13 jurisdictions accept their own postal prefixes", () => {
  const fsas = {
    AB: "T2P",
    BC: "V6B",
    MB: "R3C",
    NB: "E3B",
    NL: "A1C",
    NS: "B3J",
    NT: "X1A",
    NU: "X0A",
    ON: "M5V",
    PE: "C1A",
    QC: "H2X",
    SK: "S7K",
    YT: "Y1A",
  };
  for (const province of provinces)
    assert.ok(validFsa(province, fsas[province]), province);
  for (const [province, fsa] of [
    ["NT", "X0A"],
    ["NU", "X1A"],
    ["QC", "M5V"],
    ["ON", "MOW"],
  ])
    assert.equal(validFsa(province, fsa), false);
  assert.equal(
    regionInput.safeParse({
      province: "ON",
      city: "",
      fsa: "M5V",
      category: "ASSEMBLY",
    }).success,
    false
  );
  assert.equal(bookingCategory("lock-rekeying"), "");
});

test("a city needs activation and a current matching technician; a suspension overrides an activation", async () => {
  let rules = [],
    grants = [];
  const db = {
    regionalCoverage: {
      findMany: async ({ where }) =>
        rules.filter(
          r =>
            r.province === where.province &&
            where.city.in.includes(r.city) &&
            r.category === where.category
        ),
    },
    serviceGrant: {
      findMany: async ({ where }) =>
        grants.filter(
          g =>
            g.province === where.province &&
            g.category === where.category &&
            g.status === where.technician.status &&
            g.available &&
            g.expiresOn >= where.expiresOn.gte
        ),
    },
  };
  const base = {
    category: "MAINTENANCE",
    province: "QC",
    city: "Montréal",
    fsa: "H2X",
  };
  const match = (region = base) =>
    regionalTechnicians(db, region, new Date("2026-12-06T12:00:00Z"));
  rules = [{ ...base, city: "MONTREAL", active: true }];
  assert.deepEqual(await match(), []);
  grants = [
    {
      ...base,
      technicianId: "fixture",
      city: "Montréal",
      expiresOn: "2026-12-07",
      available: true,
      status: "APPROVED",
    },
  ];
  assert.deepEqual(await match(), ["fixture"]);
  for (const [province, city] of [
    ["ON", "Toronto"],
    ["ON", "Ottawa"],
    ["BC", "Vancouver"],
    ["AB", "Calgary"],
    ["AB", "Edmonton"],
    ["MB", "Winnipeg"],
    ["NS", "Halifax"],
  ])
    assert.deepEqual(await match({ ...base, province, city, fsa: "" }), []);
  assert.deepEqual(await match({ ...base, category: "ELECTRICAL" }), []);
  rules.push({ ...base, city: "", fsa: "", active: false });
  assert.deepEqual(await match(), []);
  rules = [
    { ...base, city: "MONTREAL", fsa: "", active: true },
    { ...base, city: "MONTREAL", active: false },
  ];
  assert.deepEqual(await match({ ...base, fsa: "" }), []);
  assert.deepEqual(await match({ ...base, fsa: "H3A" }), ["fixture"]);
  grants[0].status = "SUSPENDED";
  assert.deepEqual(await match({ ...base, fsa: "H3A" }), []);
});
