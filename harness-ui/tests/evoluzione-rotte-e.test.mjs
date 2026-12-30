/**
 * EV-1, lotto E: il servizio (`servizio.mjs`) e le rotte sottili (`rotte.mjs`) delle creazioni, più il loro posto in `http-app.mjs`.
 * Le rotte esistono solo a porte accese (spente: 404 come una rotta inventata, fuori dall'inventario); nessuna rotta attiva o scrive
 * un sorgente: l'autorità resta alla carta. Un'azione fuori dal manifesto ATTIVO (per impronta) è 403 `AZIONE_NON_DICHIARATA` e una
 * riga nel registro. Fonti: `t3code-2026-10-30b/apps/server/src/mcpApps/McpAppRequests.ts:29,:135` (lo strumento chiamato deve
 * essere tra quelli dichiarati dall'app), `codex-2026-12-02/codex-rs/protocol/src/permissions.rs:2350-2382`.
 */
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createServer } from 'node:http'

import { creaPorteDellEvoluzione, creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { PREFISSO_ROTTE_CREAZIONI, creaRotteCreazioni } from '../src/evoluzione/rotte.mjs'
import { ACTIVITY_TYPE_COSTRUZIONE, cartaPerChiNonEFinestraPC, eventoDellaCreazione } from '../src/evoluzione/consegna.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'

const ID = 'crz_diario01'
const manifesto = (fa = [{ id: 'salva', capacita: 'tool.run' }]) => ({ id: ID, versione: 1, capacita: { legge: [], fa, rete: [] } })

function scena({ ora = () => 0 } = {}) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ev1e-r-'))
  let acceso = true
  const servizio = creaServizioCreazioni({ cartellaDati, oraMs: () => ora() })
  const rispondi = creaRotteCreazioni({ servizio, accesoOra: () => acceso })
  return { cartellaDati, servizio, rispondi, spegniTutto: () => { acceso = false } }
}

async function attivata(s, fa) {
  const v = await salvaV1(s.servizio.magazzino, ID, { manifesto: manifesto(fa), documento: { radice: 'x' } })
  const eventi = []
  const esito = await s.servizio.submit({ idCreazione: ID, versione: v.versione, nome: 'Diario', chiediApprovazioneFn: async (carta) => { eventi.push(carta); return { approvato: true } }, onEvento: (e) => eventi.push(e) })
  return { v, esito, eventi }
}

async function revisioni() {
  const s = scena()
  const aggiungi = async (sessionId, approvato) => {
    const v = await salvaV1(s.servizio.magazzino, ID, { manifesto: { richiesta: { sessionId } }, documento: { createSurface: { components: [{ id: 'root', component: 'Pagina' }] } } })
    await s.servizio.submit({ idCreazione: ID, versione: v.versione, chiediApprovazioneFn: async () => approvato })
    return v
  }
  await aggiungi('mia', true)
  await aggiungi('mia', false)
  await aggiungi('altra', true)
  await aggiungi('mia', true)
  await s.servizio.magazzino.quarantena(ID, 4, 'prova')
  const attiva = await aggiungi('mia', true)
  return { ...s, attiva }
}

test('WOW-R3-GOOD', async () => {
  const { servizio, cartellaDati } = await revisioni()
  const riaperto = creaServizioCreazioni({ cartellaDati })
  assert.deepEqual(riaperto.scheda(ID).ripristino, { versione: 1, sessionId: 'mia' })
  await servizio.magazzino.quarantena(ID, 1, 'prova')
  assert.equal(riaperto.scheda(ID).ripristino, undefined)
})

test('WOW-R3-HISTORY most recently approved older version', async () => {
  const { servizio } = scena()
  const richiesta = { sessionId: 'mia' }
  const documento = { createSurface: { components: [{ id: 'root', component: 'Pagina' }] } }
  for (const versione of [1, 2, 1, 3]) {
    if (!servizio.scheda(ID)?.versioni.some((v) => v.versione === versione))
      await salvaV1(servizio.magazzino, ID, { manifesto: { richiesta }, documento })
    await servizio.submit({ idCreazione: ID, versione, chiediApprovazioneFn: async () => true })
  }
  assert.equal(servizio.scheda(ID).ripristino.versione, 1)
})

test('WOW-R3-DOCUMENT missing preview', async () => {
  const { servizio } = scena()
  for (const documento of [undefined, { createSurface: { components: [{ id: 'root', component: 'Pagina' }] } }]) {
    const v = await salvaV1(servizio.magazzino, ID, { manifesto: { richiesta: { sessionId: 'mia' } }, documento })
    await servizio.submit({ idCreazione: ID, versione: v.versione, chiediApprovazioneFn: async () => true })
  }
  assert.equal(servizio.scheda(ID).ripristino, undefined)
})

test('WOW-R3-CONSENT', async () => {
  const { servizio, rispondi, attiva, spegniTutto } = await revisioni()
  const host = creaAttrezzoCreazioni({ servizio })
  let carta, livelloAccesso = 'lettura'
  const risposta = Promise.withResolvers()
  const chiediRipristino = (sessionId, { impronta, ...args }) => host(args, { sessionId, livelloAccesso, improntaRipristino: impronta,
    chiediApprovazione: (c) => { carta = c; return risposta.promise } })
  const percorso = `${PREFISSO_ROTTE_CREAZIONI}/${ID}/request_rollback`
  const post = (campi, fn = chiediRipristino) => rispondi({ method: 'POST', percorso,
    corpo: { versione: 1, sessionId: 'mia', impronta: attiva.impronta, ...campi }, chiediRipristino: fn })
  assert.equal((await post({}, null)).stato, 403)
  assert.equal((await post({})).stato, 409)
  livelloAccesso = 'scrittura-area'
  for (const campi of [{ versione: 2 }, { versione: 4 }, { sessionId: 'altra' }, { impronta: null }])
    assert.equal((await post(campi)).stato, 409)
  assert.equal(carta, undefined)
  assert.equal((await post({})).stato, 202)
  assert.equal(carta.soloSuQuestoPC, true)
  assert.equal(carta.versione, 1)
  assert.equal(carta.ripristino, true)
  assert.equal((await post({})).stato, 409)
  assert.equal(servizio.scheda(ID).attiva, 5)
  await servizio.spegni(ID)
  risposta.resolve(true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(servizio.statoDi(ID), 'SPENTA')
  assert.equal(servizio.scheda(ID).attiva, 5)
  assert.equal(servizio.scheda(ID).ripristino, undefined)
  spegniTutto()
  assert.equal((await post({})).stato, 404)
})

test('EV1E-RT-01 submit opens the card «creazione.attiva» only for this PC, and only the yes activates', async () => {
  const s = scena()
  const { v, esito, eventi } = await attivata(s)
  assert.deepEqual(eventi[0], { tipo: 'creazione.attiva', idCreazione: ID, versione: v.versione, impronta: v.impronta, nome: 'Diario', soloSuQuestoPC: true })
  assert.equal(esito.ok, true)
  assert.equal(s.servizio.magazzino.puntatori(ID).attiva, 1)
  assert.deepEqual(eventi.at(-1), eventoDellaCreazione('attivata', { idCreazione: ID, versione: 1, impronta: v.impronta }))
  const no = scena()
  const v2 = await salvaV1(no.servizio.magazzino, ID, { manifesto: manifesto() })
  const r = await no.servizio.submit({ idCreazione: ID, versione: v2.versione, nome: 'Diario', chiediApprovazioneFn: async () => ({ approvato: false }) })
  assert.equal(r.ok, false)
  assert.equal(no.servizio.magazzino.puntatori(ID).attiva, null, 'a no activates nothing')
})

test('EV1E-RT-02 list, card and document; no route activates or writes a source', async () => {
  const s = scena()
  await attivata(s)
  const elenco = await s.rispondi({ method: 'GET', percorso: PREFISSO_ROTTE_CREAZIONI })
  assert.equal(elenco.stato, 200)
  assert.deepEqual(elenco.dati.creazioni.map((c) => [c.id, c.stato, c.attiva]), [[ID, 'ACCESA', 1]])
  assert.equal((await s.rispondi({ method: 'GET', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}` })).dati.creazione.versioni.length, 1)
  assert.deepEqual((await s.rispondi({ method: 'GET', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/versioni/1/documento` })).dati.documento, { radice: 'x' })
  assert.equal((await s.rispondi({ method: 'GET', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/versioni/9/documento` })).stato, 404)
  assert.equal((await s.rispondi({ method: 'GET', percorso: `${PREFISSO_ROTTE_CREAZIONI}/crz_nessuna1` })).stato, 404)
  for (const percorso of [`${PREFISSO_ROTTE_CREAZIONI}/${ID}/attiva`, `${PREFISSO_ROTTE_CREAZIONI}/${ID}/versioni`, `${PREFISSO_ROTTE_CREAZIONI}/${ID}/sorgente`]) {
    assert.equal((await s.rispondi({ method: 'POST', percorso, corpo: { versione: 1 } })).stato, 404, percorso)
  }
  assert.equal((await s.rispondi({ method: 'POST', percorso: PREFISSO_ROTTE_CREAZIONI, corpo: {} })).stato, 405)
  assert.equal((await s.rispondi({ method: 'GET', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni` })).stato, 405)
})

test('EV1E-RT-03 an action outside the ACTIVE manifest is 403 AZIONE_NON_DICHIARATA and one ledger line', async () => {
  const s = scena()
  const { v } = await attivata(s)
  const righe = () => s.servizio.registro.leggi().righe.filter((r) => r.evento?.tipo === 'azione.rifiutata').length
  const ok = await s.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'salva' } })
  // EV1-WOW (b): declared but with no executor (tool.run) ⇒ an explicit 501, never a silent 200
  assert.equal(ok.stato, 501)
  assert.equal(ok.errore.code, 'AZIONE_SENZA_ESECUTORE')
  const fuori = await s.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'cancella' } })
  assert.equal(fuori.stato, 403)
  assert.equal(fuori.errore.code, 'AZIONE_NON_DICHIARATA')
  assert.equal(righe(), 1)
  const vecchia = await s.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni`, corpo: { impronta: `sha256:${'0'.repeat(64)}`, azione: 'salva' } })
  assert.equal(vecchia.errore.code, 'AZIONE_NON_DICHIARATA', 'checked on the ACTIVE manifest, by fingerprint')
  assert.equal(righe(), 2)
  assert.equal(s.servizio.magazzino.puntatori(ID).attiva, 1, 'nothing activated')
})

test('EV1E-RT-04 three errors in ten minutes: quarantine; spegni turns the creation off and actions stop', async () => {
  let t0 = 0
  const s = scena({ ora: () => t0 })
  const { v } = await attivata(s)
  const errore = () => s.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/errori`, corpo: {} })
  assert.equal((await errore()).dati.quarantena, false)
  t0 += 11 * 60 * 1000
  assert.equal((await errore()).dati.quarantena, false)
  assert.equal((await errore()).dati.quarantena, false, 'the first one is out of the window')
  assert.equal((await errore()).dati.quarantena, true)
  assert.deepEqual(s.servizio.magazzino.puntatori(ID).quarantena, [1])
  const s2 = scena()
  await attivata(s2)
  assert.equal((await s2.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/spegni`, corpo: {} })).stato, 200)
  assert.equal(s2.servizio.statoDi(ID), 'SPENTA')
  const dopo = await s2.rispondi({ method: 'POST', percorso: `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'salva' } })
  assert.equal(dopo.errore?.code, 'AZIONE_NON_DICHIARATA', 'a creation off declares nothing')
})

test('EV1E-RT-05 doors turned off live: every route is 404 like an invented one', async () => {
  const s = scena()
  await attivata(s)
  s.spegniTutto()
  for (const [method, percorso] of [['GET', PREFISSO_ROTTE_CREAZIONI], ['POST', `${PREFISSO_ROTTE_CREAZIONI}/${ID}/azioni`], ['DELETE', PREFISSO_ROTTE_CREAZIONI]]) {
    assert.equal((await s.rispondi({ method, percorso, corpo: {} })).stato, 404)
  }
})

test('EV1E-RT-06 the doors: perHttp carries the routes and the reducer, perNucleo the reducer', () => {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ev1e-p-'))
  const porte = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true })
  assert.deepEqual(porte.perNucleo.maiScrivibili, [join(cartellaDati, 'evoluzione')]) // punto 13: la cartella che il modello non scrive mai
  assert.equal(porte.perHttp.creazioni.prefisso, PREFISSO_ROTTE_CREAZIONI)
  assert.equal(typeof porte.perHttp.creazioni.rispondi, 'function')
  assert.equal(porte.perNucleo.riduciCartaFn, cartaPerChiNonEFinestraPC)
  assert.deepEqual(Object.keys(porte.perNucleo).sort(), ['maiScrivibili', 'ospiteCreazioniFn', 'osservaCostruzioneFn', 'riduciCartaFn', 'rifiutoDelSiFn']) // EV-1 lotto F: l ospite delle creazioni e l osservatore della costruzione
  assert.deepEqual(Object.keys(porte.perRemoto), ['creazioniAcceseFn'])
  assert.equal(porte.perRemoto.creazioniAcceseFn(), true)
  assert.equal(ACTIVITY_TYPE_COSTRUZIONE, 'talos.creazione.costruzione')
})

/* ---- http-app ---- */

const FINESTRA = 'd'.repeat(64)

async function app(t, porta, { creazioni = null, gettoneFinestraPC = null } = {}) {
  const chiamate = []
  const sessionRegistry = {
    elenca: () => [],
    richiediRipristinoCreazione: (id, args) => { chiamate.push({ id, args }); return { ok: true } },
    rispondiApprovazione: (sessionId, requestId, approvato, opzioni) => { chiamate.push(opzioni); return opzioni?.confermatoDa?.daFinestraPC === true ? { ok: true } : { erroreAvvio: 'only on this PC', code: 'SOLO_SU_QUESTO_PC', reason: 'solo-su-questo-pc' } },
    domandaInAttesa: (sessionId, opzioni) => { chiamate.push(opzioni); return null },
  }
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, ...(creazioni ? { creazioni, gettoneFinestraPC } : {}) })
  const server = createServer((req, res) => { if (req.headers['x-prova-dal-dispositivo']) req[ORIGINE_REMOTA] = { dispositivoId: 'tel' }; return handler(req, res) })
  await new Promise((r) => server.listen(porta, '127.0.0.1', r))
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r) }))
  const indirizzo = `http://127.0.0.1:${porta}`
  const chiama = async ({ method = 'GET', path, headers = {}, corpo, remoto = false }) => {
    const r = await fetch(indirizzo + path, { method, headers: { 'content-type': 'application/json', ...(remoto ? { 'x-prova-dal-dispositivo': '1' } : {}), ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) })
    return { stato: r.status, corpo: await r.json().catch(() => null) }
  }
  return { chiama, chiamate, indirizzo }
}

test('WOW-R3-PC', async (t) => {
  const { cartellaDati, attiva } = await revisioni()
  const { creazioni } = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => true }).perHttp
  const { chiama, chiamate, indirizzo } = await app(t, 5169, { creazioni, gettoneFinestraPC: FINESTRA })
  const post = (pc, remoto = false) => chiama({ method: 'POST', path: `/api/v1/creazioni/${ID}/request_rollback`,
    headers: { origin: indirizzo, ...(pc ? { 'x-talos-finestra-pc': FINESTRA } : {}) }, remoto,
    corpo: { impronta: attiva.impronta, versione: 1, sessionId: 'mia' } })
  assert.equal((await post(false)).stato, 403)
  assert.equal((await post(true, true)).stato, 403)
  assert.deepEqual(chiamate, [])
  assert.equal((await post(true)).stato, 202)
  assert.deepEqual(chiamate, [{ id: 'mia', args: { action: 'request_rollback', id: ID, versione: 1, impronta: attiva.impronta } }])
})

test('WOW-OFF-01 session', async (t) => {
  let acceso = false
  const { creazioni } = creaPorteDellEvoluzione({ cartellaDati: scena().cartellaDati, accesoOra: () => acceso }).perHttp
  const { chiama } = await app(t, 5168, { creazioni, gettoneFinestraPC: FINESTRA })
  const elenco = async () => (await chiama({ path: '/api/v1/sessions' })).corpo.data
  assert.deepEqual(await elenco(), { items: [] })
  acceso = true
  assert.deepEqual(await elenco(), { items: [], evoluzione: true })
  acceso = false
  assert.deepEqual(await elenco(), { items: [] })
})

test('EV1E-RT-07 off: /api/v1/creazioni is 404 like an invented route, and the approve call is byte-identical', async (t) => {
  const { chiama, chiamate } = await app(t, 5144)
  const a = await chiama({ path: '/api/v1/creazioni' })
  const b = await chiama({ path: '/api/v1/inventata-ev1e' })
  assert.equal(a.stato, 404)
  assert.deepEqual({ ...a.corpo, meta: null }, { ...b.corpo, meta: null })
  await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: { requestId: 'r', approvato: true } })
  assert.deepEqual(chiamate.at(-1).confermatoDa, { tipo: 'finestra-pc' }, 'off: no daFinestraPC at all')
})

test('EV1E-RT-08 on: yes with ORIGINE_REMOTA, with no header (CLI), with a wrong header: 403', async (t) => {
  const s = scena()
  const creazioni = creaPorteDellEvoluzione({ cartellaDati: s.cartellaDati, accesoOra: () => true }).perHttp.creazioni
  const { chiama, chiamate, indirizzo } = await app(t, 5145, { creazioni, gettoneFinestraPC: FINESTRA })
  const sì = { requestId: 'r', approvato: true }
  const remoto = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì, remoto: true, headers: { 'x-talos-finestra-pc': FINESTRA } })
  assert.equal(remoto.stato, 403)
  assert.equal(chiamate.at(-1)?.confermatoDa?.daFinestraPC, undefined, 'a device never carries daFinestraPC')
  const cli = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì })
  assert.equal(cli.stato, 403)
  assert.equal(cli.corpo.error.code, 'SOLO_SU_QUESTO_PC')
  assert.equal(chiamate.at(-1).confermatoDa.daFinestraPC, false)
  const sbagliata = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì, headers: { 'x-talos-finestra-pc': 'e'.repeat(64) } })
  assert.equal(sbagliata.stato, 403)
  const corta = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì, headers: { 'x-talos-finestra-pc': 'd' } })
  assert.equal(corta.stato, 403)
  const altraFinestra = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì, headers: { 'x-talos-finestra-pc': FINESTRA, origin: 'http://evil.test' } })
  assert.equal(chiamate.at(-1).confermatoDa?.daFinestraPC ?? false, false, 'another origin is never the PC window')
  assert.notEqual(altraFinestra.stato, 200)
  const pc = await chiama({ method: 'POST', path: '/api/v1/sessions/s1/approve', corpo: sì, headers: { 'x-talos-finestra-pc': FINESTRA, origin: indirizzo, 'sec-fetch-site': 'same-origin' } })
  assert.equal(pc.stato, 200)
  assert.equal(chiamate.at(-1).confermatoDa.daFinestraPC, true)
  await chiama({ path: '/api/v1/sessions/s1/pending' })
  assert.equal(chiamate.at(-1).daFinestraPC, false, 'pending: the registry is told who reads')
})

test('EV1E-RT-09 on: the creazioni routes answer through http-app, a remote origin is refused', async (t) => {
  const s = scena()
  await attivata(s)
  const creazioni = creaPorteDellEvoluzione({ cartellaDati: s.cartellaDati, accesoOra: () => true }).perHttp.creazioni
  const { chiama, indirizzo } = await app(t, 5146, { creazioni, gettoneFinestraPC: FINESTRA })
  const elenco = await chiama({ path: '/api/v1/creazioni' })
  assert.equal(elenco.stato, 200)
  assert.equal(elenco.corpo.data.creazioni[0].id, ID)
  assert.equal((await chiama({ path: '/api/v1/creazioni', remoto: true })).stato, 403)
  const fuori = await chiama({ method: 'POST', path: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: 'x', azione: 'cancella' }, headers: { origin: indirizzo, 'sec-fetch-site': 'same-origin' } })
  assert.equal(fuori.stato, 403)
  assert.equal(fuori.corpo.error.code, 'AZIONE_NON_DICHIARATA')
})
