import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { impronta } from './impronte.mjs'
import { SCHEMA_EVENTO_GESTIONE, SCHEMA_GESTIONE, improntaPolitica } from './contratto-gestione.mjs'
import { passaggio, passaggioDellaCreazione } from './stati.mjs'
import { preparaRiprova, ripristinaVersione, valutaRitorno } from './versioni.mjs'
import { proiettaCarta } from './carta.mjs'
import { applicaAspetto, ordinaVoci, proiettaAspetto } from './aspetto.mjs'
import { eventoDellaCreazione } from './consegna.mjs'
import { idEliminati, segnaDaRipulire, togliFile } from './eliminazione.mjs'

const pc = { chi: 'persona', daFinestraPC: true }
const stati = new Map([
  ['creazione.controllata', 'CONTROLLATA'], ['creazione.anteprima', 'IN_ANTEPRIMA'],
  ['creazione.inAttesa', 'IN_ATTESA'], ['creazione.scartata', 'SCARTATA'],
  ['creazione.approvazioneFallita', 'CONTROLLATA'],
])
const normalizza = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const filtroDi = c => ({ ACCESA: 'accese', SPENTA: 'spente', GUASTA: 'spente', DA_ATTIVARE: 'daAttivare', ARCHIVIATA: 'archiviate' })[c.statoVisibile]
const errore = codice => { throw Object.assign(new Error(codice), { code: codice }) }
const identica = (e, v) => e?.versione === v.versione && e.impronta === v.impronta

export function filtraCreazioni(creazioni, { filtro, q }) {
  const testo = normalizza(q)
  return creazioni.filter(c => (filtro === 'tutte' || filtro === filtroDi(c)) && normalizza(c.nome).includes(testo))
}

export function contaCreazioni(creazioni) {
  const conteggi = { tutte: creazioni.length, accese: 0, daAttivare: 0, spente: 0, archiviate: 0 }
  for (const c of creazioni) conteggi[filtroDi(c)]++
  return conteggi
}

export function verificaRiaccensione(v, politica) {
  if (!v?.letta.ok || v.letta.vecchia || !v.letta.documento || !v.ricevuta || v.daRiapprovare || v.quarantena) return false
  const adesso = improntaPolitica(v.letta.manifesto, politica)
  return !!adesso && v.ricevuta.improntaPolitica === adesso
}

function richiestaDi(m) {
  const r = m?.richiesta ?? m?.origine?.richiesta
  return typeof r?.sessionId === 'string' && r.sessionId && typeof r.messageId === 'string' && r.messageId
    ? { sessionId: r.sessionId, messageId: r.messageId } : null
}

// Stesso titolo della barra. Si risolvono solo puntatori locali ai dati
// congelati, senza eseguire azioni o interrogare fonti della creazione.
function nomeDi({ manifesto: m, documento }, id) {
  const superficie = documento?.createSurface
  const root = superficie?.components?.find?.(c => c?.id === 'root')
  let titolo = root?.titolo
  const path = titolo?.['@path']
  if (typeof path === 'string' && path.startsWith('/')) {
    titolo = superficie.dataModel
    for (const pezzo of path.slice(1).split('/')) {
      const k = pezzo.replaceAll('~1', '/').replaceAll('~0', '~')
      if (titolo == null || !Object.hasOwn(titolo, k)) { titolo = null; break }
      titolo = titolo[k]
    }
  }
  return [m?.nome, titolo, m?.intento, id].find(s => typeof s === 'string' && s.trim()).trim()
}

function dettaglioVersione(v, attiva, ritorno) {
  const statoVersione = v.quarantena ? 'IN_QUARANTENA' : v.ricevuta && !v.annullata
    ? v.versione === attiva ? 'ATTIVA' : 'SOSTITUITA' : v.stato ?? 'ROTTA'
  const descrizione = v.letta.manifesto?.descrizione ?? v.letta.manifesto?.intento
  const m = v.letta.manifesto
  const variazioni = Array.isArray(m?.variazioni) ? m.variazioni.filter(x => typeof x === 'string') :
    typeof m?.descrizione === 'string' ? [m.descrizione] : []
  return { versione: v.versione, impronta: v.impronta, creataIl: v.creataIl, statoVersione,
    attivataIl: v.attivataIl ?? null, primaAttivataIl: v.primaAttivataIl ?? null, variazioni, ...ritorno,
    buona: v.buona && !v.quarantena, apertureRiuscite: v.aperture.size,
    descrizione: typeof descrizione === 'string' ? descrizione : null, approvata: !!v.ricevuta }
}

// MIG-GESTIONE-01. Solo le ricevute concedono autorità. Il puntatore nella
// storia può sopravvivere a uno spegnimento o precedere un append interrotto.
export function proiettaCreazione({ id, righe, storia, magazzino, tetti, politicaCreazione }) {
  const p = magazzino.puntatori(id, storia)
  if (!p.versioni.length || righe.some(r => r.evento.tipo === 'creazione.eliminata')) return null
  const versioni = new Map()
  let problema = storia.scartate ? 'STORIA_NON_VALIDA' : null
  for (const voce of p.versioni) {
    const n = voce.versione
    if (versioni.has(n) || n < 1) problema = 'STORIA_NON_VALIDA'
    const letta = magazzino.ispezionaVersione(id, n, voce)
    versioni.set(n, { versione: n, impronta: voce.manifesto, creataIl: voce.ora, letta,
      quarantena: p.quarantena.includes(n), buona: false, aperture: new Set(), errori: [], tentativi: new Map() })
  }
  let accesa = false, archiviataIl = null, ripristinata = false, ultimoUso = null, ultima = null, ultimaAttivata = null
  let ritornoAutomatico = null, guasta = null, puntatore = null, precedente = null, guasto = null
  // MIG-RITORNO-01. Un append interrotto su uno dei due file non può
  // trasformare un vecchio consenso in una nuova attivazione.
  const transizioni = righe.filter(r => r.evento.transizione)
  let indice = 0
  for (const voce of storia.voci) {
    if (voce.tipo === 'buona' && versioni.has(voce.versione)) {
      const v = versioni.get(voce.versione)
      v.buonaPersistita = true
      v.buona = true
    }
    if (voce.tipo === 'quarantena' && voce.versione === puntatore) {
      guasta = voce.versione
      guasto = voce
      ritornoAutomatico = null
    }
    if (voce.transizione) {
      const e = transizioni[indice++]?.evento
      const tipo = voce.tipo === 'annullata' ? 'creazione.attivazioneAnnullata' :
        voce.origine === 'carta' ? 'creazione.attivata' : 'creazione.attiva'
      if (!e || voce.transizione !== e.transizione || e.tipo !== tipo || e.versione !== voce.versione ||
          e.ricevuta !== voce.ricevuta || e.da !== voce.da || e.origine !== voce.origine ||
          (e.da != null && e.da !== puntatore)) problema = 'RICEVUTA_NON_VALIDA'
    } else if (voce.tipo === 'annullata' || voce.origine === 'ritorno') problema = 'RICEVUTA_NON_VALIDA'
    if (voce.tipo === 'annullata') {
      puntatore = null
      precedente = null
      ritornoAutomatico = null
      guasto = null
    }
    if (voce.tipo === 'attiva') {
      if (puntatore !== voce.versione) {
        precedente = puntatore
        const destinazione = versioni.get(voce.versione)
        if (destinazione) {
          destinazione.primaAttivataIl ??= voce.ora
          destinazione.attivataIl = voce.ora
        }
      }
      puntatore = voce.versione
      ritornoAutomatico = voce.origine === 'ritorno-automatico' && guasta != null
        ? { da: guasta, a: voce.versione, ora: voce.ora } : null
      if (!ritornoAutomatico) guasto = null
      guasta = null
    }
  }
  if (indice !== transizioni.length) problema = 'RICEVUTA_NON_VALIDA'
  for (const { evento: e, ora, propria } of righe) {
    if (!e.tipo?.startsWith('creazione.')) continue
    const v = versioni.get(e.versione)
    if (e.schema === SCHEMA_EVENTO_GESTIONE && (!v || !identica(e, v))) {
      problema = 'RICEVUTA_NON_VALIDA'
      continue
    }
    if (e.tipo === 'creazione.uso') {
      if (!v || !identica(e, v) || !v.ricevuta || v.tentativi.has(e.aperturaId)) continue
      v.tentativi.set(e.aperturaId, e.esito)
      if (e.esito === 'completa') {
        ultimoUso = ora
        v.aperture.add(e.aperturaId)
        if (v.aperture.size >= tetti.caricamentiPerBuona) v.buona = true
      } else if (e.esito === 'errore') v.errori.push(Date.parse(ora))
      continue
    }
    ultima = propria
    if (e.tipo === 'creazione.attivata') {
      if (!v || !identica(e, v)) { problema = 'RICEVUTA_NON_VALIDA'; continue }
      if (v.letta.ok) v.ricevuta = e
      v.hashRicevuta = propria
      v.annullata = false
      v.daRiapprovare = false
      ripristinata = false
      ultimaAttivata = e.versione
      accesa = true
    } else if (e.tipo === 'creazione.attivazioneAnnullata') {
      if (!e.transizione || !v?.hashRicevuta || v.hashRicevuta !== e.ricevuta || e.versione !== ultimaAttivata)
        problema = 'RICEVUTA_NON_VALIDA'
      else {
        v.annullata = true
        v.daRiapprovare = true
        v.stato = 'IN_ATTESA'
        ultimaAttivata = null
        accesa = false
      }
    } else if (e.tipo === 'creazione.attiva') {
      const precedenteLotto = e.origine === 'ritorno-automatico' && !e.transizione && !e.schema
      if (!v?.hashRicevuta || v.daRiapprovare || !accesa || e.da !== ultimaAttivata ||
          (!precedenteLotto && (!e.transizione || v.hashRicevuta !== e.ricevuta ||
            !e.improntaPolitica || (v.ricevuta && e.improntaPolitica !== v.ricevuta.improntaPolitica) ||
            !['ritorno', 'ritorno-automatico'].includes(e.origine))))
        problema = 'RICEVUTA_NON_VALIDA'
      else ultimaAttivata = e.versione
    } else if (e.tipo === 'creazione.spenta') accesa = false
    else if (e.tipo === 'creazione.archiviata') archiviataIl = ora
    else if (e.tipo === 'creazione.ripristinata') {
      if (!archiviataIl || e.schema !== SCHEMA_EVENTO_GESTIONE) { problema = 'RICEVUTA_NON_VALIDA'; continue }
      archiviataIl = null
      accesa = false
      ripristinata = true
      // La ricevuta rimane nello storico della versione, ma non autorizza più l'uso.
      for (const versione of versioni.values()) if (versione.ricevuta) versione.daRiapprovare = true
    } else if (e.tipo === 'creazione.riaccesa') {
      if (!v?.ricevuta || v.daRiapprovare || !identica(e, v) || !e.improntaPolitica || e.improntaPolitica !== v.ricevuta.improntaPolitica)
        problema = 'RICEVUTA_NON_VALIDA'
      else accesa = true
    } else if (v && stati.has(e.tipo) && (!e.impronta || identica(e, v))) {
      v.stato = stati.get(e.tipo)
      if (e.controlli) v.controlli = e.controlli
      if (e.tipo === 'creazione.controllata' && e.schema === SCHEMA_EVENTO_GESTIONE &&
          typeof e.testoRichiesta === 'string') v.testoRichiesta = e.testoRichiesta
      const origine = v.letta.manifesto?.riprovaDi
      if (e.tipo === 'creazione.controllata' && e.schema === SCHEMA_EVENTO_GESTIONE && origine &&
          identica(e.riprovaDi, origine)) v.copiaControllata = true
    }
  }
  const elenco = [...versioni.values()]
  // Una copia il cui append del controllo è mancato resta ispezionabile,
  // ma non diventa una bozza riprendibile dopo un riavvio.
  for (const v of elenco) {
    if (v.letta.manifesto?.riprovaDi && !v.copiaControllata) v.stato = 'ROTTA'
  }
  const ultimaVersione = elenco.at(-1)
  const corrente = versioni.get(p.attiva)
  // Un puntatore di ripiego scritto prima dell'aggiornamento non concede
  // l'autorità persa al ripristino, neppure se la versione era buona.
  if (p.attiva !== null && (!corrente?.ricevuta || corrente.quarantena || (accesa && corrente.daRiapprovare) ||
      (ritornoAutomatico && !corrente.buona) || ultimaAttivata !== p.attiva)) problema ??= 'RICEVUTA_NON_VALIDA'
  const rotta = !corrente && guasta != null
  const candidata = (!ultimaVersione.ricevuta || ultimaVersione.annullata) && !ultimaVersione.quarantena &&
    !['SCARTATA', 'ROTTA'].includes(ultimaVersione.stato) &&
    ultimaVersione.letta.ok && ultimaVersione.letta.documento?.createSurface?.components?.some(c => c?.id === 'root' && c.component === 'Pagina') &&
    richiestaDi(ultimaVersione.letta.manifesto) && ultimaVersione.versione !== p.attiva && !archiviataIl
    ? ultimaVersione : null
  if (candidata) candidata.stato ??= 'CONTROLLATA'
  const scelta = corrente ?? candidata ?? versioni.get(guasta) ?? ultimaVersione
  if (!scelta.letta.ok) problema ??= scelta.letta.codice
  const m = scelta.letta.manifesto ?? {}
  const richiesta = richiestaDi(m)
  const politica = richiesta && politicaCreazione?.(richiesta)
  const stato = archiviataIl ? 'ARCHIVIATA' : accesa && corrente && !problema ? 'ACCESA' : 'SPENTA'
  const statoVisibile = archiviataIl ? stato : rotta || problema ? 'GUASTA' :
    !ripristinata && !ultimaAttivata && candidata ? 'DA_ATTIVARE' : stato
  const revisione = impronta({ id, ultima, puntatori: p })
  const daRivedere = !archiviataIl && corrente?.daRiapprovare ? corrente : null
  const riprendibile = candidata && richiestaDi(candidata.letta.manifesto)
  const ultimaBuona = corrente?.buona && !corrente.buonaPersistita && !corrente.quarantena
    ? corrente.versione : p.ultimaBuona
  const icona = m.icona ?? m.posti?.find?.(p => p.icona)?.icona
  const versioniVisibili = elenco.map(v => dettaglioVersione(v, p.attiva,
    valutaRitorno(stato === 'ACCESA' ? corrente : null, v, politicaCreazione)))
  const ritornoDisponibile = versioniVisibili.find(v => v.versione === precedente && v.puoTornare)?.versione ?? null
  const guastaDaProvare = versioni.get(guasto?.versione)
  const origineGuasta = guastaDaProvare?.letta.manifesto
  const recupero = guasto ? {
    da: guasto.versione, a: ritornoAutomatico?.a ?? null, ora: guasto.ora, motivo: guasto.motivo,
    puoRiprovare: !!(!problema && !archiviataIl && !ripristinata && !candidata &&
      (stato === 'ACCESA' || rotta) && guasto.motivo === 'errori-del-disegnatore' &&
      guastaDaProvare?.ricevuta && !guastaDaProvare.daRiapprovare &&
      origineGuasta?.richiesta?.sessionId === richiesta?.sessionId && richiesta &&
      improntaPolitica(origineGuasta, politicaCreazione?.(origineGuasta.richiesta))),
  } : null
  const riga = {
    id, nome: nomeDi(scelta.letta, id),
    icona: typeof icona === 'string' ? icona.replace(/^i-/u, '') : 'grid', posti: Array.isArray(m.posti) ? m.posti : [],
    stato, statoVisibile, versione: scelta.versione, impronta: scelta.impronta, revisione,
    ritornoDisponibile, recupero, richiesta, buona: scelta.buona && !scelta.quarantena,
    attiva: p.attiva, inAttesa: candidata?.versione ?? null, ultimaBuona, quarantena: p.quarantena,
    apertureRiuscite: scelta.aperture.size, sogliaBuona: tetti.caricamentiPerBuona, ritornoAutomatico, ultimoUso, archiviataIl,
    puoRiaccendere: statoVisibile === 'SPENTA' && verificaRiaccensione(corrente, politica),
    puoRiprendere: !problema && !!((daRivedere && improntaPolitica(m, politica)) ||
      (riprendibile && improntaPolitica(candidata.letta.manifesto, politicaCreazione?.(riprendibile)))),
    problema: problema ?? (rotta ? 'GUASTA' : null),
  }
  const ordine = elenco[0].letta.manifesto?.ordine
  Object.assign(riga, proiettaAspetto(riga, righe))
  return { id, righe, p, riga, corrente, candidata, daRivedere, scelta, abilitata: accesa && !archiviataIl,
    versioneDi: n => versioni.get(n),
    ordine: Number.isSafeInteger(ordine) ? ordine : Infinity, creataIl: elenco[0].creataIl,
    dettaglio: { ...riga, versioni: versioniVisibili,
      capacita: m.capacita ?? { legge: [], fa: [], rete: [] }, richiesta, controlli: scelta.controlli ?? null } }
}

// Nessuna attesa tra lettura e append. Le carte riaprono una nuova
// sezione sincrona dopo il sì, rileggendo versione, politica e interruttore.
async function comandoDellaGestione({ fotografia, uso, impostazioni, scrivi, eliminaArchivioConfermato, registro, magazzino, preferenze, submit, inSottofondo, attendiLaPersona }, id, azione, corpo, porte) {
  const { politicaCreazione, accesoOra, richiediRipresaCreazione, differisciCreazione } = porte
  const c = fotografia(id, politicaCreazione)
  if (!c) errore('NOT_FOUND')
  const { riga, candidata, corrente } = c
  const ripresa = ['non-ora', 'riprendi'].includes(azione)
  // Un aggiornamento differito può coesistere con la versione da riapprovare.
  const daRiprendere = candidata?.versione === corpo.versione ? candidata : c.daRivedere ?? candidata
  const v = ripresa ? daRiprendere : c.scelta
  if (!v) errore('RIPRESA_NON_DISPONIBILE')
  if (!identica(corpo, v) || (azione !== 'uso' && corpo.revisione !== riga.revisione)) errore('VERSIONE_CAMBIATA')
  if (riga.problema && riga.problema !== 'GUASTA') errore('STATO_NON_VALIDO')
  // Una creazione vecchia (senza v1) non si usa, non si riprova e non si riaccende: va rifatta (giudice 16/12 09:32).
  const vecchia = (x) => !!x?.letta?.ok && x.letta.vecchia === true
  if (['uso', 'riprova', 'riprendi', 'riaccendi', 'preferenze'].includes(azione) && vecchia(v)) errore('CREAZIONE_VECCHIA')
  if (azione === 'riprova' && vecchia(c.versioneDi(corpo.guasta?.versione))) errore('CREAZIONE_VECCHIA')
  if (azione === 'torna' && vecchia(c.versioneDi(corpo.destinazione?.versione))) errore('CREAZIONE_VECCHIA')
  const m = v.letta.manifesto
  const richiesta = richiestaDi(m)
  const politicaOra = () => richiesta && politicaCreazione?.(richiesta)
  const politica = politicaOra()
  const firma = improntaPolitica(m, politica)
  if (!firma || !accesoOra()) errore('POLITICA_CREAZIONI')
  const valida = () => accesoOra() === true && improntaPolitica(m, politicaOra()) === firma
  const dati = { improntaPolitica: firma }
  const accesa = riga.stato === 'ACCESA'
  if (azione === 'uso') {
    if (!accesa || v !== corrente) errore('STATO_NON_VALIDO')
    return await uso(c, corpo, politicaCreazione, accesoOra)
  }
  if (azione === 'preferenze') {
    if (!accesa || !verificaRiaccensione(corrente, politica) || !valida()) errore('POLITICA_CREAZIONI')
    await preferenze.salvaCreazione(c, corpo.modifiche, porte.dispositivoId)
    return { creazione: fotografia(id, politicaCreazione).dettaglio, preferenze: (await impostazioni(porte)).preferenze }
  }
  if (azione === 'aspetto') {
    if (corpo.revisioneAspetto !== riga.revisioneAspetto) errore('VERSIONE_CAMBIATA')
    if (!['ACCESA', 'SPENTA', 'DA_ATTIVARE'].includes(riga.statoVisibile)) errore('STATO_NON_VALIDO')
    if (!valida()) errore('POLITICA_CREAZIONI')
    await applicaAspetto(registro, c.foto, riga, corpo.modifiche, porte.dispositivoId)
    return { creazione: fotografia(id, politicaCreazione).dettaglio }
  }
  if (azione === 'modifica') {
    if (!accesa || !valida()) errore('STATO_NON_VALIDO')
    const versioneProssima = Math.max(...c.p.versioni.map(x => x.versione)) + 1
    const esito = porte.modificaCreazione?.(richiesta, { id, versione: v.versione, impronta: v.impronta,
      revisione: riga.revisione, testo: corpo.testo })
    if (!esito?.ok) errore('STATO_NON_VALIDO')
    return { id, sessionId: richiesta.sessionId, versioneProssima }
  }
  if (azione === 'riprova') {
    if (!valida()) errore('POLITICA_CREAZIONI')
    const { copia, controlli, firmaCopia } = await preparaRiprova({ c, guasta: corpo.guasta, magazzino, politicaCreazione })
    await scrivi(c, 'controllata', copia, { riprovaDi: corpo.guasta, improntaPolitica: firmaCopia, controlli })
    return { id, versioneProssima: copia.versione, origine: corpo.guasta.versione }
  }
  if (azione === 'torna' || azione === 'annulla-attivazione') {
    if (!accesa || !corrente || !valida()) errore('STATO_NON_VALIDO')
    const da = corrente.versione
    const annulla = azione === 'annulla-attivazione'
    const destinazione = annulla ? corrente : c.versioneDi(corpo.destinazione.versione)
    if (annulla) {
      if (candidata || c.righe.some(r => r.evento.tipo === 'creazione.attivata' && r.evento.versione !== da))
        errore('STATO_NON_VALIDO')
    } else {
      if (!destinazione || !identica(corpo.destinazione, destinazione)) errore('VERSIONE_CAMBIATA')
      const esito = valutaRitorno(corrente, destinazione, politicaCreazione)
      if (!esito.puoTornare) errore(esito.motivo === 'POLITICA_CREAZIONI' ? esito.motivo : 'STATO_NON_VALIDO')
      if (esito.richiedeCarta) {
        const dm = destinazione.letta.manifesto
        const origine = richiestaDi(dm)
        const politicaDestinazione = () => politicaCreazione(origine)
        const firmaDestinazione = improntaPolitica(dm, politicaDestinazione())
        if (!firmaDestinazione || !valida()) errore('POLITICA_CREAZIONI')
        const carta = { tipo: 'creazione.attiva', idCreazione: id, versione: destinazione.versione,
          impronta: destinazione.impronta, nome: dm.intento || riga.nome, soloSuQuestoPC: true, ripristino: true }
        const avvio = richiediRipresaCreazione?.(origine, carta)
        if (!avvio?.ok) errore(avvio?.code ?? 'RIPRESA_NON_DISPONIBILE')
        const puoMutare = () => {
          const ora = fotografia(id)
          return valida() && improntaPolitica(dm, politicaDestinazione()) === firmaDestinazione &&
            ora?.riga.stato === 'ACCESA' && identica(corpo, ora.corrente) && ora.corrente.letta.ok
        }
        void inSottofondo(() => submit({ ...carta, politicaOra: politicaDestinazione, puoMutare, onEvento: avvio.onEvento,
          chiediApprovazioneFn: () => avvio.risposta }).catch(() =>
          avvio.onEvento?.(eventoDellaCreazione('approvazioneFallita',
            { idCreazione: id, versione: carta.versione, codice: 'REGISTRO_NON_DISPONIBILE' }))))
        return { id, versione: carta.versione, richiedeCarta: true }
      }
    }
    if (!valida()) errore('POLITICA_CREAZIONI')
    await ripristinaVersione({ id, da, v: destinazione, origine: annulla ? azione : 'ritorno',
      foto: c.foto, registro, segnaAttiva: magazzino.segnaAttiva })
    return { creazione: fotografia(id, politicaCreazione).dettaglio, da, a: annulla ? null : destinazione.versione }
  }
  if (azione === 'non-ora') {
    if (!passaggio(v.stato, 'nonOra', 'persona').ok ||
        !differisciCreazione?.(richiesta, { id, ...corpo })?.ok) errore('RIPRESA_NON_DISPONIBILE')
    await scrivi(c, 'inAttesa', v, dati)
  } else if (azione === 'riprendi' || azione === 'elimina-per-sempre') {
    if (!ripresa && riga.stato !== 'ARCHIVIATA') errore('STATO_NON_VALIDO')
    if (ripresa && !riga.puoRiprendere) errore('RIPRESA_NON_DISPONIBILE')
    const carta = { tipo: ripresa ? 'creazione.attiva' : 'creazione.elimina', idCreazione: id, versione: v.versione,
      impronta: v.impronta, nome: (ripresa && m.intento) || riga.nome, soloSuQuestoPC: true, // a delete names what the list shows
      ...(!ripresa && { cancellazioneCritica: true }) }
    const avvio = richiediRipresaCreazione?.(richiesta, carta)
    if (!avvio?.ok) errore(avvio?.code ?? 'RIPRESA_NON_DISPONIBILE')
    const esegui = async () => {
      if (ripresa) return submit({ ...carta, politicaOra, puoMutare: valida, onEvento: avvio.onEvento,
        chiediApprovazioneFn: () => avvio.risposta })
      const risposta = await attendiLaPersona(avvio.risposta)
      if (risposta?.automatico || risposta?.interrotta || risposta?.differita ||
          !(risposta === true || risposta?.approvato === true)) return
      const ora = fotografia(id)
      if (!valida() || ora?.riga.stato !== 'ARCHIVIATA' || ora.riga.revisione !== riga.revisione || ora.riga.problema) errore('STATO_NON_VALIDO')
      const ripulita = await eliminaArchivioConfermato(ora, dati)
      avvio.onEvento?.(eventoDellaCreazione('eliminata', { idCreazione: id, versione: v.versione, ...(!ripulita && { daRipulire: true }) }))
    }
    /* 17/12: tracked like the tool's card, so shutdown waits for its real end and a stop releases the card */
    void inSottofondo(() => esegui().catch(() => avvio.onEvento?.(eventoDellaCreazione('approvazioneFallita',
      { idCreazione: id, versione: v.versione, codice: 'REGISTRO_NON_DISPONIBILE' }))))
    return { id, versione: v.versione, ...(ripresa && { statoVersione: 'IN_ANTEPRIMA' }) }
  } else if (azione === 'ripristina') {
    if (!passaggioDellaCreazione(riga.stato, 'ripristina', 'persona').ok) errore('STATO_NON_VALIDO')
    const { dispositivoId } = porte
    await scrivi(c, 'ripristinata', v, { ...dati, ...(dispositivoId ? { origine: 'telefono', dispositivoId } : { origine: 'pc' }) })
  } else if (azione === 'riaccendi') {
    if (!passaggioDellaCreazione(riga.stato, 'accendi', pc).ok || !corrente) errore('STATO_NON_VALIDO')
    if (!verificaRiaccensione(corrente, politica)) errore('NUOVA_APPROVAZIONE_RICHIESTA')
    await scrivi(c, 'riaccesa', v, dati)
  } else {
    let spenta = c
    if (accesa || azione === 'spegni') {
      if (!passaggioDellaCreazione(riga.stato, 'spegni', pc).ok) errore('STATO_NON_VALIDO')
      await scrivi(c, 'spenta', v, { ...dati, ...(porte.dispositivoId &&
        { origine: 'telefono', dispositivoId: porte.dispositivoId }) })
      spenta = fotografia(id)
    }
    if (azione === 'archivia') {
      if (!passaggioDellaCreazione(spenta.riga.stato, 'archivia', pc).ok) errore('STATO_NON_VALIDO')
      await scrivi(spenta, 'archiviata', v, dati)
    }
  }
  return { creazione: fotografia(id, politicaCreazione).dettaglio }
}

export function creaGestioneCreazioni({ registro, magazzino, tetti, oraMs, submit, preferenze,
  inSottofondo = fn => fn(), attendiLaPersona = risposta => risposta }) {
  function fotografia(id, politicaCreazione, foto = registro.fotografia()) {
    const righe = foto.perId.get(id) ?? []
    const c = proiettaCreazione({ id, righe, storia: magazzino.storia(id), magazzino, tetti, politicaCreazione })
    if (c) {
      preferenze.proietta(c)
      if (c.riga.statoVisibile === 'ACCESA' && politicaCreazione && preferenze.leggiPreferenze(foto).generazione &&
          !verificaRiaccensione(c.corrente, politicaCreazione(c.riga.richiesta))) {
        for (const r of [c.riga, c.dettaglio]) Object.assign(r, { stato: 'SPENTA', statoVisibile: 'SPENTA', puoRiaccendere: false })
      }
    }
    return c && { ...c, foto }
  }

  function tutte(politicaCreazione, foto = registro.fotografia()) {
    let nomi
    try { nomi = readdirSync(join(magazzino.cartella, 'creazioni')) }
    catch (e) { if (e.code === 'ENOENT') return []; throw e }
    return nomi.filter(n => /^crz_[0-9A-Za-z]{6,40}$/u.test(n)).sort()
      .map(id => fotografia(id, politicaCreazione, foto)).filter(Boolean)
  }

  function catalogo(politicaCreazione, foto) {
    return tutte(politicaCreazione, foto).sort((a, b) => a.ordine - b.ordine ||
      a.creataIl.localeCompare(b.creataIl) || (a.id < b.id ? -1 : 1))
  }

  async function impostazioni(porte, corpo) {
    if (corpo) await preferenze.salvaPreferenze(corpo, porte)
    const foto = registro.fotografia()
    return { ...preferenze.riepilogo(foto, catalogo(porte.politicaCreazione, foto), magazzino.occupazione()),
      finestraPC: porte.daFinestraPC === true }
  }

  function elenco(ricerca, politicaCreazione) {
    const foto = registro.fotografia()
    const righe = catalogo(politicaCreazione, foto).map(c => c.riga)
    const creazioni = filtraCreazioni(righe, ricerca)
    return { schema: SCHEMA_GESTIONE, conteggi: contaCreazioni(righe), totaleTrovato: creazioni.length, creazioni,
      ...ordinaVoci(foto, righe) }
  }

  async function ordine(movimento, { politicaCreazione, accesoOra, dispositivoId }) {
    const foto = registro.fotografia()
    const tutteOra = catalogo(politicaCreazione, foto)
    const posizione = ordinaVoci(foto, tutteOra.map(c => c.riga), movimento)
    const gruppo = movimento.gruppo === 'sidebar'
    const voci = tutteOra.filter(c => gruppo ? c.riga.statoVisibile === 'ACCESA' && c.riga.aspetto.posto === 'group'
      : c.id === movimento.voce)
    if (!voci.length || voci.some(c => !verificaRiaccensione(c.corrente, politicaCreazione?.(c.riga.richiesta))) ||
        accesoOra() !== true) errore('POLITICA_CREAZIONI')
    const riga = gruppo ? null : voci[0].riga
    const modifiche = riga && riga.aspetto.posto !== movimento.gruppo ? { posto: movimento.gruppo } : null
    await applicaAspetto(registro, foto, riga, modifiche, dispositivoId, posizione)
    const dopo = registro.fotografia()
    return ordinaVoci(dopo, catalogo(politicaCreazione, dopo).map(c => c.riga))
  }

  function dettaglio(id, politicaCreazione) {
    const c = fotografia(id, politicaCreazione)
    if (!c) errore('NOT_FOUND')
    return { schema: SCHEMA_GESTIONE, creazione: c.dettaglio }
  }

  function carta(id, versione, politicaCreazione) {
    const c = fotografia(id, politicaCreazione)
    const v = c?.versioneDi(versione)
    if (!v) errore('NOT_FOUND')
    if (!v.letta.ok || v.quarantena || v.stato === 'ROTTA' || c.riga.archiviataIl ||
        (c.riga.problema && c.riga.problema !== 'GUASTA'))
      errore('STATO_NON_VALIDO')
    return proiettaCarta(c, v, politicaCreazione)
  }

  async function scrivi(c, tipo, v, dati) {
    const evento = { schema: SCHEMA_EVENTO_GESTIONE, tipo: 'creazione.' + tipo, idCreazione: c.id,
      versione: v.versione, impronta: v.impronta, ...dati }
    const operazioneId = impronta({ precedente: c.foto.ultima, evento })
    return await registro.aggiungi({ ...evento, operazioneId }, c.foto)
  }

  async function uso(c, { aperturaId, esito }, politicaCreazione, accesoOra = () => true) {
    const v = c.corrente
    const precedente = v.tentativi.get(aperturaId)
    if (precedente && precedente !== esito) errore('STATO_NON_VALIDO')
    if (!precedente) {
      await scrivi(c, 'uso', v, { aperturaId, esito })
      if (esito === 'completa') v.aperture.add(aperturaId)
      else v.errori.push(oraMs())
    }
    // Un retry può arrivare dopo fsync dell'uso ma prima di quello della storia.
    if (!v.buonaPersistita && v.aperture.size >= tetti.caricamentiPerBuona) await magazzino.segnaBuona(c.id, v.versione)
    if (esito === 'errore') {
      const ora = oraMs()
      const recenti = v.errori.filter(ms => ms <= ora && ora - ms < tetti.finestraErroriMs)
      if (recenti.length >= tetti.erroriPerQuarantena && accesoOra() === true)
        await magazzino.quarantena(c.id, v.versione, 'errori-del-disegnatore', politicaCreazione)
    }
    const dopo = fotografia(c.id, politicaCreazione)
    const stessa = dopo.versioneDi(v.versione)
    return { ultimoUso: dopo.riga.ultimoUso, apertureRiuscite: stessa.aperture.size,
      buona: stessa.buona && !stessa.quarantena, quarantena: stessa.quarantena,
      ...(stessa.quarantena && { recupero: dopo.riga.recupero }) }
  }

  // Solo storia e oggetti esclusivi, dopo la conferma personale. Il registro
  // sopravvive e rende l'id inaccessibile anche a pulizia interrotta.
  async function eliminaArchivioConfermato(c, dati) {
    const creazioni = join(magazzino.cartella, 'creazioni')
    const oggetti = join(magazzino.cartella, 'oggetti')
    const esclusivi = new Set()
    const altri = new Set()
    for (const dir of [creazioni, oggetti, join(creazioni, c.id)]) {
      if (!lstatSync(dir).isDirectory()) errore('REGISTRO_NON_DISPONIBILE')
    }
    const eliminati = idEliminati(c.foto) // half cleaned, perhaps: they name nothing any more and never stop this one
    for (const id of readdirSync(creazioni).filter(n => /^crz_[0-9A-Za-z]{6,40}$/u.test(n) && !eliminati.has(n))) {
      const storia = magazzino.storia(id)
      if (storia.scartate || storia.troncata) errore('REGISTRO_NON_DISPONIBILE')
      for (const voce of magazzino.puntatori(id, storia).versioni) {
        // Anche una superficie non montabile può condividere byte.
        const manifesto = magazzino.prendiJson(voce.manifesto)
        if (manifesto?.id !== id || manifesto.versione !== voce.versione ||
            manifesto.improntaDocumento !== voce.documento) errore('REGISTRO_NON_DISPONIBILE')
        if (voce.documento) magazzino.prendi(voce.documento)
        if (id === c.id && !magazzino.ispezionaVersione(id, voce.versione, voce).ok) errore('REGISTRO_NON_DISPONIBILE')
        const insieme = id === c.id ? esclusivi : altri
        insieme.add(voce.manifesto)
        if (voce.documento) insieme.add(voce.documento)
        if (id !== c.id) for (const imp of JSON.stringify(manifesto).match(/sha256:[0-9a-f]{64}/gu) ?? []) altri.add(imp)
      }
    }
    await scrivi(c, 'eliminata', c.scelta, dati)
    // From here it is deleted, whatever happens to the files: the next start takes away what is left (`riprendiEliminazioni`).
    try { await togliFile(magazzino, c.id, [...esclusivi].filter(imp => !altri.has(imp))); return true } catch (e) { segnaDaRipulire(c.id, e); return false }
  }

  async function comando(...a) { return comandoDellaGestione({ fotografia, uso, impostazioni, scrivi, eliminaArchivioConfermato, registro, magazzino, preferenze, submit, inSottofondo, attendiLaPersona }, ...a) }

  return Object.freeze({ fotografia, tutte, elenco, dettaglio, carta, comando, ordine, scrivi, uso, impostazioni })
}
