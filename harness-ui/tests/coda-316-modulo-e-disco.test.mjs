import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * Riga 316, N1a (24/12/2026) — la coda della persona quando il disco non la prende, e «Invia come allegato» dopo un riavvio.
 * Il disco che rifiuta TARDI: la scrittura subito trova la fila occupata (`SESSION_STORE_BUSY`), quella in fila poi fallisce.
 * Le cartelle nascono sotto `.talos/` e il watcher è finto: vedi `coda-condivisa-e-pausa.test.mjs`.
 */
const TESTO_LUNGO = `registro della build\n${'riga di log '.repeat(1_000)}`;
const FRASE_PERSONA = 'The waiting message was not saved to disk. TALOS paused it: send it yourself whenever you like.';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}

const unGiro = () => new Promise((r) => { setImmediate(r); });

function banco(t, { cartellaStore = null, opzioni = {} } = {}) {
  const store = cartellaStore ?? cartellaDiProva('coda316-store-');
  const progetto = cartellaDiProva('coda316-progetto-');
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: store,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {},
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    ...opzioni,
  });
  t.after(() => { rimuoviCartellaDiProva(store); rimuoviCartellaDiProva(progetto); });
  return { store, registro, giri,
    righe: (id) => readFileSync(join(store, `${id}.jsonl`), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r)) };
}

async function avvia(b) {
  const { sessionId } = b.registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro' });
  await unGiro();
  const annunci = []; const errori = []; const note = [];
  b.registro.iscriviti(sessionId, (e) => {
    if (e.type === 'CUSTOM' && e.name === 'talos.coda') annunci.push(e.value);
    if (e.type === 'CUSTOM' && e.name === 'talos.riga-in-attesa') note.push(e.value);
    if (e.type === 'RunError') errori.push(e);
  });
  return { sessionId, annunci, errori, note };
}

/* La fila del disco: le righe `coda` trovano sempre occupato, e ognuna si risolve o si rifiuta quando lo dice la prova. */
function discoLento() {
  const inFila = [];
  return { inFila, opzioni: {
    registraRigaSyncFn: ({ record }) => { if (record?.tipo === 'coda') throw Object.assign(new Error('occupato'), { code: 'SESSION_STORE_BUSY' }); },
    registraRigaFn: ({ record }) => (record?.tipo === 'coda' ? new Promise((resolve, reject) => { inFila.push({ record, resolve, reject }); }) : Promise.resolve()),
  } };
}
const testi = (stato) => stato.voci.map((v) => v.testo);

test('CODA-316-01 — il disco rifiuta tardi una coda di sola persona: le voci restano, la coda va in pausa e lo dice', async (t) => {
  const disco = discoLento();
  const b = banco(t, { opzioni: disco.opzioni });
  const { sessionId, annunci, errori, note } = await avvia(b);
  assert.equal(b.registro.accodaMessaggio(sessionId, 'già sul disco').ok, true);
  assert.equal(b.registro.accodaMessaggio(sessionId, 'questa no').ok, true);
  assert.equal(disco.inFila.length, 2, 'premessa: due righe in fila sul disco');
  disco.inFila[0].resolve();
  disco.inFila[1].reject(new Error('disco pieno'));
  await unGiro(); await unGiro();

  const stato = b.registro.statoCoda(sessionId);
  assert.deepEqual(testi(stato), ['già sul disco', 'questa no'], 'ciò che la persona ha scritto non si butta');
  assert.equal(stato.inPausa, true);
  assert.equal(b.giri[0].input.codaMessaggiFn(), null, 'in pausa il modello non la riceve');
  // N1c: a giro vivo la frase è una nota, non un `RunError`: quello chiudeva il giro a metà e il messaggio dopo era rifiutato
  assert.deepEqual(errori, []);
  assert.match(note[0]?.id ?? '', /^coda-non-salvata-\d+$/u, 'un nome per episodio');
  assert.deepEqual(note.map(({ stato: s, message }) => ({ s, message })), [{ s: 'in-attesa', message: FRASE_PERSONA }]);
  assert.deepEqual({ testi: testi(annunci.at(-1)), inPausa: annunci.at(-1).inPausa }, { testi: ['già sul disco', 'questa no'], inPausa: true }, 'ogni finestra la vede in pausa');
  assert.equal(disco.inFila.length, 2, 'dirlo non riprova a scrivere sul disco che ha appena rifiutato');
  assert.equal(b.registro.accodaMessaggio(sessionId, 'e dopo?').ok, true, 'il giro è vivo: il messaggio dopo si prende');
});

test('CODA-316-02 — dopo il rifiuto del disco la persona può ancora togliere la voce', async (t) => {
  const disco = discoLento();
  const b = banco(t, { opzioni: disco.opzioni });
  const { sessionId } = await avvia(b);
  b.registro.accodaMessaggio(sessionId, 'resta');
  b.registro.accodaMessaggio(sessionId, 'via');
  disco.inFila[1].reject(new Error('disco pieno'));
  await unGiro(); await unGiro();
  const via = b.registro.statoCoda(sessionId).voci[1].id;
  const esito = b.registro.svuotaCoda(sessionId, { id: via });
  assert.equal(esito.rimosso, true);
  assert.deepEqual(testi(esito.coda), ['resta']);
  assert.equal(esito.coda.inPausa, true, 'togliere una voce non fa ripartire le altre');
  assert.equal(b.registro.svuotaCoda(sessionId, { id: via }).rimosso, false, 'la seconda volta non c’è più');
  assert.deepEqual(b.registro.svuotaCoda(sessionId), { ok: true, rimosso: true, coda: { voci: [], inPausa: false, revisione: b.registro.statoCoda(sessionId).revisione } }, 'senza id: l’ultima');
  assert.equal(b.registro.svuotaCoda(sessionId).rimosso, false, 'da una coda vuota non si toglie niente');
});

test('CODA-316-03 — AL CONTRARIO: se in coda non c’è più niente, un rifiuto tardivo non mette in pausa e non dice niente', async (t) => {
  const disco = discoLento();
  const b = banco(t, { opzioni: disco.opzioni });
  const { sessionId, errori } = await avvia(b);
  b.registro.accodaMessaggio(sessionId, 'ci ripenso');
  b.registro.svuotaCoda(sessionId);
  for (const riga of disco.inFila) riga.reject(new Error('disco pieno'));
  await unGiro(); await unGiro();
  const { revisione, ...vuota } = b.registro.statoCoda(sessionId);
  assert.deepEqual(vuota, { ok: true, voci: [], inPausa: false });
  assert.ok(Number.isSafeInteger(revisione));
  assert.deepEqual(errori, []);
  b.registro.accodaMessaggio(sessionId, 'un altro');
  assert.equal(b.giri[0].input.codaMessaggiFn()?.testo, 'un altro', 'la coda scorre come sempre');
});

test('CODA-316-04 — se il disco rifiuta SUBITO, il messaggio non entra in coda e la persona lo sa dalla risposta', async (t) => {
  const b = banco(t, { opzioni: { registraRigaSyncFn: ({ record }) => { if (record?.tipo === 'coda') throw new Error('disco pieno'); }, registraRigaFn: () => Promise.resolve() } });
  const { sessionId, errori } = await avvia(b);
  const esito = b.registro.accodaMessaggio(sessionId, 'non ci sta');
  assert.equal(esito.code, 'SESSION_STORE_WRITE_FAILED');
  assert.equal(esito.reason, 'queue-message-not-saved-to-disk');
  assert.deepEqual(b.registro.statoCoda(sessionId).voci, []);
  assert.deepEqual(errori, []);
});

/** Una chat con due messaggi in coda, il primo da inviare come allegato, poi il server che riparte. */
async function codaDopoIlRiavvio(t, cambiaIlGiornale = null) {
  const b = banco(t);
  const { sessionId } = await avvia(b);
  b.registro.accodaMessaggio(sessionId, TESTO_LUNGO, [], { allegaSeTroppoGrande: true });
  b.registro.accodaMessaggio(sessionId, `${TESTO_LUNGO} normale`);
  for (let i = 0; i < 200 && !b.righe(sessionId).some((r) => r.type === 'RunStarted'); i += 1) await new Promise((r) => { setTimeout(r, 10); });
  const righeCoda = b.righe(sessionId).filter((r) => r.tipo === 'coda');
  if (cambiaIlGiornale) writeFileSync(join(b.store, `${sessionId}.jsonl`), b.righe(sessionId).map((r) => `${JSON.stringify(cambiaIlGiornale(r))}\n`).join(''));
  const dopo = banco(t, { cartellaStore: b.store });
  assert.equal((await dopo.registro.ripristina()).ripristinate, 1, 'premessa: la chat si riapre');
  const stato = dopo.registro.statoCoda(sessionId);
  assert.equal(stato.voci.length, 2, 'premessa: i due messaggi sono ancora in coda');
  assert.equal(stato.inPausa, true);
  return { sessionId, dopo, stato, voci: righeCoda.at(-1).voci };
}

/** La scelta come la vede il giro che parte: si consuma sul testo della richiesta. */
async function sceltaAllInvio({ sessionId, dopo, stato }, indice) {
  const esito = await dopo.registro.inviaDallaCoda(sessionId, stato.voci[indice].id);
  assert.equal(esito.ok, true, JSON.stringify(esito));
  await unGiro();
  return dopo.giri.at(-1).input.allegaSeTroppoGrande(stato.voci[indice].testo);
}

test('CODA-316-05 — «Invia come allegato» sopravvive al riavvio, e vale solo per la sua voce', async (t) => {
  const c = await codaDopoIlRiavvio(t);
  assert.equal(c.voci[0].allegaSeTroppoGrande, true);
  assert.equal('allegaSeTroppoGrande' in c.voci[1], false, 'una voce senza la scelta si scrive come prima');
  assert.equal(await sceltaAllInvio(c, 0), true);
});

test('CODA-316-06 — AL CONTRARIO: la voce senza la scelta non la prende', async (t) => {
  assert.equal(await sceltaAllInvio(await codaDopoIlRiavvio(t), 1), false);
});

test('CODA-316-07 — una riga di prima, senza il campo, o con un valore che non è `true`, vale come oggi: nessuna scelta', async (t) => {
  const senza = (r) => (r.tipo === 'coda' ? { ...r, voci: r.voci.map(({ allegaSeTroppoGrande, ...v }) => v) } : r);
  assert.equal(await sceltaAllInvio(await codaDopoIlRiavvio(t, senza), 0), false);
  const guasta = (r) => (r.tipo === 'coda' ? { ...r, voci: r.voci.map((v) => ({ ...v, allegaSeTroppoGrande: 'true' })) } : r);
  assert.equal(await sceltaAllInvio(await codaDopoIlRiavvio(t, guasta), 0), false);
});
