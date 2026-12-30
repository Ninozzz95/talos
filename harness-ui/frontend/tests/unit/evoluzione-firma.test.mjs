// Creations settings, the signature row: where the key lives, the software signature, the two exits after a refusal.
// The server is fake: no chip, no window. The answers copy the shape of GET|POST /api/v1/creazioni/gestione/firmatore.
import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const GB = 1024 ** 3
const poi = () => new Promise(resolve => setImmediate(resolve))
const url = '/api/v1/creazioni/gestione/impostazioni'
const urlFirma = '/api/v1/creazioni/gestione/firmatore'
const NON_SCELTO = { stato:'non-scelto', avviso:null, motivo:null, scelte:[], custodia:null, chiaveRegistrata:true }
const TPM = { stato:'tpm', avviso:null, motivo:null, scelte:[], custodia:'tpm' }
const SOFTWARE = { stato:'firmatore-software', avviso:{ en:'x', it:'x' }, motivo:'tpm-assente', scelte:[], custodia:'software' }
const RIFIUTATA = { stato:'tpm-errore', avviso:{ en:'TPM', it:'TPM' }, motivo:'chiave-tpm-rifiutata', scelte:['riprova','software'], custodia:null }
const MUTO = { ...RIFIUTATA, motivo:'tpm-errore', scelte:['riprova'] }
const SENZA = { stato:'senza-firma', avviso:{ en:'x', it:'x' }, motivo:'piattaforma', scelte:[], custodia:null }

async function banco(t, { firma = NON_SCELTO, remoto = false, telefono = false, lingua = 'en', accesa = true, schema, post } = {}) {
  const d = documento()
  const prima = linguaCorrenteDiT()
  impostaLingua(lingua)
  t.after(() => impostaLingua(prima))
  for (const [k,v] of Object.entries({ document:d, matchMedia:() => ({ matches:telefono }) })) {
    const vecchio = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (vecchio === undefined) delete globalThis[k]; else globalThis[k] = vecchio })
  }
  const letture = [], scritture = []
  const server = { firma }
  const dati = { schema:schema ?? 'talos.evoluzione.preferenze.v1', accesa, proposte:true, proposteEffettive:accesa, fermate:0,
    revisione:'sha256:'+'a'.repeat(64), finestraPC:!remoto, disco:{ byte:GB, tetto:5*GB, versioniCompresse:0 }, preferenze:[] }
  const ui = creaImpostazioniCreazioni({ contenitore:d.body, soloPc:() => remoto,
    apiGet:async s => {
      letture.push(s)
      if (s === url) return structuredClone(dati)
      assert.equal(s,urlFirma)
      if (server.firma instanceof Error) throw server.firma
      return structuredClone(server.firma)
    },
    apiPost:async (s,corpo) => {
      scritture.push([s,corpo])
      if (s === url) { Object.assign(dati,corpo.modifiche); return structuredClone(dati) }
      return post(server,corpo)
    } })
  t.after(() => ui.smontaImpostazioni())
  await ui.aggiornaImpostazioni()
  await poi()
  const q = s => d.body.querySelector(s)
  return { ...ui, letture, scritture, server, q, riga:() => q('[data-firma]'), premi:async s => { clic(q(s)); await poi(); await poi() } }
}
const tecniche = /TPM|DPAPI|BIOS|firmware|hash|ES256|chiave-tpm|undefined|null|evoluzione\./iu
const azioni = b => ['controlla','software'].filter(a => b.q('[data-azione=firma-'+a+']'))

test('FIRMA-01 · each state has its own simple words, in both languages, with only the exits it really has', async t => {
  const attesi = [
    [NON_SCELTO,['controlla'],/not been checked/i,/non è stata controllata/i],
    [TPM,[],/security chip/i,/chip di sicurezza/i],
    [SOFTWARE,['controlla'],/software only.*Windows account/i,/solo software.*account Windows/i],
    [RIFIUTATA,['controlla','software'],/did not accept.*did not switch/i,/non ha accettato.*non è passato/i],
    [MUTO,['controlla'],/not answering/i,/non risponde/i],
    [{ ...TPM, firmaMancata:true },['controlla'],/stopped/i,/si è fermata/i],
    [SENZA,[],/cannot sign/i,/non può firmare/i],
  ]
  for (const [firma,tasti,en,it] of attesi) for (const [lingua,frase] of [['en',en],['it',it]]) {
    const b = await banco(t,{ firma,lingua })
    const testo = b.riga().textContent
    assert.match(testo,frase,firma.stato+' '+lingua)
    assert.doesNotMatch(testo,tecniche)
    assert.deepEqual(azioni(b),tasti,firma.stato+' '+lingua)
    assert.deepEqual(b.scritture,[],'opening the page never sends a gesture')
  }
})

test('FIRMA-02 · the first check is a gesture: one call, then the row says where the key lives', async t => {
  const b = await banco(t,{ post:(server) => server.firma = TPM })
  await b.premi('[data-azione=firma-controlla]')
  assert.deepEqual(b.scritture,[[urlFirma,{ scelta:'controlla',conferma:true }]])
  assert.match(b.riga().textContent,/security chip/)
  assert.deepEqual(azioni(b),[])
})

test('FIRMA-03 · after a refusal both exits ask first; closing the sheet changes nothing', async t => {
  const b = await banco(t,{ firma:RIFIUTATA, post:(server,{ scelta }) => server.firma = scelta === 'software' ? SOFTWARE : RIFIUTATA })
  for (const a of ['controlla','software']) {
    await b.premi('[data-azione=firma-'+a+']')
    assert.ok(b.q('dialog'),a)
    assert.doesNotMatch(b.q('dialog').textContent,tecniche)
    await b.premi('[data-azione=chiudi]')
    assert.equal(b.q('dialog'),null)
    assert.deepEqual(b.scritture,[])
  }
  await b.premi('[data-azione=firma-software]')
  assert.match(b.q('dialog').textContent,/until you close TALOS/)
  await b.premi('[data-azione=firma-conferma]')
  assert.deepEqual(b.scritture,[[urlFirma,{ scelta:'software',conferma:true }]])
  assert.equal(b.q('dialog'),null)
  assert.match(b.riga().textContent,/software only/i)
})

test('FIRMA-04 · a retry refused again keeps the refusal: never the software signature by itself', async t => {
  const b = await banco(t,{ firma:RIFIUTATA, post:() => { throw new Error('409') } })
  await b.premi('[data-azione=firma-controlla]')
  await b.premi('[data-azione=firma-conferma]')
  assert.deepEqual(b.scritture,[[urlFirma,{ scelta:'riprova',conferma:true }]])
  assert.match(b.riga().textContent,/did not accept/)
  assert.match(b.q('[data-firma] .errore').textContent,/could not be checked/i)
  assert.deepEqual(azioni(b),['controlla','software'])
})

test('FIRMA-05 · two clicks while the chip answers send one gesture', async t => {
  let libera
  const b = await banco(t,{ post:(server) => new Promise(resolve => { libera = () => { server.firma = TPM; resolve(TPM) } }) })
  const tasto = b.q('[data-azione=firma-controlla]')
  clic(tasto); clic(tasto)
  await poi()
  assert.equal(b.q('[data-azione=firma-controlla]').disabled,true)
  clic(b.q('[data-azione=firma-controlla]'))
  await b.premi('[data-sw=prop]') // the rest of the page is redrawn meanwhile: the button stays off
  assert.equal(b.q('[data-azione=firma-controlla]').disabled,true)
  assert.equal(b.scritture.filter(([s]) => s === urlFirma).length,1)
  libera()
  await poi(); await poi()
  assert.match(b.riga().textContent,/security chip/)
})

test('FIRMA-06 · from the phone (the server answers 403) nothing is asked and the row says why', async t => {
  for (const [lingua,frase] of [['en',/check it or change it in Settings on the PC/],['it',/dalle Impostazioni sul PC/]]) {
    const b = await banco(t,{ firma:new Error('SOLO_SU_QUESTO_PC'), remoto:true, telefono:true, lingua })
    assert.match(b.riga().textContent,frase)
    assert.deepEqual(b.letture,[url])
    assert.deepEqual(azioni(b),[])
    assert.equal(b.q('[role=alert]'),null)
  }
})

test('FIRMA-07 · no signer: the rest of the page works and no empty row is left', async t => {
  const b = await banco(t,{ firma:new Error('404') })
  assert.equal(b.riga(),null)
  assert.ok(b.q('[data-azione=limite]'))
  assert.equal(b.q('[role=alert]'),null)
})

test('FIRMA-08 · creations off since the start never ask for the signer; switched off by the person, the buttons are off', async t => {
  const mai = await banco(t,{ schema:'talos.evoluzione.accensione.v1',accesa:false })
  assert.deepEqual(mai.letture,[url])
  assert.equal(mai.riga(),null)
  const spente = await banco(t,{ accesa:false })
  assert.equal(spente.q('fieldset').disabled,true)
  await spente.premi('[data-azione=firma-controlla]')
  assert.deepEqual(spente.scritture,[])
})

test('FIRMA-09 · the row survives a change elsewhere on the page and the settings search finds it', async t => {
  const b = await banco(t,{ firma:SOFTWARE })
  await b.premi('[data-sw=prop]')
  assert.match(b.riga().textContent,/software only/i)
  const cerca = b.q('input')
  cerca.value = 'signature'
  cerca.dispatchEvent(new Event('input'))
  assert.equal(b.q('[data-evo-tab=creazioni]').hidden,false)
})
