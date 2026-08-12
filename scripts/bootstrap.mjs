// Instala el harness en otro proyecto: cablea los tres hooks en su .claude/settings.json
// y le deja el comando /harness-skills con las rutas absolutas de este clon.
//
// Idempotente: reinstalar deja el mismo fichero. Preserva los hooks que ya tuviera el
// proyecto y tiene inverso (--remove), porque un instalador sin desinstalador es una trampa.
// Falla cerrado: ante cualquier problema no escribe y lo dice.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const HARNESS = path.resolve(AQUI, '..').replace(/\\/g, '/');

const argumentos = process.argv.slice(2);
const quitar = argumentos[0] === '--remove';
const destino = (quitar ? argumentos[1] : argumentos[0]) ?? process.cwd();

// El harness no se instala sobre si mismo: sobrescribiria la plantilla del comando con sus
// propias rutas absolutas y se quedaria sin fuente relativa.
if (path.resolve(destino).replace(/\\/g, '/') === HARNESS) {
  process.stderr.write(
    'Este es el propio harness: no se instala sobre si mismo.\n' +
      'Su cableado local ya vive en .claude/settings.json. Indica otro proyecto destino.\n',
  );
  process.exit(1);
}

const DIR_CLAUDE = path.join(destino, '.claude');
const RUTA_AJUSTES = path.join(DIR_CLAUDE, 'settings.json');
const RUTA_COMANDO = path.join(DIR_CLAUDE, 'commands', 'harness-skills.md');

// Los tres hooks de la fase 1. El matcher solo existe en PreToolUse.
const HOOKS = [
  { evento: 'SessionStart', script: 'session-start.mjs', matcher: null },
  { evento: 'PreToolUse', script: 'danger-guard.mjs', matcher: 'Bash' },
  { evento: 'PreToolUse', script: 'ship-guard.mjs', matcher: 'Bash' },
  { evento: 'PreCompact', script: 'compact-checkpoint.mjs', matcher: null },
  // Los dos momentos en que se pierde el contexto: al compactar y al cerrar.
  { evento: 'SessionEnd', script: 'compact-checkpoint.mjs', matcher: null },
];

// Firma que identifica una entrada puesta por este harness, independientemente de donde
// este clonado: asi un clon movido de sitio se migra en vez de duplicarse.
const FIRMA = /hooks[\\/](session-start|danger-guard|ship-guard|compact-checkpoint)\.mjs/;

// Las skills de proceso definen la forma de trabajar, no el stack: van siempre, en todo
// proyecto, y al margen de las que se sugieran por deteccion.
function skillsDeProceso() {
  try {
    return readdirSync(path.join(HARNESS, 'catalog', 'core'), { withFileTypes: true })
      .filter((entrada) => entrada.isDirectory())
      .map((entrada) => entrada.name);
  } catch {
    return [];
  }
}

// Todo lo que instalo el harness en ese proyecto, sean de proceso o de stack: al desinstalar
// el proyecto tiene que quedar como estaba. Un desinstalador que deja restos es otra trampa.
function skillsInstaladasPorElHarness() {
  try {
    const datos = JSON.parse(
      readFileSync(path.join(DIR_CLAUDE, 'skills', '.harness-installed.json'), 'utf8'),
    );
    return Array.isArray(datos.instaladas) ? datos.instaladas : [];
  } catch {
    return [];
  }
}

function ejecutarInstalador(argumentos) {
  execFileSync(process.execPath, [path.join(HARNESS, 'scripts', 'install-skills.mjs'), ...argumentos], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
}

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
    const puestas = skillsInstaladasPorElHarness();
    if (puestas.length > 0) ejecutarInstalador(['--remove', destino, ...puestas]);
    process.stdout.write(
      `Harness desinstalado de ${destino}\n` +
        `- hooks y comando retirados\n` +
        `- ${puestas.length} skills desinstaladas\n`,
    );
    process.exit(0);
  }

  ajustes.hooks = cablear(hooks);
  mkdirSync(path.join(DIR_CLAUDE, 'commands'), { recursive: true });
  writeFileSync(RUTA_AJUSTES, `${JSON.stringify(ajustes, null, 2)}\n`, 'utf8');
  writeFileSync(RUTA_COMANDO, comandoConRutasAbsolutas(), 'utf8');

  const proceso = skillsDeProceso();
  if (proceso.length > 0) ejecutarInstalador([destino, ...proceso]);

  process.stdout.write(
    `Harness instalado en ${destino}\n` +
      `- ${HOOKS.length} hooks cableados en .claude/settings.json\n` +
      `- ${proceso.length} skills de proceso instaladas en .claude/skills\n` +
      `- comando /harness-skills disponible\n` +
      'Abre una sesion nueva de Claude Code ahi para que se carguen los hooks.\n',
  );
  process.exit(0);
} catch (error) {
  process.stderr.write(`No se ha podido instalar: ${error.message}\nNo se ha escrito nada.\n`);
  process.exit(1);
}
