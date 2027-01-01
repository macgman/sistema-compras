/* =============================================================
   LOTES Y CADUCIDADES (solo pantalla y Excel: no se imprime en vales,
   F-361 ni reportes de ventas)
   -------------------------------------------------------------
   · Cada entrada con lote (Dar entrada / Entrada por remisión) guarda en su
     movimiento de Kardex: lote y cad (aaaa-mm-dd).
   · El saldo de cada lote NO se guarda aparte: se calcula recorriendo el
     Kardex del material en el mismo orden que el Kardex. Así cuadra siempre
     con la existencia y es igual en todas las computadoras, aunque dos
     vendan el mismo material al mismo tiempo.
   · Salidas (FEFO): primero la existencia "sin lote" (lo que ya había),
     luego el lote vigente que vence antes y, solo si no queda otro, los
     vencidos (con aviso). Una salida puede traer lotesSel (elección manual).
   · Cancelaciones / correcciones de una compra regresan las piezas a los
     mismos lotes de los que salieron (mismo folio).
   · Cierre de año: el saldo de cada lote al corte queda en p.lotesApertura.
   ============================================================= */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function E(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function T(m, t) { if (typeof showToast === 'function') showToast(m, t); }
  function perm(k) { try { return typeof userHasPermission === 'function' && userHasPermission(k); } catch (e) { return false; } }
  function anyPerm(l) { return l.some(perm); }
  function num(n) { return (Number(n) || 0).toLocaleString('es-MX', { maximumFractionDigits: 3 }); }
  function r3(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }

  /* ---------- Fechas ---------- */
  function isoLocal(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function hoy() { return isoLocal(new Date()); }
  function normCad(v) {
    v = String(v == null ? '' : v).trim(); if (!v) return '';
    var m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/); if (m) { var y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    return '';
  }
  function fCorta(c) { return c ? c.slice(8, 10) + '/' + c.slice(5, 7) + '/' + c.slice(2, 4) : ''; }
  function fLarga(c) { return c ? c.slice(8, 10) + '/' + c.slice(5, 7) + '/' + c.slice(0, 4) : ''; }
  function dias(c, ref) { if (!c) return null; var a = Date.UTC(+c.slice(0, 4), +c.slice(5, 7) - 1, +c.slice(8, 10)), r = ref || hoy(), b = Date.UTC(+r.slice(0, 4), +r.slice(5, 7) - 1, +r.slice(8, 10)); return Math.round((a - b) / 864e5); }
  function sev(c) { var d = dias(c); if (d === null) return 'none'; return d < 0 ? 'venc' : d <= 30 ? 'p30' : d <= 90 ? 'p90' : 'ok'; }
  var SEV_LABEL = { venc: 'Vencido', p30: 'Vence en 30 días o menos', p90: 'Vence en 31 a 90 días', ok: 'Vigente (más de 90 días)', none: 'Sin lote' };
  function diasTxt(c) { var d = dias(c); if (d === null) return ''; return d < 0 ? 'vencido hace ' + (-d) + ' d' : d === 0 ? 'vence hoy' : 'en ' + d + ' d'; }
  function movDayOf(m) { var t = typeof kardexMovTime === 'function' ? kardexMovTime(m) : (Number(m.timestamp) || 0); return t ? isoLocal(new Date(t)) : hoy(); }

  /* ---------- Lote ---------- */
  function normLote(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase(); }
  function lotKey(l, c) { return normLote(l) + '|' + normCad(c); }
  function tipo(m) { return typeof getMovementTypeLabel === 'function' ? getMovementTypeLabel(m.type) : String(m.type || '').toUpperCase(); }
  var REVERSA = { REVERSA_CANCELACION: 1, CORRECCION_VENTA: 1 };
  /* Asignación de lote a existencia "sin lote": registro propio en Movimientos (no es Kardex: no cambia existencia ni costo) */
  var ASIG = 'ASIGNACION LOTE', CORR = 'CORRECCION LOTE';
  function esAsig(m) { return !!m && String(m.type || '').toUpperCase() === ASIG; }
  function esCorr(m) { return !!m && String(m.type || '').toUpperCase() === CORR; }
  function esLoteMov(m) { return esAsig(m) || esCorr(m); }
  window.cadEsAsignacion = esLoteMov;

  /* Recorre el Kardex de UN material. ledger: movimientos kardexVersion 1 ordenados. */
  function replay(p, ledger) {
    var lots = new Map(), alloc = new Map(), stacks = new Map(), sin = 0;
    function lot(l, c) { var k = lotKey(l, c), L = lots.get(k); if (!L) { L = { k: k, l: normLote(l), c: normCad(c), q: 0, ini: 0, ent: [] }; lots.set(k, L); } return L; }
    var ap = Array.isArray(p.lotesApertura) ? p.lotesApertura : [], apSum = 0;
    ap.forEach(function (a) { if (!a || !a.l) return; var L = lot(a.l, a.c), q = Number(a.q) || 0; L.q += q; L.ini += Number(a.ini) || q; L.apertura = true; if (a.f || a.d) L.ent.push({ folio: a.f || '', fecha: a.d || '', note: 'Saldo al cierre de año' }); apSum += q; });
    sin = (Number(p.kardexOpeningQty) || 0) - apSum;
    function take(qty, day, sel) {
      var out = [], rem = qty;
      (Array.isArray(sel) ? sel : []).forEach(function (s) { if (rem <= 1e-9 || !s) return; if (!s.k) { var ts = Math.min(rem, Math.max(0, sin), Number(s.q) || 0); if (ts > 0) { sin -= ts; rem -= ts; out.push({ k: '', q: ts }); } return; } var L = lots.get(s.k); if (!L) return; var t = Math.min(rem, Math.max(0, L.q), Number(s.q) || 0); if (t > 0) { L.q -= t; rem -= t; out.push({ k: L.k, q: t }); } });
      if (rem > 1e-9 && sin > 1e-9) { var t0 = Math.min(rem, sin); sin -= t0; rem -= t0; out.push({ k: '', q: t0 }); }
      if (rem > 1e-9) {
        var arr = []; lots.forEach(function (L) { if (L.q > 1e-9) arr.push(L); });
        var by = function (a, b) { return (a.c || '9999').localeCompare(b.c || '9999') || a.l.localeCompare(b.l); };
        var vig = arr.filter(function (L) { return !L.c || L.c >= day; }).sort(by), ven = arr.filter(function (L) { return L.c && L.c < day; }).sort(by);
        vig.concat(ven).forEach(function (L) { if (rem <= 1e-9) return; var t = Math.min(rem, L.q); L.q -= t; rem -= t; out.push({ k: L.k, q: t, venc: L.c && L.c < day }); });
      }
      if (rem > 1e-9) { sin -= rem; out.push({ k: '', q: rem }); }
      return out;
    }
    (ledger || []).forEach(function (m) {
      var q = Math.abs(Number(m.qty) || 0), t = tipo(m); if (!(q > 0)) return;
      var f = String(m.folio || '');
      if (esCorr(m)) {
        /* Corrección: mueve piezas de un lote (o de "sin lote") a otro lote (o a "sin lote"). No cambia la existencia. */
        var dk = m.deLote ? lotKey(m.deLote, m.deCad) : '', D = dk ? lots.get(dk) : null;
        var disp = dk ? (D ? Math.max(0, D.q) : 0) : Math.max(0, sin), qc = Math.min(q, disp);
        if (qc > 0) {
          if (dk) { D.q -= qc; D.ini = Math.max(0, D.ini - qc); } else sin -= qc;
          if (m.lote) { var Lc = lot(m.lote, m.cad); Lc.q += qc; Lc.ini += qc; if (D && D.ent.length && !Lc.ent.length) Lc.ent = D.ent.slice(); Lc.ent.push({ folio: 'Corrección', fecha: movDayOf(m), note: 'Corregido' + (dk ? ' desde ' + D.l : ' desde sin lote') + (m.user ? ' por ' + m.user : ''), ts: Number(m.timestamp) || 0 }); }
          else sin += qc;
          alloc.set(String(m.id), [{ k: m.lote ? lotKey(m.lote, m.cad) : '', q: qc }]);
        }
        return;
      }
      if (esAsig(m)) {
        var qa = Math.min(q, Math.max(0, sin));
        if (qa > 0 && m.lote) { var La = lot(m.lote, m.cad); sin -= qa; La.q += qa; La.ini += qa; La.ent.push({ folio: 'Asignación', fecha: movDayOf(m), note: 'Existencia anterior asignada a lote' + (m.user ? ' por ' + m.user : ''), ts: Number(m.timestamp) || 0 }); alloc.set(String(m.id), [{ k: La.k, q: qa }]); }
        return;
      }
      if (t === 'ENTRADA') {
        if (m.lote) { var L = lot(m.lote, m.cad); L.q += q; L.ini += q; L.ent.push({ folio: f, fecha: m.fecha_factura || movDayOf(m), note: m.note || '', ts: Number(m.kardexTimestamp || m.timestamp) || 0 }); alloc.set(String(m.id), [{ k: L.k, q: q }]); return; }
        /* Desde que los folios se reinician cada mes, un mismo folio puede existir en varios meses:
           la devolución se busca primero por la venta (ref) y solo en movimientos antiguos por folio. */
        var rk = m.ref && stacks.get('r:' + m.ref) && stacks.get('r:' + m.ref).length ? 'r:' + m.ref : f;
        if (REVERSA[m.kardexSource] && rk && stacks.get(rk) && stacks.get(rk).length) {
          var st = stacks.get(rk), rem = q, back = [];
          while (rem > 1e-9 && st.length) { var e = st[st.length - 1], g = Math.min(rem, e.q); if (e.k && lots.get(e.k)) lots.get(e.k).q += g; else sin += g; back.push({ k: e.k, q: g }); e.q -= g; rem -= g; if (e.q <= 1e-9) st.pop(); }
          if (rem > 1e-9) { sin += rem; back.push({ k: '', q: rem }); }
          alloc.set(String(m.id), back); return;
        }
        sin += q; alloc.set(String(m.id), [{ k: '', q: q }]); return;
      }
      if (t === 'SALIDA') {
        var out = take(q, movDayOf(m), m.lotesSel);
        alloc.set(String(m.id), out);
        var sk = m.ref ? 'r:' + m.ref : f;
        if (sk) { if (!stacks.has(sk)) stacks.set(sk, []); out.forEach(function (o) { stacks.get(sk).push({ k: o.k, q: o.q }); }); }
      }
    });
    return { lots: lots, sin: sin, alloc: alloc, take: take };
  }

  /* ---------- Cálculo para todos los materiales (con memoria) ---------- */
  var cache = { key: '', byP: null, alloc: null };
  function firma() {
    var k = typeof kardexCacheKey === 'function' ? kardexCacheKey() : String(Date.now());
    var s = 0, nc = 0, ap = 0;
    (Array.isArray(products) ? products : []).forEach(function (p) { if (!p) return; s += (Number(p.cantidad) || 0) * 7 + (Number(p.kardexOpeningQty) || 0); if (p.noCaduca) nc++; if (Array.isArray(p.lotesApertura)) ap += p.lotesApertura.length + 1; });
    return k + '|' + r3(s) + '|' + nc + '|' + ap + '|' + hoy();
  }
  /* La firma completa recorre todos los movimientos: se calcula una sola vez por pintado (mientras
     no cambie el número de movimientos ni el último). Al terminar la tarea actual se vuelve a revisar. */
  var tick = { valid: false, sig: '' };
  function rapida() { var mv = Array.isArray(movimientos) ? movimientos : [], m0 = mv[0] || {}; return mv.length + '|' + m0.id + '|' + m0.updatedAt + '|' + (Array.isArray(products) ? products.length : 0); }
  window.cadInvalidate = function () { tick.valid = false; cache.key = ''; };
  function todos() {
    var rs = rapida();
    if (tick.valid && tick.sig === rs && cache.byP) return cache;
    var key = firma();
    tick.valid = true; tick.sig = rs; Promise.resolve().then(function () { tick.valid = false; });
    if (cache.key === key && cache.byP) return cache;
    try { if (typeof computeAllKardexStates === 'function') computeAllKardexStates(false); } catch (e) {}
    var grupos = new Map();
    (Array.isArray(movimientos) ? movimientos : []).forEach(function (m) { if (!m || (m.kardexVersion !== 1 && !esLoteMov(m))) return; var k = String(m.productId); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(m); });
    var byP = new Map(), alloc = new Map();
    (Array.isArray(products) ? products : []).forEach(function (p) {
      if (!p) return;
      var led = (grupos.get(String(p.id)) || []).sort(function (a, b) { return kardexMovTime(a) - kardexMovTime(b); });
      var hasLotData = (Array.isArray(p.lotesApertura) && p.lotesApertura.length) || led.some(function (m) { return m.lote; });
      if (!hasLotData) { byP.set(String(p.id), { pid: p.id, sin: Math.max(0, Number(p.cantidad) || 0), lots: [], agotados: [], total: Number(p.cantidad) || 0 }); return; }
      var r = replay(p, led);
      r.alloc.forEach(function (v, k) { alloc.set(k, v); });
      // Cuadrar con la existencia actual (por si hay diferencias pendientes de conciliar)
      var sumL = 0; r.lots.forEach(function (L) { sumL += Math.max(0, L.q); });
      var sin = r.sin, diff = (Number(p.cantidad) || 0) - (sin + sumL);
      if (Math.abs(diff) > 1e-9) sin += diff;
      var lots = []; r.lots.forEach(function (L) { lots.push(L); });
      if (sin < -1e-9) { var falta = -sin; sin = 0; lots.slice().sort(function (a, b) { return (a.c || '9999').localeCompare(b.c || '9999'); }).forEach(function (L) { if (falta <= 0 || L.q <= 0) return; var t = Math.min(falta, L.q); L.q -= t; falta -= t; }); }
      var d = hoy();
      var vivos = lots.filter(function (L) { return L.q > 1e-9; }).map(function (L) { L.q = r3(L.q); return L; });
      var by = function (a, b) { return (a.c || '9999').localeCompare(b.c || '9999') || a.l.localeCompare(b.l); };
      var vig = vivos.filter(function (L) { return !L.c || L.c >= d; }).sort(by), ven = vivos.filter(function (L) { return L.c && L.c < d; }).sort(by);
      byP.set(String(p.id), { pid: p.id, sin: r3(Math.max(0, sin)), lots: vig.concat(ven), agotados: lots.filter(function (L) { return L.q <= 1e-9 && L.ini > 0; }).sort(by), total: Number(p.cantidad) || 0 });
    });
    cache = { key: key, byP: byP, alloc: alloc };
    return cache;
  }
  function info(pid) {
    var x = todos().byP.get(String(pid));
    if (!x) return { pid: pid, sin: 0, lots: [], agotados: [], total: 0, prox: null };
    if (x.prox === undefined) { var porCad = x.lots.slice().sort(function (a, b) { return (a.c || '9999').localeCompare(b.c || '9999'); }); x.prox = porCad[0] || null; }
    return x;
  }
  function prodOf(pid) { return (Array.isArray(products) ? products : []).find(function (p) { return String(p.id) === String(pid); }); }
  function lotByKey(pid, k) { var x = info(pid); return x.lots.concat(x.agotados).find(function (L) { return L.k === k; }) || null; }

  /* Plan de salida (lo mismo que hará el Kardex al guardar): sin lote → vigentes por caducidad → vencidos */
  function plan(pid, qty, sel) {
    var p = prodOf(pid), x = info(pid); qty = Number(qty) || 0;
    if (!p || !(qty > 0)) return [];
    var lots = new Map(), sin = x.sin;
    x.lots.forEach(function (L) { lots.set(L.k, { k: L.k, l: L.l, c: L.c, q: L.q }); });
    var out = [], rem = qty, d = hoy();
    (Array.isArray(sel) ? sel : []).forEach(function (s) { if (rem <= 1e-9 || !s) return; if (!s.k) { var ts = Math.min(rem, sin, Number(s.q) || 0); if (ts > 0) { sin -= ts; rem -= ts; out.push({ k: '', q: ts }); } return; } var L = lots.get(s.k); if (!L) return; var t = Math.min(rem, L.q, Number(s.q) || 0); if (t > 0) { L.q -= t; rem -= t; out.push({ k: L.k, l: L.l, c: L.c, q: t, venc: L.c && L.c < d }); } });
    if (rem > 1e-9 && sin > 1e-9) { var t0 = Math.min(rem, sin); sin -= t0; rem -= t0; out.push({ k: '', q: t0 }); }
    if (rem > 1e-9) {
      var arr = []; lots.forEach(function (L) { if (L.q > 1e-9) arr.push(L); });
      var by = function (a, b) { return (a.c || '9999').localeCompare(b.c || '9999'); };
      arr.filter(function (L) { return !L.c || L.c >= d; }).sort(by).concat(arr.filter(function (L) { return L.c && L.c < d; }).sort(by)).forEach(function (L) { if (rem <= 1e-9) return; var t = Math.min(rem, L.q); L.q -= t; rem -= t; out.push({ k: L.k, l: L.l, c: L.c, q: t, venc: L.c && L.c < d }); });
    }
    if (rem > 1e-9) out.push({ k: '', q: rem, falta: true });
    // juntar porciones iguales
    var m = []; out.forEach(function (o) { var e = m.find(function (z) { return z.k === o.k && !!z.falta === !!o.falta; }); if (e) e.q += o.q; else m.push(Object.assign({}, o)); });
    return m.map(function (o) { o.q = r3(o.q); return o; });
  }

  /* ---------- Piezas de interfaz ---------- */
  var COL = { venc: ['#fee2e2', '#991b1b', '#fca5a5'], p30: ['#ffedd5', '#9a3412', '#fdba74'], p90: ['#fef9c3', '#854d0e', '#fde047'], ok: ['#dcfce7', '#166534', '#86efac'], none: ['#f1f5f9', '#475569', '#cbd5e1'] };
  function chipSty(s) { var c = COL[s] || COL.none; return 'background:' + c[0] + ';color:' + c[1] + ';border:1px solid ' + c[2]; }
  function lotChip(L, q) { var s = sev(L.c); return '<span class="cad-mini" style="' + chipSty(s) + '" title="' + E(SEV_LABEL[s] + (L.c ? ' · caduca ' + fLarga(L.c) : '')) + '">' + E(L.l) + (L.c ? ' · ' + fCorta(L.c) : '') + (q != null ? ' <b>' + num(q) + '</b>' : '') + '</span>'; }
  function sinChip(q) { return '<span class="cad-mini" style="' + chipSty('none') + '" title="Existencia sin lote (anterior): sale primero">Sin lote' + (q != null ? ' <b>' + num(q) + '</b>' : '') + '</span>'; }

  /* Inventario (opción A): debajo del Stock */
  window.cadCellHtml = function (p) {
    if (!p) return '';
    if (p.noCaduca) return '<button type="button" class="cad-sinlote cad-nc-btn" onclick="cadPanel(' + E(JSON.stringify(String(p.id))) + ')" title="No controla caducidad · clic para cambiarlo">No caduca</button>';
    var x = info(p.id);
    if (!x.lots.length) return (Number(p.cantidad) || 0) > 0 ? '<button type="button" class="cad-sinlote" onclick="cadPanel(' + E(JSON.stringify(String(p.id))) + ')" title="Existencia sin lote · clic para ver o asignar lote y caducidad">Sin lote</button>' : '';
    var L = x.prox, s = sev(L.c), n = x.lots.length;
    return '<button type="button" class="cad-chip" style="' + chipSty(s) + '" onclick="cadPanel(' + E(JSON.stringify(String(p.id))) + ')" title="' + E(SEV_LABEL[s] + ' · lote ' + L.l + ' · caduca ' + fLarga(L.c) + ' · clic para ver los lotes') + '">' + E(fCorta(L.c) || 'Sin fecha') + '<small>' + (s === 'venc' ? 'vencido · ' : '') + n + (n === 1 ? ' lote' : ' lotes') + '</small></button>';
  };
  /* Buscador de la venta y vistas compactas */
  window.cadChipHtml = function (p) {
    if (!p || p.noCaduca) return '';
    var x = info(p.id); if (!x.prox) return '';
    var s = sev(x.prox.c);
    return '<span class="cad-mini" style="' + chipSty(s) + '" title="' + E(SEV_LABEL[s] + ' · lote ' + x.prox.l) + '">Cad. ' + E(fCorta(x.prox.c)) + '</span>';
  };

  /* ---------- Filtro del Inventario ---------- */
  function clase(p) {
    if (p.noCaduca) return { nocad: 1 };
    var x = info(p.id), r = {};
    x.lots.forEach(function (L) { r[sev(L.c)] = 1; });
    if (x.lots.length) r.lotes = 1;
    if (x.sin > 1e-9) r.sinlote = 1;
    return r;
  }
  window.cadMatches = function (p) {
    var sel = document.getElementById('inv-cad-filter'), v = sel ? sel.value : '';
    if (!v || !p) return true;
    var c = clase(p);
    if (v === 'p30') return !!(c.p30);
    return !!c[v];
  };
  window.cadPintarFiltro = function () {
    var sel = $('#inv-cad-filter'); if (!sel) return;
    var n = { venc: 0, p30: 0, p90: 0, lotes: 0, sinlote: 0, nocad: 0 };
    (Array.isArray(products) ? products : []).forEach(function (p) { if (!p) return; var c = clase(p); Object.keys(n).forEach(function (k) { if (c[k]) n[k]++; }); });
    var cur = sel.value;
    sel.innerHTML = '<option value="">Caducidad: todas</option>' +
      '<option value="venc">Con lotes vencidos (' + n.venc + ')</option><option value="p30">Vencen en 30 días (' + n.p30 + ')</option><option value="p90">Vencen en 31 a 90 días (' + n.p90 + ')</option>' +
      '<option value="lotes">Con lotes registrados (' + n.lotes + ')</option><option value="sinlote">Con existencia sin lote (' + n.sinlote + ')</option><option value="nocad">No controla caducidad (' + n.nocad + ')</option>';
    sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === cur; }) ? cur : '';
    sel.classList.toggle('cad-filter-on', !!sel.value);
  };

  /* ---------- Panel de lotes de un material ---------- */
  function cerrarPanel() { var o = $('#cad-panel'); if (o) o.remove(); document.removeEventListener('keydown', escPanel, true); }
  function escPanel(e) { if (e.key === 'Escape') cerrarPanel(); }
  function entTxt(L) { var e = L.ent && L.ent[0]; if (!e) return ''; return [e.folio, e.fecha ? fLarga(normCad(e.fecha) || '') || e.fecha : ''].filter(Boolean).join(' · ') + (L.ent.length > 1 ? ' (+' + (L.ent.length - 1) + ' entrada' + (L.ent.length > 2 ? 's' : '') + ')' : ''); }
  window.cadPanel = function (pid) {
    var p = prodOf(pid); if (!p) return;
    cerrarPanel();
    var x = info(pid), d = hoy();
    var card = function (L, primero) {
      var s = sev(L.c), c = COL[s] || COL.none, venc = L.c && L.c < d;
      return '<div class="cad-lot' + (primero ? ' first' : '') + '" style="border-color:' + (primero ? '#fb923c' : '#e2e8f0') + '">' +
        '<div class="cad-lot-h"><b>Lote ' + E(L.l) + '</b><span class="cad-mini" style="' + chipSty(s) + '">' + (primero ? 'SALE PRIMERO · ' : '') + E(venc ? 'VENCIDO' : (dias(L.c) + ' DÍAS')) + '</span></div>' +
        '<div class="cad-lot-r"><span>Caduca <b style="color:' + c[1] + '">' + E(fLarga(L.c) || 'sin fecha') + '</b> · ' + E(diasTxt(L.c)) + '</span><b class="cad-q">' + num(L.q) + '</b></div>' +
        (venc ? '<div class="cad-lot-n" style="color:#991b1b">Vencido: solo sale si ya no hay otro lote (con aviso).</div>' : '') +
        (entTxt(L) ? '<div class="cad-lot-n">Entró con ' + E(entTxt(L)) + ' · ' + num(L.ini) + ' en total</div>' : '') +
        (puedeAsig ? '<button type="button" class="cad-link cad-corr" data-k="' + E(L.k) + '">Corregir lote o caducidad</button>' : '') + '</div>';
    };
    var puedeAsig = window.cadPuedeAsignar();
    var primero = x.sin > 1e-9 ? 'sin' : (x.lots[0] ? x.lots[0].k : '');
    var h = '';
    if (x.sin > 1e-9) h += '<div class="cad-lot first" style="border-color:#fb923c"><div class="cad-lot-h"><b>Sin lote</b><span class="cad-mini" style="' + chipSty('none') + '">SALE PRIMERO</span></div><div class="cad-lot-r"><span>Existencia que había antes de capturar lotes</span><b class="cad-q">' + num(x.sin) + '</b></div>' +
      (puedeAsig && !p.noCaduca ? '<button type="button" class="btn btn-primary btn-sm cad-asig-btn" id="cad-asig">Asignar lote y caducidad</button>' : '') + '</div>';
    x.lots.forEach(function (L) { h += card(L, primero === L.k); });
    if (!x.lots.length && !(x.sin > 1e-9)) h += '<p class="cad-empty">Sin existencia.</p>';
    if (x.agotados.length) h += '<details class="cad-ago"><summary>Lotes agotados (' + x.agotados.length + ')</summary>' + x.agotados.map(function (L) { return '<div class="cad-ago-r"><span><b>' + E(L.l) + '</b> · cad. ' + E(fLarga(L.c)) + '</span><span>' + num(L.ini) + ' recibidos</span></div>'; }).join('') + '</details>';
    var puedeMarcar = anyPerm(['inventory.edit', 'inventory.receive']);
    var o = document.createElement('div');
    o.id = 'cad-panel'; o.className = 'cad-overlay';
    o.innerHTML = '<aside class="cad-drawer" role="dialog" aria-label="Lotes y caducidades">' +
      '<div class="cad-dh"><div><div class="cad-kicker">LOTES Y CADUCIDADES</div><h3>' + E(p.descripcion) + '</h3><div class="cad-sub">' + E(p.clave || 'N/A') + ' · Stock total ' + num(p.cantidad) + ' ' + E(p.unidad || '') + '</div></div><button type="button" class="cad-x" aria-label="Cerrar">&times;</button></div>' +
      (p.noCaduca ? '<div class="cad-nc-box">Este material está marcado como <b>No controla caducidad</b>: no pide lote al darle entrada.</div>' : '') +
      '<div class="cad-list">' + h + '</div>' +
      (puedeMarcar ? '<label class="cad-toggle"><input type="checkbox" id="cad-nc-chk"' + (p.noCaduca ? ' checked' : '') + '> No controla caducidad (no pedir lote ni caducidad)</label>' : '') +
      '<div class="cad-df">' + (typeof canAccessSection === 'function' && canAccessSection('caducidades') ? '<button type="button" class="btn btn-outline" id="cad-go-sec">Ver en Caducidades</button>' : '') +
      (anyPerm(['kardex.view', 'kardex.adjust']) ? '<button type="button" class="btn btn-primary" id="cad-go-kx">Ver en Kardex</button>' : '') + '</div></aside>';
    document.body.appendChild(o);
    o.addEventListener('click', function (e) { if (e.target === o) cerrarPanel(); });
    $('.cad-x', o).onclick = cerrarPanel;
    document.addEventListener('keydown', escPanel, true);
    var chk = $('#cad-nc-chk', o);
    if (chk) chk.onchange = function () { window.cadSetNoCaduca(p, chk.checked); cerrarPanel(); window.cadPanel(pid); repintar();
      try { var ifs = $('#section-inv-fisico'); if (ifs && ifs.style.display === 'block' && typeof renderInvFisico === 'function') renderInvFisico(); } catch (e) {}
      T(chk.checked ? 'Marcado como «No controla caducidad».' : 'Ahora el material sí controla caducidad: ya puedes asignar lotes.'); };
    Array.prototype.forEach.call(o.querySelectorAll('.cad-corr'), function (b) { b.onclick = function () { cerrarPanel(); window.cadCorregir(pid, b.dataset.k, function () { window.cadPanel(pid); }); }; });
    var ab = $('#cad-asig', o); if (ab) ab.onclick = function () { cerrarPanel(); window.cadAsignar(pid, function () { window.cadPanel(pid); }); };
    var gs = $('#cad-go-sec', o); if (gs) gs.onclick = function () { cerrarPanel(); st.q = p.clave && p.clave !== 'N/A' ? p.clave : p.descripcion; st.rango = ''; showSection('caducidades'); };
    var gk = $('#cad-go-kx', o); if (gk) gk.onclick = function () { cerrarPanel(); showSection('kardex'); var s = document.getElementById('kardex-search'); if (s) { s.value = (p.clave && p.clave !== 'N/A') ? p.clave : p.descripcion; if (typeof renderKardex === 'function') renderKardex(); } };
    setTimeout(function () { var b = $('.cad-x', o); if (b) b.focus(); }, 0);
  };
  window.cadSetNoCaduca = function (p, on) {
    if (!p) return false;
    if (!!p.noCaduca === !!on) return false;
    if (on) p.noCaduca = true; else delete p.noCaduca;
    window.cadInvalidate();
    p.updatedAt = Math.max(Date.now(), (Number(p.updatedAt) || 0) + 1);
    try { if (typeof saveLocalData === 'function') saveLocalData(); if (typeof broadcastFullSync === 'function') broadcastFullSync(); } catch (e) {}
    return true;
  };

  /* ---------- Asignar lote a la existencia sin lote ---------- */
  window.cadPuedeAsignar = function () { return anyPerm(['inventory.edit', 'physical.edit', 'inventory.receive']); };
  window.cadAsignar = function (pid, despues) {
    var p = prodOf(pid); if (!p) return;
    if (!window.cadPuedeAsignar()) { T('No tienes permiso para asignar lotes.', 'error'); return; }
    if (p.noCaduca) { T('Este material está marcado como «No controla caducidad».', 'warning'); return; }
    var x = info(pid), disp = x.sin;
    if (!(disp > 1e-9)) { T('Este material no tiene existencia sin lote por asignar.', 'warning'); return; }
    var old = document.getElementById('cad-asig-m'); if (old) old.remove();
    var m = document.createElement('div'); m.id = 'cad-asig-m'; m.className = 'modal-overlay open'; m.style.display = 'flex';
    var filas = [{ l: '', c: '', q: disp }];
    var dibujar = function () {
      var tot = filas.reduce(function (a, f) { return a + (Number(f.q) || 0); }, 0), resto = r3(disp - tot);
      m.innerHTML = '<div class="modal" style="max-width:600px"><div class="modal-header"><h3><i class="fas fa-hourglass-half" style="color:#ea580c;margin-right:8px"></i>Asignar lote y caducidad</h3><button class="close-btn" type="button" data-x aria-label="Cerrar">&times;</button></div>' +
        '<p style="margin:0 0 6px;font-size:.9rem"><b>' + E(p.clave || 'N/A') + '</b> · ' + E(p.descripcion) + '</p>' +
        '<p style="margin:0 0 12px;font-size:.85rem;color:#475569">Existencia sin lote: <b>' + num(disp) + '</b> ' + E(p.unidad || '') + '. Reparte esas piezas entre sus lotes; <b>la existencia, el Kardex y el costo no cambian</b>. Lo que no asignes sigue como «Sin lote» y sale primero.</p>' +
        '<div style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) 100px 36px;gap:8px;align-items:end;font-size:.78rem;font-weight:700;color:#475569"><span>Lote</span><span>Caducidad</span><span>Piezas</span><span></span></div>' +
        filas.map(function (f, i) {
          return '<div style="display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) 100px 36px;gap:8px;align-items:center;margin-top:6px">' +
            '<input class="cad-asig-in" data-i="' + i + '" data-f="l" maxlength="40" value="' + E(f.l) + '" placeholder="Ej. L-2411" aria-label="Lote ' + (i + 1) + '">' +
            '<input class="cad-asig-in" data-i="' + i + '" data-f="c" type="date" value="' + E(f.c) + '" aria-label="Caducidad ' + (i + 1) + '">' +
            '<input class="cad-asig-in" data-i="' + i + '" data-f="q" type="number" min="0" step="any" value="' + E(f.q) + '" aria-label="Piezas ' + (i + 1) + '">' +
            (filas.length > 1 ? '<button type="button" class="btn btn-outline btn-sm" data-del="' + i + '" aria-label="Quitar renglón" title="Quitar">&times;</button>' : '<span></span>') + '</div>';
        }).join('') +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:.85rem"><button type="button" class="cad-link" data-add>+ otro lote</button>' +
        '<span>Asignado <b>' + num(tot) + '</b> · queda sin lote <b style="color:' + (resto < -1e-9 ? '#b91c1c' : '#166534') + '">' + num(resto) + '</b></span></div>' +
        '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn btn-outline" type="button" data-x>Cancelar</button><button class="btn btn-primary" type="button" data-ok><i class="fas fa-save"></i> Guardar</button></div></div>';
      Array.prototype.forEach.call(m.querySelectorAll('input[data-i]'), function (el) {
        el.onchange = function () { var f = filas[+el.dataset.i]; if (el.dataset.f === 'q') f.q = Number(el.value) || 0; else if (el.dataset.f === 'c') f.c = normCad(el.value); else f.l = el.value; if (el.dataset.f === 'q') dibujar(); };
      });
      Array.prototype.forEach.call(m.querySelectorAll('[data-x]'), function (b) { b.onclick = function () { m.remove(); }; });
      Array.prototype.forEach.call(m.querySelectorAll('[data-del]'), function (b) { b.onclick = function () { leer(); filas.splice(+b.dataset.del, 1); dibujar(); }; });
      $('[data-add]', m).onclick = function () { leer(); var t = filas.reduce(function (a, f) { return a + (Number(f.q) || 0); }, 0); filas.push({ l: '', c: '', q: Math.max(0, r3(disp - t)) }); dibujar(); var ins = m.querySelectorAll('input[data-f="l"]'); if (ins.length) ins[ins.length - 1].focus(); };
      $('[data-ok]', m).onclick = guardar;
    };
    var leer = function () { Array.prototype.forEach.call(m.querySelectorAll('input[data-i]'), function (el) { var f = filas[+el.dataset.i]; if (el.dataset.f === 'q') f.q = Number(el.value) || 0; else if (el.dataset.f === 'c') f.c = normCad(el.value); else f.l = el.value; }); };
    var guardar = function () {
      leer();
      var usar = filas.filter(function (f) { return normLote(f.l) || normCad(f.c) || (Number(f.q) || 0) > 0; });
      if (!usar.length) { T('Captura al menos un lote.', 'error'); return; }
      for (var i = 0; i < usar.length; i++) {
        var f = usar[i];
        if (!normLote(f.l)) { T('Falta el lote en el renglón ' + (i + 1) + '.', 'error'); return; }
        if (!normCad(f.c)) { T('Falta la caducidad del lote ' + normLote(f.l) + '.', 'error'); return; }
        if (!((Number(f.q) || 0) > 0)) { T('Las piezas del lote ' + normLote(f.l) + ' deben ser mayores a cero.', 'error'); return; }
      }
      var tot = usar.reduce(function (a, f) { return a + Number(f.q); }, 0), ahora = info(pid).sin;
      if (tot > ahora + 1e-9) { T('Solo hay ' + num(ahora) + ' piezas sin lote; asignaste ' + num(tot) + '.', 'error'); return; }
      if (!window.cadAvisoCaducidad(usar.map(function (f) { return { lote: normLote(f.l), cad: normCad(f.c), etq: p.clave }; }))) return;
      var now = Date.now(), quien = (typeof currentUser !== 'undefined' && currentUser) ? (currentUser.name || currentUser.username) : 'Sistema';
      usar.forEach(function (f, n) {
        movimientos.unshift({ id: now + n / 1000 + Math.random() / 1e6, date: new Date().toLocaleString(), timestamp: now + n, type: ASIG, productId: p.id,
          clave: p.clave || '—', desc: p.descripcion || '', partida: p.partida || '', contrato: p.contrato || '', qty: r3(f.q), user: quien,
          note: 'Asignación de lote a existencia anterior (no cambia la existencia)', folio: 'LOTE', cliente: '', lote: normLote(f.l), cad: normCad(f.c), updatedAt: now + n });
      });
      window.cadInvalidate();
      try { if (typeof saveLocalData === 'function') saveLocalData(); if (typeof broadcastFullSync === 'function') broadcastFullSync(); } catch (e) {}
      m.remove();
      T('Lote' + (usar.length > 1 ? 's' : '') + ' asignado' + (usar.length > 1 ? 's' : '') + ': ' + usar.map(function (f) { return normLote(f.l) + ' (' + num(f.q) + ')'; }).join(', '));
      repintar();
      try { var mv = $('#section-movimientos'); if (mv && mv.style.display === 'block' && typeof renderMovimientos === 'function') renderMovimientos(); var ifs = $('#section-inv-fisico'); if (ifs && ifs.style.display === 'block' && typeof renderInvFisico === 'function') renderInvFisico(); } catch (e) {}
      if (typeof despues === 'function') despues();
    };
    document.body.appendChild(m); dibujar();
    setTimeout(function () { var el = m.querySelector('input[data-f="l"]'); if (el) el.focus(); }, 0);
  };
  /* Corregir un lote: cambiar lote/caducidad, pasar parte a otro lote o regresar a "sin lote" */
  window.cadCorregir = function (pid, k, despues) {
    var p = prodOf(pid); if (!p) return;
    if (!window.cadPuedeAsignar()) { T('No tienes permiso para corregir lotes.', 'error'); return; }
    var L = info(pid).lots.find(function (z) { return z.k === k; });
    if (!L) { T('Ese lote ya no tiene existencia.', 'warning'); return; }
    var old = document.getElementById('cad-corr-m'); if (old) old.remove();
    var m = document.createElement('div'); m.id = 'cad-corr-m'; m.className = 'modal-overlay open'; m.style.display = 'flex';
    m.innerHTML = '<div class="modal" style="max-width:520px"><div class="modal-header"><h3><i class="fas fa-pen" style="color:#ea580c;margin-right:8px"></i>Corregir lote</h3><button class="close-btn" type="button" data-x aria-label="Cerrar">&times;</button></div>' +
      '<p style="margin:0 0 6px;font-size:.9rem"><b>' + E(p.clave || 'N/A') + '</b> · ' + E(p.descripcion) + '</p>' +
      '<p style="margin:0 0 12px;font-size:.85rem;color:#475569">Lote actual <b>' + E(L.l) + '</b> · caduca <b>' + E(fLarga(L.c)) + '</b> · <b>' + num(L.q) + '</b> ' + E(p.unidad || '') + '. Corrige el lote o la caducidad, o pasa solo una parte a otro lote. <b>La existencia y el Kardex no cambian.</b></p>' +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">' +
      '<label style="display:flex;flex-direction:column;gap:4px;font-size:.8rem;font-weight:700">Lote correcto<input class="cad-asig-in" id="cc-l" maxlength="40" value="' + E(L.l) + '"></label>' +
      '<label style="display:flex;flex-direction:column;gap:4px;font-size:.8rem;font-weight:700">Caducidad correcta<input class="cad-asig-in" id="cc-c" type="date" value="' + E(L.c) + '"></label>' +
      '<label style="display:flex;flex-direction:column;gap:4px;font-size:.8rem;font-weight:700">Piezas a corregir<input class="cad-asig-in" id="cc-q" type="number" min="0" step="any" max="' + L.q + '" value="' + L.q + '"></label>' +
      '<label class="cad-toggle" style="align-self:end;padding-bottom:10px"><input type="checkbox" id="cc-sin"> Regresar a «Sin lote»</label></div>' +
      '<p style="margin:10px 0 0;font-size:.78rem;color:#64748b">Ejemplo: si de las ' + num(L.q) + ' piezas solo 10 son de otro lote, escribe ese lote, su caducidad y 10 piezas.</p>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn btn-outline" type="button" data-x>Cancelar</button><button class="btn btn-primary" type="button" data-ok><i class="fas fa-save"></i> Guardar</button></div></div>';
    document.body.appendChild(m);
    var sinChk = $('#cc-sin', m);
    sinChk.onchange = function () { ['cc-l', 'cc-c'].forEach(function (id) { var el = $('#' + id, m); el.disabled = sinChk.checked; el.style.opacity = sinChk.checked ? '.5' : ''; }); };
    Array.prototype.forEach.call(m.querySelectorAll('[data-x]'), function (b) { b.onclick = function () { m.remove(); }; });
    $('[data-ok]', m).onclick = function () {
      var aSin = sinChk.checked, nl = normLote($('#cc-l', m).value), nc = normCad($('#cc-c', m).value), q = Number($('#cc-q', m).value) || 0;
      var ahora = (info(pid).lots.find(function (z) { return z.k === k; }) || { q: 0 }).q;
      if (!(q > 0)) { T('Las piezas a corregir deben ser mayores a cero.', 'error'); return; }
      if (q > ahora + 1e-9) { T('Ese lote solo tiene ' + num(ahora) + ' piezas.', 'error'); return; }
      if (!aSin) {
        if (!nl) { T('Escribe el lote correcto.', 'error'); return; }
        if (!nc) { T('Escribe la caducidad correcta.', 'error'); return; }
        if (lotKey(nl, nc) === k) { T('No cambiaste ni el lote ni la caducidad.', 'warning'); return; }
        if (!window.cadAvisoCaducidad([{ lote: nl, cad: nc, etq: p.clave }])) return;
      }
      var now = Date.now(), quien = (typeof currentUser !== 'undefined' && currentUser) ? (currentUser.name || currentUser.username) : 'Sistema';
      var mv = { id: now + Math.random() / 1e6, date: new Date().toLocaleString(), timestamp: now, type: CORR, productId: p.id, clave: p.clave || '—', desc: p.descripcion || '',
        partida: p.partida || '', contrato: p.contrato || '', qty: r3(q), user: quien, folio: 'LOTE', cliente: '', deLote: L.l, deCad: L.c, updatedAt: now,
        note: aSin ? 'Lote ' + L.l + ' regresado a sin lote (no cambia la existencia)' : 'Corrección de lote ' + L.l + ' (' + fLarga(L.c) + ') → ' + nl + ' (' + fLarga(nc) + ') · no cambia la existencia' };
      if (!aSin) { mv.lote = nl; mv.cad = nc; }
      movimientos.unshift(mv);
      window.cadInvalidate();
      try { if (typeof saveLocalData === 'function') saveLocalData(); if (typeof broadcastFullSync === 'function') broadcastFullSync(); } catch (e) {}
      m.remove();
      T(aSin ? 'Se regresaron ' + num(q) + ' piezas a «Sin lote».' : 'Lote corregido: ' + num(q) + ' piezas ahora son ' + nl + ' (caduca ' + fLarga(nc) + ').');
      repintar();
      try { var ifs = $('#section-inv-fisico'); if (ifs && ifs.style.display === 'block' && typeof renderInvFisico === 'function') renderInvFisico(); var ms = $('#section-movimientos'); if (ms && ms.style.display === 'block' && typeof renderMovimientos === 'function') renderMovimientos(); } catch (e) {}
      if (typeof despues === 'function') despues();
    };
    setTimeout(function () { var el = $('#cc-c', m); if (el) el.focus(); }, 0);
  };

  /* Inventario físico: columna de lotes */
  window.cadFisicoCell = function (p) {
    if (!p) return '<td></td>';
    if (p.noCaduca) return '<td><button type="button" class="cad-link" onclick="cadPanel(' + E(JSON.stringify(String(p.id))) + ')" title="Clic para cambiarlo">No caduca</button></td>';
    var x = info(p.id), h = '';
    if (x.lots.length) h += x.lots.slice(0, 3).map(function (L) { return lotChip(L, L.q); }).join(' ') + (x.lots.length > 3 ? ' <small>+' + (x.lots.length - 3) + '</small>' : '');
    if (x.sin > 1e-9) h += (h ? ' ' : '') + sinChip(x.sin) + (window.cadPuedeAsignar() ? ' <button type="button" class="cad-link" onclick="cadAsignar(' + E(JSON.stringify(String(p.id))) + ')">Asignar lote</button>' : '');
    return '<td class="cad-fis">' + (h || '<small style="color:#94a3b8">—</small>') + '</td>';
  };

  /* ---------- Campos de captura (Dar entrada y Remisión) ---------- */
  /* Valida un renglón: lote + caducidad, o "No controla caducidad". Devuelve texto de error o '' */
  window.cadValidar = function (lote, cad, noCad, etiqueta) {
    if (noCad) return '';
    var et = etiqueta ? ' de ' + etiqueta : '';
    if (!normLote(lote)) return 'Captura el lote' + et + ' o marca «No controla caducidad».';
    if (!normCad(cad)) return 'Captura la caducidad' + et + ' (fecha válida) o marca «No controla caducidad».';
    return '';
  };
  /* Aviso (no bloquea) si ya venció o vence pronto */
  window.cadAvisoCaducidad = function (lista) {
    var venc = [], pronto = [];
    (lista || []).forEach(function (x) { if (!x || x.noCad || !x.cad) return; var d = dias(normCad(x.cad)); if (d === null) return; if (d < 0) venc.push(x); else if (d <= 30) pronto.push(x); });
    if (venc.length && !confirm('Atención: ' + venc.map(function (x) { return (x.etq || 'material') + ' (lote ' + x.lote + ', caducó el ' + fLarga(normCad(x.cad)) + ')'; }).join('; ') + '.\n\n¿Registrar la entrada de todas formas?')) return false;
    if (pronto.length) T('Aviso: ' + pronto.length + ' renglón(es) vencen en 30 días o menos.', 'warning');
    return true;
  };
  window.cadNorm = normCad; window.cadNormLote = normLote; window.cadLotKey = lotKey;
  window.cadFCorta = fCorta; window.cadFLarga = fLarga; window.cadSev = sev; window.cadChipSty = chipSty;

  /* ---------- Venta: "Se surte de" (solo en pantalla) ---------- */
  var ventaSel = new Map(), avisados = new Set();
  window.cadSelFor = function (pid) { var s = ventaSel.get(String(pid)); return s && s.length ? s.map(function (z) { return { k: z.k, q: z.q }; }) : null; };
  window.cadClearVenta = function () { ventaSel.clear(); avisados.clear(); };
  window.cadVentaLine = function (idx) {
    try {
      if (typeof editingVentaId !== 'undefined' && editingVentaId !== null && editingVentaId !== undefined) return '';
      var i = (typeof ventaItems !== 'undefined' ? ventaItems : [])[idx]; if (!i) return '';
      var p = prodOf(i.productId); if (!p || p.noCaduca) return '';
      var x = info(p.id); if (!x.lots.length) return '';
      var pl = plan(p.id, i.cantidad, window.cadSelFor(p.id)), venc = pl.filter(function (o) { return o.venc; });
      var partes = pl.map(function (o) { return o.k ? lotChip(o, o.q) : (o.falta ? '<span class="cad-mini" style="' + chipSty('venc') + '">Falta <b>' + num(o.q) + '</b></span>' : sinChip(o.q)); }).join(' ');
      if (venc.length) { var key = p.id + '|' + venc.map(function (v) { return v.k; }).join(','); if (!avisados.has(key)) { avisados.add(key); setTimeout(function () { T('Aviso: ' + (p.clave || '') + ' se surtirá con un lote vencido (' + venc.map(function (v) { return v.l; }).join(', ') + ').', 'warning'); }, 0); } }
      return '<div class="cad-venta"><span class="cad-venta-l">Se surte de:</span> ' + partes +
        ' <button type="button" class="cad-link" onclick="cadCambiarLotes(' + idx + ')">Cambiar</button>' +
        (venc.length ? '<div class="cad-venta-w">Incluye ' + (venc.length === 1 ? 'un lote vencido' : venc.length + ' lotes vencidos') + ': no hay otra existencia vigente.</div>' : '') + '</div>';
    } catch (e) { return ''; }
  };
  window.cadCambiarLotes = function (idx) {
    var i = ventaItems[idx]; if (!i) return; var p = prodOf(i.productId); if (!p) return;
    var x = info(p.id), qty = Number(i.cantidad) || 0, actual = plan(p.id, qty, window.cadSelFor(p.id));
    var val = function (k) { var e = actual.find(function (o) { return o.k === k && !o.falta; }); return e ? e.q : 0; };
    var filas = [];
    if (x.sin > 1e-9) filas.push({ k: '', t: 'Sin lote (existencia anterior)', max: x.sin, s: 'none', c: '' });
    x.lots.forEach(function (L) { filas.push({ k: L.k, t: 'Lote ' + L.l + ' · caduca ' + fLarga(L.c), max: L.q, s: sev(L.c), c: L.c }); });
    var m = document.createElement('div'); m.id = 'cad-sel'; m.className = 'modal-overlay open'; m.style.display = 'flex';
    m.innerHTML = '<div class="modal" style="max-width:520px"><div class="modal-header"><h3>Elegir de qué lotes sale</h3><button class="close-btn" type="button" data-x>&times;</button></div>' +
      '<p style="margin:0 0 10px;font-size:.88rem"><b>' + E(p.descripcion) + '</b> · se entregan <b>' + num(qty) + '</b> ' + E(i.unidad || p.unidad || '') + '</p>' +
      filas.map(function (f, n) { return '<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line,#e2e8f0)"><span class="cad-mini" style="' + chipSty(f.s) + '">' + (f.s === 'venc' ? 'VENCIDO' : (f.k ? fCorta(f.c) : 'ANTERIOR')) + '</span><span style="flex:1;font-size:.86rem">' + E(f.t) + '<br><small style="color:#64748b">Disponible: ' + num(f.max) + '</small></span><input type="number" min="0" step="any" max="' + f.max + '" value="' + val(f.k) + '" data-n="' + n + '" style="width:90px" aria-label="Cantidad de ' + E(f.t) + '"></div>'; }).join('') +
      '<div id="cad-sel-sum" style="margin-top:10px;font-size:.88rem"></div>' +
      '<div style="display:flex;justify-content:space-between;gap:10px;margin-top:16px"><button class="btn btn-outline" type="button" data-auto>Automático (primero el que vence antes)</button><span style="display:flex;gap:8px"><button class="btn btn-outline" type="button" data-x>Cancelar</button><button class="btn btn-primary" type="button" data-ok>Aplicar</button></span></div></div>';
    document.body.appendChild(m);
    var ins = Array.prototype.slice.call(m.querySelectorAll('input[data-n]'));
    var sum = function () { var s = ins.reduce(function (a, el) { return a + (Number(el.value) || 0); }, 0), ok = Math.abs(s - qty) < 1e-9; $('#cad-sel-sum', m).innerHTML = 'Asignado: <b style="color:' + (ok ? '#166534' : '#b91c1c') + '">' + num(s) + '</b> de ' + num(qty) + (ok ? '' : ' · debe sumar exactamente la cantidad'); return ok; };
    ins.forEach(function (el) { el.oninput = sum; }); sum();
    Array.prototype.forEach.call(m.querySelectorAll('[data-x]'), function (b) { b.onclick = function () { m.remove(); }; });
    $('[data-auto]', m).onclick = function () { ventaSel.delete(String(p.id)); m.remove(); if (typeof renderVentaItems === 'function') renderVentaItems(); };
    $('[data-ok]', m).onclick = function () {
      if (!sum()) { T('La suma de los lotes debe ser igual a la cantidad.', 'error'); return; }
      var sel = []; for (var n = 0; n < ins.length; n++) { var v = Number(ins[n].value) || 0; if (v < 0 || v > filas[n].max + 1e-9) { T('En ' + filas[n].t + ' solo hay ' + num(filas[n].max) + '.', 'error'); return; } if (v > 0) sel.push({ k: filas[n].k, q: v }); }
      ventaSel.set(String(p.id), sel); m.remove(); if (typeof renderVentaItems === 'function') renderVentaItems();
    };
  };

  /* ---------- Kardex y Movimientos: lote en el renglón ---------- */
  window.cadMovLots = function (m) {
    if (!m) return [];
    if (m.lote) return [{ l: normLote(m.lote), c: normCad(m.cad), q: Math.abs(Number(m.qty) || 0) }];
    var a = todos().alloc.get(String(m.id)); if (!a) return [];
    if (!a.some(function (o) { return o.k; })) return [];
    return a.map(function (o) { if (!o.k) return { l: '', c: '', q: o.q }; var L = lotByKey(m.productId, o.k); return L ? { l: L.l, c: L.c, q: o.q } : { l: o.k.split('|')[0], c: o.k.split('|')[1] || '', q: o.q }; });
  };
  window.cadMovText = function (m) { return window.cadMovLots(m).map(function (z) { return z.l ? z.l + ' ' + fLarga(z.c) : 'sin lote'; }).join(' '); };
  window.cadKxLine = function (m) {
    var ls = window.cadMovLots(m); if (!ls.length) return '';
    return '<div class="cad-kx">' + ls.map(function (z) { return z.l ? lotChip(z, ls.length > 1 ? z.q : null) : sinChip(z.q); }).join(' ') + '</div>';
  };

  /* ---------- Sección "Caducidades" ---------- */
  var st = { q: '', svc: '', rango: '', existencia: true };
  function svcKey(v) { return String(v || '').replace(/\s+/g, ' ').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function filasLotes(opt) {
    opt = opt || st;
    var q = String(opt.q || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), rows = [];
    (Array.isArray(products) ? products : []).forEach(function (p) {
      if (!p || p.noCaduca) return;
      if (opt.svc && (opt.svc === '__none' ? !!p.servicio : svcKey(p.servicio) !== opt.svc)) return;
      var x = info(p.id), base = (String(p.clave || '') + ' ' + String(p.descripcion || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      var lots = opt.existencia === false ? x.lots.concat(x.agotados) : x.lots;
      if (opt.rango === 'sinlote') { if (x.sin > 1e-9 && (!q || base.indexOf(q) > -1)) rows.push({ p: p, L: null, q: x.sin, s: 'none' }); return; }
      lots.forEach(function (L) {
        var s = sev(L.c);
        if (opt.rango && opt.rango !== s) return;
        if (q && (base + ' ' + L.l.toLowerCase()).indexOf(q) === -1) return;
        rows.push({ p: p, L: L, q: L.q, s: s });
      });
    });
    rows.sort(function (a, b) { return (a.L ? a.L.c || '9999' : '9999').localeCompare(b.L ? b.L.c || '9999' : '9999') || String(a.p.descripcion || '').localeCompare(String(b.p.descripcion || ''), 'es'); });
    return rows;
  }
  function kpis() {
    var k = { venc: [0, 0], p30: [0, 0], p90: [0, 0], ok: [0, 0], sin: 0 };
    (Array.isArray(products) ? products : []).forEach(function (p) {
      if (!p || p.noCaduca) return; var x = info(p.id);
      x.lots.forEach(function (L) { var s = sev(L.c); if (k[s]) { k[s][0]++; k[s][1] += L.q; } });
      if (x.sin > 1e-9 && (Number(p.cantidad) || 0) > 0) k.sin++;
    });
    return k;
  }
  function servicios() {
    var m = {}; (Array.isArray(products) ? products : []).forEach(function (p) { if (p && p.servicio) m[svcKey(p.servicio)] = String(p.servicio).toUpperCase(); });
    return Object.keys(m).sort().map(function (k) { return [k, m[k]]; });
  }
  function render() {
    var sec = $('#section-caducidades'); if (!sec || sec.style.display !== 'block') return;
    var k = kpis(), rows = filasLotes(), lim = 400;
    var card = function (id, t, n, sub, color) { return '<button type="button" class="cad-kpi' + (st.rango === id ? ' on' : '') + '" data-r="' + id + '" style="border-top-color:' + color + '"><span>' + t + '</span><b>' + n + '</b><small>' + sub + '</small></button>'; };
    var svcOpts = '<option value="">Todos los servicios</option>' + servicios().map(function (s) { return '<option value="' + E(s[0]) + '"' + (st.svc === s[0] ? ' selected' : '') + '>' + E(s[1]) + '</option>'; }).join('') + '<option value="__none"' + (st.svc === '__none' ? ' selected' : '') + '>Sin servicio</option>';
    var rOpts = [['', 'Todas las caducidades'], ['venc', 'Vencidos'], ['p30', 'Vencen en 30 días'], ['p90', 'Vencen en 31 a 90 días'], ['ok', 'Más de 90 días'], ['sinlote', 'Existencia sin lote']].map(function (o) { return '<option value="' + o[0] + '"' + (st.rango === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    sec.innerHTML =
      '<div class="cad-kpis">' + card('venc', 'Vencidos', k.venc[0], k.venc[0] === 1 ? 'lote · ' + num(k.venc[1]) + ' pzas' : 'lotes · ' + num(k.venc[1]) + ' pzas', '#dc2626') +
      card('p30', 'Vencen en 30 días', k.p30[0], 'lotes · ' + num(k.p30[1]) + ' pzas', '#ea580c') + card('p90', '31 a 90 días', k.p90[0], 'lotes', '#ca8a04') +
      card('ok', 'Más de 90 días', k.ok[0], 'lotes', '#16a34a') + card('sinlote', 'Existencia sin lote', k.sin, k.sin === 1 ? 'material' : 'materiales', '#94a3b8') + '</div>' +
      '<div class="toolbar cad-tools"><div class="search-box" style="flex:2;min-width:200px"><i class="fas fa-search"></i><input type="text" id="cad-q" placeholder="Buscar material, clave o lote…" value="' + E(st.q) + '"></div>' +
      '<select id="cad-svc" title="Servicio">' + svcOpts + '</select><select id="cad-r" title="Caducidad">' + rOpts + '</select>' +
      '<label class="cad-chk"><input type="checkbox" id="cad-ex"' + (st.existencia ? ' checked' : '') + '> Solo lotes con existencia</label>' +
      (perm('reports.export') ? '<button class="btn btn-success" type="button" id="cad-xls"><i class="fas fa-file-excel"></i> Exportar a Excel</button>' : '') + '</div>' +
      '<div class="table-wrap"><table class="cad-table"><thead><tr><th>Caducidad</th><th>Días</th><th>Lote</th><th>Clave</th><th>Descripción</th><th>Quedan</th><th>Entró con</th><th>Servicio</th></tr></thead><tbody>' +
      (rows.slice(0, lim).map(function (r) {
        var p = r.p, L = r.L, c = COL[r.s] || COL.none, d = L ? dias(L.c) : null;
        return '<tr data-pid="' + E(String(p.id)) + '" tabindex="0" title="Ver los lotes del material"><td><b>' + (L ? E(fLarga(L.c) || '—') : '—') + '</b></td>' +
          '<td><span class="cad-mini" style="' + chipSty(r.s) + '">' + (L ? (d < 0 ? 'Vencido' : d + ' días') : 'Sin lote') + '</span></td>' +
          '<td class="cad-mono">' + (L ? E(L.l) : '—') + '</td><td><span class="clave-cell">' + E(p.clave || 'N/A') + '</span></td><td>' + E(p.descripcion) + '</td>' +
          '<td><b style="color:' + c[1] + '">' + num(r.q) + '</b>' + (L && L.ini ? ' <small style="color:#64748b">de ' + num(L.ini) + '</small>' : '') + ' <small style="color:#64748b">' + E(p.unidad || '') + '</small></td>' +
          '<td><small>' + (L ? E(entTxt(L)) : 'Existencia anterior') + '</small></td>' +
          '<td>' + (p.servicio && typeof window.svcChip === 'function' ? window.svcChip(p.servicio) : '<small style="color:#94a3b8">—</small>') + '</td></tr>';
      }).join('') || '<tr><td colspan="8" style="text-align:center;padding:22px;color:#64748b">No hay lotes con estos filtros. Los lotes se registran al dar entrada o en Entradas por remisión.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="cad-foot">' + (rows.length > lim ? 'Mostrando ' + lim + ' de ' + rows.length + ' · usa los filtros o exporta a Excel para ver todo. ' : rows.length + ' renglón(es). ') + 'Una fila por lote. Clic en una fila para ver todos los lotes del material.</div>';
    var go = function () { render(); };
    var qi = $('#cad-q', sec), tq = null;
    qi.oninput = function () { clearTimeout(tq); tq = setTimeout(function () { st.q = qi.value; render(); var n = $('#cad-q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); };
    $('#cad-svc', sec).onchange = function () { st.svc = this.value; go(); };
    $('#cad-r', sec).onchange = function () { st.rango = this.value; go(); };
    $('#cad-ex', sec).onchange = function () { st.existencia = this.checked; go(); };
    Array.prototype.forEach.call(sec.querySelectorAll('.cad-kpi'), function (b) { b.onclick = function () { st.rango = st.rango === b.dataset.r ? '' : b.dataset.r; go(); }; });
    Array.prototype.forEach.call(sec.querySelectorAll('tr[data-pid]'), function (tr) { tr.onclick = function () { window.cadPanel(tr.dataset.pid); }; tr.onkeydown = function (e) { if (e.key === 'Enter') window.cadPanel(tr.dataset.pid); }; });
    var xb = $('#cad-xls', sec); if (xb) xb.onclick = function () { window.cadExportExcel(st); };
  }
  window.cadRender = render;

  /* ---------- Excel ---------- */
  window.cadReportSheets = function (opt) {
    opt = Object.assign({ q: '', svc: '', rango: '', existencia: true }, opt || {});
    var rows = filasLotes(opt).filter(function (r) { return r.L; });
    var estado = function (s) { return { venc: 'VENCIDO', p30: 'POR VENCER (30 DÍAS)', p90: 'VENCE EN 31-90 DÍAS', ok: 'VIGENTE' }[s] || ''; };
    var porLote = { name: 'Por lote', headers: ['Caducidad', 'Días restantes', 'Estado', 'Lote', 'Clave', 'Descripción', 'Unidad', 'Quedan', 'Entró con (total)', 'Documento de entrada', 'Fecha de entrada', 'Servicio'], widths: [13, 14, 22, 16, 16, 55, 12, 11, 15, 20, 15, 16],
      rows: rows.map(function (r) { var e = r.L.ent && r.L.ent[0] || {}; return [fLarga(r.L.c), dias(r.L.c), estado(r.s), r.L.l, r.p.clave || 'N/A', r.p.descripcion || '', r.p.unidad || '', r.q, r.L.ini, e.folio || '', e.fecha ? fLarga(normCad(e.fecha)) || e.fecha : '', r.p.servicio || '']; }) };
    var mats = new Map();
    rows.forEach(function (r) { var k = String(r.p.id); if (!mats.has(k)) mats.set(k, { p: r.p, n: 0, prox: null, venc: 0, pv: 0 }); var z = mats.get(k); if (r.q > 0) { z.n++; if (!z.prox || r.L.c < z.prox.c) z.prox = r.L; if (r.s === 'venc') z.venc += r.q; if (r.s === 'p30') z.pv += r.q; } });
    var resumen = { name: 'Resumen por material', headers: ['Clave', 'Descripción', 'Unidad', 'Stock', 'Sin lote', 'Lotes con existencia', 'Próxima caducidad', 'Lote próximo', 'Piezas vencidas', 'Vencen en 30 días', 'Servicio'], widths: [16, 55, 12, 11, 11, 18, 17, 16, 15, 16, 16],
      rows: Array.from(mats.values()).sort(function (a, b) { return (a.prox ? a.prox.c : '9999').localeCompare(b.prox ? b.prox.c : '9999'); }).map(function (z) { return [z.p.clave || 'N/A', z.p.descripcion || '', z.p.unidad || '', Number(z.p.cantidad) || 0, info(z.p.id).sin, z.n, z.prox ? fLarga(z.prox.c) : '', z.prox ? z.prox.l : '', z.venc, z.pv, z.p.servicio || '']; }) };
    var urg = { name: 'Vencidos y por vencer', headers: porLote.headers, widths: porLote.widths, rows: porLote.rows.filter(function (r, i) { var s = rows[i].s; return (s === 'venc' || s === 'p30') && rows[i].q > 0; }) };
    var sv = {};
    rows.forEach(function (r) { if (!(r.q > 0)) return; var n = r.p.servicio ? String(r.p.servicio).toUpperCase() : 'SIN SERVICIO'; var z = sv[n] = sv[n] || [0, 0, 0, 0, 0]; z[0]++; z[1] += r.q; if (r.s === 'venc') { z[2]++; z[3] += r.q; } if (r.s === 'p30') z[4]++; });
    var porSvc = { name: 'Por servicio', headers: ['Servicio', 'Lotes con existencia', 'Piezas', 'Lotes vencidos', 'Piezas vencidas', 'Lotes que vencen en 30 días'], widths: [24, 18, 12, 15, 15, 22],
      rows: Object.keys(sv).sort(function (a, b) { return a === 'SIN SERVICIO' ? 1 : b === 'SIN SERVICIO' ? -1 : a.localeCompare(b, 'es'); }).map(function (n) { var z = sv[n]; return [n, z[0], r3(z[1]), z[2], r3(z[3]), z[4]]; }) };
    return [porLote, resumen, urg, porSvc];
  };
  window.cadExportExcel = async function (opt) {
    if (!perm('reports.export')) { T('No tienes permiso para exportar reportes.', 'error'); return; }
    if (typeof downloadStyledWorkbook !== 'function') { T('El módulo de Excel no está disponible.', 'error'); return; }
    var sheets = window.cadReportSheets(opt);
    if (!sheets[0].rows.length) { T('No hay lotes con estos filtros para exportar.', 'warning'); return; }
    await downloadStyledWorkbook(sheets, 'COMPRA_caducidades_' + hoy() + '.xlsx');
  };

  /* ---------- Cierre de año: saldo de cada lote al corte ---------- */
  window.cadAperturaAl = function (p, ledgerHastaCorte) {
    var r = replay(p, ledgerHastaCorte || []), out = [];
    r.lots.forEach(function (L) { if (L.q > 1e-9) { var e = L.ent && L.ent[0] || {}; out.push({ l: L.l, c: L.c, q: r3(L.q), ini: r3(L.ini), f: e.folio || '', d: e.fecha || '' }); } });
    return out;
  };
  /* Para la campanita / pruebas */
  window.cadResumen = function () { var k = kpis(); return { vencidos: k.venc[0], pronto: k.p30[0] }; };
  window.cadInfo = info; window.cadPlan = plan;

  function repintar() {
    try {
      var inv = $('#section-inventario'); if (inv && inv.style.display === 'block' && typeof renderInventario === 'function') renderInventario();
      render();
    } catch (e) {}
  }
  window.cadRepintar = repintar;

  /* La sección se pinta al abrirla */
  var origShow = window.showSection;
  window.showSection = function (n) {
    var r = origShow.apply(this, arguments);
    if (n === 'caducidades') { var t = $('#page-title'); if (t) t.innerHTML = '<i class="fas fa-hourglass-half"></i> CADUCIDADES'; render(); }
    return r;
  };
})();
