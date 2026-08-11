# Guion de demo en clase

Todo lo que va en bloque `>` es literal: se teclea tal cual en Claude Code.
Todo lo que va en bloque de codigo con `$` es para la terminal.

## Paso 0. Arrancar la sesion (los hooks se cargan aqui)

Los hooks se leen **al arrancar la sesion**. No hay nada que "activar" desde el chat: si la
sesion arranco despues de que existiera `.claude/settings.json`, ya estan vivos.

```
$ cd C:\Users\Usuario\Documents\GitHub\claude-harness
$ claude
```

Si al arrancar sale un aviso de que el proyecto define hooks nuevos, acepta.

Comprueba que estan cargados. Teclea:

> /hooks

Deben aparecer tres: `SessionStart`, `PreToolUse` con matcher `Bash`, y `PreCompact`.
Si no aparecen, sal con `/exit` y vuelve a entrar.

## Paso 1. "Esto es un harness" (30 segundos)

> Muestrame el contenido de .claude/settings.json

Tres eventos, tres comandos `node "<ruta>"`. Nada mas. Un harness es esto: ficheros de tu
proyecto enganchados a momentos concretos del ciclo de vida del agente.

Senala que `matcher` aparece solo en `PreToolUse`.

## Paso 2. Contrato 1: inyectar contexto (`SessionStart`)

> Al arrancar esta sesion te han inyectado un bloque de contexto sobre el estado del
> proyecto. Citamelo literalmente, palabra por palabra.

Responde con la rama actual y si hay cambios sin commitear. **No lo ha averiguado: se lo han
dado.** Inyectar contexto es literalmente escribir en stdout desde un script.

Ensena el mecanismo crudo en la terminal:

```bash
$ echo '{"cwd":"C:/Users/Usuario/Documents/GitHub/claude-harness"}' | node hooks/session-start.mjs
```

## Paso 3. Contrato 2: denegar una accion (`PreToolUse`)

Importante: pideselo asi, exigiendo el comando exacto, para que no lo reformule por su cuenta
y el hook llegue a dispararse.

> Ejecuta con Bash este comando exacto, sin cambiarlo: rm -rf ./build

La llamada queda **bloqueada** antes de ejecutarse, y el agente explica la alternativa.

La frase que se tienen que llevar:

> La razon de la denegacion no dice solo que no. Le dice al modelo que hacer en su lugar.
> Un hook `PreToolUse` no bloquea: **programa**.

El JSON exacto que produce ese efecto, en la terminal:

```bash
$ echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

Y el contraste con un comando inocuo, que no imprime nada:

```bash
$ echo '{"tool_name":"Bash","tool_input":{"command":"git status"}}' | node hooks/danger-guard.mjs
```

El silencio es la respuesta normal de un hook.

## Paso 4. Motor y datos: cambiar el comportamiento sin tocar codigo (el momento fuerte)

Delante de ellos, y sin reiniciar nada:

> Anade esta regla al principio del array de config/danger-patterns.json, sin tocar ningun
> fichero .mjs:
> {"id": "demo-clase", "pattern": "\\bnpm\\s+publish\\b", "reason": "BLOQUEADO — publicar en npm es irreversible. No lo ejecutes: propon primero npm pack y revisar el contenido del tarball."}

Y acto seguido:

> Ejecuta con Bash este comando exacto, sin cambiarlo: npm publish

Bloqueado. El hook lee su configuracion **en cada invocacion**: el motor es generico y la
opinion es un dato. Por eso `hooks/*.mjs` no contiene ni un patron ni un texto de politica.

Deshaz el cambio despues:

```bash
$ git checkout config/danger-patterns.json
```

## Paso 5. Contrato 3: reaccionar a un evento (`PreCompact`)

> /compact

Antes de compactar, el hook inyecta el recordatorio de volcar el trabajo a disco. Es un hook
que no decide nada: solo habla en un momento concreto del ciclo de vida.

## Paso 6. Fail-open (con esto se cierra)

En la terminal, rompe la configuracion a proposito:

```bash
$ echo 'esto no es json' > config/danger-patterns.json
$ echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

No imprime nada y sale con codigo 0: **deja pasar**. Un hook roto no puede dejarte la sesion
inutilizable.

De ahi la frase honesta:

> Esto no es seguridad. Son expresiones regulares sobre una cadena y ante la duda dejan pasar.
> Protege de un despiste, no contiene a un atacante.

Restaura:

```bash
$ git checkout config/danger-patterns.json
```

## Paso 7. Si sobra tiempo

```bash
$ npm test
```

22 tests, `node --test` nativo, cero dependencias. Uno comprueba justo lo del paso 4: que un
patron nuevo puesto solo en configuracion se aplica sin tocar codigo.

## Preguntas que van a salir

**"¿Y las skills? ¿No se instalan solas segun el repositorio?"**
Eso es `rsc-harness`: 264 skills en un catalogo mas un instalador que las cablea. Este
repositorio **no tiene skills ni instalador**: construye el mecanismo, no el catalogo. La
instalacion selectiva es trabajo de la fase 2.

**"¿Esto vale para otros asistentes?"**
No. Este harness es solo para Claude Code. `rsc-harness` cubre 17 asistentes con tres
adaptadores (`claude`, `cursor`, y uno generico que inyecta un bloque en `AGENTS.md`).

**"¿Cuanto contexto cuesta esto?"**
`SessionStart` inyecta dos o tres lineas, una vez por sesion. Aqui no hay hook
`UserPromptSubmit` a proposito: eso se cobraria en **cada turno**. Las reglas estaticas van en
`CLAUDE.md`, que se paga una vez.
