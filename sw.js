// Luminar DSA — cache para abrir o app sem internet
const CACHE = "luminar-v11";
const TILES = "luminar-tiles-v1";
const SHELL = ["./", "index.html", "config.js", "logo.jpg", "icon-180.png", "icon-192.png", "icon-512.png", "manifest.webmanifest", "vendor/qrcode.js", "vendor/jsqr.js", "vendor/leaflet/leaflet.js", "vendor/leaflet/leaflet.css"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin === location.origin) {
    // rede primeiro (sempre a versão mais nova), cópia salva se estiver sem internet
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
  } else if (/(^|\.)tile\.openstreetmap\.org$|^server\.arcgisonline\.com$/.test(url.hostname)) {
    // pedaços do mapa já vistos ficam guardados para abrir sem internet no parque
    e.respondWith(caches.open(TILES).then(c => c.match(req).then(r => r || fetch(req).then(n => { if (n.ok || n.type === "opaque") c.put(req, n.clone()); return n; }))));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => { const c = n.clone(); caches.open(CACHE).then(x => x.put(req, c)); return n; })));
  }
  // chamadas ao Apps Script passam direto
});
