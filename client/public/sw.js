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
 let update,finance,id,notice,proof,client,status,guest,kind,period,role,time,count;
 try{({update,finance,booking:id,notice,proof,client,status,guest,kind,period,role,time,count}=event.data.json())}catch{}
 const automatic=["week","day","prepare"].includes(period)&&["owner","guest","customer","tech"].includes(role);
 const staff=role==="owner"||role==="tech";
 const fr=self.navigator?.language?.startsWith("fr");
 const agenda=fr?(staff?"Interventions":"Rendez-vous"):(staff?"Jobs":"Appointments");
 const message=period==="week"?(fr?agenda+" cette semaine : "+count+". Premier horaire : "+time+".":agenda+" this week: "+count+". First: "+time+". Review your schedule."):
 period==="day"?(fr?agenda+" aujourd’hui : "+count+". Prochain horaire : "+time+".":agenda+" today: "+count+". Next: "+time+". Check today's schedule."):
 staff?(fr?"Intervention dans environ 2 h ("+time+"). Préparez vos outils et votre trajet.":"Job in about 2 hours ("+time+"). Start preparing your tools and route."):
 (fr?"Votre rendez-vous approche ("+time+"). Préparez-vous pour la visite.":"Your appointment is in about 2 hours ("+time+"). Please get ready for your visit.");
 const clientBody=kind==="reminder"?"Upcoming appointment reminder.":({PENDING:"Your service request was received.",CONFIRMED:"Your appointment is confirmed.",IN_PROGRESS:"Your service is in progress.",COMPLETED:"Your service is complete.",CANCELLED:"Your booking was cancelled."})[status]||"Your service request was updated.";
 const booking=requestUrl(id)!=="/admin";
 event.waitUntil((async()=>{
 await self.registration.showNotification("FixMyDoor Services",{
  body:update?(fr?update.fr:update.title):finance==='paid'?'Payment recorded. Review payments.':finance==='unpaid'?'Outstanding payment. Open recovery centre.':automatic?message:client?clientBody:booking?"New service request. Tap to review the booking.":"Booking alerts are enabled.",
  badge:"/icons/fixmydoor-app-96.png",silent:false,
  icon:"/icons/fixmydoor-app-192.png",tag:update?'ops-'+update.url:finance|| (automatic?"appointment-"+notice:client?"client-"+notice:booking?"request-"+id:"test"),data:{ops:update?.url,finance,id,client,guest,role,period}
 });
 if((automatic||booking||client)&&/^[a-f0-9]{64}$/.test(notice)&&/^[a-f0-9]{64}$/.test(proof)){
   try{await fetch("/api/push/received",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({notice,proof})})}catch{}
 }
 if(!update&&!finance&&!automatic&&!booking&&!client){
   for(const tab of await self.clients.matchAll({type:"window",includeUncontrolled:true})){
     if(new URL(tab.url).pathname.startsWith("/admin"))tab.postMessage({type:"FMD_TEST_RECEIVED"});
   }
 }
 })());
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const {client,guest,role,period,id}=event.notification.data||{};
 const ops=event.notification.data?.ops;
 const url=new URL(typeof ops==='string'&&/^\/admin(?:[/?#]|$)/.test(ops)&&new URL(ops,self.location.origin).origin===self.location.origin?ops:event.notification.data?.finance==='unpaid'?'/admin?tab=recovery':event.notification.data?.finance==='paid'?'/admin?tab=payments':role==="owner"&&period!=="prepare"?"/admin?tab=visits"+(period==="week"?"&schedule=week":""):role==="tech"?"/portal#"+(id&&/^[a-zA-Z0-9_-]{1,50}$/.test(id)?"visit-"+id:"portal-work"):client||role==="guest"||role==="customer"?(guest&&/^[a-f0-9]{64}$/.test(guest)?"/api/client-push/open/"+guest:"/portal#portal-bookings"):requestUrl(event.notification.data?.id),self.location.origin);
 event.waitUntil((async()=>{
 const tabs=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 const same=tabs.find(t=>t.url===url.href);
 if(same){
   try{const current=await same.focus();current?.postMessage?.({type:"FMD_REFRESH_BOOKING",booking:event.notification.data?.id});return current}catch{}
 }
 return self.clients.openWindow(url.href);
 })());
});
