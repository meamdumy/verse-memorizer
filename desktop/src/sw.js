/* Verse Memorizer service worker — offline caching for the single-file app.
 * App shell (the HTML document) is cached NETWORK-FIRST so a new version is
 * picked up on the next open while the cached copy serves offline.
 * Everything else (data/icons/manifest blobs) is cached STALE-WHILE-REVALIDATE
 * so large assets are not re-downloaded on every launch.
 * This file is optional: the app also works from a plain file:// open with no
 * service worker at all, and registers a blob-URL copy when this file is absent.
 */
'use strict';
var CACHE = 'vm-shell-v2';
var ASSET_CACHE = 'vm-assets-v2';

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== ASSET_CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;

  var isDoc = req.mode === 'navigate' ||
    /\.html$/.test(url.pathname) ||
    url.pathname === '/' || url.pathname.endsWith('/');

  if (isDoc) {
    // network-first for the app shell
    e.respondWith(
      fetch(req).then(function (res) {
        var cp = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, cp); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('index.html') || caches.match('./');
        });
      })
    );
  } else {
    // stale-while-revalidate for assets (large data/icons/manifest)
    e.respondWith(
      caches.open(ASSET_CACHE).then(function (c) {
        return c.match(req).then(function (hit) {
          var net = fetch(req).then(function (res) {
            c.put(req, res.clone());
            return res;
          }).catch(function () { return hit; });
          return hit || net;
        });
      })
    );
  }
});
