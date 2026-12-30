import { ID_NATIVI_SDK, fornitore } from './provider-registry.mjs';
import { tokenDaCache, tokenScrittiInCache } from './usage-cache.mjs';
import { argomentiVuoti } from './argomenti-vuoti.mjs';
import { createHash } from 'node:crypto';
import { livelloRagionamentoPiuVicino } from './openai-compatible-runtime.mjs';
import { piegaNoteInCoda } from './kernel/sistema-piegato.mjs'; // decisione 166 (R2) e 194: le note in coda al loro posto
import { notaDegliAccorciatiComeUtente } from './kernel/avviso-accorciato.mjs'; // REV-M2-PIEGA (05/11): su Responses la nota M2 resta la `user` di prima

// Only this adapter knows the SDK message format. The kernel owns tool execution.
export function stripNativeMetadata(messages) {
  return messages.map(({ talos_provider_state, talos_recovery, ...message }) => message);
}

/*
 * ⛔ CLI 0.6.10 (17/10/2026), dal vivo sul piano ChatGPT: HTTP 400 `invalid_value` «Invalid value: 'text'. Supported values are:
 *   'input_text', …», `param: input[3].content[0].type`. Il kernel marca per la cache l'ULTIMO messaggio di sistema come
 *   `[{ type: 'text', text, cache_control }]` quando il prefisso fino a lì supera 16.000 caratteri (`talosHarness.mjs`,
 *   `ultimoSistema`). Dopo un cambio del progetto l'ultimo sistema è l'aggiornamento appeso in coda («Project context update:»), il
 *   prefisso è tutta la chat, e una chat lunga lo supera: qui il contenuto a pezzi passava così com'era, l'SDK lo spediva come
 *   `developer` con un pezzo `text`, e il filo Responses lo rifiuta. Da lì ogni giro della chat falliva (dal 16/10, 7 su 7 nei
 *   giornali dell'owner, «did not complete»/«sign-in failed»). Una chat corta resta sotto la soglia: per questo non si vedeva.
 * ⇒ Un messaggio di sistema dell'SDK è una STRINGA (AI SDK «SystemModelMessage»). Su OGNI filo nativo un sistema a pezzi diventa il
 *   suo testo: Responses e Gemini mettono in cache da soli il prefisso, e il marcatore lì non vuol dire niente. Sul filo Anthropic
 *   (Anthropic, Z.AI e MiniMax compatibili) il marcatore passa nel posto che l'SDK legge, `providerOptions.anthropic.cacheControl`
 *   (`@ai-sdk/anthropic` 4.0.49, `getCacheControl` sul blocco di sistema): prima l'SDK metteva l'ARRAY intero dentro `text` (revisione
 *   del bugfixer, 17/10, corpo catturato), cioè una richiesta storta anche lì, e il marcatore si perdeva.
 *   Un pezzo che non è testo (un'immagine in un sistema) non si scarta in silenzio: si ferma, come per gli altri ruoli.
 */
function sistemaNativo(content, { anthropic }) {
  if (!Array.isArray(content)) return { role: 'system', content };
  const testi = content.map(parte => {
    if (typeof parte === 'string') return parte;
    if (parte?.type === 'text' && typeof parte.text === 'string') return parte.text;
    throw new Error(`Content not supported by the provider: ${parte?.type ?? typeof parte}`);
  });
  const marcatore = content.find(parte => parte && typeof parte === 'object' && parte.cache_control)?.cache_control;
  return { role: 'system', content: testi.join('\n'), ...(anthropic && marcatore ? { providerOptions: { anthropic: { cacheControl: { ...marcatore } } } } : {}) };
}

/*
 * Decisione 326 (A): la continuazione di una risposta di solo ragionamento arriva come assistant IN CODA senza testo né attrezzi (il
 * prefill che llama.cpp e i modelli aperti proseguono). Sui fili nativi non parte: Anthropic rifiuta un blocco di ragionamento in coda
 * («final block cannot be thinking»), Responses un ragionamento senza l'elemento che lo segue. Come Hermes, che toglie dalla copia per la
 * rete ogni assistant di solo ragionamento (`run_agent.py:1123-1156`, `_is_thinking_only_assistant`; `agent/turn_request_assembly.py:179-187`):
 * qui solo quello in coda, l'unico che TALOS costruisce. Un assistant in coda CON testo (il prefill vero di Anthropic) resta.
 */
const haTestoVero = (content) => (typeof content === 'string' ? content.trim().length > 0
  : Array.isArray(content) ? content.some(parte => parte && (typeof parte === 'string' ? parte.trim() : parte.type !== 'text' || String(parte.text ?? '').trim()))
    : false);
export function senzaPrefillDiSoloRagionamento(messages) {
  const ultimo = Array.isArray(messages) ? messages.at(-1) : null;
  if (ultimo?.role !== 'assistant' || ultimo.tool_calls?.length || haTestoVero(ultimo.content)) return messages;
  return messages.slice(0, -1);
}

export function toNativeMessages(messages, { provider, model }) {
  const toolNames = new Map(messages.flatMap(m => (m.tool_calls ?? []).map(t => [t.id, t.function.name])));
  /* owner 21/10/2026 sera, «come Hermes» (revisione M1): il marcatore passa solo se il fornitore lo DICHIARA (`cache.marcatore`), non
     perché il filo è Anthropic — Z.AI sulla porta Anthropic non lo dichiara, e Hermes non lo manderebbe (`agent_runtime_helpers.py:1779`). */
  const anthropic = fornitore(provider)?.wire === 'anthropic-messages' && fornitore(provider)?.cache?.marcatore === 'cache_control';
  return messages.map(message => {
    if (message.role === 'system' || message.role === 'developer') return sistemaNativo(message.content, { anthropic });
    if (message.role === 'tool') {
      const toolName = toolNames.get(message.tool_call_id);
      if (!toolName) throw new Error('Tool result without a matching call.');
      /* owner 28/10/2026 (cache, punto 1): il nucleo può mettere il marcatore anche su un risultato d'attrezzo, che diventa `[{type:'text',
         text, cache_control}]`. Il suo TESTO è il risultato: prima qui partiva il JSON dei pezzi. */
      const testi = Array.isArray(message.content) && message.content.length > 0 && message.content.every(p => p?.type === 'text' && typeof p.text === 'string')
        ? message.content.map(p => p.text).join('') : null;
      /* RIV14-3 (28/10/2026): con Anthropic vero il punto del nucleo passa come opzione del messaggio (`@ai-sdk/anthropic` la legge sull'ultima
         parte, dist/index.js:2608-2611 e :2773-2779): prima qui cadeva, e di quattro punti all'SDK arrivavano solo i due del sistema */
      const puntoTool = anthropic && Array.isArray(message.content) ? message.content.at(-1)?.cache_control : null;
      return { role: 'tool', content: [{ type: 'tool-result', toolCallId: message.tool_call_id, toolName, output: { type: 'text', value: typeof message.content === 'string' ? message.content : testi ?? JSON.stringify(message.content) } }], ...(puntoTool ? { providerOptions: { anthropic: { cacheControl: { ...puntoTool } } } } : {}) };
    }
    const state = message.talos_provider_state;
    if (message.role === 'assistant' && state?.version === 1 && state.provider === provider && state.model === model && Array.isArray(state.content)) {
      return { role: 'assistant', content: structuredClone(state.content) };
    }
    const content = [];
    if (typeof message.content === 'string' && message.content) content.push({ type: 'text', text: message.content });
    else if (Array.isArray(message.content)) for (const part of message.content) {
      if (part.type === 'text') content.push({ type: 'text', text: part.text });
      else if (part.type === 'image_url') {
        // The upload resolver already verified these bytes. Never let SDK download arbitrary URLs.
        if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/u.test(part.image_url?.url ?? '')) throw new Error('Image reference not resolved or not allowed.');
        content.push({ type: 'file', data: part.image_url.url, mediaType: part.image_url.url.slice(5, part.image_url.url.indexOf(';')) });
      } else throw new Error(`Content not supported by the provider: ${part.type}`);
    }
    for (const call of message.tool_calls ?? []) content.push({ type: 'tool-call', toolCallId: call.id, toolName: call.function.name, input: argomentiVuoti(call.function.arguments) ? {} : JSON.parse(call.function.arguments) });
    const punto = anthropic && Array.isArray(message.content) ? message.content.at(-1)?.cache_control : null; // RIV14-3
    return { role: message.role, content, ...(punto ? { providerOptions: { anthropic: { cacheControl: { ...punto } } } } : {}) };
  });
}

/*
 * ⛔⛔ 12/09 — P-B: QUESTO LETTORE CONOSCEVA UN NOME SOLO.
 *
 * `usage.inputTokenDetails?.cacheReadTokens` è il nome che l'AI SDK espone quando l'adattatore
 * fissato nel lock mappa il campo nativo. Quando NON lo mappa — ed è ❓ non verificato che lo
 * faccia per `cachedContentTokenCount` di Gemini (§7.8 dell'inventario) — qui usciva `undefined`,
 * che a valle diventa zero: «non dichiarato» scritto come «nessuno», che è la lezione del 22/8.
 *
 * ⇒ Prima si chiede all'SDK, poi si chiede al fornitore con TUTTI i nomi che quel wire può usare
 *   (`usage-cache.mjs`, alimentato dal record). Un nome in più non fa mai danno; uno in meno fa
 *   sparire il 93% del costo dal pannello.
 */
function canonicalUsage(usage = {}, provider) {
  // P-J — l'SDK 4.0.49 trasforma campi cache assenti in zero. Per i terzi il dato
  // grezzo è la prova; il totale SDK include già letture e scritture, senza risommarle.
  const terzoAnthropic = provider !== 'anthropic' && fornitore(provider)?.wire === 'anthropic-messages';
  const dallSdk = Number.isFinite(usage.inputTokenDetails?.cacheReadTokens) ? usage.inputTokenDetails.cacheReadTokens : null;
  const letti = terzoAnthropic ? tokenDaCache(usage.raw, provider) : dallSdk ?? tokenDaCache(usage, provider);
  const scritti = terzoAnthropic ? tokenScrittiInCache(usage.raw, provider) : Number.isFinite(usage.inputTokenDetails?.cacheWriteTokens)
    ? usage.inputTokenDetails.cacheWriteTokens
    : tokenScrittiInCache(usage, provider);
  return {
    prompt_tokens: usage.inputTokens,
    completion_tokens: usage.outputTokens,
    total_tokens: usage.totalTokens,
    prompt_tokens_details: {
      /* ⛔ `undefined` e non `null` quando non si sa: è la forma che questo campo ha sempre avuto,
         e i lettori a valle distinguono già «assente» da «zero». */
      cached_tokens: letti ?? undefined,
      ...(scritti !== null && scritti !== undefined ? { cache_write_tokens: scritti } : {}),
    },
    completion_tokens_details: { reasoning_tokens: usage.outputTokenDetails?.reasoningTokens },
  };
}

/*
 * ⛔ C5 (17/10/2026) — I NOMI CHE IL FILO RESPONSES RISERVA. OpenAI Responses (api.openai.com e il servizio Codex del piano ChatGPT)
 *   ha un suo Tool Search e rifiuta una funzione del cliente che si chiami `tool_search` («Function 'tool_search.tool_search' not
 *   allowed in reserved namespace 'tool_search'»): il ponte degli attrezzi differiti la dichiara proprio così. Come Hermes
 *   (`agent/transports/codex.py:83-86` i nomi, `:126-151` l'alias con suffisso se già preso, `:269-271` solo dove il filo lo
 *   riserva, `:836-843` il ritorno al nome vero nelle chiamate del modello): sul filo va `talos_tool_search`, il kernel vede sempre
 *   `tool_search`. Gli altri fili non cambiano.
 * ⛔ Revisione L (owner 17/10, «Rinominare anche la storia»): Hermes lascia il nome vero nelle chiamate già in storia, e il 400
 *   documentato è sulla dichiarazione; ma se OpenAI rifiutasse anche una chiamata in storia col nome riservato, una conversazione
 *   riaperta senza lo stato salvato (o su un altro fornitore Responses) cadrebbe. Sul filo Responses la storia usa lo stesso alias
 *   della dichiarazione: coerente comunque la pensi il servizio, e il kernel vede sempre il nome vero.
 */
function storiaConAlias(messaggi, verso) {
  if (!verso.size) return messaggi;
  const sulFilo = (nome) => verso.get(nome) ?? nome;
  return messaggi.map((m) => (Array.isArray(m.content) && m.content.some((p) => (p.type === 'tool-call' || p.type === 'tool-result') && verso.has(p.toolName))
    ? { ...m, content: m.content.map((p) => ((p.type === 'tool-call' || p.type === 'tool-result') && verso.has(p.toolName) ? { ...p, toolName: sulFilo(p.toolName) } : p)) }
    : m));
}
const RISERVATI_SUL_FILO_RESPONSES = Object.freeze(['tool_search']);
export function aliasDelFilo(nomi, wireResponses) {
  const verso = new Map(), indietro = new Map();
  if (!wireResponses) return { verso, indietro };
  const presi = new Set(nomi);
  for (const nome of nomi) {
    if (!RISERVATI_SUL_FILO_RESPONSES.includes(nome)) continue;
    let alias = `talos_${nome}`;
    for (let n = 2; presi.has(alias); n += 1) alias = `talos_${nome}_${n}`;
    presi.add(alias); verso.set(nome, alias); indietro.set(alias, nome);
  }
  return { verso, indietro };
}

/*
 * Revisione della strada nativa (21/10/2026, d'accordo con la CLI): due fini per tetto, due trattamenti.
 *   · il TETTO D'USCITA (`max_tokens` di Anthropic, `max_output_tokens` di Responses, `MAX_TOKENS` di Gemini: per l'SDK tutti `length`)
 *     passa come `finish_reason: 'length'` col testo parziale e SENZA `talos_provider_state`: il kernel lo legge come taglio del tetto
 *     (`troncataDalTetto`) e continua, come sui compatibili. Prima diventava «Try again» e il kernel non vedeva mai il taglio.
 *   · la FINESTRA PIENA (Anthropic `model_context_window_exceeded`, che l'SDK appiattisce su `length`: si riconosce dal motivo grezzo)
 *     NON è un `length`: continuare su una finestra piena fallisce di nuovo fino al tetto delle continuazioni e non compatta mai. Esce come
 *     il «contesto pieno» dei compatibili, col marcatore `context_length_exceeded` (F1 della CLI 0.6.8), che `classificaErroreFornitore`
 *     riconosce. (platform.claude.com/docs/en/build-with-claude/context-windows, letta il 21/10: da Claude 4.5 si ferma con quello stop.)
 */
const FRASE_FINESTRA_PIENA = 'The request is larger than the model context window (context_length_exceeded).';
function finestraPiena(finishReason, rawFinishReason) {
  return finishReason === 'length' && rawFinishReason === 'model_context_window_exceeded';
}

/* I motivi di fine dell'SDK nella forma dei compatibili, che è quella che il kernel legge. Blocco 20 (01/11/2026, Performance): `content-filter` è il rifiuto del modello
   sulle strade dirette (`@ai-sdk/anthropic` traduce così `refusal`, `@ai-sdk/openai` `content_filter`, Gemini `SAFETY`). Prima qui diventava «risposta incompleta, riprova»,
   il testo parziale si perdeva e la stessa richiesta ripartiva: invece è una fine, che il kernel non ritenta (`eRifiutoDelModello`). Come Hermes, `empty_response_guard.py:4`. */
const fineDelKernel = (motivo) => (motivo === 'tool-calls' ? 'tool_calls' : motivo === 'content-filter' ? 'content_filter' : motivo);
/* A1 TALOS Cyber (15/12/2026): il motivo grezzo e la categoria di un rifiuto arrivano al kernel come dai compatibili (`native_finish_reason`,
   `stop_details`). `@ai-sdk/anthropic` li dà in `rawFinishReason` e `providerMetadata.anthropic.stopDetails`; senza categoria resta null. */
const dettagliDelRifiuto = (grezzo, metadati) => {
  if (grezzo !== 'refusal') return {};
  const d = metadati?.anthropic?.stopDetails;
  return { native_finish_reason: 'refusal', stop_details: { type: 'refusal', category: typeof d?.category === 'string' ? d.category : null } };
};

/*
 * A1 giro 2 (15/12/2026): il filo Anthropic GREZZO, visto prima dell'SDK. Un rifiuto (`stop_reason: refusal`, `stop_details`) si annota
 * in `segno`: se dopo il flusso si rompe (niente `message_stop`, connessione caduta, evento che l'SDK non convalida) la fine resta un
 * rifiuto, mai un errore che il kernel reinvia. Una categoria che non è testo né null diventa null: l'SDK la rifiutava
 * (AI_TypeValidationError) e il kernel ritentava sei volte; null è il rifiuto generico.
 */
function ripulisciIlRifiuto(evento, segno) {
  let toccato = false;
  for (const d of [evento?.delta, evento, evento?.message]) {
    if (!d || typeof d !== 'object') continue;
    if (d.stop_reason === 'refusal') segno.rifiuto = true;
    const s = d.stop_details;
    if (s === undefined || s === null) continue;
    if (typeof s !== 'object' || Array.isArray(s)) { d.stop_details = { type: 'refusal', category: null }; segno.rifiuto = true; toccato = true; continue; }
    if (s.type === 'refusal' || Object.hasOwn(s, 'category')) segno.rifiuto = true;
    if (typeof s.category === 'string') segno.categoria = s.category;
    else if (s.category !== null && s.category !== undefined) { s.category = null; toccato = true; }
  }
  return toccato;
}
/*
 * A1 giro 3 (16/12/2026): il content-type non decide se guardare. Un proxy può servire il flusso come `text/plain` o senza tipo, e l'SDK
 * lo legge lo stesso: il rifiuto passava non visto e la richiesta rifiutata ripartiva (VERIFICA-A1R2 N18). Con un tipo che non è né json
 * né event-stream decide il primo carattere del corpo: `{` è una risposta intera, il resto un flusso a righe `data:`. I pezzi letti per
 * decidere tornano in testa al corpo, che resta un flusso.
 */
async function corpoSenzaTipo(body) {
  const lettore = body.getReader(); const letti = []; const dec = new TextDecoder(); let visto = '';
  while (!visto) {
    const { done, value } = await lettore.read();
    if (done) break;
    letti.push(value); visto = dec.decode(value, { stream: true }).trimStart();
  }
  const corpo = new ReadableStream({
    pull: async (c) => { if (letti.length) { c.enqueue(letti.shift()); return; } const { done, value } = await lettore.read(); if (done) c.close(); else c.enqueue(value); },
    cancel: (motivo) => lettore.cancel(motivo),
  });
  return { corpo, json: visto.startsWith('{') };
}
export function fetchCheVedeIlRifiuto(fetchFn, segno) {
  const riga = (r) => {
    const m = /^data:\s?(.*?)(\r?)$/su.exec(r);
    if (!m || !m[1].includes('stop_')) return r;
    let j; try { j = JSON.parse(m[1]); } catch { return r; }
    return ripulisciIlRifiuto(j, segno) ? `data: ${JSON.stringify(j)}${m[2]}` : r;
  };
  return async (indirizzo, opzioni) => {
    const r = await fetchFn(indirizzo, opzioni);
    if (!r?.ok || !r.body) return r;
    const tipo = r.headers.get('content-type') ?? '';
    const intestazioni = new Headers(r.headers); intestazioni.delete('content-length'); intestazioni.delete('content-encoding');
    let grezzo = r.body; let comeJson = /json/iu.test(tipo);
    if (!comeJson && !/event-stream/iu.test(tipo)) ({ corpo: grezzo, json: comeJson } = await corpoSenzaTipo(r.body)); // A1 giro 3
    if (comeJson) {
      const testo = await new Response(grezzo).text();
      let j; try { j = JSON.parse(testo); } catch { return new Response(testo, { status: r.status, statusText: r.statusText, headers: intestazioni }); }
      return new Response(ripulisciIlRifiuto(j, segno) ? JSON.stringify(j) : testo, { status: r.status, statusText: r.statusText, headers: intestazioni });
    }
    const dec = new TextDecoder(); const enc = new TextEncoder(); let resto = '';
    const corpo = grezzo.pipeThrough(new TransformStream({
      transform(pezzo, c) {
        resto += dec.decode(pezzo, { stream: true });
        const fine = resto.lastIndexOf('\n');
        if (fine < 0) return;
        const pronte = resto.slice(0, fine + 1); resto = resto.slice(fine + 1);
        c.enqueue(enc.encode(pronte.split('\n').map(riga).join('\n')));
      },
      flush(c) { resto += dec.decode(); if (resto) c.enqueue(enc.encode(riga(resto))); },
    }));
    return new Response(corpo, { status: r.status, statusText: r.statusText, headers: intestazioni });
  };
}
const sceltaDiRifiuto = (segno) => ({ index: 0, finish_reason: 'content_filter', native_finish_reason: 'refusal', stop_details: { type: 'refusal', category: segno.categoria ?? null } });

function responseMessage(response, provider, model, finishReason, nomiVeri = new Map(), rawFinishReason = null) {
  if (finestraPiena(finishReason, rawFinishReason)) {
    throw Object.assign(new Error(FRASE_FINESTRA_PIENA), { code: 'NATIVE_CONTEXT_WINDOW_EXCEEDED', finestraPiena: true });
  }
  if (!['stop', 'tool-calls', 'length', 'content-filter'].includes(finishReason)) {
    // P-J — nei nuovi profili lo schermo usa il nome umano, senza codici del protocollo.
    const record = fornitore(provider);
    const error = new Error(provider !== 'anthropic' && record?.wire === 'anthropic-messages'
      ? `${record.etichetta} response incomplete. Try again: the previous history is kept.`
      : `${provider} response incomplete (${finishReason}). Try again: the previous history is kept.`);
    error.code = 'NATIVE_RESPONSE_INCOMPLETE';
    if (provider !== 'anthropic' && record?.wire === 'anthropic-messages') { error.chiave = 'server.nativeAdapter.incompleteNamed'; error.params = { label: record.etichetta }; }
    else { error.chiave = 'server.nativeAdapter.incompleteWithReason'; error.params = { provider, reason: finishReason }; }
    throw error;
  }
  const assistant = response.messages.findLast(m => m.role === 'assistant');
  const content = assistant?.content ?? [];
  const text = content.filter(p => p.type === 'text').map(p => p.text).join('');
  const calls = content.filter(p => p.type === 'tool-call').map(p => ({ id: p.toolCallId, type: 'function', function: { name: nomiVeri.get(p.toolName) ?? p.toolName, arguments: JSON.stringify(p.input) } }));
  const reasoning = content.filter(p => p.type === 'reasoning').map(p => p.text).join('');
  return {
    role: 'assistant', content: text || null,
    ...(calls.length ? { tool_calls: calls } : {}),
    ...(reasoning ? { reasoning_content: reasoning } : {}),
    // Incomplete signatures must never become a checkpoint for the next request.
    ...(['stop', 'tool-calls'].includes(finishReason) ? { talos_provider_state: { version: 1, provider, model, content } } : {}),
  };
}

/*
 * S5 della 0.2.4 (18/11/2026), strada A: «store=false» a Gemini. Google, changelog del 26/10/2026 (aistudio.google.com/docs/changelog,
 *   riletto il 18/11/2026): «New projects using the Generate Content API (`generateContent`, `streamGenerateContent`, and
 *   `batchGenerateContent`) on the paid tier now store requests by default (`store=true`) … To opt out, set `store=false` on individual
 *   requests»; riferimento GenerateContentRequest (ai.google.dev/api): «`store` (boolean) Optional. Configures the logging behavior for a
 *   given request. If set, it takes precedence over the project-level logging config.» Il campo sta in CIMA al corpo (lo mette lì l'SDK
 *   ufficiale `@google/genai` 2.31.0, `dist/node/index.mjs:4964-4966`, e solo sulla Gemini API: su Vertex lo rifiuta, `:10846`).
 *   `@ai-sdk/google` (4.0.64 nel lock, e ancora 4.0.122 del 17/11) costruisce il corpo campo per campo e `store` non c'è
 *   (`dist/index.js` di 4.0.111:1867-1895): si aggiunge qui, come OpenAI riceve `store: false` (sotto, `providerOptions`; Codex
 *   `codex-rs/core/src/client.rs:1163`). Solo `:generateContent`/`:streamGenerateContent` di generativelanguage.googleapis.com con corpo
 *   JSON-oggetto senza `store`; tutto il resto (conteggio dei token, cache, file, intestazioni, chiave) passa intatto. Il cancello
 *   «la libreria lo manda da sé» in `tests/gemini-store-falso-024-s5.test.mjs` dice quando togliere questo involucro.
 */
const HOST_GEMINI = 'generativelanguage.googleapis.com';
export function fetchGeminiSenzaConservazione(fetchFn, { avvisa = (m) => console.warn(m) } = {}) {
  return async function fetchGemini(input, init) {
    let url = null;
    try { url = typeof input === 'string' || input instanceof URL ? new URL(String(input)) : null; } catch { url = null; }
    const generazione = url?.protocol === 'https:' && url.hostname === HOST_GEMINI && /:(?:generateContent|streamGenerateContent)$/u.test(url.pathname);
    if (!generazione || typeof init?.body !== 'string') return fetchFn(input, init);
    let corpo;
    try { corpo = JSON.parse(init.body); } catch {
      avvisa('[talos] Gemini: request body is not readable JSON; sent unchanged, without store=false.');
      return fetchFn(input, init);
    }
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo) || Object.hasOwn(corpo, 'store')) return fetchFn(input, init);
    // Byte per byte il corpo dell'SDK, con `store` in coda: niente si riordina né si riscrive.
    const testo = init.body.trimEnd();
    const nuovo = Object.keys(corpo).length ? `${testo.slice(0, -1)},"store":false}` : '{"store":false}';
    const risposta = await fetchFn(input, { ...init, body: nuovo });
    /* Paracadute (giudice v2181): se Google rifiuta PROPRIO il campo, una sola ripetizione col corpo originale e un avviso. Si decide
       sullo stato HTTP, prima di ogni pezzo (anche in streaming un 400 arriva prima del flusso); il corpo si legge da un clone, così chi
       chiama ritrova la risposta intatta. Ogni altro errore (altro 400, 401, 403, 404, 429, 5xx, rete, annullamento) passa com'era.
       ⛔ Niente memoria fra richieste: ogni richiesta riprova col campo. Un rifiuto di un modello (o di un momento) non deve spegnere
       la protezione per gli altri modelli né per le richieste dopo. */
    if (risposta?.status !== 400) return risposta;
    let errore = '';
    try { errore = await risposta.clone().text(); } catch { return risposta; }
    if (!googleRifiutaStore(errore)) return risposta;
    avvisa(AVVISO_STORE_RIFIUTATO);
    return fetchFn(input, init); // stesso init: corpo originale e stesso signal di annullamento
  };
}
/* Giro 2 (revisore 024-S5, R1): sulla chat il fetch qui sotto è la `rete` del multi-fornitore (`runtime-owner-adapter.mjs`), che SOSTITUISCE
   il corpo di ogni rifiuto col messaggio pubblico: lì il paracadute qui sopra non vede mai il campo. Il rifiuto si riconosce allora dentro
   `rete`, dove il corpo vero c'è ancora, con queste stesse due funzioni. Qui resta per le strade col fetch nudo; due ripetizioni per la
   stessa richiesta non possono esserci (dopo la ripetizione di `rete` quassù arriva solo il messaggio pubblico, che non nomina il campo). */
export const AVVISO_STORE_RIFIUTATO = '[talos] Gemini: Google rejected the store field; this request was sent again without it.';
/** Il corpo come l'SDK l'aveva scritto, senza lo `store: false` in CIMA messo dall'involucro; null se non c'è. */
export function corpoSenzaStore(testo) {
  if (typeof testo !== 'string') return null;
  let corpo;
  try { corpo = JSON.parse(testo); } catch { return null; }
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo) || corpo.store !== false) return null;
  const t = testo.trimEnd();
  if (t === '{"store":false}') return '{}';
  if (t.endsWith(',"store":false}')) return `${t.slice(0, -',"store":false}'.length)}}`;
  const { store: _tolto, ...resto } = corpo;
  return JSON.stringify(resto);
}

/* La forma di Google per un campo sconosciuto (errore JSON→protobuf del front-end delle API Google): `error.message` «Invalid JSON payload
   received. Unknown name "store": Cannot find field.» e, in `details`, un `google.rpc.BadRequest` con `fieldViolations` (descrizione uguale,
   a volte `field`). Hermes la cita per lo stesso fornitore («Unknown name 'thinking_config': Cannot find field», `agent/transports/
   chat_completions.py:179-180`) e ripete una volta senza il campo (`agent/auxiliary_client.py:3409-3412`). Confronto STRETTO (giro 2, G1
   del revisore): tutta la frase, dall'inizio alla fine, per il campo IN CIMA al corpo («Unknown name "store": Cannot find field.»), o
   `field === 'store'`. Non scatta su un campo annidato («Unknown name "store" at 'generation_config'», `field` «generation_config.store»)
   né sul testo della persona rimandato dentro un altro errore («Invalid value at 'contents[0]…' … "Unknown name \"store\""»). */
const SCONOSCIUTO_STORE = /^(?:Invalid JSON payload received\. )?Unknown name (?:"store"|'store'): Cannot find field\.?$/u;
export function googleRifiutaStore(testo) {
  if (typeof testo !== 'string' || !testo) return false;
  let dati = null;
  try { dati = JSON.parse(testo); } catch { return SCONOSCIUTO_STORE.test(testo.trim()); }
  const errore = dati?.error ?? (Array.isArray(dati) ? dati[0]?.error : null);
  if (!errore || typeof errore !== 'object') return false;
  if (typeof errore.message === 'string' && SCONOSCIUTO_STORE.test(errore.message.trim())) return true;
  const violazioni = (Array.isArray(errore.details) ? errore.details : []).flatMap((d) => (Array.isArray(d?.fieldViolations) ? d.fieldViolations : []));
  return violazioni.some((v) => v?.field === 'store' || (typeof v?.description === 'string' && SCONOSCIUTO_STORE.test(v.description.trim())));
}

/* Coda API 02c (29/11/2026): il sostituto di gpt-5-pro è «gpt-6.1-sol (reasoning.mode: pro) in the Responses API»
   (developers.openai.com/api/docs/deprecations). L'SDK fissato non conosce il campo: lo aggiunge qui al solo corpo `/responses`. */
export function fetchInModoPro(fetchFn) {
  return (indirizzo, opzioni = {}) => {
    if (typeof opzioni.body !== 'string' || !/\/responses(?:\?|$)/u.test(String(indirizzo))) return fetchFn(indirizzo, opzioni);
    const corpo = JSON.parse(opzioni.body);
    return fetchFn(indirizzo, { ...opzioni, body: JSON.stringify({ ...corpo, reasoning: { ...(corpo.reasoning ?? {}), mode: 'pro' } }) });
  };
}

async function preparaSdkNativo(provider, apiKey) {
  /* ⛔ 12/09 — P-A: la mappa resta (un pacchetto npm non si deriva da un dato), ma il registro
     dichiara CHI passa di qui: se le due divergono, si ferma subito invece di costruire un client
     per un fornitore che il resto del sistema instrada altrove. Il test di parità le confronta. */
  // P-J — INIZIO scelta del trasporto dal registro; nessun secondo client Messages.
  const record = fornitore(provider);
  const wireAnthropic = record?.wire === 'anthropic-messages';
  // 11/10/2026: il piano ChatGPT è lo stesso SDK e lo stesso wire di OpenAI; cambia chi paga (il Bearer è il token del piano).
  const wireResponses = record?.wire === 'openai-responses';
  if (!ID_NATIVI_SDK.includes(provider) || (!wireAnthropic && !wireResponses && provider !== 'gemini')) {
    throw new Error('Native provider not recognized.');
  }
  if (wireAnthropic && (typeof apiKey !== 'string' || !apiKey.trim())) {
    throw Object.assign(new Error(`The key for ${record.etichetta} is missing.`), { code: 'PROVIDER_KEY_MISSING' });
  }
  // Il registro serve anche all'avvio. Gli import letterali limitano i moduli ai trasporti noti.
  // Node riusa gli stessi moduli anche per invii concorrenti.
  const [ai, { attrezziPerLoSdk }, factory] = await Promise.all([
    import('ai'),
    import('./native-provider-tools.mjs'),
    wireAnthropic ? import('@ai-sdk/anthropic').then(m => m.createAnthropic)
      : wireResponses ? import('@ai-sdk/openai').then(m => m.createOpenAI)
        : import('@ai-sdk/google').then(m => m.createGoogleGenerativeAI),
  ]);
  return { ai, attrezziPerLoSdk, factory, record, wireAnthropic, wireResponses };
}

export async function nativeProviderResponse({ provider, model, modoRagionamento = null, apiKey, baseURL, body, fetchFn = fetch, signal, soloCompilazione = false }) {
  signal?.throwIfAborted();
  const { ai, attrezziPerLoSdk, factory, record, wireAnthropic, wireResponses } = await preparaSdkNativo(provider, apiKey);
  signal?.throwIfAborted();
  const { generateText, streamText, stepCountIs } = ai;
  const credenziale = wireAnthropic && record.auth.tipo === 'bearer' ? { authToken: apiKey } : { apiKey };
  /* S5: solo la Gemini nativa; la compilazione locale (conteggio dei token, `context-provider-adapter.mjs`) resta il corpo dell'SDK. */
  const fetchDelFiloBase = provider === 'gemini' && !soloCompilazione ? fetchGeminiSenzaConservazione(fetchFn) : fetchFn;
  const fetchDelFiloScelto = wireResponses && modoRagionamento === 'pro' ? fetchInModoPro(fetchDelFiloBase) : fetchDelFiloBase;
  const segnoDelRifiuto = { rifiuto: false, categoria: null }; // A1 giro 2: il rifiuto visto sul filo grezzo di Anthropic
  const fetchDelFilo = wireAnthropic && !soloCompilazione ? fetchCheVedeIlRifiuto(fetchDelFiloScelto, segnoDelRifiuto) : fetchDelFiloScelto;
  const client = factory({ ...credenziale, ...(wireAnthropic ? { baseURL: baseURL || record.baseUrl } : baseURL ? { baseURL } : {}), fetch: fetchDelFilo });
  // P-J — FINE scelta del trasporto.
  const languageModel = wireResponses ? client.responses(model) : client.chat(model);
  /* ⛔ R-01 (12/10/2026, S1): sul filo Responses un attrezzo senza `strict` viene NORMALIZZATO in strict, dove ogni campo è
     obbligatorio (developers.openai.com/api/docs/guides/function-calling, letta il 12/10/2026). Col piano ChatGPT il modello
     mandava `""` in ogni campo facoltativo (trascritto dell'owner: `modello` 31 volte, `cartella` 21, `model` 18) e delega e
     Workflow lo rifiutavano. I nostri schemi hanno campi facoltativi per contratto: si dichiarano non strict, come Codex
     (`codex-rs/core/src/tools/handlers/multi_agents_spec.rs:92`). Gli altri fili non conoscono il campo e restano com'erano. */
  const alias = aliasDelFilo((body.tools ?? []).map(t => t.function.name), wireResponses);
  const sulFilo = (nome) => alias.verso.get(nome) ?? nome;
  const tools = attrezziPerLoSdk(body, { provider, wireResponses, sulFilo });
  const effort = body.reasoning_effort ?? body.reasoning?.effort;
  /* P1 della ricognizione (21/10/2026): verso OpenAI con la chiave API la `prompt_cache_key` partiva solo col piano ChatGPT
     (`chatgpt-richiesta.mjs:58-63`); OpenAI sceglie la macchina della cache per quella chiave («requests are routed to a machine based on
     prompt_cache_key», guida «Prompt caching», developers.openai.com/api/docs/guides/prompt-caching). Stessa impronta del prefisso stabile
     (modello, attrezzi, messaggi fino al primo della persona), 64 caratteri come pi (`openai-prompt-cache.ts:1`). Il piano resta com'era:
     la chiave la calcola il suo adattatore sul corpo Responses, e una data qui la sostituirebbe. Una chiave del chiamante resta sua. */
  const chiaveCacheOpenAI = provider === 'openai' && wireResponses ? (typeof body.prompt_cache_key === 'string' && body.prompt_cache_key ? body.prompt_cache_key : (() => {
    const messaggi = Array.isArray(body.messages) ? body.messages : [];
    const primo = messaggi.findIndex((m) => m?.role === 'user');
    const prefisso = primo >= 0 ? messaggi.slice(0, primo + 1) : messaggi.slice(0, 1);
    return `talos-${createHash('sha256').update(JSON.stringify([model, body.tools ?? null, prefisso])).digest('hex')}`.slice(0, 64);
  })()) : null;
  /*
   * Il riassunto del ragionamento (Performance, 30/10/2026; forma chiusa coi tre e owner «solo -p e banco»): chi ospita può dire
   *   `reasoning.summary`. Misurato sul piano (P2b, 9 corse): il tipo di riassunto non cambia il tempo, quindi il default resta quello
   *   dell'SDK («detailed» quando c'è uno sforzo, `@ai-sdk/openai` dist/index.js:6919). «none» OMETTE il campo, come Codex
   *   (`codex-rs/core/src/client.rs:944`: `summary` parte solo se non è None); un valore che il filo non conosce si ignora.
   *   Lo usa la CLI in `-p`, dove nessuno legge il ragionamento (come Claude Code `thinking.display: "omitted"`).
   */
  const riassuntoChiesto = body.reasoning?.summary;
  const riassunto = riassuntoChiesto === 'none' ? { reasoningSummary: null }
    : ['auto', 'concise', 'detailed'].includes(riassuntoChiesto) ? { reasoningSummary: riassuntoChiesto } : {};
  const providerOptions = wireResponses ? { openai: { store: false, include: ['reasoning.encrypted_content'], ...(chiaveCacheOpenAI ? { promptCacheKey: chiaveCacheOpenAI } : {}), ...riassunto } }
    : provider === 'anthropic' ? opzioniAnthropicNative(provider, model, body) : opzioniAnthropicTerzi(provider, model, body);
  /* Con le opzioni esplicite (ragionamento adattivo + livello) il livello NON passa anche dal `reasoning` comune dell'SDK, che non conosce «max». */
  const sforzoEsplicito = provider === 'anthropic' && providerOptions.anthropic?.thinking != null;
  /* Decisione 166, seconda forma (revisione del blocco UI R2; condizione 1 di Performance): fuori da Responses ogni system sparso finisce
     nel campo di sistema IN TESTA (sotto), e la nota dello Stop lo cambiava a ogni fermata: cache rotta dall'inizio. La nota va come testo
     `user` al suo posto (`piegaNoteInCoda`). Responses resta com'era: lì i `developer` stanno già al loro posto e `instructions` non cambia. */
  /* Decisione 194 (owner 04/11/2026 19:41): non più solo la nota dello Stop, ma OGNI nota di sistema dopo la testa (confine F-027, preambolo, Ask,
     lingua, «dove sei», Piano…) va così: la testa resta byte per byte, la nota è un blocco `<talos-note>` IN CODA al messaggio dopo. */
  /* REV-M2-PIEGA (revisione avversaria del 05/11/2026): la nota M2 dei risultati accorciati ora nasce `system` come le altre note. Fuori da
     Responses la piega qui sopra la avvolge col segno intatto; su Responses (Luna, piano ChatGPT) non si piega niente, e la nota torna la
     `user` <talos-note> in coda di prima: stesso posto, stessi byte. */
  const messaggiSenzaPrefill = senzaPrefillDiSoloRagionamento(body.messages); // decisione 326 (A): qui la continuazione è la stessa domanda
  const messaggiDelFilo = wireResponses ? notaDegliAccorciatiComeUtente(messaggiSenzaPrefill) : piegaNoteInCoda(messaggiSenzaPrefill);
  const nativeMessages = storiaConAlias(toNativeMessages(messaggiDelFilo, { provider, model }), alias.verso);
  /*
   * ⛔ Cache del piano fra un giro e l'altro (CLI, 15/10/2026: 91% in cache dentro un giro, 0 fra due giri). Sul filo Responses un
   *   messaggio di sistema arrivato DOPO la storia (l'aggiornamento del preambolo che l'agent-service APPENDE apposta per non toccare il
   *   prefisso, `agent-service.mjs` «IL CONTESTO SI APPENDE, NON SI RISCRIVE») finiva in `instructions`, cioè IN TESTA: il prefisso
   *   cambiava, e con lui la chiave della cache del piano e il riuso del servizio. Responses accetta i messaggi `developer` in qualunque
   *   punto dell'`input` (l'SDK li converte al loro posto, `@ai-sdk/openai` 4.0.61 `convert-to-openai-responses-input.ts:393-420`):
   *   in `instructions` vanno solo quelli INIZIALI, gli altri restano dove sono (`allowSystemInMessages`, AI SDK «ModelMessage»,
   *   ai-sdk.dev/v7/docs/reference/ai-sdk-core/model-message, letto il 15/10/2026: per rigiocare storie che contengono messaggi di
   *   sistema). ⛔ Solo su Responses: Anthropic rifiuta messaggi di sistema separati dalla conversazione, e lì resta com'era.
   */
  const primoNonDiSistema = nativeMessages.findIndex(m => m.role !== 'system');
  const iniziali = primoNonDiSistema < 0 ? nativeMessages.length : primoNonDiSistema;
  const sistemaAlSuoPosto = wireResponses && nativeMessages.slice(iniziali).some(m => m.role === 'system');
  // SDK common reasoning maps support/model differences in the pinned adapters.
  const common = {
    model: languageModel,
    ...(sistemaAlSuoPosto
      ? { messages: nativeMessages.slice(iniziali), instructions: nativeMessages.slice(0, iniziali), allowSystemInMessages: true }
      : { messages: nativeMessages.filter(m => m.role !== 'system'), instructions: nativeMessages.filter(m => m.role === 'system') }),
    ...(Object.keys(tools).length ? { tools } : {}),
    ...(body.tool_choice ? { toolChoice: typeof body.tool_choice === 'string' ? body.tool_choice : { type: 'tool', toolName: sulFilo(body.tool_choice.function.name) } } : {}),
    ...(body.temperature != null ? { temperature: body.temperature } : {}),
    ...(body.top_p != null ? { topP: body.top_p } : {}),
    ...(body.stop ? { stopSequences: Array.isArray(body.stop) ? body.stop : [body.stop] } : {}),
    ...(effort && !(wireAnthropic && provider !== 'anthropic') && !sforzoEsplicito ? { reasoning: effort } : {}), // P-J: opzioni esplicite per i terzi.
    /* P1 della ricognizione (21/10/2026): senza un limite chiesto, il ripiego fisso di 8.192 token troncava le risposte lunghe dei modelli
       che ne scrivono 64-128K (e il ragionamento adattivo di Claude si mangia lo stesso tetto). Sui fornitori di PRIMA parte il limite si
       lascia all'SDK o al servizio: l'SDK di Anthropic mette il massimo del modello (`@ai-sdk/anthropic` 4.0.49, `getModelCapabilities`:
       128K per Opus 5, Fable 5, Sonnet 5; 64K per i 4.5), come Hermes (`agent/anthropic_adapter.py:119-141`); e da Claude 4.5 un ingresso
       più `max_tokens` oltre la finestra è accettato (platform.claude.com/docs/en/build-with-claude/context-windows, letta il 21/10:
       si ferma con `model_context_window_exceeded`). Responses senza il campo usa il massimo del modello. ⛔ Gemini NO (revisione N1): senza
       il campo l'API usa un suo valore interno basso e tronca, quindi si manda il tetto pubblicato comune ai Gemini di testo, 65.535,
       come Hermes (`agent/gemini_native_adapter.py:40-42` e `:489-497`). Sui compatibili di terzi l'SDK non conosce l'id e scenderebbe a
       4.096: lì resta il ripiego di prima. */
    maxOutputTokens: body.max_completion_tokens ?? body.max_tokens ?? (provider === 'gemini' ? 65_535 : provider === 'anthropic' || wireResponses ? undefined : 8192),
    providerOptions, maxRetries: 0, stopWhen: stepCountIs(1), abortSignal: signal,
    // The caller owns retries, stop, tools and traces. No telemetry or automatic downloads.
    experimental_download: async urls => { if (urls.length) throw new Error('Implicit image download is not allowed.'); return []; },
  };
  if (!body.stream) {
    let usageDelloStep; // P-J — evento nominato, senza dipendere dalla posizione negli array SDK.
    let result;
    try { result = await generateText({ ...common, onStepFinish: step => { usageDelloStep = step.usage; } }); }
    catch (errore) {
      if (!segnoDelRifiuto.rifiuto) throw errore;
      return Response.json({ choices: [{ ...sceltaDiRifiuto(segnoDelRifiuto), message: { role: 'assistant', content: null } }] }); // A1 giro 2
    }
    // P-J — l'aggregato perde raw anche con un solo step; lo step mantiene la misura originale.
    const usage = wireAnthropic && provider !== 'anthropic' ? usageDelloStep : result.usage;
    /* la finestra piena senza streaming esce come il rifiuto HTTP dei compatibili: l'instradamento la classifica «contesto» */
    if (finestraPiena(result.finishReason, result.rawFinishReason)) {
      return Response.json({ error: { message: FRASE_FINESTRA_PIENA, code: 'context_length_exceeded', type: 'invalid_request_error' } }, { status: 400 });
    }
    return Response.json({ choices: [{ index: 0, message: responseMessage(result.response, provider, model, result.finishReason, alias.indietro, result.rawFinishReason), finish_reason: fineDelKernel(result.finishReason), ...dettagliDelRifiuto(result.rawFinishReason, result.providerMetadata) }], usage: canonicalUsage(usage, provider) });
  }
  const abort = new AbortController();
  const combinedSignal = signal ? AbortSignal.any([signal, abort.signal]) : abort.signal;
  const result = streamText({ ...common, abortSignal: combinedSignal, onError: () => {} });
  const encoder = new TextEncoder();
  /*
   * F-H-002 (stress test della CLI 0.5.3, curato il 12/10/2026) — PRIMA DI RISPONDERE SI LEGGE IL PRIMO EVENTO. Misurato: un 429 o un
   * 400 del fornitore (OpenAI Responses, Anthropic) diventava una risposta 200 col flusso che poi falliva, e chi chiama non vedeva né
   * lo stato né `Retry-After` (un 400 finiva fra gli «esiti incerti»). Il filo compatibile OpenAI dà lo stato vero; ora anche questo:
   * se il primo evento è un errore HTTP del fornitore (`APICallError`, con `statusCode`), la risposta porta QUELLO stato, le sue
   * intestazioni e il suo corpo. Gli eventi di apertura (`start`, `start-step`) non dicono niente: si saltano (il flusso li ignorerebbe comunque).
   */
  const grezzo = result.fullStream[Symbol.asyncIterator]();
  const letti = [];
  let primo = await grezzo.next();
  while (!primo.done && (primo.value?.type === 'start' || primo.value?.type === 'start-step')) primo = await grezzo.next();
  const erroreIniziale = !primo.done && primo.value?.type === 'error' ? primo.value.error : null;
  if (erroreIniziale && Number.isInteger(erroreIniziale.statusCode) && erroreIniziale.statusCode >= 400) {
    abort.abort();
    await grezzo.return?.();
    const intestazioni = new Headers(erroreIniziale.responseHeaders ?? {});
    intestazioni.delete('content-length'); intestazioni.delete('content-encoding'); intestazioni.delete('transfer-encoding');
    if (!intestazioni.has('content-type')) intestazioni.set('content-type', 'application/json');
    const corpo = typeof erroreIniziale.responseBody === 'string' && erroreIniziale.responseBody ? erroreIniziale.responseBody
      : JSON.stringify({ error: { message: String(erroreIniziale.message ?? 'Provider error.') } });
    return new Response(corpo, { status: erroreIniziale.statusCode, headers: intestazioni });
  }
  letti.push(primo);
  const iterator = { next: () => (letti.length ? Promise.resolve(letti.shift()) : grezzo.next()), return: (...a) => grezzo.return?.(...a) };
  const callIndices = new Map();
  const conArgomenti = new Set(); // F-Y-001: gli id che hanno già ricevuto almeno un pezzo di argomenti
  let completed = false;
  let usageDelloStep; // P-J — conserva raw senza consumare due volte il flusso SDK.
  let metadatiDelloStep; // A1 cyber: la categoria del rifiuto sta nei metadati del passo
  const stream = new ReadableStream({
    async pull(controller) {
      const emit = (delta, extra = {}, finishReason, sceltaExtra = {}) => controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta, ...(finishReason ? { finish_reason: fineDelKernel(finishReason), ...sceltaExtra } : {}) }], ...extra })}\n\n`));
      try {
        while (!completed) {
          const { value: part, done } = await iterator.next();
          if (done) throw new Error('Provider stream interrupted before completion.');
          if (part.type === 'error') throw part.error;
          if (part.type === 'abort') throw new Error('Response cancelled.');
          if (part.type === 'text-delta') { emit({ content: part.text }); return; }
          if (part.type === 'reasoning-delta') { emit({ reasoning_content: part.text }); return; }
          if (part.type === 'tool-input-start') {
            callIndices.set(part.id, callIndices.size);
            emit({ tool_calls: [{ index: callIndices.get(part.id), id: part.id, type: 'function', function: { name: alias.indietro.get(part.toolName) ?? part.toolName, arguments: '' } }] }); return;
          }
          if (part.type === 'tool-input-delta') {
            if (typeof part.delta === 'string' && part.delta !== '') conArgomenti.add(part.id);
            emit({ tool_calls: [{ index: callIndices.get(part.id), function: { arguments: part.delta } }] }); return;
          }
          /*
           * ⛔ K2 (S2, stress test della CLI 0.6.7, 16/10/2026) — UNA CHIAMATA NON VALIDA NON È UNA CONNESSIONE CADUTA. Qui prima si
           *   LANCIAVA il `tool-call` con `invalid: true` (attrezzo che non esiste, o argomenti che non sono JSON): il kernel lo leggeva
           *   come flusso interrotto («The connection to the provider dropped…») e il giro finiva, mentre sui fili compatibili la stessa
           *   chiamata arriva al dispatch, che la rifiuta col perché («X is not available in this session.», o gli argomenti incompleti)
           *   e il modello si corregge. `ai` 7.0.93 (`dist/index.js:4169-4185`, `parseToolCall`) mette in `input` l'oggetto se il JSON
           *   è valido e il testo grezzo se no ⇒ la chiamata prosegue nel ramo qui sotto come una chiamata chiusa qualsiasi. È quello
           *   che fa opencode (`session/llm.ts:296-312`, clone 2026-09-24): nessun lancio, l'errore torna al modello come esito.
           */
          /*
           * ⛔ CLI 0.6.6, F-Y-001 (bugfixer, 15/10/2026) — GLI ARGOMENTI CHE ARRIVANO SOLO A CHIAMATA CHIUSA. Sul filo Responses
           *   `@ai-sdk/openai` (4.0.61, `dist/index.js:8600-8612` e `:8104-8125`) emette `tool-input-delta` solo per gli eventi
           *   `response.function_call_arguments.delta`; un servizio che porta gli argomenti SOLO in `response.output_item.done` dà
           *   `tool-input-start` e poi il `tool-call` con l'`input` intero. Prima quel `tool-call` si ignorava, e al kernel arrivava
           *   `arguments: ''`, cioè `{}`: `chatgpt_account {"action":"status"}` rispondeva «needs action» (prova F-Y-001 in
           *   `tests/indagine-cli-066.test.mjs`). Codex legge la voce CHIUSA (`codex-rs/codex-api/src/sse/responses.rs:358`, `:498`).
           * ⇒ Se per quell'id non è passato nessun pezzo di argomenti, l'input intero diventa l'UNICO pezzo; se ne sono passati, niente
           *   (mai due volte gli stessi argomenti). Una chiamata senza `tool-input-start` riceve prima la sua apertura.
           */
          if (part.type === 'tool-call' && typeof part.toolCallId === 'string' && !conArgomenti.has(part.toolCallId)) {
            const intero = typeof part.input === 'string' ? part.input : part.input === undefined ? '' : JSON.stringify(part.input);
            if (!callIndices.has(part.toolCallId)) {
              callIndices.set(part.toolCallId, callIndices.size);
              emit({ tool_calls: [{ index: callIndices.get(part.toolCallId), id: part.toolCallId, type: 'function', function: { name: alias.indietro.get(part.toolName) ?? part.toolName, arguments: '' } }] });
            }
            conArgomenti.add(part.toolCallId);
            if (intero !== '') { emit({ tool_calls: [{ index: callIndices.get(part.toolCallId), function: { arguments: intero } }] }); return; }
          }
          if (part.type === 'finish-step') { usageDelloStep = part.usage; metadatiDelloStep = part.providerMetadata; } // P-J
          if (part.type === 'finish') {
            /* in streaming la finestra piena resta un errore (mai un `length`), con il marcatore nel messaggio */
            const message = responseMessage(await result.response, provider, model, part.finishReason, alias.indietro, part.rawFinishReason ?? null);
            // P-J — una sola chiamata/step: gli aggregati scartano raw, finish-step lo conserva.
            const usage = wireAnthropic && provider !== 'anthropic' ? usageDelloStep : part.totalUsage;
            emit(message.talos_provider_state ? { talos_provider_state: message.talos_provider_state } : {}, { usage: canonicalUsage(usage, provider) }, part.finishReason, dettagliDelRifiuto(part.rawFinishReason, part.providerMetadata ?? metadatiDelloStep));
            controller.enqueue(encoder.encode('data: [DONE]\n\n')); completed = true; controller.close(); return;
          }
        }
      } catch (error) {
        completed = true; abort.abort();
        /* A1 giro 2: dopo un rifiuto visto sul filo, la rottura non cambia la fine: resta il rifiuto (mai un reinvio) */
        if (segnoDelRifiuto.rifiuto) {
          try { controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ ...sceltaDiRifiuto(segnoDelRifiuto), delta: {} }] })}\n\ndata: [DONE]\n\n`)); controller.close(); return; }
          catch { /* già chiuso: resta l'errore */ }
        }
        controller.error(error);
      }
    },
    async cancel() { completed = true; abort.abort(); await iterator.return?.(); },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
}

// P-J — opzioni dei nuovi profili nel medesimo SDK; nessuna traduzione HTTP proprietaria.
/*
 * ⭐ 08/10/2026 (owner: «impossibile che su Anthropic 5.x non si possa aggiustare il ragionamento») — Anthropic nativo, ragionamento adattivo.
 *
 * Due cose che l'SDK da solo non fa per noi, entrambe provate dal vivo sulla chiave dell'owner:
 *  1. IL LIVELLO. Il `reasoning` comune dell'SDK (4.0.49, anthropic-language-model.ts:2990-3026) non conosce «max» e manda «xhigh» come «max» sui
 *     modelli che non la dichiarano: una persona che sceglie «max» avrebbe ricevuto il default. Qui il livello va per nome, nei cinque che Anthropic
 *     dichiara (`output_config.effort`), insieme a `thinking:{type:"adaptive", display:"summarized"}` (i modelli nuovi altrimenti restituiscono blocchi
 *     di pensiero VUOTI: OpenCode transform.ts:902-906).
 *  2. IL PREFISSO. Dal Fable 5.1 ogni blocco di pensiero firmato vale solo finché `system`, `tools` e i messaggi prima di lui restano uguali; per gli
 *     account creati dal 31/08/2026 un prefisso cambiato è un 400 su ogni richiesta successiva (la sessione resta incastrata). TALOS ricostruisce il
 *     prefisso tra un turno e l'altro (ripresa, compattazione, strumenti diversi): si chiede ad Anthropic di SCARTARE il blocco invalido invece di
 *     rifiutare (`thinking.block_binding.prefix_mismatch_behavior:"drop_block"`, header beta aggiunto dall'SDK). Stessa scelta di OpenCode
 *     (transform.ts:690-739, stesso motivo: «re-renders parts of that prefix between turns»). Vale per i modelli 5.1+ (misurato, binding-scope).
 *     Senza pensiero richiesto ma con blocchi firmati già in storia, si manda il solo `block_binding` (forma «recovery» dell'SDK).
 * I modelli a budget (prima del 4.6) restano sul percorso dell'SDK, come prima.
 */
const LIVELLI_ANTHROPIC = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
function versioneAnthropic(modello) {
  const v = /claude-(?:([a-z]+)-)?(\d+)(?:[.-](\d{1,2}))?(?:-([a-z]+))?(?:[.@-]|$)/iu.exec(String(modello ?? ''));
  return v ? { linea: (v[1] ?? v[4] ?? '').toLowerCase(), maggiore: Number(v[2]), minore: Number(v[3] ?? 0) } : null;
}
/** Ragionamento adattivo (e livello nominato): dal 4.6 in poi, e un id senza versione leggibile si tratta da moderno. */
export function anthropicPensaAdattivo(modello) {
  const v = versioneAnthropic(modello);
  return !v || v.maggiore > 4 || (v.maggiore === 4 && v.minore >= 6);
}
/** «xhigh» esiste dal 4.7 (Opus 4.7+, Sonnet 5, Fable 5): Opus/Sonnet 4.6 rispondono 400 «does not support effort level 'xhigh'» (misurato 08/10/2026). Id senza versione = moderno. */
export function anthropicAccettaXhigh(modello) {
  const v = versioneAnthropic(modello);
  return !v || v.maggiore > 4 || (v.maggiore === 4 && v.minore >= 7);
}
/** I blocchi di pensiero si legano al prefisso dal 5.1 (Mythos 5.1 no: non fa il controllo di prefisso — OpenCode transform.ts:690-701). */
export function anthropicLegaIlPensiero(modello) {
  const v = versioneAnthropic(modello);
  if (!v) return false;
  if (v.maggiore === 5 && v.minore === 1 && v.linea === 'mythos') return false;
  return v.maggiore > 5 || (v.maggiore === 5 && v.minore >= 1);
}
function opzioniAnthropicNative(provider, model, body) {
  if (!anthropicPensaAdattivo(model)) return {};
  const richiesto = body.reasoning_effort ?? body.reasoning?.effort;
  if (richiesto === 'none' || body.reasoning?.enabled === false) return {}; // lo spegnimento resta all'SDK
  const livello = LIVELLI_ANTHROPIC.includes(richiesto) ? richiesto : null;
  /* Un livello che il modello non ha non è un errore per la persona: «xhigh» su un 4.6 va come «max» (come faceva l'SDK prima, e come fanno Hermes, Pi e OpenCode).
     ⛔ Non è un clamp verso l'alto: nel kernel «xhigh» e «max» sono lo STESSO livello con due grafie (`aliasGrafiaRagionamento`, alias canonico: la vecchia etichetta
     «Massimo» del desktop mandava «xhigh»). Decisione dell'owner l'08/10/2026: una scelta salvata come «Massimo» «resta a Max». Il catalogo vivo dice già alla
     persona quali livelli ha il modello. */
  const effort = livello === 'xhigh' && !anthropicAccettaXhigh(model) ? 'max' : livello;
  if (richiesto && !effort) return {};                                       // un livello che Anthropic non conosce non si inventa
  const pensa = Boolean(effort) || body.reasoning?.enabled === true;
  const lega = anthropicLegaIlPensiero(model);
  const haBlocchi = (body.messages ?? []).some((m) => m?.role === 'assistant' && m.talos_provider_state?.provider === provider && m.talos_provider_state?.model === model
    && Array.isArray(m.talos_provider_state?.content) && m.talos_provider_state.content.some((p) => p?.type === 'reasoning'));
  if (!pensa && !(lega && haBlocchi)) return {};
  const blockBinding = lega ? { prefixMismatchBehavior: 'drop_block' } : null;
  const thinking = pensa ? { type: 'adaptive', display: 'summarized', ...(blockBinding ? { blockBinding } : {}) } : { blockBinding };
  return { anthropic: { thinking, ...(effort ? { effort } : {}) } };
}

function opzioniAnthropicTerzi(provider, model, body) {
  const record = fornitore(provider);
  if (provider === 'anthropic' || record?.wire !== 'anthropic-messages') return {};
  const effort = body.reasoning_effort ?? body.reasoning?.effort;
  const rifiuta = motivo => { throw Object.assign(new Error(`${record.etichetta}: ${motivo}`), { code: 'PROVIDER_REASONING_UNSUPPORTED' }); };
  if (provider === 'zai-anthropic') {
    /* ⛔ 05/10/2026, BUG-18 gen.2 — riconciliazione con la fonte datata
       docs.z.ai/devpack/latest-model (riletta 05/10/2026, HTTP 200): sulla porta Anthropic
       «reasoning_effort» minimal/light/low → effort «low», medium/high → «high»,
       xhigh/max/ultra → «max», e «Disabling the thinking configuration is converted to `low`
       and does not switch to another model». Dunque: «low» È documentato (il vecchio rifiuto
       del 12/09, nato quando il registro diceva ['high','max'], cede al dato); lo spegnimento
       si traduce nel floor «low» della porta, non si rifiuta; «medium» NON passa perché la
       conversione della porta la porterebbe a «high» — mai più caro del chiesto (regola 24/09). */
    const livelli = record.ragionamento.livelli;
    if (body.reasoning?.enabled === false) {
      return { anthropic: { thinking: { type: 'adaptive' }, effort: 'low' } };
    }
    if (effort && !livelli.includes(effort)) {
      rifiuta(`the level "${effort}" is not documented on this port (documented: ${livelli.join(', ')} — docs.z.ai/devpack/latest-model, 05/10/2026).`);
    }
    return effort || body.reasoning?.enabled === true ? { anthropic: { thinking: { type: 'adaptive' }, ...(effort ? { effort } : {}) } } : {};
  }
  if (provider === 'minimax-anthropic') {
    if (body.stop) rifiuta('stop sequences are not supported on this route.');
    /* P1 della ricognizione (21/10/2026): MiniMax-M3.1-Flash ragiona SEMPRE e accetta `output_config.effort` low|medium|high|xhigh|max,
       di serie max; «disabled» e «none» danno 400 (platform.minimax.io/docs/api-reference/text-anthropic-api, letta il 21/10). Prima
       ogni livello era rifiutato con un errore. Come sulla porta Anthropic di Z.AI: il livello va in `effort` (l'SDK lo scrive in
       `output_config.effort`), prima il più debole (BUG-18), e «Spento» scende al minimo «low» invece del 400 — mai più caro del chiesto. */
    if (model.toLowerCase() === 'minimax-m3.1-flash') {
      const livelli = ['low', 'medium', 'high', 'xhigh', 'max'];
      const spento = body.reasoning?.enabled === false || effort === 'none';
      const scelto = spento ? 'low' : typeof effort === 'string' ? livelloRagionamentoPiuVicino(effort, livelli) : null;
      return { anthropic: { thinking: { type: 'adaptive' }, ...(scelto ? { effort: scelto } : {}) } };
    }
    if (effort) rifiuta('reasoning effort levels are not documented on this route.');
    if (typeof body.reasoning?.enabled === 'boolean') {
      if (model !== 'MiniMax-M3') rifiuta('this model does not declare reasoning control.');
      return { anthropic: { thinking: { type: body.reasoning.enabled ? 'adaptive' : 'disabled' } } };
    }
  }
  return {};
}
// P-J — FINE opzioni dei profili.
