/*
 * F8 L2 (riga 42, cure a-c of decision 414, 06/12/2026): the REAL window of a model served by LM Studio or Ollama.
 *
 * Until today `lmstudio:` and `ollama:` fell on the cloud's prudent window of 128.000 (`finestra-di-ripiego.mjs`, FINESTRA_PRUDENTE):
 * `finestraDelMotoreLocale` knows only `local:` (`llama-server-supervisor.mjs`). With a model loaded at 8K, TALOS never said «non entra»
 * and compacted only after the engine refused the request.
 *
 * Where each engine says the window it RUNS the model with (never the trained maximum, which a loaded model rarely has):
 *  · LM Studio: `GET /api/v1/models` → `models[].loaded_instances[].config.context_length` (lmstudio.ai/docs/developer/rest/list, read
 *    06/12/2026; the SDK reads the same value as `contextLength` of the load config, lmstudio-js `LLMDynamicHandle.ts:1151`).
 *    `max_context_length` is the model's maximum: never used as the window. An empty `loaded_instances` reads nothing.
 *  · Ollama: `GET /api/ps` → `models[].context_length` for a loaded model (`api/types.go:1074`, `ProcessModelResponse`); otherwise the
 *    Modelfile's `num_ctx` from `POST /api/show`, capped by the trained length — the window Ollama will open it with. The CLI reads the
 *    same two (`cli/src/runtime/model-profile.ts`, `ollamaWindow`). No num_ctx and not loaded: the server default decides, unknown here
 *    (round 2, review point 6): Ollama picks it from the card's memory at start, 4K / 32K / 256K (`server/routes.go:2586-2596`), and no
 *    endpoint says it before a model is loaded; the first reading after the load (`/api/ps`) has it. A limit, in the round report.
 *  · A key (round 2, review point 6): LM Studio can ask for one («Require authentication»); the key TALOS keeps for the engine goes
 *    as `Authorization: Bearer`, as the chat sends it (`auth` of `provider-registry.mjs`). Without it the reading fails and the host
 *    keeps today's road, never a wrong number; a keychain that throws: the reading goes without a key.
 *
 * Like the other windows: no reading ever blocks a turn. `get(modello)` is synchronous: it answers with what is known and starts one
 * reading in the background when that is stale. Engine off or model unloaded: the last window seen stays. Never seen: `undefined`, so the
 * host keeps today's road (the prudent window) until the first reading lands. Off in the server until the live proof
 * (`TALOS_FINESTRA_MOTORI_ESTERNI=1`).
 */

const FONTI = new Set(['lmstudio', 'ollama']);
const LIMITE_BYTE = 4 * 1024 * 1024;
const valida = (n) => Number.isSafeInteger(n) && n > 0;

/** The window LM Studio runs `id` with (a model key or a loaded instance id), or null. */
export function finestraLmStudio(corpo, id) {
  const modelli = Array.isArray(corpo?.models) ? corpo.models : [];
  for (const m of modelli) {
    const istanze = Array.isArray(m?.loaded_instances) ? m.loaded_instances : [];
    const istanza = istanze.find((i) => i?.id === id) ?? (m?.key === id ? istanze[0] : undefined);
    if (istanza) return valida(istanza?.config?.context_length) ? istanza.config.context_length : null;
  }
  return null;
}

/** Ollama names a model `name:tag`, and `name` alone means `name:latest`. */
const conTag = (nome) => (typeof nome === 'string' && !nome.includes(':') ? `${nome}:latest` : nome);

/** The window of a model Ollama has loaded (`/api/ps`), or null. */
export function finestraOllamaPs(corpo, id) {
  const modelli = Array.isArray(corpo?.models) ? corpo.models : [];
  const cercato = conTag(id);
  const voce = modelli.find((m) => conTag(m?.name) === cercato || conTag(m?.model) === cercato);
  return valida(voce?.context_length) ? voce.context_length : null;
}

/** The Modelfile's `num_ctx` (`/api/show` `parameters`), capped by the trained `<arch>.context_length`; null without num_ctx. */
export function finestraOllamaShow(corpo) {
  const numCtx = /(?:^|\n)\s*num_ctx\s+(\d+)\s*(?:\n|$)/u.exec(String(corpo?.parameters ?? ''));
  if (!numCtx) return null;
  const valore = Number(numCtx[1]);
  if (!valida(valore)) return null;
  const info = corpo?.model_info && typeof corpo.model_info === 'object' ? corpo.model_info : {};
  const addestrata = Object.entries(info).find(([nome]) => nome.endsWith('.context_length'))?.[1];
  return valida(addestrata) ? Math.min(valore, addestrata) : valore;
}

/**
 * @param {{ baseUrlFn: (fonte: 'lmstudio'|'ollama') => string|null, chiaveFn?: (fonte: 'lmstudio'|'ollama') => string|null,
 *   fetchImpl?: typeof fetch, now?: () => number, ttlMs?: number, timeoutMs?: number }} porte  `baseUrlFn` gives the address the chat
 *   uses for that engine, `chiaveFn` the key kept for it (both read at every call: they can change).
 */
export function creaFinestraMotoriEsterni({ baseUrlFn, chiaveFn, fetchImpl = fetch, now = Date.now, ttlMs = 15_000, timeoutMs = 3_000 } = {}) {
  const viste = new Map(); // modello → ultima finestra letta
  const lettoAlle = new Map(); // modello → quando si è provato a leggere l'ultima volta
  const inVolo = new Map();

  const dividi = (modello) => {
    if (typeof modello !== 'string') return null;
    const m = /^(lmstudio|ollama):(.+)$/u.exec(modello);
    return m && FONTI.has(m[1]) ? { fonte: m[1], id: m[2] } : null;
  };

  async function json(url, opzioni = {}) {
    const risposta = await fetchImpl(url, { ...opzioni, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: 'application/json', ...(opzioni.headers ?? {}) } });
    if (!risposta?.ok) { try { await risposta?.body?.cancel?.(); } catch { /* nothing to free */ } return null; }
    const testo = await risposta.text();
    if (testo.length > LIMITE_BYTE) return null;
    try { return JSON.parse(testo); } catch { return null; }
  }

  async function leggi(fonte, id) {
    let base = null;
    try { base = baseUrlFn?.(fonte) ?? null; } catch { base = null; }
    base = typeof base === 'string' ? base.trim().replace(/\/+$/u, '').replace(/\/v1$/u, '') : '';
    if (!/^https?:\/\//iu.test(base)) return null;
    let chiave = null;
    try { chiave = chiaveFn?.(fonte) ?? null; } catch { chiave = null; }
    const firma = typeof chiave === 'string' && chiave.trim() ? { Authorization: `Bearer ${chiave.trim()}` } : {};
    if (fonte === 'lmstudio') return finestraLmStudio(await json(`${base}/api/v1/models`, { headers: firma }), id);
    const caricato = finestraOllamaPs(await json(`${base}/api/ps`, { headers: firma }).catch(() => null), id);
    if (caricato !== null) return caricato;
    return finestraOllamaShow(await json(`${base}/api/show`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...firma }, body: JSON.stringify({ model: id }) }));
  }

  /** One reading now; the window read, or null when nothing was read (the last one seen stays). */
  function rinfresca(modello) {
    const parti = dividi(modello);
    if (!parti) return Promise.resolve(null);
    if (inVolo.has(modello)) return inVolo.get(modello);
    lettoAlle.set(modello, now());
    const lettura = leggi(parti.fonte, parti.id).catch(() => null).then((finestra) => {
      if (valida(finestra)) viste.set(modello, finestra);
      return valida(finestra) ? finestra : null;
    }).finally(() => { inVolo.delete(modello); });
    inVolo.set(modello, lettura);
    return lettura;
  }

  /** Synchronous: the last window seen (`undefined` if never), and a background reading when it is older than `ttlMs`. */
  function get(modello) {
    if (!dividi(modello)) return undefined;
    if (now() - (lettoAlle.get(modello) ?? -Infinity) >= ttlMs) void rinfresca(modello); // a reading in flight is shared, never doubled
    return viste.get(modello);
  }

  return Object.freeze({ get, rinfresca });
}
