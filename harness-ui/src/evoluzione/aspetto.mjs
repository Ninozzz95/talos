import { z } from 'zod'
import { impronta } from './impronte.mjs'

const schema = 'talos.evoluzione.aspetto.v1'
const errore = code => { throw Object.assign(new Error(code), { code }) }
const variazioni = z.strictObject({
  nome: z.string().trim().min(1).max(40).refine(s => s.isWellFormed() &&
    !/[<>\p{Cc}\p{Bidi_Control}]/u.test(s)).optional(),
  icona: z.enum(['rocket', 'coin', 'book', 'server', 'train', 'calc', 'grid', 'clock']).optional(),
  posto: z.enum(['group', 'workspace', 'homeOnly', 'chatTile', 'page']).optional(),
}).refine(v => Object.values(v).some(x => x !== undefined))
const gruppi = ['group', 'workspace']
const voce = p => ['voce', 'voce-barra', 'barra'].includes(p?.tipo) && (!p.luogo || p.luogo === 'talos:barra')

export function validaAspetto(dati) {
  return variazioni.safeParse(dati).data ?? null
}

// L'aspetto appartiene alla persona. L'originale e i riferimenti approvati
// alle singole superfici restano nel manifesto, anche quando si toglie la voce.
export function proiettaAspetto({ id, nome, icona, posti }, righe) {
  const campi = {}
  let ultima = null
  for (const { evento, propria } of righe) {
    if (evento.schema !== schema || !evento.modifiche) continue
    const dati = validaAspetto(evento.modifiche)
    if (!dati) errore('REGISTRO_NON_DISPONIBILE')
    Object.assign(campi, dati)
    ultima = propria
  }
  const lancio = posti.find(voce)
  const pagina = posti.find(p => p?.tipo === 'pagina' && !p.luogo)
  const gruppo = lancio?.gruppo === 'workspace' ? 'workspace' : 'group'
  // Una pagina delle prime versioni si apriva dalla barra anche senza una
  // voce esplicita. Una scelta successiva di «pagina» toglie quel collegamento.
  const posto = campi.posto ?? (lancio || pagina ? gruppo :
    posti.some(p => p?.tipo === 'home') ? 'homeOnly' : posti.some(p => p?.tipo === 'chat') ? 'chatTile' : null)
  const effettivi = posti.filter(p => !voce(p))
  if (gruppi.includes(posto)) {
    const implicita = !lancio && !campi.posto
    const apre = pagina?.superficie ? { apre: { superficie: pagina.superficie } } : {}
    effettivi.unshift({ ...(lancio ?? apre), tipo: 'voce', gruppo: posto, ...(implicita && { implicita: true }) })
  } else if (campi.posto) {
    const tipo = { homeOnly: 'home', chatTile: 'chat', page: 'pagina' }[posto]
    const superficie = lancio?.apre?.superficie ?? lancio?.superficie ?? pagina?.superficie
    if (!effettivi.some(p => p?.tipo === tipo)) effettivi.unshift({ tipo, ...(superficie && { superficie }) })
  }
  const aspetto = { nome: campi.nome ?? nome, icona: campi.icona ?? icona, posto }
  return { aspetto, nome: aspetto.nome, icona: aspetto.icona, postiEffettivi: effettivi,
    revisioneAspetto: impronta({ id, ultima }) }
}

export async function applicaAspetto(registro, foto, c, modifiche, dispositivoId, posizione) {
  const evento = {
    schema, tipo: posizione ? 'aspetto.ordinato' : 'aspetto.modificato',
    idCreazione: c?.id ?? '@barra',
    ...(c && { versione: c.versione, impronta: c.impronta }),
    ...(modifiche && { modifiche }), ...posizione,
    ...(dispositivoId ? { origine: 'telefono', dispositivoId } : { origine: 'pc' }),
  }
  await registro.aggiungi(evento, foto)
}

// Il registro verificato è indicizzato per creazione. Il numero progressivo
// individua l'ultimo ordine globale senza dipendere dall'orologio. Uno
// spostamento tra gruppi scrive ordine e nuovo posto nella stessa riga.
export function ordinaVoci(foto, righe, movimento) {
  let numeroOrdine = 0, salvato
  for (const righeId of foto.perId.values()) {
    for (const { evento } of righeId) {
      if (evento.schema === schema && evento.numeroOrdine > numeroOrdine) {
        numeroOrdine = evento.numeroOrdine
        salvato = evento.ordine
      }
    }
  }
  const ordine = { primaDi: salvato?.primaDi ?? 'sessions' }
  const visibili = new Set(righe.filter(c => c.statoVisibile === 'ACCESA').map(c => c.id))
  for (const gruppo of gruppi) {
    const candidati = new Set(righe.filter(c => c.aspetto.posto === gruppo).map(c => c.id))
    const presenti = (salvato?.[gruppo] ?? []).filter(id => candidati.delete(id))
    ordine[gruppo] = [...presenti, ...candidati]
  }
  const attivo = { primaDi: ordine.primaDi }
  for (const gruppo of gruppi) attivo[gruppo] = ordine[gruppo].filter(id => visibili.has(id))
  const identita = righe.filter(c => gruppi.includes(c.aspetto.posto)).map(c => [c.id, c.impronta, c.statoVisibile])
  const revisioneOrdine = impronta({ numeroOrdine, ordine, identita })
  if (!movimento) return { ordine: attivo, revisioneOrdine }
  if (movimento.revisioneOrdine !== revisioneOrdine) errore('VERSIONE_CAMBIATA')
  const { gruppo, voce: id, primaDi } = movimento
  if (gruppo === 'sidebar') {
    if (!attivo.group.length) errore('STATO_NON_VALIDO')
    ordine.primaDi = primaDi
  } else {
    if (!gruppi.some(k => attivo[k].includes(id)) || id === primaDi ||
        (primaDi !== null && !attivo[gruppo].includes(primaDi))) errore('STATO_NON_VALIDO')
    for (const k of gruppi) ordine[k] = ordine[k].filter(voce => voce !== id)
    const elenco = ordine[gruppo]
    elenco.splice(primaDi === null ? elenco.length : elenco.indexOf(primaDi), 0, id)
  }
  return { numeroOrdine: numeroOrdine + 1, ordine }
}
