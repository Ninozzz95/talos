/**
 * VELOCITA V1.2, seconda meta (riga 309 dell owner, 18/12/2026): il PRERISCALDO della cache dei prompt di Anthropic.
 * Scelta dell owner del 18/12: «preriscaldo della cache acceso di serie».
 *
 * La forma e quella UFFICIALE (platform.claude.com/llms-full.txt, «Pre-warm prompt cache with max_tokens: 0», letta il 18/12/2026):
 * una richiesta con `max_tokens: 0` e lo STESSO prefisso della richiesta vera; la risposta ha `content: []`, `stop_reason: "max_tokens"`
 * e un `usage` pieno, e la scrittura in cache si paga come `cache_creation_input_tokens` (1,25 volte l ingresso col TTL di 5 minuti,
 * platform.claude.com/docs/en/about-claude/pricing). La cache vale 5 minuti e si rinnova a ogni uso; un colpo chiede il prefisso
 * IDENTICO «up to and including the block marked with cache control», nell ordine tools, system, messages.
 *
 * Il prefisso NON si ricostruisce qui: si RICORDA dal filo. `avvolgi` sta sulla fetch delle richieste vere verso Anthropic con la chiave
 * API e tiene in memoria (mai su disco) gli stessi oggetti `tools`, `system` e i messaggi fino al primo segno `cache_control`. Il preriscaldo
 * rimanda proprio quelli: identici al byte, perche sono gli stessi valori.
 * Le INTESTAZIONI invece non si ricordano mai (giudice, 18/12): portano la chiave. Al momento del preriscaldo si rifanno con la stessa
 * via del giro vero (`rifai`: la destinazione si risolve di nuovo e l SDK nativo scrive le intestazioni), cosi una chiave cambiata vale
 * subito e in memoria non resta una copia in piu. Nessun giornale, errore o conto le contiene.
 *
 * Regole (brief della riga 309):
 *  · solo Anthropic con la chiave API (`fonte === 'anthropic'`); «Claude con l abbonamento» passa da Claude Code e non arriva qui;
 *  · al massimo UNO per sessione ogni `TTL_PRERISCALDO_MS` (4 minuti e mezzo: sotto i 5 della cache, cosi il prefisso non scade mai a meta);
 *  · mai se lo stesso prefisso e stato mandato (giro vero o preriscaldo) entro quella finestra: e ancora caldo;
 *  · mai dati dell utente oltre al prefisso che la sessione manderebbe comunque: fra due sessioni diverse passano SOLO tools e system;
 *  · interruttore nelle impostazioni, acceso di serie; costo nel consumo come scopo «preriscaldo».
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { nativeProviderResponse } from './native-provider-adapter.mjs';
import { valoreConsumoDiServizio } from './kernel/consumo-di-servizio.mjs';

/** 4 minuti e mezzo: la cache di serie dura 5 minuti (TTL «5m», rinnovato a ogni uso). */
export const TTL_PRERISCALDO_MS = 270_000;
export const SCOPO_PRERISCALDO = 'preriscaldo';
const TETTO_SESSIONI = 64;
const TETTO_IMPRONTE = 256;
/*
 * I campi del corpo che entrano nella chiave della cache oltre a tools, system e messages (platform.claude.com, «What invalidates your
 * cache», letta il 18/12/2026): `tool_choice` cambia la cache dei messaggi; `thinking` e `output_config` (lo sforzo) cambiano sempre
 * quella dei messaggi e, su alcuni modelli, anche quella di tools e system. Il preriscaldo li manda UGUALI al giro vero.
 */
const CAMPI_SEMPRE = ['thinking', 'output_config'];
const CAMPI_DEI_MESSAGGI = ['tool_choice'];
const TETTO_ATTESA_MS = 10_000;

const haSegno = (parte) => Boolean(parte && typeof parte === 'object' && parte.cache_control);

/**
 * Il prefisso di un corpo Anthropic Messages fino al PRIMO punto di cache, nell ordine del fornitore (tools, system, messages).
 * @returns {{ model: string, tools?: any[], system?: any, messages: any[]|null, punto: 'tools'|'system'|'messages' }|null}
 *   `messages: null` quando il punto sta in tools o system (il preriscaldo mette un messaggio segnaposto); `null` senza alcun punto.
 */
export function prefissoFinoAlPunto(corpo) {
  if (!corpo || typeof corpo !== 'object' || typeof corpo.model !== 'string') return null;
  const testa = { model: corpo.model };
  if (Array.isArray(corpo.tools) && corpo.tools.length) testa.tools = corpo.tools;
  if (corpo.system !== undefined) testa.system = corpo.system;
  for (const campo of CAMPI_SEMPRE) if (corpo[campo] !== undefined) testa[campo] = corpo[campo];
  if ((testa.tools ?? []).some(haSegno)) return { ...testa, messages: null, punto: 'tools' };
  if (Array.isArray(testa.system) && testa.system.some(haSegno)) return { ...testa, messages: null, punto: 'system' };
  const messaggi = Array.isArray(corpo.messages) ? corpo.messages : [];
  for (let i = 0; i < messaggi.length; i += 1) {
    const contenuto = messaggi[i]?.content;
    if (!Array.isArray(contenuto)) continue;
    const k = contenuto.findIndex(haSegno);
    if (k < 0) continue;
    const tagliato = { ...messaggi[i], content: contenuto.slice(0, k + 1) };
    for (const campo of CAMPI_DEI_MESSAGGI) if (corpo[campo] !== undefined) testa[campo] = corpo[campo];
    return { ...testa, messages: [...messaggi.slice(0, i), tagliato], punto: 'messages' };
  }
  return null;
}

/** L impronta del prefisso (sha256 di JSON): due richieste con la stessa impronta scrivono e leggono la stessa cache. */
export function improntaDelPrefisso(prefisso) {
  return createHash('sha256').update(JSON.stringify([prefisso.model, prefisso.tools ?? null, prefisso.system ?? null, prefisso.messages ?? null,
    ...[...CAMPI_SEMPRE, ...CAMPI_DEI_MESSAGGI].map((campo) => prefisso[campo] ?? null)])).digest('hex');
}

/** Il corpo del preriscaldo: lo stesso prefisso, `max_tokens: 0`, nessun flusso; un segnaposto solo se il punto sta prima dei messaggi. */
export function corpoDelPreriscaldo(prefisso) {
  const corpo = { model: prefisso.model, max_tokens: 0 };
  if (prefisso.tools) corpo.tools = prefisso.tools;
  if (prefisso.system !== undefined) corpo.system = prefisso.system;
  for (const campo of [...CAMPI_SEMPRE, ...CAMPI_DEI_MESSAGGI]) if (prefisso[campo] !== undefined) corpo[campo] = prefisso[campo];
  const messaggi = prefisso.messages ? [...prefisso.messages] : [];
  if (!messaggi.length || messaggi.at(-1)?.role !== 'user') messaggi.push({ role: 'user', content: 'warmup' });
  corpo.messages = messaggi;
  return corpo;
}

function intestazioniSemplici(intestazioni) {
  const fuori = {};
  if (!intestazioni) return fuori;
  const voci = typeof intestazioni.forEach === 'function' && !Array.isArray(intestazioni)
    ? (() => { const v = []; intestazioni.forEach((valore, nome) => v.push([nome, valore])); return v; })()
    : Array.isArray(intestazioni) ? intestazioni : Object.entries(intestazioni);
  for (const [nome, valore] of voci) if (String(nome).toLowerCase() !== 'content-length') fuori[nome] = valore;
  return fuori;
}

/**
 * Le intestazioni e l indirizzo di una richiesta Anthropic, scritti dalla STESSA via del giro vero (\`nativeProviderResponse\`, l SDK
 * nativo) con la chiave di adesso. La richiesta non parte: la fetch del filo prende intestazioni e indirizzo e risponde da sola un 400.
 * @returns {Promise<{ url: string, intestazioni: Record<string,string> }|null>}
 */
export async function intestazioniDalFilo({ apiKey, baseURL, model, nativeFn = nativeProviderResponse }) {
  let preso = null;
  const fetchCheGuarda = async (url, opzioni = {}) => {
    if (!preso && String(opzioni?.method ?? 'GET').toUpperCase() === 'POST' && eMessaggi(url)) {
      preso = { url: String(url), intestazioni: intestazioniSemplici(opzioni.headers) };
    }
    return new Response('{"type":"error","error":{"type":"invalid_request_error","message":"local"}}',
      { status: 400, headers: { 'content-type': 'application/json' } });
  };
  try {
    const risposta = await nativeFn({ provider: 'anthropic', model, apiKey, baseURL, fetchFn: fetchCheGuarda,
      body: { stream: true, max_tokens: 1, messages: [{ role: 'user', content: 'x' }] } });
    await risposta?.text?.().catch(() => {});
  } catch { /* la risposta finta e un rifiuto: conta solo cio che la fetch ha visto */ }
  return preso;
}

const eMessaggi = (url) => { try { return new URL(String(url)).pathname.endsWith('/messages'); } catch { return false; } };

/**
 * @param {{ fetchDiRete?: typeof fetch, ora?: () => number, ttlMs?: number, accesoFn?: () => boolean,
 *   registraConsumo?: (sessione: string|null, valore: object) => void, giornale?: (riga: string) => void }} dipendenze
 */
export function creaPreriscaldoCache({ fetchDiRete = fetch, ora = Date.now, ttlMs = TTL_PRERISCALDO_MS, accesoFn = () => true,
  registraConsumo = null, giornale = null, dispatcherFn = null, progettoFn = null } = {}) {
  const perSessione = new Map(); // sessione -> { rifai, prefisso, impronta, sessione }: MAI le intestazioni (portano la chiave)
  /* progetto + modello -> lo stesso, ma SOLO tools e system (fra sessioni non passa una conversazione). Giudice 18/12: il system porta il
     progetto (AGENTS.md, regole, cartella), quindi una sessione del progetto Y non preriscalda MAI il prefisso del progetto X; senza un
     progetto noto (`progettoFn`) fra sessioni non passa niente. */
  const perModello = new Map();
  const caldoFino = new Map(); // impronta -> ultimo invio (giro vero o preriscaldo)
  const ultimoPerSessione = new Map();

  /** Una mappa col tetto: la voce nuova va in fondo, la piu vecchia esce. */
  function metti(mappa, chiave, valore, tetto) {
    mappa.delete(chiave);
    mappa.set(chiave, valore);
    while (mappa.size > tetto) mappa.delete(mappa.keys().next().value);
  }
  function progettoDi(sessione) {
    if (typeof sessione !== 'string' || !sessione || typeof progettoFn !== 'function') return null;
    try { const p = progettoFn(sessione); return typeof p === 'string' && p ? p : null; } catch { return null; }
  }
  const chiaveDelModello = (progetto, modello) => `${progetto}\u0000${modello}`;

  function ricorda(sessione, rifai, opzioni) {
    let corpo;
    try { corpo = typeof opzioni?.body === 'string' ? JSON.parse(opzioni.body) : null; } catch { return; }
    if (!corpo || !(Number(corpo.max_tokens) > 0)) return; // il preriscaldo stesso non si ricorda
    const prefisso = prefissoFinoAlPunto(corpo);
    if (!prefisso) return;
    const impronta = improntaDelPrefisso(prefisso);
    const conSessione = typeof sessione === 'string' && sessione ? sessione : null;
    const voce = { rifai, prefisso, impronta, sessione: conSessione };
    metti(caldoFino, impronta, ora(), TETTO_IMPRONTE);
    if (conSessione) metti(perSessione, conSessione, voce, TETTO_SESSIONI);
    const progetto = progettoDi(conSessione);
    if (prefisso.punto !== 'messages' && progetto) metti(perModello, chiaveDelModello(progetto, prefisso.model), voce, TETTO_SESSIONI);
  }

  /** Una sessione eliminata esce da tutte le mappe (gancio `eliminata` del registro, in server.mjs). */
  function dimentica(sessione) {
    if (typeof sessione !== 'string' || !sessione) return;
    const voce = perSessione.get(sessione);
    perSessione.delete(sessione);
    ultimoPerSessione.delete(sessione);
    for (const [chiave, v] of [...perModello]) if (v.sessione === sessione) perModello.delete(chiave);
    if (voce && ![...perSessione.values(), ...perModello.values()].some((v) => v.impronta === voce.impronta)) caldoFino.delete(voce.impronta);
  }

  /** La fetch dei giri veri verso Anthropic: passa tutto com era, e intanto ricorda il prefisso. */
  function avvolgi(fetchFn, { sessione = null, rifai = null } = {}) {
    if (typeof rifai !== 'function') return fetchFn; // senza la via per rifare le intestazioni non si ricorda niente
    return async function fetchCheRicorda(url, opzioni = {}) {
      if (String(opzioni?.method ?? 'GET').toUpperCase() === 'POST' && eMessaggi(url)) {
        try { ricorda(sessione, rifai, opzioni); } catch { /* il giro vero non paga mai il preriscaldo */ }
      }
      return fetchFn(url, opzioni);
    };
  }

  /**
   * @param {{ sessione?: string|null, modello?: string }} chiesta `modello` e quello del filo (senza la fonte), o con la fonte `anthropic/...`
   * @returns {Promise<string>} l esito: 'inviato', 'spento', 'tetto', 'ancora-caldo', 'nessun-prefisso', 'fallito'
   */
  async function preriscalda({ sessione = null, modello = null } = {}) {
    let acceso = true;
    try { acceso = accesoFn() !== false; } catch { acceso = true; }
    if (!acceso) return 'spento';
    const remoto = typeof modello === 'string' ? modello.replace(/^anthropic\//u, '') : null;
    const progetto = progettoDi(sessione);
    const voce = (sessione && perSessione.get(sessione)) || (remoto && progetto && perModello.get(chiaveDelModello(progetto, remoto))) || null;
    if (!voce) return 'nessun-prefisso';
    const adesso = ora();
    if (sessione && adesso - (ultimoPerSessione.get(sessione) ?? -Infinity) < ttlMs) return 'tetto';
    if (adesso - (caldoFino.get(voce.impronta) ?? -Infinity) < ttlMs) return 'ancora-caldo';
    if (sessione) metti(ultimoPerSessione, sessione, adesso, TETTO_SESSIONI);
    metti(caldoFino, voce.impronta, adesso, TETTO_IMPRONTE);
    try {
      const filo = await voce.rifai(); // le intestazioni di ADESSO, con la chiave di adesso; vivono solo in questa chiamata
      if (!filo || typeof filo.url !== 'string' || !filo.intestazioni) { caldoFino.delete(voce.impronta); return 'fallito'; }
      const risposta = await fetchDiRete(filo.url, { method: 'POST', headers: filo.intestazioni, body: JSON.stringify(corpoDelPreriscaldo(voce.prefisso)),
        redirect: 'error', signal: AbortSignal.timeout(TETTO_ATTESA_MS), ...(typeof dispatcherFn === 'function' ? { dispatcher: dispatcherFn() } : {}) });
      const dati = await risposta.json().catch(() => null);
      if (!risposta.ok) { caldoFino.delete(voce.impronta); return 'fallito'; }
      const usage = dati?.usage && typeof dati.usage === 'object' ? dati.usage : null;
      if (usage) {
        try {
          registraConsumo?.(sessione, valoreConsumoDiServizio({ scopo: SCOPO_PRERISCALDO, fonte: 'anthropic', modelloRemoto: voce.prefisso.model,
            usage, esito: 'completato', inPrimoPiano: false }));
        } catch { /* il conto non ferma niente */ }
        try {
          giornale?.(`[talos] cache preriscaldo: scritta ${Number(usage.cache_creation_input_tokens) || 0}, letta ${Number(usage.cache_read_input_tokens) || 0}`);
        } catch { /* idem */ }
      }
      return 'inviato';
    } catch {
      caldoFino.delete(voce.impronta);
      return 'fallito';
    }
  }

  return { avvolgi, preriscalda, dimentica, dimensioni: () => ({ perSessione: perSessione.size, perModello: perModello.size, caldoFino: caldoFino.size, ultimoPerSessione: ultimoPerSessione.size }) };
}

/** L interruttore delle Impostazioni: acceso di serie (file assente o illeggibile = acceso). */
export function creaImpostazionePreriscaldo({ file }) {
  let stato = true;
  let letto = false;
  async function leggi() {
    try { const dati = JSON.parse(await readFile(file, 'utf8')); stato = dati?.acceso !== false; } catch { stato = true; }
    letto = true;
    return { acceso: stato };
  }
  leggi().catch(() => {});
  return {
    acceso: () => stato,
    leggi: async () => (letto ? { acceso: stato } : leggi()),
    async scrivi({ acceso }) {
      stato = acceso !== false;
      await mkdir(dirname(file), { recursive: true });
      const provvisorio = `${file}.${process.pid}.tmp`;
      await writeFile(provvisorio, JSON.stringify({ acceso: stato }), 'utf8');
      await rename(provvisorio, file);
      letto = true;
      return { acceso: stato };
    },
  };
}
