import { t, tn, linguaCorrenteDiT } from './lingua.js'
import { iconaCreazione as ic, segnoCreazione } from './evoluzione-segno.js'

const API = '/api/v1/creazioni'
const url = API + '/gestione/impostazioni'
const GB = 1024 ** 3
const limiti = [2, 5, 10]
const intervalli = [300, 900, 3600]
const sezioni = [
  ['appearance','image'], ['chat','pref-chat'], ['tools','settings'], ['memoria','book-marked'],
  ['privacy','shield'], ['telefoni','phone'], ['models','pref-cpu'], ['costi','gauge'],
  ['workspace','folder'], ['account','stethoscope'], ['aggiornamenti','download'], ['creazioni','segno'],
]

function el(tag, classe, ...figli) {
  const n = document.createElement(tag)
  if (classe) n.className = classe
  n.append(...figli)
  return n
}
const div = (classe,...figli) => el('div', classe, ...figli)
const p = (...figli) => el('p', '', ...figli)
const h4 = (...figli) => el('h4', '', ...figli)
const label = (n, testo) => n.setAttribute('aria-label', testo)
const focus = n => n?.focus({ preventScroll:true })
const opzione = (valore,testo) => {
  const n = el('option','',testo)
  n.value = String(valore)
  return n
}
const nomeSezione = id => id === 'creazioni' ? t('evoluzione.settings.master') : t('impostazioni.sections.' + id + '.title')
const nuova = () => el('span','pill info destra',t('evoluzione.settings.new'))
const normalizza = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
function bottone(classe, fn, ...figli) {
  const b = el('button', classe, ...figli)
  b.type = 'button'
  b.addEventListener('click', () => { if (!b.disabled && b.isConnected) fn(b) })
  return b
}
function interruttore(chiave, testo, acceso, fn) {
  const b = bottone('switch',fn,el('i'))
  label(b,testo)
  b.setAttribute('role','switch')
  b.setAttribute('aria-checked',String(acceso))
  b.dataset.sw = chiave
  return b
}

function barraSezioni(mobile, scegli, preferenze) {
  if (mobile) {
    const s = el('select','campo',...sezioni.map(([id]) => opzione(id,nomeSezione(id))))
    s.dataset.calmNative = ''
    s.dataset.sezione = ''
    s.value = 'creazioni'
    s.addEventListener('change', () => scegli(s.value))
    return el('label','sezione',el('span','sotto',t('evoluzione.settings.section')),s,nuova())
  }
  const ricerca = el('input')
  ricerca.type = 'search'
  ricerca.placeholder = t('impostazioni.view.words.placeholder')
  label(ricerca,t('modello.settings.searchASetting'))
  const lista = div('')
  lista.setAttribute('role','tablist')
  lista.setAttribute('aria-orientation','vertical')
  const nessuna = el('p','sotto',t('impostazioni.view.words.empty'))
  nessuna.hidden = true
  const nav = el('nav','',el('label','cerca',ic('search'),ricerca),lista,nessuna)
  label(nav,t('modello.settings.settingsSections'))
  label(lista,t('modello.settings.settingsSections'))
  const gruppi = [el('span','eyebrow',t('modello.settings.behavior')),el('span','eyebrow',t('modello.settings.infrastructure'))]
  const pulsanti = sezioni.map(([id,icona],i) => {
    if (i===0 || i===6) lista.append(gruppi[i/6])
    const attiva = id === 'creazioni'
    const b = bottone('ni',()=>scegli(id),ic(icona),el('span','lb',nomeSezione(id)))
    b.id = 'setting-evo-tab-' + id
    b.dataset.evoTab = id
    b.setAttribute('role','tab')
    b.setAttribute('aria-controls','setting-evo-pannello')
    b.setAttribute('aria-selected',String(attiva))
    b.tabIndex = attiva ? 0 : -1
    if (attiva) { b.append(nuova()); b.setAttribute('aria-current','page') }
    lista.append(b)
    return b
  })
  const visibili = () => pulsanti.filter(b=>!b.hidden)
  const parole = sezioni.map(([id]) => normalizza([nomeSezione(id),...(id === 'creazioni'
    ? [t('evoluzione.settings.storage'),t('evoluzione.settings.changeLimit'),t('evoluzione.settings.proposals'),
      t('evoluzione.settings.refresh'),t('evoluzione.settings.homeTile'),t('evoluzione.settings.phone'),
      t('evoluzione.settings.resume'),t('evoluzione.settings.signature'),...preferenze.map(c=>c.nome)]
    : [t('impostazioni.sections.' + id + '.description'),t('impostazioni.sections.' + id + '.scope')])].join(' ')))
  ricerca.addEventListener('input',()=>{
    const termini = normalizza(ricerca.value).trim().split(/\s+/u)
    pulsanti.forEach((b,i)=>{ b.hidden = !termini.every(x=>parole[i].includes(x)) })
    gruppi[0].hidden = pulsanti.slice(0,6).every(b=>b.hidden)
    gruppi[1].hidden = pulsanti.slice(6).every(b=>b.hidden)
    nessuna.hidden = visibili().length > 0
    const primo = visibili().find(b=>b.dataset.evoTab==='creazioni') ?? visibili()[0]
    for (const b of pulsanti) b.tabIndex = b === primo ? 0 : -1
  })
  ricerca.addEventListener('keydown',e=>{
    if (e.key==='Enter' && !e.isComposing && visibili().length) {
      e.preventDefault()
      scegli(visibili()[0].dataset.evoTab)
    }
  })
  lista.addEventListener('keydown',e=>{
    const voci = visibili(), i = voci.indexOf(e.target)
    if (i<0) return
    const indice = { Home:0, End:voci.length-1, ArrowDown:(i+1)%voci.length, ArrowUp:(i+voci.length-1)%voci.length }[e.key]
    if (!Number.isInteger(indice)) return
    e.preventDefault()
    for (const b of voci) b.tabIndex = b===voci[indice] ? 0 : -1
    focus(voci[indice])
  })
  return nav
}

const ACCENSIONE = 'talos.evoluzione.accensione.v1'
function verificaAccensione(d) {
  if (typeof d.accesa!=='boolean' || d.finestraPC!==true || ![null,'interrotta','illeggibile'].includes(d.avviso) ||
      (d.avviso!=='illeggibile' && !d.revisione)) throw new Error('IMPOSTAZIONI_NON_VALIDE')
  return d
}

function verifica(d) {
  if (d?.schema === ACCENSIONE) return verificaAccensione(d)
  if (d?.schema !== 'talos.evoluzione.preferenze.v1' || !d.revisione ||
      ![d.accesa,d.proposte,d.proposteEffettive].every(v=>typeof v==='boolean') ||
      !Number.isSafeInteger(d.fermate) || d.fermate < 0 ||
      !Number.isSafeInteger(d.disco?.byte) || d.disco.byte < 0 || !limiti.includes(d.disco.tetto/GB) ||
      !Array.isArray(d.preferenze) || !d.preferenze.every(c=>/^crz_[a-zA-Z0-9]{6,40}$/u.test(c?.id) &&
        c.revisione && c.impronta && Number.isSafeInteger(c.versione) && c.versione>0 && typeof c.nome==='string' &&
        (c.aggiornaOgni===undefined || intervalli.includes(c.aggiornaOgni)) &&
        (c.mostraHome===undefined || typeof c.mostraHome==='boolean')) ||
      new Set(d.preferenze.map(c=>c.id)).size!==d.preferenze.length) throw new Error('IMPOSTAZIONI_NON_VALIDE')
  return d
}

function spazio(byte) {
  const lingua = linguaCorrenteDiT()
  return (byte/GB).toLocaleString(lingua === 'qps' ? 'en' : lingua,{maximumFractionDigits:1}) + ' GB'
}

function avviso(byte,tetto,remoto,anteprima,ripresi) {
  const percentuale = Math.floor(byte*100/tetto)
  const pieno = byte >= tetto
  if (percentuale<80 && (anteprima || !ripresi)) return null
  const titolo = byte>tetto ? t('evoluzione.settings.lower') : pieno ? t('evoluzione.settings.full')
    : percentuale>=80 ? t('evoluzione.settings.warning',{percentuale}) : t('evoluzione.settings.resume')
  const frase = pieno ? (anteprima ? t('evoluzione.settings.previewHalt') :
    t('evoluzione.settings.halt')+' '+(remoto ? t('evoluzione.settings.increaseMobile') : t('evoluzione.settings.increase')))
    : percentuale>=80 ? t('evoluzione.settings.remaining',{spazio:spazio(tetto-byte)}) : t('evoluzione.settings.resumeHint')
  const n = div('avviso'+(pieno?' fermo':percentuale<80?' ripresa':''),ic(percentuale<80?'circle-check':'alert'),
    div('',el('b','',titolo),el('span','',frase)))
  n.setAttribute('role',pieno?'alert':'status')
  return n
}

function quotaDelleImpostazioni(qui, b,prova = qui.dati.disco.tetto/GB) {
  if (!qui.dati.accesa || qui.occupato) return
  const azioni = div('azioni')
  for (const n of limiti) {
    const tasto = bottone('tb'+(prova===n?' pri':''),()=>{
      if (qui.remoto()) {
        qui.quota(b,n)
        focus(qui.foglio.querySelector('[aria-pressed=true]'))
      } else { qui.chiudi(); void qui.cambiaLimite(n) }
    },spazio(n*GB))
    tasto.dataset.gb = String(n)
    tasto.dataset.azione = 'gb'
    tasto.setAttribute('aria-pressed',String(n===prova))
    azioni.append(tasto)
  }
  const figli = [azioni,el('p','sopra',qui.uso()+'.')]
  if (qui.remoto()) {
    if (prova*GB !== qui.dati.disco.tetto) {
      figli.push(p(el('b','',t('evoluzione.settings.previewLimit',{limite:spazio(prova*GB)}))))
      const nota = avviso(qui.dati.disco.byte,prova*GB,true,true,false)
      if (nota) figli.push(nota)
    }
    const motivo = el('p','sotto sopra',t('evoluzione.settings.limitMobile'))
    figli.push(motivo,qui.passaPC(motivo))
  } else figli.push(el('p','sotto',t('evoluzione.settings.limitHint')))
  qui.mostra(t('evoluzione.settings.storage'),b,...figli)
}

function discoDelleImpostazioni(qui, ripresi) {
  const { byte,tetto } = qui.dati.disco
  const cambia = bottone('tb sm'+(qui.mobile()?' destra':''),b=>qui.quota(b),t('evoluzione.settings.changeLimit'))
  cambia.dataset.azione='limite'
  const titolo = h4(t('evoluzione.settings.storage'))
  const n = div('',qui.mobile()?div('linea',titolo,cambia):titolo,p(qui.uso()+'. '+t('evoluzione.settings.storageHint')))
  const riempimento = el('i')
  const barra = div('barretta'+(byte>=tetto?' piena':''),riempimento)
  const percentuale = Math.min(100, Math.round(byte*10000/tetto)/100)
  riempimento.style.width = percentuale+'%'
  barra.setAttribute('role','meter')
  label(barra,t('evoluzione.settings.storage'))
  barra.setAttribute('aria-valuenow',String(percentuale))
  barra.setAttribute('aria-valuetext',qui.uso())
  barra.title = byte+' / '+tetto+' B'
  n.append(barra)
  const nota = avviso(byte,tetto,qui.remoto(),false,ripresi)
  if (nota) n.append(nota)
  const riga = div('imp-riga',n)
  if (!qui.mobile()) riga.append(cambia)
  return riga
}

function preferenzeDelleImpostazioni(qui) {
  const carta = div('card')
  for (const c of qui.dati.preferenze) {
    function riga(testo,controllo) {
      controllo.dataset.preferenza = c.id
      const titolo = h4(ic(c.icona),' '+c.nome+' ',segnoCreazione(true))
      carta.append(div('imp-riga',div('',titolo,p(testo)),controllo))
    }
    if (c.aggiornaOgni!==undefined) {
      const s = el('select','campo',...intervalli.map(n=>opzione(n,n===3600 ? t('evoluzione.settings.hour')
        : t('evoluzione.settings.minutes',{minuti:n/60}))))
      s.dataset.calmNative = ''
      s.dataset.frequenza=''
      s.value = String(c.aggiornaOgni)
      label(s,t('evoluzione.settings.refreshLabel',{nome:c.nome}))
      s.addEventListener('change',()=>{
        const n = Number(s.value)
        s.value = String(c.aggiornaOgni)
        if (!s.isConnected || !qui.dati.accesa || qui.occupato || !intervalli.includes(n)) return
        if (qui.remoto()) qui.soloPC(s,t('evoluzione.settings.pcRefresh',{nome:c.nome}))
        else void qui.salvaPreferenza(c,{aggiornaOgni:n})
      })
      riga(t('evoluzione.settings.refresh'),s)
    }
    if (c.mostraHome!==undefined) riga(t('evoluzione.settings.homeTile'),interruttore('home',
      t('evoluzione.settings.homeLabel',{nome:c.nome}),c.mostraHome,()=>qui.salvaPreferenza(c,{mostraHome:!c.mostraHome})))
  }
  carta.append(el('p','piccolo sopra',t('evoluzione.settings.permissionsHint')))
  return carta
}

// ── The signature row. Reading the state never wakes the security chip; only a click on this PC does. The software signature is
// never chosen by this page: after a refusal, or on a PC without the chip, the person picks one of the two exits and confirms it.
// «Check the key» only looks; creating it has its own button and question. The server's own notices use technical words, so the
// row speaks with its own.
const urlFirma = API + '/gestione/firmatore'
const statiDellaFirma = ['non-scelto','chiave-assente','tpm','firmatore-software','tpm-errore','senza-firma']

function verificaFirma(f) {
  if (!statiDellaFirma.includes(f?.stato) || !Array.isArray(f.scelte)) throw new Error('FIRMA_NON_VALIDA')
  return f
}

// The one gesture towards the chip that this state allows (null: none). Decided from what the server already knows, never by asking the chip.
function gestoColChip({ stato, scelte, motivo, firmaMancata, chiaveRegistrata }) {
  if (firmaMancata) return 'controlla'
  if (stato==='tpm' || motivo==='piattaforma') return null
  if (stato==='chiave-assente') return 'crea'
  if (scelte.includes('software') || stato==='firmatore-software' || stato==='senza-firma') return 'riprova'
  return chiaveRegistrata || scelte.includes('riprova') ? 'controlla' : 'crea'
}

function parlaDellaFirma({ stato, scelte, motivo, firmaMancata, chiaveRegistrata, softwareUsato }) {
  if (firmaMancata) return { segno:'fermo', titolo:t('evoluzione.settings.signatureStopped'), frase:t('evoluzione.settings.signatureStoppedHint') }
  if (stato==='tpm' && motivo==='chiave-comparsa') return { segno:'', titolo:t('evoluzione.settings.signatureSwitched'),
    frase:softwareUsato===null?t('evoluzione.settings.signatureSwitchedUnknownHint')
      :softwareUsato===false?t('evoluzione.settings.signatureSwitchedFirstHint'):t('evoluzione.settings.signatureSwitchedHint') }
  if (stato==='tpm') return { frase:t('evoluzione.settings.signatureChip') }
  if (stato==='firmatore-software') return { segno:'', titolo:t('evoluzione.settings.signatureSoftware'), frase:t('evoluzione.settings.signatureSoftwareHint') }
  if (stato==='senza-firma') return { segno:'', titolo:t('evoluzione.settings.signatureNone'), frase:t('evoluzione.settings.signatureNoneHint') }
  if (stato==='non-scelto' && chiaveRegistrata) return { frase:t('evoluzione.settings.signatureUnchecked') }
  if (stato==='non-scelto' || stato==='chiave-assente') return { frase:t('evoluzione.settings.signatureNoKey') }
  if (!scelte.includes('software'))
    return { segno:'fermo', titolo:t('evoluzione.settings.signatureSilent'), frase:t('evoluzione.settings.signatureSilentHint') }
  if (motivo==='tpm-assente') return { segno:'fermo', titolo:t('evoluzione.settings.signatureNoChip'), frase:t('evoluzione.settings.signatureNoChipHint') }
  const muto = motivo==='tpm-visto' || motivo==='tpm-servizio-spento' // the chip is there but did not answer: it refused nothing
  return { segno:'fermo', titolo:muto?t('evoluzione.settings.signatureSilent'):t('evoluzione.settings.signatureRefused'),
    frase:t('evoluzione.settings.signatureRefusedHint') }
}

// Why the chip gave no key, in the server's own words and the page's language. Always written as text; an older server sends none.
function causaDellaFirma({ causa }) {
  const testo = causa?.[linguaCorrenteDiT()]
  return typeof testo==='string' ? testo.trim() : ''
}

// Creations were switched off with the question still open: the yes sends nothing, and the row says so.
function spiegaLeSpente(qui) {
  if (qui.firmaInCorso || !qui.dati) return
  qui.chiudi()
  qui.esitoFirma = t('evoluzione.settings.signatureOff')
  riempiLaFirma(qui)
  if (qui.nodoFirma?.isConnected) focus(qui.nodoFirma)
}

async function scegliLaFirma(qui, scelta) {
  if (qui.firmaInCorso || !qui.dati?.accesa) return spiegaLeSpente(qui)
  const prima = qui.firma?.stato
  qui.firmaInCorso = true
  qui.esitoFirma = null
  qui.chiudi()
  riempiLaFirma(qui)
  try {
    qui.firma = verificaFirma(await qui.apiPost(urlFirma,{ scelta,conferma:true }))
    if (prima==='tpm-errore' && qui.firma.stato===prima) qui.esitoFirma = t('evoluzione.settings.signatureSame')
  } catch {
    qui.esitoFirma = t('evoluzione.settings.signatureFailed')
    try { qui.firma = verificaFirma(await qui.apiGet(urlFirma)) } catch { /* the last known state stays on screen */ }
  } finally {
    qui.firmaInCorso = false
  }
  if (!qui.dati || !qui.nodoFirma?.isConnected) return
  riempiLaFirma(qui)
  focus(qui.nodoFirma.querySelector('button') ?? qui.nodoFirma)
}

const motiviSospetti = ['chiave-tpm-rifiutata','tpm-visto']

function confermaLaFirma(qui, b, scelta) {
  const [domanda,spiega,si] = {
    software:()=>[t('evoluzione.settings.signatureSoftwareAsk'),t('evoluzione.settings.signatureSoftwareHint'),t('evoluzione.settings.signatureUseSoftware')],
    crea:()=>[t('evoluzione.settings.signatureCreateAsk'),t('evoluzione.settings.signatureCreateHint'),t('evoluzione.settings.signatureCreate')],
    riprova:()=>[t('evoluzione.settings.signatureRetryAsk'),t('evoluzione.settings.signatureRetryHint'),t('evoluzione.settings.signatureRetry')],
  }[scelta]()
  // The chip answered before, or gave a key that is not the right one: someone may have changed something. The sheet says so, and
  // what is in front (and takes the focus) is checking the key again; the software keeps its own, plain button.
  const sospetta = scelta==='software' && motiviSospetti.includes(qui.firma?.motivo)
  const causa = scelta==='software' ? causaDellaFirma(qui.firma) : ''
  const conferma = bottone(sospetta?'tb':'tb pri',()=>scegliLaFirma(qui,scelta),si)
  conferma.dataset.azione = 'firma-conferma'
  const controlla = sospetta && bottone('tb pri',()=>scegliLaFirma(qui,'controlla'),t('evoluzione.settings.signatureCheck'))
  qui.mostra(domanda,b,...(causa?[p(causa)]:[]),p(spiega),div('azioni sopra',bottone('tb',qui.chiudi,t('chat.common.cancel')),conferma,...(controlla?[controlla]:[])))
  if (controlla) focus(controlla)
}

function riempiLaFirma(qui) {
  const nodo = qui.nodoFirma
  if (!nodo || !qui.firma) return
  const { stato, scelte, firmaMancata } = qui.firma
  const { segno, titolo, frase } = parlaDellaFirma(qui.firma)
  const n = div('',h4(t('evoluzione.settings.signature')),p(t('evoluzione.settings.signatureHint')))
  if (titolo) {
    const causa = causaDellaFirma(qui.firma)
    const nota = div('avviso'+(segno?' '+segno:''),ic('alert'),div('',el('b','',titolo),...(causa?[el('span','',causa+' ')]:[]),el('span','',frase)))
    nota.setAttribute('role',segno?'alert':'status')
    n.append(nota)
  } else n.append(p(frase))
  if (qui.esitoFirma) {
    const esito = div('errore',qui.esitoFirma)
    esito.setAttribute('role','alert')
    n.append(esito)
  }
  const tasto = (azione,scelta,testo) => {
    const b = bottone('tb sm',()=>{
      if (!qui.dati?.accesa) return
      return scelta==='controlla' ? scegliLaFirma(qui,scelta) : confermaLaFirma(qui,b,scelta) // only the check changes nothing
    },testo)
    b.dataset.azione = azione
    b.disabled = !!qui.firmaInCorso
    return b
  }
  const tasti = [], col = gestoColChip(qui.firma)
  if (col) tasti.push(tasto(col==='crea'?'firma-crea':'firma-controlla',col,qui.firmaInCorso?t('evoluzione.settings.signatureChecking')
    :col==='crea'?t('evoluzione.settings.signatureCreate')
    :stato==='non-scelto'||firmaMancata?t('evoluzione.settings.signatureCheck'):t('evoluzione.settings.signatureRetry')))
  if (scelte.includes('software')) tasti.push(tasto('firma-software','software',t('evoluzione.settings.signatureUseSoftware')))
  if (tasti.length) n.append(div('azioni sopra',...tasti))
  nodo.dataset.firma = stato
  nodo.tabIndex = -1
  nodo.replaceChildren(div('imp-riga',n))
}

// Without a signer (or with an older server) the page simply has no such row: everything else keeps working.
async function leggiLaFirma(qui) {
  if (qui.dati?.schema===ACCENSIONE || qui.remoto()) return
  const mia = qui.generazione
  try {
    const firma = verificaFirma(await qui.apiGet(urlFirma))
    if (mia!==qui.generazione || qui.firmaInCorso) return
    qui.firma = firma
    riempiLaFirma(qui)
  } catch { /* no row */ }
}

function firmaDelleImpostazioni(qui) {
  qui.nodoFirma = div('')
  if (qui.remoto()) { // the server answers only the window of this PC: the phone reads why
    qui.nodoFirma.dataset.firma = 'pc'
    qui.nodoFirma.append(div('imp-riga',div('',h4(t('evoluzione.settings.signature')),p(t('evoluzione.settings.signatureHint')),
      el('p','pc-only',t('evoluzione.settings.pcSignature')))))
  } else riempiLaFirma(qui)
  return qui.nodoFirma
}

function disegnaPannelloDelleImpostazioni(qui, ripresi = false) {
  const breve = qui.mobile()
  const master = t('evoluzione.settings.master')
  const testo = div('',h4(master))
  if (qui.dati.accesa) testo.append(p(breve?t('evoluzione.settings.masterMobile'):t('evoluzione.settings.masterHint')))
  else {
    const conteggio = breve ? t('evoluzione.settings.countMobile',{numero:qui.dati.fermate})
      : tn('evoluzione.settings.countOne','evoluzione.settings.countMany',qui.dati.fermate)
    testo.append(p(el('b','chiaro',t('evoluzione.settings.stopped')),' '+conteggio+' '+
      (breve?t('evoluzione.settings.restoreMobile'):t('evoluzione.settings.restoreHint'))))
    if (qui.remoto()) testo.append(el('p','pc-only',t('evoluzione.settings.reactivate')))
  }
  const principale = interruttore('ev',master,qui.dati.accesa,b=>{
    if (!qui.dati.accesa && qui.remoto()) return qui.soloPC(b,t('evoluzione.settings.pcMaster'))
    void qui.salva(url,{ revisione:qui.dati.revisione,modifiche:{accesa:!qui.dati.accesa} },'[data-sw=ev]')
  })
  const proposte = t('evoluzione.settings.proposals')
  const prop = interruttore('prop',proposte,qui.dati.accesa && qui.dati.proposteEffettive,b=>{
    if (!qui.dati.accesa) return
    if (!qui.dati.proposte && qui.remoto()) return qui.soloPC(b,t('evoluzione.settings.pcProposals'))
    void qui.salva(url,{ revisione:qui.dati.revisione,modifiche:{proposte:!qui.dati.proposte} },'[data-sw=prop]')
  })
  const campi = el('fieldset','',
    div('imp-riga',div('',h4(proposte),p(t('evoluzione.settings.proposalsHint'))),prop),
    qui.disco(ripresi),
    firmaDelleImpostazioni(qui),
    div('imp-riga',div('',h4(t('evoluzione.settings.phone')),p(breve?t('evoluzione.settings.phoneMobile'):t('evoluzione.settings.phoneHint')))),
    div('eyebrow',t('evoluzione.settings.preferences')),qui.preferenze())
  campi.disabled = !qui.dati.accesa
  qui.pannello.replaceChildren(div('imp-riga',testo,principale),campi)
}

// Creations off since the start of TALOS: one switch and, when the choice could not be read, the reason.
function disegnaPannelloDaSpenta(qui) {
  const { accesa, avviso } = qui.dati
  const master = t('evoluzione.settings.master')
  const testo = div('',h4(master),p(accesa ? t('evoluzione.settings.onNextStart') : t('evoluzione.settings.offSinceStart')))
  const principale = interruttore('ev',master,accesa,()=>{
    void qui.salva(url,{ revisione:qui.dati.revisione,modifiche:{accesa:!qui.dati.accesa} },'[data-sw=ev]')
  })
  principale.disabled = avviso === 'illeggibile'
  const nodi = [div('imp-riga',testo,principale)]
  if (avviso) {
    const n = div('errore',avviso === 'illeggibile' ? t('evoluzione.settings.choiceUnreadable') : t('evoluzione.settings.choiceInterrupted'))
    n.setAttribute('role','alert')
    nodi.unshift(n)
  }
  qui.pannello.replaceChildren(...nodi)
}

export function creaImpostazioniCreazioni({ contenitore, apiGet, apiPost, soloPc = () => false,
  scegliSezione, aggiornate, apriCassetto }) {
  const qui = {
    get dati() { return dati }, set dati(v) { dati = v }, get occupato() { return occupato }, set occupato(v) { occupato = v },
    get remoto() { return remoto }, get quota() { return quota }, get foglio() { return foglio }, set foglio(v) { foglio = v },
    get chiudi() { return chiudi }, get cambiaLimite() { return cambiaLimite }, get uso() { return uso }, get passaPC() { return passaPC },
    get mostra() { return mostra }, get mobile() { return mobile }, get soloPC() { return soloPC }, get salvaPreferenza() { return salvaPreferenza },
    get salva() { return salva }, get disco() { return disco }, get preferenze() { return preferenze },
    get pannello() { return pannello }, set pannello(v) { pannello = v }, get generazione() { return generazione },
    apiGet, apiPost, firma:null, nodoFirma:null, esitoFirma:null, firmaInCorso:false }
  const schermo = globalThis.matchMedia?.('(max-width:740px)')
  const mobile = () => !!schermo?.matches
  let dati, radice, pannello, foglio, ritorno, generazione = 0, occupato = false
  const remoto = () => soloPc() || dati?.finestraPC === false
  const uso = () => t('evoluzione.settings.usage',{usato:spazio(dati.disco.byte),limite:spazio(dati.disco.tetto)})
  function chiudi() {
    if (!foglio) return
    foglio.close?.()
    foglio.remove()
    foglio = null
    if (ritorno?.isConnected) focus(ritorno)
    ritorno = null
  }
  function mostra(titolo,b,...figli) {
    if (!foglio) {
      ritorno = b
      foglio = el('dialog','foglio')
      foglio.setAttribute('role','dialog')
      foglio.setAttribute('aria-modal','true')
      foglio.addEventListener('cancel',e=>{ e.preventDefault(); chiudi() })
      foglio.addEventListener('click',e=>{
        if (e.target!==foglio) return
        const r = foglio.getBoundingClientRect()
        if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) chiudi()
      })
      radice.append(foglio)
    }
    const x = bottone('tb gh ico',chiudi,ic('x'))
    label(x,t('chat.common.close'))
    x.dataset.azione='chiudi'
    label(foglio,titolo)
    foglio.replaceChildren(div('bp',el('h2','',titolo),x),div('corpo',...figli))
    if (!foglio.open) foglio.showModal?.()
  }
  function passaPC(nota) {
    const b = el('button','tb sopra',ic('pc'),t('evoluzione.settings.goPc'))
    b.type = 'button'
    b.disabled = true
    b.dataset.azione = 'passa-pc'
    nota.id = 'evo-motivo-pc'
    nota.classList.add('evo-motivo-pc')
    b.setAttribute('aria-describedby',nota.id)
    b.title = t('evoluzione.settings.manualPc')
    return b
  }
  function soloPC(b,frase) {
    const nota = el('p','sotto',t('evoluzione.settings.manualPc'))
    const passa = passaPC(nota)
    passa.className='tb pri'
    mostra(t('evoluzione.settings.pc'),b,p(frase),nota,
      div('azioni sopra',bottone('tb',chiudi,t('chat.common.close')),passa))
  }
  function quota(...a) { return quotaDelleImpostazioni(qui, ...a) }

  function disco(...a) { return discoDelleImpostazioni(qui, ...a) }

  function preferenze(...a) { return preferenzeDelleImpostazioni(qui, ...a) }

  function disegnaPannello(...a) {
    return dati.schema===ACCENSIONE ? disegnaPannelloDaSpenta(qui) : disegnaPannelloDelleImpostazioni(qui, ...a)
  }

  function disegna() {
    chiudi()
    const scroll = radice?.querySelector('.corpo')?.scrollTop ?? 0
    const titolo = el('h2','',t('modello.settings.settings'))
    const testa = div('bp')
    if (mobile()) {
      const menu = bottone('tb gh ico',()=>apriCassetto?.(),ic('menu'))
      label(menu,t('evoluzione.manage.menu'))
      menu.disabled = !apriCassetto
      testa.append(menu,titolo,ic('gear'))
    } else testa.append(ic('gear'),titolo)
    pannello = div('')
    pannello.id = 'setting-evo-pannello'
    pannello.dataset.evoPannello=''
    if (!mobile()) {
      pannello.setAttribute('role','tabpanel')
      pannello.setAttribute('aria-labelledby','setting-evo-tab-creazioni')
    }
    const barra = barraSezioni(mobile(),id=>{
      if (id==='creazioni') return focus(pannello.querySelector('[data-sw=ev]'))
      if (sezioni.some(([s])=>s===id)) scegliSezione?.(id)
    },dati.preferenze ?? [])
    disegnaPannello()
    const corpo = mobile()?div('corpo',barra,pannello):div('corpo',div('imp',barra,pannello))
    radice = div('evo-impostazioni',div('evo-impostazioni-pagina',testa,corpo))
    contenitore.replaceChildren(radice)
    corpo.scrollTop = scroll
  }
  function errore(n,frase) {
    const messaggio = div('errore',frase,' ',bottone('tb sm',()=>aggiornaImpostazioni(),t('evoluzione.manage.retry')))
    messaggio.setAttribute('role','alert')
    n.append(messaggio)
  }
  async function salva(percorso,corpo,selettore) {
    if (occupato || !radice?.isConnected) return
    const mia = generazione
    const prima = dati.disco
    occupato = true
    pannello.setAttribute('aria-busy','true')
    try {
      const risposta = await apiPost(percorso,corpo)
      if (mia!==generazione) return
      dati = verifica(percorso.endsWith('/preferenze') ? { ...dati,preferenze:risposta.preferenze } : risposta)
      if (dati.schema===ACCENSIONE) { // the choice counts from the next start: the live view must not wake up now
        disegnaPannello()
        return focus(pannello.querySelector(selettore))
      }
      const ripresi = prima.byte>=prima.tetto && dati.disco.byte<dati.disco.tetto
      disegnaPannello(ripresi)
      focus(pannello.querySelector(selettore))
      if (corpo.limiteGB) [...pannello.querySelectorAll('.avviso')].find(n=>!qui.nodoFirma?.contains(n))?.scrollIntoView?.({block:'nearest'})
      await aggiornate?.(dati)
    } catch {
      if (mia===generazione) {
        disegnaPannello()
        errore(pannello,t('evoluzione.settings.saveFailed'))
        focus(pannello.querySelector('.errore button'))
      }
    } finally {
      if (mia===generazione) {
        occupato = false
        pannello.removeAttribute('aria-busy')
      }
    }
  }
  function cambiaLimite(limiteGB) {
    if (!dati?.accesa || remoto() || !limiti.includes(limiteGB)) return
    return salva(API+'/gestione/limite',{revisione:dati.revisione,limiteGB},'[data-azione=limite]')
  }
  function salvaPreferenza(c,modifiche) {
    if (!dati?.accesa || !dati.preferenze.includes(c)) return
    const {id,versione,impronta,revisione} = c
    const selettore = modifiche.aggiornaOgni ? '[data-frequenza]' : '[data-sw=home]'
    return salva(API+'/'+id+'/gestione/preferenze',{versione,impronta,revisione,modifiche},
      selettore+'[data-preferenza="'+id+'"]')
  }
  function ridimensiona() { if (dati) disegna() }
  async function aggiornaImpostazioni() {
    const mia = ++generazione
    chiudi()
    occupato = true
    try {
      const risposta = await apiGet(url)
      if (mia!==generazione) return
      dati = verifica(risposta)
      qui.esitoFirma = null
      disegna()
      void leggiLaFirma(qui)
      schermo?.addEventListener?.('change',ridimensiona)
    } catch {
      if (mia!==generazione) return
      dati = null
      radice = div('evo-impostazioni')
      errore(radice,t('evoluzione.settings.loadFailed'))
      contenitore.replaceChildren(radice)
    } finally {
      if (mia===generazione) occupato=false
    }
  }
  function smontaImpostazioni() {
    ++generazione
    chiudi()
    schermo?.removeEventListener?.('change',ridimensiona)
    radice?.remove()
    dati = radice = pannello = null
  }
  return { aggiornaImpostazioni, smontaImpostazioni }
}
