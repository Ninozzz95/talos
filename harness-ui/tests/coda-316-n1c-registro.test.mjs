/*
 * Riga 316, lotto N1c: «Invia ora» a giro vivo visto dal registro, col nucleo finto pilotato a mano: sotto-agente, disco che non
 * prende la voce (subito e tardi), riavvio con la voce urgente salvata, voce arrivata dopo l'ultimo sguardo del nucleo alla coda.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const unGiro = () => new Promise((r) => { setImmediate(r); });
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };

function banco(t, { cartellaStore = null, opzioni = {} } = {}) {
  const store = cartellaStore ?? cartellaDiProva('coda316c-store-');
  const progetto = cartellaDiProva('coda316c-progetto-');
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      const giro = { input, concludi: (tipo, esito) => { input.onEvento({ type: tipo, threadId: 't', runId: 'r' }); concludi(esito); } };
      giri.push(giro);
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
async function avvia(b) {
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  await unGiro();
  const eventi = [];
  b.registro.iscriviti(sessionId, (e) => eventi.push(e));
  return { sessionId, eventi };
}
const accoda = (b, sessionId, ...testi) => testi.map((testo) => b.registro.accodaMessaggio(sessionId, testo).coda.voci.at(-1).id);
const viste = (stato) => stato.voci.map((v) => [v.testo, v.urgente === true]);
const discoInMemoria = { registraRigaFn: () => Promise.resolve(), registraRigaSyncFn: () => {} };

test('N1C-R1 — con un sotto-agente: continua, il suo risultato arriva, e la voce scelta passa davanti', async (t) => {
  const b = banco(t, { opzioni: discoInMemoria });
  const { sessionId } = await avvia(b);
  const figlia = await b.giri[0].input.onDelega('controlla il contratto');
  assert.ok(figlia.childId, JSON.stringify(figlia));
  const [id] = accoda(b, sessionId, 'intanto rispondi');
  const esito = await b.registro.inviaDallaCoda(sessionId, id);
  assert.equal(esito.ok, true);
  assert.equal(b.giri[1].input.segnaleStop.aborted, false, 'il sotto-agente continua');
  assert.equal(b.giri[0].input.segnaleStop.aborted, false);
  b.giri[1].concludi('RunFinished', { ok: true, esito: { detto: 'RISULTATO-FIGLIA', comeFinita: 'concluso', messaggiFinali: [] } });
  for (let i = 0; i < 5; i += 1) await unGiro();
  assert.equal(b.giri[0].input.codaMessaggiFn({ traIPassi: true })?.testo, 'intanto rispondi');
  assert.match(JSON.stringify(b.giri[0].input.codaMessaggiFn({ traIPassi: true })), /RISULTATO-FIGLIA/u);
});

test('N1C-R2 — i comandi di QUESTO giro vanno in sfondo tutti; quello di chi non sa andarci resta com’è; uno partito dopo ci va subito', async (t) => {
  const b = banco(t, { opzioni: discoInMemoria });
  const { sessionId } = await avvia(b);
  const sfondati = [];
  const registra = b.giri[0].input.registraComandoFermabile;
  for (const toolCallId of ['a', 'b']) registra({ toolCallId, ferma: () => assert.fail('mai fermato'), sfonda: (motivo) => sfondati.push([toolCallId, motivo]) });
  registra({ toolCallId: 'c', ferma: () => assert.fail('mai fermato') });
  const [id] = accoda(b, sessionId, 'leggi qui');
  assert.equal((await b.registro.inviaDallaCoda(sessionId, id)).ok, true);
  assert.deepEqual(sfondati, [['a', 'sfondo-del-messaggio'], ['b', 'sfondo-del-messaggio']]);
  registra({ toolCallId: 'd', ferma: () => {}, sfonda: (motivo) => sfondati.push(['d', motivo]) });
  await unGiro();
  assert.deepEqual(sfondati[2], ['d', 'sfondo-del-messaggio'], 'partito nello stesso passo, dopo «Invia ora»');
  b.giri[0].input.codaMessaggiFn({ traIPassi: true });
  registra({ toolCallId: 'e', ferma: () => {}, sfonda: () => assert.fail('la voce è già letta: il comando dopo resta in primo piano') });
  await unGiro();
});

test('N1C-R3 — il disco rifiuta SUBITO: niente parte, la voce torna al suo posto e non è urgente', async (t) => {
  let pieno = false;
  const b = banco(t, { opzioni: { registraRigaFn: () => Promise.resolve(), registraRigaSyncFn: ({ record }) => { if (pieno && record?.tipo === 'coda') throw new Error('disco pieno'); } } });
  const { sessionId, eventi } = await avvia(b);
  let sfondati = 0;
  b.giri[0].input.registraComandoFermabile({ toolCallId: 'a', ferma: () => {}, sfonda: () => { sfondati += 1; } });
  const [, id] = accoda(b, sessionId, 'prima', 'questa');
  pieno = true;
  const esito = await b.registro.inviaDallaCoda(sessionId, id);
  assert.deepEqual([esito.code, esito.reason], ['SESSION_STORE_WRITE_FAILED', 'redirect-message-not-saved']);
  const stato = b.registro.statoCoda(sessionId);
  assert.deepEqual(viste(stato), [['prima', false], ['questa', false]]);
  assert.equal(stato.inPausa, false);
  assert.equal(sfondati, 0, 'prima si salva, poi si agisce');
  assert.equal(eventi.some((e) => e.type === 'RunError' || e.type === 'RunFinished'), false, 'il giro è vivo e si vede vivo');
});

test('N1C-R4 — il disco rifiuta TARDI, a giro vivo: niente parte, la frase è una nota, il messaggio dopo si prende', async (t) => {
  const inFila = []; let lento = false;
  const b = banco(t, { opzioni: {
    registraRigaSyncFn: ({ record }) => { if (lento && record?.tipo === 'coda') throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); },
    registraRigaFn: ({ record }) => (record?.tipo === 'coda' ? new Promise((resolve, reject) => { inFila.push({ resolve, reject }); }) : Promise.resolve()),
  } });
  const { sessionId, eventi } = await avvia(b);
  let sfondati = 0;
  b.giri[0].input.registraComandoFermabile({ toolCallId: 'a', ferma: () => {}, sfonda: () => { sfondati += 1; } });
  const [id] = accoda(b, sessionId, 'questa');
  lento = true;
  const invio = b.registro.inviaDallaCoda(sessionId, id);
  await unGiro();
  assert.equal(inFila.length, 1, 'premessa: la riga è in fila');
  assert.equal(sfondati, 0, 'non si agisce prima che il disco risponda');
  inFila[0].reject(new Error('disco pieno'));
  const esito = await invio;
  assert.equal(esito.reason, 'redirect-message-not-saved');
  assert.equal(sfondati, 0);
  const stato = b.registro.statoCoda(sessionId);
  assert.deepEqual([viste(stato), stato.inPausa], [[['questa', false]], true]);
  assert.equal(eventi.some((e) => e.type === 'RunError'), false, 'un `RunError` chiudeva il giro sullo schermo');
  assert.equal(eventi.filter((e) => e.name === 'talos.riga-in-attesa').length, 1);
  lento = false;
  assert.equal(b.registro.accodaMessaggio(sessionId, 'e poi questa').ok, true, 'prima: `closing-turn-retry` fino a fine giro');
});

test('N1C-R5 — riavvio con la voce urgente salvata: resta, in testa, e in pausa come ogni coda di prima', async (t) => {
  const b = banco(t);
  const { sessionId } = await avvia(b);
  const [, id] = accoda(b, sessionId, 'prima', 'la scelta');
  const esito = await b.registro.inviaDallaCoda(sessionId, id);
  assert.equal(esito.ok, true);
  assert.deepEqual(viste(esito.coda), [['la scelta', true], ['prima', false]]);
  assert.equal('urgente' in esito.coda.voci[1], false, 'il campo c’è solo quando è vero');
  const ultima = b.righe(sessionId).filter((r) => r.tipo === 'coda').at(-1);
  assert.deepEqual(ultima.voci.map((v) => [v.testo, v.urgente === true]), [['la scelta', true], ['prima', false]], 'sul disco prima di agire, e scelta');
  for (let i = 0; i < 200 && !b.righe(sessionId).some((r) => r.type === 'RunStarted'); i += 1) await new Promise((r) => { setTimeout(r, 10); });
  const dopo = banco(t, { cartellaStore: b.store });
  assert.equal((await dopo.registro.ripristina()).ripristinate, 1);
  const stato = dopo.registro.statoCoda(sessionId);
  assert.deepEqual([viste(stato), stato.inPausa], [[['la scelta', false], ['prima', false]], true], 'in pausa niente è «in arrivo»');
  assert.equal(dopo.giri.length, 0, 'niente riparte da solo');
  const ripresa = await dopo.registro.inviaDallaCoda(sessionId, stato.voci[0].id);
  assert.deepEqual([ripresa.ok, ripresa.modo, 'consegna' in ripresa], [true, 'ripreso', false], 'a giro fermo la risposta è quella di prima');
  await unGiro();
  assert.match(JSON.stringify(dopo.giri[0].input.task), /la scelta/u);
});

test('N1C-R6 — «Invia ora» dopo l’ultimo sguardo del nucleo alla coda: la voce apre un giro nuovo, anche con «fine»', async (t) => {
  for (const quando of ['subito', 'fine']) {
    const b = banco(t, { opzioni: { ...discoInMemoria, messageDuringRunFn: () => quando } });
    const { sessionId } = await avvia(b);
    assert.equal(b.giri[0].input.codaMessaggiFn(), null, 'premessa: l’ultimo sguardo trova la coda vuota');
    const [id] = accoda(b, sessionId, 'arrivata tardi');
    b.giri[0].input.correzioneDelGiro.finisci();
    assert.equal((await b.registro.inviaDallaCoda(sessionId, id)).ok, true);
    b.giri[0].concludi('RunFinished', FINITO);
    for (let i = 0; i < 10 && b.giri.length < 2; i += 1) await unGiro();
    assert.equal(b.giri.length, 2, `nessuna voce resta ferma (${quando})`);
    assert.match(JSON.stringify(b.giri[1].input.task), /arrivata tardi/u);
    assert.deepEqual(b.registro.statoCoda(sessionId).voci, []);
  }
});

test('N1C-R7 — Stop dopo «Invia ora»: la voce resta alla persona, in pausa, e nessun giro parte', async (t) => {
  const b = banco(t, { opzioni: discoInMemoria });
  const { sessionId } = await avvia(b);
  const [id] = accoda(b, sessionId, 'aspetta me');
  await b.registro.inviaDallaCoda(sessionId, id);
  b.registro.ferma(sessionId);
  assert.equal(b.giri[0].input.codaMessaggiFn({ traIPassi: true }), null);
  b.giri[0].concludi('RunFinished', { ok: false, esito: { detto: '', comeFinita: 'fermato', messaggiFinali: [{ role: 'user', content: 'c' }] } });
  for (let i = 0; i < 10; i += 1) await unGiro();
  assert.equal(b.giri.length, 1);
  const stato = b.registro.statoCoda(sessionId);
  assert.deepEqual([viste(stato), stato.inPausa], [[['aspetta me', false]], true]);
});

test('N1C-R10 — Pausa del giro dopo «Invia ora»: la coda non va in pausa, ma la voce non fa ripartire il giro da sola', async (t) => {
  const b = banco(t, { opzioni: discoInMemoria });
  const { sessionId } = await avvia(b);
  const [id] = accoda(b, sessionId, 'aspetta la ripresa');
  assert.equal((await b.registro.inviaDallaCoda(sessionId, id)).ok, true);
  assert.equal(b.registro.pausa(sessionId), true);
  assert.equal(b.registro.statoCoda(sessionId).inPausa, false, 'premessa: qui non è la coda in pausa a trattenerla');
  b.giri[0].concludi('RunFinished', { ok: true, esito: { detto: '', comeFinita: 'in-pausa', messaggiFinali: [{ role: 'user', content: 'c' }] } });
  for (let i = 0; i < 10; i += 1) await unGiro();
  assert.equal(b.giri.length, 1);
  assert.deepEqual(b.registro.statoCoda(sessionId).voci.map((v) => v.testo), ['aspetta la ripresa']);
});

test('N1C-R9 — «già letta» solo se è stata letta: senza id, id mai visto, richiesta poi Stop poi tolta → non c’è più', async (t) => {
  const b = banco(t, { opzioni: discoInMemoria });
  const { sessionId, eventi } = await avvia(b);
  const nonCePiu = async (id, perche) => assert.equal((await b.registro.inviaDallaCoda(sessionId, id)).reason, 'queue-message-gone', perche);
  for (const id of [undefined, null, '', 'mai-visto']) await nonCePiu(id, String(id));
  const [letta, chiesta] = accoda(b, sessionId, 'questa si legge', 'questa no');
  assert.equal(b.giri[0].input.codaMessaggiFn({ traIPassi: true })?.testo, 'questa si legge');
  assert.equal((await b.registro.inviaDallaCoda(sessionId, letta)).consegna, 'gia-letta', 'AL CONTRARIO: la lettura vera si riconosce');
  // Con un permesso aperto «Invia ora» è la correzione di prima: ferma il giro e la voce esce dalla coda.
  const permesso = b.giri[0].input.chiediApprovazioneFn({ tipo: 'shell', comando: 'ls', toolCallId: 'c1' });
  assert.equal((await b.registro.inviaDallaCoda(sessionId, chiesta)).modo, 'reindirizzato');
  assert.ok(eventi.some((e) => e.type === 'RunRedirectRequested' && e.codaId === chiesta), 'premessa: un evento porta il suo id');
  assert.equal((await b.registro.inviaDallaCoda(sessionId, chiesta)).consegna, 'gia-letta', 'doppio clic: la correzione è presa e sta partendo');
  b.registro.ferma(sessionId);
  await Promise.resolve(permesso).catch(() => {});
  b.giri[0].concludi('RunFinished', { ok: false, esito: { detto: '', comeFinita: 'fermato', messaggiFinali: [{ role: 'user', content: 'c' }] } });
  for (let i = 0; i < 10; i += 1) await unGiro();
  assert.deepEqual(viste(b.registro.statoCoda(sessionId)), [['questa no', false]], 'lo Stop la rende alla persona');
  assert.equal(b.registro.svuotaCoda(sessionId, { id: chiesta }).rimosso, true);
  await nonCePiu(chiesta, 'richiesta e poi tolta: nessuno l’ha letta');
  assert.equal(b.giri.length, 1);
});

test('N1C-R8 —due «Invia ora» si leggono nell’ordine in cui sono stati premuti; con «fine» passano solo quelli', async (t) => {
  const b = banco(t, { opzioni: { ...discoInMemoria, messageDuringRunFn: () => 'fine' } });
  const { sessionId } = await avvia(b);
  const [a, , c] = accoda(b, sessionId, 'A', 'B', 'C');
  await b.registro.inviaDallaCoda(sessionId, c);
  await b.registro.inviaDallaCoda(sessionId, a);
  const leggi = (opzioni) => b.giri[0].input.codaMessaggiFn(opzioni)?.testo ?? null;
  assert.deepEqual([leggi({ traIPassi: true }), leggi({ traIPassi: true }), leggi({ traIPassi: true })], ['C', 'A', null]);
  assert.equal(leggi(), 'B', 'a fine lavoro parte anche lei');
});
