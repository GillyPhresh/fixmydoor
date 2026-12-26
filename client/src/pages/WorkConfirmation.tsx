import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Wordmark } from "@/components/PublicChrome";
import "./portal.css";

type Review={reference:string;summary:string};
export default function WorkConfirmation(){
  const [token]=useState(()=>location.hash.slice(1));
  const [fr,setFr]=useState(()=>new URLSearchParams(location.search).get("lang")==="fr");
  const [work,setWork]=useState<Review>();
  const [status,setStatus]=useState<"loading"|"ready"|"busy"|"invalid"|"retry"|"CONFIRM"|"DISPUTE">("loading");
  const locked=useRef(false);
  const t=(en:string,frText:string)=>fr?frText:en;
  useEffect(()=>{
    history.replaceState(null,"",location.pathname+location.search);
    if(!/^[A-Za-z0-9_-]{43}$/.test(token)){setStatus("invalid");return;}
    const controller=new AbortController();
    axios.post<Review>("/api/portal/public/work-confirmation",{token},{signal:controller.signal})
      .then(r=>{setWork(r.data);setStatus("ready")})
      .catch(()=>{if(!controller.signal.aborted)setStatus("invalid")});
    return ()=>controller.abort();
  },[token]);
  async function decide(decision:"CONFIRM"|"DISPUTE"){
    if(locked.current)return;
    locked.current=true;setStatus("busy");
    try{
      await axios.post("/api/portal/public/work-confirmation",{token,decision});
      setStatus(decision);
    }catch{locked.current=false;setStatus("retry")}
  }
  return <main className="portal-page" data-no-translate lang={fr?"fr":"en"}>
    <header className="portal-topline"><a className="portal-brand" href="/"><Wordmark/></a><button className="portal-secondary" onClick={()=>setFr(!fr)}>{fr?"English":"Français"}</button></header>
    <section className="portal-auth-card customer-access" style={{overflowWrap:"anywhere"}}>
      <h1>{t("How did the repair go?","Comment se sont passés les travaux ?")}</h1>
      {work && <div className="portal-notice"><strong>{work.reference}</strong><p>{work.summary}</p></div>}
      <div role="status">
        {status==="loading" && t("Checking your link…","Vérification du lien…")}
        {status==="invalid" && t("We couldn’t open this link. It may have expired or already been used. Please reply to your service email.","Ce lien est peut-être expiré ou déjà utilisé. Répondez au courriel de service pour obtenir de l’aide.")}
        {status==="CONFIRM" && t("Thank you. Your confirmation is recorded. You haven’t been charged.","Merci. Nous avons enregistré votre confirmation. Aucuns frais supplémentaires.")}
        {status==="DISPUTE" && t("We’ve flagged the job for management. Technician payment is on hold. Reply to your email to tell us what happened.","La direction doit examiner le dossier. Le versement au technicien est suspendu. Répondez au courriel pour décrire le problème.")}
        {status==="retry" && t("We couldn’t verify your response. Try again or reply to the service email.","Réessayez ou répondez au courriel de service.")}
      </div>
      {work && ["ready","busy","retry"].includes(status) && <>
        <p>{t("Confirm only if the agreed work is finished. Your response determines whether management can approve technician pay. No new charge will be made.","Confirmez uniquement si les travaux convenus sont terminés. Votre réponse permet à la direction d’examiner le paiement du technicien. Aucuns frais supplémentaires.")}</p>
        <div className="grid gap-3"><button className="portal-primary" disabled={status==="busy"} onClick={()=>void decide("CONFIRM")}>{t("I confirm the work is complete","Je confirme la fin des travaux")}</button>
        <button className="portal-secondary" disabled={status==="busy"} onClick={()=>void decide("DISPUTE")}>{t("Report a problem","Signaler un problème")}</button></div>
      </>}
    </section>
  </main>
}
