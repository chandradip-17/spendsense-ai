/**
 * Lets the app open and work without a connection after the first visit.
 * Holds only public files: pages, code, fonts and OCR data. Pages contain no
 * user data (that lives in local storage), and /api is never cached.
 */
const CACHE = "spendsense-v1";
const MAX_ENTRIES = 400;
const PAGES = ["/", "/dashboard", "/transactions", "/insights", "/scanner", "/budgets", "/subscriptions", "/simulator", "/reports", "/settings"];
// These files never change under the same URL within a release.
const isAsset = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/tesseract/");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("spendsense-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);

async function addAsset(cache, url) {
  if (await cache.match(url)) return;
  const res = await fetch(url);
  if (res.ok) await cache.put(url, res);
}

/** Saves every page with the files it needs, plus files the open page already loaded. */
async function warm(urls) {
  const cache = await caches.open(CACHE);
  const assets = new Set(urls.filter((u) => new URL(u).origin === self.location.origin && isAsset(new URL(u))));
  for (const page of PAGES) {
    const res = await fetch(page);
    if (!res.ok) continue;
    const html = await res.clone().text();
    await cache.put(page, res);
    for (const [path] of html.matchAll(/\/_next\/static\/[\w\-./~%]+\.(?:js|css|woff2)/g)) assets.add(new URL(path, self.location.origin).href);
  }
  await Promise.allSettled([...assets].map((url) => addAsset(cache, url)));
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old);
}

self.addEventListener("message", (event) => {
  if (event.data?.type !== "warm") return;
  event.waitUntil(warm(event.data.urls).then(() => event.ports[0]?.postMessage("ready"), () => {}));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (isAsset(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(request.url);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok && res.status === 200) event.waitUntil(cache.put(request.url, res.clone()));
        return res;
      })(),
    );
  } else if (request.mode === "navigate" && PAGES.includes(url.pathname)) {
    // Always prefer the newest page. The saved copy is only for when there is no connection.
    event.respondWith(fetch(request).catch(async () => (await caches.match(url.pathname, { cacheName: CACHE })) ?? Response.error()));
  }
});
