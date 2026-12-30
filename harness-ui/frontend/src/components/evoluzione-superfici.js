import { t, linguaCorrenteDiT } from './lingua.js'
import { iconaCreazione, segnoCreazione } from './evoluzione-segno.js'

const nomeValido = nome => typeof nome === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(nome) &&
  !['__proto__', 'prototype', 'constructor'].includes(nome)
const intero = n => Number.isSafeInteger(n) && n > 0
const testo = s => typeof s === 'string' && s.trim().length > 0

// Il server verifica le impronte. Qui si vincola il documento alla creazione e
// alla superficie richieste, senza cercare una pagina diversa in caso d'errore.
function documentoDi(c, nome) {
  if (c.statoVisibile !== 'ACCESA' || !nomeValido(nome)) return null
  const doc = c.superfici && Object.hasOwn(c.superfici, nome) ? c.superfici[nome]
    : nome === 'principale' ? c.documento : null
  const s = doc?.createSurface
  if (!Array.isArray(s?.components) || !s.components.some(n => n?.id === 'root') ||
      !s.components.every(n => testo(n?.id) && testo(n?.component)) ||
      new Set(s.components.map(n => n.id)).size !== s.components.length) return null
  if (s.surfaceId === undefined && nome === 'principale') return doc
  if (typeof s.surfaceId !== 'string') return null
  const [id, superficie, versione, posto, istanza, ...resto] = s.surfaceId.split('.')
  return id === c.id && superficie === nome && versione === String(c.versione) &&
    /^[a-z][a-z0-9-]{0,40}$/u.test(posto) && /^[1-9]\d*$/u.test(istanza) && !resto.length ? doc : null
}

export function risolviPosti(c) {
  if (!/^crz_[0-9A-Za-z]{6,40}$/u.test(c?.id) || !intero(c.versione) ||
      !['ACCESA','SPENTA','GUASTA'].includes(c.statoVisibile)) return []
  const posti = c.postiEffettivi ?? c.posti
  if (!Array.isArray(posti)) return []
  return posti.filter(p => testo(p?.tipo)).map(p => {
    const nome = p.tipo === 'voce' && p.apre !== undefined ? p.apre?.superficie
      : p.superficie === undefined ? 'principale' : p.superficie
    return { ...p, superficie: nome, documento: documentoDi(c, nome) }
  })
}

function el(tag, classe, ...figli) {
  const n = document.createElement(tag)
  if (classe) n.className = 'evo-riquadro-' + classe
  n.append(...figli)
  return n
}
const div = (classe, ...figli) => el('div', classe, ...figli)
const span = (classe, ...figli) => el('span', classe, ...figli)
const nota = (...figli) => span('sotto', ...figli)
const ic = iconaCreazione

function svg(tag, attributi) {
  const nodo = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k,v] of Object.entries(attributi)) nodo.setAttribute(k, String(v))
  return nodo
}

function spese(r, pagina) {
  const lingua = linguaCorrenteDiT()
  const euro = new Intl.NumberFormat(lingua === 'qps' ? 'en' : lingua, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const breve = new Intl.NumberFormat(lingua === 'qps' ? 'en' : lingua, { maximumFractionDigits: 2 })
  const totale = r.voci.reduce((t, [,n]) => t + n, 0)
  if (!Number.isFinite(totale)) return null
  const anello = svg('svg', { viewBox: '0 0 140 140', 'aria-hidden': true, fill: 'none', 'stroke-width': 12 })
  const archi = svg('g', { transform: 'rotate(-89 70 70)' })
  anello.append(archi)
  const legenda = div('legenda')
  const colori = ['accent', 'info', 'success', 'warning', 'danger']
  let offset = 0
  for (const [i,[voce,n]] of r.voci.entries()) {
    const colore = 'var(--talos-' + colori[i % colori.length] + ')'
    const parte = totale ? n / totale * 100 : 0
    const tratto = Math.max(0, parte - 0.8)
    if (tratto) archi.append(svg('circle', { cx: 70, cy: 70, r: 61, pathLength: 100, stroke: colore,
      'stroke-dasharray': tratto + ' ' + (100 - tratto), 'stroke-dashoffset': -offset }))
    offset += parte
    const punto = span('punto')
    punto.style.background = colore
    legenda.append(div('', punto, voce, el('b', '', euro.format(n) + ' €')))
  }
  const centro = div('', nota(t('evoluzione.surface.total')), el('strong','', breve.format(totale) + ' €'))
  const fondo = div('fondo', nota(ic('clock'), r.aggiornato))
  if (pagina) fondo.append(pagina)
  return [div('periodo', el('h3', '', r.titolo), nota(r.periodo)),
    div('riepilogo', div('ciambella', anello, centro), legenda), fondo]
}

function lettura(r) {
  const sintesi = el('dl', 'sintesi')
  for (const [nome, valore] of r.voci) sintesi.append(el('dt', '', nome), el('dd', '', valore))
  return [div('documento', div('copertina', ic('book-marked')), div('', el('h3','',r.titolo), nota(r.periodo))),
    sintesi, div('fondo', nota(ic('file'), r.fonte), nota(ic('eye'), t('evoluzione.surface.readOnly')))]
}

function contenuto(posto, disegnaComponenti, pagina) {
  const s = posto.documento?.createSurface
  if (!s) return null
  const r = s.dataModel?.riquadro
  if (r === undefined || posto.tipo === 'pagina') {
    // Solo la pagina aperta attraverso la navigazione può invocare un'azione.
    if (!disegnaComponenti) return null
    const nodo = disegnaComponenti(s.components, { dataModel: structuredClone(s.dataModel ?? {}) })
    return nodo ? [nodo] : null
  }
  if (!testo(r?.titolo) || !testo(r.periodo) || !Array.isArray(r.voci) ||
      !r.voci.every(v => Array.isArray(v) && v.length === 2 && testo(v[0]))) return null
  if (r.tipo === 'spese' && testo(r.aggiornato) && r.voci.every(([,n]) => Number.isFinite(n) && n >= 0))
    return spese(r, posto.tipo === 'home' ? pagina : null)
  if (r.tipo === 'lettura' && testo(r.fonte) && r.voci.every(([,s]) => testo(s))) return lettura(r)
  return null
}

function statoDi(c) {
  if (c.statoVisibile === 'GUASTA') return ['bloccata', t('evoluzione.surface.blocked')]
  if (c.statoVisibile === 'SPENTA') return ['spenta', t('evoluzione.state.off')]
  if (c.ultimaBuona !== c.versione && c.apertureRiuscite < c.sogliaBuona)
    return ['prova', t('evoluzione.surface.trial', { n: c.apertureRiuscite, totale: c.sogliaBuona })]
  return ['attiva', t('evoluzione.surface.active')]
}

function ferma(c, telefono, dettagli) {
  const guasta = c.statoVisibile === 'GUASTA'
  const errori = guasta && c.recupero?.motivo === 'errori-del-disegnatore' &&
    c.recupero.da === c.versione && c.recupero.a == null
  const titolo = guasta ? (errori ? t('evoluzione.surface.failureTitle') : t('evoluzione.surface.blocked'))
    : t('evoluzione.surface.offTitle')
  const frase = guasta ? (errori ? t('evoluzione.surface.failureHint', { versione: c.versione }) : t('evoluzione.surface.unavailable'))
    : telefono ? t('evoluzione.surface.offPhone') : t('evoluzione.surface.offHint')
  const azione = dettagli(guasta ? t('evoluzione.surface.viewProblem') : t('evoluzione.surface.viewDetails'))
  return div('ferma', span('quadro', ic(guasta ? 'alert' : 'pausa')),
    div('', el('h3', '', titolo), el('p', '', frase), azione))
}

function indisponibile() {
  const messaggio = el('p', 'errore', t('evoluzione.surface.unavailable'))
  messaggio.setAttribute('role','status')
  return messaggio
}

export function creaOspiteSuperfici({ disegnaComponenti, apriDettagli, apriPagina: naviga,
  telefono = () => globalThis.matchMedia?.('(max-width:740px)').matches } = {}) {
  const montate = new Map()

  function smontaSuperficie(nodo) {
    if (nodo === undefined) {
      for (const n of montate.keys()) smontaSuperficie(n)
      return
    }
    const voce = montate.get(nodo)
    if (!voce) return
    montate.delete(nodo)
    voce.osservatore?.disconnect()
    nodo.remove()
  }

  function apriPagina(c, posto) {
    if (posto?.documento && c.statoVisibile === 'ACCESA') return naviga?.(c, posto)
  }

  function montaSuperficie(c, destinazione, contenitore, { istanza = 1, sessionId, messageId } = {}) {
    if (!contenitore?.append || !intero(istanza) || !['home','chat','pagina'].includes(destinazione?.tipo)) return null
    const posti = risolviPosti(c)
    const posto = posti.find(p => p.tipo === destinazione.tipo && p.superficie === (destinazione.superficie ?? 'principale'))
    if (!posto) return null
    const tipo = posto.tipo
    if (tipo === 'chat' && (!testo(sessionId) || !testo(messageId) ||
        c.richiesta?.sessionId !== sessionId || c.richiesta?.messageId !== messageId)) return null

    const surfaceId = [c.id, posto.superficie, c.versione, tipo, istanza].join('.')
    for (const [n, voce] of montate) {
      if (voce.id !== c.id) continue
      if (voce.versione !== c.versione || voce.stato !== c.statoVisibile || n.dataset.surfaceId === surfaceId)
        smontaSuperficie(n)
    }
    const [stato, etichetta] = statoDi(c)
    const nome = c.nome || c.titolo || t('evoluzione.creation')
    const n = document.createElement('article')
    n.className = 'evo-riquadro'
    Object.assign(n.dataset, { posto: tipo, stato, surfaceId })
    n.setAttribute('aria-label', nome + ' · ' + etichetta)
    const dentro = div('dentro')
    function pulsante(azione, esegui, ...figli) {
      const b = el('button', 'pulsante', ...figli)
      b.type = 'button'
      b.dataset.azione = azione
      b.disabled = !esegui
      b.addEventListener('click', async () => {
        if (!esegui || b.disabled || !montate.has(n) || !n.isConnected) return
        b.disabled = true
        try { await esegui(b) }
        catch { if (montate.has(n)) dentro.replaceChildren(indisponibile()) }
        finally { if (montate.has(n)) b.disabled = false }
      })
      return b
    }
    const dettagli = figlio => pulsante('dettagli', apriDettagli && (b => apriDettagli(c,b)), figlio)
    const altro = dettagli(ic('dots'))
    altro.setAttribute('aria-label', t('evoluzione.surface.details', { nome }))
    n.append(div('striscia', segnoCreazione(true), span('nome', nome), span('versione', 'v' + c.versione),
      span('pill', etichetta), altro), dentro)

    if (c.statoVisibile !== 'ACCESA') dentro.append(ferma(c, telefono(), dettagli))
    else {
      const pagina = posto.apre === undefined ? posti.find(p => p.tipo === 'pagina') :
        posti.find(p => p.tipo === 'pagina' && p.superficie === posto.apre?.superficie)
      const apri = pagina?.documento && naviga ? pulsante('pagina', () => apriPagina(c, pagina),
        t('evoluzione.surface.openPage'), ic('chevron-right')) : null
      let nodi
      try { nodi = contenuto(posto, disegnaComponenti, apri) }
      catch { nodi = null }
      dentro.append(...(nodi ?? [indisponibile()]))
      if (nodi && stato === 'prova') {
        const restano = c.sogliaBuona - c.apertureRiuscite
        dentro.append(div('avviso', restano === 1 ? t('evoluzione.surface.lastOpening')
          : t('evoluzione.surface.remaining', { n: restano })))
      }
    }
    contenitore.append(n)
    const osservatore = globalThis.MutationObserver && new MutationObserver(() => {
      if (montate.has(n) && !n.parentNode && contenitore.isConnected) contenitore.append(n)
    })
    montate.set(n, { id: c.id, versione: c.versione, stato: c.statoVisibile, osservatore })
    osservatore?.observe(contenitore, { childList: true })
    return n
  }
  return { montaSuperficie, smontaSuperficie, apriPagina }
}
