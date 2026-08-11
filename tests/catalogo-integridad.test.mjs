import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { RAIZ } from './helpers/run-hook.mjs';

const manifiesto = JSON.parse(readFileSync(path.join(RAIZ, 'catalog', 'manifest.json'), 'utf8'));

test('el manifiesto declara las mismas skills que hay en disco', () => {
  const enDisco = readdirSync(path.join(RAIZ, 'catalog', 'skills'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  const enManifiesto = manifiesto.skills.map((s) => s.id).sort();
  assert.deepEqual(enManifiesto, enDisco);
});

test('cada skill del manifiesto tiene su SKILL.md y una descripcion', () => {
  for (const skill of manifiesto.skills) {
    const ruta = path.join(RAIZ, 'catalog', 'skills', skill.id, 'SKILL.md');
    assert.ok(existsSync(ruta), `falta SKILL.md en ${skill.id}`);
    assert.ok(
      skill.description && skill.description.length > 10,
      `descripcion pobre en ${skill.id}`,
    );
  }
});

test('se conserva la licencia del catalogo de origen', () => {
  const licencia = readFileSync(path.join(RAIZ, 'catalog', 'LICENSE-rsc-harness'), 'utf8');
  assert.match(licencia, /MIT License/);
  assert.match(licencia, /Eric Risco/);
});
