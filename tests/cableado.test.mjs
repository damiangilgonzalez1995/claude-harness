import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './helpers/run-hook.mjs';

const ajustes = JSON.parse(readFileSync(path.join(RAIZ, '.claude', 'settings.json'), 'utf8'));

test('cablea los cuatro eventos del harness', () => {
  assert.deepEqual(Object.keys(ajustes.hooks).sort(), [
    'PreCompact',
    'PreToolUse',
    'SessionEnd',
    'SessionStart',
  ]);
});

test('los dos guards viven bajo PreToolUse', () => {
  const comandos = ajustes.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(comandos.some((c) => c.includes('danger-guard.mjs')));
  assert.ok(comandos.some((c) => c.includes('ship-guard.mjs')));
});

test('el checkpoint cubre los dos momentos en que se pierde el contexto', () => {
  for (const evento of ['PreCompact', 'SessionEnd']) {
    const comandos = ajustes.hooks[evento].flatMap((g) => g.hooks.map((h) => h.command));
    assert.ok(comandos.some((c) => c.includes('compact-checkpoint.mjs')), `falta en ${evento}`);
  }
});

test('solo PreToolUse lleva matcher, y es Bash', () => {
  for (const grupo of ajustes.hooks.PreToolUse) assert.equal(grupo.matcher, 'Bash');
  assert.equal(ajustes.hooks.SessionStart[0].matcher, undefined);
  assert.equal(ajustes.hooks.PreCompact[0].matcher, undefined);
  assert.equal(ajustes.hooks.SessionEnd[0].matcher, undefined);
});

test('todos los hooks se lanzan con node y apuntan a un fichero existente', () => {
  for (const entradas of Object.values(ajustes.hooks)) {
    for (const grupo of entradas) {
      for (const hook of grupo.hooks) {
        assert.equal(hook.type, 'command');
        assert.match(hook.command, /^node "/);
        const ruta = hook.command.match(/^node "([^"]+)"/)[1];
        assert.ok(existsSync(ruta), `el hook apunta a un fichero inexistente: ${ruta}`);
      }
    }
  }
});
