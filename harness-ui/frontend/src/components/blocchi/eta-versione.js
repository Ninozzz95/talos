/*
 * Row 249: when the model updated the block on screen — «aggiornato ora», then «aggiornato 3 minuti fa» (DeepSeek harness, «Updated
 * {time}»). Only a version of the model past the first: a change of view and a return are gestures of the person, not news.
 * One timer per shell: a redraw replaces it, and it stops at the first beat that finds the block off the page.
 */
import { tempoFa } from '../scheda-github.js';
import { t } from '../lingua.js';
import { el, linguaDeiNumeri } from './comune.js';

const OGNI_MS = 60_000;

/** The words for that date now, or null when the date cannot be read: an age is never made up. */
function parole(quando) {
  const nato = Date.parse(quando ?? '');
  if (Number.isNaN(nato)) return null;
  const adesso = Date.now();
  if (adesso - nato < OGNI_MS) return t('blocchi.versions.updatedNow');
  return t('blocchi.versions.updatedAgo', { when: tempoFa(quando, linguaDeiNumeri(), adesso) });
}

/**
 * The line with the age of the version on screen, or null. Called at every draw of the shell: it always puts out the timer of before.
 * @param {HTMLElement} section the shell
 * @param {{ versione: number, origine: string, quando?: string }|null} corrente the version on screen
 * @param {{ document: Document, timer?: { setTimeout: Function, clearTimeout: Function } }} opzioni
 */
export function etaDellaVersione(section, corrente, opzioni) {
  section.__spegniEta?.();
  section.__spegniEta = null;
  if (!corrente || corrente.origine !== 'modello' || !(corrente.versione > 1)) return null;
  const testo = parole(corrente.quando);
  if (testo === null) return null;
  const timer = opzioni.timer || globalThis;
  const riga = el(opzioni.document, 'p', 'gu__versione gu__aggiornato', testo);
  let atteso = null;
  const aspetta = () => {
    atteso = timer.setTimeout(() => {
      if (!section.isConnected) { section.__spegniEta = null; return; }
      riga.textContent = parole(corrente.quando);
      aspetta();
    }, OGNI_MS);
    atteso?.unref?.();
  };
  aspetta();
  section.__spegniEta = () => timer.clearTimeout(atteso);
  return riga;
}
