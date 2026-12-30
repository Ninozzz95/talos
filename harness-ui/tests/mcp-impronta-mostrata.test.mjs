/**
 * R5 (22/12/2026): the yes to an MCP connector counts only for the hash that was SHOWN. The list hands out the hash, the page sends it back,
 * and a connector that changed in between is refused with MCP_CHANGED before anything is written. Same rule and same check as the skills.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createHttpApp } from '../src/http-app.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const APP = readFileSync(new URL('../frontend/src/legacy/app.js', import.meta.url), 'utf8');
const LOCALE = { id: 'files', comando: 'node', argomenti: ['--version'], allowlist: ['read'] };
const REMOTO = { id: 'docs', url: 'https://mcp.example.com/mcp', allowlist: ['read'] };

function banco(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-mcp-mostrata-')));
  t.after(() => rimuoviCartellaDiProva(base));
  const cartella = mkdtempSync(join(base, 'progetto-')); const fiducia = mkdtempSync(join(base, 'fiducia-'));
  const scrivi = (server) => writeFileSync(join(cartella, '.harness-ui-mcp.json'), JSON.stringify({ server }));
  scrivi([LOCALE, REMOTO]);
  const registro = createSessionRegistry({
    cartellaStore: mkdtempSync(join(base, 'store-')), modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaTrustMcp: fiducia,
    avviaSessioneFn: ({ onEvento }) => { onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: 'npm test', task: { id: 't', consegna: 'x' } }),
  });
  t.after(() => registro.chiudi?.({ attesaMassimaMs: 200 }));
  const { sessionId } = registro.avvia('t');
  const chiama = creaChiamataInterna({ httpApp: createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: registro }), porta: 4996 });
  const radice = `/api/v1/sessions/${encodeURIComponent(sessionId)}/mcp`;
  const elenco = async () => (await chiama({ metodo: 'GET', percorso: radice })).dati.server;
  const fida = (id, corpo) => chiama({ metodo: 'POST', percorso: `${radice}/${id}/trust`, corpo }).then(() => ({ stato: 200 }), (e) => ({ stato: e.stato, codice: e.codice ?? e.code }));
  return { sessionId, chiama, elenco, fida, scrivi, scritti: () => readdirSync(fiducia) };
}

test('MOSTRATA-01: every row of the list carries the hash of what it shows', async (t) => {
  const b = banco(t);
  const righe = await b.elenco();
  assert.deepEqual(righe.map((r) => r.id), ['files', 'docs']);
  for (const r of righe) assert.match(r.impronta ?? '', /^[0-9a-f]{64}$/u, r.id);
  assert.notEqual(righe[0].impronta, righe[1].impronta);
  assert.equal(righe[1].comando, REMOTO.url, 'the remote row keeps the shape the phone accepts');
});

test('MOSTRATA-02: a yes without the shown hash, or with a body of another shape, is a 400 and writes nothing', async (t) => {
  const b = banco(t);
  const [riga] = await b.elenco();
  const buona = riga.impronta ?? 'a'.repeat(64);
  for (const corpo of [undefined, {}, [], { impronta: null }, { impronta: '' }, { impronta: buona.toUpperCase().replace(/^./u, 'G') }, { impronta: [buona] }, { impronta: buona, altro: 1 }]) {
    const esito = await b.fida('files', corpo);
    assert.equal(esito.stato, 400, JSON.stringify(corpo) ?? 'no body');
    assert.deepEqual(b.scritti(), [], 'nothing was trusted');
  }
});

test('MOSTRATA-03: a connector that changed after it was shown is refused as MCP_CHANGED and writes nothing; the new hash is accepted', async (t) => {
  const b = banco(t);
  const prima = await b.elenco();
  b.scrivi([{ ...LOCALE, allowlist: ['read', 'delete'] }, { ...REMOTO, url: 'https://other.example.com/mcp' }]);
  for (const r of prima) {
    assert.deepEqual(await b.fida(r.id, { impronta: r.impronta ?? 'a'.repeat(64) }), { stato: 409, codice: 'MCP_CHANGED' }, r.id);
    assert.deepEqual(b.scritti(), [], 'no trust file');
  }
  const dopo = await b.elenco();
  assert.deepEqual(dopo.map((r) => r.fidato), [false, false]);
  for (const r of dopo) assert.equal((await b.fida(r.id, { impronta: r.impronta })).stato, 200, r.id);
  assert.deepEqual((await b.elenco()).map((r) => r.fidato), [true, true]);
});

test('MOSTRATA-04: the live «Trust» of the Capability page sends the hash of its row and the connector is trusted', async (t) => {
  const b = banco(t);
  const voci = await b.elenco();
  const inizio = APP.indexOf('async function fidaEstensioneCapability(tipo, voce, sessionId) {');
  const fine = APP.indexOf('\n  async function caricaPannelloMcp', inizio);
  assert.ok(inizio > 0 && fine > inizio, 'the yes of the page is found in app.js');
  const corpi = [];
  const apiPost = (percorso, corpo) => { corpi.push(corpo); return b.chiama({ metodo: 'POST', percorso, corpo }); };
  const inventario = { sessionId: b.sessionId, caricamento: false, voci, erroreAzione: null };
  const fida = new Function('apiPost', 'state', 'inventariEstensioni', 'mostraInventarioEstensioni', 'caricaEstensioniCapability', 'tr', 'scritturaEstensione',
    `${APP.slice(inizio, fine)}\nreturn fidaEstensioneCapability;`)(apiPost, { realSession: { id: b.sessionId } }, new Map([['mcp', inventario]]), () => {}, async () => {}, (k, p) => `${k} ${p?.motivo ?? ''}`, null);
  await fida('mcp', voci[0], b.sessionId);
  assert.match(corpi[0]?.impronta ?? '', /^[0-9a-f]{64}$/u, 'the body carries the hash');
  assert.deepEqual(corpi, [{ impronta: voci[0].impronta }]);
  assert.equal(inventario.erroreAzione, null, 'the server took the yes');
  assert.deepEqual((await b.elenco()).map((r) => r.fidato), [true, false]);
});

test('MOSTRATA-05: the «Trust» of the connectors sheet in Settings sends the hash of its row too', async (t) => {
  const b = banco(t);
  const [riga] = await b.elenco();
  const inizio = APP.indexOf('function rigaServerMcp(server) {');
  const fine = APP.indexOf('\n  }\n', inizio) + 4;
  assert.ok(inizio > 0 && fine > inizio, 'the row of the sheet is found in app.js');
  const bottoni = [];
  const elemento = () => ({ setAttribute() {}, append() {}, addEventListener(_tipo, fn) { this.premi = fn; bottoni.push(this); } });
  const corpi = [];
  const apiPost = (percorso, corpo) => { corpi.push(corpo); return b.chiama({ metodo: 'POST', percorso, corpo }); };
  let ricaricato = 0;
  const crea = new Function('document', 'icon', 'textElement', 'tr', 'apiPost', 'state', 'toast', 'caricaPannelloMcp', 'testoDelCampo', `${APP.slice(inizio, fine)}\nreturn rigaServerMcp;`);
  crea({ createElement: elemento }, () => '', elemento, (k) => k, apiPost, { realSession: { id: b.sessionId } }, () => {}, () => { ricaricato += 1; }, () => '')(riga);
  assert.equal(bottoni.length, 1);
  await bottoni[0].premi();
  assert.match(corpi[0]?.impronta ?? '', /^[0-9a-f]{64}$/u, 'the body carries the hash');
  assert.equal(ricaricato, 1, 'the server took the yes and the sheet was read again');
  assert.deepEqual((await b.elenco()).map((r) => r.fidato), [true, false]);
});
