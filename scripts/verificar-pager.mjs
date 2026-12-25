// Verificación del pager nativo con gestos táctiles reales (CDP
// Input.dispatchTouchEvent) y mediciones de geometría en píxeles.
// Uso: node scripts/verificar-pager.mjs [--capturas]
// Sale con código 1 si alguna aserción falla. No forma parte de
// `npm test` porque necesita el Chromium de Playwright; en CI lo
// ejecuta el workflow de tests tras instalarlo.
import { chromium } from 'playwright';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CAPTURAS = process.argv.includes('--capturas');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const data = await readFile(path.join(ROOT, p));
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream',
      'cache-control': 'no-store' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
if (CAPTURAS) await mkdir(path.join(ROOT, 'previews'), { recursive: true });

const fallos = [];
const medidas = {};
function check(nombre, ok, detalle) {
  if (!ok) fallos.push(`${nombre}: ${detalle}`);
  return ok;
}
const cerca = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

async function newPage({ width = 412, height = 915, hash = 'clasificacion', vistas = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height },
    hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(v => {
    localStorage.setItem('pozuelo-f7-favorito', JSON.stringify({ groupId: '2', team: 'ACHUCHALE' }));
    localStorage.setItem('pozuelo-f7-vistas', JSON.stringify(v));
  }, vistas);
  const page = await ctx.newPage();
  page.on('pageerror', e => fallos.push('pageerror: ' + e.message));
  await page.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
  await page.waitForFunction(() =>
    document.querySelector('[data-snap-pager], main .table, main .matches, main .set-card, main .sancion, main .empty'));
  await page.waitForTimeout(650);
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}
const touch = (cdp, type, pts) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })) });
async function drag(cdp, page, x0, y0, x1, y1, { steps = 16, stepMs = 16, holdMs = 0, release = true } = {}) {
  await touch(cdp, 'touchStart', [[x0, y0]]);
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, 'touchMove', [[x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps]]);
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  if (holdMs) await page.waitForTimeout(holdMs);
  if (release) await touch(cdp, 'touchEnd', []);
}
// Un solo gesto con pausa a mitad para medir y fotografiar sin soltar.
async function dragConMitad(cdp, page, x0, y, xmid, x1, enMitad) {
  await touch(cdp, 'touchStart', [[x0, y]]);
  const pasos = 14;
  for (let i = 1; i <= pasos; i++) {
    await touch(cdp, 'touchMove', [[x0 + (xmid - x0) * i / pasos, y]]);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(120);
  await enMitad();
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, 'touchMove', [[xmid + (x1 - xmid) * i / 10, y]]);
    await page.waitForTimeout(14);
  }
  await touch(cdp, 'touchEnd', []);
}
async function tap(cdp, page, x, y) {
  await touch(cdp, 'touchStart', [[x, y]]);
  await page.waitForTimeout(60);
  await touch(cdp, 'touchEnd', []);
}
const rects = (page, sels) => page.evaluate(sels => {
  const o = { scrollY, hash: location.hash,
    title: document.getElementById('page-title').textContent,
    teamHead: document.querySelector('.team-head h1')?.textContent || null };
  for (const [k, s] of Object.entries(sels)) {
    const el = document.querySelector(s);
    if (!el) { o[k] = null; continue; }
    const r = el.getBoundingClientRect();
    o[k] = { left: +r.left.toFixed(2), right: +r.right.toFixed(2), top: +r.top.toFixed(2),
      bottom: +r.bottom.toFixed(2), width: +r.width.toFixed(2), height: +r.height.toFixed(2) };
    if (el.classList.contains('avanzada'))
      o[k].scroll = { left: el.scrollLeft, max: el.scrollWidth - el.clientWidth, top: el.scrollTop };
    if (el.hasAttribute('data-snap-pager')) o[k].scrollLeft = el.scrollLeft;
  }
  o.pressed = [...document.querySelectorAll('.view-switch button')]
    .map(b => b.getAttribute('aria-pressed'));
  return o;
}, sels);
async function startRec(page) {
  await page.evaluate(() => {
    window.__rec = [];
    const step = () => {
      const q = s => document.querySelector(s);
      const R = el => { if (!el) return null; const r = el.getBoundingClientRect();
        return { l: +r.left.toFixed(2), r: +r.right.toFixed(2), t: +r.top.toFixed(2),
          w: +r.width.toFixed(2), h: +r.height.toFixed(2) }; };
      window.__rec.push({ nav: R(q('.nav')), pill: R(q('.view-pill')), sw: R(q('.view-switch')),
        pagerLeft: q('[data-snap-pager]')?.scrollLeft ?? null, scrollY });
      if (window.__recOn) requestAnimationFrame(step);
    };
    window.__recOn = true; requestAnimationFrame(step);
  });
}
async function stopRec(page) {
  const rec = await page.evaluate(() => { window.__recOn = false; return window.__rec; });
  const navTops = [...new Set(rec.map(s => s.nav?.t).filter(v => v != null))];
  const pill = rec.map(s => s.pill).filter(Boolean);
  const sw = rec.map(s => s.sw).filter(Boolean);
  let maxJump = 0;
  for (let i = 1; i < pill.length; i++)
    maxJump = Math.max(maxJump, Math.abs(pill[i].l - pill[i - 1].l), Math.abs(pill[i].r - pill[i - 1].r));
  return { frames: rec.length, navTops,
    pillLeftMin: pill.length ? Math.min(...pill.map(r => r.l)) : null,
    pillRightMax: pill.length ? Math.max(...pill.map(r => r.r)) : null,
    swLeft: sw[0]?.l, swRight: sw[0]?.r, pillMaxFrameJump: +maxJump.toFixed(2),
    pagerLefts: rec.map(s => s.pagerLeft).filter(v => v != null) };
}
const foto = async (page, nombre) => {
  if (CAPTURAS) await page.screenshot({ path: path.join(ROOT, 'previews', nombre + '.png') });
};

/* Equipo: swipe rápido stats->calendario, navbar quieto y toque siguiente */
for (const destino of ['nav', 'gear', 'equipo']) {
  const { ctx, page, cdp } = await newPage({ hash: 'equipo',
    vistas: { teamView: 'stats', clasifView: 'simple', groupId: '2' } });
  const antes = await rects(page, { nav: '.nav' });
  await startRec(page);
  await drag(cdp, page, 70, 520, 330, 520, { steps: 7, stepMs: 11 });
  if (destino === 'nav') await tap(cdp, page, 60, 865);
  else if (destino === 'gear') await tap(cdp, page, 372, 44);
  else { await page.waitForTimeout(700); await tap(cdp, page, 120, 300); }
  await page.waitForTimeout(900);
  const rec = await stopRec(page);
  const despues = await rects(page, { nav: '.nav', anchor: '[data-team-anchor]' });
  medidas[`equipo-rapido+toque-${destino}`] = { antes, rec, despues };
  check(`navbar quieto (${destino})`, rec.navTops.length === 1 && cerca(rec.navTops[0], antes.nav.top),
    `navTop=${rec.navTops}`);
  if (destino === 'nav') check('toque navbar tras swipe', despues.hash === '#partidos', despues.hash);
  if (destino === 'gear') check('toque ajustes tras swipe', despues.hash === '#ajustes', despues.hash);
  if (destino === 'equipo') check('toque equipo tras swipe', despues.teamHead && despues.teamHead !== 'ACHUCHALE',
    `teamHead=${despues.teamHead}`);
  await ctx.close();
}

/* Equipo: mitad (hueco 20) y aterrizaje exacto en ambos sentidos */
for (const [nombre, vista, x0, xmid, x1] of [
  ['cal-a-stats', 'partidos', 340, 200, 40], ['stats-a-cal', 'stats', 70, 210, 370]]) {
  const { ctx, page, cdp } = await newPage({ hash: 'equipo', vistas: { teamView: vista, groupId: '2' } });
  await foto(page, `pager-equipo-${nombre}-salida`);
  let mitad;
  await dragConMitad(cdp, page, x0, 520, xmid, x1, async () => {
    mitad = await rects(page, {
      cal: '[data-view="partidos"] .team-matches', stats: '[data-view="stats"] .glance',
      pill: '.view-pill', sw: '.view-switch', nav: '.nav' });
    await foto(page, `pager-equipo-${nombre}-mitad`);
  });
  const hueco = mitad.stats.left - mitad.cal.right;
  check(`hueco equipo ${nombre}`, cerca(hueco, 20), `hueco=${hueco}`);
  check(`pastilla dentro equipo ${nombre}`,
    mitad.pill.left >= mitad.sw.left + 2.5 && mitad.pill.right <= mitad.sw.right - 2.5,
    JSON.stringify(mitad.pill));
  await page.waitForTimeout(900);
  const aterrizado = await rects(page, {
    cal: '[data-view="partidos"] .team-matches', anchor: '[data-team-anchor]',
    sanciones: '.team-sanciones', stats: '[data-view="stats"] .glance',
    pill: '.view-pill', nav: '.nav' });
  await foto(page, `pager-equipo-${nombre}-aterrizado`);
  medidas[`equipo-${nombre}`] = { mitad, hueco, aterrizado };
  if (nombre === 'stats-a-cal') {
    check('ancla calendario a 250', cerca(aterrizado.anchor.top, 250), `top=${aterrizado.anchor.top}`);
    check('calendario ancho 372', cerca(aterrizado.cal.width, 372), `w=${aterrizado.cal.width}`);
  } else {
    check('stats arriba del todo', cerca(aterrizado.sanciones.top, 194, 2),
      `top=${aterrizado.sanciones.top}`);
    check('glance a su altura', cerca(aterrizado.stats.top, 353.27, 2), `top=${aterrizado.stats.top}`);
  }
  await ctx.close();
}

/* Clasificación: mitad (hueco 20 igual que Equipo) y aterrizaje */
for (const [nombre, vista, x0, xmid, x1, y] of [
  ['simple-a-avanzada', 'simple', 340, 200, 40, 520],
  ['avanzada-a-simple', 'avanzada', 200, 300, 390, 420],
  ['avanzada-a-evolucion', 'avanzada', 340, 200, 20, 420],
  ['evolucion-a-avanzada', 'evolucion', 60, 200, 370, 520]]) {
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: vista, groupId: '2' } });
  // A evolución se sale con la tabla ya en su límite derecho, como
  // tras explorarla; a simple, con la tabla en su límite izquierdo.
  if (nombre === 'avanzada-a-evolucion') {
    await page.evaluate(() => { const t = document.querySelector('.table.avanzada'); t.scrollLeft = 9999; });
    await page.waitForTimeout(80);
  }
  await foto(page, `pager-clasif-${nombre}-salida`);
  let mitad;
  await dragConMitad(cdp, page, x0, y, xmid, x1, async () => {
    mitad = await rects(page, {
      simple: '[data-view="simple"] .table', avanzada: '[data-view="avanzada"] .table',
      evo: '[data-view="evolucion"] .evo', pill: '.view-pill', sw: '.view-switch' });
    await foto(page, `pager-clasif-${nombre}-mitad`);
  });
  const pares = { 'simple-a-avanzada': mitad.avanzada.left - mitad.simple.right,
    'avanzada-a-simple': mitad.avanzada.left - mitad.simple.right,
    'avanzada-a-evolucion': mitad.evo.left - mitad.avanzada.right,
    'evolucion-a-avanzada': mitad.evo.left - mitad.avanzada.right };
  check(`hueco clasif ${nombre}`, cerca(pares[nombre], 20), `hueco=${pares[nombre]}`);
  await page.waitForTimeout(900);
  const aterrizado = await rects(page, {
    simple: '[data-view="simple"] .table', avanzada: '[data-view="avanzada"] .table',
    evo: '[data-view="evolucion"] .evo', pill: '.view-pill', nav: '.nav' });
  await foto(page, `pager-clasif-${nombre}-aterrizado`);
  medidas[`clasif-${nombre}`] = { mitad, hueco: pares[nombre], aterrizado };
  const destino = { 'simple-a-avanzada': 'avanzada', 'avanzada-a-simple': 'simple',
    'avanzada-a-evolucion': 'evo', 'evolucion-a-avanzada': 'avanzada' }[nombre];
  const el = aterrizado[destino];
  check(`aterrizaje clasif ${nombre}`, cerca(el.left, destino === 'evo' ? 20 : 12) &&
    cerca(el.top, 142.38, 2) &&
    cerca(el.width, destino === 'evo' ? 372 : 388), JSON.stringify(el));
  await ctx.close();
}

/* Avanzada: scroll lateral nativo; en el límite, encadenado al pager */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'avanzada', groupId: '2' } });
  await drag(cdp, page, 320, 420, 170, 420, { steps: 15, holdMs: 80, release: false });
  const sMid = await rects(page, { table: '.table.avanzada', pager: '[data-snap-pager]' });
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(700);
  const s1 = await rects(page, { table: '.table.avanzada' });
  check('scroll lateral tabla', sMid.table.scroll.left > 120 && sMid.table.scroll.left < 155 && s1.pressed[1] === 'true',
    JSON.stringify({ sMid: sMid.table.scroll, pressed: s1.pressed }));
  // En el límite derecho: exceso corto vuelve, exceso largo cambia
  await page.evaluate(() => { const t = document.querySelector('.table.avanzada'); t.scrollLeft = 9999; });
  await page.waitForTimeout(80);
  await drag(cdp, page, 340, 420, 260, 420, { steps: 12, holdMs: 80, release: false });
  const corto = await rects(page, { pager: '[data-snap-pager]' });
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(800);
  const cortoFin = await rects(page, { table: '.table.avanzada' });
  // Corto en el límite: el pager sigue al dedo 1:1 (80px de dedo,
  // ~65 de pager tras el slop) y al soltar el snap lo devuelve.
  check('exceso corto 1:1 y vuelta por snap',
    corto.pager.scrollLeft > 408 + 50 && corto.pager.scrollLeft < 408 + 80 &&
    cortoFin.pressed[1] === 'true',
    JSON.stringify({ pager: corto.pager.scrollLeft, pressed: cortoFin.pressed }));
  // Largo: pasa de medio panel, el snap aterriza en evolución.
  await drag(cdp, page, 360, 420, 100, 420, { steps: 16, holdMs: 80, release: false });
  const largo = await rects(page, { pager: '[data-snap-pager]' });
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(900);
  const largoFin = await rects(page, { evo: '[data-view="evolucion"] .evo' });
  check('exceso largo cambia a evolución',
    largo.pager.scrollLeft > 408 + 200 && largoFin.pressed[2] === 'true',
    JSON.stringify({ pager: largo.pager.scrollLeft, pressed: largoFin.pressed }));
  medidas['avanzada-scroll'] = { sMid, s1, corto, cortoFin, largo, largoFin };
  await ctx.close();
}

/* Salir de la avanzada = Equipo: mismo dedo, mismo viaje del pager.
   Regresión 25 dic 2026: con el handoff manual (margen+resistencia)
   200px de dedo movían el pager 77px y al soltar el resto iba de
   golpe; entrar y Equipo viajaban 185px. */
{
  const viajes = {};
  for (const [nombre, hash, vistas, setup, x0, y, dx] of [
    ['equipo-stats-a-cal', 'equipo', { teamView: 'stats', groupId: '2' }, null, 80, 520, 200],
    ['entrar-simple-a-avanzada', 'clasificacion', { clasifView: 'simple', groupId: '2' }, null, 330, 420, -200],
    ['salir-avanzada-a-simple', 'clasificacion', { clasifView: 'avanzada', groupId: '2' }, null, 80, 420, 200],
    ['salir-avanzada-a-evo', 'clasificacion', { clasifView: 'avanzada', groupId: '2' },
      () => { document.querySelector('.table.avanzada').scrollLeft = 9999; }, 330, 420, -200]]) {
    const { ctx, page, cdp } = await newPage({ hash, vistas });
    if (setup) { await page.evaluate(setup); await page.waitForTimeout(80); }
    const ini = (await rects(page, { pager: '[data-snap-pager]' })).pager.scrollLeft;
    await drag(cdp, page, x0, y, x0 + dx, y, { steps: 20, stepMs: 16, holdMs: 120, release: false });
    const alSoltar = (await rects(page, { pager: '[data-snap-pager]' })).pager.scrollLeft;
    await touch(cdp, 'touchEnd', []); await page.waitForTimeout(900);
    const fin = await rects(page, { pager: '[data-snap-pager]', nav: '.nav' });
    viajes[nombre] = { ini, alSoltar, viaje: Math.abs(alSoltar - ini), fin: fin.pager.scrollLeft };
    check(`viaje 1:1 ${nombre}`, viajes[nombre].viaje > 165 && viajes[nombre].viaje < 200,
      JSON.stringify(viajes[nombre]));
    await ctx.close();
  }
  check('salir de la avanzada viaja como Equipo',
    Math.abs(viajes['salir-avanzada-a-simple'].viaje - viajes['equipo-stats-a-cal'].viaje) <= 15 &&
    Math.abs(viajes['salir-avanzada-a-evo'].viaje - viajes['equipo-stats-a-cal'].viaje) <= 15,
    JSON.stringify(viajes));
  medidas['salida-avanzada-vs-equipo'] = viajes;

  // Flick saliendo a simple: inercia suave, sin teletransporte, y el
  // primer toque tras el swipe responde (navbar).
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'avanzada', groupId: '2' } });
  await foto(page, 'pager-clasif-salida-flick-salida');
  await startRec(page);
  await drag(cdp, page, 60, 420, 240, 420, { steps: 7, stepMs: 11 });
  await page.waitForTimeout(900);
  const rec = await stopRec(page);
  const fin = await rects(page, { pager: '[data-snap-pager]', nav: '.nav' });
  await foto(page, 'pager-clasif-salida-flick-aterrizado');
  let saltoMax = 0;
  for (let i = 1; i < rec.pagerLefts.length; i++)
    saltoMax = Math.max(saltoMax, Math.abs(rec.pagerLefts[i] - rec.pagerLefts[i - 1]));
  check('flick salida avanzada aterriza en simple sin teletransporte',
    fin.pager.scrollLeft === 0 && fin.pressed[0] === 'true' && saltoMax < 90,
    JSON.stringify({ fin: fin.pager.scrollLeft, pressed: fin.pressed, saltoMax }));
  check('navbar quieto en la salida', rec.navTops.length === 1, `navTop=${rec.navTops}`);
  await tap(cdp, page, 60, 865); await page.waitForTimeout(700);
  const trasToque = await rects(page, { nav: '.nav' });
  check('primer toque tras salir de la avanzada', trasToque.hash === '#partidos', trasToque.hash);
  medidas['salida-avanzada-flick'] = { saltoMax, fin, trasToque };
  await ctx.close();

  // Explorar la tabla hasta su límite no cambia de vista en ese gesto,
  // ni con inercia: el siguiente swipe ya sale.
  const e = await newPage({ hash: 'clasificacion', vistas: { clasifView: 'avanzada', groupId: '2' } });
  await drag(e.cdp, e.page, 360, 420, 60, 420, { steps: 8, stepMs: 11 });
  await e.page.waitForTimeout(900);
  const explorada = await rects(e.page, { table: '.table.avanzada', pager: '[data-snap-pager]' });
  check('explorar la tabla con inercia no cambia de vista',
    explorada.pager.scrollLeft === 408 && explorada.table.scroll.left === explorada.table.scroll.max &&
    explorada.pressed[1] === 'true', JSON.stringify(explorada));
  medidas['avanzada-explorar-inercia'] = explorada;
  await e.ctx.close();
}

/* Toque en pestaña: contenido y pastilla se mueven juntos, sin pasar la pared */
for (const [nombre, hash, vistas, btnSel] of [
  ['equipo-cal-tap-stats', 'equipo', { teamView: 'partidos', groupId: '2' }, '[data-team-view="stats"]'],
  ['equipo-stats-tap-cal', 'equipo', { teamView: 'stats', groupId: '2' }, '[data-team-view="partidos"]'],
  ['clasif-simple-tap-evolucion', 'clasificacion', { clasifView: 'simple', groupId: '2' }, '[data-clasif-view="evolucion"]'],
  ['clasif-evolucion-tap-simple', 'clasificacion', { clasifView: 'evolucion', groupId: '2' }, '[data-clasif-view="simple"]'],
]) {
  const { ctx, page, cdp } = await newPage({ hash, vistas });
  const btn = await page.evaluate(s => {
    const r = document.querySelector(s).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, btnSel);
  await startRec(page);
  await tap(cdp, page, btn[0], btn[1]);
  await page.waitForTimeout(1300);
  const rec = await stopRec(page);
  const aterrizado = await rects(page, {
    anchor: '[data-team-anchor]', stats: '[data-view="stats"] .glance',
    simple: '[data-view="simple"] .table', evo: '[data-view="evolucion"] .evo', pill: '.view-pill' });
  medidas[`tap-${nombre}`] = { rec, aterrizado };
  check(`pastilla no pasa la pared (${nombre})`,
    rec.pillLeftMin >= rec.swLeft + 2.5 && rec.pillRightMax <= rec.swRight - 2.5,
    `pill=[${rec.pillLeftMin},${rec.pillRightMax}] sw=[${rec.swLeft},${rec.swRight}]`);
  check(`navbar quieto tap (${nombre})`, rec.navTops.length === 1, `navTop=${rec.navTops}`);
  if (nombre === 'equipo-stats-tap-cal')
    check('tap a calendario aterriza en ancla', cerca(aterrizado.anchor.top, 250),
      `top=${aterrizado.anchor.top}`);
  if (nombre === 'clasif-simple-tap-evolucion') {
    const pasoPorAvanzada = rec.pagerLefts.some(v => v > 300 && v < 520);
    check('tap simple->evolución pasa por avanzada', pasoPorAvanzada,
      `pagerLefts=${rec.pagerLefts.filter((_, i) => i % 6 === 0)}`);
    check('tap a evolución aterriza', cerca(aterrizado.evo.left, 20), `left=${aterrizado.evo.left}`);
  }
  await ctx.close();
}

/* Pastilla contra la pared al arrastrar más allá del extremo */
{
  const { ctx, page, cdp } = await newPage({ hash: 'equipo', vistas: { teamView: 'stats', groupId: '2' } });
  await drag(cdp, page, 300, 520, 120, 520, { steps: 14, holdMs: 100, release: false });
  const pared = await rects(page, { pill: '.view-pill', sw: '.view-switch' });
  await startRec(page);
  await touch(cdp, 'touchEnd', []);
  await page.waitForTimeout(800);
  const rec = await stopRec(page);
  medidas['pastilla-pared'] = { pared, rec };
  check('borde exterior no pasa su límite', pared.pill.right <= pared.sw.right - 2.5,
    JSON.stringify(pared));
  check('se aplasta contra la pared (interior rebota)',
    pared.pill.width < 43 && pared.pill.left > 346, JSON.stringify(pared.pill));
  check('rebote sin pasar la pared', rec.pillRightMax <= rec.swRight - 2.5,
    `max=${rec.pillRightMax} swRight=${rec.swRight}`);
  await ctx.close();
}

/* Sin clic fantasma tras swipe sobre una fila */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'simple', groupId: '2' } });
  await drag(cdp, page, 340, 520, 90, 520, { steps: 12, stepMs: 14 });
  await page.waitForTimeout(900);
  const fin = await rects(page, { table: '.table.avanzada' });
  medidas['click-fantasma'] = fin;
  check('sin clic fantasma', fin.hash === '#clasificacion' && fin.pressed[1] === 'true',
    JSON.stringify(fin));
  await ctx.close();
}

/* Partidos: jornadas con el mismo pager */
{
  const { ctx, page, cdp } = await newPage({ hash: 'partidos', vistas: { groupId: '2' } });
  const salida = await page.evaluate(() => ({
    chip: document.querySelector('.jchip-jornada')?.textContent,
    pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft }));
  await drag(cdp, page, 340, 520, 80, 520, { steps: 12, stepMs: 14 });
  await page.waitForTimeout(900);
  const trasSwipe = await page.evaluate(() => ({
    chip: document.querySelector('.jchip-jornada')?.textContent,
    pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft }));
  check('swipe de jornada cambia el chip', trasSwipe.chip !== salida.chip &&
    Math.abs(trasSwipe.pagerLeft - salida.pagerLeft) > 300,
    JSON.stringify({ salida, trasSwipe }));
  // Toque en un equipo tras el swipe
  const equipoBtn = await page.evaluate(() => {
    const panel = document.querySelectorAll('.jornada-panel')[
      Math.round(document.querySelector('[data-snap-pager]').scrollLeft / 392)];
    const btn = [...panel.querySelectorAll('[data-goto-team]')]
      .find(b => !b.dataset.gotoTeam.endsWith('ACHUCHALE'));
    const r = btn.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  await tap(cdp, page, equipoBtn[0], equipoBtn[1]);
  await page.waitForTimeout(700);
  const fin = await rects(page, { anchor: '[data-team-anchor]' });
  check('toque equipo tras swipe de jornada', fin.hash === '#equipo' && fin.teamHead !== 'ACHUCHALE',
    JSON.stringify(fin));
  medidas['partidos-jornada'] = { salida, trasSwipe, fin };
  await ctx.close();
}

/* 360px: hueco, tabla y aterrizaje */
{
  const { ctx, page, cdp } = await newPage({ width: 360, height: 800, hash: 'clasificacion',
    vistas: { clasifView: 'simple', groupId: '2' } });
  let mitad;
  await dragConMitad(cdp, page, 300, 520, 170, 40, async () => {
    mitad = await rects(page, { simple: '[data-view="simple"] .table',
      avanzada: '[data-view="avanzada"] .table', pill: '.view-pill', sw: '.view-switch' });
  });
  const hueco = mitad.avanzada.left - mitad.simple.right;
  check('hueco clasif 360', cerca(hueco, 20), `hueco=${hueco}`);
  await page.waitForTimeout(900);
  const aterrizado = await rects(page, { avanzada: '.table.avanzada', nav: '.nav' });
  check('aterrizaje avanzada 360', cerca(aterrizado.avanzada.left, 12) &&
    cerca(aterrizado.avanzada.width, 336), JSON.stringify(aterrizado.avanzada));
  medidas['360-clasif'] = { mitad, hueco, aterrizado };
  await ctx.close();
}
{
  const { ctx, page, cdp } = await newPage({ width: 360, height: 800, hash: 'equipo',
    vistas: { teamView: 'stats', groupId: '2' } });
  await drag(cdp, page, 60, 520, 330, 520, { steps: 12, stepMs: 14 });
  await page.waitForTimeout(900);
  const aterrizado = await rects(page, { anchor: '[data-team-anchor]', nav: '.nav', pill: '.view-pill' });
  check('ancla calendario 360', cerca(aterrizado.anchor.top, 250), `top=${aterrizado.anchor.top}`);
  medidas['360-equipo'] = aterrizado;
  await ctx.close();
}

/* Arrastre 1:1 con el dedo, sin soltar */
for (const [nombre, hash, vistas, x0, x1, y] of [
  ['equipo', 'equipo', { teamView: 'partidos', groupId: '2' }, 340, 190, 520],
  ['clasif', 'clasificacion', { clasifView: 'simple', groupId: '2' }, 340, 190, 520],
  ['jornada', 'partidos', { groupId: '2' }, 340, 190, 520]]) {
  const { ctx, page, cdp } = await newPage({ hash, vistas });
  const antes = await page.evaluate(() =>
    document.querySelector('[data-snap-pager]').scrollLeft);
  // Primer tramo: el navegador se queda el touch-slop (~15px) antes
  // de declarar scroll; a partir de ahí el seguimiento es 1:1 exacto.
  await drag(cdp, page, x0, y, x1, y, { steps: 15, stepMs: 20, holdMs: 60, release: false });
  const durante = await page.evaluate(() =>
    document.querySelector('[data-snap-pager]').scrollLeft);
  for (let i = 1; i <= 10; i++) {
    await touch(cdp, 'touchMove', [[x1 - 6 * i, y]]);
    await page.waitForTimeout(20);
  }
  await page.waitForTimeout(60);
  const despues = await page.evaluate(() =>
    document.querySelector('[data-snap-pager]').scrollLeft);
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(800);
  medidas[`uno-a-uno-${nombre}`] = { antes, durante, despues,
    slop: (x0 - x1) - (durante - antes), tramo2: despues - durante };
  check(`arrastre 1:1 ${nombre}`, cerca(despues - durante, 60, 3) &&
    (x0 - x1) - (durante - antes) <= 20,
    `slop=${(x0 - x1) - (durante - antes)} tramo2=${despues - durante}`);
  await ctx.close();
}

/* Primer toque dentro del panel tras swipe: inmediato y tras esperar */
for (const espera of [0, 3000]) {
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'simple', groupId: '2' } });
  await drag(cdp, page, 340, 520, 80, 520, { steps: 10, stepMs: 12 });
  await page.waitForTimeout(900 + espera);
  const fila = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[data-view="avanzada"] [data-goto-team]')]
      .find(b => !b.dataset.gotoTeam.endsWith('ACHUCHALE'));
    const r = btn.getBoundingClientRect();
    return [Math.min(r.left + 90, 380), r.top + r.height / 2, btn.dataset.gotoTeam];
  });
  await tap(cdp, page, fila[0], fila[1]);
  await page.waitForTimeout(700);
  const fin = await rects(page, { anchor: '[data-team-anchor]' });
  medidas[`toque-panel-espera-${espera}`] = { fila, fin };
  check(`toque dentro del panel tras swipe (espera ${espera}ms)`,
    fin.hash === '#equipo' && fin.teamHead !== 'ACHUCHALE', JSON.stringify(fin));
  await ctx.close();
}

/* Tabla avanzada: scroll vertical nativo sin cambiar de vista */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'avanzada', groupId: '2' } });
  await drag(cdp, page, 200, 600, 200, 300, { steps: 14, holdMs: 60, release: false });
  const durante = await rects(page, { table: '.table.avanzada' });
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(700);
  const fin = await rects(page, { table: '.table.avanzada' });
  medidas['avanzada-vertical'] = { durante, fin };
  check('scroll vertical tabla', durante.table.scroll.top > 200 && fin.pressed[1] === 'true',
    JSON.stringify({ top: durante.table.scroll.top, pressed: fin.pressed }));
  await ctx.close();
}

/* Sin animación de carga entre pestañas y pastilla a tamaño exacto */
{
  const { ctx, page, cdp } = await newPage({ hash: 'equipo',
    vistas: { teamView: 'partidos', groupId: '2' } });
  await drag(cdp, page, 340, 520, 80, 520, { steps: 10, stepMs: 12 });
  await page.waitForTimeout(1100);
  const estado = await page.evaluate(() => {
    const pill = document.querySelector('.view-pill');
    const btn = document.querySelector('[data-team-view="stats"]');
    const panel = document.querySelector('[data-view="stats"]');
    const pr = pill.getBoundingClientRect(), br = btn.getBoundingClientRect();
    return { pill: { left: pr.left, right: pr.right, width: pr.width },
      btn: { left: br.left, right: br.right, width: br.width },
      animPanel: getComputedStyle(panel).animationName,
      animFila: getComputedStyle(panel.querySelector('.glance') || panel).animationName,
      opacidad: getComputedStyle(panel).opacity };
  });
  medidas['sin-carga-y-pastilla-exacta'] = estado;
  check('sin animación de carga entre pestañas',
    estado.animPanel === 'none' && estado.opacidad === '1', JSON.stringify(estado));
  check('pastilla aterriza exacta en su hueco',
    cerca(estado.pill.left, estado.btn.left, 1) && cerca(estado.pill.width, estado.btn.width, 1),
    JSON.stringify(estado));
  await ctx.close();
}



/* Jornadas: pastilla detrás siguiendo swipe y tap, viaje rápido */
{
  const { ctx, page, cdp } = await newPage({ hash: 'partidos', vistas: { groupId: '2' } });
  await foto(page, 'jornadas-salida');
  const pillInfo = () => page.evaluate(() => {
    const pill = document.querySelector('.jornada-pill');
    const chips = [...document.querySelectorAll('[data-jornada]')];
    const pr = pill.getBoundingClientRect();
    const activo = chips.find(c => c.getAttribute('aria-pressed') === 'true');
    const ar = activo.getBoundingClientRect();
    return { pill: { left: +pr.left.toFixed(2), right: +pr.right.toFixed(2), width: +pr.width.toFixed(2), transform: pill.style.transform },
      activo: activo.dataset.jornada,
      activoRect: { left: +ar.left.toFixed(2), right: +ar.right.toFixed(2), width: +ar.width.toFixed(2) },
      pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft,
      chip: document.querySelector('.jchip-jornada')?.textContent };
  });
  const salida = await pillInfo();
  check('pastilla jornada exacta en salida',
    cerca(salida.pill.left, salida.activoRect.left, 1) && cerca(salida.pill.width, salida.activoRect.width, 1),
    JSON.stringify(salida));
  let mitad;
  await dragConMitad(cdp, page, 340, 520, 200, 40, async () => {
    mitad = await pillInfo();
    await foto(page, 'jornadas-mitad');
  });
  // A mitad de swipe la pastilla va entre los dos chips, no saltada.
  check('pastilla jornada a mitad entre chips',
    mitad.pill.left > salida.pill.left + 5 && mitad.pill.width >= salida.pill.width - 1,
    JSON.stringify({ salida: salida.pill, mitad: mitad.pill }));
  await page.waitForTimeout(900);
  const aterrizado = await pillInfo();
  await foto(page, 'jornadas-aterrizado');
  check('pastilla jornada aterriza exacta tras swipe',
    cerca(aterrizado.pill.left, aterrizado.activoRect.left, 1) &&
    cerca(aterrizado.pill.width, aterrizado.activoRect.width, 1) &&
    aterrizado.activo !== salida.activo, JSON.stringify(aterrizado));
  // Tap en chip vecino: viaje rápido (<400ms hasta asentarse)
  const vecino = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-jornada]')];
    const i = chips.findIndex(c => c.getAttribute('aria-pressed') === 'true');
    const r = chips[i + 1].getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, chips[i + 1].dataset.jornada];
  });
  const t0 = Date.now();
  await tap(cdp, page, vecino[0], vecino[1]);
  await page.waitForFunction(j =>
    document.querySelector(`[data-jornada="${j}"]`)?.getAttribute('aria-pressed') === 'true' &&
    Math.abs(document.querySelector('[data-snap-pager]').scrollLeft % 392) < 2, vecino[2]);
  const tapMs = Date.now() - t0;
  await page.waitForTimeout(500);
  const trasTap = await pillInfo();
  await foto(page, 'jornadas-tap-aterrizado');
  check('tap jornada mismo viaje que vistas y pastilla exacta', tapMs < 900 &&
    cerca(trasTap.pill.left, trasTap.activoRect.left, 1) &&
    cerca(trasTap.pill.width, trasTap.activoRect.width, 1) &&
    !trasTap.pill.transform.includes('scaleX'),
    `tapMs=${tapMs} ${JSON.stringify(trasTap)}`);
  medidas['jornadas-pastilla'] = { salida, mitad, aterrizado, tapMs, trasTap };
  await ctx.close();
}

/* Tirar para actualizar: overscroll encadenado en Clasificación y Equipo */
for (const [hash, vistas, panelSel] of [
  ['clasificacion', { clasifView: 'simple', groupId: '2' }, '[data-view="simple"]'],
  ['equipo', { teamView: 'partidos', groupId: '2' }, '[data-view="partidos"]']]) {
  const { ctx, page, cdp } = await newPage({ hash, vistas });
  const estilo = await page.evaluate(sel => {
    const panel = document.querySelector(sel);
    panel.scrollTop = 0;
    const cs = getComputedStyle(panel);
    return { panelY: cs.overscrollBehaviorY, panelX: cs.overscrollBehaviorX,
      bodyY: getComputedStyle(document.body).overscrollBehaviorY,
      htmlY: getComputedStyle(document.documentElement).overscrollBehaviorY,
      appOverflow: getComputedStyle(document.querySelector('.app')).overflow,
      pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft };
  }, panelSel);
  check(`overscroll encadenado ${hash}`,
    estilo.panelY === 'auto' && estilo.bodyY === 'auto' && estilo.htmlY === 'auto',
    JSON.stringify(estilo));
  // Arrastre hacia abajo desde arriba del todo: no rompe el pager ni
  // deja el panel desplazado (el reload nativo no se emula en CDP).
  await drag(cdp, page, 200, 300, 200, 620, { steps: 14, stepMs: 16, holdMs: 60 });
  await page.waitForTimeout(700);
  const tras = await page.evaluate(sel => ({
    panelTop: document.querySelector(sel).scrollTop,
    pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft,
    scrollY, hash: location.hash }), panelSel);
  check(`pull-down no rompe ${hash}`,
    tras.pagerLeft === estilo.pagerLeft && tras.hash === '#' + hash, JSON.stringify(tras));
  medidas[`pull-refresh-${hash}`] = { estilo, tras };
  await ctx.close();
}

/* Pull-to-refresh en Clasificación avanzada: desde fuera de la tabla y
   desde dentro con la tabla arriba del todo, la cadena de overscroll
   vertical llega entera a la raíz sin romper scrolls de la tabla. */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'avanzada', groupId: '2' } });
  const cadena = await page.evaluate(() => {
    const out = []; let el = document.querySelector('.table.avanzada');
    while (el) { out.push(getComputedStyle(el).overscrollBehaviorY); el = el.parentElement; }
    const t = document.querySelector('.table.avanzada').getBoundingClientRect();
    return { cadena: out, tableBottom: t.bottom,
      panelTop: document.querySelector('[data-view="avanzada"]').scrollTop,
      tableTop: document.querySelector('.table.avanzada').scrollTop };
  });
  check('avanzada cadena overscroll a la raiz',
    cadena.cadena.every(v => v === 'auto') && cadena.panelTop === 0 && cadena.tableTop === 0,
    JSON.stringify(cadena));
  const estado = () => page.evaluate(() => ({
    hash: location.hash, scrollY,
    panelTop: document.querySelector('[data-view="avanzada"]').scrollTop,
    tableTop: document.querySelector('.table.avanzada').scrollTop,
    tableLeft: document.querySelector('.table.avanzada').scrollLeft,
    pagerLeft: document.querySelector('[data-snap-pager]').scrollLeft }));
  const antes = await estado();
  await drag(cdp, page, 200, 300, 200, 620, { steps: 14, stepMs: 16, holdMs: 60 });
  await page.waitForTimeout(700);
  const desdeDentro = await estado();
  check('avanzada pull desde tabla arriba no rompe',
    desdeDentro.pagerLeft === antes.pagerLeft && desdeDentro.tableTop === 0 &&
    desdeDentro.hash === '#clasificacion', JSON.stringify(desdeDentro));
  await drag(cdp, page, 200, 800, 200, 860, { steps: 10, stepMs: 16, holdMs: 60 });
  await page.waitForTimeout(700);
  const desdeFuera = await estado();
  check('avanzada pull desde fuera de la tabla no rompe',
    desdeFuera.pagerLeft === antes.pagerLeft && desdeFuera.hash === '#clasificacion',
    JSON.stringify(desdeFuera));
  await drag(cdp, page, 200, 500, 200, 200, { steps: 14, stepMs: 16 });
  await page.waitForTimeout(700);
  const scrollTabla = await estado();
  check('avanzada scroll vertical de tabla intacto',
    scrollTabla.tableTop > 100 && scrollTabla.pagerLeft === antes.pagerLeft,
    JSON.stringify(scrollTabla));
  medidas['pull-refresh-avanzada'] = { cadena, antes, desdeDentro, desdeFuera, scrollTabla };
  await ctx.close();
}

/* Animación de entrada: cada cambio de página del navbar sí, entre pestañas no */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
    vistas: { clasifView: 'simple', groupId: '2' } });
  // newPage espera 650ms: la entrada (900ms) aún debe estar activa o
  // haber corrido; se comprueba en una llegada nueva a Partidos.
  await page.evaluate(() => { location.hash = '#partidos'; });
  await page.waitForTimeout(120);
  const llegada = await page.evaluate(() => ({
    clase: document.body.className,
    animMatch: getComputedStyle(document.querySelector('.jornada-panel .match')).animationName,
    animPager: getComputedStyle(document.querySelector('[data-snap-pager]')).animationName }));
  await foto(page, 'entrada-partidos-primera-vez');
  check('entrada al llegar a Partidos',
    llegada.clase.includes('page-enter') && llegada.animMatch === 'entra', JSON.stringify(llegada));
  await page.waitForTimeout(1100);
  // Swipe de jornada: sin animación de carga
  await drag(cdp, page, 340, 520, 80, 520, { steps: 10, stepMs: 12 });
  await page.waitForTimeout(900);
  const trasJornada = await page.evaluate(() => ({
    clase: document.body.className,
    animMatch: getComputedStyle(document.querySelector('.jornada-panel .match')).animationName }));
  check('sin entrada al cambiar de jornada',
    !trasJornada.clase.includes('page-enter') && trasJornada.animMatch === 'none',
    JSON.stringify(trasJornada));
  // Volver a Clasificación (ya visitada): sin entrada
  await page.evaluate(() => { location.hash = '#clasificacion'; });
  await page.waitForTimeout(150);
  const vuelta = await page.evaluate(() => ({
    clase: document.body.className,
    animTabla: getComputedStyle(document.querySelector('[data-view="simple"] .table')).animationName,
    animFila: getComputedStyle(document.querySelector('[data-view="simple"] .trow:not(.thead)')).animationName }));
  check('entrada al volver a Clasificación por el navbar',
    vuelta.clase.includes('page-enter') && vuelta.animFila === 'entra', JSON.stringify(vuelta));
  // Equipo primera vez: con entrada; swipe a stats: sin ella
  await page.evaluate(() => { location.hash = '#equipo'; });
  await page.waitForTimeout(120);
  const equipo = await page.evaluate(() => ({
    clase: document.body.className,
    animMatch: getComputedStyle(document.querySelector('[data-view="partidos"] .match')).animationName }));
  await foto(page, 'entrada-equipo-primera-vez');
  check('entrada al llegar a Equipo',
    equipo.clase.includes('page-enter') && equipo.animMatch === 'entra', JSON.stringify(equipo));
  await page.waitForTimeout(1100);
  await drag(cdp, page, 340, 520, 80, 520, { steps: 10, stepMs: 12 });
  await page.waitForTimeout(900);
  const trasStats = await page.evaluate(() => ({
    clase: document.body.className,
    animGlance: getComputedStyle(document.querySelector('[data-view="stats"] .glance')).animationName }));
  check('sin entrada al cambiar a stats',
    !trasStats.clase.includes('page-enter') && trasStats.animGlance === 'none',
    JSON.stringify(trasStats));
  medidas['entrada'] = { llegada, trasJornada, vuelta, equipo, trasStats };
  await ctx.close();
}


/* Jornadas = vistas: encadenar flechas rápido, extremos y tira continua */
{
  const { ctx, page, cdp } = await newPage({ hash: 'partidos', vistas: { groupId: '2' } });
  const estado = () => page.evaluate(() => {
    const pager = document.querySelector('[data-snap-pager]');
    const pill = document.querySelector('.jornada-pill').getBoundingClientRect();
    const activo = document.querySelector('[data-jornada][aria-pressed="true"]');
    const ar = activo.getBoundingClientRect();
    return { activo: activo.dataset.jornada, pagerLeft: pager.scrollLeft, pillTransform: document.querySelector('.jornada-pill').style.transform,
      snap: getComputedStyle(pager).scrollSnapType,
      pill: { left: +pill.left.toFixed(2), width: +pill.width.toFixed(2) },
      chip: { left: +ar.left.toFixed(2), width: +ar.width.toFixed(2) },
      chipTxt: document.querySelector('.jchip-jornada')?.textContent };
  });
  const salida = await estado();
  // Tres flechas seguidas sin esperar a que asiente: deben encadenar
  // tres jornadas, no repetir la misma por leer un índice atrasado.
  const flecha = await page.evaluate(() => {
    const r = document.querySelector('[data-jornada-step="1"]').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  });
  const t0 = Date.now();
  for (let k = 0; k < 3; k++) { await tap(cdp, page, flecha[0], flecha[1]); await page.waitForTimeout(90); }
  await page.waitForTimeout(1400);
  const trasFlechas = await estado();
  check('flechas rápidas encadenan 3 jornadas',
    Number(trasFlechas.activo) === Number(salida.activo) + 3 &&
    cerca(trasFlechas.pill.left, trasFlechas.chip.left, 1) &&
    cerca(trasFlechas.pill.width, trasFlechas.chip.width, 1) &&
    !trasFlechas.pillTransform.includes('scaleX'),
    JSON.stringify({ salida: salida.activo, trasFlechas, ms: Date.now() - t0 }));
  await foto(page, 'jornadas-flechas-encadenadas');
  // Tocar a mitad de un viaje de tap: el snap sigue activo y asienta.
  const chipLejos = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-jornada]')];
    const r = chips[chips.length - 2].getBoundingClientRect();
    return [Math.min(r.left + r.width / 2, 380), r.top + r.height / 2];
  });
  await tap(cdp, page, chipLejos[0], chipLejos[1]);
  await page.waitForTimeout(120);
  await drag(cdp, page, 340, 520, 200, 520, { steps: 8, stepMs: 14 });
  await page.waitForTimeout(1200);
  const trasInterrumpir = await estado();
  const step = await page.evaluate(() => {
    const panels = document.querySelectorAll('.jornada-panel');
    return panels[1].offsetLeft - panels[0].offsetLeft;
  });
  check('interrumpir viaje deja snap activo y asentado',
    trasInterrumpir.snap.includes('mandatory') &&
    Math.abs(trasInterrumpir.pagerLeft % step) < 2 &&
    cerca(trasInterrumpir.pill.left, trasInterrumpir.chip.left, 1),
    JSON.stringify({ trasInterrumpir, step }));
  // Extremo izquierdo: swipe más allá, pastilla aplastada sin pasar pared
  await page.evaluate(() => document.querySelector('[data-jornada="1"]').click());
  await page.waitForTimeout(1500);
  const enJ1 = await estado();
  await drag(cdp, page, 80, 520, 300, 520, { steps: 12, stepMs: 14, holdMs: 80, release: false });
  const extremo = await estado();
  await touch(cdp, 'touchEnd', []); await page.waitForTimeout(900);
  const extremoFin = await estado();
  check('extremo jornada: no pasa de J1 y pastilla exacta al volver',
    enJ1.activo === '1' && extremoFin.activo === '1' &&
    cerca(extremoFin.pill.left, extremoFin.chip.left, 1) &&
    extremo.pill.width <= extremo.chip.width + 1,
    JSON.stringify({ enJ1, extremo, extremoFin }));
  await foto(page, 'jornadas-extremo-j1');
  medidas['jornadas-equivalencia'] = { salida, trasFlechas, trasInterrumpir, enJ1, extremo, extremoFin };
  await ctx.close();
}

/* Entrada en cada página del navbar, también Sanciones y Ajustes */
{
  const { ctx, page, cdp } = await newPage({ hash: 'clasificacion', vistas: { groupId: '2' } });
  const resultados = {};
  for (const ruta of ['partidos', 'sanciones', 'equipo', 'clasificacion', 'partidos']) {
    await page.evaluate(r => { location.hash = '#' + r; }, ruta);
    await page.waitForTimeout(130);
    resultados[ruta + '-' + Object.keys(resultados).length] = await page.evaluate(() => ({
      clase: document.body.className,
      anim: getComputedStyle(document.querySelector('main > *')).animationName }));
    await page.waitForTimeout(1000);
  }
  check('entrada en cada cambio de navbar',
    Object.values(resultados).every(r => r.clase.includes('page-enter') && r.anim === 'entra'),
    JSON.stringify(resultados));
  medidas['entrada-navbar'] = resultados;
  await ctx.close();
}


/* Color progresivo: a mitad de swipe/tap ambos lados van a mitad de
   color, sin salto al cruzar el punto medio; aterrizado exacto. */
{
  const rgb = c => c.match(/\d+/g).map(Number);
  const entre = (c, a, b) => { const v = rgb(c);
    return v.every((x, k) => x > Math.min(a[k], b[k]) + 2 && x < Math.max(a[k], b[k]) - 2); };
  const INACT = [92, 104, 94], VACT = [20, 83, 46], CACT = [255, 255, 255];
  const colores = (page, sel) => page.evaluate(sel =>
    [...document.querySelectorAll(sel)].map(b => getComputedStyle(b).color), sel);

  for (const width of [412, 360]) {
    // Equipo: swipe con pausa a mitad
    const { ctx, page, cdp } = await newPage({ width, hash: 'equipo',
      vistas: { teamView: 'partidos', clasifView: 'simple', groupId: '2' } });
    let mitad, aterrizado;
    await dragConMitad(cdp, page, width - 60, 520, width / 2, 60, async () => {
      mitad = await colores(page, '.view-switch button');
      await foto(page, `color-equipo-${width}-mitad`);
    });
    await page.waitForTimeout(900);
    aterrizado = await colores(page, '.view-switch button');
    check(`color equipo a mitad progresivo (${width})`,
      entre(mitad[0], INACT, VACT) && entre(mitad[1], INACT, VACT),
      JSON.stringify(mitad));
    check(`color equipo aterrizado exacto (${width})`,
      aterrizado[0] === 'rgb(92, 104, 94)' && aterrizado[1] === 'rgb(20, 83, 46)',
      JSON.stringify(aterrizado));
    medidas[`color-equipo-${width}`] = { mitad, aterrizado };
    await ctx.close();
  }

  // Clasificación: tap simple->avanzada, muestreo durante el viaje
  {
    const { ctx, page, cdp } = await newPage({ hash: 'clasificacion',
      vistas: { clasifView: 'simple', groupId: '2' } });
    const btn = await page.evaluate(() => {
      const r = document.querySelector('[data-clasif-view="avanzada"]').getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    });
    await page.evaluate(() => {
      window.__colores = [];
      const step = () => {
        window.__colores.push([...document.querySelectorAll('.view-switch button')]
          .map(b => getComputedStyle(b).color));
        if (window.__coloresOn) requestAnimationFrame(step);
      };
      window.__coloresOn = true; requestAnimationFrame(step);
    });
    await tap(cdp, page, btn[0], btn[1]);
    await page.waitForTimeout(350);
    await foto(page, 'color-clasif-tap-mitad');
    await page.waitForTimeout(900);
    const muestras = await page.evaluate(() => { window.__coloresOn = false; return window.__colores; });
    const fin = await colores(page, '.view-switch button');
    const huboMitad = muestras.some(m => entre(m[0], INACT, VACT) && entre(m[1], INACT, VACT));
    // Sin salto: ningún fotograma cambia un canal más de 40 de golpe.
    let maxSalto = 0;
    for (let i = 1; i < muestras.length; i++)
      for (let b = 0; b < 3; b++)
        for (let k = 0; k < 3; k++)
          maxSalto = Math.max(maxSalto, Math.abs(rgb(muestras[i][b])[k] - rgb(muestras[i - 1][b])[k]));
    check('color clasif tap progresivo sin salto', huboMitad && maxSalto <= 40,
      JSON.stringify({ huboMitad, maxSalto, muestras: muestras.length }));
    check('color clasif aterrizado exacto',
      fin[0] === 'rgb(92, 104, 94)' && fin[1] === 'rgb(20, 83, 46)' && fin[2] === 'rgb(92, 104, 94)',
      JSON.stringify(fin));
    medidas['color-clasif-tap'] = { maxSalto, fin };
    await ctx.close();
  }

  // Jornadas: swipe con pausa a mitad, chips a mitad de color
  {
    const { ctx, page, cdp } = await newPage({ hash: 'partidos', vistas: { groupId: '2' } });
    const activoIdx = () => page.evaluate(() =>
      [...document.querySelectorAll('[data-jornada]')]
        .findIndex(b => b.getAttribute('aria-pressed') === 'true'));
    const i0 = await activoIdx();
    let mitad;
    await dragConMitad(cdp, page, 340, 520, 206, 80, async () => {
      mitad = await colores(page, '[data-jornada]');
      await foto(page, 'color-jornadas-mitad');
    });
    await page.waitForTimeout(900);
    const fin = await colores(page, '[data-jornada]');
    const i1 = await activoIdx();
    check('color jornadas a mitad progresivo',
      entre(mitad[i0], INACT, CACT) && entre(mitad[i0 + 1], INACT, CACT),
      JSON.stringify({ i0, saliente: mitad[i0], entrante: mitad[i0 + 1] }));
    check('color jornadas aterrizado exacto',
      i1 === i0 + 1 && fin[i1] === 'rgb(255, 255, 255)' && (fin[i0] === 'rgb(92, 104, 94)' || fin[i0] === 'rgb(20, 83, 46)'),
      JSON.stringify({ i0, i1, saliente: fin[i0], entrante: fin[i1] }));
    medidas['color-jornadas'] = { i0, i1, mitad: [mitad[i0], mitad[i0 + 1]], fin: [fin[i0], fin[i1]] };
    await ctx.close();
  }
}


/* Cabecera fija en todas + hueco tapado en Clasificación/Equipo */
for (const width of [412, 360]) {
  for (const hash of ['partidos', 'sanciones', 'ajustes']) {
    const { ctx, page, cdp } = await newPage({ width, hash, vistas: { groupId: '2' } });
    await drag(cdp, page, width / 2, 700, width / 2, 250, { steps: 14 });
    await page.waitForTimeout(700);
    const m = await page.evaluate(() => {
      const top = document.querySelector('.top');
      const r = top.getBoundingClientRect();
      return { pos: getComputedStyle(top).position, top: r.top, bottom: r.bottom,
        bg: getComputedStyle(top).backgroundColor, scrollY,
        htmlY: getComputedStyle(document.documentElement).overscrollBehaviorY,
        bodyY: getComputedStyle(document.body).overscrollBehaviorY };
    });
    check(`cabecera fija ${hash} ${width}`, m.pos === 'sticky' && cerca(m.top, 0) && m.scrollY > 0,
      JSON.stringify(m));
    check(`overscroll raiz ${hash} ${width}`, m.htmlY === 'auto' && m.bodyY === 'auto', JSON.stringify(m));
    medidas[`cabecera-${hash}-${width}`] = m;
    if (width === 412 && hash === 'partidos') await foto(page, 'cabecera-fija-partidos-scroll');
    if (width === 412 && hash === 'sanciones') await foto(page, 'cabecera-fija-sanciones-scroll');
    await ctx.close();
  }
  for (const [hash, chromeSel] of [['clasificacion', '.division-row'], ['equipo', '.team-sticky']]) {
    const { ctx, page, cdp } = await newPage({ width, hash,
      vistas: { groupId: '2', teamView: 'partidos', clasifView: 'simple' } });
    // Scroll vertical real dentro del panel activo
    await drag(cdp, page, width / 2, 700, width / 2, 300, { steps: 14 });
    await page.waitForTimeout(700);
    const m = await page.evaluate(sel => {
      const top = document.querySelector('.top').getBoundingClientRect();
      const chrome = document.querySelector(sel);
      const cr = chrome.getBoundingClientRect();
      const midY = (top.bottom + cr.top) / 2;
      const enHueco = document.elementFromPoint(innerWidth / 2, Math.max(1, midY));
      return { topBottom: top.bottom, chromeTop: cr.top, chromeBottom: cr.bottom,
        hueco: cr.top - top.bottom,
        topBg: getComputedStyle(document.querySelector('.top')).backgroundColor,
        chromeBg: getComputedStyle(chrome).backgroundColor,
        enHueco: enHueco ? enHueco.className : null,
        panelScroll: document.querySelector('.view-panel')?.scrollTop };
    }, chromeSel);
    check(`sin hueco ${hash} ${width}`, cerca(m.hueco, 0) && m.topBg === m.chromeBg && m.topBg !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(m));
    medidas[`hueco-${hash}-${width}`] = m;
    if (width === 412) await foto(page, `hueco-${hash}-scroll`);
    await ctx.close();
  }
}


/* Todo el chrome fijo: selectores quietos, solo scrollea el contenido */
for (const width of [412, 360]) {
  const casos = [
    ['partidos', ['.top', '.division-row', '.jornada-bar'], '.jornada-panel .match', '.jornada-panel .match'],
    ['sanciones', ['.top', '.division-row'], '.sanciones .section-title', '.sanciones .section-title'],
    ['ajustes', ['.top'], 'main .section-title', 'main .section-title'],
    ['clasificacion', ['.top', '.division-row'], '.view-panel .trow', '.view-panel .table-wide'],
    ['equipo', ['.top', '.team-sticky'], '.view-panel .team-match', '.team-sanciones .section-title'],
  ];
  for (const [hash, chromeSels, contentSel, respiroSel] of casos) {
    const { ctx, page, cdp } = await newPage({ width, hash,
      vistas: { groupId: '2', teamView: 'partidos', clasifView: 'simple' } });
    const medir = () => page.evaluate(([chromeSels, contentSel]) => {
      const r = sel => { const el = document.querySelector(sel);
        if (!el) return null; const b = el.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, left: b.left, width: b.width,
          bg: getComputedStyle(el).backgroundColor }; };
      return { scrollY, docH: document.documentElement.scrollHeight, innerH: innerHeight, chrome: chromeSels.map(r), content: r(contentSel),
        htmlY: getComputedStyle(document.documentElement).overscrollBehaviorY,
        bodyY: getComputedStyle(document.body).overscrollBehaviorY };
    }, [chromeSels, contentSel]);
    const antes = await medir();
    // Respiro: 18px sólidos entre el último control y el contenido.
    const respiro = await page.evaluate(sel => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect().top : null;
    }, respiroSel);
    const controlBottom = hash === 'partidos' ? 178.38 : hash === 'equipo' ? (width === 412 ? 176.38 : 174)
      : hash === 'ajustes' ? (width === 412 ? 68.38 : 66) : hash === 'sanciones' ? 124.38 : (width === 412 ? 124.38 : 122);
    check(`respiro 18 ${hash} ${width}`, respiro !== null && cerca(respiro - controlBottom, 18, 2),
      `respiro=${respiro - controlBottom}`);
    if (width === 412) await foto(page, `respiro-${hash}`);
    await drag(cdp, page, width / 2, 720, width / 2, 280, { steps: 14 });
    await page.waitForTimeout(700);
    const despues = await medir();
    const chromeQuieto = antes.chrome.every((c, i) =>
      c && despues.chrome[i] && cerca(c.top, despues.chrome[i].top) &&
      cerca(c.bottom, despues.chrome[i].bottom) && cerca(c.left, despues.chrome[i].left));
    const sinHuecos = despues.chrome.every((c, i) => i === 0 ||
      cerca(c.top, despues.chrome[i - 1].bottom, 2));
    // Ajustes casi cabe entero a 915px: si la página no da para más
    // scroll, vale con que el contenido se mueva lo que scrollea.
    const contenidoMovido = antes.content && despues.content &&
      (despues.content.top < antes.content.top - 50 ||
       (despues.docH <= despues.innerH + 40 &&
        despues.content.top <= antes.content.top));
    check(`chrome fijo ${hash} ${width}`, chromeQuieto && sinHuecos,
      JSON.stringify({ antes: antes.chrome, despues: despues.chrome }));
    check(`solo scrollea contenido ${hash} ${width}`, contenidoMovido,
      JSON.stringify({ antes: antes.content, despues: despues.content, scrollY: despues.scrollY }));
    check(`pull-refresh encadenado ${hash} ${width}`,
      despues.htmlY === 'auto' && despues.bodyY === 'auto', JSON.stringify(despues));
    medidas[`chrome-fijo-${hash}-${width}`] = { antes, despues };
    if (width === 412) await foto(page, `chrome-fijo-${hash}-scroll`);
    await ctx.close();
  }
}


console.log(JSON.stringify(medidas, null, 1));
if (fallos.length) {
  console.error('\nFALLOS:\n- ' + fallos.join('\n- '));
  process.exitCode = 1;
} else {
  console.error('\nOK: todas las aserciones del pager pasan');
}
await browser.close();
server.close();
