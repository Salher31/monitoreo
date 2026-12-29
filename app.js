'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const lee = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

// El enlace trae la hoja (a) y la clave (k); nunca quedan en la página publicada
let cfg = new URLSearchParams(location.hash.slice(1));
if (cfg.get('a') && cfg.get('k')) guarda('cfg', location.hash.slice(1));
else cfg = new URLSearchParams(lee('cfg') || '');
const API = /^[\w-]+$/.test(cfg.get('a') || '') ? 'https://script.google.com/macros/s/' + cfg.get('a') + '/exec' : '';

let S = null, vista = 'Registrar', sub = 'registrar', tab = 'General', per = 'Hoy', desde = '', hasta = '', placaDet = '', filtro = '', ocupado = false, aviso = '';

let turno = 0, aplicado = 0;
async function api(op, datos) {
  const mio = ++turno;
  const c = new AbortController(), reloj = setTimeout(() => c.abort(), 25000);
  try {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ op, k: cfg.get('k') }, datos)), signal: c.signal });
    const j = await r.json();
    if (j.error) { const e = new Error(j.error); e.servidor = true; throw e; }
    // Una respuesta vieja nunca pisa una más nueva
    if (mio > aplicado) { aplicado = mio; S = j; S.recibido = Date.now(); guarda('estado', JSON.stringify(S)); }
    aviso = ''; return j;
  } finally { clearTimeout(reloj); }
}
const mensaje = e => e.servidor ? e.message : 'Sin conexión. Revisa la señal.';

/* ---------- utilidades ---------- */
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dt = f => new Date(f + 'T12:00:00');
const largo = f => { const d = dt(f); return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; };
const corto = f => { const d = dt(f); return d.getDate() + ' ' + MESES[d.getMonth()].slice(0, 3); };
const num = n => Math.round(n * 10) / 10;
const suma = v => num(v.reduce((a, x) => a + (x.m3 || 0), 0));
const sinM3 = v => v.filter(x => !x.m3);
const placasSinM3 = v => [...new Set(sinM3(v).map(x => x.p))];
const m3Txt = m => m ? m + ' m³' : 'sin m³';
// La hoja nueva (v2) admite m³ pendientes y aplica los cambios a todos los viajes
const v2 = () => S && S.v >= 2;
const viajesTxt = n => n + (n === 1 ? ' viaje' : ' viajes');
const validos = () => S.viajes.filter(x => !x.a);
const deHoy = () => S.viajes.filter(x => x.f === S.hoy);
const hhmm = () => new Date(S.ahora + (Date.now() - S.recibido)).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Tegucigalpa' });

function toast(t) { $('t').innerHTML = '<div class="toast">' + esc(t) + '</div>'; clearTimeout(toast.r); toast.r = setTimeout(() => $('t').innerHTML = '', 4000); }
function modal(html, arriba) { $('ov').innerHTML = '<div class="ov' + (arriba ? ' arriba' : '') + '"><div class="m">' + html + '</div></div>'; }
function cerrar() { $('ov').innerHTML = ''; }
const quien = (p, h, m3) => '<div class="plate">' + esc(p) + '</div><p style="margin:7px 0 10px">' + h + ' · ' + m3Txt(m3) + '</p>';

/* ---------- pantallas ---------- */
function pinta() {
  $('nav').innerHTML = ['Catálogo', 'Registrar', 'Reporte'].map(n => `<button class="${n === vista ? 'a' : ''}" data-ir="${n}">${n}</button>`).join('');
  const marca = '<div class="brand">SYNEXA</div>' + (aviso ? '<div class="al">' + esc(aviso) + '</div>' : '');
  if (!S) { $('v').innerHTML = marca + (aviso ? '<button class="btn" data-ac="recargar">Reintentar</button>' : '<p class="sub">Cargando…</p>'); return; }
  $('v').innerHTML = marca + (vista === 'Catálogo' ? catalogo() : vista === 'Reporte' ? reporte() : sub === 'salidas' ? salidas() : registrar());
}
function catalogo() {
  return '<h1>Catálogo de volquetas</h1><div class="sub">Placa y metros cúbicos por viaje</div>' +
    S.volquetas.map(x => `<button class="row ${x.m3 ? 'si' : 'no'}" data-ac="editar" data-p="${esc(x.placa)}">${esc(x.placa)}<small class="${x.m3 ? 'ok' : 'mal'}">${x.m3 ? '✓ ' + x.m3 + ' m³' : 'Falta m³'}</small></button>`).join('') +
    '<button class="btn" data-ac="nueva">+ Nueva volqueta</button>';
}
function hoyPlacas() {
  return [...new Set(S.enHoy.concat(deHoy().map(x => x.p)))];
}
function botones() {
  const v = deHoy().filter(x => !x.a);
  return hoyPlacas().filter(p => p.slice(3).includes(filtro) || p.includes(filtro))
    .map(p => {
      const c = S.volquetas.find(q => q.placa === p), falta = c && !c.m3;
      return `<button class="p ${falta ? 'no' : ''}" data-ac="marcar" data-p="${esc(p)}"><b>${esc(p)}</b><span>${viajesTxt(v.filter(x => x.p === p).length)}</span>${falta ? '<span class="mal">Falta m³</span>' : ''}</button>`;
    }).join('') +
    '<button class="add" data-ac="agregar">+ Agregar a hoy</button>';
}
function registrar() {
  const v = deHoy().filter(x => !x.a), hay = hoyPlacas().length, total = deHoy().length;
  return `<h1>Registrar salidas</h1><div class="sub">${largo(S.hoy)}</div><div class="card"><div class="big">${viajesTxt(v.length)}</div>${suma(v)} m³${sinM3(v).length ? ` <span class="mal">+ ${viajesTxt(sinM3(v).length)} sin m³</span>` : ''}</div>` +
    (total ? `<button class="sec" data-ac="salidas">Salidas de hoy (${v.length}) ›</button>` : '') +
    (hay ? `<input class="in" id="filtro" inputmode="numeric" placeholder="Buscar por últimos dígitos" value="${esc(filtro)}">` : '') +
    (hay ? `<div class="g" id="g">${botones()}</div>` : '<button class="add" data-ac="agregar">+ Agregar a hoy</button>');
}
function salidas() {
  const l = deHoy().sort((a, b) => b.t - a.t);
  const falta = p => { const c = S.volquetas.find(q => q.placa === p); return !!c && !c.m3; };
  return '<button class="volver" data-ac="volver">‹ Volver a Registrar salidas</button><h1>Salidas de hoy</h1><div class="sub">Toca una solo si está mal</div>' +
    l.map(x => `<button class="row ${x.a ? 'x' : falta(x.p) ? 'no' : ''}" ${x.a ? 'disabled' : `data-ac="anular" data-id="${esc(x.id)}"`}><div><b>${esc(x.p)}</b>${x.a ? `<br><small>Anulada ${x.a} · ${esc(x.motivo)}</small>` : falta(x.p) ? '<br><small class="mal">Falta m³</small>' : ''}</div><span class="h">${x.h}</span></button>`).join('');
}

/* ---------- reporte ---------- */
function periodo(todos) {
  return todos.filter(x => per === 'Hoy' ? x.f === S.hoy : per === 'Rango' ? x.f >= desde && x.f <= hasta : true);
}
const periodoTxt = () => per === 'Hoy' ? largo(S.hoy) : per === 'Rango' ? corto(desde) + ' al ' + corto(hasta) : 'Toda la obra';
function porPlaca(v) {
  return [...new Set(v.map(x => x.p))].map(p => {
    const l = v.filter(x => x.p === p).sort((a, b) => a.t - b.t), vueltas = [];
    l.forEach((x, i) => { if (i && l[i - 1].f === x.f) vueltas.push(Math.round((x.t - l[i - 1].t) / 60000)); });
    return { p, l, n: l.length, m3: suma(l), rap: vueltas.length ? Math.min(...vueltas) + ' min' : '—', len: vueltas.length ? Math.max(...vueltas) + ' min' : '—' };
  }).sort((a, b) => b.n - a.n);
}
// Hallazgo → posible causa → impacto → qué hacer; solo con lo que muestran los datos
function hallazgo(v) {
  const t = porPlaca(v);
  if (!v.length) return ['Sin viajes en este período'];
  if (t.length < 2) return ['Solo hay una volqueta con viajes: no hay contra qué comparar'];
  const max = t[0].n, min = t[t.length - 1].n, bajas = t.filter(x => x.n === min);
  if (max >= 2 && min <= max / 2) return [
    bajas.length === 1 ? `${bajas[0].p} lleva ${viajesTxt(min)}; la que más, ${max}` : `${bajas.length} volquetas llevan ${viajesTxt(min)}; la que más, ${max}`,
    bajas.length === 1 ? 'Posible causa: entró tarde, falló o faltó marcarla.' : 'Posible causa: entraron tarde, fallaron o faltó marcarlas.',
    sinM3(v).length ? 'Impacto: m³ sin calcular hasta completar los datos.' : (bajas.length === 1 ? 'Impacto: aporta ' : 'Impacto: aportan ') + `${num(bajas.reduce((a, x) => a + x.m3, 0))} de ${suma(v)} m³.`,
    'Qué hacer: confirmar con ' + (bajas.length === 1 ? 'el conductor.' : 'los conductores.')];
  return [min === max ? `Van parejas: ${viajesTxt(min)} cada una` : `Van parejas: entre ${min} y ${max} viajes por volqueta`];
}
function dias(v) {
  return [...new Set(v.map(x => x.f))].sort().map(f => { const d = v.filter(x => x.f === f); return [corto(f), d.length, suma(d) + (sinM3(d).length ? '*' : '')]; });
}
const tabla = (h, filas, total) => '<div class="card"><table><tr>' + h.map(x => `<th>${x}</th>`).join('') + '</tr>' +
  filas.map(f => '<tr>' + f.map(x => `<td>${esc(x)}</td>`).join('') + '</tr>').join('') +
  (total ? '<tr class="tot">' + total.map(x => `<td>${x}</td>`).join('') + '</tr>' : '') + '</table></div>';
const filtros = (ops, sel, ac) => '<div class="f">' + ops.map(o => `<button class="c ${o === sel ? 'sel' : ''}" data-ac="${ac}" data-p="${o}">${o}</button>`).join('') + '</div>';

function reporte() {
  const v = periodo(validos()), t = porPlaca(v);
  let h = `<h1>Reporte</h1><div class="sub">${periodoTxt()}</div>` + filtros(['General', 'Detalle'], tab, 'tab');
  if (tab === 'General') {
    const hz = hallazgo(v), d = dias(per === 'Hoy' ? validos() : v), dv = per === 'Hoy' ? validos() : v;
    h += filtros(['Hoy', 'Rango', 'Toda la obra'], per, 'per');
    if (per === 'Rango') h += `<div class="f"><input class="in" type="date" id="desde" value="${desde}"><input class="in" type="date" id="hasta" value="${hasta}"></div>`;
    h += `<div class="card"><div class="big">${suma(v)} m³</div>${viajesTxt(v.length)} · ${t.length} ${t.length === 1 ? 'volqueta' : 'volquetas'}${sinM3(v).length ? `<br><span class="mal">Total incompleto: ${viajesTxt(sinM3(v).length)} sin m³</span>` : ''}</div>` +
      (t.length ? '<div class="card"><table><tr><th>Placa</th><th>Viajes</th><th>m³</th></tr>' + t.map(x => {
        const falta = sinM3(x.l).length;
        return `<tr><td class="${falta ? 'mal' : 'ok'}">● ${esc(x.p)}</td><td>${x.n}</td><td>${falta ? '<span class="mal">Falta</span>' : x.m3}</td></tr>`;
      }).join('') + '</table></div>' : '') +
      '<div class="al"><b>' + esc(hz[0]) + '</b>' + hz.slice(1).map(x => '<br>' + esc(x)).join('') + '</div>' +
      tabla(['Día', 'Viajes', 'm³'], d, [per === 'Rango' ? 'Total' : 'Obra', dv.length, suma(dv) + (sinM3(dv).length ? '*' : '')]) +
      descarga(v);
  } else {
    if (!t.some(x => x.p === placaDet)) placaDet = t.length ? t[0].p : '';
    const sel = t.find(x => x.p === placaDet), anul = periodo(S.viajes).filter(x => x.a);
    h += tabla(['Placa', 'Viajes', 'm³', 'Rápida', 'Lenta'], t.map(x => [x.p, x.n, sinM3(x.l).length ? 'Falta' : x.m3, x.rap, x.len]), ['Total', v.length, suma(v) + (sinM3(v).length ? '*' : ''), '', '']);
    if (sel) {
      h += '<select class="in" id="placa">' + t.map(x => `<option value="${esc(x.p)}" ${x.p === placaDet ? 'selected' : ''}>Placa: ${esc(x.p)}</option>`).join('') + '</select>';
      const varios = new Set(sel.l.map(x => x.f)).size > 1;
      h += tabla(['Viaje', varios ? 'Día y hora' : 'Hora', 'Vuelta'], sel.l.map((x, i) => [i + 1, (varios ? corto(x.f) + ' ' : '') + x.h, i && sel.l[i - 1].f === x.f ? Math.round((x.t - sel.l[i - 1].t) / 60000) + ' min' : '—']));
    }
    h += `<div class="card"><b>Anuladas: ${anul.length}</b>` + anul.map(x => `<br><small>${per === 'Hoy' ? '' : corto(x.f) + ' · '}${esc(x.p)} ${x.h} · ${esc(x.motivo)}</small>`).join('') + '</div>';
    const cam = periodo(S.cambios || []);
    if (cam.length) h += `<div class="card"><b>Cambios de m³: ${cam.length}</b>` + cam.map(c => `<br><small>${corto(c.f)} ${c.h} · ${esc(c.p)}: ${c.antes || 'sin dato'} → ${c.ahora} m³ (${viajesTxt(c.n)})</small>`).join('') + '</div>';
    if (sinM3(v).length) h += descarga(v);
  }
  return h;
}
// Con m³ pendientes el reporte se ve, pero no se descarga
function descarga(v) {
  const faltan = placasSinM3(v);
  if (!faltan.length) return '<button class="btn" data-ac="compartir">Compartir PDF o Excel</button>';
  return '<button class="btn" disabled>Descarga bloqueada: falta m³</button>' +
    '<div class="al r" style="margin-top:10px"><b class="mal">Falta m³ en: ' + faltan.map(esc).join(', ') + '</b><br>Complétalo en el Catálogo.</div>';
}
function datosReporte() {
  const v = periodo(validos()).sort((a, b) => a.t - b.t);
  return {
    titulo: 'SYNEXA · Monitoreo Logístico', periodo: periodoTxt(),
    hojas: [
      ['Resumen', [['Período', periodoTxt()], ['Viajes', v.length], ['m³', suma(v)], [], ...hallazgo(v).map(x => [x]), [], ['Día', 'Viajes', 'm³'], ...dias(v)]],
      ['Por volqueta', [['Placa', 'Viajes', 'm³', 'Rápida', 'Lenta'], ...porPlaca(v).map(x => [x.p, x.n, x.m3, x.rap, x.len])]],
      ['Salidas', [['Fecha', 'Hora', 'Placa', 'm³'], ...v.map(x => [x.f, x.h, x.p, x.m3])]],
      ['Anuladas', [['Fecha', 'Hora', 'Placa', 'Anulada', 'Motivo'], ...periodo(S.viajes).filter(x => x.a).map(x => [x.f, x.h, x.p, x.a, x.motivo])]],
      ['Cambios', [['Fecha', 'Hora', 'Placa', 'Antes', 'Ahora', 'Viajes'], ...periodo(S.cambios || []).map(c => [c.f, c.h, c.p, c.antes || 'sin dato', c.ahora, c.n])]]
    ]
  };
}

/* ---------- acciones ---------- */
function formVolqueta(placa, editar) {
  const x = S.volquetas.find(q => q.placa === placa);
  const conViajes = S.viajes.some(q => q.p === placa), n = S.viajes.filter(q => q.p === placa && !q.a).length;
  const completar = editar && x && !x.m3;
  const nota = !editar ? (v2() ? '<div class="al r" id="aviso-m3">Puedes guardarla sin m³ y registrar viajes. <b>No podrás descargar el reporte</b> hasta completarlo.</div>' : '')
    : !v2() ? '<p class="sub">El cambio vale para los próximos viajes</p>'
    : completar ? `<div class="al">${n ? `Se aplicará a <b>${viajesTxt(n)} ya registrado${n === 1 ? '' : 's'}</b> y a los próximos.` : 'Aún no tiene viajes. Valdrá para los próximos.'}</div>`
    : n ? `<div class="al">Cambiarlo corrige también <b>${viajesTxt(n)} ya registrado${n === 1 ? '' : 's'}</b>.</div>` : '';
  modal(`<p><b>${completar ? 'Completar m³' : editar ? 'Editar volqueta' : 'Nueva volqueta'}</b></p>${completar ? `<p class="plate">${esc(placa)}</p>` : ''}<br>
    <input class="in" id="np" ${completar ? 'type="hidden"' : ''} placeholder="Placa (ABC1234)" autocapitalize="characters" autocomplete="off" maxlength="7" value="${esc(placa || '')}" ${editar ? 'readonly' : ''}>
    <input class="in" id="nm" inputmode="decimal" placeholder="${!editar && v2() ? 'm³ por viaje (si ya lo sabes)' : 'm³ por viaje'}" value="${x && x.m3 ? x.m3 : ''}">
    ${nota}<p class="sub" id="err"></p>
    <button class="btn" id="ok-m3" data-ac="guardarVolqueta" data-nueva="${editar ? '' : '1'}" ${completar ? 'disabled' : ''}>${!editar && v2() ? 'Guardar sin m³' : 'Guardar'}</button>
    ${editar && !conViajes ? `<button class="lnk" data-ac="quitar" data-p="${esc(placa)}">Quitar del catálogo</button>` : ''}
    <button class="lnk" data-ac="cerrar">Cancelar</button>`, true);
}
function buscador() {
  modal('<input class="in" id="q" inputmode="numeric" placeholder="Últimos dígitos" autocomplete="off"><div id="res"></div><button class="lnk" data-ac="cerrar">Cancelar</button>', true);
  resultados(''); $('q').focus();
}
function resultados(q) {
  const ya = hoyPlacas(), l = S.volquetas.filter(x => !ya.includes(x.placa) && x.placa.includes(q));
  $('res').innerHTML = l.map(x => `<button class="row" data-ac="elegir" data-p="${esc(x.placa)}">${esc(x.placa)}<span>+</span></button>`).join('') ||
    (S.volquetas.some(x => x.placa.includes(q) && q) ? '<p class="sub">Ya está en hoy</p>' : '<p class="sub">No está en el catálogo</p><button class="btn" data-ac="nueva">Crear nueva</button>');
}
function confirmar(p) {
  const x = S.volquetas.find(q => q.placa === p);
  if (!x) return toast('Esa placa ya no está en el catálogo');
  const toque = Date.now(), id = (toque.toString(36) + Math.random().toString(36).slice(2, 10));
  const envio = { placa: p, id, toque, hora: hhmm(), m3: x.m3, otro: false };
  const ult = Math.max(0, ...validos().filter(v => v.p === p).map(v => v.t));
  const hace = (S.ahora + (toque - S.recibido) - ult) / 60000;
  confirmar.envio = envio;
  if (ult && hace < S.minutos) avisoRepetida(Math.max(0, Math.floor(hace)));
  else modal('<p>Se va a registrar la salida de</p>' + quien(p, envio.hora, x.m3) + '<button class="btn" data-ac="enviar">Aceptar</button><button class="lnk" data-ac="cerrar">Cancelar</button>');
}
function avisoRepetida(min) {
  const e = confirmar.envio;
  modal(quien(e.placa, e.hora, e.m3) + `<div class="al">Ya la marcaste hace ${min} ${min === 1 ? 'minuto' : 'minutos'}. ¿Es otro viaje?</div><button class="btn" data-ac="cerrar">Cancelar</button><button class="lnk" data-ac="otro">Sí, es otro viaje</button>`);
}
async function enviar() {
  const e = confirmar.envio;
  modal(quien(e.placa, e.hora, e.m3) + '<button class="btn" disabled>Guardando…</button>');
  try {
    const r = await con(() => api('salida', { placa: e.placa, id: e.id, otro: e.otro, hace: Date.now() - e.toque }));
    if (r.repetida !== undefined) return avisoRepetida(r.repetida);
    cerrar(); filtro = ''; pinta(); toast('✓ Guardada: ' + e.placa + ', ' + (S.viajes.find(v => v.id === e.id) || e).h);
  } catch (err) {
    modal(quien(e.placa, e.hora, e.m3) + `<div class="al"><b>No se ha confirmado que se guardó.</b><br>${esc(mensaje(err))}</div><button class="btn" data-ac="enviar">Reintentar</button><button class="lnk" data-ac="descartar">Cerrar</button>`);
  }
}
async function con(f) {
  ocupado = true;
  try { return await f(); }
  finally { ocupado = false; }
}
async function hacer(op, datos, luego) {
  if (ocupado) return;
  try { await con(() => api(op, datos)); cerrar(); if (luego) luego(); pinta(); }
  catch (e) { if ($('err')) $('err').textContent = mensaje(e); else toast(mensaje(e)); }
}
async function recargar() {
  if (ocupado || !API) return;
  try { await api('leer'); } catch (e) { aviso = mensaje(e) + (S ? ' Ves los últimos datos cargados.' : ''); }
  // No repinta mientras hay una ventana abierta o se está escribiendo
  if (!$('ov').innerHTML && !(document.activeElement && /INPUT|SELECT/.test(document.activeElement.tagName))) pinta();
}

let anulando = '', motivo = '', porConfirmar = null;
function ventanaAnular() {
  const x = S.viajes.find(v => v.id === anulando);
  modal('<p>Anular salida</p>' + quien(x.p, x.h, x.m3) +
    ['Toqué por error', 'No salió', 'Era otra placa'].map(m => `<button class="row ${m === motivo ? 'on' : ''}" data-ac="motivo" data-p="${m}">${m}</button>`).join('') +
    '<button class="btn rojo" data-ac="anularYa">Anular</button><button class="lnk" data-ac="cerrar">Cancelar</button>');
}

const ACC = {
  salidas: () => { sub = 'salidas'; pinta(); scrollTo(0, 0); },
  volver: () => { sub = 'registrar'; pinta(); },
  agregar: buscador,
  elegir: d => hacer('agregarHoy', { placa: d.p }, () => filtro = ''),
  marcar: d => { if (!ocupado) confirmar(d.p); else toast('Espera un momento…'); },
  enviar, otro: () => { confirmar.envio.otro = true; enviar(); },
  descartar: () => { cerrar(); recargar(); },
  cerrar,
  anular: d => { anulando = d.id; motivo = 'Toqué por error'; ventanaAnular(); },
  motivo: d => { motivo = d.p; ventanaAnular(); },
  anularYa: () => hacer('anular', { id: anulando, motivo }),
  nueva: () => formVolqueta($('q') && /^[A-Z]{3}\d{4}$/.test($('q').value.toUpperCase()) ? $('q').value.toUpperCase() : '', false),
  editar: d => formVolqueta(d.p, true),
  guardarVolqueta: d => {
    const placa = $('np').value.toUpperCase().replace(/[^A-Z0-9]/g, ''), texto = $('nm').value.trim(), m3 = Number(texto.replace(',', '.'));
    const x = S.volquetas.find(q => q.placa === placa);
    const vacio = !texto && v2() && (d.nueva || (x && !x.m3));
    if (!/^[A-Z]{3}\d{4}$/.test(placa)) return $('err').textContent = 'La placa son 3 letras y 4 números';
    if (!vacio && !(m3 >= 1 && m3 <= 30)) return $('err').textContent = 'Los m³ deben estar entre 1 y 30';
    const v = S.viajes.filter(q => q.p === placa && !q.a);
    // Cambiar un dato que ya estaba mueve totales: se confirma antes
    if (v2() && !d.nueva && x && x.m3 && m3 !== x.m3 && v.length) {
      porConfirmar = { placa, m3, nueva: false };
      return modal(`<p><b>Confirmar cambio</b></p><p class="plate">${esc(placa)}</p><p style="margin:7px 0 10px">${x.m3} m³ → <b>${m3} m³</b></p>
        <div class="al">Cambia <b>${viajesTxt(v.length)} ya registrado${v.length === 1 ? '' : 's'}</b>: de ${suma(v)} a ${num(v.length * m3)} m³.</div>
        <button class="btn" data-ac="confirmarM3">Sí, corregir</button><button class="lnk" data-ac="cerrar">Cancelar</button><p class="sub" id="err"></p>`);
    }
    hacer('volqueta', { placa, m3: vacio ? '' : m3, nueva: !!d.nueva });
  },
  confirmarM3: () => hacer('volqueta', porConfirmar),
  quitar: d => hacer('quitar', { placa: d.p }),
  tab: d => { tab = d.p; pinta(); },
  per: d => { per = d.p; desde = desde || S.hoy; hasta = hasta || S.hoy; pinta(); },
  compartir: () => modal('<p><b>Compartir reporte</b></p><p class="sub">' + periodoTxt() + '</p><button class="btn" data-ac="pdf">PDF</button><button class="btn" data-ac="excel">Excel</button><button class="lnk" data-ac="cerrar">Cancelar</button>'),
  pdf: () => entregar(hacerPDF(datosReporte()), 'pdf'),
  excel: () => entregar(hacerXLSX(datosReporte()), 'xlsx'),
  recargar: () => { aviso = ''; pinta(); recargar(); }
};
function entregar(blob, ext) {
  const nombre = 'Monitoreo ' + S.hoy + '.' + ext, f = new File([blob], nombre, { type: blob.type });
  cerrar();
  const bajar = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
    toast('Descargado: ' + nombre);
  };
  // Hay navegadores que no dejan compartir Excel: en ese caso se descarga
  if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(e => { if (e.name !== 'AbortError') bajar(); });
  bajar();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ir) { vista = b.dataset.ir; sub = 'registrar'; pinta(); scrollTo(0, 0); recargar(); }
  else if (b.dataset.ac) ACC[b.dataset.ac](b.dataset);
});
document.addEventListener('input', e => {
  if (e.target.id === 'filtro') { filtro = e.target.value.toUpperCase().trim(); $('g').innerHTML = botones(); }
  if (e.target.id === 'q') resultados(e.target.value.toUpperCase().trim());
  if (e.target.id === 'nm' && v2()) {
    const hay = !!e.target.value.trim(), b = $('ok-m3');
    if (b.dataset.nueva) { b.textContent = hay ? 'Guardar' : 'Guardar sin m³'; $('aviso-m3').style.display = hay ? 'none' : ''; }
    else { const x = S.volquetas.find(q => q.placa === $('np').value); b.disabled = !hay && !!x && !x.m3; }
  }
});
document.addEventListener('change', e => {
  const id = e.target.id;
  if (id === 'desde') desde = e.target.value || S.hoy;
  else if (id === 'hasta') hasta = e.target.value || S.hoy;
  else if (id === 'placa') placaDet = e.target.value;
  else return;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  pinta();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) recargar(); });
setInterval(() => { if (!document.hidden) recargar(); }, 60000);

/* ---------- arranque ---------- */
setTimeout(() => $('inicio').remove(), 1200);
try { S = JSON.parse(lee('estado')); } catch (e) {}
if (!API) { S = null; aviso = 'Abre la app con el enlace completo que sale de la hoja de Google.'; }
pinta(); recargar();
