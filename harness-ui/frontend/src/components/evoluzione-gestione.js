import { t, tn, linguaCorrenteDiT, elenco } from './lingua.js'
import { dataBreve, sintesiSessione } from './sintesi-sessione.js'
import { creaNavItem, impostaConteggioNav } from './nav-item.js'
import { iconaCreazione, segnoCreazione, pillStato, spriteCreazioni } from './evoluzione-segno.js'
import { creaEditorAspetto, salvaAspetto, spostaVoce } from './evoluzione-aspetto.js'
import { apriControlli } from './evoluzione-carta.js'
export { sintesiSessione }

const API = '/api/v1/creazioni'
const SELEZIONE = 'talos.evoluzione.selezione.v1'
const filtri = { tutte: 'all', accese: 'on', daAttivare: 'pending', spente: 'off', archiviate: 'archived' }
const tr = (chiave, parametri) => t('evoluzione.' + chiave, parametri)
const telefono = () => globalThis.matchMedia?.('(max-width: 860px)').matches === true

function el(tag, classe, ...figli) {
  const n = document.createElement(tag)
  if (classe) n.className = classe
  n.append(...figli)
  return n
}
const span = (classe, ...figli) => el('span', classe, ...figli)
const div = (classe, ...figli) => el('div', classe, ...figli)
function pulsante(testo, azione, classe = '', icona) {
  const n = el('button', 'evo-tb ' + classe)
  n.type = 'button'
  if (icona) n.append(iconaCreazione(icona))
  if (testo) n.append(testo)
  if (azione) n.addEventListener('click', azione)
  else {
    n.setAttribute('aria-disabled', 'true')
    n.title = t('evoluzione.manage.unavailable')
    n.setAttribute('aria-description', n.title)
  }
  return n
}
// Non associare azioni operative a comandi senza esecutore. Il focus o un
// tocco mostrano la stessa spiegazione annunciata ai lettori di schermo.
function senzaEsecutore(testo, classe, icona) {
  const n = pulsante(testo, null, classe, icona)
  const motivo = t('evoluzione.manage.noExecutor', { comando: testo })
  const nota = span('evo-motivo-comando', motivo)
  nota.setAttribute('role','status')
  n.setAttribute('aria-description', motivo)
  n.title = motivo
  const mostra = () => {
    if (n.isConnected && !nota.isConnected) n.parentNode.append(nota)
  }
  n.addEventListener('focus', mostra)
  n.addEventListener('click', mostra)
  n.addEventListener('blur', () => nota.remove())
  n.addEventListener('keydown', e => { if (e.key === 'Escape') nota.remove() })
  return n
}
function simbolo(icona, titolo, azione, classe) {
  const n = pulsante('', azione, 'evo-gh evo-ico ' + classe, icona)
  n.setAttribute('aria-label', titolo)
  n.title = titolo
  return n
}

function uso(c, breve = false) {
  if (!c.ultimoUso) return breve ? t('evoluzione.used.neverShort') : t('evoluzione.used.never')
  const d = new Date(c.ultimoUso), oggi = new Date()
  if (d.toDateString() === oggi.toDateString()) {
    const ora = d.toLocaleTimeString(linguaCorrenteDiT(), { hour: '2-digit', minute: '2-digit' })
    return breve ? t('evoluzione.used.todayShort', { ora }) : t('evoluzione.used.today', { ora })
  }
  oggi.setDate(oggi.getDate() - 1)
  if (d.toDateString() === oggi.toDateString()) return breve ? t('evoluzione.used.yesterdayShort') : t('evoluzione.used.yesterday')
  return breve ? dataBreve(d) : t('evoluzione.used.date', { data: dataBreve(d) })
}
function posto(c) {
  const posti = { voce: 'place.sidebarEntry', pagina: 'place.page', home: 'place.homeTile', chat: 'place.chatTile',
    compositore: 'composer', impostazioni: 'settings', 'barra-di-stato': 'status', barra: 'place.sidebarEntry' }
  return (c.postiEffettivi ?? c.posti).filter(p => !p.implicita).map(p =>
    tr(p.gruppo === 'workspace' ? 'place.workspace' : posti[p.tipo] ?? 'unknownPlace')
  ).join(' · ') || t('evoluzione.unknownPlace')
}
function definizioni(coppie) {
  return el('dl', 'evo-dl', ...coppie.flatMap(([k, v]) => [el('dt', '', tr(k)), el('dd', '', v)]))
}
function permessi(c) {
  const { legge = [], fa = [], rete = [] } = c.capacita ?? {}
  function etichetta(v) {
    const k = 'evoluzione.cap.' + v.capacita
    const nome = t(k)
    const testo = nome !== k ? nome : v.capacita === 'chat.send' ? t('evoluzione.sendOnly') : t('evoluzione.unavailable')
    return [testo, v.attrezzo, v.dominio].filter(Boolean).join(' · ')
  }
  return definizioni([
    ['detail.reads', elenco(legge.map(etichetta)) || t('evoluzione.readsNothing')],
    ['detail.actions', elenco(fa.map(etichetta)) || t('evoluzione.doesNothing')],
    ['network', rete.length ? t('evoluzione.detail.network', { domini: elenco(rete) }) : t('evoluzione.detail.noNetwork')],
  ])
}

function storia(c, precedente) {
  const righe = div('evo-ver')
  const accesa = c.statoVisibile === 'ACCESA'
  const versioni = [...c.versioni].sort((a,b) => Number(b.versione === c.versione) - Number(a.versione === c.versione) || b.versione - a.versione)
  for (const v of versioni) {
    const corrente = c.versione === v.versione
    const r = div('evo-v' + (corrente ? ' on' : ''), el('b', '', 'v' + v.versione))
    if (corrente) r.append(accesa && v.buona ? span('evo-pill ok', t('evoluzione.detail.good')) : pillStato(c))
    if (v.statoVersione === 'IN_QUARANTENA' && !corrente) r.append(span('evo-pill warn', t('evoluzione.state.broken')))
    const descrizione = v.descrizione !== c.nome ? v.descrizione : null
    const data = dataBreve(new Date(v.creataIl))
    const breve = telefono() && !accesa && !descrizione
    const nota = v.versione === 1 ? t('evoluzione.detail.firstVersion') : t('evoluzione.detail.previousVersion')
    r.append(span('evo-q', breve ? (corrente ? uso(c) : nota) : [data, descrizione].filter(Boolean).join(' · ')))
    if (!corrente && accesa && v.approvata && v.statoVersione !== 'IN_QUARANTENA') {
      const torna = v.puoTornare && precedente ? () => precedente(v) : null
      r.append(pulsante(t(v.versione > c.versione ? 'evoluzione.versions.restoreThis' : 'evoluzione.detail.restoreVersion'), torna, 'evo-sm'))
    }
    righe.append(r)
  }
  return righe
}

function collegaOrdineDellaGestione(qui, opzioni) {
  qui.ordine?.smonta()
  if (qui.smontato) return
  qui.ordine = spostaVoce({ ...opzioni, invia: async corpo => {
    if (qui.smontato || qui.spostamento) return
    qui.spostamento = true
    try {
      const risposta = await qui.apiPost(API + '/gestione/ordine', corpo)
      if (!risposta?.ordine || !risposta.revisioneOrdine) throw new Error('ordine')
      if (qui.smontato) return
      await qui.aggiornaBarra()
      if (qui.smontato) return
      if (corpo.gruppo === 'workspace' && opzioni.lavoro?.hidden) document.querySelector('#testataGruppoLavoro')?.click()
      qui.ordine?.fuoco(corpo.voce)
      qui.toast?.(t('evoluzione.appearance.saved'))
    } catch (e) {
      if (qui.smontato) return
      const cambiata = e?.status === 409 || e?.code === 'VERSIONE_CAMBIATA'
      if (cambiata) {
        await qui.aggiornaBarra()
        if (qui.smontato) return
        qui.ordine?.fuoco(corpo.voce)
      }
      const chiave = cambiata ? 'manage.changed' : 'appearance.failed'
      if (qui.toast) qui.toast(tr(chiave))
      else qui.errore(chiave, qui.aggiornaBarra)
    } finally { qui.spostamento = false }
  } })
}

async function modificaAspettoDellaGestione(qui, c, bozza, modifiche, fuoco) {
  if (qui.smontato || qui.pagina || qui.vista.hidden || qui.dettaglio !== c || qui.occupate.has(c.id)) return
  const mia = qui.selezione
  qui.occupate.add(c.id)
  try {
    await salvaAspetto(qui.apiPost, c, modifiche)
    if (qui.smontato) return
    if (modifiche.nome) delete bozza.nome
    if (mia === qui.selezione) qui.scelto = c.id
    await qui.aggiornaBarra()
    if (qui.smontato || qui.pagina || qui.vista.hidden || qui.dettaglio?.id !== c.id) return
    if (fuoco && (!document.activeElement?.isConnected || document.activeElement === document.body))
      qui.vista.querySelector('[data-aspetto=' + fuoco + ']')?.focus({ preventScroll: true })
    qui.toast?.(t('evoluzione.appearance.saved'))
  } catch (e) {
    if (qui.smontato || mia !== qui.selezione) return
    const cambiata = e?.status === 409 || e?.code === 'VERSIONE_CAMBIATA' || e?.message === 'VERSIONE_CAMBIATA'
    qui.errore(cambiata ? 'manage.changed' : 'appearance.failed', cambiata ? qui.aggiornaBarra : () => qui.modificaAspetto(c, bozza, modifiche))
  } finally { qui.occupate.delete(c.id) }
}

function mostraPaginaDellaGestione(qui, nodo, sotto) {
  ++qui.generazione
  ++qui.selezione
  qui.menu?.chiudi()
  qui.pagina = nodo
  if (sotto && telefono() && qui.dettaglio?.id === sotto.id && qui.dettaglio.inAttesa === sotto.versione) {
    // Sotto il foglio si vede lo stato in uso prima della modifica.
    const attuale = { ...qui.dettaglio, inAttesa:null, versioni:qui.dettaglio.versioni.filter(v => v.versione !== sotto.versione) }
    qui.disegnaDettaglio(attuale, false)
    qui.vista.append(nodo)
  } else qui.vista.replaceChildren(nodo)
  qui.chiudiCassetto?.()
  qui.setView('creazione')
  qui.gruppo.hidden = true
  document.querySelector('#testataGruppoStrumenti')?.setAttribute('aria-expanded', 'false')
  qui.nav.removeAttribute('aria-current')
}

function sospendiDellaGestione(qui, recupera) {
  qui.recuperaImpostazioni = recupera
  if (!recupera) return
  ++qui.generazione
  ++qui.selezione
  qui.menu?.chiudi()
  qui.ordine?.smonta()
  qui.dati = qui.dettaglio = qui.pagina = null
  if (!qui.vista.hidden) qui.setView('home')
  qui.vista.replaceChildren(qui.main, qui.avviso)
  qui.risultati.replaceChildren()
}

function apriGestioneDellaGestione(qui, opzioni = {}) {
  if (qui.recuperaImpostazioni) return qui.recuperaImpostazioni()
  if (qui.pagina) {
    qui.esciPagina()
    qui.pagina = null
    qui.vista.replaceChildren(qui.main, qui.avviso)
  }
  // Durante la permanenza in chat il consenso può aver cambiato la revisione.
  // Conservare l'identità selezionata, mai i comandi della lettura precedente.
  qui.menu?.chiudi()
  qui.dettaglio = null
  qui.rimuoviDettaglio()
  qui.risultati.replaceChildren()
  qui.main.hidden = false
  qui.setView('creazione')
  if (opzioni.creazioneId) qui.scelto = opzioni.creazioneId
  qui.filtro = opzioni.attesa && telefono() ? 'daAttivare' : 'tutte'
  qui.ricercaCampo.value = qui.ricerca = ''
  if (qui.gruppo.hidden && !document.documentElement?.matches('[data-sidebar=icone]')) {
    qui.gruppo.hidden = false
    document.querySelector('#testataGruppoStrumenti')?.setAttribute('aria-expanded', 'true')
  }
  qui.chiuso = false
  qui.apertoSulTelefono = !!opzioni.dettaglio
  qui.barra.tabIndex = -1
  qui.barra.focus({ preventScroll: true })
  return qui.aggiornaGestione(null, opzioni.rinviata && !telefono())
}

function intestazioneDellaGestione(qui) {
  const vuota = qui.dati?.conteggi.tutte === 0
  const crea = () => pulsante(t('evoluzione.manage.new'), qui.nuovaCreazione, 'evo-pri', 'plus')
  const importa = senzaEsecutore(t('evoluzione.manage.import'), telefono() ? 'evo-sm' : '', !telefono() || vuota ? 'up' : null)
  const titolo = el('h2','',t('evoluzione.manage.title'))
  const sottotitolo = el('p','evo-sotto',t('evoluzione.manage.subtitle'))
  qui.barra.replaceChildren(...(telefono() ? [simbolo('menu',t('evoluzione.manage.menu'),qui.apriCassetto,'evo-menu-barra'), titolo] :
    [titolo, sottotitolo, span('evo-spazio')]), importa)
  if (!vuota) qui.barra.append(crea())
  if (vuota) {
    qui.main.classList.add('evo-vuota')
    const nota = span('evo-piccolo', t('evoluzione.manage.emptyImport'))
    nota.title = t('evoluzione.manage.unavailable')
    qui.corpo.replaceChildren(div('evo-stato-vuoto', div('evo-icona-vuota',iconaCreazione('segno')),
      el('h2','',t('evoluzione.manage.empty')), el('p','',t('evoluzione.manage.emptyHint')), crea(), nota))
    return
  }
  qui.main.classList.remove('evo-vuota')
  qui.ricercaCampo.placeholder = t('evoluzione.manage.search')
  qui.ricercaCampo.setAttribute('aria-label', qui.ricercaCampo.placeholder)
  qui.chips.setAttribute('aria-label', t('evoluzione.column.status'))
  qui.chips.replaceChildren()
  for (const k of Object.keys(filtri)) {
    const n = pulsante('', () => void qui.scegliFiltro(k), 'evo-chip')
    n.className = 'evo-chip'
    n.dataset.filtro = k
    qui.chips.append(n)
  }
  if (telefono()) qui.corpo.replaceChildren(sottotitolo, el('label','evo-ricerca',iconaCreazione('find'),qui.ricercaCampo), qui.chips, qui.risultati)
  else {
    qui.chips.append(span('evo-spazio'), qui.ricercaCampo)
    qui.corpo.replaceChildren(qui.chips, qui.risultati)
  }
}

function rigaDellaGestione(qui, c) {
  const n = div('evo-riga')
  n.dataset.id = c.id
  const apri = pulsante('', () => void qui.selezionaCreazione(c.id, true))
  apri.className = 'evo-apri'
  const ic = span('evo-ic', iconaCreazione(c.icona))
  const nome = span('evo-nm', span('evo-tronca', c.nome), telefono() ? '' : ' ', segnoCreazione())
  const dove = span('evo-dv', posto(c))
  const versione = span('evo-vv', 'v' + c.versione)
  const usata = span('evo-uu', uso(c))
  if (telefono()) {
    apri.append(ic, span('evo-dati', span('evo-linea', nome, versione), dove, span('evo-linea', pillStato(c), usata)))
  } else {
    nome.append(dove)
    apri.append(ic, nome, span('', pillStato(c)), versione, usata)
  }
  const altro = qui.overflow(c)
  n.append(apri, altro)
  n.addEventListener('contextmenu', e => { e.preventDefault(); qui.mostraMenu(c, altro, e) })
  return n
}

function listaDellaGestione(qui) {
  if (!qui.dati) return
  if (!qui.corpo.contains(qui.chips) || !qui.dati.conteggi.tutte) qui.intestazione()
  for (const chip of qui.chips.querySelectorAll('.evo-chip')) {
    const k = chip.dataset.filtro
    chip.textContent = t('evoluzione.filter.' + filtri[k], { n: qui.dati.conteggi[k] })
    chip.setAttribute('aria-pressed', String(qui.filtro === k))
  }
  if (!qui.dati.creazioni.length) {
    qui.risultati.replaceChildren(div('evo-stato-vuoto', iconaCreazione('find'), el('h3','',t('evoluzione.manage.noResults')),
      el('p','',tr(qui.ricerca ? 'manage.noMatch' : 'manage.noState')),
      pulsante(tr(qui.ricerca ? 'manage.clear' : 'manage.showAll'), () => {
        void qui.scegliFiltro(qui.ricerca ? qui.filtro : 'tutte', true)
        qui.ricercaCampo.focus()
      })))
    return
  }
  const testo = div('', el('b','',t('evoluzione.freedom.title')), ' ' + t('evoluzione.freedom.beforeMark') + ' ', segnoCreazione(true),
    ' ' + tr(telefono() ? 'freedom.phone' : 'freedom.afterMark'))
  const titoli = ['', 'namePlace', 'status', 'version', 'lastUse', ''].map(k => span('', k ? t('evoluzione.column.' + k) : ''))
  qui.risultati.replaceChildren(...(telefono() ? [] : [div('evo-intesta', ...titoli)]),
    div('evo-elenco', ...qui.dati.creazioni.map(qui.riga)), div('evo-libero', iconaCreazione('segno'), testo))
}

async function aggiornaGestioneDellaGestione(qui, catalogo, rinviata = false) {
  if (qui.recuperaImpostazioni) return
  const mia = ++qui.generazione
  ++qui.selezione
  const query = new URLSearchParams()
  if (qui.filtro !== 'tutte') query.set('filtro', qui.filtro)
  if (qui.ricerca.trim()) query.set('q', qui.ricerca.trim())
  try {
    const risultato = !query.size && catalogo ? catalogo : await qui.apiGet(API + '/gestione' + (query.size ? '?' + query : ''))
    if (mia !== qui.generazione || qui.smontato) return
    if (risultato?.schema !== 'talos.evoluzione.gestione.v1' || !Array.isArray(risultato.creazioni) || !risultato.conteggi)
      throw new Error('gestione')
    qui.dati = risultato
    impostaConteggioNav(qui.nav, qui.dati.conteggi.tutte)
    if (qui.vista.hidden || qui.pagina) return
    qui.avviso.replaceChildren()
    qui.lista()
    if (!qui.dati.creazioni.some(c => c.id === qui.scelto)) qui.scelto = qui.dati.creazioni[0]?.id ?? null
    const attiva = rinviata && qui.dati.creazioni.find(c => c.statoVisibile === 'ACCESA')
    await qui.selezionaCreazione(qui.scelto, false, attiva?.id)
  } catch {
    if (!qui.smontato && mia === qui.generazione) qui.errore('manage.loadFailed', qui.aggiornaGestione)
  }
}

async function selezionaCreazioneDellaGestione(qui, id, esplicita = false, dettaglioDi) {
  const mia = ++qui.selezione
  if (esplicita) {
    qui.apertoSulTelefono = telefono()
    qui.chiuso = false
  }
  qui.scelto = id
  qui.segna()
  if (id) {
    try { qui.storage?.setItem(SELEZIONE, id) } catch { /* selezione temporanea */ }
  }
  // La riga in evidenza indica la bozza rinviata. Il pannello torna alla prima attiva.
  id = dettaglioDi ?? id
  const riga = qui.dati.creazioni.find(r => r.id === id)
  const interruttore = qui.dettaglio?.id === id && qui.vista.querySelector('.evo-switch')
  const avevaFuoco = interruttore && interruttore === document.activeElement
  if (qui.dettaglio?.id !== id || qui.dettaglio?.revisione !== riga?.revisione || !id || qui.chiuso || (telefono() && !qui.apertoSulTelefono)) {
    qui.dettaglio = null
    qui.rimuoviDettaglio()
    qui.main.hidden = false
  }
  if (!id || qui.chiuso || (telefono() && !qui.apertoSulTelefono)) return
  try {
    const risposta = await qui.apiGet(API + '/' + encodeURIComponent(id) + '/gestione')
    if (mia !== qui.selezione || qui.smontato || qui.vista.hidden) return
    const c = risposta?.creazione
    if (!c || c.id !== id || !Array.isArray(c.versioni)) throw new Error('dettaglio')
    if (c.revisione !== riga?.revisione) {
      qui.errore('manage.changed', qui.aggiornaGestione)
      return
    }
    qui.dettaglio = c
    qui.disegnaDettaglio(c, esplicita)
    if (avevaFuoco && (document.activeElement === document.body || document.activeElement === interruttore))
      qui.vista.querySelector('.evo-switch')?.focus({ preventScroll: true })
  } catch {
    if (mia === qui.selezione && !qui.smontato) qui.errore('manage.loadFailed', qui.aggiornaGestione)
  }
}

// These go on in the chat the creation comes from: the chat opens first, then the command leaves.
const NELLA_CHAT = ['riprendi', 'modifica', 'elimina-per-sempre']

async function comandoDellaGestione(qui, c, operazione, versione = c, testo) {
  if (qui.smontato || qui.occupate.has(c.id)) return
  qui.occupate.add(c.id)
  const mia = qui.selezione
  const target = { versione: versione.versione, impronta: versione.impronta, revisione: c.revisione }
  let esito
  try {
    if (NELLA_CHAT.includes(operazione)) {
      const id = c.richiesta?.sessionId
      if (!await qui.apriPerRipresa(id) || qui.smontato || qui.sessione() !== id) return
      if (operazione === 'modifica') target.testo = testo
    }
    esito = await qui.apiPost(API + '/' + encodeURIComponent(c.id) + '/gestione/' + operazione, target)
    if (['riprendi', 'elimina-per-sempre'].includes(operazione) &&
        (esito?.id !== c.id || esito.versione !== versione.versione)) throw new Error(operazione)
    if (operazione === 'modifica' && (esito?.id !== c.id || esito.sessionId !== c.richiesta.sessionId ||
        esito.versioneProssima !== Math.max(...c.versioni.map(v => v.versione)) + 1)) throw new Error('modifica')
  } catch (e) {
    if (qui.smontato) return
    if (NELLA_CHAT.includes(operazione) && qui.sessione() === c.richiesta?.sessionId) qui.setView('creazione')
    else if (mia !== qui.selezione) return
    if (e?.code === 'CREAZIONE_VECCHIA') qui.errore('versions.old', qui.aggiornaGestione)
    else if (e?.status === 409 || e?.code === 'VERSIONE_CAMBIATA') qui.errore('manage.changed', qui.aggiornaGestione)
    else qui.errore('manage.failed', () => qui.comando(c, operazione, versione, testo))
    return
  } finally { qui.occupate.delete(c.id) }
  if (qui.smontato) return
  if (operazione === 'modifica') qui.bozze.delete(c.id)
  if (NELLA_CHAT.includes(operazione)) return
  if (mia === qui.selezione && esito?.creazione?.id === c.id) {
    if (operazione === 'archivia' || operazione === 'ripristina') {
      qui.filtro = operazione === 'archivia' ? 'archiviate' : 'spente'
      qui.ricercaCampo.value = qui.ricerca = ''
      qui.scelto = c.id
      qui.chiuso = false
      qui.apertoSulTelefono = telefono()
    }
  }
  await qui.aggiornaBarra()
}

function mostraMenuDellaGestione(qui, c, n, e) {
  qui.menu?.chiudi()
  const archiviata = c.statoVisibile === 'ARCHIVIATA'
  const voci = [{ etichetta: t('evoluzione.detail.open'), icona: 'i-grid', azione: () => void qui.selezionaCreazione(c.id, true) }]
  if (qui.apriPagina && c.statoVisibile === 'ACCESA' && c.postiEffettivi?.some(p => p.tipo === 'pagina'))
    voci.push({ etichetta: t('evoluzione.surface.openPage'), icona: 'i-eye', azione: () => void qui.apriPagina(c.id) })
  if (c.statoVisibile === 'ACCESA') voci.push({ etichetta: t('evoluzione.off'), icona: 'i-x', azione: () => void qui.comando(c,'spegni') })
  voci.push({ etichetta: tr(archiviata ? 'detail.restore' : 'detail.archive'), icona: archiviata ? 'i-undo' : 'i-folder',
    azione: () => void qui.comando(c, archiviata ? 'ripristina' : 'archivia') })
  if (archiviata) voci.push({ etichetta: t('evoluzione.detail.remove'), icona: 'i-trash',
    ...(qui.soloPc() ? { indisponibile: t('evoluzione.detail.removePc') }
      : { pericoloso: true, azione: () => void qui.comando(c, 'elimina-per-sempre') }) })
  qui.menu = qui.apriMenuAzioni({ etichetta: c.nome, classe: 'evo-menu', voci,
    posizionamento: { ...(e ? { x: e.clientX, y: e.clientY } : { ancoraEl: n }), focusElement: n, fuoco: true } })
}

function disegnaDettaglioDellaGestione(qui, c, focus) {
  const tel = telefono()
  const archiviata = c.statoVisibile === 'ARCHIVIATA'
  const accesa = c.statoVisibile === 'ACCESA'
  const attesa = c.statoVisibile === 'DA_ATTIVARE'
  const rivedere = c.statoVisibile === 'SPENTA' && !c.puoRiaccendere && c.puoRiprendere
  const storico = archiviata || rivedere
  const lato = el('aside','evo-lato')
  lato.dataset.id = c.id
  lato.dataset.stato = c.statoVisibile
  lato.setAttribute('aria-label', t('evoluzione.detail.title'))
  const indietro = tel ? pulsante(t('evoluzione.manage.back'),qui.chiudiDettaglio,'evo-gh evo-indietro','left')
    : simbolo('x', t('chat.common.close'), qui.chiudiDettaglio, 'evo-chiudi')
  const testa = div('evo-lato-testa', iconaCreazione(c.icona), el('h3','', c.nome), segnoCreazione(!tel))
  if (tel) testa.prepend(indietro)
  else testa.append(span('evo-spazio'))
  testa.append(qui.overflow(c))
  if (!tel) testa.append(indietro)
  const contenuto = div('evo-lato-corpo')
  const piede = div('evo-lato-piede')
  const archivia = pulsante(t('evoluzione.detail.archive'), () => void qui.comando(c,'archivia'), 'evo-archivia' + (rivedere ? '' : ' evo-sm evo-gh'))
  const riprendi = v => pulsante(tr(rivedere && v.versione === c.versione ? 'detail.authorize' : 'detail.resume'),
    c.puoRiprendere && !tel ? () => void qui.comando(c,'riprendi', v) : null, 'evo-sm evo-riprendi')
  if (storico) {
    const descrizione = div('', div('evo-titolo', el('b','',archiviata ? c.nome : t('evoluzione.detail.restored')), pillStato(c)))
    if (archiviata) {
      const [prima, dopo] = t('evoluzione.detail.restoreHint', { stato: '{stato}' }).split('{stato}')
      descrizione.append(el('p','evo-sotto',t('evoluzione.detail.archived')),
        el('p','evo-sotto',prima, el('b','',t('evoluzione.state.off').toLocaleLowerCase(linguaCorrenteDiT())), dopo))
      piede.append(pulsante(t('evoluzione.detail.restore'), () => void qui.comando(c,'ripristina'), 'evo-pri evo-ripristina', 'back'))
    } else {
      descrizione.append(el('p','evo-sotto',t('evoluzione.detail.restoredHint')),
        tel ? div('evo-stato-pc evo-sopra', iconaCreazione('pc'), t('evoluzione.manage.pcAgain')) : riprendi(c))
      piede.append(archivia, pulsante(t('evoluzione.detail.viewOff'), () => {
        qui.chiudiDettaglio()
        void qui.scegliFiltro('spente', true)
      }, 'evo-pri'))
    }
    contenuto.append(div('evo-card evo-archivio', iconaCreazione(archiviata ? 'box' : 'back'), descrizione),
      definizioni([['detail.place', posto(c)],['column.lastUse', uso(c, true)]]))
  } else {
    const stato = div('evo-imp-riga')
    const interruttore = accesa || c.puoRiaccendere
    const titolo = attesa && tel ? t('evoluzione.manage.pc') : pillStato(c).textContent
    const suggerimento = attesa ? 'manage.pending' : !interruttore ? 'manage.unverified' :
      tel ? accesa ? 'detail.phoneOn' : 'detail.phoneOff' : 'detail.switchHint'
    stato.append(div('', el('h4','', titolo), el('p','',tr(suggerimento))))
    if (interruttore) {
      const sw = pulsante('', accesa || !tel ? () => void qui.comando(c, accesa ? 'spegni' : 'riaccendi') : null)
      sw.className = 'evo-switch'
      sw.setAttribute('role','switch')
      sw.setAttribute('aria-label', t('evoluzione.creation') + ' ' + c.nome)
      sw.setAttribute('aria-checked', String(accesa))
      if (tel && !accesa) sw.title = t('evoluzione.detail.phoneOff')
      sw.append(el('i'))
      stato.append(sw)
    }
    contenuto.append(stato)
    if (attesa) stato.append(riprendi(c))
    if (tel && attesa) contenuto.append(pulsante(t('evoluzione.preview.label'), () => qui.mostraAnteprima(c,c), 'evo-sm evo-vedi-prova'))
    const bozza = qui.bozze.get(c.id) ?? {}
    qui.bozze.set(c.id, bozza)
    contenuto.append(...creaEditorAspetto({ c, tel, bozza, pulsante,
      salva: (modifiche, fuoco) => qui.modificaAspetto(c, bozza, modifiche, fuoco),
      modifica: accesa && !qui.soloPc() ? testo => void qui.comando(c, 'modifica', c, testo) : null,
    }))
    if (c.recupero) contenuto.append(qui.versioni.mostraRecupero(c))
  }
  const candidata = c.versioni.find(v => v.versione === c.inAttesa && v.versione !== c.versione)
  if (candidata && c.puoRiprendere) contenuto.append(riprendi(candidata), ' v' + candidata.versione)
  if (tel && candidata) contenuto.append(pulsante(t('evoluzione.preview.label'), () => qui.mostraAnteprima(c,candidata), 'evo-sm evo-vedi-prova'))
  contenuto.append(div('evo-eyebrow',t('evoluzione.detail.versions')), storia(c, tel ? null : v => qui.versioni.tornaAVersione(c,v)),
    div('evo-eyebrow',tr(storico ? 'detail.past' : 'detail.permissions')), permessi(c))
  const controlli = pulsante(t('evoluzione.detail.checks'), () => {
    if (c.controlli?.esiti?.length) { // the card's own sheet; without recorded checks the words below stay
      if (lato.querySelector('dialog')) return
      const foglio = apriControlli(c, lato, () => { foglio.close(); foglio.remove() }, tel)
      return
    }
    const stato = c.controlli?.esito === 'verde' ? 'detail.checkPassed' : 'detail.checkUnknown'
    riepilogo.textContent = tr(stato)
    riepilogo.scrollIntoView?.({ block: 'nearest' })
  }, 'evo-sm')
  if (storico) contenuto.append(controlli)
  else piede.append(senzaEsecutore(t('evoluzione.detail.export'), 'evo-sm', 'down'), controlli, archivia)
  const riepilogo = div('evo-piccolo')
  riepilogo.setAttribute('role','status')
  contenuto.append(riepilogo)
  lato.append(testa, contenuto, piede)
  const prima = qui.vista.querySelector('.evo-lato')
  const scroll = prima?.dataset.id === c.id ? prima.querySelector('.evo-lato-corpo').scrollTop : 0
  qui.rimuoviDettaglio()
  qui.main.hidden = tel
  qui.vista.append(lato)
  contenuto.scrollTop = scroll
  if (focus && tel) indietro.focus({ preventScroll: true })
}

function ritraduciDellaGestione(qui) {
  qui.officina.textContent = t('modello.sidebar.toolWorkshop')
  qui.impostazioni.textContent = t('modello.settings.settings')
  qui.nav.querySelector('.talos-nav-item__label').textContent = t('evoluzione.manage.title')
  qui.tasto.setAttribute('aria-label', t('modello.sidebar.mainNavigation'))
  qui.chiudi.setAttribute('aria-label', t('app.shell.closeNavigation'))
  qui.nuova.replaceChildren(iconaCreazione('plus'), span('evo-tronca', t('modello.sidebar.newSession')))
  qui.vista.setAttribute('aria-label', t('evoluzione.manage.title'))
  qui.intestazione()
  qui.lista()
  qui.segna()
  if (qui.dati && !qui.vista.hidden && !qui.pagina) void qui.selezionaCreazione(qui.scelto)
}

function smontaGestioneDellaGestione(qui) {
  qui.smontato = true
  qui.ordine?.smonta()
  ++qui.selezione
  ++qui.generazione
  qui.media?.removeEventListener('change', qui.ritraduci)
  qui.menu?.chiudi()
  if (!qui.vista.hidden) qui.setView('home')
  const indice = qui.views.indexOf(qui.vista)
  if (indice !== -1) qui.views.splice(indice, 1)
  for (const n of [qui.vista, qui.nav, qui.sprite, ...qui.extra]) n.remove()
}

function chiudiDettaglioDellaGestione(qui) {
  ++qui.selezione
  qui.apertoSulTelefono = false
  qui.chiuso = true
  qui.dettaglio = null
  qui.rimuoviDettaglio()
  qui.main.hidden = false
  qui.risultati.querySelector('.evo-riga.sel .evo-apri')?.focus({ preventScroll: true })
}

export function creaGestioneUi({ views, setView, storage, apiGet, apiPost, nuovaCreazione, apriCassetto,
  chiudiCassetto, apriMenuAzioni, apriPerRipresa, sessione, aggiornaBarra, versioni, esciPagina, mostraAnteprima,
  soloPc = telefono, toast, apriPagina }) {
  const qui = {
    get ordine() { return ordine }, set ordine(v) { ordine = v }, get smontato() { return smontato }, set smontato(v) { smontato = v },
    get spostamento() { return spostamento }, set spostamento(v) { spostamento = v }, get apiPost() { return apiPost }, set apiPost(v) { apiPost = v },
    get aggiornaBarra() { return aggiornaBarra }, set aggiornaBarra(v) { aggiornaBarra = v }, get toast() { return toast }, set toast(v) { toast = v },
    get errore() { return errore }, get pagina() { return pagina }, set pagina(v) { pagina = v }, get vista() { return vista },
    get dettaglio() { return dettaglio }, set dettaglio(v) { dettaglio = v }, get occupate() { return occupate },
    get selezione() { return selezione }, set selezione(v) { selezione = v }, get scelto() { return scelto }, set scelto(v) { scelto = v },
    get modificaAspetto() { return modificaAspetto }, get generazione() { return generazione }, set generazione(v) { generazione = v },
    get menu() { return menu }, set menu(v) { menu = v }, get disegnaDettaglio() { return disegnaDettaglio },
    get chiudiCassetto() { return chiudiCassetto }, set chiudiCassetto(v) { chiudiCassetto = v },
    get setView() { return setView }, set setView(v) { setView = v }, get gruppo() { return gruppo }, get nav() { return nav },
    get recuperaImpostazioni() { return recuperaImpostazioni }, set recuperaImpostazioni(v) { recuperaImpostazioni = v },
    get dati() { return dati }, set dati(v) { dati = v }, get main() { return main }, get avviso() { return avviso },
    get risultati() { return risultati }, get esciPagina() { return esciPagina }, set esciPagina(v) { esciPagina = v },
    get rimuoviDettaglio() { return rimuoviDettaglio }, get filtro() { return filtro }, set filtro(v) { filtro = v },
    get ricercaCampo() { return ricercaCampo }, get ricerca() { return ricerca }, set ricerca(v) { ricerca = v },
    get chiuso() { return chiuso }, set chiuso(v) { chiuso = v },
    get apertoSulTelefono() { return apertoSulTelefono }, set apertoSulTelefono(v) { apertoSulTelefono = v }, get barra() { return barra },
    get aggiornaGestione() { return aggiornaGestione }, get nuovaCreazione() { return nuovaCreazione }, set nuovaCreazione(v) { nuovaCreazione = v },
    get apriCassetto() { return apriCassetto }, set apriCassetto(v) { apriCassetto = v }, get corpo() { return corpo }, get chips() { return chips },
    get scegliFiltro() { return scegliFiltro }, get selezionaCreazione() { return selezionaCreazione }, get overflow() { return overflow },
    get mostraMenu() { return mostraMenu }, get intestazione() { return intestazione }, get riga() { return riga },
    get apiGet() { return apiGet }, set apiGet(v) { apiGet = v }, get lista() { return lista }, get segna() { return segna },
    get storage() { return storage }, set storage(v) { storage = v },
    get apriPerRipresa() { return apriPerRipresa }, set apriPerRipresa(v) { apriPerRipresa = v },
    get sessione() { return sessione }, set sessione(v) { sessione = v }, get comando() { return comando }, get bozze() { return bozze },
    get apriPagina() { return apriPagina }, set apriPagina(v) { apriPagina = v },
    get apriMenuAzioni() { return apriMenuAzioni }, set apriMenuAzioni(v) { apriMenuAzioni = v }, get chiudiDettaglio() { return chiudiDettaglio },
    get mostraAnteprima() { return mostraAnteprima }, set mostraAnteprima(v) { mostraAnteprima = v },
    get soloPc() { return soloPc }, set soloPc(v) { soloPc = v }, get versioni() { return versioni }, set versioni(v) { versioni = v },
    get officina() { return officina }, get impostazioni() { return impostazioni }, get tasto() { return tasto }, get chiudi() { return chiudi },
    get nuova() { return nuova }, get media() { return media }, get ritraduci() { return ritraduci },
    get views() { return views }, set views(v) { views = v }, get sprite() { return sprite }, get extra() { return extra } }
  const centro = document.querySelector('#centro')
  const gruppo = document.querySelector('#gruppoStrumenti')
  if (!centro || !gruppo) return null
  let filtro = 'tutte', ricerca = '', scelto = null, dettaglio = null, dati = null
  let generazione = 0, selezione = 0, smontato = false, menu = null, chiuso = false
  let apertoSulTelefono = false
  let pagina = null
  const bozze = new Map()
  const occupate = new Set()
  let ordine, spostamento = false, recuperaImpostazioni = null
  try { scelto = storage?.getItem(SELEZIONE) } catch { /* archivio del browser negato */ }
  const vista = el('section', 'view-pane evo-gestione')
  vista.id = 'schermoCreazione'
  vista.dataset.view = 'creazione'
  vista.hidden = true
  const main = div('evo-main')
  const corpo = div('evo-corpo')
  const barra = div('evo-bp')
  const ricercaCampo = el('input', 'evo-campo evo-cerca')
  ricercaCampo.type = 'search'
  ricercaCampo.maxLength = 120
  const chips = div('evo-filtri')
  chips.setAttribute('role','group')
  const risultati = div('evo-risultati')
  risultati.setAttribute('aria-live', 'polite')
  const avviso = div('evo-avvertimento')
  avviso.setAttribute('role', 'alert')
  main.append(barra, corpo)
  vista.append(main, avviso)
  centro.append(vista)
  views.push(vista)
  const nav = creaNavItem({ vaia: 'creazione', icona: 'i-segno', etichetta: t('evoluzione.manage.title') }, { onApri: apriGestione })
  nav.classList.add('evo-gestione-nav')
  gruppo.append(nav)
  const sprite = spriteCreazioni()
  document.body.append(sprite)
  const extra = []
  function aggiungi(padre, nodo) { if (padre) { padre.append(nodo); extra.push(nodo) } }
  const brand = document.querySelector('.talos-brand')
  const tasto = pulsante('T', () => {
    const azioni = ['#notificationsBtn','#telefoniRemoto','#sessionsCollapseBtn','#sessionSelectionToggle',
      '.talos-sidebar__foot [data-vaia="impostazioni"]'].map(s => document.querySelector(s)).filter(Boolean)
    const campo = document.querySelector('.talos-sidebar__actions input')
    menu?.chiudi()
    menu = apriMenuAzioni({ etichetta: 'TALOS', classe: 'evo-menu', posizionamento: { ancoraEl: tasto, fuoco: true },
      voci: [{ etichetta: t('modello.sidebar.searchChatTitles'), icona: 'i-search', azione: () => {
        campo?.parentNode.classList.add('evo-ricerca-chat')
        campo?.focus()
        campo?.addEventListener('blur', () => campo.parentNode.classList.remove('evo-ricerca-chat'), { once: true })
      } }, ...azioni.map(n => ({ etichetta: n.getAttribute('aria-label') || n.title, icona: n.querySelector('use')?.getAttribute('href')?.slice(1), azione: () => n.click() }))] })
  }, 'evo-logo')
  tasto.setAttribute('aria-haspopup','menu')
  aggiungi(brand, tasto)
  const chiudi = simbolo('x', t('app.shell.closeNavigation'), () => chiudiCassetto(), 'evo-chiudi-barra')
  aggiungi(brand, chiudi)
  const nuova = pulsante('', nuovaCreazione, 'evo-nuova-sessione')
  aggiungi(document.querySelector('.talos-sidebar__actions'), nuova)
  const officina = span('evo-officina')
  const impostazioni = span('evo-voce-impostazioni')
  aggiungi(document.querySelector('.talos-sidebar [data-vaia="officina"]'), officina)
  const piedeBarra = document.querySelector('.talos-sidebar__foot [data-vaia="impostazioni"]')
  aggiungi(piedeBarra, iconaCreazione('gear'))
  aggiungi(piedeBarra, impostazioni)
  for (const [k,i] of Object.entries({ home: 'home', modelli: 'cpu', capability: 'blocks', officina: 'wrench', automazioni: 'clock', doctor: 'steth' })) {
    const n = document.querySelector('.talos-sidebar [data-vaia="' + k + '"]')
    if (n) { const ic = iconaCreazione(i); n.prepend(ic); extra.push(ic) }
  }
  const media = globalThis.matchMedia?.('(max-width: 860px)')
  media?.addEventListener('change', ritraduci)
  vista.addEventListener('keydown', e => {
    if (!pagina && e.key === 'Escape' && !e.target.closest?.('dialog') && vista.querySelector('.evo-lato')) {
      e.stopPropagation()
      e.preventDefault()
      chiudiDettaglio()
    }
  })
  ricercaCampo.addEventListener('input', () => {
    ricerca = ricercaCampo.value
    chiuso = false
    void aggiornaGestione()
  })

  function errore(chiave, azione) {
    avviso.replaceChildren(span('', tr(chiave)), pulsante(t('evoluzione.manage.retry'), () => {
      avviso.replaceChildren()
      void azione()
    }, 'evo-sm evo-riprova'))
  }

  function collegaOrdine(...a) { return collegaOrdineDellaGestione(qui, ...a) }

  function modificaAspetto(...a) { return modificaAspettoDellaGestione(qui, ...a) }

  function mostraPagina(...a) { return mostraPaginaDellaGestione(qui, ...a) }

  function sospendi(...a) { return sospendiDellaGestione(qui, ...a) }
  function apriGestione(...a) { return apriGestioneDellaGestione(qui, ...a) }

  function scegliFiltro(k, pulisci = false) {
    filtro = k
    if (pulisci) ricercaCampo.value = ricerca = ''
    chiuso = false
    return aggiornaGestione()
  }
  function intestazione(...a) { return intestazioneDellaGestione(qui, ...a) }

  function riga(...a) { return rigaDellaGestione(qui, ...a) }

  function lista(...a) { return listaDellaGestione(qui, ...a) }

  function segna() {
    for (const r of risultati.querySelectorAll('.evo-riga')) {
      const selezionata = r.dataset.id === scelto
      r.classList.toggle('sel', selezionata)
      r.querySelector('.evo-apri').setAttribute('aria-pressed', String(selezionata))
    }
  }
  function rimuoviDettaglio() {
    vista.querySelector('.evo-foglio-icone')?.remove()
    vista.querySelector('.evo-lato')?.remove()
  }
  function chiudiDettaglio(...a) { return chiudiDettaglioDellaGestione(qui, ...a) }

  function aggiornaGestione(...a) { return aggiornaGestioneDellaGestione(qui, ...a) }

  function selezionaCreazione(...a) { return selezionaCreazioneDellaGestione(qui, ...a) }

  function comando(...a) { return comandoDellaGestione(qui, ...a) }

  function overflow(c) {
    const n = simbolo('dots', t('app.common.actionsFor', { nome: c.nome }), () => mostraMenu(c, n), 'evo-altro')
    n.setAttribute('aria-haspopup','menu')
    return n
  }
  function mostraMenu(...a) { return mostraMenuDellaGestione(qui, ...a) }

  function disegnaDettaglio(...a) { return disegnaDettaglioDellaGestione(qui, ...a) }

  function ritraduci(...a) { return ritraduciDellaGestione(qui, ...a) }
  ritraduci()

  function smontaGestione(...a) { return smontaGestioneDellaGestione(qui, ...a) }
  return { sospendi, apriGestione, mostraPagina, aggiornaGestione, selezionaCreazione, chiudiDettaglio, ritraduci, smontaGestione, collegaOrdine }
}
