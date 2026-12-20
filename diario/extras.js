/* 📔 MI DIARIO — extras: que el diario se escriba medio solo, revivir recuerdos, escribir mejor y conservarlo.
   Usa lo de app.js (D, SBC, editar, nueva, leer, listaEntradas…). */
'use strict';

/* ===================== utilidades ===================== */
function todasPersonas() {
  var c = {};
  D.entradas.forEach(function (e) { (e.personas || []).forEach(function (t) { c[t] = (c[t] || 0) + 1; }); });
  return Object.keys(c).map(function (k) { return { t: k, n: c[k] }; }).sort(function (a, b) { return b.n - a.n || a.t.localeCompare(b.t); });
}
function viajeDe(id) { var v = (D.viajes || []).filter(function (x) { return x.id === id; }); return v[0] || null; }
function hoyClave() { return claveDia(new Date()); }
function hayEntradaHoy() { var k = hoyClave(); return D.entradas.some(function (e) { return claveDia(e.fecha) === k; }); }
function fechaCorta(d) { d = new Date(d); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear(); }
function insertaEntrada(fila) {
  var e = Object.assign({ id: uuid(), diario_id: D.diario || (D.diarios[0] && D.diarios[0].id) || null, fecha: new Date().toISOString(), titulo: '', texto: '', etiquetas: [], personas: [], lugar: '', lat: null, lng: null, animo: null, favorita: false, editada: new Date().toISOString() }, fila);
  return SBC.from('diario_entradas').insert(e).select().then(function (r) {
    if (r.error) throw new Error(r.error.message);
    var g = r.data[0]; D.porId[g.id] = g; D.entradas.push(g); D.todas.push(g);
    return g;
  });
}
function nombreSitio(lat, lng) {
  return fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=es&lat=' + lat + '&lon=' + lng).then(function (r) { return r.json(); }).then(function (j) {
    var a = j.address || {}; return a.village || a.town || a.city || a.municipality || j.name || '';
  }).catch(function () { return ''; });
}
function distKm(a, b) {
  var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}

/* ===================== 🎤 Dictar por voz ===================== */
var REC = null;
function dictar(b) {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Este navegador no deja dictar. En el móvil usa el 🎤 del teclado; en el PC, Chrome o Edge.', 5000); return; }
  if (REC) { pararVoz(); return; }
  var x = $('eX'); if (!x) return;
  x.focus();
  var sel = window.getSelection();
  if (!sel.rangeCount || !x.contains(sel.anchorNode)) { var r = document.createRange(); r.selectNodeContents(x); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
  REC = new SR(); REC.lang = 'es-ES'; REC.continuous = true; REC.interimResults = true; REC._seguir = true;
  var est = $('eEst'), antes = est ? est.textContent : '';
  REC.onresult = function (ev) {
    var prov = '';
    for (var i = ev.resultIndex; i < ev.results.length; i++) {
      var t = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) {
        t = t.trim()
          .replace(/\s*\b(punto y aparte|nuevo párrafo|punto y a parte)\b\s*/gi, '.\n')
          .replace(/\s*\bpunto\b\s*/gi, '. ').replace(/\s*\bcoma\b\s*/gi, ', ')
          .replace(/\s*\b(dos puntos)\b\s*/gi, ': ').replace(/\s*\binterrogación\b\s*/gi, '? ');
        var prev = textoAntesDelCursor();
        if (!prev || /[.!?]\s*$|\n\s*$/.test(prev)) t = t.charAt(0).toUpperCase() + t.slice(1);
        if (prev && !/\s$/.test(prev)) t = ' ' + t;
        t.split('\n').forEach(function (trozo, k) { if (k) document.execCommand('insertParagraph'); if (trozo) document.execCommand('insertText', false, trozo); });
        if (E) { E.cambio = true; guardaBorrador(); }
      } else prov += t;
    }
    if (est) est.textContent = prov ? '🎤 ' + prov : '🎤 Escuchando…';
  };
  REC.onerror = function (ev) { if (ev.error === 'not-allowed') { toast('Permite el micrófono para dictar'); REC._seguir = false; } };
  REC.onend = function () { if (REC && REC._seguir) { try { REC.start(); } catch (er) { pararVoz(); } } };
  try { REC.start(); } catch (er) { REC = null; toast('No he podido usar el micrófono'); return; }
  b.classList.add('grabando'); b.textContent = '⏹'; b.title = 'Parar de dictar';
  if (est) { est.dataset.antes = antes; est.textContent = '🎤 Escuchando… habla y se escribe (di «punto», «coma» o «nuevo párrafo»)'; }
}
function textoAntesDelCursor() {
  var s = window.getSelection(); if (!s.rangeCount) return '';
  var r = s.getRangeAt(0).cloneRange(), x = $('eX'); if (!x) return '';
  var n = r.startContainer; while (n && n !== x && !(n.nodeType === 1 && /^(DIV|P|LI|H\d|BLOCKQUOTE)$/.test(n.tagName))) n = n.parentNode;
  r.setStart(n && n !== x ? n : x, 0); return r.toString();
}
function pararVoz() {
  if (!REC) return;
  REC._seguir = false; try { REC.stop(); } catch (e) {}
  REC = null;
  var b = $('bVoz'); if (b) { b.classList.remove('grabando'); b.textContent = '🎤'; b.title = 'Dictar por voz'; }
  var est = $('eEst'); if (est && /^🎤/.test(est.textContent)) est.textContent = est.dataset.antes || '';
}

/* ===================== Tarjetas de arriba: pregunta del día, borrador, «hoy hace N años» ===================== */
var PREGUNTAS = ['¿Qué ha sido lo mejor del día?', '¿Qué te ha hecho reír hoy?', '¿Con quién has hablado hoy y de qué?', '¿Qué has aprendido hoy?', '¿Qué te ha preocupado hoy y cómo lo has llevado?',
  '¿Qué has comido hoy que te haya gustado?', '¿Qué te gustaría recordar de hoy dentro de diez años?', '¿Qué has hecho hoy por alguien?', '¿Qué te ha sorprendido hoy?', '¿Cómo están Alba y Sofi estos días?',
  '¿Qué plan tienes para el fin de semana?', '¿Qué cosa pequeña te ha alegrado el día?', '¿Qué harías distinto si repitieras hoy?', '¿Qué estás leyendo, viendo o escuchando?', '¿Qué te ha costado hoy?',
  '¿Qué tal en el trabajo hoy?', '¿Qué lugar has visitado últimamente que te haya gustado?', '¿De qué estás orgulloso esta semana?', '¿Qué te gustaría hacer este año que aún no has hecho?', '¿Qué recuerdo te ha venido hoy a la cabeza?',
  '¿Cómo te has encontrado de salud y de ánimo?', '¿Qué conversación de hoy merece guardarse?', '¿Qué te ha hecho sentir agradecido?', '¿Qué has hecho con las manos hoy (bricolaje, jardín, cocina…)?', '¿Qué te gustaría contarle a tu yo de hace diez años?',
  '¿Qué noticia te ha llamado la atención hoy?', '¿Qué has hecho de deporte esta semana?', '¿Qué tiempo ha hecho y qué has aprovechado?', '¿Qué te ha dicho alguien que te haya gustado?', '¿Qué te gustaría que pasara mañana?'];
function preguntaDelDia(n) {
  var d = new Date(), dia = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  return PREGUNTAS[(dia + (n || 0)) % PREGUNTAS.length];
}
function tarjetasDelDia(v) {
  var html = '', hoy = new Date(), k = hoyClave(), mmdd = k.slice(5);
  var hace = D.entradas.filter(function (e) { var c = claveDia(e.fecha); return c.slice(5) === mmdd && c.slice(0, 4) < k.slice(0, 4); }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  if (hace.length) {
    var e0 = hace[0], fs = D.fotos[e0.id] || [], anios = hoy.getFullYear() - new Date(e0.fecha).getFullYear();
    html += '<div class="tarjDia" id="tdHace">' + (fs[0] ? miniHtml(fs[0], 'tdMini') : '<div class="tdIco">🕰️</div>') + '<div><b>Hoy hace ' + anios + (anios === 1 ? ' año' : ' años') + '</b><br>' + esc(e0.titulo || plano(e0).slice(0, 80) || 'Una entrada') +
      (hace.length > 1 ? ' <small>y ' + (hace.length - 1) + ' recuerdo' + (hace.length > 2 ? 's' : '') + ' más</small>' : '') + '</div></div>';
  }
  if (!hayEntradaHoy()) {
    if (hoy.getHours() >= 19) html += '<div class="tarjDia" id="tdBorr"><div class="tdIco">📝</div><div><b>Tu borrador de hoy está listo</b><br>Con tu agenda, lo que has hecho, hábitos, peso y comidas. Solo retocas.</div></div>';
    var desc = localStorage.getItem('diario-preg-no') === k;
    if (!desc) html += '<div class="tarjDia" id="tdPreg"><div class="tdIco">❓</div><div><b>Pregunta del día</b><br><span id="tdPregT">' + esc(preguntaDelDia(+(localStorage.getItem('diario-preg-n') || 0))) + '</span></div><div class="tdBtns"><button class="btn sec" id="tdOtra" title="Otra pregunta">↻</button><button class="btn sec" id="tdNo" title="Hoy no">✕</button></div></div>';
  }
  if (!html) return;
  v.insertAdjacentHTML('afterbegin', '<div class="tarjetas">' + html + '</div>');
  activaMinis(v.querySelector('.tarjetas'));
  if ($('tdHace')) $('tdHace').onclick = function () { D.estedia = ''; ir('estedia'); };
  if ($('tdBorr')) $('tdBorr').onclick = function () { borradorDia(hoyClave()); };
  if ($('tdPreg')) {
    $('tdPreg').onclick = function (ev) { if (ev.target.closest('button')) return; nueva({ titulo: $('tdPregT').textContent }); };
    $('tdOtra').onclick = function () { var n = +(localStorage.getItem('diario-preg-n') || 0) + 1; localStorage.setItem('diario-preg-n', n); $('tdPregT').textContent = preguntaDelDia(n); };
    $('tdNo').onclick = function () { localStorage.setItem('diario-preg-no', k); $('tdPreg').remove(); };
  }
}

/* ===================== 🙏 Gratitud rápida ===================== */
function gratitud() {
  abrirCapa('<div class="hoja hojaPeq"><div class="hojaCab"><b>🙏 Tres cosas buenas de hoy</b><span class="esp"></span><button class="ic" id="gC">✕</button></div><div class="hojaCuerpo">' +
    [1, 2, 3].map(function (i) { return '<div class="fila"><b style="width:20px">' + i + '.</b><input type="text" class="gI" style="flex:1;padding:10px;border-radius:8px;border:1px solid var(--borde);background:var(--fondo);font-size:16px" placeholder="' + ['Algo que te ha gustado', 'Alguien que te ha alegrado', 'Algo pequeño que agradeces'][i - 1] + '"></div>'; }).join('') +
    '</div><div class="hojaPie"><small>Ctrl+Enter guarda</small><span class="esp"></span><button class="btn" id="gG">💾 Guardar</button></div></div>');
  var ins = document.querySelectorAll('.gI'); ins[0].focus();
  ins.forEach(function (i, k) { i.onkeydown = function (ev) { if (ev.key === 'Enter' && !(ev.ctrlKey || ev.metaKey) && k < 2) { ev.preventDefault(); ins[k + 1].focus(); } else if (ev.key === 'Enter') { ev.preventDefault(); guarda(); } }; });
  $('gC').onclick = cerrarCapa; $('gG').onclick = guarda;
  function guarda() {
    var cosas = Array.prototype.map.call(ins, function (i) { return i.value.trim(); }).filter(Boolean);
    if (!cosas.length) { cerrarCapa(); return; }
    $('gG').disabled = true;
    insertaEntrada({ titulo: '🙏 Tres cosas buenas', texto: '<ol>' + cosas.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ol>', etiquetas: ['gratitud'] })
      .then(function () { cerrarCapa(); toast('🙏 Guardado'); ir(D.vista, true); }, function (e) { $('gG').disabled = false; toast('⚠️ ' + e.message); });
  }
}

/* ===================== 🎲 Recuerdo al azar ===================== */
function recuerdoAzar() {
  var ls = visibles().filter(function (e) { return plano(e).length > 40 || (D.fotos[e.id] || []).length; });
  if (!ls.length) ls = visibles();
  if (!ls.length) return;
  leer(ls[Math.floor(Math.random() * ls.length)].id);
}

/* ===================== 📝 Borrador del día ===================== */
function borradorDia(dia) {
  if (!dia) {
    abrirCapa('<div class="hoja hojaPeq"><div class="hojaCab"><b>📝 Borrador del día</b><span class="esp"></span><button class="ic" id="bdC">✕</button></div><div class="hojaCuerpo">' +
      '<p style="color:var(--suave)">Junto lo que ya sé de ese día: tu agenda de Google Calendar, las tareas que hiciste, planes y restaurantes, hábitos, peso, comidas y deporte. Luego tú lo retocas.</p>' +
      '<div class="fila">Día: <input type="date" id="bdF" value="' + hoyClave() + '" style="padding:8px;border-radius:8px;border:1px solid var(--borde)"></div></div>' +
      '<div class="hojaPie"><span class="esp"></span><button class="btn" id="bdG">Preparar borrador</button></div></div>');
    $('bdC').onclick = cerrarCapa;
    $('bdG').onclick = function () { var f = $('bdF').value; if (f) borradorDia(f); };
    return;
  }
  abrirCapa('<div class="hoja hojaPeq"><div class="hojaCuerpo" style="text-align:center;padding:40px"><div style="font-size:40px">📝</div><p>Preparando tu borrador del ' + esc(dia.split('-').reverse().join('/')) + '…</p><p id="bdEst" style="color:var(--suave);font-size:13px"></p></div></div>');
  datosDelDia(dia).then(function (x) {
    var h = '', p = dia.split('-'), base = new Date(+p[0], +p[1] - 1, +p[2]), ahora = new Date();
    if (dia === hoyClave()) base = ahora; else base.setHours(21, 30);
    if (x.agenda.length) h += '<h3>📅 Agenda</h3><ul>' + x.agenda.map(function (a) { return '<li>' + (a.todoElDia ? '' : '<b>' + esc(a.inicio) + '</b> ') + esc(a.titulo) + (a.lugar ? ' · 📍 ' + esc(a.lugar) : '') + '</li>'; }).join('') + '</ul>';
    if (x.planes.length) h += '<h3>🎉 Planes</h3><ul>' + x.planes.map(function (t) { return '<li>' + esc(t.titulo) + (t.hora ? ' · ' + esc(t.hora) : '') + '</li>'; }).join('') + '</ul>';
    if (x.hechas.length) h += '<h3>✅ Hecho</h3><ul>' + x.hechas.slice(0, 20).map(function (t) { return '<li>' + esc(t.titulo) + '</li>'; }).join('') + (x.hechas.length > 20 ? '<li>… y ' + (x.hechas.length - 20) + ' más</li>' : '') + '</ul>';
    if (x.deporte.length) h += '<h3>🚴 Deporte</h3><ul>' + x.deporte.map(function (s) { return '<li>' + esc(s.titulo || s.deporte || 'Deporte') + (s.km ? ' · ' + esc(s.km) + ' km' : '') + (s.desnivel ? ' · ' + esc(s.desnivel) + ' m+' : '') + (s.duracion_min ? ' · ' + esc(s.duracion_min) + ' min' : '') + '</li>'; }).join('') + '</ul>';
    if (x.habitos.length) h += '<h3>🏅 Hábitos</h3><div>' + x.habitos.map(esc).join(' · ') + '</div>';
    if (x.peso) h += '<h3>⚖️ Peso</h3><div>' + String(x.peso.peso).replace('.', ',') + ' kg' + (x.peso.nota ? ' · ' + esc(x.peso.nota) : '') + '</div>';
    if (x.comidas.length) {
      var porM = {}, orden = ['desayuno', 'media', 'comida', 'merienda', 'cena', 'picoteo'];
      x.comidas.forEach(function (c) { (porM[c.momento] = porM[c.momento] || []).push(c.nombre); });
      h += '<h3>🍽️ Comidas</h3><ul>' + Object.keys(porM).sort(function (a, b) { return orden.indexOf(a) - orden.indexOf(b); }).map(function (m) { return '<li><b>' + esc(m.charAt(0).toUpperCase() + m.slice(1)) + ':</b> ' + porM[m].map(esc).join(', ') + '</li>'; }).join('') + '</ul>';
    }
    var notas = x.avisos.length ? '<p style="color:var(--suave)">(' + x.avisos.map(esc).join(' · ') + ')</p>' : '';
    h += '<h3>✍️ Cómo ha ido</h3><div><br></div>';
    if (!x.agenda.length && !x.hechas.length && !x.planes.length && !x.habitos.length && !x.peso && !x.comidas.length && !x.deporte.length) h = '<div>No he encontrado nada apuntado ese día. ¿Qué tal ha ido?</div><div><br></div>';
    cerrarCapa();
    var lugar = (x.agenda.filter(function (a) { return a.lugar; })[0] || {}).lugar || '';
    nueva({ fecha: base.toISOString(), texto: h + notas, lugar: lugar });
    if (E) { E.cambio = true; setTimeout(function () { var t = $('eX'); if (!t) return; var ult = t.lastElementChild; if (!ult || /^H\d$/.test(ult.tagName) || ult.textContent.trim()) { ult = document.createElement('div'); ult.innerHTML = '<br>'; t.appendChild(ult); } { var r = document.createRange(); r.selectNodeContents(ult); r.collapse(true); var s = getSelection(); s.removeAllRanges(); s.addRange(r); t.focus(); } }, 120); }
  }).catch(function (e) { cerrarCapa(); toast('⚠️ No he podido preparar el borrador: ' + (e.message || e), 5000); });
}
function datosDelDia(dia) {
  var sig = claveDia(new Date(new Date(dia + 'T12:00:00').getTime() + 864e5)), avisos = [];
  function q(p, nombre) { return p.then(function (r) { if (r.error) { avisos.push(nombre + ': ' + r.error.message); return []; } return r.data || []; }, function () { avisos.push(nombre + ' no disponible'); return []; }); }
  var est = function (t) { if ($('bdEst')) $('bdEst').textContent = t; };
  est('Mirando tus tareas, hábitos y agenda…');
  return Promise.all([
    q(SBC.from('tareas').select('id,titulo,tipo,padre,estado,completada,nolohare').gte('completada', dia + ' 00:00:00').lt('completada', sig + ' 00:00:00'), 'Tareas'),
    q(SBC.from('tareas').select('id,titulo,tipo,hora,fecha').eq('tipo', 'ficha').eq('fecha', dia), 'Planes'),
    q(SBC.from('habitos_registros').select('habito,valor,cantidad,tipo').eq('fecha', dia), 'Hábitos'),
    q(SBC.from('habitos_habitos').select('id,nombre'), 'Hábitos'),
    q(SBC.from('habitos_peso').select('peso,nota,hora').eq('fecha', dia), 'Peso'),
    q(SBC.from('habitos_comidas').select('momento,nombre,pos').eq('fecha', dia).order('pos'), 'Comidas'),
    q(SBC.from('deporte_sesiones').select('titulo,deporte,km,desnivel,duracion_min,fecha').like('fecha', dia + '%'), 'Deporte'),
    ayudante([{ accion: 'diarioAgenda', fecha: dia }]).then(function (r) { var x = r[0] || {}; if (x.error) { avisos.push(/No sé hacer/.test(x.error) ? 'falta actualizar el Ayudante para traer la agenda' : 'Agenda: ' + x.error); return []; } return x.eventos || []; },
      function (e) { avisos.push(/No sé hacer/.test(e.message) ? 'falta actualizar el Ayudante para traer la agenda' : 'Agenda: ' + e.message); return []; })
  ]).then(function (r) {
    var nombres = {}; r[3].forEach(function (h) { nombres[h.id] = h.nombre; });
    var hab = r[2].filter(function (x) { var v = String(x.valor == null ? '' : x.valor).trim().toLowerCase(); return v && v !== '0' && v !== 'no' && v !== 'false'; })
      .map(function (x) { return (nombres[x.habito] || x.habito) + ((x.tipo || x.cantidad) ? ' (' + String(x.tipo || x.cantidad).replace(/_/g, ' ') + ')' : ''); });
    return {
      hechas: r[0].filter(function (t) { return t.tipo !== 'ficha' && !t.nolohare && !t.padre; }),
      planes: r[1], habitos: hab, peso: r[4][0] || null, comidas: r[5], deporte: r[6], agenda: r[7], avisos: avisos
    };
  });
}

/* ===================== 🖼️ Muchas fotos → entradas por día y sitio ===================== */
function fotosEnLote() {
  var inp = $('fLote');
  inp.onchange = function () { var fs = Array.prototype.slice.call(this.files); this.value = ''; if (fs.length) preparaLote(fs); };
  inp.click();
}
function preparaLote(files) {
  abrirCapa('<div class="hoja hojaPeq"><div class="hojaCuerpo" style="text-align:center;padding:40px"><div style="font-size:40px">🖼️</div><p id="loEst">Leyendo ' + files.length + ' fotos…</p></div></div>');
  var fotos = [], original = !!D.config.fotos_original;
  files.reduce(function (p, f, i) {
    return p.then(function () {
      if ($('loEst')) $('loEst').textContent = 'Leyendo foto ' + (i + 1) + ' de ' + files.length + '…';
      return prepararFoto(f, original).then(function (r) {
        var id = uuid(); MINI_LOCAL[id] = URL.createObjectURL(r.mini);
        fotos.push({ id: id, nombre: f.name, mime: r.grande.type || f.type, _mini: r.mini, _grande: r.grande, ancho: r.ancho, alto: r.alto, tam: r.grande.size,
          fecha: r.exif.fecha || new Date(f.lastModified || Date.now()), sinFecha: !r.exif.fecha, lat: r.exif.lat, lng: r.exif.lng });
      }).catch(function (e) { toast('⚠️ ' + f.name + ': ' + (e.message || e)); });
    });
  }, Promise.resolve()).then(function () {
    if (!fotos.length) { cerrarCapa(); return; }
    fotos.sort(function (a, b) { return a.fecha - b.fecha; });
    var grupos = [];
    fotos.forEach(function (f) {
      var g = grupos[grupos.length - 1];
      var mismo = g && claveDia(g.fotos[0].fecha) === claveDia(f.fecha) && !(g.gps && f.lat != null && distKm(g.gps, f) > 25);
      if (!mismo) { g = { fotos: [], gps: null, crear: true }; grupos.push(g); }
      g.fotos.push(f); if (!g.gps && f.lat != null) g.gps = { lat: f.lat, lng: f.lng };
    });
    grupos.forEach(function (g) {
      var k = claveDia(g.fotos[0].fecha);
      g.existentes = D.entradas.filter(function (e) { return claveDia(e.fecha) === k; });
      g.destino = '';   // '' = entrada nueva; id = añadir a esa
    });
    pintaLote(grupos);
    grupos.forEach(function (g, i) { if (g.gps) setTimeout(function () { nombreSitio(g.gps.lat, g.gps.lng).then(function (n) { g.sitio = n; var el = document.querySelector('[data-gs="' + i + '"]'); if (el && n) { el.textContent = '📍 ' + n; var t = document.querySelector('[data-gt="' + i + '"]'); if (t && !t.value) t.placeholder = n; } }); }, i * 1100); });
  });
}
function pintaLote(grupos) {
  abrirCapa('<div class="hoja"><div class="hojaCab"><b>🖼️ ' + grupos.reduce(function (n, g) { return n + g.fotos.length; }, 0) + ' fotos → ' + grupos.length + (grupos.length === 1 ? ' entrada' : ' entradas') + '</b><span class="esp"></span><button class="ic" id="loC">✕</button></div>' +
    '<div class="hojaCuerpo"><p style="color:var(--suave);margin-top:0">Las he repartido por día y por sitio (si la foto lleva GPS). Ponle título si quieres, quita las que no, o añádelas a una entrada que ya tengas ese día.</p>' +
    grupos.map(function (g, i) {
      var f0 = g.fotos[0];
      return '<div class="loG"><label class="fila" style="margin:0"><input type="checkbox" data-gc="' + i + '" checked> <b style="text-transform:capitalize">' + fechaLarga(f0.fecha) + '</b>' + (f0.sinFecha ? ' <small title="Sin fecha en la foto: uso la del archivo">(fecha del archivo)</small>' : '') + ' · ' + g.fotos.length + ' fotos <small data-gs="' + i + '">' + (g.gps ? '📍 …' : '') + '</small></label>' +
        '<div class="fila"><input type="text" data-gt="' + i + '" placeholder="Título (opcional)" style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--borde);background:var(--fondo)">' +
        (g.existentes.length ? '<select data-gd="' + i + '" style="padding:8px;border-radius:8px;border:1px solid var(--borde);background:var(--fondo);max-width:260px"><option value="">＋ Entrada nueva</option>' + g.existentes.map(function (e) { return '<option value="' + e.id + '">Añadir a: ' + esc((e.titulo || plano(e)).slice(0, 40) || horaDe(e.fecha)) + '</option>'; }).join('') + '</select>' : '') + '</div>' +
        '<div class="loFotos">' + g.fotos.map(function (f) { return '<div data-fid="' + f.id + '" data-mini=""></div>'; }).join('') + '</div></div>';
    }).join('') + '</div><div class="hojaPie"><small id="loEst"></small><span class="esp"></span><button class="btn" id="loG">Crear entradas</button></div></div>');
  document.querySelectorAll('.loFotos [data-fid]').forEach(function (el) { el.style.backgroundImage = 'url("' + MINI_LOCAL[el.dataset.fid] + '")'; });
  $('loC').onclick = function () { if (confirm('¿Descartar estas fotos?')) cerrarCapa(); };
  $('loG').onclick = function () {
    this.disabled = true;
    grupos.forEach(function (g, i) { g.crear = document.querySelector('[data-gc="' + i + '"]').checked; g.titulo = document.querySelector('[data-gt="' + i + '"]').value.trim(); var s = document.querySelector('[data-gd="' + i + '"]'); g.destino = s ? s.value : ''; });
    var hechos = 0, sel = grupos.filter(function (g) { return g.crear; });
    sel.reduce(function (p, g) {
      return p.then(function () {
        $('loEst').textContent = '💾 Guardando ' + (hechos + 1) + ' de ' + sel.length + '…';
        var pE = g.destino ? Promise.resolve(D.porId[g.destino]) : insertaEntrada({ fecha: g.fotos[0].fecha.toISOString(), titulo: g.titulo, lugar: g.sitio || '', lat: g.gps ? g.gps.lat : null, lng: g.gps ? g.gps.lng : null });
        return pE.then(function (e) { return guardaFotosDe(e, g.fotos); }).then(function () { hechos++; });
      });
    }, Promise.resolve()).then(function () {
      cerrarCapa(); toast('✅ ' + hechos + (hechos === 1 ? ' entrada lista' : ' entradas listas') + '; las fotos suben a tu Drive', 4000);
      ir(D.vista, true); subirPendientes();
    }).catch(function (e) { $('loEst').textContent = '⚠️ ' + (e.message || e); $('loG').disabled = false; });
  };
}
function guardaFotosDe(e, fotos) {
  var anio = new Date(e.fecha).getFullYear(), ya = (D.fotos[e.id] || []).length;
  return fotos.reduce(function (p, f, i) {
    return p.then(function () {
      var ruta = anio + '/' + e.id + '/' + f.id + '.jpg';
      return SBC.storage.from(BUCKET).upload(ruta, f._mini, { contentType: 'image/jpeg', upsert: true }).then(function (u) {
        if (u.error) throw new Error('Miniatura: ' + u.error.message);
        return pendientes('put', { foto_id: f.id, anio: anio, nombre: f.nombre, mime: f.mime, blob: f._grande });
      }).then(function () {
        var fila = { id: f.id, entrada_id: e.id, mini: ruta, nombre: f.nombre, mime: f.mime, ancho: f.ancho, alto: f.alto, tam: f.tam, orden: ya + i };
        return SBC.from('diario_fotos').insert(fila).then(function (x) { if (x.error) throw new Error(x.error.message); (D.fotos[e.id] = D.fotos[e.id] || []).push(fila); });
      });
    });
  }, Promise.resolve());
}

/* ===================== 👥 Personas ===================== */
function vPersonas() {
  var v = $('vista');
  if (D.persona) {
    var p = D.persona, ls = visibles().filter(function (e) { return (e.personas || []).indexOf(p) >= 0; });
    var nf = ls.reduce(function (n, e) { return n + (D.fotos[e.id] || []).length; }, 0);
    $('barra').innerHTML = '<button id="pVolver">‹ Todas las personas</button>';
    $('pVolver').onclick = function () { D.persona = ''; ir('personas'); };
    v.innerHTML = '<div class="panel"><h3>👤 ' + esc(p) + '</h3><p>' + ls.length + ' entradas · ' + nf + ' fotos' + (ls.length ? ' · desde ' + fechaCorta(ls[ls.length - 1].fecha) + ' hasta ' + fechaCorta(ls[0].fecha) : '') + '</p></div><div id="pLista"></div>';
    if (ls.length) listaEntradas($('pLista'), ls, true);
    return;
  }
  var ps = todasPersonas(), etqs = todasEtiquetas();
  v.innerHTML = (ps.length ? '<div class="nube">' + ps.map(function (x) { return '<button data-p="' + esc(x.t) + '">👤 ' + esc(x.t) + '<small>' + x.n + '</small></button>'; }).join('') + '</div>'
    : '<div class="vacio" style="padding:30px">👥<br>Aún no has marcado personas.<br>Al escribir, rellena «Con quién».</div>') +
    (etqs.length ? '<div class="panel"><h3>Pasar etiquetas a personas</h3><p>Diarium no guardó personas, pero muchas de tus etiquetas lo son. Marca las que son personas y las paso a «Con quién» en todas sus entradas.</p><div class="nube" id="pEtq" style="padding:6px 0">' +
      etqs.map(function (x) { return '<label class="chipSel"><input type="checkbox" value="' + esc(x.t) + '"> ' + esc(x.t) + ' <small>' + x.n + '</small></label>'; }).join('') + '</div><button class="btn" id="pPasar">Pasar las marcadas</button> <span id="pEst"></span></div>' : '');
  v.querySelectorAll('[data-p]').forEach(function (b) { b.onclick = function () { D.persona = b.dataset.p; ir('personas'); }; });
  if ($('pPasar')) $('pPasar').onclick = function () {
    var marcadas = Array.prototype.map.call(v.querySelectorAll('#pEtq input:checked'), function (i) { return i.value; });
    if (!marcadas.length) { toast('Marca alguna etiqueta'); return; }
    var nombre = {}; marcadas.forEach(function (t) { nombre[t] = t === 'To' ? 'Toñi' : t; });
    var afect = D.entradas.filter(function (e) { return (e.etiquetas || []).some(function (t) { return nombre[t]; }); }), hechas = 0;
    this.disabled = true;
    afect.reduce(function (p, e) {
      return p.then(function () {
        var per = (e.personas || []).slice();
        (e.etiquetas || []).forEach(function (t) { if (nombre[t] && per.indexOf(nombre[t]) < 0) per.push(nombre[t]); });
        var etq = (e.etiquetas || []).filter(function (t) { return !nombre[t]; });
        return SBC.from('diario_entradas').update({ personas: per, etiquetas: etq }).eq('id', e.id).then(function (r) { if (r.error) throw new Error(r.error.message); e.personas = per; e.etiquetas = etq; hechas++; $('pEst').textContent = hechas + ' de ' + afect.length + '…'; });
      });
    }, Promise.resolve()).then(function () { toast('✅ ' + hechas + ' entradas actualizadas'); ir('personas', true); }, function (e) { toast('⚠️ ' + e.message); ir('personas', true); });
  };
}

/* ===================== 🧳 Viajes ===================== */
function nuevoViaje(e, cb) {
  var n = prompt('Nombre del viaje (por ejemplo «Maestrazgo 2025»):'); if (!n || !n.trim()) return;
  var d = claveDia(e ? e.fecha : new Date());
  var v = { id: uuid(), nombre: n.trim(), desde: d, hasta: d };
  SBC.from('diario_viajes').insert(v).then(function (r) { if (r.error) { toast('⚠️ ' + r.error.message); return; } D.viajes.unshift(v); toast('🧳 Viaje creado'); if (cb) cb(v); });
}
function entradasDeViaje(v) { return D.entradas.filter(function (e) { return e.viaje_id === v.id; }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; }); }
function vViajes() {
  var v = $('vista'), vs = D.viajes || [];
  if (D.viaje && viajeDe(D.viaje)) { vViaje(viajeDe(D.viaje)); return; }
  $('barra').innerHTML = '<button id="vjN">＋ Viaje nuevo</button>';
  $('vjN').onclick = formViaje;
  v.innerHTML = vs.length ? '<div class="viajes">' + vs.map(function (x) {
    var es = entradasDeViaje(x), f = null; es.some(function (e) { var fs = D.fotos[e.id]; if (fs && fs.length) { f = fs[0]; return true; } });
    return '<div class="viaje" data-v="' + x.id + '">' + (f ? miniHtml(f, 'vjMini') : '<div class="vjMini" style="display:flex;align-items:center;justify-content:center;font-size:40px">🧳</div>') + '<div class="vjTx"><b>' + esc(x.nombre) + '</b><br><small>' + (x.desde ? fechaCorta(x.desde + 'T12:00') : '') + (x.hasta && x.hasta !== x.desde ? ' – ' + fechaCorta(x.hasta + 'T12:00') : '') + ' · ' + es.length + ' entradas</small></div></div>';
  }).join('') + '</div>' : '<div class="vacio">🧳<br>Aún no hay viajes.<br>Crea uno y mete en él las entradas de esos días.<br><button class="btn" id="vjN2">＋ Viaje nuevo</button></div>';
  activaMinis(v);
  if ($('vjN2')) $('vjN2').onclick = formViaje;
  v.querySelectorAll('.viaje').forEach(function (el) { el.onclick = function () { D.viaje = el.dataset.v; ir('viajes'); }; });
}
function formViaje(x) {
  x = x && x.id ? x : null;
  abrirCapa('<div class="hoja hojaPeq"><div class="hojaCab"><b>🧳 ' + (x ? 'Editar viaje' : 'Viaje nuevo') + '</b><span class="esp"></span><button class="ic" id="fvC">✕</button></div><div class="hojaCuerpo">' +
    '<div class="fila"><input type="text" id="fvN" placeholder="Nombre (Maestrazgo 2025…)" value="' + esc(x ? x.nombre : '') + '" style="flex:1;padding:10px;border-radius:8px;border:1px solid var(--borde);background:var(--fondo)"></div>' +
    '<div class="fila">Desde <input type="date" id="fvD" value="' + (x && x.desde || '') + '"> hasta <input type="date" id="fvH" value="' + (x && x.hasta || '') + '"></div>' +
    '<label class="fila"><input type="checkbox" id="fvM" checked> Meter en el viaje las entradas de esas fechas</label></div>' +
    '<div class="hojaPie">' + (x ? '<button class="btn mal" id="fvB">Borrar viaje</button>' : '') + '<span class="esp"></span><button class="btn" id="fvG">💾 Guardar</button></div></div>');
  $('fvC').onclick = cerrarCapa; $('fvN').focus();
  if ($('fvB')) $('fvB').onclick = function () {
    if (!confirm('¿Borrar el viaje? Las entradas se quedan, solo dejan de estar en el viaje.')) return;
    SBC.from('diario_viajes').delete().eq('id', x.id).then(function (r) { if (r.error) return toast('⚠️ ' + r.error.message); D.viajes = D.viajes.filter(function (y) { return y !== x; }); D.entradas.forEach(function (e) { if (e.viaje_id === x.id) e.viaje_id = null; }); D.viaje = ''; cerrarCapa(); ir('viajes'); });
  };
  $('fvG').onclick = function () {
    var n = $('fvN').value.trim(), d = $('fvD').value, h = $('fvH').value || d;
    if (!n) { $('fvN').focus(); return; }
    var fila = { id: x ? x.id : uuid(), nombre: n, desde: d || null, hasta: h || null };
    this.disabled = true;
    SBC.from('diario_viajes').upsert(fila).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      if (x) Object.assign(x, fila); else D.viajes.unshift(fila);
      if (!$('fvM').checked || !d) return;
      var ids = D.entradas.filter(function (e) { var k = claveDia(e.fecha); return k >= d && k <= h && !e.viaje_id; }).map(function (e) { return e.id; });
      if (!ids.length) return;
      return SBC.from('diario_entradas').update({ viaje_id: fila.id }).in('id', ids).then(function (r2) { if (r2.error) throw new Error(r2.error.message); ids.forEach(function (id) { D.porId[id].viaje_id = fila.id; }); });
    }).then(function () { cerrarCapa(); D.viaje = fila.id; ir('viajes'); }, function (e) { toast('⚠️ ' + e.message); $('fvG').disabled = false; });
  };
}
function vViaje(x) {
  var v = $('vista'), es = entradasDeViaje(x), con = es.filter(function (e) { return e.lat != null; });
  var nf = es.reduce(function (n, e) { return n + (D.fotos[e.id] || []).length; }, 0);
  $('barra').innerHTML = '<button id="vjV">‹ Viajes</button><button id="vjE">✏️ Editar</button><button id="vjL">📕 Libro en PDF</button>';
  $('vjV').onclick = function () { D.viaje = ''; ir('viajes'); };
  $('vjE').onclick = function () { formViaje(x); };
  $('vjL').onclick = function () { libro({ titulo: x.nombre, entradas: es }); };
  var km = 0; for (var i = 1; i < con.length; i++) km += distKm(con[i - 1], con[i]);
  v.innerHTML = '<div class="panel"><h3>🧳 ' + esc(x.nombre) + '</h3><p>' + (x.desde ? fechaCorta(x.desde + 'T12:00') + (x.hasta && x.hasta !== x.desde ? ' – ' + fechaCorta(x.hasta + 'T12:00') : '') + ' · ' : '') + es.length + ' entradas · ' + nf + ' fotos' + (km > 1 ? ' · ' + Math.round(km) + ' km de ruta' : '') + '</p></div>' +
    (con.length ? '<div id="mapaV" style="height:340px;margin:0 12px;border-radius:12px;overflow:hidden"></div>' : '') + '<div id="vjLista"></div>';
  if (es.length) listaEntradas($('vjLista'), es.slice().reverse(), true); else $('vjLista').innerHTML = '<div class="vacio">Aún no hay entradas en este viaje. Elígelo en «Viaje» al escribir.</div>';
  if (con.length) {
    cargaCss(LEAFLET + 'css');
    (window.L ? Promise.resolve() : cargaScript(LEAFLET + 'js')).then(function () {
      var m = L.map('mapaV'); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      var pts = con.map(function (e) { return [e.lat, e.lng]; });
      L.polyline(pts, { color: '#8e1a86', weight: 4, opacity: .8, dashArray: '8 6' }).addTo(m);
      con.forEach(function (e, i) { L.circleMarker([e.lat, e.lng], { radius: 9, color: '#fff', weight: 2, fillColor: i === 0 ? '#1f8a4c' : i === con.length - 1 ? '#c0392b' : '#8e1a86', fillOpacity: 1 }).addTo(m).bindPopup('<a href="#" data-id="' + e.id + '">' + fechaCorta(e.fecha) + ' · ' + esc(e.titulo || e.lugar || '') + '</a>'); });
      m.fitBounds(pts, { padding: [30, 30], maxZoom: 13 });
      $('mapaV').addEventListener('click', function (ev) { var a = ev.target.closest('a[data-id]'); if (a) { ev.preventDefault(); leer(a.dataset.id); } });
    });
  }
}

/* ===================== 📊 Resumen del mes y del año ===================== */
function vResumen() {
  var hoy = new Date(), v = $('vista');
  D.resA = D.resA || hoy.getFullYear(); if (D.resM == null) D.resM = -1;
  var anios = {}; D.entradas.forEach(function (e) { anios[new Date(e.fecha).getFullYear()] = 1; }); anios[hoy.getFullYear()] = 1;
  $('barra').innerHTML = '<select id="rA">' + Object.keys(anios).sort().reverse().map(function (a) { return '<option' + (+a === D.resA ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select>' +
    '<select id="rM"><option value="-1">Todo el año</option>' + MESES.map(function (m, i) { return '<option value="' + i + '"' + (i === D.resM ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select>' +
    '<span class="esp"></span><button id="rL">📕 <span class="solopc">Libro en </span>PDF</button>';
  ['rA', 'rM'].forEach(function (id) { var s = $(id); s.style.cssText = 'background:#ffffff22;color:#fff;border:0;border-radius:6px;padding:5px 8px'; s.onchange = function () { D.resA = +$('rA').value; D.resM = +$('rM').value; ir('resumen', true); }; });
  var A = D.resA, M = D.resM;
  var es = visibles().filter(function (e) { var d = new Date(e.fecha); return d.getFullYear() === A && (M < 0 || d.getMonth() === M); }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  $('rL').onclick = function () { libro({ titulo: 'Mi Diario · ' + (M >= 0 ? MESES[M] + ' de ' : '') + A, entradas: es }); };
  var dias = {}, nf = 0, pal = 0, lug = {}, per = {}, etq = {}, an = [];
  es.forEach(function (e) {
    dias[claveDia(e.fecha)] = 1; nf += (D.fotos[e.id] || []).length; pal += plano(e).split(/\s+/).filter(Boolean).length;
    if (e.lugar) lug[e.lugar] = (lug[e.lugar] || 0) + 1;
    (e.personas || []).forEach(function (p) { per[p] = (per[p] || 0) + 1; });
    (e.etiquetas || []).forEach(function (t) { etq[t] = (etq[t] || 0) + 1; });
    if (e.animo) an.push(e.animo);
  });
  var ks = Object.keys(dias).sort(), mejor = 0, act = 0, prev = null;
  ks.forEach(function (k) { var d = new Date(k + 'T12:00'); act = prev && (d - prev) < 1.5 * 864e5 ? act + 1 : 1; prev = d; mejor = Math.max(mejor, act); });
  function top(o, n) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || 8); }
  var mejores = es.filter(function (e) { return e.favorita || e.animo >= 5; }); if (mejores.length < 6) mejores = mejores.concat(es.filter(function (e) { return mejores.indexOf(e) < 0 && (D.fotos[e.id] || []).length; }).sort(function (a, b) { return (D.fotos[b.id] || []).length - (D.fotos[a.id] || []).length; }).slice(0, 6 - mejores.length));
  var titulo = M >= 0 ? MESES[M] + ' de ' + A : 'Tu ' + A;
  v.innerHTML = '<div class="mes" style="text-transform:none">' + esc(titulo.charAt(0).toUpperCase() + titulo.slice(1)) + '</div>' +
    '<div class="tiles"><div><b>' + es.length + '</b>entradas</div><div><b>' + ks.length + '</b>días escritos</div><div><b>' + nf + '</b>fotos</div><div><b>' + pal.toLocaleString('es-ES') + '</b>palabras</div><div><b>' + mejor + '</b>días seguidos (máx.)</div>' +
    (an.length ? '<div><b>' + ANIMOS[Math.round(an.reduce(function (a, b) { return a + b; }, 0) / an.length) - 1] + '</b>ánimo medio</div>' : '') + '</div>' +
    (mejores.length ? '<div class="panel"><h3>⭐ Mejores momentos</h3><div class="momentos">' + mejores.slice(0, 12).map(function (e) { var f = (D.fotos[e.id] || [])[0]; return '<div class="mom" data-id="' + e.id + '">' + (f ? miniHtml(f, 'momF') : '<div class="momF" style="display:flex;align-items:center;justify-content:center;font-size:30px">📔</div>') + '<small>' + fechaCorta(e.fecha) + '</small><b>' + esc((e.titulo || plano(e)).slice(0, 50)) + '</b></div>'; }).join('') + '</div></div>' : '') +
    '<div class="resCols">' +
    (top(lug).length ? '<div class="panel"><h3>📍 Sitios</h3>' + barras(top(lug)) + '</div>' : '') +
    (top(per).length ? '<div class="panel"><h3>👥 Con quién has estado más</h3>' + barras(top(per)) + '</div>' : '') +
    (top(etq).length ? '<div class="panel"><h3>🏷️ Etiquetas</h3>' + barras(top(etq)) + '</div>' : '') + '</div>' +
    '<div class="panel"><h3>📈 Ánimo, deporte y hábitos</h3><div id="graf"><p>Cargando…</p></div></div>';
  activaMinis(v);
  v.querySelectorAll('.mom').forEach(function (el) { el.onclick = function () { leer(el.dataset.id); }; });
  graficaAnimo(es, A, M);
}
function barras(lista) {
  var max = lista[0][1];
  return '<div class="barras">' + lista.map(function (x) { return '<div><span>' + esc(x[0]) + '</span><i style="width:' + Math.max(4, Math.round(100 * x[1] / max)) + '%"></i><small>' + x[1] + '</small></div>'; }).join('') + '</div>';
}
function graficaAnimo(es, A, M) {
  var desde = M >= 0 ? A + '-' + dos(M + 1) + '-01' : A + '-01-01', hasta = M >= 0 ? claveDia(new Date(A, M + 1, 0)) : A + '-12-31';
  var n = M >= 0 ? new Date(A, M + 1, 0).getDate() : 12, etiq = M >= 0 ? function (i) { return i + 1; } : function (i) { return MESES[i].slice(0, 3); };
  function idx(k) { return M >= 0 ? +k.slice(8, 10) - 1 : +k.slice(5, 7) - 1; }
  Promise.all([
    SBC.from('habitos_registros').select('fecha,habito,valor').gte('fecha', desde).lte('fecha', hasta).then(function (r) { return r.data || []; }, function () { return []; }),
    SBC.from('deporte_sesiones').select('fecha').gte('fecha', desde).lte('fecha', hasta + 'z').then(function (r) { return r.data || []; }, function () { return []; }),
    SBC.from('habitos_habitos').select('id,nombre').then(function (r) { return r.data || []; }, function () { return []; })
  ]).then(function (r) {
    var anS = [], anN = [], ent = [], dep = [], hab = [];
    for (var i = 0; i < n; i++) { anS[i] = 0; anN[i] = 0; ent[i] = 0; dep[i] = 0; hab[i] = 0; }
    es.forEach(function (e) { var i = idx(claveDia(e.fecha)); ent[i]++; if (e.animo) { anS[i] += e.animo; anN[i]++; } });
    var idDep = r[2].filter(function (h) { return /deporte|bici|gym|correr|andar/i.test(h.nombre); }).map(function (h) { return String(h.id); });
    r[0].forEach(function (x) { var v = String(x.valor == null ? '' : x.valor).toLowerCase(); if (!v || v === '0' || v === 'no' || v === 'false') return; var i = idx(String(x.fecha)); if (i < 0 || i >= n) return; hab[i]++; if (idDep.indexOf(String(x.habito)) >= 0) dep[i]++; });
    r[1].forEach(function (x) { var i = idx(String(x.fecha).slice(0, 10)); if (i >= 0 && i < n) dep[i]++; });
    var an = anS.map(function (s, i) { return anN[i] ? s / anN[i] : null; });
    var W = 720, H = 220, pl = 34, pb = 26, cw = (W - pl - 10) / n, maxB = Math.max(1, Math.max.apply(null, hab), Math.max.apply(null, dep) * 3, Math.max.apply(null, ent) * 3);
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="grafSvg">';
    for (var y = 1; y <= 5; y++) { var yy = H - pb - (y - 1) / 4 * (H - pb - 14); svg += '<line x1="' + pl + '" x2="' + (W - 6) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--borde)"/><text x="4" y="' + (yy + 5) + '" font-size="13">' + ANIMOS[y - 1] + '</text>'; }
    for (var j = 0; j < n; j++) {
      var x0 = pl + j * cw, bh = (H - pb - 14) * hab[j] / maxB, dh = (H - pb - 14) * dep[j] * 3 / maxB;
      svg += '<rect x="' + (x0 + cw * .15) + '" y="' + (H - pb - bh) + '" width="' + (cw * .32) + '" height="' + bh + '" fill="#b9e4c9"><title>' + hab[j] + ' hábitos cumplidos</title></rect>';
      svg += '<rect x="' + (x0 + cw * .5) + '" y="' + (H - pb - dh) + '" width="' + (cw * .32) + '" height="' + dh + '" fill="#9cc7f0"><title>' + dep[j] + ' veces deporte</title></rect>';
      if (n <= 12 || j % 3 === 0) svg += '<text x="' + (x0 + cw / 2) + '" y="' + (H - 8) + '" font-size="11" text-anchor="middle" fill="currentColor">' + etiq(j) + '</text>';
    }
    var pts = []; an.forEach(function (a, j) { if (a != null) pts.push([pl + j * cw + cw / 2, H - pb - (a - 1) / 4 * (H - pb - 14), a]); });
    if (pts.length > 1) svg += '<polyline fill="none" stroke="#8e1a86" stroke-width="3" points="' + pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' ') + '"/>';
    pts.forEach(function (p) { svg += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="4.5" fill="#8e1a86"><title>Ánimo ' + p[2].toFixed(1) + '</title></circle>'; });
    svg += '</svg>';
    var hay = an.some(function (a) { return a != null; });
    $('graf') && ($('graf').innerHTML = svg + '<div class="leyenda"><span><i style="background:#8e1a86"></i>Ánimo medio</span><span><i style="background:#b9e4c9"></i>Hábitos cumplidos</span><span><i style="background:#9cc7f0"></i>Deporte</span></div>' +
      (hay ? '' : '<p>Aún no hay ánimo apuntado en este periodo: elige una carita al escribir y aquí verás cómo va, junto a tu deporte y tus hábitos.</p>'));
  });
}

/* ===================== 📕 Libro en PDF ===================== */
function libro(o) {
  var es = o.entradas.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  if (!es.length) { toast('No hay entradas'); return; }
  var L2 = $('libro'), mesAnt = '';
  var html = '<div class="libroBarra"><b>📕 ' + esc(o.titulo) + '</b> · ' + es.length + ' entradas<span class="esp"></span><label><input type="checkbox" id="lbG"> Fotos en calidad alta (tarda más)</label><button class="btn" id="lbP">🖨️ Imprimir / Guardar PDF</button><button class="btn sec" id="lbC">Cerrar</button></div>' +
    '<div class="libroPag portada"><div style="font-size:70px">📔</div><h1>' + esc(o.titulo) + '</h1><p>' + es.length + ' entradas · ' + fechaCorta(es[0].fecha) + ' – ' + fechaCorta(es[es.length - 1].fecha) + '</p></div>';
  es.forEach(function (e) {
    var d = new Date(e.fecha), m = MESES[d.getMonth()] + ' de ' + d.getFullYear();
    if (m !== mesAnt) { html += '<h2 class="libroMes">' + m + '</h2>'; mesAnt = m; }
    var fs = D.fotos[e.id] || [];
    html += '<article class="libroEnt"><div class="libroFecha">' + fechaLarga(d) + ' · ' + horaDe(d) + (e.lugar ? ' · 📍 ' + esc(e.lugar) : '') + ((e.personas || []).length ? ' · 👥 ' + e.personas.map(esc).join(', ') : '') + '</div>' +
      (e.titulo ? '<h3>' + esc(e.titulo) + '</h3>' : '') + '<div class="libroTx">' + limpiaHtml(e.texto) + '</div>' +
      (fs.length ? '<div class="libroFotos n' + Math.min(fs.length, 3) + '">' + fs.filter(function (f) { return !/^video/.test(f.mime || ''); }).map(function (f) { return '<img data-f="' + f.id + '" data-e="' + e.id + '" alt="">'; }).join('') + '</div>' : '') + '</article>';
  });
  L2.innerHTML = html; L2.style.display = ''; document.body.classList.add('conLibro'); window.scrollTo(0, 0);
  var todas = []; es.forEach(function (e) { (D.fotos[e.id] || []).forEach(function (f) { todas.push(f); }); });
  pideUrls(todas.map(function (f) { return f.mini; })).then(function () {
    L2.querySelectorAll('img[data-f]').forEach(function (im) { var f = (D.fotos[im.dataset.e] || []).filter(function (x) { return x.id === im.dataset.f; })[0]; if (f) im.src = MINI_LOCAL[f.id] || URLS[f.mini] || ''; });
  });
  $('lbC').onclick = function () { L2.style.display = 'none'; L2.innerHTML = ''; document.body.classList.remove('conLibro'); };
  $('lbP').onclick = function () { window.print(); };
  $('lbG').onchange = function () {
    if (!this.checked) return;
    var ims = Array.prototype.slice.call(L2.querySelectorAll('img[data-f]')), i = 0, bt = $('lbP'); bt.disabled = true;
    (function sig() {
      if (i >= ims.length || !document.body.classList.contains('conLibro')) { bt.disabled = false; bt.textContent = '🖨️ Imprimir / Guardar PDF'; return; }
      var im = ims[i++], f = (D.fotos[im.dataset.e] || []).filter(function (x) { return x.id === im.dataset.f; })[0];
      bt.textContent = '⏳ Fotos ' + i + ' de ' + ims.length;
      (f ? cargaGrande(f) : Promise.resolve('')).then(function (u) { if (u) im.src = u; }, function () {}).then(sig);
    })();
  };
}

/* ===================== 📤 Compartir una entrada con un enlace ===================== */
var COMP = 'diario-compartido';
function urlCompartida(tok) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'ver.html#' + tok; }
function compartir(e) {
  var ya = e.compartida;
  abrirCapa('<div class="hoja hojaPeq"><div class="hojaCab"><b>📤 Compartir esta entrada</b><span class="esp"></span><button class="ic" id="coC">✕</button></div><div class="hojaCuerpo">' +
    (ya ? '<p>Esta entrada ya se puede ver con este enlace:</p><div class="fila"><input type="text" id="coU" readonly value="' + esc(urlCompartida(ya)) + '" style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--borde)"><button class="btn" id="coCp">Copiar</button></div><p style="color:var(--suave);font-size:13px">Es una copia: si cambias la entrada, pulsa «Actualizar la copia».</p>'
      : '<p>Haré una página con esta entrada (texto y fotos en tamaño medio) que podrá ver <b>cualquiera que tenga el enlace</b>, sin entrar en tu diario. Puedes quitarla cuando quieras.</p>') +
    '<label class="fila"><input type="checkbox" id="coF" checked> Con las fotos</label><label class="fila"><input type="checkbox" id="coL"' + (e.lugar ? ' checked' : '') + '> Con el lugar</label><p id="coEst" style="color:var(--suave)"></p></div>' +
    '<div class="hojaPie">' + (ya ? '<button class="btn mal" id="coQ">Dejar de compartir</button>' : '') + '<span class="esp"></span><button class="btn" id="coG">' + (ya ? 'Actualizar la copia' : 'Crear enlace') + '</button></div></div>');
  $('coC').onclick = function () { cerrarCapa(); leer(e.id); };
  if ($('coCp')) $('coCp').onclick = function () { copiaTexto($('coU').value); };
  if ($('coQ')) $('coQ').onclick = function () {
    this.disabled = true;
    quitaCompartida(ya).then(function () { return SBC.from('diario_entradas').update({ compartida: null }).eq('id', e.id); }).then(function () { e.compartida = null; toast('🔒 Ya no se puede ver con el enlace'); cerrarCapa(); leer(e.id); });
  };
  $('coG').onclick = function () {
    this.disabled = true;
    var tok = ya || aleatorio(), conF = $('coF').checked, conL = $('coL').checked, est = $('coEst');
    var fs = conF ? (D.fotos[e.id] || []).filter(function (f) { return !/^video/.test(f.mime || ''); }) : [];
    var nombres = [];
    (ya ? quitaCompartida(ya) : Promise.resolve()).then(function () {
      return fs.reduce(function (p, f, i) {
        return p.then(function () {
          est.textContent = '⏳ Preparando foto ' + (i + 1) + ' de ' + fs.length + '…';
          return cargaGrande(f).then(function (u) { return u || URLS[f.mini] || MINI_LOCAL[f.id]; }).then(function (u) { return fetch(u).then(function (r) { return r.blob(); }); })
            .then(function (b) { return cargaImagen(b); }).then(function (img) { return aJpeg(img, 1600, 0.82); })
            .then(function (j) { var n = (i + 1) + '.jpg'; nombres.push(n); return SBC.storage.from(COMP).upload(tok + '/' + n, j.blob, { contentType: 'image/jpeg', upsert: true }); })
            .then(function (r) { if (r.error) throw new Error(r.error.message); });
        });
      }, Promise.resolve());
    }).then(function () {
      var datos = { titulo: e.titulo || '', fecha: e.fecha, texto: limpiaHtml(e.texto), lugar: conL ? e.lugar || '' : '', fotos: nombres, creada: new Date().toISOString() };
      return SBC.storage.from(COMP).upload(tok + '/entrada.json', new Blob([JSON.stringify(datos)], { type: 'application/json' }), { contentType: 'application/json', upsert: true, cacheControl: '60' });
    }).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      return SBC.from('diario_entradas').update({ compartida: tok }).eq('id', e.id);
    }).then(function () { e.compartida = tok; copiaTexto(urlCompartida(tok)); compartir(e); toast('📤 Enlace creado y copiado'); })
      .catch(function (er) { est.textContent = '⚠️ ' + (er.message || er); $('coG').disabled = false; });
  };
}
function quitaCompartida(tok) {
  return SBC.storage.from(COMP).list(tok, { limit: 200 }).then(function (r) {
    var ls = (r.data || []).map(function (x) { return tok + '/' + x.name; });
    return ls.length ? SBC.storage.from(COMP).remove(ls) : null;
  });
}
function aleatorio() { var a = new Uint8Array(18); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
function copiaTexto(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('🔗 Copiado'); }, function () { prompt('Copia el enlace:', t); }); }

/* ===================== Ajustes: recordatorio diario y libro ===================== */
function panelesExtra() {
  var c = $('aExtra'); if (!c) return;
  var r = D.config.recordatorio || {};
  c.innerHTML = '<div class="panel"><h3>⏰ Recordatorio diario</h3><p>Te pongo en Google Calendar un aviso cada día («📔 Escribir en Mi Diario») que suena en el móvil a la hora que elijas.</p>' +
    '<div class="fila">A las <input type="time" id="aRH" value="' + esc(r.hora || '22:00') + '"><button class="btn" id="aRA">' + (r.activo ? 'Cambiar hora' : 'Activar') + '</button>' + (r.activo ? '<button class="btn mal" id="aRQ">Quitar</button>' : '') + '<span id="aRE">' + (r.activo ? '✅ Activo a las ' + esc(r.hora) : '') + '</span></div></div>';
  function pon(activar) {
    $('aRE').textContent = '⏳…';
    ayudante([{ accion: 'diarioRecordatorio', activar: activar, hora: $('aRH').value || '22:00', url: location.origin + location.pathname }]).then(function (res) {
      var x = res[0] || {}; if (x.error) throw new Error(x.error);
      return ponConfig('recordatorio', { activo: activar, hora: $('aRH').value });
    }).then(function () { toast(activar ? '⏰ Recordatorio puesto en tu calendario' : 'Recordatorio quitado'); ir('ajustes', true); })
      .catch(function (e) { $('aRE').textContent = /No sé hacer/.test(e.message) ? '⚠️ Falta actualizar el Ayudante (Diario.gs nuevo)' : '⚠️ ' + e.message; });
  }
  $('aRA').onclick = function () { pon(true); };
  panelTiempo(c);
  if ($('aRQ')) $('aRQ').onclick = function () { pon(false); };
}

/* ===================== 📔 Llegada desde Mis Tareas («Pasar al diario») ===================== */
var MT_URL = 'https://jdceeport.github.io/mis-tareas-web/';
function desdeMisTareas() {
  var q; try { q = JSON.parse(sessionStorage.getItem('diario-nueva') || 'null'); sessionStorage.removeItem('diario-nueva'); } catch (x) { q = null; }
  if (!q) return;
  if (q.tarea) {   // ¿ya la pasaste antes? → abre esa entrada en vez de crear otra
    var ya = D.entradas.filter(function (e) { return e.enlace && e.enlace.tarea === q.tarea; })[0];
    if (ya && !confirm('Ya pasaste «' + (q.titulo || 'esta tarea') + '» al diario. ¿Crear otra entrada?\n\n(Cancelar = abrir la que ya tienes)')) { leer(ya.id); return; }
  }
  var f = new Date();
  if (/^\d{4}-\d\d-\d\d$/.test(q.fecha || '')) {
    var p = q.fecha.split('-'), h = /^(\d{1,2}):(\d\d)/.exec(q.hora || '');
    f = new Date(+p[0], +p[1] - 1, +p[2], h ? +h[1] : 21, h ? +h[2] : 0);
  }
  var txt = String(q.texto || '').replace(/\r/g, '').trim();
  var html = txt ? txt.split(/\n/).map(function (l) { return '<div>' + (esc(l) || '<br>') + '</div>'; }).join('') + '<div><br></div>' : '';
  var lat = parseFloat(q.lat), lng = parseFloat(q.lng);
  nueva({ fecha: f.toISOString(), titulo: q.titulo || '', texto: html, lugar: q.lugar || '', etiquetas: q.etiqueta ? [q.etiqueta] : [],
    lat: isFinite(lat) ? lat : null, lng: isFinite(lng) ? lng : null,
    enlace: q.tarea ? { app: 'mis-tareas', tarea: q.tarea, num: q.num || '', titulo: q.titulo || '' } : null });
  if (E) E.cambio = true;
  toast('📔 Desde Mis Tareas: retoca, añade fotos y guarda');
}

/* ===================== ☀️ El tiempo que hacía (Open-Meteo, gratis y sin clave) ===================== */
function tiempoIco(c) {
  if (c == null) return '🌡️';
  if (c === 0) return '☀️'; if (c <= 2) return '🌤️'; if (c === 3) return '☁️'; if (c === 45 || c === 48) return '🌫️';
  if (c >= 51 && c <= 57) return '🌦️'; if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return '🌧️';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return '❄️'; if (c >= 95) return '⛈️'; return '🌡️';
}
function tiempoNombre(t) {
  var c = t && t.codigo, n = c == null ? '' : c === 0 ? 'Despejado' : c <= 2 ? 'Poco nuboso' : c === 3 ? 'Nublado' : (c === 45 || c === 48) ? 'Niebla' : (c >= 51 && c <= 57) ? 'Llovizna' :
    ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) ? 'Lluvia' : ((c >= 71 && c <= 77) || c === 85 || c === 86) ? 'Nieve' : c >= 95 ? 'Tormenta' : '';
  return (n ? n + ' · ' : '') + 'máx ' + t.max + '° / mín ' + t.min + '°' + (t.fuente === 'diarium' ? ' (de Diarium)' : '');
}
function tiempoTxt(t) { return tiempoIco(t.codigo) + ' ' + Math.round(t.max) + '°/' + Math.round(t.min) + '°'; }
function pideTiempo(lat, lng, dia) {
  var hace = (Date.now() - new Date(dia + 'T12:00:00').getTime()) / 864e5;
  if (hace < -15) return Promise.resolve(null);   // demasiado en el futuro
  var base = hace > 6 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  var url = base + '?latitude=' + (+lat).toFixed(3) + '&longitude=' + (+lng).toFixed(3) + '&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&start_date=' + dia + '&end_date=' + dia;
  return fetch(url).then(function (r) { if (!r.ok) throw new Error('Open-Meteo ' + r.status); return r.json(); }).then(function (j) {
    var d = j.daily || {}; if (!d.time || d.temperature_2m_max[0] == null) return null;
    return { max: Math.round(d.temperature_2m_max[0] * 10) / 10, min: Math.round(d.temperature_2m_min[0] * 10) / 10, codigo: d.weather_code ? d.weather_code[0] : null, dia: dia, fuente: 'open-meteo' };
  });
}
/* Tras guardar: si tiene sitio y aún no tiene el tiempo de ese día (o cambió el día), lo busca y lo apunta */
function apuntaTiempo(e, repinta) {
  if (!e || e.lat == null || e.lng == null) return Promise.resolve();
  var dia = claveDia(e.fecha);
  if (e.tiempo && (e.tiempo.fuente === 'diarium' || e.tiempo.dia === dia)) return Promise.resolve();
  return pideTiempo(e.lat, e.lng, dia).then(function (t) {
    if (!t) return;
    return SBC.from('diario_entradas').update({ tiempo: t }).eq('id', e.id).then(function (r) { if (!r.error) { e.tiempo = t; if (D.porId[e.id]) D.porId[e.id].tiempo = t;
      if (repinta && !E) { var c = $('capa'); if (c && c.style.display === 'none') { if (D.vista === 'linea') ir('linea', true); } else if (window.LEYENDO === e.id && $('lCerrar')) leer(e.id); } } });
  }).catch(function (er) { console.warn('Tiempo:', er.message || er); });
}
/* Ajustes: rellenar el tiempo de las entradas antiguas que tienen sitio */
function panelTiempo(c) {
  var faltan = D.entradas.filter(function (e) { return e.lat != null && !e.tiempo && new Date(e.fecha).getFullYear() >= 1940; });
  c.insertAdjacentHTML('beforeend', '<div class="panel"><h3>☀️ El tiempo que hacía</h3><p>Al guardar una entrada con lugar, apunto solo el tiempo de ese día (máxima, mínima y si llovió). ' +
    (faltan.length ? 'Hay <b>' + faltan.length + '</b> entradas antiguas con lugar y sin el tiempo.</p><button class="btn" id="aTiG">Rellenarlas ahora</button> <span id="aTiE"></span>' : 'Todas tus entradas con lugar ya lo tienen.</p>') + '</div>');
  if (!$('aTiG')) return;
  $('aTiG').onclick = function () {
    this.disabled = true; var hechas = 0, fallos = 0, i = 0;
    (function sig() {
      if (i >= faltan.length) { $('aTiE').textContent = '✅ ' + hechas + ' rellenadas' + (fallos ? ' · ' + fallos + ' sin datos' : ''); return; }
      var e = faltan[i++];
      apuntaTiempo(e).then(function () { if (e.tiempo) hechas++; else fallos++; $('aTiE').textContent = '⏳ ' + i + ' de ' + faltan.length + '…'; setTimeout(sig, 150); });
    })();
  };
}

/* ===================== 🎙 Notas de voz (se guardan en tu Drive como las fotos; aquí solo la fila) =====================
   Van en diario_fotos con mime audio/… y la duración en segundos en «ancho». No salen en fotos, mapa ni visor. */
var VOZ = null;
function durTxt(s) { s = Math.round(s || 0); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
function mimeGrab() {
  if (!window.MediaRecorder) return null;
  var ops = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
  for (var i = 0; i < ops.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(ops[i])) return ops[i];
  return '';
}
function pintaAudiosEditor() {
  var c = $('eFotos'); if (!c || !E) return;
  var a = $('eAud'); if (!a) { c.insertAdjacentHTML('afterend', '<div id="eAud" class="audE"></div>'); a = $('eAud'); }
  var grabando = VOZ && VOZ.rec;
  a.innerHTML = (E.audios || []).map(function (f, i) {
    return '<div class="aud"><button class="audPlay" data-ai="' + i + '" title="Escuchar">▶</button><span>🎙 Nota de voz · ' + durTxt(f.ancho) + (f._nueva ? ' <small>(nueva)</small>' : '') + '</span><button class="x" data-aq="' + i + '" title="Quitar la nota">✕</button></div>';
  }).join('') +
    '<button class="btn sec' + (grabando ? ' grabando' : '') + '" id="eGrab">' + (grabando ? '⏹ Parar · <b id="eGrabT">' + durTxt((Date.now() - VOZ.ini) / 1000) + '</b>' : '🎙 Nota de voz') + '</button>';
  $('eGrab').onclick = function () { if (VOZ && VOZ.rec) pararGrabacion(); else empiezaGrabacion(); };
  a.onclick = function (ev) {
    var q = ev.target.closest('[data-aq]');
    if (q) { var f = E.audios.splice(+q.dataset.aq, 1)[0]; if (!f._nueva) (E.audQuit = E.audQuit || []).push(f); E.cambio = true; pintaAudiosEditor(); return; }
    var pl = ev.target.closest('[data-ai]'); if (pl) suenaAudio(E.audios[+pl.dataset.ai], pl);
  };
}
function empiezaGrabacion() {
  var tipo = mimeGrab();
  if (tipo === null || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('Este navegador no sabe grabar audio'); return; }
  pararVoz();   // por si estaba dictando
  navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
    var rec = tipo ? new MediaRecorder(st, { mimeType: tipo }) : new MediaRecorder(st), trozos = [];
    VOZ = { rec: rec, st: st, ini: Date.now(), ed: E };
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) trozos.push(ev.data); };
    rec.onstop = function () {
      st.getTracks().forEach(function (t) { t.stop(); });
      var v = VOZ; VOZ = null; clearInterval(v.reloj);
      if (v.tirar || !trozos.length) { if (E === v.ed) pintaAudiosEditor(); return; }
      var mime = (rec.mimeType || tipo || 'audio/webm').split(';')[0], ext = /mp4/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm';
      var blob = new Blob(trozos, { type: mime }), d = new Date(), seg = Math.max(1, Math.round((Date.now() - v.ini) / 1000));
      var nom = 'nota-' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + '.' + ext;
      var ed = v.ed; if (!ed || E !== ed) return;
      ed.audios.push({ id: uuid(), _nueva: true, _blob: blob, nombre: nom, mime: mime, ancho: seg, tam: blob.size });
      ed.cambio = true; pintaAudiosEditor(); toast('🎙 Nota de voz de ' + durTxt(seg) + ' añadida');
    };
    rec.start(1000);
    VOZ.reloj = setInterval(function () { var t = $('eGrabT'); if (t && VOZ) t.textContent = durTxt((Date.now() - VOZ.ini) / 1000); }, 500);
    pintaAudiosEditor();
  }).catch(function () { toast('Permite el micrófono para grabar la nota'); });
}
function pararGrabacion(tirar) { if (!VOZ || !VOZ.rec) return; VOZ.tirar = !!tirar; try { VOZ.rec.stop(); } catch (e) { VOZ = null; } }
/* Reproduce una nota: si está en este aparato, al momento; si no, la trae de Drive (y queda guardada en caché) */
function suenaAudio(f, boton) {
  var cont = boton.closest('.aud'), ya = cont.querySelector('audio');
  if (ya) { if (ya.paused) ya.play(); else ya.pause(); return; }
  boton.textContent = '⏳';
  (f._blob ? Promise.resolve(URL.createObjectURL(f._blob)) : cargaGrande(f)).then(function (u) {
    if (!u) throw new Error('aún no está en Drive');
    var au = document.createElement('audio'); au.src = u; au.controls = true; au.autoplay = true;
    cont.querySelector('span').replaceWith(au); boton.remove();
  }).catch(function (er) { boton.textContent = '▶'; toast('⚠️ No he podido traer la nota: ' + (er.message || er)); });
}
function audiosHtml(id) {
  var as = (D.audios || {})[id] || []; if (!as.length) return '';
  return '<div class="audiosL">' + as.map(function (f, i) { return '<div class="aud"><button class="audPlay" data-la="' + i + '" title="Escuchar">▶</button><span>🎙 Nota de voz · ' + durTxt(f.ancho) + '</span></div>'; }).join('') + '</div>';
}
function enlazaAudios(c, id) {
  var l = c.querySelector('.audiosL'); if (!l) return;
  l.onclick = function (ev) { var b = ev.target.closest('[data-la]'); if (b) suenaAudio(D.audios[id][+b.dataset.la], b); };
}
/* al guardar: quitar las borradas y meter las nuevas en la cola de Drive */
function guardaAudios(ed, e, anio) {
  var quit = ed.audQuit || [], pQ = Promise.resolve();
  if (quit.length) pQ = SBC.from('diario_fotos').delete().in('id', quit.map(function (f) { return f.id; })).then(function () {
    var ds = quit.filter(function (f) { return f.drive_id; }).map(function (f) { return { accion: 'papelera', file_id: f.drive_id }; });
    if (ds.length) ayudante(ds).catch(function () {});
    quit.forEach(function (f) { pendientes('delete', f.id); });
    ed.audQuit = [];
  });
  return pQ.then(function () {
    return (ed.audios || []).reduce(function (p, f, i) {
      return p.then(function () {
        if (!f._nueva) return f.orden !== 1000 + i ? SBC.from('diario_fotos').update({ orden: 1000 + i }).eq('id', f.id).then(function () { f.orden = 1000 + i; }) : null;
        return pendientes('put', { foto_id: f.id, anio: anio, nombre: f.nombre, mime: f.mime, blob: f._blob }).then(function () {
          return SBC.from('diario_fotos').insert({ id: f.id, entrada_id: e.id, mini: null, nombre: f.nombre, mime: f.mime, ancho: f.ancho, tam: f.tam, orden: 1000 + i });
        }).then(function (x) { if (x.error) throw new Error('Nota de voz: ' + x.error.message); delete f._nueva; f.orden = 1000 + i; });
      });
    }, Promise.resolve());
  });
}

/* ===================== 📲 Compartir › Mi Diario (desde la galería u otra app del móvil) =====================
   El service worker (sw.js) deja los archivos en la caché 'diario-compartido'; aquí se abre una entrada nueva con ellos.
   Se mira en cada arranque (no solo con ?compartido) por si antes hubo que entrar con Google. */
function desdeCompartir() {
  if (!window.caches) return;
  caches.has('diario-compartido').then(function (hay) {
    if (!hay) return;
    return caches.open('diario-compartido').then(function (c) {
      var base = new URL('__compartido/', location.href.split('?')[0].replace(/[^/]*$/, '')).href;
      return c.match(base + 'info').then(function (r) { return r ? r.json() : null; }).then(function (info) {
        if (!info || Date.now() - (info.cuando || 0) > 86400000) return caches.delete('diario-compartido');
        return Promise.all(info.archivos.map(function (a) {
          return c.match(base + a.n).then(function (r) { return r ? r.blob() : null; }).then(function (b) { return b ? new File([b], a.nombre, { type: a.tipo || b.type, lastModified: a.fecha || Date.now() }) : null; });
        })).then(function (files) {
          files = files.filter(Boolean);
          caches.delete('diario-compartido');
          var txt = String(info.texto || '').trim();
          nueva({ titulo: info.titulo || '', texto: txt ? txt.split(/\n/).map(function (l) { return '<div>' + (esc(l) || '<br>') + '</div>'; }).join('') : '' });
          if (files.length) anadeFotos(files, true);
          if (E) E.cambio = true;
          toast('📲 ' + (files.length ? files.length + (files.length === 1 ? ' archivo recibido' : ' archivos recibidos') : 'Recibido') + ': escribe lo que quieras y guarda');
        });
      });
    });
  }).catch(function (er) { console.warn('Compartir:', er); });
}
