/* 📔 MI DIARIO — web de Juan Diego (Supabase «mis-tareas» + fotos originales en Google Drive por el Ayudante)
   - Entrar con Google; solo entra él (lo decide la base de datos con mt_soy_yo()).
   - Tablas: diario_diarios, diario_entradas, diario_fotos, diario_config. Miniaturas en Storage, bucket privado «diario».
   - Las fotos grandes van a Drive › Mi Diario › Fotos › AAAA a través del Ayudante (Diario.gs). Mientras no se han
     subido, esperan guardadas en este aparato (IndexedDB) y se reintentan solas. */
'use strict';
var SB_URL = 'https://dpfmkwdoyoqyiiuvbubk.supabase.co';
var SB_KEY = 'sb_publishable_PXryF7wUWI9ppgXf6J8GCA_9AecWnkW';   // clave pública: los datos los protege Supabase (RLS)
var AYUDANTE_URL = 'https://script.google.com/macros/s/AKfycbw6D4mV8vEdDrk0fQ-eXNYZI6L3NQK7J9AOu1WuokNaFKn3iK-tBJIEaVlGOSfoo-nhqA/exec';
var BUCKET = 'diario';
var LEAFLET = 'leaflet.';   // Leaflet 1.9.4 copiado en el repo (mapa)
var SBC = supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'diario-auth' } });

var D = { diarios: [], entradas: [], porId: {}, fotos: {}, audios: {}, config: {}, vista: 'linea', diario: localStorage.getItem('diario-sel') || '', etq: '', calMes: null, calModo: 'mes', calDia: '', estedia: '', q: '' };
var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
var SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
var SEM_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
var ANIMOS = ['😞', '🙁', '😐', '🙂', '😄'];

/* ===================== utilidades ===================== */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function uuid() { return crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
function dos(n) { return ('0' + n).slice(-2); }
function claveDia(d) { d = new Date(d); return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
function horaDe(d) { d = new Date(d); return d.getHours() + ':' + dos(d.getMinutes()); }
function fechaLarga(d) { d = new Date(d); return SEM_L[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); }
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.classList.add('ver'); clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('ver'); }, ms || 2600); }
function plano(e) {
  if (e._plano == null || e._planoDe !== e.texto) {
    var d = document.createElement('div'); d.innerHTML = String(e.texto || '').replace(/<(br|\/p|\/div|\/li|\/h\d)>/gi, '$& ');
    e._plano = (d.textContent || '').replace(/\s+/g, ' ').trim(); e._planoDe = e.texto;
  }
  return e._plano;
}
function debounce(f, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { f.apply(s, a); }, ms); }; }
function cargaScript(src) { return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
function cargaCss(href) { if (document.querySelector('link[href="' + href + '"]')) return; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }

/* Limpia el HTML del texto: solo formato sencillo (nada de scripts ni estilos raros) */
var PERMITIDAS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, STRIKE: 1, H2: 1, H3: 1, P: 1, DIV: 1, BR: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, A: 1, SPAN: 1, HR: 1 };
function limpiaHtml(html) {
  var doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
  function nodo(n) {
    if (n.nodeType === 3) return document.createTextNode(n.nodeValue);
    if (n.nodeType !== 1) return null;
    var tag = n.tagName;
    if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|META|LINK|TITLE|HEAD|NOSCRIPT|TEMPLATE|SVG|IMG|VIDEO|AUDIO|FORM|INPUT|BUTTON|SELECT|TEXTAREA)$/.test(tag)) return null;
    if (tag === 'H1') tag = 'H2'; if (/^H[4-6]$/.test(tag)) tag = 'H3';
    var frag;
    if (PERMITIDAS[tag] && tag !== 'SPAN') {
      frag = document.createElement(tag);
      if (tag === 'A') { var h = n.getAttribute('href') || ''; if (/^https?:\/\//i.test(h)) { frag.setAttribute('href', h); frag.setAttribute('target', '_blank'); frag.setAttribute('rel', 'noopener'); } }
    } else frag = document.createDocumentFragment();
    for (var c = n.firstChild; c; c = c.nextSibling) { var x = nodo(c); if (x) frag.appendChild(x); }
    return frag;
  }
  var out = document.createElement('div'), raiz = doc.body.firstChild;
  for (var c = raiz.firstChild; c; c = c.nextSibling) { var x = nodo(c); if (x) out.appendChild(x); }
  return out.innerHTML.replace(/^(<br>|\s|&nbsp;|<(div|p)>(<br>|\s|&nbsp;)*<\/(div|p)>)+|(<br>|\s|&nbsp;|<(div|p)>(<br>|\s|&nbsp;)*<\/(div|p)>)+$/g, '');
}

/* ===================== entrar ===================== */
var ICONO_G = '<svg viewBox="0 0 48 48" width="20" height="20"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
function pantallaEntrar() {
  var e = $('entrada'); e.style.display = ''; $('app').style.display = 'none';
  e.innerHTML = '<div style="font-size:64px">📔</div><h1>Mi Diario</h1><p>Entra con tu cuenta de Google.</p><button class="google" id="bG">' + ICONO_G + 'Entrar con Google</button>';
  $('bG').onclick = function () { SBC.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }); };
}
function pantallaSinAcceso(email) {
  var e = $('entrada'); e.style.display = '';
  e.innerHTML = '<div style="font-size:54px">🔒</div><h1>Sin acceso</h1><p>La cuenta <b>' + esc(email) + '</b> no puede entrar en Mi Diario.</p><button class="sec" id="bS">Entrar con otra cuenta</button>';
  $('bS').onclick = function () { SBC.auth.signOut().then(function () { location.href = location.origin + location.pathname; }); };
}
document.addEventListener('DOMContentLoaded', function () {
  var abrirE = new URLSearchParams(location.search).get('e');
  // «📔 Pasar al diario» desde Mis Tareas: ?nueva=1&titulo=…&fecha=…&texto=… (se guarda por si hay que entrar con Google antes)
  try { var qn = new URLSearchParams(location.search); if (qn.get('nueva')) sessionStorage.setItem('diario-nueva', JSON.stringify(Object.fromEntries(qn.entries()))); } catch (x) {}
  SBC.auth.getSession().then(function (r) {
    var s = r.data && r.data.session;
    if (!s) { pantallaEntrar(); return; }
    SBC.rpc('mt_soy_yo').then(function (x) {
      if (!x || x.error || x.data !== true) { pantallaSinAcceso(s.user && s.user.email); return; }
      $('entrada').style.display = 'none';
      if (location.search) history.replaceState(null, '', location.pathname);
      cargar().then(function () {
        montar();
        pedirCandado(function () {
          $('app').style.display = '';
          ir(D.vista);
          if (abrirE && D.porId[abrirE]) leer(abrirE);
          desdeMisTareas();
          desdeCompartir();
          revisarBorrador();
          subirPendientes();
        });
      }).catch(function (e) { $('entrada').style.display = ''; $('entrada').innerHTML = '<h1>Ups</h1><p>No he podido leer el diario: ' + esc(e.message || e) + '</p><button class="sec" onclick="location.reload()">Reintentar</button>'; });
    });
  });
  SBC.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') pantallaEntrar(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
});

/* ===================== datos ===================== */
function todo_(tabla, sel, orden) {
  var filas = [], paso = 1000;
  function pag(desde) {
    var q = SBC.from(tabla).select(sel || '*').range(desde, desde + paso - 1);
    if (orden) q = q.order(orden, { ascending: false });
    return q.then(function (r) {
      if (r.error) throw new Error(tabla + ': ' + r.error.message);
      filas = filas.concat(r.data || []);
      return r.data && r.data.length === paso ? pag(desde + paso) : filas;
    });
  }
  return pag(0);
}
function cargar() {
  return Promise.all([todo_('diario_diarios'), todo_('diario_entradas', '*', 'fecha'), todo_('diario_fotos', 'id,entrada_id,drive_id,mini,nombre,mime,ancho,alto,orden'), todo_('diario_config'), todo_('diario_viajes')]).then(function (r) {
    D.viajes = (r[4] || []).sort(function (a, b) { return String(b.desde || '').localeCompare(String(a.desde || '')); });
    D.diarios = r[0].sort(function (a, b) { return (a.orden || 0) - (b.orden || 0); });
    D.todas = r[1];
    D.entradas = r[1].filter(function (e) { return !e.borrada; });
    D.porId = {}; r[1].forEach(function (e) { D.porId[e.id] = e; });
    D.fotos = {}; D.audios = {};   // 🎙 las notas de voz van en la misma tabla (mime audio/…) pero aparte de las fotos
    r[2].forEach(function (f) { var k = /^audio/.test(f.mime || '') ? 'audios' : 'fotos'; (D[k][f.entrada_id] = D[k][f.entrada_id] || []).push(f); });
    Object.keys(D.audios).forEach(function (k) { D.audios[k].sort(function (a, b) { return (a.orden || 0) - (b.orden || 0); }); });
    Object.keys(D.fotos).forEach(function (k) { D.fotos[k].sort(function (a, b) { return (a.orden || 0) - (b.orden || 0); }); });
    D.config = {}; r[3].forEach(function (c) { D.config[c.clave] = c.valor; });
    if (D.diario && !D.diarios.some(function (x) { return x.id === D.diario; })) D.diario = '';
    D.cargadoEn = Date.now();
  });
}
function ponConfig(clave, valor) {
  D.config[clave] = valor;
  return SBC.from('diario_config').upsert({ clave: clave, valor: valor }).then(function (r) { if (r.error) toast('⚠️ ' + r.error.message); });
}
function visibles() {
  return D.entradas.filter(function (e) { return !D.diario || e.diario_id === D.diario; })
    .sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
}
function diarioDe(id) { for (var i = 0; i < D.diarios.length; i++) if (D.diarios[i].id === id) return D.diarios[i]; return null; }
function todasEtiquetas() {
  var c = {};
  D.entradas.forEach(function (e) { (e.etiquetas || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
  return Object.keys(c).map(function (k) { return { t: k, n: c[k] }; }).sort(function (a, b) { return b.n - a.n || a.t.localeCompare(b.t); });
}

/* Miniaturas: enlaces firmados, pedidos en lotes y guardados un día */
var URLS = {}, MINI_LOCAL = {}, PIDIENDO = {};
function pideUrls(rutas) {
  rutas = rutas.filter(function (r) { return r && !URLS[r] && !PIDIENDO[r]; });
  if (!rutas.length) return Promise.resolve();
  rutas.forEach(function (r) { PIDIENDO[r] = 1; });
  var lotes = []; for (var i = 0; i < rutas.length; i += 200) lotes.push(rutas.slice(i, i + 200));
  return Promise.all(lotes.map(function (l) {
    return SBC.storage.from(BUCKET).createSignedUrls(l, 86400).then(function (r) {
      (r.data || []).forEach(function (x) { if (x.signedUrl) URLS[x.path] = x.signedUrl; });
      l.forEach(function (p) { delete PIDIENDO[p]; });
    });
  }));
}
function fondoDe(f) { if (MINI_LOCAL[f.id]) return MINI_LOCAL[f.id]; return URLS[f.mini] || ''; }
var IO_MINI = ('IntersectionObserver' in window) ? new IntersectionObserver(function (es) {
  var pend = [];
  es.forEach(function (e) { if (e.isIntersecting) { pend.push(e.target); IO_MINI.unobserve(e.target); } });
  if (!pend.length) return;
  var rutas = pend.map(function (el) { return el.dataset.mini; });
  pideUrls(rutas).then(function () { pend.forEach(pintaFondo); });
}, { rootMargin: '600px' }) : null;
function pintaFondo(el) { var u = MINI_LOCAL[el.dataset.fid] || URLS[el.dataset.mini]; if (u) el.style.backgroundImage = 'url("' + u + '")'; }
function miniHtml(f, cls, extra) { return '<div class="' + cls + (/^video/.test(f.mime || '') ? ' vid' : '') + '" data-mini="' + esc(f.mini || '') + '" data-fid="' + esc(f.id) + '"' + (extra || '') + '></div>'; }
function activaMinis(raiz) {
  raiz.querySelectorAll('[data-fid]').forEach(function (el) {
    if (MINI_LOCAL[el.dataset.fid] || URLS[el.dataset.mini]) pintaFondo(el);
    else if (IO_MINI) IO_MINI.observe(el); else pideUrls([el.dataset.mini]).then(function () { pintaFondo(el); });
  });
}

/* ===================== estructura y navegación ===================== */
var TITULOS = { linea: 'Línea de tiempo', calendario: 'Calendario', mapa: 'Mapa', fotos: 'Fotos', buscar: 'Buscar', etiquetas: 'Etiquetas', estedia: 'En este día', personas: 'Personas', viajes: 'Viajes', resumen: 'Resumen', ajustes: 'Ajustes' };
function montar() {
  document.querySelectorAll('[data-v]').forEach(function (a) {
    a.onclick = function () { if (a.dataset.v === 'mas') { $('menu').classList.toggle('abierto'); return; } $('menu').classList.remove('abierto'); D.etq = ''; ir(a.dataset.v); };
  });
  document.querySelectorAll('[data-acc=nueva]').forEach(function (b) { b.onclick = function () { $('menu').classList.remove('abierto'); nueva(); }; });
  $('bMenu').onclick = function () { $('menu').classList.toggle('abierto'); };
  document.addEventListener('click', function (ev) { var m = $('menu'); if (m.classList.contains('abierto') && !m.contains(ev.target) && ev.target.id !== 'bMenu' && !ev.target.closest('[data-v=mas]')) m.classList.remove('abierto'); });
  pintaSelDiario();
  document.addEventListener('keydown', function (ev) {
    var enCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
    if ($('visor').style.display !== 'none') {
      if (ev.key === 'Escape') cerrarVisor(); else if (ev.key === 'ArrowLeft') pasoVisor(-1); else if (ev.key === 'ArrowRight') pasoVisor(1); else if (VIS && VIS.z && (ev.key === '+' || ev.key === '=')) VIS.z.poner(VIS.z.s * 1.25, VIS.z.x, VIS.z.y); else if (VIS && VIS.z && ev.key === '-') VIS.z.poner(VIS.z.s * 0.8, VIS.z.x, VIS.z.y); else if (VIS && VIS.z && ev.key === '0') VIS.z.poner(1);
      return;
    }
    if (E && (ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); guardar(true); return; }
    if (ev.key === 'Escape' && $('capa').style.display !== 'none') { ev.preventDefault(); if (E) guardar(true); else cerrarCapa(); return; }
    if (!enCampo && $('capa').style.display === 'none' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (ev.key === 'n' || ev.key === 'N') { ev.preventDefault(); nueva(); }
      else if (ev.key === '/') { ev.preventDefault(); ir('buscar'); }
    }
  });
  var ocultoEn = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { ocultoEn = Date.now(); return; }
    var min = Number(D.config.bloqueo_min == null ? 5 : D.config.bloqueo_min);
    if (D.config.pin && ocultoEn && Date.now() - ocultoEn > min * 60000) { $('app').style.display = 'none'; pedirCandado(function () { $('app').style.display = ''; }); }
    if (ocultoEn && Date.now() - ocultoEn > 120000 && !E && $('capa').style.display === 'none') cargar().then(function () { pintaSelDiario(); ir(D.vista, true); });
    subirPendientes();
  });
  window.addEventListener('online', subirPendientes);
}
function pintaSelDiario() {
  var s = $('selDiario');
  s.innerHTML = (D.diarios.length > 1 ? '<option value="">📚 Todos</option>' : '') + D.diarios.map(function (d) { return '<option value="' + d.id + '">' + esc((d.icono || '📔') + ' ' + d.nombre) + '</option>'; }).join('');
  s.value = D.diario || (D.diarios.length > 1 ? '' : (D.diarios[0] && D.diarios[0].id) || '');
  s.style.display = D.diarios.length > 1 ? '' : 'none';
  s.onchange = function () { D.diario = s.value; localStorage.setItem('diario-sel', D.diario); ir(D.vista, true); };
}
function ir(v, mismo) {
  if (!TITULOS[v]) v = 'linea';
  D.vista = v;
  document.querySelectorAll('[data-v]').forEach(function (a) { a.classList.toggle('sel', a.dataset.v === v || (a.dataset.v === 'mas' && /^(mapa|fotos|etiquetas|estedia|personas|viajes|resumen|ajustes)$/.test(v))); });
  $('titV').textContent = TITULOS[v];
  $('barra').innerHTML = '';
  var vista = $('vista'); vista.innerHTML = '';
  if (!mismo) window.scrollTo(0, 0);
  ({ linea: vLinea, calendario: vCalendario, mapa: vMapa, fotos: vFotos, buscar: vBuscar, etiquetas: vEtiquetas, estedia: vEsteDia, personas: vPersonas, viajes: vViajes, resumen: vResumen, ajustes: vAjustes })[v]();
  pintaRacha();
}
function pintaRacha() {
  var dias = {}; D.entradas.forEach(function (e) { dias[claveDia(e.fecha)] = 1; });
  var d = new Date(), n = 0;
  if (!dias[claveDia(d)]) d.setDate(d.getDate() - 1);
  while (dias[claveDia(d)]) { n++; d.setDate(d.getDate() - 1); }
  $('racha').textContent = n > 1 ? '🔥 ' + n + ' días' : '';
  $('racha').title = n > 1 ? 'Llevas ' + n + ' días seguidos escribiendo' : '';
  var nf = 0; Object.keys(D.fotos).forEach(function (k) { if (D.porId[k] && !D.porId[k].borrada) nf += D.fotos[k].length; });
  $('menuPie').innerHTML = D.entradas.length.toLocaleString('es-ES') + ' entradas · ' + nf.toLocaleString('es-ES') + ' fotos<br>' + Object.keys(dias).length.toLocaleString('es-ES') + ' días escritos';
}

/* ===================== Línea de tiempo ===================== */
function tarjeta(e, marcas) {
  var d = new Date(e.fecha), fs = D.fotos[e.id] || [], f = fs[0];
  var t = e.titulo || '', p = plano(e);
  if (!t) { t = p.slice(0, 90); p = p.slice(90); }
  var meta = [];
  if (e.favorita) meta.push('⭐');
  if (e.animo) meta.push(ANIMOS[e.animo - 1]);
  if (e.lugar) meta.push('📍 ' + esc(e.lugar));
  if (e.tiempo && e.tiempo.max != null) meta.push(tiempoTxt(e.tiempo));
  if (D.audios && D.audios[e.id]) meta.push('🎙 ' + D.audios[e.id].length);
  (e.personas || []).forEach(function (x) { meta.push('👤 ' + esc(x)); });
  if (e.viaje_id) { var vj = viajeDe(e.viaje_id); if (vj) meta.push('🧳 ' + esc(vj.nombre)); }
  (e.etiquetas || []).forEach(function (x) { meta.push('<span class="chip">' + esc(x) + '</span>'); });
  if (D.diarios.length > 1 && !D.diario && D.diarios[0] && e.diario_id !== D.diarios[0].id) { var di = diarioDe(e.diario_id); if (di) meta.push(esc(di.icono || '📔') + ' ' + esc(di.nombre)); }
  var mk = marcas || esc;
  return '<div class="ent" data-id="' + e.id + '"><div class="dia"><div class="sem">' + SEM[d.getDay()] + '</div><div class="num">' + d.getDate() + '</div><div class="hora">' + horaDe(d) + '</div></div>' +
    '<div class="cuerpo"><div class="t">' + (t ? mk(t) : '<span style="opacity:.5">(sin título)</span>') + '</div>' + (p ? '<div class="p">' + mk(p.slice(0, 400)) + '</div>' : '') +
    (meta.length ? '<div class="meta">' + meta.join(' ') + '</div>' : '') + '</div>' +
    (f ? miniHtml(f, 'mini', '').replace('></div>', '>' + (fs.length > 1 ? '<span class="mas">+' + (fs.length - 1) + '</span>' : '') + '</div>') : '') + '</div>';
}
function listaEntradas(cont, lista, conMes, marcas) {
  var i = 0, mesAnt = '';
  function trozo() {
    var html = '', fin = Math.min(lista.length, i + 60);
    for (; i < fin; i++) {
      var e = lista[i], d = new Date(e.fecha), m = MESES[d.getMonth()] + ' de ' + d.getFullYear();
      if (conMes && m !== mesAnt) { html += '<div class="mes" data-mes="' + d.getFullYear() + '-' + dos(d.getMonth() + 1) + '">' + m + '</div>'; mesAnt = m; }
      html += tarjeta(e, marcas);
    }
    var vieja = cont.querySelector('.cargaMas'); if (vieja) vieja.remove();
    cont.insertAdjacentHTML('beforeend', html + (i < lista.length ? '<div class="cargaMas">Cargando más…</div>' : ''));
    activaMinis(cont);
    var cm = cont.querySelector('.cargaMas');
    if (cm && 'IntersectionObserver' in window) { var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); trozo(); } }, { rootMargin: '800px' }); io.observe(cm); }
  }
  cont.onclick = function (ev) {
    var t = ev.target.closest('.ent'); if (!t) return;
    // Tocar la foto de la tarjeta abre directamente el visor a pantalla completa (← → para pasar fotos)
    if (ev.target.closest('.mini')) { var fs = D.fotos[t.dataset.id] || []; if (fs.length) { abrirVisor(fs, 0, t.dataset.id); return; } }
    leer(t.dataset.id);
  };
  cont._hasta = function (clave) {   // pinta hasta llegar a una fecha (para «Saltar al día»)
    while (i < lista.length && claveDia(lista[i - 1] ? lista[i - 1].fecha : lista[0].fecha) > clave) trozo();
  };
  trozo();
}
function bannerPendientes(cont) {
  contarPendientes().then(function (n) {
    if (!n) return;
    cont.insertAdjacentHTML('afterbegin', '<div class="pend" id="pendB">⏳ ' + n + (n === 1 ? ' foto espera' : ' fotos esperan') + ' a subirse a tu Drive (siguen guardadas en este aparato).<button class="btn sec" id="bReint">Reintentar</button></div>');
    $('bReint').onclick = function () { subirPendientes(true); };
  });
}
function vLinea() {
  var v = $('vista');
  $('barra').innerHTML = '<label>📅 <span class="solopc">Saltar al día</span> <input type="date" id="saltar"></label><button id="bBorr" title="Borrador del día con tu agenda, tareas, hábitos…">📝 <span class="solopc">Borrador del día</span></button>' +
    '<button id="bGrat" title="Tres cosas buenas de hoy">🙏 <span class="solopc">3 cosas buenas</span></button><button id="bLote" title="Elegir muchas fotos y repartirlas en entradas por día">🖼️ <span class="solopc">Fotos → entradas</span></button>' +
    '<button id="bAzar" title="Un recuerdo al azar">🎲</button><span class="esp"></span>' + (D.etq ? '<button id="qEtq">🏷️ ' + esc(D.etq) + ' ✕</button>' : '');
  $('bBorr').onclick = function () { borradorDia(); };
  $('bGrat').onclick = gratitud;
  $('bLote').onclick = fotosEnLote;
  $('bAzar').onclick = recuerdoAzar;
  var lista = visibles();
  if (D.etq) lista = lista.filter(function (e) { return (e.etiquetas || []).indexOf(D.etq) >= 0; });
  if (D.etq) $('qEtq').onclick = function () { D.etq = ''; ir('linea'); };
  if (!lista.length) { v.innerHTML = '<div class="vacio">📔<br>Aún no hay entradas' + (D.etq ? ' con esta etiqueta' : '') + '.<br><button class="btn" onclick="nueva()">＋ Escribir la primera</button></div>'; return; }
  var c = document.createElement('div'); v.appendChild(c);
  listaEntradas(c, lista, true);
  bannerPendientes(v);
  if (!D.etq) tarjetasDelDia(v);
  $('saltar').onchange = function () {
    var k = this.value; if (!k) return;
    c._hasta(k);
    var el = null; c.querySelectorAll('.ent').forEach(function (x) { if (!el && claveDia(D.porId[x.dataset.id].fecha) <= k) el = x; });
    if (el) { window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 120, behavior: 'smooth' }); el.style.outline = '3px solid var(--pri)'; setTimeout(function () { el.style.outline = ''; }, 1600); }
  };
}

/* ===================== Calendario ===================== */
function porDia() { var m = {}; visibles().forEach(function (e) { var k = claveDia(e.fecha); (m[k] = m[k] || []).push(e); }); return m; }
function vCalendario() {
  var hoy = new Date();
  if (!D.calMes) D.calMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  var m = porDia(), v = $('vista');
  $('barra').innerHTML = '<button id="cMes"' + (D.calModo === 'mes' ? ' style="background:#ffffff2a"' : '') + '>Mes</button><button id="cAnio"' + (D.calModo === 'anio' ? ' style="background:#ffffff2a"' : '') + '>Año</button><button id="cHoy">Hoy</button>';
  $('cMes').onclick = function () { D.calModo = 'mes'; ir('calendario', true); };
  $('cAnio').onclick = function () { D.calModo = 'anio'; ir('calendario', true); };
  $('cHoy').onclick = function () { D.calMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1); D.calDia = claveDia(hoy); ir('calendario', true); };
  var y = D.calMes.getFullYear(), mo = D.calMes.getMonth();
  if (D.calModo === 'anio') {
    var h = '<div class="cal"><div class="calCab"><button id="cAnt">‹</button><b>' + y + '</b><button id="cSig">›</button></div><div class="anio">';
    for (var mm = 0; mm < 12; mm++) {
      var pri = new Date(y, mm, 1), hueco = (pri.getDay() + 6) % 7, dm = new Date(y, mm + 1, 0).getDate(), n = 0, celdas = '';
      for (var k = 0; k < hueco; k++) celdas += '<span style="background:none"></span>';
      for (var dd = 1; dd <= dm; dd++) { var kk = y + '-' + dos(mm + 1) + '-' + dos(dd); if (m[kk]) n++; celdas += '<span class="' + (m[kk] ? 'si' : '') + '">' + dd + '</span>'; }
      h += '<div class="mm" data-m="' + mm + '"><b>' + MESES[mm] + (n ? ' · ' + n : '') + '</b><div class="r7">' + celdas + '</div></div>';
    }
    v.innerHTML = h + '</div></div>';
    $('cAnt').onclick = function () { D.calMes = new Date(y - 1, mo, 1); ir('calendario', true); };
    $('cSig').onclick = function () { D.calMes = new Date(y + 1, mo, 1); ir('calendario', true); };
    v.querySelectorAll('.mm').forEach(function (x) { x.onclick = function () { D.calMes = new Date(y, +x.dataset.m, 1); D.calModo = 'mes'; ir('calendario', true); }; });
    return;
  }
  var primero = new Date(y, mo, 1), ini = new Date(y, mo, 1 - (primero.getDay() + 6) % 7);
  var html = '<div class="cal"><div class="calCab"><button id="cAnt">‹</button><b>' + MESES[mo] + ' ' + y + '</b><button id="cSig">›</button></div><div class="rejilla">' +
    ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(function (x) { return '<div class="ds">' + x + '</div>'; }).join('');
  var minis = [];
  for (var i = 0; i < 42; i++) {
    var d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i), k2 = claveDia(d), es = m[k2] || [], foto = null;
    if (i >= 35 && d.getMonth() !== mo) break;
    es.some(function (e) { var fs = D.fotos[e.id]; if (fs && fs.length) { foto = fs[0]; return true; } });
    if (foto) minis.push(foto);
    html += '<div class="celda' + (d.getMonth() !== mo ? ' fuera' : '') + (k2 === claveDia(hoy) ? ' hoy' : '') + (es.length ? ' con' : '') + (foto ? ' foto' : '') + '" data-k="' + k2 + '"' +
      (foto ? ' data-fid="' + foto.id + '" data-mini="' + esc(foto.mini || '') + '"' : '') + '><span class="n">' + d.getDate() + '</span>' + (es.length ? '<span class="pt">' + '●'.repeat(Math.min(es.length, 5)) + '</span>' : '') + '</div>';
  }
  html += '</div><div class="diaLista" id="diaLista"></div></div>';
  v.innerHTML = html;
  activaMinis(v);
  $('cAnt').onclick = function () { D.calMes = new Date(y, mo - 1, 1); ir('calendario', true); };
  $('cSig').onclick = function () { D.calMes = new Date(y, mo + 1, 1); ir('calendario', true); };
  v.querySelectorAll('.celda').forEach(function (c) { c.onclick = function () { D.calDia = c.dataset.k; pintaDia(m); }; });
  var tx = 0; v.querySelector('.rejilla').addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  v.querySelector('.rejilla').addEventListener('touchend', function (e) { var dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 70) { D.calMes = new Date(y, mo + (dx < 0 ? 1 : -1), 1); ir('calendario', true); } });
  if (D.calDia && D.calDia.slice(0, 7) === y + '-' + dos(mo + 1)) pintaDia(m);
}
function pintaDia(m) {
  var k = D.calDia, es = m[k] || [], c = $('diaLista');
  var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
  c.innerHTML = '<div class="fila" style="padding:0 6px"><b style="flex:1" class="cap">' + fechaLarga(d) + '</b><button class="btn" id="bNuevaDia">＋ Escribir este día</button></div><div id="diaEnt"></div>';
  $('bNuevaDia').onclick = function () { var n = new Date(); d.setHours(n.getHours(), n.getMinutes()); nueva({ fecha: d.toISOString() }); };
  if (es.length) listaEntradas($('diaEnt'), es, false); else $('diaEnt').innerHTML = '<div class="vacio" style="padding:20px">Nada escrito este día.</div>';
  document.querySelectorAll('.celda').forEach(function (x) { x.style.borderColor = x.dataset.k === k ? 'var(--pri2)' : ''; });
}

/* ===================== Mapa ===================== */
function vMapa() {
  var v = $('vista'); v.innerHTML = '<div id="mapa"></div>';
  var con = visibles().filter(function (e) { return e.lat != null && e.lng != null; });
  var nFotos = con.reduce(function (n, e) { return n + ((D.fotos[e.id] || []).length); }, 0);
  $('barra').innerHTML = '<span>' + con.length + ' entradas con lugar · ' + nFotos.toLocaleString('es-ES') + ' fotos</span>';
  cargaCss(LEAFLET + 'css');
  (window.L ? Promise.resolve() : cargaScript(LEAFLET + 'js')).then(function () {
    var mapa = L.map('mapa').setView([39.47, -0.38], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
    var capa = L.layerGroup().addTo(mapa), GRUPOS = [];
    // 📷 Se agrupan las entradas que caen cerca en la pantalla (cambia al acercar o alejar)
    function pintar() {
      capa.clearLayers(); GRUPOS = [];
      var z = mapa.getZoom(), celdas = {}, PX = 64;
      con.forEach(function (e) {
        var pt = mapa.project([e.lat, e.lng], z), k = Math.floor(pt.x / PX) + ':' + Math.floor(pt.y / PX);
        var g = celdas[k]; if (!g) { g = celdas[k] = { es: [], fotos: [], sitios: {} }; GRUPOS.push(g); }
        g.es.push(e); g.sitios[e.lat.toFixed(4) + ',' + e.lng.toFixed(4)] = 1;
      });
      GRUPOS.forEach(function (g, gi) {
        g.es.sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });   // las más nuevas primero
        g.es.forEach(function (e) { (D.fotos[e.id] || []).forEach(function (f) { g.fotos.push(Object.assign({}, f, { _e: e.id })); }); });
        var lat = 0, lng = 0; g.es.forEach(function (e) { lat += e.lat; lng += e.lng; }); lat /= g.es.length; lng /= g.es.length;
        var mk;
        if (g.fotos.length) {
          var f = g.fotos[0];
          mk = L.marker([lat, lng], { icon: L.divIcon({ className: 'mFotoI', iconSize: [52, 52], iconAnchor: [26, 26],
            html: '<div class="mFoto" data-g="' + gi + '"><div class="mF" data-mini="' + esc(f.mini || '') + '" data-fid="' + esc(f.id) + '"></div>' + (g.fotos.length > 1 ? '<b>' + g.fotos.length + '</b>' : '') + '</div>' }) });
          mk.on('click', function () { abrirVisor(g.fotos, 0, g.fotos[0]._e, true); });
        } else {
          mk = L.circleMarker([lat, lng], { radius: 7 + Math.min(g.es.length, 10), color: '#fff', weight: 2, fillColor: '#8e1a86', fillOpacity: .9 });
          var e0 = g.es[0];
          mk.bindPopup('<b>' + esc(Object.keys(g.sitios).length > 1 ? g.es.length + ' entradas' : (e0.lugar || '')) + '</b><br>' + g.es.slice(0, 8).map(function (e) { return '<a href="#" data-id="' + e.id + '">' + claveDia(e.fecha).split('-').reverse().join('/') + ' · ' + esc(e.titulo || plano(e).slice(0, 40)) + '</a>'; }).join('<br>') + (g.es.length > 8 ? '<br>… y ' + (g.es.length - 8) + ' más (acerca el mapa)' : ''));
        }
        mk.addTo(capa);
      });
      if ($('mapa')) activaMinis($('mapa'));
    }
    var lim = con.map(function (e) { return [e.lat, e.lng]; });
    if (lim.length) mapa.fitBounds(lim, { padding: [30, 30], maxZoom: 13 });
    pintar(); mapa.on('zoomend', pintar);
    mapa.on('moveend', function () { if ($('mapa')) activaMinis($('mapa')); });
    $('mapa').addEventListener('click', function (ev) { var a = ev.target.closest('a[data-id]'); if (a) { ev.preventDefault(); leer(a.dataset.id); } });
    setTimeout(function () { mapa.invalidateSize(); }, 200);
  }).catch(function () { v.innerHTML = '<div class="vacio">No he podido cargar el mapa (¿sin conexión?).</div>'; });
}

/* ===================== Fotos ===================== */
function vFotos() {
  var v = $('vista'), html = '<div class="galeria">', mesAnt = '', n = 0;
  visibles().forEach(function (e) {
    var fs = D.fotos[e.id]; if (!fs || !fs.length) return;
    var d = new Date(e.fecha), m = MESES[d.getMonth()] + ' de ' + d.getFullYear();
    if (m !== mesAnt) { html += '<div class="gm">' + m + '</div>'; mesAnt = m; }
    fs.forEach(function (f, i) { n++; html += miniHtml(f, 'g', ' data-e="' + e.id + '" data-i="' + i + '" title="' + esc(e.titulo || '') + '"'); });
  });
  v.innerHTML = n ? html + '</div>' : '<div class="vacio">🖼️<br>Todavía no hay fotos.</div>';
  $('barra').innerHTML = '<span>' + n.toLocaleString('es-ES') + ' fotos</span>';
  activaMinis(v);
  v.onclick = function (ev) { var g = ev.target.closest('.g'); if (g) abrirVisor(D.fotos[g.dataset.e], +g.dataset.i, g.dataset.e); };
}

/* ===================== Buscar ===================== */
function trozosBusqueda(q) {
  var frases = [], fuera = [], palabras = [];
  q = String(q || '').replace(/"([^"]+)"/g, function (_, f) { frases.push(norm(f)); return ' '; });
  q.split(/\s+/).forEach(function (w) { if (!w) return; if (w[0] === '-' && w.length > 1) fuera.push(norm(w.slice(1))); else palabras.push(norm(w)); });
  return { frases: frases, fuera: fuera, palabras: palabras };
}
function buscar(q) {
  var b = trozosBusqueda(q), todos = b.frases.concat(b.palabras);
  if (!todos.length) return { todas: [], alguna: [], b: b };
  var todas = [], alguna = [];
  visibles().forEach(function (e) {
    var tit = norm(e.titulo), txt = norm(plano(e)), extra = norm((e.etiquetas || []).join(' ') + ' ' + (e.personas || []).join(' ') + ' ' + (e.lugar || ''));
    var todo = tit + ' ' + txt + ' ' + extra;
    if (b.fuera.some(function (w) { return todo.indexOf(w) >= 0; })) return;
    var n = 0, pts = 0;
    todos.forEach(function (w) { if (todo.indexOf(w) >= 0) { n++; pts += tit.indexOf(w) >= 0 ? 3 : extra.indexOf(w) >= 0 ? 2 : 1; } });
    if (b.frases.some(function (f) { return todo.indexOf(f) < 0; }) && b.palabras.length === 0) return;
    if (!n) return;
    var r = { e: e, pts: pts };
    if (n === todos.length) todas.push(r); else if (b.frases.every(function (f) { return todo.indexOf(f) >= 0; })) alguna.push(r);
  });
  function ord(a, c) { return c.pts - a.pts || (a.e.fecha < c.e.fecha ? 1 : -1); }
  return { todas: todas.sort(ord).map(function (r) { return r.e; }), alguna: alguna.sort(ord).map(function (r) { return r.e; }), b: b };
}
function marcador(b) {
  var ws = b.frases.concat(b.palabras).filter(Boolean);
  return function (s) {
    var t = esc(s); if (!ws.length) return t;
    var n = norm(s), marcas = [];
    ws.forEach(function (w) { var i = 0; while ((i = n.indexOf(w, i)) >= 0) { marcas.push([i, i + w.length]); i += w.length; } });
    if (!marcas.length) return t;
    marcas.sort(function (a, c) { return a[0] - c[0]; });
    var out = '', p = 0;
    marcas.forEach(function (m) { if (m[0] < p) return; out += esc(s.slice(p, m[0])) + '<mark>' + esc(s.slice(m[0], m[1])) + '</mark>'; p = m[1]; });
    return out + esc(s.slice(p));
  };
}
function vBuscar() {
  var v = $('vista'), rec = JSON.parse(localStorage.getItem('diario-busq') || '[]');
  v.innerHTML = '<div class="busq"><input id="q" type="search" placeholder="Buscar en el diario…" autocomplete="off" value="' + esc(D.q) + '"></div>' +
    '<div class="ayudaB">Varias palabras: primero las que tienen todas. "frase exacta" entre comillas · -palabra para quitar. También busca en etiquetas y lugares.</div><div id="resB"></div>';
  var inp = $('q');
  function pinta() {
    D.q = inp.value; var r = $('resB');
    if (!D.q.trim()) {
      r.innerHTML = rec.length ? '<div class="grupoB">Búsquedas recientes</div><div class="nube">' + rec.map(function (x) { return '<button data-r="' + esc(x) + '">🕘 ' + esc(x) + '</button>'; }).join('') + '</div>' : '';
      r.querySelectorAll('[data-r]').forEach(function (b) { b.onclick = function () { inp.value = b.dataset.r; pinta(); guardaRec(); }; });
      return;
    }
    var res = buscar(D.q), mk = marcador(res.b);
    r.innerHTML = (res.todas.length ? '<div class="grupoB">Con todas las palabras · ' + res.todas.length + '</div><div id="rT"></div>' : '') +
      (res.alguna.length ? '<div class="grupoB">Solo con alguna · ' + res.alguna.length + '</div><div id="rA"></div>' : '') +
      (!res.todas.length && !res.alguna.length ? '<div class="vacio">Nada encontrado.</div>' : '');
    if (res.todas.length) listaEntradas($('rT'), res.todas, false, mk);
    if (res.alguna.length) listaEntradas($('rA'), res.alguna, false, mk);
  }
  function guardaRec() { var x = inp.value.trim(); if (!x) return; rec = [x].concat(rec.filter(function (y) { return y !== x; })).slice(0, 6); localStorage.setItem('diario-busq', JSON.stringify(rec)); }
  inp.oninput = debounce(pinta, 180);
  inp.onchange = guardaRec;
  inp.onkeydown = function (e) { if (e.key === 'Enter') { guardaRec(); inp.blur(); } };
  pinta();
  setTimeout(function () { inp.focus(); }, 50);
}

/* ===================== Etiquetas ===================== */
function vEtiquetas() {
  var ts = todasEtiquetas(), v = $('vista');
  v.innerHTML = ts.length ? '<div class="nube">' + ts.map(function (x) { return '<button data-t="' + esc(x.t) + '">🏷️ ' + esc(x.t) + '<small>' + x.n + '</small></button>'; }).join('') + '</div>'
    : '<div class="vacio">🏷️<br>Aún no has puesto etiquetas.<br>Se ponen al escribir una entrada.</div>';
  v.querySelectorAll('[data-t]').forEach(function (b) { b.onclick = function () { D.etq = b.dataset.t; ir('linea'); }; });
}

/* ===================== En este día ===================== */
function vEsteDia() {
  var hoy = new Date(), k = D.estedia || (dos(hoy.getMonth() + 1) + '-' + dos(hoy.getDate()));
  $('barra').innerHTML = '<button id="eAnt">‹ Día anterior</button><label>📅 <input type="date" id="eFecha" value="' + hoy.getFullYear() + '-' + k + '"></label><button id="eSig">Día siguiente ›</button>';
  function mover(n) { var p = k.split('-'), d = new Date(2024, +p[0] - 1, +p[1] + n); D.estedia = dos(d.getMonth() + 1) + '-' + dos(d.getDate()); ir('estedia', true); }
  $('eAnt').onclick = function () { mover(-1); }; $('eSig').onclick = function () { mover(1); };
  $('eFecha').onchange = function () { if (this.value) { D.estedia = this.value.slice(5); ir('estedia', true); } };
  var grupos = {};
  visibles().forEach(function (e) { var c = claveDia(e.fecha); if (c.slice(5) === k) (grupos[c.slice(0, 4)] = grupos[c.slice(0, 4)] || []).push(e); });
  var anios = Object.keys(grupos).sort().reverse(), v = $('vista');
  var p = k.split('-');
  v.innerHTML = '<div class="estedia"><div class="mes">' + (+p[1]) + ' de ' + MESES[+p[0] - 1] + '</div>' + (anios.length ? anios.map(function (a) {
    var hace = hoy.getFullYear() - (+a);
    return '<h2>' + (hace === 0 ? 'Este año' : hace === 1 ? 'Hace 1 año' : 'Hace ' + hace + ' años') + ' · ' + a + '</h2><div data-a="' + a + '"></div>';
  }).join('') : '<div class="vacio">🕰️<br>No escribiste nada un ' + (+p[1]) + ' de ' + MESES[+p[0] - 1] + '.</div>') + '</div>';
  anios.forEach(function (a) { listaEntradas(v.querySelector('[data-a="' + a + '"]'), grupos[a], false); });
}

/* ===================== Leer una entrada ===================== */
var E = null;   // entrada en edición
function abrirCapa(html) { var c = $('capa'); c.innerHTML = html; c.style.display = ''; document.body.style.overflow = 'hidden'; }
function cerrarCapa() { pararVoz(); if (VOZ && VOZ.rec) pararGrabacion(true); var c = $('capa'); c.style.display = 'none'; c.innerHTML = ''; document.body.style.overflow = ''; E = null; }
$('capa') && $('capa').addEventListener('mousedown', function (ev) { if (ev.target.id === 'capa') { if (E) guardar(true); else cerrarCapa(); } });
function leer(id) {
  var e = D.porId[id]; if (!e) return; window.LEYENDO = id;
  var fs = D.fotos[id] || [], d = new Date(e.fecha), di = diarioDe(e.diario_id);
  var lista = visibles(), pos = lista.indexOf(e);
  abrirCapa('<div class="hoja"><div class="hojaCab"><button class="ic" id="lCerrar" title="Cerrar (Esc)">✕</button>' +
    '<button class="ic" id="lAnt" title="Más nueva"' + (pos <= 0 ? ' disabled style="opacity:.3"' : '') + '>‹</button><button class="ic" id="lSig" title="Más antigua"' + (pos < 0 || pos >= lista.length - 1 ? ' disabled style="opacity:.3"' : '') + '>›</button>' +
    '<span class="esp"></span><button class="ic" id="lFav" title="Favorita">' + (e.favorita ? '⭐' : '☆') + '</button><button class="ic" id="lCop" title="Copiar enlace (solo para ti)">🔗</button><button class="ic" id="lCompartir" title="Compartir con un enlace público">📤</button><button class="btn" id="lEdit">✏️ Editar</button></div>' +
    '<div class="hojaCuerpo"><div class="lectura"><div class="cuando"><span class="cap">' + fechaLarga(d) + ' · ' + horaDe(d) + '</span>' +
    (e.animo ? '<span>' + ANIMOS[e.animo - 1] + '</span>' : '') + (e.lugar ? '<span>📍 ' + esc(e.lugar) + '</span>' : '') + (e.tiempo && e.tiempo.max != null ? '<span title="' + esc(tiempoNombre(e.tiempo)) + '">' + tiempoTxt(e.tiempo) + '</span>' : '') + (di && D.diarios.length > 1 ? '<span>' + esc((di.icono || '') + ' ' + di.nombre) + '</span>' : '') + '</div>' +
    (e.titulo ? '<h1 class="tl">' + esc(e.titulo) + '</h1>' : '') +
    (fs.length ? '<div class="fotosL' + (fs.length === 1 ? ' una' : '') + '">' + fs.map(function (f, i) { return miniHtml(f, '', ' data-i="' + i + '"'); }).join('') + '</div>' : '') +
    audiosHtml(id) +
    '<div class="txtL">' + limpiaHtml(e.texto) + '</div>' +
    (e.enlace && e.enlace.num ? '<div class="meta" style="margin-top:12px"><a class="chip" href="' + MT_URL + '?t=' + encodeURIComponent(e.enlace.num) + '" target="_blank" rel="noopener" style="text-decoration:none">✅ Ver «' + esc(e.enlace.titulo || ('T-' + e.enlace.num)) + '» en Mis Tareas</a></div>' : '') +
    (((e.personas || []).length || e.viaje_id) ? '<div class="meta" style="margin-top:14px;display:flex;gap:6px;flex-wrap:wrap">' + (e.personas || []).map(function (t) { return '<span class="chip" data-p="' + esc(t) + '" style="cursor:pointer">👤 ' + esc(t) + '</span>'; }).join('') + (e.viaje_id && viajeDe(e.viaje_id) ? '<span class="chip" data-vj="' + e.viaje_id + '" style="cursor:pointer">🧳 ' + esc(viajeDe(e.viaje_id).nombre) + '</span>' : '') + '</div>' : '') +
    ((e.etiquetas || []).length ? '<div class="meta" style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">' + e.etiquetas.map(function (t) { return '<span class="chip" data-t="' + esc(t) + '" style="cursor:pointer">🏷️ ' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
    '<div class="diaDe" id="mismoDia"></div></div></div></div>');
  var c = $('capa');
  activaMinis(c);
  miniVideos(e, fs);
  enlazaAudios(c, id);
  // Cambia las miniaturas por la foto buena de Drive, una tras otra (máx. 12) mientras la entrada siga abierta
  var cajas = Array.prototype.slice.call(c.querySelectorAll('.fotosL div')).filter(function (el) { return !el.classList.contains('vid'); }).slice(0, 12);
  cajas.reduce(function (p, el) {
    return p.then(function () {
      if (!document.body.contains(el)) return;
      var f = fs[+el.dataset.i];
      return cargaGrande(f).then(function (u) { if (u) el.style.backgroundImage = 'url("' + u + '")'; }, function () {});
    });
  }, Promise.resolve());
  c.querySelectorAll('.fotosL div').forEach(function (el) { el.onclick = function () { abrirVisor(fs, +el.dataset.i, id); }; });
  c.querySelectorAll('[data-t]').forEach(function (el) { el.onclick = function () { cerrarCapa(); D.etq = el.dataset.t; ir('linea'); }; });
  c.querySelectorAll('[data-p]').forEach(function (el) { el.onclick = function () { cerrarCapa(); D.persona = el.dataset.p; ir('personas'); }; });
  c.querySelectorAll('[data-vj]').forEach(function (el) { el.onclick = function () { cerrarCapa(); D.viaje = el.dataset.vj; ir('viajes'); }; });
  $('lCompartir').onclick = function () { compartir(e); };
  if (e.compartida) $('lCompartir').textContent = '📤✓';
  $('lCerrar').onclick = cerrarCapa;
  $('lEdit').onclick = function () { editar(id); };
  c.querySelector('.txtL').ondblclick = function () { editar(id); };
  $('lAnt').onclick = function () { if (pos > 0) leer(lista[pos - 1].id); };
  $('lSig').onclick = function () { if (pos < lista.length - 1) leer(lista[pos + 1].id); };
  $('lFav').onclick = function () {
    e.favorita = !e.favorita; this.textContent = e.favorita ? '⭐' : '☆';
    SBC.from('diario_entradas').update({ favorita: e.favorita }).eq('id', id).then(function (r) { if (r.error) toast('⚠️ ' + r.error.message); });
  };
  $('lCop').onclick = function () { var u = location.origin + location.pathname + '?e=' + id; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast('🔗 Enlace copiado'); }, function () { prompt('Enlace:', u); }); };
  var otras = D.entradas.filter(function (x) { return x !== e && claveDia(x.fecha) === claveDia(e.fecha); });
  if (otras.length) {
    $('mismoDia').innerHTML = '<details><summary>Ese mismo día escribiste ' + (otras.length === 1 ? 'otra entrada' : otras.length + ' entradas más') + '</summary><ul>' + otras.map(function (x) { return '<li><a href="#" data-id="' + x.id + '">' + horaDe(x.fecha) + ' · ' + esc(x.titulo || plano(x).slice(0, 60)) + '</a></li>'; }).join('') + '</ul></details>';
    $('mismoDia').onclick = function (ev) { var a = ev.target.closest('a[data-id]'); if (a) { ev.preventDefault(); leer(a.dataset.id); } };
  }
}

/* ===================== Escribir / editar ===================== */
function nueva(base) {
  var ahora = new Date();
  var dia = D.diario || (D.diarios[0] && D.diarios[0].id) || null;
  editar(null, Object.assign({ id: uuid(), diario_id: dia, fecha: ahora.toISOString(), titulo: '', texto: '', etiquetas: [], personas: [], viaje_id: null, lugar: '', lat: null, lng: null, animo: null, favorita: false }, base || {}));
}
function aLocalInput(iso) { var d = new Date(iso); return { f: claveDia(d), h: dos(d.getHours()) + ':' + dos(d.getMinutes()) }; }
function editar(id, nuevaE) {
  var e = nuevaE || JSON.parse(JSON.stringify(D.porId[id]));
  E = { e: e, nueva: !!nuevaE, fotos: (D.fotos[e.id] || []).map(function (f) { return Object.assign({}, f); }), quitadas: [],
    audios: ((D.audios || {})[e.id] || []).map(function (f) { return Object.assign({}, f); }), cambio: !!nuevaE && !!(nuevaE.titulo || nuevaE.texto), guardando: false, fechaTocada: !nuevaE };
  var li = aLocalInput(e.fecha), plantillas = D.config.plantillas || [];
  abrirCapa('<div class="hoja"><div class="hojaCab"><button class="ic" id="eCerrar" title="Guardar y cerrar (Esc)">✕</button>' +
    '<input type="date" id="eF" value="' + li.f + '"><input type="time" id="eH" value="' + li.h + '">' +
    (D.diarios.length > 1 ? '<select id="eD">' + D.diarios.map(function (d) { return '<option value="' + d.id + '"' + (d.id === e.diario_id ? ' selected' : '') + '>' + esc((d.icono || '') + ' ' + d.nombre) + '</option>'; }).join('') + '</select>' : '') +
    '<span class="esp"></span><button class="ic" id="eFav" title="Favorita">' + (e.favorita ? '⭐' : '☆') + '</button>' + (E.nueva ? '' : '<button class="ic" id="eBorrar" title="Mandar a la papelera">🗑️</button>') + '</div>' +
    '<div class="hojaCuerpo" id="eCuerpo"><input class="tituloE" id="eT" placeholder="Título" value="' + esc(e.titulo) + '">' +
    '<div class="herr" id="eHerr"><button data-c="bold" title="Negrita (Ctrl+B)"><b>B</b></button><button data-c="italic" title="Cursiva (Ctrl+I)"><i>I</i></button><button data-c="underline" title="Subrayado"><u>S</u></button>' +
    '<button data-c="strikeThrough" title="Tachado"><s>T</s></button><button data-b="H2" title="Título">H</button><button data-b="H3" title="Subtítulo" style="font-size:12px">H</button>' +
    '<button data-c="insertUnorderedList" title="Lista">•</button><button data-c="insertOrderedList" title="Lista numerada">1.</button><button data-b="BLOCKQUOTE" title="Cita">❝</button>' +
    '<button data-c="removeFormat" title="Quitar formato">⌫</button><button data-x="hora" title="Poner la hora">🕐</button>' +
    (plantillas.length ? '<button data-x="plant" title="Usar una plantilla">📋</button>' : '') + '<button data-x="fotos" title="Añadir fotos">🖼️</button><button data-x="voz" id="bVoz" title="Dictar por voz">🎤</button></div>' +
    '<div class="texto" id="eX" contenteditable="true" data-ph="Escribe aquí… (puedes pegar o arrastrar fotos)">' + limpiaHtml(e.texto) + '</div>' +
    '<div class="fotosE" id="eFotos"></div><div id="eSug"></div>' +
    '<div class="datosE"><label>Con quién</label><div class="etqs" id="ePer"></div><label>Etiquetas</label><div class="etqs" id="eEtq"></div>' +
    '<label>Lugar</label><div class="lugarF"><input type="text" id="eL" placeholder="¿Dónde?" value="' + esc(e.lugar) + '"><button id="eGeo" title="Usar dónde estoy">📍</button>' + (e.lat != null ? '<button id="eGeoQ" title="Quitar del mapa">✕</button>' : '') + '</div>' +
    '<label>Viaje</label><div class="lugarF"><select id="eV" style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--borde);background:var(--fondo)"><option value="">—</option>' + (D.viajes || []).map(function (v) { return '<option value="' + v.id + '"' + (v.id === e.viaje_id ? ' selected' : '') + '>🧳 ' + esc(v.nombre) + '</option>'; }).join('') + '</select><button id="eVN" title="Viaje nuevo">＋</button></div>' +
    '<label>Ánimo</label><div class="animos" id="eA">' + ANIMOS.map(function (a, i) { return '<button data-a="' + (i + 1) + '" class="' + (e.animo === i + 1 ? 'sel' : '') + '">' + a + '</button>'; }).join('') + '</div></div></div>' +
    '<div class="hojaPie"><small id="eEst">' + (E.nueva ? 'Entrada nueva' : 'Editada ' + new Date(e.editada || e.creada).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })) + '</small><span class="esp"></span>' +
    '<button class="btn sec" id="eCanc">Descartar</button><button class="btn" id="eG">💾 Guardar</button></div></div>');
  var x = $('eX');
  try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (er) {}
  function marca() { E && (E.cambio = true); guardaBorrador(); }
  $('eT').oninput = marca; x.oninput = marca;
  $('eF').onchange = $('eH').onchange = function () { E.fechaTocada = true; marca(); };
  if ($('eD')) $('eD').onchange = marca;
  $('eL').oninput = marca;
  $('eHerr').onmousedown = function (ev) { ev.preventDefault(); };
  $('eHerr').onclick = function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.c) document.execCommand(b.dataset.c, false, null);
    else if (b.dataset.b) { var act = document.queryCommandValue('formatBlock'); document.execCommand('formatBlock', false, act && act.toUpperCase() === b.dataset.b ? 'DIV' : b.dataset.b); }
    else if (b.dataset.x === 'hora') { x.focus(); document.execCommand('insertHTML', false, '<b>' + horaDe(new Date()) + '</b>&nbsp;'); }
    else if (b.dataset.x === 'fotos') $('fGal').click();
    else if (b.dataset.x === 'plant') menuPlantillas(b);
    else if (b.dataset.x === 'voz') { dictar(b); return; }
    marca();
  };
  x.addEventListener('paste', function (ev) {
    var cd = ev.clipboardData; if (!cd) return;
    var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
    if (files.length) { ev.preventDefault(); anadeFotos(files); return; }
    var h = cd.getData('text/html');
    if (h) { ev.preventDefault(); document.execCommand('insertHTML', false, limpiaHtml(h)); }
  });
  var cu = $('eCuerpo');
  cu.addEventListener('dragover', function (ev) { if (ev.dataTransfer && Array.prototype.indexOf.call(ev.dataTransfer.types, 'Files') >= 0) ev.preventDefault(); });
  cu.addEventListener('drop', function (ev) { var fl = ev.dataTransfer && ev.dataTransfer.files; if (fl && fl.length) { ev.preventDefault(); anadeFotos(Array.prototype.slice.call(fl)); } });
  $('eFav').onclick = function () { e.favorita = !e.favorita; this.textContent = e.favorita ? '⭐' : '☆'; marca(); };
  $('eA').onclick = function (ev) { var b = ev.target.closest('button'); if (!b) return; var n = +b.dataset.a; e.animo = e.animo === n ? null : n; $('eA').querySelectorAll('button').forEach(function (y) { y.classList.toggle('sel', +y.dataset.a === e.animo); }); marca(); };
  $('eGeo').onclick = function () { aquiEstoy(); };
  if ($('eGeoQ')) $('eGeoQ').onclick = function () { e.lat = e.lng = null; this.remove(); marca(); toast('Quitada del mapa (el nombre del lugar se queda)'); };
  if ($('eBorrar')) $('eBorrar').onclick = function () { if (confirm('¿Mandar esta entrada a la papelera? Podrás recuperarla en Ajustes.')) aPapelera(e.id); };
  $('eCerrar').onclick = function () { guardar(true); };
  $('eG').onclick = function () { guardar(true); };
  $('eCanc').onclick = function () { if (!E.cambio || confirm('¿Descartar los cambios?')) { borraBorrador(); cerrarCapa(); } };
  $('fGal').onchange = function () { anadeFotos(Array.prototype.slice.call(this.files)); this.value = ''; };
  pintaEtqEditor(); pintaPerEditor();
  $('eV').onchange = function () { e.viaje_id = this.value || null; marca(); };
  $('eVN').onclick = function () { nuevoViaje(e, function (v) { var o = document.createElement('option'); o.value = v.id; o.textContent = '🧳 ' + v.nombre; $('eV').appendChild(o); $('eV').value = v.id; e.viaje_id = v.id; marca(); }); };
  pintaFotosEditor();
  if (E.nueva) setTimeout(function () { (e.titulo ? x : $('eT')).focus(); }, 60);
}
function pintaEtqEditor() { pintaChips('eEtq', 'etiquetas', todasEtiquetas, 'Añadir etiqueta…'); }
function pintaPerEditor() { pintaChips('ePer', 'personas', todasPersonas, 'Añadir persona…'); }
function pintaChips(cid, campo, fuente, ph) {
  var c = $(cid), e = E.e, iid = cid + 'I'; if (!c) return;
  e[campo] = e[campo] || [];
  var L = e[campo];
  c.innerHTML = L.map(function (t, i) { return '<span class="chip">' + (campo === 'personas' ? '👤 ' : '') + esc(t) + '<button data-i="' + i + '" title="Quitar">✕</button></span>'; }).join('') + '<input id="' + iid + '" placeholder="' + ph + '">';
  var inp = $(iid), sel = -1, rep = function () { pintaChips(cid, campo, fuente, ph); $(iid).focus(); };
  c.onclick = function (ev) { var b = ev.target.closest('button[data-i]'); if (b) { L.splice(+b.dataset.i, 1); E.cambio = true; rep(); } };
  function pon(t) { t = t.trim().replace(/^[#@]/, ''); if (t && L.indexOf(t) < 0) { L.push(t); E.cambio = true; } rep(); }
  function sugs() {
    var v = norm(inp.value), old = c.querySelector('.sugs'); if (old) old.remove();
    if (!v) return;
    var ls = fuente().filter(function (x) { return norm(x.t).indexOf(v) >= 0 && L.indexOf(x.t) < 0; }).slice(0, 8);
    if (!ls.length) return;
    c.insertAdjacentHTML('beforeend', '<div class="sugs">' + ls.map(function (x, i) { return '<div data-t="' + esc(x.t) + '" class="' + (i === sel ? 'act' : '') + '">' + esc(x.t) + ' <small style="opacity:.6">' + (x.n || '') + '</small></div>'; }).join('') + '</div>');
    c.querySelector('.sugs').onmousedown = function (ev) { ev.preventDefault(); var d = ev.target.closest('[data-t]'); if (d) pon(d.dataset.t); };
  }
  inp.oninput = function () { sel = -1; sugs(); };
  inp.onkeydown = function (ev) {
    var s2 = c.querySelectorAll('.sugs div');
    if (ev.key === 'ArrowDown' && s2.length) { ev.preventDefault(); sel = Math.min(sel + 1, s2.length - 1); sugs(); }
    else if (ev.key === 'ArrowUp' && s2.length) { ev.preventDefault(); sel = Math.max(sel - 1, 0); sugs(); }
    else if (ev.key === 'Enter' || ev.key === ',') { if (ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); pon(sel >= 0 && s2[sel] ? s2[sel].dataset.t : inp.value); }
    else if (ev.key === 'Backspace' && !inp.value && L.length) { L.pop(); E.cambio = true; rep(); }
  };
  inp.onblur = function () { if (inp.value.trim()) pon(inp.value); setTimeout(function () { var o = c.querySelector('.sugs'); if (o) o.remove(); }, 150); };
}
function menuPlantillas(b) {
  var ps = D.config.plantillas || [];
  var old = document.querySelector('.menuP'); if (old) { old.remove(); return; }
  var r = b.getBoundingClientRect(), m = document.createElement('div');
  m.className = 'sugs menuP'; m.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + (r.bottom + 4) + 'px;right:auto;min-width:200px;z-index:30';
  m.innerHTML = ps.map(function (p, i) { return '<div data-i="' + i + '">📋 ' + esc(p.nombre) + '</div>'; }).join('');
  document.body.appendChild(m);
  m.onmousedown = function (ev) {
    ev.preventDefault(); var d = ev.target.closest('[data-i]'); if (!d) return;
    var p = ps[+d.dataset.i]; m.remove();
    if (p.titulo && !$('eT').value) $('eT').value = p.titulo;
    var x = $('eX'); x.focus(); document.execCommand('insertHTML', false, limpiaHtml(p.texto || ''));
    (p.etiquetas || []).forEach(function (t) { if (E.e.etiquetas.indexOf(t) < 0) E.e.etiquetas.push(t); });
    pintaEtqEditor(); E.cambio = true;
  };
  setTimeout(function () { document.addEventListener('mousedown', function f(ev) { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('mousedown', f); } }); }, 0);
}

/* --- fotos en el editor --- */
function pintaFotosEditor() {
  var c = $('eFotos'); if (!c) return;
  var esMovil = matchMedia('(hover: none)').matches;
  c.innerHTML = E.fotos.map(function (f, i) {
    return '<div class="f' + (/^video/.test(f.mime || '') ? ' vid' : '') + '" draggable="true" data-i="' + i + '" data-fid="' + f.id + '" data-mini="' + esc(f.mini || '') + '"><button class="x" data-q="' + i + '" title="Quitar foto">✕</button>' +
      (f._nueva ? '<span class="est">nueva</span>' : (!f.drive_id ? '<span class="est" title="Aún no está en Drive">⏳</span>' : '')) + '</div>';
  }).join('') + '<button class="add" id="eAddF">🖼️<span>Fotos y vídeos</span></button>' + (esMovil ? '<button class="add" id="eCamF">📷<span>Cámara</span></button>' : '');
  activaMinis(c);
  pintaAudiosEditor();
  $('eAddF').onclick = function () { $('fGal').click(); };
  if ($('eCamF')) { $('eCamF').onclick = function () { $('fCam').click(); }; $('fCam').onchange = function () { anadeFotos(Array.prototype.slice.call(this.files)); this.value = ''; }; }
  c.onclick = function (ev) {
    var q = ev.target.closest('[data-q]');
    if (q) { var f = E.fotos.splice(+q.dataset.q, 1)[0]; if (!f._nueva) E.quitadas.push(f); E.cambio = true; pintaFotosEditor(); return; }
    var el = ev.target.closest('.f'); if (el) abrirVisor(E.fotos, +el.dataset.i, null);
  };
  var arrastra = -1;
  c.querySelectorAll('.f').forEach(function (el) {
    el.ondragstart = function (ev) { arrastra = +el.dataset.i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', 'f'); };
    el.ondragover = function (ev) { if (arrastra >= 0) { ev.preventDefault(); el.classList.add('arr'); } };
    el.ondragleave = function () { el.classList.remove('arr'); };
    el.ondrop = function (ev) {
      if (arrastra < 0) return; ev.preventDefault(); ev.stopPropagation();
      var a = E.fotos.splice(arrastra, 1)[0]; E.fotos.splice(+el.dataset.i, 0, a); arrastra = -1; E.cambio = true; pintaFotosEditor();
    };
  });
}
function esVideo(file) { return /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm|3gp)$/i.test(file.name); }
function anadeFotos(files, fechaSola) {
  files = files.filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|gif)$/i.test(f.name) || esVideo(f); });
  if (!files.length || !E) return;
  $('eEst').textContent = '⏳ Preparando ' + files.length + (files.length === 1 ? ' archivo…' : ' archivos…');
  var original = !!D.config.fotos_original, fechas = [], gps = null;
  files.reduce(function (p, file) {
    return p.then(function () {
      if (esVideo(file)) return prepararVideo(file).then(function (r) {   // 🎬 el vídeo va tal cual a Drive; aquí solo su miniatura
        var id = uuid();
        MINI_LOCAL[id] = URL.createObjectURL(r.mini);
        E.fotos.push({ id: id, _nueva: true, _mini: r.mini, _grande: file, nombre: file.name, mime: file.type || mimeDe(file.name), ancho: r.ancho, alto: r.alto, tam: file.size });
        if (file.lastModified) fechas.push(new Date(file.lastModified));
        E.cambio = true; pintaFotosEditor();
      });
      return prepararFoto(file, original).then(function (r) {
        var id = uuid();
        MINI_LOCAL[id] = URL.createObjectURL(r.mini);
        E.fotos.push({ id: id, _nueva: true, _mini: r.mini, _grande: r.grande, nombre: file.name, mime: r.grande.type || file.type, ancho: r.ancho, alto: r.alto, tam: r.grande.size });
        if (r.exif.fecha) fechas.push(r.exif.fecha);
        if (r.exif.lat != null && !gps) gps = r.exif;
        E.cambio = true; pintaFotosEditor();
      }).catch(function (er) { toast('⚠️ ' + file.name + ': ' + (er.message || er)); });
    });
  }, Promise.resolve()).then(function () {
    $('eEst').textContent = 'Listo: se guarda al pulsar Guardar';
    if (gps && E && E.e.lat == null) { E.e.lat = gps.lat; E.e.lng = gps.lng; ponLugarDe(gps.lat, gps.lng, true); }
    if (fechas.length && E) {
      fechas.sort(); var f = fechas[0], act = new Date(E.e.fecha);
      if (fechaSola) { var li0 = aLocalInput(f.toISOString()); $('eF').value = li0.f; $('eH').value = li0.h; E.cambio = true; }
      else if (claveDia(f) !== claveDia(act) || Math.abs(f - act) > 3 * 3600000) {
        $('eSug').innerHTML = '<div class="pend" style="margin:0 0 10px">📷 La foto es del ' + f.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) + '.<button class="btn sec" id="eUsaF">Usar esa fecha</button></div>';
        $('eUsaF').onclick = function () { var li = aLocalInput(f.toISOString()); $('eF').value = li.f; $('eH').value = li.h; E.cambio = true; $('eSug').innerHTML = ''; };
      }
    }
  });
}
function cargaImagen(file) {
  if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return cargaImg_(file); });
  return cargaImg_(file);
}
function cargaImg_(file) {
  return new Promise(function (ok, ko) { var u = URL.createObjectURL(file), i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ko(new Error('no se puede leer la imagen (¿HEIC?)')); }; i.src = u; });
}
function aJpeg(img, max, cal) {
  var w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
  var cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
  return new Promise(function (ok) { cv.toBlob(function (b) { ok({ blob: b, w: cv.width, h: cv.height }); }, 'image/jpeg', cal); });
}
function prepararFoto(file, original) {
  return Promise.all([cargaImagen(file), leeExif(file)]).then(function (r) {
    var img = r[0], exif = r[1];
    return aJpeg(img, 360, 0.72).then(function (mini) {
      var w = img.width, h = img.height;
      var vale = original || (/jpe?g/i.test(file.type) && file.size < 900000 && Math.max(w, h) <= 2600);
      if (vale) return { mini: mini.blob, grande: file, ancho: w, alto: h, exif: exif };
      return aJpeg(img, 2560, 0.86).then(function (g) { return { mini: mini.blob, grande: g.blob, ancho: g.w, alto: g.h, exif: exif }; });
    });
  });
}
/* 🎬 Miniatura de un vídeo: un fotograma del segundo 1 (si el navegador no sabe leerlo, un cartel 🎬) */
function prepararVideo(file) {
  return new Promise(function (ok) {
    var u = URL.createObjectURL(file), v = document.createElement('video'), hecho = false;
    function fin(cv, w, h) {
      if (hecho) return; hecho = true; clearTimeout(t); URL.revokeObjectURL(u);
      cv.toBlob(function (b) { ok({ mini: b, ancho: w || null, alto: h || null }); }, 'image/jpeg', 0.75);
    }
    function cartel() { var cv = document.createElement('canvas'); cv.width = 360; cv.height = 240; var cx = cv.getContext('2d'); cx.fillStyle = '#3a2a3a'; cx.fillRect(0, 0, 360, 240); cx.font = '90px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('🎬', 180, 125); fin(cv, v.videoWidth, v.videoHeight); }
    var t = setTimeout(cartel, 12000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = function () { try { v.currentTime = Math.min(1, (v.duration || 0) / 3); } catch (x) { cartel(); } };
    v.onseeked = function () {
      var w = v.videoWidth, h = v.videoHeight; if (!w || !h) return cartel();
      var k = Math.min(1, 360 / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      try { cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height); } catch (x) { return cartel(); }
      fin(cv, w, h);
    };
    v.onerror = cartel;
    v.src = u;
  });
}
/* Lee de la foto (JPEG) la fecha en que se hizo y el GPS, si los tiene */
function leeExif(file) {
  return file.slice(0, 131072).arrayBuffer().then(function (buf) {
    var v = new DataView(buf), out = {};
    if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return out;
    var p = 2;
    while (p + 4 < v.byteLength) {
      var mk = v.getUint16(p), len = v.getUint16(p + 2);
      if (mk === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) { tiff(p + 10); break; }
      if ((mk & 0xFF00) !== 0xFF00) break;
      p += 2 + len;
    }
    return out;
    function tiff(t) {
      var le = v.getUint16(t) === 0x4949;
      function u16(o) { return v.getUint16(o, le); } function u32(o) { return v.getUint32(o, le); }
      function ifd(o, cb) { if (o <= 0 || t + o + 2 > v.byteLength) return; var n = u16(t + o); for (var i = 0; i < n; i++) { var e = t + o + 2 + i * 12; if (e + 12 > v.byteLength) return; cb(u16(e), u16(e + 2), u32(e + 4), e + 8); } }
      function str(off, n) { var s = ''; for (var i = 0; i < n - 1 && t + off + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(t + off + i)); return s; }
      function rat(off, i) { var a = t + off + i * 8; return u32(a) / (u32(a + 4) || 1); }
      var exifP = 0, gpsP = 0;
      ifd(u32(t + 4), function (tag, ty, n, val) { if (tag === 0x8769) exifP = u32(val); if (tag === 0x8825) gpsP = u32(val); });
      ifd(exifP, function (tag, ty, n, val) {
        if (tag === 0x9003) { var s = str(u32(val), n), m = s.match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/); if (m) out.fecha = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]); }
      });
      var g = {};
      ifd(gpsP, function (tag, ty, n, val) {
        if (tag === 1 || tag === 3) g[tag] = String.fromCharCode(v.getUint8(val));
        if (tag === 2 || tag === 4) { var o = u32(val); g[tag] = rat(o, 0) + rat(o, 1) / 60 + rat(o, 2) / 3600; }
      });
      if (g[2] != null && g[4] != null && (g[2] || g[4])) { out.lat = g[1] === 'S' ? -g[2] : g[2]; out.lng = g[3] === 'W' ? -g[4] : g[4]; }
    }
  }).catch(function () { return {}; });
}

/* --- lugar --- */
function aquiEstoy() {
  if (!navigator.geolocation) { toast('Este aparato no da la ubicación'); return; }
  toast('📍 Buscando dónde estás…');
  navigator.geolocation.getCurrentPosition(function (p) {
    if (!E) return; E.e.lat = p.coords.latitude; E.e.lng = p.coords.longitude; E.cambio = true; ponLugarDe(E.e.lat, E.e.lng, false);
  }, function () { toast('No he podido saber dónde estás (¿permiso de ubicación?)'); }, { enableHighAccuracy: true, timeout: 12000 });
}
function ponLugarDe(lat, lng, soloSiVacio) {
  fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=es&lat=' + lat + '&lon=' + lng).then(function (r) { return r.json(); }).then(function (j) {
    if (!E || !$('eL')) return;
    var a = j.address || {}, nom = j.name || a.amenity || a.shop || a.tourism || a.leisure || '';
    var sitio = a.village || a.town || a.city || a.municipality || '';
    var txt = [nom, nom ? sitio : ((a.road ? a.road + ', ' : '') + sitio)].filter(Boolean).join(', ') || j.display_name || '';
    if (!soloSiVacio || !$('eL').value.trim()) { $('eL').value = txt; E.cambio = true; }
    toast('📍 ' + (txt || 'Ubicación guardada'));
  }).catch(function () { toast('📍 Ubicación guardada (sin nombre del sitio)'); });
}

/* --- guardar --- */
function leeEditor() {
  var e = E.e;
  e.titulo = $('eT').value.trim();
  e.texto = limpiaHtml($('eX').innerHTML);
  var f = $('eF').value, h = $('eH').value || '12:00';
  if (f) { var p = f.split('-'), hh = h.split(':'); e.fecha = new Date(+p[0], +p[1] - 1, +p[2], +hh[0], +hh[1]).toISOString(); }
  if ($('eD')) e.diario_id = $('eD').value;
  e.lugar = $('eL').value.trim();
  return e;
}
function guardar(cerrar) {
  if (!E || E.guardando) return;
  var e = leeEditor();
  var vacia = !e.titulo && !plano(e) && !E.fotos.length && !(E.audios || []).length;
  if (E.nueva && vacia) { borraBorrador(); cerrarCapa(); return; }
  if (VOZ && VOZ.rec) { toast('🎙 Primero para la grabación'); return; }
  if (!E.cambio && !E.quitadas.length) { borraBorrador(); if (cerrar) { var id0 = e.id; cerrarCapa(); leer(id0); } return; }
  E.guardando = true; $('eG').disabled = true; $('eEst').textContent = '💾 Guardando…';
  var ed = E, fila = { id: e.id, diario_id: e.diario_id, fecha: e.fecha, titulo: e.titulo, texto: e.texto, etiquetas: e.etiquetas || [], lugar: e.lugar, lat: e.lat, lng: e.lng, animo: e.animo, favorita: !!e.favorita, personas: e.personas || [], viaje_id: e.viaje_id || null, enlace: e.enlace || null, editada: new Date().toISOString() };
  var anio = new Date(e.fecha).getFullYear();
  SBC.from('diario_entradas').upsert(fila).select().then(function (r) {
    if (r.error) throw new Error(r.error.message);
    var guardada = r.data[0];
    // fotos quitadas
    var quitar = ed.quitadas;
    var pQ = quitar.length ? SBC.from('diario_fotos').delete().in('id', quitar.map(function (f) { return f.id; })).then(function () {
      var rutas = quitar.map(function (f) { return f.mini; }).filter(Boolean);
      if (rutas.length) SBC.storage.from(BUCKET).remove(rutas);
      var ds = quitar.filter(function (f) { return f.drive_id; }).map(function (f) { return { accion: 'papelera', file_id: f.drive_id }; });
      if (ds.length) ayudante(ds).catch(function () {});
      quitar.forEach(function (f) { pendientes('delete', f.id); });
    }) : Promise.resolve();
    // fotos nuevas: miniatura a Supabase, original a la cola para Drive
    var nuevas = ed.fotos.filter(function (f) { return f._nueva; }), hechas = 0;
    var pN = nuevas.reduce(function (p, f) {
      return p.then(function () {
        var ruta = anio + '/' + e.id + '/' + f.id + '.jpg';
        return SBC.storage.from(BUCKET).upload(ruta, f._mini, { contentType: 'image/jpeg', upsert: true }).then(function (u) {
          if (u.error) throw new Error('Miniatura: ' + u.error.message);
          f.mini = ruta;
          return pendientes('put', { foto_id: f.id, anio: anio, nombre: f.nombre, mime: f.mime, blob: f._grande });
        }).then(function () {
          return SBC.from('diario_fotos').insert({ id: f.id, entrada_id: e.id, mini: f.mini, nombre: f.nombre, mime: f.mime, ancho: f.ancho, alto: f.alto, tam: f.tam, orden: ed.fotos.indexOf(f) });
        }).then(function (x) {
          if (x.error) throw new Error(x.error.message);
          delete f._nueva; hechas++; if ($('eEst') && E === ed) $('eEst').textContent = '💾 Fotos ' + hechas + ' de ' + nuevas.length + '…';
        });
      });
    }, Promise.resolve());
    var pA = guardaAudios(ed, e, anio);   // 🎙 notas de voz (extras.js)
    return Promise.all([pQ, pN, pA]).then(function () {
      var cambiosOrden = ed.fotos.map(function (f, i) { return f.orden !== i && !f._nueva ? SBC.from('diario_fotos').update({ orden: i }).eq('id', f.id) : null; }).filter(Boolean);
      ed.fotos.forEach(function (f, i) { f.orden = i; });
      return Promise.all(cambiosOrden);
    }).then(function () { return guardada; });
  }).then(function (g) {
    Object.keys(g).forEach(function (k) { e[k] = g[k]; });
    delete e._plano;
    var vieja = D.porId[e.id];
    if (vieja) { Object.keys(g).forEach(function (k) { vieja[k] = g[k]; }); delete vieja._plano; }
    else { D.porId[e.id] = e; D.entradas.push(e); D.todas.push(e); }
    D.fotos[e.id] = ed.fotos.map(function (f) { return { id: f.id, entrada_id: e.id, drive_id: f.drive_id || null, mini: f.mini, nombre: f.nombre, mime: f.mime, ancho: f.ancho, alto: f.alto, orden: f.orden }; });
    apuntaTiempo(D.porId[e.id] || e, true);   // ☀️ el tiempo que hacía (si tiene lugar), sin esperar
    if (!D.fotos[e.id].length) delete D.fotos[e.id];
    D.audios[e.id] = ed.audios.map(function (f) { return { id: f.id, entrada_id: e.id, drive_id: f.drive_id || null, mini: null, nombre: f.nombre, mime: f.mime, ancho: f.ancho, orden: f.orden }; });
    if (!D.audios[e.id].length) delete D.audios[e.id];
    borraBorrador();
    toast('✅ Guardada');
    if (E === ed) { cerrarCapa(); if (!cerrar) leer(e.id); }
    ir(D.vista, true);
    subirPendientes();
  }).catch(function (er) {
    ed.guardando = false;
    if ($('eG')) { $('eG').disabled = false; $('eEst').textContent = '⚠️ No se ha guardado: ' + (er.message || er); }
    toast('⚠️ No se ha guardado. Tu texto sigue aquí; prueba otra vez.', 5000);
  });
}
function aPapelera(id) {
  SBC.from('diario_entradas').update({ borrada: new Date().toISOString() }).eq('id', id).then(function (r) {
    if (r.error) { toast('⚠️ ' + r.error.message); return; }
    var e = D.porId[id]; e.borrada = new Date().toISOString();
    D.entradas = D.entradas.filter(function (x) { return x.id !== id; });
    borraBorrador(); cerrarCapa(); ir(D.vista, true); toast('🗑️ A la papelera (Ajustes › Papelera para recuperarla)', 4000);
  });
}

/* --- borrador por si se cierra la app a medias --- */
var guardaBorrador = debounce(function () {
  if (!E || !$('eX')) return;
  try { localStorage.setItem('diario-borrador', JSON.stringify({ e: Object.assign({}, E.e, { titulo: $('eT').value, texto: $('eX').innerHTML, lugar: $('eL').value }), nueva: E.nueva, cuando: Date.now() })); } catch (er) {}
}, 700);
function borraBorrador() { localStorage.removeItem('diario-borrador'); }
function revisarBorrador() {
  var b; try { b = JSON.parse(localStorage.getItem('diario-borrador') || 'null'); } catch (er) {}
  if (!b || !b.e) return;
  var v = $('vista');
  v.insertAdjacentHTML('afterbegin', '<div class="pend" id="borr">📝 Tienes una entrada sin guardar' + (b.e.titulo ? ': «' + esc(b.e.titulo) + '»' : '') + '.<button class="btn" id="bRec">Recuperar</button><button class="btn sec" id="bTir">Tirar</button></div>');
  $('bRec').onclick = function () {
    borraBorrador(); $('borr').remove();
    if (b.nueva || !D.porId[b.e.id]) editar(null, b.e);
    else { editar(b.e.id); $('eT').value = b.e.titulo || ''; $('eX').innerHTML = limpiaHtml(b.e.texto); $('eL').value = b.e.lugar || ''; E.cambio = true; }
  };
  $('bTir').onclick = function () { borraBorrador(); $('borr').remove(); };
}

/* ===================== Fotos grandes (Drive por el Ayudante) ===================== */
function token() { return SBC.auth.getSession().then(function (r) { var s = r.data && r.data.session; if (!s) throw new Error('Sin sesión'); return s.access_token; }); }
function ayudante(acciones) {
  return token().then(function (tk) {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 120000);
    return fetch(AYUDANTE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: tk, acciones: acciones }), redirect: 'follow', signal: ctl.signal })
      .finally(function () { clearTimeout(t); });
  }).then(function (r) { return r.text(); }).then(function (txt) {
    var j; try { j = JSON.parse(txt); } catch (e) { throw new Error('El Ayudante no responde bien'); }
    if (j.error) throw new Error(j.error);
    var res = j.resultados || [];
    var mal = res.filter(function (x) { return x && x.error; });
    if (mal.length && mal.length === res.length) throw new Error(mal[0].error);
    return res;
  });
}
function aBase64(blob) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = ko; r.readAsDataURL(blob); }); }
var GRANDES = {};
var EN_CAMINO = {};   // la misma foto pedida dos veces a la vez → una sola petición
function cargaGrande(f) {
  if (GRANDES[f.id]) return Promise.resolve(GRANDES[f.id]);
  if (EN_CAMINO[f.id]) return EN_CAMINO[f.id];
  var p = cargaGrande_(f); EN_CAMINO[f.id] = p;
  p.then(function () { delete EN_CAMINO[f.id]; }, function () { delete EN_CAMINO[f.id]; });
  return p;
}
function cargaGrande_(f) {
  if (f._grande) return Promise.resolve(GRANDES[f.id] = URL.createObjectURL(f._grande));
  return pendientes('get', f.id).then(function (p) {
    if (p && p.blob) return (GRANDES[f.id] = URL.createObjectURL(p.blob));
    var did = f.drive_id || (D.fotos[f.entrada_id] || []).filter(function (x) { return x.id === f.id; }).map(function (x) { return x.drive_id; })[0];
    if (!did) return '';
    var clave = location.origin + '/__grande/' + did;
    var cache = window.caches ? caches.open('diario-grandes') : Promise.resolve(null);
    return cache.then(function (c) {
      return (c ? c.match(clave) : Promise.resolve(null)).then(function (hit) {
        if (hit) return hit.blob();
        return ayudante([{ accion: 'diarioVer', drive_id: did }]).then(function (res) {
          var x = res[0]; if (!x || x.error) throw new Error(x ? x.error : 'sin respuesta');
          var bin = atob(x.datos), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          var b = new Blob([arr], { type: x.mime || 'image/jpeg' });
          if (c) c.put(clave, new Response(b, { headers: { 'Content-Type': b.type } }));
          return b;
        });
      });
    }).then(function (b) { return (GRANDES[f.id] = URL.createObjectURL(b)); });
  });
}
var VIS = null;
function abrirVisor(fotos, i, entradaId, conPie) {
  if (!fotos || !fotos.length) return;
  VIS = { fotos: fotos, i: i, e: entradaId };
  var v = $('visor'); v.style.display = '';
  v.innerHTML = '<img id="vImg" alt=""><button class="cerrar">✕</button>' + (fotos.length > 1 ? '<button class="ant">‹</button><button class="sig">›</button>' : '') + '<div class="info" id="vInfo"></div>' + (conPie ? '<div class="vPie" id="vPie"></div>' : '');
  if (conPie) $('vPie').onclick = function (ev) { var b = ev.target.closest('[data-id]'); if (b) { cerrarVisor(); leer(b.dataset.id); } };
  v.querySelector('.cerrar').onclick = cerrarVisor;
  if (fotos.length > 1) { v.querySelector('.ant').onclick = function () { pasoVisor(-1); }; v.querySelector('.sig').onclick = function () { pasoVisor(1); }; }
  v.onclick = function (ev) { if (ev.target === v) cerrarVisor(); };
  var tx = 0, dedos = false; v.ontouchstart = function (ev) { tx = ev.touches[0].clientX; dedos = ev.touches.length > 1; }; v.ontouchend = function (ev) { if (dedos || (VIS && VIS.z && VIS.z.s > 1)) { if (!ev.touches.length) dedos = false; return; } var dx = ev.changedTouches[0].clientX - tx; if (Math.abs(dx) > 60) pasoVisor(dx < 0 ? 1 : -1); };
  zoomVisor($('vImg'));
  pintaVisor();
}
function pintaVisor() {
  var f = VIS.fotos[VIS.i], img = $('vImg'), info = $('vInfo');
  var pie = $('vPie'), ef = f._e && D.porId[f._e];
  if (pie && ef) pie.innerHTML = '<span>' + esc(claveDia(ef.fecha).split('-').reverse().join('/') + (ef.titulo ? ' · ' + ef.titulo : '') + (ef.lugar ? ' · 📍 ' + ef.lugar : '')) + '</span><button class="btn" data-id="' + ef.id + '">📖 Abrir la entrada</button>';
  // Se pinta ya a su tamaño final (la miniatura estirada) y se cambia por la buena en cuanto llega
  var mini = GRANDES[f.id] || fondoDe(f); img.src = mini || '';
  if (f.ancho && f.alto) { var k = Math.min(innerWidth / f.ancho, innerHeight / f.alto); img.style.width = Math.round(f.ancho * k) + 'px'; img.style.height = Math.round(f.alto * k) + 'px'; }
  else { img.style.width = ''; img.style.height = ''; }
  info.textContent = (VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length + ' · ' : '') + 'Cargando la foto grande…';
  if (!mini && f.mini) pideUrls([f.mini]).then(function () { if (VIS && VIS.fotos[VIS.i] === f && !img.dataset.g) img.src = URLS[f.mini] || ''; });
  img.dataset.g = ''; if (VIS.z) VIS.z.poner(1, 0, 0);
  var yo = f, esVid = /^video\//.test(f.mime || '');
  var vv = $('visor').querySelector('video'); if (vv) vv.remove();
  var vf = $('visor').querySelector('.vDrive'); if (vf) vf.remove();
  img.style.display = esVid ? 'none' : '';
  var did = f.drive_id || (D.fotos[f.entrada_id] || []).filter(function (x) { return x.id === f.id; }).map(function (x) { return x.drive_id; })[0];
  if (esVid && did) {   // 🎬 ya está en Drive: se ve con el reproductor de Drive (empieza a verse sin bajarlo entero)
    $('visor').insertAdjacentHTML('beforeend', '<div class="vDrive"><iframe src="https://drive.google.com/file/d/' + encodeURIComponent(did) + '/preview" allow="autoplay; fullscreen" allowfullscreen></iframe>' +
      '<a href="https://drive.google.com/file/d/' + encodeURIComponent(did) + '/view" target="_blank" rel="noopener">¿No se ve? Ábrelo en Google Drive ↗</a></div>');
    info.textContent = VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length : '';
    return;
  }
  if (esVid) info.textContent = (VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length + ' · ' : '') + 'Cargando el vídeo…';
  cargaGrande(f).then(function (u) {
    if (!VIS || VIS.fotos[VIS.i] !== yo) return;
    if (u && esVid) { var v = document.createElement('video'); v.src = u; v.controls = true; v.autoplay = true; v.style.cssText = 'max-width:100vw;max-height:100vh'; $('visor').insertBefore(v, info); info.textContent = VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length : ''; return; }
    if (u) { img.src = u; img.dataset.g = '1'; info.textContent = VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length : ''; precargaVecinas(); }
    else info.textContent = (VIS.fotos.length > 1 ? (VIS.i + 1) + ' / ' + VIS.fotos.length + ' · ' : '') + 'Solo miniatura';
  }).catch(function (er) { if (VIS && VIS.fotos[VIS.i] === yo) info.textContent = 'No he podido traer la foto grande de Drive: ' + (er.message || er); });
}
/* 🔍 Zoom en el visor: rueda del ratón, doble clic / doble toque, pellizcar con dos dedos y arrastrar para moverse */
function zoomVisor(img) {
  var z = VIS.z = { s: 1, x: 0, y: 0 };
  var info = function () { var el = $('vInfo'); if (!el) return; if (z.s > 1) el.dataset.z = Math.round(z.s * 100) + ' %'; else delete el.dataset.z; };
  z.poner = function (s, x, y) {
    s = Math.max(1, Math.min(8, s));
    if (s === 1) { x = 0; y = 0; }
    else { var mx = img.offsetWidth * (s - 1) / 2, my = img.offsetHeight * (s - 1) / 2; x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); }
    z.s = s; z.x = x; z.y = y;
    img.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
    img.style.cursor = s > 1 ? 'grab' : 'zoom-in';
    var v = $('visor'); if (v) v.classList.toggle('conZoom', s > 1);
    info();
  };
  // zoom hacia el punto (cx, cy) de la pantalla
  function hacia(s2, cx, cy) {
    var r = img.getBoundingClientRect(), ox = r.left + r.width / 2, oy = r.top + r.height / 2, k = Math.max(1, Math.min(8, s2)) / z.s;
    z.poner(z.s * k, z.x - (cx - ox) * (k - 1), z.y - (cy - oy) * (k - 1));
  }
  img.style.transition = 'transform .12s'; img.style.cursor = 'zoom-in'; img.draggable = false;
  img.addEventListener('wheel', function (ev) { ev.preventDefault(); hacia(z.s * (ev.deltaY < 0 ? 1.25 : 0.8), ev.clientX, ev.clientY); }, { passive: false });
  img.addEventListener('dblclick', function (ev) { if (z.s > 1) z.poner(1); else hacia(2.5, ev.clientX, ev.clientY); });
  var arr = null;
  img.addEventListener('mousedown', function (ev) { if (z.s <= 1) return; ev.preventDefault(); arr = { x: ev.clientX - z.x, y: ev.clientY - z.y }; img.style.transition = 'none'; img.style.cursor = 'grabbing'; });
  window.addEventListener('mousemove', function (ev) { if (arr && VIS) z.poner(z.s, ev.clientX - arr.x, ev.clientY - arr.y); });
  window.addEventListener('mouseup', function () { if (arr) { arr = null; img.style.transition = 'transform .12s'; img.style.cursor = z.s > 1 ? 'grab' : 'zoom-in'; } });
  // táctil
  var t = null, ultimoToque = 0;
  function dist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
  img.addEventListener('touchstart', function (ev) {
    img.style.transition = 'none';
    if (ev.touches.length === 2) { var a = ev.touches[0], b = ev.touches[1]; t = { d: dist(a, b), s: z.s, cx: (a.clientX + b.clientX) / 2, cy: (a.clientY + b.clientY) / 2, x: z.x, y: z.y }; }
    else if (ev.touches.length === 1) {
      var ahora = Date.now(), p = ev.touches[0];
      if (ahora - ultimoToque < 300) { img.style.transition = 'transform .12s'; if (z.s > 1) z.poner(1); else hacia(2.5, p.clientX, p.clientY); ultimoToque = 0; t = null; ev.preventDefault(); return; }
      ultimoToque = ahora;
      t = z.s > 1 ? { px: p.clientX - z.x, py: p.clientY - z.y } : null;
    }
  }, { passive: false });
  img.addEventListener('touchmove', function (ev) {
    if (!t) return;
    if (ev.touches.length === 2 && t.d) {
      ev.preventDefault();
      var a = ev.touches[0], b = ev.touches[1], s2 = Math.max(1, Math.min(8, t.s * dist(a, b) / t.d)), cx = (a.clientX + b.clientX) / 2, cy = (a.clientY + b.clientY) / 2;
      var k = s2 / t.s; z.poner(s2, t.x * k + (cx - t.cx), t.y * k + (cy - t.cy));
    } else if (ev.touches.length === 1 && t.px != null) { ev.preventDefault(); var p = ev.touches[0]; z.poner(z.s, p.clientX - t.px, p.clientY - t.py); }
  }, { passive: false });
  img.addEventListener('touchend', function (ev) { if (!ev.touches.length) { t = null; img.style.transition = 'transform .12s'; } else if (ev.touches.length === 1 && z.s > 1) { var p = ev.touches[0]; t = { px: p.clientX - z.x, py: p.clientY - z.y }; } });
}
/* Mientras miras una foto, trae ya la siguiente y la anterior para que pasen al momento */
function precargaVecinas() {
  if (!VIS || VIS.fotos.length < 2) return;
  var n = VIS.fotos.length, sig = VIS.fotos[(VIS.i + 1) % n], ant = VIS.fotos[(VIS.i - 1 + n) % n];
  [sig, ant].filter(function (f) { return f && !GRANDES[f.id] && !/^video/.test(f.mime || ''); }).reduce(function (p, f) { return p.then(function () { return cargaGrande(f).catch(function () {}); }); }, Promise.resolve());
}
/* En el PC, al pasar el ratón por encima de una foto se empieza a traer la grande (así al pinchar ya está) */
var PRECARGA_T = null;
document.addEventListener('mouseover', function (ev) {
  var el = ev.target.closest && ev.target.closest('.ent .mini, .galeria .g, .fotosL [data-fid]');
  clearTimeout(PRECARGA_T); if (!el) return;
  PRECARGA_T = setTimeout(function () {
    var ent = el.closest('.ent'), eid = ent ? ent.dataset.id : el.dataset.e, fs = eid ? D.fotos[eid] || [] : [];
    var f = fs.filter(function (x) { return x.id === el.dataset.fid; })[0] || fs[0];
    if (!f && E) f = (E.fotos || []).filter(function (x) { return x.id === el.dataset.fid; })[0];
    if (f && !GRANDES[f.id] && !/^video/.test(f.mime || '')) cargaGrande(f).catch(function () {});
  }, 250);
});
function pasoVisor(n) { if (!VIS) return; VIS.i = (VIS.i + n + VIS.fotos.length) % VIS.fotos.length; pintaVisor(); }
function cerrarVisor() { $('visor').style.display = 'none'; $('visor').innerHTML = ''; VIS = null; }

/* --- cola de fotos que esperan a subir a Drive (IndexedDB de este aparato) --- */
var IDB = null;
function idb() {
  if (IDB) return IDB;
  return (IDB = new Promise(function (ok, ko) {
    var r = indexedDB.open('mi-diario', 1);
    r.onupgradeneeded = function () { r.result.createObjectStore('pend', { keyPath: 'foto_id' }); };
    r.onsuccess = function () { ok(r.result); }; r.onerror = function () { ko(r.error); };
  }));
}
function pendientes(op, x) {
  return idb().then(function (db) {
    return new Promise(function (ok, ko) {
      var tx = db.transaction('pend', op === 'get' || op === 'all' || op === 'count' ? 'readonly' : 'readwrite'), st = tx.objectStore('pend'), rq;
      if (op === 'put') rq = st.put(x); else if (op === 'get') rq = st.get(x); else if (op === 'delete') rq = st.delete(x); else if (op === 'count') rq = st.count(); else rq = st.getAll();
      rq.onsuccess = function () { ok(rq.result); }; rq.onerror = function () { ko(rq.error); };
    });
  }).catch(function () { return op === 'count' ? 0 : op === 'all' ? [] : null; });
}
function contarPendientes() { return pendientes('count'); }
var SUBIENDO = false;
function subirPendientes(aviso) {
  if (SUBIENDO || !navigator.onLine) return;
  SUBIENDO = true;
  pendientes('all').then(function (ls) {
    if (!ls.length) { SUBIENDO = false; return; }
    var bien = 0, err = '';
    return ls.reduce(function (p, x) {
      return p.then(function () {
        if (err) return;
        var grande = /^video/.test(x.mime || '') || (x.blob && x.blob.size > 15 * 1024 * 1024);
        return (grande ? subeVideo(x) : aBase64(x.blob).then(function (b64) {
          return ayudante([{ accion: 'diarioSubir', id: x.foto_id, nombre: x.nombre || (x.foto_id + '.jpg'), mime: x.mime || 'image/jpeg', anio: x.anio, datos: b64 }]);
        })).then(function (res) {
          var did = res[0] && res[0].drive_id; if (!did) throw new Error((res[0] && res[0].error) || 'sin id de Drive');
          return SBC.from('diario_fotos').update({ drive_id: did }).eq('id', x.foto_id).then(function (u) {
            if (u.error) throw new Error(u.error.message);
            [D.fotos, D.audios || {}].forEach(function (M) { Object.keys(M).forEach(function (k) { M[k].forEach(function (f) { if (f.id === x.foto_id) f.drive_id = did; }); }); });
            bien++;
            return pendientes('delete', x.foto_id);
          });
        }).catch(function (er) { err = er.message || String(er); });
      });
    }, Promise.resolve()).then(function () {
      SUBIENDO = false;
      var b = $('pendB');
      if (err) { if (aviso) toast('⚠️ Drive: ' + err, 6000); console.warn('Fotos a Drive:', err); }
      else if (b) b.remove();
      if (bien && aviso) toast('☁️ ' + bien + (bien === 1 ? ' foto subida' : ' fotos subidas') + ' a tu Drive');
    });
  }).catch(function () { SUBIENDO = false; });
}

/* 🎬 Vídeos sin miniatura (los de Diarium): se la pido a Drive y la guardo, una vez */
var MINI_PEDIDA = {};
function miniVideos(e, fs) {
  fs.filter(function (f) { return /^video/.test(f.mime || '') && !f.mini && f.drive_id && !MINI_PEDIDA[f.id]; }).reduce(function (p, f) {
    MINI_PEDIDA[f.id] = 1;
    return p.then(function () {
      return ayudante([{ accion: 'diarioMiniVideo', drive_id: f.drive_id }]).then(function (r) {
        var y = r[0]; if (!y || !y.datos) return;
        var bin = atob(y.datos), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return cargaImagen(new Blob([arr], { type: y.mime || 'image/png' })).then(function (img) { return aJpeg(img, 360, 0.75); }).then(function (m) {
          var ruta = new Date(e.fecha).getFullYear() + '/' + e.id + '/' + f.id + '.jpg';
          return SBC.storage.from(BUCKET).upload(ruta, m.blob, { contentType: 'image/jpeg', upsert: true }).then(function (u) {
            if (u.error) throw new Error(u.error.message);
            return SBC.from('diario_fotos').update({ mini: ruta }).eq('id', f.id);
          }).then(function (x) {
            if (x.error) throw new Error(x.error.message);
            f.mini = ruta; MINI_LOCAL[f.id] = URL.createObjectURL(m.blob);
            document.querySelectorAll('[data-fid="' + f.id + '"]').forEach(function (el) { el.dataset.mini = ruta; pintaFondo(el); });
          });
        });
      }).catch(function (er) { console.warn('Miniatura del vídeo:', er.message || er); });
    });
  }, Promise.resolve());
}

/* 🎬 Sube un vídeo a Drive por trozos de 8 MB, con barra de avance. Si se corta (o cierras la app), sigue donde iba. */
var TROZO = 8 * 1024 * 1024;
function subeVideo(x) {
  var clave = 'diario-subida-' + x.foto_id, total = x.blob.size, mb = function (n) { return (n / 1048576).toLocaleString('es-ES', { maximumFractionDigits: total < 10485760 ? 1 : 0 }); };
  var ses; try { ses = JSON.parse(localStorage.getItem(clave) || 'null'); } catch (e) { ses = null; }
  function barra(n) {
    var b = $('subeVid'); if (!b) { document.body.insertAdjacentHTML('beforeend', '<div id="subeVid" class="subeVid"><span></span><i><b></b></i></div>'); b = $('subeVid'); }
    var pc = Math.floor(n * 100 / total); b.querySelector('span').textContent = '🎬 Subiendo «' + (x.nombre || 'vídeo') + '» a tu Drive: ' + pc + ' % (' + mb(n) + ' de ' + mb(total) + ' MB)';
    b.querySelector('b').style.width = pc + '%';
  }
  function quita() { var b = $('subeVid'); if (b) b.remove(); }
  function empieza() {
    return ayudante([{ accion: 'diarioVideoIniciar', nombre: x.nombre || 'video.mp4', mime: x.mime || 'video/mp4', tam: total, anio: x.anio }]).then(function (r) {
      if (!r[0] || !r[0].url) throw new Error((r[0] && r[0].error) || 'Drive no deja subir el vídeo');
      ses = { url: r[0].url }; localStorage.setItem(clave, JSON.stringify(ses)); return 0;
    });
  }
  function cuanto() {   // pregunta a Drive cuánto tiene ya
    return ayudante([{ accion: 'diarioVideoTrozo', url: ses.url, total: total }]).then(function (r) {
      var y = r[0] || {}; if (y.caducada) return empieza(); if (y.hecho) return { fin: y.drive_id }; return y.recibido || 0;
    });
  }
  function trozo(desde, intentos) {
    if (desde && desde.fin) return Promise.resolve(desde.fin);
    barra(desde);
    var parte = x.blob.slice(desde, Math.min(total, desde + TROZO));
    return aBase64(parte).then(function (b64) {
      return ayudante([{ accion: 'diarioVideoTrozo', url: ses.url, desde: desde, total: total, mime: x.mime, datos: b64 }]);
    }).then(function (r) {
      var y = r[0] || {}; if (y.error) throw new Error(y.error);
      if (y.hecho) return y.drive_id;
      if (y.caducada) return empieza().then(function (d) { return trozo(d, 0); });
      return trozo(y.recibido != null ? y.recibido : desde + parte.size, 0);
    }, function (er) {
      if (intentos >= 3) throw er;
      return new Promise(function (ok) { setTimeout(ok, 3000 * (intentos + 1)); }).then(cuanto).then(function (d) { return trozo(d, intentos + 1); });
    });
  }
  return (ses && ses.url ? cuanto().catch(empieza) : empieza()).then(function (d) { return trozo(d, 0); }).then(function (did) {
    localStorage.removeItem(clave); quita(); return [{ drive_id: did }];
  }, function (er) { quita(); throw er; });
}

/* ===================== Candado ===================== */
function hashPin(pin, sal) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(sal + '|' + pin)).then(function (b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
}
function pedirCandado(abrir) {
  var pin = D.config.pin;
  if (!pin || !pin.hash) { abrir(); return; }
  var c = $('candado'); c.style.display = '';
  c.innerHTML = '<div class="logoG">📔</div><h1>Mi Diario</h1><form id="fPin"><label for="iPin">Contraseña</label><input id="iPin" type="password" autocomplete="current-password" inputmode="' + (/^\d+$/.test(pin.tipo || '') ? 'numeric' : 'text') + '"><button>🔓 Desbloquear diario</button><div class="err" id="pinErr"></div></form>';
  var i = $('iPin'); setTimeout(function () { i.focus(); }, 50);
  $('fPin').onsubmit = function (ev) {
    ev.preventDefault();
    hashPin(i.value, pin.sal).then(function (h) {
      if (h === pin.hash) { c.style.display = 'none'; c.innerHTML = ''; abrir(); }
      else { $('pinErr').textContent = 'Contraseña incorrecta'; i.value = ''; i.focus(); }
    });
  };
}

/* ===================== Ajustes ===================== */
function vAjustes() {
  var v = $('vista'), pl = D.config.plantillas || [], borr = (D.todas || []).filter(function (e) { return e.borrada; });
  v.innerHTML =
    '<div class="panel"><h3>📚 Diarios</h3><p>Puedes tener varios (por ejemplo «Personal», «Viajes», «Hijos»). Arriba eliges cuál ver.</p><div id="aDiarios"></div>' +
    '<div class="fila"><input type="text" id="aDIc" value="📔" style="width:52px;text-align:center"><input type="text" id="aDNom" placeholder="Nombre del diario nuevo"><button class="btn" id="aDAdd">＋ Añadir</button></div></div>' +
    '<div class="panel"><h3>🔒 Contraseña</h3><p>' + (D.config.pin ? 'El diario pide contraseña al abrirlo y al volver tras ' + (D.config.bloqueo_min == null ? 5 : D.config.bloqueo_min) + ' min sin usarlo.' : 'Ahora no pide contraseña.') +
    ' Es un candado de la app: quien entre con tu cuenta de Google en Supabase sigue pudiendo ver los datos.</p>' +
    '<div class="fila"><input type="password" id="aPin1" placeholder="Contraseña nueva"><input type="password" id="aPin2" placeholder="Repítela"><button class="btn" id="aPinG">Guardar</button>' + (D.config.pin ? '<button class="btn mal" id="aPinQ">Quitar</button>' : '') + '</div>' +
    '<div class="fila">Bloquear tras <input type="number" id="aMin" min="0" max="120" style="width:70px" value="' + (D.config.bloqueo_min == null ? 5 : D.config.bloqueo_min) + '"> minutos sin usarla</div></div>' +
    '<div class="panel"><h3>📋 Plantillas</h3><p>Textos que puedes meter de un toque al escribir (botón 📋 del editor). Ej.: «Tres cosas buenas de hoy».</p><div id="aPl"></div><button class="btn sec" id="aPlAdd">＋ Nueva plantilla</button></div>' +
    '<div class="panel"><h3>🖼️ Fotos</h3><p>Las originales se guardan en tu Google Drive (carpeta «Mi Diario › Fotos › año»), y aquí solo una miniatura.</p>' +
    '<label class="fila"><input type="checkbox" id="aOrig"' + (D.config.fotos_original ? ' checked' : '') + '> Guardar las fotos tal cual (si no, las grandes se reducen a 2560 px, que se ven igual de bien y ocupan mucho menos)</label>' +
    '<div class="fila"><button class="btn sec" id="aProbar">Probar la conexión con Drive</button><span id="aProbarR"></span></div></div>' +
    '<div class="panel"><h3>🗑️ Papelera (' + borr.length + ')</h3>' + (borr.length ? '<div id="aPap"></div>' : '<p>Vacía.</p>') + '</div>' +
    '<div class="panel"><h3>📥 Importar de Diarium</h3><div id="aImp"></div></div>' +
    '<div id="aExtra"></div>' +
    '<div class="panel" id="aRepP" style="display:none"><h3>🧹 Fotos repetidas</h3><div id="aRep"></div></div>' +
    '<div class="panel"><h3>💾 Copia</h3><p>Descarga todas tus entradas en un archivo (sin las fotos, que ya están en tu Drive).</p><button class="btn sec" id="aExp">Descargar copia (.json)</button></div>' +
    '<div class="panel"><h3>👤 Sesión</h3><div class="fila"><button class="btn sec" id="aSalir">Cerrar sesión</button></div></div>';
  // diarios
  function pintaD() {
    $('aDiarios').innerHTML = D.diarios.map(function (d) {
      var n = D.entradas.filter(function (e) { return e.diario_id === d.id; }).length;
      return '<div class="fila" data-id="' + d.id + '"><input type="text" class="dIc" value="' + esc(d.icono || '📔') + '" style="width:52px;text-align:center"><input type="text" class="dNom" value="' + esc(d.nombre) + '"><small style="color:var(--suave)">' + n + ' entradas</small>' +
        (n || D.diarios.length < 2 ? '' : '<button class="btn mal dBor">Quitar</button>') + '</div>';
    }).join('');
    $('aDiarios').querySelectorAll('[data-id]').forEach(function (fila) {
      var d = diarioDe(fila.dataset.id);
      fila.querySelectorAll('input').forEach(function (inp) {
        inp.onchange = function () {
          d.icono = fila.querySelector('.dIc').value.trim() || '📔'; d.nombre = fila.querySelector('.dNom').value.trim() || d.nombre;
          SBC.from('diario_diarios').update({ icono: d.icono, nombre: d.nombre }).eq('id', d.id).then(function (r) { toast(r.error ? '⚠️ ' + r.error.message : '✅ Guardado'); pintaSelDiario(); });
        };
      });
      var b = fila.querySelector('.dBor');
      if (b) b.onclick = function () { SBC.from('diario_diarios').delete().eq('id', d.id).then(function (r) { if (r.error) { toast('⚠️ ' + r.error.message); return; } D.diarios = D.diarios.filter(function (x) { return x !== d; }); if (D.diario === d.id) D.diario = ''; pintaSelDiario(); pintaD(); }); };
    });
  }
  pintaD();
  $('aDAdd').onclick = function () {
    var nom = $('aDNom').value.trim(); if (!nom) { $('aDNom').focus(); return; }
    var d = { id: uuid(), nombre: nom, icono: $('aDIc').value.trim() || '📔', orden: D.diarios.length };
    SBC.from('diario_diarios').insert(d).then(function (r) { if (r.error) { toast('⚠️ ' + r.error.message); return; } D.diarios.push(d); $('aDNom').value = ''; pintaSelDiario(); pintaD(); toast('✅ Diario añadido'); });
  };
  // contraseña
  $('aPinG').onclick = function () {
    var a = $('aPin1').value, b = $('aPin2').value;
    if (a.length < 4) { toast('Mínimo 4 caracteres'); return; }
    if (a !== b) { toast('No coinciden'); return; }
    var sal = uuid();
    hashPin(a, sal).then(function (h) { return ponConfig('pin', { sal: sal, hash: h, tipo: /^\d+$/.test(a) ? '1' : 'a' }); }).then(function () { toast('🔒 Contraseña puesta'); ir('ajustes', true); });
  };
  if ($('aPinQ')) $('aPinQ').onclick = function () { if (confirm('¿Quitar la contraseña?')) SBC.from('diario_config').delete().eq('clave', 'pin').then(function () { delete D.config.pin; toast('🔓 Sin contraseña'); ir('ajustes', true); }); };
  $('aMin').onchange = function () { ponConfig('bloqueo_min', Math.max(0, +this.value || 0)); toast('✅ Guardado'); };
  // plantillas
  function pintaPl() {
    $('aPl').innerHTML = pl.map(function (p, i) {
      return '<div class="fila" data-i="' + i + '" style="align-items:flex-start;border-bottom:1px solid var(--borde);padding-bottom:8px"><div style="flex:1;display:flex;flex-direction:column;gap:6px">' +
        '<input type="text" class="pN" placeholder="Nombre" value="' + esc(p.nombre) + '"><input type="text" class="pT" placeholder="Título (opcional)" value="' + esc(p.titulo || '') + '">' +
        '<textarea class="pX" rows="4" placeholder="Texto (una línea por párrafo)">' + esc(htmlATexto(p.texto)) + '</textarea></div><button class="btn mal pB">✕</button></div>';
    }).join('');
    $('aPl').querySelectorAll('[data-i]').forEach(function (f) {
      var p = pl[+f.dataset.i];
      f.querySelectorAll('input,textarea').forEach(function (x) { x.onchange = function () { p.nombre = f.querySelector('.pN').value.trim() || 'Plantilla'; p.titulo = f.querySelector('.pT').value.trim(); p.texto = textoAHtml(f.querySelector('.pX').value); ponConfig('plantillas', pl); toast('✅ Plantilla guardada'); }; });
      f.querySelector('.pB').onclick = function () { pl.splice(+f.dataset.i, 1); ponConfig('plantillas', pl); pintaPl(); };
    });
  }
  pintaPl();
  $('aPlAdd').onclick = function () { pl.push({ nombre: 'Tres cosas buenas de hoy', titulo: '', texto: textoAHtml('1. \n2. \n3. ') }); ponConfig('plantillas', pl); pintaPl(); };
  // fotos
  $('aOrig').onchange = function () { ponConfig('fotos_original', this.checked); toast('✅ Guardado'); };
  $('aProbar').onclick = function () {
    $('aProbarR').textContent = '⏳ Preguntando al Ayudante…';
    ayudante([{ accion: 'diarioHola' }]).then(function (r) {
      var x = r[0] || {};
      $('aProbarR').innerHTML = x.ok ? '✅ Funciona. <a href="' + esc(x.carpeta) + '" target="_blank" rel="noopener">Abrir la carpeta en Drive</a>' : '⚠️ ' + esc(x.error || 'respuesta rara');
    }, function (er) {
      var m = er.message || String(er);
      $('aProbarR').textContent = /No sé hacer/.test(m) ? '⚠️ Al Ayudante le falta Diario.gs (o no has actualizado la implementación)' : '⚠️ ' + m;
    });
  };
  // papelera
  if (borr.length) {
    $('aPap').innerHTML = borr.sort(function (a, b) { return a.borrada < b.borrada ? 1 : -1; }).map(function (e) {
      return '<div class="fila" data-id="' + e.id + '"><span style="flex:1">' + claveDia(e.fecha).split('-').reverse().join('/') + ' · ' + esc(e.titulo || plano(e).slice(0, 60) || '(sin título)') + '</span><button class="btn sec pR">Recuperar</button><button class="btn mal pD">Borrar del todo</button></div>';
    }).join('');
    $('aPap').querySelectorAll('[data-id]').forEach(function (f) {
      var id = f.dataset.id;
      f.querySelector('.pR').onclick = function () { SBC.from('diario_entradas').update({ borrada: null }).eq('id', id).then(function (r) { if (r.error) return toast('⚠️ ' + r.error.message); var e = D.porId[id]; e.borrada = null; D.entradas.push(e); toast('✅ Recuperada'); ir('ajustes', true); }); };
      f.querySelector('.pD').onclick = function () {
        if (!confirm('¿Borrar del todo esta entrada y sus fotos? No se puede deshacer.')) return;
        var fs = D.fotos[id] || [];
        SBC.from('diario_entradas').delete().eq('id', id).then(function (r) {
          if (r.error) return toast('⚠️ ' + r.error.message);
          var rutas = fs.map(function (x) { return x.mini; }).filter(Boolean); if (rutas.length) SBC.storage.from(BUCKET).remove(rutas);
          var ds = fs.filter(function (x) { return x.drive_id; }).map(function (x) { return { accion: 'papelera', file_id: x.drive_id }; }); if (ds.length) ayudante(ds).catch(function () {});
          delete D.fotos[id]; delete D.porId[id]; D.todas = D.todas.filter(function (x) { return x.id !== id; });
          toast('Borrada'); ir('ajustes', true);
        });
      };
    });
  }
  panelImportar($('aImp'));
  panelRepetidas();
  panelesExtra();
  $('aExp').onclick = function () {
    var datos = { exportado: new Date().toISOString(), diarios: D.diarios, entradas: D.entradas.map(function (e) { var c = Object.assign({}, e); delete c._plano; delete c._planoDe; c.fotos = (D.fotos[e.id] || []).map(function (f) { return { drive_id: f.drive_id, nombre: f.nombre }; }); return c; }) };
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 1)], { type: 'application/json' }));
    a.download = 'mi-diario-' + claveDia(new Date()) + '.json'; a.click();
  };
  $('aSalir').onclick = function () { SBC.auth.signOut(); };
}
function htmlATexto(h) { var d = document.createElement('div'); d.innerHTML = String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|h\d)>/gi, '\n'); return (d.textContent || '').replace(/\n+$/, ''); }
function textoAHtml(t) { return String(t || '').split('\n').map(function (l) { return '<div>' + (esc(l) || '<br>') + '</div>'; }).join(''); }

/* ===================== 📥 Importar de Diarium (exportación .zip en JSON) =====================
   El .zip trae un Diarium_AAAA-MM-DD_hhmmss.json por entrada ([{date, heading, html, location, tags, weather, rating, attachments}])
   y las fotos en media/<entrada>/… sin comprimir. Se lee aquí mismo, a trozos (no se sube el .zip a ningún sitio).
   Se puede parar y volver a empezar: lo ya traído se salta (entradas por origen_id, fotos por nombre). */
function zipAbrir(file) {
  function u16(v, o) { return v.getUint16(o, true); } function u32(v, o) { return v.getUint32(o, true); }
  var cola = Math.min(file.size, 70000);
  return file.slice(file.size - cola).arrayBuffer().then(function (b) {
    var v = new DataView(b), p = -1;
    for (var i = b.byteLength - 22; i >= 0; i--) if (u32(v, i) === 0x06054b50) { p = i; break; }
    if (p < 0) throw new Error('No parece un .zip');
    var n = u16(v, p + 10), tam = u32(v, p + 12), ini = u32(v, p + 16);
    if (ini === 0xFFFFFFFF || n === 0xFFFF) throw new Error('Zip demasiado grande (ZIP64): descomprímelo y vuelve a comprimirlo');
    return file.slice(ini, ini + tam).arrayBuffer().then(function (cd) {
      var w = new DataView(cd), q = 0, out = {}, utf = new TextDecoder('utf-8'), lat = new TextDecoder('windows-1252');
      for (var k = 0; k < n; k++) {
        if (u32(w, q) !== 0x02014b50) throw new Error('Zip dañado');
        var fl = u16(w, q + 8), met = u16(w, q + 10), comp = u32(w, q + 20), nl = u16(w, q + 28), el = u16(w, q + 30), cl = u16(w, q + 32), off = u32(w, q + 42);
        var nom = ((fl & 0x800) ? utf : lat).decode(new Uint8Array(cd, q + 46, nl));
        out[nom] = { met: met, comp: comp, off: off };
        q += 46 + nl + el + cl;
      }
      return out;
    });
  });
}
function zipLeer(file, e, tipo) {
  return file.slice(e.off, e.off + 30).arrayBuffer().then(function (b) {
    var v = new DataView(b), ini = e.off + 30 + v.getUint16(26, true) + v.getUint16(28, true);
    var trozo = file.slice(ini, ini + e.comp, tipo || '');
    if (e.met === 0) return trozo;
    if (e.met !== 8) throw new Error('Compresión no soportada');
    return new Response(trozo.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob().then(function (x) { return tipo ? new Blob([x], { type: tipo }) : x; });
  });
}
function fechaDiarium(s) {   // "2004-06-13T17:46:24.1868423" en hora de aquí
  var m = String(s).match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/);
  if (!m) return new Date().toISOString();
  var d = new Date(2000, +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)); d.setFullYear(+m[1]);
  return d.toISOString();
}
function mimeDe(n) { var x = (n.split('.').pop() || '').toLowerCase(); return { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime' }[x] || 'application/octet-stream'; }
var IMP = null;
var IMPORTANDO = false;
function panelImportar(cont) {
  if (IMPORTANDO) { cont.innerHTML = '<p>⏳ Hay una importación en marcha en esta pestaña. Mira su avance arriba del todo o espera a que termine.</p>'; return; }
  cont.innerHTML = '<p>Elige el .zip que sacaste de Diarium (Exportar › JSON, con los adjuntos). Se lee en este aparato: las entradas van al diario, las fotos originales a tu Drive y aquí una miniatura. Si se corta, vuelve a elegirlo y sigue donde se quedó.</p>' +
    '<div class="fila"><input type="file" id="impF" accept=".zip,application/zip"></div><div id="impR"></div>';
  var otra = +localStorage.getItem('diario-importando') || 0;
  if (otra && Date.now() - otra < 120000) cont.insertAdjacentHTML('afterbegin', '<div class="pend">⚠️ Parece que otra pestaña está importando ahora mismo. No lances otra a la vez: saldrían fotos repetidas.</div>');
  $('impF').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var r = $('impR'); r.innerHTML = '<p>⏳ Leyendo el zip…</p>';
    zipAbrir(f).then(function (ents) {
      var jsons = Object.keys(ents).filter(function (n) { return /\.json$/i.test(n); });
      var lista = [], i = 0;
      function sigue() {
        var lote = jsons.slice(i, i + 50); i += 50;
        return Promise.all(lote.map(function (n) { return zipLeer(f, ents[n]).then(function (b) { return b.text(); }).then(function (t) { var j = JSON.parse(t); (Array.isArray(j) ? j : [j]).forEach(function (x, k) { lista.push({ origen_id: n + (k ? '#' + k : ''), d: x }); }); }); }))
          .then(function () { r.innerHTML = '<p>⏳ Leyendo entradas… ' + Math.min(i, jsons.length) + ' de ' + jsons.length + '</p>'; return i < jsons.length ? sigue() : null; });
      }
      return sigue().then(function () {
        var ya = {}; D.todas.forEach(function (e) { if (e.origen === 'diarium') ya[e.origen_id] = e; });
        var nuevas = lista.filter(function (x) { return !ya[x.origen_id]; });
        var adj = 0, faltan = 0, vid = 0;
        lista.forEach(function (x) { (x.d.attachments || []).forEach(function (a) { adj++; if (!ents[a]) faltan++; if (/^video/.test(mimeDe(a))) vid++; }); });
        IMP = { file: f, ents: ents, lista: lista, ya: ya };
        r.innerHTML = '<p><b>' + lista.length.toLocaleString('es-ES') + '</b> entradas (' + (lista.length - nuevas.length).toLocaleString('es-ES') + ' ya traídas) · <b>' + adj.toLocaleString('es-ES') + '</b> adjuntos' + (vid ? ' (' + vid + ' vídeos)' : '') + (faltan ? ' · ⚠️ ' + faltan + ' no están en el zip' : '') + '</p>' +
          (D.diarios.length > 1 ? '<div class="fila">Al diario: <select id="impD">' + D.diarios.map(function (d) { return '<option value="' + d.id + '">' + esc((d.icono || '') + ' ' + d.nombre) + '</option>'; }).join('') + '</select></div>' : '') +
          '<div class="fila"><button class="btn" id="impGo">📥 Importar</button><span style="color:var(--suave);font-size:13px">Deja esta pestaña abierta. Con miles de fotos tarda un rato (unos 20-40 min).</span></div><div id="impP"></div>';
        $('impGo').onclick = function () { this.disabled = true; importar($('impD') ? $('impD').value : (D.diarios[0] && D.diarios[0].id)); };
      });
    }).catch(function (e) { r.innerHTML = '<p>⚠️ ' + esc(e.message || e) + '</p>'; });
  };
}
function importar(diarioId) {
  if (IMPORTANDO) { toast('Ya hay una importación en marcha'); return; }
  IMPORTANDO = true;
  try { localStorage.setItem('diario-importando', String(Date.now())); } catch (e) {}
  var I = IMP, P = $('impP'), parar = false, lock = null;
  try { navigator.wakeLock && navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {}); } catch (e) {}
  P.innerHTML = '<div style="background:var(--borde);border-radius:6px;height:10px;margin:10px 0"><div id="impB" style="background:var(--pri);height:10px;border-radius:6px;width:0"></div></div><p id="impT">Empezando…</p><button class="btn sec" id="impStop">⏸ Parar</button>';
  $('impStop').onclick = function () { parar = true; this.disabled = true; $('impT').textContent = 'Parando al terminar el trozo que está en marcha…'; };
  function txt(t, frac) { if ($('impT')) $('impT').textContent = t; if (frac != null && $('impB')) $('impB').style.width = Math.round(frac * 100) + '%'; }
  // 1) entradas
  var nuevas = I.lista.filter(function (x) { return !I.ya[x.origen_id]; }).map(function (x) {
    var d = x.d, texto = limpiaHtml(d.html || '');
    if (texto.replace(/<[^>]+>|&nbsp;|\s/g, '') === '') texto = '';
    if (d.weather) texto += '<div>🌡️ ' + esc(d.weather) + '</div>';
    var loc = Array.isArray(d.location) && d.location.length === 2 ? d.location : null, f = fechaDiarium(d.date);
    return { id: uuid(), diario_id: diarioId, fecha: f, titulo: String(d.heading || '').trim(), texto: texto, etiquetas: (d.tags || []).map(String), lugar: '', lat: loc ? +loc[0] : null, lng: loc ? +loc[1] : null,
      animo: null, favorita: Number(d.rating) >= 5, origen: 'diarium', origen_id: x.origen_id, creada: f, editada: new Date().toISOString() };
  });
  var hechas = 0;
  function lotesEntradas() {
    if (!nuevas.length) return Promise.resolve();
    var lote = nuevas.splice(0, 200);
    return SBC.from('diario_entradas').insert(lote).then(function (r) {
      if (r.error) throw new Error('Entradas: ' + r.error.message);
      lote.forEach(function (e) { D.todas.push(e); D.entradas.push(e); D.porId[e.id] = e; I.ya[e.origen_id] = e; });
      hechas += lote.length; txt('📝 Entradas: ' + hechas + ' de ' + (hechas + nuevas.length), 0.05 * hechas / (hechas + nuevas.length));
      return lotesEntradas();
    });
  }
  // 2) fotos y vídeos
  var trabajo = [];
  function prepara() {
    I.lista.forEach(function (x) {
      var e = I.ya[x.origen_id]; if (!e) return;
      var tienen = {}; (D.fotos[e.id] || []).forEach(function (f) { tienen[f.nombre] = 1; });
      (x.d.attachments || []).forEach(function (a, k) { if (I.ents[a] && !tienen[a]) trabajo.push({ e: e, ruta: a, orden: k }); });
    });
  }
  var total = 0, subidas = 0, errores = 0, ultimoErr = '';
  function trozo() {
    var t = [], bytes = 0;
    while (trabajo.length && t.length < 12 && bytes < 2500000) { var w = trabajo.shift(); t.push(w); bytes += I.ents[w.ruta].comp; }
    return t;
  }
  function hazTrozo(t) {
    return Promise.all(t.map(function (w) {
      w.mime = mimeDe(w.ruta); w.id = uuid(); w.anio = new Date(w.e.fecha).getFullYear();
      return zipLeer(I.file, I.ents[w.ruta], w.mime).then(function (b) {
        w.blob = b;
        if (!/^image\//.test(w.mime)) return;
        return cargaImagen(b).then(function (img) { w.ancho = img.width; w.alto = img.height; return aJpeg(img, 360, 0.72); }).then(function (m) {
          w.mini = w.anio + '/' + w.e.id + '/' + w.id + '.jpg';
          return SBC.storage.from(BUCKET).upload(w.mini, m.blob, { contentType: 'image/jpeg', upsert: true }).then(function (u) { if (u.error) throw new Error('Miniatura: ' + u.error.message); MINI_LOCAL[w.id] = URL.createObjectURL(m.blob); });
        }).catch(function (er) { if (/Miniatura/.test(er.message)) throw er; w.mini = null; });   // imagen que el navegador no sabe abrir: se guarda igual, sin miniatura
      }).then(function () { return aBase64(w.blob); }).then(function (b64) { w.b64 = b64; });
    })).then(function () {
      var intento = 0;
      function sube() {
        return ayudante(t.map(function (w) { return { accion: 'diarioSubir', id: w.id, nombre: w.ruta.split('/').pop(), mime: w.mime, anio: w.anio, datos: w.b64 }; })).catch(function (er) {
          if (++intento > 3) throw er;
          return new Promise(function (ok) { setTimeout(ok, 4000 * intento); }).then(sube);
        });
      }
      return sube();
    }).then(function (res) {
      var porId = {}; res.forEach(function (x) { if (x && x.id) porId[x.id] = x; });
      var filas = t.filter(function (w) { return porId[w.id] && porId[w.id].drive_id; }).map(function (w) {
        return { id: w.id, entrada_id: w.e.id, drive_id: porId[w.id].drive_id, mini: w.mini, nombre: w.ruta, mime: w.mime, ancho: w.ancho || null, alto: w.alto || null, tam: w.blob.size, orden: w.orden };
      });
      t.forEach(function (w) { if (!porId[w.id] || !porId[w.id].drive_id) { errores++; ultimoErr = (porId[w.id] && porId[w.id].error) || 'sin respuesta'; } w.blob = w.b64 = null; });
      if (!filas.length) return;
      return SBC.from('diario_fotos').insert(filas).then(function (r) {
        if (r.error) throw new Error('Fotos: ' + r.error.message);
        filas.forEach(function (f) { (D.fotos[f.entrada_id] = D.fotos[f.entrada_id] || []).push(f); D.fotos[f.entrada_id].sort(function (a, b) { return a.orden - b.orden; }); });
        subidas += filas.length;
      });
    });
  }
  var ini = 0;
  function obrero() {
    try { localStorage.setItem('diario-importando', String(Date.now())); } catch (e) {}
    if (parar || !trabajo.length) return Promise.resolve();
    var t = trozo();
    return hazTrozo(t).then(function () {
      var hecho = subidas + errores, seg = (Date.now() - ini) / 1000, quedan = total - hecho;
      var min = hecho ? Math.ceil(quedan * seg / hecho / 60) : 0;
      txt('🖼️ Fotos a Drive: ' + subidas.toLocaleString('es-ES') + ' de ' + total.toLocaleString('es-ES') + (errores ? ' · ⚠️ ' + errores + ' fallidas' : '') + (hecho > 20 && quedan ? ' · quedan unos ' + min + ' min' : ''), 0.05 + 0.95 * hecho / total);
      return obrero();
    });
  }
  // 3) nombre del sitio para las entradas con GPS (OpenStreetMap, 1 por segundo, sin repetir sitios)
  function lugares() {
    var cache = {}, ls = D.entradas.filter(function (e) { return e.origen === 'diarium' && e.lat != null && !e.lugar; });
    var i = 0;
    function uno() {
      if (parar || i >= ls.length) return Promise.resolve();
      var e = ls[i++], k = e.lat.toFixed(3) + ',' + e.lng.toFixed(3);
      var p = cache[k] ? Promise.resolve(cache[k]) : new Promise(function (ok) { setTimeout(ok, 1100); }).then(function () {
        return fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=es&lat=' + e.lat + '&lon=' + e.lng).then(function (r) { return r.json(); }).then(function (j) {
          var a = j.address || {}, nom = j.name || a.amenity || a.shop || a.tourism || '', sitio = a.village || a.town || a.city || a.municipality || '';
          return (cache[k] = [nom, sitio].filter(Boolean).join(', ') || '');
        }).catch(function () { return ''; });
      });
      return p.then(function (l) { if (!l) return; e.lugar = l; return SBC.from('diario_entradas').update({ lugar: l }).eq('id', e.id); }).then(uno);
    }
    return uno();
  }
  lotesEntradas().then(function () {
    prepara(); total = trabajo.length; ini = Date.now();
    txt('🖼️ Fotos a Drive: 0 de ' + total.toLocaleString('es-ES'), 0.05);
    return Promise.all([obrero(), obrero(), lugares()]);
  }).then(function () {
    txt((parar ? '⏸ Parado. ' : '✅ Terminado. ') + subidas.toLocaleString('es-ES') + ' fotos subidas' + (errores ? ', ' + errores + ' fallidas (vuelve a elegir el zip para reintentarlas; último error: ' + ultimoErr + ')' : '') + '.', parar ? null : 1);
    if ($('impStop')) $('impStop').remove();
    pintaRacha();
  }).catch(function (er) {
    txt('⚠️ Se ha parado: ' + (er.message || er) + '. Vuelve a elegir el zip para seguir donde se quedó.');
    if ($('impStop')) $('impStop').remove();
  }).then(function () { IMPORTANDO = false; try { localStorage.removeItem('diario-importando'); } catch (e) {} try { lock && lock.release(); } catch (e) {} });
}

/* 🧹 Fotos repetidas (misma entrada y mismo archivo de origen): se deja la primera y el resto se quita
   de la base de datos, su miniatura de Supabase y el original de Drive (a la papelera de Drive) */
function repetidas() {
  var sobran = [];
  Object.keys(D.fotos).forEach(function (k) {
    var vistas = {};
    D.fotos[k].forEach(function (f) { if (!f.nombre) return; if (vistas[f.nombre]) sobran.push(f); else vistas[f.nombre] = 1; });
  });
  return sobran;
}
function panelRepetidas() {
  var sobran = repetidas(); if (!sobran.length || !$('aRepP')) return;
  $('aRepP').style.display = '';
  $('aRep').innerHTML = '<p>Hay <b>' + sobran.length.toLocaleString('es-ES') + '</b> fotos repetidas (se trajeron dos veces). Se deja una de cada y las otras se quitan del diario, de Supabase y de tu Drive (van a la papelera de Drive).</p>' +
    (IMPORTANDO ? '<p>Espera a que termine la importación.</p>' : '<button class="btn" id="aRepGo">🧹 Quitar las repetidas</button>') + '<p id="aRepT"></p>';
  if (!$('aRepGo')) return;
  $('aRepGo').onclick = function () {
    this.disabled = true; var hechas = 0, total = sobran.length, err = '';
    function lote() {
      if (!sobran.length) return Promise.resolve();
      var l = sobran.splice(0, 100);
      return SBC.from('diario_fotos').delete().in('id', l.map(function (f) { return f.id; })).then(function (r) {
        if (r.error) throw new Error(r.error.message);
        l.forEach(function (f) { var a = D.fotos[f.entrada_id]; if (a) D.fotos[f.entrada_id] = a.filter(function (x) { return x.id !== f.id; }); });
        var rutas = l.map(function (f) { return f.mini; }).filter(Boolean);
        var dr = l.filter(function (f) { return f.drive_id; }).map(function (f) { return { accion: 'papelera', file_id: f.drive_id }; });
        return Promise.all([rutas.length ? SBC.storage.from(BUCKET).remove(rutas) : null, dr.length ? ayudante(dr).catch(function (e) { err = e.message || String(e); }) : null]);
      }).then(function () { hechas += l.length; $('aRepT').textContent = '🧹 ' + hechas.toLocaleString('es-ES') + ' de ' + total.toLocaleString('es-ES') + '…'; return lote(); });
    }
    lote().then(function () { $('aRepT').textContent = '✅ Quitadas ' + hechas.toLocaleString('es-ES') + ' fotos repetidas' + (err ? ' (⚠️ alguna de Drive no se pudo mandar a la papelera: ' + err + ')' : '') + '.'; pintaRacha(); })
      .catch(function (e) { $('aRepT').textContent = '⚠️ ' + (e.message || e) + '. Vuelve a pulsar para seguir.'; $('aRepGo').disabled = false; });
  };
}
