/* L'Indice dei giri: le righe di UN turno. Tolta da `app.js` per il cricchetto delle taglie, testo identico (non usa nulla del monolite). */
import { titoloMessaggioUtente, titoloRispostaDaTurno } from '../components/inspector.js';
import { t as tr } from '../components/lingua.js';

/** Le righe dell'Indice dei giri di UN turno (`.talos-turn`, montato o staccato): una per numero della sua spine. */
export function giriDelTurno(t) {
  const giri = [];
  {
    const numeri = [...t.querySelectorAll('.talos-turn-spine__n')].map((n) => Number(n.textContent)).filter(Number.isFinite);
    /*
     * ⛔⛔⛔ D-10A, 10/09 — qui il selettore era `.talos-turn[data-turno="talos"]`, e l'indice
     * saltava i numeri: 2 · 3 · 5 · 6 · 8 · 9 · 11 · 12 · 14. MISURATO in sola lettura sul 4174
     * (`scratchpad/prove/d10a-indice-giri/sonda.mjs`, otto sessioni vere): i numeri mancanti
     * stavano tutti su un turno della PERSONA — `utente numeri=[1]`, `[4]`, `[7]`, `[10]`, `[13]`
     * fra `talos numeri=[2,3]`, `[5,6]`, `[8,9]`… Ogni messaggio dell'utente prende un numero
     * della spine e lo mostra in chat; l'indice non lo guardava. Niente era perso: MANCAVANO LE
     * RIGHE. E rinumerare sarebbe stato peggio, perché il numero dell'indice deve restare quello
     * che la persona vede accanto al messaggio.
     */
    if (t.dataset.turno === 'utente') {
      const titolo = titoloMessaggioUtente(t);
      for (const numero of numeri) giri.push({ numero, titolo: titolo.length > 32 ? `${titolo.slice(0, 31)}…` : (titolo || tr('app.activity.messageTitle')), tu: true, inCorso: false });
      return giri;
    }
    const gruppi = [...t.querySelectorAll('[data-c="ActivityBundle"]:not(.real-reasoning-note):not(.talos-activity--segment)')];
    /*
     * ⛔⛔⛔ 06/9, CB-03 — qui c'era `.assistant-copy p, .assistant-copy`, e il titolo dei
     * giri diventava il RAGIONAMENTO del modello, in inglese, anche col ragionamento SPENTO:
     * misurato su una sessione vera con `z-ai/glm-5.3-flash` (sonda `.gravi/sonde/03-indice-giri.mjs`)
     * — l'indice diceva «3 · The user asks in Italian:», «6 · Simple: 31 × 12 =», «8 · 44 × 9 = 396.»
     * mentre le risposte vere erano «17 × 23 = 391», «31 × 12 = 372», «44 × 9 = 396».
     * CAUSA: `assistant-copy` è una classe-gancio che portano ANCHE il corpo del ragionamento
     * (`appendToolNote`, che la aggiunge a ogni `detail`), le note di sistema e il «perché» di una
     * carta di approvazione; il ragionamento è il PRIMO blocco del turno, quindi vinceva sempre.
     * La riga qui sopra escludeva già `.real-reasoning-note` dai gruppi: questa no.
     * ⇒ Si nomina la risposta per quello che è: il corpo del messaggio di TALOS
     * (`.talos-message__copy`, creato da `ensureAssistantMessageElement`).
     * Ricerca 06/09/2026: AG-UI, «Reasoning» (docs.ag-ui.com/concepts/reasoning) — il ragionamento
     * è un messaggio con `role: "reasoning"`, tenuto distinto dalla risposta finale «to avoid
     * polluting conversation history»; MDN, «aria-hidden» — un elemento marcato così è tolto
     * dall'albero di accessibilità, e il ragionamento spento porta proprio `aria-hidden="true"`:
     * ripescarne il testo per farne un'etichetta visibile lo rimette a schermo da un'altra porta.
     */
    const risposta = titoloRispostaDaTurno(t);
    numeri.forEach((numero, i) => {
      const g = gruppi[i];
      const riassunto = g?.querySelector('.tool-note-summary-text')?.textContent?.trim() || (i === numeri.length - 1 && risposta) || tr('app.activity.responseTitle');
      giri.push({ numero, titolo: riassunto.length > 32 ? `${riassunto.slice(0, 31)}…` : riassunto, attrezzi: g ? g.querySelectorAll(':scope > .talos-activity__body > [data-c="ToolRow"]').length : 0, inCorso: false });
    });
  }
  return giri;
}
