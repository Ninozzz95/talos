// @ts-check
/*
 * EV-1: le impronte di TALOS Evolution (forma, lotto A). `impronta(v)` = `sha256:` + esadecimale del JSON canonico RFC 8785 di `v`.
 *
 * Il JSON canonico è quello che TALOS usa già per i contratti dei flussi e degli obiettivi (`src/workflow/canonical-json.mjs`,
 * pacchetto `canonicalize` 5.1.0): stesse regole, stesso errore per ciò che JSON non sa dire (NaN, -0, surrogati soli, oggetti non
 * semplici). Così due chiavi in un altro ordine danno la stessa impronta, e il magazzino (lotto D) indicizza per contenuto.
 * Il precedente: Hermes indicizza le versioni delle sue skill per sha256 del contenuto (`hermes-agent-2026-12-02/tools/skill_ledger.py:1-8`).
 */
import { createHash } from 'node:crypto';

import { canonicalHash } from '../workflow/canonical-json.mjs';

const IMPRONTA = /^sha256:[0-9a-f]{64}$/u;

/**
 * @param {unknown} valore un valore JSON
 * @returns {string} `sha256:<64 esadecimali>`; lancia se il valore non è JSON canonicalizzabile
 */
export function impronta(valore) {
  return canonicalHash(valore);
}

/** L'impronta dei byte UTF-8 di un testo (un sorgente, un foglio di stile): il testo così com'è, senza normalizzare. */
export function improntaDiTesto(testo) {
  if (typeof testo !== 'string') throw new TypeError('improntaDiTesto vuole un testo');
  return `sha256:${createHash('sha256').update(Buffer.from(testo, 'utf8')).digest('hex')}`;
}

/** L'impronta di un manifesto: tutto tranne `impronte` (che la contiene) e `firma` (che firma proprio questa impronta). */
export function improntaDelManifesto(manifesto) {
  if (manifesto === null || typeof manifesto !== 'object' || Array.isArray(manifesto)) throw new TypeError('manifesto non valido');
  const { impronte: _impronte, firma: _firma, ...resto } = /** @type {Record<string, unknown>} */ (manifesto);
  return impronta(resto);
}

/** @param {unknown} v */
export function eImpronta(v) {
  return typeof v === 'string' && IMPRONTA.test(v);
}
