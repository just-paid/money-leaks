// Keeps a full copy of the app on the phone so it opens without internet.
// VERSION is a fingerprint of the files below: run "npm run stamp" after changing any of them.
const VERSION = '3682ecda1c1a';
const FILES = [
  './', 'css/style.css', 'manifest.webmanifest',
  'js/app.js', 'js/forms.js', 'js/format.js', 'js/money.js', 'js/native.js', 'js/sheets.js', 'js/state.js', 'js/store.js', 'js/ui.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => e.waitUntil(
  caches.open('money-leaks-' + VERSION)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('money-leaks-') && k !== 'money-leaks-' + VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open('money-leaks-' + VERSION)
    .then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }))
    .then(hit => hit ?? fetch(e.request)));
});
