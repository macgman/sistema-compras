"""
Genera database.rules.json (reglas de Firebase Realtime Database) con los
permisos individuales de COMPRA aplicados en el servidor de Firebase.

Uso:  python3 tools/generar-reglas.py > database.rules.json

Cómo funciona
- El servidor de acceso (Render) pone en el token de cada usuario el claim "p"
  con sus permisos en códigos de 2 letras: "|iv|cc|rx|" (ver permisos.js del servidor).
- Cada parte de la base solo acepta escrituras de quien tenga alguno de los
  permisos que la modifican. MASTER siempre puede.
- "Sello de permisos": cuando el administrador edita, desactiva o borra a un
  usuario, escribe compraPro/permStamp/<sala>/<usuario>. Un token con un sello
  distinto ya no puede escribir hasta que la app lo renueve (/auth/refresh).
- Se conservan las condiciones de licencia, sala y almacén de las reglas anteriores.

Los códigos deben coincidir con PERMISSION_CODES de permisos.js (servidor).
"""
import json

CODES = {
  'dashboard.view': 'dv', 'inventory.view': 'iv', 'inventory.receive': 'ir', 'inventory.receipts.view': 'rv',
  'inventory.receipts.edit': 're', 'inventory.receipts.delete': 'rd', 'inventory.create': 'ic', 'inventory.edit': 'ie',
  'inventory.delete': 'id', 'inventory.import': 'ii', 'inventory.lock': 'il', 'stock.min.edit': 'sm',
  'physical.view': 'pv', 'physical.edit': 'pe', 'purchases.create': 'cc', 'purchases.view': 'cv', 'purchases.edit': 'ce',
  'purchases.delete': 'cd', 'suppliers.manage': 'su', 'vouchers.view': 'vv', 'vouchers.create': 'vc', 'vouchers.edit': 've',
  'vouchers.delete': 'vd', 'movements.view': 'mv', 'movements.edit': 'me', 'kardex.view': 'kv', 'kardex.adjust': 'ka',
  'reports.export': 'rx', 'reports.materials.view': 'rm', 'folios.print': 'fp', 'folios.edit': 'fe', 'labels.print': 'lp',
  'users.manage': 'um', 'settings.view': 'sv', 'settings.connection.edit': 'sc', 'company.edit': 'co',
  'backup.view': 'bv', 'backup.export': 'bx', 'backup.restore': 'br', 'backup.delete': 'bd', 'system.reset': 'zz',
  # Versión 3 (15/12/2026)
  'orders.approve': 'oa', 'services.manage': 'sx', 'archive.close': 'ac',
}

# ---- Qué permisos pueden escribir cada parte (deben coincidir con DATA_WRITE_PERMISSIONS de js/app.js)
INVENTARIO = ['inventory.create', 'inventory.edit', 'inventory.delete', 'inventory.import', 'inventory.lock',
              'inventory.receive', 'inventory.receipts.edit', 'inventory.receipts.delete',
              'physical.edit', 'kardex.adjust', 'movements.edit',
              'purchases.create', 'purchases.edit', 'purchases.delete', 'backup.restore', 'archive.close']
VALES = ['vouchers.create', 'vouchers.edit', 'vouchers.delete', 'backup.restore', 'archive.close']
COMPRAS = ['purchases.create', 'purchases.edit', 'purchases.delete', 'backup.restore', 'archive.close']
# Cierre de año: corte y archivo (también quien gestiona usuarios, como antes)
ARCHIVO = ['users.manage', 'archive.close']
FOLIO = ['purchases.create', 'purchases.edit', 'purchases.delete', 'vouchers.create', 'vouchers.edit', 'vouchers.delete',
         'folios.edit', 'inventory.receive', 'inventory.receipts.edit', 'inventory.receipts.delete', 'backup.restore']
USUARIOS = ['users.manage']
DATA = {
  'products': INVENTARIO, 'deletedProducts': INVENTARIO,
  'movimientos': INVENTARIO + VALES, 'deletedMovimientos': INVENTARIO + VALES,
  'ventas': COMPRAS, 'deletedVentas': COMPRAS,
  'valesManuales': VALES, 'deletedValesManuales': VALES,
  'valesInventario': VALES, 'deletedValesInventario': VALES,
  'currentFolio': FOLIO, 'currentFolioUpdatedAt': FOLIO, 'folioSequence': FOLIO,
  'users': USUARIOS, 'deletedUsers': USUARIOS,
  'corte': ARCHIVO,
}
EXT = {
  'stockMin': ['stock.min.edit'], 'cfg': ['stock.min.edit'],
  'prov': ['suppliers.manage'],
  'oc': ['purchases.create', 'purchases.edit', 'purchases.delete', 'orders.approve'],
  'entradas': ['inventory.receive', 'inventory.receipts.edit', 'inventory.receipts.delete'],
  'empresa': ['company.edit'],
  'etiquetas': ['labels.print'],
  'servicios': ['services.manage', 'users.manage'],
  'archivo': ARCHIVO,
}

LIC = ("(auth.token.role === 'master' || (root.child('compraPro/licenciaEstado').child($room).child('activa').val() === true && "
       "(root.child('compraPro/licenciaEstado').child($room).child('vence').val() === 0 || "
       "root.child('compraPro/licenciaEstado').child($room).child('vence').val() > now)))")
ROOM = "auth != null && auth.token.room === $room && " + LIC
ALM1 = ROOM + " && (auth.token.almacen === 'ALM1' || auth.token.almacen === '*')"
ALMX = (ROOM + " && (auth.token.almacen === $alm || auth.token.almacen === '*') && ($alm === 'ALM1' || "
        "auth.token.role === 'master' || root.child('compraPro/licenciaEstado').child($room).child('multiAlmacen').val() === true)")
STAMP = ("(auth.token.p != null && (!root.child('compraPro/permStamp').child($room).child(auth.token.uk).exists() || "
         "root.child('compraPro/permStamp').child($room).child(auth.token.uk).val() === auth.token.ps))")
MASTER = "auth.token.role === 'master'"

def perm(keys):
    codes = sorted({CODES[k] for k in keys})
    return '(' + ' || '.join([MASTER] + ["auth.token.p.contains('|%s|')" % c for c in codes]) + ')'
def w(base, keys=None):
    return ' && '.join([base, STAMP] + ([perm(keys)] if keys is not None else []))

def room_like(base):
    """Estructura de una sala: data/*, folioState, meta (almacén principal y .../main del almacén nuevo)."""
    data = {k: {'.write': w(base, v)} for k, v in DATA.items()}
    data['$otro'] = {'.write': w(base, USUARIOS)}
    return {
        '.read': base,
        # Escribir la sala completa: MASTER, o crearla vacía quien gestione usuarios.
        # Todo lo demás se escribe por partes (la app manda solo lo permitido).
        '.write': w(base) + " && (" + MASTER + " || (!data.exists() && " + perm(USUARIOS) + "))",
        'data': data,
        'folioState': {'.write': w(base, FOLIO)},
        'meta': {'.write': w(base)},
        '$otro': {'.write': w(base, USUARIOS)},
    }
def ext_like(base):
    d = {k: {'.write': w(base, v)} for k, v in EXT.items()}
    d['$otro'] = {'.write': w(base, USUARIOS)}
    d['.read'] = base
    return d

FOLIO_SEQ = ("newData.isNumber() && (!data.exists() || newData.val() >= data.val() || (root.child('compraPro/shared').child($room).child('folio/state/manual').val() === true && "
             "(!root.child('compraPro/shared').child($room).child('folio/sequenceRevision').exists() || root.child('compraPro/shared').child($room).child('folio/state/revision').val() > "
             "root.child('compraPro/shared').child($room).child('folio/sequenceRevision').val())))")
FOLIO_REV = ("newData.isNumber() && (!data.exists() || newData.val() >= data.val()) && root.child('compraPro/shared').child($room).child('folio/state/revision').exists() && "
             "newData.val() <= root.child('compraPro/shared').child($room).child('folio/state/revision').val()")
# Folio mensual: mismo candado que el contador general, pero dentro de meses/$mes.
FOLIO_SEQ_MES = FOLIO_SEQ.replace("'folio/state/", "'folio/meses/' + $mes + '/state/").replace("'folio/sequenceRevision'", "'folio/meses/' + $mes + '/sequenceRevision'")
FOLIO_REV_MES = FOLIO_REV.replace("'folio/state/", "'folio/meses/' + $mes + '/state/")
SHARED = ROOM + " && auth.token.almacen != null"

rules = {'rules': {
  '.read': False, '.write': False,
  'compraPro': {
    'rooms': {'$room': room_like(ALM1)},
    'ext': {'$room': ext_like(ALM1)},
    'almacenes': {'$room': {'$alm': {
        '.read': ALMX,
        'main': room_like(ALMX),
        'ext': ext_like(ALMX),
        'archivo': {'.write': w(ALMX, ARCHIVO)},
        '$otro': {'.write': w(ALMX, USUARIOS)},
    }}},
    'shared': {'$room': {'folio': {
        '.read': SHARED,
        '.write': w(SHARED, FOLIO),
        'sequence': {'.validate': FOLIO_SEQ},
        'sequenceRevision': {'.validate': FOLIO_REV},
        'meses': {'$mes': {
            'sequence': {'.validate': FOLIO_SEQ_MES},
            'sequenceRevision': {'.validate': FOLIO_REV_MES},
        }},
    }}},
    'permStamp': {'$room': {
        '.read': "auth != null && auth.token.room === $room",
        '$uk': {'.write': w(ROOM, USUARIOS), '.validate': "newData.isNumber()"},
    }},
  }
}}
print(json.dumps(rules, indent=2, ensure_ascii=False))
