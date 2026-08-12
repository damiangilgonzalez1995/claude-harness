import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook, RAIZ } from './helpers/run-hook.mjs';

const SCRIPT = 'scripts/bootstrap.mjs';

function destinoLimpio() {
  return mkdtempSync(path.join(tmpdir(), 'harness-bootstrap-'));
}

function ajustes(destino) {
  return JSON.parse(readFileSync(path.join(destino, '.claude', 'settings.json'), 'utf8'));
}

test('cablea los hooks con rutas absolutas al harness', () => {
  const destino = destinoLimpio();
  const r = ejecutarHook(SCRIPT, undefined, { args: [destino] });
  assert.equal(r.code, 0, r.stderr);

  const config = ajustes(destino);
  assert.deepEqual(Object.keys(config.hooks).sort(), [
    'PreCompact',
    'PreToolUse',
    'SessionEnd',
    'SessionStart',
  ]);
  for (const grupo of config.hooks.PreToolUse) assert.equal(grupo.matcher, 'Bash');

  for (const entradas of Object.values(config.hooks)) {
    for (const grupo of entradas) {
      for (const hook of grupo.hooks) {
        const ruta = hook.command.match(/^node "([^"]+)"/)[1];
        assert.ok(path.isAbsolute(ruta), `la ruta no es absoluta: ${ruta}`);
        assert.ok(existsSync(ruta), `el hook apunta a un fichero inexistente: ${ruta}`);
      }
    }
  }
});

test('deja el comando harness-skills con rutas absolutas, no relativas', () => {
  const destino = destinoLimpio();
  ejecutarHook(SCRIPT, undefined, { args: [destino] });

  const comando = readFileSync(
    path.join(destino, '.claude', 'commands', 'harness-skills.md'),
    'utf8',
  );
  assert.doesNotMatch(comando, /node scripts\//);
  assert.ok(comando.includes(RAIZ.replace(/\\/g, '/')));
});

test('ejecutarlo dos veces deja exactamente el mismo resultado', () => {
  const destino = destinoLimpio();
  ejecutarHook(SCRIPT, undefined, { args: [destino] });
  const primera = readFileSync(path.join(destino, '.claude', 'settings.json'), 'utf8');
  ejecutarHook(SCRIPT, undefined, { args: [destino] });
  const segunda = readFileSync(path.join(destino, '.claude', 'settings.json'), 'utf8');
  assert.equal(primera, segunda);
});

test('preserva los hooks y los ajustes que ya tenia el proyecto', () => {
  const destino = destinoLimpio();
  mkdirSync(path.join(destino, '.claude'), { recursive: true });
  writeFileSync(
    path.join(destino, '.claude', 'settings.json'),
    JSON.stringify({
      permissions: { allow: ['Bash(npm test)'] },
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'node "C:/mio/avisa.mjs"' }] }],
        PreToolUse: [
          { matcher: 'Bash', hooks: [{ type: 'command', command: 'node "C:/mio/guard.mjs"' }] },
        ],
      },
    }),
    'utf8',
  );

  ejecutarHook(SCRIPT, undefined, { args: [destino] });
  const config = ajustes(destino);

  assert.deepEqual(config.permissions.allow, ['Bash(npm test)']);
  assert.equal(config.hooks.Stop[0].hooks[0].command, 'node "C:/mio/avisa.mjs"');
  const comandosPreToolUse = config.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(comandosPreToolUse.some((c) => c.includes('C:/mio/guard.mjs')));
  assert.ok(comandosPreToolUse.some((c) => c.includes('danger-guard.mjs')));
});

test('remove quita solo lo del harness y poda lo que queda vacio', () => {
  const destino = destinoLimpio();
  mkdirSync(path.join(destino, '.claude'), { recursive: true });
  writeFileSync(
    path.join(destino, '.claude', 'settings.json'),
    JSON.stringify({
      hooks: { Stop: [{ hooks: [{ type: 'command', command: 'node "C:/mio/avisa.mjs"' }] }] },
    }),
    'utf8',
  );

  ejecutarHook(SCRIPT, undefined, { args: [destino] });
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--remove', destino] });
  assert.equal(r.code, 0, r.stderr);

  const config = ajustes(destino);
  assert.deepEqual(Object.keys(config.hooks), ['Stop']);
  assert.ok(!existsSync(path.join(destino, '.claude', 'commands', 'harness-skills.md')));
});

test('remove sobre un proyecto sin ajustes no rompe', () => {
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--remove', destinoLimpio()] });
  assert.equal(r.code, 0);
});

test('se niega a instalarse sobre el propio harness', () => {
  const r = ejecutarHook(SCRIPT, undefined, { args: [RAIZ] });
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /sobre si mismo/);

  // La plantilla del comando conserva sus rutas relativas: es la unica fuente del texto.
  const plantilla = readFileSync(
    path.join(RAIZ, '.claude', 'commands', 'harness-skills.md'),
    'utf8',
  );
  assert.match(plantilla, /node scripts\/detect\.mjs/);
});
