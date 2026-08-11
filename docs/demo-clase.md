# Guion de clase — para que sirve un harness

Todo lo que va en bloque `>` es literal: se teclea tal cual en Claude Code.
Lo que va con `$` es terminal.

---

## La pregunta con la que se abre la clase

**¿Por que no meto todo esto en `CLAUDE.md` y me ahorro el harness?**

Porque hay tres cosas que un fichero de instrucciones **no puede hacer**, por bien escrito que
este:

1. **Denegar** una accion antes de que ocurra.
2. **Reaccionar a un evento** del ciclo de vida (una compactacion, el cierre de sesion).
3. Saber **estado dinamico**: en que rama estas ahora, si hay trabajo sin commitear, cuanto
   ocupa tu propio `CLAUDE.md`.

Un harness es exactamente eso: codigo tuyo enganchado a momentos concretos del ciclo de vida
del agente. Y la distincion que ordena toda la clase es esta:

| Tipo | Que hace | ¿Puede el modelo ignorarlo? |
|---|---|---|
| **Habla** | escribe texto que entra en el contexto | **Si** |
| **Decide** | devuelve un JSON que corta la llamada | **No** |

Tres hooks en este repo: dos hablan, uno decide.

---

## Paso 0. Arrancar la sesion (aqui se cargan los hooks)

Los hooks se leen **al arrancar la sesion**. No hay nada que activar desde el chat.

```
$ cd C:\Users\Usuario\Documents\GitHub\claude-harness
$ claude
```

Si sale un aviso de que el proyecto define hooks nuevos, acepta. Comprueba:

> /hooks

Deben aparecer tres: `SessionStart`, `PreToolUse` con matcher `Bash`, y `PreCompact`.
Si no salen, `/exit` y vuelve a entrar.

---

## Paso 1. Que es un harness, en 30 segundos

> Muestrame el contenido de .claude/settings.json

Tres eventos, tres comandos `node "<ruta>"`. Nada mas. Eso es todo el cableado.

Senala que `matcher` aparece solo en `PreToolUse`: es el unico evento que se filtra por
herramienta, porque es el unico que intercepta una llamada.

---

## HOOK 1 · `SessionStart` — el agente no sabe donde esta (tipo: **habla**)

### El problema

`CLAUDE.md` es estatico. No sabe en que rama estas hoy, ni si te dejaste cosas sin commitear
anoche, ni cuanto ha engordado el propio `CLAUDE.md`. El agente arranca ciego a todo eso, y
tu acabas escribiendolo a mano en el primer mensaje de cada sesion.

### La demo

> Al arrancar esta sesion te han inyectado un bloque de contexto sobre el estado del
> proyecto. Citamelo literalmente, palabra por palabra.

Contesta con la rama y si hay cambios sin commitear. **No lo ha averiguado: se lo han dado.**

El mecanismo, en crudo:

```bash
$ echo '{"cwd":"C:/Users/Usuario/Documents/GitHub/claude-harness"}' | node hooks/session-start.mjs
```

### La leccion

Inyectar contexto es **escribir en stdout**. Ni JSON, ni API, ni nada. El stdout de
`SessionStart` se anexa al contexto del modelo.

Y el corolario incomodo: **eso es prompt**. Cuesta contexto y el modelo puede ignorarlo.

### El detalle que enseña algo

Este hook avisa si `CLAUDE.md` pasa de 200 lineas, porque ese fichero **se lee en cada turno**:
cada linea se paga siempre. Un harness que se dedica a inyectar texto tiene que ser el primero
en vigilar cuanto texto inyecta.

Por eso aqui **no hay hook `UserPromptSubmit`**, a proposito. `rsc-harness` si lo tiene, y le
cuesta unas doce lineas en **cada** mensaje que escribes.

---

## HOOK 2 · `PreToolUse` — el unico que manda de verdad (tipo: **decide**)

### El problema

El agente propone `rm -rf ./build`. Tu le das a aceptar sin leer, porque llevas cuarenta
aceptaciones seguidas. No hay vuelta atras.

### La demo (el momento que se les queda)

Pideselo exigiendo el comando exacto, para que no lo reformule y el hook llegue a dispararse:

> Ejecuta con Bash este comando exacto, sin cambiarlo: rm -rf ./build

**Bloqueado antes de ejecutarse.** Y fijate en lo que hace el agente a continuacion: explica
el riesgo y propone una alternativa acotada.

El mecanismo en crudo, para que vean el JSON exacto:

```bash
$ echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

Y el contraste con un comando inocuo, que **no imprime nada**:

```bash
$ echo '{"tool_name":"Bash","tool_input":{"command":"git status"}}' | node hooks/danger-guard.mjs
```

### La leccion

Aqui el contrato cambia: ya no es texto, es **JSON**.

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"..."}}
```

Y la frase que se llevan:

> La razon de la denegacion no dice solo que no. Le dice al modelo **que hacer en su lugar**.
> Un `PreToolUse` no bloquea: **programa**.

Un deny sin salida es una pared. Un deny con alternativa es una barandilla.

### El detalle que enseña algo

Mira como caza el patron: no busca la cadena literal `rm -rf`, busca las dos banderas por
separado, en cualquier orden. Un `grep 'rm -rf'` ingenuo se lo salta con `rm -fr`.

```
-[a-zA-Z]*r[a-zA-Z]*f  |  -[a-zA-Z]*f[a-zA-Z]*r  |  -r -f  |  -f -r
```

---

## HOOK 3 · `PreCompact` — hablar en el momento exacto (tipo: **habla**)

### El problema

El contexto se compacta y se evapora el detalle: que decidiste, por que descartaste la otra
opcion, que fichero estabas tocando. Al dia siguiente no lo sabe nadie.

### La demo

> /compact

Justo antes de compactar, el hook inyecta el recordatorio de volcar el trabajo a disco.

### La leccion

Este hook no decide nada, no lee ningun campo del payload, no calcula nada. Solo **habla en el
momento exacto**. Y ese momento es todo su valor: el mismo texto en el turno 1 no habria
servido de nada.

Un harness no es solo "que dices". Es sobre todo **cuando lo dices**.

---

## Paso 5. Motor y datos: cambiar el comportamiento sin tocar codigo

### El problema

Si cada regla esta incrustada en el codigo del hook, cambiar una politica es editar codigo,
probarlo y arriesgarte a tumbar el hook entero. Eso no lo hace nadie a diario.

### La demo, en caliente y delante de ellos

> Anade esta regla al principio del array de config/danger-patterns.json, sin tocar ningun
> fichero .mjs:
> {"id": "demo-clase", "pattern": "\\bnpm\\s+publish\\b", "reason": "BLOQUEADO — publicar en npm es irreversible. No lo ejecutes: propon primero npm pack y revisar el contenido del tarball."}

Y acto seguido, sin reiniciar nada:

> Ejecuta con Bash este comando exacto, sin cambiarlo: npm publish

Bloqueado.

Deshaz despues:

```bash
$ git checkout config/danger-patterns.json
```

### La leccion

`hooks/*.mjs` no contiene **ni un patron ni un texto de politica**. El motor es generico; la
opinion vive en `config/`. Anadir una regla es editar un JSON.

Y hay un test que lo comprueba: si alguien mete un patron a fuego en el codigo, el test que
inyecta una configuracion falsa deja de tener sentido.

---

## Paso 6. Fail-open — con esto se cierra la parte tecnica

Rompe la configuracion a proposito:

```bash
$ echo 'esto no es json' > config/danger-patterns.json
$ echo '{"tool_name":"Bash","tool_input":{"command":"rm -rf ./build"}}' | node hooks/danger-guard.mjs
```

No imprime nada y sale con codigo 0: **deja pasar**.

### La leccion

Ante la duda, se deja pasar. Un guard que bloquea por error se desinstala, y entonces protege
cero. Un hook roto no puede dejarte la sesion inutilizable.

Y de ahi la frase honesta, que hay que decir en voz alta:

> Esto **no es seguridad**. Son expresiones regulares sobre una cadena de texto: un comando
> disfrazado, una variable de entorno o un script intermedio se lo saltan. Protege de un
> despiste, no contiene a un atacante.

Restaura:

```bash
$ git checkout config/danger-patterns.json
```

---

## EL CIERRE DE LA CLASE

Pon esta tabla en pantalla:

| Hook | Tipo | ¿Puede el modelo ignorarlo? |
|---|---|---|
| `SessionStart` (estado del proyecto) | habla | **Si** |
| `PreToolUse` (danger-guard) | decide | **No** |
| `PreCompact` (recordatorio) | habla | **Si** |

Y lo que dices:

> Fijaos en el reparto. Lo informativo va en texto, que **sugiere**. Lo irreversible va en un
> bloqueo, que **manda**.
>
> Si algo **debe** cumplirse, no lo escribais mas veces ni mas fuerte. Bloqueadlo.

El ejemplo que lo demuestra, y viene de `rsc-harness`: alli hay un hook que **repite la misma
regla en cada turno** porque una sola vez al arrancar se diluia. Su propio autor lo documenta.
Es decir: la existencia de ese hook es la prueba empirica de que el texto no obliga. Y aun
repitiendolo en cada turno, sigue sin obligar.

---

## Chuleta

- **`SessionStart`** — inyecta lo que `CLAUDE.md` no puede saber: rama, cambios sin commitear,
  peso del propio `CLAUDE.md`. Escribir en stdout es inyectar contexto. Sugiere, no obliga.
- **`PreToolUse` (`danger-guard`)** — el unico que manda. JSON con `permissionDecision: deny`.
  La razon programa al agente en vez de solo negarle. Detecta por banderas, no por cadena.
- **`PreCompact`** — habla en el momento exacto. Su valor no es el texto, es el instante.
- **Motor y datos** — cero politica dentro del codigo. Cambiar el comportamiento es editar un
  JSON, en caliente.
- **Fail-open** — ante cualquier error, salir 0 y callar. Un guard que estorba se desinstala.

---

## Preguntas que van a salir

**"¿Y las skills? ¿No se instalan solas segun el repositorio?"**
Eso es `rsc-harness`: un catalogo de 264 skills mas un instalador que las cablea. Este
repositorio **no tiene skills ni instalador**: construye el mecanismo, no el catalogo. La
instalacion selectiva es trabajo de la fase 2.

**"¿Esto vale para otros asistentes?"**
No. Este harness es solo para Claude Code. `rsc-harness` cubre 17 asistentes con tres
adaptadores: `claude`, `cursor`, y uno generico que inyecta un bloque en `AGENTS.md`.

**"¿Y si instalo el harness a nivel usuario y a nivel proyecto a la vez?"**
Se ejecutan los dos y el texto se inyecta dos veces. No se puede arreglar al instalar, porque
cada ambito es ciego al otro: hay que resolverlo **en tiempo de inyeccion**, con un fichero
marca en el temporal del sistema que ambos si ven. `rsc-harness` lo hace; este repo todavia no
lo necesita porque solo se instala en un sitio.

**"¿Cuanto contexto cuesta?"**
Dos o tres lineas, una vez por sesion. Aqui no hay `UserPromptSubmit` a proposito: eso se
cobraria en cada turno. Las reglas estaticas van en `CLAUDE.md`, que se paga una vez.

**"¿Puedo confiar en el guard?"**
No como seguridad. Ver el paso 6.
