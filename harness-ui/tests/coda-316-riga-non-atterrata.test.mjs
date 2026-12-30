import assert from 'node:assert/strict';
import test from 'node:test';

import { creaCodaDelRegistro } from '../src/session-registry-coda.mjs';

/*
 * Riga 316, N1a (24/12/2026) — il modulo della coda da solo, col registro finto: ogni specie di voce davanti a una riga che non atterra.
 * Le voci dei sotto-agenti, dei Workflow e dei comandi in sottofondo si comportano come prima del modulo.
 */
function banco(codaMessaggi, { fallita = new Error('disco pieno') } = {}) {
  const eventi = []; const attese = []; let suErrore = null;
  const voce = { sessionId: 's', codaMessaggi, codaInPausa: false };
  const coda = creaCodaDelRegistro({
    sessioni: new Map([['s', voce]]), cartellaStore: '/finta',
    broadcast: (_voce, evento) => { eventi.push(evento); },
    scriviRigaSyncOInCoda: (_voce, _record, { suErroreInCoda }) => { suErrore = suErroreInCoda; return Promise.resolve(); },
    eRifiutoDellAffitto: (e) => e?.code === 'SESSION_LEASED',
    eOrigineAsincrona: (o) => o === 'delega' || o === 'workflow' || o === 'sfondo',
    aspettaLAffitto: (_voce, origine) => { attese.push(origine); },
    inFinestraDiChiusura: () => false, rifiuto: (code, reason) => ({ code, reason }), rifiutoPerChiusura: () => ({ code: 'SERVER_SHUTTING_DOWN' }),
    fattiUscitaSfondo: (f) => f ?? {}, dispositivoValido: (x) => x ?? null, mano: { aspetta: () => ({}) }, chiuso: () => false,
  });
  return { voce, attese, eventi,
    nonAtterra() { coda.annunciaCoda(voce); eventi.length = 0; suErrore(fallita); },
    errori: () => eventi.filter((e) => e.type === 'RunError').map((e) => e.messageChiave ?? e.message),
    testi: () => voce.codaMessaggi.map((v) => v.testo) };
}
const persona = { id: 'p', testo: 'della persona', autore: 'persona' };
const delega = { id: 'd', testo: 'esito', origine: 'delega', childId: 'c' };
const workflow = { id: 'w', testo: 'esito', origine: 'workflow', runId: 'r' };
const sfondo = { id: 'b', testo: 'uscita', origine: 'sfondo', toolCallId: 't', sfondo: {} };
const dialogo = { id: 'q', testo: 'domanda', origine: 'agent-dialogue', requestId: 'x', dialogueKind: 'request' };

test('CODA-316-10 — sotto-agente, comando, Workflow: restano in pausa con la loro frase, anche accanto a una voce della persona', () => {
  for (const [voci, chiave] of [
    [[delega], 'server.sessionPersistence.childNotConfirmed'],
    [[persona, delega], 'server.sessionPersistence.childNotConfirmed'],
    [[sfondo], 'server.sessionPersistence.backgroundNotConfirmed'],
    [[workflow], 'server.sessionPersistence.workflowNotConfirmed'],
  ]) {
    const b = banco([...voci]);
    b.nonAtterra();
    assert.deepEqual(b.errori(), [chiave]);
    assert.deepEqual(b.voce.codaMessaggi, voci);
    assert.equal(b.voce.codaInPausa, true);
  }
});

test('CODA-316-11 — la chat tenuta da un altro processo: l’esito di un sotto-agente aspetta, il messaggio della persona resta e si dice', () => {
  const tenuta = Object.assign(new Error('tenuta'), { code: 'SESSION_LEASED' });
  const figlia = banco([delega], { fallita: tenuta });
  figlia.nonAtterra();
  assert.deepEqual([figlia.attese, figlia.errori(), figlia.voce.codaInPausa], [['delega'], [], false]);
  const sua = banco([persona], { fallita: tenuta });
  sua.nonAtterra();
  assert.deepEqual([sua.attese, sua.errori().length, sua.voce.codaInPausa, sua.testi()], [[], 1, true, ['della persona']]);
});

test('CODA-316-12 — solo il dialogo fra agenti in coda: come prima, si svuota senza un errore; con una voce della persona resta tutto', () => {
  const solo = banco([dialogo]);
  solo.nonAtterra();
  assert.deepEqual([solo.testi(), solo.errori(), solo.voce.codaInPausa], [[], [], false]);
  assert.deepEqual({ ...solo.eventi.at(-1).value, revisione: null }, { voci: [], inPausa: false, revisione: null });
  const insieme = banco([dialogo, persona]);
  insieme.nonAtterra();
  assert.deepEqual([insieme.testi(), insieme.errori().length, insieme.voce.codaInPausa], [['domanda', 'della persona'], 1, true]);
});
