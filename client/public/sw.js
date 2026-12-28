const CACHE_NAME = "fixmydoor-v18";
const URLS_TO_CACHE = [
  "/portal-offline.html", "/shift-v1.js",
  "/manifest.json",
  "/admin-manifest.json",
  "/portal-manifest.json",
  "/fixmydoor-official-logo.png?v=20261211",
  "/icons/fixmydoor-app-32.png",
  "/icons/fixmydoor-app-48.png",
  "/icons/fixmydoor-app-72.png",
  "/icons/fixmydoor-app-96.png",
  "/icons/fixmydoor-app-128.png",
  "/icons/fixmydoor-app-180.png",
  "/icons/fixmydoor-app-192.png",
  "/icons/fixmydoor-app-512.png"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.allSettled(URLS_TO_CACHE.map(url=>cache.add(url))))
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("fixmydoor-") && key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
    ])
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin || requestUrl.pathname.startsWith("/api/")) {
    return;
  }

  if (!requestUrl.search && ["/portal-offline.html","/shift-v1.js"].includes(requestUrl.pathname) && !event.request.headers.has("Authorization")){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME);
      const copy=await cache.match(requestUrl.pathname);
      if(copy)return copy;
      return fetch(event.request);
    })());return;
  }
  const isPrivate = /^\/(?:track\/|admin(?:\/|$))/.test(requestUrl.pathname);
  if (isPrivate) return;
  if (/^\/portal(?:\/|$)/i.test(requestUrl.pathname) || event.request.headers.has("Authorization")) return;
  const isNavigation = event.request.mode === "navigate";
  const isStaticAsset = /\.(?:js|css|png|jpe?g|webp|gif|svg|ico|woff2?|json|xml|mp4|webm|ogg)$/i.test(requestUrl.pathname);

  // A navigation can contain booking details. Never persist the requested URL.
  if (isNavigation) {
    event.respondWith(fetch(event.request).catch(() => new Response(
      '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>FixMyDoor</title><main><h1>FixMyDoor Services</h1><p>You are offline. Reconnect and reload to check your request.</p><p lang="fr">Vous êtes hors ligne. Reconnectez-vous et rechargez la page pour vérifier votre demande.</p><p><a href="/portal-offline.html">Offline schedule / Horaire hors ligne</a></p><a href="tel:+14383471823">+1 (438) 347-1823</a></main></html>',
      {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}}
    )));
    return;
  }
  if (!isStaticAsset || requestUrl.search || !/^\/(?:assets\/|icons\/|brand-scenes\/|service-photography\/|(?:admin-|portal-)?manifest\.json$)/.test(requestUrl.pathname)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const cached=await cache.match(event.request);
    if(cached && requestUrl.pathname.startsWith("/assets/")) return cached;
    try {
      const response=await fetch(event.request);
      if(response.ok && response.type==="basic" && !response.redirected && !/private|no-store/i.test(response.headers.get("cache-control")||"")){
        await cache.put(event.request,response.clone()).catch(()=>{});
      }
      return response;
    }catch(error){if(cached)return cached;throw error}
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function requestUrl(id){
 return typeof id==="string"&&/^[a-zA-Z0-9_-]{1,50}$/.test(id)?"/admin?tab=jobs&booking="+encodeURIComponent(id):"/admin";
}
self.addEventListener("push",event=>{
 let portal,record,invoice,update,finance,id,notice,proof,client,status,guest,kind,period,role,time,count;
 try{({portal,record,invoice,update,finance,booking:id,notice,proof,client,status,guest,kind,period,role,time,count}=event.data.json())}catch{}
 const automatic=["week","day","prepare"].includes(period)&&["owner","guest","customer","tech"].includes(role);
 const staff=role==="owner"||role==="tech";
 const fr=self.navigator?.language?.startsWith("fr");
 const agenda=fr?(staff?"Interventions":"Rendez-vous"):(staff?"Jobs":"Appointments");
 const message=period==="week"?(fr?agenda+" cette semaine : "+count+". Premier horaire : "+time+".":agenda+" this week: "+count+". First: "+time+". Review your schedule."):
 period==="day"?(fr?agenda+" aujourd’hui : "+count+". Prochain horaire : "+time+".":agenda+" today: "+count+". Next: "+time+". Check today's schedule."):
 staff?(fr?"Intervention dans environ 2 h ("+time+"). Préparez vos outils et votre trajet.":"Job in about 2 hours ("+time+"). Start preparing your tools and route."):
 (fr?"Votre rendez-vous approche ("+time+"). Préparez-vous pour la visite.":"Your appointment is in about 2 hours ("+time+"). Please get ready for your visit.");
 const copy={
   EN_ROUTE:["Your technician is on the way.","Votre technicien est en route."],
   ON_SITE:["Your technician has arrived.","Votre technicien est sur place."],
   offer:["New job offer. Review it and respond.","Nouvelle mission. Consultez-la et répondez."],
   schedule:["Your job schedule changed. Review the visit.","Horaire modifié. Vérifiez votre intervention."],
   message:["Support replied. Open your messages.","Le soutien a répondu. Consultez vos messages."],
   invoice:["Your invoice is ready. Review your balance.","Votre facture est prête. Vérifiez votre solde."],
   receipt:["Payment received. View your invoice.","Paiement reçu. Consultez votre facture."],
   quote:["Your quote is ready for review.","Votre devis est prêt à consulter."],
   REMOTE_CONFIRMATION:["Video consultation confirmed. Review how to join.","Consultation vidéo confirmée. Consultez les instructions."],
   REMOTE_REMINDER_24H:["Video consultation tomorrow. Prepare your questions.","Consultation vidéo demain. Préparez vos questions."],
   REMOTE_REMINDER_2H:["Video consultation coming up. Check your camera and link.","Consultation vidéo bientôt. Vérifiez la caméra et le lien."],
   REMOTE_COMPLETION:["Your consultation summary is ready.","Votre résumé de consultation est prêt."],
   PENDING:["Your service request was received.","Votre demande a été reçue."],
   CONFIRMED:["Your appointment is confirmed.","Votre rendez-vous est confirmé."],
   IN_PROGRESS:["Your service is in progress.","Votre intervention est en cours."],
   COMPLETED:["Your service is complete.","Votre intervention est terminée."],
   CANCELLED:["Your booking was cancelled.","Votre rendez-vous est annulé."]
 };
 const translated=key=>Object.hasOwn(copy,key)?copy[key][fr?1:0]:null;
 const clientBody=translated(kind)||translated(status)||(fr?"Votre demande a été mise à jour.":"Your service request was updated.");
 const booking=requestUrl(id)!=="/admin";
 event.waitUntil((async()=>{
 await self.registration.showNotification("FixMyDoor Services",{
  body:translated(portal)||(update?(fr?update.fr:update.title):finance==='paid'?(fr?'Paiement reçu. Vérifiez la facture.':'Payment recorded. Review payments.'):finance==='unpaid'?(fr?'Solde impayé. Consultez la facture.':'Outstanding payment. Review the invoice.'):automatic?message:client?clientBody:booking?(fr?"Nouvelle demande de service. Consultez la réservation.":"New service request. Tap to review the booking."):"Booking alerts are enabled."),
  badge:"/icons/fixmydoor-app-96.png",silent:false,
  icon:"/icons/fixmydoor-app-192.png",tag:portal?"portal-"+notice:update?'ops-'+update.url:finance?finance+"-"+(invoice||""): (automatic?"appointment-"+notice:client?"client-"+notice:booking?"request-"+id:"test"),data:{ops:update?.url,finance,invoice,id,client,guest,role,period,portal,record}
 });
 if((finance||update||portal||automatic||booking||client)&&/^[a-f0-9]{64}$/.test(notice)&&/^[a-f0-9]{64}$/.test(proof)){
   try{await fetch("/api/push/received",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({notice,proof})})}catch{}
 }
 if(!portal&&!update&&!finance&&!automatic&&!booking&&!client){
   for(const tab of await self.clients.matchAll({type:"window",includeUncontrolled:true})){
     if(new URL(tab.url).pathname.startsWith("/admin"))tab.postMessage({type:"FMD_TEST_RECEIVED"});
   }
 }
 })());
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const {client,guest,role,period,id,ops,portal,record,finance,invoice}=event.notification.data||{};
 const valid=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(x);
 const destination=()=>{
   if(typeof ops==="string"){
     try{
       const parsed=new URL(ops,self.location.origin);
       if(ops.startsWith("/")&&parsed.origin===self.location.origin&&/^\/admin(?:\/|$)/.test(parsed.pathname))return parsed.href;
     }catch{}
     return "/admin";
   }
   if(finance)return valid(invoice)?"/admin/commercial#invoice/"+invoice:finance==="paid"?"/admin?tab=payments":"/admin?tab=recovery";
   if(portal==="message")return "/portal?inbox=1";
   if(["offer","schedule","EN_ROUTE","ON_SITE","IN_PROGRESS"].includes(portal))return valid(record)?"/portal#visit-"+record:"/portal#portal-work";
   if(portal==="invoice"||portal==="receipt"||portal==="quote"){
     const section=portal==="quote"?"quote":"invoice";
     return "/portal#"+(valid(record)?section+"-"+record:"portal-"+section+"s");
   }
   if(role==="owner"&&period!=="prepare")return "/admin?tab=visits"+(period==="week"?"&schedule=week":"");
   if(role==="tech")return "/portal#"+(valid(id)?"visit-"+id:"portal-work");
   if(client||role==="guest"||role==="customer"){
     if(guest&&/^[a-f0-9]{64}$/.test(guest))return "/api/client-push/open/"+guest;
     return valid(record)?"/portal#booking-"+record:"/portal#portal-bookings";
   }
   return requestUrl(id);
 };
 const url=new URL(destination(),self.location.origin);
 event.waitUntil((async()=>{
 const tabs=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 const same=tabs.find(t=>t.url===url.href);
 if(same){
   try{
     const current=await same.focus();
     if(!ops&&!portal&&!client&&!finance&&!role&&valid(id)){
       current?.postMessage?.({type:"FMD_REFRESH_BOOKING",booking:id});
       return current;
     }
     if(current?.navigate)return await current.navigate(url.href);
   }catch{}
 }
 return self.clients.openWindow(url.href);
 })());
});
