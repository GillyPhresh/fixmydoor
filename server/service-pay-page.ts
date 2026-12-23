import { registration } from "../shared/registration";
export function paymentPage(nonce: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FixMyDoor Services · Payment / Paiement</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:linear-gradient(120deg,#fffaf3,#f6e9d8);min-height:100vh;color:#382013;font:16px/1.5 system-ui,sans-serif}header{display:flex;justify-content:space-between;align-items:center;padding:14px max(5%,16px);background:#382013;color:white}header strong{font-size:clamp(17px,4vw,22px);letter-spacing:-.6px}strong span{color:#ffd08e}main{max-width:920px;margin:clamp(20px,7vh,80px) auto;padding:0 14px 34px}small{font-weight:700;color:#865122}h1{font-size:clamp(26px,4vw,40px);line-height:1.1;letter-spacing:-1px;margin:10px 0 24px}section,aside{padding:clamp(18px,4vw,32px);min-width:0}aside{background:#fff8ee;border-top:1px solid #ecdac6}.sheet{background:white;border:1px solid #eadbc9;border-radius:22px;box-shadow:0 12px 34px #5328070c;overflow:hidden}p{margin:8px 0 15px;overflow-wrap:anywhere}b{font-size:clamp(26px,5vw,38px);letter-spacing:-1px;display:block;overflow-wrap:anywhere}.row{display:flex;gap:14px;flex-wrap:wrap;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eadbc9}button{font:inherit;font-weight:650;border-radius:12px;cursor:pointer;padding:12px 14px;min-height:46px;width:100%;margin:6px 0;border:1px solid #bf9979;background:white;color:#542904}button.main{background:#b93408;color:white;border-color:#b93408}button:disabled{opacity:.6}header button{width:auto;font-size:14px;margin:0;padding:6px 14px;min-height:44px}button:focus-visible{outline:3px solid #2563eb}a{color:#913509}footer{padding:18px 2px;font-size:14px}.state{color:#785018;font-weight:650}.ok{color:#136b38}#ref{font-size:13px;color:#725c50}#note{color:#983509}aside p{font-size:15px}@media(min-width:730px){.sheet{display:grid;grid-template-columns:1.05fr 1fr}aside{border-left:1px solid #ecdac6;border-top:none}}@media print{button,footer{display:none}}

 body{background:#f9f5ef;color:#3c2113}
 header{background:white;color:#361e11;padding:14px max(16px,calc((100% - 900px)/2));border-bottom:1px solid #ebdfd3}
 header strong{display:flex;align-items:center;gap:8px;line-height:1.03}
 header strong b{font-size:21px;color:#371f0f}header strong span{display:block;color:#673814;font-size:15px;font-weight:450}
 header img{margin-inline:-12px}
 main{max-width:928px;margin:clamp(22px,6vh,60px) auto}
 h1{font-weight:780;margin:6px 0 20px}
 #label{text-transform:uppercase;letter-spacing:2px;color:#953609;font-size:12px}
 section{background:radial-gradient(circle at 100% 0%,#784026,#3c2112 67%);color:#fff;position:relative}
 section small{color:#ffd59b}section b{font-size:clamp(36px,6vw,50px);line-height:1.2;margin:5px 0 16px}
 .row{border-color:#ffffff38;font-size:15px}
 #ref{color:#f0d8bf;font-size:12px;margin:14px 0 0}
 aside{background:white;border:0}aside p{line-height:1.48;color:#665043}
 .state{font-size:20px;color:#421f0f;letter-spacing:-.4px}.ok{color:#17663c}
 button.main{background:#c33b08;border-color:#c33b08;min-height:54px}
 button:hover{box-shadow:0 3px 12px #5a230b18}button.main:hover{background:#9e2d04}
 #package:not(:empty){margin:16px 0;border-block:1px solid #ebdfd3;padding:14px 0;overflow-wrap:anywhere}
 #package p{margin:5px 0 0;font-size:14px}
 #buttons p{font-size:14px}
 footer{display:flex;flex-wrap:wrap;justify-content:center;gap:0 18px;font-weight:600}
 footer a{padding:12px 0}
 @media print{section,section small,#ref{color:black;background:white}}
 </style></head><body><header><strong><img alt="" width="66" height="36" src="/email-mark-v1.png"><span><b>FixMyDoor</b><span>Services</span></span></strong><button id="lang">FR</button></header>
<main><small id="label"></small><h1 id="title"></h1><div class="sheet"><section><div id="summary"></div><p id="ref"></p></section><aside><div id="state" role="status" class="state"></div><p id="hint"></p><div id="package"></div><div id="buttons"></div><p id="note" role="alert"></p></aside></div><footer><a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a> <a href="tel:+14383471823">+1 (438) 347-1823</a><small>${registration}</small></footer></main>
<script nonce="${nonce}">
const el=id=>document.getElementById(id), params=new URLSearchParams(location.search),ref=params.get("attempt");
let token=location.hash.slice(1),fr=params.get("lang")==="fr"||navigator.language.startsWith('fr'),busy=false,timer,tries=0;
try{if(!token&&ref)token=sessionStorage.getItem('fmd-pay-'+ref)||'';if(ref||sessionStorage.getItem('fmd-fr')&&!params.has('lang'))fr=sessionStorage.getItem('fmd-fr')==='true'}catch{}
history.replaceState(null,'',location.pathname);
const t=(a,b)=>fr?b:a, money=c=>new Intl.NumberFormat(fr?'fr-CA':'en-CA',{style:'currency',currency:'CAD'}).format(c/100);
function add(parent,tag,value,css=''){const n=document.createElement(tag);n.textContent=value;n.className=css;parent.append(n);return n}
function button(name,fn,primary=false){add(el('buttons'),'button',name,primary?'main':'').onclick=fn}
async function request(pay,assistance){
 const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pay,assistance}),cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(String(r.status));return r.json()
}
function render(i){
 el('summary').replaceChildren();el('buttons').replaceChildren();el('note').textContent='';
 el('ref').textContent=t('Invoice','Facture')+' · '+i.number;
 el('title').textContent=!i.due?t('Payment summary','Récapitulatif du paiement'):i.advance?t('Review your deposit','Vérifiez votre acompte'):t('Review your payment','Vérifiez votre paiement');
 add(el('summary'),'small',i.due?t('Balance due · CAD','Solde à payer · CAD'):t('Paid · CAD','Payé · CAD'));
 add(el('summary'),'b',money(i.due||i.paid));
 for(const [label,c] of [[t('Invoice total','Total de la facture'),i.total],[t('Received','Paiements reçus'),i.paid]]){
 const row=add(el('summary'),'div','','row');add(row,'span',label);add(row,'strong',money(c))}
 el('package').replaceChildren();
 const pack=i.packageInfo?.[fr?1:0];
 if(pack){add(el('package'),'strong',pack.scope);add(el('package'),'p',pack.terms)}
 const checking=ref&&params.get('payment')==='return'&&i.pending;
 el('state').className=i.cleared?'state ok':'state';
 el('state').textContent=checking?t('Verifying payment…','Vérification du paiement…'):i.advance&&!i.due?t('Booking deposit received','Acompte reçu'):!i.due?t('Paid in full','Payée en totalité'):i.cleared?t('Deposit received','Acompte reçu'):i.pending?t('Checkout in progress','Paiement en cours'):t('Secure payment with Stripe','Paiement sécurisé avec Stripe');
 el('hint').textContent=checking?t('Please wait for confirmation before paying again.','Attendez la confirmation avant de payer à nouveau.'):i.advance?t('This deposit counts toward your final invoice. Approve the quote before work begins.','Cet acompte sera déduit de votre facture. Approuvez le devis avant les travaux.'):i.cleared?t('Thank you. Contact us to confirm your appointment details.','Merci. Contactez-nous pour confirmer votre rendez-vous.'):i.prepay?t('Once payment is confirmed, our team can arrange your service.','Une fois le paiement confirmé, notre équipe peut organiser le service.'):t('Check your invoice number before continuing.','Vérifiez le numéro de facture avant de continuer.');
 if(pack&&!checking){
   if(!i.due)el('hint').textContent=t('Thank you. Save this receipt for your records.','Merci. Conservez ce reçu.');
   else if(!i.pending)el('hint').textContent=t('Check the details below before continuing to Stripe. No account needed.','Vérifiez les détails avant de passer à Stripe. Aucun compte requis.');
   if(i.awaitingVisit)el('hint').textContent+=' '+t('We’ll confirm your appointment separately.','Nous confirmerons votre rendez-vous séparément.');
 }
 if(checking&&tries++<8)timer=setTimeout(load,3000);
 if(i.canPay&&!checking){
 if(!i.pending&&i.deposit)add(el('buttons'),'p',t('After the deposit, the remaining balance will be ','Après cet acompte, le solde sera de ')+money(i.due-i.deposit)+'.');
 for(const [cents,deposit] of [[i.due,false],[i.deposit,true]]){
 if(!cents||i.pending&&i.pending!==cents)continue;
 button((i.pending?t('Resume checkout','Reprendre le paiement'):deposit?t('Pay deposit','Payer l’acompte'):i.advance?t('Pay deposit','Payer l’acompte'):t('Pay balance','Payer le solde'))+' · '+money(cents),()=>pay(cents,deposit),!!(i.pending||!deposit))}
 add(el('buttons'),'p',t('Card details are entered only on Stripe.','Les données de carte sont saisies uniquement sur Stripe.'))}
 if(i.due&&!i.canPay)el('note').textContent=t('Contact us to review payment options.','Contactez-nous pour les options de paiement.');
 if(i.due&&!checking){
const act=async action=>{if(busy)return;busy=true;try{render(await request(undefined,action))}catch{el('note').textContent=t('Please contact FixMyDoor for help.','Veuillez contacter FixMyDoor.')}finally{busy=false}};
if(i.approved)el('hint').textContent=i.approved==='approve-arrival'?t('Payment approved on arrival. Balance still due.','Paiement autorisé à l’arrivée. Solde à régler.'):t('Payment approved on completion. Balance still due.','Paiement autorisé à la fin des travaux. Solde à régler.');
else if(['arrival','completion','help'].includes(i.request))el('hint').textContent=t('Your request is with our team. We’ll contact you. Your balance remains due.','Demande transmise. Nous vous contacterons. Le solde reste dû.');
else if(i.request==='link')el('hint').textContent=t('Payment link requested. You can also pay here.','Lien de paiement demandé. Vous pouvez aussi payer ici.');
if(i.later&&!i.approved&&!['arrival','completion'].includes(i.request)){
 add(el('buttons'),'p',t('Need more flexibility? Subject to team approval.','Besoin de flexibilité ? Sous réserve d’autorisation.'));
 button(t('Request payment on arrival','Demander à payer à l’arrivée'),()=>act('arrival'));
 button(t('Request payment after service','Demander à payer après les travaux'),()=>act('completion'));
}
if(i.request!=='help')button(t('Request payment help','Demander de l’aide'),()=>act('help'));
if(!i.stopped)button(t('Stop payment reminders','Arrêter les rappels'),()=>act('stop'));
else add(el('buttons'),'p',t('Reminders stopped','Rappels désactivés'));
}
if(i.due)button(t('Refresh status','Actualiser'),load);
 if(i.paid)button(t('Print summary / Save PDF','Imprimer / Enregistrer en PDF'),()=>window.print())
}
async function pay(cents,deposit){
 if(busy)return;busy=true;clearTimeout(timer);document.querySelectorAll('button').forEach(x=>x.disabled=true);
 try{const data=await request({cents,deposit});const u=new URL(data.url);if(u.origin!=='https://checkout.stripe.com'||u.username||u.password)throw Error();
 try{sessionStorage.setItem('fmd-pay-'+data.attempt,token);sessionStorage.setItem('fmd-fr',String(fr))}catch{}
 location.assign(u.href)
 }catch{busy=false;document.querySelectorAll('button').forEach(x=>x.disabled=false);el('note').textContent=t('Refresh the balance before retrying. If charged, contact us.','Actualisez le solde avant de réessayer. Si vous avez été débité, contactez-nous.')}
}
async function load(){
 if(busy)return;busy=true;clearTimeout(timer);
 el('lang').textContent=fr?'EN':'FR';document.documentElement.lang=fr?'fr':'en';el('label').textContent=t('SERVICE INVOICE','FACTURE DE SERVICE');el('title').textContent=t('Your service payment','Votre paiement');
 try{if(!token)throw Error('403');render(await request())}catch(e){el('buttons').replaceChildren();el('package').replaceChildren();el('ref').textContent='';el('note').textContent='';el('summary').textContent=t('Payment unavailable','Paiement indisponible');el('state').textContent=t('Reopen your original payment link or request a new link from FixMyDoor.','Rouvrez votre lien de paiement original ou demandez un nouveau lien à FixMyDoor.');el('hint').textContent='';if(token)button(t('Retry','Réessayer'),load)}finally{busy=false}
}
el('lang').onclick=()=>{if(!busy){fr=!fr;load()}};window.onpageshow=e=>{if(e.persisted){busy=false;el('lang').disabled=false;load()}};load()
</script></body></html>`;
}
