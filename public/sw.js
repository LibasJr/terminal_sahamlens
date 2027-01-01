// No persistent cache, no background sync and no interception of API calls.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || event.request.mode !== "navigate" ||
      new URL(event.request.url).pathname !== "/") return;
  event.respondWith(fetch(event.request, {cache:"no-store"}).catch(() =>
    new Response('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SahamLens offline</title><h1>SahamLens offline</h1><p>Harga dan transaksi tidak tersedia.</p><a href="/">Coba lagi</a></html>',
      {status:503, headers:{"Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store", "Content-Security-Policy":"default-src \'none\'; frame-ancestors \'none\'"}})));
});
