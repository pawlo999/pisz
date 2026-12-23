/* Offline for the published copy. Network-first so a new build lands as soon
   as there is a connection, cache fallback so the home-screen icon still
   opens in the car or at her grandmother's. Same shape as Litery's.       */
const CACHE  = 'pisz-v16';
const ASSETS = ['./', './index.html', './app.js', './engine.js', './report.js', './sounds.js', './record.html',
                './manifest.json', './icon-512.png', './apple-touch-icon.png'];

let fromCopy = 0;                 /* when the page last opened from this device's copy */

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('pisz-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  /* the sync service is never cached: stale progress is worse than none */
  if (new URL(e.request.url).origin !== self.location.origin) return;
  /* The network first, but never a blank screen: a host error (a 503 page) or
     4 s without an answer gives her this device's copy, and only a good
     answer is ever kept as that copy. The page decides for its scripts too:
     one build's page with another build's app.js does not start           */
  const page = e.request.mode === 'navigate';
  if (!page && Date.now() - fromCopy < 30000) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(k => k || fetch(e.request)));
    return;
  }
  if (page) fromCopy = 0;
  const kept = () => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined));
  let copied = false;
  const own = k => { if (k && page) { copied = true; fromCopy = Date.now(); } return k; };
  const net = fetch(e.request).then(res => {
    if (res.ok && !copied) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); }
    return res;
  });
  const slow = new Promise(r => { if (page) setTimeout(r, 4000); });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(
    Promise.race([net, slow]).then(res => res && res.ok ? res : caches.match(e.request, { ignoreSearch: true }).then(k => own(k) || net), () => kept().then(k => own(k) || Response.error()))
  );
});
