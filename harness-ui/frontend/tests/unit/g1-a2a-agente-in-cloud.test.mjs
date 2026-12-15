/*
 * G1 A2a (13/12/2026), cure 028 (14/12/2026) — the cloud line in the chat: the durable `talos.agente-in-cloud` event (version 2)
 *   carries only data, and the interface writes the sentence in the language of the person who looks.
 *   ONE handler draws it: the one in `handleRealEvent` that calls `aggiornaRigaAgenteInCloud` (context-separator.js) and returns.
 *   A second handler further down (`creaRigaAgenteInCloud`, components/agente-in-cloud.js) never ran, because the first returns
 *   before it; its old test only matched its text, a false green. This test RUNS the live handler, taken from app.js as it is,
 *   on a column of a fake document: the row goes in the column, in English and in Italian, once per child on a replay, and the
 *   handler returns so nothing after it sees the event. Like Hermes (`agent/subagents/progress.py:121-129`, one method per event
 *   name, dispatched once at :453), one event has one handler: never a chain where a later branch is shadowed by an earlier one.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documento } from './aiuto-dom-blocchi.mjs'
import * as separatore from '../../src/components/context-separator.js'
import { impostaLingua } from '../../src/components/lingua.js'

const APP = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8')
const SEGUE = Symbol('the handler did not return: a later branch would see the event')

/* The whole `if (…) { … }` statement of the live handler, from the line that calls `aggiornaRigaAgenteInCloud(`. */
function gestoreVivo() {
  const chiamate = [...APP.matchAll(/aggiornaRigaAgenteInCloud\(colonna/gu)].map((m) => m.index)
  assert.equal(chiamate.length, 1, 'app.js calls aggiornaRigaAgenteInCloud on the column exactly once')
  const inizioRiga = APP.lastIndexOf('\n', chiamate[0]) + 1
  const inizio = APP.indexOf('if (', inizioRiga)
  assert.ok(inizio >= 0 && inizio < chiamate[0], 'the call sits inside an if statement on its line')
  let profondita = 0
  for (let i = APP.indexOf('{', inizio); i < APP.length; i += 1) {
    if (APP[i] === '{') profondita += 1
    else if (APP[i] === '}' && (profondita -= 1) === 0) return APP.slice(inizio, i + 1)
  }
  return assert.fail('the live handler has no closing brace')
}

/* Runs the handler with the real context-separator and a fake app around it; returns what the handler returned. */
function eseguiGestore(codice, evento, { colonna, sessionId = 's1', doc }) {
  const corpo = new Function('evento', 'colonnaConversazione', 'ROOT', 'state', 'document', 'inserisciRigaCompattazione',
    'aggiornaRigaAgenteInCloud', 'EVENTO_AGENTE_IN_CLOUD', 'SEGUE', `${codice}\nreturn SEGUE;`)
  return corpo(evento, () => colonna, () => null, { realSession: { id: sessionId } }, doc, (nodo) => colonna.append(nodo),
    separatore.aggiornaRigaAgenteInCloud, separatore.EVENTO_AGENTE_IN_CLOUD, SEGUE)
}

const evento = (value) => ({ type: 'CUSTOM', name: 'talos.agente-in-cloud', value })
const partito = (extra = {}) => ({ version: 2, fase: 'partito', childId: 'figlia-1', agente: 'chatgpt:gpt-5.5', ...extra })
const concluso = (extra = {}) => ({ ...partito(), fase: 'concluso', esito: 'concluso', token: { ingresso: 1200, uscita: 300 }, costoUsd: null, ...extra })

test('G1A2A-F-03 — the live handler in app.js draws the cloud row in the column, in the language of who looks, once per child', (t) => {
  t.after(() => impostaLingua('it'))
  assert.equal(separatore.EVENTO_AGENTE_IN_CLOUD, 'talos.agente-in-cloud')
  const codice = gestoreVivo()
  for (const [lingua, attesa] of [['en', 'Task handed to gpt-5.5 in the cloud'], ['it', 'Compito affidato a gpt-5.5 nel cloud']]) {
    impostaLingua(lingua)
    const doc = documento()
    const colonna = doc.createElement('div')
    assert.equal(eseguiGestore(codice, evento(partito()), { colonna, doc }), undefined, 'the handler returns: no later branch sees the event')
    const righe = colonna.querySelectorAll('[data-agente-in-cloud]')
    assert.equal(righe.length, 1, `${lingua}: one row in the column`)
    assert.equal(righe[0].textContent, attesa)
    assert.equal(righe[0].dataset.agenteInCloud, 's1|figlia-1', 'the row is keyed on the session of the app and the child')
  }
  impostaLingua('en')
  const doc = documento()
  const colonna = doc.createElement('div')
  // a replay of the history (reload, session switch): the start, the end, the start again — still one row, with the end
  for (const v of [partito(), concluso(), partito()]) eseguiGestore(codice, evento(v), { colonna, doc })
  assert.equal(colonna.querySelectorAll('[data-agente-in-cloud]').length, 1)
  assert.equal(colonna.textContent, 'gpt-5.5 finished the task in the cloud · 1.5k tokens')
  eseguiGestore(codice, evento(partito({ childId: 'figlia-2' })), { colonna, doc })
  assert.equal(colonna.querySelectorAll('[data-agente-in-cloud]').length, 2, 'a second child is a second row')
  // another event is not this handler's: it goes on to the branches after
  assert.equal(eseguiGestore(codice, { type: 'CUSTOM', name: 'talos.server-locale', value: partito() }, { colonna, doc }), SEGUE)
  assert.equal(colonna.querySelectorAll('[data-agente-in-cloud]').length, 2)
})

test('G1A2A-F-04 — app.js has one handler for the cloud event and no dead second one', () => {
  const codice = APP.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\/\/[^\n]*/gu, '')
  assert.equal([...codice.matchAll(/evento\.name === EVENTO_AGENTE_IN_CLOUD\b/gu)].length, 1, 'one branch on the event constant')
  // `ok(!test())`, not `doesNotMatch`: a failure would print the whole of app.js
  assert.ok(!/evento\.name === ['"`]talos\.agente-in-cloud['"`]/u.test(codice), 'no branch on the literal name')
  assert.ok(!/creaRigaAgenteInCloud|agente-in-cloud\.js/u.test(APP), 'the dead component is gone')
})
