// Lista el catalogo: que hay disponible y que esta ya instalado en un proyecto destino.
// No decide nada: existe para que el modelo vea las descripciones sin volcar 264 ficheros.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_MANIFIESTO = path.join(AQUI, '..', 'catalog', 'manifest.json');

const modo = process.argv[2];
const destino = process.argv[3] ?? process.cwd();

function cargarManifiesto() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_MANIFIESTO, 'utf8'));
    return Array.isArray(datos.skills) ? datos.skills : [];
  } catch {
    return [];
  }
}

// Las skills de proceso (catalog/core) las instala siempre el bootstrap: no se ofrecen aqui,
// asi no compiten por el tope de skills sugeridas ni se propone la homonima del catalogo ajeno.
function idsDeProceso() {
  try {
    return readdirSync(path.join(AQUI, '..', 'catalog', 'core'), { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory())
      .map((entrada) => entrada.name);
  } catch {
    return [];
  }
}

function idsInstalados() {
  try {
    return readdirSync(path.join(destino, '.claude', 'skills'), { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory())
      .map((entrada) => entrada.name);
  } catch {
    return [];
  }
}

const manifiesto = cargarManifiesto();
const instalados = idsInstalados();

let salida;
if (modo === '--instaladas') {
  const porId = new Map(manifiesto.map((s) => [s.id, s.description ?? '']));
  salida = instalados.map((id) => ({ id, description: porId.get(id) ?? '' }));
} else {
  const proceso = idsDeProceso();
  salida = manifiesto
    .filter((s) => !instalados.includes(s.id) && !proceso.includes(s.id))
    .map((s) => ({ id: s.id, description: s.description ?? '' }));
}

process.stdout.write(JSON.stringify(salida));
process.exit(0);
