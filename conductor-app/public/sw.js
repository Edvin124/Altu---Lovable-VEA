// Conductor service worker. Gör appen installerbar och snabb att starta.
// Regel: bara byggfilerna under /assets/ sparas. De har ett hash i namnet och ändras aldrig,
// så en ny publicering ger nya namn och kan aldrig fastna i en gammal version.
// Sidor, servern, Supabase och ljud går alltid direkt mot nätet.
const CACHE = "conductor-assets-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/assets/")) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }),
  );
});
