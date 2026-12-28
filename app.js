/* ============================================================
   Rutinas del Bebé — lógica de la app (Vanilla JS + Supabase)
   ============================================================ */

// Credenciales de Supabase: vienen de config.js (window.ENV).
// Local: copia config.example.js como config.js. GitHub Pages: se genera
// en el workflow de Actions desde los Secrets SUPABASE_URL / SUPABASE_ANON_KEY.
const ENV = window.ENV || {};
const configurado = ENV.SUPABASE_URL && !ENV.SUPABASE_URL.includes('TU-PROYECTO');

const db = supabase.createClient(
  configurado ? ENV.SUPABASE_URL : 'https://iseevvlfdjdsrxtxicvu.supabase.co',
  ENV.SUPABASE_ANON_KEY || 'sb_publishable_vAGgN8aMen8mk6NRU1qSwQ_McgBI603'
);
window.db = db;

// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const G_POR_ML = 4.3 / 30; // gramos de fórmula por cada ml (4,3 g cada 30 ml)
const dtLocal = (d) => `${dayKey(d)}T${fmtTime(d)}`; // valor para inputs datetime-local

const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const fmtTime = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

function fmtDur(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtDayLabel(key) {
  const hoy = dayKey(new Date());
  const ayer = dayKey(new Date(Date.now() - 86400000));
  const d = new Date(key + 'T12:00');
  const fecha = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'short' });
  if (key === hoy) return `Hoy · ${fecha}`;
  if (key === ayer) return `Ayer · ${fecha}`;
  return fecha.charAt(0).toUpperCase() + fecha.slice(1);
}

function groupByDay(rows, field) {
  const map = new Map();
  for (const r of rows || []) {
    const raw = r[field];
    if (!raw) continue;
    const k = (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw))
      ? raw
      : dayKey(new Date(raw));
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
}

// ---------- Agrupación semanal y mensual del historial ----------
const mesActualKey = () => dayKey(new Date()).slice(0, 7);
const mesKeyDe = (dk) => dk.slice(0, 7);

function fmtMesLabel(mk) {
  const d = new Date(`${mk}-01T12:00`);
  const txt = d.toLocaleDateString('es', { month: 'long', year: 'numeric' });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function semanaDelMes(dayK) {
  const d = new Date(`${dayK}T12:00`);
  const dia = d.getDate();
  return Math.floor((dia - 1) / 7) + 1; // 1..5
}

function semanaLabel(mesKey, semNum) {
  const [y, m] = mesKey.split('-').map(Number);
  const diasEnMes = new Date(y, m, 0).getDate();
  const dIni = (semNum - 1) * 7 + 1;
  const dFin = Math.min(diasEnMes, semNum * 7);
  const dObj = new Date(y, m - 1, dIni, 12, 0);
  const mesTxt = dObj.toLocaleDateString('es', { month: 'short' });
  return `Semana ${semNum} · ${dIni} al ${dFin} de ${mesTxt}`;
}

// Agrupa días ordenados descendentemente en Meses y Semanas del Mes
function agruparPorMesYSemana(diasOrdenados) {
  const actualMes = mesActualKey();
  const hoyK = dayKey(new Date());
  const hoySemNum = semanaDelMes(hoyK);
  const hoySemKey = `${actualMes}-s${hoySemNum}`;

  const meses = [];
  for (const [dk, payload] of diasOrdenados) {
    const mk = mesKeyDe(dk);
    let grupoMes = meses[meses.length - 1];
    if (!grupoMes || grupoMes.mes !== mk) {
      grupoMes = { mes: mk, actual: mk === actualMes, semanas: [] };
      meses.push(grupoMes);
    }

    const semNum = semanaDelMes(dk);
    const semKey = `${mk}-s${semNum}`;
    let grupoSem = grupoMes.semanas[grupoMes.semanas.length - 1];
    if (!grupoSem || grupoSem.key !== semKey) {
      grupoSem = {
        key: semKey,
        num: semNum,
        mes: mk,
        label: semanaLabel(mk, semNum),
        actual: semKey === hoySemKey,
        dias: [],
      };
      grupoMes.semanas.push(grupoSem);
    }
    grupoSem.dias.push([dk, payload]);
  }
  return meses;
}

function toISO(fecha, hora) {
  return new Date(`${fecha}T${hora}`).toISOString();
}

function esErrorPausaSupabase(err) {
  if (!err) return false;
  const str = typeof err === 'string' ? err : `${err.message || ''} ${err.code || ''} ${err.details || ''}`;
  return /schema cache|PGRST002|service unavailable/i.test(str);
}

const MENSAJE_PAUSA_SUPABASE = '⚠️ Base de datos pausada en Supabase por inactividad. Ingresa al panel de Supabase y pulsa "Restore Project" para reactivarla.';

let toastTimer;
function toast(msg, isError = false) {
  const t = $('toast');
  if (esErrorPausaSupabase(msg)) {
    msg = MENSAJE_PAUSA_SUPABASE;
    isError = true;
  }
  t.textContent = msg;
  t.classList.toggle('error', isError);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), typeof msg === 'string' && msg.includes('Supabase') ? 9000 : 3200);
}

// Inputs de fecha/hora sincronizados automáticamente con la hora actual
// (si el usuario los modifica manualmente, se respeta su selección hasta guardar o pulsar "Ahora")
const INPUTS_HORA_AUTO = [
  'suenoFecha', 'suenoInicio', 'suenoFin',
  'panFechaHora', 'lecheFechaHora',
  'vitTipoFecha', 'vitTipoHora', 'vitTipoRecInicio',
  'comidaFecha', 'comidaHora',
];

function aplicarValorHoraActual(id, now) {
  const el = $(id);
  if (!el) return;
  const f = dayKey(now), h = fmtTime(now);
  if (el.type === 'datetime-local') el.value = dtLocal(now);
  else if (el.type === 'time') el.value = h;
  else if (el.type === 'date') el.value = f;
}

function setNowDefaults(forzar = true) {
  const now = new Date();
  for (const id of INPUTS_HORA_AUTO) {
    const el = $(id);
    if (!el) continue;
    if (!forzar && (el.dataset.manual === '1' || document.activeElement === el)) continue;
    aplicarValorHoraActual(id, now);
    if (forzar) el.dataset.manual = '';
  }
}

function sincronizarHorasActuales() {
  setNowDefaults(false);
}

// Registrar edición manual de inputs de fecha/hora para no sobrescribir fechas pasadas elegidas a propósito
document.addEventListener('change', (e) => {
  if (e.isTrusted && e.target?.id && INPUTS_HORA_AUTO.includes(e.target.id)) {
    e.target.dataset.manual = '1';
  }
});
document.addEventListener('input', (e) => {
  if (e.isTrusted && e.target?.id && INPUTS_HORA_AUTO.includes(e.target.id)) {
    e.target.dataset.manual = '1';
  }
});

// Obtiene la fecha/hora exacta para guardar:
// si el usuario NO tocó el campo manualmente, usa siempre la hora actual del instante del guardado
function obtenerFechaHoraRegistro(inputId) {
  const el = $(inputId);
  if (el && el.dataset.manual === '1' && el.value) {
    const parsed = new Date(el.value);
    if (!isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const now = new Date();
  if (el) {
    el.value = dtLocal(now);
    el.dataset.manual = '';
  }
  return now.toISOString();
}

function obtenerFechaYHoraRegistro(fechaId, horaId) {
  const fEl = $(fechaId), hEl = $(horaId);
  const now = new Date();
  const fManual = Boolean(fEl && fEl.dataset.manual === '1' && fEl.value);
  const hManual = Boolean(hEl && hEl.dataset.manual === '1' && hEl.value);
  const fecha = fManual ? fEl.value : dayKey(now);
  const hora = hManual ? hEl.value : fmtTime(now);
  if (fEl && !fManual) fEl.value = fecha;
  if (hEl && !hManual) hEl.value = hora;
  return { fecha, hora, fechaManual: fManual, horaManual: hManual };
}

// ---------- Estado ----------
const cache = {
  tomas: null,
  vitaminas: null,
  panales: null,
  sueno: null,
  vitaminas_tipos: null,
  vitaminas_tipos_log: null,
  miembros: null,
  bitacora: null,
  juegos: null,
};

let bebe = null;
let miRol = null;
let usuario = null;
let currentTab = 'stats';
let statsDirty = true;
let appStarted = false;

// ---------- Datos ----------
const ORDEN = {
  sueno: 'inicio',
  vitaminas_tipos: 'id',
  vitaminas_tipos_log: 'fecha',
  miembros: 'created_at',
  bitacora: 'fecha',
  juegos: 'fecha',
};

async function loadData(tabla) {
  if (!bebe?.id) return;
  const col = ORDEN[tabla] || 'fecha_hora';
  const { data, error } = await db
    .from(tabla)
    .select('*')
    .eq('bebe_id', bebe.id)
    .order(col, { ascending: false })
    .limit(500);
  if (error) toast(`Error cargando ${tabla}: ${error.message}`, true);
  else cache[tabla] = data || [];
}

async function loadAll() {
  await Promise.all(['tomas', 'vitaminas', 'panales', 'sueno', 'vitaminas_tipos', 'vitaminas_tipos_log', 'miembros', 'bitacora', 'juegos'].map(loadData));
  statsDirty = true;
}

async function insertar(tabla, valores) {
  valores.bebe_id = bebe.id;
  const { error } = await db.from(tabla).insert(valores);
  if (error) { toast(`Error al guardar: ${error.message}`, true); return false; }
  await loadData(tabla);
  statsDirty = true;
  toast('Registro guardado ✓');
  if (typeof window.enviarNotificacionWhatsApp === 'function' && tieneWspYAlertasDesbloqueado()) {
    window.enviarNotificacionWhatsApp(tabla, valores, { bebe, miRol });
  }
  if (typeof actualizarAlertasYBadge === 'function') {
    await actualizarAlertasYBadge();
  }
  return true;
}

async function eliminar(tabla, id) {
  if (!confirm('¿Eliminar este registro?')) return;
  if (tabla === 'vitamina_rec_log') {
    const [vitIdStr, recId] = String(id).split('::');
    const v = (cache.vitaminas_tipos || []).find((x) => String(x.id) === vitIdStr);
    if (!v) return;
    const meta = obtenerMetaVitamina(v);
    const filtradas = (meta.tomas_rec || []).filter((t) => String(t.id) !== String(recId));
    await guardarVitaminaMetaItem(v.id, v.nombre, { ...meta, tomas_rec: filtradas });
    statsDirty = true;
    toast('Toma recurrente eliminada ✓');
    renderTab(currentTab);
    return;
  }
  const { error } = await db.from(tabla).delete().eq('id', id);
  if (error) { toast(`Error al eliminar: ${error.message}`, true); return; }
  if (tabla === 'panales') {
    await guardarBristolEnMapa(id, null);
  }
  await loadData(tabla);
  statsDirty = true;
  if (typeof actualizarAlertasYBadge === 'function') {
    await actualizarAlertasYBadge();
  }
  renderTab(currentTab);
}

// Delegación de clicks para botones ✏️/🗑
document.addEventListener('click', (e) => {
  const del = e.target.closest('.del-btn');
  if (del) {
    e.preventDefault();
    e.stopPropagation();
    eliminar(del.dataset.tabla, del.dataset.id);
    return;
  }
  const ed = e.target.closest('.edit-btn');
  if (ed) {
    e.preventDefault();
    e.stopPropagation();
    if (ed.dataset.tabla === 'juegos') cargarJuego(ed.dataset.id);
    else abrirEdicion(ed.dataset.tabla, ed.dataset.id);
  }
});

// ---------- Render de tablas con colapso por Semana y Mes ----------
function tablaHTML(headers, grupos, filaFn, subtotalFn, subtotalMesFn) {
  if (!grupos.size) return '<p class="empty-msg">Sin registros todavía</p>';
  const cols = headers.length + 1;
  const hoy = dayKey(new Date());
  const meses = agruparPorMesYSemana([...grupos.entries()]);
  let html = `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}<th class="acciones-th"></th></tr></thead><tbody>`;

  for (const grupoMes of meses) {
    if (grupoMes.actual) {
      // Mes actual: se muestran directamente sus semanas
      for (const sem of grupoMes.semanas) {
        const semAbierta = sem.actual;
        html += `<tr class="week-row week-toggle${semAbierta ? ' abierto' : ''}" data-week="${sem.key}"><td colspan="${cols}"><div class="row-header-wrap"><span><span class="caret">${semAbierta ? '▾' : '▸'}</span> <strong>${sem.label}</strong></span></div></td></tr>`;
        for (const [key, rows] of sem.dias) {
          const diaAbierto = semAbierta && key === hoy;
          const subtotal = subtotalFn ? `<span class="subtotal-badge">${subtotalFn(rows)}</span>` : '';
          html += `<tr class="day-row day-toggle w-${sem.key}${semAbierta ? '' : ' hidden'}${diaAbierto ? ' abierto' : ''}" data-day="${key}"><td colspan="${cols}"><div class="row-header-wrap"><span><span class="caret">${diaAbierto ? '▾' : '▸'}</span> ${fmtDayLabel(key)}</span>${subtotal}</div></td></tr>`;
          html += rows.map(filaFn).map((tr) => tr.replace('<tr>', `<tr class="drow d-${key} w-${sem.key}${diaAbierto ? '' : ' hidden'}">`)).join('');
        }
      }
    } else {
      // Mes completado: colapsado en un renglón mensual
      const todasFilas = grupoMes.semanas.flatMap((s) => s.dias.flatMap(([, rows]) => rows));
      const subtotalMes = subtotalMesFn ? `<span class="subtotal-badge">${subtotalMesFn(todasFilas)}</span>` : '';
      html += `<tr class="month-row month-toggle" data-month="${grupoMes.mes}"><td colspan="${cols}"><div class="row-header-wrap"><span><span class="caret">▸</span> <strong>${fmtMesLabel(grupoMes.mes)}</strong></span>${subtotalMes}</div></td></tr>`;
      for (const sem of grupoMes.semanas) {
        html += `<tr class="week-row week-toggle m-${grupoMes.mes} hidden" data-week="${sem.key}"><td colspan="${cols}"><div class="row-header-wrap"><span><span class="caret">▸</span> ${sem.label}</span></div></td></tr>`;
        for (const [key, rows] of sem.dias) {
          const subtotal = subtotalFn ? `<span class="subtotal-badge">${subtotalFn(rows)}</span>` : '';
          html += `<tr class="day-row day-toggle m-${grupoMes.mes} w-${sem.key} hidden" data-day="${key}"><td colspan="${cols}"><div class="row-header-wrap"><span><span class="caret">▸</span> ${fmtDayLabel(key)}</span>${subtotal}</div></td></tr>`;
          html += rows.map(filaFn).map((tr) => tr.replace('<tr>', `<tr class="drow d-${key} m-${grupoMes.mes} w-${sem.key} hidden">`)).join('');
        }
      }
    }
  }
  return html + '</tbody></table>';
}

function historialColapsable(rows, keyFn, itemHTML) {
  if (!rows.length) return '<p class="empty-msg">Sin registros todavía</p>';
  const hoy = dayKey(new Date());
  const grupos = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(r);
  }
  const meses = agruparPorMesYSemana([...grupos.entries()]);
  let html = '<div class="col-list">';

  for (const grupoMes of meses) {
    if (grupoMes.actual) {
      for (const sem of grupoMes.semanas) {
        const semAbierta = sem.actual;
        html += `<div class="col-week week-toggle${semAbierta ? ' abierto' : ''}" data-week="${sem.key}"><span class="caret">${semAbierta ? '▾' : '▸'}</span> <strong>${sem.label}</strong></div>`;
        for (const [key, items] of sem.dias) {
          const diaAbierto = semAbierta && key === hoy;
          html += `<div class="col-day day-toggle w-${sem.key}${semAbierta ? '' : ' hidden'}${diaAbierto ? ' abierto' : ''}" data-day="${key}"><span class="caret">${diaAbierto ? '▾' : '▸'}</span> ${fmtDayLabel(key)}</div>`;
          html += items.map((r) => `<div class="drow d-${key} w-${sem.key}${diaAbierto ? '' : ' hidden'}">${itemHTML(r)}</div>`).join('');
        }
      }
    } else {
      html += `<div class="col-month month-toggle" data-month="${grupoMes.mes}"><span class="caret">▸</span> <strong>${fmtMesLabel(grupoMes.mes)}</strong></div>`;
      for (const sem of grupoMes.semanas) {
        html += `<div class="col-week week-toggle m-${grupoMes.mes} hidden" data-week="${sem.key}"><span class="caret">▸</span> ${sem.label}</div>`;
        for (const [key, items] of sem.dias) {
          html += `<div class="col-day day-toggle m-${grupoMes.mes} w-${sem.key} hidden" data-day="${key}"><span class="caret">▸</span> ${fmtDayLabel(key)}</div>`;
          html += items.map((r) => `<div class="drow d-${key} m-${grupoMes.mes} w-${sem.key} hidden">${itemHTML(r)}</div>`).join('');
        }
      }
    }
  }
  return html + '</div>';
}

function historialChecklistHTML(dias, itemsDelDiaFn, colspan) {
  if (!dias.length) return '<p class="empty-msg">Sin registros todavía</p>';
  const hoyKey = dayKey(new Date());
  const meses = agruparPorMesYSemana(dias.map((d) => [d, d]));
  let html = '';

  for (const grupoMes of meses) {
    if (grupoMes.actual) {
      for (const sem of grupoMes.semanas) {
        const semAbierta = sem.actual;
        html += `<tr class="week-row week-toggle${semAbierta ? ' abierto' : ''}" data-week="${sem.key}"><td colspan="${colspan}"><span class="caret">${semAbierta ? '▾' : '▸'}</span> <strong>${sem.label}</strong></td></tr>`;
        for (const [d] of sem.dias) {
          const diaAbierto = semAbierta && d === hoyKey;
          html += `<tr class="day-row day-toggle w-${sem.key}${semAbierta ? '' : ' hidden'}${diaAbierto ? ' abierto' : ''}" data-day="${d}"><td colspan="${colspan}"><span class="caret">${diaAbierto ? '▾' : '▸'}</span> ${fmtDayLabel(d)}</td></tr>`;
          html += itemsDelDiaFn(d).map((tr) => tr.replace('<tr>', `<tr class="drow d-${d} w-${sem.key}${diaAbierto ? '' : ' hidden'}">`)).join('');
        }
      }
    } else {
      html += `<tr class="month-row month-toggle" data-month="${grupoMes.mes}"><td colspan="${colspan}"><span class="caret">▸</span> <strong>${fmtMesLabel(grupoMes.mes)}</strong></td></tr>`;
      for (const sem of grupoMes.semanas) {
        html += `<tr class="week-row week-toggle m-${grupoMes.mes} hidden" data-week="${sem.key}"><td colspan="${colspan}"><span class="caret">▸</span> ${sem.label}</td></tr>`;
        for (const [d] of sem.dias) {
          html += `<tr class="day-row day-toggle m-${grupoMes.mes} w-${sem.key} hidden" data-day="${d}"><td colspan="${colspan}"><span class="caret">▸</span> ${fmtDayLabel(d)}</td></tr>`;
          html += itemsDelDiaFn(d).map((tr) => tr.replace('<tr>', `<tr class="drow d-${d} m-${grupoMes.mes} w-${sem.key} hidden">`)).join('');
        }
      }
    }
  }
  return `<table><tbody>${html}</tbody></table>`;
}

// Handler interactivo para colapso de Mes, Semana y Día
document.addEventListener('click', (e) => {
  const dt = e.target.closest('.day-toggle');
  if (dt) {
    const abierto = dt.classList.toggle('abierto');
    const caret = dt.querySelector('.caret');
    if (caret) caret.textContent = abierto ? '▾' : '▸';
    dt.closest('table, .col-list').querySelectorAll('.d-' + CSS.escape(dt.dataset.day)).forEach((r) => r.classList.toggle('hidden', !abierto));
    return;
  }

  const wt = e.target.closest('.week-toggle');
  if (wt) {
    const abierto = wt.classList.toggle('abierto');
    const caret = wt.querySelector('.caret');
    if (caret) caret.textContent = abierto ? '▾' : '▸';
    const cont = wt.closest('table, .col-list');
    const wClass = '.w-' + CSS.escape(wt.dataset.week);
    cont.querySelectorAll(wClass).forEach((el) => {
      if (el.classList.contains('day-toggle')) {
        el.classList.toggle('hidden', !abierto);
        if (!abierto) {
          el.classList.remove('abierto');
          const dCaret = el.querySelector('.caret');
          if (dCaret) dCaret.textContent = '▸';
          cont.querySelectorAll('.d-' + CSS.escape(el.dataset.day)).forEach((r) => r.classList.add('hidden'));
        }
      } else if (el.classList.contains('drow')) {
        if (!abierto) el.classList.add('hidden');
      }
    });
    return;
  }

  const mt = e.target.closest('.month-toggle');
  if (mt) {
    const abierto = mt.classList.toggle('abierto');
    const caret = mt.querySelector('.caret');
    if (caret) caret.textContent = abierto ? '▾' : '▸';
    const cont = mt.closest('table, .col-list');
    const mClass = '.m-' + CSS.escape(mt.dataset.month);
    cont.querySelectorAll(mClass).forEach((el) => {
      if (el.classList.contains('week-toggle')) {
        el.classList.toggle('hidden', !abierto);
        if (!abierto) {
          el.classList.remove('abierto');
          const wCaret = el.querySelector('.caret');
          if (wCaret) wCaret.textContent = '▸';
        }
      } else if (el.classList.contains('day-toggle') || el.classList.contains('drow')) {
        el.classList.add('hidden');
        if (el.classList.contains('day-toggle')) {
          el.classList.remove('abierto');
          const dCaret = el.querySelector('.caret');
          if (dCaret) dCaret.textContent = '▸';
        }
      }
    });
    return;
  }
});

const accionesTd = (tabla, id) => `<td class="acciones-cell"><button type="button" class="edit-btn" data-tabla="${tabla}" data-id="${id}" title="Editar">✏️</button><button type="button" class="del-btn" data-tabla="${tabla}" data-id="${id}" title="Eliminar">🗑</button></td>`;
const botonesEdit = (tabla, id) => `<button type="button" class="edit-btn" data-tabla="${tabla}" data-id="${id}" title="Editar">✏️</button><button type="button" class="del-btn" data-tabla="${tabla}" data-id="${id}" title="Eliminar">🗑</button>`;

// ---------- Tomas de Leche ----------
function renderLeche() {
  renderLecheResumen();
  $('tablaLeche').innerHTML = tablaHTML(
    ['Hora', 'Cantidad'],
    groupByDay(cache.tomas || [], 'fecha_hora'),
    (r) => `<tr><td>${fmtTime(new Date(r.fecha_hora))}</td><td>${r.cantidad_ml} ml</td>${accionesTd('tomas', r.id)}</tr>`,
    (rows) => `${rows.reduce((s, r) => s + r.cantidad_ml, 0)} ml`,
    (rows) => `${rows.reduce((s, r) => s + r.cantidad_ml, 0)} ml`
  );
}

function renderLecheResumen() {
  const hoy = dayKey(new Date());
  const tomasHoy = (cache.tomas || []).filter((r) => dayKey(new Date(r.fecha_hora)) === hoy);
  const totalHoy = tomasHoy.reduce((s, r) => s + r.cantidad_ml, 0);
  const objetivo = Number(localStorage.getItem('objetivo_leche')) || 800;
  
  $('objetivoInput').value = objetivo;
  $('lecheHoy').textContent = totalHoy;
  $('lecheProgress').style.width = Math.min(100, (totalHoy / objetivo) * 100) + '%';
  $('lecheStatus').textContent =
    totalHoy >= objetivo
      ? `🎉 ¡Meta cumplida! (+${totalHoy - objetivo} ml sobre el objetivo)`
      : `Faltan ${objetivo - totalHoy} ml para el objetivo 🎯`;

  const rows = cache.tomas || [];
  if (!rows.length) {
    $('ultimaTomaHace').textContent = '—';
    $('ultimaToma').textContent = 'Sin registros';
  } else {
    const ult = new Date(rows[0].fecha_hora);
    $('ultimaTomaHace').textContent = fmtDur(Math.max(0, (Date.now() - ult) / 60000));
    $('ultimaToma').textContent =
      ult.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }) +
      ', ' + fmtTime(ult) + ` · ${rows[0].cantidad_ml} ml`;
  }
}

// ---------- Vitaminas ----------
const SYSTEM_VITAMINAS_META = '__vitaminas_meta__';
const UNIDADES_VITAMINA = [
  { key: 'gotas', label: '💧 Gotas', sing: 'gota', plur: 'gotas' },
  { key: 'ml', label: '🧪 ml (mililitros)', sing: 'ml', plur: 'ml' },
  { key: 'mg', label: '⚖️ mg (miligramos)', sing: 'mg', plur: 'mg' },
  { key: 'medida', label: '🥄 Medida / Dosificador', sing: 'medida', plur: 'medidas' },
  { key: 'pastilla', label: '💊 Pastilla / Comprimido', sing: 'pastilla', plur: 'pastillas' },
  { key: 'capsula', label: '💊 Cápsula', sing: 'cápsula', plur: 'cápsulas' },
  { key: 'porcion', label: '🥣 Porción', sing: 'porción', plur: 'porciones' },
  { key: 'gramos', label: '⚖️ Gramos (g)', sing: 'g', plur: 'g' },
  { key: 'sobre', label: '✉️ Sobre / Sachet', sing: 'sobre', plur: 'sobres' },
  { key: 'puff', label: '💨 Puff / Spray', sing: 'puff', plur: 'puffs' },
  { key: 'unidad', label: '🔢 Unidad', sing: 'unidad', plur: 'unidades' },
];

function esErrorColumnaEntera(err) {
  if (!err) return false;
  return err.code === '22P02' || /invalid input syntax for type integer/i.test(String(err.message || ''));
}

function obtenerDosisVitaminaDefault(v, meta) {
  const mVal = parseDecimalComa(meta?.dosis_default);
  if (mVal) return mVal;
  const vVal = parseDecimalComa(v?.gotas_default);
  return vVal || 5;
}

function obtenerDosisVitaminaLog(row, v, meta) {
  if (row?.fecha && meta?.log_dosis && meta.log_dosis[row.fecha] != null) {
    const lVal = parseDecimalComa(meta.log_dosis[row.fecha]);
    if (lVal) return lVal;
  }
  const rVal = parseDecimalComa(row?.gotas);
  if (rVal) return rVal;
  return obtenerDosisVitaminaDefault(v, meta);
}

async function insertarVitaminaTipoSeguro(nombre, dosisDecimal) {
  const dosis = parseDecimalComa(dosisDecimal) || 5;
  let res = await db.from('vitaminas_tipos').insert({ bebe_id: bebe.id, nombre, gotas_default: dosis });
  if (esErrorColumnaEntera(res.error)) {
    res = await db.from('vitaminas_tipos').insert({ bebe_id: bebe.id, nombre, gotas_default: Math.max(1, Math.round(dosis)) });
  }
  if (res.error) {
    toast(`Error al guardar: ${res.error.message}`, true);
    return false;
  }
  await loadData('vitaminas_tipos');
  statsDirty = true;
  toast('Registro guardado ✓');
  if (typeof actualizarAlertasYBadge === 'function') {
    await actualizarAlertasYBadge();
  }
  return true;
}

async function upsertVitaminaLogSeguro(vitId, fecha, horaFull, dosisDecimal) {
  const dosis = parseDecimalComa(dosisDecimal) || 5;
  let res = await db.from('vitaminas_tipos_log').upsert(
    { bebe_id: bebe.id, vitamina_id: vitId, fecha, hora: horaFull, gotas: dosis },
    { onConflict: 'vitamina_id,fecha' }
  );
  if (esErrorColumnaEntera(res.error)) {
    res = await db.from('vitaminas_tipos_log').upsert(
      { bebe_id: bebe.id, vitamina_id: vitId, fecha, hora: horaFull, gotas: Math.max(1, Math.round(dosis)) },
      { onConflict: 'vitamina_id,fecha' }
    );
  }
  return res;
}

function leerVitaminasMeta() {
  let lsMeta = {};
  try { lsMeta = JSON.parse(localStorage.getItem('nebu_vitaminas_meta') || '{}') || {}; } catch {}
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_VITAMINAS_META);
  if (!rec?.notas) return lsMeta;
  try {
    const dbMeta = JSON.parse(rec.notas);
    if (dbMeta && typeof dbMeta === 'object') {
      const merged = { ...lsMeta, ...dbMeta };
      localStorage.setItem('nebu_vitaminas_meta', JSON.stringify(merged));
      return merged;
    }
  } catch {}
  return lsMeta;
}

async function guardarVitaminaMetaItem(vitId, nombre, metaPatch) {
  const mapa = { ...leerVitaminasMeta() };
  const keyId = vitId != null ? String(vitId) : null;
  const keyNom = (nombre || '').trim().toLowerCase();
  const actual = (keyId && mapa[keyId]) || (keyNom && mapa['nom:' + keyNom]) || {};
  const recurrente = metaPatch.recurrente !== undefined ? Boolean(metaPatch.recurrente) : Boolean(actual.recurrente);
  const cadaHoras = Math.max(1, Math.min(72, Math.round(Number(metaPatch.cada_horas !== undefined ? metaPatch.cada_horas : actual.cada_horas) || 8)));
  const dias = Math.max(1, Math.min(90, Math.round(Number(metaPatch.dias !== undefined ? metaPatch.dias : actual.dias) || 5)));
  const totalTomas = recurrente
    ? Math.max(1, Math.round((dias * 24) / cadaHoras))
    : 0;
  const inicioIso = recurrente
    ? (metaPatch.inicio_iso || actual.inicio_iso || new Date().toISOString())
    : '';
  const tomasRec = Array.isArray(metaPatch.tomas_rec)
    ? metaPatch.tomas_rec
    : (Array.isArray(actual.tomas_rec) ? actual.tomas_rec : []);

  const dosisDefault = metaPatch.dosis_default !== undefined
    ? (parseDecimalComa(metaPatch.dosis_default) || null)
    : (parseDecimalComa(actual.dosis_default) || null);
  const logDosis = metaPatch.log_dosis !== undefined
    ? (metaPatch.log_dosis && typeof metaPatch.log_dosis === 'object' ? { ...metaPatch.log_dosis } : {})
    : (actual.log_dosis && typeof actual.log_dosis === 'object' ? { ...actual.log_dosis } : {});

  const nuevo = {
    unidad: metaPatch.unidad || actual.unidad || 'gotas',
    hora_sugerida: metaPatch.hora_sugerida !== undefined ? (metaPatch.hora_sugerida || '') : (actual.hora_sugerida || ''),
    dosis_default: dosisDefault,
    log_dosis: logDosis,
    recurrente,
    cada_horas: cadaHoras,
    dias,
    total_tomas: totalTomas,
    inicio_iso: inicioIso,
    tomas_rec: tomasRec,
  };
  if (keyId) mapa[keyId] = nuevo;
  if (keyNom) mapa['nom:' + keyNom] = nuevo;
  localStorage.setItem('nebu_vitaminas_meta', JSON.stringify(mapa));
  if (!bebe?.id) return;
  const notasStr = JSON.stringify(mapa);
  const today = dayKey(new Date());
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_VITAMINAS_META);
  if (rec?.id) {
    await db.from('bitacora').update({ notas: notasStr, fecha: today }).eq('id', rec.id);
  } else {
    await db.from('bitacora').insert({ bebe_id: bebe.id, titulo: SYSTEM_VITAMINAS_META, fecha: today, notas: notasStr });
  }
  await loadData('bitacora');
}

function obtenerMetaVitamina(v) {
  if (!v) return { unidad: 'gotas', hora_sugerida: '', recurrente: false, cada_horas: 8, dias: 5, total_tomas: 0, inicio_iso: '', tomas_rec: [] };
  const mapa = leerVitaminasMeta();
  const porId = v.id != null ? mapa[String(v.id)] : null;
  const nomLow = (v.nombre || '').trim().toLowerCase();
  const porNom = nomLow ? mapa['nom:' + nomLow] : null;
  const guardado = porId || porNom || {};

  let horaDefault = '';
  if (nomLow.includes('hierro')) horaDefault = '08:00';
  else if (nomLow.includes('b12')) horaDefault = '17:30';
  else if (nomLow.includes('vitamina d') || nomLow === 'vitamina') horaDefault = '20:15';

  const recurrente = Boolean(guardado.recurrente);
  const cadaHoras = Math.max(1, Math.min(72, Math.round(Number(guardado.cada_horas) || 8)));
  const dias = Math.max(1, Math.min(90, Math.round(Number(guardado.dias) || 5)));
  const totalTomas = recurrente
    ? Math.max(1, Number(guardado.total_tomas) || Math.round((dias * 24) / cadaHoras))
    : 0;

  return {
    unidad: v.unidad || guardado.unidad || 'gotas',
    hora_sugerida: v.hora_sugerida
      ? String(v.hora_sugerida).slice(0, 5)
      : (guardado.hora_sugerida !== undefined ? guardado.hora_sugerida : horaDefault),
    dosis_default: parseDecimalComa(guardado.dosis_default) || null,
    log_dosis: (guardado.log_dosis && typeof guardado.log_dosis === 'object') ? guardado.log_dosis : {},
    recurrente,
    cada_horas: cadaHoras,
    dias,
    total_tomas: totalTomas,
    inicio_iso: guardado.inicio_iso || '',
    tomas_rec: Array.isArray(guardado.tomas_rec) ? guardado.tomas_rec : [],
  };
}

function fmtFechaHoraCorta(d) {
  if (!d || isNaN(d.getTime())) return '—';
  const k = dayKey(d);
  const hoy = dayKey(new Date());
  const manana = dayKey(new Date(Date.now() + 86400000));
  const ayer = dayKey(new Date(Date.now() - 86400000));
  const hm = fmtTime(d);
  if (k === hoy) return `Hoy ${hm}`;
  if (k === manana) return `Mañana ${hm}`;
  if (k === ayer) return `Ayer ${hm}`;
  const fechaTxt = d.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${fechaTxt} ${hm}`;
}

function calcularEstadoRecurrente(v, meta) {
  const totalTomas = Math.max(1, meta.total_tomas || Math.round((meta.dias * 24) / meta.cada_horas));
  const tomasOrdenadas = (meta.tomas_rec || [])
    .slice()
    .sort((a, b) => new Date(a.fecha_hora || `${a.fecha}T${a.hora || '00:00'}`).getTime() - new Date(b.fecha_hora || `${b.fecha}T${b.hora || '00:00'}`).getTime());
  const tomadasCount = tomasOrdenadas.length;
  const completado = tomadasCount >= totalTomas;
  const proximaNum = Math.min(totalTomas, tomadasCount + 1);
  const ultimaToma = tomadasCount > 0 ? tomasOrdenadas[tomadasCount - 1] : null;

  let proximaFecha = null;
  if (!completado) {
    if (ultimaToma) {
      const ultMs = new Date(ultimaToma.fecha_hora || `${ultimaToma.fecha}T${ultimaToma.hora || '00:00'}`).getTime();
      if (!isNaN(ultMs)) proximaFecha = new Date(ultMs + meta.cada_horas * 3600000);
    } else if (meta.inicio_iso) {
      const iniD = new Date(meta.inicio_iso);
      if (!isNaN(iniD.getTime())) proximaFecha = iniD;
    }
    if (!proximaFecha) proximaFecha = new Date();
  }

  const diffMin = proximaFecha ? Math.round((proximaFecha.getTime() - Date.now()) / 60000) : 0;
  const tocaAhora = !completado && diffMin <= 0;

  return {
    totalTomas,
    tomasOrdenadas,
    tomadasCount,
    completado,
    proximaNum,
    ultimaToma,
    proximaFecha,
    diffMin,
    tocaAhora,
  };
}

function actualizarResumenRecurrenteForm() {
  const chk = $('vitTipoRecurrente');
  const panel = $('vitTipoRecurrentePanel');
  const res = $('vitTipoRecResumen');
  if (!chk || !panel) return;
  const activo = Boolean(chk.checked);
  panel.classList.toggle('hidden', !activo);
  if (!activo || !res) return;

  const cant = parseDecimalComa($('vitTipoGotas')?.value) || 1;
  const unidad = $('vitTipoUnidad')?.value || 'gotas';
  const cadaHoras = Math.max(1, Math.min(72, Math.round(Number($('vitTipoCadaHoras')?.value) || 8)));
  const dias = Math.max(1, Math.min(90, Math.round(Number($('vitTipoDias')?.value) || 5)));
  const totalTomas = Math.max(1, Math.round((dias * 24) / cadaHoras));
  const vecesDia = Math.round((24 / cadaHoras) * 10) / 10;
  const dosisTxt = formatearDosisVitamina(cant, unidad);

  if ($('vitTipoRecInicio') && !$('vitTipoRecInicio').value) {
    $('vitTipoRecInicio').value = dtLocal(new Date());
  }
  const iniVal = $('vitTipoRecInicio')?.value;
  const iniDate = iniVal ? new Date(iniVal) : new Date();
  const sigDate = new Date(iniDate.getTime() + cadaHoras * 3600000);

  document.querySelectorAll('#vitRecChips .chip-rec-horas').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.horas) === cadaHoras);
  });

  res.innerHTML = `
    🔁 Plan: <strong>${escapeHtml(dosisTxt)}</strong> cada <strong>${cadaHoras} h</strong> (${vecesDia} ${vecesDia === 1 ? 'vez' : 'veces'}/día) durante <strong>${dias} día${dias === 1 ? '' : 's'}</strong> · <strong>${totalTomas} tomas totales</strong>.<br>
    ⏰ 1.ª toma: <strong>${escapeHtml(fmtFechaHoraCorta(iniDate))}</strong> → Siguiente automática: <strong>${escapeHtml(fmtFechaHoraCorta(sigDate))}</strong>.
  `;
}

$('vitTipoRecurrente')?.addEventListener('change', () => {
  if ($('vitTipoRecurrente').checked && $('vitTipoRecInicio') && !$('vitTipoRecInicio').value) {
    $('vitTipoRecInicio').value = dtLocal(new Date());
  }
  actualizarResumenRecurrenteForm();
});
['vitTipoCadaHoras', 'vitTipoDias', 'vitTipoGotas', 'vitTipoUnidad', 'vitTipoRecInicio'].forEach((id) => {
  $(id)?.addEventListener('input', actualizarResumenRecurrenteForm);
  $(id)?.addEventListener('change', actualizarResumenRecurrenteForm);
});
$('vitRecChips')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.chip-rec-horas');
  if (!btn) return;
  if ($('vitTipoCadaHoras')) $('vitTipoCadaHoras').value = btn.dataset.horas;
  actualizarResumenRecurrenteForm();
});

function formatearDosisVitamina(cantidad, unidadKey) {
  const n = parseDecimalComa(cantidad) || 0;
  const uObj = UNIDADES_VITAMINA.find((u) => u.key === unidadKey) || UNIDADES_VITAMINA[0];
  const txtNum = n > 0 ? fmtDecimalComa(n) : '0';
  return `${txtNum} ${n === 1 ? uObj.sing : uObj.plur}`;
}

function renderVitaminas() {
  renderVitaminaTipos();
}

const ordenarVitaminaTipos = (lista) => lista.slice().sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));

function renderVitaminaTipos() {
  const lista = ordenarVitaminaTipos(cache.vitaminas_tipos || []);
  const fechaSel = $('vitTipoFecha')?.value || dayKey(new Date());
  $('vitTipoHoy').innerHTML = lista.length
    ? lista.map((v) => {
        const meta = obtenerMetaVitamina(v);
        if (meta.recurrente) {
          const est = calcularEstadoRecurrente(v, meta);
          const dosisTxt = formatearDosisVitamina(obtenerDosisVitaminaDefault(v, meta), meta.unidad);
          if (est.completado) {
            return `
              <button type="button" class="past-btn vit-rec-card vit-rec-done" data-id="${v.id}" data-recurrente="1">
                <div class="vit-rec-card-top">
                  <span class="vit-rec-card-title">✅ ${escapeHtml(v.nombre)} · ${escapeHtml(dosisTxt)}</span>
                  <span class="vit-rec-card-prog">Completado ${est.tomadasCount}/${est.totalTomas}</span>
                </div>
                <div class="vit-rec-card-sub">🔁 Tratamiento c/${meta.cada_horas}h por ${meta.dias} días finalizado · Toca si deseas reiniciar un nuevo ciclo</div>
              </button>`;
          }
          const clsEstado = est.tocaAhora ? 'vit-rec-due' : 'vit-rec-wait';
          const iconoEstado = est.tocaAhora ? '⏰' : (est.tomadasCount > 0 ? '✓' : '🔁');
          const proxTxt = fmtFechaHoraCorta(est.proximaFecha);
          let subTxt = '';
          if (est.tocaAhora) {
            const atraso = est.diffMin < -2 ? ` (hace ${fmtDur(Math.abs(est.diffMin))})` : '';
            subTxt = `⏰ ¡Toca Toma ${est.proximaNum}/${est.totalTomas}! · Programada: ${proxTxt}${atraso} · Toca para registrar ahora`;
          } else {
            const ultTxt = est.ultimaToma ? `Última: ${fmtFechaHoraCorta(new Date(est.ultimaToma.fecha_hora))} · ` : '';
            subTxt = `${ultTxt}Siguiente Toma ${est.proximaNum}/${est.totalTomas}: ${proxTxt} (en ${fmtDur(est.diffMin)}) · Toca para adelantar`;
          }
          return `
            <button type="button" class="past-btn vit-rec-card ${clsEstado}" data-id="${v.id}" data-recurrente="1">
              <div class="vit-rec-card-top">
                <span class="vit-rec-card-title">${iconoEstado} ${escapeHtml(v.nombre)} · ${escapeHtml(dosisTxt)}</span>
                <span class="vit-rec-card-prog">🔁 Toma ${est.proximaNum}/${est.totalTomas} · c/${meta.cada_horas}h</span>
              </div>
              <div class="vit-rec-card-sub">${escapeHtml(subTxt)}</div>
            </button>`;
        }

        const row = (cache.vitaminas_tipos_log || []).find((l) => l.fecha === fechaSel && String(l.vitamina_id) === String(v.id));
        const tomada = Boolean(row);
        const cant = row ? obtenerDosisVitaminaLog(row, v, meta) : obtenerDosisVitaminaDefault(v, meta);
        const dosisTxt = formatearDosisVitamina(cant, meta.unidad);
        const horaInfo = row?.hora
          ? ` · ${row.hora.slice(0, 5)}`
          : (meta.hora_sugerida ? ` · ⏰ ${meta.hora_sugerida}` : '');
        return `<button type="button" class="past-btn${tomada ? ' tomada' : ''}" data-id="${v.id}">${tomada ? '✓' : '＋'} ${escapeHtml(v.nombre)} <small>(${escapeHtml(dosisTxt)}${escapeHtml(horaInfo)})</small></button>`;
      }).join('')
    : '<p class="empty-msg">Agrega vitaminas a tu lista abajo</p>';

  $('vitTipoLista').innerHTML = lista.length
    ? `<div class="vit-lista-rows">${lista.map((v) => {
        const meta = obtenerMetaVitamina(v);
        const dosisTxt = formatearDosisVitamina(obtenerDosisVitaminaDefault(v, meta), meta.unidad);
        const badgeHora = meta.hora_sugerida ? `<span class="vit-hora-badge" title="Hora sugerida">⏰ ${escapeHtml(meta.hora_sugerida)}</span>` : '';
        let badgeRec = '';
        if (meta.recurrente) {
          const est = calcularEstadoRecurrente(v, meta);
          badgeRec = `<span class="vit-rec-badge" title="Tratamiento recurrente">🔁 c/${meta.cada_horas}h · ${meta.dias}d (${est.tomadasCount}/${est.totalTomas})</span>`;
        }
        const badgesHtml = (badgeHora || badgeRec) ? `<div class="vit-item-badges">${badgeHora}${badgeRec}</div>` : '';
        return `
          <div class="vit-lista-row">
            <div class="vit-lista-info">
              <div class="vit-lista-top">
                <strong class="vit-item-nombre">${escapeHtml(v.nombre)}</strong>
                <span class="vit-item-dosis">${escapeHtml(dosisTxt)}</span>
              </div>
              ${badgesHtml}
            </div>
            <div class="vit-lista-actions">${botonesEdit('vitaminas_tipos', v.id)}</div>
          </div>`;
      }).join('')}</div>`
    : '<p class="empty-msg">Aún no agregas vitaminas a tu lista</p>';

  const mapa = new Map((cache.vitaminas_tipos || []).map((v) => [String(v.id), v]));
  const idsRecurrentes = new Set();
  const registrosCombinados = [];

  // 1. Agregar todas las tomas individuales de medicamentos/vitaminas recurrentes
  for (const v of lista) {
    const meta = obtenerMetaVitamina(v);
    if (meta.recurrente) {
      idsRecurrentes.add(String(v.id));
      const est = calcularEstadoRecurrente(v, meta);
      est.tomasOrdenadas.forEach((t, idx) => {
        registrosCombinados.push({
          esRecurrente: true,
          vitId: v.id,
          recId: t.id,
          fecha: t.fecha || (t.fecha_hora ? dayKey(new Date(t.fecha_hora)) : dayKey(new Date())),
          hora: t.hora || (t.fecha_hora ? fmtTime(new Date(t.fecha_hora)) : ''),
          gotas: parseDecimalComa(t.gotas) || obtenerDosisVitaminaDefault(v, meta),
          numero: idx + 1,
          total: est.totalTomas,
          vit: v,
          meta,
        });
      });
    }
  }

  // 2. Agregar logs diarios normales (omitiendo los espejados de vitaminas recurrentes para no duplicar filas)
  for (const l of cache.vitaminas_tipos_log || []) {
    if (!l.fecha) continue;
    if (idsRecurrentes.has(String(l.vitamina_id))) continue;
    const v = mapa.get(String(l.vitamina_id));
    const metaLog = obtenerMetaVitamina(v);
    registrosCombinados.push({
      esRecurrente: false,
      id: l.id,
      vitId: l.vitamina_id,
      fecha: l.fecha,
      hora: l.hora ? l.hora.slice(0, 5) : '',
      gotas: obtenerDosisVitaminaLog(l, v, metaLog),
      vit: v,
      meta: metaLog,
    });
  }

  // Ordenar descendentemente por fecha y hora
  registrosCombinados.sort((a, b) => {
    const fComp = (b.fecha || '').localeCompare(a.fecha || '');
    if (fComp !== 0) return fComp;
    return (b.hora || '').localeCompare(a.hora || '');
  });

  const grupos = new Map();
  for (const item of registrosCombinados) {
    if (!grupos.has(item.fecha)) grupos.set(item.fecha, []);
    grupos.get(item.fecha).push(item);
  }

  $('tablaVitaminaTipos').innerHTML = tablaHTML(
    ['Vitamina', 'Dosis / Hora'],
    grupos,
    (item) => {
      const nombre = item.vit ? item.vit.nombre : 'Vitamina';
      const dosisTxt = formatearDosisVitamina(item.gotas, item.meta.unidad);
      const horaSolo = item.hora ? item.hora : (item.meta.hora_sugerida ? `⏰ ${item.meta.hora_sugerida}` : '');
      const recTag = item.esRecurrente
        ? `<div class="vit-item-badges"><span class="vit-rec-badge">🔁 Toma ${item.numero}/${item.total}</span></div>`
        : '';
      const tablaAcc = item.esRecurrente ? 'vitamina_rec_log' : 'vitaminas_tipos_log';
      const idAcc = item.esRecurrente ? `${item.vitId}::${item.recId}` : item.id;
      return `<tr><td><strong class="vit-item-nombre">${escapeHtml(nombre)}</strong>${recTag}</td><td><div>${escapeHtml(dosisTxt)} ✅</div>${horaSolo ? `<div class="vit-hist-hora">${escapeHtml(horaSolo)}</div>` : ''}</td>${accionesTd(tablaAcc, idAcc)}</tr>`;
    },
    (rows) => `${rows.length} ${rows.length === 1 ? 'dosis registrada' : 'dosis registradas'}`,
    (rows) => `${rows.length} ${rows.length === 1 ? 'dosis registrada' : 'dosis registradas'}`
  );
}

// Selector de fecha en checklist de vitaminas
$('vitTipoFecha')?.addEventListener('change', () => {
  renderVitaminaTipos();
});

// Toggle vitamina en checklist (normales + avance automático de recurrentes)
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.past-btn');
  if (!btn || !btn.dataset.id) return;
  if (btn.disabled) return;
  btn.disabled = true;

  try {
    const vitId = Number(btn.dataset.id);
    const v = (cache.vitaminas_tipos || []).find((x) => x.id === vitId);
    if (!v) return;
    const meta = obtenerMetaVitamina(v);
    const { fecha, hora } = obtenerFechaYHoraRegistro('vitTipoFecha', 'vitTipoHora');
    const horaFull = `${hora}:00`;
    const gotas = obtenerDosisVitaminaDefault(v, meta);
    const dosisTextoWsp = formatearDosisVitamina(gotas, meta.unidad);

    // Caso 1: Vitamina / Medicamento Recurrente -> registra la toma actual y avanza automáticamente a la siguiente
    if (meta.recurrente) {
      const est = calcularEstadoRecurrente(v, meta);
      if (est.completado) {
        if (!confirm(`"${v.nombre}" ya completó sus ${est.totalTomas} tomas. ¿Deseas reiniciar un nuevo ciclo desde ahora?`)) {
          return;
        }
        await guardarVitaminaMetaItem(v.id, v.nombre, {
          ...meta,
          inicio_iso: new Date().toISOString(),
          tomas_rec: [],
        });
        toast(`🔁 Ciclo de "${v.nombre}" reiniciado ✓`);
        renderVitaminaTipos();
        return;
      }

      const fechaHoraIso = toISO(fecha, hora);
      const nuevaToma = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fecha,
        hora,
        fecha_hora: fechaHoraIso,
        gotas,
      };
      const nuevasTomas = [...(meta.tomas_rec || []), nuevaToma];
      await guardarVitaminaMetaItem(v.id, v.nombre, { ...meta, tomas_rec: nuevasTomas });

      // Espejar en vitaminas_tipos_log para compatibilidad con alertas
      try {
        await upsertVitaminaLogSeguro(vitId, fecha, horaFull, gotas);
        await loadData('vitaminas_tipos_log');
      } catch {}

      if (typeof window.enviarNotificacionWhatsApp === 'function' && tieneWspYAlertasDesbloqueado()) {
        window.enviarNotificacionWhatsApp('vitaminas_tipos', {
          nombre: `${v.nombre} (Toma ${est.proximaNum}/${est.totalTomas})`,
          gotas,
          dosisTexto: dosisTextoWsp,
          hora: horaFull,
        }, { bebe, miRol });
      }

      setNowDefaults(true);
      statsDirty = true;
      renderVitaminaTipos();

      const proxMs = new Date(fechaHoraIso).getTime() + meta.cada_horas * 3600000;
      if (est.proximaNum >= est.totalTomas) {
        toast(`✅ ¡${v.nombre} completado! (${est.proximaNum}/${est.totalTomas} tomas)`);
      } else {
        toast(`🔁 ${v.nombre}: Toma ${est.proximaNum}/${est.totalTomas} registrada · Próxima: ${fmtFechaHoraCorta(new Date(proxMs))}`);
      }
      if (typeof actualizarAlertasYBadge === 'function') {
        actualizarAlertasYBadge();
      }
      return;
    }

    // Caso 2: Vitamina diaria normal (toggle por día)
    const yaTomada = btn.classList.contains('tomada');
    if (!yaTomada) {
      await upsertVitaminaLogSeguro(vitId, fecha, horaFull, gotas);
      const nextLogDosis = { ...(meta.log_dosis || {}), [fecha]: gotas };
      await guardarVitaminaMetaItem(v.id, v.nombre, { ...meta, log_dosis: nextLogDosis });
      if (typeof window.enviarNotificacionWhatsApp === 'function' && tieneWspYAlertasDesbloqueado()) {
        window.enviarNotificacionWhatsApp('vitaminas_tipos', {
          nombre: v?.nombre || 'Vitamina',
          gotas,
          dosisTexto: dosisTextoWsp,
          hora: horaFull,
        }, { bebe, miRol });
      }
    } else {
      await db.from('vitaminas_tipos_log').delete().eq('vitamina_id', vitId).eq('fecha', fecha);
      if (meta.log_dosis && meta.log_dosis[fecha] != null) {
        const nextLogDosis = { ...meta.log_dosis };
        delete nextLogDosis[fecha];
        await guardarVitaminaMetaItem(v.id, v.nombre, { ...meta, log_dosis: nextLogDosis });
      }
    }
    await loadData('vitaminas_tipos_log');
    setNowDefaults(true);
    statsDirty = true;
    renderVitaminaTipos();
    if (typeof actualizarAlertasYBadge === 'function') {
      actualizarAlertasYBadge();
    }
  } finally {
    btn.disabled = false;
  }
});

// Sugerencias rápidas de vitaminas (+ Hierro, + B12, + Vitamina D)
document.addEventListener('click', async (e) => {
  const chip = e.target.closest('.chip-add-vit');
  if (!chip) return;
  if (chip.disabled) return;
  chip.disabled = true;

  try {
    const nombre = chip.dataset.nombre;
    const gotas = Number(chip.dataset.gotas) || 5;
    const unidad = chip.dataset.unidad || 'gotas';
    const horaSug = chip.dataset.hora || '';
    const yaExiste = (cache.vitaminas_tipos || []).some(
      (v) => (v.nombre || '').trim().toLowerCase() === nombre.trim().toLowerCase()
    );
    if (yaExiste) {
      toast(`"${nombre}" ya está en tu lista de vitaminas`);
      return;
    }
    const ok = await insertar('vitaminas_tipos', { nombre, gotas_default: gotas });
    if (ok) {
      const recCreado = (cache.vitaminas_tipos || []).find(
        (v) => (v.nombre || '').trim().toLowerCase() === nombre.trim().toLowerCase()
      );
      await guardarVitaminaMetaItem(recCreado?.id, nombre, { unidad, hora_sugerida: horaSug });
      toast(`"${nombre}" agregada ✓`);
      renderVitaminaTipos();
    }
  } finally {
    chip.disabled = false;
  }
});

async function asegurarVitaminasPredeterminadas() {
  if (!bebe?.id) return;
  const lista = cache.vitaminas_tipos || [];
  const nombres = lista.map((v) => (v.nombre || '').trim().toLowerCase());
  const porCrear = [];
  if (!nombres.some((n) => n.includes('hierro'))) {
    porCrear.push({ nombre: 'Hierro', gotas_default: 5 });
  }
  if (!nombres.some((n) => n.includes('b12'))) {
    porCrear.push({ nombre: 'B12', gotas_default: 5 });
  }
  if (lista.length === 0 && !nombres.some((n) => n.includes('vitamina'))) {
    porCrear.push({ nombre: 'Vitamina D', gotas_default: 5 });
  }
  if (porCrear.length > 0) {
    let hubonuevos = false;
    for (const v of porCrear) {
      const { error } = await db.from('vitaminas_tipos').insert({ bebe_id: bebe.id, ...v });
      if (!error) hubonuevos = true;
    }
    if (hubonuevos) {
      await loadData('vitaminas_tipos');
      renderVitaminaTipos();
    }
  }
}

// ---------- Pañales & Escala de Bristol Pediátrica ----------
const FECHA_MIN_BRISTOL = '2026-11-15';
const SYSTEM_BRISTOL_KEY = '__bristol_map__';

const BRISTOL_DATA = [
  {
    tipo: 1,
    corto: 'Bolitas duras',
    color: '#81a855',
    cara: '😣',
    desc: 'Heces en bolas duras y separadas, como frutos secos.',
    estado: 'Puede indicar estreñimiento. Tu peque puede tener dificultad para evacuar.',
    tip: 'Qué falta para mejorar: Ofrecer más agua durante el día (según edad), sumar frutas laxantes ricas en agua y fibra (ciruela, pera, kiwi) y grasas saludables (palta, aceite de oliva).',
    svg: '<svg viewBox="0 0 64 36"><circle cx="14" cy="14" r="5" fill="#7c4a26" stroke="#4e2c14" stroke-width="1.4"/><circle cx="29" cy="10" r="4.8" fill="#8b552c" stroke="#4e2c14" stroke-width="1.4"/><circle cx="44" cy="14" r="5" fill="#7c4a26" stroke="#4e2c14" stroke-width="1.4"/><circle cx="21" cy="25" r="4.6" fill="#6f4120" stroke="#4e2c14" stroke-width="1.4"/><circle cx="37" cy="25" r="5.2" fill="#8b552c" stroke="#4e2c14" stroke-width="1.4"/><circle cx="51" cy="24" r="4.5" fill="#7c4a26" stroke="#4e2c14" stroke-width="1.4"/></svg>',
  },
  {
    tipo: 2,
    corto: 'Bolas agrupadas',
    color: '#58a782',
    cara: '😕',
    desc: 'Heces con forma alargada, pero con relieves, como bolas unidas.',
    estado: 'Puede indicar estreñimiento leve o tránsito intestinal lento.',
    tip: 'Qué falta para mejorar: Aumentar hidratación con agua, incorporar verduras verdes cocidas (espinaca, zapallo italiano), avena bien hidratada y ciruela/pera.',
    svg: '<svg viewBox="0 0 64 36"><g fill="#8b552c" stroke="#4e2c14" stroke-width="1.3"><circle cx="14" cy="18" r="6.2"/><circle cx="23" cy="13" r="6"/><circle cx="24" cy="23" r="5.8"/><circle cx="33" cy="16" r="6.5"/><circle cx="42" cy="13" r="5.8"/><circle cx="42" cy="23" r="5.8"/><circle cx="51" cy="18" r="6"/></g></svg>',
  },
  {
    tipo: 3,
    corto: 'Con grietas',
    color: '#5c95c2',
    cara: '🙂',
    desc: 'Heces con forma alargada, con grietas en la superficie.',
    estado: 'Normal, pero podría mejorar su hidratación.',
    tip: 'Qué falta para mejorar: Asegúrate de que beba suficiente agua a lo largo del día y mantén un buen aporte diario de verduras, frutas frescas y grasas saludables.',
    svg: '<svg viewBox="0 0 64 36"><rect x="7" y="10" width="50" height="16" rx="8" fill="#935c31" stroke="#533015" stroke-width="1.5"/><path d="M16 11l3 5-2 4m11-10l-2 6 3 5m11-10l2 5-3 6m10-10l-2 5" fill="none" stroke="#4b2910" stroke-width="1.4" stroke-linecap="round"/></svg>',
  },
  {
    tipo: 4,
    corto: 'Lisa y suave',
    color: '#9683c6',
    cara: '😊',
    desc: 'Heces con forma alargada como una salchicha, lisa y blanda.',
    estado: '¡Ideal! Heces saludables y fáciles de evacuar.',
    tip: 'Recomendación: ¡Excelente equilibrio digestivo! No le falta nada; mantén esta hidratación y la rotación variada de los 5 grupos de alimentos.',
    svg: '<svg viewBox="0 0 64 36"><path d="M8 17c4-6 14-7 25-4 10 3 19 3 23 0 2 3 1 8-4 10-7 3-17 1-27-1-10-2-15 1-17-5z" fill="#a26839" stroke="#5c3618" stroke-width="1.5"/><path d="M15 16c9-2 17 0 27 2" fill="none" stroke="#c38856" stroke-width="1.5" stroke-linecap="round" opacity="0.65"/></svg>',
  },
  {
    tipo: 5,
    corto: 'Trozos blandos',
    color: '#d9a441',
    cara: '😐',
    desc: 'Heces blandas y trozos separados o con bordes definidos.',
    estado: 'Podría ser normal, pero vigila si se repite en varias deposiciones.',
    tip: 'Qué ajustar: Si se vuelve frecuente, falta fibra soluble para dar mayor cohesión (avena cocida, plátano maduro, papa, zapallo amarillo o arroz).',
    svg: '<svg viewBox="0 0 64 36"><path d="M11 12c4-2 8 1 7 5s-6 5-8 2 0-6 1-7zm17-2c5-1 8 3 6 7-2 3-7 3-8 0s-1-6 2-7zm17 3c5-2 10 2 8 6-2 3-8 3-10 0s0-5 2-6zm-26 11c5-2 9 1 8 5-2 4-8 3-9 0s-1-4 1-5zm20 1c4-2 8 1 7 5s-7 4-8 1 0-5 1-6z" fill="#b17440" stroke="#68401c" stroke-width="1.3"/></svg>',
  },
  {
    tipo: 6,
    corto: 'Trozos pegados',
    color: '#df6f94',
    cara: '😟',
    desc: 'Heces blandas y trozos separados o con bordes pegados, tipo puré.',
    estado: 'Puede indicar tránsito intestinal acelerado.',
    tip: 'Qué falta para mejorar: Reforzar hidratación frecuente, ofrecer alimentos que den consistencia (arroz, papa, zanahoria o manzana cocida, plátano) y vigilar si algún alimento nuevo cayó pesado.',
    svg: '<svg viewBox="0 0 64 36"><path d="M11 22c-3-4 2-9 7-8 2-4 9-5 13-2 4-3 11-2 13 2 5-1 10 3 7 8 2 4-3 7-8 6-4 3-10 2-13 0-4 3-10 2-13 0-5 1-9-2-6-6z" fill="#c08244" stroke="#75491e" stroke-width="1.4"/><circle cx="24" cy="18" r="2.2" fill="#8f5b29"/><circle cx="38" cy="19" r="2.4" fill="#8f5b29"/><circle cx="31" cy="23" r="1.8" fill="#8f5b29"/></svg>',
  },
  {
    tipo: 7,
    corto: 'Líquidas',
    color: '#e05b6d',
    cara: '😣',
    desc: 'Heces líquidas, sin trozos sólidos.',
    estado: 'Puede indicar diarrea. Requiere vigilancia e hidratación continua.',
    tip: 'Qué hacer / falta: Prioriza hidratación constante (leche materna/fórmula habitual o agua), suspende temporalmente alimentos nuevos laxantes y consulta a tu pediatra si persiste, rechaza tomas o presenta fiebre.',
    svg: '<svg viewBox="0 0 64 36"><path d="M12 18c-3-3 3-7 9-6 4-4 14-4 19-1 6-2 13 1 11 5 5 2 3 8-4 8-5 4-15 4-21 1-6 3-14 0-12-4-4 0-5-2-2-3z" fill="#d39c4c" stroke="#8b5f1e" stroke-width="1.4"/><circle cx="19" cy="18" r="2" fill="#e9bd72"/><circle cx="36" cy="20" r="2.5" fill="#e9bd72"/><circle cx="48" cy="13" r="2.2" fill="#d39c4c"/></svg>',
  },
];

let selectedBristol = null;

function fechaIsoLocal(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val) && !val.includes('T') && !val.includes('Z')) {
    return val.slice(0, 10);
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? '' : dayKey(d);
}

function aplicaBristol(fechaVal) {
  const f = fechaIsoLocal(fechaVal);
  return Boolean(f && f >= FECHA_MIN_BRISTOL);
}

function leerBristolMap() {
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_BRISTOL_KEY);
  if (!rec?.notas) return {};
  try {
    const parsed = JSON.parse(rec.notas);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function guardarBristolEnMapa(panalId, bristolVal) {
  if (!bebe?.id || panalId == null) return;
  const mapa = { ...leerBristolMap() };
  if (bristolVal >= 1 && bristolVal <= 7) {
    mapa[String(panalId)] = Number(bristolVal);
  } else {
    delete mapa[String(panalId)];
  }
  const notasStr = JSON.stringify(mapa);
  const today = dayKey(new Date());
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_BRISTOL_KEY);
  if (rec?.id) {
    await db.from('bitacora').update({ notas: notasStr, fecha: today }).eq('id', rec.id);
  } else {
    await db.from('bitacora').insert({ bebe_id: bebe.id, titulo: SYSTEM_BRISTOL_KEY, fecha: today, notas: notasStr });
  }
  await loadData('bitacora');

  // Sincronización opcional en columna nativa si fue migrada
  try {
    await db.from('panales').update({ bristol: bristolVal || null }).eq('id', panalId);
  } catch {}
}

function renderBristolSelector(containerGrid, containerLeyenda, valorActual, onSelect) {
  if (!containerGrid) return;
  containerGrid.innerHTML = BRISTOL_DATA.map((b) => `
    <button type="button" class="bristol-btn${Number(valorActual) === b.tipo ? ' selected' : ''}" data-bristol="${b.tipo}" style="--bristol-color:${b.color}">
      <span class="bristol-num">${b.tipo}</span>
      <span class="bristol-ico">${b.svg}</span>
      <span class="bristol-lbl">
        <strong>${b.corto}</strong>
        <span>${b.desc}</span>
      </span>
      <span class="bristol-face" aria-hidden="true">${b.cara}</span>
    </button>
  `).join('');

  const bSel = BRISTOL_DATA.find((b) => b.tipo === Number(valorActual));
  if (containerLeyenda) {
    if (bSel) {
      containerLeyenda.style.setProperty('--bristol-color', bSel.color);
      containerLeyenda.innerHTML = `
        <div class="bristol-leyenda-head">
          <span>${bSel.cara}</span>
          <span>Tipo ${bSel.tipo} — ${bSel.corto}: ${bSel.estado}</span>
        </div>
        <div class="bristol-tip">💡 <strong>Tip práctico:</strong> ${bSel.tip}</div>
      `;
      containerLeyenda.classList.remove('hidden');
    } else {
      containerLeyenda.innerHTML = '';
      containerLeyenda.classList.add('hidden');
    }
  }

  containerGrid.onclick = (e) => {
    const btn = e.target.closest('.bristol-btn');
    if (!btn) return;
    const val = Number(btn.dataset.bristol);
    onSelect(val);
    renderBristolSelector(containerGrid, containerLeyenda, val, onSelect);
  };
}

function actualizarVisibilidadBristolForm() {
  const wrap = $('bristolWrap');
  if (!wrap) return;
  const esHeces = $('panHeces')?.checked;
  const fhVal = $('panFechaHora')?.value || dtLocal(new Date());
  const mostrar = Boolean(esHeces && aplicaBristol(fhVal));
  wrap.classList.toggle('hidden', !mostrar);
  if (mostrar) {
    renderBristolSelector($('bristolGrid'), $('bristolLeyenda'), selectedBristol, (v) => {
      selectedBristol = v;
    });
  } else {
    selectedBristol = null;
  }
}

function renderPanales() {
  const rows = cache.panales || [];
  const bristolMap = leerBristolMap();
  if (!rows.length) {
    $('ultimoCambio').textContent = '—';
    $('ultimaFeca').textContent = 'Sin registros';
  } else {
    const ult = new Date(rows[0].fecha_hora);
    $('ultimoCambio').textContent = fmtDur(Math.max(0, (Date.now() - ult) / 60000));
    const ultFeca = rows.find((r) => r.heces);
    if (!ultFeca) {
      $('ultimaFeca').textContent = 'Sin fecas';
    } else {
      const dF = new Date(ultFeca.fecha_hora);
      $('ultimaFeca').textContent =
        dF.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }) +
        ', ' + fmtTime(dF);
    }
  }

  $('tablaPanales').innerHTML = tablaHTML(
    ['Hora', 'Detalle'],
    groupByDay(rows, 'fecha_hora'),
    (r) => {
      const bVal = (r.heces && aplicaBristol(r.fecha_hora)) ? (r.bristol || bristolMap[String(r.id)] || null) : null;
      const bInfo = bVal ? BRISTOL_DATA.find((b) => b.tipo === Number(bVal)) : null;
      const bristolBadge = bInfo
        ? `<span class="bristol-badge" style="--bristol-color:${bInfo.color}" title="${escapeHtml(bInfo.estado)}">${bInfo.svg} Bristol ${bInfo.tipo}: ${escapeHtml(bInfo.corto)}</span>`
        : '';
      const tipos = [r.heces && `💩 Heces${bristolBadge}`, r.orina && '💧 Orina'].filter(Boolean).join(' · ') || '—';
      return `<tr><td>${fmtTime(new Date(r.fecha_hora))}</td><td>${tipos}</td>${accionesTd('panales', r.id)}</tr>`;
    },
    (rs) => `💩 ${rs.filter((r) => r.heces).length} · 💧 ${rs.filter((r) => r.orina).length}`,
    (rs) => `💩 ${rs.filter((r) => r.heces).length} · 💧 ${rs.filter((r) => r.orina).length}`
  );
  actualizarVisibilidadBristolForm();
}

// ---------- Sueño ----------
function duracionMin(r) {
  if (!r.inicio) return 0;
  const ini = new Date(r.inicio);
  const fin = r.fin ? new Date(r.fin) : new Date();
  return Math.max(0, (fin - ini) / 60000);
}

function tramosPorDia(r) {
  if (!r.inicio) return [];
  const ini = new Date(r.inicio);
  const fin = r.fin ? new Date(r.fin) : new Date();
  if (fin <= ini) return [];
  const tramos = [];
  let cur = new Date(ini);
  while (cur < fin) {
    const dStr = dayKey(cur);
    const midNext = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1, 0, 0, 0);
    const finTramo = fin < midNext ? fin : midNext;
    const mins = (finTramo - cur) / 60000;
    if (mins > 0) {
      tramos.push({
        key: dStr,
        mins,
        inicioTramo: new Date(cur),
        finTramo: new Date(finTramo),
        esInicio: cur.getTime() === ini.getTime(),
        esFin: r.fin ? finTramo.getTime() === fin.getTime() : false,
        esActiva: !r.fin && finTramo.getTime() === fin.getTime(),
        original: r,
      });
    }
    cur = finTramo;
  }
  return tramos;
}

function agruparSuenoPorDia(rows) {
  const grupos = new Map();
  for (const r of rows) {
    const tramos = tramosPorDia(r);
    for (const t of tramos) {
      if (!grupos.has(t.key)) grupos.set(t.key, []);
      grupos.get(t.key).push(t);
    }
  }
  return grupos;
}

let siestaTimer = null;
function pintarSiestaActiva(siesta) {
  clearInterval(siestaTimer);
  const abierta = $('siestaAbierta'), btnD = $('btnDormir');
  if (!siesta) {
    abierta.classList.add('hidden');
    btnD.classList.remove('hidden');
    return;
  }
  btnD.classList.add('hidden');
  abierta.classList.remove('hidden');
  const ini = new Date(siesta.inicio);
  $('siestaDesde').textContent = `${fmtTime(ini)} (${ini.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })})`;
  const tick = () => {
    const dur = fmtDur(Math.max(0, (Date.now() - ini) / 60000));
    $('siestaLleva').textContent = dur;
    if ($('despiertoHaceLabel') && $('despiertoHaceLabel').textContent.includes('Dormido')) {
      $('despiertoHace').textContent = dur;
    }
  };
  tick();
  siestaTimer = setInterval(tick, 30000);
}

function renderSueno() {
  const rows = cache.sueno || [];
  const siestaActiva = rows.find((r) => !r.fin);
  pintarSiestaActiva(siestaActiva);

  const cerradas = rows.filter((r) => r.fin);
  if (siestaActiva) {
    const ini = new Date(siestaActiva.inicio);
    $('despiertoHaceLabel').innerHTML = '<span class="live-dot"></span>Dormido hace';
    $('despiertoHace').textContent = fmtDur(Math.max(0, (Date.now() - ini) / 60000));
    $('despiertoHace').style.color = 'var(--brand-accent)';
  } else if (!cerradas.length) {
    $('despiertoHaceLabel').textContent = 'Despierto hace';
    $('despiertoHace').textContent = '—';
    $('despiertoHace').style.color = '';
  } else {
    const ultFin = new Date(cerradas[0].fin);
    $('despiertoHaceLabel').textContent = 'Despierto hace';
    $('despiertoHace').textContent = fmtDur(Math.max(0, (Date.now() - ultFin) / 60000));
    $('despiertoHace').style.color = '';
  }

  if (!cerradas.length) {
    $('ultimoSueno').textContent = siestaActiva ? 'En curso' : 'Sin registros';
  } else {
    const ult = cerradas[0];
    $('ultimoSueno').textContent = `${fmtTime(new Date(ult.inicio))} - ${fmtTime(new Date(ult.fin))} · ${fmtDur(duracionMin(ult))}`;
  }

  const gruposSueno = agruparSuenoPorDia(rows);

  $('tablaSueno').innerHTML = tablaHTML(
    ['Inicio', 'Fin', 'Duración'],
    gruposSueno,
    (t) => {
      const iniTxt = t.esInicio ? fmtTime(t.inicioTramo) : '00:00 🌅';
      let finTxt = '';
      if (t.esActiva) {
        finTxt = '<span style="color:var(--brand-accent); font-weight:700;"><span class="live-dot"></span>Durmiendo…</span>';
      } else if (!t.esFin) {
        finTxt = '24:00 🌙';
      } else {
        finTxt = fmtTime(t.finTramo);
      }
      const durTxt = fmtDur(t.mins);
      return `<tr><td>${iniTxt}</td><td>${finTxt}</td><td>${durTxt}</td>${accionesTd('sueno', t.original.id)}</tr>`;
    },
    (tramosDia) => fmtDur(tramosDia.reduce((s, t) => s + t.mins, 0)),
    (tramosMes) => fmtDur(tramosMes.reduce((s, t) => s + t.mins, 0))
  );
}

// Botones de siesta en vivo con bloqueo durante el guardado
$('btnDormir').addEventListener('click', async () => {
  if ($('btnDormir').disabled) return;
  $('btnDormir').disabled = true;
  try {
    const ok = await insertar('sueno', { inicio: new Date().toISOString(), fin: null });
    if (ok) renderSueno();
  } finally {
    $('btnDormir').disabled = false;
  }
});

$('btnDespertar').addEventListener('click', async () => {
  const siesta = (cache.sueno || []).find((r) => !r.fin);
  if (!siesta) return;
  if ($('btnDespertar').disabled) return;
  $('btnDespertar').disabled = true;
  try {
    const fin = new Date().toISOString();
    const { error } = await db.from('sueno').update({ fin }).eq('id', siesta.id);
    if (error) { toast(`Error: ${error.message}`, true); return; }
    await loadData('sueno');
    statsDirty = true;
    toast('Siesta registrada ✓');
    renderSueno();
    if (typeof window.enviarNotificacionWhatsApp === 'function') {
      window.enviarNotificacionWhatsApp('sueno_fin', { inicio: siesta.inicio, fin }, { bebe, miRol });
    }
    if (typeof actualizarAlertasYBadge === 'function') {
      actualizarAlertasYBadge();
    }
  } finally {
    $('btnDespertar').disabled = false;
  }
});

// ---------- Gráficos y Estadísticas (Chart.js + Zoom) ----------
const charts = {};

const SERIES = {
  dark:  { azul: '#3987e5', ambar: '#c98500', violeta: '#9085e9', verde: '#199e70' },
  light: { azul: '#2a78d6', ambar: '#eda100', violeta: '#4a3aa7', verde: '#12825b' },
};

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let statsRange = localStorage.getItem('stats_range') || '7d';

const chartTypes = {
  leche: localStorage.getItem('chart_type_leche') || 'bar',
  panales: localStorage.getItem('chart_type_panales') || 'bar',
  sueno: localStorage.getItem('chart_type_sueno') || 'bar',
};

function obtenerDiasRango(range) {
  const numDias = range === '1d' ? 1 : range === '14d' ? 14 : range === '30d' ? 30 : 7;
  const dias = [];
  for (let i = numDias - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const mesCorto = d.toLocaleDateString('es', { month: 'short' }).replace('.', '');
    const label = numDias === 1
      ? 'Hoy'
      : numDias <= 7
        ? d.toLocaleDateString('es', { weekday: 'short', day: 'numeric' })
        : `${d.getDate()} ${mesCorto}`;
    const fullDate = d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
    dias.push({ key: dayKey(d), label, fullDate });
  }
  return dias;
}

function sumarPorDia(rows, campoFecha, valorFn) {
  const tot = {};
  for (const r of rows || []) {
    const k = dayKey(new Date(r[campoFecha]));
    tot[k] = (tot[k] || 0) + valorFn(r);
  }
  return tot;
}

// Agregaciones horarias para modo 1 día (Hoy · 24 horas)
function sumarLechePorHoraHoy(rows) {
  const hoy = dayKey(new Date());
  const horas = new Array(24).fill(0);
  for (const r of rows || []) {
    const d = new Date(r.fecha_hora);
    if (dayKey(d) === hoy) {
      const h = d.getHours();
      horas[h] += r.cantidad_ml;
    }
  }
  return horas;
}

function sumarVitaminasPorHoraHoy(rows) {
  const hoy = dayKey(new Date());
  const horas = new Array(24).fill(0);
  // 1. Dosis sueltas (tabla vitaminas)
  for (const r of rows || []) {
    if (!r.fecha_hora) continue;
    const d = new Date(r.fecha_hora);
    if (dayKey(d) === hoy) {
      const h = d.getHours();
      horas[h] += (Number(r.gotas) || 0);
    }
  }
  // 2. Checklist de vitaminas con nombre (tabla vitaminas_tipos_log)
  const mapa = new Map((cache.vitaminas_tipos || []).map((v) => [String(v.id), v]));
  for (const l of cache.vitaminas_tipos_log || []) {
    if (l.fecha === hoy) {
      let h = 12; // Valor centrado si no tiene hora
      if (l.hora) {
        const parts = l.hora.split(':');
        const parsedH = parseInt(parts[0], 10);
        if (!isNaN(parsedH) && parsedH >= 0 && parsedH <= 23) h = parsedH;
      }
      const v = mapa.get(String(l.vitamina_id));
      const gotas = Number(l.gotas) || v?.gotas_default || 5;
      horas[h] += gotas;
    }
  }
  return horas;
}

function sumarPanalesPorHoraHoy(rows) {
  const hoy = dayKey(new Date());
  const orina = new Array(24).fill(0);
  const heces = new Array(24).fill(0);
  for (const r of rows || []) {
    const d = new Date(r.fecha_hora);
    if (dayKey(d) === hoy) {
      const h = d.getHours();
      if (r.orina) orina[h] += 1;
      if (r.heces) heces[h] += 1;
    }
  }
  return { orina, heces };
}

function calcularSuenoPorHoraHoy(rows) {
  const hoy = dayKey(new Date());
  const minsPorHora = new Array(24).fill(0);
  for (const r of rows || []) {
    if (!r.inicio) continue;
    const ini = new Date(r.inicio);
    const fin = r.fin ? new Date(r.fin) : new Date();
    if (fin <= ini) continue;

    for (let h = 0; h < 24; h++) {
      const slotIni = new Date(`${hoy}T${pad2(h)}:00:00`).getTime();
      const slotFin = slotIni + 3600000;
      const iniOverlap = Math.max(ini.getTime(), slotIni);
      const finOverlap = Math.min(fin.getTime(), slotFin);
      if (finOverlap > iniOverlap) {
        minsPorHora[h] += (finOverlap - iniOverlap) / 60000;
      }
    }
  }
  return minsPorHora.map((m) => Math.round((m / 60) * 10) / 10);
}

const BAR = { maxBarThickness: 32, borderRadius: 5, categoryPercentage: 0.72, barPercentage: 0.9 };
const LINEA = { tension: 0.32, borderWidth: 2.5, pointRadius: 4, pointHoverRadius: 6, fill: false };

function baseChartOpts(extraTooltip = {}, esHorario = false) {
  const muted = cssVar('--muted'), grid = cssVar('--grid');
  
  let maxTicks = undefined;
  if (esHorario) maxTicks = 8;
  else if (statsRange === '30d') maxTicks = 6;
  else if (statsRange === '14d') maxTicks = 7;

  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: cssVar('--surface-2'),
        titleColor: cssVar('--text'),
        bodyColor: cssVar('--text-2'),
        borderColor: grid,
        borderWidth: 1,
        cornerRadius: 8,
        padding: 10,
        ...extraTooltip,
      },
      zoom: {
        zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
        pan: { enabled: true, mode: 'x' },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: muted,
          font: { size: 11 },
          autoSkip: true,
          maxTicksLimit: maxTicks,
          maxRotation: 0,
          minRotation: 0,
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: grid },
        border: { display: false },
        ticks: { color: muted, font: { size: 11 }, precision: 0 },
      },
    },
  };
}

function actualizarStatsUI() {
  document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.range === statsRange));
  
  // Actualizar toggles de tipo de gráfico
  for (const [key, type] of Object.entries(chartTypes)) {
    document.querySelectorAll(`.chart-type-toggle[data-chart="${key}"] .type-btn`).forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
  }

  const rangeLabels = {
    '1d': 'hoy por horas',
    '7d': 'últimos 7 días',
    '14d': 'últimos 14 días',
    '30d': 'últimos 30 días',
  };
  const suf = rangeLabels[statsRange] || 'últimos 7 días';
  $('tituloLeche').textContent = `🍼 Leche · ${suf} (ml)`;
  $('tituloPanales').textContent = `🧷 Pañales · ${suf}`;
  $('tituloSueno').textContent = `😴 Sueño · ${suf} (horas)`;
}

// Selector de rango
document.querySelectorAll('.seg-btn').forEach((b) =>
  b.addEventListener('click', () => {
    statsRange = b.dataset.range;
    localStorage.setItem('stats_range', statsRange);
    renderCharts();
  })
);

// Selector de tipo de gráfico por métrica
document.querySelectorAll('.chart-type-toggle .type-btn').forEach((b) =>
  b.addEventListener('click', (e) => {
    const parent = e.target.closest('.chart-type-toggle');
    const chartKey = parent.dataset.chart;
    const type = b.dataset.type;
    chartTypes[chartKey] = type;
    localStorage.setItem(`chart_type_${chartKey}`, type);
    renderCharts();
  })
);

// Reset de zoom
document.querySelectorAll('.zoom-reset').forEach((b) =>
  b.addEventListener('click', () => charts[b.dataset.key]?.resetZoom())
);

function renderCharts() {
  Object.values(charts).forEach((c) => c.destroy());
  actualizarStatsUI();

  const s = {
    azul: cssVar('--brand-primary') || '#3987e5',
    ambar: cssVar('--brand-accent') || '#fbbf24',
    violeta: cssVar('--brand-secondary') || '#7c3aed',
    verde: cssVar('--brand-accent') || '#10b981',
  };
  const surface = cssVar('--surface');

  if (statsRange === '1d') {
    renderChartsHorario(s, surface);
  } else {
    renderChartsDias(s, surface);
  }

  statsDirty = false;
}

function renderChartsHorario(s, surface) {
  const horasLabels = Array.from({ length: 24 }, (_, i) => `${pad2(i)}:00`);

  // 1. Leche por hora hoy
  const lecheHoras = sumarLechePorHoraHoy(cache.tomas);
  const typeLeche = chartTypes.leche || 'bar';
  charts.leche = new Chart($('chartLeche'), {
    type: typeLeche,
    data: {
      labels: horasLabels,
      datasets: [{
        label: 'Leche (ml)',
        data: lecheHoras,
        backgroundColor: s.azul,
        borderColor: s.azul,
        ...(typeLeche === 'bar' ? BAR : LINEA),
      }],
    },
    options: baseChartOpts({
      callbacks: {
        title: (items) => `Hoy a las ${items[0].label} h`,
        label: (c) => ` ${c.parsed.y} ml`,
      },
    }, true),
  });

  // 2. Pañales por hora hoy
  const panHoras = sumarPanalesPorHoraHoy(cache.panales);
  const typePan = chartTypes.panales || 'bar';
  const optsPan = baseChartOpts({
    callbacks: {
      title: (items) => `Hoy a las ${items[0].label} h`,
    },
  }, true);
  optsPan.plugins.legend = {
    display: true,
    position: 'top',
    labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, color: cssVar('--text-2'), font: { size: 11 } },
  };

  if (typePan === 'bar') {
    optsPan.scales.x.stacked = true;
    optsPan.scales.y.stacked = true;
    charts.panales = new Chart($('chartPanales'), {
      type: 'bar',
      data: {
        labels: horasLabels,
        datasets: [
          { label: 'Orina', data: panHoras.orina, backgroundColor: s.azul, borderColor: surface, borderWidth: 2, ...BAR, borderRadius: 3 },
          { label: 'Heces', data: panHoras.heces, backgroundColor: s.ambar, borderColor: surface, borderWidth: 2, ...BAR, borderRadius: 3 },
        ],
      },
      options: optsPan,
    });
  } else {
    charts.panales = new Chart($('chartPanales'), {
      type: 'line',
      data: {
        labels: horasLabels,
        datasets: [
          { label: 'Orina', data: panHoras.orina, borderColor: s.azul, backgroundColor: s.azul, ...LINEA },
          { label: 'Heces', data: panHoras.heces, borderColor: s.ambar, backgroundColor: s.ambar, ...LINEA },
        ],
      },
      options: optsPan,
    });
  }

  // 4. Sueño por hora hoy
  const suenoHoras = calcularSuenoPorHoraHoy(cache.sueno);
  const typeSueno = chartTypes.sueno || 'bar';
  charts.sueno = new Chart($('chartSueno'), {
    type: typeSueno,
    data: {
      labels: horasLabels,
      datasets: [{
        label: 'Sueño (horas)',
        data: suenoHoras,
        backgroundColor: s.violeta,
        borderColor: s.violeta,
        ...(typeSueno === 'bar' ? BAR : LINEA),
      }],
    },
    options: baseChartOpts({
      callbacks: {
        title: (items) => `Hoy a las ${items[0].label} h`,
        label: (c) => ` ${fmtDur(c.parsed.y * 60)} dormidas`,
      },
    }, true),
  });
}

function renderChartsDias(s, surface) {
  const dias = obtenerDiasRango(statsRange);
  const labels = dias.map((d) => d.label);

  // 1. Leche
  const leche = sumarPorDia(cache.tomas, 'fecha_hora', (r) => r.cantidad_ml);
  const typeLeche = chartTypes.leche || 'bar';
  charts.leche = new Chart($('chartLeche'), {
    type: typeLeche,
    data: {
      labels,
      datasets: [{
        label: 'Leche (ml)',
        data: dias.map((d) => leche[d.key] || 0),
        backgroundColor: s.azul,
        borderColor: s.azul,
        ...(typeLeche === 'bar' ? BAR : LINEA),
      }],
    },
    options: baseChartOpts({
      callbacks: {
        title: (items) => dias[items[0].dataIndex]?.fullDate || items[0].label,
        label: (c) => ` ${c.parsed.y} ml`,
      },
    }),
  });

  // 2. Pañales
  const heces = sumarPorDia(cache.panales, 'fecha_hora', (r) => (r.heces ? 1 : 0));
  const orina = sumarPorDia(cache.panales, 'fecha_hora', (r) => (r.orina ? 1 : 0));
  const typePan = chartTypes.panales || 'bar';
  const optsPan = baseChartOpts({
    callbacks: {
      title: (items) => dias[items[0].dataIndex]?.fullDate || items[0].label,
    },
  });
  optsPan.plugins.legend = {
    display: true,
    position: 'top',
    labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, color: cssVar('--text-2'), font: { size: 11 } },
  };

  if (typePan === 'bar') {
    optsPan.scales.x.stacked = true;
    optsPan.scales.y.stacked = true;
    charts.panales = new Chart($('chartPanales'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Orina', data: dias.map((d) => orina[d.key] || 0), backgroundColor: s.azul, borderColor: surface, borderWidth: 2, ...BAR, borderRadius: 3 },
          { label: 'Heces', data: dias.map((d) => heces[d.key] || 0), backgroundColor: s.ambar, borderColor: surface, borderWidth: 2, ...BAR, borderRadius: 3 },
        ],
      },
      options: optsPan,
    });
  } else {
    charts.panales = new Chart($('chartPanales'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Orina', data: dias.map((d) => orina[d.key] || 0), borderColor: s.azul, backgroundColor: s.azul, ...LINEA },
          { label: 'Heces', data: dias.map((d) => heces[d.key] || 0), borderColor: s.ambar, backgroundColor: s.ambar, ...LINEA },
        ],
      },
      options: optsPan,
    });
  }

  // 4. Sueño
  const sueno = {};
  (cache.sueno || []).forEach((r) => tramosPorDia(r).forEach((t) => { sueno[t.key] = (sueno[t.key] || 0) + t.mins; }));
  const typeSueno = chartTypes.sueno || 'bar';
  charts.sueno = new Chart($('chartSueno'), {
    type: typeSueno,
    data: {
      labels,
      datasets: [{
        label: 'Sueño (horas)',
        data: dias.map((d) => Math.round(((sueno[d.key] || 0) / 60) * 10) / 10),
        backgroundColor: s.violeta,
        borderColor: s.violeta,
        ...(typeSueno === 'bar' ? BAR : LINEA),
      }],
    },
    options: baseChartOpts({
      callbacks: {
        title: (items) => dias[items[0].dataIndex]?.fullDate || items[0].label,
        label: (c) => ` ${fmtDur(c.parsed.y * 60)}`,
      },
    }),
  });
  if (statsSubTab === 'crecimiento') {
    renderChartsCrecimiento();
  }
}

// ---------- Submódulo de Curvas de Crecimiento MINSAL / OMS (0 a 24 meses) ----------
let statsSubTab = localStorage.getItem('stats_subtab') || 'rutina';
let crecimientoIndFiltro = 'todos';

// Tablas oficiales MINSAL / OMS (extraídas de Patrones de Crecimiento para la Evaluación Nutricional)
// Formato de cada punto: [mes_o_cm, -2DE, -1DE, Mediana, +1DE, +2DE]
const PATRONES_MINSAL = {
  nino: {
    pe: [
      [0, 2.5, 2.9, 3.3, 3.9, 4.4], [1, 3.4, 3.9, 4.5, 5.1, 5.8], [2, 4.3, 4.9, 5.6, 6.3, 7.1],
      [3, 5.0, 5.7, 6.4, 7.2, 8.0], [4, 5.6, 6.2, 7.0, 7.8, 8.7], [5, 6.0, 6.7, 7.5, 8.4, 9.3],
      [6, 6.4, 7.1, 7.9, 8.8, 9.8], [7, 6.7, 7.4, 8.3, 9.2, 10.3], [8, 6.9, 7.7, 8.6, 9.6, 10.7],
      [9, 7.1, 8.0, 8.9, 9.9, 11.0], [10, 7.4, 8.2, 9.2, 10.2, 11.4], [11, 7.6, 8.4, 9.4, 10.5, 11.7],
      [12, 7.7, 8.6, 9.6, 10.8, 12.0], [13, 7.9, 8.8, 9.9, 11.0, 12.3], [14, 8.1, 9.0, 10.1, 11.3, 12.6],
      [15, 8.3, 9.2, 10.3, 11.5, 12.8], [16, 8.4, 9.4, 10.5, 11.7, 13.1], [17, 8.6, 9.6, 10.7, 12.0, 13.4],
      [18, 8.8, 9.8, 10.9, 12.2, 13.7], [19, 8.9, 10.0, 11.1, 12.5, 13.9], [20, 9.1, 10.1, 11.3, 12.7, 14.2],
      [21, 9.2, 10.3, 11.5, 12.9, 14.5], [22, 9.4, 10.5, 11.8, 13.2, 14.7], [23, 9.5, 10.7, 12.0, 13.4, 15.0],
      [24, 9.7, 10.8, 12.2, 13.6, 15.3],
    ],
    te: [
      [0, 46.1, 48.0, 49.9, 51.8, 53.7], [1, 50.8, 52.8, 54.7, 56.7, 58.6], [2, 54.4, 56.4, 58.4, 60.4, 62.4],
      [3, 57.3, 59.4, 61.4, 63.5, 65.5], [4, 59.7, 61.8, 63.9, 66.0, 68.0], [5, 61.7, 63.8, 65.9, 68.0, 70.1],
      [6, 63.3, 65.5, 67.6, 69.8, 71.9], [7, 64.8, 67.0, 69.2, 71.3, 73.5], [8, 66.2, 68.4, 70.6, 72.8, 75.0],
      [9, 67.5, 69.7, 72.0, 74.2, 76.5], [10, 68.7, 71.0, 73.3, 75.6, 77.9], [11, 69.9, 72.2, 74.5, 76.9, 79.2],
      [12, 71.0, 73.4, 75.7, 78.1, 80.5], [13, 72.1, 74.5, 76.9, 79.3, 81.8], [14, 73.1, 75.6, 78.0, 80.5, 83.0],
      [15, 74.1, 76.6, 79.1, 81.7, 84.2], [16, 75.0, 77.6, 80.2, 82.8, 85.4], [17, 76.0, 78.6, 81.2, 83.9, 86.5],
      [18, 76.9, 79.6, 82.3, 85.0, 87.7], [19, 77.7, 80.5, 83.2, 86.0, 88.8], [20, 78.6, 81.4, 84.2, 87.0, 89.8],
      [21, 79.4, 82.3, 85.1, 88.0, 90.9], [22, 80.2, 83.1, 86.0, 89.0, 91.9], [23, 81.0, 83.9, 86.9, 89.9, 92.9],
      [24, 81.7, 84.8, 87.8, 90.9, 93.9],
    ],
    pce: [
      [0, 31.9, 33.2, 34.5, 35.7, 37.0], [1, 34.9, 36.1, 37.3, 38.5, 39.7], [2, 36.8, 38.0, 39.1, 40.3, 41.5],
      [3, 38.1, 39.3, 40.5, 41.7, 42.9], [4, 39.2, 40.4, 41.6, 42.8, 44.0], [5, 40.1, 41.4, 42.6, 43.8, 45.0],
      [6, 40.9, 42.1, 43.3, 44.6, 45.8], [7, 41.5, 42.7, 44.0, 45.2, 46.4], [8, 42.0, 43.2, 44.5, 45.8, 47.0],
      [9, 42.5, 43.7, 45.0, 46.3, 47.5], [10, 42.9, 44.1, 45.4, 46.7, 47.9], [11, 43.2, 44.5, 45.8, 47.0, 48.3],
      [12, 43.5, 44.8, 46.1, 47.4, 48.6], [13, 43.8, 45.0, 46.3, 47.6, 48.9], [14, 44.0, 45.3, 46.6, 47.9, 49.2],
      [15, 44.2, 45.5, 46.8, 48.1, 49.4], [16, 44.4, 45.7, 47.0, 48.3, 49.6], [17, 44.6, 45.9, 47.2, 48.5, 49.8],
      [18, 44.7, 46.0, 47.4, 48.7, 50.0], [19, 44.9, 46.2, 47.5, 48.9, 50.2], [20, 45.0, 46.4, 47.7, 49.0, 50.4],
      [21, 45.2, 46.5, 47.8, 49.2, 50.5], [22, 45.3, 46.6, 48.0, 49.3, 50.7], [23, 45.4, 46.8, 48.1, 49.5, 50.8],
      [24, 45.5, 46.9, 48.3, 49.6, 51.0],
    ],
    pt: [
      [45, 2.0, 2.2, 2.4, 2.7, 3.0], [50, 2.8, 3.0, 3.3, 3.6, 4.0], [55, 3.8, 4.2, 4.5, 5.0, 5.4],
      [60, 5.1, 5.5, 6.0, 6.5, 7.1], [65, 6.3, 6.9, 7.4, 8.1, 8.8], [70, 7.2, 7.8, 8.4, 9.2, 10.0],
      [75, 8.1, 8.8, 9.5, 10.3, 11.3], [80, 9.0, 9.7, 10.6, 11.5, 12.6], [85, 10.0, 10.8, 11.7, 12.8, 14.0],
      [90, 11.0, 11.9, 12.9, 14.1, 15.4], [95, 12.0, 13.0, 14.1, 15.4, 16.9],
    ],
  },
  nina: {
    pe: [
      [0, 2.4, 2.8, 3.2, 3.7, 4.2], [1, 3.2, 3.6, 4.2, 4.8, 5.5], [2, 3.9, 4.5, 5.1, 5.8, 6.6],
      [3, 4.5, 5.2, 5.8, 6.6, 7.5], [4, 5.0, 5.7, 6.4, 7.3, 8.2], [5, 5.4, 6.1, 6.9, 7.8, 8.8],
      [6, 5.7, 6.5, 7.3, 8.2, 9.3], [7, 6.0, 6.8, 7.6, 8.6, 9.8], [8, 6.3, 7.0, 7.9, 9.0, 10.2],
      [9, 6.5, 7.3, 8.2, 9.3, 10.5], [10, 6.7, 7.5, 8.5, 9.6, 10.9], [11, 6.9, 7.7, 8.7, 9.9, 11.2],
      [12, 7.0, 7.9, 8.9, 10.1, 11.5], [13, 7.2, 8.1, 9.2, 10.4, 11.8], [14, 7.4, 8.3, 9.4, 10.6, 12.1],
      [15, 7.6, 8.5, 9.6, 10.9, 12.4], [16, 7.7, 8.7, 9.8, 11.1, 12.6], [17, 7.9, 8.9, 10.0, 11.4, 12.9],
      [18, 8.1, 9.1, 10.2, 11.6, 13.2], [19, 8.2, 9.2, 10.4, 11.8, 13.5], [20, 8.4, 9.4, 10.6, 12.1, 13.7],
      [21, 8.6, 9.6, 10.9, 12.3, 14.0], [22, 8.7, 9.8, 11.1, 12.5, 14.3], [23, 8.9, 10.0, 11.3, 12.8, 14.6],
      [24, 9.0, 10.2, 11.5, 13.0, 14.8],
    ],
    te: [
      [0, 45.4, 47.3, 49.1, 51.0, 52.9], [1, 49.8, 51.7, 53.7, 55.6, 57.6], [2, 53.0, 55.0, 57.1, 59.1, 61.1],
      [3, 55.6, 57.7, 59.8, 61.9, 64.0], [4, 57.8, 59.9, 62.1, 64.3, 66.4], [5, 59.6, 61.8, 64.0, 66.2, 68.5],
      [6, 61.2, 63.5, 65.7, 68.0, 70.3], [7, 62.7, 65.0, 67.3, 69.6, 71.9], [8, 64.0, 66.4, 68.7, 71.1, 73.5],
      [9, 65.3, 67.7, 70.1, 72.6, 75.0], [10, 66.5, 69.0, 71.5, 73.9, 76.4], [11, 67.7, 70.3, 72.8, 75.3, 77.8],
      [12, 68.9, 71.4, 74.0, 76.6, 79.2], [13, 70.0, 72.6, 75.2, 77.8, 80.5], [14, 71.0, 73.7, 76.4, 79.1, 81.7],
      [15, 72.0, 74.8, 77.5, 80.2, 83.0], [16, 73.0, 75.8, 78.6, 81.4, 84.2], [17, 74.0, 76.8, 79.7, 82.5, 85.4],
      [18, 74.9, 77.8, 80.7, 83.6, 86.5], [19, 75.8, 78.8, 81.7, 84.7, 87.6], [20, 76.7, 79.7, 82.7, 85.7, 88.7],
      [21, 77.5, 80.6, 83.7, 86.7, 89.8], [22, 78.4, 81.5, 84.6, 87.7, 90.8], [23, 79.2, 82.3, 85.5, 88.7, 91.9],
      [24, 80.0, 83.2, 86.4, 89.6, 92.9],
    ],
    pce: [
      [0, 31.5, 32.7, 33.9, 35.1, 36.2], [1, 34.2, 35.4, 36.5, 37.7, 38.9], [2, 35.8, 37.0, 38.3, 39.5, 40.7],
      [3, 37.1, 38.3, 39.5, 40.8, 42.0], [4, 38.1, 39.3, 40.6, 41.8, 43.1], [5, 38.9, 40.2, 41.5, 42.7, 44.0],
      [6, 39.6, 40.9, 42.2, 43.5, 44.8], [7, 40.2, 41.5, 42.8, 44.1, 45.5], [8, 40.7, 42.0, 43.4, 44.7, 46.0],
      [9, 41.2, 42.5, 43.8, 45.2, 46.5], [10, 41.5, 42.9, 44.2, 45.6, 46.9], [11, 41.9, 43.2, 44.6, 45.9, 47.3],
      [12, 42.2, 43.5, 44.9, 46.3, 47.6], [13, 42.5, 43.8, 45.2, 46.6, 47.9], [14, 42.7, 44.1, 45.4, 46.8, 48.2],
      [15, 42.9, 44.3, 45.7, 47.1, 48.4], [16, 43.1, 44.5, 45.9, 47.3, 48.6], [17, 43.3, 44.7, 46.1, 47.5, 48.8],
      [18, 43.5, 44.9, 46.2, 47.6, 49.0], [19, 43.7, 45.1, 46.4, 47.8, 49.2], [20, 43.8, 45.2, 46.6, 48.0, 49.4],
      [21, 44.0, 45.4, 46.7, 48.1, 49.5], [22, 44.1, 45.5, 46.9, 48.3, 49.7], [23, 44.3, 45.7, 47.0, 48.4, 49.9],
      [24, 44.4, 45.8, 47.2, 48.6, 50.0],
    ],
    pt: [
      [45, 2.1, 2.3, 2.5, 2.7, 3.0], [50, 2.8, 3.1, 3.4, 3.7, 4.0], [55, 3.8, 4.2, 4.5, 5.0, 5.5],
      [60, 5.0, 5.4, 5.9, 6.4, 7.0], [65, 6.1, 6.6, 7.2, 7.9, 8.7], [70, 6.9, 7.5, 8.2, 9.0, 9.9],
      [75, 7.7, 8.4, 9.1, 10.0, 11.0], [80, 8.6, 9.3, 10.1, 11.0, 12.1], [85, 9.6, 10.4, 11.3, 12.3, 13.5],
      [90, 10.6, 11.6, 12.6, 13.8, 15.1], [95, 11.7, 12.7, 13.9, 15.2, 16.6],
    ],
  },
};

function parseDecimalComa(val) {
  if (val == null || val === '') return null;
  const clean = String(val).trim().replace(/,/g, '.');
  const n = Number(clean);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

function fmtDecimalComa(val) {
  if (val == null || val === '') return '';
  const n = Number(String(val).trim().replace(/,/g, '.'));
  if (!Number.isFinite(n) || n <= 0) return '';
  const rounded = Math.round(n * 100) / 100;
  return String(rounded).replace('.', ',');
}

function vincularInputDecimalComa(inputEl) {
  if (!inputEl || inputEl.dataset.decimalComaBound === '1') return;
  inputEl.dataset.decimalComaBound = '1';
  inputEl.addEventListener('input', () => {
    let v = inputEl.value.replace(/\./g, ',').replace(/[^0-9,]/g, '');
    const parts = v.split(',');
    if (parts.length > 2) {
      v = parts[0] + ',' + parts.slice(1).join('');
    }
    const [entero, dec] = v.split(',');
    if (dec !== undefined) {
      v = `${entero},${dec.slice(0, 2)}`;
    }
    if (inputEl.value !== v) inputEl.value = v;
  });
}

function obtenerSexoBebe() {
  const guardado = (bebe?.sexo || localStorage.getItem('nebu_bebe_sexo') || '').toLowerCase();
  if (guardado === 'nina' || guardado === 'nino') return guardado;
  if (String(bebe?.codigo || '').trim().toUpperCase() === '5D5005' || (bebe?.nombre_completo || '').toLowerCase().includes('marina')) {
    return 'nina';
  }
  return 'nino';
}

function interpolarCurvaMinsal(tabla, xVal) {
  if (!tabla || !tabla.length) return null;
  if (xVal <= tabla[0][0]) return tabla[0].slice(1);
  if (xVal >= tabla[tabla.length - 1][0]) return tabla[tabla.length - 1].slice(1);
  for (let i = 0; i < tabla.length - 1; i++) {
    const a = tabla[i];
    const b = tabla[i + 1];
    if (xVal >= a[0] && xVal <= b[0]) {
      const t = (xVal - a[0]) / (b[0] - a[0] || 1);
      return [1, 2, 3, 4, 5].map((idx) => Math.round((a[idx] + (b[idx] - a[idx]) * t) * 100) / 100);
    }
  }
  return tabla[0].slice(1);
}

function evaluarEstadoNutricionalMinsal(mesesEdad, pesoKg, tallaCm, perimCm, sexoKey) {
  const pat = PATRONES_MINSAL[sexoKey === 'nina' ? 'nina' : 'nino'];
  const res = {
    nutricional: { texto: 'Sin datos', color: 'var(--muted)' },
    estatural: { texto: 'Sin datos', color: 'var(--muted)' },
    cefalico: { texto: 'Sin datos', color: 'var(--muted)' },
  };

  if (pesoKg > 0 && mesesEdad != null) {
    const refPE = interpolarCurvaMinsal(pat.pe, mesesEdad);
    const refPT = tallaCm > 0 ? interpolarCurvaMinsal(pat.pt, tallaCm) : null;
    // Norma MINSAL (< 1 año usa P/E salvo que P/T >= +1DE; >= 1 año usa P/T)
    const usarPT = (mesesEdad >= 12 && refPT) || (refPT && pesoKg >= refPT[3]);
    const ref = usarPT ? refPT : refPE;
    const indNombre = usarPT ? 'P/T' : 'P/E';
    if (ref) {
      if (pesoKg <= ref[0]) res.nutricional = { texto: `Desnutrición (${indNombre} ≤ -2 DE)`, color: '#ef4444' };
      else if (pesoKg <= ref[1]) res.nutricional = { texto: `Riesgo de Desnutrir (${indNombre} -1 a -2 DE)`, color: '#f59e0b' };
      else if (pesoKg >= ref[4]) res.nutricional = { texto: `Obesidad (${indNombre} ≥ +2 DE)`, color: '#ef4444' };
      else if (pesoKg >= ref[3]) res.nutricional = { texto: `Sobrepeso (${indNombre} +1 a +2 DE)`, color: '#f59e0b' };
      else res.nutricional = { texto: `Normal / Eutrófico (${indNombre})`, color: '#199e70' };
    }
  }

  if (tallaCm > 0 && mesesEdad != null) {
    const refTE = interpolarCurvaMinsal(pat.te, mesesEdad);
    if (refTE) {
      if (tallaCm <= refTE[0]) res.estatural = { texto: 'Talla Baja (T/E ≤ -2 DE)', color: '#ef4444' };
      else if (tallaCm <= refTE[1]) res.estatural = { texto: 'Talla Normal Baja (T/E)', color: '#f59e0b' };
      else if (tallaCm >= refTE[4]) res.estatural = { texto: 'Talla Alta (T/E ≥ +2 DE)', color: '#3987e5' };
      else if (tallaCm >= refTE[3]) res.estatural = { texto: 'Talla Normal Alta (T/E)', color: '#199e70' };
      else res.estatural = { texto: 'Talla Normal (T/E)', color: '#199e70' };
    }
  }

  if (perimCm > 0 && mesesEdad != null) {
    const refPCE = interpolarCurvaMinsal(pat.pce, mesesEdad);
    if (refPCE) {
      if (perimCm <= refPCE[0]) res.cefalico = { texto: 'Microcefalia (PCe/E ≤ -2 DE)', color: '#ef4444' };
      else if (perimCm >= refPCE[4]) res.cefalico = { texto: 'Macrocefalia (PCe/E ≥ +2 DE)', color: '#ef4444' };
      else res.cefalico = { texto: 'Normal (PCe/E entre ±2 DE)', color: '#199e70' };
    }
  }

  return res;
}

function crearDatasetsCurvaMinsal(tabla, puntosBebe, unidadY) {
  const mkLineaRef = (label, colIdx, color, dash, width = 1.6) => ({
    label,
    data: tabla.map((r) => ({ x: r[0], y: r[colIdx] })),
    borderColor: color,
    backgroundColor: 'transparent',
    borderWidth: width,
    borderDash: dash,
    pointRadius: 0,
    pointHoverRadius: 3,
    tension: 0.32,
  });

  return [
    mkLineaRef('+2 DE', 5, 'rgba(239, 68, 68, 0.75)', [5, 4], 1.5),
    mkLineaRef('+1 DE', 4, 'rgba(245, 158, 11, 0.78)', [4, 4], 1.5),
    mkLineaRef('Mediana (0 DE)', 3, '#10b981', [], 2.3),
    mkLineaRef('-1 DE', 2, 'rgba(245, 158, 11, 0.78)', [4, 4], 1.5),
    mkLineaRef('-2 DE', 1, 'rgba(239, 68, 68, 0.75)', [5, 4], 1.5),
    {
      label: `★ ${bebe?.nombre || 'Mi bebé'} (${unidadY})`,
      data: puntosBebe,
      borderColor: '#38bdf8',
      backgroundColor: '#38bdf8',
      borderWidth: 3,
      pointRadius: 5.5,
      pointHoverRadius: 7.5,
      pointBackgroundColor: '#ffffff',
      pointBorderColor: '#0284c7',
      pointBorderWidth: 2.5,
      tension: 0.25,
    },
  ];
}

function optsCurvaMinsal(xLabel, yLabel, unidadY) {
  const opts = baseChartOpts({
    callbacks: {
      title: (items) => {
        const raw = items[0]?.raw;
        const xStr = String(raw?.x ?? items[0]?.parsed?.x ?? '').replace('.', ',');
        if (raw?.ctrlLabel) return `${raw.ctrlLabel} (${xStr} ${xLabel})`;
        return `${xStr} ${xLabel}`;
      },
      label: (c) => ` ${c.dataset.label}: ${String(c.parsed.y).replace('.', ',')} ${unidadY}`,
    },
  });
  opts.scales.x = {
    type: 'linear',
    title: { display: true, text: xLabel, color: cssVar('--text-2'), font: { size: 11, weight: '700' } },
    grid: { color: cssVar('--border') },
    ticks: { color: cssVar('--muted'), font: { size: 10 }, stepSize: xLabel.includes('cm') ? 5 : 2 },
  };
  opts.scales.y.title = { display: true, text: yLabel, color: cssVar('--text-2'), font: { size: 11, weight: '700' } };
  opts.scales.y.beginAtZero = false;
  opts.plugins.legend = {
    display: true,
    position: 'top',
    labels: { usePointStyle: true, boxWidth: 8, boxHeight: 8, color: cssVar('--text-2'), font: { size: 10 } },
  };
  return opts;
}

function renderChartsCrecimiento() {
  if (!$('statsPanelCrecimiento')) return;
  ['crecPE', 'crecTE', 'crecPCE', 'crecPT'].forEach((k) => {
    if (charts[k]) { charts[k].destroy(); delete charts[k]; }
  });

  const sexo = obtenerSexoBebe();
  $('crecSexoNino')?.classList.toggle('active', sexo === 'nino');
  $('crecSexoNina')?.classList.toggle('active', sexo === 'nina');

  const pat = PATRONES_MINSAL[sexo];
  const controlesRealizados = typeof obtenerControlesConMediciones === 'function'
    ? obtenerControlesConMediciones()
    : [];

  const ptsPE = controlesRealizados
    .filter((c) => c.peso_kg > 0)
    .map((c) => ({ x: c.meses, y: Number(c.peso_kg), ctrlLabel: c.label || c.nombre }));
  const ptsTE = controlesRealizados
    .filter((c) => c.talla_cm > 0)
    .map((c) => ({ x: c.meses, y: Number(c.talla_cm), ctrlLabel: c.label || c.nombre }));
  const ptsPCE = controlesRealizados
    .filter((c) => (c.perimetro_cefalico_cm || c.perimetro_cm) > 0)
    .map((c) => ({ x: c.meses, y: Number(c.perimetro_cefalico_cm || c.perimetro_cm), ctrlLabel: c.label || c.nombre }));
  const ptsPT = controlesRealizados
    .filter((c) => c.talla_cm > 0 && c.peso_kg > 0)
    .map((c) => ({ x: Number(c.talla_cm), y: Number(c.peso_kg), ctrlLabel: c.label || c.nombre }));

  const ult = controlesRealizados[controlesRealizados.length - 1] || null;
  const diagWrap = $('crecimientoDiagnosticoWrap');
  if (diagWrap) {
    if (ult) {
      const ultPce = ult.perimetro_cefalico_cm || ult.perimetro_cm;
      const diag = evaluarEstadoNutricionalMinsal(ult.meses, ult.peso_kg, ult.talla_cm, ultPce, sexo);
      diagWrap.innerHTML = `
        <div class="crec-diag-item" style="border-left:4px solid ${diag.nutricional.color};">
          <small>⚖️ Estado Nutricional (${escapeHtml(ult.label || ult.nombre || 'Último control')})</small>
          <strong style="color:${diag.nutricional.color};">${escapeHtml(diag.nutricional.texto)}</strong>
          <small>${ult.peso_kg ? fmtDecimalComa(ult.peso_kg) + ' kg' : '—'}</small>
        </div>
        <div class="crec-diag-item" style="border-left:4px solid ${diag.estatural.color};">
          <small>📏 Calificación Estatural (T/E)</small>
          <strong style="color:${diag.estatural.color};">${escapeHtml(diag.estatural.texto)}</strong>
          <small>${ult.talla_cm ? fmtDecimalComa(ult.talla_cm) + ' cm' : '—'}</small>
        </div>
        <div class="crec-diag-item" style="border-left:4px solid ${diag.cefalico.color};">
          <small>🧠 Perímetro Cefálico (PCe/E)</small>
          <strong style="color:${diag.cefalico.color};">${escapeHtml(diag.cefalico.texto)}</strong>
          <small>${ultPce ? fmtDecimalComa(ultPce) + ' cm' : 'Pendiente de medir'}</small>
        </div>
      `;
    } else {
      diagWrap.innerHTML = `
        <div class="crec-diag-item" style="grid-column: 1 / -1;">
          <small>🩺 Controles de Niño Sano</small>
          <strong>Sin controles registrados todavía</strong>
          <small>Registra los datos de tu Control de Niño Sano en la pestaña Info para graficar la curva de tu bebé.</small>
        </div>
      `;
    }
  }

  const mapCards = {
    pe: $('cardChartCrecPE'),
    te: $('cardChartCrecTE'),
    pce: $('cardChartCrecPCE'),
    pt: $('cardChartCrecPT'),
  };
  for (const [k, card] of Object.entries(mapCards)) {
    if (card) card.classList.toggle('hidden', crecimientoIndFiltro !== 'todos' && crecimientoIndFiltro !== k);
  }

  if ($('chartCrecimientoPE')) {
    charts.crecPE = new Chart($('chartCrecimientoPE'), {
      type: 'line',
      data: { datasets: crearDatasetsCurvaMinsal(pat.pe, ptsPE, 'kg') },
      options: optsCurvaMinsal('meses', 'Peso (kg)', 'kg'),
    });
  }
  if ($('chartCrecimientoTE')) {
    charts.crecTE = new Chart($('chartCrecimientoTE'), {
      type: 'line',
      data: { datasets: crearDatasetsCurvaMinsal(pat.te, ptsTE, 'cm') },
      options: optsCurvaMinsal('meses', 'Longitud / Talla (cm)', 'cm'),
    });
  }
  if ($('chartCrecimientoPCE')) {
    charts.crecPCE = new Chart($('chartCrecimientoPCE'), {
      type: 'line',
      data: { datasets: crearDatasetsCurvaMinsal(pat.pce, ptsPCE, 'cm') },
      options: optsCurvaMinsal('meses', 'Perímetro Cefálico (cm)', 'cm'),
    });
  }
  if ($('chartCrecimientoPT')) {
    charts.crecPT = new Chart($('chartCrecimientoPT'), {
      type: 'line',
      data: { datasets: crearDatasetsCurvaMinsal(pat.pt, ptsPT, 'kg') },
      options: optsCurvaMinsal('cm de longitud', 'Peso (kg)', 'kg'),
    });
  }
}

function cambiarSubTabStats(sub) {
  statsSubTab = sub === 'crecimiento' ? 'crecimiento' : 'rutina';
  localStorage.setItem('stats_subtab', statsSubTab);
  $('statsTabRutinaBtn')?.classList.toggle('active', statsSubTab === 'rutina');
  $('statsTabCrecimientoBtn')?.classList.toggle('active', statsSubTab === 'crecimiento');
  $('statsPanelRutina')?.classList.toggle('hidden', statsSubTab !== 'rutina');
  $('statsPanelCrecimiento')?.classList.toggle('hidden', statsSubTab !== 'crecimiento');
  if (statsSubTab === 'crecimiento') renderChartsCrecimiento();
  else renderCharts();
}

$('statsTabRutinaBtn')?.addEventListener('click', () => cambiarSubTabStats('rutina'));
$('statsTabCrecimientoBtn')?.addEventListener('click', () => cambiarSubTabStats('crecimiento'));

$('crecimientoIndTabs')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-crec-ind]');
  if (!b) return;
  crecimientoIndFiltro = b.dataset.crecInd || 'todos';
  document.querySelectorAll('#crecimientoIndTabs .chip-filter').forEach((el) => {
    el.classList.toggle('active', el.dataset.crecInd === crecimientoIndFiltro);
  });
  renderChartsCrecimiento();
});

document.querySelectorAll('[data-sexo-pat]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const nuevoSexo = btn.dataset.sexoPat === 'nina' ? 'nina' : 'nino';
    localStorage.setItem('nebu_bebe_sexo', nuevoSexo);
    if (bebe) bebe.sexo = nuevoSexo;
    if ($('infoSexo')) $('infoSexo').value = nuevoSexo;
    renderChartsCrecimiento();
  });
});

// ---------- Tabs, Permisos de Módulos y Administrador (5D5005) ----------
const CODIGO_ADMIN_BEBE = '5D5005';
const MODULOS_PRINCIPALES_DEFAULT = ['stats', 'leche', 'panales', 'comidas', 'sueno', 'info'];

const TABS = {
  stats: { icon: '📊', label: 'Stats' },
  alertas: { icon: '🚨', label: 'Alertas' },
  leche: { icon: '🍼', label: 'Leche' },
  comidas: { icon: '🍽️', label: 'Comidas' },
  vitaminas: { icon: '💊', label: 'Vitaminas' },
  panales: { icon: '🧷', label: 'Pañales' },
  sueno: { icon: '😴', label: 'Sueño' },
  info: { icon: '👶', label: 'Info' },
  bitacora: { icon: '📖', label: 'Bitácora' },
  juegos: { icon: '🧸', label: 'Juegos' },
};

const ORDEN_DEFAULT = ['stats', 'alertas', 'leche', 'comidas', 'vitaminas', 'panales', 'sueno', 'info', 'bitacora', 'juegos'];

function esAdminBebe() {
  if (!bebe) return false;
  const cod = String(bebe.codigo || '').trim().toUpperCase();
  return cod === CODIGO_ADMIN_BEBE || bebe.es_admin === true || bebe.whatsapp_config?.es_admin === true;
}

function tieneWspYAlertasDesbloqueado() {
  if (esAdminBebe()) return true;
  return Boolean(bebe?.wsp_desbloqueado || bebe?.whatsapp_config?.wsp_desbloqueado);
}

function obtenerModulosDesbloqueados() {
  if (!bebe || esAdminBebe()) return ORDEN_DEFAULT.slice();
  const desdeBebe = Array.isArray(bebe.modulos_desbloqueados)
    ? bebe.modulos_desbloqueados
    : (Array.isArray(bebe.whatsapp_config?.modulos_desbloqueados) ? bebe.whatsapp_config.modulos_desbloqueados : null);
  const base = desdeBebe
    ? Array.from(new Set([...MODULOS_PRINCIPALES_DEFAULT, ...desdeBebe.filter((k) => TABS[k])]))
    : MODULOS_PRINCIPALES_DEFAULT.slice();
  if (!tieneWspYAlertasDesbloqueado()) {
    return base.filter((k) => k !== 'alertas');
  }
  return base.length ? base : MODULOS_PRINCIPALES_DEFAULT.slice();
}

function leerVisibilidadTabs() {
  const desbloqueados = new Set(obtenerModulosDesbloqueados());
  try {
    const raw = localStorage.getItem(`visibilidad_tabs_${bebe?.codigo || 'default'}`) || localStorage.getItem('visibilidad_tabs');
    const guardado = JSON.parse(raw || 'null');
    if (Array.isArray(guardado)) {
      const filtrados = guardado.filter((k) => desbloqueados.has(k));
      return filtrados.length ? filtrados : Array.from(desbloqueados);
    }
  } catch {}
  if (Array.isArray(bebe?.modulos_visibles)) {
    const filtrados = bebe.modulos_visibles.filter((k) => desbloqueados.has(k));
    if (filtrados.length) return filtrados;
  }
  return Array.from(desbloqueados);
}

function guardarVisibilidadTabs(listaVisibles) {
  const validos = listaVisibles.filter((k) => TABS[k]);
  const final = validos.length ? validos : ['stats'];
  localStorage.setItem('visibilidad_tabs', JSON.stringify(final));
  if (bebe?.codigo) {
    localStorage.setItem(`visibilidad_tabs_${bebe.codigo}`, JSON.stringify(final));
  }
}

function leerOrdenTabs() {
  try {
    const guardado = JSON.parse(localStorage.getItem('orden_tabs') || 'null');
    if (Array.isArray(guardado)) {
      const validos = guardado.filter((k) => TABS[k]);
      const faltantes = ORDEN_DEFAULT.filter((k) => !validos.includes(k));
      return [...validos, ...faltantes];
    }
  } catch {}
  return ORDEN_DEFAULT.slice();
}

function obtenerTabsActivasBarra() {
  const desbloqueados = new Set(obtenerModulosDesbloqueados());
  const visibles = new Set(leerVisibilidadTabs());
  const orden = leerOrdenTabs().filter((k) => desbloqueados.has(k) && visibles.has(k));
  return orden.length ? orden : ['stats'];
}

function renderTabbar() {
  const orden = obtenerTabsActivasBarra();
  const barra = orden.slice(0, 4);
  const mas = orden.slice(4);

  let html = barra
    .map((k) => {
      const isAlerta = k === 'alertas' && window.conteoAlertasActivas > 0;
      const badge = isAlerta ? `<span class="tab-badge" style="position:absolute; top:2px; right:6px; background:#ef4444; color:#fff; border-radius:10px; font-size:0.65rem; padding:1px 5px; font-weight:800; line-height:1.2;">${window.conteoAlertasActivas}</span>` : '';
      return `<button class="tab-btn${k === currentTab ? ' active' : ''}" data-tab="${k}" style="position:relative;"><span>${TABS[k].icon}</span>${TABS[k].label}${badge}</button>`;
    })
    .join('');

  if (mas.length) {
    const enMas = mas.includes(currentTab);
    const iconoActivo = enMas ? TABS[currentTab].icon : '⋯';
    const labelActivo = enMas ? TABS[currentTab].label : 'Más';
    const hayAlertasEnMas = mas.includes('alertas') && window.conteoAlertasActivas > 0;
    const badgeMas = hayAlertasEnMas ? `<span class="tab-badge" style="position:absolute; top:2px; right:6px; background:#ef4444; color:#fff; border-radius:10px; font-size:0.65rem; padding:1px 5px; font-weight:800; line-height:1.2;">!</span>` : '';
    html += `<button class="tab-btn${enMas ? ' active' : ''}" id="tabMasBtn" aria-haspopup="true" style="position:relative;"><span>${iconoActivo}</span>${labelActivo}${badgeMas}</button>`;
    html += `<div class="tab-menu hidden" id="tabMenu">${mas
      .map((k) => {
        const isAlerta = k === 'alertas' && window.conteoAlertasActivas > 0;
        const badge = isAlerta ? `<span class="tab-badge" style="margin-left:auto; background:#ef4444; color:#fff; border-radius:10px; font-size:0.65rem; padding:1px 5px; font-weight:800;">${window.conteoAlertasActivas}</span>` : '';
        return `<button class="tab-btn tab-menu-item${k === currentTab ? ' active' : ''}" data-tab="${k}" style="display:flex; align-items:center; gap:6px;"><span>${TABS[k].icon}</span>${TABS[k].label}${badge}</button>`;
      })
      .join('')}</div>`;
  }
  $('tabbar').innerHTML = html;
}

// ---------- Módulo de Comidas: Plato Dinámico Semanal, Catálogo con Imágenes e Historial + Alergias ----------
const SYSTEM_COMIDA_PLATO = '__comida_plato__';
const SYSTEM_COMIDA_CUSTOM = '__comida_custom__';

const GRUPOS_COMIDA = [
  {
    key: 'verdura',
    nombre: 'Verdura',
    icono: '🥦',
    color: '#2d6a4f',
    nutrientes: 'Vitamina C (tomate, brócoli, pimentón, limón), Vitamina A (espinaca, acelga, pimentón, zapallo, zanahoria), Hierro (espinaca, acelga, kale)',
    tip: 'Frutas y verduras se pueden introducir en pequeñas cantidades en todas las comidas. La vitamina C duplica la absorción de hierro.',
  },
  {
    key: 'fruta',
    nombre: 'Fruta',
    icono: '🍌',
    color: '#f4a261',
    nutrientes: 'Fibra, agua y Vitamina C',
    tip: 'Combinar frutas ricas en vitamina C con fuentes de hierro para mejorar su absorción.',
  },
  {
    key: 'proteina',
    nombre: 'Proteína',
    icono: '🫘',
    color: '#4a7c59',
    nutrientes: 'Proteínas, Hierro, Zinc',
    tip: 'Ofrecer diariamente, siempre en almuerzo y cena.',
  },
  {
    key: 'grasa',
    nombre: 'Grasa saludable',
    icono: '🥑',
    color: '#588157',
    nutrientes: 'Calorías y grasas ricas en Omega 3 (chía, linaza, canola, nueces, cáñamo y pescados grasos como jurel)',
    tip: 'Todas las comidas deben contener fuentes de grasas saludables.',
  },
  {
    key: 'cereal',
    nombre: 'Cereal / Tubérculo',
    icono: '🍚',
    color: '#9c7a44',
    nutrientes: 'Energía (carbohidratos complejos)',
    tip: 'Es clave en el aporte de calorías diariamente; se integran en todos los tiempos de comidas.',
  },
];

function normalizarItemAlimento(item) {
  const base = String(item.nombreBase || item.nombre || '')
    .replace(/[\s🌾🦷🌿❗]+$/gu, '')
    .trim();
  const iconos = [
    item.fibra ? '🌾' : '',
    item.calcio ? '🦷' : '',
    item.hierro ? '🌿' : '',
    item.alergeno ? '❗' : '',
  ].filter(Boolean).join('');
  return {
    ...item,
    nombreBase: base,
    nombre: iconos ? `${base} ${iconos}` : base,
  };
}

const CATALOGO_ALIMENTOS_RAW = [
  // 1. Verduras (26 alimentos según tabla maestra)
  { id: 'acelga', nombre: 'Acelga', grupo: 'verdura', forma: 'hoja', c1: '#166534', c2: '#e2e8f0', calcio: true, hierro: true },
  { id: 'albahaca_verdura', nombre: 'Albahaca', grupo: 'verdura', forma: 'hierba', c1: '#16a34a', c2: '#86efac', calcio: true, hierro: true },
  { id: 'alcachofa', nombre: 'Alcachofa', grupo: 'verdura', forma: 'alcachofa', c1: '#4d7c0f', c2: '#a3e635', fibra: true, hierro: true },
  { id: 'apio', nombre: 'Apio', grupo: 'verdura', forma: 'esparrago', c1: '#65a30d', c2: '#bef264', fibra: true },
  { id: 'berenjena', nombre: 'Berenjena', grupo: 'verdura', forma: 'berenjena', c1: '#581c87', c2: '#22c55e' },
  { id: 'beterraga', nombre: 'Beterraga', grupo: 'verdura', forma: 'bulbo', c1: '#881337', c2: '#be185d', fibra: true },
  { id: 'brocoli', nombre: 'Brócoli', grupo: 'verdura', forma: 'brocoli', c1: '#2e8b57', c2: '#74c69d', fibra: true, calcio: true, hierro: true },
  { id: 'bruselas', nombre: 'Bruselas', grupo: 'verdura', forma: 'bolitas', c1: '#4d7c0f', c2: '#bef264', fibra: true, hierro: true },
  { id: 'cebolla', nombre: 'Cebolla', grupo: 'verdura', forma: 'bulbo', c1: '#d97706', c2: '#fef3c7' },
  { id: 'champinon', nombre: 'Champiñón', grupo: 'verdura', forma: 'hongo', c1: '#d6d3d1', c2: '#78716c' },
  { id: 'cilantro_verdura', nombre: 'Cilantro', grupo: 'verdura', forma: 'hierba', c1: '#15803d', c2: '#4ade80', hierro: true },
  { id: 'coliflor', nombre: 'Coliflor', grupo: 'verdura', forma: 'brocoli', c1: '#e2e8f0', c2: '#4ade80', fibra: true },
  { id: 'esparrago', nombre: 'Espárrago', grupo: 'verdura', forma: 'esparrago', c1: '#15803d', c2: '#86efac', fibra: true, hierro: true },
  { id: 'espinaca', nombre: 'Espinaca', grupo: 'verdura', forma: 'hoja', c1: '#15803d', c2: '#4ade80', calcio: true, hierro: true },
  { id: 'kale', nombre: 'Kale', grupo: 'verdura', forma: 'hoja', c1: '#14532d', c2: '#86efac', calcio: true, hierro: true },
  { id: 'lechuga', nombre: 'Lechuga', grupo: 'verdura', forma: 'alcachofa', c1: '#4ade80', c2: '#bbf7d0' },
  { id: 'pepino', nombre: 'Pepino', grupo: 'verdura', forma: 'calabacin', c1: '#15803d', c2: '#bbf7d0' },
  { id: 'perejil_verdura', nombre: 'Perejil', grupo: 'verdura', forma: 'hierba', c1: '#166534', c2: '#86efac', hierro: true },
  { id: 'pimenton', nombre: 'Pimentón', grupo: 'verdura', forma: 'pimenton', c1: '#dc2626', c2: '#22c55e' },
  { id: 'porotos_verdes', nombre: 'Poroto Verde', grupo: 'verdura', forma: 'vainas', c1: '#22c55e', c2: '#15803d', fibra: true, hierro: true },
  { id: 'puerro', nombre: 'Puerro', grupo: 'verdura', forma: 'esparrago', c1: '#4d7c0f', c2: '#f1f5f9', fibra: true, calcio: true },
  { id: 'rabanos', nombre: 'Rábanos', grupo: 'verdura', forma: 'bulbo', c1: '#e11d48', c2: '#fecdd3' },
  { id: 'repollo', nombre: 'Repollo', grupo: 'verdura', forma: 'alcachofa', c1: '#65a30d', c2: '#d9f99d', fibra: true },
  { id: 'tomate', nombre: 'Tomate', grupo: 'verdura', forma: 'tomate', c1: '#ef4444', c2: '#22c55e' },
  { id: 'zanahoria', nombre: 'Zanahoria', grupo: 'verdura', forma: 'zanahoria', c1: '#f97316', c2: '#22c55e' },
  { id: 'zapallo', nombre: 'Zapallo Camote', grupo: 'verdura', forma: 'zapallo', c1: '#ea580c', c2: '#fb923c' },
  { id: 'zapallo_italiano', nombre: 'Zapallo Italiano', grupo: 'verdura', forma: 'calabacin', c1: '#16a34a', c2: '#bbf7d0' },

  // 2. Frutas (35 alimentos según tabla maestra y tabla de fibra/calcio)
  { id: 'arandanos', nombre: 'Arándanos', grupo: 'fruta', forma: 'berries', c1: '#3730a3', c2: '#6366f1' },
  { id: 'cereza', nombre: 'Cereza', grupo: 'fruta', forma: 'cereza', c1: '#be123c', c2: '#22c55e' },
  { id: 'chirimoya', nombre: 'Chirimoya', grupo: 'fruta', forma: 'alcachofa', c1: '#4d7c0f', c2: '#fef9c3' },
  { id: 'ciruela', nombre: 'Ciruela', grupo: 'fruta', forma: 'fruta_redonda', c1: '#6b21a8', c2: '#a855f7', fibra: true },
  { id: 'ciruela_hidratada', nombre: 'Ciruela hidratada', grupo: 'fruta', forma: 'fruta_redonda', c1: '#4c1d95', c2: '#7e22ce', fibra: true },
  { id: 'damasco', nombre: 'Damasco', grupo: 'fruta', forma: 'fruta_redonda', c1: '#f59e0b', c2: '#fde68a' },
  { id: 'datiles', nombre: 'Dátiles', grupo: 'fruta', forma: 'semillas', c1: '#78350f', c2: '#b45309', fibra: true, calcio: true },
  { id: 'durazno', nombre: 'Durazno Conservero', grupo: 'fruta', forma: 'fruta_redonda', c1: '#f97316', c2: '#fde047' },
  { id: 'durazno_peludo', nombre: 'Durazno Peludo', grupo: 'fruta', forma: 'fruta_redonda', c1: '#fb7185', c2: '#fdba74' },
  { id: 'durazno_platano', nombre: 'Durazno Plátano', grupo: 'fruta', forma: 'fruta_redonda', c1: '#facc15', c2: '#fb7185' },
  { id: 'frambuesas', nombre: 'Frambuesas', grupo: 'fruta', forma: 'berries', c1: '#e11d48', c2: '#fb7185', fibra: true },
  { id: 'frutilla', nombre: 'Frutilla', grupo: 'fruta', forma: 'frutilla', c1: '#e11d48', c2: '#22c55e' },
  { id: 'guinda', nombre: 'Guinda', grupo: 'fruta', forma: 'cereza', c1: '#881337', c2: '#16a34a' },
  { id: 'higo', nombre: 'Higo', grupo: 'fruta', forma: 'pera', c1: '#581c87', c2: '#f43f5e', fibra: true, calcio: true },
  { id: 'kiwi', nombre: 'Kiwi', grupo: 'fruta', forma: 'kiwi', c1: '#65a30d', c2: '#a16207', fibra: true },
  { id: 'mandarina', nombre: 'Mandarina', grupo: 'fruta', forma: 'citrico', c1: '#fb923c', c2: '#ffedd5' },
  { id: 'mango', nombre: 'Mango', grupo: 'fruta', forma: 'pera', c1: '#f59e0b', c2: '#ef4444' },
  { id: 'manzana', nombre: 'Manzana Roja', grupo: 'fruta', forma: 'manzana', c1: '#ef4444', c2: '#fef3c7', fibra: true },
  { id: 'manzana_verde', nombre: 'Manzana Verde', grupo: 'fruta', forma: 'manzana', c1: '#65a30d', c2: '#ecfccb', fibra: true },
  { id: 'manzana_cascara', nombre: 'Manzana con cáscara', grupo: 'fruta', forma: 'manzana', c1: '#dc2626', c2: '#86efac', fibra: true },
  { id: 'melon_calameno', nombre: 'Melón Calameño', grupo: 'fruta', forma: 'sandia', c1: '#fb923c', c2: '#4d7c0f' },
  { id: 'melon_tuna', nombre: 'Melón Tuna', grupo: 'fruta', forma: 'sandia', c1: '#bef264', c2: '#15803d' },
  { id: 'membrillo', nombre: 'Membrillo', grupo: 'fruta', forma: 'pera', c1: '#eab308', c2: '#fef08a', fibra: true },
  { id: 'moras', nombre: 'Moras', grupo: 'fruta', forma: 'berries', c1: '#312e81', c2: '#4c1d95', fibra: true },
  { id: 'naranja', nombre: 'Naranja', grupo: 'fruta', forma: 'citrico', c1: '#f97316', c2: '#fed7aa', fibra: true, calcio: true },
  { id: 'papaya', nombre: 'Papaya', grupo: 'fruta', forma: 'sandia', c1: '#f97316', c2: '#facc15' },
  { id: 'pepino_dulce', nombre: 'Pepino Dulce', grupo: 'fruta', forma: 'pera', c1: '#fde047', c2: '#9333ea' },
  { id: 'pera', nombre: 'Pera', grupo: 'fruta', forma: 'pera', c1: '#a3e635', c2: '#65a30d', fibra: true },
  { id: 'pera_piel', nombre: 'Pera con piel', grupo: 'fruta', forma: 'pera', c1: '#65a30d', c2: '#bef264', fibra: true },
  { id: 'pina', nombre: 'Piña', grupo: 'fruta', forma: 'pina', c1: '#eab308', c2: '#16a34a' },
  { id: 'platano', nombre: 'Plátano', grupo: 'fruta', forma: 'platano', c1: '#facc15', c2: '#fef08a' },
  { id: 'sandia', nombre: 'Sandía', grupo: 'fruta', forma: 'sandia', c1: '#ef4444', c2: '#16a34a' },
  { id: 'tuna', nombre: 'Tuna', grupo: 'fruta', forma: 'pina', c1: '#84cc16', c2: '#f97316', fibra: true },
  { id: 'uvas', nombre: 'Uva', grupo: 'fruta', forma: 'uvas', c1: '#7e22ce', c2: '#22c55e' },
  { id: 'limon', nombre: 'Limón (gotas)', grupo: 'fruta', forma: 'citrico', c1: '#eab308', c2: '#fef9c3' },

  // 3. Proteínas (18 alimentos: incluye Huevo Duro y todas las legumbres/proteínas de la tabla)
  { id: 'arvejas_amarillas', nombre: 'Arvejas Amarillas', grupo: 'proteina', forma: 'legumbres', c1: '#eab308', c2: '#fef08a', fibra: true, hierro: true },
  { id: 'arvejas_verdes', nombre: 'Arvejas Verdes', grupo: 'proteina', forma: 'bolitas', c1: '#16a34a', c2: '#86efac', fibra: true, hierro: true },
  { id: 'soya', nombre: 'Carne de Soya', grupo: 'proteina', forma: 'granos', c1: '#b45309', c2: '#fcd34d', fibra: true, calcio: true, hierro: true, alergeno: true },
  { id: 'garbanzos', nombre: 'Garbanzos', grupo: 'proteina', forma: 'legumbres', c1: '#d97706', c2: '#fde68a', fibra: true, calcio: true, hierro: true },
  { id: 'huevo', nombre: 'Huevo Duro', grupo: 'proteina', forma: 'huevo', c1: '#fef3c7', c2: '#f59e0b', hierro: true, alergeno: true },
  { id: 'lentejas', nombre: 'Lentejas Café', grupo: 'proteina', forma: 'legumbres', c1: '#92400e', c2: '#d97706', fibra: true, hierro: true },
  { id: 'lentejas_negras', nombre: 'Lentejas Negras', grupo: 'proteina', forma: 'legumbres', c1: '#1e293b', c2: '#64748b', fibra: true, hierro: true },
  { id: 'lentejas_rojas', nombre: 'Lentejas Rojas', grupo: 'proteina', forma: 'legumbres', c1: '#ea580c', c2: '#fdba74', fibra: true, hierro: true },
  { id: 'porotos', nombre: 'Porotos Allados', grupo: 'proteina', forma: 'frijol', c1: '#b45309', c2: '#fde68a', fibra: true, hierro: true },
  { id: 'porotos_blancos', nombre: 'Porotos Blancos', grupo: 'proteina', forma: 'frijol', c1: '#f1f5f9', c2: '#cbd5e1', fibra: true, calcio: true, hierro: true },
  { id: 'porotos_negros', nombre: 'Porotos Negros', grupo: 'proteina', forma: 'frijol', c1: '#1e293b', c2: '#475569', fibra: true, calcio: true, hierro: true },
  { id: 'porotos_rojos', nombre: 'Porotos Rojos', grupo: 'proteina', forma: 'frijol', c1: '#991b1b', c2: '#ef4444', fibra: true, hierro: true },
  { id: 'seitan', nombre: 'Seitán', grupo: 'proteina', forma: 'filete', c1: '#9a3412', c2: '#c2410c', hierro: true, alergeno: true },
  { id: 'tofu', nombre: 'Tofu', grupo: 'proteina', forma: 'cubos', c1: '#f8fafc', c2: '#cbd5e1', calcio: true, hierro: true, alergeno: true },
  { id: 'pollo', nombre: 'Pollo', grupo: 'proteina', forma: 'ave', c1: '#fdba74', c2: '#fed7aa', hierro: true },
  { id: 'carne', nombre: 'Vacuno / Carne', grupo: 'proteina', forma: 'filete', c1: '#b91c1c', c2: '#fca5a5', hierro: true },
  { id: 'pescado', nombre: 'Pescado / Jurel', grupo: 'proteina', forma: 'pez', c1: '#fb7185', c2: '#cbd5e1', hierro: true, alergeno: true },
  { id: 'mariscos', nombre: 'Mariscos cocidos', grupo: 'proteina', forma: 'marisco', c1: '#f97316', c2: '#fed7aa', hierro: true, alergeno: true },

  // 4. Grasas saludables (24 alimentos según tabla maestra y tabla de fibra/calcio/alérgenos)
  { id: 'aceite_canola', nombre: 'Aceite de Canola', grupo: 'grasa', forma: 'botella', c1: '#eab308', c2: '#fef9c3' },
  { id: 'aceite_chia', nombre: 'Aceite de Chía', grupo: 'grasa', forma: 'botella', c1: '#ca8a04', c2: '#fef08a' },
  { id: 'aceite_linaza', nombre: 'Aceite de Linaza', grupo: 'grasa', forma: 'botella', c1: '#d97706', c2: '#fde68a' },
  { id: 'almendra', nombre: 'Almendra', grupo: 'grasa', forma: 'nuez', c1: '#92400e', c2: '#fed7aa', fibra: true, calcio: true, hierro: true, alergeno: true },
  { id: 'aceite_oliva', nombre: 'AOEV', grupo: 'grasa', forma: 'botella', c1: '#84cc16', c2: '#ecfccb' },
  { id: 'avellana', nombre: 'Avellana', grupo: 'grasa', forma: 'nuez', c1: '#78350f', c2: '#d97706', calcio: true, hierro: true, alergeno: true },
  { id: 'avellana_europea', nombre: 'Avellana Europea', grupo: 'grasa', forma: 'nuez', c1: '#854d0e', c2: '#fde047', calcio: true, hierro: true, alergeno: true },
  { id: 'castana_caju', nombre: 'Castaña de Cajú', grupo: 'grasa', forma: 'nuez', c1: '#d97706', c2: '#fef3c7', hierro: true, alergeno: true },
  { id: 'chia', nombre: 'Chía', grupo: 'grasa', forma: 'semillas', c1: '#475569', c2: '#94a3b8', fibra: true, calcio: true, hierro: true },
  { id: 'chia_hidratada', nombre: 'Chía hidratada', grupo: 'grasa', forma: 'semillas', c1: '#334155', c2: '#cbd5e1', fibra: true, calcio: true, hierro: true },
  { id: 'linaza', nombre: 'Linaza', grupo: 'grasa', forma: 'semillas', c1: '#92400e', c2: '#d97706', fibra: true, hierro: true },
  { id: 'mant_almendra', nombre: 'Mant. de Almendra', grupo: 'grasa', forma: 'frasco', c1: '#92400e', c2: '#fed7aa', calcio: true, hierro: true, alergeno: true },
  { id: 'mant_mani', nombre: 'Mant. de Maní', grupo: 'grasa', forma: 'frasco', c1: '#b45309', c2: '#fde68a', hierro: true, alergeno: true },
  { id: 'nuez', nombre: 'Nuez', grupo: 'grasa', forma: 'nuez', c1: '#78350f', c2: '#b45309', calcio: true, hierro: true, alergeno: true },
  { id: 'palta', nombre: 'Palta', grupo: 'grasa', forma: 'palta', c1: '#65a30d', c2: '#78350f' },
  { id: 'pepitas_zapallo', nombre: 'Pepitas de Zapallo', grupo: 'grasa', forma: 'semillas', c1: '#4d7c0f', c2: '#bef264', hierro: true },
  { id: 'pesto', nombre: 'Pesto de albahaca', grupo: 'grasa', forma: 'frasco', c1: '#15803d', c2: '#86efac', calcio: true, hierro: true },
  { id: 'pistacho', nombre: 'Pistacho', grupo: 'grasa', forma: 'nuez', c1: '#65a30d', c2: '#fde68a', calcio: true, hierro: true, alergeno: true },
  { id: 'semillas_girasol', nombre: 'Semillas de girasol', grupo: 'grasa', forma: 'semillas', c1: '#eab308', c2: '#78350f', hierro: true },
  { id: 'sesamo', nombre: 'Sésamo', grupo: 'grasa', forma: 'semillas', c1: '#d97706', c2: '#fef3c7', calcio: true, hierro: true },
  { id: 'sesamo_tostado', nombre: 'Sésamo tostado', grupo: 'grasa', forma: 'semillas', c1: '#b45309', c2: '#fde68a', calcio: true, hierro: true },
  { id: 'tahini', nombre: 'Tahini', grupo: 'grasa', forma: 'frasco', c1: '#d6d3d1', c2: '#a8a29e', calcio: true, hierro: true },
  { id: 'canamo', nombre: 'Semillas de cáñamo', grupo: 'grasa', forma: 'semillas', c1: '#854d0e', c2: '#bef264', hierro: true },
  { id: 'bebida_vegetal_fort', nombre: 'Bebida vegetal fortificada', grupo: 'grasa', forma: 'vaso', c1: '#f8fafc', c2: '#93c5fd', calcio: true },

  // 5. Cereales / Tubérculos (26 alimentos según tabla maestra y tabla de fibra/calcio/alérgenos)
  { id: 'amaranto', nombre: 'Amaranto', grupo: 'cereal', forma: 'granos', c1: '#f59e0b', c2: '#fef3c7', fibra: true, calcio: true, hierro: true },
  { id: 'arroz', nombre: 'Arroz', grupo: 'cereal', forma: 'bowl', c1: '#f8fafc', c2: '#ef4444' },
  { id: 'arroz_integral', nombre: 'Arroz integral', grupo: 'cereal', forma: 'bowl', c1: '#d6d3d1', c2: '#b45309', fibra: true },
  { id: 'arvejas', nombre: 'Arvejas', grupo: 'cereal', forma: 'bolitas', c1: '#22c55e', c2: '#16a34a', fibra: true, hierro: true },
  { id: 'avena', nombre: 'Avena', grupo: 'cereal', forma: 'bowl', c1: '#d6d3d1', c2: '#a8a29e', fibra: true, hierro: true },
  { id: 'avena_integral', nombre: 'Avena integral', grupo: 'cereal', forma: 'bowl', c1: '#a8a29e', c2: '#78716c', fibra: true, hierro: true },
  { id: 'burgol', nombre: 'Burgol', grupo: 'cereal', forma: 'granos', c1: '#d97706', c2: '#fde68a', fibra: true, alergeno: true },
  { id: 'camote', nombre: 'Camote', grupo: 'cereal', forma: 'camote', c1: '#ea580c', c2: '#c2410c' },
  { id: 'cebada', nombre: 'Cebada', grupo: 'cereal', forma: 'granos', c1: '#ca8a04', c2: '#fef08a', fibra: true, alergeno: true },
  { id: 'centeno', nombre: 'Centeno', grupo: 'cereal', forma: 'granos', c1: '#78350f', c2: '#d97706', fibra: true, alergeno: true },
  { id: 'maiz', nombre: 'Choclo', grupo: 'cereal', forma: 'choclo', c1: '#facc15', c2: '#22c55e', fibra: true },
  { id: 'cuscus', nombre: 'Cuscús', grupo: 'cereal', forma: 'granos', c1: '#fbbf24', c2: '#fef3c7', alergeno: true },
  { id: 'fideos', nombre: 'Fideo', grupo: 'cereal', forma: 'fideos', c1: '#fbbf24', c2: '#fef3c7', alergeno: true },
  { id: 'fideos_integral', nombre: 'Fideos integral', grupo: 'cereal', forma: 'fideos', c1: '#b45309', c2: '#fde68a', fibra: true, alergeno: true },
  { id: 'habas', nombre: 'Habas', grupo: 'cereal', forma: 'frijol', c1: '#4d7c0f', c2: '#a3e635', fibra: true, hierro: true },
  { id: 'mijo', nombre: 'Mijo', grupo: 'cereal', forma: 'granos', c1: '#eab308', c2: '#fef9c3', hierro: true },
  { id: 'mote', nombre: 'Mote', grupo: 'cereal', forma: 'granos', c1: '#f59e0b', c2: '#fef3c7', fibra: true, alergeno: true },
  { id: 'papa', nombre: 'Papa', grupo: 'cereal', forma: 'papa', c1: '#d97706', c2: '#fde68a' },
  { id: 'platano_verde', nombre: 'Plátano verde', grupo: 'cereal', forma: 'platano', c1: '#65a30d', c2: '#bef264' },
  { id: 'polenta', nombre: 'Polenta', grupo: 'cereal', forma: 'bowl', c1: '#facc15', c2: '#ca8a04' },
  { id: 'porotos_granados', nombre: 'Porotos granados', grupo: 'cereal', forma: 'frijol', c1: '#f97316', c2: '#fef3c7', fibra: true, hierro: true },
  { id: 'quinoa', nombre: 'Quinoa', grupo: 'cereal', forma: 'granos', c1: '#eab308', c2: '#fef08a', fibra: true, hierro: true },
  { id: 'semola', nombre: 'Sémola', grupo: 'cereal', forma: 'bowl', c1: '#fde68a', c2: '#f59e0b', alergeno: true },
  { id: 'trigo_sarraceno', nombre: 'Trigo Sarraceno', grupo: 'cereal', forma: 'granos', c1: '#92400e', c2: '#fcd34d', fibra: true, hierro: true },
  { id: 'yuca', nombre: 'Yuca', grupo: 'cereal', forma: 'camote', c1: '#78350f', c2: '#f5f5f4' },
  { id: 'pan', nombre: 'Pan sin sal', grupo: 'cereal', forma: 'pan', c1: '#d97706', c2: '#fef3c7', alergeno: true },

  // 6. Aliños opcionales (14 aliños según tabla maestra — opcionales en cada plato)
  { id: 'alino_comino', nombre: 'Comino', grupo: 'alino', forma: 'especia', c1: '#92400e', c2: '#d97706', opcional: true },
  { id: 'alino_oregano', nombre: 'Orégano', grupo: 'alino', forma: 'hierba', c1: '#15803d', c2: '#86efac', opcional: true },
  { id: 'alino_albahaca', nombre: 'Albahaca', grupo: 'alino', forma: 'hierba', c1: '#16a34a', c2: '#bbf7d0', opcional: true },
  { id: 'alino_ajo', nombre: 'Ajo', grupo: 'alino', forma: 'ajo', c1: '#f8fafc', c2: '#cbd5e1', opcional: true },
  { id: 'alino_canela', nombre: 'Canela', grupo: 'alino', forma: 'especia', c1: '#9a3412', c2: '#fdba74', opcional: true },
  { id: 'alino_cebolla_polvo', nombre: 'Cebolla en polvo', grupo: 'alino', forma: 'especia', c1: '#eab308', c2: '#fef9c3', opcional: true },
  { id: 'alino_cilantro', nombre: 'Cilantro', grupo: 'alino', forma: 'hierba', c1: '#16a34a', c2: '#4ade80', opcional: true },
  { id: 'alino_curcuma', nombre: 'Cúrcuma', grupo: 'alino', forma: 'especia', c1: '#f59e0b', c2: '#fde047', opcional: true },
  { id: 'alino_eneldo', nombre: 'Eneldo', grupo: 'alino', forma: 'hierba', c1: '#4d7c0f', c2: '#bef264', opcional: true },
  { id: 'alino_laurel', nombre: 'Laurel', grupo: 'alino', forma: 'hoja', c1: '#166534', c2: '#86efac', opcional: true },
  { id: 'alino_perejil', nombre: 'Perejil', grupo: 'alino', forma: 'hierba', c1: '#15803d', c2: '#86efac', opcional: true },
  { id: 'alino_paprika', nombre: 'Paprika', grupo: 'alino', forma: 'especia', c1: '#dc2626', c2: '#fca5a5', opcional: true },
  { id: 'alino_romero', nombre: 'Romero', grupo: 'alino', forma: 'hierba', c1: '#14532d', c2: '#4ade80', opcional: true },
  { id: 'alino_tomillo', nombre: 'Tomillo', grupo: 'alino', forma: 'hierba', c1: '#3f6212', c2: '#a3e635', opcional: true },
];

const CATALOGO_ALIMENTOS_BASE = CATALOGO_ALIMENTOS_RAW.map(normalizarItemAlimento);

const ALIMENTOS_PROHIBIDOS = [
  { nombre: 'Sal', motivo: 'Sobrecarga renal', forma: 'sal', c1: '#cbd5e1', c2: '#94a3b8' },
  { nombre: 'Azúcar y endulzantes', motivo: 'Daño dental, malos hábitos', forma: 'dulce', c1: '#f43f5e', c2: '#fbbf24' },
  { nombre: 'Miel (< 2 años)', motivo: 'Riesgo de botulismo', forma: 'miel', c1: '#d97706', c2: '#fbbf24' },
  { nombre: 'Jugos de fruta', motivo: 'Desplazan nutrientes', forma: 'jugo', c1: '#22c55e', c2: '#f97316' },
  { nombre: 'Leche de vaca / bebidas vegetales', motivo: 'Bloquea absorción de hierro', forma: 'vaso', c1: '#e0f2fe', c2: '#93c5fd' },
  { nombre: 'Cacao', motivo: 'Estimulante, no apto', forma: 'cacao', c1: '#78350f', c2: '#db2777' },
  { nombre: 'Té, café, mate e infusiones', motivo: 'Bloquean absorción de hierro', forma: 'taza', c1: '#64748b', c2: '#65a30d' },
  { nombre: 'Alimentos ultraprocesados', motivo: 'Exceso de sodio y aditivos', forma: 'fritas', c1: '#ef4444', c2: '#facc15' },
  { nombre: 'Uvas y tomates cherry (enteros)', motivo: 'Riesgo de atragantamiento', forma: 'uvas', c1: '#7e22ce', c2: '#22c55e' },
  { nombre: 'Zanahoria y manzana crudas (en trozos)', motivo: 'Riesgo de atragantamiento', forma: 'zanahoria', c1: '#f97316', c2: '#22c55e' },
  { nombre: 'Frutos secos enteros', motivo: 'Riesgo de atragantamiento', forma: 'nuez', c1: '#78350f', c2: '#a16207' },
];

const svgUriCache = new Map();

function dibujoFormaSvg(forma, c1, c2, nombre) {
  switch (forma) {
    case 'brocoli':
      return `<rect x="20" y="25" width="8" height="14" rx="3" fill="${c2}"/><circle cx="17" cy="20" r="8" fill="${c1}"/><circle cx="31" cy="20" r="8" fill="${c1}"/><circle cx="24" cy="14" r="9" fill="${c1}"/>`;
    case 'zanahoria':
      return `<path d="M18 13l-4-6m6 5l2-7m-1 8l5-4" stroke="${c2}" stroke-width="2.5" stroke-linecap="round"/><path d="M16 14c5-2 10 2 14 14 3 7 4 11 2 12-2 1-11-9-16-20-1-3-1-5 0-6z" fill="${c1}"/>`;
    case 'hoja':
      return `<path d="M24 39V22" stroke="#14532d" stroke-width="2.5" stroke-linecap="round"/><path d="M24 9c9 3 13 11 10 19-2 6-10 7-10 7s-8-1-10-7c-3-8 1-16 10-19z" fill="${c1}"/><path d="M24 14v18M24 21l5-4M24 26l-5-4" stroke="${c2}" stroke-width="1.8" stroke-linecap="round"/>`;
    case 'hierba':
      return `<path d="M24 39V14M24 28l-8-7M24 22l8-7" stroke="${c1}" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="15" cy="19" rx="5" ry="3" transform="rotate(-30 15 19)" fill="${c1}"/><ellipse cx="33" cy="14" rx="5" ry="3" transform="rotate(30 33 14)" fill="${c2}"/><ellipse cx="24" cy="12" rx="4" ry="6" fill="${c1}"/>`;
    case 'alcachofa':
      return `<circle cx="24" cy="26" r="12" fill="${c1}"/><path d="M16 22c4-5 12-5 16 0M15 28c5-4 13-4 18 0" stroke="${c2}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    case 'esparrago':
      return `<rect x="17" y="12" width="5" height="26" rx="2.5" fill="${c1}"/><rect x="26" y="14" width="5" height="24" rx="2.5" fill="${c2}"/><path d="M17 14l2.5-5 2.5 5zM26 16l2.5-5 2.5 5z" fill="${c1}"/>`;
    case 'berenjena':
      return `<path d="M26 11c-2-3 2-5 4-3" stroke="${c2}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M22 13c7 0 11 9 9 18-2 6-8 8-13 5-5-3-4-11 0-17 1-3 2-6 4-6z" fill="${c1}"/>`;
    case 'hongo':
      return `<rect x="19" y="24" width="10" height="13" rx="3" fill="${c2}"/><path d="M11 25c0-9 6-14 13-14s13 5 13 14H11z" fill="${c1}"/>`;
    case 'zapallo':
      return `<path d="M24 11v-3" stroke="#15803d" stroke-width="3" stroke-linecap="round"/><ellipse cx="17" cy="25" rx="7" ry="12" fill="${c1}"/><ellipse cx="31" cy="25" rx="7" ry="12" fill="${c1}"/><ellipse cx="24" cy="25" rx="7" ry="13" fill="${c2}"/>`;
    case 'bulbo':
      return `<path d="M24 14l-5-7m5 7V6m0 8l5-7" stroke="#22c55e" stroke-width="2.4" stroke-linecap="round"/><circle cx="24" cy="26" r="11" fill="${c1}"/><path d="M24 37l-1 4" stroke="${c2}" stroke-width="2" stroke-linecap="round"/>`;
    case 'tomate':
      return `<circle cx="24" cy="26" r="12" fill="${c1}"/><path d="M19 15l5 3 5-3-3 4 4 2-6-1-6 1 4-2z" fill="${c2}"/>`;
    case 'calabacin':
      return `<rect x="10" y="18" width="28" height="12" rx="6" transform="rotate(-18 24 24)" fill="${c1}"/><circle cx="35" cy="18" r="2.5" fill="${c2}"/>`;
    case 'pimenton':
      return `<path d="M24 12v-3" stroke="${c2}" stroke-width="3" stroke-linecap="round"/><rect x="13" y="14" width="22" height="22" rx="8" fill="${c1}"/><path d="M20 15v20m8-20v20" stroke="#7f1d1d" stroke-width="1.2" opacity="0.4"/>`;
    case 'bolitas':
      return `<circle cx="17" cy="21" r="6" fill="${c1}"/><circle cx="30" cy="20" r="6" fill="${c2}"/><circle cx="24" cy="30" r="6" fill="${c1}"/>`;
    case 'vainas':
      return `<path d="M12 29c6-10 15-14 25-11" fill="none" stroke="${c1}" stroke-width="5" stroke-linecap="round"/><path d="M14 34c7-8 16-10 23-6" fill="none" stroke="${c2}" stroke-width="4.5" stroke-linecap="round"/>`;
    case 'platano':
      return `<path d="M12 30c6 5 18 3 23-7 2-5 1-10-1-13-2 7-9 13-22 20z" fill="${c1}" stroke="#ca8a04" stroke-width="1.2"/>`;
    case 'citrico':
      return `<circle cx="24" cy="24" r="13" fill="${c1}"/><circle cx="24" cy="24" r="10" fill="${c2}" opacity="0.85"/><path d="M24 14v20M14 24h20M17 17l14 14M31 17L17 31" stroke="${c1}" stroke-width="1.5"/>`;
    case 'frutilla':
      return `<path d="M16 14h16l-8 5z" fill="${c2}"/><path d="M14 18c0 10 6 20 10 20s10-10 10-20c0-3-4-4-10-4s-10 1-10 4z" fill="${c1}"/><circle cx="20" cy="22" r="1.1" fill="#fef08a"/><circle cx="28" cy="22" r="1.1" fill="#fef08a"/><circle cx="24" cy="28" r="1.1" fill="#fef08a"/><circle cx="21" cy="32" r="1" fill="#fef08a"/>`;
    case 'cereza':
      return `<path d="M17 26c1-8 6-14 10-16 1 5 3 11 5 16" fill="none" stroke="${c2}" stroke-width="2.2" stroke-linecap="round"/><circle cx="17" cy="30" r="6" fill="${c1}"/><circle cx="31" cy="30" r="6" fill="${c1}"/>`;
    case 'manzana':
      return `<path d="M24 13v-4l4-2" stroke="#15803d" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M24 14c-6-3-12 2-11 11 1 8 6 13 11 11 5 2 10-3 11-11 1-9-5-14-11-11z" fill="${c1}"/><ellipse cx="20" cy="22" rx="2.5" ry="5" fill="${c2}" opacity="0.4"/>`;
    case 'berries':
      return `<circle cx="18" cy="27" r="6.5" fill="${c1}"/><circle cx="30" cy="27" r="6.5" fill="${c2}"/><circle cx="24" cy="18" r="6.5" fill="${c1}"/><circle cx="24" cy="15" r="1.5" fill="#c7d2fe"/>`;
    case 'kiwi':
      return `<circle cx="24" cy="24" r="13" fill="${c2}"/><circle cx="24" cy="24" r="10.5" fill="${c1}"/><ellipse cx="24" cy="24" rx="4" ry="3" fill="#ecfccb"/>`;
    case 'sandia':
      return `<path d="M10 20h28c-1 10-7 16-14 16S11 30 10 20z" fill="${c2}"/><path d="M13 20h22c-1 7-5 12-11 12s-10-5-11-12z" fill="${c1}"/><circle cx="20" cy="25" r="1.2" fill="#1e293b"/><circle cx="28" cy="25" r="1.2" fill="#1e293b"/><circle cx="24" cy="28" r="1.2" fill="#1e293b"/>`;
    case 'pina':
      return `<path d="M20 13l-3-5m7 5V7m4 6l3-5" stroke="${c2}" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="24" cy="26" rx="9" ry="12" fill="${c1}"/><path d="M18 20l12 12M30 20L18 32" stroke="#ca8a04" stroke-width="1.5" opacity="0.6"/>`;
    case 'fruta_redonda':
      return `<path d="M24 12v-4" stroke="#16a34a" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="25" r="12" fill="${c1}"/><circle cx="20" cy="21" r="3.5" fill="${c2}" opacity="0.5"/>`;
    case 'pera':
      return `<path d="M24 10v-3" stroke="#78350f" stroke-width="2.2" stroke-linecap="round"/><path d="M24 10c4 0 5 5 7 9 3 4 4 10 0 14-3 3-11 3-14 0-4-4-3-10 0-14 2-4 3-9 7-9z" fill="${c1}"/>`;
    case 'uvas':
      return `<path d="M24 11V7l4-2" stroke="${c2}" stroke-width="2" fill="none"/><circle cx="20" cy="17" r="4.5" fill="${c1}"/><circle cx="28" cy="17" r="4.5" fill="${c1}"/><circle cx="16" cy="24" r="4.5" fill="${c1}"/><circle cx="24" cy="24" r="4.5" fill="${c1}"/><circle cx="32" cy="24" r="4.5" fill="${c1}"/><circle cx="20" cy="31" r="4.5" fill="${c1}"/><circle cx="28" cy="31" r="4.5" fill="${c1}"/><circle cx="24" cy="37" r="4.2" fill="${c1}"/>`;
    case 'legumbres':
      return `<ellipse cx="16" cy="21" rx="5.5" ry="4.5" fill="${c1}"/><ellipse cx="30" cy="20" rx="5.5" ry="4.5" fill="${c2}"/><ellipse cx="22" cy="30" rx="5.5" ry="4.5" fill="${c1}"/><ellipse cx="32" cy="30" rx="5" ry="4" fill="${c2}"/>`;
    case 'cubos':
      return `<rect x="11" y="18" width="14" height="14" rx="2.5" fill="${c1}" stroke="${c2}" stroke-width="1.5"/><rect x="23" y="13" width="14" height="14" rx="2.5" fill="${c1}" stroke="${c2}" stroke-width="1.5"/>`;
    case 'frijol':
      return `<path d="M14 22c-2-5 4-9 8-6 3 2 3 8-1 10-3 2-6-1-7-4z" fill="${c1}"/><path d="M25 25c-2-5 4-9 8-6 3 2 3 8-1 10-3 2-6-1-7-4z" fill="${c2}"/>`;
    case 'granos':
      return `<circle cx="16" cy="20" r="3.5" fill="${c1}"/><circle cx="25" cy="16" r="3.5" fill="${c2}"/><circle cx="33" cy="22" r="3.5" fill="${c1}"/><circle cx="20" cy="29" r="3.5" fill="${c2}"/><circle cx="29" cy="31" r="3.5" fill="${c1}"/><circle cx="23" cy="23" r="3" fill="${c1}"/>`;
    case 'filete':
      return `<path d="M11 22c0-7 8-10 17-9 7 1 11 5 10 11-1 7-7 11-16 11-7 0-11-5-11-13z" fill="${c1}"/><path d="M16 20c4-2 9-1 12 2" stroke="${c2}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    case 'huevo':
      return `<ellipse cx="24" cy="24" rx="11" ry="14" fill="${c1}" stroke="#e2e8f0" stroke-width="1.2"/><circle cx="24" cy="26" r="6" fill="${c2}"/>`;
    case 'ave':
      return `<path d="M13 24c0-7 7-11 14-9 4 1 6 5 4 9l8 6-3 3-8-5c-7 4-15 2-15-4z" fill="${c1}"/><circle cx="37" cy="31" r="2.2" fill="${c2}"/>`;
    case 'pez':
      return `<path d="M10 24c5-8 16-9 23-3l6-4v14l-6-4c-7 6-18 5-23-3z" fill="${c1}"/><circle cx="17" cy="23" r="1.6" fill="#0f172a"/><path d="M22 20v8M27 21v6" stroke="${c2}" stroke-width="1.5"/>`;
    case 'marisco':
      return `<path d="M15 28c-3-7 3-14 11-14 7 0 11 6 8 12-2 4-7 4-9 2" fill="none" stroke="${c1}" stroke-width="6" stroke-linecap="round"/><circle cx="28" cy="18" r="1.5" fill="${c2}"/>`;
    case 'palta':
      return `<path d="M24 9c5 0 10 8 10 17 0 7-4 12-10 12s-10-5-10-12c0-9 5-17 10-17z" fill="${c1}"/><ellipse cx="24" cy="25" rx="7" ry="10" fill="#bef264"/><circle cx="24" cy="28" r="4.8" fill="${c2}"/>`;
    case 'botella':
      return `<rect x="21" y="8" width="6" height="6" rx="1" fill="#ca8a04"/><path d="M20 14h8l4 7v15a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3V21l4-7z" fill="${c1}"/><rect x="19" y="24" width="10" height="8" rx="1.5" fill="${c2}"/>`;
    case 'frasco':
      return `<rect x="16" y="10" width="16" height="5" rx="2" fill="#475569"/><rect x="14" y="15" width="20" height="22" rx="4" fill="${c1}"/><rect x="17" y="21" width="14" height="9" rx="2" fill="${c2}"/>`;
    case 'semillas':
      return `<ellipse cx="18" cy="19" rx="3" ry="4.5" transform="rotate(-20 18 19)" fill="${c1}"/><ellipse cx="28" cy="18" rx="3" ry="4.5" transform="rotate(25 28 18)" fill="${c2}"/><ellipse cx="22" cy="30" rx="3" ry="4.5" transform="rotate(15 22 30)" fill="${c1}"/><ellipse cx="31" cy="29" rx="3" ry="4.5" transform="rotate(-15 31 29)" fill="${c2}"/>`;
    case 'especia':
      return `<path d="M12 31c4-9 9-14 12-14s8 5 12 14H12z" fill="${c1}"/><circle cx="20" cy="14" r="2" fill="${c2}"/><circle cx="28" cy="15" r="1.8" fill="${c1}"/><circle cx="24" cy="11" r="1.5" fill="${c2}"/>`;
    case 'ajo':
      return `<path d="M24 10c-2 5-10 8-10 17 0 6 4 10 10 10s10-4 10-10c0-9-8-12-10-17z" fill="${c1}" stroke="${c2}" stroke-width="1.8"/><path d="M24 12v25M20 15c-2 6-2 15 0 21M28 15c2 6 2 15 0 21" stroke="${c2}" stroke-width="1.2" fill="none"/>`;
    case 'bowl':
      return `<ellipse cx="24" cy="21" rx="13" ry="7" fill="${c1}"/><path d="M10 22h28c-1 10-7 15-14 15S11 32 10 22z" fill="${c2}"/>`;
    case 'papa':
      return `<ellipse cx="24" cy="24" rx="14" ry="10" transform="rotate(-12 24 24)" fill="${c1}"/><circle cx="19" cy="22" r="1.5" fill="${c2}"/><circle cx="29" cy="26" r="1.5" fill="${c2}"/>`;
    case 'fideos':
      return `<path d="M12 21c6-6 12 6 18 0s8 6 6 6M12 28c6-6 12 6 18 0s8 6 6 6" fill="none" stroke="${c1}" stroke-width="3.5" stroke-linecap="round"/>`;
    case 'camote':
      return `<path d="M10 28c3-9 18-15 28-8-3 9-18 15-28 8z" fill="${c1}"/><path d="M16 25l16-3" stroke="${c2}" stroke-width="2" stroke-linecap="round"/>`;
    case 'pan':
      return `<path d="M14 21c-2-5 3-10 10-10s12 5 10 10v13H14V21z" fill="${c1}"/><path d="M17 22c-1-3 2-7 7-7s8 4 7 7v9H17v-9z" fill="${c2}"/>`;
    case 'choclo':
      return `<ellipse cx="24" cy="22" rx="7" ry="13" fill="${c1}"/><path d="M16 25c2 8 6 11 8 11s6-3 8-11c-4 3-12 3-16 0z" fill="${c2}"/>`;
    case 'sal':
      return `<rect x="17" y="10" width="14" height="5" rx="2" fill="${c2}"/><path d="M16 15h16l2 22H14l2-22z" fill="${c1}"/>`;
    case 'dulce':
      return `<path d="M11 24l6-4v8l-6-4zm26 0l-6-4v8l6-4z" fill="${c2}"/><circle cx="24" cy="24" r="8" fill="${c1}"/>`;
    case 'miel':
      return `<path d="M16 15h16v18a4 4 0 0 1-4 4h-8a4 4 0 0 1-4-4V15z" fill="${c1}"/><rect x="14" y="11" width="20" height="4" rx="2" fill="${c2}"/>`;
    case 'jugo':
      return `<path d="M28 8l-3 7" stroke="#facc15" stroke-width="2.5" stroke-linecap="round"/><rect x="15" y="15" width="18" height="22" rx="3" fill="${c1}"/><circle cx="24" cy="26" r="5" fill="${c2}"/>`;
    case 'vaso':
      return `<path d="M15 12h18l-2 24H17L15 12z" fill="${c2}"/><path d="M16 18h16l-1.5 17h-13L16 18z" fill="${c1}"/>`;
    case 'cacao':
      return `<rect x="15" y="11" width="18" height="26" rx="2" fill="${c1}"/><path d="M15 24h18v13H15z" fill="${c2}"/>`;
    case 'taza':
      return `<path d="M13 18h18v12a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6V18z" fill="${c1}"/><path d="M31 20h3a3 3 0 0 1 0 6h-3" fill="none" stroke="${c1}" stroke-width="2.5"/><path d="M18 14v-3m6 3v-4m6 4v-3" stroke="${c2}" stroke-width="2" stroke-linecap="round"/>`;
    case 'fritas':
      return `<path d="M17 11v12m5-14v14m5-13v13m4-11v11" stroke="${c2}" stroke-width="3" stroke-linecap="round"/><path d="M14 20h20l-2 16H16l-2-16z" fill="${c1}"/>`;
    case 'nuez':
      return `<path d="M14 25c0-8 5-13 10-13s10 5 10 13c0 5-4 8-10 8s-10-3-10-8z" fill="${c1}"/><path d="M14 25h20" stroke="${c2}" stroke-width="2"/>`;
    default: {
      const ch = escapeHtml((nombre || '?').trim().charAt(0).toUpperCase() || 'A');
      return `<circle cx="24" cy="24" r="13" fill="${c1}" opacity="0.22"/><circle cx="24" cy="24" r="10" fill="${c1}"/><text x="24" y="29" text-anchor="middle" font-size="14" font-family="sans-serif" font-weight="800" fill="#fff">${ch}</text>`;
    }
  }
}

function alimentoSvgDataUri(alimento) {
  const key = `${alimento?.id || alimento?.nombre}_${alimento?.forma || 'custom'}_${alimento?.c1 || ''}`;
  if (svgUriCache.has(key)) return svgUriCache.get(key);
  const gInfo = GRUPOS_COMIDA.find((g) => g.key === alimento?.grupo);
  const c1 = alimento?.c1 || gInfo?.color || (alimento?.grupo === 'alino' ? '#16a34a' : '#3987e5');
  const c2 = alimento?.c2 || '#e2e8f0';
  const body = dibujoFormaSvg(alimento?.forma || 'custom', c1, c2, alimento?.nombreBase || alimento?.nombre || '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}</svg>`;
  const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  svgUriCache.set(key, uri);
  return uri;
}

function crearDraftPlatoVacio() {
  return { verdura: [], fruta: [], proteina: [], grasa: [], cereal: [] };
}

function normalizarIngredientesPlato(ingObj) {
  const res = crearDraftPlatoVacio();
  if (!ingObj || typeof ingObj !== 'object') return res;
  for (const g of GRUPOS_COMIDA) {
    const val = ingObj[g.key];
    if (Array.isArray(val)) {
      res[g.key] = Array.from(new Set(val.filter(Boolean).map(String)));
    } else if (typeof val === 'string' && val.trim()) {
      res[g.key] = [val.trim()];
    }
  }
  return res;
}

function obtenerIdsIngredientesPlato(ingObj) {
  const norm = normalizarIngredientesPlato(ingObj);
  const ids = [];
  for (const g of GRUPOS_COMIDA) {
    for (const id of norm[g.key]) {
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

let comidaDraftPlato = crearDraftPlatoVacio();
let comidaDraftAlinos = [];
let comidaDraftNuevos = [];
let comidaGrupoActivo = null;
let comidaCatalogoFiltroGrupo = 'todos';
let comidaModalId = null;
let comidaEditId = null;

function leerSemanaLocal() {
  const v = Number(localStorage.getItem('nebu_comida_semana'));
  return Number.isFinite(v) && v >= 1 ? Math.min(99, Math.round(v)) : null;
}

function leerComidaCustom() {
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_COMIDA_CUSTOM);
  const semLS = leerSemanaLocal();
  const base = { customFoods: [], manualProbados: [], manualAlergias: {}, semanaManual: semLS };
  if (!rec?.notas) return base;
  try {
    const parsed = JSON.parse(rec.notas);
    const semDB = Number(parsed.semanaManual);
    const semanaManual = (Number.isFinite(semDB) && semDB >= 1)
      ? Math.min(99, Math.round(semDB))
      : semLS;
    if (semanaManual) localStorage.setItem('nebu_comida_semana', String(semanaManual));
    return {
      customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
      manualProbados: Array.isArray(parsed.manualProbados) ? parsed.manualProbados : [],
      manualAlergias: (parsed.manualAlergias && typeof parsed.manualAlergias === 'object') ? parsed.manualAlergias : {},
      semanaManual: semanaManual || null,
    };
  } catch {
    return base;
  }
}

async function guardarComidaCustom(dataObj) {
  if (dataObj?.semanaManual) {
    localStorage.setItem('nebu_comida_semana', String(dataObj.semanaManual));
  }
  if (!bebe?.id) return;
  const notasStr = JSON.stringify(dataObj);
  const today = dayKey(new Date());
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_COMIDA_CUSTOM);
  if (rec?.id) {
    await db.from('bitacora').update({ notas: notasStr, fecha: today }).eq('id', rec.id);
  } else {
    await db.from('bitacora').insert({ bebe_id: bebe.id, titulo: SYSTEM_COMIDA_CUSTOM, fecha: today, notas: notasStr });
  }
  await loadData('bitacora');
}

function obtenerCatalogoAlimentos() {
  const custom = leerComidaCustom().customFoods;
  const mapa = new Map();
  for (const a of CATALOGO_ALIMENTOS_BASE) mapa.set(a.id, a);
  for (const c of custom) {
    if (c?.id && c?.nombre && c?.grupo) {
      mapa.set(c.id, normalizarItemAlimento({ ...c, opcional: c.grupo === 'alino' }));
    }
  }
  return Array.from(mapa.values());
}

function leerPlatosComida() {
  const rows = (cache.bitacora || []).filter((r) => r.titulo === SYSTEM_COMIDA_PLATO);
  const platos = [];
  for (const r of rows) {
    try {
      const p = JSON.parse(r.notas || '{}');
      const ingNorm = normalizarIngredientesPlato(p.ingredientes);
      const nuevosArr = Array.isArray(p.alimentosNuevos)
        ? p.alimentosNuevos.filter(Boolean)
        : (p.alimentoNuevo ? [p.alimentoNuevo] : []);
      platos.push({
        id: r.id,
        fecha: p.fecha || r.fecha,
        hora: p.hora || '12:00',
        tiempo: p.tiempo || 'Almuerzo',
        semana: Number(p.semana) >= 1 ? Number(p.semana) : null,
        ingredientes: ingNorm,
        alinos: Array.isArray(p.alinos) ? p.alinos : [],
        alimentoNuevo: nuevosArr[0] || null,
        alimentosNuevos: nuevosArr,
        alimentoNuevoGrupo: p.alimentoNuevoGrupo || null,
        reacciones: Array.isArray(p.reacciones) ? p.reacciones : [],
        sintomas: Array.isArray(p.sintomas) ? p.sintomas : [],
        reaccionNotas: p.reaccionNotas || '',
        notas: p.notas || '',
      });
    } catch {}
  }
  return platos.sort((a, b) => {
    const fCmp = (b.fecha || '').localeCompare(a.fecha || '');
    if (fCmp !== 0) return fCmp;
    return (b.hora || '').localeCompare(a.hora || '');
  });
}

function calcularContextoComidas(fechaSel) {
  const catalogo = obtenerCatalogoAlimentos();
  const alimentosPrincipales = catalogo.filter((a) => a.grupo !== 'alino');
  const alinosCatalogo = catalogo.filter((a) => a.grupo === 'alino');
  const catalogoMap = new Map(catalogo.map((a) => [a.id, a]));
  const custom = leerComidaCustom();
  const platos = leerPlatosComida();
  const platosAsc = [...platos].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.hora || '').localeCompare(b.hora || ''));

  const fechaRef = fechaSel || dayKey(new Date());
  const fechas = platosAsc.map((p) => p.fecha).filter(Boolean);
  const fechaInicio = fechas.length ? fechas.reduce((min, f) => (f < min ? f : min), fechaRef) : fechaRef;

  const diasEntre = (f1, f2) => Math.round((new Date(f2 + 'T12:00') - new Date(f1 + 'T12:00')) / 86400000);
  const semanaDe = (f) => Math.max(1, Math.floor(diasEntre(fechaInicio, f) / 7) + 1);
  const semanaAuto = semanaDe(fechaRef);
  const semanaActual = (custom.semanaManual && custom.semanaManual >= 1) ? custom.semanaManual : semanaAuto;

  const probadosHistoricos = new Set(custom.manualProbados);
  const alergiasMap = new Map();
  for (const [id, info] of Object.entries(custom.manualAlergias || {})) {
    if (info) alergiasMap.set(id, info);
  }

  const usadosPorSemana = new Map();
  const platosHoy = [];
  let totalNuevosHistorico = 0;

  for (const p of platosAsc) {
    if (comidaEditId && String(p.id) === String(comidaEditId)) continue;
    const sem = p.semana || semanaDe(p.fecha);
    if (!usadosPorSemana.has(sem)) usadosPorSemana.set(sem, new Set());
    const setSem = usadosPorSemana.get(sem);
    for (const id of obtenerIdsIngredientesPlato(p.ingredientes)) {
      probadosHistoricos.add(id);
      setSem.add(id);
    }
    for (const alinoId of (p.alinos || [])) {
      if (alinoId) probadosHistoricos.add(alinoId);
    }
    if ((p.alimentosNuevos && p.alimentosNuevos.length) || p.alimentoNuevo) totalNuevosHistorico++;
    if (p.fecha === fechaRef) platosHoy.push(p);
    for (const alId of (p.reacciones || [])) {
      alergiasMap.set(alId, { fecha: p.fecha, sintomas: p.sintomas || [], notas: p.reaccionNotas || '' });
    }
  }

  const usadosSemanaAnterior = semanaActual > 1 ? (usadosPorSemana.get(semanaActual - 1) || new Set()) : new Set();
  const usadosEstaSemana = usadosPorSemana.get(semanaActual) || new Set();
  const yaHayNuevoHoy = platosHoy.some((p) => Boolean(p.alimentoNuevo || (p.alimentosNuevos && p.alimentosNuevos.length)));
  const grupoSugerido = GRUPOS_COMIDA[totalNuevosHistorico % GRUPOS_COMIDA.length];

  const pendientesPorGrupo = (gk) => alimentosPrincipales.filter((a) => a.grupo === gk && !probadosHistoricos.has(a.id));
  const grupoRealSugerido = pendientesPorGrupo(grupoSugerido.key).length
    ? grupoSugerido
    : (GRUPOS_COMIDA.find((g) => pendientesPorGrupo(g.key).length > 0) || grupoSugerido);

  const bloqueadosPorGrupo = {};
  for (const g of GRUPOS_COMIDA) {
    const delGrupo = alimentosPrincipales.filter((a) => a.grupo === g.key && !alergiasMap.has(a.id));
    const disponiblesNoSemanaAnt = delGrupo.filter((a) => !usadosSemanaAnterior.has(a.id));
    bloqueadosPorGrupo[g.key] = disponiblesNoSemanaAnt.length > 0 ? usadosSemanaAnterior : new Set();
  }

  return {
    catalogo,
    alimentosPrincipales,
    alinosCatalogo,
    catalogoMap,
    platos,
    fechaInicio,
    fechaRef,
    semanaActual,
    probadosHistoricos,
    alergiasMap,
    usadosSemanaAnterior,
    usadosEstaSemana,
    bloqueadosPorGrupo,
    yaHayNuevoHoy,
    grupoSugerido: grupoRealSugerido,
  };
}

function toggleNuevoEnDraft(foodId) {
  if (!foodId) return;
  const idx = comidaDraftNuevos.indexOf(foodId);
  if (idx >= 0) comidaDraftNuevos.splice(idx, 1);
  else comidaDraftNuevos.push(foodId);
}

function toggleIngredienteEnDraft(foodId, grupoKey) {
  if (!foodId) return;
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  if (grupoKey === 'alino') {
    const idx = comidaDraftAlinos.indexOf(foodId);
    if (idx >= 0) {
      comidaDraftAlinos.splice(idx, 1);
      comidaDraftNuevos = comidaDraftNuevos.filter((x) => x !== foodId);
    } else {
      comidaDraftAlinos.push(foodId);
    }
    return;
  }
  const gk = GRUPOS_COMIDA.some((g) => g.key === grupoKey) ? grupoKey : 'verdura';
  if (!Array.isArray(comidaDraftPlato[gk])) comidaDraftPlato[gk] = [];
  const arr = comidaDraftPlato[gk];
  const idx = arr.indexOf(foodId);
  if (idx >= 0) {
    arr.splice(idx, 1);
    comidaDraftNuevos = comidaDraftNuevos.filter((x) => x !== foodId);
  } else {
    arr.push(foodId);
    if (!ctx.probadosHistoricos.has(foodId) && !comidaDraftNuevos.includes(foodId)) {
      comidaDraftNuevos.push(foodId);
    }
  }
}

function renderPlatoVisualSlots(ctx) {
  const slotsWrap = $('platoVisualSlots');
  if (!slotsWrap) return;

  const nuevosSet = new Set(comidaDraftNuevos);
  const nuevosEnDraft = [];
  let totalSeleccionados = 0;

  slotsWrap.innerHTML = GRUPOS_COMIDA.map((g) => {
    const idsGrupo = Array.isArray(comidaDraftPlato[g.key]) ? comidaDraftPlato[g.key] : [];
    const items = idsGrupo.map((id) => ctx.catalogoMap.get(id) || { id, nombre: id, grupo: g.key });
    totalSeleccionados += items.length;
    const activo = comidaGrupoActivo === g.key;

    let tieneAlergia = false;
    let cantNuevosSlot = 0;
    for (const item of items) {
      if (ctx.alergiasMap.has(item.id)) tieneAlergia = true;
      if (nuevosSet.has(item.id)) {
        cantNuevosSlot++;
        nuevosEnDraft.push(item.nombre);
      }
    }

    let badge = '';
    if (tieneAlergia) badge = '<span class="plato-slot-tag alergia">🚨 Alergia</span>';
    else if (cantNuevosSlot > 0) badge = `<span class="plato-slot-tag nuevo">✨ ${cantNuevosSlot > 1 ? cantNuevosSlot + ' nuevos' : 'Nuevo'}</span>`;
    else if (items.length > 0) badge = `<span class="plato-slot-tag" style="background:var(--surface); color:var(--text-2);">${items.length}</span>`;

    const listaHtml = items.length ? `
      <div class="plato-slot-items">
        ${items.map((item) => {
          const esMarcadoNuevo = nuevosSet.has(item.id);
          return `
          <div class="plato-slot-item-row">
            <div class="plato-slot-item-left">
              <img class="alimento-thumb-sm" src="${alimentoSvgDataUri(item)}" alt="${escapeHtml(item.nombre)}">
              <strong>${escapeHtml(item.nombre)}</strong>
            </div>
            <div class="plato-slot-item-actions">
              <span role="button" tabindex="0" class="plato-item-nuevo-btn${esMarcadoNuevo ? ' active' : ''}" data-toggle-nuevo-food="${escapeHtml(item.id)}" title="Toca para marcar o desmarcar este alimento como Nuevo en el plato">${esMarcadoNuevo ? '✨ Nuevo ✓' : '＋ Nuevo'}</span>
              <span role="button" tabindex="0" class="plato-slot-item-del" data-remove-slot-grupo="${g.key}" data-remove-slot-food="${escapeHtml(item.id)}" title="Quitar del plato">✕</span>
            </div>
          </div>
        `;
        }).join('')}
      </div>
      <div class="plato-slot-add-more">＋ Agregar otro (${g.nombre.toLowerCase()})</div>
    ` : `<div class="plato-slot-empty">＋ Elegir ${g.nombre.toLowerCase()} (1 o más)</div>`;

    return `
      <div class="plato-slot${activo ? ' active' : ''}" data-grupo="${g.key}" style="--grupo-color:${g.color}">
        <div class="plato-slot-head">
          <span>${g.icono} ${g.nombre}</span>
          ${badge}
        </div>
        ${listaHtml}
      </div>
    `;
  }).join('');

  const resumenEl = $('comidaAlimentoNuevoResumen');
  if (resumenEl) {
    if (nuevosEnDraft.length > 0) {
      resumenEl.innerHTML = `✨ Marcado como <strong>Nuevo</strong> en este plato (${nuevosEnDraft.length}): <strong>${nuevosEnDraft.map(escapeHtml).join(', ')}</strong> · Puedes tocar <strong>✨ Nuevo</strong> en cada elemento para cambiarlo.`;
      resumenEl.style.color = '#199e70';
    } else if (totalSeleccionados > 0) {
      resumenEl.innerHTML = `🍽️ Plato con <strong>${totalSeleccionados} alimento${totalSeleccionados === 1 ? '' : 's'}</strong> seleccionado${totalSeleccionados === 1 ? '' : 's'}${comidaDraftAlinos.length ? ` y <strong>${comidaDraftAlinos.length} aliño(s)</strong>` : ''}. Toca <strong>＋ Nuevo</strong> junto a cualquier ingrediente para indicar cuál fue nuevo.`;
      resumenEl.style.color = 'var(--text-2)';
    } else {
      resumenEl.innerHTML = `💡 Toca cualquier categoría (ej. <strong>${ctx.grupoSugerido.icono} ${ctx.grupoSugerido.nombre}</strong>) o usa la <strong>lupa 🔍</strong> para agregar todos los alimentos que quieras al plato.`;
      resumenEl.style.color = 'var(--text-2)';
    }
  }
}

function renderBusquedaRapidaPlato(ctx) {
  const input = $('platoBusquedaRapida');
  const clearBtn = $('platoBusquedaRapidaClear');
  const resWrap = $('platoBusquedaResultados');
  if (!input || !resWrap) return;

  const rawQuery = (input.value || '').trim();
  const query = rawQuery.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (clearBtn) clearBtn.classList.toggle('hidden', !rawQuery);

  if (!query) {
    resWrap.classList.add('hidden');
    resWrap.innerHTML = '';
    return;
  }

  resWrap.classList.remove('hidden');
  const seleccionadosSet = new Set([
    ...obtenerIdsIngredientesPlato(comidaDraftPlato),
    ...comidaDraftAlinos,
  ]);

  const matches = ctx.catalogo.filter((a) => {
    const norm = a.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return norm.includes(query);
  });

  const gLabel = (gk) => {
    if (gk === 'alino') return '🧂 Aliño';
    const g = GRUPOS_COMIDA.find((x) => x.key === gk);
    return g ? `${g.icono} ${g.nombre}` : gk;
  };

  const cards = matches.map((a) => {
    const sel = seleccionadosSet.has(a.id);
    const esAlergia = ctx.alergiasMap.has(a.id);
    return `
      <button type="button" class="alimento-item${sel ? ' selected' : ''}${esAlergia ? ' alergia' : ''}" data-quick-pick="${escapeHtml(a.id)}" data-quick-grupo="${escapeHtml(a.grupo)}">
        <img class="alimento-thumb" src="${alimentoSvgDataUri(a)}" alt="${escapeHtml(a.nombre)}">
        <div class="alimento-info">
          <strong>${escapeHtml(a.nombre)}</strong>
          <small>${sel ? '✓ En el plato (toca para quitar)' : `＋ Agregar · ${gLabel(a.grupo)}`}</small>
        </div>
      </button>
    `;
  });

  const exactMatch = matches.some((a) => (a.nombreBase || a.nombre).toLowerCase() === rawQuery.toLowerCase());
  const addFreeBtn = !exactMatch ? `
    <button type="button" class="alimento-item" data-quick-create="${escapeHtml(rawQuery)}">
      <span>➕</span>
      <div class="alimento-info">
        <strong>Agregar "${escapeHtml(rawQuery)}"</strong>
        <small>Crear e incluir en el plato</small>
      </div>
    </button>
  ` : '';

  resWrap.innerHTML = cards.join('') + addFreeBtn;
}

function renderAlinosSelector(ctx) {
  const grid = $('platoAlinosGrid');
  if (!grid) return;
  const selSet = new Set(comidaDraftAlinos);
  const btnClear = $('btnLimpiarAlinos');
  if (btnClear) btnClear.classList.toggle('hidden', selSet.size === 0);

  grid.innerHTML = ctx.alinosCatalogo.map((al) => {
    const activo = selSet.has(al.id);
    const esAlergia = ctx.alergiasMap.has(al.id);
    return `
      <button type="button" class="alino-chip${activo ? ' selected' : ''}" data-alino-id="${al.id}" title="Aliño opcional: toca para agregar o quitar del plato">
        <img class="alimento-thumb-sm" src="${alimentoSvgDataUri(al)}" alt="${escapeHtml(al.nombre)}">
        <span>${activo ? '✓ ' : ''}${escapeHtml(al.nombre)}${esAlergia ? ' 🚨' : ''}</span>
      </button>
    `;
  }).join('');
}

let platoSelectorScrollY = 0;

function abrirSelectorGrupoModal(grupoKey) {
  if (!grupoKey) return;
  const yaAbierto = !$('platoSelectorGrupoWrap')?.classList.contains('hidden');
  comidaGrupoActivo = grupoKey;
  if ($('platoSelectorSearch')) $('platoSelectorSearch').value = '';
  if (!yaAbierto) {
    platoSelectorScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.classList.add('modal-open');
  }
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderPlatoVisualSlots(ctx);
  renderSelectorGrupoComida(ctx);
  if ($('platoSelectorOpciones')) $('platoSelectorOpciones').scrollTop = 0;
}

function cerrarSelectorGrupoModal() {
  const estabaAbierto = !$('platoSelectorGrupoWrap')?.classList.contains('hidden');
  comidaGrupoActivo = null;
  $('platoSelectorGrupoWrap')?.classList.add('hidden');
  if (estabaAbierto) {
    if (!document.querySelector('.modal:not(.hidden)')) {
      document.body.classList.remove('modal-open');
    }
    try {
      window.scrollTo({ top: platoSelectorScrollY, behavior: 'instant' });
    } catch {
      window.scrollTo(0, platoSelectorScrollY);
    }
  }
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderPlatoVisualSlots(ctx);
}

function renderSelectorGrupoComida(ctx) {
  const wrap = $('platoSelectorGrupoWrap');
  if (!wrap) return;
  if (!comidaGrupoActivo) {
    wrap.classList.add('hidden');
    return;
  }
  const gInfo = GRUPOS_COMIDA.find((g) => g.key === comidaGrupoActivo);
  if (!gInfo) return;

  wrap.classList.remove('hidden');
  const modalCard = $('platoSelectorModalCard');
  if (modalCard) modalCard.style.setProperty('--grupo-color', gInfo.color || 'var(--brand-primary)');

  const selArr = Array.isArray(comidaDraftPlato[gInfo.key]) ? comidaDraftPlato[gInfo.key] : [];
  const selSet = new Set(selArr);
  const nuevosSet = new Set(comidaDraftNuevos);
  $('platoSelectorTitulo').textContent = `${gInfo.icono} Elige ${gInfo.nombre} (${selSet.size} seleccionado${selSet.size === 1 ? '' : 's'} · Semana ${ctx.semanaActual})`;

  const rawSearch = ($('platoSelectorSearch')?.value || '').trim();
  const search = rawSearch.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if ($('platoSelectorSearchClear')) {
    $('platoSelectorSearchClear').classList.toggle('hidden', !rawSearch);
  }
  if ($('platoSelectorFooter')) {
    $('platoSelectorFooter').classList.toggle('hidden', selSet.size === 0);
  }
  if ($('platoSelectorLimpiar')) {
    $('platoSelectorLimpiar').classList.toggle('hidden', selSet.size === 0);
    $('platoSelectorLimpiar').textContent = `🧹 Vaciar (${selSet.size})`;
  }
  if ($('platoSelectorClose')) {
    $('platoSelectorClose').textContent = selSet.size > 0
      ? `✓ Listo (${selSet.size} elegido${selSet.size === 1 ? '' : 's'})`
      : '✓ Listo';
  }

  const bloqueados = ctx.bloqueadosPorGrupo[gInfo.key] || new Set();

  const items = ctx.alimentosPrincipales
    .filter((a) => {
      if (a.grupo !== gInfo.key) return false;
      if (!search) return true;
      const norm = a.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return norm.includes(search);
    })
    .sort((a, b) => {
      const aSel = selSet.has(a.id) ? 0 : 1;
      const bSel = selSet.has(b.id) ? 0 : 1;
      if (aSel !== bSel) return aSel - bSel;
      const aBloq = bloqueados.has(a.id) ? 1 : 0;
      const bBloq = bloqueados.has(b.id) ? 1 : 0;
      if (aBloq !== bBloq) return aBloq - bBloq;
      const aProb = ctx.probadosHistoricos.has(a.id) ? 1 : 0;
      const bProb = ctx.probadosHistoricos.has(b.id) ? 1 : 0;
      return aProb - bProb;
    });

  if (!items.length) {
    $('platoSelectorOpciones').innerHTML = `<p class="empty-msg" style="grid-column:1 / -1;">No se encontraron alimentos para "${escapeHtml(rawSearch)}" en ${escapeHtml(gInfo.nombre)}.</p>`;
    return;
  }

  $('platoSelectorOpciones').innerHTML = items.map((a) => {
    const seleccionado = selSet.has(a.id);
    const bloqSemana = bloqueados.has(a.id);
    const esNuevo = !ctx.probadosHistoricos.has(a.id);
    const esMarcadoNuevo = nuevosSet.has(a.id);
    const esAlergia = ctx.alergiasMap.has(a.id);

    let sub = seleccionado ? (esMarcadoNuevo ? '✨ Marcado como Nuevo en plato' : '✓ En el plato (toca para quitar)') : '✓ Ya integrado';
    if (!seleccionado) {
      if (esAlergia) sub = '🚨 Causó alergia';
      else if (bloqSemana) sub = '🔄 Usado sem. anterior';
      else if (esNuevo) sub = '✨ Nuevo (por probar)';
    }

    return `
      <div class="alimento-item${seleccionado ? ' selected' : ''}${esAlergia ? ' alergia' : ''}" data-pick-alimento="${a.id}">
        ${seleccionado ? '<span class="multi-sel-badge" aria-hidden="true">✓</span>' : ''}
        <img class="alimento-thumb" src="${alimentoSvgDataUri(a)}" alt="${escapeHtml(a.nombre)}">
        <div class="alimento-info">
          <strong>${escapeHtml(a.nombre)}</strong>
          <small>${sub}</small>
        </div>
        ${seleccionado ? `<button type="button" class="plato-item-nuevo-btn${esMarcadoNuevo ? ' active' : ''}" data-toggle-nuevo-food="${escapeHtml(a.id)}" title="Marcar o desmarcar como alimento Nuevo">${esMarcadoNuevo ? '✨ Nuevo ✓' : '＋ Nuevo'}</button>` : ''}
      </div>
    `;
  }).join('');
}

function renderCatalogoComidas(ctx) {
  const filtroWrap = $('comidaCatalogoFiltro');
  const gridWrap = $('comidaCatalogoGrid');
  if (!filtroWrap || !gridWrap) return;

  const rawSearch = ($('comidaCatalogoSearch')?.value || '').trim();
  const search = rawSearch.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if ($('comidaCatalogoSearchClear')) {
    $('comidaCatalogoSearchClear').classList.toggle('hidden', !rawSearch);
  }

  filtroWrap.innerHTML = [
    `<button type="button" class="chip-filter${comidaCatalogoFiltroGrupo === 'todos' ? ' active' : ''}" data-cat-grupo="todos">Todos (${ctx.catalogo.length})</button>`,
    ...GRUPOS_COMIDA.map((g) => {
      const cnt = ctx.alimentosPrincipales.filter((a) => a.grupo === g.key).length;
      return `<button type="button" class="chip-filter${comidaCatalogoFiltroGrupo === g.key ? ' active' : ''}" data-cat-grupo="${g.key}">${g.icono} ${g.nombre} (${cnt})</button>`;
    }),
    `<button type="button" class="chip-filter${comidaCatalogoFiltroGrupo === 'alino' ? ' active' : ''}" data-cat-grupo="alino">🧂 Aliños (${ctx.alinosCatalogo.length})</button>`,
  ].join('');

  const list = ctx.catalogo.filter((a) => {
    if (comidaCatalogoFiltroGrupo !== 'todos' && a.grupo !== comidaCatalogoFiltroGrupo) return false;
    if (!search) return true;
    const norm = a.nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return norm.includes(search);
  });

  gridWrap.innerHTML = list.map((a) => {
    const probado = ctx.probadosHistoricos.has(a.id);
    const alergia = ctx.alergiasMap.has(a.id);
    const usadoSemAnt = ctx.usadosSemanaAnterior.has(a.id);
    let estado = a.grupo === 'alino' ? '🧂 Aliño opcional' : '⏳ Pendiente';
    if (alergia) estado = '🚨 Alergia detectada';
    else if (usadoSemAnt && a.grupo !== 'alino') estado = '🔄 Usado sem. anterior';
    else if (probado) estado = a.grupo === 'alino' ? '✓ Aliño usado' : '✓ Probado / Integrado';
    return `
      <button type="button" class="alimento-item${probado ? ' selected' : ''}${alergia ? ' alergia' : ''}" data-toggle-cat="${a.id}" title="Toca para marcar/desmarcar como ya probado antes de usar la app">
        ${probado ? '<span class="multi-sel-badge" aria-hidden="true">✓</span>' : ''}
        <img class="alimento-thumb" src="${alimentoSvgDataUri(a)}" alt="${escapeHtml(a.nombre)}">
        <div class="alimento-info">
          <strong>${escapeHtml(a.nombre)}</strong>
          <small>${estado}</small>
        </div>
      </button>
    `;
  }).join('');
}

function renderGuiasComidas() {
  const guia = $('comidaGuiaNutrientes');
  if (guia && !guia.dataset.rendered) {
    guia.dataset.rendered = '1';
    guia.innerHTML = `
      <div class="faq-item">
        <strong>Paso a paso para iniciar</strong>
        <p><strong>Paso N°1:</strong> Todos los días integra alimentos intentando armar un plato nutritivo y variado.<br>
        <strong>Paso N°2:</strong> Puedes elegir 1 o varios alimentos por categoría según lo que prepares.<br>
        <strong>Simbología al final del nombre:</strong> 🌾 Alto en fibra · 🦷 Alto en calcio · 🌿 Alto en hierro · ❗ Alérgeno.</p>
      </div>
      ${GRUPOS_COMIDA.map((g) => `
        <div class="faq-item" style="border-left:4px solid ${g.color};">
          <strong>${g.icono} ${g.nombre}</strong>
          <p><strong>Nutrientes clave:</strong> ${g.nutrientes}<br><strong>Tip práctico:</strong> ${g.tip}</p>
        </div>
      `).join('')}
    `;
  }

  const proh = $('comidaProhibidosLista');
  if (proh && !proh.dataset.rendered) {
    proh.dataset.rendered = '1';
    proh.innerHTML = `
      <div class="prohibidos-grid">
        ${ALIMENTOS_PROHIBIDOS.map((p) => `
          <div class="prohibido-card">
            <img class="alimento-thumb" src="${alimentoSvgDataUri({ id: 'proh_' + p.forma, nombre: p.nombre, forma: p.forma, c1: p.c1, c2: p.c2 })}" alt="${escapeHtml(p.nombre)}">
            <div>
              <strong>${escapeHtml(p.nombre)}</strong>
              <small>⚠️ ${escapeHtml(p.motivo)}</small>
            </div>
          </div>
        `).join('')}
      </div>
      <p class="form-hint" style="margin-top:10px;">💡 Frutos secos, maní, zanahoria y manzana <strong>SÍ se pueden ofrecer</strong> si se modifica la textura (molidos, cocidos, untables).</p>
    `;
  }
}

function renderComidas() {
  if (!$('tab-comidas')) return;
  if ($('comidaFecha') && !$('comidaFecha').value) $('comidaFecha').value = dayKey(new Date());
  if ($('comidaHora') && !$('comidaHora').value) $('comidaHora').value = fmtTime(new Date());

  const fechaSel = $('comidaFecha')?.value || dayKey(new Date());
  const ctx = calcularContextoComidas(fechaSel);

  const probadosCount = ctx.alimentosPrincipales.filter((a) => ctx.probadosHistoricos.has(a.id)).length;
  const totalCat = ctx.alimentosPrincipales.length || 1;
  const pct = Math.min(100, Math.round((probadosCount / totalCat) * 100));

  if ($('comidaSemanaActual')) $('comidaSemanaActual').textContent = `Semana ${ctx.semanaActual}`;
  if ($('comidaSemanaInput') && document.activeElement !== $('comidaSemanaInput')) {
    $('comidaSemanaInput').value = String(ctx.semanaActual);
  }
  if ($('comidaAlimentosProbados')) $('comidaAlimentosProbados').textContent = `${probadosCount} / ${totalCat}`;
  if ($('comidaGrupoSugeridoHoy')) $('comidaGrupoSugeridoHoy').textContent = `${ctx.grupoSugerido.icono} ${ctx.grupoSugerido.nombre}`;
  if ($('comidaAlergiasDetectadas')) $('comidaAlergiasDetectadas').textContent = String(ctx.alergiasMap.size);
  if ($('comidaCatalogoStatus')) $('comidaCatalogoStatus').textContent = `${probadosCount} de ${totalCat} alimentos integrados (${pct}%) · +${ctx.alinosCatalogo.length} aliños opcionales`;
  if ($('comidaCatalogoBar')) $('comidaCatalogoBar').style.width = `${pct}%`;

  const bloqueadosNombres = Array.from(ctx.usadosSemanaAnterior)
    .map((id) => ctx.catalogoMap.get(id)?.nombre)
    .filter(Boolean);
  if ($('comidaReglaTexto')) {
    if (ctx.semanaActual > 1 && bloqueadosNombres.length > 0) {
      $('comidaReglaTexto').innerHTML = `<strong>Semana ${ctx.semanaActual}:</strong> Puedes agregar libremente todos los alimentos que quieras por categoría y marcar cuál es <strong>✨ Nuevo</strong>. Sugerencia semanal: variar respecto a la Semana ${ctx.semanaActual - 1} (${bloqueadosNombres.slice(0, 5).map(escapeHtml).join(', ')}${bloqueadosNombres.length > 5 ? '…' : ''}).`;
    } else {
      $('comidaReglaTexto').innerHTML = `<strong>Semana ${ctx.semanaActual}:</strong> Plato libre y flexible — puedes agregar <strong>uno o varios alimentos por categoría</strong> (o con la lupa 🔍) y marcar con <strong>✨ Nuevo</strong> cuál alimento fue nuevo en el plato.`;
    }
  }

  renderPlatoVisualSlots(ctx);
  renderBusquedaRapidaPlato(ctx);
  renderSelectorGrupoComida(ctx);
  renderAlinosSelector(ctx);
  renderCatalogoComidas(ctx);
  renderGuiasComidas();

  $('tablaComidas').innerHTML = tablaHTML(
    ['Hora / Comida', 'Plato e ingredientes'],
    groupByDay(ctx.platos, 'fecha'),
    (p) => {
      const ingNorm = normalizarIngredientesPlato(p.ingredientes);
      const nuevosSet = new Set(p.alimentosNuevos?.length ? p.alimentosNuevos : (p.alimentoNuevo ? [p.alimentoNuevo] : []));
      const pillsPrincipales = [];
      for (const g of GRUPOS_COMIDA) {
        for (const id of ingNorm[g.key]) {
          const item = ctx.catalogoMap.get(id) || { id, nombre: id, grupo: g.key };
          const esNuevo = nuevosSet.has(id);
          const esAlergia = (p.reacciones || []).includes(id);
          pillsPrincipales.push(`<span class="comida-ing-pill${esNuevo ? ' nuevo' : ''}${esAlergia ? ' alergia' : ''}"><img class="alimento-thumb-sm" src="${alimentoSvgDataUri(item)}" alt=""> ${escapeHtml(item.nombre)}${esNuevo ? ' ✨' : ''}${esAlergia ? ' 🚨' : ''}</span>`);
        }
      }

      const pillsAlinos = (p.alinos || []).map((alId) => {
        const item = ctx.catalogoMap.get(alId) || { id: alId, nombre: alId, grupo: 'alino' };
        const esAlergia = (p.reacciones || []).includes(alId);
        return `<span class="comida-ing-pill alino${esAlergia ? ' alergia' : ''}" title="Aliño opcional"><img class="alimento-thumb-sm" src="${alimentoSvgDataUri(item)}" alt=""> 🧂 ${escapeHtml(item.nombre)}${esAlergia ? ' 🚨' : ''}</span>`;
      });

      const pills = [...pillsPrincipales, ...pillsAlinos].join('');

      const alergiaBadge = (p.reacciones || []).length
        ? `<span class="plato-slot-tag alergia" style="margin-left:4px;">🚨 Alergia (${p.reacciones.length})</span>`
        : '';
      const semTag = p.semana ? `<small style="color:var(--muted); display:block;">Semana ${p.semana}</small>` : '';

      return `<tr>
        <td class="comida-col-hora comida-hist-row" data-comida-id="${p.id}" style="cursor:pointer;"><strong>${escapeHtml((p.hora || '12:00').slice(0, 5))}</strong><br><small style="color:var(--text-2);">${escapeHtml(p.tiempo)}</small>${semTag}</td>
        <td colspan="2" class="comida-col-plato">
          <div class="comida-ing-mini comida-hist-row" data-comida-id="${p.id}" style="cursor:pointer;">${pills || '—'}${alergiaBadge}</div>
          <div class="comida-row-actions">
            <button type="button" class="comida-hist-btn" data-comida-id="${p.id}" title="Ver detalle y alergias">👁️ Ver</button>
            <button type="button" class="comida-edit-btn" data-comida-edit-id="${p.id}" title="Editar composición del plato">✏️ Editar</button>
            <button type="button" class="del-btn" data-tabla="bitacora" data-id="${p.id}" aria-label="Eliminar">🗑</button>
          </div>
        </td>
      </tr>`;
    },
    (rows) => `${rows.length} plato${rows.length > 1 ? 's' : ''}`,
    (rows) => `${rows.length} plato${rows.length > 1 ? 's' : ''}`
  );
}

function cancelarEdicionPlato() {
  comidaEditId = null;
  comidaDraftPlato = crearDraftPlatoVacio();
  comidaDraftAlinos = [];
  comidaDraftNuevos = [];
  comidaGrupoActivo = null;
  if ($('comidaNotas')) $('comidaNotas').value = '';
  if ($('comidaEditBanner')) $('comidaEditBanner').classList.add('hidden');
  if ($('comidaFormTitulo')) $('comidaFormTitulo').textContent = '🍽️ Armar plato del día';
  if ($('btnGuardarPlato')) $('btnGuardarPlato').textContent = '💾 Guardar plato del día';
  renderComidas();
}

function cargarPlatoParaEditar(id) {
  const platos = leerPlatosComida();
  const plato = platos.find((p) => String(p.id) === String(id));
  if (!plato) return;

  $('comidaModal')?.classList.add('hidden');
  comidaEditId = plato.id;
  comidaDraftPlato = normalizarIngredientesPlato(plato.ingredientes);
  comidaDraftAlinos = Array.isArray(plato.alinos) ? [...plato.alinos] : [];
  comidaDraftNuevos = Array.isArray(plato.alimentosNuevos) && plato.alimentosNuevos.length
    ? [...plato.alimentosNuevos]
    : (plato.alimentoNuevo ? [plato.alimentoNuevo] : []);
  comidaGrupoActivo = null;

  if ($('comidaFecha')) $('comidaFecha').value = plato.fecha || dayKey(new Date());
  if ($('comidaHora')) $('comidaHora').value = (plato.hora || '12:00').slice(0, 5);
  if ($('comidaTiempo')) $('comidaTiempo').value = plato.tiempo || 'Almuerzo';
  if ($('comidaNotas')) $('comidaNotas').value = plato.notas || '';

  if ($('comidaEditBanner')) {
    $('comidaEditBanner').classList.remove('hidden');
  }
  if ($('comidaEditBannerTxt')) {
    $('comidaEditBannerTxt').textContent = `✏️ Editando plato: ${plato.tiempo} (${plato.fecha} · ${(plato.hora || '12:00').slice(0, 5)})`;
  }
  if ($('comidaFormTitulo')) {
    $('comidaFormTitulo').textContent = '✏️ Editar composición del plato';
  }
  if ($('btnGuardarPlato')) {
    $('btnGuardarPlato').textContent = '💾 Actualizar composición del plato';
  }

  renderComidas();
  $('formComidaPlato')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast('Plato cargado para editar su composición ✏️');
}

function sugerirPlatoDelDia() {
  const fechaSel = $('comidaFecha')?.value || dayKey(new Date());
  const ctx = calcularContextoComidas(fechaSel);
  const nuevoDraft = crearDraftPlatoVacio();
  const nuevosSugeridos = [];
  let yaPusoNuevo = ctx.yaHayNuevoHoy;

  for (const g of GRUPOS_COMIDA) {
    const bloqueados = ctx.bloqueadosPorGrupo[g.key] || new Set();
    const candidatos = ctx.alimentosPrincipales.filter((a) => a.grupo === g.key && !ctx.alergiasMap.has(a.id) && !bloqueados.has(a.id));
    const nuevos = candidatos.filter((a) => !ctx.probadosHistoricos.has(a.id));
    const probados = candidatos.filter((a) => ctx.probadosHistoricos.has(a.id));

    if (!yaPusoNuevo && g.key === ctx.grupoSugerido.key && nuevos.length > 0) {
      nuevoDraft[g.key] = [nuevos[0].id];
      nuevosSugeridos.push(nuevos[0].id);
      yaPusoNuevo = true;
    } else if (probados.length > 0) {
      const noUsadosEstaSem = probados.filter((a) => !ctx.usadosEstaSemana.has(a.id));
      const pool = noUsadosEstaSem.length > 0 ? noUsadosEstaSem : probados;
      nuevoDraft[g.key] = [pool[Math.floor(Math.random() * pool.length)].id];
    } else if (!yaPusoNuevo && nuevos.length > 0) {
      nuevoDraft[g.key] = [nuevos[0].id];
      nuevosSugeridos.push(nuevos[0].id);
      yaPusoNuevo = true;
    }
  }

  comidaDraftPlato = nuevoDraft;
  comidaDraftNuevos = nuevosSugeridos;
  comidaGrupoActivo = null;
  renderComidas();
  toast('Plato sugerido según ciclo semanal ✓');
}

function abrirComidaModal(id) {
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  const plato = ctx.platos.find((p) => String(p.id) === String(id));
  if (!plato) return;
  comidaModalId = plato.id;

  $('comidaModalTitulo').textContent = `🍽️ ${plato.tiempo} — ${fmtDayLabel(plato.fecha)}`;
  $('comidaModalMeta').innerHTML = `
    <strong>Fecha:</strong> ${plato.fecha} · <strong>Hora:</strong> ${(plato.hora || '12:00').slice(0, 5)}${plato.semana ? ` · <strong>Semana:</strong> ${plato.semana}` : ''}
    ${plato.notas ? `<br><strong>Notas:</strong> ${escapeHtml(plato.notas)}` : ''}
  `;

  const ingRows = [];
  const checkRows = [];
  const ingNorm = normalizarIngredientesPlato(plato.ingredientes);
  const nuevosSet = new Set(plato.alimentosNuevos?.length ? plato.alimentosNuevos : (plato.alimentoNuevo ? [plato.alimentoNuevo] : []));

  for (const g of GRUPOS_COMIDA) {
    for (const foodId of ingNorm[g.key]) {
      if (!foodId) continue;
      const item = ctx.catalogoMap.get(foodId) || { id: foodId, nombre: foodId, grupo: g.key };
      const esNuevo = nuevosSet.has(foodId);
      const marcadoAlergia = (plato.reacciones || []).includes(foodId);

      ingRows.push(`
        <div class="comida-modal-row">
          <div class="comida-modal-row-left">
            <img class="alimento-thumb" src="${alimentoSvgDataUri(item)}" alt="${escapeHtml(item.nombre)}">
            <div>
              <strong style="font-size:0.88rem; display:block;">${escapeHtml(item.nombre)}</strong>
              <small style="color:var(--text-2);">${g.icono} ${g.nombre}</small>
            </div>
          </div>
          <button type="button" class="plato-item-nuevo-btn${esNuevo ? ' active' : ''}" data-modal-toggle-nuevo="${escapeHtml(foodId)}" title="Toca para marcar o desmarcar este alimento como Nuevo en este plato">${esNuevo ? '✨ Nuevo ✓' : '＋ Nuevo'}</button>
        </div>
      `);

      checkRows.push(`
        <label class="alergia-check-item${marcadoAlergia ? ' selected' : ''}">
          <span style="display:flex; align-items:center; gap:8px;">
            <img class="alimento-thumb-sm" src="${alimentoSvgDataUri(item)}" alt="">
            <span><strong>${escapeHtml(item.nombre)}</strong> <small style="color:var(--muted);">(${g.nombre})</small></span>
          </span>
          <span style="display:inline-flex; align-items:center; gap:6px; flex-shrink:0;">
            <span class="alergia-check-badge">✓ Alergia</span>
            <input type="checkbox" class="alergia-food-chk" value="${escapeHtml(foodId)}" ${marcadoAlergia ? 'checked' : ''}>
          </span>
        </label>
      `);
    }
  }

  for (const alinoId of (plato.alinos || [])) {
    if (!alinoId) continue;
    const item = ctx.catalogoMap.get(alinoId) || { id: alinoId, nombre: alinoId, grupo: 'alino' };
    const esNuevo = nuevosSet.has(alinoId);
    const marcadoAlergia = (plato.reacciones || []).includes(alinoId);

    ingRows.push(`
      <div class="comida-modal-row">
        <div class="comida-modal-row-left">
          <img class="alimento-thumb" src="${alimentoSvgDataUri(item)}" alt="${escapeHtml(item.nombre)}">
          <div>
            <strong style="font-size:0.88rem; display:block;">${escapeHtml(item.nombre)}</strong>
            <small style="color:var(--text-2);">🧂 Aliño (opcional)</small>
          </div>
        </div>
        <button type="button" class="plato-item-nuevo-btn${esNuevo ? ' active' : ''}" data-modal-toggle-nuevo="${escapeHtml(alinoId)}" title="Toca para marcar o desmarcar como Nuevo">${esNuevo ? '✨ Nuevo ✓' : '＋ Nuevo'}</button>
      </div>
    `);

    checkRows.push(`
      <label class="alergia-check-item${marcadoAlergia ? ' selected' : ''}">
        <span style="display:flex; align-items:center; gap:8px;">
          <img class="alimento-thumb-sm" src="${alimentoSvgDataUri(item)}" alt="">
          <span><strong>${escapeHtml(item.nombre)}</strong> <small style="color:var(--muted);">(Aliño)</small></span>
        </span>
        <span style="display:inline-flex; align-items:center; gap:6px; flex-shrink:0;">
          <span class="alergia-check-badge">✓ Alergia</span>
          <input type="checkbox" class="alergia-food-chk" value="${escapeHtml(alinoId)}" ${marcadoAlergia ? 'checked' : ''}>
        </span>
      </label>
    `);
  }

  $('comidaModalIngredientes').innerHTML = ingRows.length ? ingRows.join('') : '<p class="empty-msg">Sin ingredientes</p>';
  $('comidaModalAlergiaChecks').innerHTML = checkRows.length ? checkRows.join('') : '<p class="empty-msg">Sin ingredientes</p>';
  $('comidaModalReaccionNotas').value = plato.reaccionNotas || '';

  const sintomasSet = new Set(plato.sintomas || []);
  document.querySelectorAll('#comidaModalSintomas .sintoma-chip').forEach((chip) => {
    chip.classList.toggle('active', sintomasSet.has(chip.dataset.sintoma));
  });

  $('comidaModal').classList.remove('hidden');
}

async function actualizarSemanaManual(nuevaSemana) {
  const sem = Math.max(1, Math.min(99, Math.round(Number(nuevaSemana) || 1)));
  localStorage.setItem('nebu_comida_semana', String(sem));
  if ($('comidaSemanaInput')) $('comidaSemanaInput').value = String(sem);
  if ($('comidaSemanaActual')) $('comidaSemanaActual').textContent = `Semana ${sem}`;
  renderComidas();
  const custom = leerComidaCustom();
  custom.semanaManual = sem;
  await guardarComidaCustom(custom);
  renderComidas();
  toast(`Ciclo ajustado a Semana ${sem} ✓`);
}

// Eventos interactivos del Módulo de Comidas
$('btnSemanaMenos')?.addEventListener('click', () => {
  const actual = Number($('comidaSemanaInput')?.value || 1);
  if (actual > 1) actualizarSemanaManual(actual - 1);
});
$('btnSemanaMas')?.addEventListener('click', () => {
  const actual = Number($('comidaSemanaInput')?.value || 1);
  actualizarSemanaManual(actual + 1);
});
$('comidaSemanaInput')?.addEventListener('change', () => {
  actualizarSemanaManual($('comidaSemanaInput').value);
});

$('comidaFecha')?.addEventListener('change', () => renderComidas());
$('btnSugerirPlato')?.addEventListener('click', sugerirPlatoDelDia);
$('btnLimpiarPlato')?.addEventListener('click', () => {
  comidaDraftPlato = crearDraftPlatoVacio();
  comidaDraftAlinos = [];
  comidaDraftNuevos = [];
  comidaGrupoActivo = null;
  renderComidas();
});
$('btnCancelarEditPlato')?.addEventListener('click', cancelarEdicionPlato);

$('platoSelectorClose')?.addEventListener('click', cerrarSelectorGrupoModal);
$('platoSelectorCloseX')?.addEventListener('click', cerrarSelectorGrupoModal);
$('platoSelectorGrupoWrap')?.addEventListener('click', (e) => {
  if (e.target === $('platoSelectorGrupoWrap')) cerrarSelectorGrupoModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('platoSelectorGrupoWrap')?.classList.contains('hidden')) {
    cerrarSelectorGrupoModal();
  }
});
$('platoSelectorSearch')?.addEventListener('input', () => {
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderSelectorGrupoComida(ctx);
});
$('platoSelectorSearchClear')?.addEventListener('click', () => {
  if ($('platoSelectorSearch')) $('platoSelectorSearch').value = '';
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderSelectorGrupoComida(ctx);
});
$('platoSelectorLimpiar')?.addEventListener('click', () => {
  if (!comidaGrupoActivo) return;
  const actuales = comidaDraftPlato[comidaGrupoActivo] || [];
  comidaDraftNuevos = comidaDraftNuevos.filter((x) => !actuales.includes(x));
  comidaDraftPlato[comidaGrupoActivo] = [];
  renderComidas();
});

$('platoBusquedaRapida')?.addEventListener('input', () => {
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderBusquedaRapidaPlato(ctx);
});
$('platoBusquedaRapidaClear')?.addEventListener('click', () => {
  if ($('platoBusquedaRapida')) $('platoBusquedaRapida').value = '';
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderBusquedaRapidaPlato(ctx);
});
$('platoBusquedaResultados')?.addEventListener('click', async (e) => {
  const pickBtn = e.target.closest('[data-quick-pick]');
  if (pickBtn) {
    const id = pickBtn.dataset.quickPick;
    const grupo = pickBtn.dataset.quickGrupo || 'verdura';
    toggleIngredienteEnDraft(id, grupo);
    renderComidas();
    return;
  }
  const createBtn = e.target.closest('[data-quick-create]');
  if (createBtn) {
    const rawNombre = (createBtn.dataset.quickCreate || '').trim();
    if (!rawNombre) return;
    const grupoDestino = comidaGrupoActivo || 'verdura';
    const id = 'custom_' + rawNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_');
    const custom = leerComidaCustom();
    if (!obtenerCatalogoAlimentos().some((a) => a.id === id)) {
      const nuevoItem = normalizarItemAlimento({ id, nombre: rawNombre, grupo: grupoDestino, forma: 'custom' });
      custom.customFoods.push(nuevoItem);
      await guardarComidaCustom(custom);
    }
    toggleIngredienteEnDraft(id, grupoDestino);
    if ($('platoBusquedaRapida')) $('platoBusquedaRapida').value = '';
    renderComidas();
    toast(`"${rawNombre}" agregado al plato ✓`);
  }
});

$('platoVisualSlots')?.addEventListener('click', (e) => {
  const nuevoBtn = e.target.closest('[data-toggle-nuevo-food]');
  if (nuevoBtn) {
    e.stopPropagation();
    toggleNuevoEnDraft(nuevoBtn.dataset.toggleNuevoFood);
    renderComidas();
    return;
  }
  const delChip = e.target.closest('[data-remove-slot-food]');
  if (delChip) {
    e.stopPropagation();
    const gk = delChip.dataset.removeSlotGrupo;
    const fid = delChip.dataset.removeSlotFood;
    if (gk && Array.isArray(comidaDraftPlato[gk])) {
      comidaDraftPlato[gk] = comidaDraftPlato[gk].filter((x) => x !== fid);
      comidaDraftNuevos = comidaDraftNuevos.filter((x) => x !== fid);
      renderComidas();
    }
    return;
  }
  const slot = e.target.closest('.plato-slot');
  if (!slot) return;
  abrirSelectorGrupoModal(slot.dataset.grupo);
});

$('platoSelectorOpciones')?.addEventListener('click', (e) => {
  const grid = $('platoSelectorOpciones');
  const prevScrollTop = grid ? grid.scrollTop : 0;
  const nuevoBtn = e.target.closest('[data-toggle-nuevo-food]');
  if (nuevoBtn) {
    e.stopPropagation();
    toggleNuevoEnDraft(nuevoBtn.dataset.toggleNuevoFood);
    renderComidas();
    if (grid) grid.scrollTop = prevScrollTop;
    return;
  }
  const btn = e.target.closest('.alimento-item');
  if (!btn || btn.disabled || !comidaGrupoActivo) return;
  const alId = btn.dataset.pickAlimento;
  const arrAntes = Array.isArray(comidaDraftPlato[comidaGrupoActivo]) ? comidaDraftPlato[comidaGrupoActivo] : [];
  const prevCount = arrAntes.length;
  const yaEstaba = prevCount > 0 && arrAntes.includes(alId);

  if (alId === '__clear__') {
    const actuales = comidaDraftPlato[comidaGrupoActivo] || [];
    comidaDraftNuevos = comidaDraftNuevos.filter((x) => !actuales.includes(x));
    comidaDraftPlato[comidaGrupoActivo] = [];
  } else if (alId) {
    toggleIngredienteEnDraft(alId, comidaGrupoActivo);
  }
  renderComidas();

  const arrDespues = Array.isArray(comidaDraftPlato[comidaGrupoActivo]) ? comidaDraftPlato[comidaGrupoActivo] : [];
  const esPrimerIngrediente = !yaEstaba && prevCount === 0 && arrDespues.length > 0;
  if (grid) {
    if (esPrimerIngrediente) {
      requestAnimationFrame(() => {
        try {
          grid.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
          grid.scrollTop = 0;
        }
        const card = $('platoSelectorModalCard');
        if (card && card.scrollTop > 0) {
          try { card.scrollTo({ top: 0, behavior: 'smooth' }); } catch { card.scrollTop = 0; }
        }
      });
    } else {
      grid.scrollTop = prevScrollTop;
    }
  }
  if (document.activeElement && document.activeElement.closest?.('#platoSelectorOpciones')) {
    document.activeElement.blur?.();
  }
});

$('platoAlinosGrid')?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-alino-id]');
  if (!chip) return;
  const id = chip.dataset.alinoId;
  toggleIngredienteEnDraft(id, 'alino');
  chip.blur?.();
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderPlatoVisualSlots(ctx);
  renderAlinosSelector(ctx);
});

$('btnLimpiarAlinos')?.addEventListener('click', () => {
  comidaDraftAlinos = [];
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderPlatoVisualSlots(ctx);
  renderAlinosSelector(ctx);
});

$('comidaCatalogoSearch')?.addEventListener('input', () => {
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderCatalogoComidas(ctx);
});
$('comidaCatalogoSearchClear')?.addEventListener('click', () => {
  if ($('comidaCatalogoSearch')) $('comidaCatalogoSearch').value = '';
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderCatalogoComidas(ctx);
});

$('comidaCatalogoFiltro')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.chip-filter');
  if (!btn) return;
  comidaCatalogoFiltroGrupo = btn.dataset.catGrupo || 'todos';
  const ctx = calcularContextoComidas($('comidaFecha')?.value || dayKey(new Date()));
  renderCatalogoComidas(ctx);
});

$('comidaCatalogoGrid')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-toggle-cat]');
  if (!btn || btn.disabled) return;
  const alId = btn.dataset.toggleCat;
  btn.disabled = true;
  try {
    const custom = leerComidaCustom();
    const idx = custom.manualProbados.indexOf(alId);
    if (idx >= 0) {
      custom.manualProbados.splice(idx, 1);
      toast('Desmarcado de integrados manualmente');
    } else {
      custom.manualProbados.push(alId);
      toast('Marcado como ya integrado ✓');
    }
    await guardarComidaCustom(custom);
    renderComidas();
  } finally {
    btn.disabled = false;
  }
});

$('btnAgregarAlimentoCat')?.addEventListener('click', async () => {
  const nombre = ($('nuevoAlimNombre')?.value || '').trim();
  const grupo = $('nuevoAlimGrupo')?.value || 'verdura';
  if (!nombre) { toast('Escribe el nombre del alimento', true); return; }
  const btn = $('btnAgregarAlimentoCat');
  btn.disabled = true;
  try {
    const id = 'custom_' + nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_');
    const custom = leerComidaCustom();
    if (obtenerCatalogoAlimentos().some((a) => a.id === id || (a.nombreBase || a.nombre).toLowerCase() === nombre.toLowerCase())) {
      toast('Ese alimento ya existe en el catálogo', true);
      return;
    }
    const itemNuevo = normalizarItemAlimento({
      id,
      nombre,
      grupo,
      forma: grupo === 'alino' ? 'hierba' : 'custom',
      fibra: Boolean($('nuevoAlimFibra')?.checked),
      calcio: Boolean($('nuevoAlimCalcio')?.checked),
      hierro: Boolean($('nuevoAlimHierro')?.checked),
      alergeno: Boolean($('nuevoAlimAlergeno')?.checked),
      opcional: grupo === 'alino',
    });
    custom.customFoods.push(itemNuevo);
    await guardarComidaCustom(custom);
    $('nuevoAlimNombre').value = '';
    if ($('nuevoAlimFibra')) $('nuevoAlimFibra').checked = false;
    if ($('nuevoAlimCalcio')) $('nuevoAlimCalcio').checked = false;
    if ($('nuevoAlimHierro')) $('nuevoAlimHierro').checked = false;
    if ($('nuevoAlimAlergeno')) $('nuevoAlimAlergeno').checked = false;
    toast(`"${itemNuevo.nombre}" agregado al catálogo ✓`);
    renderComidas();
  } finally {
    btn.disabled = false;
  }
});

$('formComidaPlato')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { fecha, hora } = comidaEditId
    ? { fecha: $('comidaFecha').value || dayKey(new Date()), hora: $('comidaHora').value || fmtTime(new Date()) }
    : obtenerFechaYHoraRegistro('comidaFecha', 'comidaHora');
  const tiempo = $('comidaTiempo').value || 'Almuerzo';
  const notas = ($('comidaNotas').value || '').trim();
  const ingNormalizados = normalizarIngredientesPlato(comidaDraftPlato);
  const todosIdsPrincipales = obtenerIdsIngredientesPlato(ingNormalizados);
  if (!todosIdsPrincipales.length && !comidaDraftAlinos.length) {
    toast('Agrega al menos 1 alimento al plato', true);
    return;
  }

  const ctx = calcularContextoComidas(fecha);
  const idsValidosPlato = new Set([...todosIdsPrincipales, ...comidaDraftAlinos]);
  const nuevosIds = comidaDraftNuevos.filter((id) => idsValidosPlato.has(id));
  let primerNuevoGrupo = null;
  for (const g of GRUPOS_COMIDA) {
    if (ingNormalizados[g.key].some((id) => nuevosIds.includes(id))) {
      primerNuevoGrupo = g.key;
      break;
    }
  }

  const submitBtn = $('btnGuardarPlato') || e.target.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  try {
    if (comidaEditId) {
      const regExistente = (cache.bitacora || []).find((r) => String(r.id) === String(comidaEditId));
      let previo = {};
      try { previo = JSON.parse(regExistente?.notas || '{}'); } catch {}
      const reaccionesPrev = Array.isArray(previo.reacciones)
        ? previo.reacciones.filter((id) => idsValidosPlato.has(id))
        : [];

      const payloadActualizado = {
        ...previo,
        fecha,
        hora,
        tiempo,
        semana: ctx.semanaActual,
        ingredientes: ingNormalizados,
        alinos: [...comidaDraftAlinos],
        alimentoNuevo: nuevosIds[0] || null,
        alimentosNuevos: nuevosIds,
        alimentoNuevoGrupo: primerNuevoGrupo,
        reacciones: reaccionesPrev,
        notas,
      };
      const { error } = await db.from('bitacora').update({
        fecha,
        notas: JSON.stringify(payloadActualizado),
      }).eq('id', comidaEditId);
      if (error) {
        toast(`Error: ${error.message}`, true);
        return;
      }
      await loadData('bitacora');
      toast('Composición del plato actualizada ✓');
      cancelarEdicionPlato();
    } else {
      const payloadPlato = {
        fecha,
        hora,
        tiempo,
        semana: ctx.semanaActual,
        ingredientes: ingNormalizados,
        alinos: [...comidaDraftAlinos],
        alimentoNuevo: nuevosIds[0] || null,
        alimentosNuevos: nuevosIds,
        alimentoNuevoGrupo: primerNuevoGrupo,
        reacciones: [],
        sintomas: [],
        reaccionNotas: '',
        notas,
      };
      const ok = await insertar('bitacora', {
        titulo: SYSTEM_COMIDA_PLATO,
        fecha,
        notas: JSON.stringify(payloadPlato),
      });
      if (ok) {
        comidaDraftPlato = crearDraftPlatoVacio();
        comidaDraftAlinos = [];
        comidaDraftNuevos = [];
        comidaGrupoActivo = null;
        $('comidaNotas').value = '';
        if ($('platoBusquedaRapida')) $('platoBusquedaRapida').value = '';
        renderComidas();
      }
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

document.addEventListener('click', (e) => {
  const delBtn = e.target.closest('.del-btn');
  if (delBtn) return;
  const editTarget = e.target.closest('[data-comida-edit-id]');
  if (editTarget && editTarget.dataset.comidaEditId) {
    cargarPlatoParaEditar(editTarget.dataset.comidaEditId);
    return;
  }
  const histTarget = e.target.closest('[data-comida-id]');
  if (histTarget && histTarget.dataset.comidaId) {
    abrirComidaModal(histTarget.dataset.comidaId);
  }
});

$('comidaModalIngredientes')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-modal-toggle-nuevo]');
  if (!btn) return;
  const activo = btn.classList.toggle('active');
  btn.textContent = activo ? '✨ Nuevo ✓' : '＋ Nuevo';
});

$('comidaModalEditar')?.addEventListener('click', () => {
  if (comidaModalId) cargarPlatoParaEditar(comidaModalId);
});
$('comidaModalClose')?.addEventListener('click', () => $('comidaModal').classList.add('hidden'));
$('comidaModal')?.addEventListener('click', (e) => { if (e.target === $('comidaModal')) $('comidaModal').classList.add('hidden'); });

$('comidaModalAlergiaChecks')?.addEventListener('change', (e) => {
  const chk = e.target.closest('.alergia-food-chk');
  if (!chk) return;
  chk.closest('.alergia-check-item')?.classList.toggle('selected', chk.checked);
  chk.blur?.();
});

$('comidaModalSintomas')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.sintoma-chip');
  if (chip) {
    chip.classList.toggle('active');
    chip.blur?.();
  }
});

$('comidaModalGuardar')?.addEventListener('click', async () => {
  const reg = (cache.bitacora || []).find((r) => String(r.id) === String(comidaModalId));
  if (!reg) return;
  const btn = $('comidaModalGuardar');
  btn.disabled = true;
  try {
    const plato = JSON.parse(reg.notas || '{}');
    const reacciones = Array.from(document.querySelectorAll('.alergia-food-chk:checked')).map((chk) => chk.value);
    const sintomas = Array.from(document.querySelectorAll('#comidaModalSintomas .sintoma-chip.active')).map((c) => c.dataset.sintoma);
    const reaccionNotas = ($('comidaModalReaccionNotas').value || '').trim();
    const nuevosModal = Array.from(document.querySelectorAll('#comidaModalIngredientes [data-modal-toggle-nuevo].active')).map((b) => b.dataset.modalToggleNuevo);

    plato.reacciones = reacciones;
    plato.sintomas = sintomas;
    plato.reaccionNotas = reaccionNotas;
    plato.alimentosNuevos = nuevosModal;
    plato.alimentoNuevo = nuevosModal[0] || null;

    const { error } = await db.from('bitacora').update({ notas: JSON.stringify(plato) }).eq('id', reg.id);
    if (error) { toast(`Error: ${error.message}`, true); return; }

    // Sincronizar alergias detectadas en ficha clínica del bebé si se agregaron nuevas
    if (reacciones.length > 0 && bebe) {
      const catMap = new Map(obtenerCatalogoAlimentos().map((a) => [a.id, a.nombre]));
      const nombresReacc = reacciones.map((id) => catMap.get(id) || id);
      const actual = (bebe.alergias || '').trim();
      const faltantes = nombresReacc.filter((n) => !actual.toLowerCase().includes(n.toLowerCase()));
      if (faltantes.length > 0) {
        const nuevoTxt = actual ? `${actual}, ${faltantes.join(', ')}` : faltantes.join(', ');
        await db.from('bebes').update({ alergias: nuevoTxt }).eq('id', bebe.id);
        bebe.alergias = nuevoTxt;
      }
    }

    await loadData('bitacora');
    $('comidaModal').classList.add('hidden');
    toast('Evaluación del plato guardada ✓');
    renderComidas();
  } finally {
    btn.disabled = false;
  }
});

$('comidaModalEliminar')?.addEventListener('click', async () => {
  if (!comidaModalId) return;
  $('comidaModal').classList.add('hidden');
  await eliminar('bitacora', comidaModalId);
});

function renderAlertas() {
  if (typeof evaluarAlertasRutina !== 'function') return;
  const res = evaluarAlertasRutina(cache);
  window.conteoAlertasActivas = res.conteoActivas;

  const globalBadge = $('alertasBadgeGlobal');
  if (globalBadge) {
    if (res.conteoActivas === 0) {
      globalBadge.textContent = '🟢 Todo al día';
      globalBadge.style.background = 'rgba(25, 158, 112, 0.2)';
      globalBadge.style.color = '#199e70';
    } else {
      globalBadge.textContent = `🚨 ${res.conteoActivas} alerta${res.conteoActivas > 1 ? 's' : ''} activa${res.conteoActivas > 1 ? 's' : ''}`;
      globalBadge.style.background = 'rgba(239, 68, 68, 0.2)';
      globalBadge.style.color = '#ef4444';
    }
  }

  // 1. Hambre
  const cardHambre = $('cardAlertaHambre');
  const txtHambre = $('txtAlertaHambre');
  const badgeHambre = $('badgeAlertaHambre');
  if (cardHambre && txtHambre && badgeHambre) {
    txtHambre.textContent = res.hambre.mensaje;
    if (res.hambre.activa) {
      cardHambre.style.borderLeftColor = '#ef4444';
      badgeHambre.textContent = res.hambre.durmiendo ? '⚠️ >8h Durmiendo' : '⚠️ Alerta';
      badgeHambre.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeHambre.style.color = '#ef4444';
    } else if (res.hambre.durmiendo) {
      cardHambre.style.borderLeftColor = '#9085e9';
      badgeHambre.textContent = 'Durmiendo 💤';
      badgeHambre.style.background = 'rgba(144, 133, 233, 0.15)';
      badgeHambre.style.color = '#9085e9';
    } else {
      cardHambre.style.borderLeftColor = '#199e70';
      badgeHambre.textContent = 'Normal';
      badgeHambre.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeHambre.style.color = '#199e70';
    }
  }

  // Hierro (08:00 hrs)
  const cardHierro = $('cardAlertaHierro');
  const txtHierro = $('txtAlertaHierro');
  const badgeHierro = $('badgeAlertaHierro');
  if (cardHierro && txtHierro && badgeHierro && res.hierro) {
    txtHierro.textContent = res.hierro.mensaje;
    if (res.hierro.activa) {
      cardHierro.style.borderLeftColor = '#ef4444';
      badgeHierro.textContent = '⚠️ Alerta';
      badgeHierro.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeHierro.style.color = '#ef4444';
    } else {
      cardHierro.style.borderLeftColor = '#199e70';
      badgeHierro.textContent = res.hierro.tomadoHoy ? 'Al día ✓' : 'Programado 08:00';
      badgeHierro.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeHierro.style.color = '#199e70';
    }
  }

  // B12 (17:30 hrs)
  const cardB12 = $('cardAlertaB12');
  const txtB12 = $('txtAlertaB12');
  const badgeB12 = $('badgeAlertaB12');
  if (cardB12 && txtB12 && badgeB12 && res.b12) {
    txtB12.textContent = res.b12.mensaje;
    if (res.b12.activa) {
      cardB12.style.borderLeftColor = '#ef4444';
      badgeB12.textContent = '⚠️ Alerta';
      badgeB12.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeB12.style.color = '#ef4444';
    } else {
      cardB12.style.borderLeftColor = '#199e70';
      badgeB12.textContent = res.b12.tomadoHoy ? 'Al día ✓' : 'Programado 17:30';
      badgeB12.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeB12.style.color = '#199e70';
    }
  }

  // 2. Vitaminas (20:15 hrs)
  const cardVits = $('cardAlertaVitaminas');
  const txtVits = $('txtAlertaVitaminas');
  const badgeVits = $('badgeAlertaVitaminas');
  if (cardVits && txtVits && badgeVits) {
    txtVits.textContent = res.vitaminas.mensaje;
    if (res.vitaminas.activa) {
      cardVits.style.borderLeftColor = '#ef4444';
      badgeVits.textContent = '⚠️ Alerta';
      badgeVits.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeVits.style.color = '#ef4444';
    } else {
      cardVits.style.borderLeftColor = '#199e70';
      badgeVits.textContent = res.vitaminas.tomadaHoy ? 'Al día ✓' : 'Programado 20:15';
      badgeVits.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeVits.style.color = '#199e70';
    }
  }

  // 3. Fecas
  const cardFecas = $('cardAlertaFecas');
  const txtFecas = $('txtAlertaFecas');
  const badgeFecas = $('badgeAlertaFecas');
  if (cardFecas && txtFecas && badgeFecas) {
    txtFecas.textContent = res.fecas.mensaje;
    if (res.fecas.activa) {
      cardFecas.style.borderLeftColor = '#ef4444';
      badgeFecas.textContent = '🚨 Alerta';
      badgeFecas.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeFecas.style.color = '#ef4444';
    } else {
      cardFecas.style.borderLeftColor = '#199e70';
      badgeFecas.textContent = 'Normal';
      badgeFecas.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeFecas.style.color = '#199e70';
    }
  }

  // 4. Sueño
  const cardSueno = $('cardAlertaSueno');
  const txtSueno = $('txtAlertaSueno');
  const badgeSueno = $('badgeAlertaSueno');
  if (cardSueno && txtSueno && badgeSueno) {
    txtSueno.textContent = res.sueno.mensaje;
    if (res.sueno.activa) {
      cardSueno.style.borderLeftColor = '#ef4444';
      badgeSueno.textContent = '⚠️ Alerta';
      badgeSueno.style.background = 'rgba(239, 68, 68, 0.2)';
      badgeSueno.style.color = '#ef4444';
    } else {
      cardSueno.style.borderLeftColor = '#199e70';
      badgeSueno.textContent = res.sueno.durmiendo ? 'Durmiendo' : 'Normal';
      badgeSueno.style.background = 'rgba(25, 158, 112, 0.15)';
      badgeSueno.style.color = '#199e70';
    }
  }

  // 5. Pañal
  const cardPanal = $('cardAlertaPanal');
  const txtPanal = $('txtAlertaPanal');
  const badgePanal = $('badgeAlertaPanal');
  if (cardPanal && txtPanal && badgePanal) {
    txtPanal.textContent = res.panal.mensaje;
    if (res.panal.activa) {
      cardPanal.style.borderLeftColor = '#ef4444';
      badgePanal.textContent = '⚠️ Alerta';
      badgePanal.style.background = 'rgba(239, 68, 68, 0.2)';
      badgePanal.style.color = '#ef4444';
    } else {
      cardPanal.style.borderLeftColor = '#199e70';
      badgePanal.textContent = 'Normal';
      badgePanal.style.background = 'rgba(25, 158, 112, 0.15)';
      badgePanal.style.color = '#199e70';
    }
  }

  // 6. Card del Informe Diario (23:00 hrs)
  const cardInforme = $('cardInformeDiario');
  const txtInforme = $('txtInformeDiarioResumen');
  const badgeInforme = $('badgeInformeDiario');
  const compTexto = $('compInformeDiarioTexto');

  if (cardInforme && txtInforme && badgeInforme && typeof generarDatosInformeDiario === 'function') {
    const info = generarDatosInformeDiario(cache, new Date());
    const desgloseP = info.panalesHoy > 0
      ? ` (${info.orinaHoy > 0 ? `${info.orinaHoy} pipí` : ''}${info.orinaHoy > 0 && info.hecesHoy > 0 ? ', ' : ''}${info.hecesHoy > 0 ? `${info.hecesHoy} caca` : ''})`
      : '';
    const palV = info.panalesHoy === 1 ? 'vez' : 'veces';

    txtInforme.textContent = `🍼 ${info.lecheHoy} ml · 🧷 ${info.panalesHoy} ${palV}${desgloseP} · 😴 ${fmtDur(info.minsSuenoHoy)} · 💊 ${info.vitaminasTomadas ? 'Vitaminas ✓' : 'Vitaminas pendientes'}`;

    if (compTexto) {
      compTexto.innerHTML = `<div>${info.compLeche}</div><div style="margin-top:2px;">${info.compSueno}</div><div style="margin-top:2px;">${info.compPanales}</div>`;
    }

    // Comprobar si ya fue enviado hoy
    const nowD = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const hoyK = `${nowD.getFullYear()}-${pad(nowD.getMonth() + 1)}-${pad(nowD.getDate())}`;
    let rawTs = {};
    try { rawTs = JSON.parse(localStorage.getItem('nebu_alert_timestamps') || '{}'); } catch {}
    const wspCfg = typeof getWhatsAppConfig === 'function' ? getWhatsAppConfig(bebe) : {};
    const enviado = rawTs.informe_diario === hoyK || wspCfg.ultimoInformeFecha === hoyK;

    if (enviado) {
      badgeInforme.textContent = 'Enviado hoy ✓';
      badgeInforme.style.background = 'rgba(25, 158, 112, 0.2)';
      badgeInforme.style.color = '#199e70';
      cardInforme.style.borderLeftColor = '#199e70';
    } else {
      badgeInforme.textContent = 'Programado 23:00';
      badgeInforme.style.background = 'rgba(57, 135, 229, 0.2)';
      badgeInforme.style.color = '#3987e5';
      cardInforme.style.borderLeftColor = '#3987e5';
    }
  }
}

async function actualizarAlertasYBadge() {
  if (typeof evaluarAlertasRutina === 'function' && tieneWspYAlertasDesbloqueado()) {
    const res = evaluarAlertasRutina(cache);
    window.conteoAlertasActivas = res.conteoActivas;
  } else {
    window.conteoAlertasActivas = 0;
  }
  renderTabbar();
  if (currentTab === 'alertas') {
    renderAlertas();
  }
  if (typeof verificarYDespacharAlertasWhatsApp === 'function' && bebe && tieneWspYAlertasDesbloqueado()) {
    await verificarYDespacharAlertasWhatsApp(cache, { bebe, miRol, dbClient: db });
  }
}

function renderTab(tab) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  const el = $('tab-' + tab);
  if (el) el.classList.add('active');

  // Metatítulo dinámico y semántico para SEO/PWA
  const tabName = TABS[tab]?.label || 'Rutinas';
  document.title = `${tabName} | Rutinas del Bebé`;

  if (tab === 'stats') {
    $('statsTabRutinaBtn')?.classList.toggle('active', statsSubTab === 'rutina');
    $('statsTabCrecimientoBtn')?.classList.toggle('active', statsSubTab === 'crecimiento');
    $('statsPanelRutina')?.classList.toggle('hidden', statsSubTab !== 'rutina');
    $('statsPanelCrecimiento')?.classList.toggle('hidden', statsSubTab !== 'crecimiento');
    if (statsSubTab === 'crecimiento') renderChartsCrecimiento();
    else if (statsDirty) renderCharts();
  }
  else if (tab === 'alertas') renderAlertas();
  else if (tab === 'leche') renderLeche();
  else if (tab === 'comidas') renderComidas();
  else if (tab === 'vitaminas') renderVitaminas();
  else if (tab === 'panales') renderPanales();
  else if (tab === 'sueno') renderSueno();
  else if (tab === 'info') renderInfoBebe();
  else if (tab === 'bitacora') renderBitacora();
  else if (tab === 'juegos') renderJuegos();
}

function activarTab(tab) {
  const desbloqueados = obtenerModulosDesbloqueados();
  if (!desbloqueados.includes(tab)) {
    toast('🔒 Este módulo está bloqueado. Solicita acceso al administrador.', true);
    tab = desbloqueados[0] || 'stats';
  }
  currentTab = tab;
  localStorage.setItem('tab', tab);
  sincronizarHorasActuales();
  renderTabbar();
  renderTab(tab);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('.tab-btn:not(#tabMasBtn)');
  if (b?.dataset?.tab) {
    activarTab(b.dataset.tab);
    $('tabMenu')?.classList.add('hidden');
    return;
  }
  const masBtn = e.target.closest('#tabMasBtn');
  if (masBtn) {
    $('tabMenu')?.classList.toggle('hidden');
    return;
  }
  if (!e.target.closest('#tabMenu')) $('tabMenu')?.classList.add('hidden');
});

// ---------- Formularios Principales con bloqueo de botones ----------
$('formLeche').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = Number($('lecheCantidad').value);
  if (!v || v <= 0) { toast('Ingresa una cantidad válida', true); return; }
  const submitBtn = e.target.querySelector('button[type="submit"]') || e.submitter;
  if (submitBtn) submitBtn.disabled = true;
  try {
    const fh = obtenerFechaHoraRegistro('lecheFechaHora');
    const ok = await insertar('tomas', { cantidad_ml: v, fecha_hora: fh });
    if (ok) { $('lecheCantidad').value = ''; setNowDefaults(true); renderLeche(); }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

$('lecheAhora').addEventListener('click', () => {
  $('lecheFechaHora').value = dtLocal(new Date());
  $('lecheFechaHora').dataset.manual = '';
});

$('formVitaminaTipo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nombre = $('vitTipoNombre').value.trim();
  if (!nombre) return;
  const gotas = parseDecimalComa($('vitTipoGotas').value) || 5;
  const unidad = $('vitTipoUnidad')?.value || 'gotas';
  const horaSug = ($('vitTipoHoraSugerida')?.value || '').trim();
  const recurrente = Boolean($('vitTipoRecurrente')?.checked);
  const cadaHoras = Math.max(1, Math.min(72, Math.round(Number($('vitTipoCadaHoras')?.value) || 8)));
  const dias = Math.max(1, Math.min(90, Math.round(Number($('vitTipoDias')?.value) || 5)));
  const inicioIso = recurrente ? obtenerFechaHoraRegistro('vitTipoRecInicio') : '';
  const submitBtn = e.target.querySelector('button[type="submit"]') || e.submitter;
  if (submitBtn) submitBtn.disabled = true;
  try {
    const ok = await insertarVitaminaTipoSeguro(nombre, gotas);
    if (ok) {
      const recCreado = (cache.vitaminas_tipos || []).find(
        (v) => (v.nombre || '').trim().toLowerCase() === nombre.toLowerCase()
      );
      await guardarVitaminaMetaItem(recCreado?.id, nombre, {
        unidad,
        dosis_default: gotas,
        hora_sugerida: horaSug,
        recurrente,
        cada_horas: cadaHoras,
        dias,
        inicio_iso: inicioIso,
        tomas_rec: [],
      });
      $('vitTipoNombre').value = '';
      $('vitTipoGotas').value = '5';
      if ($('vitTipoUnidad')) $('vitTipoUnidad').value = 'gotas';
      if ($('vitTipoHoraSugerida')) $('vitTipoHoraSugerida').value = '';
      if ($('vitTipoRecurrente')) $('vitTipoRecurrente').checked = false;
      if ($('vitTipoCadaHoras')) $('vitTipoCadaHoras').value = '8';
      if ($('vitTipoDias')) $('vitTipoDias').value = '5';
      setNowDefaults(true);
      actualizarResumenRecurrenteForm();
      renderVitaminaTipos();
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

$('panHeces').addEventListener('change', actualizarVisibilidadBristolForm);
$('panFechaHora').addEventListener('change', actualizarVisibilidadBristolForm);

$('formPanales').addEventListener('submit', async (e) => {
  e.preventDefault();
  const h = $('panHeces').checked, o = $('panOrina').checked;
  if (!h && !o) { toast('Marca al menos heces u orina', true); return; }
  const fh = obtenerFechaHoraRegistro('panFechaHora');
  const requiereBristol = h && aplicaBristol(fh);
  if (requiereBristol && !selectedBristol) {
    toast('Selecciona el tipo en la Escala de Bristol (1 al 7)', true);
    return;
  }

  const submitBtn = e.target.querySelector('button[type="submit"]') || e.submitter;
  if (submitBtn) submitBtn.disabled = true;
  try {
    const bristolElegido = requiereBristol ? selectedBristol : null;
    const ok = await insertar('panales', { heces: h, orina: o, fecha_hora: fh });
    if (ok) {
      if (bristolElegido) {
        const targetMs = new Date(fh).getTime();
        const nuevoReg = (cache.panales || []).find((r) => Math.abs(new Date(r.fecha_hora).getTime() - targetMs) < 3000 && r.heces);
        if (nuevoReg?.id) {
          await guardarBristolEnMapa(nuevoReg.id, bristolElegido);
        }
      }
      $('panHeces').checked = false;
      $('panOrina').checked = false;
      selectedBristol = null;
      setNowDefaults(true);
      renderPanales();
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

$('panAhora').addEventListener('click', () => {
  $('panFechaHora').value = dtLocal(new Date());
  $('panFechaHora').dataset.manual = '';
  actualizarVisibilidadBristolForm();
});

$('formSueno').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = $('suenoFecha').value, ini = $('suenoInicio').value, fin = $('suenoFin').value;
  const submitBtn = e.target.querySelector('button[type="submit"]') || e.submitter;
  if (submitBtn) submitBtn.disabled = true;
  try {
    const dtIni = new Date(`${f}T${ini}`);
    let dtFin = new Date(`${f}T${fin}`);
    if (dtFin <= dtIni) dtFin = new Date(dtFin.getTime() + 86400000);
    const ok = await insertar('sueno', { inicio: dtIni.toISOString(), fin: dtFin.toISOString() });
    if (ok) { setNowDefaults(); renderSueno(); }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

$('objetivoInput').addEventListener('change', () => {
  const v = Number($('objetivoInput').value);
  if (v > 0) { localStorage.setItem('objetivo_leche', v); renderLecheResumen(); }
});

// ---------- Bitácora ----------
function renderBitacora() {
  if (!$('bitFecha').value) $('bitFecha').value = dayKey(new Date());
  const rowsVisibles = (cache.bitacora || []).filter((r) => !r.titulo?.startsWith('__'));
  $('bitLista').innerHTML = historialColapsable(rowsVisibles, (r) => r.fecha, (r) => `
      <div class="bit-item">
        <div class="bit-head"><strong>${escapeHtml(r.titulo)}</strong></div>
        ${r.notas ? `<p>${escapeHtml(r.notas)}</p>` : ''}
        <div class="bit-acciones">${botonesEdit('bitacora', r.id)}</div>
      </div>`);
}

$('formBitacora').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titulo = $('bitTitulo').value.trim();
  if (!titulo) { toast('Escribe un título', true); return; }
  const submitBtn = e.target.querySelector('button[type="submit"]') || e.submitter;
  if (submitBtn) submitBtn.disabled = true;
  try {
    const ok = await insertar('bitacora', {
      titulo,
      fecha: $('bitFecha').value || dayKey(new Date()),
      notas: $('bitNotas').value.trim() || null,
    });
    if (ok) { $('bitTitulo').value = ''; $('bitNotas').value = ''; $('bitFecha').value = dayKey(new Date()); renderBitacora(); }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// ---------- Juegos y Estimulación ----------
let juegoEditId = null;
let juegoFotos = [];
let juegoRAF = null, juegoT0 = 0, juegoSeg = 0;

const fmtCrono = (seg) => `${pad2(Math.floor(seg / 60))}:${pad2(seg % 60)}`;

function redimensionarFoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const escala = Math.min(1, 256 / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * escala);
        c.height = Math.round(im.height * escala);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      im.onerror = reject;
      im.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const pintarCrono = () => { $('juegoCrono').textContent = fmtCrono(juegoSeg); };
function detenerCrono() { clearInterval(juegoRAF); juegoRAF = null; $('juegoStart').textContent = '▶️ Iniciar'; }

function guardarCronoLS() {
  if (juegoRAF) localStorage.setItem('juego_crono', JSON.stringify({ running: true, t0: juegoT0 }));
  else if (juegoSeg > 0) localStorage.setItem('juego_crono', JSON.stringify({ running: false, seg: juegoSeg }));
  else localStorage.removeItem('juego_crono');
}

function restaurarCrono() {
  let s; try { s = JSON.parse(localStorage.getItem('juego_crono') || 'null'); } catch { s = null; }
  if (!s) return;
  if (s.running) {
    juegoT0 = s.t0;
    juegoRAF = setInterval(() => { juegoSeg = Math.floor((Date.now() - juegoT0) / 1000); pintarCrono(); }, 1000);
    $('juegoStart').textContent = '⏸️ Pausar';
  } else {
    juegoSeg = s.seg || 0;
  }
  pintarCrono();
}

$('juegoStart').addEventListener('click', () => {
  if (juegoRAF) { detenerCrono(); guardarCronoLS(); return; }
  juegoT0 = Date.now() - juegoSeg * 1000;
  juegoRAF = setInterval(() => { juegoSeg = Math.floor((Date.now() - juegoT0) / 1000); pintarCrono(); }, 1000);
  $('juegoStart').textContent = '⏸️ Pausar';
  guardarCronoLS();
});

$('juegoReset').addEventListener('click', () => { detenerCrono(); juegoSeg = 0; pintarCrono(); guardarCronoLS(); });

function pintarFotosPrev() {
  $('juegoFotosPrev').innerHTML = juegoFotos.map((f, i) =>
    `<div class="album-item"><img src="${f}" alt="Foto de sesión de juego"><button type="button" class="album-del" data-i="${i}">✕</button></div>`
  ).join('');
}
$('juegoFotoBtn').addEventListener('click', () => $('juegoFoto').click());
$('juegoFoto').addEventListener('change', async () => {
  for (const file of $('juegoFoto').files) {
    try { juegoFotos.push(await redimensionarFoto(file)); } catch { toast('No se pudo procesar una foto', true); }
  }
  $('juegoFoto').value = '';
  pintarFotosPrev();
});
$('juegoFotosPrev').addEventListener('click', (e) => {
  const b = e.target.closest('.album-del');
  if (!b) return;
  juegoFotos.splice(Number(b.dataset.i), 1);
  pintarFotosPrev();
});

function limpiarJuegoForm() {
  juegoEditId = null;
  $('juegoSubmit').textContent = 'Guardar juego';
  $('juegoNombre').value = '';
  $('juegoObs').value = '';
  juegoFotos = [];
  pintarFotosPrev();
  detenerCrono();
  juegoSeg = 0; pintarCrono();
  guardarCronoLS();
}

function renderJuegos() {
  $('juegoLista').innerHTML = historialColapsable(cache.juegos || [], (r) => dayKey(new Date(r.fecha)), (r) => `
      <div class="bit-item">
        <div class="bit-head"><strong>${escapeHtml(r.nombre || 'Juego')}</strong><span>${new Date(r.fecha).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false })}</span></div>
        ${r.duracion_seg ? `<p class="ctrl-detalle">⏱️ ${fmtCrono(r.duracion_seg)}</p>` : ''}
        ${r.observaciones ? `<p>${escapeHtml(r.observaciones)}</p>` : ''}
        ${(Array.isArray(r.fotos) && r.fotos.length) ? `<div class="album">${r.fotos.map((f) => `<div class="album-item"><img src="${f}" alt="Foto adjunta de juego"></div>`).join('')}</div>` : ''}
        <div class="bit-acciones">${botonesEdit('juegos', r.id)}</div>
      </div>`);
}

function cargarJuego(id) {
  const r = (cache.juegos || []).find((x) => String(x.id) === String(id));
  if (!r) return;
  juegoEditId = r.id;
  $('juegoSubmit').textContent = 'Actualizar juego';
  $('juegoNombre').value = r.nombre || '';
  $('juegoObs').value = r.observaciones || '';
  juegoFotos = Array.isArray(r.fotos) ? r.fotos.slice() : [];
  pintarFotosPrev();
  detenerCrono();
  juegoSeg = r.duracion_seg || 0; pintarCrono();
  guardarCronoLS();
  $('formJuegos').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('formJuegos').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nombre = $('juegoNombre').value.trim();
  if (!nombre) { toast('Escribe el nombre del juego', true); return; }
  const submitBtn = $('juegoSubmit') || e.target.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  try {
    detenerCrono();
    const valores = {
      nombre,
      duracion_seg: juegoSeg || null,
      observaciones: $('juegoObs').value.trim() || null,
      fotos: juegoFotos,
    };
    if (juegoEditId) {
      const { error } = await db.from('juegos').update(valores).eq('id', juegoEditId);
      if (error) { toast(`Error: ${error.message}`, true); return; }
      await loadData('juegos');
      toast('Juego actualizado ✓');
    } else {
      valores.fecha = new Date().toISOString();
      const ok = await insertar('juegos', valores);
      if (!ok) return;
    }
    limpiarJuegoForm();
    renderJuegos();
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

let editBristolVal = null;

function refrescarBristolModalEdicion() {
  const wrap = $('edBristolWrap');
  if (!wrap) return;
  const f = $('edPanFecha')?.value || '';
  const h = $('edPanHeces')?.checked;
  const mostrar = Boolean(h && f >= FECHA_MIN_BRISTOL);
  wrap.classList.toggle('hidden', !mostrar);
  if (mostrar) {
    renderBristolSelector($('edBristolGrid'), $('edBristolLeyenda'), editBristolVal, (v) => {
      editBristolVal = v;
    });
  } else {
    editBristolVal = null;
  }
}
let editTabla = null;
let editId = null;
let editModalScrollY = 0;

function abrirEditModalSinMover() {
  editModalScrollY = window.scrollY || window.pageYOffset || 0;
  document.body.classList.add('modal-open');
  $('editModal').classList.remove('hidden');
}

function cerrarEditModalSinMover() {
  $('editModal').classList.add('hidden');
  if (!document.querySelector('.modal:not(.hidden)')) {
    document.body.classList.remove('modal-open');
    try {
      window.scrollTo({ top: editModalScrollY, behavior: 'instant' });
    } catch {
      window.scrollTo(0, editModalScrollY);
    }
    programarReajusteTabbar();
  }
}

const EDIT_TITULOS = {
  tomas: 'Editar toma',
  vitaminas: 'Editar vitaminas',
  vitaminas_tipos: 'Editar vitamina o medicamento',
  vitaminas_tipos_log: 'Editar dosis de vitamina',
  vitamina_rec_log: 'Editar toma recurrente',
  panales: 'Editar cambio de pañal',
  sueno: 'Editar sueño',
  bitacora: 'Editar anotación',
};

function abrirEdicion(tabla, id) {
  editTabla = tabla;
  editId = id;
  let reg = null;
  if (tabla === 'vitamina_rec_log') {
    const [vitIdStr, recId] = String(id).split('::');
    const v = (cache.vitaminas_tipos || []).find((x) => String(x.id) === vitIdStr);
    if (!v) return;
    const meta = obtenerMetaVitamina(v);
    const toma = (meta.tomas_rec || []).find((t) => String(t.id) === String(recId));
    if (!toma) return;
    reg = { ...toma, vit: v, meta };
  } else {
    reg = (cache[tabla] || []).find((r) => String(r.id) === String(id));
  }
  if (!reg) return;

  $('editTitulo').textContent = EDIT_TITULOS[tabla] || 'Editar registro';
  const c = $('editCampos');
  c.innerHTML = '';

  if (tabla === 'tomas') {
    const d = new Date(reg.fecha_hora);
    c.innerHTML = `
      <label>Cantidad (ml)<input type="number" id="edLecheCant" step="any" inputmode="decimal" value="${reg.cantidad_ml}" required></label>
      <div class="fila-2"><label>Fecha<input type="date" id="edLecheFecha" value="${dayKey(d)}"></label><label>Hora<input type="time" id="edLecheHora" value="${fmtTime(d)}"></label></div>`;
  } else if (tabla === 'vitaminas') {
    const d = new Date(reg.fecha_hora);
    c.innerHTML = `
      <label>Gotas<input type="number" id="edVitGotas" step="any" inputmode="decimal" value="${reg.gotas}" required></label>
      <div class="fila-2"><label>Fecha<input type="date" id="edVitFecha" value="${dayKey(d)}"></label><label>Hora<input type="time" id="edVitHora" value="${fmtTime(d)}"></label></div>`;
  } else if (tabla === 'vitaminas_tipos') {
    const meta = obtenerMetaVitamina(reg);
    const dosisDefVal = obtenerDosisVitaminaDefault(reg, meta);
    const optsUnidades = UNIDADES_VITAMINA.map(
      (u) => `<option value="${u.key}"${u.key === meta.unidad ? ' selected' : ''}>${u.label}</option>`
    ).join('');
    const inicioVal = meta.inicio_iso ? dtLocal(new Date(meta.inicio_iso)) : dtLocal(new Date());
    const cantTomasAct = (meta.tomas_rec || []).length;
    c.innerHTML = `
      <label>Nombre<input type="text" id="edVitNombre" maxlength="60" value="${escapeHtml(reg.nombre)}" required></label>
      <div class="fila-2">
        <label>Cantidad por defecto<input type="text" id="edVitGotasDef" inputmode="decimal" value="${fmtDecimalComa(dosisDefVal) || '5'}" placeholder="Ej: 2,5 o 5 (usa coma)"></label>
        <label>Unidad de medida<select id="edVitUnidad">${optsUnidades}</select></label>
      </div>
      <label>Hora sugerida (opcional)<input type="time" id="edVitHoraSug" value="${escapeHtml(meta.hora_sugerida || '')}"></label>
      <div class="vit-rec-box">
        <label class="check-pill vit-rec-toggle">
          <input type="checkbox" id="edVitRecurrente" ${meta.recurrente ? 'checked' : ''}>
          <span>🔁 Recurrente <small>(cada X horas por X días)</small></span>
        </label>
        <div id="edVitRecPanel" class="vit-rec-panel${meta.recurrente ? '' : ' hidden'}">
          <div class="fila-2">
            <label>Cada cuántas horas<input type="number" id="edVitCadaHoras" min="1" max="72" step="1" inputmode="numeric" value="${meta.cada_horas || 8}"></label>
            <label>Por cuántos días<input type="number" id="edVitDias" min="1" max="90" step="1" inputmode="numeric" value="${meta.dias || 5}"></label>
          </div>
          <label>Inicio de la 1.ª toma<input type="datetime-local" id="edVitRecInicio" value="${inicioVal}"></label>
          ${cantTomasAct > 0 ? `<label class="check-pill" style="padding:8px 12px; font-size:0.8rem;"><input type="checkbox" id="edVitResetCiclo"> 🔄 Reiniciar tomas registradas (${cantTomasAct} acumuladas)</label>` : ''}
        </div>
      </div>`;
    vincularInputDecimalComa($('edVitGotasDef'));
    $('edVitRecurrente')?.addEventListener('change', () => {
      $('edVitRecPanel')?.classList.toggle('hidden', !$('edVitRecurrente').checked);
    });
  } else if (tabla === 'vitamina_rec_log') {
    const uObj = UNIDADES_VITAMINA.find((u) => u.key === reg.meta.unidad) || UNIDADES_VITAMINA[0];
    const dosisRecVal = parseDecimalComa(reg.gotas) || obtenerDosisVitaminaDefault(reg.vit, reg.meta);
    c.innerHTML = `
      <p class="form-hint" style="margin:0;">Editando toma de <strong>${escapeHtml(reg.vit.nombre)}</strong></p>
      <div class="fila-2"><label>Fecha<input type="date" id="edVitRecLogFecha" value="${reg.fecha}" required></label><label>Hora<input type="time" id="edVitRecLogHora" value="${(reg.hora || '').slice(0, 5)}" required></label></div>
      <label>Cantidad (${escapeHtml(uObj.plur)})<input type="text" id="edVitRecLogGotas" inputmode="decimal" value="${fmtDecimalComa(dosisRecVal) || '1'}" placeholder="Ej: 2,5 (usa coma)"></label>`;
    vincularInputDecimalComa($('edVitRecLogGotas'));
  } else if (tabla === 'vitaminas_tipos_log') {
    const vitPadre = (cache.vitaminas_tipos || []).find((v) => String(v.id) === String(reg.vitamina_id));
    const metaPadre = obtenerMetaVitamina(vitPadre);
    const uObj = UNIDADES_VITAMINA.find((u) => u.key === metaPadre.unidad) || UNIDADES_VITAMINA[0];
    const dosisLogVal = obtenerDosisVitaminaLog(reg, vitPadre, metaPadre);
    c.innerHTML = `
      <div class="fila-2"><label>Fecha<input type="date" id="edVitLogFecha" value="${reg.fecha}" required></label><label>Hora<input type="time" id="edVitLogHora" value="${reg.hora ? reg.hora.slice(0, 5) : ''}"></label></div>
      <label>Cantidad (${escapeHtml(uObj.plur)})<input type="text" id="edVitLogGotas" inputmode="decimal" value="${fmtDecimalComa(dosisLogVal) || '5'}" placeholder="Ej: 2,5 (usa coma)"></label>`;
    vincularInputDecimalComa($('edVitLogGotas'));
  } else if (tabla === 'panales') {
    const d = new Date(reg.fecha_hora);
    const fechaStr = dayKey(d);
    const mapB = leerBristolMap();
    editBristolVal = (reg.heces && fechaStr >= FECHA_MIN_BRISTOL) ? (reg.bristol || mapB[String(reg.id)] || null) : null;
    c.innerHTML = `
      <div class="check-row"><label class="check-pill"><input type="checkbox" id="edPanHeces" ${reg.heces ? 'checked' : ''}> 💩 Heces</label><label class="check-pill"><input type="checkbox" id="edPanOrina" ${reg.orina ? 'checked' : ''}> 💧 Orina</label></div>
      <div class="fila-2"><label>Fecha<input type="date" id="edPanFecha" value="${fechaStr}"></label><label>Hora<input type="time" id="edPanHora" value="${fmtTime(d)}"></label></div>
      <div id="edBristolWrap" class="bristol-wrap hidden">
        <div class="bristol-title"><span>💩 Escala de Bristol Pediátrica</span><small>Tipo (1 al 7)</small></div>
        <div id="edBristolGrid" class="bristol-grid"></div>
        <div id="edBristolLeyenda" class="bristol-leyenda hidden"></div>
      </div>`;
    $('edPanHeces').addEventListener('change', refrescarBristolModalEdicion);
    $('edPanFecha').addEventListener('change', refrescarBristolModalEdicion);
    refrescarBristolModalEdicion();
  } else if (tabla === 'sueno') {
    const dIni = new Date(reg.inicio);
    const dFin = reg.fin ? new Date(reg.fin) : null;
    c.innerHTML = `
      <label>Fecha de inicio<input type="date" id="edSuenoFecha" value="${dayKey(dIni)}"></label>
      <div class="fila-2"><label>Se durmió<input type="time" id="edSuenoIni" value="${fmtTime(dIni)}"></label><label>Despertó<input type="time" id="edSuenoFin" value="${dFin ? fmtTime(dFin) : ''}"></label></div>`;
  } else if (tabla === 'bitacora') {
    c.innerHTML = `
      <label>Título<input type="text" id="edBitTitulo" maxlength="80" value="${escapeHtml(reg.titulo)}" required></label>
      <label>Fecha<input type="date" id="edBitFecha" value="${reg.fecha}" required></label>
      <label>Anotaciones<textarea id="edBitNotas" rows="3" maxlength="1000">${escapeHtml(reg.notas || '')}</textarea></label>`;
  }
  abrirEditModalSinMover();
}

$('editClose').addEventListener('click', cerrarEditModalSinMover);
$('editModal').addEventListener('click', (e) => { if (e.target === $('editModal')) cerrarEditModalSinMover(); });

$('editGuardar').addEventListener('click', async () => {
  if ($('editGuardar').disabled) return;
  $('editGuardar').disabled = true;

  try {
    if (editTabla === 'vitamina_rec_log') {
      const [vitIdStr, recId] = String(editId).split('::');
      const v = (cache.vitaminas_tipos || []).find((x) => String(x.id) === vitIdStr);
      if (!v) return;
      const meta = obtenerMetaVitamina(v);
      const fechaEd = $('edVitRecLogFecha')?.value || dayKey(new Date());
      const horaEd = $('edVitRecLogHora')?.value || fmtTime(new Date());
      const gotasEd = parseDecimalComa($('edVitRecLogGotas')?.value) || obtenerDosisVitaminaDefault(v, meta);
      const actualizadas = (meta.tomas_rec || []).map((t) =>
        String(t.id) === String(recId)
          ? { ...t, fecha: fechaEd, hora: horaEd, fecha_hora: toISO(fechaEd, horaEd), gotas: gotasEd }
          : t
      );
      await guardarVitaminaMetaItem(v.id, v.nombre, { ...meta, tomas_rec: actualizadas });
      statsDirty = true;
      cerrarEditModalSinMover();
      toast('Toma recurrente actualizada ✓');
      renderTab(currentTab);
      return;
    }

    let patch = null;
    if (editTabla === 'tomas') {
      patch = { cantidad_ml: Number($('edLecheCant').value), fecha_hora: toISO($('edLecheFecha').value, $('edLecheHora').value) };
    } else if (editTabla === 'vitaminas') {
      patch = { gotas: Number($('edVitGotas').value), fecha_hora: toISO($('edVitFecha').value, $('edVitHora').value) };
    } else if (editTabla === 'vitaminas_tipos') {
      const nomEd = ($('edVitNombre')?.value || '').trim();
      if (!nomEd) { toast('Ingresa el nombre de la vitamina o medicamento', true); return; }
      patch = { nombre: nomEd, gotas_default: parseDecimalComa($('edVitGotasDef').value) || 5 };
    } else if (editTabla === 'vitaminas_tipos_log') {
      patch = { fecha: $('edVitLogFecha').value, hora: $('edVitLogHora').value ? $('edVitLogHora').value + ':00' : null, gotas: parseDecimalComa($('edVitLogGotas').value) || null };
    } else if (editTabla === 'panales') {
      const fPan = $('edPanFecha').value;
      const hPan = $('edPanHeces').checked;
      if (hPan && fPan >= FECHA_MIN_BRISTOL && !editBristolVal) {
        toast('Selecciona el tipo en la Escala de Bristol (1 al 7)', true);
        return;
      }
      patch = { heces: hPan, orina: $('edPanOrina').checked, fecha_hora: toISO(fPan, $('edPanHora').value) };
    } else if (editTabla === 'sueno') {
      const f = $('edSuenoFecha').value, ini = $('edSuenoIni').value, fin = $('edSuenoFin').value;
      const dIni = new Date(`${f}T${ini}`);
      let dFin = fin ? new Date(`${f}T${fin}`) : null;
      if (dFin && dFin <= dIni) dFin = new Date(dFin.getTime() + 86400000);
      patch = { inicio: dIni.toISOString(), fin: dFin ? dFin.toISOString() : null };
    } else if (editTabla === 'bitacora') {
      patch = { titulo: $('edBitTitulo').value.trim(), fecha: $('edBitFecha').value, notas: $('edBitNotas').value.trim() || null };
    }
    if (!patch) return;

    let { error } = await db.from(editTabla).update(patch).eq('id', editId);
    if (esErrorColumnaEntera(error) && (editTabla === 'vitaminas_tipos' || editTabla === 'vitaminas_tipos_log')) {
      const patchEntero = { ...patch };
      if (editTabla === 'vitaminas_tipos' && patchEntero.gotas_default != null) {
        patchEntero.gotas_default = Math.max(1, Math.round(patchEntero.gotas_default));
      }
      if (editTabla === 'vitaminas_tipos_log' && patchEntero.gotas != null) {
        patchEntero.gotas = Math.max(1, Math.round(patchEntero.gotas));
      }
      ({ error } = await db.from(editTabla).update(patchEntero).eq('id', editId));
    }
    if (error) { toast(`Error al actualizar: ${error.message}`, true); return; }
    if (editTabla === 'vitaminas_tipos') {
      const unidadEd = $('edVitUnidad')?.value || 'gotas';
      const horaSugEd = ($('edVitHoraSug')?.value || '').trim();
      const recEd = Boolean($('edVitRecurrente')?.checked);
      const cadaHEd = Math.max(1, Math.min(72, Math.round(Number($('edVitCadaHoras')?.value) || 8)));
      const diasEd = Math.max(1, Math.min(90, Math.round(Number($('edVitDias')?.value) || 5)));
      const iniValEd = $('edVitRecInicio')?.value;
      const iniIsoEd = iniValEd ? new Date(iniValEd).toISOString() : new Date().toISOString();
      const resetCiclo = Boolean($('edVitResetCiclo')?.checked);
      const metaPatch = {
        unidad: unidadEd,
        dosis_default: patch.gotas_default,
        hora_sugerida: horaSugEd,
        recurrente: recEd,
        cada_horas: cadaHEd,
        dias: diasEd,
        inicio_iso: iniIsoEd,
      };
      if (resetCiclo) metaPatch.tomas_rec = [];
      await guardarVitaminaMetaItem(editId, patch.nombre, metaPatch);
    }
    if (editTabla === 'vitaminas_tipos_log') {
      const regAnt = (cache.vitaminas_tipos_log || []).find((r) => String(r.id) === String(editId));
      const vitPadre = (cache.vitaminas_tipos || []).find((v) => String(v.id) === String(regAnt?.vitamina_id));
      if (vitPadre) {
        const metaPadre = obtenerMetaVitamina(vitPadre);
        const nextLogDosis = { ...(metaPadre.log_dosis || {}) };
        if (regAnt?.fecha && regAnt.fecha !== patch.fecha) delete nextLogDosis[regAnt.fecha];
        if (patch.gotas != null) nextLogDosis[patch.fecha] = patch.gotas;
        else delete nextLogDosis[patch.fecha];
        await guardarVitaminaMetaItem(vitPadre.id, vitPadre.nombre, { ...metaPadre, log_dosis: nextLogDosis });
      }
    }
    if (editTabla === 'panales') {
      const fPan = $('edPanFecha').value;
      const bGuardar = (patch.heces && fPan >= FECHA_MIN_BRISTOL) ? editBristolVal : null;
      await guardarBristolEnMapa(editId, bGuardar);
    }
    await loadData(editTabla);
    statsDirty = true;
    cerrarEditModalSinMover();
    toast('Registro actualizado ✓');
    if (typeof actualizarAlertasYBadge === 'function') {
      await actualizarAlertasYBadge();
    }
    renderTab(currentTab);
  } finally {
    $('editGuardar').disabled = false;
  }
});

// ---------- Controles de Niño Sano (MINSAL), Alergias e Información del Bebé ----------
const SYSTEM_CONTROLES_SANO = '__controles_nino_sano__';

const CATALOGO_CONTROLES_NINO_SANO = [
  { key: 'rn', label: 'Recién Nacido (Alta)', corto: 'RN', dias: 0, meses: 0 },
  { key: '10d', label: 'Control 10 días (Diada)', corto: '10 días', dias: 10, meses: 0.33 },
  { key: '15d', label: 'Control 15 días', corto: '15 días', dias: 15, meses: 0.5 },
  { key: '1m', label: 'Control 1 mes', corto: '1 mes', dias: 30, meses: 1 },
  { key: '2m', label: 'Control 2 meses', corto: '2 meses', dias: 60, meses: 2 },
  { key: '3m', label: 'Control 3 meses', corto: '3 meses', dias: 90, meses: 3 },
  { key: '4m', label: 'Control 4 meses', corto: '4 meses', dias: 120, meses: 4 },
  { key: '5m', label: 'Control 5 meses', corto: '5 meses', dias: 150, meses: 5 },
  { key: '6m', label: 'Control 6 meses', corto: '6 meses', dias: 180, meses: 6 },
  { key: '8m', label: 'Control 8 meses', corto: '8 meses', dias: 240, meses: 8 },
  { key: '10m', label: 'Control 10 meses', corto: '10 meses', dias: 300, meses: 10 },
  { key: '12m', label: 'Control 12 meses (1 año)', corto: '12 meses (1 año)', dias: 365, meses: 12 },
  { key: '18m', label: 'Control 18 meses (1a 6m)', corto: '18 meses', dias: 547, meses: 18 },
  { key: '24m', label: 'Control 24 meses (2 años)', corto: '24 meses', dias: 730, meses: 24 },
];

function esControlExtraKey(key) {
  return String(key || '').startsWith('extra_');
}

function calcularDiasYMesesControlExtra(fechaReal, afterKey) {
  const idx = CATALOGO_CONTROLES_NINO_SANO.findIndex((c) => c.key === afterKey);
  const catA = idx >= 0 ? CATALOGO_CONTROLES_NINO_SANO[idx] : CATALOGO_CONTROLES_NINO_SANO[0];
  const catB = idx >= 0 && idx + 1 < CATALOGO_CONTROLES_NINO_SANO.length ? CATALOGO_CONTROLES_NINO_SANO[idx + 1] : null;
  let dias = catB ? Math.round((catA.dias + catB.dias) / 2) : (catA.dias + 30);
  let meses = catB ? Math.round(((catA.meses + catB.meses) / 2) * 100) / 100 : Math.min(24, catA.meses + 1);

  if (bebe?.fecha_nacimiento && fechaReal) {
    const nac = new Date(bebe.fecha_nacimiento + 'T12:00');
    const fCtrl = new Date(fechaReal + 'T12:00');
    if (!isNaN(nac.getTime()) && !isNaN(fCtrl.getTime()) && fCtrl >= nac) {
      const diffDias = Math.max(0, Math.round((fCtrl - nac) / 86400000));
      dias = diffDias;
      meses = Math.min(24, Math.round((diffDias / 30.4375) * 100) / 100);
    }
  }
  return { dias, meses };
}

function obtenerControlesExtraDeMapa(mapa) {
  const res = [];
  for (const [k, reg] of Object.entries(mapa || {})) {
    if (!reg || typeof reg !== 'object') continue;
    if (reg.es_extra || esControlExtraKey(k)) {
      res.push({ ...reg, key: reg.key || k, es_extra: true });
    }
  }
  return res.sort((a, b) => {
    const fA = `${a.fecha_realizada || ''} ${a.hora_realizada || ''}`;
    const fB = `${b.fecha_realizada || ''} ${b.hora_realizada || ''}`;
    if (fA.trim() && fB.trim() && fA !== fB) return fA.localeCompare(fB);
    return (Number(a.dias) || 0) - (Number(b.dias) || 0);
  });
}

function calcularEdad(fNac) {
  if (!fNac) return '';
  const nac = new Date(fNac + 'T12:00'), hoy = new Date();
  let m = (hoy.getFullYear() - nac.getFullYear()) * 12 + (hoy.getMonth() - nac.getMonth());
  if (hoy.getDate() < nac.getDate()) m--;
  if (m < 1) {
    const d = Math.max(0, Math.floor((hoy - nac) / 86400000));
    return `${d} día${d === 1 ? '' : 's'}`;
  }
  const meses = m;
  return `${meses} mes${meses === 1 ? '' : 'es'}`;
}

function calcularDiasEdad(fNac) {
  if (!fNac) return null;
  const nac = new Date(fNac + 'T12:00');
  if (isNaN(nac.getTime())) return null;
  return Math.max(0, Math.floor((Date.now() - nac.getTime()) / 86400000));
}

function fechaEsperadaControl(fNac, diasCtrl) {
  if (!fNac) return null;
  const nac = new Date(fNac + 'T12:00');
  if (isNaN(nac.getTime())) return null;
  return new Date(nac.getTime() + diasCtrl * 86400000);
}

function leerControlesNinoSano() {
  let mapa = {};
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_CONTROLES_SANO);
  if (rec?.notas) {
    try {
      const parsed = JSON.parse(rec.notas);
      if (parsed && typeof parsed === 'object') mapa = parsed;
    } catch {}
  } else {
    try {
      const ls = JSON.parse(localStorage.getItem(`nebu_controles_sano_${bebe?.id || 'default'}`) || 'null');
      if (ls && typeof ls === 'object') mapa = ls;
    } catch {}
  }

  // Si aún no hay controles guardados pero el bebé ya tiene peso o talla (ej. 5D5005), inicializar el control acorde a su edad actual
  if (Object.keys(mapa).length === 0 && bebe && (bebe.peso_kg || bebe.talla_cm)) {
    const diasEdad = calcularDiasEdad(bebe.fecha_nacimiento) ?? 180;
    let ctrlBase = CATALOGO_CONTROLES_NINO_SANO[0];
    for (const c of CATALOGO_CONTROLES_NINO_SANO) {
      if (c.dias <= diasEdad + 12) ctrlBase = c;
    }
    mapa[ctrlBase.key] = {
      key: ctrlBase.key,
      label: ctrlBase.label,
      meses: ctrlBase.meses,
      peso_kg: bebe.peso_kg ? Number(bebe.peso_kg) : null,
      talla_cm: bebe.talla_cm ? Number(bebe.talla_cm) : null,
      perimetro_cefalico_cm: bebe.perimetro_cefalico_cm ? Number(bebe.perimetro_cefalico_cm) : null,
      observaciones: 'Medición base sincronizada del perfil del bebé.',
      completado: true,
      fecha_realizada: dayKey(new Date()),
    };
  }
  return mapa;
}

async function guardarControlesNinoSano(mapa) {
  if (!bebe?.id) return;
  try {
    localStorage.setItem(`nebu_controles_sano_${bebe.id}`, JSON.stringify(mapa));
  } catch {}
  const notasStr = JSON.stringify(mapa);
  const today = dayKey(new Date());
  const rec = (cache.bitacora || []).find((r) => r.titulo === SYSTEM_CONTROLES_SANO);
  if (rec?.id) {
    await db.from('bitacora').update({ notas: notasStr, fecha: today }).eq('id', rec.id);
  } else {
    await db.from('bitacora').insert({ bebe_id: bebe.id, titulo: SYSTEM_CONTROLES_SANO, fecha: today, notas: notasStr });
  }
  await loadData('bitacora');
}

function obtenerControlesConMediciones() {
  const mapa = leerControlesNinoSano();
  const lista = [];
  for (const cat of CATALOGO_CONTROLES_NINO_SANO) {
    const reg = mapa[cat.key];
    if (reg && (reg.peso_kg > 0 || reg.talla_cm > 0 || reg.perimetro_cefalico_cm > 0)) {
      lista.push({
        ...cat,
        ...reg,
        meses: cat.meses,
        label: cat.label,
      });
    }
  }
  for (const ext of obtenerControlesExtraDeMapa(mapa)) {
    if (ext.peso_kg > 0 || ext.talla_cm > 0 || ext.perimetro_cefalico_cm > 0) {
      const calc = calcularDiasYMesesControlExtra(ext.fecha_realizada, ext.despues_de);
      lista.push({
        ...ext,
        dias: ext.dias ?? calc.dias,
        meses: ext.meses ?? calc.meses,
        label: ext.label || 'Control médico adicional',
      });
    }
  }
  return lista.sort((a, b) => {
    const diffD = (Number(a.dias) || 0) - (Number(b.dias) || 0);
    if (diffD !== 0) return diffD;
    return String(a.fecha_realizada || '').localeCompare(String(b.fecha_realizada || ''));
  });
}

function obtenerUltimoControlConDatos() {
  const med = obtenerControlesConMediciones();
  return med.length ? med[med.length - 1] : null;
}

function obtenerProximoControlPendiente() {
  if (!bebe?.fecha_nacimiento) return CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === '10d') || CATALOGO_CONTROLES_NINO_SANO[0];
  const mapa = leerControlesNinoSano();
  const diasEdad = calcularDiasEdad(bebe.fecha_nacimiento) ?? 0;

  // Primero buscar el primer control cuya fecha sea futura o reciente y no esté completado
  for (const cat of CATALOGO_CONTROLES_NINO_SANO) {
    const reg = mapa[cat.key];
    if (reg?.completado) continue;
    if (cat.dias >= diasEdad - 15) return cat;
  }
  // Si todos los anteriores no están marcados, devolver el siguiente después de la edad actual
  for (const cat of CATALOGO_CONTROLES_NINO_SANO) {
    if (!mapa[cat.key]?.completado && cat.dias >= diasEdad) return cat;
  }
  return CATALOGO_CONTROLES_NINO_SANO[CATALOGO_CONTROLES_NINO_SANO.length - 1];
}

function renderControlesNinoSanoInfo() {
  const listaEl = $('infoControlesLista');
  const bannerEl = $('infoProximoControlBanner');
  if (!listaEl) return;

  const mapa = leerControlesNinoSano();
  const sexo = obtenerSexoBebe();
  const prox = obtenerProximoControlPendiente();

  if (bannerEl && prox) {
    const regProx = mapa[prox.key] || {};
    const fEsp = fechaEsperadaControl(bebe?.fecha_nacimiento, prox.dias);
    const fEspTxt = fEsp ? fEsp.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Según fecha de nacimiento';
    const tieneCita = Boolean(regProx.fecha_programada);
    const citaDate = tieneCita ? new Date(regProx.fecha_programada) : null;
    const citaTxt = (citaDate && !isNaN(citaDate.getTime()))
      ? `${citaDate.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })} a las ${fmtTime(citaDate)} hrs`
      : null;

    bannerEl.classList.remove('hidden');
    bannerEl.innerHTML = `
      <div>
        <strong>🗓️ Próximo control: ${escapeHtml(prox.label)}</strong>
        <small>${citaTxt ? `Cita agendada para el <b>${escapeHtml(citaTxt)}</b>` : `Fecha estimada por edad: <b>${escapeHtml(fEspTxt)}</b> (aviso automático 5 días antes)`}</small>
      </div>
      <div class="info-proximo-actions">
        <button type="button" class="btn-secondary" data-agendar-ctrl="${prox.key}" style="padding:6px 10px; font-size:0.76rem;">📅 ${tieneCita ? 'Cambiar fecha/hora' : 'Agendar fecha/hora'}</button>
        <button type="button" class="btn-primary" data-registrar-ctrl="${prox.key}" style="padding:6px 12px; font-size:0.76rem; width:auto;">📝 Registrar datos</button>
      </div>
    `;
  }

  const extrasTodos = obtenerControlesExtraDeMapa(mapa);
  const clavesCatalogo = new Set(CATALOGO_CONTROLES_NINO_SANO.map((c) => c.key));

  const renderTarjetaExtra = (ext, catAfter, catBefore) => {
    const tieneMedidas = Boolean(ext.peso_kg > 0 || ext.talla_cm > 0 || ext.perimetro_cefalico_cm > 0);
    const fechaHoraRealTxt = ext.fecha_realizada
      ? `${ext.fecha_realizada}${ext.hora_realizada ? ` ${String(ext.hora_realizada).slice(0, 5)}` : ''}`
      : '';
    const calc = calcularDiasYMesesControlExtra(ext.fecha_realizada, ext.despues_de);
    const mesesEval = ext.meses ?? calc.meses;
    const diag = tieneMedidas
      ? evaluarEstadoNutricionalMinsal(mesesEval, ext.peso_kg, ext.talla_cm, ext.perimetro_cefalico_cm, sexo)
      : null;
    const ubicacionTxt = catBefore
      ? `Entre ${catAfter.corto || catAfter.label} y ${catBefore.corto || catBefore.label}`
      : `Después de ${catAfter.corto || catAfter.label}`;

    return `
      <div class="ctrl-sano-card completado extra">
        <div class="ctrl-sano-head">
          <div>
            <div class="ctrl-sano-title">🏥 ${escapeHtml(ext.label || 'Control médico adicional')}</div>
            <small style="color:var(--muted); font-size:0.72rem;">Consulta adicional · ${escapeHtml(ubicacionTxt)}</small>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="ctrl-sano-badge extra">🏥 Extra${fechaHoraRealTxt ? ` · ${escapeHtml(fechaHoraRealTxt)}` : ''}</span>
            <button type="button" class="btn-secondary" data-edit-extra-ctrl="${escapeHtml(ext.key)}" style="padding:4px 9px; font-size:0.72rem;">✏️ Editar</button>
          </div>
        </div>
        ${tieneMedidas ? `
          <div class="ctrl-sano-metrics" data-edit-extra-ctrl="${escapeHtml(ext.key)}" title="Toca para editar este control adicional">
            <div class="ctrl-sano-metric"><span>Peso</span><strong>${ext.peso_kg ? `${fmtDecimalComa(ext.peso_kg)} kg` : '—'}</strong></div>
            <div class="ctrl-sano-metric"><span>Talla</span><strong>${ext.talla_cm ? `${fmtDecimalComa(ext.talla_cm)} cm` : '—'}</strong></div>
            <div class="ctrl-sano-metric"><span>P. Encefálico</span><strong>${ext.perimetro_cefalico_cm ? `${fmtDecimalComa(ext.perimetro_cefalico_cm)} cm` : '—'}</strong></div>
          </div>
          ${diag ? `<div style="display:flex; flex-wrap:wrap; gap:6px; font-size:0.73rem;">
            ${ext.peso_kg ? `<span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.nutricional.color}; font-weight:700;">Nutricional: ${escapeHtml(diag.nutricional.texto)}</span>` : ''}
            ${ext.talla_cm ? `<span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.estatural.color}; font-weight:700;">Talla: ${escapeHtml(diag.estatural.texto)}</span>` : ''}
            ${ext.perimetro_cefalico_cm ? `<span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.cefalico.color}; font-weight:700;">PCe: ${escapeHtml(diag.cefalico.texto)}</span>` : ''}
          </div>` : ''}
        ` : ''}
        ${ext.observaciones ? `<div class="ctrl-sano-obs" data-edit-extra-ctrl="${escapeHtml(ext.key)}" style="cursor:pointer;"><strong>Observaciones:</strong> ${escapeHtml(ext.observaciones)}</div>` : ''}
      </div>
    `;
  };

  listaEl.innerHTML = CATALOGO_CONTROLES_NINO_SANO.map((cat, idx) => {
    const reg = mapa[cat.key];
    const completado = Boolean(reg && (reg.completado || reg.peso_kg || reg.talla_cm || reg.perimetro_cefalico_cm));
    const programado = Boolean(!completado && reg?.fecha_programada);
    const fEsp = fechaEsperadaControl(bebe?.fecha_nacimiento, cat.dias);
    const fEspStr = fEsp ? fEsp.toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' }) : '';

    let badgeHtml = `<span class="ctrl-sano-badge pendiente">⏳ Pendiente${fEspStr ? ` · ${fEspStr}` : ''}</span>`;
    if (completado) {
      const fechaHoraRealTxt = reg.fecha_realizada
        ? `${reg.fecha_realizada}${reg.hora_realizada ? ` ${String(reg.hora_realizada).slice(0, 5)}` : ''}`
        : '';
      badgeHtml = `<span class="ctrl-sano-badge completado">✅ Realizado${fechaHoraRealTxt ? ` · ${escapeHtml(fechaHoraRealTxt)}` : ''}</span>`;
    } else if (programado) {
      const dCita = new Date(reg.fecha_programada);
      const txtCita = !isNaN(dCita.getTime()) ? `${dCita.toLocaleDateString('es', { day: '2-digit', month: 'short' })} ${fmtTime(dCita)}` : reg.fecha_programada;
      badgeHtml = `<span class="ctrl-sano-badge programado">📅 Cita: ${escapeHtml(txtCita)}</span>`;
    }

    let metricsHtml = '';
    if (completado) {
      const diag = evaluarEstadoNutricionalMinsal(cat.meses, reg.peso_kg, reg.talla_cm, reg.perimetro_cefalico_cm, sexo);
      metricsHtml = `
        <div class="ctrl-sano-metrics" data-registrar-ctrl="${cat.key}" title="Toca para editar este control">
          <div class="ctrl-sano-metric"><span>Peso</span><strong>${reg.peso_kg ? `${fmtDecimalComa(reg.peso_kg)} kg` : '—'}</strong></div>
          <div class="ctrl-sano-metric"><span>Talla</span><strong>${reg.talla_cm ? `${fmtDecimalComa(reg.talla_cm)} cm` : '—'}</strong></div>
          <div class="ctrl-sano-metric"><span>P. Encefálico</span><strong>${reg.perimetro_cefalico_cm ? `${fmtDecimalComa(reg.perimetro_cefalico_cm)} cm` : '—'}</strong></div>
        </div>
        ${diag ? `<div style="display:flex; flex-wrap:wrap; gap:6px; font-size:0.73rem;">
          <span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.nutricional.color}; font-weight:700;">Nutricional: ${escapeHtml(diag.nutricional.texto)}</span>
          <span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.estatural.color}; font-weight:700;">Talla: ${escapeHtml(diag.estatural.texto)}</span>
          ${reg.perimetro_cefalico_cm ? `<span style="padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.06); color:${diag.cefalico.color}; font-weight:700;">PCe: ${escapeHtml(diag.cefalico.texto)}</span>` : ''}
        </div>` : ''}
        ${reg.observaciones ? `<div class="ctrl-sano-obs"><strong>Observaciones:</strong> ${escapeHtml(reg.observaciones)}</div>` : ''}
      `;
    }

    const nextCat = idx + 1 < CATALOGO_CONTROLES_NINO_SANO.length ? CATALOGO_CONTROLES_NINO_SANO[idx + 1] : null;
    const extrasAqui = extrasTodos.filter((ex) => {
      const slot = clavesCatalogo.has(ex.despues_de) ? ex.despues_de : CATALOGO_CONTROLES_NINO_SANO[0].key;
      return slot === cat.key;
    });
    const extrasHtml = extrasAqui.map((ex) => renderTarjetaExtra(ex, cat, nextCat)).join('');
    const dividerHtml = nextCat
      ? `
        <div class="ctrl-extra-divider">
          <button type="button" class="ctrl-extra-add-btn" data-add-extra-after="${cat.key}" title="Agregar visita o control médico adicional entre ${escapeHtml(cat.label)} y ${escapeHtml(nextCat.label)}">
            <span class="ctrl-extra-plus">＋</span>
            <span>Control adicional (${escapeHtml(cat.corto)} – ${escapeHtml(nextCat.corto)})</span>
          </button>
        </div>`
      : `
        <div class="ctrl-extra-divider">
          <button type="button" class="ctrl-extra-add-btn" data-add-extra-after="${cat.key}" title="Agregar visita o control médico adicional posterior a ${escapeHtml(cat.label)}">
            <span class="ctrl-extra-plus">＋</span>
            <span>Control adicional (posterior a ${escapeHtml(cat.corto)})</span>
          </button>
        </div>`;

    return `
      <div class="ctrl-sano-card${completado ? ' completado' : (programado ? ' programado' : '')}">
        <div class="ctrl-sano-head">
          <div>
            <div class="ctrl-sano-title">🩺 ${escapeHtml(cat.label)}</div>
            <small style="color:var(--muted); font-size:0.72rem;">Edad referencia: ${cat.dias === 0 ? 'Nacimiento' : (cat.dias < 30 ? `${cat.dias} días` : `${cat.meses} mes${cat.meses === 1 ? '' : 'es'}`)}</small>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            ${badgeHtml}
            <button type="button" class="btn-secondary" data-agendar-ctrl="${cat.key}" style="padding:4px 8px; font-size:0.72rem;" title="Agendar fecha/hora">📅</button>
            <button type="button" class="btn-secondary" data-registrar-ctrl="${cat.key}" style="padding:4px 9px; font-size:0.72rem;">✏️ ${completado ? 'Editar' : 'Registrar'}</button>
          </div>
        </div>
        ${metricsHtml}
      </div>
      ${extrasHtml}
      ${dividerHtml}
    `;
  }).join('');
}

let ctrlRegModoExtra = false;
let ctrlRegExtraEditKey = null;

function poblarSelectSlotsExtra(selectEl, selectedAfterKey) {
  if (!selectEl) return;
  selectEl.innerHTML = CATALOGO_CONTROLES_NINO_SANO.map((c, idx) => {
    const next = idx + 1 < CATALOGO_CONTROLES_NINO_SANO.length ? CATALOGO_CONTROLES_NINO_SANO[idx + 1] : null;
    const texto = next
      ? `Entre ${c.corto || c.label} y ${next.corto || next.label}`
      : `Después de ${c.corto || c.label}`;
    return `<option value="${c.key}"${c.key === selectedAfterKey ? ' selected' : ''}>${escapeHtml(texto)}</option>`;
  }).join('');
}

function abrirModalControlExtra({ afterKey = 'rn', editKey = null } = {}) {
  ctrlRegModoExtra = true;
  ctrlRegExtraEditKey = editKey || null;
  const mapa = leerControlesNinoSano();
  const reg = editKey ? (mapa[editKey] || {}) : {};
  const slotKey = reg.despues_de || afterKey || CATALOGO_CONTROLES_NINO_SANO[0].key;
  const esEdicion = Boolean(editKey && mapa[editKey]);

  $('ctrlRegMinisterialWrap')?.classList.add('hidden');
  $('ctrlRegExtraWrap')?.classList.remove('hidden');
  poblarSelectSlotsExtra($('ctrlRegExtraSlot'), slotKey);

  if ($('ctrlRegExtraTitulo')) $('ctrlRegExtraTitulo').value = reg.label || '';
  if ($('ctrlRegFecha')) $('ctrlRegFecha').value = reg.fecha_realizada || dayKey(new Date());
  if ($('ctrlRegHora')) $('ctrlRegHora').value = reg.hora_realizada || fmtTime(new Date());
  $('ctrlRegPeso').value = fmtDecimalComa(reg.peso_kg);
  $('ctrlRegTalla').value = fmtDecimalComa(reg.talla_cm);
  $('ctrlRegPerimetro').value = fmtDecimalComa(reg.perimetro_cefalico_cm);
  vincularInputDecimalComa($('ctrlRegPeso'));
  vincularInputDecimalComa($('ctrlRegTalla'));
  vincularInputDecimalComa($('ctrlRegPerimetro'));
  $('ctrlRegObs').value = reg.observaciones || '';
  if ($('ctrlRegObsCount')) $('ctrlRegObsCount').textContent = `${($('ctrlRegObs').value || '').length} / 1000`;

  if ($('controlRegistroTitulo')) {
    $('controlRegistroTitulo').textContent = esEdicion
      ? '✏️ Editar Control Médico Adicional'
      : '🏥 Nuevo Control Médico Adicional';
  }
  if ($('controlRegistroDesc')) {
    $('controlRegistroDesc').textContent = esEdicion
      ? 'Actualiza la información de esta visita médica adicional. Si ingresas peso, talla o perímetro cefálico, también se reflejarán en las curvas MINSAL:'
      : 'Registra cualquier ida al médico o control adicional entre controles ministeriales con los mismos campos clínicos (peso, talla, perímetro encefálico y observaciones):';
  }
  if ($('controlRegistroGuardar')) {
    $('controlRegistroGuardar').textContent = esEdicion ? '💾 Actualizar control' : '💾 Guardar control';
  }
  $('controlRegistroEliminar')?.classList.toggle('hidden', !esEdicion);
  $('controlRegistroModal')?.classList.remove('hidden');
}

function poblarSelectControlesModal(selectEl, selectedKey) {
  if (!selectEl) return;
  selectEl.innerHTML = CATALOGO_CONTROLES_NINO_SANO.map(
    (c) => `<option value="${c.key}"${c.key === selectedKey ? ' selected' : ''}>${escapeHtml(c.label)}</option>`
  ).join('');
}

function abrirModalAgendarControl(ctrlKey) {
  const prox = CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === ctrlKey) || obtenerProximoControlPendiente();
  if (!prox) return;
  poblarSelectControlesModal($('controlAgendarKey'), prox.key);
  const mapa = leerControlesNinoSano();
  const reg = mapa[prox.key] || {};
  const fEsp = fechaEsperadaControl(bebe?.fecha_nacimiento, prox.dias) || new Date();

  if (reg.fecha_programada) {
    const d = new Date(reg.fecha_programada);
    if (!isNaN(d.getTime())) {
      $('controlAgendarFecha').value = dayKey(d);
      $('controlAgendarHora').value = fmtTime(d);
    }
  } else {
    $('controlAgendarFecha').value = dayKey(fEsp);
    $('controlAgendarHora').value = '10:00';
  }
  if ($('controlAgendarDesc')) {
    $('controlAgendarDesc').textContent = `Faltan pocos días para el ${prox.label}. Indica la fecha y hora de tu cita médica para solicitarte los datos 1 hora después del control:`;
  }
  $('controlAgendarModal')?.classList.remove('hidden');
}

function cargarCamposModalRegistroControl(ctrlKey) {
  const mapa = leerControlesNinoSano();
  const reg = mapa[ctrlKey] || {};
  const cat = CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === ctrlKey);
  const fEsp = fechaEsperadaControl(bebe?.fecha_nacimiento, cat?.dias || 0) || new Date();
  const yaRegistrado = Boolean(reg && (reg.completado || reg.peso_kg || reg.talla_cm || reg.perimetro_cefalico_cm));
  if ($('ctrlRegFecha')) $('ctrlRegFecha').value = reg.fecha_realizada || (reg.fecha_programada ? dayKey(new Date(reg.fecha_programada)) : dayKey(fEsp));
  if ($('ctrlRegHora')) $('ctrlRegHora').value = reg.hora_realizada || (reg.fecha_programada ? fmtTime(new Date(reg.fecha_programada)) : '10:00');
  $('ctrlRegPeso').value = fmtDecimalComa(reg.peso_kg);
  $('ctrlRegTalla').value = fmtDecimalComa(reg.talla_cm);
  $('ctrlRegPerimetro').value = fmtDecimalComa(reg.perimetro_cefalico_cm);
  vincularInputDecimalComa($('ctrlRegPeso'));
  vincularInputDecimalComa($('ctrlRegTalla'));
  vincularInputDecimalComa($('ctrlRegPerimetro'));
  $('ctrlRegObs').value = reg.observaciones || '';
  if ($('ctrlRegObsCount')) $('ctrlRegObsCount').textContent = `${($('ctrlRegObs').value || '').length} / 1000`;
  if ($('controlRegistroTitulo')) {
    $('controlRegistroTitulo').textContent = yaRegistrado
      ? `✏️ Editar ${cat?.label || 'Control de Niño Sano'}`
      : `🩺 ${cat?.label || 'Datos del Control de Niño Sano'}`;
  }
  if ($('controlRegistroGuardar')) {
    $('controlRegistroGuardar').textContent = yaRegistrado ? '💾 Actualizar control' : '💾 Guardar control';
  }
  $('controlRegistroEliminar')?.classList.toggle('hidden', !yaRegistrado);
}

function abrirModalRegistroControl(ctrlKey, esAutomaticoPostCita = false) {
  ctrlRegModoExtra = false;
  ctrlRegExtraEditKey = null;
  $('ctrlRegMinisterialWrap')?.classList.remove('hidden');
  $('ctrlRegExtraWrap')?.classList.add('hidden');
  const prox = CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === ctrlKey) || obtenerProximoControlPendiente();
  if (!prox) return;
  poblarSelectControlesModal($('ctrlRegKey'), prox.key);
  cargarCamposModalRegistroControl(prox.key);
  if ($('controlRegistroDesc')) {
    const mapa = leerControlesNinoSano();
    const reg = mapa[prox.key];
    const yaRegistrado = Boolean(reg && (reg.completado || reg.peso_kg || reg.talla_cm || reg.perimetro_cefalico_cm));
    $('controlRegistroDesc').textContent = esAutomaticoPostCita
      ? `¡Ya pasó más de 1 hora desde tu ${prox.label}! Ingresa el peso, talla, perímetro encefálico y observaciones que te entregaron en el control:`
      : (yaRegistrado
        ? `Edita la fecha, hora, peso, talla, perímetro encefálico u observaciones del ${prox.label}. Los cambios actualizarán automáticamente la ficha y las curvas MINSAL:`
        : `Ingresa los datos antropométricos entregados en el ${prox.label} (peso, talla, perímetro encefálico y observaciones):`);
  }
  $('controlRegistroModal')?.classList.remove('hidden');
}

$('ctrlRegKey')?.addEventListener('change', (e) => {
  cargarCamposModalRegistroControl(e.target.value);
});

$('ctrlRegObs')?.addEventListener('input', (e) => {
  if ($('ctrlRegObsCount')) $('ctrlRegObsCount').textContent = `${(e.target.value || '').length} / 1000`;
});

$('controlAgendarClose')?.addEventListener('click', () => $('controlAgendarModal')?.classList.add('hidden'));
$('controlAgendarModal')?.addEventListener('click', (e) => {
  if (e.target === $('controlAgendarModal')) $('controlAgendarModal')?.classList.add('hidden');
});
$('controlAgendarPosponer')?.addEventListener('click', () => {
  const k = $('controlAgendarKey')?.value || 'prox';
  localStorage.setItem(`popup_agendar_pospuesto_${bebe?.id || ''}_${k}`, dayKey(new Date()));
  $('controlAgendarModal')?.classList.add('hidden');
});

$('controlAgendarGuardar')?.addEventListener('click', async () => {
  const k = $('controlAgendarKey')?.value;
  const f = $('controlAgendarFecha')?.value;
  const h = $('controlAgendarHora')?.value || '10:00';
  if (!k || !f) {
    toast('Selecciona la fecha y hora del control', true);
    return;
  }
  const cat = CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === k);
  const btn = $('controlAgendarGuardar');
  if (btn) btn.disabled = true;
  try {
    const mapa = leerControlesNinoSano();
    const prev = mapa[k] || {};
    mapa[k] = {
      ...prev,
      key: k,
      label: cat?.label || k,
      meses: cat?.meses ?? 0,
      fecha_programada: new Date(`${f}T${h}`).toISOString(),
    };
    await guardarControlesNinoSano(mapa);
    $('controlAgendarModal')?.classList.add('hidden');
    renderControlesNinoSanoInfo();
    toast(`📅 Cita para ${cat?.label || 'Control'} agendada ✓`);
  } finally {
    if (btn) btn.disabled = false;
  }
});

const cerrarModalRegistroControl = () => {
  if (!ctrlRegModoExtra) {
    const k = $('ctrlRegKey')?.value || 'prox';
    sessionStorage.setItem(`popup_reg_visto_${bebe?.id || ''}_${k}`, '1');
  }
  ctrlRegModoExtra = false;
  ctrlRegExtraEditKey = null;
  $('controlRegistroModal')?.classList.add('hidden');
};
$('controlRegistroClose')?.addEventListener('click', cerrarModalRegistroControl);
$('controlRegistroCancelar')?.addEventListener('click', cerrarModalRegistroControl);
$('controlRegistroModal')?.addEventListener('click', (e) => {
  if (e.target === $('controlRegistroModal')) cerrarModalRegistroControl();
});

$('controlRegistroEliminar')?.addEventListener('click', async () => {
  const mapaActual = leerControlesNinoSano();
  const k = ctrlRegModoExtra ? ctrlRegExtraEditKey : $('ctrlRegKey')?.value;
  if (!k) return;
  const cat = ctrlRegModoExtra ? mapaActual[k] : CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === k);
  if (!confirm(`¿Eliminar los datos registrados de "${cat?.label || 'este control'}"?`)) return;
  const btn = $('controlRegistroEliminar');
  if (btn) btn.disabled = true;
  try {
    const mapa = leerControlesNinoSano();
    delete mapa[k];
    await guardarControlesNinoSano(mapa);
    const ultimo = obtenerUltimoControlConDatos();
    await actualizarBebe({
      peso_kg: ultimo ? (ultimo.peso_kg || null) : null,
      talla_cm: ultimo ? (ultimo.talla_cm || null) : null,
    });
    statsDirty = true;
    ctrlRegModoExtra = false;
    ctrlRegExtraEditKey = null;
    $('controlRegistroModal')?.classList.add('hidden');
    aplicarBebe();
    renderInfoBebe();
    if (currentTab === 'stats' && statsSubTab === 'crecimiento') {
      renderChartsCrecimiento();
    }
    toast(`🗑 Datos de ${cat?.label || 'Control'} eliminados ✓`);
  } finally {
    if (btn) btn.disabled = false;
  }
});

$('controlRegistroGuardar')?.addEventListener('click', async () => {
  const peso = parseDecimalComa($('ctrlRegPeso')?.value);
  const talla = parseDecimalComa($('ctrlRegTalla')?.value);
  const pce = parseDecimalComa($('ctrlRegPerimetro')?.value);
  const obs = ($('ctrlRegObs')?.value || '').trim().slice(0, 1000);
  const fechaReal = $('ctrlRegFecha')?.value || dayKey(new Date());
  const horaReal = $('ctrlRegHora')?.value || '10:00';

  if (ctrlRegModoExtra) {
    if (!peso && !talla && !pce && !obs) {
      toast('Ingresa al menos peso, talla, perímetro encefálico u observaciones del control adicional', true);
      return;
    }
    const afterKey = $('ctrlRegExtraSlot')?.value || CATALOGO_CONTROLES_NINO_SANO[0].key;
    const tituloExtra = ($('ctrlRegExtraTitulo')?.value || '').trim() || 'Control médico adicional';
    const extraKey = ctrlRegExtraEditKey || `extra_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const calc = calcularDiasYMesesControlExtra(fechaReal, afterKey);
    const btn = $('controlRegistroGuardar');
    if (btn) btn.disabled = true;
    try {
      const mapa = leerControlesNinoSano();
      const prev = mapa[extraKey] || {};
      mapa[extraKey] = {
        ...prev,
        key: extraKey,
        es_extra: true,
        despues_de: afterKey,
        label: tituloExtra,
        dias: calc.dias,
        meses: calc.meses,
        peso_kg: peso > 0 ? peso : null,
        talla_cm: talla > 0 ? talla : null,
        perimetro_cefalico_cm: pce > 0 ? pce : null,
        observaciones: obs || null,
        completado: true,
        fecha_realizada: fechaReal,
        hora_realizada: horaReal,
        actualizado_en: new Date().toISOString(),
      };
      await guardarControlesNinoSano(mapa);
      const ultimo = obtenerUltimoControlConDatos();
      if (ultimo) {
        await actualizarBebe({
          peso_kg: ultimo.peso_kg || bebe.peso_kg,
          talla_cm: ultimo.talla_cm || bebe.talla_cm,
        });
      }
      statsDirty = true;
      ctrlRegModoExtra = false;
      ctrlRegExtraEditKey = null;
      $('controlRegistroModal')?.classList.add('hidden');
      aplicarBebe();
      renderInfoBebe();
      if (currentTab === 'stats' && statsSubTab === 'crecimiento') {
        renderChartsCrecimiento();
      }
      toast(`🏥 ${tituloExtra} guardado ✓`);
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }

  const k = $('ctrlRegKey')?.value;
  if (!k) return;
  if (!peso || !talla) {
    toast('Ingresa un peso y talla válidos (ej: 7,3 y 65,1)', true);
    return;
  }

  const cat = CATALOGO_CONTROLES_NINO_SANO.find((c) => c.key === k);
  const btn = $('controlRegistroGuardar');
  if (btn) btn.disabled = true;
  try {
    const mapa = leerControlesNinoSano();
    const prev = mapa[k] || {};
    mapa[k] = {
      ...prev,
      key: k,
      label: cat?.label || k,
      meses: cat?.meses ?? 0,
      peso_kg: peso,
      talla_cm: talla,
      perimetro_cefalico_cm: pce > 0 ? pce : null,
      observaciones: obs || null,
      completado: true,
      fecha_realizada: fechaReal,
      hora_realizada: horaReal,
      actualizado_en: new Date().toISOString(),
    };
    await guardarControlesNinoSano(mapa);

    // Sincronizar peso y talla del último control hacia el registro del bebé
    const ultimo = obtenerUltimoControlConDatos();
    if (ultimo) {
      await actualizarBebe({
        peso_kg: ultimo.peso_kg || bebe.peso_kg,
        talla_cm: ultimo.talla_cm || bebe.talla_cm,
      });
    }
    statsDirty = true;
    $('controlRegistroModal')?.classList.add('hidden');
    aplicarBebe();
    renderInfoBebe();
    if (currentTab === 'stats' && statsSubTab === 'crecimiento') {
      renderChartsCrecimiento();
    }
    toast(`🩺 Datos de ${cat?.label || 'Control'} guardados ✓`);
  } finally {
    if (btn) btn.disabled = false;
  }
});

$('btnAbrirRegistroControlManual')?.addEventListener('click', () => {
  const prox = obtenerProximoControlPendiente();
  abrirModalRegistroControl(prox?.key);
});

document.addEventListener('click', (e) => {
  const btnAddExtra = e.target.closest('[data-add-extra-after]');
  if (btnAddExtra) {
    abrirModalControlExtra({ afterKey: btnAddExtra.dataset.addExtraAfter });
    return;
  }
  const btnEditExtra = e.target.closest('[data-edit-extra-ctrl]');
  if (btnEditExtra) {
    abrirModalControlExtra({ editKey: btnEditExtra.dataset.editExtraCtrl });
    return;
  }
  const btnAg = e.target.closest('[data-agendar-ctrl]');
  if (btnAg) {
    abrirModalAgendarControl(btnAg.dataset.agendarCtrl);
    return;
  }
  const btnReg = e.target.closest('[data-registrar-ctrl]');
  if (btnReg) {
    abrirModalRegistroControl(btnReg.dataset.registrarCtrl);
  }
});

function verificarPopupsControlNinoSano() {
  if (!bebe?.fecha_nacimiento) return;
  const mapa = leerControlesNinoSano();
  const ahoraMs = Date.now();

  // 1. Verificar si algún control agendado ya cumplió >= 1 hora después de la fecha/hora indicada
  for (const cat of CATALOGO_CONTROLES_NINO_SANO) {
    const reg = mapa[cat.key];
    if (reg && reg.fecha_programada && !reg.completado) {
      const citaMs = new Date(reg.fecha_programada).getTime();
      if (!isNaN(citaMs) && ahoraMs >= citaMs + 3600 * 1000) {
        const vistoKey = `popup_reg_visto_${bebe.id}_${cat.key}`;
        if (!sessionStorage.getItem(vistoKey)) {
          sessionStorage.setItem(vistoKey, '1');
          abrirModalRegistroControl(cat.key, true);
          return;
        }
      }
    }
  }

  // 2. Verificar si faltan 5 días o menos para el próximo control sin fecha/hora agendada
  for (const cat of CATALOGO_CONTROLES_NINO_SANO) {
    const reg = mapa[cat.key];
    if (reg?.completado || reg?.fecha_programada) continue;
    const fEsp = fechaEsperadaControl(bebe.fecha_nacimiento, cat.dias);
    if (!fEsp) continue;
    const diffDias = (fEsp.getTime() - ahoraMs) / 86400000;
    if (diffDias <= 5 && diffDias >= -5) {
      const pospKey = `popup_agendar_pospuesto_${bebe.id}_${cat.key}`;
      if (localStorage.getItem(pospKey) !== dayKey(new Date())) {
        abrirModalAgendarControl(cat.key);
        return;
      }
    }
  }
}

// ---------- Selector de Alergias con Iconos por Categoría ----------
let alergiasDraftSet = new Set();

function normalizarBusquedaAlimento(str) {
  return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function obtenerIdsAlergiasActuales() {
  const set = new Set();
  try {
    const ctx = calcularContextoComidas();
    for (const id of ctx.alergiasMap.keys()) set.add(id);
  } catch {}
  try {
    const ls = JSON.parse(localStorage.getItem(`nebu_alergias_ids_${bebe?.id || 'default'}`) || '[]');
    if (Array.isArray(ls)) ls.forEach((id) => set.add(id));
  } catch {}
  if (bebe?.alergias) {
    const txt = bebe.alergias.toLowerCase();
    for (const a of obtenerCatalogoAlimentos()) {
      const nb = (a.nombreBase || a.nombre || '').toLowerCase();
      if (nb && txt.split(/[,;·\n]/).map((s) => s.trim()).includes(nb)) {
        set.add(a.id);
      }
    }
  }
  return set;
}

function renderAlergiasInfoIconos() {
  const cont = $('infoAlergiasIconos');
  if (!cont) return;
  const ids = obtenerIdsAlergiasActuales();
  const catalogoMap = new Map(obtenerCatalogoAlimentos().map((a) => [a.id, a]));
  const items = Array.from(ids).map((id) => catalogoMap.get(id)).filter(Boolean);

  if (!items.length) {
    cont.innerHTML = `<span class="alergias-empty-msg">Sin alimentos alérgicos seleccionados. Usa el botón "🥗 Seleccionar alimentos alérgicos" para marcar si algún alimento produjo reacción.</span>`;
    return;
  }

  cont.innerHTML = items.map((a) => `
    <span class="alergia-info-chip" title="Alérgico a ${escapeHtml(a.nombreBase || a.nombre)}">
      <img src="${alimentoSvgDataUri(a)}" alt="${escapeHtml(a.nombre)}">
      <span>⚠️ ${escapeHtml(a.nombre)}</span>
    </span>
  `).join('');
}

const GRUPO_ALINOS = { key: 'alino', nombre: 'Aliños y Hierbas', icono: '🧂', color: '#16a34a' };

function renderModalSelectorAlergiasCategorias() {
  const cont = $('alergiasModalCategorias');
  if (!cont) return;
  const q = normalizarBusquedaAlimento($('alergiasModalSearch')?.value || '');
  const catalogo = obtenerCatalogoAlimentos();
  const categorias = [...GRUPOS_COMIDA, GRUPO_ALINOS];

  const html = categorias.map((cat) => {
    const delGrupo = catalogo.filter((a) => {
      if (a.grupo !== cat.key) return false;
      if (!q) return true;
      return normalizarBusquedaAlimento(`${a.nombre} ${a.nombreBase || ''}`).includes(q);
    });
    if (!delGrupo.length) return '';
    const selCount = delGrupo.filter((a) => alergiasDraftSet.has(a.id)).length;
    const catIcon = cat.icono || cat.icon || '🥗';
    const catNombre = cat.nombre || cat.label || cat.key;
    return `
      <div class="alergia-cat-block">
        <div class="alergia-cat-title">
          <span>${catIcon} ${escapeHtml(catNombre)}</span>
          <small style="color:var(--muted);">${selCount > 0 ? `<b style="color:#f87171;">${selCount} alérgico${selCount === 1 ? '' : 's'}</b> · ` : ''}${delGrupo.length} alimentos</small>
        </div>
        <div class="alergia-cat-grid">
          ${delGrupo.map((a) => {
            const isSel = alergiasDraftSet.has(a.id);
            return `
              <button type="button" class="alergia-food-btn${isSel ? ' selected' : ''}" data-alergia-id="${a.id}">
                ${isSel ? '<span class="multi-sel-badge danger" aria-hidden="true">✓</span>' : ''}
                <img src="${alimentoSvgDataUri(a)}" alt="${escapeHtml(a.nombre)}">
                <span>${escapeHtml(a.nombre)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).filter(Boolean).join('');

  cont.innerHTML = html || `<p class="hint" style="text-align:center; padding:16px;">No se encontraron alimentos para "${escapeHtml($('alergiasModalSearch')?.value || '')}".</p>`;
}

function abrirModalSelectorAlergias() {
  alergiasDraftSet = new Set(obtenerIdsAlergiasActuales());
  if ($('alergiasModalSearch')) $('alergiasModalSearch').value = '';
  renderModalSelectorAlergiasCategorias();
  $('alergiasSelectorModal')?.classList.remove('hidden');
}

$('btnAbrirModalAlergias')?.addEventListener('click', abrirModalSelectorAlergias);
$('alergiasModalClose')?.addEventListener('click', () => $('alergiasSelectorModal')?.classList.add('hidden'));
$('alergiasModalCancelar')?.addEventListener('click', () => $('alergiasSelectorModal')?.classList.add('hidden'));
$('alergiasSelectorModal')?.addEventListener('click', (e) => {
  if (e.target === $('alergiasSelectorModal')) $('alergiasSelectorModal')?.classList.add('hidden');
});
$('alergiasModalSearch')?.addEventListener('input', renderModalSelectorAlergiasCategorias);

$('alergiasModalCategorias')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-alergia-id]');
  if (!btn) return;
  const cont = $('alergiasModalCategorias');
  const prevScrollTop = cont ? cont.scrollTop : 0;
  const id = btn.dataset.alergiaId;
  if (alergiasDraftSet.has(id)) alergiasDraftSet.delete(id);
  else alergiasDraftSet.add(id);
  btn.blur?.();
  renderModalSelectorAlergiasCategorias();
  if (cont) cont.scrollTop = prevScrollTop;
});

$('alergiasModalGuardar')?.addEventListener('click', async () => {
  const btn = $('alergiasModalGuardar');
  if (btn) btn.disabled = true;
  try {
    const custom = leerComidaCustom();
    const nuevoMapa = {};
    const hoy = dayKey(new Date());
    for (const id of alergiasDraftSet) {
      nuevoMapa[id] = custom.manualAlergias?.[id] || { fecha: hoy, sintomas: ['Alergia registrada en ficha Info'], notas: '' };
    }
    custom.manualAlergias = nuevoMapa;
    localStorage.setItem(`nebu_alergias_ids_${bebe?.id || 'default'}`, JSON.stringify(Array.from(alergiasDraftSet)));
    await guardarComidaCustom(custom);

    const catalogoMap = new Map(obtenerCatalogoAlimentos().map((a) => [a.id, a]));
    const nombresAlergias = Array.from(alergiasDraftSet)
      .map((id) => catalogoMap.get(id)?.nombreBase || catalogoMap.get(id)?.nombre)
      .filter(Boolean);
    const resumenAlergias = nombresAlergias.join(', ');
    if ($('infoAlergias')) $('infoAlergias').value = resumenAlergias;
    if (bebe) {
      await actualizarBebe({ alergias: resumenAlergias || null });
    }
    $('alergiasSelectorModal')?.classList.add('hidden');
    renderAlergiasInfoIconos();
    if (currentTab === 'comidas') renderComidas();
    toast('🚨 Alergias alimentarias actualizadas ✓');
  } finally {
    if (btn) btn.disabled = false;
  }
});

function renderInfoBebe() {
  if (!bebe) return;
  const ultimoCtrl = obtenerUltimoControlConDatos();
  const pesoActual = ultimoCtrl?.peso_kg ?? bebe.peso_kg ?? '';
  const tallaActual = ultimoCtrl?.talla_cm ?? bebe.talla_cm ?? '';

  $('infoNombre').value = bebe.nombre || '';
  $('infoNombreCompleto').value = bebe.nombre_completo || '';
  $('infoGrupo').value = bebe.grupo_sanguineo || '';
  if ($('infoSexo')) $('infoSexo').value = obtenerSexoBebe();
  $('infoNacimiento').value = bebe.fecha_nacimiento || '';
  // Fecha de nacimiento queda fija una vez establecida por primera vez
  if (bebe.fecha_nacimiento) {
    $('infoNacimiento').disabled = true;
    $('infoNacimiento').title = 'La fecha de nacimiento queda fija una vez guardada por primera vez.';
  } else {
    $('infoNacimiento').disabled = false;
    $('infoNacimiento').title = '';
  }

  $('infoPeso').value = fmtDecimalComa(pesoActual);
  $('infoTalla').value = fmtDecimalComa(tallaActual);
  $('infoPeso').disabled = true;
  $('infoTalla').disabled = true;

  $('infoAlergias').value = bebe.alergias || '';
  $('infoRutinas').value = bebe.rutinas || '';

  const edad = calcularEdad(bebe.fecha_nacimiento);
  const partes = [];
  if (edad) partes.push(edad);
  if (pesoActual) partes.push(`${fmtDecimalComa(pesoActual)} kg`);
  if (tallaActual) partes.push(`${fmtDecimalComa(tallaActual)} cm`);
  if (bebe.grupo_sanguineo) partes.push(`GS: ${bebe.grupo_sanguineo}`);
  $('infoResumen').textContent = partes.join(' · ');

  if (bebe.foto_base64) {
    $('infoFotoPreview').src = bebe.foto_base64;
    $('infoFotoPreview').classList.remove('hidden');
    $('infoAvatarFallback').classList.add('hidden');
  } else {
    $('infoFotoPreview').classList.add('hidden');
    $('infoAvatarFallback').classList.remove('hidden');
  }

  renderAlergiasInfoIconos();
  renderControlesNinoSanoInfo();
}

$('formInfo').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  try {
    const sexoElegido = $('infoSexo')?.value === 'nina' ? 'nina' : 'nino';
    localStorage.setItem('nebu_bebe_sexo', sexoElegido);
    // La fecha de nacimiento solo se puede establecer si aún no tenía una guardada
    const fechaNacFinal = bebe.fecha_nacimiento ? bebe.fecha_nacimiento : ($('infoNacimiento').value || null);
    await actualizarBebe({
      nombre: $('infoNombre').value.trim() || 'Mi bebé',
      nombre_completo: $('infoNombreCompleto').value.trim() || null,
      grupo_sanguineo: $('infoGrupo').value || null,
      fecha_nacimiento: fechaNacFinal,
      alergias: $('infoAlergias').value.trim() || null,
      rutinas: $('infoRutinas').value.trim() || null,
    });
    bebe.sexo = sexoElegido;
    renderInfoBebe();
  } finally {
    if (btn) btn.disabled = false;
  }
});

$('infoFotoBtn').addEventListener('click', () => $('infoFoto').click());
$('infoFoto').addEventListener('change', async () => {
  const file = $('infoFoto').files[0];
  if (!file) return;
  try {
    const foto_base64 = await redimensionarFoto(file);
    await actualizarBebe({ foto_base64 });
    renderInfoBebe();
  } catch {
    toast('No se pudo procesar la foto', true);
  }
});

// Modal Padre / Madre
function abrirParent(rol) {
  const m = (cache.miembros || []).find((x) => x.rol === rol);
  const propio = miRol === rol;
  $('parentTitulo').textContent = rol === 'madre' ? '👩 Madre' : '👨 Padre';
  $('parentNombre').value = m?.nombre_completo || '';
  $('parentTelefono').value = m?.telefono || '';
  $('parentCorreo').value = m?.correo_contacto || '';
  $('parentGrupo').value = m?.grupo_sanguineo || '';
  ['parentNombre', 'parentTelefono', 'parentCorreo', 'parentGrupo'].forEach((id) => { $(id).disabled = !propio; });
  $('parentGuardar').classList.toggle('hidden', !propio);
  const aviso = $('parentAviso');
  if (!m) { aviso.textContent = 'Este rol aún no está vinculado.'; aviso.classList.remove('hidden'); }
  else if (!propio) { aviso.textContent = 'Solo puedes editar tu propia información.'; aviso.classList.remove('hidden'); }
  else { aviso.classList.add('hidden'); }
  $('parentModal').classList.remove('hidden');
}

$('verMadreBtn').addEventListener('click', () => abrirParent('madre'));
$('verPadreBtn').addEventListener('click', () => abrirParent('padre'));
$('parentClose').addEventListener('click', () => $('parentModal').classList.add('hidden'));
$('parentModal').addEventListener('click', (e) => { if (e.target === $('parentModal')) $('parentModal').classList.add('hidden'); });

$('parentGuardar').addEventListener('click', async () => {
  const btn = $('parentGuardar');
  btn.disabled = true;
  try {
    const { error } = await db.from('miembros').update({
      nombre_completo: $('parentNombre').value.trim() || null,
      telefono: $('parentTelefono').value.trim() || null,
      correo_contacto: $('parentCorreo').value.trim() || null,
      grupo_sanguineo: $('parentGrupo').value || null,
    }).eq('user_id', usuario.id);
    if (error) { toast(`Error: ${error.message}`, true); return; }
    await loadData('miembros');
    $('parentModal').classList.add('hidden');
    toast('Guardado ✓');
  } finally {
    btn.disabled = false;
  }
});

// ---------- Configuración y Sincronización del Bebé ----------
async function actualizarBebe(patch) {
  let { data, error } = await db.from('bebes').update(patch).eq('id', bebe.id).select().single();
  if (error && error.message && error.message.includes('whatsapp_config')) {
    const fallbackPatch = { ...patch };
    delete fallbackPatch.whatsapp_config;
    const res = await db.from('bebes').update(fallbackPatch).eq('id', bebe.id).select().single();
    data = res.data;
    error = res.error;
  }
  if (error) { toast(`Error: ${error.message}`, true); return false; }
  bebe = data;
  if (patch.whatsapp_config) bebe.whatsapp_config = patch.whatsapp_config;
  aplicarBebe();
  toast('Guardado ✓');
  return true;
}

function aplicarBebe() {
  if (!bebe) return;
  $('babyName').textContent = bebe.nombre || 'Mi bebé';
  const badge = $('rolBadge');
  if (miRol) {
    const adminTag = esAdminBebe() ? ' · 👑 Admin' : '';
    badge.textContent = (miRol === 'madre' ? '👩 Mamá' : '👨 Papá') + adminTag;
    badge.classList.remove('hidden');
  } else badge.classList.add('hidden');

  const edad = calcularEdad(bebe.fecha_nacimiento);
  const partes = [];
  if (edad) partes.push(edad);
  if (bebe.peso_kg) partes.push(`${fmtDecimalComa(bebe.peso_kg)} kg`);
  if (bebe.talla_cm) partes.push(`${fmtDecimalComa(bebe.talla_cm)} cm`);
  const bStats = $('babyStats');
  if (partes.length) { bStats.textContent = partes.join(' · '); bStats.classList.remove('hidden'); }
  else bStats.classList.add('hidden');

  const photo = $('babyPhoto'), fallback = $('avatarFallback');
  if (bebe.foto_base64) {
    photo.src = bebe.foto_base64;
    photo.classList.remove('hidden');
    fallback.classList.add('hidden');
  } else {
    photo.classList.add('hidden');
    fallback.classList.remove('hidden');
  }
  applyPalette(bebe.paleta || 'celeste');
}

function renderOrdenTabsUI() {
  const orden = leerOrdenTabs();
  const desbloqueados = new Set(obtenerModulosDesbloqueados());
  const visibles = new Set(leerVisibilidadTabs());
  const esAdmin = esAdminBebe();

  if ($('ordenTabsLabelTxt')) {
    $('ordenTabsLabelTxt').textContent = esAdmin
      ? `Visibilidad y orden de módulos 👑 (Admin ${bebe?.codigo || CODIGO_ADMIN_BEBE})`
      : 'Visibilidad y orden de módulos (6 módulos base habilitados)';
  }

  let visIndex = 0;
  $('ordenTabsUI').innerHTML = orden.map((k, i) => {
    const estaDesbloqueado = desbloqueados.has(k);
    const esVisible = estaDesbloqueado && visibles.has(k);
    const enBarra = esVisible && visIndex < 4;
    if (esVisible) visIndex++;

    return `
      <div class="orden-item${enBarra ? ' en-barra' : ''}${!estaDesbloqueado ? ' bloqueado' : ''}">
        <label class="orden-check-wrap" title="${estaDesbloqueado ? 'Mostrar / ocultar este módulo' : 'Módulo bloqueado por administrador'}">
          <input type="checkbox" class="orden-vis-check" data-vis-tab="${k}" ${esVisible ? 'checked' : ''} ${!estaDesbloqueado ? 'disabled' : ''}>
          <span>${TABS[k].icon} ${TABS[k].label}</span>
          ${enBarra ? '<strong>(Barra)</strong>' : ''}
          ${!estaDesbloqueado ? '<span class="badge-lock-mod">🔒 Bloqueado</span>' : (esAdmin ? '<span class="badge-admin-mod">👑 Admin</span>' : '')}
        </label>
        <div class="orden-btns">
          <button type="button" class="icon-btn-sm" data-move="up" data-k="${k}" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="icon-btn-sm" data-move="down" data-k="${k}" ${i === orden.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
      </div>`;
  }).join('');
}

$('ordenTabsUI').addEventListener('change', (e) => {
  const chk = e.target.closest('[data-vis-tab]');
  if (!chk) return;
  const k = chk.dataset.visTab;
  const actuales = new Set(leerVisibilidadTabs());
  if (chk.checked) {
    actuales.add(k);
  } else {
    if (actuales.size <= 1) {
      chk.checked = true;
      toast('Debe quedar al menos 1 módulo visible', true);
      return;
    }
    actuales.delete(k);
  }
  guardarVisibilidadTabs(Array.from(actuales));
  renderOrdenTabsUI();
  renderTabbar();
  if (!actuales.has(currentTab)) {
    activarTab(Array.from(actuales)[0] || 'stats');
  }
});

$('ordenTabsUI').addEventListener('click', (e) => {
  const b = e.target.closest('[data-move]');
  if (!b) return;
  const k = b.dataset.k, dir = b.dataset.move;
  const orden = leerOrdenTabs();
  const idx = orden.indexOf(k);
  if (idx < 0) return;
  const target = dir === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= orden.length) return;
  orden.splice(idx, 1);
  orden.splice(target, 0, k);
  localStorage.setItem('orden_tabs', JSON.stringify(orden));
  renderOrdenTabsUI();
  renderTabbar();
});

$('settingsBtn').addEventListener('click', () => {
  if (!bebe) return;
  const ultimoCtrl = obtenerUltimoControlConDatos();
  $('cfgCodigo').textContent = bebe.codigo || '——————';
  $('cfgNombre').value = bebe.nombre || '';
  $('cfgNacimiento').value = bebe.fecha_nacimiento || '';
  if (bebe.fecha_nacimiento) {
    $('cfgNacimiento').disabled = true;
    if ($('cfgNacimientoLabelTxt')) $('cfgNacimientoLabelTxt').textContent = 'Nacimiento 🔒 (Fijo)';
  } else {
    $('cfgNacimiento').disabled = false;
    if ($('cfgNacimientoLabelTxt')) $('cfgNacimientoLabelTxt').textContent = 'Nacimiento (Se fijará al guardar)';
  }
  $('cfgPeso').value = fmtDecimalComa(ultimoCtrl?.peso_kg ?? bebe.peso_kg ?? '');
  $('cfgTalla').value = fmtDecimalComa(ultimoCtrl?.talla_cm ?? bebe.talla_cm ?? '');
  $('cfgPeso').disabled = true;
  $('cfgTalla').disabled = true;

  const rRadio = document.querySelector(`input[name="cfgRol"][value="${miRol}"]`);
  if (rRadio) rRadio.checked = true;

  const photo = $('cfgFotoPreview'), fallback = $('cfgAvatarFallback');
  if (bebe.foto_base64) { photo.src = bebe.foto_base64; photo.classList.remove('hidden'); fallback.classList.add('hidden'); }
  else { photo.classList.add('hidden'); fallback.classList.remove('hidden'); }

  document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('selected', s.dataset.palette === (bebe.paleta || 'celeste')));
  renderOrdenTabsUI();

  // Mostrar/ocultar sección de WhatsApp según permisos de Admin / desbloqueo BD
  const wspPermitido = tieneWspYAlertasDesbloqueado();
  $('cfgWspSectionWrap')?.classList.toggle('hidden', !wspPermitido);

  // Cargar configuración de WhatsApp
  const wspCfg = typeof getWhatsAppConfig === 'function' ? getWhatsAppConfig(bebe) : {};
  if ($('cfgWspEnabled') && wspPermitido) {
    $('cfgWspEnabled').checked = !!wspCfg.enabled;
    $('cfgWspPanel').classList.toggle('hidden', !wspCfg.enabled);
    $('cfgWspTarget').value = wspCfg.target || '120363414573336812@g.us';
    $('cfgWspTomas').checked = wspCfg.notifyTomas !== false;
    $('cfgWspPanales').checked = wspCfg.notifyPanales !== false;
    $('cfgWspVitaminas').checked = wspCfg.notifyVitaminas !== false;
    $('cfgWspSueno').checked = wspCfg.notifySueno !== false;
    if ($('cfgWspAlertHambre')) $('cfgWspAlertHambre').checked = wspCfg.notifyAlertaHambre !== false;
    if ($('cfgWspAlertVits')) $('cfgWspAlertVits').checked = wspCfg.notifyAlertaVitaminas !== false;
    if ($('cfgWspAlertFecas')) $('cfgWspAlertFecas').checked = wspCfg.notifyAlertaFecas !== false;
    if ($('cfgWspAlertSueno')) $('cfgWspAlertSueno').checked = wspCfg.notifyAlertaSueno !== false;
    if ($('cfgWspAlertPanal')) $('cfgWspAlertPanal').checked = wspCfg.notifyAlertaPanal !== false;
    if ($('cfgWspInformeDiario')) $('cfgWspInformeDiario').checked = wspCfg.notifyInformeDiario !== false;
    $('cfgWspTestResult')?.classList.add('hidden');
    $('cfgWspQrContainer')?.classList.add('hidden');
    $('cfgWspGroupsBox')?.classList.add('hidden');
    actualizarBadgeEstadoWhatsApp();
    actualizarPreviewDestinatarios();
  }

  $('settingsModal').classList.remove('hidden');
});

$('settingsClose').addEventListener('click', () => {
  $('settingsModal').classList.add('hidden');
  $('cfgWspGroupsBox')?.classList.add('hidden');
  if (typeof detenerPollingWhatsApp === 'function') detenerPollingWhatsApp();
});
$('settingsModal').addEventListener('click', (e) => {
  if (e.target === $('settingsModal')) {
    $('settingsModal').classList.add('hidden');
    $('cfgWspGroupsBox')?.classList.add('hidden');
    if (typeof detenerPollingWhatsApp === 'function') detenerPollingWhatsApp();
  }
});

$('copiarCodigo').addEventListener('click', async () => {
  if (!bebe?.codigo) return;
  try {
    await navigator.clipboard.writeText(bebe.codigo);
    toast('Código copiado al portapapeles ✓');
  } catch {
    toast(`Código: ${bebe.codigo}`);
  }
});

// Compartir código nativo / WhatsApp
$('compartirCodigoBtn')?.addEventListener('click', async () => {
  if (!bebe?.codigo) return;
  const text = `¡Hola! Únete al registro de ${bebe.nombre || 'nuestro bebé'} en NebuApp con este código: ${bebe.codigo}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Rutinas del Bebé', text }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(text); toast('Mensaje copiado ✓'); } catch {}
  }
});

$('whatsappCodigoBtn')?.addEventListener('click', () => {
  if (!bebe?.codigo) return;
  const msg = `¡Hola! Únete al registro de ${bebe.nombre || 'nuestro bebé'} en NebuApp con este código: ${bebe.codigo}`;
  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank');
});

$('cfgFotoBtn').addEventListener('click', () => $('cfgFoto').click());
$('cfgFoto').addEventListener('change', async () => {
  const file = $('cfgFoto').files[0];
  if (!file) return;
  try {
    const base64 = await redimensionarFoto(file);
    $('cfgFotoPreview').src = base64;
    $('cfgFotoPreview').classList.remove('hidden');
    $('cfgAvatarFallback').classList.add('hidden');
    $('cfgFoto').dataset.nuevo = base64;
  } catch {
    toast('No se pudo procesar la foto', true);
  }
});

$('swatchRow').addEventListener('click', (e) => {
  const sw = e.target.closest('.swatch');
  if (!sw) return;
  document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
  sw.classList.add('selected');
});

$('cfgGuardar').addEventListener('click', async () => {
  const btn = $('cfgGuardar');
  btn.disabled = true;
  try {
    const nombre = $('cfgNombre').value.trim() || 'Mi bebé';
    const paleta = document.querySelector('.swatch.selected')?.dataset?.palette || bebe.paleta || 'celeste';
    const nuevoRol = document.querySelector('input[name="cfgRol"]:checked')?.value || miRol;
    // Fecha de nacimiento queda fija una vez establecida; Peso y Talla provienen de Controles de Niño Sano
    const fechaNacFinal = bebe.fecha_nacimiento ? bebe.fecha_nacimiento : ($('cfgNacimiento').value || null);
    const patch = {
      nombre,
      paleta,
      fecha_nacimiento: fechaNacFinal,
    };
    if ($('cfgFoto').dataset.nuevo) {
      patch.foto_base64 = $('cfgFoto').dataset.nuevo;
      delete $('cfgFoto').dataset.nuevo;
    }
    if (nuevoRol !== miRol) {
      const { error: eRol } = await db.from('miembros').update({ rol: nuevoRol }).eq('user_id', usuario.id);
      if (!eRol) miRol = nuevoRol;
    }

    // Guardar configuración de WhatsApp (solo si está desbloqueado para este bebé)
    if ($('cfgWspEnabled') && tieneWspYAlertasDesbloqueado()) {
      const rawTarget = $('cfgWspTarget').value.trim();
      const parsedTargets = typeof normalizarDestinatarios === 'function'
        ? normalizarDestinatarios(rawTarget).filter((t) => t.endsWith('@g.us'))
        : ['120363414573336812@g.us'];
      const target = parsedTargets.length > 0 ? parsedTargets.join(', ') : '120363414573336812@g.us';

      const wspPatch = {
        enabled: $('cfgWspEnabled').checked,
        target,
        notifyTomas: $('cfgWspTomas').checked,
        notifyPanales: $('cfgWspPanales').checked,
        notifyVitaminas: $('cfgWspVitaminas').checked,
        notifySueno: $('cfgWspSueno').checked,
        notifyAlertaHambre: $('cfgWspAlertHambre') ? $('cfgWspAlertHambre').checked : true,
        notifyAlertaVitaminas: $('cfgWspAlertVits') ? $('cfgWspAlertVits').checked : true,
        notifyAlertaFecas: $('cfgWspAlertFecas') ? $('cfgWspAlertFecas').checked : true,
        notifyAlertaSueno: $('cfgWspAlertSueno') ? $('cfgWspAlertSueno').checked : true,
        notifyAlertaPanal: $('cfgWspAlertPanal') ? $('cfgWspAlertPanal').checked : true,
        notifyInformeDiario: $('cfgWspInformeDiario') ? $('cfgWspInformeDiario').checked : true,
      };
      patch.whatsapp_config = wspPatch;
      if (typeof saveWhatsAppConfig === 'function') {
        await saveWhatsAppConfig(wspPatch, bebe?.id, db);
      }
    }

    const ok = await actualizarBebe(patch);
    if (ok) $('settingsModal').classList.add('hidden');
  } finally {
    btn.disabled = false;
  }
});

// ---------- Controladores Interactivos de WhatsApp Gateway ----------
let wspQrInterval = null;
let wspStatusInterval = null;

function detenerPollingWhatsApp() {
  if (wspQrInterval) { clearInterval(wspQrInterval); wspQrInterval = null; }
  if (wspStatusInterval) { clearInterval(wspStatusInterval); wspStatusInterval = null; }
}

async function actualizarBadgeEstadoWhatsApp() {
  const badge = $('cfgWspStatusBadge');
  if (!badge || typeof getWhatsAppConnectionState !== 'function') return 'error';

  const res = await getWhatsAppConnectionState();
  const state = res.state || 'close';

  if (state === 'open') {
    badge.textContent = '🟢 Conectado';
    badge.style.background = 'rgba(25, 158, 112, 0.2)';
    badge.style.color = '#199e70';
    if ($('cfgWspQrBtn')) $('cfgWspQrBtn').textContent = '✅ WhatsApp Vinculado';
    $('cfgWspSuccessWrap')?.classList.remove('hidden');
    $('cfgWspScanInstructions')?.classList.add('hidden');
    detenerPollingWhatsApp();
  } else if (state === 'connecting') {
    badge.textContent = '🟡 Esperando vinculación';
    badge.style.background = 'rgba(201, 133, 0, 0.2)';
    badge.style.color = '#fbbf24';
    if ($('cfgWspQrBtn')) $('cfgWspQrBtn').textContent = '📷 Vincular con WhatsApp (Ver QR)';
    $('cfgWspSuccessWrap')?.classList.add('hidden');
    $('cfgWspScanInstructions')?.classList.remove('hidden');
  } else {
    badge.textContent = '🔴 Desconectado';
    badge.style.background = 'rgba(239, 68, 68, 0.2)';
    badge.style.color = '#ef4444';
    if ($('cfgWspQrBtn')) $('cfgWspQrBtn').textContent = '📷 Vincular con WhatsApp (Ver QR)';
    $('cfgWspSuccessWrap')?.classList.add('hidden');
    $('cfgWspScanInstructions')?.classList.remove('hidden');
  }
  return state;
}

$('cfgWspEnabled')?.addEventListener('change', (e) => {
  $('cfgWspPanel')?.classList.toggle('hidden', !e.target.checked);
  if (e.target.checked) actualizarBadgeEstadoWhatsApp();
  else detenerPollingWhatsApp();
});

$('cfgWspQrBtn')?.addEventListener('click', () => {
  const cont = $('cfgWspQrContainer');
  if (!cont) return;
  const isHidden = cont.classList.contains('hidden');
  if (isHidden) {
    cont.classList.remove('hidden');
    iniciarSesionQRWhatsApp();
  } else {
    cont.classList.add('hidden');
    detenerPollingWhatsApp();
  }
});

$('cfgWspQrRefresh')?.addEventListener('click', () => {
  cargarCodigoQRWhatsApp();
});

async function iniciarSesionQRWhatsApp() {
  detenerPollingWhatsApp();
  await cargarCodigoQRWhatsApp();

  // Renueva el QR automáticamente cada 18 segundos para que nunca caduque en pantalla
  wspQrInterval = setInterval(async () => {
    const cont = $('cfgWspQrContainer');
    if (!cont || cont.classList.contains('hidden')) {
      detenerPollingWhatsApp();
      return;
    }
    await cargarCodigoQRWhatsApp();
  }, 45000); // 45s para permitir escaneo

  // Consulta el estado cada 3 segundos para detectar el momento exacto en que se empareja
  wspStatusInterval = setInterval(async () => {
    const cont = $('cfgWspQrContainer');
    if (!cont || cont.classList.contains('hidden')) {
      detenerPollingWhatsApp();
      return;
    }
    const state = await actualizarBadgeEstadoWhatsApp();
    if (state === 'open') {
      detenerPollingWhatsApp();
      toast('¡WhatsApp vinculado exitosamente! ✓');
    }
  }, 3000);
}

async function cargarCodigoQRWhatsApp() {
  const img = $('cfgWspQrImg');
  const loading = $('cfgWspQrLoading');
  const pairingWrap = $('cfgWspPairingWrap');
  const pairingCode = $('cfgWspPairingCode');
  const fallbackWrap = $('cfgWspQrFallback');
  const fallbackMsg = $('cfgWspQrFallbackMsg');
  const managerLink = $('cfgWspQrManagerLink');
  if (!img || !loading) return;

  if (fallbackWrap) fallbackWrap.classList.add('hidden');

  // Si ya está conectado, no pide nuevo QR
  const estado = await actualizarBadgeEstadoWhatsApp();
  if (estado === 'open') return;

  const res = await getWhatsAppQR();
  loading.classList.add('hidden');

  if (res.ok && res.base64) {
    img.src = res.base64;
    img.classList.remove('hidden');
    if (fallbackWrap) fallbackWrap.classList.add('hidden');
    if (res.pairingCode && pairingWrap && pairingCode) {
      pairingCode.textContent = res.pairingCode;
      pairingWrap.classList.remove('hidden');
    } else if (pairingWrap) {
      pairingWrap.classList.add('hidden');
    }
  } else {
    img.classList.add('hidden');
    loading.textContent = res.error ? `No se pudo cargar el QR embebido (${res.error})` : 'Renovando código QR…';
    loading.classList.remove('hidden');
    if (fallbackWrap && fallbackMsg) {
      const urlMgr = res.managerUrl || 'https://rektressserver.tailda85b3.ts.net:8443/manager';
      if (managerLink) managerLink.href = urlMgr;
      if (res.isNetworkOrPnaError) {
        fallbackMsg.innerHTML = '🔒 Tu navegador bloqueó la conexión directa al gateway desde esta página (política de red privada de Chromium/Brave con <strong>Tailscale</strong> activo en este equipo).<br>👉 Abre el <strong>Panel QR Directo</strong> abajo para escanear el QR sin bloqueos, o abre NebuApp desde tu teléfono con datos móviles (sin Tailscale).';
      } else {
        fallbackMsg.innerHTML = '⚠️ No fue posible obtener el código QR dentro de la app. Puedes escanearlo directamente desde el panel de Evolution API:';
      }
      fallbackWrap.classList.remove('hidden');
    }
  }
}

$('cfgWspLoadGroupsBtn')?.addEventListener('click', async () => {
  const box = $('cfgWspGroupsBox');
  const list = $('cfgWspGroupsList');
  if (!box || !list) return;

  if (!box.classList.contains('hidden')) {
    box.classList.add('hidden');
    return;
  }

  box.classList.remove('hidden');
  list.innerHTML = '<span style="color:var(--muted); padding:6px 0;">Consultando grupos de tu WhatsApp…</span>';

  if (typeof getWhatsAppGroups !== 'function') {
    list.innerHTML = '<span style="color:#ef4444;">Función no disponible.</span>';
    return;
  }

  const res = await getWhatsAppGroups();
  if (!res.ok || !res.groups || res.groups.length === 0) {
    list.innerHTML = `<span style="color:var(--muted); padding:4px 0;">No se encontraron grupos o WhatsApp aún no está conectado. (${res.error || '0 grupos'})</span>`;
    return;
  }

  list.innerHTML = '';
  res.groups.forEach((g) => {
    const item = document.createElement('div');
    item.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:6px 8px; border-radius:8px; background:rgba(255,255,255,0.06); cursor:pointer; gap:8px;';
    item.innerHTML = `
      <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:210px;">
        <strong style="color:var(--text); font-size:0.8rem;">${escapeHtml(g.subject)}</strong>
        <div style="font-size:0.68rem; color:var(--muted); font-family:monospace;">${g.id}</div>
      </div>
      <button type="button" class="btn-secondary" style="font-size:0.7rem; padding:3px 8px; flex-shrink:0;">+ Añadir</button>
    `;

    item.addEventListener('click', () => {
      const input = $('cfgWspTarget');
      if (!input) return;
      const current = input.value.trim();
      const existing = typeof normalizarDestinatarios === 'function' ? normalizarDestinatarios(current) : [];
      if (existing.includes(g.id)) {
        toast(`El grupo "${g.subject}" ya está en la lista.`);
        return;
      }
      input.value = current ? `${current}, ${g.id}` : g.id;
      actualizarPreviewDestinatarios();
      toast(`Grupo "${g.subject}" añadido ✓`);
    });

    list.appendChild(item);
  });
});

$('cfgWspCloseGroupsBtn')?.addEventListener('click', () => {
  $('cfgWspGroupsBox')?.classList.add('hidden');
});

$('cfgWspSetGroupBtn')?.addEventListener('click', () => {
  const input = $('cfgWspTarget');
  if (!input) return;
  input.value = window.NEBU_GROUP_JID || '120363414573336812@g.us';
  actualizarPreviewDestinatarios();
  toast('Configurado: Solo grupo Alertas Nebubu ✓');
});

function actualizarPreviewDestinatarios() {
  const input = $('cfgWspTarget');
  const preview = $('cfgWspTargetPreview');
  const chips = $('cfgWspTargetChips');
  if (!input || !preview || !chips) return;

  // Auto-convertir enlaces de grupo pegados directamente
  if (input.value.includes('chat.whatsapp.com/')) {
    const match = input.value.match(/chat\.whatsapp\.com\/([a-zA-Z0-9_-]+)/);
    if (match) {
      const code = match[1];
      if (code === 'LWYU1T9wGW72wEwlcfSPDy') {
        input.value = input.value.replace(/https?:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9_-]+/g, '120363414573336812@g.us');
        toast('Enlace convertido a grupo "Alertas Nebubu" ✓');
      }
    }
  }

  const val = input.value.trim();
  if (!val) {
    preview.classList.add('hidden');
    chips.innerHTML = '';
    return;
  }

  const targets = typeof normalizarDestinatarios === 'function' ? normalizarDestinatarios(val) : [];
  if (targets.length === 0) {
    preview.classList.remove('hidden');
    chips.innerHTML = '<span style="color:#ef4444; font-size:0.72rem;">⚠️ Ningún número o grupo válido detectado</span>';
    return;
  }

  preview.classList.remove('hidden');
  chips.innerHTML = '';
  targets.forEach((t) => {
    const chip = document.createElement('span');
    chip.style.cssText = 'background:rgba(25, 158, 112, 0.2); border:1px solid #199e70; color:#199e70; padding:2px 6px; border-radius:6px; font-size:0.72rem; font-weight:600; display:inline-flex; align-items:center; gap:2px;';
    const isGroup = t.includes('@g.us');
    let label = isGroup ? `👥 Grupo (${t.split('@')[0].slice(-6)})` : `📱 +${t}`;
    if (t === '120363414573336812@g.us') label = '👥 Alertas Nebubu';
    chip.textContent = label;
    chips.appendChild(chip);
  });
}

$('cfgWspTarget')?.addEventListener('input', actualizarPreviewDestinatarios);
$('cfgWspTarget')?.addEventListener('change', actualizarPreviewDestinatarios);

$('cfgWspTestBtn')?.addEventListener('click', async () => {
  const btn = $('cfgWspTestBtn');
  const resEl = $('cfgWspTestResult');
  const target = $('cfgWspTarget').value.trim();

  if (!target) {
    resEl.textContent = '⚠️ Ingresa primero al menos un número de teléfono o ID de grupo.';
    resEl.style.color = '#fbbf24';
    resEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Enviando prueba…';
  resEl.classList.add('hidden');

  const res = await probarConexionWhatsApp(target);
  btn.disabled = false;
  btn.textContent = '📲 Probar envío de WhatsApp';

  resEl.textContent = res.message;
  resEl.style.color = res.ok ? '#199e70' : '#ef4444';
  resEl.classList.remove('hidden');
});

$('btnEnviarInformeWspManual')?.addEventListener('click', async () => {
  const btn = $('btnEnviarInformeWspManual');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  const originalText = btn.innerHTML;
  btn.innerHTML = '<span>⏳</span> Enviando informe al grupo…';

  try {
    if (typeof enviarInformeDiarioManual === 'function') {
      enviarInformeDiarioManual(cache, { bebe, miRol });
      toast('¡Informe diario enviado al grupo de WhatsApp! ✓');

      // Marcar como enviado localmente para hoy
      const nowD = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const hoyK = `${nowD.getFullYear()}-${pad(nowD.getMonth() + 1)}-${pad(nowD.getDate())}`;
      let rawTs = {};
      try { rawTs = JSON.parse(localStorage.getItem('nebu_alert_timestamps') || '{}'); } catch {}
      rawTs.informe_diario = hoyK;
      try { localStorage.setItem('nebu_alert_timestamps', JSON.stringify(rawTs)); } catch {}

      if (currentTab === 'alertas') renderAlertas();
    }
  } catch (err) {
    toast(`Error al enviar informe: ${err.message}`, true);
  } finally {
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }, 2000);
  }
});

// ---------- Recarga de Datos y Auto-Refresh (cada 5 minutos) ----------
const AUTO_REFRESH_MS = 5 * 60 * 1000; // 5 minutos
let lastRefreshTime = Date.now();
let autoRefreshTimer = null;
let alertCheckInterval = null;
let bgWorker = null;
let realtimeChannel = null;

function hayModalAbierto() {
  return Boolean(document.querySelector('.modal:not(.hidden)'));
}

async function recargarDatos(mostrarAviso = false) {
  if (!appStarted || !bebe?.id) return;
  if (mostrarAviso) toast('Recargando…');
  try {
    const { data: b } = await db.from('bebes').select('*').eq('id', bebe.id).maybeSingle();
    if (b) {
      bebe = b;
      aplicarBebe();
    }
    await loadAll();
    sincronizarHorasActuales();
    if (typeof actualizarAlertasYBadge === 'function') {
      actualizarAlertasYBadge();
    }
    if (!hayModalAbierto()) {
      renderTab(currentTab);
    }
    lastRefreshTime = Date.now();
  } catch (err) {
    console.error('Error al actualizar datos:', err);
  }
}

function iniciarAutoRefresh() {
  detenerAutoRefresh();
  lastRefreshTime = Date.now();

  // 1. Pulso cada 60 segundos: mantiene inputs de fecha/hora sincronizados con la hora actual,
  //    supervisa alertas y actualiza contadores relativos / cuenta regresiva de vitaminas recurrentes
  alertCheckInterval = setInterval(async () => {
    if (appStarted && bebe?.id) {
      sincronizarHorasActuales();
      if (typeof actualizarAlertasYBadge === 'function') {
        await actualizarAlertasYBadge();
      }
      if (!hayModalAbierto() && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        if (currentTab === 'leche') renderLecheResumen();
        else if (currentTab === 'vitaminas') renderVitaminaTipos();
      }
    }
  }, 60 * 1000);

  // 2. Temporizador automático cada 5 minutos (300.000 ms) para actualización remota completa de la plataforma
  autoRefreshTimer = setInterval(() => {
    if (appStarted && bebe?.id) {
      recargarDatos(false);
    }
  }, AUTO_REFRESH_MS);

  // 3. Web Worker Heartbeat cada 5 minutos en segundo plano (evita suspensión en móviles/pestañas inactivas)
  try {
    const workerBlob = new Blob([
      `setInterval(function() { postMessage('tick'); }, ${AUTO_REFRESH_MS});`
    ], { type: 'application/javascript' });
    bgWorker = new Worker(URL.createObjectURL(workerBlob));
    bgWorker.onmessage = () => {
      if (appStarted && bebe?.id) {
        recargarDatos(false);
      }
    };
  } catch (e) {
    console.warn('Web Worker en segundo plano no disponible:', e);
  }

  // 4. Suscripción Supabase Realtime para sincronización instantánea adicional
  try {
    if (bebe?.id) {
      realtimeChannel = db
        .channel(`realtime_bebe_${bebe.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', filter: `bebe_id=eq.${bebe.id}` }, () => {
          recargarDatos(false);
        })
        .subscribe();
    }
  } catch (e) {
    console.warn('Supabase Realtime no disponible:', e);
  }
}

function detenerAutoRefresh() {
  if (alertCheckInterval) {
    clearInterval(alertCheckInterval);
    alertCheckInterval = null;
  }
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
  if (bgWorker) {
    bgWorker.terminate();
    bgWorker = null;
  }
  if (realtimeChannel) {
    db.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}

// Al regresar a la pestaña, desbloquear pantalla o enfocar la ventana:
// Sincronizar hora actual y recargar datos remotos de Supabase
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && appStarted && bebe?.id) {
    sincronizarHorasActuales();
    await recargarDatos(false);
  }
});

window.addEventListener('focus', async () => {
  if (appStarted && bebe?.id) {
    sincronizarHorasActuales();
    if (Date.now() - lastRefreshTime >= 20000) {
      await recargarDatos(false);
    }
  }
});

$('logoutBtn').addEventListener('click', () => db.auth.signOut());
$('reloadBtn').addEventListener('click', () => {
  setNowDefaults(true);
  recargarDatos(true);
});

// ---------- Temas y Paletas ----------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').textContent = theme === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('tema', theme);
  if (appStarted && currentTab === 'stats') {
    if (statsSubTab === 'crecimiento') renderChartsCrecimiento();
    else renderCharts();
  }
}
function applyPalette(pal) { document.documentElement.dataset.palette = pal; }

$('themeBtn').addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});

// ---------- Autenticación ----------
let modoRegistro = false;

function precargarCredenciales() {
  if (localStorage.getItem('recordar') !== '1') return;
  $('authRemember').checked = true;
  $('authEmail').value = localStorage.getItem('cred_email') || '';
  $('authPass').value = localStorage.getItem('cred_pass') || '';
}

function guardarCredenciales(email, password) {
  if ($('authRemember').checked) {
    localStorage.setItem('recordar', '1');
    localStorage.setItem('cred_email', email);
    localStorage.setItem('cred_pass', password);
  } else {
    localStorage.removeItem('recordar');
    localStorage.removeItem('cred_email');
    localStorage.removeItem('cred_pass');
  }
}

$('passToggle').addEventListener('click', () => {
  const input = $('authPass');
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  $('passToggle').textContent = visible ? '👁️' : '🙈';
});

$('authToggle').addEventListener('click', () => {
  modoRegistro = !modoRegistro;
  $('authTitle').textContent = modoRegistro ? 'Crear cuenta' : 'Iniciar sesión';
  $('authSubmit').textContent = modoRegistro ? 'Registrarme' : 'Entrar';
  $('authToggle').textContent = modoRegistro ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Regístrate';
  $('authError').classList.add('hidden');
});

$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('authEmail').value.trim();
  const password = $('authPass').value;
  $('authSubmit').disabled = true;
  $('authError').classList.add('hidden');
  try {
    if (modoRegistro) {
      const { data: autorizado, error: errWl } = await db.rpc('email_autorizado', { correo: email });
      if (errWl) throw errWl;
      if (!autorizado) throw new Error('Este correo no está autorizado para registrarse.');
      const redirectBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:')
        ? 'https://rektres.github.io/NebuApp-Privado/'
        : `${window.location.origin}${window.location.pathname}`;
      const { data, error } = await db.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: redirectBase },
      });
      if (error) throw error;
      if (!data.session) {
        $('authError').textContent = 'Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.';
        $('authError').classList.remove('hidden');
      }
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      guardarCredenciales(email, password);
    }
  } catch (err) {
    let msg = err.message;
    if (msg === 'Invalid login credentials') msg = 'Correo o contraseña incorrectos';
    else if (msg === 'Email not confirmed' || /email not confirmed/i.test(msg)) msg = 'Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada o pide al administrador confirmar tu cuenta.';
    else if (/database error/i.test(msg)) msg = 'Este correo no está autorizado para registrarse.';
    else if (esErrorPausaSupabase(err)) msg = MENSAJE_PAUSA_SUPABASE;
    $('authError').textContent = msg;
    $('authError').classList.remove('hidden');
  } finally {
    $('authSubmit').disabled = false;
  }
});

// Detectar si el usuario regresa desde un link de confirmación de correo con #error=access_denied / otp_expired
(function verificarHashConfirmacionAuth() {
  const hash = window.location.hash || '';
  if (hash.includes('error_code=otp_expired') || hash.includes('error=access_denied')) {
    try {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {}
    setTimeout(() => {
      const errEl = $('authError');
      if (errEl && !$('authScreen')?.classList.contains('hidden')) {
        errEl.textContent = 'ℹ️ Este enlace de confirmación ya fue utilizado o expiró. Si ya lo habías abierto antes, tu cuenta ya está confirmada: ingresa tu correo y contraseña y pulsa "Entrar".';
        errEl.classList.remove('hidden');
      }
    }, 350);
  }
})();

// ---------- Vinculación del Bebé ----------
const rolSeleccionado = () => document.querySelector('input[name="linkRol"]:checked')?.value || 'madre';

function mostrarLinkError(msg) {
  $('linkError').textContent = msg;
  $('linkError').classList.remove('hidden');
}

$('formCrearBebe').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  $('linkError').classList.add('hidden');
  try {
    const { data, error } = await db.rpc('crear_bebe', {
      p_nombre: $('nuevoNombre').value.trim(),
      p_rol: rolSeleccionado(),
    });
    if (error) { mostrarLinkError(error.message); return; }
    iniciarApp(data, rolSeleccionado());
    toast(`Código para vincular: ${data.codigo} (también está en ⚙️)`);
  } finally {
    if (btn) btn.disabled = false;
  }
});

$('formUnirse').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  $('linkError').classList.add('hidden');
  try {
    const codigo = $('codigoInput').value.trim();
    if (!codigo) { mostrarLinkError('Escribe el código del bebé'); return; }
    const { data, error } = await db.rpc('unirse_bebe', { p_codigo: codigo, p_rol: rolSeleccionado() });
    if (error) { mostrarLinkError(error.message); return; }
    iniciarApp(data, rolSeleccionado());
  } finally {
    if (btn) btn.disabled = false;
  }
});

$('linkLogout').addEventListener('click', () => db.auth.signOut());

// ---------- Entrada ----------
async function entrar(session) {
  usuario = session.user;
  $('authScreen').classList.add('hidden');
  const { data: miembro, error } = await db.from('miembros').select('*').eq('user_id', usuario.id).maybeSingle();
  if (error) { toast(`Error: ${error.message}`, true); return; }
  if (!miembro) {
    $('app').classList.add('hidden');
    $('linkScreen').classList.remove('hidden');
    return;
  }
  const { data: b, error: e2 } = await db.from('bebes').select('*').eq('id', miembro.bebe_id).maybeSingle();
  if (e2 || !b) { toast('No se pudo cargar el bebé', true); return; }
  iniciarApp(b, miembro.rol);
}

function iniciarApp(b, rol) {
  bebe = b;
  miRol = rol;
  $('linkScreen').classList.add('hidden');
  $('app').classList.remove('hidden');
  appStarted = true;
  aplicarBebe();
  setNowDefaults();
  activarTab(localStorage.getItem('tab') || 'stats');
  renderLecheResumen();
  iniciarAutoRefresh();
  loadAll().then(async () => {
    await asegurarVitaminasPredeterminadas();
    if (typeof actualizarAlertasYBadge === 'function') {
      actualizarAlertasYBadge();
    }
    renderTab(currentTab);
    if (!tieneTutorialInicialCompletado()) {
      iniciarTutorialInicialObligatorio(false);
    } else {
      verificarPopupsControlNinoSano();
    }
  });
}

function showAuth() {
  appStarted = false;
  detenerAutoRefresh();
  bebe = null; miRol = null; usuario = null;
  $('app').classList.add('hidden');
  $('linkScreen').classList.add('hidden');
  $('authScreen').classList.remove('hidden');
}

// ---------- Fondo Animado (Canvas) ----------
const bgCanvas = $('bgCanvas');
const bgCtx = bgCanvas.getContext('2d');
let bgTipo = localStorage.getItem('fondo') || 'none';
let bgPausado = localStorage.getItem('fondo_pausa') === '1';
let bgRaf = null, bgT = 0, estrellas = [], burbujas = [];

function bgResize() {
  bgCanvas.width = innerWidth * devicePixelRatio;
  bgCanvas.height = innerHeight * devicePixelRatio;
  bgCtx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}

function bgInitParticulas() {
  estrellas = Array.from({ length: 110 }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    r: 0.4 + Math.random() * 1.4, f: Math.random() * Math.PI * 2, v: 0.02 + Math.random() * 0.06,
  }));
  burbujas = Array.from({ length: 26 }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    r: 2 + Math.random() * 7, v: 0.15 + Math.random() * 0.5, f: Math.random() * Math.PI * 2,
  }));
}

function bgDibujar() {
  const oscuro = document.documentElement.dataset.theme !== 'light';
  const w = innerWidth, h = innerHeight;
  bgCtx.clearRect(0, 0, w, h);

  if (bgTipo === 'espacio') {
    for (const e of estrellas) {
      e.x += e.v; if (e.x > w) e.x = 0;
      const brillo = 0.55 + 0.45 * Math.sin(bgT * 1.5 + e.f);
      bgCtx.globalAlpha = (oscuro ? 0.9 : 0.5) * brillo;
      bgCtx.fillStyle = oscuro ? '#ffffff' : '#4a3aa7';
      bgCtx.beginPath(); bgCtx.arc(e.x, e.y, e.r, 0, 7); bgCtx.fill();
    }
    bgCtx.globalAlpha = 1;
  } else if (bgTipo === 'mar') {
    const colores = oscuro
      ? ['rgba(57,135,229,0.10)', 'rgba(25,158,112,0.08)', 'rgba(57,135,229,0.07)']
      : ['rgba(42,120,214,0.12)', 'rgba(14,138,95,0.09)', 'rgba(42,120,214,0.08)'];
    colores.forEach((c, i) => {
      bgCtx.fillStyle = c;
      bgCtx.beginPath();
      bgCtx.moveTo(0, h);
      const base = h * (0.55 + i * 0.13), amp = 14 + i * 8, fase = bgT * (0.5 + i * 0.25), lon = 0.008 - i * 0.002;
      for (let x = 0; x <= w; x += 8) bgCtx.lineTo(x, base + Math.sin(x * lon + fase) * amp);
      bgCtx.lineTo(w, h);
      bgCtx.closePath();
      bgCtx.fill();
    });
    for (const b of burbujas) {
      b.y -= b.v; b.x += Math.sin(bgT + b.f) * 0.3;
      if (b.y < -10) { b.y = h + 10; b.x = Math.random() * w; }
      bgCtx.globalAlpha = oscuro ? 0.18 : 0.25;
      bgCtx.strokeStyle = oscuro ? '#9ec5f4' : '#2a78d6';
      bgCtx.lineWidth = 1.2;
      bgCtx.beginPath(); bgCtx.arc(b.x, b.y, b.r, 0, 7); bgCtx.stroke();
    }
    bgCtx.globalAlpha = 1;
  }
}

function bgLoop() {
  bgT += 0.016;
  bgDibujar();
  bgRaf = requestAnimationFrame(bgLoop);
}

function aplicarFondo() {
  cancelAnimationFrame(bgRaf); bgRaf = null;
  if (bgTipo === 'none') {
    bgCtx.clearRect(0, 0, innerWidth, innerHeight);
  } else {
    if (!estrellas.length) bgInitParticulas();
    if (bgPausado) bgDibujar();
    else bgLoop();
  }
  document.querySelectorAll('.bg-opt').forEach((b) => b.classList.toggle('selected', b.dataset.bg === bgTipo));
  $('bgPauseBtn').textContent = bgPausado ? '▶️' : '⏸️';
}

window.addEventListener('resize', () => { bgResize(); if (bgTipo !== 'none' && !bgRaf) bgDibujar(); });

$('bgRow').addEventListener('click', (e) => {
  const opt = e.target.closest('.bg-opt');
  if (!opt) return;
  bgTipo = opt.dataset.bg;
  localStorage.setItem('fondo', bgTipo);
  aplicarFondo();
});

$('bgPauseBtn').addEventListener('click', () => {
  bgPausado = !bgPausado;
  localStorage.setItem('fondo_pausa', bgPausado ? '1' : '0');
  aplicarFondo();
});

// ---------- Tutoriales Interactivos en Todos los Módulos (Shepherd.js) ----------
let shepherdTourActivo = null;

const TUTORIALES_MODULOS = {
  stats: {
    nombre: '📊 Estadísticas y Curvas MINSAL (Módulo Base)',
    pasos: [
      {
        titulo: '📊 Submódulos de Estadísticas (Módulo Base 1/6)',
        texto: 'Aquí puedes alternar entre los gráficos de <strong>📊 Rutina Diaria</strong> (Leche, Pañales y Sueño) y las <strong>📈 Curvas de Crecimiento Infantil (MINSAL / OMS)</strong> alimentadas desde el módulo base <strong>👶 Info</strong>.',
        selector: '.stats-subtabs-card',
        posicion: 'bottom',
        preparar: () => cambiarSubTabStats('rutina'),
      },
      {
        titulo: '🗓️ Rango de Tiempo y Zoom',
        texto: 'Filtra tus estadísticas por <strong>1 día, 7 días, 14 días o 1 mes</strong>. Además, puedes pellizcar o usar la rueda del mouse sobre cualquier gráfico para hacer zoom.',
        selector: '#statsPanelRutina .seg-card',
        posicion: 'bottom',
        preparar: () => cambiarSubTabStats('rutina'),
      },
      {
        titulo: '📈 Gráficos Interactivos de Rutina',
        texto: 'Visualiza el historial de <strong>Leche (ml), Pañales y Sueño (horas)</strong>. Usa los botones <strong>📊 / 📈</strong> para cambiar entre barras y líneas, o <strong>⟲</strong> para restablecer el zoom.',
        selector: '#statsPanelRutina .chart-card',
        posicion: 'top',
        preparar: () => cambiarSubTabStats('rutina'),
      },
      {
        titulo: '🩺 Curvas de Crecimiento (MINSAL / OMS)',
        texto: 'En esta segunda subpestaña se grafican los indicadores oficiales del <strong>Ministerio de Salud (0 a 24 meses)</strong> a partir de cada <strong>Control de Niño Sano</strong> registrado en el módulo base <strong>👶 Info</strong>.',
        selector: '#statsTabCrecimientoBtn',
        posicion: 'bottom',
        preparar: () => cambiarSubTabStats('crecimiento'),
      },
      {
        titulo: '⚖️ Diagnóstico Nutricional, Estatural y Cefálico',
        texto: 'Calcula automáticamente el <strong>Estado Nutricional (P/E o P/T)</strong>, la <strong>Calificación Estatural (T/E)</strong> y el <strong>Perímetro Cefálico (PCe/E)</strong> según el último control registrado (con soporte para hasta 2 decimales con coma).',
        selector: '#crecimientoDiagnosticoWrap',
        posicion: 'bottom',
        preparar: () => cambiarSubTabStats('crecimiento'),
      },
      {
        titulo: '🔍 Filtros por Indicador y Sexo Biológico',
        texto: 'Filtra una curva específica (<strong>P/E, T/E, PCe/E, P/T</strong>) o alterna entre los patrones oficiales de <strong>👦 Niño</strong> y <strong>👧 Niña</strong> sincronizados con <strong>👶 Info</strong>.',
        selector: '#crecimientoIndTabs',
        posicion: 'bottom',
        preparar: () => cambiarSubTabStats('crecimiento'),
      },
      {
        titulo: '📐 Carriles de Desviación Estándar (-2 DE a +2 DE)',
        texto: 'La línea verde indica la <strong>Mediana (0 DE)</strong>, las ámbar <strong>±1 DE</strong>, las rojas <strong>±2 DE</strong> y la línea celeste (<strong>★</strong>) traza la evolución real de tu bebé en cada Control de Niño Sano.',
        selector: '#cardChartCrecPE',
        posicion: 'top',
        preparar: () => cambiarSubTabStats('crecimiento'),
      },
    ],
  },
  alertas: {
    nombre: '🚨 Monitor de Alertas y WhatsApp (Módulo Avanzado)',
    pasos: [
      {
        titulo: '🚨 Estado Global de Rutinas',
        texto: 'Este módulo avanzado cruza en tiempo real los registros de los módulos base (<strong>Leche, Pañales, Sueño</strong>) y <strong>Vitaminas</strong> para indicar si todo está al día (<strong>🟢 Todo al día</strong>) o si alguna regla requiere atención.',
        selector: '#alertasBadgeGlobal',
        posicion: 'bottom',
      },
      {
        titulo: '🍼 Regla de Alimentación',
        texto: 'Monitorea el tiempo desde la última toma de leche: alerta tras <strong>04:00 hrs despierto</strong> (o más de 8 hrs si está durmiendo).',
        selector: '#cardAlertaHambre',
        posicion: 'bottom',
      },
      {
        titulo: '💊 Alertas de Hierro, B12 y Vitaminas',
        texto: 'Supervisa automáticamente los horarios clave de suplementación: <strong>Hierro (08:00 am)</strong>, <strong>Vitamina B12 (17:30 pm)</strong> y <strong>Vitaminas (20:15 pm)</strong>.',
        selector: '#cardAlertaHierro',
        posicion: 'bottom',
      },
      {
        titulo: '😴 Ventana de Sueño y Cambio de Pañal',
        texto: 'Verifica que la ventana de vigilia no supere las <strong>02:00 hrs despierto</strong>, el cambio de pañal las <strong>4 hrs</strong> y las deposiciones los <strong>3 días</strong>.',
        selector: '#cardAlertaSueno',
        posicion: 'top',
      },
      {
        titulo: '📊 Informe Diario Automático (23:00 hrs)',
        texto: 'Consulta la comparativa en vivo respecto al día anterior o pulsa <strong>🚀 Enviar informe diario</strong> para despachar el resumen al grupo de WhatsApp al instante.',
        selector: '#cardInformeDiario',
        posicion: 'top',
      },
    ],
  },
  leche: {
    nombre: '🍼 Tomas de Leche y Fórmula (Módulo Base)',
    pasos: [
      {
        titulo: '⏱️ Tiempo desde la Última Toma (Módulo Base 2/6)',
        texto: 'Visualiza al instante cuánto tiempo ha transcurrido desde la última toma de leche y cuántos mililitros tomó.',
        selector: '#tab-leche .dash-grid',
        posicion: 'bottom',
      },
      {
        titulo: '🎯 Meta Diaria de Leche',
        texto: 'Monitorea los mililitros acumulados hoy frente a tu <strong>Objetivo diario (ml)</strong> con barra de progreso dinámica.',
        selector: '#tab-leche .goal-card',
        posicion: 'bottom',
      },
      {
        titulo: '➕ Registrar Nueva Toma',
        texto: 'Ingresa los <strong>ml</strong> de la toma, ajusta la fecha/hora si fue antes o pulsa <strong>🕒 Registrar ahora</strong> para actualizar la hora actual y alimentar los gráficos de <strong>📊 Stats</strong>.',
        selector: '#formLeche',
        posicion: 'top',
      },
      {
        titulo: '📋 Historial Agrupado por Día y Semana',
        texto: 'Explora todas las tomas organizadas por día, semana y mes. Puedes editar (<strong>✏️</strong>) o eliminar (<strong>🗑</strong>) cualquier registro.',
        selector: '#tablaLeche',
        posicion: 'top',
      },
    ],
  },
  comidas: {
    nombre: '🍽️ Alimentación Complementaria (Módulo Base)',
    pasos: [
      {
        titulo: '🗓️ Ciclo Semanal Editable (Módulo Base 4/6)',
        texto: 'Ajusta con <strong>− / ＋</strong> o escribe directamente el número de <strong>Semana</strong> en el que vas, además de consultar cuántos alimentos ha probado tu bebé.',
        selector: '#tab-comidas .semana-edit-card',
        posicion: 'bottom',
      },
      {
        titulo: '🌾 Simbología Nutricional y Alérgenos',
        texto: 'Cada alimento indica con iconos al final de su nombre si es alto en <strong>fibra (🌾)</strong>, <strong>calcio (🦷)</strong>, <strong>hierro (🌿)</strong> o si es un <strong>alérgeno común (❗)</strong>.',
        selector: '.comida-leyenda-badges',
        posicion: 'bottom',
      },
      {
        titulo: '🔍 Buscador Rápido con Lupa',
        texto: 'Busca cualquier ingrediente por nombre para agregarlo o quitarlo inmediatamente del plato del día sin restricción de cantidad por categoría.',
        selector: '.plato-busqueda-rapida-box',
        posicion: 'bottom',
      },
      {
        titulo: '🥗 Plato Dinámico de 5 Grupos (Modal por Categoría)',
        texto: 'Toca cada categoría (<strong>Verdura, Fruta, Proteína, Grasa, Cereal/Tubérculo</strong>) para abrir un <strong>modal con todas sus opciones</strong> y elegir uno o varios ingredientes. En cada alimento agregado puedes pulsar <strong>＋ Nuevo</strong> (<strong>✨ Nuevo ✓</strong>) para marcar si fue nuevo en ese plato.',
        selector: '#platoVisualSlots',
        posicion: 'top',
      },
      {
        titulo: '🧂 Aliños y Hierbas Opcionales',
        texto: 'Agrega opcionalmente hierbas o especias suaves (orégano, comino, canela, albahaca, ajo, etc.) según tu preferencia en cada plato.',
        selector: '.alinos-opcionales-box',
        posicion: 'top',
      },
      {
        titulo: '👁️ Historial de Platos, Edición y Alergias',
        texto: 'En cada plato guardado puedes tocar <strong>✏️ Editar</strong> para cambiar sus ingredientes o <strong>👁️ Ver</strong> para abrir su ficha y registrar si algún alimento provocó <strong>reacción alérgica</strong> (sincronizado con <strong>👶 Info</strong>).',
        selector: '#tablaComidas',
        posicion: 'top',
      },
      {
        titulo: '🧺 Lista Maestra de 144 Alimentos',
        texto: 'Consulta todo el catálogo con iconos referenciales de tamaño uniforme, filtra por grupo o con la lupa, marca alimentos ya probados o agrega alimentos personalizados.',
        selector: '#comidaCatalogoGrid',
        posicion: 'top',
      },
    ],
  },
  vitaminas: {
    nombre: '💊 Vitaminas y Medicamentos (Módulo Adicional)',
    pasos: [
      {
        titulo: '✅ Checklist Diario y Tomas Recurrentes',
        texto: 'Marca con un toque las vitaminas diarias o medicamentos <strong>🔁 Recurrentes</strong>. En los recurrentes, al registrar una toma la tarjeta avanza automáticamente a la siguiente toma según las horas configuradas.',
        selector: '#vitTipoHoy',
        posicion: 'bottom',
      },
      {
        titulo: '🧪 Unidades, Hora Sugerida y Opción Recurrente',
        texto: 'Agrega nuevas vitaminas o medicamentos configurando <strong>cantidad</strong>, <strong>unidad de medida</strong>, <strong>hora sugerida</strong> y el checkbox <strong>🔁 Recurrente</strong> (ej. 1 dosis cada 8 horas por 5 días).',
        selector: '#formVitaminaTipo',
        posicion: 'top',
      },
      {
        titulo: '📋 Lista Editable sin Mover la Pantalla',
        texto: 'Consulta todas tus vitaminas y medicamentos activos y pulsa <strong>✏️</strong> para editar su nombre, dosis o programación recurrente en un modal fijo.',
        selector: '#cardVitTipoLista',
        posicion: 'top',
      },
      {
        titulo: '📖 Historial Detallado por Vitamina',
        texto: 'Revisa todas las tomas registradas (diarias y cada toma individual recurrente) con su unidad correspondiente y botones de edición.',
        selector: '#tablaVitaminaTipos',
        posicion: 'top',
      },
    ],
  },
  panales: {
    nombre: '🧷 Pañales y Escala de Bristol (Módulo Base)',
    pasos: [
      {
        titulo: '⏱️ Tiempo desde el Último Cambio y Feca (Módulo Base 3/6)',
        texto: 'Monitorea cuánto tiempo lleva con el pañal actual y cuándo fue su última deposición (<strong>💩</strong>).',
        selector: '#tab-panales .dash-grid',
        posicion: 'bottom',
      },
      {
        titulo: '🧷 Tipo de Cambio (Heces y Orina)',
        texto: 'Selecciona si el cambio de pañal corresponde a <strong>💩 Heces</strong>, <strong>💧 Orina</strong> o ambos.',
        selector: '#formPanales .check-row',
        posicion: 'bottom',
      },
      {
        titulo: '💩 Escala de Bristol Pediátrica (1 al 7)',
        texto: 'Al marcar <strong>💩 Heces</strong>, se despliega la Escala de Bristol Pediátrica con sus 7 tipos visuales. Al elegir uno, verás la leyenda con el <strong>diagnóstico del estado de las heces</strong> y un <strong>tip práctico</strong> para mejorar.',
        selector: '#formPanales',
        posicion: 'top',
      },
      {
        titulo: '📋 Historial de Cambios de Pañal',
        texto: 'Consulta todos los cambios agrupados por día junto con la insignia del tipo de Bristol registrado.',
        selector: '#tablaPanales',
        posicion: 'top',
      },
    ],
  },
  sueno: {
    nombre: '😴 Descanso y Siestas (Módulo Base)',
    pasos: [
      {
        titulo: '🌅 Ventana de Vigilia y Último Sueño (Módulo Base 5/6)',
        texto: 'Observa cuánto tiempo lleva despierto (o durmiendo actualmente) y el resumen de su último tramo de sueño.',
        selector: '#tab-sueno .dash-grid',
        posicion: 'bottom',
      },
      {
        titulo: '😴 Siesta en Vivo en Un Toque',
        texto: 'Pulsa <strong>😴 Se durmió ahora</strong> cuando tu bebé inicie una siesta; el contador quedará activo en vivo hasta que toques <strong>🌅 Despertó</strong>.',
        selector: '#siestaCard',
        posicion: 'bottom',
      },
      {
        titulo: '🌙 Registro Manual y Cruce de Medianoche',
        texto: 'Agrega sueños anteriores indicando hora de inicio y fin. Si el sueño cruza las <strong>00:00 hrs</strong>, la app reparte automáticamente las horas de cada día para los gráficos de <strong>📊 Stats</strong>.',
        selector: '#formSueno',
        posicion: 'top',
      },
      {
        titulo: '📋 Historial de Horas de Sueño',
        texto: 'Revisa todos los sueños registrados y el subtotal de horas dormidas en cada jornada.',
        selector: '#tablaSueno',
        posicion: 'top',
      },
    ],
  },
  info: {
    nombre: '👶 Info: Ficha Clínica y Controles MINSAL (Módulo Base)',
    pasos: [
      {
        titulo: '📸 Fotografía y Resumen Clínico (Módulo Base 6/6)',
        texto: '<strong>👶 Info</strong> forma parte de los <strong>6 módulos base</strong> de NebuApp. Aquí actualizas la foto de perfil de tu bebé y consultas de un vistazo su edad exacta, peso actual, talla y grupo sanguíneo.',
        selector: '#tab-info .photo-row',
        posicion: 'bottom',
      },
      {
        titulo: '🔒 Datos del Bebé, Fecha Fija y Decimales con Coma',
        texto: 'Configura nombre, <strong>Sexo biológico</strong> (para las curvas MINSAL de <strong>📊 Stats</strong>) y <strong>Grupo sanguíneo</strong>. La <strong>Fecha de nacimiento</strong> queda fija una vez establecida, y el <strong>Peso/Talla</strong> muestran hasta 2 decimales con coma (ej: <strong>7,3 kg</strong> o <strong>65,1 cm</strong>) actualizados por Control de Niño Sano.',
        selector: '#formInfo',
        posicion: 'top',
      },
      {
        titulo: '🚨 Alergias Alimentarias por Categoría',
        texto: 'En la ficha clínica solo se muestran los iconos SVG de los alimentos a los cuales tu bebé es alérgico. Pulsa <strong>＋ Escoger alimentos alérgicos</strong> para abrir el selector con lupa separado en las 6 categorías de alimentos.',
        selector: '#infoAlergiasIconos',
        posicion: 'top',
      },
      {
        titulo: '🩺 Controles de Niño Sano (Salud Pública MINSAL)',
        texto: 'Registra cada control oficial (<strong>10 días, 15 días, 1 mes, 2 meses, ..., 24 meses</strong>) con Peso, Talla, Perímetro Encefálico (con hasta 2 decimales separados por coma) y hasta 1000 caracteres de Observaciones. Estos datos alimentan automáticamente las curvas de crecimiento en <strong>📊 Stats</strong>.',
        selector: '#cardControlesNinoSano',
        posicion: 'top',
      },
      {
        titulo: '🗓️ Avisos Automáticos (5 días antes y 1h después)',
        texto: 'La app te mostrará un pop-up <strong>5 días antes</strong> del próximo control para agendar la fecha/hora de la cita, y otro pop-up <strong>1 hora después</strong> del control para registrar las mediciones entregadas.',
        selector: '#infoProximoControlBanner',
        posicion: 'top',
      },
      {
        titulo: '👩👨 Fichas de Madre, Padre y FAQ',
        texto: 'Consulta o edita los datos de contacto de ambos padres (nombre, teléfono, correo y grupo sanguíneo) y resuelve dudas rápidas en las Preguntas Frecuentes.',
        selector: '#verMadreBtn',
        posicion: 'top',
      },
    ],
  },
  bitacora: {
    nombre: '📖 Bitácora del Bebé (Módulo Adicional)',
    pasos: [
      {
        titulo: '✍️ Registrar Hitos y Anotaciones',
        texto: 'Guarda momentos especiales del desarrollo (primera sonrisa, primeros pasos, visitas médicas o notas) con título, fecha y hasta 1000 caracteres.',
        selector: '#formBitacora',
        posicion: 'bottom',
      },
      {
        titulo: '📚 Historial Cronológico de la Bitácora',
        texto: 'Revisa todas tus anotaciones agrupadas por fecha con opciones para editar o eliminar cuando lo necesites.',
        selector: '#bitLista',
        posicion: 'top',
      },
    ],
  },
  juegos: {
    nombre: '🧸 Juegos y Estimulación (Módulo Adicional)',
    pasos: [
      {
        titulo: '🧸 Actividad de Estimulación Temprana',
        texto: 'Ingresa el nombre del juego o ejercicio de estimulación realizado con tu bebé.',
        selector: '#juegoNombre',
        posicion: 'bottom',
      },
      {
        titulo: '⏱️ Cronómetro de Sesión en Vivo',
        texto: 'Inicia o pausa el temporizador mientras juegan; el tiempo queda guardado automáticamente incluso si cambias de módulo.',
        selector: '.crono-row',
        posicion: 'bottom',
      },
      {
        titulo: '📷 Álbum de Fotos y Observaciones',
        texto: 'Adjunta fotografías de la sesión y escribe observaciones sobre sus avances psicomotores.',
        selector: '#juegoFotoBtn',
        posicion: 'top',
      },
      {
        titulo: '🗂️ Historial de Juegos',
        texto: 'Consulta las sesiones previas con su duración, notas y galería fotográfica.',
        selector: '#juegoLista',
        posicion: 'top',
      },
    ],
  },
  configuracion: {
    nombre: '⚙️ Configuración y Módulos',
    pasos: [
      {
        titulo: '🎓 Tutorial Inicial de los 6 Módulos Base',
        texto: 'Puedes pulsar <strong>🎓 Tutorial Inicial</strong> en cualquier momento para volver a realizar el recorrido guiado por los <strong>6 módulos base</strong> (<strong>Stats, Leche, Pañales, Comidas, Sueño e Info</strong>).',
        selector: '#btnRepetirTutorialInicial',
        posicion: 'bottom',
      },
      {
        titulo: '🔑 Código de Vinculación Familiar',
        texto: 'Copia o envía por WhatsApp este código único de 6 caracteres para que el otro padre o madre se vincule al mismo bebé.',
        selector: '#settingsModal .codigo-box',
        posicion: 'bottom',
      },
      {
        titulo: '🎨 Tema, Fondo Animado y Paleta de Color',
        texto: 'Elige entre 5 paletas cromáticas (Celeste, Rosa, Verde, Lila, Ámbar) y fondos animados relajantes (Mar o Espacio).',
        selector: '#swatchRow',
        posicion: 'top',
      },
      {
        titulo: '☑️ Visibilidad y Orden de Módulos (6 Base + Adicionales)',
        texto: 'Los <strong>6 módulos base</strong> (<strong>📊 Stats, 🍼 Leche, 🧷 Pañales, 🍽️ Comidas, 😴 Sueño y 👶 Info</strong>) están habilitados por defecto. Marca o desmarca qué módulos mostrar y usa <strong>▲ / ▼</strong> para elegir los 4 accesos principales de la barra inferior.',
        selector: '#ordenTabsUI',
        posicion: 'top',
      },
      {
        titulo: '💾 Guardar Preferencias',
        texto: 'Pulsa <strong>Guardar</strong> para sincronizar todos los cambios de configuración.',
        selector: '#cfgGuardar',
        posicion: 'top',
      },
    ],
  },
};

function iniciarTutorialModulo(modKey) {
  if (typeof window.Shepherd === 'undefined') {
    toast('Cargando librería de tutorial Shepherd.js…', true);
    return;
  }

  if (shepherdTourActivo) {
    try { shepherdTourActivo.cancel(); } catch {}
    shepherdTourActivo = null;
  }

  let clave = modKey;
  if (!clave) {
    const settingsAbierto = !$('settingsModal')?.classList.contains('hidden');
    clave = settingsAbierto ? 'configuracion' : (currentTab || 'stats');
  }

  // Si se pide tutorial de un tab de navegación y no estamos en él, activarlo primero
  if (clave !== 'configuracion' && TABS[clave] && currentTab !== clave) {
    activarTab(clave);
  }

  const config = TUTORIALES_MODULOS[clave] || TUTORIALES_MODULOS.stats;
  const pasosDef = config.pasos || [];
  if (!pasosDef.length) return;

  const tour = new window.Shepherd.Tour({
    useModalOverlay: true,
    defaultStepOptions: {
      cancelIcon: { enabled: true, label: 'Cerrar tutorial' },
      scrollTo: { behavior: 'smooth', block: 'center' },
      modalOverlayOpeningPadding: 6,
      modalOverlayOpeningRadius: 14,
    },
  });

  // Determinar cuál es el siguiente módulo visible para ofrecer salto directo al finalizar
  const tabsVisibles = leerVisibilidadTabs();
  const idxActual = tabsVisibles.indexOf(clave);
  const sigModKey = (clave !== 'configuracion' && idxActual >= 0 && tabsVisibles.length > 1)
    ? tabsVisibles[(idxActual + 1) % tabsVisibles.length]
    : null;

  pasosDef.forEach((p, idx) => {
    const esPrimero = idx === 0;
    const esUltimo = idx === pasosDef.length - 1;
    const botones = [];

    if (esPrimero) {
      botones.push({
        text: 'Cerrar',
        classes: 'shepherd-button-secondary',
        action: () => tour.cancel(),
      });
    } else {
      botones.push({
        text: '← Anterior',
        classes: 'shepherd-button-secondary',
        action: () => tour.back(),
      });
    }

    if (!esUltimo) {
      botones.push({
        text: 'Siguiente ➔',
        action: () => tour.next(),
      });
    } else {
      if (sigModKey && TABS[sigModKey]) {
        botones.push({
          text: `Ir a ${TABS[sigModKey].icon} ${TABS[sigModKey].label} ➔`,
          classes: 'shepherd-button-secondary',
          action: () => {
            tour.complete();
            setTimeout(() => iniciarTutorialModulo(sigModKey), 180);
          },
        });
      }
      botones.push({
        text: '¡Entendido! ✓',
        action: () => tour.complete(),
      });
    }

    tour.addStep({
      id: `${clave}-step-${idx + 1}`,
      title: p.titulo,
      text: `
        <div class="shepherd-step-meta">🎓 ${escapeHtml(config.nombre)} · Paso ${idx + 1} de ${pasosDef.length}</div>
        <p>${p.texto}</p>
      `,
      attachTo: {
        element: () => {
          const el = document.querySelector(p.selector);
          return (el && !el.closest('.hidden')) ? el : null;
        },
        on: p.posicion || 'bottom',
      },
      beforeShowPromise: () => new Promise((resolve) => {
        if (typeof p.preparar === 'function') {
          try { p.preparar(); } catch {}
        }
        setTimeout(resolve, 80);
      }),
      buttons: botones,
    });
  });

  const limpiarEstadoTour = () => {
    if (shepherdTourActivo === tour) shepherdTourActivo = null;
  };
  tour.on('complete', limpiarEstadoTour);
  tour.on('cancel', limpiarEstadoTour);

  shepherdTourActivo = tour;
  tour.start();
}

$('tutorialBtn')?.addEventListener('click', () => {
  if (shepherdTourObligatorioEnCurso) {
    toast('Completa primero el tutorial inicial obligatorio en curso', true);
    return;
  }
  const settingsAbierto = !$('settingsModal')?.classList.contains('hidden');
  iniciarTutorialModulo(settingsAbierto ? 'configuracion' : (currentTab || 'stats'));
});

document.addEventListener('click', (e) => {
  const btnTut = e.target.closest('[data-tutorial-mod]');
  if (!btnTut) return;
  if (shepherdTourObligatorioEnCurso) {
    toast('Completa primero el tutorial inicial obligatorio en curso', true);
    return;
  }
  iniciarTutorialModulo(btnTut.dataset.tutorialMod);
});

// ---------- Tutorial Inicial Obligatorio para Nuevos Usuarios (Solo Módulos Base) ----------
let shepherdTourObligatorioEnCurso = false;

function claveTutorialInicialUsuario() {
  const uid = usuario?.id || bebe?.id || 'default';
  return `nebu_tutorial_inicial_v1_${uid}`;
}

function tieneTutorialInicialCompletado() {
  try {
    if (localStorage.getItem(claveTutorialInicialUsuario()) === '1') return true;
  } catch {}
  const uid = String(usuario?.id || 'default');
  if (bebe?.whatsapp_config?.tutorial_inicial_completado?.[uid] === true) {
    try { localStorage.setItem(claveTutorialInicialUsuario(), '1'); } catch {}
    return true;
  }
  return false;
}

async function marcarTutorialInicialCompletado() {
  try {
    localStorage.setItem(claveTutorialInicialUsuario(), '1');
  } catch {}
  if (bebe?.id && usuario?.id) {
    try {
      const uid = String(usuario.id);
      const prevCfg = (bebe.whatsapp_config && typeof bebe.whatsapp_config === 'object') ? bebe.whatsapp_config : {};
      const prevMap = (prevCfg.tutorial_inicial_completado && typeof prevCfg.tutorial_inicial_completado === 'object')
        ? prevCfg.tutorial_inicial_completado
        : {};
      const nextCfg = {
        ...prevCfg,
        tutorial_inicial_completado: { ...prevMap, [uid]: true },
      };
      bebe.whatsapp_config = nextCfg;
      await db.from('bebes').update({ whatsapp_config: nextCfg }).eq('id', bebe.id);
    } catch {}
  }
}

const PASOS_TUTORIAL_INICIAL_BASE = [
  {
    modulo: 'stats',
    modLabel: '1. 📊 Stats (Módulo Base)',
    titulo: '👋 ¡Bienvenido/a! 1/6 · Panel de Estadísticas y Curvas MINSAL',
    texto: 'Este recorrido inicial es <strong>obligatorio para nuevos usuarios</strong> y te mostrará los <strong>6 módulos base disponibles</strong> (<strong>Stats, Leche, Pañales, Comidas, Sueño e Info</strong>).<br><br>En <strong>📊 Stats</strong> verás el resumen gráfico de las rutinas diarias de tu bebé (Leche, Pañales y Sueño) filtrables por 1 día, 7 días, 14 días o 1 mes, además de la subpestaña de <strong>📈 Curvas de Crecimiento Infantil (MINSAL / OMS)</strong>.',
    selector: '#statsPanelRutina .seg-card',
    posicion: 'bottom',
    preparar: () => {
      $('settingsModal')?.classList.add('hidden');
      activarTab('stats');
      cambiarSubTabStats('rutina');
    },
  },
  {
    modulo: 'leche',
    modLabel: '2. 🍼 Leche (Módulo Base)',
    titulo: '🍼 2/6 · Tomas de Leche y Meta Diaria',
    texto: 'En el módulo <strong>🍼 Leche</strong> puedes registrar cada toma en mililitros (<strong>ml</strong>), ver cuánto tiempo pasó desde la última toma, seguir el progreso de tu meta diaria y consultar el historial completo de tomas.',
    selector: '#formLeche',
    posicion: 'top',
    preparar: () => {
      activarTab('leche');
    },
  },
  {
    modulo: 'panales',
    modLabel: '3. 🧷 Pañales (Módulo Base)',
    titulo: '🧷 3/6 · Cambios de Pañal y Escala de Bristol',
    texto: 'En <strong>🧷 Pañales</strong> registras cada cambio marcando <strong>💧 Orina</strong> y/o <strong>💩 Heces</strong>. Al marcar Heces se despliega la <strong>Escala de Bristol Pediátrica (tipos 1 al 7)</strong> con diagnóstico del estado digestivo y consejos prácticos.',
    selector: '#formPanales',
    posicion: 'top',
    preparar: () => {
      activarTab('panales');
    },
  },
  {
    modulo: 'comidas',
    modLabel: '4. 🍽️ Comidas (Módulo Base)',
    titulo: '🍽️ 4/6 · Plato Dinámico de Alimentación',
    texto: 'En <strong>🍽️ Comidas</strong> armas el plato diario combinando los <strong>5 grupos de alimentos</strong> (Verdura, Fruta, Proteína, Grasa y Cereal/Tubérculo) más aliños opcionales, usas la lupa de búsqueda rápida, marcas ingredientes con <strong>＋ Nuevo</strong> y registras posibles alergias.',
    selector: '#platoVisualSlots',
    posicion: 'top',
    preparar: () => {
      activarTab('comidas');
    },
  },
  {
    modulo: 'sueno',
    modLabel: '5. 😴 Sueño (Módulo Base)',
    titulo: '😴 5/6 · Descanso y Siestas en Vivo',
    texto: 'En <strong>😴 Sueño</strong> controlas cuánto tiempo lleva despierto tu bebé, inicias o detienes una siesta en vivo con un toque (<strong>😴 Se durmió ahora / 🌅 Despertó</strong>) o registras sueños manuales con reparto automático al cruzar medianoche.',
    selector: '#siestaCard',
    posicion: 'bottom',
    preparar: () => {
      activarTab('sueno');
    },
  },
  {
    modulo: 'info',
    modLabel: '6. 👶 Info (Módulo Base)',
    titulo: '👶 6/6 · Ficha Clínica, Alergias y Controles de Niño Sano',
    texto: 'Finalmente, en <strong>👶 Info</strong> gestionas la ficha clínica del bebé: foto, sexo biológico (para curvas MINSAL), fecha de nacimiento fija, selector de <strong>alergias alimentarias por categoría</strong> y el registro de cada <strong>Control de Niño Sano</strong> (Peso, Talla y Perímetro Cefálico con hasta 2 decimales separados por coma, ej: <strong>7,3 kg</strong> o <strong>65,1 cm</strong>, y avisos automáticos 5 días antes y 1h después).',
    selector: '#cardControlesNinoSano',
    posicion: 'top',
    preparar: () => {
      activarTab('info');
    },
  },
];

function iniciarTutorialInicialObligatorio(forzar = false) {
  if (typeof window.Shepherd === 'undefined') {
    toast('Cargando tutorial inicial…', true);
    return;
  }
  if (!forzar && tieneTutorialInicialCompletado()) return;

  if (shepherdTourActivo) {
    try { shepherdTourActivo.cancel(); } catch {}
    shepherdTourActivo = null;
  }

  $('settingsModal')?.classList.add('hidden');
  shepherdTourObligatorioEnCurso = true;

  const tour = new window.Shepherd.Tour({
    useModalOverlay: true,
    exitOnEsc: false,
    keyboardNavigation: true,
    defaultStepOptions: {
      cancelIcon: { enabled: false },
      scrollTo: { behavior: 'smooth', block: 'center' },
      modalOverlayOpeningPadding: 6,
      modalOverlayOpeningRadius: 14,
      canClickTarget: false,
    },
  });

  const total = PASOS_TUTORIAL_INICIAL_BASE.length;

  PASOS_TUTORIAL_INICIAL_BASE.forEach((p, idx) => {
    const esPrimero = idx === 0;
    const esUltimo = idx === total - 1;
    const botones = [];

    if (!esPrimero) {
      botones.push({
        text: '← Anterior',
        classes: 'shepherd-button-secondary',
        action: () => tour.back(),
      });
    }

    if (!esUltimo) {
      botones.push({
        text: esPrimero ? 'Comenzar recorrido obligatorio ➔' : 'Siguiente módulo base ➔',
        action: () => tour.next(),
      });
    } else {
      botones.push({
        text: '¡Finalizar tutorial obligatorio! ✓',
        action: async () => {
          shepherdTourObligatorioEnCurso = false;
          await marcarTutorialInicialCompletado();
          tour.complete();
          activarTab('stats');
          toast('🎓 ¡Tutorial inicial completado! Ya puedes utilizar NebuApp.');
          verificarPopupsControlNinoSano();
        },
      });
    }

    tour.addStep({
      id: `onboarding-base-step-${idx + 1}`,
      title: p.titulo,
      text: `
        <div class="shepherd-step-meta obligatorio">🔒 Tutorial Inicial Obligatorio · ${escapeHtml(p.modLabel)} · Paso ${idx + 1} de ${total}</div>
        <p>${p.texto}</p>
      `,
      attachTo: {
        element: () => {
          const el = document.querySelector(p.selector);
          return (el && !el.closest('.hidden')) ? el : null;
        },
        on: p.posicion || 'bottom',
      },
      beforeShowPromise: () => new Promise((resolve) => {
        if (typeof p.preparar === 'function') {
          try { p.preparar(); } catch {}
        }
        setTimeout(resolve, 110);
      }),
      buttons: botones,
    });
  });

  tour.on('complete', () => {
    shepherdTourObligatorioEnCurso = false;
    if (shepherdTourActivo === tour) shepherdTourActivo = null;
  });
  tour.on('cancel', () => {
    shepherdTourObligatorioEnCurso = false;
    if (shepherdTourActivo === tour) shepherdTourActivo = null;
  });

  shepherdTourActivo = tour;
  tour.start();
}

window.iniciarTutorialInicialObligatorio = iniciarTutorialInicialObligatorio;

$('btnRepetirTutorialInicial')?.addEventListener('click', () => {
  iniciarTutorialInicialObligatorio(true);
});

// ---------- Solicitud de Acceso a la App desde Login (Envío al Correo del Admin) ----------
const ADMIN_ACCESS_EMAIL = 'mateo.aramedi@gmail.com';
const CONTACT_API_ACCESS_URL = 'https://rektressserver.tailda85b3.ts.net/api/contact';
const FORMSUBMIT_AJAX_URL = `https://formsubmit.co/ajax/${ADMIN_ACCESS_EMAIL}`;

function abrirModalSolicitudAcceso() {
  if ($('formSolicitudAcceso')) $('formSolicitudAcceso').reset();
  if ($('solAccesoFeedback')) {
    $('solAccesoFeedback').className = 'sol-acceso-feedback hidden';
    $('solAccesoFeedback').innerHTML = '';
  }
  // Si el usuario ya había escrito su correo en el login, precargarlo en Correo Madre/Padre 1
  const loginEmail = ($('authEmail')?.value || '').trim();
  if (loginEmail && $('solCorreoPadre1') && !$('solCorreoPadre1').value) {
    $('solCorreoPadre1').value = loginEmail;
  }
  $('solicitudAccesoModal')?.classList.remove('hidden');
}

function cerrarModalSolicitudAcceso() {
  $('solicitudAccesoModal')?.classList.add('hidden');
}

$('btnAbrirSolicitudAcceso')?.addEventListener('click', abrirModalSolicitudAcceso);
$('solicitudAccesoClose')?.addEventListener('click', cerrarModalSolicitudAcceso);
$('solicitudAccesoCancelar')?.addEventListener('click', cerrarModalSolicitudAcceso);
$('solicitudAccesoModal')?.addEventListener('click', (e) => {
  if (e.target === $('solicitudAccesoModal')) cerrarModalSolicitudAcceso();
});

$('formSolicitudAcceso')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const nombreBebe = ($('solNombreBebe')?.value || '').trim();
  const nombrePadre1 = ($('solNombrePadre1')?.value || '').trim();
  const nombrePadre2 = ($('solNombrePadre2')?.value || '').trim();
  const correoPadre1 = ($('solCorreoPadre1')?.value || '').trim().toLowerCase();
  const correoPadre2 = ($('solCorreoPadre2')?.value || '').trim().toLowerCase();
  const fb = $('solAccesoFeedback');

  const emailRe = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!nombreBebe || !nombrePadre1 || !nombrePadre2 || !correoPadre1 || !correoPadre2) {
    if (fb) {
      fb.className = 'sol-acceso-feedback err';
      fb.textContent = '⚠️ Por favor completa el nombre del bebé, los nombres completos de ambos padres y sus correos.';
    }
    return;
  }
  if (!emailRe.test(correoPadre1) || !emailRe.test(correoPadre2)) {
    if (fb) {
      fb.className = 'sol-acceso-feedback err';
      fb.textContent = '⚠️ Ingresa direcciones de correo electrónico válidas para ambos padres.';
    }
    return;
  }

  const btn = $('solicitudAccesoEnviar');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Enviando solicitud…';
  }

  const fechaTxt = new Date().toLocaleString('es-CL', { timeZone: 'America/Santiago' });
  const sqlWhitelist = `insert into whitelist (email) values ('${correoPadre1}'), ('${correoPadre2}');`;
  const cuerpoMensaje = [
    `🍼 Nueva Solicitud de Acceso a NebuApp (Rutinas del Bebé)`,
    `Fecha: ${fechaTxt}`,
    ``,
    `👶 Nombre del bebé: ${nombreBebe}`,
    `👩 Nombre completo Madre / Padre 1: ${nombrePadre1}`,
    `✉️ Correo Madre / Padre 1: ${correoPadre1}`,
    `👨 Nombre completo Padre / Madre 2: ${nombrePadre2}`,
    `✉️ Correo Padre / Madre 2: ${correoPadre2}`,
    ``,
    `--- SQL para autorizar manualmente en Supabase ---`,
    sqlWhitelist,
  ].join('\n');

  const asunto = `🍼 Solicitud de Acceso NebuApp — Bebé: ${nombreBebe}`;
  const mailtoUrl = `mailto:${ADMIN_ACCESS_EMAIL}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpoMensaje)}`;

  let enviadoRemoto = false;

  try {
    // 1. Envío directo por correo electrónico vía FormSubmit AJAX a mateo.aramedi@gmail.com
    const pFormSubmit = fetch(FORMSUBMIT_AJAX_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        _subject: asunto,
        _template: 'table',
        _captcha: 'false',
        nombre_bebe: nombreBebe,
        nombre_completo_padre_1: nombrePadre1,
        correo_padre_1: correoPadre1,
        nombre_completo_padre_2: nombrePadre2,
        correo_padre_2: correoPadre2,
        sql_whitelist_manual: sqlWhitelist,
        fecha_solicitud: fechaTxt,
      }),
    }).then((r) => r.ok).catch(() => false);

    // 2. Envío paralelo al microservicio Contact API en rektressserver
    const pContactApi = fetch(CONTACT_API_ACCESS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `NebuApp Acceso: ${nombreBebe}`,
        email: correoPadre1,
        message: cuerpoMensaje,
      }),
    }).then((r) => r.ok).catch(() => false);

    // 3. Registro en Supabase (si la función RPC registrar_solicitud_acceso está activa)
    const pSupabase = (db && typeof db.rpc === 'function')
      ? db.rpc('registrar_solicitud_acceso', {
          p_nombre_bebe: nombreBebe,
          p_nombre_padre_1: nombrePadre1,
          p_nombre_padre_2: nombrePadre2,
          p_correo_padre_1: correoPadre1,
          p_correo_padre_2: correoPadre2,
        }).then(({ error }) => !error).catch(() => false)
      : Promise.resolve(false);

    const [okFs, okApi, okDb] = await Promise.all([pFormSubmit, pContactApi, pSupabase]);
    enviadoRemoto = Boolean(okFs || okApi || okDb);
  } catch {}

  if (btn) {
    btn.disabled = false;
    btn.textContent = '📨 Enviar solicitud';
  }

  if (fb) {
    fb.className = 'sol-acceso-feedback ok';
    fb.innerHTML = `
      <strong>✅ ¡Solicitud registrada y enviada al administrador!</strong>
      <div style="margin-top:4px; color:var(--text-2);">
        Se enviaron los datos de <b>${escapeHtml(nombreBebe)}</b> y de ambos padres (<b>${escapeHtml(correoPadre1)}</b> y <b>${escapeHtml(correoPadre2)}</b>) a <b>${escapeHtml(ADMIN_ACCESS_EMAIL)}</b> para su ingreso manual.
      </div>
      <div style="margin-top:8px;">
        <a href="${mailtoUrl}" id="solAccesoMailtoBtn" class="btn-secondary" style="text-decoration:none; font-size:0.78rem; padding:7px 12px; display:inline-flex; width:100%;">
          ✉️ Respaldar enviando también desde mi app de correo
        </a>
      </div>
    `;
  }
  toast('📩 Solicitud de acceso enviada al administrador ✓');
});

// ---------- Gestor unificado de modales y fijación estable de la barra inferior (.tabbar) ----------
let modalScrollGuardadoY = 0;
let modalesAbiertosCount = 0;
let tabbarReajusteTimer = null;

function reajustarTabbarFija() {
  const bar = document.querySelector('.tabbar');
  if (!bar) return;
  if (document.querySelector('.modal:not(.hidden)')) return;
  bar.style.bottom = '0px';
  bar.style.left = '0px';
  bar.style.right = '0px';
  bar.style.transform = 'translate3d(0, 0.5px, 0)';
  void bar.offsetHeight;
  bar.style.transform = 'translate3d(0, 0, 0)';
}

function programarReajusteTabbar() {
  clearTimeout(tabbarReajusteTimer);
  requestAnimationFrame(() => reajustarTabbarFija());
  tabbarReajusteTimer = setTimeout(() => {
    reajustarTabbarFija();
    setTimeout(reajustarTabbarFija, 240);
  }, 140);
}

function sincronizarEstadoModalesYTabbar() {
  const abiertos = document.querySelectorAll('.modal:not(.hidden)').length;
  if (abiertos > 0 && modalesAbiertosCount === 0) {
    modalScrollGuardadoY = window.scrollY || window.pageYOffset || 0;
    document.body.classList.add('modal-open');
  } else if (abiertos === 0 && modalesAbiertosCount > 0) {
    const activo = document.activeElement;
    if (activo && typeof activo.blur === 'function' && /^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName)) {
      activo.blur();
    }
    document.body.classList.remove('modal-open');
    try {
      window.scrollTo({ top: modalScrollGuardadoY, behavior: 'instant' });
    } catch {
      window.scrollTo(0, modalScrollGuardadoY);
    }
    programarReajusteTabbar();
  }
  modalesAbiertosCount = abiertos;
}

function iniciarGestorModalesYTabbar() {
  const observer = new MutationObserver(() => {
    sincronizarEstadoModalesYTabbar();
  });
  document.querySelectorAll('.modal').forEach((m) => {
    observer.observe(m, { attributes: true, attributeFilter: ['class'] });
  });

  if (window.visualViewport) {
    const onViewportChange = () => {
      if (document.querySelector('.modal:not(.hidden)')) return;
      const activo = document.activeElement;
      const editando = activo && /^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName);
      if (!editando) {
        programarReajusteTabbar();
      }
    };
    window.visualViewport.addEventListener('resize', onViewportChange);
    window.visualViewport.addEventListener('scroll', onViewportChange);
  }

  document.addEventListener('focusout', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
      if (!document.querySelector('.modal:not(.hidden)')) {
        programarReajusteTabbar();
      }
    }
  });
}

// ---------- Inicialización ----------
applyTheme(localStorage.getItem('tema') || 'dark');
bgResize();
aplicarFondo();
renderTabbar();
vincularInputDecimalComa($('vitTipoGotas'));
iniciarGestorModalesYTabbar();
restaurarCrono();
precargarCredenciales();

if (!configurado) {
  showAuth();
  $('authError').textContent = '⚠️ Falta config.js con SUPABASE_URL y SUPABASE_ANON_KEY (ver config.example.js)';
  $('authError').classList.remove('hidden');
} else {
  let entrando = false;
  db.auth.onAuthStateChange((_evento, session) => {
    if (!session) { showAuth(); return; }
    if (appStarted || entrando) return;
    entrando = true;
    entrar(session).finally(() => { entrando = false; });
  });
}
