import { t, linguaCorrenteDiT } from './lingua.js'
import { iconaCreazione } from './evoluzione-segno.js'

// La POST conferma l'invio, non contiene la risposta. Iscriversi prima
// dell'invio, scartare tutta la cronologia e vincolare il risultato al giro.
export function osservaRisposta(c, apri, signal) {
  let canale, timer, avviata, risolvi, finita = false, dalVivo = false, giro
  const pronta = new Promise(resolve => { avviata = resolve })
  const risposta = new Promise(resolve => { risolvi = resolve })
  const termina = testo => {
    if (finita) return
    finita = true
    clearTimeout(timer)
    signal?.removeEventListener('abort', chiudi)
    canale?.close()
    avviata()
    risolvi(testo)
  }
  const chiudi = () => termina(null)
  const id = c.richiesta?.sessionId
  if (typeof id !== 'string' || !id || !apri || signal?.aborted) chiudi()
  else try {
    signal?.addEventListener('abort', chiudi, {once:true})
    canale = apri('/api/v1/sessions/' + encodeURIComponent(id) + '/events')
    timer = setTimeout(chiudi, 4000)
    canale.onerror = chiudi
    canale.onmessage = ({ data }) => {
      let e
      try { e = JSON.parse(data) } catch { return chiudi() }
      if (!dalVivo) {
        if (e?.type !== 'CUSTOM' || e.name !== 'talos.fine-rigiocata') return
        dalVivo = true
        clearTimeout(timer)
        timer = setTimeout(chiudi, 120000)
        avviata()
        return
      }
      if (!giro && e?.type === 'RunStarted') {
        const fonte = e.input?.origineCreazione
        if (fonte?.tipo === 'creazione' && fonte.id === c.id && fonte.versione === c.versione) giro = e.runId
      }
      if (!giro || e?.runId !== giro) return
      if (e.type === 'RunError') chiudi()
      if (e.type === 'RunFinished') {
        const testo = e.result?.detto
        termina(e.outcome?.type === 'success' && typeof testo === 'string' && testo.trim() ? testo : null)
      }
    }
  } catch { chiudi() }
  return { pronta, risposta, chiudi }
}

function nodo(tag, classe, ...contenuto) {
  const el = document.createElement(tag)
  el.className = classe
  el.append(...contenuto)
  return el
}

function messaggi(domanda, testo, autore) {
  const p = nodo('p','')
  for (const [i, parte] of testo.split(/\*\*([^*\n]+)\*\*/gu).entries()) {
    p.append(i % 2 ? nodo('strong','',parte) : parte)
  }
  return [nodo('div','evo-bolla',domanda), nodo('div','evo-risposta',nodo('b','',autore),p)]
}

export function mostraRisposta(contenitore, domanda, testo) {
  const [bolla, risposta] = messaggi(domanda, testo, t('evoluzione.surface.assistant'))
  risposta.tabIndex = -1
  contenitore.replaceChildren(nodo('div','evo-eyebrow',t('home.conversation')), bolla, risposta)
  risposta.focus?.({ preventScroll:true })
}

export function inviaDalRiquadro(campo, comando, testo, destinazione, sessione) {
  if (!destinazione || sessione() !== destinazione || !campo?.isConnected || !campo.form || campo.readOnly || campo.disabled ||
      !comando || comando.disabled || campo.value !== testo || !testo.trim()) return false
  campo.form.requestSubmit()
  return true
}

// Per una risposta semplice il titolo riapre tutti i comandi della sessione.
// La bozza resta nel compositore nativo anche se la superficie viene smontata.
export function creaLettura({ info, domanda, risposta, telefono, sessione, apriCassetto, espandi }) {
  const campo = document.querySelector('#composerInput')
  const comando = campo?.form?.querySelector('[data-c=SendButton]')
  const data = new Date(info.avviataAlle)
  const testo = domanda.querySelector('.talos-message__body p')?.textContent?.trim()
  if (!campo || !comando || campo.readOnly || campo.disabled || !testo || !Number.isFinite(data.getTime())) return null
  const lingua = linguaCorrenteDiT()
  const giorno = data.toDateString() === new Date().toDateString()
    ? t('evoluzione.session.today') : data.toLocaleDateString(lingua)
  const ora = data.toLocaleTimeString(lingua,{ hour:'2-digit', minute:'2-digit' })
  const quando = nodo('div','evo-quando',giorno[0].toLocaleUpperCase(lingua)+giorno.slice(1)+' · '+ora)
  const [bolla, copia] = messaggi(testo, risposta, 'TALOS')
  if (domanda.dataset.allegato) bolla.append(nodo('div','evo-allegato',iconaCreazione('paperclip'),domanda.dataset.allegato))
  const contenuto = nodo('div','evo-dialogo',quando,bolla,copia)
  const apri = nodo('a','',info.nome || t('home.untitledSession'))
  apri.href = '#composerInput'
  apri.title = t('evoluzione.surface.openChat')
  apri.addEventListener('click', e => { e.preventDefault(); espandi(); campo.focus() })
  const titolo = nodo('h2','',apri)
  const testa = nodo('header','evo-testa-chat')
  if (telefono) {
    const menu = nodo('button','',iconaCreazione('menu'))
    menu.type = 'button'
    menu.setAttribute('aria-label',t('evoluzione.manage.menu'))
    menu.addEventListener('click',apriCassetto)
    testa.append(menu,titolo,iconaCreazione('chat'))
  } else testa.append(iconaCreazione('chat'),titolo,nodo('p','',t('home.conversation')))
  const scrivi = nodo('textarea','')
  scrivi.rows = 2
  scrivi.setAttribute('aria-label',t('evoluzione.surface.compose'))
  scrivi.placeholder = telefono ? t('evoluzione.surface.compose')+'…' : t('evoluzione.surface.placeholder')
  scrivi.value = campo.value
  const manda = nodo('button','',iconaCreazione('arrow-up'))
  manda.type = 'button'
  manda.setAttribute('aria-label',t('modello.chat.send'))
  let bozza = campo.value
  const aggiorna = () => { manda.disabled = comando.disabled || !scrivi.value.trim() }
  aggiorna()
  scrivi.addEventListener('input', () => {
    if (sessione() !== info.sessionId || campo.value !== bozza) return espandi()
    campo.value = bozza = scrivi.value
    campo.dispatchEvent(new Event('input',{bubbles:true}))
    scrivi.style.height = 'auto'
    scrivi.style.height = scrivi.scrollHeight+'px'
    aggiorna()
  })
  const invia = () => {
    if (manda.disabled) return
    manda.disabled = true
    inviaDalRiquadro(campo,comando,scrivi.value,info.sessionId,sessione)
    espandi()
    campo.focus()
  }
  manda.addEventListener('click',invia)
  scrivi.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
    e.preventDefault()
    invia()
  })
  const radice = nodo('div','evo-chat',testa,nodo('div','evo-lettura',contenuto),nodo('div','evo-scrivi',scrivi,manda))
  return { radice, contenuto, domanda, risposta, telefono }
}
