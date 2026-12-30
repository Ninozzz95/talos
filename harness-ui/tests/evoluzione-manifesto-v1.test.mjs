// EV-V1: the v1 manifest is the saved record (judge 16/12 09:15 and 09:32).
// A save without `schema` is refused fail-closed; every field the product keeps is declared in v1; an
// undeclared field is refused; an old record stays visible, exportable and deletable but can never be
// activated, run or retried: those three roads answer 409 CREAZIONE_VECCHIA.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { creaAttrezzoCreazioni } from '../src/evoluzione/attrezzo.mjs'
import * as schema from '../src/evoluzione/schema.mjs'
import { improntaDelManifesto, impronta } from '../src/evoluzione/impronte.mjs'
import { improntaPolitica } from '../src/evoluzione/contratto-gestione.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { manifestoV1 } from './aiuto/manifesto-v1.mjs'
import { preparaRiprova, selezionaBuona } from '../src/evoluzione/versioni.mjs'
import { creaMagazzino } from '../src/evoluzione/magazzino.mjs'
import { spawn } from 'node:child_process'

const VECCHIA_EN = 'This creation comes from an older version: make it again.'
const doc = { createSurface: { components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } }

function magazzino(t) {
  const c = mkdtempSync(join(tmpdir(), 'talos-ev-v1-'))
  t.after(() => rimuoviCartellaDiProva(c))
  return creaServizioCreazioni({ cartellaDati: c }).magazzino
}
const storia = (m, id) => join(m.cartella, 'creazioni', id, 'storia.jsonl')

test('EV-V1-01 a record without schema is refused fail-closed with the clear message, and nothing is written', async (t) => {
  const m = magazzino(t)
  const id = 'crz_vecchia01'
  for (const manifesto of [{ id }, { id, intento: 'x', capacita: { fa: [] } }, { gradino: 'L0' }]) {
    await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto, documento: doc }),
      e => e.code === 'creazioneVecchia' && e.message === VECCHIA_EN)
  }
  assert.equal(existsSync(storia(m, id)), false)
  assert.equal(typeof schema.separaIlRecord, 'function')
  assert.equal(schema.separaIlRecord({ id, versione: 1 }).codice, 'creazioneVecchia')
})

test('EV-V1-02 the saved record is a valid v1 manifest with the precedente chain and its own impronta', async (t) => {
  const m = magazzino(t)
  const id = 'crz_catena01'
  const a = await m.aggiungiVersione(id, { manifesto: manifestoV1({ intento: 'Uno' }), documento: doc })
  const b = await m.aggiungiVersione(id, { manifesto: manifestoV1({ intento: 'Due', precedente: 'sha256:' + '0'.repeat(64) }), documento: doc })
  const [r1, r2] = [m.prendiJson(a.impronta), m.prendiJson(b.impronta)]
  for (const [r, v] of [[r1, 1], [r2, 2]]) {
    const s = schema.separaIlRecord(r)
    assert.equal(s.ok, true, JSON.stringify(s))
    assert.equal(schema.validaManifesto(s.manifesto).ok, true)
    assert.equal(s.manifesto.schema, schema.SCHEMA_DEL_MANIFESTO)
    assert.equal(s.manifesto.versione, v)
    assert.equal(s.manifesto.impronte.manifesto, improntaDelManifesto(s.manifesto))
    assert.deepEqual(s.richiesta, { sessionId: 'mia', messageId: 'giro1' })
    assert.equal(r.improntaDocumento, a.documento)
  }
  assert.equal(r1.precedente, null)
  assert.equal(r2.precedente, a.impronta, 'the store sets precedente, the caller cannot')
  const letta = m.ispezionaVersione(id, 2)
  assert.equal(letta.ok, true)
  assert.equal(letta.vecchia, undefined)
})

test('EV-V1-03 a real submit saves a v1 record that passes the v1 schema', async (t) => {
  const c = mkdtempSync(join(tmpdir(), 'talos-ev-v1-dati-'))
  t.after(() => rimuoviCartellaDiProva(c))
  const servizio = creaServizioCreazioni({ cartellaDati: c })
  const fn = creaAttrezzoCreazioni({ servizio })
  const contesto = { toolCallId: 't1', sessionId: 's1', livelloAccesso: 'accesso-pieno', origineDelMessaggio: () => null,
    messaggioDelGiro: () => 'm-persona', chiediApprovazione: () => new Promise(() => {}) }
  const SORGENTE = 'root = Pagina("Rilasci", [t])\nt = Tabella("t1", "Rilasci", [{id: "nome", titolo: "Nome", tipo: "testo"}], [["web"]])\n'
  const p = await fn({ action: 'propose', intento: 'a page of numbers', gradino: 'L0', posti: [{ tipo: 'pagina' }],
    capacita: { legge: [], fa: [], rete: [] }, criteri: ['shows the count'] }, contesto)
  assert.equal(p.ok, true, p.testo)
  const id = /crz_[0-9A-Za-z]+/u.exec(p.testo)[0]
  assert.equal((await fn({ action: 'write', id, source: SORGENTE }, contesto)).ok, true)
  const inviata = await fn({ action: 'submit', id }, contesto)
  assert.equal(inviata.ok, true, inviata.testo)
  const letta = servizio.magazzino.ispezionaVersione(id, 1)
  assert.equal(letta.ok, true)
  assert.equal(letta.vecchia, undefined)
  const s = schema.separaIlRecord(letta.manifesto)
  assert.equal(s.ok, true, JSON.stringify(s))
  assert.equal(s.manifesto.origine.tipo, 'fatta-qui')
  assert.deepEqual(s.richiesta, { sessionId: 's1', messageId: 'm-persona' })
  assert.equal(s.manifesto.sorgente, SORGENTE)
  assert.deepEqual(s.manifesto.criteri, ['shows the count'])
})

test('EV-V1-04 an undeclared field, a wrong declared field and a richiesta that disagrees are refused; nothing is written', async (t) => {
  const m = magazzino(t)
  const id = 'crz_estraneo1'
  const casi = [
    [manifestoV1({ pippo: 1 }), 'pippo'],
    [manifestoV1({ intento: 5 }), 'intento'],
    [manifestoV1({ letture: [{ id: 'x', capacita: 'notes.list', argomenti: {}, aggiornaOgni: null, segreto: 1 }] }), 'letture[0].segreto'],
    [manifestoV1({ riprovaDi: { versione: 0, impronta: 'x' } }), 'riprovaDi'],
    [{ ...manifestoV1(), richiesta: { sessionId: 'altra', messageId: 'giro1' } }, 'richiesta'],
  ]
  for (const [manifesto, percorso] of casi) {
    await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto, documento: doc }),
      e => e.code === 'manifestoNonValido' && e.message.includes(percorso), percorso)
  }
  assert.equal(existsSync(storia(m, id)), false)
  assert.equal(schema.separaIlRecord({ ...manifestoV1(), id, versione: 1, precedente: null,
    impronte: { manifesto: 'sha256:' + '0'.repeat(64) }, pippo: 1 }).codice, 'campoFuoriSchema')
})

test('EV-V1-05 an old record is listed, read and deleted, but activate, run and retry answer 409 CREAZIONE_VECCHIA', async (t) => {
  const id = 'crz_vecchia02'
  const b = await seminaGestione(t, { vuota: true })
  const { servizio, politicaOra } = b
  const api = b.api()
  const m = servizio.magazzino
  const v = await b.aggiungi(id, {}, false)
  const vecchio = { id, versione: 1, improntaDocumento: v.documento, richiesta: { sessionId: 'mia', messageId: 'giro1' },
    intento: 'Prova', posti: [{ tipo: 'pagina' }], capacita: { legge: [], fa: [{ id: 'vai', capacita: 'notes.create' }], rete: [] } }
  const imp = await m.mettiJson(vecchio)
  writeFileSync(storia(m, id), readFileSync(storia(m, id), 'utf8').replace(v.impronta, imp))

  // activate
  const attiva = await servizio.submit({ idCreazione: id, versione: 1, politicaOra, chiediApprovazioneFn: async () => true })
  assert.deepEqual(attiva, { ok: false, codice: 'CREAZIONE_VECCHIA' })
  assert.equal(servizio.statoDi(id) === 'ACCESA', false)

  // an older TALOS activated it: the activation stays in the history
  const c = servizio.gestione.fotografia(id)
  const ver = c.versioneDi(1)
  const transizione = impronta({ precedente: c.foto.ultima, idCreazione: id, versione: 1, impronta: ver.impronta, origine: 'carta' })
  await m.segnaAttiva(id, 1, { origine: 'carta', transizione })
  await servizio.gestione.scrivi(c, 'attivata', ver, { origine: 'carta', transizione, improntaPolitica: improntaPolitica(vecchio, politicaOra()) })

  // run: the document and the actions
  const documento = await api(id + '/versioni/1/documento')
  assert.equal(documento.stato, 409, JSON.stringify(documento))
  assert.equal(documento.errore.code, 'CREAZIONE_VECCHIA')
  const azione = await api(id + '/azioni', { impronta: imp, azione: 'vai' })
  assert.equal(azione.stato, 409, JSON.stringify(azione))
  assert.equal(azione.errore.code, 'CREAZIONE_VECCHIA')

  // retry
  const dettaglio = (await api(id + '/gestione')).dati.creazione
  const corpo = { versione: dettaglio.versione, impronta: dettaglio.impronta, revisione: dettaglio.revisione,
    guasta: { versione: 1, impronta: imp } }
  const riprova = await api(id + '/gestione/riprova', corpo)
  assert.equal(riprova.stato, 409, JSON.stringify(riprova))
  assert.equal(riprova.errore.code, 'CREAZIONE_VECCHIA')
  assert.equal(m.puntatori(id).versioni.length, 1, 'no new version was written')

  // run from the manage panel (use, preferences): the same 409
  const uso = await api(id + '/gestione/uso', { versione: dettaglio.versione, impronta: dettaglio.impronta, aperturaId: 'a1', esito: 'completa' })
  assert.equal(uso.stato, 409, JSON.stringify(uso))
  assert.equal(uso.errore.code, 'CREAZIONE_VECCHIA')
  const pref = await api(id + '/gestione/preferenze', { versione: dettaglio.versione, impronta: dettaglio.impronta, revisione: dettaglio.revisione, modifiche: { mostraHome: false } })
  assert.equal(pref.stato, 409, JSON.stringify(pref))
  assert.equal(pref.errore.code, 'CREAZIONE_VECCHIA')

  // list and read
  const elenco = await api('')
  assert.equal(elenco.stato, 200)
  assert.ok(JSON.stringify(elenco.dati).includes(id))
  assert.equal(dettaglio.id, id)
  assert.equal(m.ispezionaVersione(id, 1).ok, true)
  assert.equal(m.ispezionaVersione(id, 1).vecchia, true)
  assert.deepEqual(m.prendiJson(imp), vecchio, 'the raw record can be exported as it is')

  // delete
  const archivia = await api(id + '/gestione/archivia', { versione: dettaglio.versione, impronta: dettaglio.impronta, revisione: dettaglio.revisione })
  assert.equal(archivia.stato, 200, JSON.stringify(archivia))
  const archiviata = archivia.dati.creazione
  const elimina = await api(id + '/gestione/elimina-per-sempre',
    { versione: archiviata.versione, impronta: archiviata.impronta, revisione: archiviata.revisione },
    { richiediRipresaCreazione: () => ({ ok: true, risposta: Promise.resolve(true) }) })
  assert.equal(elimina.stato, 202, JSON.stringify(elimina))
  for (const fine = Date.now() + 10_000; Date.now() < fine && existsSync(storia(m, id));) await new Promise(r => setTimeout(r, 5))
  assert.equal(existsSync(storia(m, id)), false)
})

test('EV-V1-06 a document whose surface names another creation is refused at save; nothing is written', async (t) => {
  const m = magazzino(t)
  const id = 'crz_mia00001'
  const ALTRUI_EN = 'This surface belongs to another creation: it cannot be saved here.'
  const pagina = (surfaceId) => ({ createSurface: { surfaceId, components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } })
  const oggetti = () => existsSync(join(m.cartella, 'oggetti')) ? readdirSync(join(m.cartella, 'oggetti')).length : 0
  // The principale document names another creation.
  const altrui = pagina('crz_altrui01.principale.1.pagina.1')
  await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: manifestoV1({}, altrui), documento: altrui }),
    e => e.code === 'superficieDiUnAltraCreazione' && e.message === ALTRUI_EN)
  assert.equal(oggetti(), 0, 'no object written')
  assert.equal(existsSync(storia(m, id)), false)
  // A secondary surface whose stored document names another creation.
  const secondaria = await m.mettiJson(pagina('crz_altrui01.riepilogo.1.home.1'))
  const prima = oggetti()
  const mio = pagina(id + '.principale.1.pagina.1')
  const conSeconda = manifestoV1({ posti: [{ tipo: 'home', superficie: 'riepilogo' }],
    superfici: [{ id: 'riepilogo', documento: secondaria }] }, mio)
  conSeconda.superfici.unshift(manifestoV1({}, mio).superfici[0])
  await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: conSeconda, documento: mio }),
    e => e.code === 'superficieDiUnAltraCreazione' && e.message === ALTRUI_EN)
  assert.equal(oggetti(), prima, 'no object written')
  assert.equal(existsSync(storia(m, id)), false)
  // Its own surfaces still save and read.
  const propria = await m.mettiJson(pagina(id + '.riepilogo.1.home.1'))
  const buona = manifestoV1({ posti: [{ tipo: 'home', superficie: 'riepilogo' }],
    superfici: [{ id: 'riepilogo', documento: propria }] }, mio)
  buona.superfici.unshift(manifestoV1({}, mio).superfici[0])
  const v = await m.aggiungiVersione(id, { manifesto: buona, documento: mio })
  assert.equal(v.versione, 1)
  assert.equal(m.ispezionaVersione(id, 1).ok, true)
  // The same refusal in Italian, next to the other v1 refusals.
  const testi = readFileSync(new URL('../frontend/src/i18n/testi/evoluzione.js', import.meta.url), 'utf8')
  assert.ok(testi.includes(`'versions.foreign': "Questa superficie appartiene a un'altra creazione: qui non si può salvare."`))
  assert.ok(testi.includes(`'versions.foreign': "${ALTRUI_EN}"`))
})

// An old record (no v1) saved and activated by an older TALOS, as in EV-V1-05. Returns its address.
async function vecchiaAccesa(b, id) {
  const { servizio, politicaOra } = b
  const m = servizio.magazzino
  const v = await b.aggiungi(id, {}, false)
  const vecchio = { id, versione: 1, improntaDocumento: v.documento, richiesta: { sessionId: 'mia', messageId: 'giro1' },
    intento: 'Prova', posti: [{ tipo: 'pagina' }], capacita: { legge: [], fa: [{ id: 'vai', capacita: 'notes.create' }], rete: [] } }
  const imp = await m.mettiJson(vecchio)
  writeFileSync(storia(m, id), readFileSync(storia(m, id), 'utf8').replace(v.impronta, imp))
  const c = servizio.gestione.fotografia(id)
  const ver = c.versioneDi(1)
  const transizione = impronta({ precedente: c.foto.ultima, idCreazione: id, versione: 1, impronta: ver.impronta, origine: 'carta' })
  await m.segnaAttiva(id, 1, { origine: 'carta', transizione })
  await servizio.gestione.scrivi(c, 'attivata', ver, { origine: 'carta', transizione, improntaPolitica: improntaPolitica(vecchio, politicaOra()) })
  return imp
}
const pagina = (surfaceId, titolo = 'Prova') => ({ createSurface: { surfaceId, components: [{ id: 'root', component: 'Pagina', titolo }] } })
const contaOggetti = (m) => existsSync(join(m.cartella, 'oggetti')) ? readdirSync(join(m.cartella, 'oggetti')).filter(n => n.startsWith('sha256-')).length : 0
const NON_VALIDA_EN = 'A surface or place of this creation is missing or not valid: it cannot be saved.'
const TROPPO_GRANDE_EN = 'This creation is too large to save (over 1 MiB without its source): make it smaller.'

test('EV-V1-07 ATT-06: A cannot plant a document named after B, and B never shows it as its own surface', async (t) => {
  const b = await seminaGestione(t, { vuota: true })
  const m = b.servizio.magazzino
  const api = b.api()
  const idA = 'crz_attaccoA1', idB = 'crz_vittimaB01'
  const daA = pagina(idB + '.altra.1.pagina.1', 'SCRITTO DA A')
  let erroreA = null
  try { await b.aggiungi(idA, {}, false, daA) } catch (e) { erroreA = e }
  const mio = pagina(idB + '.principale.1.pagina.1', 'Mia')
  let erroreB = null
  try {
    await b.aggiungi(idB, { posti: [{ tipo: 'pagina' }, { tipo: 'home', superficie: 'altra' }],
      superfici: [manifestoV1({}, mio).superfici[0], { id: 'altra', documento: impronta(daA) }] }, true, mio)
  } catch (e) { erroreB = e }
  if (!erroreB) {
    const r = await api(idB + '/versioni/1/documento')
    assert.equal(r.stato === 200 && JSON.stringify(r.dati).includes('SCRITTO DA A'), false, 'B shows the content written by A')
  }
  assert.equal(erroreA?.code, 'superficieDiUnAltraCreazione')
  assert.equal(existsSync(storia(m, idA)), false)
  assert.equal(erroreB?.code, 'superficieNonValida')
  assert.equal(erroreB.message, NON_VALIDA_EN)
  assert.equal(existsSync(storia(m, idB)), false)
})

test('EV-V1-08 invalid places and missing or broken secondary surfaces are refused at save; nothing is written', async (t) => {
  const m = magazzino(t)
  const id = 'crz_posti0001'
  const mio = pagina(id + '.principale.1.pagina.1')
  const con = (campi) => {
    const x = manifestoV1(campi, mio)
    if (campi.superfici) x.superfici.unshift(manifestoV1({}, mio).superfici[0])
    return x
  }
  const seconda = (documento) => ({ posti: [{ tipo: 'home', superficie: 'altra' }], superfici: [{ id: 'altra', documento }] })
  const casi = [
    ['surface that does not exist', { posti: [{ tipo: 'home', superficie: 'manca' }] }],
    ['opens constructor', { posti: [{ tipo: 'home', apre: { superficie: 'constructor' } }] }],
    ['place of another creation', { posti: [{ tipo: 'voce', luogo: 'creazione:crz_altra0001/principale' }] }],
    ['place __proto__', { posti: [{ tipo: 'voce', luogo: `creazione:${id}/__proto__` }] }],
    ['missing secondary', seconda('sha256:' + '1'.repeat(64))],
    ['secondary that is not JSON', seconda(await m.metti('{ non json'))],
    ['secondary of another version', seconda(await m.mettiJson(pagina(id + '.altra.2.home.1')))],
  ]
  const prima = contaOggetti(m)
  for (const [nome, campi] of casi) {
    await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: con(campi), documento: mio }),
      e => e.code === 'superficieNonValida' && e.message === NON_VALIDA_EN, nome)
    assert.equal(contaOggetti(m), prima, nome + ': no object written')
  }
  assert.equal(existsSync(storia(m, id)), false)
  // Its own places and secondaries still save and read.
  const buona = await m.aggiungiVersione(id, { manifesto: con({ posti: [{ tipo: 'voce', luogo: `creazione:${id}/altra` }],
    superfici: [{ id: 'altra', documento: await m.mettiJson(pagina(id + '.altra.1.home.1')) }] }), documento: mio })
  assert.equal(buona.versione, 1)
  assert.equal(m.ispezionaVersione(id, 1).ok, true)
  const testi = readFileSync(new URL('../frontend/src/i18n/testi/evoluzione.js', import.meta.url), 'utf8')
  assert.ok(testi.includes(`'versions.invalid': "Una superficie o un posto di questa creazione manca o non è valido: non si può salvare."`))
  assert.ok(testi.includes(`'versions.invalid': "${NON_VALIDA_EN}"`))
})

test('EV-V1-09 a record over 1 MiB without its source is refused at save with the clear message; at the cap it saves', async (t) => {
  const m = magazzino(t)
  const MiB = 1024 ** 2
  const lettura = (i, argomenti = {}) => ({ id: 'l' + i, capacita: 'notes.list', argomenti, aggiornaOgni: null })
  const casi = [
    ['criteri 6000 x 4096', { criteri: Array.from({ length: 6000 }, () => 'a'.repeat(4096)) }],
    ['letture 100000', { letture: Array.from({ length: 100000 }, (_, i) => lettura(i)) }],
    ['argomenti 30 MiB', { letture: [lettura(0, { testo: 'a'.repeat(30 * MiB) })] }],
  ]
  for (const [nome, campi] of casi) {
    const id = 'crz_grande001'
    await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: manifestoV1(campi, doc), documento: doc }),
      e => (e.code === 'creazioneTroppoGrande' && e.message === TROPPO_GRANDE_EN) || assert.fail(nome + ' ' + e.code + ' ' + e.message), nome)
    assert.equal(existsSync(storia(m, id)), false, nome)
  }
  // The cap is exact: a record of exactly 1 MiB (without the source) saves, one byte more is refused.
  const sonda = await m.aggiungiVersione('crz_misura01', { manifesto: manifestoV1({ criteri: ['a'] }, doc), documento: doc })
  const { sorgente: _s, ...senza } = m.prendiJson(sonda.impronta)
  const base = Buffer.byteLength(JSON.stringify(senza)) - '["a"]'.length
  const criteri = (byte) => {
    const lista = []
    let resto = byte - base - 2
    while (resto > 4096 + 3) { lista.push('a'.repeat(4096)); resto -= 4096 + 3 }
    lista.push('a'.repeat(resto - 2))
    return lista
  }
  const esatto = await m.aggiungiVersione('crz_esatto01', { manifesto: manifestoV1({ criteri: criteri(MiB) }, doc), documento: doc })
  const { sorgente: _t, ...letto } = m.prendiJson(esatto.impronta)
  assert.equal(Buffer.byteLength(JSON.stringify(letto)), MiB)
  await assert.rejects(async () => await m.aggiungiVersione('crz_oltre001', { manifesto: manifestoV1({ criteri: criteri(MiB + 1) }, doc), documento: doc }),
    e => e.code === 'creazioneTroppoGrande')
  // The source does not count: 2 MiB of source with a small record still saves.
  const conSorgente = await m.aggiungiVersione('crz_sorgente1', { manifesto: manifestoV1({ sorgente: 'a'.repeat(2 * MiB) }, doc), documento: doc })
  assert.equal(m.prendiJson(conSorgente.impronta).sorgente.length, 2 * MiB)
  const testi = readFileSync(new URL('../frontend/src/i18n/testi/evoluzione.js', import.meta.url), 'utf8')
  assert.ok(testi.includes(`'versions.tooLarge': "Questa creazione è troppo grande per essere salvata (oltre 1 MiB senza il sorgente): rendila più piccola."`))
  assert.ok(testi.includes(`'versions.tooLarge': "${TROPPO_GRANDE_EN}"`))
})

test('EV-V1-10 with v1 old and v2 new active the card offers no way back to v1, and a retry of the old v1 answers 409', async (t) => {
  const id = 'crz_ritorno01'
  const b = await seminaGestione(t, { vuota: true })
  const { servizio } = b
  const imp = await vecchiaAccesa(b, id)
  await b.aggiungi(id, {}, true)
  assert.equal(servizio.magazzino.puntatori(id).attiva, 2)
  assert.equal(servizio.scheda(id).ripristino, undefined, JSON.stringify(servizio.scheda(id).ripristino))
  const api = b.api()
  const d = (await api(id + '/gestione')).dati.creazione
  const riprova = await api(id + '/gestione/riprova', { versione: d.versione, impronta: d.impronta, revisione: d.revisione,
    guasta: { versione: 1, impronta: imp } })
  assert.equal(riprova.stato, 409, JSON.stringify(riprova))
  assert.equal(riprova.errore.code, 'CREAZIONE_VECCHIA')
  // An old broken version is refused as old before anything else, even when the caller's fingerprint is stale.
  const vecchiaStantia = await api(id + '/gestione/riprova', { versione: d.versione, impronta: d.impronta, revisione: d.revisione,
    guasta: { versione: 1, impronta: imp.slice(0, -1) + (imp.endsWith('0') ? '1' : '0') } })
  assert.equal(vecchiaStantia.stato, 409, JSON.stringify(vecchiaStantia))
  assert.equal(vecchiaStantia.errore.code, 'CREAZIONE_VECCHIA')
})

test('EV-V1-11 an old creation that was switched off cannot be switched on again: no offer, and riaccendi answers 409', async (t) => {
  const id = 'crz_spenta001'
  const b = await seminaGestione(t, { vuota: true })
  const { servizio } = b
  const api = b.api()
  await vecchiaAccesa(b, id)
  await servizio.spegni(id)
  const d = (await api(id + '/gestione')).dati.creazione
  assert.equal(d.statoVisibile, 'SPENTA')
  assert.equal(d.puoRiaccendere, false)
  const r = await api(id + '/gestione/riaccendi', { versione: d.versione, impronta: d.impronta, revisione: d.revisione })
  assert.equal(r.stato, 409, JSON.stringify(r))
  assert.equal(r.errore.code, 'CREAZIONE_VECCHIA')
})

test('EV-V1-12 a record on disk with a repeated key is read as broken, never accepted with the last key', async (t) => {
  const m = magazzino(t)
  const id = 'crz_doppie01'
  const v = await m.aggiungiVersione(id, { manifesto: manifestoV1({}, doc), documento: doc })
  const testo = m.prendi(v.impronta).toString('utf8')
  assert.ok(testo.includes('"gradino":"L0"'))
  const righe = readFileSync(storia(m, id), 'utf8')
  for (const doppio of [testo.replace('{', () => '{"gradino":"L9",'), testo.replace('{', () => '{"gra\\u0064ino":"L9",')]) {
    assert.deepEqual(JSON.parse(doppio), JSON.parse(testo), 'the last key wins: the parse alone cannot see it')
    writeFileSync(storia(m, id), righe.replace(v.impronta, await m.metti(doppio)))
    const letta = m.ispezionaVersione(id, 1)
    assert.equal(letta.ok, false)
    assert.equal(letta.codice, 'oggettoNonValido')
  }
  writeFileSync(storia(m, id), righe)
  assert.equal(m.ispezionaVersione(id, 1).ok, true, 'the same key in different objects is fine')
})

test('EV-V1-13 a wrong schema is named first; an old version is never the good one nor retried', async () => {
  const { richiesta: _r, ...v1 } = manifestoV1()
  const valido = { ...v1, id: 'crz_k05abcd', versione: 1, precedente: null, impronte: { manifesto: 'sha256:' + '0'.repeat(64) } }
  assert.equal(schema.validaManifesto(valido).ok, true, JSON.stringify(schema.validaManifesto(valido)))
  const sbagliato = schema.validaManifesto({ ...valido, schema: 'talos.altro.v9', pippo: 1 })
  assert.deepEqual([sbagliato.codice, sbagliato.percorso], ['valoreNonValido', 'schema'])
  const letture = { 1: { ok: true, vecchia: true, documento: doc, manifesto: {} }, 2: { ok: true, documento: doc, manifesto: {} } }
  const scelta = (vecchia) => selezionaBuona({ id: 'crz_k13abcd', versione: 2, prima: { attiva: 2, quarantena: [] },
    voci: [{ tipo: 'buona', versione: 1 }], righe: undefined, leggi: (_, n) => n === 1 ? { ...letture[1], vecchia } : letture[n] })
  assert.equal(scelta(true), null)
  assert.deepEqual(scelta(false), { versione: 1 })
  const c = { versioneDi: () => ({ impronta: 'sha256:x', letta: { ok: true, vecchia: true } }) }
  await assert.rejects(async () => await preparaRiprova({ c, guasta: { versione: 1, impronta: 'sha256:x' } }), e => e.code === 'CREAZIONE_VECCHIA')
})

test('EV-V1-14 the model tool answers the two new save refusals with a clear REFUSED, never a thrown error', async (t) => {
  const c = mkdtempSync(join(tmpdir(), 'talos-ev-v1-dati-'))
  t.after(() => rimuoviCartellaDiProva(c))
  const servizio = creaServizioCreazioni({ cartellaDati: c })
  let rifiuto = null
  const magazzino = { ...servizio.magazzino, aggiungiVersione: async (...a) => { if (rifiuto) throw rifiuto; return await servizio.magazzino.aggiungiVersione(...a) } }
  const fn = creaAttrezzoCreazioni({ servizio: { ...servizio, magazzino } })
  const contesto = { toolCallId: 't1', sessionId: 's1', livelloAccesso: 'accesso-pieno', origineDelMessaggio: () => null,
    messaggioDelGiro: () => 'm-persona', chiediApprovazione: () => new Promise(() => {}) }
  const SORGENTE = 'root = Pagina("Rilasci", [t])\nt = Tabella("t1", "Rilasci", [{id: "nome", titolo: "Nome", tipo: "testo"}], [["web"]])\n'
  for (const [code, message] of [['superficieNonValida', NON_VALIDA_EN], ['creazioneTroppoGrande', TROPPO_GRANDE_EN]]) {
    const p = await fn({ action: 'propose', intento: 'a page of numbers', gradino: 'L0', posti: [{ tipo: 'pagina' }],
      capacita: { legge: [], fa: [], rete: [] }, criteri: ['shows the count'] }, contesto)
    const id = /crz_[0-9A-Za-z]+/u.exec(p.testo)[0]
    assert.equal((await fn({ action: 'write', id, source: SORGENTE }, contesto)).ok, true)
    rifiuto = Object.assign(new Error(message), { code })
    const inviata = await fn({ action: 'submit', id }, contesto)
    rifiuto = null
    assert.equal(inviata.ok, false, code)
    assert.ok(inviata.testo.includes(`The creation could not be saved: ${message}`), inviata.testo)
  }
})

test('EV-V1-15 a repeated key hidden by spaces, a line break or an escaped quote is still read as broken; look-alikes are fine', async (t) => {
  const m = magazzino(t)
  const id = 'crz_doppie02'
  const v = await m.aggiungiVersione(id, { manifesto: manifestoV1({ letture: [{ id: 'l0', capacita: 'notes.list', argomenti: { k: { a: 1 } }, aggiornaOgni: null }] }, doc), documento: doc })
  const testo = m.prendi(v.impronta).toString('utf8')
  const righe = readFileSync(storia(m, id), 'utf8')
  assert.ok(testo.includes('{"k":{"a":1}}'), testo.slice(0, 200))
  const varianti = [
    ['nested', '{"k":{"a":1,"a":2}}', false],
    ['nested, escaped', '{"k":{"a":1,"\\u0061":2}}', false],
    ['spaces and a line break before the colon', '{"k":{"a":1}, "k" \n : 3}', false],
    ['a tab and a carriage return before the colon', '{"k":{"a":1},"k"\t\r:3}', false],
    ['__proto__ twice', '{"k":{"a":1},"__proto__":1,"__proto__":2}', false],
    ['escaped quotes in the key', '{"k\\"":1,"k\\u0022":2}', false],
    ['the same name in sibling objects (fine)', '{"k":{"a":1},"j":{"a":1}}', true],
    ['a value holding :" (fine)', '{"k":"a\\":","a":"k"}', true],
    ['a key with an escaped quote, then a different key (fine)', '{"k\\"":1,"k":2}', true],
    ['NFC and NFD are different keys (fine)', '{"\u00e9":1,"e\u0301":2}', true],
  ]
  for (const [nome, sostituto, lecito] of varianti) {
    const doppio = testo.replace('{"k":{"a":1}}', () => sostituto)
    JSON.parse(doppio)
    { const nuova = await m.metti(doppio); writeFileSync(storia(m, id), righe.replace(v.impronta, () => nuova)) }
    const letta = m.ispezionaVersione(id, 1)
    if (lecito) assert.notEqual(letta.codice, 'oggettoNonValido', nome)
    else assert.equal(letta.codice, 'oggettoNonValido', nome)
  }
  writeFileSync(storia(m, id), righe)
})

test('EV-V1-16 no way back to an old v1: a version swapped for an old record while the card is open is never activated', async (t) => {
  const id = 'crz_scambio01'
  const b = await seminaGestione(t, { vuota: true })
  const { servizio, politicaOra } = b
  const m = servizio.magazzino
  const v = await b.aggiungi(id, {}, false)
  const vecchio = { id, versione: 1, improntaDocumento: v.documento, richiesta: { sessionId: 'mia', messageId: 'giro1' },
    intento: 'Prova', posti: [{ tipo: 'pagina' }], capacita: { legge: [], fa: [{ id: 'vai', capacita: 'notes.create' }], rete: [] } }
  const imp = await m.mettiJson(vecchio)
  const esito = await servizio.submit({ idCreazione: id, versione: 1, politicaOra, chiediApprovazioneFn: async () => {
    writeFileSync(storia(m, id), readFileSync(storia(m, id), 'utf8').replace(v.impronta, () => imp))
    return true
  } })
  assert.deepEqual(esito, { ok: false, codice: 'VERSIONE_NON_VALIDA' })
  assert.equal(m.puntatori(id).attiva, null)
  assert.equal(m.ispezionaVersione(id, 1).vecchia, true)
  let chiesta = false
  const ancora = await servizio.submit({ idCreazione: id, versione: 1, politicaOra, chiediApprovazioneFn: async () => { chiesta = true; return true } })
  assert.equal(ancora.ok, false)
  assert.ok(['CREAZIONE_VECCHIA', 'VERSIONE_NON_VALIDA'].includes(ancora.codice), ancora.codice)
  assert.equal(chiesta, false, 'the old record never reaches the card')
  assert.equal(m.puntatori(id).attiva, null)
})

test('EV-V1-17 an id that differs only in letter case never reads nor writes the folder of another creation', async (t) => {
  const m = magazzino(t)
  const a = 'crz_casoabc01', b = 'crz_CASOABC01'
  const da = pagina(a + '.principale.1.pagina.1', 'OF A')
  await m.aggiungiVersione(a, { manifesto: manifestoV1({}, da), documento: da })
  const prima = readFileSync(storia(m, a), 'utf8')
  // On NTFS (and APFS) the two names open the same folder: only the real name on disk counts.
  const stessaCartella = existsSync(join(m.cartella, 'creazioni', b))
  assert.equal(m.storia(b).voci.length, 0)
  assert.equal(m.ispezionaVersione(b, 1).codice, 'versioneSconosciuta')
  assert.deepEqual(await m.leggiVersione(b, 1), { ok: false, codice: 'versioneSconosciuta' })
  const db = pagina(b + '.principale.1.pagina.1', 'OF B')
  const oggetti = contaOggetti(m)
  if (stessaCartella) {
    await assert.rejects(async () => await m.aggiungiVersione(b, { manifesto: manifestoV1({}, db), documento: db }), e => e.code === 'idNonValido')
    assert.equal(contaOggetti(m), oggetti, 'no object written')
  } else assert.equal((await m.aggiungiVersione(b, { manifesto: manifestoV1({}, db), documento: db })).versione, 1)
  assert.equal(readFileSync(storia(m, a), 'utf8'), prima, 'the history of A is untouched')
  assert.equal(m.ispezionaVersione(a, 1).ok, true)
  assert.equal(m.puntatori(a).quarantena.length, 0)
})

test('EV-V1-18 over HTTP an id in other letter case is unknown and leaves the real creation as it was', async (t) => {
  const b = await seminaGestione(t, { vuota: true })
  const api = b.api()
  const a = 'crz_vittimaxy01', alto = 'crz_VITTIMAXY01'
  await b.aggiungi(a, {}, true)
  const file = join(b.servizio.magazzino.cartella, 'creazioni', a, 'storia.jsonl')
  const prima = readFileSync(file, 'utf8')
  assert.equal((await api(a)).stato, 200)
  for (const via of [alto, alto + '/versioni/1/documento', alto + '/versioni']) {
    const r = await api(via)
    assert.equal(r.stato, 404, via + ' ' + JSON.stringify(r).slice(0, 200))
  }
  assert.equal(readFileSync(file, 'utf8'), prima)
  const s = b.servizio.scheda(a)
  assert.equal(s.attiva, 1)
  assert.equal((await api(a)).stato, 200)
})

// Another process holds the store's write lock (as a second TALOS window or the CLI can).
async function lockAltrui(t, cartella, ms) {
  const figlio = spawn(process.execPath, [new URL('./aiuto/tieni-lock-quota.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/u, '$1'), cartella, String(ms)],
    { stdio: ['ignore', 'pipe', 'inherit'] })
  const uscito = new Promise(ok => figlio.on('exit', ok))
  t.after(() => { figlio.kill(); return uscito })
  await new Promise((ok, ko) => { figlio.stdout.on('data', d => String(d).includes('held') && ok()); figlio.on('exit', () => ko(new Error('holder exited'))) })
  return { uscito }
}

test('EV-V1-19 a save waits out another process that holds the lock longer than SQLite busy timeout, and lands', async (t) => {
  const m = magazzino(t)
  const id = 'crz_attesa01'
  const { uscito } = await lockAltrui(t, m.cartella, 6500)
  const inizio = performance.now()
  const v = await m.aggiungiVersione(id, { manifesto: manifestoV1({}, doc), documento: doc })
  const atteso = performance.now() - inizio
  assert.equal(v.versione, 1)
  assert.ok(atteso > 4000, `it really waited for the other process (${Math.round(atteso)} ms)`)
  assert.equal(m.ispezionaVersione(id, 1).ok, true)
  await uscito
})

test('EV-V1-20 the wait is bounded: past its patience a save is refused, nothing written, never a hang', async (t) => {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ev-v1-'))
  t.after(() => rimuoviCartellaDiProva(cartellaDati))
  const m = creaMagazzino({ cartellaDati, attesaLockMs: 800 })
  const id = 'crz_attesa02'
  const { uscito } = await lockAltrui(t, m.cartella, 4000)
  const inizio = performance.now()
  await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: manifestoV1({}, doc), documento: doc }), e => /database is locked/u.test(e.message))
  const atteso = performance.now() - inizio
  assert.ok(atteso >= 700 && atteso < 3800, `${Math.round(atteso)} ms`) // 800 is the patience; without it the save waits for the 4000 of the lock
  assert.equal(existsSync(storia(m, id)), false)
  await uscito
})

// EV-V1-21 (mutant K09, 16/12): after the card, `submit` re-reads the creation and refuses on four nested guards:
// the receipt problem (servizio.mjs:207, set by gestione.mjs:141 because the preview receipt written before the card
// names the old fingerprint), the revision (servizio.mjs:206), the version fingerprint (:208) and `letta.vecchia` (:207).
// Old status is a pure function of the manifest bytes the fingerprint names (magazzino.mjs:481), and the card only opens
// on a version that is not old (servizio.mjs:186): equal fingerprint => equal bytes => not old. So dropping `vecchia`
// alone is equivalent, and only dropping all four lets an old record through. This test pins the premises and the refusal.
test('EV-V1-21 a v1-shaped record with a wrong manifest fingerprint, swapped in while the card is open, is never activated', async (t) => {
  const id = 'crz_scambio02'
  const b = await seminaGestione(t, { vuota: true })
  const { servizio, politicaOra } = b
  const m = servizio.magazzino
  const v = await b.aggiungi(id, {}, false)
  const voce = m.puntatori(id).versioni.find(x => x.versione === 1)
  const vero = m.ispezionaVersione(id, 1, voce)
  assert.equal(vero.ok, true)
  assert.equal(vero.vecchia, undefined, 'the version on the card is not old')
  // Old by the second road: `schema` and v1 shape intact, only its own manifest fingerprint is wrong.
  const giusta = vero.manifesto.impronte.manifesto
  const sbagliata = giusta.slice(0, -1) + (giusta.endsWith('0') ? '1' : '0')
  const finto = { ...vero.manifesto, impronte: { ...vero.manifesto.impronte, manifesto: sbagliata } }
  assert.equal(schema.separaIlRecord(finto).ok, true, 'the forged record is valid v1')
  const imp = await m.mettiJson(finto)
  assert.notEqual(imp, v.impronta)
  // Premise 1: old status is bound to the bytes. The same fingerprint always reads the same, the forged one reads old.
  assert.equal(m.ispezionaVersione(id, 1, { ...voce }).vecchia, undefined)
  assert.equal(m.ispezionaVersione(id, 1, { ...voce, manifesto: imp }).vecchia, true)
  const revisione = () => servizio.gestione.fotografia(id).riga.revisione
  const prima = revisione()
  let dopo = null, problema = null
  const esito = await servizio.submit({ idCreazione: id, versione: 1, politicaOra, chiediApprovazioneFn: async () => {
    writeFileSync(storia(m, id), readFileSync(storia(m, id), 'utf8').replace(v.impronta, () => imp))
    dopo = revisione()
    problema = servizio.gestione.fotografia(id).riga.problema
    return true
  } })
  // Premise 2: swapping the bytes behind a version moves both its fingerprint and the creation revision.
  assert.notEqual(dopo, prima, 'the revision follows the history line')
  // Premise 3: the receipt written before the card names the fingerprint, so the swap marks the receipt broken.
  assert.equal(problema, 'RICEVUTA_NON_VALIDA')
  assert.equal(m.ispezionaVersione(id, 1).impronta, imp)
  assert.equal(m.ispezionaVersione(id, 1).vecchia, true)
  // The refusal: never activated, the reason recorded.
  assert.deepEqual(esito, { ok: false, codice: 'VERSIONE_NON_VALIDA' })
  assert.equal(m.puntatori(id).attiva, null)
  assert.equal(servizio.scheda(id).erroreApprovazione, 'VERSIONE_NON_VALIDA')
  let chiesta = false
  const ancora = await servizio.submit({ idCreazione: id, versione: 1, politicaOra, chiediApprovazioneFn: async () => { chiesta = true; return true } })
  // The broken receipt answers first (servizio.mjs:185), before the old-record check of :186.
  assert.deepEqual(ancora, { ok: false, codice: 'VERSIONE_NON_VALIDA' })
  assert.equal(chiesta, false, 'the forged record never reaches the card')
  assert.equal(m.puntatori(id).attiva, null)
})
