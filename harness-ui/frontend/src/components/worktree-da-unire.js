import { t } from './lingua.js';

/*
 * G1 A2b (13/12/2026) — THE «TO MERGE» LINE in the chat of the parent: a child that edited in its own git worktree and left commits
 *   or changes there keeps the worktree (it is never deleted with work, Hermes `agent/subagents/worktree.py:141-211`). The server sends
 *   only data, in the durable `talos.worktree-da-unire` event (version 1: `{ childId, ramo, percorso, commit, sporco }`); the sentence
 *   is written here, in the person's language, like the cloud line (`aggiornaRigaAgenteInCloud` in `context-separator.js`). A `testo` is never shown.
 * ⇒ null when the event carries no branch or no path: nothing to point at.
 */
export function creaRigaWorktreeDaUnire(doc, valore) {
  const ramo = typeof valore?.ramo === 'string' ? valore.ramo.trim() : '';
  const percorso = typeof valore?.percorso === 'string' ? valore.percorso.trim() : '';
  if (!ramo || !percorso) return null;
  const riga = doc.createElement('div');
  riga.className = 'talos-server-locale real-session-status';
  if (typeof valore.childId === 'string' && valore.childId) riga.dataset.childId = valore.childId;
  riga.textContent = t('app.worktree.toMerge', { ramo, percorso });
  return riga;
}
