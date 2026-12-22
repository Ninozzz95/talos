import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { montaProviderRetry } from '../../src/components/provider-retry.js';

/*
 * 0.2.9, live user test of 19/12/2026 (prova-utente-029, chat-15 and chat-16): the ChatGPT plan answered 429 «limite-del-piano» on a
 *   FOLLOW-UP («Seguito») of a stopped chat. The server wrote the right events (RunStarted 18, provider-retry attesa 19 with retryAt,
 *   invio 20, attesa 22), but for 1923 s the screen showed only «Ci sta mettendo più del solito — resta in attesa…»: no limit card,
 *   no resume time. The first follow-up of the same chat (RunStarted 5, attesa 6) had the card.
 *   Cause: the follow-up path calls `nuovaGenerazioneSessione({ continua: true })`, which ran `providerRetryUi.reset()` and threw away
 *   the run the card follows; the stream is then reopened AFTER the last sequence seen (`dopo: ultimaSequenzaVista(...)`). When the
 *   RunStarted had already arrived on the old stream (a race), the new stream starts at the wait event, whose run the card no
 *   longer knows: it is dropped, and so is every later wait of that run.
 *   The owner decision of 11/10 keeps the automatic wait («riprova ogni 30 minuti, visibile, Limite del piano raggiunto · riprovo
 *   alle HH:MM, con un pulsante per smettere»): the card must be on screen DURING the wait.
 * The events below are copied from the live session file (sessions/647a966a-….jsonl, sequences 18-22).
 */

const QUI = fileURLToPath(new URL('.', import.meta.url));
const APP = readFileSync(`${QUI}../../src/legacy/app.js`, 'utf8');

/** The statement of `nuovaGenerazioneSessione` that touches the retry card, run as the app runs it. */
function passoDellaNuovaGenerazione() {
  const inizio = APP.indexOf('function nuovaGenerazioneSessione(');
  assert.ok(inizio > 0, 'nuovaGenerazioneSessione is in app.js');
  const corpo = APP.slice(inizio, APP.indexOf('\n  }\n', inizio));
  const righe = corpo.split('\n').filter((riga) => /providerRetryUi\./u.test(riga)).map((riga) => riga.replace(/\/\/.*$/u, '').trim());
  assert.equal(righe.length, 1, 'one statement of nuovaGenerazioneSessione touches the retry card');
  return new Function('continua', 'providerRetryUi', righe[0]);
}

class Nodo {
  constructor(tag) { this.tagName = tag; this.className = ''; this.dataset = {}; this.figli = []; this.padre = null; this.attributi = {}; this._testo = ''; }
  get isConnected() { let n = this; while (n.padre) n = n.padre; return n.radice === true; }
  get textContent() { return this._testo + this.figli.map((f) => f.textContent).join(''); }
  set textContent(v) { this._testo = String(v); }
  setAttribute(k, v) { this.attributi[k] = String(v); }
  getAttribute(k) { return this.attributi[k] ?? null; }
  append(...figli) { for (const f of figli) { f.remove(); f.padre = this; this.figli.push(f); } }
  remove() { if (this.padre) this.padre.figli = this.padre.figli.filter((f) => f !== this); this.padre = null; }
  *tutti() { for (const f of this.figli) { yield f; yield* f.tutti(); } }
  querySelector(sel) {
    for (const n of this.tutti()) {
      if (sel.startsWith('.') && n.className.split(/\s+/u).includes(sel.slice(1))) return n;
      const attr = /^\[data-([a-z-]+)\]$/u.exec(sel);
      if (attr && Object.hasOwn(n.dataset, attr[1].replace(/-([a-z])/gu, (_, c) => c.toUpperCase()))) return n;
    }
    return null;
  }
}

const RUN = '0dfd3bdd-59b4-445e-8305-929cc82998d2';
const THREAD = '53f9f343-50f7-4a59-a220-6ac6a7af3b32';
const RICHIESTA = '0c906d0e-2f3a-44de-965f-13be123c20b6';
const ADESSO = Date.now();
const runStarted = { type: 'RunStarted', threadId: THREAD, runId: RUN, input: { consegna: 'Rispondi solo con la parola: ARANCIA', seguito: true, autore: 'persona' }, _sequenza: 18 };
const attesa = (tentativo, sequenza) => ({ type: 'CUSTOM', name: 'talos.provider-retry', _sequenza: sequenza, value: {
  schema: 'talos.provider-retry.v1', threadId: THREAD, runId: RUN, requestId: RICHIESTA, giro: 0, fase: 'attesa', modello: 'chatgpt:gpt-5.6-luna',
  tentativo, tentativiMassimi: 11, httpStatus: 429, attesaMs: 1_800_000, retryAt: ADESSO + 1_800_000, motivo: 'limite-del-piano' } });
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };

function monta() {
  const radice = new Nodo('main'); radice.radice = true;
  const conversazione = new Nodo('div'); radice.append(conversazione);
  let bollaNascosta = 0;
  const doc = { createElement: (tag) => new Nodo(tag) };
  const ui = montaProviderRetry({ contenitore: () => conversazione, onShow: () => { bollaNascosta++; }, document: doc });
  return { ui, carta: () => conversazione.querySelector('[data-provider-retry]'), bollaNascosta: () => bollaNascosta };
}

test('LIMITE-SEGUITO-01: the RunStarted came on the old stream, the reopened stream starts at the wait: the limit card shows with its time', () => {
  const { ui, carta, bollaNascosta } = monta();
  const passo = passoDellaNuovaGenerazione();
  /* the follow-up starts on the stream still open: the RunStarted arrives live */
  ui.evento(runStarted, { inReplay: false, attivo: true });
  /* the POST /resume answers: same chat, new generation (`continua: true`), stream reopened after sequence 18 */
  passo(true, ui);
  ui.sospendi(); // source.onopen
  ui.evento(attesa(2, 19), { inReplay: true, attivo: true });
  ui.evento(CONFINE, { inReplay: false, attivo: true });
  try {
    const nodo = carta();
    assert.ok(nodo, 'the plan-limit card is on screen during the 30-minute wait, not «Ci sta mettendo più del solito»');
    assert.match(nodo.textContent, /Usage limit reached|Limite d.uso raggiunto/u);
    assert.match(nodo.textContent, /\d{1,2}[:.]\d{2}/u, 'the card says when the run resumes');
    assert.ok(bollaNascosta() >= 1, 'the card replaces the wait bubble');
    /* the next wait of the same run (attempt 3, after the sign-in renewal) still reaches the card */
    ui.evento(attesa(3, 22), { inReplay: false, attivo: true });
    assert.match(carta()?.textContent ?? '', /(tentativo|attempt) 2 (di|of) 10/u, 'kernel attempt 3 is the second retry');
  } finally { ui.reset(); }
});

test('LIMITE-SEGUITO-02: a new chat (`continua: false`) still forgets the card of the chat it leaves', () => {
  const { ui, carta } = monta();
  const passo = passoDellaNuovaGenerazione();
  ui.evento(CONFINE, { inReplay: false, attivo: true });
  ui.evento(runStarted, { inReplay: false, attivo: true });
  ui.evento(attesa(2, 19), { inReplay: false, attivo: true });
  assert.ok(carta(), 'the card is up in the chat being left');
  passo(false, ui);
  assert.equal(carta(), null, 'leaving the chat hides it');
  ui.sospendi();
  ui.evento(CONFINE, { inReplay: false, attivo: true });
  assert.equal(carta(), null, 'the other chat does not inherit the old run');
  ui.reset();
});

test('LIMITE-SEGUITO-03: after a follow-up the card never shows during the replay of the reopened stream', () => {
  const { ui, carta } = monta();
  const passo = passoDellaNuovaGenerazione();
  ui.evento(runStarted, { inReplay: false, attivo: true });
  passo(true, ui);
  ui.sospendi();
  ui.evento(attesa(2, 19), { inReplay: true, attivo: true });
  assert.equal(carta(), null, 'history is not live');
  ui.evento(CONFINE, { inReplay: false, attivo: false });
  assert.equal(carta(), null, 'a run that is not alive shows no card');
  ui.reset();
});
