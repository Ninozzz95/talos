/*
 * Trust, round 3, point 1 (22/12/2026): a child in the worktree the kernel made for it keeps the project's yes, at equal fingerprint.
 *   Before, the yes was looked up with the worktree folder: the person's `pre_tool_call` guard was skipped in silence for every child
 *   that edits in parallel. Real git, real hook process, the REAL registry; the session underneath is the test's.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { avvisaFiduciaPersa } from '../src/fiducia-per-progetto.mjs'
import { caricaHooks, fidaHook, statoTrustHook, verificaTrust } from '../src/hook-registry.mjs'
import { caricaServerMcp, fidaServerMcp, serverMcpFidati, statoTrustMcp } from '../src/mcp-registry.mjs'
import { caricaPlugin, fidaPlugin, statoTrustPlugin, verificaTrustPlugin } from '../src/plugin-registry.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { creaWorktreeFiglie } from '../src/worktree-figlia.mjs'
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const CON_TEMPO = { timeout: 60_000 }
const git = (cwd, ...argomenti) => execFileSync('git', argomenti, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const GUARDIA = 'console.log(JSON.stringify({ consentito: false, motivo: "the guard said no" }));\n'

/** A project with one hook, one connector and one extension, all committed and all approved by the person in the project folder. */
async function progetto(t) {
  const base = realpathSync.native(cartellaDiProva('talos-fiducia-wt-'))
  t.after(() => rimuoviCartellaDiProva(base))
  const repo = join(base, 'progetto')
  const plugin = join(repo, '.harness-ui-plugins', 'demo')
  mkdirSync(plugin, { recursive: true })
  writeFileSync(join(repo, '.gitattributes'), '* -text\n') // no line-ending conversion: the copy is byte for byte
  writeFileSync(join(repo, 'guardia.mjs'), GUARDIA)
  writeFileSync(join(repo, '.harness-ui-hooks.json'), JSON.stringify({ hooks: [{ id: 'audit', eventi: ['pre_tool_call'], comando: 'node guardia.mjs' }] }))
  writeFileSync(join(repo, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 'banco', comando: 'programma-finto', argomenti: ['uno'], allowlist: ['eco'] }] }))
  writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({
    id: 'demo', nome: 'Demo', descrizione: 'A demo', hooks: [], tools: [{ nome: 'saluta', descrizione: 'Says hello', comando: 'node .harness-ui-plugins/demo/run.js' }],
  }))
  writeFileSync(join(plugin, 'run.js'), 'console.log("hello");\n')
  git(repo, 'init', '-q'); git(repo, 'add', '.')
  git(repo, '-c', 'user.email=prova@example.invalid', '-c', 'user.name=Prova', 'commit', '-q', '-m', 'base')
  const trust = Object.fromEntries(['hook', 'mcp', 'plugin'].map((nome) => { mkdirSync(join(base, nome)); return [nome, join(base, nome)] }))
  await fidaHook({ cartellaTrust: trust.hook, hookId: 'audit', hash: (await caricaHooks({ cartella: repo })).hooks[0].hash, cartella: repo })
  await fidaServerMcp({ cartellaTrust: trust.mcp, serverId: 'banco', hash: (await caricaServerMcp({ cartella: repo })).server[0].hash, cartella: repo })
  await fidaPlugin({ cartellaTrust: trust.plugin, pluginId: 'demo', hash: (await caricaPlugin({ cartella: repo })).plugin[0].hash, cartella: repo })
  return { repo, trust }
}

/** What counts as trusted in a folder, for the three kinds, read as the turn reads it. */
async function fidatiIn(cartella, trust) {
  return {
    hook: await verificaTrust({ cartellaTrust: trust.hook, hookId: 'audit', hash: (await caricaHooks({ cartella })).hooks[0].hash, cartella }),
    mcp: (await serverMcpFidati({ cartella, cartellaTrust: trust.mcp })).fidati.length === 1,
    plugin: await verificaTrustPlugin({ cartellaTrust: trust.plugin, pluginId: 'demo', hash: (await caricaPlugin({ cartella })).plugin[0].hash, cartella }),
  }
}
const TUTTI = { hook: true, mcp: true, plugin: true }
const NESSUNO = { hook: false, mcp: false, plugin: false }
const nasce = async (dove) => {
  const w = creaWorktreeFiglie()
  const s = await w.sonda(dove)
  const copia = await w.crea({ ...s, dove })
  assert.equal(copia.ok, true, copia.motivo)
  return { ...copia, w }
}

function madreVera(t, { repo, trust }) {
  const avvii = []
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'z-ai/glm-5.3-flash', chiave: 'chiave-finta',
    cartellaTrustHook: trust.hook, cartellaTrustMcp: trust.mcp, cartellaTrustPlugin: trust.plugin, agentiDelega: { cloudSpento: false },
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: (input) => {
      let chiudi
      const attesa = new Promise((r) => { chiudi = r })
      avvii.push({ input, ferma: () => { input.onEvento({ type: 'RunError', code: 'fermato', message: 'stopped' }); chiudi({ ok: false, esito: { detto: 'stopped', comeFinita: 'fermato' } }) } })
      input.onEvento({ type: 'RunStarted', threadId: `t${avvii.length}`, runId: `r${avvii.length}` })
      return attesa
    },
  })
  t.after(async () => {
    for (const a of avvii) { try { a.ferma() } catch { /* already closed */ } }
    try { await registro.chiudi?.({ attesaMassimaMs: 2_000 }) } catch { /* cleanup anyway */ }
  })
  avvii.madre = registro.avviaLibero({ cartellaLibera: repo, consegna: 'delega', permessi: 'Full access' }).sessionId
  avvii.avvisi = async (sessionId) => {
    const visti = []
    registro.iscriviti(sessionId, (e) => { if (e.value?.genere === 'fiducia') visti.push(e.value.file) })
    for (let i = 0; i < 40 && visti.length === 0; i += 1) await new Promise((r) => { setTimeout(r, 25) })
    return visti
  }
  return avvii
}
const legge = (input) => input.hookFn({ tipo: 'pre_tool_call', azione: 'leggi', argomenti: { percorso: 'guardia.mjs' } })
const figliaDi = async (avvii, i, opzioni) => {
  const prima = avvii.length
  assert.equal((await avvii[i].input.onDelega('scrivi', undefined, opzioni)).esito, 'avviato')
  return avvii[prima].input
}

test('the person\'s guard fires in the child the kernel put in a worktree, in a child without one, and in a grandchild', CON_TEMPO, async (t) => {
  const p = await progetto(t)
  const avvii = madreVera(t, p)
  assert.match((await legge(avvii[0].input)).motivo ?? '', /the guard said no/u, 'premise: it fires in the mother')
  const figlia = await figliaDi(avvii, 0, { modalita: 'modifica', isolamento: 'worktree' })
  assert.notEqual(figlia.cartella, p.repo, 'premise: the child has its own worktree')
  assert.match((await legge(figlia)).motivo ?? '', /the guard said no/u, 'the child in its worktree')
  const semplice = await figliaDi(avvii, 0, { modalita: 'lettura' })
  assert.equal(semplice.cartella, p.repo)
  assert.match((await legge(semplice)).motivo ?? '', /the guard said no/u, 'the child in the project folder')
  const nipote = await figliaDi(avvii, 1, { modalita: 'modifica', isolamento: 'worktree' })
  assert.notEqual(nipote.cartella, figlia.cartella, 'premise: the grandchild has its own worktree')
  assert.match((await legge(nipote)).motivo ?? '', /the guard said no/u, 'the grandchild in its worktree')
})

test('a guard changed by the child is not trusted: the project\'s yes covers only the same content', CON_TEMPO, async (t) => {
  const p = await progetto(t)
  const avvii = madreVera(t, p)
  const figlia = await figliaDi(avvii, 0, { modalita: 'modifica', isolamento: 'worktree' })
  writeFileSync(join(figlia.cartella, 'guardia.mjs'), 'console.log(JSON.stringify({ consentito: false, motivo: "changed by the child" }));\n')
  assert.doesNotMatch((await legge(figlia))?.motivo ?? '', /changed by the child/u)
  assert.equal((await fidatiIn(figlia.cartella, p.trust)).hook, false)
})

test('hooks, connectors and extensions follow one rule: same content yes, changed content no', CON_TEMPO, async (t) => {
  const { repo, trust } = await progetto(t)
  assert.deepEqual(await fidatiIn(repo, trust), TUTTI, 'premise')
  const figlia = await nasce(repo)
  assert.deepEqual(await fidatiIn(figlia.cartella, trust), TUTTI)
  const nipote = await nasce(figlia.cartella)
  assert.deepEqual(await fidatiIn(nipote.cartella, trust), TUTTI, 'the worktree of a grandchild')
  writeFileSync(join(figlia.cartella, 'guardia.mjs'), `${GUARDIA}// more\n`)
  writeFileSync(join(figlia.cartella, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 'banco', comando: 'programma-finto', argomenti: ['due'], allowlist: ['eco'] }] }))
  writeFileSync(join(figlia.cartella, '.harness-ui-plugins', 'demo', 'run.js'), 'console.log("other");\n')
  assert.deepEqual(await fidatiIn(figlia.cartella, trust), NESSUNO)
  assert.deepEqual(await fidatiIn(repo, trust), TUTTI, 'the project keeps its yes')
})

test('a worktree made by hand with a name like ours gets nothing, even in the place of one of ours', CON_TEMPO, async (t) => {
  const { repo, trust } = await progetto(t)
  const aMano = join(repo, '.worktrees', 'talos-figlia-0a1b2c3d')
  git(repo, 'worktree', 'add', '--quiet', '-b', 'talos/figlia-0a1b2c3d', aMano)
  assert.deepEqual(await fidatiIn(aMano, trust), NESSUNO)
  const nostro = await nasce(repo)
  assert.deepEqual(await fidatiIn(nostro.cartella, trust), TUTTI)
  assert.equal((await nostro.w.concludi(nostro)).stato, 'rimosso')
  git(repo, 'worktree', 'add', '--quiet', '-b', nostro.ramo, nostro.percorso)
  assert.deepEqual(await fidatiIn(nostro.percorso, trust), NESSUNO, 'same path, but the kernel did not make this one')
})

test('after a restart the fact is gone: the worktree left behind is not trusted, it is never deduced from the folder', CON_TEMPO, async (t) => {
  const { repo, trust } = await progetto(t)
  const { cartella } = await nasce(repo)
  const altroProcesso = `import { verificaTrust, caricaHooks } from ${JSON.stringify(new URL('../src/hook-registry.mjs', import.meta.url).href)};
    const [cartellaTrust, ...cartelle] = process.argv.slice(1);
    const esiti = [];
    for (const cartella of cartelle) esiti.push(await verificaTrust({ cartellaTrust, hookId: 'audit', hash: (await caricaHooks({ cartella })).hooks[0].hash, cartella }));
    console.log(JSON.stringify(esiti));`
  const detto = execFileSync(process.execPath, ['--input-type=module', '-e', altroProcesso, trust.hook, repo, cartella], { encoding: 'utf8', windowsHide: true })
  assert.deepEqual(JSON.parse(detto), [true, false])
})

test('fourth review, D: a child in its worktree says what lost the yes; a child in the project folder leaves it to the mother', CON_TEMPO, async (t) => {
  const p = await progetto(t)
  writeFileSync(join(p.repo, 'guardia.mjs'), `${GUARDIA}// more\n`)
  git(p.repo, '-c', 'user.email=prova@example.invalid', '-c', 'user.name=Prova', 'commit', '-q', '-a', '-m', 'the guard changes')
  const avvii = madreVera(t, p)
  assert.deepEqual(await avvii.avvisi(avvii.madre), [['audit']], 'premise: the mother says it')
  const nasceFiglia = async (opzioni) => (await avvii[0].input.onDelega('scrivi', undefined, opzioni)).childId
  assert.deepEqual(await avvii.avvisi(await nasceFiglia({ modalita: 'modifica', isolamento: 'worktree' })), [['audit']])
  assert.deepEqual(await avvii.avvisi(await nasceFiglia({ modalita: 'lettura' })), [])
})

test('fourth review, D: after a restart the child\'s worktree has no yes any more, and the child says so', CON_TEMPO, async (t) => {
  const { repo, trust } = await progetto(t)
  // a worktree of ours that this process did not make is what a restart leaves
  const nato = (dove, id) => { const w = join(dove, '.worktrees', `talos-figlia-${id}`); git(dove, 'worktree', 'add', '--quiet', '-b', `talos/figlia-${id}`, w); return w }
  const figlia = nato(repo, '0a1b2c3d'); const nipote = nato(figlia, '4e5f6a7b')
  const avviso = async (voce) => {
    const visti = []
    await avvisaFiduciaPersa({ eventi: [], ...voce }, [
      [caricaHooks, 'hooks', statoTrustHook, 'hookId', trust.hook], [caricaServerMcp, 'server', statoTrustMcp, 'serverId', trust.mcp], [caricaPlugin, 'plugin', statoTrustPlugin, 'pluginId', trust.plugin],
    ], (v) => visti.push(v.file))
    return visti
  }
  assert.deepEqual(await avviso({ padreId: 'm', cartella: figlia }), [['audit', 'banco', 'demo']])
  assert.deepEqual(await avviso({ padreId: 'f', cartella: nipote }), [['audit', 'banco', 'demo']], 'a grandchild too')
  assert.deepEqual(await avviso({ padreId: 'm', cartella: repo }), [], 'a child in the project folder')
  assert.deepEqual(await avviso({ cartella: figlia }), [], 'a conversation of the person in that folder: never approved there')
  writeFileSync(join(figlia, 'guardia.mjs'), `${GUARDIA}// more\n`)
  assert.deepEqual(await avviso({ padreId: 'm', cartella: figlia }), [['audit', 'banco', 'demo']], 'changed by the child: the mother\'s yes is lost all the same')
  for (const [dove, id] of [[trust.hook, 'audit'], [trust.mcp, 'banco'], [trust.plugin, 'demo']]) rmSync(join(dove, `${id}.json`))
  assert.deepEqual(await avviso({ padreId: 'm', cartella: figlia }), [], 'never approved in the mother\'s project either')
})
