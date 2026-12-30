// Solo nel figlio del banco. Ogni tentativo passa qui, anche i ritentativi senza evento di consumo.
import { createParser } from 'eventsource-parser'
import { prezzoPerMilione } from '../src/impostazioni/prezzo-del-modello.mjs'
import { dollariDaUsage } from '../src/kernel/costo-in-dollari.mjs'

const UNITA = 1e9 // miliardesimi di dollaro, arrotondati per eccesso per richiesta
const TETTO = 2 * UNITA
const RICHIESTE = 12
const USCITA = 4096
const ROUTER = 'https://openrouter.ai/api/v1/chat/completions'
const RESPONSES = 'https://api.openai.com/v1/responses'
const CATALOGHI = ['https://openrouter.ai/api/v1/models', 'https://api.openai.com/v1/models', 'https://models.dev/api.json']

function tariffa(voce) {
  if (![voce.prezzoPrompt, voce.prezzoCompletion].every(v =>
    typeof v === 'number' || (typeof v === 'string' && v.trim() !== ''))) return null
  const p = prezzoPerMilione(voce)
  const n = voce?.contextLength
  if (!p || !Number.isSafeInteger(n) || n <= 0) return null
  // models.dev può avere un sovrapprezzo oltre una soglia di contesto.
  const listino = voce.prezziPerMilione
  for (const fascia of [listino, listino?.context_over_200k, ...(listino?.tiers ?? [])]) {
    p.in = Math.max(p.in, fascia?.input ?? 0, fascia?.cache_read ?? 0, fascia?.cache_write ?? 0)
    p.out = Math.max(p.out, fascia?.output ?? 0, fascia?.reasoning ?? 0)
  }
  // Nessuno sconto per la cache. Tutta la finestra in ingresso, tetto esplicito sul filo in uscita.
  const massimo = Math.ceil((n * p.in + USCITA * p.out) * (UNITA / 1e6))
  return Number.isSafeInteger(massimo) ? { p, massimo } : null
}

function costo(uso, prezzo) {
  if (uso?.cost != null) return Number.isFinite(uso.cost) && uso.cost >= 0 ? uso.cost : null
  const prompt_tokens = uso?.prompt_tokens ?? uso?.input_tokens
  const completion_tokens = uso?.completion_tokens ?? uso?.output_tokens
  if (![prompt_tokens, completion_tokens].every(n => Number.isSafeInteger(n) && n >= 0)) return null
  return dollariDaUsage({ prompt_tokens, completion_tokens }, prezzo)
}

// Consegna subito gli header e i byte originali. Il runtime sorveglia il silenzio tra i pezzi.
function osservaFlusso(risposta, chiudi) {
  let uso
  const decoder = new TextDecoder()
  const parser = createParser({ maxBufferSize: 1_048_576, onEvent({ data }) {
    if (data === '[DONE]') return chiudi(uso)
    const e = JSON.parse(data)
    uso = e.usage ?? e.response?.usage ?? uso
    if (e.type === 'response.completed' || e.type === 'response.incomplete') chiudi(uso)
  } })
  const flusso = new TransformStream({
    transform(pezzo, controller) {
      parser.feed(decoder.decode(pezzo, { stream: true }))
      controller.enqueue(pezzo)
    },
    flush() { chiudi(uso) },
  })
  risposta.body.pipeTo(flusso.writable).catch(() => chiudi(null))
  return new Response(flusso.readable, risposta)
}

export function creaLimite(rete, avvisa = () => {}) {
  let attivo, spesi = 0, riservati = 0, arresto = null
  const stato = () => ({
    requests: attivo?.richieste ?? 0, costEstimateUsd: attivo ? (spesi - attivo.prima) / UNITA : null,
    spentUsd: spesi / UNITA, reservedUsd: riservati / UNITA, stopAll: Boolean(arresto),
    reason: arresto ?? (attivo?.richieste >= RICHIESTE ? 'request limit' : null),
  })
  function entra() {
    if (!attivo || arresto || attivo.richieste >= RICHIESTE) return false
    if (!attivo.tariffa) arresto = 'unknown price or context'
    else if (spesi + riservati + attivo.tariffa.massimo > TETTO) arresto = 'spending limit'
    return !arresto
  }
  function inizia(voce) {
    if (attivo || arresto) throw new Error('Bench closed or already active')
    const [fonte, nome] = voce.id.split(':')
    attivo = { modello: nome ?? fonte, indirizzo: nome ? RESPONSES : ROUTER,
      tariffa: tariffa(voce), prima: spesi, richieste: 0, inVolo: 0 }
    entra() // prima ancora di /sessions/custom
    return stato()
  }
  function fine() {
    if (attivo?.inVolo) arresto = 'unsettled request'
    const risultato = stato()
    attivo = null
    return risultato
  }
  async function invia(url, init = {}) {
    const indirizzo = String(url)
    const metodo = (init.method ?? 'GET').toUpperCase()
    const opzioni = { ...init, redirect: 'error' }
    if (metodo === 'GET' && CATALOGHI.includes(indirizzo)) return rete(url, opzioni)
    if (metodo !== 'POST' || indirizzo !== attivo?.indirizzo || typeof init.body !== 'string')
      throw new Error('Outside the live bench')
    const corpo = JSON.parse(init.body)
    if (corpo.model !== attivo.modello || !entra()) {
      if (arresto) avvisa(stato())
      throw new Error('Model or limit refused')
    }
    const giro = attivo
    const { massimo, p } = giro.tariffa
    const campo = indirizzo === RESPONSES ? 'max_output_tokens' : 'max_tokens'
    const uscite = [USCITA, corpo[campo] ?? USCITA, corpo.max_completion_tokens ?? USCITA]
    if ((corpo.n ?? 1) !== 1 || !uscite.every(n => Number.isSafeInteger(n) && n > 0))
      throw new Error('Unbounded completion')
    corpo[campo] = Math.min(...uscite)
    delete corpo.max_completion_tokens
    if (indirizzo === ROUTER) {
      // Il catalogo può riportare la rotta più economica. Vincola anche la scelta a valle.
      corpo.provider = { ...corpo.provider, max_price: { prompt: p.in, completion: p.out, request: 0 } }
    }
    // Prenotazione sincrona prima del primo await. Mai liberarla su timeout, cancellazione o consumo ignoto.
    giro.richieste++
    giro.inVolo++
    riservati += massimo
    avvisa(stato())
    let conclusa = false
    function chiudi(uso) {
      if (conclusa) return
      conclusa = true
      const importo = costo(uso, p)
      giro.inVolo--
      if (importo === null) arresto = 'unknown charge'
      else {
        riservati -= massimo
        const addebito = Math.ceil(importo * UNITA)
        spesi += addebito
        if (spesi >= TETTO) arresto = 'spending limit'
        else if (addebito > massimo) arresto = 'price exceeded estimate'
      }
      avvisa(stato())
    }
    try {
      const risposta = await rete(url, { ...opzioni, body: JSON.stringify(corpo) })
      if (risposta.ok && risposta.headers.get('content-type')?.includes('text/event-stream'))
        return osservaFlusso(risposta, chiudi)
      chiudi(risposta.ok ? (await risposta.clone().json().catch(() => null))?.usage : null)
      return risposta
    } catch (errore) {
      chiudi(null)
      throw errore
    }
  }
  return { inizia, fetch: invia, stato, fine }
}
