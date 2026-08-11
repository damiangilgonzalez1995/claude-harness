import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const HOOK = 'hooks/compact-checkpoint.mjs';

test('imprime el recordatorio de volcado antes de compactar', () => {
  const r = ejecutarHook(HOOK, { session_id: 'x' });
  assert.equal(r.code, 0);
  assert.ok(r.stdout.trim().length > 0);
});

test('el texto del recordatorio sale de la configuracion, no del codigo', () => {
  const ruta = path.join(tmpdir(), 'harness-compact-prueba.md');
  writeFileSync(ruta, 'recordatorio inventado para la prueba\n', 'utf8');
  const r = ejecutarHook(HOOK, { session_id: 'x' }, { env: { HARNESS_COMPACT_MESSAGE: ruta } });
  assert.match(r.stdout, /recordatorio inventado para la prueba/);
});

test('fail-open: sin fichero de mensaje no imprime nada y sale con codigo 0', () => {
  const r = ejecutarHook(
    HOOK,
    { session_id: 'x' },
    { env: { HARNESS_COMPACT_MESSAGE: path.join(tmpdir(), 'no-existe.md') } },
  );
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});
