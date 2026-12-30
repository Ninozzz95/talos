/*
 * CONSUMO DI SESSIONE — un posto solo che sa distinguere «questo invio» da
 * «tutta la conversazione».
 *
 * ⛔⛔⛔ 06/9, difetto CB-04 della seconda caccia: la Board dichiarava «2 giri ·
 * 22,3k token · cache 0%» su una sessione in cui il registro aveva
 * `cached_tokens: 10112` misurati e poi persi, e i giri veri erano 5.
 * Riprodotto e misurato su tre invii veri (sonda `.gravi/sonde/01-consumo.mjs`,
 * sessione 53ea52d1-4ead-4bcd-9eef-837d37e3d534): totale vero {23.060 dentro,
 * 121 fuori, 15.232 in cache, 3 giri}, totale mostrato {7.716, 25, 7.616, 1} —
 * cioè il solo ultimo invio.
 *
 * CAUSA: il kernel dichiara il suo contatore DENTRO il ciclo di una singola
 * esecuzione (`talosHarness.mjs:4560`) e lo azzera a ogni invio; l'evento
 * `/usage` è quindi cumulativo dentro un invio e non fra invii. Chi teneva
 * solo l'ultimo teneva il totale di un turno.
 *
 * RICERCA WEB 06/09/2026, PRIMA di scrivere — i vincoli:
 *  · OpenAI, «Counting tokens» (developers.openai.com/api/docs/guides/
 *    token-counting): `usage` è riportato PER RICHIESTA, e sommare i turni è
 *    compito di chi chiama — nessun campo lo fa per noi;
 *  · OpenRouter, «Prompt Caching» (openrouter.ai/docs/guides/best-practices/
 *    prompt-caching): il tasso di cache di una sessione è
 *    «sum all cached_tokens / sum total prompt_tokens» — pesato sui token, non
 *    la media delle percentuali dei singoli invii;
 *  · LangSmith, «Cost tracking» (docs.langchain.com/langsmith/cost-tracking):
 *    «A trace covers one turn. A session covers a whole conversation» — mostrare
 *    l'uno dove è promesso l'altro è un guasto noto, non una sfumatura.
 *
 * ⇒ DUE numeri diversi, e ognuno al suo posto:
 *   · il TURNO (`usage`) — lo vuole il tetto dei giri («9 su 24») e la
 *     «Finestra del contesto», che misura quanto è pieno il contesto ADESSO;
 *   · la SESSIONE (`usageSessione`) — la vogliono la Board, il piede della
 *     chat, la pagina Costi e il nodo «Main» dell'albero, che promettono tutti
 *     il consumo della conversazione.
 */

import { linguaCorrenteDiT, t, tn } from './lingua.js';
const localeUI = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT');
const numero = (valore) => (Number.isFinite(Number(valore)) ? Number(valore) : null);

/**
 * Somma due totali di consumo. `null` + `null` resta `null` (⛔ «non misurato»
 * non è «zero»); un campo assente da una sola parte non azzera l'altra.
 * @param {object|null} a totale accumulato finora
 * @param {object|null} b totale di un'altra esecuzione
 */
export function sommaUsage(a, b) {
  if (!a || typeof a !== 'object') return b && typeof b === 'object' ? { ...b } : null;
  if (!b || typeof b !== 'object') return { ...a };
  const somma = (chiave) => {
    const x = numero(a[chiave]); const y = numero(b[chiave]);
    if (x === null && y === null) return null;
    return (x ?? 0) + (y ?? 0);
  };
  const risultato = { ...a, ...b };
  for (const chiave of ['prompt_tokens', 'completion_tokens', 'cached_tokens', 'giri']) {
    const valore = somma(chiave);
    if (valore === null) delete risultato[chiave]; else risultato[chiave] = valore;
  }
  // ⛔ La velocità NON si somma: è un tasso. Resta quella dell'ultimo invio.
  if (numero(b.tokens_per_second) === null && numero(a.tokens_per_second) !== null) risultato.tokens_per_second = a.tokens_per_second;
  return risultato;
}

/**
 * Il consumo dell'intera sessione da una riga di `GET /api/v1/sessions`.
 * ⛔ Ripiego su `usage` (il solo ultimo invio) unicamente quando il server non
 * dichiara `usageSessione`: una sessione con un invio solo dà lo stesso numero,
 * e una vecchia registrazione è meglio letta al ribasso che non letta affatto.
 */
export function usageDellaSessione(sessione) {
  if (!sessione || typeof sessione !== 'object') return null;
  if (sessione.usageSessione && typeof sessione.usageSessione === 'object') return conServizio(sessione.usageSessione, sessione.servizio);
  return sessione.usage && typeof sessione.usage === 'object' ? conServizio(sessione.usage, sessione.servizio) : null;
}

/*
 * Spesa dei riassunti, il totale «dove c'è già» (owner 30/10/2026 sera, consigliata; contratto CONTRATTO-SPESA-RIASSUNTI-SCHEDA-CONTESTO,
 * forma per fonte del totale con l'OK di CLI, Mobile e Performance). Il server dichiara accanto a `usageSessione` il campo `servizio`
 * (`servizio-della-sessione.mjs`): le chiamate di servizio pagate — riassunti, /compact, giudici — che `usageSessione` non contiene
 * (il motore del contesto ci sta già). Si aggiunge così com'è ai token d'entrata e d'uscita: Costi, Bacheca, Progetti e l'albero
 * leggono tutti da qui e dicono lo stesso numero. ⛔ Giri e cache restano quelli della chat; la base della percentuale di cache resta
 * il prompt della chat (`prompt_tokens_con_cache`), così la percentuale non scende per un riassunto.
 */
export function conServizio(usage, servizio) {
  if (!usage || typeof usage !== 'object') return usage ?? null;
  if (!servizio || typeof servizio !== 'object') return usage;
  const dentro = numero(servizio.prompt_tokens) ?? 0;
  const fuori = numero(servizio.completion_tokens) ?? 0;
  if (dentro === 0 && fuori === 0) return usage;
  const prompt = numero(usage.prompt_tokens);
  const completion = numero(usage.completion_tokens);
  return {
    ...usage,
    prompt_tokens: (prompt ?? 0) + dentro,
    completion_tokens: (completion ?? 0) + fuori,
    prompt_tokens_con_cache: numero(usage.prompt_tokens_con_cache) ?? prompt ?? 0,
    servizio: { prompt_tokens: dentro, completion_tokens: fuori },
  };
}

const breve = (v) => {
  const f = (x) => new Intl.NumberFormat(localeUI(), { maximumFractionDigits: 1 }).format(x);
  return v >= 999_950 ? `${f(v / 1e6)}M` : v >= 999.95 ? `${f(v / 1e3)}k` : f(v);
};
const misurato = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const tokenDi = (u) => (misurato(u?.prompt_tokens) && misurato(u?.completion_tokens) ? u.prompt_tokens + u.completion_tokens : null);
const tokenDiscendenti = (d) => (misurato(d?.prompt) ? d.prompt : 0) + (misurato(d?.completion) ? d.completion : 0);

/** Riga 89: «Di cui 48k di 3 sotto-agenti»; vuoto senza sotto-agenti o senza token loro. Le stesse parole in piede, Bacheca e pannello. */
export function titoloDiscendenti(d) {
  const token = tokenDiscendenti(d);
  if (!Number.isSafeInteger(d?.numero) || d.numero <= 0 || token === 0) return '';
  return tn('consumo.agenti.diCuiOne', 'consumo.agenti.diCuiMany', d.numero, { token: breve(token) });
}

/**
 * Riga 89 (owner, 12/2026) — il totale della conversazione coi sotto-agenti a ogni profondità, da una riga di `GET /api/v1/sessions`.
 * Piede e Bacheca leggono da qui e dicono lo stesso numero. ⛔ `usageDellaSessione` resta il consumo PROPRIO: Costi e Progetti sommano le
 * righe, e coi discendenti dentro conterebbero due volte le figlie. `vivo` è il consumo proprio che il piede conosce adesso: durante un
 * giro è più nuovo della riga, e vale il maggiore dei due, così il numero non scende. Una riga senza `discendenti` si legge come prima.
 * @returns {{token:number|null, titolo:string}}
 */
export function consumoComplessivo(riga, vivo) {
  const nellElenco = tokenDi(usageDellaSessione(riga));
  const d = riga?.discendenti;
  if (!d || typeof d !== 'object') return { token: vivo === undefined ? nellElenco : vivo, titolo: '' };
  const proprio = nellElenco === null ? vivo ?? null : Math.max(nellElenco, vivo ?? 0);
  const sotto = tokenDiscendenti(d);
  return { token: proprio === null && sotto === 0 ? null : (proprio ?? 0) + sotto, titolo: titoloDiscendenti(d) };
}

/**
 * ⛔ 14/09, giro vero della coda — i giri della SESSIONE: quelli col consumo misurato (`usageSessione.giri`) più le chiamate
 * partite e poi fermate (`giriFermati`, dal server), che sono giri veri senza consumo dichiarato. Misurato sul registro del
 * banco: 7 invii, 6 fermati, e la barra diceva «1 giro». Un posto solo, perché barra, Board e Costi dicano lo stesso numero.
 * @returns {{giri:number|null, fermati:number}} `giri` è `null` quando non c'è né una misura né un giro fermato
 */
export function giriDellaSessione(sessione) {
  const misurati = usageDellaSessione(sessione)?.giri;
  const conMisura = Number.isFinite(misurati) ? misurati : null;
  const fermati = Number.isSafeInteger(sessione?.giriFermati) && sessione.giriFermati > 0 ? sessione.giriFermati : 0;
  if (conMisura === null && fermati === 0) return { giri: null, fermati: 0 };
  return { giri: (conMisura ?? 0) + fermati, fermati };
}

/** Il titolo che spiega perché i token non contano i giri fermati — le stesse parole ovunque compaia il numero. */
export function spiegaGiriFermati(fermati) {
  if (!Number.isSafeInteger(fermati) || fermati <= 0) return '';
  return tn('varie.usage.stoppedTurnsOne', 'varie.usage.stoppedTurnsMany', fermati);
}

/** Quanti INVII ci sono dietro un totale di sessione (`null` quando non è dichiarato). */
export function esecuzioniDellaSessione(sessione) {
  const u = sessione?.usageSessione;
  return u && Number.isFinite(Number(u.esecuzioni)) ? Number(u.esecuzioni) : null;
}

/** BC-48 C — stessa misura e stesse parole nell'inspector e nei costi. Mai null → 0. */
export function testoRiusoCache(misura) {
  const p = misura?.percentuale; const giri = misura?.giriMisurati;
  if (!Number.isFinite(p) || p < 0 || p > 100 || !Number.isSafeInteger(giri) || giri <= 0) return t('varie.usage.notMeasured');
  const numero = new Intl.NumberFormat(localeUI(), { maximumFractionDigits: 0 }); // 03/10/2026: il formato della lingua corrente, non «it-IT» fisso
  return tn('varie.usage.cacheReuseOne', 'varie.usage.cacheReuseMany', giri, { percent: numero.format(p), n: numero.format(giri) });
}
