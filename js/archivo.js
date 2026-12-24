/* =============================================================
   ARCHIVO HISTÓRICO Y CIERRE DE AÑO
   -------------------------------------------------------------
   · Cierre de año (MASTER o administrador con "Administrar usuarios"):
     1) Envía y combina todo lo pendiente.
     2) Calcula, para cada material, la existencia y el costo promedio al
        corte (1 de enero del año siguiente) y los deja como saldo de
        apertura del Kardex: las existencias NO cambian.
     3) Copia al archivo los movimientos, ventas y vales manuales anteriores
        al corte (fuera de la sala: ya no se descargan al entrar).
     4) Publica el corte y quita esos registros de la sala.
   · Consulta: el archivo se lee por año solo cuando se abre; se puede buscar,
     ver/reimprimir una compra o vale y exportar a Excel.
   Rutas: ALM1 → compraPro/ext/<sala>/archivo
          otro almacén → compraPro/almacenes/<sala>/<almacén>/archivo
   ============================================================= */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  function T(m, t) { if (typeof showToast === 'function') showToast(m, t); }
  function esc(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function room() { try { return String(typeof getMainRoomPath === 'function' ? getMainRoomPath() : getFirebaseRoomPath()).split('/').pop(); } catch (e) { return ''; } }
  function alm() { try { return typeof almacenActivo === 'function' ? almacenActivo() : 'ALM1'; } catch (e) { return 'ALM1'; } }
  function basePath() { return alm() === 'ALM1' ? 'compraPro/ext/' + room() + '/archivo' : 'compraPro/almacenes/' + room() + '/' + alm() + '/archivo'; }
  function aref(sub) { return firebaseDB.ref(basePath() + (sub ? '/' + sub : '')); }
  function canClose() { try { return !!currentUser && (currentUser.role === 'master' || userHasPermission('archive.close')); } catch (e) { return false; } }
  function hp(k) { try { return typeof hasAnyPermission === 'function' && hasAnyPermission(k); } catch (e) { return false; } }
  /* Cada pestaña del archivo solo con su permiso de consulta (o el cierre de año, que lo ve todo) */
  var TAB_PERM = { ventas: ['purchases.view', 'purchases.edit', 'purchases.delete'], valesManuales: ['vouchers.view', 'vouchers.edit', 'vouchers.delete'], movimientos: ['movements.view', 'movements.edit'] };
  function canTab(t) { return canClose() || hp(TAB_PERM[t] || []); }
  function isOnline() { try { return !!(firebaseReady && firebaseDB && firebaseConnectionIsUp && firebaseRoomRef); } catch (e) { return false; } }
  function dateMs(col, it) { return window.compraRecordDateMs ? window.compraRecordDateMs(col, it) : 0; }
  function yearOf(col, it) { var t = dateMs(col, it); return t ? new Date(t).getFullYear() : 0; }
  function fmtDate(ms) { if (!ms) return ''; var d = new Date(ms); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
  function isoDate(ms) { var d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function list(v) { return Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []); }
  function piezas(v) { return (v.items || []).reduce(function (s, i) { return s + (parseFloat(i.cantidad) || 0); }, 0); }
  function solicitante(v) { return v.cliente || v.area || v.solicitante || v.departamento || ''; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var st = { index: null, anio: null, data: null, tab: 'ventas', q: '', busy: false, loadingYear: null };

  /* ---------- Menú y sección ---------- */
  function mkUI() {
    var nav = $('#sidebar nav');
    if (nav && !$('#nav-archivo')) {
      nav.insertAdjacentHTML('beforeend', '<a onclick="showSection(\'archivo\')" id="nav-archivo" data-permission="purchases.view|movements.view|vouchers.view|archive.close"><i class="fas fa-box-archive"></i><span>Archivo histórico</span></a>');
    }
    var c = $('#content');
    if (c && !$('#section-archivo')) {
      var d = document.createElement('div');
      d.id = 'section-archivo'; d.className = 'section'; d.style.display = 'none';
      c.appendChild(d);
    }
  }
  var origShow = window.showSection;
  window.showSection = function (n) {
    var r = origShow.apply(this, arguments);
    if (n === 'archivo') { var t = $('#page-title'); if (t) t.innerHTML = '<i class="fas fa-box-archive"></i> ARCHIVO HISTÓRICO'; render(); loadIndex(); }
    return r;
  };

  /* ---------- Lectura del archivo ---------- */
  async function loadIndex() {
    if (!isOnline()) { st.index = null; render(); return; }
    try {
      var r = await fbWithTimeout(aref('indice').once('value'), 15000);
      st.index = r && r.__timeout ? null : (r.val() || {});
    } catch (e) { st.index = null; }
    render();
  }
  async function loadYear(y) {
    if (!isOnline()) { T('Para consultar el archivo se necesita internet.', 'warning'); return; }
    st.loadingYear = y; render();
    try {
      var r = await fbWithTimeout(aref(String(y)).once('value'), 60000);
      if (r && r.__timeout) throw new Error('tiempo de espera');
      var v = r.val() || {};
      st.anio = y;
      st.data = { ventas: list(v.ventas), valesManuales: list(v.valesManuales), movimientos: list(v.movimientos) };
      st.data.ventas.sort(function (a, b) { return dateMs('ventas', b) - dateMs('ventas', a); });
      st.data.valesManuales.sort(function (a, b) { return dateMs('valesManuales', b) - dateMs('valesManuales', a); });
      st.data.movimientos.sort(function (a, b) { return dateMs('movimientos', b) - dateMs('movimientos', a); });
    } catch (e) { T('No se pudo leer el archivo de ' + y + ': ' + (e && e.message || e), 'error'); }
    st.loadingYear = null; render();
  }

  /* ---------- Pantalla ---------- */
  function rowsFor(tab) {
    var q = st.q.trim().toLowerCase();
    var arr = (st.data && st.data[tab]) || [];
    if (!q) return arr;
    return arr.filter(function (x) {
      var h = tab === 'movimientos'
        ? [x.folio, x.clave, x.desc, x.note, x.cliente, x.type].join(' ')
        : [x.folio, solicitante(x), x.fecha, (x.items || []).map(function (i) { return (i.clave || '') + ' ' + (i.descripcion || i.desc || ''); }).join(' ')].join(' ');
      return h.toLowerCase().indexOf(q) >= 0;
    });
  }
  function tableHtml(tab) {
    var rows = rowsFor(tab), shown = rows.slice(0, 300), h = '';
    if (tab === 'movimientos') {
      h = '<table class="data-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Clave</th><th>Descripción</th><th style="text-align:right">Cantidad</th><th>Folio</th><th>Nota</th></tr></thead><tbody>' +
        shown.map(function (m) { return '<tr><td>' + fmtDate(dateMs('movimientos', m)) + '</td><td>' + esc(typeof getMovementTypeLabel === 'function' ? getMovementTypeLabel(m.type) : m.type) + '</td><td>' + esc(m.clave) + '</td><td>' + esc(m.desc) + '</td><td style="text-align:right">' + esc(m.qty) + '</td><td>' + esc(m.folio) + '</td><td>' + esc(m.note) + '</td></tr>'; }).join('') + '</tbody></table>';
    } else {
      var isVale = tab === 'valesManuales';
      h = '<table class="data-table"><thead><tr><th>Folio</th><th>Fecha</th><th>Solicitante</th><th style="text-align:right">Piezas</th><th></th></tr></thead><tbody>' +
        shown.map(function (v) { return '<tr><td><b>' + esc(v.folio) + '</b></td><td>' + fmtDate(dateMs(tab, v)) + '</td><td>' + esc(solicitante(v)) + '</td><td style="text-align:right">' + piezas(v) + '</td><td><button class="btn btn-outline btn-sm" data-ver="' + (isVale ? 'vale' : 'venta') + '" data-id="' + esc(v.id) + '"><i class="fas fa-eye"></i> Ver</button></td></tr>'; }).join('') + '</tbody></table>';
    }
    if (!rows.length) h = '<p style="padding:14px;color:var(--text-muted,#64748b)">' + (st.q ? 'Sin resultados para la búsqueda.' : 'No hay registros de este tipo en ' + st.anio + '.') + '</p>';
    else if (rows.length > shown.length) h += '<p style="padding:8px 4px;font-size:.82rem;color:var(--text-muted,#64748b)">Se muestran 300 de ' + rows.length + '. Usa la búsqueda o exporta a Excel para ver todo.</p>';
    return h;
  }
  function closeYearOptions() {
    var cur = new Date().getFullYear();
    var corte = window.compraCorte ? window.compraCorte() : { hasta: 0 };
    var minY = cur;
    [['movimientos', movimientos], ['ventas', ventas], ['valesManuales', valesManuales]].forEach(function (pair) {
      (pair[1] || []).forEach(function (it) { var y = yearOf(pair[0], it); if (y && y < minY) minY = y; });
    });
    var out = [];
    for (var y = cur - 1; y >= minY; y--) { if (new Date(y + 1, 0, 1).getTime() > (corte.hasta || 0)) out.push(y); }
    return out;
  }
  function countBefore(hasta) {
    var n = { movimientos: 0, ventas: 0, valesManuales: 0 };
    [['movimientos', movimientos], ['ventas', ventas], ['valesManuales', valesManuales]].forEach(function (pair) {
      (pair[1] || []).forEach(function (it) { var t = dateMs(pair[0], it); if (t && t < hasta) n[pair[0]]++; });
    });
    return n;
  }
  function render() {
    var sec = $('#section-archivo'); if (!sec || sec.style.display !== 'block') return;
    var corte = window.compraCorte ? window.compraCorte() : { hasta: 0, info: null };
    var h = '<div class="net-box" style="margin-bottom:14px"><div class="net-box-title"><i class="fas fa-box-archive"></i> Archivo histórico</div>' +
      '<div class="net-box-sub">Los movimientos, compras y vales de años cerrados se guardan aquí, fuera de la información que se descarga al entrar. Así la app abre rápido aunque pasen los años. Las existencias y el Kardex no cambian.</div>' +
      '<p style="margin:10px 0 0;font-size:.88rem">' + (corte.hasta
        ? '<i class="fas fa-circle-check" style="color:#16a34a"></i> Último cierre: <b>año ' + esc(corte.info && corte.info.anio) + '</b>. En la sala está la información desde el <b>' + fmtDate(corte.hasta) + '</b>.'
        : '<i class="fas fa-circle-info"></i> Todavía no se ha cerrado ningún año: toda la información está en la sala.') + '</p></div>';

    // Años archivados
    h += '<div class="net-box" style="margin-bottom:14px"><div class="net-box-title">Consultar un año</div>';
    if (!isOnline()) h += '<div class="net-box-sub">Para consultar el archivo se necesita internet.</div>';
    else if (st.index === null) h += '<div class="net-box-sub">Cargando…</div>';
    else {
      var years = Object.keys(st.index || {}).filter(function (k) { return /^\d{4}$/.test(k); }).sort().reverse();
      if (!years.length) h += '<div class="net-box-sub">Aún no hay años en el archivo.</div>';
      else h += '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">' + years.map(function (y) {
        var i = st.index[y] || {};
        var on = String(st.anio) === y;
        return '<button class="btn ' + (on ? 'btn-primary' : 'btn-outline') + '" data-anio="' + y + '">' + (st.loadingYear === Number(y) ? '<i class="fas fa-spinner fa-spin"></i> ' : '') + '<b>' + y + '</b> <span style="font-size:.78rem;opacity:.8">· ' + (i.ventas || 0) + ' compras · ' + (i.valesManuales || 0) + ' vales · ' + (i.movimientos || 0) + ' mov.</span></button>';
      }).join('') + '</div>';
    }
    h += '</div>';

    if (st.data) {
      var tabs = [['ventas', 'Compras', st.data.ventas.length], ['valesManuales', 'Vales manuales', st.data.valesManuales.length], ['movimientos', 'Movimientos', st.data.movimientos.length]].filter(function (t) { return canTab(t[0]); });
      if (!canTab(st.tab) && tabs.length) st.tab = tabs[0][0];
      h += '<div class="net-box" style="margin-bottom:14px"><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">' +
        '<div class="net-box-title" style="margin:0">Año ' + st.anio + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="arc-q" type="search" placeholder="Buscar folio, clave, descripción, solicitante…" value="' + esc(st.q) + '" style="min-width:260px;padding:8px 10px;border-radius:8px;border:1px solid var(--border,#cbd5e1)">' +
        (hp(['reports.export']) ? '<button class="btn btn-outline" id="arc-xls"><i class="fas fa-file-excel"></i> Exportar a Excel</button>' : '') + '</div></div>' +
        '<div style="display:flex;gap:6px;margin:12px 0">' + tabs.map(function (t) { return '<button class="btn ' + (st.tab === t[0] ? 'btn-primary' : 'btn-outline') + ' btn-sm" data-tab="' + t[0] + '">' + t[1] + ' (' + t[2] + ')</button>'; }).join('') + '</div>' +
        '<div class="table-responsive" id="arc-table">' + (canTab(st.tab) ? tableHtml(st.tab) : '') + '</div></div>';
    }

    // Cierre de año (solo administradores)
    if (canClose()) {
      var opts = closeYearOptions();
      h += '<div class="net-box" style="margin-bottom:14px;border-left:4px solid #b45309"><div class="net-box-title"><i class="fas fa-calendar-check"></i> Cierre de año</div>' +
        '<div class="net-box-sub">Pasa al archivo todo lo anterior al 1 de enero del año siguiente al elegido. Antes de cerrar: <b>todas las computadoras deben estar actualizadas a esta versión y con internet</b>, y nadie debe estar capturando en ese momento.</div>';
      if (!opts.length) h += '<p style="margin:10px 0 0;font-size:.88rem">No hay años anteriores pendientes de cerrar.</p>';
      else {
        var sel = Number($('#arc-cierre') && $('#arc-cierre').value) || opts[0];
        var n = countBefore(new Date(sel + 1, 0, 1).getTime());
        h += '<div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:10px"><label>Cerrar hasta el año <select id="arc-cierre" style="padding:7px 10px;border-radius:8px">' +
          opts.map(function (y) { return '<option value="' + y + '"' + (y === sel ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' +
          '<span style="font-size:.85rem">Se archivarán <b>' + n.ventas + '</b> compras, <b>' + n.valesManuales + '</b> vales y <b>' + n.movimientos + '</b> movimientos.</span>' +
          '<button class="btn btn-primary" id="arc-cerrar"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? '<i class="fas fa-spinner fa-spin"></i> Cerrando…' : '<i class="fas fa-lock"></i> Cerrar año y archivar') + '</button></div>' +
          '<p id="arc-progreso" style="margin:8px 0 0;font-size:.84rem;color:#b45309"></p>';
      }
      h += '</div>';
    }
    sec.innerHTML = h;
    bind(sec);
  }
  function bind(sec) {
    sec.querySelectorAll('[data-anio]').forEach(function (b) { b.onclick = function () { st.q = ''; st.tab = 'ventas'; loadYear(Number(b.dataset.anio)); }; });
    sec.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { st.tab = b.dataset.tab; render(); }; });
    var q = sec.querySelector('#arc-q');
    if (q) q.oninput = function () { st.q = q.value; var t = sec.querySelector('#arc-table'); if (t) t.innerHTML = tableHtml(st.tab); bindVer(sec); };
    var x = sec.querySelector('#arc-xls'); if (x) x.onclick = exportExcel;
    var s = sec.querySelector('#arc-cierre'); if (s) s.onchange = render;
    var c = sec.querySelector('#arc-cerrar'); if (c) c.onclick = function () { cerrarAnio(Number(sec.querySelector('#arc-cierre').value)); };
    bindVer(sec);
  }
  function bindVer(sec) {
    sec.querySelectorAll('[data-ver]').forEach(function (b) {
      b.onclick = function () {
        var tab = b.dataset.ver === 'vale' ? 'valesManuales' : 'ventas';
        var v = (st.data[tab] || []).find(function (x) { return String(x.id) === b.dataset.id; });
        if (!v) return;
        if (tab === 'ventas') viewVenta(v.id, v); else viewValeManual(v.id, v);
      };
    });
  }

  /* ---------- Exportar ---------- */
  async function exportExcel() {
    if (!st.data) return;
    if (!hp(['reports.export']) || !canTab(st.tab)) { T('No tienes permiso para exportar.', 'error'); return; }
    var tab = st.tab, rows = rowsFor(tab);
    var name = 'Archivo_' + st.anio + '_' + (tab === 'ventas' ? 'Compras' : tab === 'valesManuales' ? 'Vales' : 'Movimientos') + '.xlsx';
    var head, data;
    if (tab === 'movimientos') {
      head = ['Fecha', 'Tipo', 'Clave', 'Descripción', 'Cantidad', 'Folio', 'Solicitante', 'Nota'];
      data = rows.map(function (m) { return [fmtDate(dateMs('movimientos', m)), typeof getMovementTypeLabel === 'function' ? getMovementTypeLabel(m.type) : m.type, m.clave || '', m.desc || '', Number(m.qty) || 0, m.folio || '', m.cliente || '', m.note || '']; });
    } else {
      head = ['Folio', 'Fecha', 'Solicitante', 'Clave', 'Descripción', 'Cantidad'];
      data = [];
      rows.forEach(function (v) { (v.items && v.items.length ? v.items : [{}]).forEach(function (i) { data.push([v.folio || '', fmtDate(dateMs(tab, v)), solicitante(v), i.clave || '', i.descripcion || i.desc || '', Number(i.cantidad) || 0]); }); });
    }
    var blob;
    if (typeof ExcelJS !== 'undefined') {
      var wb = new ExcelJS.Workbook(); var ws = wb.addWorksheet('Archivo ' + st.anio);
      ws.addRow(head).font = { bold: true };
      data.forEach(function (r) { ws.addRow(r); });
      ws.columns.forEach(function (c, i) { c.width = [12, 12, 22, 14, 48, 10, 22, 30][i] || 16; });
      blob = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    } else {
      var csv = [head].concat(data).map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
      blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }); name = name.replace('.xlsx', '.csv');
    }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  /* ---------- Cierre de año ---------- */
  function progress(t) { var p = $('#arc-progreso'); if (p) p.textContent = t; }
  async function chunkedUpdate(ref, entries, label, size) {
    size = size || 400;
    for (var i = 0; i < entries.length; i += size) {
      var obj = {};
      entries.slice(i, i + size).forEach(function (e) { obj[e[0]] = e[1]; });
      var r = await fbWithTimeout(ref.update(obj), 60000);
      if (r && r.__timeout) throw new Error('Firebase no respondió a tiempo (' + label + ').');
      progress(label + ': ' + Math.min(i + size, entries.length) + ' de ' + entries.length);
    }
  }
  async function cerrarAnio(anio) {
    if (st.busy) return;
    if (!canClose()) { T('Necesitas el permiso «Cierre de año».', 'error'); return; }
    if (!isOnline()) { T('Para cerrar un año se necesita internet.', 'error'); return; }
    var hasta = new Date(anio + 1, 0, 1).getTime();
    var c = window.compraCorte();
    if (c.hasta >= hasta) { T('Ese año ya está cerrado.', 'warning'); return; }
    var n0 = countBefore(hasta);
    if (!confirm('¿Cerrar hasta el año ' + anio + '?\n\nSe pasarán al archivo ' + n0.ventas + ' compras, ' + n0.valesManuales + ' vales y ' + n0.movimientos + ' movimientos anteriores al ' + fmtDate(hasta) + '.\nLas existencias y el Kardex no cambian; esa información se podrá consultar aquí.\n\nAntes: todas las computadoras actualizadas y nadie capturando.')) return;
    st.busy = true; render();
    try {
      // 1) Todo lo pendiente, combinado y enviado
      progress('Enviando y combinando lo pendiente…');
      await broadcastFullSync(true, false);
      await sleep(800);
      if (typeof _pendingCloudSync !== 'undefined' && _pendingCloudSync) throw new Error('Hay cambios sin enviar; revisa la conexión e intenta de nuevo.');
      var roomRef = firebaseRoomRef, roomPath = firebaseListeningPath;
      // La sala debe tener ya el formato con clave por registro
      var cols = ['movimientos', 'ventas', 'valesManuales'];
      for (var ci = 0; ci < cols.length; ci++) {
        var raw = await fbWithTimeout(roomRef.child('data/' + cols[ci]).once('value'), 20000);
        var rv = raw && !raw.__timeout ? raw.val() : null;
        if (rv && !isKeyedNode(rv)) throw new Error('La información todavía tiene el formato anterior; espera un minuto (se convierte sola) e intenta de nuevo.');
      }
      // 2) Qué se archiva
      var sel = { movimientos: [], ventas: [], valesManuales: [] };
      movimientos.forEach(function (m) { var t = dateMs('movimientos', m); if (t && t < hasta) sel.movimientos.push(m); });
      ventas.forEach(function (v) { var t = dateMs('ventas', v); if (t && t < hasta) sel.ventas.push(v); });
      valesManuales.forEach(function (v) { var t = dateMs('valesManuales', v); if (t && t < hasta) sel.valesManuales.push(v); });
      // 3) Saldo de apertura de cada material al corte
      progress('Calculando saldos al ' + fmtDate(hasta) + '…');
      var now = serverNow();
      var byP = new Map();
      var asig = new Map(), esAsig = window.cadEsAsignacion || function () { return false; };
      sel.movimientos.forEach(function (m) {
        var k = String(m.productId);
        if (esAsig(m)) { if (!asig.has(k)) asig.set(k, []); asig.get(k).push(m); return; }
        if (m.kardexVersion !== 1) return; if (!byP.has(k)) byP.set(k, []); byP.get(k).push(m);
      });
      var nuevos = [];
      products.forEach(function (p) {
        var led = p && byP.get(String(p.id));
        var asg = p && asig.get(String(p.id));
        if (!led && !asg) return;
        led = led || [];
        ensureKardexBaseline(p);
        led.sort(function (a, b) { return kardexMovTime(a) - kardexMovTime(b); });
        var s = kardexWalk(p, led, null);
        // Lotes y caducidades: el saldo de cada lote al corte pasa al año nuevo
        var apLotes = typeof window.cadAperturaAl === 'function' ? window.cadAperturaAl(p, led.concat(asg || []).sort(function (a, b) { return kardexMovTime(a) - kardexMovTime(b); })) : null;
        nuevos.push(Object.assign({}, p, apLotes && (apLotes.length || p.lotesApertura) ? { lotesApertura: apLotes } : {}, {
          kardexOpeningQty: Math.round(s.quantity * 1000) / 1000,
          kardexOpeningCost: Math.max(0, Number(s.averageCost) || 0),
          kardexOpeningDate: isoDate(hasta),
          kardexBaselineNote: 'Saldo al cierre del año ' + anio + ' (existencia y costo promedio al ' + fmtDate(hasta) + ').',
          kardexCorte: hasta,
          kardexUpdatedAt: now,
          updatedAt: Math.max(now, (Number(p.updatedAt) || 0) + 1)
        }));
      });
      // 4) Copia al archivo (si falla aquí, todavía no se quitó nada)
      var entries = [], idx = {};
      cols.forEach(function (col) {
        sel[col].forEach(function (it) {
          var y = yearOf(col, it) || anio;
          entries.push([y + '/' + col + '/' + fbItemKey(it.id), cleanFirebaseValue(it)]);
          idx[y] = idx[y] || { movimientos: 0, ventas: 0, valesManuales: 0 };
          idx[y][col]++;
        });
      });
      await chunkedUpdate(aref(), entries, 'Copiando al archivo');
      for (var y in idx) {
        await fbWithTimeout(aref('indice/' + y).transaction(function (cur) {
          cur = cur || {};
          return { movimientos: (cur.movimientos || 0) + idx[y].movimientos, ventas: (cur.ventas || 0) + idx[y].ventas, valesManuales: (cur.valesManuales || 0) + idx[y].valesManuales, actualizado: now };
        }), 20000);
      }
      if (firebaseRoomRef !== roomRef || firebaseListeningPath !== roomPath) throw new Error('Se cambió de almacén durante el cierre; vuelve a intentarlo.');
      // 5) Corte + saldos nuevos, en una sola escritura
      progress('Publicando el cierre…');
      var corte = { hasta: hasta, anio: anio, hechoEn: now, por: (currentUser && (currentUser.username || currentUser.name)) || '', registros: entries.length };
      var up = { 'data/corte': corte, meta: { clientId: firebaseClientId, writtenAt: now, source: 'firebase' } };
      nuevos.forEach(function (p) { up['data/products/' + fbItemKey(p.id)] = cleanFirebaseValue(p); });
      var w = await fbWithTimeout(roomRef.update(up), 60000);
      if (w && w.__timeout) throw new Error('Firebase no respondió a tiempo al publicar el cierre.');
      // En este equipo
      var map = new Map(nuevos.map(function (p) { return [String(p.id), p]; }));
      products = products.map(function (p) { return (p && map.get(String(p.id))) || p; });
      window.compraSetCorte(corte);
      if (typeof recordLocalVersions === 'function') recordLocalVersions();
      // 6) Quitar de la sala lo que ya está archivado
      var removals = [];
      cols.forEach(function (col) { sel[col].forEach(function (it) { removals.push(['data/' + col + '/' + fbItemKey(it.id), null]); }); });
      await chunkedUpdate(roomRef, removals, 'Liberando la sala', 500);
      try { reconcileStockWithKardex(); } catch (e) {}
      await saveLocalData();
      try { refreshCurrentView(); } catch (e) {}
      progress('');
      T('Año ' + anio + ' cerrado: ' + entries.length + ' registros pasaron al archivo. Existencias sin cambios.', 'success');
      st.index = null; loadIndex();
    } catch (e) {
      progress('');
      T('No se completó el cierre: ' + (e && e.message || e), 'error');
    }
    st.busy = false; render();
  }
  window.compraCerrarAnio = cerrarAnio;
  window.compraArchivoLoadYear = loadYear;

  mkUI();
  var oRole = window.applyUserRole;
  if (typeof oRole === 'function') window.applyUserRole = function () { var r = oRole.apply(this, arguments); mkUI(); return r; };
})();
