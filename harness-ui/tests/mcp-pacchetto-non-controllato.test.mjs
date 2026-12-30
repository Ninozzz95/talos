/*
 * Cure 4 of the connector trust review (22/12/2026): a connector that runs a package (`npx`, `uvx`, `node_modules/.bin`) says before the
 * yes that TALOS has not read that package and that it may change. Temporary folders only; no connector is ever started here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { avvisiDelConnettore } from '../src/lanciatore-connettore.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { datiEstensione } from '../frontend/src/components/estensioni.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { TESTI } from '../frontend/src/i18n/testi/index.js';
import { cartelleGlobaliDiProva } from './aiuto/cartelle-globali-di-prova.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const CHIAVE = 'server.mcp.notice.packageNotChecked';
const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-pacchetto-')));
test.after(() => rimuoviCartellaDiProvaAttesa(base));
const chiavi = async (comando, argomenti) => (await avvisiDelConnettore({ comando, argomenti }, base)).map((a) => a.fraseChiave);

test('npx, uvx and the programs of node_modules/.bin carry the sentence, however they are written', async () => {
  for (const [comando, argomenti] of [
    ['npx', ['-y', 'some-package@1.2.3']], ['npx.cmd', ['some-package']], ['C:\\Program Files\\nodejs\\npx.CMD', ['x']], ['/usr/bin/npx', ['x']],
    ['uvx', ['some-tool']], ['uvx.exe', ['some-tool']], ['cmd', ['/c', 'npx', '-y', 'some-package']], ['cmd.exe', ['/d', '/s', '/c', 'npx -y some-package']],
    ['node_modules/.bin/tool', []], ['.\\node_modules\\.bin\\tool.cmd', []], ['node', ['./node_modules/.bin/tool']],
    ['npm', ['exec', '--yes', 'some-package']], ['npm.cmd', ['x', 'some-package']], ['pnpm', ['--silent', 'dlx', 'some-package']], ['pnpm', ['exec', 'tool']], ['pnpx', ['some-package']],
    ['yarn', ['dlx', 'some-package']], ['bun', ['x', 'some-package']], ['bunx', ['some-package']], ['uv', ['tool', 'run', 'some-tool']], ['pipx', ['run', 'some-tool']],
    ['docker', ['run', '-i', '--rm', 'some/image']], ['docker', ['container', 'run', 'some/image']], ['podman', ['run', 'some/image']],
    ['sh', ['-c', 'npx some-package']], ['bash', ['-lc', 'cd app && exec npx some-package']], ['bash', ['-c', 'TOKEN=x npx some-package']], ['powershell', ['-NoProfile', '-Command', '& "npx" some-package']], ['pwsh', ['-c', 'npx some-package']],
    ['cmd', ['/c', 'cd app && npx some-package']], ['cmd', ['/c', '"C:\\Program Files\\nodejs\\npx.cmd" some-package']],
  ]) assert.deepEqual(await chiavi(comando, argomenti), [CHIAVE], [comando, ...argomenti].join(' '));
});

test('CONTRARY: a program of the project, an installed one or an address do not carry it', async () => {
  for (const [comando, argomenti] of [['node', ['./server.mjs']], ['python', ['-m', 'srv']], ['./npx-mio/avvia', []], ['node', ['npx']], ['cmd', ['/c', 'node', 'npx']],
    ['npm', ['run', 'exec']], ['pnpm', ['run', 'x']], ['yarn', ['start']], ['bun', ['run', 'x']], ['uv', ['run', 'srv.py']], ['docker', ['exec', 'mine', 'run']], ['sh', ['-c', 'node srv.mjs "npx x"']], ['sh', ['srv.sh', 'npx']], ['powershell', ['-File', 'srv.ps1']]]) {
    assert.deepEqual(await chiavi(comando, argomenti), [], [comando, ...argomenti].join(' '));
  }
  assert.deepEqual(await avvisiDelConnettore({ url: 'https://mcp.example.com/npx' }, base), []);
});

test('the row of the page says it before the yes, in both languages, and no longer after it', async () => {
  const cartella = join(base, 'progetto'); mkdirSync(cartella);
  writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [
    { id: 'pacchetto', comando: 'npx', argomenti: ['-y', 'some-package'], allowlist: ['eco'] }, { id: 'mio', comando: 'node', argomenti: ['--version'], allowlist: ['eco'] }] }));
  const registro = createSessionRegistry({
    ...cartelleGlobaliDiProva(), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true,
    cartellaTrustMcp: join(base, 'trust'), caricaHooksFn: async () => ({ hooks: [] }),
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 't', consegna: 'prova' } }), avviaSessioneFn: () => new Promise(() => {}),
  });
  const { sessionId } = registro.avvia('t', { permessiScelto: 'On request' });
  const righe = async () => (await registro.elencaServerMcp(sessionId)).server;
  const [pacchetto, mio] = await righe();
  assert.deepEqual(pacchetto.noteFiducia.map((a) => a.fraseChiave), [CHIAVE]);
  assert.equal('noteFiducia' in mio, false);
  try {
    impostaLingua('it');
    assert.equal(datiEstensione('mcp', pacchetto).frase, TESTI.it[CHIAVE]);
    impostaLingua('en');
    assert.equal(datiEstensione('mcp', pacchetto).frase, TESTI.en[CHIAVE]);
    assert.equal(datiEstensione('mcp', { ...pacchetto, frase: 'Why it asks again.' }).frase, `Why it asks again. ${TESTI.en[CHIAVE]}`);
    assert.equal(datiEstensione('mcp', mio).frase, null);
  } finally { impostaLingua('en'); }
  assert.equal(pacchetto.noteFiducia[0].frase, TESTI.en[CHIAVE], 'the English of the page is the sentence of the server');
  assert.notEqual(TESTI.it[CHIAVE], TESTI.en[CHIAVE]);
  assert.deepEqual(await registro.fidaServerMcp(sessionId, 'pacchetto', { impronta: pacchetto.impronta }), { ok: true });
  assert.equal('noteFiducia' in (await righe())[0], false);
});
