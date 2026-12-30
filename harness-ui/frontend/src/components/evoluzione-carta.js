import { t, tn, elenco, linguaCorrenteDiT } from './lingua.js'
import { iconaCreazione, segnoCreazione } from './evoluzione-segno.js'
import { creaRitardoAttivazione } from './evoluzione-ritardo.js'

const tr = (chiave, parametri) => t('evoluzione.' + chiave, parametri)
const lingua = () => linguaCorrenteDiT() === 'it' ? 'it' : 'en'
const el = (tag, classe, ...figli) => {
  const n = document.createElement(tag)
  n.className = classe
  n.append(...figli)
  return n
}
const div = (classe, ...figli) => el('div', classe, ...figli)
const span = (classe, ...figli) => el('span', classe, ...figli)
function tasto(testo, classe, clic, icona) {
  const n = el('button', classe, testo)
  n.type = 'button'
  if (icona) n.prepend(iconaCreazione(icona))
  n.addEventListener('click', clic)
  return n
}

function origine({ creataIl }) {
  const data = new Date(creataIl ?? NaN)
  if (!Number.isFinite(data.getTime())) return t('evoluzione.fromChat')
  return t('evoluzione.card.originWhen', {
    data: data.toDateString() === new Date().toDateString() ? t('evoluzione.session.today') : data.toLocaleDateString(lingua()),
    ora: data.toLocaleTimeString(lingua(), { hour: '2-digit', minute: '2-digit', hour12: false }),
  })
}

function postiDellaCarta(dati) {
  const tipi = dati.posti.map(p => p.luogo?.startsWith('talos:') ? p.luogo.slice(6) : p.tipo)
  const voci = tipi.map(tipo => {
    const nome = { voce: 'card.oneEntry', barra: 'card.oneEntry', pagina: 'card.onePage', home: 'place.homeTile',
      messaggi: 'place.chatTile', chat: 'place.chatTile', compositore: 'composer',
      impostazioni: 'settings', 'barra-di-stato': 'status' }[tipo]
    if (tipo.startsWith('voce/')) return t('evoluzione.view', { nome: tipo.slice(5) })
    return tr(nome ?? 'unknownPlace')
  })
  const coppia = tipi.length === 2 && tipi.includes('pagina') && tipi.some(k => k === 'barra' || k === 'voce')
  const testo = coppia ? elenco([t('evoluzione.card.oneEntry'), t('evoluzione.card.onePage')]) : elenco(voci)
  return { testo, titolo: coppia ? t('evoluzione.card.pageEntry') : testo }
}

function differenze(dati) {
  const { aggiunte, rimosse, modificate } = dati.differenze
  const cambiamenti = [[aggiunte, 'added'], [rimosse, 'removed'], [modificate, 'changed']]
    .filter(([lista]) => lista.length)
    .map(([lista, chiave]) => t('evoluzione.card.' + chiave, { voci: elenco(lista) }))
  return [postiDellaCarta(dati).testo, ...cambiamenti].join(' · ')
}

function funzione(v) {
  const chiave = 'evoluzione.cap.' + v.capacita
  const nome = t(chiave, { dominio: v.dominio })
  if (v.capacita === 'chat.send') return v.testo ? t('evoluzione.sendText', { testo: v.testo }) : t('evoluzione.sendOnly')
  const dominio = v.dominio && !nome.includes(v.dominio) ? v.dominio : ''
  return [nome === chiave ? t('evoluzione.unavailable') : nome, v.server, v.attrezzo, dominio, v.cartella].filter(Boolean).join(' · ')
}
function letture(dati) {
  return elenco(dati.capacita.legge.map(v => {
    let fonte = funzione(v)
    const s = v.aggiornaOgni
    if (s) {
      const k = 'evoluzione.card.' + (s % 60 ? 'second' : 'minute')
      fonte = tn(k + 'One', k + 'Many', s % 60 ? s : s / 60, { fonte })
    }
    return t('evoluzione.card.readOnly', { fonte })
  })) || t('evoluzione.readsNothing')
}
function azioni(dati, foglioTelefono = false) {
  const azioni = []
  for (const v of dati.capacita.fa) {
    if (azioni.length) azioni.push(el('br', ''))
    azioni.push(funzione(v))
    if (v.conferma) {
      if (foglioTelefono) azioni.push('. ', t('evoluzione.card.confirmCheck'))
      else azioni.push(': ', el('b', '', t('evoluzione.card.confirm')))
    }
  }
  return azioni.length ? azioni : [t('evoluzione.doesNothing')]
}
function rete(dati) {
  const domini = elenco(dati.capacita.rete)
  return domini ? t('evoluzione.detail.network', { domini }) : t('evoluzione.detail.noNetwork')
}
function costo({ costruzione, uso, esempio }) {
  function token(valore, esempio = false) {
    if (!Number.isSafeInteger(valore) || valore < 0) return t('evoluzione.card.unknown')
    const k = 'evoluzione.card.' + (esempio ? 'example' : 'tokens')
    return tn(k + 'One', k + 'Many', valore, { n: valore.toLocaleString(lingua()) })
  }
  return t('evoluzione.card.costDescription', { costruzione: token(costruzione, esempio), uso: token(uso) })
}
function esito({ controlli }, breve = false) {
  const n = controlli.esiti.filter(v => v.esito === 'ok').length
  const ok = n > 0 && n === controlli.superati && n === controlli.esiti.length
  return span('evo-pill ' + (ok ? 'ok' : 'warn'), tr(ok && !breve ? 'card.passed' : 'card.partial', { n }))
}

function riga(id, chiave, ...valore) {
  const n = div('', span('', tr(chiave)), el('p', '', ...valore))
  n.dataset.riga = id
  return n
}

export function creaCartaCorta() {
  return div('evo-dichiarazioni',
    riga('legge', 'card.permissions', t('evoluzione.card.unchanged')),
    riga('rete', 'network', t('evoluzione.card.sameNetwork')))
}

export function disegnaDichiarazioni(dati, { messaggio, controlli }) {
  if (dati.tipo === 'corta') return creaCartaCorta()
  const fonte = [origine(dati.origine)]
  if (messaggio && dati.origine.sessionId && dati.origine.messageId) {
    fonte.push(' · ', tasto(t('evoluzione.card.message'), 'evo-link', () => messaggio(dati.origine)))
  }
  const versione = dati.ritorno.versione
  return div('evo-dichiarazioni',
    riga('origine', 'card.origin', ...fonte),
    riga('aggiunge', 'adds', differenze(dati)),
    riga('legge', 'reads', letture(dati)),
    riga('fa', 'does', ...azioni(dati)),
    riga('mai', 'card.never', t('evoluzione.card.prohibited')),
    riga('rete', 'network', rete(dati)),
    riga('costo', 'card.cost', costo(dati.costo)),
    riga('controlli', 'card.checks', esito(dati), ' ', tasto(t('evoluzione.detail.checks'), 'evo-link', controlli)),
    riga('dove', 'card.compatibility', tr(dati.compatibilita.telefono ? 'card.paired' : 'card.pcOnly')),
    riga('avvisi', 'card.warnings', elenco(dati.avvisi) || t('evoluzione.card.none')),
    riga('ritorno', 'card.undo', versione ? t('evoluzione.card.back', { versione }) : t('evoluzione.card.disable')))
}

function foglio(titolo, corpo, chiudi) {
  const x = tasto('', 'evo-tb evo-gh evo-ico', chiudi, 'x')
  x.setAttribute('aria-label', t('chat.common.close'))
  const intestazione = el('h2', '', titolo)
  intestazione.tabIndex = -1
  intestazione.setAttribute('autofocus', '')
  const n = el('dialog', 'evo-foglio-carta', div('evo-bp', intestazione, x), corpo)
  n.setAttribute('aria-label', titolo)
  n.addEventListener('cancel', e => { e.preventDefault(); chiudi() })
  n.addEventListener('click', e => {
    if (e.target === n && e.clientY < n.getBoundingClientRect().top) chiudi()
  })
  return n
}

export function apriControlli(dati, radice, chiudi, tel = false) {
  const riepilogo = esito(dati, true)
  const titolo = t('evoluzione.card.checks')
  const sommario = el('summary', '', tel ? riepilogo : titolo)
  if (tel) sommario.setAttribute('aria-label', titolo + ' · ' + riepilogo.textContent)
  const dettagli = el('details', 'evo-prove', sommario)
  const elencoProve = el('dl', 'evo-dl')
  for (const { id, esito } of dati.controlli.esiti) {
    elencoProve.append(el('dt', '', t('evoluzione.card.check.' + id)), el('dd', '', t('evoluzione.card.check.' + esito)))
  }
  dettagli.append(elencoProve)
  const dl = el('dl', 'evo-dl evo-permessi', el('dt', '', t('evoluzione.detail.reads')), el('dd', '', letture(dati)),
    el('dt', '', t('evoluzione.detail.actions')), el('dd', '', ...azioni(dati, tel)), el('dt', '', t('evoluzione.network')), el('dd', '', rete(dati)))
  const tutti = dati.capacita.fa.length && dati.capacita.fa.every(v => v.conferma)
  const corpo = div('evo-corpo', tel ? dettagli : riepilogo, el('h3', 'evo-sopra', dati.nome, ' ', segnoCreazione(true)), dl,
    el('p', 'evo-sotto', tr(tutti ? 'card.checkHint' : 'card.checkOnly')))
  if (!tel) corpo.append(dettagli)
  const n = foglio(t('evoluzione.detail.checks'), corpo, chiudi)
  radice.append(n)
  n.showModal()
  return n
}

function anteprima(dati, contenuto, tel, avviso) {
  const versione = dati.versione
  const lettura = dati.datiReali === true && dati.capacita.legge.length > 0
  const testo = tr(tel ? 'preview.version' : lettura ? 'preview.real' : 'preview.pc', { versione })
  const striscia = div('evo-striscia', segnoCreazione(true), span('evo-nome', dati.nome), span('evo-piccolo', testo))
  return div('evo-cornice evo-prova', striscia, div('evo-dentro', contenuto, avviso))
}

function creaAnteprima(dati, frame, carta, tel, indietro) {
  const nome = el('h2', 'evo-tronca', dati.nome)
  const etichetta = span('evo-pill info', t('evoluzione.preview.label'))
  if (!tel) {
    return div('evo-anteprima evo-main',
      div('evo-bp', iconaCreazione(dati.icona), nome, etichetta, el('p', '', t('evoluzione.preview.explain'))),
      div('evo-corpo', frame))
  }
  const corpo = div('evo-corpo', div('evo-linea-prova', etichetta, el('p', 'evo-sotto', t('evoluzione.previewHint'))), frame, carta)
  const allaCarta = () => carta.getBoundingClientRect().top < corpo.getBoundingClientRect().top + 155
  function salto() { salta.textContent = tr(allaCarta() ? 'preview.jumpBack' : 'preview.jumpCard') }
  const salta = tasto(t('evoluzione.preview.jumpCard'), 'evo-tb evo-sm evo-salto', () => {
    corpo.scrollTop = allaCarta() ? 0 : corpo.scrollHeight
    salto()
  })
  corpo.addEventListener('scroll', salto)
  const torna = tasto(t('evoluzione.manage.back'), 'evo-tb evo-gh evo-indietro', indietro, 'left')
  return div('evo-anteprima evo-main', div('evo-bp', torna, nome, salta), corpo)
}

// Il chiamante verifica documento, proiezione e pending prima di montare la
// revisione. Ogni ridisegno revoca i callback legati alla carta precedente.
export function creaCartaAttiva({ dati, requestId, contenuto, remoto = false, pcStretto = false,
  corrente, rispondi, messaggio, indietro = () => {}, apriMenuAzioni, riprova }) {
  const nodo = div('evo-revisione')
  const media = globalThis.matchMedia?.('(max-width: 860px)')
  const corta = dati.tipo === 'corta'
  let tel, carta, ritardo, menu, controlli, messaggioErrore, avviso, spiegazione
  let avviata = false, smontata = false, occupata = false, incerta = false
  let si, no, altro, stato, corpo, riepilogo, permessi, finestraCorta

  function valida() {
    return !smontata && avviata && !occupata && carta.isConnected && (remoto || carta.dataset.requestId === requestId) &&
      corrente() === true
  }
  function spiega(dettaglio) {
    spiegazione = dettaglio
    const chiave = dettaglio.servizio ? (tel ? 'preview.restartPhone' : 'preview.restart')
      : dettaglio.testo ? 'preview.send' : 'preview.ask'
    avviso.textContent = tr(chiave, dettaglio)
  }
  function stacca() {
    ritardo?.smonta()
    ritardo = null
    menu?.chiudi()
    menu = null
    controlli?.close()
    controlli?.remove()
    controlli = null
    finestraCorta?.close()
    finestraCorta = null
  }
  function apriProve() {
    if (smontata || controlli) return
    ritardo?.azzera()
    controlli = apriControlli(dati, nodo, () => {
      controlli.close()
      controlli.remove()
      controlli = null
    }, tel)
  }
  function mostraMenu(e) {
    if (!apriMenuAzioni || occupata || smontata) return
    e.preventDefault()
    ritardo?.azzera()
    menu?.chiudi()
    const diContesto = e.type === 'contextmenu'
    const posizione = diContesto ? { x: e.clientX, y: e.clientY } : { ancoraEl: altro }
    const attuale = carta
    menu = apriMenuAzioni({ etichetta: dati.nome, classe: 'evo-menu',
      posizionamento: { ...posizione, focusElement: altro, fuoco: true },
      voci: [
        { etichetta: t('evoluzione.detail.checks'), icona: 'i-eye', azione: apriProve },
        { etichetta: t('evoluzione.detail.export'), icona: 'i-download', indisponibile: t('evoluzione.manage.unavailable') },
        ...remoto ? [] : [{ etichetta: t('evoluzione.card.discard'), icona: 'i-trash', pericoloso: true,
          azione: () => { if (carta === attuale) void invia('scarta') } }],
      ] })
  }
  function errore() {
    messaggioErrore.replaceChildren(t('evoluzione.card.uncertain'))
    if (riprova) messaggioErrore.append(' ', tasto(t('evoluzione.manage.retry'), 'evo-link', riprova))
  }
  async function invia(esito) {
    if (!valida() || (esito === 'attiva' && (!si || si.disabled || !ritardo?.pronto()))) return
    occupata = true
    ritardo?.smonta()
    no.disabled = altro.disabled = true
    try {
      // false è riservato al caso in cui il server abbia già riconfermato
      // la stessa richiesta pendente. Un errore di rete non equivale a false.
      const esitoConfermato = await rispondi(esito)
      if (!smontata && esitoConfermato === false) {
        occupata = false
        disegna()
        messaggioErrore.textContent = t('evoluzione.postFailed')
      }
    } catch {
      incerta = true
      if (!smontata) errore()
    }
  }

  function disegna() {
    if (smontata) return
    stacca()
    tel = media?.matches === true
    const foglioCorto = corta && tel
    nodo.classList.toggle('evo-revisione--corta', foglioCorto)
    const locale = !remoto && (!tel || pcStretto)
    const nome = tr(tel ? 'card.phoneTitle' : 'card.title', {
      nome: dati.nome, versione: dati.versione, posti: postiDellaCarta(dati).titolo,
    })
    // Solo la lettura remota può mostrare la richiesta al posto del documento.
    // Per ogni consenso locale resta visibile la versione verificata.
    const testo = dati.origine?.testo
    const richiesta = foglioCorto && remoto && typeof testo === 'string' && testo.trim()
    const etichetta = richiesta && dati.esempioRitocco === true ? 'card.shortExample' : corta ? 'card.short' : 'card.eyebrow'
    const soprattitolo = div('evo-eyebrow', tr(etichetta))
    const testa = foglioCorto ? soprattitolo : div('evo-carta__testa', soprattitolo, el('h3', '', nome))

    const righe = disegnaDichiarazioni(dati, { messaggio, controlli: apriProve })
    permessi = ['legge', 'fa', 'mai', 'rete'].map(k => righe.querySelector('[data-riga=' + k + ']')).filter(Boolean)
    corpo = div('evo-carta__corpo', righe)
    if (corta) corpo.append(el('p', 'evo-sotto evo-sopra', t('evoluzione.card.escalation')))
    const comandi = div('evo-carta__tasti')
    riepilogo = div('evo-piccolo evo-riepilogo', t('evoluzione.card.summary', { letture: dati.capacita.legge.length,
      azioni: dati.capacita.fa.length, destinazioni: dati.capacita.rete.length }))
    riepilogo.hidden = true
    const piede = div('evo-carta__piede', riepilogo, comandi)
    const attuale = carta = el('section', foglioCorto ? 'evo-carta-corta real-approval-card' : 'evo-carta real-approval-card', testa, corpo, piede)
    carta.setAttribute('aria-label', t('evoluzione.card.label'))
    if (!remoto) carta.dataset.requestId = requestId
    carta.dataset.tipo = dati.tipo
    carta.dataset.id = dati.id
    carta.dataset.versione = String(dati.versione)
    const manda = esito => () => {
      if (carta === attuale) void invia(esito)
    }
    si = null
    if (locale) {
      si = tasto(t('evoluzione.activate'), 'evo-tb evo-pri evo-carta__attiva', manda('attiva'))
      si.disabled = true
      si.append(span('evo-riemp'))
      comandi.append(si)
      stato = div('evo-piccolo evo-carta__messaggio', t('evoluzione.timer.wait'))
      stato.setAttribute('role', 'status')
      piede.append(stato)
    } else comandi.append(span('evo-stato-pc', iconaCreazione('pc'), t('evoluzione.manage.pc')), span('evo-spazio'))
    no = tasto(t('evoluzione.later'), 'evo-tb evo-carta__no' + (tel ? ' evo-sm' : ''), manda('non-ora'))
    altro = tasto('', 'evo-tb evo-gh evo-ico evo-altro evo-carta__altro', mostraMenu, 'dots')
    altro.setAttribute('aria-label', tr(tel ? 'card.phoneMore' : 'card.more', { nome: dati.nome }))
    altro.setAttribute('aria-haspopup', 'menu')
    no.disabled = altro.disabled = occupata
    comandi.append(no)
    if (locale) comandi.append(span('evo-spazio'))
    if (!foglioCorto) {
      comandi.append(altro)
      carta.addEventListener('contextmenu', mostraMenu)
    }
    messaggioErrore = div('evo-errore')
    messaggioErrore.setAttribute('role', 'alert')
    piede.append(messaggioErrore)
    if (incerta) errore()
    avviso = div('evo-avviso-prova')
    avviso.setAttribute('role', 'status')
    if (spiegazione) spiega(spiegazione)
    const frame = anteprima(dati, richiesta ? t('evoluzione.card.quotedRequest', { testo: richiesta }) : contenuto, tel, avviso)
    if (foglioCorto) {
      finestraCorta = foglio(t('evoluzione.card.change'), div('evo-corpo', frame, carta), indietro)
      nodo.replaceChildren(finestraCorta)
    } else {
      nodo.replaceChildren(creaAnteprima(dati, frame, carta, tel, indietro))
      if (!tel) nodo.append(carta)
    }
    if (avviata) arma()
  }
  function arma() {
    if (finestraCorta && !finestraCorta.open) finestraCorta.showModal()
    if (!si || occupata) return
    const scorrimento = tel ? nodo.querySelector('.evo-corpo') : corpo
    ritardo = creaRitardoAttivazione({
      carta, corpo: scorrimento, permessi, bottone: si, messaggio: stato, riepilogo,
      corrente: () => valida() && !controlli && !document.querySelector?.('.talos-menu-azioni.evo-menu'),
    })
  }
  function avvia() {
    if (avviata || smontata) return
    avviata = true
    media?.addEventListener?.('change', disegna)
    arma()
  }
  function smonta() {
    smontata = true
    media?.removeEventListener?.('change', disegna)
    stacca()
    nodo.remove()
  }
  disegna()
  return { nodo, get carta() { return carta }, avvia, smonta, ritraduci: disegna, occupata: () => occupata, spiega }
}
