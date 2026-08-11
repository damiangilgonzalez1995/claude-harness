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
