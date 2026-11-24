// Owner review only. Build after the real, loopback Chromium recordings are complete.
import { copyFile, mkdir, writeFile, stat } from "node:fs/promises";
import { resolve, join, relative, isAbsolute } from "node:path";
const dir = process.env.FMD_APEX_ARTIFACTS;
if (
  !dir ||
  (!isAbsolute(relative(process.cwd(), resolve(dir))) &&
    !relative(process.cwd(), resolve(dir)).startsWith(".."))
)
  throw Error("Choose an evidence directory outside the checkout");
const preview =
  "http://127.0.0.1:" +
  Number(process.env.FMD_APEX_PORT || 4186) +
  "/entrance.html";
const dest = resolve("dist/public/entrance-motion-review");
await mkdir(dest, { recursive: true });
const files = ["desktop", "mobile"].flatMap(k => [
  k + "-motion.webm",
  k + "-walkthrough.webm",
  k + "-entrance.png",
]);
for (const file of files) {
  if (!(await stat(join(dir, file))).size)
    throw Error("Missing browser evidence: " + file);
  await copyFile(join(dir, file), join(dest, file));
}
const brandAssets = [
  ["client/public/apex/instrument-normal.woff2", "display.woff2"],
  ["client/public/img5150-transparent.png", "fixmydoor-logo.png"],
  ["client/src/brand.css", "brand.css"],
];
for (const [source, name] of brandAssets) {
  for (const target of [dest, dir]) await copyFile(resolve(source), join(target, name));
}
const roles = [
  [
    "Customer",
    "Quotation",
    "Door alignment",
    "Deposit requested",
    "View quotation",
    "Keep the amount due, payment status and receipt together.",
  ],
  [
    "Technician",
    "Assigned work",
    "Entrance adjustment",
    "Scheduled",
    "View job",
    "Put the next visit and its permitted action within thumb reach.",
  ],
  [
    "Business",
    "Managed properties",
    "Quarterly maintenance",
    "Visit scheduled",
    "View property",
    "Keep the property name beside each request, quotation and invoice.",
  ],
  [
    "Staff",
    "Service requests",
    "New installation enquiry",
    "Awaiting assignment",
    "Review request",
    "Keep assignment status and the next dispatch action in the same row.",
  ],
];
const portraits = roles
  .map(
    ([role, section, title, status, action, description]) =>
      `<article><header><span>${role}</span><small>${section}</small></header><h3>${title}</h3><p class="status">${status}</p><details><summary>${action}</summary><p>${description}</p></details></article>`
  )
  .join("");
const film = (kind, title) =>
  `<figure><figcaption>${title}</figcaption><video controls playsinline preload="metadata" poster="${kind}-entrance.png" aria-label="${title}"><source src="${kind}-motion.webm" type="video/webm"></video><a href="${kind}-walkthrough.webm">Watch the service request walkthrough</a></figure>`;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Project Apex · motion review</title><link rel="stylesheet" href="brand.css"><style>
@font-face{font-family:Apex;src:url(display.woff2)}*{box-sizing:border-box}body{margin:0;background:var(--fmd-cream);color:var(--fmd-ink);font:16px/1.55 system-ui,sans-serif}main{max-width:1280px;margin:auto;padding:clamp(20px,5vw,72px)}.mast,article header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:1px solid var(--fmd-line);padding-bottom:15px}.mast img{display:block;width:auto;height:62px;max-width:45%}h1,h2,h3{color:var(--fmd-heading)}.mast span,article small{font-size:13px}.intro{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:30px 0}h1,h2,h3,figcaption{font:normal clamp(40px,6vw,90px)/1.04 Apex,Georgia,serif;margin:0}h2{font-size:clamp(32px,4vw,52px)}h3{font-size:clamp(27px,3vw,38px);margin:20px 0 7px}a,summary{color:var(--fmd-brown)}a.cta{display:inline-flex;align-items:center;min-height:48px;text-decoration:none;background:var(--fmd-action);color:white;padding:10px 18px;border-radius:3px}.films{display:grid;grid-template-columns:2.6fr 1fr;gap:18px;align-items:start}.films figure{margin:0;min-width:0}figcaption{font:600 14px/1.5 system-ui,sans-serif;margin:0 0 10px}video{display:block;width:100%;border:1px solid var(--fmd-line);background:var(--fmd-ink)}.roles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}section{padding:42px 0 10px}section>p{max-width:64ch}article{padding:20px;background:var(--fmd-surface);border:1px solid var(--fmd-line);border-radius:3px}article header{font-weight:600}article small{font-weight:400}.status{font-size:14px;color:var(--fmd-muted)}.roles summary{cursor:pointer;font-weight:600;min-height:44px;padding:10px 0}a:focus-visible,summary:focus-visible{outline:3px solid var(--fmd-brown);outline-offset:3px}@media(max-width:680px){.roles,.films{grid-template-columns:1fr}.films figure:last-child video{max-width:390px}section{padding-top:30px}}
</style><main><div class="mast"><img src="fixmydoor-logo.png" alt="FixMyDoor Services" width="1280" height="698"><span>Project Apex · owner review</span></div><div class="intro"><h1>The entrance in motion</h1><a class="cta" href="${preview}">Open interactive entrance ↗</a></div>
<div class="films">${film("desktop", "Desktop walkthrough")}${film("mobile", "Phone walkthrough · Chromium emulation")}</div>
<section><h2>One identity across four portals</h2><p>These local design samples use illustrative records.</p><div class="roles">${portraits}</div></section></main></html>`;
await writeFile(join(dir, "index.html"), html);
await writeFile(join(dest, "index.html"), html);
console.log(
  "Review films and four role samples published in the local preview."
);
