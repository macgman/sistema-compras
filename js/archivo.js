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
        shown.map(function (v) { return '<tr><td><b>' + esc(v.folio) + '</b></td><td>' + fmtDate(dateMs(tab, v)) + '</td><td>' + esc(solicitante(v)) + '</td><td style="text-align:right">' + piezas(v) + '</td><td style="white-space:nowrap"><button class="btn btn-outline btn-sm" data-ver="' + (isVale ? 'vale' : 'venta') + '" data-id="' + esc(v.id) + '"><i class="fas fa-eye"></i> Ver</button>' + (isAdmin() ? ' <button class="btn btn-primary btn-sm" data-corr="' + (isVale ? 'vale' : 'venta') + '" data-id="' + esc(v.id) + '"><i class="fas fa-edit"></i> Modificar</button>' : '') + (Array.isArray(v.archivoCorrecciones) && v.archivoCorrecciones.length ? ' <span title="Corregido después del cierre" style="font-size:11px;font-weight:800;color:#92400e">CORREGIDO</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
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
    var c = sec.querySelector('#arc-cerrar'); if (c) c.onclick = function () { window.compraCerrarAnio(Number(sec.querySelector('#arc-cierre').value)); };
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
    });    sec.querySelectorAll('[data-corr]').forEach(function (b) {
      b.onclick = function () {
        var tab = b.dataset.corr === 'vale' ? 'valesManuales' : 'ventas';
        var v = (st.data[tab] || []).find(function (x) { return String(x.id) === b.dataset.id; });
        if (v && window.compraCorregirArchivo) window.compraCorregirArchivo(Object.assign({}, v, { _alm: alm(), _col: tab, _anio: st.anio }));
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

  /* =============================================================
     AÑOS CERRADOS EN EL HISTORIAL DE COMPRAS + CORRECCIÓN (solo administrador)
     · El Historial ofrece «Año en curso» o un año cerrado. Un año cerrado se lee
       del archivo de CADA almacén (el que no se pueda leer se avisa).
     · Corregir un registro archivado (solo administrador): cambia sus datos y
       cantidades; la diferencia se aplica HOY con un movimiento del Kardex
       («Corrección de año cerrado»), así existencias y Kardex quedan cuadrados.
     ============================================================= */
  var ALMS = [['ALM1', 'Almacén principal'], ['ALM2', 'Almacén nuevo']];
  function almName(a) { var f = ALMS.find(function (x) { return x[0] === a; }); return f ? f[1] : String(a || ''); }
  function archBase(a) { return a === 'ALM1' ? 'compraPro/ext/' + room() + '/archivo' : 'compraPro/almacenes/' + room() + '/' + a + '/archivo'; }
  function isAdmin() { try { return !!currentUser && (currentUser.role === 'admin' || currentUser.role === 'master'); } catch (e) { return false; } }
  function money2(n) { return '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  var hv = { years: null, loadingYears: false, cache: {}, loading: null };

  async function hvLoadYears() {
    if (hv.loadingYears || !isOnline()) return;
    hv.loadingYears = true;
    var ys = {};
    var c = window.compraCorte ? window.compraCorte() : { info: null };
    if (c && c.info && c.info.anio) ys[c.info.anio] = 1;
    for (var i = 0; i < ALMS.length; i++) {
      try {
        var r = await fbWithTimeout(firebaseDB.ref(archBase(ALMS[i][0]) + '/indice').once('value'), 15000);
        var v = r && !r.__timeout ? (r.val() || {}) : {};
        Object.keys(v).forEach(function (y) { if (/^\d{4}$/.test(y)) ys[y] = 1; });
      } catch (e) { /* sin acceso a ese almacén */ }
    }
    hv.years = Object.keys(ys).map(Number).sort(function (a, b) { return b - a; });
    hv.loadingYears = false;
    hvPaintSelect();
  }
  function hvPaintSelect() {
    var tb = document.querySelector('#section-historial-ventas .toolbar');
    if (!tb) return;
    var sel = document.getElementById('hv-anio');
    if (!sel) {
      sel = document.createElement('select');
      sel.id = 'hv-anio'; sel.title = 'Año a consultar';
      sel.setAttribute('aria-label', 'Año a consultar');
      sel.onchange = function () { if (typeof filterHistorialVentas === 'function') filterHistorialVentas(); else renderHistorialVentas(); };
      var sort = document.getElementById('hv-sort');
      if (sort && sort.parentNode === tb) tb.insertBefore(sel, sort); else tb.appendChild(sel);
    }
    var cur = sel.value, y0 = new Date().getFullYear();
    var opts = '<option value="">Año en curso (' + y0 + ')</option>' + (hv.years || []).map(function (y) { return '<option value="' + y + '">' + y + ' · año cerrado (archivo)</option>'; }).join('');
    if (sel.innerHTML !== opts) { sel.innerHTML = opts; sel.value = (hv.years || []).indexOf(Number(cur)) >= 0 ? cur : ''; }
    sel.style.display = (hv.years && hv.years.length) ? '' : 'none';
  }
  window.compraHvArchivoActivo = function () { var s = document.getElementById('hv-anio'); return !!(s && s.value); };

  async function hvLoad(y, force) {
    if (!force && hv.cache[y]) return hv.cache[y];
    if (!isOnline()) { T('Para consultar años cerrados se necesita internet.', 'warning'); return null; }
    if (hv.loading === y) return null;
    hv.loading = y;
    var recs = [], sinAcceso = [];
    for (var i = 0; i < ALMS.length; i++) {
      var a = ALMS[i][0];
      try {
        var r = await fbWithTimeout(firebaseDB.ref(archBase(a) + '/' + y).once('value'), 60000);
        if (r && r.__timeout) throw new Error('tiempo de espera');
        var v = r.val() || {};
        list(v.ventas).forEach(function (x) { recs.push(Object.assign({}, x, { _alm: a, _col: 'ventas', _anio: y })); });
        list(v.valesManuales).forEach(function (x) { recs.push(Object.assign({}, x, { _alm: a, _col: 'valesManuales', _anio: y })); });
      } catch (e) { sinAcceso.push(almName(a)); }
    }
    hv.cache[y] = { recs: recs, sinAcceso: sinAcceso };
    hv.loading = null;
    return hv.cache[y];
  }
  function folioN(f) { var m = String(f || '').match(/(\d+)\s*$/); return m ? Number(m[1]) : -1; }
  function limpio(x) { var o = {}; Object.keys(x).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = x[k]; }); return o; }

  window.compraHvArchivoRender = async function () {
    var box = document.getElementById('hv-list'); if (!box) return;
    var y = Number(document.getElementById('hv-anio').value);
    var data = hv.cache[y];
    if (!data) {
      box.innerHTML = '<div class="stat-card" style="display:flex;gap:10px;align-items:center"><i class="fas fa-spinner fa-spin"></i> Cargando el archivo de ' + y + ' de los almacenes…</div>';
      data = await hvLoad(y);
      if (!data) { box.innerHTML = '<div class="stat-card">No se pudo cargar el archivo de ' + y + '. Revisa la conexión e intenta de nuevo.</div>'; return; }
      if (Number(document.getElementById('hv-anio').value) !== y) return;
    }
    var q = typeof normalizeSearchText === 'function' ? normalizeSearchText(document.getElementById('hv-search').value) : '';
    var sort = (document.getElementById('hv-sort') || {}).value || '';
    var canV = hp(['purchases.view', 'purchases.edit', 'purchases.delete']), canVa = hp(['vouchers.view', 'vouchers.edit', 'vouchers.delete']);
    var rows = data.recs.filter(function (v) {
      var isVale = v._col === 'valesManuales';
      if (isVale ? !canVa : !canV) return false;
      if (sort === 'solo-venta' && isVale) return false;
      if (sort === 'solo-vale' && !isVale) return false;
      if (!q) return true;
      return normalizeSearchText([v.folio, v.cliente, v.trabajador, v.departamento, v.compra, v.tipo, almName(v._alm), (v.items || []).map(function (i) { return (i.clave || '') + ' ' + (i.descripcion || ''); }).join(' ')].join(' ')).indexOf(q) >= 0;
    });
    rows.sort(function (a, b) {
      if (sort === 'total-desc') return (Number(b.total) || 0) - (Number(a.total) || 0);
      if (sort === 'total-asc') return (Number(a.total) || 0) - (Number(b.total) || 0);
      var ta = dateMs(a._col, a), tb = dateMs(b._col, b);
      if (sort === 'antiguo') return ta - tb;
      if (sort === 'reciente') return tb - ta;
      var ma = String(a.fecha || '').slice(0, 7), mb = String(b.fecha || '').slice(0, 7);
      if (ma !== mb) return mb < ma ? -1 : 1;
      return folioN(b.folio) - folioN(a.folio) || tb - ta;
    });
    var shown = rows.slice(0, 200), adm = isAdmin(), activo = alm();
    var aviso = '<div class="stat-card" style="margin-bottom:12px;border-left:5px solid #64748b;background:linear-gradient(90deg,rgba(100,116,139,.08),transparent 45%)"><b><i class="fas fa-box-archive"></i> Año ' + y + ' cerrado</b> · ' + rows.length + ' registro(s) de ' + ALMS.map(function (a) { return a[1]; }).join(' y ') + '. Solo consulta' + (adm ? '; como administrador puedes corregir un registro con «Modificar».' : '.') +
      (data.sinAcceso.length ? '<br><small style="color:#b45309">No tienes acceso al archivo de: ' + esc(data.sinAcceso.join(', ')) + '.</small>' : '') + '</div>';
    box.innerHTML = aviso + (shown.map(function (v) {
      var isVale = v._col === 'valesManuales';
      var nombre = isVale ? (v.departamento || v.trabajador || 'Sin departamento') : (v.cliente || 'Sin solicitante');
      var otro = v._alm !== activo;
      var corr = Array.isArray(v.archivoCorrecciones) && v.archivoCorrecciones.length;
      return '<div class="stat-card hv-arch-card" style="margin-bottom:15px;display:flex;justify-content:space-between;align-items:center;gap:12px">' +
        '<div style="min-width:0"><strong>' + esc(v.folio) + '</strong> - ' + esc(nombre) +
        ' <span style="display:inline-block;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:800;background:' + (v._alm === 'ALM1' ? '#e0e7ff;color:#3730a3' : '#e0f2fe;color:#075985') + '">' + esc(almName(v._alm).toUpperCase()) + '</span>' +
        ' <span style="display:inline-block;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:800;background:#f1f5f9;color:#475569">AÑO CERRADO ' + y + '</span>' +
        (corr ? ' <span style="display:inline-block;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:800;background:#fef3c7;color:#92400e" title="Corregido después del cierre">CORREGIDO</span>' : '') +
        '<br><small style="color:#64748b">' + esc(v.fecha || '') + ' | ' + ((v.items || []).length) + ' material(es) | ' + (isVale ? 'Vale manual' + (v.tipo ? ' | ' + esc(v.tipo) : '') : 'Venta') + '</small></div>' +
        '<div style="text-align:right;flex:none"><div style="font-weight:800;color:#059669;margin-bottom:8px">' + money2(v.total) + '</div><div style="display:flex;gap:8px;justify-content:flex-end">' +
        '<button type="button" class="btn btn-outline btn-sm" data-hva="ver" data-k="' + esc(v._alm + '|' + v._col + '|' + v.id) + '"><i class="fas fa-eye"></i> Ver</button>' +
        (adm ? '<button type="button" class="btn btn-primary btn-sm" data-hva="corr" data-k="' + esc(v._alm + '|' + v._col + '|' + v.id) + '" title="' + (otro ? 'Pertenece a ' + esc(almName(v._alm)) + ': se corrige desde ese almacén' : 'Corregir este registro del año cerrado') + '"><i class="fas fa-edit"></i> Modificar</button>' : '') +
        '</div></div></div>';
    }).join('') || '<div class="stat-card">No hay registros en ' + y + (q ? ' con esa búsqueda' : '') + '.</div>') +
      (rows.length > shown.length ? '<p style="color:#64748b;font-size:.85rem">Se muestran 200 de ' + rows.length + '. Usa la búsqueda para encontrar los demás.</p>' : '');
    box.onclick = function (e) {
      var b = e.target.closest('[data-hva]'); if (!b) return;
      var parts = b.dataset.k.split('|'), rec = data.recs.find(function (x) { return x._alm === parts[0] && x._col === parts[1] && String(x.id) === parts.slice(2).join('|'); });
      if (!rec) return;
      if (b.dataset.hva === 'ver') { if (rec._col === 'ventas') viewVenta(rec.id, limpio(rec)); else viewValeManual(rec.id, limpio(rec)); }
      else corregir(rec);
    };
  };

  /* ---------- Corrección de un registro de un año cerrado ---------- */
  function corregir(rec) {
    if (!isAdmin()) { T('Solo el administrador puede corregir un año cerrado.', 'error'); return; }
    if (!isOnline()) { T('Para corregir un año cerrado se necesita internet.', 'error'); return; }
    if (rec._alm !== alm()) {
      if (confirm('Este registro es de ' + almName(rec._alm) + '. Para corregirlo hay que cambiarse a ese almacén (así se ajusta su inventario).\n\n¿Cambiar a ' + almName(rec._alm) + '?') && typeof window.switchAlmacen === 'function') window.switchAlmacen(rec._alm);
      return;
    }
    var isVale = rec._col === 'valesManuales', y = rec._anio;
    var old = JSON.parse(JSON.stringify(limpio(rec)));
    var items = (old.items || []).map(function (i) { return Object.assign({}, i); });
    var m = document.createElement('div');
    m.className = 'modal-overlay open'; m.id = 'arc-corr-m';
    m.innerHTML = '<div class="modal" style="max-width:980px;width:96vw"><div class="modal-header"><h3><i class="fas fa-edit"></i> Corregir ' + (isVale ? 'vale manual' : 'venta') + ' ' + esc(old.folio) + ' · año cerrado ' + y + '</h3><button class="close-modal" data-x aria-label="Cerrar">&times;</button></div>' +
      '<div style="padding:4px 2px 0">' +
      '<div style="background:#fef3c7;color:#92400e;border-radius:10px;padding:10px 12px;font-size:.86rem;margin-bottom:12px"><i class="fas fa-triangle-exclamation"></i> El año ' + y + ' ya está cerrado. Si cambias cantidades, la diferencia se aplica <b>hoy</b> en el inventario con un movimiento de Kardex «Corrección de año cerrado». El folio no se puede cambiar.</div>' +
      '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">' +
      '<div class="form-group"><label>Folio</label><input value="' + esc(old.folio) + '" disabled></div>' +
      '<div class="form-group"><label>Fecha (dentro de ' + y + ')</label><input type="date" id="acm-fecha" min="' + y + '-01-01" max="' + y + '-12-31" value="' + esc(String(old.fecha || '').slice(0, 10)) + '"></div>' +
      (isVale
        ? '<div class="form-group"><label>Trabajador</label><input id="acm-trab" value="' + esc(old.trabajador || '') + '"></div><div class="form-group"><label>Departamento</label><input id="acm-dep" value="' + esc(old.departamento || '') + '"></div><div class="form-group"><label>Cargo</label><input id="acm-cargo" value="' + esc(old.cargo || '') + '"></div>'
        : '<div class="form-group"><label>Solicitante / servicio</label><input id="acm-cli" value="' + esc(old.cliente || '') + '"></div><div class="form-group"><label>Nota / recibe</label><input id="acm-compra" value="' + esc(old.compra || '') + '"></div>') +
      '</div>' +
      '<div class="table-wrap" style="margin-top:12px"><table class="data-table"><thead><tr><th>Clave</th><th>Descripción</th><th style="text-align:right">Cantidad original</th><th style="text-align:right">Cantidad correcta</th><th style="text-align:right">Precio</th><th>Quitar</th></tr></thead><tbody>' +
      items.map(function (i, k) { return '<tr><td>' + esc(i.clave) + '</td><td>' + esc(i.descripcion || i.desc) + '</td><td style="text-align:right">' + esc(i.cantidad) + '</td><td style="text-align:right"><input type="number" min="0" step="any" data-q="' + k + '" value="' + esc(i.cantidad) + '" style="width:110px;text-align:right" aria-label="Cantidad correcta de ' + esc(i.clave) + '"></td><td style="text-align:right"><input type="number" min="0" step="any" data-p="' + k + '" value="' + esc(i.precio) + '" style="width:110px;text-align:right" aria-label="Precio de ' + esc(i.clave) + '"></td><td style="text-align:center"><input type="checkbox" data-del="' + k + '" aria-label="Quitar ' + esc(i.clave) + '"></td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '<div class="form-group" style="margin-top:12px"><label>Motivo de la corrección (obligatorio)</label><input id="acm-mot" maxlength="300" placeholder="Ej. se capturaron 10 en lugar de 1"></div>' +
      '<div id="acm-res" style="font-size:.86rem;color:#475569;margin:6px 0"></div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><button class="btn btn-outline" data-x>Cancelar</button><button class="btn btn-primary" id="acm-save"><i class="fas fa-save"></i> Guardar corrección</button></div></div></div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); };
    m.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = close; });
    var plan = function () {
      var out = items.map(function (i, k) {
        var del = m.querySelector('[data-del="' + k + '"]').checked;
        var q = del ? 0 : Number(m.querySelector('[data-q="' + k + '"]').value);
        var p = Number(m.querySelector('[data-p="' + k + '"]').value);
        return { i: i, del: del, q: q, p: p, d: (del ? 0 : q) - (Number(i.cantidad) || 0) };
      });
      var res = out.filter(function (o) { return Math.abs(o.d) > 1e-9; }).map(function (o) { return esc(o.i.clave || o.i.descripcion) + ': ' + (o.d > 0 ? 'salen ' + o.d + ' más' : 'regresan ' + (-o.d)); });
      m.querySelector('#acm-res').innerHTML = res.length ? '<b>Se ajustará hoy el inventario' + (isVale ? ' vale / donación' : '') + ':</b> ' + res.join(' · ') : 'Sin cambios de cantidad (no se mueve el inventario).';
      return out;
    };
    m.addEventListener('input', plan); m.addEventListener('change', plan); plan();
    m.querySelector('#acm-save').onclick = async function () {
      var btn = this; if (btn.disabled) return;
      var mot = m.querySelector('#acm-mot').value.trim();
      if (!mot) { T('Escribe el motivo de la corrección.', 'error'); m.querySelector('#acm-mot').focus(); return; }
      var fecha = m.querySelector('#acm-fecha').value;
      if (!fecha || fecha.slice(0, 4) !== String(y)) { T('La fecha debe quedar dentro de ' + y + '.', 'error'); return; }
      var out = plan();
      if (out.some(function (o) { return !o.del && (!Number.isFinite(o.q) || o.q < 0 || !Number.isFinite(o.p) || o.p < 0); })) { T('Revisa las cantidades y precios (no pueden ser negativos).', 'error'); return; }
      if (out.every(function (o) { return o.del || o.q === 0; })) { T('El registro debe conservar al menos un material con cantidad. Para quitarlo completo, consulta con el administrador del sistema.', 'error'); return; }
      // Validar existencias antes de tocar nada
      var ajustes = [];
      for (var k = 0; k < out.length; k++) {
        var o = out[k]; if (Math.abs(o.d) < 1e-9) continue;
        if (isVale) {
          if (!(old.inventarioAfectado && o.i.inventarioId !== undefined && o.i.afectaInventario !== false)) continue;
          var inv = (valesInventario || []).find(function (x) { return String(x.id) === String(o.i.inventarioId); });
          if (!inv) { T('El material ' + (o.i.clave || '') + ' ya no existe en el Inventario Vale / Donación.', 'error'); return; }
          if (o.d > 0 && (Number(inv.existencia) || 0) < o.d) { T('No hay existencia suficiente de ' + (o.i.clave || '') + ' en el Inventario Vale / Donación (hay ' + (Number(inv.existencia) || 0) + ').', 'error'); return; }
          ajustes.push({ inv: inv, o: o });
        } else {
          var p = products.find(function (x) { return String(x.id) === String(o.i.productId); });
          if (!p) { T('El material ' + (o.i.clave || '') + ' ya no existe en el inventario.', 'error'); return; }
          if (o.d > 0 && (Number(p.cantidad) || 0) < o.d) { T('No hay existencia suficiente de ' + (p.clave || '') + ' (hay ' + (Number(p.cantidad) || 0) + ').', 'error'); return; }
          ajustes.push({ p: p, o: o });
        }
      }
      btn.disabled = true;
      try {
        var now = Date.now(), quien = (currentUser && (currentUser.name || currentUser.username)) || '';
        var nuevo = Object.assign({}, old);
        nuevo.fecha = fecha;
        if (isVale) { nuevo.trabajador = m.querySelector('#acm-trab').value.trim(); nuevo.departamento = m.querySelector('#acm-dep').value.trim(); nuevo.cargo = m.querySelector('#acm-cargo').value.trim(); }
        else { nuevo.cliente = m.querySelector('#acm-cli').value.trim() || 'Sin especificar'; nuevo.compra = m.querySelector('#acm-compra').value.trim(); }
        nuevo.items = out.filter(function (o) { return !o.del && o.q > 0; }).map(function (o) { return Object.assign({}, o.i, { cantidad: o.q, precio: o.p }); });
        nuevo.total = nuevo.items.reduce(function (s2, i) { return s2 + (Number(i.cantidad) || 0) * (Number(i.precio) || 0); }, 0);
        nuevo.updatedAt = now;
        var resumen = out.filter(function (o) { return Math.abs(o.d) > 1e-9 || o.p !== Number(o.i.precio); }).map(function (o) { return (o.i.clave || '') + ' ' + (o.del ? 'quitado' : (o.i.cantidad + '→' + o.q + (o.p !== Number(o.i.precio) ? ' · $' + o.i.precio + '→$' + o.p : ''))); }).join('; ');
        nuevo.archivoCorrecciones = (Array.isArray(old.archivoCorrecciones) ? old.archivoCorrecciones : []).concat([{ at: now, por: quien, motivo: mot, cambios: resumen || 'datos generales' }]);
        // 1) El archivo primero: si falla, no se toca el inventario
        var w = await fbWithTimeout(firebaseDB.ref(archBase(rec._alm) + '/' + y + '/' + rec._col + '/' + fbItemKey(old.id)).set(cleanFirebaseValue(nuevo)), 20000);
        if (w && w.__timeout) throw new Error('Firebase no respondió a tiempo');
        // 2) La diferencia se aplica hoy
        var nota = 'Corrección de ' + (isVale ? 'vale ' : 'venta ') + old.folio + ' del año cerrado ' + y + ': ' + mot;
        ajustes.forEach(function (a) {
          if (a.p) {
            var before = Number(a.p.cantidad) || 0;
            a.p.cantidad = Math.max(0, before - a.o.d); a.p.updatedAt = now;
            addMov(a.o.d > 0 ? 'SALIDA' : 'ENTRADA', a.p.id, Math.abs(a.o.d), nota, old.folio, nuevo.cliente || '', { stockBefore: before, kardexSource: 'CORRECCION_ARCHIVO', ref: old.id, unitCost: Number(a.o.i.precio) || Number(a.p.precio) || 0 });
          } else {
            a.inv.existencia = (Number(a.inv.existencia) || 0) - a.o.d; a.inv.updatedAt = now;
          }
        });
        if (ajustes.length) { await saveLocalData(); try { broadcastFullSync(false, true).catch(function () {}); } catch (e) {} }
        var i2 = hv.cache[y] && hv.cache[y].recs.findIndex(function (x) { return x._alm === rec._alm && x._col === rec._col && String(x.id) === String(old.id); });
        if (i2 >= 0) hv.cache[y].recs[i2] = Object.assign({}, nuevo, { _alm: rec._alm, _col: rec._col, _anio: y });
        if (st.anio === y && st.data && st.data[rec._col]) { var i3 = st.data[rec._col].findIndex(function (x) { return String(x.id) === String(old.id); }); if (i3 >= 0) st.data[rec._col][i3] = nuevo; }
        close();
        if (window.compraArchivoOlvidar) window.compraArchivoOlvidar();
        T((isVale ? 'Vale ' : 'Venta ') + old.folio + ' de ' + y + ' corregido' + (ajustes.length ? '; el inventario se ajustó hoy con su movimiento de Kardex.' : '.'), 'success');
        try { if (window.compraHvArchivoActivo()) window.compraHvArchivoRender(); } catch (e) {}
        try { if (document.getElementById('section-archivo') && document.getElementById('section-archivo').style.display !== 'none') render(); } catch (e) {}
      } catch (e) {
        btn.disabled = false;
        T('No se pudo guardar la corrección: ' + (e && e.message || e), 'error');
      }
    };
  }
  window.compraCorregirArchivo = corregir;

  /* El selector de año aparece al abrir el Historial */
  var origShow2 = window.showSection;
  window.showSection = function (n) {
    var r = origShow2.apply(this, arguments);
    if (n === 'historial-ventas') { hvPaintSelect(); if (!hv.years) hvLoadYears().then(function () { if (window.compraHvArchivoActivo()) window.compraHvArchivoRender(); }); }
    return r;
  };
  /* Al cerrar un año se vuelve a leer la lista de años */
  var origCerrar = cerrarAnio;
  window.compraCerrarAnio = async function (a) { await origCerrar(a); hv.years = null; hv.cache = {}; if (window.compraArchivoOlvidar) window.compraArchivoOlvidar(); hvLoadYears(); };

  /* =============================================================
     LECTURA DEL ARCHIVO PARA REPORTES (solo consulta)
     Ventas por material, Kardex, Movimientos, Dashboard y los Excel
     incluyen los años cerrados del almacén activo cuando el periodo
     elegido los abarca. Cada año se descarga una vez y queda en memoria.
     · compraArchivoSync(desde, hasta) → lo que ya está cargado (y pide lo que falta;
       al llegar avisa con el evento «compra-archivo-listo»).
     · compraArchivoCargar(desde, hasta) → espera a que todo esté cargado (para exportar).
     ============================================================= */
  var arx = { idx: {}, idxP: {}, data: {}, dataP: {} };
  function arxYearsFor(a, desde, hasta) {
    var c = window.compraCorte ? window.compraCorte() : { hasta: 0, info: null };
    if (!c || !c.hasta) return [];
    var ultimo = (c.info && Number(c.info.anio)) || (new Date(c.hasta).getFullYear() - 1);
    var ys = (arx.idx[a] || []).filter(function (y) { return y <= ultimo; });
    return ys.filter(function (y) { return (!desde || desde <= y + '-12-31') && (!hasta || hasta >= y + '-01-01'); });
  }
  function arxAvisar() { try { document.dispatchEvent(new CustomEvent('compra-archivo-listo')); } catch (e) {} }
  function arxLoadIdx(a) {
    if (arx.idxP[a]) return arx.idxP[a];
    arx.idxP[a] = (async function () {
      var r = await fbWithTimeout(firebaseDB.ref(archBaseFor(a) + '/indice').once('value'), 15000);
      if (r && r.__timeout) throw new Error('tiempo de espera');
      var v = r.val() || {};
      arx.idx[a] = Object.keys(v).filter(function (y) { return /^\d{4}$/.test(y); }).map(Number).sort();
    })().catch(function (e) { delete arx.idxP[a]; throw e; });
    return arx.idxP[a];
  }
  function arxLoadYear(a, y) {
    var k = a + '|' + y;
    if (arx.dataP[k]) return arx.dataP[k];
    arx.dataP[k] = (async function () {
      var r = await fbWithTimeout(firebaseDB.ref(archBaseFor(a) + '/' + y).once('value'), 90000);
      if (r && r.__timeout) throw new Error('tiempo de espera');
      var v = r.val() || {}, tag = function (x) { return Object.assign({}, x, { _archivo: y }); };
      arx.data[k] = { ventas: list(v.ventas).map(tag), valesManuales: list(v.valesManuales).map(tag), movimientos: list(v.movimientos).map(tag) };
    })().catch(function (e) { delete arx.dataP[k]; throw e; });
    return arx.dataP[k];
  }
  function archBaseFor(a) { return a === 'ALM1' ? 'compraPro/ext/' + room() + '/archivo' : 'compraPro/almacenes/' + room() + '/' + a + '/archivo'; }
  window.compraArchivoSync = function (desde, hasta) {
    var a = alm(), out = { ventas: [], valesManuales: [], movimientos: [], years: [], pending: false, offline: false };
    var c = window.compraCorte ? window.compraCorte() : { hasta: 0 };
    if (!c || !c.hasta) return out;                                // sin cierre: nada archivado
    if (desde && desde >= isoDate(c.hasta)) return out;             // el periodo es solo del año abierto
    if (!isOnline() || typeof firebaseDB === 'undefined' || !firebaseDB) { out.offline = true; return out; }
    if (!arx.idx[a]) { out.pending = true; arxLoadIdx(a).then(arxAvisar).catch(function () {}); return out; }
    arxYearsFor(a, desde, hasta).forEach(function (y) {
      var d = arx.data[a + '|' + y];
      if (d) { out.years.push(y); out.ventas = out.ventas.concat(d.ventas); out.valesManuales = out.valesManuales.concat(d.valesManuales); out.movimientos = out.movimientos.concat(d.movimientos); }
      else { out.pending = true; arxLoadYear(a, y).then(arxAvisar).catch(function (e) { console.warn('[ARCHIVO] ' + y + ':', e && e.message); }); }
    });
    return out;
  };
  window.compraArchivoCargar = async function (desde, hasta) {
    var a = alm(), c = window.compraCorte ? window.compraCorte() : { hasta: 0 };
    if (!c || !c.hasta || (desde && desde >= isoDate(c.hasta))) return window.compraArchivoSync(desde, hasta);
    if (!isOnline()) { var o = window.compraArchivoSync(desde, hasta); o.offline = true; return o; }
    try { await arxLoadIdx(a); await Promise.all(arxYearsFor(a, desde, hasta).map(function (y) { return arxLoadYear(a, y); })); } catch (e) { console.warn('[ARCHIVO]', e && e.message); }
    return window.compraArchivoSync(desde, hasta);
  };
  /* Aviso corto para las pantallas: qué años cerrados se incluyeron */
  window.compraArchivoNota = function (info) {
    if (!info) return '';
    if (info.pending) return '<i class="fas fa-spinner fa-spin"></i> Cargando años cerrados del archivo…';
    if (info.offline) { var c = window.compraCorte ? window.compraCorte() : {}; return c && c.hasta ? '<i class="fas fa-wifi"></i> Sin internet: solo se muestra desde el cierre (' + fmtDate(c.hasta) + '). Los años cerrados se consultan con conexión.' : ''; }
    return info.years.length ? '<i class="fas fa-box-archive"></i> Incluye el archivo de ' + info.years.join(', ') + ' (año cerrado · solo consulta).' : '';
  };
  /* Cambio de almacén o un cierre nuevo: se vuelve a leer */
  window.compraArchivoOlvidar = function () { arx = { idx: {}, idxP: {}, data: {}, dataP: {} }; };

  mkUI();
  var oRole = window.applyUserRole;
  if (typeof oRole === 'function') window.applyUserRole = function () { var r = oRole.apply(this, arguments); mkUI(); return r; };
})();
