/* 0.2.10, repair 3: once the register says «deleted», the files go away whatever interrupts the first try. The next start finishes the
 * job by itself, as many times as needed, never touches what another creation uses, and leaves everything alone when it is not sure. */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs, { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { creaPorteDellEvoluzione } from '../src/evoluzione/servizio.mjs'
import { riprendiEliminazioni } from '../src/evoluzione/eliminazione.mjs'
import { creaGestioneCreazioni } from '../src/evoluzione/gestione.mjs'
import { TETTI } from '../src/evoluzione/tetti.mjs'
import { salvaV1 } from './aiuto/manifesto-v1.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const ID = 'crz_daeliminare', ALTRA = 'crz_cherimane'
const politicaCreazione = () => ({ livelloAccesso: 'accesso-pieno' })

/** Every file with its content: «untouched» means byte by byte. The lock's own files are not part of the store. */
function fotografia(cartella) {
  const file = readdirSync(cartella, { recursive: true, withFileTypes: true }).filter(x => x.isFile() && !x.name.startsWith('quota.sqlite'))
  return Object.fromEntries(file.map(x => join(x.parentPath, x.name)).sort().map(p => [p, readFileSync(p, 'base64')]))
}
const documentoDi = (id, n, testo) => ({ createSurface: { surfaceId: `${id}.principale.${n}.pagina.1`, components: [{ id: 'root', component: 'Text', text: testo }] } })

/** Two creations in one store: the first is archived and shares its document with the second, which names it as evidence. */
async function scena(t) {
  const cartellaDati = mkdtempSync(join(tmpdir(), 'talos-ripresa-'))
  const aperti = []
  const avvisi = []
  t.mock.method(console, 'error', (...a) => { avvisi.push(a.join(' ')) })
  t.after(async () => { for (const p of aperti) await p.ferma(); rimuoviCartellaDiProva(cartellaDati) })
  const s = { cartellaDati, avvisi, accesa: true }
  /** One start of Evolution on this folder; resolves when its background work is over. */
  s.apri = async () => {
    const p = creaPorteDellEvoluzione({ cartellaDati, accesoOra: () => s.accesa })
    aperti.push(p)
    await p.servizio.svuota()
    return p
  }
  const p = await s.apri()
  const { magazzino: m, gestione } = p.servizio
  await salvaV1(m, ID, { documento: documentoDi(ID, 1, 'da togliere') })
  const [v] = m.puntatori(ID).versioni
  await gestione.scrivi(gestione.fotografia(ID), 'controllata', gestione.fotografia(ID).versioneDi(1), {})
  await salvaV1(m, ALTRA, { manifesto: { prove: { fascicolo: v.documento, esito: 'verde', controlli: 0 } }, documento: documentoDi(ALTRA, 1, 'resta') })
  await gestione.scrivi(gestione.fotografia(ALTRA), 'controllata', gestione.fotografia(ALTRA).versioneDi(1), {})
  await gestione.scrivi(gestione.fotografia(ID), 'archiviata', gestione.fotografia(ID).scelta, {})
  const oggetto = imp => join(m.cartella, 'oggetti', imp.replace(':', '-'))
  Object.assign(s, { m, gestione, servizio: p.servizio, documento: oggetto(v.documento), manifesto: oggetto(v.manifesto),
    storia: join(m.cartella, 'creazioni', ID, 'storia.jsonl'), storiaAltra: join(m.cartella, 'creazioni', ALTRA, 'storia.jsonl'),
    registro: join(cartellaDati, 'evoluzione', 'registro.jsonl'), file: () => fotografia(cartellaDati) })
  assert.equal(gestione.fotografia(ID).riga.stato, 'ARCHIVIATA')
  assert.ok(existsSync(s.documento) && existsSync(s.manifesto))
  return s
}
/** The register says «deleted» and nothing else happened: TALOS stopped before the first file. */
const soloLaRiga = s => s.gestione.scrivi(s.gestione.fotografia(ID), 'eliminata', s.gestione.fotografia(ID).scelta, {})
const ripulita = s => {
  assert.equal(existsSync(s.manifesto), false)
  assert.equal(existsSync(s.storia), false)
  assert.equal(existsSync(s.documento), true, 'the other creation names it')
}

/** The person's «Delete permanently»; `risposta` is their yes. Resolves with the events the chat hears. */
async function elimina(s, primaDelSi = () => {}) {
  const eventi = []
  let rispondi
  const risposta = new Promise(r => { rispondi = r })
  const c = s.gestione.fotografia(ID, politicaCreazione)
  await s.gestione.comando(ID, 'elimina-per-sempre', { versione: c.scelta.versione, impronta: c.scelta.impronta, revisione: c.riga.revisione },
    { politicaCreazione, accesoOra: () => true, richiediRipresaCreazione: () => ({ ok: true, risposta, onEvento: e => eventi.push(e) }) })
  primaDelSi()
  rispondi(true)
  await s.servizio.svuota()
  return eventi
}

/** Another program holds these files: Windows refuses to remove them. Returns how to let them go. */
function tieniOccupati(t, percorsi) {
  const finti = ['rmSync', 'unlinkSync'].map(nome => {
    const vera = fs[nome]
    return t.mock.method(fs, nome, (percorso, ...resto) => {
      if (percorsi.includes(percorso)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
      return vera(percorso, ...resto)
    })
  })
  syncBuiltinESMExports()
  const lascia = () => { for (const f of finti) f.mock.restore(); syncBuiltinESMExports() }
  t.after(lascia)
  return lascia
}

test('EVC3-3 stopped before the first file: the next start finishes, and starting again changes nothing', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  const altra = readFileSync(s.storiaAltra, 'utf8')
  await s.apri()
  ripulita(s)
  assert.equal(readFileSync(s.storiaAltra, 'utf8'), altra)
  assert.equal(s.m.ispezionaVersione(ALTRA, 1).ok, true)
  const dopo = s.file()
  await s.apri()
  await s.apri()
  assert.deepEqual(s.file(), dopo)
  assert.deepEqual(s.avvisi, [])
})

test('EVC3-3 stopped halfway through the objects: the rest goes at the next start', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  rmSync(s.manifesto)
  await s.apri()
  ripulita(s)
  assert.deepEqual(s.avvisi, [])
})

test('EVC3-3 half a clean-up never blocks the other creations', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  rmSync(s.manifesto)
  await s.m.comprimiStorico()
  await salvaV1(s.m, 'crz_nuovanuova', { documento: documentoDi('crz_nuovanuova', 1, 'nuova') })
  assert.equal(s.m.ispezionaVersione('crz_nuovanuova', 1).ok, true)
})

test('EVC3-3 half a clean-up never blocks the deletion of another creation', async t => {
  const s = await scena(t)
  const { gestione } = s
  await gestione.scrivi(gestione.fotografia(ALTRA), 'eliminata', gestione.fotografia(ALTRA).scelta, {})
  rmSync(join(s.m.cartella, 'oggetti', s.m.puntatori(ALTRA).versioni[0].manifesto.replace(':', '-')))
  assert.deepEqual((await elimina(s)).map(e => e.name), ['talos.creazione.eliminata'])
  assert.equal(existsSync(s.storia) || existsSync(s.manifesto) || existsSync(s.documento), false)
})

test('EVC3-3 with Evolution off nothing starts', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  const prima = s.file()
  s.accesa = false
  await s.apri()
  assert.deepEqual(s.file(), prima)
})

test('EVC3-3 an archived creation nobody deleted stays whole', async t => {
  const s = await scena(t)
  const prima = s.file()
  await s.apri()
  assert.deepEqual(s.file(), prima)
  assert.deepEqual(s.avvisi, [])
})

for (const [nome, rovina] of [
  ['its history has a broken line', s => appendFileSync(s.storia, 'rotta\n')],
  ['its history stops halfway', s => appendFileSync(s.storia, '{"tipo":"vers')],
  ['its history is empty', s => writeFileSync(s.storia, '')],
  ['its history is gone and its files are still there', s => rmSync(s.storia)],
  ['the history of another creation has a broken line', s => appendFileSync(s.storiaAltra, 'rotta\n')],
  ['the history of another creation is gone', s => rmSync(s.storiaAltra)],
  ['the history of another creation lost its last version', async s => {
    const prima = readFileSync(s.storiaAltra)
    await salvaV1(s.m, ALTRA, { documento: documentoDi(ALTRA, 2, 'seconda') })
    await s.gestione.scrivi(s.gestione.fotografia(ALTRA), 'controllata', s.gestione.fotografia(ALTRA).versioneDi(2), {})
    writeFileSync(s.storiaAltra, prima)
  }],
]) test('EVC3-3 not sure, so nothing is deleted and it is written down: ' + nome, async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  await rovina(s)
  const prima = s.file()
  await s.apri()
  assert.deepEqual(s.file(), prima)
  assert.equal(s.avvisi.length, 1)
  assert.match(s.avvisi[0], /^\[evoluzione\] .*crz_daeliminare/u)
})

for (const [nome, quale] of [['of the objects', ['oggetti']], ['of the creations', ['creazioni']], ['of this creation', ['creazioni', ID]]])
  test('EVC3-3 the folder ' + nome + ' is now a link to somewhere else: nothing is deleted through it', async t => {
    const s = await scena(t)
    await soloLaRiga(s)
    const qui = join(s.m.cartella, ...quale), altrove = join(s.cartellaDati, 'altrove')
    renameSync(qui, altrove)
    symlinkSync(altrove, qui, 'junction')
    const prima = fotografia(altrove)
    await s.apri()
    assert.deepEqual(fotografia(altrove), prima)
    assert.equal(existsSync(s.manifesto), true)
    assert.equal(s.avvisi.length, 1)
  })

for (const [nome, coda] of [['cut halfway', '{"schema":'], ['broken', 'rotta\n']])
  test('EVC3-3 a register ' + nome + ' starts no clean-up', async t => {
    const s = await scena(t)
    await soloLaRiga(s)
    appendFileSync(s.registro, coda)
    const prima = s.file()
    await s.apri()
    assert.deepEqual(s.file(), prima)
  })

for (const [nome, quali] of [['the first object', s => [s.manifesto]], ['the history', s => [s.storia]]])
  test('EVC3-3 after the yes the disk refuses ' + nome + ': the chat hears «deleted, still to clean up» and the next start does it', async t => {
    const s = await scena(t)
    const lascia = tieniOccupati(t, quali(s))
    const eventi = await elimina(s)
    assert.deepEqual(eventi.map(e => [e.name, e.value.idCreazione, e.value.daRipulire]), [['talos.creazione.eliminata', ID, true]])
    assert.equal(s.gestione.fotografia(ID), null, 'deleted for good')
    assert.equal(s.avvisi.length, 1)
    lascia()
    await s.apri()
    ripulita(s)
    assert.equal(s.avvisi.length, 1)
  })

test('EVC3-3 a deletion that goes through says so plainly and leaves nothing to clean up', async t => {
  const s = await scena(t)
  const eventi = await elimina(s)
  assert.deepEqual(eventi.map(e => [e.name, 'daRipulire' in e.value]), [['talos.creazione.eliminata', false]])
  ripulita(s)
  assert.deepEqual(s.avvisi, [])
})

test('EVC3-3 an error before the register says «deleted» is still a failed approval, and nothing is touched', async t => {
  const s = await scena(t)
  let prima
  const eventi = await elimina(s, () => { appendFileSync(s.storiaAltra, 'rotta\n'); prima = s.file() })
  assert.deepEqual(eventi.map(e => e.name), ['talos.creazione.approvazioneFallita'])
  assert.deepEqual(s.file(), prima)
})

/** The second creation, whose document nobody else names, deleted in the register and nowhere else. */
async function soloLaRigaDellAltra(s) {
  const [v] = s.m.puntatori(ALTRA).versioni
  const sua = [v.manifesto, v.documento].map(imp => join(s.m.cartella, 'oggetti', imp.replace(':', '-')))
  await s.gestione.scrivi(s.gestione.fotografia(ALTRA), 'eliminata', s.gestione.fotografia(ALTRA).scelta, {})
  assert.deepEqual([...sua, s.storiaAltra].map(p => existsSync(p)), [true, true, true])
  return sua
}
/** The clean-up of the next start, with one of its ports replaced. */
const riprendi = (s, porte) => riprendiEliminazioni({ magazzino: s.m, registro: s.servizio.registro, operativeOra: () => true, ...porte })

test('EVC3-3 a document nobody else names goes away too, not only the manifest', async t => {
  const s = await scena(t)
  const sua = await soloLaRigaDellAltra(s)
  await s.apri()
  assert.deepEqual([...sua, s.storiaAltra].map(p => existsSync(p)), [false, false, false])
  assert.deepEqual([s.manifesto, s.documento, s.storia].map(p => existsSync(p)), [true, true, true], 'the creation nobody deleted')
  assert.deepEqual(s.avvisi, [])
})

test('EVC3-3 a creation deleted and cleaned long ago does not stop the clean-up of the next one', async t => {
  const s = await scena(t)
  await soloLaRigaDellAltra(s)
  await s.apri()
  assert.equal(existsSync(s.storiaAltra), false)
  await soloLaRiga(s)
  await s.apri()
  assert.deepEqual([s.manifesto, s.documento, s.storia].map(p => existsSync(p)), [false, false, false], 'nobody names the document any more')
  assert.deepEqual(s.avvisi, [])
})

test('EVC3-3 a register read cut short deletes nothing, even if the register is whole again a moment later', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  const intero = readFileSync(s.registro)
  appendFileSync(s.registro, '{"schema":')
  const foto = s.servizio.registro.fotografia()
  assert.equal(foto.troncata, true)
  const prima = s.file()
  await riprendi(s)
  assert.deepEqual(s.file(), prima)
  writeFileSync(s.registro, intero)
  const riparato = s.file()
  await riprendi(s, { registro: { fotografia: () => foto } })
  assert.deepEqual(s.file(), riparato)
  assert.deepEqual(s.avvisi, [])
  await s.apri()
  ripulita(s)
})

test('EVC3-3 the folder of this creation becomes a link and the store does not notice: nothing is deleted through it', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  const qui = join(s.m.cartella, 'creazioni', ID), altrove = join(s.cartellaDati, 'altrove')
  const storia = s.m.storia(ID)
  renameSync(qui, altrove)
  symlinkSync(altrove, qui, 'junction')
  const prima = s.file()
  await riprendi(s, { magazzino: { ...s.m, storia: id => id === ID ? storia : s.m.storia(id) } })
  assert.deepEqual(s.file(), prima)
  assert.equal(existsSync(join(altrove, 'storia.jsonl')), true)
  assert.equal(s.avvisi.length, 1)
})

test('EVC3-3 with Evolution off the register is not even read', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  let letture = 0
  await riprendi(s, { operativeOra: () => false, registro: { fotografia: () => { letture++; return s.servizio.registro.fotografia() } } })
  assert.equal(letture, 0)
})

test('EVC3-3 Evolution turned off between two creations: the second one waits for the next start', async t => {
  const s = await scena(t)
  await soloLaRiga(s)
  const sua = await soloLaRigaDellAltra(s)
  await riprendi(s, { operativeOra: () => existsSync(s.storia) })
  assert.equal(existsSync(s.storia), false, 'the first one was finished')
  assert.deepEqual([...sua, s.storiaAltra].map(p => existsSync(p)), [true, true, true])
  await s.apri()
  assert.deepEqual([...sua, s.storiaAltra].map(p => existsSync(p)), [false, false, false])
})

test('EVC3-3 a store that cannot refuse a shared object is never asked to remove one', async t => {
  const s = await scena(t)
  const { registro, preferenze, submit, inSottofondo } = s.servizio
  const gestione = creaGestioneCreazioni({ registro, preferenze, submit, inSottofondo, tetti: TETTI, oraMs: Date.now,
    magazzino: { ...s.m, rimuoviOggetto: undefined } })
  const eventi = await elimina({ ...s, gestione })
  assert.deepEqual(eventi.map(e => [e.name, 'daRipulire' in e.value]), [['talos.creazione.eliminata', false]])
  ripulita(s)
  assert.equal(s.m.ispezionaVersione(ALTRA, 1).ok, true)
})
