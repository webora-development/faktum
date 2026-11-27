// Einfacher Offline-Cache: App-Dateien einmal speichern, danach auch ohne Netz nutzbar.
const CACHE = "faktum-v2";
const FILES = ["./", "index.html", "style.css", "app.js", "cats.js", "facts.json", "manifest.json", "icon.svg"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
);
// Netz zuerst (damit Änderungen sofort sichtbar sind), Cache als Fallback
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request))
  );
});
