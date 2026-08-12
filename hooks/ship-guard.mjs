// PreToolUse (matcher Bash). Impide irse a la rama principal o mergear dejandose trabajo
// sin commitear o sin subir. El clasico: acabas algo, te distraes, haces git checkout main,
// y el trabajo se queda ahi.
//
// Tres principios:
// - Preciso: solo se mete en dos patrones concretos. Un guard que se mete en todo se desinstala.
// - Local: solo git local, nada de red. Rapido.
// - Fail-open: HEAD desacoplado, no es repo, git falla -> deja pasar.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readHookInput, deny } from './lib/io.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RUTA_CONFIG =
  process.env.HARNESS_SHIP_GUARD ?? path.join(AQUI, '..', 'config', 'ship-guard.json');

const TRUNK = /\bgit\s+(?:checkout|switch)\s+(?:-{1,2}\S+\s+)*(?:main|master)\b/i;
const MERGE = /\bgit\s+merge\b/i;

function cargarConfig() {
  try {
    return JSON.parse(readFileSync(RUTA_CONFIG, 'utf8'));
  } catch {
    return { activo: false };
  }
}

function git(argumentos, cwd) {
  return execFileSync('git', argumentos, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function comandoDe(entrada) {
  const argumentos = entrada.tool_input ?? entrada.toolInput ?? {};
  return typeof argumentos.command === 'string' ? argumentos.command : '';
}

// Cuantos commits tiene la rama por delante de su upstream. Si no hay upstream, se compara
// contra el trunk: una rama que nunca se subio tambien es trabajo que se queda atras.
function commitsSinSubir(cwd) {
  try {
    return Number(git(['rev-list', '--count', '@{upstream}..HEAD'], cwd)) || 0;
  } catch {
    for (const trunk of ['main', 'master']) {
      try {
        return Number(git(['rev-list', '--count', `${trunk}..HEAD`], cwd)) || 0;
      } catch {
        // ese trunk no existe, se prueba el siguiente
      }
    }
    return 0;
  }
}

try {
  const entrada = readHookInput();
  const herramienta = entrada.tool_name ?? entrada.toolName;
  if (herramienta && herramienta !== 'Bash') process.exit(0);

  const comando = comandoDe(entrada);
  if (comando && (TRUNK.test(comando) || MERGE.test(comando))) {
    const config = cargarConfig();
    if (config.activo) {
      const cwd = typeof entrada.cwd === 'string' && entrada.cwd ? entrada.cwd : process.cwd();
      const rama = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);

      // Ante cualquier ambiguedad, dejar pasar: sin rama, o ya estando en el trunk.
      if (rama && rama !== 'HEAD' && rama !== 'main' && rama !== 'master') {
        if (git(['status', '--porcelain'], cwd)) {
          deny(config.sinCommitear.replace('{rama}', rama));
        }
        const pendientes = commitsSinSubir(cwd);
        if (pendientes > 0) {
          deny(config.sinSubir.replace('{rama}', rama).replace('{commits}', String(pendientes)));
        }
      }
    }
  }
} catch {
  // Fail-open: cualquier fallo del guard deja pasar el comando.
}

process.exit(0);
