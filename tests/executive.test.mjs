import test from "node:test";
import assert from "node:assert/strict";
import { totp } from "../server/executive-security.ts";
import { cityPages } from "../shared/service-guide.ts";
import { resolveSeoPage, sitemapRoutes } from "../shared/seo.ts";
import { offerSchema } from "../server/command.ts";
test("authenticator six-digit RFC 6238 suffix and invalid key", () => {
  assert.equal(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1), "287082");
  assert.throws(() => totp("bad", 1));
});
test("offer rules reject fractional, oversized and malformed offers", () => {
  const valid = { code: "test-10", percent: 10, expires: "2028-01-01" };
  assert.equal(offerSchema.parse(valid).code, "TEST-10");
  for (const change of [
    { percent: 101 },
    { percent: 0 },
    { percent: 0.3 },
    { expires: "2028-02-31" },
    { code: "<b>" },
  ])
    assert.equal(offerSchema.safeParse({ ...valid, ...change }).success, false);
});
test("all city links resolve to unique bilingual service pages", () => {
  assert.equal(new Set(cityPages.map(p => p.path)).size, 39);
  for (const p of cityPages) {
    assert.ok(sitemapRoutes.includes(p.path));
    assert.equal(resolveSeoPage(p.path).path, p.path);
    assert.ok(p.frenchTitle.includes(p.city) && p.title.includes(p.city));
  }
});
