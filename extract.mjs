// Extractor semanal de Pozuelo F7.
//
// Entra como invitado en la web municipal de deportes, igual que una persona:
// Inicio -> Consulta de encuentros / clasificaciones -> AYTO. POZUELO DEPORTES,
// elige temporada/deporte/categoría/grupo y pulsa Buscar. Lee las tablas del DOM
// y escribe data.json solo si la validación completa pasa; si algo falla, no toca
// el data.json anterior y deja debug-dump.json (+ debug.png) para diagnosticar.
//
// Uso: node extract.mjs [--out data.json]

import { chromium } from 'playwright';
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv.includes('--out')
  ? path.resolve(process.argv[process.argv.indexOf('--out') + 1])
  : path.join(ROOT, 'data.json');
const HOME = 'https://deportes.pozuelodealarcon.org/reservas/Home';

// Fijados a propósito: al cambiar de temporada hay que revisar grupos y jornadas.
const SEASON = '2026-2027';
const SPORT = 'FUTBOL 7';
const CATEGORY = 'SENIOR MASCULINO F7';
const GROUPS = [
  { id: '1', label: '1ª', name: 'F7 OPEN 1ª DIVISIÓN', teams: 20, matches: 190 },
  { id: '2', label: '2ª', name: 'F7 OPEN 2ª DIVISION', teams: 20, matches: 190 },
  { id: '3a', label: '3ªA', name: 'F7 3º DIV. GRUPO A', teams: 14, matches: 91 },
  { id: '3b', label: '3ªB', name: 'F7 3º DIV. GRUPO B', teams: 14, matches: 91 },
];

const debug = { steps: [] };
const log = (...a) => console.log('[extract]', ...a);
const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

function fail(msg) { throw new Error(msg); }

async function dumpStructure(page, label) {
  const info = await page.evaluate(() => {
    const c = (s) => (s || '').replace(/\s+/g, ' ').trim();
    return {
      url: location.origin + location.pathname,
      title: document.title,
      buttons: [...document.querySelectorAll('button, input[type=button], input[type=submit]')]
        .map(b => c(b.innerText || b.value)).filter(Boolean),
      selects: [...document.querySelectorAll('select')].map(s => ({
        id: s.id, name: s.name, options: s.options.length, value: s.value,
        sample: [...s.options].slice(0, 5).map(o => `${o.value} = ${o.text.trim()}`),
      })),
      tables: [...document.querySelectorAll('table')].map(t => ({ id: t.id, cls: String(t.className), rows: t.rows.length })),
    };
  }).catch(e => ({ error: String(e) }));
  debug.steps.push({ label, ...info });
  return info;
}

// Selecciona en el <select> que contiene una opción con ese texto exacto.
// (Los value de la web municipal son ids numéricos, no el texto visible.)
async function selectByValue(page, label, what) {
  const found = await page.evaluate((text) => {
    const sels = [...document.querySelectorAll('select')];
    for (let i = 0; i < sels.length; i++) {
      const opt = [...sels[i].options].findIndex(o => o.text.replace(/\s+/g, ' ').trim() === text);
      if (opt >= 0) return { select: i, option: opt };
    }
    return null;
  }, label);
  if (!found) fail(`No hay ningún desplegable con la opción «${label}» (${what})`);
  await page.locator('select').nth(found.select).selectOption({ index: found.option });
  await page.waitForTimeout(900);
  log(`seleccionado ${what}: ${label}`);
}

// Texto de la opción seleccionada en el desplegable de jornada
// (opciones tipo «7 (13/12/2026)»; el value es un id).
async function selectedJornadaLabel(page) {
  return page.evaluate(() => {
    for (const s of document.querySelectorAll('select')) {
      if ([...s.options].some(o => /^\d+\s*\(\d{2}\/\d{2}\/\d{4}\)$/.test(o.text.trim()))) {
        return s.selectedOptions[0]?.text.trim() || null;
      }
    }
    return null;
  });
}

async function openModule(page, cardText) {
  await page.goto(HOME, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2000);
  // Aceptar cookies si aparece
  const cookie = page.getByRole('button', { name: /acepto|aceptar/i }).first();
  if (await cookie.count().catch(() => 0)) { await cookie.click().catch(() => {}); await page.waitForTimeout(600); }
  // Si hay login, acceso de invitado
  const guest = page.getByText('Acceso no identificado', { exact: false }).first();
  if (await guest.count().catch(() => 0)) { await guest.click(); await page.waitForTimeout(2000); }
  await dumpStructure(page, 'home');
  await page.getByText(cardText, { exact: false }).first().click({ timeout: 30000 });
  await page.waitForTimeout(2500);
  const ayto = page.getByText('AYTO. POZUELO DEPORTES', { exact: false }).first();
  if (await ayto.count().catch(() => 0)) { await ayto.click(); await page.waitForTimeout(2000); }
  await page.waitForSelector('select', { timeout: 30000 });
  await dumpStructure(page, cardText);
}

async function chooseFilters(page, groupName) {
  await selectByValue(page, SEASON, 'temporada').catch(e => log('temporada:', e.message));
  await selectByValue(page, SPORT, 'deporte');
  await selectByValue(page, CATEGORY, 'categoría');
  await selectByValue(page, groupName, 'grupo');
}

async function searchAndReadTable(page, minRows) {
  await page.getByRole('button', { name: /buscar/i }).first().click({ timeout: 30000 });
  // Esperar a que las tablas sumen filas suficientes. Encuentros devuelve una
  // tabla por jornada (cabecera + partidos), no una sola tabla larga.
  await page.waitForFunction((min) => {
    const total = [...document.querySelectorAll('table')]
      .reduce((acc, t) => acc + t.rows.length, 0);
    return total >= min;
  }, minRows, { timeout: 90000 });
  await page.waitForTimeout(1200);
  const rows = await page.evaluate(() => {
    const c = (s) => (s || '').replace(/\s+/g, ' ').trim();
    return [...document.querySelectorAll('table')]
      .flatMap(t => [...t.rows].map(r => [...r.cells].map(cell => c(cell.innerText))));
  });
  log(`tablas leídas: ${rows.length} filas en total`);
  return rows;
}

function parseMatches(rows, group) {
  const matches = [];
  let jornada = null;
  for (const cells of rows) {
    const joined = cells.join(' ');
    const jm = joined.match(/^Jornada\s+(\d+)$/i) || (cells.length <= 2 && joined.match(/Jornada\s+(\d+)/i));
    if (jm) { jornada = parseInt(jm[1], 10); continue; }
    if (cells.length < 9) continue;
    // [nº, local, visitante, golesL, '-', golesV, fecha, hora, campo, estado?, '', editar]
    const [, home, away, hg, , ag, date, time, field] = cells;
    if (!home || !away || !/^\d{2}\/\d{2}\/\d{4}$/.test(date || '')) continue;
    if (jornada == null) fail(`${group.label}: partido sin jornada previa (${home} - ${away})`);
    const [dd, mm, yyyy] = date.split('/');
    const status = [cells[9], cells[10]].find(c => c && !/^\d+$/.test(c)) || '';
    matches.push({
      jornada,
      home, away,
      homeGoals: hg === '' || hg == null ? null : parseInt(hg, 10),
      awayGoals: ag === '' || ag == null ? null : parseInt(ag, 10),
      date: `${yyyy}-${mm}-${dd}`,
      time: /^\d{1,2}:\d{2}$/.test(time || '') ? time.padStart(5, '0') : '',
      field: field || '',
      status: /reprogramado|incomparecencia|aplazado|suspendido/i.test(status) ? status : '',
    });
  }
  return matches;
}

function parseStandings(rows, group) {
  const standings = [];
  for (const cells of rows) {
    // [pos, equipo, puntos, J, G, E, P, I, TF, TC, TF-TC, TF/TC, Sanc, Progreso]
    if (cells.length < 14) continue;
    const pos = parseInt(cells[0], 10);
    if (!Number.isFinite(pos) || !cells[1] || /equipos/i.test(cells[1])) continue;
    const n = (i) => parseInt(String(cells[i]).replace('+', ''), 10);
    const progRaw = clean(cells[13]);
    standings.push({
      pos, team: cells[1], pts: n(2), j: n(3), g: n(4), e: n(5), p: n(6), i: n(7),
      gf: n(8), ga: n(9), dg: n(10), sanc: n(12) || 0,
      prog: progRaw === '=' || progRaw === '' ? 0 : parseInt(progRaw, 10) || 0,
    });
  }
  standings.sort((a, b) => a.pos - b.pos);
  return standings;
}

function validate(groups) {
  for (const g of groups) {
    const cfg = GROUPS.find(x => x.id === g.id);
    if (g.standings.length !== cfg.teams)
      fail(`${g.label}: clasificación con ${g.standings.length} equipos, esperaba ${cfg.teams}`);
    if (g.matches.length !== cfg.matches)
      fail(`${g.label}: ${g.matches.length} partidos, esperaba ${cfg.matches}`);
    const teams = new Set(g.standings.map(s => s.team));
    if (teams.size !== cfg.teams) fail(`${g.label}: equipos duplicados en clasificación`);
    for (const m of g.matches) {
      if (!teams.has(m.home) || !teams.has(m.away))
        fail(`${g.label}: partido con equipo fuera de la clasificación (${m.home} - ${m.away})`);
      if ((m.homeGoals == null) !== (m.awayGoals == null))
        fail(`${g.label}: marcador a medias en ${m.home} - ${m.away}`);
    }
    for (const s of g.standings) {
      if ([s.pts, s.j, s.g, s.e, s.p, s.gf, s.ga].some(v => !Number.isFinite(v)))
        fail(`${g.label}: números no válidos en ${s.team}`);
      if (s.g + s.e + s.p > s.j) fail(`${g.label}: G+E+P > J en ${s.team}`);
    }
    if (!g.currentJornada) fail(`${g.label}: sin jornada actual`);
    log(`${g.label}: OK — ${g.standings.length} equipos, ${g.matches.length} partidos, jornada ${g.currentJornada}, líder ${g.standings[0].team} (${g.standings[0].pts})`);
  }
  const segunda = groups.find(g => g.id === '2');
  if (!segunda.standings.some(s => s.team === 'ACHUCHALE')) fail('ACHUCHALE no aparece en 2ª');
}

// Compara con el snapshot anterior: si un partido de los próximos 7 días ha
// cambiado de día, hora o campo, se marca para destacarlo en la app. La marca
// se conserva en extracciones siguientes hasta que el partido se juega.
function annotateChanges(groups, prev) {
  if (!prev?.groups) return 0;
  const key = (gid, m) => `${gid}|${m.jornada}|${m.home}|${m.away}`;
  const prevMap = new Map();
  for (const g of prev.groups) for (const m of g.matches || []) prevMap.set(key(g.id, m), m);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const horizon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const now = new Date().toISOString();
  let count = 0;
  for (const g of groups) {
    for (const m of g.matches) {
      if (m.homeGoals != null || m.date < today || m.date > horizon) continue;
      const before = prevMap.get(key(g.id, m));
      if (!before) continue;
      const items = ['date', 'time', 'field']
        .filter(f => before[f] && m[f] && before[f] !== m[f])
        .map(f => ({ what: f, from: before[f], to: m[f] }));
      if (items.length) {
        m.change = { detectedAt: now, items };
        count++;
        log(`cambio esta semana: ${g.label} ${m.home} - ${m.away}: ` +
            items.map(i => `${i.what} ${i.from} -> ${i.to}`).join(', '));
      } else if (before.change &&
                 Date.now() - new Date(before.change.detectedAt).getTime() < 7 * 864e5) {
        m.change = before.change;
        count++;
      }
    }
  }
  return count;
}

async function main() {
  const proxy = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.all_proxy;
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
    ...(proxy ? { proxy: { server: proxy } } : {}),
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  page.setDefaultTimeout(45000);

  try {
    const byId = Object.fromEntries(GROUPS.map(g => [g.id, { id: g.id, label: g.label, name: g.name, currentJornada: null, standings: [], matches: [] }]));

    // Encuentros: una búsqueda por grupo, temporada completa
    await openModule(page, 'Consulta de encuentros');
    for (const cfg of GROUPS) {
      await chooseFilters(page, cfg.name);
      const rows = await searchAndReadTable(page, cfg.matches);
      byId[cfg.id].matches = parseMatches(rows, cfg);
      await dumpStructure(page, `encuentros ${cfg.label}`);
    }

    // Clasificaciones: la jornada preseleccionada es la última disputada
    await openModule(page, 'Consulta de clasificaciones');
    for (const cfg of GROUPS) {
      await chooseFilters(page, cfg.name);
      const jornadaValue = await selectedJornadaLabel(page);
      const jm = (jornadaValue || '').match(/^(\d+)\s*\(/);
      if (jm) byId[cfg.id].currentJornada = parseInt(jm[1], 10);
      const rows = await searchAndReadTable(page, cfg.teams);
      byId[cfg.id].standings = parseStandings(rows, cfg);
      await dumpStructure(page, `clasificación ${cfg.label}`);
    }

    const groups = GROUPS.map(g => byId[g.id]);
    validate(groups);
    const prev = await readFile(OUT, 'utf8').then(t => JSON.parse(t)).catch(() => null);
    log(`partidos con cambio destacado esta semana: ${annotateChanges(groups, prev)}`);

    const data = {
      updatedAt: new Date().toISOString(),
      season: SEASON,
      source: 'Ayuntamiento de Pozuelo de Alarcón',
      groups,
    };
    const tmp = OUT + '.tmp';
    await writeFile(tmp, JSON.stringify(data, null, 1) + '\n');
    await rename(tmp, OUT);
    log(`data.json actualizado: ${OUT}`);
  } catch (err) {
    console.error('[extract] ERROR:', err.message);
    await dumpStructure(page, 'error').catch(() => {});
    await page.screenshot({ path: path.join(ROOT, 'debug.png'), fullPage: true }).catch(() => {});
    process.exitCode = 1;
  } finally {
    await writeFile(path.join(ROOT, 'debug-dump.json'), JSON.stringify(debug, null, 1) + '\n').catch(() => {});
    await browser.close().catch(() => {});
  }
}

await main();
