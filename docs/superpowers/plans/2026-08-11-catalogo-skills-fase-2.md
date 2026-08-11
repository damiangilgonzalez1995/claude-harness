# Plan de implementación — catálogo de skills e instalador selectivo (fase 2)

> **Para agentes ejecutores:** SUB-SKILL OBLIGATORIA: usa superpowers:subagent-driven-development
> (recomendada) o superpowers:executing-plans para implementar este plan tarea a tarea.
> Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** que el harness instale en un proyecto solo las skills que ese proyecto necesita,
elegidas a partir de señales reales del repositorio.

**Arquitectura:** tres scripts deterministas y testeables (`detect`, `catalog`, `install-skills`)
mas un comando de Claude Code que los orquesta y aporta el unico paso no determinista: el juicio
del modelo al traducir señales del stack a ids de skills. Ese juicio queda encerrado entre dos
piezas verificadas: recibe señales comprobadas y devuelve ids que se validan contra el
manifiesto antes de escribir en disco.

**Stack:** Node 22 con módulos ES (`.mjs`), cero dependencias, `node --test` nativo.

## Restricciones globales

- Todo en español: comentarios, documentación y mensajes de commit. Identificadores en inglés
  cuando son de la API de Claude Code o ids del catálogo ajeno.
- Sin emojis en código ni en documentos.
- Cero dependencias de terceros.
- Plataforma Windows: **copiar directorios, nunca symlinks**.
- Los scripts de instalación **fallan cerrado**: ante cualquier duda no escriben y explican por
  qué. (Criterio opuesto al de los hooks de la fase 1, que fallan abierto. Es deliberado.)
- Ninguna ruta depende del directorio de trabajo: se resuelven desde `import.meta.url`.
- Referencia de diseño: `docs/superpowers/specs/2026-08-11-catalogo-skills-design.md`.

## Estructura de ficheros

| Fichero | Responsabilidad |
|---|---|
| `catalog/skills/<id>/` | las 264 skills vendorizadas (SKILL.md, references, scripts, evals) |
| `catalog/manifest.json` | índice: `id`, `description`, `tags`, `recommends` |
| `catalog/LICENSE-rsc-harness` | licencia MIT y copyright de Eric Risco |
| `config/detect-signals.json` | qué dependencia o fichero produce qué señal |
| `scripts/detect.mjs` | escanea un repositorio y emite señales del stack |
| `scripts/catalog.mjs` | lista el catálogo: disponibles vs ya instaladas |
| `scripts/install-skills.mjs` | copia, registra, desinstala |
| `.claude/commands/harness-skills.md` | el comando que orquesta y pide confirmación |
| `tests/catalogo-integridad.test.mjs` | el catálogo vendorizado está completo |
| `tests/detect.test.mjs` | detección sobre repositorios de mentira |
| `tests/catalog.test.mjs` | disponibles e instaladas |
| `tests/install-skills.test.mjs` | copia, idempotencia, registro, remove, errores |

Nota de desviación respecto a la spec: la spec no fijaba dónde vive la tabla de señales. Este
plan la pone en `config/detect-signals.json` en vez de dentro de `detect.mjs`, por coherencia
con el principio motor/datos de la fase 1: añadir un detector nuevo es editar un JSON.

---

### Tarea 1: Vendorizar el catálogo

**Ficheros:**
- Crear: `catalog/skills/<id>/...` (264 directorios), `catalog/manifest.json`,
  `catalog/LICENSE-rsc-harness`
- Test: `tests/catalogo-integridad.test.mjs`

**Interfaces:**
- Consume: nada.
- Produce: `catalog/manifest.json` con la forma `{ "version": string, "counts": { "skills": number },
  "skills": [ { "id": string, "description": string, "tags": string[], "recommends": string[],
  "profiles": string[] } ] }`. Las tareas 2 a 5 dependen de esa forma.

- [ ] **Paso 1: obtener el repositorio de origen**

Ya existe un clon en el scratchpad de esta sesión:

```
C:/Users/Usuario/AppData/Local/Temp/claude/C--Users-Usuario-Documents-GitHub-claude-harness/4cd300df-7b85-4003-aa09-b66e0aa0c024/scratchpad/rsc-harness
```

Si ha desaparecido, regeneralo (fuera del repositorio, nunca dentro):

```bash
git clone --depth 1 https://github.com/ericrisco/rsc-harness.git <ruta-scratchpad>/rsc-harness
```

- [ ] **Paso 2: copiar el catálogo y la licencia**

```bash
ORIGEN="C:/Users/Usuario/AppData/Local/Temp/claude/C--Users-Usuario-Documents-GitHub-claude-harness/4cd300df-7b85-4003-aa09-b66e0aa0c024/scratchpad/rsc-harness"
mkdir -p catalog
cp -r "$ORIGEN/skills" catalog/skills
cp "$ORIGEN/manifest.json" catalog/manifest.json
cp "$ORIGEN/LICENSE" catalog/LICENSE-rsc-harness
```

- [ ] **Paso 3: escribir el test de integridad**

`tests/catalogo-integridad.test.mjs`:

```js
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
    assert.ok(skill.description && skill.description.length > 10, `descripcion pobre en ${skill.id}`);
  }
});

test('se conserva la licencia del catalogo de origen', () => {
  const licencia = readFileSync(path.join(RAIZ, 'catalog', 'LICENSE-rsc-harness'), 'utf8');
  assert.match(licencia, /MIT License/);
  assert.match(licencia, /Eric Risco/);
});
```

- [ ] **Paso 4: ejecutar los tests**

Ejecuta: `node --test tests/catalogo-integridad.test.mjs`
Esperado: PASA, 3 tests. Si el primero falla, el copiado quedó incompleto: repite el paso 2.

- [ ] **Paso 5: commit**

```bash
git add catalog tests/catalogo-integridad.test.mjs
git commit -m "feat: vendorizar el catalogo de 264 skills de rsc-harness (MIT)"
```

---

### Tarea 2: `detect.mjs` y la tabla de señales

**Ficheros:**
- Crear: `scripts/detect.mjs`, `config/detect-signals.json`
- Test: `tests/detect.test.mjs`

**Interfaces:**
- Consume: nada de tareas anteriores.
- Produce: `node scripts/detect.mjs <destino>` escribe en stdout un JSON con esta forma exacta,
  que consume el comando de la tarea 5:
  `{ "lenguajes": string[], "frameworks": string[], "gestores": string[], "ci": string[], "db": string[], "infra": string[] }`
  Sale siempre con código 0. `detect.mjs` no conoce ni un id del catálogo.

- [ ] **Paso 1: escribir el test que falla**

`tests/detect.test.mjs`:

```js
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
```

- [ ] **Paso 2: ampliar el helper de tests para aceptar argumentos**

`tests/helpers/run-hook.mjs` ya lanza un script con stdin. Añádele `opciones.args`, dejando el
resto igual. Sustituye la línea del `spawnSync` por estas dos:

```js
  const argumentos = [path.join(RAIZ, rutaRelativa), ...(opciones.args ?? [])];
  const resultado = spawnSync(process.execPath, argumentos, {
```

- [ ] **Paso 3: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/detect.test.mjs`
Esperado: FALLA. No existe `scripts/detect.mjs`.

- [ ] **Paso 4: escribir la tabla de señales**

`config/detect-signals.json`:

```json
{
  "npm": {
    "next": { "frameworks": ["next", "react"], "lenguajes": ["js"] },
    "react": { "frameworks": ["react"], "lenguajes": ["js"] },
    "vue": { "frameworks": ["vue"], "lenguajes": ["js"] },
    "svelte": { "frameworks": ["svelte"], "lenguajes": ["js"] },
    "@angular/core": { "frameworks": ["angular"], "lenguajes": ["ts"] },
    "astro": { "frameworks": ["astro"], "lenguajes": ["js"] },
    "express": { "frameworks": ["express"], "lenguajes": ["js"] },
    "@nestjs/core": { "frameworks": ["nestjs"], "lenguajes": ["ts"] },
    "tailwindcss": { "frameworks": ["tailwind"] },
    "typescript": { "lenguajes": ["ts"] },
    "vitest": { "frameworks": ["vitest"] },
    "jest": { "frameworks": ["jest"] },
    "playwright": { "frameworks": ["playwright"] },
    "@playwright/test": { "frameworks": ["playwright"] },
    "prisma": { "db": ["prisma"] },
    "pg": { "db": ["postgres"] },
    "mongoose": { "db": ["mongodb"] },
    "redis": { "db": ["redis"] }
  },
  "python": {
    "fastapi": { "frameworks": ["fastapi"] },
    "django": { "frameworks": ["django"] },
    "flask": { "frameworks": ["flask"] },
    "pandas": { "frameworks": ["pandas"] },
    "polars": { "frameworks": ["polars"] },
    "pytest": { "frameworks": ["pytest"] },
    "sqlalchemy": { "db": ["sql"] },
    "psycopg2": { "db": ["postgres"] },
    "psycopg": { "db": ["postgres"] },
    "langchain": { "frameworks": ["langchain"] },
    "streamlit": { "frameworks": ["streamlit"] }
  },
  "ficheros": {
    "package.json": { "gestores": ["npm"] },
    "pnpm-lock.yaml": { "gestores": ["pnpm"] },
    "yarn.lock": { "gestores": ["yarn"] },
    "tsconfig.json": { "lenguajes": ["ts"] },
    "requirements.txt": { "lenguajes": ["python"], "gestores": ["pip"] },
    "pyproject.toml": { "lenguajes": ["python"] },
    "go.mod": { "lenguajes": ["go"] },
    "Cargo.toml": { "lenguajes": ["rust"] },
    "Dockerfile": { "infra": ["docker"] },
    "docker-compose.yml": { "infra": ["docker"] },
    "docker-compose.yaml": { "infra": ["docker"] },
    "terraform": { "infra": ["terraform"] },
    ".github/workflows": { "ci": ["github-actions"] },
    ".gitlab-ci.yml": { "ci": ["gitlab-ci"] }
  }
}
```

- [ ] **Paso 5: implementar `scripts/detect.mjs`**

```js
// Escanea un repositorio y emite las senales de su stack en JSON por stdout.
// No conoce ni una skill: solo dice que hay. La traduccion a skills la hace el modelo.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_TABLA =
  process.env.HARNESS_DETECT_SIGNALS ?? path.join(AQUI, '..', 'config', 'detect-signals.json');

const destino = process.argv[2] ?? process.cwd();

const senales = {
  lenguajes: [],
  frameworks: [],
  gestores: [],
  ci: [],
  db: [],
  infra: [],
};

function anadir(bloque) {
  for (const [categoria, valores] of Object.entries(bloque ?? {})) {
    if (!Array.isArray(senales[categoria])) continue;
    for (const valor of valores) {
      if (!senales[categoria].includes(valor)) senales[categoria].push(valor);
    }
  }
}

function cargarTabla() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_TABLA, 'utf8'));
    return { npm: datos.npm ?? {}, python: datos.python ?? {}, ficheros: datos.ficheros ?? {} };
  } catch {
    return { npm: {}, python: {}, ficheros: {} };
  }
}

const tabla = cargarTabla();

// Fuente 1: presencia de ficheros y directorios conocidos.
for (const [relativa, bloque] of Object.entries(tabla.ficheros)) {
  try {
    if (existsSync(path.join(destino, relativa))) anadir(bloque);
  } catch {
    // una ruta ilegible no invalida las demas
  }
}

// Fuente 2: dependencias declaradas en package.json.
try {
  const paquete = JSON.parse(readFileSync(path.join(destino, 'package.json'), 'utf8'));
  const dependencias = { ...(paquete.dependencies ?? {}), ...(paquete.devDependencies ?? {}) };
  for (const nombre of Object.keys(dependencias)) {
    if (tabla.npm[nombre]) anadir(tabla.npm[nombre]);
  }
} catch {
  // sin package.json, o corrupto: se descarta esta fuente y se sigue
}

// Fuente 3: dependencias de Python declaradas como texto.
for (const fichero of ['requirements.txt', 'pyproject.toml']) {
  try {
    const texto = readFileSync(path.join(destino, fichero), 'utf8').toLowerCase();
    for (const [nombre, bloque] of Object.entries(tabla.python)) {
      if (new RegExp(`(^|[^a-z0-9_-])${nombre}([^a-z0-9_-]|$)`, 'm').test(texto)) anadir(bloque);
    }
  } catch {
    // fichero ausente o ilegible: se descarta esta fuente
  }
}

process.stdout.write(JSON.stringify(senales));
process.exit(0);
```

- [ ] **Paso 6: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA. 22 tests de la fase 1 + 3 de la tarea 1 + 6 de esta = 31.

- [ ] **Paso 7: commit**

```bash
git add scripts/detect.mjs config/detect-signals.json tests/detect.test.mjs tests/helpers/run-hook.mjs
git commit -m "feat: deteccion del stack del proyecto a partir de senales del repositorio"
```

---

### Tarea 3: `catalog.mjs`

**Ficheros:**
- Crear: `scripts/catalog.mjs`
- Test: `tests/catalog.test.mjs`

**Interfaces:**
- Consume: `catalog/manifest.json` (tarea 1).
- Produce: `node scripts/catalog.mjs --disponibles <destino>` y `--instaladas <destino>`.
  Ambos escriben en stdout un JSON `[{ "id": string, "description": string }]` y salen con 0.
  Una skill se considera instalada si existe el directorio `<destino>/.claude/skills/<id>/`.

- [ ] **Paso 1: escribir el test que falla**

`tests/catalog.test.mjs`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ejecutarHook } from './helpers/run-hook.mjs';

const SCRIPT = 'scripts/catalog.mjs';

function proyectoConSkill(id) {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const carpeta = path.join(destino, '.claude', 'skills', id);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(path.join(carpeta, 'SKILL.md'), '---\nname: ' + id + '\n---\n', 'utf8');
  return destino;
}

test('las disponibles traen id y descripcion', () => {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--disponibles', destino] });
  assert.equal(r.code, 0);
  const lista = JSON.parse(r.stdout);
  assert.ok(lista.length > 200);
  assert.ok(lista.every((s) => typeof s.id === 'string' && typeof s.description === 'string'));
});

test('las disponibles excluyen las ya instaladas', () => {
  const destino = proyectoConSkill('accessibility');
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--disponibles', destino] });
  const ids = JSON.parse(r.stdout).map((s) => s.id);
  assert.ok(!ids.includes('accessibility'));
});

test('las instaladas listan lo que hay en el destino', () => {
  const destino = proyectoConSkill('accessibility');
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--instaladas', destino] });
  assert.deepEqual(
    JSON.parse(r.stdout).map((s) => s.id),
    ['accessibility'],
  );
});

test('un destino sin .claude/skills no rompe', () => {
  const destino = mkdtempSync(path.join(tmpdir(), 'harness-catalog-'));
  const r = ejecutarHook(SCRIPT, undefined, { args: ['--instaladas', destino] });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), []);
});
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/catalog.test.mjs`
Esperado: FALLA. No existe `scripts/catalog.mjs`.

- [ ] **Paso 3: implementar `scripts/catalog.mjs`**

```js
// Lista el catalogo: que hay disponible y que esta ya instalado en un proyecto destino.
// No decide nada: existe para que el modelo vea las descripciones sin volcar 264 ficheros.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_MANIFIESTO = path.join(AQUI, '..', 'catalog', 'manifest.json');

const modo = process.argv[2];
const destino = process.argv[3] ?? process.cwd();

function cargarManifiesto() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_MANIFIESTO, 'utf8'));
    return Array.isArray(datos.skills) ? datos.skills : [];
  } catch {
    return [];
  }
}

function idsInstalados() {
  try {
    return readdirSync(path.join(destino, '.claude', 'skills'), { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory())
      .map((entrada) => entrada.name);
  } catch {
    return [];
  }
}

const manifiesto = cargarManifiesto();
const instalados = idsInstalados();

let salida;
if (modo === '--instaladas') {
  const porId = new Map(manifiesto.map((s) => [s.id, s.description ?? '']));
  salida = instalados.map((id) => ({ id, description: porId.get(id) ?? '' }));
} else {
  salida = manifiesto
    .filter((s) => !instalados.includes(s.id))
    .map((s) => ({ id: s.id, description: s.description ?? '' }));
}

process.stdout.write(JSON.stringify(salida));
process.exit(0);
```

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 35 tests.

- [ ] **Paso 5: commit**

```bash
git add scripts/catalog.mjs tests/catalog.test.mjs
git commit -m "feat: listado del catalogo, disponibles frente a instaladas"
```

---

### Tarea 4: `install-skills.mjs`

**Ficheros:**
- Crear: `scripts/install-skills.mjs`
- Test: `tests/install-skills.test.mjs`

**Interfaces:**
- Consume: `catalog/manifest.json` y `catalog/skills/<id>/` (tarea 1).
- Produce:
  - `node scripts/install-skills.mjs <destino> <ids...>` — copia e inscribe en el registro.
  - `node scripts/install-skills.mjs --remove <destino> <ids...>` — desinstala solo lo inscrito.
  - Registro: `<destino>/.claude/skills/.harness-installed.json` con la forma
    `{ "instaladas": string[] }`.
  - Códigos de salida: 0 si todo fue bien o si solo hubo colisiones saltadas; 1 si algún id no
    existe en el manifiesto (y entonces no escribe nada).

- [ ] **Paso 1: escribir el test que falla**

`tests/install-skills.test.mjs`:

```js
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
```

- [ ] **Paso 2: ejecutar el test y comprobar que falla**

Ejecuta: `node --test tests/install-skills.test.mjs`
Esperado: FALLA. No existe `scripts/install-skills.mjs`.

- [ ] **Paso 3: implementar `scripts/install-skills.mjs`**

```js
// Copia skills del catalogo al proyecto destino, y las desinstala.
// Falla cerrado: ante un id desconocido no escribe nada. Copia directorios, nunca symlinks:
// en Windows los symlinks de directorio no son seguidos de forma fiable al descubrir skills.
import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const CATALOGO = path.join(AQUI, '..', 'catalog');

const argumentos = process.argv.slice(2);
const quitar = argumentos[0] === '--remove';
const resto = quitar ? argumentos.slice(1) : argumentos;
const destino = resto[0];
const ids = resto.slice(1);

if (!destino || ids.length === 0) {
  process.stderr.write('Uso: install-skills.mjs [--remove] <destino> <id> [id...]\n');
  process.exit(1);
}

const DIR_SKILLS = path.join(destino, '.claude', 'skills');
const RUTA_REGISTRO = path.join(DIR_SKILLS, '.harness-installed.json');

function leerRegistro() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_REGISTRO, 'utf8'));
    return Array.isArray(datos.instaladas) ? datos.instaladas : [];
  } catch {
    return [];
  }
}

function escribirRegistro(instaladas) {
  mkdirSync(DIR_SKILLS, { recursive: true });
  writeFileSync(RUTA_REGISTRO, JSON.stringify({ instaladas: instaladas.sort() }, null, 2), 'utf8');
}

function idsDelCatalogo() {
  try {
    const datos = JSON.parse(readFileSync(path.join(CATALOGO, 'manifest.json'), 'utf8'));
    return new Set((datos.skills ?? []).map((s) => s.id));
  } catch {
    return new Set();
  }
}

const registro = leerRegistro();

if (quitar) {
  const conservados = [];
  for (const id of registro) {
    if (!ids.includes(id)) {
      conservados.push(id);
      continue;
    }
    try {
      rmSync(path.join(DIR_SKILLS, id), { recursive: true, force: true });
    } catch {
      process.stderr.write(`No se pudo borrar ${id}, se deja como estaba\n`);
      conservados.push(id);
    }
  }
  for (const id of ids) {
    if (!registro.includes(id)) {
      process.stderr.write(`Saltada ${id}: no la instalo el harness, no se toca\n`);
    }
  }
  escribirRegistro(conservados);
  process.exit(0);
}

// Validacion completa antes de escribir nada: fallar cerrado.
const catalogo = idsDelCatalogo();
const desconocidos = ids.filter((id) => !catalogo.has(id));
if (desconocidos.length > 0) {
  for (const id of desconocidos) {
    const parecidos = [...catalogo].filter((c) => c.startsWith(id.slice(0, 3))).slice(0, 5);
    process.stderr.write(
      `Id desconocido: ${id}${parecidos.length ? `. Quizas: ${parecidos.join(', ')}` : ''}\n`,
    );
  }
  process.stderr.write('No se ha escrito nada.\n');
  process.exit(1);
}

const instaladas = [...registro];
for (const id of ids) {
  const origen = path.join(CATALOGO, 'skills', id);
  const carpeta = path.join(DIR_SKILLS, id);

  if (existsSync(carpeta) && !registro.includes(id)) {
    process.stderr.write(`Saltada ${id}: ya existe en el destino y no la puso el harness\n`);
    continue;
  }

  mkdirSync(DIR_SKILLS, { recursive: true });
  cpSync(origen, carpeta, { recursive: true });
  if (!instaladas.includes(id)) instaladas.push(id);
}

escribirRegistro(instaladas);
process.exit(0);
```

- [ ] **Paso 4: ejecutar los tests y comprobar que pasan**

Ejecuta: `npm test`
Esperado: PASA, 41 tests.

- [ ] **Paso 5: commit**

```bash
git add scripts/install-skills.mjs tests/install-skills.test.mjs
git commit -m "feat: instalador de skills con registro de procedencia e inverso"
```

---

### Tarea 5: el comando `/harness-skills` y la documentación

**Ficheros:**
- Crear: `.claude/commands/harness-skills.md`
- Modificar: `README.md` (añadir la sección de catálogo y la atribución de licencia)

**Interfaces:**
- Consume: `scripts/detect.mjs`, `scripts/catalog.mjs`, `scripts/install-skills.mjs`.
- Produce: el flujo completo de instalación selectiva, con confirmación humana obligatoria.

- [ ] **Paso 1: escribir el comando**

`.claude/commands/harness-skills.md`:

```markdown
---
description: Detecta el stack del proyecto y propone que skills del catalogo instalar
---

Instala en este proyecto solo las skills que encajan con lo que hay en el repositorio.

El directorio destino es el argumento `$1` si viene, y si no el directorio actual.

Sigue estos pasos en orden y no te saltes ninguno:

1. Ejecuta `node scripts/detect.mjs <destino>` y resume en dos lineas el stack detectado.
2. Ejecuta `node scripts/catalog.mjs --disponibles <destino>`.
3. Cruza ambas salidas y elige **como maximo 8 skills**. Para cada una escribe una linea de
   justificacion anclada a una senal concreta del paso 1. Si una skill te parece util pero no
   la respalda ninguna senal, no la propongas.
4. Di explicitamente que has descartado y por que, y recuerda el motivo del tope: cada skill
   instalada mete su descripcion en el contexto de **todas** las sesiones de este proyecto, se
   use o no.
5. Presenta la lista y **espera confirmacion**. No instales nada antes de que el usuario
   responda. Si quita alguna, respeta la lista resultante.
6. Ejecuta `node scripts/install-skills.mjs <destino> <ids confirmados>`.
7. Informa de lo instalado y de lo que el script haya saltado (lo escribe en stderr).

Para desinstalar: `node scripts/install-skills.mjs --remove <destino> <ids>`. Solo borra lo que
instalo el harness; una skill escrita a mano nunca se toca.
```

- [ ] **Paso 2: probar el comando de punta a punta**

En un proyecto de prueba con un `package.json` que dependa de `next`, ejecuta `/harness-skills`
y comprueba: propone skills coherentes con el stack, no instala nada hasta que confirmes, y
tras confirmar aparecen los directorios en `.claude/skills/` del destino.

- [ ] **Paso 3: añadir la sección al README**

Añade al final de `README.md`:

```markdown
## Catalogo de skills

`catalog/` contiene 264 skills tomadas de [rsc-harness](https://github.com/ericrisco/rsc-harness)
de Eric Risco, distribuidas bajo licencia MIT. El texto de la licencia y el aviso de copyright
se conservan en `catalog/LICENSE-rsc-harness`.

Para instalar en un proyecto solo las que encajan con su stack, ejecuta el comando
`/harness-skills` dentro de ese proyecto. El flujo es:

1. `scripts/detect.mjs` escanea el repositorio y emite las senales de su stack. Determinista.
2. `scripts/catalog.mjs` lista lo disponible con sus descripciones. Determinista.
3. El modelo cruza ambas cosas y propone un maximo de 8 skills, justificando cada una.
4. Tras tu confirmacion, `scripts/install-skills.mjs` copia los directorios a `.claude/skills/`
   y anota lo instalado en `.harness-installed.json`.

El tope de 8 no es una limitacion tecnica: cada skill instalada mete su descripcion en el
contexto de todas las sesiones de ese proyecto, se use o no.

Desinstalar: `node scripts/install-skills.mjs --remove <destino> <ids>`. Solo borra lo que puso
el harness.

Anadir un detector nuevo es editar `config/detect-signals.json`. No hay que tocar codigo.
```

- [ ] **Paso 4: ejecutar la suite completa**

Ejecuta: `npm test`
Esperado: PASA, 41 tests.

- [ ] **Paso 5: commit**

```bash
git add .claude/commands/harness-skills.md README.md
git commit -m "feat: comando de instalacion selectiva de skills y documentacion"
```

---

## Cobertura de la spec

| Requisito de la spec | Tarea |
|---|---|
| Catálogo vendorizado con licencia y atribución | 1 (y README en 5) |
| `detect.mjs` determinista, sin conocimiento del catálogo | 2 |
| Tabla de señales editable sin tocar código | 2 (test específico) |
| `catalog.mjs` disponibles frente a instaladas | 3 |
| `install-skills.mjs` copia, no symlink | 4 |
| Idempotencia | 4 (test específico) |
| Inverso `--remove` limitado al registro | 4 (test específico) |
| No pisar skills ajenas | 4 (test específico) |
| Fallar cerrado ante id desconocido | 4 (test específico) |
| Juicio del modelo encerrado entre piezas deterministas | 5 |
| Tope de 8 skills y explicación del coste de contexto | 5 (comando y README) |
| Criterios de aceptación | 5, paso 2 |
