/* Mi Diario se mudó a https://jdceeport.github.io/mi-diario/ : este service worker viejo se borra solo
   y quita su copia guardada, para que la dirección antigua lleve siempre a la nueva. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('mi-diario-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.registration.unregister(); }).then(function () { return self.clients.matchAll(); })
    .then(function (cs) { cs.forEach(function (c) { if (c.navigate) c.navigate(c.url); }); }));
});
