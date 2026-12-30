/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto E»): il terzo gettone, quello della FINESTRA DI QUESTO PC.
 * La shell lo crea a ogni avvio (32 byte casuali), lo passa al server solo su stdin (`TALOS_FINESTRA_PC`, mai in argv né nel
 * portachiavi) e lo aggiunge come intestazione `x-talos-finestra-pc` alle sole richieste della cornice principale della finestra
 * principale verso la base del server. Una pagina non lo vede e non può falsarlo: un'intestazione con lo stesso nome messa dalla
 * pagina si toglie sempre, e l'ascolto si posa una volta sola e si sigilla. Il server accetta il sì della carta «Attiva» di una
 * creazione solo con questo gettone (`http-app.mjs`, `daFinestraPC`).
 * Fonte: `hermes-agent-2026-12-02/approval/gate.py:1499-1509` (il turno del visore locale).
 */
import { randomBytes } from 'node:crypto'

export const INTESTAZIONE_FINESTRA_PC = 'x-talos-finestra-pc'
const GETTONE = /^[a-f0-9]{64}$/u
const sigillate = new WeakSet()

export function creaGettoneFinestraPC() {
  return randomBytes(32).toString('hex')
}

const origineDi = (indirizzo) => {
  try { return new URL(indirizzo).origin } catch { return null }
}

/**
 * Le intestazioni da mandare: sempre senza quella della finestra messa da altri; con la nostra solo se TUTTO torna.
 * @param {{ webContentsId?: number, frame?: unknown, url?: string, requestHeaders?: Record<string, string> }} details
 * @param {{ webContentsId: number, mainFrame: () => unknown, base: () => string | null, gettone: string }} contesto
 */
export function intestazioniDellaFinestraPC(details, { webContentsId, mainFrame, base, gettone }) {
  const intestazioni = {}
  for (const [nome, valore] of Object.entries(details?.requestHeaders ?? {})) {
    if (nome.toLowerCase() !== INTESTAZIONE_FINESTRA_PC) intestazioni[nome] = valore
  }
  try {
    const cornice = mainFrame()
    const daBase = typeof base() === 'string' ? origineDi(base()) : null
    const daRichiesta = typeof details?.url === 'string' ? origineDi(details.url) : null
    if (typeof gettone === 'string' && GETTONE.test(gettone)
      && Number.isInteger(webContentsId) && details?.webContentsId === webContentsId
      && cornice && details?.frame === cornice
      && daBase && daBase !== 'null' && daRichiesta === daBase) {
      intestazioni[INTESTAZIONE_FINESTRA_PC] = gettone
    }
  } catch { /* finestra chiusa o cornice sparita: nessuna intestazione */ }
  return intestazioni
}

/**
 * Posa l'ascolto sulla sessione UNA volta e lo sigilla: dopo, `onBeforeSendHeaders` getta (un secondo ascolto lo sostituirebbe).
 * @param {{ sessione: { webRequest: any }, finestra: unknown, base: () => string | null, gettone: string }} opzioni
 */
export function posaIntestazioneFinestraPC({ sessione, finestra, base, gettone }) {
  const richieste = sessione?.webRequest
  if (!richieste || typeof richieste.onBeforeSendHeaders !== 'function') throw new TypeError('finestra-pc: webRequest missing')
  if (sigillate.has(richieste)) throw new Error('finestra-pc: onBeforeSendHeaders already sealed')
  if (typeof gettone !== 'string' || !GETTONE.test(gettone)) throw new TypeError('finestra-pc: invalid token')
  const contenuti = () => {
    const f = typeof finestra === 'function' ? finestra() : finestra
    try { return f && !(typeof f.isDestroyed === 'function' && f.isDestroyed()) ? f.webContents : null } catch { return null }
  }
  richieste.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
    const wc = contenuti()
    const requestHeaders = intestazioniDellaFinestraPC(details, {
      webContentsId: wc?.id,
      mainFrame: () => wc?.mainFrame ?? null,
      base,
      gettone,
    })
    callback({ requestHeaders })
  })
  sigillate.add(richieste)
  Object.defineProperty(richieste, 'onBeforeSendHeaders', {
    value() { throw new Error('onBeforeSendHeaders sealed (finestra-pc)') },
    writable: false,
    configurable: false,
  })
}
