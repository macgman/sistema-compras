/* ===== MÓDULOS NUEVOS: Stock mínimo · Proveedores y órdenes · Seguridad (no modifican el código original) ===== */
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s)};
var E=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
var T=function(m,t){if(typeof showToast==='function')showToast(m,t)};
var hasPerm=function(k){try{return typeof window.userHasPermission==='function'&&window.userHasPermission(k)}catch(e){return false}};
var isAdmin=function(){return hasPerm('users.manage')};
var money=function(n){return '$'+Number(n||0).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2})};
/* ---------- Almacén compartido en Firebase (compraPro/ext/<sala>/...) con copia local ---------- */
var ext={stockMin:{},prov:{},oc:{},cfg:{},entradas:{}},on=false,NAMES=['stockMin','prov','oc','cfg','entradas'];
function room(){try{return String((typeof getMainRoomPath==='function'?getMainRoomPath():getFirebaseRoomPath())).split('/').pop()}catch(e){return''}}
function almId(){try{return typeof almacenActivo==='function'?almacenActivo():'ALM1'}catch(e){return'ALM1'}}
function lk(n){return 'wr-ext-'+room()+(almId()==='ALM1'?'':'-'+almId())+'-'+n}
function load(){NAMES.forEach(function(n){try{ext[n]=JSON.parse(localStorage.getItem(lk(n))||'{}')||{}}catch(e){}})}
function ref(n){return firebaseDB.ref(almId()==='ALM1'?'compraPro/ext/'+room()+'/'+n:'compraPro/almacenes/'+room()+'/'+almId()+'/ext/'+n)}
var extFailAt=0,extToastAt=0;
/* ---------- Envíos pendientes (sin internet) ----------
   Antes, una entrada / orden / proveedor guardado sin conexión quedaba solo en
   este equipo y el siguiente aviso de Firebase lo BORRABA de la lista. Ahora
   queda en una cola guardada en el equipo, se sigue mostrando y se envía en
   cuanto hay conexión (sin pisar una versión más nueva hecha en otra PC). */
function xqKey(){return 'wr-ext-pend-'+room()+(almId()==='ALM1'?'':'-'+almId())}
function xqLoad(){try{return JSON.parse(localStorage.getItem(xqKey())||'{}')||{}}catch(e){return{}}}
function xqSave(o){try{if(Object.keys(o).length)localStorage.setItem(xqKey(),JSON.stringify(o));else localStorage.removeItem(xqKey())}catch(e){}}
var xqSeq=0;function xqSet(n,id,c){var o=xqLoad(),t=Date.now()*1000+(xqSeq++%1000);o[n+'|'+id]={n:n,id:id,v:c,t:t};xqSave(o);return t}
function xqDone(n,id,t){var o=xqLoad(),k=n+'|'+id;if(o[k]&&(!t||o[k].t===t)){delete o[k];xqSave(o)}}
function xqOnline(){try{return !!(firebaseReady&&firebaseDB&&firebaseConnectionIsUp)}catch(e){return false}}
function xqVer(x){return x&&typeof x==='object'?(Number(x.updatedAt)||Number(x.ts)||0):0}
var xqBusy=false;
function xqFlush(){if(xqBusy||!xqOnline()||!room())return;var o=xqLoad(),ks=Object.keys(o);if(!ks.length)return;xqBusy=true;
  Promise.all(ks.map(function(k){var e=o[k];if(NAMES.indexOf(e.n)<0){xqDone(e.n,e.id,e.t);return null}
    return ref(e.n).child(e.id).transaction(function(cur){
      // Si otra computadora ya guardó una versión más nueva, se respeta la suya.
      if(cur&&e.v&&xqVer(cur)>xqVer(e.v))return;return e.v;
    }).then(function(){xqDone(e.n,e.id,e.t)}).catch(function(){})})).then(function(){xqBusy=false},function(){xqBusy=false})}
function xqOverlay(n,obj){var o=xqLoad();Object.keys(o).forEach(function(k){var e=o[k];if(e.n!==n)return;if(e.v===null)delete obj[e.id];else obj[e.id]=e.v});return obj}
setInterval(xqFlush,15000);
window.addEventListener('online',function(){setTimeout(xqFlush,1500)});
function listen(){if(on||!room())return;try{if(!firebaseReady||!firebaseDB)return}catch(e){return}
  on=true;load();setTimeout(xqFlush,800);NAMES.forEach(function(n){ref(n).on('value',function(s){ext[n]=xqOverlay(n,s.val()||{});try{localStorage.setItem(lk(n),JSON.stringify(ext[n]))}catch(e){}refresh();xqFlush()},function(){
    /* Firebase cancela el listener (p. ej. se registró antes de que Firebase Auth restaurara la sesión):
       se libera para reintentar solo; antes quedaba muerto hasta recargar la página. */
    on=false;extFailAt=Date.now();NAMES.forEach(function(x){try{ref(x).off()}catch(e){}});
    if(Date.now()-extToastAt>60000){extToastAt=Date.now();T('Sin permiso para leer '+n+'. Revisa las reglas de Firebase (database.rules.json). Se reintentará solo.','error')}})})}
function put(n,id,v){var c=v===null?null:JSON.parse(JSON.stringify(v));if(c===null)delete ext[n][id];else ext[n][id]=c;
  try{localStorage.setItem(lk(n),JSON.stringify(ext[n]))}catch(e){}
  var t=xqSet(n,id,c);
  // Con conexión se envía al instante; sin conexión queda en la cola.
  if(xqOnline()){try{ref(n).child(id).set(c).then(function(){xqDone(n,id,t)},function(err){
    var denied=/permission|denied/i.test(String(err&&(err.code||err.message)||''));
    if(denied)xqDone(n,id,t);
    T(denied?'Firebase rechazó el cambio: tu usuario no tiene permiso para guardarlo.':'No se pudo guardar en la nube; se reintentará solo.','error')})}catch(e){}}
  else T('Sin conexión: guardado en este equipo; se enviará al reconectar.','warning');
  refresh()}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
/* ---------- Secciones y menú ---------- */
function mkSection(id,html){var c=$('#content');if(!c||$('#section-'+id))return;var d=document.createElement('div');d.id='section-'+id;d.className='section';d.style.display='none';d.innerHTML=html;c.appendChild(d)}
function mkNav(){var nav=$('#sidebar nav');if(!nav||$('#nav-stock-minimo'))return;
  var h='<div class="nav-group">Gestión</div>'+
   '<a onclick="showSection(\'stock-minimo\')" id="nav-stock-minimo"><i class="fas fa-bell"></i><span>Stock mínimo</span></a>'+
   '<a onclick="showSection(\'ordenes\')" id="nav-ordenes"><i class="fas fa-file-invoice"></i><span>Órdenes de compra</span></a>'+
   '<a onclick="showSection(\'entradas\')" id="nav-entradas" data-permission="inventory.receive"><i class="fas fa-dolly"></i><span>Entradas por remisión</span></a>'+
   '<a onclick="showSection(\'seguridad\')" id="nav-seguridad" data-permission="users.manage"><i class="fas fa-shield-halved"></i><span>Seguridad</span></a>';
  nav.insertAdjacentHTML('beforeend',h)}
var TITLES={'stock-minimo':'Stock mínimo','ordenes':'Órdenes de compra','entradas':'Entradas por remisión','seguridad':'Seguridad'};
var origShow=window.showSection;
window.showSection=function(n){var r=origShow.apply(this,arguments);if(TITLES[n]){var t=$('#page-title');if(t)t.textContent=TITLES[n].toUpperCase();render(n)}return r};
function refresh(){['stock-minimo','ordenes','entradas','seguridad'].forEach(function(n){var s=$('#section-'+n);if(s&&s.style.display==='block'&&!(document.activeElement&&/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)))render(n)});if(typeof window.wrBell==='function')window.wrBell()}
function render(n){if(n==='stock-minimo')rStock();else if(n==='ordenes')rOrd();else if(n==='entradas')rEntradas();else if(n==='seguridad')rSec()}
function card(t,s){return '<div class="net-box" style="margin-bottom:14px"><div class="net-box-title">'+t+'</div>'+(s?'<div class="net-box-sub">'+s+'</div>':'')+'</div>'}
/* ---------- 2) STOCK MÍNIMO + ALERTAS ---------- */
window.wrMin=function(p){var v=ext.stockMin[p.id!=null?p.id:p.clave];return v!=null&&v!==''?Number(v):5};
function pk(p){return String(p.id!=null?p.id:p.clave)}
// Permite configurar el mínimo desde el formulario Gestionar material,
// reutilizando el mismo almacenamiento sincronizado de la sección Stock mínimo.
window.wrSetMin=function(p,value){
  if(!p)return;
  var v=Number(value);
  if(!Number.isInteger(v)||v<0)return;
  put('stockMin',pk(p),v);
};
var sq='',sf='todos';
function rStock(){var s=$('#section-stock-minimo'),smEd=hasPerm('stock.min.edit'),smDis=smEd?'':' disabled title="Necesitas el permiso «Modificar stock mínimo»"';var P=(typeof products!=='undefined'?products:[]);var low=P.filter(function(p){return(Number(p.cantidad)||0)<=window.wrMin(p)});
  var c=ext.cfg.alert||{};
  s.innerHTML=card('<i class="fas fa-bell" style="color:#ef4444"></i> Stock mínimo por material','Cada material puede tener su propio punto de reorden (por omisión 5). Las alertas y la campana usan este valor. Se comparte entre todas las computadoras.')+
  '<div class="net-box" style="margin-bottom:14px"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'+
   '<div class="form-group" style="flex:1;min-width:200px"><label>Correo para alertas</label><input id="al-mail" type="email" value="'+E(c.mail)+'" placeholder="compras@empresa.com"'+smDis+'></div>'+
   '<div class="form-group" style="flex:1;min-width:200px"><label>WhatsApp (con lada, solo números)</label><input id="al-wa" value="'+E(c.wa)+'" placeholder="5219991234567"'+smDis+'></div>'+
   (smEd?'<button class="btn btn-outline" id="al-save"><i class="fas fa-floppy-disk"></i> Guardar</button>':'')+
   '<button class="btn btn-primary" id="al-mailgo"><i class="fas fa-envelope"></i> Enviar por correo</button>'+
   '<button class="btn btn-primary" id="al-wago" style="background:#16a34a"><i class="fab fa-whatsapp"></i> Enviar por WhatsApp</button>'+(hasPerm('purchases.create')?'<button class="btn btn-outline" id="al-oc"><i class="fas fa-file-invoice"></i> Crear orden de compra</button>':'')+'</div>'+
   '<div class="net-box-sub" style="margin-top:8px">'+low.length+' materiales están en o bajo su mínimo. Los botones abren tu correo o WhatsApp con el mensaje listo; el envío automático sin abrir nada requiere un servidor.</div></div>'+
  '<div class="toolbar" style="gap:8px;flex-wrap:wrap"><div class="search-box" style="flex:2;min-width:220px"><i class="fas fa-search"></i><input id="sm-q" value="'+E(sq)+'" placeholder="Buscar material o clave..."></div>'+
   '<select id="sm-f"><option value="todos">Todos</option><option value="bajo">Solo bajo mínimo</option><option value="def">Con mínimo definido</option></select></div>'+
  '<div class="table-wrap"><table><thead><tr><th>Clave</th><th>Descripción</th><th>Stock</th><th>Mínimo</th><th>Estado</th></tr></thead><tbody id="sm-body"></tbody></table></div><div id="sm-more" style="padding:10px;text-align:center"></div>';
  $('#sm-f').value=sf;
  var q=sq.toLowerCase(),rows=P.filter(function(p){var m=window.wrMin(p),b=(Number(p.cantidad)||0)<=m;if(sf==='bajo'&&!b)return false;if(sf==='def'&&ext.stockMin[pk(p)]==null)return false;return !q||((p.clave||'')+' '+(p.descripcion||'')).toLowerCase().indexOf(q)>-1});
  rows.sort(function(a,b){return((Number(a.cantidad)||0)-window.wrMin(a))-((Number(b.cantidad)||0)-window.wrMin(b))});
  $('#sm-body').innerHTML=rows.slice(0,100).map(function(p){var q2=Number(p.cantidad)||0,m=window.wrMin(p),b=q2<=m;
    return '<tr><td>'+E(p.clave)+'</td><td>'+E(p.descripcion)+'</td><td><b>'+q2+'</b></td><td><input type="number" min="0" class="sm-in" data-k="'+E(pk(p))+'" value="'+m+'" style="width:80px"'+smDis+'></td><td><span style="font-weight:800;color:'+(b?'#ef4444':'#059669')+'">'+(b?'Reabastecer':'OK')+'</span></td></tr>'}).join('')||'<tr><td colspan="5" style="text-align:center;padding:20px">Sin resultados</td></tr>';
  if(rows.length>100)$('#sm-more').textContent='Mostrando 100 de '+rows.length+'. Usa la búsqueda para afinar.';
  $('#sm-q').oninput=function(){sq=this.value;rStock();var i=$('#sm-q');i.focus();i.setSelectionRange(sq.length,sq.length)};$('#sm-f').onchange=function(){sf=this.value;rStock()};
  Array.prototype.forEach.call(document.querySelectorAll('.sm-in'),function(i){i.onchange=function(){if(!hasPerm('stock.min.edit')){T('No tienes permiso para modificar el stock mínimo','error');return}var v=this.value===''?null:Math.max(0,Math.floor(Number(this.value)));if(v===null)put('stockMin',this.dataset.k,null);else put('stockMin',this.dataset.k,v);T('Mínimo guardado')}});
  if($('#al-oc'))$('#al-oc').onclick=function(){window.showSection('ordenes');setTimeout(function(){editOC(null,true)},100)};
  if($('#al-save'))$('#al-save').onclick=function(){if(!hasPerm('stock.min.edit')){T('No tienes permiso para modificar los destinatarios de alertas','error');return}put('cfg','alert',{mail:$('#al-mail').value.trim(),wa:$('#al-wa').value.replace(/\D/g,'')});T('Destinatarios guardados')};
  function msg(){var L=low.slice(0,40).map(function(p){return '• '+String(p.descripcion||p.clave).slice(0,70)+' — stock '+(Number(p.cantidad)||0)+' (mín. '+window.wrMin(p)+')'});return 'ALERTA DE STOCK · COMPRA ('+new Date().toLocaleDateString('es-MX')+')\n'+low.length+' materiales en o bajo su mínimo:\n'+L.join('\n')+(low.length>40?'\n… y '+(low.length-40)+' más.':'')}
  $('#al-mailgo').onclick=function(){var m=$('#al-mail').value.trim();location.href='mailto:'+encodeURIComponent(m)+'?subject='+encodeURIComponent('Alerta de stock mínimo')+'&body='+encodeURIComponent(msg())};
  $('#al-wago').onclick=function(){var w=$('#al-wa').value.replace(/\D/g,'');window.open('https://wa.me/'+w+'?text='+encodeURIComponent(msg()),'_blank','noopener')}}
/* ---------- 3) PROVEEDORES Y ÓRDENES DE COMPRA (con recepciones) ---------- */
var tab='oc',fl={q:'',e:'',p:''};
var ST=['Borrador','Pendiente','Aprobada','Enviada','Entrega parcial','Recibida','Cancelada'];
var COL={Borrador:'#6b7280',Pendiente:'#f59e0b',Aprobada:'#2563eb',Enviada:'#7c3aed','Entrega parcial':'#ea580c',Recibida:'#059669',Cancelada:'#9ca3af'};
var OPEN=['Aprobada','Enviada','Entrega parcial'],today=function(){return new Date().toISOString().slice(0,10)};
function mo(title,body,w){var m=$('#wr-mod2');if(!m){m=document.createElement('div');m.id='wr-mod2';m.className='modal-overlay';document.body.appendChild(m)}
  m.innerHTML='<div class="modal" style="max-width:'+(w||760)+'px;max-height:92vh;overflow:auto"><div class="modal-header"><h3>'+title+'</h3><button class="close-btn" id="mo-x">&times;</button></div>'+body+'</div>';m.classList.add('open');$('#mo-x').onclick=function(){m.classList.remove('open')};return m}
function F(l,h,s){return '<div class="form-group"'+(s?' style="'+s+'"':'')+'><label>'+l+'</label>'+h+'</div>'}
function norm(o){o=JSON.parse(JSON.stringify(o));o.nombre=String(o.nombre||'');o.items=o.items||[];o.items.forEach(function(i){if(i.rec==null)i.rec=o.estado==='Recibida'?i.cant:0});o.adjs=o.adjs||(o.adj?[o.adj]:[]);delete o.adj;o.recs=o.recs||[];o.log=o.log||[];if(o.iva==null)o.iva=0;return o}
function findP(i){var P=typeof products!=='undefined'?products:[];return P.filter(function(p){return String(p.id)===String(i.pid)})[0]||P.filter(function(p){return i.clave&&p.clave&&p.clave!=='N/A'&&String(p.clave)===String(i.clave)})[0]}
function ingresar(o,rc,upd){
  if(typeof addMov!=='function'||typeof products==='undefined')return{ok:false,err:'El módulo de inventario no está disponible'};
  if(!hasPerm('purchases.edit')||!hasPerm('inventory.edit'))return{ok:false,err:'Se requieren permisos para modificar compras e inventario'};
  var n=0,miss=[],plan=[],tag='OC-'+('000'+o.num).slice(-4);
  o.items.forEach(function(i,k){var q=Number(rc.items&&rc.items['i'+k])||0;if(q<=0)return;var p=findP(i);if(!p)miss.push(i.desc);else plan.push([p,i,q])});
  if(!plan.length)return{ok:false,err:'Los materiales de esta recepción no se encontraron en el catálogo'};
  try{plan.forEach(function(x){var p=x[0],i=x[1],q=x[2];p.cantidad=(Number(p.cantidad)||0)+q;if(upd)p.precio=Number(i.precio)||0;if(rc.doc)p.factura=rc.doc;p.fecha_entrada=rc.fecha||today();p.updatedAt=Date.now();
      addMov('ENTRADA',p.id,q,'Recepción '+tag+(rc.doc?' · doc '+rc.doc:'')+(rc.nota?' · '+rc.nota:''),rc.doc||tag,'',{fecha_factura:rc.fecha||today(),unitCost:Number(i.precio)||0});n+=q})}
  catch(e){return{ok:false,err:'Error al registrar la entrada ('+e.message+'). Revisa el Kardex antes de reintentar.'}}
  try{broadcastFullSync()}catch(e){}
  ['renderInventario','renderDashboard','renderMovimientos','renderKardex'].forEach(function(f){try{if(typeof window[f]==='function')window[f]()}catch(e){}});
  if(miss.length)T('Sin entrada (no está en el catálogo): '+miss.join(', '),'error');
  return{ok:true,n:n}}
function invTag(r){var ad=hasPerm('purchases.edit')&&hasPerm('inventory.edit');
  if(r.anulada)return ' · <b style="color:#6b7280">ANULADA</b> <small>('+E(r.anulada.motivo)+' · '+E(r.anulada.by)+')</small>';
  var s;if(r.inv&&r.inv.done)s=' · <b style="color:#059669">✓ En inventario</b>';else{var leg=r.inv===undefined;s=' · <b style="color:#ea580c">'+(leg?'Sin inventariar (anterior)':'⏳ Pendiente de inventariar')+'</b>'+(ad?' <button class="btn btn-outline rc-inv" data-id="'+r.id+'" style="padding:1px 8px">Dar entrada</button>':'')}
  return s+(ad?' <button class="btn btn-outline rc-an" data-id="'+r.id+'" style="padding:1px 8px;color:#ef4444">Anular</button>':'')}
function revertir(o,rc,mot){
  if(typeof addMov!=='function'||typeof products==='undefined')return{ok:false,err:'El módulo de inventario no está disponible'};
  if(!hasPerm('purchases.edit')||!hasPerm('inventory.edit'))return{ok:false,err:'Se requieren permisos para modificar compras e inventario'};
  var tag='OC-'+('000'+o.num).slice(-4),plan=[],low=[],n=0;
  o.items.forEach(function(i,k){var q=Number(rc.items&&rc.items['i'+k])||0;if(q<=0)return;var p=findP(i);if(!p)return;var st=Number(p.cantidad)||0;if(st<q)low.push(String(p.descripcion||p.clave).slice(0,40)+' (stock '+st+', a revertir '+q+')');else plan.push([p,q])});
  if(low.length)return{ok:false,err:'No se puede anular: el stock actual es menor a lo recibido en '+low.join('; ')+'. Ese material ya tuvo salidas; corrige primero con un ajuste en Kardex.'};
  if(!plan.length)return{ok:false,err:'Los materiales de esta recepción no se encontraron en el catálogo'};
  try{plan.forEach(function(x){var p=x[0],q=x[1],before=Number(p.cantidad)||0;p.cantidad=before-q;p.updatedAt=Date.now();
      addMov('SALIDA',p.id,q,'ANULACIÓN de recepción '+tag+(rc.doc?' · doc '+rc.doc:'')+': '+mot,'ANUL-'+tag,'',{stockBefore:before,kardexSource:'ANULACION_RECEPCION'});n+=q})}
  catch(e){return{ok:false,err:'Error al revertir ('+e.message+'). Revisa el Kardex antes de reintentar.'}}
  try{broadcastFullSync()}catch(e){}
  ['renderInventario','renderDashboard','renderMovimientos','renderKardex'].forEach(function(f){try{if(typeof window[f]==='function')window[f]()}catch(e){}});
  return{ok:true,n:n}}
function restate(o){if(['Recibida','Entrega parcial'].indexOf(o.estado)<0)return;var full=o.items.every(function(i){return(Number(i.rec)||0)>=(Number(i.cant)||0)}),any=o.items.some(function(i){return(Number(i.rec)||0)>0});o.estado=full?'Recibida':any?'Entrega parcial':'Enviada'}
function allOC(){return Object.keys(ext.oc).map(function(k){return norm(ext.oc[k])})}
function sub(o){return o.items.reduce(function(a,i){return a+(Number(i.cant)||0)*(Number(i.precio)||0)},0)}
function totO(o){return sub(o)*(1+(Number(o.iva)||0)/100)}
function pct(o){var a=0,b=0,qa=0,qb=0;o.items.forEach(function(i){var c=Number(i.cant)||0,r=Math.min(Number(i.rec)||0,c),p=Number(i.precio)||0;a+=r*p;b+=c*p;qa+=r;qb+=c});return b>0?Math.round(a/b*100):(qb?Math.round(qa/qb*100):0)}
function late(o){return !!o.entrega&&OPEN.indexOf(o.estado)>-1&&o.entrega<today()}
function who(){return currentUser.name||currentUser.username||''}
function logE(o,ev){o.log.push({t:new Date().toISOString(),por:who(),ev:ev})}
function letras(n){n=Math.round(n*100)/100;var e=Math.floor(n),c=Math.round((n-e)*100);
  var U=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis','veintisiete','veintiocho','veintinueve'],D=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'],C=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
  function ap(s){return s.replace(/veintiuno$/,'veintiún').replace(/uno$/,'un')}
  function b100(x){if(x<30)return U[x];var d=Math.floor(x/10),u=x%10;return D[d]+(u?' y '+U[u]:'')}
  function b1000(x){if(x===100)return 'cien';var c2=Math.floor(x/100),r=x%100;return (C[c2]+' '+(r?b100(r):'')).trim()}
  function g(x){if(x===0)return 'cero';var m=Math.floor(x/1e6),k=Math.floor(x%1e6/1000),r=x%1000,s='';if(m)s+=(m===1?'un millón':ap(g(m))+' millones')+' ';if(k)s+=(k===1?'mil':ap(b1000(k))+' mil')+' ';if(r)s+=b1000(r);return s.trim()}
  var t=e===1?'un peso':g(e)+(e%1e6===0&&e>0?' de pesos':' pesos');return (t+' '+('0'+c).slice(-2)+'/100 M.N.').replace(/^./,function(x){return x.toUpperCase()})}
function dl(blob,name){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},800)}
function badge2(o){return '<span style="font-weight:800;color:'+COL[o.estado]+'">'+o.estado+'</span>'+(late(o)?' <span style="background:#fee2e2;color:#b91c1c;border-radius:99px;padding:1px 8px;font:800 .65rem system-ui">ATRASADA</span>':'')}
function rOrd(){var s=$('#section-ordenes');var verOC=['purchases.view','purchases.create','purchases.edit','purchases.delete','orders.approve'].some(hasPerm);if(!verOC)tab='pv';
  s.innerHTML=card('<i class="fas fa-file-invoice" style="color:#059669"></i> Proveedores y órdenes de compra','Flujo: Borrador → Pendiente → Aprobada (admin) → Enviada → Entrega parcial / Recibida. Cada recepción queda registrada con fecha, documento y responsable. Al recibir, un administrador puede dar entrada automática al inventario y al Kardex.')+
  '<div class="toolbar" style="gap:8px;flex-wrap:wrap">'+(verOC?'<button class="btn '+(tab==='oc'?'btn-primary':'btn-outline')+'" id="t-oc">Órdenes</button>':'')+'<button class="btn '+(tab==='pv'?'btn-primary':'btn-outline')+'" id="t-pv">Proveedores</button><span style="flex:1"></span>'+(tab==='oc'?'<button class="btn btn-outline" id="t-xl"><i class="fas fa-file-excel"></i> Excel</button>':'')+'<button class="btn btn-primary" id="t-new"><i class="fas fa-plus"></i> '+(tab==='oc'?'Nueva orden':'Nuevo proveedor')+'</button></div><div id="ord-k"></div><div class="table-wrap" id="ord-t"></div>';
  if($('#t-oc'))$('#t-oc').onclick=function(){tab='oc';rOrd()};$('#t-pv').onclick=function(){tab='pv';rOrd()};$('#t-new').style.display=(tab==='oc'?hasPerm('purchases.create'):hasPerm('suppliers.manage'))?'inline-flex':'none';
   $('#t-new').onclick=function(){tab==='oc'?editOC():editPV()};
  if(tab==='pv'){var V=Object.keys(ext.prov).map(function(k){return ext.prov[k]});
    $('#ord-t').innerHTML='<table><thead><tr><th>Proveedor</th><th>RFC</th><th>Contacto</th><th>Teléfono</th><th>Correo</th><th></th></tr></thead><tbody>'+(V.map(function(v){return '<tr><td><b>'+E(v.nombre)+'</b></td><td>'+E(v.rfc)+'</td><td>'+E(v.contacto)+'</td><td>'+E(v.tel)+'</td><td>'+E(v.mail)+'</td><td>'+(hasPerm('suppliers.manage')?'<button class="btn btn-outline" data-pv="'+v.id+'"><i class="fas fa-pen"></i></button>':'')+'</td></tr>'}).join('')||'<tr><td colspan="6" style="text-align:center;padding:20px">Aún no hay proveedores</td></tr>')+'</tbody></table>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-pv]'),function(b){b.onclick=function(){editPV(ext.prov[this.dataset.pv])}});return}
  var A=allOC(),mes=today().slice(0,7);
  var por=A.filter(function(o){return o.estado==='Pendiente'}).length,proc=A.filter(function(o){return OPEN.indexOf(o.estado)>-1}),pend=proc.reduce(function(a,o){return a+totO(o)*(100-pct(o))/100},0),atr=A.filter(late).length,rec=A.filter(function(o){return o.estado==='Recibida'&&(o.log.slice(-1)[0]||{t:''}).t.slice(0,7)===mes||o.estado==='Recibida'&&!o.log.length}).length;
  function k(l,v,c){return '<div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px 14px"><small style="color:var(--text-light)">'+l+'</small><div style="font-size:1.25rem;font-weight:800;color:'+(c||'var(--text)')+'">'+v+'</div></div>'}
  $('#ord-k').innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:12px 0">'+k('Por aprobar',por,'#f59e0b')+k('En proceso',proc.length,'#2563eb')+k('Monto por recibir',money(pend))+k('Atrasadas',atr,atr?'#ef4444':'')+k('Recibidas',rec,'#059669')+'</div>'+
   '<div class="toolbar" style="gap:8px;flex-wrap:wrap"><div class="search-box" style="flex:2;min-width:200px"><i class="fas fa-search"></i><input id="f-q" value="'+E(fl.q)+'" placeholder="Buscar No. de orden o proveedor..."></div><select id="f-e"><option value="">Todos los estados</option>'+ST.map(function(e){return '<option'+(fl.e===e?' selected':'')+'>'+e+'</option>'}).join('')+'</select><select id="f-p"><option value="">Todos los proveedores</option>'+Object.keys(ext.prov).map(function(p){return '<option value="'+p+'"'+(fl.p===p?' selected':'')+'>'+E(ext.prov[p].nombre)+'</option>'}).join('')+'</select></div>';
  $('#f-q').oninput=function(){fl.q=this.value;drawT()};$('#f-e').onchange=function(){fl.e=this.value;drawT()};$('#f-p').onchange=function(){fl.p=this.value;drawT()};
  $('#t-xl').style.display=hasPerm('reports.export')?'inline-flex':'none';$('#t-xl').onclick=function(){xls(A)};drawT();
  function drawT(){var q=fl.q.toLowerCase(),R=A.filter(function(o){var n='oc-'+('000'+o.num).slice(-4),pn=(ext.prov[o.prov]||{}).nombre||'',nm=o.nombre||'';return(!fl.e||o.estado===fl.e)&&(!fl.p||o.prov===fl.p)&&(!q||(n+' '+pn+' '+nm).toLowerCase().indexOf(q)>-1)}).sort(function(a,b){return b.num-a.num});
    $('#ord-t').innerHTML='<table><thead><tr><th>No.</th><th>Nombre de la orden</th><th>Fecha</th><th>Entrega</th><th>Proveedor</th><th>Total</th><th>Avance</th><th>Estado</th><th></th></tr></thead><tbody>'+(R.map(function(o){var p=pct(o);return '<tr><td><b>OC-'+('000'+o.num).slice(-4)+'</b></td><td>'+E(o.nombre||'—')+'</td><td>'+E(o.fecha)+'</td><td>'+E(o.entrega||'—')+'</td><td>'+E((ext.prov[o.prov]||{}).nombre||'—')+'</td><td>'+money(totO(o))+'</td><td style="min-width:110px"><div style="height:8px;background:var(--bg);border-radius:9px;overflow:hidden"><i style="display:block;height:100%;width:'+p+'%;background:#059669"></i></div><small>'+p+'%</small></td><td>'+badge2(o)+'</td><td><button class="btn btn-outline" data-oc="'+o.id+'"><i class="fas fa-eye"></i></button></td></tr>'}).join('')||'<tr><td colspan="9" style="text-align:center;padding:20px">Sin órdenes con estos filtros</td></tr>')+'</tbody></table>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-oc]'),function(b){b.onclick=function(){editOC(ext.oc[this.dataset.oc])}})}}
function xls(A){if(!hasPerm('reports.export')){T('No tienes permiso para exportar reportes','error');return}if(typeof ExcelJS==='undefined'){T('El módulo de Excel aún no carga; reintenta','error');return}
  var wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Órdenes de compra');ws.columns=[['No.',12],['Nombre de la orden',32],['Fecha',12],['Entrega',12],['Proveedor',34],['Estado',16],['Subtotal',14],['IVA %',8],['Total',14],['Avance %',10]].map(function(c){return{header:c[0],width:c[1]}});
  A.sort(function(a,b){return a.num-b.num}).forEach(function(o){ws.addRow(['OC-'+('000'+o.num).slice(-4),o.nombre||'',o.fecha,o.entrega||'',(ext.prov[o.prov]||{}).nombre||'',o.estado,sub(o),Number(o.iva)||0,totO(o),pct(o)])});ws.getRow(1).font={bold:true};
  wb.xlsx.writeBuffer().then(function(b){dl(new Blob([b],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'ordenes-compra-'+today()+'.xlsx');T('Excel generado')})}
function editPV(v){if(!hasPerm('suppliers.manage')){T('No tienes permiso para gestionar proveedores','error');return}v=v||{id:uid()};var m=mo('Proveedor','<div class="form-grid" style="grid-template-columns:1fr 1fr">'+F('Nombre / Razón social','<input id="pv-n" value="'+E(v.nombre)+'">')+F('RFC','<input id="pv-r" value="'+E(v.rfc)+'">')+F('Contacto','<input id="pv-c" value="'+E(v.contacto)+'">')+F('Teléfono','<input id="pv-t" value="'+E(v.tel)+'">')+F('Correo','<input id="pv-m" value="'+E(v.mail)+'">','grid-column:1/-1')+'</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">'+(v.nombre?'<button class="btn btn-outline" id="pv-d" style="color:#ef4444">Eliminar</button>':'')+'<button class="btn btn-primary" id="pv-s">Guardar</button></div>',560);
  $('#pv-s').onclick=function(){var n=$('#pv-n').value.trim();if(!n){T('Escribe el nombre del proveedor','error');return}put('prov',v.id,{id:v.id,nombre:n,rfc:$('#pv-r').value.trim().toUpperCase(),contacto:$('#pv-c').value.trim(),tel:$('#pv-t').value.trim(),mail:$('#pv-m').value.trim()});m.classList.remove('open');T('Proveedor guardado')};
  var d=$('#pv-d');if(d){d.style.display=hasPerm('suppliers.manage')?'inline-flex':'none';d.onclick=function(){if(!hasPerm('suppliers.manage')){T('No tienes permiso para eliminar proveedores','error');return}if(confirm('¿Eliminar este proveedor?')){put('prov',v.id,null);m.classList.remove('open')}}}}
function nextNum(){return Math.max.apply(null,[0].concat(Object.keys(ext.oc).map(function(k){return ext.oc[k].num||0})))+1}
function editOC(o0,dup){var nuevo=!o0||dup;if(nuevo&&!hasPerm('purchases.create')){T('No tienes permiso para crear órdenes de compra','error');return}if(!nuevo&&!hasPerm('purchases.view')&&!hasPerm('purchases.edit')&&!hasPerm('purchases.delete')&&!hasPerm('orders.approve')){T('No tienes permiso para consultar órdenes','error');return}var o=o0?norm(o0):{id:uid(),num:nextNum(),fecha:today(),entrega:'',estado:'Borrador',items:[],notas:'',iva:16,prioridad:'Normal',pago:'Contado',solicitante:who(),area:'',lugar:'',adjs:[],recs:[],log:[]};
  if(dup){o.id=uid();o.num=nextNum();o.nombre=o.nombre?o.nombre+' (copia)':'';o.fecha=today();o.estado='Borrador';o.recs=[];o.log=[];o.adjs=[];delete o.aprobo;delete o.aprobadaEl;delete o.motivo;o.items.forEach(function(i){i.rec=0})}
  var P=typeof products!=='undefined'?products:[],adm=nuevo?hasPerm('purchases.create'):hasPerm('purchases.edit'),canApprove=hasPerm('orders.approve'),canDelete=hasPerm('purchases.delete'),canReceive=hasPerm('purchases.edit')&&hasPerm('inventory.edit');
  function lockedF(){return ['Borrador','Pendiente'].indexOf(o.estado)<0}
  function body(){var L=lockedF(),d=(L||!adm)?' disabled':'';
    var opts=Object.keys(ext.prov).map(function(k){return '<option value="'+k+'"'+(o.prov===k?' selected':'')+'>'+E(ext.prov[k].nombre)+'</option>'}).join('');
    function sel(id,arr,v){return '<select id="'+id+'"'+d+'>'+arr.map(function(x){return '<option'+(String(v)===String(x)?' selected':'')+'>'+x+'</option>'}).join('')+'</select>'}
    var h='<div style="margin:-6px 0 10px">'+badge2(o)+(o.aprobo?' · Aprobó: <b>'+E(o.aprobo)+'</b>':'')+(o.motivo?' · Motivo: '+E(o.motivo):'')+'</div>'+
     '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">'+F('Nombre de la orden','<input id="oc-nombre" maxlength="120" value="'+E(o.nombre||'')+'" placeholder="Ej. Compra de material de oficina"'+d+'>','grid-column:1/-1')+F('Proveedor','<select id="oc-p"'+d+'><option value="">— elegir —</option>'+opts+'</select>')+F('Fecha de la orden','<input type="date" id="oc-f" value="'+E(o.fecha)+'"'+d+'>')+F('Entrega requerida','<input type="date" id="oc-en" value="'+E(o.entrega)+'"'+d+'>')+F('Solicitante','<input id="oc-so" value="'+E(o.solicitante)+'"'+d+'>')+F('Área / Partida presupuestal','<input id="oc-ar" value="'+E(o.area)+'"'+d+'>')+F('Prioridad',sel('oc-pr',['Normal','Urgente'],o.prioridad))+F('Condiciones de pago',sel('oc-pg',['Contado','Crédito 15 días','Crédito 30 días','Crédito 45 días','Crédito 60 días'],o.pago))+F('IVA %',sel('oc-iv',[0,8,16],o.iva))+F('Lugar de entrega','<input id="oc-lu" value="'+E(o.lugar)+'"'+d+'>')+'</div>';
    if(!L&&adm)h+=F('Agregar material','<input id="oc-s" list="oc-dl" placeholder="Escribe clave o descripción y elige..."><datalist id="oc-dl">'+P.slice(0,3000).map(function(p,i){return '<option value="'+i+' · '+E(String(p.descripcion||p.clave).slice(0,80))+'">'}).join('')+'</datalist>','margin-top:8px');
    h+='<div style="overflow:auto"><table style="width:100%;margin-top:8px"><thead><tr><th>Material</th><th>Unidad</th><th>Pedido</th><th>Recibido</th><th>Pend.</th><th>Precio</th><th>Importe</th>'+((L||!adm)?'':'<th></th>')+'</tr></thead><tbody>'+o.items.map(function(i,k){var pe=Math.max(0,(Number(i.cant)||0)-(Number(i.rec)||0));return '<tr><td>'+E(i.desc)+'</td><td>'+E(i.unidad||'')+'</td><td>'+((L||!adm)?i.cant:'<input type="number" min="1" class="oi" data-k="'+k+'" data-f="cant" value="'+i.cant+'" style="width:70px">')+'</td><td style="color:#059669;font-weight:800">'+(Number(i.rec)||0)+'</td><td style="color:'+(pe?'#ea580c':'#059669')+';font-weight:800">'+pe+'</td><td>'+((L||!adm)?money(i.precio):'<input type="number" min="0" step="0.01" class="oi" data-k="'+k+'" data-f="precio" value="'+i.precio+'" style="width:90px">')+'</td><td>'+money((i.cant||0)*(i.precio||0))+'</td>'+((L||!adm)?'':'<td><button class="btn btn-outline oi-d" data-k="'+k+'">&times;</button></td>')+'</tr>'}).join('')+'</tbody></table></div>'+
     '<div style="text-align:right;margin:10px 0;line-height:1.6">Subtotal: '+money(sub(o))+'<br>IVA '+(Number(o.iva)||0)+'%: '+money(sub(o)*(Number(o.iva)||0)/100)+'<br><b style="font-size:1.1rem">Total: '+money(totO(o))+'</b><br><small style="color:var(--text-light)">'+letras(totO(o))+'</small></div>'+
     F('Notas / instrucciones al proveedor','<input id="oc-n" value="'+E(o.notas)+'"'+d+'>');
    h+='<div class="form-group" style="margin-top:8px"><label>Adjuntos (cotización, factura, remisión · máx. 3 archivos de 1 MB)</label>'+o.adjs.map(function(a,i){return '<div>📎 <a href="#" class="ad-dl" data-i="'+i+'">'+E(a.name)+'</a> <button class="btn btn-outline ad-x" data-i="'+i+'">Quitar</button></div>'}).join('')+(o.adjs.length<3?'<input type="file" id="oc-fl" accept=".pdf,.png,.jpg,.jpeg,.xlsx">':'')+'</div>';
    if(o.recs.length)h+='<div class="form-group"><label>Recepciones registradas <small style="font-weight:400">(para corregir una: anúlala y registra la correcta)</small></label>'+o.recs.map(function(r){var n=0;o.items.forEach(function(i,k){n+=Number(r.items&&r.items['i'+k])||0});return '<div style="font-size:.82rem;padding:4px 0;border-bottom:1px solid var(--border)'+(r.anulada?';opacity:.6':'')+'">'+E(r.fecha)+' · <b>'+n+'</b> pzas · Doc: '+E(r.doc||'—')+' · Recibió: '+E(r.por)+(r.nota?' · '+E(r.nota):'')+invTag(r)+'</div>'}).join('')+'</div>';
    if(o.log.length)h+='<details style="margin-top:6px"><summary style="cursor:pointer;font-size:.82rem">Bitácora ('+o.log.length+')</summary>'+o.log.map(function(l){return '<div style="font-size:.78rem;color:var(--text-light)">'+E(l.t.slice(0,16).replace('T',' '))+' · '+E(l.por)+' · '+E(l.ev)+'</div>'}).join('')+'</details>';
    var b=function(id,t,c){return '<button class="btn '+(c||'btn-outline')+'" id="'+id+'">'+t+'</button>'},e=o.estado;
     h+='<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap">'+(hasPerm('purchases.create')&&!nuevo?b('oc-dup','<i class="fas fa-copy"></i> Duplicar'):'')+(!nuevo&&hasPerm('reports.export')?b('oc-pr','<i class="fas fa-print"></i> Imprimir'):'')+
      (canDelete&&(e==='Borrador'||e==='Cancelada')&&!nuevo?b('oc-del','Eliminar'):'')+(adm&&e!=='Recibida'&&e!=='Cancelada'&&!nuevo?b('oc-can','Cancelar orden'):'')+
      (adm&&(e==='Enviada'||e==='Entrega parcial')?b('oc-cl','Cerrar con faltantes'):'')+(canApprove&&e==='Pendiente'?b('oc-ret','Devolver a borrador'):'')+
      (adm&&e==='Borrador'?b('oc-sv','Guardar borrador')+b('oc-ap0','Enviar a aprobación','btn-primary'):'')+(adm&&e==='Pendiente'?b('oc-sv','Guardar cambios'):'')+(canApprove&&e==='Pendiente'?b('oc-ap','Aprobar','btn-primary'):'')+(!canApprove&&adm&&e==='Pendiente'?'<span style="align-self:center;font-size:.82rem;color:#b45309"><i class="fas fa-hourglass-half"></i> Espera la aprobación de quien tenga el permiso «Aprobar órdenes de compra»</span>':'')+
      (adm&&e==='Aprobada'?b('oc-sv','Guardar')+b('oc-en2','Marcar enviada al proveedor','btn-primary'):'')+(['Aprobada','Enviada','Entrega parcial'].indexOf(e)>-1&&canReceive?b('oc-rc','<i class="fas fa-truck-ramp-box"></i> Registrar recepción','btn-primary'):'')+(adm&&(e==='Enviada'||e==='Entrega parcial')?b('oc-sv','Guardar'):'')+(adm&&(e==='Recibida'||e==='Cancelada')?b('oc-sv','Guardar notas/adjuntos'):'')+'</div>';
    return h}
  var m=mo((o.nombre?E(o.nombre):(nuevo?'Nueva orden':'Orden de compra'))+' · OC-'+('000'+o.num).slice(-4),'<div id="oc-b"></div>',900);
  function sync(){var g=function(i){var x=$('#'+i);return x?x.value:undefined};var v;
    if((v=g('oc-nombre'))!==undefined)o.nombre=v.trim();if((v=g('oc-p'))!==undefined)o.prov=v;if((v=g('oc-f'))!==undefined)o.fecha=v;if((v=g('oc-en'))!==undefined)o.entrega=v;if((v=g('oc-so'))!==undefined)o.solicitante=v;if((v=g('oc-ar'))!==undefined)o.area=v;if((v=g('oc-pr'))!==undefined)o.prioridad=v;if((v=g('oc-pg'))!==undefined)o.pago=v;if((v=g('oc-iv'))!==undefined)o.iva=Number(v);if((v=g('oc-lu'))!==undefined)o.lugar=v;if((v=g('oc-n'))!==undefined)o.notas=v}
  function ready(){sync();if(!o.nombre){T('Escribe el nombre de la orden','error');var ni=$('#oc-nombre');if(ni)ni.focus();return false}if(!o.prov){T('Elige un proveedor','error');return false}if(!o.items.length){T('Agrega al menos un material','error');return false}if(o.items.some(function(i){return!(Number(i.cant)>0)})){T('Hay cantidades en cero','error');return false}return true}
  function save(msg,close){if(!hasPerm(nuevo?'purchases.create':'purchases.edit')){T('No tienes permiso para guardar esta orden','error');return false}o.creo=o.creo||who();put('oc',o.id,o);if(close!==false)m.classList.remove('open');if(msg)T(msg)}
  function draw(){$('#oc-b').innerHTML=body();var on=function(id,fn){var x=$('#'+id);if(x)x.onclick=fn};
     var nameInput=$('#oc-nombre');if(nameInput)nameInput.oninput=function(){o.nombre=this.value;var title=m.querySelector('.modal-header h3');if(title)title.textContent=(o.nombre.trim()||(nuevo?'Nueva orden':'Orden de compra'))+' · OC-'+('000'+o.num).slice(-4)};
    var s=$('#oc-s');if(s)s.onchange=function(){var i=parseInt(this.value,10),p=P[i];if(p){sync();if(o.items.some(function(x){return x.pid===pk(p)})){T('Ese material ya está en la orden','error');draw();return}o.items.push({pid:pk(p),desc:String(p.descripcion||p.clave),clave:p.clave,unidad:p.unidad||'',cant:Math.max(1,window.wrMin(p)-(Number(p.cantidad)||0)),rec:0,precio:Number(p.precio)||0});draw()}};
    Array.prototype.forEach.call(m.querySelectorAll('.oi'),function(i){i.onchange=function(){sync();o.items[+this.dataset.k][this.dataset.f]=Number(this.value)||0;draw()}});
    Array.prototype.forEach.call(m.querySelectorAll('.oi-d'),function(b){b.onclick=function(){sync();o.items.splice(+this.dataset.k,1);draw()}});
    ['oc-iv'].forEach(function(id){var x=$('#'+id);if(x)x.onchange=function(){sync();draw()}});
    var f=$('#oc-fl');if(f)f.onchange=function(){var fi=this.files[0];if(!fi)return;if(fi.size>1048576){T('El archivo supera 1 MB','error');this.value='';return}var r=new FileReader();r.onload=function(){sync();o.adjs.push({name:fi.name,type:fi.type,data:r.result});draw()};r.readAsDataURL(fi)};
    Array.prototype.forEach.call(m.querySelectorAll('.ad-dl'),function(a){a.onclick=function(e){e.preventDefault();var ad=o.adjs[+this.dataset.i],l=document.createElement('a');l.href=ad.data;l.download=ad.name;l.click()}});
    Array.prototype.forEach.call(m.querySelectorAll('.ad-x'),function(b){b.onclick=function(){sync();o.adjs.splice(+this.dataset.i,1);draw()}});
    Array.prototype.forEach.call(m.querySelectorAll('.rc-inv'),function(b){b.onclick=function(){var r=o.recs.filter(function(x){return x.id===b.dataset.id})[0];if(!r||(r.inv&&r.inv.done))return;
      if(!confirm(r.inv===undefined?'Esta recepción se registró antes de que existiera la entrada automática. Si ya capturaste esta entrada manualmente en Inventario, se DUPLICARÍA. ¿Dar entrada ahora?':'Se sumarán las cantidades recibidas al inventario y se registrará la ENTRADA en el Kardex. ¿Continuar?'))return;
      sync();var res=ingresar(o,r,false);if(!res.ok){T(res.err,'error');return}r.inv={done:true,at:new Date().toISOString(),by:who()};logE(o,'Entrada a inventario · '+res.n+' pzas');put('oc',o.id,o);T('Entrada registrada: +'+res.n+' pzas');draw()}});
    Array.prototype.forEach.call(m.querySelectorAll('.rc-an'),function(b){b.onclick=function(){var r=o.recs.filter(function(x){return x.id===b.dataset.id})[0];if(!r||r.anulada)return;
      if(!hasPerm('purchases.edit')||!hasPerm('inventory.edit')){T('No tienes permiso para anular recepciones','error');return}
      var mot=prompt('Motivo de la anulación (obligatorio):');if(!mot||!mot.trim())return;mot=mot.trim();
      var inv=!!(r.inv&&r.inv.done),leg=r.inv===undefined;
      if(!confirm(inv?'Se anulará la recepción y se registrará una SALIDA en el Kardex por las cantidades recibidas. ¿Continuar?':leg?'Esta recepción es anterior a la entrada automática: solo se ajusta la orden, NO el inventario (revisa si capturaste la entrada a mano). ¿Continuar?':'Se anulará la recepción (aún no había entrado al inventario). ¿Continuar?'))return;
      sync();if(inv){var res=revertir(o,r,mot);if(!res.ok){T(res.err,'error');return}}
      r.anulada={at:new Date().toISOString(),by:who(),motivo:mot};
      o.items.forEach(function(i,k){var q=Number(r.items&&r.items['i'+k])||0;i.rec=Math.max(0,(Number(i.rec)||0)-q)});
      restate(o);logE(o,'Recepción anulada'+(inv?' (salida de inventario)':'')+': '+mot);put('oc',o.id,o);T('Recepción anulada. Puedes registrar la recepción correcta de nuevo.');draw()}});
    on('oc-sv',function(){sync();if(!o.nombre){T('Escribe el nombre de la orden','error');var ni=$('#oc-nombre');if(ni)ni.focus();return}if(o.estado!=='Borrador'&&!ready())return;if(nuevo)logE(o,'Orden creada');save('Orden guardada')});
    on('oc-ap0',function(){if(!ready())return;setSt('Pendiente','Enviada a aprobación');save('Enviada a aprobación')});
    on('oc-ap',function(){if(!hasPerm('orders.approve')){T('No tienes permiso para aprobar órdenes de compra','error');return}if(!ready())return;o.aprobo=who();o.aprobadaEl=new Date().toISOString();setSt('Aprobada','Orden aprobada');save('Orden aprobada')});
    on('oc-ret',function(){if(!hasPerm('orders.approve')){T('No tienes permiso para devolver órdenes a borrador','error');return}var r=prompt('Motivo de la devolución:');if(r===null)return;sync();setSt('Borrador','Devuelta a borrador: '+r);save('Devuelta a borrador')});
    on('oc-en2',function(){sync();setSt('Enviada','Enviada al proveedor');save('Marcada como enviada')});
    on('oc-can',function(){var r=prompt('Motivo de la cancelación:');if(!r)return;sync();o.motivo=r;setSt('Cancelada','Cancelada: '+r);save('Orden cancelada')});
    on('oc-cl',function(){var r=prompt('Faltantes aceptados. Nota de cierre:');if(r===null)return;sync();setSt('Recibida','Cerrada con faltantes: '+r);save('Orden cerrada')});
    on('oc-del',function(){if(!hasPerm('purchases.delete')){T('No tienes permiso para eliminar órdenes','error');return}if(confirm('¿Eliminar esta orden?')){put('oc',o.id,null);m.classList.remove('open')}});
    on('oc-dup',function(){sync();editOC(o,true)});
    on('oc-rc',function(){sync();recv()});on('oc-pr',function(){sync();print()})}
  function setSt(st,ev){o.estado=st;logE(o,ev)}
  function recv(){if(!hasPerm('purchases.edit')||!hasPerm('inventory.edit')){T('Se requieren permisos para modificar compras e inventario','error');return}var pend=o.items.some(function(i){return(Number(i.cant)||0)>(Number(i.rec)||0)});if(!pend){T('No hay cantidades pendientes','error');return}
    var rows=o.items.map(function(i,k){var pe=Math.max(0,(Number(i.cant)||0)-(Number(i.rec)||0));return '<tr><td>'+E(i.desc)+'</td><td>'+i.cant+'</td><td>'+(Number(i.rec)||0)+'</td><td><b>'+pe+'</b></td><td><input type="number" min="0" max="'+pe+'" class="rv" data-k="'+k+'" data-m="'+pe+'" value="0" style="width:80px"'+(pe?'':' disabled')+'></td></tr>'}).join('');
    var m2=mo('Registrar recepción · OC-'+('000'+o.num).slice(-4),'<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">'+F('Fecha de recepción','<input type="date" id="rv-f" value="'+today()+'">')+F('Factura / remisión del proveedor','<input id="rv-d" placeholder="No. de documento">')+F('Recibió','<input id="rv-p" value="'+E(who())+'">')+'</div><div style="overflow:auto"><table style="width:100%;margin-top:8px"><thead><tr><th>Material</th><th>Pedido</th><th>Ya recibido</th><th>Pendiente</th><th>Recibo ahora</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+F('Observaciones (daños, faltantes...)','<input id="rv-n">','margin-top:8px')+'<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-weight:400"><input type="checkbox" id="rv-inv" style="width:auto;margin-top:4px"'+(canReceive?' checked':' disabled')+'><span><b>Dar entrada al inventario y Kardex automáticamente</b><br><small>Suma al stock y registra una ENTRADA con el costo de la orden (sin IVA), igual que «Entrada de material». '+(canReceive?'':'Se requieren permisos de compras e inventario; la recepción quedará pendiente de inventariar.')+'</small></span></label><label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-weight:400"><input type="checkbox" id="rv-pr" style="width:auto;margin-top:4px"'+(canReceive?'':' disabled')+'><span><small>Actualizar también el precio del material en el catálogo con el precio de esta orden</small></span></label>'+'<div style="display:flex;gap:8px;justify-content:space-between;margin-top:14px"><button class="btn btn-outline" id="rv-all">Recibir todo lo pendiente</button><span><button class="btn btn-outline" id="rv-back">Volver</button> <button class="btn btn-primary" id="rv-ok">Guardar recepción</button></span></div>',820);
    $('#rv-all').onclick=function(){Array.prototype.forEach.call(m2.querySelectorAll('.rv'),function(x){x.value=x.dataset.m})};
    $('#rv-back').onclick=function(){editOC(ext.oc[o.id]||o)};
    $('#rv-ok').onclick=function(){var it={},tot2=0,bad=false;Array.prototype.forEach.call(m2.querySelectorAll('.rv'),function(x){var v=Number(x.value)||0;if(v<0||v>Number(x.dataset.m))bad=true;if(v>0){it['i'+x.dataset.k]=v;tot2+=v}});
      if(bad){T('Una cantidad excede lo pendiente','error');return}if(!tot2){T('Captura al menos una cantidad recibida','error');return}
      o.items.forEach(function(i,k){i.rec=(Number(i.rec)||0)+(it['i'+k]||0)});
      var rc={id:uid(),fecha:$('#rv-f').value,doc:$('#rv-d').value.trim(),por:$('#rv-p').value.trim(),nota:$('#rv-n').value.trim(),items:it,inv:false},msgInv='';
      if($('#rv-inv')&&$('#rv-inv').checked&&canReceive){var res=ingresar(o,rc,!!($('#rv-pr')&&$('#rv-pr').checked));if(res.ok){rc.inv={done:true,at:new Date().toISOString(),by:who()};msgInv=' · +'+res.n+' pzas al inventario'}else T((res.err||'No se pudo dar entrada')+' La recepción quedó pendiente de inventariar.','error')}
      o.recs.push(rc);
      var full=o.items.every(function(i){return(Number(i.rec)||0)>=(Number(i.cant)||0)});o.estado=full?'Recibida':'Entrega parcial';logE(o,(full?'Recepción completa':'Recepción parcial')+' · '+tot2+' pzas'+($('#rv-d').value?' · doc '+$('#rv-d').value:'')+msgInv);
      put('oc',o.id,o);m2.classList.remove('open');T((full?'Orden recibida completa':'Entrega parcial registrada')+msgInv)}}
  function print(){var v=ext.prov[o.prov]||{},w=window.open('','_blank');if(!w){T('Permite las ventanas emergentes','error');return}var rc=o.recs.length>0;
    w.document.write('<title>'+E(o.nombre||'Orden de compra')+' · OC-'+o.num+'</title><body style="font-family:Arial;padding:30px;font-size:13px">'+(typeof window.empresaEncabezado==='function'?window.empresaEncabezado():'')+'<div style="display:flex;justify-content:space-between;border-bottom:3px solid #064e3b;padding-bottom:8px"><h2 style="margin:0;color:#064e3b">ORDEN DE COMPRA</h2><div style="text-align:right"><b style="font-size:18px">OC-'+('000'+o.num).slice(-4)+'</b><br>Estado: '+o.estado+'</div></div><table width="100%" style="margin:12px 0"><tr><td valign="top"><b>Proveedor</b><br>'+E(v.nombre)+'<br>RFC: '+E(v.rfc)+'<br>'+E(v.contacto)+' · '+E(v.tel)+'<br>'+E(v.mail)+'</td><td valign="top"><b>Datos de la orden</b><br>Fecha: '+E(o.fecha)+'<br>Entrega requerida: '+E(o.entrega||'—')+'<br>Prioridad: '+E(o.prioridad)+'<br>Pago: '+E(o.pago)+'<br>Entregar en: '+E(o.lugar||'—')+'<br>Solicitante: '+E(o.solicitante)+'<br>Área/Partida: '+E(o.area||'—')+'</td></tr></table><table border="1" cellspacing="0" cellpadding="6" width="100%" style="border-collapse:collapse"><tr style="background:#ecfdf5"><th>#</th><th>Material</th><th>Unidad</th><th>Cant.</th>'+(rc?'<th>Recibido</th><th>Pend.</th>':'')+'<th>P. unit.</th><th>Importe</th></tr>'+o.items.map(function(i,k){return '<tr><td>'+(k+1)+'</td><td>'+E(i.desc)+'</td><td>'+E(i.unidad||'')+'</td><td align=right>'+i.cant+'</td>'+(rc?'<td align=right>'+(i.rec||0)+'</td><td align=right>'+Math.max(0,i.cant-(i.rec||0))+'</td>':'')+'<td align=right>'+money(i.precio)+'</td><td align=right>'+money(i.cant*i.precio)+'</td></tr>'}).join('')+'</table><div style="text-align:right;margin-top:8px">Subtotal: '+money(sub(o))+'<br>IVA '+o.iva+'%: '+money(sub(o)*o.iva/100)+'<br><b style="font-size:15px">Total: '+money(totO(o))+'</b></div><p><i>'+letras(totO(o))+'</i></p><p><b>Notas:</b> '+E(o.notas||'—')+'</p><table width="100%" style="margin-top:70px;text-align:center"><tr><td>______________________<br>Solicitó<br>'+E(o.solicitante)+'</td><td>______________________<br>Autorizó<br>'+E(o.aprobo||'')+'</td><td>______________________<br>Proveedor (acuse)</td></tr></table></body>');w.document.close();setTimeout(function(){w.print()},300)}
  draw()}
/* ---------- 1) SEGURIDAD: auditoría, contraseña propia y restablecimiento ---------- */
var DEF={admin:'240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9',operador:'e606e38b0d8c19b24cf0ee3808183162ea7cd63ff7912dbb22b5e803286b4446'};

/* ---------- ENTRADAS DIRECTAS POR REMISIÓN (sin orden de compra) ---------- */
var entDraft=[],entSearch='',entFilter='';
/* ===== ENTRADAS POR REMISIÓN · pantalla profesional (v3.5) =====
   Resumen del periodo, filtros rápidos, tabla ordenable con estado y documento,
   menú de acciones, detalle con historial, comprobante imprimible y Excel de lo filtrado.
   Solo cambia la presentación: datos, permisos, inventario y Kardex funcionan igual. */
var entF={per:'mes',desde:'',hasta:'',prov:'',doc:'',est:'',sort:'fecha',dir:-1,lim:50};
var MESES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function entFecha(d){var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||''));return m?(+m[3])+' '+MESES[+m[2]-1]+' '+m[1]:E(d||'—')}
function entTot(r){var q=0,t=0,nv=0;(r.items||[]).forEach(function(i){var c=Number(i.cantidad)||0;q+=c;t+=c*(Number(i.costo)||0);if(i.nuevo)nv++});return {q:q,t:t,n:(r.items||[]).length,nv:nv}}
function entEst(r){return r.status==='CANCELADA'?'can':(r.status==='MODIFICADA'?'mod':'reg')}
function entEstChip(r){var e=entEst(r);return '<span class="entx-st entx-st-'+e+'"><i></i>'+(e==='can'?'Cancelada':e==='mod'?'Modificada':'Registrada')+'</span>'}
function entDocs(r){var seen={},out=[];(r.items||[]).forEach(function(i){if(!i.factura)return;var t=docTipoOf(i),k=t+'|'+i.factura;if(seen[k])return;seen[k]=1;out.push({t:t,n:i.factura})});if(!out.length&&r.remision)out.push({t:'Remisión',n:String(r.remision).replace(/^Remisi[oó]n\s*/i,'')});return out}
function entDocChips(r,max){var d=entDocs(r),m=max||2;return d.slice(0,m).map(function(x){return '<span class="entx-doc"><span class="entx-dt entx-dt-'+(x.t==='Remisión'?'r':'f')+'">'+x.t+'</span>'+E(x.n)+'</span>'}).join(' ')+(d.length>m?' <small class="entx-more">+'+(d.length-m)+'</small>':'')}
function entIni(s){var w=nrm(s).replace(/[^A-Z0-9 ]/g,' ').split(' ').filter(Boolean);return (w.length>1?w[0][0]+w[1][0]:(w[0]||'?').slice(0,2))}
function entRango(){var t=today(),y=t.slice(0,4),mo=t.slice(5,7);
  if(entF.per==='mes')return [y+'-'+mo+'-01',y+'-'+mo+'-31'];
  if(entF.per==='ant'){var d=new Date(+y,+mo-2,1),yy=d.getFullYear(),mm=('0'+(d.getMonth()+1)).slice(-2);return [yy+'-'+mm+'-01',yy+'-'+mm+'-31']}
  if(entF.per==='anio')return [y+'-01-01',y+'-12-31'];
  if(entF.per==='rango')return [entF.desde||'0000-00-00',entF.hasta||'9999-99-99'];
  return ['0000-00-00','9999-99-99']}
function entPerTxt(){var t=today(),r=entRango();if(entF.per==='mes')return MESES[+t.slice(5,7)-1]+' '+t.slice(0,4);if(entF.per==='ant')return MESES[+r[0].slice(5,7)-1]+' '+r[0].slice(0,4);if(entF.per==='anio')return 'el año '+t.slice(0,4);if(entF.per==='rango')return (entF.desde?entFecha(entF.desde):'el inicio')+' a '+(entF.hasta?entFecha(entF.hasta):'hoy');return 'todo el historial'}
function entRecords(){return Object.keys(ext.entradas||{}).map(function(k){return ext.entradas[k]}).filter(function(r){return r&&r.id})}
function entFiltrar(all){var rg=entRango(),q=nrm(entFilter);
  return all.filter(function(r){var f=String(r.fecha||'');if(f<rg[0]||f>rg[1])return false;
    if(entF.prov&&nrm(r.proveedor)!==entF.prov)return false;
    if(entF.doc&&!entDocs(r).some(function(d){return d.t===entF.doc}))return false;
    if(entF.est&&entEst(r)!==entF.est)return false;
    if(q){var all2=nrm([r.folio,r.fecha,r.proveedor,r.rfc,r.remision,r.factura,r.recibio,r.referencia,r.notas,(r.items||[]).map(function(i){return [i.clave,i.descripcion,i.partida,i.contrato,i.factura,i.lote,i.servicio].join(' ')}).join(' ')].join(' '));if(q.split(' ').some(function(w){return all2.indexOf(w)<0}))return false}
    return true})}
function entOrden(rows){var k=entF.sort,d=entF.dir;return rows.sort(function(a,b){var x,y;
  if(k==='total'){x=entTot(a).t;y=entTot(b).t}else if(k==='piezas'){x=entTot(a).q;y=entTot(b).q}else if(k==='prov'){x=nrm(a.proveedor);y=nrm(b.proveedor)}else if(k==='folio'){x=String(a.folio||'');y=String(b.folio||'')}else{x=String(a.fecha||'')+String(1e15+Number(a.createdAt||0));y=String(b.fecha||'')+String(1e15+Number(b.createdAt||0))}
  return (x<y?-1:x>y?1:0)*d})}
function entAcciones(r){var can=r.status==='CANCELADA',a=[['ver','fa-eye','Ver detalle']];
  a.push(['imp','fa-print','Imprimir comprobante']);
  if(!can&&typeof window.openEtiquetasLote==='function'&&hasPerm('labels.print'))a.push(['etq','fa-tags','Imprimir etiquetas']);
  if(typeof showSection==='function'&&(hasPerm('kardex.view')||hasPerm('kardex.adjust')))a.push(['kx','fa-book','Ver movimientos en Kardex']);
  if(!can&&isAdm())a.push(['edit','fa-pen','Modificar'],['del','fa-ban','Cancelar entrada']);
  return a}
function entAccion(a,r){if(!r)return;
  if(a==='ver')viewEntrada(r);else if(a==='imp')printEntrada(r);else if(a==='edit')editEntrada(r);else if(a==='del')cancelEntrada(r);
  else if(a==='etq')window.openEtiquetasLote((r.items||[]).map(function(x){return {pid:x.pid,copies:1,qty:x.cantidad}}));
  else if(a==='kx'){var m=$('#wr-mod2');if(m)m.classList.remove('open');showSection('kardex');var s=document.getElementById('kardex-search');if(s){s.value=r.folio;if(typeof renderKardex==='function')renderKardex()}}}
function entMenu(btn,r){var old=document.getElementById('entx-menu');if(old){var same=old.dataset.id===String(r.id);old.remove();if(same)return}
  var m=document.createElement('div');m.id='entx-menu';m.className='entx-menu';m.dataset.id=r.id;m.setAttribute('role','menu');
  m.innerHTML=entAcciones(r).map(function(x){return '<button type="button" role="menuitem" data-a="'+x[0]+'" class="'+(x[0]==='del'?'entx-danger':'')+'"><i class="fas '+x[1]+'"></i> '+x[2]+'</button>'}).join('');
  document.body.appendChild(m);var b=btn.getBoundingClientRect(),w=m.offsetWidth||230,h=m.offsetHeight||200;
  m.style.left=Math.max(8,Math.min(window.innerWidth-w-8,b.right-w))+'px';m.style.top=(b.bottom+h+8>window.innerHeight?Math.max(8,b.top-h-6):b.bottom+6)+'px';
  m.onclick=function(e){var it=e.target.closest('[data-a]');if(!it)return;m.remove();entAccion(it.dataset.a,ext.entradas[r.id])};
  setTimeout(function(){var f=m.querySelector('button');if(f)f.focus()},0);
  setTimeout(function(){function off(e){if(!m.contains(e.target)&&e.target!==btn){m.remove();document.removeEventListener('mousedown',off,true);document.removeEventListener('keydown',esc,true)}}function esc(e){if(e.key==='Escape'){m.remove();btn.focus();document.removeEventListener('mousedown',off,true);document.removeEventListener('keydown',esc,true)}}document.addEventListener('mousedown',off,true);document.addEventListener('keydown',esc,true)},0)}
function rEntradas(){
  var s=$('#section-entradas');if(!s)return;
  if(!hasPerm('inventory.receive')&&!hasPerm('inventory.receipts.view')&&!hasPerm('inventory.receipts.edit')&&!hasPerm('inventory.receipts.delete')){s.innerHTML=card('Acceso restringido','No tienes permiso para consultar entradas.');return}
  var canNew=hasPerm('inventory.receive'),canView=hasPerm('inventory.receipts.view')||hasPerm('inventory.receipts.edit')||hasPerm('inventory.receipts.delete')||canNew;
  var all=entRecords(),provs={};all.forEach(function(r){var k=nrm(r.proveedor);if(k&&!provs[k])provs[k]=r.proveedor});
  var provOpt=Object.keys(provs).sort().map(function(k){return '<option value="'+E(k)+'"'+(entF.prov===k?' selected':'')+'>'+E(provs[k])+'</option>'}).join('');
  var chip=function(v,t){return '<button type="button" class="entx-chip'+(entF.per===v?' on':'')+'" data-per="'+v+'" aria-pressed="'+(entF.per===v)+'">'+t+'</button>'};
  var th=function(k,t,cls){var on=entF.sort===k;return '<th class="'+(cls||'')+'"><button type="button" class="entx-sort'+(on?' on':'')+'" data-sort="'+k+'">'+t+(on?(entF.dir<0?' ↓':' ↑'):'')+'</button></th>'};
  s.innerHTML='<div class="entx">'+
   '<div class="entx-head"><div class="entx-ttl"><span class="entx-ico"><i class="fas fa-dolly"></i></span><div><h2>Entradas por remisión</h2><p>Materiales recibidos de proveedores · se suman al inventario y al Kardex'+(isAdm()?'':' · solo el administrador modifica o cancela')+'</p></div></div>'+
   '<div class="entx-btns">'+(canView&&hasPerm('reports.export')?'<button class="btn btn-outline" id="ent-xls" title="Excel de lo que estás viendo"><i class="fas fa-file-excel"></i> Excel</button>':'')+(canNew?'<button class="btn btn-primary" id="ent-new"><i class="fas fa-plus"></i> Nueva entrada</button>':'')+'</div></div>'+
   '<div class="entx-kpis" id="ent-kpis"></div>'+
   '<div class="entx-card">'+
    '<div class="entx-bar">'+
     '<div class="search-box entx-q"><i class="fas fa-search"></i><input id="ent-q" aria-label="Buscar entradas" placeholder="Buscar folio, remisión, proveedor, clave, descripción, lote…" value="'+E(entFilter)+'"></div>'+
     '<div class="entx-chips" role="group" aria-label="Periodo">'+chip('mes','Este mes')+chip('ant','Mes pasado')+chip('anio','Este año')+chip('todo','Todo')+chip('rango','Fechas…')+'</div>'+
    '</div>'+
    '<div class="entx-bar entx-bar2">'+
     '<span class="entx-rango"'+(entF.per==='rango'?'':' hidden')+'><label>Del <input type="date" id="ent-d1" value="'+E(entF.desde)+'"></label><label>al <input type="date" id="ent-d2" value="'+E(entF.hasta)+'"></label></span>'+
     '<select id="ent-fprov" aria-label="Proveedor"><option value="">Todos los proveedores</option>'+provOpt+'</select>'+
     '<select id="ent-fdoc" aria-label="Documento"><option value="">Factura y remisión</option><option'+(entF.doc==='Factura'?' selected':'')+'>Factura</option><option'+(entF.doc==='Remisión'?' selected':'')+'>Remisión</option></select>'+
     '<select id="ent-fest" aria-label="Estado"><option value="">Todos los estados</option><option value="reg"'+(entF.est==='reg'?' selected':'')+'>Registradas</option><option value="mod"'+(entF.est==='mod'?' selected':'')+'>Modificadas</option><option value="can"'+(entF.est==='can'?' selected':'')+'>Canceladas</option></select>'+
     '<button type="button" class="entx-clear" id="ent-clear"><i class="fas fa-rotate-left"></i> Limpiar filtros</button>'+
    '</div>'+
    '<div class="table-wrap entx-tw"><table class="entx-t" data-wx-sort="1"><thead><tr>'+th('folio','Entrada · recibió')+th('prov','Proveedor')+'<th>Documento</th>'+th('piezas','Piezas','num')+th('total','Total','num')+'<th>Estado</th><th class="entx-act"><span class="sr">Acciones</span></th></tr></thead><tbody id="ent-body"></tbody></table></div>'+
    '<div class="entx-foot" id="ent-foot"></div>'+
   '</div></div>';
  var draw=function(){
    var rows=entOrden(entFiltrar(all)),act=rows.filter(function(r){return r.status!=='CANCELADA'}),can=rows.length-act.length;
    var sum={q:0,t:0,n:0,nv:0},porProv={};act.forEach(function(r){var x=entTot(r);sum.q+=x.q;sum.t+=x.t;sum.n+=x.n;sum.nv+=x.nv;var k=r.proveedor||'—';porProv[k]=(porProv[k]||0)+x.t});
    var top=Object.keys(porProv).sort(function(a,b){return porProv[b]-porProv[a]})[0];
    var k=function(l,v,s,cls){return '<div class="entx-kpi'+(cls?' '+cls:'')+'"><span>'+l+'</span><b>'+v+'</b><small>'+s+'</small></div>'};
    $('#ent-kpis').innerHTML=k('Entradas · '+entPerTxt(),act.length,can?can+' cancelada'+(can>1?'s':''):'sin canceladas')+k('Importe recibido',money(sum.t),'sin IVA · canceladas no cuentan','entx-kpi-main')+k('Piezas que entraron',sum.q.toLocaleString('es-MX'),sum.n+(sum.n===1?' renglón':' renglones')+(sum.nv?' · '+sum.nv+' alta'+(sum.nv>1?'s':'')+' nueva'+(sum.nv>1?'s':''):''))+k('Proveedor principal',top?E(top):'—',top?money(porProv[top])+' · '+Object.keys(porProv).length+' proveedor'+(Object.keys(porProv).length>1?'es':''):'sin entradas');
    var vis=rows.slice(0,entF.lim);
    $('#ent-body').innerHTML=vis.map(function(r){var x=entTot(r),c=r.status==='CANCELADA';
      return '<tr class="entx-row'+(c?' entx-can':'')+'" data-ent-open="'+E(r.id)+'" tabindex="0">'+
       '<td data-l="Entrada"><b class="entx-folio">'+E(r.folio)+'</b><small class="entx-rec" title="Recibió: '+E(r.recibio||'')+'">'+entFecha(r.fecha)+(r.recibio?' · '+E(r.recibio):'')+'</small></td>'+
       '<td data-l="Proveedor"><div class="entx-prov" title="'+E(r.proveedor||'')+'"><span class="entx-av" aria-hidden="true">'+E(entIni(r.proveedor))+'</span><div><b>'+E(r.proveedor||'—')+'</b>'+(r.rfc?'<small>'+E(r.rfc)+'</small>':'')+'</div></div></td>'+
       '<td data-l="Documento">'+(entDocChips(r)||'—')+'</td>'+
       '<td data-l="Piezas" class="num"><b class="entx-pz">'+x.q.toLocaleString('es-MX')+'</b><small title="'+x.n+' material(es)'+(x.nv?', '+x.nv+' nuevo(s) dado(s) de alta':'')+'">'+x.n+' mat.'+(x.nv?' · <span class="entx-new">'+x.nv+' nuevo'+(x.nv>1?'s':'')+'</span>':'')+'</small></td>'+
       '<td data-l="Total" class="num"><b>'+money(x.t)+'</b></td>'+
       '<td data-l="Estado">'+entEstChip(r)+'</td>'+
       '<td class="entx-act"><button class="btn btn-outline btn-sm" data-ent-view="'+E(r.id)+'" title="Ver detalle" aria-label="Ver detalle de '+E(r.folio)+'"><i class="fas fa-eye"></i></button><button class="btn btn-outline btn-sm" data-ent-more="'+E(r.id)+'" title="Más acciones" aria-label="Más acciones de '+E(r.folio)+'" aria-haspopup="menu"><i class="fas fa-ellipsis"></i></button></td></tr>'}).join('')||
      '<tr><td colspan="7" class="entx-empty"><i class="fas fa-box-open"></i><b>'+(all.length?'No hay entradas con estos filtros':'Aún no hay entradas registradas')+'</b><span>'+(all.length?'Cambia el periodo o limpia los filtros.':(canNew?'Registra la primera con «Nueva entrada».':''))+'</span></td></tr>';
    $('#ent-foot').innerHTML=rows.length?'<span>Mostrando <b>'+vis.length+'</b> de <b>'+rows.length+'</b> entrada'+(rows.length>1?'s':'')+' · '+entPerTxt()+'</span>'+(rows.length>vis.length?'<button type="button" class="btn btn-outline btn-sm" id="ent-more">Ver '+Math.min(50,rows.length-vis.length)+' más</button>':'')+'<span class="entx-foot-t">Total activo: <b>'+money(sum.t)+'</b></span>':'';
    if($('#ent-more'))$('#ent-more').onclick=function(){entF.lim+=50;draw()};
  };
  $('#ent-body').onclick=function(e){var b=e.target.closest('[data-ent-view],[data-ent-more]');
    if(b&&b.dataset.entMore){e.stopPropagation();entMenu(b,ext.entradas[b.dataset.entMore]);return}
    if(b&&b.dataset.entView){viewEntrada(ext.entradas[b.dataset.entView]);return}
    var tr=e.target.closest('[data-ent-open]');if(tr&&!e.target.closest('button,a,input,select'))viewEntrada(ext.entradas[tr.dataset.entOpen])};
  $('#ent-body').onkeydown=function(e){if(e.key==='Enter'&&e.target.dataset&&e.target.dataset.entOpen)viewEntrada(ext.entradas[e.target.dataset.entOpen])};
  $('#ent-q').oninput=function(){entFilter=this.value;entF.lim=50;draw()};
  Array.prototype.forEach.call(s.querySelectorAll('[data-per]'),function(b){b.onclick=function(){entF.per=this.dataset.per;entF.lim=50;rEntradas();if(entF.per==='rango'){var d=$('#ent-d1');if(d)d.focus()}}});
  Array.prototype.forEach.call(s.querySelectorAll('[data-sort]'),function(b){b.onclick=function(){var k=this.dataset.sort;if(entF.sort===k)entF.dir=-entF.dir;else{entF.sort=k;entF.dir=(k==='prov'||k==='folio')?1:-1}rEntradas()}});
  $('#ent-d1').onchange=function(){entF.desde=this.value;draw()};$('#ent-d2').onchange=function(){entF.hasta=this.value;draw()};
  $('#ent-fprov').onchange=function(){entF.prov=this.value;entF.lim=50;draw()};
  $('#ent-fdoc').onchange=function(){entF.doc=this.value;entF.lim=50;draw()};
  $('#ent-fest').onchange=function(){entF.est=this.value;entF.lim=50;draw()};
  $('#ent-clear').onclick=function(){entF={per:'todo',desde:'',hasta:'',prov:'',doc:'',est:'',sort:'fecha',dir:-1,lim:50};entFilter='';rEntradas()};
  if($('#ent-new'))$('#ent-new').onclick=function(){openEntrada()};
  if($('#ent-xls'))$('#ent-xls').onclick=function(){exportEntradas(entOrden(entFiltrar(all)))};
  draw();
}
/* ===== ENTRADAS POR REMISIÓN v2 =====
   Cada material lleva: clave, partida, contrato, descripción, unidad, precio, cantidad que entra y No. de factura o remisión.
   Al escribir clave, descripción o partida se sugieren los materiales que ya existen en el inventario.
   Cada renglón queda ENLAZADO a su material del inventario (pid): al registrar, modificar, quitar o cancelar,
   las existencias y el Kardex se ajustan. Solo el administrador puede modificar, quitar o cancelar. */
function isAdm(){try{return !!(typeof currentUser!=='undefined'&&currentUser&&(currentUser.role==='admin'||currentUser.role==='master'))}catch(e){return false}}
function nrm(s){return String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/\s+/g,' ').trim()}
function fx(s){s=String(s==null?'':s).trim();try{return typeof fixTextForExcel==='function'?fixTextForExcel(s):s}catch(e){return s}}
function prods(){return typeof products!=='undefined'&&Array.isArray(products)?products:[]}
function pidOf(p){return String(p.id!=null?p.id:p.clave)}
function findPid(pid){return prods().find(function(z){return pidOf(z)===String(pid)})}
function refreshInv(){['renderInventario','renderDashboard','renderMovimientos','renderKardex'].forEach(function(f){try{if(typeof window[f]==='function')window[f]()}catch(e){}})}
function newProductId(){var ids={};prods().forEach(function(p){ids[String(p.id)]=1});var id=Date.now();while(ids[String(id)])id++;return id}
var DESC_FIELDS=['clave','partida','contrato','descripcion','unidad'];
/* tipo del documento de cada material: Factura o Remisión */
var DOC_TIPOS=['Factura','Remisión'];
function docTipoOf(x){return x&&x.docTipo==='Remisión'?'Remisión':'Factura'}
function docOpts(sel){return DOC_TIPOS.map(function(t){return '<option'+(t===sel?' selected':'')+'>'+t+'</option>'}).join('')}
function docText(x){return x&&x.factura?docTipoOf(x)+' '+x.factura:''}
/* documentos de una entrada (de sus materiales); las entradas anteriores conservan su No. de remisión */
function docsOf(items,legacyRem){var d=(items||[]).map(docText).filter(function(v,i,a){return v&&a.indexOf(v)===i});if(!d.length&&legacyRem)d=['Remisión '+legacyRem];return d.join(', ')}
var ITEM_LABELS={clave:'Clave',partida:'Partida',contrato:'Contrato',descripcion:'Descripción',unidad:'Unidad',costo:'Precio',cantidad:'Cantidad que entra',factura:'No. de factura o remisión'};

/* Busca materiales existentes según el campo que se está escribiendo */
function suggest(field,q){
  q=nrm(q);if(!q)return[];
  var words=q.split(' '),qd=q.replace(/\D/g,'');
  var r=prods().filter(function(p){
    if(field==='clave'){var c=nrm(p.clave);return c.indexOf(q)>-1||(qd.length>=3&&String(p.clave||'').replace(/\D/g,'').indexOf(qd)>-1)}
    if(field==='partida')return nrm(p.partida).indexOf(q)>-1;
    var d=nrm(p.descripcion);return words.every(function(w){return d.indexOf(w)>-1})});
  return r.slice(0,12)}

/* Formulario de captura de un material (se usa en Nueva entrada y en Modificar). onAdd(item) recibe el renglón. */
function itemCapture(host,opts){
  var ID='ic'+uid();
  host.innerHTML='<div class="net-box" style="margin:12px 0"><b>Agregar material</b><div class="net-box-sub">Escribe la <b>clave</b>, la <b>descripción</b> o la <b>partida</b>: si el material ya existe aparece abajo para elegirlo y se llenan sus datos. Si no existe, se dará de alta en el inventario al guardar.</div>'+
   '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));align-items:end;margin-top:8px">'+
   F('Clave','<div style="display:flex;gap:6px"><input id="'+ID+'-clave" autocomplete="off" maxlength="60" placeholder="Clave" style="flex:1;min-width:0"><button type="button" class="btn btn-outline" id="'+ID+'-scan" title="Escanear código de barras o QR" style="flex:none;padding:0 10px"><i class="fas fa-barcode"></i></button></div>')+
   F('Partida','<input id="'+ID+'-partida" autocomplete="off" maxlength="60" placeholder="Partida">')+
   F('Contrato','<input id="'+ID+'-contrato" autocomplete="off" maxlength="80" placeholder="Contrato">')+
   F('Descripción','<input id="'+ID+'-descripcion" autocomplete="off" maxlength="400" placeholder="Descripción del material">','grid-column:span 2')+
   F('Unidad','<input id="'+ID+'-unidad" list="'+ID+'-ul" autocomplete="off" maxlength="40" placeholder="PIEZA"><datalist id="'+ID+'-ul"><option>PIEZA</option><option>CAJA</option><option>PAQUETE</option><option>FRASCO</option><option>SOBRE</option><option>ROLLO</option><option>LITRO</option><option>JUEGO</option><option>TUBO</option><option>BOLSA</option><option>ENVASE</option></datalist>')+
   F('Precio','<input type="number" id="'+ID+'-costo" min="0" step="0.01" placeholder="0.00">')+
   F('Cantidad que entra','<input type="number" id="'+ID+'-cantidad" min="1" step="1" value="1">')+
   (CAD()?F('Lote','<input id="'+ID+'-lote" maxlength="40" autocomplete="off" placeholder="Lote">')+
     F('Caducidad','<input type="date" id="'+ID+'-cad">')+
     '<label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:500;align-self:center;margin:0"><input type="checkbox" id="'+ID+'-nocad" style="width:auto;margin:0"> No controla caducidad</label>':'')+
   F('Documento (factura o remisión)','<div style="display:flex;gap:6px"><select id="'+ID+'-doctipo" style="width:auto;flex:none">'+docOpts('Factura')+'</select><input id="'+ID+'-factura" maxlength="80" placeholder="Número" style="flex:1;min-width:0"></div>','grid-column:span 2')+
   '<button class="btn btn-primary" id="'+ID+'-add" type="button"><i class="fas fa-plus"></i> Agregar</button></div>'+
   '<div id="'+ID+'-link" style="font-size:13px;margin-top:6px"></div>'+
   '<div id="'+ID+'-sug" style="display:none;border:1px solid #d9dee5;border-radius:8px;max-height:260px;overflow:auto;margin-top:6px;background:#fff"></div></div>';
  var g=function(f){return host.querySelector('#'+ID+'-'+f)},linked=null,shown=[],forzar=false; /* forzar: el usuario pidió darlo de alta como material NUEVO aunque exista uno igual */
  /* Usuarios que no son administradores no cambian los datos de un material existente */
  function lockDesc(on){DESC_FIELDS.forEach(function(f){var el=g(f);el.readOnly=!!on&&!isAdm();el.style.background=on&&!isAdm()?'#f3f4f6':''})}
  function showLink(){
    var b=g('link');
    if(linked){b.innerHTML='<span style="color:#059669;font-weight:700"><i class="fas fa-link"></i> Material existente</span> · existencia actual: <b>'+(Number(linked.cantidad)||0)+'</b> '+E(linked.unidad||'')+(isAdm()?' <small>(como administrador, si cambias clave, partida, contrato, descripción o unidad también se actualiza en el inventario)</small>':'')+' · <a href="#" id="'+ID+'-unl" style="color:#b42318">quitar enlace (dar de alta como nuevo)</a>';
      host.querySelector('#'+ID+'-unl').onclick=function(e){e.preventDefault();linked=null;forzar=true;lockDesc(false);showLink()}}
    else{var any=DESC_FIELDS.some(function(f){return g(f).value.trim()});b.innerHTML=any?'<span style="color:#b54708;font-weight:700"><i class="fas fa-circle-plus"></i> Material nuevo</span> · se dará de alta en el inventario al guardar'+(forzar?' <b>como otro material</b>, aunque exista uno igual (por ejemplo, otro precio u otro proveedor)':''):''}}
  function ncSync(){var nc=g('nocad');if(!nc)return;['lote','cad'].forEach(function(f){var el=g(f);el.disabled=nc.checked;if(nc.checked)el.value='';el.style.opacity=nc.checked?'.5':''})}
  if(g('nocad'))g('nocad').onchange=ncSync;
  function pick(p){linked=p;forzar=false;
    DESC_FIELDS.forEach(function(f){g(f).value=p[f]==null?'':String(p[f])});
    if(g('nocad')){g('nocad').checked=!!p.noCaduca;ncSync()}
    if(!g('costo').value||Number(g('costo').value)===0)g('costo').value=Number(p.precio)||0;
    g('sug').style.display='none';lockDesc(true);showLink();g('cantidad').focus();g('cantidad').select()}
  var hi=-1; /* sugerencia resaltada con las flechas */
  function paintHi(){Array.prototype.forEach.call(g('sug').querySelectorAll('[data-sg]'),function(d,i){d.style.background=i===hi?'var(--brand-soft,#ecfdf5)':''});var a=g('sug').querySelector('[data-sg="'+hi+'"]');if(a&&a.scrollIntoView)a.scrollIntoView({block:'nearest'})}
  function drawSug(field){
    hi=-1;
    if(linked){g('sug').style.display='none';return}
    shown=suggest(field,g(field).value);
    var box=g('sug');
    if(!shown.length){box.style.display='none';showLink();return}
    box.innerHTML='<div style="padding:6px 10px;font-size:12px;color:#667085;border-bottom:1px solid #eef0f3">'+shown.length+(shown.length===12?'+':'')+' material(es) existente(s) parecido(s) · haz clic (o usa ↑ ↓ y Enter) para elegir uno; si es un material distinto, sigue escribiendo</div>'+shown.map(function(p,i){
      return '<div data-sg="'+i+'" style="padding:7px 10px;border-bottom:1px solid #eef0f3;cursor:pointer"><b style="color:var(--primary-dark,#047857)">'+E(p.clave||'—')+'</b> · '+E(p.descripcion)+'<div style="font-size:12px;color:#667085">Partida: '+E(p.partida||'—')+' · Contrato: '+E(p.contrato||'—')+' · Unidad: '+E(p.unidad||'—')+' · Precio: '+money(p.precio)+' · Existencia: <b>'+(Number(p.cantidad)||0)+'</b></div></div>'}).join('');
    box.style.display='block';
    Array.prototype.forEach.call(box.querySelectorAll('[data-sg]'),function(d){d.onmouseenter=function(){this.style.background='var(--brand-soft,#ecfdf5)'};d.onmouseleave=function(){this.style.background=''};d.onclick=function(){pick(shown[+this.dataset.sg])}});
    showLink()}
  ['clave','descripcion','partida'].forEach(function(f){var el=g(f);
    el.addEventListener('input',function(){drawSug(f)});
    el.addEventListener('focus',function(){if(this.value.trim())drawSug(f)});
    el.addEventListener('keydown',function(e){
      var open=shown.length&&g('sug').style.display!=='none';
      if(open&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();hi=e.key==='ArrowDown'?Math.min(shown.length-1,hi+1):Math.max(-1,hi-1);paintHi();return}
      if(e.key==='Enter'&&open){e.preventDefault();
        /* Enter solo elige uno que el usuario resaltó con las flechas, o uno idéntico a lo escrito;
           un material solo PARECIDO nunca se elige por sí solo (antes se unía con el primero de la lista). */
        var v=nrm(this.value),ex=shown.filter(function(p){return nrm(p[f])===v});
        if(hi>=0)pick(shown[hi]);else if(ex.length===1)pick(ex[0]);else g('sug').style.display='none';return}
      if(e.key==='Escape')g('sug').style.display='none'})});
  ['contrato','unidad'].forEach(function(f){g(f).addEventListener('input',showLink)});
  /* lector de códigos: llena la clave y, si coincide exacto con un material, lo elige */
  host.querySelector('#'+ID+'-scan').onclick=function(){
    if(typeof window.wrScan!=='function'){T('El lector de códigos no está disponible','error');return}
    window.wrScan(function(code){code=String(code||'').trim();if(!code)return;
      linked=null;lockDesc(false);g('clave').value=code;
      var exact=prods().filter(function(p){return nrm(p.clave)===nrm(code)});
      if(exact.length===1){pick(exact[0]);T('Escaneado: '+exact[0].descripcion)}else{drawSug('clave');g('clave').focus();if(!exact.length)T('Clave '+code+' no está en el inventario: completa los datos para darla de alta','warning')}})};
  /* el No. factura del encabezado se copia al material mientras no se escriba uno distinto */
  var lastHead='';
  var lastTipo='';
  function syncFactura(){if(!opts.factura)return;var h=opts.factura();if(!g('factura').value.trim()||g('factura').value.trim()===lastHead)g('factura').value=h;lastHead=h;
    if(opts.docTipo){var t=opts.docTipo();if(!lastTipo||g('doctipo').value===lastTipo)g('doctipo').value=t;lastTipo=t}}
  if(opts.facturaInput)opts.facturaInput.addEventListener('input',syncFactura);
  if(opts.docTipoInput)opts.docTipoInput.addEventListener('change',syncFactura);
  syncFactura();
  function reset(){linked=null;forzar=false;lockDesc(false);['clave','partida','contrato','descripcion','unidad','costo'].forEach(function(f){g(f).value=''});g('cantidad').value='1';
    if(g('nocad')){g('lote').value='';g('cad').value='';g('nocad').checked=false;ncSync()}g('factura').value='';syncFactura();g('sug').style.display='none';showLink()}
  g('add').onclick=function(){
    if(!g('factura').value.trim())syncFactura();
    var x={};DESC_FIELDS.concat(['factura']).forEach(function(f){x[f]=fx(g(f).value)});x.docTipo=g('doctipo').value==='Remisión'?'Remisión':'Factura';
    x.costo=Number(g('costo').value);x.cantidad=Number(g('cantidad').value);
    if(!x.clave||!x.descripcion||!x.unidad){T('Captura al menos clave, descripción y unidad','error');return}
    if(!Number.isFinite(x.costo)||x.costo<0||g('costo').value===''){T('Captura un precio válido (puede ser 0)','error');return}
    if(!Number.isFinite(x.cantidad)||x.cantidad<=0){T('La cantidad que entra debe ser mayor a cero','error');return}
    if(!x.factura){T('Captura el número de '+(x.docTipo==='Remisión'?'remisión':'factura'),'error');return}
    if(g('nocad')){if(g('nocad').checked)x.noCad=true;
      if(!x.noCad){x.lote=fx(g('lote').value).toUpperCase();x.cad=window.cadNorm(g('cad').value);if(!x.lote)delete x.lote;if(!x.cad)delete x.cad}
      var ce=window.cadValidar(x.lote,x.cad,x.noCad);if(ce){T(ce,'error');(x.noCad?g('cantidad'):(!x.lote?g('lote'):g('cad'))).focus();return}}
    if(!linked&&!forzar){ /* ya existe un material igual: se pregunta si sumarlo o darlo de alta como otro */
      var same=prods().find(function(p){return nrm(p.clave)===nrm(x.clave)&&nrm(p.descripcion)===nrm(x.descripcion)});
      if(same){
        if(confirm('Ya existe un material igual en el inventario:\n«'+(same.clave||'')+' · '+(same.descripcion||'')+'»\nExistencia: '+(Number(same.cantidad)||0)+' '+(same.unidad||'')+' · Precio: '+money(same.precio)+'\n\nAceptar = sumar esta entrada a ese material.\nCancelar = darlo de alta como OTRO material (por ejemplo, otro precio u otro proveedor).'))linked=same;
        else forzar=true}}
    if(linked&&(nrm(x.clave)!==nrm(linked.clave)||nrm(x.descripcion)!==nrm(linked.descripcion))){
      /* Solo el administrador puede llegar aquí (para los demás los datos están bloqueados) */
      if(confirm('Este renglón está enlazado al material existente:\n«'+(linked.clave||'')+' · '+(linked.descripcion||'')+'»\n\npero cambiaste la clave o la descripción a:\n«'+x.clave+' · '+x.descripcion+'»\n\nAceptar = darlo de alta como MATERIAL NUEVO (el existente no se modifica).\nCancelar = sumarlo al material existente y cambiarle su clave/descripción.')){linked=null;forzar=true}
    }
    if(!linked&&!(isAdm()||hasPerm('inventory.create'))){T('El material no existe en el inventario y no tienes permiso para darlo de alta. Elige uno existente o pide al administrador.','error');return}
    if(linked){x.pid=pidOf(linked);if(!isAdm())DESC_FIELDS.forEach(function(f){x[f]=String(linked[f]==null?'':linked[f])})}else{x.pid=null;x.nuevo=true;if(forzar)x.forzarNuevo=true}
    opts.onAdd(x);reset();g('clave').focus()};
  showLink();
  return {reset:reset}}

/* Lote y caducidad por renglón (solo pantalla / Excel de caducidades) */
function CAD(){return typeof window.cadValidar==='function'}
function lotOf(x){return x&&!x.noCad&&x.lote?window.cadLotKey(x.lote,x.cad):''}
function lotSel(x,q){var k=lotOf(x);return k?{lotesSel:[{k:k,q:Number(q)||0}]}:{}}
function cadCol(x,i,editable){if(!CAD())return '';
  if(!editable){if(x.noCad)return '<td><small style="color:#64748b">No caduca</small></td>';if(!x.lote)return '<td><small style="color:#94a3b8">—</small></td>';
    return '<td><span class="cad-mini" style="'+window.cadChipSty(window.cadSev(window.cadNorm(x.cad)))+'">'+E(x.lote)+' · '+E(window.cadFCorta(window.cadNorm(x.cad)))+'</span></td>'}
  var nc=!!x.noCad;
  return '<td class="ent-cad"><div style="display:flex;flex-direction:column;gap:3px">'+
    (nc?'<span style="font-size:12px;color:#64748b;padding:3px 0">No controla caducidad</span>':
     '<input data-it="'+i+'" data-f="lote" value="'+E(x.lote||'')+'" placeholder="Lote" title="Lote" style="width:104px;padding:3px 5px;font-size:12.5px'+(x.lote?'':';border-color:#f97316')+'">'+
     '<input type="date" data-it="'+i+'" data-f="cad" value="'+E(window.cadNorm(x.cad||''))+'" title="Caducidad" style="width:104px;padding:2px 4px;font-size:12px'+(window.cadNorm(x.cad||'')?'':';border-color:#f97316')+'">')+
    '<span style="display:flex;gap:8px;align-items:center;font-size:11px"><label style="display:inline-flex;gap:3px;align-items:center;margin:0;font-weight:500"><input type="checkbox" data-it="'+i+'" data-f="noCad"'+(nc?' checked':'')+' style="width:auto;margin:0"> No caduca</label>'+
    (nc?'':'<button type="button" class="cad-link" data-itsplit="'+i+'" title="Parte de estas piezas trae otro lote">+ lote</button>')+'</span></div></td>'}

/* Servicio por renglón (solo pantalla / reporte por servicio) */
function SVC(){return typeof window.svcOptionsHtml==='function'}
function svcCol(x,i,editable){if(!SVC())return '';
  if(!editable)return '<td>'+(x.servicio?window.svcChip(x.servicio):'<span style="color:#94a3b8">—</span>')+'</td>';
  return '<td><select data-it="'+i+'" data-f="servicio" title="Servicio de este material" style="width:'+(CAD()?98:112)+'px;padding:3px 4px;font-size:12px">'+window.svcOptionsHtml(x.servicio||'')+'</select></td>'}
/* Tabla de renglones. editable=true: el administrador edita cualquier campo y puede quitar renglones */
function itemsTable(host,list,editable,onChange){
  if(!document.getElementById('ent-it-css')){var st=document.createElement('style');st.id='ent-it-css';st.textContent='table.ent-it th,table.ent-it td{padding:6px 4px!important;font-size:12.5px;white-space:nowrap}table.ent-it th{font-size:11px!important}';document.head.appendChild(st)}
  function draw(){
    var tot=list.reduce(function(a,x){return a+(Number(x.cantidad)||0)*(Number(x.costo)||0)},0);
    var cell=function(x,i,f,type,w){
      if(!editable)return E(x[f]);
      var linkedLocked=x.pid&&!isAdm()&&DESC_FIELDS.indexOf(f)>-1;
      return '<input data-it="'+i+'" data-f="'+f+'" '+(type?'type="'+type+'" min="'+(f==='cantidad'?'1':'0')+'" step="'+(f==='cantidad'?'1':'0.01')+'"':'')+' value="'+E(x[f])+'" title="'+E(x[f])+'" style="width:'+w+'px;padding:3px 5px;font-size:12.5px'+(linkedLocked?';background:#f3f4f6" readonly':'"')+'>'};
    host.innerHTML='<div class="table-wrap"><table class="ent-it"><thead><tr><th>Clave</th><th>Partida</th><th>Contrato</th><th>Descripción</th><th>Unidad</th><th>Precio</th><th>Cantidad</th><th>Factura / remisión</th><th>Importe</th><th>Inventario</th>'+(CAD()?'<th>Lote · Caducidad</th>':'')+(SVC()?'<th>Servicio</th>':'')+(editable?'<th></th>':'')+'</tr></thead><tbody>'+
     (list.map(function(x,i){var p=x.pid?findPid(x.pid):null;
       var inv=x.pid?(p?'<span style="color:#059669" title="Enlazado al inventario"><i class="fas fa-link"></i> '+(Number(p.cantidad)||0)+'</span>':'<span style="color:#b42318">no encontrado</span>'):'<span style="color:#b54708">nuevo</span>';
       var sv=SVC(),cd=CAD();return '<tr><td>'+cell(x,i,'clave','',95)+'</td><td>'+cell(x,i,'partida','',sv?(cd?44:48):62)+'</td><td>'+cell(x,i,'contrato','',sv?(cd?50:54):70)+'</td><td>'+cell(x,i,'descripcion','',sv?(cd?108:127):210)+'</td><td>'+cell(x,i,'unidad','',cd?58:64)+'</td><td>'+(editable?cell(x,i,'costo','number',cd?62:70):money(x.costo))+'</td><td>'+(editable?cell(x,i,'cantidad','number',cd?54:62):E(x.cantidad))+'</td><td>'+(editable?'<select data-it="'+i+'" data-f="docTipo" style="width:auto;padding:3px 4px;font-size:12.5px">'+docOpts(docTipoOf(x))+'</select> '+cell(x,i,'factura','',sv?70:80):E(docText(x)))+'</td><td>'+money((Number(x.cantidad)||0)*(Number(x.costo)||0))+'</td><td>'+inv+'</td>'+cadCol(x,i,editable)+svcCol(x,i,editable)+
        (editable?'<td><button class="btn btn-danger btn-sm" data-itdel="'+i+'" title="Quitar este material"><i class="fas fa-trash"></i></button></td>':'')+'</tr>'}).join('')||'<tr><td colspan="13" style="text-align:center;padding:16px">Agrega al menos un material</td></tr>')+
     '</tbody></table></div><div style="text-align:right;font-weight:800;padding:10px">Total: '+money(tot)+'</div>';
    Array.prototype.forEach.call(host.querySelectorAll('[data-it]'),function(inp){inp.onchange=function(){var x=list[+this.dataset.it],f=this.dataset.f;
      if(f==='noCad'){if(this.checked){x.noCad=true;delete x.lote;delete x.cad}else delete x.noCad}
      else if(f==='lote'){x.lote=fx(this.value).toUpperCase();if(!x.lote)delete x.lote}
      else if(f==='cad'){var cv=window.cadNorm(this.value);if(cv)x.cad=cv;else delete x.cad}
      else if(f==='docTipo'){x.docTipo=this.value==='Remisión'?'Remisión':'Factura'}
      else if(f==='servicio'){if(!window.svcHandleSelect(this,x.servicio||'')){return}var sv=window.svcNorm(this.value);if(sv)x.servicio=sv;else delete x.servicio}
      else if(f==='cantidad'||f==='costo'){var n=Number(this.value);if(!Number.isFinite(n)||n<0||(f==='cantidad'&&n<=0)){T(f==='cantidad'?'La cantidad debe ser mayor a cero (para quitarlo usa el bote de basura)':'Precio no válido','error');this.value=x[f];return}x[f]=n}
      else{var v=fx(this.value);if(!v&&f!=='partida'&&f!=='contrato'){T(ITEM_LABELS[f]+' no puede quedar vacío','error');this.value=x[f];return}x[f]=v}
      draw();if(onChange)onChange()}});
    Array.prototype.forEach.call(host.querySelectorAll('[data-itsplit]'),function(b){b.onclick=function(){var i=+this.dataset.itsplit,x=list[i],tot=Number(x.cantidad)||0;
      if(tot<2){T('Para dividir en dos lotes el renglón necesita al menos 2 piezas','warning');return}
      var r=prompt('De las '+tot+' piezas de '+x.clave+', ¿cuántas traen OTRO lote?',String(Math.floor(tot/2)));if(r===null)return;var n=Number(r);
      if(!Number.isFinite(n)||n<=0||n>=tot){T('Escribe una cantidad entre 1 y '+(tot-1),'error');return}
      x.cantidad=tot-n;var y=Object.assign({},x,{cantidad:n});delete y.lote;delete y.cad;delete y._lid;delete y.movId;list.splice(i+1,0,y);draw();if(onChange)onChange();
      var el=host.querySelector('input[data-it="'+(i+1)+'"][data-f="lote"]');if(el)el.focus()}});
    Array.prototype.forEach.call(host.querySelectorAll('[data-itdel]'),function(b){b.onclick=function(){list.splice(+this.dataset.itdel,1);draw();if(onChange)onChange()}});
  }
  draw();return {draw:draw}}

/* Da de alta o enlaza y suma al inventario un renglón (alta nueva o agregado en modificación) */
var _altasRem=null; /* materiales dados de alta durante el guardado de una remisión */
function ingresarRenglon(x,rec,now){
  var p=x.pid?findPid(x.pid):null;
  if(x.pid&&!p)throw new Error('El material '+x.clave+' ya no existe en el inventario');
  /* Material nuevo repetido en la misma remisión (por ejemplo, dividido en dos lotes): se usa el que ya se dio de alta */
  var kNuevo=nrm(x.clave)+'|'+nrm(x.descripcion);
  if(!p&&!x.pid){
    var ya=_altasRem&&_altasRem[kNuevo]?findPid(_altasRem[kNuevo]):null; /* ya se dio de alta en esta misma remisión (p. ej. otro lote) */
    /* Si el usuario pidió darlo de alta como OTRO material, no se une con uno anterior igual */
    if(!ya&&!x.forzarNuevo)ya=prods().find(function(q){return nrm(q.clave)===nrm(x.clave)&&nrm(q.descripcion)===nrm(x.descripcion)});
    if(ya){p=ya;x.pid=pidOf(ya)}}
  if(!p){p={id:newProductId(),clave:x.clave,descripcion:x.descripcion,unidad:x.unidad,precio:Number(x.costo)||0,cantidad:0,factura:x.factura,partida:x.partida,contrato:x.contrato,fecha_entrada:rec.fecha,bloqueado:false,updatedAt:now};
    products.push(p);x.pid=pidOf(p);x.nuevo=true;if(_altasRem)_altasRem[kNuevo]=x.pid}
  else if(isAdm())DESC_FIELDS.forEach(function(f){if(x[f]!=null&&String(x[f]).trim()!=='')p[f]=x[f]});
  var before=Number(p.cantidad)||0;p.cantidad=before+Number(x.cantidad);p.precio=Number(x.costo)||0;p.factura=x.factura||rec.factura||'';p.fecha_entrada=rec.fecha;p.updatedAt=now;
  if(x.servicio&&typeof window.svcAsignar==='function')window.svcAsignar(p,x.servicio);
  if(CAD()){if(x.noCad)p.noCaduca=true;else if(x.lote)delete p.noCaduca}
  addMov('ENTRADA',p.id,x.cantidad,'Entrada de material'+(x.factura?' · '+docText(x):'')+(rec.proveedor?' · '+rec.proveedor:''),rec.folio,'',{stockBefore:before,fecha_factura:rec.fecha,unitCost:Number(x.costo)||0,partida:x.partida,contrato:x.contrato,clave:x.clave,desc:x.descripcion,kardexSource:'ENTRADA_REMISION',servicio:x.servicio||'',lote:(!x.noCad&&x.lote)||'',cad:(!x.noCad&&x.cad)||''});
  if(movimientos[0]&&movimientos[0].type==='ENTRADA')x.movId=movimientos[0].id;
  return p}

function openEntrada(){
  if(!hasPerm('inventory.receive')){T('No tienes permiso para registrar entradas de materiales','error');return}
  entDraft=[];
  var provOpts=Object.keys(ext.prov||{}).map(function(k){return '<option>'+E(ext.prov[k].nombre)+'</option>'}).join('');
  var ocOpts=Object.keys(ext.oc||{}).map(function(k){return ext.oc[k]}).filter(function(o){return o&&['Aprobada','Enviada','Entrega parcial','Recibida'].indexOf(o.estado)>-1}).sort(function(a,b){return Number(b.num)-Number(a.num)}).slice(0,200).map(function(o){return '<option value="OC-'+('000'+o.num).slice(-4)+'">'+E((o.nombre||'Orden')+' · '+((ext.prov[o.prov]||{}).nombre||'')+' · '+o.estado)+'</option>'}).join('');
  var m=mo('Nueva entrada por remisión',
   '<div class="entx-sec"><span>1</span>Datos del documento</div>'+
   '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">'+
   F('Proveedor / razón social','<input id="en-prov" list="en-prov-list" maxlength="160" placeholder="Nombre del proveedor"><datalist id="en-prov-list">'+provOpts+'</datalist>')+
   F('RFC del proveedor','<input id="en-rfc" maxlength="20" placeholder="RFC">')+
   F('Fecha de remisión','<input type="date" id="en-fecha" value="'+today()+'">')+
   F('Documento (se copia a cada material)','<div style="display:flex;gap:6px"><select id="en-doctipo" style="width:auto;flex:none">'+docOpts('Factura')+'</select><input id="en-factura" maxlength="80" placeholder="Número" style="flex:1;min-width:0"></div>')+
   F('Almacén / ubicación','<input id="en-almacen" maxlength="100" value="Almacén general">')+
   F('Recibió','<input id="en-recibio" maxlength="100" value="'+E(who())+'">')+
   F('Referencia / orden relacionada (opcional)','<input id="en-ref" list="en-oc-list" maxlength="100" placeholder="Sin orden de compra"><datalist id="en-oc-list">'+ocOpts+'</datalist>')+
   (SVC()?F('Servicio (se copia a cada material)','<select id="en-servicio">'+window.svcOptionsHtml('')+'</select>'):'')+
   '</div>'+
   '<div class="entx-sec"><span>2</span>Materiales que llegaron</div>'+
   '<div id="en-cap"></div><div id="en-items"></div>'+
   '<div class="entx-sec"><span>3</span>Observaciones</div>'+
   F('Notas de la recepción (opcional)','<textarea id="en-notas" rows="2" maxlength="1000" placeholder="Estado del material, faltantes, daños, etc."></textarea>')+
   '<div class="entx-savebar"><div id="en-sum" class="entx-sumbar"></div><button class="btn btn-outline" id="en-cancel">Cancelar</button><button class="btn btn-primary" id="en-save"><i class="fas fa-save"></i> Registrar entrada</button></div>',1320);
  var sumBar=function(){var q=0,t=0,nv=0;entDraft.forEach(function(x){var c=Number(x.cantidad)||0;q+=c;t+=c*(Number(x.costo)||0);if(!x.pid)nv++});var el=$('#en-sum');if(el)el.innerHTML=entDraft.length?'<span><b>'+entDraft.length+'</b> material'+(entDraft.length>1?'es':'')+(nv?' ('+nv+' nuevo'+(nv>1?'s':'')+')':'')+'</span><span><b>'+q.toLocaleString('es-MX')+'</b> pieza'+(q===1?'':'s')+'</span><span class="entx-sumbar-t">Total <b>'+money(t)+'</b></span>':'<span>Aún no agregas materiales</span>'};
  var tbl0=itemsTable($('#en-items'),entDraft,true,sumBar),tbl={draw:function(){tbl0.draw();sumBar()}};sumBar();
  /* Proveedor del catálogo: llena su RFC. Orden de compra elegida: llena el proveedor. */
  var provBy=function(n){var k=Object.keys(ext.prov||{}).find(function(id){return nrm(ext.prov[id].nombre)===nrm(n)});return k?ext.prov[k]:null};
  $('#en-prov').addEventListener('change',function(){var v=provBy(this.value);if(v&&v.rfc&&!$('#en-rfc').value.trim())$('#en-rfc').value=v.rfc});
  $('#en-ref').addEventListener('change',function(){var o=entOC({referencia:this.value});if(o&&!$('#en-prov').value.trim()){var v=ext.prov[o.prov];if(v){$('#en-prov').value=v.nombre||'';if(v.rfc&&!$('#en-rfc').value.trim())$('#en-rfc').value=v.rfc}}});
  itemCapture($('#en-cap'),{factura:function(){return $('#en-factura').value.trim()},facturaInput:$('#en-factura'),docTipo:function(){return $('#en-doctipo').value},docTipoInput:$('#en-doctipo'),onAdd:function(x){
    if(SVC()&&!x.servicio){var gs=$('#en-servicio')?window.svcNorm($('#en-servicio').value):'';if(gs&&gs!=='__NUEVO')x.servicio=gs;else{var lp=x.pid?findPid(x.pid):null;if(lp&&lp.servicio)x.servicio=lp.servicio}}
    var same=entDraft.find(function(y){return x.pid&&y.pid===x.pid&&y.factura===x.factura&&docTipoOf(y)===docTipoOf(x)&&Number(y.costo)===Number(x.costo)&&(window.svcSame?window.svcSame(y.servicio,x.servicio):true)&&lotOf(y)===lotOf(x)&&!!y.noCad===!!x.noCad});
    if(same)same.cantidad=Number(same.cantidad)+Number(x.cantidad);else entDraft.push(x);tbl.draw()}});
  if($('#en-servicio')){var enSvcPrev='';$('#en-servicio').onchange=function(){if(!window.svcHandleSelect(this,enSvcPrev))return;var nv=window.svcNorm(this.value),old=enSvcPrev;enSvcPrev=nv;
    entDraft.forEach(function(x){if(!x.servicio||window.svcSame(x.servicio,old)){if(nv)x.servicio=nv;else delete x.servicio}});tbl.draw()}}
  $('#en-cancel').onclick=function(){m.classList.remove('open')};
  $('#en-save').onclick=async function(){
    if(!hasPerm('inventory.receive')){T('No tienes permiso para registrar entradas','error');return}
    var proveedor=$('#en-prov').value.trim(),fecha=$('#en-fecha').value;
    if(!proveedor||!fecha||!$('#en-recibio').value.trim()){T('Completa proveedor, fecha y responsable de recepción','error');return}
    if(!entDraft.length){T('Agrega al menos un material','error');return}
    for(var i=0;i<entDraft.length;i++){var x=entDraft[i];
      if(x.pid&&!findPid(x.pid)){T('El material '+x.clave+' ya no existe en el inventario','error');return}
      if(!(Number(x.cantidad)>0)||!(Number(x.costo)>=0)||!x.factura){T('Revisa cantidad, precio y número de factura o remisión de '+x.clave,'error');return}
      if(CAD()){var ce=window.cadValidar(x.lote,x.cad,x.noCad,x.clave);if(ce){T(ce,'error');return}}}
    if(CAD()&&!window.cadAvisoCaducidad(entDraft.map(function(x){return {lote:x.lote,cad:x.cad,noCad:x.noCad,etq:x.clave}})))return;
    var id=uid(),folio='ENT-'+today().replace(/-/g,'')+'-'+id.slice(-5),now=Date.now();
    /* Las entradas por remisión llevan su propio folio ENT-… en todos los almacenes:
       nunca consumen un folio F-### (esos son solo para ventas y vales). */
    var facturas=entDraft.map(function(x){return x.factura}).filter(function(v,i,a){return v&&a.indexOf(v)===i});
    var record={id:id,folio:folio,proveedor:proveedor,rfc:$('#en-rfc').value.trim(),remision:docsOf(entDraft),fecha:fecha,factura:$('#en-factura').value.trim()||facturas.join(', '),docTipo:$('#en-doctipo').value==='Remisión'?'Remisión':'Factura',almacen:$('#en-almacen').value.trim(),recibio:$('#en-recibio').value.trim(),referencia:$('#en-ref').value.trim(),notas:$('#en-notas').value.trim(),createdAt:now,createdBy:who(),status:'REGISTRADA',v:2};
    try{
      var altas=0;
      _altasRem={};try{entDraft.forEach(function(x){var wasNew=!x.pid;ingresarRenglon(x,record,now);if(wasNew)altas++})}finally{_altasRem=null}
      record.items=entDraft.map(function(x){return Object.assign({},x)});
      put('entradas',id,record);
      if(typeof window.almRegisterFolioUse==='function')window.almRegisterFolioUse(folio,'Entrada por remisión');
      broadcastFullSync();refreshInv();
      m.classList.remove('open');T('Entrada registrada: existencias y Kardex actualizados'+(altas?' · '+altas+' material(es) nuevo(s) dado(s) de alta':''));
      rEntradas();
    }catch(err){console.error(err);T('No se pudo completar la entrada: '+err.message,'error')}
  };
}

/* Movimiento ENTRADA con que se registró un renglón de la remisión */
function entradaMov(x,folio,pid){
  var mv=Array.isArray(movimientos)?movimientos:[];
  if(x.movId){var a=mv.find(function(m){return String(m.id)===String(x.movId)});if(a)return a}
  var c=mv.filter(function(m){return m&&m.type==='ENTRADA'&&String(m.folio)===String(folio)&&String(m.productId)===String(pid)&&m.kardexSource==='ENTRADA_REMISION'});
  var same=c.filter(function(m){return Math.abs((Number(m.qty)||0)-(Number(x.cantidad)||0))<1e-9&&lotOf({lote:m.lote,cad:m.cad})===lotOf(x)});
  return same[0]||c.find(function(m){return lotOf({lote:m.lote,cad:m.cad})===lotOf(x)})||null}

/* ---------- Modificación (solo administrador) ---------- */
function editEntrada(r){
  if(!isAdm()){T('Solo el administrador puede modificar entradas por remisión','error');return}
  if(!r||r.status==='CANCELADA'){T('Esta entrada ya está cancelada','error');return}
  var orig=(r.items||[]).map(function(x,i){return Object.assign({},x,{_lid:'L'+i})});
  var draft=orig.map(function(x){return Object.assign({},x)});
  var m=mo('Modificar entrada '+E(r.folio),
    '<div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">'+
    F('Proveedor','<input id="ee-prov" maxlength="160" value="'+E(r.proveedor)+'">')+
    F('RFC','<input id="ee-rfc" maxlength="20" value="'+E(r.rfc)+'">')+
    F('Fecha','<input type="date" id="ee-fecha" value="'+E(r.fecha)+'">')+
    F('Documento','<div style="display:flex;gap:6px"><select id="ee-doctipo" style="width:auto;flex:none">'+docOpts(r.docTipo==='Remisión'?'Remisión':'Factura')+'</select><input id="ee-factura" maxlength="80" value="'+E(r.factura)+'" style="flex:1;min-width:0"></div>')+
    F('Almacén','<input id="ee-almacen" maxlength="100" value="'+E(r.almacen)+'">')+
    F('Recibió','<input id="ee-recibio" maxlength="100" value="'+E(r.recibio)+'">')+
    F('Referencia','<input id="ee-ref" maxlength="100" value="'+E(r.referencia)+'">')+'</div>'+
    '<p class="net-box-sub">Puedes cambiar cualquier dato de cada material, quitarlo (bote de basura) o agregar otros. Al guardar: las diferencias de cantidad se registran en el Kardex como ENTRADA o SALIDA con el folio original, un material quitado se descuenta del inventario, y los cambios de clave, partida, contrato, descripción, unidad o precio se actualizan en el material enlazado del inventario.</p>'+
    '<div id="ee-items"></div><div id="ee-cap"></div>'+
    F('Observaciones','<textarea id="ee-notas" rows="2" maxlength="1000">'+E(r.notas)+'</textarea>')+
    '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button class="btn btn-outline" id="ee-cancel">Cerrar</button><button class="btn btn-primary" id="ee-save"><i class="fas fa-save"></i> Guardar cambios</button></div>',1320);
  var tbl=itemsTable($('#ee-items'),draft,true);
  itemCapture($('#ee-cap'),{factura:function(){return $('#ee-factura').value.trim()},facturaInput:$('#ee-factura'),docTipo:function(){return $('#ee-doctipo').value},docTipoInput:$('#ee-doctipo'),onAdd:function(x){draft.push(x);tbl.draw()}});
  $('#ee-cancel').onclick=function(){m.classList.remove('open')};
  $('#ee-save').onclick=async function(){
    if(!isAdm()){T('Solo el administrador puede modificar entradas','error');return}
    if(!draft.length){T('La entrada debe conservar al menos un material. Para anularla completa usa Cancelar entrada.','error');return}
    var rec={folio:r.folio,remision:docsOf(draft),fecha:$('#ee-fecha').value,factura:$('#ee-factura').value.trim(),proveedor:$('#ee-prov').value.trim()};
    if(!rec.fecha||!rec.proveedor){T('Proveedor y fecha son obligatorios','error');return}
    /* 1) planear todos los ajustes y validar antes de tocar el inventario */
    var ops=[],need={},byLid={};
    draft.forEach(function(x){if(x._lid)byLid[x._lid]=x});
    try{
      orig.forEach(function(o){
        var d=byLid[o._lid],p=o.pid?findPid(o.pid):null;
        if(!d){if(!p)throw new Error('No se encontró en el inventario el material '+o.clave+' que intentas quitar');ops.push({k:'quitar',o:o,p:p});need[pidOf(p)]=(need[pidOf(p)]||0)+Number(o.cantidad);return}
        if(!p)throw new Error('No se encontró en el inventario el material '+o.clave);
        if(!(Number(d.cantidad)>0)||!(Number(d.costo)>=0)||!d.factura)throw new Error('Revisa cantidad, precio y número de factura o remisión de '+d.clave);
        if(CAD()){var ce=window.cadValidar(d.lote,d.cad,d.noCad,d.clave);if(ce)throw new Error(ce)}
        var delta=Number(d.cantidad)-Number(o.cantidad);
        if(delta<0)need[pidOf(p)]=(need[pidOf(p)]||0)+(-delta);
        ops.push({k:'cambiar',o:o,d:d,p:p,delta:delta})});
      Object.keys(need).forEach(function(pid){var p=findPid(pid);if((Number(p.cantidad)||0)+1e-9<need[pid])throw new Error('Existencia insuficiente de '+p.clave+' ('+(Number(p.cantidad)||0)+') para descontar '+need[pid]+'. Ese material ya tuvo salidas; ajusta primero en Kardex.')});
      draft.forEach(function(x){if(!x._lid&&x.pid&&!findPid(x.pid))throw new Error('El material '+x.clave+' ya no existe en el inventario');
        if(!x._lid&&CAD()){var ce=window.cadValidar(x.lote,x.cad,x.noCad,x.clave);if(ce)throw new Error(ce)}});
    }catch(err){T(err.message,'error');return}
    if(CAD()&&!window.cadAvisoCaducidad(draft.filter(function(x){var o=x._lid&&orig.find(function(z){return z._lid===x._lid});return !o||lotOf(o)!==lotOf(x)}).map(function(x){return {lote:x.lote,cad:x.cad,noCad:x.noCad,etq:x.clave}})))return;
    /* 2) aplicar */
    try{
      var now=Date.now(),note='Modificación de la entrada '+r.folio;
      ops.forEach(function(op){var p=op.p,before=Number(p.cantidad)||0;
        if(op.k==='quitar'){p.cantidad=before-Number(op.o.cantidad);p.updatedAt=now;
          addMov('SALIDA',p.id,op.o.cantidad,'Material quitado de la entrada '+r.folio+(op.o.factura?' · '+docText(op.o):''),r.folio,'',Object.assign({stockBefore:before,fecha_factura:rec.fecha,partida:op.o.partida,contrato:op.o.contrato,clave:op.o.clave,desc:op.o.descripcion,kardexSource:'CORRECCION_REMISION'},lotSel(op.o,op.o.cantidad)));return}
        var d=op.d;
        DESC_FIELDS.forEach(function(f){if(d[f]!=null&&String(d[f]).trim()!==''&&String(d[f])!==String(op.o[f]==null?'':op.o[f]))p[f]=d[f]});
        if(Number(d.costo)!==Number(op.o.costo))p.precio=Number(d.costo)||0;
        if(d.factura!==op.o.factura)p.factura=d.factura;
        if(d.servicio&&!(window.svcSame&&window.svcSame(d.servicio,op.o.servicio))&&typeof window.svcAsignar==='function')window.svcAsignar(p,d.servicio);
        if(CAD()){
          if(d.noCad)p.noCaduca=true;else if(d.lote)delete p.noCaduca;
          /* Lote o caducidad corregidos: se corrige el movimiento de entrada original (la existencia no cambia) */
          if(lotOf(d)!==lotOf(op.o)){var em=entradaMov(op.o,r.folio,p.id);if(em){if(lotOf(d)){em.lote=String(d.lote).toUpperCase();em.cad=window.cadNorm(d.cad)}else{delete em.lote;delete em.cad}em.updatedAt=Math.max(now,(Number(em.updatedAt)||0)+1);d.movId=em.id;if(window.cadInvalidate)window.cadInvalidate()}}}
        if(op.delta){p.cantidad=before+op.delta;
          addMov(op.delta>0?'ENTRADA':'SALIDA',p.id,Math.abs(op.delta),note,r.folio,'',Object.assign({stockBefore:before,unitCost:Number(d.costo)||0,fecha_factura:rec.fecha,partida:d.partida,contrato:d.contrato,clave:d.clave,desc:d.descripcion,kardexSource:'CORRECCION_REMISION'},
            op.delta>0?(lotOf(d)?{lote:d.lote,cad:window.cadNorm(d.cad)}:{}):lotSel(d,-op.delta)))}
        p.updatedAt=now});
      _altasRem={};try{draft.forEach(function(x){if(!x._lid)ingresarRenglon(x,rec,now)})}finally{_altasRem=null}
      r.history=Array.isArray(r.history)?r.history:[];
      r.history.push({at:now,by:who(),action:'MODIFICACION',before:{proveedor:r.proveedor,remision:r.remision,fecha:r.fecha,factura:r.factura,items:JSON.parse(JSON.stringify(r.items||[]))}});
      r.proveedor=rec.proveedor;r.rfc=$('#ee-rfc').value.trim();r.remision=rec.remision;r.fecha=rec.fecha;r.factura=rec.factura;r.docTipo=$('#ee-doctipo').value==='Remisión'?'Remisión':'Factura';r.almacen=$('#ee-almacen').value.trim();r.recibio=$('#ee-recibio').value.trim();r.referencia=$('#ee-ref').value.trim();r.notas=$('#ee-notas').value.trim();
      r.items=draft.map(function(x){var c=Object.assign({},x);delete c._lid;return c});r.updatedAt=now;r.updatedBy=who();r.status='MODIFICADA';r.v=2;
      put('entradas',r.id,r);await broadcastFullSync();refreshInv();m.classList.remove('open');T('Entrada modificada; inventario y Kardex actualizados');rEntradas();
    }catch(err){console.error(err);T(err.message||'No se pudo modificar la entrada','error')}
  };
}
function cancelEntrada(r){
  if(!isAdm()){T('Solo el administrador puede cancelar entradas por remisión','error');return}
  if(!r||r.status==='CANCELADA')return;
  if(!confirm('¿Cancelar '+r.folio+'? Se descontarán del inventario las cantidades de esta remisión mediante movimientos de salida. La operación quedará auditada en el Kardex.'))return;
  var pairs=[],need={};
  for(var i=0;i<(r.items||[]).length;i++){var x=r.items[i],p=findPid(x.pid);if(!p){T('No se encontró el material '+x.clave+'; no se canceló nada','error');return}need[pidOf(p)]=(need[pidOf(p)]||0)+Number(x.cantidad);pairs.push({p:p,x:x})}
  for(var k in need){var pp=findPid(k);if((Number(pp.cantidad)||0)+1e-9<need[k]){T('Existencia insuficiente de '+pp.clave+'. No se puede cancelar sin dejar inventario negativo.','error');return}}
  try{pairs.forEach(function(c){var before=Number(c.p.cantidad)||0;c.p.cantidad=before-Number(c.x.cantidad);c.p.updatedAt=Date.now();addMov('SALIDA',c.p.id,c.x.cantidad,'Cancelación de la entrada '+r.folio+(c.x.factura?' · '+docText(c.x):''),r.folio,'',Object.assign({stockBefore:before,fecha_factura:r.fecha,partida:c.x.partida,contrato:c.x.contrato,clave:c.x.clave,desc:c.x.descripcion,kardexSource:'CANCELACION_REMISION'},lotSel(c.x,c.x.cantidad)))});
    r.history=Array.isArray(r.history)?r.history:[];r.history.push({at:Date.now(),by:who(),action:'CANCELACION',beforeStatus:r.status});r.status='CANCELADA';r.cancelledAt=Date.now();r.cancelledBy=who();put('entradas',r.id,r);
    broadcastFullSync().then(function(){refreshInv();T('Entrada cancelada y existencias actualizadas');rEntradas()})}catch(err){console.error(err);T('No se pudo cancelar: '+err.message,'error')}
}
function entOC(r){var m=/OC-?\s*0*(\d+)/i.exec(String(r&&r.referencia||''));if(!m)return null;var n=+m[1];var k=Object.keys(ext.oc||{}).find(function(id){return Number(ext.oc[id]&&ext.oc[id].num)===n});return k?ext.oc[k]:null}
function entHist(r){var h=[];var f=function(t){try{return new Date(t).toLocaleString('es-MX',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
  if(r.createdAt)h.push(['fa-circle-plus','Registrada',r.createdBy||r.recibio,f(r.createdAt)]);
  (Array.isArray(r.history)?r.history:[]).forEach(function(x){if(x&&x.action&&x.action!=='CANCELACION')h.push(['fa-pen','Modificada',x.by,f(x.at)])});
  if(r.updatedAt&&r.status!=='CANCELADA')h.push(['fa-pen','Última modificación',r.updatedBy,f(r.updatedAt)]);
  if(r.status==='CANCELADA')h.push(['fa-ban','Cancelada',r.cancelledBy,f(r.cancelledAt)]);
  return h}
function viewEntrada(r){
  if(!r)return;
  if(!hasPerm('inventory.receipts.view')&&!hasPerm('inventory.receive')&&!hasPerm('inventory.receipts.edit')&&!hasPerm('inventory.receipts.delete')&&!isAdm()){T('No tienes permiso para consultar entradas','error');return}
  var x=entTot(r),oc=entOC(r),can=r.status==='CANCELADA';
  var dato=function(l,v){return '<div class="entx-dato"><span>'+l+'</span><b>'+(v||'—')+'</b></div>'};
  var b=function(id,ic,t,cls){return '<button class="btn '+(cls||'btn-outline')+'" id="'+id+'"><i class="fas '+ic+'"></i> '+t+'</button>'};
  var m=mo('Entrada '+E(r.folio),
   '<div class="entx-vh">'+entEstChip(r)+'<span>'+entFecha(r.fecha)+'</span>'+(entDocChips(r,6)||'')+'</div>'+
   '<div class="entx-datos">'+dato('Proveedor',E(r.proveedor)+(r.rfc?'<small>RFC '+E(r.rfc)+'</small>':''))+dato('Recibió',E(r.recibio))+dato('Almacén / ubicación',E(r.almacen))+
    dato('Orden relacionada',oc?'<a href="#" id="ev-oc">OC-'+('000'+oc.num).slice(-4)+(oc.nombre?' · '+E(oc.nombre):'')+'</a>':E(r.referencia))+'</div>'+
   '<div class="entx-sum"><div><span>Materiales</span><b>'+x.n+'</b>'+(x.nv?'<small>'+x.nv+' nuevo'+(x.nv>1?'s':'')+' dado'+(x.nv>1?'s':'')+' de alta</small>':'')+'</div><div><span>Piezas</span><b>'+x.q.toLocaleString('es-MX')+'</b></div><div class="entx-sum-t"><span>Total</span><b>'+money(x.t)+'</b><small>sin IVA</small></div></div>'+
   (can?'<div class="entx-alert"><i class="fas fa-ban"></i> Entrada cancelada: sus cantidades ya se descontaron del inventario con movimientos de salida en el Kardex.</div>':'')+
   '<div id="ev-items"></div>'+
   (r.notas?'<div class="entx-notas"><span>Observaciones</span>'+E(r.notas)+'</div>':'')+
   '<details class="entx-hist"'+(can||r.status==='MODIFICADA'?' open':'')+'><summary>Historial</summary>'+entHist(r).map(function(h){return '<div><i class="fas '+h[0]+'"></i><b>'+h[1]+'</b> · '+E(h[2]||'—')+' <small>'+h[3]+'</small></div>'}).join('')+'</details>'+
   '<div class="entx-vb">'+b('ev-print','fa-print','Imprimir comprobante')+
    (!can&&typeof window.openEtiquetasLote==='function'&&hasPerm('labels.print')?b('ev-etq','fa-tags','Imprimir etiquetas'):'')+
    ((hasPerm('kardex.view')||hasPerm('kardex.adjust'))?b('ev-kx','fa-book','Ver en Kardex'):'')+
    '<span style="flex:1"></span>'+
    (isAdm()&&!can?b('ev-edit','fa-pen','Modificar')+b('ev-del','fa-ban','Cancelar entrada','btn-danger'):'')+'</div>',1250);
  itemsTable($('#ev-items'),(r.items||[]).slice(),false);
  var on=function(id,fn){var el=$('#'+id);if(el)el.onclick=fn};
  on('ev-print',function(){printEntrada(r)});
  on('ev-etq',function(){m.classList.remove('open');window.openEtiquetasLote((r.items||[]).map(function(x){return {pid:x.pid,copies:1,qty:x.cantidad}}))});
  on('ev-kx',function(){entAccion('kx',r)});
  on('ev-oc',function(e){e.preventDefault();m.classList.remove('open');if(typeof editOC==='function')editOC(oc)});
  on('ev-edit',function(){m.classList.remove('open');editEntrada(r)});
  on('ev-del',function(){m.classList.remove('open');cancelEntrada(r)});
}
function printEntrada(r){
  var w=window.open('','_blank');if(!w){T('Permite las ventanas emergentes para imprimir','error');return}
  var x=entTot(r),cd=CAD(),oc=entOC(r);
  var rows=(r.items||[]).map(function(i,k){var lt=cd?(i.noCad?'No caduca':(i.lote?E(i.lote)+(i.cad?' · '+E(String(i.cad).split('-').reverse().join('/')):''):'—')):'';
    return '<tr><td>'+(k+1)+'</td><td>'+E(i.clave)+'</td><td>'+E(i.descripcion)+'</td><td>'+E(i.unidad)+'</td>'+(cd?'<td>'+lt+'</td>':'')+'<td>'+E(docText(i))+'</td><td class="n">'+(Number(i.cantidad)||0).toLocaleString('es-MX')+'</td><td class="n">'+money(i.costo)+'</td><td class="n">'+money((Number(i.cantidad)||0)*(Number(i.costo)||0))+'</td></tr>'}).join('');
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>'+E(r.folio)+' · Entrada por remisión</title><style>body{font-family:Arial,sans-serif;padding:28px;font-size:12px;color:#111}h1{margin:0;font-size:18px;color:#064e3b}table{border-collapse:collapse;width:100%}.it th,.it td{border:1px solid #9ca3af;padding:5px 6px;text-align:left}.it th{background:#ecfdf5;font-size:11px}.n{text-align:right}.hd{display:flex;justify-content:space-between;border-bottom:3px solid #064e3b;padding-bottom:8px;margin-bottom:12px}.dt td{padding:3px 8px 3px 0;vertical-align:top}.tot{text-align:right;margin-top:10px;font-size:14px}.fir{display:flex;gap:60px;margin-top:60px}.fir div{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px}.can{color:#b42318;font-weight:bold;font-size:16px;border:2px solid #b42318;display:inline-block;padding:2px 10px;margin-top:6px}@media print{body{padding:10px}}</style></head><body>'+
   (typeof window.empresaEncabezado==='function'?window.empresaEncabezado():'')+
   '<div class="hd"><div><h1>ENTRADA DE MATERIALES POR REMISIÓN</h1>'+(r.status==='CANCELADA'?'<div class="can">CANCELADA</div>':'')+'</div><div style="text-align:right"><b style="font-size:16px">'+E(r.folio)+'</b><br>Fecha: '+E(r.fecha)+'</div></div>'+
   '<table class="dt"><tr><td><b>Proveedor:</b> '+E(r.proveedor)+'</td><td><b>RFC:</b> '+E(r.rfc||'—')+'</td></tr><tr><td><b>Documento(s):</b> '+E(docsOf(r.items,r.remision)||'—')+'</td><td><b>Almacén:</b> '+E(r.almacen||'—')+'</td></tr><tr><td><b>Recibió:</b> '+E(r.recibio||'—')+'</td><td><b>Orden relacionada:</b> '+(oc?'OC-'+('000'+oc.num).slice(-4):E(r.referencia||'—'))+'</td></tr></table>'+
   '<table class="it" style="margin-top:12px"><thead><tr><th>#</th><th>Clave</th><th>Descripción</th><th>Unidad</th>'+(cd?'<th>Lote · Caducidad</th>':'')+'<th>Documento</th><th class="n">Cantidad</th><th class="n">Precio</th><th class="n">Importe</th></tr></thead><tbody>'+rows+'</tbody></table>'+
   '<div class="tot">'+x.n+' material(es) · '+x.q.toLocaleString('es-MX')+' pieza(s) · <b>Total: '+money(x.t)+'</b>'+(typeof letras==='function'?'<br><small>'+letras(x.t)+'</small>':'')+'</div>'+
   (r.notas?'<p><b>Observaciones:</b> '+E(r.notas)+'</p>':'')+
   '<div class="fir"><div>Entregó (proveedor)</div><div>Recibió<br>'+E(r.recibio||'')+'</div></div>'+
   '<script>window.onload=function(){setTimeout(function(){window.print()},250)}<\/script></body></html>');
  w.document.close()}
function exportEntradas(lista){
  if(!hasPerm('reports.export')){T('No tienes permiso para exportar reportes','error');return}
  if(typeof ExcelJS==='undefined'){T('El módulo de Excel aún no carga; reintenta','error');return}
  var recs=Array.isArray(lista)?lista:entRecords();
  if(!recs.length){T('No hay entradas para exportar con estos filtros','warning');return}
  var wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Entradas por remisión');
  ws.columns=[['Entrada',22],['Fecha',13],['Proveedor',30],['RFC',18],['Almacén',20],['Clave',16],['Partida',14],['Contrato',18],['Descripción',42],['Unidad',12],['Precio',14],['Cantidad',12],['Importe',16],['Tipo documento',14],['No. factura / remisión',22],['Recibió',22],['Observaciones',32],['Estado',14],['Lote',16],['Caducidad',13],['Servicio',18],['Orden relacionada',18]].map(function(c){return{header:c[0],width:c[1]}});
  var porProv={};
  recs.forEach(function(r){var st=r.status||'REGISTRADA';(r.items||[]).forEach(function(x){var imp=(Number(x.cantidad)||0)*(Number(x.costo)||0);ws.addRow([r.folio,r.fecha,r.proveedor,r.rfc,r.almacen,x.clave,x.partida,x.contrato,x.descripcion,x.unidad,Number(x.costo)||0,Number(x.cantidad)||0,imp,docTipoOf(x),x.factura||r.factura,r.recibio,r.notas,st,x.noCad?'No caduca':(x.lote||''),x.noCad?'':(x.cad||''),x.servicio||'',r.referencia||'']);
    if(st!=='CANCELADA'){var k=r.proveedor||'—',p=porProv[k]=porProv[k]||{e:{},n:0,q:0,t:0};p.e[r.id]=1;p.n++;p.q+=Number(x.cantidad)||0;p.t+=imp}})});
  ['K','M'].forEach(function(c){ws.getColumn(c).numFmt='"$"#,##0.00'});
  ws.getRow(1).font={bold:true};ws.views=[{state:'frozen',ySplit:1}];ws.autoFilter={from:'A1',to:'V1'};
  var w2=wb.addWorksheet('Por proveedor');w2.columns=[['Proveedor',34],['Entradas',11],['Renglones',11],['Piezas',12],['Importe',16]].map(function(c){return{header:c[0],width:c[1]}});
  Object.keys(porProv).sort(function(a,b){return porProv[b].t-porProv[a].t}).forEach(function(k){var p=porProv[k];w2.addRow([k,Object.keys(p.e).length,p.n,p.q,p.t])});
  w2.getColumn('E').numFmt='"$"#,##0.00';w2.getRow(1).font={bold:true};
  wb.xlsx.writeBuffer().then(function(b){dl(new Blob([b],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'entradas-remision-'+today()+'.xlsx');T('Excel de entradas generado ('+recs.length+' entrada'+(recs.length>1?'s':'')+')')});
}
function defaultUsers(){return(typeof users!=='undefined'?users:[]).filter(function(u){return u.active!==false&&Object.keys(DEF).some(function(k){return u.passHash===DEF[k]})})}
function strength(p){var s=0;if(p.length>=8)s++;if(p.length>=12)s++;if(/[a-z]/.test(p)&&/[A-Z]/.test(p))s++;if(/\d/.test(p))s++;if(/[^A-Za-z0-9]/.test(p))s++;return s}
function pwModal(forced){
  var isMaster = !!(currentUser && currentUser.role === 'master');
  var minLength = isMaster ? 12 : 8;
  var helperText = isMaster
    ? 'Usa al menos 12 caracteres combinando letras y números.'
    : 'Usa al menos 8 caracteres combinando letras y números.';
  var field = function(label, id, autocomplete) {
    return '<div class="form-group"><label for="'+id+'">'+label+'</label>'+
      '<div style="position:relative">'+
      '<input type="password" id="'+id+'" autocomplete="'+autocomplete+'" maxlength="256" style="width:100%;padding-right:48px">'+
      '<button type="button" class="pw-eye-toggle" data-pw-toggle="'+id+'" aria-label="Mostrar contraseña" title="Mostrar contraseña" style="position:absolute;right:7px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:#64748b;padding:7px;cursor:pointer"><i class="fas fa-eye"></i></button>'+
      '</div></div>';
  };
  var m=mo(forced?'Debes cambiar tu contraseña':'Cambiar mi contraseña',
    '<p style="font-size:.85rem;margin-bottom:10px">'+(forced?'Tu cuenta requiere una contraseña personal. '+helperText:helperText)+'</p>'+
    '<div class="form-grid" style="grid-template-columns:1fr">'+
    field('Contraseña actual','pw-a','current-password')+
    '<div class="form-group"><label for="pw-n">Nueva contraseña</label><div style="position:relative"><input type="password" id="pw-n" autocomplete="new-password" maxlength="256" style="width:100%;padding-right:48px"><button type="button" class="pw-eye-toggle" data-pw-toggle="pw-n" aria-label="Mostrar contraseña" title="Mostrar contraseña" style="position:absolute;right:7px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:#64748b;padding:7px;cursor:pointer"><i class="fas fa-eye"></i></button></div>'+
    '<div id="pw-bar" style="height:6px;border-radius:9px;background:#e5e7eb;margin-top:6px;overflow:hidden"><i style="display:block;height:100%;width:0;border-radius:9px"></i></div><small id="pw-strength-label" style="display:block;color:#64748b;margin-top:4px">Seguridad de la contraseña</small></div>'+
    field('Repetir nueva contraseña','pw-r','new-password')+
    '</div><div style="text-align:right;margin-top:12px"><button type="button" class="btn btn-primary" id="pw-s">Cambiar contraseña</button></div>');

  Array.prototype.forEach.call(m.querySelectorAll('[data-pw-toggle]'),function(button){
    button.onclick=function(){
      var input=m.querySelector('#'+button.dataset.pwToggle);
      if(!input)return;
      var visible=input.type==='password';
      input.type=visible?'text':'password';
      button.innerHTML='<i class="fas '+(visible?'fa-eye-slash':'fa-eye')+'"></i>';
      button.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');
      button.title=visible?'Ocultar contraseña':'Mostrar contraseña';
    };
  });

  $('#pw-n').oninput=function(){
    var score=strength(this.value),bar=$('#pw-bar i'),label=$('#pw-strength-label');
    bar.style.width=(score*20)+'%';
    bar.style.background=score<3?'#ef4444':score<4?'#f59e0b':'#059669';
    label.textContent=!this.value?'Seguridad de la contraseña':score<3?'Seguridad baja':score<4?'Seguridad media':'Seguridad buena';
  };

  $('#pw-s').onclick=async function(){
    var button=$('#pw-s');
    var current=$('#pw-a').value;
    var next=$('#pw-n').value;
    var repeat=$('#pw-r').value;
    if(!current){T('Escribe tu contraseña actual','error');$('#pw-a').focus();return}
    if(next.length<minLength||!/\d/.test(next)||!/[A-Za-z]/.test(next)){
      T('La nueva contraseña debe tener '+minLength+'+ caracteres con letras y números','error');return
    }
    if(next!==repeat){T('Las contraseñas no coinciden','error');$('#pw-r').focus();return}
    if(next===current){T('La nueva debe ser distinta a la actual','error');return}

    button.disabled=true;
    button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Actualizando...';
    try{
      var auth=(typeof firebase!=='undefined'&&typeof firebaseApp!=='undefined'&&firebaseApp)
        ? firebase.auth(firebaseApp) : null;
      var firebaseUser=auth&&auth.currentUser;
      if(!firebaseUser)throw new Error('La sesión de Firebase no está activa. Cierra sesión y vuelve a entrar.');

      var idToken=await firebaseUser.getIdToken(true);
      var apiBase=(typeof COMPRA_PRO_AUTH_API!=='undefined'&&COMPRA_PRO_AUTH_API)
        ? COMPRA_PRO_AUTH_API : 'https://compra-pro-security.onrender.com';
      var response=await fetch(apiBase+'/auth/change-password',{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+idToken},
        body:JSON.stringify({currentPassword:current,newPassword:next}),
        cache:'no-store'
      });
      var result={};
      try{result=await response.json()}catch(_){}
      if(!response.ok||!result.ok)throw new Error(result.error||'El servidor no pudo cambiar la contraseña.');

      // Mantiene la copia local del usuario alineada con el hash que el
      // servidor acaba de guardar en Firebase, evitando que una sincronización
      // posterior restaure la contraseña anterior.
      if(!isMaster&&typeof users!=='undefined'&&Array.isArray(users)){
        var localUser=users.find(function(x){
          return String(x.username||'').toLowerCase()===String(currentUser.username||'').toLowerCase();
        });
        if(localUser){
          localUser.passHash=await hashSHA256(next);
          delete localUser.pass;
          localUser.updatedAt=Number(result.updatedAt)||Date.now();
          if(typeof saveLocalData==='function')await saveLocalData();
        }
      }
      m.classList.remove('open');
      T(isMaster?'Contraseña MASTER actualizada. Úsala la próxima vez que inicies sesión.':'Contraseña actualizada correctamente. Úsala la próxima vez que inicies sesión.','success');
    }catch(error){
      T(error&&error.message?error.message:'No se pudo actualizar la contraseña.','error');
      button.disabled=false;
      button.innerHTML='Cambiar contraseña';
    }
  };
}
window.wrChangePw=function(){pwModal(false)};
function rSec(){var s=$('#section-seguridad');var d=defaultUsers();
  s.innerHTML=card('<i class="fas fa-shield-halved" style="color:#059669"></i> Seguridad','Auditoría rápida y herramientas de cuentas. Solo visible para administradores.')+
  '<div class="net-box" style="margin-bottom:14px"><div class="net-box-title">Auditoría</div><div id="au-list" style="margin-top:8px;font-size:.9rem;line-height:1.9"></div><button class="btn btn-outline" id="au-run" style="margin-top:8px"><i class="fas fa-rotate"></i> Volver a revisar</button></div>'+
  '<div class="net-box" style="margin-bottom:14px"><div class="net-box-title">Cuentas</div><div class="table-wrap"><table><thead><tr><th>Usuario</th><th>Rol</th><th>Contraseña</th><th></th></tr></thead><tbody>'+(users||[]).map(function(u){var df=Object.keys(DEF).some(function(k){return u.passHash===DEF[k]});return '<tr><td><b>'+E(u.username)+'</b></td><td>'+E(u.role)+'</td><td style="color:'+(df?'#ef4444':'#059669')+';font-weight:800">'+(df?'Por defecto ⚠':'Personalizada')+'</td><td><button class="btn btn-outline" data-rs="'+E(u.id)+'">Restablecer</button></td></tr>'}).join('')+'</tbody></table></div><div class="net-box-sub" style="margin-top:8px">«Restablecer» genera una contraseña temporal que se muestra una sola vez; entrégala al usuario y pídele que la cambie desde el menú de su avatar.</div></div>'+
  '<div class="net-box"><div class="net-box-title">Reglas de Firebase</div><div class="net-box-sub">El archivo <b>database.rules.json</b> incluido en esta carpeta bloquea el acceso sin sesión. Pégalo en Firebase → Realtime Database → Reglas → Publicar. La auditoría de arriba comprueba si ya está activo.</div><button class="btn btn-outline" id="au-copy" style="margin-top:8px"><i class="fas fa-copy"></i> Copiar reglas</button></div>';
  Array.prototype.forEach.call(s.querySelectorAll('[data-rs]'),function(b){b.onclick=async function(){var u=users.filter(function(x){return String(x.id)===this.dataset.rs}.bind(this))[0];if(!u||!confirm('¿Generar contraseña temporal para '+u.username+'?'))return;
    var ch='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',pw='',a=new Uint32Array(10);crypto.getRandomValues(a);a.forEach(function(x){pw+=ch[x%ch.length]});pw+=(10+Math.floor(Math.random()*89));
    u.passHash=await hashSHA256(pw);u.updatedAt=Date.now();await broadcastFullSync();mo('Contraseña temporal','<p>Usuario: <b>'+E(u.username)+'</b></p><p style="font-size:1.4rem;font-family:monospace;margin:12px 0"><b>'+pw+'</b></p><p style="font-size:.85rem">Cópiala ahora: no se volverá a mostrar.</p>')}});
  $('#au-run').onclick=audit;$('#au-copy').onclick=function(){try{navigator.clipboard.writeText(RULES).then(function(){T('Reglas copiadas: pégalas en Firebase → Reglas')})}catch(e){}};audit()}
var RULES="{\n  \"rules\": {\n    \".read\": false,\n    \".write\": false,\n    \"compraPro\": {\n      \"rooms\": {\n        \"$room\": {\n          \".read\": \"auth != null\",\n          \".write\": \"auth != null\"\n        }\n      },\n      \"ext\": {\n        \"$room\": {\n          \".read\": \"auth != null\",\n          \".write\": \"auth != null\"\n        }\n      },\n      \"almacenes\": {\n        \"$room\": {\n          \"$alm\": {\n            \".read\": \"auth != null\",\n            \".write\": \"auth != null\"\n          }\n        }\n      },\n      \"shared\": {\n        \"$room\": {\n          \".read\": \"auth != null\",\n          \".write\": \"auth != null\"\n        }\n      }\n    }\n  }\n}";
function audit(){var L=$('#au-list');if(!L)return;var out=[],good=0,total=4,local=location.protocol==='file:';
  function show(){L.innerHTML=out.join('')+'<div style="margin-top:8px;font-weight:800">Nivel de seguridad: '+good+' de '+total+'</div>'}
  function add(st,t,note,btn){if(st===true)good++;out.push('<div>'+(st===true?'✅':st==='info'?'ℹ️':'⚠️')+' '+t+(note?' <small style="color:'+(st===false?'#ef4444':'var(--text-light)')+'">'+note+'</small>':'')+(btn||'')+'</div>');show();
    Array.prototype.forEach.call(L.querySelectorAll('[data-au]'),function(b){b.onclick=auAct})}
  add(local?'info':location.protocol==='https:','Sitio servido por HTTPS',local?'Estás en un archivo local; al publicarlo en tu sitio con https:// esto se resuelve solo.':'Abre el sitio con https://');
  var d=defaultUsers();add(!d.length,'Sin contraseñas por defecto activas',d.map(function(u){return u.username}).join(', ')+' usa(n) una contraseña pública (admin123 / user123)',d.length?' <button class="btn btn-outline" data-au="pw" style="padding:2px 8px">Restablecer</button>':'');
  var idleMin=(localStorage.getItem('wr-idle')||'30'),idle=idleMin!=='0';add(idle,'Cierre de sesión por inactividad',idle?'Activo: '+idleMin+' min sin actividad (se cambia en Preferencias)':'Recomendado: cierra la sesión si dejan la PC sola',idle?'':' <button class="btn btn-outline" data-au="idle" style="padding:2px 8px">Activar 30 min</button>');
  try{fetch(FIREBASE_CONFIG.databaseURL+'/compraPro/rooms.json?shallow=true',{cache:'no-store'}).then(function(r){
    if(r.status===401||r.status===403)add(true,'Base de datos cerrada al público','(sin iniciar sesión no se puede leer · HTTP '+r.status+')');
    else if(r.status===200)add(false,'Base de datos ABIERTA al público','Cualquiera con la dirección puede leer tus datos (HTTP 200). Publica las reglas.',' <button class="btn btn-outline" data-au="rules" style="padding:2px 8px">Copiar reglas</button> <button class="btn btn-outline" data-au="fb" style="padding:2px 8px">Abrir Firebase</button>');
    else{total--;add('info','No se pudo concluir la revisión de la base','(respuesta HTTP '+r.status+')')}}).catch(function(){total--;add('info','No se pudo comprobar la base de datos desde este navegador','(sin conexión o bloqueado)')})}catch(e){total--}}
function auAct(){var a=this.getAttribute('data-au');
  if(a==='idle'){try{localStorage.setItem('wr-idle','30')}catch(e){}if(window.wrApplyPrefs)window.wrApplyPrefs();T('Cierre por inactividad activado (30 min)');audit()}
  else if(a==='rules'){try{navigator.clipboard.writeText(RULES).then(function(){T('Reglas copiadas. Pégalas en Firebase → Reglas → Publicar')})}catch(e){mo('Reglas de Firebase','<textarea style="width:100%;height:240px;font-family:monospace">'+E(RULES)+'</textarea>')}}
  else if(a==='fb')window.open('https://console.firebase.google.com/project/compra-pro-888c9/database/compra-pro-888c9-default-rtdb/rules','_blank','noopener');
  else if(a==='pw'){var t=$('#section-seguridad table');if(t)t.scrollIntoView({behavior:'smooth',block:'center'})}}
/* ---------- Cambio de almacén: soltar y volver a conectar los datos extra ---------- */
window.wrExtDetach=function(){try{NAMES.forEach(function(n){try{ref(n).off()}catch(e){}})}catch(e){}on=false;NAMES.forEach(function(n){ext[n]={}})};
window.wrExtAttach=function(){load();listen();refresh()};
/* lectura para el tablero y el buscador general */
window.wrExtData=function(){return ext};
window.wrViewEntrada=function(id){var r=ext.entradas&&ext.entradas[id];if(r)viewEntrada(r)};
/* ---------- Arranque ---------- */
function init(){mkNav();mkSection('stock-minimo','');mkSection('ordenes','');mkSection('entradas','');mkSection('seguridad','')}
init();load();
var oRole=window.applyUserRole;window.applyUserRole=function(){var r=oRole.apply(this,arguments);load();listen();
  setTimeout(function(){if(hasPerm('users.manage')&&defaultUsers().some(function(u){return String(u.id)===String(currentUser.id)||u.username===currentUser.username}))pwModal(true)},1500);return r};
setInterval(function(){if(!on&&typeof currentUser!=='undefined'&&currentUser&&Date.now()-extFailAt>20000)listen()},4000);
})();
