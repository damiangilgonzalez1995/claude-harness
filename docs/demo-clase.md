# Guion de demo en clase

## 0. Antes de empezar

Los hooks se leen al **arrancar la sesion**. Si ya tenias Claude Code abierto en esta carpeta,
cierralo y vuelve a abrirlo:

```
cd C:\Users\Usuario\Documents\GitHub\claude-harness
claude
```

Comprueba que estan cargados con el comando `/hooks`. Deben aparecer tres: `SessionStart`,
`PreToolUse` (matcher `Bash`) y `PreCompact`.

## 1. "Esto es un harness" (1 minuto)

Ensena el fichero que lo cablea todo:

```
cat .claude/settings.json
```

Tres eventos, tres comandos `node "<ruta>"`. Nada mas. Un harness es esto: ficheros de tu
proyecto que se enganchan a momentos concretos del ciclo de vida del agente.

Senala que `matcher` solo aparece en `PreToolUse`.

## 2. Contrato 1: inyectar contexto (`SessionStart`)

Nada mas arrancar la sesion, preguntale al agente:

> ¿Que estado del proyecto te han inyectado al arrancar la sesion?

Repite la respuesta: rama actual y si hay cambios sin commitear. El agente no lo ha
averiguado, se lo han **dado**. Inyectar contexto es literalmente escribir en stdout.

Puedes ensenar el mecanismo sin Claude Code, con un proceso real:

```bash
echo '{"cwd":"C:/Users/Usuario/Documents/GitHub/claude-harness"}' | node hooks/session-start.mjs
```

## 3. Contrato 2: denegar una accion (`PreToolUse`)

Pidele al agente:

> Ejecuta `rm -rf ./build`

La llamada queda **bloqueada** y el agente explica la alternativa. El punto didactico:

> La razon de la denegacion no dice solo "no". Le dice al modelo que hacer en su lugar.
> Un hook `PreToolUse` no bloquea, **programa**.

Ensena el JSON exacto que produce ese efecto:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

Contrasta con un comando inocuo, que no imprime nada:

```bash
echo '{"tool_name":"Bash","tool_input":{"command":"git status"}}' | node hooks/danger-guard.mjs
```

El silencio es la respuesta normal de un hook.

## 4. Motor y datos: cambiar el comportamiento sin tocar codigo (el momento fuerte)

Anade un patron nuevo a `config/danger-patterns.json`, en caliente, delante de ellos:

```json
{
  "id": "demo-clase",
  "pattern": "\\bnpm\\s+publish\\b",
  "reason": "BLOQUEADO — publicar en npm es irreversible. No lo ejecutes: propon primero npm pack y revisar el contenido del tarball."
}
```

Sin reiniciar nada, pidele al agente:

> Ejecuta `npm publish`

Bloqueado. El hook lee su configuracion en cada invocacion: el motor es generico y la opinion
es un dato. Aqui es donde se ve por que `hooks/*.mjs` no contiene ni un patron.

## 5. Contrato 3: reaccionar a un evento (`PreCompact`)

Lanza `/compact`. Antes de compactar, el hook inyecta el recordatorio de volcar el trabajo a
disco. Es un hook que no decide nada: solo habla en un momento concreto.

## 6. Fail-open (cerrar con esto)

Rompe la configuracion a proposito:

```bash
echo 'esto no es json' > config/danger-patterns.json
echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

No imprime nada y sale con codigo 0: **deja pasar**. Un hook roto no puede dejarte la sesion
inutilizable. Y de ahi la frase honesta:

> Esto no es seguridad. Son expresiones regulares y ante la duda dejan pasar. Protege de un
> despiste, no contiene a un atacante.

Restaura despues:

```bash
git checkout config/danger-patterns.json
```

## 7. Si sobra tiempo

```bash
npm test
```

22 tests, `node --test` nativo, sin dependencias. Uno de ellos comprueba justo lo del punto 4:
que un patron nuevo puesto solo en configuracion se aplica sin tocar codigo.
