/**
 * The card for «Delete permanently» (request `creazione.elimina`), in the chat the creation comes from.
 * It is made of the same pieces as the other cards of Evolution. Two rules are its own:
 * - it opens on Cancel, the least destructive action, so a stray Enter never deletes (WAI-ARIA alertdialog);
 * - Delete works only after the question, what it removes and the buttons have been in view together for a second, in a visible window.
 *   Not the whole card: with the details open it can be taller than the window, and Delete would never work.
 * `el(tag, class, text)` comes from evoluzione.js: a text given as a function follows the language.
 */
import { t } from './lingua.js'

export function cartaElimina(qui, el, requestId, azione, sessionId) {
  const c = el('div', 'evo-carta real-approval-card')
  c.dataset.requestId = requestId
  c.setAttribute('role', 'alertdialog')
  const testa = el('div', 'evo-carta__titolo', () => t('evoluzione.askDelete', { nome: azione.nome || t('evoluzione.creation') }))
  testa.id = 'evo-elimina-titolo-' + requestId
  const righe = el('dl', 'evo-carta__righe')
  righe.id = 'evo-elimina-testo-' + requestId
  righe.append(el('dt', '', () => t('evoluzione.removes')), el('dd', '', () => t('evoluzione.deleteAll')))
  c.setAttribute('aria-labelledby', testa.id)
  c.setAttribute('aria-describedby', righe.id)
  const dettagli = el('details', 'evo-carta__dettagli')
  dettagli.append(el('summary', '', () => t('evoluzione.details')), el('code', '', `${azione.idCreazione} · v${azione.versione} · ${azione.impronta ?? ''}`))
  const sì = el('button', 'evo-carta__attiva', () => t('evoluzione.detail.remove'))
  sì.type = 'button'
  sì.disabled = true
  const no = el('button', 'evo-carta__no', () => t('app.common.cancel'))
  no.type = 'button'
  const bottoni = el('div', 'evo-carta__bottoni sheet-actions')
  bottoni.append(no, sì)
  const consenso = el('div', 'evo-carta__consenso')
  consenso.append(testa, righe, dettagli, bottoni)
  c.append(consenso)

  let risposta = false, timer, errore
  const daVedere = [testa, righe, bottoni], inVista = new Set()
  const attendi = () => {
    clearTimeout(timer)
    if (inVista.size === daVedere.length && !document.hidden) timer = setTimeout(() => { sì.disabled = false; ferma() }, 1000)
  }
  const osservatori = daVedere.map(nodo => new IntersectionObserver(voci => {
    if (voci.at(-1).intersectionRatio >= 0.95) inVista.add(nodo)
    else inVista.delete(nodo)
    attendi()
  }, { threshold: 0.95 }))
  function ferma() {
    clearTimeout(timer)
    for (const o of osservatori) o.disconnect()
    document.removeEventListener('visibilitychange', attendi)
  }
  c._fermaAttivazione = ferma
  c._rispostaDataQui = () => risposta
  const rispondi = async approvato => {
    if (risposta || (approvato && sì.disabled)) return
    risposta = true
    no.disabled = true
    errore?.remove()
    try {
      await qui.apiPost(`/api/v1/sessions/${sessionId}/approve`, { requestId, approvato })
    } catch {
      risposta = no.disabled = false
      errore = el('p', 'evo-errore', () => t('evoluzione.postFailed'))
      c.append(errore)
      return
    }
    ferma()
    c.classList.add('evo-carta--risposta')
    bottoni.remove() // the outcome is written by ApprovalResolved, the only place that closes the cards
  }
  sì.addEventListener('click', () => void rispondi(true))
  no.addEventListener('click', () => void rispondi(false))
  document.addEventListener('visibilitychange', attendi)
  osservatori.forEach((o, i) => o.observe(daVedere[i]))
  qui.nellaChat(c)
  no.focus()
  return c
}
