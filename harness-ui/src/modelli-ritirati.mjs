/*
 * Coda API 02 (29/11/2026, registro 169, giudice v2229): OpenAI spegne gpt-5-nano l'11/12/2026 e indica gpt-6-luna come sostituto
 *   (developers.openai.com/api/docs/deprecations). Un id SALVATO prima (sessione, impostazioni, flusso, telefono, CLI) va al sostituto
 *   invece di prendersi un 404 `model_not_found`. Come Hermes (`hermes_cli/model_normalize.py:95`, alias ritirati ripiegati prima del filo).
 * CLI 0.7.2, giudice v2998 condizione 1 (01/12/2026): la tabella sta qui, in un modulo SENZA import, perché la leggono anche le
 *   etichette — `RunStarted.contesto.modello` (agent-service.mjs) e la CLI prima del primo fotogramma — e non solo il filo
 *   (`separaFonteModello`, model-destination.mjs). Un'etichetta dice il modello che va sul filo; la scelta salvata resta com'è.
 */
/* Coda API 02c (giudice v2897): lo stesso giorno si spengono gpt-5 → gpt-6.1-sol, gpt-5-mini → gpt-6.1-terra e gpt-5-pro → «gpt-6.1-sol
 *   (reasoning.mode: pro) in the Responses API» (stessa pagina, riletta il 29/11/2026). Il modo pro esce come `modoRagionamento` e lo mette
 *   sul filo Responses `native-provider-adapter.mjs`; OpenRouter non documenta un modo pro, e lì va al solo gpt-6.1-sol. */
/* Riga 289 (giudice v3082, v3084, 02/12/2026): la stessa pagina, riletta il 02/12/2026, ora dà gpt-6.2-sol per gpt-5 e gpt-5-pro e
 *   aggiunge o3 e o3-pro (spenti l'11/12/2026, sostituti gpt-6.2-sol e gpt-6.2-sol in modo pro); «Fine-tuned versions of the models
 *   listed above follow the same shutdown schedule as their underlying base models»: un `ft:<base>:…` va al sostituto della base
 *   (Hermes legge il contratto di un fine-tune dalla base, `agent/model_metadata.py:391-393`). */
export const MODELLI_RITIRATI = Object.freeze({
  openai: Object.freeze({ 'gpt-5-nano': 'gpt-6-luna', 'gpt-5-nano-2025-08-07': 'gpt-6-luna', 'gpt-5': 'gpt-6.2-sol', 'gpt-5-2025-08-07': 'gpt-6.2-sol',
    'gpt-5-mini': 'gpt-6.1-terra', 'gpt-5-mini-2025-08-07': 'gpt-6.1-terra', 'gpt-5-pro': 'gpt-6.2-sol', 'gpt-5-pro-2025-10-06': 'gpt-6.2-sol',
    o3: 'gpt-6.2-sol', 'o3-2025-04-16': 'gpt-6.2-sol', 'o3-pro': 'gpt-6.2-sol', 'o3-pro-2025-06-10': 'gpt-6.2-sol' }),
  openrouter: Object.freeze({ 'openai/gpt-5-nano': 'openai/gpt-6-luna', 'openai/gpt-5': 'openai/gpt-6.2-sol', 'openai/gpt-5-mini': 'openai/gpt-6.1-terra',
    'openai/gpt-5-pro': 'openai/gpt-6.2-sol', 'openai/o3': 'openai/gpt-6.2-sol', 'openai/o3-pro': 'openai/gpt-6.2-sol' }),
});
const RITIRATI_IN_MODO_PRO = Object.freeze({ openai: Object.freeze(['gpt-5-pro', 'gpt-5-pro-2025-10-06', 'o3-pro', 'o3-pro-2025-06-10']) });
/** Solo OpenAI ha i fine-tune `ft:<base>:<org>:<suffisso>:<id>`: la base, o l'id com'è. */
const baseDelFineTune = (fonte, id) => (fonte === 'openai' && /^ft:([^:]+):/u.exec(id)?.[1]) || id;

/** `{fonte, modelloRemoto}` con l'id remoto ritirato (o la base del suo fine-tune) già al sostituto (match esatto, maiuscole tenute, per fornitore). */
export function sostituisciRitirato(fonte, modelloRemoto) {
  const base = baseDelFineTune(fonte, modelloRemoto);
  const ritirato = Object.hasOwn(MODELLI_RITIRATI[fonte] ?? {}, base);
  return { fonte, modelloRemoto: ritirato ? MODELLI_RITIRATI[fonte][base] : modelloRemoto,
    ...(ritirato && (RITIRATI_IN_MODO_PRO[fonte] ?? []).includes(base) ? { modoRagionamento: 'pro' } : {}) };
}

/**
 * L'id TALOS intero (`fonte:modello`, o senza prefisso = OpenRouter) che va sul filo: lo stesso ripiego di `separaFonteModello`,
 * con la fonte tenuta. Ogni altro valore (anche non stringa) torna com'è.
 * Le chiavi della tabella (`openai`, `openrouter`) sono fonti conosciute e i loro id non hanno `:`: senza leggere il registro, un
 * prefisso che non è una chiave lascia l'id intatto esattamente come lo lascia `separaFonteModello`.
 */
export function modelloSulFilo(modello) {
  if (typeof modello !== 'string') return modello;
  const taglio = modello.indexOf(':');
  if (taglio > 0) {
    const fonte = modello.slice(0, taglio);
    return Object.hasOwn(MODELLI_RITIRATI, fonte) ? `${fonte}:${sostituisciRitirato(fonte, modello.slice(taglio + 1)).modelloRemoto}` : modello;
  }
  return sostituisciRitirato('openrouter', modello).modelloRemoto;
}
