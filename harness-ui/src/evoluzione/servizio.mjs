/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto E»): il servizio delle creazioni sopra il magazzino e il registro
 * del lotto D, e le porte che `interruttore.mjs` passa a `server.mjs` solo quando Evolution è accesa.
 * - L'unica via per ATTIVARE una versione è `submit`: apre la carta «Attiva» (solo su questo PC) e attiva solo col sì.
 * - Un'azione vale solo se è nel manifesto ATTIVO, riconosciuto per impronta; altrimenti `AZIONE_NON_DICHIARATA` e una riga nel registro.
 * - Tre errori del disegnatore in dieci minuti mandano la versione attiva in quarantena (il magazzino torna all'ultima buona).
 * Fonti: `hermes-agent-2026-12-02/tools/skill_ledger.py:1-8` (registro JSONL, blob sha256, ritorno indietro),
 * `t3code-2026-10-30b/apps/server/src/mcpApps/McpAppRequests.ts:29,:135`.
 */
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { join } from 'node:path'

import { CODICE_AZIONE_NON_DICHIARATA, cartaDiAttivazione, cartaPerChiNonEFinestraPC, eventoDellaCreazione, rifiutoDelSiFuoriDalPC } from './consegna.mjs'
import { creaMagazzino } from './magazzino.mjs'
import { creaRegistro } from './registro.mjs'
import { creaPreferenze } from './preferenze.mjs'
import { PREFISSO_ROTTE_CREAZIONI, creaRotteCreazioni } from './rotte.mjs'
import { TETTI } from './tetti.mjs'
import { creaAttrezzoCreazioni, creaOsservatoreCostruzione } from './attrezzo.mjs'
import { riprendiEliminazioni } from './eliminazione.mjs'
import { creaGestioneCreazioni } from './gestione.mjs'
import { impronta } from './impronte.mjs'
import { improntaPolitica } from './contratto-gestione.mjs'
import { creaFrenoDeiRifiuti, esaminaRichiesta } from './esecutore-letture.mjs'

const ID = /^crz_[0-9A-Za-z]{6,40}$/u
export const STATO_ACCESA = 'ACCESA'
export const STATO_SPENTA = 'SPENTA'

const stringaO = (x) => (typeof x === 'string' ? x : null)

/** Un record salvato senza il manifesto v1: leggibile, esportabile e cancellabile, mai attivato né eseguito (giudice 16/12 09:32). */
export const CREAZIONE_VECCHIA = 'CREAZIONE_VECCHIA'

/** Ciò che `ferma` dà alle carte ancora aperte: come una carta interrotta, che il registro dice e non attiva. */
const CARTA_FERMATA = Object.freeze({ approvato: false, interrotta: true })

/**
 * I lavori in sottofondo delle carte «Attiva» (17/12, richiesta del giudice): l'attrezzo risponde al modello subito e la carta aspetta
 * la persona; dal lock asincrono di `quota.sqlite` (82ad21e74) quel lavoro dura più di un giro del ciclo degli eventi. Ogni lavoro si
 * dichiara con `inSottofondo(fn)` e si aspetta con un aggancio, mai con un timer:
 * - `svuota()`: tutti finiti; `svuota({ fermaAllaCarta: true })`: ognuno finito o fermo sulla carta (nessuno scrive);
 * - `ferma({ attesaMassimaMs })`: lo spegnimento. I nuovi invii si rifiutano, le carte aperte si chiudono come interrotte, i lavori
 *   finiscono, entro il tetto; così all'uscita nessuna transazione su `quota.sqlite` resta aperta.
 * Forma di Hermes: un insieme di task tolti a fine corsa e riaspettati con un tetto allo spegnimento
 * (hermes-agent-2026-12-02/gateway/platforms/base.py:4538-4556, api_server_runs.py:924-926).
 */
function creaLavoriInSottofondo() {
  const lavoroCorrente = new AsyncLocalStorage()
  /** @type {Set<{ allaCarta: boolean }>} */
  const lavori = new Set()
  let cambio = Promise.withResolvers()
  const segnala = () => { const fatto = cambio; cambio = Promise.withResolvers(); fatto.resolve() }
  const fermata = Promise.withResolvers()
  let fermo = false
  let attesi = 0

  /** Esegue `fn` come lavoro in sottofondo e ne dà la promessa (chi lo lancia ne gestisce gli errori). */
  function inSottofondo(fn) {
    const lavoro = { allaCarta: false }
    lavori.add(lavoro)
    attesi += 1
    const promessa = lavoroCorrente.run(lavoro, async () => fn())
    promessa.then(() => {}, () => {}).then(() => { lavori.delete(lavoro); segnala() })
    return promessa
  }
  /** La risposta della persona: il lavoro è fermo sulla carta finché arriva; `ferma` la chiude come interrotta. */
  async function attendiLaPersona(risposta) {
    const lavoro = lavoroCorrente.getStore()
    if (lavoro) { lavoro.allaCarta = true; segnala() }
    try { return await Promise.race([risposta, fermata.promise]) } finally { if (lavoro) lavoro.allaCarta = false }
  }
  async function svuota({ fermaAllaCarta = false, attesaMassimaMs = Infinity } = {}) {
    const daAttendere = () => [...lavori].some(l => !(fermaAllaCarta && l.allaCarta))
    let scadenza
    const tetto = Number.isFinite(attesaMassimaMs)
      ? new Promise(r => { scadenza = setTimeout(() => r(true), attesaMassimaMs); scadenza.unref?.() }) : null
    try {
      while (daAttendere()) if (await (tetto ? Promise.race([cambio.promise.then(() => false), tetto]) : cambio.promise)) break
    } finally { clearTimeout(scadenza) }
    return { scaduta: daAttendere(), rimasti: lavori.size }
  }
  async function ferma({ attesaMassimaMs = 5_000 } = {}) {
    fermo = true
    fermata.resolve(CARTA_FERMATA)
    const esito = await svuota({ attesaMassimaMs })
    return { ...esito, attesi }
  }
  return { inSottofondo, attendiLaPersona, svuota, ferma, fermo: () => fermo }
}

/** Lotto B1: lo stato di adesso per `esaminaRichiesta` (senza attese né scritture: si rifà uguale dopo ogni lettura) e la riga di un rifiuto. */
function creaControlloLetture({ registro, preferenze, leggi, accesa, sottofondo, oraMs, tetti }) {
  const freno = creaFrenoDeiRifiuti({ scrivi: (evento) => registro.aggiungi(evento), oraMs, tetti })
  return {
    /** Alla chiusura anche i conti dei rifiuti vanno nel registro, col loro tetto più corto; i persi si dicono nell'esito e nel diario. */
    async ferma(quanto) {
      const [esito, contiNonScritti] = await Promise.all([sottofondo.ferma(quanto), freno.chiudi(quanto)])
      if (contiNonScritti) console.error(`[evoluzione] shutdown: ${contiNonScritti} count of refused refreshes not written`)
      return { ...esito, ...(contiNonScritti && { contiNonScritti }) }
    },
    esaminaLettura(id, corpo, politicaCreazione) {
      if (!preferenze.creazioniOperative()) return { ok: false, codice: 'POLITICA_CREAZIONI' }
      try {
        const c = leggi(id, politicaCreazione)
        return esaminaRichiesta({ corrente: c?.corrente, accesa: accesa(c), corpo, politicaCreazione })
      } catch { return { ok: false, codice: 'REGISTRO_NON_DISPONIBILE' } }
    },
    /** Una riga per creazione, codice e lettura DICHIARATA (gli id inventati sono una combinazione sola); nessuna se la creazione non esiste. */
    async registraLetturaRifiutata(id, corpo, codice) {
      const c = leggi(id)
      if (!c) return
      const lettura = stringaO(corpo?.id)
      const dichiarata = c.corrente?.letta?.manifesto?.capacita?.legge?.some((l) => l?.id === lettura) ? lettura : null
      await freno.registra(JSON.stringify([id, codice, dichiarata]), { tipo: 'lettura.rifiutata', idCreazione: id,
        lettura: lettura?.slice(0, 200) ?? null, impronta: stringaO(corpo?.impronta)?.slice(0, 200) ?? null, codice })
    },
  }
}

export function creaServizioCreazioni({ cartellaDati, oraMs = Date.now, tetti = TETTI, firmatore = null, seLaFirmaManca = null,
  disponibile = () => true } = {}) {
  const ora = () => new Date(oraMs()).toISOString()
  const registro = creaRegistro({ cartellaDati, firmatore, seLaFirmaManca, ora })
  const preferenze = creaPreferenze({ registro, tetti, disponibile })
  const magazzino = creaMagazzino({ cartellaDati, tetti, registro, ora, limiteByte: preferenze.limiteByte })
  const sottofondo = creaLavoriInSottofondo()
  const { inSottofondo, attendiLaPersona, svuota } = sottofondo
  const gestione = creaGestioneCreazioni({ registro, magazzino, tetti, oraMs, submit, preferenze, inSottofondo, attendiLaPersona })
  const leggi = (id, politicaCreazione) => typeof id === 'string' && ID.test(id) ? gestione.fotografia(id, politicaCreazione) : null
  // La vecchia scheda conserva i due soli stati di accensione del lotto E.
  const statoCompatibile = c => c?.riga.stato === STATO_ACCESA ? STATO_ACCESA : STATO_SPENTA
  const statoDi = id => statoCompatibile(leggi(id))

  // Solo versioni già approvate. Una bozza congelata, anche se integra, non è un punto di ritorno.
  function precedente(id, p, righe) {
    if (!(p.attiva > 1) || p.quarantena.includes(p.attiva)) return
    const attiva = magazzino.ispezionaVersione(id, p.attiva)
    const sessionId = attiva.manifesto?.richiesta?.sessionId
    if (!attiva.ok || !sessionId) return
    const attivazioni = righe.map((r) => r.evento).filter((e) => e?.idCreazione === id && e.tipo === 'creazione.attivata')
    if (attivazioni.findLast((e) => e.versione === p.attiva)?.impronta !== attiva.impronta) return
    const viste = new Set()
    for (const { versione, impronta } of attivazioni.reverse()) {
      if (versione >= p.attiva || p.quarantena.includes(versione) || viste.has(versione)) continue
      viste.add(versione)
      const v = magazzino.ispezionaVersione(id, versione)
      const componenti = v.documento?.createSurface?.components
      // Una versione vecchia (senza v1) non si offre: il ritorno risponderebbe 409 CREAZIONE_VECCHIA.
      if (v.ok && !v.vecchia && v.impronta === impronta && v.manifesto.richiesta?.sessionId === sessionId &&
          Array.isArray(componenti) && componenti.some((c) => c?.id === 'root' && c.component === 'Pagina')) return { versione, sessionId }
    }
  }

  function schedaDi(c) {
    if (!c) return null
    const { id, p, righe } = c
    const ultima = righe.findLast(({ evento: e }) => e?.idCreazione === id &&
      ['creazione.approvazioneFallita', 'creazione.attivata'].includes(e.tipo))?.evento
    const erroreApprovazione = ultima?.codice
    const stato = statoCompatibile(c)
    const ripristino = stato === STATO_ACCESA && precedente(id, p, righe)
    return { id, ...(erroreApprovazione ? { erroreApprovazione } : {}), ...(ripristino ? { ripristino } : {}),
      stato, attiva: p.attiva, ultimaBuona: p.ultimaBuona, quarantena: p.quarantena, versioni: p.versioni.map((v) => ({ versione: v.versione, impronta: v.manifesto })) }
  }

  const scheda = (id, politicaCreazione) => schedaDi(leggi(id, politicaCreazione))
  // All'avvio il guscio non richiederebbe il documento se la proiezione
  // avesse già nascosto una versione corrotta. Verifica prima di montare.
  // The quarantine waits for the lock: the list is built only after it, never from the stale projection.
  const elenco = async (politicaCreazione, accesoOra, verificaDocumenti = true) => {
    const schede = []
    for (const c of gestione.tutte(politicaCreazione)) {
      if (verificaDocumenti && politicaCreazione && c.abilitata && c.corrente && !c.corrente.letta.ok) {
        await documento(c.id, c.corrente.versione, politicaCreazione, accesoOra)
        schede.push(scheda(c.id, politicaCreazione))
      } else schede.push(schedaDi(c))
    }
    return schede
  }

  async function documento(id, versione, politicaCreazione, accesoOra = () => true) {
    if (!preferenze.creazioniOperative()) return { ok: false, codice: 'POLITICA_CREAZIONI' }
    const c = leggi(id, politicaCreazione)
    if (c?.abilitata && c.riga.statoVisibile === 'SPENTA') return { ok: false, codice: 'POLITICA_CREAZIONI' }
    const v = c?.versioneDi(versione)
    if (!v) return { ok: false, codice: 'versioneSconosciuta' }
    // Una creazione vecchia (senza v1) si vede in elenco ma non si disegna mai: va rifatta (giudice 16/12 09:32).
    if (v.letta.ok && v.letta.vecchia) return { ok: false, codice: CREAZIONE_VECCHIA }
    // Solo il caricamento reale, mai la proiezione di gestione o l'ispezione
    // di una versione storica, mette in quarantena un documento alterato.
    if (!v.letta.ok && v.letta.codice !== 'manifestoNonVincolato' && v.hashRicevuta && c.abilitata &&
        v === c.corrente && !v.quarantena && accesoOra() === true) {
      await magazzino.quarantena(id, versione, v.letta.codice, politicaCreazione)
    }
    return v.letta
  }

  async function controllaAzione(id, { impronta, azione } = {}, politicaCreazione) {
    if (!preferenze.creazioniOperative()) return { ok: false, codice: 'POLITICA_CREAZIONI' }
    const rifiuta = async () => {
      await registro.aggiungi({ tipo: 'azione.rifiutata', idCreazione: id, azione: stringaO(azione), impronta: stringaO(impronta) })
      return { ok: false, codice: CODICE_AZIONE_NON_DICHIARATA }
    }
    let c
    try { c = leggi(id, politicaCreazione) }
    catch { return { ok: false, codice: 'REGISTRO_NON_DISPONIBILE' } }
    if (c?.corrente?.letta?.ok && c.corrente.letta.vecchia) {
      await registro.aggiungi({ tipo: 'azione.rifiutata', idCreazione: id, azione: stringaO(azione), impronta: stringaO(impronta), codice: CREAZIONE_VECCHIA })
      return { ok: false, codice: CREAZIONE_VECCHIA }
    }
    if (statoCompatibile(c) !== STATO_ACCESA || !c.corrente?.ricevuta) return rifiuta()
    const { letta } = c.corrente
    if (!letta.ok || typeof impronta !== 'string' || impronta !== letta.impronta) return rifiuta()
    const fa = Array.isArray(letta.manifesto?.capacita?.fa) ? letta.manifesto.capacita.fa : []
    const dichiarata = typeof azione === 'string' ? fa.find((a) => a?.id === azione) : undefined
    if (!dichiarata) return rifiuta()
    // EV1-WOW (b): la chat che ha creato la creazione (scritta dal server sul manifesto al submit), l'unica che `chat.send` può raggiungere
    const sessionIdDOrigine = typeof letta.manifesto?.richiesta?.sessionId === 'string' ? letta.manifesto.richiesta.sessionId : null
    if (dichiarata.capacita === 'chat.send') {
      const componenti = letta.documento?.createSurface?.components
      if (!Array.isArray(componenti)) return rifiuta()
      // @ToAssistant non contiene un id di Mutation. Si può associare solo a una
      // dichiarazione univoca, con il testo letterale del documento approvato.
      const unica = fa.filter((a) => a.capacita === 'chat.send').length === 1
      const testi = []
      for (const c of componenti) {
        const e = c?.component === 'Pulsante' && c.azione?.event
        if (e?.context?.talos_istruzione === azione) {
          if (e.name !== 'chat.send') return rifiuta()
          testi.push(e.context.argomenti?.testo)
        } else if (unica && e?.name === 'talos_chat_send') {
          if (e.context?.contesto !== undefined) return rifiuta()
          testi.push(e.context?.testo)
        }
      }
      const [testo] = testi
      if (typeof testo !== 'string' || !testo.trim() || testo.length > 4000 || testi.some((t) => t !== testo)) return rifiuta()
      return { ok: true, azione: dichiarata, sessionIdDOrigine, testo }
    }
    return { ok: true, azione: dichiarata, sessionIdDOrigine }
  }

  const controlloLetture = creaControlloLetture({ registro, preferenze, leggi, sottofondo, oraMs, tetti, accesa: c => statoCompatibile(c) === STATO_ACCESA })

  async function segnalaErrore(id, dati, politicaCreazione, accesoOra = () => true) {
    if (!preferenze.creazioniOperative()) return { quarantena: false }
    const c = leggi(id)
    if (statoCompatibile(c) !== STATO_ACCESA || (dati?.tipo && dati.tipo !== 'disegnatore') ||
        (dati?.versione !== undefined && dati.versione !== c.corrente.versione) ||
        (dati?.impronta !== undefined && dati.impronta !== c.corrente.impronta)) return { quarantena: false }
    const aperturaId = dati?.aperturaId ?? randomUUID()
    if (typeof aperturaId !== 'string' || !/^[A-Za-z0-9._:-]{1,160}$/u.test(aperturaId) || accesoOra() !== true)
      return { quarantena: false }
    const { quarantena } = await gestione.uso(c, { aperturaId, esito: 'errore' }, politicaCreazione, accesoOra)
    return quarantena ? { quarantena, attiva: magazzino.puntatori(id).attiva } : { quarantena }
  }

  async function spegni(id, politicaOra) {
    const c = leggi(id)
    if (statoCompatibile(c) === STATO_ACCESA) {
      const m = c.corrente.letta.manifesto
      const firma = politicaOra ? improntaPolitica(m, politicaOra(m.richiesta)) : c.corrente.ricevuta.improntaPolitica
      await gestione.scrivi(c, 'spenta', c.corrente, { improntaPolitica: firma ?? null })
    }
    return { stato: STATO_SPENTA }
  }

  /** La sola via d'attivazione: la carta «Attiva» sulla finestra del PC; solo il sì attiva. */
  async function submit({ idCreazione, versione, nome, chiediApprovazioneFn, onEvento, politicaOra, puoMutare = () => true, ripristino = false } = {}) {
    if (sottofondo.fermo()) return { ok: false, codice: 'SPEGNIMENTO' } // shutting down: no new card, no new write
    const valida = preferenze.operazione()
    if (!valida()) return { ok: false, codice: 'POLITICA_CREAZIONI' }
    let c = leggi(idCreazione)
    const v = c?.versioneDi(versione)
    if (!v || v.quarantena || v.stato === 'SCARTATA' || v.stato === 'ROTTA' || c.riga.archiviataIl)
      return { ok: false, codice: 'versioneSconosciuta' }
    const fallita = async (codice) => {
      await registro.aggiungi({ tipo: 'creazione.approvazioneFallita', idCreazione, versione, codice })
      onEvento?.(eventoDellaCreazione('approvazioneFallita', { idCreazione, versione, codice }))
      return { ok: false, codice }
    }
    if (!v.letta.ok || (c.riga.problema && c.riga.problema !== 'GUASTA')) return fallita('VERSIONE_NON_VALIDA')
    if (v.letta.vecchia) return fallita(CREAZIONE_VECCHIA)
    const m = v.letta.manifesto
    const firma = () => improntaPolitica(m, politicaOra?.(m.richiesta))
    const improntaPoliticaPrima = firma()
    if (!puoMutare() || (politicaOra && !improntaPoliticaPrima) || !valida()) return fallita('POLITICA_CREAZIONI')
    if (!v.ricevuta || v.daRiapprovare) {
      await gestione.scrivi(c, 'anteprima', v)
      c = leggi(idCreazione)
    }
    let risposta
    try {
      const carta = cartaDiAttivazione({ idCreazione, versione, impronta: v.impronta, nome })
      if (ripristino) carta.ripristino = true
      risposta = await attendiLaPersona(chiediApprovazioneFn(carta))
    } catch { return fallita('APPROVAZIONE_FALLITA') }
    if (risposta?.code === 'APPROVAZIONE_PENDENTE') return fallita(risposta.code)
    if (risposta?.differita) return { ok: false, codice: 'nonAttivata' }
    if (risposta?.interrotta || risposta?.automatico) return fallita('APPROVAZIONE_FALLITA')
    if (!puoMutare() || firma() !== improntaPoliticaPrima || !valida()) return fallita('POLITICA_CREAZIONI')
    const ora = leggi(idCreazione)
    if (!ora || ora.riga.archiviataIl || ora.riga.revisione !== c.riga.revisione ||
        (ora.riga.problema && ora.riga.problema !== 'GUASTA') || !ora.versioneDi(versione)?.letta.ok || ora.versioneDi(versione).letta.vecchia ||
        ora.versioneDi(versione).impronta !== v.impronta || ora.versioneDi(versione).quarantena) return fallita('VERSIONE_NON_VALIDA')
    if (!(risposta === true || risposta?.approvato === true)) {
      if (!v.ricevuta || v.annullata) await gestione.scrivi(ora, 'scartata', v)
      return { ok: false, codice: 'nonAttivata' }
    }
    const transizione = impronta({ precedente: ora.foto.ultima, idCreazione, versione, impronta: v.impronta, origine: 'carta' })
    await magazzino.segnaAttiva(idCreazione, versione, { origine: 'carta', transizione })
    await gestione.scrivi(ora, 'attivata', v, { origine: 'carta', transizione, improntaPolitica: improntaPoliticaPrima })
    onEvento?.(eventoDellaCreazione('attivata', { idCreazione, versione, impronta: v.impronta, ...(ripristino ? { ripristino } : {}) }))
    return { ok: true, versione }
  }

  return Object.freeze({ magazzino, registro, gestione, preferenze, statoDi, scheda, elenco, documento, controllaAzione, segnalaErrore, spegni, submit,
    ...controlloLetture, tetti, inSottofondo, svuota })
}

/**
 * Il registro firma SOLO col firmatore già scelto dalla persona in questo avvio: non sveglia mai il chip da sé. Se il chip smette di
 * rispondere la riga resta «senza firma» (la catena vale, e spegnere deve sempre riuscire), lo stato lo dice con `firmaMancata` e il
 * chip non si riprova a ogni riga: riparte dal gesto della persona. Mai un passaggio al software.
 */
function legaIlRegistro(porta) {
  if (!porta) return { porta: null }
  let mancata = false
  const conLaMancata = s => ({ ...s, ...(mancata && { firmaMancata: true }) })
  return {
    firmatore: () => mancata ? null : porta.firmatore(),
    seLaFirmaManca: () => { mancata = true },
    porta: {
      stato: () => conLaMancata(porta.stato()),
      async scegli(scelta) {
        const esito = await porta.scegli(scelta)
        mancata = false
        return conLaMancata(esito)
      },
    },
  }
}

/**
 * Le porte di Evolution accesa: rotte per `http-app.mjs`, la riduzione della carta per il registro delle sessioni.
 * Giro 8, cura 2: `firmatore` è la porta di `creaPortaDelFirmatore` (firmatore.mjs) per la rotta `gestione/firmatore`;
 * senza, la rotta risponde 404 FIRMATORE_ASSENTE. Dal 21/12 la passa `interruttore.mjs`, solo a Evolution accesa.
 */
export function creaPorteDellEvoluzione({ cartellaDati, accesoOra = () => false, firmatore: portaDelFirmatore = null }) {
  const { porta: firmatore, ...firmaDelRegistro } = legaIlRegistro(portaDelFirmatore)
  const servizio = creaServizioCreazioni({ cartellaDati, disponibile: accesoOra, ...firmaDelRegistro })
  const { creazioniOperative: operativeOra, proposteConsentite } = servizio.preferenze
  /* 0.2.10: a deletion interrupted halfway is finished here, at every start; stopping the server waits for it like for the other work */
  void servizio.inSottofondo(() => riprendiEliminazioni({ magazzino: servizio.magazzino, registro: servizio.registro, operativeOra })).catch(() => {})
  const ospiteCreazioniFn = Object.assign(creaAttrezzoCreazioni({ servizio, accesoOra }), { operativeOra, proposteConsentite })
  const rispondi = creaRotteCreazioni({ servizio, accesoOra, firmatore })
  return {
    servizio,
    perHttp: { creazioni: { prefisso: PREFISSO_ROTTE_CREAZIONI, rispondi, accesoOra, operativeOra } },
    /* EV-1 lotto F: l'ospite di `creations` e l'osservatore del disegno in arrivo, solo per il registro del PC */
    perNucleo: { riduciCartaFn: cartaPerChiNonEFinestraPC, rifiutoDelSiFn: rifiutoDelSiFuoriDalPC, ospiteCreazioniFn,
      osservaCostruzioneFn: opzioni => creaOsservatoreCostruzione({ ...opzioni, operativeOra }),
      /* Punto 13 della revisione (16/12/2026): il registro delle Creazioni non lo scrive MAI il modello, nemmeno in Accesso pieno */
      maiScrivibili: [join(cartellaDati, 'evoluzione')] },
    perRemoto: { creazioniAcceseFn: operativeOra },
    /* Spegnimento (17/12): il server aspetta qui la fine vera delle carte in sottofondo prima di chiudere */
    ferma: opzioni => servizio.ferma(opzioni),
  }
}
