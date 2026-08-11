# Diseño — claude-harness

- **Fecha**: 2026-08-11
- **Repositorio**: `C:\Users\Usuario\Documents\GitHub\claude-harness` (vacío al empezar)
- **Referencia de partida**: análisis de `ericrisco/rsc-harness` recogido en
  `handoff-rsc-harness-2026-08-11.md`

## 1. Objetivo

Construir un harness propio para Claude Code, y solo para Claude Code. El repositorio se
desarrolla en dos fases:

- **Fase 1 (este diseño)**: una capa always-on mínima y real, cableada sobre el propio
  repositorio (dogfooding). Sirve a la vez como material didáctico para enseñar en vivo los
  puntos de extensión de Claude Code y como base de la fase 2.
- **Fase 2 (fuera de alcance aquí)**: un instalador que cablea esta capa en cualquier
  proyecto destino, de forma idempotente y reversible.

La fase 1 no debe tener que reescribirse para que la fase 2 exista.

## 2. Principio rector: motor neutral, contenido en datos

Las reglas de trabajo estáticas (idioma, estilo, alcance) ya funcionan en `CLAUDE.md` y ahí
cuestan contexto una sola vez. Duplicarlas en un hook `UserPromptSubmit` las cobraría en cada
turno. Por tanto el harness **no** reinyecta lo que `CLAUDE.md` ya hace bien.

El harness se reserva para lo que `CLAUDE.md` no puede hacer:

1. **Denegar** una acción antes de que ocurra (`PreToolUse`).
2. Reaccionar a **eventos** del ciclo de vida (`PreCompact`).
3. Inyectar **estado dinámico** que ningún fichero estático conoce (rama actual, cambios sin
   commitear, tamaño real de `CLAUDE.md`).

Consecuencia estructural: `hooks/*.mjs` no contiene ni un patrón ni un texto de política.
Todo eso vive en `config/`. El motor es genérico; la opinión es un dato editable.

## 3. Estructura del repositorio

```
.claude/settings.json      cableado local (dogfooding)
hooks/
  lib/io.mjs               readHookInput, injectContext, deny  — fail-open
  session-start.mjs        SessionStart    -> estado dinámico del proyecto
  danger-guard.mjs         PreToolUse:Bash -> deny con alternativa
  compact-checkpoint.mjs   PreCompact      -> recordatorio de volcado
config/
  danger-patterns.json     patrones + razón + alternativa sugerida
  session-context.json     qué inyectar al arrancar (flags on/off)
tests/*.test.mjs           node --test, ejecutan los hooks como subproceso
docs/superpowers/specs/    este documento
README.md                  el mapa didáctico de los tres contratos
```

### Runtime

Node con módulos ES (`.mjs`), sin dependencias externas. Los hooks se cablean siempre como
`node "<ruta absoluta>"`, nunca como script de shell: es lo que los hace funcionar en Windows.
Es una decisión, no un accidente.

### Resolución de rutas

Ningún hook depende del directorio de trabajo. Claude Code los ejecuta desde el directorio del
proyecto, no desde el del hook, así que tanto `lib/io.mjs` como los ficheros de `config/` se
resuelven a partir de `import.meta.url`.

### Preparación para la fase 2

Los hooks importan de `./lib/`, un subdirectorio hermano. El instalador de la fase 2 deberá
copiar el árbol `hooks/` completo preservando las rutas relativas, y no fichero a fichero.
Esta es la razón por la que el módulo compartido vive dentro de `hooks/` y no en una carpeta
`lib/` en la raíz.

## 4. Componentes

### `hooks/lib/io.mjs`

Aísla la API de hooks de Claude Code del resto del código. Tres funciones con nombre, porque
la separación entre ellas es justo lo que hay que hacer visible:

- `readHookInput()` — lee `readFileSync(0, 'utf8')` y parsea. Ante cualquier problema (sin
  stdin, descriptor cerrado, JSON malformado) devuelve `{}`. Nunca lanza.
- `injectContext(texto)` — escribe texto plano en stdout. Ese texto se anexa al contexto del
  modelo. No hay JSON de por medio.
- `deny(razon)` — escribe en stdout el JSON de decisión y sale con código 0:

  ```json
  {
    "hookSpecificOutput": {
      "hookEventName": "PreToolUse",
      "permissionDecision": "deny",
      "permissionDecisionReason": "..."
    }
  }
  ```

Inyectar contexto y denegar son contratos distintos, no dos usos del mismo mecanismo. El
módulo existe para que eso sea evidente al leerlo.

### `hooks/session-start.mjs`

Evento `SessionStart`. Inyecta estado dinámico del proyecto:

- rama de git actual,
- si hay cambios sin commitear,
- aviso si `CLAUDE.md` supera las 200 líneas (presupuesto de contexto: se lee en cada turno).

Cada bloque se activa o desactiva con una bandera en `config/session-context.json`. Si git no
está disponible o el proyecto no es un repositorio, ese bloque simplemente no se imprime.

### `hooks/danger-guard.mjs`

Evento `PreToolUse` con matcher `Bash`. Lee `tool_input.command` (con fallback a
`toolInput.command`), lo contrasta con los patrones de `config/danger-patterns.json` y, si hay
coincidencia, llama a `deny()` con la razón asociada a ese patrón.

Cada entrada del fichero de patrones tiene esta forma:

```json
{
  "id": "rm-recursivo-forzado",
  "pattern": "\\brm\\b[^|;]*-[a-zA-Z]*r[a-zA-Z]*f",
  "reason": "BLOQUEADO — borrado recursivo forzado. No lo ejecutes: explica el riesgo y propón una alternativa acotada (nombra las rutas exactas, o haz copia previa)."
}
```

La razón está redactada como instrucción al modelo, no como una negativa. Un hook `PreToolUse`
no solo bloquea: programa lo que el agente hace a continuación.

### `hooks/compact-checkpoint.mjs`

Evento `PreCompact`. Imprime un recordatorio de volcar el estado relevante antes de perder
contexto. Es el hook más simple del repositorio, y por eso el que mejor demuestra que un hook
puede ser únicamente un recordatorio en un momento concreto del ciclo de vida.

## 5. Flujo de datos

| Evento | Entrada | Salida | Efecto |
|---|---|---|---|
| `SessionStart` | stdin JSON (`session_id`, `source`, `cwd`) | texto plano en stdout | el texto se anexa al contexto |
| `PreToolUse` (matcher `Bash`) | stdin JSON (`tool_name`, `tool_input.command`) | JSON en stdout | `permissionDecision: deny` corta la llamada |
| `PreCompact` | stdin JSON | texto plano en stdout | recordatorio antes de compactar |

`matcher` aparece únicamente en `PreToolUse`; los otros dos eventos se disparan siempre.

Un hook que no tiene nada que decir no imprime nada y sale con código 0. El silencio es la
respuesta normal, no un caso especial.

### Forma del `.claude/settings.json` resultante

```jsonc
{
  "hooks": {
    "SessionStart": [ { "hooks": [ { "type": "command", "command": "node \"<repo>/hooks/session-start.mjs\"" } ] } ],
    "PreToolUse":   [ { "matcher": "Bash", "hooks": [ { "type": "command", "command": "node \"<repo>/hooks/danger-guard.mjs\"" } ] } ],
    "PreCompact":   [ { "hooks": [ { "type": "command", "command": "node \"<repo>/hooks/compact-checkpoint.mjs\"" } ] } ]
  }
}
```

## 6. Errores

Regla única, sin excepciones: **fail-open**. Cada hook envuelve su cuerpo entero en
`try/catch` y, ante cualquier problema (stdin cerrado, JSON malformado, `config/` ausente,
expresión regular inválida), sale con código 0 sin imprimir nada. Un hook roto no puede dejar
la sesión inutilizable; el peor caso aceptable es que el harness no haga nada.

Corolario que el README debe declarar de forma explícita: `danger-guard` **no es un mecanismo
de seguridad**. Son expresiones regulares sobre una cadena, y ante la duda deja pasar. Protege
de un despiste, no contiene a un atacante.

## 7. Tests

`node --test` nativo, sin dependencias de terceros. Cada test lanza el hook real como
subproceso, le escribe un payload por stdin y comprueba stdout y el código de salida: se
verifica el contrato observable, no las funciones internas.

Casos mínimos:

1. Comando peligroso -> stdout parsea a JSON con `permissionDecision: deny` y una razón no vacía.
2. Comando inocuo -> stdout vacío, exit 0.
3. stdin corrupto o ausente -> exit 0, sin `deny` (la prueba del fail-open).
4. Patrón añadido solo en `config/danger-patterns.json` -> se aplica sin tocar código
   (la prueba de que motor y datos están separados de verdad).
5. `SessionStart` -> el stdout contiene la rama actual.

El caso 4 es el que garantiza que la fase 2 no obligue a reescribir el motor.

## 8. Criterios de aceptación

- Abrir Claude Code en este repositorio activa la capa sin instalar nada más.
- Un comando destructivo lanzado por el agente queda denegado, con una razón que propone una
  alternativa acotada.
- Romper a propósito un fichero de `config/` no rompe la sesión: el hook calla y sale 0.
- `node --test` pasa en verde en Windows.

## 9. Fuera de alcance

- Instalador hacia otros proyectos, desinstalador e idempotencia del cableado (fase 2).
- Catálogo de skills propio y su cableado.
- Deduplicación entre scopes de usuario y de proyecto (solo aplica si hay dos instalaciones).
- Slash commands, servidores MCP, subagentes de fichero.
- Hooks `UserPromptSubmit`, `PostToolUse`, `Stop`, `SubagentStop`, `SessionEnd`.

## 10. Convenciones

- Todo en español: comentarios, documentación y mensajes de commit. Identificadores en inglés.
- Sin emojis en código ni en documentos.
