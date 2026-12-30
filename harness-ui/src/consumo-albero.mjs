/*
 * Riga 89 (owner, 12/2026): UN conto dei consumi, sotto-agenti compresi. Modulo puro: niente disco, niente rete.
 *   - `discendenti` di ogni riga dell'elenco sta A PARTE: `usageSessione` resta il consumo proprio, perché Costi e Progetti sommano
 *     già tutte le righe.
 *   - una figlia eliminata lascia a chi le sta sopra una riga con soli id e numeri: il totale non cala e l'albero resta unito.
 *   - l'obiettivo conta i discendenti con un segnalibro (il totale già contato), così una figlia che finisce dopo il giro entra una volta.
 */
import { servizioDaEventi } from './servizio-della-sessione.mjs';

export const TIPO_FIGLIA_ELIMINATA = 'figlia-eliminata';

const intero = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
const nessuno = () => ({ numero: 0, prompt: 0, completion: 0, cached: 0 });
/** Il confutatore del /goal: i suoi token tornano già con la sua risposta (`confutazione.token`). */
const eConfutatore = (voce) => String(voce?.taskId ?? '').startsWith('confutatore:');

export const tokenDellUsage = (u) => intero(u?.prompt_tokens) + intero(u?.completion_tokens);

/** G5d: i token spesi in una lista di eventi (`consumo-fornitore`). */
export function tokenDegliEventi(eventi) {
  let token = 0;
  for (const evento of Array.isArray(eventi) ? eventi : []) {
    if (evento?.type === 'CUSTOM' && evento.name === 'consumo-fornitore') token += tokenDellUsage(evento.value?.usage);
  }
  return token;
}

/** Il consumo proprio di una sessione, servizio compreso, da ciò che l'elenco mostra già. */
const consumoProprio = (usage, servizio) => ({
  prompt: intero(usage?.prompt_tokens) + intero(servizio?.prompt_tokens),
  completion: intero(usage?.completion_tokens) + intero(servizio?.completion_tokens),
  cached: intero(usage?.cached_tokens),
});

/** Tutti i nodi: le sessioni vive e le figlie eliminate di cui resta la riga. `voce` è null per un'eliminata. */
function nodi(sessioni) {
  const tutti = new Map();
  for (const [id, voce] of sessioni) tutti.set(id, { padreId: voce?.padreId ?? null, voce, consumo: null });
  for (const [, voce] of sessioni) {
    for (const f of voce?.figlieEliminate ?? []) if (!tutti.has(f.id)) tutti.set(f.id, { padreId: f.padreId, voce: null, consumo: f.consumo });
  }
  return tutti;
}

/**
 * I nodi sotto una sessione, a ogni profondità, attraversando le figlie eliminate; i fratelli in ordine di avvio. Un nodo già
 * incontrato non si riprende: anche dati salvati con un anello finiscono.
 * @returns {Map<string, {padreId:string|null, voce:object|null, consumo:object|null}>}
 */
export function sottoAlbero(sessioni, sessionId) {
  const figliDi = new Map();
  for (const [id, nodo] of nodi(sessioni)) {
    if (!nodo.padreId) continue;
    const fratelli = figliDi.get(nodo.padreId);
    if (fratelli) fratelli.push([id, nodo]); else figliDi.set(nodo.padreId, [[id, nodo]]);
  }
  const trovati = new Map();
  const daVisitare = [sessionId];
  for (let i = 0; i < daVisitare.length; i += 1) {
    const figli = (figliDi.get(daVisitare[i]) ?? []).sort(([, a], [, b]) => String(a.voce?.avviataAlle ?? '').localeCompare(String(b.voce?.avviataAlle ?? '')));
    for (const [id, nodo] of figli) {
      if (id === sessionId || trovati.has(id)) continue;
      trovati.set(id, nodo);
      daVisitare.push(id);
    }
  }
  return trovati;
}

/** Una passata dalle foglie in su: ogni nodo passa al padre sé stesso e i suoi. Chi sta in un anello non è mai pronto: si finisce. */
function sommaDalleFoglie(tutti, consumoDi) {
  const somme = new Map();
  const attesi = new Map();
  for (const [id, nodo] of tutti) {
    somme.set(id, nessuno());
    if (nodo.padreId) attesi.set(nodo.padreId, (attesi.get(nodo.padreId) ?? 0) + 1);
  }
  const pronti = [...tutti.keys()].filter((id) => !attesi.has(id));
  for (let i = 0; i < pronti.length; i += 1) {
    const nodo = tutti.get(pronti[i]);
    const padre = nodo.padreId ? somme.get(nodo.padreId) : null;
    if (!padre) continue;
    const sotto = somme.get(pronti[i]);
    const proprio = nodo.consumo ?? consumoDi(pronti[i], nodo.voce);
    padre.numero += 1 + sotto.numero;
    for (const campo of ['prompt', 'completion', 'cached']) padre[campo] += proprio[campo] + sotto[campo];
    attesi.set(nodo.padreId, attesi.get(nodo.padreId) - 1);
    if (attesi.get(nodo.padreId) === 0) pronti.push(nodo.padreId);
  }
  return somme;
}

/** Per `righe.map(...)` sull'elenco: ogni riga riceve `discendenti`, e il conto si fa UNA volta per tutto l'elenco. */
export function conDiscendenti(sessioni) {
  let somme = null;
  return (riga, _indice, righe) => {
    if (!somme) {
      const perId = new Map(righe.map((r) => [r.sessionId, r]));
      somme = sommaDalleFoglie(nodi(sessioni), (id) => consumoProprio(perId.get(id)?.usageSessione, perId.get(id)?.servizio));
    }
    return { ...riga, discendenti: somme.get(riga.sessionId) ?? nessuno() };
  };
}

/** Lo stesso numero dell'elenco per UNA sessione (il rapporto): `discendenti`, e `complessivo` = proprio + servizio + discendenti. */
export function consumoComplessivo(sessioni, sessionId, usageDi) {
  const diVoce = (voce) => consumoProprio(usageDi(voce?.eventi ?? []), servizioDaEventi(voce?.eventi ?? []));
  const radice = sessioni.get(sessionId);
  const tutti = sottoAlbero(sessioni, sessionId);
  tutti.set(sessionId, { padreId: radice?.padreId ?? null, voce: radice, consumo: null });
  const discendenti = sommaDalleFoglie(tutti, (_id, voce) => diVoce(voce)).get(sessionId);
  const proprio = diVoce(radice);
  return {
    discendenti,
    complessivo: { prompt: proprio.prompt + discendenti.prompt, completion: proprio.completion + discendenti.completion, cached: proprio.cached + discendenti.cached },
  };
}

/* ── Una figlia eliminata ── */

/** La riga che resta di una figlia eliminata: id e numeri, mai un testo. `token` è ciò che conta per l'obiettivo (0 per il confutatore). */
export function rigaFigliaEliminata(id, voce, usageDi) {
  const consumo = consumoProprio(usageDi(voce.eventi ?? []), servizioDaEventi(voce.eventi ?? []));
  return { tipo: TIPO_FIGLIA_ELIMINATA, id, padreId: voce.padreId, consumo: { ...consumo, token: eConfutatore(voce) ? 0 : tokenDegliEventi(voce.eventi) } };
}

/** Le righe valide di un giornale. Un archivio di prima non ne ha: elenco vuoto. */
export function figlieEliminateDaRecord(record) {
  const id = (x) => typeof x === 'string' && x !== '';
  const numero = (n) => Number.isSafeInteger(n) && n >= 0;
  return record
    .filter((r) => r?.tipo === TIPO_FIGLIA_ELIMINATA && id(r.id) && id(r.padreId) && ['prompt', 'completion', 'cached', 'token'].every((c) => numero(r.consumo?.[c])))
    .map((r) => ({ id: r.id, padreId: r.padreId, consumo: r.consumo }));
}

/**
 * Da chiamare SOLO a cancellazione riuscita, con la sessione già fuori da `sessioni`. La riga va al padre; se il padre è già stato
 * eliminato, a chi tiene la SUA riga. Ciò che la figlia teneva passa con lei. Senza nessuno sopra non si scrive niente.
 */
export async function lasciaIlConsumoAlPadre({ sessioni, sessionId, voce, usageDi, scrivi }) {
  if (!voce?.padreId) return;
  const tiene = sessioni.has(voce.padreId) ? voce.padreId
    : [...sessioni].find(([, altra]) => altra?.figlieEliminate?.some((f) => f.id === voce.padreId))?.[0];
  if (!tiene) return;
  const { tipo, ...figlia } = rigaFigliaEliminata(sessionId, voce, usageDi);
  const lasciate = [figlia, ...(voce.figlieEliminate ?? [])];
  const sopra = sessioni.get(tiene);
  sopra.figlieEliminate = [...(sopra.figlieEliminate ?? []), ...lasciate];
  for (const f of lasciate) {
    try { await scrivi(tiene, { tipo, ...f }); }
    catch (errore) { console.error(`[session-store] usage of deleted sub-agent NOT written for ${tiene}:`, errore?.message ?? errore); }
  }
}

/* ── L'obiettivo ── */

/** Quanto hanno speso finora i discendenti di una sessione, confutatore escluso (è già contato a parte). */
export function tokenDeiDiscendenti(sessioni, sessionId) {
  let token = 0;
  for (const nodo of sottoAlbero(sessioni, sessionId).values()) {
    if (nodo.consumo) token += intero(nodo.consumo.token);
    else if (!eConfutatore(nodo.voce)) token += tokenDegliEventi(nodo.voce?.eventi);
  }
  return token;
}

/** Un obiettivo nuovo, o di una versione di prima, comincia a contare i discendenti da adesso: la spesa passata non è sua. */
export function conSegnalibro(obiettivo, sessioni, sessionId) {
  if (!obiettivo || Object.hasOwn(obiettivo, 'tokenDiscendenti')) return obiettivo;
  return { ...obiettivo, tokenDiscendenti: tokenDeiDiscendenti(sessioni, sessionId) };
}

/**
 * I fatti del giro appena finito: i token (del giro, più quelli dei discendenti dopo il segnalibro), le scritture di file, e il
 * segnalibro nuovo, che si salva INSIEME al conto del ciclo: un ciclo scartato non perde e non conta due volte. Una ripresa non ha un
 * giro alle spalle: i discendenti restano al giro dopo.
 */
export function contoDelGiro(voce, sessioni, { ripresa = false } = {}) {
  if (ripresa) return { token: 0, scritture: 0, discendenti: undefined };
  const eventi = Array.isArray(voce.eventi) ? voce.eventi : [];
  const inizio = eventi.findLastIndex((evento) => evento?.type === 'RunStarted');
  const delGiro = inizio >= 0 ? eventi.slice(inizio) : eventi;
  const scritture = delGiro.filter((evento) => evento?.type === 'ToolCallStart' && (evento.toolCallName === 'scrivi' || evento.toolCallName === 'file_edit')).length;
  const finora = tokenDeiDiscendenti(sessioni, voce.sessionId);
  const contati = voce.obiettivo?.tokenDiscendenti ?? finora;
  return { token: tokenDegliEventi(delGiro) + Math.max(0, finora - contati), scritture, discendenti: Math.max(contati, finora) };
}
