import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const SCRIPT = 'scripts/catalog.mjs';

function proyectoConSkill(id) {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const carpeta = path.join(destino, '.claude', 'skills', id);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(path.join(carpeta, 'SKILL.md'), '---\nname: ' + id + '\n---\n', 'utf8');
  return destino;
}

test('las disponibles traen id y descripcion', () => {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--disponibles', destino] });
  assert.equal(r.code, 0);
  const lista = JSON.parse(r.stdout);
  assert.ok(lista.length > 200);
  assert.ok(lista.every((s) => typeof s.id === 'string' && typeof s.description === 'string'));
});

test('las disponibles excluyen las ya instaladas', () => {
  const destino = proyectoConSkill('accessibility');
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--disponibles', destino] });
  const ids = JSON.parse(r.stdout).map((s) => s.id);
  assert.ok(!ids.includes('accessibility'));
});

test('las instaladas listan lo que hay en el destino', () => {
  const destino = proyectoConSkill('accessibility');
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--instaladas', destino] });
  assert.deepEqual(
    JSON.parse(r.stdout).map((s) => s.id),
    ['accessibility'],
  );
});

test('un destino sin .claude/skills no rompe', () => {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--instaladas', destino] });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), []);
});
