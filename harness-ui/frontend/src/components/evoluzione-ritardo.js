import { t } from './lingua.js'

function finestra(w) {
  const v = w.visualViewport
  const top = v?.offsetTop ?? 0, left = v?.offsetLeft ?? 0
  return { top, left, bottom: top + (v?.height ?? w.innerHeight), right: left + (v?.width ?? w.innerWidth) }
}

// Oltre ai rettangoli, controlla il bersaglio reale ai margini e lungo il testo.
// L'animazione non decide mai se il consenso è valido.
export function verificaVisibilita(n, area, parziale = false) {
  if (!n.isConnected || n.closest('[inert],[hidden],[aria-hidden=true]') ||
      n.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) return false
  const r = n.getBoundingClientRect()
  if (!(r.width > 0 && r.height > 0) || r.left < area.left || r.right > area.right) return false
  const a = Math.max(area.top, r.top), b = Math.min(area.bottom, r.bottom)
  if (b <= a || (!parziale && (a > r.top || b < r.bottom))) return false
  const passoX = Math.ceil(r.width / 54), passoY = Math.ceil((b - a) / 22)
  const bordo = Math.min(7, r.width / 3, (b - a) / 3)
  for (let i = 0; i <= passoY; i++) {
    for (let j = 0; j <= passoX; j++) {
      const x = r.left + bordo + j * (r.width - 2 * bordo) / passoX
      const y = a + bordo + i * (b - a - 2 * bordo) / passoY
      if (!n.contains(n.ownerDocument.elementFromPoint?.(x, y))) return false
    }
  }
  return true
}

export function creaRitardoAttivazione({ carta, corpo, permessi, bottone, messaggio, corrente, riepilogo }) {
  const d = carta.ownerDocument, w = d.defaultView
  bottone.disabled = true
  let pausa = false, finito = false, inizio = null, scadenza, fotogramma, letto = 0, lunghi = false
  const rimuovi = []
  function osserva(n, evento, fn) {
    if (!n) return
    n.addEventListener(evento, fn, true)
    rimuovi.push(() => n.removeEventListener(evento, fn, true))
  }
  function scrivi(stato) {
    const testo = t('evoluzione.timer.' + stato)
    if (messaggio.textContent !== testo) messaggio.textContent = testo
  }
  function azzeraRitardo() {
    if (!bottone.disabled) bottone.disabled = true
    if (inizio === null) return
    bottone.classList.remove('conta')
    w?.clearTimeout(scadenza)
    inizio = null
  }
  function visibili() {
    if (!w || !carta.isConnected || !permessi.length || !corrente()) return false
    const v = finestra(w), c = corpo.getBoundingClientRect()
    const area = { top: Math.max(c.top, v.top), bottom: Math.min(c.bottom, v.bottom),
      left: Math.max(c.left, v.left), right: Math.min(c.right, v.right) }
    const prima = permessi[0].getBoundingClientRect().top
    const ultima = permessi.at(-1).getBoundingClientRect().bottom
    // Se i permessi eccedono il riquadro, conta solo tratti consecutivi,
    // a partire dall'inizio. Un salto diretto in fondo non basta.
    // Sul PC stretto anche il pulsante può appartenere allo scorrimento.
    // Un semplice taglio dei bordi richiede solo di riscorrere il corpo.
    const fine = corpo.contains(bottone) ? bottone.getBoundingClientRect().bottom : ultima
    if (riepilogo && (lunghi || fine - prima > area.bottom - area.top)) {
      lunghi = true
      if (riepilogo.hidden) {
        if (!bottone.hidden) bottone.hidden = true
        const tratto = { ...area, top: Math.max(prima, area.top), bottom: Math.min(ultima, area.bottom) }
        if (tratto.top > prima + letto + 0.5 || tratto.top >= tratto.bottom) return false
        for (const n of permessi) {
          const r = n.getBoundingClientRect()
          if (r.bottom > tratto.top && r.top < tratto.bottom && !verificaVisibilita(n, tratto, true)) return false
        }
        letto = Math.max(letto, tratto.bottom - prima)
        if (letto < ultima - prima) return false
        riepilogo.hidden = false
        bottone.hidden = false
      }
      return verificaVisibilita(riepilogo, v) && verificaVisibilita(bottone, v)
    }
    return permessi.every(n => verificaVisibilita(n, area)) && verificaVisibilita(bottone, v)
  }
  function verifica() {
    if (finito) return false
    const sfocata = pausa || d.hidden || !d.hasFocus?.()
    if (sfocata || !visibili()) {
      azzeraRitardo()
      scrivi(sfocata ? 'blur' : 'visible')
      return false
    }
    const ora = w.performance.now()
    if (inizio === null) {
      inizio = ora
      void bottone.offsetWidth
      bottone.classList.add('conta')
      scrivi('wait')
      scadenza = w.setTimeout(verifica, 1000)
    }
    if (ora - inizio < 1000) return false
    if (bottone.disabled) bottone.disabled = false
    scrivi('ready')
    return true
  }
  function ciclo() {
    verifica()
    if (!finito) fotogramma = w?.requestAnimationFrame?.(ciclo)
  }
  function ridimensionata() {
    azzeraRitardo()
    letto = 0
    lunghi = false
    bottone.hidden = false
    if (riepilogo) riepilogo.hidden = true
    verifica()
  }
  function smontaRitardo() {
    finito = true
    azzeraRitardo()
    w?.cancelAnimationFrame?.(fotogramma)
    for (const stacca of rimuovi.splice(0)) stacca()
  }
  osserva(w, 'blur', e => { if (e.target === w) { pausa = true; verifica() } })
  osserva(w, 'focus', e => { if (e.target === w) { pausa = false; verifica() } })
  osserva(w, 'resize', ridimensionata)
  osserva(w?.visualViewport, 'resize', ridimensionata)
  osserva(w?.visualViewport, 'scroll', verifica)
  osserva(d, 'visibilitychange', verifica)
  osserva(d, 'scroll', verifica)
  osserva(bottone, 'keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && (e.repeat || !verifica())) e.preventDefault()
  })
  ciclo()
  return { pronto: verifica, azzera: azzeraRitardo, smonta: smontaRitardo }
}

export function azzeraRitardo(ritardo) { ritardo.azzera() }
export function smontaRitardo(ritardo) { ritardo.smonta() }
