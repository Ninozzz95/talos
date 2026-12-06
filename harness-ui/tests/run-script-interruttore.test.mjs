/*
 * CodeMode (decisione 265, rifatto sulla 0.2.6) — l'OPZIONE «Unisci i passi in un piccolo programma», spenta di serie. Sta sul SERVER come
 * «Uso del computer» (`computer-use/impostazione.mjs`): vale dal giro dopo, senza riavviare. Due porte: la carta in Impostazioni → Strumenti
 * (`GET/POST /api/v1/code-mode-settings`) e l'attrezzo `app_settings` del modello (voce `tools.codeMode`), dietro la carta dei permessi.
 * Il prototipo usava una variabile d'ambiente (TALOS_PROTOTIPO_CODEMODE=1): non c'è più.
 * I moduli nuovi si importano dentro le prove: sulla base ogni prova è rossa per conto suo, mai l'intero file.
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

async function cartella(t) {
  const dir = await mkdtemp(join(tmpdir(), 'talos-codemode-'));
  t.after(() => rimuoviCartellaDiProvaAttesa(dir));
  return dir;
}
const archivio = async (t, opzioni = {}) => {
  const { creaImpostazioneCodeMode } = await import('../src/impostazione-codemode.mjs');
  const file = join(await cartella(t), 'codemode.json');
  return { file, crea: (o = {}) => creaImpostazioneCodeMode({ file, ...opzioni, ...o }) };
};

test('CM-01 senza file è SPENTA; la scelta si salva, regge al riavvio, e la lettura sincrona la segue; un corpo sbagliato non cambia niente', async (t) => {
  const { file, crea } = await archivio(t);
  const prima = crea();
  assert.equal(prima.acceso(), false, 'spenta di serie');
  assert.deepEqual(await prima.leggi(), { acceso: false });
  assert.deepEqual(await prima.scrivi({ acceso: true }), { acceso: true });
  assert.equal(prima.acceso(), true);
  assert.match(await readFile(file, 'utf8'), /"acceso": true/u);
  const dopo = crea();
  assert.equal(dopo.acceso(), true, 'regge al riavvio');
  for (const corpo of [{}, { acceso: 'true' }, { acceso: true, altro: 1 }, null, []]) {
    await assert.rejects(dopo.scrivi(corpo), /true or false|object/u, JSON.stringify(corpo));
  }
  assert.deepEqual(await dopo.leggi(), { acceso: true });
});

test('CM-02 un file illeggibile non accende niente: vale lo spento, e il problema si dice', async (t) => {
  const avvisi = [];
  const { file, crea } = await archivio(t, { avvisa: (m) => avvisi.push(m) });
  await writeFile(file, '{ "acceso": tru');
  assert.equal(crea().acceso(), false);
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0], /codemode\.json/u);
});

test('CM-03 GET e POST /api/v1/code-mode-settings: un campo solo, sì o no; un corpo sbagliato è 400; senza archivio 503', async (t) => {
  const { createHttpApp } = await import('../src/http-app.mjs');
  const { crea } = await archivio(t);
  const impostazioneCodeMode = crea();
  const server = http.createServer(createHttpApp({ senzaGettone: 'prove', impostazioneCodeMode }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/code-mode-settings`;
  const leggi = async () => { const r = await fetch(base); assert.equal(r.status, 200); return (await r.json()).data; };
  const origine = `http://127.0.0.1:${server.address().port}`;
  const manda = (corpo, intestazioni = { origin: origine, 'sec-fetch-site': 'same-origin' }) => fetch(base, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...intestazioni }, body: JSON.stringify(corpo) });
  assert.deepEqual(await leggi(), { acceso: false });
  /* la guardia d'origine della finestra, come le altre scritture: un programma senza gettone né intestazioni del browser, o un'altra pagina, no */
  assert.equal((await manda({ acceso: true }, {})).status, 403);
  assert.equal((await manda({ acceso: true }, { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.deepEqual(await leggi(), { acceso: false });
  const ok = await manda({ acceso: true });
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).data, { acceso: true });
  for (const corpo of [{}, { acceso: 'false' }, { acceso: false, altro: 1 }]) assert.equal((await manda(corpo)).status, 400, JSON.stringify(corpo));
  assert.deepEqual(await leggi(), { acceso: true });
  const spento = http.createServer(createHttpApp({ senzaGettone: 'prove' }));
  await new Promise((r) => spento.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => spento.close(r)));
  const r = await fetch(`http://127.0.0.1:${spento.address().port}/api/v1/code-mode-settings`);
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error.code, 'CODE_MODE_SETTINGS_UNAVAILABLE');
});

test('CM-04 seconda porta: `tools.codeMode` nel catalogo di app_settings; il modello la accende SOLO dietro la carta dei permessi', async (t) => {
  const { voceDelCatalogo } = await import('../src/impostazioni/catalogo-impostazioni.mjs');
  const { creaFontiDelServer } = await import('../src/impostazioni/fonti-impostazioni.mjs');
  const { creaServizioImpostazioni } = await import('../src/impostazioni/servizio-impostazioni.mjs');
  const v = voceDelCatalogo('tools.codeMode');
  assert.ok(v, 'la voce c\'è');
  assert.deepEqual([v.sezione, v.ambito, v.dove, v.tipo, v.testo.chiave], ['tools', 'app', 'server', 'sino', 'varie.codeMode.title']);
  assert.deepEqual([v.testo.en, v.testo.it], ['Combine steps into a small program', 'Unisci i passi in un piccolo programma']);

  const { crea } = await archivio(t);
  const impostazioneCodeMode = crea();
  const s = creaServizioImpostazioni({ fonti: creaFontiDelServer({ impostazioneCodeMode }) });
  assert.ok(s.voci().some((x) => x.chiave === 'tools.codeMode'), 'con l\'archivio la voce si offre');
  assert.equal(creaServizioImpostazioni({ fonti: creaFontiDelServer({}) }).voci().some((x) => x.chiave === 'tools.codeMode'), false, 'senza archivio no');

  const fn = s.perLaSessione({ sessionId: null });
  const elenco = (await fn('app_settings', { action: 'list', section: 'tools' }, { fase: 'esegui' })).testo;
  assert.match(elenco, /tools\.codeMode/u);
  const rev = Number(/Revision (\d+)/u.exec(elenco)?.[1]);
  const arg = { action: 'set', expected_revision: rev, changes: [{ key: 'tools.codeMode', value: true }] };
  const anteprima = await fn('app_settings', arg, { fase: 'anteprima', toolCallId: 'c1' });
  assert.equal(anteprima.carta, true, 'dietro la carta');
  assert.deepEqual(anteprima.azione.cambi.map((c) => [c.chiave, c.prima, c.dopo]), [['tools.codeMode', false, true]]);
  assert.equal(impostazioneCodeMode.acceso(), false, 'la carta da sola non scrive');
  const fatto = await fn('app_settings', arg, { fase: 'esegui', toolCallId: 'c1' });
  assert.equal(fatto.ok, true, JSON.stringify(fatto));
  assert.equal(impostazioneCodeMode.acceso(), true);
});

async function strumentiDiUnaSessione(opzioni = {}) {
  const radice = await mkdtemp(join(tmpdir(), 'talos-rs-int-'));
  const progetto = join(radice, 'p');
  await mkdir(progetto, { recursive: true });
  let input = null;
  let risolvi = null;
  const registro = createSessionRegistry({
    avviaSessioneFn: async (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise((ok) => { risolvi = ok; }); },
    modello: 'm', chiave: 'k',
    preparaEsecuzioneFn: (taskId) => ({ cartella: progetto, comandoProva: 'npm test', task: { id: taskId, consegna: 'c' } }),
    ...opzioni,
  });
  registro.avvia('task');
  await new Promise((ok) => setImmediate(ok));
  const strumenti = [...(input?.strumentiEstesi ?? [])];
  input?.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); risolvi?.({ ok: true });
  await rimuoviCartellaDiProvaAttesa(radice);
  return strumenti;
}

test('CM-05 il registro passa run_script al kernel SOLO se la funzione dell\'ospite dice sì, letta a ogni giro; senza funzione mai', async () => {
  assert.equal((await strumentiDiUnaSessione()).includes('run_script'), false, 'di serie no');
  assert.equal((await strumentiDiUnaSessione({ codeModeAccesoFn: () => false })).includes('run_script'), false);
  assert.equal((await strumentiDiUnaSessione({ codeModeAccesoFn: () => 'si' })).includes('run_script'), false, 'solo il vero true accende');
  assert.equal((await strumentiDiUnaSessione({ codeModeAccesoFn: () => { throw new Error('guasto'); } })).includes('run_script'), false, 'un guasto vale spento');
  let acceso = true;
  const codeModeAccesoFn = () => acceso;
  assert.equal((await strumentiDiUnaSessione({ codeModeAccesoFn })).includes('run_script'), true);
  acceso = false;
  assert.equal((await strumentiDiUnaSessione({ codeModeAccesoFn })).includes('run_script'), false, 'spenta, il giro dopo non lo ha');
});

test('CM-06 il server del PC crea l\'archivio nella sua cartella dati e lo passa alle due porte e al registro', async () => {
  const sorgente = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(sorgente, /creaImpostazioneCodeMode\(\{ file: percorsoDatiDesktop\('\.codemode-impostazione\.json'\) \}\)/u);
  assert.match(sorgente, /codeModeAccesoFn: \(\) => impostazioneCodeMode\.acceso\(\)/u);
  assert.equal((sorgente.match(/^\s+impostazioneCodeMode,/gmu) ?? []).length, 2, 'alle fonti di app_settings e alla rotta');
});
