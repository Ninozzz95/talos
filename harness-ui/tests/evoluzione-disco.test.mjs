import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { gzipSync } from 'node:zlib'
import { Worker } from 'node:worker_threads'
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { creaMagazzino, ErroreDelMagazzino } from '../src/evoluzione/magazzino.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs'

const id = 'crz_disco01', altra = 'crz_disco02'
const archivio = (m, imp) => grezzo(m, imp) + '.v1.gz'
const grezzo = (m, imp) => join(m.cartella, 'oggetti', imp.replace(':', '-'))
const pieno = e => e instanceof ErroreDelMagazzino && e.codice === 'magazzinoPieno'
function banco(t, opzioni = {}) {
  const cartellaDati = realpathSync(mkdtempSync(join(tmpdir(), 'talos-ev1-disco-')))
  t.after(() => rimuoviCartellaDiProvaAttesa(cartellaDati))
  const registro = creaRegistro({ cartellaDati })
  const apri = () => creaMagazzino({ cartellaDati, registro, ...opzioni })
  return { m: apri(), apri, registro, cartellaDati }
}
const doc = n => ({ nota: 'Dati verificati '.repeat(400), n })
const aggiungi = async (m, n, documento = doc(n), chi = id) => await salvaV1(m, chi,
  { manifesto: { nome: 'Pagina ' + n, descrizione: 'Nota '.repeat(100) }, documento })

test('DISK-01 79,99%, 80%, 100%, quota dinamica e deduplica anche a quota ridotta', async t => {
  let limite = 10000
  const { m, apri } = banco(t, { limiteByte: () => limite })
  const valore = 'x'.repeat(7999)
  const imp = await m.metti(valore)
  assert.deepEqual(m.occupazione(), { byte: 7999, tetto: 10000, percentuale: 79.99, avviso: false, pieno: false, versioniCompresse: 0 })
  await m.metti('a')
  assert.equal(m.occupazione().avviso, true)
  await m.metti('y'.repeat(2000))
  assert.equal(m.occupazione().pieno, true)
  limite = 1
  assert.equal(m.occupazione().percentuale, 100)
  await assert.rejects(async () => await m.metti('non entra'), pieno)
  assert.equal(await m.metti(valore), imp)
  assert.equal(apri().prendi(imp).toString(), valore)
  limite = 10001
  await m.metti('b')
  assert.equal(m.occupazione().byte, 10001)
})

test('DISK-01 prenota documento e manifesto insieme, ignora temporanei e non pubblica mezze versioni', async t => {
  const { m } = banco(t, { limiteByte: () => 128 })
  const imp = await m.metti('abc')
  writeFileSync(join(m.cartella, 'oggetti', '.tmp-incompleto'), 'z'.repeat(500))
  await assert.rejects(async () => await salvaV1(m, id, { manifesto: { nome: 'x'.repeat(200) }, documento: { a: 1 } }), pieno)
  assert.equal(m.occupazione().byte, 3)
  assert.equal(m.puntatori(id).versioni.length, 0)
  assert.equal(m.prendi(imp).toString(), 'abc')
  assert.equal(readdirSync(join(m.cartella, 'oggetti')).length, 2)
})

test('DISK-01 scrittori concorrenti sulla stessa cartella non superano il tetto', async t => {
  const { cartellaDati, m } = banco(t, { limiteByte: () => 100 })
  const url = new URL('../src/evoluzione/magazzino.mjs', import.meta.url).href
  const prova = carattere => new Promise((resolve, reject) => {
    const codice = "import { workerData as d, parentPort as p } from 'node:worker_threads';" +
      "import(d.url).then(async ({ creaMagazzino })=>{const m=creaMagazzino({cartellaDati:d.cartellaDati,limiteByte:()=>100});" +
      "try {await m.metti(d.carattere.repeat(70));p.postMessage('ok')} catch(e) {p.postMessage(e.code)}})"
    const w = new Worker(new URL('data:text/javascript,' + encodeURIComponent(codice)), { workerData: { cartellaDati, url, carattere } })
    w.once('message', resolve)
    w.once('error', reject)
  })
  assert.deepEqual((await Promise.all(['a','b','c'].map(prova))).sort(), ['magazzinoPieno','magazzinoPieno','ok'])
  assert.equal(m.occupazione().byte, 70)
})

test('DISK-02 49/50/51/100, lettura dopo riavvio e ripristino verificato per il downgrade', async t => {
  const { m, apri } = banco(t)
  const dati = []
  for (let n = 1; n <= 100; n++) {
    dati.push(await aggiungi(m, n))
    if ([49, 50, 51, 100].includes(n)) assert.equal(m.occupazione().versioniCompresse, Math.max(0, n - 50))
  }
  const dopo = apri()
  const lettura = () => {
    const inizio = performance.now()
    const voci = dopo.puntatori(id).versioni
    assert.equal(voci.length, 100)
    for (const voce of voci) assert.deepEqual(dopo.ispezionaVersione(id, voce.versione, voce).documento, doc(voce.versione))
    return { byte: dopo.occupazione().byte, millisecondi: performance.now() - inizio }
  }
  const compresso = lettura()
  assert.equal(existsSync(grezzo(m, dati[1].documento)), false)
  assert.equal(await m.mettiJson(doc(2)), dati[1].documento)
  assert.equal(m.occupazione().byte, compresso.byte)
  await dopo.ripristinaOggetti()
  const originale = lettura()
  assert.equal(dopo.occupazione().versioniCompresse, 0)
  assert.ok(originale.byte > compresso.byte)
  t.diagnostic(JSON.stringify({ originale, compresso }))
  const nuovamente = apri()
  await nuovamente.comprimiStorico()
  assert.equal(nuovamente.occupazione().byte, compresso.byte)
  assert.equal((await nuovamente.leggiVersione(id, 2)).ok, true)
  await nuovamente.segnaAttiva(id, 2)
  assert.equal((await apri().leggiVersione(id, 2)).ok, true)
})

test('DISK-02 esclusi prima, attiva, buona, quarantena, attesa, prove e oggetti condivisi', async t => {
  const { m, registro } = banco(t, { tetti: { ...TETTI, versioniPrimaDellArchivio: 10 } })
  const v = [null]
  for (let n = 1; n <= 10; n++) v.push(await aggiungi(m, n))
  await aggiungi(m, 1, doc(7), altra)
  await m.segnaAttiva(id, 2)
  await m.segnaBuona(id, 3)
  await m.quarantena(id, 4, 'prova')
  await registro.aggiungi({ tipo: 'creazione.inAttesa', idCreazione: id, versione: 5 })
  await registro.aggiungi({ tipo: 'creazione.evidenza', idCreazione: id, versione: 6, evidenze: [v[6].documento] })
  for (let n = 11; n <= 18; n++) await aggiungi(m, n)
  for (const n of [1,2,3,4,5,6,7]) assert.ok(existsSync(grezzo(m, v[n].documento)), 'v' + n)
  assert.ok(existsSync(archivio(m, v[8].documento)))
  assert.equal(m.puntatori(id).versioni.length, 18)
  assert.deepEqual(m.prendiJson(v[8].documento), doc(8))
  assert.deepEqual((await m.leggiVersione(altra, 1)).documento, doc(7))
  assert.ok(registro.verifica().ok)
})

test('DISK-02 la manutenzione riapre il registro esistente anche senza porta di scrittura', async t => {
  const { cartellaDati, m, registro } = banco(t)
  await aggiungi(m, 1)
  const v = await aggiungi(m, 2)
  await aggiungi(m, 3)
  await aggiungi(m, 4)
  await registro.aggiungi({ tipo: 'creazione.inAttesa', idCreazione: id, versione: 2 })
  const manutenzione = creaMagazzino({ cartellaDati, tetti: { ...TETTI, versioniPrimaDellArchivio: 2 } })
  await manutenzione.comprimiStorico()
  assert.ok(existsSync(grezzo(m, v.documento)))
  assert.equal(manutenzione.occupazione().versioniCompresse, 1)
  assert.equal(manutenzione.rimuoviOggetto, undefined)
})

test('DISK-02 ripresa tra pubblicazione e rimozione, duplicati e archivio corrotto', async t => {
  const { m, apri } = banco(t, { tetti: { ...TETTI, versioniPrimaDellArchivio: 2 } })
  await aggiungi(m, 1)
  const v = await aggiungi(m, 2)
  const raw = grezzo(m, v.documento), gz = archivio(m, v.documento)
  const byte = readFileSync(raw)
  await aggiungi(m, 3)
  const prima = m.occupazione().byte
  writeFileSync(raw, byte)
  writeFileSync(gz + '.tmp', 'interrotto')
  const dopo = apri()
  assert.equal(dopo.occupazione().byte, prima + byte.length)
  await dopo.comprimiStorico()
  assert.equal(dopo.occupazione().byte, prima)
  assert.equal(existsSync(raw), false)
  const buono = readFileSync(gz)
  for (const errore of [buono.subarray(0, 12), gzipSync(Buffer.from('altro contenuto'))]) {
    writeFileSync(gz, errore)
    assert.equal(dopo.ispezionaVersione(id, 2).codice, 'improntaDiversa')
    await assert.rejects(async () => await dopo.ripristinaOggetti(), e => ['Z_BUF_ERROR', 'improntaDiversa'].includes(e.code))
    assert.equal(existsSync(raw), false)
    assert.equal(dopo.puntatori(id).versioni.length, 3)
  }
  writeFileSync(gz, buono)
  assert.deepEqual((await dopo.leggiVersione(id, 2)).documento, doc(2))
  assert.equal(statSync(gz).size, buono.length)
})

test('DISK-02 decompressione limitata e firma originale obbligatoria', async () => {
  const { verificaArchivio } = await import('../src/evoluzione/compressione.mjs')
  const { createHash } = await import('node:crypto')
  const originale = Buffer.alloc(65536, 97)
  const imp = 'sha256:' + createHash('sha256').update(originale).digest('hex')
  const gz = gzipSync(originale)
  assert.deepEqual(verificaArchivio(gz, imp, originale.length), originale)
  assert.throws(() => verificaArchivio(gz, imp, 1024), { code: 'ERR_BUFFER_TOO_LARGE' })
  assert.throws(() => verificaArchivio(gz, 'sha256:' + '0'.repeat(64)), { code: 'improntaDiversa' })
})

test('DISK-02 eliminazione esplicita, rifiuto di riferimenti superstiti e di impronte estranee', async t => {
  const { m } = banco(t)
  const v = await aggiungi(m, 1)
  await assert.rejects(async () => await m.rimuoviOggetto('../fuori'), { code: 'improntaNonValida' })
  await assert.rejects(async () => await m.rimuoviOggetto(v.documento), { code: 'versioneProtetta' })
  assert.ok((await m.leggiVersione(id, 1)).ok)
})
