# Plan de implementación — claude-harness fase 1

> **Para agentes ejecutores:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development
> (recomendada) o superpowers:executing-plans para implementar este plan tarea a tarea.
> Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** una capa always-on de tres hooks para Claude Code, cableada sobre este mismo
repositorio, con el motor separado de los datos de configuración.

**Arquitectura:** tres ficheros `.mjs` autónomos, uno por evento (`SessionStart`,
`PreToolUse:Bash`, `PreCompact`), que comparten un único módulo `hooks/lib/io.mjs` con los
contratos de entrada y salida. Ningún hook contiene patrones ni textos de política: todo eso
vive en `config/`. Todos los hooks son fail-open: ante cualquier error salen con código 0 sin
imprimir nada.

**Stack:** Node 22 con módulos ES (`.mjs`), cero dependencias externas, `node --test` nativo.

## Restricciones globales

- Todo en español: comentarios, documentación, mensajes de commit. Identificadores en inglés
  cuando sean de la API de Claude Code; en español cuando sean propios.
- Sin emojis en código ni en documentos.
- Cero dependencias de terceros, ni en producción ni en desarrollo.
- Plataforma Windows: rutas con barra normal (`/`) en `settings.json`, hooks lanzados siempre
  como `node "<ruta>"`, nunca como script de shell.
- Fail-open sin excepciones: ningún hook puede lanzar, ni salir con código distinto de 0.
- Ningún hook depende del directorio de trabajo: las rutas se resuelven desde `import.meta.url`.
- Referencia de diseño: `docs/superpowers/specs/2026-08-11-claude-harness-design.md`.

## Estructura de ficheros

| Fichero | Responsabilidad |
|---|---|
| `package.json` | tipo de módulo y script `test`. Sin dependencias |
| `.gitignore` | `node_modules/` |
| `hooks/lib/io.mjs` | los tres contratos de la API de hooks: leer stdin, inyectar, denegar |
| `hooks/danger-guard.mjs` | `PreToolUse:Bash`. Contrasta el comando con los patrones y deniega |
| `hooks/session-start.mjs` | `SessionStart`. Inyecta estado dinámico del proyecto |
| `hooks/compact-checkpoint.mjs` | `PreCompact`. Imprime el recordatorio de volcado |
| `config/danger-patterns.json` | patrones peligrosos, cada uno con su razón |
| `config/session-context.json` | qué bloques inyecta `session-start` y con qué límites |
| `config/compact-checkpoint.md` | texto del recordatorio de compactación |
| `tests/helpers/run-hook.mjs` | lanza un hook como subproceso con stdin y devuelve stdout y código |
| `tests/fixtures/*.mjs` | scripts mínimos para probar `io.mjs` a través de un proceso real |
| `tests/*.test.mjs` | un fichero de test por hook, más el de `io.mjs` y el del cableado |
| `.claude/settings.json` | cableado local de los tres hooks (dogfooding) |
| `README.md` | el mapa didáctico de los tres contratos y sus límites |

Nota de desviación respecto a la spec: la spec listaba dos ficheros en `config/`. Este plan
añade un tercero, `config/compact-checkpoint.md`, porque el texto del recordatorio es contenido
de política y, por el principio rector, no puede vivir dentro del código del hook.

---

### Tarea 1: Andamiaje y módulo de contratos `io.mjs`

**Ficheros:**
- Crear: `package.json`, `.gitignore`
- Crear: `hooks/lib/io.mjs`
- Crear: `tests/helpers/run-hook.mjs`, `tests/fixtures/eco-entrada.mjs`, `tests/fixtures/deniega.mjs`
- Test: `tests/io.test.mjs`

**Interfaces:**
- Consume: nada.
- Produce:
  - `readHookInput(): object` — parsea el JSON de stdin. Devuelve `{}` ante cualquier problema.
  - `injectContext(texto: string): void` — escribe texto plano en stdout. No hace nada si el texto es vacío.
  - `deny(razon: string): never` — escribe el JSON de denegación en stdout y termina el proceso con código 0.
  - `ejecutarHook(rutaRelativa: string, entrada?: object|string): { stdout: string, stderr: string, code: number }` (helper de tests).

- [ ] **Paso 1: crear el andamiaje mínimo**

`package.json`:

```json
{
  "name": "claude-harness",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Capa always-on de hooks para Claude Code",
  "scripts": {
    "test": "node --test tests/"
  }
}
```

`.gitignore`:

```
node_modules/
```

- [ ] **Paso 2: escribir el helper de tests**

`tests/helpers/run-hook.mjs`:

```js
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Lanza un hook como proceso real, tal y como lo lanzaria Claude Code.
// entrada: objeto (se serializa a JSON), cadena literal, o undefined (stdin vacio).
export function ejecutarHook(rutaRelativa, entrada, opciones = {}) {
  const cuerpo =
    entrada === undefined ? '' : typeof entrada === 'string' ? entrada : JSON.stringify(entrada);
  const resultado = spawnSync(process.execPath, [path.join(RAIZ, rutaRelativa)], {
    input: cuerpo,
    encoding: 'utf8',
    env: { ...process.env, ...(opciones.env ?? {}) },
  });
  return {
    stdout: resultado.stdout ?? '',
    stderr: resultado.stderr ?? '',
    code: resultado.status,
  };
}

export { RAIZ };
```

- [ ] **Paso 3: escribir el test que falla**

`tests/io.test.mjs`:

```js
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
```

`tests/fixtures/eco-entrada.mjs`:

```js
import { readHookInput, injectContext } from '../../hooks/lib/io.mjs';

injectContext(JSON.stringify(readHookInput()));
```

`tests/fixtures/deniega.mjs`:

```js
import { deny } from '../../hooks/lib/io.mjs';

deny('razon de prueba');
```

- [ ] **Paso 4: ejecutar el test y comprobar que falla**

Ejecuta: `npm test`
Esperado: FALLA. Los fixtures no encuentran `hooks/lib/io.mjs` (`ERR_MODULE_NOT_FOUND`).

- [ ] **Paso 5: implementar `hooks/lib/io.mjs`**

```js
// Los tres contratos de la API de hooks de Claude Code, en un solo sitio.
// Inyectar contexto y denegar una accion son contratos distintos, no dos usos del mismo.
import { readFileSync } from 'node:fs';

// Lee el payload que Claude Code entrega por stdin como JSON.
// Fail-open: sin stdin, descriptor cerrado o JSON malformado devuelve {} y nunca lanza.
export function readHookInput() {
  try {
    const bruto = readFileSync(0, 'utf8');
    if (!bruto || !bruto.trim()) return {};
    const datos = JSON.parse(bruto);
    return datos && typeof datos === 'object' ? datos : {};
  } catch {
    return {};
  }
}

// Contrato de inyeccion: el texto plano escrito en stdout se anexa al contexto.
export function injectContext(texto) {
  if (!texto) return;
  process.stdout.write(String(texto));
}

// Contrato de decision: JSON en stdout. La razon se redacta como instruccion al modelo,
// no como una simple negativa.
export function deny(razon) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: String(razon),
      },
    }),
  );
  process.exit(0);
}
```

- [ ] **Paso 6: ejecutar el test y comprobar que pasa**

Ejecuta: `npm test`
Esperado: PASA, 4 tests en verde.

- [ ] **Paso 7: commit**

```bash
git add package.json .gitignore hooks/lib/io.mjs tests/
git commit -m "feat: contratos de hook (leer stdin, inyectar contexto, denegar)"
```

---

### Tarea 2: `danger-guard` y sus patrones

**Ficheros:**
- Crear: `hooks/danger-guard.mjs`
- Crear: `config/danger-patterns.json`
- Test: `tests/danger-guard.test.mjs`

**Interfaces:**
- Consume: `readHookInput()` y `deny(razon)` de `hooks/lib/io.mjs`; `ejecutarHook()` de `tests/helpers/run-hook.mjs`.
- Produce: el hook lee la variable de entorno `HARNESS_DANGER_PATTERNS`; si está definida, usa
  esa ruta como fichero de patrones en lugar de `config/danger-patterns.json`. El instalador de
  la fase 2 y los tests dependen de ese punto de extensión.
- Formato de cada patrón: `{ "id": string, "pattern": string (regex), "reason": string }`.

- [ ] **Paso 1: escribir el test que falla**

`tests/danger-guard.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const HOOK = 'hooks/danger-guard.mjs';

function payload(comando) {
  return { tool_name: 'Bash', tool_input: { command: comando } };
}

test('deniega un borrado recursivo forzado', () => {
  const r = ejecutarHook(HOOK, payload('rm -rf ./build'));
  assert.equal(r.code, 0);
  const salida = JSON.parse(r.stdout);
  assert.equal(salida.hookSpecificOutput.permissionDecision, 'deny');
  assert.ok(salida.hookSpecificOutput.permissionDecisionReason.length > 0);
});

test('deniega un push forzado a main', () => {
  const r = ejecutarHook(HOOK, payload('git push --force origin main'));
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('deja pasar un comando inocuo sin imprimir nada', () => {
  const r = ejecutarHook(HOOK, payload('git status'));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('ignora herramientas que no son Bash', () => {
  const r = ejecutarHook(HOOK, { tool_name: 'Read', tool_input: { command: 'rm -rf /' } });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('fail-open: stdin corrupto no deniega ni rompe', () => {
  const r = ejecutarHook(HOOK, '{basura');
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('fail-open: fichero de patrones ilegible no deniega ni rompe', () => {
  const r = ejecutarHook(HOOK, payload('rm -rf ./build'), {
    env: { HARNESS_DANGER_PATTERNS: path.join(tmpdir(), 'no-existe-este-fichero.json') },
  });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});

test('un patron nuevo solo en configuracion se aplica sin tocar codigo', () => {
  const ruta = path.join(tmpdir(), 'harness-patrones-prueba.json');
  writeFileSync(
    ruta,
    JSON.stringify([{ id: 'inventado', pattern: 'platano', reason: 'BLOQUEADO — prueba' }]),
    'utf8',
  );
  const r = ejecutarHook(HOOK, payload('echo platano'), {
    env: { HARNESS_DANGER_PATTERNS: ruta },
  });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason, 'BLOQUEADO — prueba');
});
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/danger-guard.test.mjs`
Esperado: FALLA. No existe `hooks/danger-guard.mjs`.

- [ ] **Paso 3: escribir el fichero de patrones**

`config/danger-patterns.json`:

```json
[
  {
    "id": "rm-recursivo-forzado",
    "pattern": "\\brm\\b[^\\n]*(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|-r\\s+-f|-f\\s+-r)",
    "reason": "BLOQUEADO — borrado recursivo forzado. No lo ejecutes. Explica el riesgo y propon una alternativa acotada: nombra las rutas exactas, lista primero lo que se borraria, o mueve a una carpeta temporal en vez de borrar."
  },
  {
    "id": "git-push-forzado",
    "pattern": "\\bgit\\s+push\\b[^\\n]*(--force\\b|-f\\b)",
    "reason": "BLOQUEADO — push forzado. No lo ejecutes. Reescribe la historia remota solo si el usuario lo pide de forma explicita; mientras tanto propon --force-with-lease sobre una rama que no sea la principal, o un commit nuevo que revierta."
  },
  {
    "id": "git-reset-hard",
    "pattern": "\\bgit\\s+reset\\b[^\\n]*--hard\\b",
    "reason": "BLOQUEADO — reset --hard descarta trabajo sin recuperacion facil. No lo ejecutes. Propon primero git stash o una rama de respaldo, y confirma con el usuario que entiende que se pierden los cambios."
  },
  {
    "id": "sql-destructivo-sin-where",
    "pattern": "\\b(DROP\\s+(TABLE|DATABASE)|TRUNCATE\\s+TABLE|DELETE\\s+FROM\\s+[a-zA-Z_.\"`]+\\s*;)",
    "reason": "BLOQUEADO — sentencia SQL destructiva o DELETE sin WHERE. No la ejecutes. Propon primero un SELECT que cuente las filas afectadas, una clausula WHERE acotada, y una copia de seguridad de la tabla."
  }
]
```

- [ ] **Paso 4: implementar el hook**

`hooks/danger-guard.mjs`:

```js
// PreToolUse (matcher Bash). Contrasta el comando propuesto con los patrones de
// config/danger-patterns.json y deniega la llamada antes de que ocurra.
// No es un mecanismo de seguridad: son expresiones regulares y ante la duda deja pasar.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, deny } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_PATRONES =
  process.env.HARNESS_DANGER_PATTERNS ?? path.join(AQUI, '..', 'config', 'danger-patterns.json');

function cargarPatrones() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_PATRONES, 'utf8'));
    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

function comandoDe(entrada) {
  const argumentos = entrada.tool_input ?? entrada.toolInput ?? {};
  return typeof argumentos.command === 'string' ? argumentos.command : '';
}

try {
  const entrada = readHookInput();
  const herramienta = entrada.tool_name ?? entrada.toolName;
  if (herramienta && herramienta !== 'Bash') process.exit(0);

  const comando = comandoDe(entrada);
  if (comando) {
    for (const patron of cargarPatrones()) {
      let expresion;
      try {
        expresion = new RegExp(patron.pattern, 'i');
      } catch {
        continue; // un patron invalido se ignora, no tumba el hook
      }
      if (expresion.test(comando) && patron.reason) deny(patron.reason);
    }
  }
} catch {
  // Fail-open: cualquier fallo del guard deja pasar el comando.
}

process.exit(0);
```

- [ ] **Paso 5: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 11 tests en verde (4 de la tarea 1 + 7 de esta).

- [ ] **Paso 6: commit**

```bash
git add hooks/danger-guard.mjs config/danger-patterns.json tests/danger-guard.test.mjs
git commit -m "feat: guard de comandos destructivos con patrones en configuracion"
```

---

### Tarea 3: `session-start` e inyección de estado dinámico

**Ficheros:**
- Crear: `hooks/session-start.mjs`
- Crear: `config/session-context.json`
- Test: `tests/session-start.test.mjs`

**Interfaces:**
- Consume: `readHookInput()` e `injectContext(texto)` de `hooks/lib/io.mjs`.
- Produce: el hook lee `HARNESS_SESSION_CONFIG` como ruta alternativa a
  `config/session-context.json`. El directorio del proyecto sale de `entrada.cwd`, con
  `process.cwd()` como respaldo.
- Formato de la configuración:
  `{ "rama": boolean, "cambiosSinCommitear": boolean, "presupuestoClaudeMd": { "activo": boolean, "limiteLineas": number } }`

- [ ] **Paso 1: escribir el test que falla**

`tests/session-start.test.mjs`:

```js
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
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/session-start.test.mjs`
Esperado: FALLA. No existe `hooks/session-start.mjs`.

- [ ] **Paso 3: escribir la configuración**

`config/session-context.json`:

```json
{
  "rama": true,
  "cambiosSinCommitear": true,
  "presupuestoClaudeMd": {
    "activo": true,
    "limiteLineas": 200
  }
}
```

- [ ] **Paso 4: implementar el hook**

`hooks/session-start.mjs`:

```js
// SessionStart. Inyecta el estado que un fichero estatico como CLAUDE.md no puede conocer:
// rama actual, si hay trabajo sin commitear, y el peso real de CLAUDE.md en contexto.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, injectContext } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_CONFIG =
  process.env.HARNESS_SESSION_CONFIG ?? path.join(AQUI, '..', 'config', 'session-context.json');

const CONFIG_POR_DEFECTO = {
  rama: true,
  cambiosSinCommitear: true,
  presupuestoClaudeMd: { activo: true, limiteLineas: 200 },
};

function cargarConfig() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_CONFIG, 'utf8'));
    return { ...CONFIG_POR_DEFECTO, ...datos };
  } catch {
    return CONFIG_POR_DEFECTO;
  }
}

function git(argumentos, cwd) {
  try {
    return execFileSync('git', argumentos, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function lineasDeClaudeMd(cwd) {
  try {
    const ruta = path.join(cwd, 'CLAUDE.md');
    if (!existsSync(ruta)) return 0;
    return readFileSync(ruta, 'utf8').split('\n').length;
  } catch {
    return 0;
  }
}

try {
  const entrada = readHookInput();
  const cwd = typeof entrada.cwd === 'string' && entrada.cwd ? entrada.cwd : process.cwd();
  const config = cargarConfig();
  const lineas = [];

  if (config.rama) {
    const rama = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
    if (rama) lineas.push(`- Rama actual: ${rama}`);
  }

  if (config.cambiosSinCommitear) {
    const estado = git(['status', '--porcelain'], cwd);
    if (estado) lineas.push('- Hay cambios sin commitear en el arbol de trabajo.');
  }

  const presupuesto = config.presupuestoClaudeMd ?? CONFIG_POR_DEFECTO.presupuestoClaudeMd;
  if (presupuesto.activo) {
    const total = lineasDeClaudeMd(cwd);
    if (total > presupuesto.limiteLineas) {
      lineas.push(
        `- Aviso: CLAUDE.md tiene ${total} lineas (limite recomendado: ${presupuesto.limiteLineas}). Se lee en cada turno, asi que cada linea se paga siempre.`,
      );
    }
  }

  if (lineas.length > 0) {
    injectContext(`Estado del proyecto (claude-harness):\n${lineas.join('\n')}\n`);
  }
} catch {
  // Fail-open: si no se puede calcular el estado, la sesion arranca sin el.
}

process.exit(0);
```

- [ ] **Paso 5: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 16 tests en verde.

- [ ] **Paso 6: commit**

```bash
git add hooks/session-start.mjs config/session-context.json tests/session-start.test.mjs
git commit -m "feat: inyeccion de estado dinamico del proyecto al arrancar la sesion"
```

---

### Tarea 4: `compact-checkpoint`

**Ficheros:**
- Crear: `hooks/compact-checkpoint.mjs`
- Crear: `config/compact-checkpoint.md`
- Test: `tests/compact-checkpoint.test.mjs`

**Interfaces:**
- Consume: `readHookInput()` e `injectContext(texto)` de `hooks/lib/io.mjs`.
- Produce: el hook lee `HARNESS_COMPACT_MESSAGE` como ruta alternativa a
  `config/compact-checkpoint.md`.

- [ ] **Paso 1: escribir el test que falla**

`tests/compact-checkpoint.test.mjs`:

```js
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
  const r = ejecutarHook(HOOK, { session_id: 'x' }, {
    env: { HARNESS_COMPACT_MESSAGE: path.join(tmpdir(), 'no-existe.md') },
  });
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
});
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/compact-checkpoint.test.mjs`
Esperado: FALLA. No existe `hooks/compact-checkpoint.mjs`.

- [ ] **Paso 3: escribir el mensaje**

`config/compact-checkpoint.md`:

```markdown
Checkpoint antes de compactar. El contexto esta a punto de perderse: antes de continuar,
vuelca a disco lo que no debe evaporarse. Decisiones tomadas y su porque, trabajo a medias
con la ruta exacta del fichero, y el siguiente paso concreto. Si ya existe un documento de
trabajo en el repositorio, actualizalo ahi en vez de crear uno nuevo.
```

- [ ] **Paso 4: implementar el hook**

`hooks/compact-checkpoint.mjs`:

```js
// PreCompact. El hook mas simple del repositorio: un recordatorio en un momento concreto
// del ciclo de vida. No decide nada, no lee nada del payload, solo inyecta texto.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, injectContext } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_MENSAJE =
  process.env.HARNESS_COMPACT_MESSAGE ?? path.join(AQUI, '..', 'config', 'compact-checkpoint.md');

try {
  readHookInput(); // se consume el stdin aunque no se use ningun campo
  const mensaje = readFileSync(RUTA_MENSAJE, 'utf8');
  injectContext(mensaje);
} catch {
  // Fail-open: sin mensaje disponible, la compactacion sigue su curso.
}

process.exit(0);
```

- [ ] **Paso 5: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 19 tests en verde.

- [ ] **Paso 6: commit**

```bash
git add hooks/compact-checkpoint.mjs config/compact-checkpoint.md tests/compact-checkpoint.test.mjs
git commit -m "feat: recordatorio de volcado antes de compactar"
```

---

### Tarea 5: cableado local y README

**Ficheros:**
- Crear: `.claude/settings.json`
- Crear: `README.md`
- Test: `tests/cableado.test.mjs`

**Interfaces:**
- Consume: los tres hooks de las tareas 2, 3 y 4.
- Produce: el cableado real que activa la capa al abrir Claude Code en este repositorio.

- [ ] **Paso 1: escribir el test que falla**

`tests/cableado.test.mjs`:

```js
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
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/cableado.test.mjs`
Esperado: FALLA. No existe `.claude/settings.json`.

- [ ] **Paso 3: escribir el cableado**

`.claude/settings.json` (rutas absolutas con barra normal; funcionan en Windows y son las que
escribirá el instalador de la fase 2):

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"C:/Users/Usuario/Documents/GitHub/claude-harness/hooks/session-start.mjs\""
          }
        ]
      }
    ],
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node \"C:/Users/Usuario/Documents/GitHub/claude-harness/hooks/danger-guard.mjs\""
          }
        ]
      }
    ],
    "PreCompact": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"C:/Users/Usuario/Documents/GitHub/claude-harness/hooks/compact-checkpoint.mjs\""
          }
        ]
      }
    ]
  }
}
```

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 22 tests en verde.

- [ ] **Paso 5: escribir el README**

`README.md`:

````markdown
# claude-harness

Capa always-on de hooks para Claude Code. Tres hooks, tres contratos distintos, cero
dependencias.

## Los tres contratos

| Evento | Entrada | Salida | Efecto |
|---|---|---|---|
| `SessionStart` | stdin JSON | texto plano en stdout | el texto se anexa al contexto |
| `PreToolUse` (matcher `Bash`) | stdin JSON | JSON en stdout | `permissionDecision: deny` corta la llamada |
| `PreCompact` | stdin JSON | texto plano en stdout | recordatorio antes de compactar |

`matcher` aparece unicamente en `PreToolUse`. Los otros dos eventos se disparan siempre.

Inyectar contexto es escribir en stdout. Denegar es imprimir este JSON:

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "..."
  }
}
```

La razon de una denegacion no dice solo que no: le dice al modelo que hacer en su lugar. Un
hook `PreToolUse` no bloquea, programa.

## Motor y datos

`hooks/*.mjs` no contiene ni un patron ni un texto de politica. El motor es generico; la
opinion vive en `config/`:

- `config/danger-patterns.json` — que se deniega y con que razon
- `config/session-context.json` — que estado se inyecta al arrancar
- `config/compact-checkpoint.md` — el texto del recordatorio de compactacion

Anadir una regla nueva es editar un JSON, no tocar codigo. Hay un test que lo comprueba.

## Que hace y que no

El harness se reserva para lo que `CLAUDE.md` no puede hacer: denegar acciones, reaccionar a
eventos del ciclo de vida, e inyectar estado dinamico (rama, cambios sin commitear, peso real
de `CLAUDE.md`). Las reglas estaticas se quedan en `CLAUDE.md`, donde cuestan contexto una sola
vez en lugar de en cada turno.

**`danger-guard` no es un mecanismo de seguridad.** Son expresiones regulares sobre una cadena
de texto: un comando disfrazado, una variable de entorno o un script intermedio se lo saltan.
Protege de un despiste, no contiene a un atacante.

## Fail-open

Todos los hooks salen con codigo 0 sin imprimir nada ante cualquier error: stdin cerrado, JSON
malformado, `config/` borrado, expresion regular invalida. Un hook roto no puede dejar la
sesion inutilizable. El peor caso aceptable es que el harness no haga nada.

## Uso

Abre Claude Code en este repositorio: `.claude/settings.json` ya cablea los tres hooks. Si
clonas el repositorio en otra ruta, actualiza las rutas absolutas de ese fichero.

Tests: `npm test` (usa `node --test`, sin dependencias).
````

- [ ] **Paso 6: comprobar el harness en vivo**

Ejecuta: `node hooks/danger-guard.mjs` y pega por stdin
`{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}` seguido de Ctrl+Z y Enter en
Windows. Esperado: el JSON de denegacion en pantalla.

Después, abre Claude Code en el repositorio y pídele que ejecute `rm -rf ./build`. Esperado:
la llamada queda denegada y el agente explica la alternativa.

- [ ] **Paso 7: commit**

```bash
git add .claude/settings.json README.md tests/cableado.test.mjs
git commit -m "feat: cableado local de los tres hooks y documentacion"
```

---

## Cobertura de la spec

| Requisito de la spec | Tarea |
|---|---|
| Motor neutral, contenido en datos | 2, 3, 4 (y test explícito en 2) |
| `hooks/lib/io.mjs` con los tres contratos | 1 |
| Resolución de rutas desde `import.meta.url` | 2, 3, 4 |
| `session-start` con rama, cambios y presupuesto de `CLAUDE.md` | 3 |
| `danger-guard` con patrones y razones accionables | 2 |
| `compact-checkpoint` | 4 |
| Fail-open sin excepciones | tests de fail-open en 1, 2, 3 y 4 |
| Forma del `settings.json` y `matcher` solo en `PreToolUse` | 5 |
| `node --test` nativo, sin dependencias | 1 |
| README que declara que el guard no es seguridad | 5 |
| Criterios de aceptación | 5, paso 6 |
