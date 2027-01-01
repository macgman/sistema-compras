/* ===================================================================
   MEJORAS v3.1 — tablero de inicio, historial por material, tablas
   ordenables, Enter para avanzar, lector de códigos reutilizable,
   avisos, barra rápida en celular y corrector de contraste.
   Archivo independiente: envuelve funciones existentes sin cambiar
   la lógica de inventario, folios ni sincronización.
   =================================================================== */
(function () {
'use strict';
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var T = function (m, t) { try { if (typeof showToast === 'function') showToast(m, t); } catch (e) {} };
var money = function (n) { return '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
var num = function (n) { return Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 }); };
var P = function () { try { return typeof products !== 'undefined' && Array.isArray(products) ? products : []; } catch (e) { return []; } };
var MV = function () { try { return typeof movimientos !== 'undefined' && Array.isArray(movimientos) ? movimientos : []; } catch (e) { return []; } };
var VT = function () { try { return typeof ventas !== 'undefined' && Array.isArray(ventas) ? ventas : []; } catch (e) { return []; } };
var VM = function () { try { return typeof valesManuales !== 'undefined' && Array.isArray(valesManuales) ? valesManuales : []; } catch (e) { return []; } };
var logged = function () { try { return typeof currentUser !== 'undefined' && !!currentUser; } catch (e) { return false; } };
var can = function (k) { try { return typeof userHasPermission === 'function' && userHasPermission(k); } catch (e) { return false; } };
var minOf = function (p) { try { return typeof window.wrMin === 'function' ? window.wrMin(p) : 5; } catch (e) { return 5; } };
function pad(n) { return ('0' + n).slice(-2); }
function localDay(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function dayKey(f) {
  f = String(f || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(f)) return f.slice(0, 10);
  var m = f.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : '';
}
function movTime(m) { return Number(m.kardexTimestamp || m.timestamp || m.updatedAt || 0); }
function movDay(m) { var t = movTime(m); return t ? localDay(new Date(t)) : dayKey(m.fecha_factura); }
function isIn(m) { return /ENTRADA/i.test(String(m.type || '')); }
function isOut(m) { return /SALIDA/i.test(String(m.type || '')); }

/* =================================================================
   1. CONTRASTE: corrige textos que se pierden (sobre todo en modo
   oscuro). Revisa los colores escritos directamente en el código de
   cada pantalla y los ajusta solo cuando no se leen bien.
   ================================================================= */
function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
function rgb(s) { var m = String(s || '').match(/rgba?\(([^)]+)\)/); if (!m) return null; var p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
function lum(c) { var f = [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }
function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function toHsl(c) { var r = c.r / 255, g = c.g / 255, b = c.b / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2; if (mx !== mn) { var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return { h: h, s: s, l: l }; }
function fromHsl(h, s, l) { function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; } var r, g, b; if (!s) r = g = b = l; else { var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); } return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) }; }
function bgOf(el) {
  for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
    var cs = getComputedStyle(e), c = rgb(cs.backgroundColor);
    if (c && c.a > 0.5) return { c: c, el: e };
    if (cs.backgroundImage && cs.backgroundImage !== 'none') { var g = rgb((cs.backgroundImage.match(/rgba?\([^)]+\)/) || [])[0]); if (g && g.a > 0.5) return { c: g, el: e }; }
  }
  return { c: isDark() ? { r: 11, g: 18, b: 32 } : { r: 255, g: 255, b: 255 }, el: null };
}
var SKIP = '.etq-l .lbl, #etq-print, svg, .wx-noskin, #login-overlay .login-card img';
function fixContrast() {
  var dark = isDark();
  $$('[style*="color"],[style*="background"]').forEach(function (el) {
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return; /* oculto: se revisa al mostrarse */
    if (el.closest(SKIP) || !el.textContent || !el.textContent.trim()) return;
    var cs = getComputedStyle(el), fg = rgb(cs.color); if (!fg) return;
    var bg = bgOf(el);
    if (ratio(fg, bg.c) >= 4.5) return;
    /* modo oscuro con fondo claro escrito en el código: se oscurece ese fondo */
    if (dark && bg.el && lum(bg.c) > 0.4 && /background/.test(bg.el.getAttribute('style') || '') && !bg.el.closest(SKIP)) {
      if (!bg.el.hasAttribute('data-wx-bg')) bg.el.setAttribute('data-wx-bg', bg.el.style.background || bg.el.style.backgroundColor || '');
      bg.el.style.setProperty('background', '#16223a', 'important');
      bg = { c: { r: 22, g: 34, b: 58 }, el: bg.el };
      if (ratio(fg, bg.c) >= 4.5) return;
    }
    var h = toHsl(fg), c2 = null;
    for (var i = 1; i <= 18; i++) {
      var l = dark ? Math.min(0.96, h.l + i * 0.04) : Math.max(0.04, h.l - i * 0.04);
      var cand = fromHsl(h.h, Math.min(h.s, 0.85), l);
      if (ratio(cand, bg.c) >= 4.5) { c2 = cand; break; }
    }
    if (!c2) c2 = dark ? { r: 229, g: 237, b: 247 } : { r: 30, g: 41, b: 59 };
    if (!el.hasAttribute('data-wx-col')) el.setAttribute('data-wx-col', el.style.color || '');
    el.style.setProperty('color', 'rgb(' + c2.r + ',' + c2.g + ',' + c2.b + ')', 'important');
  });
}
function undoContrast() {
  $$('[data-wx-col]').forEach(function (el) { var o = el.getAttribute('data-wx-col'); el.style.removeProperty('color'); if (o) el.style.color = o; el.removeAttribute('data-wx-col'); });
  $$('[data-wx-bg]').forEach(function (el) { var o = el.getAttribute('data-wx-bg'); el.style.removeProperty('background'); if (o) el.style.background = o; el.removeAttribute('data-wx-bg'); });
}
new MutationObserver(function () { undoContrast(); schedule(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* =================================================================
   2. TABLERO DE INICIO: "qué hay que atender hoy"
   ================================================================= */
function lowStock() {
  return P().filter(function (p) { return !p.bloqueado && (Number(p.cantidad) || 0) <= minOf(p); })
    .sort(function (a, b) { return ((Number(a.cantidad) || 0) - minOf(a)) - ((Number(b.cantidad) || 0) - minOf(b)); });
}
function ext() { try { return typeof window.wrExtData === 'function' ? window.wrExtData() || {} : {}; } catch (e) { return {}; } }
function lastFolioUsed() {
  var best = null;
  VT().concat(VM()).forEach(function (v) { if (!v || !v.folio) return; var t = Number(v.updatedAt || v.id) || 0; if (!best || t > best.t) best = { f: v.folio, t: t, who: v.cliente || v.trabajador || '' }; });
  return best;
}
function almName() { try { var a = window.almacenActivo && window.almacenActivo(); return (window.almacenesInfo && window.almacenesInfo[a] && window.almacenesInfo[a].nombre) || ''; } catch (e) { return ''; } }
function dash() {
  var grid = $('#stats-grid'); if (!grid || !logged()) return;
  var prods = P(), low = lowStock(), agot = low.filter(function (p) { return (Number(p.cantidad) || 0) <= 0; });
  var valor = prods.reduce(function (a, p) { return a + (Number(p.cantidad) || 0) * (Number(p.precio) || 0); }, 0);
  var hoy = localDay(), mv = MV();
  var outHoy = mv.filter(function (m) { return isOut(m) && movDay(m) === hoy; }), inHoy = mv.filter(function (m) { return isIn(m) && movDay(m) === hoy; });
  var pzOut = outHoy.reduce(function (a, m) { return a + (Number(m.qty) || 0); }, 0), pzIn = inHoy.reduce(function (a, m) { return a + (Number(m.qty) || 0); }, 0);
  var docsHoy = VT().filter(function (v) { return dayKey(v.fecha) === hoy; }).length + VM().filter(function (v) { return dayKey(v.fecha) === hoy; }).length;

  grid.innerHTML =
    '<div class="stat-card"><div class="label">Materiales en catálogo</div><div class="value">' + prods.length + '</div></div>' +
    '<div class="stat-card"><div class="label">Valor del inventario</div><div class="value" style="color:#059669">' + money(valor) + '</div></div>' +
    '<div class="stat-card" style="cursor:pointer" onclick="showSection(\'stock-minimo\')" title="Ver stock mínimo"><div class="label">Bajo su mínimo</div><div class="value" style="color:#ef4444">' + low.length + '</div></div>' +
    '<div class="stat-card"><div class="label">Hoy: salidas / entradas</div><div class="value">' + num(pzOut) + ' <small style="font-size:.5em;color:var(--text-light,#64748b)">/ ' + num(pzIn) + ' pzas</small></div></div>';

  /* panel "Atender hoy" */
  var host = $('#wx-hoy');
  if (!host) { host = document.createElement('div'); host.id = 'wx-hoy'; grid.parentNode.insertBefore(host, grid.nextSibling); }
  var ex = ext(), ocOpen = 0;
  try { Object.keys(ex.oc || {}).forEach(function (k) { var o = ex.oc[k]; if (o && ['Aprobada', 'Enviada', 'Entrega parcial', 'Pendiente'].indexOf(o.estado) > -1) ocOpen++; }); } catch (e) {}
  var entHoy = 0; try { Object.keys(ex.entradas || {}).forEach(function (k) { var r = ex.entradas[k]; if (r && r.status !== 'CANCELADA' && r.fecha === hoy) entHoy++; }); } catch (e) {}
  var item = function (n, cls, txt, act) { return '<div class="wx-item" data-act="' + act + '"><span class="wx-n ' + cls + '">' + n + '</span><span class="wx-t">' + txt + '</span><span class="wx-go">›</span></div>'; };
  var att = '';
  if (low.length) att += item(low.length, 'wx-red', 'material(es) en o bajo su mínimo', 'stock');
  if (agot.length) att += item(agot.length, 'wx-red', 'agotado(s)', 'agotados');
  if (ocOpen) att += item(ocOpen, 'wx-amber', 'orden(es) de compra pendiente(s)', 'ordenes');
  att += item(entHoy, entHoy ? 'wx-green' : 'wx-gray', 'entrada(s) por remisión hoy', 'entradas');
  att += item(docsHoy, docsHoy ? 'wx-blue' : 'wx-gray', 'compra(s) y vale(s) registrados hoy', 'historial');
  var notif = ('Notification' in window) && Notification.permission === 'default' ? '<button class="wx-link" data-act="notif" title="Recibir un aviso del navegador cuando un material quede bajo su mínimo">Activar avisos</button>' : '';

  var lf = lastFolioUsed();
  var fol = '<div class="wx-folio">' + E(typeof currentFolio !== 'undefined' ? currentFolio : '—') + '</div><div style="color:var(--text-light,#64748b);font-size:.8rem;margin-bottom:8px">siguiente folio</div>' +
    '<div class="wx-kv"><span>Almacén activo</span><b>' + E(almName() || '—') + '</b></div>' +
    '<div class="wx-kv"><span>Último usado aquí</span><b>' + (lf ? E(lf.f) + (lf.who ? ' · ' + E(String(lf.who).slice(0, 22)) : '') : '—') + '</b></div>' +
    '<div class="wx-kv"><span>Conexión</span><b>' + E(($('#cloud-status-text') || {}).textContent || '—') + '</b></div>';

  /* salidas por mes (piezas), últimos 6 */
  var mes = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], now = new Date(), keys = [], tot = {};
  for (var k = 5; k >= 0; k--) { var d = new Date(now.getFullYear(), now.getMonth() - k, 1), key = d.getFullYear() + '-' + pad(d.getMonth() + 1); keys.push(key); tot[key] = 0; }
  /* meses de un año ya cerrado: se toman del archivo (solo consulta) */
  var arch = typeof window.compraArchivoSync === 'function' ? window.compraArchivoSync(keys[0] + '-01', '') : null;
  var mvG = arch && arch.movimientos && arch.movimientos.length ? mv.concat(arch.movimientos) : mv;
  mvG.forEach(function (m) { if (!isOut(m) || /CORRECCION|ANULACION|CANCELACION/.test(String(m.kardexSource || ''))) return; var key = movDay(m).slice(0, 7); if (key in tot) tot[key] += Number(m.qty) || 0; });
  var mx = Math.max.apply(null, keys.map(function (x) { return tot[x]; })) || 1;
  var bars = keys.some(function (x) { return tot[x] > 0; })
    ? '<div class="wx-bars">' + keys.map(function (x) { return '<div title="' + num(tot[x]) + ' piezas"><b>' + (tot[x] ? num(tot[x]) : '') + '</b><i style="height:' + Math.round(tot[x] / mx * 100) + '%"></i>' + mes[+x.slice(5) - 1] + '</div>'; }).join('') + '</div>'
    : '<div class="wx-empty">Sin salidas en los últimos 6 meses</div>';

  /* valor del inventario por partida */
  var byP = {}; prods.forEach(function (p) { var k2 = String(p.partida || 'Sin partida'); byP[k2] = (byP[k2] || 0) + (Number(p.cantidad) || 0) * (Number(p.precio) || 0); });
  var tops = Object.keys(byP).map(function (k2) { return [k2, byP[k2]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6), tm = tops.length ? tops[0][1] : 1;
  var part = tops.length ? tops.map(function (t) { return '<div class="wx-row"><span title="' + E(t[0]) + '">' + E(t[0]) + '</span><div class="bar"><i style="width:' + Math.max(2, Math.round(t[1] / tm * 100)) + '%"></i></div><b>' + money(t[1]) + '</b></div>'; }).join('') : '<div class="wx-empty">Sin valor registrado (captura precios)</div>';

  host.innerHTML =
    '<div class="wx-card"><h4><span>Atender hoy</span>' + notif + '</h4>' + att + '</div>' +
    '<div class="wx-card"><h4><span>Folios</span></h4>' + fol + '</div>' +
    '<div class="wx-card"><h4><span>Salidas por mes (piezas)</span></h4>' + bars + '</div>' +
    '<div class="wx-card"><h4><span>Valor del inventario por partida</span></h4>' + part + '</div>';
  $$('[data-act]', host).forEach(function (b) { b.onclick = function () { dashAct(this.getAttribute('data-act')); }; });

  /* tabla "Stock crítico" → materiales bajo SU mínimo (antes era fijo ≤ 5) */
  var tb = $('#dash-critical-tbody');
  if (tb) {
    var tbl = tb.closest('table'), wrap = tb.closest('.table-wrap'), head = wrap && wrap.firstElementChild;
    if (head && head.tagName === 'DIV') head.innerHTML = '<i class="fas fa-exclamation-triangle" style="color:#ef4444;margin-right:6px"></i> Materiales en o bajo su mínimo (' + low.length + ')' + (low.length > 10 ? ' <button class="wx-link" onclick="showSection(\'stock-minimo\')">Ver todos</button>' : '');
    if (tbl && tbl.tHead && !tbl.dataset.wxHead) { tbl.tHead.innerHTML = '<tr><th>Clave</th><th>Descripción</th><th>Unidad</th><th>Stock / mínimo</th><th></th></tr>'; tbl.dataset.wxHead = '1'; }
    tb.innerHTML = low.slice(0, 10).map(function (p) {
      var q = Number(p.cantidad) || 0;
      return '<tr><td><span class="clave-cell">' + E(p.clave || 'N/A') + '</span></td><td>' + E(p.descripcion) + '</td><td>' + E(p.unidad) + '</td><td><span class="badge ' + (q <= 0 ? 'badge-zero' : 'badge-critical') + '">' + num(q) + '</span> <small>/ ' + minOf(p) + '</small></td><td>' + (canHist() ? '<button class="btn btn-outline btn-sm wx-hist-btn" onclick="wrHistorial(' + JSON.stringify(String(p.id)).replace(/"/g, '&quot;') + ')">Historial</button>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="5" style="text-align:center;padding:18px">Ningún material bajo su mínimo ✓</td></tr>';
  }
  alertOnce(low);
}
function dashAct(a) {
  if (a === 'stock') showSection('stock-minimo');
  else if (a === 'agotados') { showSection('inventario'); var f = $('#inv-stock-filter'); if (f) { var o = $$('option', f).filter(function (x) { return /agot|cero|sin/i.test(x.textContent); })[0]; if (o) { f.value = o.value; if (typeof filterInventario === 'function') filterInventario(); } } }
  else if (a === 'ordenes') showSection('ordenes');
  else if (a === 'entradas') showSection('entradas');
  else if (a === 'historial') showSection('historial-ventas');
  else if (a === 'notif') { try { Notification.requestPermission().then(function (r) { T(r === 'granted' ? 'Avisos del navegador activados' : 'No se activaron los avisos', r === 'granted' ? 'success' : 'warning'); dash(); }); } catch (e) {} }
}
var origDash = window.renderDashboard;
if (typeof origDash === 'function') window.renderDashboard = function () { var r = origDash.apply(this, arguments); try { dash(); } catch (e) { console.warn('[MEJORAS] tablero', e); } return r; };

/* ---------- avisos: una vez por sesión y del navegador para materiales nuevos bajo mínimo ---------- */
function alertOnce(low) {
  try {
    if (low.length && !sessionStorage.getItem('wx-low-toast')) { sessionStorage.setItem('wx-low-toast', '1'); setTimeout(function () { T('Hay ' + low.length + ' material(es) en o bajo su mínimo. Revisa "Atender hoy" en el inicio.', 'warning'); }, 1200); }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var known = JSON.parse(localStorage.getItem('wx-low-known') || '[]'), ids = low.map(function (p) { return String(p.id); });
    var nuevos = low.filter(function (p) { return known.indexOf(String(p.id)) < 0; });
    localStorage.setItem('wx-low-known', JSON.stringify(ids));
    if (nuevos.length && known.length) new Notification('COMPRA · stock bajo', { body: nuevos.length + ' material(es) llegaron a su mínimo: ' + String(nuevos[0].descripcion || nuevos[0].clave).slice(0, 60) + (nuevos.length > 1 ? '…' : ''), icon: 'icon.svg', tag: 'compra-stock' });
  } catch (e) {}
}
setInterval(function () { if (logged()) try { alertOnce(lowStock()); } catch (e) {} }, 3 * 60 * 1000);

/* =================================================================
   3. HISTORIAL POR MATERIAL (línea de tiempo)
   ================================================================= */
function modal(title, body) {
  var m = $('#wx-mod');
  if (!m) { m = document.createElement('div'); m.id = 'wx-mod'; m.className = 'modal-overlay'; document.body.appendChild(m); m.addEventListener('mousedown', function (e) { if (e.target === m) m.classList.remove('open'); }); }
  m.innerHTML = '<div class="modal"><div class="modal-header" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h3 style="margin:0">' + title + '</h3><button class="close-btn" id="wx-x" aria-label="Cerrar">&times;</button></div>' + body + '</div>';
  m.classList.add('open'); $('#wx-x').onclick = function () { m.classList.remove('open'); };
  return m;
}
function spark(list, cur) {
  /* existencia en el tiempo a partir de los saldos del Kardex */
  var pts = list.filter(function (m) { return Number.isFinite(Number(m.balanceAfter)); }).slice().reverse().map(function (m) { return Number(m.balanceAfter); });
  if (pts.length < 2) return '';
  pts.push(Number(cur) || 0);
  var mx = Math.max.apply(null, pts) || 1, w = 600, h = 60, step = w / (pts.length - 1);
  var d = pts.map(function (v, i) { return (i ? 'L' : 'M') + (i * step).toFixed(1) + ' ' + (h - 4 - v / mx * (h - 10)).toFixed(1); }).join(' ');
  return '<svg class="wx-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z" fill="rgba(5,150,105,.12)"/><path d="' + d + '" fill="none" stroke="#059669" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
}
function canHist() { return can('movements.view') || can('kardex.view') || can('movements.edit') || can('kardex.adjust'); }
window.wrHistorial = async function (pid) {
  if (!canHist()) { T('No tienes permiso para consultar el historial de movimientos.', 'error'); return; }
  var p = P().filter(function (x) { return String(x.id) === String(pid); })[0];
  if (!p) { T('Material no encontrado', 'error'); return; }
  /* años cerrados: se leen del archivo (solo consulta) */
  var arch = typeof window.compraArchivoCargar === 'function' ? await window.compraArchivoCargar('', '') : null;
  var seen = {}, todos = MV().concat((arch && arch.movimientos) || []).filter(function (m) { var k = String(m && m.id); if (!m || seen[k]) return false; seen[k] = 1; return true; });
  var list = todos.filter(function (m) { return String(m.productId) === String(p.id); }).sort(function (a, b) { return movTime(b) - movTime(a); });
  var tin = 0, tout = 0, lastIn = null, lastOut = null;
  list.forEach(function (m) { var q = Number(m.qty) || 0; if (isIn(m)) { tin += q; if (!lastIn) lastIn = m; } else if (isOut(m)) { tout += q; if (!lastOut) lastOut = m; } });
  var when = function (m) { var t = movTime(m); return t ? new Date(t).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : (m.date || m.fecha_factura || ''); };
  var q = Number(p.cantidad) || 0, mn = minOf(p);
  var head = '<div class="wx-h-head">' +
    '<div><small>Clave</small><b>' + E(p.clave || 'N/A') + '</b></div>' +
    '<div><small>Existencia</small><b style="color:' + (q <= mn ? '#dc2626' : 'inherit') + '">' + num(q) + ' ' + E(p.unidad || '') + '</b></div>' +
    '<div><small>Mínimo</small><b>' + mn + '</b></div>' +
    '<div><small>Precio / valor</small><b>' + money(p.precio) + ' · ' + money(q * (Number(p.precio) || 0)) + '</b></div>' +
    '<div><small>Total entradas</small><b>' + num(tin) + '</b>' + (lastIn ? '<small>últ. ' + E(when(lastIn)) + '</small>' : '') + '</div>' +
    '<div><small>Total salidas</small><b>' + num(tout) + '</b>' + (lastOut ? '<small>últ. ' + E(when(lastOut)) + '</small>' : '') + '</div></div>';
  var info = '<p style="margin:0 0 4px;font-weight:700">' + E(p.descripcion) + '</p><p style="margin:0 0 8px;color:var(--text-light,#64748b);font-size:.85rem">Partida: ' + E(p.partida || '—') + ' · Contrato: ' + E(p.contrato || '—') + ' · Factura: ' + E(p.factura || '—') + '</p>';
  var tl = list.length ? '<ul class="wx-tl">' + list.slice(0, 300).map(function (m) {
    var inn = isIn(m), out = isOut(m), qq = Number(m.qty) || 0;
    return '<li class="' + (inn ? 'in' : out ? 'out' : '') + '"><div class="wx-tl-top"><span class="wx-tl-q">' + (inn ? '+' : out ? '−' : '') + num(qq) + '</span><b>' + E(m.type || '') + '</b>' + (m.folio ? '<span class="badge badge-ok">' + E(m.folio) + '</span>' : '') +
      (Number.isFinite(Number(m.balanceAfter)) ? '<span style="margin-left:auto;color:var(--text-light,#64748b);font-size:.82rem">saldo ' + num(m.balanceAfter) + '</span>' : '') + '</div>' +
      '<div class="wx-tl-meta">' + E(when(m)) + (m.user ? ' · ' + E(m.user) : '') + (m.cliente ? ' · ' + E(m.cliente) : '') + (m.note ? ' · ' + E(String(m.note).slice(0, 120)) : '') + '</div></li>';
  }).join('') + '</ul>' + (list.length > 300 ? '<p class="net-box-sub">Mostrando los 300 movimientos más recientes de ' + list.length + '. El Kardex tiene el detalle completo.</p>' : '')
    : '<p class="net-box-sub" style="text-align:center;padding:20px">Este material aún no tiene movimientos registrados.</p>';
  var btns = '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin:4px 0 12px">' +
    '<button class="btn btn-outline btn-sm" data-h="inv"><i class="fas fa-box-open"></i> Ver en inventario</button>' +
    (can('kardex.view') ? '<button class="btn btn-outline btn-sm" data-h="kdx"><i class="fas fa-list-alt"></i> Kardex</button>' : '') +
    (typeof window.openEtiquetasFor === 'function' && can('labels.print') ? '<button class="btn btn-outline btn-sm" data-h="etq"><i class="fas fa-tags"></i> Imprimir etiqueta</button>' : '') +
    ((can('inventory.edit') || can('inventory.receive')) && typeof openEntradaModal === 'function' ? '<button class="btn btn-primary btn-sm" data-h="in"><i class="fas fa-arrow-down"></i> Dar entrada</button>' : '') + '</div>';
  var m = modal('<i class="fas fa-clock-rotate-left"></i> Historial del material', info + head + spark(list, q) + btns + tl);
  $$('[data-h]', m).forEach(function (b) {
    b.onclick = function () {
      var a = this.getAttribute('data-h'); m.classList.remove('open');
      if (a === 'inv') { showSection('inventario'); var s = $('#inv-search'); if (s) { s.value = p.clave && p.clave !== 'N/A' ? p.clave : p.descripcion; if (typeof filterInventario === 'function') filterInventario(); } }
      else if (a === 'kdx') { showSection('kardex'); var k = $('#kardex-search'); if (k) { k.value = p.clave && p.clave !== 'N/A' ? p.clave : p.descripcion; if (typeof renderKardex === 'function') renderKardex(); } }
      else if (a === 'etq') window.openEtiquetasFor(p.id);
      else if (a === 'in') openEntradaModal(p.id);
    };
  });
};

/* botón "Historial" en cada material del inventario */
var origInv = window.renderInventario;
if (typeof origInv === 'function') window.renderInventario = function () {
  var r = origInv.apply(this, arguments);
  try {
    $$('#inv-tbody tr').forEach(function (tr) {
      if (tr.querySelector('.wx-hist-btn') || !canHist()) return;
      var b = tr.querySelector('button[onclick*="openProductModal("],button[onclick*="openEntradaModal("],button[onclick*="toggleProductLock("]'); if (!b) return;
      var m = /\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(b.getAttribute('onclick') || ''); if (!m) return;
      var box = b.parentElement, h = document.createElement('button');
      h.className = 'btn btn-outline btn-sm wx-hist-btn'; h.type = 'button'; h.innerHTML = '<i class="fas fa-clock-rotate-left"></i> Historial';
      h.onclick = function () { window.wrHistorial(m[1]); };
      box.appendChild(h);
    });
  } catch (e) {}
  return r;
};

/* =================================================================
   4. TABLAS: ordenar al hacer clic en el encabezado
   ================================================================= */
var INV_SORT = { 0: ['clave-az', 'clave-za'], 1: ['nombre-az', 'nombre-za'], 3: ['precio-asc', 'precio-desc'], 4: ['stock-asc', 'stock-desc'] };
function cellKey(td) {
  if (!td) return '';
  var t = (td.textContent || '').replace(/\s+/g, ' ').trim(), n = t.replace(/[$,%\s]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(n)) return Number(n);
  var d = t.match(/^(\d{4})-(\d{2})-(\d{2})/) || t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (d) return d[1].length === 4 ? Number(d[1] + d[2] + d[3]) : Number(d[3] + pad(d[2]) + pad(d[1]));
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
function sortRows(t) {
  var st = t._wxSort, tb = t.tBodies[0]; if (!st || !tb) return;
  var rows = Array.prototype.slice.call(tb.rows); if (rows.length < 2 || rows.some(function (r) { return r.cells.length === 1 && r.cells[0].colSpan > 1; })) return;
  var keyed = rows.map(function (r, i) { return { r: r, k: cellKey(r.cells[st.i]), i: i }; });
  keyed.sort(function (a, b) { var x = a.k, y = b.k, c = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true }); return (c || a.i - b.i) * st.dir; });
  if (keyed.every(function (o, i) { return o.r === rows[i]; })) return; /* ya está en orden: no tocar */
  var frag = document.createDocumentFragment(); keyed.forEach(function (o) { frag.appendChild(o.r); }); tb.appendChild(frag);
}
function enhanceTables() {
  $$('#content table, .modal-overlay table').forEach(function (t) {
    if (t.closest('.etq-l') || !t.tHead || !t.tHead.rows[0] || !t.tBodies[0]) return;
    if (t.tBodies[0].querySelector('input,select,textarea')) return; /* tablas editables: no se reordenan */
    var isInv = !!t.querySelector('#inv-tbody');
    if (!t.dataset.wxSort) {
      t.dataset.wxSort = '1';
      $$('th', t.tHead.rows[0]).forEach(function (th, i) {
        if (!th.textContent.trim() || th.querySelector('input,select,button') || th.colSpan > 1) return;
        if (isInv && !INV_SORT[i]) return;
        th.classList.add('wx-sortable');
        th.title = isInv ? 'Ordenar todo el inventario por esta columna' : 'Clic para ordenar (las filas que se ven en pantalla)';
        th.addEventListener('click', function () {
          var dir = th.classList.contains('wx-asc') ? -1 : 1;
          $$('th', t.tHead).forEach(function (x) { x.classList.remove('wx-asc', 'wx-desc'); });
          th.classList.add(dir === 1 ? 'wx-asc' : 'wx-desc');
          if (isInv) { var s = $('#inv-sort'); if (s) { s.value = INV_SORT[i][dir === 1 ? 0 : 1]; if (typeof filterInventario === 'function') filterInventario(); } return; }
          t._wxSort = { i: i, dir: dir }; sortRows(t);
        });
      });
    } else if (t._wxSort) sortRows(t); /* al volver a dibujarse conserva el orden elegido */
  });
}

/* =================================================================
   5. FORMULARIOS: Enter pasa al siguiente campo (dentro de ventanas)
   ================================================================= */
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
  var t = e.target;
  if (!t || t.tagName !== 'INPUT' || /^(button|submit|checkbox|radio|file|range|color|image|reset)$/i.test(t.type)) return;
  if (t.closest('#login-overlay, .search-box, #wr-pal') || t.hasAttribute('onkeydown') || t.hasAttribute('onkeypress') || t.hasAttribute('onkeyup')) return;
  if (/search|buscar|-q$|^etqQ$/i.test(t.id || '')) return;
  var scope = t.closest('.modal, #etq'); if (!scope) return;
  var all = $$('input,select,textarea,button', scope).filter(function (x) { return !x.disabled && x.offsetParent !== null && x.type !== 'hidden' && x.tabIndex >= 0; });
  var i = all.indexOf(t); if (i < 0) return;
  var after = all.slice(i + 1);
  /* si lo siguiente es el botón "Agregar", Enter lo presiona */
  if (after[0] && after[0].tagName === 'BUTTON' && /-add$|^en-add$/.test(after[0].id || '')) { e.preventDefault(); after[0].click(); return; }
  var next = after.filter(function (x) { return x.tagName !== 'BUTTON' && !x.readOnly && !/^(checkbox|radio|file)$/i.test(x.type); })[0];
  if (next) { e.preventDefault(); next.focus(); try { if (next.select) next.select(); } catch (_) {} }
});

/* =================================================================
   6. LECTOR DE CÓDIGOS reutilizable (entradas, etc.)
   ================================================================= */
window.wrScan = function (cb) {
  if (typeof openScannerModal !== 'function') { T('El lector de códigos no está disponible', 'error'); return; }
  window.__wxScanCb = cb;
  var ov = document.getElementById('modal-scanner'); if (ov) ov.style.zIndex = '10060';
  openScannerModal('cb');
};
var origScan = window.onScanSuccess;
if (typeof origScan === 'function') window.onScanSuccess = function (text) {
  var mode = ''; try { mode = scannerTargetMode; } catch (e) {}
  if (mode === 'cb') {
    try { if (typeof playBeep === 'function') playBeep(); } catch (e) {}
    var cb = window.__wxScanCb; window.__wxScanCb = null;
    try { closeScannerModal(); } catch (e) {}
    if (cb) setTimeout(function () { cb(String(text || '').trim()); }, 60);
    return;
  }
  return origScan.apply(this, arguments);
};

/* =================================================================
   7. BARRA RÁPIDA EN CELULAR
   ================================================================= */
function qbar() {
  if ($('#wx-qbar')) return;
  var b = document.createElement('nav'); b.id = 'wx-qbar'; b.className = 'no-print'; b.setAttribute('aria-label', 'Accesos rápidos');
  b.innerHTML = '<button type="button" data-q="home"><i class="fas fa-house"></i>Inicio</button>' +
    '<button type="button" data-q="find"><i class="fas fa-magnifying-glass"></i>Buscar</button>' +
    '<button type="button" data-q="scan"><i class="fas fa-barcode"></i>Escanear</button>' +
    '<button type="button" data-q="sale"><i class="fas fa-cart-shopping"></i>Compra</button>' +
    '<button type="button" data-q="in"><i class="fas fa-dolly"></i>Entrada</button>';
  document.body.appendChild(b);
  $$('button', b).forEach(function (x) {
    x.onclick = function () {
      var q = this.getAttribute('data-q');
      if (q === 'home') showSection('dashboard');
      else if (q === 'find') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
      else if (q === 'scan') { showSection('inventario'); if (typeof openScannerModal === 'function') openScannerModal('inv'); }
      else if (q === 'sale') showSection('ventas');
      else if (q === 'in') { showSection('entradas'); setTimeout(function () { var n = $('#ent-new'); if (n) n.click(); }, 80); }
    };
  });
}

/* =================================================================
   8. CICLO: se aplica tras cada cambio de pantalla
   ================================================================= */
var timer = null;
function run() {
  timer = null;
  document.documentElement.classList.toggle('wx-logged', logged());
  if (logged()) qbar();
  try { enhanceTables(); } catch (e) {}
  try { fixContrast(); } catch (e) {}
}
function schedule() { if (!timer) timer = setTimeout(run, 180); }
new MutationObserver(function (list) {
  for (var i = 0; i < list.length; i++) { var t = list[i].target; if (t && t.id === 'toast') continue; schedule(); return; }
}).observe(document.body, { childList: true, subtree: true });
var origOpen = window.openModal;
if (typeof origOpen === 'function') window.openModal = function () { var r = origOpen.apply(this, arguments); schedule(); return r; };
var origShow = window.showSection;
if (typeof origShow === 'function') window.showSection = function () { var r = origShow.apply(this, arguments); schedule(); return r; };
document.addEventListener('DOMContentLoaded', schedule);
schedule();
})();
