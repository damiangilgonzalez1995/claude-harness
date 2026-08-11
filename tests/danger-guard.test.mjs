import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const HOOK = 'hooks/danger-guard.mjs';

function payload(comando) {
  return { tool_name: 'Bash', tool_input: { command: comando } };
}

test('deniega un borrado recursivo forzado', () => {
  const r = ejecutarHook(HOOK, payload('rm -rf ./build'));
  assert.equal(r.code, 0);
  const salida = JSON.parse(r.stdout);
  assert.equal(salida.hookSpecificOutput.permissionDecision, 'deny');
  assert.ok(salida.hookSpecificOutput.permissionDecisionReason.length > 0);
});

test('deniega un push forzado a main', () => {
  const r = ejecutarHook(HOOK, payload('git push --force origin main'));
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('deja pasar un comando inocuo sin imprimir nada', () => {
  const r = ejecutarHook(HOOK, payload('git status'));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('ignora herramientas que no son Bash', () => {
  const r = ejecutarHook(HOOK, { tool_name: 'Read', tool_input: { command: 'rm -rf /' } });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('fail-open: stdin corrupto no deniega ni rompe', () => {
  const r = ejecutarHook(HOOK, '{basura');
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('fail-open: fichero de patrones ilegible no deniega ni rompe', () => {
  const r = ejecutarHook(HOOK, payload('rm -rf ./build'), {
    env: { HARNESS_DANGER_PATTERNS: path.join(tmpdir(), 'no-existe-este-fichero.json') },
  });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('un patron nuevo solo en configuracion se aplica sin tocar codigo', () => {
  const ruta = path.join(tmpdir(), 'harness-patrones-prueba.json');
  writeFileSync(
    ruta,
    JSON.stringify([{ id: 'inventado', pattern: 'platano', reason: 'BLOQUEADO — prueba' }]),
    'utf8',
  );
  const r = ejecutarHook(HOOK, payload('echo platano'), {
    env: { HARNESS_DANGER_PATTERNS: ruta },
  });
  assert.equal(
    JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason,
    'BLOQUEADO — prueba',
  );
});
