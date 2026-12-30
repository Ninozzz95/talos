import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { bozzetti, cartella, oggi, opzioni, stabile, salvaConfronto, misuraDecisioni } from './evoluzione-confronto.mjs'

const pin = {
  'completamento-5':'72df4723182d976386062e127de33c40a235e87748b5d753381f256a8028f2c7',
  riquadri:'89739de6d25629cf06c7457e225400bdb91698199d561df53a4a53c86d3af22a',
  impostazioni:'efd4680a9c1bd977e362e3603a38a80f6378d304b9d923d613eb4034e8c56244',
}
// Il bozzetto italiano usa l'etichetta come value, il prodotto secondi.
// Verificare anche valori non selezionati, ordine, etichette e blocchi.
export function valoriScelta(s,frequenzaRiferimento) {
  const secondi = {'5 minuti':'300','15 minuti':'900','1 ora':'3600'}
  const converti = v => frequenzaRiferimento ? secondi[v] ?? 'non previsto: '+v : v
  return [s.selectedIndex,converti(s.value),s.options.map(o=>[converti(o.value),o.label,o.disabled])]
}
export async function struttura(p,ref,scena) {
  const risultato = await p.evaluate(({ref,scena})=>{
    const centro = scena === 'home' ? '#schermoHome' : scena === 'chat'
      ? document.querySelector('#schermoChat > .evo-chat') ? '#schermoChat > .evo-chat' : '#conversation'
      : '#schermoImpostazioni'
    const d = ref ? document.querySelector('#app') : document.querySelector(centro)
    const misura = n => {
      const {x,y,width,height} = n.getBoundingClientRect()
      const attributi = b => {
        const scelta = b.tagName==='SELECT' ? {selectedIndex:b.selectedIndex,value:b.value,
          options:[...b.options].map(o=>({label:o.label,value:o.value,disabled:o.disabled})),frequenza:ref && b.id==='frequenza'} : b.value
        const dimostrativo = ref && b.matches('.inizio .tb.pri,.scorciatoie>div')
        return [b.innerText?.trim(),dimostrativo?'':scelta,b.getAttribute('aria-checked'),b.getAttribute('aria-pressed'),
          b.getAttribute('aria-selected'),b.matches(':disabled,[aria-disabled=true]')]
      }
      return {x,y,width,height,testo:n.innerText?.trim().replace(/\s+/gu,' '),
        icone:[...n.querySelectorAll('svg use')].map(i=>i.getAttribute('href')?.replace(/^#(evo|i)-/u,'')),
        coperto:!n.contains(document.elementFromPoint(x+width/2,y+height/2)),
        disabilitato:n.matches(':disabled,[aria-disabled=true]'),
        // Il disegno presenta anche azioni statiche. Nel prodotto sono comandi
        // abilitati, da controllare nello stesso ordine e con le stesse etichette.
        comandi:[...n.querySelectorAll('button,select,input,textarea,.inizio .tb.pri,.scorciatoie>div')].map(attributi)}
    }
    const misuraTutti = (a,b,radice=d)=>[...radice.querySelectorAll(ref?a:b)].filter(n=>n.getClientRects().length).map(misura)
    const impostazioni = scena==='impostazioni'
    return {tema:document.documentElement.dataset[ref?'talosMode':'talosResolvedColorMode'],
      centro:misuraTutti('.main',impostazioni ? '#schermoImpostazioni .evo-impostazioni-pagina' : centro,document),
      pannello:impostazioni ? misuraTutti('#pannello','[data-evo-pannello]') : misuraTutti('.cornice','.evo-riquadro'),
      // La barra è sorella del pannello nel prodotto, interna ad #app nel bozzetto.
      segni:misuraTutti('.segno','.evo-segno',document),
      fasce:misuraTutti('.striscia','.evo-riquadro-striscia'),
      righe:misuraTutti('.imp-riga','.imp-riga'),
      comandi:misuraTutti('[role=switch]','[role=switch]'),misura:misuraTutti('[role=meter]','[role=meter]'),
      dettaglio:misuraTutti('.foglio','dialog[open]',document)}
  },{ref,scena})
  for (const [k,gruppo] of Object.entries(risultato)) {
    if (k==='tema') continue
    for (const n of gruppo) for (const comando of n.comandi) {
      const s=comando[1]
      if (s?.options) comando[1]=valoriScelta(s,s.frequenza)
    }
  }
  return risultato
}
function confrontoRiquadro(a,b,m) {
  const x = m.attuale.pannello[0], y = m.originale.pannello[0]
  if (!x || !y) return null
  const w=Math.round(x.width), h=Math.round(x.height)
  if (w!==Math.round(y.width)||h!==Math.round(y.height)||w*h===0) return {dimensioni:false}
  function ritaglia(buf,r) {
    const png=PNG.sync.read(buf), dest=new PNG({width:w,height:h})
    const sx=Math.round(r.x), sy=Math.round(r.y)
    if(sx<0||sy<0||sx+w>png.width||sy+h>png.height)return null
    PNG.bitblt(png,dest,sx,sy,w,h,0,0)
    return dest.data
  }
  const pa=ritaglia(a,x),pb=ritaglia(b,y)
  return pa && pb ? {percento:100*pixelmatch(pa,pb,null,w,h,{threshold:0.05,includeAA:true})/(w*h)} : null
}
export function leggiVariante({tel,tema,scena,stato}) {
  window.__dispositivo(tel?'telefono':'pc')
  window.__tema(tema)
  // seminaGestione prepara Spese e Lettura nello stesso stato. Il
  // riferimento, invece, mantiene le due selezioni indipendenti.
  if (scena==='chat') window.__vai('home',stato)
  window.__vai(scena,stato)
  const css=[...document.querySelectorAll('style')].flatMap(s=>s.textContent.split('\n'))
    .filter(s=>/^\.(pill\.|cornice\.prova|avviso-prova|ferma|copertina|telefono \.ferma)/u.test(s)).join('\n')
  return {css,articolo:document.querySelector('#app .cornice').outerHTML,
    simboli:[...document.querySelectorAll('#i-pausa,#i-alert')].map(n=>n.outerHTML),
    voci:[...document.querySelectorAll('.sb .ni:has(.segno)')].map(n=>n.outerHTML)}
}
export async function confrontaNuovaScena(page,browser,pacco,s,scena,stato) {
  const tipo=pacco===5?'completamento-5':'impostazioni'
  const {width,height,tel,tema}=s
  const nome=[pacco,scena,stato,s.nome].join('-')
  const base=join(cartella(pacco),nome)
  const html=readFileSync(join(bozzetti,'bozzetto-evolution-'+tipo+'-2026-12-15.html'))
  const sha=createHash('sha256').update(html).digest('hex')
  expect(sha).toBe(pin[tipo])
  expect(browser.version()).toBe('151.0.7922.34')
  await stabile(page)
  const prodotto=await page.screenshot({...opzioni,path:base+'-prodotto.png'})
  const attuale=await struttura(page,false,scena)
  const ref=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,colorScheme:tema,
    locale:'it-IT',timezoneId:'Europe/Rome',reducedMotion:'reduce',serviceWorkers:'block'})
  try {
    await ref.route('**/*',r=>r.abort())
    await ref.clock.setFixedTime(oggi)
    let variante
    // Il completamento mostra la creazione accesa. Per gli altri tre stati
    // valgono cornice, icone e voci di creazione del primo bozzetto approvato.
    if (pacco===5 && stato!=='attiva') {
      const prima=readFileSync(join(bozzetti,'bozzetto-evolution-riquadri-2026-12-15.html'))
      expect(createHash('sha256').update(prima).digest('hex')).toBe(pin.riquadri)
      await ref.setContent(prima.toString('utf8'))
      variante=await ref.evaluate(leggiVariante,{tel,tema,scena,stato})
      await ref.goto('about:blank')
    }
    await ref.setContent(html.toString('utf8'))
    await ref.evaluate(({tel,tema,scena,stato,pacco})=>{
      window.__dispositivo(tel?'telefono':'pc')
      window.__tema(tema)
      if (pacco===5) window.__vai(scena)
      else {
        const clic=s=>document.querySelector(s)?.click()
        window.__vai(stato==='cassetto'?'spente':['proposte','spente','avviso','pieno','limite'].includes(stato)?stato:'impostazioni')
        if (stato==='cassetto') clic('[data-azione=cassetto]')
        if (stato==='preferenze') {
          const campo=document.querySelector('#frequenza')
          campo.selectedIndex=1
          campo.dispatchEvent(new Event('change',{bubbles:true}))
          clic('[data-sw=home]')
        }
        if (stato.startsWith('quota')) {
          clic('[data-azione=limite]')
          if (stato.slice(5)) clic('[data-gb="'+stato.slice(5)+'"]')
        }
      }
    },{tel,tema,scena,stato,pacco})
    if (variante) {
      await ref.addStyleTag({content:variante.css})
      await ref.evaluate(({simboli,articolo,voci})=>{
        for (const simbolo of simboli) document.querySelector('#i-chat').insertAdjacentHTML('afterend',simbolo)
        document.querySelector('#app .cornice').outerHTML=articolo
        const accese=[...document.querySelectorAll('.sb .ni:has(.segno)')]
        for (const v of accese) v.remove()
        document.querySelector('.sb .tutte')?.parentElement.insertAdjacentHTML('afterend',voci.join(''))
      },variante)
    }
    await stabile(ref)
    await ref.screenshot({...opzioni,path:base+'-grezzo.png'})
    const modifiche=await ref.evaluate(()=>{
      const lista=[]
      for(const n of document.querySelectorAll('.testa,.simula')){
        lista.push([n.className,n.offsetWidth,n.offsetHeight])
        n.style.display='none'
      }
      return lista
    })
    await stabile(ref)
    const informazioni={pacco,nome,sha,browser:browser.version(),modifiche,attuale}
    if (variante) informazioni.shaVariante=pin.riquadri
    const {originale,bozzetto,decisioni}=await misuraDecisioni(ref,base,prodotto,informazioni,
      ()=>struttura(ref,true,scena),tel && pacco===8)
    const dati={...informazioni,originale,decisioni}
    if (pacco===5) dati.riquadro=confrontoRiquadro(prodotto,bozzetto,dati)
    salvaConfronto(base,prodotto,bozzetto,dati)
    expect.soft(originale.pannello.length).toBeGreaterThan(0)
    expect.soft(attuale.pannello.length).toBe(originale.pannello.length)
  } finally {await ref.close();await page.bringToFront()}
}
