// Luminar DSA — cache para abrir o app sem internet
const CACHE = "luminar-v28";
const TILES = "luminar-tiles-v1";
const BIBLIA = "luminar-biblia-v1";   // a Bíblia fica guardada entre as versões do app
const SHELL = ["./", "index.html", "app.js", "config.js", "logo.jpg", "icon-180.png", "icon-192.png", "icon-512.png", "manifest.webmanifest", "vendor/qrcode.js", "vendor/jsqr.js", "vendor/leaflet/leaflet.js", "vendor/leaflet-rotate/leaflet-rotate.js", "vendor/leaflet/leaflet.css"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== TILES && k !== BIBLIA && k !== "luminar-auth").map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin === location.origin && url.pathname.includes("/biblia/")) {
    // texto da Bíblia: guardado no celular (funciona sem internet); o nome do arquivo muda se o texto mudar
    e.respondWith(caches.open(BIBLIA).then(c => c.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(n => { if (n.ok) c.put(req, n.clone()); return n; }))));
  } else if (url.origin === location.origin) {
    // rede primeiro (sempre a versão mais nova), cópia salva se estiver sem internet
    e.respondWith(fetch(req, { cache: "no-cache" }).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html"))));
  } else if (/(^|\.)tile\.openstreetmap\.org$|^server\.arcgisonline\.com$/.test(url.hostname)) {
    // pedaços do mapa já vistos ficam guardados para abrir sem internet no parque
    e.respondWith(caches.open(TILES).then(c => c.match(req).then(r => r || fetch(req).then(n => { if (n.ok || n.type === "opaque") c.put(req, n.clone()); return n; }))));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => { const c = n.clone(); caches.open(CACHE).then(x => x.put(req, c)); return n; })));
  }
  // chamadas ao Apps Script passam direto
});

// Notificações dos avisos da direção. O aviso chega sem conteúdo; o app busca o último aviso com a sessão salva.
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let titulo = "Luminar DSA", corpo = "Novo aviso da direção. Toque para abrir.";
    try {
      const c = await caches.open("luminar-auth"), u = k => new URL(k, self.registration.scope).href;
      const tk = await (await c.match(u("tk-luminar"))).text(), api = await (await c.match(u("api-luminar"))).text();
      // todos recebem juntos: cada celular espera um pouco (0 a 4 s) para não chegar tudo no mesmo segundo
      await new Promise(r => setTimeout(r, Math.random() * 4000));
      let j = {};
      for (let t = 0; t < 3; t++) {
        try { j = await (await fetch(api + "?" + new URLSearchParams({ action: "avisoPush", tk }))).json(); if (j.ok) break; } catch (err) {}
        await new Promise(r => setTimeout(r, 1500 + Math.random() * 1500));
      }
      if (j.ok && j.aviso) { titulo = j.aviso.titulo || titulo; corpo = j.aviso.mensagem || corpo; }
    } catch (err) {}
    const sos = /SOS/.test(titulo);
    await self.registration.showNotification(titulo, { body: corpo, icon: "icon-192.png", badge: "icon-192.png", tag: sos ? "sos-luminar-" + Date.now() : "aviso-luminar", renotify: true, requireInteraction: sos, vibrate: sos ? [400, 150, 400, 150, 400] : undefined, data: { url: "./#avisos" } });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL("./#avisos", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ("focus" in c) { if ("navigate" in c) c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
