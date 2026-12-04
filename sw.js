/* Floss List offline support and updates.
   Each release has its own cache, filled when the new version installs. The phone keeps using the version it has until
   the app's "Update" button tells the new one to take over, so an update never changes things mid-use.
   Release checklist: bump VERSION here AND APP_VERSION in index.html (same number), add a CHANGES entry, push. */
const VERSION = "1.6.0";
const CACHE = "floss-list-" + VERSION;
const CORE = ["./", "index.html", "store.js", "dmc.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "vendor/pdf.min.js", "vendor/pdf.worker.min.js"];

self.addEventListener("install", e => {
  // GitHub Pages' CDN can serve the previous release's files for ~10 minutes after a push, so every file is
  // fetched with ?v=VERSION (a fresh CDN key) and cache: "reload" (skips the phone's HTTP cache). If the page
  // still isn't this release, the install fails and the phone simply tries again at the next update check.
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const got = await Promise.all(CORE.map(async u => {
      const res = await fetch(new Request(u + (u.includes("?") ? "&" : "?") + "v=" + VERSION, { cache: "reload" }));
      if (!res.ok) throw new Error(u + " " + res.status);
      return [u, res];
    }));
    const page = got.find(([u]) => u === "index.html")[1];
    if (!(await page.clone().text()).includes(`APP_VERSION = "${VERSION}"`)) throw new Error("index.html is not " + VERSION + " yet");
    await Promise.all(got.map(([u, res]) => c.put(u, res)));
    // phones still on 1.0 have no Update button, so take over from that version straight away
    if ((await caches.keys()).some(k => /^floss-list-v\d+$/.test(k))) await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith("floss-list")) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", e => {
  if (e.data === "skipWaiting") self.skipWaiting();
  else if (e.data === "version") e.source?.postMessage({ version: VERSION });
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (url.origin !== location.origin && !fonts) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const appPage = req.mode === "navigate" && url.origin === location.origin && new URL("./", self.registration.scope).pathname === url.pathname.replace(/index\.html$/, "");
    const key = appPage ? "index.html" : req;
    const hit = await c.match(key, { ignoreSearch: appPage });
    if (hit) return hit;
    const res = await fetch(req);
    if (fonts && (res.ok || res.type === "opaque")) c.put(req, res.clone());
    return res;
  })());
});
