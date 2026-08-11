import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const SCRIPT = 'scripts/detect.mjs';

function proyectoTemporal() {
  return mkdtempSync(path.join(tmpdir(), 'harness-detect-'));
}

function detectar(destino) {
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino] });
  assert.equal(r.code, 0, `detect salio con codigo ${r.code}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

test('detecta next y react desde las dependencias de package.json', () => {
  const destino = proyectoTemporal();
  writeFileSync(
    path.join(destino, 'package.json'),
    JSON.stringify({ dependencies: { next: '15.0.0', react: '19.0.0' } }),
    'utf8',
  );
  const senales = detectar(destino);
  assert.ok(senales.frameworks.includes('next'));
  assert.ok(senales.frameworks.includes('react'));
  assert.ok(senales.gestores.includes('npm'));
});

test('detecta python y fastapi desde requirements.txt', () => {
  const destino = proyectoTemporal();
  writeFileSync(path.join(destino, 'requirements.txt'), 'fastapi==0.115.0\nuvicorn\n', 'utf8');
  const senales = detectar(destino);
  assert.ok(senales.lenguajes.includes('python'));
  assert.ok(senales.frameworks.includes('fastapi'));
});

test('un directorio vacio devuelve todas las listas vacias sin fallar', () => {
  const senales = detectar(proyectoTemporal());
  for (const valor of Object.values(senales)) {
    assert.deepEqual(valor, []);
  }
});

test('un package.json corrupto no impide detectar el resto de fuentes', () => {
  const destino = proyectoTemporal();
  writeFileSync(path.join(destino, 'package.json'), '{esto no es json', 'utf8');
  writeFileSync(path.join(destino, 'Dockerfile'), 'FROM node:22\n', 'utf8');
  const senales = detectar(destino);
  assert.ok(senales.infra.includes('docker'));
});

test('detecta github actions por el directorio de workflows', () => {
  const destino = proyectoTemporal();
  mkdirSync(path.join(destino, '.github', 'workflows'), { recursive: true });
  const senales = detectar(destino);
  assert.ok(senales.ci.includes('github-actions'));
});

test('anadir una dependencia a la tabla de senales basta para detectarla', () => {
  const destino = proyectoTemporal();
  const tabla = path.join(destino, 'senales-inventadas.json');
  writeFileSync(
    tabla,
    JSON.stringify({ npm: { platano: { frameworks: ['platano'] } }, python: {}, ficheros: {} }),
    'utf8',
  );
  writeFileSync(
    path.join(destino, 'package.json'),
    JSON.stringify({ dependencies: { platano: '1.0.0' } }),
    'utf8',
  );
  const r = ejecutarHook(SCRIPT, undefined, {
    args: [destino],
    env: { HARNESS_DETECT_SIGNALS: tabla },
  });
  assert.equal(r.code, 0);
  assert.ok(JSON.parse(r.stdout).frameworks.includes('platano'));
});
