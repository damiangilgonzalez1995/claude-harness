// Escanea un repositorio y emite las senales de su stack en JSON por stdout.
// No conoce ni una skill: solo dice que hay. La traduccion a skills la hace el modelo.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_TABLA =
  process.env.HARNESS_DETECT_SIGNALS ?? path.join(AQUI, '..', 'config', 'detect-signals.json');

const destino = process.argv[2] ?? process.cwd();

const senales = {
  lenguajes: [],
  frameworks: [],
  gestores: [],
  ci: [],
  db: [],
  infra: [],
};

function anadir(bloque) {
  for (const [categoria, valores] of Object.entries(bloque ?? {})) {
    if (!Array.isArray(senales[categoria])) continue;
    for (const valor of valores) {
      if (!senales[categoria].includes(valor)) senales[categoria].push(valor);
    }
  }
}

function cargarTabla() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_TABLA, 'utf8'));
    return { npm: datos.npm ?? {}, python: datos.python ?? {}, ficheros: datos.ficheros ?? {} };
  } catch {
    return { npm: {}, python: {}, ficheros: {} };
  }
}

const tabla = cargarTabla();

// Fuente 1: presencia de ficheros y directorios conocidos.
for (const [relativa, bloque] of Object.entries(tabla.ficheros)) {
  try {
    if (existsSync(path.join(destino, relativa))) anadir(bloque);
  } catch {
    // una ruta ilegible no invalida las demas
  }
}

// Fuente 2: dependencias declaradas en package.json.
try {
  const paquete = JSON.parse(readFileSync(path.join(destino, 'package.json'), 'utf8'));
  const dependencias = { ...(paquete.dependencies ?? {}), ...(paquete.devDependencies ?? {}) };
  for (const nombre of Object.keys(dependencias)) {
    if (tabla.npm[nombre]) anadir(tabla.npm[nombre]);
  }
} catch {
  // sin package.json, o corrupto: se descarta esta fuente y se sigue
}

// Fuente 3: dependencias de Python declaradas como texto.
for (const fichero of ['requirements.txt', 'pyproject.toml']) {
  try {
    const texto = readFileSync(path.join(destino, fichero), 'utf8').toLowerCase();
    for (const [nombre, bloque] of Object.entries(tabla.python)) {
      if (new RegExp(`(^|[^a-z0-9_-])${nombre}([^a-z0-9_-]|$)`, 'm').test(texto)) anadir(bloque);
    }
  } catch {
    // fichero ausente o ilegible: se descarta esta fuente
  }
}

process.stdout.write(JSON.stringify(senales));
process.exit(0);
