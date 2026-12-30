/**
 * Evolution B, lotto 1, terzo giro: cartelle che cominciano come quella personale, chiusura col registro occupato da altri, segni invisibili,
 * codici HTTP dei due rifiuti che restavano «errore interno». Nomi, cartelle e fonti sono finti; il lock è quello vero di `quota.sqlite`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createHttpApp } from '../src/http-app.mjs'
import { TETTI_LETTURE } from '../src/evoluzione/tetti.mjs'
import { creaFrenoDeiRifiuti, formeDeiPercorsi, pulisci } from '../src/evoluzione/esecutore-letture.mjs'
import { seminaGestione } from './aiuto/evoluzione-gestione-fixture.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'crz_chiusura1'
const conCasa = (casa) => { const forme = formeDeiPercorsi(casa); return (testo) => pulisci({ campi: { t: ['t', 'testo'] } }, [{ t: testo }], forme)[0].t }
const mario = conCasa('C:\\Users\\Mario')

/* ---- cartelle che cominciano come la mia ---- */

const NOMI = ['Mario Rossi', 'Mario (casa)', 'Mario, vecchio', 'Mario & Lia', 'Mario De Rossi', 'Mario  Rossi', 'Mario + Lia', 'Mario; Lia', "Mario's cose", 'Mario2 Rossi', 'Mario.old Rossi']
const doppie = (s) => s.replaceAll('\\', '\\\\')
const FORME = {
  windows: (n) => `C:\\Users\\${n}\\Documenti\\cartella-clinica.pdf`,
  'windows con /': (n) => `C:/Users/${n}/Documenti/cartella-clinica.pdf`,
  'json': (n) => doppie(`C:\\Users\\${n}\\Documenti\\cartella-clinica.pdf`),
  'lungo': (n) => `\\\\?\\C:\\Users\\${n}\\Documenti\\cartella-clinica.pdf`,
  'lungo in json': (n) => doppie(`\\\\?\\C:\\Users\\${n}\\Documenti\\cartella-clinica.pdf`),
  '/mnt/c': (n) => `/mnt/c/Users/${n}/Documenti/cartella-clinica.pdf`,
  '/c': (n) => `/c/Users/${n}/Documenti/cartella-clinica.pdf`,
  'file:///': (n) => `file:///C:/Users/${n}/Documenti/cartella-clinica.pdf`,
  'file:/// codificata': (n) => `file:///C:/Users/${encodeURIComponent(n)}/Documenti/cartella-clinica.pdf`,
  '%5C': (n) => `C:%5CUsers%5C${encodeURIComponent(n)}%5CDocumenti%5Ccartella-clinica.pdf`,
  '%3A%5C': (n) => encodeURIComponent(`C:\\Users\\${n}\\Documenti\\cartella-clinica.pdf`),
  '%2F': (n) => encodeURIComponent(`/mnt/c/Users/${n}/Documenti/cartella-clinica.pdf`),
  rete: (n) => `\\\\server\\Users\\${n}\\Documenti\\cartella-clinica.pdf`,
  'rete in json': (n) => doppie(`\\\\server\\Users\\${n}\\Documenti\\cartella-clinica.pdf`),
  'rete lunga': (n) => `\\\\?\\UNC\\server\\Users\\${n}\\Documenti\\cartella-clinica.pdf`,
  'rete lunga in json': (n) => doppie(`\\\\?\\UNC\\server\\Users\\${n}\\Documenti\\cartella-clinica.pdf`),
  'rete con /': (n) => `//server/Users/${n}/Documenti/cartella-clinica.pdf`,
  'rete lunga con /': (n) => `//?/UNC/server/Users/${n}/Documenti/cartella-clinica.pdf`,
}

test('EVB1-51 una cartella che comincia come la mia si toglie per intero, in tutte le forme', () => {
  const lasciati = []
  for (const [forma, scrivi] of Object.entries(FORME)) for (const n of NOMI) {
    const esito = mario(`Referto in ${scrivi(n)} di ieri`)
    if (esito !== 'Referto in [path] di ieri') lasciati.push(`${forma} | ${n} | ${esito}`)
  }
  assert.deepEqual(lasciati, [])
})

test('EVB1-52 la cartella personale con spazi, in mezzo a una frase e accanto a un\'altra che comincia uguale', () => {
  const rossi = conCasa('C:\\Users\\Mario Rossi')
  assert.equal(rossi('Sta in C:\\Users\\Mario Rossi e basta'), 'Sta in [path] e basta')
  assert.equal(rossi('Sta in C:\\Users\\Mario Rossi\\Documenti e basta'), 'Sta in [path] e basta')
  for (const n of ['Mario Rossi Bianchi', 'Mario Rossi (2)', 'Mario Rossi, vecchio']) {
    assert.equal(rossi(`Apri C:\\Users\\${n}\\Documenti\\nota.txt adesso`), 'Apri [path] adesso', n)
    assert.equal(rossi(`Apri /mnt/c/Users/${n}/Documenti/nota.txt adesso`), 'Apri [path] adesso', n)
  }
  const linux = conCasa('/home/mario')
  assert.equal(linux('Apri /home/mario rossi/documenti/nota.txt adesso'), 'Apri [path] adesso')
  assert.equal(linux('file:///home/mario%20rossi/documenti/nota.txt'), '[path]')
})

test('EVB1-53 due percorsi sulla stessa riga restano due, e il testo normale non si tocca', () => {
  const casi = [
    ['C:\\Users\\Mario Rossi\\a.txt e C:\\Users\\Mario & Lia\\b.txt fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario e D:\\foto\\b.png fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario e C%3A%5CUsers%5CMario%5Cb.png fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario e poi %5Ca/b fine', '[path] e poi %5Ca/b fine'],
    ['/mnt/c/Users/Mario e /mnt/c/Users/Mario Rossi/b.txt fine','[path] e [path] fine'],
    ['%2Fmnt%2Fc%2FUsers%2FMario e %2Fmnt%2Fc%2FUsers%2FMario fine', '[path] e [path] fine'],
    ['C:\\Users\\Mario, poi si va a casa.', '[path], poi si va a casa.'],
    ['C:\\Users\\Mario\nMario Rossi e/o Lia', '[path]\nMario Rossi e/o Lia'],
    ['C:\\Users\\Mario (vedi https://example.com/a/b)', '[path] (vedi https://example.com/a/b)'],
  ]
  for (const [testo, atteso] of casi) assert.equal(mario(testo), atteso)
  for (const testo of ['Mario Rossi, 3/4 di latte e/o panna', 'https://example.com/Users/Mario Rossi/x', '// nota: Mario (casa)', 'Mario & Lia: 50% + 20%', 'a // b', 'http://server/Users/Mario'])
    assert.equal(mario(testo), testo)
})

test('EVB1-54 duecentomila caratteri scelti male non rallentano le forme nuove', () => {
  const riempi = (pezzo) => pezzo.repeat(Math.ceil(200_000 / pezzo.length)).slice(0, 200_000)
  const linux = conCasa('/root')
  const casi = [
    ...['C:\\Users\\Mario ', 'C:\\Users\\Mario a', 'C:%5CUsers%5CMario ', '%2Fc%2FUsers%2FMario a ', '/c/Users/Mario a ', '//a ', '//a/ ', '//?/', '//?/a ', '\\\\?\\', '\\\\?\\UNC\\a ', '//', '\\\\a\\b '].map((p) => [mario, riempi(p), p]),
    ...['/root a ', '%2Froot a ', '%2Froot ', '/root%'].map((p) => [linux, riempi(p), p]),
    ...[' ', 'a', '%', ' a', 'a '].map((p) => [mario, `C:\\Users\\Mario${riempi(p)}`, `casa + ${p}`]),
    ...[' ', 'a', ' a'].map((p) => [mario, `//server/${riempi(p)}`, `rete + ${p}`]),
  ]
  const lenti = []
  for (const [pulita, testo, nome] of casi) {
    // the best of up to three under the same ceiling: the load of the computer only adds time, a slow form is slow every time
    let ms = Infinity
    for (let i = 0; i < 3 && ms > 1_500; i += 1) {
      const inizio = performance.now()
      pulita(testo)
      ms = Math.min(ms, Math.round(performance.now() - inizio))
    }
    if (ms > 1_500) lenti.push([nome, ms])
  }
  assert.deepEqual(lenti, [])
})

test('EVB1-60 un nome utente lungo non moltiplica il tempo: ogni lettera si legge in un modo solo', () => {
  const pulita = conCasa('C:\\Users\\MarioRossiBian')
  const testo = `C:\\Users\\MarioRossiBian${'a'.repeat(200)} `.repeat(10)
  const inizio = performance.now()
  pulita(testo)
  const ms = Math.round(performance.now() - inizio)
  assert.ok(ms < 2_000, `${ms} ms`)
  assert.equal(conCasa('C:\\Users\\Zoè (casa)')('file:///C:/Users/Zo%C3%A8%20(casa)/a.txt e C:\\Users\\Zoè (casa)\\b.txt'), '[path] e [path]')
})

/* ---- i segni che non si vedono ---- */

test('EVB1-55 i segni di direzione e il trattino invisibile non spezzano un percorso né una chiave', () => {
  const chiave = 'sk-or-v1-' + 'a1b2c3d4'.repeat(8)
  for (const segno of ['\u200E', '\u200F', '\u00AD']) {
    const nome = `U+${segno.codePointAt(0).toString(16)}`
    assert.equal(mario(`vedi C:\\Us${segno}ers\\Mario\\nota.txt`), 'vedi [path]', nome)
    assert.equal(mario(`vedi C${segno}:\\Users\\Mario\\nota.txt`), 'vedi [path]', nome)
    assert.equal(mario(`${chiave.slice(0, 20)}${segno}${chiave.slice(20)}`), mario(chiave), nome)
    assert.equal(mario(`caf${segno}fè`), 'caffè', nome)
  }
  assert.ok(!mario(chiave).includes('a1b2c3d4a1b2'))
})

/* ---- la chiusura ---- */

/** Un freno con `quante` combinazioni che hanno un conto da scrivere; `scrivi` si cambia dopo averle seminate. */
async function frenoColmo(quante, tetti) {
  const stato = { scrivi: async () => {} }
  const freno = creaFrenoDeiRifiuti({ scrivi: (evento) => stato.scrivi(evento), oraMs: () => 0, tetti })
  for (let i = 0; i < quante; i += 1) for (let volta = 0; volta < 3; volta += 1) await freno.registra(`k${i}`, { codice: `C${i}` })
  return { freno, stato }
}

test('EVB1-56 la chiusura non aspetta una scrittura ferma, la conta fra i conti persi e non lancia quando fallisce più tardi', { timeout: 60_000 }, async () => {
  const { freno, stato } = await frenoColmo(3, { msDiChiusuraDeiConti: 60 })
  let fallisci
  const partite = []
  stato.scrivi = (evento) => { partite.push(evento.codice); return new Promise((_ok, no) => { fallisci = no }) }
  const inizio = performance.now()
  // the caller gives half a minute: the defect waits all of it, a slow computer never gets near
  assert.equal(await freno.chiudi({ attesaMassimaMs: 30_000 }), 3)
  assert.ok(performance.now() - inizio < 5_000,'il tetto dei conti vale anche se chi chiude dà più tempo')
  assert.deepEqual(partite, ['C0'], 'scaduto il tempo non ne parte un\'altra')
  fallisci(new Error('database is locked'))
  await new Promise((r) => setImmediate(r))
  // Il conto della scrittura fallita è tornato al suo posto: una chiusura dopo lo scrive.
  const scritti = []
  stato.scrivi = async (evento) => { scritti.push([evento.codice, evento.ripetuti, evento.soloConto]) }
  assert.equal(await freno.chiudi(), 0)
  assert.deepEqual(scritti, [['C0', 2, true], ['C1', 2, true], ['C2', 2, true]])
})

test('EVB1-57 il tetto è uno solo per tutti i conti, e chi chiude può darne meno', { timeout: 10_000 }, async () => {
  const lenta = (partite) => (evento) => { partite.push(evento.codice); return new Promise((r) => setTimeout(r, 120)) }
  const uno = await frenoColmo(12, { msDiChiusuraDeiConti: 400 })
  const partite = []
  uno.stato.scrivi = lenta(partite)
  const persi = await uno.freno.chiudi({ attesaMassimaMs: 5_000 })
  assert.ok(partite.length >= 1 && partite.length <= 4, `partite ${partite.length}`)
  assert.ok(persi >= 9, `persi ${persi}`)
  const due = await frenoColmo(12, { msDiChiusuraDeiConti: 5_000 })
  const poche = []
  due.stato.scrivi = lenta(poche)
  assert.ok(await due.freno.chiudi({ attesaMassimaMs: 60 }) >= 11)
  assert.equal(poche.length, 1)
  // chi finisce in tempo non lascia sveglie accese: terrebbero vivo il processo che si sta chiudendo
  const sveglie = () => process.getActiveResourcesInfo().filter((nome) => nome === 'Timeout').length
  const tre = await frenoColmo(12, { msDiChiusuraDeiConti: 5_000 })
  tre.stato.scrivi = () => {}
  const prima = sveglie()
  assert.equal(await tre.freno.chiudi(), 0)
  assert.ok(sveglie() <= prima, `sveglie ${prima} -> ${sveglie()}`)
})

/** Una creazione accesa con due rifiuti da contare e, su richiesta, il lock vero di `quota.sqlite` in mano a un'altra connessione. */
async function scena(t, { capacita = [{ id: 'l0', capacita: 'notes.list' }], fonti = {} } = {}) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-chiusura-'))
  t.after(() => rimuoviCartellaDiProva(cartellaDati))
  const s = await seminaGestione(t, { vuota: true, cartellaDati })
  const v = await s.aggiungi(ID, { capacita: { legge: capacita, fa: [], rete: [] }, letture: [] }, true,
    { createSurface: { dataModel: { stato: {} }, components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } })
  const rispondi = s.api()
  const politicaCreazione = () => ({ livelloAccesso: 'accesso-pieno' })
  const occupa = () => {
    const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
    const altra = new DatabaseSync(join(cartellaDati, 'evoluzione', 'quota.sqlite'), { timeout: 0 })
    altra.exec('BEGIN IMMEDIATE')
    return () => { altra.exec('ROLLBACK'); altra.close() }
  }
  return { ...s, v, rispondi, occupa, politicaCreazione, chiedi: (id) => rispondi(`${ID}/letture`, { impronta: v.impronta, id }, { politicaCreazione, fontiLetture: fonti }) }
}

test('EVB1-58 col registro occupato da un altro processo la chiusura finisce al tetto dei conti (2 secondi), non al tempo di chi chiude, e dice i conti persi', { timeout: 60_000 }, async (t) => {
  assert.equal(TETTI_LETTURE.msDiChiusuraDeiConti, 2_000)
  const s = await scena(t)
  for (let i = 0; i < 4; i += 1) await s.chiedi('ignota')
  const righe = () => s.servizio.registro.leggi().righe.filter((r) => r.evento?.soloConto ?? r.soloConto)
  const detti = []
  t.mock.method(console, 'error', (...parti) => { detti.push(parti.join(' ')) })
  const libera = s.occupa()
  let esito
  const inizio = performance.now()
  // `server.mjs` dà cinque secondi: qui trenta, così il difetto (aspettare chi chiude) si distingue da un computer lento.
  try { esito = await s.servizio.ferma({ attesaMassimaMs: 30_000 }) } finally { libera() }
  const ms = performance.now() - inizio
  assert.deepEqual(esito, { scaduta: false, rimasti: 0, attesi: 0, contiNonScritti: 1 })
  // 2.000 sono il tetto dei conti, il resto è lavoro (meno di 200 ms qui). Il difetto aspetta il lucchetto, 20.000 ms.
  assert.ok(ms >= 1_800 && ms < 10_000, `${Math.round(ms)} ms`)
  assert.equal(detti.length, 1)
  assert.match(detti[0], /^\[evoluzione\] shutdown: 1 count of refused refreshes not written/u)
  // La riga in volo arriva da sola, una volta, quando il lock si libera; il registro resta intero.
  const fine = performance.now() + 10_000
  while (!righe().length && performance.now() < fine) await new Promise((r) => setTimeout(r, 50))
  assert.equal(righe().length, 1)
  assert.deepEqual(await s.servizio.ferma({ attesaMassimaMs: 1_000 }), { scaduta: false, rimasti: 0, attesi: 0 })
  assert.equal(righe().length, 1)
  assert.equal(detti.length, 1, 'niente conti persi, niente avviso')
  assert.equal(s.servizio.registro.verifica().ok, true)
})

/* ---- la porta HTTP vera ---- */

test('EVB1-59 http: creazione spenta 409 e troppe letture 429, col loro codice e la loro frase', { timeout: 20_000 }, async (t) => {
  const letture = Array.from({ length: 37 }, (_, i) => ({ id: `n${i}`, capacita: 'notes.list' }))
  const s = await scena(t, { capacita: letture })
  const sblocchi = []
  let aperte = false
  const creazioni = { prefisso: '/api/v1/creazioni', accesoOra: () => true, operativeOra: () => true,
    rispondi: ({ percorso, corpo, ...porte }) => s.rispondi(percorso.slice('/api/v1/creazioni/'.length), corpo ?? undefined, porte) }
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, creazioni, gettoneFinestraPC: 'd'.repeat(64), automationStore: {},
    elencaCartelleProgetto: () => [], sessionRegistry: { politicaCreazione: s.politicaCreazione,
      elencaNotePersonali: () => (aperte ? { ok: true, note: [] } : new Promise((r) => sblocchi.push(() => r({ ok: true, note: [] })))) } })
  const server = createServer(handler)
  await new Promise((r) => server.listen(0, '127.0.0.1', r)) // a fixed port may be taken by another program
  const casa = `http://127.0.0.1:${server.address().port}`
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r) }))
  const chiama = async (id) => {
    const r = await fetch(`${casa}/api/v1/creazioni/${ID}/letture`, { method: 'POST', body: JSON.stringify({ impronta: s.v.impronta, id }),
      headers: { 'content-type': 'application/json', origin: casa } })
    return { stato: r.status, corpo: await r.json() }
  }
  const attese = letture.map((l) => chiama(l.id))
  const troppa = await Promise.race(attese) // le altre 36 aspettano la fonte
  aperte = true
  for (const sblocca of sblocchi) sblocca()
  const tutte = await Promise.all(attese)
  assert.equal(troppa.stato, 429)
  assert.equal(troppa.corpo.error.code, 'TROPPE_LETTURE')
  assert.equal(troppa.corpo.error.message, 'Too many refreshes are waiting. Try again in a moment.')
  assert.equal(tutte.filter((r) => r.stato === 200).length, 36)

  await s.servizio.spegni(ID)
  const spenta = await chiama('n0')
  assert.equal(spenta.stato, 409)
  assert.equal(spenta.corpo.error.code, 'CREAZIONE_SPENTA')
  assert.equal(spenta.corpo.error.message, 'This creation is off. Turn it on to refresh its data.')
})
