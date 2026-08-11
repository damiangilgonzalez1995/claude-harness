---
description: Detecta el stack del proyecto y propone que skills del catalogo instalar
---

Instala en este proyecto solo las skills de **stack** que encajan con lo que hay en el
repositorio.

Las skills de **proceso** (las que definen la forma de trabajar: `handoff`, `code-review`,
`grilling`, `to-spec`, `implement`...) no se eligen aqui: las instala siempre `bootstrap.mjs`
en todo proyecto, y ya no aparecen en el catalogo. No compiten por el tope de 8.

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
