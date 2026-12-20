/* 📲 Mi Diario guardada en el dispositivo: la página se abre al momento desde la copia y, a la vez,
   se pide la versión nueva a GitHub Pages. Los datos (Supabase) y las fotos nunca pasan por aquí. */
var CACHE = 'mi-diario-v13';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('mi-diario-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* 📲 «Compartir › Mi Diario» desde la galería del móvil (app instalada): se guardan los archivos un momento
   en la caché 'diario-compartido' y se abre la app, que crea una entrada nueva con ellos */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method === 'POST' && /\/compartir\/?$/.test(new URL(req.url).pathname)) {
    e.respondWith(req.formData().then(function (fd) {
      return caches.delete('diario-compartido').then(function () { return caches.open('diario-compartido'); }).then(function (c) {
        var fs = fd.getAll('archivos').filter(function (f) { return f && f.size; }), base = new URL('./__compartido/', self.registration.scope).href;
        var info = { titulo: String(fd.get('title') || ''), texto: [fd.get('text'), fd.get('url')].filter(Boolean).join('\n'), archivos: fs.map(function (f, i) { return { n: i, nombre: f.name || ('archivo-' + i), tipo: f.type || '', fecha: f.lastModified || 0 }; }), cuando: Date.now() };
        return Promise.all(fs.map(function (f, i) { return c.put(base + i, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } })); }))
          .then(function () { return c.put(base + 'info', new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } })); });
      });
    }).then(function () { return Response.redirect(new URL('./?compartido=1', self.registration.scope).href, 303); },
      function () { return Response.redirect(new URL('./', self.registration.scope).href, 303); }));
    return;
  }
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
