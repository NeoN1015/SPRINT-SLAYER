// Lets the app install and open without internet. Your data always comes from the server.
const CACHE = "sprint-slayer-6";
const FILES = [
  "./",
  "index.html",
  "config.js",
  "supabase.js",
  "online.js",
  "manifest.webmanifest",
  "fonts/fonts.css",
  "icon-192.png",
  "icon-512.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((k) =>
        Promise.all(
          k.filter((n) => n.startsWith("sprint-slayer") && n !== CACHE).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok && !u.search) {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return r;
      })
      .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()),
  );
});
