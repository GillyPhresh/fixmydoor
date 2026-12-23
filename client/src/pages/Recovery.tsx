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
      if (body)
        setNote(
          t(
            "Saved. Check the invoice history for delivery status.",
            "Enregistré. Consultez l’historique de la facture pour vérifier l’envoi."
          )
        );
    } catch {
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
      {rules && (
        <details className="rounded-xl border bg-white p-4">
          <summary className="cursor-pointer font-semibold">
            {t("Checkout settings", "Options de paiement")}
          </summary>
          <form
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={e => {
              e.preventDefault();
              if (
                confirm(
                  t(
                    "Apply to new checkout choices?",
                    "Appliquer aux prochains paiements ?"
                  )
                )
              )
                refresh({ policy: rules });
            }}
          >
            <label>
              {t(
                "Allow pay-later requests below (CAD)",
                "Paiement différé sous ce montant (CAD)"
              )}
              <input
                className="block w-full rounded-lg border p-3"
                type="number"
                required
                min="0"
                max="200"
                value={rules.limit}
                onChange={e => setRules({ ...rules, limit: +e.target.value })}
              />
            </label>
            <label>
              {t(
                "Deposit (%) for $200–$500 visits",
                "Acompte (%) pour les visites de 200 à 500 $"
              )}
              <input
                className="block w-full rounded-lg border p-3"
                type="number"
                required
                min="10"
                max="90"
                value={rules.percent}
                onChange={e => setRules({ ...rules, percent: +e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={rules.enabled}
                onChange={() => setRules({ ...rules, enabled: !rules.enabled })}
              />{" "}
              {t(
                "Offer deposits on eligible visits and on-site quotes over $500 (30% or materials, whichever is higher)",
                "Offrir des acomptes pour les visites admissibles et les devis sur place de plus de 500 $ (30 % ou le coût des matériaux si supérieur)"
              )}
            </label>
            <button disabled={busy} className={btn}>
              {t("Save rules", "Enregistrer")}
            </button>
          </form>
        </details>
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
