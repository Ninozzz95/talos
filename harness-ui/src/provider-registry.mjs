/**
 * provider-registry.mjs — UN record per fornitore, e tutto il resto si deriva da qui.
 *
 * ## Perché esiste
 *
 * Inventario del 12/09/2026 (`.claude/INVENTARIO-PROVIDER-2026-09-12.md`, §3b): non c'era un
 * record di fornitore. C'era lo stesso insieme di sette nomi **riscritto tredici volte**, in
 * tredici forme diverse — array, oggetti congelati, una stringa dentro una regex, due regex di
 * rotta HTTP duplicate, un `<select>` di `<option>` scritte a mano — e **nessun test** teneva
 * insieme le tredici. Due bugie erano già lì, visibili a chiunque aprisse due file invece di uno:
 *
 *  1. `lmstudio` era **scoperto, sondato, caricabile e scaricabile** in
 *     `openai-compatible-runtime.mjs`, con capacità OSSERVATE che Ollama non dà — e non era in
 *     `FONTI_MODELLO`: non si poteva scegliere in chat. Il lavoro era fatto al 90% e non arrivava
 *     all'utente.
 *  2. `deepseek` dichiarava `execution: 'in preparazione'` nel portachiavi mentre
 *     `model-destination.mjs` lo instradava **da sempre**. Due elenchi, due verità.
 *
 * ⛔ È la stessa forma della lezione del 02/09 (`viewport-desktop-non-solo-tablet`: «c'erano NOVE
 *    copie sparse, due le ha trovate il test»). La cura è identica: la verità sta in UN posto, e
 *    un **cancello di parità** (`tests/provider-registry-parita.test.mjs`) fallisce se un elenco
 *    derivato diverge. Senza quel cancello la grammatica unica ridiventa tredici elenchi al primo
 *    fornitore aggiunto di fretta — è esattamente ciò che Hermes dichiara di aver già vissuto
 *    (`hermes_cli/provider_catalog.py:35`: «ogni provider aggiunto dopo che quelle liste sono
 *    state scritte spariva in silenzio dalla GUI»).
 *
 * ## La forma, e da dove viene
 *
 * Lo schema è quello proposto nel §6a dell'inventario, che a sua volta ricalca il `ProviderProfile`
 * di Hermes v0.21 (`providers/base.py:38-100`, letto nel codice clonato a commit fissato). Le
 * differenze sono deliberate e dette:
 *
 *  · **niente hook eseguibili** — qui è dato, non codice: un record che porta funzioni torna a
 *    essere codice sparso con un altro nome. Le uniche funzioni ammesse sono `conta` della sonda
 *    (una proiezione pura sul corpo della risposta) e i lettori della cache, che sono PERCORSI
 *    dichiarati, non logica;
 *  · **tre stati per le capacità**, mai un booleano solo: `osservato` (l'abbiamo misurato),
 *    `dichiarato` (lo dice la documentazione del fornitore), `ignoto`. È la lezione
 *    «`ok:false` su un elenco vero fa INVENTARE — gli stati sono TRE»;
 *  · **come si legge la cache** è una colonna del record, non un `??` sparso: vedi `usage-cache.mjs`.
 *
 * ## Ricerca fatta PRIMA di scrivere (12/09/2026)
 *
 *  · DeepSeek — `https://api-docs.deepseek.com/api/create-chat-completion`: «prompt_tokens … It
 *    equals prompt_cache_hit_tokens + prompt_cache_miss_tokens», e `prompt_tokens_details.cached_tokens`
 *    ESISTE nella stessa risposta. ⇒ la forma DeepSeek è **alternativa**, non additiva: sommarla ai
 *    `prompt_tokens` conterebbe due volte.
 *  · DeepSeek — `https://api-docs.deepseek.com/guides/kv_cache`: definizione dei due campi.
 *  · Kimi/Moonshot — `https://platform.kimi.ai/docs/api/chat`: `cached_tokens` — «Number of tokens
 *    served from cache» — al PRIMO livello di `usage`, non dentro `prompt_tokens_details`.
 *  · OpenRouter — `https://openrouter.ai/docs/features/prompt-caching`: `usage.prompt_tokens_details.
 *    cached_tokens` e `cache_write_tokens`; **`cache_discount` sta al livello del corpo della
 *    risposta** ed è un risparmio in DENARO, non un conteggio di token («Some providers, like
 *    Anthropic, will have a negative discount on cache writes»).
 *  · LM Studio — `https://lmstudio.ai/docs/app/api/endpoints/openai`: `/v1/models`, `/v1/responses`,
 *    `/v1/chat/completions`, `/v1/embeddings`, `/v1/completions` su `http://localhost:1234/v1`,
 *    nessuna chiave richiesta negli esempi.
 *  · LM Studio — `https://lmstudio.ai/docs/app/api/endpoints/rest`: l'API nativa `/api/v1/models`,
 *    `/api/v1/models/load`, `/api/v1/models/unload` (v0.4.0), con «authentication configuration
 *    with API tokens» ⇒ la chiave esiste ma è **facoltativa**.
 *
 * ⛔ Nessuna chiamata vera a un fornitore è stata fatta per scrivere questo file: sono documenti.
 */

/** I trasporti che sappiamo parlare. ⛔ Un `wire` fuori da qui è un errore, non un ripiego. */
export const WIRE = Object.freeze([
  'openai-chat',          // POST {base}{percorso} con Bearer, corpo OpenAI chat/completions
  'openai-responses',     // POST {base}/responses — oggi via SDK fissato nel lock
  'anthropic-messages',   // POST {base}/messages — oggi via SDK fissato nel lock
  'gemini',               // :generateContent — oggi via SDK fissato nel lock
  'locale',               // il supervisore llama-server: la chiave vive solo lì dentro
  // P-L · protocollo v1 su processo stdio; ponte OpenAI nel confine Fetch.
  'acp',
  // P-L · fine wire.
]);

/** Gli schemi di autenticazione riconosciuti. */
export const AUTH = Object.freeze(['bearer', 'header', 'query', 'oauth-pkce', 'keyless', 'effimera']);

/** I tre stati di una capacità. ⛔ Mai un booleano: «non dichiarato» non è «no». */
export const STATI_CAPACITA = Object.freeze(['osservato', 'dichiarato', 'ignoto']);

import { FORNITORE_TENCENT } from './fornitori/tencent.mjs';
import { ProviderRegistryError } from './fornitori/errore-registro.mjs';
const congela = (valore) => Object.freeze(valore);

/**
 * ⛔ IL REGISTRO. Una riga per fornitore, e nient'altro al mondo che nomini un fornitore.
 *
 * L'ordine di dichiarazione è quello con cui i derivati si presentano: cambiarlo cambia l'ordine
 * nel pannello Provider e nel prefisso ammesso dalla regex del modello, quindi si cambia apposta.
 *
 * ⛔⛔ K4a (03/10/2026, owner: «ogni singola parola nella app deve essere sia in inglese che in italiano») — i testi liberi del
 *   registro (`descrizione`, `cache.etichetta`, `motivoAusiliario`, `catalogo.riservaConfigurazione`, `prezzi.nota`) non arrivano a
 *   nessuno schermo (misurato: nessun componente li legge) e sono in INGLESE. La sola eccezione che la persona legge è `cloud.nota`
 *   (scheda Azure/Bedrock/Vertex): frase inglese + `notaChiave` (area `server` del dizionario dell'interfaccia).
 *   ⛔ Quattro `etichetta` portano ancora una parola italiana («Agente esterno», «Z.AI (porta Anthropic)», «MiniMax (porta
 *   Anthropic)», «Motore locale (llama.cpp)») e restano com'erano: altre frasi del server le citano (`PJ-17`: «Risposta di Z.AI
 *   (porta Anthropic) incompleta») e il selettore dei modelli le confronta (`PAR-05`). Hanno `etichettaChiave`: l'interfaccia
 *   dice il nome nelle due lingue (`nomeDelFornitore`, `components/testo-server.js`) e la sonda lo manda come `providerChiave`.
 *   Gli `esecuzione` ('collegato', 'runtime locale'…) sono valori che il Doctor mostra: li traduce l'interfaccia per valore.
 */
export const REGISTRO_FORNITORI = congela({
  // P-L · fonte e data: https://agentclientprotocol.com/protocol/v1/initialization, 12/09/2026.
  esterno: congela({
    id: 'esterno', etichetta: 'Agente esterno', etichettaChiave: 'server.provider.label.externalAgent', descrizione: 'An agent installed on this computer.',
    modelliDiRiserva: null, modelloAusiliario: null, modelsDevId: null, paginaChiavi: null,
    wire: 'acp', baseUrl: null, indirizzoModificabile: false, envIndirizzo: congela([]),
    auth: congela({ tipo: 'keyless', header: null, nomeVariabile: congela([]) }),
    chiaveObbligatoria: false, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: null }),
    streaming: 'dichiarato', toolCalling: 'ignoto',
    cache: congela({ marcatore: null, letturaUsage: congela([]), scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null }),
    catalogo: congela({ fonte: 'processo-esterno', forma: null, percorso: null, inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 180, tempoMassimoModificabile: false }),
    sonda: congela({ attiva: false, auth: 'nessuna', percorso: null, urlAssoluto: null, conta: () => null }),
    runtime: congela({ variabile: 'TALOS_AGENTE_ESTERNO', protocolVersion: 1,
      campi: congela(['comando', 'argomenti', 'cwd', 'variabiliAmbiente', 'timeoutMs']) }),
    destinazioneChat: true, telefono: false, credenziale: false, esecuzione: 'da configurare sul computer',
  }),
  // P-L · fine record.
  // ── OpenAI — wire Responses, non chat/completions ──────────────────────────────────────────
  openai: congela({
    id: 'openai',
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      /* S6 della 0.2.4 (18/11/2026): gpt-5-mini si spegne l'11/12/2026 (developers.openai.com/api/docs/deprecations). Al suo posto
         GPT-6 Luna, più economico su ogni voce (models.dev api.json del 18/11: 0,10/0,50 contro 0,25/2,00 USD per milione, cache 0,01 contro
         0,025). Giudice v2229 (19/11/2026): anche gpt-5-nano si spegne l'11/12 e OpenAI indica GPT-6 Luna come suo sostituto (stessa pagina,
         letta il 19/11); Luna c'era già, quindi resta UNA voce sola. Costa di più di nano (0,10/0,50 contro 0,05/0,40; 0,20/0,75 oltre
         272.000 token di contesto): il CHANGELOG lo dice. */
      congela({ id: 'gpt-6-luna', nome: 'GPT-6 Luna', toolCalling: true,
        fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
    ]),
    // 19/11/2026 (giudice v2229) — Luna al posto di nano, che si spegne l'11/12/2026: 0,10/0,50 USD per milione (models.dev api.json del 18/11).
    modelloAusiliario: 'gpt-6-luna',
    modelsDevId: 'openai',
    etichetta: 'OpenAI',
    descrizione: 'Direct OpenAI API, on the Responses wire.',
    paginaChiavi: 'https://platform.openai.com/api-keys',
    wire: 'openai-responses',
    baseUrl: 'https://api.openai.com/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['OPENAI_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/responses', modelli: '/models' }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({
      marcatore: null,               // automatica lato fornitore
      letturaUsage: congela(['input_tokens_details.cached_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['input_tokens_details.cache_write_tokens', 'input_tokens_details.cache_creation_tokens']),
      inclusiNelTotale: true,
      scontoDichiarato: null,
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null, conta: (c) => c?.data?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  /*
   * ── ChatGPT (piano) — «Continue with ChatGPT» (D9, owner 10-11/10/2026) ─────────────────────────────
   * Lo stesso trasporto di OpenAI (`POST /v1/responses` con Bearer), ma chi paga è il PIANO ChatGPT della persona e non una
   * chiave: per questo è una riga a sé. A schermo vive DENTRO la scheda «OpenAI» (owner 11/10: «ChatGPT è OpenAI… un'unica
   * modale, come OAuth e chiave di OpenRouter»); qui restano due righe perché modelli, opzioni ammesse ed errori sono diversi e
   * la strada di pagamento non si cambia mai da soli.
   * Fonti rilette l'11/10/2026: developers.openai.com/siwc/token-sharing-open-source/{sign-in,models-and-inference,
   * preview-limitations,errors-and-recovery}. Provato dal vivo lo stesso giorno (PIANO-OAUTH-CHATGPT-2026-10-11.md §10).
   * L'elenco dei modelli è quello di `GET /v1/models` dell'account (`visibility == "list"`), riletto al cambio di account.
   * ⛔ Nessuna chiave nel portachiavi delle chiavi: i token stanno in `chatgpt-custodia.mjs`.
   */
  chatgpt: congela({
    id: 'chatgpt',
    /* Nessun modello di riserva: quali modelli ci sono lo dice l'account (`GET /v1/models`), come una distribuzione cloud la
       dice il collegamento dell'owner. Un elenco scritto a mano mostrerebbe modelli che quel piano può non avere. */
    modelliDiRiserva: null,
    // Nessun modello ausiliario: titoli e riassunti non devono consumare il piano della persona senza che lo veda.
    modelloAusiliario: null, modelsDevId: null,
    etichetta: 'ChatGPT plan', etichettaChiave: 'server.provider.label.chatgptPlan',
    descrizione: 'OpenAI models paid by the ChatGPT plan of the signed-in person.',
    paginaChiavi: null,
    wire: 'openai-responses',
    baseUrl: 'https://api.openai.com/v1',
    indirizzoModificabile: false,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'oauth-pkce', header: 'Authorization', nomeVariabile: congela([]) }),
    chiaveObbligatoria: false,
    formaIdModello: 'nome',
    oauth: congela({ flusso: 'chatgpt-piano', consumi: 'https://chatgpt.com/settings/usage' }),
    endpoint: congela({ chat: '/responses', modelli: '/models' }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({
      marcatore: null,
      letturaUsage: congela(['input_tokens_details.cached_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['input_tokens_details.cache_write_tokens', 'input_tokens_details.cache_creation_tokens']),
      inclusiNelTotale: true,
      scontoDichiarato: null,
    }),
    catalogo: congela({ fonte: 'account', forma: 'chatgpt-modelli', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: false }),
    destinazioneChat: true, telefono: true,
    credenziale: false,
    esecuzione: 'collegato',
  }),

  // ── DeepSeek — la cache che già paghiamo (vedi usage-cache.mjs) ─────────────────────────────
  deepseek: congela({
    id: 'deepseek',
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      // 12/09/2026 — https://api-docs.deepseek.com/quick_start/pricing/
      congela({ id: 'deepseek-flash', nome: 'DeepSeek V4.1 Flash', toolCalling: true,
        fonte: 'https://api-docs.deepseek.com/quick_start/pricing/', data: '2026-09-12' }),
      // 12/09/2026 — https://api-docs.deepseek.com/quick_start/pricing/
      congela({ id: 'deepseek-v4-pro', nome: 'DeepSeek V4 Pro', toolCalling: true,
        fonte: 'https://api-docs.deepseek.com/quick_start/pricing/', data: '2026-09-12' }),
    ]),
    // 12/09/2026 — Flash costa meno di Pro sia al picco sia fuori picco; fonte nella tabella ufficiale.
    modelloAusiliario: 'deepseek-flash',
    modelsDevId: 'deepseek',
    etichetta: 'DeepSeek',
    descrizione: 'Direct DeepSeek API, OpenAI wire.',
    paginaChiavi: 'https://platform.deepseek.com/api_keys',
    wire: 'openai-chat',
    /*
     * ⛔ Senza `/v1`, e la concatenazione aggiunge `/chat/completions`. È il valore che il
     *   portachiavi ha SEMPRE avuto: cambiarlo qui cambierebbe l'indirizzo di chi ha già salvato.
     *   ❓ NON verificato dal vivo quale delle due forme risponda (§7.7 dell'inventario): questo
     *   record non scioglie quel dubbio, lo lascia dov'era e lo dichiara.
     */
    baseUrl: 'https://api.deepseek.com',
    /* Decisione 330 (giro 3, punto 6c): l'assistant in coda DeepSeek lo prosegue solo con `prefix: true` sull'indirizzo /beta («Chat Prefix
       Completion (Beta)»), che qui non si usa: niente continuazione sul ragionamento, l'assistant in coda si toglie (`preparaRichiestaCompatibile`). */
    prefillInCoda: congela({ prosegue: false, fonte: 'https://api-docs.deepseek.com/guides/chat_prefix_completion', data: '2026-11-07' }),
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['DEEPSEEK_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null,               // automatica: nessun marcatore da mandare
      /*
       * ⛔ L'ORDINE È IL CONTRATTO. `prompt_tokens_details.cached_tokens` c'è ed è il nome
       *   canonico; `prompt_cache_hit_tokens` è la forma NATIVA di DeepSeek. Si legge il primo che
       *   risponde, MAI la somma: 🌐 «prompt_tokens … equals prompt_cache_hit_tokens +
       *   prompt_cache_miss_tokens» — sommarli conterebbe due volte lo stesso token.
       */
      letturaUsage: congela(['prompt_tokens_details.cached_tokens', 'prompt_cache_hit_tokens']),
      scritturaUsage: congela([]),
      inclusiNelTotale: true,
      scontoDichiarato: null,
    }),
    /*
     * ⛔ 21/10/2026, P0 della ricognizione dei parametri (owner: «ogni parametro definito dalla loro documentazione… previsto»): lo sforzo
     *   partiva nella forma di OpenRouter (`reasoning: { effort }`), che DeepSeek non documenta. Documentazione ufficiale, letta il
     *   21/10/2026: `api-docs.deepseek.com/api/create-chat-completion` — `thinking: { type: enabled | disabled }` (default enabled) e
     *   `reasoning_effort: none | low | high | max` (default high; `none` spegne il pensiero); `guides/thinking_mode` — con gli attrezzi il
     *   `reasoning_content` «must be fully passed back to the API in all subsequent requests», altrimenti 400. È la stessa forma di Z.AI
     *   (`ragionamento.formato: 'thinking'`), già tradotta da `preparaRichiestaCompatibile`. Concorrenti: Hermes
     *   `plugins/model-providers/deepseek/__init__.py:1-9` («sets thinking explicitly and maps effort onto reasoning_effort»), pi
     *   `compat-schema.ts` forma `deepseek` («thinking.type plus reasoning_effort»).
     * Modelli: `quick_start/pricing` (21/10/2026) — finestra 1M, uscita massima 384K; prezzi di PUNTA per milione (fuori punta la metà):
     *   il registro tiene il più alto, prudente.
     * `modelliIgnoti`: thinking e reasoning_effort sono parametri dell'API, non di un modello — la stessa pagina accetta ancora gli
     *   alias `deepseek-v4-flash` e `deepseek-v4-flash-vision-exp`, e il catalogo `/models` può portare id nuovi. Hermes li tratta a
     *   livello di fornitore (`deepseek/__init__.py:1-9`): un id fuori da `modelliNoti` non perde lo sforzo chiesto.
     */
    /* `rimandaRagionamento` (revisione D1, 21/10/2026): con gli attrezzi DeepSeek risponde 400 se un messaggio dell'assistente torna
       senza `reasoning_content` (guides/thinking_mode) — succede dopo un giro a pensiero «Spento», dopo un cambio di modello, o col
       messaggio sintetico d'errore del kernel. Ogni messaggio dell'assistente lo porta: il suo, o uno spazio. */
    ragionamento: congela({ formato: 'thinking', livelli: congela(['low', 'high', 'max']), rimandaRagionamento: true, livelloPredefinito: 'high',
      modelliIgnoti: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled', 'disabled']) }),
      fonte: 'https://api-docs.deepseek.com/api/create-chat-completion', data: '2026-10-21' }),
    modelliNoti: congela([
      congela({ id: 'deepseek-flash', nome: 'DeepSeek V4.1 Flash', contextLength: 1_000_000, contestoDichiarato: '1M', maxOutputTokens: 393_216,
        fonte: 'https://api-docs.deepseek.com/quick_start/pricing/', data: '2026-10-21',
        prezzi: congela({ ingresso: 0.3, cache: 0.006, uscita: 1.2 }),
        ragionamento: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled', 'disabled']) }) }),
      congela({ id: 'deepseek-v4-pro', nome: 'DeepSeek V4 Pro', contextLength: 1_000_000, contestoDichiarato: '1M', maxOutputTokens: 393_216,
        fonte: 'https://api-docs.deepseek.com/quick_start/pricing/', data: '2026-10-21',
        prezzi: congela({ ingresso: 1.32, cache: 0.044, uscita: 3.96 }),
        ragionamento: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled', 'disabled']) }) }),
    ]),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    /* 22/10/2026 (CLI): i prezzi delle righe hanno la loro fonte; anche il fornitore la dice, invece di «nessuna» (come Z.AI e MiniMax) */
    prezzi: congela({ fonte: 'https://api-docs.deepseek.com/quick_start/pricing/', data: '2026-10-21', valuta: 'USD', unita: 'million tokens' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null, conta: (c) => c?.data?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    /*
     * ⛔ 12/09 — ERA `in preparazione`, E IL ROUTER LO INSTRADAVA DA SEMPRE.
     *   Lo stato lo calcola il record, non una stringa scritta a mano in un secondo elenco: se è
     *   una `destinazioneChat` con un `wire` che sappiamo parlare, allora è collegato. La sonda
     *   dice se la CHIAVE funziona — che è un'altra domanda, e ha già il suo posto.
     */
    esecuzione: 'collegato',
  }),

  // P-I, 12/09/2026 — API internazionali dirette. Dossier e impronta models.dev nel rapporto P-I.
  kimi: congela({
    id: 'kimi', etichetta: 'Kimi',
    descrizione: 'Kimi models, direct international connection.',
    paginaChiavi: 'https://platform.moonshot.ai/console/api-keys',
    modelliDiRiserva: congela([
      congela({ id: 'kimi-k2.6', nome: 'Kimi K2.6', toolCalling: true,
        fonte: 'https://platform.kimi.ai/docs/guide/kimi-k2-6-quickstart', data: '2026-09-12' }),
      congela({ id: 'kimi-k2.7-code', nome: 'Kimi K2.7 Code', toolCalling: true,
        fonte: 'https://platform.kimi.ai/docs/api/models-overview', data: '2026-09-12' }),
    ]),
    modelloAusiliario: 'kimi-k2.6', modelsDevId: 'moonshotai',
    wire: 'openai-chat', baseUrl: 'https://api.moonshot.ai/v1',
    // giro 4 della 324: la continuazione documentata vuole `partial: true`, che TALOS non manda ⇒ l'assistant in coda si toglie, la scala di oggi
    prefillInCoda: congela({ prosegue: false, fonte: 'https://platform.kimi.ai/docs/api/partial.md', data: '2026-11-07' }),
    // Cina: https://api.moonshot.cn/v1; nessun secondo record o cambio implicito di regione.
    indirizzoModificabile: true, envIndirizzo: congela(['MOONSHOT_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['MOONSHOT_API_KEY', 'KIMI_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: 'prompt_cache_key' /* P1, platform.kimi.ai/docs/api/chat (21/10): «recommended for Coding Agents… a session or task ID» */, letturaUsage: congela(['cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared in the response; no count: not measured.',
      fonte: 'https://platform.kimi.ai/docs/api/chat', data: '2026-09-12' }),
    /* P1 della ricognizione (passata 2), platform.kimi.ai/docs/api/chat letta il 21/10/2026:
     *   - `max_tokens` «Deprecated, please refer to max_completion_tokens» ⇒ limiteUscita;
     *   - «always preserve the reasoning_content of each historical assistant message» ⇒ rimandaRagionamento (come Hermes per Kimi
     *     a pensiero acceso, `reasoning_params.py:157` `_needs_kimi_tool_reasoning`: senza, un tool_call rimandato dà 400);
     *   - `kimi-k3` «always reasons», `reasoning_effort` low|high|max (di serie max), nessun campo `thinking` nello schema ⇒ attivo: null
     *     e i livelli; Moonshot rifiuta thinking e reasoning_effort insieme (Hermes `kimi-coding/__init__.py:52-56`). */
    richiestaCompatibile: congela({ limiteUscita: 'max_completion_tokens', ragionamento: 'thinking', rimandaRagionamento: true,
      modelli: congela({
        'kimi-k2.6': congela({ livelliRagionamento: congela([]), temperaturaServer: true, sceltaObbligata: false, sceltaForzataConThinking: false,
          thinking: congela({ attivo: 'enabled', disattivabile: true, predefinito: true }) }),
        'kimi-k2.7-code': congela({ livelliRagionamento: congela([]), temperaturaServer: true, sceltaObbligata: false, sceltaForzataConThinking: false,
          thinking: congela({ attivo: 'enabled', disattivabile: false, predefinito: true, conserva: 'all' }) }),
        'kimi-k3': congela({ livelliRagionamento: congela(['low', 'high', 'max']), temperaturaServer: true, sceltaObbligata: true, sceltaForzataConThinking: true,
          thinking: congela({ attivo: null, disattivabile: false, predefinito: true }) }),
      }), fonte: 'https://platform.kimi.ai/docs/api/chat', data: '2026-10-21' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: c => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true, credenziale: true, esecuzione: 'collegato',
  }),

  minimax: congela({
    id: 'minimax', etichetta: 'MiniMax',
    descrizione: 'MiniMax models, direct international connection.',
    paginaChiavi: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    modelliDiRiserva: congela([
      congela({ id: 'MiniMax-M3', nome: 'MiniMax M3', toolCalling: true,
        fonte: 'https://platform.minimax.io/docs/api-reference/text-openai-api', data: '2026-09-12' }),
      /* S6 della 0.2.4 (18/11/2026): MiniMax-M2.5 è «deprecated» su models.dev. M3.1 Flash costa la metà su ogni voce (api.json del 18/11:
         0,15/0,60 contro 0,30/1,20 USD per milione, cache 0,015 contro 0,03), ha gli attrezzi ed è il più economico vivo. */
      congela({ id: 'MiniMax-M3.1-Flash', nome: 'MiniMax M3.1 Flash', toolCalling: true,
        fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
    ]),
    modelloAusiliario: 'MiniMax-M3.1-Flash', modelsDevId: 'minimax',
    // Anthropic raccomandato upstream; OpenAI è un percorso ufficialmente supportato.
    wire: 'openai-chat', baseUrl: 'https://api.minimax.io/v1',
    indirizzoModificabile: true, envIndirizzo: congela(['MINIMAX_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['MINIMAX_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared in the response; no count: not measured.',
      fonte: 'https://platform.minimax.io/docs/api-reference/text-prompt-caching', data: '2026-09-12' }),
    /* P1 della ricognizione (passata 2), platform.minimax.io/docs/api-reference/text-openai-api letta il 21/10/2026:
     *   - MiniMax-M3.1-Flash: «disabled» = 400 (non si spegne), `reasoning_effort` low|medium|high|xhigh|max (di serie max), «none» = 400;
     *   - `reasoning_split: true` porta il ragionamento in `reasoning_content`, con false resta in `content` fra `<think>` (M3.1-Flash non
     *     accetta false): parametro fisso, come Hermes `plugins/model-providers/minimax/__init__.py:27-36` (`reasoning_split: True` sempre);
     *   - `max_tokens` «Legacy», il ragionamento ci conta dentro ⇒ `max_completion_tokens`;
     *   - temperature e top_p «Not supported yet» (M3 e M3.1-Flash: sempre 1 e 0,95). */
    richiestaCompatibile: congela({ limiteUscita: 'max_completion_tokens', ragionamento: 'thinking',
      parametriFissi: congela({ reasoning_split: true }),
      modelli: congela({
        'MiniMax-M3.1-Flash': congela({ livelliRagionamento: congela(['low', 'medium', 'high', 'xhigh', 'max']), temperaturaServer: true,
          thinking: congela({ attivo: null, disattivabile: false, predefinito: true }) }),
        'MiniMax-M3': congela({ livelliRagionamento: congela([]), temperaturaServer: true,
          thinking: congela({ attivo: 'adaptive', disattivabile: true, predefinito: true }) }),
        'MiniMax-M2.7': congela({ livelliRagionamento: congela([]),
          thinking: congela({ attivo: null, disattivabile: false, predefinito: true }) }),
        'MiniMax-M2.5': congela({ livelliRagionamento: congela([]),
          thinking: congela({ attivo: null, disattivabile: false, predefinito: true }) }),
      }), fonte: 'https://platform.minimax.io/docs/api-reference/text-openai-api', data: '2026-10-21' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: c => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true, credenziale: true, esecuzione: 'collegato',
  }),

  qwen: congela({
    id: 'qwen', etichetta: 'Qwen',
    descrizione: 'Qwen models, direct international connection.',
    paginaChiavi: 'https://modelstudio.console.alibabacloud.com/',
    modelliDiRiserva: congela([
      congela({ id: 'qwen-flash', nome: 'Qwen Flash', toolCalling: true,
        fonte: 'https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling', data: '2026-09-12' }),
      congela({ id: 'qwen3.8-flash', nome: 'Qwen 3.8 Flash', toolCalling: true,
        fonte: 'https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash', data: '2026-09-12' }),
    ]),
    // Turbo escluso: discordanza sul supporto agli strumenti tra scheda ufficiale e catalogo.
    modelloAusiliario: 'qwen-flash', modelsDevId: 'alibaba',
    wire: 'openai-chat', baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    // giro 4 della 324: la continuazione vuole `partial: true` (che TALOS non manda) e non regge il modo «thinking» ⇒ si toglie
    prefillInCoda: congela({ prosegue: false, fonte: 'https://www.alibabacloud.com/help/en/model-studio/partial-mode', data: '2026-11-07' }),
    // Cina: https://dashscope.aliyuncs.com/compatible-mode/v1; anche i domini workspace sono modificabili.
    indirizzoModificabile: true, envIndirizzo: congela(['DASHSCOPE_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['DASHSCOPE_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/api/v1/models' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: 'cache_control', letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['prompt_tokens_details.cache_creation_input_tokens']), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared in the response; no count: not measured.',
      fonte: 'https://www.alibabacloud.com/help/en/model-studio/context-cache', data: '2026-09-12' }),
    richiestaCompatibile: congela({ limiteUscita: null, ragionamento: 'enable_thinking',
      /* owner 21/10/2026 «Opzione nel registro, spenta»: Qwen fa UNA chiamata d'attrezzo per giro se non si chiede `parallel_tool_calls`
         (di serie false). Come opencode (`providerOptions.parallelToolCalls`); Hermes e pi non lo mandano. Si accende dopo il banco. */
      chiamateParallele: congela({ attiva: false, fonte: 'https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions', data: '2026-10-21' }),
      /* owner 21/10/2026: come Z.AI, il ragionamento dei giri passati si tiene, sui soli modelli che Alibaba elenca */
      conservaRagionamento: congela({ forma: 'preserve_thinking', modelli: congela(['qwen3.8-flash']),
        fonte: 'https://www.alibabacloud.com/help/en/model-studio/deep-thinking', data: '2026-10-21' }),
      modelli: congela({
        'qwen-flash': congela({ livelliRagionamento: congela([]), sceltaForzataConThinking: false,
          thinking: congela({ attivo: true, disattivabile: true, predefinito: false }) }),
        'qwen3.8-flash': congela({ livelliRagionamento: congela([]), sceltaForzataConThinking: false,
          thinking: congela({ attivo: true, disattivabile: true, predefinito: true }) }),
        'qwen3-32b': congela({ livelliRagionamento: congela([]), sceltaForzataConThinking: false,
          thinking: congela({ attivo: true, disattivabile: true, predefinito: true, soloStreaming: true }) }),
      }), fonte: 'https://www.alibabacloud.com/help/en/model-studio/deep-thinking', data: '2026-09-12' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'dashscope-output', percorso: '/api/v1/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    // Il catalogo nativo è relativo all'origine, non alla base del wire OpenAI.
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/api/v1/models', dallaRadice: true, urlAssoluto: null,
      conta: c => c?.output?.models?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true, credenziale: true, esecuzione: 'collegato',
  }),

  // P-D — API diretta, contratto v4. Fonti ufficiali e snapshot: 12/09/2026.
  // docs.z.ai/api-reference/llm/chat-completion e guides/overview/pricing.
  zai: congela({
    id: 'zai',
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      // 12/09/2026 — https://docs.z.ai/guides/llm/glm-4.7
      congela({ id: 'glm-4.7-flash', nome: 'GLM 4.7 Flash', toolCalling: true,
        fonte: 'https://docs.z.ai/guides/llm/glm-4.7', data: '2026-09-12' }),
      // 12/09/2026 — https://docs.z.ai/guides/llm/glm-4.7
      congela({ id: 'glm-4.7', nome: 'GLM 4.7', toolCalling: true,
        fonte: 'https://docs.z.ai/guides/llm/glm-4.7', data: '2026-09-12' }),
    ]),
    // 12/09/2026 — Flash: minimo gratuito a pari merito; https://docs.z.ai/guides/overview/pricing.
    modelloAusiliario: 'glm-4.7-flash',
    modelsDevId: 'zai',
    etichetta: 'Z.AI',
    descrizione: 'GLM models through the direct Z.AI API.',
    paginaChiavi: 'https://z.ai/manage-apikey/apikey-list',
    wire: 'openai-chat',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['GLM_API_KEY', 'ZAI_API_KEY', 'Z_AI_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    profili: congela({
      'openai-chat': congela({ stato: 'dichiarato', versione: 'v4' }),
      // P-J — scelta esplicita della porta, senza cambiare la destinazione OpenAI esistente.
      'anthropic-messages': congela({ stato: 'dichiarato', baseUrl: 'https://api.z.ai/api/anthropic', fornitoreId: 'zai-anthropic', lotto: 'P-J' }),
    }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null,
      letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]),
      inclusiNelTotale: true,
      scontoDichiarato: null,
      etichetta: 'Automatic cache; no count: not measured.',
      fonte: 'https://docs.z.ai/guides/capabilities/cache',
      data: '2026-09-12',
    }),
    // GET /models non è documentato nell'indice ufficiale: il 404 resta esplicito.
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true, ripiegoSu404: 'documentazione' }),
    prezzi: congela({ fonte: 'https://docs.z.ai/guides/overview/pricing', data: '2026-09-12', valuta: 'USD', unita: 'million tokens', archiviazioneCache: 'Temporarily free; duration not declared.' }),
    /* ⛔ BUG-18 (05/10, owner): il vincolo P-D del 12/09 («low non lo inviamo») è SUPERATO — la
    compattazione chiede `low` per essere economica (compattazione-desktop.mjs:699) e il clamp
    la rendeva «high», più cara (viola la regola 24/09 «mai più caro»). Dato aggiornato DOVE STA
    IL DATO: docs.z.ai/api-reference/llm/chat-completion (riletta 05/10: reasoning_effort
    documentato) + catalogo provider misurato 24/09 `supported_efforts: [max, high, low]`,
    `default_effort: max` (runtime-owner-adapter.mjs:388-390). Nessun ramo per provider: il
    meccanismo resta generico (alias canonico xhigh≡max + più-debole-prima + minimo di cura). */
    ragionamento: congela({ formato: 'thinking', livelli: congela(['low', 'high', 'max']), livelloPredefinito: 'max', fonte: 'https://docs.z.ai/api-reference/llm/chat-completion', data: '2026-10-05',
      /* owner 21/10/2026: il ragionamento dei giri passati si tiene (spento di serie sull'indirizzo standard) */
      conservaRagionamento: congela({ forma: 'clear_thinking', diSerie: congela(['glm-5.3-flash', 'glm-5.3', 'glm-5.2', 'glm-5']),
        fonte: 'https://docs.z.ai/guides/capabilities/thinking-mode', data: '2026-10-21' }) }),
    modelliNoti: congela([
      congela({ id: 'glm-5.3-flash', nome: 'GLM-5.3-Flash', contextLength: 1_000_000, contestoDichiarato: '1M', maxOutputTokens: 131_072,
        fonte: 'https://docs.z.ai/guides/vlm/glm-5.3-flash', data: '2026-10-05',
        prezzi: congela({ ingresso: 0.15, cache: 0.03, uscita: 0.50 }),
        ragionamento: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled']) }) }),
      congela({ id: 'glm-5.3', nome: 'GLM-5.3', contextLength: 1_000_000, contestoDichiarato: '1M', maxOutputTokens: 131_072,
        fonte: 'https://docs.z.ai/guides/llm/glm-5.3', data: '2026-10-05',
        prezzi: congela({ ingresso: 1.40, cache: 0.26, uscita: 4.40 }),
        /* riga 31 (giudice v3577, 11/12/2026): ago nel pagliaio a 600k, glm-5.3 18 su 20 col ragionamento basso; lo spento il
           fornitore lo rifiuta. Il predefinito di QUESTO modello è «low», gli altri GLM restano sul predefinito del fornitore. */
        ragionamento: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled']), livelloPredefinito: 'low' }) }),
      congela({ id: 'glm-5.2', nome: 'GLM-5.2', contextLength: 1_000_000, contestoDichiarato: '1M', maxOutputTokens: 131_072,
        fonte: 'https://docs.z.ai/guides/llm/glm-5.2', data: '2026-09-12',
        prezzi: congela({ ingresso: 1.40, cache: 0.26, uscita: 4.40 }),
        ragionamento: congela({ livelli: congela(['low', 'high', 'max']), thinking: congela(['enabled', 'disabled']) }) }),
      congela({ id: 'glm-5', nome: 'GLM-5', contextLength: 200_000, contestoDichiarato: '200K', maxOutputTokens: 131_072,
        fonte: 'https://docs.z.ai/guides/llm/glm-5', data: '2026-09-12',
        prezzi: congela({ ingresso: 1, cache: 0.20, uscita: 3.20 }),
        ragionamento: congela({ livelli: congela([]), thinking: congela(['enabled', 'disabled']) }) }),
      congela({ id: 'glm-4.6', nome: 'GLM-4.6', contextLength: 200_000, contestoDichiarato: '200K', maxOutputTokens: 131_072,
        fonte: 'https://docs.z.ai/guides/llm/glm-4.6', data: '2026-09-12',
        prezzi: congela({ ingresso: 0.60, cache: 0.11, uscita: 2.20 }),
        ragionamento: congela({ livelli: congela([]), thinking: congela(['enabled', 'disabled']) }) }),
    ]),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true, frequenza: null, fonte: 'https://docs.z.ai/api-reference/rate-limit' }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null, conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // ── Anthropic ──────────────────────────────────────────────────────────────────────────────
  anthropic: congela({
    id: 'anthropic',
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      // 12/09/2026 — https://platform.claude.com/docs/en/models/overview
      congela({ id: 'claude-haiku-4-5-20251001', nome: 'Claude Haiku 4.5', toolCalling: true,
        fonte: 'https://platform.claude.com/docs/en/models/overview', data: '2026-09-12' }),
      // 12/09/2026 — https://platform.claude.com/docs/en/models/overview
      congela({ id: 'claude-sonnet-5', nome: 'Claude Sonnet 5', toolCalling: true,
        fonte: 'https://platform.claude.com/docs/en/models/overview', data: '2026-09-12' }),
      /* 09/10/2026 — uscito il 07/10: 1M di contesto, 128K di uscita, ragionamento adattivo, tutti e cinque i livelli
         (low/medium/high/xhigh/max), «medium» predefinito (docs effort, «Recommended effort levels for Claude Haiku 5.5»).
         I livelli li dice la lista viva del fornitore (`capabilities.effort`); qui la riga per chi è senza rete. */
      congela({ id: 'claude-haiku-5-5', nome: 'Claude Haiku 5.5', toolCalling: true,
        fonte: 'https://platform.claude.com/docs/en/models/haiku-5-5/overview', data: '2026-10-09' }),
    ]),
    // 12/09/2026 — Haiku: 1/5 USD per milione ingresso/uscita, minimo tra i modelli correnti della fonte.
    modelloAusiliario: 'claude-haiku-4-5-20251001',
    modelsDevId: 'anthropic',
    etichetta: 'Anthropic',
    descrizione: 'Direct Anthropic API, Messages wire.',
    paginaChiavi: 'https://console.anthropic.com/settings/keys',
    wire: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    indirizzoModificabile: false,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'header', header: 'x-api-key', nomeVariabile: congela(['ANTHROPIC_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/messages', modelli: '/models' }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({
      marcatore: 'cache_control',
      letturaUsage: congela(['cache_read_input_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['cache_creation_input_tokens']),
      /*
       * ⛔⛔ QUI IL TOTALE **NON** LI INCLUDE — è l'opposto del wire OpenAI.
       *   🌐 platform.claude.com/docs/…/prompt-caching: `total_input = cache_read +
       *   cache_creation + input`. Chi somma con la formula sbagliata sbaglia del doppio, e
       *   questo campo esiste per non far dipendere quel conto dalla memoria di chi legge.
       */
      inclusiNelTotale: false,
      scontoDichiarato: null,
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'x-api-key', percorso: '/models', urlAssoluto: null, conta: (c) => c?.data?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // ── Gemini ─────────────────────────────────────────────────────────────────────────────────
  gemini: congela({
    id: 'gemini',
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      /* 18/10/2026 — 2.5 Flash-Lite non risponde più a un account nuovo (404 «no longer available to new users … use
         models/gemini-3.5-flash-lite», misurato sul motore vero) e la pagina ufficiale dice «we are limiting access to the 2.5 models
         to users who have actively used them in the past … For any new projects, use our latest models: 3.5 Flash-Lite».
         https://ai.google.dev/gemini-api/docs/models (letta il 18/10/2026: 3.5 Flash-Lite sotto «Stable»). */
      congela({ id: 'gemini-3.5-flash-lite', nome: 'Gemini 3.5 Flash-Lite', toolCalling: true,
        fonte: 'https://ai.google.dev/gemini-api/docs/models', data: '2026-10-18' }),
      // 12/09/2026 — https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite
      congela({ id: 'gemini-3.1-flash-lite', nome: 'Gemini 3.1 Flash-Lite', toolCalling: true,
        fonte: 'https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite', data: '2026-09-12' }),
    ]),
    // 12/09/2026 — 2.5: 0,10/0,40 USD per milione sul piano standard; https://ai.google.dev/gemini-api/docs/pricing.
    modelloAusiliario: 'gemini-3.5-flash-lite', // 18/10/2026: il 2.5 non risponde agli account nuovi (vedi sopra)
    modelsDevId: 'google',
    etichetta: 'Google Gemini',
    descrizione: 'Direct Google AI Studio API.',
    paginaChiavi: 'https://aistudio.google.com/app/apikey',
    wire: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    indirizzoModificabile: false,
    envIndirizzo: congela([]),
    /* ⛔ Due schemi per lo stesso fornitore: la sonda usa `?key=`, il catalogo `x-goog-api-key`. */
    auth: congela({ tipo: 'query', header: 'x-goog-api-key', nomeVariabile: congela(['GEMINI_API_KEY', 'GOOGLE_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: ':generateContent', modelli: '/models' }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({
      marcatore: null,
      /*
       * ⛔ DUE NOMI PER LO STESSO NUMERO, a due livelli diversi: `usageMetadata.cachedContentTokenCount`
       *   sul REST, `total_cached_tokens` negli SDK. Chi ne legge uno solo trova 0. Noi passiamo
       *   dall'AI SDK, che appiattisce in `inputTokenDetails.cacheReadTokens`; gli altri due
       *   restano qui come ripiego, perché costano niente e coprono il giorno in cui il percorso cambia.
       *   ❓ NON verificato che l'adattatore fissato nel lock mappi davvero quel campo (§7.8).
       */
      letturaUsage: congela(['prompt_tokens_details.cached_tokens', 'usageMetadata.cachedContentTokenCount', 'total_cached_tokens']),
      scritturaUsage: congela([]),
      inclusiNelTotale: true,
      scontoDichiarato: null,
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'gemini-models', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'query', percorso: '/models', urlAssoluto: null, conta: (c) => c?.models?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // ── OpenRouter — l'aggregatore, e l'unico che oggi porta anche i PREZZI ────────────────────
  openrouter: congela({
    id: 'openrouter',
    /* P1, 21/10/2026: la chiave d'instradamento costante della conversazione (vedi `conChiaveDellaCache`) */
    instradamento: congela({ campo: 'session_id', fonte: 'https://openrouter.ai/docs/guides/best-practices/prompt-caching', data: '2026-10-21' }),
    // P-F, fonti e strumenti verificati il 12/09/2026; parità con models.dev nel test.
    modelliDiRiserva: congela([
      /* S6 della 0.2.4 (18/11/2026): `liquid/lfm-2.5-2.6b:free` non esiste più (404 su OpenRouter, assente da models.dev). Al suo posto
         il suo successore gratuito, con gli attrezzi (models.dev api.json del 18/11: 0/0, tool_call true, 262K). */
      congela({ id: 'liquid/lfm-3-1.7b:free', nome: 'LiquidAI LFM 3 1.7B (free)', toolCalling: true,
        fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
      /* Giudice v2229 (19/11/2026): `openai/gpt-5-nano` si spegne l'11/12/2026 (expiration_date su OpenRouter; OpenAI indica GPT-6 Luna
         come sostituto, developers.openai.com/api/docs/deprecations letta il 19/11). Luna al suo posto, con gli attrezzi (models.dev
         api.json del 18/11: 0,10/0,50 USD per milione contro 0,05/0,40, tool_call true, contesto 1.050.000). */
      congela({ id: 'openai/gpt-6-luna', nome: 'OpenAI GPT-6 Luna', toolCalling: true,
        fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
      /* S6, giro 2 (revisore G2, 18/11/2026): l'ausiliario resta gratuito ma non più piccolo del 2.5 che sostituisce (2,6B, contesto 65.536
         nella copia di models.dev dell'11/11). Gemma 4 26B A4B: pagina https://openrouter.ai/google/gemma-4-26b-a4b-it:free letta il
         18/11/2026 («Google: Gemma 4 26B A4B (free)», `tools` e `tool_choice` accettati, nessuna scadenza); models.dev api.json del 18/11:
         0/0, contesto 262.144, tool_call true. */
      congela({ id: 'google/gemma-4-26b-a4b-it:free', nome: 'Google Gemma 4 26B A4B (free)', toolCalling: true,
        fonte: 'https://openrouter.ai/google/gemma-4-26b-a4b-it:free', data: '2026-11-18' }),
    ]),
    // 18/11/2026, giro 2 — gratuito (0/0) come il 2.5, di taglia e contesto maggiori (vedi sopra).
    modelloAusiliario: 'google/gemma-4-26b-a4b-it:free',
    modelsDevId: 'openrouter',
    etichetta: 'OpenRouter',
    descrizione: 'Aggregator: hundreds of models behind a single key.',
    paginaChiavi: 'https://openrouter.ai/keys',
    wire: 'openai-chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['OPENROUTER_API_KEY']) }),
    chiaveObbligatoria: true,
    /* ⛔ `vendor/nome`: lo slash è OCCUPATO, ed è la ragione per cui la fonte si separa con `:`. */
    formaIdModello: 'vendor/nome',
    oauth: congela({ tipo: 'pkce', etichetta: 'OpenRouter' }),
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({
      marcatore: 'cache_control',   // sull'inviluppo del messaggio, per i modelli che lo onorano
      letturaUsage: congela(['prompt_tokens_details.cached_tokens', 'cache_read_input_tokens']),
      scritturaUsage: congela(['prompt_tokens_details.cache_write_tokens']),
      inclusiNelTotale: true,
      /* ⛔ `cache_discount` è DENARO, non token: sta fuori da `usage`, e non si somma mai ai conteggi. */
      scontoDichiarato: 'cache_discount',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: false }),
    prezzi: congela({ fonte: 'openrouter-models' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null, conta: (c) => c?.data?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // ── Ollama — in casa, senza account ────────────────────────────────────────────────────────
  ollama: congela({
    id: 'ollama',
    // P-F, 12/09/2026: scoperta locale, nessuna inferenza sui modelli installati.
    modelliDiRiserva: null,
    modelloAusiliario: null,
    modelsDevId: null, // Ollama Cloud è un servizio diverso dal runtime locale.
    etichetta: 'Ollama Local',
    descrizione: 'Ollama local engine on this computer.',
    paginaChiavi: 'https://ollama.com/download',
    wire: 'openai-chat',
    /* ⛔ Ollama espone il protocollo OpenAI sotto `/v1`, il suo indirizzo base no. */
    baseUrl: 'http://127.0.0.1:11434',
    indirizzoModificabile: true,
    envIndirizzo: congela(['OLLAMA_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['OLLAMA_API_KEY']) }),
    chiaveObbligatoria: false,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/v1/chat/completions', modelli: '/api/tags' }),
    streaming: 'osservato',
    toolCalling: 'ignoto',     // ⛔ dipende dal modello caricato, non dal motore
    /* giro 6 della 324 (MEDIO del revisore 2): il messaggio OpenAI di Ollama ha solo `reasoning` («Reasoning string `json:"reasoning,omitempty"`»,
       openai/openai.go:32-39 del clone ollama-2026-10-21) e lo passa al modello come pensiero (`Thinking: msg.Reasoning`, :636);
       `reasoning_content` lo butta. Il ragionamento rimandato, e il prefill della continuazione, vanno nel suo campo. */
    campiRifiutati: congela({ campi: congela(['reasoning_content']), fonte: 'https://github.com/ollama/ollama/blob/main/openai/openai.go', data: '2026-11-07' }),
    ragionamentoNeiMessaggi: congela({ campo: 'reasoning', fonte: 'https://github.com/ollama/ollama/blob/main/openai/openai.go', data: '2026-11-07' }),
    /* giro 7 della 324 (MEDIO del revisore 1): l'assistant in coda col solo pensiero NON lo prosegue. I renderer di Ollama chiudono il
       pensiero rimandato prima di generare (qwen3.5: «<think>» + Thinking + «</think>», model/renderers/qwen35.go:299-310; glm-4.7:
       «<think>» + Thinking + «</think>», renderers/glm47.go:79-80; deepseek3: renderers/deepseek3.go:115-140) e il parser ricomincia a pensare
       daccapo (parsers/qwen35.go:74-77, :245-253; parsers/glm47.go:12-20), clone ollama-2026-10-21. Solo harmony (gpt-oss) lo tiene
       (harmony/harmonyparser.go:79-90), ma il suo modello di prompt viaggia col modello e non è nel clone: niente lista per famiglia,
       `null` per tutto il fornitore (`prefillInCodaArriva`), la scala di oggi. Il ragionamento nella storia resta in `reasoning`. */
    prefillInCoda: congela({ prosegue: false, fonte: 'https://github.com/ollama/ollama/blob/main/model/renderers/qwen35.go', data: '2026-11-07' }),
    cache: congela({ marcatore: null, letturaUsage: congela([]), scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null }),
    catalogo: congela({ fonte: 'runtime-locale', forma: 'ollama-tags', percorso: '/api/tags', inUI: false }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'nessuna', percorso: '/api/tags', urlAssoluto: null, conta: (c) => c?.models?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'runtime locale',
  }),

  // ── LM Studio — P-C: scoperto e sondato da sempre, e fino a oggi non sceglibile in chat ─────
  lmstudio: congela({
    id: 'lmstudio',
    // P-F, 12/09/2026: scoperta locale, nessuna inferenza sui modelli installati.
    modelliDiRiserva: null,
    modelloAusiliario: null,
    modelsDevId: 'lmstudio', // Metadati pubblici: l'elenco installato resta del runtime.
    etichetta: 'LM Studio',
    descrizione: 'LM Studio local engine on this computer.',
    paginaChiavi: 'https://lmstudio.ai/download',
    wire: 'openai-chat',
    /* 🌐 lmstudio.ai/docs/app/api/endpoints/openai: `http://localhost:1234/v1`, porta 1234. */
    baseUrl: 'http://127.0.0.1:1234',
    indirizzoModificabile: true,
    envIndirizzo: congela(['LMSTUDIO_BASE_URL', 'LM_BASE_URL']),
    /*
     * ⛔ Chiave FACOLTATIVA, non assente: la REST v1 di LM Studio 0.4 dichiara «authentication
     *   configuration with API tokens» 🌐, ma gli esempi OpenAI-compatibili non ne usano nessuna.
     *   Pretenderla lo escluderebbe per una regola che non lo riguarda — stessa scelta di Ollama.
     */
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['LMSTUDIO_API_KEY', 'LM_API_KEY']) }),
    chiaveObbligatoria: false,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/v1/chat/completions', modelli: '/api/v1/models' }),
    streaming: 'osservato',
    /*
     * ⭐ L'unico che dichiara le capacità OSSERVATE modello per modello
     *   (`capabilities.trained_for_tool_use`, `vision`, `reasoning.allowed_options`,
     *   `max_context_length`): `openai-compatible-runtime.mjs` le legge già. È la ragione per cui
     *   questo fornitore vale più di una riga in più nel selettore.
     */
    toolCalling: 'osservato',
    cache: congela({ marcatore: null, letturaUsage: congela([]), scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null }),
    catalogo: congela({ fonte: 'runtime-locale', forma: 'lmstudio-models', percorso: '/api/v1/models', inUI: true }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'nessuna', percorso: '/api/v1/models', urlAssoluto: null, conta: (c) => c?.models?.length }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'runtime locale',
  }),

  // P-G, 12/09/2026 — Groq. Fonte HTTP: https://console.groq.com/docs/api-reference
  groq: congela({
    id: 'groq',
    /* P0 della ricognizione dei parametri, passata 2 (21/10/2026): fornitore RIGIDO, rifiuta con 400/422 i campi che non conosce —
       Hermes `agent/message_sanitization.py:765-768`: «Strict OpenAI-compatible providers (Mistral, Cerebras, Groq, SambaNova, …)
       reject ANY reasoning_content key in input messages with HTTP 400/422 ("Extra inputs are not permitted")». Il kernel mette il
       marcatore `cache_control` sul sistema per tutti (`talosHarness.mjs:2046`) e questo fornitore non lo dichiara: la sua cache è
       automatica, toglierlo non perde niente. Il traduttore li toglie (`togliCampiRifiutati`). */
    campiRifiutati: congela({ campi: congela(['reasoning_content', 'cache_control']), fonte: 'https://console.groq.com/docs/api-reference', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      congela({ id: 'openai/gpt-oss-20b', nome: 'GPT OSS 20B', toolCalling: true,
        fonte: 'https://console.groq.com/docs/tool-use/overview', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'groq',
    etichetta: 'Groq',
    descrizione: 'Models through Groq.',
    paginaChiavi: 'https://console.groq.com/keys',
    wire: 'openai-chat',
    baseUrl: 'https://api.groq.com/openai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['GROQ_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://console.groq.com/docs/prompt-caching', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: 'max_completion_tokens', ragionamento: 'effort',
      modelli: congela({
        'openai/gpt-oss-20b': congela({ livelliRagionamento: congela(['low', 'medium', 'high']), }),
        'openai/gpt-oss-120b': congela({ livelliRagionamento: congela(['low', 'medium', 'high']), }),
      }),
      fonte: 'https://console.groq.com/docs/api-reference', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Cerebras. Fonte HTTP: https://inference-docs.cerebras.ai/api-reference/chat-completions
  cerebras: congela({
    id: 'cerebras',
    /* P0 della ricognizione dei parametri, passata 2 (21/10/2026): fornitore RIGIDO, rifiuta con 400/422 i campi che non conosce —
       Hermes `agent/message_sanitization.py:765-768`: «Strict OpenAI-compatible providers (Mistral, Cerebras, Groq, SambaNova, …)
       reject ANY reasoning_content key in input messages with HTTP 400/422 ("Extra inputs are not permitted")». Il kernel mette il
       marcatore `cache_control` sul sistema per tutti (`talosHarness.mjs:2046`) e questo fornitore non lo dichiara: la sua cache è
       automatica, toglierlo non perde niente. Il traduttore li toglie (`togliCampiRifiutati`). */
    /* revisione F1 (21/10): `stream_options` non è nello schema di oggi; l'uso arriva di serie nell'ultimo pezzo dello stream */
    campiRifiutati: congela({ campi: congela(['reasoning_content', 'cache_control', 'stream_options']), fonte: 'https://inference-docs.cerebras.ai/api-reference/chat-completions', data: '2026-10-21' }),
    /* revisione F1 (21/10/2026): il messaggio di Cerebras ha un campo suo per il ragionamento rimandato — «Reasoning from an assistant
       response supplied back in conversation history. Supported behavior varies by model» (schema ChatMessage, letto il 21/10): il
       `reasoning_content` non si butta, si porta lì. */
    ragionamentoNeiMessaggi: congela({ campo: 'reasoning', fonte: 'https://inference-docs.cerebras.ai/api-reference/chat-completions', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      congela({ id: 'gpt-oss-120b', nome: 'GPT OSS 120B', toolCalling: true,
        fonte: 'https://inference-docs.cerebras.ai/capabilities/tool-use', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'cerebras',
    etichetta: 'Cerebras',
    descrizione: 'Models through Cerebras.',
    paginaChiavi: 'https://cloud.cerebras.ai/platform',
    wire: 'openai-chat',
    baseUrl: 'https://api.cerebras.ai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['CEREBRAS_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: 'prompt_cache_key' /* P1, inference-docs.cerebras.ai/api-reference/chat-completions (21/10): «An opaque identifier that groups related requests so they reuse the same prompt cache» */, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://inference-docs.cerebras.ai/capabilities/prompt-caching', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: 'max_completion_tokens', ragionamento: 'effort',
      modelli: congela({
        'gpt-oss-120b': congela({ livelliRagionamento: congela(['low', 'medium', 'high']), strumentiConFormato: false, fonte: 'https://inference-docs.cerebras.ai/resources/openai', }),
        'qwen-3.8-27b': congela({ livelliRagionamento: congela(['none', 'low', 'medium', 'high']), }),
      }),
      fonte: 'https://inference-docs.cerebras.ai/api-reference/chat-completions', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Mistral. Fonte HTTP: https://docs.mistral.ai/api/endpoint/chat
  mistral: congela({
    id: 'mistral',
    /* P0 della ricognizione dei parametri, passata 2 (21/10/2026): fornitore RIGIDO, rifiuta con 400/422 i campi che non conosce —
       Hermes `agent/message_sanitization.py:765-768`: «Strict OpenAI-compatible providers (Mistral, Cerebras, Groq, SambaNova, …)
       reject ANY reasoning_content key in input messages with HTTP 400/422 ("Extra inputs are not permitted")». Il kernel mette il
       marcatore `cache_control` sul sistema per tutti (`talosHarness.mjs:2046`) e questo fornitore non lo dichiara: la sua cache è
       automatica, toglierlo non perde niente. Il traduttore li toglie (`togliCampiRifiutati`). */
    /* Mistral, in più: `stream_options` non è nell'API (docs.mistral.ai/api/endpoint/chat, 21/10/2026) e i campi in più danno
       «Extra inputs are not permitted» (changelog). L'uso arriva lo stesso nell'ultimo pezzo dello stream. */
    campiRifiutati: congela({ campi: congela(['reasoning_content', 'cache_control', 'stream_options']), fonte: 'https://docs.mistral.ai/api/endpoint/chat', data: '2026-10-21' }),
    /* revisione F4 (21/10/2026): Mistral accetta solo id di chiamata di 9 caratteri alfanumerici; una storia con id di un altro fornitore
       (`call_…`, dopo un cambio di modello) dà errore. Come pi (`mistral-conversations.ts:259-267`) e opencode
       (`protocols/utils/mistral-tool-id.ts:3-30`): hash deterministico, id già validi riservati, chiamata ed esito coerenti.
       ⛔ La documentazione di Mistral NON lo dichiara (docs.mistral.ai/capabilities/function_calling, 21/10: solo un id d'esempio di 9,
       «D681PevKs»): la fonte è l'errore dell'API visto da pi e opencode. Non verificato dal vivo da noi. */
    idChiamate: congela({ forma: 'alfanumerico-9', fonte: 'https://github.com/badlogic/pi-mono/blob/main/packages/ai/src/api/mistral-conversations.ts', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      congela({ id: 'mistral-small-latest', nome: 'Mistral Small', toolCalling: true,
        fonte: 'https://docs.mistral.ai/studio/conversations/function-calling', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'mistral',
    etichetta: 'Mistral',
    descrizione: 'Models through Mistral.',
    paginaChiavi: 'https://console.mistral.ai/api-keys',
    wire: 'openai-chat',
    baseUrl: 'https://api.mistral.ai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['MISTRAL_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: 'prompt_cache_key', letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.mistral.ai/studio/conversations/advanced/prompt-caching', data: '2026-09-12',
    }),
    /* P1, 21/10/2026: `reasoning_effort` SOLO ai modelli che la pagina «Reasoning» elenca (docs.mistral.ai/capabilities/reasoning, letta
       il 21/10): gli altri rispondono 422 «Extra inputs are not permitted» (Hermes issue #11243; Hermes non lo manda mai a api.mistral.ai,
       `agent/reasoning_params.py:107`). Livelli come pi (`api/mistral-conversations.ts:203-209`, models.dev `reasoning_options`):
       none/high per i Mistral, low/high/max per GLM servito da Mistral. Un id non elencato non riceve il campo, e lo si dice. */
    richiestaCompatibile: congela({
      limiteUscita: null, ragionamento: 'effort', soloModelliElencati: true,
      modelli: congela({
        'mistral-small-latest': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-small-2603': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-medium-latest': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-medium-3-5': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-large-4-0': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-large-4': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'mistral-medium-2604': congela({ livelliRagionamento: congela(['none', 'high']) }),
        'zai-glm-5-3': congela({ livelliRagionamento: congela(['low', 'high', 'max']) }),
      }),
      fonte: 'https://docs.mistral.ai/capabilities/reasoning', data: '2026-10-21',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Together. Fonte HTTP: https://docs.together.ai/docs/inference/openai-compatibility
  together: congela({
    id: 'together',
    /* P1 della ricognizione (passata 2, 21/10/2026): docs.together.ai/reference/chat-completions-1 — `reasoning: { enabled }` più
       `reasoning_effort` low|medium|high. Prima partiva `reasoning:{effort}`: né l'accensione né il livello arrivavano. Come pi
       (`openai-completions.ts:955-963`, thinkingFormat "together"). */
    ragionamento: congela({ formato: 'together', livelli: congela(['low', 'medium', 'high']), fonte: 'https://docs.together.ai/reference/chat-completions-1', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      /* S6 della 0.2.4 (18/11/2026): Llama 3.3 70B Turbo è «deprecated» su models.dev. GPT OSS 120B costa meno su ogni voce
         (api.json del 18/11: 0,15/0,60 contro 1,04/1,04 USD per milione) e ha gli attrezzi. */
      congela({ id: 'openai/gpt-oss-120b', nome: 'GPT OSS 120B', toolCalling: true,
        fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'togetherai',
    etichetta: 'Together',
    descrizione: 'Models through Together.',
    paginaChiavi: 'https://api.together.ai/settings/api-keys',
    wire: 'openai-chat',
    baseUrl: 'https://api.together.ai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['TOGETHER_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela(['cached_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.together.ai/docs/inference/openai-compatibility', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Fireworks. Fonte HTTP: https://docs.fireworks.ai/api-reference/post-chatcompletions
  // GET /inference/v1/models non trovato nella documentazione: il 401 senza chiave non ne prova il funzionamento. Il 404 deve restare esplicito.
  fireworks: congela({
    id: 'fireworks',
    modelliDiRiserva: congela([
      congela({ id: 'accounts/fireworks/models/gpt-oss-120b', nome: 'GPT OSS 120B', toolCalling: true,
        fonte: 'https://fireworks.ai/models/fireworks/gpt-oss-120b', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'fireworks-ai',
    etichetta: 'Fireworks',
    descrizione: 'Models through Fireworks.',
    paginaChiavi: 'https://app.fireworks.ai/settings/users/api-keys',
    wire: 'openai-chat',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['FIREWORKS_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: 'prompt_cache_key' /* P1, docs.fireworks.ai/api-reference/post-chatcompletions (21/10): «Requests with the same prompt_cache_key are routed to the same backend to maximize KV cache hit rates» */, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.fireworks.ai/api-reference/post-chatcompletions', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: null, ragionamento: 'effort',
      modelli: congela({}),
      fonte: 'https://docs.fireworks.ai/api-reference/post-chatcompletions', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — DeepInfra. Fonte HTTP: https://docs.deepinfra.com/chat/overview
  deepinfra: congela({
    id: 'deepinfra',
    /* P1 della ricognizione (passata 2, 21/10/2026): `reasoning_effort` A RADICE, e «none» è l'unico modo di spegnerlo (DeepInfra
       applica un predefinito per modello quando manca). Come Hermes `plugins/model-providers/deepinfra/__init__.py:18-30`. */
    ragionamento: congela({ formato: 'reasoning_effort', livelli: congela(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']), fonte: 'https://docs.deepinfra.com/chat/overview', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      congela({ id: 'openai/gpt-oss-20b', nome: 'GPT OSS 20B', toolCalling: true,
        fonte: 'https://deepinfra.com/openai/gpt-oss-20b', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'deepinfra',
    etichetta: 'DeepInfra',
    descrizione: 'Models through DeepInfra.',
    paginaChiavi: 'https://deepinfra.com/dash/api_keys',
    wire: 'openai-chat',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['DEEPINFRA_API_KEY', 'DEEPINFRA_TOKEN']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.deepinfra.com/chat/prompt-caching', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true, catalogoPubblico: true,
      // CLI-REQ-06, 17/09/2026 — il catalogo è PUBBLICO: risponde 200 anche a una chiave sbagliata.
      // L'unico modo documentato di provare questa chiave è generare. La sonda ordinaria continua a
      // chiedere l'elenco; questa richiesta parte solo con `consentiGenerazione: true`.
      // ⛔ Due fonti, non una: `fonte` qui sotto è quella dell'ENDPOINT, quella dentro
      //   `richiestaMinima` è del MODELLO. Sono due affermazioni diverse e vanno provate separate.
      // Modello: `openai/gpt-oss-20b` — «Available» e distribuito il 17/09/2026, $0,03 per milione di
      // token in ingresso: il più economico che la documentazione del fornitore confermi.
      richiestaMinima: congela({ percorso: '/chat/completions',
        corpo: congela({ model: 'openai/gpt-oss-20b', max_tokens: 1, stream: false, messages: congela([congela({ role: 'user', content: '.' })]) }),
        fonte: 'https://deepinfra.com/openai/gpt-oss-20b', data: '2026-09-17' }),
      fonte: 'https://docs.deepinfra.com/chat/overview', data: '2026-09-17' }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Novita. Fonte HTTP: https://docs.novita.ai/api-reference/model-apis-llm-create-chat-completion
  // La documentazione HTTP usa /openai/v1; alcuni esempi SDK e models.dev indicano /openai. Qui si segue il riferimento HTTP, senza aggiungere un secondo /v1.
  novita: congela({
    id: 'novita',
    /* P1 della ricognizione (passata 2, 21/10/2026): docs.novita.ai/api-reference/model-apis-llm-create-chat-completion —
       `enable_thinking` (di serie true) e `separate_reasoning` (di serie FALSE: il ragionamento finirebbe dentro `content`). Lo sforzo
       non è documentato: non si manda, e si dice nelle note. */
    ragionamento: congela({ formato: 'enable_thinking', livelli: congela([]), fonte: 'https://docs.novita.ai/api-reference/model-apis-llm-create-chat-completion', data: '2026-10-21' }),
    modelliDiRiserva: congela([
      congela({ id: 'qwen/qwen3-coder-30b-a3b-instruct', nome: 'Qwen3 Coder 30B', toolCalling: true,
        fonte: 'https://novita.ai/models/model-detail/qwen-qwen3-coder-30b-a3b-instruct', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'novita-ai',
    etichetta: 'Novita',
    descrizione: 'Models through Novita.',
    paginaChiavi: 'https://novita.ai/settings/key-management',
    wire: 'openai-chat',
    baseUrl: 'https://api.novita.ai/openai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['NOVITA_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.novita.ai/guides/llm-prompt-cache', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true, catalogoPubblico: true,
      // CLI-REQ-06, 17/09/2026 — catalogo pubblico: la chiave si prova solo generando.
      // Endpoint verificato il 17/09/2026 sull'esempio curl del fornitore:
      // POST https://api.novita.ai/openai/v1/chat/completions con `Authorization: Bearer <chiave>`.
      // ⛔ Modello: `meta-llama/llama-3.1-8b-instruct`, NON il `deepseek/deepseek-r1` dell'esempio
      //   curl di quella pagina. Rifatta la ricerca il 17/09: per lo slug nudo di R1 la scheda del
      //   modello non esiste più (esiste `…-deepseek-r1-0528`), e fonti terze danno il ritiro di R1
      //   ospitato nel luglio 2026 ⇒ un esempio di documentazione può sopravvivere al suo modello, e
      //   una prova su un modello ritirato non può MAI riuscire: a schermo sembrerebbe un guasto HTTP.
      //   Questo invece la sua scheda lo dà «Available Serverless» il 17/09/2026, a $0,02 per milione
      //   di token in ingresso — il più economico dei quattro — ed è istruito, non di ragionamento.
      // 401 = «The API key is missing, invalid, or expired» (https://docs.novita.ai/api-reference/basic-error-code).
      richiestaMinima: congela({ percorso: '/chat/completions',
        corpo: congela({ model: 'meta-llama/llama-3.1-8b-instruct', max_tokens: 1, stream: false, messages: congela([congela({ role: 'user', content: '.' })]) }),
        fonte: 'https://novita.ai/models/model-detail/meta-llama-llama-3.1-8b-instruct', data: '2026-09-17' }),
      fonte: 'https://docs.novita.ai/guides/llm-api', data: '2026-09-17' }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Nebius. Fonte HTTP: https://docs.tokenfactory.nebius.com/api-reference/inference/create-chat-completion
  nebius: congela({
    id: 'nebius',
    modelliDiRiserva: congela([
      congela({ id: 'openai/gpt-oss-120b', nome: 'GPT OSS 120B', toolCalling: true,
        fonte: 'https://nebius.com/services/token-factory', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'nebius',
    etichetta: 'Nebius',
    descrizione: 'Models through Nebius.',
    paginaChiavi: 'https://tokenfactory.nebius.com',
    wire: 'openai-chat',
    baseUrl: 'https://api.tokenfactory.nebius.com/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['NEBIUS_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.tokenfactory.nebius.com/api-reference/inference/create-chat-completion', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: null, ragionamento: 'effort',
      modelli: congela({}),
      fonte: 'https://docs.tokenfactory.nebius.com/api-reference/inference/create-chat-completion', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — xAI. Fonte HTTP: https://docs.x.ai/developers/rest-api-reference/inference/chat-completions
  xai: congela({
    id: 'xai',
    modelliDiRiserva: congela([
      congela({ id: 'grok-4.3', nome: 'Grok 4.3', toolCalling: true,
        fonte: 'https://docs.x.ai/developers/models/grok-4.3', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'xai',
    etichetta: 'xAI',
    descrizione: 'Models through xAI.',
    paginaChiavi: 'https://console.x.ai',
    wire: 'openai-chat',
    baseUrl: 'https://api.x.ai/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['XAI_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: 'prompt_cache_key' /* P1, docs.x.ai/developers/rest-api-reference/inference/chat-completions (21/10): «A stable cache key for best-effort sticky routing / prompt-cache hits across requests sharing a prompt prefix», «Plumbed to x-grok-conv-id» */, letturaUsage: congela(['prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache declared by the provider; no count: not measured.',
      fonte: 'https://docs.x.ai/developers/rest-api-reference/inference/chat-completions', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: 'max_completion_tokens', ragionamento: 'effort',
      modelli: congela({
        'grok-4.3': congela({ livelliRagionamento: congela(['none', 'low', 'medium', 'high', 'xhigh']), fonte: 'https://docs.x.ai/developers/models/grok-4.3', }),
        'grok-4.6': congela({ livelliRagionamento: congela(['low', 'medium', 'high', 'xhigh']), fonte: 'https://docs.x.ai/developers/models/grok-4.6', }),
      }),
      fonte: 'https://docs.x.ai/developers/rest-api-reference/inference/chat-completions', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Ollama Cloud. Fonte HTTP: https://docs.ollama.com/api/openai-compatibility
  'ollama-cloud': congela({
    id: 'ollama-cloud',
    modelliDiRiserva: congela([
      congela({ id: 'gpt-oss:20b', nome: 'GPT OSS 20B', toolCalling: true,
        fonte: 'https://ollama.com/library/gpt-oss', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'ollama-cloud',
    etichetta: 'Ollama Cloud',
    descrizione: 'Models through Ollama Cloud.',
    paginaChiavi: 'https://ollama.com/settings/keys',
    wire: 'openai-chat',
    baseUrl: 'https://ollama.com/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['OLLAMA_API_KEY']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    /* giro 6 della 324: lo stesso server di Ollama (openai/openai.go:32-39 e :636 del clone ollama-2026-10-21): solo `reasoning` */
    campiRifiutati: congela({ campi: congela(['reasoning_content']), fonte: 'https://github.com/ollama/ollama/blob/main/openai/openai.go', data: '2026-11-07' }),
    ragionamentoNeiMessaggi: congela({ campo: 'reasoning', fonte: 'https://github.com/ollama/ollama/blob/main/openai/openai.go', data: '2026-11-07' }),
    /* giro 7 della 324 (MEDIO del revisore 1): l'assistant in coda col solo pensiero NON lo prosegue. I renderer di Ollama chiudono il
       pensiero rimandato prima di generare (qwen3.5: «<think>» + Thinking + «</think>», model/renderers/qwen35.go:299-310; glm-4.7:
       «<think>» + Thinking + «</think>», renderers/glm47.go:79-80; deepseek3: renderers/deepseek3.go:115-140) e il parser ricomincia a pensare
       daccapo (parsers/qwen35.go:74-77, :245-253; parsers/glm47.go:12-20), clone ollama-2026-10-21. Solo harmony (gpt-oss) lo tiene
       (harmony/harmonyparser.go:79-90), ma il suo modello di prompt viaggia col modello e non è nel clone: niente lista per famiglia,
       `null` per tutto il fornitore (`prefillInCodaArriva`), la scala di oggi. Il ragionamento nella storia resta in `reasoning`. */
    prefillInCoda: congela({ prosegue: false, fonte: 'https://github.com/ollama/ollama/blob/main/model/renderers/qwen35.go', data: '2026-11-07' }),
    cache: congela({
      marcatore: null, letturaUsage: congela([]),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache count not documented; no data: not measured.',
      fonte: 'https://docs.ollama.com/api/openai-compatibility', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true, catalogoPubblico: true,
      // CLI-REQ-06, 17/09/2026 — catalogo pubblico: la chiave si prova solo generando.
      // Endpoint verificato il 17/09/2026: base https://ollama.com/v1, e la pagina di compatibilità
      // OpenAI elenca `max_tokens` e `stream` fra i campi accettati da /v1/chat/completions.
      // Modello: `gemma4:31b`. ⛔ NON `gpt-oss:20b`: sul cloud i nomi con `-cloud` valgono per l'app
      // e la CLI, mentre «for API requests to ollama.com, use the name returned by this list, such as
      // gemma4:31b» (https://docs.ollama.com/cloud, 17/09/2026) — `gemma4:31b` è l'unico nome che la
      // documentazione scrive per intero come modello cloud chiamabile via API.
      richiestaMinima: congela({ percorso: '/chat/completions',
        corpo: congela({ model: 'gemma4:31b', max_tokens: 1, stream: false, messages: congela([congela({ role: 'user', content: '.' })]) }),
        fonte: 'https://docs.ollama.com/cloud', data: '2026-09-17' }),
      fonte: 'https://docs.ollama.com/api/openai-compatibility', data: '2026-09-17' }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  // P-G, 12/09/2026 — Hugging Face. Fonte HTTP: https://huggingface.co/docs/inference-providers/tasks/chat-completion
  // Lo stesso account del portachiavi resta disponibile per i download. La chiave è obbligatoria per l'inferenza, non per scaricare modelli pubblici.
  huggingface: congela({
    id: 'huggingface',
    modelliDiRiserva: congela([
      congela({ id: 'openai/gpt-oss-20b', nome: 'GPT OSS 20B', toolCalling: true,
        fonte: 'https://huggingface.co/openai/gpt-oss-20b', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null,
    motivoAusiliario: 'No qualified auxiliary model for this provider.',
    modelsDevId: 'huggingface',
    etichetta: 'Hugging Face',
    descrizione: 'Inference, catalog and download of Hugging Face models.',
    paginaChiavi: 'https://huggingface.co/settings/tokens',
    wire: 'openai-chat',
    baseUrl: 'https://router.huggingface.co/v1',
    indirizzoModificabile: true,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['HF_TOKEN', 'HUGGINGFACE_HUB_TOKEN']) }),
    chiaveObbligatoria: true,
    formaIdModello: 'vendor/nome',
    oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null, letturaUsage: congela([]),
      scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache count not documented; no data: not measured.',
      fonte: 'https://huggingface.co/docs/inference-providers/tasks/chat-completion', data: '2026-09-12',
    }),
    richiestaCompatibile: congela({
      limiteUscita: null, ragionamento: 'effort',
      modelli: congela({}),
      fonte: 'https://huggingface.co/docs/inference-providers/tasks/chat-completion', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://models.dev/api.json', data: '2026-09-12' }),
    // Tempo massimo applicativo già adottato; non è una misura o una promessa del fornitore.
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null,
      conta: (c) => c?.data?.length, richiedeCatalogoValido: true, catalogoPubblico: true,
      // CLI-REQ-06, 17/09/2026 — catalogo pubblico: la chiave si prova solo generando.
      // Endpoint verificato il 17/09/2026 sull'esempio curl del router:
      // POST https://router.huggingface.co/v1/chat/completions con `Authorization: Bearer $HF_TOKEN`.
      // Modello: `openai/gpt-oss-120b` — è il modello della guida introduttiva del router, scritto
      // per intero in tutti e quattro gli esempi (Python, JS, fetch, curl). Senza suffisso di
      // instradamento il router sceglie da sé il fornitore più veloce, come dice quella pagina.
      // Con `max_tokens: 1` il costo è di un token di uscita: la taglia del modello non lo cambia.
      // Endpoint e modello vengono dalla STESSA pagina, quindi le due fonti coincidono: è un fatto,
      // non una scorciatoia — quella guida scrive entrambi nello stesso esempio curl.
      richiestaMinima: congela({ percorso: '/chat/completions',
        corpo: congela({ model: 'openai/gpt-oss-120b', max_tokens: 1, stream: false, messages: congela([congela({ role: 'user', content: '.' })]) }),
        fonte: 'https://huggingface.co/docs/inference-providers/index', data: '2026-09-17' }),
      fonte: 'https://huggingface.co/docs/inference-providers/index', data: '2026-09-17' }),
    destinazioneChat: true, telefono: true,
    credenziale: true,
    esecuzione: 'collegato',
  }),

  tencent: FORNITORE_TENCENT, // riga 286 dell'owner (02/12/2026): Tencent Hy diretto, in src/fornitori/tencent.mjs

  // P-J — INIZIO porte Anthropic terze. Fonti consultate il 12/09/2026.
  // L'AI SDK aggiunge /messages: /v1 fa parte della base, diversamente dall'SDK Python.
  'zai-anthropic': congela({
    id: 'zai-anthropic',
    etichetta: 'Z.AI (porta Anthropic)', etichettaChiave: 'server.provider.label.zaiAnthropic',
    descrizione: 'GLM models through the Z.AI coding plan endpoint.',
    paginaChiavi: 'https://z.ai/manage-apikey/apikey-list',
    wire: 'anthropic-messages',
    baseUrl: 'https://api.z.ai/api/anthropic/v1',
    fonte: 'https://docs.z.ai/devpack/tool/others', data: '2026-09-12',
    indirizzoModificabile: true,
    envIndirizzo: congela(['ZAI_ANTHROPIC_BASE_URL']),
    // La guida ufficiale usa ANTHROPIC_AUTH_TOKEN: Bearer, senza ereditare segreti Anthropic.
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['ZAI_ANTHROPIC_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/messages', modelli: null }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({
      marcatore: null,
      letturaUsage: congela(['cache_read_input_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['cache_creation_input_tokens', 'prompt_tokens_details.cache_write_tokens']),
      inclusiNelTotale: false, scontoDichiarato: null,
      etichetta: 'Cache: no counts in the response, not measured.',
      fonte: 'https://docs.z.ai/devpack/tool/others', data: '2026-09-12',
    }),
    // Nessun GET modelli documentato su questa porta: riserva esplicita, mai GET inventato.
    catalogo: congela({ fonte: 'fornitore', forma: 'anthropic-data', percorso: null, inUI: true }),
    prezzi: congela({ fonte: 'https://docs.z.ai/devpack/overview', data: '2026-09-12', nota: 'Access tied to the plan; call cost not measured.' }),
    ragionamento: congela({ livelli: congela(['low', 'high', 'max']), fonte: 'https://docs.z.ai/devpack/latest-model', data: '2026-10-05' }),
    modelliDiRiserva: congela([
      congela({ id: 'glm-5.3-flash', nome: 'GLM 5.3 Flash', toolCalling: true, fonte: 'https://docs.z.ai/devpack/latest-model', data: '2026-09-12' }),
      congela({ id: 'glm-5.3', nome: 'GLM 5.3', toolCalling: true, fonte: 'https://docs.z.ai/devpack/latest-model', data: '2026-09-12' }),
    ]),
    modelloAusiliario: null, motivoAusiliario: 'No qualified auxiliary model for this endpoint.',
    modelsDevId: 'zai-coding-plan',
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({
      attiva: false, auth: 'bearer', percorso: null, urlAssoluto: null, conta: () => null,
      // La sonda ordinaria non genera. La richiesta minima richiede consentiGenerazione: true.
      // CLI-REQ-06, 17/09/2026 — aggiunta la fonte del MODELLO: `fonte` qui sotto documenta
      // l'endpoint, e questa documenta `glm-5.3-flash`. Erano già due affermazioni distinte; solo
      // che una delle due non era scritta da nessuna parte.
      richiestaMinima: congela({ percorso: '/messages',
        corpo: congela({ model: 'glm-5.3-flash', max_tokens: 1, stream: false, messages: congela([congela({ role: 'user', content: '.' })]) }),
        fonte: 'https://docs.z.ai/devpack/latest-model', data: '2026-09-12' }),
      fonte: 'https://code.claude.com/docs/en/llm-gateway-connect', data: '2026-09-12',
    }),
    destinazioneChat: true, telefono: true, credenziale: true, esecuzione: 'collegato',
  }),
  // 12/09, review: P-I ha già `minimax` sul wire OpenAI (documentato come supportato): questa è la SECONDA porta, come `zai-anthropic`.
  'minimax-anthropic': congela({
    id: 'minimax-anthropic', etichetta: 'MiniMax (porta Anthropic)', etichettaChiave: 'server.provider.label.minimaxAnthropic',
    descrizione: 'MiniMax models through the Anthropic-compatible endpoint (international access).',
    paginaChiavi: 'https://platform.minimax.io/user-center/basic-information/interface-key',
    wire: 'anthropic-messages', baseUrl: 'https://api.minimax.io/anthropic/v1',
    fonte: 'https://platform.minimax.io/docs/api-reference/text-anthropic-api', data: '2026-09-12',
    indirizzoModificabile: true, envIndirizzo: congela(['MINIMAX_BASE_URL']),
    auth: congela({ tipo: 'header', header: 'x-api-key', nomeVariabile: congela(['MINIMAX_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/messages', modelli: '/models' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({
      marcatore: 'cache_control',
      letturaUsage: congela(['cache_read_input_tokens', 'prompt_tokens_details.cached_tokens']),
      scritturaUsage: congela(['cache_creation_input_tokens', 'prompt_tokens_details.cache_write_tokens']),
      inclusiNelTotale: false, scontoDichiarato: null,
      etichetta: 'Cache declared; no counts in the response, not measured.',
      fonte: 'https://platform.minimax.io/docs/api-reference/anthropic-api-compatible-cache', data: '2026-09-12',
    }),
    catalogo: congela({ fonte: 'fornitore', forma: 'anthropic-data', percorso: '/models', inUI: true }),
    prezzi: congela({ fonte: 'https://platform.minimax.io/docs/guides/pricing-paygo', data: '2026-09-12', valuta: 'USD', unita: 'million tokens' }),
    modelliDiRiserva: congela([
      /* S6 della 0.2.4 (18/11/2026): M2.5 «deprecated» su models.dev; M3.1 Flash costa la metà su ogni voce (vedi `minimax` sopra). */
      congela({ id: 'MiniMax-M3.1-Flash', nome: 'MiniMax M3.1 Flash', toolCalling: true, fonte: 'https://models.dev/api.json', data: '2026-11-18' }),
      congela({ id: 'MiniMax-M3', nome: 'MiniMax M3', toolCalling: true, fonte: 'https://platform.minimax.io/docs/api-reference/text-anthropic-api', data: '2026-09-12' }),
    ]),
    // 18/11/2026 — il più economico vivo con gli attrezzi, anche in lettura cache (models.dev api.json del 18/11).
    modelloAusiliario: 'MiniMax-M3.1-Flash', modelsDevId: 'minimax',
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'x-api-key', percorso: '/models', urlAssoluto: null, conta: c => c?.data?.length, richiedeCatalogoValido: true,
      fonte: 'https://platform.minimax.io/docs/api-reference/models/anthropic/list-models', data: '2026-09-12' }),
    destinazioneChat: true, telefono: true, credenziale: true, esecuzione: 'collegato',
  }),
  // P-J — FINE porte Anthropic terze.
  // P-K — inizio: contratti ufficiali e fonti consultati il 12/09/2026, nessuna chiamata cloud.
  azure: congela({
    id: 'azure', etichetta: 'Azure AI Foundry', descrizione: 'Models of your own Azure resource.',
    paginaChiavi: 'https://ai.azure.com', wire: 'openai-chat', baseUrl: '', indirizzoModificabile: true,
    envIndirizzo: congela(['AZURE_OPENAI_ENDPOINT', 'AZURE_FOUNDRY_BASE_URL']),
    auth: congela({ tipo: 'header', header: 'api-key', nomeVariabile: congela(['AZURE_OPENAI_API_KEY', 'AZURE_FOUNDRY_API_KEY']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    cloud: congela({ tipo: 'azure', versione: 'v1',
      /* P1 della ricognizione (21/10/2026), learn.microsoft.com/en-us/rest/api/microsoft-foundry/azureopenai/chat (v1): `max_tokens`
         «is now deprecated in favor of `max_completion_tokens`, and is not compatible with o1 series models» */
      limiteUscita: 'max_completion_tokens', campi: congela(['endpointRisorsa', 'versioneApi']),
      fonte: 'https://learn.microsoft.com/en-us/azure/foundry/openai/api-version-lifecycle', data: '2026-09-12',
      nota: 'Choose the name of the deployment in your resource. A model in the catalog is not a deployment.', notaChiave: 'server.provider.cloudNote.azure' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']), scritturaUsage: congela([]),
      inclusiNelTotale: true, scontoDichiarato: null, etichetta: 'Cache without a count: not measured.',
      fonte: 'https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/prompt-caching', data: '2026-09-12' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true,
      riservaConfigurazione: 'Deployment names belong to the resource: there is no universal fallback.' }),
    modelliDiRiserva: congela([]), modelloAusiliario: null, modelsDevId: null,
    prezzi: congela({ fonte: 'nessuna' }), limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'header', percorso: '/models', urlAssoluto: null, conta: c => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: false, credenziale: true, esecuzione: 'collegato',
  }),
  bedrock: congela({
    id: 'bedrock', etichetta: 'Amazon Bedrock', descrizione: 'Models available in the chosen region.',
    paginaChiavi: 'https://console.aws.amazon.com/bedrock', wire: 'openai-chat', baseUrl: '', indirizzoModificabile: true,
    envIndirizzo: congela(['BEDROCK_OPENAI_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['AWS_BEARER_TOKEN_BEDROCK']) }),
    chiaveObbligatoria: true, formaIdModello: 'nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: '/models' }),
    cloud: congela({ tipo: 'bedrock', versione: 'v1', campi: congela(['regione']),
      fonte: 'https://docs.aws.amazon.com/bedrock/latest/userguide/inference-chat-completions-mantle.html', data: '2026-09-12',
      nota: 'Use an Amazon Bedrock key. The available models depend on the region and on the access you have.', notaChiave: 'server.provider.cloudNote.bedrock' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens', 'cacheReadInputTokens']),
      scritturaUsage: congela(['prompt_tokens_details.cache_write_tokens', 'cacheWriteInputTokens']), inclusiNelTotale: true, scontoDichiarato: null,
      etichetta: 'Cache without a count: not measured.', fonte: 'https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_TokenUsage.html', data: '2026-09-12' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'openai-data', percorso: '/models', inUI: true,
      riservaConfigurazione: 'List limited to the compatible models returned by the chosen region.' }),
    modelliDiRiserva: congela([]), modelloAusiliario: null, modelsDevId: null,
    prezzi: congela({ fonte: 'nessuna' }), limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: true, auth: 'bearer', percorso: '/models', urlAssoluto: null, conta: c => c?.data?.length, richiedeCatalogoValido: true }),
    destinazioneChat: true, telefono: false, credenziale: true, esecuzione: 'collegato',
  }),
  vertex: congela({
    id: 'vertex', etichetta: 'Google Vertex AI', descrizione: 'Models of the chosen project and region.',
    paginaChiavi: 'https://console.cloud.google.com/vertex-ai', wire: 'openai-chat', baseUrl: '', indirizzoModificabile: true,
    envIndirizzo: congela(['VERTEX_OPENAI_BASE_URL']),
    auth: congela({ tipo: 'bearer', header: 'Authorization', nomeVariabile: congela(['VERTEX_ACCESS_TOKEN']) }),
    chiaveObbligatoria: true, formaIdModello: 'vendor/nome', oauth: null,
    endpoint: congela({ chat: '/chat/completions', modelli: null }),
    cloud: congela({ tipo: 'vertex', versione: 'v1',
      /* P1 della ricognizione (21/10/2026), docs.cloud.google.com/gemini-enterprise-agent-platform/models/start/openai: `reasoning_effort`
         «minimal», «low», «medium» o «high» (diventano `thinking_level` su Gemini 3); il resto non è documentato */
      livelliRagionamento: congela(['minimal', 'low', 'medium', 'high']), campi: congela(['progetto', 'regione']),
      fonte: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/samples/generativeaionvertexai-gemini-chat-completions-non-streaming', data: '2026-09-12',
      nota: 'Enter a temporary access token you already got from Google. It must be replaced when it expires; automatic renewal is not connected. The catalog cannot be checked from this connection.', notaChiave: 'server.provider.cloudNote.vertex' }),
    streaming: 'dichiarato', toolCalling: 'dichiarato',
    cache: congela({ marcatore: null, letturaUsage: congela(['prompt_tokens_details.cached_tokens']), scritturaUsage: congela([]), inclusiNelTotale: true,
      scontoDichiarato: null, etichetta: 'Cache without a count: not measured.', fonte: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/multimodal/call-vertex-using-openai-library', data: '2026-09-12' }),
    catalogo: congela({ fonte: 'fornitore', forma: 'configurazione', percorso: null, inUI: true,
      riservaConfigurazione: 'No documented OpenAI catalog; choose the model enabled in the project.' }),
    modelliDiRiserva: congela([]), modelloAusiliario: null, modelsDevId: null,
    prezzi: congela({ fonte: 'nessuna' }), limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: true }),
    sonda: congela({ attiva: false, auth: 'bearer', percorso: null, urlAssoluto: null, conta: () => null }),
    destinazioneChat: true, telefono: false, credenziale: true, esecuzione: 'collegato',
  }),
  // P-K — fine

  // ── Il motore locale llama-server — nessuna credenziale su disco, mai ───────────────────────
  local: congela({
    id: 'local',
    // P-F, 12/09/2026: scoperta locale, nessuna inferenza sui modelli installati.
    modelliDiRiserva: null,
    modelloAusiliario: null,
    modelsDevId: null,
    etichetta: 'Motore locale (llama.cpp)', etichettaChiave: 'server.provider.label.localEngine',
    descrizione: 'The llama-server supervisor on this computer.',
    paginaChiavi: null,
    wire: 'locale',
    baseUrl: null,               // lo decide il supervisore, e non esce di lì
    indirizzoModificabile: false,
    envIndirizzo: congela([]),
    /*
     * ⛔⛔ LA CHIAVE È EFFIMERA E NON ESISTE SU DISCO: `randomBytes(32)` a ogni avvio, passata come
     *   `--api-key` dal supervisore, che `status()` NON espone — quella risposta finisce nel
     *   browser. Misurato costruendo l'URL a mano: HTTP 401 «Invalid API Key» in 4 ms.
     *   ⇒ `credenziale: false`: questo fornitore non compare nel portachiavi, e non deve.
     */
    auth: congela({ tipo: 'effimera', header: 'Authorization', nomeVariabile: congela([]) }),
    chiaveObbligatoria: false,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/v1/chat/completions', modelli: null }),
    streaming: 'osservato',
    toolCalling: 'osservato',
    cache: congela({ marcatore: null, letturaUsage: congela([]), scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null }),
    catalogo: congela({ fonte: 'runtime-locale', forma: null, percorso: null, inUI: false }),
    prezzi: congela({ fonte: 'nessuna' }),
    limiti: congela({ timeoutPredefinitoSecondi: 60, tempoMassimoModificabile: false }),
    sonda: congela({ attiva: false, auth: 'nessuna', percorso: null, urlAssoluto: null, conta: () => null }),
    destinazioneChat: true, telefono: false,
    credenziale: false,
    esecuzione: 'motore locale',
  }),

  /*
   * ── Il motore locale DELL'APP che ospita r4 (il telefono) — 18/10/2026, contratto con la sessione mobile ─────────────────
   *   Il modello è già aperto dall'app; r4 gli parla su un socket Unix privato con una chiave per avvio, spinta dall'app
   *   (`accesso-locale-ospite.mjs`). Stesso protocollo di `local`, quindi stesso wire; la chiave non è sul disco e non entra nel
   *   portachiavi, come quella di llama-server. ⛔ Sta DOPO `local`: `idPerWire('locale')[0]` è il supervisore del PC
   *   (`session-registry.mjs`, FONTE_DEL_SUPERVISORE_LOCALE).
   */
  'locale-ospite': congela({
    id: 'locale-ospite',
    modelliDiRiserva: null,
    modelloAusiliario: null,
    modelsDevId: null,
    etichetta: 'On this device', etichettaChiave: 'server.provider.label.guestEngine',
    descrizione: 'The model the app has open, reached through its private socket.',
    paginaChiavi: null,
    wire: 'locale',
    baseUrl: null,               // un socket dell'app, non un indirizzo
    /* Decisione 330 (giro 3, punto 6c, la parte del telefono): l'app NON usa llama.rn ma llama.cpp col suo JNI, e il servizio del motore
       ospite chiede il prompt senza continuazione (`TalosMotoreOspiteServizio.java:289`, `chatPrompt` a tre argomenti ⇒ `continua` falso
       ⇒ `talos_llama_jni.cpp:3644-3646`, `add_generation_prompt` vero e `continue_final_message` NONE, i valori di serie di
       `common/chat.h:266-267`). Quindi un assistant in coda non si prosegue: apre un turno nuovo dopo un assistant vuoto. Come Hermes
       (`agent/turn_request_assembly.py:178-187`) si toglie, e niente continuazione: la scala di oggi. llama-server del PC (`local`) sì. */
    prefillInCoda: congela({ prosegue: false, fonte: 'https://github.com/ggml-org/llama.cpp/blob/master/common/chat.h', data: '2026-11-12' }),
    indirizzoModificabile: false,
    envIndirizzo: congela([]),
    auth: congela({ tipo: 'effimera', header: 'Authorization', nomeVariabile: congela([]) }),
    chiaveObbligatoria: false,
    formaIdModello: 'nome',
    oauth: null,
    endpoint: congela({ chat: '/v1/chat/completions', modelli: null }),
    streaming: 'dichiarato',
    toolCalling: 'dichiarato',
    cache: congela({ marcatore: null, letturaUsage: congela([]), scritturaUsage: congela([]), inclusiNelTotale: true, scontoDichiarato: null }),
    catalogo: congela({ fonte: 'runtime-locale', forma: null, percorso: null, inUI: false }),
    prezzi: congela({ fonte: 'nessuna' }),
    /* il tempo alla PRIMA risposta: sulla CPU del telefono il prefill va a ~109 token/s (misure del Pad, 18/10), quindi 16k di
       contesto sono ~150 s prima del primo byte se l'app non manda subito gli header */
    limiti: congela({ timeoutPredefinitoSecondi: 300, tempoMassimoModificabile: false }),
    sonda: congela({ attiva: false, auth: 'nessuna', percorso: null, urlAssoluto: null, conta: () => null }),
    destinazioneChat: true, telefono: true,
    credenziale: false,
    esecuzione: 'motore locale',
  }),
});

export { ProviderRegistryError };

/**
 * Controlla che ogni record sia dicibile. Gira all'import: un registro rotto non deve arrivare
 * a una sessione viva, deve rompere il processo mentre qualcuno sta ancora guardando.
 *
 * ⛔ Il verso contrario è provato nel test: un record con `wire` inventato, una destinazione di
 *   chat senza `wire`, una capacità con un booleano al posto dei tre stati — tutti e tre devono
 *   LANCIARE, non degradare.
 */
/** Le forme del ragionamento che il traduttore sa scrivere (21/10/2026: together, reasoning_effort a radice, enable_thinking). */
export const FORMATI_RAGIONAMENTO = Object.freeze(['thinking', 'together', 'reasoning_effort', 'enable_thinking']);

/** I parametri che un profilo può fissare su ogni richiesta (`parametriFissi`, 21/10/2026): booleani documentati dal fornitore. */
export const PARAMETRI_FISSI_AMMESSI = Object.freeze(['reasoning_split']);

/** I campi che il traduttore sa togliere per un fornitore rigido (`campiRifiutati`, 21/10/2026). */
export const CAMPI_RIFIUTABILI = Object.freeze(['reasoning_content', 'cache_control', 'stream_options']);

export function verificaRegistro(registro = REGISTRO_FORNITORI) {
  const visti = new Set();
  for (const [chiave, record] of Object.entries(registro)) {
    const dove = `provider ${chiave}`;
    if (!record || typeof record !== 'object') throw new ProviderRegistryError(`${dove}: record missing`);
    if (record.id !== chiave) throw new ProviderRegistryError(`${dove}: id "${record.id}" differs from the key`);
    if (!/^[a-z][a-z0-9-]{0,31}$/u.test(record.id)) throw new ProviderRegistryError(`${dove}: id cannot be used as a source prefix`);
    if (visti.has(record.id)) throw new ProviderRegistryError(`${dove}: duplicate id`);
    visti.add(record.id);
    if (typeof record.etichetta !== 'string' || record.etichetta.trim() === '') throw new ProviderRegistryError(`${dove}: label missing`);
    if (record.destinazioneChat === true && !WIRE.includes(record.wire)) throw new ProviderRegistryError(`${dove}: unknown wire "${record.wire}" on a chat destination`);
    if (record.destinazioneChat !== true && record.wire !== null && !WIRE.includes(record.wire)) throw new ProviderRegistryError(`${dove}: unknown wire "${record.wire}"`);
    // giudice v3073: il segno è facoltativo (assente = non sul telefono); se c'è, è vero o falso
    if (record.telefono !== undefined && typeof record.telefono !== 'boolean') throw new ProviderRegistryError(`${dove}: telefono must be true or false`);
    if (!AUTH.includes(record.auth?.tipo)) throw new ProviderRegistryError(`${dove}: unknown auth "${record.auth?.tipo}"`);
    if (!Array.isArray(record.auth?.nomeVariabile)) throw new ProviderRegistryError(`${dove}: nomeVariabile must be a list`);
    if (!['vendor/nome', 'nome'].includes(record.formaIdModello)) throw new ProviderRegistryError(`${dove}: unknown formaIdModello`);
    for (const capacita of ['streaming', 'toolCalling']) {
      if (!STATI_CAPACITA.includes(record[capacita])) throw new ProviderRegistryError(`${dove}: ${capacita} must be one of the three states, not "${record[capacita]}"`);
    }
    if (!Array.isArray(record.cache?.letturaUsage)) throw new ProviderRegistryError(`${dove}: cache.letturaUsage must be a list of paths`);
    if (typeof record.cache?.inclusiNelTotale !== 'boolean') throw new ProviderRegistryError(`${dove}: cache.inclusiNelTotale must say whether the total includes them`);
    if (record.credenziale === true && record.auth.tipo === 'effimera') throw new ProviderRegistryError(`${dove}: an ephemeral credential cannot live in the keychain`);
    /* ⛔ Una destinazione di chat DEVE sapere dove bussare, tranne il locale (lo sa il supervisore). */
    // P-L · entrambi i processi hanno un proprietario locale, senza base URL pubblica.
    if (record.destinazioneChat === true && !['locale', 'acp'].includes(record.wire) && (typeof record.baseUrl !== 'string' || !record.endpoint?.chat)) {
      throw new ProviderRegistryError(`${dove}: chat destination without an address or an endpoint`);
    }
    // P-L · fine controllo destinazione.
    if (record.sonda?.attiva === true && !record.sonda.percorso && !record.sonda.urlAssoluto) {
      throw new ProviderRegistryError(`${dove}: active probe without an address to call`);
    }
    if (record.sonda?.dallaRadice !== undefined && (record.sonda.dallaRadice !== true
      || !/^\/(?!\/)/u.test(record.sonda.percorso ?? '') || /[\\\s]/u.test(record.sonda.percorso)
      || record.sonda.urlAssoluto)) {
      throw new ProviderRegistryError(`${dove}: invalid probe path relative to the origin`);
    }
    /*
     * CLI-REQ-06, 17/09/2026 — la richiesta minima è l'unica cosa nel registro che COSTA: è una
     * generazione vera, pagata da chi ha salvato la chiave. Fino a oggi nessuno la controllava —
     * `zai-anthropic` la dichiarava dal 12/09 e `verificaRegistro` l'avrebbe accettata con
     * `max_tokens: 4000`, con dieci messaggi o con un modello inventato, senza un rosso.
     *
     * ⛔ Quindi si controlla quello che determina il costo (un token, un messaggio, niente flusso)
     *   e quello che rende la spesa giustificabile (fonte datata da cui viene il modello). Il verso
     *   contrario è provato: ognuno di questi campi storto deve LANCIARE.
     */
    if (record.sonda?.richiestaMinima !== undefined) {
      const m = record.sonda.richiestaMinima;
      const c = m?.corpo;
      if (!m || typeof m.percorso !== 'string' || !/^\/(?!\/)[^\s\\]*$/u.test(m.percorso)
        || !c || typeof c !== 'object'
        || typeof c.model !== 'string' || !c.model.trim()
        || c.max_tokens !== 1 || c.stream !== false
        || !Array.isArray(c.messages) || c.messages.length !== 1
        || c.messages[0]?.role !== 'user' || typeof c.messages[0]?.content !== 'string' || !c.messages[0].content.trim()
        || Object.keys(c).some(k => !['model', 'max_tokens', 'stream', 'messages'].includes(k))) {
        throw new ProviderRegistryError(`${dove}: the minimal request must be ONE one-token generation, with no other fields`);
      }
      // Il wire decide come si convalida la risposta: senza uno dei due la sonda non saprebbe leggerla.
      if (!['openai-chat', 'anthropic-messages'].includes(record.wire)) {
        throw new ProviderRegistryError(`${dove}: minimal request on a wire the probe cannot validate`);
      }
      /*
       * ⛔ DUE fonti, e il cancello dice esattamente quali: `sonda.fonte` per l'ENDPOINT,
       *   `richiestaMinima.fonte` per il MODELLO. Nella prima stesura ce n'era una sola e il
       *   messaggio prometteva «per l'endpoint e il modello»: per DeepInfra quella fonte
       *   documentava solo l'endpoint (la pagina usa un altro id negli esempi) ⇒ il cancello
       *   dichiarava più di ciò che controllava, che è il modo più silenzioso di mentire.
       */
      const datata = (f, d) => typeof f === 'string' && f.startsWith('https://') && /^\d{4}-\d{2}-\d{2}$/u.test(d ?? '');
      if (!datata(record.sonda.fonte, record.sonda.data)) {
        throw new ProviderRegistryError(`${dove}: minimal request without a dated source for the endpoint`);
      }
      if (!datata(m.fonte, m.data)) {
        throw new ProviderRegistryError(`${dove}: minimal request without a dated source for the model`);
      }
    }
    if (record.richiestaCompatibile !== undefined) {
      const p = record.richiestaCompatibile;
      if (!p || ![null, 'max_completion_tokens'].includes(p.limiteUscita) || ![null, 'effort', 'thinking', 'enable_thinking'].includes(p.ragionamento)
        || (p.rimandaRagionamento !== undefined && p.rimandaRagionamento !== true)
        || (p.soloModelliElencati !== undefined && (p.soloModelliElencati !== true || p.ragionamento !== 'effort'))
        || (p.chiamateParallele !== undefined && (typeof p.chiamateParallele?.attiva !== 'boolean' || typeof p.chiamateParallele.fonte !== 'string'
          || !p.chiamateParallele.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(p.chiamateParallele.data ?? '')))
        || (p.conservaRagionamento !== undefined && (p.ragionamento !== 'enable_thinking' || p.conservaRagionamento?.forma !== 'preserve_thinking'
          || !Array.isArray(p.conservaRagionamento.modelli) || p.conservaRagionamento.modelli.some(id => !Object.hasOwn(p.modelli ?? {}, id))
          || typeof p.conservaRagionamento.fonte !== 'string' || !p.conservaRagionamento.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(p.conservaRagionamento.data ?? '')))
        || (p.parametriFissi !== undefined && (!p.parametriFissi || typeof p.parametriFissi !== 'object' || Array.isArray(p.parametriFissi)
          || Object.entries(p.parametriFissi).some(([k, v]) => !PARAMETRI_FISSI_AMMESSI.includes(k) || typeof v !== 'boolean')))
        || !p.modelli || typeof p.modelli !== 'object' || Array.isArray(p.modelli)
        || typeof p.fonte !== 'string' || !p.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(p.data ?? '')) {
        throw new ProviderRegistryError(`${dove}: compatibility profile without a contract or a dated source`);
      }
      for (const m of Object.values(p.modelli)) {
        if (!m || !Array.isArray(m.livelliRagionamento) || (!m.livelliRagionamento.length && !m.thinking)
          || new Set(m.livelliRagionamento).size !== m.livelliRagionamento.length
          || m.livelliRagionamento.some(l => !['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'default'].includes(l))
          || (m.strumentiConFormato !== undefined && typeof m.strumentiConFormato !== 'boolean')) {
          throw new ProviderRegistryError(`${dove}: invalid model quirks`);
        }
        if (['thinking', 'enable_thinking'].includes(p.ragionamento)) {
          const t = m.thinking;
          /* 21/10/2026: i livelli convivono col controllo `thinking` solo per un modello che ragiona SEMPRE e non ha l'interruttore
             (`attivo: null`, kimi-k3): lì lo sforzo è l'unica leva, e i due campi insieme danno 400 su Moonshot */
          if (!t || (m.livelliRagionamento.length && (t.attivo !== null || p.ragionamento !== 'thinking')) || typeof t.disattivabile !== 'boolean' || typeof t.predefinito !== 'boolean'
            || (p.ragionamento === 'enable_thinking' ? t.attivo !== true : ![null, 'enabled', 'adaptive'].includes(t.attivo))
            || (t.attivo === null && t.disattivabile) || (!t.disattivabile && !t.predefinito)
            || (t.conserva !== undefined && (t.conserva !== 'all' || t.attivo !== 'enabled'))
            || (t.soloStreaming !== undefined && typeof t.soloStreaming !== 'boolean')
            || ['temperaturaServer', 'sceltaObbligata', 'sceltaForzataConThinking'].some(k => m[k] !== undefined && typeof m[k] !== 'boolean')) {
            throw new ProviderRegistryError(`${dove}: invalid reasoning control`);
          }
        } else if (m.thinking !== undefined) {
          throw new ProviderRegistryError(`${dove}: reasoning control without a format`);
        }
      }
    }
    for (const campo of ['modelliDiRiserva', 'modelloAusiliario']) {
      if (!Object.hasOwn(record, campo)) throw new ProviderRegistryError(`${dove}: ${campo} must be declared`);
    }
    if (record.destinazioneChat && record.catalogo?.fonte === 'fornitore') {
      // P-K — una distribuzione/abilitazione dell'owner non si inventa come riserva pubblica.
      const riservaCloud = record.cloud?.tipo === record.id && ['azure', 'bedrock', 'vertex'].includes(record.id)
        && typeof record.catalogo.riservaConfigurazione === 'string' && record.catalogo.riservaConfigurazione.trim().length > 0;
      if (!Array.isArray(record.modelliDiRiserva) || (!record.modelliDiRiserva.length && !riservaCloud)) throw new ProviderRegistryError(`${dove}: empty remote fallback`);
      if (riservaCloud && (record.modelliDiRiserva.length || record.modelloAusiliario !== null || record.modelsDevId !== null)) throw new ProviderRegistryError(`${dove}: cloud catalog mixed up with a public fallback`);
      // P-K — fine
      const riserveViste = new Set();
      for (const m of record.modelliDiRiserva) {
        if (!m || typeof m.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/u.test(m.id) || riserveViste.has(m.id)
          || typeof m.nome !== 'string' || !m.nome.trim() || m.toolCalling !== true
          || typeof m.fonte !== 'string' || !m.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(m.data ?? '')) {
          throw new ProviderRegistryError(`${dove}: fallback without an identity, tools or a dated source`);
        }
        riserveViste.add(m.id);
      }
      if (record.modelloAusiliario !== null && !riserveViste.has(record.modelloAusiliario)) throw new ProviderRegistryError(`${dove}: auxiliary model outside the declared fallback`);
    } else if (record.modelliDiRiserva !== null || record.modelloAusiliario !== null) {
      throw new ProviderRegistryError(`${dove}: local and download providers must declare a null fallback and auxiliary`);
    }
    if (record.modelliNoti !== undefined) {
      if (!Array.isArray(record.modelliNoti)) throw new ProviderRegistryError(`${dove}: modelliNoti must be a list`);
      const modelliVisti = new Set();
      for (const modello of record.modelliNoti) {
        if (!modello?.id || modelliVisti.has(modello.id) || !modello.nome || !modello.fonte || !/^\d{4}-\d{2}-\d{2}$/u.test(modello.data ?? '')) throw new ProviderRegistryError(`${dove}: model without an identity or a dated source`);
        modelliVisti.add(modello.id);
        if (!Number.isSafeInteger(modello.contextLength) || modello.contextLength <= 0 || !Number.isSafeInteger(modello.maxOutputTokens) || modello.maxOutputTokens <= 0) throw new ProviderRegistryError(`${dove}: invalid model limits`);
        if (['ingresso', 'cache', 'uscita'].some(k => typeof modello.prezzi?.[k] !== 'number' || !Number.isFinite(modello.prezzi[k]) || modello.prezzi[k] < 0)) throw new ProviderRegistryError(`${dove}: invalid model prices`);
        if (!Array.isArray(modello.ragionamento?.livelli) || modello.ragionamento.livelli.some(l => !record.ragionamento?.livelli?.includes(l)) || !Array.isArray(modello.ragionamento.thinking) || modello.ragionamento.thinking.some(t => !['enabled', 'disabled'].includes(t))) throw new ProviderRegistryError(`${dove}: invalid reasoning options`);
        if (modello.ragionamento.livelloPredefinito !== undefined && !modello.ragionamento.livelli.includes(modello.ragionamento.livelloPredefinito)) throw new ProviderRegistryError(`${dove}: the model default reasoning level is not one of its levels`);
      }
    }
    if (record.ragionamento?.formato !== undefined && !FORMATI_RAGIONAMENTO.includes(record.ragionamento.formato)) {
      throw new ProviderRegistryError(`${dove}: unknown reasoning format`);
    }
    if (record.ragionamento?.livelloPredefinito !== undefined && !record.ragionamento.livelli?.includes(record.ragionamento.livelloPredefinito)) {
      throw new ProviderRegistryError(`${dove}: the default reasoning level is not one of the documented levels`);
    }
    if (record.ragionamento?.rimandaRagionamento !== undefined && record.ragionamento.rimandaRagionamento !== true) {
      throw new ProviderRegistryError(`${dove}: rimandaRagionamento is either true or absent`);
    }
    const conserva = record.ragionamento?.conservaRagionamento;
    if (conserva !== undefined && (record.ragionamento.formato !== 'thinking' || conserva?.forma !== 'clear_thinking'
      || (conserva.diSerie !== undefined && (!Array.isArray(conserva.diSerie) || conserva.diSerie.some(id => !record.modelliNoti?.some(m => m.id === id))))
      || typeof conserva.fonte !== 'string' || !conserva.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(conserva.data ?? ''))) {
      throw new ProviderRegistryError(`${dove}: keeping past reasoning needs the thinking format and a dated source`);
    }
    if (record.instradamento !== undefined && (record.instradamento?.campo !== 'session_id' || typeof record.instradamento.fonte !== 'string'
      || !record.instradamento.fonte.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/u.test(record.instradamento.data ?? ''))) {
      throw new ProviderRegistryError(`${dove}: the routing key field must be known, with a dated source`);
    }
    if (record.idChiamate !== undefined && (record.idChiamate?.forma !== 'alfanumerico-9' || !record.idChiamate.fonte || !/^\d{4}-\d{2}-\d{2}$/u.test(record.idChiamate.data ?? ''))) {
      throw new ProviderRegistryError(`${dove}: tool call id shape must be known, with a dated source`);
    }
    if (record.ragionamentoNeiMessaggi !== undefined && (record.ragionamentoNeiMessaggi?.campo !== 'reasoning' || !record.ragionamentoNeiMessaggi.fonte
      || !/^\d{4}-\d{2}-\d{2}$/u.test(record.ragionamentoNeiMessaggi.data ?? ''))) {
      throw new ProviderRegistryError(`${dove}: the reasoning field in messages must be known, with a dated source`);
    }
    if (record.campiRifiutati !== undefined) {
      const { campi, fonte, data } = record.campiRifiutati ?? {};
      if (!Array.isArray(campi) || campi.length === 0 || campi.some(c => !CAMPI_RIFIUTABILI.includes(c)) || !fonte || !/^\d{4}-\d{2}-\d{2}$/u.test(data ?? '')) {
        throw new ProviderRegistryError(`${dove}: rejected fields must be known fields with a dated source`);
      }
    }
    if (record.prefillInCoda !== undefined) { // decisione 330: chi non prosegue l'assistant in coda lo dichiara con la fonte
      const { prosegue, fonte, data } = record.prefillInCoda ?? {};
      if (prosegue !== false || !fonteHttpsVera(fonte) || !giornoDelCalendario(data)) {
        throw new ProviderRegistryError(`${dove}: a trailing assistant declaration must say it is not continued, with a dated source`);
      }
    }
    const ignoti = record.ragionamento?.modelliIgnoti;
    if (ignoti !== undefined && (!Array.isArray(ignoti?.livelli) || ignoti.livelli.some(l => !record.ragionamento.livelli?.includes(l)) || !Array.isArray(ignoti.thinking) || ignoti.thinking.some(t => !['enabled', 'disabled'].includes(t)))) {
      throw new ProviderRegistryError(`${dove}: invalid reasoning options for unknown models`);
    }
  }
  return true;
}

/*
 * ⛔ CLI-REQ-06, 17/09/2026 — QUANDO gira questo controllo, misurato e non ricordato.
 *
 * La revisione chiedeva di scrivere che «gira solo nei test, protegge la CI e non il runtime».
 * **Non è così, e l'ho verificato prima di scriverlo.** Questa chiamata sta al livello più alto del
 * modulo: si esegue a ogni `import` di `provider-registry.mjs`, quindi anche dentro il server vivo,
 * una volta sola, prima che qualunque altro codice possa leggere un record.
 *
 * Prova: mettendo `max_tokens: 2` nella richiesta minima di DeepInfra, il processo è morto
 * all'IMPORT con `ProviderRegistryError` — nessun test era ancora partito, e il file di prova è
 * fallito come file, non come test. Un registro rotto non arriva a una sessione viva: rompe il
 * processo mentre qualcuno sta ancora guardando, che è ciò che il commento della funzione promette.
 *
 * ⇒ Il cancello della richiesta minima protegge la CI **e** l'avvio del prodotto. Non protegge
 *   invece ciò che il registro non può sapere: che un modello sia ancora servito oggi. Quello lo
 *   dicono solo le fonti datate, e le rilegge una persona.
 */
verificaRegistro();

/** Tutti gli id, nell'ordine di dichiarazione. */
export const ID_FORNITORI = Object.freeze(Object.keys(REGISTRO_FORNITORI));

/** @returns {object|null} il record, o `null` se l'id non esiste. ⛔ Mai un ripiego inventato. */
export function fornitore(id) {
  return Object.hasOwn(REGISTRO_FORNITORI, id) ? REGISTRO_FORNITORI[id] : null;
}

/** Id upstream, senza prefisso di destinazione; nessuna selezione o chiamata implicita.
 * La compattazione futura deve qualificare questo esatto modello dal vivo: CTX_NATIVE_UNQUALIFIED.
 */
export function modelloAusiliarioPer(fornitoreId) {
  return fornitore(fornitoreId)?.modelloAusiliario ?? null;
}

/** Proiezione del solo registro nel contratto del selettore: nessun prezzo o limite inventato. */
export function catalogoDiRiservaPer(fornitoreId) {
  const record = fornitore(fornitoreId);
  if (!record?.modelliDiRiserva?.length) return null;
  const dataRiserva = record.modelliDiRiserva.map(m => m.data).sort().at(-1);
  const [anno, mese, giorno] = dataRiserva.split('-');
  const motivo = `catalog unreachable: fallback list of ${anno}-${mese}-${giorno}`;
  const metadati = { fonte: 'riserva', motivo, dataRiserva, aggiornatoAlle: null,
    verificatoAlle: null, etaCacheMs: null, daCache: false, fallbackRete: true, avvisi: [] };
  const modelli = record.modelliDiRiserva.map(m => ({
    id: record.id === 'openrouter' ? m.id : `${record.id}:${m.id}`,
    modelId: m.id, provider: record.id === 'openrouter' ? m.id.split('/')[0] : record.id,
    nome: m.nome, alias: false, contextLength: null, maxOutputTokens: null, maxInputTokens: null,
    contestoVerificato: false, prezzoPrompt: null, prezzoCompletion: null, prezzoCacheRead: null, prezzoCacheWrite: null,
    capacita: { toolCall: true, reasoning: null }, reasoning: null,
    inputModalities: null, outputModalities: null, supportedParameters: ['tools'],
    fonteDichiarazione: m.fonte, dataDichiarazione: m.data, catalogo: structuredClone(metadati),
  }));
  return { provider: record.id, modelsDevId: record.modelsDevId, disponibile: true,
    modelli, modelliDiRiserva: modelli, ...metadati };
}

/** Gli id che soddisfano un predicato, nell'ordine del registro. */
export function idFornitori(predicato) {
  return Object.freeze(ID_FORNITORI.filter((id) => predicato(REGISTRO_FORNITORI[id])));
}

/** Chi ha una chiave da custodire: è l'universo del pannello Provider e del portachiavi. */
export const ID_CON_CREDENZIALE = idFornitori((r) => r.credenziale === true);

/** Chi si può scegliere in chat: è l'universo del prefisso `fonte:modello`. */
export const ID_DESTINAZIONE_CHAT = idFornitori((r) => r.destinazioneChat === true);

/**
 * Riga 281 (owner v3058 punto 5, giudice v3059): chi il telefono offre in chat e nel Codice. È un dato in più del record: il PC e la
 * CLI non lo leggono (`tests/provider-registry-telefono.test.mjs`); il telefono lo prende da qui invece che da un elenco a mano.
 */
export const ID_ADATTI_AL_TELEFONO = idFornitori((r) => r.telefono === true);

/** Chi parla un dato wire. */
export function idPerWire(wire) {
  return idFornitori((r) => r.wire === wire);
}

/** Chi espone un catalogo diretto nella UI (una scheda propria nel selettore modelli). */
export const ID_CATALOGO_IN_UI = idFornitori((r) => r.catalogo?.inUI === true);
/** Di chi si possono CHIEDERE i modelli (rotta `/providers/<id>/models` e telefono): le schede del PC più i motori locali con un elenco (Ollama: leggibile, senza scheda). */
export const ID_MODELLI_INTERROGABILI = idFornitori((r) => r.catalogo?.inUI === true || (r.catalogo?.fonte === 'runtime-locale' && Boolean(r.catalogo.percorso)));

/**
 * Chi passa dagli SDK fissati nel lock (`native-provider-adapter.mjs`): tre wire, tre pacchetti.
 *
 * ⛔ Era la stessa terna `['openai','anthropic','gemini']` scritta a mano in CINQUE posti —
 *   `model-destination.mjs`, `native-provider-adapter.mjs`, `context-provider-adapter.mjs`,
 *   `context-token-counters.mjs` e due regex di rotta in `http-app.mjs`. Cinque copie di una
 *   verità che cambia quando si aggiunge un SDK.
 */
export const ID_NATIVI_SDK = Object.freeze([
  ...idPerWire('openai-responses'),
  ...idPerWire('anthropic-messages'),
  ...idPerWire('gemini'),
]);

/**
 * I motori che girano su questo computer e parlano il wire OpenAI (Ollama, LM Studio).
 *
 * ⛔ Serve in due posti che devono restare d'accordo: `openai-compatible-runtime.mjs` (chi sonda,
 *   elenca, carica e scarica) e `server.mjs` (che gli passa l'indirizzo scelto nel pannello).
 *   Erano due letterali `['ollama','lmstudio']` in attesa di divergere.
 */
export const ID_MOTORI_LOCALI_OPENAI = idFornitori((r) => r.catalogo?.fonte === 'runtime-locale' && r.wire === 'openai-chat');

/* giro 5 della 324 (L1 dei revisori 1 e 3): una fonte è un indirizzo https con un dominio vero, una data è un giorno del calendario.
   Niente controllo «non nel futuro»: un orologio sbagliato dell'utente non deve impedire al registro di caricarsi. */
function fonteHttpsVera(fonte) {
  if (typeof fonte !== 'string' || /\s/u.test(fonte)) return false;
  try {
    const u = new URL(fonte);
    /* giro 6 (BASSO del revisore 3): ogni etichetta del dominio c'è ('https://.example', 'https://example.', 'https://x..example' no) */
    return u.protocol === 'https:' && u.hostname.includes('.') && u.hostname.split('.').every(Boolean);
  } catch { return false; }
}
function giornoDelCalendario(data) {
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(data)) return false;
  const giorno = new Date(`${data}T00:00:00Z`);
  return !Number.isNaN(giorno.getTime()) && giorno.toISOString().slice(0, 10) === data;
}
