import { useDesignLanguage } from "@/components/language";
import axios from "axios";
import { useEffect, useState } from "react";
import { Phone, Mail, RefreshCw } from "lucide-react";
type Row = {
  id: string;
  number: string;
  name: string;
  email: string;
  phone: string;
  when: string;
  due: number;
  total: number;
  eligible: boolean;
  mail: boolean;
  attempts: string[];
  history: { action: string; at: string }[];
  notices: { kind: string; at: string; state: string }[];
};
type Rules = { percent: number; limit: number; enabled: boolean };
const money = (n: number) =>
  new Intl.NumberFormat("en-CA", { currency: "CAD", style: "currency" }).format(
    n / 100
  );
const path = "/api/admin/recovery";
function status(i: Row) {
  const actions = i.history.map(h => h.action);
  const approved = actions.find(s => s.startsWith("approve-"));
  return approved
    ? "Due on " + approved.slice(8)
    : actions.includes("help")
      ? "Help requested"
      : actions.includes("arrival")
        ? "Arrival requested"
        : actions.includes("completion")
          ? "Completion requested"
          : i.attempts.includes("PENDING")
            ? "Open checkout"
            : i.due < i.total
              ? "Partial payment"
              : i.attempts.includes("FAILED")
                ? "Failed"
                : i.attempts.includes("EXPIRED")
                  ? "Expired"
                  : "Awaiting payment";
}
export default function Recovery() {
  const { language, setLanguage, local: t } = useDesignLanguage();
  const terms: Record<string, string> = {
    "Due on arrival": "À régler à l’arrivée",
    "Due on completion": "À régler à la fin",
    "Help requested": "Aide demandée",
    "Arrival requested": "Demande à l’arrivée",
    "Completion requested": "Demande en fin de travaux",
    "Open checkout": "Paiement en cours",
    "Partial payment": "Paiement partiel",
    Failed: "Échec",
    Expired: "Expiré",
    "Awaiting payment": "En attente de paiement",
    arrival: "À l’arrivée",
    completion: "En fin de travaux",
    full: "Paiement intégral",
    link: "Lien",
    help: "Aide",
    deposit: "Acompte",
    queued: "En attente",
    accepted: "Accepté",
    failed: "Échec",
    skipped: "Ignoré",
    stop: "Arrêt",
    resend: "Renvoi",
    Retry: "Relance",
    Terms: "Conditions",
    Office: "Bureau",
    "approve-arrival": "Autorisé à l’arrivée",
    "approve-completion": "Autorisé en fin de travaux",
  };
  const translate = (key: string) =>
    language === "fr" ? terms[key] || key : key;

  const [rows, setRows] = useState<Row[]>([]),
    [rules, setRules] = useState<Rules>(),
    [saved, keep] = useState<Rules>(),
    [options, show] = useState(
      () => new URLSearchParams(location.search).get("settings") === "1"
    ),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("");
  async function refresh(body?: unknown) {
    setBusy(true);
    setNote("");
    try {
      if (body) await axios.post(path, body);
      const { data } = await axios.get(path);
      setRows(data.rows);
      setRules(data.policy);
      keep(data.policy);
      if (body && typeof body === "object" && "policy" in body)
        setNote(t("Payment settings saved.", "Paramètres enregistrés."));
      else if (body)
        setNote(
          t(
            "Saved. Check the invoice history for delivery status.",
            "Enregistré. Consultez l’historique de la facture pour vérifier l’envoi."
          )
        );
    } catch {
      if (body && typeof body === "object" && "policy" in body) {
        setNote(
          t(
            "Settings not saved. Refresh to check the latest values.",
            "Échec de l’enregistrement. Actualisez les valeurs."
          )
        );
        return;
      }
      setNote(
        t(
          "Unable to complete. Refresh and check the balance, consent and recent reminders before retrying.",
          "Échec. Actualisez la page et vérifiez le solde, le consentement et les rappels récents."
        )
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const list = rows.filter(
    i =>
      (!filter || status(i) === filter) &&
      [i.name, i.email, i.number, i.phone]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  const btn =
    "inline-flex gap-2 min-h-11 items-center justify-center rounded-xl border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50";
  return (
    <section className="mx-auto max-w-6xl space-y-4 text-stone-900">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {t("Payment recovery", "Recouvrement")}
        </h1>
        <button
          className={btn}
          onClick={() => setLanguage(language === "fr" ? "en" : "fr")}
        >
          {language === "fr" ? "EN" : "FR"}
        </button>
        <button
          aria-label={t("Refresh balances", "Actualiser")}
          className={btn}
          disabled={busy}
          onClick={() => refresh()}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <div className="rounded-2xl bg-[#492715] p-5 text-white">
        <div className="text-sm">
          {t("Outstanding", "Solde dû")} · {list.length}{" "}
          {list.length === 1
            ? t("invoice", "facture")
            : t("invoices", "factures")}
        </div>
        <div className="text-3xl font-bold">
          {money(list.reduce((s, i) => s + i.due, 0))} CAD
        </div>
        <p className="mt-2 text-sm">
          {t(
            "Latest 200 open booking invoices · Check Stripe before recording a payment.",
            "200 dernières factures ouvertes · Vérifiez Stripe avant de saisir un paiement."
          )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          className={btn}
          aria-expanded={options}
          onClick={() => show(!options)}
        >
          {t("Payment settings", "Paramètres de paiement")}
        </button>
        <a className={btn} href="/admin/commercial#invoices">
          {t("Invoices", "Factures")}
        </a>
        <a className={btn} href="/admin?tab=payments">
          {t("Payment review", "Suivi des paiements")}
        </a>
        <a className={btn} href="/admin?tab=desk">
          {t("Service prices", "Tarifs des services")}
        </a>
      </div>
      {options && rules && saved && (
        <form
          className="space-y-4 rounded-2xl border bg-white p-4 sm:p-6"
          onSubmit={e => {
            e.preventDefault();
            if (
              confirm(
                t(
                  "Apply these rules to new checkouts?",
                  "Appliquer aux prochains paiements ?"
                )
              )
            )
              refresh({ policy: rules, expected: saved });
          }}
        >
          <h2 className="text-xl font-bold">
            {t("Checkout settings", "Options de paiement")}
          </h2>
          <p>
            {t(
              "Full payment stays the default. These choices apply to eligible on-site work.",
              "Le paiement intégral reste le choix par défaut. Ces options concernent les travaux admissibles sur place."
            )}
          </p>
          <label className="block font-semibold">
            {t(
              "Allow requests to pay later below",
              "Autoriser le paiement différé en dessous de"
            )}
            <select
              className="mt-2 block w-full rounded-xl border bg-white p-3 text-base"
              value={rules.limit}
              onChange={e =>
                setRules({ ...rules, limit: Number(e.target.value) })
              }
            >
              {[...new Set([0, 50, 100, 150, 175, 200, rules.limit])]
                .sort((a, b) => a - b)
                .map(n => (
                  <option key={n} value={n}>
                    {n ? money(n * 100) + " CAD" : t("Off", "Désactivé")}
                  </option>
                ))}
            </select>
          </label>
          <p className="text-sm">
            {t(
              "Each request requires management approval. Approval never records a payment.",
              "Chaque demande doit être autorisée. L’autorisation ne vaut pas paiement."
            )}
          </p>
          <label className="flex min-h-12 items-center gap-3 border-t pt-3 font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5 accent-orange-800"
              checked={rules.enabled}
              onChange={e => setRules({ ...rules, enabled: e.target.checked })}
            />
            {t("Offer optional deposits", "Proposer un acompte")}
          </label>
          {rules.enabled && (
            <label className="block">
              {t(
                "Deposit on $200–$500 visits",
                "Acompte pour les visites de 200 à 500 $"
              )}
              <select
                className="mt-2 block w-full rounded-xl border bg-white p-3 text-base"
                value={rules.percent}
                onChange={e =>
                  setRules({ ...rules, percent: Number(e.target.value) })
                }
              >
                {Array.from({ length: 81 }, (_, i) => i + 10).map(n => (
                  <option key={n} value={n}>
                    {n}%
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="rounded-xl bg-orange-50 p-4" aria-live="polite">
            <b>{t("Example · $300 visit", "Exemple · Visite de 300 $")}</b>
            <div className="mt-2 flex flex-wrap justify-between gap-2">
              <span>{t("Due now", "À payer maintenant")}</span>
              <strong>
                {money(rules.enabled ? 300 * rules.percent : 30000)}
              </strong>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span>{t("On completion", "À la fin des travaux")}</span>
              <strong>
                {money(rules.enabled ? 30000 - 300 * rules.percent : 0)}
              </strong>
            </div>
          </div>
          {rules.enabled && (
            <p className="text-sm">
              {t(
                "Eligible quotes over $500 use 30% or the materials cost, whichever is higher.",
                "Pour les devis admissibles de plus de 500 $, le plus élevé de 30 % ou du coût des matériaux s’applique."
              )}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="min-h-12 rounded-xl bg-orange-800 px-4 font-semibold text-white disabled:opacity-50"
              disabled={busy || JSON.stringify(saved) === JSON.stringify(rules)}
            >
              {t("Save settings", "Enregistrer")}
            </button>
            <button
              className={btn}
              type="button"
              disabled={busy}
              onClick={() => setRules(saved)}
            >
              {t("Undo changes", "Annuler les modifications")}
            </button>
          </div>
        </form>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="min-w-0 rounded-xl border p-3"
          type="search"
          aria-label={t("Find invoice", "Trouver une facture")}
          placeholder={t(
            "Name, phone, email or invoice",
            "Nom, téléphone, courriel ou facture"
          )}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select
          aria-label={t("Filter invoices", "Filtrer")}
          className="rounded-xl border bg-white p-3"
          value={filter}
          onChange={e => setFilter(e.target.value)}
        >
          <option value="">{t("All balances", "Tous les soldes")}</option>
          {Array.from(new Set(rows.map(status))).map(s => (
            <option key={s} value={s}>
              {translate(s)}
            </option>
          ))}
        </select>
      </div>
      <p role="status">
        {busy
          ? t("Updating…", "Actualisation…")
          : note ||
            (!list.length
              ? t("No matching invoices.", "Aucune facture trouvée.")
              : "")}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {list.map(i => {
          const stopped = i.history.some(h => h.action === "stop");
          const act = (action: string, label: string) => (
            <button
              className={btn}
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    label +
                      " · " +
                      i.name +
                      " · " +
                      money(i.due) +
                      t(" outstanding?", " à régler ?")
                  )
                )
                  refresh({ action, id: i.id, due: i.due });
              }}
            >
              {label}
            </button>
          );
          return (
            <article
              key={i.id}
              className="min-w-0 space-y-3 rounded-2xl border bg-white p-4 [overflow-wrap:anywhere]"
            >
              <div className="text-sm font-semibold text-orange-800">
                {translate(status(i))} · {new Date(i.when).toLocaleDateString()}
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-lg font-bold">
                <span>{i.name}</span>
                <span>{money(i.due)}</span>
              </div>
              <p className="text-sm">{i.number}</p>
              <div className="flex flex-wrap gap-2">
                <a
                  className={btn}
                  href={"tel:" + i.phone.replace(/[^+0-9]/g, "")}
                >
                  <Phone size={16} /> {t("Call", "Appeler")}
                </a>
                <a
                  className={btn}
                  href={"mailto:" + encodeURIComponent(i.email)}
                >
                  <Mail size={16} /> {t("Email", "Courriel")}
                </a>
                <a className={btn} href={"/admin/commercial#invoice/" + i.id}>
                  {t("Review invoice", "Voir la facture")}
                </a>
              </div>
              <details>
                <summary className="cursor-pointer py-2 font-semibold">
                  {t(
                    "Collection options & history",
                    "Encaissement et historique"
                  )}
                </summary>
                <p className="text-sm">
                  {t(
                    "Approval allows dispatch. The balance remains due. Verify company funds before recording a receipt.",
                    "L’autorisation permet la visite. Le solde reste dû. Vérifiez les fonds reçus par l’entreprise avant de délivrer un reçu."
                  )}
                </p>
                <div className="my-3 flex flex-wrap gap-2">
                  {!stopped &&
                    i.mail &&
                    act("resend", t("Queue payment link", "Envoyer le lien"))}
                  {!stopped &&
                    act("stop", t("Stop reminders", "Arrêter les rappels"))}
                  {i.eligible &&
                    !i.history.some(h => h.action.startsWith("approve-")) && (
                      <>
                        {act(
                          "approve-arrival",
                          t("Approve on arrival", "Autoriser à l’arrivée")
                        )}
                        {act(
                          "approve-completion",
                          t(
                            "Approve on completion",
                            "Autoriser en fin de travaux"
                          )
                        )}
                      </>
                    )}
                </div>
                {[...i.history, ...i.notices]
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((h, n) => (
                    <p className="border-t py-2 text-sm" key={n}>
                      {"action" in h
                        ? translate(h.action)
                        : translate(h.kind) + " · " + translate(h.state)}{" "}
                      · {new Date(h.at).toLocaleString()}
                    </p>
                  ))}
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
