import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook, RAIZ } from './helpers/run-hook.mjs';

const CORE = [
  'code-review',
  'domain-modeling',
  'grilling',
  'grill-with-docs',
  'handoff',
  'implement',
  'prototype',
  'research',
  'teach',
  'to-spec',
  'to-tickets',
  'wayfinder',
];

function destinoLimpio() {
  return mkdtempSync(path.join(tmpdir(), 'harness-core-'));
}

function instaladas(destino) {
  return readdirSync(path.join(destino, '.claude', 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

test('las skills de proceso estan en catalog/core con su SKILL.md', () => {
  for (const id of CORE) {
    const ruta = path.join(RAIZ, 'catalog', 'core', id, 'SKILL.md');
    assert.ok(existsSync(ruta), `falta ${id}`);
    assert.match(readFileSync(ruta, 'utf8'), /^---/);
  }
});

test('install-skills instala una skill de proceso aunque no este en el manifiesto', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook('scripts/install-skills.mjs', undefined, { args: [destino, 'handoff'] });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(existsSync(path.join(destino, '.claude', 'skills', 'handoff', 'SKILL.md')));
});

test('en una colision de nombre gana la skill de proceso', () => {
  const destino = destinoLimpio();
  ejecutarHook('scripts/install-skills.mjs', undefined, { args: [destino, 'code-review'] });
  const instalada = readFileSync(
    path.join(destino, '.claude', 'skills', 'code-review', 'SKILL.md'),
    'utf8',
  );
  const propia = readFileSync(path.join(RAIZ, 'catalog', 'core', 'code-review', 'SKILL.md'), 'utf8');
  assert.equal(instalada, propia);
});

test('el catalogo no ofrece las skills de proceso: van siempre, no compiten por el tope de 8', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook('scripts/catalog.mjs', undefined, { args: ['--disponibles', destino] });
  const ids = JSON.parse(r.stdout).map((s) => s.id);
  for (const id of CORE) {
    assert.ok(!ids.includes(id), `${id} no deberia ofrecerse en el catalogo`);
  }
});

test('bootstrap instala las skills de proceso en el proyecto destino', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook('scripts/bootstrap.mjs', undefined, { args: [destino] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(instaladas(destino), [...CORE].sort());
});

test('bootstrap --remove se lleva tambien las skills de proceso', () => {
  const destino = destinoLimpio();
  ejecutarHook('scripts/bootstrap.mjs', undefined, { args: [destino] });
  const r = ejecutarHook('scripts/bootstrap.mjs', undefined, { args: ['--remove', destino] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(instaladas(destino), []);
});

test('bootstrap --remove no deja restos: tambien quita las skills de stack instaladas despues', () => {
  const destino = destinoLimpio();
  ejecutarHook('scripts/bootstrap.mjs', undefined, { args: [destino] });
  ejecutarHook('scripts/install-skills.mjs', undefined, { args: [destino, 'nextjs'] });
  ejecutarHook('scripts/bootstrap.mjs', undefined, { args: ['--remove', destino] });
  assert.deepEqual(instaladas(destino), []);
});
