/**
 * EV-1 lot F2 (judge, 14/12/2026, the strict option on the three open questions of lot F):
 *   1. in a turn born from a creation EVERY tool that is not a Plan read asks the person's card, at every call and at every level,
 *      Full access included: one gate in `eseguiChiamata`, a `CARTA_SEMPRE` card that no automatic yes covers;
 *   2. computer_use is one of them; with nobody to show the card to, it is refused;
 *   3. a message born from a creation stays so when it is retried or edited and sent again (the fork carries the origin), and the
 *      origin is read from the turn itself in the registry (RunStarted.input), not from an in-memory list of run ids.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { STRUMENTI_ESTESI_PREDEFINITI, createSessionRegistry } from '../src/session-registry.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CARTA_SEMPRE = Symbol.for('talos.cartaSempre')
const ORIGINE = Object.freeze({ tipo: 'creazione', id: 'crz_abcdef12', versione: 2 })
function cartella(t, prefisso = 'talos-ev1f2-') {
  const c = mkdtempSync(join(tmpdir(), prefisso))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
const chiama = (id, nome, argomenti) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } })
async function giro(c, risposte, { risposta = true, ...extra } = {}) {
  let n = 0
  const carte = []
  const r = await talosLavora({
    cartella: c, task: { consegna: 'creazioni' }, modello: 'x', chiave: 'y', strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI],
    fetchDiRete: async () => {
      const prossima = risposte[n++]
      const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
      return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
    },
    chiediApprovazioneFn: async (azione) => { carte.push(azione); return risposta },
    ...extra,
  })
  return { esito: (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? '', carte }
}

test('EV1F2-01 a creation-born turn in Full access: a write asks a card that no automatic yes covers; no → nothing written; reads ask nothing', async (t) => {
  const c = cartella(t)
  const scrivi = (id, f) => chiama(id, 'scrivi', { percorso: f, contenuto: 'x' })
  const persona = await giro(c, [scrivi('a', 'persona.txt')], { livelloAccesso: 'accesso-pieno' })
  assert.equal(persona.carte.length, 0, 'premise: Full access writes for the person with no card')
  assert.equal(existsSync(join(c, 'persona.txt')), true)
  const no = await giro(c, [scrivi('a', 'crz.txt'), chiama('b', 'shell', { comando: 'echo hi' }), chiama('l', 'leggi', { percorso: 'persona.txt' })],
    { livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE, risposta: false })
  assert.equal(existsSync(join(c, 'crz.txt')), false, 'nothing is written without the yes')
  assert.match(no.esito('a'), /^(REFUSED|DECLINED)\./u)
  assert.match(no.esito('b'), /^(REFUSED|DECLINED)\./u)
  assert.deepEqual(no.carte.map((x) => [x.nome, x[CARTA_SEMPRE] === true]), [['scrivi', true], ['shell', true]], 'one always-card per changing call; the read asks none')
  assert.doesNotMatch(no.esito('l'), /^REFUSED\./u)
  const si = await giro(c, [scrivi('a', 'crz.txt')], { livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE })
  assert.equal(si.carte.length, 1, 'with the yes: one card, not two')
  assert.equal(existsSync(join(c, 'crz.txt')), true)
  const nessuno = await giro(c, [scrivi('a', 'nessuno.txt')], { livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE, chiediApprovazioneFn: undefined })
  assert.match(nessuno.esito('a'), /^REFUSED\. .*creation/u)
  assert.equal(existsSync(join(c, 'nessuno.txt')), false)
})

test('EV1F2-02 computer_use in a creation-born turn always asks, Full access too; with no card to show it is refused and never runs', async (t) => {
  const c = cartella(t)
  const corse = []
  const base = { livelloAccesso: 'accesso-pieno', strumentiEstesi: [...STRUMENTI_ESTESI_PREDEFINITI, 'computer_use'], vedeImmaginiFn: () => true,
    onComputerUseFn: async (_nome, a) => { corse.push(a.task); return { ok: true, testo: 'fatto sullo schermo' } } }
  const cu = (id) => chiama(id, 'computer_use', { task: 'apri il blocco note' })
  const persona = await giro(c, [cu('a')], base)
  assert.deepEqual([persona.carte.length, corse.length], [0, 1], 'premise: in Full access the person\'s computer_use runs with no kernel card')
  const no = await giro(c, [cu('a')], { ...base, origineDelGiro: ORIGINE, risposta: false })
  assert.equal(no.carte.length, 1)
  assert.equal(no.carte[0][CARTA_SEMPRE], true)
  assert.match(no.esito('a'), /^(REFUSED|DECLINED)\./u)
  const senzaCarta = await giro(c, [cu('a')], { ...base, origineDelGiro: ORIGINE, chiediApprovazioneFn: undefined })
  assert.match(senzaCarta.esito('a'), /^REFUSED\. .*creation/u)
  assert.equal(corse.length, 1, 'computer_use never ran in the creation turns')
})

/* the registry with a fake model, as in riprendi-198-199: RunStarted carries the task as its input, like the kernel */
function banco(t) {
  const giri = []
  const contesti = []
  const registro = createSessionRegistry({
    cartellaStore: cartella(t, 'talos-ev1f2-reg-'), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: 'C:/progetto', comandoProva: null, task: { id: 'task', consegna: 'c' } }),
    ospiteCreazioniFn: (_a, contesto) => { contesti.push(contesto); return { ok: true, testo: 'ok' } },
    avviaSessioneFn: (input) => {
      const runId = `r${giri.length + 1}`
      giri.push(input)
      input.onEvento({ type: 'RunStarted', threadId: 't', runId, input: input.task })
      input.onEvento({ type: 'RunFinished', threadId: 't', runId, outcome: { type: 'success' } })
      return Promise.resolve({ ok: true, esito: { comeFinita: 'concluso', messaggiFinali: [...(input.messaggiIniziali ?? [{ role: 'system', content: 's' }, { role: 'user', content: 'c' }]), { role: 'assistant', content: `risposta ${runId}` }] } })
    },
  })
  t.after(() => registro.chiudi?.())
  return { registro, giri, contesti }
}
const passo = () => new Promise((r) => setTimeout(r, 20))

test('EV1F2-03 a creation-born message retried, or edited and sent again, is still a creation\'s: the kernel gets the origin, FONTE_NON_VALIDA sees it', async (t) => {
  const { registro, giri, contesti } = banco(t)
  const { sessionId } = registro.avvia('task', { permessiScelto: 'Full access', modalitaOperativaScelta: 'normale' })
  await passo()
  assert.equal(registro.riprendiDaCreazione(sessionId, 'cambia il tema in scuro', ORIGINE)?.erroreAvvio, undefined)
  await passo()
  assert.deepEqual(giri[1].origineDelGiro, ORIGINE)
  // 1) «Retry» of the creation turn: the same text sent again on a branch
  const ramo = registro.riprova(sessionId, { primaDelGiro: 'r2' })
  assert.equal(ramo.erroreAvvio, undefined, JSON.stringify(ramo))
  await passo()
  assert.deepEqual(giri.at(-1).origineDelGiro, ORIGINE, 'the retried creation message keeps its origin')
  const runDelRamo = `r${giri.length}`
  await giri.at(-1).onCreazioniFn?.({ action: 'list' }, { toolCallId: 'c1' })
  assert.deepEqual(contesti.at(-1).origineDelMessaggio(runDelRamo), ORIGINE, 'FONTE_NON_VALIDA on the retried turn')
  // 2) «Edit and send again»: the branch cut before the creation turn, then an edited text
  const taglio = registro.forka(sessionId, { primaDelGiro: 'r2' })
  assert.equal(taglio.erroreAvvio, undefined, JSON.stringify(taglio))
  await passo()
  const n = giri.length
  assert.equal(registro.resume(taglio.sessionId, 'cambia il tema in chiaro')?.erroreAvvio, undefined)
  for (let i = 0; i < 50 && giri.length === n; i += 1) await passo()
  assert.deepEqual(giri.at(-1).origineDelGiro, ORIGINE, 'the edited creation message keeps its origin')
  await giri.at(-1).onCreazioniFn?.({ action: 'list' }, { toolCallId: 'c2' })
  const contesto = contesti.at(-1)
  assert.deepEqual(contesto.origineDelMessaggio(`r${giri.length}`), ORIGINE)
  assert.deepEqual(contesto.origineDelMessaggio('m-inventato'), ORIGINE, 'an id the turn does not know is the current turn\'s, never the person\'s')
  // 3) the person's own turn after that is the person's again (one-shot), and a person's run id is never a creation's
  const m = giri.length
  for (let i = 0; i < 50 && registro.resume(taglio.sessionId, 'ora scrivo io')?.code === 'SESSION_NOT_READY'; i += 1) await passo()
  for (let i = 0; i < 50 && giri.length === m; i += 1) await passo()
  assert.equal(giri.at(-1).origineDelGiro, undefined)
  await giri.at(-1).onCreazioniFn?.({ action: 'list' }, { toolCallId: 'c3' })
  assert.equal(contesti.at(-1).origineDelMessaggio(`r${giri.length}`), null)
  assert.equal(contesti.at(-1).origineDelMessaggio('m-inventato'), null)
  // 4) the original session's person turn stays the person's
  assert.equal(contesti.at(-1).origineDelMessaggio('r1'), null)
})

test('WOW-ORIGIN-01 child_control', async (t) => {
  const c = cartella(t)
  const actions = ['resume', 'retry', 'continue', 'steer']
  const richieste = actions.map((action) => chiama(action, 'child_control', { action: ' ' + action.toUpperCase(), childId: 'f', message: 'riprendi' }))
  const fatte = []
  const canali = Object.fromEntries(actions.map((a) => [a + 'ChildFn', async () => { fatte.push(a); return { ok: true } }]))
  const opzioni = { ...canali, livelloAccesso: 'accesso-pieno', origineDelGiro: ORIGINE }
  const no = await giro(c, richieste, { ...opzioni, risposta: false })
  assert.deepEqual(fatte, [])
  assert.deepEqual(no.carte.map((x) => x[CARTA_SEMPRE]), actions.map(() => true))
  const si = await giro(c, richieste, opzioni)
  assert.deepEqual(fatte, actions)
  assert.equal(si.carte.length, 4)
})
