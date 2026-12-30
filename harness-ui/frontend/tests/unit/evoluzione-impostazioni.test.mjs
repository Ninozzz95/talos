import test from 'node:test'
import assert from 'node:assert/strict'
import { documento, clic } from './aiuto-dom-blocchi.mjs'
import { impostaLingua, linguaCorrenteDiT } from '../../src/components/lingua.js'
import { creaImpostazioniCreazioni } from '../../src/components/evoluzione-impostazioni.js'

const gb = 1024 ** 3
const poi = () => new Promise(resolve => setImmediate(resolve))
const cambio = (n,v) => { n.value = v; n.dispatchEvent(new Event('change')) }
const url = '/api/v1/creazioni/gestione/impostazioni'
const id = 'crz_abcdef12'
const rev = 'sha256:' + 'a'.repeat(64)
const target = { versione: 2, impronta: rev, revisione: rev }

async function banco(t, { remoto = false, telefono = false, byte = Math.round(1.2 * gb), get, post, api } = {}) {
  const d = documento()
  const lingua = linguaCorrenteDiT()
  impostaLingua('it')
  t.after(() => impostaLingua(lingua))
  for (const [k,v] of Object.entries({ document: d, matchMedia: () => ({ matches: telefono }) })) {
    const prima = globalThis[k]
    globalThis[k] = v
    t.after(() => { if (prima === undefined) delete globalThis[k]; else globalThis[k] = prima })
  }
  const richieste = [], sezioni = [], cambiamenti = []
  const dati = { schema:'talos.evoluzione.preferenze.v1', accesa:true, proposte:true, proposteEffettive:true,
    fermate:7, revisione:rev, finestraPC:!remoto, disco:{ byte, tetto:5*gb, versioniCompresse:0 },
    preferenze:[{...target,id,nome:'Deploy',icona:'rocket',aggiornaOgni:300},
      {...target,id:'crz_spese001',nome:'Spese',icona:'coin',mostraHome:true}] }
  const foto = () => structuredClone(dati)
  const ui = creaImpostazioniCreazioni({
    contenitore:d.body, scegliSezione:s=>sezioni.push(s), aggiornate:c=>cambiamenti.push(c), soloPc:()=>remoto,
    apiGet: async s => { assert.equal(s,url); if (api) return api(s); return get ? get(foto()) : foto() },
    apiPost: async (s,p) => {
      richieste.push([s,p])
      if(api)return api(s,p)
      if (post) return post(s,p)
      if (s.endsWith('/preferenze')) {
        Object.assign(dati.preferenze.find(c=>s.includes(c.id)),p.modifiche)
        return { preferenze:foto().preferenze }
      }
      if (p.limiteGB) dati.disco.tetto = gb*p.limiteGB
      Object.assign(dati,p.modifiche)
      dati.proposteEffettive=dati.accesa&&dati.proposte
      return foto()
    },
  })
  t.after(() => ui.smontaImpostazioni())
  if (!get) await ui.aggiornaImpostazioni()
  return { ...ui, richieste, sezioni, cambiamenti, q:s=>d.body.querySelector(s), tutti:s=>d.body.querySelectorAll(s), d }
}

test('SETTINGS-01 · dodici destinazioni reali, ricerca, switch, revisione e preferenza indipendente', async t => {
  const { q,tutti,richieste,sezioni,cambiamenti } = await banco(t)
  assert.equal(tutti('[data-evo-tab]').length,12)
  assert.equal(tutti('[data-evo-tab]').at(-1).dataset.evoTab,'creazioni')
  const cerca = q('input')
  cerca.value = 'consumo'
  cerca.dispatchEvent(new Event('input'))
  assert.deepEqual(tutti('[data-evo-tab]').filter(b=>!b.hidden).map(b=>b.dataset.evoTab),['costi'])
  clic(q('[data-evo-tab=costi]'))
  assert.deepEqual(sezioni,['costi'])
  clic(q('[data-sw=prop]'))
  await poi()
  clic(q('[data-sw=ev]'))
  await poi()
  assert.deepEqual(richieste,[[url,{revisione:rev,modifiche:{proposte:false}}],[url,{revisione:rev,modifiche:{accesa:false}}]])
  assert.equal(q('fieldset').disabled,true)
  assert.match(q('[data-evo-pannello]').textContent,/7 creazioni/)
  clic(q('[data-sw=home]'))
  clic(q('[data-azione=limite]'))
  assert.equal(q('dialog'),null)
  clic(q('[data-sw=ev]'))
  await poi()
  assert.equal(q('[data-sw=prop]').getAttribute('aria-checked'),'false')
  assert.equal(cambiamenti.length,3)
})

test('SETTINGS-02 · i soli campi dichiarati inviano il target di versione e mantengono le scelte', async t => {
  const { q,tutti,richieste,aggiornaImpostazioni } = await banco(t)
  assert.equal(tutti('.card .imp-riga .evo-segno').length,2)
  assert.ok(q('[data-frequenza]'),'deve esistere il selettore di frequenza')
  cambio(q('[data-frequenza]'),'900')
  await poi()
  assert.deepEqual(richieste[0],['/api/v1/creazioni/'+id+'/gestione/preferenze',{...target,modifiche:{aggiornaOgni:900}}])
  clic(q('[data-sw=home]'))
  await poi()
  assert.deepEqual(richieste[1],['/api/v1/creazioni/crz_spese001/gestione/preferenze',{...target,modifiche:{mostraHome:false}}])
  impostaLingua('en')
  await aggiornaImpostazioni()
  assert.equal(q('[data-frequenza]').value,'900')
  assert.equal(q('[data-sw=home]').getAttribute('aria-checked'),'false')
  assert.equal(q('[data-sw=ev]').getAttribute('aria-label'),'Creations')
})

test('DISK-01 · 79,99%, 80%, capacità, limite sotto il consumo e ripresa', async t => {
  const {q,richieste}=await banco(t,{byte:4*gb})
  assert.equal(q('[role=meter]').getAttribute('aria-valuenow'),'80')
  assert.match(q('.avviso').textContent,/80%/)
  clic(q('[data-azione=limite]'))
  clic(q('[data-gb="2"]'))
  await poi()
  assert.deepEqual(richieste[0],['/api/v1/creazioni/gestione/limite',{revisione:rev,limiteGB:2}])
  assert.equal(q('[role=meter] i').style.width,'100%')
  assert.match(q('[role=alert]').textContent,/Limite inferiore/)
  clic(q('[data-azione=limite]'))
  clic(q('[data-gb="10"]'))
  await poi()
  assert.match(q('.avviso').textContent,/Salvataggi ripresi/)
  assert.equal(q('[role=meter] i').style.width,'40%')
  for (const [byte,alert] of [[4*gb-1,false],[5*gb,true]]) {
    const altro=await banco(t,{byte})
    assert.equal(!!altro.q('.avviso'),alert)
    if(alert) assert.match(altro.q('.avviso').textContent,/Spazio esaurito/)
  }
})

test('SETTINGS-02 · il telefono confronta la quota senza modificarla, può spegnere e non riaccendere', async t => {
  const {q,tutti,richieste}=await banco(t,{telefono:true,remoto:true,byte:3*gb})
  assert.equal(tutti('[data-sezione] option').length,12)
  clic(q('[data-azione=limite]'))
  clic(q('[data-gb="2"]'))
  assert.match(q('dialog').textContent,/Anteprima del limite di 2 GB/)
  assert.ok(q('dialog [role=alert]'))
  clic(q('[data-azione=chiudi]'))
  assert.ok(q('[data-frequenza]'),'deve esistere il selettore di frequenza')
  cambio(q('[data-frequenza]'),'3600')
  assert.equal(q('[data-frequenza]').value,'300')
  assert.match(q('dialog').textContent,/Conferma sul PC/)
  clic(q('[data-azione=chiudi]'))
  clic(q('[data-sw=prop]'))
  await poi()
  clic(q('[data-sw=prop]'))
  assert.ok(q('dialog'))
  clic(q('[data-azione=chiudi]'))
  clic(q('[data-sw=ev]'))
  await poi()
  clic(q('[data-sw=ev]'))
  assert.ok(q('dialog'))
  assert.deepEqual(richieste.map(x=>x[1].modifiche),[{proposte:false},{accesa:false}])
})

test('SETTINGS-OFF-01 · una risposta tardiva non rimonta la pagina disattivata', async t => {
  const sospesa = Promise.withResolvers()
  const {aggiornaImpostazioni,smontaImpostazioni,d} = await banco(t,{get:async x=>{await sospesa.promise;return x}})
  const lettura = aggiornaImpostazioni()
  smontaImpostazioni()
  sospesa.resolve()
  await lettura
  assert.equal(d.body.children.length,0)
})

test('SETTINGS-01 · errore di scrittura esplicito, niente cambio ottimistico né doppio invio', async t => {
  const {q,richieste,cambiamenti}=await banco(t,{post:async()=>{throw new Error('conflict')}})
  const b=q('[data-sw=ev]')
  clic(b)
  clic(b)
  await poi()
  assert.equal(richieste.length,1)
  assert.ok(q('[role=alert]'))
  assert.equal(q('[data-sw=ev]').getAttribute('aria-checked'),'true')
  assert.equal(cambiamenti.length,0)
})

test('SETTINGS-NATIVE-01 frequenza e navigazione telefono mantengono le select approvate',async t=>{
  const {tutti}=await banco(t,{telefono:true,remoto:true})
  const campi=tutti('select')
  assert.equal(campi.length,2)
  for(const s of campi) assert.equal(s.dataset.calmNative,'')
})

test('SETTINGS-PERSIST-01 la scelta di frequenza e Home attraversa la rotta e il riavvio',async t=>{
  const {seminaGestione}=await import('../../../tests/aiuto/evoluzione-gestione-fixture.mjs')
  const registro=await seminaGestione(t,{schermo:true,pacco:8})
  const api=async(s,body)=>{
    const r=await registro.api()(s.slice('/api/v1/creazioni/'.length),body)
    assert.equal(r.stato,200,JSON.stringify(r.errore))
    return r.dati
  }
  const b=await banco(t,{api})
  cambio(b.q('[data-frequenza]'),'900')
  await poi()
  clic(b.q('[data-sw=home]'))
  await poi()
  assert.equal(b.richieste.length,2)
  const {dati}=await registro.api(registro.riapri())('gestione/impostazioni')
  assert.equal(dati.preferenze.find(p=>p.id==='crz_deploy01').aggiornaOgni,900)
  assert.equal(dati.preferenze.find(p=>p.id==='crz_spese001').mostraHome,false)
})

test('SETTINGS-PC-R3 · motivo leggibile e Passa al PC inattivo in entrambi i fogli',async t=>{
  const {q,richieste}=await banco(t,{telefono:true,remoto:true})
  for (const apri of [()=>clic(q('[data-azione=limite]')),()=>cambio(q('[data-frequenza]'),'900')]) {
    apri()
    const b=q('dialog [data-azione=passa-pc]')
    assert.ok(b)
    assert.equal(b.disabled,true)
    const nota=q('dialog .evo-motivo-pc')
    assert.equal(nota.id,b.getAttribute('aria-describedby'))
    assert.match(nota.textContent,/sul PC/i)
    clic(b)
    assert.deepEqual(richieste,[])
    clic(q('[data-azione=chiudi]'))
  }
})
test('SETTINGS-LAYOUT-R3 · il dialogo non diventa un comando della pagina sottostante',async t=>{
  const {q}=await banco(t)
  clic(q('[data-azione=limite]'))
  assert.ok(q('.evo-impostazioni .evo-impostazioni-pagina [data-evo-pannello]'))
  assert.ok(q('.evo-impostazioni dialog'))
  assert.equal(q('.evo-impostazioni-pagina dialog'),null)
})
