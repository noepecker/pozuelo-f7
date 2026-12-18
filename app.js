'use strict';

/* Pozuelo F7 — MVP estático.
   Datos en data.json (snapshot semanal). Router por hash:
   #clasificacion (inicial) · #partidos · #equipo
   Favorito en localStorage: { groupId, team } con el nombre tal cual viene en data.json. */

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
  clasifView: 'tabla',               // 'tabla' | 'stats'
  teamView: 'partidos',              // 'partidos' | 'stats'
  statsTeam: null,                   // equipo explorado en Estadísticas
  statsMetric: 'sede',
  pickerMode: 'favorite',            // 'favorite' | 'stats'
};
state.viewTeam = { ...state.favorite };
state.statsTeam = { ...state.favorite };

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
function standingOf(groupId, team) {
  return (groupById(groupId).standings || []).find(s => s.team === team) || null;
}

/* ---------------- piezas comunes ---------------- */

function segHTML(activeId) {
  return `<div class="seg" role="group" aria-label="División">${state.data.groups.map(g =>
    `<button type="button" data-group="${esc(g.id)}" aria-pressed="${g.id === activeId}">${esc(g.label)}</button>`
  ).join('')}</div>`;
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
  <article class="match ${favMatch ? 'fav' : ''} ${m.change ? 'changed' : ''} ${opts.cls || ''}"${opts.anchor ? ' data-team-anchor' : ''}>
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

const STAT_METRICS = [
  { id: 'sede', label: 'Por sede', short: 'Sede', group: 'Equipo' },
  { id: 'hora', label: 'Por hora exacta', short: 'Hora', group: 'Equipo' },
  { id: 'condicion', label: 'Local / visitante', short: 'Local / visit.', group: 'Equipo' },
  { id: 'resumen', label: 'Resumen', short: 'Resumen', group: 'Equipo' },
  { id: 'liga-sede', label: 'Liga por sede', short: 'Liga · sede', group: 'Liga' },
  { id: 'liga-hora', label: 'Liga por hora exacta', short: 'Liga · hora', group: 'Liga' },
];

function sedeOf(field) {
  const f = String(field || '');
  if (f.startsWith('VC')) return 'Valle de las Cañas';
  if (f.startsWith('PRADILLO')) return 'Pradillo';
  if (f.startsWith('CARLOS RUIZ')) return 'Carlos Ruiz';
  return f ? prettyField(f) : 'Sin campo';
}
function fmt1(n) {
  return n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}
function playedMatches(group) {
  return byDate(group.matches || []).filter(m => m.homeGoals != null && m.awayGoals != null);
}
function aggregateTeam(group, team, keyFn) {
  const map = new Map();
  for (const m of playedMatches(group)) {
    if (m.home !== team && m.away !== team) continue;
    const key = keyFn(m);
    const gf = m.home === team ? m.homeGoals : m.awayGoals;
    const ga = m.home === team ? m.awayGoals : m.homeGoals;
    const r = map.get(key) || { key, p: 0, v: 0, e: 0, d: 0, gf: 0, ga: 0, pts: 0 };
    r.p += 1; r.gf += gf; r.ga += ga;
    if (gf > ga) { r.v += 1; r.pts += 3; } else if (gf === ga) { r.e += 1; r.pts += 1; } else r.d += 1;
    map.set(key, r);
  }
  return [...map.values()];
}
function aggregateLeague(group, keyFn) {
  const map = new Map();
  for (const m of playedMatches(group)) {
    const key = keyFn(m);
    const r = map.get(key) || { key, p: 0, goals: 0 };
    r.p += 1; r.goals += m.homeGoals + m.awayGoals;
    map.set(key, r);
  }
  return [...map.values()];
}
function recordText(r) {
  return `${r.p} ${r.p === 1 ? 'partido' : 'partidos'} · ${r.gf}-${r.ga}`;
}
function barRowsHTML(rows, max) {
  if (!rows.length) return '<div class="empty">Todavía no hay partidos jugados.</div>';
  return rows.map(r => `
    <div class="bar-row">
      <span class="bar-label">${esc(r.label)}<small>${esc(r.detail)}</small></span>
      ${r.segments
        ? `<span class="seg-bar" aria-hidden="true">${r.segments.map(([cls, n]) =>
            n ? `<i class="${cls}" style="flex:${n}"></i>` : '').join('')}</span>`
        : `<span class="bar" aria-hidden="true"><i style="width:${Math.max(4, Math.round(r.value / max * 100))}%"></i></span>`}
      <output>${esc(r.display)}</output>
    </div>`).join('');
}
function statsCardHTML(group, team) {
  const metric = STAT_METRICS.find(m => m.id === state.statsMetric) || STAT_METRICS[0];
  let title = metric.label;
  let unit = 'pts/partido';
  let body = '';

  if (metric.id === 'resumen') {
    const ms = playedMatches(group).filter(m => m.home === team || m.away === team);
    const gfOf = m => m.home === team ? m.homeGoals : m.awayGoals;
    const gaOf = m => m.home === team ? m.awayGoals : m.homeGoals;
    const gf = ms.reduce((a, m) => a + gfOf(m), 0);
    const ga = ms.reduce((a, m) => a + gaOf(m), 0);
    const clean = ms.filter(m => gaOf(m) === 0).length;
    const scored = ms.filter(m => gfOf(m) > 0).length;
    const margins = ms.map(m => gfOf(m) - gaOf(m));
    const best = ms[margins.indexOf(Math.max(...margins))];
    const worst = ms[margins.indexOf(Math.min(...margins))];
    const score = m => m ? `${prettyName(m.home)} ${m.homeGoals}-${m.awayGoals} ${prettyName(m.away)}` : '—';
    unit = `${ms.length} partidos`;
    const rows = [
      ['Goles a favor por partido', ms.length ? fmt1(gf / ms.length) : '—'],
      ['Goles en contra por partido', ms.length ? fmt1(ga / ms.length) : '—'],
      ['Porterías a cero', String(clean)],
      ['Partidos marcando', `${scored} de ${ms.length}`],
      ['Mayor victoria', score(best)],
      ['Mayor derrota', score(worst)],
    ];
    body = rows.map(([k, v]) =>
      `<div class="stat-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  } else if (metric.id.startsWith('liga-')) {
    unit = 'goles/partido · ' + group.label;
    const keyFn = metric.id === 'liga-sede' ? m => sedeOf(m.field) : m => m.time || 'Sin hora';
    const rows = aggregateLeague(group, keyFn)
      .sort((a, b) => metric.id === 'liga-hora'
        ? String(a.key).localeCompare(String(b.key))
        : b.goals / b.p - a.goals / a.p)
      .map(r => ({
        label: r.key,
        detail: `${r.p} partidos`,
        value: r.goals / r.p,
        display: fmt1(r.goals / r.p),
      }));
    body = barRowsHTML(rows, Math.max(...rows.map(r => r.value), 1));
  } else {
    const keyFn = metric.id === 'sede' ? m => sedeOf(m.field)
      : metric.id === 'hora' ? m => m.time || 'Sin hora'
      : m => m.home === team ? 'Local' : 'Visitante';
    const rows = aggregateTeam(group, team, keyFn)
      .sort((a, b) => metric.id === 'hora'
        ? String(a.key).localeCompare(String(b.key))
        : b.pts / b.p - a.pts / a.p || b.p - a.p)
      .map(r => ({
        label: r.key,
        detail: recordText(r),
        segments: [['v', r.v], ['e', r.e], ['d', r.d]],
        value: r.pts / r.p,
        display: fmt1(r.pts / r.p),
      }));
    body = barRowsHTML(rows, 3);
  }

  return `
  <section class="stats-card" aria-label="${esc(title)}">
    <div class="stats-head">
      ${metric.id !== 'resumen' && !metric.id.startsWith('liga-')
        ? '<span class="legend"><i class="v"></i>V<i class="e"></i>E<i class="d"></i>D</span>' : '<span></span>'}
      <span>${esc(unit)}</span>
    </div>
    ${body}
  </section>`;
}
function metricSelectorHTML() {
  const metric = STAT_METRICS.find(m => m.id === state.statsMetric) || STAT_METRICS[0];
  return `
    <button type="button" class="selector-btn" data-stats-metric aria-label="Cambiar estadística">
      <span>${esc(metric.short || metric.label)}</span>
      <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
    </button>`;
}
function viewSwitchHTML(kind, active) {
  const opts = kind === 'clasif'
    ? [['tabla', 'Tabla', '<path d="M4 5h16M4 12h16M4 19h16M9 5v14"/>'],
       ['stats', 'Estadísticas', '<path d="M5 20V10M12 20V4M19 20v-7"/>']]
    : [['partidos', 'Partidos', '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
       ['stats', 'Estadísticas', '<path d="M5 20V10M12 20V4M19 20v-7"/>']];
  return `<div class="view-switch" role="group" aria-label="Vista">${opts.map(([id, label, icon]) => `
    <button type="button" data-${kind}-view="${id}" aria-pressed="${active === id}" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>
    </button>`).join('')}</div>`;
}

/* ---------------- pantallas ---------------- */

function renderClasificacion() {
  const group = groupById(state.groupId);
  const rows = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);

  const table = rows.length ? `
    <div class="table table-wide" role="table" aria-label="Clasificación de ${esc(group.label)}">
      <div class="trow thead" role="row">
        <span>#</span><span>Equipo</span><span class="pts">Pts</span><span class="num">J</span>
        <span class="num">G</span><span class="num">E</span><span class="num">P</span><span class="num">DG</span>
      </div>
      ${rows.map(s => `
      <button type="button" class="trow ${isFav(group.id, s.team) ? 'fav' : ''}"
              data-goto-team="${esc(group.id)}|${esc(s.team)}"
              aria-label="${s.pos}º ${esc(prettyName(s.team))}, ${s.pts} puntos. Ver equipo">
        <span class="pos mono">${s.pos}</span>
        <span class="team-name">${esc(prettyName(s.team))}</span>
        <span class="pts mono">${s.pts}</span>
        <span class="num mono">${s.j}</span>
        <span class="num mono">${s.g}</span>
        <span class="num mono">${s.e}</span>
        <span class="num mono">${s.p}</span>
        <span class="num mono">${s.dg > 0 ? '+' : ''}${s.dg}</span>
      </button>`).join('')}
    </div>`
    : '<div class="empty">Todavía no hay clasificación de esta división.</div>';

  if (state.statsTeam.groupId !== group.id) {
    state.statsTeam = isFav(group.id, state.favorite.team)
      ? { ...state.favorite }
      : { groupId: group.id, team: rows[0]?.team || state.favorite.team };
  }
  const stats = `
    <div class="selector-row">
      <button type="button" class="selector-btn selector-team" data-stats-team aria-label="Cambiar equipo">
        <span>${esc(prettyName(state.statsTeam.team))}</span>
        <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
      </button>
      ${metricSelectorHTML()}
    </div>
    ${statsCardHTML(group, state.statsTeam.team)}`;

  $app.innerHTML = `
    ${segHTML(group.id)}
    <div class="titlerow">
      <h1>Clasificación</h1>
      <span class="jchip">J${group.currentJornada}</span>
    </div>
    ${viewSwitchHTML('clasif', state.clasifView)}
    ${state.clasifView === 'stats' ? stats : table + nextCardHTML(state.favorite.groupId, state.favorite.team)}`;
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

function renderPartidos() {
  const group = groupById(state.groupId);
  const matches = sortedMatches(group);
  const jornadas = [...new Set(matches.map(m => m.jornada))].sort((a, b) => a - b);

  if (!jornadas.length) {
    $app.innerHTML = `
      ${segHTML(group.id)}
      <div class="titlerow"><h1>Partidos</h1><span class="jchip">${esc(group.label)}</span></div>
      <div class="empty">Todavía no hay partidos de esta división.</div>`;
    return;
  }

  if (!jornadas.includes(state.jornadaByGroup[group.id])) {
    state.jornadaByGroup[group.id] = defaultJornada(group);
  }
  const jornada = state.jornadaByGroup[group.id];
  const idx = jornadas.indexOf(jornada);
  const proxima = defaultJornada(group);
  const panelHTML = j => {
    if (j == null) return '';
    return matches.filter(m => m.jornada === j)
      .sort((a, b) => {
        const favA = isFav(group.id, a.home) || isFav(group.id, a.away) ? 0 : 1;
        const favB = isFav(group.id, b.home) || isFav(group.id, b.away) ? 0 : 1;
        return favA - favB;
      })
      .map(m => matchHTML(group, m)).join('');
  };
  const dayMatches = matches.filter(m => m.jornada === jornada);
  const dates = [...new Set(dayMatches.map(m => m.date))];
  const esProxima = jornada === proxima;

  $app.innerHTML = `
    ${segHTML(group.id)}
    <div class="titlerow">
      <h1>Partidos</h1>
      <span class="jchip ${esProxima ? 'is-next' : ''}">Jornada ${jornada}${dates.length === 1 ? ' · ' + esc(prettyDate(dates[0])) : ''}${esProxima ? ' · Próxima' : ''}</span>
    </div>
    <div class="jornada-bar">
      <button type="button" class="arrow" data-jornada-step="-1" ${idx <= 0 ? 'disabled' : ''}
              aria-label="Jornada anterior">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <div class="jchips" role="group" aria-label="Jornada">
        ${jornadas.map(j => `<button type="button" data-jornada="${j}" class="${j === proxima ? 'is-next' : ''}"
          aria-pressed="${j === jornada}" aria-label="Jornada ${j}${j === proxima ? ', próxima' : ''}">J${j}${j === proxima ? '<span class="next-dot" aria-hidden="true"></span>' : ''}</button>`).join('')}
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
    </div>`;

  const activeChip = $app.querySelector('.jchips [aria-pressed="true"]');
  if (activeChip) activeChip.scrollIntoView({ block: 'nearest', inline: 'center' });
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
    ${state.teamView === 'stats'
      ? `<div class="selector-row selector-single">${metricSelectorHTML()}</div>
         ${statsCardHTML(group, team)}`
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
  const how = ios
    ? 'Compartir → Añadir a pantalla de inicio'
    : 'Menú ⋮ → Instalar aplicación';
  return `
    <div class="set-row"><div class="set-text"><b>Instalar la app</b><span>${how}</span></div>
      ${deferredInstall ? '<button type="button" class="mini-btn" data-install>Instalar</button>' : ''}
    </div>
    <div class="set-row"><div class="set-text"><b>Recibir avisos</b>
      <span>${ios ? 'Instálala primero y acepta los avisos' : 'Acepta los avisos al activarlos'}</span></div></div>`;
}
function renderAjustes() {
  const favGroup = groupById(state.favorite.groupId);
  const prefs = loadNotifPrefs();

  $app.innerHTML = `
    <div class="titlerow"><h1>Ajustes</h1></div>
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
      <div class="set-row"><div class="set-text"><b>Actualizado</b><span>${esc(prettyDate(state.data.updatedAt))}</span></div></div>
      <div class="set-row"><div class="set-text"><b>Temporada</b><span>${esc(state.data.season || '')}</span></div></div>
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

function render(preserveScroll = false) {
  if (!state.data) return;
  const scrollY = window.scrollY;
  document.querySelectorAll('.nav a').forEach(a => {
    if (a.dataset.route === state.route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (state.route === 'ajustes') renderAjustes();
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
  state.route = ['partidos', 'equipo', 'ajustes'].includes(hash) ? hash : 'clasificacion';
  if (state.route === 'equipo' && !state.keepViewTeam) {
    state.viewTeam = { ...state.favorite };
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
function settlePager(dir) {
  // dir: 1 siguiente, -1 anterior, 0 quedarse
  const els = pagerEls();
  if (!els) return;
  const group = groupById(state.groupId);
  const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
  const idx = jornadas.indexOf(state.jornadaByGroup[group.id]);
  const next = jornadas[idx + dir];
  if (dir !== 0 && next == null) dir = 0;
  if (reducedMotion()) {
    if (dir !== 0) { state.jornadaByGroup[group.id] = next; render(true); }
    else setPagerOffset(els, 0);
    return;
  }
  const w = pagerStep(els);
  els.track.style.transition = 'transform .34s cubic-bezier(.22,1,.36,1)';
  els.pager.style.transition = 'height .34s cubic-bezier(.22,1,.36,1)';
  els.panels.forEach(p => { p.style.transition = 'opacity .34s ease'; });
  setPagerOffset(els, dir === 0 ? 0 : -dir * w);
  let done = false;
  const finish = () => {
    if (done) return; done = true;
    els.track.removeEventListener('transitionend', finish);
    if (dir !== 0) { state.jornadaByGroup[group.id] = next; render(true); }
  };
  els.track.addEventListener('transitionend', finish);
  setTimeout(finish, 420);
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

document.addEventListener('click', event => {
  if (performance.now() < suppressClickUntil && event.target.closest('[data-swipe-jornada]')) return;
  const groupBtn = event.target.closest('[data-group]');
  if (groupBtn) {
    state.groupId = groupBtn.dataset.group;
    render();
    return;
  }
  const jornadaBtn = event.target.closest('[data-jornada]');
  if (jornadaBtn) {
    const target = Number(jornadaBtn.dataset.jornada);
    const group = groupById(state.groupId);
    const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
    const dir = jornadas.indexOf(target) - jornadas.indexOf(state.jornadaByGroup[group.id]);
    if (dir === 1 || dir === -1) goJornada(dir);
    else if (dir !== 0) { state.jornadaByGroup[group.id] = target; render(true); }
    return;
  }
  const stepBtn = event.target.closest('[data-jornada-step]');
  if (stepBtn && !stepBtn.disabled) {
    goJornada(Number(stepBtn.dataset.jornadaStep));
    return;
  }
  const clasifViewBtn = event.target.closest('[data-clasif-view]');
  if (clasifViewBtn) {
    state.clasifView = clasifViewBtn.dataset.clasifView;
    render(true);
    return;
  }
  const teamViewBtn = event.target.closest('[data-team-view]');
  if (teamViewBtn) {
    state.teamView = teamViewBtn.dataset.teamView;
    render();
    return;
  }
  if (event.target.closest('[data-stats-team]')) {
    openPicker('stats');
    return;
  }
  if (event.target.closest('[data-stats-metric]')) {
    openMetricPicker();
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
    openPicker('favorite');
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
        const current = state.pickerMode === 'stats'
          ? state.statsTeam.groupId === group.id && state.statsTeam.team === team
          : isFav(group.id, team);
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

function openPicker(mode = 'favorite') {
  state.pickerMode = mode;
  document.getElementById('picker-title').textContent =
    mode === 'stats' ? 'Equipo' : state.needsPick ? 'Elige tu equipo' : 'Tu equipo';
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
    if (state.pickerMode === 'stats') {
      state.statsTeam = { groupId, team };
      state.groupId = groupId;
    } else {
      state.favorite = { groupId, team };
      state.viewTeam = { groupId, team };
      state.statsTeam = { groupId, team };
      state.groupId = groupId;
      state.needsPick = false;
      saveFavorite();
    }
    $picker.close();
    render(true);
  }
});
$pickerSearch.addEventListener('input', () => {
  renderPickerList($pickerSearch.value);
  $pickerList.scrollTop = 0;
});

/* ---------------- selector de estadística ---------------- */

const $optionPicker = document.getElementById('option-picker');
const $optionList = document.getElementById('option-list');

let optionPick = null;
function openOptions(title, blocks, currentId, onPick) {
  document.getElementById('option-title').textContent = title;
  optionPick = onPick;
  $optionList.innerHTML = blocks.map(block => `
    <div class="picker-group">
      ${block.title ? `<h3>${esc(block.title)}</h3>` : ''}
      ${block.options.map(o => `
        <button type="button" class="picker-item ${String(currentId) === String(o.id) ? 'current' : ''}"
                data-option="${esc(o.id)}" aria-pressed="${String(currentId) === String(o.id)}">
          <span>${esc(o.label)}</span>
          ${String(currentId) === String(o.id) ? '<span class="check" aria-hidden="true">✓</span>' : ''}
        </button>`).join('')}
    </div>`).join('');
  if (typeof $optionPicker.showModal === 'function') $optionPicker.showModal();
  else $optionPicker.setAttribute('open', '');
}
function openMetricPicker() {
  const groups = [...new Set(STAT_METRICS.map(m => m.group))];
  openOptions('Estadística',
    groups.map(group => ({ title: group, options: STAT_METRICS.filter(m => m.group === group) })),
    state.statsMetric,
    id => { state.statsMetric = id; });
}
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
$reminderPicker.addEventListener('click', event => {
  if (event.target === $reminderPicker) $reminderPicker.close();
});
$reminderPicker.addEventListener('close', () => render(true));
document.getElementById('option-close').addEventListener('click', () => $optionPicker.close());
$optionPicker.addEventListener('click', event => {
  if (event.target === $optionPicker) $optionPicker.close();
  const btn = event.target.closest('[data-option]');
  if (btn) {
    if (optionPick) optionPick(btn.dataset.option);
    $optionPicker.close();
    render(true);
  }
});

/* ---------------- carga de datos ---------------- */

async function loadData() {
  try {
    const res = await fetch('data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.data = await res.json();
    if (!state.data.groups || !state.data.groups.length) throw new Error('Sin grupos');
    if (!state.data.groups.some(g => g.id === state.groupId)) {
      state.groupId = state.data.groups[0].id;
    }
    $updated.innerHTML = `<span>Actualizado</span><strong>${esc(prettyDate(state.data.updatedAt))}</strong>`;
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

loadData();
