// Copia skills del catalogo al proyecto destino, y las desinstala.
// Falla cerrado: ante un id desconocido no escribe nada. Copia directorios, nunca symlinks:
// en Windows los symlinks de directorio no son seguidos de forma fiable al descubrir skills.
import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync, readdirSync } from 'node:fs';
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

// Las skills de proceso viven en catalog/core y no estan en el manifiesto: definen la forma de
// trabajar, no el stack. Van siempre y no compiten por el tope de skills sugeridas.
function idsDeProceso() {
  try {
    return new Set(
      readdirSync(path.join(CATALOGO, 'core'), { withFileTypes: true })
        .filter((entrada) => entrada.isDirectory())
        .map((entrada) => entrada.name),
    );
  } catch {
    return new Set();
  }
}

function idsDelCatalogo() {
  const ids = idsDeProceso();
  try {
    const datos = JSON.parse(readFileSync(path.join(CATALOGO, 'manifest.json'), 'utf8'));
    for (const skill of datos.skills ?? []) ids.add(skill.id);
  } catch {
    // sin manifiesto solo quedan las de proceso
  }
  return ids;
}

// En una colision de nombre gana la skill de proceso: es tuya y la del catalogo ajeno no.
function origenDe(id) {
  const propia = path.join(CATALOGO, 'core', id);
  return existsSync(propia) ? propia : path.join(CATALOGO, 'skills', id);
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
  const origen = origenDe(id);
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
