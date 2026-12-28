import {rateName,localizedScope} from "@shared/service-prices";
import { useEffect, useState } from "react";
import axios from "axios";
import "./desk.css";
const cad = (n: number) => "CA$" + (n / 100).toFixed(2);
export async function buyNow(token:string,rate:Rate,fr:boolean,method='full',expected?:number){
 const {data}=await axios.post("/api/visit",{token,action:"buy",rate,method,expected},{timeout:18000});
 if(method!=="deposit"&&method!=="full"){
 if(!data.pay?.startsWith("/api/pay-service#"))throw Error();
 try{sessionStorage.setItem("fmd-fr",String(fr))}catch{}
 return window.location.assign(data.pay)
 }
 return openPayment(data,expected??rate.cents,fr,method==="deposit");
}
export async function openPayment(data:{pay:string},cents:number,fr:boolean,deposit=false){
 if(typeof data.pay!=="string"||!data.pay.startsWith("/api/pay-service#"))throw Error();
 const invoiceToken=data.pay.split("#")[1];
 try{
   const session=await axios.post("/api/pay-service",{token:invoiceToken,pay:{cents,deposit}},{timeout:18000});
   const url=new URL(session.data.url);
   if(url.origin!=="https://checkout.stripe.com"||url.username||url.password||!session.data.attempt)throw Error();
   try{sessionStorage.setItem("fmd-pay-"+session.data.attempt,invoiceToken);sessionStorage.setItem("fmd-fr",String(fr))}catch{}
   window.location.assign(url.href);
 }catch{window.location.assign(data.pay)}
}
export type Rate = { saving?:{kind:string;cents:number}; code: string; scope: string; cents: number; enabled: boolean };
type Visit = {
  zone: string;
  pay?: string;
  quote?:{id:string;version:number;cents:number;scope:string};
  rate?: Rate;
  start?: string;
  end?: string;
  movable: boolean;
  eta?: string;
  slots: string[];
  messages: { staff: boolean; text: string; action: string }[];
};
export function VisitTools({
  token,
  fr = false,
  short = false,
}: {
  token: string;
  fr?: boolean;
  short?: boolean;
}) {
  const t = (a: string, b: string) => (fr ? b : a);
  const [v, set] = useState<Visit>(),
    [date, day] = useState(""),
    [note, say] = useState(""),
    [busy, lock] = useState(false);
  async function refresh(d = date) {
    const r = await axios.post("/api/visit", {
      token,
      action: "view",
      date: d || undefined,
    });
    set(r.data);
  }
  useEffect(() => {
    if (token)
      refresh().catch(() =>
        say(
          t("Visit tools unavailable. Please refresh.", "Actualisez la page.")
        )
      );
  }, [token]);
  async function run(action: string, more: object) {
    lock(true);
    say("");
    try {
      if(action==="buy"&&v?.rate)return await buyNow(token,v.rate,fr);
      const r = await axios.post("/api/visit", { token, action, ...more });
      if (action === "move" && r.data.remote) {
        location.reload();
        return;
      }
      if(action==="accept"&&v?.quote&&v.quote.cents<=50000)return await openPayment(r.data,v.quote.cents,fr);
      if (r.data.pay) {
        location.assign(r.data.pay);
        return;
      }
      say(
        action === "move"
          ? t("Visit rescheduled.", "Visite déplacée.")
          : t("Sent to management for review.", "Transmis à la direction.")
      );
      await refresh();
    } catch {
      await refresh().catch(()=>{});
      say(
        t(
          "Check the details and refresh before retrying.",
          "Vérifiez les détails et actualisez la page."
        )
      );
    } finally {
      lock(false);
    }
  }
  if (!v) return <p role="status">{note||t("Checking your request…","Vérification de la demande…")}</p>;
  if (short && !v.quote && !v.pay && !v.rate) return <p>{t("Nothing due now. We’ll review your request and send the price before work begins.","Rien à payer maintenant. Nous vous communiquerons le prix avant les travaux.")}</p>;
  const fmt = (s: string) =>
    new Date(s).toLocaleString(fr ? "fr-CA" : "en-CA", {
      timeZone: v.zone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  const cal = (s: string) => s.replace(/[-:]/g, "").slice(0, 15) + "Z";
  return (
    <section className="desk">
      {v.quote&&<article><h3>{t("Your quotation","Votre devis")}</h3><p>{v.quote.scope}</p>
        <p>{t("Quote total","Total du devis")} · {cad(v.quote.cents)}</p>
        <button disabled={busy} onClick={()=>run("accept",{quote:{id:v.quote!.id,version:v.quote!.version,cents:v.quote!.cents}})}>{v.quote.cents>50000?t("Accept & review payment options","Accepter et voir les options de paiement"):t("Accept quote & pay in full","Accepter et payer en totalité")}</button></article>}
      {v.rate && (
        <article>
          <small>{v.rate.code==="advance"?t("Inspection deposit","Acompte d’inspection"):t("Full payment", "Paiement intégral")}</small>
          <h3>{localizedScope(v.rate.scope,fr)}</h3>{v.rate.saving&&<strong>{t("Savings applied","Réduction appliquée")} · {cad(v.rate.saving.cents)}</strong>}
          {v.rate.code!=="advance"&&v.rate.code!=="remote"&&<p>{t("Local visit and labour only. Parts and extra work require approval.","Visite locale et main-d’œuvre seulement. Pièces et travaux supplémentaires sur autorisation.")}</p>}
          <p>
            {v.rate.code==="advance"?t("Approve the full quote before work begins. Refunds require review.","Approuvez le devis avant les travaux. Remboursements sur demande."):t(
              "We confirm your visit separately. We review cancellation and refund requests.",
              "Seul le service décrit est inclus. Rendez-vous confirmé séparément. Annulations et remboursements sur demande."
            )}
          </p>
          <button disabled={busy} onClick={() => run("buy", { rate: v.rate })}>
            {busy?t("Opening Stripe…","Ouverture de Stripe…"):t("Pay with Stripe", "Payer avec Stripe")} ·{" "}
            {cad(v.rate.cents)}
          </button>
        </article>
      )}
      {v.pay && (
        <a href={fr?v.pay.replace("#","?lang=fr#"):v.pay}>{t("Pay balance or view receipt", "Paiement ou reçu")}</a>
      )}
      {!short && (
        <>
          {v.start && v.end && (
            <article>
              <h3>
                {fmt(v.start)} · {v.zone}
              </h3>
              {v.eta && (
                <strong>
                  {t("Estimated arrival", "Arrivée prévue")} · {fmt(v.eta)}
                </strong>
              )}
              <p>
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={
                    "https://calendar.google.com/calendar/render?action=TEMPLATE&text=FixMyDoor&dates=" +
                    cal(v.start) +
                    "/" +
                    cal(v.end)
                  }
                >
                  {t("Add to Google Calendar", "Ajouter à Google Agenda")}
                </a>
              </p>
              {v.movable && (
                <>
                  <label>
                    {t(
                      "Reschedule free at least 24 hours ahead",
                      "Déplacement gratuit au moins 24 h à l’avance"
                    )}
                    <input
                      type="date"
                      disabled={busy}
                      value={date}
                      onChange={async e => {
                        const d = e.target.value;
                        day(d);
                        lock(true);
                        say("");
                        try {
                          await refresh(d);
                        } catch {
                          day("");
                          say("Unavailable");
                        } finally {
                          lock(false);
                        }
                      }}
                    />
                  </label>
                  {date && !busy && !v.slots.length && (
                    <p>
                      {t(
                        "No openings. Try another day.",
                        "Aucune disponibilité. Essayez une autre date."
                      )}
                    </p>
                  )}
                  {date &&
                    v.slots.map(s => (
                      <button
                        key={s}
                        disabled={busy}
                        onClick={() =>
                          confirm(
                            t("Move visit to ", "Déplacer la visite au ") +
                              fmt(s) +
                              "?"
                          ) &&
                          run("move", { date, start: s, previous: v.start })
                        }
                      >
                        {fmt(s)}
                      </button>
                    ))}
                </>
              )}
            </article>
          )}
          <details open={!!v.messages.length}>
            <summary>{t("Messages & changes", "Messages et modifications")} ({v.messages.length})</summary>
            {v.messages.map((m, i) => (
              <p key={i}>
                <b>
                  {m.staff ? "FixMyDoor" : t("You", "Vous")} · {m.action}
                </b>
                <br />
                {m.text}
              </p>
            ))}
            <form
              onSubmit={e => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(String(f.get("action")), { message: f.get("text") });
              }}
            >
              <select name="action" aria-label="Request">
                <option value="message">
                  {t("Message management", "Message à la direction")}
                </option>
                <option value="cancel">
                  {t("Request cancellation", "Demander une annulation")}
                </option>
                <option value="refund">
                  {t("Request refund", "Demander un remboursement")}
                </option>
              </select>
              <textarea
                required
                name="text"
                maxLength={500}
                placeholder={t(
                  "How can we help? Leave out payment details.",
                  "Votre demande, sans données bancaires."
                )}
              />
              <button disabled={busy}>
                {t("Send for review", "Envoyer pour examen")}
              </button>
            </form>
            <button
              className="light"
              onClick={() => refresh().catch(() => say("Unavailable"))}
            >
              {t("Check replies", "Actualiser")}
            </button>
          </details>
        </>
      )}
      <p role="status">{note}</p>
    </section>
  );
}
type Report = {
  prices: Rate[];
  threads: { id: string; entityId: string; text: string; action: string }[];
  alerts: {
    id: string;
    status: string;
    state: string;
    bookingId: string;
    createdAt: string;
    attempts: number;
  }[];
  payments: {
    id: string;
    paymentIntentId: string;
    status: string;
    cents: number;
    refundedCents: number;
    invoice: { id: string; customerName: string; number: string };
  }[];
  events: { id: string; entityId: string; action: string }[];
};
function Margin({cents}:{cents:number}){
 const fee=Math.round(cents*29/1000)+30;
 const share=Math.round(cents*.20);
 return Number.isFinite(cents)&&cents>=500?<small>Estimate at 20% · Technician {cad(cents-share)} · Card fee {cad(fee)} · Company before overhead {cad(share-fee)}</small>:null;
}
export function Desk() {
  const [drafts,setDrafts]=useState<Record<string,number>>({});
  const [data, set] = useState<Report>(),
    [tab, pick] = useState("Inbox"),
    [note, say] = useState(""),
    [busy, lock] = useState(false);
  const url = "/api/admin/service-desk";
  const refresh = () =>
    axios
      .get(url)
      .then(r => set(r.data))
      .catch(() => say("Sign in again or refresh."));
  useEffect(() => {
    void refresh();
    const i = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    return () => clearInterval(i);
  }, []);
  async function save(body: object) {
    lock(true);
    try {
      await axios.post(url, body);
      say("Saved");
      await refresh();
    } catch {
      say("Check your entry or refresh the record.");
    } finally {
      lock(false);
    }
  }
  return (
    <main className="desk">
      <h1>Service desk</h1>
      <nav>
        {["Inbox", "Prices", "Payments", "Alerts"].map(x => (
          <button
            key={x}
            className={tab === x ? "" : "light"}
            onClick={() => {
              pick(x);
              say("");
            }}
          >
            {x}
          </button>
        ))}
      </nav>
      <p role="status">{note}</p>
      {data &&
        tab === "Prices" &&
        data.prices.map(r => (
          <article key={JSON.stringify(r)}>
            <h3>{rateName(r.code)} · {cad(r.cents)}</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save({
                  action: "price",
                  rate: {
                    code: r.code,
                    cents: Math.round(Number(f.get("price")) * 100),
                    scope: f.get("scope"),
                    enabled: f.has("enabled"),
                  },
                });
              }}
            >
              <label>
                Included work · English / French
                <textarea
                  name="scope"
                  minLength={8}
                  maxLength={180}
                  required
                  defaultValue={r.scope}
                />
              </label>
              <label>
                Price in CAD
                <input
                  required
                  type="number"
                  name="price"
                  onChange={e=>{const cents=Math.round(Number(e.target.value)*100);setDrafts(old=>({...old,[r.code]:cents}))}}
                  min="5"
                  max="5000"
                  step=".01"
                  defaultValue={r.cents / 100}
                />
              </label>
              {r.code==="advance"?<small>Credited toward the final invoice. This is not extra revenue.</small>:<Margin cents={drafts[r.code]??r.cents}/>}
              <small>Canada-wide · new checkouts only. Domestic card estimate 2.9% + CA$0.30. Payout terms are managed separately.</small>
              <label>
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={r.enabled}
                />{" "}
                Offer immediate payment
              </label>
              <button disabled={busy}>Save pricing</button>
            </form>
          </article>
        ))}
      {data && tab === "Inbox" && (
        <>
          <article>
            <h3>Missed call</h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                void save({
                  action: "callback",
                  phone: new FormData(e.currentTarget).get("phone"),
                });
              }}
            >
              <input
                name="phone"
                type="tel"
                required
                placeholder="Caller’s phone"
              />
              <button disabled={busy}>Create callback task</button>
            </form>
            <a href="/admin?tab=business#Tasks">Open tasks</a>
          </article>
          {!data.threads.length && <p>No guest messages yet.</p>}
          {data.threads.map(m => (
            <article key={m.id}>
              <small>{m.action}</small>
              <p>{m.text}</p>
              <a href={"/admin?tab=jobs&booking=" + m.entityId}>Open booking</a>
              {m.action !== "reply" &&
                !data.threads.some(t => t.id === "reply-" + m.id) && (
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      void save({
                        action: "reply",
                        id: m.id,
                        text: new FormData(e.currentTarget).get("text"),
                      });
                    }}
                  >
                    <textarea
                      required
                      name="text"
                      maxLength={500}
                      placeholder="Reply on the guest tracking page"
                    />
                    <button disabled={busy}>Post reply</button>
                  </form>
                )}
            </article>
          ))}
        </>
      )}
      {data && tab === "Alerts" && (
        <>
          <a href="/admin/notify">Test this device</a>
          <p>
            Refreshes every 30 seconds. Accepted means the provider accepted
            delivery.
          </p>
          {data.alerts.map(a => (
            <article key={a.id}>
              <strong>
                {a.status} · {a.state}
              </strong>
              <p>
                {new Date(a.createdAt).toLocaleString()} · {a.attempts} attempts
              </p>
              {a.bookingId ? <a href={"/admin?tab=jobs&booking=" + a.bookingId}>
                Review request
              </a> : <a href="/admin/notify">Notification centre</a>}
            </article>
          ))}
        </>
      )}
      {data && tab === "Payments" && (
        <>
          <button onClick={() => window.print()}>
            Print statement / Save PDF
          </button>
          <p>
            Latest 50 Stripe attempts · Review refunds in Stripe. Verified
            adjustments update the invoice.
          </p>
          {data.events.map(e => (
            <article key={e.id}>
              <a href={"https://dashboard.stripe.com/disputes/" + e.entityId}>
                Dispute · {e.action}
              </a>
            </article>
          ))}
          {data.payments.map(p => (
            <article key={p.id}>
              <h3>
                {p.invoice.customerName} · {cad(p.cents)}
              </h3>
              <small>
                {p.status} · Refunded {cad(p.refundedCents)}
              </small>
              <p>
                <a href={"/admin/commercial#invoice/" + p.invoice.id}>
                  {p.invoice.number}
                </a>
              </p>
              {p.paymentIntentId && (
                <a
                  href={
                    "https://dashboard.stripe.com/payments/" + p.paymentIntentId
                  }
                >
                  Review payment / full or partial refund ↗
                </a>
              )}
            </article>
          ))}
        </>
      )}
    </main>
  );
}

export function Openings({
  remoteZone,
  province,
  city,
  fsa,
  service,
  date,
  fr,
  choose,
}: {
  province: string;
  city: string;
  fsa: string;
  service: string;
  date: string;
  fr: boolean;
  choose: (s: string) => void;
  remoteZone?: string;
}) {
  const [list, set] = useState<{ zone: string; slots: string[] }>();
  const [selected, pick] = useState("");
  useEffect(() => {
    let active = true;
    set(undefined);
    pick("");
    choose("");
    if (date && (remoteZone || (province && city && fsa.length === 3 && service)))
      axios
        .post("/api/openings", remoteZone ? { remote: true, date, zone: remoteZone } : { province, city, fsa, service, date })
        .then(r => {
          if (active) set(r.data);
        })
        .catch(() => {
          if (active) set({ zone: "", slots: [] });
        });
    return () => {
      active = false;
    };
  }, [province, city, fsa, service, date, remoteZone]);
  return (
    <div className="desk sm:col-span-2">
      <b>{remoteZone ? (fr ? "Disponibilités vidéo" : "Video call times") : (fr ? "Disponibilités locales" : "Local openings")}</b>
      <p>
        {list?.slots.length
          ? (fr
              ? "Choisissez une préférence. Confirmation requise."
              : "Choose a preferred start. We’ll confirm separately.") +
            " " +
            list.zone
          : remoteZone
            ? (fr ? "Choisissez une date. Si aucune heure ne convient, nous vous proposerons une autre plage." : "Choose a date. If no time works, we’ll arrange one with you.")
          : fr
            ? "Indiquez la date, la ville, la province et le secteur postal. Sans disponibilité affichée, nous vous contacterons."
            : "Enter date, city, province and postal prefix. If no times appear, we’ll arrange a time with you."}
      </p>
      <nav>
        {list?.slots.map(t => (
          <button
            type="button"
            key={t}
            className={t === selected ? "" : "light"}
            onClick={() => {
              pick(t);
              choose(date + " " + t + " " + list.zone);
            }}
          >
            {t}
          </button>
        ))}
      </nav>
    </div>
  );
}
