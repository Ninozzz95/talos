// A complete `talos.evoluzione.creazione.v1` manifest for tests that save straight into the store.
// The store fills `id`, `versione`, `precedente` and `impronte`; everything else is the caller's.
// `campi` overrides the defaults; `richiesta: null` makes a creation without a request.
import { SCHEMA_DEL_MANIFESTO } from '../../src/evoluzione/schema.mjs'
import { impronta, improntaDiTesto } from '../../src/evoluzione/impronte.mjs'
import { ID_CATALOGO_BASE } from '../../src/evoluzione/catalogo-base.mjs'
import { ID_CATALOGO_CAPACITA } from '../../src/evoluzione/capacita.mjs'
import { VERSIONE_DEL_COMPILATORE } from '../../src/evoluzione/compilatore.mjs'

export const RICHIESTA_DI_PROVA = Object.freeze({ sessionId: 'mia', messageId: 'giro1' })

export function manifestoV1(campi = {}, documento) {
  const { richiesta: data = RICHIESTA_DI_PROVA, origine, capacita, superfici: date, ...resto } = campi
  // A request that names only the chat gets the default turn, so it passes the v1 RICHIESTA shape.
  const richiesta = data === null ? null : { messageId: RICHIESTA_DI_PROVA.messageId, ...data }
  const surfaceId = documento?.createSurface?.surfaceId
  const superfici = typeof surfaceId === 'string'
    ? [{ id: 'principale', sorgente: improntaDiTesto(typeof resto.sorgente === 'string' ? resto.sorgente : ''),
        documento: impronta(documento), compilatore: VERSIONE_DEL_COMPILATORE }]
    : []
  // A secondary surface written by a test without sorgente or compilatore gets the empty-source defaults.
  const complete = Array.isArray(date)
    ? date.map((x) => ({ sorgente: improntaDiTesto(''), compilatore: VERSIONE_DEL_COMPILATORE, ...x }))
    : superfici
  return {
    schema: SCHEMA_DEL_MANIFESTO,
    protocollo: { tep: '1.0', a2ui: '1.0', catalogo: ID_CATALOGO_BASE, capacita: ID_CATALOGO_CAPACITA },
    gradino: 'L0',
    origine: origine ?? { tipo: 'fatta-qui', richiesta: richiesta === null ? null : { ...richiesta },
      autore: { modello: null, costruttore: null }, importataDa: null },
    testi: {}, posti: [], ritocchi: [], componentiDellaPersona: [], superfici: complete,
    capacita: { legge: [], fa: [], rete: [], ...capacita },
    tetti: { statoPrivatoByte: 1024 ** 2, lettureInsieme: 4 },
    prove: { fascicolo: null, esito: 'verde', controlli: 0 },
    firma: null,
    ...(richiesta !== null && { richiesta: { ...richiesta } }),
    ...resto,
  }
}

/** Saves through the real store a test manifest written in the old short form, completed as a v1 manifest. */
export async function salvaV1(magazzino, id, { manifesto = {}, documento } = {}) {
  return await magazzino.aggiungiVersione(id, { manifesto: manifestoV1(manifesto, documento), documento })
}
