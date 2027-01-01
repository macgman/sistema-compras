/* =====================================================================
   DATOS DE LA EMPRESA + FORMATO DE IMPRESIÓN
   · Cada cliente captura sus datos (nombre, RFC, dirección, logo…) en
     Configuración. Se guardan en SU sala de Firebase:
       compraPro/ext/<sala>/empresa   (y copia en el almacén nuevo)
   · El formato F-361 (ISSSTE) solo está disponible en la licencia propia
     o para MASTER. Los clientes imprimen una HOJA DE VENTA (carta) o un
     TICKET (80 / 58 mm) con sus propios datos.
   ===================================================================== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var PFX = (typeof STORAGE_PREFIX !== 'undefined' ? STORAGE_PREFIX : 'compra_v2_');
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t); }
  function money(n) { return '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  var DEF = { nombre: '', razonSocial: '', rfc: '', direccion: '', ciudad: '', telefono: '', correo: '', logo: '',
    formato: '', titulo: 'NOTA DE VENTA', iva: 'ninguno', leyenda: 'Gracias por su preferencia.', firmas: true };

  /* ---------- sala / rutas ---------- */
  function room() { try { return String((typeof getMainRoomPath === 'function' ? getMainRoomPath() : getFirebaseRoomPath()) || '').split('/').pop(); } catch (e) { return ''; } }
  function alm() { try { return typeof almacenActivo === 'function' ? (almacenActivo() || 'ALM1') : 'ALM1'; } catch (e) { return 'ALM1'; } }
  function path(a) { var r = room(); if (!r) return ''; a = a || alm(); return a === 'ALM1' ? 'compraPro/ext/' + r + '/empresa' : 'compraPro/almacenes/' + r + '/' + a + '/ext/empresa'; }
  function lk() { return PFX + 'empresa_' + (room() || 'local'); }

  var cfg = load(), listening = '', ref = null;
  function load() { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(lk()) || '{}')); } catch (e) { return Object.assign({}, DEF); } }
  function saveLocal() { try { localStorage.setItem(lk(), JSON.stringify(cfg)); } catch (e) { toast('El logo es muy pesado para guardarse en este equipo.', 'warning'); } }

  /* ---------- ¿puede usar el F-361? (solo la licencia propia o MASTER) ---------- */
  // El F-361 es el formato del ISSSTE: por omisión solo en la licencia propia.
  function f361PorLicencia() {
    var lic = window.compraLicencia;
    if (!lic) return true; // servidor sin licencias: comportamiento anterior
    return (lic.propia === true || /propia/i.test(String(lic.plan || '')));
  }
  function f361Permitido() {
    try { if (typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'master') return true; } catch (e) {}
    return f361PorLicencia();
  }
  function formato() {
    var f = cfg.formato;
    if (f === 'f361' && !f361Permitido()) f = '';
    if (!f) f = f361PorLicencia() ? 'f361' : 'hoja';
    return f;
  }
  window.empresaDatos = function () { var c = Object.assign({}, cfg); if (!c.nombre && window.compraLicencia) c.nombre = window.compraLicencia.empresa || ''; return c; };
  window.empresaFormato = formato;
  window.empresaUsaF361 = function () { return formato() === 'f361'; };

  /* ---------- sincronización en línea ---------- */
  function ensureSync() {
    var p = path();
    try { if (!p || typeof firebaseReady === 'undefined' || !firebaseReady || !firebaseDB) return; } catch (e) { return; }
    try { if (!(firebase.auth && firebase.auth(firebaseApp).currentUser)) return; } catch (e) { return; }
    if (listening === p) return;
    try { if (ref) ref.off(); } catch (e) {}
    listening = p; ref = firebaseDB.ref(p);
    cfg = load();
    ref.on('value', function (s) {
      var v = s.val();
      if (v && typeof v === 'object') { cfg = Object.assign({}, DEF, v); saveLocal(); pintarPantalla(); pintarMarca(); }
    }, function () { listening = ''; ref = null; });
  }
  setInterval(ensureSync, 4000);

  async function guardar(nuevo) {
    if (!puedeEditar()) { if (typeof showToast === 'function') showToast('No tienes permiso para modificar los datos de la empresa.', 'error'); return; }
    cfg = Object.assign({}, DEF, nuevo, { _updatedAt: Date.now(), _by: (typeof currentUser !== 'undefined' && currentUser) ? (currentUser.username || '') : '' });
    saveLocal(); pintarMarca();
    try {
      if (typeof firebaseDB === 'undefined' || !firebaseDB || !room()) { toast('Datos guardados en este equipo (sin conexión a la nube).', 'warning'); return; }
      await firebaseDB.ref(path('ALM1')).set(cfg);
      // Copia para el almacén nuevo (solo si el plan lo incluye; si no, se ignora).
      if (!(window.compraLicencia && window.compraLicencia.multiAlmacen === false)) {
        firebaseDB.ref(path('ALM2')).set(cfg).catch(function () {});
      }
      toast('Datos de la empresa guardados para todas las computadoras');
    } catch (e) {
      toast('Se guardaron en este equipo, pero no en la nube (' + ((e && e.code) || 'sin permiso') + ').', 'warning');
    }
  }

  /* ---------- importe con letra ---------- */
  function letras(n) {
    var U = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
    var D = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
    var C = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
    function c999(x) {
      if (x === 0) return ''; if (x === 100) return 'CIEN';
      var c = Math.floor(x / 100), r = x % 100, s = C[c];
      if (r) s += (s ? ' ' : '') + (r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' Y ' + U[r % 10] : ''));
      return s;
    }
    n = Math.round((Number(n) || 0) * 100) / 100;
    var ent = Math.floor(n), cen = Math.round((n - ent) * 100), out = '';
    var mill = Math.floor(ent / 1e6), miles = Math.floor((ent % 1e6) / 1000), resto = ent % 1000;
    if (mill) out += (mill === 1 ? 'UN MILLÓN' : c999(mill) + ' MILLONES') + ' ';
    if (miles) out += (miles === 1 ? 'MIL' : c999(miles) + ' MIL') + ' ';
    if (resto) out += c999(resto);
    out = out.trim() || 'CERO';
    return out + (ent === 1 ? ' PESO ' : ' PESOS ') + String(cen).padStart(2, '0') + '/100 M.N.';
  }

  /* ---------- armado del documento ---------- */
  function fechaTxt(v) {
    var f = String(v.fecha || '').slice(0, 10);
    var m = f.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : (f || new Date().toLocaleDateString('es-MX'));
  }
  function unidad(q, u) { try { return typeof formatUnitByQuantity === 'function' ? formatUnitByQuantity(q, u || 'PIEZA') : (u || 'PIEZA'); } catch (e) { return u || 'PIEZA'; } }
  function totales(items, ivaModo) {
    var suma = items.reduce(function (s, i) { return s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0); }, 0);
    if (ivaModo === 'agregar') return { subtotal: suma, iva: suma * 0.16, total: suma * 1.16 };
    if (ivaModo === 'incluido') return { subtotal: suma / 1.16, iva: suma - suma / 1.16, total: suma };
    return { subtotal: suma, iva: 0, total: suma };
  }
  function datosPersona(v) {
    var vale = !!(v.trabajador || v.departamento || v.cargo || v.tipo);
    var rows = [];
    if (vale) {
      if (v.trabajador) rows.push(['Solicitante', v.trabajador]);
      if (v.cargo) rows.push(['Cargo', v.cargo]);
      if (v.departamento) rows.push(['Departamento', v.departamento]);
      if (v.tipo) rows.push(['Concepto', v.tipo]);
    } else {
      rows.push(['Cliente', v.cliente || 'PÚBLICO EN GENERAL']);
      if (v.compra) rows.push(['Concepto', v.compra]);
    }
    return rows;
  }

  function hojaHTML(v, c) {
    var items = Array.isArray(v.items) ? v.items : [], t = totales(items, c.iva);
    var dir = [c.direccion, c.ciudad].filter(Boolean).join(', ');
    var contacto = [c.telefono ? 'Tel. ' + c.telefono : '', c.correo].filter(Boolean).join(' · ');
    return '<section class="hoja">' +
      '<header><div class="emp">' + (c.logo ? '<img src="' + esc(c.logo) + '" alt="">' : '') + '<div><h1>' + esc(c.nombre || 'Mi empresa') + '</h1>' +
      (c.razonSocial ? '<div>' + esc(c.razonSocial) + '</div>' : '') + (c.rfc ? '<div>RFC: ' + esc(c.rfc) + '</div>' : '') +
      (dir ? '<div>' + esc(dir) + '</div>' : '') + (contacto ? '<div>' + esc(contacto) + '</div>' : '') + '</div></div>' +
      '<div class="doc"><div class="tit">' + esc(c.titulo || 'NOTA DE VENTA') + '</div><div class="fol">Folio <b>' + esc(v.folio || '') + '</b></div><div>Fecha: <b>' + esc(fechaTxt(v)) + '</b></div></div></header>' +
      '<table class="per">' + datosPersona(v).map(function (r) { return '<tr><th>' + esc(r[0]) + ':</th><td>' + esc(String(r[1]).toUpperCase()) + '</td></tr>'; }).join('') + '</table>' +
      '<table class="it"><thead><tr><th>#</th><th>Clave</th><th>Descripción</th><th>Cant.</th><th>Unidad</th><th>P. unitario</th><th>Importe</th></tr></thead><tbody>' +
      items.map(function (i, k) { var q = Number(i.cantidad) || 0, p = Number(i.precio) || 0; return '<tr><td>' + (k + 1) + '</td><td class="mono">' + esc(i.clave || '') + '</td><td>' + esc(i.descripcion || '') + '</td><td class="r">' + q + '</td><td>' + esc(unidad(q, i.unidad)) + '</td><td class="r">' + money(p) + '</td><td class="r">' + money(q * p) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<div class="tot"><div class="let">' + esc(letras(t.total)) + '</div><table>' +
      (c.iva !== 'ninguno' ? '<tr><th>Subtotal</th><td>' + money(t.subtotal) + '</td></tr><tr><th>IVA 16%</th><td>' + money(t.iva) + '</td></tr>' : '') +
      '<tr class="g"><th>TOTAL</th><td>' + money(t.total) + '</td></tr></table></div>' +
      (c.firmas !== false ? '<div class="fir"><div>Entregó</div><div>Recibió</div></div>' : '') +
      (c.leyenda ? '<p class="ley">' + esc(c.leyenda) + '</p>' : '') +
      '<footer>Artículos: ' + items.reduce(function (s, i) { return s + (Number(i.cantidad) || 0); }, 0) + ' · Impreso ' + new Date().toLocaleString('es-MX') + '</footer></section>';
  }

  function ticketHTML(v, c) {
    var items = Array.isArray(v.items) ? v.items : [], t = totales(items, c.iva);
    return '<section class="tk">' + (c.logo ? '<img src="' + esc(c.logo) + '" alt="">' : '') +
      '<div class="c b big">' + esc(c.nombre || 'Mi empresa') + '</div>' + (c.razonSocial ? '<div class="c">' + esc(c.razonSocial) + '</div>' : '') +
      (c.rfc ? '<div class="c">RFC: ' + esc(c.rfc) + '</div>' : '') + (c.direccion ? '<div class="c">' + esc(c.direccion) + '</div>' : '') +
      (c.ciudad ? '<div class="c">' + esc(c.ciudad) + '</div>' : '') + (c.telefono ? '<div class="c">Tel. ' + esc(c.telefono) + '</div>' : '') +
      '<hr><div class="c b">' + esc(c.titulo || 'NOTA DE VENTA') + '</div><div>Folio: <b>' + esc(v.folio || '') + '</b></div><div>Fecha: ' + esc(fechaTxt(v)) + '</div>' +
      datosPersona(v).map(function (r) { return '<div>' + esc(r[0]) + ': ' + esc(String(r[1]).toUpperCase()) + '</div>'; }).join('') + '<hr>' +
      items.map(function (i) { var q = Number(i.cantidad) || 0, p = Number(i.precio) || 0; return '<div class="d">' + esc(i.descripcion || '') + '</div><div class="row"><span>' + q + ' ' + esc(unidad(q, i.unidad)) + ' x ' + money(p) + '</span><span>' + money(q * p) + '</span></div>'; }).join('') + '<hr>' +
      (c.iva !== 'ninguno' ? '<div class="row"><span>Subtotal</span><span>' + money(t.subtotal) + '</span></div><div class="row"><span>IVA 16%</span><span>' + money(t.iva) + '</span></div>' : '') +
      '<div class="row b big"><span>TOTAL</span><span>' + money(t.total) + '</span></div><div class="sm">' + esc(letras(t.total)) + '</div>' +
      '<div class="sm">Artículos: ' + items.reduce(function (s, i) { return s + (Number(i.cantidad) || 0); }, 0) + '</div>' +
      (c.leyenda ? '<hr><div class="c">' + esc(c.leyenda) + '</div>' : '') + '<div class="c sm">' + new Date().toLocaleString('es-MX') + '</div></section>';
  }

  var CSS_HOJA = '@page{size:letter;margin:12mm}*{box-sizing:border-box}body{font:11px/1.35 Arial,Helvetica,sans-serif;color:#111;margin:0}' +
    '.hoja{page-break-after:always;min-height:240mm;display:flex;flex-direction:column}.hoja:last-child{page-break-after:auto}' +
    'header{display:flex;justify-content:space-between;gap:14px;border-bottom:3px solid #064e3b;padding-bottom:8px}' +
    '.emp{display:flex;gap:10px;align-items:flex-start}.emp img{max-width:90px;max-height:80px;object-fit:contain}.emp h1{margin:0 0 2px;font-size:18px;color:#064e3b}' +
    '.doc{text-align:right;min-width:170px}.doc .tit{font-size:16px;font-weight:800;color:#064e3b;border:2px solid #064e3b;border-radius:6px;padding:4px 10px;text-align:center;margin-bottom:6px}.doc .fol{font-size:14px}' +
    '.per{margin:10px 0;border-collapse:collapse}.per th{text-align:left;padding:2px 10px 2px 0;color:#374151;white-space:nowrap;width:1%}.per td{font-weight:700}' +
    '.it{width:100%;border-collapse:collapse}.it th{background:#064e3b;color:#fff;padding:5px;font-size:10px;text-align:left}.it td{border-bottom:1px solid #d1d5db;padding:5px;vertical-align:top}' +
    '.it tbody tr:nth-child(even) td{background:#f3f7f5}.r{text-align:right;white-space:nowrap}.mono{font-family:Consolas,monospace}' +
    '.tot{display:flex;justify-content:space-between;gap:16px;margin-top:10px;align-items:flex-start}.let{font-style:italic;font-size:10px;max-width:60%}' +
    '.tot table{border-collapse:collapse;min-width:220px}.tot th{text-align:left;padding:3px 10px}.tot td{text-align:right;padding:3px 0}.tot .g th,.tot .g td{font-size:14px;font-weight:800;border-top:2px solid #064e3b;color:#064e3b}' +
    '.fir{display:flex;justify-content:space-around;margin-top:auto;padding-top:60px}.fir div{border-top:1px solid #111;width:38%;text-align:center;padding-top:4px}' +
    '.ley{text-align:center;margin:14px 0 0;font-weight:700}footer{text-align:center;color:#6b7280;font-size:9px;margin-top:8px}';
  function cssTicket(w) {
    var mm = w === '58' ? 58 : 80;
    return '@page{size:' + mm + 'mm auto;margin:0}*{box-sizing:border-box}body{margin:0;font:' + (mm === 58 ? 10 : 11) + 'px/1.3 "Courier New",monospace;color:#000}' +
      '.tk{width:' + (mm - 6) + 'mm;margin:0 auto;padding:3mm 0 6mm;page-break-after:always}.tk:last-child{page-break-after:auto}.tk img{display:block;max-width:60%;max-height:22mm;margin:0 auto 2mm}' +
      '.c{text-align:center}.b{font-weight:700}.big{font-size:1.2em}.sm{font-size:.85em}hr{border:0;border-top:1px dashed #000;margin:2mm 0}.d{margin-top:1mm}.row{display:flex;justify-content:space-between;gap:6px}';
  }

  function documento(lista, tipo) {
    var c = window.empresaDatos();
    var esTicket = tipo === 'ticket80' || tipo === 'ticket58';
    var body = lista.map(function (v) { return esTicket ? ticketHTML(v, c) : hojaHTML(v, c); }).join('');
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc((c.titulo || 'Nota de venta') + ' ' + (lista.length === 1 ? (lista[0].folio || '') : '')) + '</title><style>' +
      (esTicket ? cssTicket(tipo === 'ticket58' ? '58' : '80') : CSS_HOJA) + '</style></head><body>' + body + '</body></html>';
  }

  // Imprime con un marco oculto (no lo bloquean los navegadores como a las ventanas emergentes).
  function imprimir(lista, tipo) {
    return new Promise(function (resolve) {
      var old = document.getElementById('emp-print'); if (old) old.remove();
      var fr = document.createElement('iframe'); fr.id = 'emp-print';
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(fr);
      var d = fr.contentDocument; d.open(); d.write(documento(lista, tipo)); d.close();
      var imgs = Array.prototype.slice.call(d.images);
      Promise.all(imgs.map(function (im) { return im.complete ? 1 : new Promise(function (r) { im.onload = im.onerror = r; }); })).then(function () {
        setTimeout(function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { toast('No se pudo abrir la impresión', 'error'); } resolve(); }, 150);
      });
    });
  }
  window.empresaImprimir = imprimir;
  window.empresaDocumentoHTML = documento;

  /* ---------- reemplazo del F-361 para clientes ---------- */
  var elegido = null;
  function tipoPorDefecto() { var f = formato(); return f === 'ticket80' || f === 'ticket58' ? f : 'hoja'; }

  function preguntar() {
    return new Promise(function (resolve) {
      var ex = document.getElementById('modal-folio-action'); if (ex) ex.remove();
      var def = tipoPorDefecto(), c = window.empresaDatos();
      var ov = document.createElement('div'); ov.id = 'modal-folio-action'; ov.className = 'modal-overlay open';
      var btn = function (id, t, icon) { return '<button class="btn ' + (def === id ? 'btn-primary' : 'btn-outline') + '" data-t="' + id + '"><i class="fas ' + icon + '"></i> ' + t + '</button>'; };
      ov.innerHTML = '<div class="modal folio-action-box"><div class="folio-action-icon"><i class="fas fa-receipt"></i></div><h3>' + esc(c.titulo || 'Nota de venta') + ' lista</h3>' +
        '<p>Elige cómo imprimirla. También puedes guardarla como PDF desde la ventana de impresión.</p><div class="folio-action-buttons">' +
        btn('hoja', 'Hoja carta', 'fa-file-lines') + btn('ticket80', 'Ticket 80 mm', 'fa-receipt') + btn('ticket58', 'Ticket 58 mm', 'fa-receipt') +
        '</div><button class="btn btn-outline" data-t="cancel" style="width:100%;margin-top:12px;">Cancelar</button></div>';
      document.body.appendChild(ov);
      var fin = function (t) { ov.remove(); if (t !== 'cancel') elegido = t; resolve(t === 'cancel' ? 'cancel' : 'open'); };
      ov.querySelectorAll('[data-t]').forEach(function (b) { b.onclick = function () { fin(b.dataset.t); }; });
      ov.addEventListener('click', function (e) { if (e.target === ov) fin('cancel'); });
    });
  }

  function envolver() {
    if (window.__empresaWrapped || typeof window.askFolioAction !== 'function') return;
    window.__empresaWrapped = true;
    var origAsk = window.askFolioAction, origOpen = window.openFolioXlsm, origSave = window.saveF361ExactXlsm, origBatch = window.exportF361Batch;
    window.askFolioAction = function () { return window.empresaUsaF361() ? origAsk.apply(this, arguments) : preguntar(); };
    window.openFolioXlsm = async function (v) {
      if (window.empresaUsaF361()) return origOpen.apply(this, arguments);
      await imprimir([v], elegido || tipoPorDefecto()); elegido = null; return 'open';
    };
    window.saveF361ExactXlsm = async function (v) {
      if (window.empresaUsaF361()) return origSave.apply(this, arguments);
      await imprimir([v], elegido || tipoPorDefecto()); elegido = null; return 'download';
    };
    window.exportF361Batch = async function () {
      if (window.empresaUsaF361()) return origBatch.apply(this, arguments);
      if (typeof requirePermission === 'function' && !requirePermission('folios.print', 'No tienes permiso para imprimir folios.')) return;
      if (typeof window.f361CargarArchivo === 'function') { try { await window.f361CargarArchivo(); } catch (e) {} }
      var list = typeof f361GetSelectedVentas === 'function' ? f361GetSelectedVentas() : [];
      if (!list.length) { toast('No hay ventas en el periodo seleccionado.', 'warning'); return; }
      var t = await preguntar(); if (t === 'cancel') return;
      await imprimir(list, elegido || tipoPorDefecto()); elegido = null;
      toast(list.length + ' nota(s) enviadas a impresión');
    };
  }

  /* ---------- encabezado para órdenes de compra y Kardex impresos ---------- */
  window.empresaEncabezado = function () {
    var c = window.empresaDatos(); if (!c.nombre && !c.logo) return '';
    return '<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px;font-family:Arial;font-size:12px">' + (c.logo ? '<img src="' + esc(c.logo) + '" style="max-height:60px;max-width:90px;object-fit:contain">' : '') +
      '<div><b style="font-size:16px">' + esc(c.nombre) + '</b>' + (c.razonSocial ? '<br>' + esc(c.razonSocial) : '') + (c.rfc ? '<br>RFC: ' + esc(c.rfc) : '') +
      ([c.direccion, c.ciudad].filter(Boolean).length ? '<br>' + esc([c.direccion, c.ciudad].filter(Boolean).join(', ')) : '') + (c.telefono ? ' · Tel. ' + esc(c.telefono) : '') + '</div></div>';
  };

  /* ---------- nombre de la empresa en la barra superior ---------- */
  function pintarMarca() {
    var c = window.empresaDatos(), sub = document.querySelector('#sidebar .logo-sub');
    if (!sub) return;
    if (!sub.dataset.orig) sub.dataset.orig = sub.innerHTML;
    if (!c.nombre) { sub.innerHTML = sub.dataset.orig; sub.removeAttribute('title'); return; }
    sub.innerHTML = '<i class="fas fa-building"></i> ' + esc(c.nombre);
    sub.title = c.nombre;
    sub.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%';
  }

  /* ---------- pantalla en Configuración ---------- */
  function puedeEditar() { try { return !!currentUser && (currentUser.role === 'master' || userHasPermission('company.edit')); } catch (e) { return false; } }

  function pintarPantalla() {
    var sec = document.getElementById('section-config'); if (!sec) return;
    var box = document.getElementById('emp-box');
    if (box && box.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // no interrumpir la captura
    if (!box) { box = document.createElement('div'); box.id = 'emp-box'; box.className = 'net-box'; box.style.marginBottom = '24px'; sec.insertBefore(box, sec.firstChild); }
    var c = window.empresaDatos(), ed = puedeEditar(), dis = ed ? '' : ' disabled', f = formato();
    var inp = function (id, label, val, extra) { return '<div class="form-group" style="flex:1;min-width:200px"><label>' + label + '</label><input id="' + id + '" value="' + esc(val) + '"' + dis + (extra || '') + '></div>'; };
    box.innerHTML = '<div class="net-box-title"><i class="fas fa-building" style="color:#059669;"></i> Datos de la empresa</div>' +
      '<div class="net-box-sub">Aparecen en las notas de venta, tickets, órdenes de compra y Kardex impresos, en todas las computadoras de la empresa.' + (ed ? '' : ' <b>Necesitas el permiso «Modificar datos de la empresa» para cambiarlos.</b>') + '</div>' +
      '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;align-items:flex-start">' +
      '<div style="width:130px;text-align:center"><div id="emp-logo-prev" style="width:130px;height:110px;border:1px dashed #94a3b8;border-radius:12px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#fff">' + (c.logo ? '<img src="' + esc(c.logo) + '" style="max-width:100%;max-height:100%;object-fit:contain">' : '<span style="color:#94a3b8;font-size:.8rem">Sin logo</span>') + '</div>' +
      (ed ? '<label class="btn btn-outline btn-sm" style="margin-top:6px;cursor:pointer;display:inline-flex"><i class="fas fa-image"></i> Logo<input type="file" id="emp-logo" accept="image/*" hidden></label>' + (c.logo ? ' <button class="btn btn-outline btn-sm" id="emp-logo-x" style="margin-top:6px">Quitar</button>' : '') : '') + '</div>' +
      '<div style="flex:1;min-width:260px"><div style="display:flex;gap:10px;flex-wrap:wrap">' + inp('emp-nombre', 'Nombre comercial', c.nombre, ' maxlength="100"') + inp('emp-razon', 'Razón social', c.razonSocial, ' maxlength="140"') + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + inp('emp-rfc', 'RFC', c.rfc, ' maxlength="13" style="text-transform:uppercase"') + inp('emp-tel', 'Teléfono', c.telefono, ' maxlength="30"') + inp('emp-correo', 'Correo', c.correo, ' maxlength="100"') + '</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' + inp('emp-dir', 'Dirección (calle, número, colonia)', c.direccion, ' maxlength="160"') + inp('emp-ciudad', 'Ciudad, estado, C.P.', c.ciudad, ' maxlength="100"') + '</div></div></div>' +
      '<div class="net-box-title" style="margin-top:14px;font-size:.95rem"><i class="fas fa-print" style="color:#059669;"></i> Formato de impresión de ventas y vales</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
      '<div class="form-group" style="flex:1;min-width:200px"><label>Formato predeterminado</label><select id="emp-formato"' + dis + '>' +
      (f361Permitido() ? '<option value="f361"' + (f === 'f361' ? ' selected' : '') + '>Formato F-361 (ISSSTE · Excel)</option>' : '') +
      '<option value="hoja"' + (f === 'hoja' ? ' selected' : '') + '>Hoja de venta (carta)</option><option value="ticket80"' + (f === 'ticket80' ? ' selected' : '') + '>Ticket 80 mm</option><option value="ticket58"' + (f === 'ticket58' ? ' selected' : '') + '>Ticket 58 mm</option></select></div>' +
      inp('emp-titulo', 'Título del documento', c.titulo, ' maxlength="40" placeholder="NOTA DE VENTA"') +
      '<div class="form-group" style="flex:1;min-width:200px"><label>IVA</label><select id="emp-iva"' + dis + '><option value="ninguno"' + (c.iva === 'ninguno' ? ' selected' : '') + '>No mostrar IVA</option><option value="incluido"' + (c.iva === 'incluido' ? ' selected' : '') + '>Precios con IVA incluido (desglosar)</option><option value="agregar"' + (c.iva === 'agregar' ? ' selected' : '') + '>Agregar 16% de IVA al total</option></select></div></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">' + inp('emp-leyenda', 'Leyenda al pie', c.leyenda, ' maxlength="160"') +
      '<label style="display:flex;gap:6px;align-items:center;font-weight:600;margin-bottom:10px"><input type="checkbox" id="emp-firmas"' + (c.firmas !== false ? ' checked' : '') + dis + '> Líneas de firma (hoja)</label></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">' + (ed ? '<button class="btn btn-primary" id="emp-save"><i class="fas fa-save"></i> Guardar datos</button>' : '') +
      '<button class="btn btn-outline" id="emp-prev-hoja"><i class="fas fa-eye"></i> Vista previa hoja</button><button class="btn btn-outline" id="emp-prev-ticket"><i class="fas fa-receipt"></i> Vista previa ticket</button></div>';

    var logoTmp = c.logo || '';
    var leer = function () {
      return { nombre: $('#emp-nombre').value.trim(), razonSocial: $('#emp-razon').value.trim(), rfc: $('#emp-rfc').value.trim().toUpperCase(), telefono: $('#emp-tel').value.trim(),
        correo: $('#emp-correo').value.trim(), direccion: $('#emp-dir').value.trim(), ciudad: $('#emp-ciudad').value.trim(), logo: logoTmp,
        formato: $('#emp-formato').value, titulo: $('#emp-titulo').value.trim() || 'NOTA DE VENTA', iva: $('#emp-iva').value, leyenda: $('#emp-leyenda').value.trim(), firmas: $('#emp-firmas').checked };
    };
    var muestra = function () {
      // La venta más reciente (la lista ya no se guarda en orden de captura).
      var ult = null;
      try { (typeof ventas !== 'undefined' && Array.isArray(ventas) ? ventas : []).forEach(function (v) { if (v && (!ult || (Number(v.updatedAt) || 0) > (Number(ult.updatedAt) || 0))) ult = v; }); } catch (e) {}
      return ult || { folio: 'F-000', fecha: new Date().toISOString().slice(0, 10), cliente: 'CLIENTE DE EJEMPLO', compra: 'CONTADO',
        items: [{ clave: 'A-001', descripcion: 'MATERIAL DE EJEMPLO', unidad: 'PIEZA', cantidad: 2, precio: 150 }, { clave: 'B-020', descripcion: 'OTRO MATERIAL', unidad: 'CAJA', cantidad: 1, precio: 89.5 }] };
    };
    var vista = function (tipo) { var prev = cfg; cfg = Object.assign({}, DEF, leer()); imprimir([muestra()], tipo).then(function () { cfg = prev; }); };
    $('#emp-prev-hoja').onclick = function () { vista('hoja'); };
    $('#emp-prev-ticket').onclick = function () { vista($('#emp-formato').value === 'ticket58' ? 'ticket58' : 'ticket80'); };
    if (!ed) return;
    $('#emp-save').onclick = function () {
      var d = leer();
      if (!d.nombre) { toast('Escribe el nombre de la empresa', 'error'); return; }
      if (d.rfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(d.rfc)) { toast('Revisa el RFC (12 o 13 caracteres).', 'warning'); }
      guardar(d).then(pintarPantalla);
    };
    var lx = $('#emp-logo-x'); if (lx) lx.onclick = function () { logoTmp = ''; $('#emp-logo-prev').innerHTML = '<span style="color:#94a3b8;font-size:.8rem">Sin logo (guarda para aplicar)</span>'; lx.remove(); };
    $('#emp-logo').onchange = function () {
      var file = this.files && this.files[0]; if (!file) return;
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        // Se reduce a 360 px para que viaje ligero en la sincronización.
        var s = Math.min(1, 360 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        var png = cv.toDataURL('image/png'); logoTmp = png.length > 150000 ? cv.toDataURL('image/jpeg', 0.85) : png;
        $('#emp-logo-prev').innerHTML = '<img src="' + logoTmp + '" style="max-width:100%;max-height:100%;object-fit:contain">';
        URL.revokeObjectURL(url); toast('Logo listo; pulsa "Guardar datos".');
      };
      img.onerror = function () { toast('No se pudo leer la imagen', 'error'); };
      img.src = url;
    };
  }

  function iniciar() {
    envolver(); pintarPantalla(); pintarMarca(); ensureSync();
    var origShow = window.showSection;
    if (typeof origShow === 'function' && !origShow.__emp) {
      var w = function (n) { var r = origShow.apply(this, arguments); if (n === 'config') pintarPantalla(); return r; };
      w.__emp = true; window.showSection = w;
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
