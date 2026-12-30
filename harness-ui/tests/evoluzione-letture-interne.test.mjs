/**
 * Evolution B, lotto 1: le sette letture interne di una creazione, la porta `POST /api/v1/creazioni/:id/letture` e la coda.
 * La pagina manda solo impronta, id della lettura e valori digitati; capacità e argomenti li prende il server dal manifesto attivo.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'

import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { TABELLA_LETTURE, creaEsecutoreLetture, creaFrenoDeiRifiuti, esaminaRichiesta, formeDeiPercorsi, pulisci } from '../src/evoluzione/esecutore-letture.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'

const ID = 'crz_letture1'
const ORA = '2026-12-20T10:00:00.000Z'
const FINTA = 'sk-or-v1-' + 'a1b2c3d4'.repeat(8)
const SETTE = ['tasks.list', 'notes.list', 'memory.search', 'library.list', 'sessions.list', 'projects.list', 'automations.status']

const automazioni = [
  { id: 'aut1', versione: 2, nome: 'Rassegna', attiva: true, prossimaEsecuzione: ORA, consegna: 'SEGRETO-INTERNO', cartella: 'C:\\Users\\Prova\\lavoro' },
  { id: 'aut0', versione: 1, nome: 'Vecchia', attiva: true },
]
const negozio = {
  elenca: async () => automazioni,
  giri: async (id, { limite }) => { assert.equal(limite, 1); return [{ runId: 'r', esito: 'finita', partitaAlle: '2026-12-20T09:00:00.000Z', finitaAlle: ORA, riassunto: 'SEGRETO-INTERNO' }] },
}
const registroSessioni = {
  elencaAttivitaPersonali: () => ({ ok: true, errore: null, attivita: [{ id: 't1', titolo: 'Pagare C:\\Users\\Prova Uno\\bolletta.pdf entro oggi', descrizione: `chiave ${FINTA}`, priorita: 'alta', stato: 'aperta', aggiornataAlle: ORA, interno: 'SEGRETO-INTERNO' }] }),
  elencaNotePersonali: () => ({ ok: true, errore: null, note: [{ id: 'n1', titolo: 'Nota', contenuto: 'vedi /home/prova/diario.txt e https://example.com/a/b', aggiornataAlle: ORA }] }),
  elencaMemoriePersonali: () => ({ ok: true, errore: null, memorie: [
    { id: 'm1', titolo: 'Caffè', contenuto: 'Senza zucchero', genere: 'preferenza', aggiornataAlle: ORA },
    { id: 'm2', titolo: 'Treno', contenuto: 'Alle otto', genere: 'fatto', aggiornataAlle: ORA }] }),
  elencaLibreria: (sessionId) => ({ ok: true, errore: null, voci: [{ id: 'l1', nome: 'relazione.pdf', fileType: 'pdf', origine: sessionId, aggiornatoIl: ORA, cartella: 'D:\\dati', percorso: 'D:\\dati\\relazione.pdf', sessione: 'SEGRETO-INTERNO' }] }),
  elenca: () => [
    { sessionId: 'SEGRETO-INTERNO', nome: 'Rata del mutuo', cartella: 'dati', progetto: 'x', avviataAlle: ORA, ultimaRispostaAlle: null, modello: 'SEGRETO-INTERNO' },
    { sessionId: 'figlia', padreId: 'SEGRETO-INTERNO', nome: 'Una figlia', avviataAlle: ORA }],
}
/** Le fonti come le compone `creazioni-http.mjs`. */
const fonti = (extra = {}) => ({
  attivita: () => registroSessioni.elencaAttivitaPersonali(), note: () => registroSessioni.elencaNotePersonali(),
  memorie: () => registroSessioni.elencaMemoriePersonali(), libreria: (s) => registroSessioni.elencaLibreria(s),
  sessioni: () => registroSessioni.elenca(), progetti: () => [{ id: 'casa', nome: 'Casa', percorso: 'C:\\Users\\Prova\\casa' }],
  automazioni: () => negozio, ...extra,
})

const legge = SETTE.map((capacita, i) => ({ id: `l${i}`, capacita }))
async function scena(t, { letture = [], capacita = legge, stato = { q: 'treno', n: 3, pin: 'x' }, provenienza, politica } = {}) {
  const s = await seminaGestione(t, { vuota: true })
  const v = await s.aggiungi(ID, { capacita: { legge: capacita, fa: [], rete: [] }, letture, ...(provenienza && { provenienza }) }, true,
    { createSurface: { dataModel: { stato }, components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } })
  const rispondi = s.api()
  const viva = { politica: politica ?? { livelloAccesso: 'accesso-pieno' } }
  const leggi = (corpo, extra = {}) => rispondi(`${ID}/letture`, corpo, { politicaCreazione: () => viva.politica, fontiLetture: fonti(), ...extra })
  return { ...s, v, leggi, viva, chiedi: (id, altro = {}, extra) => leggi({ impronta: v.impronta, id, ...altro }, extra) }
}
const rifiutata = (r, stato, codice) => { assert.equal(r.stato, stato); assert.equal(r.errore?.code, codice); assert.equal(r.dati, undefined) }
const giro = () => new Promise((r) => setImmediate(r))

test('EVB1-01 le sette letture danno solo i campi previsti', async (t) => {
  const s = await scena(t)
  const righe = {}
  for (const [i, capacita] of SETTE.entries()) {
    const r = await s.chiedi(`l${i}`)
    assert.equal(r.stato, 200, capacita)
    assert.equal(r.dati.capacita, capacita)
    assert.equal(r.dati.impronta, s.v.impronta)
    righe[capacita] = r.dati.righe
  }
  assert.deepEqual(righe['tasks.list'], [{ id: 't1', titolo: 'Pagare [path] entro oggi', descrizione: righe['tasks.list'][0].descrizione, priorita: 'alta', stato: 'aperta', aggiornataAlle: ORA }])
  assert.deepEqual(righe['notes.list'], [{ id: 'n1', titolo: 'Nota', contenuto: 'vedi [path] e https://example.com/a/b', aggiornataAlle: ORA }])
  assert.deepEqual(righe['memory.search'].map((m) => m.id), ['m1', 'm2'])
  assert.deepEqual(righe['library.list'], [{ id: 'l1', nome: 'relazione.pdf', tipo: 'pdf', origine: 'mia', aggiornatoIl: ORA }], 'la chat del manifesto, senza percorso')
  assert.deepEqual(righe['sessions.list'], [{ titolo: 'Rata del mutuo', avviataAlle: ORA, ultimaRispostaAlle: null }], 'solo titolo e date, niente figlie')
  assert.deepEqual(righe['projects.list'], [{ id: 'casa', nome: 'Casa' }])
  assert.deepEqual(righe['automations.status'], [{ id: 'aut1', nome: 'Rassegna', attiva: true, prossimaEsecuzione: ORA, ultimoEsito: 'finita', ultimaEsecuzione: ORA }])
  const uscita = JSON.stringify(righe)
  assert.doesNotMatch(uscita, /SEGRETO-INTERNO|sk-or-v1|[A-Za-z]:\\\\|\/home\/|bolletta/u, 'nessuna chiave, nessun percorso, nessun campo interno')
})

test('EVB1-02 una fonte rotta o assente è una lettura non riuscita, senza messaggio interno', async (t) => {
  const s = await scena(t)
  for (const attivita of [() => ({ ok: true, attivita: null, errore: 'C:\\rotto' }), () => { throw new Error('C:\\rotto') }, undefined]) {
    const r = await s.chiedi('l0', {}, { fontiLetture: fonti({ attivita }) })
    rifiutata(r, 503, 'LETTURA_NON_RIUSCITA')
    assert.doesNotMatch(JSON.stringify(r), /rotto/u)
  }
  rifiutata(await s.chiedi('l0', {}, { fontiLetture: undefined }), 503, 'LETTURA_NON_RIUSCITA')
  assert.equal((await s.chiedi('l0')).stato, 200, 'il posto in coda è tornato libero')
})

test('EVB1-03 impronta vecchia, chiave in più, id non dichiarato e tipo diverso sono rifiutati e scritti nel registro', async (t) => {
  let lette = 0
  const s = await scena(t)
  const extra = { fontiLetture: fonti({ attivita: () => { lette += 1; return registroSessioni.elencaAttivitaPersonali() } }) }
  const prima = s.servizio.registro.leggi().righe?.length
  rifiutata(await s.chiedi('l0', { impronta: 'f'.repeat(64) }, extra), 409, 'VERSIONE_CAMBIATA')
  for (const corpo of [{ impronta: s.v.impronta, id: 'l0', capacita: 'notes.list' }, { impronta: s.v.impronta, id: 'l0', argomenti: {} },
    { impronta: s.v.impronta, id: 'altra' }, { impronta: s.v.impronta, id: 7 }, { id: 'l0' }, { impronta: 7, id: 'l0' }, null, [],
    { impronta: s.v.impronta, id: 'l0', digitati: [] }, { impronta: s.v.impronta, id: 'l0', digitati: { q: 'x' } }]) {
    rifiutata(await s.leggi(corpo, extra), 403, 'LETTURA_NON_DICHIARATA')
  }
  assert.equal(lette, 0)
  const righe = s.servizio.registro.leggi().righe
  if (prima !== undefined) assert.equal(righe.length - prima, 3, 'una riga per codice e lettura dichiarata, una sola per tutti gli id mai dichiarati')
  assert.equal(righe.at(-1).evento.tipo, 'lettura.rifiutata')
})

test('EVB1-04 gli argomenti vengono dal manifesto, i digitati solo dove la lettura li prevede', async (t) => {
  const con = (id, argomenti, capacita = 'memory.search') => ({ id, capacita, aggiornaOgni: null, argomenti })
  const letture = [con('fissa', { query: 'treno', limit: 1 }), con('viva', { query: { '@path': '/stato/q' }, limit: { '@path': '/stato/n' } }),
    con('segreta', { query: { '@path': '/stato/pin' } }), con('annidata', { query: { '@path': '/stato/q/0' } }), con('chiamata', { query: { '@call': 'x', args: {} } }),
    con('oltre', { query: 'x', cartella: 'y' }), con('tanti', { limit: 5000 }), con('note', { query: 'x' }, 'notes.list')]
  const s = await scena(t, { letture, capacita: letture.map(({ id, capacita }) => ({ id, capacita })), provenienza: { statoSegreto: ['pin'] } })
  const ids = async (id, digitati) => (await s.chiedi(id, digitati ? { digitati } : {})).dati?.righe.map((m) => m.id)
  assert.deepEqual(await ids('fissa'), ['m2'])
  assert.deepEqual(await ids('viva'), ['m2'], 'il valore di partenza')
  assert.deepEqual(await ids('viva', { q: 'zucchero' }), ['m1'])
  for (const digitati of [{ q: 7 }, { q: 'x'.repeat(501) }, { n: 0 }, { n: '3' }, { altro: 'x' }, { q: 'x', capacita: 'y' }]) {
    rifiutata(await s.chiedi('viva', { digitati }), 403, 'LETTURA_NON_DICHIARATA')
  }
  rifiutata(await s.chiedi('fissa', { digitati: { q: 'x' } }), 403, 'LETTURA_NON_DICHIARATA')
  for (const id of ['segreta', 'annidata', 'chiamata', 'oltre', 'tanti', 'note']) rifiutata(await s.chiedi(id), 403, 'LETTURA_NON_DICHIARATA')
})

test('EVB1-05 una capacità senza riga in tabella è rifiutata, anche se il manifesto la dichiara', async (t) => {
  const s = await scena(t, { capacita: [{ id: 'file', capacita: 'files.read' }, { id: 'proto', capacita: 'tasks.list' }] })
  rifiutata(await s.chiedi('file'), 501, 'LETTURA_SENZA_ESECUTORE')
  assert.equal(s.servizio.registro.leggi().righe.at(-1).evento.codice, 'LETTURA_SENZA_ESECUTORE')
  assert.deepEqual(Object.keys(TABELLA_LETTURE).sort(), [...SETTE].sort())
  assert.equal(Object.getPrototypeOf(TABELLA_LETTURE), null, 'nessun nome ereditato vale come capacità')
})

test('EVB1-06 chat d origine eliminata: nessuna lettura, con la frase che dice che fare', async (t) => {
  let lette = 0
  const s = await scena(t)
  s.viva.politica = null
  const r = await s.chiedi('l0', {}, { fontiLetture: fonti({ attivita: () => { lette += 1 } }) })
  rifiutata(r, 403, 'CHAT_ORIGINE_ASSENTE')
  assert.match(r.errore.message, /chat .* no longer .*turn it on again/iu)
  assert.equal(lette, 0)
  s.viva.politica = { livelloAccesso: 'inventato' }
  assert.equal((await s.chiedi('l0')).stato, 403)
})

test('EVB1-07 revoca, cambio di permesso o spegnimento a metà: il dato si butta', async (t) => {
  for (const [cambia, stato, codice] of [
    [(s) => { s.viva.politica = null }, 403, 'CHAT_ORIGINE_ASSENTE'],
    [(s) => { s.viva.politica = { livelloAccesso: 'su-richiesta' } }, null, null],
    [(s) => s.servizio.spegni(ID), 409, 'CREAZIONE_SPENTA'],
  ]) {
    const s = await scena(t)
    const r = await s.chiedi('l0', {}, { fontiLetture: fonti({ attivita: async () => { await cambia(s); return registroSessioni.elencaAttivitaPersonali() } }) })
    assert.equal(r.dati, undefined)
    assert.notEqual(r.stato, 200)
    if (stato) rifiutata(r, stato, codice)
  }
})

test('EVB1-08 Evolution spenta: 404 come oggi, prima e dopo', async (t) => {
  const s = await scena(t)
  let accesa = false
  const rispondi = s.api(s.servizio, () => accesa)
  const corpo = { impronta: s.v.impronta, id: 'l0' }
  assert.deepEqual(await rispondi(`${ID}/letture`, corpo), await rispondi(`${ID}/inventata`, corpo))
  accesa = true
  const r = await rispondi(`${ID}/letture`, corpo, { fontiLetture: fonti({ attivita: () => { accesa = false; return registroSessioni.elencaAttivitaPersonali() } }) })
  assert.equal(r.dati, undefined, 'spenta durante la lettura')
  accesa = true
  assert.equal((await rispondi(`${ID}/letture`)).stato, 405)
})

/* ---- la coda, col solo esecutore ---- */

function banco({ perCreazione = 4, inTutto = 16 } = {}) {
  const aperte = []
  const tabella = { prova: { argomenti: {}, leggi: () => new Promise((r) => aperte.push(() => r([{ id: 'a' }]))), campi: { id: ['id', 'testo'] } } }
  const esecutore = creaEsecutoreLetture({ tabella, tetti: { lettureInsiemePerCreazione: perCreazione, lettureInsiemeInTutto: inTutto } })
  const richiesta = (creazione, id, esamina = () => ({ ok: true, impronta: 'i', permesso: 'p', capacita: 'prova', id, argomenti: {} })) =>
    esecutore.leggi({ idCreazione: creazione, esamina, fonti: {} })
  return { aperte, richiesta }
}

// Una coda che si pianta deve dare un rosso col suo nome, non una prova che non finisce.
const ENTRO = { timeout: 10_000 }

test('EVB1-09 la diciassettesima aspetta, non è rifiutata; quattro per creazione', ENTRO, async () => {
  const b = banco()
  const attese = []
  for (let c = 0; c < 4; c += 1) for (let i = 0; i < 4; i += 1) attese.push(b.richiesta(`c${c}`, `l${i}`))
  await giro()
  assert.equal(b.aperte.length, 16)
  let finita = false
  const ultima = b.richiesta('c9', 'l0').then((r) => { finita = true; return r })
  await giro()
  assert.equal(b.aperte.length, 16, 'la diciassettesima non parte')
  assert.equal(finita, false, 'e non è rifiutata')
  b.aperte[0]()
  await giro()
  assert.equal(b.aperte.length, 17)
  for (const apri of b.aperte) apri()
  assert.equal((await ultima).ok, true)
  assert.ok((await Promise.all(attese)).every((r) => r.ok))
})

test('EVB1-10 una creazione al suo tetto non blocca le altre', ENTRO, async () => {
  const b = banco()
  const attese = Array.from({ length: 6 }, (_, i) => b.richiesta('a', `l${i}`))
  await giro()
  assert.equal(b.aperte.length, 4)
  attese.push(b.richiesta('b', 'l0'))
  await giro()
  assert.equal(b.aperte.length, 5)
  while (b.aperte.length) { b.aperte.shift()(); await giro() }
  assert.equal((await Promise.all(attese)).filter((r) => r.ok).length, 7)
})

test('EVB1-11 le identiche diventano una; il permesso si ricontrolla per ogni richiedente', ENTRO, async () => {
  const b = banco({ perCreazione: 1 })
  let ammesso = true
  const buona = { ok: true, impronta: 'i', permesso: 'p', capacita: 'prova', id: 'l0', argomenti: {} }
  const revocabile = () => (ammesso ? buona : { ok: false, codice: 'CHAT_ORIGINE_ASSENTE' })
  const attese = [b.richiesta('a', 'l0', () => buona), b.richiesta('a', 'l0', revocabile), b.richiesta('a', 'l0', () => buona)]
  await giro()
  assert.equal(b.aperte.length, 1, 'una lettura sola')
  ammesso = false
  b.aperte[0]()
  const [uno, due, tre] = await Promise.all(attese)
  assert.equal(uno.ok && tre.ok, true)
  assert.deepEqual(due, { ok: false, codice: 'CHAT_ORIGINE_ASSENTE' })
  assert.doesNotMatch(JSON.stringify(uno), /permesso/u, 'il permesso non sta nel valore condiviso')
})

test('EVB1-12 chi perde il permesso in coda non fa partire la lettura; un permesso diverso butta il dato', ENTRO, async () => {
  const b = banco({ perCreazione: 1 })
  let permesso = 'p'
  let ammesso = true
  const voce = (id) => () => (ammesso ? { ok: true, impronta: 'i', permesso, capacita: 'prova', id, argomenti: {} } : { ok: false, codice: 'POLITICA_CREAZIONI' })
  const prima = b.richiesta('a', 'l0', voce('l0'))
  const seconda = b.richiesta('a', 'l1', voce('l1'))
  await giro()
  ammesso = false
  b.aperte[0]()
  assert.equal((await prima).codice, 'POLITICA_CREAZIONI')
  assert.equal((await seconda).codice, 'POLITICA_CREAZIONI')
  assert.equal(b.aperte.length, 1, 'la seconda non ha mai letto')
  ammesso = true
  const terza = b.richiesta('a', 'l2', voce('l2'))
  await giro()
  permesso = 'altro'
  b.aperte[1]()
  assert.deepEqual(await terza, { ok: false, codice: 'LETTURA_SCARTATA' })
})

test('EVB1-13 la pulizia vale per ogni riga della tabella, passando dall esecutore', async () => {
  const sporco = (tipo) => (tipo === 'testo' ? `a ${FINTA} \\\\server\\condivisa\\x file:///C:/Users/x "/var/lib/x" \u202Eb\u0007` : 'C:\\Users\\Prova\\x')
  const sporche = []
  for (const [capacita, voce] of Object.entries(TABELLA_LETTURE)) {
    const riga = { estraneo: 'SEGRETO-INTERNO' }
    for (const [sorgente, tipo] of Object.values(voce.campi)) riga[sorgente] = sporco(tipo)
    const { leggi } = creaEsecutoreLetture({ tabella: { [capacita]: { ...voce, leggi: async () => [riga] } } })
    const r = await leggi({ idCreazione: ID, fonti: {}, esamina: () => ({ ok: true, impronta: 'i', permesso: 'p', capacita, id: 'l0', argomenti: {} }) })
    assert.equal(r.ok, true, capacita)
    const stessiCampi = Object.keys(r.righe[0]).join() === Object.keys(voce.campi).join()
    if (!stessiCampi || /sk-or-v1|server|Users|\/var\/|SEGRETO|\u202E|\\u0007/u.test(JSON.stringify(r.righe))) sporche.push(capacita)
  }
  // Tutte insieme: chi salta la pulizia vede i nomi di TUTTE le righe, non solo della prima.
  assert.equal(sporche.length, 0, `EVB1-SPORCHE ${sporche.join()}`)
  const testo = (t) => pulisci({ campi: { t: ['t', 'testo'] } }, [{ t }])[0].t
  for (const intatto of ['10/12/2026 e/o domani', 'https://example.com/a/b?c=/d', 'example.com/a/b', '/goal finire', 'ore 9:30\nriga due']) assert.equal(testo(intatto), intatto)
  assert.equal(testo('in:/home/a/b'), 'in:[path]')
  assert.equal(testo('C:/Users/Nome Cognome/x.txt fine'), '[path] fine')
  assert.equal(testo({ a: 1 }), null)
})

test('EVB1-15 creazione vecchia, capacità diversa fra le due dichiarazioni e digitato d altro tipo sono rifiutati', () => {
  const documento = { createSurface: { dataModel: { stato: { n: 3 } } } }
  const chiedi = ({ vecchia = false, compilata, digitati, capacita = 'memory.search' }) => esaminaRichiesta({
    accesa: true, politicaCreazione: () => ({ livelloAccesso: 'accesso-pieno' }), corpo: { impronta: 'i', id: 'l', ...(digitati && { digitati }) },
    corrente: { ricevuta: {}, letta: { ok: true, vecchia, impronta: 'i', documento, manifesto: {
      richiesta: { sessionId: 's', messageId: 'm' }, capacita: { legge: [{ id: 'l', capacita }], fa: [], rete: [] }, letture: compilata ? [compilata] : [] } } } })
  assert.equal(chiedi({}).ok, true, 'la forma di partenza è buona')
  assert.deepEqual(chiedi({ vecchia: true }), { ok: false, codice: 'CREAZIONE_VECCHIA' })
  assert.deepEqual(chiedi({ capacita: 'tasks.list', compilata: { id: 'l', capacita: 'notes.list' } }), { ok: false, codice: 'LETTURA_NON_DICHIARATA' })
  // Il testo andrebbe bene per `query`, ma il valore di partenza è un numero: lo ferma solo il confronto dei tipi.
  const compilata = { id: 'l', capacita: 'memory.search', argomenti: { query: { '@path': '/stato/n' } } }
  assert.deepEqual(chiedi({ compilata, digitati: { n: 'testo' } }), { ok: false, codice: 'LETTURA_NON_DICHIARATA' })
})

/* ---- secondo giro: il freno del registro ---- */

const FINESTRA = 10 * 60 * 1000
const rifiuti = (s) => s.servizio.registro.leggi().righe.map((r) => r.evento).filter((e) => e.tipo === 'lettura.rifiutata')

test('EVB1-16 mille rifiuti uguali sono una riga; il conto si scrive alla finestra dopo e la catena regge', async (t) => {
  const s = await scena(t)
  for (let i = 0; i < 1000; i += 1) rifiutata(await s.chiedi('l0', { impronta: 'f'.repeat(64) }), 409, 'VERSIONE_CAMBIATA')
  assert.equal(rifiuti(s).length, 1)
  assert.equal(rifiuti(s)[0].ripetuti, undefined, 'la prima riga è quella di sempre')
  s.avanza(FINESTRA - 1)
  await s.chiedi('l0', { impronta: 'f'.repeat(64) })
  assert.equal(rifiuti(s).length, 1, 'un millisecondo prima la finestra vale ancora')
  s.avanza(1)
  await s.chiedi('l0', { impronta: 'f'.repeat(64) })
  assert.deepEqual(rifiuti(s).map((e) => e.ripetuti), [undefined, 1000])
  assert.equal(s.servizio.registro.verifica().ok, true)
  assert.equal((await s.chiedi('l0')).stato, 200, 'chi legge il registro non inciampa nel campo in più')
  assert.equal(s.riapri().registro.verifica().ok, true)
})

test('EVB1-17 mille id mai dichiarati sono una riga; codici e letture dichiarate diversi una ciascuno; insieme non sfuggono', async (t) => {
  const s = await scena(t)
  for (let i = 0; i < 1000; i += 1) rifiutata(await s.chiedi(`inventato${i}`), 403, 'LETTURA_NON_DICHIARATA')
  assert.equal(rifiuti(s).length, 1)
  await Promise.all(['l0', 'l1', 'l0', 'l1'].map((id) => s.chiedi(id, { impronta: 'vecchia' })))
  await Promise.all(['l0', 'l0'].map((id) => s.chiedi(id, { altro: 1 })))
  assert.deepEqual(rifiuti(s).slice(1).map((e) => `${e.codice} ${e.lettura}`).sort(), ['LETTURA_NON_DICHIARATA l0', 'VERSIONE_CAMBIATA l0', 'VERSIONE_CAMBIATA l1'])
})

test('EVB1-18 una creazione che non esiste non scrive nessuna riga', async (t) => {
  const s = await scena(t)
  const prima = s.servizio.registro.leggi().righe.length
  const rispondi = s.api()
  for (const id of ['crz_mai_esistita', 'crz_letture2']) {
    const r = await rispondi(`${id}/letture`, { impronta: 'x', id: 'l0' }, { politicaCreazione: () => s.viva.politica, fontiLetture: fonti() })
    assert.equal(r.dati, undefined)
    assert.ok(r.stato >= 400)
  }
  assert.equal(s.servizio.registro.leggi().righe.length, prima)
})

test('EVB1-19 ferma() scrive i conti rimasti, una volta sola', async (t) => {
  const s = await scena(t)
  for (let i = 0; i < 5; i += 1) await s.chiedi('ignota')
  await s.chiedi('l0', { impronta: 'vecchia' })
  assert.deepEqual(await s.servizio.ferma({ attesaMassimaMs: 1_000 }), { scaduta: false, rimasti: 0, attesi: 0 })
  assert.deepEqual(rifiuti(s).map((e) => [e.codice, e.ripetuti, e.soloConto]), [['LETTURA_NON_DICHIARATA', undefined, undefined],
    ['VERSIONE_CAMBIATA', undefined, undefined], ['LETTURA_NON_DICHIARATA', 4, true]])
  await s.servizio.ferma({ attesaMassimaMs: 1_000 })
  assert.equal(rifiuti(s).length, 3)
  assert.equal(s.servizio.registro.verifica().ok, true)
})

function freno({ combinazioni = 3 } = {}) {
  const righe = []
  const stato = { adesso: 1_000, rotto: false }
  const f = creaFrenoDeiRifiuti({ oraMs: () => stato.adesso, tetti: { combinazioniDiRifiuti: combinazioni, finestraRifiutiMs: 100 },
    scrivi: async (e) => { if (stato.rotto) throw new Error('disco'); righe.push(e) } })
  // Un rifiuto è una riga più quelli contati: nessuno deve sparire.
  const totale = () => righe.reduce((n, e) => n + (e.soloConto ? 0 : 1) + (e.ripetuti ?? 0), 0)
  return { ...f, righe, stato, totale }
}

test('EVB1-20 al tetto delle combinazioni il conto non sparisce', async () => {
  const f = freno()
  for (const giroDi of [1, 2]) for (const k of 'abcdefgh') await f.registra(k, { k, giroDi })
  assert.equal(f.righe.length, 4, 'tre combinazioni e una riga comune oltre il tetto')
  assert.deepEqual(f.righe[3], { k: 'd', giroDi: 1, oltreIlTetto: true })
  f.stato.adesso += 100
  await f.registra('z', { k: 'z' })
  assert.deepEqual(f.righe.slice(4), [{ k: 'a', giroDi: 1, ripetuti: 1, soloConto: true }, { k: 'z' }], 'la più vecchia esce col suo conto')
  assert.equal(await f.chiudi(), 0)
  assert.equal(f.totale(), 17)
  assert.deepEqual(f.righe.filter((e) => e.oltreIlTetto).map((e) => e.ripetuti), [undefined, 9])
})

test('EVB1-21 una scrittura non riuscita non perde il conto e il rifiuto dopo si scrive', async () => {
  const f = freno({ combinazioni: 1 })
  await f.registra('a', { k: 'a' })
  await f.registra('a', { k: 'a' })
  f.stato.adesso += 100
  f.stato.rotto = true
  await assert.rejects(f.registra('a', { k: 'a' }), /^Error: disco$/u)
  await assert.rejects(f.registra('b', { k: 'b' }), /^Error: disco$/u, 'anche facendo posto')
  assert.equal(await f.chiudi(), 2, 'dice quanti conti non ha scritto')
  f.stato.rotto = false
  await f.registra('b', { k: 'b' })
  assert.deepEqual(f.righe.at(-1), { k: 'b', ripetuti: 1 })
  assert.equal(await f.chiudi(), 0)
  assert.equal(f.totale(), 5)
  f.stato.adesso -= 5_000
  await f.registra('b', { k: 'b' })
  assert.equal(f.totale(), 6, 'un orologio tornato indietro non zittisce il registro')
  await f.registra('b', { k: 'b' })
  assert.equal(await f.chiudi({ attesaMassimaMs: 0 }), 1, 'senza tempo non scrive, e lo dice')
})

/* ---- secondo giro: il tempo massimo ---- */

function bancoATempo(tetti = {}, tabella) {
  const timer = new Set()
  const orologio = { setTimeout: (f, ms) => { const x = { f, ms, unref() { x.libero = true } }; timer.add(x); return x }, clearTimeout: (x) => { timer.delete(x) } }
  const aperte = []
  const prova = { argomenti: {}, campi: { id: ['id', 'testo'] }, leggi: (_f, _a, _s, segnale) => new Promise((ok, ko) => aperte.push({ segnale, ok: () => ok([{ id: 'a' }]), ko })) }
  const esecutore = creaEsecutoreLetture({ tabella: tabella ?? { prova }, tetti, orologio })
  const richiesta = (creazione, id, extra = {}) => esecutore.leggi({ idCreazione: creazione, fonti: {},
    esamina: () => ({ ok: true, impronta: 'i', permesso: 'p', capacita: 'prova', id, argomenti: {} }), ...extra })
  return { aperte, richiesta, timer, scade: () => { for (const x of [...timer]) { timer.delete(x); x.f() } } }
}
const NON_RIUSCITA = { ok: false, codice: 'LETTURA_NON_RIUSCITA' }
/** L'esito se c'è già, altrimenti «aspetta»: nessuna attesa vera. */
const subito = async (p) => { let r = 'aspetta'; p.then((x) => { r = x }); await giro(); return r }

test('EVB1-22 a 15 secondi la lettura cede il posto, il segnale arriva alla fonte e il risultato tardivo si butta', ENTRO, async () => {
  const b = bancoATempo()
  const attese = Array.from({ length: 4 }, (_, i) => b.richiesta('a', `l${i}`))
  const quinta = b.richiesta('a', 'l4')
  await giro()
  assert.equal(b.aperte.length, 4)
  assert.deepEqual([...b.timer].map((x) => [x.ms, x.libero]), Array(4).fill([15_000, true]), 'chi aspetta in coda non consuma il suo tempo; il timer non tiene vivo TALOS')
  assert.equal(b.aperte[0].segnale.aborted, false)
  const primo = [...b.timer][0]
  b.timer.delete(primo); primo.f()
  assert.equal(b.aperte[0].segnale.aborted, true)
  assert.deepEqual(await subito(attese[0]), NON_RIUSCITA)
  assert.equal(b.aperte.length, 5, 'il posto è della quinta')
  // La stessa chiave è rifiutata finché la fonte non finisce, poi torna a leggere da capo: mai il valore tardivo.
  assert.deepEqual(await subito(b.richiesta('a', 'l0')), NON_RIUSCITA)
  assert.equal(b.aperte.length, 5)
  b.aperte[0].ok()
  await giro()
  for (const x of b.aperte.slice(1)) x.ok()
  assert.ok((await Promise.all([...attese.slice(1), quinta])).every((r) => r.ok))
  const daCapo = b.richiesta('a', 'l0')
  assert.equal(await subito(daCapo), 'aspetta')
  assert.equal(b.aperte.length, 6)
  b.aperte[5].ok()
  assert.equal((await daCapo).ok, true)
  assert.equal(b.timer.size, 0, 'nessun timer dimenticato')
})

test('EVB1-23 una creazione che blocca tutto non ferma le altre; i suoi lavori abbandonati hanno un tetto e poi si liberano', ENTRO, async () => {
  const b = bancoATempo()
  const bloccate = Array.from({ length: 12 }, (_, i) => b.richiesta('a', `l${i}`))
  await giro()
  b.scade() // scadono una dopo l'altra: tre posti ripartono, alla quarta abbandonata chi è in coda è rifiutato e non aspetta per sempre
  assert.equal(b.aperte.length, 7)
  b.scade()
  assert.ok((await Promise.all(bloccate)).every((r) => r.codice === 'LETTURA_NON_RIUSCITA'))
  assert.equal(b.aperte.length, 7)
  assert.deepEqual(await subito(b.richiesta('a', 'nuova')), NON_RIUSCITA)
  const altre = Array.from({ length: 4 }, (_, i) => b.richiesta('b', `l${i}`))
  await giro()
  assert.equal(b.aperte.length, 11, 'le altre leggono')
  for (const x of b.aperte.slice(7)) x.ok()
  assert.ok((await Promise.all(altre)).every((r) => r.ok))
  for (const x of b.aperte.slice(0, 7)) x.ko(new Error('tardi')) // un errore tardivo non è un rifiuto senza gestore
  await giro()
  const nuova = b.richiesta('a', 'nuova')
  assert.equal(await subito(nuova), 'aspetta')
  assert.equal(b.aperte.length, 12)
  b.aperte[11].ok()
  assert.equal((await nuova).ok, true)
})

test('EVB1-24 mai più abbandonate del tetto, per creazione e in tutto; chi non ci sta tiene il posto finché la fonte finisce', ENTRO, async () => {
  const b = bancoATempo({ lettureAbbandonatePerCreazione: 2, lettureAbbandonateInTutto: 3 })
  const di = (c) => Array.from({ length: 4 }, (_, i) => b.richiesta(c, `l${i}`))
  const tutte = [...di('a'), ...di('b')]
  await giro()
  b.scade()
  assert.ok((await Promise.all(tutte)).every((r) => r.codice === 'LETTURA_NON_RIUSCITA'), 'la persona ha comunque la risposta')
  assert.deepEqual(await subito(b.richiesta('c', 'l0')), NON_RIUSCITA, 'tetto in tutto')
  b.aperte[4].ok() // finisce una di b: il suo posto fra le abbandonate lo prende un'altra di b, il tetto resta pieno
  await giro()
  assert.deepEqual(await subito(b.richiesta('c', 'l0')), NON_RIUSCITA)
  for (const x of b.aperte) x.ok()
  await giro()
  const dopo = [...di('a'), ...di('c')]
  await giro()
  assert.equal(b.aperte.length, 16, 'finite tutte, tutti i posti sono tornati')
  for (const x of b.aperte) x.ok()
  assert.ok((await Promise.all(dopo)).every((r) => r.ok))
})

test('EVB1-25 le automazioni si fermano davvero al segnale e una fonte tardiva non viene nemmeno ripulita', ENTRO, async () => {
  for (const [capacita, fonte, valore] of [['automations.status', 'automazioni', automazioni], ['tasks.list', 'attivita', null]]) {
    let sblocca, toccate = 0, ricevuto
    const lenta = new Promise((r) => { sblocca = r })
    const spia = { ok: true, attivita: [{ get titolo() { toccate += 1; return 'x' } }] }
    const b = bancoATempo({}, TABELLA_LETTURE)
    const p = b.richiesta('a', 'l0', { esamina: () => ({ ok: true, impronta: 'i', permesso: 'p', capacita, id: 'l0', argomenti: {} }),
      fonti: { [fonte]: (o) => { ricevuto = o?.segnale; return fonte === 'attivita' ? lenta : { elenca: () => lenta, giri: async () => { toccate += 1; return [] } } } } })
    await giro()
    b.scade()
    assert.deepEqual(await p, NON_RIUSCITA)
    assert.equal(ricevuto?.aborted, true, capacita)
    sblocca(valore ?? spia)
    await giro()
    assert.equal(toccate, 0, capacita)
  }
})

/* ---- secondo giro: chat interne, coda, creazione spenta ---- */

test('EVB1-26 le chat dei passi di un flusso non escono', async (t) => {
  const s = await scena(t)
  const sessioni = () => [{ nome: 'Mia', avviataAlle: ORA }, { nome: 'Passo', passoWorkflow: { id: 'p' }, avviataAlle: ORA }]
  assert.deepEqual((await s.chiedi('l4', {}, { fontiLetture: fonti({ sessioni }) })).dati.righe.map((r) => r.titolo), ['Mia'])
})

test('EVB1-27 trentadue in attesa per creazione e centoventotto in tutto, poi 429; chi si aggancia non conta', ENTRO, async () => {
  const b = bancoATempo()
  const TROPPE = { ok: false, codice: 'TROPPE_LETTURE' }
  const attese = Array.from({ length: 36 }, (_, i) => b.richiesta('a', `l${i}`))
  assert.deepEqual(await subito(b.richiesta('a', 'l36')), TROPPE)
  const agganciata = b.richiesta('a', 'l35')
  assert.equal(await subito(agganciata), 'aspetta')
  for (const c of 'bcd') attese.push(...Array.from({ length: 36 }, (_, i) => b.richiesta(c, `l${i}`)))
  assert.deepEqual(await subito(b.richiesta('e', 'l0')), TROPPE, 'centoventotto in tutto')
  assert.equal(b.aperte.length, 16)
  for (let i = 0; i < b.aperte.length; i += 1) { b.aperte[i].ok(); await giro() }
  assert.ok((await Promise.all([...attese, agganciata])).every((r) => r.ok))
  assert.equal(b.aperte.length, 144)
})

test('EVB1-28 una creazione con un posto libero legge anche se la coda delle altre è piena', ENTRO, async () => {
  const b = bancoATempo({ lettureInAttesaInTutto: 2 })
  for (let i = 0; i < 6; i += 1) b.richiesta('a', `l${i}`)
  assert.equal(await subito(b.richiesta('b', 'l0')), 'aspetta')
  assert.equal(b.aperte.length, 5)
  for (let i = 0; i < b.aperte.length; i += 1) { b.aperte[i].ok(); await giro() }
})

test('EVB1-29 creazione spenta e coda piena dicono la loro frase e non scrivono nel registro', async (t) => {
  const s = await scena(t)
  await s.servizio.spegni(ID)
  let prima = s.servizio.registro.leggi().righe.length
  const spenta = await s.chiedi('l0')
  rifiutata(spenta, 409, 'CREAZIONE_SPENTA')
  assert.equal(spenta.errore.message, 'This creation is off. Turn it on to refresh its data.')
  assert.equal(s.servizio.registro.leggi().righe.length, prima)

  const letture = Array.from({ length: 37 }, (_, i) => ({ id: `n${i}`, capacita: 'notes.list' }))
  const z = await scena(t, { capacita: letture })
  prima = z.servizio.registro.leggi().righe.length
  const sblocchi = []
  const extra = { fontiLetture: fonti({ note: () => new Promise((r) => sblocchi.push(() => r({ ok: true, note: [] }))) }) }
  const attese = letture.slice(0, 36).map((l) => z.chiedi(l.id, {}, extra))
  const troppa = await z.chiedi('n36', {}, extra)
  rifiutata(troppa, 429, 'TROPPE_LETTURE')
  assert.equal(troppa.errore.message, 'Too many refreshes are waiting. Try again in a moment.')
  // `ferma()` con letture in corso e in attesa: torna subito e non scrive righe.
  assert.deepEqual(await z.servizio.ferma({ attesaMassimaMs: 1_000 }), { scaduta: false, rimasti: 0, attesi: 0 })
  assert.equal(z.servizio.registro.leggi().righe.length, prima)
  for (let i = 0; i < 36; i += 1) { while (!sblocchi[i]) await giro(); sblocchi[i](); }
  assert.ok((await Promise.all(attese)).every((r) => r.stato === 200))
})

test('EVB1-30 creazione spenta, creazione archiviata o chat sparita mentre si legge: nessun dato e nessuna riga', async (t) => {
  const archivia = (s) => s.servizio.registro.aggiungi({ schema: 'talos.evoluzione.gestione.evento.v1', tipo: 'creazione.archiviata', idCreazione: ID })
  for (const [cambia, codice, stato] of [[(s) => s.servizio.spegni(ID), 'CREAZIONE_SPENTA', 409], [archivia, 'CREAZIONE_SPENTA', 409],
    [(s) => { s.viva.politica = null }, 'CHAT_ORIGINE_ASSENTE', 403]]) {
    const s = await scena(t)
    let lette = 0
    const extra = { fontiLetture: fonti({ note: async () => { lette += 1; await cambia(s); return registroSessioni.elencaNotePersonali() } }) }
    rifiutata(await s.chiedi('l1', {}, extra), stato, codice)
    assert.equal(lette, 1)
    assert.equal(rifiuti(s).length, 0)
  }
})

/* ---- secondo giro: i percorsi ---- */

const conCasa = (casa) => (t) => pulisci({ campi: { t: ['t', 'testo'] } }, [{ t }], formeDeiPercorsi(casa))[0].t

test('EVB1-31 la cartella personale vera non esce in nessuna scrittura', () => {
  const testo = conCasa('C:\\Users\\Mario Rossi')
  for (const scritto of ['C:\\Users\\Mario Rossi', 'c:\\users\\MARIO ROSSI', 'C:/Users/Mario Rossi', 'C:\\\\Users\\\\Mario Rossi', '/mnt/c/Users/Mario Rossi',
    '/c/Users/Mario Rossi', 'file:///C:/Users/Mario Rossi', 'file:///C:/Users/Mario%20Rossi', 'C%3A%5CUsers%5CMario%20Rossi', 'c%3a%2fusers%2fmario+rossi',
    'C:\u200B\\Users\\Mario\u2060 Rossi\uFEFF', '\\\\?\\C:\\Users\\Mario Rossi']) {
    assert.equal(testo(`apri ${scritto} ora`), 'apri [path] ora', scritto)
    assert.equal(testo(`apri ${scritto}`), 'apri [path]', scritto)
  }
  assert.equal(testo('C:\\Users\\Mario Rossi\\Il mio file.txt ora'), '[path] ora')
  assert.equal(testo('/mnt/c/Users/Mario Rossi/x.txt'), '[path]')
  assert.equal(testo('C%3A%5CUsers%5CMario%20Rossi%5Cx.txt ora'), '[path] ora')
  assert.equal(testo('Ciao Mario Rossi, gli Users sono due'), 'Ciao Mario Rossi, gli Users sono due', 'il nome da solo resta')
  const posix = conCasa('/home/niccolò')
  for (const scritto of ['/home/niccolò', '%2Fhome%2Fniccol%C3%B2', 'file:///home/niccol%C3%B2', '/home/niccolò/Il mio diario.md']) assert.equal(posix(`apri ${scritto} ora`), 'apri [path] ora', scritto)
  assert.equal(conCasa('/root')('vedi /root, poi /rooter'), 'vedi [path], poi /rooter')
  for (const casa of ['', '/', 'C:\\', undefined, 'casa']) assert.equal(conCasa(casa)('10/12 e C: resta'), '10/12 e C: resta', String(casa))
})

test('EVB1-32 percorsi con spazi, estensione, tilde, rete e caratteri invisibili; il testo dopo resta', () => {
  const testo = conCasa('C:\\Users\\Altra Persona')
  for (const [scritto, atteso] of [
    ['apri C:\\Users\\Mario\\Il mio contratto segreto.pdf ora', 'apri [path] ora'], ['C:\\Users\\Mario Rossi\\Il mio file.txt', '[path]'],
    ['\\\\nas\\Clienti Bianchi\\fatture 2026.xlsx, poi chiama', '[path], poi chiama'], ['\\\\?\\C:\\Users\\Mario Rossi\\a.txt', '[path]'],
    ['\\\\wsl.localhost\\Ubuntu\\home\\mario\\x', '[path]'], ['//nas/condivisa/mario/x', '[path]'], ['~/Documenti/mario.txt e poi', '[path] e poi'],
    ['~/Documenti Vecchi/Il mio diario.md fine', '[path] fine'], ['file:///C:/Users/Mario Rossi/x.txt fine', '[path] fine'], ['FILE://nas/x/y fine', '[path] fine'],
    ['percorsoC:\\Users\\Mario\\x', 'percorso[path]'], ['C:\u200B\\Users\\Mario\\x', '[path]'], ['C%3A%5CUsers%5CMario', '[path]'], ['C:\\\\Users\\\\Mario\\\\x', '[path]'],
    ['x=/home/mario/a', 'x=[path]'], ['/home/mario/Il mio diario.md fine', '[path] fine'], ['C:\\a\\b.txt e D:\\c\\d.txt fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario\\cartella e poi chiamare Anna. Alle 10.30 da example.com', '[path] e poi chiamare Anna. Alle 10.30 da example.com'],
    ['C:\\Users\\Mario\\cartella e poi scrivi ad anna@studio.cloud domani', '[path] e poi scrivi ad anna@studio.cloud domani'],
    ['C:\\Users\\Mario\\cartella\nriga due file.txt', '[path]\nriga due file.txt'], ['circa ~5 euro, a~/b', 'circa ~5 euro, a~/b'],
  ]) assert.equal(testo(scritto), atteso, scritto)
  assert.equal(testo('\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'), '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', 'U+200D tiene insieme le faccine')
  assert.doesNotMatch(testo(`chiave ${FINTA.slice(0, 5)}\u200B${FINTA.slice(5)}`), /a1b2c3d4/u, 'una chiave spezzata da un invisibile si oscura')
})

test('EVB1-33 la pulizia resta lineare su duecentomila caratteri', () => {
  const testo = conCasa('C:\\Users\\Mario Rossi')
  const lenti = []
  for (const pezzo of ['a/', '/a', '/', 'C:\\a ', '\\', 'parola ', '//a', '\\\\a\\b ', 'C:\\Users\\Mario ', '~/a ', '~', 'file://a ', 'a. ', 'C:\\a\\b.', '%5c', 'C%3A%5C', '/a b.', ' ', 'C:\\ ', '\\\\a\\ ', '.a']) {
    for (const davanti of ['', 'C:\\', '/a/', '\\\\a\\', '~/']) {
      const lungo = davanti + pezzo.repeat(Math.ceil(200_000 / pezzo.length))
      const da = performance.now()
      testo(lungo)
      const ms = performance.now() - da
      if (ms > 1_500) lenti.push(`${JSON.stringify(davanti + pezzo)} ${Math.round(ms)} ms`)
    }
  }
  assert.deepEqual(lenti, [])
})

/* ---- la porta HTTP vera ---- */

test('EVB1-14 http: le fonti arrivano dal server, dal telefono resta 403 «si aggiorna sul PC»', async (t) => {
  const s = await scena(t)
  const rispondi = s.api()
  const creazioni = { prefisso: '/api/v1/creazioni', accesoOra: () => true, operativeOra: () => true,
    rispondi: ({ percorso, corpo, ...porte }) => rispondi(percorso.slice('/api/v1/creazioni/'.length), corpo ?? undefined, porte) }
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, creazioni, gettoneFinestraPC: 'd'.repeat(64), automationStore: negozio,
    elencaCartelleProgetto: () => [{ id: 'casa', nome: 'Casa' }], sessionRegistry: { ...registroSessioni, politicaCreazione: () => s.viva.politica } })
  const server = createServer((req, res) => { if (req.headers['x-prova-dal-dispositivo']) req[ORIGINE_REMOTA] = { dispositivoId: 'tel' }; return handler(req, res) })
  await new Promise((r) => server.listen(0, '127.0.0.1', r)) // a fixed port may be taken by another program
  const casa = `http://127.0.0.1:${server.address().port}`
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r) }))
  const chiama = async (id, headers = {}, forma = 'letture') => {
    const r = await fetch(`${casa}/api/v1/creazioni/${ID}/${forma}`, { method: 'POST', body: JSON.stringify({ impronta: s.v.impronta, id }),
      headers: { 'content-type': 'application/json', origin: casa, ...headers } })
    return { stato: r.status, corpo: await r.json() }
  }
  for (const i of SETTE.keys()) {
    const r = await chiama(`l${i}`)
    assert.equal(r.stato, 200, SETTE[i])
    assert.ok(r.corpo.data.righe.length > 0, SETTE[i])
  }
  const remoto = await chiama('l0', { 'x-prova-dal-dispositivo': '1' })
  assert.equal(remoto.stato, 403)
  assert.equal(remoto.corpo.error.code, 'LETTURA_SOLO_SUL_PC')
  assert.equal(remoto.corpo.error.message, 'This creation is refreshed on the PC.')
  assert.equal((await chiama('l0', { 'x-prova-dal-dispositivo': '1' }, 'azioni')).corpo.error.code, 'REMOTE_ORIGIN_FORBIDDEN', 'le altre rotte restano come prima')
  const altroSito = await chiama('l0', { origin: 'https://altro.example' })
  assert.equal(altroSito.stato, 403)
  s.viva.politica = null
  const senzaChat = await chiama('l0')
  assert.equal(senzaChat.stato, 403)
  assert.equal(senzaChat.corpo.error.code, 'CHAT_ORIGINE_ASSENTE')
  assert.match(senzaChat.corpo.error.message, /turn it on again/u)
})
