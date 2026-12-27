import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import express from "express";
process.env.NODE_ENV = "test";
const dir = mkdtempSync(join(tmpdir(), "opportunity-"));
const file = join(dir, "test.db");
process.env.DATABASE_URL =
  "file:" + relative(resolve("prisma"), file).replaceAll("\\", "/");
const db = new DatabaseSync(file);
for (const m of readdirSync("prisma/migrations", { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort())
  db.exec(readFileSync("prisma/migrations/" + m + "/migration.sql", "utf8"));
db.close();
const { prisma } = await import("../server/prisma.ts");
const { businessDay, runDaily, dailyState } = await import(
  "../server/opportunity-worker.ts"
);
const { readBulletin, weeklyFiles } = await import(
  "../server/quebec-tenders.ts"
);
const { nationalSearch, searches, candidate } = await import(
  "../server/national-search.ts"
);
const { allowsPage, publicDirectory } = await import("../server/market.ts");
const { approvedPartner } = await import("../server/opportunities.ts");
const { registerOutreach } = await import("../server/outreach.ts");
const { invitation, partnerRows } = await import(
  "../server/partner-enquiries.ts"
);
after(async () => {
  await prisma.$disconnect();
  rmSync(dir, { force: true, recursive: true });
});
test("daily boundary is six in Montréal in both seasons", () => {
  for (const [date, hour] of [
    ["2026-01-07", 11],
    ["2026-07-07", 10],
  ]) {
    const at = Date.parse(date + "T" + hour + ":00:00Z");
    assert.equal(businessDay(at), date);
    assert.notEqual(businessDay(at - 1), date);
  }
});
test("robots exclusions and only page-specific, explicit business roles", () => {
  const url = "https://takeonpropertyservices.ca/vendors/";
  assert.equal(
    allowsPage("User-agent: *\nDisallow: /vend", "/vendors/"),
    false
  );
  assert.equal(
    allowsPage(
      "User-agent: *\nDisallow: /admin\nUser-agent: Other\nDisallow: /",
      "/vendors/"
    ),
    true
  );
  const robots =
    "User-agent: *\nDisallow: *?lightbox=\nDisallow: /*?*q=*\nDisallow: /private/*/file$";
  assert.equal(allowsPage(robots, "/vendors-needed"), true);
  for (const blocked of [
    "/p?lightbox=abc",
    "/p?abc=1&q=2",
    "/private/one/file",
  ])
    assert.equal(allowsPage(robots, blocked), false);
  assert.equal(allowsPage(robots, "/private/one/file-extra"), true);
  const ridgely = "https://ridgely.ca/providers";
  const inbox = "providers@ridgely.ca";
  assert.equal(
    invitation(
      ridgely,
      "Questions first? Email <a href='mailto:" + inbox + "'>" + inbox + "</a>."
    ),
    inbox
  );
  for (const text of [
    "Contact us " + inbox,
    "Questions first? Email admin@ridgely.ca",
    "No solicitations. Questions first? Email " + inbox,
    "Questions first? Email " + inbox + ".example.ca",
  ])
    assert.equal(invitation(ridgely, text), undefined);
  assert.equal(
    invitation(
      "https://www.nlhc.nl.ca/source-list-applications/",
      "Complete a source list application. Applications must be emailed to sourcelist@nlhc.nl.ca"
    ),
    "sourcelist@nlhc.nl.ca"
  );
  const address = "info@takeonpropertyservices.ca";
  assert.equal(invitation(url, "Questions? Email " + address), address);
  for (const body of [
    "Footer " + address,
    "Questions? Email other@example.ca",
    "Applications closed. Questions? Email " + address,
    "<script>Questions? Email " + address + "</script>",
    "Questions? Email " + address + ".invalid",
  ])
    assert.equal(invitation(url, body), undefined);
  assert.equal(
    invitation("https://example.ca", "Questions? Email " + address),
    undefined
  );
  assert.equal(
    new Set(
      publicDirectory()
        .filter(r => r.province !== "CA")
        .map(r => r.province)
    ).size,
    13
  );
});
test("approved invitations require a current evidence record and matching role", () => {
  const now = Date.parse("2026-06-05");
  const row = {
    source: "https://example.ca/partners",
    businessEmail: "vendors@example.ca",
    type: "Condo",
    invitation: {
      verifiedOn: "2026-06-02",
      expiresOn: "2026-06-10",
      purpose: "VENDOR_ENQUIRIES",
      evidence: "Vendor questions by email",
    },
  };
  assert.equal(approvedPartner(row, now).kind, "condo");
  for (const changed of [
    { businessEmail: "person@example.ca" },
    { source: "https://other.ca/partners" },
    { invitation: null },
    { source: "https://example.ca/" },
  ])
    assert.equal(approvedPartner({ ...row, ...changed }, now), undefined);
  assert.equal(approvedPartner(row, Date.parse("2026-06-12")), undefined);
});
test("web coverage is bilingual in every region, quota safe and never treats snippets as contacts", async () => {
  const jobs = searches();
  assert.equal(jobs.length, 78);
  assert.equal(
    new Set(jobs.map(j => j.province + "-" + j.lang + "-" + j.kind)).size,
    78
  );
  assert.equal((await nationalSearch(undefined)).enabled, false);
  let calls = 0;
  const result = await nationalSearch(
    "fake",
    async u => {
      assert.equal(u.hostname, "api.search.brave.com");
      if (++calls === 3) return new Response(null, { status: 429 });
      return Response.json({
        query: {},
        web: {
          results: [
            {
              description: "do not store",
              url: "https://board.ca/requests/1245#tracking",
            },
          ],
        },
      });
    },
    async () => {}
  );
  assert.equal(calls, 3);
  assert.deepEqual(result.items, [
    { province: "AB", kind: "home", url: "https://board.ca/requests/1245" },
  ]);
  for (const raw of [
    "https://social.ca/profile/1234",
    "https://board.ca/requests/1234?name=test",
    "https://linkedin.com/jobs/1234",
    "https://board.ca/jobs/first-last",
    "javascript:bad",
    "https://x@board.ca/jobs/1234",
  ])
    assert.equal(candidate(raw, "home"), undefined);
});
test("weekly tender records use the original posting, latest status and exact close time", () => {
  const time = Date.parse("2026-12-26T12:00:00Z");
  const ocid = "ocds-ec9k95-20111111";
  const doc = {
    url: "https://seao.gouv.qc.ca/avis-resultat-recherche/consulter?ItemId=5402a431-b4e2-416d-8835-da3b364b8d2e",
  };
  const tender = {
    status: "active",
    procurementMethod: "open",
    title: "Réparation des portes",
    tenderPeriod: { startDate: "2026-12-21", endDate: "2026-12-26T12:01:00Z" },
    documents: [doc],
  };
  const item = { ocid, date: "2026-12-21", tender };
  const m = new Map();
  readBulletin({ releases: [item] }, m, time);
  assert.equal(m.get(ocid).notice.fit, "Doors");
  readBulletin(
    {
      releases: [
        {
          ...item,
          date: "2026-12-25",
          tender: { ...tender, status: "cancelled" },
        },
        item,
      ],
    },
    m,
    time
  );
  assert.equal(m.get(ocid).notice, undefined);
  for (const changed of [
    { documents: [{ url: "https://example.ca/" }] },
    { tenderPeriod: { ...tender.tenderPeriod, startDate: "2026-11-01" } },
    { mainProcurementCategory: "goods" },
  ]) {
    const latest = new Map();
    readBulletin(
      { releases: [{ ...item, tender: { ...tender, ...changed } }] },
      latest,
      time
    );
    assert.equal(latest.get(ocid).notice, undefined);
  }
  assert.throws(() =>
    weeklyFiles(
      {
        result: {
          resources: [
            { url: "https://example.ca/hebdo_20261214_20261220.json" },
          ],
        },
      },
      time
    )
  );
});
test("restart-safe worker, protected drafts, double claims, manager handoff and suppression", async () => {
  const p = {
    name: "Example housing",
    kind: "property",
    url: "https://example.ca/vendors",
    province: "QC",
    city: "Montréal",
    state: "matched",
    checked: Date.now(),
    email: "vendors@example.ca",
  };
  const docs = {
    ...p,
    email: "documents@example.ca",
    city: "Calgary",
    province: "AB",
    url: "https://www.rentalcarepros.com/vendors.html",
  };
  const listing = {
    url: "https://example.ca/requests/314",
    kind: "business",
    province: "ON",
  };
  const day = businessDay(Date.now());
  const { createHash } = await import("node:crypto");
  const key = "lead-" + createHash("sha256").update(listing.url).digest("hex");
  await prisma.auditEvent.create({
    data: {
      id: "opportunity-worker-current",
      actorType: "system",
      actorId: "worker",
      entityType: "OpportunityRun",
      entityId: day,
      action: "SNAPSHOT",
      metadata: JSON.stringify({
        day,
        search: { items: [listing] },
        recent: { [key]: Date.now() },
      }),
    },
  });
  let runs = 0;
  const build = async day => {
    runs++;
    return {
      day,
      checked: Date.now(),
      directory: [p, docs],
      directoryStatus: "ok",
      search: { completed: 1, enabled: true, items: [listing, listing] },
    };
  };
  const now = Date.now();
  await runDaily(now, build);
  await runDaily(now + 1, build);
  assert.equal(runs, 1);
  assert.equal((await dailyState()).daily.current, true);
  assert.deepEqual((await dailyState()).daily.search.items, [listing]);
  const [first, duplicate] = await partnerRows([p, p], "one");
  assert(!duplicate.partner);
  assert.equal(first.partner.fr, true);
  assert(!first.email);
  const { id, revision } = first.partner;
  const app = express();
  app.use(express.json());
  registerOutreach(app, (req, res, next) => {
    if (!req.headers.authorization) return res.sendStatus(401);
    req.session = { adminId: req.headers.authorization };
    next();
  });
  const s = app.listen(0, "127.0.0.1");
  await new Promise(r => s.once("listening", r));
  try {
    const path =
      "http://127.0.0.1:" + s.address().port + "/api/admin/outreach/partner";
    const post = async (actor, action, extra = {}) =>
      (
        await fetch(path, {
          method: "POST",
          headers: { authorization: actor, "Content-Type": "application/json" },
          body: JSON.stringify({ id, revision, action, ...extra }),
        })
      ).status;
    assert.equal(await post("", "reserve"), 401);
    assert.equal(
      await post("one", "reserve", { email: "other@example.ca" }),
      400
    );
    assert.equal(
      await post("one", "reserve", { revision: "0".repeat(64) }),
      409
    );
    const [application] = await partnerRows([docs], "one");
    assert.match(application.partner.requirement[0], /Attach WCB/);
    const doc = {
      id: application.partner.id,
      revision: application.partner.revision,
    };
    assert.equal(await post("one", "reserve", { documentsReady: true }), 400);
    assert.equal(await post("one", "reserve", doc), 409);
    assert.equal(
      await post("one", "reserve", { ...doc, documentsReady: true }),
      200
    );
    assert.equal(
      await post("two", "reserve", { ...doc, documentsReady: true }),
      409
    );
    assert.equal(await post("one", "release", doc), 200);
    assert.equal(await post("one", "reserve"), 200);
    assert.equal(await post("two", "reserve"), 409);
    assert.equal(await post("two", "release"), 409);
    const [changed] = await partnerRows(
      [{ ...p, city: "Ottawa", province: "ON" }],
      "one"
    );
    assert.equal(changed.partner.changed, true);
    assert.equal(
      await post("one", "sent", { revision: changed.partner.revision }),
      409
    );
    assert.equal(await post("one", "release"), 200);
    assert.equal(await post("two", "reserve"), 200);
    assert.equal(await post("two", "sent"), 200);
    assert.equal(await post("one", "reserve"), 409);
    const [history] = await partnerRows([p], "one");
    assert.equal(history.partner.status, "SENT");
    assert.equal(history.partner.email, p.email);
    await prisma.auditEvent.create({
      data: {
        id: "stop-" + id,
        entityType: "PartnerEnquiry",
        entityId: id,
        action: "STOP",
        actorType: "admin",
        actorId: "one",
      },
    });
    const [hidden] = await partnerRows([p], "one");
    assert.ok(!hidden.partner && !hidden.email);
    assert.equal(
      await prisma.auditEvent.count({
        where: { entityType: { in: ["LeadReply", "Outreach"] } },
      }),
      0
    );
  } finally {
    s.close();
  }
});

test("a busy area cannot hide unique results from other regions", async () => {
  let calls = 0;
  const result = await nationalSearch(
    "synthetic",
    async () => {
      const i = calls++;
      return Response.json({
        web: {
          results: Array.from({ length: 3 }, (_, n) => ({
            url: "https://board.ca/requests/" + (2000 + i * 10 + n),
          })),
        },
      });
    },
    async () => {}
  );
  assert.equal(result.completed, 78);
  assert.equal(
    new Set(result.items.slice(0, 39).map(i => i.province)).size,
    13
  );
});
test("mail links exclude personal data in headers and expired invitations", async () => {
  const lead = {
    email: "vendors@example.ca",
    checked: Date.now(),
    name: "Demo",
    city: "City",
    state: "matched",
    province: "BC",
    url: "https://example.ca/partners",
  };
  for (const invalid of [
    { city: "Bad\r\nCc: test" },
    { name: "Fake%0D%0A" },
    { checked: 0 },
    { expiresOn: "2001-01-01" },
  ]) {
    const [row] = await partnerRows([{ ...lead, ...invalid }], "one");
    assert.ok(!row.partner && !row.email);
  }
});
