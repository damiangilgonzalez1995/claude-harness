// Instala el harness en otro proyecto: cablea los tres hooks en su .claude/settings.json
// y le deja el comando /harness-skills con las rutas absolutas de este clon.
//
// Idempotente: reinstalar deja el mismo fichero. Preserva los hooks que ya tuviera el
// proyecto y tiene inverso (--remove), porque un instalador sin desinstalador es una trampa.
// Falla cerrado: ante cualquier problema no escribe y lo dice.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const HARNESS = path.resolve(AQUI, '..').replace(/\\/g, '/');

const argumentos = process.argv.slice(2);
const quitar = argumentos[0] === '--remove';
const destino = (quitar ? argumentos[1] : argumentos[0]) ?? process.cwd();

const DIR_CLAUDE = path.join(destino, '.claude');
const RUTA_AJUSTES = path.join(DIR_CLAUDE, 'settings.json');
const RUTA_COMANDO = path.join(DIR_CLAUDE, 'commands', 'harness-skills.md');

// Los tres hooks de la fase 1. El matcher solo existe en PreToolUse.
const HOOKS = [
  { evento: 'SessionStart', script: 'session-start.mjs', matcher: null },
  { evento: 'PreToolUse', script: 'danger-guard.mjs', matcher: 'Bash' },
  { evento: 'PreCompact', script: 'compact-checkpoint.mjs', matcher: null },
];

// Firma que identifica una entrada puesta por este harness, independientemente de donde
// este clonado: asi un clon movido de sitio se migra en vez de duplicarse.
const FIRMA = /hooks[\\/](session-start|danger-guard|compact-checkpoint)\.mjs/;

function leerAjustes() {
  try {
    const datos = JSON.parse(readFileSync(RUTA_AJUSTES, 'utf8'));
    return datos && typeof datos === 'object' ? datos : {};
  } catch {
    return {};
  }
}

// Quita las entradas de este harness y poda los arrays y el objeto que queden vacios.
function desCablear(hooks) {
  for (const evento of Object.keys(hooks)) {
    const entradas = Array.isArray(hooks[evento]) ? hooks[evento] : [];
    const limpias = [];
    for (const grupo of entradas) {
      const restantes = (grupo.hooks ?? []).filter((h) => !FIRMA.test(h.command ?? ''));
      if (restantes.length > 0) limpias.push({ ...grupo, hooks: restantes });
    }
    if (limpias.length > 0) hooks[evento] = limpias;
    else delete hooks[evento];
  }
  return hooks;
}

function cablear(hooks) {
  for (const { evento, script, matcher } of HOOKS) {
    const entrada = { type: 'command', command: `node "${HARNESS}/hooks/${script}"` };
    const grupo = matcher ? { matcher, hooks: [entrada] } : { hooks: [entrada] };
    hooks[evento] = [...(hooks[evento] ?? []), grupo];
  }
  return hooks;
}

// El texto del comando vive en un solo sitio, el del propio harness. Aqui solo se reescriben
// sus rutas relativas a absolutas: duplicar el texto seria drift garantizado.
function comandoConRutasAbsolutas() {
  const plantilla = readFileSync(
    path.join(HARNESS, '.claude', 'commands', 'harness-skills.md'),
    'utf8',
  );
  return plantilla.replace(/node scripts\/([a-z-]+\.mjs)/g, `node "${HARNESS}/scripts/$1"`);
}

try {
  const ajustes = leerAjustes();
  const hooks = desCablear(ajustes.hooks ?? {});

  if (quitar) {
    if (Object.keys(hooks).length > 0) ajustes.hooks = hooks;
    else delete ajustes.hooks;
    if (existsSync(RUTA_AJUSTES)) {
      writeFileSync(RUTA_AJUSTES, `${JSON.stringify(ajustes, null, 2)}\n`, 'utf8');
    }
    rmSync(RUTA_COMANDO, { force: true });
    process.stdout.write(`Harness desinstalado de ${destino}\n`);
    process.exit(0);
  }

  ajustes.hooks = cablear(hooks);
  mkdirSync(path.join(DIR_CLAUDE, 'commands'), { recursive: true });
  writeFileSync(RUTA_AJUSTES, `${JSON.stringify(ajustes, null, 2)}\n`, 'utf8');
  writeFileSync(RUTA_COMANDO, comandoConRutasAbsolutas(), 'utf8');

  process.stdout.write(
    `Harness instalado en ${destino}\n` +
      `- 3 hooks cableados en .claude/settings.json\n` +
      `- comando /harness-skills disponible\n` +
      'Abre una sesion nueva de Claude Code ahi para que se carguen los hooks.\n',
  );
  process.exit(0);
} catch (error) {
  process.stderr.write(`No se ha podido instalar: ${error.message}\nNo se ha escrito nada.\n`);
  process.exit(1);
}
