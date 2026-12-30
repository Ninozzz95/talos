/* EV-1, lotto E: le porte HTTP delle creazioni, tolte da `http-app.mjs` per il cricchetto delle taglie (comportamento identico).
   Sono usate SOLO a porte di Evolution accese: spente, `createHttpApp` non passa mai di qui. */
import { gettoneUguale } from './gettone.mjs';
import { ORIGINE_REMOTA } from './origine-remota.mjs';

/* I due 403 delle creazioni, mandati SOLO a porte di Evolution accese. Fuori dai codici dichiarati di proposito: un codice
   dichiarato vuole la sua voce nel dizionario di `frontend/`, che questo lotto non tocca; le frasi arrivano col lotto dello schermo. */
export const CODICE_SOLO_SU_QUESTO_PC = 'SOLO_SU_QUESTO_PC';
export const CODICI_DELLE_CREAZIONI = new Set([CODICE_SOLO_SU_QUESTO_PC, 'AZIONE_NON_DICHIARATA', 'AZIONE_SENZA_ESECUTORE', 'ORIGINE_SCONOSCIUTA', 'MESSAGGIO_NON_VALIDO', 'VERSIONE_CAMBIATA', 'RIPRISTINO_NON_DISPONIBILE',
  'GESTIONE_NON_VALIDA', 'POLITICA_CREAZIONI', 'STATO_NON_VALIDO', 'APPROVAZIONE_PENDENTE', 'NUOVA_APPROVAZIONE_RICHIESTA', 'RIPRESA_NON_DISPONIBILE', 'REGISTRO_NON_DISPONIBILE',
  /* 21/12: la rotta del firmatore e i codici di `ErroreDelFirmatore` che ne escono */
  'FIRMATORE_ASSENTE', 'FIRMATORE_NON_DISPONIBILE', 'SCELTA_NON_VALIDA', 'CONFERMA_MANCANTE', 'NESSUN_RIFIUTO', 'CHIAVE_REGISTRATA', 'REGISTRO_ILLEGGIBILE',
  'TPM_ERRORE', 'TPM_ASSENTE', 'CHIAVE_TPM_RIFIUTATA', 'DPAPI_MUTO', 'CHIAVE_SOFTWARE_DIVERSA',
  'LETTURA_NON_DICHIARATA', 'LETTURA_SENZA_ESECUTORE', 'LETTURA_SCARTATA', 'LETTURA_NON_RIUSCITA', 'LETTURA_SOLO_SUL_PC', 'CHAT_ORIGINE_ASSENTE', 'CREAZIONE_SPENTA', 'TROPPE_LETTURE']);
const FRASE_SOLO_SUL_PC = 'This creation is refreshed on the PC.';
/** Lotto B1: un rifiuto di una lettura porta la sua frase, scritta dal server in `evoluzione/rotte.mjs`, mai il testo di un errore. */
const conFrase = (busta, frase) => (typeof frase === 'string' && busta?.error ? { ...busta, error: { ...busta.error, message: frase, ...(busta.error.explanation !== undefined && { explanation: frase }) } } : busta);
export const INTESTAZIONE_FINESTRA_PC = 'x-talos-finestra-pc';

/**
 * Questa richiesta viene dalla cornice principale della finestra di QUESTO PC? Solo dalla shell (intestazione col terzo gettone, mai
 * visibile alla pagina), mai da un'origine remota, mai da un'altra finestra (la guardia d'origine del sì). Chi non è la finestra del PC
 * si iscrive col registro che glielo dice (la carta «Attiva» gli arriva ridotta).
 */
export function creaPorteFinestraPC({ creazioni, sessionRegistry, gettoneFinestraPC, token, rifiutoOrigineApprovazione }) {
  const daFinestraPC = (req) => !req[ORIGINE_REMOTA] && !rifiutoOrigineApprovazione(req, { token })
    && typeof gettoneFinestraPC === 'string' && /^[a-f0-9]{64}$/u.test(gettoneFinestraPC) && gettoneUguale(req.headers[INTESTAZIONE_FINESTRA_PC], gettoneFinestraPC);
  const registroPerLeIscrizioni = (req) => {
    if (!creazioni || !sessionRegistry) return sessionRegistry;
    const dallaFinestra = daFinestraPC(req);
    return Object.create(sessionRegistry, { iscriviti: { value: (id, ascoltatore, daSequenza, opzioni) => sessionRegistry.iscriviti(id, ascoltatore, daSequenza, { ...opzioni, daFinestraPC: dallaFinestra }) } });
  };
  return { daFinestraPC, registroPerLeIscrizioni };
}

/** La scrittura rifiutata da un altro sito è una rotta di gestione delle creazioni (403 col codice delle creazioni)? */
export function scritturaDiGestione(creazioni, req) {
  const percorso = req.url?.split('?')[0];
  return Boolean(creazioni && percorso?.startsWith(`${creazioni.prefisso}/`) &&
    percorso.split('/').includes('gestione') && creazioni.accesoOra?.() === true);
}

/** Le due bandiere di Evolution nell'elenco delle sessioni, solo per la finestra del PC. Spenta, la risposta resta identica. */
export function bandiereEvoluzione(creazioni, req, data) {
  if (creazioni && !req[ORIGINE_REMOTA]) {
    try {
      if (creazioni.accesoOra?.() === true) {
        const sospesa = creazioni.operativeOra?.() === false;
        data.evoluzione = true;
        if (sospesa) data.creazioniSospese = true;
      }
    } catch { /* spenta */ }
  }
}

/**
 * Le rotte delle creazioni, solo a porte accese (spente: nessun ramo, il 404 di una rotta inventata in fondo a `createHttpApp`).
 * Il ponte può modificare la presentazione o riportare una creazione fra le spente. Rende `true` se la rotta era sua.
 */
export async function rispondiCreazioni(req, res, url, method, d) {
  const { creazioni, sessionRegistry, clock, token, sendJson, errorEnvelope, successEnvelope, requireNoQuery, leggiCorpoJson,
    normalizeError, rifiutoOrigineApprovazione, codiciApi, daFinestraPC, elencaCartelleProgetto, automationStore } = d;
  if (!(creazioni && typeof creazioni.rispondi === 'function' && typeof creazioni.prefisso === 'string'
    && (url.pathname === creazioni.prefisso || url.pathname.startsWith(`${creazioni.prefisso}/`)))) return false;
  const gestione = url.pathname.slice(creazioni.prefisso.length).split('/').includes('gestione');
  const intestazioni = gestione ? { 'Cache-Control': 'private, no-store' } : {};
  try {
    if (!gestione) requireNoQuery(url);
    if (gestione && creazioni.accesoOra?.() !== true) {
      sendJson(res, 404, errorEnvelope('NOT_FOUND', clock), method);
      return true;
    }
    const pc = daFinestraPC(req);
    const dispositivoId = req[ORIGINE_REMOTA]?.dispositivoId;
    const gestioneRemota = method === 'POST' && /\/gestione\/(ripristina|spegni|aspetto|ordine|impostazioni|preferenze)$/u.test(url.pathname)
      && typeof dispositivoId === 'string' && dispositivoId.length > 0;
    if (gestione && !gestioneRemota && (req[ORIGINE_REMOTA] || (method === 'POST' && !pc))) {
      sendJson(res, 403, errorEnvelope(CODICE_SOLO_SU_QUESTO_PC, clock), method, intestazioni);
      return true;
    }
    const lettura = !gestione && method === 'POST' && url.pathname.endsWith('/letture');
    if (lettura && req[ORIGINE_REMOTA] && creazioni.accesoOra?.() === true) {
      sendJson(res, 403, conFrase(errorEnvelope('LETTURA_SOLO_SUL_PC', clock), FRASE_SOLO_SUL_PC), method);
      return true;
    }
    if (!gestione && (req[ORIGINE_REMOTA] || (method === 'POST' && rifiutoOrigineApprovazione(req, { token })))) {
      sendJson(res, 403, errorEnvelope('REMOTE_ORIGIN_FORBIDDEN', clock), method);
      return true;
    }
    const corpo = method === 'POST' ? await leggiCorpoJson(req, 4 * 1024) : null;
    /* EV-1 lotto F: `chat.send` di una creazione ⇒ un giro con l'origine `creazione`, messa solo in processo dal registro */
    const inviaAllAssistente = typeof sessionRegistry?.riprendiDaCreazione === 'function'
      ? ({ sessionId, testo, origine }) => sessionRegistry.riprendiDaCreazione(sessionId, testo, origine) : undefined;
    const chiediRipristino = pc && typeof sessionRegistry?.richiediRipristinoCreazione === 'function'
      ? (id, args) => sessionRegistry.richiediRipristinoCreazione(id, args) : undefined;
    /* Lotto B1: le fonti delle letture interne, le stesse delle schermate; quali campi escono lo dice solo `esecutore-letture.mjs` */
    const fontiLetture = lettura && { attivita: () => sessionRegistry.elencaAttivitaPersonali(), note: () => sessionRegistry.elencaNotePersonali(),
      memorie: () => sessionRegistry.elencaMemoriePersonali(), libreria: (id) => sessionRegistry.elencaLibreria(id), sessioni: () => sessionRegistry.elenca(),
      progetti: () => elencaCartelleProgetto(), automazioni: () => automationStore };
    const esito = await creazioni.rispondi({ method, percorso: url.pathname, corpo, inviaAllAssistente, chiediRipristino, ...(lettura && { fontiLetture }),
      query: url.searchParams, daFinestraPC: pc, ...(gestioneRemota && { dispositivoId }),
      politicaCreazione: richiesta => sessionRegistry?.politicaCreazione?.(richiesta),
      pendenteCreazione: ({ sessionId }) => pc ? sessionRegistry?.domandaInAttesa?.(sessionId, { daFinestraPC: true }) : null,
      modificaCreazione: (richiesta, dati) => pc && sessionRegistry?.modificaCreazione?.(richiesta, dati),
      richiediRipresaCreazione: (richiesta, carta) => sessionRegistry?.richiediRipresaCreazione?.(richiesta, carta),
      differisciCreazione: (richiesta, args) => sessionRegistry?.differisciCreazione?.(richiesta, args) });
    if (method === 'POST' && url.pathname === creazioni.prefisso + '/gestione/impostazioni' &&
        esito?.dati?.accesa === false) sessionRegistry?.sospendiCreazioni?.();
    if (esito?.dati !== undefined) { sendJson(res, esito.stato, successEnvelope(esito.dati, clock), method, { 'Cache-Control': 'private, no-store' }); return true; }
    const codice = esito?.stato === 404 ? 'NOT_FOUND' : esito?.stato === 405 ? 'METHOD_NOT_ALLOWED'
      : CODICI_DELLE_CREAZIONI.has(esito?.errore?.code) || codiciApi.has(esito?.errore?.code) ? esito.errore.code : 'INTERNAL_ERROR';
    const busta = errorEnvelope(codice, clock, { errore: esito?.errore ?? null });
    sendJson(res, esito?.stato ?? 404, lettura && CODICI_DELLE_CREAZIONI.has(codice) ? conFrase(busta, esito.errore.message) : busta, method, { ...intestazioni, ...(esito?.allow && { Allow: esito.allow }) });
  } catch (error) {
    const normalized = normalizeError(error);
    const codice = gestione && normalized.statusCode === 400 ? 'GESTIONE_NON_VALIDA' : normalized.code;
    sendJson(res, normalized.statusCode, errorEnvelope(codice, clock, { errore: error }), method, intestazioni);
  }
  return true;
}
