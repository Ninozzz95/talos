/**
 * The provider SDKs are loaded by the first message (`native-provider-adapter.mjs`), so TALOS opens sooner but the first message
 * waits for them. This loads them in the background a few seconds after startup, one package at a time so that the server keeps
 * answering, and only for the providers this person has set up. Nothing is sent: these are modules read from disk.
 * A package that does not load is not reported here: the first message loads it again and gives the real error.
 */
import { setTimeout as attendi } from 'node:timers/promises';
import { ID_NATIVI_SDK, fornitore } from './provider-registry.mjs';

/** The page is drawn and usable by then (startup bench: 1.2-1.5 s). */
export const ATTESA_DOPO_L_AVVIO_MS = 3000;
const RESPIRO_MS = 50;

/** One package per wire: a test keeps this list equal to the wires of `ID_NATIVI_SDK`. */
export const PACCHETTO_PER_FILO = Object.freeze({
  'openai-responses': () => import('@ai-sdk/openai'),
  'anthropic-messages': () => import('@ai-sdk/anthropic'),
  gemini: () => import('@ai-sdk/google'),
});
const COMUNI = [() => import('ai'), () => import('./native-provider-tools.mjs')];

/** @returns {Promise<number>} how many packages were loaded (0 when no provider that needs them is set up) */
export async function scaldaSdkDopoLAvvio({ configurato, attesaMs = ATTESA_DOPO_L_AVVIO_MS, pacchetti = PACCHETTO_PER_FILO, comuni = COMUNI }) {
  await attendi(attesaMs, undefined, { ref: false });
  const fili = new Set(ID_NATIVI_SDK.filter((id) => configurato(id)).map((id) => fornitore(id).wire));
  if (!fili.size) return 0;
  let caricati = 0;
  for (const carica of [...comuni, ...[...fili].map((filo) => pacchetti[filo])]) {
    try { await carica(); caricati += 1; } catch { /* the first message says why */ }
    await attendi(RESPIRO_MS, undefined, { ref: false });
  }
  return caricati;
}
