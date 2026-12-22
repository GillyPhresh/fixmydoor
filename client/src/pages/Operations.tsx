import {BillingDesk} from "@/components/Plans";
import {Executive,Authenticator} from "./Executive";
import {
  dayKey,
  visitClock,
  taskState,
  noticeMatches,
  visitCalendar,
} from "@shared/workday";
import { regionalPages } from "@shared/service-guide";
import { jurisdictionNames } from "@shared/regions";
import { useEffect, useState } from "react";
import Earnings from "../components/Earnings";
import axios from "axios";
import {
  ChartColumn,
  ShieldCheck,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Download,
  Mail,
  RefreshCw,
  Wallet,
  ChevronRight,
} from "lucide-react";
import type { operationsReport } from "../../../server/operations";

type Report = Awaited<ReturnType<typeof operationsReport>>;
const money = (value: number) =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
    value / 100
  );
const date = (value: Date | string) =>
  new Date(value).toLocaleString("en-CA", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const sections = [
  "Money",
  "Messages",
  "Schedule",
  "Tasks",
  "Insights",
  "Security",
];
const endpoint = "/api/admin/operations";
function exportCSV(data: Report) {
  const rows = [
    ["Date (Toronto)", "Invoice", "Method", "CAD"],
    ...data.ledger.map(p => [
      p.date,
      p.invoice.number,
      p.method,
      (p.cents / 100).toFixed(2),
    ]),
  ];
  const csv = rows
    .map(row =>
      row
        .map(
          (v, i) =>
            '"' +
            (i !== 3 && /^[\s=+@-]/.test(v) ? "'" : "") +
            v.replaceAll('"', '""') +
            '"'
        )
        .join(",")
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" })
  );
  link.download = "FixMyDoor-" + data.month + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export default function Operations() {
  const [data, set] = useState<Report>(),
    [month, choose] = useState(""),
    [version, refresh] = useState(0),
    [busy, lock] = useState(false),
    [message, say] = useState(""),
    [filter, find] = useState(""),
    [state, flag] = useState("All");
  const [source, setSource] = useState("All"),
    [taskFilter, setTaskFilter] = useState("All"),
    [owner, setOwner] = useState("All"),
    [visitDay, setVisitDay] = useState("");
  const [province, chooseProvince] = useState("AB");
  const [section, show] = useState(
    sections.find(x => location.hash === "#" + x) ?? "Money"
  );
  useEffect(() => {
    const changed = () =>
      show(sections.find(x => location.hash === "#" + x) ?? "Money");
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    axios
      .get<Report>(endpoint, {
        params: { month: month || undefined },
        signal: controller.signal,
        timeout: 20000,
      })
      .then(r => set(r.data))
      .catch(() => {
        if (!controller.signal.aborted)
          say("Could not load records. Refresh to try again.");
      });
    return () => controller.abort();
  }, [month, version]);
  async function save(body: object, feedback: string) {
    lock(true);
    say("");
    try {
      await axios.post(endpoint, body, { timeout: 20000 });
      say(feedback);
      refresh(x => x + 1);
      return true;
    } catch (e) {
      say(
        axios.isAxiosError(e) && e.response?.status === 409
          ? "Record changed or a reminder was already queued this week. Refresh to check."
          : "Could not verify this change. Refresh before trying again."
      );
      return false;
    } finally {
      lock(false);
    }
  }
  const ledger = data?.ledger ?? [],
    invoices = data?.invoices ?? [];
  const paid = ledger.reduce((n, p) => n + Math.max(p.cents, 0), 0),
    refunded = ledger.reduce((n, p) => n - Math.min(p.cents, 0), 0);
  const overdue = invoices.filter(i => i.dueOn < (data?.today ?? ""));
  const visible = invoices.filter(i =>
    (i.number + " " + i.customerName)
      .toLowerCase()
      .includes(filter.toLowerCase())
  );
  const notices =
    data?.notices.filter(n => noticeMatches(n, state, source)) ?? [];
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const localToday = dayKey(new Date(), zone);
  const agenda =
    data?.agenda.filter(
      b => !visitDay || dayKey(new Date(b.appointmentTime!), zone) === visitDay
    ) ?? [];
  const tasks =
    data?.tasks.filter(
      t =>
        (owner === "All" || owner === t.owner) &&
        (taskFilter === "All" ||
          (taskFilter === "Open"
            ? !t.done
            : taskFilter === "Due now"
              ? !t.done && t.due <= data.today
              : taskState(t, data.today) === taskFilter))
    ) ?? [];
  return (
    <div className="ops">
      <div className="ops-head">
        <div>
          <small>FIXMYDOOR SERVICES · CANADA</small>
          <h1>Business centre</h1>
        </div>
        <button
          aria-label="Refresh"
          onClick={() => {
            say("");
            refresh(x => x + 1);
          }}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      {data && (
        <div className="workday">
          <a href="#Schedule" onClick={() => setVisitDay(localToday)}>
            <CalendarDays />
            <span>
              Visits today
              <strong>
                {
                  data.agenda.filter(
                    b =>
                      dayKey(new Date(b.appointmentTime!), zone) === localToday
                  ).length
                }
              </strong>
            </span>
          </a>
          <a
            href="#Tasks"
            onClick={() => {
              setOwner("All");
              setTaskFilter("Due now");
            }}
          >
            <ClipboardCheck />
            <span>
              Tasks due
              <strong>
                {data.tasks.filter(t => !t.done && t.due <= data.today).length}
              </strong>
            </span>
          </a>
          <a
            href="#Messages"
            onClick={() => {
              flag("failed");
              setSource("All");
            }}
          >
            <Mail />
            <span>
              Failed emails
              <strong>
                {data.notices.filter(n => n.state === "failed").length}
              </strong>
            </span>
          </a>
        </div>
      )}
      {data && (
        <small>
          Current report · Next 40 visits in device time · Up to 150 tasks by
          Toronto date · Latest 100 emails per category
        </small>
      )}
      <nav>
        {[
          Wallet,
          Mail,
          CalendarDays,
          ClipboardCheck,
          ChartColumn,
          ShieldCheck,
        ].map((Icon, i) => (
          <a
            href={"#" + sections[i]}
            key={i}
            aria-current={section === sections[i] ? "page" : undefined}
          >
            <Icon size={19} />
            {sections[i]}
          </a>
        ))}
      </nav>
      {message && <p role="status">{message}</p>}
      {!data && !message && <p>Loading records…</p>}
      {data && section==="Insights"&&<Executive month={data.month} version={version} regions={data.insights.regions}/>}
      {data && section==="Security"&&<Authenticator/>}
      {data && section==="Messages"&&<button onClick={()=>window.dispatchEvent(new Event("openInbox"))}>Open customer inbox →</button>}
      {data && section === "Security" && (
        <section>
          <h2>Your management sessions</h2>
          <small>
            Times are shown on this device. Sessions expire automatically.
            Signing out a session leaves your other devices connected.
          </small>
          {!data.sessions.length && (
            <p>No active sessions found. Refresh to check.</p>
          )}
          {data.sessions.map((s, i) => (
            <article key={s.key} className="ops-session">
              <div>
                <strong>
                  {s.current ? "This session" : "Session " + (i + 1)}
                </strong>
                <small>Signed in · {date(s.createdAt)}</small>
                <small>Last active · {date(s.updatedAt)}</small>
                <small>Expires · {date(s.expiresAt)}</small>
              </div>
              {!s.current && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Sign out the session started " +
                          date(s.createdAt) +
                          "?"
                      )
                    )
                      void save(
                        { action: "revokeSession", key: s.key },
                        "Session signed out."
                      );
                  }}
                >
                  Sign out
                </button>
              )}
            </article>
          ))}
          <button
            disabled={busy || !data.sessions.some(s => !s.current)}
            onClick={() => {
              if (
                window.confirm("Sign out all your other management sessions?")
              )
                void save(
                  { action: "signOutOthers" },
                  "Other sessions signed out."
                );
            }}
          >
            Sign out my other sessions
          </button>
          <a href="/admin?tab=alerts">
            Manage phone alerts <ChevronRight />
          </a>
        </section>
      )}
      {data && section === "Insights" && (
        <>
          <div className="ops-head">
            <label>
              Report month · Toronto time
              <input
                type="month"
                min="2000-01"
                max="2099-12"
                value={month || data.month}
                onChange={e => choose(e.target.value)}
              />
            </label>
            <button
              disabled={!ledger.length || (!!month && month !== data.month)}
              onClick={() => exportCSV(data)}
            >
              Payment CSV <Download size={16} />
            </button>
          </div>
          <div className="ops-totals">
            <div>
              New requests<strong>{data.insights.requests}</strong>
            </div>
            <div>
              Now completed<strong>{data.insights.completed}</strong>
            </div>
            <div>
              Now cancelled<strong>{data.insights.cancelled}</strong>
            </div>
            <div>
              Net collected<strong>{money(paid - refunded)}</strong>
            </div>
          </div>
          <div className="ops-cols">
            <section>
              <h2>Most requested services</h2>
              <small>
                Requests created in {data.month}, including cancellations.
              </small>
              {!data.insights.services.length && <p>No requests this month.</p>}
              {data.insights.services.map(s => (
                <article key={s.name} className="ops-rank">
                  <span>{s.name.replaceAll("-", " ")}</span>
                  <strong>{s.count}</strong>
                  <progress
                    aria-label={s.name}
                    value={s.count}
                    max={data.insights.requests}
                  />
                </article>
              ))}
              <h2>Repeat requests</h2>
              <p>
                {data.insights.repeat} of {data.insights.clients} linked
                customers made multiple requests this month.
              </p>
            </section>
            <section>
              <h2>Regional performance</h2>
              <small>
                CAD payments less refunds recorded this month, including
                payments for earlier work. Unattributed records have no linked
                region.
              </small>
              {!data.insights.regions.length && <p>No regional activity.</p>}
              {data.insights.regions.map(r => (
                <article className="ops-session" key={r.region}>
                  <div>
                    <strong>{r.region}</strong>
                    <small>{r.requests} requests</small>
                  </div>
                  <strong>{money(r.net)}</strong>
                </article>
              ))}
            </section>
          </div>
        </>
      )}
      {data && section === "Money" && (
        <>
          <div className="ops-head">
            <label>
              Payment month
              <input
                type="month"
                min="2000-01"
                max="2099-12"
                value={month || data.month}
                onChange={e => choose(e.target.value)}
              />
            </label>
            <button
              disabled={!ledger.length || (!!month && month !== data.month)}
              onClick={() => exportCSV(data)}
            >
              <Download size={16} /> CSV
            </button>
          </div>
          <div className="ops-totals">
            {[
              ["Net collected", paid - refunded],
              ["Refunded", refunded],
              ["Open today", invoices.reduce((n, i) => n + i.balance, 0)],
              ["Past due today", overdue.reduce((n, i) => n + i.balance, 0)],
            ].map(([label, n]) => (
              <div key={label}>
                {label}
                <strong>{money(Number(n))}</strong>
              </div>
            ))}
          </div>
          <small>
            CAD · Monthly payments use Toronto time. Open balances cover all
            dates. Stripe fees are excluded.
          </small>
          <details>
            <summary>Monthly net collections by payment method</summary>
            <div className="ops-totals">
              {["STRIPE", "CASH", "BANK_TRANSFER", "CHEQUE"].map(m => (
                <div key={m}>
                  {m.replace("_", " ")}
                  <strong>
                    {money(
                      ledger
                        .filter(
                          p =>
                            p.method === m ||
                            (m === "STRIPE" && p.method === "STRIPE_REFUND")
                        )
                        .reduce((n, p) => n + p.cents, 0)
                    )}
                  </strong>
                </div>
              ))}
            </div>
          </details>
          <BillingDesk key={"billing-"+version}/>
          <Earnings key={version} />
          <div className="ops-cols">
            <section>
              <h2>Outstanding invoices</h2>
              <input
                type="search"
                placeholder="Find a name or invoice"
                aria-label="Search open invoices"
                value={filter}
                onChange={e => find(e.target.value)}
              />
              {!visible.length && <p>No matching open invoices.</p>}
              {visible.map(i => (
                <article key={i.id}>
                  <a href={"/admin/commercial#invoice/" + i.id}>
                    <span>
                      {i.customerName}
                      <small>
                        {i.number} · Due {i.dueOn}
                      </small>
                    </span>
                    <b>{money(i.balance)}</b>
                  </a>
                  {i.dueOn < data.today && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Queue an overdue email for " + i.number + "?"
                          )
                        )
                          void save(
                            { action: "remind", id: i.id },
                            "Reminder queued. Check Messages for the result."
                          );
                      }}
                    >
                      Send reminder
                    </button>
                  )}
                </article>
              ))}
              <a href="/admin/commercial#invoices">
                All invoices <ArrowRight size={17} />
              </a>
            </section>
            <section>
              <h2>Payments · {data.month}</h2>
              {!ledger.length && <p>No payments recorded this month.</p>}
              {ledger.map((p, i) => (
                <article key={i}>
                  <a href={"/admin/commercial#invoice/" + p.invoice.id}>
                    <span>
                      {p.invoice.number}
                      <small>
                        {p.date} · {p.method.replaceAll("_", " ")}
                      </small>
                    </span>
                    <b>{money(p.cents)}</b>
                  </a>
                </article>
              ))}
              <h2>Pending Stripe checkouts</h2>
              {!data.attempts.length && <p>No checkouts pending.</p>}
              {data.attempts.map(a => (
                <a
                  key={a.invoiceId}
                  href={"/admin/commercial#invoice/" + a.invoiceId}
                >
                  {a.invoice.number} <b>{money(a.cents)}</b>
                </a>
              ))}
            </section>
          </div>
        </>
      )}
      {data && section === "Messages" && (
        <div className="ops-cols">
          <section>
            <h2>Email activity</h2>
            <details style={{marginBlock:16,background:"#fff6e7",border:"1px solid #e5c5a2",borderRadius:14,padding:14}}>
              <summary style={{cursor:"pointer",paddingBlock:8,fontWeight:700}}>Welcome offers · {data.heldOffers} on hold</summary>
              <p>New customer opt-ins stay here for seven days. Opting out removes the customer. Sending is off pending approval, sender details and unsubscribe setup.</p>
              <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
                {["en","fr"].map(lang=><a key={lang} href={endpoint+"/offer-preview?lang="+lang} target="_blank" rel="noreferrer" style={{padding:12,background:"#7d310b",borderRadius:8,color:"white"}}>{lang==="fr"?"Aperçu français":"English preview"}</a>)}
              </div>
            </details>
            <small>
              Latest 100 booking updates and 100 billing notices. Accepted means
              the provider received the email. Skipped means no message was
              sent.
            </small>
            <div className="work-filters">
              <label>
                Delivery status
                <select value={state} onChange={e => flag(e.target.value)}>
                  {[
                    "All",
                    "Attention",
                    "failed",
                    "skipped",
                    "queued",
                    "accepted",
                    ...new Set(
                      data.notices
                        .map(n => n.state)
                        .filter(
                          x =>
                            ![
                              "failed",
                              "skipped",
                              "queued",
                              "accepted",
                            ].includes(x)
                        )
                    ),
                  ].map(x => (
                    <option key={x} value={x}>
                      {x === "Attention"
                        ? "Needs attention"
                        : x[0].toUpperCase() + x.slice(1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Email type
                <select
                  value={source}
                  onChange={e => setSource(e.target.value)}
                >
                  {["All", "Booking", "Billing"].map(x => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <small role="status">{notices.length} matching emails</small>
            {!notices.length && <p>No matching messages.</p>}
            {notices.map(n => (
              <article key={n.id}>
                <a href={n.href}>
                  <span>
                    {n.billing ? "Billing" : "Booking"} ·{" "}
                    {n.label.replaceAll("_", " ")}
                    <small>
                      {date(n.createdAt)} · Attempts {n.attempts}
                    </small>
                  </span>
                  <em data-state={n.state}>{n.state}</em>
                </a>
                {n.state === "failed" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      void save(
                        {
                          action: n.billing ? "retry" : "retryBooking",
                          id: n.id,
                        },
                        "Retry queued."
                      )
                    }
                  >
                    {n.billing ? "Retry billing email" : "Retry booking email"}
                  </button>
                )}
              </article>
            ))}
          </section>
          <section>
            <h2>Executive alerts</h2>
            {data.devices.map(d => (
              <article key={d.owner}>
                {d.owner} · {d.count} registered devices
              </article>
            ))}
            <a href="/admin?tab=alerts">
              Manage this device <ChevronRight />
            </a>
            <h2>Verified job reviews</h2>
            {!data.feedback.length && <p>No signed reviews yet.</p>}
            {data.feedback.map(f => (
              <article key={f.id}>
                <div>
                  <strong>
                    {f.reference} · {f.rating}/5
                  </strong>
                  <small>{date(f.createdAt)}</small>
                  <p>{f.comment}</p>
                </div>
              </article>
            ))}
            <a href="#Security">
              Account security <ChevronRight />
            </a>
            <h2>Configuration</h2>
            <p>Resend · {data.email ? "Configured" : "Unavailable"}</p>
            <p>Live Stripe · {data.stripe ? "Configured" : "Unavailable"}</p>
            <a href="/admin?tab=overview">
              Communication settings <ChevronRight />
            </a>
          </section>
        </div>
      )}
      {data && section === "Schedule" && (
        <div className="ops-cols">
          <section>
            <h2>Agreement renewals · next 30 days and overdue</h2>
            {!data.renewals.length && <p>No renewals due.</p>}
            {data.renewals.map(r => (
              <article key={r.id}>
                <strong>{r.property.label}</strong> · {r.endOn}
              </article>
            ))}
            <h2>Upcoming visits</h2>
            <small>
              Next 40 appointments in your device time zone ·{" "}
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </small>
            <div className="work-filters">
              <label>
                Visit date
                <input
                  type="date"
                  value={visitDay}
                  onChange={e => setVisitDay(e.target.value)}
                />
              </label>
              <button onClick={() => setVisitDay("")}>All dates</button>
            </div>
            <small>
              Calendar files are snapshots. Update your calendar manually if a
              visit changes.
            </small>
            {!agenda.length && (
              <p>No matching confirmed visits in this report.</p>
            )}
            {agenda.map(b => (
              <article key={b.id}>
                <a href={"/admin?tab=jobs&booking=" + b.id}>
                  <span>
                    {date(b.appointmentTime!)}
                    <small>
                      {b.name} · {b.repairType}
                    </small>
                    <small>
                      Appointment time ·{" "}
                      {visitClock(b.appointmentTime!, b.timeZone)}
                    </small>
                  </span>
                  <ChevronRight />
                </a>
                {b.appointmentTime &&
                  /^[A-Za-z0-9_-]{1,48}$/.test(b.id) &&
                  Number.isFinite(Date.parse(b.appointmentTime)) && (
                    <a
                      className="work-download"
                      download="FixMyDoor-visit.ics"
                      href={
                        "data:text/calendar;charset=utf-8," +
                        encodeURIComponent(
                          visitCalendar(b.id, b.appointmentTime)
                        )
                      }
                    >
                      <Download size={17} /> Save to calendar
                    </a>
                  )}
              </article>
            ))}
            <a href="/admin/commercial#delivery">
              Dispatch <ChevronRight />
            </a>
          </section>
          <section>
            <h2>Regional outreach</h2>
            <label>
              Province or territory
              <select
                value={province}
                onChange={e => chooseProvince(e.target.value)}
              >
                {regionalPages.map(r => (
                  <option key={r.code} value={r.code}>
                    {jurisdictionNames[r.code][0]}
                  </option>
                ))}
              </select>
            </label>
            <small>All recorded bookings in {province} by current status</small>
            {!data.outcomes.some(row => row.serviceProvince === province) && (
              <p>No requests recorded.</p>
            )}
            {data.outcomes
              .filter(row => row.serviceProvince === province)
              .map(row => (
                <article key={row.status}>
                  {row.status} · {row._count}
                </article>
              ))}
            <p>Public service links for sharing</p>
            {["en", "fr"].map(lang => (
              <article key={lang}>
                <a
                  href={"/coverage/" + province.toLowerCase() + "?lang=" + lang}
                  target="_blank"
                  rel="noreferrer"
                >
                  {lang === "fr" ? "Français" : "English"} · {province} ↗
                </a>
              </article>
            ))}
            <h2>Requests by region</h2>
            <small>All recorded requests</small>
            {data.regions.map(r => (
              <article key={r.serviceProvince ?? "unknown"}>
                {r.serviceProvince || "Location missing"} · {r._count}
                <meter
                  min={0}
                  max={Math.max(...data.regions.map(x => x._count))}
                  value={r._count}
                />
              </article>
            ))}
            <a href="/admin/coverage">
              Manage service areas <ChevronRight />
            </a>
          </section>
        </div>
      )}
      {data && section === "Tasks" && (
        <div className="ops-cols">
          <section>
            <h2>Assign a follow-up</h2>
            <form
              onSubmit={async e => {
                e.preventDefault();
                const form = e.currentTarget;
                if (
                  await save(
                    {
                      action: "assign",
                      ...Object.fromEntries(new FormData(form)),
                    },
                    "Task assigned."
                  )
                )
                  form.reset();
              }}
            >
              <label>
                Task
                <input
                  required
                  name="title"
                  minLength={2}
                  maxLength={150}
                  placeholder="Review outstanding invoices"
                />
              </label>
              <label>
                Assigned to
                <select name="owner">
                  <option>CEO</option>
                  <option>CTO</option>
                </select>
              </label>
              <label>
                Due date
                <input
                  required
                  name="due"
                  type="date"
                  defaultValue={data.today}
                />
              </label>
              <button disabled={busy}>Add task</button>
            </form>
            <h2>Recent activity</h2>
            {data.audit.map((a, i) => (
              <small key={i}>
                {a.actor} · {a.action} · {date(a.createdAt)}
              </small>
            ))}
          </section>
          <section>
            <h2>Shared tasks</h2>
            <div className="work-filters">
              <label>
                Task status
                <select
                  value={taskFilter}
                  onChange={e => setTaskFilter(e.target.value)}
                >
                  {[
                    "All",
                    "Open",
                    "Due now",
                    "Overdue",
                    "Today",
                    "Upcoming",
                    "Completed",
                  ].map(x => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Assigned to
                <select value={owner} onChange={e => setOwner(e.target.value)}>
                  {["All", "CEO", "CTO"].map(x => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <small role="status">
              {tasks.length} matching tasks · Due now includes overdue tasks and
              today’s work.
            </small>
            {!tasks.length && <p>No matching tasks.</p>}
            {tasks.map(t => (
              <article key={t.id}>
                <strong>{t.title}</strong>
                <small>
                  {t.owner} · {t.due} · {taskState(t, data.today)}
                </small>
                <button
                  disabled={busy}
                  onClick={() =>
                    void save(
                      { action: "toggle", id: t.id, done: !t.done },
                      "Task updated."
                    )
                  }
                >
                  {t.done ? "Reopen" : "Mark complete"}
                </button>
              </article>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
