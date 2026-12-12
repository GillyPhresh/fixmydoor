import assert from "node:assert/strict";
import test from "node:test";
import { provinces, validFsa, bookingCategory, cityKey } from "../shared/regions.ts";
import { regionalTechnicianMatches, regionalTechnicians, regionInput } from "../server/regions.ts";
import { fsaPoint } from "../server/geography.ts";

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
  for (const province of provinces)
    assert.equal(fsaPoint(province, fsas[province])?.province, province);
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
  assert.equal(bookingCategory("lock-rekeying"), "LOCKSMITH");
});

test("approved technicians can be matched in every Canadian jurisdiction", async () => {
  const locations = {
    AB: ["Calgary", "T2P"], BC: ["Vancouver", "V6B"], MB: ["Winnipeg", "R3C"],
    NB: ["Fredericton", "E3B"], NL: ["St. John's", "A1C"], NS: ["Halifax", "B3J"],
    NT: ["Yellowknife", "X1A"], NU: ["Iqaluit", "X0A"], ON: ["Toronto", "M5V"],
    PE: ["Charlottetown", "C1A"], QC: ["Montréal", "H2X"], SK: ["Saskatoon", "S7K"],
    YT: ["Whitehorse", "Y1A"],
  };
  const serviceArea = (province, [city, fsa]) => ({ province, city, fsa });
  const areas = Object.entries(locations).map(([province, location]) => serviceArea(province, location));
  const db = {
    regionalCoverage: { findMany: async ({ where }) => areas
      .filter(area => area.province === where.province && where.city.in.includes(cityKey(area.city)))
      .map(area => ({ ...area, category: where.category, active: true })) },
    serviceGrant: { findMany: async ({ where }) => areas
      .filter(area => area.province === where.province && where.city.in.includes(cityKey(area.city)))
      .map(area => ({ ...area, category: where.category, technicianId: `tech-${Object.keys(locations).indexOf(area.province)}`, expiresOn: "2099-01-01", technician: {
        province: area.province, baseFsa: area.fsa, serviceRadiusKm: 50,
        status: "APPROVED", available: true, portalAccount: { status: "ACTIVE" },
      } })) },
    job: { findMany: async () => [] },
  };
  for (const [index, [province, location]] of Object.entries(locations).entries()) {
    const [city, fsa] = location;
    const result = await regionalTechnicianMatches(db, { province, city, fsa, category: "MAINTENANCE" }, new Date("2026-12-12T12:00:00Z"));
    assert.equal(result.length, 1, province);
    assert.equal(result[0].technicianId, `tech-${index}`, province);
    assert.equal(result[0].distanceKm, 0, province);
  }
});

test("a city needs activation and a current matching technician; a suspension overrides an activation", async () => {
  let rules = [],
    grants = [],
    pendingOffers = [];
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
      findMany: async ({ where }) => grants.filter(g =>
        g.province === where.province &&
        g.category === where.category &&
        where.city.in.includes(g.city) &&
        g.technician.status === where.technician.status &&
        g.technician.available === where.technician.available &&
        g.technician.portalAccount.status === where.technician.portalAccount.is.status &&
        g.expiresOn >= where.expiresOn.gte
      ),
    },
    job: { findMany: async ({ where }) => pendingOffers.filter(job =>
      where.technicianId.in.includes(job.technicianId) &&
      (!where.id?.not || job.id !== where.id.not)
    ) },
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
  const tech = (overrides = {}) => ({
    province: "QC", baseFsa: "H2X", serviceRadiusKm: 25,
    status: "APPROVED", available: true,
    portalAccount: { status: "ACTIVE" },
    ...overrides,
  });
  grants = [
    { ...base, technicianId: "near", city: "", expiresOn: "2026-12-07", technician: tech() },
    { ...base, technicianId: "far", city: "MONTREAL", expiresOn: "2026-12-07", technician: tech({ baseFsa: "H8N", serviceRadiusKm: 50 }) },
    { ...base, technicianId: "expired", city: "MONTREAL", expiresOn: "2026-12-05", technician: tech() },
    { ...base, technicianId: "inactive-portal", city: "MONTREAL", expiresOn: "2026-12-07", technician: tech({ portalAccount: { status: "DISABLED" } }) },
    { ...base, technicianId: "out-of-radius", city: "MONTREAL", expiresOn: "2026-12-07", technician: tech({ baseFsa: "H8N", serviceRadiusKm: 1 }) },
  ];
  assert.deepEqual(await match(), ["near", "far"]);
  assert.deepEqual((await regionalTechnicianMatches(db, base, new Date("2026-12-06T12:00:00Z"))).map(r => r.technicianId), ["near", "far"]);
  pendingOffers = [{ id: "another-job", technicianId: "near" }];
  assert.deepEqual(await match(), ["far"]);
  pendingOffers = [];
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
  assert.deepEqual(await match({ ...base, fsa: "H3A" }), ["near", "far"]);
  grants[0].technician.status = "SUSPENDED";
  assert.deepEqual(await match({ ...base, fsa: "H3A" }), ["far"]);
});
