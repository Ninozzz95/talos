/* 0.2.10, 22/12: who signed is read in the history (evoluzione/registro.jsonl, `firma.custodia === 'software'`), not in the file of the
 * software key. Three answers: yes, no, «not known» (`null`: the history cannot be read, or a part of it is missing). With the software
 * file gone and a key in the chip, the switch is never silent. Real register and real door over a fake chip. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { chiaveDelDispositivo } from '../src/evoluzione/firme.mjs'
import { creaRegistro } from '../src/evoluzione/registro.mjs'
import { apriPorta, nuovoAvvio, scena } from './aiuto/evoluzione-chip-finto.mjs'

const file = (dati, nome) => join(dati, 'evoluzione', nome)
const storia = dati => file(dati, 'registro.jsonl'), software = dati => file(dati, 'firmatore-software.json')
const torna = chip => { chip.guasto = null; chip.dentro = chip.nuova() }
const breve = r => [r.stato, r.motivo, r.softwareUsato]
const SI = ['tpm', 'chiave-comparsa', true], NO = ['tpm', 'chiave-comparsa', false], NON_SO = ['tpm', 'chiave-comparsa', null], ZITTO = ['tpm', null, undefined]

/** `firmate` steps signed with software, after `senza` steps without a signature. */
async function conLaStoria(t, { senza = 0, firmate = 0 }) {
  const s = scena(t)
  const registro = creaRegistro({ cartellaDati: s.dati, firmatore: () => s.porta.firmatore() })
  for (let i = 0; i < senza; i++) await registro.aggiungi({ tipo: 'prova.senzaFirma', i })
  await s.porta.scegli('crea')
  await s.porta.scegli('software')
  for (let i = 0; i < firmate; i++) assert.equal((await registro.aggiungi({ tipo: 'prova.passo', i })).firma.custodia, 'software')
  return { ...s, registro }
}
async function alProssimoAvvio(s, gesto = 'controlla') {
  torna(s.chip)
  const M = await nuovoAvvio(), porta = apriPorta(s.dati, s.chip, M)
  return { r: await porta.scegli(gesto), porta, M }
}
const cambia = (dati, fai) => writeFileSync(storia(dati), fai(readFileSync(storia(dati), 'utf8')))
const mezzaUltima = testo => testo.slice(0, testo.lastIndexOf('\n', testo.length - 2) + 40)

const FILE_SOFTWARE = {
  'intact': () => {},
  'deleted': dati => rmSync(software(dati)),
  'replaced by another key': dati => writeFileSync(software(dati), JSON.stringify({ ...JSON.parse(readFileSync(software(dati), 'utf8')), chiave: 'dispositivo:altra' })),
  'unreadable': dati => writeFileSync(software(dati), '{'),
}

for (const [nome, tocca] of Object.entries(FILE_SOFTWARE)) {
  for (const gesto of ['controlla', 'crea']) {
    test(`EVC5-1 software signed, its file ${nome}, ${gesto} at the next start finds a key: «yes», never silent`, async t => {
      const s = await conLaStoria(t, { firmate: 1 })
      tocca(s.dati)
      const { r, M } = await alProssimoAvvio(s, gesto)
      assert.deepEqual(breve(r), SI)
      assert.deepEqual(r.avviso, M.AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE)
    })
  }

  test(`EVC5-1 the only step signed with software is cut in half, the software file ${nome}: «not known», never silent`, async t => {
    const s = await conLaStoria(t, { senza: 1, firmate: 1 })
    cambia(s.dati, mezzaUltima)
    tocca(s.dati)
    const { r, M } = await alProssimoAvvio(s)
    assert.deepEqual(breve(r), NON_SO)
    assert.deepEqual(r.avviso, M.AVVISO_CHIAVE_COMPARSA_STORIA_INCERTA)
  })
}

test('EVC5-1 a step cut in half after one signed with software: still «yes»', async t => {
  const s = await conLaStoria(t, { firmate: 2 })
  cambia(s.dati, mezzaUltima)
  assert.deepEqual(breve((await alProssimoAvvio(s)).r), SI)
})

const TAGLI = {
  'the first step is missing': testo => testo.slice(testo.indexOf('\n') + 1),
  'a step in the middle is missing': testo => testo.split('\n').filter((_, i) => i !== 1).join('\n'),
  'a step in the middle is not readable': testo => testo.split('\n').map((riga, i) => (i === 1 ? '{' : riga)).join('\n'),
}
for (const [nome, taglia] of Object.entries(TAGLI)) {
  test(`EVC5-1 no software in what is left of the history, but ${nome}: «not known»`, async t => {
    const s = await conLaStoria(t, { senza: 3 })
    cambia(s.dati, taglia)
    assert.deepEqual(breve((await alProssimoAvvio(s)).r), NON_SO)
  })
}

test('EVC5-1 the half step was dropped when the next one was written: the history says so, and it stays «not known»', async t => {
  const s = await conLaStoria(t, { senza: 1, firmate: 1 })
  cambia(s.dati, mezzaUltima)
  assert.equal((await creaRegistro({ cartellaDati: s.dati }).aggiungi({ tipo: 'prova.dopo' })).codaRecuperata, true)
  assert.deepEqual(breve((await alProssimoAvvio(s)).r), NON_SO)
})

test('EVC5-1 a whole history without software: «no» when software had been chosen, and nothing at all when it never was', async t => {
  assert.deepEqual(breve((await alProssimoAvvio(await conLaStoria(t, { senza: 2 }))).r), NO)
  const s = scena(t, null)
  await creaRegistro({ cartellaDati: s.dati }).aggiungi({ tipo: 'prova.senzaFirma' })
  assert.deepEqual(breve(await s.porta.scegli('crea')), ZITTO, 'the first key of this PC')
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }) // the fake chip has no signature to give
  const colChip = { chiave: chiaveDelDispositivo(publicKey), custodia: 'tpm', firma: b => sign('sha256', b, { key: privateKey, dsaEncoding: 'ieee-p1363' }) }
  assert.equal((await creaRegistro({ cartellaDati: s.dati, firmatore: () => colChip }).aggiungi({ tipo: 'prova.passo' })).firma.custodia, 'tpm')
  rmSync(file(s.dati, 'chiavi-tpm-di-questo-pc.json'))
  assert.deepEqual(breve((await alProssimoAvvio(s)).r), ZITTO, 'steps signed by the chip are not steps signed with software')
})

test('EVC5-1 software chosen in this start, its file deleted, nothing signed yet: the switch is said', async t => {
  const { dati, chip, porta } = await conLaStoria(t, {})
  rmSync(software(dati))
  torna(chip)
  assert.deepEqual(breve(await porta.scegli('controlla')), NO)
})

test('EVC5-1 it is said once: the same key at a later start is silent, even with a damaged history', async t => {
  const s = await conLaStoria(t, { firmate: 1 })
  assert.deepEqual(breve((await alProssimoAvvio(s)).r), SI)
  appendFileSync(storia(s.dati), '{')
  assert.deepEqual(breve(await apriPorta(s.dati, s.chip, await nuovoAvvio()).scegli('controlla')), ZITTO)
})

test('EVC5-1 the third phrase, in both languages, is neither a yes nor a no', () => {
  const { AVVISO_CHIAVE_COMPARSA: mai, AVVISO_CHIAVE_COMPARSA_DOPO_SOFTWARE: dopo, AVVISO_CHIAVE_COMPARSA_STORIA_INCERTA: boh } = FIRMATORE
  for (const [l, nonSo, altre] of [['en', /does not know whether software/u, /as before|already signed|No step had been|history shows no step/iu],
    ['it', /non sa se il software/u, /come prima|già firmati|Nessun passaggio era|non risulta nessun passaggio/iu]]) {
    assert.match(boh[l], nonSo)
    assert.doesNotMatch(boh[l], altre)
    assert.equal(new Set([mai[l], dopo[l], boh[l]]).size, 3)
  }
})

test('EVC5-1 the «no» speaks only for the history: it never says that software had signed nothing', () => {
  const { en, it } = FIRMATORE.AVVISO_CHIAVE_COMPARSA
  assert.match(en, /The history shows no step signed with software\.$/u)
  assert.match(it, /Nella storia non risulta nessun passaggio firmato con il software\.$/u)
})
