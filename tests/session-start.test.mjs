import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook, RAIZ } from './helpers/run-hook.mjs';

const HOOK = 'hooks/session-start.mjs';

test('inyecta la rama actual del proyecto', () => {
  const r = ejecutarHook(HOOK, { session_id: 'x', source: 'startup', cwd: RAIZ });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Rama actual: \S+/);
});

test('la etiqueta lleva el nombre del proyecto destino, no el del harness', () => {
  const proyecto = path.join(tmpdir(), 'proyecto-del-cliente');
  mkdirSync(proyecto, { recursive: true });
  writeFileSync(path.join(proyecto, 'CLAUDE.md'), 'linea\n'.repeat(300), 'utf8');
  const r = ejecutarHook(HOOK, { cwd: proyecto });
  assert.match(r.stdout, /Estado del proyecto \(proyecto-del-cliente\)/);
});

test('no inyecta nada cuando toda la configuracion esta desactivada', () => {
  const ruta = path.join(tmpdir(), 'harness-sesion-vacia.json');
  writeFileSync(
    ruta,
    JSON.stringify({
      rama: false,
      cambiosSinCommitear: false,
      presupuestoClaudeMd: { activo: false, limiteLineas: 200 },
    }),
    'utf8',
  );
  const r = ejecutarHook(HOOK, { cwd: RAIZ }, { env: { HARNESS_SESSION_CONFIG: ruta } });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('avisa cuando CLAUDE.md supera el limite de lineas', () => {
  const proyecto = path.join(tmpdir(), 'harness-proyecto-prueba');
  mkdirSync(proyecto, { recursive: true });
  writeFileSync(path.join(proyecto, 'CLAUDE.md'), 'linea\n'.repeat(300), 'utf8');
  const r = ejecutarHook(HOOK, { cwd: proyecto });
  assert.match(r.stdout, /CLAUDE\.md tiene 30\d lineas/);
});

test('fail-open: un directorio que no es repositorio git no rompe el hook', () => {
  const r = ejecutarHook(HOOK, { cwd: tmpdir() });
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.stdout, /Rama actual/);
});

test('fail-open: stdin corrupto no rompe el hook', () => {
  const r = ejecutarHook(HOOK, '{basura');
  assert.equal(r.code, 0);
});
