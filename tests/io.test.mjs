import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ejecutarHook } from './helpers/run-hook.mjs';

test('readHookInput devuelve el objeto cuando el stdin es JSON valido', () => {
  const r = ejecutarHook('tests/fixtures/eco-entrada.mjs', { tool_name: 'Bash' });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), { tool_name: 'Bash' });
});

test('readHookInput degrada a objeto vacio con JSON malformado', () => {
  const r = ejecutarHook('tests/fixtures/eco-entrada.mjs', '{esto no es json');
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), {});
});

test('readHookInput degrada a objeto vacio con stdin vacio', () => {
  const r = ejecutarHook('tests/fixtures/eco-entrada.mjs');
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), {});
});

test('deny imprime la decision de denegacion y sale con codigo 0', () => {
  const r = ejecutarHook('tests/fixtures/deniega.mjs');
  assert.equal(r.code, 0);
  const salida = JSON.parse(r.stdout);
  assert.equal(salida.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(salida.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(salida.hookSpecificOutput.permissionDecisionReason, 'razon de prueba');
});
