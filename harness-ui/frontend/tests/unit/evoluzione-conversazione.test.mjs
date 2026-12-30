import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documento } from './aiuto-dom-blocchi.mjs'

const modulo=()=>import('../../src/components/evoluzione-conversazione.js')
const c={id:'crz_deploy01',versione:2,richiesta:{sessionId:'s 1'}}
const origineCreazione={tipo:'creazione',id:c.id,versione:2}
const invia=(stream,e)=>stream.onmessage({data:JSON.stringify(e)})
const avvio=(origine=origineCreazione)=>({type:'RunStarted',runId:'g2',input:{origineCreazione:origine}})

test('INVIO-R4 · solo la risposta al nuovo giro della versione corretta, chiusura del canale',async()=>{
  const {osservaRisposta}=await modulo()
  let chiuso=0
  const stream={close(){chiuso++}}
  const attesa=osservaRisposta(c,url=>{
    assert.equal(url,'/api/v1/sessions/s%201/events')
    return stream
  })
  invia(stream,avvio())
  invia(stream,{type:'RunFinished',runId:'g2',result:{detto:'vecchia'}})
  invia(stream,{type:'CUSTOM',name:'talos.fine-rigiocata'})
  await attesa.pronta
  invia(stream,avvio({...origineCreazione,versione:1}))
  invia(stream,{type:'RunFinished',runId:'g2',result:{detto:'altra versione'}})
  invia(stream,avvio())
  invia(stream,{type:'RunFinished',runId:'altro',result:{detto:'altro giro'}})
  invia(stream,{type:'RunFinished',runId:'g2',outcome:{type:'success'},result:{detto:'dal server'}})
  assert.equal(await attesa.risposta,'dal server')
  assert.equal(chiuso,1)
  attesa.chiudi()
  assert.equal(chiuso,1)
})

test('INVIO-R4 · nessuna risposta inventata in errore o a canale interrotto',async()=>{
  const {osservaRisposta}=await modulo()
  for (const evento of [{type:'RunError',runId:'g2'},{type:'RunFinished',runId:'g2',outcome:{type:'error'},result:{detto:'errore'}},null]) {
    const s={close(){}}
    const attesa=osservaRisposta(c,()=>s)
    invia(s,{type:'CUSTOM',name:'talos.fine-rigiocata'})
    await attesa.pronta
    invia(s,avvio())
    if (evento) invia(s,evento)
    else s.onerror()
    assert.equal(await attesa.risposta,null)
  }
})

test('INVIO-R4 · una risposta è testo, anche con marcatori e attributi HTML',async t=>{
  const {mostraRisposta}=await modulo()
  const d=documento()
  const prima=globalThis.document
  globalThis.document=d
  t.after(()=>{globalThis.document=prima})
  const n=d.createElement('div')
  mostraRisposta(n,'<b>richiesta</b>','**nome** <img src=x>')
  assert.equal(n.querySelector('img'),null)
  assert.equal(n.querySelector('strong').textContent,'nome')
  assert.ok(n.textContent.includes('<b>richiesta</b>'))
  assert.ok(n.textContent.includes('<img src=x>'))
})

test('COMPOSITORE-R4 · passa per il modulo reale e rispetta la bozza, il blocco e la destinazione',async()=>{
  const {inviaDalRiquadro}=await modulo()
  let inviati=0
  const form={requestSubmit(){inviati++}}
  const campo={value:'Messaggio',form,isConnected:true}
  const comando={disabled:false}
  const manda=()=>inviaDalRiquadro(campo,comando,'Messaggio','mia',()=>sessione)
  let sessione='altra'
  assert.equal(manda(),false)
  sessione='mia'
  comando.disabled=true
  assert.equal(manda(),false)
  comando.disabled=false
  campo.readOnly=true
  assert.equal(manda(),false)
  campo.readOnly=false
  campo.disabled=true
  assert.equal(manda(),false)
  campo.disabled=false
  campo.value='Bozza nuova'
  assert.equal(manda(),false)
  campo.value='Messaggio'
  assert.equal(manda(),true)
  assert.equal(inviati,1)
})

test('INVIO-R4 · uscire dalla pagina interrompe anche un canale in attesa di storia',async()=>{
  const {osservaRisposta}=await modulo()
  const controller=new AbortController()
  let chiuso=0
  const attesa=osservaRisposta(c,()=>({close(){chiuso++}}),controller.signal)
  controller.abort()
  try { assert.equal(chiuso,1) } finally { attesa.chiudi() }
  await attesa.pronta
  assert.equal(await attesa.risposta,null)
})

test('COMPOSITORE-R4 · la bozza nativa segue la scrittura, due clic inviano una volta',async t=>{
  const {creaLettura}=await modulo()
  const d=documento(), prima=globalThis.document
  globalThis.document=d
  t.after(()=>{globalThis.document=prima})
  const campo=d.createElement('textarea')
  const comando=d.createElement('button')
  d.body.append(campo)
  campo.value='Bozza'
  campo.focus=()=>{}
  let invii=0
  campo.form={querySelector:()=>comando,requestSubmit(){invii++}}
  d.querySelector=s=>s==='#composerInput'?campo:null
  const domanda={dataset:{allegato:'avviso.pdf'},querySelector:()=>({textContent:'Testo'})}
  const lettura=creaLettura({info:{avviataAlle:'2026-12-14T09:24Z',sessionId:'a',nome:'Biblioteca'},domanda,
    risposta:'Messaggio',telefono:true,sessione:()=> 'a',apriCassetto(){},espandi(){}})
  assert.equal(lettura.contenuto.querySelector('.evo-allegato').textContent,'avviso.pdf')
  const scrivi=lettura.radice.querySelector('textarea')
  const invia=lettura.radice.querySelector('.evo-scrivi button')
  // ICONE-08: Invia porta lo stesso disegno del tasto Invia della chat (#i-arrow-up), mai un aeroplanino suo
  assert.equal(invia.querySelector('use')?.getAttribute('href'),'#i-arrow-up')
  assert.equal(scrivi.value,'Bozza')
  scrivi.value='Posso passare alle 17?'
  scrivi.dispatchEvent(new Event('input'))
  assert.equal(campo.value,scrivi.value)
  invia.dispatchEvent(new Event('click'))
  invia.dispatchEvent(new Event('click'))
  assert.equal(invii,1)
})

test('RECENTI-R4 · le quattro sessioni radice ordinate, la data e i giri provengono dal registro',async()=>{
  const {sessioniDaRiprendere}=await import('../../src/features/navigation/workspace-chrome.ts')
  const {sintesiSessione}=await import('../../src/components/evoluzione-gestione.js')
  const v=Array.from({length:6},(_,i)=>({sessionId:String(i),avviataAlle:'2026-12-14T0'+i+':00:00Z',usage:{giri:i}}))
  v[5].padreId='1'
  assert.deepEqual(sessioniDaRiprendere(v,4).map(x=>x.sessionId),['4','3','2','1'])
  assert.match(sintesiSessione(v[4],new Date('2026-12-14T12:15:00Z')),/oggi · 4 giri/)
  const src=readFileSync(new URL('../../src/features/navigation/workspace-chrome.ts',import.meta.url),'utf8')
  assert.ok(src.includes('sintesiSessione(row)') && src.includes('evoluzione.surface.updated'))
})

test('PIN-R4 · la pagina completa usa il riferimento approvato dal giudice',()=>{
  for (const fine of ['','-58']) {
    const s=readFileSync(new URL('../parity/evoluzione-confronto'+fine+'.mjs',import.meta.url),'utf8')
    assert.ok(s.includes('72df4723182d976386062e127de33c40a235e87748b5d753381f256a8028f2c7'))
  }
})
