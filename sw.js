/* 📲 Mis Tareas guardada en el dispositivo (service worker)
   - La página (index.html, habitos.html, iconos…) se sirve al momento desde la copia guardada y, a la vez,
     se pide la versión nueva a GitHub Pages. Si ha cambiado, se guarda y la app avisa: «Hay una versión nueva».
   - Las librerías (supabase.js y vis-network.min.js, en este mismo repo; Leaflet en unpkg) se guardan una vez y ya no se piden.
   - capturar.html (Compartir y extensión de Chrome) se guarda desde el principio, para que abra aunque no haya conexión;
     lo que le llega en la dirección (?titulo=…) no se guarda ni se manda a GitHub Pages.
   - Los datos (Supabase) nunca pasan por aquí: siempre van directos. */
var CACHE = 'mis-tareas-v1';

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(['capturar.html', 'supabase.js'].map(function (f) { return c.add(new Request(f, { cache: 'no-cache' })).catch(function () {}); }));   // sin conexión no falla: se guardará al abrirla
  }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('mis-tareas-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function avisaNueva() {
  self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ tipo: 'nueva' }); }); });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // librerías con versión fija: se guardan una vez (las del repo no cambian sin cambiar su huella en build.js)
  var fija = (url.origin === 'https://unpkg.com' && /@\d+\.\d+\.\d+/.test(url.pathname)) ||
    (url.origin === self.location.origin && /\/(supabase\.js|vis-network\.min\.js)$/.test(url.pathname));
  if (fija) {
    e.respondWith(caches.open(CACHE).then(function (c) {
      return c.match(req).then(function (r) {
        return r || fetch(req).then(function (n) { if (n.ok) c.put(req, n.clone()); return n; });
      });
    }));
    return;
  }

  var base = new URL('./', self.registration.scope);
  if (url.origin !== base.origin || url.pathname.indexOf(base.pathname) !== 0) return;
  if (url.pathname.slice(-7) === '/sw.js') return;
  if (url.searchParams.has('code') || url.searchParams.has('adj') || url.searchParams.has('v')) return;   // vuelta de Google, adjuntos y pruebas: siempre de la red

  var pagina = req.mode === 'navigate', captura = pagina && /\/capturar\.html$/.test(url.pathname);
  // la página se guarda sin «?t=…»; habitos.html, con su versión (?ver=…): si cambia, no se enseña la guardada
  var ver = url.searchParams.get('ver');
  var clave = pagina ? url.origin + url.pathname + (ver ? '?ver=' + ver : '') : req.url;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(clave).then(function (guardada) {
      var red = fetch(captura ? clave : req, { cache: 'no-cache' }).then(function (n) {
        if (n && n.ok && n.type === 'basic') {
          var et1 = guardada && (guardada.headers.get('etag') || guardada.headers.get('last-modified'));
          var et2 = n.headers.get('etag') || n.headers.get('last-modified');
          c.put(clave, n.clone());
          if (pagina && ver) c.keys().then(function (ks) {   // fuera las versiones anteriores
            ks.forEach(function (k) { var u = new URL(k.url); if (u.origin === url.origin && u.pathname === url.pathname && k.url !== clave) c.delete(k); });
          });
          if (guardada && pagina && !captura && et1 && et2 && et1 !== et2) avisaNueva();
        }
        return n;
      });
      if (guardada) { e.waitUntil(red.catch(function () {})); return guardada; }
      return red;
    });
  }));
});
