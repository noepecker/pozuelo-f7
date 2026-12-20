import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../data.json', import.meta.url)));
const sanciones = JSON.parse(readFileSync(new URL('../sanciones.json', import.meta.url)));

const ESPERADO = { '1': [20, 190], '2': [20, 190], '3a': [14, 91], '3b': [14, 91] };

test('data.json tiene los 4 grupos con equipos y partidos esperados', () => {
  assert.deepEqual(data.groups.map(g => g.id), ['1', '2', '3a', '3b']);
  for (const g of data.groups) {
    const [equipos, partidos] = ESPERADO[g.id];
    assert.equal(g.standings.length, equipos, `${g.label}: equipos`);
    assert.equal(g.matches.length, partidos, `${g.label}: partidos`);
    assert.ok(g.currentJornada >= 1, `${g.label}: jornada actual`);
  }
  assert.ok(!Number.isNaN(Date.parse(data.updatedAt)), 'updatedAt es fecha válida');
});

test('clasificación coherente: puntos, partidos y goles', () => {
  for (const g of data.groups) {
    const equipos = new Set(g.standings.map(s => s.team));
    assert.equal(equipos.size, g.standings.length, `${g.label}: equipos únicos`);
    g.standings.forEach((s, idx) => {
      assert.equal(s.pos, idx + 1, `${g.label} ${s.team}: posición`);
      assert.equal(s.pts, s.g * 3 + s.e - (s.sanc || 0) - (s.i || 0) * 3,
        `${g.label} ${s.team}: puntos con sanciones e incomparecencias`);
      assert.ok(s.g + s.e + s.p <= s.j, `${g.label} ${s.team}: G+E+P <= J`);
      assert.equal(s.dg, s.gf - s.ga, `${g.label} ${s.team}: diferencia de goles`);
    });
    const ordenados = [...g.standings].sort((a, b) => b.pts - a.pts);
    assert.deepEqual(g.standings.map(s => s.pts), ordenados.map(s => s.pts),
      `${g.label}: ordenada por puntos`);
  }
});

test('partidos solo entre equipos del grupo, marcadores completos o nulos', () => {
  for (const g of data.groups) {
    const equipos = new Set(g.standings.map(s => s.team));
    for (const m of g.matches) {
      assert.ok(equipos.has(m.home), `${g.label}: local ${m.home}`);
      assert.ok(equipos.has(m.away), `${g.label}: visitante ${m.away}`);
      assert.notEqual(m.home, m.away);
      const jugado = m.homeGoals != null;
      assert.equal(jugado, m.awayGoals != null, 'marcador completo o nulo');
      if (jugado) {
        assert.ok(Number.isInteger(m.homeGoals) && m.homeGoals >= 0);
        assert.ok(Number.isInteger(m.awayGoals) && m.awayGoals >= 0);
      }
      assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
    }
  }
});

test('sanciones: equipos reales, persona con iniciales y artículos existentes', () => {
  const porGrupo = Object.fromEntries(
    data.groups.map(g => [g.id, new Set(g.standings.map(s => s.team))]));
  for (const s of sanciones.sanciones) {
    assert.ok(porGrupo[s.group]?.has(s.team), `equipo de sanción: ${s.team}`);
    if (s.person) {
      assert.match(s.person, /^[A-ZÁÉÍÓÚÑ][\p{L}]+(?: [A-ZÁÉÍÓÚÑ]\.)+$/u,
        `persona con nombre e iniciales: ${s.person}`);
    }
    for (const art of s.articulos || []) {
      const base = art.startsWith('5.') ? art : art.split('.')[0];
      assert.ok(sanciones.articulos[base], `artículo ${art} tiene texto`);
    }
  }
  assert.ok(sanciones.actasHastaJornada >= 1);
});
