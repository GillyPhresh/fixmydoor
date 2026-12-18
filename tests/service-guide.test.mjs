import { test } from "node:test";
import assert from "node:assert/strict";
import { regionalPages, guideTopic } from "../shared/service-guide.ts";
import { resolveSeoPage, sitemapRoutes } from "../shared/seo.ts";
import { provinces } from "../shared/regions.ts";
test("Every jurisdiction has one canonical bilingual coverage route", () => {
  assert.deepEqual(
    regionalPages.map(r => r.code),
    provinces
  );
  for (const r of regionalPages) {
    assert.equal(sitemapRoutes.filter(p => p === r.path).length, 1);
    assert.equal(
      resolveSeoPage(r.path + "?lang=fr").frenchTitle,
      r.frenchTitle
    );
    assert.ok(r.cities.length && r.prefixes);
  }
});
test("Service guide prioritizes urgent situations, support and specific services", () => {
  for (const [text, topic] of [
    ["Door hinge", "door-repair"],
    ["Ma porte d’armoire", "furniture"],
    ["réparation de porte", "door-repair"],
    ["cancel door booking", "account"],
    ["remboursement", "help"],
    ["fuite de gaz porte", "emergency"],
    ["video call", "remote"],
    ["random", "unknown"],
  ])
    assert.equal(guideTopic(text), topic);
});
