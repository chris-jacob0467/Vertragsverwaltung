const CACHE = "vertragsordner-v22";
// Bibliotheken liegen unter versionierten Pfaden; der Cache-Name wechselt mit jedem Bibliotheks-Update,
// alte Caches (auch ältere Bibliotheksversionen) werden beim Aktivieren gelöscht.
const VENDOR_CACHE = "vertragsordner-vendor-2";
const ASSETS = ["./", "./index.html", "./manifest.webmanifest", "./manifest-2.webmanifest", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png",
  "./vendor/firebase/firebase-app-compat.js", "./vendor/firebase/firebase-auth-compat.js", "./vendor/firebase/firebase-firestore-compat.js"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VENDOR_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // App-Seite: zuerst aus dem Netz (damit Updates ankommen), sonst aus dem Speicher
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("./index.html", copy)); return res; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  // Große Programmteile (Texterkennung, PDF, Schriften): einmal laden, dann aus dem Speicher
  if (url.pathname.includes("/vendor/") && !url.pathname.includes("/vendor/firebase/")) {
    e.respondWith(caches.open(VENDOR_CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  // Eigene Dateien: aus dem Speicher, im Hintergrund aktualisieren
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
