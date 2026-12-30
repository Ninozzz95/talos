/*
 * 22/12/2026 (0.2.10): the end of a child looks at the files git ignores too. A child that wrote a `.env`, a database or a report in an
 * ignored folder lost them with its copy: `git status` was clean and `git worktree remove` deletes ignored files without a word.
 * Real temporary repositories, with git's global and system configuration replaced by empty files.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { creaWorktreeFiglie } from '../src/worktree-figlia.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const casa = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ign-casa-')))
writeFileSync(join(casa, 'vuoto'), '')
Object.assign(process.env, { HOME: casa, USERPROFILE: casa, XDG_CONFIG_HOME: casa, GIT_CONFIG_GLOBAL: join(casa, 'vuoto'), GIT_CONFIG_SYSTEM: join(casa, 'vuoto') })
test.after(() => rimuoviCartellaDiProva(casa))

const CON_TEMPO = { timeout: 120_000 }
const IO = ['-c', 'user.email=prova@example.invalid', '-c', 'user.name=prova', '-c', 'commit.gpgsign=false']
const git = (cwd, ...argomenti) => execFileSync('git', argomenti, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

const IGNORATI = ['.env', '*.sqlite', '*.log', 'relazioni/', 'dist/', 'build/', 'out/', 'node_modules/', '__pycache__/', '.venv/', '.cache/', '.turbo/', '.next/', '.gradle/', 'coverage', 'target', '']

/** A repository with ordinary files in folders at two levels, one with spaces and accents. */
function repo(t) {
  const c = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ign-')))
  t.after(() => rimuoviCartellaDiProva(c))
  git(c, 'init', '-q', '-b', 'main')
  writeFileSync(join(c, '.gitignore'), IGNORATI.join('\n'))
  for (const f of ['a.txt', 'pacchetti/uno/b.txt', 'cose perché sì/più giù/c.txt']) scrivi(c, f, 'base\n')
  git(c, 'add', '.')
  git(c, ...IO, 'commit', '-q', '-m', 'base')
  return c
}
function scrivi(radice, relativo, testo = 'lavoro\n') {
  const p = join(radice, relativo)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, testo)
  return p
}
/** One child per case: its copy with only these files in, then the end. */
async function fine(wt, sonda, dove, files) {
  const copia = await wt.crea({ ...sonda, dove })
  assert.equal(copia.ok, true, copia.motivo)
  const scritti = files.map((f) => scrivi(copia.percorso, f))
  return { esito: await wt.concludi(copia), copia, scritti }
}

test('WT-IGNORED-01: a file git ignores that may be work keeps the copy, at every level and with any name', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  for (const f of [
    '.env', 'pacchetti/uno/.env', 'dati.sqlite', 'cose perché sì/più giù/archivio perché no.sqlite', 'relazioni/giugno.md', 'pacchetti/uno/relazioni/x.md',
    'dist/app.js', 'pacchetti/uno/build/app.js', 'cose perché sì/out/pagina.html', // the judge's decision: they count as work
    'dist/node_modules/x/index.js', // inside a folder that counts as work
    'coverage', 'pacchetti/uno/target', // plain files that only share the name of a folder that can be made again
    'cose perché sì/node_modules x.log', 'pacchetti/node_modules.log',
  ]) {
    const { esito, scritti } = await fine(wt, sonda, r, [f])
    assert.deepEqual([esito.stato, esito.commit, esito.sporco], ['da-unire', 0, true], f)
    assert.equal(existsSync(scritti[0]) && readFileSync(scritti[0], 'utf8'), 'lavoro\n', f)
  }
})

test('WT-IGNORED-02: work beside what can be made again keeps the copy', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const { esito, scritti } = await fine(wt, await wt.sonda(r), r, ['node_modules/x/index.js', 'pacchetti/uno/node_modules/y/index.js', 'pacchetti/uno/.env'])
  assert.equal(esito.stato, 'da-unire')
  assert.equal(existsSync(scritti[2]), true)
})

test('WT-IGNORED-03: only what can be made again, or nothing, and the copy goes with its branch', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  for (const files of [
    [],
    ['node_modules/x/index.js', 'pacchetti/uno/node_modules/y/index.js', 'cose perché sì/più giù/node_modules/è mio/i.js'],
    ['pacchetti/__pycache__/a.pyc', '.venv/bin/python', '.cache/a', '.turbo/a', '.next/a', '.gradle/a', 'coverage/lcov.info', 'pacchetti/uno/target/debug/a'],
    ['node_modules/x/.env', 'node_modules/x/dist/a.js'],
  ]) {
    const { esito, copia } = await fine(wt, sonda, r, files)
    assert.equal(esito.stato, 'rimosso', files.join(', '))
    assert.equal(existsSync(copia.percorso), false)
    assert.equal(git(r, 'branch', '--list', copia.ramo).trim(), '')
  }
})

test('WT-IGNORED-05: the caches of the Python tools go with the copy; a file that only looks like one, or `dist`, keeps it', CON_TEMPO, async (t) => {
  const r = repo(t)
  writeFileSync(join(r, '.git', 'info', 'exclude'), '.pytest_cache\n.mypy_cache\n.ruff_cache\n*.pyc\n*.pyc.md\n')
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  for (const f of ['.pytest_cache/v/cache/lastfailed', 'cose perché sì/.mypy_cache/3.13/a.json', '.ruff_cache/0.9/1', 'pacchetti/__pycache__/a.pyc', 'pacchetti/uno/b.pyc', 'c.pyc']) {
    const { esito, copia } = await fine(wt, sonda, r, [f])
    assert.equal(esito.stato, 'rimosso', f)
    assert.equal(existsSync(copia.percorso), false, f)
  }
  for (const files of [['dist/app.js'], ['.pytest_cache/v/a', 'dist/app.js'], ['.pytest_cache'], ['appunti.pyc.md']]) {
    const { esito, scritti } = await fine(wt, sonda, r, files)
    assert.equal(esito.stato, 'da-unire', files.join(', '))
    assert.equal(scritti.every((p) => existsSync(p)), true)
  }
})

test('WT-IGNORED-06: a cache that ignores itself, as pytest, mypy and ruff write it, goes with the copy; a `.pyc` git does not ignore is work', CON_TEMPO, async (t) => {
  const r = repo(t)
  const wt = creaWorktreeFiglie()
  const sonda = await wt.sonda(r)
  for (const cache of ['.pytest_cache', '.mypy_cache', 'pacchetti/uno/.ruff_cache']) {
    const copia = await wt.crea({ ...sonda, dove: r })
    scrivi(copia.percorso, `${cache}/.gitignore`, '*\n')
    scrivi(copia.percorso, `${cache}/dentro/a`)
    assert.equal((await wt.concludi(copia)).stato, 'rimosso', cache)
  }
  assert.equal((await fine(wt, sonda, r, ['nuovo.pyc'])).esito.stato, 'da-unire')
})

test('WT-IGNORED-04: git groups an ignored folder: thousands of files inside are one entry, not a list', CON_TEMPO, async (t) => {
  const r = repo(t)
  const stati = []
  const wt = creaWorktreeFiglie({ eseguiGit: async (argomenti, cartella) => {
    const fatto = spawnSync('git', argomenti, { cwd: cartella, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 })
    if (argomenti.includes('status')) stati.push(fatto.stdout)
    return { codice: fatto.status, uscita: fatto.stdout }
  } })
  const copia = await wt.crea({ ...await wt.sonda(r), dove: r })
  for (let i = 0; i < 40; i += 1) for (let k = 0; k < 50; k += 1) scrivi(copia.percorso, `node_modules/p${i}/f${k}.js`, '')
  assert.equal((await wt.concludi(copia)).stato, 'rimosso')
  assert.deepEqual(stati, ['!! node_modules/\0'])
})
