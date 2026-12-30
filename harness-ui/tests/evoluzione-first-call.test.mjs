import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { validaCreazione } from '../src/evoluzione/validatore.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { DEFINIZIONE_CREAZIONI, AZIONI_CREAZIONI } from '../src/kernel/talosHarness.mjs'
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const proposta = { action: 'propose', intento: 'Una pagina di saluto' }
const id = 'crz_abcdef'
const pagina = 'root = Pagina("My page", [Testo("Hello")])'
const scrivi = source => ({ action: 'write', id, source })
const cambia = (old, nuovo) => ({ action: 'patch', id, edits: [{ old, new: nuovo }] })
const check = { action: 'check', id }
const submit = { action: 'submit', id }

function banco(t) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-first-'))
  const servizio = creaServizioCreazioni({ cartellaDati })
  // The «Activate» card runs in the background: wait for its real end (quota.sqlite closed) before removing the folder.
  t.after(async () => { await servizio.svuota(); rimuoviCartellaDiProva(cartellaDati) })
  const controlli = [], carte = []
  const fn = creaAttrezzoCreazioni({ servizio, idNuovo: () => id,
    valida: input => { controlli.push(input); return validaCreazione(input) } })
  const chiama = arg => fn(arg, { livelloAccesso: 'su-richiesta', sessionId: 'qui', messaggioDelGiro: () => 'ora',
    chiediApprovazione: async c => { carte.push(c); return false } })
  return { chiama, servizio, carte, controlli }
}

test('EV1-FIRST-CALL-01 minimal proposal, executable starter, automatic checks, content cache and one freeze', async t => {
  const { chiama, servizio, carte, controlli } = banco(t)
  const p = await chiama(proposta)
  assert.equal(p.ok, true, p.testo)
  assert.deepEqual([p.id, p.state, p.next, p.errors, p.warnings, p.repairsRemaining], [id, 'BOZZA', 'write', [], [], TETTI.riparazioni])
  assert.equal(p.starter, pagina)
  assert.ok(DEFINIZIONE_CREAZIONI.function.description.includes(p.starter))
  assert.equal((await chiama(submit)).ok, false)
  const w = await chiama(scrivi(p.starter))
  assert.deepEqual([w.ok, w.state, w.next], [true, 'IN_SCRITTURA', 'check'])
  assert.equal((await chiama(check)).next, 'submit')
  assert.equal(controlli.length, 1)
  const rotto = await chiama(cambia('Testo', 'Falso'))
  assert.deepEqual([rotto.ok, rotto.state, rotto.next], [false, 'ROTTA', 'patch'])
  assert.match(rotto.errors[0].path, /Falso/u)
  assert.equal(rotto.errors[0].riga, 1)
  assert.equal((await chiama(submit)).ok, false)
  assert.deepEqual((await chiama(check)).errors, rotto.errors)
  assert.equal(controlli.length, 2)
  const verde = await chiama(cambia('Falso', 'Testo'))
  assert.deepEqual([verde.ok, verde.repairsRemaining], [true, TETTI.riparazioni - 1])
  const s = await chiama(submit)
  assert.deepEqual([s.ok, s.state, s.next], [true, 'CONTROLLATA', 'stop'])
  assert.equal(controlli.length, 3)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal((await chiama(submit)).ok, false)
  assert.equal(carte.length, 1)
  const { manifesto } = (await servizio.magazzino.leggiVersione(id, 1))
  assert.deepEqual(manifesto.richiesta, { sessionId: 'qui', messageId: 'ora' })
  assert.deepEqual([manifesto.gradino, manifesto.posti, manifesto.capacita], ['L0', [{ tipo: 'pagina' }], { legge: [], fa: [], rete: [] }])
  assert.equal((await chiama(scrivi(pagina.replace('Hello', 'Ciao')))).ok, true)
  assert.equal(controlli.at(-1).superficie.versione, 2)
})

test('EV1-FIRST-CALL-01 identical gate failures stop even after an unrelated edit', async t => {
  const { chiama, carte } = banco(t)
  await chiama(proposta)
  const r = await chiama(scrivi(pagina.replace('Testo', 'Falso')))
  assert.equal(r.repairsRemaining, TETTI.riparazioni)
  const ancora = await chiama(cambia('Hello', 'Ciao'))
  assert.deepEqual([ancora.ok, ancora.state, ancora.next, ancora.repairsRemaining], [false, 'ROTTA', 'stop', 0])
  for (const arg of [cambia('Falso', 'Testo'), scrivi(pagina), check, submit]) assert.equal((await chiama(arg)).next, 'stop')
  assert.equal(carte.length, 0)
})

test('EV1-FIRST-CALL-01 distinct errors exhaust the shared patch and rewrite budget', async t => {
  const { chiama, carte } = banco(t)
  await chiama(proposta)
  const r = await chiama(scrivi('bad'))
  assert.equal(r.ok, false)
  assert.equal((await chiama(cambia('bad', 'root = 1+1'))).repairsRemaining, 1)
  const ultimo = await chiama(scrivi('root = Pagina("x", [manca])'))
  assert.deepEqual([ultimo.ok, ultimo.state, ultimo.next, ultimo.repairsRemaining], [false, 'ROTTA', 'stop', 0])
  for (const a of [scrivi(pagina), cambia('manca', 'Testo("X")'), submit]) assert.equal((await chiama(a)).ok, false)
  assert.equal(carte.length, 0)
})

test('EV1-FIRST-CALL-01 failed replacements on a broken draft cannot loop or mutate source', async t => {
  const { chiama } = banco(t)
  await chiama(proposta)
  await chiama(scrivi('bad'))
  const a = cambia('missing', 'x')
  assert.equal((await chiama(a)).repairsRemaining, 1)
  assert.equal((await chiama(a)).next, 'stop')
  assert.equal((await chiama(cambia('bad', pagina))).ok, false)
})

test('EV1-SCHEMA-01 closed host arguments, placement and capability catalogue', async t => {
  const { chiama } = banco(t)
  for (const extra of [{ intento: '' }, { intento: '  ' }, { intento: 'x'.repeat(501) }, { richiesta: { messageId: 'ora' } },
    { deltaDiAutorita: 'nessuno' }, { id }, { posti: [{ tipo: 'unknown' }] }, { posti: [{ tipo: 'pagina', extra: 7 }] },
    { capacita: { fa: [{ capacita: 'chat.send' }] } }, { capacita: { fa: [{ id: 'm', capacita: 'tool.run' }] } },
    { capacita: { legge: [{ id: 'w', capacita: 'web.get' }] } }, { capacita: { rete: ['http://x'] } }]) {
    assert.equal((await chiama({ ...proposta, ...extra })).ok, false, JSON.stringify(extra))
  }
  assert.equal((await chiama({ ...proposta, gradino: 'L1', posti: [{ tipo: 'voce', luogo: 'talos:barra' }],
    capacita: { fa: [{ id: 'a', capacita: 'tool.run', attrezzo: 'time_now' }],
      legge: [{ id: 'q', capacita: 'web.get', dominio: 'https://example.org' }], rete: ['https://example.org'] } })).ok, true)
  for (const arg of [scrivi(''), scrivi(' '), { ...await scrivi(pagina), other: 1 }, { ...check, source: pagina }, { ...submit, versione: 1 },
    { action: 'patch', id, edits: [] }, cambia('', ''), cambia('a', 1), { action: 'request_rollback', id, versione: '1' },
    { action: 'request_rollback', id, versione: 0 }, { action: 'request_rollback', id, versione: 1, impronta: 'pc' }, { action: 'list', id }, { ...check, id: 'crz_1' }]) {
    const r = await chiama(arg)
    assert.equal(r.ok, false, JSON.stringify(arg))
    assert.ok(r.errors[0].path, JSON.stringify(arg))
  }
})

function schemaStretto(schema) {
  if (schema.type === 'object') {
    assert.equal(schema.additionalProperties, false)
    assert.deepEqual(schema.required, Object.keys(schema.properties))
    for (const child of Object.values(schema.properties)) schemaStretto(child)
  }
  for (const key of ['oneOf', 'allOf', 'if', 'then', 'not', 'minLength', 'maxLength', 'minimum', 'minItems']) assert.ok(!(key in schema), key)
  if (schema.items) schemaStretto(schema.items)
  for (const child of schema.anyOf ?? []) schemaStretto(child)
}

for (const provider of ['openai-compatible', 'openai', 'anthropic']) test('EV1-SCHEMA-01 strict ' + provider, async () => {
  let tool = DEFINIZIONE_CREAZIONI.function
  if (provider !== 'openai-compatible') {
    let wire
    await assert.rejects(nativeProviderResponse({ provider, model: provider === 'anthropic' ? 'claude-sonnet-5' : 'gpt-5',
      apiKey: 'fixture', body: { tools: [DEFINIZIONE_CREAZIONI], messages: [{ role: 'user', content: 'pagina' }] },
      fetchFn: async (_, init) => { wire = JSON.parse(init.body); throw new Error('offline') } }), /offline/)
    tool = wire.tools.find(x => x.name === 'creations')
  }
  const schema = provider === 'anthropic' ? tool.input_schema : tool.parameters
  assert.equal(schema.type, 'object')
  assert.equal(schema.anyOf, undefined)
  schemaStretto(schema)
  assert.equal(tool.strict, true)
  assert.doesNotMatch(JSON.stringify(tool), /richiesta|deltaDiAutorita/u)
  const validator = z.fromJSONSchema(schema)
  const accepts = call => validator.safeParse({ call }).success
  const avanzata = { ...proposta, gradino: 'L1', posti: [{ tipo: 'voce', luogo: 'talos:barra' }], criteri: [],
    capacita: { legge: [{ id: 'm', capacita: 'web.get', dominio: 'https://example.org' }], rete: ['https://example.org'],
      fa: [{ id: 't', capacita: 'tool.run', attrezzo: 'time_now' }] } }
  assert.ok(accepts(avanzata))
  assert.ok(!accepts({ ...avanzata, posti: [{ tipo: 'unknown' }] }))
  assert.ok(!accepts({ ...avanzata, capacita: { ...avanzata.capacita, legge: [{ id: 'm', capacita: 'web.get' }] } }))
  assert.ok(!accepts({ ...avanzata, capacita: { ...avanzata.capacita, fa: [{ id: 'a', capacita: 'tool.run', attrezzo: 'shell' }] } }))
  const valid = [{ action: 'list' }, proposta, scrivi(pagina), cambia('e', ''), check, submit, { action: 'disable', id }, { action: 'request_rollback', id, versione: 1 }]
  assert.deepEqual(valid.map(a => a.action), [...AZIONI_CREAZIONI])
  for (const a of valid) assert.ok(accepts(a), a.action)
  for (const a of [{ action: 'write', id }, { action: 'propose' }, { action: 'list', id }, { ...check, source: pagina },
    { action: 'request_rollback', id }, { action: 'patch', id, edits: [{ old: 'a' }] }, { ...proposta, richiesta: {} }, { action: 'activate', id }]) assert.ok(!accepts(a))
})

test('EV1-FIRST-CALL-02 refuse malformed Unicode before hashing and preserve explicit capability metadata', async t => {
  const { chiama, servizio } = banco(t)
  assert.equal((await chiama({ ...proposta, intento: '\ud800' })).ok, false)
  const legge = [{ id: 'q', capacita: 'files.read', cartella: 'dossier', aggiornaOgni: 1 }]
  const fa = [{ id: 'a', capacita: 'chat.send', carta: 'di-sempre' }]
  assert.equal((await chiama({ ...proposta, capacita: { legge, fa } })).ok, true)
  assert.equal((await chiama(scrivi(pagina))).ok, true)
  assert.equal((await chiama(submit)).ok, true)
  assert.deepEqual((await servizio.magazzino.leggiVersione(id, 1)).manifesto.capacita, { legge, fa, rete: [] })
})

test('EV1-FIRST-CALL-02 warnings survive cache reads and the last repair may pass', async t => {
  const { chiama } = banco(t)
  await chiama(proposta)
  await chiama(scrivi('bad'))
  await chiama(cambia('bad', 'root = 1+1'))
  const w = await chiama(scrivi('root = Pagina("Page", [Immagine("https://example.org/a.png")])'))
  assert.deepEqual([w.ok, w.repairsRemaining, w.warnings[0].codice], [true, 0, 'alternativoCompletato'])
  w.warnings[0].codice = 'changed'
  assert.equal((await chiama(check)).warnings[0].codice, 'alternativoCompletato')
  assert.equal((await chiama(submit)).ok, true)
})

test('EV1-FIRST-CALL-02 diagnostics fit the kernel JSON limit', async t => {
  const { chiama } = banco(t)
  await chiama(proposta)
  const r = await chiama(scrivi('root = Pagina("Page", [' + Array.from({ length: 60 }, (_, i) =>
    'Immagine("https://example.org/' + i + '.png")').join(',') + '])'))
  assert.ok(r.warnings.length)
  assert.ok(JSON.stringify(r).length < 8000)
  assert.equal(r.warningsOmitted + r.warnings.length, 60)
})

test('EV1-LIVE-EVIDENCE-01 counts provider events, requires ordered same-id results and checks the actual page', async () => {
  const { misuraGiro, paginaRichiesta } = await import('../scripts/evoluzione-misure.mjs')
  const chiamata = (action, n, args = {}, result = {}) => [
    { type: 'ToolCallStart', toolCallId: n, toolCallName: 'creations' },
    { type: 'ToolCallArgs', toolCallId: n, delta: JSON.stringify({ call: { action, ...(action !== 'propose' && { id }), ...args } }) },
    { type: 'ToolCallResult', toolCallId: n, content: JSON.stringify({ ok: true, id, ...result }) },
  ]
  const eventi = [
    { type: 'CUSTOM', name: 'consumo-fornitore', value: { costoDichiarato: 0.001 } },
    ...chiamata('propose', 1), ...chiamata('write', 2),
    { type: 'CUSTOM', name: 'consumo-fornitore', value: { usage: { prompt_tokens: 100, completion_tokens: 50 } } },
    ...chiamata('check', 3), ...chiamata('submit', 4, {}, { approvalPending: true, state: 'CONTROLLATA' }),
  ]
  const r = misuraGiro(eventi, { in: 1, out: 2 })
  assert.equal(r.requests, 2)
  assert.ok(Math.abs(r.costEstimateUsd - 0.0012) < 1e-10)
  assert.equal(r.submitted, id)
  assert.equal(r.firstCall, true)
  assert.equal(misuraGiro(eventi).costEstimateUsd, null)
  for (const altri of [eventi.slice(0, -1), eventi.filter(e => e.toolCallId !== 3),
    [...eventi.slice(0, -3), ...chiamata('submit', 7, { id: 'crz_other1' }, { approvalPending: true, state: 'CONTROLLATA' })],
    [...eventi.slice(0, -3), ...chiamata('patch', 6), ...eventi.slice(-3)]]) assert.equal(misuraGiro(altri).submitted, null)
  const riparata = misuraGiro([...eventi.slice(0, 4), ...chiamata('write', 8, {}, { ok: false }), ...chiamata('patch', 9), ...eventi.slice(7)])
  assert.equal(riparata.firstCall, false)
  assert.equal(riparata.submitted, id)
  const replay = { ...eventi[0], _sequenza: 1 }
  const conFrammenti = [replay, replay, { ...eventi[2], delta: eventi[2].delta.slice(0, 7) }, eventi[1],
    { ...eventi[2], delta: eventi[2].delta.slice(7) }, ...eventi.slice(3)]
  assert.deepEqual(misuraGiro(conFrammenti, { in: 1, out: 2 }), r)
  const documento = testo => ({ documento: { createSurface: { components: [{ component: 'Pagina', titolo: 'Stato' }, { component: 'Testo', testo }] } } })
  assert.equal(paginaRichiesta(documento('Hello')), false)
  assert.equal(paginaRichiesta(documento('Tre richieste, zero errori')), true)
})

test('EV1-FIRST-CALL-04 repeated unmatched edit stops without damaging a green draft', async t => {
  const { chiama } = banco(t)
  await chiama(proposta)
  await chiama(scrivi(pagina))
  const edit = cambia('missing', 'x')
  assert.equal((await chiama(edit)).next, 'patch')
  assert.equal((await chiama(edit)).next, 'stop')
  assert.equal((await chiama(check)).ok, true)
  assert.equal((await chiama(cambia('Hello', 'Ciao'))).ok, true)
})

test('EV1-FIRST-CALL-04 invalid HTTPS origins cannot enter a draft', async t => {
  const { chiama } = banco(t)
  for (const dominio of ['https://.', 'https://localhost:90000', 'https://example.org/path']) {
    assert.equal((await chiama({ ...proposta, capacita: { rete: [dominio] } })).ok, false, dominio)
  }
  assert.equal((await chiama({ ...proposta, capacita: { rete: ['https://example.org'],
    legge: [{ id: 'm', capacita: 'web.get', dominio: 'https://other.example.org' }] } })).ok, false)
})
