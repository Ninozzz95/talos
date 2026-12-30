/**
 * Second trust review (22/12/2026), finding 3: hooks and plugins follow the rule of the connectors. The yes counts for the fingerprint
 * that was SHOWN (what changed between the card and the click is refused and nothing is written) and for ONE project (a yes given in A is
 * no yes in a repository cloned later). A yes given before this rule is not lost in silence: the row says why it is asked again.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { caricaHooks, fidaHook, statoTrustHook, verificaTrust } from '../src/hook-registry.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { caricaPlugin, fidaPlugin, statoTrustPlugin, verificaTrustPlugin } from '../src/plugin-registry.mjs';
import { preparaToolPluginPerSessione } from '../src/plugin-session.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const APP = readFileSync(new URL('../frontend/src/legacy/app.js', import.meta.url), 'utf8');

function scriviProgetto(cartella) {
  mkdirSync(join(cartella, '.harness-ui-plugins', 'demo'), { recursive: true });
  writeFileSync(join(cartella, '.harness-ui-hooks.json'), JSON.stringify({ hooks: [{ id: 'audit', eventi: ['pre_tool_call'], comando: 'node guardia.mjs' }] }));
  writeFileSync(join(cartella, 'guardia.mjs'), 'console.log("{}");\n');
  writeFileSync(join(cartella, '.harness-ui-plugins', 'demo', 'plugin.json'), JSON.stringify({
    id: 'demo', nome: 'Demo', descrizione: 'A demo', hooks: [], tools: [{ nome: 'saluta', descrizione: 'Says hello', comando: 'node .harness-ui-plugins/demo/run.js' }],
  }));
  writeFileSync(join(cartella, '.harness-ui-plugins', 'demo', 'run.js'), 'console.log("hello");\n');
}

function banco(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-progetto-')));
  t.after(() => rimuoviCartellaDiProva(base));
  const [primo, secondo] = ['primo', 'secondo'].map((nome) => { mkdirSync(join(base, nome)); scriviProgetto(join(base, nome)); return join(base, nome); });
  return { base, primo, secondo, cartellaTrust: mkdtempSync(join(base, 'fiducia-')) };
}

/** The two kinds behind one face: the same rule is asked of both. */
const GENERI = [
  {
    nome: 'hook', id: 'audit', file: 'guardia.mjs', chiave: 'server.hook.trust.otherProject', prima: {},
    hash: async (cartella) => (await caricaHooks({ cartella })).hooks[0].hash,
    fida: (v) => fidaHook({ ...v, hookId: 'audit' }),
    vale: (v) => verificaTrust({ ...v, hookId: 'audit' }),
    stato: (v) => statoTrustHook({ ...v, hookId: 'audit', comando: 'node guardia.mjs' }),
  },
  {
    nome: 'plugin', id: 'demo', file: join('.harness-ui-plugins', 'demo', 'run.js'), chiave: 'server.plugin.trust.otherProject', prima: { schema: 2 },
    hash: async (cartella) => (await caricaPlugin({ cartella })).plugin[0].hash,
    fida: (v) => fidaPlugin({ ...v, pluginId: 'demo' }),
    vale: (v) => verificaTrustPlugin({ ...v, pluginId: 'demo' }),
    stato: (v) => statoTrustPlugin({ ...v, pluginId: 'demo' }),
  },
];

for (const g of GENERI) {
  test(`${g.nome}: a yes given in a project is no yes for the same content in another one, and the row says so`, async (t) => {
    const { primo, secondo, cartellaTrust } = banco(t);
    const hash = await g.hash(primo);
    assert.equal(await g.hash(secondo), hash, 'premise: the same content in the two projects');
    await g.fida({ cartellaTrust, hash, cartella: primo });
    assert.equal(await g.vale({ cartellaTrust, hash, cartella: primo }), true);
    assert.equal(await g.vale({ cartellaTrust, hash, cartella: secondo }), false);
    const stato = await g.stato({ cartellaTrust, hash, cartella: secondo });
    assert.deepEqual([stato.fidato, stato.motivo, stato.fraseChiave], [false, 'altro-progetto', g.chiave]);
    assert.match(stato.frase, /not for this project/u);
    await g.fida({ cartellaTrust, hash, cartella: secondo });
    assert.deepEqual([await g.vale({ cartellaTrust, hash, cartella: primo }), await g.vale({ cartellaTrust, hash, cartella: secondo })], [true, true], 'the second yes does not take the first away');
  });

  test(`${g.nome}: a yes saved before this rule covers no project, and is not lost in silence`, async (t) => {
    const { primo, cartellaTrust } = banco(t);
    const hash = await g.hash(primo);
    const file = join(cartellaTrust, `${g.id}.json`);
    writeFileSync(file, JSON.stringify({ ...g.prima, hash, fidatoIl: '2026-12-01T00:00:00.000Z' }));
    assert.equal(await g.vale({ cartellaTrust, hash, cartella: primo }), false);
    assert.equal((await g.stato({ cartellaTrust, hash, cartella: primo })).motivo, 'altro-progetto');
    writeFileSync(file, JSON.stringify({ ...g.prima, hash: 'b'.repeat(64), fidatoIl: '2026-12-01T00:00:00.000Z' }));
    assert.equal((await g.stato({ cartellaTrust, hash, cartella: primo })).motivo, 'contenuto-cambiato', 'the reason of before stays');
  });

  test(`${g.nome}: a change after the yes takes it away in that project, and a project that cannot be found is never trusted`, async (t) => {
    const { base, primo, cartellaTrust } = banco(t);
    const hash = await g.hash(primo);
    await g.fida({ cartellaTrust, hash, cartella: primo });
    writeFileSync(join(primo, g.file), 'console.log("other");\n');
    const dopo = await g.hash(primo);
    assert.equal(await g.vale({ cartellaTrust, hash: dopo, cartella: primo }), false);
    assert.equal((await g.stato({ cartellaTrust, hash: dopo, cartella: primo })).motivo, 'contenuto-cambiato');
    const manca = join(base, 'non-esiste');
    assert.equal(await g.vale({ cartellaTrust, hash, cartella: manca }), false);
    await assert.rejects(g.fida({ cartellaTrust, hash, cartella: manca }), { code: 'TRUST_PROJECT_UNRESOLVED' });
  });
}

test('plugin: a yes of the rule before the whole package says that, not that it is another project', async (t) => {
  const { primo, cartellaTrust } = banco(t);
  const hash = await GENERI[1].hash(primo);
  writeFileSync(join(cartellaTrust, 'demo.json'), JSON.stringify({ hash, fidatoIl: '2026-09-01T00:00:00.000Z' }));
  assert.equal((await statoTrustPlugin({ cartellaTrust, pluginId: 'demo', hash, cartella: primo })).motivo, 'regola-precedente');
});

test('a session offers the tools of a plugin only in the project where it was trusted', async (t) => {
  const { primo, secondo, cartellaTrust } = banco(t);
  await fidaPlugin({ cartellaTrust, pluginId: 'demo', hash: await GENERI[1].hash(primo), cartella: primo });
  const attrezzi = async (cartella) => (await preparaToolPluginPerSessione({ cartella, cartellaTrust })).toolPlugin.length;
  assert.deepEqual([await attrezzi(primo), await attrezzi(secondo)], [1, 0]);
});

test('the phrases are in both dictionaries of the interface', () => {
  for (const g of GENERI) for (const lingua of ['it', 'en']) assert.ok(TESTI[lingua][g.chiave]?.length > 20, `${lingua} ${g.chiave}`);
});

function bancoHttp(t) {
  const b = banco(t);
  const fiducie = { hooks: mkdtempSync(join(b.base, 'f-ganci-')), plugins: mkdtempSync(join(b.base, 'f-plugin-')) };
  const registro = createSessionRegistry({
    cartellaStore: mkdtempSync(join(b.base, 'store-')), modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {},
    cartellaTrustHook: fiducie.hooks, cartellaTrustPlugin: fiducie.plugins,
    avviaSessioneFn: ({ onEvento }) => { onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
    preparaEsecuzioneFn: () => ({ cartella: b.primo, comandoProva: 'npm test', task: { id: 't', consegna: 'x' } }),
  });
  t.after(() => registro.chiudi?.({ attesaMassimaMs: 200 }));
  const { sessionId } = registro.avvia('t');
  const chiama = creaChiamataInterna({ httpApp: createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro }), porta: 4996 });
  const radice = `/api/v1/sessions/${encodeURIComponent(sessionId)}`;
  const elenco = async (tipo) => { const { dati } = await chiama({ metodo: 'GET', percorso: `${radice}/${tipo}` }); return dati[tipo === 'hooks' ? 'hooks' : 'plugin']; };
  const fida = (tipo, id, corpo) => chiama({ metodo: 'POST', percorso: `${radice}/${tipo}/${id}/trust`, corpo }).then(() => ({ stato: 200 }), (e) => ({ stato: e.stato, codice: e.codice ?? e.code }));
  return { ...b, sessionId, chiama, elenco, fida, scritti: (tipo) => readdirSync(fiducie[tipo]) };
}

for (const [tipo, g, codice] of [['hooks', GENERI[0], 'HOOK_CHANGED'], ['plugins', GENERI[1], 'PLUGIN_CHANGED']]) {
  test(`${tipo}: the row carries the shown fingerprint; without it the yes is a 400 and nothing is written`, async (t) => {
    const b = bancoHttp(t);
    const [riga] = await b.elenco(tipo);
    assert.match(riga.impronta ?? '', /^[0-9a-f]{64}$/u);
    if (tipo === 'hooks') assert.equal(riga.comando, 'node guardia.mjs', 'the person sees the command the yes is about');
    for (const corpo of [undefined, {}, { impronta: '' }, { impronta: riga.impronta, altro: 1 }]) {
      assert.equal((await b.fida(tipo, g.id, corpo)).stato, 400, JSON.stringify(corpo) ?? 'no body');
      assert.deepEqual(b.scritti(tipo), []);
    }
  });

  test(`${tipo}: what changed between the card and the click is refused and writes nothing; the new fingerprint is accepted`, async (t) => {
    const b = bancoHttp(t);
    const [prima] = await b.elenco(tipo);
    writeFileSync(join(b.primo, g.file), 'console.log("other");\n');
    assert.deepEqual(await b.fida(tipo, g.id, { impronta: prima.impronta ?? 'a'.repeat(64) }), { stato: 409, codice });
    assert.deepEqual(b.scritti(tipo), []);
    const [dopo] = await b.elenco(tipo);
    assert.equal((await b.fida(tipo, g.id, { impronta: dopo.impronta })).stato, 200);
    assert.equal((await b.elenco(tipo))[0].fidato, true);
    assert.deepEqual(b.scritti(tipo), [`${g.id}.json`]);
  });

  test(`${tipo}: the «Trust» of the Capability page and of the sheet in Settings send the fingerprint of the row`, async (t) => {
    const b = bancoHttp(t);
    const [riga] = await b.elenco(tipo);
    const corpi = [];
    const apiPost = (percorso, corpo) => { corpi.push(corpo); return Promise.resolve({}); };
    const inizio = APP.indexOf('async function fidaEstensioneCapability(tipo, voce, sessionId) {');
    const fida = new Function('apiPost', 'state', 'inventariEstensioni', 'mostraInventarioEstensioni', 'caricaEstensioniCapability', 'tr', 'scritturaEstensione',
      `${APP.slice(inizio, APP.indexOf('\n  async function caricaPannelloMcp', inizio))}\nreturn fidaEstensioneCapability;`)(
      apiPost, { realSession: { id: b.sessionId } }, new Map([[tipo, { sessionId: b.sessionId, caricamento: false, voci: [riga], erroreAzione: null }]]), () => {}, async () => {}, (k) => k, null);
    await fida(tipo, riga, b.sessionId);
    const nome = tipo === 'hooks' ? 'rigaHook' : 'rigaPlugin';
    const da = APP.indexOf(`function ${nome}(`);
    const bottoni = [];
    const elemento = () => ({ setAttribute() {}, append() {}, addEventListener(_tipo, fn) { this.premi = fn; bottoni.push(this); } });
    new Function('document', 'icon', 'textElement', 'tr', 'trn', 'apiPost', 'state', 'toast', 'caricaPannelloHooks', 'caricaPannelloPlugin', 'testoDelCampo',
      `${APP.slice(da, APP.indexOf('\n  }\n', da) + 4)}\nreturn ${nome};`)({ createElement: elemento }, () => '', elemento, (k) => k, (k) => k, apiPost, { realSession: { id: b.sessionId } }, () => {}, () => {}, () => {}, () => '')(riga);
    await bottoni[0].premi();
    assert.deepEqual(corpi, [{ impronta: riga.impronta }, { impronta: riga.impronta }]);
    assert.match(riga.impronta ?? '', /^[0-9a-f]{64}$/u);
  });
}
