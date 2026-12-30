/**
 * EV-1, lotto E (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, «Lotto E»): le rotte SOTTILI delle creazioni. Esistono solo a porte
 * accese (`accesoOra()`; spente: 404 come una rotta inventata) e non scrivono sorgenti. Il ritorno sul PC riusa
 * una ricevuta valida, ogni nuova approvazione passa da `servizio.submit`. Qui: elenco, scheda, documento di una versione, il
 * controllo di un'azione contro il manifesto ATTIVO, gli errori del disegnatore (quarantena) e «spegni».
 * Fonte: `t3code-2026-10-30b/apps/server/src/mcpApps/McpAppRequests.ts:29,:135` (lo strumento chiamato deve essere dichiarato).
 */

import { validaComandoGestione, validaRicerca } from './contratto-gestione.mjs'
import { creaEsecutoreLetture } from './esecutore-letture.mjs'

export const PREFISSO_ROTTE_CREAZIONI = '/api/v1/creazioni'

const ID = /^crz_[0-9A-Za-z]{6,40}$/u
const nonTrovata = () => ({ stato: 404, errore: { code: 'NOT_FOUND', message: 'Not found.' } })
const metodo = (ammessi) => ({ stato: 405, errore: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' }, allow: ammessi.join(', ') })

/** `percorso` → `{ forma, id?, versione? }` oppure `null`. */
function leggiPercorso(percorso) {
  if (percorso === PREFISSO_ROTTE_CREAZIONI) return { forma: 'elenco', metodi: ['GET'] }
  if (typeof percorso !== 'string' || !percorso.startsWith(`${PREFISSO_ROTTE_CREAZIONI}/`)) return null
  const pezzi = percorso.slice(PREFISSO_ROTTE_CREAZIONI.length + 1).split('/')
  const [id] = pezzi
  if (pezzi.length === 2 && id === 'gestione' && pezzi[1] === 'impostazioni')
    return { forma: 'gestione', comando: 'impostazioni', metodi: ['GET', 'POST'] }
  if (pezzi.length === 2 && id === 'gestione' && pezzi[1] === 'firmatore') return { forma: 'firmatore', metodi: ['GET', 'POST'] }
  if (pezzi.length === 2 && id === 'gestione' && pezzi[1] === 'limite')
    return { forma: 'gestione', comando: 'limite', metodi: ['POST'] }
  if (pezzi.length === 2 && id === 'gestione' && pezzi[1] === 'ordine')
    return { forma: 'gestione', comando: 'ordine', metodi: ['POST'] }
  if (pezzi.length === 1 && id === 'gestione') return { forma: 'gestione', metodi: ['GET'] }
  if (!ID.test(id)) return null
  if (pezzi[1] === 'gestione') {
    if (pezzi.length === 2) return { forma: 'gestione', id, metodi: ['GET'] }
    if (pezzi.length === 4 && pezzi[2] === 'carta' && /^[1-9][0-9]{0,8}$/u.test(pezzi[3]))
      return { forma: 'gestione', id, versione: Number(pezzi[3]), metodi: ['GET'] }
    if (pezzi.length === 3 && ['torna', 'riprova', 'modifica', 'aspetto', 'preferenze', 'annulla-attivazione', 'spegni', 'riaccendi', 'archivia', 'ripristina', 'riprendi', 'non-ora', 'uso', 'elimina-per-sempre'].includes(pezzi[2]))
      return { forma: 'gestione', id, comando: pezzi[2], metodi: ['POST'] }
    return null
  }
  if (pezzi.length === 1) return { forma: 'scheda', id, metodi: ['GET'] }
  if (pezzi.length === 4 && pezzi[1] === 'versioni' && /^[1-9][0-9]{0,8}$/u.test(pezzi[2]) && pezzi[3] === 'documento') {
    return { forma: 'documento', id, versione: Number(pezzi[2]), metodi: ['GET'] }
  }
  if (pezzi.length === 2 && ['azioni', 'letture', 'errori', 'spegni', 'request_rollback'].includes(pezzi[1])) return { forma: pezzi[1], id, metodi: ['POST'] }
  return null
}

const errore = (stato, code) => ({ stato, errore: { code } })
const conflitti = new Set(['VERSIONE_CAMBIATA', 'STATO_NON_VALIDO', 'APPROVAZIONE_PENDENTE', 'NUOVA_APPROVAZIONE_RICHIESTA', 'RIPRESA_NON_DISPONIBILE', 'CREAZIONE_VECCHIA'])
const vecchia = () => ({ stato: 409, errore: { code: 'CREAZIONE_VECCHIA', message: 'This creation comes from an older version: make it again.' } })

async function gestisci(gestione, { id, comando, versione }, corpo, query, porte) {
  const invalida = () => errore(400, 'GESTIONE_NON_VALIDA')
  if ((id || comando) && query?.size) return invalida()
  try {
    if (comando === 'impostazioni' && porte.method === 'GET') return { stato: 200, dati: await gestione.impostazioni(porte) }
    if (!id && !comando) {
      const ricerca = validaRicerca(query)
      return ricerca ? { stato: 200, dati: { ...gestione.elenco(ricerca, porte.politicaCreazione),
        finestraPC: porte.daFinestraPC === true } } : invalida()
    }
    if (versione) {
      const dati = gestione.carta(id, versione, porte.politicaCreazione)
      const pendente = porte.daFinestraPC === true && porte.pendenteCreazione?.(dati.origine)
      const a = pendente?.azione
      const valida = a?.tipo === 'creazione.attiva' && a.soloSuQuestoPC === true && a.idCreazione === id &&
        a.versione === versione && a.impronta === dati.impronta && typeof pendente.requestId === 'string'
      return { stato: 200, dati: valida ? { ...dati, requestId: pendente.requestId } : dati }
    }
    if (!comando) return { stato: 200, dati: gestione.dettaglio(id, porte.politicaCreazione) }
    const remoto = porte.daFinestraPC !== true || Boolean(porte.dispositivoId)
    if (remoto && !(['ripristina', 'spegni', 'aspetto', 'ordine', 'impostazioni', 'preferenze'].includes(comando) &&
        typeof porte.dispositivoId === 'string' && porte.dispositivoId.length > 0)) return errore(403, 'SOLO_SU_QUESTO_PC')
    const argomenti = validaComandoGestione(comando, corpo)
    if (!argomenti) return invalida()
    if (remoto && ((comando === 'impostazioni' && Object.values(argomenti.modifiche).some(x => x !== false)) ||
        (comando === 'preferenze' && argomenti.modifiche.aggiornaOgni !== undefined))) return errore(403, 'SOLO_SU_QUESTO_PC')
    if (comando === 'impostazioni' || comando === 'limite') return { stato: 200, dati: await gestione.impostazioni(porte, argomenti) }
    if (comando === 'ordine') return { stato: 200, dati: await gestione.ordine(argomenti, porte) }
    const dati = await gestione.comando(id, comando, argomenti, porte)
    return { stato: ['riprendi', 'riprova', 'modifica', 'elimina-per-sempre'].includes(comando) || dati.richiedeCarta ? 202 : 200, dati }
  } catch (e) {
    if (e.code === 'NOT_FOUND') return nonTrovata()
    if (e.code === 'POLITICA_CREAZIONI') return errore(403, e.code)
    if (conflitti.has(e.code)) return errore(409, e.code)
    return errore(503, 'REGISTRO_NON_DISPONIBILE')
  }
}

/**
 * Giro 8, cura 2: la via d uscita del firmatore dopo un rifiuto del TPM. GET dice lo stato (non tocca il TPM); POST è il gesto
 * della persona, SOLO dalla finestra di TALOS su questo PC (mai da un telefono o da un altro dispositivo), con `conferma: true`.
 * Fonte: `codex-2026-12-02/codex-rs/login/src/auth/storage.rs:216` (un ripiego vecchio non autorizza da solo).
 * Giudice 22/12: `controlla` guarda la chiave e non la crea; `crea` la crea nel chip; `riprova` ripete l ultimo dei due (dopo un `crea`
 * può quindi crearla); `software` guarda soltanto, non la crea mai, e firma col software solo se il chip manca, rifiuta la chiave, o dopo
 * un `crea` rifiutato dice con chiarezza che non c è. Un dubbio o una chiave comparsa si dicono in `motivo` e `avviso`.
 */
const SCELTE_DEL_FIRMATORE = new Set(['controlla', 'crea', 'riprova', 'software'])
async function rispondiFirmatore(firmatore, method, corpo, porte) {
  if (!firmatore) return { stato: 404, errore: { code: 'FIRMATORE_ASSENTE', message: 'No signer on this PC.' } }
  if (method === 'GET') return { stato: 200, dati: firmatore.stato() }
  if (porte.daFinestraPC !== true || Boolean(porte.dispositivoId)) return { stato: 403, errore: { code: 'SOLO_SU_QUESTO_PC', message: 'Use the TALOS window on this PC.' } }
  if (!corpo || typeof corpo !== 'object' || corpo.conferma !== true || !SCELTE_DEL_FIRMATORE.has(corpo.scelta))
    return { stato: 400, errore: { code: 'SCELTA_NON_VALIDA', message: 'Send scelta (controlla, crea, riprova or software) with conferma: true.' } }
  try { return { stato: 200, dati: await firmatore.scegli(corpo.scelta) } }
  catch (e) {
    if (typeof e?.codice === 'string') return { stato: 409, errore: { code: e.codice.toUpperCase().replaceAll('-', '_') } }
    return errore(503, 'FIRMATORE_NON_DISPONIBILE')
  }
}

/* Lotto B1: i rifiuti di una lettura. Quelli segnati `scrivi` sono una richiesta che non torna con la versione attiva: vanno nel registro. */
const RIFIUTI_LETTURA = {
  LETTURA_NON_DICHIARATA: { stato: 403, scrivi: true, message: 'This read is not declared by the active version.' },
  VERSIONE_CAMBIATA: { stato: 409, scrivi: true, message: 'The active version changed. Refresh and try again.' },
  LETTURA_SENZA_ESECUTORE: { stato: 501, scrivi: true, message: 'TALOS cannot refresh this kind of data yet.' },
  CREAZIONE_SPENTA: { stato: 409, message: 'This creation is off. Turn it on to refresh its data.' },
  TROPPE_LETTURE: { stato: 429, message: 'Too many refreshes are waiting. Try again in a moment.' },
  CHAT_ORIGINE_ASSENTE: { stato: 403, message: 'The chat where you turned this creation on no longer exists: turn it on again to refresh it.' },
  POLITICA_CREAZIONI: { stato: 403, message: 'The permissions of the chat do not allow this creation now.' },
  LETTURA_SCARTATA: { stato: 409, message: 'Something changed during the refresh, so the data was discarded. Try again.' },
  LETTURA_NON_RIUSCITA: { stato: 503, message: 'TALOS could not read this data. Try again.' },
}

async function rispondiLettura({ servizio, letture, id, corpo, porte, operativeOra }) {
  const esamina = () => (operativeOra() ? servizio.esaminaLettura(id, corpo, porte.politicaCreazione) : { ok: false, codice: 'POLITICA_CREAZIONI' })
  const esito = await letture.leggi({ idCreazione: id, esamina, fonti: porte.fontiLetture })
  if (esito.ok) return { stato: 200, dati: { id: esito.id, capacita: esito.capacita, impronta: esito.impronta, righe: esito.righe, aggiornatoAlle: esito.lettaAlle } }
  const { codice } = esito
  if (codice === 'CREAZIONE_VECCHIA') return vecchia()
  const rifiuto = RIFIUTI_LETTURA[codice]
  if (!rifiuto) return errore(503, 'REGISTRO_NON_DISPONIBILE')
  if (rifiuto.scrivi) {
    try { await servizio.registraLetturaRifiutata(id, corpo, codice) } catch { return errore(503, 'REGISTRO_NON_DISPONIBILE') }
  }
  return { stato: rifiuto.stato, errore: { code: codice, message: rifiuto.message } }
}

export function creaRotteCreazioni({ servizio, accesoOra, firmatore = null }) {
  const letture = creaEsecutoreLetture({ tetti: servizio.tetti }) // una coda sola per tutte le finestre
  const senzaEsecutore = (azione) => ({ stato: 501, errore: { code: 'AZIONE_SENZA_ESECUTORE', message: `No executor runs the capability ${azione?.capacita ?? '?'} yet.` } })
  return async function rispondi({ method, percorso, corpo, query, inviaAllAssistente, chiediRipristino, ...porte }) {
    let acceso = false
    try { acceso = accesoOra() === true } catch { acceso = false }
    if (!acceso) return nonTrovata()
    const rotta = leggiPercorso(percorso)
    if (!rotta) return nonTrovata()
    if (!rotta.metodi.includes(method)) return metodo(rotta.metodi)
    // Un'origine scomparsa non autorizza il ritorno di una creazione dopo lo spegnimento.
    porte.politicaCreazione ??= () => null
    // Con le creazioni spente dalla persona il gesto non arriva al chip; lo stato si legge ancora.
    if (rotta.forma === 'firmatore' && method === 'POST' && servizio.preferenze?.creazioniOperative() === false) return errore(403, 'POLITICA_CREAZIONI')
    if (rotta.forma === 'firmatore') return await rispondiFirmatore(firmatore, method, corpo, porte)
    if (rotta.comando === 'impostazioni') return await gestisci(servizio.gestione, rotta, corpo, query, { ...porte, method, accesoOra })
    try {
      if (!servizio.preferenze.leggiPreferenze().accesa) return errore(403, 'POLITICA_CREAZIONI')
    } catch { return errore(503, 'REGISTRO_NON_DISPONIBILE') }
    const valida = servizio.preferenze.operazione()
    const operativeOra = () => accesoOra() === true && valida()
    if (rotta.forma === 'gestione') return await gestisci(servizio.gestione, rotta, corpo, query, { ...porte, method, accesoOra: operativeOra })
    let scheda
    try {
      if (rotta.forma === 'elenco') return { stato: 200, dati: {
        creazioni: await servizio.elenco(porte.politicaCreazione, operativeOra, porte.daFinestraPC === true),
      } }
      scheda = servizio.scheda(rotta.id, porte.politicaCreazione)
    } catch (e) {
      if (e.code === 'REGISTRO_NON_DISPONIBILE') return errore(503, e.code)
      throw e
    }
    if (!scheda) return nonTrovata()
    if (rotta.forma === 'scheda') return { stato: 200, dati: { creazione: scheda } }
    if (rotta.forma === 'documento') {
      let letta
      try { letta = await servizio.documento(rotta.id, rotta.versione, porte.politicaCreazione, operativeOra) }
      catch { return errore(503, 'REGISTRO_NON_DISPONIBILE') }
      if (!letta.ok && letta.codice === 'CREAZIONE_VECCHIA') return vecchia()
      if (!letta.ok) return nonTrovata()
      /* EV1-WOW (c): la carta «Attiva» mostra subito dove va, cosa legge e cosa fa: le parole del manifesto, mai il sorgente */
      const m = letta.manifesto ?? {}
      return { stato: 200, dati: { versione: rotta.versione, impronta: letta.impronta, documento: letta.documento,
        ...(letta.superfici && { superfici: letta.superfici }),
        manifesto: { intento: typeof m.intento === 'string' ? m.intento : '', posti: Array.isArray(m.posti) ? m.posti : [], capacita: m.capacita ?? { legge: [], fa: [], rete: [] } } } }
    }
    if (rotta.forma === 'azioni') {
      const esito = await servizio.controllaAzione(rotta.id, { impronta: corpo?.impronta, azione: corpo?.azione }, porte.politicaCreazione)
      if (!esito.ok && esito.codice === 'CREAZIONE_VECCHIA') return vecchia()
      if (!esito.ok) return { stato: 403, errore: { code: esito.codice, message: 'This action is not declared by the active version.' } }
      /* EV-1 lotto F: `@ToAssistant` di un'azione `chat.send` dichiarata ⇒ un messaggio all'assistente con l'origine della creazione,
         che il registro mette SOLO in processo. Il giro che apre non cambia impostazioni né creazioni e non ha il sì automatico. */
      /* EV1-WOW (b): il messaggio va SOLO alla chat che ha creato la creazione (`richiesta.sessionId` del manifesto), mai a quella
         che dice il corpo; senza un esecutore l'azione è un 501 esplicito, mai un 200 muto. */
      if (esito.azione?.capacita === 'chat.send') {
        if (typeof inviaAllAssistente !== 'function') return senzaEsecutore(esito.azione)
        if (!esito.sessionIdDOrigine) return { stato: 409, errore: { code: 'ORIGINE_SCONOSCIUTA', message: 'This creation does not know the chat that created it.' } }
        if (typeof corpo?.testo !== 'string' || !corpo.testo.trim()) {
          return { stato: 400, errore: { code: 'MESSAGGIO_NON_VALIDO', message: 'chat.send needs testo.' } }
        }
        if (corpo.testo !== esito.testo) return { stato: 403, errore: { code: 'AZIONE_NON_DICHIARATA', message: 'The message differs from the approved action.' } }
        const inviato = await inviaAllAssistente({ sessionId: esito.sessionIdDOrigine, testo: esito.testo.slice(0, 4_000), origine: { tipo: 'creazione', id: rotta.id, versione: scheda.attiva } })
        if (inviato?.ok !== true) return { stato: 409, errore: { code: inviato?.code ?? 'NON_INVIATO', message: inviato?.erroreAvvio ?? 'The message was not sent.' } }
        return { stato: 200, dati: { azione: esito.azione, inviato: true } }
      }
      return senzaEsecutore(esito.azione)
    }
    if (rotta.forma === 'letture') return await rispondiLettura({ servizio, letture, id: rotta.id, corpo, porte, operativeOra })
    if (rotta.forma === 'errori') {
      try { return { stato: 200, dati: await servizio.segnalaErrore(rotta.id, corpo, porte.politicaCreazione, operativeOra) } }
      catch (e) { return conflitti.has(e.code) ? errore(409, e.code) : errore(503, 'REGISTRO_NON_DISPONIBILE') }
    }
    if (rotta.forma === 'request_rollback') {
      if (typeof chiediRipristino !== 'function') return { stato: 403, errore: { code: 'SOLO_SU_QUESTO_PC', message: 'Use the TALOS window on this PC.' } }
      const r = scheda.ripristino
      const impronta = scheda.versioni.find((v) => v.versione === scheda.attiva)?.impronta
      if (r && impronta && corpo?.impronta === impronta && corpo.versione === r.versione && corpo.sessionId === r.sessionId) {
        const esito = await chiediRipristino(r.sessionId, { action: 'request_rollback', id: rotta.id, versione: r.versione, impronta })
        if (esito?.ok === true) return { stato: 202, dati: { versione: r.versione } }
      }
      return { stato: 409, errore: { code: 'RIPRISTINO_NON_DISPONIBILE', message: 'Cannot request restoration in this chat.' } }
    }
    if (corpo?.impronta !== undefined && corpo.impronta !== scheda.versioni.find((v) => v.versione === scheda.attiva)?.impronta)
      return { stato: 409, errore: { code: 'VERSIONE_CAMBIATA', message: 'The active version changed. Refresh and try again.' } }
    return { stato: 200, dati: await servizio.spegni(rotta.id, porte.politicaCreazione) }
  }
}
