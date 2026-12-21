import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// La geometría pura del pager se extrae de app.js y se ejecuta de
// verdad; el comportamiento con gestos lo mide scripts/verificar-pager.mjs
// en un navegador real (CI lo corre tras instalar Chromium).
const app = leer('app.js');
const mathSrc = app.match(/\/\* pager-math:start \*\/([\s\S]*?)\/\* pager-math:end \*\//)[1];
const { pillEdges, tableExcess, resistedExcess } =
  new Function(mathSrc + '; return { pillEdges, tableExcess, resistedExcess };')();

test('pastilla: exacta en cada hueco, sin salto al aterrizar', () => {
  for (const [n, slotW] of [[2, 43], [3, 39]]) {
    for (let i = 0; i < n; i++) {
      const e = pillEdges(i, n, slotW);
      assert.equal(e.left, 3 + i * (slotW + 2));
      assert.equal(e.width, slotW);
      assert.equal(e.right, e.left + slotW);
    }
  }
});

test('pastilla: el borde exterior nunca pasa la pared y se aplasta', () => {
  for (const [n, slotW] of [[2, 43], [3, 39]]) {
    const minLeft = 3;
    const maxRight = 3 + (n - 1) * (slotW + 2) + slotW;
    for (let s = -0.4; s <= n - 1 + 0.4; s += 0.01) {
      const e = pillEdges(s, n, slotW);
      assert.ok(e.left >= minLeft - 1e-9, `s=${s} left=${e.left}`);
      assert.ok(e.right <= maxRight + 1e-9, `s=${s} right=${e.right}`);
    }
    // Más allá del extremo: exterior clavado, interior rebota (ancho menor).
    const pasado = pillEdges(n - 1 + 0.15, n, slotW);
    assert.equal(pasado.right, maxRight);
    assert.ok(pasado.width < slotW, `width=${pasado.width}`);
    assert.ok(pasado.left > 3 + (n - 1) * (slotW + 2));
    const antes = pillEdges(-0.15, n, slotW);
    assert.equal(antes.left, minLeft);
    assert.ok(antes.width < slotW);
  }
});

test('pastilla: bordes continuos en todo el recorrido', () => {
  let prev = pillEdges(-0.3, 3, 39);
  for (let s = -0.299; s <= 2.3; s += 0.001) {
    const e = pillEdges(s, 3, 39);
    assert.ok(Math.abs(e.left - prev.left) < 0.15, `salto left en s=${s}`);
    assert.ok(Math.abs(e.right - prev.right) < 0.15, `salto right en s=${s}`);
    prev = e;
  }
});

test('tabla avanzada: exceso solo más allá del límite, con margen', () => {
  assert.equal(tableExcess(0, -100, 214), 0);      // dentro de la tabla
  assert.equal(tableExcess(214, -80, 214), 80);    // pasado el derecho
  assert.equal(tableExcess(0, 80, 214), -80);      // pasado el izquierdo
  assert.equal(tableExcess(100, 150, 214), -50);
  assert.equal(resistedExcess(28), 0);             // margen muerto
  assert.equal(resistedExcess(-28), 0);
  assert.ok(Math.abs(resistedExcess(80) - 23.4) < 1e-9);   // resistencia .45
  assert.ok(Math.abs(resistedExcess(-200) + 77.4) < 1e-9);
});

test('pager nativo: scroll-snap y paneles reales, sin ghost ni drag manual', () => {
  const css = leer('styles.css');
  assert.match(css, /\.snap-pager \{[^}]*scroll-snap-type: x mandatory;/);
  assert.match(css, /\.snap-panel \{[^}]*scroll-snap-stop: always;/);
  // El panel contiene su scroll vertical pero encadena el horizontal al pager.
  assert.match(css, /\.view-panel \{[^}]*overscroll-behavior-y: contain; overscroll-behavior-x: auto;/);
  assert.doesNotMatch(app, /viewGhost|viewDrag|pagerDrag|suppressClick/);
  assert.match(app, /data-snap-pager="equipo"/);
  assert.match(app, /data-snap-pager="clasif"/);
  assert.match(app, /data-snap-pager="jornada"/);
});

test('primer toque tras swipe: sin inert ni asentado programático', () => {
  // inert en un panel lo deja sin toques indefinidamente.
  assert.doesNotMatch(app, /setAttribute\('inert'/);
  // Al soltar manda el snap nativo: un scrollTo en touchend mata la
  // inercia, se come el siguiente toque y pisa el paso desde la tabla.
  const endTouch = app.match(/const endTouch = \(\) => \{([\s\S]*?)\n  \};/)[1];
  assert.doesNotMatch(endTouch, /\.scrollTo\(|pager\.scrollLeft\s*=/);
});

test('service worker: con red, siempre la última versión', () => {
  const sw = leer('sw.js');
  // Cache-first en el shell servía la versión anterior en cada carga.
  assert.match(sw, /Shell: network-first/);
  assert.doesNotMatch(sw, /return cached \|\| network;\n    \}\)\n  \);\n\}\);/);
});

test('jornadas: pastilla detrás de los chips, mismo sistema que vistas', () => {
  const css = leer('styles.css');
  assert.match(app, /class="jornada-pill"/);
  assert.match(css, /\.jornada-pill \{[^}]*position: absolute;/);
  assert.match(css, /\.jchips button\[aria-pressed="true"\] \{ background: transparent;/);
  // Mismo viaje que en vistas: scroll nativo suave, sin animación
  // manual con el snap apagado ni ritmo distinto.
  assert.doesNotMatch(app, /animRaf|210 \+ dist/);
  assert.match(app, /pager\.scrollTo\(\{ left: ctx\.positions\[target\], behavior: reducedMotion\(\) \? 'auto' : 'smooth' \}\);/);
  // Las flechas encadenan desde el destino en curso, no desde un
  // índice que va por detrás del viaje.
  assert.match(app, /pager\._snap\.programmatic \? pager\._snap\.targetIndex/);
});

test('tirar para actualizar: el panel encadena el overscroll vertical', () => {
  const css = leer('styles.css');
  const ultimo = css.slice(css.lastIndexOf('Tirar para actualizar'));
  assert.match(ultimo, /\.view-panel \{ overscroll-behavior-y: auto;/);
  assert.match(ultimo, /overscroll-behavior-y: auto;/);
  assert.doesNotMatch(ultimo, /overscroll-behavior-y: contain/);
});

test('entrada en cada cambio de página del navbar, nunca entre pestañas', () => {
  assert.match(app, /state\.route !== lastRoute/);
  assert.doesNotMatch(app, /visitedRoutes/);
  assert.doesNotMatch(app, /first-load/);
  const css = leer('styles.css');
  assert.match(css, /body:not\(\.page-enter\) main > \*/);
});

test('color progresivo en pestañas y jornadas, sin transición CSS', () => {
  assert.match(app, /function colorProgresivo\(botones, s, activo/);
  assert.match(app, /1 - Math\.abs\(s - i\)/);
  assert.match(app, /colorProgresivo\(botones, s, COLOR_VISTA_ACTIVA\)/);
  assert.match(app, /colorProgresivo\(chips, s, COLOR_CHIP_ACTIVO/);
  const css = leer('styles.css');
  const ultimo = css.slice(css.lastIndexOf('Color progresivo'));
  assert.match(ultimo, /\.view-switch button \{ transition: none; \}/);
  assert.match(ultimo, /\.jchips button \{ transition: transform \.15s; \}/);
});

test('cabecera fija en todas y sin hueco en clasificación/equipo', () => {
  const css = leer('styles.css');
  const ultimo = css.slice(css.lastIndexOf('Cabecera fija en todas'));
  assert.match(ultimo, /\.top \{\n  position: sticky; top: 0;/);
  assert.match(ultimo, /body\.route-clasificacion \.division-row \{\n  margin-top: 0;/);
  assert.match(ultimo, /body\.route-equipo \.team-sticky \{/);
  assert.doesNotMatch(ultimo, /overscroll-behavior-y: (contain|none)/);
});

test('todo el chrome fijo: selectores sticky en partidos y sanciones', () => {
  const css = leer('styles.css');
  const ultimo = css.slice(css.lastIndexOf('Todo el chrome fijo'));
  assert.match(ultimo, /body\.route-partidos \.division-row, body\.route-sanciones \.division-row \{\n  position: sticky;/);
  assert.match(ultimo, /body\.route-partidos \.jornada-bar \{\n  position: sticky;/);
  assert.doesNotMatch(ultimo, /overscroll-behavior-y: (contain|none)/);
  // Aplazados va en el contenido que scrollea, bajo la tira fija
  assert.ok(app.indexOf('class="jornada-bar"') < app.indexOf('${aplazadosHTML(group)}'));
});

test('pastilla de jornada sin scaleX: no se aplana en chips de dos dígitos', () => {
  assert.doesNotMatch(app, /jornadaPillBaseW/);
  const bloque = app.slice(app.indexOf('function setJornadaPill'), app.indexOf('function centrarTiraJornadas'));
  assert.match(bloque, /pill\.style\.width = width \+ 'px';/);
  assert.doesNotMatch(bloque, /scaleX\(/);
});
