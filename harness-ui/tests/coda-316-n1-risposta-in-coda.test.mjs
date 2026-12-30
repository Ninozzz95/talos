/*
 * Riga 316, N1 (chiusura): la risposta data in ritardo a una domanda o a un permesso, mentre aspetta in coda. Si mostra con una frase, non si
 * toglie, e la frase resta solo nello stato mostrato. Registro, disco, rotta e ponte veri; nucleo finto pilotato a mano. Nessun comando parte.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { createHttpApp } from '../src/http-app.mjs';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';
import { azioneDellaCarta } from '../src/kernel/azione-della-carta.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { creaOperazioni } from '../src/remoto/operazioni.mjs';
import { creaCodaDelRegistro } from '../src/session-registry-coda.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function cartellaDiProva(prefisso) {
  const casa = fileURLToPath(new URL('../.talos/', import.meta.url));
  mkdirSync(casa, { recursive: true });
  return mkdtempSync(join(casa, prefisso));
}
const respiro = () => new Promise((r) => { setTimeout(r, 5); });
const finche = async (fatto, che) => { for (let i = 0; i < 400; i += 1) { if (await fatto()) return; await respiro(); } assert.fail(`non è mai successo: ${che}`); };
const FINITO = { ok: true, esito: { detto: 'fatto', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'c' }, { role: 'assistant', content: 'fatto' }] } };
const DOMANDE = [{ id: 'scelta', question: 'Quale strada?', why: 'Decide quale file cambia per primo.',
  options: [{ label: 'A', description: 'La breve', recommended: true }, { label: 'B', description: 'La lunga' }] }];
const FRASI = {
  'risposta-domanda': { it: 'La tua risposta a una domanda è in attesa', en: 'Your answer to a question is waiting' },
  'risposta-permesso': { it: 'La tua risposta a un permesso è in attesa', en: 'Your answer to a permission request is waiting' },
};
const TUTTE_LE_FRASI = Object.values(FRASI).flatMap((f) => [f.it, f.en]);
const senzaFrasi = (testo, dove) => { for (const f of TUTTE_LE_FRASI) assert.equal(testo.includes(f), false, `${dove}: «${f}»`); };

function chatNuova(t, avvio = {}) {
  const casa = { store: cartellaDiProva('coda316n1-store-'), progetto: cartellaDiProva('coda316n1-progetto-') };
  t.after(async () => { await attendiScritture({ cartellaStore: casa.store }).catch(() => {}); rimuoviCartellaDiProva(casa.store); rimuoviCartellaDiProva(casa.progetto); });
  const giri = [];
  const registro = createSessionRegistry({
    cartellaStore: casa.store,
    avviaSessioneFn: (input) => {
      let concludi;
      const fine = new Promise((resolve) => { concludi = resolve; });
      giri.push({ input, concludi: () => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r' }); concludi(FINITO); } });
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${giri.length}`, input: input.task, contesto: {} });
      return fine;
    },
    preparaEsecuzioneLiberaFn: (cartelle, { cartellaId, consegna }) => ({ cartella: cartelle.find((c) => c.id === cartellaId).percorso,
      comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    cartelleProgetto: [{ id: '0', percorso: casa.progetto, nome: 'progetto' }],
    guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    modello: 'z-ai/glm-5.3-flash', chiave: 'k',
  });
  const { sessionId } = registro.avviaLibero({ cartellaId: '0', consegna: 'fai il lavoro', ...avvio });
  const eventi = [];
  registro.iscriviti(sessionId, (e) => eventi.push(e));
  const annunci = () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === 'talos.coda');
  return { registro, giri, casa, sessionId, eventi, annunci,
    diTipo: (tipo) => eventi.filter((e) => e.type === tipo),
    stato: () => registro.statoCoda(sessionId),
    disco: async () => { await attendiScritture({ cartellaStore: casa.store }); return readFileSync(join(casa.store, `${sessionId}.jsonl`), 'utf8'); } };
}
const legge = (s) => { const letto = s.giri.at(-1).input.codaMessaggiFn({ traIPassi: true }); return typeof letto === 'string' ? letto : letto?.testo; };

/** Mette in coda la risposta tardiva dell'origine chiesta, passando dalle porte vere: carta, messaggio che la rimanda, risposta. Torna la voce. */
async function rispostaInCoda(s, origine) {
  const { input } = s.giri.at(-1);
  let attesa;
  if (origine === 'risposta-domanda') {
    attesa = input.chiediDomandaFn(DOMANDE, { toolCallId: 'c1', rimandabile: true, messaggi: [{ role: 'user', content: 'fai il lavoro' },
      { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'ask_user_question', arguments: JSON.stringify({ questions: DOMANDE }) } }] }] });
  } else {
    const domanda = { tipo: 'shell', toolCallId: 'c2', comando: 'comando coperto' };
    const azione = await azioneDellaCarta({ domanda, chiamata: { toolCallId: 'c2', nome: 'shell', argomenti: { command: 'echo prova' } }, cartella: 'C:/progetto',
      modalita: 'normale', permessi: { livello: 'su-richiesta', perAttrezzo: {} }, risolvi: () => assert.fail('nessun percorso'), impronta: () => assert.fail('nessun file') });
    attesa = input.chiediApprovazioneFn(domanda, { azioneTardiva: azione });
  }
  const tipo = origine === 'risposta-domanda' ? 'UserQuestionRequested' : 'ApprovalRequested';
  await finche(() => s.diTipo(tipo).length > 0, 'la carta si apre');
  const { requestId } = s.diTipo(tipo).at(-1);
  s.registro.accodaMessaggio(s.sessionId, 'intanto');
  await attesa;
  assert.equal(legge(s), 'intanto', 'premessa: il giro ha letto il messaggio');
  const esito = origine === 'risposta-domanda'
    ? await s.registro.rispondiDomanda(s.sessionId, requestId, { requestId, status: 'answered', answers: { scelta: 'B' } })
    : await s.registro.rispondiApprovazione(s.sessionId, requestId, true, { confermatoDa: { tipo: 'finestra-pc' } });
  assert.equal(esito.ok, true, JSON.stringify(esito));
  const voce = s.stato().voci.find((v) => v.origine === origine);
  assert.ok(voce, 'premessa: la risposta aspetta in coda');
  return voce;
}

/* il telefono di prima, com'è in `mobile/src/lib/harness/r4/codaR4.ts`: non conosce le origini nuove, le scarta, e mostra la bolla o il testo */
const telefonoVecchio = (v) => { const origine = ['delega', 'workflow', 'agent-dialogue', 'sfondo'].includes(v.origine) ? v.origine : null; return origine ? '' : v.bolla?.testo ?? v.testo; };

for (const origine of Object.keys(FRASI)) {
  test(`N1-B1 ${origine} — la frase nello stato, nell'annuncio e nella lingua dell'interfaccia; senza lingua l'inglese`, async (t) => {
    for (const [lingua, attesa] of [['it', 'it'], ['en', 'en'], [null, 'en']]) {
      const s = chatNuova(t, lingua ? { linguaInterfaccia: lingua } : {});
      const voce = await rispostaInCoda(s, origine);
      assert.deepEqual(voce.bolla, { testo: FRASI[origine][attesa], allegati: [] }, String(lingua));
      assert.deepEqual(s.annunci().at(-1).value.voci.find((v) => v.id === voce.id).bolla, voce.bolla, 'lo stesso a chi guarda');
      assert.equal(telefonoVecchio(voce), FRASI[origine][attesa], 'un telefono vecchio legge la frase, non il testo per il modello');
      assert.notEqual(voce.testo, voce.bolla.testo, 'il testo resta quello di prima');
    }
  });

  test(`N1-B2 ${origine} — cambiare lingua cambia la frase, non la revisione: riordinare e modificare non dicono «è cambiata»`, async (t) => {
    const s = chatNuova(t, { linguaInterfaccia: 'en' });
    await rispostaInCoda(s, origine);
    s.registro.accodaMessaggio(s.sessionId, 'mio');
    const prima = s.stato();
    s.registro.impostaLinguaInterfaccia(s.sessionId, 'it');
    const dopo = s.stato();
    assert.equal(dopo.voci[0].bolla.testo, FRASI[origine].it);
    assert.equal(dopo.revisione, prima.revisione);
    const mia = dopo.voci.find((v) => v.testo === 'mio');
    assert.equal((await s.registro.modificaCoda(s.sessionId, { id: mia.id, revisione: prima.revisione, azione: 'apri', segno: null })).ok, true);
  });

  test(`N1-B3 ${origine} — la frase non arriva al modello, alla storia, al giornale né all'esportazione`, async (t) => {
    const s = chatNuova(t, { linguaInterfaccia: 'it' });
    const voce = await rispostaInCoda(s, origine);
    const discoInAttesa = await s.disco();
    const riga = discoInAttesa.split('\n').filter(Boolean).map((r) => JSON.parse(r)).filter((r) => r.tipo === 'coda').at(-1);
    assert.deepEqual(riga.voci.map((v) => [v.origine, 'bolla' in v]), [[origine, false]], 'sul disco la voce non ha la bolla');
    const letto = legge(s);
    assert.ok(letto?.length > 0);
    const consegnato = s.diTipo('QueuedMessageDelivered').at(-1);
    assert.equal(consegnato.origine, origine);
    assert.equal(consegnato.bolla ?? null, null, 'alla consegna nessuna bolla della persona');
    s.giri.at(-1).concludi();
    await s.registro.attendiAssestamento(s.sessionId);
    senzaFrasi(letto, 'testo per il modello');
    senzaFrasi(discoInAttesa + await s.disco(), 'giornale');
    senzaFrasi(JSON.stringify(s.registro.esporta(s.sessionId)), 'esportazione');
    senzaFrasi(JSON.stringify(s.eventi.filter((e) => e.name !== 'talos.coda')), 'eventi');
    assert.equal(JSON.stringify(s.annunci()).includes(voce.bolla.testo), true, 'premessa: solo lo stato della coda la porta');
  });

  test(`N1-A1 ${origine} — «Togli» si rifiuta dal registro, dalla rotta e dal ponte; coda e file restano com'erano`, async (t) => {
    const s = chatNuova(t);
    const voce = await rispostaInCoda(s, origine);
    const prima = { stato: s.stato(), disco: await s.disco(), annunci: s.annunci().length };
    const ferma = async (dove) => {
      assert.deepEqual(s.stato(), prima.stato, dove);
      assert.equal(await s.disco(), prima.disco, `${dove}: file`);
      assert.equal(s.annunci().length, prima.annunci, `${dove}: nessun annuncio`);
    };
    const diretto = s.registro.svuotaCoda(s.sessionId, { id: voce.id });
    assert.deepEqual([diretto.ok, diretto.code, diretto.reason], [undefined, 'QUERY_INVALID', 'queue-answer-not-removable']);
    const modifica = await s.registro.modificaCoda(s.sessionId, { id: voce.id, revisione: prima.stato.revisione, azione: 'apri', segno: null });
    assert.deepEqual([modifica.code, modifica.reason, Object.keys(modifica).sort()], ['QUERY_INVALID', 'queue-message-not-yours', Object.keys(diretto).sort()], 'la stessa forma di modifica, che ha un motivo suo');
    await ferma('registro');

    const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: s.registro });
    const chiama = creaChiamataInterna({ httpApp, porta: 4999 });
    const rifiutata = (e) => { assert.deepEqual([e.code, e.stato, e.reason], ['QUERY_INVALID', 400, 'queue-answer-not-removable']); return true; };
    await assert.rejects(chiama({ metodo: 'POST', percorso: `/api/v1/sessions/${s.sessionId}/queue/annulla`, corpo: { id: voce.id } }), rifiutata);
    await ferma('rotta');
    const operazioni = creaOperazioni({ chiama, sessionRegistry: s.registro, iscriviConRigiocata });
    const contesto = { dispositivo: { id: 'dispositivo-A1', nome: 'Pad' }, iscrizioni: new Map(), iscrivi: () => async () => {} };
    await assert.rejects(operazioni.esegui('session.queue.cancel', { sessionId: s.sessionId, corpo: { id: voce.id } }, contesto), rifiutata);
    await ferma('ponte');
    assert.ok(legge(s)?.length > 0, 'e il giro la legge ancora');
  });

  test(`N1-A2 ${origine} — senza id si toglie l'ultimo messaggio della persona; se resta solo la risposta, si rifiuta`, async (t) => {
    const s = chatNuova(t);
    s.registro.accodaMessaggio(s.sessionId, 'di prima');
    legge(s);
    s.registro.accodaMessaggio(s.sessionId, 'x');
    s.registro.svuotaCoda(s.sessionId);
    const voce = await rispostaInCoda(s, origine);
    s.registro.accodaMessaggio(s.sessionId, 'mio');
    const tolto = s.registro.svuotaCoda(s.sessionId);
    assert.deepEqual([tolto.ok, tolto.rimosso, tolto.coda.voci.map((v) => v.id)], [true, true, [voce.id]]);
    const ancora = s.registro.svuotaCoda(s.sessionId);
    assert.deepEqual([ancora.code, ancora.reason], ['QUERY_INVALID', 'queue-answer-not-removable']);
    assert.deepEqual(s.stato().voci.map((v) => v.id), [voce.id]);
  });
}

/* La coda da sola: la risposta tardiva è l'ULTIMA e davanti c'è un messaggio della persona; e le altre origini, che si tolgono come sempre. */
function codaDaSola(codaMessaggi) {
  const voce = { sessionId: 's', codaMessaggi, codaInPausa: false, conclusa: false };
  const coda = creaCodaDelRegistro({
    sessioni: new Map([['s', voce]]), cartellaStore: null, broadcast: () => {}, consegnaNota: () => {}, scriviRigaSyncOInCoda: () => true,
    eRifiutoDellAffitto: () => false, eOrigineAsincrona: () => false, aspettaLAffitto: () => {}, inFinestraDiChiusura: () => false,
    rifiuto: (code, reason) => ({ erroreAvvio: reason, code, reason }), rifiutoPerChiusura: () => ({ erroreAvvio: 'chiuso' }),
    fattiUscitaSfondo: (f) => f ?? {}, dispositivoValido: (x) => x ?? null, mano: { aspetta: () => ({}) }, chiuso: () => false,
  });
  return { voce, coda };
}
test('N1-A3 — la risposta è l’ultima: senza id si toglie il messaggio della persona che c’è prima; un id sparito dice «non c’era»', () => {
  for (const origine of Object.keys(FRASI)) {
    const { voce, coda } = codaDaSola([{ id: 'p', testo: 'mio', autore: 'persona' }, { id: 'r', testo: 'per il modello', origine, requestId: 'q' }]);
    assert.equal(coda.svuotaCoda('s').rimosso, true);
    assert.deepEqual(voce.codaMessaggi.map((v) => v.id), ['r'], origine);
    assert.deepEqual([coda.svuotaCoda('s', { id: 'sparito' }).ok, coda.svuotaCoda('s', { id: 'sparito' }).rimosso], [true, false]);
  }
  const vuota = codaDaSola([]).coda.svuotaCoda('s');
  assert.deepEqual([vuota.ok, vuota.rimosso], [true, false], 'una coda vuota come sempre');
});
test('N1-A4 — le altre origini si tolgono come prima e non ricevono nessuna frase; una bolla della persona resta la sua', () => {
  for (const origine of ['delega', 'workflow', 'sfondo', 'agent-dialogue']) {
    const { voce, coda } = codaDaSola([{ id: 'x', testo: 'avviso', origine }]);
    assert.equal('bolla' in coda.statoCodaDi(voce).voci[0], false, origine);
    assert.equal(coda.svuotaCoda('s', { id: 'x' }).rimosso, true, origine);
  }
  const { voce, coda } = codaDaSola([{ id: 'p', testo: 'mio, col testo del file incollato', autore: 'persona', bolla: { testo: 'mio', allegati: [] } }, { id: 'q', testo: 'nudo', autore: 'persona' }]);
  const [conBolla, nuda] = coda.statoCodaDi(voce).voci;
  assert.equal(conBolla.bolla.testo, 'mio');
  assert.equal('bolla' in nuda, false);
});
