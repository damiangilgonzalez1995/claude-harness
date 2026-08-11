// PreCompact. El hook mas simple del repositorio: un recordatorio en un momento concreto
// del ciclo de vida. No decide nada, no lee nada del payload, solo inyecta texto.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, injectContext } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_MENSAJE =
  process.env.HARNESS_COMPACT_MESSAGE ?? path.join(AQUI, '..', 'config', 'compact-checkpoint.md');

try {
  readHookInput(); // se consume el stdin aunque no se use ningun campo
  const mensaje = readFileSync(RUTA_MENSAJE, 'utf8');
  injectContext(mensaje);
} catch {
  // Fail-open: sin mensaje disponible, la compactacion sigue su curso.
}

process.exit(0);
