/*
 * Cure 3 of the connector trust review (22/12/2026): the yes to a connector counts for ONE project. The same name with the same content
 * in another project asks again; a yes saved before this rule (no project) never covers a connector defined by a project.
 * Environment: temporary folders only, no process, no network, no real data folder.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { caricaServerMcp, fidaServerMcp, serverMcpFidati, statoTrustMcp, verificaTrustMcp } from '../src/mcp-registry.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { cartelleGlobaliDiProva } from './aiuto/cartelle-globali-di-prova.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-fiducia-progetto-')));
test.after(() => rimuoviCartellaDiProvaAttesa(base));
let n = 0;
function banco() {
  n += 1;
  const radice = join(base, `b${n}`);
  const progetto = (nome) => {
    const cartella = join(radice, nome);
    mkdirSync(cartella, { recursive: true });
    writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 'banco', comando: 'programma-finto', argomenti: ['uno'], allowlist: ['eco'] }] }));
    return cartella;
  };
  const cartellaTrust = join(radice, 'trust');
  mkdirSync(cartellaTrust, { recursive: true });
  return { radice, primo: progetto('Primo'), secondo: progetto('Secondo'), cartellaTrust, file: join(cartellaTrust, 'banco.json') };
}
const nomi = async (cartella, cartellaTrust) => (await serverMcpFidati({ cartella, cartellaTrust })).fidati.map((s) => s.id);
const improntaDi = async (cartella) => (await caricaServerMcp({ cartella })).server[0].hash;

test('the yes given in one project does not cover the same connector in another project', async () => {
  const { primo, secondo, cartellaTrust } = banco();
  const hash = await improntaDi(primo);
  assert.equal(await improntaDi(secondo), hash, 'same name and same content: only the project differs');
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: primo });
  assert.deepEqual(await nomi(primo, cartellaTrust), ['banco']);
  assert.deepEqual(await nomi(secondo, cartellaTrust), []);
  const stato = await statoTrustMcp({ cartellaTrust, serverId: 'banco', hash, cartella: secondo, comando: 'programma-finto', argomenti: ['uno'], allowlist: ['eco'] });
  assert.equal(stato.fidato, false);
  assert.equal(stato.motivo, 'altro-progetto');
  assert.equal(stato.fraseChiave, 'server.mcp.trust.otherProject');
});

test('two projects keep their own yes, and a new yes in one does not take the other away', async () => {
  const { primo, secondo, cartellaTrust } = banco();
  const hash = await improntaDi(primo);
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: primo });
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: secondo });
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash: 'altro', cartella: secondo });
  assert.deepEqual(await nomi(primo, cartellaTrust), ['banco']);
  assert.deepEqual(await nomi(secondo, cartellaTrust), []);
});

test('a yes saved without a project covers no connector of a project, and still covers one defined outside projects', async () => {
  const { primo, cartellaTrust, file } = banco();
  const hash = await improntaDi(primo);
  writeFileSync(file, JSON.stringify({ hash, fidatoIl: '2026-12-01T00:00:00.000Z' }));
  assert.deepEqual(await nomi(primo, cartellaTrust), []);
  assert.equal(await verificaTrustMcp({ cartellaTrust, serverId: 'banco', hash }), true, 'no project: the connector of the user');
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: primo });
  assert.deepEqual(await nomi(primo, cartellaTrust), ['banco']);
  assert.equal(await verificaTrustMcp({ cartellaTrust, serverId: 'banco', hash }), true, 'the user connector keeps its yes');
});

test('a yes given in a project is not a yes for the connector of the user', async () => {
  const { primo, cartellaTrust } = banco();
  const hash = await improntaDi(primo);
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: primo });
  assert.equal(await verificaTrustMcp({ cartellaTrust, serverId: 'banco', hash }), false);
});

test('the project is compared by its real path: an alias is the same project', async () => {
  const { radice, primo, cartellaTrust } = banco();
  const alias = join(radice, 'alias');
  symlinkSync(primo, alias, 'junction');
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash: await improntaDi(primo), cartella: alias });
  assert.deepEqual(await nomi(primo, cartellaTrust), ['banco']);
});

test('on Windows another letter case is the same project', { skip: process.platform !== 'win32' && 'Windows only' }, async () => {
  const { primo, cartellaTrust } = banco();
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash: await improntaDi(primo), cartella: primo.toUpperCase() });
  assert.deepEqual(await nomi(primo.toLowerCase(), cartellaTrust), ['banco']);
  /* a root whose real form keeps the case it was asked with: only the comparison can make them equal */
  const realpathFn = (p) => p;
  await fidaServerMcp({ cartellaTrust, serverId: 'altro', hash: 'h', cartella: 'C:\\Finto\\Progetto' }, { realpathFn });
  assert.equal(await verificaTrustMcp({ cartellaTrust, serverId: 'altro', hash: 'h', cartella: 'c:\\finto\\PROGETTO' }, { realpathFn }), true);
});

test('an unreadable trust file, or a project that cannot be resolved, is not trusted', async () => {
  const { radice, primo, cartellaTrust, file } = banco();
  const hash = await improntaDi(primo);
  for (const rotto of ['{ "progetti": ', '[]', 'null', '{"progetti":"x"}', '{"progetti":{}}']) {
    writeFileSync(file, rotto);
    assert.deepEqual(await nomi(primo, cartellaTrust), [], rotto);
  }
  await fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: primo });
  assert.deepEqual(await nomi(primo, cartellaTrust), ['banco'], 'a broken file is replaced by the new yes');
  const manca = join(radice, 'non-esiste');
  assert.equal(await verificaTrustMcp({ cartellaTrust, serverId: 'banco', hash, cartella: manca }), false);
  const prima = readFileSync(file, 'utf8');
  await assert.rejects(fidaServerMcp({ cartellaTrust, serverId: 'banco', hash, cartella: manca }), { code: 'TRUST_PROJECT_UNRESOLVED' });
  assert.equal(readFileSync(file, 'utf8'), prima);
});

test('the yes from the PC page is written for the project of that session, and only there', async () => {
  const { primo, secondo, cartellaTrust } = banco();
  const avvia = (cartella) => {
    const registro = createSessionRegistry({
      ...cartelleGlobaliDiProva(), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, fiduciaDellaCartellaFn: () => true,
      cartellaTrustMcp: cartellaTrust, caricaHooksFn: async () => ({ hooks: [] }),
      preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 't', consegna: 'prova' } }),
      avviaSessioneFn: () => new Promise(() => {}),
    });
    return { registro, sessionId: registro.avvia('t', { permessiScelto: 'On request' }).sessionId };
  };
  const a = avvia(primo); const b = avvia(secondo);
  const [riga] = (await a.registro.elencaServerMcp(a.sessionId)).server;
  assert.equal(riga.fidato, false);
  assert.deepEqual(await a.registro.fidaServerMcp(a.sessionId, 'banco', { impronta: riga.impronta }), { ok: true });
  assert.equal((await a.registro.elencaServerMcp(a.sessionId)).server[0].fidato, true);
  const altra = (await b.registro.elencaServerMcp(b.sessionId)).server[0];
  assert.equal(altra.fidato, false);
  assert.equal(altra.motivo, 'altro-progetto');
});
