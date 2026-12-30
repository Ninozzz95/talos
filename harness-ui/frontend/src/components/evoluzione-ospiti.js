import { t } from './lingua.js'
import { iconaCreazione } from './evoluzione-segno.js'
import { creaLettura } from './evoluzione-conversazione.js'
import { creaOspiteSuperfici, risolviPosti } from './evoluzione-superfici.js'

// Una destinazione è l'elemento reale, non il suo selettore. Home e replay
// possono sostituirlo senza cambiare la versione della creazione.
export function collegaSuperfici({ sessione, sessioneInfo, apriCassetto, ...opzioni }) {
  const ospite = creaOspiteSuperfici(opzioni)
  const montate = new Map()
  let richieste = [], osservatore, generazione = 0, testata = null
  let lettura, estesa, compatta
  const mobile = globalThis.matchMedia?.('(max-width:860px)')

  function configuraHome(attiva) {
    const home = document.querySelector('#schermoHome')
    if (!home?.dataset || (home.dataset.riquadri === '1') === attiva) return
    if (attiva) home.dataset.riquadri = '1'
    else delete home.dataset.riquadri
    home.dispatchEvent?.(new Event('talos:riquadri'))
  }

  function letturaSemplice(domanda, corpo) {
    const info = sessioneInfo?.()
    if (!info?.conclusa || info.attesaApprovazione || info.inAttesaApprovazione || info.interrotta || estesa === domanda) return null
    const schermo = document.querySelector('#schermoChat')
    const telefono = opzioni.telefono()
    // Il ponte cambia l'id dell'ispettore. Finché occupa spazio, lascia
    // disponibile la testata completa col suo comando di chiusura.
    if (!schermo || (!telefono && document.querySelector('[data-c=Inspector]')?.getClientRects().length)) return null
    const copie = corpo.querySelectorAll('.talos-message__copy .assistant-copy')
    const risposta = copie[0]?.textContent?.trim()
    if (copie.length !== 1 || !risposta || copie[0].querySelector('button,pre,a,table,img') ||
        schermo.querySelector('#conversation.is-restoring,#userQuestionDock:not([hidden]),[data-c=ApprovalCard]')) return null
    if (!lettura?.radice.isConnected || lettura.domanda !== domanda || lettura.risposta !== risposta || lettura.telefono !== telefono) {
      lettura?.radice.remove()
      lettura = creaLettura({ info, domanda, risposta, telefono, sessione, apriCassetto,
        espandi: () => { estesa = domanda; colloca() } })
      if (lettura) schermo.append(lettura.radice)
    }
    compatta = lettura?.contenuto
    return compatta
  }

  function bersaglio(c, tipo) {
    if (tipo === 'home') return document.querySelector('#schermoHome .workspace-home__columns') ?? document.querySelector('#schermoHome')
    const origine = c.richiesta
    if (!origine?.messageId || !origine.sessionId || origine.sessionId !== sessione?.()) return null
    const messaggi = document.querySelectorAll('#conversation .talos-message--user')
    const domanda = [...messaggi].find(n => n.dataset.giro === origine.messageId && n.dataset.giroDi === origine.sessionId)
    if (!domanda) return null
    const turno = domanda.closest?.('[data-turno=utente]')
    const risposta = turno?.nextElementSibling
    if (risposta?.dataset.turno !== 'utente') {
      const testo = risposta?.querySelector('.talos-message')
      if (testo) return (messaggi.length === 1 && letturaSemplice(domanda,testo)) || testo
    }
    return turno ?? domanda.parentNode
  }

  function aggiornaTestata() {
    const hero = document.querySelector('#schermoHome .workspace-home__hero')
    if (!hero || !apriCassetto || !opzioni.telefono?.() || !document.querySelector('#schermoHome .evo-riquadro')) {
      testata?.remove()
      testata = null
      return
    }
    if (testata?.isConnected) return
    testata = document.createElement('div')
    testata.className = 'evo-testa-home'
    const menu = document.createElement('button')
    menu.type = 'button'
    menu.setAttribute('aria-label',t('evoluzione.manage.menu'))
    menu.append(iconaCreazione('menu'))
    menu.addEventListener('click',()=>apriCassetto())
    const titolo = document.createElement('h2')
    titolo.textContent = t('modello.sidebar.home')
    testata.append(menu,titolo,iconaCreazione('home'))
    hero.before(testata)
  }

  function colloca() {
    compatta = null
    for (const voce of richieste) {
      const { c, posto, istanza } = voce
      const dove = bersaglio(c, posto.tipo)
      const vecchia = montate.get(voce)
      if (vecchia && vecchia.dove === dove && vecchia.nodo?.isConnected) continue
      if (vecchia) {
        ospite.smontaSuperficie(vecchia.nodo)
        montate.delete(voce)
      }
      if (!dove) continue
      const nodo = ospite.montaSuperficie(c,posto,dove,{ istanza, ...c.richiesta })
      if (nodo) {
        if (posto.tipo === 'home' && dove.firstChild !== nodo) { nodo.remove(); dove.prepend(nodo) }
        montate.set(voce,{ dove,nodo })
      }
    }
    if (!compatta && lettura) { lettura.radice.remove(); lettura = null }
    aggiornaTestata()
  }

  function smonta() {
    testata?.remove()
    testata = null
    ++generazione
    osservatore?.disconnect()
    mobile?.removeEventListener?.('change',colloca)
    lettura?.radice.remove()
    lettura = null
    configuraHome(false)
    ospite.smontaSuperficie()
    montate.clear()
    richieste = []
  }
  function aggiorna(creazioni) {
    smonta()
    const mia = generazione
    for (const c of creazioni) {
      for (const [i,posto] of risolviPosti(c).entries()) {
        if (posto.tipo === 'home' || posto.tipo === 'chat') richieste.push({c,posto,istanza:i+1})
      }
    }
    if (!richieste.length) return
    configuraHome(richieste.some(r => r.posto.tipo === 'home'))
    colloca()
    if (!globalThis.MutationObserver) return
    osservatore = new MutationObserver(() => { if (mia === generazione) colloca() })
    for (const id of ['#schermoHome','#conversation']) {
      const regione = document.querySelector(id)
      if (regione) osservatore.observe(regione, {childList:true,subtree:true,attributes:true,attributeFilter:['data-giro','data-giro-di','class']})
    }
    const root = document.documentElement
    if (root) osservatore.observe(root,{attributes:true,attributeFilter:['data-schermo']})
    for (const n of ['.talos-shell','#userQuestionDock','#composerInput']) {
      const el = document.querySelector(n)
      if (el) osservatore.observe(el,{attributes:true,attributeFilter:['class','hidden','disabled','readonly']})
    }
    mobile?.addEventListener?.('change',colloca)
  }
  return { aggiorna, smonta }
}
