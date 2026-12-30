// Creations settings, the signature row, judge 22/12: the check only looks; the key and the software signature have their own question.
// The server is fake: no chip, no window. The answers copy the shape of GET|POST /api/v1/creazioni/gestione/firmatore.
import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const GB = 1024 ** 3
const url = '/api/v1/creazioni/gestione/impostazioni'
const urlFirma = '/api/v1/creazioni/gestione/firmatore'
const NUOVA = { stato:'non-scelto', avviso:null, motivo:null, scelte:[], custodia:null, chiaveRegistrata:false }
const REGISTRATA = { ...NUOVA, chiaveRegistrata:true }
const SPARITA = { ...NUOVA, stato:'chiave-assente', motivo:'chiave-assente' }
const TPM = { ...REGISTRATA, stato:'tpm', custodia:'tpm' }
const SENZA_CHIP = { ...NUOVA, stato:'tpm-errore', avviso:{ en:'TPM', it:'TPM' }, motivo:'tpm-assente', scelte:['riprova','software'] }
const SPENTO = { ...SENZA_CHIP, motivo:'tpm-servizio-spento' }
const SOFTWARE = { ...NUOVA, stato:'firmatore-software', motivo:'ripiego-scelto', custodia:'software' }
const REGISTRATA_MUTA = { ...SENZA_CHIP, motivo:'chiave-tpm-registrata', scelte:['riprova'], chiaveRegistrata:true }
const OCCUPATO = { ...SENZA_CHIP, motivo:'tpm-errore', scelte:[] }
const poi = async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve)) }
const tecniche = /TPM|DPAPI|BIOS|firmware|hash|ES256|chiave-|undefined|\bnull\b|evoluzione\./iu

async function banco(t, { firma = NUOVA, lingua = 'en', gesto, salva, remoto = false } = {}) {
  const d = documento(), prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k,v] of Object.entries({ document:d, matchMedia:() => ({ matches:remoto }) })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const gesti = [], server = { firma }
  const dati = { schema:'talos.evoluzione.preferenze.v1', accesa:true, proposte:true, proposteEffettive:true, fermate:0,
    revisione:'sha256:'+'a'.repeat(64), finestraPC:!remoto, disco:{ byte:GB, tetto:5*GB, versioniCompresse:0 }, preferenze:[] }
  const ui = creaImpostazioniCreazioni({ contenitore:d.body, soloPc:() => remoto,
    apiGet:async s => structuredClone(s === url ? dati : server.firma),
    apiPost:async (s,corpo) => {
      if (s === urlFirma) { assert.equal(corpo.conferma,true); gesti.push(corpo.scelta); return structuredClone(await gesto(server,corpo.scelta)) }
      await salva?.()
      Object.assign(dati,corpo.modifiche)
      return structuredClone(dati)
    } })
  t.after(() => ui.smontaImpostazioni())
  await ui.aggiornaImpostazioni()
  await poi()
  const q = s => d.body.querySelector(s)
  return { gesti, server, q, testo:() => q('[data-firma]').textContent, premi:async s => { clic(q(s)); await poi() },
    tasti:() => ['controlla','crea','software'].filter(a => q('[data-azione=firma-'+a+']')) }
}

test('FIRMA-16 · each state offers only its own buttons and says it simply, in both languages', async t => {
  const attesi = [
    [NUOVA,['crea'],/no signature key.*until you create one/i,/nessuna chiave.*finché non la crei/i],
    [SPARITA,['crea'],/no signature key.*until you create one/i,/nessuna chiave.*finché non la crei/i],
    [REGISTRATA,['controlla'],/not been checked.*only if you choose it/i,/non è stata controllata.*solo se la scegli tu/i],
    [SENZA_CHIP,['controlla','software'],/no security chip.*until you choose/i,/non ha un chip di sicurezza.*finché non scegli/i],
    [SPENTO,['controlla','software'],/not answering.*until you choose/i,/non risponde.*finché non scegli/i],
    [REGISTRATA_MUTA,['controlla'],/not answering/i,/non risponde/i],
    [OCCUPATO,['crea'],/not answering/i,/non risponde/i],
    [TPM,[],/security chip/i,/chip di sicurezza/i],
  ]
  for (const [firma,tasti,en,it] of attesi) for (const [lingua,frase] of [['en',en],['it',it]]) {
    const b = await banco(t,{ firma,lingua }), nome = firma.motivo+' '+firma.stato+' '+lingua
    assert.match(b.testo(),frase,nome)
    assert.doesNotMatch(b.testo(),tecniche)
    assert.doesNotMatch(b.testo(),/TALOS signs with software|TALOS firma con il solo software/i)
    assert.deepEqual(b.tasti(),tasti,nome)
    assert.deepEqual(b.gesti,[])
  }
})

test('FIRMA-17 · «create the key» asks first: cancelled nothing is sent, confirmed one gesture is sent', async t => {
  for (const [lingua,tasto,domanda] of [['en',/Create the key on this PC/,/security chip/],['it',/Crea la chiave su questo PC/,/chip di sicurezza/]]) {
    const b = await banco(t,{ lingua, gesto:server => server.firma = TPM })
    assert.match(b.q('[data-azione=firma-crea]').textContent,tasto)
    await b.premi('[data-azione=firma-crea]')
    assert.match(b.q('dialog').textContent,domanda)
    assert.doesNotMatch(b.q('dialog').textContent,tecniche)
    await b.premi('[data-azione=chiudi]')
    assert.equal(b.q('dialog'),null)
    assert.deepEqual(b.gesti,[])
    await b.premi('[data-azione=firma-crea]')
    const conferma = b.q('[data-azione=firma-conferma]')
    clic(conferma); clic(conferma)
    await poi()
    assert.deepEqual(b.gesti,['crea'])
    assert.equal(b.q('[data-firma]').dataset.firma,'tpm')
  }
})

test('FIRMA-18 · the check sends «controlla», opens no question, and a missing key leads to «create»', async t => {
  const b = await banco(t,{ firma:REGISTRATA, gesto:server => server.firma = SPARITA })
  await b.premi('[data-azione=firma-controlla]')
  assert.equal(b.q('dialog'),null)
  assert.deepEqual(b.gesti,['controlla'])
  assert.deepEqual(b.tasti(),['crea'])
  assert.equal(b.q('[data-firma] .errore'),null)
  const muta = await banco(t,{ firma:REGISTRATA_MUTA, gesto:() => REGISTRATA_MUTA })
  await muta.premi('[data-azione=firma-controlla]')
  assert.deepEqual(muta.gesti,['controlla'],'with a key on this PC no button of the page can create another')
  assert.match(muta.q('[data-firma] .errore').textContent,/same result/i)
})

test('FIRMA-19 · no chip: the software signature only after its question; cancelled or clicked twice it is never sent twice', async t => {
  const b = await banco(t,{ gesto:(server,scelta) => server.firma = scelta === 'software' ? SOFTWARE : SENZA_CHIP })
  await b.premi('[data-azione=firma-crea]')
  await b.premi('[data-azione=firma-conferma]')
  assert.deepEqual(b.gesti,['crea'])
  assert.deepEqual(b.tasti(),['controlla','software'])
  await b.premi('[data-azione=firma-software]')
  assert.match(b.q('dialog').textContent,/weaker.*until you close TALOS/i)
  await b.premi('[data-azione=chiudi]')
  assert.deepEqual(b.gesti,['crea'])
  await b.premi('[data-azione=firma-software]')
  const conferma = b.q('[data-azione=firma-conferma]')
  clic(conferma); clic(conferma)
  await poi()
  assert.deepEqual(b.gesti,['crea','software'])
  assert.match(b.testo(),/software only/i)
  await b.premi('[data-azione=firma-controlla]')
  assert.ok(b.q('dialog'),'going back to the chip asks first')
  assert.deepEqual(b.gesti,['crea','software'])
  await b.premi('[data-azione=firma-conferma]')
  assert.deepEqual(b.gesti,['crea','software','riprova'])
})

test('FIRMA-20 · creations switched off with the question open: the yes closes it, sends nothing and says why', async t => {
  for (const [firma,tasto] of [[NUOVA,'crea'],[SENZA_CHIP,'software'],[SENZA_CHIP,'controlla']])
    for (const [lingua,frase] of [['en',/creations are off.*nothing has changed/i],['it',/creazioni sono spente.*non è cambiato niente/i]]) {
      let libera
      const b = await banco(t,{ firma, lingua, gesto:() => TPM, salva:() => new Promise(resolve => { libera = resolve }) })
      clic(b.q('[data-sw=ev]'))
      await b.premi('[data-azione=firma-'+tasto+']')
      libera()
      await poi()
      await b.premi('[data-azione=firma-conferma]')
      assert.deepEqual(b.gesti,[],tasto)
      assert.equal(b.q('dialog'),null)
      assert.match(b.q('[data-firma] .errore').textContent,frase)
    }
})

test('FIRMA-22 · a chip seen before that does not answer now is silent, it did not refuse, in both languages', async t => {
  for (const [lingua,frase] of [['en',/not answering/i],['it',/non risponde/i]]) {
    const b = await banco(t,{ firma:{ ...SENZA_CHIP, motivo:'tpm-visto' }, lingua })
    assert.match(b.testo(),frase)
    assert.doesNotMatch(b.testo(),tecniche)
    assert.deepEqual(b.tasti(),['controlla','software'])
  }
})

test('FIRMA-23 · a double yes with creations on never says that they are off, neither while the chip answers nor after', async t => {
  let libera
  const b = await banco(t,{ gesto:server => new Promise(resolve => { libera = () => resolve(server.firma = TPM) }) })
  await b.premi('[data-azione=firma-crea]')
  const conferma = b.q('[data-azione=firma-conferma]')
  clic(conferma); clic(conferma)
  await poi()
  assert.deepEqual(b.gesti,['crea'])
  assert.equal(b.q('[data-firma] .errore'),null)
  libera()
  await poi()
  assert.equal(b.q('[data-firma]').dataset.firma,'tpm')
  assert.equal(b.q('[data-firma] .errore'),null)
})

test('FIRMA-24 · a chip key that takes over from the software signature is said aloud, in both languages; a known one is not', async t => {
  const COMPARSA = { ...TPM, motivo:'chiave-comparsa', avviso:{ en:'TPM', it:'TPM' } }
  for (const [lingua,titolo,frase] of [['en',/now signs with the security chip/i,/no longer with software/i],['it',/ora firma con il chip di sicurezza/i,/non più con il software/i]]) {
    const b = await banco(t,{ firma:SENZA_CHIP, lingua, gesto:server => server.firma = COMPARSA })
    await b.premi('[data-azione=firma-software]')
    await b.premi('[data-azione=firma-conferma]')
    assert.deepEqual(b.gesti,['software'])
    assert.match(b.testo(),titolo)
    assert.match(b.testo(),frase)
    assert.doesNotMatch(b.testo(),tecniche)
    assert.ok(b.q('[data-firma] [role=status]'),'a screen reader hears it too')
    assert.deepEqual(b.tasti(),[])
    const nota = await banco(t,{ firma:TPM, lingua })
    assert.doesNotMatch(nota.testo(),titolo)
    assert.match(nota.testo(),lingua === 'en' ? /never leaves it/i : /non ne esce mai/i)
  }
})

test('FIRMA-21 · from the phone there is no button at all, whatever the state', async t => {
  for (const firma of [NUOVA,SENZA_CHIP]) {
    const b = await banco(t,{ firma, remoto:true })
    assert.deepEqual(b.tasti(),[])
    assert.equal(b.q('[data-firma]').dataset.firma,'pc')
  }
})
