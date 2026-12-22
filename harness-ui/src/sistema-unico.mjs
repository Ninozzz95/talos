/*
 * Cura 0.2.9, «Risposta interrotta» con Gemini (decisione del giudice 19/12/2026 08:20; diagnosi C:/T/cu-sb/diagnosi-m8, sezione 4).
 *
 * Gemini dietro la via compatibile (Google AI Studio via OpenRouter) non regge PIÙ messaggi `system`: con i tre della testa (prompt,
 * mappa della cartella, «Where you are») OpenRouter rispondeva 502 «Provider returned an empty response» 3 volte su 3; con uno solo
 * 200, 2 su 2. Il forum di Google lo dice per la sua via compatibile («Multiple system prompt messages not supported by Gemini OpenAI
 * compatibility», discuss.ai.google.dev/t/86097) e la doc (ai.google.dev/gemini-api/docs/openai) non promette più di un system.
 *
 * Come fanno i concorrenti:
 * - Hermes unisce ogni testo di sistema in un solo `systemInstruction` verso Gemini
 *   (`hermes-agent-2026-12-02/plugins/model-providers/google/native_adapter.py:369-370`, `"\n".join(...)`).
 * - pi tiene i system sparsi solo per chi lo dichiara (`supportsMidConvoSystemMessages`); su OpenRouter solo i modelli `openai/`
 *   (`pi-mono-2026-12-02/packages/ai/catalog/providers/openrouter.ts:96-102`), per gli altri `collapseSystemMessages`
 *   (`packages/ai/src/utils/transcript.ts:108-120`); verso Gemini un solo system (`packages/ai/src/api/google-shared.ts:247`).
 * - Codex parla solo l'API Responses con un campo `instructions` unico (`codex-rs/codex-api/src/common.rs:408`): il caso non si pone.
 *
 * ⛔ Solo i modelli di Google (`google/…`, o un id che comincia con `gemini`) sulla via compatibile: per tutti gli altri il corpo resta
 * IDENTICO al byte (Anthropic e la sua cache comprese). La via nativa (`gemini:` con l'SDK di Google) li unisce già da sé.
 */
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs';

/** Vero per gli id di Google sulla via compatibile: `google/gemini-2.5-flash`, `google/gemma-3-27b-it`, `gemini-2.5-pro`. */
export function rifiutaPiuSistemi(modelloRemoto) {
  return typeof modelloRemoto === 'string' && /^(google\/|gemini)/iu.test(modelloRemoto.trim());
}

/**
 * I `system` in testa diventano uno solo, nello stesso ordine, separati da una riga vuota. Se uno porta le parti (il marcatore di cache
 * del nucleo), esce una parte sola col testo unito e il marcatore dell'ultima parte che lo aveva: OpenRouter verso Gemini usa un solo
 * punto di cache. Stessa lista se il modello non è di Google o se in testa c'è al più un system.
 */
export function unisciSistemiDiTesta(messaggi, modelloRemoto) {
  if (!Array.isArray(messaggi) || !rifiutaPiuSistemi(modelloRemoto)) return messaggi;
  let n = 0;
  while (n < messaggi.length && messaggi[n]?.role === 'system') n += 1;
  if (n < 2) return messaggi;
  const parti = messaggi.slice(0, n).flatMap((m) => (Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content ?? '') }]));
  const testo = parti.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n\n');
  const marcatore = parti.filter((p) => p?.cache_control).at(-1)?.cache_control;
  const contenuto = parti.some((p) => p?.cache_control) || messaggi.slice(0, n).some((m) => Array.isArray(m.content))
    ? [{ type: 'text', text: testo, ...(marcatore ? { cache_control: marcatore } : {}) }] : testo;
  return [{ role: 'system', content: contenuto }, ...messaggi.slice(n)];
}

const CAUSA = /^[A-Z][A-Z0-9_]{2,63}$/u;
/**
 * Il dettaglio del fornitore per «Dettagli tecnici»: stato nel flusso, tipo, messaggio e causa di trasporto, in una riga. Il messaggio
 * passa dall'oscuratore dei segreti ed è tagliato a 300 caratteri: il corpo grezzo del fornitore non esce mai (R10-2), esce solo questa
 * riga coperta. `null` se il fornitore non ha detto niente.
 */
export function dettaglioDelFornitore(errore) {
  const messaggio = typeof errore?.messaggioDelFornitore === 'string' ? errore.messaggioDelFornitore.replace(/\s+/gu, ' ').trim() : '';
  const stato = Number.isInteger(errore?.statoNelFlusso) ? errore.statoNelFlusso : null;
  if (!messaggio && stato === null) return null;
  const tipo = typeof errore?.tipoDelFornitore === 'string' && /^[\w.-]{1,64}$/u.test(errore.tipoDelFornitore) ? errore.tipoDelFornitore : null;
  const causa = typeof errore?.causaDiTrasporto === 'string' && CAUSA.test(errore.causaDiTrasporto) ? errore.causaDiTrasporto : null;
  const coperto = messaggio ? String(oscuraFormeDiSegreto(messaggio)).slice(0, 300) : null;
  return [stato === null ? null : `HTTP ${stato}`, tipo, coperto, causa].filter(Boolean).join(' · ');
}

/** Il campo per il RunError salvato: riletto dall'oscuratore e tagliato, così niente arriva al disco o allo schermo senza copertura. */
export function dettaglioPerLEvento(errore) {
  const d = typeof errore?.dettaglioDelFornitore === 'string' ? String(oscuraFormeDiSegreto(errore.dettaglioDelFornitore)).trim().slice(0, 400) : '';
  return d ? { dettaglioDelFornitore: d } : {};
}
