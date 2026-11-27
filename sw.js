// Einfacher Offline-Cache: App-Dateien einmal speichern, danach auch ohne Netz nutzbar.
const CACHE = "faktum-v4";
const FILES = ["./", "index.html", "style.css", "app.js", "cats.js", "facts.json", "manifest.json", "icon.svg", "icon-192.png"];

// Push-Benachrichtigung vom faktum-push-Worker anzeigen
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data?.text() }; }
  e.waitUntil(
    self.registration.showNotification(data.title || "faktum", {
      body: data.body || "Neue Fakten sind da.",
      icon: "icon-192.png",
      badge: "icon-192.png",
      tag: "faktum-neu", // ersetzt eine ältere, noch ungelesene Nachricht
      data: { url: data.url || "./" },
    })
  );
});

// Tipp auf die Nachricht: offene App nach vorn holen oder neu öffnen
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      return open ? open.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url);
    })
  );
});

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
