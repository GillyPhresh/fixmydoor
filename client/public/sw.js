const CACHE_NAME = "fixmydoor-v14";
const URLS_TO_CACHE = [
  "/",
  "/door-repair",
  "/entry-door-installation",
  "/furniture-repair",
  "/door-hardware",
  "/privacy-policy",
  "/terms-and-conditions",
  "/app-shell.js",
  "/manifest.json",
  "/admin-manifest.json",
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
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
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

  const isPrivate = /^\/(?:track\/|admin(?:\/|$))/.test(requestUrl.pathname);
  if (isPrivate) return;
  const isNavigation = event.request.mode === "navigate";
  const isStaticAsset = /\.(?:js|css|png|jpe?g|webp|gif|svg|ico|woff2?|json|xml|mp4|webm|ogg)$/i.test(requestUrl.pathname);

  if (isNavigation) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === "basic") {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
              if (requestUrl.pathname === "/") {
                cache.put("/", networkResponse.clone());
              }
            });
          }
          return networkResponse;
        })
        .catch(async () => (
          (await caches.match(event.request)) ||
          (await caches.match("/")) ||
          new Response("FixMyDoor Services is offline. Please reconnect and try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          })
        ))
    );
    return;
  }

  if (isStaticAsset) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        const networkFetch = fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === "basic") {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        });

        return cachedResponse || networkFetch;
      })
    );
  }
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
 let id;
 try{id=event.data.json().booking}catch{}
 const booking=requestUrl(id)!=="/admin";
 event.waitUntil(self.registration.showNotification("FixMyDoor Services",{
  body:booking?"New service request. Tap to review the booking.":"Booking alerts are enabled.",
  icon:"/icons/fixmydoor-app-192.png",tag:booking?"request-"+id:"test",data:{id}
 }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 const url=new URL(requestUrl(event.notification.data?.id),self.location.origin);
 event.waitUntil((async()=>{
 const tabs=await self.clients.matchAll({type:"window",includeUncontrolled:true});
 const same=tabs.find(t=>t.url===url.href);
 if(same)return same.focus();
 return self.clients.openWindow(url.href);
 })());
});
