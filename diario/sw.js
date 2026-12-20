/* 📲 Mi Diario guardada en el dispositivo: la página se abre al momento desde la copia y, a la vez,
   se pide la versión nueva a GitHub Pages. Los datos (Supabase) y las fotos nunca pasan por aquí. */
var CACHE = 'mi-diario-v12';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('mi-diario-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === 'https://unpkg.com' && /@\d+\.\d+\.\d+/.test(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(req).then(function (r) { return r || fetch(req).then(function (n) { if (n.ok) c.put(req, n.clone()); return n; }); }); }));
    return;
  }
  var base = new URL('./', self.registration.scope);
  if (url.origin !== base.origin || url.pathname.indexOf(base.pathname) !== 0) return;
  if (url.pathname.slice(-6) === '/sw.js' || url.searchParams.has('code')) return;
  var clave = req.mode === 'navigate' ? url.origin + url.pathname : req.url;
  e.respondWith(caches.open(CACHE).then(function (c) {
    var red = fetch(req, { cache: 'no-cache' }).then(function (n) { if (n && n.ok && n.type === 'basic') c.put(clave, n.clone()); return n; });
    return c.match(clave).then(function (g) { if (g) { e.waitUntil(red.catch(function () {})); return g; } return red; });
  }));
});
