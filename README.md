# claude-harness

![Una torre de bloques en construccion, rodeada de andamios. Tres operarios trabajan en ella: uno coloca una pieza nueva arriba, otro levanta una senal de stop ante un bloque que se sale de sitio, y un tercero anota en el suelo.](docs/img/portada.png)

Un arnes para Claude Code: codigo que se engancha a tu asistente para que trabaje mejor en tus
proyectos, sin que tengas que repetirle lo mismo cada dia.

Los tres operarios de la imagen son los tres tipos de hook que instala. Uno **aporta** algo
nuevo, otro **bloquea** lo que se sale de sitio, y otro **anota** lo que no debe perderse. El
andamio no construye la torre: la sostiene mientras se construye.

## Que problema resuelve

Cuando trabajas con un agente de codigo, siempre pasan las mismas tres cosas:

1. **Le cuentas lo mismo cada sesion.** En que rama estas, que dejaste a medias, como se
   trabaja aqui.
2. **A veces propone algo peligroso** y tu aceptas sin leer, porque llevas cuarenta
   aceptaciones seguidas.
3. **Se le olvida lo hablado** cuando la conversacion se hace larga y el contexto se resume.

Un fichero de instrucciones como `CLAUDE.md` no arregla nada de eso: es un texto fijo. No sabe
en que rama estas hoy, no puede impedir un comando, y no se entera de cuando esta a punto de
perder la memoria.

Este repositorio si, porque no es texto: es **codigo que se ejecuta en momentos concretos**.

## Que hace, en concreto

Cuando lo instalas en un proyecto, pasan tres cosas:

**1. Al abrir Claude Code, el agente ya sabe donde esta.** Recibe esto sin que le digas nada:

```
Estado del proyecto (mi-app):
- Rama actual: feature/login
- Hay cambios sin commitear en el arbol de trabajo.
```

**2. Si intenta un comando destructivo, se le bloquea.** No es un aviso: la orden no llega a
ejecutarse. Y en vez de un "no" seco, se le dice que hacer en su lugar:

```
BLOQUEADO — borrado recursivo forzado. No lo ejecutes. Explica el riesgo y propon una
alternativa acotada: nombra las rutas exactas, lista primero lo que se borraria, o mueve
a una carpeta temporal en vez de borrar.
```

Hoy vigila cuatro cosas: `rm -rf`, `git push --force`, `git reset --hard` y SQL destructivo
(`DROP TABLE`, `DELETE` sin `WHERE`).

**3. Si intenta abandonar una rama con trabajo sin guardar, tambien se le bloquea.** El clasico:
acabas algo, te distraes, `git checkout main`, y el trabajo se queda ahi olvidado.

```
BLOQUEADO — estas dejando la rama "feat/login" con cambios sin commitear. No ejecutes el
comando: haz commit primero, o guarda el trabajo con git stash si de verdad quieres cambiar
de contexto. No abandones el diff.
```

**4. Antes de perder el contexto, se le recuerda que guarde lo importante** en
`docs/worklog/<fecha>.md`: que decidio, por que, y que estaba haciendo. Lo que se escribe en un
fichero sobrevive; lo que solo estaba en la conversacion, no.

Ese directorio es la unica convencion que impone el arnes. Si no existe, el agente lo crea. Y
si el turno fue de solo lectura, no escribe nada: un registro de un turno sin cambios es ruido.

Ademas instala **skills**: instrucciones especializadas que el agente carga cuando le hacen
falta. Las de proceso van siempre; las de tecnologia solo si tu proyecto las necesita.

---

# Instalacion rapida: pidele a Claude que lo haga

Abre Claude Code en tu proyecto y pegale esto tal cual:

```
Instala este arnes en mi proyecto siguiendo su README:
https://github.com/damiangilgonzalez1995/claude-harness
```

Claude leera las instrucciones de la seccion siguiente y lo dejara listo. Despues **cierra
Claude Code y vuelve a abrirlo**: los hooks solo se cargan al arrancar la sesion.

## Instrucciones para el agente que instala esto

> Esta seccion va dirigida a Claude. Si te han pasado la URL de este repositorio para que
> instales el arnes, haz exactamente estos pasos y nada mas.

1. **Clona el arnes fuera del proyecto del usuario.** No lo metas dentro de su repositorio: es
   una herramienta, no una dependencia suya.

   ```bash
   git clone https://github.com/damiangilgonzalez1995/claude-harness.git ~/claude-harness
   ```

   En Windows usa una ruta con barras normales, por ejemplo
   `C:/Users/<usuario>/claude-harness`.

2. **Ejecuta el instalador contra el proyecto del usuario.** Es idempotente y preserva los
   hooks que ya tuviera:

   ```bash
   node ~/claude-harness/scripts/bootstrap.mjs <ruta-del-proyecto>
   ```

3. **Crea el directorio del worklog** si no existe, porque el hook de checkpoint escribira ahi:

   ```bash
   mkdir -p <ruta-del-proyecto>/docs/worklog
   ```

4. **Comprueba lo que ha quedado** y enseñaselo al usuario: los cinco hooks en
   `.claude/settings.json`, las 12 skills de proceso en `.claude/skills/`, y el comando
   `/harness-skills`.

5. **Dile que cierre y vuelva a abrir Claude Code**, porque los hooks se leen al arrancar la
   sesion. Y dile que despues ejecute `/harness-skills`, que detectara su stack y le propondra
   las skills de tecnologia que encajen.

No instales skills de stack por tu cuenta en este paso: esa eleccion se hace con
`/harness-skills` y necesita la confirmacion del usuario.

## Instalarlo a mano

Clona el arnes una vez, donde quieras:

```bash
git clone https://github.com/damiangilgonzalez1995/claude-harness.git C:/Users/Usuario/claude-harness
```

Y en cada proyecto donde lo quieras:

```bash
node C:/Users/Usuario/claude-harness/scripts/bootstrap.mjs <ruta-del-proyecto>
```

Eso deja en ese proyecto:

1. Los cinco hooks cableados en su `.claude/settings.json`, con rutas absolutas al clon.
2. Las 12 skills de proceso instaladas en su `.claude/skills/`.
3. El comando `/harness-skills`, para anadir despues las skills de su stack.

Los hooks se cargan **al arrancar la sesion**: abre Claude Code de nuevo en ese proyecto.

El instalador **preserva los hooks que ya tuvieras** y es idempotente: ejecutarlo diez veces
deja el mismo fichero. Para deshacerlo:

```bash
node C:/Users/Usuario/claude-harness/scripts/bootstrap.mjs --remove <ruta-del-proyecto>
```

`--remove` retira los hooks, el comando y **todas** las skills que instalo el arnes, y deja
intacto lo que hubiera escrito otro. Reconoce sus propias entradas por el nombre del script, no
por la ruta, asi que mover el clon de sitio migra el cableado en vez de duplicarlo.

---

# Los hooks: el mapa completo

Un hook es un programa tuyo que Claude Code ejecuta cuando pasa algo. Hay **nueve momentos** en
los que puede avisarte. Este arnes engancha cinco hooks sobre cuatro de esos momentos, y este
es el mapa entero para que sepas que hay disponible y por que no usamos el resto.

## Los cinco hooks que instala

| # | Evento | Script | Tipo | Que hace |
|---|---|---|---|---|
| 1 | `SessionStart` | `session-start.mjs` | habla | inyecta el estado del repositorio al arrancar |
| 2 | `PreToolUse` (`Bash`) | `danger-guard.mjs` | **decide** | deniega comandos irreversibles |
| 3 | `PreToolUse` (`Bash`) | `ship-guard.mjs` | **decide** | deniega abandonar una rama con trabajo sin guardar |
| 4 | `PreCompact` | `compact-checkpoint.mjs` | habla | recuerda volcar el trabajo antes de compactar |
| 5 | `SessionEnd` | `compact-checkpoint.mjs` | habla | lo mismo al cerrar la sesion |

Tres hablan, dos mandan. El mismo script cubre los eventos 4 y 5 porque son **los dos momentos
en que el contexto muere**: al resumirse y al cerrarse.

## Los dos tipos de hook

Esta es la distincion que ordena todo lo demas:

| Tipo | Que devuelve | ¿Puede el modelo ignorarlo? |
|---|---|---|
| **Habla** | texto, que se anade al contexto | **si**, es una sugerencia |
| **Decide** | un JSON con una decision | **no**, corta la llamada |

Si algo debe cumplirse de verdad, no se escribe mas veces ni mas fuerte: se bloquea.

## Los nueve eventos

| Evento | Cuando salta | Para que sirve | ¿Lo usamos? |
|---|---|---|---|
| `SessionStart` | al abrir o reanudar una sesion | dar contexto de arranque: estado del repo, avisos | **si** |
| `UserPromptSubmit` | cada vez que envias un mensaje | recordar una regla en cada turno; puede bloquear el turno | no |
| `PreToolUse` | antes de ejecutar una herramienta | **denegar** o autorizar la accion antes de que ocurra | **si**, dos veces (matcher `Bash`) |
| `PostToolUse` | despues de ejecutar una herramienta | reaccionar al resultado: formatear, lanzar tests, avisar de un fallo | no |
| `Notification` | cuando el agente te reclama | avisos externos: sonido, notificacion de escritorio, Slack | no |
| `Stop` | cuando el agente termina de responder | comprobar que el trabajo esta completo antes de darlo por bueno | no |
| `SubagentStop` | cuando termina un subagente | lo mismo, pero para agentes lanzados en paralelo | no |
| `PreCompact` | justo antes de resumir el contexto | volcar a disco lo que no debe perderse | **si** |
| `SessionEnd` | al cerrar la sesion | ultimo volcado antes de cerrar | **si** |

Solo `PreToolUse` acepta un `matcher` (por ejemplo `Bash`), porque es el unico que intercepta
una llamada concreta. Los demas se disparan siempre.

## Los que usamos, y por que esos

**`SessionStart`** — el agente no puede saber en que rama estas hoy ni si te dejaste trabajo a
medias. Es la informacion que tu escribirias a mano en el primer mensaje de cada sesion.
Ademas avisa si `CLAUDE.md` pasa de 200 lineas, porque ese fichero se lee en **cada turno**: un
arnes que inyecta texto tiene la obligacion de vigilar cuanto texto inyecta.

**`PreToolUse`, dos veces** — los unicos que mandan de verdad. Los demas hablan; estos cortan.

- `danger-guard` mira **que** comando es: lo compara con los patrones de
  `config/danger-patterns.json`.
- `ship-guard` mira **el estado del repositorio**: solo se despierta con `git checkout main`,
  `git switch main` o `git merge`, y solo deniega si esa rama tiene cambios sin commitear o
  commits sin subir.

`ship-guard` sigue tres principios que conviene copiar en cualquier guard:

- **Preciso.** Solo se mete en dos patrones. Un guard que se mete en todo se desinstala, y
  entonces protege cero.
- **Local.** Solo `git` local, nada de red. Se ejecuta antes de cada comando: tiene que ser
  instantaneo.
- **Fail-open.** ¿HEAD desacoplado? ¿No es un repositorio? ¿Ya estas en `main`? Deja pasar.

**`PreCompact` y `SessionEnd`** — los dos momentos exactos en que el contexto se pierde: al
resumirse y al cerrarse. El mismo texto en el turno 1 no habria servido de nada, porque no
habia todavia nada que volcar. Su valor no es lo que dicen, es **cuando** lo dicen.

## Los cinco que no usamos, y por que no

**`UserPromptSubmit`** — es el mas tentador y el que mas caro sale. Inyecta texto en **cada
mensaje que escribes**, asi que su coste de contexto es permanente. El arnes de referencia
(`rsc-harness`) lo usa para repetir su regla principal en cada turno, y su propio autor
documenta el motivo: una sola inyeccion al arrancar **se diluia** en sesiones largas. Ese hook
es la prueba empirica de que el texto no obliga; y aun repitiendolo cada turno, sigue sin
obligar. Preferimos no pagar ese peaje: las reglas fijas van en `CLAUDE.md`, que se paga una
vez.

**`PostToolUse`** — util de verdad, y el candidato mas claro a ser el cuarto hook: formatear
automaticamente tras cada edicion, o lanzar los tests cuando se toca codigo. No esta hecho
porque cada proyecto formatea y testea distinto, y meterlo mal molesta mas de lo que ayuda.

**`Notification`** — es comodidad personal, no comportamiento del agente. Sirve para que suene
algo cuando el agente te espera.

**`Stop` y `SubagentStop`** — sirven para comprobar que el trabajo esta terminado (por ejemplo:
"¿has actualizado los tests?"). Es potente y peligroso: mal usado, deja al agente dando vueltas
sin poder cerrar el turno.

## Las tres reglas de diseno que sigue este arnes

**1. Fail-open, siempre.** Cada hook envuelve todo en `try/catch` y ante cualquier error sale
con codigo 0 sin imprimir nada: stdin cerrado, JSON malformado, `config/` borrado, expresion
regular invalida. Un hook roto no puede dejarte la sesion inutilizable. El peor caso aceptable
es que el arnes no haga nada.

**2. El motor no contiene politica.** `hooks/*.mjs` no tiene ni un patron ni un texto. Todo eso
vive en `config/`:

- `config/danger-patterns.json` — que comandos se deniegan y con que razon
- `config/ship-guard.json` — los mensajes del guard de rama, y su interruptor
- `config/session-context.json` — que estado se inyecta al arrancar
- `config/compact-checkpoint.md` — el texto del recordatorio
- `config/detect-signals.json` — que dependencia o fichero delata que stack

Anadir una regla es editar un JSON. Hay tests que lo comprueban.

**3. Todo lo que se instala se puede desinstalar.** Un instalador sin desinstalador es una
trampa, y uno que deja restos tambien.

## Y una advertencia honesta

**El guard no es un mecanismo de seguridad.** Son expresiones regulares sobre una cadena de
texto: un comando disfrazado, una variable de entorno o un script intermedio se lo saltan.
Protege de un despiste, no contiene a un atacante.

---

# Las skills

Una skill es un documento con instrucciones especializadas que el agente carga cuando la tarea
lo pide. Aqui hay dos carriles, y no se mezclan:

| | Skills de proceso (`catalog/core/`) | Skills de stack (`catalog/skills/`) |
|---|---|---|
| Que definen | como se trabaja | la tecnologia concreta |
| Ejemplos | `handoff`, `grilling`, `to-spec`, `implement` | `nextjs`, `postgresdb`, `fastapi` |
| Cuantas hay | 12 | 264 |
| Cuando se instalan | **siempre**, con `bootstrap.mjs` | solo si el stack las pide |
| Quien las elige | nadie, van de serie | el modelo, con `/harness-skills` |
| Cuentan para el tope de 8 | no | si |

Si una skill de proceso tiene el mismo nombre que una del catalogo ajeno (`code-review`,
`implement`), gana la propia y la ajena deja de ofrecerse.

## Instalar las skills de stack

Dentro del proyecto, ejecuta el comando `/harness-skills`. El flujo es:

1. `scripts/detect.mjs` escanea el repositorio y emite las senales de su stack. Determinista.
2. `scripts/catalog.mjs` lista lo disponible con sus descripciones. Determinista.
3. El modelo cruza ambas cosas y propone un maximo de 8 skills, justificando cada una con una
   senal concreta.
4. Tras tu confirmacion, `scripts/install-skills.mjs` copia los directorios a `.claude/skills/`
   y anota lo instalado en `.harness-installed.json`.

El juicio del modelo, unico paso no determinista, queda encerrado entre dos piezas verificadas:
recibe senales comprobadas y devuelve ids que se validan antes de escribir nada en disco.

**El tope de 8 no es una limitacion tecnica.** Cada skill instalada mete su descripcion en el
contexto de **todas** las sesiones de ese proyecto, se use o no. Sin tope, "instalar lo
necesario" degenera en "instalar lo que suene".

Desinstalar una en concreto:

```bash
node scripts/install-skills.mjs --remove <destino> <ids>
```

Solo borra lo que puso el arnes; una skill que hayas escrito a mano nunca se toca.

---

# Estructura del repositorio

```
hooks/
  lib/io.mjs               los tres contratos: leer stdin, inyectar contexto, denegar
  session-start.mjs        SessionStart
  danger-guard.mjs         PreToolUse (Bash) — que comando es
  ship-guard.mjs           PreToolUse (Bash) — en que estado esta el repositorio
  compact-checkpoint.mjs   PreCompact y SessionEnd
config/                    los datos: patrones, textos y senales
scripts/
  bootstrap.mjs            instala el arnes en otro proyecto
  detect.mjs               detecta el stack de un repositorio
  catalog.mjs              lista el catalogo
  install-skills.mjs       copia y desinstala skills
catalog/
  core/                    las 12 skills de proceso, propias
  skills/                  las 264 skills de stack
  LICENSE-rsc-harness      licencia del catalogo ajeno
tests/                     65 tests, node --test, sin dependencias
docs/superpowers/          los disenos y planes con los que se construyo esto
```

Tests: `npm test`. Sin dependencias de terceros, ni en produccion ni en desarrollo.

## Creditos

`catalog/skills/` contiene 264 skills tomadas de
[rsc-harness](https://github.com/ericrisco/rsc-harness) de Eric Risco, distribuidas bajo
licencia MIT. El texto de la licencia y el aviso de copyright se conservan en
`catalog/LICENSE-rsc-harness`.
