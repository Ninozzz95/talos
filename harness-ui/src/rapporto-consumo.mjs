import { sottoAlbero } from './consumo-albero.mjs';

/**
 * 029 (owner 16/12, fase 1a) — «TALOS che misura il proprio consumo»: il RAPPORTO di consumo di una sessione e i CONSIGLI a regole.
 *
 * Modulo puro del nucleo condiviso (PC, CLI, telefono): nessun disco, nessuna rete, nessun orologio.
 * Entra la lista degli eventi della sessione (i `CUSTOM consumo-fornitore` durabili + gli eventi degli attrezzi), e quelle dei figli;
 * esce un oggetto di SOLI numeri e impronte. ⛔ Mai un contenuto: niente testo dei messaggi, niente argomenti, niente percorsi, niente segreti.
 *
 * Fonti (RICERCA-CONCORRENTI 16/12): Claude Code session-report (rottura = tanti token fuori cache dopo una lettura), Pydantic AI
 * WarnOnCacheBusts (soglie 5% e 2.000 token), Codex/Hermes (contatori di riletture). La CAUSA esatta della rottura, che nessuno di loro
 * dà, viene dall'impronta di ogni pezzo del prefisso registrata dall'adapter (`improntePrefisso`).
 *
 * Cura 1a (verifica GIALLO 16/12): la causa viene prima dal NUCLEO (`talos.cache-ricominciata`, che conosce durata e storia), poi dalle
 * impronte, dalle compattazioni vere e dal TEMPO vero contro il TTL del fornitore (5 minuti, 1 ora se dichiarato); senza prove è
 * «sconosciuta», mai «scadenza». Le chiamate si confrontano dentro la stessa serie fornitore+modello (una locale in mezzo non nasconde
 * niente). Il consumo di SERVIZIO (riassunti, giudice, motore…) è una voce a parte con lo stesso schema.
 */
import { createHash } from 'node:crypto';
import { fornitore, ID_MOTORI_LOCALI_OPENAI } from './provider-registry.mjs';
import { tokenDaCache, tokenIngressoDaUsage, tokenScrittiInCache } from './usage-cache.mjs';

export const VERSIONE_RAPPORTO_CONSUMO = 1;
/** Stima DICHIARATA quando il fornitore non dà i suoi pesi: ingresso 1, cache letta 0,1, cache scritta 1,25, uscita 5. */
export const PESI_STIMATI = Object.freeze({ ingresso: 1, cacheLetta: 0.1, cacheScritta: 1.25, uscita: 5 });
export const PEZZI_PREFISSO = Object.freeze(['sistema', 'istruzioni', 'memoria', 'strumenti', 'abilita', 'modello']);
export const SOGLIE_PREDEFINITE = Object.freeze({
  rotturaToken: 2_000, rotturaFrazione: 0.05, risultatoEnormeCaratteri: 20_000, ripetizioniMinime: 3,
  contestoAltoQuota: 0.5, sottoAgentiQuota: 0.5, rottureRipetute: 2, intervalloSerieMs: 5 * 60_000, piuCare: 10, cacheBassaQuota: 0.2,
});
const NOME_ABILITA = 'carica_skill';
const INIZIO_MEMORIA = 'MEMORY — ';
const CARATTERI_PER_TOKEN = 4;
/** TTL della cache del fornitore: 5 minuti di base, 1 ora quando la richiesta lo dichiara (`cache_control.ttl: '1h'`). */
export const TTL_CACHE_PREDEFINITO_MS = 300_000;
export const TTL_CACHE_UN_ORA_MS = 3_600_000;
const PEZZI_TESTA = new Set(['sistema', 'istruzioni', 'memoria']);
const PEZZI_ATTREZZI = new Set(['strumenti', 'abilita']);

/** sha256 esadecimale corto (12): basta a distinguere due versioni dello stesso pezzo, non dice niente del contenuto. */
export function improntaCorta(testo) {
  return createHash('sha256').update(String(testo)).digest('hex').slice(0, 12);
}

function testoDelContenuto(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  // cache_control e gli altri segni stanno fuori: conta solo il testo, l'unica cosa che il fornitore mette nella chiave di cache
  return content.map((parte) => (typeof parte === 'string' ? parte : typeof parte?.text === 'string' ? parte.text : '')).join('\n');
}

function nomeDelloStrumento(tool) {
  return typeof tool?.function?.name === 'string' ? tool.function.name : typeof tool?.name === 'string' ? tool.name : '';
}

/**
 * Le impronte dei pezzi del PREFISSO di una richiesta chat/completions (il corpo già parsato).
 * sistema = primo messaggio di sistema; memoria = messaggi di sistema di testa che cominciano con «MEMORY — »; istruzioni = gli altri
 * di testa (scheda del progetto, istruzioni); strumenti = gli attrezzi tranne `carica_skill`; abilita = `carica_skill`; modello.
 * @returns {object|null} solo i pezzi presenti; `null` se il corpo non è una richiesta di chat.
 */
export function improntePrefisso(corpo) {
  if (!corpo || typeof corpo !== 'object' || !Array.isArray(corpo.messages)) return null;
  const sistemi = [];
  for (const messaggio of corpo.messages) {
    if (messaggio?.role !== 'system' && messaggio?.role !== 'developer') break;
    sistemi.push(testoDelContenuto(messaggio.content));
  }
  const impronte = {};
  if (sistemi.length > 0) impronte.sistema = improntaCorta(sistemi[0]);
  const memoria = sistemi.slice(1).filter((t) => t.startsWith(INIZIO_MEMORIA));
  const istruzioni = sistemi.slice(1).filter((t) => !t.startsWith(INIZIO_MEMORIA));
  if (memoria.length > 0) impronte.memoria = improntaCorta(memoria.join('\u0000'));
  if (istruzioni.length > 0) impronte.istruzioni = improntaCorta(istruzioni.join('\u0000'));
  if (Array.isArray(corpo.tools) && corpo.tools.length > 0) {
    const abilita = corpo.tools.filter((t) => nomeDelloStrumento(t) === NOME_ABILITA);
    const strumenti = corpo.tools.filter((t) => nomeDelloStrumento(t) !== NOME_ABILITA);
    if (strumenti.length > 0) impronte.strumenti = improntaCorta(JSON.stringify(strumenti));
    if (abilita.length > 0) impronte.abilita = improntaCorta(JSON.stringify(abilita));
  }
  if (typeof corpo.model === 'string' && corpo.model) impronte.modello = improntaCorta(corpo.model);
  return impronte;
}

/** Il TTL di cache DICHIARATO nella richiesta: 1 ora se un segno ha `ttl: '1h'`, 5 minuti se c'è un segno qualsiasi, altrimenti `null`. */
export function ttlCacheDichiarato(corpo) {
  if (!corpo || typeof corpo !== 'object') return null;
  let visto = null;
  const guarda = (segno) => {
    if (!segno || typeof segno !== 'object') return;
    if (segno.ttl === '1h') visto = TTL_CACHE_UN_ORA_MS; else if (visto === null) visto = TTL_CACHE_PREDEFINITO_MS;
  };
  for (const messaggio of Array.isArray(corpo.messages) ? corpo.messages : []) {
    guarda(messaggio?.cache_control);
    if (Array.isArray(messaggio?.content)) for (const parte of messaggio.content) guarda(parte?.cache_control);
  }
  for (const tool of Array.isArray(corpo.tools) ? corpo.tools : []) { guarda(tool?.cache_control); guarda(tool?.function?.cache_control); }
  guarda(corpo.cache_control);
  return visto;
}

const intero = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const LOCALI = new Set(['ollama', 'lmstudio', 'local', 'locale', 'locale-ospite', ...ID_MOTORI_LOCALI_OPENAI]);
// cura dell'unione 029: nessuna memoria per fornitore. Il registro dei fornitori è fisso e `fornitore()` è già un `Object.hasOwn`:
// una Map qui cresceva con ogni `provider` diverso (anche oggetti letti dal disco) e non si liberava mai.
function eLocale(provider) {
  if (typeof provider !== 'string') return false;
  if (LOCALI.has(provider)) return true;
  const record = fornitore(provider);
  return record?.wire === 'locale' || record?.catalogo?.fonte === 'runtime-locale';
}

function leggiPesi(provider, opzioni) {
  const propri = opzioni.pesiPerFornitore && typeof opzioni.pesiPerFornitore === 'object' ? opzioni.pesiPerFornitore[provider] : null;
  const scelti = propri ?? opzioni.pesi ?? null;
  if (!scelti || typeof scelti !== 'object') return { pesi: PESI_STIMATI, fonte: 'stima' };
  const valido = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d);
  return {
    pesi: { ingresso: valido(scelti.ingresso, 1), cacheLetta: valido(scelti.cacheLetta, PESI_STIMATI.cacheLetta),
      cacheScritta: valido(scelti.cacheScritta, PESI_STIMATI.cacheScritta), uscita: valido(scelti.uscita, PESI_STIMATI.uscita) },
    fonte: 'fornitore',
  };
}

const totaliVuoti = () => ({ nonInCache: 0, cacheLetta: 0, cacheScritta: 0, usciti: 0, ingresso: 0 });
function somma(a, b) { a.nonInCache += b.nonInCache; a.cacheLetta += b.cacheLetta; a.cacheScritta += b.cacheScritta; a.usciti += b.usciti; a.ingresso += b.ingresso; return a; }

/** Una chiamata dal suo evento, o `null` se l'evento non è misurabile (rotto, fermato senza usage). */
function chiamataDa(value) {
  if (!value || typeof value !== 'object') return null;
  const { usage, provider } = value;
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return null;
  const ingresso = intero(tokenIngressoDaUsage(usage, provider));
  const usciti = intero(usage.completion_tokens ?? usage.output_tokens);
  if (ingresso === null && usciti === null) return null;
  // cura 0.2.9: i motori locali (llama-server, Ollama) dichiarano `prompt_tokens_details.cached_tokens` come OpenAI
  const dichiarati = intero(tokenDaCache(usage, provider) ?? (eLocale(provider) ? tokenDaCache(usage, 'openai-chat') : null));
  const letti = Math.min(dichiarati ?? 0, ingresso ?? 0);
  const scrittiDichiarati = intero(tokenScrittiInCache(usage, provider));
  const scritti = Math.min(scrittiDichiarati ?? 0, Math.max(0, (ingresso ?? 0) - letti));
  return {
    provider: typeof provider === 'string' ? provider : null, model: typeof value.model === 'string' ? value.model : null,
    locale: eLocale(provider),
    totali: { nonInCache: Math.max(0, (ingresso ?? 0) - letti - scritti), cacheLetta: letti, cacheScritta: scritti, usciti: usciti ?? 0, ingresso: ingresso ?? 0 },
    cacheDichiarata: dichiarati !== null, scrittureDichiarate: scrittiDichiarati !== null,
    costo: Number.isFinite(value.costoDichiarato) ? value.costoDichiarato : Number.isFinite(usage.cost) ? usage.cost : null,
    impronte: value.impronte && typeof value.impronte === 'object' && !Array.isArray(value.impronte) ? value.impronte : null,
    ttlCacheMs: Number.isFinite(value.ttlCacheMs) && value.ttlCacheMs > 0 ? value.ttlCacheMs : null,
  };
}

/** Il `value` di un `consumo-di-servizio` nella forma di un consumo del fornitore (fonte → provider, modelloRemoto → model). */
function valoreDiServizio(value) {
  if (!value || typeof value !== 'object') return null;
  return { ...value, provider: typeof value.provider === 'string' ? value.provider : value.fonte,
    model: typeof value.model === 'string' ? value.model : value.modelloRemoto };
}

const SCOPO_IGNOTO = 'altro';

function pesoDi(totali, pesi) {
  return totali.nonInCache * pesi.ingresso + totali.cacheLetta * pesi.cacheLetta + totali.cacheScritta * pesi.cacheScritta + totali.usciti * pesi.uscita;
}

function istanteDi(evento, istanti) {
  const alle = evento?.value?.alle;
  if (Number.isFinite(alle) && alle > 0) return alle;
  if (typeof evento?.value?.at === 'string') { const v = Date.parse(evento.value.at); if (Number.isFinite(v) && v > 0) return v; }
  if (Number.isFinite(evento?.timestamp) && evento.timestamp > 0) return evento.timestamp;
  if (typeof istanti === 'function' && Number.isSafeInteger(evento?._sequenza)) {
    try { const v = istanti(evento._sequenza); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
  }
  if (istanti instanceof Map && Number.isSafeInteger(evento?._sequenza)) { const v = istanti.get(evento._sequenza); return Number.isFinite(v) && v > 0 ? v : null; }
  return null;
}

/** Le chiamate di UNA sessione, deduplicate per `_sequenza`, con gli attrezzi contati. */
function leggiSessione(eventi, { opzioni, origine, istanti, attrezzi, servizio }) {
  const chiamate = [];
  let scartati = 0; let fermati = 0;
  let compattazioni = 0; // compattazioni VERE (fase fine, compattato) viste fin qui: una in mezzo a due chiamate spiega la rottura
  let ultima = null; // l'ultima chiamata leggibile: il motivo del nucleo che la segue è suo
  const viste = new Set();
  const argomenti = new Map();
  for (const evento of Array.isArray(eventi) ? eventi : []) {
    if (!evento || typeof evento !== 'object') { scartati += 1; continue; }
    if (Number.isSafeInteger(evento._sequenza)) {
      const chiave = `${evento.type}:${evento.name ?? ''}:${evento._sequenza}`;
      if (viste.has(chiave)) continue;
      viste.add(chiave);
    }
    if (evento.type === 'CUSTOM' && evento.name === 'consumo-fornitore') {
      if (evento.value?.esito === 'fermato') fermati += 1;
      const chiamata = chiamataDa(evento.value);
      if (!chiamata) { scartati += 1; ultima = null; continue; }
      ultima = { ...pesata(chiamata, opzioni), origine, sequenza: Number.isSafeInteger(evento._sequenza) ? evento._sequenza : null,
        istante: istanteDi(evento, istanti), compattazioni, motivoNucleo: null, attrezziNucleo: null };
      chiamate.push(ultima);
      continue;
    }
    if (evento.type === 'CUSTOM' && evento.name === 'talos.cache-ricominciata') {
      // il nucleo lo scrive subito DOPO il consumo della chiamata che ha ricominciato la cache
      if (ultima && ultima.motivoNucleo === null && typeof evento.value?.motivo === 'string') {
        ultima.motivoNucleo = evento.value.motivo;
        ultima.attrezziNucleo = attrezziCambiatiDi(evento.value.attrezziCambiati); // cura 029
      }
      continue;
    }
    if (evento.type === 'CUSTOM' && evento.name === 'talos.compattazione') {
      if (evento.value?.fase === 'fine' && evento.value?.compattato === true) compattazioni += 1;
      continue;
    }
    if (evento.type === 'CUSTOM' && evento.name === 'consumo-di-servizio') {
      const chiamata = chiamataDa(valoreDiServizio(evento.value));
      if (!chiamata) { servizio.scartati += 1; continue; }
      const scopo = typeof evento.value.scopo === 'string' && evento.value.scopo ? evento.value.scopo : SCOPO_IGNOTO;
      servizio.chiamate.push({ ...pesata(chiamata, opzioni), scopo, origine });
      continue;
    }
    if (evento.type === 'ToolCallStart' && typeof evento.toolCallId === 'string') {
      argomenti.set(evento.toolCallId, { nome: typeof evento.toolCallName === 'string' ? evento.toolCallName : '', args: '' });
    } else if (evento.type === 'ToolCallArgs' && typeof evento.toolCallId === 'string' && typeof evento.delta === 'string') {
      const voce = argomenti.get(evento.toolCallId);
      if (voce) voce.args += evento.delta;
    } else if (evento.type === 'ToolCallEnd' && typeof evento.toolCallId === 'string') {
      const voce = argomenti.get(evento.toolCallId);
      if (voce && !voce.chiusa) { voce.chiusa = true; contaAttrezzo(attrezzi, voce); }
    } else if (evento.type === 'ToolCallResult' && typeof evento.toolCallId === 'string') {
      const voce = argomenti.get(evento.toolCallId);
      if (voce && !voce.chiusa) { voce.chiusa = true; contaAttrezzo(attrezzi, voce); }
      const contenuto = evento.content;
      let caratteri = 0;
      if (typeof contenuto === 'string') caratteri = contenuto.length;
      else if (contenuto != null) { try { caratteri = JSON.stringify(contenuto)?.length ?? 0; } catch { caratteri = 0; } }
      attrezzi.risultati += 1;
      if (voce?.chiave) attrezzi.caratteriPerChiave.set(voce.chiave, (attrezzi.caratteriPerChiave.get(voce.chiave) ?? 0) + caratteri);
      if (caratteri >= opzioni.soglie.risultatoEnormeCaratteri) { attrezzi.risultatiEnormi += 1; attrezzi.caratteriEnormi += caratteri; }
    }
  }
  return { chiamate, scartati, fermati };
}

/** Cura 029: dal nucleo solo nomi e impronte brevi (stringhe), mai altro: la forma si ricostruisce campo per campo. */
const soloNomi = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 24) : []);
function attrezziCambiatiDi(v) {
  if (!v || typeof v !== 'object') return null;
  const c = v.cambiato && typeof v.cambiato === 'object' && typeof v.cambiato.nome === 'string'
    ? { nome: v.cambiato.nome, prima: typeof v.cambiato.prima === 'string' ? v.cambiato.prima : null, dopo: typeof v.cambiato.dopo === 'string' ? v.cambiato.dopo : null }
    : null;
  return { tolti: soloNomi(v.tolti), aggiunti: soloNomi(v.aggiunti), cambiato: c, ...(v.ordineCambiato === true ? { ordineCambiato: true } : {}) };
}

function pesata(chiamata, opzioni) {
  let pesiDelFornitore = opzioni.pesiVisti.get(chiamata.provider);
  if (!pesiDelFornitore) { pesiDelFornitore = leggiPesi(chiamata.provider, opzioni); opzioni.pesiVisti.set(chiamata.provider, pesiDelFornitore); }
  const { pesi, fonte } = pesiDelFornitore;
  return { ...chiamata, pesoFonte: chiamata.locale ? 'locale' : fonte, peso: chiamata.locale ? 0 : pesoDi(chiamata.totali, pesi), pesi };
}

function contaAttrezzo(attrezzi, voce) {
  // la chiave intera resta in memoria per il solo conto e non esce mai, nemmeno come impronta (uno sha256 di argomenti corti si inverte a dizionario)
  voce.chiave = `${voce.nome}\u0000${voce.args}`;
  attrezzi.chiamate += 1;
  const gia = attrezzi.perChiave.get(voce.chiave);
  if (gia) gia.volte += 1; else attrezzi.perChiave.set(voce.chiave, { nome: voce.nome, chiave: voce.chiave, volte: 1 });
}

/**
 * La causa di una rottura, in quest'ordine: fornitore o modello diversi; il motivo del NUCLEO (affinato coi pezzi del prefisso);
 * i pezzi del prefisso cambiati (con una compattazione vera in mezzo, la testa cambiata è la compattazione); una compattazione vera;
 * il TEMPO vero oltre il TTL (scadenza); prefisso uguale dentro il TTL (persa dal fornitore); altrimenti «sconosciuta».
 */
function causaDellaRottura(prima, adesso) {
  if (prima.provider !== adesso.provider) return ['fornitore'];
  if (prima.model !== adesso.model) return ['modello'];
  const cambiati = prima.impronte && adesso.impronte ? PEZZI_PREFISSO.filter((p) => (prima.impronte[p] ?? null) !== (adesso.impronte[p] ?? null)) : null;
  const compattata = adesso.compattazioni > prima.compattazioni;
  switch (adesso.motivoNucleo) {
    case 'modello': return ['modello'];
    case 'fornitore': return ['fornitore'];
    case 'compattazione': return ['compattazione'];
    case 'storia-riscritta': return ['storia-riscritta']; // cura 029: riscritta senza riassunto
    case 'pausa': return ['scadenza'];
    case 'persa-dal-fornitore': return ['persa-dal-fornitore'];
    // cura 029: un attrezzo solo CARICATO (il ponte aggiunge in coda) non lo ha cambiato nessuno; col corpo che ha gli stessi strumenti
    // la causa non è «strumenti»: si stima dal corpo vero, come per un motivo ignoto
    case 'attrezzi-caricati': { const pezzi = (cambiati ?? []).filter((p) => p === 'abilita'); return pezzi.length ? pezzi : ['strumenti-caricati']; }
    case 'attrezzi': { if (!cambiati) return ['strumenti']; const pezzi = cambiati.filter((p) => PEZZI_ATTREZZI.has(p)); if (pezzi.length) return pezzi; break; }
    case 'sistema': { const pezzi = (cambiati ?? []).filter((p) => PEZZI_TESTA.has(p)); return pezzi.length ? pezzi : ['sistema']; }
    default: break; // «sconosciuto» o assente: si stima da qui
  }
  if (cambiati?.length) {
    if (!compattata) return cambiati;
    return [...cambiati.filter((p) => !PEZZI_TESTA.has(p)), 'compattazione'];
  }
  if (compattata) return ['compattazione'];
  const ttl = prima.ttlCacheMs ?? TTL_CACHE_PREDEFINITO_MS;
  const tempi = Number.isFinite(prima.istante) && Number.isFinite(adesso.istante);
  if (tempi && adesso.istante - prima.istante > ttl) return ['scadenza'];
  // prefisso uguale (impronte) e dentro il TTL: la cache l'ha buttata il fornitore; senza impronte o senza tempi non si sa
  return tempi && cambiati ? ['persa-dal-fornitore'] : ['sconosciuta'];
}

/** Le rotture: ogni chiamata cloud si confronta con l'ultima della SUA serie (fornitore + modello); le locali non contano. */
function rottureDi(chiamate, soglie) {
  const rotture = [];
  const ultimaPerSerie = new Map();
  let ultimaCloud = null;
  for (let i = 0; i < chiamate.length; i += 1) {
    const adesso = chiamate[i];
    if (adesso.locale) continue;
    const serie = `${adesso.provider}\u0000${adesso.model}`;
    // primo della sua serie: si confronta con l'ultima cloud (un cambio di fornitore o di modello è lui la causa)
    const prima = ultimaPerSerie.get(serie) ?? ultimaCloud;
    ultimaPerSerie.set(serie, adesso); ultimaCloud = adesso;
    if (!prima || !adesso.cacheDichiarata) continue;
    // ciò che la chiamata di prima aveva in cache (letto + appena scritto) e che questa NON ha riletto: è stato riscritto o pagato pieno
    // (su OpenAI e DeepSeek le scritture non si dichiarano: resta la lettura crollata, che è il minimo perso)
    const atteso = prima.totali.cacheLetta + prima.totali.cacheScritta;
    // cura dell'unione: mai più dell'ingresso di QUESTA chiamata (dopo una compattazione il prefisso vecchio non esiste più)
    const persi = Math.max(0, Math.min(atteso, adesso.totali.ingresso) - adesso.totali.cacheLetta);
    if (atteso <= 0 || persi < soglie.rotturaToken || persi < soglie.rotturaFrazione * Math.max(1, adesso.totali.ingresso)) continue;
    // la spesa evitabile, coi pesi della chiamata: i persi erano scritti in cache o pagati pieni; riletti sarebbero costati `cacheLetta`
    const p = adesso.pesi ?? PESI_STIMATI;
    const scritti = Math.min(persi, adesso.totali.cacheScritta);
    // giro 2: dove il fornitore dichiara le scritture (Anthropic) i pieni stanno dopo l'ultimo punto di cache e si pagano comunque;
    // contano solo dove le scritture non si dichiarano (OpenAI, DeepSeek), lì i persi rientrano come pieni
    const pieni = adesso.scrittureDichiarate ? 0 : Math.min(persi - scritti, adesso.totali.nonInCache);
    const pesoEvitabile = scritti * Math.max(0, p.cacheScritta - p.cacheLetta) + pieni * Math.max(0, p.ingresso - p.cacheLetta);
    rotture.push({ indice: i, sequenza: adesso.sequenza, origine: adesso.origine, provider: adesso.provider, model: adesso.model,
      tokenPersi: persi, pesoEvitabile, cacheScritta: adesso.totali.cacheScritta, cacheLettaPrima: prima.totali.cacheLetta, causa: causaDellaRottura(prima, adesso), istante: adesso.istante,
      ...(adesso.attrezziNucleo ? { attrezziCambiati: adesso.attrezziNucleo } : {}) });
  }
  return rotture;
}

/**
 * The sub-agents of a session at EVERY depth, for its usage report (0.2.11): the direct children first, then their children, siblings
 * in start order. One pass over the sessions in memory; a session already met is not taken again, so saved data with a loop end too.
 * Events not in memory are an empty list: nothing is read from disk here.
 * @param {Iterable<[string, object]>} sessioni the registry's entries (id, session)
 * @param {string} sessionId the session the report is about
 * @returns {{id:string, eventi:object[], istanti:Map|null}[]}
 */
export function discendentiPerConsumo(sessioni, sessionId) {
  // the walk also crosses the deleted sub-agents (only their numbers are left, `consumo-albero.mjs`), so what is below them stays in
  return [...sottoAlbero(new Map(sessioni), sessionId)].filter(([, nodo]) => nodo.voce)
    .map(([id, { voce }]) => ({ id, eventi: voce.eventi ?? [], istanti: voce.istantiEvento ?? null }));
}

/**
 * Il RAPPORTO di consumo di una sessione.
 * @param {object[]} eventi gli eventi della sessione
 * @param {object} [opzioni]
 * @param {{id?:string, eventi:object[]}[]} [opzioni.figli] gli eventi dei sotto-agenti
 * @param {number|null} [opzioni.finestraToken] la finestra del modello, per il consiglio sul contesto
 * @param {object} [opzioni.pesi] pesi del fornitore {ingresso, cacheLetta, cacheScritta, uscita}; senza, la stima dichiarata
 * @param {object} [opzioni.pesiPerFornitore] gli stessi, per id di fornitore
 * @param {object} [opzioni.soglie] sovrascrive `SOGLIE_PREDEFINITE`
 * @param {Map|Function} [opzioni.istanti] istante (ms) per `_sequenza`, se gli eventi non lo portano
 */
export function rapportoConsumo(eventi, opzioniInArrivo = {}) {
  const opzioniBase = opzioniInArrivo && typeof opzioniInArrivo === 'object' ? opzioniInArrivo : {};
  const soglie = { ...SOGLIE_PREDEFINITE };
  for (const [k, v] of Object.entries(opzioniBase.soglie ?? {})) if (k in soglie && Number.isFinite(v) && v >= 0) soglie[k] = v;
  const opzioni = { ...opzioniBase, soglie, pesiVisti: new Map() };
  const attrezzi = { chiamate: 0, risultati: 0, risultatiEnormi: 0, caratteriEnormi: 0, perChiave: new Map(), caratteriPerChiave: new Map() };
  const servizioGrezzo = { chiamate: [], scartati: 0 };
  const principale = leggiSessione(eventi, { opzioni, origine: 'sessione', istanti: opzioni.istanti, attrezzi, servizio: servizioGrezzo });
  const figli = [];
  for (const [n, figlio] of (Array.isArray(opzioni.figli) ? opzioni.figli : []).entries()) {
    if (!figlio || typeof figlio !== 'object') continue;
    const id = typeof figlio.id === 'string' ? figlio.id : `figlio-${n + 1}`;
    figli.push({ id, ...leggiSessione(figlio.eventi, { opzioni, origine: id, istanti: figlio.istanti, attrezzi, servizio: servizioGrezzo }) });
  }
  const tutte = [...principale.chiamate, ...figli.flatMap((f) => f.chiamate)];

  const totali = totaliVuoti(); const totaliLocali = totaliVuoti();
  let peso = 0; let costo = 0; let costoVisto = false; let locali = 0; let fontiPesi = new Set();
  let ingressoCloud = 0; let lettiCloud = 0; let ingressoLocale = 0; let lettiLocale = 0;
  for (const c of tutte) {
    somma(totali, c.totali);
    if (c.costo !== null) { costo += c.costo; costoVisto = true; }
    if (c.locale) { locali += 1; somma(totaliLocali, c.totali); if (c.cacheDichiarata) { ingressoLocale += c.totali.ingresso; lettiLocale += c.totali.cacheLetta; } continue; }
    peso += c.peso; fontiPesi.add(c.pesoFonte);
    if (c.cacheDichiarata) { ingressoCloud += c.totali.ingresso; lettiCloud += c.totali.cacheLetta; }
  }
  const pesiFonte = fontiPesi.size === 0 ? null : fontiPesi.size === 1 ? [...fontiPesi][0] : 'misto';
  // quanto pesa ogni voce sul prezzo (stessi pesi della chiamata)
  const quote = { nonInCache: 0, cacheLetta: 0, cacheScritta: 0, usciti: 0 };
  let senzaCache = 0;
  for (const c of tutte) {
    if (c.locale) continue;
    quote.nonInCache += c.totali.nonInCache * c.pesi.ingresso; quote.cacheLetta += c.totali.cacheLetta * c.pesi.cacheLetta;
    quote.cacheScritta += c.totali.cacheScritta * c.pesi.cacheScritta; quote.usciti += c.totali.usciti * c.pesi.uscita;
    senzaCache += c.totali.ingresso * c.pesi.ingresso + c.totali.usciti * c.pesi.uscita;
  }
  for (const k of Object.keys(quote)) quote[k] = peso > 0 ? quote[k] / peso : 0;

  const piuCare = tutte.filter((c) => !c.locale).map((c, i) => ({ c, i })).sort((a, b) => b.c.peso - a.c.peso || a.i - b.i).slice(0, soglie.piuCare)
    .map(({ c }) => ({ sequenza: c.sequenza, origine: c.origine, provider: c.provider, model: c.model, peso: c.peso, quota: peso > 0 ? c.peso / peso : 0,
      alle: Number.isFinite(c.istante) ? c.istante : null, ...c.totali }));

  const rotture = [...rottureDi(principale.chiamate, soglie), ...figli.flatMap((f) => rottureDi(f.chiamate, soglie))];

  const sottoAgenti = figli.map((f) => {
    const t = totaliVuoti(); let p = 0;
    for (const c of f.chiamate) { somma(t, c.totali); p += c.peso; }
    return { id: f.id, chiamate: f.chiamate.length, peso: p, quota: peso > 0 ? p / peso : 0, ...t };
  });
  const pesoFigli = sottoAgenti.reduce((s, f) => s + f.peso, 0);

  const contestiCloud = principale.chiamate.filter((c) => c.totali.ingresso > 0);
  const medio = contestiCloud.length ? contestiCloud.reduce((s, c) => s + c.totali.ingresso, 0) / contestiCloud.length : null;
  // un ciclo, mai `Math.max(...lista)`: oltre ~120.000 argomenti lo spread fa traboccare la pila
  const massimo = contestiCloud.length ? contestiCloud.reduce((m, c) => (c.totali.ingresso > m ? c.totali.ingresso : m), 0) : null;
  const finestra = Number.isFinite(opzioni.finestraToken) && opzioni.finestraToken > 0 ? opzioni.finestraToken : null;

  const ripetute = [...attrezzi.perChiave.values()].filter((v) => v.volte > 1).sort((a, b) => b.volte - a.volte || a.nome.localeCompare(b.nome));
  const ripetizioni = ripetute.reduce((s, v) => s + v.volte - 1, 0);
  const caratteriRipetuti = ripetute.reduce((s, v) => s + Math.round((attrezzi.caratteriPerChiave.get(v.chiave) ?? 0) * (v.volte - 1) / v.volte), 0);

  // serie nel tempo, a intervalli fissi (5 minuti di serie)
  const passo = soglie.intervalloSerieMs > 0 ? soglie.intervalloSerieMs : SOGLIE_PREDEFINITE.intervalloSerieMs;
  const secchi = new Map();
  let senzaIstante = 0;
  for (const c of tutte) {
    if (!Number.isFinite(c.istante)) { senzaIstante += 1; continue; }
    const inizio = Math.floor(c.istante / passo) * passo;
    const s = secchi.get(inizio) ?? { inizio, chiamate: 0, peso: 0, pesoSottoAgenti: 0, rotture: 0, ...totaliVuoti() };
    s.chiamate += 1; s.peso += c.peso; if (c.origine !== 'sessione') s.pesoSottoAgenti += c.peso; somma(s, c.totali);
    secchi.set(inizio, s);
  }
  for (const r of rotture) if (Number.isFinite(r.istante)) { const s = secchi.get(Math.floor(r.istante / passo) * passo); if (s) s.rotture += 1; }

  const rapporto = {
    versione: VERSIONE_RAPPORTO_CONSUMO,
    chiamate: tutte.length, chiamateLocali: locali, eventiScartati: principale.scartati + figli.reduce((s, f) => s + f.scartati, 0),
    fermati: principale.fermati + figli.reduce((s, f) => s + f.fermati, 0),
    totali, totaliLocali,
    tassoCache: ingressoCloud > 0 ? lettiCloud / ingressoCloud : null,
    tassoCacheLocale: ingressoLocale > 0 ? lettiLocale / ingressoLocale : null, // cura 0.2.9: la memoria riusata dei motori locali, solo per lo schermo
    peso: { totale: peso, fonte: pesiFonte, pesiStimati: PESI_STIMATI, quote,
      risparmioCache: senzaCache > 0 ? (senzaCache - peso) / senzaCache : null },
    costoDichiarato: costoVisto ? costo : null,
    piuCare,
    // 1b (owner 16/12): l'ora della rottura serve allo schermo («quando»); null se l'evento non la porta
    rotture: rotture.map(({ istante, ...r }) => ({ ...r, alle: Number.isFinite(istante) ? istante : null })),
    sottoAgenti: { numero: figli.length, chiamate: figli.reduce((s, f) => s + f.chiamate.length, 0), peso: pesoFigli, quota: peso > 0 ? pesoFigli / peso : 0, elenco: sottoAgenti },
    // cura 0.2.9: «contesto» è l'ingresso dell'ULTIMA richiesta della sessione (Codex `last_token_usage`), mai la somma
    contesto: { ultimo: contestiCloud.at(-1)?.totali.ingresso ?? null, medioPerChiamata: medio === null ? null : Math.round(medio), massimo, finestraToken: finestra, quotaFinestra: medio !== null && finestra ? medio / finestra : null },
    attrezzi: { chiamate: attrezzi.chiamate, ripetizioni, caratteriRipetuti, ripetute: ripetute.slice(0, 10).map((v) => ({ nome: v.nome, volte: v.volte })),
      risultati: attrezzi.risultati, risultatiEnormi: attrezzi.risultatiEnormi, caratteriEnormi: attrezzi.caratteriEnormi },
    serie: { intervalloMs: passo, senzaIstante, punti: [...secchi.values()].sort((a, b) => a.inizio - b.inizio) },
    servizio: null,
    soglie,
  };
  rapporto.servizio = voceDiServizio(servizioGrezzo, peso);
  rapporto.consigli = consigliConsumo(rapporto);
  // 1b: i modelli in ordine d'uso e il primo/ultimo istante, per «N richieste in <durata>» e la riga «Modelli»
  const modelli = [];
  for (const c of [...tutte].filter((x) => Number.isFinite(x.istante)).sort((x, y) => x.istante - y.istante).concat(tutte.filter((x) => !Number.isFinite(x.istante)))) {
    const voce = modelli.find((m) => m.model === c.model && m.provider === c.provider);
    if (voce) { voce.chiamate += 1; if (Number.isFinite(c.istante)) voce.ultimaAlle = c.istante; }
    else modelli.push({ provider: c.provider ?? null, model: c.model ?? null, chiamate: 1, primaAlle: Number.isFinite(c.istante) ? c.istante : null, ultimaAlle: Number.isFinite(c.istante) ? c.istante : null });
  }
  rapporto.modelli = modelli;
  const istanti = tutte.map((c) => c.istante).filter(Number.isFinite);
  rapporto.riassunto = { chiamate: rapporto.chiamate, tassoCache: rapporto.tassoCache, peso: peso, pesoFonte: pesiFonte,
    primaAlle: istanti.length ? istanti.reduce((a, b) => Math.min(a, b)) : null, ultimaAlle: istanti.length ? istanti.reduce((a, b) => Math.max(a, b)) : null,
    costoDichiarato: rapporto.costoDichiarato, rotture: rapporto.rotture.length, consigli: rapporto.consigli.length,
    quotaSottoAgenti: rapporto.sottoAgenti.quota, pesoServizio: rapporto.servizio.peso.totale };
  return rapporto;
}

/** Il consumo di SERVIZIO (riassunti, giudice, motore, obiettivi…): stesso schema dei totali della sessione, più la parte per scopo. */
function voceDiServizio({ chiamate, scartati }, pesoSessione) {
  const totali = totaliVuoti(); const totaliLocali = totaliVuoti();
  let peso = 0; let costo = 0; let costoVisto = false; let locali = 0; let ingressoCloud = 0; let lettiCloud = 0;
  const fonti = new Set(); const perScopo = new Map();
  for (const c of chiamate) {
    somma(totali, c.totali);
    if (c.costo !== null) { costo += c.costo; costoVisto = true; }
    const voce = perScopo.get(c.scopo) ?? { scopo: c.scopo, chiamate: 0, peso: 0, ...totaliVuoti() };
    voce.chiamate += 1; somma(voce, c.totali); perScopo.set(c.scopo, voce);
    if (c.locale) { locali += 1; somma(totaliLocali, c.totali); continue; }
    peso += c.peso; voce.peso += c.peso; fonti.add(c.pesoFonte);
    if (c.cacheDichiarata) { ingressoCloud += c.totali.ingresso; lettiCloud += c.totali.cacheLetta; }
  }
  return {
    chiamate: chiamate.length, chiamateLocali: locali, eventiScartati: scartati, totali, totaliLocali,
    tassoCache: ingressoCloud > 0 ? lettiCloud / ingressoCloud : null,
    peso: { totale: peso, fonte: fonti.size === 0 ? null : fonti.size === 1 ? [...fonti][0] : 'misto' },
    costoDichiarato: costoVisto ? costo : null,
    perScopo: [...perScopo.values()].sort((a, b) => b.peso - a.peso || b.chiamate - a.chiamate),
    quota: peso + pesoSessione > 0 ? peso / (peso + pesoSessione) : 0,
  };
}

/** Le cause in inglese, per le righe e i consigli (nei dati restano i codici). */
export const NOMI_DELLE_CAUSE = Object.freeze({ sistema: 'system prompt', istruzioni: 'instructions', memoria: 'memory', strumenti: 'tools',
  abilita: 'skills', modello: 'model', fornitore: 'provider', compattazione: 'compaction', scadenza: 'expired',
  'persa-dal-fornitore': 'dropped by the provider', 'storia-riscritta': 'history rewritten without a summary', 'strumenti-caricati': 'tool loaded on demand', sconosciuta: 'unknown' });
const nomeCausa = (causa) => NOMI_DELLE_CAUSE[causa] ?? String(causa);

const volteEn = (volte) => (volte === 1 ? '1 time' : `${volte} times`);
/** Le cause unite per la CLI: «system prompt», «system prompt and instructions», «a, b and c». */
const nomiCause = (cause) => { const n = cause.map(nomeCausa); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`; };

function testoDellaRottura(causa, { volte, cause = [causa] }, quota) {
  // cura dell'unione: mai «token in meno» (si rileggerebbero dalla cache): scende solo la spesa. Stesso testo dello schermo (en).
  const riscritti = `(${testoDellaSpesa(quota)})`;
  const n = volteEn(volte); // giro 3: «1 time», mai «1 times»
  switch (causa) {
    case 'scadenza': return `The cache expired ${n} ${riscritti}: long pauses between calls lose it.`;
    case 'persa-dal-fornitore': return `The provider dropped the cache ${n} before it expired ${riscritti}: if it keeps happening, try another route or provider.`;
    // giro 2: la compattazione è voluta e il prefisso vecchio non esiste più: nessuna quota, nessun risparmio promesso
    case 'compattazione': return `The context was rewritten ${n}: this is normal in long sessions.`;
    case 'storia-riscritta': return `Earlier tool outputs or turns were trimmed ${n}, with no summary: the trimmed history is read again.`;
    // giro 4 (verifica T1): il testo fisso solo se la causa è sola; in un gruppo misto il numero è del gruppo e il testo nomina tutte le cause
    case 'fornitore': case 'modello': if (cause.length > 1) break; return `Switching ${nomeCausa(causa)} restarted the cache ${n} ${riscritti}: keep one ${nomeCausa(causa)} during a task.`;
    default: break;
  }
  return `The cache broke ${n} because the ${nomiCause(cause)} changed ${riscritti}: keep ${cause.length > 1 ? 'them' : 'it'} stable during the session.`;
}

const percento = (x) => `${Math.round(x * 1000) / 10}%`;
/** Il guadagno in spesa, con le parole e l'arrotondamento dello schermo (`consigli.guadagnoQuota` / `guadagnoIgnoto`, en). */
export function testoDellaSpesa(quota) {
  const p = Number.isFinite(quota) && quota > 0 ? Math.round(quota * 100) : 0;
  return p > 0 ? `about −${p}% of the spend` : 'saving still to be measured';
}

/**
 * I CONSIGLI a regole (solo testo, nessun cambio automatico). Ognuno col numero che lo giustifica e la stima del guadagno
 * (`guadagno.quota` = parte del peso sul prezzo che si potrebbe risparmiare, `guadagno.token` quando si stima in token).
 */
export function consigliConsumo(rapporto) {
  const consigli = [];
  if (!rapporto || typeof rapporto !== 'object') return consigli;
  const soglie = { ...SOGLIE_PREDEFINITE, ...(rapporto.soglie ?? {}) };
  const pesoTotale = rapporto.peso?.totale ?? 0;
  // 1. rotture ripetute con la stessa causa.
  // Giro 3 (verifica S8): una rottura conta UNA volta sola. Le cause che compaiono insieme nella stessa rottura si uniscono in un
  // consiglio solo (fermarne una non avrebbe salvato la cache), così la somma delle quote resta sotto il massimo vero.
  // Compattazione e causa sconosciuta restano a parte: non promettono quota e non si legano alle altre.
  const gruppoDi = new Map(); const gruppi = new Set(); const perCausa = new Map();
  const nuovo = (causa) => { const g = { cause: [causa], volte: 0, token: 0, peso: 0 }; gruppi.add(g); gruppoDi.set(causa, g); return g; };
  for (const r of rapporto.rotture ?? []) {
    const cause = [...new Set(Array.isArray(r.causa) ? r.causa : [])];
    for (const c of cause) { const v = perCausa.get(c) ?? { volte: 0, token: 0 }; v.volte += 1; v.token += r.tokenPersi; perCausa.set(c, v); }
    const legate = cause.filter((c) => c !== 'compattazione' && c !== 'sconosciuta');
    const peso = Number.isFinite(r.pesoEvitabile) ? r.pesoEvitabile : 0;
    // il peso della rottura va a UN solo gruppo: le cause legate se ci sono, se no la prima causa a parte (che non promette quota)
    let pesoDato = legate.length > 0;
    for (const c of cause) if (!legate.includes(c)) { const g = gruppoDi.get(c) ?? nuovo(c); g.volte += 1; g.token += r.tokenPersi; if (!pesoDato) { g.peso += peso; pesoDato = true; } }
    if (!legate.length) continue;
    const g = gruppoDi.get(legate[0]) ?? nuovo(legate[0]);
    for (const c of legate.slice(1)) {
      const h = gruppoDi.get(c);
      if (!h) { g.cause.push(c); gruppoDi.set(c, g); } else if (h !== g) {
        g.cause.push(...h.cause); g.volte += h.volte; g.token += h.token; g.peso += h.peso;
        for (const x of h.cause) gruppoDi.set(x, g);
        gruppi.delete(h);
      }
    }
    g.volte += 1; g.token += r.tokenPersi; g.peso += peso;
  }
  for (const v of [...gruppi].sort((a, b) => b.token - a.token)) {
    // la causa di testa è quella che ha rotto più volte (poi più token): le altre del gruppo vengono dopo
    const conta = (c) => perCausa.get(c) ?? { volte: 0, token: 0 };
    v.cause.sort((a, b) => conta(b).volte - conta(a).volte || conta(b).token - conta(a).token);
    const causa = v.cause[0];
    // senza una causa nota non c'è niente da consigliare: mai inventare «pause lunghe»
    if (v.volte < soglie.rottureRipetute || causa === 'sconosciuta' || causa === 'strumenti-caricati') continue; // cura 029: un caricamento non si consiglia
    // la spesa evitabile vera delle chiamate rotte (pesi del fornitore se ci sono), mai i token: quelli si rileggerebbero
    const quota = causa !== 'compattazione' && pesoTotale > 0 && v.peso > 0 ? Math.min(1, v.peso / pesoTotale) : null;
    consigli.push({ codice: 'rotture-ripetute', causa, cause: [...v.cause], numero: v.volte, tokenPersi: v.token, guadagno: { quota },
      testo: testoDellaRottura(causa, v, quota) });
  }
  // 2. contesto medio alto rispetto alla finestra
  const q = rapporto.contesto?.quotaFinestra;
  if (Number.isFinite(q) && q >= soglie.contestoAltoQuota) {
    const quotaIngresso = (rapporto.peso?.quote?.nonInCache ?? 0) + (rapporto.peso?.quote?.cacheLetta ?? 0) + (rapporto.peso?.quote?.cacheScritta ?? 0);
    consigli.push({ codice: 'contesto-alto', numero: q, guadagno: { quota: Math.max(0, (1 - soglie.contestoAltoQuota / 2 / q) * quotaIngresso) },
      testo: `Each call sends on average ${percento(q)} of the context window (${rapporto.contesto.medioPerChiamata} tokens): compact earlier or start a new session for a new task.` });
  }
  // 3. riletture e comandi rilanciati uguali
  const ripetizioni = rapporto.attrezzi?.ripetizioni ?? 0;
  if (ripetizioni >= soglie.ripetizioniMinime) {
    const token = Math.round((rapporto.attrezzi.caratteriRipetuti ?? 0) / CARATTERI_PER_TOKEN);
    consigli.push({ codice: 'ripetizioni', numero: ripetizioni, guadagno: { token, quota: pesoTotale > 0 ? Math.min(1, token / pesoTotale) : null },
      testo: `${ripetizioni} tool calls repeated an identical earlier call (same file read or same command): about ${token} tokens could be saved.` });
  }
  // 4. risultati enormi
  const enormi = rapporto.attrezzi?.risultatiEnormi ?? 0;
  if (enormi > 0) {
    const token = Math.round(Math.max(0, (rapporto.attrezzi.caratteriEnormi ?? 0) - enormi * soglie.risultatoEnormeCaratteri) / CARATTERI_PER_TOKEN);
    consigli.push({ codice: 'risultati-enormi', numero: enormi, guadagno: { token, quota: pesoTotale > 0 ? Math.min(1, token / pesoTotale) : null },
      testo: `${enormi} tool results were over ${soglie.risultatoEnormeCaratteri} characters: ask for narrower output (about ${token} tokens over the limit).` });
  }
  // 5. sotto-agenti oltre la soglia
  const quotaFigli = rapporto.sottoAgenti?.quota ?? 0;
  if (rapporto.sottoAgenti?.numero > 0 && quotaFigli >= soglie.sottoAgentiQuota) {
    consigli.push({ codice: 'sotto-agenti', numero: quotaFigli, guadagno: { quota: quotaFigli / 2 },
      testo: `Subagents used ${percento(quotaFigli)} of the session cost: give them a cheaper model or narrower tasks.` });
  }
  // 6. cache quasi assente su un fornitore che la dichiara
  const tasso = rapporto.tassoCache;
  if (Number.isFinite(tasso) && tasso < soglie.cacheBassaQuota && (rapporto.chiamate - (rapporto.chiamateLocali ?? 0)) >= 5) {
    consigli.push({ codice: 'cache-bassa', numero: tasso, guadagno: { quota: null },
      testo: `Only ${percento(tasso)} of the input came from the cache: check that the provider caches this model.` });
  }
  return consigli;
}

/**
 * Cura 029 (vivo 16/12): QUALI strumenti stanno dietro le rotture, coi nomi che vede il modello, mai le impronte.
 * Unisce le rotture: cambiati, aggiunti, tolti, ognuno senza doppioni; oltre `max` nomi resta il conto («and N more»).
 */
export function attrezziDelleRotture(rotture, max = 3) {
  const insieme = { cambiati: new Set(), aggiunti: new Set(), tolti: new Set() };
  for (const r of Array.isArray(rotture) ? rotture : []) {
    const a = r?.attrezziCambiati;
    if (!a || typeof a !== 'object') continue;
    if (typeof a.cambiato?.nome === 'string' && a.cambiato.nome) insieme.cambiati.add(a.cambiato.nome);
    for (const n of soloNomi(a.aggiunti)) if (n) insieme.aggiunti.add(n);
    for (const n of soloNomi(a.tolti)) if (n) insieme.tolti.add(n);
  }
  const taglia = (set) => { const nomi = [...set]; return { nomi: nomi.slice(0, max), altri: Math.max(0, nomi.length - max) }; };
  return { cambiati: taglia(insieme.cambiati), aggiunti: taglia(insieme.aggiunti), tolti: taglia(insieme.tolti) };
}
const elencoEn = ({ nomi, altri }) => (altri > 0 ? `${nomi.join(', ')} and ${altri} more` : nomi.length < 2 ? nomi.join('') : `${nomi.slice(0, -1).join(', ')} and ${nomi.at(-1)}`);
function rigaDegliAttrezzi(rotture) {
  const a = attrezziDelleRotture(rotture);
  const pezzi = [['changed', a.cambiati], ['added', a.aggiunti], ['removed', a.tolti]].filter(([, v]) => v.nomi.length).map(([k, v]) => `${k} ${elencoEn(v)}`);
  return pezzi.length ? `Tools behind the breaks: ${pezzi.join('; ')}` : null;
}

/** Il rapporto in righe di testo (inglese), per la CLI e per chi non ha uno schermo. */
export function righeRapportoConsumo(rapporto) {
  if (!rapporto || typeof rapporto !== 'object') return ['No consumption data.'];
  const t = rapporto.totali ?? totaliVuoti();
  const righe = [
    `Calls: ${rapporto.chiamate} (${rapporto.chiamateLocali ?? 0} local, ${rapporto.fermati ?? 0} stopped, ${rapporto.eventiScartati ?? 0} unreadable)`,
    `Input: ${t.nonInCache} uncached · ${t.cacheLetta} cache read · ${t.cacheScritta} cache write · Output: ${t.usciti}`,
    `Cache rate: ${Number.isFinite(rapporto.tassoCache) ? percento(rapporto.tassoCache) : 'not declared'}`,
    `Price weight: ${Math.round(rapporto.peso?.totale ?? 0)} units (${rapporto.peso?.fonte === 'fornitore' ? 'provider weights' : rapporto.peso?.fonte === 'stima' ? 'estimate: read 0.1, write 1.25, output 5' : rapporto.peso?.fonte ?? 'none'})`
      + (Number.isFinite(rapporto.costoDichiarato) ? ` · declared cost ${rapporto.costoDichiarato}` : ''),
    `Cache breaks: ${rapporto.rotture?.length ?? 0}` + ((rapporto.rotture ?? []).length ? ` (${[...new Set(rapporto.rotture.flatMap((r) => r.causa))].map(nomeCausa).join(', ')})` : ''),
  ];
  const attrezzi = rigaDegliAttrezzi(rapporto.rotture); // cura 029: i nomi, dopo la riga delle rotture
  if (attrezzi) righe.push(attrezzi);
  const servizio = rapporto.servizio;
  if (servizio?.chiamate > 0) {
    righe.push(`Service: ${servizio.chiamate} calls (${servizio.chiamateLocali ?? 0} local) · ${servizio.totali?.ingresso ?? 0} input · ${servizio.totali?.usciti ?? 0} output`
      + ` · ${Math.round(servizio.peso?.totale ?? 0)} units, ${percento(servizio.quota ?? 0)} of all` + (Number.isFinite(servizio.costoDichiarato) ? ` · declared cost ${servizio.costoDichiarato}` : '')
      + ((servizio.perScopo ?? []).length ? ` (${servizio.perScopo.map((x) => `${x.scopo} ${x.chiamate}`).join(', ')})` : ''));
  }
  if (rapporto.sottoAgenti?.numero > 0) righe.push(`Subagents: ${rapporto.sottoAgenti.numero}, ${rapporto.sottoAgenti.chiamate} calls, ${percento(rapporto.sottoAgenti.quota)} of the weight`);
  for (const consiglio of rapporto.consigli ?? []) righe.push(`Tip: ${consiglio.testo}`);
  return righe;
}
