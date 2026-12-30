import { z } from 'zod'
import { eImpronta, impronta } from './impronte.mjs'

const schema = 'talos.evoluzione.preferenze.v1'
const installazione = '@impostazioni'
const errore = code => { throw Object.assign(new Error(code), { code }) }
const intervalli = [300, 900, 3600]
const limite = z.literal([2, 5, 10])
const globali = z.strictObject({ accesa: z.boolean().optional(), proposte: z.boolean().optional() })
  .refine(v => Object.values(v).some(x => x !== undefined))
const locali = z.strictObject({ mostraHome: z.boolean().optional(), aggiornaOgni: z.literal(intervalli).optional() })
  .refine(v => Object.values(v).some(x => x !== undefined))
const quota = z.strictObject({ limiteGB: limite })
const provenienza = { origine: z.enum(['pc', 'telefono']), dispositivoId: z.string().min(1).optional() }
const evento = z.strictObject({
  schema: z.literal(schema), tipo: z.literal('preferenze.impostazioni'), idCreazione: z.literal(installazione),
  modifiche: z.union([globali, quota]), ...provenienza,
}).refine(e => e.origine === 'telefono' ? !!e.dispositivoId && Object.values(e.modifiche).every(x => x === false)
  : e.dispositivoId === undefined)
const eventoLocale = z.strictObject({
  schema: z.literal(schema), tipo: z.literal('creazione.preferenze'), idCreazione: z.string(),
  versione: z.int().positive(), impronta: z.string().refine(eImpronta), modifiche: locali, ...provenienza,
}).refine(e => e.origine === 'telefono' ? !!e.dispositivoId && e.modifiche.aggiornaOgni === undefined
  : e.dispositivoId === undefined)

// Una preferenza non modifica la ricevuta della versione. La generazione
// cambia a ogni spegnimento, anche se si riaccende prima che arrivi il sì.
export function creaPreferenze({ registro, tetti, disponibile }) {
  function leggiPreferenze(foto = registro.fotografia()) {
    const stato = { schema, accesa: true, proposte: true, generazione: null, revisione: impronta({ schema }) }
    for (const { evento: e, propria } of foto.perId.get(installazione) ?? []) {
      if (!evento.safeParse(e).success) errore('REGISTRO_NON_DISPONIBILE')
      if (e.modifiche.accesa !== undefined && e.modifiche.accesa !== stato.accesa) stato.generazione = propria
      Object.assign(stato, e.modifiche, { revisione: propria })
    }
    return stato
  }

  async function salvaPreferenze({ revisione, modifiche, limiteGB }, { dispositivoId, accesoOra }) {
    const foto = registro.fotografia()
    const stato = leggiPreferenze(foto)
    if (revisione !== stato.revisione) errore('VERSIONE_CAMBIATA')
    if (!stato.accesa && (modifiche?.accesa !== true || modifiche?.proposte !== undefined)) errore('POLITICA_CREAZIONI')
    const e = { schema, tipo: 'preferenze.impostazioni', idCreazione: installazione,
      modifiche: modifiche ?? { limiteGB }, ...(dispositivoId ? { origine: 'telefono', dispositivoId } : { origine: 'pc' }) }
    if (!evento.safeParse(e).success || accesoOra() !== true || disponibile() !== true) errore('POLITICA_CREAZIONI')
    await registro.aggiungi(e, foto)
  }

  function creazioniOperative() {
    try { return disponibile() === true && leggiPreferenze().accesa } catch { return false }
  }
  function proposteConsentite({ giaProposta, letturaEsterna } = {}) {
    try {
      const p = leggiPreferenze()
      return disponibile() === true && p.accesa && p.proposte && giaProposta === false && letturaEsterna === false
    } catch { return false }
  }
  function operazione() {
    try {
      const p = leggiPreferenze()
      if (disponibile() !== true || !p.accesa) return () => false
      return () => {
        try {
          const adesso = leggiPreferenze()
          return disponibile() === true && adesso.accesa && adesso.generazione === p.generazione
        } catch { return false }
      }
    } catch { return () => false }
  }
  function limiteByte(stato = leggiPreferenze()) {
    return stato.limiteGB === undefined ? tetti.magazzinoByte : stato.limiteGB * 1024 ** 3
  }

  function proietta(c) {
    const { riga, dettaglio, righe } = c
    const dati = {}
    for (const { evento: e } of righe) {
      if (e.tipo !== 'creazione.preferenze') continue
      if (!eventoLocale.safeParse(e).success || c.versioneDi(e.versione)?.impronta !== e.impronta)
        errore('REGISTRO_NON_DISPONIBILE')
      Object.assign(dati, e.modifiche)
    }
    const letture = dettaglio.capacita?.legge
    const minimo = Array.isArray(letture) ? Math.max(0, ...letture.map(l => l?.aggiornaOgni ?? 0)) : 0
    const intervallo = minimo > 0 && intervalli.find(n => n >= minimo)
    const home = riga.postiEffettivi.some(p => p.tipo === 'home')
    const preferenze = {
      ...(intervallo && { aggiornaOgni: Math.max(intervallo, dati.aggiornaOgni ?? 0) }),
      ...(home && { mostraHome: dati.mostraHome ?? true }),
    }
    if (preferenze.mostraHome === false) {
      riga.postiEffettivi = riga.postiEffettivi.filter(p => p.tipo !== 'home')
      dettaglio.postiEffettivi = riga.postiEffettivi
    }
    if (intervallo || home) {
      riga.preferenze = dettaglio.preferenze = preferenze
      c.intervallo = intervallo
    }
  }

  async function salvaCreazione(c, modifiche, dispositivoId) {
    const p = c.riga.preferenze
    if (!p || !locali.safeParse(modifiche).success || Object.keys(modifiche).some(k => !Object.hasOwn(p, k)) ||
        (modifiche.aggiornaOgni !== undefined && (dispositivoId || modifiche.aggiornaOgni < c.intervallo)) ||
        !creazioniOperative()) errore('POLITICA_CREAZIONI')
    await registro.aggiungi({ schema, tipo: 'creazione.preferenze', idCreazione: c.id, versione: c.riga.versione,
      impronta: c.riga.impronta, modifiche, ...(dispositivoId ? { origine: 'telefono', dispositivoId } : { origine: 'pc' }) }, c.foto)
  }

  function riepilogo(foto, catalogo, occupazione) {
    const stato = leggiPreferenze(foto)
    const { accesa, proposte, revisione } = stato
    const tetto = limiteByte(stato)
    const { byte, versioniCompresse = 0 } = occupazione
    const disco = { byte, tetto, percentuale: Math.min(100, byte / tetto * 100),
      avviso: byte >= tetto * tetti.avvisoMagazzino, pieno: byte >= tetto, versioniCompresse }
    const attive = catalogo.filter(c => c.riga.statoVisibile === 'ACCESA')
    const preferenze = attive.filter(c => c.riga.preferenze).map(({ riga: r }) => ({
      id: r.id, nome: r.nome, icona: r.icona, versione: r.versione, impronta: r.impronta, revisione: r.revisione, ...r.preferenze,
    }))
    return { schema, revisione, accesa, proposte, proposteEffettive: accesa && proposte, fermate: attive.length, disco, preferenze }
  }
  return Object.freeze({ leggiPreferenze, salvaPreferenze, creazioniOperative, proposteConsentite, operazione,
    limiteByte, proietta, salvaCreazione, riepilogo })
}

export const schemiPreferenze = { globali, locali, limite }
