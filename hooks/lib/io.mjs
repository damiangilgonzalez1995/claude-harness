// Los tres contratos de la API de hooks de Claude Code, en un solo sitio.
// Inyectar contexto y denegar una accion son contratos distintos, no dos usos del mismo.
import { readFileSync } from 'node:fs';

// Lee el payload que Claude Code entrega por stdin como JSON.
// Fail-open: sin stdin, descriptor cerrado o JSON malformado devuelve {} y nunca lanza.
export function readHookInput() {
  try {
    const bruto = readFileSync(0, 'utf8');
    if (!bruto || !bruto.trim()) return {};
    const datos = JSON.parse(bruto);
    return datos && typeof datos === 'object' ? datos : {};
  } catch {
    return {};
  }
}

// Contrato de inyeccion: el texto plano escrito en stdout se anexa al contexto.
export function injectContext(texto) {
  if (!texto) return;
  process.stdout.write(String(texto));
}

// Contrato de decision: JSON en stdout. La razon se redacta como instruccion al modelo,
// no como una simple negativa.
export function deny(razon) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: String(razon),
      },
    }),
  );
  process.exit(0);
}
