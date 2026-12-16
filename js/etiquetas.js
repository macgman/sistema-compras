/* ===== MÓDULO: Imprimir etiquetas de almacén (usa el Inventario Compras) =====
   Archivo independiente: no modifica app.js. Toma los materiales de la variable global `products`. */
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s)};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var norm=function(s){return String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim()};
var digits=function(s){return String(s==null?'':s).replace(/\D/g,'')};
var toast=function(m,t){try{if(typeof showToast==='function')return showToast(m,t)}catch(e){} };

var SIZES=[
  {id:'7x5',   name:'etiqueta 7x5 (70.4 × 50.6 mm)', w:70.4, h:50.6},
  {id:'5x2',   name:'etiqueta (51.4 × 25.6 mm)', w:51.4, h:25.6},
  {id:'2x4',   name:'2 x 4 (50.8 × 101.6 mm)', w:50.8, h:101.6},
  {id:'4x4',   name:'4 x 4 (101.6 × 101.6 mm)', w:101.6, h:101.6},
  {id:'4x6',   name:'4 x 6 (101.6 × 152.4 mm)', w:101.6, h:152.4},
  {id:'custom',name:'Personalizado…', w:0, h:0}
];
var FONTS=[['orig','Original'],["Arial,Helvetica,sans-serif",'Arial'],["'Arial Black',Arial,sans-serif",'Arial Black'],["Calibri,Carlito,Arial,sans-serif",'Calibri'],["Verdana,Geneva,sans-serif",'Verdana'],["Tahoma,Geneva,sans-serif",'Tahoma'],["'Trebuchet MS',Arial,sans-serif",'Trebuchet MS'],["'Segoe UI',Arial,sans-serif",'Segoe UI'],["Impact,'Arial Narrow',sans-serif",'Impact'],["'Times New Roman',Times,serif",'Times New Roman'],["Georgia,serif",'Georgia'],["'Courier New',monospace",'Courier New']];

/* ---------- configuración: copia en este navegador + sincronizada en Firebase ---------- */
var KEY='etq_cfg_compras';
var DEF={alm:'ALMACEN ISSSTE',logo:null,size:'7x5',cw:70.4,ch:50.6,rot:false,env:'ENVASE',tipo:'master',font:'orig',bold:true,frame:true,barcode:false,useStock:false,autoDesc:true,fs:{d:100,a:100,t:100,u:100,e:100}};
var cfg=JSON.parse(JSON.stringify(DEF));
try{Object.assign(cfg,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
var DKEY='etq_desc_compras',dOver={};try{dOver=JSON.parse(localStorage.getItem(DKEY)||'{}')||{}}catch(e){}
function saveOver(key){try{localStorage.setItem(DKEY,JSON.stringify(dOver))}catch(e){}if(key!=null)pushDesc(key)}
function okey(it){return String(it.c||'')+'|'+norm(it.d)}
function labelDesc(it){var v=dOver[okey(it)];return (v!=null&&String(v).trim())?String(v):it.d}
function saveLocalCfg(){try{localStorage.setItem(KEY,JSON.stringify(cfg))}catch(e){toast('No se pudo guardar la configuración de etiquetas','error')}}
/* recuerda qué opciones cambió el usuario en esta PC hasta que Firebase las confirme
   (si se cambian sin conexión, no se pierden al reconectar) */
var DIRTY_KEY='etq_cfg_dirty',lastLocal={},dirty={};
try{dirty=JSON.parse(localStorage.getItem(DIRTY_KEY)||'{}')||{}}catch(e){dirty={}}
function saveDirty(){try{localStorage.setItem(DIRTY_KEY,JSON.stringify(dirty))}catch(e){}}
function snapLocal(){SYNC_KEYS.forEach(function(k){lastLocal[k]=J(cfg[k])})}
function saveCfg(){var ch=false;SYNC_KEYS.forEach(function(k){if(J(cfg[k])!==lastLocal[k]){dirty[k]=1;ch=true}});
  if(ch)saveDirty();snapLocal();saveLocalCfg();queuePush()}

/* ---------- SINCRONIZACIÓN EN LÍNEA (todas las computadoras de la sala) ----------
   Antes la configuración (texto superior, logo, tamaños, letra…) solo se guardaba en el
   navegador de cada PC; por eso otra computadora seguía mostrando "ALMACEN ISSSTE".
   Ruta: almacén principal → compraPro/ext/<sala>/etiquetas
         almacén nuevo     → compraPro/almacenes/<sala>/<ALM>/ext/etiquetas
   (las mismas rutas que ya permiten las reglas de Firebase para los módulos extra). */
var SYNC_KEYS=['alm','logo','size','cw','ch','rot','env','tipo','font','bold','frame','barcode','useStock','autoDesc','fs'];
var sync={path:'',cfgRef:null,descRef:null,known:{},pending:false,timer:null,first:true,firstDesc:true,errAt:0,ok:false};
var J=function(v){return JSON.stringify(v===undefined?null:v)};
function fbOk(){try{return typeof firebaseReady!=='undefined'&&firebaseReady&&typeof firebaseDB!=='undefined'&&!!firebaseDB}catch(e){return false}}
function signedIn(){try{return !!(firebase.auth&&firebase.auth().currentUser)}catch(e){return false}}
function syncPath(){
  var room='';try{room=String(typeof getMainRoomPath==='function'?getMainRoomPath():getFirebaseRoomPath()).split('/').pop()}catch(e){}
  if(!room)return '';
  var a='ALM1';try{if(typeof almacenActivo==='function')a=almacenActivo()||'ALM1'}catch(e){}
  return a==='ALM1'?'compraPro/ext/'+room+'/etiquetas':'compraPro/almacenes/'+room+'/'+a+'/ext/etiquetas'}
function hashKey(k){var h1=0x811c9dc5,h2=5381;for(var i=0;i<k.length;i++){var c=k.charCodeAt(i);h1=Math.imul(h1^c,16777619)>>>0;h2=(Math.imul(h2,33)+c)>>>0}return 'd'+h1.toString(36)+h2.toString(36)}
function syncStatus(txt){var el=document.getElementById('etqSyncInfo');if(el)el.textContent=txt}
function denied(err){
  sync.ok=false;
  if(Date.now()-sync.errAt>60000&&document.querySelector('#etq.open')){sync.errAt=Date.now();
    toast('No se pudo sincronizar la configuración de etiquetas ('+((err&&err.code)||'sin permiso')+'). Revisa las reglas de Firebase.','error')}
  syncStatus('Sin conexión con la nube: los cambios quedan en esta computadora y se enviarán al reconectar.')}
function detachSync(){try{if(sync.cfgRef)sync.cfgRef.off()}catch(e){}try{if(sync.descRef)sync.descRef.off()}catch(e){}
  sync.cfgRef=sync.descRef=null;sync.path='';sync.known={};sync.first=sync.firstDesc=true;sync.ok=false}
function ensureSync(){
  if(!fbOk()||!signedIn())return;
  var p=syncPath();
  if(!p){if(sync.path)detachSync();return}
  if(p===sync.path&&sync.cfgRef)return;
  detachSync();sync.path=p;
  var cRef=firebaseDB.ref(p+'/cfg'),dRef=firebaseDB.ref(p+'/desc');sync.cfgRef=cRef;sync.descRef=dRef;
  cRef.on('value',function(snap){if(sync.cfgRef!==cRef)return;sync.ok=true;applyRemoteCfg(snap.val());
    syncStatus('Configuración compartida en línea con todas las computadoras de este almacén.')},
    function(err){if(sync.cfgRef===cRef){sync.cfgRef=null;sync.path=''}denied(err)});
  dRef.on('value',function(snap){if(sync.descRef!==dRef)return;applyRemoteDesc(snap.val())},
    function(err){if(sync.descRef===dRef){sync.descRef=null;sync.path=''}})}
/* Envía solo los valores que cambiaron respecto a lo último visto en Firebase. */
function queuePush(){clearTimeout(sync.timer);sync.pending=true;sync.timer=setTimeout(function(){sync.pending=false;pushCfg()},350)}
function pushCfg(){
  ensureSync();
  if(!sync.cfgRef||sync.first||!sync.ok)return; /* se enviará al recibir la primera lectura */
  var up={},n=0;
  SYNC_KEYS.forEach(function(k){var v=J(cfg[k]);if(v!==sync.known[k]){up[k]=JSON.parse(v);sync.known[k]=v;n++}});
  if(!n)return;
  up._updatedAt=Date.now();
  try{var who=(typeof currentUser!=='undefined'&&currentUser)?(currentUser.username||currentUser.name||''):'';up._by=String(who)}catch(e){}
  sync.cfgRef.update(up).then(function(){SYNC_KEYS.forEach(function(k){if((k in up)&&J(cfg[k])===J(up[k]))delete dirty[k]});saveDirty()})
    .catch(function(e){SYNC_KEYS.forEach(function(k){if(k in up)delete sync.known[k]});denied(e)})}
function applyRemoteCfg(v){
  var wasFirst=sync.first;sync.first=false;
  if(!v){ /* la nube aún no tiene configuración: se sube la de esta PC solo si se personalizó */
    SYNC_KEYS.forEach(function(k){sync.known[k]=J(DEF[k])});
    pushCfg();return}
  var changed=false;
  SYNC_KEYS.forEach(function(k){
    if(!(k in v)){if(wasFirst)sync.known[k]=J(DEF[k]);return}
    var rv=J(v[k]);
    /* un cambio de esta PC que está por enviarse (≤0.35 s) no se pisa; se envía enseguida */
    if(sync.pending&&dirty[k]&&rv!==J(cfg[k]))return;
    /* cambio hecho en esta PC que todavía no llega a la nube: se conserva y se sube */
    if(wasFirst&&dirty[k]&&rv!==J(cfg[k])){sync.known[k]=rv;return}
    sync.known[k]=rv;
    if(rv!==J(cfg[k])){cfg[k]=JSON.parse(rv);changed=true}});
  normalizeCfg();
  snapLocal();
  if(changed){saveLocalCfg();refreshControls()}
  if(wasFirst)pushCfg()} /* sube lo que se cambió sin conexión */
function normalizeCfg(){
  if(!SIZES.some(function(s){return s.id===cfg.size}))cfg.size='7x5';
  cfg.fs=Object.assign({d:100,a:100,t:100,u:100,e:100},cfg.fs||{});
  if(typeof cfg.alm!=='string')cfg.alm=DEF.alm;if(typeof cfg.env!=='string')cfg.env=DEF.env;
  if(cfg.tipo!=='ind'&&cfg.tipo!=='master')cfg.tipo='master'}
function pushDesc(key){
  ensureSync();if(!sync.descRef||!sync.ok)return;
  var h=hashKey(key),v=dOver[key];
  sync.descRef.child(h).set(v!=null&&String(v).trim()?{k:key,v:String(v),t:Date.now()}:null).catch(denied)}
function applyRemoteDesc(v){
  var wasFirst=sync.firstDesc;sync.firstDesc=false;v=v||{};
  var remote={};Object.keys(v).forEach(function(h){var x=v[h];if(x&&x.k!=null&&x.v!=null)remote[x.k]=String(x.v)});
  if(wasFirst){ /* textos guardados antes en esta PC que aún no estaban en la nube */
    Object.keys(dOver).forEach(function(k){if(!(k in remote)&&String(dOver[k]).trim()){remote[k]=dOver[k];pushDesc(k)}})}
  if(J(remote)===J(dOver))return;
  dOver=remote;try{localStorage.setItem(DKEY,JSON.stringify(dOver))}catch(e){}
  if(built&&selected&&document.activeElement!==$('#etqDescTxt')){selected._tmp=null;$('#etqDescTxt').value=labelDesc(selected);descCount();renderPreview()}}
/* refleja en los controles la configuración que llegó de otra computadora */
function refreshControls(){
  if(!built)return;
  var ae=document.activeElement,setv=function(id,v){var el=$(id);if(el&&el!==ae)el.value=v};
  setv('#etqSize',cfg.size);setv('#etqW',cfg.cw);setv('#etqH',cfg.ch);$('#etqRot').checked=!!cfg.rot;
  setv('#etqEnv',cfg.env);setv('#etqFont',cfg.font);setv('#etqAlm',cfg.alm);
  $('#etqBold').checked=!!cfg.bold;$('#etqFrame').checked=cfg.frame!==false;$('#etqBarcode').checked=!!cfg.barcode;$('#etqAuto').checked=cfg.autoDesc!==false;$('#etqUseStock').checked=!!cfg.useStock;
  toggleCustom();setTipo(cfg.tipo,true,true);syncFs();syncCopies();renderPreview()}
normalizeCfg();snapLocal();
setInterval(ensureSync,4000);
setTimeout(ensureSync,1500);

/* ---------- materiales desde el inventario de compras ---------- */
function getProducts(){try{return (typeof products!=='undefined'&&Array.isArray(products))?products:[]}catch(e){return[]}}
function catalog(){return getProducts().filter(function(p){return p&&(p.clave||p.descripcion)}).map(function(p){
  return {id:p.id,c:String(p.clave||''),d:String(p.descripcion||''),um:String(p.unidad||'PIEZA').toUpperCase(),stock:Number(p.cantidad)||0,_k:digits(p.clave),_kn:norm(p.clave),_d:norm(p.descripcion)}})}

/* ---------- estilos (todo con prefijo #etq para no chocar con el sistema) ---------- */
var CSS='\
#etq{position:fixed;inset:0;z-index:9990;background:#eef1f4;color:#1d2530;display:none;flex-direction:column;font:14px/1.4 "Segoe UI",system-ui,Arial,sans-serif}\
#etq.open{display:flex}\
#etq *{box-sizing:border-box}\
#etq .e-top{display:flex;align-items:center;gap:12px;padding:10px 18px;background:var(--primary-dark,#047857);color:#fff}\
#etq .e-top b{flex:1;font-size:16px}\
#etq .e-btn{height:36px;border:1px solid #d9dee5;background:#fff;color:#1d2530;border-radius:8px;padding:0 14px;font-weight:600;cursor:pointer;font:inherit;font-weight:600}\
#etq .e-btn:hover{background:#f7f8fa}\
#etq .e-btn.pri{background:var(--primary-dark,#047857);border-color:var(--primary-dark,#047857);color:#fff}\
#etq .e-btn.pri:hover{background:var(--primary,#059669)}\
#etq .e-btn:disabled{opacity:.5;cursor:not-allowed}\
#etq .e-top .e-btn{background:transparent;color:#fff;border-color:rgba(255,255,255,.4);height:32px}\
#etq .e-main{flex:1;display:grid;grid-template-columns:minmax(300px,420px) 1fr;grid-template-rows:minmax(0,1fr);gap:16px;padding:16px;min-height:0}\
#etq .e-panel{background:#fff;border:1px solid #d9dee5;border-radius:10px;display:flex;flex-direction:column;min-height:0}\
#etq .e-panel h2{font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:#667085;margin:0;padding:14px 16px 0}\
#etq .e-search{padding:12px 16px;border-bottom:1px solid #d9dee5}\
#etq .e-seg{display:flex;border:1px solid #d9dee5;border-radius:8px;overflow:hidden;margin-bottom:10px}\
#etq .e-seg button{flex:1;border:0;background:#fff;height:32px;font-size:13px;font-weight:600;color:#667085;cursor:pointer}\
#etq .e-seg button+button{border-left:1px solid #d9dee5}\
#etq .e-seg button.on{background:var(--brand-soft,#ecfdf5);color:var(--primary-dark,#047857)}\
#etq .e-search input[type=text]{width:100%;height:40px;border:1px solid #d9dee5;border-radius:8px;padding:0 12px;font-size:15px;color:#1d2530;background:#fff}\
#etq .e-count{font-size:12px;color:#667085;margin-top:8px;display:flex;justify-content:space-between;gap:8px}\
#etq .e-results{flex:1;overflow:auto;min-height:0}\
#etq .e-res{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #eef0f3;background:#fff;padding:9px 16px;cursor:pointer;color:#1d2530}\
#etq .e-res:hover{background:#fafbfc}\
#etq .e-res.sel{background:var(--brand-soft,#ecfdf5);box-shadow:inset 3px 0 0 var(--primary-dark,#047857)}\
#etq .e-res .k{font-family:Consolas,monospace;font-size:13px;color:var(--primary-dark,#047857);font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:8px}\
#etq .e-res .d{font-size:13px}\
#etq .e-res .um{font-family:system-ui,Arial,sans-serif;font-size:11px;font-weight:600;color:var(--primary-dark,#047857);background:var(--brand-soft,#ecfdf5);border-radius:99px;padding:1px 8px}\
#etq .e-res .st{font-family:system-ui,Arial,sans-serif;font-size:11px;font-weight:600;color:#1f7a4d;margin-left:6px}\
#etq .e-res .st.z{color:#b42318}\
#etq mark{background:#ffe58a;color:inherit;padding:0}\
#etq .e-work{display:grid;grid-template-rows:minmax(0,1fr) auto;gap:16px;min-height:0}\
#etq .e-preview{overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;background:repeating-conic-gradient(#f3f4f6 0 25%,#fff 0 50%) 0 0/20px 20px}\
#etq .e-preview .cap{font-size:12px;color:#667085;margin-top:12px}\
#etq .e-controls{padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:4px 14px;align-items:end;max-height:46vh;overflow:auto}\
#etq .e-field{display:flex;flex-direction:column;gap:5px;margin-bottom:10px}\
#etq .e-field label{font-size:12px;font-weight:600;color:#667085;text-transform:uppercase;letter-spacing:.04em}\
#etq .e-field label b{color:var(--primary-dark,#047857);margin-left:4px}\
#etq .e-field input,#etq .e-field select{height:38px;border:1px solid #d9dee5;border-radius:8px;padding:0 10px;background:#fff;color:#1d2530;font:inherit}\
#etq .e-field input[type=range]{height:24px;padding:0;border:0;background:transparent;accent-color:var(--primary-dark,#047857)}\
#etq .e-field input[type=file]{height:auto;padding:6px;border:1px dashed #d9dee5}\
#etq .e-chk{display:flex;align-items:center;gap:8px;height:38px;margin-bottom:10px;font-size:13px}\
#etq .e-fsr{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12px;color:#667085;margin:2px 0 -2px}\
#etq .e-fsr button{border:0;background:none;color:var(--primary-dark,#047857);cursor:pointer;font-weight:600;font-size:12px}\
#etq .e-actions{grid-column:1/-1;display:flex;gap:10px;justify-content:flex-end;align-items:center;flex-wrap:wrap}\
#etq .e-note{font-size:12px;color:#667085;flex:1}\
#etq .e-empty{color:#667085;text-align:center;padding:40px 16px}\
#etq .e-hide{display:none!important}\
#etq .e-desc-ed{grid-column:1/-1}\
#etq .e-desc-ed textarea{width:100%;min-height:62px;border:1px solid #d9dee5;border-radius:8px;padding:8px 10px;font:inherit;font-size:14px;text-transform:uppercase;resize:vertical;color:#1d2530;background:#fffdf5}\
#etq .e-desc-ed .e-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:12px;color:#667085;margin-top:4px}\
#etq .e-desc-ed .e-row button{border:0;background:none;color:var(--primary-dark,#047857);cursor:pointer;font-weight:600;font-size:12px;padding:0}\
#etq .e-seg.tipo{margin:0;height:38px}#etq .e-seg.tipo button{height:100%}\
@media (max-width:820px){#etq{overflow:auto}#etq .e-main{grid-template-columns:1fr;grid-template-rows:auto}#etq .e-results{max-height:320px}#etq .e-preview{min-height:300px}}\
/* ===== ETIQUETA (idéntica al archivo original) ===== */\
.etq-l .lbl{position:relative;background:#fff;color:#000;container-type:size;overflow:hidden}\
#etq .e-preview .lbl{box-shadow:0 4px 18px rgba(0,0,0,.18)}\
.etq-l .lbl-rot{position:absolute;left:0;top:0;transform-origin:0 0}\
.etq-l .lbl-in{--u:min(1cqw, calc(1cqh * 1.391));position:absolute;inset:1.2cqh 1cqw;border:max(1px,calc(var(--u)*.3)) solid #000;display:flex;flex-direction:column;padding:calc(var(--u)*1) calc(var(--u)*1.4) calc(var(--u)*1.2);font-family:Arial,Helvetica,sans-serif}\
.etq-l .l-alm{align-self:flex-end;font-size:calc(var(--u)*3*var(--ka,1));letter-spacing:-.02em;line-height:1;margin-right:calc(var(--u)*.6);font-family:"Arial Narrow",Arial,sans-serif;color:#222}\
.etq-l .l-head{display:flex;align-items:center;gap:calc(var(--u)*3);margin-top:calc(var(--u)*.6)}\
.etq-l .l-logo{width:calc(var(--u)*17);height:calc(var(--u)*9);margin-left:calc(var(--u)*5);display:flex;align-items:center;justify-content:center;flex:none}\
.etq-l .l-logo img{width:100%;height:100%;object-fit:fill}.etq-l .l-logo svg{max-width:100%;max-height:100%}\
.etq-l .l-bar{flex:1;background:#cfcfcf;display:flex;align-items:center;height:calc(var(--u)*6);padding-left:calc(var(--u)*.6);min-width:0}\
.etq-l .l-mat{font-size:calc(var(--u)*2.7);font-family:Calibri,Carlito,Arial,sans-serif;color:#333;margin-right:calc(var(--u)*5.6)}\
.etq-l .l-num{font-size:calc(var(--u)*5.6);font-weight:700;font-family:Calibri,Carlito,Arial,sans-serif;letter-spacing:.01em;white-space:nowrap;line-height:1}\
.etq-l .l-bc{display:flex;justify-content:center;align-items:stretch;height:calc(var(--u)*6.5);margin-top:calc(var(--u)*1.2);flex:none}\
.etq-l .l-bc svg{height:100%;width:70%}\
.etq-l .l-dt{text-align:center;font-size:calc(var(--u)*3.9*var(--kt,1));font-family:Calibri,Carlito,Arial,sans-serif;color:#333;margin-top:calc(var(--u)*1.7);letter-spacing:.02em}\
.etq-l .l-desc{flex:1;display:flex;align-items:center;justify-content:center;text-align:center;min-height:0;overflow:hidden;padding:calc(var(--u)*1) calc(var(--u)*1)}\
.etq-l .l-desc > span{display:block;width:100%;max-height:none;--fd:1;font-size:calc(var(--u)*4.6*var(--fd));font-weight:900;letter-spacing:.09em;line-height:1.55;text-transform:uppercase;word-break:normal;overflow-wrap:normal;hyphens:none}\
.etq-l .l-desc .nb{white-space:nowrap;font-size:inherit;letter-spacing:inherit}\
.etq-l .lbl-in.cf,.etq-l .lbl-in.cf *{font-family:var(--ff)!important}\
.etq-l .lbl-in.bold *{font-weight:700}\
.etq-l .lbl-in.bold .l-desc > span,.etq-l .lbl-in.bold .l-desc > span *{font-weight:900}\
.etq-l .l-foot{display:flex;align-items:center;gap:calc(var(--u)*1.2);padding:0 calc(var(--u)*1) calc(var(--u)*3*var(--sp,1)) calc(var(--u)*12*var(--sp,1))}\
.etq-l .l-env{font-size:calc(var(--u)*7.6*var(--ke,1));font-weight:700;font-family:Calibri,Carlito,Arial,sans-serif;line-height:1;flex:1 0 auto;white-space:nowrap}\
.etq-l .l-umb{display:flex;align-items:center;flex:0 1 auto;min-width:0;margin-right:calc(var(--u)*13*var(--sp,1))}\
.etq-l .l-um{font-size:calc(var(--u)*4.9*var(--ku,1));font-weight:700;font-family:Calibri,Carlito,Arial,sans-serif;margin-right:calc(var(--u)*(1.2 + 4.3*var(--sp,1)));flex:none;white-space:nowrap;line-height:1.05}\
.etq-l .l-umv{font-size:calc(var(--u)*4.9*var(--ku,1));font-family:Calibri,Carlito,Arial,sans-serif;white-space:nowrap;min-width:0;line-height:1.05;text-align:center}\
.etq-l .l-foot.wrap .l-umv{white-space:normal;overflow-wrap:normal}\
.etq-l .lbl-in.ind .l-env{display:none}\
.etq-l .lbl-in.nofr{border-color:transparent}\
.etq-l .lbl-in.ind .l-foot{justify-content:center;padding-left:calc(var(--u)*1)}\
.etq-l .lbl-in.ind .l-um{margin-right:calc(var(--u)*3*var(--sp,1))}\
.etq-l .lbl-in.ind .l-umb{margin-right:0}\
#etq .e-field label small{font-weight:600;color:#b54708;text-transform:none;letter-spacing:0;margin-left:4px}\
/* ===== IMPRESIÓN: solo se activa al imprimir etiquetas ===== */\
#etq-print{display:none}\
@media print{\
  body.etq-printing{background:#fff!important;margin:0!important;padding:0!important}\
  body.etq-printing > *:not(#etq-print){display:none!important}\
  body.etq-printing #etq-print{display:block!important;visibility:visible!important;position:static!important}\
  body.etq-printing #etq-print *{visibility:visible!important}\
  body.etq-printing .logo-ph{visibility:hidden}\
  body.etq-printing #etq-print .lbl{break-after:page;page-break-after:always}\
  body.etq-printing #etq-print .lbl:last-child{break-after:auto;page-break-after:auto}\
  body.etq-printing *{-webkit-print-color-adjust:exact;print-color-adjust:exact}\
}';

var HTML='\
<div class="e-top"><i class="fas fa-tags"></i><b>Etiquetas de Almacén · Inventario Compras</b>\
  <button class="e-btn" id="etqCfgBtn"><i class="fas fa-gear"></i> Configuración</button>\
  <button class="e-btn" id="etqClose"><i class="fas fa-xmark"></i> Cerrar</button></div>\
<div class="e-main">\
  <div class="e-panel"><h2>Buscar material del inventario</h2>\
    <div class="e-search">\
      <div class="e-seg" id="etqSeg"><button data-m="todo" class="on">Todo</button><button data-m="clave">Por clave</button><button data-m="desc">Por descripción</button></div>\
      <input type="text" id="etqQ" placeholder="Escribe la clave o la descripción…" autocomplete="off">\
      <div class="e-count"><span id="etqCount"></span><label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="etqOnlyStock"> Solo con stock</label></div>\
    </div>\
    <div class="e-results" id="etqResults"></div>\
  </div>\
  <div class="e-work">\
    <div class="e-panel e-preview etq-l" id="etqPreview"><div class="e-empty">Selecciona un material para ver la etiqueta</div></div>\
    <div class="e-panel"><div class="e-field e-hide" id="etqLote" style="margin:12px 16px 0;padding:10px;border:1px solid var(--primary,#059669);border-radius:10px;background:var(--brand-soft,#ecfdf5)"></div><div class="e-controls">\
      <div class="e-field e-hide" id="etqCfgBox" style="grid-column:1/-1;border:1px solid #d9dee5;border-radius:8px;padding:12px;background:#fafbfc">\
        <div class="e-field"><label>Texto superior de la etiqueta</label><input id="etqAlm"></div>\
        <div style="font-size:12px;color:#667085;margin:-4px 0 8px" id="etqSyncInfo">Conectando con la nube…</div>\
        <div class="e-field"><label>Logotipo (PNG / JPG)</label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="file" id="etqLogo" accept="image/*"><button class="e-btn" type="button" id="etqLogoClear">Quitar logo</button></div></div>\
      </div>\
      <div class="e-field e-desc-ed"><label>Descripción en la etiqueta <b>(solo para imprimir, no cambia el inventario)</b></label>\
        <textarea id="etqDescTxt" placeholder="Selecciona un material" disabled></textarea>\
        <div class="e-row"><span id="etqDescCnt"></span><label style="display:flex;gap:5px;align-items:center;cursor:pointer;text-transform:none;font-weight:600"><input type="checkbox" id="etqDescKeep" checked> Recordar este texto para este material</label><button type="button" id="etqDescReset">↺ Volver al texto original</button></div></div>\
      <div class="e-field"><label>Tipo de etiqueta</label><div class="e-seg tipo" id="etqTipo"><button data-t="ind">Individual</button><button data-t="master">Master</button></div></div>\
      <div class="e-field"><label>Tamaño de etiqueta</label><select id="etqSize"></select></div>\
      <div class="e-field e-hide" id="etqCW"><label>Ancho (mm)</label><input id="etqW" type="number" min="20" max="200" step="0.1"></div>\
      <div class="e-field e-hide" id="etqCH"><label>Alto (mm)</label><input id="etqH" type="number" min="15" max="200" step="0.1"></div>\
      <label class="e-chk"><input type="checkbox" id="etqRot"> Rotar 90° (etiqueta vertical)</label>\
      <div class="e-field"><label>Envase / presentación</label><input id="etqEnv"></div>\
      <div class="e-field"><label>Unidad de medida (U/M)</label><input id="etqUm" list="etqUmList"></div>\
      <datalist id="etqUmList"><option>PIEZA</option><option>CAJA</option><option>PAQUETE</option><option>FRASCO</option><option>SOBRE</option><option>ROLLO</option><option>LITRO</option><option>JUEGO</option><option>TUBO</option><option>BOLSA</option></datalist>\
      <div class="e-field"><label>Copias</label><input id="etqCopies" type="number" min="1" max="500" value="1"></div>\
      <label class="e-chk"><input type="checkbox" id="etqUseStock"> Copias = existencia en inventario</label>\
      <div class="e-field"><label>Fuente (tipo de letra)</label><select id="etqFont"></select></div>\
      <label class="e-chk"><input type="checkbox" id="etqBold"> Todo en negrita</label>\
      <label class="e-chk"><input type="checkbox" id="etqFrame"> Línea alrededor</label>\
      <label class="e-chk" title="Agrega el código de barras (Code 128) de la clave del material"><input type="checkbox" id="etqBarcode"> Código de barras</label>\
      <div class="e-fsr"><span>TAMAÑO DE LETRA (la descripción se reduce sola si no cabe completa)</span><button type="button" id="etqFsReset">Restablecer</button></div>\
      <label class="e-chk" style="grid-column:1/-1;margin:0"><input type="checkbox" id="etqAuto"> Ajuste automático de la descripción (desmárcalo para que el control de abajo ponga el tamaño exacto)</label>\
      <div class="e-field"><label>Descripción <b id="etqV_d"></b></label><input type="range" id="etqFs_d" min="30" max="250" step="5"></div>\
      <div class="e-field"><label>Almacén <b id="etqV_a"></b></label><input type="range" id="etqFs_a" min="50" max="220" step="5"></div>\
      <div class="e-field"><label>"DESCRIPCION" <b id="etqV_t"></b></label><input type="range" id="etqFs_t" min="50" max="200" step="5"></div>\
      <div class="e-field"><label>U/M <b id="etqV_u"></b><small id="etqN_u"></small></label><input type="range" id="etqFs_u" min="50" max="250" step="5"></div>\
      <div class="e-field"><label>Envase <b id="etqV_e"></b><small id="etqN_e"></small></label><input type="range" id="etqFs_e" min="50" max="200" step="5"></div>\
      <div class="e-actions"><span class="e-note" id="etqSelInfo"></span><button class="e-btn pri" id="etqPrint" disabled><i class="fas fa-print"></i> Imprimir etiqueta</button></div>\
    </div></div>\
  </div>\
</div>';

var built=false,mode='todo',selected=null,shown=[],CAT=[],lastFit={f:1,nf:1,ku:1,ke:1,sp:1,wrap:false};
var LOGO_DEFAULT='<svg class="logo-ph" viewBox="0 0 60 34" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="58" height="32" rx="3" fill="none" stroke="#999" stroke-dasharray="3 2"/><text x="30" y="21" font-family="Arial" font-size="10" text-anchor="middle" fill="#999">LOGO</text></svg>';
/* ---------- Código de barras Code 128 (sin librerías externas) ---------- */
var C128='212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112'.split(',');
function code128(txt){
  txt=String(txt==null?'':txt);if(!txt)return null;
  var codes;
  if(/^\d+$/.test(txt)&&txt.length>=4&&txt.length%2===0){codes=[105];for(var i=0;i<txt.length;i+=2)codes.push(+txt.substr(i,2))}
  else{codes=[104];for(var j=0;j<txt.length;j++){var c=txt.charCodeAt(j);if(c<32||c>126)return null;codes.push(c-32)}}
  var sum=codes[0];for(var k=1;k<codes.length;k++)sum+=codes[k]*k;codes.push(sum%103);codes.push(106);
  var x=10,bars='';
  codes.forEach(function(cd){var w=C128[cd];for(var m=0;m<w.length;m++){var n=+w[m];if(m%2===0)bars+='<rect x="'+x+'" y="0" width="'+n+'" height="40"/>';x+=n}});
  return '<svg viewBox="0 0 '+(x+10)+' 40" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" fill="#000">'+bars+'</svg>'}
window.wrCode128=code128;
function barcodeFor(item){if(!cfg.barcode)return '';var c=String(item.c||'').trim();if(!c||/^N\/?A$/i.test(c))return '';var svg=code128(c);return svg?'<div class="l-bc">'+svg+'</div>':''}
var wrapNb=function(s){return s.replace(/\S*[-\/]\S*/g,function(m){return '<span class="nb">'+m+'</span>'})};

function build(){
  if(built)return; built=true;
  var st=document.createElement('style');st.id='etq-style';st.textContent=CSS;document.head.appendChild(st);
  var ps=document.createElement('style');ps.id='etq-page';document.head.appendChild(ps);
  var root=document.createElement('div');root.id='etq';root.innerHTML=HTML;document.body.appendChild(root);
  var pa=document.createElement('div');pa.id='etq-print';pa.className='etq-l';document.body.appendChild(pa);

  $('#etqSize').innerHTML=SIZES.map(function(s){return '<option value="'+s.id+'">'+s.name+'</option>'}).join('');
  $('#etqFont').innerHTML=FONTS.map(function(x){return '<option value="'+esc(x[0])+'">'+x[1]+'</option>'}).join('');
  $('#etqSize').value=cfg.size;$('#etqW').value=cfg.cw;$('#etqH').value=cfg.ch;$('#etqRot').checked=!!cfg.rot;
  $('#etqEnv').value=cfg.env;$('#etqFont').value=cfg.font;if($('#etqFont').value!==cfg.font){cfg.font='orig';$('#etqFont').value='orig'}
  $('#etqBold').checked=!!cfg.bold;$('#etqFrame').checked=cfg.frame!==false;$('#etqBarcode').checked=!!cfg.barcode;$('#etqAuto').checked=cfg.autoDesc!==false;$('#etqUseStock').checked=!!cfg.useStock;$('#etqAlm').value=cfg.alm;
  toggleCustom();setTipo(cfg.tipo,true,true);syncFs();

  $('#etqClose').onclick=close;
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('#etq').classList.contains('open'))close()});
  $('#etqCfgBtn').onclick=function(){$('#etqCfgBox').classList.toggle('e-hide')};
  $('#etqAlm').oninput=function(){cfg.alm=this.value;saveCfg();renderPreview()};
  $('#etqLogo').onchange=function(e){var f=e.target.files[0];if(!f)return;var img=new Image(),rd=new FileReader();
    rd.onload=function(){img.onload=function(){var k=Math.min(1,300/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);
      cfg.logo=c.toDataURL('image/png');saveCfg();renderPreview();toast('Logo guardado')};img.src=rd.result};rd.readAsDataURL(f)};
  $('#etqLogoClear').onclick=function(){cfg.logo=null;$('#etqLogo').value='';saveCfg();renderPreview();toast('Logo quitado')};

  $('#etqSeg').onclick=function(e){var m=e.target.dataset.m;if(!m)return;mode=m;
    $$('#etqSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m)});
    $('#etqQ').placeholder=m==='clave'?'Ej. 0600880652 o 060-088-0652':m==='desc'?'Ej. apositos hidrocoloides':'Escribe la clave o la descripción…';
    search();$('#etqQ').focus()};
  $('#etqQ').addEventListener('input',search);
  $('#etqOnlyStock').addEventListener('change',search);
  $('#etqQ').addEventListener('keydown',function(e){if(e.key==='Enter'&&shown.length)select(shown[0])});
  $('#etqResults').onclick=function(e){var b=e.target.closest('.e-res');if(b)select(shown[+b.dataset.i])};
  $('#etqTipo').onclick=function(e){var t=e.target.dataset.t;if(t)setTipo(t)};

  ['#etqSize','#etqW','#etqH','#etqRot'].forEach(function(s){$(s).addEventListener('change',onOpts)});
  ['#etqEnv','#etqUm','#etqW','#etqH'].forEach(function(s){$(s).addEventListener('input',onOpts)});
  $('#etqSize').addEventListener('change',function(){var d=dims();$('#etqRot').checked=d.ph>d.pw*1.15;onOpts()});
  $('#etqFont').addEventListener('change',function(){cfg.font=this.value;saveCfg();renderPreview()});
  $('#etqBold').addEventListener('change',function(){cfg.bold=this.checked;saveCfg();renderPreview()});
  $('#etqFrame').addEventListener('change',function(){cfg.frame=this.checked;saveCfg();renderPreview()});
  $('#etqBarcode').addEventListener('change',function(){cfg.barcode=this.checked;saveCfg();renderPreview()});
  $('#etqUseStock').addEventListener('change',function(){cfg.useStock=this.checked;saveCfg();syncCopies()});
  ['d','a','t','u','e'].forEach(function(k){$('#etqFs_'+k).addEventListener('input',function(){cfg.fs[k]=+this.value;$('#etqV_'+k).textContent=cfg.fs[k]+'%';saveCfg('fs');renderPreview()})});
  $('#etqFsReset').onclick=function(){cfg.fs={d:100,a:100,t:100,u:100,e:100};syncFs();saveCfg('fs');renderPreview()};
  $('#etqPrint').onclick=print;
  $('#etqAuto').addEventListener('change',function(){cfg.autoDesc=this.checked;saveCfg();renderPreview()});
  $('#etqFs_d').addEventListener('input',function(){if(cfg.autoDesc!==false){cfg.autoDesc=false;$('#etqAuto').checked=false;saveCfg();renderPreview()}});
  $('#etqDescTxt').addEventListener('input',function(){if(!selected)return;var v=this.value.replace(/\s+/g,' ');
    if($('#etqDescKeep').checked){if(v.trim()&&v.trim()!==selected.d)dOver[okey(selected)]=v;else delete dOver[okey(selected)];saveOver(okey(selected))}
    selected._tmp=v;descCount();renderPreview()});
  $('#etqDescKeep').addEventListener('change',function(){if(!selected)return;if(this.checked){var v=$('#etqDescTxt').value;if(v.trim()&&v.trim()!==selected.d)dOver[okey(selected)]=v}else delete dOver[okey(selected)];saveOver(okey(selected))});
  $('#etqDescReset').onclick=function(){if(!selected)return;delete dOver[okey(selected)];saveOver(okey(selected));selected._tmp=null;$('#etqDescTxt').value=selected.d;descCount();renderPreview()};
  window.addEventListener('resize',function(){if(selected&&$('#etq').classList.contains('open'))renderPreview()});
  window.addEventListener('afterprint',function(){document.body.classList.remove('etq-printing');$('#etq-print').innerHTML=''});
}

function curDesc(){if(!selected)return'';return (selected._tmp!=null&&selected._tmp.trim())?selected._tmp:labelDesc(selected)}
function descCount(){var t=curDesc(),o=selected?selected.d:'';$('#etqDescCnt').textContent=t.length+' letras'+(t!==o?' · original: '+o.length:'')}
function syncFs(){['d','a','t','u','e'].forEach(function(k){$('#etqFs_'+k).value=cfg.fs[k];$('#etqV_'+k).textContent=cfg.fs[k]+'%'})}
function toggleCustom(){var c=$('#etqSize').value==='custom';$('#etqCW').classList.toggle('e-hide',!c);$('#etqCH').classList.toggle('e-hide',!c)}
function setTipo(t,noRender,quiet){cfg.tipo=t;if(!quiet)saveCfg();
  $$('#etqTipo button').forEach(function(b){b.classList.toggle('on',b.dataset.t===t)});
  $('#etqEnv').disabled=t==='ind';$('#etqEnv').closest('.e-field').style.opacity=t==='ind'?.45:1;
  if(!noRender)renderPreview()}
function dims(){var s=SIZES.filter(function(x){return x.id===$('#etqSize').value})[0]||SIZES[0];
  var w=s.id==='custom'?(+$('#etqW').value||70.4):s.w,h=s.id==='custom'?(+$('#etqH').value||50.6):s.h;
  return {pw:w,ph:h,rot:$('#etqRot').checked}}
function onOpts(){toggleCustom();
  Object.assign(cfg,{size:$('#etqSize').value,cw:+$('#etqW').value,ch:+$('#etqH').value,rot:$('#etqRot').checked,env:$('#etqEnv').value});
  saveCfg();renderPreview()}
function syncCopies(){var c=$('#etqCopies');if(cfg.useStock&&selected){c.value=Math.max(1,Math.min(500,Math.floor(selected.stock)||1));c.disabled=true}else c.disabled=false}

function highlight(text,words){var out=esc(text);if(!words.length)return out;
  var n=norm(text),marks=new Array(text.length).fill(false);
  if(n.length!==text.length)return out;
  words.forEach(function(w){var i=-1;while((i=n.indexOf(w,i+1))>=0)for(var j=i;j<i+w.length;j++)marks[j]=true});
  var s='',on=false;for(var i=0;i<text.length;i++){if(marks[i]!==on){s+=marks[i]?'<mark>':'</mark>';on=marks[i]}s+=esc(text[i])}
  return s+(on?'</mark>':'')}

function search(){
  var raw=$('#etqQ').value,qn=norm(raw),qd=digits(raw),words=qn.split(' ').filter(Boolean),only=$('#etqOnlyStock').checked;
  var r=CAT.filter(function(x){
    if(only&&x.stock<=0)return false;
    if(!qn)return true;
    var byK=(qd&&x._k.indexOf(qd)>=0)||x._kn.indexOf(qn)>=0;
    var byD=words.every(function(w){return x._d.indexOf(w)>=0});
    return mode==='clave'?byK:mode==='desc'?byD:(byK||byD)});
  if(qd&&mode!=='desc')r=r.slice().sort(function(a,b){return (b._k.indexOf(qd)===0)-(a._k.indexOf(qd)===0)});
  shown=r.slice(0,200);
  $('#etqCount').textContent=r.length+' material'+(r.length===1?'':'es')+(r.length>shown.length?' · mostrando '+shown.length:'');
  $('#etqResults').innerHTML=shown.length?shown.map(function(x,i){return '<button class="e-res'+(selected&&selected.id===x.id?' sel':'')+'" data-i="'+i+'">'+
    '<div class="k"><span>'+esc(x.c)+'</span><span><span class="um">'+esc(x.um||'PIEZA')+'</span><span class="st'+(x.stock>0?'':' z')+'">Stock: '+x.stock+'</span></span></div>'+
    '<div class="d">'+(mode==='clave'?esc(x.d):highlight(x.d,words))+'</div></button>'}).join('')
    :'<div class="e-empty">'+(CAT.length?'Sin resultados':'El inventario está vacío o aún se está cargando')+'</div>';
}

function select(item){selected=item;$('#etqUm').value=item.um||'PIEZA';
  $$('#etqResults .e-res').forEach(function(b){b.classList.toggle('sel',shown[+b.dataset.i]===item)});
  $('#etqPrint').disabled=false;item._tmp=null;var ta=$('#etqDescTxt');ta.disabled=false;ta.value=labelDesc(item);$('#etqDescKeep').checked=true;descCount();syncCopies();renderPreview()}

function labelHTML(item,pw,ph,rot,unit){
  var cw=rot?ph:pw,chh=rot?pw:ph,logo=cfg.logo?'<img src="'+cfg.logo+'" alt="">':LOGO_DEFAULT;
  var inner='<div class="lbl-in'+(cfg.tipo==='ind'?' ind':'')+(cfg.frame===false?' nofr':'')+(cfg.bold?' bold':'')+(cfg.font!=='orig'?' cf':'')+'" style="--ff:'+esc(cfg.font)+';--ka:'+cfg.fs.a/100+';--kt:'+cfg.fs.t/100+';--ku:'+cfg.fs.u/100+';--ke:'+(cfg.fs.e||100)/100+'">'+
    '<div class="l-alm">'+esc(cfg.alm)+'</div>'+
    '<div class="l-head"><div class="l-logo">'+logo+'</div><div class="l-bar"><span class="l-mat">MAT.</span><span class="l-num">'+esc(item.c)+'</span></div></div>'+
    barcodeFor(item)+
    '<div class="l-dt">DESCRIPCION</div>'+
    '<div class="l-desc"><span>'+wrapNb(esc(item===selected?curDesc():labelDesc(item)))+'</span></div>'+
    '<div class="l-foot"><span class="l-env">'+esc($('#etqEnv').value)+'</span><span class="l-umb"><span class="l-um">U/M:</span><span class="l-umv">'+esc(item===selected?$('#etqUm').value:(item.um||'PIEZA'))+'</span></span></div></div>';
  var content=rot?'<div class="lbl lbl-rot" style="width:'+cw+unit+';height:'+chh+unit+';transform:translateX('+pw+unit+') rotate(90deg)">'+inner+'</div>':inner;
  return '<div class="lbl" style="width:'+pw+unit+';height:'+ph+unit+'">'+content+'</div>'}

/* Pie de la etiqueta (U/M y envase). Antes, al subir el tamaño la U/M se desbordaba y el ajuste
   la volvía a encoger (incluso por debajo del 100 %). Ahora primero se compactan los márgenes, luego
   el texto de la U/M pasa a dos renglones y solo al final, si de verdad no cabe, se reduce la letra. */
function fitFoot(root){
  var inn=root.querySelector('.lbl-in'),ft=root.querySelector('.l-foot'),umv=root.querySelector('.l-umv'),env=root.querySelector('.l-env');
  var ku=(cfg.fs.u||100)/100,ke=(cfg.fs.e||100)/100,sp=1,wrap=false;
  var set=function(){inn.style.setProperty('--ku',ku);inn.style.setProperty('--ke',ke);inn.style.setProperty('--sp',sp);ft.classList.toggle('wrap',wrap)};
  var wide=function(){return ft.scrollWidth>ft.clientWidth+1||umv.scrollWidth>umv.clientWidth+1};
  var maxH=inn.clientHeight*0.36;
  set();
  /* el envase no debe ocupar más de la mitad del renglón */
  var steps=[0.75,0.5,0.3,0.15];
  for(var i=0;i<steps.length&&wide();i++){sp=steps[i];set()}
  if(wide()){wrap=true;set()}
  /* tamaño libre: se respeta exactamente el porcentaje elegido (antes se reducía solo) */
  return {ku:ku,ke:ke,sp:sp,wrap:wrap}}

function fit(root){
  var span=root.querySelector('.l-desc > span'),box=root.querySelector('.l-desc');
  var ff=fitFoot(root);
  var kd=(cfg.fs.d||100)/100,f;
  span.style.overflowWrap='normal';span.style.wordBreak='normal';
  var tooBig=function(){var h=box.clientHeight;return span.scrollHeight>h-2||span.scrollWidth>span.clientWidth+2};
  var lo=0.5,hi=3.2,ok=lo;
  for(var it=0;it<14;it++){var mid=(lo+hi)/2;span.style.setProperty('--fd',mid);if(tooBig())hi=mid;else{ok=mid;lo=mid}}
  /* automático: el tamaño máximo que cabe (el control solo puede reducirlo); manual: 100% = tamaño que cabe, el control lo agranda o reduce libremente */
  f=cfg.autoDesc===false?ok*kd:Math.min(ok,ok*kd);
  span.style.setProperty('--fd',f);
  if(tooBig()&&cfg.autoDesc!==false)span.style.overflowWrap='anywhere';
  var num=root.querySelector('.l-num'),bar=root.querySelector('.l-bar');num.style.transform='';
  var over=num.getBoundingClientRect().right-bar.getBoundingClientRect().right,nf=1;
  if(over>0){nf=Math.max(.5,(num.offsetWidth-over-4)/num.offsetWidth);num.style.transform='scaleX('+nf+')';num.style.transformOrigin='left center'}
  /* avisos junto a cada control cuando el tamaño pedido no cabe */
  var note=function(k,txt){var n=$('#etqN_'+k);if(n)n.textContent=txt};
  return {f:f,nf:nf,ku:ff.ku,ke:ff.ke,sp:ff.sp,wrap:ff.wrap,ow:span.style.overflowWrap}}

/* aplica a las etiquetas de impresión exactamente el mismo ajuste calculado en la vista previa */
function applyFit(el,lf){
  var sp=el.querySelector('.l-desc > span');sp.style.setProperty('--fd',lf.f);if(lf.ow)sp.style.overflowWrap=lf.ow;
  el.style.setProperty('--ku',lf.ku);el.style.setProperty('--ke',lf.ke);el.style.setProperty('--sp',lf.sp);
  var ft=el.querySelector('.l-foot');if(ft)ft.classList.toggle('wrap',!!lf.wrap);
  if(lf.nf<1){var num=el.querySelector('.l-num');num.style.transform='scaleX('+lf.nf+')';num.style.transformOrigin='left center'}}

function renderPreview(){
  if(!selected)return;
  $('#etqSelInfo').textContent=selected.c+' · '+selected.d+' · Stock: '+selected.stock;
  var d=dims(),box=$('#etqPreview'),maxW=Math.max(200,box.clientWidth-60),maxH=Math.max(180,box.clientHeight-80);
  var k=Math.min(maxW/d.pw,maxH/d.ph,7);
  box.innerHTML=labelHTML(selected,+(d.pw*k).toFixed(1),+(d.ph*k).toFixed(1),d.rot,'px')+'<div class="cap">Vista previa · '+d.pw+' × '+d.ph+' mm'+(d.rot?' · girada 90°':'')+'</div>';
  lastFit=fit(box)}

function print(){
  if(!selected)return;
  var d=dims(),n=Math.min(500,Math.max(1,parseInt($('#etqCopies').value)||1));
  $('#etq-page').textContent='@media print{@page{size:'+d.pw+'mm '+d.ph+'mm;margin:0}}';
  var pa=$('#etq-print');pa.innerHTML=new Array(n+1).join(labelHTML(selected,d.pw,d.ph,d.rot,'mm'));
  $$('.lbl-in',pa).forEach(function(el){applyFit(el,lastFit)});
  document.body.classList.add('etq-printing');
  setTimeout(function(){window.print();setTimeout(function(){document.body.classList.remove('etq-printing');$('#etq-page').textContent=''},500)},50)}

function open(){
  build();ensureSync();refreshControls();CAT=catalog();
  if(selected){var again=CAT.filter(function(x){return x.id===selected.id})[0];selected=again||null;
    if(!selected){$('#etqPreview').innerHTML='<div class="e-empty">Selecciona un material para ver la etiqueta</div>';$('#etqPrint').disabled=true;$('#etqSelInfo').textContent=''}}
  $('#etq').classList.add('open');search();
  if(selected){syncCopies();setTimeout(renderPreview,0)}
  setTimeout(function(){$('#etqQ').focus()},50)}
function close(){$('#etq').classList.remove('open')}

/* Permiso "Imprimir etiquetas" */
function puedeEtq(){try{if(typeof userHasPermission==='function'&&userHasPermission('labels.print'))return true}catch(e){}
  if(typeof showToast==='function')showToast('No tienes permiso para imprimir etiquetas.','error');return false}
window.openEtiquetasModal=function(){if(!puedeEtq())return;open()};
/* Abre etiquetas con un material ya elegido (desde el historial o el buscador) */
window.openEtiquetasFor=function(pid){if(!puedeEtq())return;open();var it=CAT.filter(function(x){return String(x.id)===String(pid)})[0];if(it)setTimeout(function(){select(it)},60)};

/* ---------- IMPRESIÓN EN LOTE (p. ej. todos los materiales de una entrada) ----------
   list: [{pid, copies, qty}]. Cada etiqueta se ajusta por separado con la configuración actual. */
var lote=null;
function loteDraw(){
  var box=$('#etqLote');if(!box)return;
  if(!lote||!lote.length){box.classList.add('e-hide');box.innerHTML='';return}
  var tot=lote.reduce(function(a,x){return a+(x.copies||0)},0);
  box.classList.remove('e-hide');
  box.innerHTML='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px"><b style="flex:1">Lote: '+lote.length+' material(es) · '+tot+' etiqueta(s)</b>'+
    '<button class="e-btn" id="etqLoteQty" type="button" title="Una etiqueta por pieza recibida">Copias = cantidad recibida</button><button class="e-btn" id="etqLoteOne" type="button">1 de cada uno</button>'+
    '<button class="e-btn pri" id="etqLotePrint" type="button"><i class="fas fa-print"></i> Imprimir lote</button><button class="e-btn" id="etqLoteX" type="button">Quitar lote</button></div>'+
    '<div style="max-height:150px;overflow:auto;border:1px solid var(--border,#d9dee5);border-radius:8px">'+lote.map(function(x,i){return '<div style="display:flex;gap:8px;align-items:center;padding:5px 8px;border-bottom:1px solid var(--border,#eef0f3);font-size:13px"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>'+esc(x.item.c)+'</b> · '+esc(x.item.d)+'</span><small>copias</small><input type="number" min="0" step="1" value="'+x.copies+'" data-lq="'+i+'" style="width:70px;height:30px;border:1px solid var(--border,#d9dee5);border-radius:6px;padding:0 6px"></div>'}).join('')+'</div>';
  $$('[data-lq]',box).forEach(function(inp){inp.onchange=function(){lote[+this.dataset.lq].copies=Math.max(0,Math.min(500,parseInt(this.value)||0));loteDraw()}});
  $('#etqLoteQty').onclick=function(){lote.forEach(function(x){x.copies=Math.max(1,Math.min(500,Math.round(x.qty||1)))});loteDraw()};
  $('#etqLoteOne').onclick=function(){lote.forEach(function(x){x.copies=1});loteDraw()};
  $('#etqLoteX').onclick=function(){lote=null;loteDraw()};
  $('#etqLotePrint').onclick=printLote}
function buildLoteHTML(){
  var d=dims(),k=4,meas=document.createElement('div');
  meas.className='etq-l';meas.style.cssText='position:fixed;left:-20000px;top:0;visibility:hidden';document.body.appendChild(meas);
  var html='',n=0;
  try{lote.forEach(function(x){if(!x.copies)return;
    meas.innerHTML=labelHTML(x.item,+(d.pw*k).toFixed(1),+(d.ph*k).toFixed(1),d.rot,'px');
    var lf=fit(meas),tmp=document.createElement('div');tmp.innerHTML=labelHTML(x.item,d.pw,d.ph,d.rot,'mm');
    $$('.lbl-in',tmp).forEach(function(el){applyFit(el,lf)});
    for(var c=0;c<x.copies&&n<1000;c++,n++)html+=tmp.innerHTML})}
  finally{meas.remove()}
  if(selected)renderPreview();
  return {html:html,n:n,d:d}}
function printLote(){
  if(!lote||!lote.length)return;
  var r=buildLoteHTML();
  if(!r.n){toast('No hay etiquetas por imprimir (todas las copias en 0)','error');return}
  $('#etq-page').textContent='@media print{@page{size:'+r.d.pw+'mm '+r.d.ph+'mm;margin:0}}';
  $('#etq-print').innerHTML=r.html;document.body.classList.add('etq-printing');
  setTimeout(function(){window.print();setTimeout(function(){document.body.classList.remove('etq-printing');$('#etq-page').textContent=''},500)},80)}
window.__etqBuildLote=function(){return lote?buildLoteHTML():null};
window.openEtiquetasLote=function(list){
  if(!puedeEtq())return;
  open();
  var miss=0;
  lote=(list||[]).map(function(x){var it=CAT.filter(function(c){return String(c.id)===String(x.pid)})[0];if(!it){miss++;return null}return {item:it,copies:Math.max(0,parseInt(x.copies)||1),qty:Number(x.qty)||1}}).filter(Boolean);
  if(miss)toast(miss+' material(es) ya no están en el inventario y se omitieron','warning');
  if(lote.length)select(lote[0].item);
  loteDraw()};
})();
