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

## Instalarlo en otro proyecto

Clona el harness una vez, donde quieras:

```bash
git clone https://github.com/damiangilgonzalez1995/claude-harness.git C:/Users/Usuario/claude-harness
```

Y en cada proyecto donde lo quieras:

```bash
node C:/Users/Usuario/claude-harness/scripts/bootstrap.mjs <ruta-del-proyecto>
```

Eso hace tres cosas en el proyecto destino:

1. Cablea los tres hooks en su `.claude/settings.json`, con rutas absolutas al clon.
2. Instala las 12 **skills de proceso** en su `.claude/skills/`.
3. Le deja el comando `/harness-skills` con esas mismas rutas ya incrustadas.

Los hooks se cargan **al arrancar la sesion**: abre Claude Code de nuevo en ese proyecto.

El instalador **preserva los hooks que ya tuvieras** en ese `settings.json` y es idempotente:
ejecutarlo diez veces deja el mismo fichero. Para deshacerlo:

```bash
node C:/Users/Usuario/claude-harness/scripts/bootstrap.mjs --remove <ruta-del-proyecto>
```

`--remove` borra solo las entradas del harness, poda los eventos que queden vacios y deja
intactos tus hooks. Reconoce sus propias entradas por el nombre del script, no por la ruta, asi
que mover el clon de sitio migra el cableado en vez de duplicarlo.

## Dos carriles de skills

| | Skills de proceso (`catalog/core/`) | Skills de stack (`catalog/skills/`) |
|---|---|---|
| Que definen | como se trabaja | la tecnologia concreta |
| Ejemplos | `handoff`, `grilling`, `to-spec`, `implement` | `nextjs`, `postgresdb`, `fastapi` |
| Cuando se instalan | **siempre**, con `bootstrap.mjs` | solo si el stack las pide |
| Quien las elige | nadie, van de serie | el modelo, con `/harness-skills` |
| Cuentan para el tope de 8 | no | si |

Las de proceso son 12 y son propias. Si una tiene el mismo nombre que una del catalogo ajeno
(`code-review`, `implement`), gana la propia y la ajena deja de ofrecerse.

## Catalogo de skills

`catalog/skills/` contiene 264 skills tomadas de [rsc-harness](https://github.com/ericrisco/rsc-harness)
de Eric Risco, distribuidas bajo licencia MIT. El texto de la licencia y el aviso de copyright
se conservan en `catalog/LICENSE-rsc-harness`.

Para instalar en un proyecto solo las que encajan con su stack, ejecuta el comando
`/harness-skills` dentro de ese proyecto. El flujo es:

1. `scripts/detect.mjs` escanea el repositorio y emite las senales de su stack. Determinista.
2. `scripts/catalog.mjs` lista lo disponible con sus descripciones. Determinista.
3. El modelo cruza ambas cosas y propone un maximo de 8 skills, justificando cada una.
4. Tras tu confirmacion, `scripts/install-skills.mjs` copia los directorios a `.claude/skills/`
   y anota lo instalado en `.harness-installed.json`.

El juicio del modelo, que es el unico paso no determinista, queda encerrado entre dos piezas
verificadas: recibe senales comprobadas y devuelve ids que se validan contra el manifiesto antes
de escribir nada en disco.

El tope de 8 no es una limitacion tecnica: cada skill instalada mete su descripcion en el
contexto de todas las sesiones de ese proyecto, se use o no.

Desinstalar: `node scripts/install-skills.mjs --remove <destino> <ids>`. Solo borra lo que puso
el harness; una skill que hayas escrito a mano nunca se toca.

Anadir un detector nuevo es editar `config/detect-signals.json`. No hay que tocar codigo, y hay
un test que lo comprueba.
