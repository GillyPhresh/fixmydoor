import {BenefitPanel} from "./BenefitPanel";
import { useState, useEffect } from "react";
import axios from "axios";
import { useDesignLanguage } from "@/components/language";
import { Statement, stage } from "./Statement";
import { MonthlyMargin } from "./Earnings";
import type { EarningsRow } from "../../../server/earnings";
const url = "/api/admin/earnings";
export default function Payouts() {
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [rows, set] = useState<EarningsRow[]>(),
    [error, fail] = useState(false),
    [rev, change] = useState(0);
  function reload() {
    set(undefined);
    fail(false);
    change(x => x + 1);
  }
  useEffect(() => {
    const c = new AbortController();
    axios
      .get(url, { signal: c.signal, timeout: 15000 })
      .then(r => {
        if (!c.signal.aborted) set(r.data);
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [rev]);
  return (
    <section className="paypage">
      <div className="paybar">
        <h1>{t("Earnings & payouts", "Gains et versements")}</h1>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {t("FR", "EN")}
        </button>
        <button onClick={reload}>{t("Refresh", "Actualiser")}</button>
      </div>
      <BenefitPanel fr={language==="fr"} reload={reload} rev={rev} />
      <p>
        {t(
          "Only “Approve and transfer” sends funds to a technician’s Stripe balance. Bank deposits follow Stripe’s payout schedule.",
          "Seul « Autoriser et transférer » envoie les fonds au solde Stripe du technicien. Le dépôt bancaire suit le calendrier de Stripe."
        )}
      </p>
      {error ? (
        <p role="alert">
          {t(
            "Unable to load. Refresh to retry.",
            "Échec du chargement. Actualisez la page."
          )}
        </p>
      ) : !rows ? (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      ) : (
        <>
          <Statement
            rows={rows}
            fr={language === "fr"}
            actions={row => (
              <Action key={row.token} row={row} reload={reload} />
            )}
          />
          <MonthlyMargin rows={rows} />
        </>
      )}
    </section>
  );
}
function Action({ row: r, reload }: { row: EarningsRow; reload: () => void }) {
  const { local: t } = useDesignLanguage();
  const [amount, setAmount] = useState((r.cap / 100).toFixed(2)),
    [rate, setRate] = useState(String(r.commission)),
    [busy, lock] = useState(false),
    [error, fail] = useState(false),
    [stripe, method] = useState(!!r.transferPending);
  const state = stage(r),
    split = state === "split",
    ready = state === "ready" || (state === "pending" && !!r.approved && r.payoutApproved);
  const labour = Math.round(Number(amount.replace(",", ".")) * 100),
    percent = Number(rate),
    fee = Math.round((labour * percent) / 100);
  const valid =
    /^\d+([.,]\d{1,2})?$/.test(amount) &&
    labour > 0 &&
    labour <= r.cap &&
    /^\d+$/.test(rate) &&
    percent >= r.commission && percent <= 100;
  const cad = (v: number) => (v / 100).toFixed(2) + " CAD";
  return (
    <>
      <a href={"/admin/commercial#invoice/" + encodeURIComponent(r.invoiceId)}>
        {t("View invoice", "Voir la facture")} ↗
      </a>
      {state === "email" && <b role="status">{r.completionEmailState==="disputed" ? t("Customer reported a problem. Resolve it before requesting confirmation again.","Le client signale un problème. Réglez-le avant de redemander sa confirmation.") : t("Payout on hold until the customer confirms the work. Check Dispatch for the email status.","Versement en attente de confirmation du client. Vérifiez le courriel dans la répartition.")}</b>}
      {state === "review" && r.settledBy && (
        <b>
          {t(
            "Prior transfer on file. Do not pay again.",
            "Transfert déjà inscrit. Ne payez pas de nouveau."
          )}
        </b>
      )}
      {r.transferPending && <p role="alert">{t("Do not pay again. Check Stripe and verify the existing transfer below. If none appears, contact Stripe before taking further action.","Ne payez pas de nouveau. Vérifiez le transfert existant ci-dessous. Si aucun transfert ne s’affiche, contactez Stripe.")}</p>}
      {r.canTransfer && state==="approval" && <details className="my-3 rounded-xl border p-3">
        <summary>{t("Pay through Stripe","Payer avec Stripe")} · {cad(r.approved!.technician)}</summary>
        <p>{t("This moves money immediately. Confirm the technician, job and amount. Check that no other payment was made.","Ce transfert envoie les fonds immédiatement. Vérifiez le technicien, le travail et le montant. Assurez-vous qu’aucun autre paiement n’a été fait.")}</p>
        <form onSubmit={async e=>{
          e.preventDefault();
          if(busy)return;
          const code=String(new FormData(e.currentTarget).get("code"));
          const cents=r.approved!.technician;
          if(!window.confirm(t("Transfer now to ","Transférer maintenant à ")+r.name+" · "+r.job+" · "+cad(cents)+"?"))return;
          lock(true);
          try{
            await axios.post(url+"/transfer",{id:r.id,token:r.token,cents,code,confirmed:true});
            reload();
          }catch(e){
            window.alert(axios.isAxiosError(e)&&e.response?.status===403?t("Enable two-step login and enter a fresh authenticator code.","Activez la validation en deux étapes et saisissez un nouveau code."):t("Transfer unconfirmed. Check Stripe and refresh before taking any further action.","Transfert non confirmé. Vérifiez Stripe et actualisez la page avant de continuer."));
            reload();
          }
        }}>
          <label>{t("Authenticator code","Code d’authentification")}
            <input name="code" type="password" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}"/>
          </label>
          <button disabled={busy}>{t("Approve and transfer","Autoriser et transférer")} · {cad(r.approved!.technician)}</button>
        </form>
      </details>}
      {(split || ready || state === "approval") && (
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (busy || (split && !valid)) return;
            const form = new FormData(e.currentTarget),
              reference = String(form.get("reference") || "").trim();
            const base = { id: r.id, token: r.token, confirmed: true };
            lock(true);
            fail(false);
            try {
              if (split)
                await axios.post(url, {
                  id: r.id,
                  token: r.token,
                  labour,
                  percent,
                  agreed: true,
                });
              else if (!ready) await axios.post(url + "/approval", base);
              else if (stripe)
                await axios.post(url + "/reconcile", {
                  id: r.id,
                  transfer: reference,
                });
              else
                await axios.post(url + "/bank", {
                  ...base,
                  cents: r.approved!.technician,
                  reference,
                });
              reload();
            } catch {
              fail(true);
              lock(false);
            }
          }}
        >
          {split && (
            <>
              <label>
                {t("Agreed labour", "Main-d’œuvre convenue")} ·{" "}
                {t("max", "max")} {cad(r.cap)}
                <input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                />
              </label>
              <label>
                FixMyDoor (%)
                <input
                  required
                  type="number"
                  min={r.commission}
                  max="100"
                  value={rate}
                  onChange={e => setRate(e.target.value)}
                />
              </label>
              <output>
                {valid
                  ? "FixMyDoor " +
                    cad(fee) +
                    " · " +
                    t("Technician", "Technicien") +
                    " " +
                    cad(labour - fee)
                  : t(
                      "Check the labour amount and whole percentage.",
                      "Vérifiez le montant et le pourcentage entier."
                    )}
              </output>
            </>
          )}
          {ready && (
            <>
              {r.connect && (
                <label>
                  {t("Transfer method", "Mode de transfert")}
                  <select
                    disabled={!!r.transferPending}
                    value={stripe ? "stripe" : "bank"}
                    onChange={e => method(e.target.value === "stripe")}
                  >
                    <option value="bank">
                      {t("Bank transfer", "Virement bancaire")}
                    </option>
                    <option value="stripe">Stripe</option>
                  </select>
                </label>
              )}
              {stripe&&<button type="button" disabled={busy} onClick={async e=>{
                const input=e.currentTarget.form?.elements.namedItem("reference") as HTMLInputElement;
                if(!input)return;
                lock(true);fail(false);input.value="";
                try{const {data}=await axios.post(url+"/match",{id:r.id,token:r.token});input.value=data.transfer}
                catch{fail(true)}finally{lock(false)}
              }}>{t("Find existing Stripe transfer","Rechercher un transfert Stripe existant")}</button>}
              <label>
                {stripe
                  ? "Stripe ID (tr_…)"
                  : t(
                      "Bank transaction reference · 6–64 letters, digits or hyphens. Never enter account details.",
                      "Référence bancaire · 6 à 64 lettres, chiffres ou tirets. Aucun numéro de compte."
                    )}
                <input
                  key={String(stripe)}
                  required
                  name="reference"
                  autoComplete="off"
                  maxLength={stripe ? 103 : 64}
                  pattern={stripe ? "tr_[a-zA-Z0-9]{5,100}" : undefined}
                  minLength={6}
                />
              </label>
            </>
          )}
          <label key={String(stripe)}>
            <input required type="checkbox" />{" "}
            {split
              ? t(
                  "I checked the agreement and excluded materials, taxes and expenses.",
                  "J’ai vérifié l’entente et exclu les matériaux, taxes et dépenses."
                )
              : ready
                ? t(
                    "I checked the completed transfer, recipient and exact amount.",
                    "J’ai vérifié le transfert effectué, le bénéficiaire et le montant exact."
                  )
                : t(
                    "I verified this amount and technician for internal approval.",
                    "J’ai vérifié le montant et le technicien pour autorisation interne."
                  )}
          </label>
          <button disabled={busy || (split && !valid)}>
            {busy
              ? t("Saving…", "Enregistrement…")
              : split
                ? t("Approve split", "Approuver la répartition")
                : !ready
                  ? t("Approve manual payout only", "Autoriser le versement manuel seulement")
                  : stripe
                    ? t(
                        "Verify Stripe transfer",
                        "Vérifier le transfert Stripe"
                      )
                    : t("Record bank transfer", "Inscrire le virement")}
          </button>
          {error && (
            <p role="alert">
              {t(
                "Could not confirm. Refresh and check the record and reference before retrying.",
                "Échec de confirmation. Actualisez et vérifiez le dossier et la référence avant de réessayer."
              )}
            </p>
          )}
        </form>
      )}
    </>
  );
}
