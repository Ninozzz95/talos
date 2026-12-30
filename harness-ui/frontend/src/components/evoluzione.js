/**
 * EV1-WOW (c), bozzetto `bozzetto-evolution-schermo-2026-12-14.html` («A» barra, «B» carta): le creazioni di Evolution sullo schermo.
 * - L'anteprima cresce in chat mentre il modello scrive (`ActivitySnapshot` poi `ActivityDelta` di `talos.creazione.costruzione`);
 *   si evidenzia SOLO la parte cambiata. Nell'anteprima i pulsanti non fanno niente.
 * - La carta «Attiva» (richiesta `creazione.attiva`) dice subito dove va, cosa legge e cosa fa; i dettagli tecnici a richiesta.
 * - Attivata: una voce in «Le tue creazioni» nella barra (resta dopo il ricarico), la vista si apre senza lasciare la pagina e
 *   «Disattiva» la spegne. Il ritorno personale verifica la ricevuta e la politica corrente.
 * Si avvia solo se il server dichiara Evolution nella risposta delle sessioni. Nessun HTML dal modello.
 */
import { CATALOGO } from '../../../src/blocchi/catalogo.mjs'
import { disegnaBlocco } from './blocchi/guscio.js'
import { SCREEN_BY_VIEW, VIEW_BY_DESTINATION } from '../domain/navigation.ts'
import { t, elenco as lista } from './lingua.js'
import { DURATA_CON_ANNULLA } from './toast.js'
import { collegaSuperfici } from './evoluzione-ospiti.js'
import { risolviPosti } from './evoluzione-superfici.js'
import { creaGestioneUi } from './evoluzione-gestione.js'
import { iconaCreazione, segnoCreazione } from './evoluzione-segno.js'
import { mostraRisposta, osservaRisposta } from './evoluzione-conversazione.js'
import { creaCartaAttiva } from './evoluzione-carta.js'
import { cartaElimina } from './evoluzione-elimina.js'
import { creaVersioniUi, segnalaApertura } from './evoluzione-versioni.js'

const ATTIVITA = 'talos.creazione.costruzione'
const API = '/api/v1/creazioni'
const POSTI = new Map([
  ['talos:barra', ['.talos-sidebar', 'evoluzione.sidebar']],
  ['talos:home', ['#schermoHome', 'evoluzione.home']],
  ['talos:compositore', ['#composerForm', 'evoluzione.composer']],
  ['talos:barra-di-stato', ['.talos-statusbar', 'evoluzione.status']],
  ['talos:impostazioni', ['#schermoImpostazioni', 'evoluzione.settings']],
  ['talos:messaggi', ['#schermoChat', 'evoluzione.chat']],
])
const NOMI_VISTE = {
  home: 'modello.sidebar.home', chat: 'modello.chat.chat', vuota: 'evoluzione.place.vuota',
  terminale: 'modello.chat.terminal', browser: 'modello.chat.browser', review: 'modello.chat.review',
  capability: 'modello.sidebar.capability', board: 'modello.sidebar.board', memoria: 'modello.sidebar.memory',
  attivita: 'modello.sidebar.tasks', note: 'modello.sidebar.notes', progetti: 'modello.sidebar.projects',
  impostazioni: 'home.settings', doctor: 'modello.sidebar.doctor', libreria: 'modello.sidebar.library',
  ricerca: 'modello.sidebar.deepResearch', officina: 'modello.sidebar.toolWorkshop', automazioni: 'modello.sidebar.automations',
}
for (const [nome, vista] of Object.entries(VIEW_BY_DESTINATION)) {
  POSTI.set('talos:voce/' + nome, ['#' + SCREEN_BY_VIEW[vista], 'evoluzione.view', NOMI_VISTE[nome]])
}
const luogoDi = (p) => p?.luogo ?? (p?.tipo === 'chat' ? 'talos:messaggi' : POSTI.has('talos:' + p?.tipo) ? 'talos:' + p.tipo : ['voce','pagina'].includes(p?.tipo) ? 'talos:barra' : null)
const tipiBlocco = new Map(Object.entries(CATALOGO).map(([tipo, voce]) => [voce.componente, tipo]))

function leggi(v, modello, riga) {
  if (!v || typeof v !== 'object') return v
  const path = v['@path']
  if (typeof path === 'string') {
    if (path === '.') return riga
    const assoluto = path.startsWith('/')
    let dato = assoluto ? modello : riga
    for (const pezzo of (assoluto ? path.slice(1) : path).split('/')) {
      const k = pezzo.replaceAll('~1', '/').replaceAll('~0', '~')
      if (dato == null || !Object.hasOwn(dato, k)) return null
      dato = dato[k]
    }
    return dato
  }
  const risolvi = (x) => leggi(x, modello, riga)
  const a = v.args
  switch (v['@call']) {
    case 'talos_se': return risolvi(a.se) ? risolvi(a.allora) : risolvi(a.altrimenti)
    case 'talos_non': return !risolvi(a.valore)
    case 'talos_e': return risolvi(a.a) && risolvi(a.b)
    case 'talos_o': return risolvi(a.a) || risolvi(a.b)
    case 'talos_confronta': {
      const x = risolvi(a.a), y = risolvi(a.b)
      return ({ '==': x === y, '!=': x !== y, '<': x < y, '>': x > y, '<=': x <= y, '>=': x >= y })[a.op] === true
    }
    default: return v
  }
}
const testoDi = (v) => v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)

function comandoDi(c, fa) {
  const e = c?.azione?.event
  if (e?.name === 'talos_chat_send') {
    const invii = fa.filter((x) => x.capacita === 'chat.send')
    if (invii.length !== 1 || typeof e.context?.testo !== 'string' || e.context.contesto !== undefined) return null
    return { talos_istruzione: invii[0].id, argomenti: { testo: e.context.testo } }
  }
  return e?.context
}

// Aggiorna solo le etichette vive. I dati della persona, i campi e il consenso restano al loro posto.
function etichetta(n, traduci) {
  n.classList.add('evo-i18n')
  n._ritraduci = () => { n.textContent = traduci() }
  n._ritraduci()
}

function el(tag, classe, testo) {
  const n = document.createElement(tag)
  if (classe) n.className = classe
  if (typeof testo === 'function') etichetta(n, testo)
  else if (testo !== undefined) n.textContent = testo
  return n
}

/** Disegna l'albero dei componenti (Pagina, Tabella, Azioni, Pulsante, Testo); `nuovi` = id da evidenziare; `suClic(istruzione, argomenti)`. */
export function disegnaComponenti(componenti, { nuovi = new Set(), suClic = null, dataModel = {}, fa = [], cambia = null, precedente, spiega, indisponibile } = {}) {
  const perId = new Map((Array.isArray(componenti) ? componenti : []).map((c) => [c?.id, c]))
  const fatti = new Set()
  const disegna = (id, riga) => {
    const c = perId.get(id)
    if (!c || fatti.has(id)) return null
    fatti.add(id)
    const valore = (v) => leggi(v, dataModel, riga)
    const testo = (v) => testoDi(valore(v))
    const figli = (lista) => {
      if (Array.isArray(lista)) return lista.map((f) => disegna(f, riga)).filter(Boolean)
      if (!lista?.componentId) return []
      const dati = valore({ '@path': lista.path })
      return Array.isArray(dati) ? dati.map((v) => disegna(lista.componentId, v)).filter(Boolean) : []
    }
    let n
    if (c.component === 'Pagina') {
      n = el('section', 'evo-pagina')
      n.append(el('h3', 'evo-pagina__titolo', testo(c.titolo)), ...figli(c.figli))
    } else if (c.component === 'Se' || c.contenuto) {
      n = el('div')
      const figlio = disegna(c.contenuto ?? (valore(c.se) ? c.allora : c.altrimenti), riga)
      if (figlio) n.append(figlio)
    } else if (c.component === 'Schede') {
      n = el('div')
      const titoli = valore(c.titoli)
      for (const [i, x] of figli(c.figli).entries()) {
        const scheda = el('details')
        scheda.open = i === 0
        scheda.append(el('summary', '', testo(titoli?.[i]) || String(i + 1)), x)
        n.append(scheda)
      }
    } else if (c.voci && ['Elenco', 'ElencoConDettaglio'].includes(c.component)) {
      n = el('ul')
      for (const x of figli(c.voci)) { const li = el('li'); li.append(x); n.append(li) }
      if (c.dettaglio) { const li = el('li'); li.append(...figli([c.dettaglio])); n.append(li) }
    } else if (c.component === 'Separatore') {
      n = el('hr')
    } else if (c.figli || c.component === 'Azioni') {
      n = el('div', 'evo-' + c.component.toLowerCase())
      if (c.titolo) n.append(el('h4', '', testo(c.titolo)))
      if (c.component === 'Griglia' && Number.isSafeInteger(valore(c.colonne)) && valore(c.colonne) > 0)
        n.style.gridTemplateColumns = `repeat(${valore(c.colonne)}, minmax(0, 1fr))`
      n.append(...figli(c.figli ?? c.pulsanti))
    } else if (c.component === 'Metrica') {
      n = el('div', 'evo-tile')
      n.append(el('small','',testo(c.etichetta)), el('b','',testo(c.valore)))
    } else if (c.component === 'Tabella') {
      n = el('table', 'evo-tabella')
      if (c.titolo) n.append(el('caption', '', testo(c.titolo)))
      const testa = el('tr')
      const colonne = valore(c.colonne), righe = valore(c.righe)
      const prima = precedente?.components?.find((x) => x.component === 'Tabella' &&
        (c.idDelBlocco ? x.idDelBlocco === c.idDelBlocco : x.id === id))
      const vecchie = leggi(prima?.colonne, precedente?.dataModel)
      const aggiunte = new Set()
      for (const [i, col] of (Array.isArray(colonne) ? colonne : []).entries()) {
        const th = el('th', '', testo(col?.titolo ?? col?.id))
        th.dataset.colonna = testo(col?.id)
        if (Array.isArray(vecchie) && !vecchie.some((x) => x.id === col.id)) {
          aggiunte.add(i)
          th.classList.add('evo-nuovo')
        }
        testa.append(th)
      }
      const thead = el('thead')
      thead.append(testa)
      n.append(thead)
      const corpo = el('tbody')
      for (const r of Array.isArray(righe) ? righe : []) {
        const tr = el('tr')
        for (const [i, v] of (Array.isArray(r) ? r : []).entries()) {
          const td = el('td', aggiunte.has(i) ? 'evo-nuovo' : '')
          if (v?.tipo === 'stato') td.append(el('span', 'evo-dot' + (v.errore ? ' ko' : '')), testo(v.testo))
          else if (v?.tipo === 'azione') {
            const b = el('button', 'evo-tb evo-sm', testo(v.testo))
            b.type = 'button'
            if (!spiega && suClic && v.id && fa.some(x => x.id === v.id)) {
              b.addEventListener('click', () => suClic(v.id, {}, b))
            } else {
              // Raggiungibile anche da tastiera per leggere il motivo. Nessun invio.
              const motivo = t('evoluzione.manage.noExecutor', { comando: b.textContent })
              b.setAttribute('aria-disabled', 'true')
              b.setAttribute('aria-description', motivo)
              b.title = motivo
              if (spiega) b.addEventListener('click', () => spiega({ servizio: testo(r[0]) }))
              else if (indisponibile) b.addEventListener('click', () => indisponibile(motivo))
              else b.disabled = true
            }
            td.append(b)
          } else td.textContent = testo(v)
          tr.append(td)
        }
        corpo.append(tr)
      }
      n.append(corpo)
    } else if (tipiBlocco.has(c.component)) {
      const blocco = { tipo: tipiBlocco.get(c.component) }
      for (const { nome } of CATALOGO[blocco.tipo].argomenti) {
        const k = nome === 'id' ? 'idDelBlocco' : nome
        if (Object.hasOwn(c, k)) blocco[nome] = valore(c[k])
      }
      // Solo la vista attiva offre i comandi locali del guscio. La copia sulla
      // carta è statica, senza comandi di esportazione o gesti verso la chat.
      n = disegnaBlocco(suClic ? { stato: 'completo', blocco } : { stato: 'in-arrivo', parziale: blocco }, { document, soloLettura: true })
      n.removeAttribute('aria-busy')
    } else if (['CampoTesto', 'Selettore', 'Numero', 'Data', 'Interruttore'].includes(c.component)) {
      n = el('label', 'evo-campo', testo(c.etichetta ?? c.campo))
      const campo = el(c.component === 'Selettore' ? 'select' : 'input')
      if (c.component === 'Selettore') {
        for (const op of valore(c.opzioni) ?? []) {
          const option = el('option', '', testo(op?.etichetta ?? op))
          option.value = testo(op?.valore ?? op)
          campo.append(option)
        }
      } else campo.type = ({ Numero: 'number', Data: 'date', Interruttore: 'checkbox' })[c.component] ?? (c.segreto ? 'password' : 'text')
      campo.value = testo(c.valore)
      campo.checked = valore(c.valore) === true
      campo.disabled = !cambia || !c.valore?.['@path']
      campo.addEventListener('change', () => cambia?.(c.valore['@path'], campo.type === 'checkbox' ? campo.checked : campo.type === 'number' ? campo.valueAsNumber : campo.value))
      n.append(campo)
    } else if (c.component === 'Pulsante') {
      n = el('button', 'evo-pulsante', testo(c.testo))
      n.type = 'button'
      const ctx = comandoDi(c, fa)
      const f = c.azione?.functionCall
      if (spiega) n.addEventListener('click', () => {
        const x = fa.find(x => x.id === ctx?.talos_istruzione)
        spiega(x?.testo ? { testo: x.testo } : { azione: testo(c.testo) })
      })
      else if (suClic && typeof ctx?.talos_istruzione === 'string') n.addEventListener('click', () => suClic(ctx.talos_istruzione, ctx.argomenti ?? {}, n))
      else if (cambia && f?.['@call'] === 'talos_imposta') n.addEventListener('click', () => cambia(f.args.percorso, valore(f.args.valore)))
      else if (cambia && f?.['@call'] === 'talos_azzera') n.addEventListener('click', () => cambia(f.args.percorsi))
      else n.setAttribute('aria-disabled', 'true')
    } else {
      const tag = c.component === 'Titolo' ? 'h' + Math.min(6, Math.max(1, Math.trunc(valore(c.livello)) || 3)) : 'div'
      const dato = c.testo ?? c.titolo ?? c.alternativo ?? c.nome ?? c.indirizzo
      n = el(tag, 'evo-testo', dato == null ? () => t('evoluzione.unavailable') : testo(dato))
    }
    fatti.delete(id) // lo stesso modello può ripetersi con dati diversi, mai lungo un ciclo
    n.dataset.componente = String(id)
    if (nuovi.has(id)) n.classList.add('evo-nuovo')
    return n
  }
  return disegna('root') ?? el('p', 'evo-vuota', () => t('evoluzione.drawing'))
}

function montaBarraDiEvoluzione(qui, luogo) {
  if (qui.barre.has(luogo)) return qui.barre.get(luogo).barra
  const posto = POSTI.get(luogo)
  const regione = posto && document.querySelector(posto[0])
  if (!regione) return null
  const barra = el('section', 'evo-barra')
  barra.setAttribute('aria-label', t('evoluzione.section'))
  const testa = el('div', 'evo-barra__testa', t('evoluzione.section'))
  if (qui.sospese) {
    testa.append(el('span','evo-barra__spente', t('evoluzione.settings.offBadge')))
    barra.append(testa,el('small','evo-barra__ripresa', t(globalThis.matchMedia?.('(max-width:860px)').matches
      ? 'evoluzione.settings.resumePhone' : 'evoluzione.settings.resumeSidebar')))
  } else if (qui.gestione && luogo === 'talos:barra') {
    const tutte = el('button', 'evo-tutte', t('evoluzione.manage.allLink'))
    tutte.type = 'button'
    tutte.title = t('evoluzione.manage.allHint')
    tutte.addEventListener('click', qui.gestione.apriGestione)
    testa.append(tutte)
  }
  if (!qui.sospese) barra.append(testa)
  function monta() {
    if (barra.isConnected) return
    const ancora = luogo === 'talos:barra' && qui.catalogoVivo?.ordine?.primaDi
    const id = { workspace:'#testataGruppoLavoro', tools:'#testataGruppoStrumenti' }[ancora]
    const sessioni = (id && regione.querySelector(id)) || regione.querySelector('.talos-sidebar__sessions')
    if (sessioni) sessioni.before(barra); else regione.append(barra)
  }
  monta()
  // La Home sostituisce i propri figli dopo la lettura delle sessioni.
  const osservatore = globalThis.MutationObserver && new MutationObserver(monta)
  osservatore?.observe(regione, { childList: true })
  qui.barre.set(luogo, { barra, osservatore })
  return barra
}

function disegnaBarraDiEvoluzione(qui) {
  qui.menuAperto?.chiudi()
  qui.menuAperto = null
  for (const { barra, osservatore } of qui.barre.values()) { osservatore?.disconnect(); barra.remove() }
  qui.barre.clear()
  for (const n of qui.lavoro) n.remove()
  qui.lavoro.clear()
  if (qui.gestione) qui.montaBarra('talos:barra')
  // An active creation keeps its sidebar entry, also while its first-activation page is open: the card promised that entry, and
  // leaving the page through a chat does not go through esciPagina, so a mark kept on the page would hide it until a reload.
  const candidati = new Map(qui.elenco)
  const prova = qui.consenso?.ui && qui.consenso.dati
  if (prova) candidati.set(prova.id, { id: prova.id, titolo: prova.nome, icona: prova.icona,
    luoghi: new Set(prova.posti.map(luogoDi)), anteprima: true })
  const ordine = qui.catalogoVivo?.ordine
  const sequenza = [...new Set([...(ordine?.group ?? []), ...(ordine?.workspace ?? []), ...candidati.keys()])]
  for (const id of sequenza) {
    const c = candidati.get(id)
    if (!c) continue
    for (const luogo of c.luoghi) {
      const inLavoro = luogo === 'workspace'
      const b = inLavoro ? document.querySelector('#gruppoLavoro') : qui.montaBarra(luogo)
      if (!b) continue
      const riga = el('div', 'evo-barra__voce')
      riga.dataset.creazione = c.id
      if (inLavoro) qui.lavoro.add(riga)
      const apri = el('button', 'evo-barra__apri', c.titolo)
      if (qui.gestione) {
        const segno = el('span', 'evo-barra__segno')
        segno.append(segnoCreazione())
        apri.replaceChildren(iconaCreazione(c.icona), el('span', 'evo-tronca', c.titolo), segno)
      }
      apri.type = 'button'
      if (c.anteprima || qui.pagina?.dataset.creazione === c.id) apri.setAttribute('aria-current','page')
      if (c.anteprima) {
        apri.append(el('span', 'evo-pill info', t('evoluzione.preview.label')))
        apri.addEventListener('click', () => { qui.chiudiCassetto?.(); qui.setView('creazione') })
        riga.append(apri)
        b.append(riga)
        continue
      }
      apri.addEventListener('click', () => void qui.apriVista(c))
      const comando = el('button', c.ripristino ? 'evo-barra__menu' : 'evo-barra__annulla', c.ripristino ? '⋯' : t('evoluzione.off'))
      comando.type = 'button'
      if (c.ripristino) {
        const nome = t('app.common.actionsFor', { nome: c.titolo })
        comando.setAttribute('aria-label', nome)
        comando.setAttribute('aria-haspopup', 'menu')
        const menu = (posizionamento) => {
          qui.menuAperto?.chiudi()
          qui.menuAperto = qui.apriMenuAzioni({ etichetta: nome, classe: 'evo-menu', posizionamento, voci: [
            { etichetta: t('evoluzione.restore'), icona: 'i-undo', azione: () => void qui.ripristina(c) },
            { etichetta: t('evoluzione.off'), icona: 'i-x', azione: () => void qui.spegni(c) },
          ] })
        }
        comando.addEventListener('click', () => menu({ ancoraEl: comando, focusElement: comando, fuoco: true }))
        riga.addEventListener('contextmenu', (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY, focusElement: comando }) })
      } else {
        comando.title = t('evoluzione.offHint')
        comando.addEventListener('click', () => void qui.spegni(c))
      }
      riga.append(apri, comando)
      b.append(riga)
    }
  }
  qui.gestione?.collegaOrdine({catalogo:qui.catalogoVivo,barra:qui.barre.get('talos:barra')?.barra,lavoro:document.querySelector('#gruppoLavoro')})
}

function aggiornaOspitiDiEvoluzione(qui) {
  if (!qui.gestione || !qui.attiva || !qui.catalogoVivo) return qui.ospiti?.smonta()
  qui.ospiti ??= collegaSuperfici({ sessione: qui.sessione, sessioneInfo: qui.sessioneInfo, apriCassetto: qui.apriCassetto, disegnaComponenti, apriPagina:(c,posto)=>{
      const voce = qui.elenco.get(c.id)
      if (voce?.impronta === c.impronta) return qui.apriVista(voce,{pannello:false,posto})
    },
    apriDettagli:c=>qui.gestione?.apriGestione({creazioneId:c.id,dettaglio:true}),
    telefono:()=>globalThis.matchMedia?.('(max-width:860px)').matches === true })
  const visibili = qui.catalogoVivo.creazioni.filter(c=>['ACCESA','SPENTA','GUASTA'].includes(c.statoVisibile))
  qui.ospiti.aggiorna(visibili.flatMap(c => {
    const attuale = qui.elenco.get(c.id)
    if (c.statoVisibile !== 'ACCESA') return [c]
    return attuale?.impronta === c.impronta ? [{ ...c, documento:attuale.documento, superfici:attuale.superfici }] : []
  }))
}

function pubblicaDiEvoluzione(qui, nuovo) {
  qui.elenco = nuovo
  qui.aggiornaOspiti()
  if (qui.pagina && qui.pagina.dataset.impronta !== qui.elenco.get(qui.pagina.dataset.creazione)?.impronta) {
    qui.pagina.hidden = true
    qui.pagina = null
  }
  const n = document.querySelector('.evo-vista')
  if (n && qui.elenco.get(n.dataset.creazione)?.impronta !== n.dataset.impronta) n.remove()
  if (qui.notifica && !qui.corrente(qui.notifica.c)) qui.chiudiAvviso()
  if (qui.daRipristinare && !qui.corrente(qui.daRipristinare)) qui.daRipristinare = null
  qui.disegnaBarra()
}

async function aggiornaDiEvoluzione(qui, attivata) {
  if (qui.sospese) return
  const mia = ++qui.revisione
  const nuovo = new Map()
  let dati
  try { dati = await qui.apiGet(API) } catch {
    if (mia === qui.revisione) {
      qui.attiva = false
      qui.pubblica(nuovo)
      await qui.gestione?.aggiornaGestione()
    }
    return
  }
  let catalogo
  const icone = new Map()
  if (qui.gestione && mia === qui.revisione) {
    try {
      catalogo = await qui.apiGet(API + '/gestione')
      if (catalogo?.schema === 'talos.evoluzione.gestione.v1' && Array.isArray(catalogo.creazioni)) {
        for (const r of catalogo.creazioni) icone.set(r.id, r)
      }
    } catch { /* Il documento rimane apribile anche senza i metadati di presentazione. */ }
  }
  for (const s of Array.isArray(dati?.creazioni) ? dati.creazioni : []) {
    if (mia !== qui.revisione) return
    if (s?.stato !== 'ACCESA' || !Number.isSafeInteger(s.attiva)) continue
    try {
      const d = await qui.leggiDocumento(s.id, s.attiva)
      const impronta = s.versioni?.find?.((v) => v.versione === s.attiva)?.impronta
      if (!impronta || d.impronta !== impronta || d.versione !== s.attiva || !Array.isArray(d.documento?.createSurface?.components)) continue
      const meta = icone.get(s.id)
      const proiezione = meta?.impronta === impronta && meta.versione === s.attiva ? meta : null
      const posti = d.manifesto?.posti
      const risolti = proiezione?.postiEffettivi && risolviPosti({ ...proiezione, documento:d.documento, superfici:d.superfici })
      const luoghi = new Set(risolti ? risolti.flatMap(p => {
        if (p.tipo === 'chat' || p.tipo === 'home' || p.tipo === 'pagina') return []
        if (p.tipo === 'voce' && p.gruppo === 'workspace') return ['workspace']
        return [luogoDi(p)]
      }) : posti?.length ? posti.map(luogoDi) : ['talos:barra'])
      const icona = proiezione?.impronta === impronta && proiezione.versione === s.attiva
        ? proiezione.icona : d.manifesto?.icona ?? posti?.find?.(p => p.icona)?.icona
      const ripristino = qui.gestione && proiezione?.impronta === impronta
        ? proiezione.ritornoDisponibile && { versione:proiezione.ritornoDisponibile, revisione:proiezione.revisione }
        : s.ripristino
      nuovo.set(s.id, { id: s.id, versione: s.attiva, impronta, ripristino,
        icona: typeof icona === 'string' ? icona.replace(/^i-/u, '') : 'grid',
        titolo: proiezione?.nome || qui.titoloDi(d.documento), nome:proiezione?.nome,
        documento: d.documento, superfici:d.superfici, posti:risolti, luoghi, fa: d.manifesto?.capacita?.fa ?? [] })
    } catch { /* una versione illeggibile non ferma le altre */ }
  }
  if (mia !== qui.revisione) return
  qui.catalogoVivo = Array.isArray(catalogo?.creazioni) ? catalogo : null
  qui.attiva = true
  qui.finestraPC = catalogo?.finestraPC === true
  qui.recuperi = [...icone.values()].filter(r => r.recupero && r.statoVisibile !== 'ARCHIVIATA')
  qui.pubblica(nuovo)
  const mancante = [...nuovo.values()].find(c => [...c.luoghi].some(luogo =>
    luogo === 'workspace' ? !document.querySelector('#gruppoLavoro') : !qui.barre.has(luogo)))
  if (mancante && qui.toast) qui.avviso(mancante, 'evoluzione.surface.unavailable', true)
  await qui.gestione?.aggiornaGestione(catalogo)
  if (mia !== qui.revisione) return
  const c = qui.elenco.get(attivata?.idCreazione)
  const anteprima = c && qui.conferma?.id === c.id && qui.conferma.impronta === c.impronta ? qui.conferma : null
  if (attivata) qui.conferma = null
  if (c && c.versione === attivata.versione) {
    if (qui.gestione) await qui.apriVista(c, { apertura: false, pannello: c.versione > 1, notifica: true, anteprima })
    else qui.avviso(c, attivata.ripristino ? 'evoluzione.restored' : 'evoluzione.active')
  }
}

async function apriVistaDiEvoluzione(qui, c, { apertura = true, pannello = true, notifica = false, anteprima = null, posto } = {}) {
  if (!qui.corrente(c)) return
  const mia = ++qui.sequenza
  qui.canalePagina?.abort()
  const paginaViva = qui.canalePagina = new AbortController()
  qui.chiudiCassetto?.()
  qui.chiudiAvviso()
  qui.chiudiVista()
  const vista = el('aside', 'evo-vista')
  vista.dataset.creazione = c.id
  vista.dataset.impronta = c.impronta
  vista.setAttribute('role', 'dialog')
  vista.setAttribute('aria-label', c.titolo)
  const testa = el('div', 'evo-vista__testa')
  const chiudi = el('button', 'evo-vista__chiudi', () => t('chat.common.close'))
  chiudi.type = 'button'
  chiudi.addEventListener('click', qui.chiudiVista)
  testa.append(el('strong', '', c.titolo), chiudi)
  const inviate = new Set()
  let origineInvio
  const suClic = async (istruzione, argomenti, bottone) => {
    if (!qui.corrente(c) || !bottone.isConnected || inviate.has(bottone)) return
    inviate.add(bottone)
    bottone.disabled = true
    const esito = origineInvio && bottone.closest('.evo-pagina-semplice')?.querySelector('.evo-conversazione-esito')
    const testo = String(argomenti?.testo ?? '')
    const canale = esito && osservaRisposta(origineInvio, qui.apriEventi, paginaViva.signal)
    const visibile = () => qui.corrente(c) && bottone.isConnected && mia === qui.sequenza
    try {
      if (canale) {
        await canale.pronta
        if (!visibile()) return
      }
      const ricevuta = await qui.apiPost(`${API}/${c.id}/azioni`, { impronta:c.impronta, azione:istruzione, testo })
      if (!canale) {
        bottone.textContent = `${bottone.textContent} ✓`
        return
      }
      if (!visibile()) return
      if (!ricevuta?.inviato) throw new Error('invio')
      bottone.replaceChildren(iconaCreazione('check'), t(/riepilog|riassum|summar/iu.test(testo)
        ? 'evoluzione.surface.requested' : 'evoluzione.surface.sent'))
      const risposta = await canale.risposta
      if (!visibile()) return
      if (risposta) mostraRisposta(esito,testo,risposta)
      else esito.textContent = t('evoluzione.surface.noReply')
    } catch {
      corpo.append(el('p', 'evo-errore', () => t('evoluzione.actionFailed')))
    } finally { canale?.chiudi() }
  }
  const destinazione = posto ?? c.posti?.find(p => ['voce','barra'].includes(p.tipo)) ?? c.posti?.find(p=>p.tipo==='pagina')
  const superficie = (destinazione ? destinazione.documento : c.documento)?.createSurface
  if (!superficie) return qui.avviso(c, 'evoluzione.surface.unavailable', true)
  const dataModel = structuredClone(superficie.dataModel ?? {})
  const corpo = el('div', 'evo-corpo')
  const cambia = (percorso, valore) => {
    for (const p of Array.isArray(percorso) ? percorso : [percorso]) {
      const nome = /^\/stato\/(\w+)$/u.exec(p)?.[1]
      if (!nome || !dataModel.stato || !Object.hasOwn(dataModel.stato, nome)) continue
      dataModel.stato[nome] = Array.isArray(percorso) ? superficie.dataModel.stato[nome] : valore
    }
    disegna()
  }
  const confermata = anteprima && c.versione === 1 && !globalThis.matchMedia?.('(max-width: 860px)').matches
  const indisponibile = motivo => {
    if (!corpo.isConnected) return
    let info = corpo.querySelector('.evo-indisponibile')
    if (!info) {
      info = el('p','evo-indisponibile')
      info.setAttribute('role','status')
      corpo.append(info)
    }
    info.textContent = motivo
  }
  const spiega = dati => {
    const n = corpo.closest('.evo-dentro')?.querySelector('.evo-avviso-prova')
    if (n) n.textContent = t(dati.servizio ? 'evoluzione.preview.restart' : dati.testo
      ? 'evoluzione.preview.send' : 'evoluzione.preview.ask', dati)
  }
  const disegna = () => corpo.replaceChildren(disegnaComponenti(superficie.components, {
    dataModel, fa:c.fa, ...(confermata ? { spiega } : { suClic, cambia, indisponibile })
  }))
  if (qui.gestione) {
    const valida = () => mia === qui.sequenza && qui.corrente(c) && qui.attiva
    try {
      disegna()
      if (!corpo.querySelector('.evo-pagina')) throw new Error('disegno')
    } catch {
      try {
        if (valida() && apertura && qui.finestraPC) await segnalaApertura(qui.apiPost, c, 'errore')
      } catch { if (valida()) qui.avviso(c,'evoluzione.usageFailed',true) }
      if (valida()) {
        await qui.aggiorna()
        await qui.gestione?.apriGestione({ creazioneId: c.id })
      }
      return
    }
    const dettaglio = async r => (await qui.apiGet(API + '/' + r.id + '/gestione')).creazione
    try {
      const dati = await dettaglio(c)
      if (!valida() || dati.impronta !== c.impronta || dati.statoVisibile !== 'ACCESA') return
      const soloInvio = c.fa?.length === 1 && c.fa[0].capacita === 'chat.send' && c.versione === 1
      const altri = await Promise.all(qui.recuperi.filter(r => !soloInvio && (apertura || c.versione > 1) || r.id === c.id)
        .map(r => r.id === c.id ? dati : dettaglio(r)))
      if (!valida()) return
      qui.consenso?.ui?.smonta()
      if (qui.consenso) qui.consenso.ui = null
      qui.pagina = el('section', 'evo-versioni-vista')
      qui.gestione.mostraPagina(qui.pagina)
      const attuale = dati.versioni.find(v => v.versione === c.versione)
      const recente = Date.now() - Date.parse(attuale?.attivataIl)
      const aggiornata = apertura && dati.ritornoDisponibile && recente >= 0 && recente < 15 * 60000
      const comandi = superficie.components.filter(n=>n.component === 'Pulsante')
      const messaggio = comandi.length === 1 && c.fa.length === 1 && c.fa[0].capacita === 'chat.send'
        ? comandoDi(comandi[0],c.fa)?.argomenti?.testo : null
      if (messaggio) origineInvio = dati
      qui.versioni.monta({ vista: qui.pagina, corpo, c: dati, messaggio, anteprima: confermata ? anteprima : null, recuperi: altri, pannello, notifica: notifica || aggiornata,
        sottotitolo: superficie.sottotitolo ?? '' })
      qui.disegnaBarra()
      if (apertura && qui.finestraPC && valida() && qui.pagina.isConnected) {
        const uso = await segnalaApertura(qui.apiPost, c)
        if (!valida()) return
        if (uso?.quarantena) return qui.aggiorna()
        const stato = await dettaglio(c)
        if (!valida() || stato.impronta !== c.impronta || !qui.pagina?.isConnected) return
        qui.versioni.aggiornaUso(stato)
        await qui.gestione?.aggiornaGestione()
      }
    } catch {
      if (valida()) {
        if (qui.pagina?.isConnected) corpo.append(el('p', 'evo-errore', () => t('evoluzione.usageFailed')))
        else qui.avviso(c,'evoluzione.manage.loadFailed',true)
      }
    }
    return
  }
  disegna()
  vista.append(testa, corpo)
  document.body.append(vista)
  const uso = { versione: c.versione, impronta: c.impronta, aperturaId: crypto.randomUUID(), esito: 'completa' }
  try {
    await qui.apiPost(`${API}/${c.id}/gestione/uso`, uso)
    if (qui.corrente(c)) await qui.gestione?.aggiornaGestione()
  } catch {
    if (vista.isConnected) vista.append(el('p', 'evo-errore', () => t('evoluzione.usageFailed')))
  }
}

async function apriPerRipresaDiEvoluzione(qui, id) {
  qui.fineRipresa?.(false)
  if (!id) throw new Error('sessionId')
  const pronta = qui.apriChat(id)
  if (qui.sessione() !== id) throw new Error('sessionId')
  if (pronta) return true
  return new Promise((resolve, reject) => {
    const scadenza = setTimeout(() => {
      qui.fineRipresa = null
      reject(new Error('talos.fine-rigiocata'))
    }, 30000)
    qui.fineRipresa = attiva => {
      clearTimeout(scadenza)
      qui.fineRipresa = null
      resolve(attiva && qui.sessione() === id)
    }
  })
}

async function ripristinaDiEvoluzione(qui, c) {
  if (!qui.corrente(c) || qui.inCorso.has(c.id)) return
  if (qui.gestione && !qui.finestraPC) return qui.avviso(c, 'evoluzione.versions.pc', true)
  const { sessionId, versione } = c.ripristino
  qui.chiudiCassetto?.()
  qui.chiudiAvviso()
  qui.chiudiVista()
  if (qui.gestione) {
    qui.inCorso.add(c.id)
    try {
      const { creazione } = await qui.apiGet(API + '/' + c.id + '/gestione')
      if (!qui.corrente(c)) return
      const destinazione = creazione.versioni.find(v => v.versione === versione)
      if (creazione.impronta !== c.impronta || creazione.revisione !== c.ripristino.revisione ||
          creazione.ritornoDisponibile !== versione || !destinazione?.puoTornare)
        return qui.avviso(c, 'evoluzione.manage.changed', true)
      await qui.versioni.tornaAVersione(creazione, destinazione)
    } catch {
      if (qui.corrente(c)) qui.avviso(c,'evoluzione.restoreFailed',true)
    } finally { qui.inCorso.delete(c.id) }
    return
  }
  if (qui.sessione() !== sessionId) {
    const pronta = qui.apriChat(sessionId)
    if (qui.sessione() !== sessionId) return qui.avviso(c, 'evoluzione.restoreFailed', true)
    if (!pronta) { qui.daRipristinare = c; return }
  }
  qui.inCorso.add(c.id)
  try { await qui.apiPost(`${API}/${c.id}/request_rollback`, { impronta: c.impronta, versione, sessionId }) }
  catch { if (qui.corrente(c)) qui.avviso(c, 'evoluzione.restoreFailed', true) }
  finally { qui.inCorso.delete(c.id) }
}

async function spegniDiEvoluzione(qui, c) {
  if (qui.inCorso.has(c.id) || !qui.corrente(c)) return
  qui.chiudiCassetto?.()
  qui.inCorso.add(c.id)
  let esito
  try { esito = await qui.apiPost(`${API}/${c.id}/spegni`, { impronta: c.impronta }) } catch {
    if (qui.corrente(c)) qui.avviso(c, 'evoluzione.offFailed', true)
    return
  } finally { qui.inCorso.delete(c.id) }
  if (!qui.corrente(c)) return
  qui.elenco.delete(c.id)
  qui.pubblica(qui.elenco)
  await qui.aggiorna()
  if (qui.attiva && !qui.elenco.has(c.id) && esito?.stato === 'SPENTA') qui.avviso(c, 'evoluzione.inactive')
}

function avvisoDiEvoluzione(qui, c, chiave, errore = false) {
  qui.chiudiAvviso()
  const opzioni = { tono: errore ? 'guasto' : 'riuscito' }
  if (!errore && qui.corrente(c)) {
    opzioni.durata = DURATA_CON_ANNULLA
    opzioni.azione = { etichetta: t('evoluzione.off'), esegui: () => void qui.spegni(c) }
  }
  const nodo = qui.toast(t(chiave, { nome: c.titolo, versione: c.versione }), '', { chiave: 'evo', ...opzioni })
  nodo.classList.add('evo-avviso')
  if (errore) nodo.classList.add('evo-errore')
  else if (opzioni.azione && c.ripristino) {
    const torna = el('button', 'talos-button talos-button--secondary talos-button--sm', t('evoluzione.restore'))
    torna.type = 'button'
    torna.addEventListener('click', () => void qui.ripristina(c))
    nodo.querySelector('.talos-toolbar').prepend(torna)
  }
  qui.notifica = { c, chiave, errore, nodo }
}

function anteprimaDiEvoluzione(qui, evento) {
  if (evento.type === 'ActivitySnapshot') {
    const cornice = el('div', 'evo-cornice evo-prova')
    cornice.append(el('div', 'evo-striscia', () => t('evoluzione.preview')), el('div', 'evo-corpo'), el('p', 'evo-nota', () => t('evoluzione.previewHint')))
    const stato = { ...(evento.content ?? {}) }
    qui.anteprime.get(evento.messageId)?.cornice.remove()
    qui.anteprime.set(evento.messageId, { cornice, stato, firme: new Map() })
    qui.nellaChat(cornice)
    qui.ridisegna(evento.messageId)
    return
  }
  const a = qui.anteprime.get(evento.messageId)
  if (!a) return
  let cambia = false
  for (const p of Array.isArray(evento.patch) ? evento.patch : []) {
    const k = typeof p?.path === 'string' ? p.path.slice(1) : ''
    if (p?.op === 'replace' && Object.hasOwn(a.stato, k)) {
      a.stato[k] = p.value
      if (k === 'componenti' || k === 'dataModel') cambia = true
    }
  }
  if (cambia || a.stato.finita) qui.ridisegna(evento.messageId)
}

function ridisegnaDiEvoluzione(qui, messageId) {
  const a = qui.anteprime.get(messageId)
  const componenti = Array.isArray(a.stato.componenti) ? a.stato.componenti : []
  // L'albero intero decide il ridisegno. Solo le proprietà del singolo nodo decidono l'evidenziazione.
  if (a.stato.finita) qui.anteprime.delete(messageId)
  if (componenti !== a.albero || a.dataModel !== a.stato.dataModel) {
    const firme = new Map(componenti.map(({ id, figli, pulsanti, ...proprie }) => [id, JSON.stringify(proprie)]))
    const nuovi = new Set()
    for (const [id, firma] of firme) if (a.firme.get(id) !== firma) nuovi.add(id)
    a.cornice.querySelector('.evo-corpo').replaceChildren(disegnaComponenti(componenti, { nuovi, dataModel: a.stato.dataModel }))
    a.firme = firme
    a.albero = componenti
    a.dataModel = a.stato.dataModel
  }
  a.cornice.classList.toggle('evo-finita', a.stato.finita === true)
}

function revisioneVivaDiEvoluzione(qui, azione, sessionId, requestId) {
  qui.consenso?.ancora._fermaAttivazione()
  const remoto = !requestId
  const id = azione.idCreazione
  const percorso = API + '/' + encodeURIComponent(id) + '/gestione'
  const versione = azione.versione
  const url = percorso + '/carta/' + versione
  const ancora = el('div', 'evo-richiesta')
  if (!remoto) {
    ancora.dataset.requestId = requestId
    qui.nellaChat(ancora)
  }
  const stato = qui.consenso = { ancora, ui: null }
  let inviata = false, tentativo = 0
  const valida = () => qui.consenso === stato && !!qui.gestione && (remoto || (ancora.isConnected &&
    (!qui.richiestaViva || qui.richiestaViva(sessionId, requestId, ancora))))
  const identica = d => d?.schema === 'talos.evoluzione.carta.v1' && d.id === id &&
    d.impronta === azione.impronta && d.versione === versione && d.origine?.sessionId === sessionId &&
    d.revisione && (remoto || d.requestId === requestId) && ['corta','intera'].includes(d.tipo)
  const torna = (attesa, rinviata = false) => qui.gestione?.apriGestione({ creazioneId: id, attesa, rinviata })
  ancora._rispostaDataQui = () => inviata
  ancora._fermaAttivazione = () => {
    if (qui.consenso !== stato) return
    qui.consenso = null
    stato.ui?.smonta()
    ancora.querySelector('.sheet-actions')?.remove()
    if (qui.attiva) qui.disegnaBarra()
  }
  async function rispondi(esito) {
    if (remoto) { ancora._fermaAttivazione(); await torna(true); return }
    if (inviata || !valida()) return
    inviata = true
    const differita = esito === 'non-ora' && !azione.ripristino
    try {
      if (differita) {
        const d = stato.dati ?? (await qui.apiGet(percorso)).creazione
        if (!valida()) return
        await qui.apiPost(percorso + '/non-ora', { requestId, versione, impronta: azione.impronta, revisione: d.revisione })
      } else {
        if (esito === 'attiva' && stato.dati) {
          const dati = stato.dati
          qui.conferma = { ...dati, datiReali: dati.datiReali === true && dati.capacita?.legge?.length > 0 }
        }
        await qui.apiPost('/api/v1/sessions/' + encodeURIComponent(sessionId) + '/approve', { requestId, approvato: esito === 'attiva' })
      }
    } catch (e) {
      qui.conferma = null
      if (!valida()) return
      const ora = await qui.apiGet(url)
      if (!valida() || !identica(ora) || ora.revisione !== stato.dati?.revisione) throw e
      inviata = false
      return false
    }
    if (esito !== 'attiva') {
      ancora._fermaAttivazione()
      await torna(differita, differita)
    }
  }
  const comandi = el('div','sheet-actions')
  const vedi = el('button', 'evo-tb', () => t('evoluzione.preview.label'))
  vedi.type = 'button'
  vedi.addEventListener('click', () => void mostra())
  const dopo = el('button','evo-carta__no', () => t('evoluzione.later'))
  dopo.type = 'button'
  dopo.addEventListener('click', () => void rispondi('non-ora').catch(() => {
    ancora.append(el('p','evo-errore', () => t('evoluzione.postFailed')))
  }))
  comandi.append(vedi,dopo)
  ancora.append(el('strong','',azione.nome),comandi)
  async function mostra() {
    const mio = ++tentativo
    try {
      const [d, doc] = await Promise.all([qui.apiGet(url), qui.leggiDocumento(id,versione)])
      if (!valida() || mio !== tentativo || inviata && !stato.ui?.occupata()) return
      const superficie = doc?.documento?.createSurface
      if (!identica(d) || doc.versione !== versione || doc.impronta !== d.impronta ||
          !Array.isArray(superficie?.components) || !superficie.components.some(x => x.id === 'root' && x.component === 'Pagina') ||
          new Set(superficie.components.map(x => x.id)).size !== superficie.components.length) throw new Error('VERSIONE_CAMBIATA')
      const contenuto = disegnaComponenti(superficie.components, { dataModel: superficie.dataModel, fa: d.capacita.fa,
        precedente: qui.elenco.get(id)?.documento.createSurface, spiega: dati => stato.ui?.spiega(dati) })
      if (!contenuto.classList.contains('evo-pagina')) throw new Error('disegno')
      qui.esciPagina()
      stato.dati = d
      inviata = false
      dopo.remove()
      const ui = stato.ui = creaCartaAttiva({ dati: d, requestId, contenuto, remoto, pcStretto: !remoto,
        corrente: () => valida() && !inviata && stato.ui === ui && identica(d) && !ui.nodo.closest('[hidden]'),
        rispondi, indietro: () => void torna(true), apriMenuAzioni: qui.apriMenuAzioni, riprova: () => void mostra(),
        messaggio: origine => {
          if (!qui.vaiAlMessaggio?.(origine)) ui.nodo.querySelector('.evo-carta__piede').append(el('p','evo-errore', () => t('evoluzione.unavailable')))
        } })
      qui.gestione.mostraPagina(ui.nodo, remoto && d.tipo === 'corta' ? d : null)
      qui.disegnaBarra()
      ui.avvia()
    } catch {
      if (!valida() || mio !== tentativo) return
      if (remoto) return torna(true)
      ancora.append(el('p','evo-errore', () => t('evoluzione.checkFailed')))
    }
  }
  void mostra()
  return ancora
}

function cartaDiEvoluzione(qui, requestId, azione, sessionId, inRigiocata = false) {
  const spegnimento = azione?.tipo === 'creazione.spegni'
  const ripristino = azione?.ripristino === true
  const titolo = (nome) => t(spegnimento ? 'evoluzione.askOff' : ripristino ? 'evoluzione.askRestore' : 'evoluzione.askOn', { nome, versione: azione.versione })
  if (inRigiocata || azione?.daAttivareSulPC || azione?.soloSuQuestoPC !== true ||
      !sessionId || typeof requestId !== 'string' || !requestId.trim() || !azione.idCreazione || !azione.versione) {
    return qui.nellaChat(el('div', 'evo-carta', () => t(inRigiocata ? 'evoluzione.history' : 'evoluzione.pcOnly', { nome: azione?.nome || t('evoluzione.creation') })))
  }
  if (azione.tipo === 'creazione.elimina') return cartaElimina(qui, el, requestId, azione, sessionId)
  if (qui.gestione && !spegnimento) return qui.revisioneViva(azione, sessionId, requestId)
  const c = el('div', 'evo-carta real-approval-card')
  c.dataset.requestId = requestId
  const testa = el('div', 'evo-carta__titolo', () => titolo(azione.nome || t('evoluzione.creation')))
  const consenso = el('div', 'evo-carta__consenso')
  c.append(consenso)
  const righe = el('dl', 'evo-carta__righe')
  const riga = (chiave, valore = '…') => { righe.append(el('dt', '', () => t(chiave)), el('dd', '', valore)) }
  riga('evoluzione.source', () => t('evoluzione.fromChat'))
  riga(spegnimento ? 'evoluzione.removes' : ripristino ? 'evoluzione.restores' : 'evoluzione.adds')
  riga('evoluzione.reads')
  riga('evoluzione.does')
  riga('evoluzione.network')
  riga('evoluzione.undo', () => t(spegnimento ? 'evoluzione.reactivate' : 'evoluzione.canDisable'))
  const dettagli = el('details', 'evo-carta__dettagli')
  dettagli.append(el('summary', '', () => t('evoluzione.details')), el('code', '', `${azione.idCreazione} · v${azione.versione} · ${azione.impronta ?? ''}`))
  const sì = el('button', 'evo-carta__attiva', () => t(spegnimento ? 'evoluzione.off' : ripristino ? 'evoluzione.confirmRestore' : 'evoluzione.activate'))
  sì.type = 'button'
  sì.disabled = true
  const no = el('button', 'evo-carta__no', () => t('evoluzione.later'))
  no.type = 'button'
  const bottoni = el('div', 'evo-carta__bottoni sheet-actions')
  bottoni.append(no, sì)
  consenso.append(testa, righe, dettagli, bottoni)
  let rispostaQui = false
  let osservatore, timer
  let inVista = false
  const visibile = () => inVista && !document.hidden && righe.isConnected &&
    righe.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false
  const attendi = () => {
    clearTimeout(timer)
    if (!visibile() || rispostaQui) return
    timer = setTimeout(() => {
      if (visibile() && !rispostaQui && bottoni.isConnected) {
        sì.disabled = false
        ferma()
      }
    }, 1000)
  }
  function ferma() {
    clearTimeout(timer)
    osservatore?.disconnect()
    document.removeEventListener('visibilitychange', attendi)
  }
  c._fermaAttivazione = ferma
  c._rispostaDataQui = () => rispostaQui
  const rispondi = async (approvato) => {
    if (rispostaQui || !bottoni.isConnected || (approvato && (sì.disabled || document.hidden))) return
    const pronto = !sì.disabled
    sì.disabled = true; no.disabled = true; rispostaQui = true
    try {
      if (!approvato && qui.gestione && !spegnimento && !ripristino) {
        const percorso = API + '/' + azione.idCreazione + '/gestione'
        const { creazione } = await qui.apiGet(percorso)
        await qui.apiPost(percorso + '/non-ora', { requestId, versione: azione.versione, impronta: azione.impronta, revisione: creazione.revisione })
        void qui.gestione?.aggiornaGestione()
      } else await qui.apiPost(`/api/v1/sessions/${sessionId}/approve`, { requestId, approvato })
    } catch {
      sì.disabled = !pronto; no.disabled = false; rispostaQui = false
      if (!pronto) attendi()
      c.append(el('p', 'evo-errore', () => t('evoluzione.postFailed')))
      return
    }
    ferma()
    c.classList.add('evo-carta--risposta')
    bottoni.remove() // l'esito lo scrive ApprovalResolved, l'unico punto che chiude le carte
  }
  sì.addEventListener('click', () => void rispondi(true))
  no.addEventListener('click', () => void rispondi(false))
  if (azione?.idCreazione && azione?.versione) {
    qui.leggiDocumento(azione.idCreazione, azione.versione).then((d) => {
      const m = d?.manifesto
      if (d?.versione !== azione.versione || !azione.impronta || d.impronta !== azione.impronta ||
          !Array.isArray(d.documento?.createSurface?.components) || !Array.isArray(m?.posti) ||
          !['legge', 'fa', 'rete'].every((k) => Array.isArray(m.capacita?.[k])) ||
          m.capacita.rete.some((x) => typeof x !== 'string' || !x.trim()) ||
          m.posti.some((x) => typeof x?.tipo !== 'string' || !x.tipo.trim()) ||
          [...m.capacita.legge, ...m.capacita.fa].some((x) => typeof x?.capacita !== 'string' || !x.capacita.trim())) {
        throw new Error('INVALID_VERSION')
      }
      const componenti = d.documento.createSurface.components
      if (!componenti.some((x) => x?.id === 'root' && x.component === 'Pagina') ||
          new Set(componenti.map((x) => x.id)).size !== componenti.length) throw new Error('INVALID_PREVIEW')
      const versione = el('div', 'evo-prova evo-versione')
      const precedente = qui.elenco.get(azione.idCreazione)?.documento.createSurface
      versione.append(el('div', 'evo-striscia', () => t('evoluzione.frozen')), disegnaComponenti(componenti, { dataModel: d.documento.createSurface.dataModel, precedente }))
      consenso.before(versione)
      etichetta(testa, () => titolo(qui.titoloDi(d.documento)))
      const dd = righe.querySelectorAll('dd')
      const permessi = [...m.capacita.legge, ...m.capacita.fa]
      dettagli.append(el('code', '', permessi.map((x) => x.capacita).join(' · ')))
      const descrivi = (x) => {
        const chiave = 'evoluzione.cap.' + x.capacita
        const nome = t(chiave)
        if (nome === chiave) throw new Error('UNKNOWN_CAPABILITY')
        return [nome, x.attrezzo, x.dominio].filter(Boolean).join(' · ')
      }
      etichetta(dd[1], () => lista(m.posti.map((p) => {
        const [, chiave, vista] = POSTI.get(luogoDi(p)) ?? []
        if (!chiave) return t('evoluzione.unknownPlace')
        return vista ? t(chiave, { nome: t(vista) }) : t(chiave)
      })) || t('evoluzione.sidebar'))
      etichetta(dd[2], () => lista(m.capacita.legge.map(descrivi)) || t('evoluzione.readsNothing'))
      etichetta(dd[3], () => lista(m.capacita.fa.map((x) => {
        if (x.capacita !== 'chat.send') return descrivi(x)
        const comando = componenti.map((p) => comandoDi(p, m.capacita.fa)).find((p) => p?.talos_istruzione === x.id)
        const testo = comando?.argomenti?.testo
        return typeof testo === 'string' ? t('evoluzione.sendText', { testo }) : t('evoluzione.sendOnly')
      })) || t('evoluzione.doesNothing'))
      etichetta(dd[4], () => lista(m.capacita.rete) || t('evoluzione.never'))
      if (!bottoni.isConnected) return
      // Il documento congelato cambia l'altezza della carta. Centra i permessi solo ora,
      // una volta sola e senza animazione, poi lascia lo scorrimento alla persona.
      righe.scrollIntoView?.({ behavior: 'instant', block: 'center', inline: 'nearest' })
      osservatore = new IntersectionObserver((voci) => {
        const voce = voci.at(-1)
        inVista = voce.isIntersecting && voce.intersectionRatio >= 0.95
        attendi()
      }, { threshold: 0.95 })
      document.addEventListener('visibilitychange', attendi)
      osservatore.observe(righe)
    }).catch(() => {
      ferma()
      c.append(el('p', 'evo-errore', () => t('evoluzione.checkFailed')))
    })
  }
  return qui.nellaChat(c)
}

function esciPaginaDiEvoluzione(qui) {
  ++qui.sequenza
  qui.canalePagina?.abort()
  qui.versioni.smonta()
  qui.pagina = null
  qui.conferma = null
  qui.consenso?.ui?.smonta()
  if (qui.consenso) qui.consenso.ui = null
  qui.disegnaBarra()
}

export function creaEvoluzioneUi({ apiGet, apiPost, apriEventi, nellaChat, chiudiCassetto, toast, chiudiToast, apriMenuAzioni, sessione, sessioneInfo, apriChat,
  views, setView, storage, apriCassetto, apriImpostazioni, nuovaCreazione, vaiAlMessaggio, preparaRichiesta, richiestaViva }) {
  const qui = {
    get barre() { return barre }, get sospese() { return sospese }, set sospese(v) { sospese = v },
    get gestione() { return gestione }, set gestione(v) { gestione = v },
    get catalogoVivo() { return catalogoVivo }, set catalogoVivo(v) { catalogoVivo = v },
    get menuAperto() { return menuAperto }, set menuAperto(v) { menuAperto = v }, get lavoro() { return lavoro }, get montaBarra() { return montaBarra },
    get elenco() { return elenco }, set elenco(v) { elenco = v }, get pagina() { return pagina }, set pagina(v) { pagina = v },
    get consenso() { return consenso }, set consenso(v) { consenso = v },
    get chiudiCassetto() { return chiudiCassetto }, set chiudiCassetto(v) { chiudiCassetto = v },
    get setView() { return setView }, set setView(v) { setView = v }, get apriVista() { return apriVista },
    get apriMenuAzioni() { return apriMenuAzioni }, set apriMenuAzioni(v) { apriMenuAzioni = v }, get ripristina() { return ripristina },
    get spegni() { return spegni }, get attiva() { return attiva }, set attiva(v) { attiva = v },
    get ospiti() { return ospiti }, set ospiti(v) { ospiti = v }, get sessione() { return sessione }, set sessione(v) { sessione = v },
    get sessioneInfo() { return sessioneInfo }, set sessioneInfo(v) { sessioneInfo = v },
    get apriCassetto() { return apriCassetto }, set apriCassetto(v) { apriCassetto = v }, get aggiornaOspiti() { return aggiornaOspiti },
    get notifica() { return notifica }, set notifica(v) { notifica = v }, get corrente() { return corrente }, get chiudiAvviso() { return chiudiAvviso },
    get daRipristinare() { return daRipristinare }, set daRipristinare(v) { daRipristinare = v }, get disegnaBarra() { return disegnaBarra },
    get revisione() { return revisione }, set revisione(v) { revisione = v }, get apiGet() { return apiGet }, set apiGet(v) { apiGet = v },
    get pubblica() { return pubblica }, get leggiDocumento() { return leggiDocumento }, get titoloDi() { return titoloDi },
    get finestraPC() { return finestraPC }, set finestraPC(v) { finestraPC = v }, get recuperi() { return recuperi }, set recuperi(v) { recuperi = v },
    get toast() { return toast }, set toast(v) { toast = v }, get avviso() { return avviso },
    get conferma() { return conferma }, set conferma(v) { conferma = v }, get sequenza() { return sequenza }, set sequenza(v) { sequenza = v },
    get canalePagina() { return canalePagina }, set canalePagina(v) { canalePagina = v }, get chiudiVista() { return chiudiVista },
    get apriEventi() { return apriEventi }, set apriEventi(v) { apriEventi = v }, get apiPost() { return apiPost }, set apiPost(v) { apiPost = v },
    get aggiorna() { return aggiorna }, get versioni() { return versioni },
    get fineRipresa() { return fineRipresa }, set fineRipresa(v) { fineRipresa = v },
    get apriChat() { return apriChat }, set apriChat(v) { apriChat = v }, get inCorso() { return inCorso }, get anteprime() { return anteprime },
    get nellaChat() { return nellaChat }, set nellaChat(v) { nellaChat = v }, get ridisegna() { return ridisegna },
    get richiestaViva() { return richiestaViva }, set richiestaViva(v) { richiestaViva = v }, get esciPagina() { return esciPagina },
    get vaiAlMessaggio() { return vaiAlMessaggio }, set vaiAlMessaggio(v) { vaiAlMessaggio = v }, get revisioneViva() { return revisioneViva } }
  let gestione = null, catalogoVivo
  let ospiti
  const lavoro = new Set()
  const apriPagina = id => {
    const c = elenco.get(id)
    if (c) return apriVista(c, { pannello:false, posto:c.posti?.find(p=>p.tipo === 'pagina') })
  }
  let finestraPC = false, sospese = false
  let pagina = null, conferma = null, consenso = null, sequenza = 0, recuperi = []
  const versioni = creaVersioniUi({ apiGet, apiPost, apriPerRipresa, sessione, aggiornaBarra: aggiorna, apriCassetto,
    soloPc: () => !finestraPC,
    chiudiVista: () => gestione?.apriGestione(),
    riapri: (d, stato) => {
      const voce = elenco.get(d.id)
      if (!voce || voce.impronta !== d.impronta) return gestione?.apriGestione({ creazioneId: d.id, attesa: true })
      return apriVista(voce, { ...stato, apertura: false })
    },
    ripara: async (c, testo) => {
      if (await apriPerRipresa(c.richiesta.sessionId)) preparaRichiesta?.(testo)
    },
  })
  let canalePagina
  function esciPagina(...a) { return esciPaginaDiEvoluzione(qui, ...a) }
  let attiva = null // null = non ancora chiesto; false = server senza Evolution
  const anteprime = new Map()
  let elenco = new Map() // id → { id, versione, impronta, titolo }
  let revisione = 0
  let riattivazione = null
  const inCorso = new Set()
  let daRipristinare = null
  let fineRipresa = null
  let menuAperto = null
  let notifica = null
  const barre = new Map()
  const titoloDi = (doc) => testoDi(leggi(doc?.createSurface?.components?.find?.((c) => c?.id === 'root')?.titolo, doc?.createSurface?.dataModel)) || t('evoluzione.creation')
  const leggiDocumento = (id, v) => apiGet(`${API}/${id}/versioni/${v}/documento`)

  function montaBarra(...a) { return montaBarraDiEvoluzione(qui, ...a) }

  function disegnaBarra(...a) { return disegnaBarraDiEvoluzione(qui, ...a) }

  function aggiornaOspiti(...a) { return aggiornaOspitiDiEvoluzione(qui, ...a) }

  function pubblica(...a) { return pubblicaDiEvoluzione(qui, ...a) }

  function aggiorna(...a) { return aggiornaDiEvoluzione(qui, ...a) }

  function chiudiVista() { document.querySelector('.evo-vista')?.remove() }

  function apriVista(...a) { return apriVistaDiEvoluzione(qui, ...a) }

  const corrente = (c) => elenco.get(c.id)?.impronta === c.impronta

  // La cronologia mostra carte inerti. La nuova richiesta deve arrivare sul flusso vivo.
  function apriPerRipresa(...a) { return apriPerRipresaDiEvoluzione(qui, ...a) }

  function ripristina(...a) { return ripristinaDiEvoluzione(qui, ...a) }

  function spegni(...a) { return spegniDiEvoluzione(qui, ...a) }

  function chiudiAvviso() {
    if (notifica) chiudiToast('evo')
    notifica = null
  }

  function avviso(...a) { return avvisoDiEvoluzione(qui, ...a) }

  /** L'anteprima in chat: istantanea → nuova cornice; delta → applica i `replace` e ridisegna evidenziando solo il cambiato. */
  function anteprima(...a) { return anteprimaDiEvoluzione(qui, ...a) }

  function ridisegna(...a) { return ridisegnaDiEvoluzione(qui, ...a) }

  // La riga in chat resta l'unico destinatario di ApprovalResolved. Il
  // pannello adiacente è sostituibile, anche durante il cambio di lingua.
  function revisioneViva(...a) { return revisioneVivaDiEvoluzione(qui, ...a) }

  // Le conferme di spegnimento e il componente autonomo senza navigazione
  // mantengono il proprio contratto. Nessuna approvazione dai replay.
  function carta(...a) { return cartaDiEvoluzione(qui, ...a) }

  return Object.freeze({
    ritraduci() {
      for (const n of document.querySelectorAll('.evo-i18n')) n._ritraduci()
      for (const c of elenco.values()) c.titolo = c.nome || titoloDi(c.documento)
      aggiornaOspiti()
      gestione?.ritraduci()
      consenso?.ui?.ritraduci()
      versioni.ritraduci()
      disegnaBarra()
      if (notifica?.nodo.isConnected && !notifica.nodo.dataset.uscita) avviso(notifica.c, notifica.chiave, notifica.errore)
    },
    sospese: () => sospese,
    soloPc: () => !finestraPC,
    avvia(accesa, operative = true) {
      const eranoSospese = sospese
      sospese = accesa === true && !operative
      if (accesa === true) {
        if (views && !gestione) gestione = creaGestioneUi({ views, setView, storage, apiGet, apiPost, nuovaCreazione, apriPagina, toast, soloPc:()=>!finestraPC,
          apriCassetto, chiudiCassetto, apriMenuAzioni, apriPerRipresa, sessione, aggiornaBarra: aggiorna,
          versioni, esciPagina, mostraAnteprima: (c,v) => revisioneViva({ idCreazione: c.id, versione: v.versione,
            impronta: v.impronta, nome: c.nome }, c.richiesta.sessionId) })
        gestione?.sospendi(sospese ? apriImpostazioni ?? (() => setView('settings')) : null)
        if (!sospese) {
          // Anche l'elenco sessioni può chiedere l'avvio mentre si ripristina
          // la barra. Una seconda lettura invaliderebbe quella attesa dalle
          // impostazioni, liberando il pannello prima di pubblicare le voci.
          if (riattivazione?.revisione === revisione) return riattivazione.promessa
          if (!eranoSospese) return aggiorna()
          const promessa = aggiorna().finally(() => {
            if (riattivazione?.promessa === promessa) riattivazione = null
          })
          riattivazione = { revisione, promessa }
          return promessa
        }
        fineRipresa?.(false)
        consenso?.ancora._fermaAttivazione()
        esciPagina()
        ++revisione
        attiva = false
        conferma = catalogoVivo = daRipristinare = null
        recuperi = []
        anteprime.clear()
        pubblica(new Map())
        return
      }
      fineRipresa?.(false)
      consenso?.ancora._fermaAttivazione()
      esciPagina()
      daRipristinare = null
      gestione?.smontaGestione()
      gestione = null
      catalogoVivo = null
      ++revisione
      attiva = false
      anteprime.clear()
      pubblica(new Map())
    },
    /** Un evento del giro (dal vivo, mai in rigiocata). */
    evento(e, inRigiocata = false) {
      if (e?.type === 'CUSTOM' && e.name === 'talos.fine-rigiocata') fineRipresa?.(true)
      if (daRipristinare && e?.type === 'CUSTOM' && e.name === 'talos.fine-rigiocata') {
        const c = daRipristinare
        daRipristinare = null
        if (sessione() === c.ripristino.sessionId) void ripristina(c)
      }
      if (sospese || inRigiocata || !e) return
      if ((e.type === 'ActivitySnapshot' || e.type === 'ActivityDelta') && e.activityType === ATTIVITA) { try { anteprima(e) } catch { /* l'anteprima non ferma mai la chat */ } }
      else if (e.type === 'CUSTOM' && e.name === 'talos.creazione.approvazioneFallita') {
        nellaChat(el('p', 'evo-errore', () => t('evoluzione.approvalFailed')))
      } else if (e.type === 'CUSTOM' && e.name === 'talos.creazione.spenta') {
        const c = elenco.get(e.value?.idCreazione)
        if (c && c.versione === e.value.versione) { elenco.delete(c.id); pubblica(elenco) }
        void aggiorna()
      } else if (e.type === 'CUSTOM' && e.name === 'talos.creazione.eliminata') {
        if (e.value?.daRipulire) nellaChat(el('p', 'evo-errore', () => t('evoluzione.deletedToClean')))
        void aggiorna() // an archived creation is not in the sidebar list: only the screen has to read again
      } else if (e.type === 'CUSTOM' && e.name === 'talos.creazione.attivata') {
        void aggiorna(e.value)
      }
    },
    carta,
    attiva: () => attiva,
  })
}
