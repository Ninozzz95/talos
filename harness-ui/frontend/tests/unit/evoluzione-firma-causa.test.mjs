// The signature row, last round of 22/12: the true cause written by the server, the software never in front when someone may have
// changed the key, and «no longer with software» only when software really signed. Fake server, fake DOM: no chip, no window.
import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const GB = 1024 ** 3
const url = '/api/v1/creazioni/gestione/impostazioni', urlFirma = '/api/v1/creazioni/gestione/firmatore'
const CAUSA = { en:'Someone may have changed it <img src=x>.', it:'Qualcuno potrebbe averla cambiata <img src=x>.' }
const BASE = { stato:'tpm-errore', avviso:{ en:'TPM', it:'TPM' }, motivo:'tpm-assente', scelte:['riprova','software'], custodia:null, chiaveRegistrata:false }
const SOFTWARE = { ...BASE, stato:'firmatore-software', motivo:'ripiego-scelto', scelte:[], custodia:'software' }
const poi = async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve)) }

async function banco(t, { firma, lingua = 'en' }) {
  const d = documento(), prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k,v] of Object.entries({ document:d, matchMedia:() => ({ matches:false }) })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const gesti = []
  const dati = { schema:'talos.evoluzione.preferenze.v1', accesa:true, proposte:true, proposteEffettive:true, fermate:0,
    revisione:'sha256:'+'a'.repeat(64), finestraPC:true, disco:{ byte:GB, tetto:5*GB, versioniCompresse:0 }, preferenze:[] }
  const ui = creaImpostazioniCreazioni({ contenitore:d.body, soloPc:() => false,
    apiGet:async s => structuredClone(s === url ? dati : firma),
    apiPost:async (s,corpo) => { assert.equal(s,urlFirma); gesti.push(corpo.scelta); return structuredClone(firma) } })
  t.after(() => ui.smontaImpostazioni())
  await ui.aggiornaImpostazioni()
  await poi()
  const q = s => d.body.querySelector(s)
  return { d, gesti, q, testo:() => q('[data-firma]').textContent, premi:async s => { clic(q(s)); await poi() } }
}

test('FIRMA-30 · the cause of the server is on the row, as text and never as HTML, in the language of the page', async t => {
  for (const firma of [{ ...BASE, causa:CAUSA },{ ...BASE, motivo:'tpm-errore', scelte:[], causa:CAUSA },{ ...SOFTWARE, causa:CAUSA }]) for (const lingua of ['en','it']) {
    const b = await banco(t,{ firma,lingua })
    assert.ok(b.testo().includes(CAUSA[lingua]),firma.stato+' '+lingua)
    assert.equal(b.q('[data-firma] img'),null)
  }
})

test('FIRMA-31 · without a usable cause (older server, wrong shape) the row is the one of before', async t => {
  const senza = (await banco(t,{ firma:BASE })).testo()
  for (const causa of [null,'text',{},{ en:7,it:7 },{ en:'',it:'' }]) assert.equal((await banco(t,{ firma:{ ...BASE,causa } })).testo(),senza)
})

for (const motivo of ['chiave-tpm-rifiutata','tpm-visto']) {
  test(`FIRMA-32 · ${motivo}: the sheet says the cause, «check the key» is in front and has the focus, the software is never the main button`, async t => {
    for (const [lingua,controlla,software] of [['en',/^Check the key$/,/software/i],['it',/^Controlla la chiave$/,/software/i]]) {
      const b = await banco(t,{ firma:{ ...BASE,motivo,causa:CAUSA },lingua })
      await b.premi('[data-azione=firma-software]')
      const foglio = b.q('dialog')
      assert.ok(foglio.textContent.includes(CAUSA[lingua]))
      const davanti = foglio.querySelectorAll('.pri')
      assert.equal(davanti.length,1)
      assert.match(davanti[0].textContent.trim(),controlla)
      assert.equal(b.d.activeElement,davanti[0])
      const conferma = b.q('[data-azione=firma-conferma]')
      assert.match(conferma.textContent,software)
      assert.equal(conferma.classList.contains('pri'),false)
      assert.deepEqual(b.gesti,[])
      clic(davanti[0])
      await poi()
      assert.deepEqual(b.gesti,['controlla'])
      assert.equal(b.q('dialog'),null)
    }
  })

  test(`FIRMA-32 · ${motivo}: the software stays possible, with its own click`, async t => {
    const b = await banco(t,{ firma:{ ...BASE,motivo,causa:CAUSA } })
    await b.premi('[data-azione=firma-software]')
    await b.premi('[data-azione=firma-conferma]')
    assert.deepEqual(b.gesti,['software'])
  })
}

test('FIRMA-33 · on a PC without a chip the sheet stays as it was: one main button, the software', async t => {
  const b = await banco(t,{ firma:{ ...BASE,causa:CAUSA } })
  await b.premi('[data-azione=firma-software]')
  const davanti = b.q('dialog').querySelectorAll('.pri')
  assert.equal(davanti.length,1)
  assert.equal(davanti[0].dataset.azione,'firma-conferma')
})

test('FIRMA-34 · the key appeared: «no longer with software» only when software had signed', async t => {
  const comparsa = { ...BASE, stato:'tpm', motivo:'chiave-comparsa', scelte:[], custodia:'tpm', chiaveRegistrata:true }
  for (const [lingua,prima,mai] of [['en',/no longer with software/,/The history shows no step signed with software\./],['it',/non più con il software/,/Nella storia non risulta nessun passaggio firmato con il software\./]]) {
    for (const firma of [comparsa,{ ...comparsa,softwareUsato:true }]) assert.match((await banco(t,{ firma,lingua })).testo(),prima)
    const testo = (await banco(t,{ firma:{ ...comparsa,softwareUsato:false },lingua })).testo()
    assert.match(testo,mai)
    assert.doesNotMatch(testo,prima)
  }
})

test('FIRMA-35 · the key appeared and the history is damaged: the row says it does not know, neither yes nor no', async t => {
  const firma = { ...BASE, stato:'tpm', motivo:'chiave-comparsa', scelte:[], custodia:'tpm', chiaveRegistrata:true, softwareUsato:null }
  for (const [lingua,nonSo,altre] of [['en',/TALOS does not know whether software had signed any step/,/no longer with software|No step had been signed|history shows no step/],
    ['it',/TALOS non sa se il software aveva firmato qualche passaggio/,/non più con il software|Nessun passaggio era stato|non risulta nessun passaggio/]]) {
    const testo = (await banco(t,{ firma,lingua })).testo()
    assert.match(testo,nonSo)
    assert.doesNotMatch(testo,altre)
  }
})
