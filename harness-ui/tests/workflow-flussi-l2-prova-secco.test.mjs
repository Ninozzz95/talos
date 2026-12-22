/*
 * G1 flows, lot L2, piece c (17/12/2026, contract AVVISO-MOBILE-CLI-PERFORMANCE-NUCLEO-G1-FLUSSI-L2, judge decision
 * DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI condition 3): the dry run of a workflow program. It runs in the SAME QuickJS sandbox as
 * the real run (no files, no network), with a fake host that only counts agent calls, and short CPU, wall-clock and call caps:
 * an endless loop ends in a refusal with a reason, never in a stuck server.
 * Sources: pi-mono-2026-12-02/packages/codemode/test/sandbox.test.ts:588-592 (a synchronous infinite loop ends on timeout);
 * hermes-agent-2026-12-02/agent/curator.py:269 (the dry run is a report-only pass).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { LIMITI_PROVA_SECCO, improntaProgramma, provaASecco } from '../src/workflow/flussi-prova.mjs'

const CON_TEMPO = { timeout: 30_000 }
const meta = (maxAgents, extra = '') => `export const meta = { name: 'probe', description: 'dry run probe', maxAgents: ${maxAgents}${extra} }\n`

test('FL2-C-01: a valid program gives phases, min and max agents, the estimated cost and a stable sha256 fingerprint', CON_TEMPO, async () => {
  const programma = meta(6, ", phases: [{ title: 'Read' }]") + [
    "phase('Read')",
    "const parts = await parallel(args.files.map((f) => () => agent('read ' + f)))",
    "phase('Write')",
    "await agent('write a summary of ' + parts.length + ' parts')",
    'return parts.length',
  ].join('\n')
  const esito = await provaASecco({ programma, argomenti: { files: ['a', 'b', 'c'] }, stimaPerAgenteUsd: 0.02 })
  assert.equal(esito.ok, true, JSON.stringify(esito))
  assert.deepEqual(esito.fasi, ['Read', 'Write'])
  assert.equal(esito.agentiMin, 4)
  assert.equal(esito.agentiMax, 6)
  assert.equal(esito.costoStimato.minUsd, 0.08)
  assert.equal(esito.costoStimato.maxUsd, 0.12)
  const atteso = createHash('sha256').update(programma, 'utf8').digest('hex')
  assert.equal(esito.impronta, atteso)
  assert.equal(improntaProgramma(programma), atteso)
  const ancora = await provaASecco({ programma, argomenti: { files: ['a', 'b', 'c'] }, stimaPerAgenteUsd: 0.02 })
  assert.equal(ancora.impronta, esito.impronta, 'the fingerprint is stable')
  // Different arguments change what the program does, never its fingerprint.
  const altri = await provaASecco({ programma, argomenti: { files: ['a'] }, stimaPerAgenteUsd: 0.02 })
  assert.equal(altri.impronta, esito.impronta)
  assert.equal(altri.agentiMin, 2)
})

test('FL2-C-02: an endless loop is refused with a reason within the dry-run CPU cap, no agent is called', CON_TEMPO, async () => {
  assert.ok(LIMITI_PROVA_SECCO.maxCpuMs <= 2_000, 'the dry run has a short CPU cap')
  let chiamate = 0
  const t0 = performance.now()
  const esito = await provaASecco({ programma: meta(3) + 'while (true) {}', onChiamata: () => { chiamate += 1 } })
  const ms = performance.now() - t0
  assert.equal(esito.ok, false)
  assert.equal(esito.motivo, 'WORKFLOW_PROGRAM_CPU_LIMIT')
  assert.match(esito.messaggio, /CPU/)
  assert.equal(esito.agentiMin, 0)
  assert.equal(chiamate, 0)
  assert.ok(ms < LIMITI_PROVA_SECCO.maxCpuMs + 4_000, `ended in ${ms} ms`)
  assert.equal(typeof esito.impronta, 'string')
})

test('FL2-C-03: a program that never settles is refused at once, and the wall-clock cap is short', CON_TEMPO, async () => {
  assert.ok(LIMITI_PROVA_SECCO.maxWallMs <= 30_000, 'the dry run has a short wall-clock cap')
  const t0 = performance.now()
  // The sandbox sees no call in flight and nothing left to run: it ends the run as stalled, it never waits for the wall cap.
  const esito = await provaASecco({ programma: meta(3) + 'await new Promise(() => {})\nreturn 1' })
  assert.equal(esito.ok, false)
  assert.equal(esito.motivo, 'WORKFLOW_PROGRAM_STALLED')
  assert.ok(performance.now() - t0 < LIMITI_PROVA_SECCO.maxWallMs, 'refused before the wall-clock cap')
  // A caller may only ask for shorter caps, never longer ones.
  const lungo = await provaASecco({ programma: meta(3) + 'while (true) {}', caps: { maxCpuMs: 600_000 } })
  assert.equal(lungo.motivo, 'WORKFLOW_PROGRAM_CPU_LIMIT')
  assert.ok(lungo.cpuMs < LIMITI_PROVA_SECCO.maxCpuMs + 1_000, `cpu ${lungo.cpuMs} ms`)
})

test('FL2-C-04: more agent calls than the cap are refused with a reason', CON_TEMPO, async () => {
  const programma = meta(3) + 'for (let i = 0; i < 10; i++) await agent(\'step \' + i)\nreturn 1'
  const esito = await provaASecco({ programma })
  assert.equal(esito.ok, false)
  assert.equal(esito.motivo, 'WORKFLOW_PROGRAM_AGENT_CAP')
  assert.match(esito.messaggio, /maxAgents/)
  assert.equal(esito.agentiMin, 4, 'the refused call is counted: the program asked for it')
  // An endless loop of agent calls is the same refusal, never a stuck dry run.
  const infinito = await provaASecco({ programma: meta(5) + "while (true) await agent('again')" })
  assert.equal(infinito.ok, false)
  assert.equal(infinito.motivo, 'WORKFLOW_PROGRAM_AGENT_CAP')
})

test('FL2-C-05: the fake host never reaches a model or a process, and spends nothing', CON_TEMPO, async () => {
  const viste = []
  const programma = meta(4) + "const r = await agent('look', { label: 'first', model: 'gpt-5' })\nlog(typeof r)\nreturn r"
  const esito = await provaASecco({ programma, onChiamata: (c) => viste.push(c) })
  assert.equal(esito.ok, true, JSON.stringify(esito))
  assert.equal(viste.length, 1)
  assert.equal(viste[0].prompt, 'look')
  assert.equal(viste[0].label, 'first')
  assert.equal(esito.spesoUsd, 0, 'a dry run spends nothing')
  assert.equal(typeof esito.cpuMs, 'number')
})

test('FL2-C-06: a broken program and wrong input are refusals, never throws', CON_TEMPO, async () => {
  const senzaMeta = await provaASecco({ programma: "await agent('x')" })
  assert.equal(senzaMeta.ok, false)
  assert.equal(senzaMeta.motivo, 'WORKFLOW_PROGRAM_INVALID')
  const vuoto = await provaASecco({ programma: 42 })
  assert.equal(vuoto.ok, false)
  assert.equal(vuoto.motivo, 'WORKFLOW_DRY_RUN_INVALID_INPUT')
  const lancia = await provaASecco({ programma: meta(2) + "throw new Error('boom')" })
  assert.equal(lancia.ok, false)
  assert.match(lancia.messaggio, /boom/)
  const stimaSbagliata = await provaASecco({ programma: meta(2) + 'return 1', stimaPerAgenteUsd: -1 })
  assert.equal(stimaSbagliata.ok, false)
  assert.equal(stimaSbagliata.motivo, 'WORKFLOW_DRY_RUN_INVALID_INPUT')
})
