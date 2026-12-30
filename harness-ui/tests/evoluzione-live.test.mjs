import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { misuraGiro } from '../scripts/evoluzione-misure.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const modello = 'z-ai/glm-5.3-flash'
const voce = { id: modello, contextLength: 10000, prezzoPrompt: '0.00005', prezzoCompletion: '0.0001' }
const router = 'https://openrouter.ai/api/v1/chat/completions'
const post = (model = modello) => ({ method: 'POST', body: JSON.stringify({ model, max_tokens: 20000 }) })
const risposta = cost => Response.json({ usage: { cost } })
const limiti = () => import('../scripts/evoluzione-limiti.mjs')
const cli = async t => {
  t.mock.method(process, 'exit', () => assert.fail('Importing the CLI must not run it'))
  return import('../scripts/evoluzione-live.mjs')
}

test('EV1-LIVE-PORT loopback bench stays in 5150-5159 and requires exactly one mode', async t => {
  const { opzioniBanco } = await cli(t)
  const { porta, modelli, secco } = opzioniBanco(['--live'])
  assert.match(String(porta), /^515[0-9]$/u)
  assert.equal(secco, false)
  assert.deepEqual(modelli, [modello, 'chatgpt:gpt-6-luna', 'qwen/qwen3.7-flash'])
  for (const args of [[], ['--prova-a-secco', '--live'], ['--live', '--desktop'], ['--live', '--desktop=relative.exe']])
    assert.throws(() => opzioniBanco(args), /Invalid live bench options/)
})

test('EV1-LIVE-SCOPE installed scope pairs the real executable with its packaged server', async t => {
  const { opzioniBanco } = await cli(t)
  const exe = resolve('installed', 'TALOS.exe')
  for (const mode of ['--prova-a-secco', '--live']) {
    const o = opzioniBanco([mode, '--desktop=' + exe])
    assert.equal(o.comando, exe)
    assert.equal(o.percorsi.server, resolve('installed', 'resources', 'harness-ui', 'server.mjs'))
    assert.equal(o.percorsi.bootstrap, resolve('installed', 'resources', 'app', 'child-bootstrap.mjs'))
    assert.equal(o.secco, mode === '--prova-a-secco')
  }
  assert.equal(opzioniBanco(['--live']).comando, process.execPath)
  assert.throws(() => opzioniBanco(['--live', '--desktop=' + join(resolve('bad'), 'node.exe')]), /Invalid live bench options/)
})

test('EV1-LIVE-DRY only public local status, only known configured names, never a turn', async t => {
  const { fornitoriConfigurati } = await cli(t)
  const letture = []
  const nomi = await fornitoriConfigurati(async (path, body) => {
    letture.push(path)
    assert.equal(body, undefined)
    if (path === '/providers') return { items: [
      { id: 'openrouter', keyConfigured: true, pool: ['private'] },
      { id: 'anthropic', keyConfigured: false }, { id: 'openai', keyConfigured: 'false' },
      { id: 'private', keyConfigured: true },
    ] }
    if (path === '/auth/chatgpt/stato') return { collegato: true, email: 'private' }
    assert.fail(path)
  })
  assert.deepEqual(letture, ['/providers', '/auth/chatgpt/stato'])
  assert.deepEqual(nomi.sort(), ['chatgpt', 'openrouter'])
})

test('EV1-LIVE-USD charges completed usage across models and refuses the next worst case before dispatch', async () => {
  const { creaLimite } = await limiti()
  let invii = 0
  const banco = creaLimite(async (_, init) => {
    ++invii
    assert.equal(JSON.parse(init.body).max_tokens, 4096)
    return risposta(0.6)
  })
  banco.inizia(voce)
  await banco.fetch(router, post())
  assert.equal(banco.fine().spentUsd, 0.6)
  const qwen = 'qwen/qwen3.7-flash'
  banco.inizia({ ...voce, id: qwen })
  await banco.fetch(router, post(qwen))
  // 1.20 + (10,000 × .00005 + 4,096 × .0001) > 2
  await assert.rejects(banco.fetch(router, post(qwen)), /Model or limit refused/)
  const r = banco.fine()
  assert.equal(invii, 2)
  assert.equal(r.spentUsd, 1.2)
  assert.equal(r.costEstimateUsd, 0.6)
  assert.equal(r.stopAll, true)
  assert.equal(r.reason, 'spending limit')
})

test('EV1-LIVE-USD exact exhaustion stops immediately and never starts another chat', async t => {
  const { creaLimite } = await limiti()
  const { eseguiModelli } = await cli(t)
  const banco = creaLimite(async () => risposta(1))
  const aperti = [], risultati = []
  const api = async () => ({ modelli: [{ ...voce, prezzoPrompt: '0.0001', prezzoCompletion: '0' }] })
  await eseguiModelli([modello, 'qwen/qwen3.7-flash'], api, (nome, dati) => banco[nome](dati), async id => {
    aperti.push(id)
    await banco.fetch(router, post())
    await banco.fetch(router, post())
    assert.equal(banco.stato().stopAll, true)
    return { success: false }
  }, r => risultati.push(r))
  assert.deepEqual(aperti, [modello])
  assert.equal(risultati.length, 1)
  assert.equal(risultati[0].spentUsd, 2)
  assert.equal(risultati[0].requests, 2)
})

test('EV1-LIVE-COUNT concurrent retries cannot send a thirteenth request', async () => {
  const { creaLimite } = await limiti()
  const ferme = Promise.withResolvers()
  let invii = 0
  const banco = creaLimite(async () => { ++invii; await ferme.promise; return risposta(0.01) })
  banco.inizia({ ...voce, prezzoPrompt: 0.000001, prezzoCompletion: 0.000002 })
  const tutte = Promise.allSettled(Array.from({ length: 20 }, () => banco.fetch(router, post())))
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(invii >= 1 && invii <= 12)
  ferme.resolve()
  const esiti = await tutte
  assert.equal(esiti.filter(e => e.status === 'fulfilled').length, 12)
  assert.equal(invii, 12)
  assert.equal(banco.stato().reason, 'request limit')
  assert.equal(banco.fine().stopAll, false)
  assert.equal(banco.inizia({ ...voce, id: 'qwen/qwen3.7-flash' }).requests, 0)
})

test('EV1-LIVE-USD unknown price, bad window and oversized first reservation cannot open a chat', async t => {
  const { creaLimite } = await limiti()
  const { eseguiModelli } = await cli(t)
  for (const cambio of [{ prezzoPrompt: null }, { prezzoCompletion: -1 }, { contextLength: 0 }, { prezzoPrompt: '1' }]) {
    const banco = creaLimite(() => assert.fail('send'))
    const risultati = []
    await eseguiModelli([modello], async () => ({ modelli: [{ ...voce, ...cambio }] }),
      (nome, dati) => banco[nome](dati), () => assert.fail('chat'), r => risultati.push(r))
    assert.equal(risultati[0].success, false)
    assert.equal(risultati[0].requests, 0)
    assert.equal(risultati[0].spentUsd, 0)
  }
})

test('EV1-LIVE-WIRE no unexpected provider, no redirect, SSE usage and response preserved', async () => {
  const { creaLimite } = await limiti()
  const testo = 'data: {"usage":{"cost":0.0123}}\r\n\r\ndata: [DONE]\n\n'
  const banco = creaLimite(async (url, init) => {
    assert.equal(url, router)
    assert.equal(init.redirect, 'error')
    return new Response(testo, { headers: { 'content-type': 'text/event-stream' } })
  })
  await assert.rejects(banco.fetch(router, post()), /Outside the live bench/)
  banco.inizia(voce)
  await assert.rejects(banco.fetch('https://example.org/chat/completions', post()), /Outside the live bench/)
  await assert.rejects(banco.fetch(router, post('different')), /Model or limit refused/)
  assert.equal(await (await banco.fetch(router, post())).text(), testo)
  assert.equal(banco.stato().requests, 1)
  assert.equal(banco.fine().spentUsd, 0.0123)
})

test('EV1-LIVE-WIRE Responses token usage counts and a missing bill retains the reservation', async () => {
  const { creaLimite } = await limiti()
  const url = 'https://api.openai.com/v1/responses'
  const dati = post('gpt-6-luna')
  let n = 0
  const banco = creaLimite(async (_, init) => {
    assert.equal(JSON.parse(init.body).max_output_tokens, 4096)
    return ++n === 1 ? Response.json({ usage: { input_tokens: 100, output_tokens: 20 } }) : Response.json({})
  })
  banco.inizia({ ...voce, id: 'openai:gpt-6-luna' })
  await banco.fetch(url, dati)
  assert.equal(banco.stato().spentUsd, 0.007)
  await banco.fetch(url, dati)
  assert.equal(banco.stato().stopAll, true)
  assert.ok(banco.stato().reservedUsd >= 0.9096)
  await assert.rejects(banco.fetch(url, dati), /Model or limit refused/)
  assert.equal(n, 2)
})

test('EV1-ACTION evidence follows kernel normalization without coercing non-strings', () => {
  const eventi = [{ action: ' ProPose ' }, { call: { action: '  WRITE ' } }, { action: ['check'] }].flatMap((a, toolCallId) => [
    { type: 'ToolCallStart', toolCallName: 'creations', toolCallId },
    { type: 'ToolCallArgs', delta: JSON.stringify(a), toolCallId },
    { type: 'ToolCallResult', content: '{}', toolCallId },
  ])
  assert.deepEqual(misuraGiro(eventi).actions, ['propose', 'write', 'other'])
})

test('EV1-LIVE-STREAM headers arrive before the bill and the reservation survives split SSE', async () => {
  const { creaLimite } = await limiti()
  const pipe = new TransformStream()
  const banco = creaLimite(async () => new Response(pipe.readable, { headers: { 'content-type': 'text/event-stream' } }))
  banco.inizia(voce)
  let intestazioni = false
  const lettura = banco.fetch(router, post()).then(r => { intestazioni = true; return r.text() })
  await new Promise(resolve => setImmediate(resolve))
  const ricevute = intestazioni
  assert.ok(banco.stato().reservedUsd >= 0.9096)
  const scrivi = pipe.writable.getWriter()
  for (const pezzo of ['data: {"usa', 'ge":{"cost":0.07}}\n\ndata: [DONE]\n\n']) await scrivi.write(Buffer.from(pezzo))
  await scrivi.close()
  await lettura
  assert.equal(ricevute, true)
  assert.equal(banco.stato().reservedUsd, 0)
  assert.equal(banco.fine().spentUsd, 0.07)
})

test('EV1-LIVE-PRICE whitespace and non-scalar rates cannot authorize free traffic', async () => {
  const { creaLimite } = await limiti()
  for (const prezzoPrompt of ['   ', [], {}, true]) {
    const b = creaLimite(() => assert.fail('send'))
    assert.equal(b.inizia({ ...voce, prezzoPrompt }).stopAll, true)
  }
})

test('EV1-LIVE-RESERVE no double spending while waiting or after an ambiguous failure', async () => {
  const { creaLimite } = await limiti()
  let invii = 0
  const attesa = Promise.withResolvers()
  const banco = creaLimite(() => { ++invii; return attesa.promise })
  banco.inizia({ ...voce, prezzoPrompt: '0.0001' })
  const primo = banco.fetch(router, post())
  await assert.rejects(banco.fetch(router, post()), /Model or limit refused/)
  assert.equal(invii, 1)
  attesa.reject(new Error('timeout'))
  await assert.rejects(primo, /timeout/)
  assert.ok(banco.stato().reservedUsd > 1)
  assert.equal(banco.fine().stopAll, true)
})

test('EV1-LIVE-ROUTING binds the router prices and preserves exclusions and smaller token limits', async () => {
  const { creaLimite } = await limiti()
  const inviati = []
  const banco = creaLimite(async (_, init) => { inviati.push(JSON.parse(init.body)); return risposta(0) })
  banco.inizia(voce)
  const invia = extra => banco.fetch(router, { method: 'POST', body: JSON.stringify({ model: modello, ...extra }) })
  await invia({ provider: { ignore: ['excluded'] }, max_tokens: 300 })
  assert.deepEqual(inviati[0].provider, { ignore: ['excluded'], max_price: { prompt: 50, completion: 100, request: 0 } })
  assert.equal(inviati[0].max_tokens, 300)
  await assert.rejects(invia({ n: 2 }), /Unbounded completion/)
  await assert.rejects(invia({ max_tokens: 'bad' }), /Unbounded completion/)
  assert.equal(inviati.length, 1)
})

test('EV1-LIVE-CATALOG unavailable Luna prices preserve the balance and block further chats', async t => {
  const { creaLimite } = await limiti()
  const { eseguiModelli } = await cli(t)
  const banco = creaLimite(async () => risposta(0.01))
  const risultati = []
  await eseguiModelli([modello, 'chatgpt:gpt-6-luna', 'qwen/qwen3.7-flash'], async path => {
    if (path === '/providers/chatgpt/models') throw new Error('unavailable')
    return { modelli: [voce] }
  }, (nome, dati) => banco[nome](dati), async id => {
    assert.equal(id, modello)
    await banco.fetch(router, post())
    return { success: true }
  }, r => risultati.push(r))
  assert.deepEqual(risultati.map(r => [r.requests, r.spentUsd, r.success]), [[1, 0.01, true], [0, 0.01, false]])
  assert.equal(risultati[1].reason, 'unknown price or context')
})

test('EV1-LIVE-IPC real preload acknowledges only commands and accounts for the stub transport', { timeout: 15000 }, async t => {
  const { canaleBanco } = await cli(t)
  const dati = fileURLToPath(new URL('../../test-results/', import.meta.url))
  mkdirSync(dati, { recursive: true })
  const dir = mkdtempSync(join(dati, 'ev1-live-ipc-'))
  const finto = 'globalThis.fetch = async () => Response.json({usage:{cost:0.02}})'
  const prova = 'process.on("message", async m => { if (m.tipo === "prova") {' +
    'await fetch(' + JSON.stringify(router) + ',' + JSON.stringify(post()) + '); process.send({tipo:"finita"}) } })'
  const figlio = spawn(process.execPath, ['--max-old-space-size=8192',
    '--import', 'data:text/javascript,' + encodeURIComponent(finto),
    '--import', new URL('../scripts/evoluzione-server.mjs', import.meta.url).href,
    '--eval', prova, fileURLToPath(new URL('../server.mjs', import.meta.url))], {
    cwd: dir, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    env: { SystemRoot: process.env.SystemRoot, TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_DESKTOP_DATA_DIR: dir },
  })
  const uscita = once(figlio, 'exit')
  t.after(async () => { figlio.kill(); await uscita; rimuoviCartellaDiProva(dir) })
  const stati = []
  const comando = canaleBanco(figlio, s => stati.push(s))
  assert.equal((await comando('inizia', voce)).requests, 0)
  figlio.send({ tipo: 'prova' })
  const completato = Promise.withResolvers()
  figlio.on('message', m => { if (m.tipo === 'finita') completato.resolve() })
  await Promise.race([completato.promise, uscita])
  const conto = await comando('fine')
  assert.equal(stati[0].requests, 1)
  assert.ok(stati[0].reservedUsd > 0)
  assert.equal(conto.spentUsd, 0.02)
  assert.equal(conto.reservedUsd, 0)
})
