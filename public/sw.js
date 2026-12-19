// Site-wide service worker: lets the app be installed, shows push notifications, and shows a friendly page offline.
// It never stores data from the signed-in app, so nothing personal is kept on a shared device. The one exception is the
// live scorer: its page shell and the site's public scripts are kept so a scorer with no signal can reopen the screen.
// (Match details are never stored here; the screen keeps those for the tab only.)
const OFFLINE_URL = "/offline.html";
const CACHE = "hockey-offline-v1";
const SCORER_CACHE = "hockey-scorer-v1";
const isScorerPage = (url) => /^\/admin\/scorer(\/|$)/.test(url.pathname);
const isStaticAsset = (url) => url.pathname.startsWith("/_next/static/");

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add(OFFLINE_URL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SCORER_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  // Scripts and styles are the same for everyone: keep them so the scorer screen can start with no signal.
  if (req.method === "GET" && sameOrigin && isStaticAsset(url)) {
    event.respondWith(caches.open(SCORER_CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  if (req.mode !== "navigate") return;
  // The scorer page: use the network, remember the screen, and fall back to it when there is no signal.
  if (sameOrigin && isScorerPage(url)) {
    event.respondWith(fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(SCORER_CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.open(SCORER_CACHE).then((c) => c.match(req)).then((hit) => hit || caches.match(OFFLINE_URL))));
    return;
  }
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* plain text */ }
  const title = data.title || "Hockey";
  event.waitUntil(self.registration.showNotification(title, { body: data.body || "", tag: data.tag, icon: "/icons/app-192.png", badge: "/icons/app-192.png", data: { url: data.url || "/admin/notifications" } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
