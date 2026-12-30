/**
 * EV1-WOW-01: il modello FINTO, a copione, del momento «wow» di Evolution (nessun costo, nessuna chiave vera). Si carica con
 * `node --import` davanti a `server.mjs`: sostituisce `fetch` verso OpenRouter, lascia passare solo 127.0.0.1 e chiude il resto.
 * Copione di un giro: la persona chiede → `creations propose` → `write` (la sorgente a pezzi piccoli, con pause: l'anteprima cresce)
 * → `check` → `submit` → una riga di testo. Il messaggio di un pulsante della creazione («Riassumi i rilasci») riceve un riepilogo
 * e lascia una riga in `TALOS_WOW_REGISTRO`: la prova conta che l'azione giri UNA volta sola.
 */
import { appendFileSync } from 'node:fs'

const veroFetch = globalThis.fetch
const LOCALE = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//u
const COMPLETAMENTI = /^https:\/\/openrouter\.ai\/api\/v1\/chat\/completions(?:\?|$)/u
const REGISTRO = process.env.TALOS_WOW_REGISTRO
const PAUSA_MS = Number(process.env.TALOS_WOW_PAUSA_MS ?? 90)
const enc = new TextEncoder()

export const SORGENTE_WOW = [
  'root = Pagina("Rilasci", [t, a])',
  't = Tabella("t1", "Rilasci", [{id: "nome", titolo: "Nome", tipo: "testo"}, {id: "stato", titolo: "Stato", tipo: "testo"}, {id: "durata", titolo: "Durata", tipo: "testo"}], [["web", "ok", "2m 10s"], ["api", "errore", "48s"]])',
  'a = Azioni([Pulsante("Chiedi un riepilogo", @Run(chiedi))])',
  'chiedi = Mutation("chat.send", {testo: "Riassumi i rilasci"})',
  '',
].join('\n')

const attesa = (ms) => new Promise((r) => setTimeout(r, ms))
const PRIMA = SORGENTE_WOW.replace(', {id: "durata", titolo: "Durata", tipo: "testo"}', '').replace(', "2m 10s"', '').replace(', "48s"', '')
const uso = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }

/** I fotogrammi SSE in fila; con `pausa` fra un fotogramma e l'altro (gli argomenti arrivano a pezzi, come da un modello vero). */
const flusso = (fotogrammi, pausa = 0) => new Response(new ReadableStream({
  async start(ctl) {
    for (const x of fotogrammi) { ctl.enqueue(enc.encode(`data: ${JSON.stringify(x)}\n\n`)); if (pausa) await attesa(pausa) }
    ctl.enqueue(enc.encode('data: [DONE]\n\n'))
    ctl.close()
  },
}), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })

const testoDi = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('') : '')
const testo = (t) => flusso([{ choices: [{ index: 0, delta: { content: t } }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: uso }])

function attrezzo(id, argomenti, pezzo = 0) {
  const json = JSON.stringify({ call: argomenti })
  const pezzi = []
  if (!pezzo) pezzi.push(json)
  else for (let i = 0; i < json.length; i += pezzo) pezzi.push(json.slice(i, i + pezzo))
  const fotogrammi = pezzi.map((p, i) => ({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...(i === 0 ? { id, type: 'function', function: { name: 'creations', arguments: p } } : { function: { arguments: p } }) }] } }] }))
  fotogrammi.push({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], usage: uso })
  return flusso(fotogrammi, pezzo ? PAUSA_MS : 0)
}

function rispostaPer(corpo) {
  const messaggi = Array.isArray(corpo?.messages) ? corpo.messages : []
  if (corpo?.stream !== true) return Response.json({ id: 'finta', choices: [{ index: 0, message: { role: 'assistant', content: 'Rilasci' }, finish_reason: 'stop' }], usage: uso })
  /* l'ultimo messaggio della persona che il copione conosce: dopo può esserci un avviso del sistema col ruolo «user» */
  const ultimaPersona = messaggi.findLastIndex((m) => m?.role === 'user' && /durata|Riassumi i rilasci|crea la tabella|ripristina la prima/iu.test(testoDi(m.content)))
  const domanda = testoDi(messaggi[ultimaPersona]?.content)
  if (process.env.TALOS_WOW_DEBUG) console.error('[finto]', Object.keys(corpo ?? {}).join(','), messaggi.map((m) => m?.role + ':' + testoDi(m?.content).slice(0, 40).replace(/\s+/gu, ' ')).slice(-4).join(' | '))
  if (/Riassumi i rilasci/u.test(domanda)) {
    if (REGISTRO) appendFileSync(REGISTRO, 'riassumi\n')
    return testo('Riepilogo: due rilasci, uno con un errore.')
  }
  const prima = /crea la tabella/iu.test(domanda)
  const modifica = /aggiungi.*durata/iu.test(domanda)
  const ripristina = /ripristina la prima/iu.test(domanda)
  if (!prima && !ripristina && !/durata/iu.test(domanda)) return testo('Eccomi.')
  const risultati = messaggi.slice(ultimaPersona + 1).filter((m) => m?.role === 'tool').map((m) => testoDi(m.content))
  const id = /(crz_[0-9A-Za-z]{6,40})/u.exec(risultati[0] ?? '')?.[1]
  const n = risultati.length
  if (n === 0) {
    if (modifica || ripristina) return attrezzo(`wow-${messaggi.length}`, { action: 'list' })
    return attrezzo(`wow-${messaggi.length}`, { action: 'propose', intento: prima ? 'Tabella dei rilasci.' : 'Una pagina dei rilasci con la durata dopo lo stato.', criteri: [], gradino: 'L1',
      posti: [{ tipo: 'voce', luogo: 'talos:barra' }], capacita: { legge: [], fa: [{ id: 'chiedi', capacita: 'chat.send' }], rete: [] } })
  }
  if (!id) return testo(`Non sono riuscito a proporla: ${risultati.at(-1)?.slice(0, 200)}`)
  if (ripristina) return n === 1 ? attrezzo(`wow-${messaggi.length}`, { action: 'request_rollback', id, versione: 1 }) : testo('Ho chiesto conferma per la prima versione.')
  if (n === 1) return attrezzo(`wow-${messaggi.length}`, { action: 'write', id, source: prima ? PRIMA : SORGENTE_WOW }, 12)
  if (n === 2) return attrezzo(`wow-${messaggi.length}`, { action: 'check', id })
  if (n === 3) return attrezzo(`wow-${messaggi.length}`, { action: 'submit', id })
  return testo('Pronta: la trovi nella barra, sotto «Le tue creazioni».')
}

globalThis.fetch = async function fornitoreFintoWow(input, init) {
  const url = typeof input === 'string' ? input : input?.url ?? String(input)
  if (LOCALE.test(url)) return veroFetch(input, init)
  if (COMPLETAMENTI.test(url)) {
    let corpo = null
    try { corpo = JSON.parse(typeof init?.body === 'string' ? init.body : Buffer.from(init?.body ?? '').toString('utf8')) } catch { /* corpo non JSON */ }
    return rispostaPer(corpo)
  }
  throw Object.assign(new TypeError(`rete chiusa nella prova: ${new URL(url).host}`), { code: 'ECONNREFUSED' })
}
