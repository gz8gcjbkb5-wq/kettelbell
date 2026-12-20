// Service worker : tout est mis en cache pour fonctionner hors ligne.
// Change VERSION à chaque mise à jour du code ou du programme.
const VERSION = 'kb-v1.1.0';
const FICHIERS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/programme.js',
  './js/progression.js',
  './js/moteur.js',
  './js/signaux.js',
  './js/ui.js',
  './js/blocs.js',
  './fonts/big-shoulders.woff2',
  './js/vues/aujourdhui.js',
  './js/vues/seance.js',
  './js/vues/timer.js',
  './js/vues/carnet.js',
  './js/vues/reglages.js',
  './data/programme.json',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((rep) => rep || fetch(e.request).then((r) => {
      if (r.ok) { const copie = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copie)); }
      return r;
    }).catch(() => (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined))),
  );
});
