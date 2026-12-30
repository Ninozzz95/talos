/*
 * Il server MCP stdio finto della misura D (`benchmarks/velocita/misura-sessione.mjs`). Sta qui e non nel banco perché lo usano anche le
 * prove, e `benchmarks/` non esce nel repo pubblico (22/12/2026). Il banco lo importa e lo ridà col suo nome.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ATTREZZI_FINTI = Object.freeze(['uno', 'due', 'tre']);

/** Un server MCP stdio minimo, senza dipendenze: initialize, ping, tools/list con 3 attrezzi. Il primo argomento: il file dei PID. */
export const SORGENTE_MCP_FINTO = `import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
if (process.argv[2]) appendFileSync(process.argv[2], process.pid + '\\n');
const attrezzi = ${JSON.stringify(ATTREZZI_FINTI)}.map((name) => ({ name, description: 'fake tool ' + name, inputSchema: { type: 'object', properties: {} } }));
const scrivi = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
createInterface({ input: process.stdin }).on('line', (riga) => {
  let m; try { m = JSON.parse(riga); } catch { return; }
  if (m.id === undefined || m.id === null) return;
  if (m.method === 'initialize') scrivi({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'mcp-finto', version: '1.0.0' } } });
  else if (m.method === 'tools/list') scrivi({ id: m.id, result: { tools: attrezzi } });
  else if (m.method === 'ping') scrivi({ id: m.id, result: {} });
  else scrivi({ id: m.id, error: { code: -32601, message: 'method not found' } });
});
process.stdin.on('end', () => process.exit(0));
`;

export function scriviMcpFinto(cartella) {
  mkdirSync(cartella, { recursive: true });
  const percorso = join(cartella, 'mcp-finto.mjs');
  writeFileSync(percorso, SORGENTE_MCP_FINTO, 'utf8');
  return percorso;
}
