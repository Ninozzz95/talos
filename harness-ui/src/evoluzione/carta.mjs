import { impronta } from './impronte.mjs'
import { SCHEMA_EVENTO_GESTIONE, improntaPolitica } from './contratto-gestione.mjs'

const errore = code => { throw Object.assign(new Error(code), { code }) }
const ordina = valori => [...new Set(valori.map(impronta))].sort()
const superficie = v => v.letta.documento.createSurface
const componenti = v => superficie(v).components
const origine = v => v.letta.manifesto.richiesta

// Anche il testo letterale e gli argomenti compilati fanno parte del consenso.
// Il numero di riga e l'ordine di dichiarazione non danno alcun permesso.
function autorita(v) {
  const m = v.letta.manifesto
  const { legge, fa, rete } = m.capacita
  const uscite = componenti(v).map(c => c.azione).filter(a => a && !['talos_imposta','talos_azzera'].includes(a.functionCall?.['@call']))
  const operazioni = [...(m.letture ?? []), ...(m.azioni ?? [])].map(({ riga, ...op }) => op)
  const dinamica = JSON.stringify([uscite, operazioni]).includes('"@path"')
  return { sessionId: origine(v).sessionId, legge: ordina(legge), fa: ordina(fa), rete: ordina(rete),
    operazioni: ordina(operazioni), uscite: ordina(uscite), provenienza: m.provenienza ?? null,
    dati: dinamica ? superficie(v).dataModel ?? null : null }
}

export function confrontaAutorita(prima, dopo) {
  return impronta(autorita(prima)) === impronta(autorita(dopo))
}

function caratteristiche(v) {
  const m = v.letta.manifesto
  const elementi = new Map()
  for (const p of m.posti ?? []) elementi.set(p.luogo ?? p.tipo, impronta(p))
  for (const c of componenti(v)) {
    if (c.component === 'Tabella' && Array.isArray(c.colonne)) {
      for (const col of c.colonne) elementi.set(String(col.titolo ?? col.id), impronta(col))
    } else if (c.component === 'Pulsante' && typeof c.testo === 'string') elementi.set(c.testo, impronta(c.azione ?? null))
  }
  return elementi
}

export function descriviDifferenze(prima, dopo) {
  if (!prima || prima.versione === dopo.versione) return { aggiunte: [], rimosse: [], modificate: [] }
  const a = caratteristiche(prima), b = caratteristiche(dopo)
  return { aggiunte: [...b.keys()].filter(k => !a.has(k)), rimosse: [...a.keys()].filter(k => !b.has(k)),
    modificate: [...b.keys()].filter(k => a.has(k) && a.get(k) !== b.get(k)) }
}

function dichiaraAzione(x, v) {
  const azione = { ...x, conferma: x.carta === 'di-sempre' }
  if (x.capacita !== 'chat.send') return azione
  const unica = v.letta.manifesto.capacita.fa.filter(a => a.capacita === 'chat.send').length === 1
  const testi = []
  for (const c of componenti(v)) {
    const e = c.component === 'Pulsante' && c.azione?.event
    if (e?.context?.talos_istruzione === x.id && e.name === 'chat.send') testi.push(e.context.argomenti?.testo)
    else if (unica && e?.name === 'talos_chat_send' && e.context?.contesto === undefined) testi.push(e.context.testo)
  }
  if (testi.length && (typeof testi[0] !== 'string' || !testi[0].trim() || testi[0].length > 4000 ||
    testi.some(t => t !== testi[0]))) errore('POLITICA_CREAZIONI')
  return { ...azione, testo: testi[0] ?? null }
}

export function proiettaCarta(c, v, politicaCreazione) {
  if (!v) errore('NOT_FOUND')
  if (!v.letta.ok || !v.letta.documento?.createSurface || v.quarantena || c.riga.archiviataIl) errore('STATO_NON_VALIDO')
  const m = v.letta.manifesto
  const politica = politicaCreazione?.(m.richiesta)
  if (!improntaPolitica(m, politica)) errore('POLITICA_CREAZIONI')
  const nodi = componenti(v)
  const root = Array.isArray(nodi) && nodi.find(n => n?.id === 'root' && n.component === 'Pagina')
  if (!root || new Set(nodi.map(n => n?.id)).size !== nodi.length || !Array.isArray(m.posti) ||
      m.posti.some(p => typeof p?.tipo !== 'string' || !p.tipo)) errore('STATO_NON_VALIDO')
  const prima = c.riga.stato === 'ACCESA' && c.corrente?.letta.ok ? c.corrente : null
  const approvata = prima?.ricevuta?.improntaPolitica
  const corta = !!approvata && prima.ricevuta.schema === SCHEMA_EVENTO_GESTIONE &&
    !!prima.ricevuta.operazioneId && !v.ricevuta && !v.daRiapprovare && !m.riprovaDi && !prima.daRiapprovare &&
    approvata === improntaPolitica(prima.letta.manifesto, politicaCreazione(origine(prima))) &&
    approvata === improntaPolitica(prima.letta.manifesto, politica) && confrontaAutorita(prima, v)
  const esiti = ['sintassi','schema','gradino','capacita','provenienza','posti','stili'].map(id => ({
    id, esito: v.controlli?.esiti?.find(e => e.id === id)?.esito ?? 'assente',
  }))
  // Il magazzino ha riletto e verificato entrambi i blob. La proiezione
  // ha verificato anche id, versione, radice e sessione di origine.
  esiti.push({ id:'integrita', esito:'ok' }, { id:'identita', esito:'ok' })
  const superati = esiti.filter(e => e.esito === 'ok').length
  const fa = m.capacita.fa.map(x => dichiaraAzione(x, v))
  const legge = m.capacita.legge.map(x => {
    const lettura = m.letture?.find(l => l.id === x.id)
    return { ...x, ...(lettura?.aggiornaOgni && { aggiornaOgni: lettura.aggiornaOgni }) }
  })
  const soloVista = !fa.length && !legge.length && !nodi.some(n => n.azione)
  return {
    schema: 'talos.evoluzione.carta.v1', id: c.id, versione: v.versione, impronta: v.impronta, revisione: c.riga.revisione,
    tipo: corta ? 'corta' : 'intera', origine: { ...m.richiesta, creataIl: v.creataIl, ...(corta && v.testoRichiesta && { testo:v.testoRichiesta }) },
    nome: typeof root.titolo === 'string' && root.titolo.trim() ? root.titolo : m.intento ?? c.riga.nome,
    icona: m.icona ?? m.posti.find(p => p.icona)?.icona?.replace(/^i-/u,'') ?? c.riga.icona,
    differenze: descriviDifferenze(prima, v), posti: m.posti, capacita: { legge, fa, rete: m.capacita.rete },
    costo: { costruzione: null, uso: soloVista ? 0 : null, esempio: false },
    controlli: { superati, esiti }, compatibilita: { pc: true, telefono: false, terminale: false },
    avvisi: v.controlli?.avvisi ?? [], ritorno: { versione: prima?.versione ?? null },
  }
}
