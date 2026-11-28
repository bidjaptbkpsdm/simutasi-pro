// Service worker SIMUTASI-PRO. Naikkan VERSI setiap kali file statis berubah.
const VERSI = 'simutasi-v2.0.0';
const STATIK = ['./', './index.html', './css/style.css', './js/config.js', './js/app.js', './manifest.json', './icon-192.png', './icon-512.png'];
const CDN = /(^|\.)(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => Promise.all(STATIK.map(u => c.add(u).catch(() => { })))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSI).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  // Panggilan API Google Apps Script: JANGAN pernah di-cache
  if (/(^|\.)(script\.google\.com|script\.googleusercontent\.com)$/.test(u.hostname)) return;
  // Pustaka CDN & font: cache-first, isi saat pertama kali dipakai (jalan offline)
  if (CDN.test(u.hostname)) {
    e.respondWith(caches.match(r).then(h => h || fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(VERSI).then(c => c.put(r, cp)); } return res; })));
    return;
  }
  if (u.origin !== location.origin) return;
  // File sendiri: stale-while-revalidate (cepat, tetap segar di kunjungan berikutnya)
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(h => {
    const net = fetch(r).then(res => { if (res && res.ok) { const cp = res.clone(); caches.open(VERSI).then(c => c.put(r, cp)); } return res; }).catch(() => h || (r.mode === 'navigate' ? caches.match('./index.html') : undefined));
    return h || net;
  }));
});
