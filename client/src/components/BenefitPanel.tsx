import {useEffect,useState} from "react";
import axios from "axios";
type Rules={revision:string;commission:number;credit:number;limit:number};
type Report={rules:Rules;connect:boolean;transfers?:boolean;summary:{gross:number;refunds:number;net:number;processing:number;pending:number;count:number}};
const url="/api/admin/earnings/benefits";
export function BenefitPanel({fr,reload,rev}:{fr:boolean;reload:()=>void;rev:number}){
 const [status,show]=useState<{platform:string;approved:number;linked:number}>();
 const [info,set]=useState<Report>(),[busy,lock]=useState(false),[note,say]=useState("");
 const t=(a:string,b:string)=>fr?b:a;
 const money=(n:number)=>(n/100).toLocaleString(fr?"fr-CA":"en-CA",{currency:"CAD",style:"currency"});
 useEffect(()=>{let active=true;axios.get(url).then(r=>{if(active)set(r.data)}).catch(()=>{if(active)set(undefined)});return()=>{active=false}},[rev]);
 if(!info)return <p>{t("Refresh if Stripe totals are unavailable.","Actualisez si les totaux Stripe sont indisponibles.")}</p>;
 const {summary:s,rules:r}=info;
 async function update(body?:Rules){
   lock(true);say("");
   try{
    const response=await axios.post(url+(body?"":"/fees"),body||{});
    say(body?t("Rules saved","Règles enregistrées"):t("Fees verified","Frais vérifiés")+" · "+response.data.recorded);
    reload();
   }catch{say(t("Refresh and check the latest rules before retrying.","Actualisez et vérifiez les règles avant de réessayer."))}
   finally{lock(false)}
 }
 return <section className="rounded-2xl border border-orange-200 bg-white p-4 my-4">
  <h2 className="text-xl font-bold">{t("Stripe receipts","Encaissements Stripe")} · CAD</h2>
  <p>{t("Service payments and paid membership invoices, all time","Services et abonnements payés depuis le début")} · {s.count}</p>
  <dl className="grid grid-cols-2 lg:grid-cols-4 gap-2 my-3">
   {[[t("Gross","Brut"),s.gross],[t("Service refunds","Remboursements de services"),s.refunds],[t("Verified fees","Frais vérifiés"),s.processing],[t("Verified net","Net vérifié"),s.net]].map(([k,n])=><div key={k} className="rounded-xl bg-orange-50 p-3 break-words"><dt>{k}</dt><dd className="font-bold text-lg">{money(Number(n))}</dd></div>)}
  </dl>
  <p>{t("Net includes fee-verified charges only, before technician shares and account-level adjustments.","Net des paiements vérifiés, avant parts des techniciens et ajustements du compte.")}</p>
  {s.pending>0&&<p role="status">{s.pending} {t("awaiting fee verification","en attente de vérification")} <button disabled={busy} onClick={()=>update()}>{t("Check fees","Vérifier les frais")}</button></p>}
  <div className="my-3 rounded-xl border p-3">
   <b>Stripe Connect</b>
   <p role="status">{!info.connect?t("Production setup required","Configuration requise en production"):status?.platform==="verified"?t("Platform and read permissions verified","Plateforme et accès en lecture vérifiés"):status?t("Check the platform, payout eligibility and restricted key permissions.","Vérifiez la plateforme, les versements et les droits de la clé restreinte."):t("Check access before onboarding.","Vérifiez les accès avant l’inscription.")}</p>
   <p>{info.transfers?t("Transfers enabled. Use an authenticator code for each approval.","Transferts activés. Un code d’authentification est requis pour chaque autorisation."):t("Automatic transfers are off. Recording a transfer does not send money.","Transferts automatiques désactivés. L’inscription d’un transfert n’envoie pas de fonds.")}</p>
   {status&&<p>{status.linked} / {status.approved} {t("approved technicians linked. Each technician must complete Stripe verification.","techniciens approuvés liés. Chaque technicien doit terminer la vérification Stripe.")}</p>}
   <button type="button" disabled={busy} onClick={async()=>{lock(true);show(undefined);say("");try{show((await axios.get(url+"/connect",{timeout:28000})).data)}catch{say(t("Unable to check Stripe","Vérification Stripe impossible"))}finally{lock(false)}}}>{t("Check Connect access","Vérifier les accès Connect")}</button>
  </div>
  <details>
   <summary className="cursor-pointer py-3 font-semibold">{t("Commission and referral rules","Commission et parrainage")}</summary>
   <form key={r.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void update({revision:r.revision,commission:Number(f.get("commission")),credit:Math.round(Number(f.get("credit"))*100),limit:Math.round(Number(f.get("limit"))*100)})}}>
    <p>{t("Applies to new split approvals, future referrals and new quotes. Referral savings cannot exceed 20% of labour or stack with membership discounts.","Pour les nouvelles approbations, les futurs parrainages et les nouveaux devis. Crédit limité à 20 % de la main-d’œuvre, non cumulable.")}</p>
    <div className="grid gap-3 md:grid-cols-3 my-3">{(["commission","credit","limit"] as const).map((k,i)=><label key={k}>{[t("Minimum commission (%)","Commission minimale (%)"),t("Per referral (CAD)","Par parrainage (CAD)"),t("Per repair cap (CAD)","Plafond par réparation (CAD)")][i]}
    <input className="block w-full min-w-0 p-3 border rounded-lg" name={k} required type="number" min="0" max={i?50:100} step={i?0.01:1} defaultValue={r[k]/(i?100:1)}/></label>)}</div>
    <button type="submit" disabled={busy}>{t("Save rules","Enregistrer")}</button>
   </form>
  </details>
  <div role="status">{note}</div>
 </section>
}