/* Offline support. The version changes with every build, so a new copy is
   fetched in the background and used the next time the app opens. */
const CACHE = 'verses-5.0.1-79a3102443';
const FILES = ['./VerseMemorizer.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const page = request.mode === 'navigate' ? './VerseMemorizer.html' : request;
  e.respondWith(caches.match(page, { ignoreSearch: true }).then(hit => hit || fetch(request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(open => (open[0] ? open[0].focus() : self.clients.openWindow('./VerseMemorizer.html?go=practice'))));
});
