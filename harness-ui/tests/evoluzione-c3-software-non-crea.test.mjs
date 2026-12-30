/* 0.2.10, judge 22/12, variant A: «Use the software signature» looks in the chip and never creates. A missing key means software only
 * after a refused creation of this start, only when the chip says it clearly; anything uncertain stops and says so. The real door of the
 * signer over a fake chip: no real key, no Windows helper. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdtempSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const cng = hresult => ({ ok: false, codice: 'cng', hresult })
const SENZA_CHIP = cng('0x8028400F'), ESISTE = cng('0x8009000F'), OCCUPATO = cng('0x80090030')
const MANCA = { ok: false, codice: 'chiave-assente' }

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' })
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64')
}
function cartella(t) {
  const c = mkdtempSync(join(tmpdir(), 'talos-ev-c3s-'))
  t.after(() => rimuoviCartellaDiProva(c))
  return c
}
/** A fake chip. `guasto` answers every key request (an answer, or a function of the action that may throw or give null for «healthy»);
 * `coda` are answers used once, first. `dentro` is the key it holds: only «crea» makes one. */
function chipFinto(guasto = SENZA_CHIP) {
  const nuova = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey
  const chip = { guasto, coda: [], dentro: null, chiamate: [], nuova,
    async esegui(azione, o = {}) {
      chip.chiamate.push(azione)
      if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`P:${o.ingresso}`).toString('base64') }
      if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(2) }
      if (chip.coda.length) return chip.coda.shift()
      const r = typeof chip.guasto === 'function' ? chip.guasto(azione) : chip.guasto
      if (r) return r
      if (azione === 'crea') chip.dentro ??= nuova()
      return chip.dentro ? { ok: true, creata: false, pubblica: blobDi(chip.dentro) } : MANCA
    } }
  return chip
}
const apriPorta = (cartellaDati, chip, M = FIRMATORE) => M.creaPortaDelFirmatore({ cartellaDati, esegui: chip.esegui, piattaforma: 'win32', attesaMs: 1 })
const fileSoftware = dati => join(dati, 'evoluzione', 'firmatore-software.json')
const registro = dati => join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json')
function scena(t, guasto) {
  const dati = cartella(t), chip = chipFinto(guasto)
  return { dati, chip, porta: apriPorta(dati, chip), software: () => existsSync(fileSoftware(dati)) }
}
let avvii = 0
const nuovoAvvio = () => import(`../src/evoluzione/firmatore.mjs?avvioC3=${(avvii += 1)}`)
const nessunRifiuto = e => e?.codice === 'nessun-rifiuto'
const breve = r => [r.stato, r.custodia]

test('EVC3-2 after a refused creation the chip is back without a key: software signature, and nothing is made in the chip', async t => {
  const { chip, porta, software } = scena(t)
  assert.equal((await porta.scegli('crea')).stato, 'tpm-errore')
  chip.guasto = null
  chip.chiamate.length = 0
  const r = await porta.scegli('software')
  assert.deepEqual([...breve(r), r.motivo, r.scelte, r.chiaveRegistrata], ['firmatore-software', 'software', 'ripiego-scelto', [], false])
  assert.deepEqual(r.avviso, FIRMATORE.AVVISO_SOFTWARE_SCELTO)
  assert.deepEqual(chip.chiamate, ['apri', 'proteggi'], 'it looks, then signs with software')
  assert.equal(chip.dentro, null)
  assert.equal(software(), true)
  assert.equal(porta.firmatore()?.custodia, 'software')
  // the same choice again: still nothing in the chip, and the same software key
  chip.chiamate.length = 0
  assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
  assert.deepEqual([chip.chiamate, chip.dentro], [['apri', 'svela'], null])
})

test('EVC3-2 the missing key as a code of Windows (0x80090016) after a refused creation: software signature', async t => {
  const { chip, porta } = scena(t)
  await porta.scegli('crea')
  chip.guasto = cng('0x80090016')
  assert.deepEqual(breve(await porta.scegli('software')), ['firmatore-software', 'software'])
  assert.equal(chip.chiamate.filter(a => a === 'crea').length, 1)
})

test('EVC3-2 after a refused check the chip is back without a key: no signature at all, the page asks for the key', async t => {
  const { chip, porta, software } = scena(t)
  await porta.scegli('controlla')
  chip.guasto = null
  chip.chiamate.length = 0
  const r = await porta.scegli('software')
  assert.deepEqual([...breve(r), r.chiaveRegistrata], ['chiave-assente', null, false])
  assert.deepEqual([chip.chiamate, chip.dentro, software(), porta.firmatore()], [['apri'], null, false, null])
  assert.equal((await porta.scegli('crea')).stato, 'tpm', 'the person then makes it with its own choice')
})

test('EVC3-2 the last look decides: a refused creation, then a refused check, then no key: «no key», not software', async t => {
  const { chip, porta, software } = scena(t)
  await porta.scegli('crea')
  await porta.scegli('controlla')
  chip.guasto = null
  assert.equal((await porta.scegli('software')).stato, 'chiave-assente')
  assert.deepEqual([chip.dentro, software()], [null, false])
})

test('EVC3-2 only a creation that was refused counts: a refused check, then a creation with no clear answer, then no key: not software', async t => {
  const { chip, porta, software } = scena(t)
  await porta.scegli('controlla')
  chip.guasto = OCCUPATO
  assert.equal((await porta.scegli('crea')).stato, 'tpm-errore')
  chip.guasto = null
  assert.equal((await porta.scegli('software')).stato, 'chiave-assente')
  assert.deepEqual([chip.dentro, software()], [null, false])
})

for (const primo of ['crea', 'controlla']) {
  test(`EVC3-2 after a refused «${primo}» the chip is back with its key: that key is used, and the person is told`, async t => {
    const { chip, porta, software } = scena(t)
    await porta.scegli(primo)
    chip.guasto = null
    const sua = chip.dentro = chip.nuova()
    chip.chiamate.length = 0
    const r = await porta.scegli('software')
    assert.deepEqual([...breve(r), r.motivo], ['tpm', 'tpm', 'chiave-comparsa'])
    assert.deepEqual(r.avviso, FIRMATORE.AVVISO_CHIAVE_COMPARSA)
    assert.deepEqual(chip.chiamate, ['apri'])
    assert.deepEqual([chip.dentro === sua, software()], [true, false])
  })

  test(`EVC3-2 after a refused «${primo}» the chip always refuses: the software signature, as chosen`, async t => {
    const { chip, porta, software } = scena(t)
    await porta.scegli(primo)
    chip.chiamate.length = 0
    for (const _ of [1, 2]) assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
    assert.deepEqual(chip.chiamate, ['apri', 'proteggi', 'apri', 'svela'])
    assert.equal(software(), true)
  })
}

// ── Condition a: an uncertain answer is never a missing key.
const INCERTE = {
  'busy': OCCUPATO,
  'not ready (PCP)': cng('0x80290401'),
  'locked out': cng('0x80280921'),
  'turned off': cng('0x80280006'),
  'access denied': cng('0x80070005'),
  'timed out': { ok: false, codice: 'tempo-scaduto' },
  'unknown code': cng('0x8009DEAD'),
  'no code at all': { ok: false, codice: 'cng' },
  'an empty answer': {},
  'the helper dies': () => { throw new Error('helper gone') },
}
for (const [nome, guasto] of Object.entries(INCERTE)) for (const primo of ['crea', 'controlla']) {
  test(`EVC3-3 ${nome}, after a refused «${primo}»: it stops and says so, no software signature, nor later by itself`, async t => {
    const { chip, porta, software } = scena(t)
    await porta.scegli(primo)
    chip.guasto = guasto
    chip.chiamate.length = 0
    const r = await porta.scegli('software')
    assert.deepEqual(breve(r), ['tpm-errore', null])
    assert.ok(r.avviso?.en && r.avviso?.it, 'the answer has its words in both languages')
    assert.deepEqual(new Set(chip.chiamate), new Set(['apri']))
    assert.deepEqual([software(), porta.firmatore()], [false, null])
    // the chip goes away again: the choice that did not work must not come back without a new gesture
    chip.guasto = SENZA_CHIP
    assert.equal((await porta.avvia()).stato, 'tpm-errore')
    assert.equal(software(), false)
  })
}

test('EVC3-3 uncertain first and «no key» after, in the same look: uncertain, no software signature', async t => {
  for (const prima of [OCCUPATO, cng('0x80070005'), { ok: false, codice: 'tempo-scaduto' }]) {
    const { chip, porta, software } = scena(t)
    await porta.scegli('crea')
    chip.guasto = null
    chip.coda = [prima]
    chip.chiamate.length = 0
    const r = await porta.scegli('software')
    assert.deepEqual([...breve(r), r.motivo], ['tpm-errore', null, 'risposta-incerta'], JSON.stringify(prima))
    assert.deepEqual(r.avviso, FIRMATORE.AVVISO_RISPOSTA_INCERTA)
    assert.deepEqual([chip.chiamate, software(), chip.dentro], [['apri', 'apri'], false, null])
    // asked again, the chip now answers clearly at once
    assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
  }
})

test('EVC3-3 the creation said «the key exists» (0x8009000F) and the look says «no key»: uncertain, whatever the order', async t => {
  const crea = r => a => a === 'crea' ? r : MANCA
  // the refusal first, then «exists»; «exists» first, then the refusal; «exists» among the attempts of one creation
  for (const [nome, prepara] of Object.entries({
    'refused, then exists': async ({ chip, porta }) => { await porta.scegli('crea'); chip.guasto = crea(ESISTE); await porta.scegli('riprova') },
    'exists, then refused': async ({ chip, porta }) => { chip.guasto = crea(ESISTE); await porta.scegli('crea'); chip.guasto = SENZA_CHIP; await porta.scegli('crea') },
    'exists among the attempts': async ({ chip, porta }) => { chip.coda = [ESISTE, { ok: false, codice: 'chiave-non-nel-tpm' }]; await porta.scegli('crea') },
  })) {
    const s = scena(t)
    await prepara(s)
    s.chip.guasto = crea(ESISTE)
    s.chip.chiamate.length = 0
    for (const _ of [1, 2]) {
      const r = await s.porta.scegli('software')
      assert.deepEqual([...breve(r), r.motivo, r.scelte], ['tpm-errore', null, 'risposta-incerta', ['riprova']], nome)
    }
    assert.deepEqual([s.chip.chiamate, s.software()], [['apri', 'apri'], false], nome)
    assert.equal((await s.porta.scegli('riprova')).stato, 'tpm-errore', nome)
    assert.equal(s.software(), false, nome)
  }
  const solo = scena(t, crea(ESISTE))
  assert.equal((await solo.porta.scegli('crea')).stato, 'tpm-errore')
  await assert.rejects(() => solo.porta.scegli('software'), nessunRifiuto, '«exists» alone is not a refusal')
  assert.equal(solo.software(), false)
})

test('EVC3-3 the key that «existed» has been opened since: the old doubt is over', async t => {
  const { dati, chip, porta } = scena(t, a => a === 'crea' ? ESISTE : MANCA)
  await porta.scegli('crea')
  chip.guasto = null
  assert.equal((await porta.scegli('riprova')).stato, 'tpm')
  unlinkSync(registro(dati))
  chip.guasto = SENZA_CHIP
  await porta.scegli('crea')
  chip.guasto = null
  chip.dentro = null
  assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
})

// ── Condition c: a key that appears after the software choice is never taken in silence.
test('EVC3-4 the key appears while software signs: the switch says so in both languages, once', async t => {
  for (const gesto of ['software', 'riprova', 'controlla', 'crea']) {
    const { chip, porta } = scena(t)
    await porta.scegli('crea')
    assert.equal((await porta.scegli('software')).stato, 'firmatore-software')
    chip.guasto = null
    chip.dentro = chip.nuova()
    const r = await porta.scegli(gesto)
    assert.deepEqual([...breve(r), r.motivo], ['tpm', 'tpm', 'chiave-comparsa'], gesto)
    assert.deepEqual(porta.stato().avviso, FIRMATORE.AVVISO_CHIAVE_COMPARSA, 'it stays there to be read')
    const dopo = await porta.scegli('controlla')
    assert.deepEqual([dopo.stato, dopo.avviso, dopo.motivo], ['tpm', null, null], 'a known key is not news')
  }
  const { en, it } = FIRMATORE.AVVISO_CHIAVE_COMPARSA
  assert.match(en, /signs with the key in the TPM.*not with software/isu)
  assert.match(it, /firma con la chiave nel TPM.*non con il software/isu)
})

test('EVC3-4 the next start: the key is there and the last start signed with software: the person reads it, then never again', async t => {
  const { dati, chip, porta } = scena(t)
  await porta.scegli('crea')
  await porta.scegli('software')
  chip.guasto = null
  chip.dentro = chip.nuova()
  const seconda = apriPorta(dati, chip, await nuovoAvvio())
  assert.deepEqual([seconda.stato().stato, seconda.stato().avviso], ['non-scelto', null])
  assert.equal((await seconda.scegli('controlla')).motivo, 'chiave-comparsa')
  const terza = apriPorta(dati, chip, await nuovoAvvio())
  const r = await terza.scegli('controlla')
  assert.deepEqual([r.stato, r.avviso, r.motivo], ['tpm', null, null])
})

test('EVC3-4 no software signature before: a key found or made in the chip needs no notice', async t => {
  for (const gesto of ['controlla', 'crea']) {
    const { chip, porta } = scena(t, null)
    if (gesto === 'controlla') chip.dentro = chip.nuova()
    const r = await porta.scegli(gesto)
    assert.deepEqual([r.stato, r.avviso, r.motivo], ['tpm', null, null], gesto)
  }
})

// ── Two gestures at once, another folder, another start.
test('EVC3-5 two software choices at once: one software key, none in the chip', async t => {
  const { chip, porta } = scena(t)
  await porta.scegli('crea')
  chip.guasto = null
  const r = await Promise.all([porta.scegli('software'), porta.scegli('software')])
  assert.deepEqual(r.map(breve), [['firmatore-software', 'software'], ['firmatore-software', 'software']])
  assert.equal(chip.chiamate.filter(a => a === 'proteggi').length, 1)
  assert.deepEqual([chip.chiamate.filter(a => a === 'crea').length, chip.dentro], [1, null])
})

test('EVC3-5 the software choice and a check at once: each in its turn, nothing made in the chip', async t => {
  const { chip, porta } = scena(t)
  await porta.scegli('crea')
  chip.guasto = null
  const r = await Promise.all([porta.scegli('software'), porta.scegli('controlla')])
  assert.deepEqual(r.map(x => x.stato), ['firmatore-software', 'chiave-assente'])
  assert.equal(chip.dentro, null)
})

test('EVC3-5 a refusal in one folder, or in an earlier start, opens nothing in another', async t => {
  const { dati, chip, porta } = scena(t)
  await porta.scegli('crea')
  chip.guasto = null
  const altra = cartella(t)
  chip.chiamate.length = 0
  await assert.rejects(() => apriPorta(altra, chip).scegli('software'), nessunRifiuto)
  const dopo = await nuovoAvvio()
  await assert.rejects(() => apriPorta(dati, chip, dopo).scegli('software'), nessunRifiuto)
  assert.deepEqual([chip.chiamate, existsSync(fileSoftware(altra)), existsSync(fileSoftware(dati))], [[], false, false])
})

// «Try again» repeats the last check or creation: a software choice in between does not change which one it was.
test('EVC3-2 «try again» after a refused creation and a software choice still creates', async t => {
  const { chip, porta } = scena(t)
  await porta.scegli('crea')
  await porta.scegli('software')
  chip.guasto = null
  assert.equal((await porta.scegli('riprova')).stato, 'tpm')
  assert.notEqual(chip.dentro, null)
})
