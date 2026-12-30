/**
 * EV1-WOW (cura 4 della revisione indipendente di Evolution): (a) l'anteprima del disegno in arrivo si chiude sul `ToolCallResult`
 * (nessuno emette `ToolCallEnd`) e parte da un'istantanea che porta l'albero dei componenti, così ogni `replace` (RFC 6902) ha il suo
 * bersaglio; (b) un'azione dichiarata senza esecutore è un 501 esplicito, e `chat.send` va SOLO alla chat che ha creato la creazione.
 */
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { impronta } from '../src/evoluzione/impronte.mjs'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaOsservatoreCostruzione } from '../src/evoluzione/attrezzo.mjs'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { creaRotteCreazioni } from '../src/evoluzione/rotte.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const SORGENTE = 'root = Pagina("Rilasci", [t])\nt = Tabella("t1", "Rilasci", [{id: "nome", titolo: "Nome", tipo: "testo"}, {id: "stato", titolo: "Stato", tipo: "testo"}, {id: "durata", titolo: "Durata", tipo: "testo"}], [["web", "ok", "2m 10s"]])\n'
const ARGOMENTI = JSON.stringify({ action: 'write', id: 'crz_wow00001', source: SORGENTE })

/** Applica a mano le patch `replace` come fa un client AG-UI: il bersaglio DEVE esistere. */
function applica(stato, patch) {
  for (const p of patch) {
    assert.equal(p.op, 'replace')
    const chiave = p.path.slice(1)
    assert.ok(Object.hasOwn(stato, chiave), `replace ${p.path} without a target in the snapshot`)
    stato[chiave] = p.value
  }
}

/** Il giro come lo vede il registro: Start, gli argomenti a pezzi, poi il RISULTATO (mai un ToolCallEnd). */
function giro(o, { id = 't1', pezzo = 9, nome = 'creations', argomenti = ARGOMENTI } = {}) {
  const fuori = []
  const manda = (e) => { const r = o.evento(e); if (r) fuori.push(r) }
  manda({ type: 'ToolCallStart', toolCallId: id, toolCallName: nome })
  for (let i = 0; i < argomenti.length; i += pezzo) manda({ type: 'ToolCallArgs', toolCallId: id, delta: argomenti.slice(i, i + pezzo) })
  manda({ type: 'ToolCallResult', toolCallId: id, content: 'ok' })
  return fuori
}

test('EV1-WOW-A1 the preview opens with a snapshot carrying the component tree, and every replace has a target', () => {
  let ora = 0
  const o = creaOsservatoreCostruzione({ oraMs: () => (ora += 40) })
  const fuori = giro(o)
  assert.equal(fuori[0].type, 'ActivitySnapshot', JSON.stringify(fuori[0]))
  assert.equal(fuori[0].messageId, 'costruzione-t1')
  assert.ok(Array.isArray(fuori[0].content.componenti))
  const stato = structuredClone(fuori[0].content)
  for (const d of fuori.slice(1)) { assert.equal(d.type, 'ActivityDelta'); applica(stato, d.patch) }
  assert.equal(stato.finita, true)
  assert.equal(stato.idCreazione, 'crz_wow00001')
  const tabella = stato.componenti.find((c) => c.component === 'Tabella')
  assert.deepEqual(tabella.colonne.map((c) => c.id), ['nome', 'stato', 'durata'])
})

test('EV1-WOW-A2 the preview closes on ToolCallResult (no ToolCallEnd exists) and the observer forgets the call', () => {
  let ora = 0
  const o = creaOsservatoreCostruzione({ oraMs: () => (ora += 40) })
  const fuori = giro(o)
  assert.equal(fuori.at(-1).type, 'ActivityDelta')
  assert.ok(fuori.at(-1).patch.some((p) => p.path === '/finita' && p.value === true), JSON.stringify(fuori.at(-1)))
  assert.equal(o.aperte(), 0)
  // un pezzo arrivato dopo il risultato non riapre niente
  assert.equal(o.evento({ type: 'ToolCallArgs', toolCallId: 't1', delta: 'x' }), null)
  assert.equal(o.aperte(), 0)
})

test('EV1-WOW-A3 the tree grows progressively: an early snapshot has fewer components than the end', () => {
  let ora = 0
  const o = creaOsservatoreCostruzione({ oraMs: () => (ora += 40) })
  const fuori = giro(o, { pezzo: 4 })
  const conteggi = [fuori[0].content.componenti.length, ...fuori.slice(1).flatMap((d) => d.patch.filter((p) => p.path === '/componenti').map((p) => p.value.length))]
  assert.ok(conteggi[0] < conteggi.at(-1), JSON.stringify(conteggi))
  assert.ok(conteggi.at(-1) >= 2)
})

test('EV1-WOW-A4 only creations is observed; other tools and a call without source stay silent and are forgotten', () => {
  const o = creaOsservatoreCostruzione({ oraMs: () => 0 })
  assert.deepEqual(giro(o, { nome: 'shell', argomenti: ARGOMENTI }), [])
  assert.deepEqual(giro(o, { id: 't2', argomenti: JSON.stringify({ action: 'propose', intento: 'x' }) }), [])
  assert.equal(o.aperte(), 0)
})

const cartella = (t) => { const c = mkdtempSync(join(tmpdir(), 'talos-ev1wow-')); t.after(() => rimuoviCartellaDiProva(c)); return c }
async function attiva(t, fa, richiesta = { sessionId: 'chat-origine', messageId: 'run-1' }) {
  const servizio = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const ID = 'crz_wowrotte1'
  const documento = pagina('riassumi', 'manda')
  const v = await salvaV1(servizio.magazzino, ID, { documento, manifesto: { id: ID, capacita: { legge: [], fa, rete: [] }, richiesta: richiesta ?? null } })
  await servizio.submit({ idCreazione: ID, versione: 1, nome: 'x', chiediApprovazioneFn: async () => true })
  return { ID, v, rispondi: creaRotteCreazioni({ servizio, accesoOra: () => true }) }
}

test('EV1-WOW-B1 a declared action with no executor is 501 AZIONE_SENZA_ESECUTORE, never a silent 200', async (t) => {
  const { ID, v, rispondi } = await attiva(t, [{ id: 'salva', capacita: 'tool.run' }])
  const esito = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'salva' } })
  assert.equal(esito.stato, 501, JSON.stringify(esito))
  assert.equal(esito.errore.code, 'AZIONE_SENZA_ESECUTORE')
})

test('EV1-WOW-B2 chat.send goes to the chat that created the creation, whatever sessionId the body says', async (t) => {
  const { ID, v, rispondi } = await attiva(t, [{ id: 'manda', capacita: 'chat.send' }])
  const inviati = []
  const esito = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'manda', sessionId: 'chat-estranea', testo: 'riassumi' },
    inviaAllAssistente: (x) => { inviati.push(x); return { ok: true } } })
  assert.equal(esito.stato, 200, JSON.stringify(esito))
  assert.deepEqual(inviati, [{ sessionId: 'chat-origine', testo: 'riassumi', origine: { tipo: 'creazione', id: ID, versione: 1 } }])
  // senza sessionId nel corpo va lo stesso alla chat d'origine
  const senza = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'manda', testo: 'riassumi' },
    inviaAllAssistente: (x) => { inviati.push(x); return { ok: true } } })
  assert.equal(senza.stato, 200)
  assert.equal(inviati[1].sessionId, 'chat-origine')
})

test('EV1-WOW-B3 chat.send of a version without a known origin chat is refused and nothing is sent', async (t) => {
  const { ID, v, rispondi } = await attiva(t, [{ id: 'manda', capacita: 'chat.send' }], null)
  const inviati = []
  const esito = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'manda', sessionId: 'chat-estranea', testo: 'x' },
    inviaAllAssistente: (x) => { inviati.push(x); return { ok: true } } })
  assert.equal(esito.stato, 409, JSON.stringify(esito))
  assert.equal(esito.errore.code, 'ORIGINE_SCONOSCIUTA')
  assert.deepEqual(inviati, [])
})

test('EV1-WOW-B4 chat.send with no assistant to reach is 501, not a fake success', async (t) => {
  const { ID, v, rispondi } = await attiva(t, [{ id: 'manda', capacita: 'chat.send' }])
  const esito = await rispondi({ method: 'POST', percorso: `/api/v1/creazioni/${ID}/azioni`, corpo: { impronta: v.impronta, azione: 'manda', testo: 'x' } })
  assert.equal(esito.stato, 501, JSON.stringify(esito))
  assert.equal(esito.errore.code, 'AZIONE_SENZA_ESECUTORE')
})

const idCreazione = 'crz_bind0001'
const manifesto = { id: idCreazione, richiesta: { sessionId: 's1' }, capacita: { legge: [], rete: [], fa: [{ id: 'm', capacita: 'chat.send' }] } }
const pagina = (testo, nome = 'm') => ({ createSurface: { components: [{ id: 'p', component: 'Pulsante', azione: { event: { name: 'chat.send', context: { talos_istruzione: nome, argomenti: { testo } } } } }] } })
const salva = async (s, testo) => await salvaV1(s.magazzino, idCreazione, { manifesto, documento: pagina(testo) })

test('WOW-BIND-01 identity', async (t) => {
  const cartellaDati = cartella(t)
  const s = creaServizioCreazioni({ cartellaDati })
  const a = await salva(s, 'uno')
  const b = await salva(s, 'due')
  assert.notEqual(a.impronta, b.impronta)
  assert.notEqual(a.impronta, (await salva(creaServizioCreazioni({ cartellaDati: cartella(t) }), 'due')).impronta)
  assert.notEqual(a.impronta, (await salva(s, 'uno')).impronta)
  const m = (await s.documento(idCreazione, 2)).manifesto
  assert.equal(m.versione, 2)
  assert.equal(m.improntaDocumento, impronta(pagina('due')))
  const esito = await s.submit({ idCreazione, versione: 2, chiediApprovazioneFn: async (c) => { assert.equal(c.impronta, b.impronta); return true } })
  assert.equal(esito.ok, true)
  const dopo = creaServizioCreazioni({ cartellaDati })
  assert.equal((await dopo.controllaAzione(idCreazione, { azione: 'm', impronta: a.impronta })).ok, false)
  assert.equal((await dopo.controllaAzione(idCreazione, { azione: 'm', impronta: b.impronta })).ok, true)
  const invii = []
  const route = creaRotteCreazioni({ servizio: dopo, accesoOra: () => true })
  const r = await route({ method: 'POST', percorso: '/api/v1/creazioni/' + idCreazione + '/azioni', corpo: { azione: 'm', impronta: b.impronta, testo: 'alterato' },
    inviaAllAssistente: (x) => { invii.push(x); return { ok: true } } })
  assert.equal(r.stato, 403)
  assert.deepEqual(invii, [])
})

test('WOW-BIND-01 recheck', async (t) => {
  const s = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const a = await salva(s, 'uno')
  const b = await salva(s, 'due')
  const storia = join(s.magazzino.cartella, 'creazioni', idCreazione, 'storia.jsonl')
  const r = await s.submit({ idCreazione, versione: 1, chiediApprovazioneFn: async () => {
    writeFileSync(storia, readFileSync(storia, 'utf8').replace(a.documento, b.documento))
    return true
  } })
  assert.equal(r.ok, false)
  assert.equal(s.scheda(idCreazione).attiva, null)
  assert.equal((await s.documento(idCreazione, 1)).ok, false)
})

test('WOW-BIND-01 duplicate', async (t) => {
  const s = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const fa = [...manifesto.capacita.fa, { id: 'm', capacita: 'notes.create' }]
  await assert.rejects(async () => await salvaV1(s.magazzino, idCreazione, { manifesto: { ...manifesto, capacita: { fa } }, documento: pagina('uno') }), { code: 'azioneDuplicata' })
})

test('WOW-BIND-01 missing action', async (t) => {
  const s = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const v = await salvaV1(s.magazzino, idCreazione, { manifesto })
  await s.submit({ idCreazione, versione: 1, chiediApprovazioneFn: async () => true })
  assert.equal((await s.controllaAzione(idCreazione, { impronta: v.impronta, azione: 'm' })).ok, false)
})

test('WOW-RENDER-01 assistant', async (t) => {
  const s = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const comando = { name: 'talos_chat_send', context: { testo: 'Riassumi' } }
  for (const [i, event] of [comando, { ...comando, context: { testo: { '@path': '/stato/testo' } } }, comando].entries()) {
    const fa = i === 2 ? [...manifesto.capacita.fa, { id: 'altro', capacita: 'chat.send' }] : manifesto.capacita.fa
    const documento = { createSurface: { components: [{ component: 'Pulsante', id: 'p', azione: { event } }] } }
    const v = await salvaV1(s.magazzino, idCreazione, { manifesto: { ...manifesto, capacita: { fa } }, documento })
    await s.submit({ idCreazione, versione: v.versione, chiediApprovazioneFn: async () => true })
    const verifica = async (azione) => await s.controllaAzione(idCreazione, { impronta: v.impronta, azione })
    assert.equal((await verifica('m')).ok, i === 0)
    if (!i) assert.equal((await verifica('m')).testo, 'Riassumi')
    assert.equal((await verifica('non_dichiarata')).ok, false)
  }
})

test('WOW-UNDO-01 stale POST', async (t) => {
  const s = creaServizioCreazioni({ cartellaDati: cartella(t) })
  const a = await salva(s, 'uno')
  const b = await salva(s, 'due')
  for (const v of [a, b]) await s.submit({ idCreazione, versione: v.versione, chiediApprovazioneFn: async () => true })
  const route = creaRotteCreazioni({ servizio: s, accesoOra: () => true })
  const undo = (v) => route({ method: 'POST', percorso: '/api/v1/creazioni/' + idCreazione + '/spegni', corpo: { impronta: v.impronta } })
  assert.equal((await undo(a)).stato, 409)
  assert.equal(s.statoDi(idCreazione), 'ACCESA')
  assert.equal((await undo(b)).stato, 200)
  assert.equal(s.statoDi(idCreazione), 'SPENTA')
})

test('WOW-STREAM-01', (t) => {
  let ora = 0
  const o = creaOsservatoreCostruzione({ oraMs: () => (ora += 40) })
  const ids = Array.from({ length: 40 }, (_, i) => 't' + i)
  const source = ['root = Pagina("R", [' + ids.join(', ') + '])', ...ids.map((id) => id + ' = Testo("valore ' + id + '")')].join('\n')
  const eventi = giro(o, { pezzo: 12, argomenti: JSON.stringify({ action: 'write', id: 'crz_wow00001', source }) })
  const stato = structuredClone(eventi[0].content)
  let ripetuti = 0
  for (const e of eventi.slice(1)) {
    const prima = JSON.stringify(stato.componenti)
    applica(stato, e.patch)
    if (e.patch.some((p) => p.path === '/componenti') && JSON.stringify(stato.componenti) === prima) ripetuti++
  }
  t.diagnostic('WOW-STREAM ' + JSON.stringify({ eventi: eventi.length, ripetuti, byte: Buffer.byteLength(JSON.stringify(eventi)) }))
  assert.equal(ripetuti, 0)
  assert.equal(stato.componenti.length, 41)
  assert.equal(stato.componenti.at(-1).testo, 'valore t39')
  assert.equal(stato.finita, true)
  assert.equal(o.aperte(), 0)
})
