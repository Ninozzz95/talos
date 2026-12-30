import { expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

// I bozzetti approvati e le foto stanno fuori dal repository: le due cartelle arrivano solo dall'ambiente, senza percorsi di riserva.
// Ogni prova che li usa si salta quando manca una variabile, e dice quale.
export const bozzetti = process.env.TALOS_BOZZETTI
const foto = process.env.TALOS_FOTO_PACCHI
export function cosaManca(...nomi) {
  const vuote = nomi.filter(n => !process.env[n])
  return vuote.length ? 'Confronto coi bozzetti saltato: manca '+vuote.join(' e ')+' (cartelle fuori dal repository)' : ''
}
export const oggi = new Date('2026-12-14T12:15:00Z')
export const opzioni = { caret:'hide', animations:'disabled', scale:'css', timeout:7000 }
export const schermi = [[1280,720],[1280,800],[390,844]].flatMap(([width,height]) =>
  ['light','dark'].map(tema => ({ width,height,tema,tel:width === 390, nome:width+'x'+height+'-'+tema })))
export function cartella(pacco) {
  const d = join(foto,'pacco'+pacco)
  mkdirSync(d,{recursive:true})
  return d
}

// La destinazione Creazioni esiste già durante l'avvio. Le voci effettive
// arrivano con il catalogo che determina anche i permessi di questa finestra.
export async function attendiCatalogo(page) {
  await page.locator('#talosAvvio').waitFor({state:'detached',timeout:30000})
  await page.locator('.talos-sidebar [data-creazione=crz_deploy01] .evo-barra__apri').waitFor({state:'attached',timeout:15000})
}

export async function preparaScena(page,pacco,s,pc = !s.tel,banco,apri = true) {
  const porta = process.env['TALOS_BANCO_'+(banco ?? (10*pacco+schermi.indexOf(s)))]
  if (!/^\d+$/u.test(porta)) throw new Error('Banco isolato non disponibile')
  const origine = 'http://127.0.0.1:'+porta
  await page.context().route('**/*',route => {
    const req = route.request()
    if (req.headers()['service-worker'] || !req.url().startsWith(origine+'/')) return route.abort()
    if (pc) return route.continue()
    const headers = { ...req.headers() }
    delete headers['x-talos-finestra-pc']
    return route.continue({headers})
  })
  await page.setViewportSize({width:s.width,height:s.height})
  await page.emulateMedia({colorScheme:s.tema,reducedMotion:'reduce'})
  await page.clock.setFixedTime(oggi)
  await page.addInitScript(({tema,apri}) => {
    if (window !== window.top) return
    localStorage.setItem('talos.harness.desktop.barra.gruppi.v1', JSON.stringify({ lavoro:false, strumenti:apri }))
    localStorage.setItem('talos.harness.desktop.settings.copy.v1',String(Number.MAX_SAFE_INTEGER))
    localStorage.setItem('talos.harness.desktop.settings.v1',JSON.stringify({ version:1, appearance:{
      colorMode:tema,uiLanguage:'it',themePreset:'calm',themePresetVersione:2 } }))
  },{tema:s.tema,apri})
  page.on('pageerror',e => console.error(s.nome,e.message))
  page.on('response',r => { if (!r.ok() && r.url().includes('/creazioni/')) console.log(r.status(),r.url()) })
  await page.goto(origine+'/',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(() => !document.querySelector('#talosAvvio') && Boolean(window.__talosHarnessUiRuntime),null,{timeout:30000})
  if (pacco===5 || pacco===7) await attendiCatalogo(page)
  if (!apri) return
  const nav = page.locator('#gruppoStrumenti .evo-gestione-nav')
  await expect(nav).toHaveCount(1,{timeout:15000})
  if (s.tel && !await page.locator('html.td-drawer-open').count()) await page.locator('#apriCassettoBarra:visible,.evo-testa-home button:visible').click()
  if (pacco === 7) {
    await page.locator('.talos-sidebar [data-creazione=crz_deploy01] .evo-barra__apri').click()
    await expect(page.locator('.evo-versioni-vista .evo-tabella')).toBeVisible()
  } else {
    if (!await nav.isVisible()) await page.locator('#testataGruppoStrumenti').click()
    await nav.click()
    await expect(page.locator('.evo-riga')).toHaveCount(6,{timeout:15000})
  }
}

export async function stabile(p) {
  await p.mouse.move(0,0)
  await p.evaluate(async () => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}
async function struttura(page,ref,pacco) {
  return page.evaluate(({ref,pacco}) => {
    const d = pacco === 5 && !ref ? document : document.querySelector(ref ? '#app' : '#schermoCreazione')
    const corta = !!d.querySelector('.evo-revisione--corta')
    const dettaglioTelefono = corta || (pacco===5 && !!d.querySelector('.evo-lato .evo-indietro'))
    const blocchi = {
      testa:['.main > .bp',dettaglioTelefono ? '.evo-lato-testa' : '.evo-main > .evo-bp'], centro:['.main',dettaglioTelefono ? '.evo-lato' : '.evo-main'],
      cornice:['.cornice','.evo-cornice'], striscia:['.striscia','.evo-striscia'],
      segno:['.striscia .segno','.evo-striscia .evo-segno'], tessere:['.tile','.evo-tile'],
      colonne:['.t th','.evo-tabella th'],servizi:['.t tbody tr','.evo-tabella tbody tr'],
      pannello:['.lato,.carta',dettaglioTelefono ? '.evo-carta' : '.evo-lato,.evo-carta'], permessi:['.righe > div','.evo-dichiarazioni > div'],
      intestazione:['.carta-testa','.evo-carta__testa'], attiva:['#btnAttiva','.evo-carta__attiva'],
      comandi:['.attiva-tasti','.evo-carta__tasti'], messaggio:['#msgAttiva','.evo-carta__messaggio'],
      dialogo:['.foglio','dialog[open]'], toast:['.toast','.evo-toast'], storia:['.ver .v','.evo-ver .evo-v'],
      stato:['.v.on','.evo-v.on'], avviso:['.avviso-prova','.evo-avviso-prova:not(:empty)'],
      recupero:['.recupero,.main .card:has([href="#i-train"])','.evo-recupero'], selezione:['.riga.sel','.evo-riga.sel'],
    }
    if (pacco === 5) Object.assign(blocchi,{
      righe:['.riga','.evo-riga'], marchi:['.riga .segno','.evo-riga .evo-segno'],
      campi:['.lato input,.lato select,#nome,#posto,#richiesta','.evo-lato input,.evo-lato select'],
      iconeScelta:['[data-ic]','[data-ic]'], permessiPagina:['.dl','.evo-dl'],
    })
    const misura = n => {
      const {x,y,width,height} = n.getBoundingClientRect()
      const mx = x + width/2, my = y + height/2
      const bersaglio = document.elementFromPoint(mx,my)
      // Nel PC del 14 la riga stessa riceve il gesto di selezione. Misurare
      // anche quel comando, oltre al pulsante Altro e a tutti i button nativi.
      const azioni = [...n.querySelectorAll('button,.riga[data-sel]')]
      if (n.matches('.riga[data-sel]')) azioni.unshift(n)
      return { x,y,width,height, testo:n.innerText?.trim().replace(/\s+/gu,' '),
        icone:[...n.querySelectorAll('svg use')].map(i=>i.getAttribute('href')?.replace(/^#(evo|i)-/u,'')),
        coperto:!n.contains(bersaglio), disabilitato:n.disabled || n.getAttribute('aria-disabled') === 'true',
        comandi:azioni.map(b=>[b.matches('.riga[data-sel],.evo-apri:not(:has(.evo-linea))') ? b.innerText.trim().replace(/\s+/gu,' ') : b.innerText.trim(),
          Boolean(b.disabled || b.getAttribute('aria-disabled') === 'true')]) }
    }
    return { tema:document.documentElement.dataset[ref?'talosMode':'talosResolvedColorMode'],
      ...Object.fromEntries(Object.entries(blocchi).map(([nome,coppia]) => [nome,
        [...d.querySelectorAll(coppia[ref?0:1])].filter(n => n.getClientRects().length).map(misura)])) }
  },{ref,pacco})
}

export function verificaSoggetto(a,b) {
  const errori = []
  if (a.tema !== b.tema) errori.push('tema')
  for (const [k,v] of Object.entries(b)) {
    if (k === 'tema') continue
    if (a[k]?.length !== v.length) errori.push(k+' numero')
    for (const [i,r] of v.entries()) {
      const n = a[k]?.[i]
      if (!n) continue
      for (const f of ['x','y','width','height']) if (Math.abs(n[f]-r[f]) > 1) errori.push(k+i+' '+f)
      for (const f of ['testo','icone','disabilitato','comandi','coperto']) {
        if (JSON.stringify(n[f]) !== JSON.stringify(r[f])) errori.push(k+i+' '+f)
      }
    }
  }
  return errori
}

export function salvaConfronto(base,prodotto,bozzetto,misure) {
  const a = PNG.sync.read(prodotto), b = PNG.sync.read(bozzetto)
  const {width,height} = b
  expect([a.width,a.height]).toEqual([width,height])
  const diff = new PNG({width,height}), coppia = new PNG({width:width*2,height})
  PNG.bitblt(b,coppia,0,0,width,height,0,0)
  PNG.bitblt(a,coppia,0,0,width,height,width,0)
  const op = {threshold:0.05,includeAA:true}
  const pixel = pixelmatch(a.data,b.data,diff.data,width,height,op)
  const percento = 100*pixel/(width*height)
  const limiti = [...new Set([0,...['centro','pannello'].flatMap(k=>misure.originale[k].map(r=>Math.round(r.x))),width])]
    .filter(x=>x>=0 && x<=width).sort((a,b)=>a-b)
  const regioni = limiti.slice(1).map((destra,i) => {
    const x = limiti[i], w = destra-x
    const dati = png => {
      const area = new PNG({width:w,height})
      PNG.bitblt(png,area,x,0,w,height,0,0)
      return area.data
    }
    return {x,w,percento:100*pixelmatch(dati(a),dati(b),null,w,height,op)/(w*height)}
  })
  const errori = verificaSoggetto(misure.attuale,misure.originale)
  writeFileSync(base+'-diff.png',PNG.sync.write(diff))
  writeFileSync(base+'-coppia.png',PNG.sync.write(coppia))
  writeFileSync(base+'.json',JSON.stringify({ ...misure,pixel,percento,regioni,errori },null,2))
  console.log(misure.nome,percento.toFixed(5)+'%',errori.length,'scarti strutturali')
}

export async function soloProdotto(page,pacco,s,stato) {
  await stabile(page)
  await page.screenshot({...opzioni,path:join(cartella(pacco),pacco+'-'+stato+'-'+s.nome+'-prodotto.png')})
}

// Decisione 15/12, punti 8, 12 e 15. Solo sul documento di riferimento,
// dopo aver registrato anche la misura letterale. Nessun dato del prodotto.
export function applicaDecisioni(tasti,telefonoCollegato) {
  const aggiornati=[]
  for (const b of tasti) {
    const nome=b.innerText.trim()
    if (!['Importa','Esporta','Riavvia'].includes(nome) &&
        !(telefonoCollegato && ['Passa al PC','Prova','Torna a questa'].includes(nome))) continue
    if (b.getAttribute('aria-disabled')==='true' || b.disabled) continue
    b.setAttribute('aria-disabled','true')
    if (nome==='Passa al PC') b.disabled=true
    aggiornati.push(nome)
  }
  return aggiornati
}

export async function misuraDecisioni(ref,base,prodotto,dati,misura,telefonoCollegato) {
  const prima=await ref.screenshot({...opzioni,path:base+'-letterale.png'})
  const letterale=await misura()
  const comandi=await ref.locator('#app button').evaluateAll(applicaDecisioni,telefonoCollegato)
  const note=await ref.evaluate(telefono=>{
    const modifiche=[]
    const richiesta=telefono && document.querySelector('#app #richiesta')
    if (richiesta) {
      richiesta.disabled=true
      modifiche.push('Modifica a parole sul PC')
    }
    for (const n of document.querySelectorAll('#app .striscia .piccolo')) {
      if (n.textContent==='· versione 1 · anteprima coi tuoi dati veri') {
        n.textContent='· versione 1 · anteprima'
        modifiche.push('NAS senza permesso di lettura')
      }
    }
    return modifiche
  },telefonoCollegato)
  const originale=await misura()
  const bozzetto=await ref.screenshot({...opzioni,path:base+'-bozzetto.png'})
  if (comandi.length || note.length) {
    const dir=join(cartella(dati.pacco),'letterali')
    mkdirSync(dir,{recursive:true})
    salvaConfronto(join(dir,dati.nome),prodotto,prima,{...dati,originale:letterale})
  }
  return {originale,bozzetto,decisioni:[...comandi,...note]}
}

export async function confrontaScena(page,browser,pacco,s,scena,stato) {
  const {width,height,tel,tema} = s
  const nome = [pacco,scena,stato,s.nome].join('-')
  const base = join(cartella(pacco),nome)
  await stabile(page)
  const prodotto = await page.screenshot({...opzioni,path:base+'-prodotto.png'})
  const attuale = await struttura(page,false,pacco)
  const tipo = tel?'telefono':'schermo'
  const completo = pacco===5 && scena==='rilasci'
  const html = readFileSync(join(bozzetti,completo?'bozzetto-evolution-completamento-5-2026-12-15.html':'bozzetto-evolution-'+tipo+'-2026-12-14.html'))
  const sha = createHash('sha256').update(html).digest('hex')
  expect(sha).toBe(completo?'72df4723182d976386062e127de33c40a235e87748b5d753381f256a8028f2c7'
    :tel?'73b67313b9770e7c3265ff72b775096909f1c2f872e6f1b27a5db76e23a9ce39':'67056b945d96495e512df1285b6616c8e2022033c3e5fb07a3cf625dfa08f25a')
  expect(browser.version()).toBe('151.0.7922.34')
  const ref = await browser.newPage({viewport:{width,height},deviceScaleFactor:1,colorScheme:tema,
    locale:'it-IT',timezoneId:'Europe/Rome',reducedMotion:'reduce',serviceWorkers:'block'})
  try {
    await ref.route('**/*',r=>r.abort())
    await ref.clock.setFixedTime(oggi)
    await ref.setContent(html.toString('utf8'))
    await ref.evaluate(({tel,tema,scena,stato}) => {
      if (scena==='rilasci') {
        window.__dispositivo(tel?'telefono':'pc')
        window.__tema(tema)
        window.__vai(stato==='dopo'?'rilasci-dopo':'rilasci')
        return
      }
      document.documentElement.dataset.talosMode = tema
      window.__misura = true
      window.__vai(scena,'A','B')
      const clic = azione => document.querySelector('[data-azione="'+azione+'"]')?.click()
      if (stato === 'icona') clic('icona')
      if (stato === 'dopo') clic('riepilogo')
      if (stato === 'v3') clic(tel?'versione':'torna')
      if (stato === 'spiegazione') clic('riavvia')
      if (stato === 'rinviata') clic('nonora')
      if (stato === 'sfocata') window.dispatchEvent(new Event('blur'))
      if (stato === 'recupero') clic('guasto')
      if (stato === 'controlli') clic('controlli')
      if (stato === 'corta') clic('prova')
    },{tel,tema,scena,stato})
    if (!tel && ['pronta','spiegazione','attivata'].includes(stato)) {
      await ref.locator('#btnAttiva:enabled').waitFor({timeout:4000})
      if (stato === 'attivata') await ref.locator('#btnAttiva').evaluate(b=>b.click())
    }
    await stabile(ref)
    await ref.screenshot({...opzioni,path:base+'-grezzo.png'})
    const modifiche = await ref.evaluate(({tel,scena,stato})=>{
      const rimosse = []
      const nascondi = n => {
        if (!n) return
        rimosse.push([n.className,n.offsetWidth,n.offsetHeight])
        // Il DOM canonico esclude i comandi dimostrativi anche dal conteggio.
        if (n.matches('.simula,.piccolo')) n.remove()
        else n.style.display='none'
      }
      if (!tel || scena==='rilasci') {
        nascondi(document.querySelector('.testa'))
        nascondi(document.querySelector('[data-azione=rigioca]')?.closest('.piccolo'))
      } else {
        document.querySelectorAll('.simula').forEach(nascondi)
        if (scena==='carta' && stato!=='rinviata') salta(true)
      }
      for (const n of document.querySelectorAll('.ni .lb')) {
        if (n.textContent === 'Officina attrezzi') n.textContent='Officina strumenti'
      }
      if (!tel && stato==='fondo') {
        const corpo=document.querySelector('.lato-corpo')
        corpo.scrollTop=corpo.scrollHeight
      }
      return rimosse
    },{tel,scena,stato})
    await stabile(ref)
    const dati = {pacco,nome,sha,browser:browser.version(),modifiche,attuale}
    const {originale,bozzetto,decisioni}=await misuraDecisioni(ref,base,prodotto,dati,
      ()=>struttura(ref,true,pacco),tel && (scena==='dettaglio' || scena==='creazioni'))
    salvaConfronto(base,prodotto,bozzetto,{...dati,originale,decisioni})
  } finally { await ref.close(); await page.bringToFront() }
}

export function verificaManifesto(pacco,scene) {
  const d = cartella(pacco)
  const attesi = schermi.flatMap(s=>scene(s).map(x=>pacco+'-'+x+'-'+s.nome+'.json')).sort()
  const elenco = readdirSync(d).filter(f=>f.endsWith('.json')).sort()
  writeFileSync(join(d,'manifesto.txt'),attesi.join('\n'))
  expect.soft(elenco).toEqual(attesi)
  const scarti = []
  const tabella = ['|Scena|Pixel %|Max regione %|Scarti struttura|','|---|---:|---:|---:|']
  for (const file of elenco) {
    const r = JSON.parse(readFileSync(join(d,file)))
    const peggiore = Math.max(...r.regioni.map(x=>x.percento))
    if (r.percento>0.10 || peggiore>0.20 || r.errori.length) scarti.push(file)
    tabella.push('|'+[r.nome,r.percento.toFixed(5),peggiore.toFixed(5),r.errori.length].join('|')+'|')
  }
  writeFileSync(join(d,'differenze.md'),tabella.join('\n'))
  expect(scarti,'Soglie senza maschere, semantica e geometria').toEqual([])
}
