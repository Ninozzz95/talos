// @ts-nocheck — riceve il registro e il corpo già letto dalla catena delle rotte
/*
 * Riga 316, N1d: ciò che fanno le tre rotte che cambiano una voce della coda (`/queue/annulla`, `/queue/modifica`, `/queue/riordina`). Qui si
 * controlla la forma del corpo e si compone la risposta; indirizzi, metodi e controlli d'accesso restano in `http-app.mjs`.
 */
const AZIONI = new Set(['apri', 'rinnova', 'annulla', 'salva']);
const eId = (valore) => typeof valore === 'string' && valore.length > 0;

function pretendi(vero, atteso) {
  if (vero) return;
  const errore = new Error(`Invalid body: expected ${atteso}`);
  errore.code = 'QUERY_INVALID';
  throw errore;
}

/** @returns {Promise<{esito:object, dati:() => object}>} l'esito del registro (anche un rifiuto) e i dati della risposta riuscita */
export async function cambiaLaCoda(sessionRegistry, percorso, sessionId, corpo) {
  if (percorso.endsWith('/annulla')) {
    /* ⭐ 14/09 — «Togli» toglie il messaggio che la persona VEDE (`id`); senza corpo resta il comportamento di prima. */
    pretendi(!corpo || !Object.hasOwn(corpo, 'id') || eId(corpo.id), '{id?}');
    const esito = sessionRegistry.svuotaCoda(sessionId, eId(corpo?.id) ? { id: corpo.id } : {});
    return { esito, dati: () => ({ ok: true, rimosso: esito.rimosso, ...(esito.coda ? { coda: esito.coda } : {}) }) };
  }
  if (percorso.endsWith('/riordina')) {
    pretendi(Number.isSafeInteger(corpo?.revisione) && Array.isArray(corpo.ids) && corpo.ids.every(eId), '{revisione, ids}');
    const esito = await sessionRegistry.riordinaCoda(sessionId, { revisione: corpo.revisione, ids: corpo.ids });
    return { esito, dati: () => ({ coda: esito.coda }) };
  }
  pretendi(eId(corpo?.id) && Number.isSafeInteger(corpo.revisione) && AZIONI.has(corpo.azione)
    && (corpo.segno === undefined || corpo.segno === null || eId(corpo.segno))
    && (corpo.azione !== 'salva' || typeof corpo.testo === 'string'), '{id, revisione, azione: apri|rinnova|annulla|salva, testo?, segno?}');
  const { id, revisione, azione, testo, segno = null } = corpo;
  const esito = await sessionRegistry.modificaCoda(sessionId, { id, revisione, azione, segno, ...(azione === 'salva' ? { testo } : {}) });
  return { esito, dati: () => ({ coda: esito.coda, ...(esito.segno ? { segno: esito.segno } : {}) }) };
}
