import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const HOOK = 'hooks/ship-guard.mjs';

function git(argumentos, cwd) {
  execFileSync('git', argumentos, { cwd, stdio: 'ignore' });
}

// Repositorio con un commit y una rama de trabajo limpia.
function repoLimpio() {
  const dir = mkdtempSync(path.join(tmpdir(), 'harness-ship-'));
  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'prueba@ejemplo.com'], dir);
  git(['config', 'user.name', 'Prueba'], dir);
  writeFileSync(path.join(dir, 'a.txt'), 'uno\n', 'utf8');
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'inicial'], dir);
  git(['checkout', '-q', '-b', 'feat/algo'], dir);
  return dir;
}

function payload(comando, cwd) {
  return { tool_name: 'Bash', tool_input: { command: comando }, cwd };
}

function decision(resultado) {
  return resultado.stdout ? JSON.parse(resultado.stdout).hookSpecificOutput : null;
}

test('deniega volver a main con cambios sin commitear', () => {
  const dir = repoLimpio();
  writeFileSync(path.join(dir, 'a.txt'), 'dos\n', 'utf8');
  const r = ejecutarHook(HOOK, payload('git checkout main', dir));
  assert.equal(r.code, 0);
  assert.equal(decision(r).permissionDecision, 'deny');
  assert.match(decision(r).permissionDecisionReason, /feat\/algo/);
});

test('deniega tambien con git switch y con merge', () => {
  const dir = repoLimpio();
  writeFileSync(path.join(dir, 'a.txt'), 'dos\n', 'utf8');
  assert.equal(decision(ejecutarHook(HOOK, payload('git switch main', dir))).permissionDecision, 'deny');
  assert.equal(decision(ejecutarHook(HOOK, payload('git merge feat/algo', dir))).permissionDecision, 'deny');
});

test('deniega volver a main con commits sin subir', () => {
  const origen = mkdtempSync(path.join(tmpdir(), 'harness-remoto-'));
  git(['init', '-q', '--bare'], origen);

  const dir = repoLimpio();
  git(['remote', 'add', 'origin', origen], dir);
  git(['push', '-q', '-u', 'origin', 'feat/algo'], dir);
  writeFileSync(path.join(dir, 'b.txt'), 'nuevo\n', 'utf8');
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'sin subir'], dir);

  const r = ejecutarHook(HOOK, payload('git checkout main', dir));
  assert.equal(decision(r).permissionDecision, 'deny');
  assert.match(decision(r).permissionDecisionReason, /sin subir|sin pushear|push/i);
});

test('deja pasar si la rama esta limpia y subida', () => {
  const origen = mkdtempSync(path.join(tmpdir(), 'harness-remoto-'));
  git(['init', '-q', '--bare'], origen);
  const dir = repoLimpio();
  git(['remote', 'add', 'origin', origen], dir);
  git(['push', '-q', '-u', 'origin', 'feat/algo'], dir);

  const r = ejecutarHook(HOOK, payload('git checkout main', dir));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('no se mete en comandos que no son irse al trunk o mergear', () => {
  const dir = repoLimpio();
  writeFileSync(path.join(dir, 'a.txt'), 'dos\n', 'utf8');
  for (const comando of ['git status', 'git checkout feat/otra', 'npm test', 'git commit -m x']) {
    const r = ejecutarHook(HOOK, payload(comando, dir));
    assert.equal(r.stdout, '', `no deberia meterse en: ${comando}`);
  }
});

test('fail-open: fuera de un repositorio git deja pasar', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'harness-ship-'));
  const r = ejecutarHook(HOOK, payload('git checkout main', dir));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('fail-open: stdin corrupto deja pasar', () => {
  const r = ejecutarHook(HOOK, '{basura');
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});
