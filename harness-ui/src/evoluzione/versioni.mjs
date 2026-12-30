import { SCHEMA_EVENTO_GESTIONE, improntaPolitica } from './contratto-gestione.mjs'
import { impronta } from './impronte.mjs'
import { surfaceIdDi } from './compilatore.mjs'
import { validaCreazione } from './validatore.mjs'

const errore = code => { throw Object.assign(new Error(code), { code }) }
const firmaDi = (m, politica) => m?.richiesta && improntaPolitica(m, politica?.(m.richiesta))
const pagina = letta => {
  const componenti = letta?.documento?.createSurface?.components
  return letta?.ok && Array.isArray(componenti) &&
    componenti.filter(c => c?.id === 'root').length === 1 &&
    componenti.some(c => c?.id === 'root' && c.component === 'Pagina')
}

// La firma della politica include il messaggio. Due versioni nella stessa
// conversazione possono provenire da due richieste diverse.
export function valutaRitorno(corrente, v, politicaCreazione) {
  const no = motivo => ({ puoTornare: false, richiedeCarta: false, motivo })
  if (!corrente || corrente === v) return no(null)
  if (v.quarantena) return no('IN_QUARANTENA')
  if (!pagina(v.letta) || !v.ricevuta || !v.hashRicevuta || v.annullata) return no('RICEVUTA_NON_VALIDA')
  const m = v.letta.manifesto
  if (m.richiesta?.sessionId !== corrente.letta.manifesto?.richiesta?.sessionId) return no('ORIGINE_SCONOSCIUTA')
  const firma = firmaDi(m, politicaCreazione)
  if (!firma || !firmaDi(corrente.letta.manifesto, politicaCreazione)) return no('POLITICA_CREAZIONI')
  const richiedeCarta = !!v.daRiapprovare || v.ricevuta.schema !== SCHEMA_EVENTO_GESTIONE ||
    !v.ricevuta.operazioneId || v.ricevuta.improntaPolitica !== firma
  return { puoTornare: true, richiedeCarta, motivo: richiedeCarta ? 'NUOVA_APPROVAZIONE_RICHIESTA' : null }
}

// Si valuta dalla più recente promozione, senza affidarsi ciecamente al
// puntatore ultimaBuona. Il magazzino autonomo del lotto D non ha autorità.
export function selezionaBuona({ id, versione, prima, voci, righe, leggi, politicaCreazione }) {
  if (prima.attiva !== versione) return null
  const guasta = leggi(id, versione)
  const sessionId = guasta.manifesto?.richiesta?.sessionId ?? guasta.richiesta?.sessionId
  const dopo = righe?.slice(righe.findLastIndex(r =>
    ['creazione.ripristinata', 'creazione.attivazioneAnnullata'].includes(r.evento.tipo)) + 1)
  if (righe && (!sessionId || !politicaCreazione)) return null
  for (const voce of voci.toReversed()) {
    const n = voce.versione
    if (voce.tipo !== 'buona' || n === versione || prima.quarantena.includes(n)) continue
    const letta = leggi(id, n)
    if (!letta.ok || letta.vecchia || !letta.documento) continue
    if (!righe) return { versione: n }
    if (!pagina(letta) || letta.manifesto.richiesta?.sessionId !== sessionId) continue
    const r = dopo.findLast(({ evento: e }) => e.tipo === 'creazione.attivata' && e.versione === n)
    if (r?.evento.impronta !== letta.impronta || r.evento.schema !== SCHEMA_EVENTO_GESTIONE ||
        !r.evento.operazioneId) continue
    const firma = firmaDi(letta.manifesto, politicaCreazione)
    if (firma && r.evento.improntaPolitica === firma) {
      return { versione: n, impronta: letta.impronta, hashRicevuta: r.propria, ricevuta: r.evento }
    }
  }
  return null
}

// MIG-RITORNO-01. Storia e registro hanno lo stesso identificativo e lo
// stesso riferimento alla ricevuta. La proiezione verifica entrambi gli
// append prima di riconoscere il passaggio, compreso quello automatico.
export async function ripristinaVersione({ id, da, v, origine, foto, registro, segnaAttiva }) {
  const annulla = origine === 'annulla-attivazione'
  const evento = { schema: SCHEMA_EVENTO_GESTIONE, idCreazione: id,
    tipo: annulla ? 'creazione.attivazioneAnnullata' : 'creazione.attiva',
    versione: v.versione, impronta: v.impronta, origine, da, ricevuta: v.hashRicevuta,
    improntaPolitica: v.ricevuta.improntaPolitica ?? null }
  const operazioneId = impronta({ precedente: foto.ultima, evento })
  await segnaAttiva(id, v.versione, { origine, da, ricevuta: v.hashRicevuta, transizione: operazioneId })
  await registro.aggiungi({ ...evento, operazioneId, transizione: operazioneId }, foto)
}

export async function preparaRiprova({ c, guasta, magazzino, politicaCreazione }) {
  const v = c.versioneDi(guasta.versione)
  if (!v || v.impronta !== guasta.impronta) errore('VERSIONE_CAMBIATA')
  if (v.letta?.ok && v.letta.vecchia) errore('CREAZIONE_VECCHIA')
  if (!c.riga.recupero?.puoRiprovare || c.riga.recupero.da !== v.versione || !v.quarantena ||
      !pagina(v.letta) || !v.ricevuta || v.daRiapprovare || c.candidata) errore('STATO_NON_VALIDO')
  const m = v.letta.manifesto
  const firmaCopia = firmaDi(m, politicaCreazione)
  if (!firmaCopia) errore('POLITICA_CREAZIONI')
  const versione = Math.max(...c.p.versioni.map(x => x.versione)) + 1
  const documento = structuredClone(v.letta.documento)
  const superficie = documento.createSurface
  if (superficie.surfaceId !== undefined) {
    // Una superficie compilata porta l'identità della sua versione. Nessun
    // altro campo del documento può cambiare durante la nuova prova.
    if (typeof superficie.surfaceId !== 'string') errore('STATO_NON_VALIDO')
    const [id, nome, numero, posto, istanza, ...resto] = superficie.surfaceId.split('.')
    if (id !== c.id || !nome || numero !== String(v.versione) || !posto || !/^[0-9]+$/u.test(istanza) || resto.length)
      errore('STATO_NON_VALIDO')
    superficie.surfaceId = surfaceIdDi({ idCreazione: id, superficie: nome, versione, posto, istanza: Number(istanza) })
  }
  // La superficie principale dichiara l'impronta del documento nuovo (con il surfaceId della versione nuova).
  const superfici = Array.isArray(m.superfici)
    ? m.superfici.map(s => (s?.id === 'principale' ? { ...s, documento: impronta(documento) } : s)) : m.superfici
  const manifesto = { ...m, versione, ...(superfici !== undefined && { superfici }), riprovaDi: { versione: v.versione, impronta: v.impronta } }
  let controlli = null
  if (Object.hasOwn(m, 'sorgente')) {
    const esito = validaCreazione({ sorgente: m.sorgente, manifesto,
      superficie: { idCreazione: c.id, id: 'principale', versione } })
    if (!esito.ok || !esito.compilato?.documento || impronta(esito.compilato.documento) !== impronta(documento) ||
        impronta(esito.compilato.letture ?? []) !== impronta(m.letture ?? []) ||
        impronta(esito.compilato.azioni ?? []) !== impronta(m.azioni ?? []) ||
        impronta(esito.analisi?.statoSegreto ?? []) !== impronta(m.provenienza?.statoSegreto ?? []))
      errore('STATO_NON_VALIDO')
    const esiti = esito.esiti ?? []
    controlli = { esito: 'verde', esiti, superati: esiti.filter(e => e.esito === 'ok').length,
      avvisi: esito.avvisi.map(a => String(a.code ?? a.codice ?? a.message ?? a)) }
  }
  const copia = await magazzino.aggiungiVersione(c.id, { manifesto, documento })
  const letta = magazzino.ispezionaVersione(c.id, versione)
  if (!pagina(letta) || letta.impronta !== copia.impronta || impronta(letta.documento) !== impronta(documento))
    errore('REGISTRO_NON_DISPONIBILE')
  return { copia, controlli, firmaCopia }
}
