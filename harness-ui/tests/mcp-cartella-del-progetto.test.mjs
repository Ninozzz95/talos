/*
 * D2 (22/12/2026): a local MCP server starts in the folder of the project that declares it. Before, it started in the folder of the TALOS
 * process, so `./server.mjs` in a declaration worked only from the terminal opened there. Real stdio servers, real registry and trust,
 * everything in temporary folders.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { connettiServerMcp } from '../src/mcp-client.mjs';
import { creaCacheMcp } from '../src/mcp-cache.mjs';
import { caricaServerMcp, fidaServerMcp } from '../src/mcp-registry.mjs';
import { preparaToolMcpPerSessione } from '../src/mcp-session.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WINDOWS = process.platform === 'win32';
/* never `server.mjs`: harness-ui has one, TALOS itself, and a broken cure (the server in the folder of this process) would start it */
const NOME_SERVER = 'server-finto-d2.mjs';
/* the smallest stdio MCP server: its one tool answers with the folder it runs in; it also adds a line to `avvii.txt`, there */
const SERVER = `
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
appendFileSync('avvii.txt', process.pid + '\\n');
const manda = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
createInterface({ input: process.stdin }).on('line', (riga) => {
  const { id, method, params } = JSON.parse(riga);
  if (id === undefined) return;
  if (method === 'initialize') manda({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'dove', version: '1' } } });
  else if (method === 'tools/list') manda({ id, result: { tools: [{ name: 'dove', inputSchema: { type: 'object' } }] } });
  else if (method === 'tools/call') manda({ id, result: { content: [{ type: 'text', text: process.cwd() }] } });
  else manda({ id, error: { code: -32601, message: 'no' } });
}).on('close', () => process.exit(0));
`;

function radice(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-mcp-cartella-')));
  t.after(() => rimuoviCartellaDiProva(base));
  return base;
}
/* `file` is written before the trust: the trust covers the content of the program too */
async function progetto(base, nome, dichiarazione, file = {}) {
  const cartella = join(base, nome); const cartellaTrust = join(base, 'fiducia');
  mkdirSync(cartella, { recursive: true }); mkdirSync(cartellaTrust, { recursive: true });
  writeFileSync(join(cartella, NOME_SERVER), SERVER);
  for (const [quale, testo] of Object.entries(file)) writeFileSync(join(cartella, quale), testo, { mode: 0o755 });
  writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 'dove', allowlist: ['dove'], ...dichiarazione }] }));
  const { server } = await caricaServerMcp({ cartella });
  for (const s of server) await fidaServerMcp({ cartellaTrust, serverId: s.id, hash: s.hash, cartella });
  const avvii = () => (existsSync(join(cartella, 'avvii.txt')) ? readFileSync(join(cartella, 'avvii.txt'), 'utf8').trim().split('\n').length : 0);
  return { cartella, avvii, turno: (cacheMcp) => preparaToolMcpPerSessione({ cartella, cartellaTrust, ...(cacheMcp ? { cacheMcp } : {}) }) };
}
async function doveGira(sessione) {
  assert.deepEqual(sessione.falliti ?? [], []);
  const [attrezzo] = sessione.toolMcp;
  const esito = await sessione.chiamaToolMcpFn(attrezzo.function?.name ?? attrezzo.nome ?? attrezzo.name, {});
  return realpathSync.native(/[A-Za-z]:[^"\n]*|\/[^"\n]*/u.exec(typeof esito === 'string' ? esito : esito.content[0].text)[0].trim());
}

test('D2-01 — the transport gets the folder of the project; without one the key is not there at all', async () => {
  const visti = [];
  const TransportCls = function (parametri) { visti.push(parametri); return {}; };
  const ClientCls = function () { return { connect: async () => {}, close: async () => {} }; };
  const comando = process.execPath;
  await connettiServerMcp({ comando, cwd: 'C:/un/progetto' }, { ClientCls, TransportCls });
  await connettiServerMcp({ comando }, { ClientCls, TransportCls });
  assert.equal(visti[0].cwd, 'C:/un/progetto');
  assert.equal(visti[0].command, comando, 'an absolute program stays as it is');
  assert.equal('cwd' in visti[1], false);
});

test('D2-02 — a declaration with a relative argument starts in its project, wherever TALOS runs', async (t) => {
  const p = await progetto(radice(t), 'uno', { comando: process.execPath, argomenti: [`./${NOME_SERVER}`] });
  const sessione = await p.turno();
  try { assert.equal(await doveGira(sessione), p.cartella); } finally { await sessione.chiudiTutti(); }
});

test('D2-03 — a relative program, also a .cmd: the project\'s one starts', async (t) => {
  const base = radice(t);
  const nome = WINDOWS ? 'avvia.cmd' : 'avvia.sh';
  const programma = WINDOWS ? `@"${process.execPath}" ${NOME_SERVER}\r\n` : `#!/bin/sh\nexec "${process.execPath}" ${NOME_SERVER}\n`;
  const p = await progetto(base, 'uno', { comando: `./${nome}`, argomenti: [] }, { [nome]: programma });
  const sessione = await p.turno();
  try { assert.equal(await doveGira(sessione), p.cartella); } finally { await sessione.chiudiTutti(); }
});

test('D2-04 — the same declaration in two folders on one cache: two servers, each in its own folder; the same folder reuses its own', async (t) => {
  const base = radice(t);
  const dichiarazione = { comando: process.execPath, argomenti: [`./${NOME_SERVER}`] };
  const uno = await progetto(base, 'uno', dichiarazione); const due = await progetto(base, 'due', dichiarazione);
  const cache = creaCacheMcp();
  try {
    for (const p of [uno, uno, due, due]) {
      const sessione = await p.turno(cache);
      assert.equal(await doveGira(sessione), p.cartella);
      await sessione.chiudiTutti();
    }
    assert.deepEqual([uno.avvii(), due.avvii()], [1, 1], 'one server for each folder, reused only there');
  } finally { await cache.chiudiTutti({ sessioneFinita: true }); }
});
