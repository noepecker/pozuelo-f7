'use strict';

/* Pozuelo F7 — MVP estático.
   Datos en data.json (snapshot semanal). Router por hash:
   #clasificacion (inicial) · #partidos · #equipo
   Favorito en localStorage: { groupId, team } con el nombre tal cual viene en data.json. */

const VERSION = '1.11.1';
const FAV_KEY = 'pozuelo-f7-favorito';
const DEFAULT_FAV = { groupId: '2', team: 'ACHUCHALE' };
const ACRONYMS = new Set(['FC', 'SD', 'SS', 'PZAC', 'VC', 'II', 'F7', 'F7A', 'F7B']);
const PARTICLES = new Set(['DE', 'LA', 'EL', 'LOS', 'LAS', 'Y']);

const initialFav = loadFavorite();
const state = {
  data: null,
  route: 'clasificacion',
  groupId: initialFav.fav.groupId,   // división visible en Clasificación/Partidos
  jornadaByGroup: {},                // jornada elegida por grupo
  favorite: initialFav.fav,
  needsPick: initialFav.needsPick,    // primera visita sin equipo guardado ni enlace
  viewTeam: null,                    // equipo mostrado en la pantalla Equipo
  clasifView: 'simple',              // 'simple' | 'avanzada' | 'evolucion'
  clasifJornada: {},                 // jornada elegida por grupo en clasificación
  evoSelected: null,                 // equipos elegidos en evolución
  teamView: 'partidos',              // 'partidos' | 'stats'
};
state.viewTeam = { ...state.favorite };
// La vista elegida se mantiene al actualizar la página.
try {
  const vistas = JSON.parse(localStorage.getItem('pozuelo-f7-vistas') || '{}');
  if (['partidos', 'stats'].includes(vistas.teamView)) state.teamView = vistas.teamView;
  if (['simple', 'avanzada', 'evolucion'].includes(vistas.clasifView)) state.clasifView = vistas.clasifView;
  if (vistas.groupId) state.groupId = vistas.groupId;
  if (vistas.jornadaByGroup) state.jornadaByGroup = vistas.jornadaByGroup;
  if (vistas.clasifJornada) state.clasifJornada = vistas.clasifJornada;
} catch { /* sin almacenamiento, vista por defecto */ }
function saveVistas() {
  try {
    localStorage.setItem('pozuelo-f7-vistas', JSON.stringify(
      { teamView: state.teamView, clasifView: state.clasifView,
        groupId: state.groupId, jornadaByGroup: state.jornadaByGroup,
        clasifJornada: state.clasifJornada }));
  } catch { /* no pasa nada */ }
}

const $app = document.getElementById('app');
const $updated = document.getElementById('updated');
const $source = document.getElementById('source');

/* ---------------- utilidades ---------------- */

function loadFavorite() {
  // Enlace compartido: ?equipo=2:ACHUCHALE (o ?equipo=ACHUCHALE) preselecciona y guarda.
  try {
    const param = new URLSearchParams(location.search).get('equipo');
    if (param) {
      const [maybeGroup, ...rest] = param.split(':');
      const fav = rest.length
        ? { groupId: maybeGroup, team: rest.join(':').toUpperCase() }
        : { groupId: DEFAULT_FAV.groupId, team: param.toUpperCase() };
      localStorage.setItem(FAV_KEY, JSON.stringify(fav));
      return { fav, needsPick: false };
    }
    const raw = localStorage.getItem(FAV_KEY);
    if (raw) {
      const fav = JSON.parse(raw);
      if (fav && fav.groupId && fav.team) return { fav, needsPick: false };
    }
  } catch (e) { /* localStorage no disponible */ }
  return { fav: { ...DEFAULT_FAV }, needsPick: true };
}

function saveFavorite() {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(state.favorite)); } catch (e) { /* sin persistencia */ }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/* "LOS ANGELES DE CHIRLA" -> "Los Angeles de Chirla"; siglas y ACHUCHALE se conservan. */
function prettyName(raw) {
  if (!raw) return '';
  if (raw === 'ACHUCHALE') return raw;
  return raw.split(/\s+/).map((word, i) => {
    const clean = word.replace(/^-+/, '');
    if (ACRONYMS.has(clean)) return clean;
    if (i > 0 && PARTICLES.has(clean)) return clean.toLowerCase();
    return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
  }).join(' ');
}

/* "VC ATLETISMO -F7A" -> "VC Atletismo F7A" */
function prettyField(raw) {
  return prettyName(String(raw || '').replace(/\s*-\s*/g, ' '));
}

const dateFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const dateLongFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('es-ES',
  { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
function prettyDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${prettyDate(iso)} · ${timeFmt.format(d)}`;
}
function prettyDateLong(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  return Number.isNaN(d.getTime()) ? iso : dateLongFmt.format(d);
}
function prettyDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return dateFmt.format(d).replace(/[.,]/g, '');
}

function groupById(id) {
  return state.data.groups.find(g => g.id === id) || state.data.groups[0];
}
function isFav(groupId, team) {
  return state.favorite.groupId === groupId && state.favorite.team === team;
}
function sortedMatches(group) {
  return [...(group.matches || [])].sort((a, b) =>
    a.jornada - b.jornada ||
    String(a.date).localeCompare(String(b.date)) ||
    String(a.time).localeCompare(String(b.time)) ||
    String(a.field).localeCompare(String(b.field)));
}
function byDate(matches) {
  return [...matches].sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) ||
    String(a.time).localeCompare(String(b.time)) ||
    a.jornada - b.jornada);
}
function nextMatchOf(groupId, team) {
  // Por fecha, no por jornada: un reprogramado de una jornada vieja puede
  // jugarse antes que el siguiente partido regular.
  const group = groupById(groupId);
  return byDate(group.matches || []).find(m =>
    (m.home === team || m.away === team) && m.homeGoals == null) || null;
}
/* Puntos descontados: sanción + 3 por cada incomparecencia (comprobado con la tabla oficial). */
function deductionOf(s) {
  const sanc = s.sanc || 0, inc = s.i || 0;
  const total = sanc + inc * 3;
  const parts = [];
  if (sanc) parts.push(`${sanc} por sanción`);
  if (inc) parts.push(`${inc} ${inc === 1 ? 'incomparecencia' : 'incomparecencias'} (−${inc * 3})`);
  return { total, sanc, inc, text: parts.join(' + ') };
}
function standingOf(groupId, team) {
  return (groupById(groupId).standings || []).find(s => s.team === team) || null;
}

/* ---------------- piezas comunes ---------------- */

function segHTML(activeId, extra = '') {
  const group = groupById(activeId);
  return `<div class="division-row">
    <button type="button" class="division-dd" data-division-picker
      aria-label="División: ${esc(group.label)}. Cambiar de división">
      ${esc(group.label)} División
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>${extra}
  </div>`;
}

function nextCardHTML(groupId, team) {
  const m = nextMatchOf(groupId, team);
  if (!m) return '';
  return `
  <button type="button" class="next-card" data-goto-team="${esc(groupId)}|${esc(team)}"
          aria-label="Próximo partido: ${esc(prettyName(m.home))} contra ${esc(prettyName(m.away))}, ${esc(prettyDate(m.date))} a las ${esc(m.time)}">
    <span>
      <span class="k">Próximo partido</span>
      <span class="m" style="display:block">${esc(prettyName(m.home))} – ${esc(prettyName(m.away))}</span>
      <span class="w" style="display:block">${esc(prettyField(m.field))}</span>
      ${changeBadgeHTML(m)}
    </span>
    <span class="d"><b>${esc(prettyDate(m.date))}</b><span class="mono">${esc(m.time)}</span></span>
  </button>`;
}

function changeBadgeHTML(m) {
  if (!m.change?.items?.length) return '';
  const label = { date: 'Día nuevo', time: 'Hora nueva', field: 'Campo nuevo' };
  const before = i => i.what === 'date' ? prettyDate(i.from)
    : i.what === 'field' ? prettyField(i.from) : i.from;
  return `<div class="change-badge" role="note">${m.change.items
    .map(i => `${label[i.what] || 'Cambio'} · antes ${esc(before(i))}`).join(' &nbsp;·&nbsp; ')}</div>`;
}

function matchHTML(group, m, opts = {}) {
  const played = m.homeGoals != null && m.awayGoals != null;
  const favMatch = isFav(group.id, m.home) || isFav(group.id, m.away);
  const teamBtn = (team, goals, other) => {
    const cls = [
      played ? (goals > other ? 'winner' : goals < other ? 'loser' : '') : '',
      isFav(group.id, team) ? 'fav-team' : '',
    ].join(' ').trim();
    return `<button type="button" class="${cls}" data-goto-team="${esc(group.id)}|${esc(team)}">${esc(prettyName(team))}</button>`;
  };
  const score = played
    ? `<div class="goals mono"><span>${m.homeGoals}</span><span>${m.awayGoals}</span></div>`
    : `<div class="time mono">${esc(m.time || '')}</div>`;
  const metaLeft = opts.showJornada
    ? `<span class="jornada-tag">J${m.jornada}</span>`
    : `<span>${esc(prettyDate(m.date))}${played && m.time ? ' · ' + esc(m.time) : ''}</span>`;
  const metaRight = m.status
    ? `<span class="status">${esc(m.status)}</span>`
    : (opts.showJornada ? '' : `<span>${esc(prettyField(m.field))}</span>`);
  const metaMid = opts.showJornada
    ? `<span>${esc(prettyDate(m.date))}${m.time ? ' · ' + esc(m.time) : ''} · ${esc(prettyField(m.field))}</span>`
    : '';
  return `
  <article class="match ${favMatch ? 'fav' : ''} ${favMatch && opts.highlightFav ? 'fav-strong' : ''} ${m.change ? 'changed' : ''} ${opts.cls || ''}"${opts.anchor ? ' data-team-anchor' : ''}>
    ${opts.badge ? `<div class="match-badge ${opts.badge === 'Próximo' ? 'next' : ''}">${opts.badge}</div>` : ''}
    <div class="match-main">
      <div class="match-teams">
        ${teamBtn(m.home, m.homeGoals, m.awayGoals)}
        ${teamBtn(m.away, m.awayGoals, m.homeGoals)}
      </div>
      <div class="match-score">${score}</div>
    </div>
    <div class="match-meta">${metaLeft}${metaMid}${metaRight}
      <button type="button" class="share-match" data-share-match="${esc(group.id)}|${esc(m.home)}|${esc(m.away)}|${esc(m.date)}|${esc(m.time)}|${esc(m.field)}"
              aria-label="Compartir partido">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4M8 7l4-4 4 4"/><path d="M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7"/></svg>
      </button>
    </div>
    ${changeBadgeHTML(m)}
  </article>`;
}


/* ---------------- estadísticas ---------------- */

function sedeOf(field) {
  const f = String(field || '');
  if (f.startsWith('VC')) return 'Valle de las Cañas';
  if (f.startsWith('PRADILLO')) return 'Pradillo';
  if (f.startsWith('CARLOS RUIZ')) return 'Carlos Ruiz';
  return f ? prettyField(f) : 'Sin campo';
}
function fmt1(n) {
  return n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
function pct(n, total) {
  return total ? Math.round(n / total * 100) + '%' : '—';
}
function signed(n) {
  return n > 0 ? '+' + n : String(n);
}
function playedMatches(group) {
  return byDate(group.matches || []).filter(m => m.homeGoals != null && m.awayGoals != null);
}
function newRecord(key) {
  return { key, p: 0, v: 0, e: 0, d: 0, gf: 0, ga: 0, pts: 0 };
}
function addResult(r, gf, ga) {
  r.p += 1; r.gf += gf; r.ga += ga;
  if (gf > ga) { r.v += 1; r.pts += 3; } else if (gf === ga) { r.e += 1; r.pts += 1; } else r.d += 1;
}
function teamPlayed(group, team) {
  return playedMatches(group).filter(m => m.home === team || m.away === team).map(m => {
    const home = m.home === team;
    return { m, home, gf: home ? m.homeGoals : m.awayGoals, ga: home ? m.awayGoals : m.homeGoals };
  });
}
function aggregateTeam(list, keyFn) {
  const map = new Map();
  for (const x of list) {
    const key = keyFn(x);
    if (!map.has(key)) map.set(key, { ...newRecord(key), items: [] });
    const r = map.get(key);
    addResult(r, x.gf, x.ga);
    r.items.push(x);
  }
  return [...map.values()];
}
function aggregateLeague(group, keyFn) {
  const map = new Map();
  for (const m of playedMatches(group)) {
    const key = keyFn(m);
    const r = map.get(key) || { key, p: 0, goals: 0, home: 0, draw: 0, away: 0 };
    r.p += 1; r.goals += m.homeGoals + m.awayGoals;
    if (m.homeGoals > m.awayGoals) r.home += 1;
    else if (m.homeGoals < m.awayGoals) r.away += 1;
    else r.draw += 1;
    map.set(key, r);
  }
  return [...map.values()];
}
function segBarHTML(parts) {
  return `<span class="seg-bar" aria-hidden="true">${parts.map(([cls, n]) =>
    n ? `<i class="${cls}" style="flex:${n}"></i>` : '').join('')}</span>`;
}
function resOf(x) { return x.gf > x.ga ? 'v' : x.gf < x.ga ? 'd' : 'e'; }
function rivalOf(x) { return x.home ? x.m.away : x.m.home; }
function tipOf(x) {
  return `J${x.m.jornada} · ${prettyName(x.m.home)} ${x.m.homeGoals}-${x.m.awayGoals} ${prettyName(x.m.away)} · ${prettyDate(x.m.date)}${x.m.time ? ' ' + x.m.time : ''} · ${prettyField(x.m.field)}`;
}
/* Ficha de resultado: color por V/E/D y marcador desde el punto de vista del equipo */
const SKIP_WORDS = new Set(['LOS', 'LAS', 'EL', 'LA', 'THE', 'SD', 'CD', 'FC', 'CF', 'UD', 'SS', 'AD', 'ADA', 'PZAC', 'REAL', 'CLUB', 'DEPORTIVO', 'ATLETICO']);
function shortName(team) {
  const words = String(team).split(/\s+/).filter(Boolean);
  const w = words.find(x => !SKIP_WORDS.has(x) && x.length > 2) || words[0] || '';
  return prettyName(w).slice(0, 8);
}
function chipHTML(x) {
  return `<button type="button" class="chip ${resOf(x)}" data-tip="${esc(tipOf(x))}"
    aria-label="${esc(tipOf(x))}"><b class="mono">${x.gf}-${x.ga}</b><small>${esc(shortName(rivalOf(x)))}</small></button>`;
}
const TIP_HTML = '<p class="ts-tip" aria-live="polite">Toca un partido para ver el detalle</p>';

/* Puntos acumulados partido a partido */
function pointsChartHTML(list) {
  const W = 340, H = 150, L = 26, R = 14, T = 14, B = 22;
  let acc = 0;
  const pts = list.map(x => { acc += x.gf > x.ga ? 3 : x.gf === x.ga ? 1 : 0; return acc; });
  const max = Math.max(3, list.length * 3);
  const xs = i => L + (list.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (list.length - 1));
  const ys = v => T + (H - T - B) * (1 - v / max);
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join('');
  const area = `${line}L${xs(pts.length - 1).toFixed(1)},${ys(0)}L${xs(0).toFixed(1)},${ys(0)}Z`;
  const ideal = `M${xs(0)},${ys(3)}L${xs(list.length - 1)},${ys(max)}`;
  const grid = [0, Math.round(max / 2), max].map(v =>
    `<line x1="${L}" x2="${W - R}" y1="${ys(v)}" y2="${ys(v)}" class="g"/><text x="${L - 6}" y="${ys(v) + 3.5}" class="ax" text-anchor="end">${v}</text>`).join('');
  return `
  <svg class="ts-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Puntos acumulados: ${pts[pts.length - 1]} de ${max} posibles">
    ${grid}
    ${list.length > 1 ? `<path d="${ideal}" class="ideal"/>` : ''}
    <path d="${area}" class="area"/>
    <path d="${line}" class="line"/>
    ${list.map((x, i) => `
      <g class="pt" data-tip="${esc(tipOf(x))} · ${pts[i]} pts">
        <circle cx="${xs(i)}" cy="${ys(pts[i])}" r="14" class="hit"/>
        <circle cx="${xs(i)}" cy="${ys(pts[i])}" r="5" class="dot ${resOf(x)}"/>
        <text x="${xs(i)}" y="${H - 6}" class="ax" text-anchor="middle">J${x.m.jornada}</text>
      </g>`).join('')}
    <text x="${xs(pts.length - 1) - 8}" y="${ys(pts[pts.length - 1]) - 9}" class="val" text-anchor="end">${pts[pts.length - 1]} pts</text>
  </svg>`;
}

/* Goles a favor (arriba) y en contra (abajo) por partido */
function goalsChartHTML(list) {
  const W = 340, H = 170, L = 6, R = 6, mid = 86, room = 58;
  const max = Math.max(1, ...list.map(x => Math.max(x.gf, x.ga)));
  const slot = (W - L - R) / list.length;
  const bw = Math.min(22, slot * 0.6);
  return `
  <svg class="ts-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Goles a favor y en contra por partido">
    <line x1="${L}" x2="${W - R}" y1="${mid}" y2="${mid}" class="base"/>
    ${list.map((x, i) => {
      const cx = L + slot * (i + 0.5);
      const hf = x.gf / max * room, ha = x.ga / max * room;
      return `
      <g class="pt" data-tip="${esc(tipOf(x))}">
        <rect x="${cx - slot / 2}" y="0" width="${slot}" height="${H}" class="hit"/>
        ${x.gf ? `<rect x="${cx - bw / 2}" y="${mid - 1 - hf}" width="${bw}" height="${hf}" rx="4" class="gf"/>` : ''}
        ${x.ga ? `<rect x="${cx - bw / 2}" y="${mid + 1}" width="${bw}" height="${ha}" rx="4" class="ga"/>` : ''}
        <text x="${cx}" y="${mid - 5 - hf}" class="val" text-anchor="middle">${x.gf}</text>
        <text x="${cx}" y="${mid + 13 + ha}" class="val muted" text-anchor="middle">${x.ga}</text>
        <text x="${cx}" y="${H - 3}" class="ax" text-anchor="middle">J${x.m.jornada}</text>
      </g>`;
    }).join('')}
  </svg>`;
}

/* Regla de posiciones: N marcas y la del equipo resaltada */
function stripHTML(label, pos, n, value) {
  const tone = pos <= 3 ? 'is-top' : pos > n - 3 ? 'is-low' : '';
  return `
  <div class="ts-strip-row ${tone}">
    <div class="ts-strip-head"><span>${esc(label)}</span><b class="mono">${pos}º</b><small>${esc(value)}</small></div>
    <div class="ts-strip" aria-hidden="true">${Array.from({ length: n }, (_, i) =>
      `<i class="${i + 1 === pos ? 'on' : ''}"></i>`).join('')}</div>
  </div>`;
}

/* Grupo (sede, horario…): barra de pts/partido y fichas de cada partido */
function groupBlockHTML(r) {
  return `
  <div class="ts-grp">
    <div class="ts-grp-head">
      <b>${esc(r.key)}</b>
      <span class="ts-grp-rec mono"><span class="c-v">${r.v}V</span> <span class="c-e">${r.e}E</span> <span class="c-d">${r.d}D</span></span>
    </div>
    <div class="ts-grp-bar">
      <span class="meter" aria-hidden="true"><i style="width:${Math.round(r.pts / r.p / 3 * 100)}%"></i></span>
      <span class="mono"><b>${fmt1(r.pts / r.p)}</b> pts/p</span>
    </div>
    <div class="chips">${r.items.map(chipHTML).join('')}</div>
    <div class="ts-grp-foot mono">${r.p} PJ · ${r.gf} GF · ${r.ga} GC · ${r.pts} pts</div>
  </div>`;
}
function cardHTML(title, body, extra = '') {
  return `<section class="ts-card"><div class="ts-card-head"><h2>${esc(title)}</h2>${extra}</div>${body}</section>`;
}
function rankOf(list, team, valueFn, asc = false) {
  const sorted = [...list].sort((a, b) => asc ? valueFn(a) - valueFn(b) : valueFn(b) - valueFn(a));
  const v = valueFn(list.find(s => s.team === team));
  return sorted.findIndex(s => valueFn(s) === v) + 1;
}
function donutHTML(parts, center, sub) {
  const total = parts.reduce((a, [, n]) => a + n, 0) || 1;
  const r = 38, c = 2 * Math.PI * r;
  let off = 0;
  const arcs = parts.filter(([, n]) => n).map(([cls, n]) => {
    const len = n / total * c;
    const gap = parts.filter(([, k]) => k).length > 1 ? 3 : 0;
    const s = `<circle r="${r}" cx="50" cy="50" class="arc ${cls}" stroke-dasharray="${Math.max(0.1, len - gap)} ${c}" stroke-dashoffset="${-off}"/>`;
    off += len;
    return s;
  }).join('');
  return `<svg class="donut" viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)">
    <circle r="${r}" cx="50" cy="50" class="arc track"/>${arcs}</g>
    <text x="50" y="${center.length > 2 ? 50 : 52}" text-anchor="middle" class="d-big ${center.length > 2 ? 'sm' : ''}">${esc(center)}</text>
    <text x="50" y="66" text-anchor="middle" class="d-sub">${esc(sub)}</text></svg>`;
}

function teamStatsHTML(group, team) {
  const list = teamPlayed(group, team);
  if (!list.length) return '<div class="empty">Todavía no hay partidos jugados.</div>';
  const calc = aggregateTeam(list, () => 'total')[0];
  const st = standingOf(group.id, team);
  // Totales oficiales si existen (incluyen sanciones); si no, los calculados.
  const ded = st ? deductionOf(st) : { total: 0 };
  const t = st ? { p: st.j, v: st.g, e: st.e, d: st.p + (st.i || 0), gf: st.gf, ga: st.ga, pts: st.pts } : calc;
  const n = (group.standings || []).length;
  const per = v => fmt1(v / (t.p || 1));

  const clean = list.filter(x => x.ga === 0).length;
  const scored = list.filter(x => x.gf > 0).length;
  const byMargin = [...list].sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
  const best = byMargin[0].gf > byMargin[0].ga ? byMargin[0] : null;
  const worstC = byMargin[byMargin.length - 1];
  const worst = worstC.gf < worstC.ga ? worstC : null;
  let streak = 0; const streakType = resOf(list[list.length - 1]);
  for (let i = list.length - 1; i >= 0 && resOf(list[i]) === streakType; i--) streak += 1;
  const streakWord = { v: 'victoria', e: 'empate', d: 'derrota' }[streakType] + (streak === 1 ? '' : 's');

  const gMax = Math.max(t.gf, t.ga, 1);
  const cond = aggregateTeam(list, x => x.home ? 'Local' : 'Visitante').sort((a, b) => a.key.localeCompare(b.key));
  const sedes = aggregateTeam(list, x => sedeOf(x.m.field)).sort((a, b) => b.p - a.p || b.pts / b.p - a.pts / a.p);
  const horas = aggregateTeam(list, x => x.m.time || 'Sin hora').sort((a, b) => String(a.key).localeCompare(String(b.key)));

  const matchLine = (title, x) => `
    <div class="ts-rec ${x ? resOf(x) : ''}"><span class="ts-k">${esc(title)}</span>${x
      ? `<span class="ts-rec-m">${esc(prettyName(x.m.home))} <b class="mono">${x.m.homeGoals}-${x.m.awayGoals}</b> ${esc(prettyName(x.m.away))}</span>
         <small>J${x.m.jornada} · ${esc(prettyDate(x.m.date))}</small>`
      : '<span class="ts-rec-m">—</span>'}</div>`;

  return `
  <section class="ts-hero" aria-label="Resumen">
    ${donutHTML([['v', t.v], ['e', t.e], ['d', t.d]], String(t.pts), 'puntos')}
    <div class="ts-hero-info">
      ${st ? `<span class="ts-pos">${st.pos}º <small>de ${n} · ${esc(group.label)}</small></span>` : ''}
      <span class="ts-ppg"><b class="mono">${fmt1(t.pts / (t.p || 1))}</b> pts por partido</span>
      ${ded.total ? `<span class="ts-ded">−${ded.total} pts · ${esc(ded.text)}</span>` : ''}
      <div class="ts-legend-big">
        <span class="v"><i></i><b class="mono">${t.v}</b> V</span>
        <span class="e"><i></i><b class="mono">${t.e}</b> E</span>
        <span class="d"><i></i><b class="mono">${t.d}</b> D</span>
      </div>
      <span class="ts-streak ${streakType}">Racha: ${streak} ${streakWord}</span>
    </div>
  </section>

  ${cardHTML('Goles', `
    <div class="ts-goals">
      <div class="ts-gl"><span>A favor</span><span class="meter gf"><i style="width:${t.gf / gMax * 100}%"></i></span><b class="mono">${t.gf}</b><small class="mono">${per(t.gf)}/p</small></div>
      <div class="ts-gl"><span>En contra</span><span class="meter ga"><i style="width:${t.ga / gMax * 100}%"></i></span><b class="mono">${t.ga}</b><small class="mono">${per(t.ga)}/p</small></div>
    </div>
    <div class="ts-mini">
      <div><b class="mono ${t.gf - t.ga > 0 ? 'c-v' : t.gf - t.ga < 0 ? 'c-d' : ''}">${signed(t.gf - t.ga)}</b><span>diferencia</span></div>
      <div><b class="mono">${clean}</b><span>a cero</span></div>
      <div><b class="mono">${scored}/${list.length}</b><span>marcando</span></div>
    </div>`)}

  ${cardHTML('Puntos acumulados', pointsChartHTML(list) + TIP_HTML,
    `<span class="legend"><i class="v"></i>V<i class="e"></i>E<i class="d"></i>D<i class="ideal-key"></i>Pleno</span>`)}

  ${cardHTML('Partido a partido', goalsChartHTML(list) + TIP_HTML,
    '<span class="legend"><i class="v"></i>A favor<i class="d"></i>En contra</span>')}

  ${st && n ? cardHTML('En la división', `
    ${stripHTML('Clasificación', st.pos, n, `${st.pts} pts`)}
    ${stripHTML('Ataque', rankOf(group.standings, team, s => s.gf), n, `${st.gf} goles`)}
    ${stripHTML('Defensa', rankOf(group.standings, team, s => s.ga, true), n, `${st.ga} encajados`)}
    ${stripHTML('Diferencia', rankOf(group.standings, team, s => s.dg), n, signed(st.dg))}`,
    `<span class="ts-note">${n} equipos</span>`) : ''}

  <div class="ts-duo">${cond.map(r => `
    <div class="ts-card ts-cond">
      <span class="ts-k">${esc(r.key)}</span>
      <b class="mono">${fmt1(r.pts / r.p)}</b><small>pts por partido</small>
      ${segBarHTML([['v', r.v], ['e', r.e], ['d', r.d]])}
      <span class="ts-grp-rec mono"><span class="c-v">${r.v}V</span> <span class="c-e">${r.e}E</span> <span class="c-d">${r.d}D</span></span>
      <span class="ts-cond-g mono">${r.gf} GF · ${r.ga} GC</span>
    </div>`).join('')}
  </div>

  ${cardHTML('Por sede', sedes.map(groupBlockHTML).join('') + TIP_HTML)}
  ${cardHTML('Por horario', horas.map(groupBlockHTML).join('') + TIP_HTML)}

  ${cardHTML('Récords', matchLine('Mayor victoria', best) + matchLine('Peor derrota', worst))}`;
}

function leagueStatsHTML(group) {
  const ms = playedMatches(group);
  if (!ms.length) return '<div class="empty">Todavía no hay partidos jugados.</div>';
  const all = aggregateLeague(group, () => 'all')[0];
  const rows = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);
  const gMax = Math.max(1, ...rows.map(s => Math.max(s.gf, s.ga)));
  const big = [...ms].sort((a, b) => (b.homeGoals + b.awayGoals) - (a.homeGoals + a.awayGoals))[0];
  const horas = aggregateLeague(group, m => m.time || 'Sin hora').sort((a, b) => String(a.key).localeCompare(String(b.key)));
  const sedes = aggregateLeague(group, m => sedeOf(m.field)).sort((a, b) => b.p - a.p);
  const hMax = Math.max(...horas.map(r => r.goals / r.p));
  const sMax = Math.max(...sedes.map(r => r.goals / r.p));

  return `
  <section class="ts-hero" aria-label="Resumen de la división">
    ${donutHTML([['v', all.home], ['e', all.draw], ['d', all.away]], fmt1(all.goals / all.p), 'goles por partido')}
    <div class="ts-hero-info">
      <span class="ts-pos">${all.p} <small>partidos · ${all.goals} goles</small></span>
      <div class="ts-legend-big ts-legend-col">
        <span class="v"><i></i><b class="mono">${pct(all.home, all.p)}</b> gana local</span>
        <span class="e"><i></i><b class="mono">${pct(all.draw, all.p)}</b> empate</span>
        <span class="d"><i></i><b class="mono">${pct(all.away, all.p)}</b> gana visitante</span>
      </div>
    </div>
  </section>

  ${rows.length ? cardHTML('Goles por equipo', `
    <div class="ts-bf">
      <div class="ts-bf-row ts-bf-head"><span></span><span class="r">En contra</span><span>A favor</span></div>
      ${rows.map(s => `
      <button type="button" class="ts-bf-row ${isFav(group.id, s.team) ? 'fav' : ''}" data-goto-team="${esc(group.id)}|${esc(s.team)}"
              aria-label="${esc(prettyName(s.team))}: ${s.gf} a favor, ${s.ga} en contra">
        <span class="team-name"><small class="mono">${s.pos}</small>${esc(prettyName(s.team))}</span>
        <span class="bf-l"><small class="mono">${s.ga}</small><i style="width:${s.ga / gMax * 100}%"></i></span>
        <span class="bf-r"><i style="width:${s.gf / gMax * 100}%"></i><small class="mono">${s.gf}</small></span>
      </button>`).join('')}
    </div>`) : ''}

  ${cardHTML('Goles por partido según horario', `
    <div class="ts-cols">${horas.map(r => `
      <div class="ts-col" title="${r.p} partidos · ${r.goals} goles">
        <b class="mono">${fmt1(r.goals / r.p)}</b>
        <span class="bar-v"><i style="height:${r.goals / r.p / hMax * 100}%"></i></span>
        <span class="mono">${esc(r.key)}</span><small>${r.p} PJ</small>
      </div>`).join('')}
    </div>`)}

  ${cardHTML('Por sede', sedes.map(r => `
    <div class="ts-grp">
      <div class="ts-grp-head"><b>${esc(r.key)}</b><span class="mono ts-note">${r.p} partidos</span></div>
      <div class="ts-grp-bar">
        <span class="meter n" aria-hidden="true"><i style="width:${r.goals / r.p / sMax * 100}%"></i></span>
        <span class="mono"><b>${fmt1(r.goals / r.p)}</b> gol/p</span>
      </div>
      ${segBarHTML([['v', r.home], ['e', r.draw], ['d', r.away]])}
      <div class="ts-grp-foot">Local ${pct(r.home, r.p)} · Empate ${pct(r.draw, r.p)} · Visitante ${pct(r.away, r.p)}</div>
    </div>`).join(''), '<span class="legend"><i class="v"></i>Local<i class="e"></i>X<i class="d"></i>Visit.</span>')}

  ${cardHTML('Récord', `
    <div class="ts-rec"><span class="ts-k">Partido con más goles</span>
      <span class="ts-rec-m">${esc(prettyName(big.home))} <b class="mono">${big.homeGoals}-${big.awayGoals}</b> ${esc(prettyName(big.away))}</span>
      <small>J${big.jornada} · ${esc(prettyDate(big.date))}</small></div>`)}`;
}

function viewSwitchHTML(kind, active) {
  const opts = kind === 'clasif'
    ? [['simple', 'Tabla simple', '<path d="M4 6h16M4 12h16M4 18h10"/>'],
       ['avanzada', 'Tabla avanzada', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14.5h18M9 9v11M15 9v11"/>'],
       ['evolucion', 'Evolución', '<path d="M4 19l5-6 4 3 7-9"/><path d="M15 7h5v5"/>']]
    : [['partidos', 'Partidos', '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
       ['stats', 'Estadísticas', '<path d="M5 20V10M12 20V4M19 20v-7"/>']];
  const activeIndex = Math.max(0, opts.findIndex(([id]) => id === active));
  return `<div class="view-switch" role="group" aria-label="Vista" style="--pill-n:${opts.length};--pill-i:${activeIndex}"><span class="view-pill" aria-hidden="true"></span>${opts.map(([id, label, icon]) => `
    <button type="button" data-${kind}-view="${id}" aria-pressed="${active === id}" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>
    </button>`).join('')}</div>`;
}


/* ---------------- aplazados y datos de un vistazo ---------------- */

function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
}
function pendingMatches(group) {
  const proxima = defaultJornada(group);
  const today = todayISO();
  return byDate(group.matches || []).filter(m =>
    m.homeGoals == null && (m.jornada < proxima || m.date < today || /reprogramado/i.test(m.status || '')));
}
function aplazadosHTML(group) {
  const pending = pendingMatches(group);
  if (!pending.length) return '';
  const today = todayISO();
  return `
  <section class="aplazados" aria-label="Partidos aplazados">
    <button type="button" class="aplazados-head" data-aplazados-toggle aria-expanded="false">
      <span>Aplazados <b>${pending.length}</b></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>
    <div class="aplazados-body"><div class="aplazados-inner">
    ${pending.map(m => `
    <div class="aplazado">
      <span class="apl-teams">
        <button type="button" data-goto-team="${esc(group.id)}|${esc(m.home)}">${esc(prettyName(m.home))}</button>
        <i>–</i>
        <button type="button" data-goto-team="${esc(group.id)}|${esc(m.away)}">${esc(prettyName(m.away))}</button>
      </span>
      <span class="apl-when">${esc(prettyDate(m.date))} · ${esc(m.time || '')} · ${esc(prettyField(m.field))}${m.date < today ? ' · resultado pendiente' : ''} <small>J${m.jornada}</small></span>
    </div>`).join('')}
    </div></div>
  </section>`;
}
function dotsHTML(r) {
  const label = `${r.v} victorias, ${r.e} empates, ${r.d} derrotas`;
  const attrs = `type="button" data-ved="${esc(r.key)}|${r.v}|${r.e}|${r.d}|${r.gf}|${r.ga}|${r.pts}|${r.p}"
    aria-label="${esc(r.key)}: ${label}. Ver detalle"`;
  if (r.p > 10) {
    const seg = (cls, n) => n ? `<i class="${cls}" style="flex:${n}"></i>` : '';
    return `<button ${attrs} class="ved-bar">${seg('v', r.v)}${seg('e', r.e)}${seg('d', r.d)}</button>`;
  }
  const dot = (cls, n) => Array.from({ length: n }, () => `<i class="${cls}"></i>`).join('');
  return `<button ${attrs} class="ved-dots">${dot('v', r.v)}${dot('e', r.e)}${dot('d', r.d)}</button>`;
}
function splitRowsHTML(title, rows, withHead = false) {
  if (!rows.length) return '';
  const head = withHead
    ? `<div class="split-head"><h3>${esc(title)}</h3><span>Resultados</span><span>GF-GC</span><span>Pts/p</span></div>`
    : `<h3>${esc(title)}</h3>`;
  return `${head}${rows.map(r => `
    <div class="split-row">
      <span class="split-label">${esc(r.key)}</span>
      ${dotsHTML(r)}
      <span class="split-goals mono">${r.gf}-${r.ga}</span>
      <b class="mono">${fmt1(r.pts / r.p)}</b>
    </div>`).join('')}`;
}
function teamGlanceHTML(group, team) {
  const list = teamPlayed(group, team);
  if (!list.length) return '';
  const st = standingOf(group.id, team);
  const clean = list.filter(x => x.ga === 0).length;
  const cond = aggregateTeam(list, x => x.home ? 'Local' : 'Visitante').sort((a, b) => a.key.localeCompare(b.key));
  const sedes = aggregateTeam(list, x => sedeOf(x.m.field)).sort((a, b) => b.p - a.p);
  const horas = aggregateTeam(list, x => x.m.time || 'Sin hora').sort((a, b) => String(a.key).localeCompare(String(b.key)));
  return `
  <section class="glance" aria-label="Datos del equipo">
    <div class="glance-nums">
      <div><b class="mono">${st ? st.g : ''}-${st ? st.e : ''}-${st ? st.p : ''}</b><span>V-E-D</span></div>
      <div><b class="mono">${st ? st.gf : ''}</b><span>GF</span></div>
      <div><b class="mono">${st ? st.ga : ''}</b><span>GC</span></div>
      <div><b class="mono">${st ? signed(st.dg) : ''}</b><span>DG</span></div>
      <div><b class="mono">${st && st.ga ? (st.gf / st.ga).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</b><span>GF/GC</span></div>
      <div><b class="mono">${clean}</b><span>sin encajar</span></div>
    </div>
    ${splitRowsHTML('Sede', sedes, true)}
    ${splitRowsHTML('Hora', horas)}
    ${splitRowsHTML('Local / visitante', cond)}
  </section>`;
}
// Clasificación tras una jornada, reconstruida desde resultados con el
// desempate oficial. La sanción administrativa no trae fecha: solo consta
// en la jornada actual, así que en jornadas anteriores no se aplica.
function standingsAt(group, jornada) {
  const official = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);
  if (jornada >= group.currentJornada) return official;
  const played = (group.matches || []).filter(m => m.homeGoals != null && m.jornada <= jornada);
  const table = {};
  official.forEach(s => {
    table[s.team] = { team: s.team, pts: 0, j: 0, g: 0, e: 0, p: 0, i: 0,
      gf: 0, ga: 0, dg: 0, sanc: 0, pen: 0 };
  });
  for (const m of played) {
    const h = table[m.home], a = table[m.away];
    if (!h || !a) continue;
    h.j++; a.j++;
    h.gf += m.homeGoals; a.gf += m.awayGoals;
    h.ga += m.awayGoals; a.ga += m.homeGoals;
    h.dg = h.gf - h.ga; a.dg = a.gf - a.ga;
    if (m.homeGoals > m.awayGoals) { h.pts += 3; h.g++; a.p++; }
    else if (m.homeGoals < m.awayGoals) { a.pts += 3; a.g++; h.p++; }
    else { h.pts++; a.pts++; h.e++; a.e++; }
    if (/incomparecencia/i.test(m.status || '')) {
      const loser = m.homeGoals < m.awayGoals ? h : a;
      loser.pts -= 3; loser.i++; loser.pen++;
    }
  }
  const ratio = t => t.ga ? t.gf / t.ga : t.gf;
  const entries = Object.values(table).sort((a, b) => b.pts - a.pts || a.pen - b.pen);
  const ordered = [];
  for (let i = 0; i < entries.length;) {
    let k = i;
    while (k < entries.length && entries[k].pts === entries[i].pts
      && entries[k].pen === entries[i].pen) k++;
    const tied = entries.slice(i, k);
    if (tied.length > 1) {
      const names = new Set(tied.map(t => t.team));
      const direct = {};
      tied.forEach(t => { direct[t.team] = 0; });
      for (const m of played) {
        if (!names.has(m.home) || !names.has(m.away)) continue;
        if (m.homeGoals > m.awayGoals) direct[m.home] += 3;
        else if (m.homeGoals < m.awayGoals) direct[m.away] += 3;
        else { direct[m.home]++; direct[m.away]++; }
      }
      tied.sort((a, b) => direct[b.team] - direct[a.team]
        || b.dg - a.dg || b.gf - a.gf || ratio(b) - ratio(a));
    }
    ordered.push(...tied);
    i = k;
  }
  const prev = jornada > 1 ? standingsAt(group, jornada - 1) : [];
  const prevPos = {};
  prev.forEach(r => { prevPos[r.team] = r.pos; });
  return ordered.map((t, i) => ({ ...t, pos: i + 1,
    prog: prevPos[t.team] ? prevPos[t.team] - (i + 1) : 0 }));
}

function groupEvolutionHTML(group) {
  const rows = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);
  if (rows.length < 2) return '';
  const played = (group.matches || []).filter(m => m.homeGoals != null);
  const jornadas = [...new Set(played.map(m => m.jornada))].sort((a, b) => a - b);
  if (jornadas.length < 2) return '';
  // Posición tras cada jornada, reconstruida desde resultados y con los
  // puntos descontados ya aplicados: si no, Krazy Cala salía 11º y va 17º.
  const table = {};
  rows.forEach(s => { table[s.team] = { pts: 0, dg: 0, gf: 0, ga: 0, pen: 0 }; });
  const history = {};
  rows.forEach(s => { history[s.team] = []; });
  for (const j of jornadas) {
    for (const m of played.filter(x => x.jornada === j)) {
      const h = table[m.home], a = table[m.away];
      if (!h || !a) continue;
      h.gf += m.homeGoals; a.gf += m.awayGoals;
      h.ga += m.awayGoals; a.ga += m.homeGoals;
      h.dg += m.homeGoals - m.awayGoals; a.dg += m.awayGoals - m.homeGoals;
      if (m.homeGoals > m.awayGoals) h.pts += 3;
      else if (m.homeGoals < m.awayGoals) a.pts += 3;
      else { h.pts += 1; a.pts += 1; }
    }
    // La incomparecencia descuenta en su jornada (es el 0-3 con ese estado).
    for (const m of played.filter(x => x.jornada === j && /incomparecencia/i.test(x.status || ''))) {
      const loser = m.homeGoals < m.awayGoals ? m.home : m.away;
      if (table[loser]) { table[loser].pts -= 3; table[loser].pen += 1; }
    }
    // La sanción no trae fecha en la fuente: se aplica en la última jornada,
    // que es cuando consta en la clasificación oficial.
    if (j === jornadas[jornadas.length - 1]) {
      rows.forEach(s => { table[s.team].pts -= s.sanc || 0; if (s.sanc) table[s.team].pen += 1; });
    }
    // Desempate oficial (art. 47): a igualdad de puntos, el penalizado va
    // detrás; luego los duelos directos entre los empatados —la tabla
    // municipal ya los aplica a mitad de temporada, comprobado en 1ª y
    // 3ªB—, diferencia general, goles a favor y cociente GF/GC.
    const ratio = t => t.ga ? t.gf / t.ga : t.gf;
    const entries = Object.entries(table)
      .map(([team, t]) => ({ team, ...t }))
      .sort((a, b) => b.pts - a.pts || a.pen - b.pen);
    const ordered = [];
    for (let i = 0; i < entries.length;) {
      let k = i;
      while (k < entries.length && entries[k].pts === entries[i].pts
        && entries[k].pen === entries[i].pen) k++;
      const tied = entries.slice(i, k);
      if (tied.length > 1) {
        const names = new Set(tied.map(t => t.team));
        const direct = {};
        tied.forEach(t => { direct[t.team] = 0; });
        for (const m of played) {
          if (m.jornada > j || !names.has(m.home) || !names.has(m.away)) continue;
          if (m.homeGoals > m.awayGoals) direct[m.home] += 3;
          else if (m.homeGoals < m.awayGoals) direct[m.away] += 3;
          else { direct[m.home] += 1; direct[m.away] += 1; }
        }
        tied.sort((a, b) => direct[b.team] - direct[a.team]
          || b.dg - a.dg || b.gf - a.gf || ratio(b) - ratio(a));
      }
      ordered.push(...tied);
      i = k;
    }
    ordered.forEach((t, i) => history[t.team].push(i + 1));
  }
  const favTeam = state.favorite.groupId === group.id ? state.favorite.team : null;
  let selected = (state.evoSelected || []).filter(t => history[t]);
  if (!selected.length) {
    selected = rows.slice(0, 6).map(s => s.team);
    if (favTeam && !selected.includes(favTeam)) selected.push(favTeam);
  }
  const W = 350, L = 8, R = 18, T = 12, B = 24;
  const H = Math.max(248, T + selected.length * 24 + B);
  const allPos = selected.flatMap(t => history[t]);
  const minPos = Math.min(...allPos), maxPos = Math.max(...allPos);
  const x = i => L + i * (W - L - R) / (jornadas.length - 1);
  const y = pos => T + (pos - minPos) * (H - T - B) / Math.max(1, maxPos - minPos);
  const colors = ['#2563EB', '#D97706', '#9333EA', '#DC2626', '#0891B2', '#DB2777', '#65A30D', '#7C5C2E'];
  const colorOf = team => team === favTeam ? '#1E7A46'
    : colors[selected.filter(t => t !== favTeam).indexOf(team) % colors.length];
  const labelY = {};
  [...selected].sort((a, b) => history[a].at(-1) - history[b].at(-1)).forEach(team => {
    const want = y(history[team].at(-1)) + 4;
    const prev = Math.max(0, ...Object.values(labelY));
    labelY[team] = Math.max(want, prev ? prev + 17 : want);
  });
  // Si las etiquetas se salen por abajo, suben todas juntas.
  const overflow = Math.max(...Object.values(labelY)) - (H - B + 4);
  if (overflow > 0) Object.keys(labelY).forEach(t => { labelY[t] -= overflow; });
  const lines = selected.map((team, i) => {
    const fav = team === favTeam;
    const pts = history[team].map((pos, k) => `${x(k)},${y(pos)}`).join(' ');
    const last = history[team].at(-1);
    return `<polyline points="${pts}" fill="none" stroke="${colorOf(team)}"
      stroke-width="${fav ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round" opacity="${fav ? 1 : .85}"/>
      <circle cx="${x(jornadas.length - 1)}" cy="${y(last)}" r="${fav ? 3.6 : 3}" fill="${colorOf(team)}"/>`;
  }).join('');
  const step = Math.max(1, Math.ceil(jornadas.length / 7));
  const axis = jornadas.map((j, i) =>
    (i % step === 0 || i === jornadas.length - 1)
      ? `<text x="${x(i)}" y="${H - 4}" text-anchor="middle" class="evo-axis">J${j}</text>` : '').join('');
  return `
  <section class="glance evo" aria-label="Evolución de posiciones">
    <h2>Evolución</h2>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Posición por jornada de los equipos elegidos">${lines}${axis}</svg>
    <div class="evo-chips" role="group" aria-label="Equipos en la evolución">
      ${rows.map(r => `<button type="button" data-evo-team="${esc(r.team)}"
        aria-pressed="${selected.includes(r.team)}" class="${r.team === favTeam ? 'fav' : ''}">${selected.includes(r.team)
          ? `<i class="evo-dot" style="background:${colorOf(r.team)}"></i>` : ''}${r.pos}º ${esc(prettyName(r.team))}</button>`).join('')}
    </div>
  </section>`;
}

/* ---------------- sanciones ---------------- */

function sancionQuedan(group, s) {
  if (s.partidos == null) return null;
  const jugados = (group.matches || []).filter(m =>
    m.jornada > s.jornada && m.homeGoals != null &&
    (m.home === s.team || m.away === s.team)).length;
  return Math.max(0, s.partidos - jugados);
}
function sancionVigente(group, s) {
  if (/Expulsión/.test(s.tipo)) return true;
  const q = sancionQuedan(group, s);
  return q != null && q > 0;
}
function articuloChipsHTML(s) {
  return s.articulos.map(a => {
    const base = a.startsWith('5.') ? a.split('.').slice(0, 2).join('.') : a.split('.')[0];
    return `<button type="button" class="art-chip" data-articulo="${a}"
      aria-label="Artículo ${a}. Ver texto">Art. ${a}</button>`;
  }).join('');
}
function sancionHTML(group, s, { showTeam = true } = {}) {
  const quedan = sancionQuedan(group, s);
  const vigente = sancionVigente(group, s);
  const detalle = /Expulsión/.test(s.tipo) ? 'Expulsado'
    : quedan != null ? (quedan > 0
        ? (quedan === 1 ? 'Le queda 1 partido' : `Le quedan ${quedan} partidos`)
        : 'Cumplida')
    : s.puntos ? `−${s.puntos} ${s.puntos === 1 ? 'punto' : 'puntos'}` : '';
  return `
  <div class="sancion ${vigente ? 'vigente' : ''}">
    <div class="sancion-main">
      <b>${esc(s.person || prettyName(s.team))}</b>
      ${showTeam && s.person ? `<button type="button" class="sancion-team"
        data-goto-team="${esc(group.id)}|${esc(s.team)}">${esc(prettyName(s.team))}</button>` : ''}
      <span class="sancion-tipo">${esc(s.tipo)} · J${s.jornada}${s.partidos ? ` · ${s.partidos} ${s.partidos === 1 ? 'partido' : 'partidos'}` : ''}</span>
    </div>
    <div class="sancion-side">
      ${detalle ? `<span class="sancion-quedan">${detalle}</span>` : ''}
    </div>
    <span class="art-chips">${articuloChipsHTML(s)}</span>
  </div>`;
}
function sancionesHTML(group) {
  const data = state.sanciones;
  if (!data) return '<div class="empty">Cargando sanciones…</div>';
  const list = data.sanciones.filter(s => s.group === group.id)
    .sort((a, b) => b.jornada - a.jornada);
  if (!list.length) return '<div class="empty">Sin sanciones en esta división.</div>';
  const vigentes = list.filter(s => sancionVigente(group, s));
  const resto = list.filter(s => !sancionVigente(group, s));
  return `
  <section class="sanciones" aria-label="Sanciones de ${esc(group.label)}">
    ${vigentes.length ? `<h2 class="section-title">Vigentes</h2>
    <div class="set-card">${vigentes.map(s => sancionHTML(group, s)).join('')}</div>` : ''}
    ${resto.length ? `<h2 class="section-title">Esta temporada</h2>
    <div class="set-card">${resto.map(s => sancionHTML(group, s)).join('')}</div>` : ''}
    <p class="sanciones-nota">Actas del Juez Único hasta la jornada ${data.actasHastaJornada}. Nombre y apellidos con iniciales.</p>
  </section>`;
}
function teamSancionesBanner(group, team) {
  const data = state.sanciones;
  if (!data) return '';
  const list = data.sanciones.filter(s =>
    s.group === group.id && s.team === team && sancionVigente(group, s));
  if (!list.length) return '';
  return `<div class="team-sancion-banner">${list.map(s => {
    const q = sancionQuedan(group, s);
    const detalle = /Expulsión/.test(s.tipo) ? 'expulsado'
      : q === 1 ? 'le queda 1 partido' : `le quedan ${q} partidos`;
    return `<span><i></i>${esc(s.person || s.tipo)} · ${detalle}</span>`;
  }).join('')}</div>`;
}
function teamSancionesHTML(group, team) {
  const data = state.sanciones;
  if (!data) return '';
  const list = data.sanciones.filter(s =>
    s.group === group.id && s.team === team && sancionVigente(group, s));
  if (!list.length) return '';
  return `
  <section class="team-sanciones" aria-label="Sancionados">
    <h2 class="section-title">Sancionados</h2>
    <div class="set-card">${list.map(s => sancionHTML(group, s, { showTeam: false })).join('')}</div>
  </section>`;
}

/* ---------------- pantallas ---------------- */

function renderClasificacion() {
  const group = groupById(state.groupId);
  const jornadaSel = Math.min(state.clasifJornada[group.id] || group.currentJornada,
    group.currentJornada);
  const rows = standingsAt(group, jornadaSel);

  const avanzada = state.clasifView === 'avanzada';
  const table = rows.length ? `
    <div class="table table-wide ${avanzada ? 'avanzada' : 'simple'}" role="table" aria-label="Clasificación de ${esc(group.label)}">
      <div class="trow thead" role="row">
        <span>#</span><span>Equipo</span><span class="pts">Pts</span><span class="num">J</span>
        <span class="num c-g">G</span><span class="num c-e2">E</span><span class="num c-p">P</span><span class="num" title="Incomparecencias">I</span><span class="num">GF</span><span class="num">GC</span><span class="num">DG</span><span class="num">GF/GC</span><span class="num" title="Sanción">SA</span><span class="num" title="Progreso">PR</span>
      </div>
      ${rows.map(s => `
      <button type="button" class="trow ${isFav(group.id, s.team) ? 'fav' : ''}"
              data-goto-team="${esc(group.id)}|${esc(s.team)}"
              aria-label="${s.pos}º ${esc(prettyName(s.team))}, ${s.pts} puntos. Ver equipo">
        <span class="pos mono">${s.pos}</span>
        <span class="team-name"><span class="tn">${esc(prettyName(s.team))}</span>${!avanzada && deductionOf(s).total
          ? `<em class="ded" title="${esc(deductionOf(s).text)}">−${deductionOf(s).total}</em>` : ''}</span>
        <span class="pts mono">${s.pts}</span>
        <span class="num mono">${s.j}</span>
        <span class="num mono c-g">${s.g}</span>
        <span class="num mono c-e2">${s.e}</span>
        <span class="num mono c-p">${s.p}</span>
        <span class="num mono ${s.i ? 'c-p' : ''}">${s.i || 0}</span>
        <span class="num mono">${s.gf}</span>
        <span class="num mono">${s.ga}</span>
        <span class="num mono dg ${s.dg > 0 ? 'pos-dg' : s.dg < 0 ? 'neg-dg' : ''}">${s.dg > 0 ? '+' : ''}${s.dg}</span>
        <span class="num mono">${s.ga ? (s.gf / s.ga).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</span>
        <span class="num mono ${s.sanc ? 'c-p' : ''}">${s.sanc ? '−' + s.sanc : 0}</span>
        <span class="num mono ${s.prog > 0 ? 'c-g' : s.prog < 0 ? 'c-p' : 'c-e2'}">${s.prog > 0 ? '↑' + s.prog : s.prog < 0 ? '↓' + Math.abs(s.prog) : '—'}</span>
      </button>`).join('')}
    </div>`
    : '<div class="empty">Todavía no hay clasificación de esta división.</div>';


  $app.innerHTML = `
    ${segHTML(group.id, `
      <button type="button" class="jchip jchip-btn" data-clasif-jornada
        aria-label="Jornada ${jornadaSel}. Cambiar de jornada">J${jornadaSel}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      <button type="button" class="info-btn" data-tiebreak-info aria-label="Cómo se desempata">
        <span aria-hidden="true">i</span>
      </button>
      ${viewSwitchHTML('clasif', state.clasifView)}`)}
    ${state.clasifView === 'evolucion' ? groupEvolutionHTML(group) : table}
`;
}

function defaultJornada(group) {
  const matches = sortedMatches(group);
  if (!matches.length) return group.currentJornada;
  // Jornada próxima = la primera cuya fecha principal (la de la mayoría de
  // sus partidos) aún no ha pasado. Un reprogramado suelto de una jornada
  // vieja que se juega este finde no convierte esa jornada en la próxima:
  // en 1ª hay partidos de la J2 y la J6 movidos al 19-20 dic y la próxima
  // de verdad es la J8; en 3ªB pasa igual con uno de la J4.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' })
    .format(new Date());
  const jornadas = [...new Set(matches.map(m => m.jornada))].sort((a, b) => a - b);
  for (const j of jornadas) {
    const counts = {};
    for (const m of matches) if (m.jornada === j) counts[m.date] = (counts[m.date] || 0) + 1;
    const principal = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    if (principal >= today) return j;
  }
  return jornadas[jornadas.length - 1];
}

function disclaimerHTML() {
  return `<p class="disclaimer">Información del Ayuntamiento de Pozuelo de Alarcón,
    actualizada los lunes y jueves. Los cambios de última hora pueden no estar
    reflejados. Para confirmar día, hora y campo, consulte la
    <a href="https://deportes.pozuelodealarcon.org/reservas/Home" target="_blank" rel="noopener">web oficial</a>.</p>`;
}

function jornadaPanelHTML(group, j) {
  if (j == null) return '';
  return sortedMatches(group).filter(m => m.jornada === j)
    .sort((a, b) => {
      const favA = isFav(group.id, a.home) || isFav(group.id, a.away) ? 0 : 1;
      const favB = isFav(group.id, b.home) || isFav(group.id, b.away) ? 0 : 1;
      return favA - favB;
    })
    .map(m => matchHTML(group, m, { highlightFav: true })).join('');
}

let pagerSettleToken = 0;
let pagerPending = null;
// Cambio de jornada sin re-render: la tira se desplaza desde donde está
// hasta centrar la elegida y el panel entra desde su lado. Vale igual
// para saltos cortos y largos, y en los extremos se queda al borde.
function updateJornadaChrome(target) {
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  state.jornadaByGroup[group.id] = target;
  saveVistas();
  const idx = jornadas.indexOf(target);
  const proxima = defaultJornada(group);
  const dates = [...new Set(sortedMatches(group)
    .filter(m => m.jornada === target).map(m => m.date))];
  const chip = $app.querySelector('.jchip-jornada');
  if (chip) {
    chip.className = 'jchip jchip-jornada' + (target === proxima ? ' is-next' : '');
    chip.textContent = `Jornada ${target}${dates.length === 1 ? ' · ' + prettyDate(dates[0]) : ''}${target === proxima ? ' · Próxima' : ''}`;
  }
  $app.querySelectorAll('[data-jornada-step]').forEach(btn => {
    btn.disabled = Number(btn.dataset.jornadaStep) < 0 ? idx <= 0 : idx >= jornadas.length - 1;
  });
  const box = $app.querySelector('.jchips');
  let active = null;
  $app.querySelectorAll('[data-jornada]').forEach(btn => {
    const on = Number(btn.dataset.jornada) === target;
    btn.setAttribute('aria-pressed', String(on));
    if (on) active = btn;
  });
  if (box && active) {
    const viewLeft = box.scrollLeft;
    const viewRight = viewLeft + box.clientWidth;
    if (active.offsetLeft < viewLeft + 8 || active.offsetLeft + active.offsetWidth > viewRight - 8) {
      const left = Math.max(0, Math.min(
        active.offsetLeft - (box.clientWidth - active.offsetWidth) / 2,
        box.scrollWidth - box.clientWidth));
      box.scrollTo({ left, behavior: 'smooth' });
    }
  }
  return { group, jornadas, idx };
}

function setJornadaInPlace(target, animatePanel = true) {
  pagerSettleToken++;
  pagerPending = null;
  const group0 = groupById(state.groupId);
  const jornadas0 = [...new Set(sortedMatches(group0).map(m => m.jornada))].sort((a, b) => a - b);
  const from = state.jornadaByGroup[group0.id];
  if (target === from || !jornadas0.includes(target)) return;
  const dir = Math.sign(jornadas0.indexOf(target) - jornadas0.indexOf(from));
  const { group, jornadas, idx } = updateJornadaChrome(target);
  const els = pagerEls();
  if (els) {
    els.panels[0].innerHTML = jornadaPanelHTML(group, jornadas[idx - 1]);
    els.panels[1].innerHTML = jornadaPanelHTML(group, target);
    els.panels[2].innerHTML = jornadaPanelHTML(group, jornadas[idx + 1]);
    els.track.style.transition = 'none';
    setPagerOffset(els, 0);
    const panel = els.panels[1];
    panel.classList.remove('panel-in-right', 'panel-in-left');
    if (animatePanel) {
      void panel.offsetWidth;
      panel.classList.add(dir > 0 ? 'panel-in-right' : 'panel-in-left');
    }
    sizePager();
  }
}

function renderSanciones() {
  const group = groupById(state.groupId);
  $app.innerHTML = `
    ${segHTML(group.id)}
    ${sancionesHTML(group)}`;
}

function renderPartidos() {
  const group = groupById(state.groupId);
  const matches = sortedMatches(group);
  const jornadas = [...new Set(matches.map(m => m.jornada))].sort((a, b) => a - b);

  if (!jornadas.length) {
    $app.innerHTML = `
      ${segHTML(group.id)}
      <div class="empty">Todavía no hay partidos de esta división.</div>`;
    return;
  }

  if (!jornadas.includes(state.jornadaByGroup[group.id])) {
    state.jornadaByGroup[group.id] = defaultJornada(group);
  }
  const jornada = state.jornadaByGroup[group.id];
  const idx = jornadas.indexOf(jornada);
  const proxima = defaultJornada(group);
  const panelHTML = j => jornadaPanelHTML(group, j);
  const dayMatches = matches.filter(m => m.jornada === jornada);
  const dates = [...new Set(dayMatches.map(m => m.date))];
  const esProxima = jornada === proxima;

  $app.innerHTML = `
    ${segHTML(group.id, `<span class="jchip jchip-jornada ${esProxima ? 'is-next' : ''}">Jornada ${jornada}${dates.length === 1 ? ' · ' + esc(prettyDate(dates[0])) : ''}${esProxima ? ' · Próxima' : ''}</span>`)}
    ${aplazadosHTML(group)}
    <div class="jornada-bar">
      <button type="button" class="arrow" data-jornada-step="-1" ${idx <= 0 ? 'disabled' : ''}
              aria-label="Jornada anterior">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <div class="jchips" role="group" aria-label="Jornada">
        ${jornadas.map(j => `<button type="button" data-jornada="${j}" class="${j === proxima ? 'is-next' : ''}"
          aria-pressed="${j === jornada}" aria-label="Jornada ${j}${j === proxima ? ', próxima' : ''}">J${j}</button>`).join('')}
      </div>
      <button type="button" class="arrow" data-jornada-step="1" ${idx >= jornadas.length - 1 ? 'disabled' : ''}
              aria-label="Jornada siguiente">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div class="pager" data-swipe-jornada>
      <div class="pager-track">
        <section class="pager-panel matches" aria-hidden="true" inert>${panelHTML(jornadas[idx - 1])}</section>
        <section class="pager-panel matches">${panelHTML(jornada)}</section>
        <section class="pager-panel matches" aria-hidden="true" inert>${panelHTML(jornadas[idx + 1])}</section>
      </div>
    </div>
    ${disclaimerHTML()}`;

  const chipsBox = $app.querySelector('.jchips');
  const activeChip = $app.querySelector('.jchips [aria-pressed="true"]');
  if (chipsBox && activeChip) {
    chipsBox.scrollLeft = Math.max(0, Math.min(
      activeChip.offsetLeft - (chipsBox.clientWidth - activeChip.offsetWidth) / 2,
      chipsBox.scrollWidth - chipsBox.clientWidth));
  }
  sizePager();
}

function renderEquipo() {
  const { groupId, team } = state.viewTeam;
  const group = groupById(groupId);
  const standing = standingOf(groupId, team);
  const fav = isFav(groupId, team);
  // Línea temporal por fecha: arriba el pasado, abajo el futuro. La vista
  // se ancla en el último jugado para verlo junto al próximo sin buscarlo.
  const teamMatches = byDate(group.matches || []).filter(m => m.home === team || m.away === team);
  const played = teamMatches.filter(m => m.homeGoals != null);
  const nextIndex = teamMatches.findIndex(m => m.homeGoals == null);
  const anchorIndex = nextIndex > 0 ? nextIndex - 1
    : nextIndex === 0 ? 0
    : teamMatches.length - 1;
  const form = played.slice(-5).map(m => {
    const gf = m.home === team ? m.homeGoals : m.awayGoals;
    const ga = m.home === team ? m.awayGoals : m.homeGoals;
    return gf > ga ? 'v' : gf < ga ? 'd' : 'e';
  });
  const formLabel = { v: 'Victoria', e: 'Empate', d: 'Derrota' };

  $app.innerHTML = `
    <div class="team-sticky">
    <div class="team-head">
      <h1>${esc(prettyName(team))}</h1>
      <button type="button" class="fav-star ${fav ? 'on' : ''}" data-follow
              aria-label="${fav ? 'Tu equipo' : 'Seguir a este equipo'}" aria-pressed="${fav}">
        <svg viewBox="0 0 24 24" fill="${fav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>
      </button>
    </div>
    <div class="team-meta-row">
      <div class="team-meta">
        <span>${esc(group.label)}${standing ? ` · ${standing.pos}º · ${standing.pts} pts` : ''}</span>
        ${form.length ? `<span class="form" aria-label="Racha">${form.map(f =>
          `<i class="${f}" title="${formLabel[f]}">${f.toUpperCase()}</i>`).join('')}</span>` : ''}
      </div>
      ${viewSwitchHTML('team', state.teamView)}
    </div>
    </div>
    ${state.teamView === 'stats' ? teamSancionesHTML(group, team) : ''}
    ${state.teamView === 'stats'
      ? teamGlanceHTML(group, team)
      : teamMatches.length
        ? `<div class="team-matches">${teamMatches.map((m, i) =>
            matchHTML(group, m, {
              showJornada: true,
              cls: 'team-match',
              anchor: i === anchorIndex,
              badge: i === nextIndex ? 'Próximo'
                : i === anchorIndex && nextIndex > 0 ? 'Último' : '',
            })).join('')}</div>`
        : '<div class="empty">Todavía no hay partidos de este equipo.</div>'}`;
}

const NOTIF_KEY = 'pozuelo-f7-notificaciones';
const REMINDER_STEPS = [5, 10, 15, 30, 45, 60, 90, 120, 180, 360, 720, 1440, 2880];
function reminderLabel(min) {
  if (min < 60) return `${min} min antes`;
  if (min < 1440) {
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} h ${m} min antes` : `${h} h antes`;
  }
  const d = min / 1440;
  return d === 1 ? '1 día antes' : `${d} días antes`;
}
function loadNotifPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(NOTIF_KEY) || '{}');
    const min = REMINDER_STEPS.includes(saved.recordatorioMin) ? saved.recordatorioMin
      : REMINDER_STEPS.includes(saved.recordatorio) ? saved.recordatorio : 60;
    return {
      cambios: saved.cambios !== false,
      recordatorioOn: saved.recordatorioOn != null ? !!saved.recordatorioOn : saved.recordatorio !== 0,
      recordatorioMin: min,
    };
  } catch (e) { return { cambios: true, recordatorioOn: true, recordatorioMin: 60 }; }
}
function saveNotifPrefs(prefs) {
  try { localStorage.setItem(NOTIF_KEY, JSON.stringify(prefs)); } catch (e) { /* sin persistencia */ }
}
function askNotifPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => { /* denegado */ });
  }
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstall = event;
  if (state.route === 'ajustes' && state.data) render(true);
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  if (state.route === 'ajustes' && state.data) render(true);
});
function installHTML() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '<div class="set-row"><div class="set-text"><b>Instalada</b></div><span class="check">✓</span></div>';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return `
    <div class="set-row"><div class="set-text"><b>Instalar en Android</b>
      <span>Menú ⋮ → Instalar aplicación</span></div>
      ${deferredInstall ? '<button type="button" class="mini-btn" data-install>Instalar</button>' : ''}
    </div>
    <div class="set-row"><div class="set-text"><b>Instalar en iPhone</b>
      <span>En Safari: Compartir → Añadir a pantalla de inicio</span></div></div>
    <div class="set-row"><div class="set-text"><b>Recibir avisos</b>
      <span>${ios ? 'Instálala primero y acepta los avisos' : 'Acepta los avisos al activarlos'}</span></div></div>`;
}
function renderAjustes() {
  const favGroup = groupById(state.favorite.groupId);
  const prefs = loadNotifPrefs();

  $app.innerHTML = `
    
    <h2 class="section-title">Tu equipo</h2>
    <button type="button" class="set-card set-team" data-open-picker>
      <span class="set-text"><b>${esc(prettyName(state.favorite.team))}</b>
      <span>${esc(favGroup.label)} División</span></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
    </button>
    <h2 class="section-title">Notificaciones</h2>
    <div class="set-card">
      <div class="set-row">
        <div class="set-text"><b>Cambios de hora, día o campo</b></div>
        <button type="button" class="switch ${prefs.cambios ? 'on' : ''}" role="switch" aria-checked="${prefs.cambios}"
                aria-label="Cambios de hora, día o campo" data-notif="cambios"><i></i></button>
      </div>
      <div class="set-row">
        <div class="set-text"><b>Recordatorio del partido</b></div>
        <button type="button" class="switch ${prefs.recordatorioOn ? 'on' : ''}" role="switch" aria-checked="${prefs.recordatorioOn}"
                aria-label="Recordatorio del partido" data-notif="recordatorio"><i></i></button>
      </div>
      ${prefs.recordatorioOn ? `
      <button type="button" class="set-row set-row-btn" data-reminder>
        <span class="set-text"><span>Cuánto antes</span></span>
        <span class="set-value">${esc(reminderLabel(prefs.recordatorioMin))}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>` : ''}
    </div>
    <h2 class="section-title">App</h2>
    <div class="set-card">${installHTML()}</div>
    <h2 class="section-title">Datos</h2>
    <div class="set-card">
      <div class="set-row set-inline"><b>Actualizado</b><span>${esc(prettyDateTime(state.data.updatedAt))}</span></div>
      <div class="set-row set-inline"><b>Temporada</b><span>${esc(state.data.season || '')}</span></div>
      <div class="set-row set-inline"><b>Versión</b><span>${VERSION}</span></div>
      <a class="set-row set-link" href="https://github.com/noepecker/pozuelo-f7" target="_blank" rel="noopener">
        <div class="set-text"><b>Código abierto</b><span>Colabora en GitHub</span></div>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </a>
    </div>`;
}

function renderError() {
  $app.innerHTML = `
    <div class="error-box" role="alert">
      <h2>No se han podido cargar los datos</h2>
      <p>Comprueba tu conexión y vuelve a intentarlo.</p>
      <button type="button" class="retry-btn" data-retry>Reintentar</button>
    </div>`;
}

/* ---------------- router y eventos ---------------- */

const PAGE_TITLES = { partidos: 'Partidos', clasificacion: 'Clasificación',
  equipo: 'Equipo', sanciones: 'Sanciones', ajustes: 'Ajustes' };
function render(preserveScroll = false) {
  if (!state.data) return;
  document.body.className = 'route-' + state.route;
  document.getElementById('page-title').textContent =
    PAGE_TITLES[state.route] || 'Clasificación';
  saveVistas();
  const scrollY = window.scrollY;
  document.querySelectorAll('.nav a').forEach(a => {
    const active = a.dataset.route === state.route;
    if (active && !a.hasAttribute('aria-current')) {
      a.setAttribute('aria-current', 'page');
      a.classList.remove('pop'); void a.offsetWidth; a.classList.add('pop');
    } else if (!active) a.removeAttribute('aria-current');
  });
  requestAnimationFrame(() => {
    const pill = document.querySelector('.nav-pill');
    const active = document.querySelector('.nav a[aria-current="page"]');
    if (pill && active) {
      pill.style.width = active.offsetWidth + 'px';
      pill.style.transform = `translateX(${active.offsetLeft - 6}px)`;
      pill.classList.add('ready');
    }
  });
  if (state.route === 'ajustes') renderAjustes();
  else if (state.route === 'sanciones') renderSanciones();
  else if (state.route === 'partidos') renderPartidos();
  else if (state.route === 'equipo') renderEquipo();
  else renderClasificacion();
  if (preserveScroll) {
    window.scrollTo(0, scrollY);
  } else if (state.route === 'equipo' && state.teamView === 'partidos') {
    const anchor = $app.querySelector('[data-team-anchor]');
    if (anchor) requestAnimationFrame(() =>
      anchor.scrollIntoView({ block: 'start', behavior: 'instant' }));
    else window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, 0);
  }
}

function routeFromHash() {
  const hash = location.hash.replace('#', '');
  state.route = ['partidos', 'equipo', 'ajustes', 'sanciones'].includes(hash) ? hash : 'clasificacion';
  if (state.route === 'equipo' && !state.keepViewTeam) {
    state.viewTeam = { ...state.favorite };
// La vista elegida se mantiene al actualizar la página.
try {
  const vistas = JSON.parse(localStorage.getItem('pozuelo-f7-vistas') || '{}');
  if (['partidos', 'stats'].includes(vistas.teamView)) state.teamView = vistas.teamView;
  if (['simple', 'avanzada', 'evolucion'].includes(vistas.clasifView)) state.clasifView = vistas.clasifView;
  if (vistas.groupId) state.groupId = vistas.groupId;
  if (vistas.jornadaByGroup) state.jornadaByGroup = vistas.jornadaByGroup;
  if (vistas.clasifJornada) state.clasifJornada = vistas.clasifJornada;
} catch { /* sin almacenamiento, vista por defecto */ }
function saveVistas() {
  try {
    localStorage.setItem('pozuelo-f7-vistas', JSON.stringify(
      { teamView: state.teamView, clasifView: state.clasifView,
        groupId: state.groupId, jornadaByGroup: state.jornadaByGroup,
        clasifJornada: state.clasifJornada }));
  } catch { /* no pasa nada */ }
}
  }
  state.keepViewTeam = false;
  render();
}

window.addEventListener('hashchange', routeFromHash);

/* Pager de jornadas en Partidos: el contenido sigue al dedo 1:1,
   se ve entrar la jornada vecina y al soltar hace snap suave. */
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let pagerDrag = null;
let suppressClickUntil = 0;

function pagerEls() {
  const pager = $app.querySelector('[data-swipe-jornada]');
  if (!pager) return null;
  return { pager, track: pager.querySelector('.pager-track'), panels: [...pager.querySelectorAll('.pager-panel')] };
}
function sizePager() {
  const els = pagerEls();
  if (!els) return;
  els.pager.style.height = els.panels[1].offsetHeight + 'px';
}
function pagerStep(els) { return els.panels[1].offsetWidth + 14; }
function setPagerOffset(els, dx) {
  const w = pagerStep(els);
  els.track.style.transform = `translate3d(${-w + dx}px, 0, 0)`;
  const p = Math.min(1, Math.abs(dx) / w);
  els.panels[1].style.opacity = String(1 - p * 0.35);
  const vecino = dx < 0 ? els.panels[2] : els.panels[0];
  vecino.style.opacity = String(0.65 + p * 0.35);
  const h0 = els.panels[1].offsetHeight;
  const h1 = vecino.offsetHeight || h0;
  els.pager.style.height = (h0 + (h1 - h0) * p) + 'px';
}
function finishPagerSettle() {
  if (!pagerPending) return;
  const { dir, next } = pagerPending;
  pagerPending = null;
  pagerSettleToken++;
  const els = pagerEls();
  if (!els || dir === 0) return;
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  const idx = jornadas.indexOf(next);
  // Rotar los paneles existentes en vez de reescribirlos: el que se ve
  // no se toca, solo se rellena el nuevo vecino.
  if (dir > 0) {
    const recycled = els.panels[0];
    els.track.appendChild(recycled);
    recycled.innerHTML = jornadaPanelHTML(group, jornadas[idx + 1]);
  } else {
    const recycled = els.panels[2];
    els.track.insertBefore(recycled, els.panels[0]);
    recycled.innerHTML = jornadaPanelHTML(group, jornadas[idx - 1]);
  }
  const els2 = pagerEls();
  els2.panels.forEach((panel, i) => {
    panel.style.transition = 'none';
    panel.style.opacity = '';
    if (i === 1) { panel.removeAttribute('aria-hidden'); panel.removeAttribute('inert'); }
    else { panel.setAttribute('aria-hidden', 'true'); panel.setAttribute('inert', ''); }
  });
  els2.track.style.transition = 'none';
  els2.pager.style.transition = 'none';
  setPagerOffset(els2, 0);
  sizePager();
}
function settlePager(dir) {
  const els = pagerEls();
  if (!els) return;
  finishPagerSettle();
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  const idx = jornadas.indexOf(state.jornadaByGroup[group.id]);
  const next = jornadas[idx + dir];
  if (dir !== 0 && next == null) dir = 0;
  if (reducedMotion()) {
    if (dir !== 0) setJornadaInPlace(next, false);
    else setPagerOffset(els, 0);
    return;
  }
  // Estado, chip y tira cambian ya, a la vez que el panel se desliza.
  if (dir !== 0) updateJornadaChrome(next);
  pagerPending = { dir, next };
  const token = ++pagerSettleToken;
  const w = pagerStep(els);
  els.track.style.transition = 'transform .3s cubic-bezier(.22,1,.36,1)';
  els.pager.style.transition = 'height .3s cubic-bezier(.22,1,.36,1)';
  els.panels.forEach(p => { p.style.transition = 'opacity .3s ease'; });
  setPagerOffset(els, dir === 0 ? 0 : -dir * w);
  const finish = () => { if (token === pagerSettleToken) finishPagerSettle(); };
  els.track.addEventListener('transitionend', finish, { once: true });
  setTimeout(finish, 380);
}
function goJornada(dir) {
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  const idx = jornadas.indexOf(state.jornadaByGroup[group.id]);
  if (jornadas[idx + dir] == null) return;
  settlePager(dir);
}

document.addEventListener('pointerdown', event => {
  if (state.route !== 'partidos' || event.pointerType === 'mouse' && event.button !== 0) return;
  const pager = event.target.closest('[data-swipe-jornada]');
  if (!pager) return;
  finishPagerSettle(); // encadenar rápido: el anterior se completa al instante
  const els = pagerEls();
  // Agarrar a mitad de animación: se congela donde va y sigue al dedo.
  const matrix = new DOMMatrixReadOnly(getComputedStyle(els.track).transform);
  const w = pagerStep(els);
  els.track.style.transition = 'none';
  els.pager.style.transition = 'none';
  els.panels.forEach(p => { p.style.transition = 'none'; });
  pagerDrag = {
    id: event.pointerId, x0: event.clientX, y0: event.clientY,
    base: matrix.m41 + w, dx: matrix.m41 + w, locked: null,
    samples: [{ x: event.clientX, t: performance.now() }],
  };
  setPagerOffset(els, pagerDrag.dx);
});
document.addEventListener('pointermove', event => {
  if (!pagerDrag || event.pointerId !== pagerDrag.id) return;
  const dx = event.clientX - pagerDrag.x0;
  const dy = event.clientY - pagerDrag.y0;
  if (!pagerDrag.locked) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    pagerDrag.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (pagerDrag.locked === 'y') { pagerDrag = null; return; }
  }
  const els = pagerEls();
  if (!els) { pagerDrag = null; return; }
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  const idx = jornadas.indexOf(state.jornadaByGroup[group.id]);
  let total = pagerDrag.base + dx;
  // Resistencia en los extremos: no hay jornada más allá.
  if ((total > 0 && idx <= 0) || (total < 0 && idx >= jornadas.length - 1)) total *= 0.35;
  pagerDrag.dx = total;
  pagerDrag.samples.push({ x: event.clientX, t: performance.now() });
  pagerDrag.samples = pagerDrag.samples.filter(s => performance.now() - s.t < 120);
  setPagerOffset(els, total);
});
function endPagerDrag(event, cancelled = false) {
  if (!pagerDrag || event.pointerId !== pagerDrag.id) return;
  const drag = pagerDrag;
  pagerDrag = null;
  if (drag.locked !== 'x') { if (drag.base) settlePager(0); return; }
  suppressClickUntil = performance.now() + 350;
  const els = pagerEls();
  const w = els ? els.pager.clientWidth : 360;
  const s = drag.samples;
  const velocity = s.length > 1 ? (s[s.length - 1].x - s[0].x) / Math.max(1, s[s.length - 1].t - s[0].t) : 0;
  let dir = 0;
  if (!cancelled) {
    if (drag.dx < -w * 0.18 || velocity < -0.45) dir = 1;
    else if (drag.dx > w * 0.18 || velocity > 0.45) dir = -1;
  }
  settlePager(dir);
}
document.addEventListener('pointerup', event => endPagerDrag(event));
document.addEventListener('pointercancel', event => endPagerDrag(event, true));


// Swipe entre vistas en Equipo y Clasificación: el contenido sigue al
// dedo y la cabecera fija no se mueve. En la tabla avanzada manda su
// scroll; solo al llegar al límite, seguir arrastrando cambia de vista.
let viewDrag = null;
function viewSwipeTargets() {
  return [...$app.children].filter(el =>
    !el.classList.contains('division-row') && !el.classList.contains('team-sticky') && !el.classList.contains('nav') && !el.classList.contains('top'));
}
function animarEntradaVista(dir) {
  if (!dir) return;
  const pill = document.querySelector('.view-switch .view-pill');
  if (pill) {
    pill.style.transition = 'none';
    pill.style.setProperty('--pill-progress', -dir);
    requestAnimationFrame(() => {
      pill.style.transition = 'transform .38s cubic-bezier(.34,1.18,.64,1)';
      pill.style.setProperty('--pill-progress', 0);
    });
  }
  viewSwipeTargets().forEach(el => {
    el.animate([
      { transform: `translateX(${dir * 60}px)`, opacity: .4 },
      { transform: 'translateX(0)', opacity: 1 }
    ], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
  });
}
function setSwitchDrag(dx) {
  const sw = document.querySelector('.view-switch');
  const pill = sw?.querySelector('.view-pill');
  if (!pill) return;
  const progress = Math.max(-1, Math.min(1, -dx / innerWidth));
  pill.style.transition = 'none';
  pill.style.setProperty('--pill-progress', progress);
}
function clearSwitchDrag() {
  const pill = document.querySelector('.view-switch .view-pill');
  if (!pill) return;
  pill.style.transition = '';
  pill.style.setProperty('--pill-progress', 0);
}
function setViewDragOffset(dx) {
  setViewGhostOffset(dx);
  setSwitchDrag(dx);
  viewSwipeTargets().forEach(el => {
    el.style.transition = 'none';
    el.style.transform = dx ? `translateX(${dx}px)` : '';
    el.style.opacity = '';
  });
}
function clearViewDragOffset(animate = true) {
  clearSwitchDrag();
  if (viewGhost) {
    const ghost = viewGhost;
    ghost.style.transition = animate ? 'transform .28s cubic-bezier(.22,1,.36,1)' : 'none';
    setViewGhostOffset(0);
    setTimeout(() => { ghost.remove(); if (viewGhost === ghost) viewGhost = null; }, 300);
  }
  viewSwipeTargets().forEach(el => {
    el.style.transition = animate ? 'transform .28s cubic-bezier(.22,1,.36,1), opacity .28s ease' : 'none';
    el.style.transform = '';
    el.style.opacity = '';
  });
}

let viewGhost = null;
function makeViewGhost(dir) {
  removeViewGhost();
  const vistas = state.route === 'equipo' ? ['partidos', 'stats'] : ['simple', 'avanzada', 'evolucion'];
  const key = state.route === 'equipo' ? 'teamView' : 'clasifView';
  const next = vistas[vistas.indexOf(state[key]) + dir];
  if (!next) return;
  const targets = viewSwipeTargets();
  if (!targets.length) return;
  const top = targets[0].getBoundingClientRect().top;
  const current = state[key];
  const scrollAntes = window.scrollY;
  state[key] = next;
  render(true);
  window.scrollTo(0, scrollAntes);
  const html = viewSwipeTargets().map(el => el.outerHTML).join('');
  let ghostShiftY = 0;
  let ghostTopEquipo = null;
  if (state.route === 'equipo') {
    const first = viewSwipeTargets()[0];
    const firstTop = first ? first.getBoundingClientRect().top : top;
    ghostTopEquipo = 0;
    if (next === 'partidos') {
      const anchor = $app.querySelector('[data-team-anchor]');
      if (anchor) ghostShiftY = 240.375 - (anchor.getBoundingClientRect().top - firstTop);
    } else if (first) {
      const docTop = firstTop + window.scrollY;
      const maxScroll = document.documentElement.scrollHeight - innerHeight;
      ghostShiftY = docTop - Math.max(0, Math.min(70, maxScroll)) - 4;
    }
  }
  state[key] = current;
  render(true);
  window.scrollTo(0, scrollAntes);
  viewGhost = document.createElement('div');
  viewGhost.className = 'view-ghost';
  viewGhost.innerHTML = html;
  viewGhost.style.setProperty('--ghost-shift-y', ghostShiftY + 'px');
  let ghostTop = ghostTopEquipo !== null ? ghostTopEquipo : top;
  viewGhost.style.top = ghostTop + 'px';
  viewGhost.dataset.dir = dir;
  document.body.appendChild(viewGhost);
  setViewGhostOffset(0);
}
function setViewGhostOffset(dx) {
  if (!viewGhost) return;
  const dir = Number(viewGhost.dataset.dir);
  viewGhost.style.transform = `translate(calc(${dir * 100}% + ${dir * 16 + dx}px), var(--ghost-shift-y, 0px))`;
}
function removeViewGhost() {
  if (viewGhost) viewGhost.remove();
  viewGhost = null;
}
document.addEventListener('pointerdown', event => {
  if (viewDrag && event.pointerId !== viewDrag.id) { clearViewDragOffset(); viewDrag = null; return; }
  if (!['equipo', 'clasificacion'].includes(state.route)) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (event.target.closest('dialog, input, select, textarea, .view-switch')) return;
  const table = event.target.closest('.table-wide.avanzada');
  viewDrag = {
    id: event.pointerId, x0: event.clientX, y0: event.clientY, locked: null,
    table, tableScroll0: table ? table.scrollLeft : 0, samples: [{x:event.clientX,t:performance.now()}],
    fromFixed: !table,
  };
});
document.addEventListener('pointermove', event => {
  if (!viewDrag || event.pointerId !== viewDrag.id) return;
  const dx = event.clientX - viewDrag.x0;
  const dy = event.clientY - viewDrag.y0;
  if (!viewDrag.locked) {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    if (Math.abs(dx) <= Math.abs(dy) * .8) { viewDrag = null; return; }
    viewDrag.locked = 'x';
    makeViewGhost(dx < 0 ? 1 : -1);
  }
  if (viewDrag.table) {
    const t = viewDrag.table;
    const max = t.scrollWidth - t.clientWidth;
    const wanted = viewDrag.tableScroll0 - dx;
    const clamped = Math.max(0, Math.min(max, wanted));
    t.scrollLeft = clamped;
    const over = clamped - wanted; // arrastre más allá del límite
    viewDrag.dx = over;
    viewDrag.fromTable = true;
    viewDrag.samples.push({x:event.clientX,t:performance.now()});
    viewDrag.samples = viewDrag.samples.filter(sm => performance.now()-sm.t < 110);
    setViewDragOffset(over * .5);
    return;
  }
  const vistas = state.route === 'equipo' ? ['partidos', 'stats'] : ['simple', 'avanzada', 'evolucion'];
  const key = state.route === 'equipo' ? 'teamView' : 'clasifView';
  const hayVecina = vistas[vistas.indexOf(state[key]) + (dx < 0 ? 1 : -1)];
  viewDrag.dx = hayVecina ? dx : dx * .32;
  viewDrag.samples.push({x:event.clientX,t:performance.now()});
  viewDrag.samples = viewDrag.samples.filter(sm => performance.now()-sm.t < 110);
  setViewDragOffset(viewDrag.dx);
});
document.addEventListener('pointerup', event => {
  if (!viewDrag || event.pointerId !== viewDrag.id) return;
  const dx = viewDrag.dx || 0;
  const locked = viewDrag.locked;
  const fromTable = viewDrag.fromTable;
  const samples = viewDrag.samples || [];
  viewDrag = null;
  const velocity = samples.length > 1
    ? (samples[samples.length-1].x - samples[0].x) / Math.max(1, samples[samples.length-1].t - samples[0].t) : 0;
  const projected = fromTable ? dx : dx + velocity * 160;
  const umbral = fromTable ? 120 : 56;
  if (locked !== 'x' || Math.abs(projected) < umbral) {
    clearViewDragOffset();
    // Inercia del scroll de la tabla, como el nativo.
    const table = document.querySelector('.table-wide.avanzada');
    if (fromTable && table && Math.abs(velocity) > .08) {
      let v = -velocity * 16;
      const step = () => {
        table.scrollLeft += v;
        v *= .94;
        if (Math.abs(v) > .4) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    return;
  }
  const dir = projected < 0 ? 1 : -1;
  let changed = false;
  if (state.route === 'equipo') {
    const vistas = ['partidos', 'stats'];
    const next = vistas[vistas.indexOf(state.teamView) + dir];
    if (next) { state.teamView = next; changed = true; }
  } else {
    const vistas = ['simple', 'avanzada', 'evolucion'];
    const next = vistas[vistas.indexOf(state.clasifView) + dir];
    if (next) { state.clasifView = next; changed = true; }
  }
  if (!changed) { clearViewDragOffset(); return; }
  suppressClickUntil = 0;
  saveVistas();
  const pill = document.querySelector('.view-switch .view-pill');
  if (pill) {
    const desde = Number(pill.style.getPropertyValue('--pill-progress')) || 0;
    pill.style.transition = 'none';
    pill.style.transformOrigin = dir > 0 ? 'right center' : 'left center';
    const pos = v => `translateX(calc((${getComputedStyle(pill.parentElement).getPropertyValue('--pill-i')} + ${Math.max(-1, Math.min(1, v))}) * (100% + 2px))) scaleX(${1 + v * v * .12})`;
    pill.animate([
      { transform: pos(desde) },
      { transform: pos(dir * 1.08), offset: .45 },
      { transform: pos(dir * .97), offset: .68 },
      { transform: pos(dir * 1.02), offset: .84 },
      { transform: pos(dir).replace(/scaleX\([\d.]+\)/, 'scaleX(1)') }
    ], { duration: Math.max(220, 380 - Math.abs(velocity) * 90), easing: 'ease-out', fill: 'forwards' });
    pill.style.setProperty('--pill-progress', dir);
  }
  const width = innerWidth;
  const dur = Math.max(220, Math.min(380, 380 - Math.abs(velocity) * 90));
  viewSwipeTargets().forEach(el => {
    el.style.transition = `transform ${dur}ms cubic-bezier(.22,1,.36,1), opacity ${dur}ms ease`;
    el.style.transform = `translateX(${-dir * width}px)`;
  });
  if (viewGhost) {
    viewGhost.style.transition = `transform ${dur}ms cubic-bezier(.22,1,.36,1)`;
    viewGhost.style.transform = 'translate(0, var(--ghost-shift-y, 0px))';
  }
  setTimeout(() => {
  document.body.classList.add('switching-view');
  render(true);
  setTimeout(() => document.body.classList.remove('switching-view'), 80);
  if (state.route === 'equipo' && state.teamView === 'partidos') {
    const anchor = $app.querySelector('[data-team-anchor]');
    if (anchor) anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo(0, 70);
  } else if (state.route === 'equipo') {
    window.scrollTo(0, 70);
  } else {
    window.scrollTo(0, 0);
  }
  removeViewGhost();
  }, dur);
});
document.addEventListener('pointercancel', () => {
  if (viewDrag) clearViewDragOffset();
  viewDrag = null;
});

document.addEventListener('click', event => {
  if (performance.now() < suppressClickUntil && !event.target.closest('.nav') && event.target.closest('[data-swipe-jornada], main')) return;
  if (event.target.closest('[data-division-picker]')) {
    const list = document.getElementById('division-list');
    list.innerHTML = state.data.groups.map(g => `
      <button type="button" class="division-opt ${g.id === state.groupId ? 'is-active' : ''}"
        data-group="${esc(g.id)}" aria-pressed="${g.id === state.groupId}">
        <span>${esc(g.label)} División</span>
        ${g.id === state.groupId ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' : ''}
      </button>`).join('');
    document.getElementById('division-picker').showModal();
    return;
  }
  const groupBtn = event.target.closest('[data-group]');
  if (groupBtn) {
    state.groupId = groupBtn.dataset.group;
    const picker = document.getElementById('division-picker');
    if (picker.open) closeSheet(picker);
    render();
    return;
  }
  const jornadaBtn = event.target.closest('[data-jornada]');
  if (jornadaBtn) {
    setJornadaInPlace(Number(jornadaBtn.dataset.jornada));
    return;
  }
  const stepBtn = event.target.closest('[data-jornada-step]');
  if (stepBtn && !stepBtn.disabled) {
    goJornada(Number(stepBtn.dataset.jornadaStep));
    return;
  }
  if (event.target.closest('[data-clasif-jornada]')) {
    const group = groupById(state.groupId);
    const sel = Math.min(state.clasifJornada[group.id] || group.currentJornada,
      group.currentJornada);
    document.getElementById('jornada-grid').innerHTML =
      Array.from({ length: group.currentJornada }, (_, i) => i + 1).map(j =>
        `<button type="button" data-pick-jornada="${j}" aria-pressed="${j === sel}"
          class="${j === group.currentJornada ? 'is-actual' : ''}"
          aria-label="Jornada ${j}${j === group.currentJornada ? ', actual' : ''}">J${j}</button>`).join('');
    document.getElementById('jornada-picker')?.showModal();
    return;
  }
  const pickJ = event.target.closest('[data-pick-jornada]');
  if (pickJ) {
    state.clasifJornada[state.groupId] = Number(pickJ.dataset.pickJornada);
    closeSheet(document.getElementById('jornada-picker'));
    render();
    return;
  }
  const artBtn = event.target.closest('[data-articulo]');
  if (artBtn) {
    const ref = artBtn.dataset.articulo;
    const base = ref.startsWith('5.') ? ref.split('.').slice(0, 2).join('.') : ref.split('.')[0];
    const art = state.sanciones?.articulos?.[base];
    if (art) {
      // Apartado concreto (23.1.e -> 23.1) si el artículo lo trae.
      const apartado = ref.split('.').slice(0, 2).join('.');
      let texto = art.texto, titulo = `Artículo ${base}. ${art.titulo}`;
      if (apartado !== base) {
        const escRe = apartado.replace('.', '\.');
        const m = art.texto.match(new RegExp(
          '(^|\\n)\\s*(' + escRe + '\\. [^\\n]*)\\n([\\s\\S]*?)(?=\\n\\s*' + base + '\\.\\d+\\. |$)'));
        if (m) { titulo = `Artículo ${apartado}`; texto = m[2] + '\n' + m[3]; }
      }
      document.getElementById('articulo-title').textContent = titulo;
      // El PDF parte las líneas a mitad de frase: se rehilvana en párrafos.
      const parrafos = [];
      for (const raw of texto.split('\n')) {
        const linea = raw.trim();
        if (!linea) continue;
        const esApartado = /^\d+(\.\d+)*\./.test(linea);
        const esLetra = /^[a-z]\)/.test(linea);
        const prev = parrafos[parrafos.length - 1];
        if (!prev || esApartado || esLetra || /[.:;]$/.test(prev) ||
            /^\d+(\.\d+)*\./.test(prev)) parrafos.push(linea);
        else parrafos[parrafos.length - 1] = prev + ' ' + linea;
      }
      document.getElementById('articulo-body').innerHTML =
        parrafos.map(l => `<p>${esc(l)}</p>`).join('');
      document.getElementById('articulo-info').showModal();
    }
    return;
  }
  const aplToggle = event.target.closest('[data-aplazados-toggle]');
  if (aplToggle) {
    const open = aplToggle.getAttribute('aria-expanded') === 'true';
    aplToggle.setAttribute('aria-expanded', String(!open));
    aplToggle.closest('.aplazados')?.classList.toggle('open', !open);
    return;
  }
  const vedBtn = event.target.closest('[data-ved]');
  if (vedBtn) {
    const [key, v, e, d, gf, ga, pts, p] = vedBtn.dataset.ved.split('|');
    document.getElementById('ved-title').textContent = key;
    document.getElementById('ved-body').innerHTML = `
      <div class="ved-rows">
        <div><i class="v"></i>Victorias<b>${v}</b></div>
        <div><i class="e"></i>Empates<b>${e}</b></div>
        <div><i class="d"></i>Derrotas<b>${d}</b></div>
      </div>
      <p class="ved-foot">${p} partidos · ${gf}-${ga} goles · ${fmt1(pts / p)} pts/partido</p>`;
    document.getElementById('ved-info')?.showModal();
    return;
  }
  if (event.target.closest('[data-tiebreak-info]')) {
    document.getElementById('tiebreak-info')?.showModal();
    return;
  }
  const evoBtn = event.target.closest('[data-evo-team]');
  if (evoBtn) {
    const group = groupById(state.groupId);
    const rows = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);
    let sel = state.evoSelected ? [...state.evoSelected]
      : rows.slice(0, 6).map(r => r.team);
    if (state.favorite.groupId === group.id && !sel.includes(state.favorite.team)) sel.push(state.favorite.team);
    const team = evoBtn.dataset.evoTeam;
    if (sel.includes(team)) { if (sel.length > 1) sel = sel.filter(t => t !== team); }
    else if (sel.length < 8) sel.push(team);
    state.evoSelected = sel;
    const y = scrollY;
    render();
    scrollTo(0, y);
    return;
  }
  const clasifViewBtn = event.target.closest('[data-clasif-view]');
  if (clasifViewBtn) {
    const vistas = ['simple', 'avanzada', 'evolucion'];
    const dir = vistas.indexOf(clasifViewBtn.dataset.clasifView) - vistas.indexOf(state.clasifView);
    state.clasifView = clasifViewBtn.dataset.clasifView;
    saveVistas();
    render(true);
    animarEntradaVista(dir);
    return;
  }
  const teamViewBtn = event.target.closest('[data-team-view]');
  if (teamViewBtn) {
    const vistas = ['partidos', 'stats'];
    const dir = vistas.indexOf(teamViewBtn.dataset.teamView) - vistas.indexOf(state.teamView);
    state.teamView = teamViewBtn.dataset.teamView;
    saveVistas();
    render(true);
    animarEntradaVista(dir);
    // La cabecera queda en el mismo sitio: si la vista nueva es corta y el
    // scroll se recorta, se baja lo justo para que siga pegada arriba.
    if (window.scrollY < 70) window.scrollTo(0, 70);
    return;
  }
  const tipEl = event.target.closest('[data-tip]');
  if (tipEl) {
    const card = tipEl.closest('.ts-card');
    const out = card && card.querySelector('.ts-tip');
    card?.querySelectorAll('.is-tip').forEach(el => el.classList.remove('is-tip'));
    tipEl.classList.add('is-tip');
    if (out) { out.textContent = tipEl.dataset.tip; out.classList.add('on'); }
    return;
  }
  const gotoTeam = event.target.closest('[data-goto-team]');
  if (gotoTeam) {
    const [groupId, team] = gotoTeam.dataset.gotoTeam.split('|');
    state.viewTeam = { groupId, team };
    state.teamView = 'partidos';
    state.keepViewTeam = true;
    if (location.hash === '#equipo') render();
    else location.hash = 'equipo';
    return;
  }
  if (event.target.closest('[data-follow]')) {
    state.favorite = { ...state.viewTeam };
    saveFavorite();
    render(true);
    return;
  }
  if (event.target.closest('[data-open-picker]')) {
    openPicker();
    return;
  }
  const shareMatch = event.target.closest('[data-share-match]');
  if (shareMatch) {
    const [, home, away, date, time, field] = shareMatch.dataset.shareMatch.split('|');
    const text = `${prettyName(home)} – ${prettyName(away)} · ${prettyDate(date)}${time ? ' ' + time : ''} · ${prettyField(field)}`;
    const url = `${location.origin}${location.pathname}#partidos`;
    if (navigator.share) navigator.share({ title: 'Pozuelo F7', text, url }).catch(() => { /* cancelado */ });
    else if (navigator.clipboard) navigator.clipboard.writeText(`${text}
${url}`).catch(() => { /* sin portapapeles */ });
    return;
  }
  const notifBtn = event.target.closest('[data-notif]');
  if (notifBtn) {
    const prefs = loadNotifPrefs();
    if (notifBtn.dataset.notif === 'recordatorio') prefs.recordatorioOn = !prefs.recordatorioOn;
    else prefs.cambios = !prefs.cambios;
    saveNotifPrefs(prefs);
    if (prefs.cambios || prefs.recordatorioOn) askNotifPermission();
    render(true);
    return;
  }
  if (event.target.closest('[data-reminder]')) {
    openReminderPicker();
    return;
  }
  if (event.target.closest('[data-install]') && deferredInstall) {
    deferredInstall.prompt();
    deferredInstall.userChoice.then(() => { deferredInstall = null; render(true); });
    return;
  }
  if (event.target.closest('[data-retry]')) {
    // Hojas: tocar fuera cierra, con animación de salida.
function closeSheet(dialog) {
  if (!dialog || !dialog.open || dialog.classList.contains('closing')) return;
  dialog.classList.add('closing');
  setTimeout(() => { dialog.close(); dialog.classList.remove('closing'); }, 210);
}
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('click', event => {
    if (event.target === dialog) closeSheet(dialog);
  });
});

loadData();
  }
});

/* ---------------- selector de equipo ---------------- */

const $picker = document.getElementById('team-picker');
const $pickerList = document.getElementById('picker-list');
const $pickerSearch = document.getElementById('picker-search');

/* Con el teclado abierto, el viewport visual se encoge y se desplaza:
   la hoja se ancla a él para que buscador y opciones queden encima. */
function syncPickerViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  $picker.style.setProperty('--picker-height', `${vv.height}px`);
  $picker.style.setProperty('--picker-top', `${vv.offsetTop}px`);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncPickerViewport);
  window.visualViewport.addEventListener('scroll', syncPickerViewport);
}

function normalizeText(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function renderPickerList(query = '') {
  const q = normalizeText(query.trim());
  const blocks = state.data.groups.map(group => {
    const teams = (group.standings || [])
      .map(s => s.team)
      .filter(team => !q || normalizeText(prettyName(team)).includes(q) || normalizeText(team).includes(q));
    if (!teams.length) return '';
    return `
    <div class="picker-group">
      <h3>${esc(group.label)} División</h3>
      ${teams.map(team => {
        const current = isFav(group.id, team);
        return `<button type="button" class="picker-item ${current ? 'current' : ''}"
                        data-pick="${esc(group.id)}|${esc(team)}" aria-pressed="${current}">
                  <span>${esc(prettyName(team))}</span>
                  ${current ? '<span class="check" aria-hidden="true">✓</span>' : ''}
                </button>`;
      }).join('')}
    </div>`;
  }).join('');
  $pickerList.innerHTML = blocks || '<div class="picker-empty">Ningún equipo con ese nombre.</div>';
}

function openPicker() {
  document.getElementById('picker-title').textContent =
    state.needsPick ? 'Elige tu equipo' : 'Tu equipo';
  $pickerSearch.value = '';
  renderPickerList();
  syncPickerViewport();
  if (typeof $picker.showModal === 'function') $picker.showModal();
  else $picker.setAttribute('open', '');
}

function closePicker() {
  if (state.needsPick) { state.needsPick = false; saveFavorite(); }
  $picker.close();
}
document.getElementById('picker-close').addEventListener('click', closePicker);
$picker.addEventListener('cancel', () => {
  if (state.needsPick) { state.needsPick = false; saveFavorite(); }
});
$picker.addEventListener('click', event => {
  if (event.target === $picker) closePicker();
  const pick = event.target.closest('[data-pick]');
  if (pick) {
    const [groupId, team] = pick.dataset.pick.split('|');
    state.favorite = { groupId, team };
    state.viewTeam = { groupId, team };
    state.groupId = groupId;
    state.needsPick = false;
    saveFavorite();
    $picker.close();
    render(true);
  }
});
$pickerSearch.addEventListener('input', () => {
  renderPickerList($pickerSearch.value);
  $pickerList.scrollTop = 0;
});

const $reminderPicker = document.getElementById('reminder-picker');
const $reminderRange = document.getElementById('reminder-range');
const $reminderValue = document.getElementById('reminder-value');
function openReminderPicker() {
  const prefs = loadNotifPrefs();
  $reminderRange.value = Math.max(0, REMINDER_STEPS.indexOf(prefs.recordatorioMin));
  $reminderValue.textContent = reminderLabel(REMINDER_STEPS[$reminderRange.value]);
  if (typeof $reminderPicker.showModal === 'function') $reminderPicker.showModal();
  else $reminderPicker.setAttribute('open', '');
}
$reminderRange.addEventListener('input', () => {
  const min = REMINDER_STEPS[Number($reminderRange.value)];
  $reminderValue.textContent = reminderLabel(min);
  const prefs = loadNotifPrefs();
  prefs.recordatorioMin = min;
  saveNotifPrefs(prefs);
});
document.getElementById('reminder-close').addEventListener('click', () => $reminderPicker.close());
document.getElementById('tiebreak-close')?.addEventListener('click', () =>
  closeSheet(document.getElementById('tiebreak-info')));
document.getElementById('jornada-close')?.addEventListener('click', () =>
  closeSheet(document.getElementById('jornada-picker')));
document.getElementById('articulo-close')?.addEventListener('click', () =>
  closeSheet(document.getElementById('articulo-info')));
document.getElementById('ved-close')?.addEventListener('click', () =>
  closeSheet(document.getElementById('ved-info')));
document.querySelector('[data-close-division]')?.addEventListener('click', () =>
  closeSheet(document.getElementById('division-picker')));
$reminderPicker.addEventListener('click', event => {
  if (event.target === $reminderPicker) $reminderPicker.close();
});
$reminderPicker.addEventListener('close', () => render(true));

/* ---------------- carga de datos ---------------- */

async function loadData() {
  try {
    const res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.data = await res.json();
    fetch('sanciones.json', { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) { state.sanciones = d; render(true); } })
      .catch(() => {});
    if (!state.data.groups || !state.data.groups.length) throw new Error('Sin grupos');
    if (!state.data.groups.some(g => g.id === state.groupId)) {
      state.groupId = state.data.groups[0].id;
    }
    const syncAge = Date.now() - new Date(state.data.updatedAt).getTime();
    const syncStale = syncAge > 7 * 24 * 60 * 60 * 1000;
    $updated.innerHTML = `<span class="sync-dot${syncStale ? ' is-stale' : ''}"></span>` +
      `Sync · ${prettyDateTime(state.data.updatedAt).replace(/^\w+ /, '')}`;
    $source.textContent = state.data.source
      ? `Ayto. Pozuelo · ${state.data.season || ''}`
      : '';
    routeFromHash();
    if (state.needsPick) openPicker();
  } catch (e) {
    $updated.innerHTML = '<span>Actualizado</span><strong>—</strong>';
    renderError();
  }
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* la app funciona sin SW */ });
  });
}

// Hojas: tocar fuera cierra, con animación de salida.
function closeSheet(dialog) {
  if (!dialog || !dialog.open || dialog.classList.contains('closing')) return;
  dialog.classList.add('closing');
  setTimeout(() => { dialog.close(); dialog.classList.remove('closing'); }, 210);
}
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('click', event => {
    if (event.target === dialog) closeSheet(dialog);
  });
});

document.body.classList.add('first-load');
setTimeout(() => document.body.classList.remove('first-load'), 1200);
loadData();
