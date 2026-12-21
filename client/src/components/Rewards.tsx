import { useEffect, useState } from "react";
import axios from "axios";
import { Gift, Users, CalendarCheck } from "lucide-react";
import { memberSavings, tiers } from "../../../shared/plans";
import { useDesignLanguage } from "@/components/language";
import "./rewards.css";

type Kind = "loyalty" | "referral" | "priority";
type Claim = {
  kind: Kind;
  state: "requested" | "approved" | "declined" | "completed";
  id: string;
  customer: string;
  name: string;
  created: string;
  booking?: string;
  reply: string;
};
type Data = {
  count: number;
  code: string;
  referred: number; available:number; credit:number; limit:number; reversed:number;
  claims: Claim[];
  member: null | { tier: string; until: number; ends: boolean };
  bookings: { id: string; repairType: string }[];
};
export function RewardDesk() {
  const { language, setLanguage } = useDesignLanguage();
  return (
    <Rewards
      staff
      fr={language === "fr"}
      toggle={() => setLanguage(language === "fr" ? "en" : "fr")}
    />
  );
}
export function Rewards({
  fr,
  staff = false,
  org = "",
  toggle,
}: {
  fr: boolean;
  staff?: boolean;
  org?: string;
  toggle?: () => void;
}) {
  const [data, set] = useState<Data>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(false),
    [copied, copy] = useState(false),
    [query, search] = useState(""),
    [labour, price] = useState(""),
    [status, filter] = useState("open");
  const url = staff
    ? "/api/admin/portal/rewards"
    : "/api/portal/rewards" + (org ? "?org=" + encodeURIComponent(org) : "");
  const t = (a: string, b: string) => (fr ? b : a);
  const money = (v: number) =>
    (v / 100).toLocaleString(fr ? "fr-CA" : "en-CA", {
      currency: "CAD",
      style: "currency",
    });
  const date = (v: string | number) =>
    new Date(v).toLocaleDateString(fr ? "fr-CA" : "en-CA");
  const titles = {
    loyalty: t("Service loyalty", "Fidélité"),
    referral: t("Refer a friend", "Parrainage"),
    priority: t("Priority scheduling", "Horaire prioritaire"),
  };
  const states = {
    requested: t("Requested", "Demandé"),
    approved: t("Approved", "Approuvé"),
    declined: t("Declined", "Refusé"),
    completed: t("Completed", "Terminé"),
  };
  async function refresh(body?: object) {
    lock(true);
    fail(false);
    try {
      if (body) await axios.post(url, body, { timeout: 12000 });
      const { data: d } = await axios.get(url, { timeout: 12000 });
      set(staff ? { claims: d } : d);
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, [url]);
  const link =
    window.location.origin +
    "/request-a-repair?ref=" +
    data?.code +
    (fr ? "&lang=fr" : "");
  const tier = tiers.find(p => p.id === data?.member?.tier);
  const cents = Math.round(Number(labour.replace(",", ".")) * 100);
  const rows =
    data?.claims.filter(
      r =>
        !staff ||
        ((status === "all" ||
          r.state === status ||
          (status === "open" && ["requested", "approved"].includes(r.state))) &&
          [r.name, titles[r.kind]]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()))
    ) || [];
  const request = (kind: Kind, n: number) => {
    const past = data!.claims.filter(r => r.kind === kind);
    const available = Math.max(0, n - past.length);
    return (
      <>
        {available > 0 && (
          <button
            disabled={
              busy ||
              past.some(r => ["requested", "approved"].includes(r.state))
            }
            onClick={() => refresh({ kind, index: past.length + 1 })}
          >
            {t("Request a review", "Demander un bilan")} · {available}
          </button>
        )}
      </>
    );
  };
  return (
    <section className="rewards">
      <header>
        <h2>
          {staff
            ? t("Benefit requests", "Demandes d’avantages")
            : t("My rewards", "Mes avantages")}
        </h2>
        {toggle && <button onClick={toggle}>{fr ? "EN" : "FR"}</button>}
        <button disabled={busy} onClick={() => refresh()}>
          {t("Refresh", "Actualiser")}
        </button>
      </header>
      {error && (
        <p role="alert">
          {t(
            "Could not verify the update. Refresh and check eligibility before retrying.",
            "Mise à jour non vérifiée. Actualisez et vérifiez l’admissibilité."
          )}
        </p>
      )}
      {busy && <p role="status">{t("Updating…", "Actualisation…")}</p>}
      {data && !staff && (
        <>
          <p>
            {t(
              "Request a written maintenance review for every three completed, fully paid jobs or each qualifying referral. Management checks eligibility and replies here. No cash value.",
              "Demandez un bilan d’entretien écrit pour trois travaux terminés et payés ou chaque parrainage admissible. La direction vérifie et répond ici. Sans valeur monétaire."
            )}
          </p>
          <div className="reward-grid">
            <article>
              <Gift />
              <h3>{titles.loyalty}</h3>
              <strong>
                {data.count} {t("paid jobs", "travaux payés")}
              </strong>
              <progress value={data.count % 3} max={3} />
              <p>
                {3 - (data.count % 3)}{" "}
                {t(
                  "more for the next review",
                  "de plus pour le prochain bilan"
                )}
              </p>
              {request("loyalty", Math.floor(data.count / 3))}
            </article>
            <article>
              <Users />
              <h3>{titles.referral}</h3>
              <p><b>{money(data.available)} {t("credit available","de crédit disponible")}</b></p>
              <p>{t("Earn "+money(data.credit)+" per qualified referral. Sign in with your account email to save up to "+money(data.limit)+" per eligible repair, limited to 20% of labour. The larger of your member discount and credit applies.","Gagnez "+money(data.credit)+" par parrainage admissible. Connectez-vous avec votre courriel pour économiser jusqu’à "+money(data.limit)+" par réparation, maximum 20 % de la main-d’œuvre. La meilleure réduction s’applique.")}</p>
              {data.reversed>0&&<p>{t("Future credits offset previous reversals","Les crédits futurs compensent les annulations")} · {money(data.reversed)}</p>}
              <strong>
                {data.referred} {t("qualified", "admissibles")}
              </strong>
              <p>
                {t(
                  "Share this link before booking. A new customer’s first fully paid, completed job must be linked to their referral request.",
                  "Partagez le lien avant la réservation. Le premier travail terminé et payé du nouveau client doit être lié à sa demande parrainée."
                )}
              </p>
              <label>
                {data.code}
                <input value={link} readOnly onFocus={e => e.target.select()} />
              </label>
              <button
                onClick={async e => {
                  const field =
                    e.currentTarget.parentElement?.querySelector("input");
                  try {
                    await navigator.clipboard.writeText(link);
                    copy(true);
                  } catch {
                    field?.focus();
                    field?.select();
                  }
                }}
              >
                {copied
                  ? t("Copied", "Copié")
                  : t("Copy link", "Copier le lien")}
              </button>
              {request("referral", data.referred)}
            </article>
            <article>
              <CalendarCheck />
              <h3>{tier?.name || t("Membership", "Abonnement")}</h3>
              {tier && data.member ? (
                <>
                  <strong>
                    {tier.discount}% · {t("up to", "maximum")}{" "}
                    {money(tier.cap * 100)}
                  </strong>
                  <p>
                    {data.member.ends
                      ? t("Ends", "Fin")
                      : t("Renews", "Renouvellement")}{" "}
                    · {date(data.member.until * 1000)}
                  </p>
                  <label>
                    {t(
                      "Eligible labour before tax (CAD)",
                      "Main-d’œuvre admissible avant taxes (CAD)"
                    )}
                    <input
                      inputMode="decimal"
                      value={labour}
                      placeholder="0.00"
                      onChange={e => price(e.target.value)}
                    />
                  </label>
                  {labour && (
                    <output>
                      {/^\d{1,7}([.,]\d{1,2})?$/.test(labour)
                        ? t("Estimated savings · ", "Économie estimée · ") +
                          money(memberSavings(tier.id, cents, 0))
                        : t("Check amount", "Vérifiez le montant")}
                    </output>
                  )}
                  <p>
                    {t(
                      "Per repair. Confirm the discount on your quote. Offers cannot be combined. Priority is subject to availability.",
                      "Par réparation. Confirmez la remise sur le devis. Offres non cumulables. Priorité selon disponibilité."
                    )}
                  </p>
                  {data.bookings.map(b => (
                    <button
                      disabled={
                        busy || data.claims.some(r => r.booking === b.id)
                      }
                      key={b.id}
                      onClick={() =>
                        refresh({ kind: "priority", index: 1, booking: b.id })
                      }
                    >
                      {titles.priority} · {b.repairType}
                    </button>
                  ))}
                </>
              ) : (
                <p>{t("No active membership.", "Aucun abonnement actif.")}</p>
              )}
              <a href="#portal-invoices">
                {t("View membership options", "Voir les abonnements")} →
              </a>
            </article>
          </div>
        </>
      )}
      {staff && (
        <>
          <p>
            {t(
              "Review eligibility before approval. Your replies are visible to the customer. Scheduling changes are made separately.",
              "Vérifiez l’admissibilité. Vos réponses sont visibles par le client. Modifiez l’horaire séparément."
            )}
          </p>
          <div className="reward-grid">
            <label>
              {t("Search", "Recherche")}
              <input
                type="search"
                value={query}
                onChange={e => search(e.target.value)}
              />
            </label>
            <label>
              {t("Status", "Statut")}
              <select value={status} onChange={e => filter(e.target.value)}>
                {Object.entries({
                  open: t("Open", "En cours"),
                  all: t("All", "Tous"),
                  ...states,
                }).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      {data && (
        <h3>
          {t("Requests", "Demandes")} · {rows.length}
        </h3>
      )}
      <div className="reward-grid">
        {rows.map(r => (
          <article key={r.id + r.state}>
            {staff && (
              <a
                href={
                  r.booking
                    ? "/admin?tab=jobs&booking=" + encodeURIComponent(r.booking)
                    : "/admin/commercial#customer/" +
                      encodeURIComponent(r.customer)
                }
              >
                {r.name} ↗
              </a>
            )}
            <h3>{titles[r.kind]}</h3>
            <strong>{states[r.state]}</strong>
            <small>{date(r.created)}</small>
            {r.reply && <p>{r.reply}</p>}
            {staff && ["requested", "approved"].includes(r.state) && (
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const state = (
                    e.nativeEvent as SubmitEvent
                  ).submitter?.getAttribute("value");
                  if (state)
                    void refresh({
                      id: r.id,
                      state,
                      reply: new FormData(e.currentTarget).get("reply"),
                    });
                }}
              >
                <label>
                  {t("Reply to customer", "Réponse au client")}
                  <textarea
                    required
                    minLength={5}
                    maxLength={1200}
                    name="reply"
                  />
                </label>
                <button
                  disabled={busy}
                  formNoValidate={r.state === "requested"}
                  value={r.state === "requested" ? "approved" : "completed"}
                >
                  {r.state === "requested"
                    ? t("Approve", "Approuver")
                    : t("Post reply & complete", "Publier et terminer")}
                </button>
                <button disabled={busy} value="declined">
                  {t("Decline with reason", "Refuser avec motif")}
                </button>
              </form>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
