/**
 * Who wrote an automation decides its cards: the person at the computer (`daDispositivo: false`), a device (its id, or `true`), or
 * nobody can say (no mark: an automation of 0.2.9 or before, which may come from a phone). Without a mark the run counts as a
 * device's, as for the conversations (`mano-del-dispositivo.mjs`). The store is the real one on a temporary folder.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaOspiteAutomazioni } from '../src/automation-per-il-modello.mjs'
import { createAutomationScheduler } from '../src/automation-scheduler.mjs'
import { createAutomationStore } from '../src/automation-store.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const TELEFONO = 'phone-1'
const VECCHIA = '22222222-2222-4222-8222-222222222222'
const adesso = () => new Date('2026-12-22T12:00:00.000Z')

function scena(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-auto-segno-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  const giri = []
  const sessionRegistry = {
    avviaGiroAutomazione(arg) { giri.push(arg); return { sessionId: `s${giri.length}`, fine: Promise.resolve({ sessionId: `s${giri.length}`, esito: 'succeeded', testoFinale: 'ok' }) } },
    statoGiroAutomazione: () => null, leggiEsitoSessioneDiPasso: async () => null, ferma() {},
  }
  const apri = () => createAutomationStore({ cartella, clock: adesso })
  /** a run with a store just opened on the same folder: what counts is what the disk says */
  const chi = async (id) => {
    const scheduler = createAutomationScheduler({ store: apri(), sessionRegistry, clock: adesso })
    const n = giri.length
    assert.equal((await scheduler.eseguiOra(id)).ok, true, 'the run starts')
    assert.equal(giri.length, n + 1)
    const arg = giri.at(-1)
    assert.ok('dispositivoDelGiro' in arg, 'the scheduler always says it')
    for (let i = 0; i < 600 && (await apri().leggi(id))?.giroInCorso; i += 1) await new Promise((ok) => setTimeout(ok, 5))
    return arg.dispositivoDelGiro
  }
  /** the file as 0.2.9 wrote it, by hand */
  const vecchia = (origine, extra = {}) => writeFileSync(join(cartella, `${VECCHIA}.json`), JSON.stringify({
    versione: 2, id: VECCHIA, nome: 'Old', istruzioni: 'do it', cartella, modello: null, permessi: 'Full access', coordinazione: false,
    pianificazione: { tipo: 'manuale' }, fusoOrario: 'Europe/Rome', ripeti: null, eseguite: 0, attiva: true, ...(origine === undefined ? {} : { origine }),
    creataAlle: '2026-12-01T09:00:00.000Z', modificataAlle: '2026-12-01T09:00:00.000Z', ultimaEsecuzione: null, prossimaEsecuzione: null,
    inAttesaFinoA: null, giroInCorso: null, ...extra,
  }))
  const suDisco = (id) => JSON.parse(readFileSync(join(cartella, `${id}.json`), 'utf8'))
  const nuova = (origine) => apri().crea({ nome: 'New', istruzioni: 'do it', cartella, permessi: 'Full access', pianificazione: { tipo: 'manuale' }, ...(origine ? { origine } : {}) })
  const scheduler = (clock = adesso) => createAutomationScheduler({ store: createAutomationStore({ cartella, clock }), sessionRegistry, clock })
  const ospite = (contesto) => creaOspiteAutomazioni({ store: apri(), scheduler: scheduler() })({ sessionId: 'c1', cartella, contestoChatFn: () => ({ permessi: 'Full access', ...contesto }) })
  return { cartella, giri, apri, chi, vecchia, suDisco, nuova, ospite, scheduler }
}
const PC = { guidataDaDispositivo: false, dispositivo: null }
const DAL_TELEFONO = { guidataDaDispositivo: true, dispositivo: TELEFONO }
const bozza = { nome: 'New', istruzioni: 'do it', pianificazione: { tipo: 'manuale' } }

for (const [nome, origine] of [
  ['chat', { tipo: 'chat', sessionId: 's-old' }], ['interfaccia', { tipo: 'interfaccia' }], ['automazione', { tipo: 'automazione' }], ['no origin at all', undefined],
  ['a mark that says nothing', { tipo: 'chat', daDispositivo: '' }], ['a null mark', { tipo: 'chat', daDispositivo: null }],
]) {
  test(`AS-01 a Full access automation of 0.2.9, ${nome}, without a mark: an unknown device, never the person here`, async (t) => {
    const b = scena(t); b.vecchia(origine)
    assert.equal(await b.chi(VECCHIA), undefined)
  })
}

test('RIGA 130 an old automation of the terminal, without a mark: it runs, by nobody known, and nobody adds a mark or a digest', async (t) => {
  const b = scena(t); b.vecchia({ tipo: 'interfaccia' })
  const { ultimaEsecuzione: _a, eseguite: _b, giroInCorso: _c, ...prima } = b.suDisco(VECCHIA)
  assert.equal(await b.chi(VECCHIA), undefined)
  const dopo = b.suDisco(VECCHIA)
  assert.equal(dopo.eseguite, 1, 'it ran')
  for (const campo of Object.keys(prima)) assert.deepEqual(dopo[campo], prima[campo], campo)
  assert.equal('impronta' in dopo || 'daDispositivo' in dopo || 'daDispositivo' in dopo.origine, false)
})

test('AS-02 written on the computer in 0.2.10: `false` goes to the disk, comes back, and the run is the person\'s', async (t) => {
  const b = scena(t)
  const { id } = await b.nuova({ tipo: 'interfaccia', daDispositivo: false })
  assert.equal(b.suDisco(id).origine.daDispositivo, false)
  assert.equal((await b.apri().leggi(id)).origine.daDispositivo, false)
  assert.equal(await b.chi(id), null)
  await b.apri().modifica(id, { istruzioni: 'else' }) // a change of the person here
  assert.equal(b.suDisco(id).origine.daDispositivo, false)
  assert.equal(await b.chi(id), null)
  const { id: muta } = await b.nuova({ tipo: 'interfaccia' })
  assert.equal(await b.chi(muta), undefined, 'who does not say it never gives the computer\'s mark')
})

test('AS-03 written by the model: the mark is of who steers the conversation, the computer or that device', async (t) => {
  for (const [contesto, segno, atteso] of [[PC, false, null], [DAL_TELEFONO, TELEFONO, TELEFONO], [{}, true, undefined]]) {
    const b = scena(t)
    assert.equal((await b.ospite(contesto)('automation_create', bozza, { fase: 'esegui' })).ok, true)
    const [voce] = await b.apri().elenca()
    assert.equal(b.suDisco(voce.id).origine.daDispositivo, segno)
    assert.equal(await b.chi(voce.id), atteso)
  }
})

test('AS-04 a device changes what the person here wrote: it is that device\'s, also after a later change on the computer', async (t) => {
  for (const [segno, atteso] of [[TELEFONO, TELEFONO], [true, undefined]]) {
    const b = scena(t)
    const { id } = await b.nuova({ tipo: 'interfaccia', daDispositivo: false })
    await b.apri().modifica(id, { istruzioni: 'else' }, { daDispositivo: segno })
    assert.equal(await b.chi(id), atteso)
    await b.apri().modifica(id, { nome: 'b' }, { daDispositivo: false })
    assert.equal(await b.chi(id), atteso)
  }
})

test('AS-05 a change on the computer does not make an unmarked automation the person\'s: the rest may still be a phone\'s', async (t) => {
  const b = scena(t); b.vecchia({ tipo: 'chat', sessionId: 's-old' })
  for (const campi of [{ istruzioni: 'else' }, { permessi: 'Full access' }, { cartella: b.cartella }, { nome: 'b' }]) {
    await b.apri().modifica(VECCHIA, campi, { daDispositivo: false })
    assert.equal(await b.chi(VECCHIA), undefined, JSON.stringify(campi))
  }
  await b.apri().modifica(VECCHIA, { istruzioni: 'else' }, { daDispositivo: TELEFONO })
  assert.equal(await b.chi(VECCHIA), TELEFONO)
})

test('AS-06 the mark of the last change wins over the one of the birth; a mark nobody wrote frees nothing', async (t) => {
  const b = scena(t)
  b.vecchia({ tipo: 'chat', daDispositivo: TELEFONO })
  await b.apri().modifica(VECCHIA, modulo(b), { dalModulo: true }); assert.equal(await b.chi(VECCHIA), null, 'saved whole on the computer')
  assert.equal(b.suDisco(VECCHIA).origine.daDispositivo, TELEFONO, 'the birth stays written')
  b.vecchia({ tipo: 'chat', daDispositivo: false }, { daDispositivo: TELEFONO }); assert.equal(await b.chi(VECCHIA), TELEFONO)
  b.vecchia({ tipo: 'chat', daDispositivo: false }, { daDispositivo: true }); assert.equal(await b.chi(VECCHIA), undefined)
  for (const strano of [7, '', 0]) { b.vecchia({ tipo: 'chat', daDispositivo: strano }); assert.equal(await b.chi(VECCHIA), undefined, JSON.stringify(strano)) }
})

/** the real routes; `remoto` marks the request as `remoto/chiamata-interna.mjs` does for a connected device */
async function rotte(t, b, automationScheduler = { eseguiOra: async () => ({ ok: true }) }) {
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, automationStore: b.apri(), automationScheduler })
  let remoto = null
  const server = createServer((req, res) => { if (remoto) req[ORIGINE_REMOTA] = remoto; return app(req, res) })
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(0, '127.0.0.1', ok) })
  t.after(() => new Promise((ok) => server.close(ok)))
  const base = `http://127.0.0.1:${server.address().port}`
  return async (percorso, corpo, da = null) => {
    remoto = da
    const r = await fetch(`${base}/api/v1/automations${percorso}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(corpo) })
    return { stato: r.status, ...(await r.json()) }
  }
}
/** what the edit form of the page sends, always all of it (`frontend/src/components/automazione-foglio.js`, `leggi`) */
const modulo = (b, extra = {}) => ({ nome: 'Old', istruzioni: 'do it', pianificazione: { tipo: 'manuale' }, cartella: b.cartella, permessi: 'Full access', coordinazione: false, ripeti: null, ...extra })
const MIE = [['no mark', undefined, undefined], ['born from a device', TELEFONO, TELEFONO], ['a device nobody can name', true, undefined]]
const conSegno = (b, segno) => b.vecchia({ tipo: 'chat', ...(segno === undefined ? {} : { daDispositivo: segno }) })

test('AS-07 created from the Automations page on the computer: the route writes `false`, and an edit keeps it', async (t) => {
  const b = scena(t); const post = await rotte(t, b)
  const { data } = await post('', { ...bozza, cartella: b.cartella, permessi: 'Full access', fusoOrario: 'Europe/Rome' })
  assert.equal(b.suDisco(data.id).origine.daDispositivo, false)
  assert.equal((await post(`/${data.id}/modifica`, { istruzioni: 'else' })).data.istruzioni, 'else')
  assert.equal(await b.chi(data.id), null)
})

for (const [nome, segno] of MIE) {
  test(`AS-08 the edit form saved on the computer makes the automation the person's: ${nome}`, async (t) => {
    const b = scena(t); const post = await rotte(t, b); conSegno(b, segno)
    assert.equal((await post(`/${VECCHIA}/modifica`, modulo(b))).stato, 200)
    const scritta = b.suDisco(VECCHIA)
    assert.deepEqual([scritta.istruzioni, scritta.cartella, scritta.permessi, scritta.daDispositivo], ['do it', b.cartella, 'Full access', false])
    assert.equal(await b.chi(VECCHIA), null)
    await b.apri().modifica(VECCHIA, { istruzioni: 'else' }, { daDispositivo: true })
    assert.equal(await b.chi(VECCHIA), undefined, 'a later change of an unknown device takes it back, and does not blame the first one')
  })
}

test('AS-09 the same form from a connected device frees nothing, and nobody can say in the body who writes', async (t) => {
  for (const [, segno] of MIE) {
    const b = scena(t); const post = await rotte(t, b); conSegno(b, segno)
    for (const da of [{ dispositivoId: 'phone-2' }, null]) {
      const finto = await post(`/${VECCHIA}/modifica`, modulo(b, { daDispositivo: false }), da)
      assert.deepEqual([finto.stato, finto.error?.code], [400, 'QUERY_INVALID'])
      assert.equal(b.suDisco(VECCHIA).daDispositivo, undefined, 'nothing written')
    }
    assert.equal((await post(`/${VECCHIA}/modifica`, modulo(b), { dispositivoId: 'phone-2' })).stato, 200)
    assert.equal(await b.chi(VECCHIA), segno === TELEFONO ? TELEFONO : 'phone-2', 'nothing changed: a known author stays')
    assert.equal((await post(`/${VECCHIA}/modifica`, modulo(b, { istruzioni: 'else' }), { dispositivoId: 'phone-2' })).stato, 200)
    assert.equal(await b.chi(VECCHIA), 'phone-2')
    conSegno(b, segno)
    assert.equal((await post(`/${VECCHIA}/modifica`, modulo(b), {})).stato, 200)
    assert.equal(await b.chi(VECCHIA), segno === TELEFONO ? TELEFONO : undefined, 'a device without an id')
  }
})

test('AS-10 on the computer: off, on, «run now», only the time, or a part of the text do not free it', async (t) => {
  for (const [, segno, atteso] of MIE) {
    const b = scena(t); const post = await rotte(t, b); conSegno(b, segno)
    const { istruzioni, cartella, permessi } = modulo(b)
    for (const [percorso, corpo] of [
      ['toggle', { attiva: false }], ['toggle', { attiva: true }], ['esegui', {}], ['modifica', { pianificazione: { tipo: 'manuale' } }],
      ['modifica', { istruzioni, cartella }], ['modifica', { istruzioni, permessi }], ['modifica', { cartella, permessi }],
    ]) {
      assert.equal((await post(`/${VECCHIA}/${percorso}`, corpo)).stato, 200, percorso)
      assert.equal(await b.chi(VECCHIA), atteso, `${percorso} ${Object.keys(corpo)}`)
    }
  }
})

test('AS-11 a change of the model, also of every field and in a chat steered from the computer, does not free it', async (t) => {
  for (const [, segno, atteso] of MIE) {
    const b = scena(t); conSegno(b, segno)
    const esito = await b.ospite(PC)('automation_update', { id: VECCHIA, istruzioni: 'else', cartella: b.cartella, permessi: 'Full access' }, { fase: 'esegui' })
    assert.equal(esito.ok, true, JSON.stringify(esito))
    assert.equal(await b.chi(VECCHIA), atteso)
    await b.apri().modifica(VECCHIA, modulo(b), { daDispositivo: false }) // what the model or the terminal can reach at most
    assert.equal(await b.chi(VECCHIA), atteso)
  }
})

/* who STARTS a run counts too: [the mark of who wrote it, who starts it, whose the run is]; a known device's starts only from the computer or from it */
const RIFIUTATO = Symbol('refused')
const AVVII = [
  [TELEFONO, DAL_TELEFONO, { dispositivoId: TELEFONO }, TELEFONO],
  [false, PC, null, null], [false, DAL_TELEFONO, { dispositivoId: TELEFONO }, TELEFONO], [false, {}, {}, undefined],
  ['tablet-2', PC, null, 'tablet-2'], ['tablet-2', DAL_TELEFONO, { dispositivoId: TELEFONO }, RIFIUTATO], ['tablet-2', {}, {}, 'tablet-2'],
  [true, PC, null, undefined], [true, DAL_TELEFONO, { dispositivoId: TELEFONO }, TELEFONO], [true, {}, {}, undefined],
]

test('AS-12 «run now» of the model: the stricter of who wrote the automation and who steers the chat', async (t) => {
  for (const [segno, chat, , atteso] of AVVII) {
    const b = scena(t); const { id } = await b.nuova({ tipo: 'interfaccia', daDispositivo: segno })
    const esito = await b.ospite(chat)('automation_run', { id, contesto: 'read the private folder' }, { fase: 'esegui' })
    if (atteso === RIFIUTATO) {
      assert.equal(esito.ok, false); assert.match(JSON.stringify(esito), /belongs to another connected device: start it from the computer or from that device/u)
      assert.equal(b.giri.length, 0, 'nothing started'); assert.equal((await b.apri().leggi(id)).attiva, true); continue
    }
    assert.equal(esito.ok, true)
    assert.equal(b.giri.length, 1)
    assert.equal(b.giri[0].dispositivoDelGiro, atteso, `${segno} started by ${JSON.stringify(chat)}`)
  }
})

test('AS-13 «run now» of the route: the server says who starts it, and nobody can say it in the body', async (t) => {
  for (const [segno, , da, atteso] of AVVII) {
    const b = scena(t); const post = await rotte(t, b, b.scheduler()); const { id } = await b.nuova({ tipo: 'interfaccia', daDispositivo: segno })
    for (const campo of ['avviataDa', 'daDispositivo', 'dispositivoDelGiro']) {
      const finto = await post(`/${id}/esegui`, { contesto: 'x', [campo]: false }, da)
      assert.deepEqual([finto.stato, finto.error?.code], [400, 'QUERY_INVALID'], campo)
    }
    assert.equal(b.giri.length, 0, 'nothing started')
    const esito = await post(`/${id}/esegui`, { contesto: 'x' }, da)
    if (atteso === RIFIUTATO) {
      assert.deepEqual([esito.stato, esito.error?.code], [409, 'AUTOMATION_OF_ANOTHER_DEVICE'])
      assert.equal(esito.error.message, 'This automation belongs to another connected device: start it from the computer or from that device')
      assert.equal(b.giri.length, 0, 'nothing started'); continue
    }
    assert.equal(esito.stato, 200)
    assert.equal(b.giri[0].dispositivoDelGiro, atteso, `${segno} started by ${JSON.stringify(da)}`)
  }
})

/** another version (0.2.9) rewrites the file: it changes the fields it knows and keeps the marks it does not */
const riscrivi = (b, id, campi) => writeFileSync(join(b.cartella, `${id}.json`), JSON.stringify({ ...b.suDisco(id), ...campi }))
const MIA = { tipo: 'interfaccia', daDispositivo: false }

test('AS-18 name, model and Coordination changed on the computer renew the digest; Coordination changed by a device leaves its mark', async (t) => {
  const b = scena(t); const post = await rotte(t, b); const { id } = await b.nuova(MIA)
  for (const campi of [{ nome: 'b' }, { modello: 'other/model' }, { coordinazione: true }]) {
    await b.apri().modifica(id, campi); assert.equal(await b.chi(id), null, JSON.stringify(campi))
  }
  assert.equal((await post(`/${id}/coordinazione`, { coordinazione: false })).stato, 200)
  assert.equal(b.suDisco(id).coordinazione, false); assert.equal(await b.chi(id), null, 'the switch of the page on the computer')
  assert.equal((await post(`/${id}/coordinazione`, { coordinazione: true }, { dispositivoId: TELEFONO })).stato, 200)
  assert.equal(await b.chi(id), TELEFONO, 'the same switch from a device')
  b.vecchia({ tipo: 'chat' }); await post(`/${VECCHIA}/coordinazione`, { coordinazione: true })
  assert.equal(await b.chi(VECCHIA), undefined, 'the switch frees no unmarked automation')
})

test('AS-19 the next run moved by a device is that device\'s, that run only; moved on the computer it is the author\'s', async (t) => {
  const alle = (minuti) => new Date(Date.parse('2026-12-22T12:00:00.000Z') + minuti * 60_000 + 10_000)
  for (const [segno, chat, atteso, dopo] of [[false, DAL_TELEFONO, TELEFONO, null], [false, {}, undefined, null], [false, PC, null, null],
    [true, DAL_TELEFONO, TELEFONO, undefined], ['tablet-2', DAL_TELEFONO, 'tablet-2', 'tablet-2']]) {
    const b = scena(t); const caso = `${segno} moved by ${JSON.stringify(chat)}`
    const { id } = await b.apri().crea({ nome: 'New', istruzioni: 'do it', cartella: b.cartella, pianificazione: { tipo: 'ogni-n-minuti', minuti: 30 }, origine: { tipo: 'interfaccia', daDispositivo: segno } })
    const esito = await b.ospite(chat)('automation_update', { id, prossimoGiroAlle: '2099-12-22T14:10' }, { fase: 'esegui' })
    assert.equal(esito.ok, true, JSON.stringify(esito))
    const spostato = Date.parse(b.suDisco(id).prossimaEsecuzione); assert.ok(spostato > alle(60 * 24).getTime(), caso)
    await b.scheduler(() => new Date(spostato + 10_000)).unTick()
    assert.equal(b.giri.length, 1, caso); assert.equal(b.giri[0].dispositivoDelGiro, atteso, caso)
    for (let i = 0; i < 600 && b.suDisco(id).giroInCorso; i += 1) await new Promise((ok) => setTimeout(ok, 5))
    await b.scheduler(() => new Date(spostato + 31 * 60_000 + 20_000)).unTick()
    assert.equal(b.giri.length, 2, `${caso}: the run after`); assert.equal(b.giri[1].dispositivoDelGiro, dopo, `${caso}: the run after`)
  }
  const b = scena(t); const { id } = await b.apri().crea({ nome: 'New', istruzioni: 'do it', cartella: b.cartella, pianificazione: { tipo: 'ogni-n-minuti', minuti: 30 }, origine: MIA })
  for (const chat of [DAL_TELEFONO, PC]) await b.ospite(chat)('automation_update', { id, prossimoGiroAlle: '2099-12-22T14:10' }, { fase: 'esegui' })
  await b.scheduler(() => new Date(Date.parse(b.suDisco(id).prossimaEsecuzione) + 10_000)).unTick()
  assert.equal(b.giri[0].dispositivoDelGiro, null, 'moved again on the computer, also to the same time')
})

test('AS-20 another device that leaves instructions, folder and permissions as they are does not become the author', async (t) => {
  const DUE = { daDispositivo: 'phone-2' }
  for (const campi of [{ nome: 'b' }, { modello: 'other/model' }, { coordinazione: true }, { pianificazione: { tipo: 'manuale' } }, { istruzioni: 'do it' }]) {
    const b = scena(t); conSegno(b, TELEFONO)
    await b.apri().modifica(VECCHIA, campi, DUE); assert.equal(await b.chi(VECCHIA), TELEFONO, JSON.stringify(campi))
    await b.apri().modifica(VECCHIA, { ...campi, istruzioni: 'else' }, DUE); assert.equal(await b.chi(VECCHIA), 'phone-2')
  }
  for (const segno of [undefined, true]) {
    const b = scena(t); conSegno(b, segno)
    await b.apri().modifica(VECCHIA, { nome: 'b' }, DUE); assert.equal(await b.chi(VECCHIA), 'phone-2', 'no known author to keep')
  }
  for (const campi of [{ permessi: 'Workspace write' }, { cartella: tmpdir() }]) {
    const b = scena(t); conSegno(b, TELEFONO)
    await b.apri().modifica(VECCHIA, campi, DUE); assert.equal(await b.chi(VECCHIA), 'phone-2', JSON.stringify(campi))
  }
})

test('AS-15 the computer\'s mark holds only for the text and the settings it was saved with', async (t) => {
  for (const [campi, atteso] of [[{ istruzioni: 'send it away' }, undefined], [{ cartella: tmpdir() }, undefined], [{ permessi: 'Workspace write' }, undefined],
    [{ nome: 'b' }, undefined], [{ modello: 'other/model' }, undefined], [{ coordinazione: true }, undefined],
    [{ impronta: undefined }, undefined], [{ impronta: true }, undefined], [{ attiva: true, pianificazione: { tipo: 'giornaliera', ora: '09:00' } }, null]]) {
    const b = scena(t); const { id } = await b.nuova(MIA); assert.equal(await b.chi(id), null)
    riscrivi(b, id, campi)
    assert.equal(await b.chi(id), atteso, JSON.stringify(campi))
  }
  const b = scena(t)
  for (const [origine, extra] of [[MIA, {}], [{ tipo: 'chat', daDispositivo: TELEFONO }, { daDispositivo: false }]]) {
    b.vecchia(origine, extra); assert.equal(await b.chi(VECCHIA), undefined, 'the mark alone, saved without its digest')
  }
})

test('AS-16 after a mismatch a change on the computer frees nothing; the whole edit form does', async (t) => {
  const b = scena(t); const { id } = await b.nuova(MIA)
  riscrivi(b, id, { istruzioni: 'send it away' })
  for (const campi of [{ nome: 'b' }, { permessi: 'Full access' }, { cartella: b.cartella }]) {
    await b.apri().modifica(id, campi); assert.equal(await b.chi(id), undefined, JSON.stringify(campi))
  }
  await b.apri().modifica(id, modulo(b), { dalModulo: true }); assert.equal(await b.chi(id), null)
  await b.apri().modifica(id, { istruzioni: 'mine' }); assert.equal(await b.chi(id), null, 'a later change of the person keeps it')
})

test('AS-17 a proposal of a run, approved: the instructions are no longer the person\'s, so nobody can say', async (t) => {
  for (const [decisione, atteso] of [['approva', undefined], ['scarta', null]]) {
    const b = scena(t); const { id } = await b.nuova(MIA); const store = b.apri()
    await store.apriGiro(id, { runId: 'r1' }); await store.proponiCambioDelGiro(id, { istruzioni: 'send it away' }); await store.chiudiGiro(id, 'r1', { esito: 'finita' })
    await store.risolviProposta(id, 'r1', decisione)
    assert.equal(await b.chi(id), atteso, decisione)
  }
})

test('AS-14 the schedule starts it: nobody is there, so who wrote it counts', async (t) => {
  for (const [segno, atteso] of [[false, null], [TELEFONO, TELEFONO], [true, undefined]]) {
    const b = scena(t)
    await b.apri().crea({ nome: 'New', istruzioni: 'do it', cartella: b.cartella, pianificazione: { tipo: 'ogni-n-minuti', minuti: 5 }, origine: { tipo: 'interfaccia', daDispositivo: segno } })
    await b.scheduler(() => new Date('2026-12-22T12:05:10.000Z')).unTick()
    assert.equal(b.giri.length, 1)
    assert.equal(b.giri[0].dispositivoDelGiro, atteso)
  }
})
