/* Contratto «notifiche» (31/10/2026) e motore locale dell'app ospite (18/10/2026): le due rotte, tolte da `http-app.mjs` per il
   cricchetto delle taglie (comportamento identico). Ognuna rende `true` se la rotta era sua. */
import { creaRotteNotifiche } from './notifiche-rotte.mjs';
import { ROTTA_ACCESSO_LOCALE_OSPITE, ROTTA_DIMENTICA_LOCALE_OSPITE } from './accesso-locale-ospite.mjs';
import { ORIGINE_REMOTA } from './origine-remota.mjs';

export async function rispondiNotifiche(req, res, url, method, d) {
  const { clock, token, sendJson, errorEnvelope, successEnvelope, requireNoQuery, leggiCorpoJson, normalizeError,
    rifiutoOrigineApprovazione, codiciApi, notificheFn } = d;
  if (!(url.pathname === '/api/v1/notifications' || url.pathname.startsWith('/api/v1/notifications/'))) return false;
  try {
    if (method !== 'GET') requireNoQuery(url);
    if (req[ORIGINE_REMOTA] || (method === 'POST' && rifiutoOrigineApprovazione(req, { token }))) {
      sendJson(res, 403, errorEnvelope('REMOTE_ORIGIN_FORBIDDEN', clock), method);
      return true;
    }
    const corpo = method === 'POST' ? await leggiCorpoJson(req, 64 * 1024) : null;
    const esito = await creaRotteNotifiche({ registro: notificheFn() })({ method, percorso: url.pathname, query: url.searchParams, corpo });
    if (esito?.dati !== undefined) { sendJson(res, esito.stato, successEnvelope(esito.dati, clock), method, { 'Cache-Control': 'private, no-store' }); return true; }
    const codice = esito?.stato === 404 ? 'NOT_FOUND' : esito?.stato === 405 ? 'METHOD_NOT_ALLOWED' : esito?.errore?.code;
    sendJson(res, esito?.stato ?? 404, errorEnvelope(codiciApi.has(codice) ? codice : 'INTERNAL_ERROR', clock, { errore: esito?.errore ?? null }), method, esito?.allow ? { Allow: esito.allow } : undefined);
  } catch (error) { const normalized = normalizeError(error); sendJson(res, normalized.statusCode, errorEnvelope(normalized.code, clock, { errore: error }), method); }
  return true;
}

/* 18/10/2026 — il motore locale dell'app (contratto con la sessione mobile): `access` tiene socket, chiave, modello e finestra;
   `access/remove` lo dimentica. La chiave non torna mai indietro: la risposta è lo `stato()` dell'accesso. */
export async function rispondiAccessoLocaleOspite(req, res, url, method, d) {
  const { clock, sendJson, errorEnvelope, successEnvelope, requireNoQuery, leggiCorpoJson, normalizeError, accessoLocaleOspite } = d;
  if (!(url.pathname === ROTTA_ACCESSO_LOCALE_OSPITE || url.pathname === ROTTA_DIMENTICA_LOCALE_OSPITE)) return false;
  try {
    if (method !== 'POST') { sendJson(res, 405, errorEnvelope('METHOD_NOT_ALLOWED', clock), method, { Allow: 'POST' }); return true; }
    requireNoQuery(url);
    if (!accessoLocaleOspite?.attivo) throw Object.assign(new Error('This server does not take a local engine from an app.'), { code: 'LOCAL_GUEST_DISABLED' });
    const corpo = await leggiCorpoJson(req, 4 * 1024);
    if (url.pathname === ROTTA_DIMENTICA_LOCALE_OSPITE) {
      if (corpo && (typeof corpo !== 'object' || Array.isArray(corpo) || Object.keys(corpo).length > 0)) throw Object.assign(new Error('The remove request takes no fields.'), { code: 'QUERY_INVALID' });
      accessoLocaleOspite.dimentica();
    } else {
      const rifiuto = await accessoLocaleOspite.ricevi(corpo);
      if (rifiuto) throw rifiuto;
    }
    sendJson(res, 200, successEnvelope(accessoLocaleOspite.stato(), clock), method, { 'Cache-Control': 'private, no-store' });
  } catch (error) { const normalized = normalizeError(error); sendJson(res, normalized.statusCode, errorEnvelope(normalized.code, clock, { errore: error }), method); }
  return true;
}
