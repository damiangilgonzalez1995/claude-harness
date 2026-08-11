import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const SCRIPT = 'scripts/install-skills.mjs';

function destinoLimpio() {
  return mkdtempSync(path.join(tmpdir(), 'harness-install-'));
}

function registro(destino) {
  return JSON.parse(
    readFileSync(path.join(destino, '.claude', 'skills', '.harness-installed.json'), 'utf8'),
  );
}

test('instala una skill y la inscribe en el registro', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility'] });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(existsSync(path.join(destino, '.claude', 'skills', 'accessibility', 'SKILL.md')));
  assert.deepEqual(registro(destino).instaladas, ['accessibility']);
});

test('reinstalar es idempotente: ni duplica ni falla', () => {
  const destino = destinoLimpio();
  ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility'] });
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility'] });
  assert.equal(r.code, 0);
  assert.deepEqual(registro(destino).instaladas, ['accessibility']);
});

test('un id inexistente no escribe nada y sale con codigo distinto de 0', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility', 'no-existe-esta'] });
  assert.notEqual(r.code, 0);
  assert.ok(!existsSync(path.join(destino, '.claude', 'skills', 'accessibility')));
  assert.match(r.stderr, /no-existe-esta/);
});

test('no pisa una skill ajena que ya estaba en el destino', () => {
  const destino = destinoLimpio();
  const ajena = path.join(destino, '.claude', 'skills', 'accessibility');
  mkdirSync(ajena, { recursive: true });
  writeFileSync(path.join(ajena, 'SKILL.md'), 'escrita a mano por el usuario', 'utf8');

  const r = ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility'] });
  assert.equal(r.code, 0);
  assert.equal(readFileSync(path.join(ajena, 'SKILL.md'), 'utf8'), 'escrita a mano por el usuario');
  assert.match(r.stderr, /accessibility/);
});

test('remove borra lo instalado y deja intacto lo ajeno', () => {
  const destino = destinoLimpio();
  ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility'] });

  const mia = path.join(destino, '.claude', 'skills', 'mia');
  mkdirSync(mia, { recursive: true });
  writeFileSync(path.join(mia, 'SKILL.md'), 'mia', 'utf8');

  const r = ejecutarHook(SCRIPT, undefined, { args: ['--remove', destino, 'accessibility', 'mia'] });
  assert.equal(r.code, 0);
  assert.ok(!existsSync(path.join(destino, '.claude', 'skills', 'accessibility')));
  assert.ok(existsSync(path.join(mia, 'SKILL.md')));
  assert.deepEqual(registro(destino).instaladas, []);
});

test('instala varias de una vez', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino, 'accessibility', 'api-design'] });
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(registro(destino).instaladas.sort(), ['accessibility', 'api-design']);
});
