// @ts-check
/*
 * La scelta della persona su Evolution, letta all'avvio, e la porta minima da spenta (0.2.10). Lo carica solo `avvio-desktop.mjs`, e solo
 * a costante del codice accesa: con la costante spenta questo file non si legge nemmeno.
 * Regola: profilo nuovo ⇒ accesa; spenta dalla persona ⇒ spenta anche al riavvio; scelta rotta o illeggibile ⇒ SPENTA, con l'avviso.
 */
import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { creaPreferenze } from './preferenze.mjs'
import { creaRegistro } from './registro.mjs'
import { PREFISSO_ROTTE_CREAZIONI } from './rotte.mjs'
import { TETTI } from './tetti.mjs'

export const SCHEMA_ACCENSIONE = 'talos.evoluzione.accensione.v1'
const richiesta = z.strictObject({ revisione: z.string().min(1), modifiche: z.strictObject({ accesa: z.boolean() }) })
const rifiuto = (stato, code) => ({ stato, errore: { code } })

/** Il tipo di ciò che sta sul disco; solo «non esiste» è `null`, ogni altro errore risale (illeggibile, mai «profilo nuovo»). */
function trova(percorso) {
  try { return lstatSync(percorso) } catch (e) {
    if (e?.code === 'ENOENT') return null
    throw e
  }
}

/**
 * Il registro manca, o c'è ma è vuoto, e le creazioni ci sono: la scelta è persa. Non è un profilo nuovo. Il file vuoto da solo non
 * basta: TALOS stesso lo lascia quando la primissima scrittura si interrompe (`aggiungiRigaAsincrona` lo apre prima della riga).
 * Limite: se sparisce l'ultima riga intera, la catena resta buona e vale la scelta di prima; da qui non si può vedere.
 */
const senzaRighe = file => (trova(file)?.size ?? 0) === 0
const restiDiCreazioni = cartella => ['creazioni', 'oggetti'].some(nome =>
  trova(join(cartella, nome)) !== null && readdirSync(join(cartella, nome)).length > 0)

function apri(cartellaDati) {
  const registro = creaRegistro({ cartellaDati })
  return { registro, preferenze: creaPreferenze({ registro, tetti: TETTI, disponibile: () => true }) }
}

/**
 * Legge senza scrivere niente. `avviso`: null, 'interrotta' (ultima scrittura a metà: riaccendere la ripara) o 'illeggibile'.
 * @param {unknown} cartellaDati
 * @returns {{ accesa: boolean, avviso: null | 'interrotta' | 'illeggibile', revisione: string | null }}
 */
export function leggiAccensione(cartellaDati) {
  const spenta = avviso => ({ accesa: false, avviso, revisione: null })
  if (typeof cartellaDati !== 'string' || cartellaDati.trim() === '') return spenta(null)
  try {
    if (!trova(cartellaDati)?.isDirectory()) return spenta(null)
    const cartella = join(cartellaDati, 'evoluzione')
    if (trova(cartella) !== null && senzaRighe(join(cartella, 'registro.jsonl')) && restiDiCreazioni(cartella)) return spenta('illeggibile')
    const { registro, preferenze } = apri(cartellaDati)
    const foto = registro.fotografia()
    const { accesa, revisione } = preferenze.leggiPreferenze(foto)
    if (foto.troncata) return { accesa: false, avviso: 'interrotta', revisione }
    return { accesa: accesa === true, avviso: null, revisione }
  } catch { return spenta('illeggibile') }
}

/**
 * La porta da spenta: dice lo stato e salva la scelta, nient'altro (niente elenco, letture, azioni, attrezzo del modello, telefono).
 * Vale solo dalla finestra del PC. Riaccendere vale dal prossimo avvio di TALOS: le porte si registrano una volta, prima del server.
 * @param {{ cartellaDati: string }} opzioni
 */
export function creaPorteDaSpenta({ cartellaDati }) {
  const rotta = PREFISSO_ROTTE_CREAZIONI + '/gestione/impostazioni'
  const stato = () => ({ schema: SCHEMA_ACCENSIONE, ...leggiAccensione(cartellaDati), finestraPC: true })
  async function rispondi({ method, percorso, corpo, daFinestraPC, dispositivoId } = /** @type {any} */ ({})) {
    if (percorso !== rotta) return { stato: 404 }
    if (method !== 'GET' && method !== 'POST') return { stato: 405, allow: 'GET, POST' }
    if (daFinestraPC !== true || dispositivoId !== undefined) return rifiuto(403, 'SOLO_SU_QUESTO_PC')
    if (method === 'GET') return { stato: 200, dati: stato() }
    const letto = richiesta.safeParse(corpo)
    if (!letto.success) return rifiuto(400, 'GESTIONE_NON_VALIDA')
    const prima = leggiAccensione(cartellaDati)
    if (prima.avviso === 'illeggibile') return rifiuto(503, 'REGISTRO_NON_DISPONIBILE')
    const { revisione, modifiche } = letto.data
    if (revisione !== prima.revisione) return rifiuto(409, 'VERSIONE_CAMBIATA')
    /* già come chiesto: niente riga in più. L'ultima riga a metà invece si ripara riscrivendo la scelta */
    if (prima.avviso === null && prima.accesa === modifiche.accesa) return { stato: 200, dati: stato() }
    try {
      await apri(cartellaDati).preferenze.salvaPreferenze({ revisione, modifiche }, { accesoOra: () => true })
    } catch (e) {
      const code = e?.code
      return code === 'VERSIONE_CAMBIATA' ? rifiuto(409, code) : code === 'POLITICA_CREAZIONI' ? rifiuto(403, code)
        : rifiuto(503, 'REGISTRO_NON_DISPONIBILE')
    }
    return { stato: 200, dati: stato() }
  }
  return {
    acceso: true,
    perHttp: { creazioni: { prefisso: PREFISSO_ROTTE_CREAZIONI, rispondi, accesoOra: () => true, operativeOra: () => false } },
    /* il registro delle Creazioni non lo scrive mai il modello, nemmeno da spenta: ci sta scritta la scelta della persona */
    perNucleo: { maiScrivibili: [join(cartellaDati, 'evoluzione')] },
    perRemoto: {},
  }
}
