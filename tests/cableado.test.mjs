import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './helpers/run-hook.mjs';

const ajustes = JSON.parse(readFileSync(path.join(RAIZ, '.claude', 'settings.json'), 'utf8'));

test('cablea exactamente los tres eventos de la fase 1', () => {
  assert.deepEqual(Object.keys(ajustes.hooks).sort(), ['PreCompact', 'PreToolUse', 'SessionStart']);
});

test('solo PreToolUse lleva matcher, y es Bash', () => {
  assert.equal(ajustes.hooks.PreToolUse[0].matcher, 'Bash');
  assert.equal(ajustes.hooks.SessionStart[0].matcher, undefined);
  assert.equal(ajustes.hooks.PreCompact[0].matcher, undefined);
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
