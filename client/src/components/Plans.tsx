import { useState, useEffect } from "react";
import axios from "axios";
import { useDesignLanguage } from "@/components/language";
import {
  tiers,
  estimate,
  type Rates,
  type Tier,
  presets,
  memberSavings,
} from "@shared/plans";
import {
  CalendarClock,
  ShieldCheck,
  ArrowRight,
  WalletCards,
} from "lucide-react";
import "./plans.css";
const money = (c: number) =>
  new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(
    c / 100
  );
const useT = () => {
  const { language } = useDesignLanguage();
  return (en: string, fr: string) => (language === "fr" ? fr : en);
};
type Order = {
  tier: Tier;
  cycle: "month" | "year";
  cents: number;
  revision: string;
};
type Member = Order & { state: string; renews: number; ends: boolean };
type Summary = {
  rates: Rates;
  revision: string;
  enabled: boolean;
  configured: boolean;
  member?: Member;
  invoices: { issued: number; state: string; paid: number }[];
};
const url = "/api/portal/membership";
const admin = "/api/admin/billing";
export function Membership({ org }: { org: string }) {
  const t = useT();
  const [data, show] = useState<Summary>(),
    [cycle, setCycle] = useState<"month" | "year">("month"),
    [selected, select] = useState<Order>(),
    [busy, setBusy] = useState(false),
    [err, error] = useState(false);
  const load = () => {
    error(false);
    select(undefined);
    return axios
      .get(url, { params: { org: org || undefined } })
      .then(r => show(r.data))
      .catch(() => error(true));
  };
  useEffect(() => {
    void load();
  }, [org]);
  const period = (c: string) =>
    c === "month" ? t("month", "mois") : t("year", "an");
  const m = data?.member;
  async function send(action: string, order?: Order) {
    setBusy(true);
    error(false);
    try {
      const result = await axios.post(url, {
        action,
        org: org || undefined,
        order: order && {
          tier: order.tier,
          cycle: order.cycle,
          cents: order.cents,
          revision: order.revision,
          accepted: true,
        },
      });
      if (action === "expire") {
        await load();
        return;
      }
      const dest = new URL(result.data.url);
      if (
        !["https://checkout.stripe.com", "https://billing.stripe.com"].includes(
          dest.origin
        )
      )
        throw Error();
      window.location.assign(dest.href);
    } catch {
      error(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="fm-plan"
      open={!!m || new URLSearchParams(location.search).has("membership")}
    >
      <summary>
        <CalendarClock size={20} />
        {t("Maintenance memberships", "Abonnements d’entretien")}
        <span>{m?.state || t("Compare", "Comparer")}</span>
      </summary>
      {err && (
        <p role="alert">
          {t(
            "Billing unavailable. Refresh before retrying.",
            "Facturation indisponible. Actualisez avant de réessayer."
          )}
        </p>
      )}
      {data &&
        (m ? (
          <article>
            <strong>
              {tiers.find(x => x.id === m.tier)?.name} · {money(m.cents)} CAD /{" "}
              {period(m.cycle)}
            </strong>
            {m.renews > 0 && (
              <p>
                {m.ends ? t("Ends", "Fin") : t("Period ends", "Fin de période")}{" "}
                · {new Date(m.renews * 1000).toLocaleDateString()}
              </p>
            )}
            {m.state === "pending" ? (
              <>
                <button
                  disabled={busy || !data.enabled}
                  onClick={() => send("join", m)}
                >
                  {t("Resume checkout", "Reprendre le paiement")}
                </button>{" "}
                <button disabled={busy} onClick={() => send("expire")}>
                  {t("Cancel checkout", "Annuler le paiement")}
                </button>
              </>
            ) : (
              <button
                disabled={busy || !data.configured}
                onClick={() => send("manage")}
              >
                {t(
                  "Change plan, update card or cancel",
                  "Modifier le forfait, la carte ou résilier"
                )}
              </button>
            )}
          </article>
        ) : (
          <>
            <p>
              {t(
                "Priority scheduling where available and a labour discount per repair. Visits, parts and taxes are separate. Discounts cannot be combined.",
                "Priorité selon les disponibilités et réduction sur la main-d’œuvre par réparation. Visites, pièces et taxes en sus. Réductions non cumulables."
              )}
            </p>
            <div className="fm-cycle">
              {(["month", "year"] as const).map(c => (
                <button
                  key={c}
                  aria-pressed={cycle === c}
                  onClick={() => {
                    select(undefined);
                    setCycle(c);
                  }}
                >
                  {c === "month"
                    ? t("Monthly", "Mensuel")
                    : t("Annual", "Annuel")}
                </button>
              ))}
            </div>
            <div className="fm-plans">
              {data.rates.map((r, i) => (
                <article key={r.id}>
                  <b>{tiers[i].name}</b>
                  <strong>
                    {money(r[cycle])} <small>CAD / {period(cycle)}</small>
                  </strong>
                  <small>
                    {tiers[i].discount}%{" "}
                    {t("off labour, up to", "sur la main-d’œuvre, maximum")}{" "}
                    {money(tiers[i].cap * 100)}
                  </small>
                  {cycle === "year" && r.year < 12 * r.month && (
                    <small>
                      {t("Save", "Économie")} {money(12 * r.month - r.year)}
                    </small>
                  )}
                  {data.enabled && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        select({
                          tier: r.id,
                          cycle,
                          cents: r[cycle],
                          revision: data.revision,
                        })
                      }
                    >
                      {t("Select", "Choisir")} <ArrowRight size={15} />
                    </button>
                  )}
                </article>
              ))}
            </div>
            {!data.enabled && (
              <p>
                {t(
                  "Plan preview. Online enrolment is closed.",
                  "Aperçu des forfaits. Inscriptions en ligne fermées."
                )}
              </p>
            )}
            {selected && (
              <article>
                <b>{tiers.find(x => x.id === selected.tier)?.name}</b>
                <p>
                  {money(selected.cents)} CAD / {period(cycle)}{" "}
                  {t(
                    "plus applicable tax. Renews automatically until cancelled. Cancel in this panel before renewal to end at the close of the paid period.",
                    "plus taxes applicables. Renouvellement automatique. Résiliez ici avant le renouvellement pour terminer à la fin de la période payée."
                  )}
                </p>
                <button
                  className="fm-go"
                  disabled={busy}
                  onClick={() => send("join", selected)}
                >
                  <ShieldCheck size={16} />
                  {t(
                    "Agree and continue to Stripe",
                    "Accepter et continuer vers Stripe"
                  )}
                </button>
              </article>
            )}
          </>
        ))}
      {data?.invoices.map((i, n) => (
        <p key={n}>
          {new Date(i.issued * 1000).toLocaleDateString()} · {i.state} ·{" "}
          {money(i.paid)}
        </p>
      ))}
      <button disabled={busy} onClick={load}>
        {t("Refresh membership", "Actualiser l’abonnement")}
      </button>
    </details>
  );
}

type SummaryAdmin = Summary & {
  supplier?: {
    current: number;
    previous: number;
    rolling: number;
    level: number;
    exceeded: boolean;
  };
  plans: Member[];
  paid: number;
  tax: number;
  overdue: number;
  pending: {
    invoice: { number: string; id: string };
    status: string;
    cents: number;
  }[];
};
export function BillingDesk() {
  const t = useT(),
    [data, show] = useState<SummaryAdmin>(),
    [note, msg] = useState(""),
    [busy, lock] = useState(false);
  const load = () =>
    axios
      .get(admin)
      .then(r => show(r.data))
      .catch(() =>
        msg(t("Unable to load billing", "Facturation indisponible"))
      );
  useEffect(() => {
    void load();
  }, []);
  if (!data) return <p role="status">{note}</p>;
  const watch = data.supplier;
  const active = data.plans.filter(m => m.state === "active");
  return (
    <section className="fm-plan">
      {watch && (
        <article>
          <b>
            {t(
              "Small supplier · GST/HST and QST off",
              "Petit fournisseur · TPS/TVH et TVQ désactivées"
            )}
          </b>
          <p>
            {t("Current quarter", "Trimestre en cours")} ·{" "}
            {money(watch.current)} CAD
          </p>
          <p>
            {t("Four completed quarters", "Quatre trimestres terminés")} ·{" "}
            {money(watch.previous)}
          </p>
          <p>
            {t(
              "Four quarters including this one",
              "Quatre trimestres incluant celui en cours"
            )}{" "}
            · {money(watch.rolling)}
          </p>
          {watch.level > 0 && (
            <strong role="alert">
              {watch.exceeded
                ? t(
                    "Over $30,000. Review registration immediately.",
                    "Plus de 30 000 $. Vérifiez immédiatement vos obligations."
                  )
                : money(watch.level) +
                  t(
                    " reached. Review tax registration.",
                    " atteint. Vérifiez vos obligations fiscales."
                  )}
            </strong>
          )}
          <small>
            {t(
              "Estimate from issued service invoices and paid memberships before tax. Check all other sales, deposits and adjustments separately. Review provincial taxes for each job.",
              "Estimation des factures émises et abonnements payés avant taxes. Vérifiez les autres ventes, acomptes, ajustements et taxes provinciales séparément."
            )}
          </small>
        </article>
      )}
      <h3>
        <WalletCards size={20} />{" "}
        {t("Membership revenue", "Revenus des abonnements")}
      </h3>
      <div className="fm-plans">
        {[
          [t("Active", "Actifs"), active.length],
          [
            t("Monthly equivalent", "Équivalent mensuel"),
            money(
              active
                .filter(m => !m.ends)
                .reduce(
                  (s, m) => s + m.cents / (m.cycle === "year" ? 12 : 1),
                  0
                )
            ),
          ],
          [
            t(
              "Paid invoices incl. tax, all time",
              "Factures payées, taxes incluses"
            ),
            money(data.paid),
          ],
          [
            t("Invoices requiring attention", "Factures à vérifier"),
            data.overdue,
          ],
        ].map(([l, v]) => (
          <article key={l}>
            <small>{l}</small>
            <strong>{v}</strong>
          </article>
        ))}
      </div>
      <small>
        {t(
          "Gross CAD before refunds and fees. Tax included",
          "Montant brut en CAD avant remboursements et frais. Taxes incluses"
        )}{" "}
        {money(data.tax)}
      </small>
      <details>
        <summary>
          {t("Service checkouts to review", "Paiements de services à vérifier")}{" "}
          ({data.pending.length})
        </summary>
        {data.pending.map((p, i) => (
          <p key={i}>
            <a href={"/admin/commercial#invoice/" + p.invoice.id}>
              {p.invoice.number}
            </a>{" "}
            · {p.status} · {money(p.cents)}
          </p>
        ))}
        <a
          href="https://dashboard.stripe.com/payments"
          target="_blank"
          rel="noreferrer"
        >
          {t(
            "Review transactions and refunds in Stripe",
            "Vérifier les transactions et remboursements dans Stripe"
          )}
        </a>
      </details>
      <details>
        <summary>
          {t("Edit membership prices", "Modifier les prix")}{" "}
          <span>
            {data.enabled ? t("Open", "Ouvert") : t("Preview", "Aperçu")}
          </span>
        </summary>
        <p>
          {t(
            "New checkouts only. Yearly price must equal 8–12 monthly payments. Estimated net uses 2.9% + $0.30 for domestic cards and 0.7% for Billing, before tax costs and other fees.",
            "Nouveaux paiements uniquement. Prix annuel de 8 à 12 mensualités. Net estimé après 2,9 % + 0,30 $ par carte nationale et 0,7 % pour Billing, avant taxes et autres frais."
          )}
        </p>
        <form
          key={data.revision}
          onSubmit={async e => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const value = (s: string) =>
              Math.round(Number(String(f.get(s)).replace(",", ".")) * 100);
            const rates = data.rates.map(r => ({
              id: r.id,
              month: value(r.id + "month"),
              year: value(r.id + "year"),
            }));
            if (
              !window.confirm(
                t(
                  "Publish new CAD prices for future checkouts?",
                  "Publier les prix en CAD pour les prochains paiements ?"
                )
              )
            )
              return;
            lock(true);
            try {
              await axios.put(admin, { revision: data.revision, rates });
              msg(t("Prices saved", "Prix enregistrés"));
              await load();
            } catch {
              msg(
                t(
                  "Check amounts or reload stale prices.",
                  "Vérifiez les prix ou actualisez la page."
                )
              );
            } finally {
              lock(false);
            }
          }}
        >
          <div className="fm-plans">
            {data.rates.map((r, i) => (
              <article key={r.id}>
                <b>{tiers[i].name}</b>
                {(["month", "year"] as const).map(c => (
                  <RateField
                    key={c}
                    name={r.id + c}
                    label={
                      c === "month"
                        ? t("Monthly", "Mensuel")
                        : t("Annual", "Annuel")
                    }
                    initial={r[c]}
                  />
                ))}
              </article>
            ))}
          </div>
          <button className="fm-go" disabled={busy}>
            {t("Publish prices", "Publier les prix")}
          </button>
        </form>
      </details>
      <p role="status">{note}</p>
    </section>
  );
}
function RateField({
  name,
  label,
  initial,
}: {
  name: string;
  label: string;
  initial: number;
}) {
  const [v, set] = useState((initial / 100).toFixed(2));
  const n = Number(v.replace(",", "."));
  return (
    <label>
      {label} (CAD)
      <input
        name={name}
        value={v}
        onChange={e => set(e.target.value)}
        required
        inputMode="decimal"
        pattern="[0-9]+([.,][0-9]{1,2})?"
      />
      <small>
        Net ≈ {n >= 5 ? money(estimate(Math.round(n * 100)).net) : "—"}
      </small>
    </label>
  );
}

export function DepositPreset({ total }: { total: number }) {
  const t = useT(),
    [pct, set] = useState<number>();
  return (
    <div className="fm-plan">
      <label>
        {t("Suggested terms", "Conditions suggérées")}
        <select
          defaultValue=""
          onChange={e => {
            const f = e.currentTarget.form!,
              value = Number(e.currentTarget.value);
            (f.elements.namedItem("depositType") as HTMLSelectElement).value =
              value ? "PERCENTAGE" : "FIXED";
            (f.elements.namedItem("depositValue") as HTMLInputElement).value =
              value ? String(value) : "";
            set(value);
          }}
        >
          <option disabled value="">
            {t("Choose a service", "Choisir un service")}
          </option>
          {presets.map(([en, fr, n]) => (
            <option value={n} key={en}>
              {t(en, fr)} · {n ? n + "%" : t("Agreed CAD", "Montant convenu")}
            </option>
          ))}
        </select>
      </label>
      {!!pct && (
        <small>
          {t("Suggested payment", "Paiement suggéré")}{" "}
          {money(Math.round((total * pct) / 100))} · {t("Remainder", "Solde")}{" "}
          {money(total - Math.round((total * pct) / 100))}
        </small>
      )}
      <p>
        {t(
          "Use the agreed amount. Issue the invoice to enable payment in the client portal.",
          "Utilisez le montant convenu. Émettez la facture pour activer le paiement dans le portail."
        )}
      </p>
    </div>
  );
}
export function MemberQuote({
  customer,
  labour,
}: {
  customer: string;
  labour: number;
}) {
  const t = useT(),
    [tier, set] = useState<Tier>();
  useEffect(() => {
    let valid = true;
    set(undefined);
    axios
      .get(admin + "/member/" + encodeURIComponent(customer))
      .then(r => {
        if (valid) set(r.data.tier);
      })
      .catch(() => {});
    return () => {
      valid = false;
    };
  }, [customer]);
  if (
    !tier ||
    !Number.isSafeInteger(labour) ||
    labour < 0 ||
    labour > 2147483647
  )
    return null;
  return (
    <aside className="fm-plan">
      <b>{tiers.find(r => r.id === tier)?.name}</b>
      <p>
        {t(
          "Estimated labour savings",
          "Économies estimées sur la main-d’œuvre"
        )}{" "}
        · {money(memberSavings(tier, labour, 0))}
      </p>
      <small>
        {t(
          "Enter full labour. Eligible tax-free quotes receive the best saving when sent. For manual discounts add [manual-discount] in notes.",
          "Saisissez le plein tarif. La meilleure réduction est appliquée à l’envoi du devis admissible sans taxe. Pour une remise manuelle, ajoutez [manual-discount] aux notes."
        )}
      </small>
    </aside>
  );
}
