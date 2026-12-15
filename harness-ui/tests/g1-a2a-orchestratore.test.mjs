/*
 * G1 A2a (13/12/2026) — sub-agents in groups, the new parameters of `delega_sottotask` and depth 3, in the ORCHESTRATOR.
 *   - a group's results reach the parent together, in one delivery (Hermes `tools/delegate_task_tool.py:139-182`, group `:171`);
 *   - the summaries of one delivery fit half of the parent's free space (Hermes `agent/subagents/results.py:166-169`, `:255-282`);
 *   - a malformed `forma_risultato` gets exactly one correction, then the raw text (Hermes `agent/subagents/child_run.py:568-608`);
 *   - `fork`: the child starts from the parent's history (Codex `multi_agents_spec.rs:657`, Claude Code `CHANGELOG.md:3351`);
 *   - depth 3 (Claude Code `CHANGELOG.md:7293`).
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { creaSubagentOrchestrator, LIMITE_PROFONDITA_DELEGA } from '../src/subagent-orchestrator.mjs'

const tick = () => new Promise((r) => setImmediate(r))
function vocePadre({ profonditaDelega = 0 } = {}) {
  return { cartella: '/padre', profonditaDelega, conclusa: false, padreId: null, modello: 'm', reasoning: 'high', permessi: null, permessiPerAttrezzo: null }
}
/* An orchestrator whose children stay open until the test closes them: `chiudi(i, detto)`. */
function scena({ spazioRimastoAlPadreFn, profonditaDelega = 0, conclusioneSubito = null, riprendiFn = null } = {}) {
  const sessioni = new Map([['padre-1', vocePadre({ profonditaDelega })]])
  const avvii = []
  const consegne = []
  const orch = creaSubagentOrchestrator({
    sessioni,
    cartellaEsisteFn: () => true,
    ...(spazioRimastoAlPadreFn ? { spazioRimastoAlPadreFn } : {}),
    ...(riprendiFn ? { riprendiFn } : {}),
    avviaESeguiFn: (opzioni) => {
      const id = opzioni.sessionId ?? `figlio-${avvii.length}`
      avvii.push(opzioni)
      if (!sessioni.has(id)) sessioni.set(id, { cartella: '/padre', padreId: 'padre-1', conclusa: false, eventi: [], task: opzioni.task })
      if (conclusioneSubito) conclusioneSubito(opzioni, avvii.length - 1)
      return { sessionId: id }
    },
    onFiglioConclusoFn: (payload) => consegne.push(payload),
  })
  const chiudi = (i, detto) => avvii[i].onConclusioneFn({ ok: true, esito: { detto, comeFinita: 'concluso' } })
  return { orch, sessioni, avvii, consegne, chiudi }
}

test('G1A2A-O-01 — a group of 5: no result reaches the parent before the last member ends, then all 5 together', async () => {
  const { orch, consegne, chiudi } = scena()
  for (let i = 0; i < 5; i++) {
    const r = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: `t${i}`, gruppoId: 'id-g1', gruppo: 'g1', gruppoTotale: 5, gruppoIndice: i })
    assert.equal(r.esito, 'avviato')
  }
  for (let i = 0; i < 4; i++) { chiudi(i, `fatto ${i}`); await tick() }
  assert.equal(consegne.length, 0, 'four of five ended: the group is still waiting for its last member')
  chiudi(4, 'fatto 4')
  await tick()
  assert.equal(consegne.length, 5, 'the whole group is delivered at once')
  assert.deepEqual(consegne.map((c) => c.risultato.gruppo), [0, 1, 2, 3, 4].map((indice) => ({ id: 'id-g1', nome: 'g1', totale: 5, indice })))
})

test('G1A2A-O-02 — a member refused before it starts does not keep the group waiting forever', async () => {
  const { orch, consegne, chiudi } = scena()
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', gruppoId: 'id-g2', gruppo: 'g2', gruppoTotale: 3, gruppoIndice: 0 })
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', gruppoId: 'id-g2', gruppo: 'g2', gruppoTotale: 3, gruppoIndice: 1 })
  orch.segnaMembroMancato({ sessionPadreId: 'padre-1', gruppoId: 'id-g2', gruppo: 'g2', gruppoTotale: 3, gruppoIndice: 2 })
  orch.segnaMembroMancato({ sessionPadreId: 'padre-1', gruppoId: 'id-g2', gruppo: 'g2', gruppoTotale: 3, gruppoIndice: 2 }) // idempotent
  chiudi(0, 'uno')
  await tick()
  assert.equal(consegne.length, 0)
  chiudi(1, 'due')
  await tick()
  assert.equal(consegne.length, 2)
})

test('G1A2A-O-03 — 10 big summaries together stay within half of the parent\'s free space; the full text stays on the child', async () => {
  const spazio = 100_000
  const { orch, sessioni, consegne, chiudi } = scena({ spazioRimastoAlPadreFn: () => spazio })
  for (let i = 0; i < 10; i++) await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: `t${i}`, gruppoId: 'id-g3', gruppo: 'g3', gruppoTotale: 10, gruppoIndice: i })
  const grande = (i) => `${i}`.repeat(30_000)
  for (let i = 0; i < 10; i++) chiudi(i, grande(i))
  await tick()
  assert.equal(consegne.length, 10)
  const totale = consegne.reduce((s, c) => s + c.risultato.riassunto.length, 0)
  assert.ok(totale <= spazio / 2, `the group's summaries take ${totale} characters, more than half of ${spazio}`)
  for (const c of consegne) {
    assert.match(c.risultato.riassunto, /list_children/u)
    assert.ok(c.risultato.riassunto.includes(c.childId), 'the footer names the child to read in full')
    assert.equal(sessioni.get(c.childId).riassuntoDelegaIntero.length, 30_000, 'the whole text is kept on the child')
  }
})

test('G1A2A-O-04 — without the free-space reader a single delegation is delivered as before', async () => {
  const { orch, consegne, chiudi } = scena()
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  chiudi(0, 'z'.repeat(30_000))
  await tick()
  assert.equal(consegne[0].risultato.riassunto.length, 30_000)
})

test('G1A2A-O-09 — a full parent still gets a usable slice of each summary: the 2000-character floor (Hermes results.py:172)', async () => {
  const pieno = scena({ spazioRimastoAlPadreFn: () => 0 })
  await pieno.orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  pieno.chiudi(0, 'z'.repeat(30_000))
  await tick()
  const solo = pieno.consegne[0].risultato.riassunto.length
  assert.ok(solo <= 2000 && solo >= 1500, `no free space: the floor, not the static 24000 (got ${solo})`)
  const quasi = scena({ spazioRimastoAlPadreFn: () => 1000 })
  for (let i = 0; i < 10; i++) await quasi.orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: `t${i}`, gruppoId: 'id-g9', gruppo: 'g9', gruppoTotale: 10, gruppoIndice: i })
  for (let i = 0; i < 10; i++) quasi.chiudi(i, 'y'.repeat(30_000))
  await tick()
  assert.equal(quasi.consegne.length, 10)
  for (const c of quasi.consegne) assert.ok(c.risultato.riassunto.length >= 1500, `each summary keeps the floor (got ${c.risultato.riassunto.length})`)
})

test('G1A2A-O-05 — a malformed forma_risultato gets exactly ONE correction, then the raw text, never thrown away', async () => {
  const forma = JSON.stringify({ type: 'object', required: ['n'], properties: { n: { type: 'number' } } })
  const { orch, avvii, consegne } = scena({ conclusioneSubito: (opzioni, i) => opzioni.onConclusioneFn({ ok: true, esito: { detto: i === 0 ? 'not json' : '{"n": "three"}', comeFinita: 'concluso' } }) })
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't', formaRisultato: forma })
  await tick()
  assert.equal(avvii.length, 2, 'one start plus exactly one correction')
  assert.equal(avvii[1].sessionId, 'figlio-0', 'the correction goes to the same child')
  assert.match(avvii[1].task, /output contract/u)
  assert.equal(consegne.length, 1)
  assert.equal(consegne[0].risultato.schemaValido, false)
  assert.match(consegne[0].risultato.riassunto, /"n": "three"/u, 'the raw text reaches the parent')
  assert.ok(consegne[0].risultato.erroriSchema.some((e) => e.startsWith('$.n')))
})

test('G1A2A-O-06 — a correct answer after the correction is delivered as validated JSON', async () => {
  const forma = JSON.stringify({ type: 'object', required: ['n'], properties: { n: { type: 'number' } } })
  const { orch, avvii, consegne } = scena({ conclusioneSubito: (opzioni, i) => opzioni.onConclusioneFn({ ok: true, esito: { detto: i === 0 ? 'nope' : '```json\n{"n": 3}\n```', comeFinita: 'concluso' } }) })
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't', formaRisultato: forma })
  await tick()
  assert.equal(avvii.length, 2)
  assert.equal(consegne[0].risultato.schemaValido, true)
  assert.deepEqual(consegne[0].risultato.json, { n: 3 })
})

test('G1A2A-O-07 — depth 3 is allowed, depth 4 is refused with the same code', async () => {
  assert.equal(LIMITE_PROFONDITA_DELEGA, 3)
  const terza = await scena({ profonditaDelega: 2 }).orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  assert.equal(terza.esito, 'avviato')
  const quarta = await scena({ profonditaDelega: 3 }).orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 't' })
  assert.equal(quarta.esito, 'rifiutato')
  assert.equal(quarta.codice, 'DELEGATION_DEPTH_LIMIT')
  assert.equal(quarta.motivo, 'maximum delegation depth reached (limit 3)')
})

test('G1A2A-O-08 — contesto, sforzo and fork reach the child; fork starts it from the parent\'s history', async () => {
  const { orch, avvii } = scena()
  const storia = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'ciao' }, { role: 'assistant', content: 'ok' }]
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'scava', contesto: 'il file è a.js', sforzo: 'low', fork: true, storia })
  const v = avvii[0]
  assert.equal(v.task.contrattoDelega.contesto, 'il file è a.js')
  assert.equal(v.task.contrattoDelega.sforzo, 'low')
  assert.equal(v.task.contrattoDelega.fork, true)
  assert.equal(v.reasoningRichiesto, 'low')
  assert.match(v.task.consegna, /il file è a\.js/u)
  assert.deepEqual(v.messaggiIniziali, [...storia, { role: 'user', content: v.task.consegna }])
  // without fork the child starts fresh
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'altro', storia })
  assert.equal(avvii[1].messaggiIniziali, undefined)
})

/*
 * G1 A2a, second round (judge v3765) — the group key is the kernel's id for ONE call, never the name the model chose.
 *   Ported from the adversarial review (REV-O-01/02/03): two calls that reuse a name used to share one entry, so a result was lost
 *   or a group was delivered in pieces. The name stays a label (`risultato.gruppo.nome`).
 */
const membroDi = (gruppoId, gruppo, totale, indice) => ({ sessionPadreId: 'padre-1', task: `${gruppo}-${indice}`, gruppoId, gruppo, gruppoTotale: totale, gruppoIndice: indice })

test('G1A2A-O-10 (REV-O-01) — two calls with the SAME group name, interleaved: every result reaches the parent', async () => {
  const { orch, consegne, chiudi } = scena()
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-A', 'ricerca', 2, i)) // avvii 0,1
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-B', 'ricerca', 2, i)) // avvii 2,3
  for (const i of [0, 2, 1, 3]) { chiudi(i, `r${i}`); await tick() }
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto).sort(), ['r0', 'r1', 'r2', 'r3'])
  assert.deepEqual(consegne.map((c) => c.risultato.gruppo.nome), ['ricerca', 'ricerca', 'ricerca', 'ricerca'], 'the name stays as a label')
})

test('G1A2A-O-11 (REV-O-02) — a name reused after the first group was delivered: the second group still arrives in ONE delivery', async () => {
  const { orch, consegne, chiudi } = scena()
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-A', 'ricerca', 2, i))
  chiudi(0, 'a0'); chiudi(1, 'a1'); await tick()
  assert.equal(consegne.length, 2)
  for (const i of [0, 1, 2]) await orch.delegaSottoTask(membroDi('chiamata-B', 'ricerca', 3, i)) // avvii 2,3,4
  chiudi(4, 'b2'); await tick()
  assert.equal(consegne.length, 2, 'the last member of the second group waits for its siblings')
  chiudi(2, 'b0'); await tick()
  assert.equal(consegne.length, 2)
  chiudi(3, 'b1'); await tick()
  assert.deepEqual(consegne.slice(2).map((c) => c.risultato.riassunto), ['b0', 'b1', 'b2'], 'one delivery, in the order of the call')
})

test('G1A2A-O-12 (REV-O-03, control) — two groups with different names, interleaved: all four, two deliveries', async () => {
  const { orch, consegne, chiudi } = scena()
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-A', 'a', 2, i))
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-B', 'b', 2, i))
  for (const i of [0, 2, 1]) { chiudi(i, `r${i}`); await tick() }
  assert.equal(consegne.length, 2)
  chiudi(3, 'r3'); await tick()
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto).sort(), ['r0', 'r1', 'r2', 'r3'])
})

test('G1A2A-O-13 — a group name without the kernel id is never a key: the child is delivered alone, at once', async () => {
  const { orch, consegne, chiudi } = scena()
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'x', gruppo: 'ricerca', gruppoTotale: 2, gruppoIndice: 0 })
  chiudi(0, 'solo'); await tick()
  assert.equal(consegne.length, 1, 'nothing waits for a sibling that no call announced')
  assert.equal(consegne[0].risultato.gruppo, undefined)
  orch.segnaMembroMancato({ sessionPadreId: 'padre-1', gruppo: 'ricerca', gruppoTotale: 2, gruppoIndice: 1 }) // no id: a no-op
  assert.equal(consegne.length, 1)
})

/* A member paused by the person, then resumed: `riprendiFn` keeps the new run's `onConclusioneFn` for the test. */
function scenaConRipresa() {
  const riprese = []
  const s = scena({ riprendiFn: (childId, consegna, { onConclusioneFn }) => { riprese.push({ childId, onConclusioneFn }); return { sessionId: childId } } })
  const pausa = (i) => s.avvii[i].onConclusioneFn({ ok: true, esito: { detto: 'fermo', comeFinita: 'in-pausa' } })
  const riprendi = (childId) => {
    s.sessioni.get(childId).conclusa = true
    assert.equal(s.orch.riprendiFiglia({ childId, azione: 'resume' }).esito, 'ripresa')
    return riprese.at(-1)
  }
  return { ...s, pausa, riprendi }
}

test('G1A2A-O-14 — a paused member that ends AFTER its group was delivered still reaches the parent, alone', async () => {
  const { orch, consegne, chiudi, pausa, riprendi } = scenaConRipresa()
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-P', 'p', 2, i))
  pausa(0); await tick()
  chiudi(1, 'r1'); await tick()
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto), ['r1'], 'a pause does not hold the group: the others are delivered')
  const ripresa = riprendi('figlio-0')
  ripresa.onConclusioneFn({ ok: true, esito: { detto: 'r0 dopo la pausa', comeFinita: 'concluso' } }); await tick()
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto), ['r1', 'r0 dopo la pausa'], 'the late result is not lost')
})

test('G1A2A-O-15 — a paused member resumed and ended BEFORE its sibling: its real result replaces the pause in the group', async () => {
  const { orch, consegne, chiudi, pausa, riprendi } = scenaConRipresa()
  for (const i of [0, 1]) await orch.delegaSottoTask(membroDi('chiamata-Q', 'q', 2, i))
  pausa(0); await tick()
  riprendi('figlio-0').onConclusioneFn({ ok: true, esito: { detto: 'r0 ripreso', comeFinita: 'concluso' } }); await tick()
  assert.equal(consegne.length, 0, 'still waiting for the sibling')
  chiudi(1, 'r1'); await tick()
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto), ['r0 ripreso', 'r1'], 'both results, in one delivery')
})

/* Found while curing round 2: when the ORCHESTRATOR itself refuses a member (a bad mode, the depth limit, a missing folder), the
   release went through `segnaMembroMancato` with the member's own fields ({id, totale, indice}), which that function does not read,
   so nothing was released and the group waited forever: the two results that did arrive never reached the parent. */
test('G1A2A-O-16 — a member the orchestrator refuses releases its place: the others are delivered', async () => {
  const { orch, consegne, chiudi } = scena()
  const membro = (i, extra = {}) => ({ sessionPadreId: 'padre-1', task: `t${i}`, gruppoId: 'id-g16', gruppo: 'g16', gruppoTotale: 3, gruppoIndice: i, ...extra })
  assert.equal((await orch.delegaSottoTask(membro(0))).esito, 'avviato')
  const rifiutato = await orch.delegaSottoTask(membro(1, { modalita: 'ovunque' }))
  assert.equal(rifiutato.codice, 'DELEGATION_MODE_INVALID', 'premise: the orchestrator refuses this member')
  assert.equal((await orch.delegaSottoTask(membro(2))).esito, 'avviato')
  chiudi(0, 'r0')
  await tick()
  assert.equal(consegne.length, 0, 'one of the two started members is still running')
  chiudi(1, 'r2')
  await tick()
  assert.deepEqual(consegne.map((c) => c.risultato.riassunto), ['r0', 'r2'], 'the refused member does not hold the group')
})
