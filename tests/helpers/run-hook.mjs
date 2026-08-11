import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Lanza un hook como proceso real, tal y como lo lanzaria Claude Code.
// entrada: objeto (se serializa a JSON), cadena literal, o undefined (stdin vacio).
export function ejecutarHook(rutaRelativa, entrada, opciones = {}) {
  const cuerpo =
    entrada === undefined ? '' : typeof entrada === 'string' ? entrada : JSON.stringify(entrada);
  const resultado = spawnSync(process.execPath, [path.join(RAIZ, rutaRelativa)], {
    input: cuerpo,
    encoding: 'utf8',
    env: { ...process.env, ...(opciones.env ?? {}) },
  });
  return {
    stdout: resultado.stdout ?? '',
    stderr: resultado.stderr ?? '',
    code: resultado.status,
  };
}

export { RAIZ };
