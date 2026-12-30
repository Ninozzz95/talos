import { z } from 'zod'
import { schemiPreferenze } from './preferenze.mjs'
import { validaAspetto } from './aspetto.mjs'
import { eImpronta, impronta } from './impronte.mjs'
import { controllaCapacitaDichiarate, ID_CATALOGO_CAPACITA, origineHttps } from './capacita.mjs'

export const SCHEMA_GESTIONE = 'talos.evoluzione.gestione.v1'
export const SCHEMA_EVENTO_GESTIONE = 'talos.evoluzione.gestione.evento.v1'

const filtri = ['tutte', 'accese', 'daAttivare', 'spente', 'archiviate']
const comandi = ['spegni', 'riaccendi', 'archivia', 'ripristina', 'riprendi', 'elimina-per-sempre', 'annulla-attivazione']
const identita = { versione: z.int().positive(), impronta: z.string().refine(eImpronta) }
const target = z.strictObject({ ...identita, revisione: z.string().refine(eImpronta) })
const impostazioni = z.strictObject({ revisione: z.string().refine(eImpronta), modifiche: schemiPreferenze.globali })
const limite = z.strictObject({ revisione: z.string().refine(eImpronta), limiteGB: schemiPreferenze.limite })
const preferenze = target.extend({ modifiche: schemiPreferenze.locali })
const ritorno = target.extend({ destinazione: z.strictObject(identita) })
const riprova = target.extend({ guasta: z.strictObject(identita) })
const modifica = target.extend({ testo: z.string().max(4000).refine(s => s.isWellFormed() && !!s.trim()) })
const aspetto = target.extend({
  revisioneAspetto: z.string().refine(eImpronta),
  modifiche: z.unknown().transform(validaAspetto).nonoptional().refine(Boolean),
})
const voce = z.string().regex(/^crz_[0-9A-Za-z]{6,40}$/u)
const revisioneOrdine = z.string().refine(eImpronta)
const ordine = z.union([
  z.strictObject({ revisioneOrdine, voce, gruppo: z.enum(['group', 'workspace']), primaDi: voce.nullable() }),
  z.strictObject({ revisioneOrdine, voce: z.literal('group'), gruppo: z.literal('sidebar'),
    primaDi: z.enum(['workspace', 'tools', 'sessions']) }),
])
const id = z.string().regex(/^[A-Za-z0-9._:-]{1,160}$/u)
const uso = z.strictObject({ ...identita, aperturaId: id, esito: z.enum(['completa', 'errore']) })
const differimento = target.extend({ requestId: id })

export function validaRicerca(query = new URLSearchParams()) {
  if ([...query.keys()].some(k => !['filtro', 'q'].includes(k) || query.getAll(k).length !== 1)) return null
  const filtro = query.get('filtro') ?? 'tutte'
  const q = query.get('q') ?? ''
  if (!filtri.includes(filtro) || [...q].length > 120 || !q.isWellFormed()) return null
  return { filtro, q: q.trim() }
}

export function validaComandoGestione(comando, corpo) {
  const schema = comando === 'uso' ? uso : comando === 'non-ora' ? differimento :
    comando === 'impostazioni' ? impostazioni : comando === 'limite' ? limite : comando === 'preferenze' ? preferenze :
    comando === 'aspetto' ? aspetto : comando === 'ordine' ? ordine :
    comando === 'torna' ? ritorno : comando === 'riprova' ? riprova : comando === 'modifica' ? modifica :
    comandi.includes(comando) ? target : null
  return schema?.safeParse(corpo).data ?? null
}

// Politica e richiesta provengono dal registro della sessione e dal manifesto
// verificato. Il corpo HTTP non può né fornire né ampliare l'autorità.
export function improntaPolitica(manifesto, politica) {
  const { richiesta, capacita } = manifesto ?? {}
  if (!richiesta?.sessionId || !richiesta.messageId ||
      !['su-richiesta', 'scrittura-area', 'scrittura-progetto', 'accesso-pieno'].includes(politica?.livelloAccesso) ||
      !Array.isArray(capacita?.legge) || !Array.isArray(capacita.fa) || !Array.isArray(capacita.rete) ||
      capacita.rete.some(x => origineHttps(x) !== x || !x) || controllaCapacitaDichiarate(capacita).length) return null
  return impronta({ politica, richiesta, capacita, catalogo: ID_CATALOGO_CAPACITA })
}
