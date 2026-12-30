/*
 * G1 flows L2, piece (e) (17/12/2026, contract AVVISO-MOBILE-CLI-PERFORMANCE-NUCLEO-G1-FLUSSI-L2 §5, owner rule 17): the card
 * count on 10 typical tasks, measured on the real kernel (talosLavora), the real write gate and the real session registry.
 *   - 8 read-only programs: 1 card each, 0 refusals; their identical relaunch after «always» (scope 'flusso'): 0 cards;
 *   - 2 programs whose children write: 1 program card (the second card arrives with L7) and the children keep their own
 *     cards (judge condition 2: the program «always» never covers a child) — measured on the write gate, On request level;
 *   - the root hears ONE message per run, at the end, and nothing before it.
 * Fake host, fake delegation runtime, no real model. Scaffolds copied from workflow-flussi-l2-carta / -esito.test.mjs.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora, verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { attendiScritture } from '../src/session-store.mjs'
import { FLUSSI_PER_IL_NUCLEO } from '../src/workflow/flussi-per-il-nucleo.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 60_000 }
const CONCLUSO = { role: 'assistant', content: 'done', tool_calls: [] }
const chiama = (programma) => ({ role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function',
  function: { name: 'workflow_run', arguments: JSON.stringify({ programma }) } }] })
const prog = (nome, corpo) => `export const meta = { name: '${nome}', description: '${nome}', maxAgents: 3 }\n${corpo}`

/* The 10 typical tasks: 8 read only, 2 whose children write (scrive: how many children write one file each). */
const COMPITI = [
  { nome: 'parallel-search', programma: prog('parallel-search', "phase('Search')\nawait parallel([() => agent('find a'), () => agent('find b'), () => agent('find c')])") },
  { nome: 'file-summary', programma: prog('file-summary', "phase('Read')\nconst s = await agent('summarise README')\nreturn s") },
  { nome: 'compare', programma: prog('compare', "phase('Compare')\nconst [a, b] = await parallel([() => agent('read v1'), () => agent('read v2')])\nreturn [a, b]") },
  { nome: 'review', programma: prog('review', "phase('Review')\nawait agent('review the diff')") },
  { nome: 'bug-hunt', programma: prog('bug-hunt', "phase('Hunt')\nawait parallel([() => agent('look at src'), () => agent('look at tests')])") },
  { nome: 'docs-check', programma: prog('docs-check', "phase('Docs')\nawait agent('check the docs against the code')") },
  { nome: 'dependency-audit', programma: prog('dependency-audit', "phase('Audit')\nawait agent('list the dependencies')") },
  { nome: 'test-map', programma: prog('test-map', "phase('Map')\nawait parallel([() => agent('map unit tests'), () => agent('map browser tests')])") },
  { nome: 'write-notes', scrive: 2, programma: prog('write-notes', "phase('Write')\nawait parallel([() => agent('write notes/a.md'), () => agent('write notes/b.md')])") },
  { nome: 'fix-typos', scrive: 2, programma: prog('fix-typos', "phase('Fix')\nawait parallel([() => agent('fix typos in a.md'), () => agent('fix typos in b.md')])") },
]

function rete(...risposte) {
  let i = 0
  return async () => {
    const corpo = { choices: [{ message: risposte[Math.min(i++, risposte.length - 1)] }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
    return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) }
  }
}
function ospite() {
  const avvii = []
  const fn = async (r) => {
    if (r.fase === 'anteprima') return { ok: true, avvio: true, azione: { nome: r.nome ?? 'x' } }
    if (r.fase === 'avvio') { avvii.push(r); return { ok: true, runId: `run-${avvii.length}`, stato: 'avviato' } }
    return { ok: false, messaggio: 'unexpected phase' }
  }
  return { avvii, fn }
}
/* The card channel: «sempre» writes the key the card carries, as rispondiApprovazione does with ambito 'flusso'. */
function carte(consensi, risposta) {
  const viste = []
  return { viste, fn: async (azione) => {
    viste.push(azione)
    if (risposta === 'sempre' && typeof azione.sempreFlusso === 'string') consensi.flussiSempre = [...(consensi.flussiSempre ?? []), azione.sempreFlusso]
    return risposta !== 'no'
  } }
}
async function corsaDelNucleo(cartella, compito, consensi, risposta) {
  const o = ospite()
  const c = carte(consensi, risposta)
  await talosLavora({ cartella, task: { consegna: compito.nome }, modello: 'm', chiave: 'k', fetchDiRete: rete(chiama(compito.programma), CONCLUSO),
    strumentiEstesi: ['workflow_run', 'workflow_guide'], flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: o.fn, chiediApprovazioneFn: c.fn, consensiSessione: consensi })
  return { carte: c.viste.length, fermate: c.viste.length - (risposta === 'no' ? 0 : c.viste.length), avvii: o.avvii.length }
}

/* The children of a writing program: each writes one file in the project at the On request level, with the session consents
   that already hold the program «always». Every question the real gate asks is one card the person sees. */
async function carteDeiFigli(cartella, consensi, quanti) {
  let domande = 0
  for (let i = 0; i < quanti; i++) {
    const esito = await verificaPermessoScrittura({ tipo: 'shell', comando: `echo x > nota-${i}.md` }, {
      livelloAccesso: 'su-richiesta', cartella, consensiSessione: consensi,
      chiediApprovazioneFn: async () => { domande += 1; return true } })
    assert.ok(esito === true || esito?.ok !== false, `child write ${i} refused: ${JSON.stringify(esito)}`)
  }
  return domande
}

const MISURE = []

test('FL2-E-01 — 10 typical tasks: 8 reads 1 card each, their relaunch with «always» 0, the 2 writes 1 program card + the children cards', CON_TEMPO, async (t) => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-fl2e-'))
  t.after(() => rimuoviCartellaDiProva(radice))
  for (const [i, compito] of COMPITI.entries()) {
    const cartella = join(radice, `p${i}`)
    mkdirSync(cartella, { recursive: true })
    const consensi = {}
    const prima = await corsaDelNucleo(cartella, compito, consensi, 'sempre')
    const rilancio = await corsaDelNucleo(cartella, compito, consensi, 'si')
    const figli = compito.scrive ? await carteDeiFigli(cartella, consensi, compito.scrive) : 0
    MISURE.push({ compito: compito.nome, carte: prima.carte, rilancio: rilancio.carte, figli, fermate: prima.fermate + rilancio.fermate })
    assert.equal(prima.carte, 1, `${compito.nome}: one program card`)
    assert.equal(prima.avvii, 1, `${compito.nome}: the program started`)
    assert.equal(rilancio.carte, 0, `${compito.nome}: the identical relaunch after «always» shows no card`)
    assert.equal(rilancio.avvii, 1, `${compito.nome}: the relaunch started`)
    if (compito.scrive) assert.equal(figli, compito.scrive, `${compito.nome}: the program «always» covers no child write (condition 2)`)
  }
  assert.equal(MISURE.reduce((n, m) => n + m.carte, 0), 10)
  assert.equal(MISURE.reduce((n, m) => n + m.rilancio, 0), 0)
  assert.equal(MISURE.reduce((n, m) => n + m.fermate, 0), 0)
  console.log(`CARTE-10 ${JSON.stringify(MISURE)}`)
})

test('FL2-E-02 — 10 runs started from the root: no message before the end, exactly ONE message per run at the end', CON_TEMPO, async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-fl2e-store-'))
  const workflowDataRoot = mkdtempSync(join(tmpdir(), 'talos-fl2e-dati-'))
  const runs = []
  const corse = []
  const registry = createSessionRegistry({ cartellaStore,
    avviaSessioneFn(input) { runs.push(input); input.onEvento({ type: 'RunStarted', threadId: `t${runs.length}`, runId: `r${runs.length}` }); return new Promise(() => {}) },
    preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task', consegna: 'delega' } }),
    modello: 'm', chiave: 'k', cartellaEsisteFn: () => true, coordinazione: true,
    flussiDelProgramma: { workflowDataRoot, eseguiProgrammaFn: () => new Promise((resolve) => { corse.push(resolve) }) } })
  t.after(async () => {
    await registry.chiudi?.()
    try { await attendiScritture({ cartellaStore }) } catch { /* cleanup anyway */ }
    rimuoviCartellaDiProva(cartellaStore)
    rimuoviCartellaDiProva(workflowDataRoot)
  })
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale' })
  for (let i = 0; i < 300 && !runs[0]; i++) await new Promise((r) => setTimeout(r, 10))
  const esiti = () => (registry.statoCoda(sessionId)?.voci ?? []).filter((m) => m.origine === 'workflow')
  const ids = []
  /* Cure C1 (judge re-read L2, MEDIO 4b): one program run at a time per root, so the 10 runs go one after the other; each is
     silent while it runs and says its end once. */
  for (const [n, compito] of COMPITI.entries()) {
    const r = await runs[0].onFlussoFn({ fase: 'avvio', programma: compito.programma, argomenti: null, nome: compito.nome, toolCallId: `c-${compito.nome}`,
      impronta: 'e'.repeat(64), stima: { fasi: ['uno'], agentiMin: 1, agentiMax: 3, costoStimato: { minUsd: 0.01, maxUsd: 0.1 } }, carta: 'persona' })
    assert.equal(r.ok, true, JSON.stringify(r))
    ids.push(r.runId)
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(esiti().length, n, 'no intermediate message to the root')
    corse[n]({ outcome: 'ok', value: 'done' })
    for (let i = 0; i < 300 && esiti().length < n + 1; i++) await new Promise((r) => setTimeout(r, 10))
  }
  await new Promise((r) => setTimeout(r, 150))
  const perRun = ids.map((id) => esiti().filter((m) => m.runId === id).length)
  console.log(`MESSAGGI-10 ${JSON.stringify(perRun)}`)
  assert.deepEqual(perRun, Array(10).fill(1))
})
