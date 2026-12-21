import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('la versión coincide en app, package.json y CHANGELOG', () => {
  const version = leer('app.js').match(/const VERSION = '([\d.]+)'/)?.[1];
  assert.ok(version, 'VERSION en app.js');
  assert.equal(JSON.parse(leer('package.json')).version, version);
  assert.ok(leer('CHANGELOG.md').includes(`## ${version} `),
    'entrada de la versión en CHANGELOG.md');
});

test('la app no usa destacados laterales de acento', () => {
  assert.doesNotMatch(leer('styles.css'), /border-left:\s*[2-9]px/);
});

test('build genera la PWA completa en dist', () => {
  execFileSync('node', ['build.mjs'], { cwd: new URL('..', import.meta.url) });
  for (const f of ['index.html', 'styles.css', 'app.js', 'data.json',
    'sanciones.json', 'manifest.webmanifest', 'sw.js',
    'icons/icon-192.png', 'icons/icon-512.png']) {
    assert.ok(existsSync(new URL('../dist/' + f, import.meta.url)), `dist/${f}`);
  }
  const manifest = JSON.parse(leer('dist/manifest.webmanifest'));
  assert.ok(manifest.name && manifest.icons.length >= 2, 'manifest instalable');
});

test('pager sin saltos: anchos, pastilla y scroll preservado', () => {
  const css = leer('styles.css');
  const js = leer('app.js');
  assert.match(css, /\.app \{[^}]*padding: 22px 20px/);
  assert.match(css, /\.view-ghost \{\s*position: fixed; left: 20px; right: 20px;/);
  assert.match(css, /\.view-switch \.view-pill \{/);
  assert.match(js, /class="view-pill"/);
  assert.match(js, /const scrollAntes = window\.scrollY;/);
  assert.match(js, /window\.scrollTo\(0, scrollAntes\);/);
  assert.doesNotMatch(js, /swActive\.style\.transform/);
  assert.doesNotMatch(css, /abs\(var\(--pill-progress/);
});

test('alturas finales del pager: stats y calendario sin mini salto', () => {
  const css = leer('styles.css');
  const js = leer('app.js');
  // Calendario aterriza con el ancla a 250px y la vista entrante ya entra ahí.
  assert.match(css, /body\.route-equipo \.team-match \{ scroll-margin-top: 250px; \}/);
  assert.match(js, /ghostShiftY = 240.375 - \(anchor\.getBoundingClientRect\(\)\.top - firstTop\);/);
  // Stats aterriza con scroll 70 y la vista entrante entra a esa altura final.
  assert.match(js, /ghostShiftY = docTop - Math\.max\(0, Math\.min\(70, maxScroll\)\) - 4;/);
  assert.match(js, /window\.scrollTo\(0, 70\);/);
});
