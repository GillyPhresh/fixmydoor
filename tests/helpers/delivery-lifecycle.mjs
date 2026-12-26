import assert from "node:assert/strict";
import sharp from "sharp";
import bcrypt from "bcrypt";
export async function verifyDelivery(call, endpoint, baseline, quoteInput, prisma) {
  const request = (path, method, body) =>
    call("/delivery" + path, method, body);
  async function check(response, code) {
    const r = await response;
    assert.equal(r.status, code);
    return r;
  }
  async function json(response, code = 200) {
    return (await check(response, code)).json();
  }
  for (const path of ["/technicians", "/jobs"]) {
    await check(fetch(endpoint + "/delivery" + path), 401);
  }
  const techData = {
    name: "Synthetic Technician",
    phone: "5145550101",
    email: "tech@example.invalid",
    province: "QC",
    city: "Montréal",
    baseFsa: "H2X",
    serviceRadiusKm: 50,
    available: true,
    experience: "Assembly",
    notes: "PRIVATE TECH",
  };
  const tech = await json(request("/technicians", "POST", techData), 201),
    technicianId = tech.id;
  assert.equal(tech.status, "APPLICANT");
  const review = status =>
    request("/technicians/" + tech.id + "/review", "POST", { status });
  const coverage = { city: tech.city, province: "QC", category: "ASSEMBLY" };
  const create = (quoteId, category = coverage.category) =>
    request("/jobs", "POST", {
      ...coverage,
      category,
      quoteId,
      location: "Synthetic location",
      internalNotes: "PRIVATE JOB",
    });
  const job = await json(create(baseline.id));
  assert.equal((await json(create(baseline.id))).id, job.id);
  assert.equal(JSON.parse(job.agreement).totalCents, 3703);
  assert.ok(job.reference.startsWith("FMD-"));
  const action = (j, version, status, extra = {}) =>
    request("/jobs/" + j.id + "/actions", "POST", {
      version,
      status,
      ...extra,
    });
  await check(action(job, 1, "COMPLETED"), 409);
  await check(action(job, 1, "READY"), 204);
  await check(action(job, 2, "ASSIGNED", { technicianId }), 409);
  await check(review("APPROVED"), 409);
  await check(review("PENDING_VERIFICATION"), 204);
  await check(review("APPROVED"), 204);
  await check(action(job, 2, "ASSIGNED", { technicianId }), 409);
  const grant = {
    ...coverage,
    expiresOn: "2099-01-01",
    scopeReviewed: true,
    licensingReviewed: true,
    evidence: "Synthetic staff verification",
  };
  await check(
    request("/technicians/" + tech.id + "/grants", "POST", {
      ...grant,
      licensingReviewed: false,
    }),
    400
  );
  await check(
    request("/technicians/" + tech.id + "/grants", "POST", grant),
    200
  );
  await prisma.portalAccount.create({ data: {
    id: "synthetic-delivery-technician-account",
    email: techData.email,
    name: techData.name,
    passwordHash: await bcrypt.hash("SyntheticDeliveryPass-2026!", 4),
    kind: "TECHNICIAN",
    status: "ACTIVE",
    technicianId: tech.id,
  } });
  assert.deepEqual(await json(request("/jobs/" + job.id + "/eligible")), []);
  await check(request("/coverage","PUT",{...coverage,active:true,verified:true,evidence:"Synthetic operating review"}),200);
  assert.deepEqual(await json(request("/jobs/"+job.id+"/eligible")),[]);
  const {record,acknowledge,jobScope}=await import("../../server/compliance.ts");
  const company=await record(prisma,"COMPANY",job.id,"admin:fixture",{...await jobScope(prisma,job.id),scope:"assembly-1",approved:true,documents:["TRAINING","IDENTITY"],expiresOn:grant.expiresOn});
  const ids=[];
  for(const kind of ["TRAINING","IDENTITY"])ids.push((await prisma.technicianDocument.create({data:{kind,technicianId,originalName:"demo",mediaType:"image/jpeg",content:Buffer.from("demo"),status:"VERIFIED"}})).id);
  await record(prisma,"PROVIDER",JSON.stringify([job.id,technicianId]),"admin:fixture",{companyId:company.id,approved:true,ids,expiresOn:grant.expiresOn});
  await acknowledge(prisma,technicianId,"technician:"+technicianId,"en");
  assert.deepEqual(
    (await json(request("/jobs/" + job.id + "/eligible"))).map(t => t.id),
    [tech.id]
  );
  await check(action(job, 2, "ASSIGNED", { technicianId }), 204);
  const slot = {
    startsAt: "2090-01-01T08:00:00.000Z",
    endsAt: "2090-01-01T09:00:00.000Z",
  };
  await check(action(job, 2, "SCHEDULED", slot), 409);
  await check(action(job, 3, "SCHEDULED", slot), 409);
  const portal=new URL("/api/portal/",endpoint);
  const login=await check(fetch(new URL("auth/login",portal),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:techData.email,password:"SyntheticDeliveryPass-2026!"})}),200);
  const cookie=login.headers.get("set-cookie").split(";")[0];
  const step=(path,version,data={})=>fetch(new URL("technician/jobs/"+job.id+"/"+path,portal),{method:"POST",headers:{cookie,"Content-Type":"application/json"},body:JSON.stringify({version,...data})});
  await check(step("response",3,{response:"ACCEPTED"}),204);
  await check(action(job,4,"SCHEDULED",slot),204);
  async function another(category) {
    const quote = await json(call("/quotes", "POST", quoteInput), 201);
    await check(create(quote.id, category), 409);
    for (const [i, status] of ["SENT", "ACCEPTED"].entries())
      await check(
        call("/quotes/" + quote.id + "/status", "PATCH", {
          version: i + 1,
          status,
        }),
        204
      );
    return json(create(quote.id, category));
  }
  const second = await another("ASSEMBLY");
  assert.equal(second.status,"DRAFT");
  assert.equal(second.technicianId,null);
  await check(create(second.quoteId,"ELECTRICAL"),400);
  await check(request("/technicians/"+tech.id+"/grants","POST",{...grant,category:"ELECTRICAL"}),400);
  await check(action(job,5,"IN_PROGRESS"),409);
  await check(request("/jobs/" + job.id + "/site-location", "POST", { version: 5, latitude: 45.5019, longitude: -73.5674, addressConfirmed: true }), 204);
  await check(step("en-route",6),204);
  await check(step("on-site",7),204);
  await check(step("start",8,{safe:true}),204);
  const photos = "/jobs/" + job.id + "/photos";
  await check(request(photos, "POST", { kind: "BEFORE", image: "bad" }), 400);
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  await check(
    fetch(new URL("jobs/" + job.id + "/photos", portal), { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "AFTER", consent: true, image: "data:image/png;base64," + bytes.toString("base64") }) }),
    201
  );
  await check(step("complete",9,{workPerformed:"Assembled",labourMinutes:25,materials:"Screws",customerSummary:"Work finished",latitude:45.5019,longitude:-73.5674,accuracyMeters:8,capturedAt:Date.now()}),204);
  await check(request("/jobs/" + job.id + "/site-location", "POST", { version: 10, latitude: 45.502, longitude: -73.5674, addressConfirmed: true }), 409);
  await check(action(job, 10, "COMPLETED"), 409);
  await check(action(job,10,"REVIEW"),204);
  await check(
    action(job, 11, "COMPLETED", {
      workPerformed: "Assembled",
      labourMinutes: 25,
      materials: "Screws",
      customerSummary: "Work finished",
    }),
    204
  );
  const finished = (await json(request("/jobs"))).find(r => r.id === job.id);
  assert.deepEqual(
    finished.history.map(h => h.status),
    ["DRAFT", "READY", "ASSIGNED","ACCEPTED","SCHEDULED","EN_ROUTE","ON_SITE","IN_PROGRESS", "COMPLETION_SUBMITTED", "REVIEW", "COMPLETED"]
  );
  assert.equal(finished.labourMinutes, 25);
  assert.equal(finished.quote.bookingId, quoteInput.bookingId);
  const file = photos + "/" + finished.photos[0].id;
  await check(fetch(endpoint + "/delivery" + file), 401);
  const photo = await check(request(file), 200);
  assert.equal(photo.headers.get("content-type"), "image/jpeg");
  await check(
    request("/jobs/" + second.id + "/photos/" + finished.photos[0].id),
    404
  );
  await check(action(job,11,"READY"),409);
  await check(review("SUSPENDED"),204);
  await check(step("en-route",11),401);
  await check(review("PENDING_VERIFICATION"),204);
  await check(review("APPROVED"),204);
}
