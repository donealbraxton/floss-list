/* Floss List offline support: keeps the app's own files on the phone so it opens without internet.
   Pages load from the saved copy right away; a fresh copy is fetched in the background and used next time.
   Bump VERSION when publishing so phones pick up the change promptly. */
const VERSION = "floss-list-v3";
const CORE = ["./", "index.html", "store.js", "dmc.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const LAZY = ["vendor/pdf.min.js", "vendor/pdf.worker.min.js"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(CORE);
    await Promise.all(LAZY.map(u => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== location.origin && !fonts) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const appPage = req.mode === "navigate" && url.origin === location.origin && new URL("./", self.registration.scope).pathname === url.pathname.replace(/index\.html$/, "");
    const key = appPage ? "index.html" : req;
    const hit = await c.match(key, { ignoreSearch: appPage });
    const fresh = fetch(req).then(res => { if (res.ok || res.type === "opaque") c.put(key, res.clone()); return res; });
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh;
  })());
});
