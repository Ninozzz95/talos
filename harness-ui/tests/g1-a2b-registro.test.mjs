/*
 * G1 A2b (13/12/2026) — worktrees, profiles, steer and continue in the REGISTRY, on REAL temporary git repositories.
 *   - two children in `modifica` in the same repo get two worktrees (Hermes `agent/subagents/worktree.py:1-8`; Claude Code
 *     `CHANGELOG.md:10658`); a clean one is removed, one with work is kept «to merge», and «Stop everything» deletes no work;
 *   - `steer` queues a correction for a LIVE child without stopping it (Hermes `tools/delegate_task_tool.py:186-194`; Codex
 *     `multi_agents_spec.rs:199` send_input); `continue` resumes a FINISHED child's own conversation;
 *   - a wrong id, another parent's child or a child the person stopped: an error, and nothing else moves;
 *   - profiles join the agents the parent can name, the project ones only in a trusted folder;
 *   - without `agentiDelega` (the CLI) nothing of this exists.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { createSessionRegistry } from '../src/session-registry.mjs'
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 60_000 }
const passo = () => new Promise((r) => setImmediate(r))
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
async function finche(condizione, tetto = 10_000) {
  const fine = Date.now() + tetto
  while (!(await condizione())) {
    if (Date.now() > fine) return false
    await pausa(20)
  }
  return true
}
function git(cwd, ...argomenti) {
  return execFileSync('git', argomenti, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function repoDiProva(t) {
  const r = realpathSync.native(cartellaDiProva('talos-g1a2b-reg-'))
  t.after(() => rimuoviCartellaDiProva(r))
  git(r, 'init', '-q')
  git(r, 'config', 'user.email', 'prova@example.invalid')
  git(r, 'config', 'user.name', 'Prova')
  git(r, 'config', 'commit.gpgsign', 'false')
  writeFileSync(join(r, 'a.txt'), 'uno\n')
  git(r, 'add', '.')
  git(r, 'commit', '-q', '-m', 'base')
  return r
}
const PROFILO = (nome, extra = '') => `---\nname: ${nome}\ndescription: Reviews the code for bugs.\ntools: leggi, cerca\neffort: high\n${extra}---\nRead only the files you are asked about.\n`

/** The bench of `riprendi-198-199.test.mjs`: a parent that delegates, children the test closes the way the kernel does. */
function bancoFiglie(t, { cartella, ...extra } = {}) {
  const avvii = []
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'z-ai/glm-5.3-flash', chiave: 'chiave-finta',
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => {
      let chiudi
      const attesa = new Promise((r) => { chiudi = r })
      const avvio = { input, consegna: input.task?.consegna ?? '' }
      avvio.ferma = () => { input.onEvento({ type: 'RunError', code: 'fermato', message: 'stopped' }); chiudi({ ok: false, esito: { detto: 'stopped', comeFinita: 'fermato' } }) }
      avvio.concludi = (detto = 'fatto') => { input.onEvento({ type: 'RunFinished', outcome: { type: 'success' }, result: { detto } }); chiudi({ ok: true, esito: { detto, comeFinita: 'concluso' } }) }
      avvii.push(avvio)
      input.onEvento({ type: 'RunStarted', threadId: `t${avvii.length}`, runId: `r${avvii.length}` })
      return attesa
    },
    ...extra,
  })
  const dove = cartella ?? realpathSync.native(cartellaDiProva('talos-g1a2b-reg-'))
  if (!cartella) t.after(() => rimuoviCartellaDiProva(dove))
  t.after(async () => {
    for (const a of avvii) { try { a.ferma() } catch { /* already closed */ } }
    try { await registro.chiudi?.({ attesaMassimaMs: 2_000 }) } catch { /* cleanup anyway */ }
  })
  const { sessionId } = registro.avviaLibero({ cartellaLibera: dove, consegna: 'delega', permessi: 'Full access' })
  const eventi = []
  t.after(registro.iscriviti(sessionId, (e) => eventi.push(e)))
  return { registro, avvii, sessionId, eventi, madre: () => avvii[0].input }
}
const DESKTOP = { agentiDelega: { cloudSpento: false } }

test('G1A2B-R-01 — steer reaches a LIVE child on its next turn and does not stop it', CON_TEMPO, async (t) => {
  const b = bancoFiglie(t, DESKTOP)
  const madre = b.madre()
  assert.equal(typeof madre.steerChildFn, 'function', 'the registry gives the kernel the steer door')
  const childId = (await madre.onDelega('leggi i file', undefined, { modalita: 'lettura' })).childId
  const figlia = b.avvii[1].input
  const esito = await madre.steerChildFn({ childId, message: 'look at b.js instead' })
  assert.equal(esito.steered, true)
  assert.equal(figlia.segnaleStop?.aborted ?? false, false, 'the child keeps working')
  assert.equal(b.avvii.length, 2, 'no new run: the correction waits in the child queue')
  const consegnato = figlia.codaMessaggiFn()
  assert.match(JSON.stringify(consegnato), /look at b\.js instead/u, 'the child sees it at its next turn')
})

test('G1A2B-R-02 — continue resumes a FINISHED child in its own conversation, with the new message', CON_TEMPO, async (t) => {
  const b = bancoFiglie(t, DESKTOP)
  const madre = b.madre()
  assert.equal(typeof madre.continueChildFn, 'function', 'the registry gives the kernel the continue door')
  const childId = (await madre.onDelega('leggi i file', undefined, { modalita: 'lettura' })).childId
  b.avvii[1].concludi(); await passo(); await passo()
  const esito = await madre.continueChildFn({ childId, message: 'now also check c.js' })
  assert.equal(esito.continued, true)
  assert.equal(b.avvii.length, 3)
  assert.equal(b.avvii[2].input.checkpointSessionId, childId, 'the same child, not a new one')
  assert.match(b.avvii[2].consegna, /now also check c\.js/u)
  /* a live child cannot be continued (that is what steer is for), and a steer on a finished child does nothing */
  const ancoraViva = await madre.continueChildFn({ childId, message: 'again' })
  assert.equal(ancoraViva.continued, false)
  assert.match(ancoraViva.reason, /use steer/u, 'the registry answers before the orchestrator, and says which door to use')
  b.avvii[2].concludi(); await passo(); await passo()
  assert.equal((await madre.steerChildFn({ childId, message: 'late' })).steered, false)
  assert.equal(b.avvii.length, 3)
})

test('G1A2B-R-03 — a wrong id, another parent\'s child, a child the person stopped: an error and no effect', CON_TEMPO, async (t) => {
  const b = bancoFiglie(t, DESKTOP)
  const madre = b.madre()
  const mia = (await madre.onDelega('leggi', undefined, { modalita: 'lettura' })).childId
  for (const childId of ['non-esiste', b.sessionId]) {
    assert.equal((await madre.steerChildFn({ childId, message: 'x' })).code, 'AGENT_CONTROL_FORBIDDEN')
    assert.equal((await madre.continueChildFn({ childId, message: 'x' })).code, 'AGENT_CONTROL_FORBIDDEN')
  }
  /* the grandchild belongs to the child, not to the parent */
  const figlia = b.avvii[1].input
  const nipote = (await figlia.onDelega('cerca', undefined, { modalita: 'lettura' })).childId
  assert.ok(nipote)
  assert.equal((await madre.steerChildFn({ childId: nipote, message: 'x' })).code, 'AGENT_CONTROL_FORBIDDEN')
  const avviiPrima = b.avvii.length
  /* the person stops the child: the model cannot continue it */
  assert.equal(b.registro.ferma(mia), true)
  b.avvii[1].ferma(); await passo(); await passo()
  const negata = await madre.continueChildFn({ childId: mia, message: 'go on' })
  assert.equal(negata.continued, false)
  assert.match(negata.reason, /person stopped/u)
  assert.equal(b.avvii.length, avviiPrima, 'nothing started')
  assert.equal(b.avvii[2].input.segnaleStop?.aborted ?? false, false, 'the grandchild was not touched')
})

test('G1A2B-R-04 — the caps hold for continue too: no restart past the concurrent children limit', CON_TEMPO, async (t) => {
  const b = bancoFiglie(t, { ...DESKTOP, limitiDelega: { figliConcorrenti: 1 } })
  const madre = b.madre()
  const prima = (await madre.onDelega('uno', undefined, { modalita: 'lettura' })).childId
  b.avvii[1].concludi(); await passo(); await passo()
  assert.equal((await madre.onDelega('due', undefined, { modalita: 'lettura' })).esito, 'avviato')
  const negata = await madre.continueChildFn({ childId: prima, message: 'more' })
  assert.equal(negata.continued, false)
  assert.match(negata.reason, /limit/u)
  assert.equal(b.avvii.length, 3)
})

test('G1A2B-R-05 — two children in modifica of one group in a git repo: two worktrees; clean ⇒ removed, with work ⇒ kept «to merge»', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const b = bancoFiglie(t, { ...DESKTOP, cartella: repo })
  const madre = b.madre()
  const gruppo = { gruppoId: 'chiamata-1', gruppo: 'lavori', gruppoTotale: 2, gruppoInModifica: 2 }
  assert.equal((await madre.onDelega('uno', undefined, { modalita: 'modifica', ...gruppo, gruppoIndice: 0 })).esito, 'avviato')
  assert.equal((await madre.onDelega('due', undefined, { modalita: 'modifica', ...gruppo, gruppoIndice: 1 })).esito, 'avviato')
  const [w1, w2] = [b.avvii[1].input.cartella, b.avvii[2].input.cartella]
  assert.notEqual(w1, w2)
  for (const w of [w1, w2]) {
    assert.ok(realpathSync(w).startsWith(join(repo, '.worktrees')), `${w} is inside the repo worktree folder`)
    assert.ok(existsSync(join(w, 'a.txt')), 'the worktree starts from the parent HEAD')
  }
  writeFileSync(join(w2, 'nuovo.txt'), 'lavoro\n')
  b.avvii[1].concludi()
  b.avvii[2].concludi()
  assert.ok(await finche(() => !existsSync(w1)), 'the clean worktree is removed')
  assert.ok(await finche(() => git(repo, 'branch', '--list', 'talos/figlia-*').split('\n').filter(Boolean).length === 1), 'its branch goes with it')
  assert.ok(existsSync(join(w2, 'nuovo.txt')), 'the one with work is kept')
  assert.ok(await finche(() => b.eventi.some((e) => e.name === 'talos.worktree-da-unire')), 'the parent hears of it')
  const { value } = b.eventi.find((e) => e.name === 'talos.worktree-da-unire')
  assert.equal(value.version, 1)
  assert.match(value.ramo, /^talos\/figlia-[0-9a-f]+$/u)
  assert.equal(value.sporco, true)
  assert.equal(value.testo, undefined, 'data, not a sentence: the interface writes it')
})

test('G1A2B-R-06 — «Stop everything» and closing the registry never delete a worktree with work', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const b = bancoFiglie(t, { ...DESKTOP, cartella: repo })
  const madre = b.madre()
  assert.equal((await madre.onDelega('scrivi', undefined, { modalita: 'modifica', isolamento: 'worktree' })).esito, 'avviato')
  const w = b.avvii[1].input.cartella
  mkdirSync(join(w, 'src'), { recursive: true })
  writeFileSync(join(w, 'src', 'lavoro.txt'), 'non perdermi\n')
  b.registro.fermaTutto(b.sessionId)
  b.avvii[1].ferma(); await passo(); await passo()
  await b.registro.chiudi?.({ attesaMassimaMs: 2_000 })
  assert.ok(existsSync(join(w, 'src', 'lavoro.txt')), 'the work is still there')
  assert.match(git(repo, 'worktree', 'list'), /talos\/figlia-/u)
})

test('G1A2B-R-07 — a read-only child never gets a worktree; a folder that is not a git repo stays a folder, with the reason', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const b = bancoFiglie(t, { ...DESKTOP, cartella: repo })
  const madre = b.madre()
  assert.equal((await madre.onDelega('leggi', undefined, { modalita: 'lettura', isolamento: 'worktree' })).esito, 'avviato')
  assert.equal(b.avvii[1].input.cartella, repo)
  const righe = (await madre.listChildrenFn({})).items
  assert.equal(righe[0].isolamento?.scelto, 'cartella')
  const semplice = bancoFiglie(t, DESKTOP)
  const m2 = semplice.madre()
  assert.equal((await m2.onDelega('scrivi', undefined, { modalita: 'modifica', isolamento: 'worktree' })).esito, 'avviato')
  const riga = (await m2.listChildrenFn({})).items[0]
  assert.equal(riga.isolamento?.scelto, 'cartella')
  assert.match(riga.isolamento?.motivo ?? '', /not a git repository/u)
})

test('G1A2B-R-08 — profiles join the agents: the user ones always, the project ones only in a trusted folder; a profile restricts the tools', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const utente = realpathSync.native(cartellaDiProva('talos-g1a2b-prof-'))
  t.after(() => rimuoviCartellaDiProva(utente))
  writeFileSync(join(utente, 'revisore.md'), PROFILO('revisore'))
  mkdirSync(join(repo, '.talos', 'agents'), { recursive: true })
  writeFileSync(join(repo, '.talos', 'agents', 'tester.md'), PROFILO('tester'))
  let fidata = false
  const b = bancoFiglie(t, { agentiDelega: { cloudSpento: false, cartellaProfili: utente }, cartella: repo,
    fiduciaDellaCartellaFn: () => fidata })
  const madre = b.madre()
  const nomi = async () => (await madre.agentiDelegaFn()).map((a) => (typeof a === 'string' ? a : a.id))
  assert.ok((await nomi()).includes('revisore'))
  assert.ok(!(await nomi()).includes('tester'), 'an untrusted project profile is not offered')
  const conScopo = (await madre.agentiDelegaFn()).find((a) => typeof a === 'object' && a.id === 'revisore')
  assert.equal(conScopo.scopo, 'Reviews the code for bugs.')
  assert.equal((await madre.onDelega('x', undefined, { agente: 'tester' })).esito, 'rifiutato')
  fidata = true
  assert.ok((await nomi()).includes('tester'), 'a trusted project profile is offered')
  assert.equal((await madre.onDelega('rivedi a.txt', undefined, { modalita: 'lettura', agente: 'revisore' })).esito, 'avviato')
  const figlia = b.avvii[1].input
  assert.deepEqual(figlia.task.contrattoDelega.attrezzi, ['leggi', 'cerca'])
  assert.equal(figlia.task.contrattoDelega.sforzo, 'high')
  assert.match(figlia.task.consegna, /Read only the files you are asked about\./u)
})

test('G1A2B-R-09 — without agentiDelega (the CLI): no steer, no continue, no worktree, as before', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const b = bancoFiglie(t, { cartella: repo })
  const madre = b.madre()
  assert.equal(madre.steerChildFn, undefined)
  assert.equal(madre.continueChildFn, undefined)
  const gruppo = { gruppoId: 'chiamata-1', gruppo: 'g', gruppoTotale: 2, gruppoInModifica: 2 }
  assert.equal((await madre.onDelega('uno', undefined, { modalita: 'modifica', isolamento: 'worktree', ...gruppo, gruppoIndice: 0 })).esito, 'avviato')
  assert.equal((await madre.onDelega('due', undefined, { modalita: 'modifica', ...gruppo, gruppoIndice: 1 })).esito, 'avviato')
  assert.equal(b.avvii[1].input.cartella, repo)
  assert.equal(b.avvii[2].input.cartella, repo)
  assert.equal(existsSync(join(repo, '.talos')), false)
})

test('G1A2B-R-10 — a grandchild named after a profile never gets more tools than its parent child had', CON_TEMPO, async (t) => {
  const utente = realpathSync.native(cartellaDiProva('talos-g1a2b-prof-'))
  t.after(() => rimuoviCartellaDiProva(utente))
  writeFileSync(join(utente, 'revisore.md'), PROFILO('revisore'))
  writeFileSync(join(utente, 'scrittore.md'), PROFILO('scrittore').replace('tools: leggi, cerca', 'tools: leggi, scrivi'))
  const b = bancoFiglie(t, { agentiDelega: { cloudSpento: false, cartellaProfili: utente } })
  const madre = b.madre()
  assert.equal((await madre.onDelega('rivedi', undefined, { modalita: 'lettura', agente: 'revisore' })).esito, 'avviato')
  const figlia = b.avvii[1].input
  assert.deepEqual(figlia.task.contrattoDelega.attrezzi, ['leggi', 'cerca'])
  assert.equal((await figlia.onDelega('scrivi', undefined, { modalita: 'lettura', agente: 'scrittore' })).esito, 'avviato')
  assert.deepEqual(b.avvii[2].input.task.contrattoDelega.attrezzi, ['leggi'], 'scrivi is not in the parent child list')
})

test('G1A2B-R-11 — without any trust source (no fiduciaDellaCartellaFn) the project profiles are never read', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  mkdirSync(join(repo, '.talos', 'agents'), { recursive: true })
  writeFileSync(join(repo, '.talos', 'agents', 'tester.md'), PROFILO('tester'))
  const b = bancoFiglie(t, { agentiDelega: { cloudSpento: false }, cartella: repo })
  const nomi = (await b.madre().agentiDelegaFn()).map((a) => (typeof a === 'string' ? a : a.id))
  assert.ok(!nomi.includes('tester'), nomi.join(','))
})

test('G1A2B-R-12 — the effort asked by the call wins over the profile\u2019s; without one the profile\u2019s is used', CON_TEMPO, async (t) => {
  const repo = repoDiProva(t)
  const utente = realpathSync.native(cartellaDiProva('talos-g1a2b-prof-'))
  t.after(() => rimuoviCartellaDiProva(utente))
  writeFileSync(join(utente, 'revisore.md'), PROFILO('revisore'))
  const b = bancoFiglie(t, { agentiDelega: { cloudSpento: false, cartellaProfili: utente }, cartella: repo })
  const madre = b.madre()
  assert.equal((await madre.onDelega('rivedi a.txt', undefined, { modalita: 'lettura', agente: 'revisore', sforzo: 'low' })).esito, 'avviato')
  assert.equal((await madre.onDelega('rivedi b.txt', undefined, { modalita: 'lettura', agente: 'revisore' })).esito, 'avviato')
  const contratti = b.avvii.slice(1).map((a) => a.input.task.contrattoDelega)
  assert.deepEqual(contratti.map((c) => c.sforzo), ['low', 'high'])
})
