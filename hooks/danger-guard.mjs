// PreToolUse (matcher Bash). Contrasta el comando propuesto con los patrones de
// config/danger-patterns.json y deniega la llamada antes de que ocurra.
// No es un mecanismo de seguridad: son expresiones regulares y ante la duda deja pasar.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, deny } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_PATRONES =
  process.env.HARNESS_DANGER_PATTERNS ?? path.join(AQUI, '..', 'config', 'danger-patterns.json');

function cargarPatrones() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_PATRONES, 'utf8'));
    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

function comandoDe(entrada) {
  const argumentos = entrada.tool_input ?? entrada.toolInput ?? {};
  return typeof argumentos.command === 'string' ? argumentos.command : '';
}

try {
  const entrada = readHookInput();
  const herramienta = entrada.tool_name ?? entrada.toolName;
  if (herramienta && herramienta !== 'Bash') process.exit(0);

  const comando = comandoDe(entrada);
  if (comando) {
    for (const patron of cargarPatrones()) {
      let expresion;
      try {
        expresion = new RegExp(patron.pattern, 'i');
      } catch {
        continue; // un patron invalido se ignora, no tumba el hook
      }
      if (expresion.test(comando) && patron.reason) deny(patron.reason);
    }
  }
} catch {
  // Fail-open: cualquier fallo del guard deja pasar el comando.
}

process.exit(0);
