/*
 * Trust, round 3, point 6 (22/12/2026): what had the person's yes and lost it stops running, and the chat says so ONCE per item,
 *   naming what and where to approve it again. Never at every turn, never for what was never approved, never to the model.
 */
import assert from 'node:assert/strict'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { inspect } from 'node:util'

import { leggiAvvisoSenzaCarta, testiAvvisoSenzaCarta } from '../frontend/src/components/avviso-senza-carta.js'
import testi from '../frontend/src/i18n/testi/senza-carta.js'
import { avvisaFiduciaPersa } from '../src/fiducia-per-progetto.mjs'
import { caricaHooks, fidaHook, statoTrustHook } from '../src/hook-registry.mjs'
import { caricaServerMcp, fidaServerMcp, statoTrustMcp } from '../src/mcp-registry.mjs'
import { caricaPlugin, fidaPlugin, statoTrustPlugin } from '../src/plugin-registry.mjs'
import { createSessionRegistry } from '../src/session-registry.mjs'
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const NOME = 'talos.senza-carta'
const aspetta = async (vero) => { for (let i = 0; i < 100 && !vero(); i += 1) await new Promise((r) => { setTimeout(r, 20) }) }

/** A project with one hook, one connector and one extension; `approva` gives the person's yes to all three. */
async function progetto(t, { approva }) {
  const base = realpathSync.native(cartellaDiProva('talos-fiducia-avviso-'))
  t.after(() => rimuoviCartellaDiProva(base))
  const repo = join(base, 'progetto'); const plugin = join(repo, '.harness-ui-plugins', 'demo')
  mkdirSync(plugin, { recursive: true })
  const scrivi = (giro) => {
    writeFileSync(join(repo, 'guardia.mjs'), `// ${giro}\nconsole.log('{"consentito":true}')\n`)
    writeFileSync(join(repo, '.harness-ui-hooks.json'), JSON.stringify({ hooks: [{ id: 'audit', eventi: ['pre_tool_call'], comando: 'node guardia.mjs' }] }))
    writeFileSync(join(repo, '.harness-ui-mcp.json'), JSON.stringify({ server: [{ id: 'banco', comando: 'programma-finto', argomenti: [giro], allowlist: ['eco'] }] }))
    scriviEstensione(giro)
  }
  const scriviEstensione = (giro) => {
    writeFileSync(join(plugin, 'plugin.json'), JSON.stringify({ id: 'demo', nome: 'Demo', descrizione: giro, hooks: [],
      tools: [{ nome: 'saluta', descrizione: 'Says hello', comando: 'node .harness-ui-plugins/demo/run.js' }] }))
    writeFileSync(join(plugin, 'run.js'), 'console.log("hello");\n')
  }
  scrivi('uno')
  const [hook, mcp, plug] = ['hook', 'mcp', 'plugin'].map((nome) => { mkdirSync(join(base, nome)); return join(base, nome) })
  if (approva) {
    await fidaHook({ cartellaTrust: hook, hookId: 'audit', hash: (await caricaHooks({ cartella: repo })).hooks[0].hash, cartella: repo })
    await fidaServerMcp({ cartellaTrust: mcp, serverId: 'banco', hash: (await caricaServerMcp({ cartella: repo })).server[0].hash, cartella: repo })
    await fidaPlugin({ cartellaTrust: plug, pluginId: 'demo', hash: (await caricaPlugin({ cartella: repo })).plugin[0].hash, cartella: repo })
  }
  return { repo, scrivi, scriviEstensione, trust: { cartellaTrustHook: hook, cartellaTrustMcp: mcp, cartellaTrustPlugin: plug } }
}

/** The real registry; each turn of the test ends as a finished one, and gives back what the model side received. */
function conversazione(t, { repo, trust }) {
  const giri = []
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'z-ai/glm-5.3-flash', chiave: 'chiave-finta', ...trust,
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => {
      const n = giri.push(input)
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}` })
      await new Promise((r) => { setTimeout(r, 400) }) // the turn lasts long enough for the notice to be seen while it runs
      input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}` })
      return { ok: true, esito: { detto: 'done', comeFinita: 'finito', messaggi: [{ role: 'user', content: 'ciao' }, { role: 'assistant', content: 'done' }] } }
    },
  })
  t.after(async () => { try { await registro.chiudi?.({ attesaMassimaMs: 2_000 }) } catch { /* cleanup anyway */ } })
  const { sessionId } = registro.avviaLibero({ cartellaLibera: repo, consegna: 'ciao', permessi: 'Full access' })
  const eventi = []
  registro.iscriviti(sessionId, (e) => eventi.push(e))
  const finiti = () => eventi.filter((e) => e.type === 'RunFinished').length
  return {
    giri, avvisi: () => eventi.filter((e) => e.type === 'CUSTOM' && e.name === NOME).map((e) => e.value),
    finito: async (n) => { await aspetta(() => finiti() >= n); assert.equal(finiti(), n, `premise: turn ${n} ended`); await new Promise((r) => { setTimeout(r, 100) }) },
    ancora: () => registro.resume(sessionId, 'ancora'),
  }
}

/* The reading of a turn can end late, in the middle of the next writing: how the names are shared among the notices is not a promise, once each is. */
test('what lost the yes is named once, not at every turn, and the model never gets it', { timeout: 60_000 }, async (t) => {
  const p = await progetto(t, { approva: true })
  const c = conversazione(t, p)
  await c.finito(1)
  assert.deepEqual(c.avvisi(), [], 'everything is still trusted: silence')
  p.scrivi('due')
  c.ancora(); await c.finito(2)
  const nominate = () => c.avvisi().flatMap((a) => a.file)
  await aspetta(() => nominate().length >= 3)
  assert.deepEqual(nominate().sort(), ['audit', 'banco', 'demo'])
  assert.ok(c.avvisi().every((a) => a.genere === 'fiducia'))
  c.ancora(); await c.finito(3)
  assert.deepEqual(nominate().sort(), ['audit', 'banco', 'demo'], 'the third turn does not repeat them')
  assert.doesNotMatch(inspect(c.giri[2], { depth: 8, maxArrayLength: null }), /fiducia-persa/u, 'never in what the model side receives')
})

test('two losses in two turns: two notices, the second with the new names only, then silence', { timeout: 60_000 }, async (t) => {
  const { repo, scrivi, scriviEstensione, trust } = await progetto(t, { approva: true })
  const voce = { cartella: repo, eventi: [] }
  const giro = () => avvisaFiduciaPersa(voce, [
    [caricaHooks, 'hooks', statoTrustHook, 'hookId', trust.cartellaTrustHook],
    [caricaServerMcp, 'server', statoTrustMcp, 'serverId', trust.cartellaTrustMcp],
    [caricaPlugin, 'plugin', statoTrustPlugin, 'pluginId', trust.cartellaTrustPlugin],
  ], (value) => voce.eventi.push({ type: 'CUSTOM', name: NOME, value }))
  const nomi = () => voce.eventi.map((e) => e.value.file)
  await giro()
  assert.deepEqual(nomi(), [], 'premise: everything is still trusted')
  scriviEstensione('due'); await giro()
  assert.deepEqual(nomi(), [['demo']])
  scrivi('tre'); await Promise.all([giro(), giro()]) // two readings at once: each checks again right before it speaks
  assert.deepEqual(nomi(), [['demo'], ['audit', 'banco']])
  await giro()
  assert.equal(nomi().length, 2, 'the turn after: silence')
  // the page keeps one row per id: with the same id the second notice would take the place of the first
  assert.equal(new Set(voce.eventi.map((e) => leggiAvvisoSenzaCarta(e).idAvviso)).size, 2)
})

test('what was never approved is not «lost»: silence', { timeout: 60_000 }, async (t) => {
  const c = conversazione(t, await progetto(t, { approva: false }))
  await c.finito(1)
  assert.deepEqual(c.avvisi(), [])
})

/** The archives as 0.2.9 wrote them (0adced1b3): one yes for every project, with no project in it. */
async function siDiPrima({ repo, trust }) {
  const scrivi = (dove, id, si) => writeFileSync(join(dove, `${id}.json`), JSON.stringify({ ...si, fidatoIl: '2026-12-20T10:00:00.000Z' }))
  scrivi(trust.cartellaTrustHook, 'audit', { hash: (await caricaHooks({ cartella: repo })).hooks[0].hash })
  scrivi(trust.cartellaTrustMcp, 'banco', { hash: (await caricaServerMcp({ cartella: repo })).server[0].hash })
  scrivi(trust.cartellaTrustPlugin, 'demo', { schema: 2, hash: (await caricaPlugin({ cartella: repo })).plugin[0].hash })
}

test('fourth review, A: after the update a yes saved before it counted for one project is named too', { timeout: 60_000 }, async (t) => {
  const p = await progetto(t, { approva: false })
  await siDiPrima(p)
  const c = conversazione(t, p)
  await c.finito(1)
  assert.deepEqual(c.avvisi(), [{ idAvviso: 'fiducia-persa', genere: 'fiducia', file: ['audit', 'banco', 'demo'] }])
})

test('what is approved in another project only was never approved here: silence', { timeout: 60_000 }, async (t) => {
  const altro = await progetto(t, { approva: true })
  const { repo } = await progetto(t, { approva: false }) // same names, same content, the archives of the other one
  const c = conversazione(t, { repo, trust: altro.trust })
  await c.finito(1)
  assert.deepEqual(c.avvisi(), [])
})

test('the row names the items and says where to approve them, in English and in Italian', () => {
  const v = leggiAvvisoSenzaCarta({ type: 'CUSTOM', name: NOME, value: { idAvviso: 'fiducia-persa', genere: 'fiducia', file: ['audit', 'banco'] } })
  assert.equal(v.annulla, null)
  const { riga, dettagli } = testiAvvisoSenzaCarta(v)
  assert.ok([testi.en['row.trust'], testi.it['row.trust']].includes(riga), riga) // the language is the one of the run
  assert.match(dettagli, /audit, banco/u)
  assert.match(testi.en['details.trust'], /\{nomi\}.*in Extensions\./u)
  assert.match(testi.it['details.trust'], /\{nomi\}.*in Estensioni\./u)
  assert.equal(leggiAvvisoSenzaCarta({ type: 'CUSTOM', name: NOME, value: { idAvviso: 'x', genere: 'altro' } }), null)
})
