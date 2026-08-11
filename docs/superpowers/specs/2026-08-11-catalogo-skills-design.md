# Diseño — catálogo de skills e instalador selectivo (fase 2)

- **Fecha**: 2026-08-11
- **Repositorio**: `C:\Users\Usuario\Documents\GitHub\claude-harness`
- **Diseño previo**: `2026-08-11-claude-harness-design.md` (fase 1, capa de hooks)
- **Referencia**: `ericrisco/rsc-harness` (MIT), analizado en `handoff-rsc-harness-2026-08-11.md`

## 1. Objetivo

Que el harness pueda instalar en un proyecto **solo las skills que ese proyecto necesita**,
elegidas a partir de lo que hay realmente en el repositorio. Solo para Claude Code.

## 2. Principio rector: el código decide lo determinista, el modelo hace el juicio

La detección del stack y la copia de ficheros son operaciones deterministas: van en código y se
testean. La traducción de "este proyecto usa Next.js y Postgres" a "instala estas cinco skills"
es un juicio sobre 264 descripciones en lenguaje natural: la hace el modelo.

El juicio queda **encerrado entre dos piezas deterministas**. Lo que entra a la decisión son
señales verificables; lo que sale de ella es una lista de ids que otra pieza valida antes de
escribir nada en disco.

## 3. Estructura

```
catalog/
  skills/<id>/               las 264 skills vendorizadas: SKILL.md, references/, scripts/, evals/
  manifest.json              id, description, tags, recommends (viene generado del repo origen)
  LICENSE-rsc-harness        licencia MIT y copyright de Eric Risco
scripts/
  detect.mjs                 escanea un repositorio y emite senales del stack
  catalog.mjs                lista el catalogo: disponibles vs ya instaladas
  install-skills.mjs         copia catalog/skills/<id> -> <destino>/.claude/skills/<id>
.claude/commands/harness-skills.md   comando que orquesta detect -> catalogo -> juicio -> instalacion
tests/detect.test.mjs
tests/install-skills.test.mjs
tests/catalog.test.mjs
```

### Vendorizado y licencia

El catálogo se copia de `ericrisco/rsc-harness` (MIT). La licencia MIT permite redistribuir
siempre que se conserven el aviso de copyright y el texto de la licencia, así que
`catalog/LICENSE-rsc-harness` es obligatorio y el `README.md` debe atribuir el origen. Las
skills conservan su campo `origin: risco` en el frontmatter.

## 4. Componentes

### `scripts/detect.mjs`

Determinista y sin conocimiento del catálogo: no menciona ni una skill. Recibe la ruta de un
repositorio y emite JSON por stdout con las señales encontradas:

```json
{
  "lenguajes": ["ts", "python"],
  "frameworks": ["next", "react", "fastapi"],
  "gestores": ["npm", "pip"],
  "ci": ["github-actions"],
  "db": ["postgres"],
  "infra": ["docker"]
}
```

Fuentes de señal: `package.json` (y sus `dependencies` y `devDependencies`),
`requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Dockerfile`,
`docker-compose.yml`, `.github/workflows/`, y las extensiones de fichero predominantes del
repositorio.

Cada fuente se lee dentro de su propio `try/catch`: un `package.json` corrupto descarta esa
señal y no impide leer las demás. Un repositorio vacío devuelve todas las listas vacías, no un
error.

### `scripts/catalog.mjs`

Lee `catalog/manifest.json` y responde qué hay. Dos modos:

- `--disponibles` — las que **no** están ya instaladas en el destino, con `id` y `description`.
- `--instaladas` — las presentes en `<destino>/.claude/skills/`.

No decide nada. Existe para que el modelo tenga delante las descripciones sin que nadie tenga
que volcar 264 ficheros al contexto.

### `scripts/install-skills.mjs`

Recibe una lista de ids y copia `catalog/skills/<id>/` completo a
`<destino>/.claude/skills/<id>/`.

- **Copia, no symlink.** En Windows los symlinks de directorio requieren modo desarrollador y
  el descubrimiento de skills no los sigue de forma fiable.
- **Idempotente.** Reinstalar lo ya instalado actualiza el contenido, no duplica ni falla.
- **Con inverso.** `--remove <ids...>` desinstala.
- **Registro de procedencia.** Lo instalado se anota en
  `<destino>/.claude/skills/.harness-installed.json`. `--remove` borra únicamente lo que figura
  en ese registro: una skill escrita a mano por el usuario nunca se toca.
- **No pisa trabajo ajeno.** Si el destino ya tiene un directorio con ese id que no está en el
  registro, no lo sobrescribe: avisa y lo salta.

### `.claude/commands/harness-skills.md`

El comando que orquesta. Su cuerpo instruye al modelo a:

1. Ejecutar `node scripts/detect.mjs <destino>` y resumir el stack detectado.
2. Ejecutar `node scripts/catalog.mjs --disponibles <destino>`.
3. Cruzar ambos y proponer **como máximo 8 skills**, cada una con una línea de justificación
   anclada a una señal concreta del paso 1, y decir explícitamente qué descartó y por qué.
4. Esperar confirmación del usuario. No instalar nada antes.
5. Ejecutar `node scripts/install-skills.mjs <destino> <ids...>` con la lista confirmada.

## 5. El tope de 8 skills, y por qué existe

Cada skill instalada mete su `description` en el contexto **siempre**, se use o no. Las de este
catálogo rondan las 40-50 palabras. Treinta skills instaladas son un peaje permanente en cada
sesión de ese proyecto.

El tope es parte del diseño, no una limitación técnica: sin él, "instalar lo necesario"
degenera en "instalar lo que suene". El comando debe decir qué dejó fuera, para que la decisión
de ampliar sea del usuario y esté informada.

## 6. Errores: aquí se falla cerrado

Criterio opuesto al de los hooks de la fase 1, y a propósito. Un hook falla abierto porque
bloquear por error rompe la sesión. Un instalador escribe ficheros en el proyecto del usuario:
ante cualquier duda **no escribe** y explica por qué.

- Id inexistente en el catálogo: no copia nada, sale con código distinto de 0 y lista los ids
  válidos más parecidos.
- Destino que no es un directorio escribible: sale con error antes de tocar nada.
- Colisión con una skill ajena: la salta y lo dice; el resto de la instalación continúa.
- Señal ilegible en `detect`: se descarta esa fuente y se sigue. Es el único punto donde se
  degrada en silencio, porque no escribe nada.

## 7. Tests

`node --test` nativo, sin dependencias, contra repositorios de mentira creados en el temporal
del sistema:

1. Destino con `package.json` que depende de `next` -> `detect` incluye `next` y `react` en
   `frameworks`.
2. Destino con `requirements.txt` que contiene `fastapi` -> `detect` incluye `python` en
   `lenguajes` y `fastapi` en `frameworks`.
3. Destino vacío -> `detect` sale con código 0 y devuelve todas las listas vacías.
4. Destino con `package.json` corrupto y un `Dockerfile` válido -> `detect` devuelve `docker`
   en `infra` (una fuente rota no invalida las demás).
5. `install-skills.mjs <destino> accessibility` -> existe
   `<destino>/.claude/skills/accessibility/SKILL.md` y el id figura en el registro.
6. Ejecutar la misma instalación dos veces -> mismo resultado, sin duplicados.
7. `--remove accessibility` -> desaparece el directorio y el id sale del registro, mientras que
   una skill ajena creada a mano en `.claude/skills/mia/` sigue intacta.
8. Id inexistente -> código de salida distinto de 0 y ningún fichero escrito.
9. `catalog.mjs --disponibles` -> no incluye las que ya están instaladas.

El paso 3 del comando, el juicio del modelo, no se testea. Por eso está encerrado entre piezas
que sí: lo que entra son señales verificadas y lo que sale son ids validados contra el
manifiesto antes de escribir nada.

## 8. Criterios de aceptación

- Ejecutar `/harness-skills` en un proyecto Next.js propone skills coherentes con ese stack,
  justificadas señal a señal, y no instala nada hasta la confirmación.
- Tras confirmar, las skills aparecen en `.claude/skills/` del proyecto destino y Claude Code
  las descubre al arrancar sesión allí.
- `--remove` deja el proyecto como estaba, sin tocar skills ajenas.
- `npm test` pasa en verde en Windows.

## 9. Fuera de alcance

- Cablear los **hooks** de la fase 1 en el proyecto destino: es otro subsistema, con su propia
  idempotencia sobre un `settings.json` ajeno y su propio desinstalador.
- Sugerencia en caliente al estilo de la skill `suggest` de rsc (instalar durante la sesión
  cuando aparece la tarea).
- Escribir skills propias, editar las vendorizadas o validar su frontmatter.
- Actualizar el catálogo cuando el repositorio de origen publique versiones nuevas.
- Soporte para cualquier asistente que no sea Claude Code.

## 10. Convenciones

- Todo en español: comentarios, documentación y mensajes de commit. Identificadores en inglés
  cuando son de la API de Claude Code o ids del catálogo ajeno.
- Sin emojis en código ni en documentos.
- Cero dependencias de terceros.
