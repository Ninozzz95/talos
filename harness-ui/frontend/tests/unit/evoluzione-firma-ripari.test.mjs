// Creations settings, the signature row: what must hold when something changes while the person is choosing, or the server answers badly.
// The server is fake: no chip, no window. The answers copy the shape of GET|POST /api/v1/creazioni/gestione/firmatore.
import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const GB = 1024 ** 3
const url = '/api/v1/creazioni/gestione/impostazioni'
const urlFirma = '/api/v1/creazioni/gestione/firmatore'
const NON_SCELTO = { stato:'non-scelto', avviso:null, motivo:null, scelte:[], custodia:null, chiaveRegistrata:true }
const TPM = { stato:'tpm', avviso:null, motivo:null, scelte:[], custodia:'tpm' }
const RIFIUTATA = { stato:'tpm-errore', avviso:{ en:'TPM', it:'TPM' }, motivo:'chiave-tpm-rifiutata', scelte:['riprova','software'], custodia:null }
const IGNOTA = { stato:'chip-in-pausa', avviso:null, motivo:null, scelte:['riprova','software'], custodia:null }
const ACCESE = { schema:'talos.evoluzione.preferenze.v1', accesa:true, proposte:true, proposteEffettive:true, fermate:0,
  revisione:'sha256:'+'a'.repeat(64), finestraPC:true, disco:{ byte:GB, tetto:5*GB, versioniCompresse:0 }, preferenze:[] }
const MAI_ACCESE = { schema:'talos.evoluzione.accensione.v1', accesa:false, avviso:null, revisione:'sha256:'+'a'.repeat(64), finestraPC:true }
const poi = async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve)) }

/** `gesto` answers the signature request, `salva` waits before a saved preference is answered. */
async function banco(t, { firma = NON_SCELTO, lingua = 'en', stato = ACCESE, gesto, salva } = {}) {
  const d = documento(), prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k,v] of Object.entries({ document:d, matchMedia:() => ({ matches:false }) })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const letture = [], gesti = [], server = { firma }, dati = structuredClone(stato)
  const ui = creaImpostazioniCreazioni({ contenitore:d.body,
    apiGet:async s => { letture.push(s); return structuredClone(s === url ? dati : server.firma) },
    apiPost:async (s,corpo) => {
      if (s === urlFirma) { gesti.push(corpo.scelta); return structuredClone(await gesto(server,corpo)) }
      await salva?.()
      Object.assign(dati,corpo.modifiche)
      return structuredClone(dati)
    } })
  t.after(() => ui.smontaImpostazioni())
  await ui.aggiornaImpostazioni()
  await poi()
  const q = s => d.body.querySelector(s)
  return { letture, gesti, server, q, riga:() => q('[data-firma]'), premi:async s => { clic(q(s)); await poi() } }
}
function attesa() {
  let libera
  const promessa = new Promise(resolve => { libera = resolve })
  return { promessa, libera }
}

test('FIRMA-10 · creations switched off while the question is open: the yes sends nothing to the chip', async t => {
  const { promessa, libera } = attesa()
  const b = await banco(t,{ firma:RIFIUTATA, salva:() => promessa, gesto:() => TPM })
  clic(b.q('[data-sw=ev]')) // the save is on its way
  await b.premi('[data-azione=firma-software]')
  const conferma = b.q('[data-azione=firma-conferma]')
  assert.ok(conferma)
  libera()
  await poi()
  assert.equal(b.q('[data-sw=ev]').getAttribute('aria-checked'),'false')
  assert.equal(conferma.isConnected,true,'the question is still there: only the state of the page can stop the yes')
  clic(conferma)
  await poi()
  assert.deepEqual(b.gesti,[])
})

test('FIRMA-11 · creations off since the start: the signer is not asked, at the opening nor after the switch', async t => {
  const b = await banco(t,{ stato:MAI_ACCESE })
  assert.ok(b.q('[data-sw=ev]'),'the small panel is really drawn')
  await b.premi('[data-sw=ev]')
  assert.equal(b.q('[data-sw=ev]').getAttribute('aria-checked'),'true')
  assert.deepEqual(b.letture,[url])
  assert.equal(b.riga(),null)
})

test('FIRMA-12 · a state this page does not know is never drawn and never offers the software signature', async t => {
  const b = await banco(t,{ firma:IGNOTA })
  assert.deepEqual(b.letture,[url,urlFirma])
  assert.equal(b.riga(),null)
  assert.equal(b.q('[data-azione=firma-software]'),null)
  const dopo = await banco(t,{ gesto:() => IGNOTA })
  await dopo.premi('[data-azione=firma-controlla]')
  assert.equal(dopo.riga().dataset.firma,'non-scelto')
  assert.equal(dopo.q('[data-azione=firma-software]'),null)
  assert.match(dopo.q('[data-firma] .errore').textContent,/could not be checked/i)
})

test('FIRMA-13 · one gesture at a time: every click while the chip is answering is lost', async t => {
  for (const firma of [NON_SCELTO,RIFIUTATA]) {
    const { promessa, libera } = attesa()
    const b = await banco(t,{ firma, gesto:async server => { await promessa; return server.firma = TPM } })
    const insisti = async () => {
      for (const s of ['[data-azione=firma-controlla]','[data-azione=firma-software]','[data-azione=firma-conferma]']) {
        const n = b.q(s)
        if (n) { clic(n); clic(n); await poi() }
      }
    }
    await insisti()
    await insisti()
    assert.equal(b.gesti.length,1,firma.stato)
    libera()
    await poi()
    assert.equal(b.riga().dataset.firma,'tpm')
  }
})

test('FIRMA-14 · the answer is lost but the chip did accept: the page reads the state again and shows the true one', async t => {
  const b = await banco(t,{ firma:RIFIUTATA, gesto:server => { server.firma = TPM; throw new Error('network') } })
  await b.premi('[data-azione=firma-controlla]')
  await b.premi('[data-azione=firma-conferma]')
  assert.deepEqual(b.letture,[url,urlFirma,urlFirma])
  assert.equal(b.riga().dataset.firma,'tpm')
  assert.match(b.riga().textContent,/security chip/i)
  assert.equal(b.q('[data-azione=firma-software]'),null)
})

test('FIRMA-15 · the chip refuses again: the row says that nothing changed, in both languages', async t => {
  for (const [lingua,frase] of [['en',/same result/i],['it',/stesso risultato/i]]) {
    const b = await banco(t,{ firma:RIFIUTATA, lingua, gesto:() => RIFIUTATA })
    assert.equal(b.q('[data-firma] .errore'),null)
    await b.premi('[data-azione=firma-controlla]')
    await b.premi('[data-azione=firma-conferma]')
    const esito = b.q('[data-firma] .errore')
    assert.ok(esito,lingua)
    assert.match(esito.textContent,frase)
    assert.equal(esito.getAttribute('role'),'alert')
    assert.deepEqual(b.gesti,['riprova'])
  }
})
