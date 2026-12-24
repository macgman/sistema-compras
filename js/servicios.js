/* =============================================================
   SERVICIO DE CADA MATERIAL (Curación, Laboratorio, CEYE, …)
   -------------------------------------------------------------
   · Solo se ve en pantalla (Inventario) y en el reporte de Excel
     "Inventario por servicio". NO aparece en ventas, vales ni F-361.
   · Se asigna al dar entrada, en las entradas por remisión o con clic
     en la etiqueta de la columna Servicio del Inventario.
   · La lista de servicios se guarda por almacén en
     compraPro/ext/<sala>/servicios (otro almacén: …/almacenes/<sala>/<alm>/ext/servicios).
     Además se incluyen los servicios que ya tienen los materiales,
     así funciona aunque la lista esté vacía.
   ============================================================= */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function T(m, t) { if (typeof showToast === 'function') showToast(m, t); }
  function perm(k) { try { return typeof userHasPermission === 'function' && userHasPermission(k); } catch (e) { return false; } }
  /* Administrar la lista de servicios: permiso propio «Administrar lista de servicios» */
  function isAdm() { try { return !!currentUser && (currentUser.role === 'master' || perm('services.manage')); } catch (e) { return false; } }
  function room() { try { return String(typeof getMainRoomPath === 'function' ? getMainRoomPath() : getFirebaseRoomPath()).split('/').pop(); } catch (e) { return ''; } }
  function alm() { try { return typeof almacenActivo === 'function' ? almacenActivo() : 'ALM1'; } catch (e) { return 'ALM1'; } }
  function path() { return alm() === 'ALM1' ? 'compraPro/ext/' + room() + '/servicios' : 'compraPro/almacenes/' + room() + '/' + alm() + '/ext/servicios'; }
  function lsKey() { return 'wr-svc-' + room() + (alm() === 'ALM1' ? '' : '-' + alm()); }

  /* ---------- Nombres ---------- */
  function norm(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase(); }
  function key(v) { return norm(v).normalize('NFD').replace(/[̀-ͯ]/g, ''); } /* CURACIÓN = CURACION */
  var PALETA = [['#f3e8ff', '#6b21a8'], ['#e0f2fe', '#075985'], ['#ccfbf1', '#115e59'], ['#fef3c7', '#92400e'], ['#ffe4e6', '#9f1239'], ['#e0e7ff', '#3730a3'], ['#dcfce7', '#166534'], ['#ffedd5', '#9a3412'], ['#cffafe', '#155e75'], ['#fae8ff', '#86198f']];

  /* ---------- Catálogo (Firebase + copia local) ---------- */
  var catalogo = {};
  try { catalogo = JSON.parse(localStorage.getItem(lsKey()) || '{}') || {}; } catch (e) { catalogo = {}; }
  var refOn = null, refPath = '';
  function attach() {
    try { if (!firebaseReady || !firebaseDB || !room()) return; } catch (e) { return; }
    var p = path();
    if (refOn && refPath === p) return;
    try { if (refOn) refOn.off(); } catch (e) {}
    try { catalogo = JSON.parse(localStorage.getItem(lsKey()) || '{}') || {}; } catch (e) { catalogo = {}; }
    refPath = p; refOn = firebaseDB.ref(p);
    refOn.on('value', function (s) {
      if (refPath !== p) return;
      catalogo = s.val() || {};
      try { localStorage.setItem(lsKey(), JSON.stringify(catalogo)); } catch (e) {}
      repintar();
    }, function () {});
  }
  function guardarCatalogo(id, valor) {
    if (valor === null) delete catalogo[id]; else catalogo[id] = valor;
    try { localStorage.setItem(lsKey(), JSON.stringify(catalogo)); } catch (e) {}
    try { if (firebaseReady && firebaseDB) firebaseDB.ref(path() + '/' + id).set(valor).catch(function () { T('No se pudo guardar la lista de servicios en la nube (¿sin permiso o sin conexión?)', 'warning'); }); } catch (e) {}
    repintar();
  }
  function catId(nombre) { return 's' + key(nombre).replace(/[^A-Z0-9]+/g, '_').slice(0, 60); }

  /* Lista de servicios activos: catálogo + los que ya usan los materiales */
  function lista() {
    var m = {};
    Object.keys(catalogo || {}).forEach(function (id) { var c = catalogo[id]; if (c && c.nombre && c.activo !== false) m[key(c.nombre)] = norm(c.nombre); });
    (Array.isArray(products) ? products : []).forEach(function (p) { if (p && p.servicio) { var k = key(p.servicio); if (!m[k]) { var off = catalogo[catId(p.servicio)]; if (!off || off.activo !== false) m[k] = norm(p.servicio); } } });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }
  function color(nombre) {
    var c = catalogo[catId(nombre)];
    if (c && Number.isInteger(c.color) && PALETA[c.color]) return PALETA[c.color];
    var h = 0, k = key(nombre); for (var i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0;
    return PALETA[h % PALETA.length];
  }
  function chip(nombre) {
    if (!nombre) return '<span class="svc-chip svc-none">Sin servicio</span>';
    var c = color(nombre);
    return '<span class="svc-chip" style="background:' + c[0] + ';color:' + c[1] + '">' + E(norm(nombre)) + '</span>';
  }

  /* ---------- Inventario: celda, filtro y botones rápidos ---------- */
  window.svcCellHtml = function (p) {
    var editable = perm('inventory.edit') || perm('inventory.receive');
    var inner = chip(p && p.servicio);
    return editable
      ? '<button type="button" class="svc-cell-btn" title="Cambiar el servicio de este material" onclick="svcEditMaterial(' + E(JSON.stringify(String(p.id))) + ')">' + inner + '</button>'
      : inner;
  };
  window.svcMatches = function (p) {
    var sel = document.getElementById('inv-servicio-filter');
    var v = sel ? sel.value : '';
    if (!v) return true;
    if (v === '__none') return !(p && p.servicio);
    return key(p && p.servicio) === v;
  };
  function conteos() {
    var c = { __all: 0, __none: 0 };
    (Array.isArray(products) ? products : []).forEach(function (p) { if (!p) return; c.__all++; if (p.servicio) { var k = key(p.servicio); c[k] = (c[k] || 0) + 1; } else c.__none++; });
    return c;
  }
  function pintarFiltro() {
    var sel = $('#inv-servicio-filter'), box = $('#inv-svc-chips');
    if (!sel) return;
    var actual = sel.value, ls = lista(), n = conteos();
    sel.innerHTML = '<option value="">Todos los servicios</option>' + ls.map(function (s) { return '<option value="' + E(key(s)) + '">' + E(s) + ' (' + (n[key(s)] || 0) + ')</option>'; }).join('') + '<option value="__none">Sin servicio (' + n.__none + ')</option>';
    sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === actual; }) ? actual : '';
    if (box) {
      if (!ls.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
      box.style.display = '';
      var mk = function (val, label, cnt, colors) {
        var on = sel.value === val;
        var st = on ? 'background:#1d4ed8;color:#fff;border-color:#1d4ed8' : (colors ? 'background:' + colors[0] + ';color:' + colors[1] + ';border-color:transparent' : '');
        return '<button type="button" class="svc-quick' + (on ? ' on' : '') + '" style="' + st + '" data-svc="' + E(val) + '">' + E(label) + ' <b>' + cnt + '</b></button>';
      };
      box.innerHTML = '<span class="svc-quick-label"><i class="fas fa-hospital"></i> Servicio:</span>' + mk('', 'Todos', n.__all) + ls.map(function (s) { return mk(key(s), s, n[key(s)] || 0, color(s)); }).join('') + mk('__none', 'Sin servicio', n.__none) +
        (isAdm() ? '<button type="button" class="svc-quick svc-admin" onclick="svcOpenCatalogo()" title="Administrar la lista de servicios"><i class="fas fa-gear"></i> Servicios</button>' : '');
      Array.prototype.forEach.call(box.querySelectorAll('[data-svc]'), function (b) {
        b.onclick = function () { sel.value = b.getAttribute('data-svc'); if (typeof filterInventario === 'function') filterInventario(); };
      });
    }
  }
  window.svcPintarFiltro = pintarFiltro;
  function repintar() {
    try {
      var inv = $('#section-inventario');
      if (inv && inv.style.display === 'block' && typeof renderInventario === 'function') renderInventario(); else pintarFiltro();
    } catch (e) {}
  }

  /* ---------- Selector de servicio (Dar entrada, cambiar, remisión) ---------- */
  function opciones(actual, conVacio) {
    var ls = lista(), a = key(actual), h = '';
    if (actual && !ls.some(function (s) { return key(s) === a; })) ls = ls.concat([norm(actual)]).sort(function (x, y) { return x.localeCompare(y, 'es'); });
    if (conVacio !== false) h += '<option value="">— Sin servicio —</option>';
    h += ls.map(function (s) { return '<option value="' + E(s) + '"' + (key(s) === a ? ' selected' : '') + '>' + E(s) + '</option>'; }).join('');
    h += '<option value="__nuevo">+ Agregar otro servicio…</option>';
    return h;
  }
  window.svcOptionsHtml = opciones;
  /* Si se elige "+ Agregar otro servicio…" pide el nombre */
  window.svcHandleSelect = function (sel, anterior) {
    if (!sel || sel.value !== '__nuevo') return true;
    var nombre = norm(window.prompt('Nombre del nuevo servicio (ej. URGENCIAS):', '') || '');
    if (!nombre) { sel.value = anterior || ''; return false; }
    if (isAdm() && !catalogo[catId(nombre)]) guardarCatalogo(catId(nombre), { nombre: nombre, activo: true, color: lista().length % PALETA.length, updatedAt: Date.now() });
    var opt = document.createElement('option'); opt.value = nombre; opt.textContent = nombre;
    sel.insertBefore(opt, sel.querySelector('option[value="__nuevo"]'));
    sel.value = nombre;
    return true;
  };
  window.svcNorm = norm;
  window.svcSame = function (a, b) { return key(a) === key(b); };
  window.svcChip = chip;

  /* Cambiar el servicio desde la columna del Inventario */
  window.svcEditMaterial = function (pid) {
    if (!perm('inventory.edit') && !perm('inventory.receive')) { T('No tienes permiso para cambiar el servicio.', 'error'); return; }
    var p = (products || []).find(function (x) { return String(x.id) === String(pid); });
    if (!p) return;
    var m = document.getElementById('svc-modal'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'svc-modal'; m.className = 'modal-overlay open'; m.style.display = 'flex';
    m.innerHTML = '<div class="modal" style="max-width:460px"><div class="modal-header"><h3><i class="fas fa-hospital" style="color:#0284c7;margin-right:8px"></i>Servicio del material</h3><button class="close-btn" type="button" id="svc-x">&times;</button></div>' +
      '<p style="margin:0 0 12px;font-size:.9rem"><b>' + E(p.clave || 'N/A') + '</b> · ' + E(p.descripcion) + '</p>' +
      '<div class="form-group"><label for="svc-sel">Servicio</label><select id="svc-sel">' + opciones(p.servicio) + '</select></div>' +
      '<p style="margin:8px 0 0;font-size:.8rem;color:#64748b">Solo se ve en Inventario y en el reporte "Inventario por servicio"; no cambia ventas, vales ni existencias.</p>' +
      '<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px"><button class="btn btn-outline" type="button" id="svc-cancel">Cancelar</button><button class="btn btn-primary" type="button" id="svc-ok"><i class="fas fa-save"></i> Guardar</button></div></div>';
    document.body.appendChild(m);
    var sel = $('#svc-sel', m), prev = sel.value;
    sel.onchange = function () { if (window.svcHandleSelect(sel, prev)) prev = sel.value; };
    var cerrar = function () { m.remove(); };
    $('#svc-x', m).onclick = cerrar; $('#svc-cancel', m).onclick = cerrar;
    $('#svc-ok', m).onclick = function () {
      var v = sel.value === '__nuevo' ? '' : norm(sel.value);
      if (key(v) !== key(p.servicio)) {
        if (v) p.servicio = v; else delete p.servicio;
        p.updatedAt = Date.now();
        try { broadcastFullSync(); } catch (e) {}
        if (typeof renderInventario === 'function') renderInventario();
        T(v ? 'Servicio asignado: ' + v : 'Se quitó el servicio del material');
      }
      cerrar();
    };
  };
  /* Guarda el servicio en el material (usado por Dar entrada y Remisión) */
  window.svcAsignar = function (p, nombre) {
    if (!p) return false;
    var v = norm(nombre);
    if (!v || v === '__NUEVO' || key(v) === key(p.servicio)) return false;
    p.servicio = v;
    p.updatedAt = Math.max(Date.now(), (Number(p.updatedAt) || 0) + 1);
    return true;
  };

  /* ---------- Administrar la lista (solo administradores) ---------- */
  window.svcOpenCatalogo = function () {
    if (!isAdm()) { T('Necesitas el permiso «Administrar lista de servicios».', 'error'); return; }
    attach();
    var m = document.getElementById('svc-cat'); if (m) m.remove();
    m = document.createElement('div'); m.id = 'svc-cat'; m.className = 'modal-overlay open'; m.style.display = 'flex';
    document.body.appendChild(m);
    var draw = function () {
      var n = conteos(), ls = lista();
      var inactivos = Object.keys(catalogo).map(function (id) { return catalogo[id]; }).filter(function (c) { return c && c.activo === false; });
      m.innerHTML = '<div class="modal" style="max-width:560px"><div class="modal-header"><h3><i class="fas fa-hospital" style="color:#0284c7;margin-right:8px"></i>Servicios</h3><button class="close-btn" type="button" data-a="x">&times;</button></div>' +
        '<p style="margin:0 0 12px;font-size:.88rem;color:#475569">Lista única para que todos escriban igual. Cambiar el nombre actualiza todos los materiales de ese servicio.</p>' +
        '<div style="display:flex;gap:8px;margin-bottom:12px"><input id="svc-new" placeholder="Nombre del servicio (ej. URGENCIAS)" maxlength="60" style="flex:1"><button class="btn btn-primary" type="button" data-a="add"><i class="fas fa-plus"></i> Agregar</button></div>' +
        (ls.length ? ls.map(function (s) {
          return '<div style="display:flex;align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid var(--border,#e2e8f0)">' + chip(s) + '<span style="flex:1;font-size:.82rem;color:#64748b">' + (n[key(s)] || 0) + ' material(es)</span>' +
            '<button class="btn btn-outline btn-sm" type="button" data-a="ren" data-s="' + E(s) + '">Cambiar nombre</button><button class="btn btn-outline btn-sm" type="button" data-a="off" data-s="' + E(s) + '">Desactivar</button></div>';
        }).join('') : '<p style="font-size:.88rem">Todavía no hay servicios.</p>') +
        (inactivos.length ? '<p style="margin:14px 0 6px;font-size:.8rem;color:#64748b">Desactivados (no aparecen en las listas; los materiales los conservan):</p>' + inactivos.map(function (c) { return '<button class="btn btn-outline btn-sm" type="button" style="margin:0 6px 6px 0" data-a="on" data-s="' + E(c.nombre) + '">' + E(c.nombre) + ' · reactivar</button>'; }).join('') : '') +
        '<div style="display:flex;justify-content:flex-end;margin-top:16px"><button class="btn btn-outline" type="button" data-a="x">Cerrar</button></div></div>';
      Array.prototype.forEach.call(m.querySelectorAll('[data-a]'), function (b) {
        b.onclick = function () {
          var a = b.getAttribute('data-a'), s = b.getAttribute('data-s');
          if (a === 'x') { m.remove(); return; }
          if (a === 'add') {
            var v = norm($('#svc-new', m).value); if (!v) return;
            var c = catalogo[catId(v)];
            guardarCatalogo(catId(v), { nombre: v, activo: true, color: c && Number.isInteger(c.color) ? c.color : lista().length % PALETA.length, updatedAt: Date.now() });
            draw(); return;
          }
          if (a === 'off' || a === 'on') {
            var c2 = catalogo[catId(s)] || { nombre: norm(s), color: lista().length % PALETA.length };
            guardarCatalogo(catId(s), Object.assign({}, c2, { activo: a === 'on', updatedAt: Date.now() }));
            draw(); return;
          }
          if (a === 'ren') {
            var nuevo = norm(window.prompt('Nuevo nombre para ' + s + ':', s) || '');
            if (!nuevo || key(nuevo) === key(s)) { if (nuevo && nuevo !== s) { /* solo mayúsculas/acentos */ } else return; }
            var old = catalogo[catId(s)] || { color: lista().indexOf(s) % PALETA.length };
            var cambiados = 0, now = Date.now();
            (products || []).forEach(function (p) { if (p && key(p.servicio) === key(s)) { p.servicio = nuevo; p.updatedAt = Math.max(now, (Number(p.updatedAt) || 0) + 1); cambiados++; } });
            if (catId(s) !== catId(nuevo)) guardarCatalogo(catId(s), null);
            guardarCatalogo(catId(nuevo), { nombre: nuevo, activo: true, color: old.color, updatedAt: now });
            if (cambiados) { try { broadcastFullSync(); } catch (e) {} }
            T('Servicio renombrado' + (cambiados ? ' en ' + cambiados + ' material(es)' : ''));
            draw();
          }
        };
      });
    };
    draw();
  };

  /* ---------- Reporte de Excel "Inventario por servicio" ---------- */
  function hojaNombre(s, usados) {
    var b = String(s).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 28).trim() || 'Servicio', n = b, i = 2;
    while (usados[n.toUpperCase()]) n = b.slice(0, 25) + ' ' + (i++);
    usados[n.toUpperCase()] = 1; return n;
  }
  window.svcReportSheets = function () {
    var sel = $('#inv-servicio-filter');
    var filtro = sel ? sel.value : '';
    var grupos = {};
    (products || []).slice().sort(function (a, b) { return String(a.descripcion || '').localeCompare(String(b.descripcion || ''), 'es'); }).forEach(function (p) {
      if (!p) return;
      var s = p.servicio ? norm(p.servicio) : 'SIN SERVICIO';
      var k = p.servicio ? key(p.servicio) : '__none';
      if (filtro && filtro !== k) return;
      (grupos[s] = grupos[s] || []).push(p);
    });
    var nombres = Object.keys(grupos).sort(function (a, b) { return a === 'SIN SERVICIO' ? 1 : b === 'SIN SERVICIO' ? -1 : a.localeCompare(b, 'es'); });
    var fila = function (p, s) { var q = Number(p.cantidad) || 0, pr = Number(p.precio) || 0; return [s, p.clave || 'N/A', p.partida || '', p.contrato || '', p.descripcion || '', p.unidad || '', pr, q, Math.round(q * pr * 100) / 100]; };
    var headers = ['Servicio', 'Clave', 'Partida', 'Contrato', 'Descripción', 'Unidad', 'Precio', 'Stock', 'Importe'];
    var widths = [18, 14, 10, 22, 60, 12, 12, 10, 14];
    var usados = { 'RESUMEN POR SERVICIO': 1, 'TODOS LOS MATERIALES': 1 };
    var resumen = { name: 'Resumen por servicio', headers: ['Servicio', 'Materiales', 'Con existencia', 'Piezas en stock', 'Importe'], widths: [26, 14, 16, 16, 18],
      rows: nombres.map(function (s) { var g = grupos[s]; return [s, g.length, g.filter(function (p) { return Number(p.cantidad) > 0; }).length, g.reduce(function (a, p) { return a + (Number(p.cantidad) || 0); }, 0), Math.round(g.reduce(function (a, p) { return a + (Number(p.cantidad) || 0) * (Number(p.precio) || 0); }, 0) * 100) / 100]; }) };
    var todos = { name: 'Todos los materiales', headers: headers, widths: widths, rows: [] };
    nombres.forEach(function (s) { grupos[s].forEach(function (p) { todos.rows.push(fila(p, s)); }); });
    var porServicio = nombres.map(function (s) { return { name: hojaNombre(s, usados), headers: headers, widths: widths, rows: grupos[s].map(function (p) { return fila(p, s); }) }; });
    return [resumen, todos].concat(porServicio);
  };

  /* ---------- Arranque ---------- */
  setInterval(attach, 5000);
  setTimeout(function () { attach(); repintar(); }, 300);
  var oRole = window.applyUserRole;
  if (typeof oRole === 'function') window.applyUserRole = function () { var r = oRole.apply(this, arguments); setTimeout(function () { attach(); pintarFiltro(); }, 0); return r; };
})();
