import { consumaFlussoSSE } from '../src/kernel/talosHarness.mjs';
import { tagliataAlLimite } from './banco-regole.mjs';

// Start the clock before waiting for headers. Use the same UTF-8, index and id assembly as the agent.
export async function leggiPassoBanco(invia) {
  const t0 = performance.now();
  const risposta = await invia();
  if (!risposta?.ok) throw new Error('Chat HTTP ' + (risposta?.status ?? 'non disponibile'));
  let primoMs = null;
  const { scelta, finishReason, erroreFornitore, ripetizione, timings, usage } = await consumaFlussoSSE(risposta, () => {
    primoMs ??= Math.round(performance.now() - t0);
  }, { motoreLocale: true });
  const calls = scelta.tool_calls ?? [];
  const tagliata = tagliataAlLimite({ finishReason, genN: Math.max(timings?.predicted_n ?? 0, usage?.completion_tokens ?? 0) });
  let valido = !erroreFornitore && !ripetizione && !tagliata && ['stop', 'tool_calls'].includes(finishReason) && calls.length <= 1;
  if (calls.length) {
    const c = calls[0];
    try {
      const a = JSON.parse(c.function.arguments);
      valido &&= Boolean(c.id && c.function.name && a && typeof a === 'object' && !Array.isArray(a));
    } catch { valido = false; }
  }
  return { primoMs, testo: scelta.content ?? '', chiamata: valido ? calls[0] ?? null : null, timings, usage, tagliata, valido };
}
