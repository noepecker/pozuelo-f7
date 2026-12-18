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
};
state.viewTeam = { ...state.favorite };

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

/* ---------------- pantallas ---------------- */

function renderClasificacion() {
  const group = groupById(state.groupId);
  const rows = [...(group.standings || [])].sort((a, b) => a.pos - b.pos);
  const prog = p => p === 0
    ? '<span class="prog same" aria-label="mantiene la posición">=</span>'
    : p > 0
      ? `<span class="prog up" aria-label="sube ${p}">↑${p}</span>`
      : `<span class="prog down" aria-label="baja ${-p}">↓${-p}</span>`;

  const table = rows.length ? `
    <div class="table" role="table" aria-label="Clasificación de ${esc(group.label)}">
      <div class="trow thead" role="row">
        <span>#</span><span>Equipo</span><span class="pts">Pts</span><span class="num">J</span><span class="num">DG</span>
      </div>
      ${rows.map(s => `
      <button type="button" class="trow ${isFav(group.id, s.team) ? 'fav' : ''}"
              data-goto-team="${esc(group.id)}|${esc(s.team)}"
              aria-label="${s.pos}º ${esc(prettyName(s.team))}, ${s.pts} puntos">
        <span class="pos mono">${s.pos}</span>
        <span class="team-name">${esc(prettyName(s.team))}${prog(s.prog || 0)}</span>
        <span class="pts mono">${s.pts}</span>
        <span class="num mono">${s.j}</span>
        <span class="num mono">${s.dg > 0 ? '+' : ''}${s.dg}</span>
      </button>`).join('')}
    </div>`
    : '<div class="empty">Todavía no hay clasificación de esta división.</div>';

  $app.innerHTML = `
    ${segHTML(group.id)}
    <div class="titlerow">
      <h1>Clasificación</h1>
      <span class="jchip">Jornada ${group.currentJornada}</span>
    </div>
    ${table}
    ${nextCardHTML(state.favorite.groupId, state.favorite.team)}`;
}

function defaultJornada(group) {
  const matches = sortedMatches(group);
  if (!matches.length) return group.currentJornada;
  // La jornada del partido sin jugar más próximo por fecha, para que un
  // reprogramado de este fin de semana no quede tapado por la jornada siguiente.
  const upcoming = byDate(matches).find(m => m.homeGoals == null);
  return upcoming ? upcoming.jornada : matches[matches.length - 1].jornada;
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
  const dayMatches = matches.filter(m => m.jornada === jornada);
  const dates = [...new Set(dayMatches.map(m => m.date))];

  $app.innerHTML = `
    ${segHTML(group.id)}
    <div class="titlerow">
      <h1>Partidos</h1>
      <span class="jchip">Jornada ${jornada}${dates.length === 1 ? ' · ' + esc(prettyDate(dates[0])) : ''}</span>
    </div>
    <div class="jornada-bar">
      <button type="button" class="arrow" data-jornada-step="-1" ${idx <= 0 ? 'disabled' : ''}
              aria-label="Jornada anterior">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <div class="jchips" role="group" aria-label="Jornada">
        ${jornadas.map(j => `<button type="button" data-jornada="${j}" aria-pressed="${j === jornada}">J${j}</button>`).join('')}
      </div>
      <button type="button" class="arrow" data-jornada-step="1" ${idx >= jornadas.length - 1 ? 'disabled' : ''}
              aria-label="Jornada siguiente">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div class="matches">
      ${dayMatches.map(m => matchHTML(group, m)).join('')}
    </div>`;

  const activeChip = $app.querySelector('.jchips [aria-pressed="true"]');
  if (activeChip) activeChip.scrollIntoView({ block: 'nearest', inline: 'center' });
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
    <div class="team-head">
      <h1>${esc(prettyName(team))}</h1>
      <button type="button" class="fav-star ${fav ? 'on' : ''}" data-follow
              aria-label="${fav ? 'Tu equipo' : 'Seguir a este equipo'}" aria-pressed="${fav}">
        <svg viewBox="0 0 24 24" fill="${fav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/></svg>
      </button>
    </div>
    ${form.length ? `
    <div class="form-row">
      <span class="form-label">Racha</span>
      <div class="form">${form.map(f =>
        `<i class="${f}" title="${formLabel[f]}" aria-label="${formLabel[f]}">${f.toUpperCase()}</i>`).join('')}
      </div>
    </div>` : ''}
    <h2 class="section-title">Partidos</h2>
    ${teamMatches.length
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
function loadNotifPrefs() {
  try {
    const { antes, ...saved } = JSON.parse(localStorage.getItem(NOTIF_KEY) || '{}');
    return { cambios: true, resultado: false, ...saved };
  } catch (e) { return { cambios: true, resultado: false }; }
}
function switchRow(key, title, sub, on) {
  return `<div class="set-row">
    <div class="set-text"><b>${title}</b><span>${sub}</span></div>
    <button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}"
            aria-label="${title}" data-notif="${key}"><i></i></button>
  </div>`;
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
      ${switchRow('cambios', 'Cambios de hora, día o campo', 'Si tu próximo partido se mueve', prefs.cambios)}
      ${switchRow('resultado', 'Resultado de tu equipo', 'Cuando se publique el marcador', prefs.resultado)}
    </div>
    <h2 class="section-title">Datos</h2>
    <div class="set-card">
      <div class="set-row"><div class="set-text"><b>Actualizado</b><span>${esc(prettyDate(state.data.updatedAt))}</span></div></div>
      <div class="set-row"><div class="set-text"><b>Temporada</b><span>${esc(state.data.season || '')}</span></div></div>
      <div class="set-row"><div class="set-text"><b>Fuente</b><span>${esc(state.data.source || '')}</span></div></div>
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
  } else if (state.route === 'equipo') {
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

document.addEventListener('click', event => {
  const groupBtn = event.target.closest('[data-group]');
  if (groupBtn) {
    state.groupId = groupBtn.dataset.group;
    render();
    return;
  }
  const jornadaBtn = event.target.closest('[data-jornada]');
  if (jornadaBtn) {
    state.jornadaByGroup[state.groupId] = Number(jornadaBtn.dataset.jornada);
    render();
    return;
  }
  const stepBtn = event.target.closest('[data-jornada-step]');
  if (stepBtn && !stepBtn.disabled) {
    const group = groupById(state.groupId);
    const jornadas = [...new Set(sortedMatches(group).map(m => m.jornada))].sort((a, b) => a - b);
    const idx = jornadas.indexOf(state.jornadaByGroup[group.id]);
    const next = jornadas[idx + Number(stepBtn.dataset.jornadaStep)];
    if (next != null) {
      state.jornadaByGroup[group.id] = next;
      render();
    }
    return;
  }
  const gotoTeam = event.target.closest('[data-goto-team]');
  if (gotoTeam) {
    const [groupId, team] = gotoTeam.dataset.gotoTeam.split('|');
    state.viewTeam = { groupId, team };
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
    prefs[notifBtn.dataset.notif] = !prefs[notifBtn.dataset.notif];
    try { localStorage.setItem(NOTIF_KEY, JSON.stringify(prefs)); } catch (e) { /* sin persistencia */ }
    render(true);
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
    render();
  }
});
$pickerSearch.addEventListener('input', () => renderPickerList($pickerSearch.value));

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
      ? `Datos: ${state.data.source} · Temporada ${state.data.season || ''}`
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
