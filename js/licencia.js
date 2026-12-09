/* =====================================================================
   LICENCIA · activación por clave, bloqueo y aviso de vencimiento.
   El control real lo hacen el servidor de acceso (no entrega sesión si la
   licencia está bloqueada/vencida o el equipo no está activado) y las
   reglas de Firebase (niegan los datos de una sala sin licencia activa).
   Esta parte solo muestra las pantallas al cliente.
   ===================================================================== */
(function () {
  'use strict';
  var API = (typeof COMPRA_PRO_AUTH_API !== 'undefined' ? COMPRA_PRO_AUTH_API : 'https://compra-pro-security.onrender.com');
  var PFX = (typeof STORAGE_PREFIX !== 'undefined' ? STORAGE_PREFIX : 'compra_v2_');
  var K_DEV = PFX + 'device_id', K_LIC = PFX + 'licencia', K_BAN = PFX + 'lic_banner_oculto';
  var BLOQUEOS = { LICENCIA_BLOQUEADA: 1, LICENCIA_VENCIDA: 1, EQUIPO_NO_ACTIVADO: 1, SIN_LICENCIA: 1, LIMITE_EQUIPOS: 1 };

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t); else alert(m); }

  /* ---- identificador de este equipo (navegador) ---- */
  function deviceId() {
    var d = localStorage.getItem(K_DEV);
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(d || '')) {
      var b = new Uint8Array(18); (window.crypto || window.msCrypto).getRandomValues(b);
      d = 'eq-' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      localStorage.setItem(K_DEV, d);
    }
    return d;
  }
  window.compraDeviceId = deviceId;

  function readLic() { try { return JSON.parse(localStorage.getItem(K_LIC) || 'null'); } catch (e) { return null; } }
  window.compraLicencia = readLic();
  window.licenciaGuardar = function (info) {
    window.compraLicencia = info || null;
    try { if (info) localStorage.setItem(K_LIC, JSON.stringify(info)); else localStorage.removeItem(K_LIC); } catch (e) {}
    pintarBanner(); pintarLogin();
  };

  async function post(path, body, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 90000);
    try {
      var r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
      var j = {}; try { j = await r.json(); } catch (e) {}
      j.__status = r.status; return j;
    } finally { clearTimeout(t); }
  }

  /* ---- estilos ---- */
  function css() {
    if (document.getElementById('lic-css')) return;
    var s = document.createElement('style'); s.id = 'lic-css';
    s.textContent = '#lic-ov{position:fixed;inset:0;z-index:100000;background:linear-gradient(135deg,#064e3b,#0f766e);display:flex;padding:16px;overflow:auto}' +
      '#lic-ov .lc{margin:auto;background:#fff;border-radius:18px;max-width:430px;width:100%;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.3);font-family:inherit;color:#0f172a}' +
      '#lic-ov h2{margin:0 0 4px;color:#064e3b;font-size:1.35rem}#lic-ov p{color:#475569;font-size:.9rem;margin:6px 0 12px}' +
      '#lic-ov label{display:block;text-align:left;font-size:.72rem;font-weight:800;color:#475569;text-transform:uppercase;margin:10px 0 4px}' +
      '#lic-ov input,#lic-ov select,#lic-ov textarea{width:100%;box-sizing:border-box;padding:11px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit}' +
      '#lic-ov .key{text-transform:uppercase;letter-spacing:.08em;font-family:ui-monospace,Consolas,monospace;font-weight:800;text-align:center;font-size:1.05rem}' +
      '#lic-ov .b{width:100%;margin-top:14px;padding:12px;border:0;border-radius:10px;background:#059669;color:#fff;font-weight:800;font-size:.95rem;cursor:pointer}' +
      '#lic-ov .b:disabled{opacity:.6}#lic-ov .l{background:none;border:0;color:#047857;font-weight:700;cursor:pointer;margin-top:12px;font-size:.88rem;text-decoration:underline}' +
      '#lic-ov .err{color:#b91c1c;font-weight:700;font-size:.86rem;min-height:1.2em;margin-top:8px}#lic-ov .ok{color:#047857}' +
      '#lic-ov .lock{font-size:2.4rem;text-align:center}#lic-ov .muted{font-size:.78rem;color:#94a3b8;text-align:center;margin-top:10px}' +
      '#lic-banner{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:9000;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;border-radius:12px;padding:8px 12px;font-size:.85rem;font-weight:700;display:flex;gap:10px;align-items:center;box-shadow:0 6px 18px rgba(0,0,0,.12);max-width:94vw}' +
      '#lic-banner.rojo{background:#fee2e2;color:#991b1b;border-color:#fca5a5}#lic-banner button{border:0;background:transparent;font-weight:800;cursor:pointer;color:inherit}' +
      /* Siempre claro, aunque la app esté en modo oscuro */
      'html #lic-ov .lc :is(input,select,textarea){background:#fff!important;color:#0f172a!important;border:1px solid #cbd5e1!important}' +
      'html #lic-ov .lc :is(input,select,textarea)::placeholder{color:#94a3b8!important}' +
      'html #lic-ov .lc h2{color:#064e3b!important}html #lic-ov .lc label{color:#475569!important}html #lic-ov .lc p{color:#475569!important}' +
      'html #lic-ov .lc p b{color:#0f172a!important}html #lic-ov .lc .err{color:#b91c1c!important}html #lic-ov .lc .err.ok{color:#047857!important}' +
      'html #lic-ov .lc .key{background:#ecfdf5!important;border:2px dashed #059669!important;color:#064e3b!important}' +
            '#lic-login-info{margin-top:10px;font-size:.76rem;color:#64748b}#lic-login-info button{background:none;border:0;color:#047857;font-weight:700;cursor:pointer;text-decoration:underline;font-size:.76rem}';
    document.head.appendChild(s);
  }

  function overlay(html) {
    css();
    var o = document.getElementById('lic-ov');
    if (!o) { o = document.createElement('div'); o.id = 'lic-ov'; document.body.appendChild(o); }
    o.innerHTML = '<div class="lc">' + html + '</div>';
    return o;
  }
  function cerrar() { var o = document.getElementById('lic-ov'); if (o) o.remove(); }

  function nombreEquipo() {
    var ua = navigator.userAgent || '';
    var so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Mac/.test(ua) ? 'Mac' : 'Equipo';
    return so + ' · ' + new Date().toLocaleDateString('es-MX');
  }

  /* ---- pantalla: activar este equipo ---- */
  function pantallaActivar(mensaje) {
    var o = overlay(
      '<div style="text-align:center"><img src="img/logo.png" alt="" style="width:64px;height:64px;object-fit:contain"></div>' +
      '<h2 style="text-align:center">Activar este equipo</h2>' +
      '<p style="text-align:center">Escribe la clave de activación que te entregó tu proveedor.</p>' +
      (mensaje ? '<p class="err" style="text-align:center">' + esc(mensaje) + '</p>' : '') +
      '<label>Clave de activación</label><input id="lic-k" class="key" placeholder="CMPXX-XXXXX-XXXXX-XXX" autocomplete="off" autocapitalize="characters">' +
      '<label>Nombre de este equipo (para reconocerlo)</label><input id="lic-eq" value="' + esc(localStorage.getItem(PFX + 'equipo_nombre') || '') + '" maxlength="60" placeholder="Ej. PC Almacén, PC Jefatura, Caja 1">' +
      '<div style="font-size:.75rem;color:#64748b;margin-top:4px">Código de este equipo: <b style="font-family:ui-monospace,Consolas,monospace">' + esc(deviceId().slice(0, 8)) + '</b></div>' +
      '<div id="lic-adm" hidden><p style="margin-top:14px"><b>Primer equipo de la empresa:</b> crea la cuenta del administrador.</p>' +
      '<label>Nombre completo</label><input id="lic-an" maxlength="80">' +
      '<label>Usuario (sin espacios)</label><input id="lic-au" maxlength="40" autocapitalize="none" autocomplete="username">' +
      '<label>Contraseña (8+ caracteres, letras y números)</label><input id="lic-ap" type="password" autocomplete="new-password">' +
      '<label>Repite la contraseña</label><input id="lic-ap2" type="password" autocomplete="new-password"></div>' +
      '<div class="err" id="lic-e"></div><button class="b" id="lic-go">Activar</button>' +
      '<div style="text-align:center"><button class="l" id="lic-sol">¿No tienes clave? Solicitar activación</button></div>' +
      (typeof cloudRoomId !== 'undefined' && cloudRoomId ? '<div style="text-align:center"><button class="l" id="lic-x">Volver</button></div>' : '') +
      '<div class="muted">Servidor: ' + esc(API.replace(/^https?:\/\//, '')) + '</div>');
    var k = o.querySelector('#lic-k');
    k.addEventListener('input', function () {
      var v = k.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 18);
      k.value = v.replace(/(.{5})(?=.)/g, '$1-');
    });
    setTimeout(function () { k.focus(); }, 50);
    o.querySelector('#lic-sol').onclick = pantallaSolicitar;
    var x = o.querySelector('#lic-x'); if (x) x.onclick = cerrar;
    var go = o.querySelector('#lic-go');
    go.onclick = async function () {
      var e = o.querySelector('#lic-e'); e.textContent = ''; e.className = 'err';
      var nomEq = o.querySelector('#lic-eq').value.trim();
      if (!nomEq) { e.textContent = 'Escribe un nombre para este equipo (ej. PC Almacén).'; o.querySelector('#lic-eq').focus(); return; }
      try { localStorage.setItem(PFX + 'equipo_nombre', nomEq); } catch (x) {}
      var body = { clave: k.value, deviceId: deviceId(), equipo: nomEq };
      var adm = o.querySelector('#lic-adm');
      if (!adm.hidden) {
        var p1 = o.querySelector('#lic-ap').value, p2 = o.querySelector('#lic-ap2').value;
        if (p1 !== p2) { e.textContent = 'Las contraseñas no coinciden.'; return; }
        body.admin = { nombre: o.querySelector('#lic-an').value, usuario: o.querySelector('#lic-au').value.trim().toLowerCase(), clave: p1 };
      }
      go.disabled = true; go.textContent = 'Activando… (si el servidor estaba dormido puede tardar un minuto)';
      try {
        var j = await post('/licencia/activar', body);
        if (j.ok && j.necesitaAdmin) {
          adm.hidden = false; e.className = 'err ok'; e.textContent = 'Clave válida para ' + (j.empresa || 'tu empresa') + '. Ahora crea el administrador.';
          o.querySelector('#lic-an').focus(); return;
        }
        if (!j.ok) { e.textContent = j.error || 'No se pudo activar.'; return; }
        await aplicarSala(j.roomId, j.licencia, body.admin);
      } catch (err) {
        e.textContent = 'No hubo respuesta del servidor. Revisa Internet e intenta de nuevo.';
      } finally { go.disabled = false; go.textContent = 'Activar'; }
    };
  }

  /* ---- pantalla: solicitar activación ---- */
  async function pantallaSolicitar() {
    var o = overlay('<h2>Solicitar activación</h2><p>Envía tus datos; tu proveedor te contactará con tu clave.</p>' +
      '<label>Empresa / negocio</label><input id="s-e" maxlength="100"><label>Tu nombre</label><input id="s-n" maxlength="80">' +
      '<label>Teléfono / WhatsApp</label><input id="s-t" maxlength="30" inputmode="tel"><label>Correo (opcional)</label><input id="s-c" maxlength="100" type="email">' +
      '<label>Plan de interés</label><select id="s-p"><option value="">Cargando…</option></select>' +
      '<label>Comentarios</label><textarea id="s-m" maxlength="500" rows="3"></textarea>' +
      '<div class="err" id="s-err"></div><button class="b" id="s-go">Enviar solicitud</button><div style="text-align:center"><button class="l" id="s-back">Ya tengo clave</button></div>');
    o.querySelector('#s-back').onclick = function () { pantallaActivar(); };
    try {
      var r = await fetch(API + '/licencia/planes', { cache: 'no-store' }); var j = await r.json();
      o.querySelector('#s-p').innerHTML = '<option value="">Sin decidir</option>' + (j.planes || []).map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.nombre) + (p.descripcion ? ' · ' + esc(p.descripcion) : '') + '</option>'; }).join('');
    } catch (e) { o.querySelector('#s-p').innerHTML = '<option value="">Sin decidir</option>'; }
    o.querySelector('#s-go').onclick = async function () {
      var b = this, er = o.querySelector('#s-err'); er.textContent = ''; er.className = 'err'; b.disabled = true;
      try {
        var j = await post('/licencia/solicitar', { empresa: o.querySelector('#s-e').value, nombre: o.querySelector('#s-n').value, telefono: o.querySelector('#s-t').value, correo: o.querySelector('#s-c').value, plan: o.querySelector('#s-p').value, mensaje: o.querySelector('#s-m').value });
        if (!j.ok) { er.textContent = j.error || 'No se pudo enviar.'; return; }
        er.className = 'err ok'; er.textContent = j.mensaje; b.hidden = true;
      } catch (e) { er.textContent = 'No hubo respuesta del servidor.'; } finally { b.disabled = false; }
    };
  }

  /* ---- pantalla: acceso suspendido ---- */
  function pantallaBloqueo(code, mensaje) {
    if (code === 'EQUIPO_NO_ACTIVADO' || code === 'SIN_SALA') return pantallaActivar(mensaje);
    var titulo = code === 'LICENCIA_VENCIDA' ? 'Licencia vencida' : code === 'LICENCIA_BLOQUEADA' ? 'Acceso suspendido' : 'Sin licencia';
    var o = overlay('<div class="lock">🔒</div><h2 style="text-align:center">' + titulo + '</h2><p style="text-align:center">' + esc(mensaje || '') + '</p>' +
      '<p style="text-align:center;font-size:.8rem">Tu información está guardada y segura; vuelve a estar disponible en cuanto se reactive la licencia.</p>' +
      '<button class="b" id="lic-retry">Volver a revisar</button><div style="text-align:center"><button class="l" id="lic-other">Activar con otra clave</button></div>');
    o.querySelector('#lic-retry').onclick = async function () { this.disabled = true; this.textContent = 'Revisando…'; var ok = await revisar(true); if (ok) { cerrar(); toast('Licencia activa'); } else { this.disabled = false; this.textContent = 'Volver a revisar'; } };
    o.querySelector('#lic-other').onclick = function () { pantallaActivar(); };
    try { if (typeof currentUser !== 'undefined' && currentUser && typeof logout === 'function') logout(titulo); } catch (e) {}
  }
  window.licenciaBloqueo = pantallaBloqueo;
  window.licenciaActivar = pantallaActivar;

  /* ---- guardar la sala de la empresa en este equipo ---- */
  async function aplicarSala(roomId, lic, admin) {
    var prev = typeof cloudRoomId !== 'undefined' ? String(cloudRoomId || '').trim().toLowerCase() : '';
    var tieneDatos = (typeof products !== 'undefined' && products.length) || (typeof ventas !== 'undefined' && ventas.length) || (typeof movimientos !== 'undefined' && movimientos.length);
    var limpiar = false;
    if (tieneDatos && prev && prev !== roomId) {
      if (!confirm('Este equipo tiene datos de OTRA empresa/sala ("' + prev + '"). Para no mezclarlos se borrarán de ESTE equipo (siguen guardados en su propia sala en línea). ¿Continuar?')) return;
      limpiar = true;
    } else if (tieneDatos && !prev) {
      limpiar = !confirm('Este equipo tiene datos guardados solo localmente.\n\nAceptar = subirlos a la empresa.\nCancelar = empezar vacío (se borran de este equipo).');
    }
    if (limpiar) {
      products = []; ventas = []; movimientos = []; valesManuales = []; valesInventario = [];
      deletedProducts = []; deletedVentas = []; deletedValesManuales = []; deletedMovimientos = []; deletedUsers = []; deletedValesInventario = [];
      users = DEFAULT_USERS.map(function (u) { return Object.assign({}, u); });
      currentFolio = 'F-001';
      try { indexedDB.deleteDatabase('CompraProDB_v2__ALM2'); } catch (e) {}
    }
    cloudRoomId = roomId;
    localStorage.setItem(PFX + 'cloud_room', roomId);
    try { if (typeof saveLocalData === 'function') await saveLocalData(); } catch (e) {}
    try { await idbSetMeta('cloud_room', roomId); } catch (e) {}
    window.licenciaGuardar(lic);
    var o = overlay('<div class="lock">✅</div><h2 style="text-align:center">Equipo activado</h2><p style="text-align:center">' + esc(lic && lic.empresa || '') + (lic && lic.plan ? ' · Plan ' + esc(lic.plan) : '') + '</p>' +
      (admin ? '<p style="text-align:center">Entra con el usuario <b>' + esc(admin.usuario) + '</b> y la contraseña que acabas de crear.</p>' : '<p style="text-align:center">Entra con tu usuario y contraseña.</p>') +
      '<button class="b" id="lic-fin">Continuar</button>');
    o.querySelector('#lic-fin').onclick = function () { location.reload(); };
  }

  /* ---- consulta del estado (al abrir, cada 6 h y si Firebase niega el acceso) ---- */
  var revisando = null;
  async function revisar(forzar) {
    if (revisando) return revisando;
    revisando = (async function () {
      var room = typeof cloudRoomId !== 'undefined' ? String(cloudRoomId || '').trim() : '';
      if (!room) { pantallaActivar(); return false; }
      try {
        var j = await post('/licencia/estado', { roomId: room, deviceId: deviceId() }, forzar ? 90000 : 60000);
        if (j.ok) { window.licenciaGuardar(j.licencia || null); return true; }
        if (BLOQUEOS[j.code]) { pantallaBloqueo(j.code, j.mensaje); return false; }
        return true; // error del servidor: no se bloquea (las reglas de Firebase siguen protegiendo)
      } catch (e) { return true; } // sin Internet: se trabaja con la copia local
    })();
    try { return await revisando; } finally { revisando = null; }
  }
  window.licenciaRevisar = revisar;

  /* ---- aviso de vencimiento ---- */
  function pintarBanner() {
    var lic = window.compraLicencia, el = document.getElementById('lic-banner');
    var d = lic && lic.diasRestantes;
    if (lic && lic.vence) d = Math.ceil((lic.vence - Date.now()) / 864e5);
    var hoy = new Date().toISOString().slice(0, 10);
    if (d === null || d === undefined || d > 15 || localStorage.getItem(K_BAN) === hoy) { if (el) el.remove(); return; }
    css();
    if (!el) { el = document.createElement('div'); el.id = 'lic-banner'; document.body.appendChild(el); }
    el.className = d <= 3 ? 'rojo' : '';
    el.innerHTML = '<span>⚠ Tu licencia ' + (d <= 0 ? 'vence hoy' : 'vence en ' + d + ' día' + (d === 1 ? '' : 's')) + ' (' + new Date(lic.vence).toLocaleDateString('es-MX') + '). Comunícate con tu proveedor para renovarla.</span><button title="Ocultar por hoy">✕</button>';
    el.querySelector('button').onclick = function () { localStorage.setItem(K_BAN, hoy); el.remove(); };
  }

  /* ---- datos de la licencia en la pantalla de inicio de sesión ---- */
  function pintarLogin() {
    var card = document.querySelector('#login-overlay .login-card'); if (!card) return;
    var el = document.getElementById('lic-login-info');
    if (!el) { el = document.createElement('div'); el.id = 'lic-login-info'; var st = document.getElementById('auth-server-status'); card.insertBefore(el, st ? st.nextSibling : null); }
    var lic = window.compraLicencia;
    el.innerHTML = (lic && lic.empresa ? 'Licencia: <b>' + esc(lic.empresa) + '</b>' + (lic.plan ? ' · ' + esc(lic.plan) : '') + (lic.vence ? ' · vence ' + new Date(lic.vence).toLocaleDateString('es-MX') : '') + '<br>' : '') +
      'Este equipo: <b>' + esc(localStorage.getItem(PFX + 'equipo_nombre') || 'sin nombre') + '</b> · código <b style="font-family:ui-monospace,Consolas,monospace">' + esc(deviceId().slice(0, 8)) + '</b><br>' +
      '<button type="button" id="lic-login-act">Activar este equipo con una clave</button>';
    el.querySelector('#lic-login-act').onclick = function () { pantallaActivar(); };
  }

  /* ---- límite de usuarios del plan al dar de alta ---- */
  function envolverAltaUsuarios() {
    if (typeof window.saveUserData !== 'function' || window.saveUserData.__lic) return;
    var orig = window.saveUserData;
    var w = async function () {
      var lic = window.compraLicencia, max = lic && Number(lic.maxUsuarios);
      var id = (document.getElementById('user-id') || {}).value;
      if (max > 0 && !id && typeof users !== 'undefined') {
        var activos = users.filter(function (u) { return u && u.active !== false && !u._deleted && u.role !== 'master'; }).length;
        if (activos >= max) { toast('Tu plan permite ' + max + ' usuarios activos. Desactiva uno o pide a tu proveedor ampliar el plan.', 'error'); return; }
      }
      return orig.apply(this, arguments);
    };
    w.__lic = true; window.saveUserData = w;
  }

  /* ---- sala fija: los clientes no pueden escribir otra sala ---- */
  function salaFija() {
    var lic = window.compraLicencia;
    if (!lic || (lic.propia === true || /propia/i.test(String(lic.plan || '')))) return false; // tu sala original: igual que siempre
    try { if (typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'master') return false; } catch (e) {}
    return true;
  }
  window.licenciaSalaFija = salaFija;
  function pintarSala() {
    var inp = document.getElementById('cloud-room-input'); if (!inp) return;
    var box = inp.closest('.net-box'); if (!box) return;
    var fija = salaFija();
    var ins = box.querySelector('.net-instruction-box'), btn = box.querySelector('button[onclick*="saveCloudRoom"]');
    var nota = document.getElementById('lic-sala-nota');
    if (ins) ins.style.display = fija ? 'none' : '';
    if (btn) btn.style.display = fija ? 'none' : '';
    inp.readOnly = fija;
    if (fija) {
      inp.value = typeof cloudRoomId !== 'undefined' ? cloudRoomId : inp.value;
      if (!nota) { nota = document.createElement('div'); nota.id = 'lic-sala-nota'; nota.style.cssText = 'margin:6px 0 10px;font-size:.82rem;color:#065f46;font-weight:600'; inp.parentNode.appendChild(nota); }
      nota.innerHTML = '🔒 Sala exclusiva de ' + esc((window.compraLicencia && window.compraLicencia.empresa) || 'tu empresa') + ', asignada por tu licencia. Ninguna otra empresa puede usarla. Para conectar otra computadora usa "Activar este equipo" con tu clave.';
    } else if (nota) nota.remove();
    var eqn = document.getElementById('lic-eq-nota');
    if (!eqn) { eqn = document.createElement('div'); eqn.id = 'lic-eq-nota'; eqn.style.cssText = 'margin:4px 0 10px;font-size:.82rem;color:#475569'; inp.parentNode.appendChild(eqn); }
    eqn.innerHTML = '🖥️ Este equipo: <b>' + esc(localStorage.getItem(PFX + 'equipo_nombre') || 'sin nombre') + '</b> · código <b style="font-family:ui-monospace,Consolas,monospace">' + esc(deviceId().slice(0, 8)) + '</b> (así aparece en el panel de licencias)';
  }
  window.licenciaPintarSala = pintarSala;

  function iniciar() {
    css(); pintarLogin(); pintarBanner(); envolverAltaUsuarios(); pintarSala();
    setInterval(pintarSala, 3000);
    setTimeout(function () { revisar(false); }, 1200);
    setInterval(function () { revisar(false); pintarBanner(); }, 6 * 60 * 60 * 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
