/*
 * Galaxy V2, lotto 2 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L2): i campi facoltativi nuovi dell'elenco e la storia di un'ora.
 * CONTRATTO CONDIVISO: il telefono legge `GET /api/v1/sessions` (`elencoSessioniR4.ts`) e la CLI la stessa rotta; i campi nuovi si
 * AGGIUNGONO in fondo alla riga, i vecchi restano con lo stesso valore e lo stesso ordine. Il registro è quello vero, il motore finto.
 * - `motivoAttesa`: perché la sessione ti aspetta (permesso: attrezzo e cosa ≤ 80; domanda ≤ 120; piano; mcp), dal dato già in memoria;
 * - `ultimoErrore`: la frase dell'ultimo RunError (≤ 160), senza codici HTTP e con i segreti oscurati;
 * - `attrezziInCorso`: i nomi degli attrezzi partiti e non finiti (al più 4), tenuti da `consegnaEvento`, mai dagli eventi a ogni lettura;
 * - `ultimoEventoAlle`: l'ora dell'ultimo evento della sessione, in millisecondi, per «al lavoro, in silenzio» (lotto 1, `statoDaChiave`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const CAMPI_NUOVI = ['motivoAttesa', 'ultimoErrore', 'attrezziInCorso', 'ultimoEventoAlle'];
const T0 = Date.parse('2026-12-06T10:00:00.000Z');

async function scena(t, { domandeDeiFigli = false } = {}) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-galaxy-l2-'));
  const runs = [];
  let adesso = T0;
  const registry = createSessionRegistry({
    cartellaStore, clock: () => new Date(adesso),
    avviaSessioneFn(input) {
      runs.push(input);
      input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` });
      return new Promise(() => {});
    },
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'prova' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, domandeDeiFigli,
  });
  t.after(async () => {
    await registry.chiudi?.();
    try { await attendiScritture({ cartellaStore }); } catch { /* pulizia comunque */ }
    rimuoviCartellaDiProva(cartellaStore);
  });
  const riga = (id) => registry.elenca().find((r) => r.sessionId === id);
  /* la carta nasce dopo i controlli della politica (asincroni): si aspetta un attimo, come c2r7 */
  const chiedi = (indice, azione) => runs[indice].chiediApprovazioneFn(azione);
  const attimo = () => new Promise((ok) => setTimeout(ok, 15));
  const rispondi = async (id) => { const pendente = registry.domandaInAttesa(id); return registry.rispondiApprovazione(id, pendente.requestId, true); };
  return { registry, runs, riga, chiedi, attimo, rispondi, avanza: (ms) => { adesso += ms; }, ora: () => adesso };
}

test('GALAXY-ELENCO-01 un permesso di shell: attrezzo e cosa (≤ 80, una riga, segreti oscurati); risposto, il campo sparisce', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  assert.equal(s.riga(sessionId).motivoAttesa, undefined, 'senza attesa nessun motivo');
  const lungo = `npm run build && ${'x'.repeat(120)}\nsecondo rigo`;
  const risposta = s.chiedi(0, { tipo: 'shell', comando: lungo });
  await s.attimo();
  const m =s.riga(sessionId).motivoAttesa;
  assert.equal(m.tipo, 'permesso');
  assert.equal(m.attrezzo, 'shell', 'il nome dell\'attrezzo come lo conosce il nucleo: la parola a schermo la sceglie il client');
  assert.ok([...m.cosa].length <= 80, `cosa di ${[...m.cosa].length} caratteri`);
  assert.ok(m.cosa.startsWith('npm run build && x'), m.cosa);
  assert.ok(m.cosa.endsWith('…'), 'tagliata si vede');
  assert.ok(!m.cosa.includes('\n'), 'una riga sola');
  assert.equal(s.riga(sessionId).inAttesaApprovazione, true, 'il campo vecchio resta com\'era');
  assert.deepEqual(await s.rispondi(sessionId), { ok: true });
  await risposta;
  assert.equal(s.riga(sessionId).inAttesaApprovazione, false, 'premessa: risposto');
  assert.equal(s.riga(sessionId).motivoAttesa, undefined, 'risposto: niente motivo');
  /* il segreto non esce mai, nemmeno tagliato */
  const { sessionId: altra } = s.registry.avvia('task');
  s.chiedi(1, { tipo: 'shell', comando: 'curl -H "Authorization: Bearer sk-or-' + 'v1-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef" https://x' });
  await s.attimo();
  const mc = s.riga(altra).motivoAttesa;
  assert.ok(!mc.cosa.includes('0123456789abcdef'), mc.cosa);
  /* un'azione senza dato da mostrare: cosa null, mai una parola inventata */
  const { sessionId: terza } = s.registry.avvia('task');
  s.chiedi(2, { tipo: 'notes_create' });
  await s.attimo();
  assert.deepEqual(s.riga(terza).motivoAttesa, { tipo: 'permesso', attrezzo: 'notes_create', cosa: null });
});

test('GALAXY-ELENCO-02 una domanda: il testo della prima domanda, ≤ 120', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  s.runs[0].chiediDomandaFn([{ id: 'q', question: `Quale cartella uso? ${'parola '.repeat(40)}`, why: 'x', options: [{ label: 'A', description: 'a' }, { label: 'B', description: 'b' }] }], { toolCallId: 'c1', messaggi: [] });
  const m = s.riga(sessionId).motivoAttesa;
  assert.equal(m.tipo, 'domanda');
  assert.ok(m.testo.startsWith('Quale cartella uso?'), m.testo);
  assert.ok([...m.testo].length <= 120, `${[...m.testo].length}`);
  assert.equal(s.riga(sessionId).inAttesaDomanda, true);
});

test('GALAXY-ELENCO-03 RunError → ultimoErrore senza codici HTTP né segreti (≤ 160); Stop e pausa non sono errori; un giro nuovo lo toglie', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  s.runs[0].onEvento({ type: 'RunError', message: `Provider returned HTTP 429: rate limited (429). status code 503, key sk-or-v1-${'a'.repeat(64)} ${'dettaglio '.repeat(30)}` });
  const e = s.riga(sessionId).ultimoErrore;
  assert.equal(typeof e, 'string');
  assert.ok(e.startsWith('Provider returned'), e);
  assert.ok(!/\b(429|503)\b/u.test(e), `nessun codice HTTP: ${e}`);
  assert.ok(!e.includes('aaaaaaaaaaaaaaaa'), 'segreto oscurato');
  assert.ok([...e].length <= 160, `${[...e].length}`);
  assert.equal(s.riga(sessionId).ultimoEsito, 'errore', 'il campo vecchio resta com\'era');
  const { sessionId: ferma } = s.registry.avvia('task');
  s.runs[1].onEvento({ type: 'RunError', message: 'stopped', code: 'fermato' });
  assert.equal(s.riga(ferma).ultimoErrore, undefined, 'fermata dalla persona: non è un errore');
  const { sessionId: pausa } = s.registry.avvia('task');
  s.runs[2].onEvento({ type: 'RunError', message: 'paused', code: 'in-pausa' });
  assert.equal(s.riga(pausa).ultimoErrore, undefined, 'in pausa: non è un errore');
  s.runs[0].onEvento({ type: 'RunStarted', threadId: 'tx', runId: 'rx' });
  assert.equal(s.riga(sessionId).ultimoErrore, undefined, 'un giro nuovo: l\'errore di prima non è più l\'ultimo stato');
  const { sessionId: soloCodice } = s.registry.avvia('task');
  s.runs[3].onEvento({ type: 'RunError', message: 'HTTP 500' });
  assert.equal(s.riga(soloCodice).ultimoErrore, undefined, 'una frase fatta solo di un codice: niente, mai il codice');
  s.runs[3].onEvento({ type: 'RunStarted', threadId: 't2', runId: 'r2' });
  s.runs[3].onEvento({ type: 'RunError', message: '500 / 502' });
  assert.equal(s.riga(soloCodice).ultimoErrore, undefined, 'segni e numeri senza una parola: niente');
  /* un blocco di chiave privata tagliato, su più righe: si oscura PRIMA di mettere tutto su una riga */
  const corpo = 'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun';
  s.runs[3].onEvento({ type: 'RunStarted', threadId: 't3', runId: 'r3' });
  s.runs[3].onEvento({ type: 'RunError', message: `Upload failed: -----BEG${''}IN RSA PRIVATE KEY-----\n${corpo}\n${corpo.split('').reverse().join('')}\nthe rest` });
  const pem = s.riga(soloCodice).ultimoErrore;
  assert.ok(pem.startsWith('Upload failed') && !pem.includes('MIIEow') && !pem.includes('nug0tAff'), pem);
});

test('GALAXY-ELENCO-04 un attrezzo partito e non finito è «in corso»; al più 4 nomi diversi; finito il giro, nessuno', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  const ev = s.runs[0].onEvento;
  ev({ type: 'ToolCallStart', toolCallId: 'a', toolCallName: 'shell' });
  assert.deepEqual(s.riga(sessionId).attrezziInCorso, ['shell']);
  ev({ type: 'ToolCallArgs', toolCallId: 'a', delta: '{"command":"npm test"}' });
  ev({ type: 'ToolCallEnd', toolCallId: 'a' });
  assert.deepEqual(s.riga(sessionId).attrezziInCorso, ['shell'], 'la fine degli argomenti non è la fine dell\'attrezzo');
  ev({ type: 'ToolCallResult', toolCallId: 'a', content: 'ok' });
  assert.equal(s.riga(sessionId).attrezziInCorso, undefined, 'finito: il campo non c\'è (facoltativo, come discendentiAlLavoro)');
  for (const [id, nome] of [['b', 'leggi'], ['c', 'leggi'], ['d', 'shell'], ['e', 'cerca'], ['f', 'scrivi'], ['g', 'web_fetch']]) ev({ type: 'ToolCallStart', toolCallId: id, toolCallName: nome });
  assert.deepEqual(s.riga(sessionId).attrezziInCorso, ['leggi', 'shell', 'cerca', 'scrivi'], 'nomi diversi, in ordine di partenza, al più 4');
  ev({ type: 'ToolCallResult', toolCallId: 'b', content: 'ok' });
  assert.deepEqual(s.riga(sessionId).attrezziInCorso, ['leggi', 'shell', 'cerca', 'scrivi'], 'una seconda lettura è ancora in corso');
  ev({ type: 'RunFinished', threadId: 't', runId: 'r' });
  assert.equal(s.riga(sessionId).attrezziInCorso, undefined, 'finito il giro, nessuno in corso');
  ev({ type: 'ToolCallStart', toolCallId: 'h' });
  assert.equal(s.riga(sessionId).attrezziInCorso, undefined, 'un inizio senza nome non entra');
});

test('GALAXY-ELENCO-05 ultimoEventoAlle: l\'ora vera dell\'ultimo evento; il guardiano dei file e il rigioco dell\'attesa non la muovono', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  assert.equal(s.riga(sessionId).ultimoEventoAlle, T0, 'il RunStarted');
  s.avanza(30_000);
  s.runs[0].onEvento({ type: 'TextMessageContent', messageId: 'm', delta: 'ciao' });
  assert.equal(s.riga(sessionId).ultimoEventoAlle, T0 + 30_000);
  s.avanza(5_000);
  s.runs[0].onEvento({ type: 'ToolCallOutput', toolCallId: 'x', delta: 'riga di uscita' });
  assert.equal(s.riga(sessionId).ultimoEventoAlle, T0 + 35_000, 'l\'uscita di un comando è vita anche se non si scrive');
  s.avanza(60_000);
  s.runs[0].onEvento({ type: 'WorkspaceChanged', paths: ['a.txt'] });
  assert.equal(s.riga(sessionId).ultimoEventoAlle, T0 + 35_000, 'un file cambiato non è la sessione che parla');
});

test('GALAXY-ELENCO-06 una sessione ripristinata: niente attrezzi in corso, niente ora inventata, i campi vecchi uguali', async (t) => {
  const store = mkdtempSync(join(tmpdir(), 'talos-galaxy-l2-rip-'));
  t.after(() => rimuoviCartellaDiProva(store));
  const sessionId = 'cdcdcdcd-2222-4222-8222-cdcdcdcdcdcd';
  let sequenza = 0;
  const evento = (type, extra = {}) => ({ type, _sequenza: ++sequenza, ...extra });
  const righe = [
    { tipo: 'intestazione', schema: 1, sessionId, taskId: 'libero:galaxy', cartella: store, task: { consegna: 'g', consegnaCorta: 'g' }, comandoProva: null, forkDa: null,
      avviataAlle: '2026-12-06T09:00:00.000Z', modello: 'm', modelloPlanner: null, reasoning: 'medium', mobile: false, permessi: 'Full access', permessiPerAttrezzo: null,
      padreId: null, profonditaDelega: 0, provider: 'cloud', runtimeId: null, modelId: 'm', fallbackConsent: false, cartellaGiaScelta: true },
    evento('RunStarted', { threadId: sessionId, runId: 'r1', timestamp: Date.parse('2026-12-06T09:00:01.000Z') }),
    evento('ToolCallStart', { toolCallId: 'k1', toolCallName: 'shell' }),
  ];
  writeFileSync(join(store, `${sessionId}.jsonl`), righe.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8');
  const registro = createSessionRegistry({ cartellaStore: store, avviaSessioneFn: async () => ({ ok: true }), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k' });
  t.after(async () => { await registro.chiudi?.(); });
  await registro.ripristina();
  const riga = registro.elenca().find((r) => r.sessionId === sessionId);
  assert.ok(riga, 'premessa: ripristinata');
  assert.equal(riga.interrotta, true, 'premessa: il giro era aperto');
  assert.deepEqual(riga.attrezziInCorso ?? [], [], 'il processo è sparito: nessun attrezzo «in corso»');
  assert.equal(riga.ultimoEventoAlle, undefined, 'nessun istante in memoria: mai un\'ora inventata');
  assert.equal(riga.motivoAttesa, undefined);
  assert.equal(riga.ultimoErrore, undefined);
});

test('GALAXY-ELENCO-07 contratto: i campi nuovi vengono DOPO tutti i vecchi, i vecchi non cambiano, l\'ordine delle righe nemmeno', async (t) => {
  const s = await scena(t);
  const a = s.registry.avvia('task').sessionId;
  s.avanza(1000);
  const b = s.registry.avvia('task').sessionId;
  s.runs[0].onEvento({ type: 'ToolCallStart', toolCallId: 'z', toolCallName: 'shell' });
  s.runs[1].onEvento({ type: 'RunError', message: 'boom' });
  s.chiedi(0, { tipo: 'shell', comando: 'ls' });
  await s.attimo();
  const righe = s.registry.elenca();
  assert.deepEqual(righe.map((r) => r.sessionId), [b, a], 'dalla più recente, come prima');
  for (const r of righe) {
    const chiavi = Object.keys(r);
    const ultimaVecchia = chiavi.indexOf('giriFermati');
    assert.ok(ultimaVecchia > 0, 'premessa: giriFermati è l\'ultimo campo di oggi');
    for (const c of CAMPI_NUOVI) if (c in r) assert.ok(chiavi.indexOf(c) > ultimaVecchia, `${c} dopo i campi di oggi`);
    assert.deepEqual(chiavi.slice(ultimaVecchia + 1).filter((c) => !CAMPI_NUOVI.includes(c)), ['discendenti'], 'one more field only, and after the old ones: the usage of the sub-agents (0.2.10)');
  }
  const ra = righe.find((r) => r.sessionId === a);
  assert.deepEqual([ra.inAttesaApprovazione, ra.conclusa, ra.ultimoEsito], [true, false, null]);
  assert.deepEqual(ra.attrezziInCorso, ['shell']);
  assert.ok(Object.isFrozen(ra.attrezziInCorso) && Object.isFrozen(ra.motivoAttesa), 'la riga si ricorda fra due letture: chi la legge non la può sporcare');
  const dopo = s.registry.elenca().find((r) => r.sessionId === a);
  assert.equal(dopo.attrezziInCorso, ra.attrezziInCorso, 'senza eventi nuovi la seconda lettura non rifà i campi');
  assert.equal(righe.find((r) => r.sessionId === b).ultimoErrore, 'boom');
});

test('GALAXY-ELENCO-08 GET /api/v1/galaxy/storia?minuti=60: i cambi di stato dell\'ultima ora, solo quando si chiede', async (t) => {
  const s = await scena(t);
  /* interruttore galaxyV2 acceso a mano (di serie è spento: GALAXY-ELENCO-13) */
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: s.registry, galaxyV2AccesoFn: () => true });
  const chiama = creaChiamataInterna({ httpApp, porta: 4981 });
  const vecchia = s.registry.avvia('task').sessionId;
  s.runs[0].onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' });
  const lunga = s.registry.avvia('task').sessionId; // runs[1]: al lavoro da prima della finestra, e lo è ancora
  s.avanza(20 * 60_000);
  const daPrima = s.registry.avvia('task').sessionId; // runs[2]: al lavoro da prima della finestra, finisce dentro
  s.avanza(70 * 60_000);
  s.runs[1].onEvento({ type: 'TextMessageContent', messageId: 'm', delta: 'scrive ancora' });
  const viva = s.registry.avvia('task').sessionId; // runs[3]
  s.avanza(60_000);
  const attesa = s.chiedi(3, { tipo: 'shell', comando: 'npm test' });
  await s.attimo();
  s.avanza(60_000);
  assert.deepEqual(await s.rispondi(viva), { ok: true });
  await attesa;
  s.avanza(60_000);
  s.runs[3].onEvento({ type: 'RunError', message: 'boom' });
  s.runs[2].onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' });
  const { stato: statoOk, dati } = await chiama({ metodo: 'GET', percorso: '/api/v1/galaxy/storia?minuti=60' });
  assert.equal(statoOk, 200);
  assert.equal(dati.minuti, 60);
  assert.equal(dati.a - dati.da, 60 * 60_000);
  const perId = new Map(dati.sessioni.map((x) => [x.sessionId, x]));
  assert.ok(!perId.has(vecchia), 'finita da più di un\'ora: niente cambi nell\'ora');
  assert.ok(!perId.has(lunga), 'al lavoro da prima, senza cambi dentro la finestra: non c\'è (lo stato di adesso lo dà l\'elenco)');
  assert.deepEqual(perId.get(daPrima), { sessionId: daPrima, prima: 'lavoro', cambi: [{ alle: s.ora(), stato: 'finita' }] }, 'lo stato di prima della finestra e il cambio dentro');
  const v = perId.get(viva);
  assert.ok(v, 'la sessione viva c\'è');
  assert.equal(v.prima, null, 'nata dentro l\'ora: nessuno stato prima');
  const stati = v.cambi.map((c) => c.stato);
  assert.equal(stati[0], 'lavoro');
  assert.ok(stati.includes('serve'), JSON.stringify(stati));
  assert.equal(stati.at(-1), 'errore');
  for (let i = 1; i < v.cambi.length; i += 1) assert.ok(v.cambi[i].alle >= v.cambi[i - 1].alle, 'in ordine di tempo');
  for (const q of ['?minuti=0', '?minuti=61', '?minuti=abc', '?minuti=60&x=1', '?minuti=60&minuti=30']) {
    const r = await chiama({ metodo: 'GET', percorso: `/api/v1/galaxy/storia${q}` }).catch((e) => e);
    assert.equal(r?.stato, 400, `${q} → ${r?.stato} ${r?.code}`);
  }
  const senza = await chiama({ metodo: 'GET', percorso: '/api/v1/galaxy/storia' });
  assert.equal(senza.dati.minuti, 60, 'di serie un\'ora');
  assert.ok(!('storia' in s.registry.elenca()[0]), 'l\'elenco non la calcola');
});

test('GALAXY-ELENCO-09 il modulo da solo: piano e MCP, la precedenza, una carta = un oggetto, la storia di una sessione ripristinata', async () => {
  const { motivoAttesaDellaVoce, minutiDellaStoria, storiaGalaxy, aggiornaCampiGalaxy, campiGalaxyDellaRiga } = await import('../src/galaxy-campi-elenco.mjs');
  /* la riga ricordata: si rifà quando passa un evento o cambia una carta in attesa (anche senza evento, come una carta ripristinata) */
  assert.deepEqual(campiGalaxyDellaRiga(undefined), {});
  const r = { eventi: [] };
  const vuota = campiGalaxyDellaRiga(r);
  assert.ok(Object.isFrozen(vuota) && Object.keys(vuota).length === 0);
  assert.equal(campiGalaxyDellaRiga(r), vuota, 'niente di nuovo: lo stesso oggetto');
  aggiornaCampiGalaxy(r, { type: 'TextMessageContent' }, { effimero: false, adessoMs: () => 7 });
  assert.deepEqual(campiGalaxyDellaRiga(r), { ultimoEventoAlle: 7 }, 'un evento: si rifà');
  for (const [campo, atteso] of [['elicitazionePendente', 'mcp'], ['pianoPendente', 'piano'], ['domandaPendente', 'domanda'], ['approvazionePendente', 'permesso']]) {
    r[campo] = { questions: [{ question: 'q' }], azione: { tipo: 'shell' } };
    assert.equal(campiGalaxyDellaRiga(r).motivoAttesa?.tipo, atteso, `${campo} cambiata senza evento`);
  }
  const v = { galaxyUltimoEventoMs: 5 };
  aggiornaCampiGalaxy(v, { type: 'ApprovalRequested', rigiocoAttesa: true }, { effimero: true, adessoMs: () => 9 });
  aggiornaCampiGalaxy(v, { type: 'CUSTOM', name: 'attesa-approvazione-silenzio' }, { effimero: true, adessoMs: () => 9 });
  assert.equal(v.galaxyUltimoEventoMs, 5, 'il rigioco della carta che aspetta non è la sessione che parla');
  aggiornaCampiGalaxy(v, { type: 'RunError', message: 'boom' }, { effimero: true, adessoMs: () => 9 });
  assert.equal(v.galaxyUltimoErrore, undefined, 'un avviso effimero (chat tenuta da un altro TALOS) non è un errore della sessione');
  assert.deepEqual(motivoAttesaDellaVoce({ pianoPendente: { requestId: 'p' } }), { tipo: 'piano' });
  assert.deepEqual(motivoAttesaDellaVoce({ elicitazionePendente: { requestId: 'e' } }), { tipo: 'mcp' });
  assert.equal(motivoAttesaDellaVoce({}), null);
  const carta = { azione: { tipo: 'shell', comando: 'ls' } };
  const voce = { approvazionePendente: carta, domandaPendente: { questions: [{ question: 'x' }] }, pianoPendente: {}, elicitazionePendente: {} };
  assert.equal(motivoAttesaDellaVoce(voce).tipo, 'permesso', 'il permesso prima di tutto, come le bandierine');
  assert.equal(motivoAttesaDellaVoce(voce), motivoAttesaDellaVoce(voce), 'la stessa carta dà lo stesso oggetto: si taglia e si oscura una volta');
  assert.equal(motivoAttesaDellaVoce({ domandaPendente: { questions: [{ question: 'x' }] }, pianoPendente: {} }).tipo, 'domanda');
  assert.equal(motivoAttesaDellaVoce({ pianoPendente: {}, elicitazionePendente: {} }).tipo, 'piano');
  for (const [q, atteso] of [['', 60], ['?minuti=1', 1], ['?minuti=60', 60], ['?minuti=05', null], ['?minuti=-1', null], ['?minuti=1.5', null]]) {
    let n = null;
    try { n = minutiDellaStoria(new URL(`http://x/api/v1/galaxy/storia${q}`)); } catch (e) { assert.equal(e.code, 'QUERY_INVALID'); }
    assert.equal(n, atteso, q);
  }
  const adesso = Date.parse('2026-12-06T10:00:00.000Z');
  const ripristinata = { fineGiroAlle: new Date(adesso - 10 * 60_000).toISOString(), eventi: [
    { type: 'RunStarted', timestamp: adesso - 80 * 60_000, _sequenza: 1 }, { type: 'TextMessageEnd', _sequenza: 2 },
    { type: 'RunError', code: 'in-pausa', timestamp: adesso - 10 * 60_000, _sequenza: 3 },
  ] };
  assert.deepEqual(storiaGalaxy([['r', ripristinata]], { adesso, minuti: 60 }).sessioni, [{ sessionId: 'r', prima: 'lavoro', cambi: [{ alle: adesso - 10 * 60_000, stato: 'pausa' }] }],
    'senza ore in memoria vale la fine del giro scritta sul disco');
  const fermata = { galaxyUltimoEventoMs: adesso - 5_000, eventi: [{ type: 'RunStarted', timestamp: adesso - 9_000 }, { type: 'RunError', code: 'fermato', timestamp: adesso - 5_000 }] };
  assert.deepEqual(storiaGalaxy([['f', fermata]], { adesso, minuti: 1 }).sessioni[0].cambi.map((c) => c.stato), ['lavoro', 'fermata']);
  const futura = { galaxyUltimoEventoMs: adesso, eventi: [{ type: 'RunStarted', timestamp: adesso + 60_000 }] };
  assert.deepEqual(storiaGalaxy([['z', futura]], { adesso, minuti: 1 }).sessioni, [], 'un\'ora dopo adesso non è storia');
});

test('GALAXY-ELENCO-10 S12: il segreto si oscura PRIMA del taglio; a cavallo dei tetti 80 e 160, dentro una parola lunga, non ne esce nemmeno un pezzo', async () => {
  const { motivoAttesaDellaVoce, aggiornaCampiGalaxy, campiGalaxyDellaRiga, TETTI_GALAXY } = await import('../src/galaxy-campi-elenco.mjs');
  assert.deepEqual([TETTI_GALAXY.cosa, TETTI_GALAXY.errore], [80, 160], 'premessa: i tetti della forma');
  const chiave = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'; // la forma di un token GitHub, finta
  const pezzo = /ghp_|A1b2C3|Q7r8/u;
  let cosaAlTaglio = 0; let erroreAlTaglio = 0;
  /* la parola lunga (niente spazi) spinge il token a cavallo del tetto: il taglio è secco, dentro il token */
  for (let n = 30; n <= 90; n += 1) {
    const cmd = `curl https://h.example/${'z'.repeat(n)}?t=${chiave}&x=1`;
    const m = motivoAttesaDellaVoce({ approvazionePendente: { azione: { tipo: 'shell', comando: cmd } } });
    const cosa = String(m?.cosa);
    assert.ok([...cosa].length <= TETTI_GALAXY.cosa, `n=${n}: ${[...cosa].length} grafemi`);
    assert.ok(!pezzo.test(cosa), `n=${n}: un pezzo del segreto in motivoAttesa.cosa: ${JSON.stringify(cosa.slice(-30))}`);
    if (cmd.indexOf('ghp_') < TETTI_GALAXY.cosa && cmd.indexOf('ghp_') + chiave.length > TETTI_GALAXY.cosa) cosaAlTaglio += 1;
  }
  for (let n = 90; n <= 170; n += 1) {
    const messaggio = `Failed https://h.example/${'z'.repeat(n)}?t=${chiave}&x=1`;
    const voce = { eventi: [] };
    aggiornaCampiGalaxy(voce, { type: 'RunError', message: messaggio }, { effimero: false, adessoMs: () => 1 });
    const errore = String(campiGalaxyDellaRiga(voce).ultimoErrore);
    assert.ok([...errore].length <= TETTI_GALAXY.errore, `n=${n}: ${[...errore].length} grafemi`);
    assert.ok(!pezzo.test(errore), `n=${n}: un pezzo del segreto in ultimoErrore: ${JSON.stringify(errore.slice(-30))}`);
    if (messaggio.indexOf('ghp_') < TETTI_GALAXY.errore && messaggio.indexOf('ghp_') + chiave.length > TETTI_GALAXY.errore) erroreAlTaglio += 1;
  }
  assert.ok(cosaAlTaglio >= 10 && erroreAlTaglio >= 10, `premessa: il token cade sul taglio in ${cosaAlTaglio} e ${erroreAlTaglio} casi`);
});

/* Giro 3 (revisione GIALLA del giro 2, difetto 1): `motivoAttesa.testo` lo leggono telefono e CLI; il segreto della domanda si oscura */
test('GALAXY-ELENCO-11 la domanda: un token nel testo della prima domanda esce «[redacted]», anche tagliata a 120', async () => {
  const { motivoAttesaDellaVoce, TETTI_GALAXY } = await import('../src/galaxy-campi-elenco.mjs');
  const chiave = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'; // la forma di un token GitHub, finta
  const pezzo = /ghp_|A1b2C3|Q7r8/u;
  const corta = motivoAttesaDellaVoce({ domandaPendente: { questions: [{ question: `Can I push with ${chiave}?` }] } });
  assert.equal(corta.testo, 'Can I push with [redacted]?');
  for (let n = 60; n <= 130; n += 1) {
    const m = motivoAttesaDellaVoce({ domandaPendente: { questions: [{ question: `Push ${'w'.repeat(n)} ${chiave} now` }] } });
    assert.ok([...m.testo].length <= TETTI_GALAXY.domanda, `n=${n}`);
    assert.ok(!pezzo.test(m.testo), `n=${n}: un pezzo del segreto nella domanda: ${JSON.stringify(m.testo.slice(-30))}`);
  }
  const daHeader = motivoAttesaDellaVoce({ domandaPendente: { questions: [{ header: `token ${chiave}` }] } });
  assert.equal(daHeader.testo, 'token [redacted]', 'anche quando la domanda viene dall\'intestazione');
});

/* Giro 3 (difetti 2 e 3): «Authorization: Bearer» + a capo + token. La forma bearer vuole spazio o tab: sul testo grezzo non scatta, e il
   taglio poi mette tutto su una riga. `corto()` stringe gli spazi e oscura ANCHE dopo; il passaggio sul grezzo resta (un blocco PEM
   tagliato finisce le sue righe all'a capo: stretto prima, il corpo resterebbe). In `ultimoErrore` lo tiene il `corto` finale di fraseErrore. */
test('GALAXY-ELENCO-12 a capo dentro un segreto: oscurato in motivoAttesa.cosa e in ultimoErrore; il corpo di un PEM tagliato mai', async () => {
  const { motivoAttesaDellaVoce, aggiornaCampiGalaxy, campiGalaxyDellaRiga } = await import('../src/galaxy-campi-elenco.mjs');
  const tok = 'eyJhbGciOiJIUzI1NiJ9abc1234567890defXYZ'; // forma finta, 39 caratteri con cifre
  const casi = [
    ['bearer a capo', `curl -H "Authorization: Bearer\n${tok}" https://h.example/v1`],
    ['bearer a capo e rientro', `curl -H "Authorization: Bearer\n    ${tok}"`],
    ['bearer CRLF', `curl -H "authorization: bearer\r\n${tok}" https://h.example/v1`],
    ['bearer spazio', `curl -H "Authorization: Bearer ${tok}" https://h.example/v1`],
    ['x-api-key a capo', `curl -H "x-api-key:\n${tok}" https://h.example/v1`],
  ];
  for (const [nome, cmd] of casi) {
    const m = motivoAttesaDellaVoce({ approvazionePendente: { azione: { tipo: 'shell', comando: cmd } } });
    assert.ok(!m.cosa.includes(tok.slice(0, 12)), `${nome}: il token in motivoAttesa.cosa: ${JSON.stringify(m.cosa)}`);
    assert.ok(m.cosa.includes('[redacted]'), `${nome}: ${JSON.stringify(m.cosa)}`);
    const voce = { eventi: [] };
    aggiornaCampiGalaxy(voce, { type: 'RunError', message: `Request failed: ${cmd}` }, { effimero: false, adessoMs: () => 1 });
    const e = campiGalaxyDellaRiga(voce).ultimoErrore;
    assert.ok(e.startsWith('Request failed') && !e.includes(tok.slice(0, 12)), `${nome}: il token in ultimoErrore: ${JSON.stringify(e)}`);
  }
  const corpo = 'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun';
  const pem = motivoAttesaDellaVoce({ approvazionePendente: { azione: { tipo: 'shell', comando: `echo "-----BEG${''}IN RSA PRIVATE KEY-----\n${corpo}\n" > k` } } });
  assert.ok(!pem.cosa.includes('MIIEow'), `il corpo del blocco tagliato in motivoAttesa.cosa: ${JSON.stringify(pem.cosa)}`);
});

/* Giro 3 (giudice v3252): l'interruttore `galaxyV2`. Decisione dell'owner del 18/12 13:23: ACCESO di serie nella 0.2.9. Spento a mano, la
   rotta della storia non c'è (404 come una rotta inventata, a ogni domanda); i campi facoltativi dell'elenco restano (solo in aggiunta, 0,02 ms). */
test('GALAXY-ELENCO-13 interruttore galaxyV2 acceso di serie: /api/v1/galaxy/storia risponde; spento risponde 404; l\'elenco tiene i campi', async (t) => {
  const s = await scena(t);
  const { sessionId } = s.registry.avvia('task');
  s.runs[0].onEvento({ type: 'RunError', message: 'boom' });
  assert.equal(s.riga(sessionId).ultimoErrore, 'boom', 'spento, l\'elenco dà lo stesso i campi facoltativi');
  const chiamaCon = (opzioni) => creaChiamataInterna({
    httpApp: createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: s.registry, ...opzioni }), porta: 4982,
  });
  for (const [nome, opzioni] of [['spento', { galaxyV2AccesoFn: () => false }], ['non il vero true', { galaxyV2AccesoFn: () => 'true' }]]) {
    for (const q of ['?minuti=60', '', '?minuti=0']) {
      const r = await chiamaCon(opzioni)({ metodo: 'GET', percorso: `/api/v1/galaxy/storia${q}` }).catch((e) => e);
      assert.equal(r?.stato, 404, `${nome} ${q}: ${r?.stato} ${r?.code}`);
      assert.equal(r?.code, 'NOT_FOUND', `${nome} ${q}`);
    }
  }
  for (const [nome, opzioni] of [['di serie', {}], ['acceso', { galaxyV2AccesoFn: () => true }]]) {
    const acceso = await chiamaCon(opzioni)({ metodo: 'GET', percorso: '/api/v1/galaxy/storia?minuti=60' });
    assert.equal(acceso.stato, 200, nome);
    assert.deepEqual(acceso.dati.sessioni.map((x) => x.sessionId), [sessionId], `${nome}: la storia dell'ora`);
  }
  const { GALAXY_V2_ACCESO } = await import('../src/galaxy-campi-elenco.mjs');
  assert.equal(GALAXY_V2_ACCESO, true, 'la costante dell\'interruttore: di serie acceso (owner 18/12 13:23)');
});
