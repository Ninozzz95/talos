/*
 * G1 A2b (13/12/2026) — `isolamento` of `delega_sottotask`: each child that EDITS next to a sibling in the same git repository works
 *   in its own worktree (closes D3, the collisions the registry only reported). On REAL temporary git repositories, never the AVM one.
 *   - where and how: Hermes `agent/subagents/worktree.py:1-8` (`<repo>/.worktrees/subagent-<id>`, branch per child, removed when it
 *     has zero commits and a clean tree, kept otherwise), DeepSeek `packages/experimental/worktree/src/removal.ts:87-120` (never force
 *     a removal when work is there);
 *   - automatic when several children edit at once: Claude Code `CHANGELOG.md:10658` (worktree isolation for parallel agents).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { creaSubagentOrchestrator } from '../src/subagent-orchestrator.mjs'
import { creaWorktreeFiglie, sceltaIsolamento, CARTELLA_WORKTREE } from '../src/worktree-figlia.mjs'
import { ePercorsoDiControllo } from '../src/path-policy.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 60_000 }
const git = (cwd, ...argomenti) => execFileSync('git', argomenti, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()

function cartella(t, prefisso = 'talos-g1a2b-wt-') {
  const c = realpathSync.native(mkdtempSync(join(tmpdir(), prefisso)))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
/* A real repository with one commit, as a parent's project would be. */
function repo(t) {
  const c = cartella(t)
  git(c, 'init', '-q', '-b', 'main')
  git(c, 'config', 'user.email', 'prova@example.invalid')
  git(c, 'config', 'user.name', 'prova')
  git(c, 'config', 'commit.gpgsign', 'false')
  writeFileSync(join(c, 'a.txt'), 'uno\n')
  git(c, 'add', 'a.txt')
  git(c, 'commit', '-q', '-m', 'base')
  return c
}
const rami = (c) => git(c, 'branch', '--format=%(refname:short)').split(/\r?\n/u).filter(Boolean)
const worktrees = (c) => git(c, 'worktree', 'list', '--porcelain').split(/\r?\n/u).filter((r) => r.startsWith('worktree ')).map((r) => resolve(r.slice(9)))

test('G1A2B-W-01 — the choice: read-only never, edit alone in a folder, two editing children ⇒ worktree, non-git ⇒ folder with the reason', () => {
  const sonda = { ok: true, radice: '/r', head: 'abc' }
  assert.equal(sceltaIsolamento({ modalita: 'lettura', chiesto: 'worktree', sonda, gruppoInModifica: 3 }).scelto, 'cartella')
  assert.match(sceltaIsolamento({ modalita: 'lettura', sonda }).motivo, /read-only/u)
  assert.equal(sceltaIsolamento({ modalita: 'modifica', sonda, gruppoInModifica: 1, sorelleInModifica: 0 }).scelto, 'cartella')
  assert.equal(sceltaIsolamento({ modalita: 'modifica', sonda, gruppoInModifica: 2 }).scelto, 'worktree')
  assert.equal(sceltaIsolamento({ modalita: 'modifica', sonda, gruppoInModifica: 1, sorelleInModifica: 1 }).scelto, 'worktree')
  assert.equal(sceltaIsolamento({ modalita: 'modifica', chiesto: 'cartella', sonda, gruppoInModifica: 4 }).scelto, 'cartella')
  assert.equal(sceltaIsolamento({ modalita: 'modifica', chiesto: 'worktree', sonda, gruppoInModifica: 1 }).scelto, 'worktree')
  const fuori = sceltaIsolamento({ modalita: 'modifica', chiesto: 'worktree', sonda: { ok: false, motivo: 'not a git repository' }, gruppoInModifica: 2 })
  assert.deepEqual(fuori, { scelto: 'cartella', motivo: 'not a git repository' })
})

test('G1A2B-W-02 — the probe: a folder outside git and a repository without commits are not isolable, a real one is', CON_TEMPO, async (t) => {
  const wt = creaWorktreeFiglie()
  const fuori = await wt.sonda(cartella(t))
  assert.equal(fuori.ok, false)
  assert.match(fuori.motivo, /not a git repository/u)
  const vuoto = cartella(t)
  git(vuoto, 'init', '-q')
  const senzaCommit = await wt.sonda(vuoto)
  assert.equal(senzaCommit.ok, false)
  assert.match(senzaCommit.motivo, /no commit/u)
  const r = repo(t)
  mkdirSync(join(r, 'sotto'))
  const dentro = await wt.sonda(join(r, 'sotto'))
  assert.equal(dentro.ok, true)
  assert.equal(dentro.radice, resolve(r))
  assert.equal(dentro.head, git(r, 'rev-parse', 'HEAD'))
})

test('G1A2B-W-03 — creation from the parent\'s HEAD inside <repo>/.worktrees (not .talos: a control path), a branch per child, the folder kept out of git status', CON_TEMPO, async (t) => {
  const r = repo(t)
  mkdirSync(join(r, 'sotto'))
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(join(r, 'sotto'))
  const uno = await wt.crea({ ...sonda, dove: join(r, 'sotto') })
  const due = await wt.crea({ ...sonda, dove: join(r, 'sotto') })
  assert.equal(uno.ok, true)
  assert.equal(due.ok, true)
  assert.notEqual(uno.percorso, due.percorso)
  assert.notEqual(uno.ramo, due.ramo)
  for (const w of [uno, due]) {
    assert.ok(resolve(w.percorso).startsWith(resolve(r, CARTELLA_WORKTREE)), w.percorso)
    assert.match(w.ramo, /^talos\/figlia-[0-9a-f]+$/u)
    assert.equal(git(w.percorso, 'rev-parse', 'HEAD'), sonda.head)
    assert.equal(w.cartella, join(w.percorso, 'sotto'), 'the child works in the same sub-folder of its own copy')
    assert.ok(worktrees(r).includes(resolve(w.percorso)))
    assert.equal(ePercorsoDiControllo(r, join(w.cartella, 'file.js')), false, 'a write of the child in its copy is not a control-file write')
  }
  assert.equal(git(r, 'status', '--porcelain'), '', 'the worktrees folder never shows up as untracked work of the parent')
  assert.match(readFileSync(join(git(r, 'rev-parse', '--git-common-dir').replace(/^\.git$/u, join(r, '.git')), 'info', 'exclude'), 'utf8'), /\.worktrees\/talos-figlia-/u)
})

test('G1A2B-W-04 — a branch name that already exists is never reused: the next id is tried', CON_TEMPO, async (t) => {
  const r = repo(t)
  git(r, 'branch', 'talos/figlia-aaaa')
  const ids = ['aaaa', 'bbbb']
  const wt = creaWorktreeFiglie({ idCasuale: () => ids.shift() })
  const sonda = await wt.sonda(r)
  const w = await wt.crea({ ...sonda, dove: r })
  assert.equal(w.ok, true)
  assert.equal(w.ramo, 'talos/figlia-bbbb')
  assert.equal(git(r, 'rev-parse', 'talos/figlia-aaaa'), sonda.head, 'the existing branch is untouched')
})

test('G1A2B-W-05 — never outside the parent\'s repository: a folder of another repository is refused', CON_TEMPO, async (t) => {
  const r = repo(t)
  const altro = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  const w = await wt.crea({ ...sonda, dove: altro })
  assert.equal(w.ok, false)
  assert.deepEqual(worktrees(r), [resolve(r)])
})

test('G1A2B-W-06 — at the end: zero commits and a clean tree ⇒ removed with its branch; a commit or a dirty tree ⇒ kept, «to merge»', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  const vuota = await wt.crea({ ...sonda, dove: r })
  const conCommit = await wt.crea({ ...sonda, dove: r })
  const sporca = await wt.crea({ ...sonda, dove: r })
  writeFileSync(join(conCommit.percorso, 'b.txt'), 'due\n')
  git(conCommit.percorso, 'add', 'b.txt')
  git(conCommit.percorso, '-c', 'user.email=p@example.invalid', '-c', 'user.name=p', 'commit', '-q', '-m', 'lavoro')
  writeFileSync(join(sporca.percorso, 'a.txt'), 'cambiato\n')

  const rimossa = await wt.concludi(vuota)
  assert.equal(rimossa.stato, 'rimosso')
  assert.equal(existsSync(vuota.percorso), false)
  assert.equal(rami(r).includes(vuota.ramo), false)

  const tenuta = await wt.concludi(conCommit)
  assert.equal(tenuta.stato, 'da-unire')
  assert.equal(tenuta.commit, 1)
  assert.equal(existsSync(join(conCommit.percorso, 'b.txt')), true)
  assert.ok(rami(r).includes(conCommit.ramo))

  const tenutaSporca = await wt.concludi(sporca)
  assert.equal(tenutaSporca.stato, 'da-unire')
  assert.equal(tenutaSporca.sporco, true)
  assert.equal(readFileSync(join(sporca.percorso, 'a.txt'), 'utf8'), 'cambiato\n', 'uncommitted work is never thrown away')
})

test('G1A2B-W-07 — the end refuses a path that is not one of its worktrees (nothing is removed)', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  const esito = await wt.concludi({ percorso: r, ramo: 'main', base: sonda.head, radice: r })
  assert.equal(esito.stato, 'da-unire')
  assert.equal(existsSync(join(r, 'a.txt')), true)
  assert.ok(rami(r).includes('main'))
})

test('G1A2B-W-14 — the shared .worktrees folder: a clean worktree there that is not named after our branch is never removed', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  /* another tool's copy (Hermes puts `subagent-<id>` here) on a branch that happens to look like ours */
  const altro = join(r, CARTELLA_WORKTREE, 'subagent-1')
  git(r, 'worktree', 'add', '--quiet', '-b', 'talos/figlia-abcd', altro, sonda.head)
  const esito = await wt.concludi({ percorso: altro, ramo: 'talos/figlia-abcd', base: sonda.head, radice: r })
  assert.equal(esito.stato, 'da-unire')
  assert.equal(existsSync(altro), true)
  assert.ok(rami(r).includes('talos/figlia-abcd'))
})

/* ---- the orchestrator ---- */
function scena(r, { worktreeFiglie = creaWorktreeFiglie(), permessi = null } = {}) {
  const sessioni = new Map([['padre-1', { cartella: r, profonditaDelega: 0, conclusa: false, padreId: null, modello: 'm', reasoning: null, permessi, permessiPerAttrezzo: null }]])
  const avvii = []
  const consegne = []
  const daUnire = []
  const riprese = []
  const orch = creaSubagentOrchestrator({
    sessioni,
    worktreeFiglie,
    /* the registry's resume: the same child, its folder as the orchestrator left it */
    riprendiFn: (id, consegna, opzioni) => {
      riprese.push({ id, consegna, cartella: sessioni.get(id).cartella, ...opzioni })
      sessioni.get(id).conclusa = false
      return {}
    },
    onWorktreeDaUnireFn: (payload) => daUnire.push(payload),
    avviaESeguiFn: (opzioni) => {
      const id = opzioni.sessionId ?? `figlio-${avvii.length}`
      avvii.push(opzioni)
      if (!sessioni.has(id)) sessioni.set(id, { cartella: opzioni.cartella, padreId: 'padre-1', conclusa: false, eventi: [], task: opzioni.task })
      return { sessionId: id }
    },
    onFiglioConclusoFn: (payload) => consegne.push(payload),
  })
  const chiudi = async (i, detto = 'fatto') => {
    const id = avvii[i].sessionId ?? `figlio-${i}`
    sessioni.get(id).conclusa = true
    await avvii[i].onConclusioneFn({ ok: true, esito: { detto, comeFinita: 'concluso' } })
  }
  return { orch, sessioni, avvii, consegne, daUnire, riprese, chiudi }
}
async function finche(condizione, tetto = 10_000) {
  const fine = Date.now() + tetto
  while (!condizione()) {
    if (Date.now() > fine) return false
    await new Promise((r) => setTimeout(r, 20))
  }
  return true
}

test('G1A2B-W-08 — two editing children of one call in the same repository ⇒ two worktrees; the snapshot says which and why', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', gruppoId: 'id-g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 0, gruppoInModifica: 2 })
  const b = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica', gruppoId: 'id-g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 1, gruppoInModifica: 2 })
  assert.equal(a.esito, 'avviato')
  assert.equal(b.esito, 'avviato')
  assert.equal(avvii.length, 2)
  assert.notEqual(avvii[0].cartella, avvii[1].cartella)
  for (const avvio of avvii) {
    assert.ok(resolve(avvio.cartella).startsWith(resolve(r, CARTELLA_WORKTREE)), avvio.cartella)
    assert.equal(avvio.fiduciaDellaMadre, true, 'the copy is trusted as the parent\'s folder is')
  }
  const s = orch.snapshotFiglio(a.childId)
  assert.equal(s.isolamento.scelto, 'worktree')
  assert.equal(s.worktree.stato, 'attivo')
  assert.match(s.worktree.ramo, /^talos\/figlia-/u)
  assert.equal(worktrees(r).length, 3)
})

test('G1A2B-W-09 — one editing child alone stays in the folder; a second one while the first is alive gets a worktree', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica' })
  assert.equal(avvii[0].cartella, r)
  assert.equal(orch.snapshotFiglio(a.childId).isolamento.scelto, 'cartella')
  assert.equal(orch.snapshotFiglio(a.childId).worktree, undefined)
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica' })
  assert.notEqual(avvii[1].cartella, r)
  assert.ok(resolve(avvii[1].cartella).startsWith(resolve(r, CARTELLA_WORKTREE)))
})

test('G1A2B-W-10 — a read-only child never gets a worktree; a non-git folder stays a folder and the child row says why', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii } = scena(r)
  const l = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'l', modalita: 'lettura', gruppoInModifica: 0, isolamento: 'worktree' })
  assert.equal(avvii[0].cartella, r)
  assert.match(orch.snapshotFiglio(l.childId).isolamento.motivo, /read-only/u)
  const fuori = cartella(t)
  const s2 = scena(fuori)
  const m = await s2.orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'm', modalita: 'modifica', gruppoInModifica: 2 })
  assert.equal(s2.avvii[0].cartella, fuori)
  assert.deepEqual(s2.orch.snapshotFiglio(m.childId).isolamento, { scelto: 'cartella', motivo: 'not a git repository' })
})

test('G1A2B-W-11 — at the child\'s end: no commits ⇒ worktree removed; work ⇒ kept, «to merge» in the data and in the event', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii, consegne, daUnire, chiudi, sessioni } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', gruppoInModifica: 2 })
  const b = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica', gruppoInModifica: 2 })
  const percorsoA = orch.snapshotFiglio(a.childId).worktree.percorso
  const percorsoB = orch.snapshotFiglio(b.childId).worktree.percorso
  writeFileSync(join(avvii[1].cartella, 'nuovo.txt'), 'lavoro\n')
  git(avvii[1].cartella, 'add', 'nuovo.txt')
  git(avvii[1].cartella, '-c', 'user.email=p@example.invalid', '-c', 'user.name=p', 'commit', '-q', '-m', 'lavoro della figlia')
  await chiudi(0)
  await chiudi(1)
  assert.ok(await finche(() => consegne.length === 2))
  assert.equal(existsSync(percorsoA), false, 'no commits, clean tree: removed')
  assert.equal(orch.snapshotFiglio(a.childId).worktree.stato, 'rimosso')
  assert.equal(sessioni.get(a.childId).cartella, r, 'after the removal the child points back to the parent\'s folder')
  assert.equal(existsSync(join(percorsoB, 'nuovo.txt')), true, 'work is never deleted')
  const sB = orch.snapshotFiglio(b.childId)
  assert.equal(sB.worktree.stato, 'da-unire')
  assert.equal(sB.worktree.commit, 1)
  const consegnaB = consegne.find((c) => c.childId === b.childId)
  assert.equal(consegnaB.risultato.worktree.stato, 'da-unire')
  assert.match(consegnaB.risultato.riassunto, /it stays on branch talos\/figlia-.*merge it into the parent's branch/u)
  assert.equal(daUnire.length, 1)
  assert.equal(daUnire[0].childId, b.childId)
  assert.equal(daUnire[0].parentId, 'padre-1')
  assert.equal(daUnire[0].ramo, sB.worktree.ramo)
})

test('G1A2B-W-19 — a copy kept with no commits (only ignored or uncommitted files): the note sends to the folder, never to the empty branch', CON_TEMPO, async (t) => {
  const r = repo(t)
  writeFileSync(join(r, '.git', 'info', 'exclude'), '.env\n')
  for (const file of ['.env', 'nuovo.txt']) {
    const { orch, avvii, consegne, chiudi } = scena(r)
    const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', isolamento: 'worktree' })
    writeFileSync(join(avvii[0].cartella, file), 'lavoro\n')
    await chiudi(0)
    assert.ok(await finche(() => consegne.length === 1))
    const { worktree, riassunto } = consegne[0].risultato
    assert.deepEqual([worktree.stato, worktree.commit], ['da-unire', 0], file)
    assert.ok(riassunto.includes(orch.snapshotFiglio(a.childId).worktree.percorso), riassunto)
    assert.match(riassunto, /has no commits.*copy them from that folder before removing it/iu)
    assert.doesNotMatch(riassunto, /stays on branch|merge it into/u)
  }
})

test('G1A2B-W-22 — an MCP server still running in the child\'s worktree is closed before the removal, and the worktree goes', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, consegne, chiudi, sessioni } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', gruppoInModifica: 2 })
  const { percorso } = orch.snapshotFiglio(a.childId).worktree
  /* a real process in the worktree: its folder cannot be removed on Windows while it lives */
  const server = spawn(process.execPath, ['-e', 'console.log(1);setInterval(()=>{},1000)'], { cwd: percorso, stdio: ['ignore', 'pipe', 'ignore'] })
  const uscito = once(server, 'exit')
  try {
    await once(server.stdout, 'data')
    let copiaAllaChiusura = null
    sessioni.get(a.childId).cacheMcp = { chiudiEntro: async (ms) => {
      assert.ok(ms > 0 && ms <= 10_000, 'the wait has a limit')
      copiaAllaChiusura = existsSync(percorso)
      server.kill('SIGKILL')
      await uscito
    } }
    await chiudi(0)
    assert.ok(await finche(() => consegne.length === 1))
    assert.equal(copiaAllaChiusura, true, 'the server is closed first')
    assert.equal(orch.snapshotFiglio(a.childId).worktree.stato, 'rimosso')
    assert.equal(existsSync(percorso), false)
  } finally {
    /* here and not in `t.after`: the cleanup of the repository runs first there, and cannot remove a folder still in use */
    server.kill('SIGKILL')
    await uscito
  }
})

test('G1A2B-W-12 — a child stopped by the person (Stop all) with work in its worktree: the worktree stays, nothing is deleted', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii, sessioni, consegne } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', isolamento: 'worktree' })
  const percorso = orch.snapshotFiglio(a.childId).worktree.percorso
  writeFileSync(join(avvii[0].cartella, 'mezzo.txt'), 'a metà\n')
  sessioni.get(a.childId).conclusa = true
  await avvii[0].onConclusioneFn({ ok: false, codiceErrore: 'ANNULLATA', esito: { detto: '', comeFinita: 'fermata' } })
  assert.ok(await finche(() => consegne.length === 1))
  assert.equal(existsSync(join(percorso, 'mezzo.txt')), true)
  assert.equal(orch.snapshotFiglio(a.childId).worktree.stato, 'da-unire')
})

test('G1A2B-W-13 — without the worktree manager (the CLI) nothing changes: same folder, no isolation keys in the snapshot', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii } = scena(r, { worktreeFiglie: null })
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', gruppoInModifica: 3 })
  assert.equal(avvii[0].cartella, r)
  const s = orch.snapshotFiglio(a.childId)
  assert.equal('isolamento' in s, false)
  assert.equal('worktree' in s, false)
  assert.equal(avvii[0].fiduciaDellaMadre, undefined)
})

test('G1A2B-W-15 — a lone editing child never runs the git probe; a sibling editing in ANOTHER repository does not push a child into a worktree', CON_TEMPO, async (t) => {
  const r = repo(t)
  const altro = repo(t)
  const vero = creaWorktreeFiglie()
  let sonde = 0
  const spia = { ...vero, sonda: async (dove) => { sonde += 1; return vero.sonda(dove) } }
  const { orch, avvii } = scena(r, { worktreeFiglie: spia })
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica' })
  assert.equal(sonde, 0, 'alone, the child itself is not counted as a sibling')
  assert.equal(avvii[0].cartella, r)
  assert.equal(orch.snapshotFiglio(a.childId).isolamento.scelto, 'cartella')
  const b = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica', cartella: altro })
  assert.equal(sonde, 1, 'a live editing sibling elsewhere: the probe runs to see which repository it is in')
  assert.equal(avvii[1].cartella, altro, 'the sibling works in another repository: no clash, no worktree')
  assert.equal(orch.snapshotFiglio(b.childId).isolamento.scelto, 'cartella')
  assert.deepEqual(worktrees(altro), [resolve(altro)])
})

test('G1A2B-W-16 — an edit hidden from git status (assume-unchanged, skip-worktree) still counts as work: the worktree is kept', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  for (const segno of ['--assume-unchanged', '--skip-worktree']) {
    const w = await wt.crea({ ...sonda, dove: r })
    git(w.percorso, 'update-index', segno, 'a.txt')
    writeFileSync(join(w.percorso, 'a.txt'), 'nascosto\n')
    assert.equal(git(w.percorso, 'status', '--porcelain'), '', 'git status does not see it')
    const fine = await wt.concludi(w)
    assert.equal(fine.stato, 'da-unire', segno)
    assert.equal(fine.sporco, true, segno)
    assert.equal(readFileSync(join(w.percorso, 'a.txt'), 'utf8'), 'nascosto\n', 'the hidden edit is not thrown away')
  }
})

test('G1A2B-W-17 — a clean worktree named like ours but on a branch outside our pattern (talos/mio) is never removed', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  const altro = join(r, CARTELLA_WORKTREE, 'talos-mio')
  git(r, 'worktree', 'add', '--quiet', '-b', 'talos/mio', altro, sonda.head)
  const esito = await wt.concludi({ percorso: altro, ramo: 'talos/mio', base: sonda.head, radice: r })
  assert.equal(esito.stato, 'da-unire')
  assert.equal(existsSync(altro), true)
  assert.ok(rami(r).includes('talos/mio'))
})

test('G1A2B-W-18 — when git refuses the removal (a locked worktree) the end says «to merge», never «removed»', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  const w = await wt.crea({ ...sonda, dove: r })
  git(r, 'worktree', 'lock', w.percorso)
  const esito = await wt.concludi(w)
  assert.equal(esito.stato, 'da-unire')
  assert.equal(existsSync(w.percorso), true)
  assert.ok(rami(r).includes(w.ramo))
  git(r, 'worktree', 'unlock', w.percorso)
})

test('G1A2B-W-19 — continue on a child whose worktree was kept «to merge»: it works in that worktree again, and its result is delivered alone (no group)', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii, consegne, riprese, chiudi, sessioni } = scena(r)
  await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', gruppoId: 'id-g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 0, gruppoInModifica: 2 })
  const b = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'b', modalita: 'modifica', gruppoId: 'id-g', gruppo: 'g', gruppoTotale: 2, gruppoIndice: 1, gruppoInModifica: 2 })
  writeFileSync(join(avvii[1].cartella, 'nuovo.txt'), 'lavoro\n')
  await chiudi(0)
  await chiudi(1)
  assert.ok(await finche(() => consegne.length >= 1 && orch.snapshotFiglio(b.childId).worktree.stato === 'da-unire'))
  const percorso = orch.snapshotFiglio(b.childId).worktree.percorso
  const consegnePrima = consegne.length
  const esito = orch.riprendiFiglia({ childId: b.childId, azione: 'continue', messaggio: 'also add a test' })
  assert.equal(esito.esito, 'ripresa')
  assert.equal(riprese.length, 1)
  assert.equal(resolve(riprese[0].cartella), resolve(percorso), 'back in its own worktree, with its work')
  assert.equal(orch.snapshotFiglio(b.childId).worktree.stato, 'attivo')
  sessioni.get(b.childId).conclusa = true
  await riprese[0].onConclusioneFn({ ok: true, esito: { detto: 'fatto ancora', comeFinita: 'concluso' } })
  assert.ok(await finche(() => consegne.length === consegnePrima + 1, 3_000), 'the continued turn is delivered on its own')
  assert.equal(consegne.at(-1).childId, b.childId)
  assert.equal(consegne.at(-1).risultato.gruppo, undefined, 'the group was delivered already: no group on a continue')
})

test('G1A2B-W-20 — a child PAUSED by the person keeps its worktree as it is (it will resume there): nothing is concluded', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, avvii, sessioni } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'modifica', isolamento: 'worktree' })
  const percorso = orch.snapshotFiglio(a.childId).worktree.percorso
  sessioni.get(a.childId).conclusa = true
  await avvii[0].onConclusioneFn({ ok: true, esito: { detto: '', comeFinita: 'in-pausa' } })
  assert.equal(await finche(() => !existsSync(percorso), 2_000), false, 'a clean worktree of a paused child is not removed')
  assert.equal(orch.snapshotFiglio(a.childId).worktree.stato, 'attivo')
})

test('G1A2B-W-21 — continue holds the depth cap: a finished child past the depth limit does not restart', CON_TEMPO, async (t) => {
  const r = repo(t)
  const { orch, sessioni, riprese, chiudi } = scena(r)
  const a = await orch.delegaSottoTask({ sessionPadreId: 'padre-1', task: 'a', modalita: 'lettura' })
  await chiudi(0)
  sessioni.get(a.childId).profonditaDelega = 99
  const esito = orch.riprendiFiglia({ childId: a.childId, azione: 'continue', messaggio: 'more' })
  assert.equal(esito.esito, 'rifiutato')
  assert.match(esito.motivo, /depth/u)
  assert.equal(riprese.length, 0)
})
