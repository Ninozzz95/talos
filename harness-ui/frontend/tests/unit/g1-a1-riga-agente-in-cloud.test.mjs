/*
 * Cura G1 A1 (decisione 2348) — la riga dell'agente in cloud nella chat (`talos.agente-in-cloud`, durevole, versione 2):
 *   - la partenza nomina il modello e dice che il compito è andato nel cloud;
 *   - la fine AGGIORNA la stessa riga con token e costo; senza costo solo i token, mai uno «0 $» inventato;
 *   - la rigiocata della storia (ricarica, cambio di sessione) ridisegna la stessa riga una volta sola, con la fine;
 *   - inglese e italiano; il server manda dati, nessuna frase italiana fissa arriva a schermo;
 *   - il documento esportato ha la stessa frase della fine, e lascia fuori la partenza.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as separatore from '../../src/components/context-separator.js'; // namespace: a missing export reds only its test
import { trascriviEventoInterno } from '../../src/components/trascrizione-eventi-interni.js';
import { impostaLingua } from '../../src/components/lingua.js';
import { TESTI } from '../../src/i18n/testi/index.js';
import { documento } from './aiuto-dom-blocchi.mjs';

const conLingua = (lingua, corpo) => { impostaLingua(lingua); try { return corpo(); } finally { impostaLingua('it'); } };
const partito = (extra = {}) => ({ version: 2, fase: 'partito', childId: 'figlia-1', agente: 'chatgpt:gpt-5.5', etichetta: 'ChatGPT plan', ...extra });
const concluso = (extra = {}) => ({ version: 2, fase: 'concluso', childId: 'figlia-1', agente: 'chatgpt:gpt-5.5', etichetta: 'ChatGPT plan',
  esito: 'concluso', token: { ingresso: 1200, uscita: 300 }, costoUsd: 0.0042, ...extra });
const testo = (v) => separatore.testoRigaAgenteInCloud(v);
const aggiorna = (chat, v, sessionId = 's1', doc = chat.ownerDocument) => separatore.aggiornaRigaAgenteInCloud(chat, v, { sessionId, document: doc });

test('G1-FE-01 — the start row names the model and says the task went to the cloud, in English and in Italian', () => {
  assert.equal(separatore.EVENTO_AGENTE_IN_CLOUD, 'talos.agente-in-cloud');
  conLingua('en', () => assert.equal(testo(partito()), 'Task handed to gpt-5.5 in the cloud'));
  conLingua('it', () => assert.equal(testo(partito()), 'Compito affidato a gpt-5.5 nel cloud'));
  // with no model id, the provider label the server sent; with neither, a plain name — never an empty agent
  conLingua('en', () => assert.equal(testo(partito({ agente: null })), 'Task handed to ChatGPT plan in the cloud'));
  conLingua('en', () => assert.equal(testo(partito({ agente: null, etichetta: null })), 'Task handed to A cloud agent in the cloud'));
});

test('G1-FE-02 — the end row: tokens and cost when the cost is a number; tokens only when it is not; never «$0» made up', () => {
  conLingua('en', () => {
    assert.equal(testo(concluso()), 'gpt-5.5 finished the task in the cloud · 1.5k tokens · $0.004');
    const senzaCosto = testo(concluso({ costoUsd: null }));
    assert.equal(senzaCosto, 'gpt-5.5 finished the task in the cloud · 1.5k tokens');
    assert.doesNotMatch(senzaCosto, /\$/u, 'no dollar sign when the cost is unknown');
    for (const costoUsd of [undefined, 'x', -1, Number.NaN, Infinity]) assert.doesNotMatch(testo(concluso({ costoUsd })), /\$/u, `costoUsd ${String(costoUsd)}`);
    assert.equal(testo(concluso({ token: null, costoUsd: null })), 'gpt-5.5 finished the task in the cloud', 'no tokens, no cost: the sentence alone');
    assert.equal(testo(concluso({ token: { ingresso: 0, uscita: 1 }, costoUsd: null })), 'gpt-5.5 finished the task in the cloud · 1 token');
    assert.equal(testo(concluso({ token: { ingresso: -5, uscita: 1 } })), 'gpt-5.5 finished the task in the cloud · $0.004', 'a broken token count is left out, not summed');
    assert.equal(testo(concluso({ esito: 'fermato', costoUsd: null })), 'gpt-5.5 stopped before finishing the task in the cloud · 1.5k tokens');
  });
  conLingua('it', () => {
    assert.equal(testo(concluso()), 'gpt-5.5 ha finito il compito nel cloud · 1,5k token · 0,004 $');
    assert.equal(testo(concluso({ costoUsd: null })), 'gpt-5.5 ha finito il compito nel cloud · 1,5k token');
  });
});

test('G1-FE-03 — an unknown shape draws nothing (an old reader ignores what it does not know)', () => {
  for (const v of [null, undefined, {}, partito({ version: 1 }), partito({ version: 3 }), partito({ fase: 'altro' }), partito({ childId: '' }), partito({ childId: 7 })]) {
    assert.equal(testo(v), null, JSON.stringify(v));
    const doc = documento();
    const chat = doc.createElement('div');
    assert.equal(aggiorna(chat, v), null);
    assert.equal(chat.children.length, 0);
  }
});

test('G1-FE-04 — the end updates the start row IN PLACE: one row per child, the separator grammar, no buttons', () => {
  const doc = documento();
  const chat = doc.createElement('div');
  conLingua('en', () => {
    const riga = aggiorna(chat, partito());
    assert.equal(riga.className, 'talos-window-note');
    const separatoreRiga = riga.querySelector('.talos-context-separator.talos-context-separator--window');
    assert.ok(separatoreRiga, 'the same separator as the local fallback and the ChatGPT sign-in rows');
    assert.equal(separatoreRiga.getAttribute('role'), 'status');
    assert.equal(riga.querySelectorAll('button, input, select').length, 0);
    assert.equal(riga.dataset.contextSession, 's1');
    assert.equal(aggiorna(chat, concluso()), riga, 'the end returns the same node');
    assert.equal(chat.querySelectorAll('[data-agente-in-cloud]').length, 1);
    assert.equal(riga.textContent, 'gpt-5.5 finished the task in the cloud · 1.5k tokens · $0.004');
    // a second child is a second row; a start replayed after the end does not take the row back
    aggiorna(chat, partito({ childId: 'figlia-2', agente: 'openrouter:z-ai/glm-4.6' }));
    assert.equal(chat.querySelectorAll('[data-agente-in-cloud]').length, 2);
    aggiorna(chat, partito());
    assert.equal(riga.textContent, 'gpt-5.5 finished the task in the cloud · 1.5k tokens · $0.004');
  });
});

/* Come la chat ridisegna la storia: gli eventi durevoli della sessione, rigiocati nell'ordine in una colonna nuova */
function rigioca(eventi, sessionId, doc = documento()) {
  const chat = doc.createElement('div');
  for (const e of eventi) if (e.type === 'CUSTOM' && e.name === separatore.EVENTO_AGENTE_IN_CLOUD) aggiorna(chat, e.value, sessionId, doc);
  return chat;
}

test('G1-FE-05 — after a reload and after a session switch the row comes back once, with the end, and only in its own session', () => {
  const storiaA = [
    { type: 'RunStarted', runId: 'r1', threadId: 'A' },
    { type: 'CUSTOM', name: 'talos.agente-in-cloud', value: partito() },
    { type: 'CUSTOM', name: 'talos.agente-in-cloud', value: concluso({ costoUsd: null }) },
    { type: 'RunFinished', runId: 'r1' },
  ];
  const storiaB = [{ type: 'RunStarted', runId: 'r9', threadId: 'B' }, { type: 'RunFinished', runId: 'r9' }];
  conLingua('en', () => {
    const prima = rigioca(storiaA, 'A');
    const dopoRicarica = rigioca(storiaA, 'A');
    for (const chat of [prima, dopoRicarica]) {
      assert.equal(chat.querySelectorAll('[data-agente-in-cloud]').length, 1);
      assert.equal(chat.textContent, 'gpt-5.5 finished the task in the cloud · 1.5k tokens');
    }
    // switch to B: its column has no cloud row; back to A: the row is there again, once
    assert.equal(rigioca(storiaB, 'B').querySelectorAll('[data-agente-in-cloud]').length, 0);
    const ritorno = rigioca(storiaA, 'A');
    assert.equal(ritorno.querySelectorAll('[data-agente-in-cloud]').length, 1);
    assert.equal(ritorno.querySelector('[data-agente-in-cloud]').dataset.agenteInCloud, 'A|figlia-1');
  });
});

test('G1-FE-06 — the exported transcript: the end with the chat sentence, the start left out, an unknown shape kept as JSON', () => {
  conLingua('en', () => {
    assert.deepEqual(trascriviEventoInterno({ type: 'CUSTOM', name: 'talos.agente-in-cloud', value: concluso() }),
      { testo: 'gpt-5.5 finished the task in the cloud · 1.5k tokens · $0.004' });
    assert.deepEqual(trascriviEventoInterno({ type: 'CUSTOM', name: 'talos.agente-in-cloud', value: partito() }), { omesso: true });
    assert.equal(trascriviEventoInterno({ type: 'CUSTOM', name: 'talos.agente-in-cloud', value: { version: 9 } }), null);
  });
});

test('G1-FE-07 — every sentence exists in English and in Italian, keys without hyphens', () => {
  const chiavi = ['started', 'finished', 'stopped', 'tokensOne', 'tokensMany', 'cost', 'unnamed'].map((k) => `chat.cloudAgent.${k}`);
  for (const chiave of chiavi) {
    assert.equal(typeof TESTI.en[chiave], 'string', `en ${chiave}`);
    assert.equal(typeof TESTI.it[chiave], 'string', `it ${chiave}`);
    assert.doesNotMatch(chiave, /-/u);
  }
});
