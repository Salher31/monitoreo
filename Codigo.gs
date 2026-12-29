/** @OnlyCurrentDoc */
// Monitoreo Logístico - base de datos en esta hoja de Google
var TZ = 'America/Tegucigalpa';
var HOJAS = {
  Volquetas: ['placa', 'm3', 'activa'],
  Viajes: ['id', 'fecha', 'hora', 'marca_tiempo', 'placa', 'm3', 'anulada', 'motivo'],
  Hoy: ['fecha', 'placa'],
  Ajustes: ['ajuste', 'valor'],
  Cambios: ['marca_tiempo', 'fecha', 'hora', 'placa', 'm3_antes', 'm3_ahora', 'viajes_afectados']
};
var MOTIVOS = ['Toqué por error', 'No salió', 'Era otra placa'];

function instalar() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(function (n) {
    if (!ss.getSheetByName(n)) ss.insertSheet(n).appendRow(HOJAS[n]);
  });
  if (!ajuste_('minutos_repetido')) hoja_('Ajustes').appendRow(['minutos_repetido', 10]);
  if (!ajuste_('clave')) hoja_('Ajustes').appendRow(['clave', Utilities.getUuid().replace(/-/g, '').slice(0, 16)]);
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Monitoreo')
    .addItem('1. Preparar la hoja', 'instalar')
    .addItem('2. Crear el enlace para el celular', 'crearEnlace')
    .addToUi();
}

function crearEnlace() {
  instalar();
  var ui = SpreadsheetApp.getUi();
  var pagina = ui.prompt('Pega la dirección de la página (GitHub Pages)').getResponseText().trim();
  var api = ui.prompt('Pega la URL de la aplicación web (termina en /exec)').getResponseText().trim();
  var m = api.match(/\/s\/([\w-]+)\/exec/);
  if (!m || pagina.indexOf('https://') !== 0) return ui.alert('Revisa las dos direcciones y vuelve a intentar.');
  ui.alert('Enlace para el celular (no lo publiques):\n\n' + pagina.replace(/#.*$/, '') + '#a=' + m[1] + '&k=' + ajuste_('clave'));
}

function hoja_(n) { return SpreadsheetApp.getActive().getSheetByName(n); }
function filas_(n) { return hoja_(n).getDataRange().getValues().slice(1); }
function ajuste_(k) {
  var f = filas_('Ajustes').filter(function (r) { return r[0] === k; })[0];
  return f ? String(f[1]) : '';
}
function fecha_(ms) { return Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd'); }
function hora_(ms) { return Utilities.formatDate(new Date(ms), TZ, 'HH:mm'); }

// El catálogo manda: celda vacía = falta el dato
function num_(x) { return x === '' || x === null ? null : Number(x); }

function estado_() {
  var ahora = Date.now(), hoy = fecha_(ahora);
  var min = Number(ajuste_('minutos_repetido'));
  var catalogo = filas_('Volquetas'), m3 = {};
  catalogo.forEach(function (r) { m3[r[0]] = num_(r[1]); });
  return {
    v: 2,
    cambios: (hoja_('Cambios') ? filas_('Cambios') : []).map(function (r) {
      var t = Number(r[0]);
      return { f: fecha_(t), h: hora_(t), p: String(r[3]), antes: num_(r[4]), ahora: num_(r[5]), n: Number(r[6]) };
    }),
    hoy: hoy,
    ahora: ahora,
    minutos: min >= 0 && ajuste_('minutos_repetido') !== '' ? min : 10,
    volquetas: catalogo.filter(function (r) { return r[2] !== 'no'; })
      .map(function (r) { return { placa: String(r[0]), m3: num_(r[1]) }; }),
    enHoy: filas_('Hoy').filter(function (r) { return r[0] === 'd' + hoy; }).map(function (r) { return String(r[1]); }),
    viajes: filas_('Viajes').map(function (r) {
      var t = Number(r[3]), a = r[6] ? Number(r[6]) : 0;
      return { id: String(r[0]), t: t, f: fecha_(t), h: hora_(t), p: String(r[4]), m3: m3.hasOwnProperty(r[4]) ? m3[r[4]] : num_(r[5]),
               a: a ? hora_(a) : '', motivo: String(r[7] || '') };
    })
  };
}

// Un cambio de m³ se aplica a todos los viajes de la placa y queda anotado
function aplicarM3_(placa, antes, ahora) {
  var v = filas_('Viajes'), n = v.filter(function (r) { return r[4] === placa; }).length;
  if (n) hoja_('Viajes').getRange(2, 6, v.length, 1).setValues(v.map(function (r) { return [r[4] === placa ? ahora : r[5]]; }));
  if (!hoja_('Cambios')) SpreadsheetApp.getActive().insertSheet('Cambios').appendRow(HOJAS.Cambios);
  var t = Date.now();
  hoja_('Cambios').appendRow([t, fecha_(t), hora_(t), placa, antes, ahora, n]);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var salida;
  try {
    var q = JSON.parse(e.postData.contents);
    var clave = ajuste_('clave');
    if (!clave || q.k !== clave) throw new Error('Enlace no válido');
    lock.waitLock(20000);
    var extra = accion_(q) || {};
    salida = estado_();
    Object.keys(extra).forEach(function (k) { salida[k] = extra[k]; });
  } catch (err) {
    salida = { error: String(err.message || err) };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(salida)).setMimeType(ContentService.MimeType.JSON);
}

function accion_(q) {
  if (q.op === 'leer') return;
  var placa = String(q.placa || '').toUpperCase();
  var catalogo = filas_('Volquetas');
  var i = catalogo.map(function (r) { return String(r[0]); }).indexOf(placa);
  var activa = i >= 0 && catalogo[i][2] !== 'no';
  var hoy = fecha_(Date.now());

  if (q.op === 'volqueta') {
    var vacio = q.m3 === '' || q.m3 === null || q.m3 === undefined;
    var m3 = vacio ? '' : Number(q.m3);
    if (!/^[A-Z]{3}\d{4}$/.test(placa)) throw new Error('La placa son 3 letras y 4 números');
    if (!vacio && !(m3 >= 1 && m3 <= 30)) throw new Error('Los m³ deben estar entre 1 y 30');
    if (q.nueva && activa) throw new Error('Esa placa ya está en el catálogo');
    var antes = activa ? catalogo[i][1] : '';
    if (vacio && antes !== '') throw new Error('Ya tiene m³: escribe el valor correcto');
    if (activa && !vacio && (antes === '' || Number(antes) !== m3)) aplicarM3_(placa, antes, m3);
    if (i < 0) hoja_('Volquetas').appendRow([placa, m3, 'si']);
    else hoja_('Volquetas').getRange(i + 2, 2, 1, 2).setValues([[m3, 'si']]);
  } else if (q.op === 'quitar') {
    if (filas_('Viajes').some(function (r) { return r[4] === placa; })) throw new Error('Ya tiene viajes: no se puede quitar');
    if (i >= 0) hoja_('Volquetas').getRange(i + 2, 3, 1, 1).setValues([['no']]);
  } else if (q.op === 'agregarHoy') {
    if (!activa) throw new Error('Esa placa no está en el catálogo');
    if (!filas_('Hoy').some(function (r) { return r[0] === 'd' + hoy && r[1] === placa; }))
      hoja_('Hoy').appendRow(['d' + hoy, placa]);
  } else if (q.op === 'salida') {
    var id = String(q.id || '');
    if (!/^[\w-]{8,40}$/.test(id)) throw new Error('Registro no válido');
    var viajes = filas_('Viajes');
    // Reintento del mismo toque: no se duplica
    if (viajes.some(function (r) { return r[0] === id; })) return { guardada: id };
    if (!activa) throw new Error('Esa placa no está en el catálogo');
    var t = Date.now() - Math.min(Math.max(Number(q.hace) || 0, 0), 3600000);
    var min = ajuste_('minutos_repetido') === '' ? 10 : Number(ajuste_('minutos_repetido'));
    var ultimo = 0;
    viajes.forEach(function (r) { if (r[4] === placa && !r[6]) ultimo = Math.max(ultimo, Number(r[3])); });
    if (!q.otro && ultimo && Math.abs(t - ultimo) < min * 60000) return { repetida: Math.floor(Math.abs(t - ultimo) / 60000) };
    hoja_('Viajes').appendRow([id, fecha_(t), hora_(t), t, placa, catalogo[i][1], '', '']);
    return { guardada: id };
  } else if (q.op === 'anular') {
    if (MOTIVOS.indexOf(q.motivo) < 0) throw new Error('Elige un motivo');
    var v = filas_('Viajes');
    for (var j = 0; j < v.length; j++) {
      if (v[j][0] !== q.id) continue;
      if (fecha_(Number(v[j][3])) !== hoy) throw new Error('Solo se anulan salidas de hoy');
      if (!v[j][6]) hoja_('Viajes').getRange(j + 2, 7, 1, 2).setValues([[Date.now(), q.motivo]]);
      return;
    }
    throw new Error('No se encontró la salida');
  } else {
    throw new Error('Acción desconocida');
  }
}
