/*
 * Riga 316, lotto N1d: modificare e riordinare i messaggi in attesa, visto dal registro col nucleo finto pilotato a mano e l'orologio finto.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { FRASI_SOLO_IMMAGINE, TETTI_BOLLA } from '../src/bolla-della-persona.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { DURATA_DEL_FERMO_MS, testoConLaFraseNuova } from '../src/session-registry-modifica-coda.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const unGiro = () => new Promise((r) => { setImmediate(r); });
const giriAVuoto = async (n = 12) => { for (let i = 0; i < n; i += 1) await unGiro(); };
const MESSAGGI = [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }];
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: MESSAGGI } };
const DISCO_IN_MEMORIA = { registraRigaFn: () => Promise.resolve(), registraRigaSyncFn: () => {} };

function banco(t, { cartellaStore = null, opzioni = DISCO_IN_MEMORIA } = {}) {
  const store = cartellaStore ?? cartellaDiProva('coda316d-store-');
  const progetto = cartellaDiProva('coda316d-progetto-');
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r' }); concludi(esito); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    ...opzioni,
  });
  t.after(() => { rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  return { store, registro, giri, righe: (id) => readFileSync(join(store, `${id}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) };
}

/** Una sessione viva con un manico solo: `apri('testo')`, `leggi()` fra i passi, `allaFine()` all'ultimo sguardo del nucleo. */
async function sessione(t, { opzioni, orologio = false } = {}) {
  if (orologio) t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const b = banco(t, { opzioni });
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  await unGiro();
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  const stato = () => b.registro.statoCoda(sessionId);
  const voce = (testo) => stato().voci.find((v) => v.testo === testo);
  const chiedi = (id, azione, extra = {}) => b.registro.modificaCoda(sessionId, { id, azione, revisione: stato().revisione, ...extra });
  const testo = (letto) => (letto === null ? null : typeof letto.testo === 'string' ? letto.testo : typeof letto === 'string' ? letto : JSON.stringify(letto));
  return { ...b, sessionId, eventi, stato, voce, chiedi,
    accoda: (...testi) => testi.map((uno) => b.registro.accodaMessaggio(sessionId, uno).coda.voci.at(-1).id),
    testi: () => stato().voci.map((v) => v.testo),
    leggi: (n = 0) => testo(b.giri[n].input.codaMessaggiFn({ traIPassi: true })),
    allaFine: (n = 0) => testo(b.giri[n].input.codaMessaggiFn()),
    async apri(id) { const esito = await chiedi(id, 'apri'); assert.equal(esito.ok, true, JSON.stringify(esito)); return esito.segno; },
    async concludi(tipo = 'RunFinished', esito = FINITO, n = 0) { b.giri[n].concludi(tipo, esito); await giriAVuoto(); } };
}
const rifiutata = (esito, reason) => { assert.equal(typeof esito.erroreAvvio, 'string', `atteso ${reason}, avuto ${JSON.stringify(esito)}`); assert.equal(esito.reason, reason); };

test('N1D-01 — la voce aperta non si legge, né fra i passi né alla fine; le altre passano; annullata torna col testo di prima', async (t) => {
  const s = await sessione(t);
  const [prima, seconda] = s.accoda('prima', 'seconda');
  const revisione = s.stato().revisione;
  const segno = await s.apri(prima);
  assert.ok(s.stato().revisione > revisione, 'la coda che si vede è cambiata');
  assert.deepEqual(s.stato().voci.map((v) => v.inModifica), [true, undefined]);
  assert.equal('inModifica' in s.stato().voci[1], false, 'il campo c’è solo quando è vero');
  assert.equal(s.leggi(), 'seconda');
  assert.equal(s.leggi(), null);
  assert.equal(s.allaFine(), null, 'da sola non apre un giro vuoto');
  assert.deepEqual(s.testi(), ['prima']);
  const esito = await s.chiedi(prima, 'annulla', { segno });
  assert.equal('inModifica' in esito.coda.voci[0], false);
  assert.equal(s.allaFine(), 'prima');
  assert.ok(seconda);
});

test('N1D-02 — salva: il testo nuovo è già sul disco quando risponde, e arriva al modello', async (t) => {
  const s = await sessione(t, { opzioni: {} });
  const [id] = s.accoda('una virgola sbagliata');
  const segno = await s.apri(id);
  const prima = s.stato().revisione;
  const esito = await s.chiedi(id, 'salva', { segno, testo: 'corretta' });
  assert.equal(esito.ok, true);
  const riga = s.righe(s.sessionId).filter((r) => r.tipo === 'coda').at(-1);
  assert.deepEqual(riga.voci.map((v) => [v.id, v.testo]), [[id, 'corretta']]);
  assert.ok(riga.revisione > prima && riga.revisione < esito.coda.revisione, 'sul disco va prima di liberare la voce: la liberazione è un cambio in più');
  assert.equal(JSON.stringify(riga).includes('modifica'), false, 'il fermo sta solo in memoria');
  assert.equal(s.leggi(), 'corretta');
  const letto = s.eventi.find((e) => e.type === 'QueuedMessageDelivered');
  assert.equal(letto.testo, 'corretta');
  assert.ok(Number.isFinite(letto.timestamp), 'l’ora in cui è stato letto');
});

test('N1D-03 — salva con gli allegati: la pagina manda solo la frase, il modello riceve frase nuova e allegati, tutto il resto resta', async (t) => {
  const s = await sessione(t);
  const coda = '\n\nFile allegati:\n- note.txt\n\n--- note.txt (C:/x/note.txt) ---\nIL CONTENUTO DEL FILE';
  const bolla = { testo: 'guarda questo', allegati: [{ nome: 'note.txt', percorso: 'C:/x/note.txt' }] };
  const accodata = s.registro.accodaMessaggio(s.sessionId, `guarda questo${coda}`, [], { bolla, allegaSeTroppoGrande: true, dispositivoDelGiro: 'disp-1' });
  assert.equal(accodata.ok, true);
  const prima = s.stato().voci[0];
  assert.equal(prima.bolla.allegati.length, 1, 'premessa');
  const segno = await s.apri(prima.id);
  const esito = await s.chiedi(prima.id, 'salva', { segno, testo: 'guarda SOLO la fine' });
  const dopo = esito.coda.voci[0];
  assert.deepEqual(dopo.bolla, { ...prima.bolla, testo: 'guarda SOLO la fine' });
  assert.equal(s.leggi(), `guarda SOLO la fine${coda}`);
  const letto = s.eventi.find((e) => e.type === 'QueuedMessageDelivered');
  assert.deepEqual(letto.bolla, dopo.bolla);
});

test('N1D-04 — la frase nuova si ricompone in ogni forma: spazi, solo allegati, sole immagini, niente', () => {
  const bolla = { testo: ' ciao ', allegati: [{ nome: 'a' }] };
  const coda = '\n\nAllegati:\n- a';
  assert.equal(testoConLaFraseNuova({ testo: ` ciao ${coda}`, bolla, immagini: [] }, 'nuova'), `nuova ${coda}`);
  assert.equal(testoConLaFraseNuova({ testo: 'Allegati:\n- a', bolla: { testo: '', allegati: [{ nome: 'a' }] }, immagini: [] }, 'nuova'), 'nuova\n\nAllegati:\n- a');
  assert.equal(testoConLaFraseNuova({ testo: `ciao${coda}`, bolla: { testo: 'ciao', allegati: [{}] }, immagini: [] }, ''), coda, 'tolta la frase, restano gli allegati');
  assert.equal(testoConLaFraseNuova({ testo: 'solo testo', bolla: null, immagini: [] }, '  '), null);
  assert.equal(testoConLaFraseNuova({ testo: 'guarda', bolla: null, immagini: [{}] }, '', 'it'), FRASI_SOLO_IMMAGINE[0]);
  assert.equal(testoConLaFraseNuova({ testo: FRASI_SOLO_IMMAGINE[1], bolla: { testo: '', allegati: [{ nome: 'f.png' }] }, immagini: [{}] }, 'cosa vedi?'), 'cosa vedi?');
});

test('N1D-05 — vuota o troppo lunga: rifiuto, la voce resta com’era', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('resto io');
  const segno = await s.apri(id);
  rifiutata(await s.chiedi(id, 'salva', { segno, testo: '   ' }), 'queue-message-empty');
  rifiutata(await s.chiedi(id, 'salva', { segno }), 'queue-message-empty');
  assert.deepEqual([s.testi(), s.stato().voci[0].inModifica], [['resto io'], true]);
  const enorme = 'x'.repeat(TETTI_BOLLA.testo + 5);
  const lunga = s.registro.accodaMessaggio(s.sessionId, enorme, [], { bolla: { testo: enorme, allegati: [] } }).coda.voci.at(-1);
  rifiutata(await s.chiedi(lunga.id, 'apri'), 'queue-message-too-long-to-edit');
  assert.equal(s.stato().voci[1].inModifica, undefined);
});

test('N1D-06 — due finestre: vince chi ha aperto, l’altra ha un rifiuto chiaro; il segno vale più della revisione', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('contesa');
  const vecchia = s.stato().revisione;
  const segno = await s.apri(id);
  for (const azione of ['apri', 'rinnova', 'annulla', 'salva']) {
    rifiutata(await s.chiedi(id, azione, { testo: 'mia' }), 'queue-message-edited-elsewhere');
    rifiutata(await s.chiedi(id, azione, { testo: 'mia', segno: 'inventato' }), 'queue-message-edited-elsewhere');
  }
  assert.deepEqual([s.testi(), s.stato().voci[0].inModifica], [['contesa'], true]);
  s.accoda('arrivata intanto');
  assert.equal((await s.chiedi(id, 'salva', { segno, testo: 'la prima finestra', revisione: vecchia })).ok, true);
  assert.deepEqual(s.testi(), ['la prima finestra', 'arrivata intanto']);
});

test('N1D-07 — revisione vecchia: rifiuto con la coda di adesso dentro, e niente cambia', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('uno');
  const vecchia = s.stato().revisione;
  s.accoda('due');
  for (const azione of ['apri', 'rinnova', 'salva']) {
    const esito = await s.chiedi(id, azione, { revisione: vecchia, testo: 'x' });
    rifiutata(esito, 'queue-changed');
    const { ok, ...adesso } = s.stato();
    assert.equal(ok, true);
    assert.deepEqual(esito.coda, adesso);
  }
  assert.deepEqual(s.testi(), ['uno', 'due']);
  assert.equal(s.stato().voci.some((v) => v.inModifica), false);
});

test('N1D-08 — il fermo scade dopo 60 secondi; rinnovarlo riparte da capo; scaduto si annuncia e la voce si legge col testo vecchio', async (t) => {
  const s = await sessione(t, { orologio: true });
  assert.equal(DURATA_DEL_FERMO_MS, 60_000);
  const [id] = s.accoda('dimenticata aperta');
  const segno = await s.apri(id);
  t.mock.timers.tick(59_999);
  assert.equal(s.leggi(), null);
  const rinnovo = await s.chiedi(id, 'rinnova', { segno });
  assert.equal(rinnovo.ok, true);
  t.mock.timers.tick(59_999);
  assert.equal(s.leggi(), null, 'rinnovata: vale altri 60 secondi');
  const annunci = s.eventi.length;
  t.mock.timers.tick(1);
  const ultimo = s.eventi.slice(annunci).filter((e) => e.name === 'talos.coda').at(-1);
  assert.deepEqual(ultimo?.value.voci.map((v) => ['inModifica' in v, v.testo]), [[false, 'dimenticata aperta']]);
  assert.equal(s.leggi(), 'dimenticata aperta');
});

test('N1D-09 — scaduto ma la voce aspetta ancora: il segno vecchio la riprende; se l’ha presa un’altra finestra no; se è stata letta non c’è più', async (t) => {
  const s = await sessione(t, { orologio: true });
  const [id] = s.accoda('lenta');
  const segno = await s.apri(id);
  t.mock.timers.tick(DURATA_DEL_FERMO_MS);
  const ripresa = await s.chiedi(id, 'rinnova', { segno, revisione: 1 });
  assert.deepEqual([ripresa.ok, ripresa.coda?.voci[0].inModifica], [true, true]);
  t.mock.timers.tick(DURATA_DEL_FERMO_MS);
  assert.equal((await s.chiedi(id, 'salva', { segno, testo: 'salvata tardi', revisione: 1 })).ok, true);
  assert.deepEqual(s.testi(), ['salvata tardi']);

  const terzo = await s.apri(id);
  t.mock.timers.tick(DURATA_DEL_FERMO_MS);
  const altra = await s.apri(id);
  rifiutata(await s.chiedi(id, 'salva', { segno: terzo, testo: 'no' }), 'queue-message-edited-elsewhere');
  t.mock.timers.tick(DURATA_DEL_FERMO_MS);
  assert.equal(s.leggi(), 'salvata tardi');
  rifiutata(await s.chiedi(id, 'salva', { segno: altra, testo: 'troppo tardi' }), 'queue-message-gone');
});

test('N1D-10 — il giro finisce con la sola voce aperta: nessun giro vuoto; salvata, parte da sé col testo nuovo', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('vecchia');
  const segno = await s.apri(id);
  assert.equal(s.allaFine(), null);
  await s.concludi();
  assert.equal(s.giri.length, 1, 'nessun giro vuoto');
  assert.deepEqual([s.testi(), s.stato().inPausa], [['vecchia'], false]);
  assert.equal((await s.chiedi(id, 'salva', { segno, testo: 'nuova' })).ok, true);
  await giriAVuoto();
  assert.equal(s.giri.length, 2);
  assert.match(JSON.stringify(s.giri[1].input.task), /nuova/u);
  assert.deepEqual(s.testi(), []);
});

test('N1D-11 — scade a sessione ferma: parte da sé col testo vecchio, una volta sola', async (t) => {
  const s = await sessione(t, { orologio: true });
  const [id] = s.accoda('chiusa la finestra');
  await s.apri(id);
  await s.concludi();
  assert.equal(s.giri.length, 1);
  t.mock.timers.tick(DURATA_DEL_FERMO_MS);
  await giriAVuoto();
  assert.equal(s.giri.length, 2);
  assert.match(JSON.stringify(s.giri[1].input.task), /chiusa la finestra/u);
  t.mock.timers.tick(DURATA_DEL_FERMO_MS * 3);
  await giriAVuoto();
  assert.equal(s.giri.length, 2);
});

test('N1D-12 — liberata dopo l’ultimo sguardo del nucleo ma prima che il giro si chiuda: parte appena è chiuso', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('al limite');
  const segno = await s.apri(id);
  assert.equal(s.allaFine(), null, 'l’ultimo sguardo non la trova');
  await s.chiedi(id, 'annulla', { segno });
  await s.concludi();
  assert.equal(s.giri.length, 2);
  assert.match(JSON.stringify(s.giri[1].input.task), /al limite/u);
});

test('N1D-13 — Stop vince: la voce liberata dopo uno Stop, o dopo un giro finito male, resta alla persona', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('non partire');
  const segno = await s.apri(id);
  s.registro.ferma(s.sessionId);
  await s.concludi('RunFinished', { ok: false, esito: { detto: '', comeFinita: 'fermato', messaggiFinali: [{ role: 'user', content: 'c' }] } });
  assert.equal((await s.chiedi(id, 'salva', { segno, testo: 'cambiata' })).ok, true);
  await giriAVuoto();
  assert.deepEqual([s.giri.length, s.testi(), s.stato().inPausa], [1, ['cambiata'], true]);

  const male = await sessione(t);
  const [altra] = male.accoda('neanche io');
  const suo = await male.apri(altra);
  await male.chiedi(altra, 'annulla', { segno: suo });
  await male.concludi('RunError', { ok: false, erroreAvvio: 'rotto' });
  assert.deepEqual([male.giri.length, male.testi()], [1, ['neanche io']]);
});

test('N1D-14 — «Invia ora» consegna la scelta e le altre, mai quella aperta; sulla voce aperta è un rifiuto chiaro', async (t) => {
  const s = await sessione(t);
  const [aperta, scelta] = s.accoda('aperta', 'scelta', 'terza');
  const segno = await s.apri(aperta);
  rifiutata(await s.registro.inviaDallaCoda(s.sessionId, aperta), 'queue-message-in-edit');
  assert.equal((await s.registro.inviaDallaCoda(s.sessionId, scelta)).ok, true);
  assert.deepEqual([s.leggi(), s.leggi(), s.leggi()], ['scelta', 'terza', null]);
  assert.deepEqual(s.testi(), ['aperta']);
  await s.concludi();
  rifiutata(await s.registro.inviaDallaCoda(s.sessionId, aperta), 'queue-message-in-edit');
  assert.equal(s.giri.length, 1);
  await s.chiedi(aperta, 'annulla', { segno });
});

test('N1D-15 — una voce urgente messa in modifica non manda più in sfondo i comandi nuovi; liberata, torna urgente', async (t) => {
  const s = await sessione(t);
  const registra = s.giri[0].input.registraComandoFermabile;
  const sfondati = [];
  const comando = (toolCallId) => registra({ toolCallId, ferma: () => {}, sfonda: () => sfondati.push(toolCallId) });
  const [id] = s.accoda('urgente');
  await s.registro.inviaDallaCoda(s.sessionId, id);
  assert.equal(s.stato().voci[0].urgente, true, 'premessa');
  const segno = await s.apri(id);
  assert.equal('urgente' in s.stato().voci[0], false, 'finché è aperta non è «in arrivo»');
  comando('durante');
  await unGiro();
  assert.deepEqual(sfondati, []);
  await s.chiedi(id, 'annulla', { segno });
  comando('dopo');
  await unGiro();
  assert.deepEqual(sfondati, ['dopo']);
  assert.equal(s.leggi(), 'urgente');
});

test('N1D-16 — riordina: tutti i messaggi della persona una volta sola; la voce di un agente in mezzo resta al suo posto', async (t) => {
  const s = await sessione(t);
  const figlia = await s.giri[0].input.onDelega('controlla');
  assert.ok(figlia.childId);
  const [a, b] = s.accoda('A', 'B');
  s.giri[1].concludi('RunFinished', { ok: true, esito: { detto: 'RISULTATO', comeFinita: 'concluso', messaggiFinali: [] } });
  // la consegna della figlia passa dal disco: si guarda la coda, non un tempo
  await t.waitFor(() => assert.ok(s.stato().voci.some((v) => v.origine === 'delega'), 'l’esito della figlia entra in coda'), { timeout: 10_000 });
  const [c] = s.accoda('C');
  const agente = s.stato().voci.find((v) => v.origine === 'delega');
  assert.equal(s.stato().voci.findIndex((v) => v.id === agente.id), 2, 'premessa: l’esito dell’agente è il terzo');
  const revisione = s.stato().revisione;
  const riordina = (ids, r = revisione) => s.registro.riordinaCoda(s.sessionId, { revisione: r, ids });
  rifiutata(await riordina([c, a]), 'queue-order-incomplete');
  rifiutata(await riordina([c, a, a]), 'queue-order-incomplete');
  rifiutata(await riordina([c, a, b, b]), 'queue-order-incomplete');
  rifiutata(await riordina([c, a, 'di-un-altra-sessione']), 'queue-message-gone');
  rifiutata(await riordina([c, a, b, agente.id]), 'queue-message-not-yours');
  const vecchia = await riordina([c, b, a], revisione - 1);
  rifiutata(vecchia, 'queue-changed');
  assert.equal(vecchia.coda.voci.length, 4);
  assert.equal(s.stato().revisione, revisione, 'i rifiuti non cambiano niente');
  const esito = await riordina([c, b, a]);
  assert.deepEqual(esito.coda.voci.map((v) => v.id), [c, b, agente.id, a]);
  assert.ok(esito.coda.revisione > revisione);
  for (const azione of ['apri', 'rinnova', 'annulla', 'salva']) rifiutata(await s.chiedi(agente.id, azione, { testo: 'x' }), 'queue-message-not-yours');
  assert.equal(s.leggi(), 'C');
});

test('N1D-17 — riavvio con una voce aperta: torna libera col testo vecchio, in pausa; la revisione cresce e il segno vecchio non vale più', async (t) => {
  const s = await sessione(t, { opzioni: {} });
  const [id] = s.accoda('prima del riavvio', 'altra');
  const segno = await s.apri(id);
  const prima = s.stato().revisione;
  for (let i = 0; i < 200 && !s.righe(s.sessionId).some((r) => r.type === 'RunStarted'); i += 1) await new Promise((r) => { setTimeout(r, 10); });
  const dopo = banco(t, { cartellaStore: s.store, opzioni: {} });
  assert.equal((await dopo.registro.ripristina()).ripristinate, 1);
  const stato = dopo.registro.statoCoda(s.sessionId);
  assert.deepEqual(stato.voci.map((v) => [v.testo, 'inModifica' in v]), [['prima del riavvio', false], ['altra', false]]);
  assert.equal(stato.inPausa, true);
  assert.ok(stato.revisione > prima, `${stato.revisione} > ${prima}`);
  rifiutata(await dopo.registro.modificaCoda(s.sessionId, { id, revisione: prima, azione: 'salva', testo: 'x', segno }), 'queue-changed');
  const nuovo = await dopo.registro.modificaCoda(s.sessionId, { id, revisione: stato.revisione, azione: 'apri' });
  assert.equal((await dopo.registro.modificaCoda(s.sessionId, { id, revisione: 0, azione: 'salva', testo: 'dopo il riavvio', segno: nuovo.segno })).ok, true);
  // la ripartenza passerebbe dal disco: si guarda per un po', e si smette appena parte
  for (let i = 0; i < 40 && dopo.giri.length === 0; i += 1) await new Promise((r) => { setTimeout(r, 10); });
  assert.equal(dopo.giri.length, 0, 'in pausa niente parte da solo');
  assert.deepEqual(dopo.registro.statoCoda(s.sessionId).voci.map((v) => v.testo), ['dopo il riavvio', 'altra']);
});

test('N1D-18 — il disco rifiuta subito: salva e riordina tornano indietro, la voce resta aperta e si può riprovare', async (t) => {
  let pieno = false;
  const s = await sessione(t, { opzioni: { ...DISCO_IN_MEMORIA, registraRigaSyncFn: ({ record }) => { if (pieno && record?.tipo === 'coda') throw new Error('disco pieno'); } } });
  const [a, b] = s.accoda('A', 'B');
  const segno = await s.apri(a);
  pieno = true;
  rifiutata(await s.chiedi(a, 'salva', { segno, testo: 'A2' }), 'queue-change-not-saved-to-disk');
  assert.deepEqual([s.testi(), s.stato().voci[0].inModifica], [['A', 'B'], true]);
  rifiutata(await s.registro.riordinaCoda(s.sessionId, { revisione: s.stato().revisione, ids: [b, a] }), 'queue-change-not-saved-to-disk');
  assert.deepEqual(s.testi(), ['A', 'B']);
  pieno = false;
  assert.equal((await s.chiedi(a, 'salva', { segno, testo: 'A2' })).ok, true);
  assert.equal((await s.registro.riordinaCoda(s.sessionId, { revisione: s.stato().revisione, ids: [b, a] })).ok, true);
  assert.deepEqual(s.testi(), ['B', 'A2']);
});

test('N1D-19 — il disco rifiuta tardi: finché non risponde la voce non si legge, poi torna il testo vecchio, aperto', async (t) => {
  const inFila = []; let lento = false;
  const s = await sessione(t, { orologio: true, opzioni: {
    registraRigaSyncFn: ({ record }) => { if (lento && record?.tipo === 'coda') throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); },
    registraRigaFn: ({ record }) => (record?.tipo === 'coda' ? new Promise((resolve, reject) => { inFila.push({ resolve, reject }); }) : Promise.resolve()),
  } });
  const [id] = s.accoda('vecchio');
  const segno = await s.apri(id);
  lento = true;
  const attesa = s.chiedi(id, 'salva', { segno, testo: 'nuovo' });
  await giriAVuoto(3);
  assert.equal(inFila.length, 1, 'premessa: la riga aspetta il disco');
  t.mock.timers.tick(DURATA_DEL_FERMO_MS * 2);
  assert.equal(s.leggi(), null, 'il giro non legge un testo che potrebbe tornare indietro');
  rifiutata(await s.chiedi(id, 'annulla', { segno }), 'queue-changed');
  inFila[0].reject(new Error('disco pieno'));
  rifiutata(await attesa, 'queue-change-not-saved-to-disk');
  assert.deepEqual([s.testi(), s.stato().voci[0].inModifica], [['vecchio'], true]);
});

test('N1D-20 — la pagina del Browser riportata con la voce si salva senza utente e password, e torna dopo il riavvio', async (t) => {
  const s = await sessione(t, { opzioni: {} });
  const paginaBrowser = { url: 'https://utente:segreto@esempio.it/a?b=1', titolo: 'Esempio', via: 'vivo' };
  s.registro.accodaMessaggio(s.sessionId, 'guarda la pagina', [], { paginaBrowser });
  const riga = s.righe(s.sessionId).filter((r) => r.tipo === 'coda').at(-1);
  assert.equal(JSON.stringify(riga).includes('segreto'), false);
  assert.deepEqual(riga.voci[0].paginaBrowser, { ...paginaBrowser, url: 'https://esempio.it/a?b=1' });
  for (let i = 0; i < 200 && !s.righe(s.sessionId).some((r) => r.type === 'RunStarted'); i += 1) await new Promise((r) => { setTimeout(r, 10); });
  const dopo = banco(t, { cartellaStore: s.store, opzioni: {} });
  await dopo.registro.ripristina();
  const [voce] = dopo.registro.statoCoda(s.sessionId).voci;
  assert.equal((await dopo.registro.inviaDallaCoda(s.sessionId, voce.id)).erroreAvvio, undefined);
  assert.equal(dopo.giri.length, 1);
});

test('N1D-22 — con «alla fine del lavoro»: fra i passi non entra nemmeno la voce urgente, se è aperta', async (t) => {
  const s = await sessione(t, { opzioni: { ...DISCO_IN_MEMORIA, messageDuringRunFn: () => 'fine' } });
  const [scelta] = s.accoda('scelta', 'per dopo');
  await s.registro.inviaDallaCoda(s.sessionId, scelta);
  const segno = await s.apri(scelta);
  assert.equal(s.leggi(), null);
  await s.chiedi(scelta, 'annulla', { segno });
  assert.equal(s.leggi(), 'scelta', 'liberata, torna quella scelta');
  assert.equal(s.leggi(), null, 'l’altra aspetta la fine');
  assert.equal(s.allaFine(), 'per dopo');
});

test('N1D-23 — riavvio a giro già finito male: la coda è in pausa, e liberare la voce non fa partire niente; la persona sì', async (t) => {
  const s = await sessione(t, { opzioni: {} });
  const [id] = s.accoda('decide la persona');
  await s.concludi('RunError', { ok: false, erroreAvvio: 'rotto' });
  for (let i = 0; i < 200 && !s.righe(s.sessionId).some((r) => r.type === 'RunError'); i += 1) await new Promise((r) => { setTimeout(r, 10); });
  const dopo = banco(t, { cartellaStore: s.store, opzioni: {} });
  await dopo.registro.ripristina();
  const stato = dopo.registro.statoCoda(s.sessionId);
  assert.equal(stato.inPausa, true, 'premessa');
  const { segno } = await dopo.registro.modificaCoda(s.sessionId, { id, revisione: stato.revisione, azione: 'apri' });
  assert.equal((await dopo.registro.modificaCoda(s.sessionId, { id, revisione: 0, azione: 'annulla', segno })).ok, true);
  for (let i = 0; i < 40 && dopo.giri.length === 0; i += 1) await new Promise((r) => { setTimeout(r, 10); });
  assert.equal(dopo.giri.length, 0, 'in pausa niente parte da solo');
  assert.equal((await dopo.registro.inviaDallaCoda(s.sessionId, id)).erroreAvvio, undefined);
  assert.equal(dopo.giri.length, 1, 'quella stessa voce poteva partire');
});

test('N1D-21 — sessione, voce che non ci sono: rifiuti chiari anche per le porte nuove', async (t) => {
  const s = await sessione(t);
  const [id] = s.accoda('una');
  rifiutata(await s.registro.modificaCoda('fantasma', { id, revisione: 1, azione: 'apri' }), 'session-not-found');
  rifiutata(await s.registro.riordinaCoda('fantasma', { revisione: 1, ids: [] }), 'session-not-found');
  rifiutata(await s.chiedi('fantasma', 'apri'), 'queue-message-gone');
});
