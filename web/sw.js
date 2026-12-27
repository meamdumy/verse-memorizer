/* Verse Memorizer service worker.
   - App shell (index.html): network-first, cached copy serves offline.
   - Large data/icons: stale-while-revalidate (the ~8 MB data pack is not re-downloaded every launch).
   - Notification clicks focus or open the app. */
'use strict';

var VERSION = 'vm-app-v2';
var SHELL = ['./', './index.html'];
var ASSETS = [
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
];
var DATA = ['./bible-data.js'];
var SHELL_URLS = SHELL.concat(ASSETS);
var DATA_URLS = DATA.concat(ASSETS.filter(function (u) { return /icons\//.test(u); }));

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION).then(function (cache) {
      return Promise.all(SHELL_URLS.concat(DATA_URLS).map(function (u) {
        return cache.add(u).catch(function () { /* best-effort per asset */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === VERSION ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isSameOrigin(url) {
  try { return url.origin === self.location.origin; } catch (e) { return false; }
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (!isSameOrigin(url)) return;

  var path = url.pathname.replace(/\/[^/]*$/, '/');
  var isShell = url.pathname === self.location.pathname || url.pathname === '/' || url.pathname.endsWith('/');
  var isData = /bible-data\.js$/.test(url.pathname) || /icons\//.test(url.pathname) || url.pathname.endsWith('.png');

  if (isShell) {
    // network-first: a new version is picked up on next open; the cached copy serves offline.
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (cache) { cache.put(req, copy); }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  if (isData) {
    // stale-while-revalidate.
    e.respondWith(
      caches.open(VERSION).then(function (cache) {
        return cache.match(req).then(function (hit) {
          var revalidate = fetch(req).then(function (res) {
            if (res) cache.put(req, res.clone());
            return res;
          }).catch(function () { return hit; });
          return hit || revalidate;
        });
      })
    );
    return;
  }
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) return list[i].focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});