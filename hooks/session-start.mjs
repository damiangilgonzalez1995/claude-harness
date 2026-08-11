// SessionStart. Inyecta el estado que un fichero estatico como CLAUDE.md no puede conocer:
// rama actual, si hay trabajo sin commitear, y el peso real de CLAUDE.md en contexto.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, injectContext } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_CONFIG =
  process.env.HARNESS_SESSION_CONFIG ?? path.join(AQUI, '..', 'config', 'session-context.json');

const CONFIG_POR_DEFECTO = {
  rama: true,
  cambiosSinCommitear: true,
  presupuestoClaudeMd: { activo: true, limiteLineas: 200 },
};

function cargarConfig() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_CONFIG, 'utf8'));
    return { ...CONFIG_POR_DEFECTO, ...datos };
  } catch {
    return CONFIG_POR_DEFECTO;
  }
}

function git(argumentos, cwd) {
  try {
    return execFileSync('git', argumentos, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function lineasDeClaudeMd(cwd) {
  try {
    const ruta = path.join(cwd, 'CLAUDE.md');
    if (!existsSync(ruta)) return 0;
    return readFileSync(ruta, 'utf8').split('\n').length;
  } catch {
    return 0;
  }
}

try {
  const entrada = readHookInput();
  const cwd = typeof entrada.cwd === 'string' && entrada.cwd ? entrada.cwd : process.cwd();
  const config = cargarConfig();
  const lineas = [];

  if (config.rama) {
    const rama = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
    if (rama) lineas.push(`- Rama actual: ${rama}`);
  }

  if (config.cambiosSinCommitear) {
    const estado = git(['status', '--porcelain'], cwd);
    if (estado) lineas.push('- Hay cambios sin commitear en el arbol de trabajo.');
  }

  const presupuesto = config.presupuestoClaudeMd ?? CONFIG_POR_DEFECTO.presupuestoClaudeMd;
  if (presupuesto.activo) {
    const total = lineasDeClaudeMd(cwd);
    if (total > presupuesto.limiteLineas) {
      lineas.push(
        `- Aviso: CLAUDE.md tiene ${total} lineas (limite recomendado: ${presupuesto.limiteLineas}). Se lee en cada turno, asi que cada linea se paga siempre.`,
      );
    }
  }

  if (lineas.length > 0) {
    // El nombre sale del destino: el harness puede estar instalado en cualquier proyecto.
    injectContext(`Estado del proyecto (${path.basename(cwd)}):\n${lineas.join('\n')}\n`);
  }
} catch {
  // Fail-open: si no se puede calcular el estado, la sesion arranca sin el.
}

process.exit(0);
