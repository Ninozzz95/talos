// Lettura pura degli eventi durevoli. Nessun accesso al server o alle credenziali.
import { dollariDaUsage, sommaDollari } from '../src/kernel/costo-in-dollari.mjs'

const json = s => {
  try { return JSON.parse(s) } catch { return null }
}

export function misuraGiro(eventi, prezzo) {
  const viste = new Set(), frammenti = new Map(), creazioni = new Set(), costi = [], azioni = []
  let id = null, scritta = false, controllata = false, submitted = null, fermata = false
  for (const e of eventi) {
    if (Number.isSafeInteger(e._sequenza)) {
      if (viste.has(e._sequenza)) continue
      viste.add(e._sequenza)
    }
    if (e.type === 'CUSTOM' && e.name === 'consumo-fornitore') {
      const v = e.value ?? {}
      costi.push(v.costoDichiarato ?? dollariDaUsage(v.usage, prezzo))
    }
    // Args può precedere Start. Accumula per id anche con chiamate intrecciate.
    const k = e.toolCallId
    if (e.type === 'ToolCallStart' && e.toolCallName === 'creations') creazioni.add(k)
    if (e.type === 'ToolCallArgs') frammenti.set(k, (frammenti.get(k) ?? '') + e.delta)
    if (e.type !== 'ToolCallResult' || !creazioni.delete(k)) continue
    const dati = json(frammenti.get(k))
    frammenti.delete(k)
    const a = dati?.call ?? dati
    const r = json(e.content)
    const ok = r?.ok === true && !e.isError
    const action = typeof a?.action === 'string' ? a.action.trim().toLowerCase() : ''
    azioni.push(['propose', 'write', 'patch', 'check', 'submit', 'list'].includes(action) ? action : 'other')
    if (r?.state === 'ROTTA' && r.next === 'stop') fermata = true
    if (action === 'propose' && ok && /^crz_[0-9A-Za-z]{6,40}$/u.test(r.id)) {
      id = r.id
      scritta = controllata = false
    } else if (id && a?.id === id) {
      if (action === 'write' || action === 'patch') {
        scritta = ok && r.id === id && (action === 'write' || azioni.includes('write'))
        controllata = false
      } else if (action === 'check') controllata = scritta && ok && r.id === id
      else if (action === 'submit' && controllata && ok && r.id === id && r.state === 'CONTROLLATA' && r.approvalPending) submitted = id
    }
  }
  return { requests: costi.length, costEstimateUsd: costi.length ? sommaDollari(costi) : null,
    actions: azioni, submitted, firstCall: Boolean(submitted) && azioni.join() === 'propose,write,check,submit', stopped: fermata }
}

export function paginaRichiesta(versione) {
  const componenti = versione?.documento?.createSurface?.components
  return Array.isArray(componenti) && componenti.some(c => c.component === 'Pagina' && c.titolo === 'Stato') &&
    componenti.some(c => c.component === 'Testo' && c.testo === 'Tre richieste, zero errori')
}
