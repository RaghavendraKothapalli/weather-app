/* Keeps the app itself available offline. Newest files win when there is a connection. */
const CACHE = "clothesline-1", SHELL = ["./", "index.html", "style.css", "logic.js", "scene.js", "app.js", "icon.svg", "icon-192.png", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("clothesline-") && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== "GET" || (u.origin !== location.origin && !font)) return;
  const key = u.origin === location.origin && e.request.mode === "navigate" ? "./" : e.request;
  const net = () => fetch(e.request).then(r => { if (r.ok || r.type === "opaque") { const c = r.clone(); caches.open(CACHE).then(k => k.put(key, c)); } return r; });
  e.respondWith(font ? caches.match(key).then(r => r || net()) : net().catch(() => caches.match(key).then(r => r || Response.error())));
});
