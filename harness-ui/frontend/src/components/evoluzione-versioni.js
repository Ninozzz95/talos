import { t, tn, linguaCorrenteDiT } from './lingua.js'
import { iconaCreazione, segnoCreazione } from './evoluzione-segno.js'

const tr = (chiave, parametri) => t('evoluzione.' + chiave, parametri)
const percorso = c => '/api/v1/creazioni/' + encodeURIComponent(c.id) + '/gestione'
const identita = v => ({ versione: v.versione, impronta: v.impronta })
const target = (c, v = c) => ({ ...identita(v), revisione: c.revisione })
const ammissibile = v => v?.approvata && v.statoVersione !== 'IN_QUARANTENA' && (v.puoTornare || v.richiedeCarta)
const quando = v => v.attivataIl ? new Date(v.attivataIl).getTime() : NaN

// L'identificativo appartiene all'apertura effettiva. Un eventuale nuovo invio
// della stessa apertura deve mantenere l'identificativo originale.
export async function segnalaApertura(apiPost, c, esito = 'completa', aperturaId = crypto.randomUUID()) {
  return apiPost(percorso(c) + '/uso', { ...identita(c), aperturaId, esito })
}

function el(tag, classe, ...figli) {
  const n = document.createElement(tag)
  if (classe) n.className = classe
  n.append(...figli)
  return n
}
const div = (classe, ...figli) => el('div', classe, ...figli)
const span = (classe, ...figli) => el('span', classe, ...figli)
function pulsante(testo, azione, classe = 'evo-sm', icona) {
  const n = el('button', 'evo-tb ' + classe)
  n.type = 'button'
  if (icona) n.append(iconaCreazione(icona))
  if (testo) n.append(testo)
  if (azione) n.addEventListener('click', () => {
    if (n.isConnected && !n.closest('[hidden]')) azione(n)
  })
  else {
    n.setAttribute('aria-disabled', 'true')
    n.title = t('evoluzione.versions.pc')
    n.setAttribute('aria-description', n.title)
  }
  return n
}
function simbolo(icona, titolo, azione) {
  const n = pulsante('', azione, 'evo-gh evo-ico', icona)
  n.setAttribute('aria-label', titolo)
  n.title = titolo
  return n
}

function nota(c, v) {
  const d = new Date(v.creataIl)
  const data = Number.isFinite(d.getTime()) ? d.toDateString() === new Date().toDateString()
    ? t('evoluzione.used.todayShort', { ora: d.toLocaleTimeString(linguaCorrenteDiT(), { hour: '2-digit', minute: '2-digit' }) })
    : d.toLocaleDateString(linguaCorrenteDiT(), { day: 'numeric', month: 'short' }) : ''
  const descrizione = v.descrizione !== c.nome && v.descrizione || (v.versione === 1 ? t('evoluzione.detail.firstVersion') : '')
  return [data, descrizione].filter(Boolean).join(' · ')
}
function trascorso(v) {
  // La versione conserva la sua età anche dopo «Rimetti». La cronologia
  // continua invece a usare attivataIl per indicare un ritorno appena fatto.
  const inizio = v.primaAttivataIl ?? v.attivataIl
  const minuti = Math.floor((Date.now() - Date.parse(inizio)) / 60000)
  if (!Number.isFinite(minuti)) return ''
  return minuti <= 0 ? t('evoluzione.versions.now') : minuti < 60
    ? tn('evoluzione.versions.minuteOne', 'evoluzione.versions.minuteMany', minuti)
    : t('evoluzione.versions.since', { data: new Date(inizio).toLocaleString(linguaCorrenteDiT(), { dateStyle: 'short', timeStyle: 'short' }) })
}

function mostraRecuperoDelleVersioni(qui, c) {
  if (!c?.recupero) return null
  const { da, a, motivo, puoRiprovare } = c.recupero
  const guasta = c.versioni?.find(v => v.versione === da)
  const interrotta = motivo === 'errori-del-disegnatore'
  const testo = tr(!a ? 'recovery.noFallback' : !interrotta ? 'recovery.integrity'
    : qui.stretto() ? 'recovery.reasonPhone' : 'recovery.reason', { da, a })
  const titolo = el('b', '', c.nome)
  const dettagli = div('evo-piccolo evo-recupero-info', tr(a && interrotta ? 'recovery.story' : 'recovery.history', { da, a }))
  dettagli.hidden = true
  const apri = pulsante(t('evoluzione.recovery.details'), n => {
    if (qui.stretto()) {
      const titolo = t('evoluzione.recovery.sheet', { nome:c.nome, da })
      const chiudi = () => {
        foglio.close()
        foglio.remove()
        n.setAttribute('aria-expanded', 'false')
        if (n.isConnected) n.focus({ preventScroll:true })
      }
      const foglio = el('dialog','evo-foglio-versioni',
        div('evo-bp',el('h2','',titolo),simbolo('x',t('chat.common.close'),chiudi)),
        div('evo-corpo',el('p','',dettagli.textContent)))
      foglio.setAttribute('aria-label',titolo)
      foglio.setAttribute('aria-modal', 'true')
      foglio.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); chiudi() }
      })
      foglio.addEventListener('cancel', e => { e.preventDefault(); chiudi() })
      foglio.addEventListener('click', e => {
        if (e.target === foglio && e.clientY < foglio.getBoundingClientRect().top) chiudi()
      })
      const radice = scheda.closest('.evo-versioni-vista') ?? scheda.closest('.evo-lato') ?? scheda
      radice.append(foglio)
      foglio.showModal()
      n.setAttribute('aria-expanded', 'true')
      return
    }
    dettagli.hidden = !dettagli.hidden
    n.setAttribute('aria-expanded', String(!dettagli.hidden))
  })
  apri.setAttribute('aria-expanded', 'false')
  const azioni = div('evo-recupero-azioni', apri)
  if (puoRiprovare && guasta) azioni.append(pulsante(t('evoluzione.recovery.retry', { da }), qui.soloPc() ? null : () => qui.riprova(c, guasta)))
  if (qui.ripara && c.richiesta?.sessionId) azioni.append(pulsante(t('evoluzione.recovery.repair'), () =>
    qui.operazione(c, () => qui.ripara(c, t('evoluzione.recovery.request', { nome: c.nome, da }))), 'evo-gh evo-sm'))
  const scheda = div('evo-card evo-recupero')
  scheda.dataset.id = c.id
  if (qui.stretto()) {
    scheda.append(div('evo-titolo', iconaCreazione(c.icona), titolo, segnoCreazione(true),
      span('evo-pill warn', a ? 'v' + a : t('evoluzione.state.broken'))), el('p', '', testo), azioni, dettagli)
  } else {
    scheda.append(iconaCreazione(c.icona), div('evo-recupero-testo', titolo, ' ', segnoCreazione(true),
      el('br'), span('evo-piccolo', testo), azioni, dettagli))
  }
  return scheda
}

function montaLeVersioni(qui, { vista, c, corpo, recuperi = [], sottotitolo = '', pannello: apri = true, notifica = true, anteprima, messaggio }) {
  qui.smonta()
  qui.pagina = { vista, c, corpo, recuperi, sottotitolo, notifica, anteprima, messaggio }
  vista.classList.add('evo-gestione', 'evo-versioni-vista')
  vista.dataset.creazione = c.id
  vista.dataset.impronta = c.impronta
  const { telaio, avviso, conferma } = qui.cornice(qui.pagina)
  vista.classList.toggle('evo-revisione', conferma)
  const contenuto = div('evo-corpo', telaio)
  const principale = div('evo-main', qui.intestazione(c, sottotitolo, conferma), contenuto)
  const cap = c.capacita
  const semplice = qui.stretto() && c.versioni.length === 1 && !conferma && messaggio &&
      cap?.legge?.length === 0 && cap.rete?.length === 0 && cap.fa?.length === 1 && cap.fa[0].capacita === 'chat.send'
  vista.classList.toggle('evo-pagina-semplice', !!semplice)
  if (semplice) {
    principale.querySelector('.evo-bp')?.replaceWith(div('evo-bp',
      simbolo('menu', t('evoluzione.manage.menu'), () => qui.apriCassetto()),
      el('h2','',c.nome), span('evo-pill ok', t('evoluzione.state.on'))))
    telaio.querySelector('.evo-striscia .evo-ico')?.remove()
    const bottone = corpo.querySelector('.evo-pulsante')
    if (bottone && !bottone.querySelector('svg')) {
      bottone.classList.add('evo-tb','evo-sopra')
      bottone.prepend(iconaCreazione('chat'))
    }
    const esito = div('evo-conversazione-esito')
    esito.setAttribute('role','status')
    contenuto.append(esito, div('evo-eyebrow', t('evoluzione.detail.permissions')),
      el('dl','evo-dl',el('dt','',t('evoluzione.detail.reads')),el('dd','',t('evoluzione.surface.nothing')),
        el('dt','',t('evoluzione.detail.actions')),el('dd','',t('evoluzione.surface.send',{testo:messaggio})),
        el('dt','',t('evoluzione.network')),el('dd','',t('evoluzione.detail.noNetwork'))))
  }
  if (avviso) {
    if (qui.stretto()) contenuto.prepend(avviso)
    else principale.append(avviso)
  }
  const schede = recuperi.map(qui.mostraRecupero).filter(Boolean)
  if (schede.length) contenuto.append(div('evo-eyebrow', t('evoluzione.recovery.title')), ...schede)
  vista.replaceChildren(principale, qui.avvertimento())
  if (qui.chiudiVista && !semplice && !(conferma && qui.stretto())) {
    vista.append(pulsante(t('chat.common.close'), qui.chiudiVista, 'evo-sm evo-chiudi-pagina'))
  }
  vista.addEventListener('keydown', qui.tastiera)
  qui.media?.addEventListener('change', qui.ritraduci)
  if (apri && !conferma && !qui.stretto()) qui.apriVersioni(null, false)
}

function corniceDelleVersioni(qui, { c, corpo, sottotitolo, notifica, anteprima }) {
  const tel = qui.stretto()
  const attiva = c.versioni.find(v => v.versione === c.versione)
  const prec = c.versioni.find(v => v.versione === c.ritornoDisponibile)
  const tornata = prec && prec.versione > c.versione
  const prima = c.ritornoDisponibile == null && !c.recupero && !c.versioni.some(v => v.versione !== c.versione && v.attivataIl)
  const conferma = prima && notifica && anteprima?.id === c.id && anteprima.versione === c.versione && anteprima.impronta === c.impronta
  const prova = conferma && !tel
  const azione = qui.soloPc() ? null : () => qui.tornaAVersione(c, prec)
  const rimetti = t('evoluzione.versions.putBack', { versione: prec?.versione })
  const undo = t('evoluzione.versions.undo')
  const descrizione = t('evoluzione.versions.number', { versione: c.versione })
  const durata = tornata ? t('evoluzione.versions.back') : prima ? '' : trascorso(attiva)
  const lettura = anteprima?.datiReali === true &&
    (anteprima.capacita === undefined || anteprima.capacita?.legge?.length > 0)
  const stato = prova ? tr(lettura ? 'preview.real' : 'preview.pc', { versione: c.versione })
    : (tel ? '' : '· ') + [descrizione, durata].filter(Boolean).join(' · ')
  const striscia = div('evo-striscia', segnoCreazione(true), span('evo-nome', c.nome),
    span('evo-piccolo', stato))
  if (ammissibile(prec)) striscia.append(pulsante(tornata ? rimetti : undo, azione, 'evo-sm', tel || !tornata ? 'back' : null))
  if (!conferma) striscia.append(simbolo('dots', tr(tel ? 'versions.others' : 'versions.more'), qui.apriVersioni))
  const dentro = div('evo-dentro')
  if (tel && !conferma && sottotitolo) dentro.append(div('evo-eyebrow', sottotitolo[0].toLocaleUpperCase(linguaCorrenteDiT()) + sottotitolo.slice(1)))
  dentro.append(corpo)
  if (prova) {
    const esito = div('evo-avviso-prova')
    esito.setAttribute('role', 'status')
    dentro.append(esito)
  }
  const telaio = div(prova ? 'evo-cornice evo-prova' : 'evo-cornice', striscia, dentro)
  let avviso
  if (notifica && (prima || ammissibile(prec))) {
    const variazioni = Array.isArray(attiva.variazioni) ? attiva.variazioni.join(', ') : ''
    const parametri = { nome: c.nome, versione: c.versione, da: prec?.versione, variazioni }
    const testo = tr(prima ? 'active' : tornata ? 'versions.retained' : variazioni ? 'versions.changed' : 'versions.updated', parametri)
    const bottone = pulsante(tornata ? t('evoluzione.versions.redo') : undo, azione, 'evo-sm', tel || !tornata ? 'back' : null)
    avviso = div('evo-toast', span('', testo), bottone)
    avviso.setAttribute('role', 'status')
  }
  return { telaio, avviso, conferma }
}

function apriVersioniDellaUi(qui, da, fuoco = true) {
  if (!qui.pagina) return
  if (qui.pannello) {
    qui.pannello.querySelector('.evo-ico').focus()
    return
  }
  const { c, vista } = qui.pagina
  const tel = qui.stretto()
  qui.origine = da ?? vista.querySelector('.evo-striscia .evo-ico')
  qui.origine?.setAttribute('aria-expanded', 'true')
  qui.pannello = el(tel ? 'dialog' : 'aside', tel ? 'evo-foglio-versioni' : 'evo-lato evo-versioni')
  qui.pannello.setAttribute('aria-label', t('evoluzione.versions.label', { nome: c.nome }))
  const titolo = el(tel ? 'h2' : 'h3', '', t('evoluzione.versions.title', { nome: c.nome }))
  const chiudi = simbolo('x', t('chat.common.close'), () => qui.chiudiPannello())
  const testa = tel ? div('evo-bp', titolo, chiudi)
    : div('evo-lato-testa', iconaCreazione(c.icona), titolo, span('evo-spazio'), chiudi)
  const spiegazione = div('evo-libero', iconaCreazione('back'), div('', el('b', '', t('evoluzione.versions.keep')),
    ' ', tr(tel ? 'versions.explanationPhone' : 'versions.explanation')))
  const elenco = div(tel ? 'evo-corpo' : 'evo-lato-corpo', qui.storia(c), spiegazione,
    div('evo-eyebrow', t('evoluzione.versions.goodTitle')), el('p', tel ? 'evo-sotto' : 'evo-piccolo', t('evoluzione.versions.goodHint')))
  if (qui.soloPc()) elenco.prepend(div('evo-stato-pc', iconaCreazione('pc'), t('evoluzione.versions.pc')))
  qui.pannello.append(testa, elenco)
  vista.append(qui.pannello)
  if (tel) {
    qui.pannello.append(qui.avvertimento())
    qui.pannello.setAttribute('aria-modal', 'true')
    qui.pannello.addEventListener('cancel', e => { e.preventDefault(); qui.chiudiPannello() })
    qui.pannello.addEventListener('click', e => {
      if (e.target === qui.pannello && e.clientY < qui.pannello.getBoundingClientRect().top) qui.chiudiPannello()
    })
    qui.pannello.showModal()
  }
  if (fuoco) chiudi.focus({ preventScroll: true })
}

function storiaDelleVersioni(qui, c) {
  const righe = div('evo-ver')
  const ordine = [...c.versioni].sort((a, b) => Number(b.versione === c.versione) - Number(a.versione === c.versione) || b.versione - a.versione)
  for (const v of ordine) {
    const attiva = v.versione === c.versione
    const r = div('evo-v' + (attiva ? ' on' : ''), el('b', '', 'v' + v.versione))
    r.dataset.versione = String(v.versione)
    if (attiva) {
      const prova = t('evoluzione.versions.activeTrial', { n: c.apertureRiuscite, totale: c.sogliaBuona })
      r.append(v.buona ? span('evo-pill ok', t('evoluzione.detail.good')) : span('evo-pill att', prova))
    } else if (v.statoVersione === 'IN_QUARANTENA') r.append(span('evo-pill warn', t('evoluzione.state.broken')))
    else if (v.buona) r.append(span('evo-pill ok', t('evoluzione.versions.good')))
    const tornata = attiva && c.ritornoDisponibile > c.versione && Date.now() - quando(v) < 60000
    r.append(span('evo-q', tornata ? t('evoluzione.versions.again') : nota(c, v)))
    if (!attiva && ammissibile(v)) {
      const titolo = tr(v.versione > c.versione ? 'versions.restoreThis' : 'detail.restoreVersion')
      const bottone = pulsante(titolo, qui.soloPc() ? null : () => qui.tornaAVersione(c, v))
      bottone.setAttribute('aria-label', t('evoluzione.versions.choose', { versione: v.versione }))
      if (v.richiedeCarta && !qui.soloPc()) bottone.title = t('evoluzione.versions.review')
      r.append(bottone)
    }
    righe.append(r)
  }
  return righe
}

export function creaVersioniUi({ apiGet, apiPost, apriPerRipresa, sessione, aggiornaBarra,
  riapri, apriCassetto, chiudiVista, ripara, soloPc = () => false }) {
  const qui = {
    get stretto() { return stretto }, get soloPc() { return soloPc }, set soloPc(v) { soloPc = v }, get riprova() { return riprova },
    get ripara() { return ripara }, set ripara(v) { ripara = v }, get operazione() { return operazione }, get smonta() { return smonta },
    get pagina() { return pagina }, set pagina(v) { pagina = v }, get cornice() { return cornice }, get intestazione() { return intestazione },
    get apriCassetto() { return apriCassetto }, set apriCassetto(v) { apriCassetto = v }, get mostraRecupero() { return mostraRecupero },
    get avvertimento() { return avvertimento }, get chiudiVista() { return chiudiVista }, set chiudiVista(v) { chiudiVista = v },
    get tastiera() { return tastiera }, get media() { return media }, get ritraduci() { return ritraduci }, get apriVersioni() { return apriVersioni },
    get tornaAVersione() { return tornaAVersione }, get pannello() { return pannello }, set pannello(v) { pannello = v },
    get origine() { return origine }, set origine(v) { origine = v }, get chiudiPannello() { return chiudiPannello }, get storia() { return storia } }
  const media = globalThis.matchMedia?.('(max-width: 860px)')
  const stretto = () => media?.matches === true
  const occupate = new Set()
  let pagina = null, pannello = null, origine = null, generazione = 0

  function errore(e, c) {
    const contenitore = pannello?.open ? pannello : pagina?.vista?.isConnected && !pagina.vista.closest('[hidden]')
      ? pagina.vista : document.querySelector?.('#schermoCreazione')
    const avviso = contenitore?.querySelector('.evo-avvertimento')
    if (!avviso) return
    const messaggio = e?.code === 'CREAZIONE_VECCHIA' ? 'versions.old' : e?.status === 403 ? 'versions.pc' : e?.status === 409 || e?.code === 'VERSIONE_CAMBIATA'
      ? 'manage.changed' : 'manage.failed'
    avviso.replaceChildren(span('', tr(messaggio)), pulsante(t('evoluzione.manage.retry'), async () => {
      try {
        const ora = generazione
        const { creazione } = await apiGet(percorso(c))
        if (creazione?.id !== c.id || ora !== generazione) return
        await riapri(creazione, { pannello: !!pannello, notifica: false })
        avviso.replaceChildren()
      } catch {
        const testo = avviso.querySelector('span')
        if (testo) testo.textContent = t('evoluzione.manage.loadFailed')
      }
    }))
  }

  async function operazione(c, esegui) {
    if (occupate.has(c.id)) return
    const ora = generazione
    occupate.add(c.id)
    try { await esegui(() => ora === generazione) }
    catch (e) { if (ora === generazione) errore(e, c) }
    finally { occupate.delete(c.id) }
  }

  async function preparaChat(c, valida) {
    const id = c.richiesta?.sessionId
    if (!id) throw new Error('sessionId')
    // Solo il foglio modale renderebbe inerte la chat. Il pannello desktop
    // deve conservare la versione attiva mentre si attende il consenso.
    if (pannello?.open) chiudiPannello(false)
    return await apriPerRipresa(id) && valida() && sessione() === id && !soloPc()
  }

  function tornaAVersione(c, destinazione) {
    if (soloPc() || c.statoVisibile !== 'ACCESA') return
    const v = destinazione && c.versioni.find(r => r.versione === destinazione.versione && r.impronta === destinazione.impronta)
    if (destinazione ? !ammissibile(v) || v.versione === c.versione : c.ritornoDisponibile != null) return
    return operazione(c, async valida => {
      if (v?.richiedeCarta && !await preparaChat(c, valida)) return
      const esito = v ? await apiPost(percorso(c) + '/torna', { ...target(c), destinazione: identita(v) })
        : await apiPost(percorso(c) + '/annulla-attivazione', target(c))
      if (!valida()) return
      if (esito?.richiedeCarta && v && esito.id === c.id && esito.versione === v.versione) return
      const nuova = esito?.creazione
      if (nuova?.id !== c.id || esito.da !== c.versione || esito.a !== (v?.versione ?? null) ||
        (v && (nuova.versione !== v.versione || nuova.impronta !== v.impronta))) throw new Error('VERSIONE_CAMBIATA')
      const aperto = (!pagina || !!pannello) && !stretto()
      await aggiornaBarra()
      if (valida()) await riapri(nuova, { pannello: aperto, notifica: true })
    })
  }

  function riprova(c, guasta) {
    if (!c.recupero?.puoRiprovare || !guasta || soloPc()) return
    return operazione(c, async valida => {
      const prova = await apiPost(percorso(c) + '/riprova', { ...target(c), guasta: identita(guasta) })
      if (!valida()) return
      if (prova?.id !== c.id || prova.origine !== guasta.versione || c.versioni.some(v => v.versione === prova.versioneProssima)) {
        throw new Error('riprova')
      }
      const { creazione } = await apiGet(percorso(c))
      if (!valida()) return
      const v = creazione?.versioni?.find(r => r.versione === prova.versioneProssima)
      if (creazione?.id !== c.id || !v?.impronta || creazione.inAttesa !== v.versione || !creazione.puoRiprendere ||
        v.statoVersione === 'IN_QUARANTENA' || (c.statoVisibile === 'ACCESA' && creazione.impronta !== c.impronta)) {
        throw new Error('riprova')
      }
      if (!await preparaChat(creazione, valida)) return
      const esito = await apiPost(percorso(c) + '/riprendi', target(creazione, v))
      if (esito?.id !== c.id || esito.versione !== v.versione) throw new Error('riprendi')
    })
  }

  function mostraRecupero(...a) { return mostraRecuperoDelleVersioni(qui, ...a) }

  function storia(...a) { return storiaDelleVersioni(qui, ...a) }
  function chiudiPannello(fuoco = true) {
    if (!pannello) return
    if (pannello.open) pannello.close()
    pannello.remove()
    pannello = null
    if (fuoco && origine?.isConnected) origine.focus({ preventScroll: true })
    origine?.setAttribute('aria-expanded', 'false')
    origine = null
  }

  function avvertimento() {
    const n = div('evo-avvertimento')
    n.setAttribute('role', 'alert')
    return n
  }

  function apriVersioni(...a) { return apriVersioniDellaUi(qui, ...a) }

  function intestazione(c, sottotitolo, conferma) {
    const titolo = el('h2', '', c.nome)
    if (conferma) {
      if (stretto()) return div('evo-bp',
        pulsante(t('evoluzione.manage.back'), chiudiVista, 'evo-gh evo-indietro', 'left'),
        titolo, span('evo-pill ok', t('evoluzione.state.on')))
      return div('evo-bp', iconaCreazione(c.icona), titolo, span('evo-pill info', t('evoluzione.preview.label')),
        el('p', '', t('evoluzione.preview.explain')))
    }
    if (stretto()) return div('evo-bp', simbolo('menu', t('evoluzione.manage.menu'), () => apriCassetto()),
      titolo, pulsante(t('evoluzione.detail.versions'), apriVersioni))
    const testa = div('evo-bp', iconaCreazione(c.icona), titolo)
    if (sottotitolo) testa.append(el('p', '', sottotitolo))
    return testa
  }

  function cornice(...a) { return corniceDelleVersioni(qui, ...a) }

  function tastiera(e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    e.preventDefault()
    e.stopPropagation()
    if (pannello) chiudiPannello()
    else chiudiVista?.()
  }
  function monta(...a) { return montaLeVersioni(qui, ...a) }

  function ritraduci() {
    if (!pagina) return
    const aperto = !!pannello
    const foglio = pannello?.open
    const scroll = pagina.vista.querySelector('.evo-corpo').scrollTop
    monta({ ...pagina, pannello: aperto })
    pagina.vista.querySelector('.evo-corpo').scrollTop = scroll
    if (foglio && stretto()) apriVersioni(pagina.vista.querySelector('.evo-bp .evo-sm'))
  }

  function smonta() {
    ++generazione
    chiudiPannello(false)
    media?.removeEventListener('change', ritraduci)
    pagina?.vista.removeEventListener('keydown', tastiera)
    pagina?.vista.replaceChildren()
    pagina = null
  }
  function aggiornaUso(c) {
    if (pagina?.c.id !== c.id || pagina.c.impronta !== c.impronta) return
    // Anche i pulsanti già montati devono inviare la revisione dopo la promozione.
    Object.assign(pagina.c, c)
    const riga = pannello?.querySelector('.evo-v.on .evo-pill')
    if (riga) {
      const v = c.versioni.find(v => v.versione === c.versione)
      riga.className = 'evo-pill ' + (v.buona ? 'ok' : 'att')
      riga.textContent = v.buona ? t('evoluzione.detail.good') : t('evoluzione.versions.activeTrial', { n: c.apertureRiuscite, totale: c.sogliaBuona })
    }
  }
  return { monta, apriVersioni, tornaAVersione, mostraRecupero, ritraduci, smonta, aggiornaUso }
}
