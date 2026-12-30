import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { documento } from './aiuto-dom-blocchi.mjs'
import { verificaSoggetto } from '../parity/evoluzione-confronto.mjs'

const stile = nome => readFileSync(new URL('../../src/styles/evoluzione-'+nome+'.css',import.meta.url),'utf8')
const prova = nome => readFileSync(new URL('../parity/evoluzione-'+nome+'.spec.mjs',import.meta.url),'utf8')

test('ISPETTORE-R4 · il toggle resta accessibile mentre la colonna è aperta, anche dopo la rinomina del ponte',()=>{
  const leggi = file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8')
  assert.match(leggi('index.template.html'),/<aside [^>]+data-c="Inspector"/)
  assert.match(leggi('src/bridge/legacy-dom.js'),/battezza\(inspector, \{ id: 'inspectorPanel'/)
  for(const s of [prova('liberta'),leggi('src/components/evoluzione-ospiti.js')]) {
    assert.ok(s.includes('[data-c=Inspector]'))
    assert.equal(s.includes('#inspectorSessione'),false)
  }
  assert.match(prova('liberta'),/expect\(dettagli\)\.toHaveCount\(1\)/)
})

test('FREEDOM-02-R5 · il riquadro segue la chiusura e la riapertura dei dettagli senza duplicarsi',async t=>{
  const { collegaSuperfici }=await import('../../src/components/evoluzione-ospiti.js')
  const d=documento()
  d.querySelector=s=>d.body.querySelector(s)
  d.querySelectorAll=s=>d.body.querySelectorAll(s)
  const crea=(padre,classe,tag='div')=>{
    const n=d.createElement(tag)
    n.className=classe
    padre.append(n)
    return n
  }
  const shell=crea(d.body,'talos-shell')
  const pannello=crea(shell,'talos-inspector','aside')
  pannello.id='inspectorPanel'
  pannello.dataset.c='Inspector'
  pannello.getClientRects=()=>shell.classList.contains('inspector-collapsed') ? [] : [{width:340}]
  const chat=crea(shell,'talos-screen')
  chat.id='schermoChat'
  const registro=crea(chat,'talos-conversation')
  registro.id='conversation'
  const turno=crea(registro,'talos-turn')
  turno.dataset.turno='utente'
  const domanda=crea(turno,'talos-message--user')
  Object.assign(domanda.dataset,{giro:'g1',giroDi:'s1'})
  crea(crea(domanda,'talos-message__body'),'','p').textContent='Quando apre?'
  turno.nextElementSibling=crea(registro,'talos-turn')
  const risposta=crea(turno.nextElementSibling,'talos-message')
  crea(crea(risposta,'talos-message__copy'),'assistant-copy').textContent='Oggi'
  const modulo=crea(chat,'','form')
  const campo=crea(modulo,'','textarea')
  campo.id='composerInput'
  campo.form=modulo
  campo.value='Bozza'
  crea(modulo,'','button').dataset.c='SendButton'

  const prima=[globalThis.document,globalThis.MutationObserver]
  t.after(()=>{[globalThis.document,globalThis.MutationObserver]=prima})
  globalThis.document=d
  let notifica
  globalThis.MutationObserver=class {
    constructor(fn){this.fn=fn}
    observe(n,opzioni){
      if(n===shell && opzioni.attributes && opzioni.attributeFilter.includes('class')) notifica=this.fn
    }
    disconnect(){if(notifica===this.fn) notifica=undefined}
  }
  const host=collegaSuperfici({telefono:()=>false,sessione:()=>'s1',
    sessioneInfo:()=>({sessionId:'s1',conclusa:true,avviataAlle:0})})
  host.aggiorna([{id:'crz_lettura1',versione:2,statoVisibile:'SPENTA',posti:[{tipo:'chat'}],
    richiesta:{sessionId:'s1',messageId:'g1'}}])
  const unica=padre=>{
    assert.equal(chat.querySelectorAll('.evo-riquadro').length,1)
    assert.equal(padre.querySelector('.evo-riquadro')?.dataset.surfaceId,'crz_lettura1.principale.2.chat.1')
  }
  unica(risposta)
  assert.equal(typeof notifica,'function')
  shell.classList.add('inspector-collapsed')
  notifica()
  unica(chat.querySelector('.evo-dialogo'))
  assert.equal(chat.querySelector('.evo-scrivi textarea').value,'Bozza')
  shell.classList.remove('inspector-collapsed')
  notifica()
  unica(risposta)
  assert.equal(chat.querySelectorAll('.evo-chat').length,0)
  host.smonta()
  assert.equal(notifica,undefined)
  assert.equal(chat.querySelectorAll('.evo-riquadro').length,0)
})

test('FREEDOM-02-R5 · il percorso PC verifica i dettagli aperti e la ricollocazione prima della foto',()=>{
  const percorso=prova('liberta').split('const dettagli=')[1].split('await confrontaNuovaScena')[0]
  assert.ok(percorso.includes('expect(dettagli).toBeVisible()'))
  assert.ok(percorso.includes("locator('.desktop-context-toggle').click()"))
  assert.ok(percorso.includes('expect.soft(dettagli).toBeHidden()'))
  assert.ok(percorso.includes("locator('.evo-dialogo .evo-riquadro')"))
  assert.doesNotMatch(percorso,/if \(await dettagli\.isVisible\(\)\)/)
})

test('PULSANTE-R4 · Apri un progetto ha il bordo da 1 px in entrambe le taglie',()=>{
  const regola=stile('ospiti').split('& .workspace-primary {')[1].split('}')[0]
  assert.match(regola,/border:1px solid var\(--talos-accent\)/)
})

test('BARRA-R4 · un solo rientro sulle creazioni, selezione senza il filetto interno',()=>{
  const css=stile('gestione')
  const regole=css.matchAll(/\.evo-barra__apri\s*\{\s*padding-inline:(\d+)px/gu)
  assert.deepEqual([...regole].map(m=>Number(m[1])),[10])
  assert.ok(/talos-session-item\[aria-current=true\][^{}]+\{[^}]*box-shadow:none/.test(css))
})

test('VARIANTI-R4 · lo stato vale per entrambe le creazioni del banco e conserva il colore della copertina',async t=>{
  const {leggiVariante}=await import('../parity/evoluzione-confronto-58.mjs')
  assert.equal(typeof leggiVariante,'function')
  const prima=[globalThis.document,globalThis.window]
  t.after(()=>{[globalThis.document,globalThis.window]=prima})
  const scene=[]
  globalThis.window={__dispositivo(){},__tema(){},__vai:(...args)=>scene.push(args)}
  const css='.ferma .quadro,.copertina{color:red}'+'\n'+'.copertina{color:blue}'
  globalThis.document={querySelectorAll:s=>s==='style'?[{textContent:css}]:[],querySelector:()=>({outerHTML:'<article></article>'})}
  const variante=leggiVariante({tel:false,tema:'dark',scena:'chat',stato:'spenta'})
  assert.deepEqual(scene,[['home','spenta'],['chat','spenta']])
  assert.equal(variante.css,css)
})

test('SETTINGS-R5 · la foto del ripristino attende sia lo switch sia le voci della barra',()=>{
  const percorso=prova('impostazioni').split("await scatta('spente')")[1].split("await scatta('ripristinate')")[0]
  const dopo=percorso.split("await cambia('ev')")[1]
  assert.ok(dopo.includes("toHaveAttribute('aria-checked','true')"))
  assert.ok(dopo.includes("locator('.talos-sidebar .evo-barra__spente')).toHaveCount(0)"))
  assert.ok(dopo.includes("locator('.talos-sidebar .evo-barra__apri')).toHaveCount(3)"))
})

test('TITOLO-R4 · entrambi i titoli Impostazioni annullano la spaziatura globale di h2',()=>{
  assert.ok(/\.evo-impostazioni \.bp h2\s*\{[^}]*letter-spacing:\s*normal/.test(stile('impostazioni')))
})

test('QUOTA-R4 · foglio nativo e velo assoluti, fuoco visibile anche dopo il tocco',()=>{
  const css=stile('impostazioni').split('@media (max-width:740px)')[0]
  for (const fine of ['','::backdrop']) {
    const blocco=css.split('.evo-impostazioni .foglio'+fine+' {')[1]?.split('}')[0]
    assert.match(blocco??'',/position:\s*absolute/)
  }
  assert.ok(/\[data-gb\]\[aria-pressed=true\]:focus\s*\{[^}]*outline:\s*2px solid var\(--talos-ring\)/.test(stile('impostazioni')))
  assert.ok(prova('impostazioni').includes('.toBeFocused()'))
})

test('CASSETTO-R4 · nelle impostazioni mobili l’ombra appartiene al pannello, una sola volta',()=>{
  const mobile=stile('gestione').split('@media (max-width:860px)').at(-1)
  assert.ok(/data-schermo=impostazioni[^{]*\.td-drawer-open\s*\{[^}]*#sessionsPanel\s*\{[^}]*box-shadow:var\(--talos-shadow-floating\)/.test(mobile))
  assert.ok(/\.td-scrim::before\s*\{\s*content:none/.test(mobile))
})

test('CHAT-PC-R4 · la colonna dei dettagli aperta conserva la sua traccia sulla stessa riga',()=>{
  const desktop=stile('gestione').split('@media (min-width:861px)')[1].split('}')[0]
  assert.doesNotMatch(desktop,/grid-template-columns:232px minmax\(0,1fr\)/)
  assert.match(desktop,/--talos-sidebar-w:\s*232px/)
  assert.ok(/#conversation:has\([^{}]*\.evo-riquadro[^{}]*\)\s*\{[^}]*max-width:\s*760px/.test(stile('ospiti')))
})

test('CHAT-TEL-R4 · solo la risposta con riquadro recupera la coda da 46 px',()=>{
  const mobile=stile('ospiti').split('@media (max-width:860px)')[1]
  assert.ok(/\.talos-turn:has\([^)]*\.evo-riquadro\)\s*\{\s*--talos-turno-coda:\s*0px/.test(mobile))
})

test('HOME-R4 · il contenuto nativo mantiene l’origine frazionaria e i limiti della cornice',()=>{
  const css=stile('superfici')
  const dentro=css.split('.evo-riquadro-dentro {')[1].split('}')[0]
  assert.doesNotMatch(dentro,/contain:\s*paint/)
  assert.match(dentro,/overflow:\s*clip/)
  assert.match(dentro,/isolation:\s*isolate/)
  assert.ok(/\.evo-riquadro-dentro:has\(> \.evo-pagina\)\s*\{[^}]*contain:\s*paint/.test(css))
})

test('RILASCI-R4 · la tabella della pagina semplice conserva l’origine senza spostare la riga api',()=>{
  assert.ok(/\.evo-versioni-vista\.evo-pagina-semplice \.evo-dentro\s*\{[^}]*contain:\s*none[^}]*isolation:\s*isolate/.test(stile('versioni')))
})

test('CATALOGO-R4 · la disponibilità di Prova e delle voci precede la fotografia',async()=>{
  const { attendiCatalogo }=await import('../parity/evoluzione-confronto.mjs')
  const attese=[]
  const page={locator:s=>({waitFor:async({state})=>attese.push([s,state])})}
  await attendiCatalogo(page)
  assert.deepEqual(attese,[['#talosAvvio','detached'],['.talos-sidebar [data-creazione=crz_deploy01] .evo-barra__apri','attached']])
  assert.ok(/evo-prova-modifica['"]\)\)\.toBeEnabled/.test(prova('liberta')))
})

test('RELOAD-R4 · al ritorno dalla cronologia il menu viene scelto dopo l’avvio',()=>{
  assert.ok(/await page\.reload\(\)\s+await attendiCatalogo\(page\)\s+if \(s\.tel/.test(prova('versioni')))
})

test('PARITY-R3 · un solo giro comprende le tre serie di banchi senza riusare i dati mutati',async()=>{
  const { banchiSchermo }=await import('../../../tests/aiuto/banchi-evoluzione.mjs')
  const tutti=banchiSchermo('5678')
  assert.equal(tutti.length,43)
  assert.equal(new Set(tutti).size,43)
  assert.deepEqual(tutti.slice().sort(),[...new Set(['5','67','8'].flatMap(banchiSchermo))].sort())
  assert.deepEqual(banchiSchermo(''),[])
})

test('PARITY-R3 · il contatore di apertura in sola consultazione di P5 non altera la v4 di P7',async()=>{
  const { banchiSchermo }=await import('../../../tests/aiuto/banchi-evoluzione.mjs')
  const liberta=banchiSchermo('5')
  const cronologia=banchiSchermo('67')
  assert.deepEqual(liberta.filter(n=>cronologia.includes(n)),[])
  assert.ok([570,571,572,573].every(n=>liberta.includes(n)))
})

test('PARITY-R3 · stessa scelta per nome, secondi e ordine, nessuna tolleranza per opzioni sbagliate',async()=>{
  const { valoriScelta }=await import('../parity/evoluzione-confronto-58.mjs')
  const nomi=['5 minuti','15 minuti','1 ora']
  const s=(valori,i=1)=>({selectedIndex:i,value:valori[i],options:valori.map((value,j)=>({value,label:nomi[j],disabled:false}))})
  const ref=valoriScelta(s(nomi),true)
  const prodotto=['300','900','3600']
  assert.deepEqual(valoriScelta(s(prodotto),false),ref)
  assert.notDeepEqual(valoriScelta(s(prodotto,0),false),ref)
  assert.notDeepEqual(valoriScelta(s(['3600','900','300']),false),ref)
  assert.notDeepEqual(valoriScelta(s(['5 minuti','15 minuti','1 ora']),false),ref)
  const prima=s(prodotto)
  prima.options[0].disabled=true
  assert.notDeepEqual(valoriScelta(prima,false),ref)
})

test('PARITY-R3 · decisioni esplicite sui soli comandi interessati e fallimento se lo stato effettivo diverge',async()=>{
  const { applicaDecisioni }=await import('../parity/evoluzione-confronto.mjs')
  const d=documento()
  const tasti=['Esporta','Importa','Riavvia','Attiva','Prova','Torna a questa','Passa al PC'].map(testo=>{
    const b=d.createElement('button')
    b.innerText=testo
    return b
  })
  const modifiche=applicaDecisioni(tasti,false)
  assert.deepEqual(modifiche,['Esporta','Importa','Riavvia'])
  assert.deepEqual(tasti.map(b=>b.getAttribute('aria-disabled')),['true','true','true',null,null,null,null])
  assert.deepEqual(applicaDecisioni(tasti,true),['Prova','Torna a questa','Passa al PC'])
  const r={tema:'light',comandi:[{comandi:[['Riavvia',true]]}]}
  assert.deepEqual(verificaSoggetto({tema:'light',comandi:[{comandi:[['Riavvia',false]]}]},r),['comandi0 comandi'])
})
