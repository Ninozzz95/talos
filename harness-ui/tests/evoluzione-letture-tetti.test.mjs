/**
 * Evolution B, lotto 1, chiusura: i tetti, il freno dei rifiuti e i percorsi delle letture interne nei casi che
 * `evoluzione-letture-interne.test.mjs` non distingueva. Ogni prova dice quale guasto vede. Tempi e fonti sono finti.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

import { TETTI } from '../src/evoluzione/tetti.mjs'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { TABELLA_LETTURE, creaEsecutoreLetture, creaFrenoDeiRifiuti, formeDeiPercorsi, pulisci } from '../src/evoluzione/esecutore-letture.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ENTRO = { timeout: 10_000 }
const A = 'crz_tetti0001'
const B = 'crz_tetti0002'
const NON_RIUSCITA = { ok: false, codice: 'LETTURA_NON_RIUSCITA' }
const giro = () => new Promise((r) => setImmediate(r))
/** L'esito se c'è già, altrimenti «aspetta»: nessuna attesa vera. */
const subito = async (p) => { let r = 'aspetta'; p.then((x) => { r = x }); await giro(); return r }

/* ---- la coda e le abbandonate ---- */

/** Un esecutore con timer e fonti in mano alla prova: `scade(creazione, id)` fa scadere una lettura, `finisci` la fa finire. */
function banco(tetti = {}) {
  const lavori = new Map()
  let ultimo = null
  const tabella = { prova: { argomenti: {}, campi: { id: ['id', 'testo'] }, leggi: (fonti) => new Promise((ok) => { ultimo = { fine: () => ok([{ id: 'a' }]) }; lavori.set(fonti.nome, ultimo) }) } }
  const orologio = { setTimeout: (f) => { ultimo.scade = f; return ultimo }, clearTimeout: () => {} }
  const esecutore = creaEsecutoreLetture({ tabella, tetti, orologio })
  const partite = []
  const chiedi = (creazione, id, esamina = () => {}) => esecutore.leggi({ idCreazione: creazione, fonti: { get nome() { partite.push(`${creazione}${id}`); return `${creazione}${id}` } },
    esamina: () => { esamina(); return { ok: true, impronta: 'i', permesso: 'p', capacita: 'prova', id, argomenti: {} } } })
  return { chiedi, partite, scade: (nome) => lavori.get(nome).scade(), finisci: async (nome) => { lavori.get(nome).fine(); await giro() },
    chiediTante: (creazione, quante) => Array.from({ length: quante }, (_, i) => chiedi(creazione, i)) }
}

test('EVB1-34 sedici abbandonate in tutto, non una di più: alla sedicesima anche le altre creazioni si rifiutano', ENTRO, async () => {
  const b = banco()
  for (const c of 'abcd') b.chiediTante(c, 4)
  for (const c of 'abcd') for (let i = 0; i < 4; i += 1) if (`${c}${i}` !== 'd3') b.scade(`${c}${i}`)
  const quindici = b.chiedi('e', 0)
  assert.equal(await subito(quindici), 'aspetta', 'con quindici si legge ancora')
  await b.finisci('e0')
  assert.equal((await quindici).ok, true)
  b.scade('d3')
  assert.deepEqual(await subito(b.chiedi('e', 1)), NON_RIUSCITA)
  assert.equal(b.partite.length, 17)
})

test('EVB1-35 il tetto per creazione vale anche nel conto di tutte: tre creazioni bloccate non fermano la quarta', ENTRO, async () => {
  const b = banco()
  // Sette letture ciascuna restano aperte per sempre: quattro abbandonate e tre che tengono il posto. In tutto dodici, non ventuno.
  for (const c of 'abc') b.chiediTante(c, 7)
  for (const c of 'abc') for (let i = 0; i < 7; i += 1) b.scade(`${c}${i}`)
  assert.equal(b.partite.length, 21)
  const quarta = b.chiedi('d', 0)
  assert.equal(await subito(quarta), 'aspetta')
  await b.finisci('d0')
  assert.equal((await quarta).ok, true)
})

test('EVB1-36 un lavoro abbandonato si conta una volta sola: libera un posto, non uno a ogni lettura che finisce', ENTRO, async () => {
  const b = banco()
  b.chiediTante('a', 10)
  b.scade('a0')
  assert.equal(b.partite.length, 5)
  await b.finisci('a1')
  assert.equal(b.partite.length, 6)
  await b.finisci('a2')
  assert.equal(b.partite.length, 7, 'quattro in corso, più quella abbandonata')
})

test('EVB1-37 al tetto delle abbandonate chi è in coda ha subito la risposta, e la stessa lettura dopo riparte da capo', ENTRO, async () => {
  const b = banco({ lettureAbbandonateInTutto: 1 })
  const quinta = b.chiediTante('a', 5)[4]
  b.chiedi('b', 0)
  b.scade('b0')
  assert.deepEqual(await subito(quinta), NON_RIUSCITA, 'non resta in coda dietro quattro letture lunghe')
  assert.equal(b.partite.length, 5)
  await b.finisci('b0')
  await b.finisci('a0')
  const ancora = b.chiedi('a', 4)
  assert.equal(await subito(ancora), 'aspetta', 'il vecchio rifiuto non resta appeso a quella lettura')
  await b.finisci('a4')
  assert.equal((await ancora).ok, true)
})

test('EVB1-38 a una lettura scaduta non ci si aggancia: rifiuto subito, senza restare in lista finché la fonte finisce', ENTRO, async () => {
  const b = banco()
  const prima = b.chiedi('a', 0)
  b.scade('a0')
  assert.deepEqual(await prima, NON_RIUSCITA)
  let esami = 0
  for (let i = 0; i < 3; i += 1) assert.deepEqual(await subito(b.chiedi('a', 0, () => { esami += 1 })), NON_RIUSCITA)
  assert.equal(esami, 3, 'un esame a richiesta: chi si aggancia ne fa un secondo quando la lettura risponde')
  assert.equal(b.partite.length, 1)
})

test('EVB1-39 la creazione bloccata sente il motivo suo anche quando la coda delle altre è piena', ENTRO, async () => {
  const b = banco({ lettureInsiemeInTutto: 2, lettureAbbandonatePerCreazione: 1, lettureInAttesaInTutto: 1 })
  b.chiedi('a', 0)
  b.chiediTante('b', 2)
  b.scade('a0')
  b.chiedi('b', 2)
  assert.deepEqual(b.partite, ['a0', 'b0', 'b1'])
  assert.deepEqual(await subito(b.chiedi('c', 0)), { ok: false, codice: 'TROPPE_LETTURE' }, 'la coda è davvero piena')
  assert.deepEqual(await subito(b.chiedi('a', 1)), NON_RIUSCITA)
})

test('EVB1-40 il segnale del tempo massimo arriva a tutte e sette le fonti', async () => {
  const visti = {}
  const segna = (nome, valore) => (...argomenti) => { visti[nome] = argomenti.at(-1)?.segnale; return valore }
  const fonti = { attivita: segna('tasks.list', { attivita: [] }), note: segna('notes.list', { note: [] }), memorie: segna('memory.search', { memorie: [] }),
    libreria: segna('library.list', { voci: [] }), sessioni: segna('sessions.list', []), progetti: segna('projects.list', []),
    automazioni: segna('automations.status', { elenca: async () => [] }) }
  const { signal } = new AbortController()
  for (const [capacita, voce] of Object.entries(TABELLA_LETTURE)) {
    assert.deepEqual(await voce.leggi(fonti, {}, 'chat', signal), [], capacita)
    assert.equal(visti[capacita], signal, capacita)
  }
  assert.equal(Object.keys(visti).length, 7)
})

/* ---- il freno dei rifiuti ---- */

function freno(tetti, adesso = 1_000) {
  const righe = []
  const stato = { adesso }
  return { ...creaFrenoDeiRifiuti({ scrivi: async (e) => { righe.push(e) }, oraMs: () => stato.adesso, ...(tetti && { tetti }) }), righe, stato }
}

test('EVB1-41 di serie si ricordano sessantaquattro combinazioni; dalla sessantacinquesima la riga è comune', async () => {
  const f = freno()
  for (let k = 1; k <= 66; k += 1) await f.registra(`k${k}`, { k })
  assert.deepEqual(f.righe.filter((e) => e.oltreIlTetto), [{ k: 65, oltreIlTetto: true }])
  assert.equal(f.righe.length, 65)
})

test('EVB1-42 il primo rifiuto si scrive anche con l orologio a zero; il conto porta l ultima riga scritta', async () => {
  const f = freno({ finestraRifiutiMs: 100 }, 0)
  await f.registra('a', { n: 1 })
  assert.deepEqual(f.righe, [{ n: 1 }])
  f.stato.adesso = 100
  await f.registra('a', { n: 2 })
  await f.registra('a', { n: 3 })
  assert.equal(await f.chiudi(), 0)
  assert.deepEqual(f.righe.slice(1), [{ n: 2 }, { n: 2, ripetuti: 1, soloConto: true }])
})

test('EVB1-43 chi torna a scrivere va in fondo alla fila: a fare posto è la combinazione più vecchia', async () => {
  const f = freno({ finestraRifiutiMs: 100, combinazioniDiRifiuti: 2 })
  await f.registra('a', { k: 'a' })
  await f.registra('b', { k: 'b' })
  f.stato.adesso += 100
  await f.registra('a', { k: 'a' })
  await f.registra('c', { k: 'c' })
  assert.deepEqual(f.righe.at(-1), { k: 'c' }, 'b è scaduta e lascia il posto: c ha una riga sua')
})

/* ---- il servizio vero, col suo registro ---- */

async function scena(t, { creazioni = [A], titolo = 'x', tetti } = {}) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-letture-tetti-'))
  t.after(() => rimuoviCartellaDiProva(cartellaDati))
  const s = await seminaGestione(t, { vuota: true, cartellaDati })
  const impronte = {}
  for (const id of creazioni) {
    const v = await s.aggiungi(id, { capacita: { legge: [{ id: 'l0', capacita: 'tasks.list' }], fa: [], rete: [] }, letture: [] }, true,
      { createSurface: { dataModel: { stato: {} }, components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } })
    impronte[id] = v.impronta
  }
  const servizio = tetti ? creaServizioCreazioni({ cartellaDati, tetti }) : s.servizio
  const rispondi = s.api()
  const fontiLetture = { attivita: () => ({ ok: true, attivita: [{ id: 't', titolo }] }) }
  return { ...s, servizio, impronte, chiedi: (creazione, corpo) => rispondi(`${creazione}/letture`, corpo, { politicaCreazione: () => ({ livelloAccesso: 'accesso-pieno' }), fontiLetture }),
    rifiuti: () => servizio.registro.leggi().righe.map((r) => r.evento).filter((e) => e.tipo === 'lettura.rifiutata') }
}
const VECCHIA = { impronta: 'f'.repeat(64), id: 'l0' }

test('EVB1-44 il freno è separato per creazione: lo stesso rifiuto di due creazioni sono due righe', async (t) => {
  const s = await scena(t, { creazioni: [A, B] })
  for (let i = 0; i < 3; i += 1) for (const id of [A, B]) assert.equal((await s.chiedi(id, VECCHIA)).errore.code, 'VERSIONE_CAMBIATA')
  assert.deepEqual(s.rifiuti().map((e) => e.idCreazione), [A, B])
  await s.servizio.ferma()
  assert.deepEqual(s.rifiuti().slice(2).map((e) => [e.idCreazione, e.ripetuti]), [[A, 2], [B, 2]], 'anche i conti')
})

test('EVB1-45 una creazione che non esiste non lascia righe, nemmeno se sparisce prima che il rifiuto si scriva', async (t) => {
  const s = await scena(t)
  const prima = s.servizio.registro.leggi().righe.length
  assert.equal((await s.chiedi(B, VECCHIA)).stato, 404)
  await s.servizio.registraLetturaRifiutata(B, VECCHIA, 'VERSIONE_CAMBIATA') // non lancia: sarebbe un «registro non disponibile»
  assert.equal(s.servizio.registro.leggi().righe.length, prima)
})

test('EVB1-46 alla chiusura il tempo dato vale per i conti e per i lavori, e i conti non scritti si dicono', async (t) => {
  const s = await scena(t)
  for (let i = 0; i < 3; i += 1) await s.chiedi(A, VECCHIA)
  assert.deepEqual(await s.servizio.ferma({ attesaMassimaMs: 0 }), { scaduta: false, rimasti: 0, attesi: 0, contiNonScritti: 1 })
  assert.equal(s.rifiuti().length, 1, 'senza tempo non scrive')
  assert.deepEqual(await s.servizio.ferma({ attesaMassimaMs: 1_000 }), { scaduta: false, rimasti: 0, attesi: 0 })
  assert.equal(s.rifiuti().at(-1).ripetuti, 2)

  t.mock.timers.enable({ apis: ['setTimeout'] })
  s.servizio.inSottofondo(() => new Promise(() => {}))
  const chiusura = s.servizio.ferma({ attesaMassimaMs: 20 })
  await giro()
  t.mock.timers.tick(20)
  assert.deepEqual(await subito(chiusura), { scaduta: true, rimasti: 1, attesi: 1 })
})

test('EVB1-47 i tetti dati al servizio arrivano al freno', async (t) => {
  const s = await scena(t, { tetti: { ...TETTI, combinazioniDiRifiuti: 1 } })
  for (const codice of ['VERSIONE_CAMBIATA', 'LETTURA_NON_DICHIARATA']) await s.servizio.registraLetturaRifiutata(A, VECCHIA, codice)
  assert.deepEqual(s.rifiuti().map((e) => [e.codice, e.oltreIlTetto]), [['VERSIONE_CAMBIATA', undefined], ['LETTURA_NON_DICHIARATA', true]])
})

/* ---- i percorsi ---- */

test('EVB1-48 una lettura vera toglie la cartella personale di questo PC, anche scritta come nessuna forma generica la vede', async (t) => {
  const scritta = encodeURIComponent(homedir()).replace('%3A', ':')
  assert.equal(pulisci({ campi: { t: ['t', 'testo'] } }, [{ t: scritta }], formeDeiPercorsi(''))[0].t, scritta, 'le forme generiche non la vedono')
  const s = await scena(t, { titolo: `apri ${scritta}` })
  assert.equal((await s.chiedi(A, { impronta: s.impronte[A], id: 'l0' })).dati.righe[0].titolo, 'apri [path]')
})

const conCasa = (casa) => (t) => pulisci({ campi: { t: ['t', 'testo'] } }, [{ t }], formeDeiPercorsi(casa))[0].t

test('EVB1-49 le forme generiche: due percorsi restano due, il testo dopo resta, un indirizzo codificato non è un disco', () => {
  const testo = conCasa('')
  for (const [scritto, atteso] of [
    ['C:\\dati\\lista /home/mario/x fine', '[path] [path] fine'],
    ['apri C:\\Users\\Mario\\ e poi leggi note.md', 'apri [path] e poi leggi note.md'],
    ['C:\\dati\\lista e poi il punto 3.b', '[path] e poi il punto 3.b'],
    ['C:\\dati\\lista e poi basta.Ricominciamo domani', '[path] e poi basta.Ricominciamo domani'],
    ['https%3A%2F%2Fexample.com%2Fa', 'https%3A%2F%2Fexample.com%2Fa'],
    ['C%3A%2FUsers%2FMario fine', '[path] fine'], ['C%3A/Users/Mario fine', '[path] fine'], ['C%3A\\Users\\Mario fine', '[path] fine'],
  ]) assert.equal(testo(scritto), atteso, scritto)
})

test('EVB1-50 la cartella personale vera: ogni scrittura codificata, nomi con segni speciali, e niente tolto in più', () => {
  for (const [casa, scritto, atteso] of [
    ['C:\\Users\\Mario Rossi', 'C:%5CUsers%5CMario+Rossi%5Cx fine', '[path] fine'],
    ['C:\\Users\\Mario Rossi', 'file:%2F%2F%2FC:%2FUsers%2FMario%20Rossi fine', '[path] fine'],
    ['C:\\Users\\Mario Rossi', 'C%3A\\Users\\Mario Rossi\\x fine', '[path] fine'],
    ['C:\\Users\\Mario (casa)', 'C:%5CUsers%5CMario (casa) fine', '[path] fine'],
    ['C:\\Users\\Nicolò Bò', 'C:\\Users\\Nicolò Bò e C:%5CUsers%5CNicol%C3%B2%20B%C3%B2 fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario (','C:%5CUsers%5CMario ( fine', '[path] fine'], // una parentesi sola: prima l'espressione non si costruiva
    ['C:\\Users\\m.rossi','C:%5CUsers%5Cm.rossi e C:%5CUsers%5Cmxrossi', '[path] e C:%5CUsers%5Cmxrossi'],
    ['/root', 'https://example.com/root resta', 'https://example.com/root resta'],
    ['/', 'entrate / uscite', 'entrate / uscite'],
    ['mario', 'scrivi /mario nella chat', 'scrivi /mario nella chat'],
  ]) assert.equal(conCasa(casa)(scritto), atteso, `${casa} :: ${scritto}`)
  assert.equal(conCasa('C:\\Users\\Ma\uD800rio')('niente da togliere'), 'niente da togliere', 'un nome di cartella malformato non ferma TALOS')
})
