import {campaignCopy,consolePages} from "@shared/growth";
import { useState, useEffect } from "react";
import axios from "axios";
import { regionalPages } from "@shared/service-guide";
import type { command } from "../../../server/command";
import "./executive.css";
const api = "/api/admin/command";
type Data = Awaited<ReturnType<typeof command>>;
const cad = (n: number) =>
  (n / 100).toLocaleString("en-CA", { currency: "CAD", style: "currency" });
const grid: Record<string, string> = {
  YT: "1/1",
  NT: "1/2",
  NU: "1/3",
  BC: "2/1",
  AB: "2/2",
  SK: "2/3",
  MB: "2/4",
  ON: "3/4",
  QC: "3/5",
  NL: "2/6",
  NB: "4/5",
  PE: "3/6",
  NS: "4/6",
};
export function Executive({
  regions,
  version,
  month,
}: {
  regions: { region: string; net: number; requests: number }[];
  version: number;
  month: string;
}) {
  const [data, set] = useState<Data>(),
    [q, search] = useState(""),
    [area, pick] = useState("ON"),
    [error, fail] = useState(""),
    [rev, refresh] = useState(0),
    [cost, amount] = useState(""),
    [offer, select] = useState(""),
    [results, show] = useState<string[]>([]),
    [fr, french] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      axios
        .get(api, { params: { q }, signal: ctl.signal })
        .then(r => {
          set(r.data);
          fail("");
        })
        .catch(() => {
          if (!ctl.signal.aborted) fail("Could not load the command centre.");
        });
    }, 250);
    return () => {
      ctl.abort();
      clearTimeout(timer);
    };
  }, [version, q, rev]);
  const region = regionalPages.find(r => r.code === area)!;
  const row = (code: string) => regions.find(r => r.region === code);
  const links = [
    ["Customers", "/admin/commercial#customers"],
    ["Invoices", "/admin/commercial#invoices"],
    ["Dispatch", "/admin/commercial#delivery"],
    ["Quotes", "/admin/commercial#quotes"],
    ["Bookings", "/admin/commercial#bookings"],
    ["Technicians", "/admin/recruitment"],
    ["Email", "#Messages"],
    ["Security", "#Security"],
    ["Tasks", "#Tasks"],
  ];
  const campaign = (path: string, tag: string) =>
    location.origin +
    path +
    "?utm_source=fixmydoor&utm_medium=outreach&utm_campaign=" +
    tag +
    "-" +
    area.toLowerCase() + "&region=" + area +
    (fr ? "&lang=fr" : "");
  const chosen = data?.offers.find(o => o.code === offer);
  return (
    <section className="exec">
      <h2>Executive command centre</h2>
      <input
        type="search"
        placeholder="Find customers, actions or staff events"
        aria-label="Command search"
        value={q}
        onChange={e => search(e.target.value)}
        maxLength={80}
      />
      <div className="ex-links">
        {links
          .filter(([n]) => n.toLowerCase().includes(q.toLowerCase()))
          .map(([n, url]) => (
            <a key={n} href={url}>
              {n} ↗
            </a>
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          {data.logins > 0 && (
            <a role="alert" href="#Security">
              ⚠ {data.logins} unsuccessful executive sign-ins in 24 hours.
              Review sessions.
            </a>
          )}
          <div className="ex-stats">
            {[
              ["Pending", data.pending, "#Schedule"],
              ["Unread", data.unread, "#Messages"],
              ["Tasks due", data.due, "#Tasks"],
              ["Failed emails", data.failed, "#Messages"],
            ].map(([label, count, href]) => (
              <a key={label} href={String(href)}>
                {label}
                <strong>{count}</strong>
              </a>
            ))}
          </div>
          <details open={!!q || undefined}>
            <summary>
              Customer directory · {data.people.length} matches shown
            </summary>
            {data.people.map(p => (
              <a
                className="ex-line"
                key={p.id}
                href={"/admin/commercial#customer/" + p.id}
              >
                {p.name} →
                <small>
                  {p.category} · {p.referral} · {p._count.bookings} bookings ·{" "}
                  {p._count.properties} properties · {p._count.quotations}{" "}
                  quotes
                </small>
              </a>
            ))}
          </details>
          <details>
            <summary>Daily summaries · 7 am Toronto</summary>
            {!data.history.length && <p>First snapshot pending.</p>}
            {data.history.map(h => (
              <p key={h.date}>
                {h.date} · {h.pending} pending · {h.unread} unread · {h.due}{" "}
                tasks due · {h.failed} email failures
              </p>
            ))}
          </details>
          <details>
            <summary>Staff activity · latest 40</summary>
            {data.events.map((e, i) => (
              <p className="ex-line" key={i}>
                {e.role} · {e.action}
                <small>
                  {e.entityType} · {new Date(e.createdAt).toLocaleString()}
                </small>
              </p>
            ))}
          </details>
          <details>
            <summary>
              Quote follow-ups ({data.quotes.length}) & surveys (
              {data.surveys.length})
            </summary>
            <p>Open quotes created at least three days ago</p>
            {data.quotes.map(o => (
              <a
                className="ex-line"
                key={o.id}
                href={"/admin/commercial#quote/" + o.id}
              >
                {o.description} · expires {o.expiresOn} →
              </a>
            ))}
            <p>Awaiting completion feedback · last 30 days</p>
            {data.surveys.map(j => (
              <span key={j.id}>{j.reference} </span>
            ))}
            <p>
              n8n reporting endpoint ·{" "}
              {data.n8n ? "configured" : "awaiting connection"}
            </p>
          </details>
          <h3>Canada · {month}</h3>
          <small>Select a region to compare requests and net payments.</small>
          <div className="ex-map">
            {regionalPages.map(({ code }) => (
              <button
                type="button"
                style={{ gridArea: grid[code] }}
                aria-pressed={code === area}
                onClick={() => pick(code)}
                key={code}
              >
                {code}
                <small>{row(code)?.requests ?? 0}</small>
              </button>
            ))}
          </div>
          <p aria-live="polite">
            <strong>{region.title.split(" |")[0]}</strong> ·{" "}
            {row(area)?.requests ?? 0} requests · {cad(row(area)?.net ?? 0)}
          </p>
          <details>
            <summary>Regional campaigns · {area}</summary>
            <button onClick={() => french(!fr)}>
              {fr ? "Français → English" : "English → Français"}
            </button>
            {(
              [
                ["Property managers", "/services/commercial", "commercial"],
                [
                  "Technician recruitment",
                  "/technician-application",
                  "recruit",
                ],
                ["Service coverage", region.path, "local"],
              ] as const
            ).map(([label, path, tag]) => (
              <label key={tag}>
                {label}
                <textarea readOnly rows={5} style={{width:"100%",fontSize:16,padding:10}} onFocus={e=>e.target.select()} value={campaignCopy((fr?region.frenchTitle:region.title).split(" |")[0],fr,tag)+" "+campaign(path,tag)}/>
                <input
                  readOnly
                  value={campaign(path, tag)}
                  onFocus={e => e.target.select()}
                />
              </label>
            ))}
            <a href="https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Afixmydoor.ca" target="_blank" rel="noreferrer">Open verified Search Console property ↗</a>
            <a href="https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Afixmydoor.ca" target="_blank" rel="noreferrer">Sitemap status ↗</a>
            <a
              href="https://business.google.com/"
              target="_blank"
              rel="noreferrer"
            >
              Review Google Business Profile ↗
            </a>
            <p>
              Check service areas, bilingual services, hours and booking link.
              List only verified locations.
            </p>
            <button
              onClick={async () => {
                try {
                  const { data } = await axios.get(api + "/search");
                  show(
                    !data.rows
                      ? ["Search Console needs read-only credentials."]
                      : data.rows.length
                        ? data.rows.map(
                            (r: any) =>
                              r.keys[0] +
                              " · " +
                              r.clicks +
                              " clicks · " +
                              r.impressions +
                              " impressions"
                          )
                        : ["No search data."]
                  );
                } catch {
                  show(["Unable to access Search Console."]);
                }
              }}
            >
              Google Search Console · 28 days
            </button>
            <label>Import Search Console Pages.csv · stays on this device
              <input type="file" accept=".csv,text/csv" onChange={async event=>{
                const file=event.target.files?.[0];if(!file)return;
                try{
                  if(file.size>2000000)throw Error();
                  const pages=consolePages(await file.text());if(!pages.length)throw Error();
                  show(pages.map(r=>r.url+" · "+r.clicks+" clicks · "+r.impressions+" impressions"));
                }catch{show(["Select a FixMyDoor Pages.csv export under 2 MB."])}
              }}/>
            </label>
            {results.map(r => (
              <p key={r}>{r}</p>
            ))}
          </details>
          <details>
            <summary>Promotion codes & discounts</summary>
            <p>
              Review each request and apply agreed pricing in the quote. No
              automatic changes to invoices.
            </p>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const form = e.currentTarget;
                const o = Object.fromEntries(new FormData(form));
                try {
                  await axios.post(api + "/offers", {
                    ...o,
                    percent: Number(o.percent),
                  });
                  select(String(o.code).toUpperCase());
                  form.reset();
                  refresh(x => x + 1);
                } catch {
                  fail("Check code, expiry or duplicate offer.");
                }
              }}
            >
              <label>
                Offer code
                <input name="code" required pattern="[a-zA-Z0-9\\-]{4,24}" />
              </label>
              <label>
                Discount %
                <input
                  type="number"
                  name="percent"
                  min="1"
                  max="100"
                  required
                />
              </label>
              <label>
                Expiry
                <input type="date" name="expires" required />
              </label>
              <button>Save offer</button>
            </form>
            <label>
              Recent offers
              <select value={offer} onChange={e => select(e.target.value)}>
                <option value="">Choose code</option>
                {data.offers.map(o => (
                  <option value={o.code} key={o.code}>
                    {o.code} · {o.percent}% · {o.expires}
                  </option>
                ))}
              </select>
            </label>
            <h3>Recent requests with codes</h3>
            {data.referrals.map(b=><a key={b.id} className="ex-line" href={"/admin?tab=jobs&booking="+encodeURIComponent(b.id)}>{b.code} · {b.status} · {new Date(b.createdAt).toLocaleDateString()} →</a>)}
            {chosen && (
              <>
                <label>
                  Eligible pre-tax amount (CAD)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cost}
                    onChange={e => amount(e.target.value)}
                  />
                </label>
                <output>
                  {chosen.expires < data.date
                    ? "Offer expired"
                    : !cost || Number(cost) < 0
                      ? "Enter eligible amount"
                      : "Discounted amount " +
                        cad(Math.round(Number(cost) * (100 - chosen.percent)))}
                </output>
              </>
            )}
          </details>
        </>
      )}
    </section>
  );
}

export function Authenticator() {
  const [state, set] = useState<any>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const path = "/api/admin/authenticator";
  useEffect(() => {
    axios
      .get(path)
      .then(r => set(r.data))
      .catch(() => fail("Unable to check two-factor status."));
  }, []);
  return (
    <section className="exec">
      <h2>Two-factor authentication</h2>
      {error && <p role="alert">{error}</p>}
      {state &&
        (state.enabled ? (
          <strong>Authenticator enabled</strong>
        ) : state.recovery ? (
          <>
            <p>
              Save these single-use recovery codes offline. They appear only
              once.
            </p>
            {state.recovery.map((c: string) => (
              <div key={c}>
                <code>{c}</code>
              </div>
            ))}
            <button onClick={() => set({ enabled: true })}>
              I saved my codes
            </button>
          </>
        ) : (
          <form
            onSubmit={async e => {
              e.preventDefault();
              const form = e.currentTarget;
              lock(true);
              fail("");
              try {
                const result = await axios.post(path, {
                  ...Object.fromEntries(new FormData(form)),
                  challenge: state.challenge,
                });
                form.reset();
                set(result.data);
              } catch {
                fail(
                  "Check your password and the current code. Refresh if setup expired."
                );
              } finally {
                lock(false);
              }
            }}
          >
            <p>
              Use an authenticator app. Enabling this signs out your other
              management sessions.
            </p>
            {state.secret && (
              <>
                <p>
                  Add this setup key manually in your authenticator within ten
                  minutes.
                </p>
                <code>{state.secret}</code>
                <label>
                  Six-digit code
                  <input
                    required
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                  />
                </label>
              </>
            )}
            <label>
              Current password
              <input
                type="password"
                required
                autoComplete="current-password"
                name="password"
              />
            </label>
            <button disabled={busy}>
              {state.secret
                ? "Enable two-factor authentication"
                : "Get setup key"}
            </button>
          </form>
        ))}
    </section>
  );
}
