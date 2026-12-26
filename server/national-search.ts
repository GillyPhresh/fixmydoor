import { provinces, jurisdictionNames } from "../shared/regions";
import { setTimeout as delay } from "node:timers/promises";
const topics = {
  home: [
    '("looking for" OR "need help") ("door repair" OR "furniture assembly" OR "minor repairs")',
    '("je cherche" OR "besoin de") ("réparation de porte" OR "montage de meubles" OR "petits travaux")',
  ],
  business: [
    '("property management" OR condo OR strata OR housing) ("seeking contractors" OR "vendor applications" OR "request for quotes") maintenance',
    '("copropriété" OR "gestion immobilière" OR habitation) ("recherche entrepreneur" OR "appel d’offres" OR "appel de fournisseurs") entretien',
  ],
  trade: [
    '("seeking work" OR "looking for work") ("door installer" OR carpenter OR handyman OR "furniture assembly")',
    '("cherche du travail" OR "recherche emploi") ("installateur de portes" OR menuisier OR "homme à tout faire")',
  ],
};
export function searches() {
  return provinces.flatMap(province =>
    (Object.keys(topics) as (keyof typeof topics)[]).flatMap(kind =>
      topics[kind].map((topic, i) => ({
        province,
        kind,
        lang: i ? "fr" : "en",
        q: '"' + jurisdictionNames[province][i] + '" Canada ' + topic,
      }))
    )
  );
}
type Search = ReturnType<typeof searches>[number];
export type Candidate = Pick<Search, "province" | "kind"> & { url: string };
type Report = {
  enabled: boolean;
  completed: number;
  total: number;
  items: Candidate[];
};
// Search hits are pointers for human verification only. No snippet, inferred
// recipient, URL with a query string, personal profile or address is retained.
// Never follow arbitrary result URLs on the server.
export function candidate(raw: unknown, kind: Search["kind"]) {
  if (typeof raw !== "string" || raw.length > 260 || !URL.canParse(raw)) return;
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    u.search ||
    !/\.(?:ca|com|org)$/.test(u.hostname) ||
    /(?:^|\.)(?:facebook|linkedin|instagram|indeed|reddit|x|tiktok|pinterest|youtube|glassdoor|jobbank|jooble|ziprecruiter|biddingo|merx)\./i.test(
      u.hostname
    )
  )
    return;
  if (
    kind === "business" &&
    /^\/(?:(?:en|fr)\/)?(?:[a-z-]{1,45}\/){0,2}[a-z-]*(?:vendor|supplier|fournisseur|partenaire|procurement|tender|soumission|offres|contractor|entrepreneur)[a-z-]*(?:\/[a-z0-9-]{1,36})?\/?$/i.test(
      u.pathname
    )
  ) {
    if (
      /\/(?:profile|people|person|agents?|team|about-us\/team|users?|contact|staff)\//i.test(
        u.pathname
      )
    )
      return;
  } else if (
    !/^\/(?:(?:en|fr)\/)?(?:jobs?|requests?|postings?|annonces?|classifieds?|wanted|demandes?|tenders?|notices?|bids?|offres?|projects?)\/[0-9a-f-]{3,40}\/?$/i.test(
      u.pathname
    )
  )
    return;
  u.hash = "";
  return u.href.replace(/\/$/, "");
}
export async function nationalSearch(
  key: string | undefined,
  request: typeof fetch = fetch,
  pause = () => delay(1100)
) {
  const jobs = searches();
  const result: Report = {
    enabled: !!key,
    total: jobs.length,
    completed: 0,
    items: [],
  };
  if (!key) return result;
  const seen = new Set<string>();
  let errors = 0;
  for (const job of jobs) {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.search = new URLSearchParams({
      q: job.q,
      count: "10",
      country: "CA",
      search_lang: job.lang,
      freshness: "pw",
      safesearch: "strict",
      result_filter: "web",
    }).toString();
    try {
      const r = await request(url, {
        redirect: "error",
        headers: { "X-Subscription-Token": key, Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) {
        await r.body?.cancel();
        if ([401, 402, 403, 429].includes(r.status)) break;
        throw Error();
      }
      const json = await r.json();
      const links = json?.web?.results ?? [];
      if (
        !Array.isArray(links) ||
        !(json?.query || Array.isArray(json?.web?.results))
      )
        throw Error();
      result.completed++;
      errors = 0;
      for (const link of links.slice(0, 10)) {
        const url = candidate(link?.url, job.kind);
        if (!url || seen.has(url) || result.items.length >= 780) continue;
        result.items.push({ province: job.province, kind: job.kind, url });
        seen.add(url);
      }
    } catch {
      if (++errors >= 3) break;
    }
    await pause();
  }
  // Interleave one result per query before the second result in each
  // region, so duplicates cannot hide the remaining matches downstream.
  const rank = new Map<string, number>();
  const buckets: Candidate[][] = [];
  for (const item of result.items) {
    const group = item.province + "-" + item.kind;
    const i = rank.get(group) || 0;
    (buckets[i] ??= []).push(item);
    rank.set(group, i + 1);
  }
  result.items = buckets.flat();
  return result;
}
