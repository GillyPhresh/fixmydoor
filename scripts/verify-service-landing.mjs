import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { chromium } from "@playwright/test";

const base = new URL(
  "http://127.0.0.1:" + Number(process.env.FMD_APEX_PORT || 4186)
);
const supplied = process.env.FMD_APEX_ARTIFACTS;
assert.ok(
  supplied && isAbsolute(supplied),
  "Specify the absolute visual artifact directory"
);
const out = resolve(supplied);
const rel = relative(process.cwd(), out);
assert.ok(
  isAbsolute(rel) || rel.split(/[\\/]/)[0] === "..",
  "Keep screenshots outside the checkout"
);
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [320, 740],
    [768, 1024],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      serviceWorkers: "block",
    });
    await ctx.route("**/*", r =>
      new URL(r.request().url()).origin === base.origin
        ? r.continue()
        : r.abort()
    );
    await ctx.addInitScript(() => {
      localStorage.setItem("fixmydoor-cookie-choice-v2", "denied");
      localStorage.setItem("fixmydoor-human-check-v2", "verified");
      localStorage.setItem("fixmydoor-push-choice-v1", "denied");
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(base.origin + "/entrance-motion-review/index.html");
    await p.waitForURL("**/entrance.html");
    for (const fr of [false, true]) {
      if (fr) await p.getByRole("button", { name: "Français" }).click();
      await p
        .getByRole("heading", {
          level: 1, name: fr ? /Réparation de portes/ : /Door, furniture/,
        })
        .waitFor();
      assert.equal(await p.locator("canvas, video").count(), 0);
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
      await p.locator(".card").last().scrollIntoViewIfNeeded();
      await p
        .locator(".repair img")
        .evaluateAll(images => Promise.all(images.map(img => img.decode())));
      await p.evaluate(() => window.scrollTo(0, 0));
      if (width === 1440 || width === 390) {
        const name = width === 1440 ? "desktop" : "mobile";
        await p.screenshot({
          path: resolve(out, name + (fr ? "-fr" : "") + ".png"),
          fullPage: true,
        });
      }
      assert.equal(
        await p.locator("#repair-service").evaluate(el => el.checkValidity()),
        false
      );
    }
    await p.getByRole("button", { name: "English" }).click();
    await p.locator("#repair-service").selectOption("furniture-repair");
    const remote = width < 700;
    await p.locator("#repair-visit").selectOption(remote ? "remote" : "onsite");
    await p.getByRole("button", { name: "Continue request" }).click();
    const next = new URL(p.url());
    assert.equal(next.pathname, "/");
    assert.equal(next.hash, "#booking-form");
    assert.equal(next.searchParams.get("book"), "furniture-repair");
    await p.locator("#booking-form").waitFor();
    await p.waitForFunction(() =>
      Array.from(
        document.querySelectorAll("#booking-form [role=combobox]")
      ).some(el => /furniture repair/i.test(el.textContent))
    );
    await p.waitForFunction(
      remote =>
        Array.from(
          document.querySelectorAll("#booking-form [role=combobox]")
        ).some(el =>
          (remote ? /remote consultation/i : /on-site visit/i).test(
            el.textContent
          )
        ),
      remote
    );
    assert.deepEqual(errors, []);
    console.log(
      width +
        "px: English/French, photographs, service selection and actual booking prefill passed"
    );
    await ctx.close();
  }
} finally {
  await browser.close();
}
