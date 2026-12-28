import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
const sandboxSigningKey = randomBytes(32).toString("hex");
import { spawnSync } from "node:child_process";
import { spawn } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import session from "express-session";

let root;
let databasePath;
let uploadDir;
let server;
let baseUrl;
let prisma;
let sharp;
let saveWithAttachments;
let registerAttachmentRoutes;
let appProcess;
let appUrl;
let smtpServer;
let smtpMessages = [];

before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "fixmydoor-attachments-"));
  uploadDir = path.join(root, "uploads");
  const smtpPortProbe = createNetServer();
  await new Promise(resolve => smtpPortProbe.listen(0, "127.0.0.1", resolve));
  const smtpPort = smtpPortProbe.address().port;
  await new Promise(resolve => smtpPortProbe.close(resolve));
  smtpServer = createNetServer(socket => {
    socket.setEncoding("utf8");
    socket.write("220 synthetic.test ESMTP\r\n");
    let input = "";
    let message = "";
    let dataMode = false;
    socket.on("data", chunk => {
      input += chunk;
      let boundary;
      while ((boundary = input.indexOf("\r\n")) >= 0) {
        const line = input.slice(0, boundary);
        input = input.slice(boundary + 2);
        if (dataMode) {
          if (line === ".") {
            smtpMessages.push(message);
            message = "";
            dataMode = false;
            socket.write("250 message accepted by synthetic test provider\r\n");
          } else {
            message += `${line}\n`;
          }
          continue;
        }
        const command = line.split(" ", 1)[0].toUpperCase();
        if (command === "EHLO" || command === "HELO")
          socket.write(
            "250-synthetic.test\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 10000000\r\n"
          );
        else if (command === "AUTH") socket.write("235 authenticated\r\n");
        else if (command === "MAIL" || command === "RCPT" || command === "RSET")
          socket.write("250 accepted\r\n");
        else if (command === "DATA") {
          dataMode = true;
          socket.write("354 end with dot\r\n");
        } else if (command === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else socket.write("250 accepted\r\n");
      }
    });
  });
  await new Promise(resolve =>
    smtpServer.listen(smtpPort, "127.0.0.1", resolve)
  );
  databasePath = path.join(
    process.cwd(),
    "prisma",
    `attachments-test-${process.pid}.db`
  );
  process.env.DATABASE_URL = `file:./attachments-test-${process.pid}.db`;
  const cli = path.join(
    process.cwd(),
    "node_modules",
    "prisma",
    "build",
    "index.js"
  );
  const initialized = spawnSync(process.execPath, [cli, "migrate", "deploy"], {
    encoding: "utf8",
    env: { ...process.env, CI: "true", RUST_LOG: "debug" },
  });
  assert.equal(
    initialized.status,
    0,
    `${initialized.stdout}\n${initialized.stderr}`
  );
  const fixture = new DatabaseSync(databasePath);
  try {
    assert.equal(
      fixture.prepare("PRAGMA journal_mode=WAL").get().journal_mode,
      "wal"
    );
  } finally {
    fixture.close();
  }

  ({ prisma } = await import("../server/prisma.ts"));
  ({ saveWithAttachments, registerAttachmentRoutes } = await import(
    "../server/attachments.ts"
  ));
  sharp = (await import("sharp")).default;
  const app = express();
  app.use(express.json({ limit: "8mb" }));
  app.use(
    session({
      secret: "synthetic-test-secret-at-least-32-characters",
      resave: false,
      saveUninitialized: false,
    })
  );
  const requireStaff = (req, res, next) =>
    req.header("x-test-staff") === "yes" ? next() : res.sendStatus(401);
  registerAttachmentRoutes(app, requireStaff, uploadDir);
  await new Promise(resolve => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const portProbe = createNetServer();
  await new Promise(resolve => portProbe.listen(0, "127.0.0.1", resolve));
  const appPort = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  const { createAdminUser } = await import("../server/auth.ts");
  await createAdminUser("gilbertasare01@gmail.com", "OtherSynthetic2026!");
  await createAdminUser("former-admin", "FormerSynthetic2026!");
  await createAdminUser("ampofor55@gmail.com", "SyntheticPass2026");
  appUrl = `http://127.0.0.1:${appPort}`;
  appProcess = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      FMD_SANDBOX_SIGNING_SECRET: sandboxSigningKey,
      PORT: String(appPort),
      NODE_ENV: "test",
      PUBLIC_SITE_URL: `http://127.0.0.1:${appPort}`,
      SESSION_SECRET: "synthetic-session-secret-at-least-thirty-two-characters",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(smtpPort),
      SMTP_USER: "synthetic@example.invalid",
      SMTP_PASS: "synthetic-test-password",
      FROM_EMAIL: "FixMyDoor Test <synthetic@example.invalid>",
      ADMIN_EMAIL: "admin@example.invalid",
      RESEND_API_KEY: "",
      RESEND_SETUP_AUTOMATION_EVENTS: "",
    },
    stdio: "ignore",
  });
  let ready = false;
  // Loading TypeScript and Prisma on a cold Windows runner can take over 20 seconds.
  const startupDeadline = Date.now() + 60_000;
  while (Date.now() < startupDeadline) {
    if (appProcess.exitCode !== null)
      throw new Error(`Synthetic app exited with ${appProcess.exitCode}`);
    try {
      const response = await fetch(`${appUrl}/api/health`);
      if (
        response.ok &&
        (await response.json()).checks.database === "connected"
      ) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.equal(
    ready,
    true,
    "real Express app must start on the disposable database"
  );
});

after(async () => {
  if (appProcess && appProcess.exitCode === null) {
    appProcess.kill();
    await new Promise(resolve => appProcess.once("exit", resolve));
  }
  if (server) await new Promise(resolve => server.close(resolve));
  if (smtpServer) await new Promise(resolve => smtpServer.close(resolve));
  if (prisma) await prisma.$disconnect();
  if (root) await rm(root, { recursive: true, force: true });
  if (databasePath) await rm(databasePath, { force: true });
  if (databasePath) await rm(`${databasePath}-journal`, { force: true });
  if (databasePath)
    await Promise.all(
      ["-wal", "-shm"].map(suffix => rm(databasePath + suffix, { force: true }))
    );
  await Promise.all(
    ["batch2-synthetic.db", "migration-history-test.db"].flatMap(name =>
      ["", "-journal", "-wal", "-shm"].map(suffix =>
        rm(path.join(process.cwd(), "prisma", `${name}${suffix}`), {
          force: true,
        })
      )
    )
  );
});

async function newSession(target = baseUrl) {
  const response = await fetch(`${target}/api/media/session`, {
    method: "POST",
  });
  assert.equal(response.status, 204);
  return response.headers.get("set-cookie").split(";")[0];
}

async function upload(cookie, images, replace = [], target = baseUrl) {
  return fetch(`${target}/api/media`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ images, replace }),
  });
}

function bookingRequest(photos) {
  return {
    name: "Synthetic Test",
    phone: "5145550100",
    email: "test@example.invalid",
    address: "1 Test Street",
    repairType: "Door repair",
    photos,
    customerConsent: false,
  };
}

test("upload session and actual image validation", async () => {
  const jpeg = await sharp({
    create: { width: 12, height: 12, channels: 3, background: "red" },
  })
    .jpeg()
    .toBuffer();
  const data = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  const oversized = Buffer.alloc(1_800_001).toString("base64");
  const excessiveDimensions = await sharp({
    create: { width: 8193, height: 1, channels: 3, background: "red" },
  })
    .jpeg()
    .toBuffer();
  assert.equal((await upload("", [data])).status, 403);
  const cookie = await newSession();
  assert.equal(
    (await upload(cookie, ["data:image/jpeg;base64,SGVsbG8="])).status,
    400
  );
  assert.equal(
    (await upload(cookie, [`data:image/png;base64,${jpeg.toString("base64")}`]))
      .status,
    400
  );
  assert.equal(
    (await upload(cookie, [`data:image/jpeg;base64,${oversized}`])).status,
    400
  );
  assert.equal(
    (
      await upload(cookie, [
        `data:image/jpeg;base64,${excessiveDimensions.toString("base64")}`,
      ])
    ).status,
    400
  );
  assert.equal(
    (await upload(cookie, ["data:image/svg+xml;base64,PHN2Zz4="])).status,
    400
  );
  assert.equal((await upload(cookie, [data, data, data, data])).status, 400);
  assert.equal((await upload(cookie, [data])).status, 201);
});

test("claims are session-bound, atomic, and cannot be repeated", async () => {
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const cookie = await newSession();
  const response = await upload(cookie, [
    `data:image/png;base64,${png.toString("base64")}`,
  ]);
  const { refs } = await response.json();
  const attachmentId = refs[0].slice("attachment:".length);
  const owner = (
    await prisma.attachment.findUnique({ where: { id: attachmentId } })
  ).owner;
  await assert.rejects(
    saveWithAttachments(bookingRequest(refs), "wrong-session"),
    /select the photos again/
  );
  assert.equal(await prisma.booking.count(), 0);
  assert.equal(
    (await prisma.attachment.findUnique({ where: { id: attachmentId } })).owner,
    owner
  );
  const booking = await saveWithAttachments(bookingRequest(refs), owner);
  assert.equal(booking.photos.length, 1);
  const imageUrl = `${baseUrl}${booking.photos[0]}`;
  assert.equal((await fetch(imageUrl)).status, 401);
  assert.equal(
    (await fetch(imageUrl, { headers: { "x-test-staff": "yes" } })).status,
    200
  );
  await assert.rejects(
    saveWithAttachments(bookingRequest(refs), owner),
    /select the photos again/
  );
  assert.equal(await prisma.booking.count(), 1);

  const expiredResponse = await upload(cookie, [
    `data:image/png;base64,${png.toString("base64")}`,
  ]);
  const { refs: expiredRefs } = await expiredResponse.json();
  await prisma.attachment.update({
    where: { id: expiredRefs[0].slice(11) },
    data: { createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
  });
  await assert.rejects(
    saveWithAttachments(bookingRequest(expiredRefs), owner),
    /select the photos again/
  );
  assert.equal(await prisma.booking.count(), 1);
  await prisma.booking.delete({ where: { id: booking.id } });
  assert.equal(
    await prisma.attachment.count({ where: { id: attachmentId } }),
    0,
    "booking deletion cascades only its private attachment records"
  );
});

test("private image route requires staff and public paths deny orphan files", async () => {
  const jpeg = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "green" },
  })
    .jpeg()
    .toBuffer();
  const booking = await saveWithAttachments(bookingRequest([]));
  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      photos: JSON.stringify([
        `data:image/jpeg;base64,${jpeg.toString("base64")}`,
      ]),
    },
  });
  const privateUrl = `${baseUrl}/api/admin/bookings/${booking.id}/photos/0`;
  assert.equal((await fetch(privateUrl)).status, 401);
  const staffResponse = await fetch(privateUrl, {
    headers: { "x-test-staff": "yes" },
  });
  assert.equal(staffResponse.status, 200);
  assert.match(staffResponse.headers.get("cache-control"), /no-store/);
  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, "orphan.jpg"), jpeg);
  assert.equal((await fetch(`${baseUrl}/uploads/orphan.jpg`)).status, 404);
  assert.equal(
    (await fetch(`${baseUrl}/uploads/%2e%2e%2fsecret.jpg`)).status,
    404
  );

  await writeFile(path.join(uploadDir, "legacy-private.jpg"), jpeg);
  await prisma.booking.update({
    where: { id: booking.id },
    data: { photos: JSON.stringify(["/uploads/legacy-private.jpg"]) },
  });
  assert.equal((await fetch(privateUrl)).status, 401);
  assert.equal(
    (await fetch(privateUrl, { headers: { "x-test-staff": "yes" } })).status,
    200
  );
  await prisma.booking.update({
    where: { id: booking.id },
    data: { photos: JSON.stringify(["/uploads/missing-legacy.jpg"]) },
  });
  assert.equal(
    (await fetch(privateUrl, { headers: { "x-test-staff": "yes" } })).status,
    404
  );

  await mkdir(path.join(uploadDir, "published"), { recursive: true });
  await writeFile(path.join(uploadDir, "published", "approved.jpg"), jpeg);
  assert.equal((await fetch(`${baseUrl}/uploads/approved.jpg`)).status, 200);
  await prisma.contentItem.create({
    data: {
      category: "gallery",
      title: "Approved synthetic image",
      image: "/uploads/orphan.jpg",
      active: true,
    },
  });
  assert.equal((await fetch(`${baseUrl}/uploads/orphan.jpg`)).status, 200);
});

test("real app preserves booking, tracking, admin auth, and private-photo workflows", async () => {
  for (const [username,password,status] of [["former-admin","FormerSynthetic2026!",401],[" GILBERTASARE01@gmail.com ","OtherSynthetic2026!",200]]) {
    const result = await fetch(appUrl+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
    assert.equal(result.status,status);
    if(status===200){
      const headers={cookie:result.headers.get("set-cookie").split(";")[0]};
      assert.equal((await fetch(appUrl+"/api/admin/compliance",{headers})).status,200);
      const change = currentPassword => fetch(appUrl+"/api/auth/change-password",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({currentPassword,newPassword:"NewSynthetic2026!"})});
      assert.equal((await change("wrong")).status,401);
      assert.equal((await change(password)).status,200);
      assert.equal((await fetch(appUrl+"/api/admin/compliance",{headers})).status,200);
      const loginAgain = password => fetch(appUrl+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
      assert.equal((await loginAgain(password)).status,401);
      assert.equal((await loginAgain("NewSynthetic2026!")).status,200);
      const account=await prisma.admin.findUniqueOrThrow({where:{username:username.trim().toLowerCase()}});
      await prisma.admin.update({where:{id:account.id},data:{username:"retired"}});
      assert.equal((await fetch(appUrl+"/api/admin/compliance",{headers})).status,401);
    }
  }
  const badLogin = await fetch(`${appUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "ampofor55@gmail.com", password: "wrong" }),
  });
  assert.equal(badLogin.status, 401);
  assert.equal((await fetch(`${appUrl}/api/bookings`)).status, 401);

  const login = await fetch(`${appUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "ampofor55@gmail.com",
      password: "SyntheticPass2026",
    }),
  });
  assert.equal(login.status, 200);
  const adminCookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (
      await fetch(`${appUrl}/api/bookings`, {
        headers: { cookie: adminCookie },
      })
    ).status,
    200
  );
  assert.equal(
    (
      await fetch(`${appUrl}/api/admin/notifications`, {
        headers: { cookie: adminCookie },
      }).then(response => response.json())
    ).enabled,
    false
  );
  assert.equal(
    (
      await fetch(`${appUrl}/api/admin/notifications/send`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ title: "test", message: "test" }),
      })
    ).status,
    503
  );

  const bookingBody = (overrides = {}) => ({
    city:"Montréal",serviceProvince:"QC",serviceFsa:"H2X",
    name: "Synthetic Booking",
    phone: "5145550101",
    email: "synthetic@example.invalid",
    address: "2 Test Street",
    repairType: "Door repair",
    photos: [],
    customerConsent: true,
    securityAnswer: "verified-customer",
    submittedAt: new Date(Date.now() - 2500).toISOString(),
    website: "",
    ...overrides,
  });
  for(const overrides of [{city:"Toronto", serviceProvince:"ON",serviceFsa:"V6B"},{visitMode:"REMOTE",repairType:"door-installation"}]){
    const blocked=await fetch(appUrl+"/api/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(bookingBody(overrides))});
    assert.equal(blocked.status,overrides.city ? 400 : 422);
    assert.match((await blocked.json()).error,/Invalid booking data|on-site visit/i);
  }
  const noPhoto = await fetch(`${appUrl}/api/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      bookingBody({
        name: "No Photo Synthetic",
        email: "no-photo@example.invalid",
      })
    ),
  });
  assert.equal(noPhoto.status, 201);
  const noPhotoConfirmation = await noPhoto.json();
  assert.match(noPhotoConfirmation.trackingUrl, /\/track\/[a-f0-9]+$/);
  assert.equal(
    (
      await prisma.booking.findUnique({
        where: {
          customerToken: noPhotoConfirmation.trackingUrl.split("/").at(-1),
        },
      })
    ).photos,
    null
  );
  assert.equal((await prisma.booking.findUniqueOrThrow({where:{customerToken:noPhotoConfirmation.trackingUrl.split("/").at(-1)}})).staffAssigned,"Richard");
  assert.match(noPhoto.headers.get("permissions-policy"),/geolocation=\(self\)/);
  const outside=await fetch(appUrl+"/api/bookings",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(bookingBody({city:"Toronto",serviceProvince:"ON",serviceFsa:"M5V",email:"outside@example.invalid"}))});
  assert.equal(outside.status,201);
  const inquiry=await outside.json();
  assert.equal(inquiry.coverage,"ENQUIRY");
  const unassigned=await prisma.booking.findUniqueOrThrow({where:{customerToken:inquiry.trackingUrl.split("/").at(-1)}});
  assert.notEqual(unassigned.staffAssigned,"Richard");
  const legacyToken = "legacy".padEnd(64, "a");
  await prisma.booking.create({
    data: {
      name: "Synthetic Legacy Booking",
      phone: "5145550099",
      email: "legacy@example.invalid",
      address: "Legacy test address",
      repairType: "Door repair",
      customerToken: legacyToken,
      adminNotes: "SECRET legacy internal note",
      staffAssigned: "SECRET legacy technician",
      photos: JSON.stringify(["/uploads/legacy-private.jpg"]),
      statusHistory: JSON.stringify([
        {
          status: "PENDING",
          changedAt: new Date().toISOString(),
          note: "SECRET legacy history note",
        },
      ]),
    },
  });
  const legacyTracking = await fetch(
    `${appUrl}/api/bookings/track/${legacyToken}`
  );
  const legacyTrackingText = await legacyTracking.text();
  assert.equal(legacyTracking.status, 200);
  assert.doesNotMatch(
    legacyTrackingText,
    /SECRET|legacy-private\.jpg|technician/
  );
  assert.match(legacyTrackingText, /PENDING/);
  const noPhotoTrackingPage = await fetch(noPhotoConfirmation.trackingUrl);
  assert.equal(noPhotoTrackingPage.status, 200);
  assert.match(noPhotoTrackingPage.headers.get("cache-control"), /no-store/);
  assert.match(
    noPhotoTrackingPage.headers.get("referrer-policy"),
    /no-referrer/
  );
  assert.match(noPhotoTrackingPage.headers.get("x-robots-tag"), /noindex/);
  assert.ok(
    smtpMessages.some(
      message =>
        message.includes("no-photo@example.invalid") &&
        message.includes("Request received")
    ),
    "booking acknowledgement reaches the synthetic SMTP provider"
  );

  const jpeg = await sharp({
    create: { width: 20, height: 16, channels: 3, background: "orange" },
  })
    .jpeg()
    .toBuffer();
  const customerCookie = await newSession(appUrl);
  const png = await sharp({
    create: { width: 18, height: 18, channels: 3, background: "purple" },
  })
    .png()
    .toBuffer();
  const webp = await sharp({
    create: { width: 14, height: 14, channels: 3, background: "yellow" },
  })
    .webp()
    .toBuffer();
  const uploadResponse = await upload(
    customerCookie,
    [
      `data:image/jpeg;base64,${jpeg.toString("base64")}`,
      `data:image/png;base64,${png.toString("base64")}`,
      `data:image/webp;base64,${webp.toString("base64")}`,
    ],
    [],
    appUrl
  );
  const { refs } = await uploadResponse.json();
  assert.equal(refs.length, 3);
  const request = bookingBody({
    photos: refs,
    phone: "5145550102",
    email: "with-photo@example.invalid",
    customerConsent: true,
  });
  const submitted = await fetch(`${appUrl}/api/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify(request),
  });
  assert.equal(submitted.status, 201);
  const confirmation = await submitted.json();
  assert.equal(confirmation.success, true);
  assert.match(confirmation.trackingUrl, /\/track\/[a-f0-9]+$/);
  const token = confirmation.trackingUrl.split("/").at(-1);
  const record = await prisma.booking.findUnique({
    where: { customerToken: token },
  });
  await prisma.booking.update({
    where: { id: record.id },
    data: {
      adminNotes: "SECRET synthetic internal note",
      staffAssigned: "SECRET technician assignment",
      statusHistory: JSON.stringify([
        {
          status: "PENDING",
          changedAt: new Date().toISOString(),
          note: "SECRET historical note",
        },
      ]),
    },
  });
  const tracking = await fetch(`${appUrl}/api/bookings/track/${token}`);
  const trackingText = await tracking.text();
  const trackingData = JSON.parse(trackingText);
  assert.equal(tracking.status, 200);
  assert.deepEqual(
    Object.keys(trackingData.booking).sort(),
    [
      "appointmentTime",
      "consultation",
      "invoiceStatus",
      "paymentStatus",
      "preferredDate",
      "quoteAmount",
      "repairType",
      "status",
      "statusHistory",
      "timeZone",
      "visitMode",
    ].sort()
  );
  assert.doesNotMatch(
    trackingText,
    /SECRET|attachment:|\/api\/admin\/bookings/
  );
  assert.match(tracking.headers.get("cache-control"), /no-store/);
  assert.equal(tracking.headers.get("referrer-policy"), "no-referrer");

  const bookings = await (
    await fetch(`${appUrl}/api/bookings`, { headers: { cookie: adminCookie } })
  ).json();
  const saved = bookings.bookings.find(
    item => item.name === "Synthetic Booking"
  );
  assert.ok(saved);
  assert.equal(saved.photos.length, 3);
  async function verifySyntheticMaintenance(city) {
    const normalizedCity=city.normalize("NFD").replace(/\p{M}/gu,"").toUpperCase();
    const tech = await prisma.technician.create({data:{name:"Synthetic reviewer fixture",phone:"5145550101",email:"coverage-"+Date.now()+"@example.invalid",city:normalizedCity,province:"QC",baseFsa:"H2X",serviceRadiusKm:50,experience:"Maintenance",notes:"",available:true,status:"APPROVED"}});
    await prisma.serviceGrant.create({data:{technicianId:tech.id,province:"QC",city:normalizedCity,category:"MAINTENANCE",expiresOn:"2099-01-01",evidence:"Synthetic",reviewer:"staff"}});
    await prisma.portalAccount.create({data:{email:tech.email,name:tech.name,passwordHash:"synthetic-fixture-only",kind:"TECHNICIAN",technicianId:tech.id}});
    const scope={province:"QC",city:city.normalize("NFD").replace(/\p{M}/gu,"").toUpperCase(),category:"MAINTENANCE",fsa:""};
    await prisma.regionalCoverage.upsert({where:{province_city_fsa_category:scope},create:{...scope,active:true,evidence:"Synthetic",reviewer:"staff"},update:{active:true}});
  }
  await prisma.booking.update({where:{id:saved.id},data:{serviceProvince:"QC",serviceFsa:"H2X",city:"Montréal",repairType:"door-repair"}});
  assert.equal((await fetch(appUrl+"/api/bookings/"+saved.id,{method:"PATCH",headers:{"content-type":"application/json",cookie:adminCookie},body:JSON.stringify({status:"CONFIRMED"})})).status,409);
  // Exercise the same request detail, confirmation and email path used on phones.
  const fixtures = [];
  try {
    const headers = { "content-type": "application/json", cookie: adminCookie };
    const first = Date.now()+10*86400000;
    for (const [city, serviceFsa, repairType] of [
      ["Saint-Constant","J5A","Home repairs & installation"],
      ["Dollard-des-Ormeaux","H9H","door-repair"]
    ]) {
      const email = "nearby-"+fixtures.length+"@example.invalid";
      const {id} = await prisma.booking.create({data:{
        name:"Synthetic local visit", address:"Synthetic address", phone:"5145550100",
        email, city, serviceFsa, serviceProvince:"QC", repairType
      }});
      fixtures.push(id);
      const read = async () => (await fetch(appUrl+"/api/admin/requests/"+id,{headers})).json();
      assert.equal((await read()).offerRichard,true);
      const schedule = (ms,assignRichard=true) => fetch(appUrl+"/api/bookings/"+id,{
        method:"PATCH",headers,body:JSON.stringify({status:"CONFIRMED",assignRichard,
          appointmentTime:new Date(ms).toISOString(), timeZone:"America/Toronto",
          expectedAppointment:null,expectedStatus:"PENDING"})
      });
      assert.equal((await schedule(first,false)).status,409);
      if (fixtures.length===2) {
        const collision=await schedule(first);
        assert.equal(collision.status,409);
        assert.match((await collision.json()).error,/two hours/);
      }
      assert.equal((await read()).status,"PENDING");
      assert.equal(await prisma.bookingNotice.count({where:{bookingId:id}}),0);
      const ms=first+(fixtures.length-1)*7200000;
      const result=await schedule(ms);
      assert.equal(result.status,200);
      assert.equal((await result.json()).notification,"accepted");
      assert.equal((await schedule(ms)).status,409);
      const updated=await read();
      assert.equal(updated.status,"CONFIRMED");
      assert.equal(updated.staffAssigned,"Richard");
      assert.equal(updated.timeZone,"America/Toronto");
      assert.equal(updated.appointmentTime,new Date(ms).toISOString());
      assert.equal(smtpMessages.filter(m=>m.includes(email)&&m.includes("Appointment confirmation")).length,1);
    }
  } finally {
    await prisma.bookingNotice.deleteMany({where:{bookingId:{in:fixtures}}});
    await prisma.booking.deleteMany({where:{id:{in:fixtures}}});
  }
  await verifySyntheticMaintenance("Montréal");
  const detail=appUrl+"/api/admin/requests/"+saved.id;
  assert.equal((await fetch(detail)).status,401);
  assert.equal((await fetch(detail,{headers:{cookie:adminCookie}})).status,200);
  const confirm=appointmentTime=>fetch(appUrl+"/api/bookings/"+saved.id,{method:"PATCH",headers:{"content-type":"application/json",cookie:adminCookie},body:JSON.stringify({status:"CONFIRMED",appointmentTime,timeZone:"America/Toronto",expectedStatus:"PENDING"})});
  assert.equal((await confirm("2000-01-01T12:00:00Z")).status,409);
  const slot=new Date(Date.now()+2*86400000).toISOString();
  const accepted=await confirm(slot);
  assert.equal(accepted.status,200);
  assert.equal((await accepted.json()).notification,"accepted");
  assert.equal((await confirm(slot)).status,409);
  assert.equal((await prisma.booking.findUnique({where:{id:saved.id}})).appointmentTime,slot);
  const scheduled=await prisma.bookingNotice.findMany({where:{bookingId:saved.id,status:{startsWith:"REMINDER_"}},orderBy:{nextAt:"asc"}});
  assert.deepEqual(scheduled.map(m=>(Date.parse(slot)-m.nextAt.getTime())/3600000),[24,2]);
  assert.ok(smtpMessages.some(m=>m.includes("Appointment confirmation")&&m.includes("with-photo@example.invalid")));
  const statusUpdate = await fetch(`${appUrl}/api/bookings/${saved.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", cookie: adminCookie },
    body: JSON.stringify({ status: "IN_PROGRESS" }),
  });
  assert.equal(statusUpdate.status, 200);
  assert.equal(await prisma.bookingNotice.count({where:{bookingId:saved.id,status:{startsWith:"REMINDER_"},state:"queued"}}),0);
  for (
    let attempt = 0;
    attempt < 20 &&
    !smtpMessages.some(
      message =>
        message.includes("with-photo@example.invalid") &&
        message.includes("request update")
    );
    attempt += 1
  )
    await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(
    smtpMessages.some(
      message =>
        message.includes("with-photo@example.invalid") &&
        message.includes("request update")
    ),
    "transactional service updates reach the synthetic SMTP provider"
  );
  const photoPath = saved.photos[0];
  assert.equal((await fetch(`${appUrl}${photoPath}`)).status, 401);
  assert.equal(
    (await fetch(`${appUrl}${photoPath}`, { headers: { cookie: adminCookie } }))
      .status,
    200
  );
  assert.equal((await fetch(`${appUrl}/api/push/public-key`)).status, 503);
  assert.equal(
    (await fetch(`${appUrl}/api/admin/push/subscribe`, { method: "POST" }))
      .status,
    401
  );
  assert.equal(
    (
      await fetch(`${appUrl}/api/admin/notifications/send`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "test", message: "test" }),
      })
    ).status,
    401
  );
  const badClaim = await fetch(`${appUrl}/api/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(
      bookingBody({
        photos: [refs[0]],
        phone: "5145550103",
        email: "cross-session@example.invalid",
      })
    ),
  });
  assert.equal(badClaim.status, 400);
  const countBeforeFailedClaims = await prisma.booking.count();
  const invalidClaim = await fetch(`${appUrl}/api/bookings`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: customerCookie },
    body: JSON.stringify(
      bookingBody({
        photos: ["attachment:not-a-uuid"],
        phone: "5145550104",
        email: "invalid-attachment@example.invalid",
      })
    ),
  });
  assert.equal(invalidClaim.status, 400);
  assert.equal(
    await prisma.booking.count(),
    countBeforeFailedClaims,
    "failed photo claims do not leave partial booking records"
  );

  const {
    serviceSeoPages,
    seoRouteAliases,
    ghanaBranchSeoPage,
    privacyPolicySeoPage,
    termsConditionsSeoPage,
  } = await import("../shared/seo.ts");
  const canonicalRoutes = [
    "/",
    ...Object.keys(serviceSeoPages),
    ghanaBranchSeoPage.path,
    privacyPolicySeoPage.path,
    termsConditionsSeoPage.path,
  ];
  for (const route of [
    ...canonicalRoutes,
    "/robots.txt",
    "/sitemap.xml",
    "/googlef79b6298ae0d5ae1.html",
  ]) {
    assert.equal(
      (await fetch(`${appUrl}${route}`)).status,
      200,
      `public route ${route} remains available`
    );
  }
  for (const [alias, target] of Object.entries(seoRouteAliases)) {
    const redirect = await fetch(`${appUrl}${alias}`, { redirect: "manual" });
    assert.equal(redirect.status, 301, `alias ${alias} remains redirected`);
    assert.equal(
      redirect.headers.get("location"),
      target,
      `alias ${alias} points to its canonical route`
    );
  }
  const canonicalRedirect = await fetch(`${appUrl}/door-repair/`, {
    redirect: "manual",
  });
  assert.equal(canonicalRedirect.status, 301);
  assert.equal(canonicalRedirect.headers.get("location"), "/door-repair");
  const appSource = await readFile(
    path.join(process.cwd(), "client/src/App.tsx"),
    "utf8"
  );
  const homeSource = await readFile(
    path.join(process.cwd(), "client/src/pages/Home.tsx"),
    "utf8"
  );
  const workerSource = await readFile(
    path.join(process.cwd(), "client/public/sw.js"),
    "utf8"
  );
  assert.match(
    appSource,
    /const ANALYTICS_DISABLED = import\.meta\.env\.VITE_DISABLE_ANALYTICS === "true";/
  );
  assert.match(
    appSource,
    /if \(ANALYTICS_DISABLED \|\| isPrivatePath \|\| !GA_MEASUREMENT_ID/
  );
  assert.ok(
    homeSource.includes("const PUBLIC_PUSH_NOTIFICATIONS_ENABLED = false;")
  );
  assert.ok(workerSource.includes('self.addEventListener("push"'));
  assert.equal((await fetch(appUrl+"/api/admin/devices")).status,401);
  assert.equal((await fetch(appUrl+"/api/admin/devices/status")).status,401);
  const deviceStatus=await fetch(appUrl+"/api/admin/devices/status",{headers:{cookie:adminCookie}});
  assert.match(deviceStatus.headers.get("cache-control"),/no-store/);
  const summary=await deviceStatus.json();
  assert.deepEqual(summary.roles.map(x=>x.role).sort(),["CEO","CTO"]);
  assert.ok(summary.roles.every(x=>x.current===0));
  assert.doesNotMatch(JSON.stringify(summary),/endpoint|stamp|password|@/);
  assert.equal((await fetch(appUrl+"/api/admin/devices",{method:"POST"})).status,401);
  assert.equal((await fetch(appUrl+"/api/admin/devices",{method:"POST",headers:{cookie:adminCookie,"content-type":"application/json"},body:JSON.stringify({action:"enable",endpoint:"https://example.org/key"})})).status,400);
  assert.ok(
    workerSource.includes(
      "const isPrivate = /^\\/(?:track\\/|admin(?:\\/|$))/.test(requestUrl.pathname);"
    )
  );
  assert.ok(workerSource.includes("if (isPrivate) return;"));

  const logout = await fetch(`${appUrl}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: adminCookie },
  });
  assert.equal(logout.status, 200);
  assert.equal(
    (
      await fetch(`${appUrl}/api/bookings`, {
        headers: { cookie: adminCookie },
      })
    ).status,
    401
  );

  const renewedLogin = await fetch(`${appUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "ampofor55@gmail.com",
      password: "SyntheticPass2026",
    }),
  });
  assert.equal(renewedLogin.status, 200);
  const expiringCookie = renewedLogin.headers.get("set-cookie").split(";")[0];
  await renewedLogin.json();
  const sid = /^s:([^.]+)\./.exec(
    decodeURIComponent(expiringCookie.slice(expiringCookie.indexOf("=") + 1))
  )?.[1];
  assert.ok(sid, "renewed login returns its signed session cookie");
  await prisma.session.update({
    where: { sid },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(
    (
      await fetch(`${appUrl}/api/bookings`, {
        headers: { cookie: expiringCookie },
      })
    ).status,
    401
  );
});

test("promotional email provider methods fail closed", async () => {
  const { emailService } = await import("../server/email.ts");
  const messageCount = smtpMessages.length;
  assert.equal(await emailService.syncResendContactForBooking({}), false);
  assert.equal(
    await emailService.sendResendAutomationEvent(
      "fixmydoor.booking_created",
      {}
    ),
    false
  );
  assert.equal(await emailService.sendReviewRequest({}), false);
  assert.equal(
    await emailService.sendCustomerBroadcastEmail("synthetic@example.invalid", {
      title: "Test",
      message: "Test",
    }),
    false
  );
  assert.equal(
    smtpMessages.length,
    messageCount,
    "promotional operations do not reach the provider"
  );
});

test("commercial lifecycle uses explicit ownership, integer CAD totals and guarded quote revisions", async () => {
  const login = await fetch(appUrl + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "ampofor55@gmail.com",
      password: "SyntheticPass2026",
    }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const endpoint = appUrl + "/api/admin/commercial";
  const call = (url, method = "GET", body) =>
    fetch(endpoint + url, {
      method,
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const ok = async (r, code) => {
    assert.equal(r.status, code);
    return code === 204 ? null : r.json();
  };
  for (const url of [
    "/customers",
    "/properties",
    "/quotes",
    "/bookings?remote=yes",
  ])
    assert.equal((await fetch(endpoint + url)).status, 401);
  assert.equal((await fetch(endpoint+"/invoice-options")).status,401);
  const staffIntake=body=>fetch(appUrl+"/api/admin/bookings/manual",{method:"POST",headers:{cookie,"content-type":"application/json"},body:JSON.stringify(body)});
  const staffDetails={name:"Sample enquiry",repairType:"door-repair"};
  assert.equal((await staffIntake(staffDetails)).status,400);
  const email="intake@example.invalid";
  const emailIntake=await ok(await staffIntake({...staffDetails,email}),201);
  assert.equal(emailIntake.booking.phone,"");
  const staffUrl="/bookings/"+emailIntake.booking.id+"/payment-draft";
  const staffAgreed={description:"Door repair",amountCents:15900,email,agreed:true};
  assert.equal((await call(staffUrl,"POST",{...staffAgreed,agreed:false})).status,400);
  assert.equal((await call(staffUrl,"POST",{...staffAgreed,email:"other@example.invalid"})).status,409);
  const draftPayment=await ok(await call(staffUrl,"POST",staffAgreed),201);
  assert.equal((await call(staffUrl,"POST",staffAgreed)).status,409);
  const staffPrepared=await prisma.invoice.findUniqueOrThrow({where:{id:draftPayment.id},include:{quote:true}});
  assert.equal(staffPrepared.quote.bookingId,emailIntake.booking.id);
  assert.equal(staffPrepared.totalCents,15900);
  assert.equal(staffPrepared.status,"DRAFT");
  assert.equal(await prisma.billingNotice.count({where:{invoiceId:staffPrepared.id}}),0);
  const phoneIntake=await ok(await fetch(appUrl+"/api/admin/bookings/manual",{method:"POST",headers:{cookie,"content-type":"application/json"},body:JSON.stringify({name:"Caller Test",phone:"5145550137",repairType:"door-repair",serviceFsa:"h3g 1h6"})}),201);
  const savedCall=await prisma.booking.findUniqueOrThrow({where:{id:phoneIntake.booking.id}});
  assert.equal(savedCall.serviceProvince,"QC");
  assert.equal(savedCall.serviceFsa,"H3G");
  const caller=await ok(await call("/customers/"+phoneIntake.booking.customerId),200);
  assert.equal(caller.phone,"5145550137");
  assert.equal(caller.email,"");
  const callDraft=await ok(await call("/bookings/"+phoneIntake.booking.id+"/payment-draft","POST",{...staffAgreed,email:"caller@example.invalid"}),201);
  assert.equal((await prisma.booking.findUniqueOrThrow({where:{id:phoneIntake.booking.id}})).email,"caller@example.invalid");
  assert.equal((await prisma.customer.findUniqueOrThrow({where:{id:caller.id}})).email,"caller@example.invalid");
  assert.equal(await prisma.billingNotice.count({where:{invoiceId:callDraft.id}}),0);
  assert.equal((await ok(await call("/bookings/"+phoneIntake.booking.id),200)).customerId,caller.id);
  await ok(await call("/customers","POST",{name:"Phone only",category:"Individual",phone:"5145550141"}),201);
  const person = {
    name: "Commerce Fixture",
    category: "Business",
    email: "synthetic@example.invalid",
    phone: "5145550102",
    preferredContactMethod: "Email",
    notes: "STAFF ONLY",
  };
  const a = await ok(await call("/customers", "POST", person), 201),
    other = await ok(await call("/customers", "POST", person), 201);
  assert.notEqual(a.id, other.id);
  await ok(
    await call("/customers/" + a.id, "PUT", {
      ...person,
      name: "Facility Manager",
    }),
    200
  );
  const list = await ok(
    await call("/customers?q=Facility&category=Business"),
    200
  );
  assert.deepEqual(
    list.map(p => p.id),
    [a.id]
  );
  const site = await ok(
    await call("/customers/" + a.id + "/properties", "POST", {
      label: "Warehouse",
      type: "Commercial",
      address: "123 Test",
      city: "Montréal",
      province: "QC",
      country: "CA",
      postalCode: "H2X 1Y4",
      accessInstructions: "PRIVATE ENTRY",
    }),
    201
  );
  const remote = {
    name: "Remote fixture",
    email: person.email,
    phone: person.phone,
    address: "",
    repairType: "Door",
    visitMode: "REMOTE",
    customerConsent: true,
    securityAnswer: "verified-customer",
    submittedAt: new Date(Date.now() - 5000).toISOString(),
    preferredContactMethod: "Phone",
    message: "Consult about a door",
  };
  const submit = body =>
    fetch(appUrl + "/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await submit({ ...remote, visitMode: "OTHER" })).status, 400);
  const intake = await ok(await submit(remote), 201);
  const [job] = await ok(
    await call("/bookings?remote=yes&q=Remote%20fixture"),
    200
  );
  assert.equal(job.customerId, null);
  const association = { customerId: a.id, propertyId: site.id };
  assert.equal(
    (
      await call("/bookings/" + job.id + "/link", "PUT", {
        ...association,
        customerId: other.id,
      })
    ).status,
    409
  );
  await ok(
    await call("/bookings/" + job.id + "/link", "PUT", association),
    204
  );
  const profile = await ok(await call("/customers/" + a.id), 200);
  assert.equal(profile.bookings[0].propertyId, site.id);
  assert.equal(profile.properties[0].id, site.id);
  const body = {
    ...association,
    bookingId: job.id,
    description: "Consultation estimate",
    expiresOn: "2099-01-01",
    notes: "PRIVATE COST",
    taxLabel: "Staff calculated tax",
    taxCents: 100,
    lines: [
      { kind: "Labour", description: "Review", quantity: 3, unitCents: 1234 },
    ],
  };
  assert.equal(
    (await call("/quotes", "POST", { ...body, customerId: other.id })).status,
    409
  );
  assert.equal(
    (await call("/quotes", "POST", { ...body, taxCents: 0.1 })).status,
    400
  );
  const draft = await ok(await call("/quotes", "POST", body), 201);
  assert.equal(draft.totalCents, 3802);
  const url = "/quotes/" + draft.id;
  const edited = await ok(
    await call(url, "PUT", { ...body, version: 1, taxCents: 1 }),
    200
  );
  assert.equal(edited.totalCents, 3703);
  assert.equal(edited.subtotalCents, 3702);
  assert.equal(
    (await call(url + "/status", "PATCH", { status: "ACCEPTED", version: 2 }))
      .status,
    409
  );
  await ok(
    await call(url + "/status", "PATCH", { status: "SENT", version: 2 }),
    204
  );
  assert.equal((await call(url, "PUT", { ...body, version: 2 })).status, 409);
  await ok(
    await call(url + "/status", "PATCH", { status: "ACCEPTED", version: 3 }),
    204
  );
  assert.equal(
    (
      await call("/bookings/" + job.id + "/link", "PUT", {
        customerId: other.id,
        propertyId: null,
      })
    ).status,
    409
  );
  const track = await fetch(
    intake.trackingUrl.replace("/track/", "/api/bookings/track/")
  );
  assert.equal(track.status, 200);
  assert.doesNotMatch(
    await track.text(),
    /STAFF ONLY|PRIVATE|customerId|propertyId|quotation/i
  );
  const bill = { quoteId: draft.id, dueOn: "2099-01-01" };
  assert.ok((await ok(await call("/invoice-options"),200)).some(o=>o.id===draft.id));
  if(process.env.FMD_INTAKE_BROWSER==="1"){
    const {verifyIntake}=await import("./helpers/intake-browser.mjs");
    await verifyIntake(appUrl,cookie);
  }
  const invoice = await ok(await call("/invoices", "POST", bill), 200);
  assert.ok(!(await ok(await call("/invoice-options"),200)).some(o=>o.id===draft.id));
  assert.equal(invoice.totalCents, 3703);
  assert.equal(invoice.status, "DRAFT");
  assert.equal(
    (await ok(await call("/invoices", "POST", bill), 200)).id,
    invoice.id
  );
  const invoiceUrl = "/invoices/" + invoice.id;
  assert.equal((await fetch(endpoint + invoiceUrl)).status, 401);
  await ok(await call(invoiceUrl + "/issue", "POST"), 204);
  assert.equal((await call(invoiceUrl + "/issue", "POST")).status, 409);
  assert.equal((await ok(await call(invoiceUrl), 200)).status, "ISSUED");
  const link = await ok(await call(invoiceUrl + "/link", "POST"), 200);
  const token = link.path.split("#")[1];
  const readInvoice = token =>
    fetch(appUrl + "/api/invoice-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  assert.equal((await readInvoice(token + "x")).status, 403);
  const visible = await ok(await readInvoice(token), 200);
  const printView=await fetch(appUrl+"/api/invoice-view",{method:"POST",headers:{"Content-Type":"application/json",Accept:"text/html","X-Invoice-Language":"fr"},body:JSON.stringify({token})});
  assert.equal(printView.status,200);
  assert.match(printView.headers.get("cache-control"),/no-store/);
  const markup=await printView.text();
  assert.match(markup,/Facture/);
  assert.match(markup,/Solde dû/);
  assert.ok(!markup.includes(token)&&!markup.includes("paymentIntentId"));
  const payload=invoice.id+"."+(Date.now()+60000);
  const payToken=payload+"."+createHmac("sha256","synthetic-session-secret-at-least-thirty-two-characters").update("service-payment-v1/"+payload).digest("base64url");
  const guest=(token,pay)=>fetch(appUrl+"/api/pay-service",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,pay})});
  assert.equal((await guest(token)).status,403);
  assert.equal((await guest(payToken+"x")).status,403);
  const details=await ok(await guest(payToken),200);
  assert.equal(details.due,3703);
  assert.equal(details.customerName,undefined);
  assert.equal(details.canPay,false);
  assert.equal((await guest(payToken,{cents:3703,deposit:false})).status,404);
  assert.equal(visible.totalCents, 3703);
  assert.equal(visible.createdBy, undefined);
  const consultationUrl = "/bookings/" + job.id + "/consultation";
  const consultConfig = {
    quoteId: draft.id,
    serviceType: "Remote assessment",
    durationMinutes: 20,
    availability: "Weekdays",
    scheduledLocal: "2090-01-01T12:00",
    meetingUrl: "https://meet.google.com/abc-defg-hij",
  };
  assert.equal(
    (await call(consultationUrl, "POST", consultConfig)).status,
    409
  );
  const receipt = {
    method: "BANK_TRANSFER",
    reference: "synthetic-bank-1",
    cents: 100,
  };
  await ok(await call(invoiceUrl + "/offline", "POST", receipt), 204);
  await ok(await call(invoiceUrl + "/offline", "POST", receipt), 204);
  assert.equal((await ok(await readInvoice(token), 200)).paidCents, 100);
  assert.equal(
    (
      await call(invoiceUrl + "/offline", "POST", {
        ...receipt,
        reference: "too-much",
        cents: 3703,
      })
    ).status,
    409
  );
  await ok(
    await call(invoiceUrl + "/offline", "POST", {
      ...receipt,
      reference: "synthetic-bank-2",
      cents: 3603,
    }),
    204
  );
  const paid = await ok(await call(invoiceUrl), 200);
  assert.equal(paid.status, "PAID");
  assert.equal(paid.payments.length, 2);
  assert.equal((await call(consultationUrl, "POST", consultConfig)).status, 409);
  assert.equal((await call(consultationUrl, "POST", {
    ...consultConfig, meetingUrl: "https://meet.google.com/landing",
  })).status, 400);
  // Replace the offline fixture in the disposable database with a synthetic
  // settlement through the same local handler used by verified Stripe events.
  // The fixture app and the test use separate SQLite connections. Wait for
  // the session write to finish before resetting this synthetic invoice.
  for(let attempt=0;;attempt++){
    try{
      await prisma.invoicePayment.deleteMany({ where: { invoiceId: paid.id } });
      break;
    }catch(error){
      if(attempt>=2||!String(error).includes("Timed out during query execution"))throw error;
      await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
    }
  }
  await prisma.invoice.update({ where: { id: paid.id }, data: { paidCents: 0, status: "ISSUED" } });
  const callPayment = await prisma.paymentAttempt.create({ data: {
    invoiceId: paid.id, requestKey: "consultation-fixture", provider: "STRIPE",
    cents: 3703, checkoutSessionId: "cs_live_consultationfixture",
  } });
  const { settleVerifiedStripeCheckout } = await import("../server/stripe-test-settlement.ts");
  await settleVerifiedStripeCheckout({
    eventId: "evt_consultationfixture", kind: "SUCCEEDED", sessionId: callPayment.checkoutSessionId,
    attemptId: callPayment.id, paymentIntentId: "pi_consultationfixture", cents: callPayment.cents,
  });
  assert.equal((await ok(await fetch(track.url), 200)).booking.paymentStatus, "PAID");
  const scheduledConsultation = {
    ...consultConfig,
    meetingUrl: consultConfig.meetingUrl + "?authuser=1",
  };
  const scheduled = await ok(
    await call(consultationUrl, "POST", scheduledConsultation),
    201
  );
  assert.equal(scheduled.durationMinutes, 20);
  assert.equal(scheduled.meetingUrl, "https://meet.google.com/abc-defg-hij");
  const rescheduled = await ok(
    await call(consultationUrl, "POST", {
      ...scheduledConsultation,
      scheduledLocal: "2090-01-02T12:00",
    }),
    201
  );
  assert.notEqual(rescheduled.scheduledAt, scheduled.scheduledAt);
  const confirmedTrackingResponse = await fetch(track.url);
  const confirmedTracking = await ok(confirmedTrackingResponse, 200);
  assert.equal(confirmedTracking.booking.status, "CONFIRMED");
  assert.equal(confirmedTracking.booking.consultation.meetingUrl, consultConfig.meetingUrl);
  assert.equal(confirmedTracking.booking.timeZone, "America/Toronto");
  assert.match(confirmedTrackingResponse.headers.get("cache-control"), /no-store/);
  assert.match(confirmedTrackingResponse.headers.get("referrer-policy"), /no-referrer/);
  const visitDate = new Date(Date.now() + 7 * 86400000);
  while ([0, 6].includes(visitDate.getUTCDay())) visitDate.setUTCDate(visitDate.getUTCDate() + 1);
  const dateForCall = visitDate.toISOString().slice(0, 10);
  const visitRequest = (path, body) => fetch(appUrl + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const visitToken = new URL(track.url).pathname.split("/").pop();
  const viewCall = { token: visitToken, action: "view", date: dateForCall };
  const openings = await ok(await visitRequest("/api/openings", {
    date: dateForCall, remote: true, zone: "America/Vancouver",
  }), 200);
  assert.ok(openings.slots.length > 0);
  const callView = await ok(await visitRequest("/api/visit", viewCall), 200);
  assert.equal(callView.movable, true);
  assert.equal(callView.start, rescheduled.scheduledAt);
  const change = { ...viewCall, action: "move", start: callView.slots[0], previous: callView.start };
  assert.equal((await ok(await visitRequest("/api/visit", change), 200)).remote, true);
  assert.equal((await visitRequest("/api/visit", change)).status, 409);
  assert.equal((await ok(await fetch(track.url), 200)).booking.consultation.scheduledAt, change.start);
  const remaining = await ok(await visitRequest("/api/openings", {
    date: dateForCall, remote: true, zone: "America/Vancouver",
  }), 200);
  assert.equal(remaining.slots.length, openings.slots.length - 1);
  const reminders = await prisma.bookingNotice.findMany({
    where: { bookingId: job.id, status: { startsWith: "REMOTE_REMINDER_" }, state: "queued" },
  });
  assert.deepEqual(reminders.map(n => n.appointment), [change.start, change.start]);
  await prisma.paymentAttempt.update({ where: { id: callPayment.id }, data: { refundedCents: 1 } });
  assert.equal((await ok(await fetch(track.url), 200)).booking.consultation, null);
  await prisma.paymentAttempt.update({ where: { id: callPayment.id }, data: { refundedCents: 0 } });
  if (process.env.FMD_INTAKE_BROWSER === "1") {
    const { verifyRemoteConsultationBrowser } = await import(
      "./helpers/remote-consultation-browser.mjs"
    );
    await verifyRemoteConsultationBrowser(appUrl, intake.trackingUrl, "scheduled");
  }
  if (process.env.FMD_COMMERCIAL_BROWSER === "1") {
    const { verifyRemoteManagementBrowser } = await import(
      "./helpers/remote-consultation-browser.mjs"
    );
    await verifyRemoteManagementBrowser(appUrl, cookie, job.id);
  }
  const imminentStart = new Date(Date.now() + 1500);
  await prisma.remoteConsultation.update({
    where: { bookingId: job.id },
    data: { scheduledAt: imminentStart },
  });
  await prisma.booking.update({
    where: { id: job.id },
    data: { appointmentTime: imminentStart.toISOString() },
  });
  assert.equal(
    (
      await call(consultationUrl + "/complete", "POST", {
        outcome: "Too early",
        customerSummary: "Synthetic summary",
      })
    ).status,
    409
  );
  await new Promise(resolve => setTimeout(resolve, 1600));
  assert.equal((await ok(await visitRequest("/api/visit", viewCall), 200)).movable, false);
  await ok(
    await call(consultationUrl + "/complete", "POST", {
      outcome: "Private synthetic consultation outcome",
      customerSummary: "Synthetic customer summary",
    }),
    204
  );
  if (process.env.FMD_INTAKE_BROWSER === "1") {
    const { verifyRemoteConsultationBrowser } = await import(
      "./helpers/remote-consultation-browser.mjs"
    );
    await verifyRemoteConsultationBrowser(appUrl, intake.trackingUrl, "completed");
  }
  assert.equal(
    (
      await call(consultationUrl + "/complete", "POST", {
        outcome: "Duplicate",
        customerSummary: "Duplicate",
      })
    ).status,
    409
  );
  assert.doesNotMatch(
    await (await fetch(track.url)).text(),
    /Private synthetic consultation outcome/
  );
  assert.match(await (await fetch(track.url)).text(), /Synthetic customer summary/);
  const maintenanceTech = await prisma.technician.create({data:{name:"Agreement fixture",phone:"5145550102",email:"agreement-tech@example.invalid",province:"QC",city:"MONTREAL",baseFsa:"H2X",serviceRadiusKm:50,experience:"Maintenance",notes:"",available:true,status:"APPROVED"}});
  await prisma.serviceGrant.create({data:{technicianId:maintenanceTech.id,province:"QC",city:"MONTREAL",category:"MAINTENANCE",evidence:"Synthetic",expiresOn:"2099-01-01",reviewer:"fixture"}});
  await prisma.portalAccount.create({data:{email:maintenanceTech.email,name:maintenanceTech.name,passwordHash:"synthetic-fixture-only",kind:"TECHNICIAN",technicianId:maintenanceTech.id}});
  await call("/delivery/coverage","PUT",{province:"QC",city:"Montréal",category:"MAINTENANCE",evidence:"Synthetic",verified:true,active:true});
  const maintenanceUrl = "/properties/" + site.id + "/agreements";
  const agreement = await ok(
    await call(maintenanceUrl, "POST", {
      scope: "Monthly service",
      startOn: "2028-01-31",
      endOn: "2029-01-31",
      months: 1,
      cents: 5000,
      authorization: "Synthetic signed agreement",
    }),
    201
  );
  const generate = period =>
    call("/agreements/" + agreement.id + "/occurrences", "POST", { period });
  const occurrence = await ok(await generate(0), 200);
  assert.equal((await ok(await generate(0), 200)).id, occurrence.id);
  assert.equal((await ok(await generate(1), 200)).dueOn, "2028-02-29");
  assert.equal(
    (await ok(await call(maintenanceUrl), 200))[0].nextOn,
    "2028-03-31"
  );
  await ok(
    await call("/agreements/" + agreement.id, "PATCH", { status: "SUSPENDED" }),
    204
  );
  assert.equal((await generate(2)).status, 409);
  const maintenanceBill = await ok(
    await call("/invoices", "POST", {
      quoteId: occurrence.quoteId,
      dueOn: "2028-02-01",
    }),
    200
  );
  assert.equal(maintenanceBill.totalCents, 5000);
  const mb = "/invoices/" + maintenanceBill.id;
  await ok(await call(mb + "/issue", "POST"), 204);
  const attempt = await ok(
    await call(mb + "/sandbox-attempts", "POST", {
      requestKey: "maintenance-synthetic",
    }),
    200
  );
  assert.equal(attempt.cents, 5000);
  const simulate = (id, kind, cents, valid = true) => {
    const body = JSON.stringify({
        id,
        kind,
        cents,
        currency: "CAD",
        attemptId: attempt.id,
      }),
      ts = String(Math.floor(Date.now() / 1000));
    return fetch(appUrl + "/api/payment-sandbox/events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-fmd-timestamp": ts,
        "x-fmd-signature": createHmac(
          "sha256",
          valid ? sandboxSigningKey : "wrong-key"
        )
          .update(ts + "." + body)
          .digest("hex"),
      },
      body,
    });
  };
  assert.equal(
    (await simulate("payment1", "SUCCEEDED", 5000, false)).status,
    403
  );
  assert.equal((await simulate("payment1", "SUCCEEDED", 4900)).status, 409);
  await ok(await simulate("payment1", "SUCCEEDED", 5000), 204);
  await ok(await simulate("payment1", "SUCCEEDED", 5000), 204);
  await ok(await simulate("refund1", "REFUND", 1500), 204);
  assert.equal((await ok(await call(mb), 200)).paidCents, 3500);
  const { verifyDelivery } = await import("./helpers/delivery-lifecycle.mjs");
  await verifyDelivery(call, endpoint, draft, body, prisma);
  const completed = await (await fetch(track.url)).text();
  assert.match(completed, /Work finished/);
  assert.doesNotMatch(
    completed,
    /PRIVATE JOB|PRIVATE TECH|Assembled|Screws|technicianId|labourMinutes/
  );
  const exportURL = appUrl+"/api/bookings/export";
  const download = query => fetch(exportURL+query,{headers:{cookie}});
  assert.equal((await fetch(exportURL)).status,401);
  assert.equal((await download("?workflow=INVALID")).status,400);
  const csvResult=await download("?search=Remote%20fixture");
  assert.equal(csvResult.status,200);
  assert.match(csvResult.headers.get("cache-control"), /no-store/);
  const csvText=await csvResult.text();
  assert.match(csvText,/Remote fixture/);
  assert.doesNotMatch(csvText,/Caller Test|Sample enquiry/);
  assert.doesNotMatch(await (await download("?status=CANCELLED")).text(),/Remote fixture/);
  if(process.env.FMD_REVIEW_BROWSER==="1"){
    const {checkReviews}=await import("./helpers/review-browser.mjs");
    await checkReviews(appUrl);
  }
  if(process.env.FMD_PUSH_BROWSER==="1"){
    const {checkTaps}=await import("./helpers/push-browser.mjs");
    await checkTaps(appUrl,cookie,savedCall.id,paid.id);
  }
  if (process.env.FMD_ADMIN_SWEEP === "1") {
    const { managementSweep } = await import("./helpers/management-sweep.mjs");
    await managementSweep(appUrl, cookie);
  }
  if (process.env.FMD_COMMERCIAL_BROWSER === "1") {
    const { verifyCommercialBrowser } = await import(
      "./helpers/commercial-browser.mjs"
    );
    await verifyCommercialBrowser(appUrl, cookie, job.id);
  }
});
