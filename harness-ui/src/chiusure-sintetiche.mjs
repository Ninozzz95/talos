/* Le chiusure sintetiche alla ripresa. Tolte da `session-registry.mjs` per il cricchetto delle taglie, testo identico. */

/*
 * ⭐ F3 (24/09/2026), decisione 7 — CHIUSURE SINTETICHE alla ripresa. Un `assistant` con `tool_calls` senza il suo
 *   `tool` (il processo è morto fra la chiamata e il risultato) mandato così com'è al fornitore fa 400:
 *   «An assistant message with 'tool_calls' must be followed by tool messages responding to each 'tool_call_id'.
 *   The following tool_call_ids did not have response messages: …» (OpenAI; langchain-ai/langchainjs#6621,
 *   agno-agi/agno#1784, letti il 24/09/2026). deepseek-harness (`2026-06-14-session-persistence.md`): «la ripresa
 *   calcola risultati di errore classificati per le chiamate assistant senza risposta»; Hermes ripara le coppie
 *   prima di OGNI chiamata (`agent/agent_runtime_helpers.py:3005-3015`). Qui: un `tool` per ogni id orfano, nell'ordine
 *   delle chiamate, subito dopo l'`assistant`, col codice `SESSION_INTERRUPTED` nel testo — mai un orfano al fornitore.
 * ⛔ Non tocca gli id, non inventa un esito: dice che il risultato non c'è e perché.
 */
export function chiudiChiamateOrfane(messaggi) {
  if (!Array.isArray(messaggi)) return { messaggi, chiusure: 0 };
  const risultato = [];
  let chiusure = 0;
  for (let i = 0; i < messaggi.length; i += 1) {
    const m = messaggi[i];
    risultato.push(m);
    if (m?.role !== 'assistant' || !Array.isArray(m.tool_calls) || m.tool_calls.length === 0) continue;
    const risposte = new Set();
    for (let j = i + 1; messaggi[j]?.role === 'tool'; j += 1) risposte.add(messaggi[j].tool_call_id);
    const orfane = m.tool_calls.filter((c) => typeof c?.id === 'string' && c.id && !risposte.has(c.id));
    if (!orfane.length) continue;
    /* Le chiusure vanno subito dopo l'assistant e PRIMA degli eventuali `tool` presenti, nell'ordine delle chiamate. */
    for (const c of orfane) {
      risultato.push({ role: 'tool', tool_call_id: c.id, content: `Result not available: the session was interrupted before the tool "${c.function?.name ?? 'unknown'}" completed (SESSION_INTERRUPTED). It was neither run to the end nor retried: call it again if needed.` });
      chiusure += 1;
    }
  }
  return { messaggi: chiusure ? risultato : messaggi, chiusure };
}
