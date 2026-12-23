import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";
import session from "express-session";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

process.env.NODE_ENV = "test";
delete process.env.STAGING_MODE;
delete process.env.PORTAL_PUBLIC_BASE_URL;
const dbDir = mkdtempSync(path.join(os.tmpdir(), "fmd-portal-"));
const dbFile = path.join(dbDir, "portal.sqlite");
const prismaRelative = path.relative(path.resolve("prisma"), dbFile).replaceAll("\\", "/");
process.env.DATABASE_URL = `file:${prismaRelative}`;

const { prisma } = await import("../server/prisma.ts");
const { registerPortal } = await import("../server/portal.ts");
const { registerCommercial } = await import("../server/commercial.ts");
const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
const migrationDb = new DatabaseSync(dbFile);
for (const name of migrations) migrationDb.exec(readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"));
// The deployed application intentionally reconciles legacy SQLite installations
// at startup; these objects predate Prisma's checked-in migration history.
const bookingColumns = new Set(migrationDb.prepare('PRAGMA table_info("Booking")').all().map(column => column.name));
if (!bookingColumns.has("clientId")) migrationDb.exec('ALTER TABLE "Booking" ADD COLUMN "clientId" TEXT');
if (!bookingColumns.has("emailOptOut")) migrationDb.exec('ALTER TABLE "Booking" ADD COLUMN "emailOptOut" BOOLEAN NOT NULL DEFAULT 0');
migrationDb.exec(`CREATE TABLE IF NOT EXISTS "SmsDraft" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "clientId" TEXT,
  "bookingId" TEXT,
  "clientName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" DATETIME
)`);
migrationDb.close();

function businessRecord(id, name, category, email) {
  return prisma.customer.create({ data: { id, name, category, email, phone: "5145550101", preferredContactMethod: "Email", notes: "STAFF PRIVATE NOTES" } });
}
async function addProperty(id, customerId, label) {
  return prisma.property.create({ data: { id, customerId, label, type: "Residential", address: `${id} Example Street`, city: "Montréal", province: "QC", postalCode: "H2X 1Y4", country: "Canada", accessInstructions: "STAFF PRIVATE ACCESS", notes: "STAFF PROPERTY NOTES" } });
}
async function addQuote(id, customerId, bookingId, status, description, propertyId = null) {
  return prisma.quotation.create({ data: { id, customerId, bookingId, propertyId, description, notes: "PRIVATE QUOTATION MARGIN", status, expiresOn: "2099-01-01", taxLabel: "QC tax", taxCents: 100, subtotalCents: 1000, totalCents: 1100, lines: { create: [{ id: `${id}-line`, position: 0, kind: "Labour", description: "Service labour", quantity: 1, unitCents: 1000 }] } } });
}
async function addTechnician(id, name, email, status = "APPROVED") {
  const technician = await prisma.technician.create({ data: { id, name, phone: "5145550200", email, province: "QC", city: "MONTREAL", baseFsa: "H2X", serviceRadiusKm: 50, experience: "Synthetic fixture", notes: "PRIVATE TECH NOTES", available: true, status } });
  if (status === "APPROVED") await prisma.serviceGrant.create({ data: { id: `${id}-grant`, technicianId: id, category: "MAINTENANCE", province: "QC", city: "MONTREAL", evidence: "synthetic verification", expiresOn: "2099-01-01", reviewer: "fixture-staff" } });
  return technician;
}

await prisma.$connect();
const individualA = await businessRecord("customer-a", "Customer A", "Individual", "customer.a@example.invalid");
const individualB = await businessRecord("customer-b", "Customer B", "Individual", "customer.b@example.invalid");
const businessA = await businessRecord("business-a", "Business A", "Business", "office.a@example.invalid");
const businessB = await businessRecord("business-b", "Business B", "Business", "office.b@example.invalid");
const propertyA = await addProperty("property-a", individualA.id, "Customer home");
const propertyB = await addProperty("property-b", individualB.id, "Other home");
const businessPropertyA = await addProperty("property-business-a", businessA.id, "Business site A");
await addProperty("property-business-b", businessB.id, "Business site B");
const bookingA = await prisma.booking.create({ data: { id: "booking-a", name: individualA.name, phone: individualA.phone, email: individualA.email, address: propertyA.address, city: propertyA.city, country: propertyA.country, serviceProvince: "QC", serviceFsa: "H2X", repairType: "Furniture assembly", message: "Please assemble a cabinet", status: "CONFIRMED", customerToken: "legacy-customer-a-token", adminNotes: "PRIVATE ADMIN BOOKING NOTES", customerId: individualA.id, propertyId: propertyA.id } });
await prisma.booking.create({ data: { id: "booking-b", name: individualB.name, phone: individualB.phone, email: individualB.email, address: propertyB.address, city: propertyB.city, country: propertyB.country, serviceProvince: "QC", serviceFsa: "H2X", repairType: "Door repair", message: "Other customer request", status: "CONFIRMED", customerToken: "legacy-customer-b-token", customerId: individualB.id, propertyId: propertyB.id } });
const customerQuote = await addQuote("quote-customer-a", individualA.id, bookingA.id, "SENT", "Customer A service quote");
const businessQuote = await addQuote("quote-business-a", businessA.id, null, "SENT", "Business A agreement quote");
await prisma.invoice.create({ data: { id: "invoice-business-a", number: "INV-PORTAL-A", quoteId: businessQuote.id, customerName: businessA.name, description: "Business A invoice", lines: "[]", subtotalCents: 1000, taxLabel: "QC tax", taxCents: 100, totalCents: 1100, dueOn: "2099-01-01", status: "PARTIALLY_PAID", issuedAt: new Date(), paidCents: 250, createdBy: "synthetic-staff" } });
for (const data of [{ invoiceId: "invoice-business-a", method: "CASH", cents: 200, reference: "SYNTHETIC-CASH", actor: "synthetic-staff" }, { invoiceId: "invoice-business-a", method: "SYNTHETIC", cents: 50, reference: "SANDBOX", actor: "sandbox-adapter" }]) await prisma.invoicePayment.create({ data });
const technicianA = await addTechnician("technician-a", "Technician A", "tech.a@example.invalid");
const technicianB = await addTechnician("technician-b", "Technician B", "tech.b@example.invalid");
const technicianQuoteA = await addQuote("quote-tech-a", individualA.id, bookingA.id, "ACCEPTED", "Technician A assigned work");
const technicianQuoteB = await addQuote("quote-tech-b", individualB.id, "booking-b", "ACCEPTED", "Technician B assigned work");
const futureStart = new Date(Date.now() + 86_400_000);
const futureEnd = new Date(Date.now() + 90_000_000);
await prisma.regionalCoverage.create({data:{province:"QC",city:"MONTREAL",fsa:"",category:"MAINTENANCE",active:true,evidence:"Synthetic coverage review",reviewer:"fixture-staff"}});
const jobA = await prisma.job.create({ data: { id: "job-a", reference: "FMD-PORTAL-A", quoteId: technicianQuoteA.id, agreement: "{}", category: "MAINTENANCE", province: "QC", city: "MONTREAL", location: propertyA.address, description: "Perform an authorized maintenance task", internalNotes: "PRIVATE QUOTE MARGIN AND STAFF NOTES", status: "SCHEDULED", technicianId: technicianA.id, startsAt: futureStart, endsAt: futureEnd } });
const jobB = await prisma.job.create({ data: { id: "job-b", reference: "FMD-PORTAL-B", quoteId: technicianQuoteB.id, agreement: "{}", category: "MAINTENANCE", province: "QC", city: "MONTREAL", location: propertyB.address, description: "Another customer's work", internalNotes: "DO NOT DISCLOSE", status: "SCHEDULED", technicianId: technicianB.id, startsAt: futureStart, endsAt: futureEnd } });

const app = express();
const { registerStripeTestWebhook } = await import("../server/stripe-test-webhook.ts");
registerStripeTestWebhook(app);
app.use(express.json({ limit: "5mb" }));
app.use(session({ name: "fixmydoor.sid", secret: "synthetic-test-session-secret-32-bytes", resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: "lax", secure: false } }));
const staffAuth = (req, res, next) => {
  if (req.get("x-test-staff") !== "synthetic-staff-only") { res.sendStatus(401); return; }
  req.session.adminId = "synthetic-staff";
  res.locals.manager = {name:"Test manager", title:"CEO"};
  next();
};
const { registerCompliance } = await import("../server/compliance.ts");
registerCompliance(app,staffAuth);
const { inbox } = await import("../server/inbox.ts");
app.use("/api/admin/inbox",staffAuth,inbox(true));
registerCommercial(app, staffAuth);
const {registerDesk,canMove,reconcile}=await import("../server/service-desk.ts");
registerDesk(app,staffAuth);
const {registerOperations,processBilling}=await import("../server/operations.ts");
registerOperations(app,staffAuth);
const {registerOutreach,draft}=await import("../server/outreach.ts");
registerOutreach(app,staffAuth);
process.env.SESSION_SECRET="synthetic-test-only-secret-not-for-live-use";
const {registerCommand}=await import("../server/command.ts");
const {registerFactor,secondFactor,totp}=await import("../server/executive-security.ts");
registerCommand(app,staffAuth);
registerFactor(app,staffAuth,(req,res,next)=>next());
const {registerEarnings}=await import("../server/earnings.ts");
registerEarnings(app,staffAuth);
const { registerRecruitment } = await import("../server/recruitment.ts");
registerRecruitment(app, staffAuth);
const recoveryLinks = new Map();
const activationLinks = new Map();
registerPortal(app, staffAuth, async (email, url) => { activationLinks.set(email, url); return true; }, async (email, url) => { recoveryLinks.set(email, url); return true; });
const server = app.listen(0, "127.0.0.1");
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function call(route, { method = "GET", body, cookie, staff = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  if (staff) headers["x-test-staff"] = "synthetic-staff-only";
  const response = await fetch(base + route, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  const setCookie = response.headers.get("set-cookie");
  return { status: response.status, data, cookie: setCookie?.split(";")[0], contentType: response.headers.get("content-type") };
}
async function invite(kind, entityId, email, organizationRole) {
  const result = await call("/api/admin/portal/invitations", { method: "POST", staff: true, body: { kind, entityId, ...(email ? { email } : {}), ...(organizationRole ? { organizationRole } : {}) } });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.status, "COPY_LINK");
  const token = new URL(result.data.invitationUrl).hash.slice(1);
  const record = await prisma.portalInvitation.findUnique({ where: { id: result.data.id } });
  assert.notEqual(record.tokenHash, token, "bearer invitation token must only be stored as a hash");
  const accepted = await call("/api/portal/invitations/accept", { method: "POST", body: { token, name: "Synthetic Portal User", password: "Portal-User-2026!Secure" } });
  assert.equal(accepted.status, 201, JSON.stringify(accepted.data));
  return accepted.data.email;
}
async function login(email) {
  const result = await call("/api/portal/auth/login", { method: "POST", body: { email, password: "Portal-User-2026!Secure" } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.cookie;
}

test("customer, organization, technician, AI and membership portal workflows enforce account boundaries", async t => {
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
    rmSync(dbDir, { recursive: true, force: true });
  });

  assert.equal((await call("/api/portal/updates")).status, 401);
  assert.equal((await call("/api/portal/dashboard")).status, 401, "anonymous users cannot access portal data");

  const signupEmail = "new.client@example.invalid";
  const priorCustomer = await businessRecord("prior-customer", "Previous record", "Individual", signupEmail);
  const registration = await call("/api/portal/auth/register", { method: "POST", body: { email: signupEmail } });
  assert.equal(registration.status, 202);
  assert.equal(await prisma.portalAccount.findUnique({ where: { email: signupEmail } }), null);
  const token = new URL(activationLinks.get(signupEmail)).hash.slice(1);
  const activation = await call("/api/portal/invitations/accept", { method: "POST", body: { token, name: "New client", password: "Portal-User-2026!Secure" } });
  assert.equal(activation.status, 201);
  const newAccount = await prisma.portalAccount.findUniqueOrThrow({ where: { email: signupEmail } });
  assert.equal(newAccount.kind, "CUSTOMER");
  assert.ok(newAccount.customerId && newAccount.customerId !== priorCustomer.id);
  assert.equal(newAccount.technicianId, null);

  const customerEmail = await invite("CUSTOMER", individualA.id);
  const customerCookie = await login(customerEmail);
  const depositPath = "/api/admin/commercial/quotes/quote-tech-a/deposit-request";
  const depositTerms = { terms: { type: "PERCENTAGE", basisPoints: 2500 }, dueOn: "2099-01-01", agreedTermsReference: "Synthetic agreed terms" };
  assert.equal((await call(depositPath, { method: "PUT", body: depositTerms })).status, 401);
  assert.equal((await call(depositPath, { method:"PUT", body:depositTerms, staff:true })).status,409);
  // Existing agreed terms remain readable after new percentage deposits are retired.
  const requestedDeposit={data:await prisma.quotationDeposit.create({data:{quoteId:"quote-tech-a",amountCents:275,basisPoints:2500,dueOn:depositTerms.dueOn,agreedTermsReference:depositTerms.agreedTermsReference,createdBy:"fixture"}})};
  assert.equal((await call(depositPath, { method: "PUT", body: { ...depositTerms, dueOn: "2099-02-01" }, staff: true })).status, 409);
  assert.equal((await call("/api/admin/commercial/quotes/quote-customer-a/deposit-request", { method: "PUT", body: depositTerms, staff: true })).status, 409);
  const feed = await fetch(base + "/api/portal/updates", {headers:{Cookie:customerCookie}});
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get("content-type"), /text\/event-stream/);
  assert.match(feed.headers.get("cache-control"), /no-store/);
  const stream = feed.body.getReader();
  await stream.read();
  assert.equal((await call("/api/portal/updates?organizationId=unknown", {cookie:customerCookie})).status, 409);
  const customerDashboard = await call("/api/portal/dashboard", { cookie: customerCookie });
  assert.deepEqual(customerDashboard.data.quotations.find(quote => quote.id === "quote-tech-a").depositRequest, { amountCents: requestedDeposit.data.amountCents, dueOn: depositTerms.dueOn });
  assert.equal(customerDashboard.status, 200);
  assert.deepEqual(customerDashboard.data.bookings.map(booking => booking.id), ["booking-a"]);
  assert.deepEqual(customerDashboard.data.quotations.map(quote => quote.id).sort(), [customerQuote.id, technicianQuoteA.id].sort());
  assert.equal(JSON.stringify(customerDashboard.data).includes("customer.b@example.invalid"), false);
  assert.equal(JSON.stringify(customerDashboard.data).includes("PRIVATE ADMIN BOOKING NOTES"), false);
  assert.equal(JSON.stringify(customerDashboard.data).includes("PRIVATE QUOTATION MARGIN"), false);
  assert.equal(JSON.stringify(customerDashboard.data).includes("STAFF PRIVATE NOTES"), false);
  assert.equal(JSON.stringify(customerDashboard.data).includes("STAFF PRIVATE ACCESS"), false);
  assert.equal(customerDashboard.data.invoices.every(invoice => invoice.onlinePaymentAvailable === false), true);

  const acceptedQuote = await call(`/api/portal/quotations/${customerQuote.id}/decision`, { method: "POST", cookie: customerCookie, body: { decision: "ACCEPTED", version: customerQuote.version } });
  assert.equal(acceptedQuote.status, 204);
  const update = await stream.read();
  await stream.cancel();
  assert.equal(new TextDecoder().decode(update.value), "data: changed\n\n");
  assert.equal((await prisma.quotation.findUnique({ where: { id: customerQuote.id } })).status, "ACCEPTED");
  const crossCustomerRequest = await call("/api/portal/requests", { method: "POST", cookie: customerCookie, body: { propertyId: propertyB.id, service: "Door repair", visitMode: "ONSITE" } });
  assert.equal(crossCustomerRequest.status, 409);
  const customerRequest = await call("/api/portal/requests", { method: "POST", cookie: customerCookie, body: { propertyId: propertyA.id, service: "Furniture touch-up", visitMode: "ONSITE", message: "Synthetic new service request" } });
  assert.equal(customerRequest.status, 201, JSON.stringify(customerRequest.data));
  const createdBooking = await prisma.booking.findUnique({ where: { id: customerRequest.data.id } });
  assert.equal(createdBooking.customerId, individualA.id);
  assert.equal(createdBooking.propertyId, propertyA.id);
  assert.equal(createdBooking.requestedByPortalAccountId, (await prisma.portalAccount.findUnique({ where: { email: customerEmail } })).id);
  await call("/api/portal/communication-preferences", { method: "PUT", cookie: customerCookie, body: { emailMarketing: false, smsMarketing: false } }).then(result => assert.equal(result.status, 200));
  assert.equal(await prisma.communicationConsent.count({ where: { customerId: individualA.id, purpose: "MARKETING", granted: true } }), 0);
  const {heldOffers}=await import("../server/offer-mail.ts");
  const consent=async emailMarketing=>assert.equal((await call("/api/portal/communication-preferences",{method:"PUT",cookie:customerCookie,body:{emailMarketing,smsMarketing:false}})).status,200);
  assert.equal(await heldOffers(prisma),0);
  const {outreachState}=await import("../server/outreach.ts");
  const opt=()=>call("/api/portal/communication-preferences",{method:"PUT",cookie:customerCookie,body:{emailMarketing:true,smsMarketing:false,interest:{topic:"trade",province:"QC",fr:true}}});
  assert.equal((await opt()).status,200);
  assert.equal((await opt()).status,200);
  const audience=await outreachState();
  assert.equal(audience.fresh.length,1);
  assert.equal(audience.fresh[0].topic,"trade");
  const prior={...process.env};
  const settings={NODE_ENV:"production",RAILWAY_SERVICE_ID:"3f70cb91-a528-4931-80b3-5b2e47839a48",FMD_APPROVED_OUTREACH:"true",FMD_MARKETING_POSTAL_ADDRESS:"Synthetic example H2X 1Y4",FMD_MARKETING_RESEND_KEY:"synthetic"};
  Object.assign(process.env,settings);
  try{
    const t=audience.fresh[0];
    const sha=(await import("node:crypto")).createHash("sha256");
    const revision=sha.update(JSON.stringify([t.consentId,draft(t),settings.FMD_MARKETING_POSTAL_ADDRESS])).digest("hex");
    const decide=(action,version)=>call("/api/admin/outreach",{method:"POST",staff:true,body:{action,targets:[{key:t.key,revision:version}]}});
    assert.equal((await decide("approve","changed")).status,409);
    assert.equal((await decide("approve",revision)).status,201);
    assert.equal((await decide("approve",revision)).status,409);
    assert.equal((await outreachState()).queue.length,1);
    assert.equal((await decide("cancel",revision)).status,201);
    assert.equal((await outreachState()).queue.length,0);
  }finally{
    for(const k of Object.keys(settings))if(prior[k]===undefined)delete process.env[k];else process.env[k]=prior[k];
  }
  await consent(false);
  assert.equal((await outreachState()).fresh.length,0);
  await consent(true);await consent(true);
  assert.equal((await outreachState()).fresh.length,0);
  assert.equal(await heldOffers(prisma),1);
  await consent(false);
  assert.equal(await heldOffers(prisma),0);
  assert.equal((await call("/api/admin/operations/offer-preview")).status,401);

  const orgAResult = await call("/api/admin/portal/organizations", { method: "POST", staff: true, body: { customerId: businessA.id, name: "Business A Organization", externalId: "FMD-BIZ-A", email: "office.a@example.invalid", phone: "5145550101", status: "ACTIVE" } });
  const orgBResult = await call("/api/admin/portal/organizations", { method: "POST", staff: true, body: { customerId: businessB.id, name: "Business B Organization", externalId: "FMD-BIZ-B", email: "office.b@example.invalid", phone: "5145550102", status: "ACTIVE" } });
  assert.equal(orgAResult.status, 201); assert.equal(orgBResult.status, 201);
  const requesterEmail = await invite("ORGANIZATION", orgAResult.data.id, "requester.a@example.invalid", "REQUESTER");
  const requesterCookie = await login(requesterEmail);
  const otherOrganization = await call(`/api/portal/dashboard?organizationId=${orgBResult.data.id}`, { cookie: requesterCookie });
  assert.equal(otherOrganization.status, 409);
  const wrongProperty = await call("/api/portal/requests", { method: "POST", cookie: requesterCookie, body: { organizationId: orgAResult.data.id, propertyId: "property-business-b", service: "Maintenance" } });
  assert.equal(wrongProperty.status, 409);
  const businessRequest = await call("/api/portal/requests", { method: "POST", cookie: requesterCookie, body: { organizationId: orgAResult.data.id, propertyId: businessPropertyA.id, service: "Office maintenance", visitMode: "ONSITE" } });
  assert.equal(businessRequest.status, 201, JSON.stringify(businessRequest.data));
  const requesterDashboard = await call(`/api/portal/dashboard?organizationId=${orgAResult.data.id}`, { cookie: requesterCookie });
  assert.equal(requesterDashboard.status, 200);
  assert.deepEqual(requesterDashboard.data.bookings.map(booking => booking.id), [businessRequest.data.id]);

  const billingEmail = await invite("ORGANIZATION", orgAResult.data.id, "billing.a@example.invalid", "BILLING");
  const billingCookie = await login(billingEmail);
  const privateJob = await prisma.job.create({data:{reference:"FMD-ORG-PRIVATE",quoteId:businessQuote.id,agreement:"{}",category:"MAINTENANCE",province:"QC",city:"MONTREAL",location:"Synthetic",description:"Private site"}});
  const privateImage = await prisma.jobPhoto.create({data:{jobId:privateJob.id,kind:"BEFORE",image:Buffer.from("fixture")}});
  for (const cookie of [billingCookie,requesterCookie]) {
    const result = await call("/api/portal/jobs/"+privateJob.id+"/photos/"+privateImage.id+"?organizationId="+orgAResult.data.id,{cookie});
    assert.equal(result.status,404);
  }
  const billingDashboard = await call(`/api/portal/dashboard?organizationId=${orgAResult.data.id}`, { cookie: billingCookie });
  assert.equal(billingDashboard.status, 200);
  assert.equal(billingDashboard.data.properties.length, 0);
  assert.equal(billingDashboard.data.bookings.length, 0);
  assert.equal(billingDashboard.data.jobs.length, 0);
  assert.ok(billingDashboard.data.quotations.length);
  assert.ok(billingDashboard.data.quotations.every(q => !("job" in q)));
  const businessInvoice = billingDashboard.data.invoices.find(invoice => invoice.id === "invoice-business-a");
  assert.deepEqual(businessInvoice.payments.map(({ reference, cents, actor }) => ({ reference, cents, actor })), [{ reference: "SYNTHETIC-CASH", cents: 200, actor: undefined }]);
  assert.ok(customerDashboard.data.invoices.every(invoice => invoice.id !== businessInvoice.id));
  const billingRequest = await call("/api/portal/requests", { method: "POST", cookie: billingCookie, body: { organizationId: orgAResult.data.id, propertyId: businessPropertyA.id, service: "Maintenance" } });
  assert.equal(billingRequest.status, 409);

  const aiResult = await call(`/api/admin/portal/ai/bookings/${bookingA.id}/classify`, { method: "POST", staff: true, body: {} });
  assert.equal(aiResult.status, 200);
  assert.equal(aiResult.data.provider, "deterministic-demo");
  assert.equal(aiResult.data.modelClaim, false);
  assert.equal(aiResult.data.nextAction.includes("Staff review required"), true);
  const aiRecord = await prisma.aIInteraction.findUnique({ where: { id: aiResult.data.id } });
  assert.equal(aiRecord.output.includes("customer.a@example.invalid"), false);
  assert.equal((await call(`/api/admin/portal/ai/${aiResult.data.id}/review`, { method: "POST", staff: true, body: { decision: "ACKNOWLEDGED" } })).status, 204);

  const {jobScope}=await import("../server/compliance.ts");
  for(const [province,description] of [["ON","Electrical wiring"],["BC","Lock rekeying"],["QC","Installation de serrure"],["YT","Roof repairs"]]){
    await prisma.$transaction(async tx=>{
      await tx.job.update({where:{id:jobA.id},data:{province,description}});
      assert.equal(await jobScope(tx,jobA.id),null);
      await tx.job.update({where:{id:jobA.id},data:{province:jobA.province,description:jobA.description}});
    });
  }
  const techEmail = await invite("TECHNICIAN", technicianA.id);
  const techCookie = await login(techEmail);
  await t.test("photos are private and messages isolate accounts and deduplicate retries",async()=>{
    const sharp=(await import("sharp")).default;
    const image=(await sharp({create:{width:60,height:60,channels:3,background:"orange"}}).png().toBuffer()).toString("base64");
    const url="/api/portal/photo",cookie=customerCookie;
    assert.equal((await call(url)).status,401);
    assert.equal((await call(url,{cookie,method:"PUT",body:{image:"fake"}})).status,415);
    assert.equal((await call(url,{cookie,method:"PUT",body:{image}})).status,200);
    assert.match((await call(url,{cookie})).data.image,/^data:image\/webp/);
    assert.equal((await call(url,{cookie:techCookie})).data.image,null);
    assert.equal((await call(url,{cookie,method:"DELETE"})).status,204);
    const body={token:crypto.randomUUID(),body:"What time?"};
    for(let i=0;i<2;i++)assert.equal((await call("/api/portal/inbox",{cookie,method:"POST",body})).status,204);
    const threads=(await call("/api/admin/inbox",{staff:true})).data.threads;
    assert.equal(threads[0].unread,1);
    assert.equal((await call("/api/admin/inbox",{staff:true,method:"POST",body:{account:threads[0].id,token:crypto.randomUUID(),body:"Noon"}})).status,204);
    assert.equal((await call("/api/portal/inbox?account="+threads[0].id,{cookie:billingCookie})).data.messages.length,0);
    assert.equal((await call("/api/portal/inbox",{cookie})).data.messages.length,2);
  });
  const terms={policyVersion:"2026-12-16.1",language:"fr",accepted:true};
  const adminPath="/api/admin/compliance";
  const adminCommand=async body=>{
    const r=await call(adminPath,{method:"POST",staff:true,body});
    assert.equal(r.status,204,JSON.stringify(r.data));
  };
  const verify=async (jobId,tech)=>{
    const proof={evidence:"Synthetic regulator review",expiresOn:"2099-01-01",approved:true};
    await adminCommand({kind:"COMPANY",jobId,scope:"door-1",localReview:true,source:"https://example.invalid",licence:false,insurance:false,...proof});
    for (const kind of ["IDENTITY","TRAINING"]) if(!await prisma.technicianDocument.count({where:{technicianId:tech.id,kind}}))await prisma.technicianDocument.create({data:{technicianId:tech.id,kind,originalName:"fixture",mediaType:"image/jpeg",content:Buffer.from("fixture"),status:"VERIFIED"}});
    const company=await prisma.complianceEntry.findFirstOrThrow({where:{kind:"COMPANY",subject:jobId},orderBy:{id:"desc"}});
    await adminCommand({kind:"PROVIDER",jobId,tech:tech.id,companyId:company.id,screened:true,...proof});
  };
  await verify(jobA.id,technicianA);
  const acknowledge=async(cookie,extra={})=>assert.equal((await call("/api/portal/technician/policies",{cookie,method:"POST",body:{...terms,...extra}})).status,204);
  const hidden=async()=>assert.deepEqual((await call("/api/portal/dashboard",{cookie:techCookie})).data.jobs,[]);
  await hidden();
  await acknowledge(techCookie);
  await adminCommand({kind:"NOTICE",province:"QC",severity:"IMPORTANT",mandatory:true,en:"Read this first",fr:"À lire avant le travail"});
  await hidden();
  const centre=(await call("/api/portal/technician/policies",{cookie:techCookie})).data;
  assert.equal(centre.notices[0].fr,"À lire avant le travail");
  await acknowledge(techCookie,{noticeId:centre.notices[0].id});
  await adminCommand({kind:"RESTRICTION",tech:technicianA.id,blocked:true,evidence:"Synthetic investigation"});
  await hidden();
  await adminCommand({kind:"RESTRICTION",tech:technicianA.id,blocked:false,evidence:"Review complete"});
  const training={technicianId:technicianA.id,kind:"TRAINING"};
  await prisma.technicianDocument.updateMany({where:training,data:{expiresOn:"2000-01-01"}});
  await hidden();
  await prisma.technicianDocument.updateMany({where:training,data:{expiresOn:"2099-01-01"}});
  const report=await call("/api/service-reports",{method:"POST",body:{contact:"test@example.invalid",reference:jobA.reference,type:"PAYMENT",details:"Synthetic direct payment report"}});
  assert.equal(report.status,201);
  assert.equal((await call(adminPath,{cookie:techCookie})).status,401);
  assert.ok((await call(adminPath,{staff:true})).data.some(r=>r.subject===report.data.caseId));
  await adminCommand({kind:"CASE",caseId:report.data.caseId,status:"INVESTIGATING",evidence:"Evidence reviewed"});
  const quoteDecision=await call("/api/portal/quotations/"+technicianQuoteA.id+"/decision",{method:"POST",cookie:techCookie,body:{decision:"ACCEPTED",version:1}});
  assert.equal(quoteDecision.status,409);
  assert.equal((await call("/api/admin/commercial/quotes/"+technicianQuoteA.id+"/deposit-request",{method:"PUT",cookie:techCookie,body:{}})).status,401);
  const techDashboard = await call("/api/portal/dashboard", { cookie: techCookie });
  assert.equal(techDashboard.status, 200);
  assert.deepEqual(techDashboard.data.jobs.map(job => job.id), [jobA.id]);
  assert.equal(JSON.stringify(techDashboard.data).includes("DO NOT DISCLOSE"), false);
  assert.equal(JSON.stringify(techDashboard.data).includes("PRIVATE QUOTE MARGIN AND STAFF NOTES"), false);
  assert.equal(JSON.stringify(techDashboard.data).includes("customer.b@example.invalid"), false);
  const {scheduledVisits,runReminders,reminderGroups}=await import("../server/appointment-push.ts");
  const beforeJob=new Date(+futureStart-7200000);
  assert.ok(!(await scheduledVisits(beforeJob)).some(v=>v.id===jobA.id));
  const queueJobs=async()=> (await call("/api/admin/work-queue",{staff:true})).data.items.find(i=>i.key.startsWith("dispatch:"+jobA.id+":"));
  assert.equal((await queueJobs()).reason,"Awaiting technician");
  const scheduled = techDashboard.data.jobs[0];
  assert.equal((await call(`/api/portal/technician/jobs/${jobA.id}/response`, { method: "POST", cookie: techCookie, body: { response: "ACCEPTED", version: scheduled.version } })).status, 204);
  assert.equal((await queueJobs()).reason,"Scheduled visit");
  const worker=await prisma.portalAccount.findUniqueOrThrow({where:{technicianId:technicianA.id}});
  const device=await prisma.clientDevice.create({data:{id:"synthetic-worker",accountId:worker.id,credentialVersion:worker.credentialVersion,keys:"{}",endpoint:"https://example.invalid/worker"}});
  const sent=[];
  const capture=async(d,g)=>{sent.push([d.endpoint,g.role,g.period,g.id]);return true};
  await runReminders(beforeJob,capture);
  await runReminders(beforeJob,capture);
  assert.deepEqual(sent.filter(a=>a[2]==="prepare"),[[device.endpoint,"tech","prepare",jobA.id]]);
  await prisma.clientDevice.delete({where:{id:device.id}});
  assert.equal((await call(`/api/portal/technician/jobs/${jobA.id}/start`, { method: "POST", cookie: techCookie, body: { version: scheduled.version + 1,safe:true } })).status, 409);
  for(const [index,path] of ["en-route","on-site","start"].entries()) assert.equal((await call("/api/portal/technician/jobs/"+jobA.id+"/"+path,{method:"POST",cookie:techCookie,body:{version:scheduled.version+1+index,safe:true}})).status,204);
  await prisma.serviceGrant.delete({ where: { technicianId_category_province_city: { technicianId: technicianA.id, category: "MAINTENANCE", province: "QC", city: "MONTREAL" } } });
  await prisma.serviceGrant.create({ data: { id: "technician-a-province-grant", technicianId: technicianA.id, category: "MAINTENANCE", province: "QC", city: "", evidence: "Synthetic province-wide verification", expiresOn: "2099-01-01", reviewer: "fixture-staff" } });
  const change=await call("/api/portal/technician/jobs/"+jobA.id+"/changes",{method:"POST",cookie:techCookie,body:{details:"Synthetic fixture needs more time",materials:"screws",estimate:"10 minutes"}});
  assert.equal(change.status,201);
  const changeId=(await call(adminPath,{staff:true})).data.find(r=>r.kind==="CHANGE").id;
  const reviewExtra={kind:"CHANGE_REVIEW",requestId:changeId,quoteId:technicianQuoteA.id,evidence:"Synthetic change review"};
  assert.equal((await call(adminPath,{method:"POST",staff:true,body:reviewExtra})).status,409);
  await adminCommand({...reviewExtra,quoteId:""});
  assert.equal((await prisma.quotation.findUniqueOrThrow({where:{id:technicianQuoteA.id}})).totalCents,technicianQuoteA.totalCents);
  const invalidPhoto = await call(`/api/portal/jobs/${jobA.id}/photos`, { method: "POST", cookie: techCookie, body: { kind: "AFTER", consent:true, image: "data:image/png;base64,SGVsbG8=" } });
  assert.equal(invalidPhoto.status, 400);
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 120, g: 80, b: 40 } } }).png().toBuffer();
  const uploadedPhoto = await call(`/api/portal/jobs/${jobA.id}/photos`, { method: "POST", cookie: techCookie, body: { kind: "AFTER", consent:true, image: `data:image/png;base64,${png.toString("base64")}` } });
  assert.equal(uploadedPhoto.status, 201, JSON.stringify(uploadedPhoto.data));
  const privatePhoto = await call(`/api/portal/jobs/${jobA.id}/photos/${uploadedPhoto.data.id}`, { cookie: techCookie });
  assert.equal(privatePhoto.status, 200);
  assert.equal(privatePhoto.contentType, "image/jpeg");
  const techJobAfterStart = await prisma.job.findUnique({ where: { id: jobA.id } });
  const completion = await call(`/api/portal/technician/jobs/${jobA.id}/complete`, { method: "POST", cookie: techCookie, body: { version: techJobAfterStart.version, workPerformed: "Completed the synthetic maintenance work.", materials: "One synthetic fastener", customerSummary: "The fixture work is complete.", labourMinutes: 45 } });
  assert.equal(completion.status, 204);
  assert.equal((await prisma.job.findUnique({ where: { id: jobA.id } })).status, "COMPLETION_SUBMITTED");
  assert.equal((await call("/api/portal/jobs/"+jobA.id+"/photos/"+uploadedPhoto.data.id,{cookie:techCookie})).status,404);
  const duplicateCompletion = await call(`/api/portal/technician/jobs/${jobA.id}/complete`, { method: "POST", cookie: techCookie, body: { version: techJobAfterStart.version, workPerformed: "Duplicate completion", materials: "", customerSummary: "Duplicate", labourMinutes: 1 } });
  assert.equal(duplicateCompletion.status, 409);

  const techBEmail = await invite("TECHNICIAN", technicianB.id);
  const techBCookie = await login(techBEmail);
  await verify(jobB.id,technicianB);
  await acknowledge(techBCookie);
  await acknowledge(techBCookie,{noticeId:centre.notices[0].id});
  const techBDashboard = await call("/api/portal/dashboard", { cookie: techBCookie });
  assert.deepEqual(techBDashboard.data.jobs.map(job => job.id), [jobB.id]);
  const crossTechPhoto = await call(`/api/portal/jobs/${jobA.id}/photos/${uploadedPhoto.data.id}`, { cookie: techBCookie });
  assert.equal(crossTechPhoto.status, 404);

  await prisma.job.update({ where: { id: jobB.id }, data: { technicianResponse: "ACCEPTED", technicianResponseAt: new Date(), technicianResponseDueAt: null } });
  const { expireTechnicianOffers } = await import("../server/dispatch.ts");
  const expiredQuote = await addQuote("quote-expired-dispatch", individualA.id, bookingA.id, "ACCEPTED", "Synthetic expired offer");
  const expiryTime = new Date(Date.now() - 60_000);
  await prisma.job.create({ data: { id: "job-expired-dispatch", reference: "FMD-EXPIRED-DISPATCH", quoteId: expiredQuote.id, agreement: "{}", category: "MAINTENANCE", province: "QC", city: "MONTREAL", location: propertyA.address, description: "Synthetic expiry offer", status: "ASSIGNED", technicianId: technicianA.id, technicianResponse: "PENDING", technicianResponseDueAt: expiryTime } });
  await verify("job-expired-dispatch",technicianB);
  assert.equal(await expireTechnicianOffers(prisma, new Date()), 1);
  const reassignedAfterExpiry = await prisma.job.findUniqueOrThrow({ where: { id: "job-expired-dispatch" } });
  assert.equal(reassignedAfterExpiry.technicianId, technicianB.id);
  assert.equal(reassignedAfterExpiry.technicianResponse, "PENDING");
  assert.ok(reassignedAfterExpiry.technicianResponseDueAt > new Date());
  assert.deepEqual(JSON.parse(reassignedAfterExpiry.declinedTechnicianIds), [technicianA.id]);

  const declineQuote = await addQuote("quote-declined-dispatch", individualA.id, bookingA.id, "ACCEPTED", "Synthetic declined offer");
  await prisma.job.create({ data: { id: "job-declined-dispatch", reference: "FMD-DECLINED-DISPATCH", quoteId: declineQuote.id, agreement: "{}", category: "MAINTENANCE", province: "QC", city: "MONTREAL", location: propertyA.address, description: "Synthetic decline offer", status: "ASSIGNED", technicianId: technicianB.id, technicianResponse: "PENDING", technicianResponseDueAt: new Date(Date.now() + 60 * 60_000) } });
  await verify("job-declined-dispatch",technicianA);
  const declined = await call("/api/portal/technician/jobs/job-declined-dispatch/response", { method: "POST", cookie: techBCookie, body: { response: "DECLINED", version: 1 } });
  assert.equal(declined.status, 204);
  const reassignedAfterDecline = await prisma.job.findUniqueOrThrow({ where: { id: "job-declined-dispatch" } });
  assert.equal(reassignedAfterDecline.technicianId, technicianA.id);
  assert.equal(reassignedAfterDecline.technicianResponse, "PENDING");
  assert.deepEqual(JSON.parse(reassignedAfterDecline.declinedTechnicianIds), [technicianB.id]);

  const techBAccount = await prisma.portalAccount.findUnique({ where: { email: techBEmail } });
  const membershipSave = await call(`/api/admin/portal/technicians/${technicianB.id}/membership`, { method: "PUT", staff: true, body: { plan: "Founding Provider", status: "ACTIVE", billingPeriod: "NONE", startsOn: "", renewsOn: "", includedBenefits: ["Profile listing"], details: "Synthetic non-billing record" } });
  assert.equal(membershipSave.status, 200);
  const membershipDashboard = await call("/api/portal/dashboard", { cookie: techBCookie });
  assert.equal(membershipDashboard.data.membership.status, "ACTIVE");
  assert.equal(membershipDashboard.data.membership.billingPeriod, "NONE");
  assert.equal(await prisma.technicianMembershipEvent.count({ where: { membershipId: (await prisma.technicianMembership.findUnique({ where: { technicianId: technicianB.id } })).id } }), 1);
  await prisma.technician.update({ where: { id: technicianB.id }, data: { status: "SUSPENDED" } });
  assert.equal((await call("/api/portal/me", { cookie: techBCookie })).status, 401);
  assert.equal((await prisma.portalAccount.findUnique({ where: { id: techBAccount.id } })).status, "ACTIVE", "technician status alone blocks the portal without changing account status");

  await t.test("technician recruitment protects application data and rejects stale reviews", async () => {
    const root = "/api/technician-applications";
    const admin = "/api/admin/technician-applications";
    const data = { name: "Synthetic Recruiting Applicant", email: "recruitment@example.invalid", phone: "+15145550299", city: "Montréal", province: "QC", serviceFsa: "H2X", serviceRadiusKm: 50, ...terms, requestedCategories: ["assembly-1"], experience: "Synthetic furniture assembly experience." };
    assert.equal((await call(admin)).status, 401);
    assert.equal((await call(root, { method: "POST", body: { ...data, status: "APPROVED" } })).status, 400);
    for (const invalid of [{accepted:false},{requestedCategories:["LOCKSMITH"]}])assert.equal((await call(root,{method:"POST",body:{...data,...invalid}})).status,400);
    assert.equal((await call(root, { method: "POST", body: data })).status, 202);
    assert.equal((await call(root, { method: "POST", body: { ...data, email: data.email.toUpperCase(), name: "Replacement" } })).status, 202);
    const { records } = (await call(admin, { staff: true })).data;
    assert.equal(records.length, 1);
    assert.equal(records[0].name, data.name);
    const path = admin + "/" + records[0].id;
    const review = { status: "INTERVIEW", note: "Review qualifications in interview.", version: 1 };
    assert.equal((await call(path, { method: "PATCH", body: review })).status, 401);
    assert.equal((await call(path, { method: "PATCH", body: review, staff: true })).status, 204);
    assert.equal((await call(path, { method: "PATCH", body: review, staff: true })).status, 409);
    assert.equal((await call(admin + "?status=INTERVIEW", { staff: true })).data.records[0].status, "INTERVIEW");
    assert.equal(await prisma.auditEvent.count({ where: { entityType: "technician_application", entityId: records[0].id } }), 1);
    assert.equal(await prisma.technician.count({ where: { email: data.email } }), 0);

    const onboarding = { status: "ONBOARDING", note: "Invite to submit verification documents.", version: 2 };
    assert.equal((await call(path, { method: "PATCH", body: onboarding, staff: true })).status, 204);
    const applicant = await prisma.technician.findUniqueOrThrow({ where: { id: `application-${records[0].id}` } });
    assert.equal(applicant.status, "PENDING_VERIFICATION");
    assert.equal(applicant.available, false);
    const applicantEmail = await invite("TECHNICIAN", applicant.id);
    const applicantCookie = await login(applicantEmail);
    const applicantDashboard = await call("/api/portal/dashboard", { cookie: applicantCookie });
    assert.equal(applicantDashboard.status, 200);
    assert.equal(applicantDashboard.data.profile.status, "PENDING_VERIFICATION");
    assert.deepEqual(applicantDashboard.data.jobs, []);
    assert.equal((await call(`/api/portal/technician/jobs/${jobB.id}/response`, { method: "POST", cookie: applicantCookie, body: { response: "ACCEPTED", version: 1 } })).status, 409);

    const documentUpload = await call("/api/portal/technician/documents", { method: "POST", cookie: applicantCookie, body: {
      kind: "TRADE_LICENSE", fileName: "synthetic-verification.pdf",
      media: `data:application/pdf;base64,${Buffer.from("%PDF-1.4\nSynthetic verification document\n%%EOF").toString("base64")}`,
    } });
    assert.equal(documentUpload.status, 201, JSON.stringify(documentUpload.data));
    assert.equal(JSON.stringify(documentUpload.data).includes("Synthetic verification document"), false);
    const documentId = documentUpload.data.id;
    assert.equal((await call(`/api/portal/technician/documents/${documentId}/download`)).status, 401);
    assert.equal((await call(`/api/portal/technician/documents/${documentId}/download`, { cookie: techCookie })).status, 404, "another technician cannot download applicant documents");
    const ownDocument = await call(`/api/portal/technician/documents/${documentId}/download`, { cookie: applicantCookie });
    assert.equal(ownDocument.status, 200);
    assert.equal(ownDocument.data.includes("Synthetic verification document"), true);
    const adminDocumentPath = `/api/admin/commercial/delivery/technicians/${applicant.id}/documents/${documentId}`;
    assert.equal((await call(adminDocumentPath)).status, 401);
    const staffDocument = await call(adminDocumentPath, { staff: true });
    assert.equal(staffDocument.status, 200);
    assert.match(staffDocument.contentType, /application\/pdf/);
    const documentReview = await call(`${adminDocumentPath}/review`, { method: "POST", staff: true, body: { status: "VERIFIED", note: "Synthetic fixture reviewed.", expiresOn: "2099-01-01" } });
    assert.equal(documentReview.status, 204);
    const technicianList = await call("/api/admin/commercial/delivery/technicians", { staff: true });
    const reviewedApplicant = technicianList.data.find(row => row.id === applicant.id);
    assert.equal(reviewedApplicant.documents[0].status, "VERIFIED");
    assert.equal(JSON.stringify(reviewedApplicant).includes("Synthetic verification document"), false, "document bytes never appear in technician metadata");

    assert.equal((await call(`/api/admin/commercial/delivery/technicians/${applicant.id}/review`, { method: "POST", staff: true, body: { status: "APPROVED" } })).status, 204);
    const approvedDashboard = await call("/api/portal/dashboard", { cookie: applicantCookie });
    assert.equal(approvedDashboard.data.profile.status, "APPROVED");
    assert.equal(approvedDashboard.data.documents[0].status, "VERIFIED");
  });

  await t.test("private link and customer portal share a single Stripe attempt and dispatch hold",async()=>{
    const {startPayment,ready}=await import("../server/service-pay.ts");
    const q=await addQuote("link-quote",businessA.id,null,"ACCEPTED","Sample");
    const i=await prisma.invoice.create({data:{number:"INV-LINK",quoteId:q.id,customerName:"Sample",description:"Sample",lines:"[]",subtotalCents:1000,taxLabel:"QC tax",taxCents:100,totalCents:1100,dueOn:"2099-01-01",status:"ISSUED",issuedAt:new Date(),createdBy:"synthetic-staff"}});
    await prisma.auditEvent.create({data:{id:"prepay-"+q.id,actorType:"ADMIN",actorId:"test",entityType:"Invoice",entityId:i.id,action:"PREPAYMENT_REQUIRED"}});
    const key="rk_live_"+"x".repeat(32);
    const input={deposit:false,cents:1100};
    let ref,posts=0;
    const original=global.fetch;
    try{
      global.fetch=async (url,init)=>{
        assert.ok(url.startsWith("https://api.stripe.com/v1/checkout/sessions"));
        if(init.method==="POST"){posts++;ref=init.body.get("client_reference_id")}
        return Response.json({id:"cs_live_FAKE",livemode:true,currency:"cad",amount_total:1100,client_reference_id:ref,status:"open",payment_status:"unpaid",url:"https://checkout.stripe.com/example"});
      };
      assert.equal(await startPayment(key,i.id,{deposit:false,cents:50}),null);
      assert.equal(await startPayment(key,i.id,input,{customerId:"other",role:"CUSTOMER"}),null);
      assert.equal(await startPayment(key,i.id,input,{customerId:businessA.id,role:"REQUESTER"}),null);
      const first=await startPayment(key,i.id,input);
      assert.ok(first.url);
      assert.deepEqual(await startPayment(key,i.id,input,{customerId:businessA.id,role:"BILLING"}),first);
      assert.equal(posts,1);
      assert.equal(await ready(prisma,q.id),false);
      await prisma.invoice.update({where:{id:i.id},data:{status:"PAID",paidCents:1100}});
      assert.equal(await ready(prisma,q.id),true);
      assert.equal(await startPayment(key,i.id,input),null);
    }finally{global.fetch=original}
    await prisma.paymentAttempt.deleteMany({where:{invoiceId:i.id}});
    await prisma.invoice.delete({where:{id:i.id}});
  });

  await t.test("service desk protects fixed pricing, messages, reconciliation and scheduling boundaries",async()=>{
    assert.equal(canMove(new Date(86400000),0),true);
    assert.equal(canMove(new Date(86399999),0),false);
    const desk="/api/admin/service-desk";
    assert.equal((await call(desk)).status,401);
    const token="test-guest-fixed-service";
    const booking=await prisma.booking.create({data:{customerToken:token,name:"Guest",phone:"5145550163",email:"guest@example.invalid",address:"",repairType:"door-repair",visitMode:"REMOTE"}});
    const request=(action,more={})=>call("/api/visit",{method:"POST",body:{token,action,...more}});
    assert.equal((await request("view",{token:"unrelated-token-1234"})).status,409);
    assert.equal((await request("move",{date:"2099-01-01"})).status,409);
    assert.equal((await request("refund",{message:"Please review"})).status,200);
    const message=(await call(desk,{staff:true})).data.threads[0];
    assert.equal((await call(desk,{staff:true,method:"POST",body:{action:"reply",id:message.id,text:"Review pending"}})).status,204);
    assert.equal((await request("view")).data.messages.at(-1).text,"Review pending");
    const previous={...process.env};
    const key="rk_live_"+"a".repeat(30),signing="whsec_"+"a".repeat(24);
    const env={NODE_ENV:"production",RAILWAY_SERVICE_ID:"3f70cb91-a528-4931-80b3-5b2e47839a48",RAILWAY_ENVIRONMENT_ID:"29134135-d1e0-4cc7-a9c2-3d376c692b74",FMD_STRIPE_LIVE:JSON.stringify({key,signing}),FMD_BILLING_LIVE:JSON.stringify({key,signing,smallSupplier:true,taxCode:"txcd_12345678",products:{essential:"prod_a",premium:"prod_b",landlord:"prod_c",commercial:"prod_d"}})};
    Object.assign(process.env,env);
    try{
      const rate=(await request("view")).data.rate;
      assert.equal(rate.cents,4900);
      assert.equal((await request("buy",{rate:{...rate,cents:1e3}})).status,409);
      assert.match((await request("buy",{rate})).data.pay,/^\/api\/pay-service#/);
      assert.equal((await request("buy",{rate})).status,409);
      const i=await prisma.invoice.findFirstOrThrow({where:{quote:{bookingId:booking.id}}});
      const a=await prisma.paymentAttempt.create({data:{invoiceId:i.id,cents:4900,requestKey:"desk",provider:"STRIPE",checkoutSessionId:"cs_live_desk"}});
      const mock=n=>async()=>Response.json({id:a.checkoutSessionId,amount_total:n,currency:"cad",metadata:{fixmydoor:a.id},client_reference_id:a.id,livemode:true,status:"complete",payment_status:"paid",payment_intent:"pi_desk"});
      await reconcile(key,mock(1));
      assert.equal((await prisma.invoice.findUnique({where:{id:i.id}})).paidCents,0);
      await reconcile(key,mock(4900));
      assert.equal((await prisma.invoice.findUnique({where:{id:i.id}})).paidCents,4900);
      const info={city:"Montréal",country:"Canada",serviceProvince:"QC",serviceFsa:"H2X",currency:"CAD",repairType:"door-repair",visitMode:"ONSITE",message:"Align a door",requestScope:"On-site inspection"};
      const guest="test-onsite-guest-token";
      const visit=await prisma.booking.create({data:{...info,customerToken:guest,name:"Test Client",phone:"5145550163",email:"testclient@example.invalid",address:"Synthetic address",staffAssigned:"Richard"}});
      const published=(await call("/api/service-prices")).data.prices;
      assert.equal(published.length,14);
      assert.ok(published.every(r=>r.enabled&&r.cents>=4900&&r.scope.length<=180&&r.scope.includes(" / ")));
      const offerFor=async repairType=>(await call("/api/booking-offer",{method:"POST",body:{...info,repairType,requestScope:"Repair or service request"}})).data.rate;
      const defaultDoor=await offerFor("door-repair");
      assert.equal(defaultDoor.cents,15900);
      const trial=await prisma.planMembership.create({data:{owner:individualA.id,slot:individualA.id,tier:"premium",cycle:"month",cents:3999,revision:"test",state:"active",renews:Math.floor(Date.now()/1000)+3600}});
      const memberBooking={...info,email:customerEmail,requestScope:"Repair or service request"};
      const previewMember=async cookie=>(await call("/api/booking-offer",{method:"POST",cookie,body:memberBooking})).data.rate;
      assert.equal((await previewMember()).cents,15900);
      const discounted=await previewMember(customerCookie);
      assert.equal(discounted.cents,14310);
      const memberToken="test-booking-private-member";
      const booked=await prisma.booking.create({data:{...memberBooking,customerToken:memberToken,name:"Synthetic",address:"Synthetic street",phone:"5145550172",staffAssigned:"Richard"}});
      const payMember=cookie=>call("/api/visit",{method:"POST",cookie,body:{token:memberToken,action:"buy",rate:discounted}});
      assert.equal((await payMember()).status,409);
      assert.equal((await payMember(customerCookie)).status,200);
      assert.equal((await prisma.invoice.findFirstOrThrow({where:{quote:{bookingId:booked.id,customerId:individualA.id}}})).totalCents,14310);
      assert.equal((await payMember(customerCookie)).status,409);
      await prisma.planMembership.delete({where:{id:trial.id}});
      for(const [label,code] of [["Home repairs & installation","home-repairs"],["furniture-installation","furniture-assembly"],["Commercial service agreements","commercial-maintenance"],["Property maintenance","property-maintenance"]]){
        assert.deepEqual(await offerFor(label),published.find(r=>r.code===code));
      }
      assert.equal(await offerFor("door-purchase"),null);
      const preview=await call("/api/booking-offer",{method:"POST",body:info});
      assert.equal(preview.data.rate?.code,"advance");
      for(const patch of [{message:"Repair a deadbolt"},{country:"US"},{currency:"USD"}]){
        assert.equal((await call("/api/booking-offer",{method:"POST",body:{...info,...patch}})).data.rate,null);
      }
      await prisma.booking.update({where:{id:visit.id},data:{status:"CONFIRMED",appointmentTime:"2098-07-10T17:00:00Z"}});
      const advance=(await request("view",{token:guest})).data.rate;
      assert.deepEqual(advance,preview.data.rate);
      assert.equal(advance.cents,4900);
      assert.equal((await request("buy",{token:guest,rate:{...advance,cents:1000}})).status,409);
      const path=(await request("buy",{token:guest,rate:advance})).data.pay;
      assert.match(path,/^\/api\/pay-service#/);
      assert.equal((await request("buy",{token:guest,rate:advance})).status,409);
      const checkout=(pay)=>call("/api/pay-service",{method:"POST",body:{token:path.split("#")[1],pay}});
      assert.equal((await checkout()).data.canPay,true);
      const original=global.fetch;
      let ref;
      try{
        global.fetch=async(url,init)=>{
          if(!String(url).startsWith("https://api.stripe.com/"))return original(url,init);
          ref=init.body.get("client_reference_id");
          assert.equal(init.body.get("line_items[0][price_data][unit_amount]"),"4900");
          return Response.json({id:"cs_live_Advance",livemode:true,status:"open",payment_status:"unpaid",currency:"cad",client_reference_id:ref,amount_total:4900,url:"https://checkout.stripe.com/c/pay/cs_live_Advance"});
        };
        assert.equal((await checkout({cents:4900,deposit:false})).data.attempt,ref);
        assert.ok(ref);
      }finally{global.fetch=original}
      await reconcile(key,async()=>Response.json({id:"cs_live_Advance",amount_total:4900,currency:"cad",metadata:{fixmydoor:ref},client_reference_id:ref,livemode:true,status:"complete",payment_status:"paid",payment_intent:"pi_advance"}));
      const {mailPayment}=await import("../server/service-desk.ts");
      assert.equal((await mailPayment(visit.id)).kind,"paid");
      const first=await prisma.invoice.findFirstOrThrow({where:{quote:{bookingId:visit.id}},include:{quote:true}});
      assert.equal(first.paidCents,4900);
      const final=await addQuote("final-onsite",first.quote.customerId,visit.id,"ACCEPTED","Full repair");
      await prisma.quotation.update({where:{id:final.id},data:{taxLabel:"",taxCents:0,totalCents:15000,subtotalCents:15000,lines:{updateMany:{where:{},data:{unitCents:15000}}}}});
      const issue=applyAdvance=>call("/api/admin/commercial/invoices",{method:"POST",staff:true,body:{quoteId:final.id,dueOn:"2099-01-01",applyAdvance}});
      assert.equal((await issue()).status,409);
      assert.equal((await issue(first.id+"-4900-10100")).data.id,first.id);
      assert.equal((await checkout()).data.due,10100);
      assert.deepEqual(await mailPayment(visit.id),{kind:"balance",cents:10100});
      assert.ok((await request("view",{token:guest})).data.pay);
      await prisma.booking.update({where:{id:visit.id},data:{status:"CANCELLED"}});
      assert.equal((await checkout()).data.canPay,false);
      assert.equal((await mailPayment(visit.id)).kind,"closed");
      const regular={...info,requestScope:"Repair or service request"};
      const client={name:"Online guest",phone:"5145550102",address:"Fixture",email:individualA.email,customerConsent:true};
      const regularToken="other-normal-guest-123456789";
      const standard=await prisma.booking.create({data:{...regular,...client,customerToken:regularToken,customerId:individualA.id}});
      assert.equal((await request("buy",{token:regularToken,rate:advance})).status,409);
      const sent=await addQuote("pay-quote-online",individualA.id,standard.id,"SENT","Door repair full price");
      const clean={taxCents:0,taxLabel:"",totalCents:1000};
      await prisma.quotation.update({where:{id:sent.id},data:{...clean,expiresOn:"2001-01-01"}});
      const read=async()=> (await request("view",{token:regularToken})).data.quote;
      assert.equal(await read(),undefined);
      await prisma.quotation.update({where:{id:sent.id},data:{expiresOn:"2099-01-01"}});
      assert.equal((await read()).cents,1000);
      const accept=cents=>request("accept",{token:regularToken,quote:{id:sent.id,version:sent.version,cents}});
      assert.equal((await accept(500)).status,409);
      assert.match((await accept(1000)).data.pay,/^\/api\/pay-service#/);
      assert.equal((await accept(1000)).status,409);
      assert.ok((await request("view",{token:regularToken})).data.pay);
      const {ready}=await import("../server/service-pay.ts");
      assert.equal(await ready(prisma,sent.id),false);
      const personal=await addQuote("portal-full-payment",individualA.id,null,"SENT","Personal quote");
      await prisma.quotation.update({where:{id:personal.id},data:clean});
      const decision=await call("/api/portal/quotations/"+personal.id+"/decision",{method:"POST",cookie:customerCookie,body:{decision:"ACCEPTED",version:personal.version}});
      assert.equal(decision.data.cents,1000);
      assert.match(decision.data.pay,/^\/api\/pay-service#/);
      const price={code:"door-repair",scope:"Adjust door hinges / Ajuster les charnières",cents:12500,enabled:true};
      const change=(rate,staff=true)=>call(desk,{staff,method:"POST",body:{action:"price",rate}});
      assert.equal((await change(price,false)).status,401);
      assert.notEqual((await change({...price,cents:1})).status,204);
      assert.equal((await change({...price,enabled:false})).status,204);
      assert.equal(await offerFor("door-repair"),null);
      assert.equal((await change(price)).status,204);
      assert.deepEqual(await offerFor("door-repair"),price);
      assert.deepEqual((await call("/api/booking-offer",{method:"POST",body:info})).data.rate,advance);
      const fixedToken="fixed-door-guest-123456";
      const priced=await prisma.booking.create({data:{...regular,...client,customerToken:fixedToken}});
      assert.equal((await mailPayment(priced.id)).cents,12500);
      assert.equal((await request("buy",{token:fixedToken,rate:advance})).status,409);
      assert.equal((await request("buy",{token:fixedToken,rate:defaultDoor})).status,409);
      const {replyDraft,submitReply}=await import("../server/lead-replies.ts");
      const {collect}=await import("../server/management-signals.ts");
      const leadRoute="/api/admin/outreach";
      const delivery=[];
      const send=async d=>{delivery.push(d.email);return true};
      const reply=replyDraft(priced,"request");
      assert.equal(reply.email,priced.email);
      assert.equal(replyDraft({...priced,emailOptOut:true},"request"),undefined);
      assert.equal(replyDraft({...priced,customerConsent:false},"request"),undefined);
      assert.match(replyDraft({...priced,city:"Montréal",serviceProvince:"QC",statusHistory:null},"request").body,/Bonjour/);
      const payload={kind:"request",id:priced.id,revision:reply.revision};
      assert.equal((await call(leadRoute+"/reply",{method:"POST",body:payload})).status,401);
      await assert.rejects(submitReply({...payload,email:"different@example.invalid"},"demo",send));
      await assert.rejects(submitReply({...payload,revision:"0".repeat(64)},"demo",send));
      assert.equal(await submitReply(payload,"demo",send),true);
      await assert.rejects(submitReply(payload,"other",send));
      assert.deepEqual(delivery,[priced.email]);
      const board=await call(leadRoute+"/market",{staff:true});
      assert.equal(board.data.leads.find(l=>l.id===priced.id).reply.status,"ACCEPTED");
      const pushes=[];
      const sample=async items=>collect({failed:false,loading:false,rows:[]},items,async v=>pushes.push(v));
      await sample([]);await sample(["example"]);await sample(["example"]);
      assert.equal(pushes.length,1);
      assert.equal(pushes[0].url,"/admin/opportunities?view=drafts");
      assert.equal((await call(leadRoute+"/updates")).status,401);
      const updates=async()=>(await call(leadRoute+"/updates",{staff:true})).data.rows;
      const current=await updates();
      assert.ok(current.some(x=>x.unread));
      assert.equal((await call(leadRoute+"/updates",{staff:true,method:"POST",body:{through:current[0].at}})).status,204);
      assert.ok((await updates()).every(x=>!x.unread));
      const fixedPath=(await request("buy",{token:fixedToken,rate:price})).data.pay;
      const balance=(await call("/api/pay-service",{method:"POST",body:{token:fixedPath.split("#")[1]}})).data;
      assert.equal(balance.due,12500);
      assert.deepEqual(await mailPayment(priced.id),{kind:"full",cents:12500,code:"visit",scope:price.scope});
      assert.equal(balance.packageInfo[0].scope,"Adjust door hinges");
      assert.equal(balance.packageInfo[1].scope,"Ajuster les charnières");
      assert.match(balance.packageInfo[0].terms,/labour/);
      assert.equal(balance.deposit,null);
      const order=await prisma.invoice.findFirstOrThrow({where:{quote:{bookingId:priced.id}}});
      const recovery=await prisma.billingNotice.findUniqueOrThrow({where:{id:"auto-"+order.id+"-0"}});
      assert.ok(recovery.nextAt.getTime()>Date.now()+47*3600000);
      const schedules=await prisma.billingNotice.findMany({where:{invoiceId:order.id},orderBy:{nextAt:"asc"}});
      assert.deepEqual(schedules.map(s=>Math.round((+s.nextAt- +s.createdAt)/60000)),[15,180,1440,2880]);
      const centre="/api/admin/recovery";
      assert.equal((await call(centre)).status,401);
      const staffRows=(await call(centre,{staff:true})).data.rows;
      assert.equal(staffRows.find(r=>r.id===order.id).due,12500);
      const help=await call("/api/pay-service",{method:"POST",body:{token:fixedPath.split("#")[1],assistance:"help"}});
      assert.equal(help.data.request,"help");
      const approval=due=>call(centre,{staff:true,method:"POST",body:{id:order.id,due,action:"approve-completion"}});
      assert.equal((await approval(12000)).status,409);
      assert.equal(await ready(prisma,order.quoteId),false);
      assert.equal((await approval(12500)).status,200);
      const delivered=[];
      assert.equal(await processBilling("terms-"+order.id,async(...args)=>{delivered.push(args[2]);return true}),"accepted");
      await processBilling("terms-"+order.id,async()=>{delivered.push("repeat");return true});
      assert.deepEqual(delivered,["approve-completion"]);
      assert.equal((await call("/api/pay-service",{method:"POST",body:{token:fixedPath.split("#")[1],assistance:"stop"}})).data.stopped,true);
      assert.equal((await call(centre,{staff:true,method:"POST",body:{id:order.id,due:12500,action:"resend"}})).status,409);
      assert.equal((await approval(12500)).status,409);
      assert.equal(await ready(prisma,order.quoteId),true);
      assert.equal((await prisma.invoice.findUniqueOrThrow({where:{id:order.id}})).paidCents,0);
      await prisma.billingNotice.update({where:{id:schedules[0].id},data:{nextAt:new Date(0)}});
      assert.equal(await processBilling(schedules[0].id,async()=>{throw Error("unexpected send")}),"skipped");
      await prisma.booking.update({where:{id:priced.id},data:{status:"CANCELLED"}});
      await prisma.billingNotice.update({where:{id:recovery.id},data:{nextAt:new Date(0)}});
      let attempts=0;
      assert.equal(await processBilling(recovery.id,async()=>{attempts++;return true}),"skipped");
      assert.equal(attempts,0);
    }finally{for(const k in env)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k]}
  });
  await t.test("client notifications isolate guest links and customer accounts and deduplicate retries",async()=>{
    const {queueClient,eligible}=await import("../server/client-alerts.ts");
    const b=await prisma.booking.findUniqueOrThrow({where:{id:bookingA.id}});
    const account=await prisma.portalAccount.findFirstOrThrow({where:{customerId:b.customerId}});
    const fake={endpoint:"https://example.invalid/test-only",keys:"{}"};
    const guest=await prisma.clientDevice.create({data:{...fake,id:"guest-a",bookingId:b.id}});
    try{
      assert.equal(await eligible(guest,{...b,id:"other"}),false);
      assert.equal(await eligible({...guest,bookingId:null,accountId:account.id,credentialVersion:account.credentialVersion},b),true);
      assert.equal(await eligible({...guest,bookingId:null,accountId:account.id,credentialVersion:-1},b),false);
      await queueClient(b,"NEW");await queueClient(b,"NEW");
      assert.equal(await prisma.bookingNotice.count({where:{status:{startsWith:"CLIENT_PUSH:guest-a:"}}}),1);
    }finally{
      await prisma.clientDevice.deleteMany({where:{id:guest.id}});
      await prisma.bookingNotice.deleteMany({where:{status:{startsWith:"CLIENT_PUSH:guest-a:"}}});
    }
  });
  await t.test("checkout queues customer and office independently and rechecks before retry",async()=>{
    const {queueMail,handleNotice}=await import("../server/booking-alerts.ts");
    const {emailService}=await import("../server/email.ts");
    const {sendBookingConfirmation,sendAdminNotification}=emailService;
    const previous={...process.env};
    const b=await prisma.booking.create({data:{name:"Synthetic",address:"Fixture",phone:"5145550101",email:"sample@example.invalid",repairType:"door-repair",status:"PENDING"}});
    const seen=[];
    try{
      process.env.NODE_ENV="production";
      process.env.RAILWAY_SERVICE_ID="3f70cb91-a528-4931-80b3-5b2e47839a48";
      emailService.sendBookingConfirmation=async()=>{seen.push("customer");return false};
      emailService.sendAdminNotification=async()=>{seen.push("office");return true};
      await queueMail(b.id);
      await queueMail(b.id);
      const where={bookingId:b.id};
      for(let tries=0;tries<100;tries++){
        if(await prisma.bookingNotice.count({where:{...where,state:"accepted"}})===1&&seen.length>=2)break;
        await new Promise(resolve=>setTimeout(resolve,40));
      }
      assert.equal(await prisma.bookingNotice.count({where}),2);
      assert.deepEqual(seen.sort(),["customer","office"]);
      const retry=await prisma.bookingNotice.findFirstOrThrow({where:{...where,status:"CLIENT_EMAIL"}});
      await prisma.booking.update({where:{id:b.id},data:{status:"CANCELLED"}});
      await prisma.bookingNotice.update({where:{id:retry.id},data:{nextAt:new Date(0)}});
      assert.equal(await handleNotice(retry.id),"skipped");
      assert.equal(seen.length,2);
    }finally{
      Object.assign(emailService,{sendBookingConfirmation,sendAdminNotification});
      for(const k of ["NODE_ENV","RAILWAY_SERVICE_ID"])if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];
      await prisma.bookingNotice.deleteMany({where:{bookingId:b.id}});
      await prisma.booking.delete({where:{id:b.id}});
    }
  });
  await t.test("executive alerts retry only the failed recipient", async()=>{
    const {alertManagers,handleNotice}=await import("../server/booking-alerts.ts");
    const {emailService}=await import("../server/email.ts");
    const prior=emailService.sendExecutiveAlert;
    const previous={...process.env};
    const calls=[];
    assert.equal(await prisma.managementDevice.count(),0);
    emailService.sendExecutiveAlert=async(to,bookingId,key)=>{
      assert.equal(bookingId,bookingA.id);
      calls.push(key);
      return calls.length!==1;
    };
    try{
      process.env.NODE_ENV="production";
      process.env.RAILWAY_SERVICE_ID="3f70cb91-a528-4931-80b3-5b2e47839a48";
      await alertManagers(bookingA.id);
      await alertManagers(bookingA.id);
      assert.equal(calls.length,2);
      const queued=await prisma.bookingNotice.findFirstOrThrow({where:{status:"EXEC_EMAIL",state:"queued",bookingId:bookingA.id}});
      assert.equal(queued.id,calls[0]);
      await prisma.bookingNotice.update({where:{id:queued.id},data:{nextAt:new Date(0)}});
      assert.equal(await handleNotice(queued.id),"accepted");
      assert.equal(calls.length,3);
      assert.equal(calls[2],calls[0]);
    }finally{
      emailService.sendExecutiveAlert=prior;
      for(const k of ["NODE_ENV","RAILWAY_SERVICE_ID"])if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];
      await prisma.bookingNotice.deleteMany({where:{status:"EXEC_EMAIL",bookingId:bookingA.id}});
    }
  });
  await t.test("aging excludes drafts, settled and foreign invoices and splits exact due dates",async()=>{
    const {aging}=await import("../server/account-review.ts");
    const b={currency:"CAD",status:"ISSUED",totalCents:1200,paidCents:100,dueOn:"2030-04-01"};
    const day="2030-04-01";
    for(const [age,band] of [[-1,0],[0,0],[1,1],[30,1],[31,2],[60,2],[61,3]]){
      const dueOn=new Date(Date.parse(day)-age*86400000).toISOString().slice(0,10);
      assert.deepEqual(aging({...b,dueOn},day),{band,cents:1100});
    }
    for(const patch of [{status:"DRAFT"},{status:"PAID"},{status:"VOID"},{currency:"USD"},{paidCents:1300}])assert.equal(aging({...b,...patch},day).cents,0);
  });

  await t.test("account review isolates linked history and calculates the unpaid CAD balance",async()=>{
    const url="/api/admin/account-review";
    const c=await businessRecord("review-test","Review account","Business","review@example.invalid");
    const detail=url+"/"+c.id;
    assert.equal((await call(url)).status,401);
    assert.equal((await call(detail)).status,401);
    const q=await addQuote("review-test-quote",c.id,null,"ACCEPTED","Review quote");
    const invoice=await prisma.invoice.create({data:{number:"INV-REVIEW",quoteId:q.id,customerName:c.name,description:"Private narrative",lines:"[]",subtotalCents:1000,taxLabel:"Test",taxCents:0,totalCents:1000,dueOn:"2001-01-01",status:"PARTIALLY_PAID",paidCents:250,issuedAt:new Date(),createdBy:"staff"}});
    await prisma.invoicePayment.create({data:{invoiceId:invoice.id,method:"TEST",reference:"Private reference",actor:"test",cents:250}});
    const b={name:c.name,phone:"5145550100",address:"Private location",email:c.email,repairType:"door-repair",city:"Montréal"};
    const guest=await prisma.booking.create({data:b});
    const linked=await prisma.booking.create({data:{...b,customerId:c.id}});
    const list=(await call(url,{staff:true})).data;
    const row=list.accounts.find(x=>x.id===c.id);
    assert.equal(row.active,1);
    assert.deepEqual(row.bands,[0,0,0,750]);
    assert.ok(list.unlinked.some(x=>x.id===guest.id));
    const result=(await call(detail,{staff:true})).data;
    assert.deepEqual(result.events.map(x=>x.kind).sort(),["booking","invoice","payment","quote"]);
    assert.equal(result.events.find(x=>x.kind==="booking").id,linked.id);
    assert.equal(result.events.find(x=>x.kind==="invoice").balance,750);
    for(const privateValue of ["Private reference","Private location","Private narrative","review@example.invalid"])assert.ok(!JSON.stringify([list,result]).includes(privateValue));
    assert.equal((await call(url+"/no-such-account",{staff:true})).status,404);
    await prisma.booking.deleteMany({where:{id:{in:[linked.id,guest.id]}}});
  });

  await t.test("visit issues survive rescheduling, guard readiness and stay internal",async()=>{
    const url="/api/admin/visits";
    const {id}=await prisma.booking.create({data:{name:"Issue fixture",phone:"5145550111",address:"Synthetic",email:"test@example.invalid",repairType:"door-repair",status:"CONFIRMED",appointmentTime:"2030-01-02T03:30:00.000Z"}});
    const read=async()=>(await call(url,{staff:true})).data.find(r=>r.id===id);
    const write=async(change,version,staff=true)=>call(url,{method:"POST",staff,body:{id,version:version??(await read()).version,...change}});
    const task={owner:"CTO",due:"2099-01-02",detail:"Check hinge stock"};
    const parts={reason:"parts",task};
    assert.equal((await write(parts,"invalid",false)).status,401);
    for(const field of [{owner:"external"},{detail:" "},{due:"2099-02-31"}])assert.equal((await write({...parts,task:{...task,...field}})).status,400);
    assert.equal((await write({...parts,task:{...task,due:"2000-01-01"}})).status,409);
    const ready={step:"materials",checked:true};
    const first=(await write(ready)).data;
    assert.equal((await write(parts,first.version)).status,200);
    assert.equal((await write(parts,first.version)).status,409);
    assert.equal((await read()).checks.materials,false);
    assert.equal((await write(ready)).status,409);
    assert.equal((await write({reason:"access",task})).status,200);
    await prisma.booking.update({where:{id},data:{appointmentTime:"2030-01-03T03:30:00.000Z"}});
    assert.deepEqual((await read()).followups,{parts:task,access:task});
    for(const reason of ["parts","access"])assert.equal((await write({reason,task:null})).status,200);
    assert.equal((await write(ready)).status,200);
    await prisma.booking.update({where:{id},data:{status:"COMPLETED"}});
    assert.equal((await write(parts)).status,409);
    assert.equal((await write({reason:"return",task})).status,200);
    assert.equal((await write({reason:"return",task:null})).status,200);
    assert.deepEqual((await read()).followups,{});
    assert.equal(await prisma.bookingNotice.count({where:{bookingId:id}}),0);
    assert.equal(await prisma.auditEvent.count({where:{entityType:"VisitChecklist",entityId:id,action:"VISIT_FOLLOWUP_RESOLVED"}}),3);
    await prisma.booking.delete({where:{id}});
  });

  await t.test("visit planner protects handoffs, rescheduling and closeout",async()=>{
    const url="/api/admin/visits";
    assert.equal((await call(url)).status,401);
    const {id}=await prisma.booking.create({data:{name:"Synthetic Visit",phone:"5145550111",address:"Hidden location",email:"test@example.invalid",adminNotes:"Private",city:"Vancouver",serviceProvince:"BC",repairType:"door-repair",status:"CONFIRMED",appointmentTime:"2030-07-02T03:30:00.000Z"}});
    const read=async()=>{const response=await call(url,{staff:true});assert.equal(response.status,200);return response.data.find(r=>r.id===id)};
    const write=(row,step,checked=true)=>call(url,{staff:true,method:"POST",body:{id,version:row.version,step,checked}});
    const row=await read();
    assert.equal(row.zone,"America/Vancouver");
    assert.equal(row.wall,"2030-07-01T20:30");
    for(const field of ["email","phone","adminNotes","address","customerToken"])assert.ok(!(field in row));
    assert.equal((await write(row,"billing")).status,409);
    assert.equal((await write(row,"invalid")).status,400);
    assert.equal((await write(row,"access")).status,200);
    assert.equal((await write(row,"materials")).status,409);
    const saved=await read();
    assert.equal(saved.checks.access,true);
    await prisma.booking.update({where:{id},data:{appointmentTime:"2030-07-03T03:30:00.000Z"}});
    assert.deepEqual((await read()).checks,{});
    assert.equal((await write(saved,"access")).status,409);
    await prisma.booking.update({where:{id},data:{status:"COMPLETED"}});
    assert.equal((await write(await read(),"briefed")).status,409);
    for(const key of ["work","customer","billing"])assert.equal((await write(await read(),key)).status,200);
    assert.deepEqual((await read()).checks,{work:true,customer:true,billing:true});
    assert.equal((await write(await read(),"billing",false)).status,200);
    assert.equal((await read()).checks.billing,false);
    assert.equal(await prisma.bookingNotice.count({where:{bookingId:id}}),0);
    assert.equal(await prisma.auditEvent.count({where:{entityType:"VisitChecklist",entityId:id}}),5);
    await prisma.booking.delete({where:{id}});
  });

  await t.test("local reminders group Monday jobs, respect cancellations and deduplicate per phone",async()=>{
    const now=new Date("2030-01-07T10:00:00Z");
    const v={id:"job1",start:+now+7200000,role:"owner",recipient:"CEO",zone:"America/Toronto"};
    const groups=reminderGroups([v,{...v,id:"job2",start:v.start+86400000},{...v,id:"next",start:v.start+7*86400000}],now);
    assert.equal(groups.find(g=>g.period==="week").count,2);
    assert.equal(groups.find(g=>g.period==="day").count,1);
    assert.equal(groups.find(g=>g.period==="prepare").count,1);
    assert.equal(reminderGroups([{...v,zone:"America/Vancouver"}],now).length,1);
    assert.equal(reminderGroups([v],new Date(+now+16*60000)).length,0);
    const b=await prisma.booking.create({data:{name:"Synthetic reminder",address:"Private",phone:"5145550101",email:"test@example.invalid",status:"CONFIRMED",staffAssigned:"Richard",serviceProvince:"QC",repairType:"door-repair",appointmentTime:new Date(v.start).toISOString(),customerToken:"synthetic-clock",emailOptOut:true}});
    const guest=await prisma.clientDevice.create({data:{id:"clock-guest",bookingId:b.id,endpoint:"https://example.invalid/clock",keys:"{}"}});
    const alerts=[];
    const record=async(d,g)=>{alerts.push(g.period);return true};
    assert.ok((await scheduledVisits(now)).some(x=>x.id===b.id&&x.role==="owner"));
    await runReminders(now,record);await runReminders(now,record);
    assert.deepEqual(alerts.sort(),["day","prepare","week"]);
    await prisma.booking.update({where:{id:b.id},data:{appointmentTime:new Date(v.start+3600000).toISOString()}});
    await runReminders(new Date(+now+3600000),record);
    assert.equal(alerts.length,4);
    const {createHash}=await import("node:crypto");
    const owner=await prisma.admin.create({data:{username:"ampofor55@gmail.com",password:"synthetic-only"}});
    const endpoint="https://example.invalid/owner";
    const stamp=createHash("sha256").update(owner.username+":"+owner.password).digest("hex");
    await prisma.managementDevice.create({data:{endpoint,adminId:owner.id,keys:"{}",stamp}});
    const staff=[];
    const capture=async(d,g)=>{staff.push([d.endpoint,g.role,g.period]);return true};
    await runReminders(new Date(+now+3600000),capture);
    await runReminders(new Date(+now+3600000),capture);
    assert.deepEqual(staff,[[endpoint,"owner","prepare"]]);
    const {reviewReminders}=await import("../server/reminder-review.ts");
    const preview=await reviewReminders(prisma,now);
    for(const role of ["Richard","Client"]) assert.equal(preview.find(r=>r.key.includes(b.id)&&r.alert.role===role).alert.devices,1);
    assert.ok(!JSON.stringify(preview).includes(endpoint));
    await prisma.managementDevice.delete({where:{endpoint}});
    await prisma.admin.delete({where:{id:owner.id}});
    await prisma.booking.update({where:{id:b.id},data:{status:"CANCELLED"}});
    assert.ok(!(await scheduledVisits(now)).some(x=>x.id===b.id));
    await prisma.clientDevice.delete({where:{id:guest.id}});
    await prisma.booking.delete({where:{id:b.id}});
  });
  await t.test("reminder review separates device receipts and protects follow-ups against stale edits",async()=>{
    const url="/api/admin/work-queue?reminders=1";
    assert.equal((await call(url)).status,401);
    const b=await prisma.booking.create({data:{name:"Preview fixture",address:"Private",phone:"5145550101",email:"test@example.invalid",status:"CONFIRMED",staffAssigned:"Richard",serviceProvince:"QC",repairType:"door-repair",appointmentTime:new Date(Date.now()+48*3600000).toISOString(),customerToken:"preview-synthetic"}});
    const log=await prisma.bookingNotice.create({data:{bookingId:b.id,status:"AUTO_PUSH_DAY_owner",state:"accepted",attempts:1,createdAt:new Date(Date.now()-3600000)}});
    const read=async()=> (await call(url,{staff:true})).data.items;
    const rows=await read();
    const visit=rows.find(r=>r.key.includes(b.id)&&r.alert.role==="Richard");
    assert.equal(visit.urgent,true);
    assert.equal(visit.reason,"No registered device");
    assert.ok(visit.alert.slots.some(([type])=>type==="Preparation"));
    assert.ok(!JSON.stringify(rows).includes("preview-synthetic"));
    const key="alert:log:"+log.id;
    assert.equal(rows.find(i=>i.key===key).reason,"No device receipt");
    const save=()=>call("/api/admin/work-queue",{method:"POST",staff:true,body:{key,owner:"CEO",version:null,due:"2099-01-01",done:false}});
    assert.equal((await save()).status,204);
    assert.equal((await save()).status,409);
    await prisma.bookingNotice.update({where:{id:log.id},data:{state:"received"}});
    await prisma.booking.update({where:{id:b.id},data:{status:"CANCELLED"}});
    const updated=await read();
    assert.ok(!updated.some(i=>i.key===visit.key));
    assert.equal(updated.find(i=>i.key===key).urgent,false);
    assert.equal(updated.find(i=>i.key===key).owner,"CEO");
    await prisma.bookingNotice.delete({where:{id:log.id}});
    await prisma.booking.delete({where:{id:b.id}});
  });
  await t.test("payment review checks net entries, deposit boundaries and checkout conflicts",async()=>{
    const {reviewBill}=await import("../server/payment-review.ts");
    const today="2031-01-01";
    const b={status:"PARTIALLY_PAID",totalCents:10000,paidCents:2500,payments:[{cents:3000},{cents:-500}],attempts:[],quote:{depositRequest:{amountCents:4000,dueOn:today}}};
    const r=reviewBill(b,today);
    assert.equal(r.net,2500);
    assert.equal(r.refunds,500);
    assert.equal(r.hasRefund,true);
    assert.deepEqual(r.flags,[]);
    assert.equal(r.deposit.remaining,1500);
    assert.equal(r.deposit.late,false);
    assert.equal(reviewBill(b,"2031-01-02").deposit.late,true);
    assert.equal(reviewBill({...b,paidCents:5000},today).deposit.remaining,0);
    const pending={status:"PENDING",refundedCents:0};
    assert.deepEqual(reviewBill({...b,attempts:[pending,pending]},today).flags,["checkout"]);
    assert.deepEqual(reviewBill({...b,status:"PAID",paidCents:2600},today).flags,["ledger","status"]);
  });
  await t.test("payment review restricts access and hides private provider and payment data",async()=>{
    const url="/api/admin/payment-review";
    assert.equal((await call(url)).status,401);
    const read=async()=>{const result=await call(url,{staff:true});assert.equal(result.status,200);return result.data.rows};
    const c=await businessRecord("review-pay","Review billing","Individual","payment-review@example.invalid");
    const q=await addQuote("review-pay-q",c.id,null,"ACCEPTED","Synthetic");
    const i=await prisma.invoice.create({data:{number:"INV-TEST-REVIEW",quoteId:q.id,customerName:c.name,description:"Private text",lines:"[]",subtotalCents:1000,taxLabel:"Test",taxCents:100,totalCents:1100,dueOn:"2099-01-01",createdBy:"test-staff"}});
    assert.ok(!(await read()).some(r=>r.id===i.id));
    await prisma.invoice.update({where:{id:i.id},data:{status:"ISSUED",issuedAt:new Date()}});
    await prisma.quotationDeposit.create({data:{quoteId:q.id,amountCents:300,dueOn:"2001-01-01",agreedTermsReference:"PRIVATE-REFERENCE",createdBy:"test-staff"}});
    await prisma.billingNotice.create({data:{id:"private-notice",invoiceId:i.id,kind:"Invoice",state:"failed",attempts:5}});
    await prisma.paymentAttempt.create({data:{invoiceId:i.id,provider:"STRIPE",requestKey:"private-key",checkoutSessionId:"private-checkout",cents:300}});
    const row=(await read()).find(r=>r.id===i.id);
    assert.equal(row.deposit.late,true);
    assert.equal(row.pending,1);
    assert.equal(row.notices[0].state,"failed");
    assert.equal(row.notices[0].attempts,5);
    assert.doesNotMatch(JSON.stringify(row),/private|example.invalid|test-staff/i);
    await prisma.billingNotice.delete({where:{id:"private-notice"}});
    await prisma.paymentAttempt.deleteMany({where:{invoiceId:i.id}});
    await prisma.quotationDeposit.delete({where:{quoteId:q.id}});
    await prisma.invoice.delete({where:{id:i.id}});
  });
  await t.test("pipeline dates include today and day seven but never expire accepted work",async()=>{
    const {quoteStage}=await import("../server/work-queue.ts");
    const today="2030-12-28";
    for(const [status,expiry,expected] of [["SENT","2030-12-27","expired"],["DRAFT","2030-12-28","draft"],["SENT",today,"expiring"],["SENT","2031-01-04","expiring"],["SENT","2031-01-05","sent"],["EXPIRED","2031-01-05","expired"],["ACCEPTED","2020-01-01","accepted"]])
      assert.equal(quoteStage(status,expiry,today,false),expected);
  });
  await t.test("pipeline preserves assignments, guards manual prices and retires invoiced quotes",async()=>{
    const url="/api/admin/work-queue";
    const read=async()=> (await call(url,{staff:true})).data.items;
    const c=await businessRecord("pipeline-test","Pipeline fixture","Individual","pipeline@example.invalid");
    const b=await prisma.booking.create({data:{name:c.name,email:c.email,address:"Private street",phone:"5145550100",repairType:"door-repair",createdAt:new Date(Date.now()-90000000)}});
    const intake=async()=> (await read()).find(r=>r.key==="intake:"+b.id);
    const guest=await intake();
    assert.equal(guest.stage,"intake");
    assert.equal(guest.urgent,true);
    assert.equal(guest.createQuote,undefined);
    assert.ok(!JSON.stringify(guest).includes(c.email));
    await prisma.booking.update({where:{id:b.id},data:{customerId:c.id,quoteAmount:"150"}});
    assert.equal((await intake()).createQuote,undefined);
    await prisma.booking.update({where:{id:b.id},data:{quoteAmount:null}});
    assert.equal((await intake()).createQuote,"/admin/commercial#newQuote/"+c.id+"/"+b.id+"/");
    const body={key:guest.key,owner:"CTO",version:null,done:false,due:"2099-01-01"};
    const write=()=>call(url,{staff:true,method:"POST",body});
    assert.equal((await write()).status,204);
    assert.equal((await intake()).owner,"CTO");
    const q=await addQuote("pipeline-q",c.id,b.id,"SENT","Synthetic repair");
    assert.equal(await intake(),undefined);
    assert.equal((await write()).status,409);
    const quote=async()=> (await read()).find(r=>r.key.startsWith("quote:"+q.id+":"));
    assert.equal((await quote()).stage,"sent");
    await prisma.quotation.update({where:{id:q.id},data:{status:"ACCEPTED"}});
    assert.equal((await quote()).stage,"accepted");
    await prisma.booking.update({where:{id:b.id},data:{status:"COMPLETED"}});
    assert.equal((await quote()).stage,"completed");
    const draft=await call("/api/admin/commercial/invoices",{staff:true,method:"POST",body:{quoteId:q.id,dueOn:"2099-01-01"}});
    assert.equal(draft.status,200);
    assert.equal(await quote(),undefined);
    assert.equal(await prisma.bookingNotice.count({where:{bookingId:b.id}}),0);
  });
  await t.test("work queue restricts access and prevents stale follow-up edits across all three areas",async()=>{
    const url="/api/admin/work-queue";
    assert.equal((await call(url)).status,401);
    const write=body=>call(url,{method:"POST",staff:true,body});
    const read=async()=>{const result=await call(url,{staff:true});assert.equal(result.status,200);return result.data};
    const customer=await businessRecord("queue-client","Queue office","Business","queue-office@example.invalid");
    const tech=await prisma.technician.create({data:{name:"Queue tech",city:"Laval",province:"QC",phone:"5145550101",email:"queue-team@example.invalid",experience:"Assembly",notes:"hidden queue notes"}});
    const before=await read();
    const quote=await addQuote("queue-quote",customer.id,null,"ACCEPTED","Queue quote");
    const draft=await call("/api/admin/commercial/invoices",{staff:true,method:"POST",body:{quoteId:quote.id,dueOn:"2099-01-01"}});
    assert.equal(draft.status,200);
    assert.equal((await read()).outstanding,before.outstanding);
    const bill=await prisma.invoice.update({where:{id:draft.data.id},data:{status:"PARTIALLY_PAID",paidCents:10,dueOn:"2001-01-01"}});
    const list=await read();
    assert.equal(list.outstanding,before.outstanding+bill.totalCents-10);
    assert.equal(list.overdue,before.overdue+bill.totalCents-10);
    assert.ok(list.items.some(r=>r.key==="business:"+customer.id));
    assert.ok(list.items.some(r=>r.key==="tech:"+tech.id&&r.reason.includes("Portal inactive")));
    assert.ok(!JSON.stringify(list).includes("hidden queue notes"));
    const row=list.items.find(r=>r.key==="invoice:"+bill.id+":balance");
    assert.ok(row.urgent);
    const payload={key:row.key,version:null,due:list.today,owner:"CEO",done:false};
    assert.equal((await write({...payload,owner:"Guest"})).status,400);
    assert.equal((await write({...payload,key:"unrelated"})).status,409);
    assert.equal((await write(payload)).status,204);
    assert.equal((await write({...payload,owner:"CTO"})).status,409);
    const updated=(await read()).items.find(r=>r.key===row.key);
    assert.equal(updated.owner,"CEO");
    assert.equal((await write({...payload,version:updated.version,done:true})).status,204);
    assert.equal((await read()).overdue,list.overdue);
    await prisma.invoice.update({where:{id:bill.id},data:{status:"PAID",paidCents:bill.totalCents}});
    assert.equal((await read()).outstanding,before.outstanding);
    assert.ok(!(await read()).items.some(r=>r.key===row.key));
    await prisma.invoice.delete({where:{id:bill.id}});
    await prisma.quotation.delete({where:{id:quote.id}});
    await prisma.customer.delete({where:{id:customer.id}});
    await prisma.technician.delete({where:{id:tech.id}});
  });
  await t.test("guest invoice requires an approved destination and sends once without a portal",async()=>{
    const address="phoneguest@example.invalid";
    const customer=await businessRecord("phone-guest","Phone guest","Individual",address);
    const quote=await addQuote("phone-guest-quote",customer.id,null,"ACCEPTED","Repair");
    const path="/api/admin/commercial/invoices";
    const draft=await call(path,{staff:true,method:"POST",body:{quoteId:quote.id,dueOn:"2099-01-01"}});
    assert.equal(draft.status,200);
    const env={NODE_ENV:"production",RAILWAY_SERVICE_ID:"3f70cb91-a528-4931-80b3-5b2e47839a48",RAILWAY_ENVIRONMENT_ID:"29134135-d1e0-4cc7-a9c2-3d376c692b74",FMD_STRIPE_LIVE:JSON.stringify({key:"rk_live_"+"x".repeat(30),signing:"whsec_"+"a".repeat(24)})};
    const previous={...process.env};
    Object.assign(process.env,env);
    try{
      const issue=guestEmail=>call(path+"/"+draft.data.id+"/issue",{staff:true,method:"POST",body:{prepay:true,guestEmail}});
      assert.equal((await issue("wrong@example.invalid")).status,409);
      assert.equal((await issue(address)).status,204);
      let sent=0;
      const send=async(to,id,kind,num,amount,org,link,guest)=>{
        assert.equal(to,address);assert.equal(guest,true);assert.match(link,/^\/api\/pay-service#/);sent++;return true;
      };
      const key="issue-"+draft.data.id;
      assert.equal(await processBilling(key,send),"accepted");
      await processBilling(key,send);
      assert.equal(sent,1);
    }finally{
      for(const k in env)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];
      await prisma.billingNotice.deleteMany({where:{invoiceId:draft.data.id}});
      await prisma.invoice.delete({where:{id:draft.data.id}});
    }
  });
  await t.test("business centre protects cash totals, tasks and billing retries", async()=>{
    const path="/api/admin/operations";
    const post=body=>call(path,{staff:true,method:"POST",body});
    assert.equal((await call(path)).status,401);
    for(const adminId of ["synthetic-staff","other-manager"]) await prisma.session.create({data:{sid:adminId,data:JSON.stringify({adminId}),expiresAt:new Date(Date.now()+90000)}});
    await prisma.session.create({data:{sid:"private-test-session",data:JSON.stringify({adminId:"synthetic-staff"}),expiresAt:new Date(Date.now()+90000)}});
    const {sessions,insights}=(await call(path,{staff:true})).data;
    assert.equal(sessions.length,2);
    assert.ok(!JSON.stringify(sessions).includes("private-test-session"));
    assert.ok(insights.requests>=1);
    const revoke={action:"revokeSession",key:sessions[0].key};
    assert.equal((await post(revoke)).status,204);
    assert.equal((await post(revoke)).status,409);
    assert.equal((await post({action:"signOutOthers"})).status,204);
    assert.equal(await prisma.session.count({where:{sid:"synthetic-staff"}}),0);
    assert.equal(await prisma.session.count({where:{sid:"other-manager"}}),1);
    const failed = await prisma.bookingNotice.create({data:{bookingId:"synthetic-removed",status:"CONFIRMED",state:"failed",attempts:5}});
    const retry={action:"retryBooking",id:failed.id};
    assert.equal((await post(retry)).status,204);
    assert.equal((await prisma.bookingNotice.findUniqueOrThrow({where:{id:failed.id}})).state,"queued");
    assert.notEqual((await post(retry)).status,204);
    const automation=base+"/api/automation/operations";
    assert.equal((await fetch(automation)).status,404);
    process.env.FMD_N8N_REPORT_KEY="S".repeat(48);
    try{
      assert.equal((await fetch(automation,{headers:{"X-FMD-Report":"T".repeat(48)}})).status,404);
      const stats=await (await fetch(automation,{headers:{"X-FMD-Report":process.env.FMD_N8N_REPORT_KEY}})).json();
      assert.deepEqual(Object.keys(stats).sort(),["checkedAt","failedEmails","lateTasks","overdue","pending"]);
    }finally{delete process.env.FMD_N8N_REPORT_KEY}
    assert.equal((await post({action:"assign",owner:"OTHER",title:"Review",due:"2027-01-01"})).status,400);
    assert.equal((await post({action:"assign",owner:"CTO",title:"Review",due:"2027-01-01"})).status,204);
    const report=await call(path,{staff:true});
    assert.equal(report.status,200);
    assert.ok(report.data.ledger.some(p=>p.cents===200));
    assert.ok(report.data.ledger.every(p=>p.method!=="SYNTHETIC"));
    const task=report.data.tasks[0];
    assert.equal(task.owner,"CTO");
    const toggle={action:"toggle",id:task.id,done:true};
    assert.equal((await post(toggle)).status,204);
    assert.equal((await post(toggle)).status,409);
    assert.equal((await post({action:"remind",id:"invoice-business-a"})).status,409);
    const old=await prisma.organization.findUniqueOrThrow({where:{customerId:businessA.id}});
    const membership=await prisma.organizationMembership.findFirstOrThrow({where:{organizationId:old.id,status:"ACTIVE",role:{in:["ORG_ADMIN","BILLING"]}},include:{account:true}});
    await prisma.organization.update({where:{id:old.id},data:{email:membership.account.email}});
    const job=await prisma.billingNotice.create({data:{id:"demo",invoiceId:"invoice-business-a",kind:"Invoice"}});
    let sent=0;
    const send=async(to,id,kind,num,cents)=>{assert.equal(cents,850);assert.equal(to,membership.account.email);sent++;return true};
    assert.equal(await processBilling(job.id,send),"accepted");
    await processBilling(job.id,send);
    assert.equal(sent,1);
    await prisma.organization.update({where:{id:old.id},data:{email:"unlinked@example.invalid"}});
    await prisma.billingNotice.create({data:{id:"skip",invoiceId:"invoice-business-a",kind:"Invoice"}});
    assert.equal(await processBilling("skip",send),"skipped");
    assert.equal(sent,1);
    await prisma.organization.update({where:{id:old.id},data:{email:old.email}});
  });
  await t.test("management approves collected labour once and refunds suspend the split", async()=>{
    const path="/api/admin/earnings";
    assert.equal((await call(path)).status,401);
    const q=await addQuote("earn-quote",individualA.id,null,"ACCEPTED","Labour");
    const j=await prisma.job.create({data:{reference:"earn-demo",quoteId:q.id,agreement:"{}",category:"MAINTENANCE",province:"QC",city:"MONTREAL",location:"test",description:"test",status:"COMPLETED",technicianId:technicianA.id}});
    const sign=cookie=>call("/api/portal/jobs/"+j.id+"/receipt",{method:"POST",cookie,body:{signature:"Synthetic customer",confirmed:true,comment:"All done",rating:5}});
    assert.notEqual((await sign(techCookie)).status,204);
    assert.equal((await sign(customerCookie)).status,204);
    assert.equal((await sign(customerCookie)).status,409);
    const report=(await call("/api/admin/operations",{staff:true})).data;
    assert.equal(report.feedback[0].rating,5);
    assert.equal(report.feedback[0].signature,undefined);
    const i=await prisma.invoice.create({data:{number:"INV-EARN",quoteId:q.id,customerName:"Demo",description:"test",lines:JSON.stringify([{kind:"Labour",quantity:1,unitCents:9000}]),subtotalCents:9000,taxLabel:"Test",taxCents:1000,totalCents:10000,dueOn:"2026-12-10",status:"PAID",issuedAt:new Date(),paidCents:10000,createdBy:"staff"}});
    const read=async()=> (await call(path,{staff:true})).data.find(r=>r.id===j.id);
    assert.equal(await read(),undefined);
    await prisma.invoicePayment.create({data:{invoiceId:i.id,method:"STRIPE",reference:"pi_fake01",actor:"staff",cents:10000}});
    const row=await read();
    const approve=labour=>call(path,{method:"POST",staff:true,body:{id:j.id,token:row.token,labour,percent:20,agreed:true}});
    assert.equal((await approve(10000)).status,409);
    assert.equal((await approve(8000)).status,204);
    assert.equal((await approve(8000)).status,409);
    assert.equal((await read()).approved.fee,1600);
    assert.equal((await read()).approved.technician,6400);
    const bank=(cents=6400,reference="DEMO-000001",staff=true)=>call(path+"/bank",{method:"POST",staff,body:{id:j.id,token:row.token,cents,reference,confirmed:true}});
    assert.equal((await bank()).status,409);
    assert.equal((await bank(6400,"DEMO-000001",false)).status,401);
    const release=(token=row.token)=>call(path+"/approval",{method:"POST",staff:true,body:{id:j.id,token,confirmed:true}});
    assert.equal((await release("0".repeat(64))).status,409);
    assert.equal((await release()).status,204);
    assert.equal((await release()).status,409);
    assert.equal((await read()).payoutApproved,true);
    const {technicianStatement}=await import("../server/earnings.ts");
    assert.equal((await technicianStatement(technicianA.id))[0].approved.technician,6400);
    assert.equal((await technicianStatement(technicianB.id)).length,0);
    assert.equal((await bank(6401)).status,409);
    assert.equal((await bank(6400,"abc")).status,400);
    assert.equal((await bank()).status,204);
    assert.equal((await bank(6400,"DIFFERENT")).status,409);
    assert.equal((await read()).settledBy,"bank");
    assert.equal((await read()).reconciled,true);
    const paid=(await technicianStatement(technicianA.id))[0];
    assert.ok(paid.settledOn && paid.releaseOn && paid.approvedOn);
    assert.ok(!JSON.stringify(paid).includes("DEMO-000001"));
    assert.equal(paid.approved.technicianId,undefined);
    assert.equal(paid.approved.invoiceId,undefined);
    await prisma.invoice.update({where:{id:i.id},data:{lines:JSON.stringify([{kind:"Labour",quantity:1,unitCents:8500},{kind:"Material",quantity:1,unitCents:500}])}});
    const held=await read();
    assert.equal(held.review,true);
    assert.equal(held.approved,null);
    assert.equal((await call(path,{method:"POST",staff:true,body:{id:j.id,token:held.token,labour:8000,percent:20,agreed:true}})).status,409);
    assert.equal((await technicianStatement(technicianA.id))[0].reconciled,false);
    await prisma.invoice.update({where:{id:i.id},data:{paidCents:5000,status:"PARTIALLY_PAID"}});
    assert.equal((await read()).payoutApproved,false);
    assert.equal((await release()).status,409);
    assert.equal((await read()).review,true);
    assert.equal((await read()).approved,null);
  });
  await t.test("loyalty milestones, referral privacy, approval and active membership priority",async()=>{
    const path="/api/portal/rewards",admin="/api/admin/portal/rewards";
    const read=async()=> (await call(path,{cookie:customerCookie})).data;
    const claim=(kind,booking)=>call(path,{cookie:customerCookie,method:"POST",body:{kind,index:1,booking}});
    const decide=(id,state,reply="")=>call(admin,{staff:true,method:"POST",body:{id,state,reply}});
    assert.equal((await call(admin,{cookie:customerCookie})).status,401);
    assert.equal((await call(path)).status,401);
    assert.equal((await call(path,{cookie:techCookie})).status,409);
    const initial=await read();
    assert.equal((await claim("referral")).status,409);
    const friend=await businessRecord("friend-reward","Private friend","Individual","private-friend@example.invalid");
    await prisma.customer.update({where:{id:friend.id},data:{phone:"5145550099"}});
    const booking=async(c,phone)=>prisma.booking.create({data:{customerId:c.id,name:c.name,email:c.email,address:"Private",phone,status:"PENDING",repairType:"door-repair",message:"[Code: "+initial.code+"] Fix please"}});
    const b=await booking(friend,"5145550099"),self=await booking(individualA,individualA.phone);
    const paid=async(id,c,bookingId)=>{
      const q=await addQuote(id,c.id,bookingId,"ACCEPTED","Reward fixture");
      await prisma.job.create({data:{reference:id,quoteId:q.id,agreement:"{}",category:"MAINTENANCE",province:"QC",city:"MONTREAL",location:"test",description:"test",status:"COMPLETED",completedAt:new Date()}});
      return prisma.invoice.create({data:{number:"INV-"+id,quoteId:q.id,customerName:c.name,description:"test",lines:"[]",subtotalCents:1100,taxLabel:"Test",taxCents:0,totalCents:1100,dueOn:"2099-01-01",status:"PAID",issuedAt:new Date(),paidCents:1100,createdBy:"staff",payments:{create:{method:"CASH",reference:id,actor:"staff",cents:1100}}}});
    };
    const invoice=await paid("referral-paid",friend,b.id);
    for(let i=0;i<3;i++)await paid("loyal-"+i,individualA,i?null:self.id);
    const after=await read();
    assert.equal(after.referred,1);
    assert.equal(after.available,1000);
    const {applyQuote}=await import("../server/benefits.ts");
    const priceQuote=async(id,notes="")=>{
      await prisma.quotation.create({data:{id,customerId:individualA.id,expiresOn:"2099-01-01",notes,status:"SENT",description:"Synthetic service",taxLabel:"",taxCents:0,subtotalCents:17900,totalCents:17900,lines:{create:[{position:0,kind:"Labour",description:"Labour",quantity:3,unitCents:5300},{position:1,kind:"Material",description:"Parts",quantity:1,unitCents:2000}]}}});
      await prisma.$transaction(tx=>applyQuote(tx,id));
      const saved=await prisma.quotation.findUniqueOrThrow({where:{id},include:{lines:true}});
      assert.equal(saved.lines.reduce((n,l)=>n+l.quantity*l.unitCents,0),saved.totalCents);
      assert.equal(saved.lines.find(l=>l.kind==="Material").unitCents,2000);
      return saved.totalCents;
    };
    assert.equal(await priceQuote("auto-referral"),16900);
    assert.equal((await read()).available,0);
    assert.equal(await priceQuote("auto-duplicate"),17900);
    await prisma.quotation.update({where:{id:"auto-referral"},data:{status:"DECLINED"}});
    assert.equal((await read()).available,1000);
    assert.equal(await priceQuote("auto-referral-again"),16900);
    assert.equal(after.count,initial.count+3);
    assert.ok(!JSON.stringify(after).includes(friend.email));
    assert.equal((await claim("loyalty")).status,201);
    assert.equal((await claim("loyalty")).status,409);
    assert.equal((await claim("referral")).status,201);
    const claims=(await read()).claims;
    const loyalty=claims.find(c=>c.kind==="loyalty").id;
    assert.equal((await decide(loyalty,"completed","Not yet")).status,409);
    assert.equal((await decide(loyalty,"approved")).status,204);
    assert.equal((await decide(loyalty,"completed","Review the door alignment.")).status,204);
    assert.equal((await decide(loyalty,"declined","Too late")).status,409);
    assert.equal((await read()).claims.find(c=>c.id===loyalty).reply,"Review the door alignment.");
    await prisma.invoice.update({where:{id:invoice.id},data:{paidCents:0,status:"ISSUED"}});
    assert.equal((await read()).referred,0);
    assert.equal((await read()).reversed,1000);
    assert.equal((await decide(claims.find(c=>c.kind==="referral").id,"approved")).status,409);
    const plan=await prisma.planMembership.create({data:{owner:individualA.id,slot:individualA.id,tier:"premium",cycle:"month",cents:3999,revision:"test",state:"active",renews:Math.floor(Date.now()/1000)+3600}});
    assert.equal((await read()).member.tier,"premium");
    assert.equal(await priceQuote("auto-member"),16310);
    assert.equal(await priceQuote("manual-member","[manual-discount]"),17900);
    const route="/api/admin/earnings/benefits";
    assert.equal((await call(route,{cookie:customerCookie})).status,401);
    const rules=(await call(route,{staff:true})).data.rules;
    assert.equal(rules.commission,20);
    assert.equal((await call(route+"/connect",{cookie:customerCookie})).status,401);
    assert.equal((await call(route+"/connect",{staff:true})).data.platform,"missing");
    assert.equal((await call("/api/portal/connect/status",{cookie:customerCookie})).status,409);
    assert.equal((await call("/api/portal/connect/status",{cookie:techCookie})).data.state,"missing");
    const update=body=>call(route,{staff:true,method:"POST",body});
    assert.equal((await update({...rules,credit:-1})).status,400);
    assert.equal((await update({...rules,credit:1500})).status,204);
    assert.equal((await update(rules)).status,409);
    assert.equal((await read()).reversed,1000);
    assert.equal((await claim("priority",b.id)).status,409);
    assert.equal((await claim("priority",self.id)).status,201);
    assert.equal((await claim("priority",self.id)).status,409);
    await prisma.planMembership.update({where:{id:plan.id},data:{renews:1}});
    assert.equal((await read()).member,null);
    assert.equal((await decide((await read()).claims.find(r=>r.kind==="priority").id,"approved")).status,409);
  });
  await t.test("technicians can block and reopen a day",async()=>{
    const start=new Date(Date.now()+230*86400000).toISOString(),end=new Date(Date.parse(start)+86400000).toISOString();
    const change=(cookie,block)=>call("/api/portal/days-off",{method:"POST",cookie,body:{start,end,block}});
    assert.equal((await change(customerCookie,true)).status,409);
    assert.equal((await change(techCookie,true)).status,200);
    const dashboard=(await call("/api/portal/dashboard",{cookie:techCookie})).data;
    assert.ok(dashboard.daysOff.some(r=>r.start===start));
    assert.ok(dashboard.rating.count>0);
    assert.equal((await change(techCookie,false)).status,200);
  });
  await t.test("executive tools protect enrollment, reject replay and scope offers",async()=>{
    const endpoint="/api/admin/command";
    assert.notEqual((await call(endpoint)).status,200);
    const report=await call(endpoint,{staff:true});
    assert.equal(report.status,200);
    assert.ok(Array.isArray(report.data.referrals));
    const offer=()=>call(endpoint+"/offers",{method:"POST",staff:true,body:{code:"DEMO10",percent:10,expires:"2099-12-01"}});
    assert.equal((await offer()).status,201);
    assert.equal((await offer()).status,409);
    const promo=endpoint+"/offers/DEMO10";
    assert.notEqual((await call(promo)).status,200);
    assert.equal((await call(promo,{staff:true})).data.percent,10);
    assert.equal((await call(endpoint+"/offers/MISSING",{staff:true})).status,404);
    const password="Synthetic-Test-only-491";
    const {hashPassword}=await import("../server/auth.ts");
    const id="synthetic-staff";
    await prisma.admin.create({data:{id,username:"example@example.test",password:await hashPassword(password)}});
    const setup=(body,cookie)=>call("/api/admin/authenticator",{method:"POST",staff:true,body,cookie});
    assert.equal((await setup({password:"wrong"})).status,403);
    const start=await setup({password});
    assert.equal(start.status,200);
    const {secret,challenge}=start.data;
    const code=totp(secret,Math.floor(Date.now()/30000));
    const enabled=await setup({password,challenge,code},start.cookie);
    assert.equal(enabled.status,200);
    assert.equal(await secondFactor(id,code),false);
    assert.equal(await secondFactor(id,""),false);
    assert.equal(await secondFactor(id,enabled.data.recovery[0]),true);
    assert.equal(await secondFactor(id,enabled.data.recovery[0]),false);
  });
  await t.test("personal properties are scoped and validated",async()=>{
    const add=(cookie,province="ON")=>call("/api/portal/properties",{method:"POST",cookie,body:{label:"Home",address:"99 Sample Road",city:"Toronto",province,postalCode:"M5V 2T6"}});
    assert.equal((await add(techCookie)).status,409);
    assert.equal((await add(customerCookie,"BC")).status,400);
    assert.equal((await add(customerCookie)).status,201);
    assert.equal((await add(customerCookie)).status,409);
  });
  await t.test("verified Stripe payment settles once and leaves incorrect attempts untouched", async () => {
    const { reconcileStripeTestRefund, settleVerifiedStripeCheckout } = await import("../server/stripe-test-settlement.ts");
    const attempt = await prisma.paymentAttempt.create({ data: {
      invoiceId: "invoice-business-a", requestKey: "synthetic-stripe-settlement",
      provider: "STRIPE_TEST", cents: 400, checkoutSessionId: "cs_test_Settlement",
    } });
    const event = { eventId: "evt_Settlement", attemptId: attempt.id, sessionId: "cs_test_Settlement", paymentIntentId: "pi_Settlement", cents: 400, kind: "SUCCEEDED" };
    await assert.rejects(settleVerifiedStripeCheckout({ ...event, cents: 399 }), /does not match/);
    const path = base + "/api/payments/stripe-test/events";
    assert.equal((await fetch(path, { method: "POST" })).status, 404);
    process.env.STAGING_MODE = "true";
    process.env.FMD_STRIPE_TEST_ENABLED = "true";
    process.env.FMD_STRIPE_TEST_WEBHOOK_SECRET = "whsec_synthetic_fixture_secret";
    try {
      const body = JSON.stringify({
        id: event.eventId, type: "checkout.session.completed", livemode: false,
        data: { object: { id: event.sessionId, object: "checkout.session", livemode: false, currency: "cad", amount_total: event.cents, client_reference_id: event.attemptId, payment_status: "paid", payment_intent: event.paymentIntentId } },
      });
      const timestamp = Math.floor(Date.now() / 1000);
      const digest = createHmac("sha256", process.env.FMD_STRIPE_TEST_WEBHOOK_SECRET).update(timestamp + "." + body).digest("hex");
      const headers = { "content-type": "application/json", "stripe-signature": "t=" + timestamp + ",v1=" + digest };
      assert.equal((await fetch(path, { method: "POST", headers, body: body + " " })).status, 400);
      assert.equal((await fetch(path, { method: "POST", headers, body })).status, 204);
      assert.equal((await fetch(path, { method: "POST", headers, body })).status, 204);
    } finally {
      delete process.env.STAGING_MODE;
      delete process.env.FMD_STRIPE_TEST_ENABLED;
      delete process.env.FMD_STRIPE_TEST_WEBHOOK_SECRET;
    }
    assert.equal(await settleVerifiedStripeCheckout(event), "duplicate");
    assert.equal(await settleVerifiedStripeCheckout({ ...event, eventId: "evt_AnotherDelivery" }), "already-settled");
    assert.equal(await settleVerifiedStripeCheckout({ ...event, eventId: "evt_LateExpiry", kind: "EXPIRED", paymentIntentId: null }), "already-settled");
    assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { id: "invoice-business-a" } })).paidCents, 650);
    assert.equal(await prisma.invoicePayment.count({ where: { method: "STRIPE_TEST", reference: "pi_Settlement" } }), 1);
    const refund = { eventId: "evt_Refund", kind: "REFUND", paymentIntentId: "pi_Settlement", cents: 400, cumulativeRefundCents: 150 };
    await reconcileStripeTestRefund(refund);
    await reconcileStripeTestRefund(refund);
    await reconcileStripeTestRefund({ ...refund, eventId: "evt_StaleRefund", cumulativeRefundCents: 50 });
    assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { id: "invoice-business-a" } })).paidCents, 500);
    assert.equal(await prisma.invoicePayment.count({ where: { method: "STRIPE_TEST_REFUND" } }), 1);
  });

  await t.test("password recovery is enumerating-safe, one-time, expiring and revokes existing sessions", async () => {
    const unknown = await call("/api/portal/auth/recovery", { method: "POST", body: { email: "unknown@example.invalid" } });
    const requested = await call("/api/portal/auth/recovery", { method: "POST", body: { email: customerEmail } });
    assert.equal(unknown.status, 202);
    assert.deepEqual(requested.data, unknown.data, "unknown and eligible addresses receive the same response");
    const recoveryUrl = recoveryLinks.get(customerEmail);
    assert.ok(recoveryUrl);
    const token = new URL(recoveryUrl).hash.slice(1);
    const customerAccount = await prisma.portalAccount.findUniqueOrThrow({ where: { email: customerEmail } });
    const resetRecord = await prisma.portalPasswordReset.findFirstOrThrow({ where: { accountId: customerAccount.id } });
    assert.notEqual(resetRecord.tokenHash, token, "only a hash of the bearer recovery token is stored");
    assert.ok(resetRecord.expiresAt.getTime() - Date.now() <= 30 * 60 * 1000);

    const changed = await call("/api/portal/auth/recovery/complete", { method: "POST", body: { token, password: "Portal-Recovered-2026!Secure" } });
    assert.equal(changed.status, 204);
    assert.equal((await call("/api/portal/me", { cookie: customerCookie })).status, 401, "existing sessions fail after credential version changes");
    assert.equal((await call("/api/portal/auth/login", { method: "POST", body: { email: customerEmail, password: "Portal-User-2026!Secure" } })).status, 401);
    const fresh=await call("/api/portal/auth/login",{method:"POST",body:{email:customerEmail,password:"Portal-Recovered-2026!Secure"}});
    assert.equal(fresh.status,200);
    const change=currentPassword=>call("/api/portal/change-password",{cookie:fresh.cookie,method:"POST",body:{currentPassword,newPassword:"Replacement-2026!Secure"}});
    assert.equal((await change("incorrect")).status,401);
    assert.equal((await change("Portal-Recovered-2026!Secure")).status,200);
    assert.equal((await call("/api/portal/me",{cookie:fresh.cookie})).status,200);
    assert.equal((await call("/api/portal/auth/recovery/complete", { method: "POST", body: { token, password: "Portal-Recovered-2026!Secure" } })).status, 409, "recovery tokens are single-use");

    await call("/api/portal/auth/recovery", { method: "POST", body: { email: customerEmail } });
    const expiredToken = new URL(recoveryLinks.get(customerEmail)).hash.slice(1);
    const expiredRecord = await prisma.portalPasswordReset.findFirstOrThrow({ where: { accountId: customerAccount.id }, orderBy: { createdAt: "desc" } });
    await prisma.portalPasswordReset.update({ where: { id: expiredRecord.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await call("/api/portal/auth/recovery/complete", { method: "POST", body: { token: expiredToken, password: "Portal-Another-2026!Secure" } })).status, 409, "expired recovery tokens cannot change credentials");
  });
});
