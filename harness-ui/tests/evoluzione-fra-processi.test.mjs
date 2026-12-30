// Evolution store and ledger shared by several TALOS processes on one data folder (adversarial review of d3354a564, 16/12).
// D1: history appends from segnaAttiva/segnaBuona/quarantena must not lose lines. D2: the ledger chain must stay valid.
// D4: a junction inside `creazioni` is never followed out of the store. V6: the 1 MiB cap counts bytes, not UTF-16 units.
// F4d: a quarantine with an id in other letter case never touches the real creation and answers like an unknown id.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { creaServizioCreazioni } from '../src/evoluzione/servizio.mjs'
import { creaMagazzino } from '../src/evoluzione/magazzino.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'
import { manifestoV1 } from './aiuto/manifesto-v1.mjs'

const SCRITTORE = fileURLToPath(new URL('./aiuto/evoluzione-scrittore-concorrente.mjs', import.meta.url))
const doc = { createSurface: { components: [{ id: 'root', component: 'Pagina', titolo: 'Prova' }] } }
const N = 6, K = 200

function cartella(t) {
  const c = mkdtempSync(join(tmpdir(), 'talos-ev-fp-'))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}

async function scrittori(modo, cartellaDati, id) {
  const esiti = await Promise.all(Array.from({ length: N }, () => new Promise((fatto, errore) => {
    const p = spawn(process.execPath, [SCRITTORE, modo, cartellaDati, String(K), id], { stdio: ['ignore', 'pipe', 'inherit'] })
    let uscita = ''
    p.stdout.on('data', (b) => { uscita += b })
    p.on('error', errore)
    p.on('exit', () => { try { fatto(JSON.parse(uscita)) } catch (e) { errore(e) } })
  })))
  for (const errore of esiti.flatMap((x) => x.errori)) console.error(`[${modo}] refused to its writer, ${errore}`)
  return esiti.reduce((t, x) => ({ ok: t.ok + x.ok, cambiato: t.cambiato + x.cambiato, altro: t.altro + x.altro }), { ok: 0, cambiato: 0, altro: 0 })
}

test('EV-FP-01 (D1) history lines written by six processes at once are all kept', async (t) => {
  const cartellaDati = cartella(t)
  const id = 'crz_corsa0001'
  await creaMagazzino({ cartellaDati }).aggiungiVersione(id, { manifesto: manifestoV1({}, doc), documento: doc })
  const conto = await scrittori('storia', cartellaDati, id)
  assert.deepEqual(conto, { ok: N * K, cambiato: 0, altro: 0 })
  const s = creaMagazzino({ cartellaDati }).storia(id)
  assert.equal(s.scartate, 0)
  assert.equal(s.troncata, false)
  assert.equal(s.voci.filter((v) => v.tipo === 'buona').length, N * K, 'no line lost')
})

test('EV-FP-02 (D2) the ledger chain stays valid when six processes append at once', async (t) => {
  const cartellaDati = cartella(t)
  const conto = await scrittori('registro', cartellaDati, 'crz_corsa0002')
  const r = creaRegistro({ cartellaDati })
  const v = r.verifica()
  assert.deepEqual({ ok: v.ok, rotte: v.rotte.length }, { ok: true, rotte: 0 })
  assert.doesNotThrow(() => r.fotografia())
  assert.equal(conto.altro, 0)
  assert.equal(v.righe, conto.ok, 'every accepted append is one line')
  assert.equal(conto.ok, N * K, 'the tail is re-read under the lock: nobody is refused')
})

test('EV-FP-03 (D4) a junction inside creazioni is never followed out of the store', { skip: process.platform !== 'win32' }, async (t) => {
  const base = cartella(t)
  const id = 'crz_fuori0001'
  const fuori = join(base, 'fuori', id)
  mkdirSync(fuori, { recursive: true })
  const riga = JSON.stringify({ tipo: 'versione', versione: 1, manifesto: 'sha256:' + '0'.repeat(64), documento: null }) + '\n'
  writeFileSync(join(fuori, 'storia.jsonl'), riga)
  const dati = join(base, 'dati')
  const giunzione = join(dati, 'evoluzione', 'creazioni', id)
  mkdirSync(join(dati, 'evoluzione', 'creazioni'), { recursive: true })
  execFileSync('cmd', ['/c', 'mklink', '/J', giunzione, fuori], { stdio: 'ignore' })
  t.after(() => { if (existsSync(giunzione)) execFileSync('cmd', ['/c', 'rmdir', giunzione], { stdio: 'ignore' }) })
  const m = creaMagazzino({ cartellaDati: dati })
  assert.equal(m.puntatori(id).versioni.length, 0, 'nothing is read through the junction')
  await assert.rejects(async () => await m.segnaBuona(id, 1), { code: 'versioneSconosciuta' })
  await assert.rejects(async () => await m.segnaAttiva(id, 1), { code: 'versioneSconosciuta' })
  assert.equal(readFileSync(join(fuori, 'storia.jsonl'), 'utf8'), riga, 'nothing is written through the junction')
})

test('EV-FP-04 (V6) a non-ASCII record under 1 MiB in characters but over it in bytes is refused', async (t) => {
  const m = creaMagazzino({ cartellaDati: cartella(t) })
  const id = 'crz_accenti01'
  const criteri = Array.from({ length: 200 }, () => 'è'.repeat(4000))
  assert.ok(JSON.stringify(criteri).length < 1024 ** 2 && Buffer.byteLength(JSON.stringify(criteri)) > 1024 ** 2)
  await assert.rejects(async () => await m.aggiungiVersione(id, { manifesto: manifestoV1({ criteri }, doc), documento: doc }),
    (e) => e.code === 'creazioneTroppoGrande')
  assert.equal(existsSync(join(m.cartella, 'creazioni', id)), false)
})

test('EV-FP-05 (F4d) a quarantine with an id in other letter case leaves the real creation alone, like an unknown id', async (t) => {
  const m = creaServizioCreazioni({ cartellaDati: cartella(t) }).magazzino
  const vero = 'crz_maiusc001', altro = 'crz_MAIUSC001', nessuno = 'crz_nessuno01'
  await m.aggiungiVersione(vero, { manifesto: manifestoV1({}, doc), documento: doc })
  const prima = readFileSync(join(m.cartella, 'creazioni', vero, 'storia.jsonl'), 'utf8')
  const esito = async (id) => { try { return { ok: true, p: await m.quarantena(id, 1, 'prova') } } catch (e) { return { ok: false, code: e.code } } }
  const ignoto = await esito(nessuno)
  assert.deepEqual(await esito(altro), ignoto)
  assert.deepEqual(ignoto, { ok: false, code: 'versioneSconosciuta' })
  assert.equal(existsSync(join(m.cartella, 'creazioni', nessuno)), false, 'no folder for a version that does not exist (D5)')
  assert.equal(readFileSync(join(m.cartella, 'creazioni', vero, 'storia.jsonl'), 'utf8'), prima)
  assert.deepEqual(m.puntatori(vero).quarantena, [])
})

test('EV-FP-06 (D7) a patience that is not a finite number of milliseconds is refused at once, never an endless wait', async (t) => {
  const cartellaDati = cartella(t)
  for (const attesaLockMs of [Number.NaN, '20000', -1, Infinity]) {
    assert.throws(() => creaMagazzino({ cartellaDati, attesaLockMs }), TypeError, String(attesaLockMs))
    await assert.rejects(async () => await creaRegistro({ cartellaDati, attesaLockMs }).aggiungi({ tipo: 'prova' }), TypeError, String(attesaLockMs))
  }
})
