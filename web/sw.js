/* Verse Memorizer service worker — offline cache for the app shell.
   index.html: network-first, so a new version is picked up on the next open
   (the cached copy serves offline).
   bible-data.js and icons: stale-while-revalidate — the 8 MB data file should
   not be re-downloaded on every launch; a background refresh converges. */
"use strict";
const CACHE = "vm-cache-v4";
const NETWORK_FIRST = ["index.html"];
const SHELF = [
  "index.html",
  "bible-data.js",
  "manifest.webmanifest",
  "icons/icon-64.png",
  "icons/icon-128.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-192.png",
  "icons/icon-maskable-512.png"
];

function put(request, resp) {
  if (!resp) return resp;
  const copy = resp.clone();
  caches.open(CACHE).then((c) => c.put(request, copy));
  return resp;
}

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELF)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const name = e.request.url.split("?")[0].split("/").pop();

  if (NETWORK_FIRST.includes(name)) {
    e.respondWith(
      fetch(e.request)
        .then((resp) => put(e.request, resp))
        .catch(() =>
          caches.match(e.request).then((hit) =>
            hit || (e.request.mode === "navigate" ? caches.match("index.html") : undefined)
          )
        )
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((hit) => {
      if (hit) {
        // stale-while-revalidate: serve cache, refresh in background
        fetch(e.request).then((resp) => put(e.request, resp)).catch(() => {});
        return hit;
      }
      return fetch(e.request).then((resp) => put(e.request, resp));
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(".");
    })
  );
});