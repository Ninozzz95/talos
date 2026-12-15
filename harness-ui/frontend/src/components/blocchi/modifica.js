/*
 * Row 247 (owner decision 278, variant A of 14/12/2026): «Modifica…» of the «⋯» menu. A small field opens UNDER the block (in
 * `gu__corpo`, where «Versioni» opens); the words go to the model as ONE chat message, and the model changes the block IN PLACE with
 * `blocco_aggiorna` (`src/blocchi/aggiorna.mjs`): a new version, so the one before stays in «Versioni».
 * ⛔ Decision 277: «Modifica» never locks the block. It is not a gesture of `scelte`/`modulo` (`azione.js`): no action key, no `spegni`.
 * The state lives on the shell (`section.__modifica`, `section.__esitoModifica`) because a new version redraws the shell
 * (`riempi` → `replaceChildren`): `rimettiModifica` draws it back after each redraw.
 * The host (`opzioni.modifica`, given by the chat through the hook) answers four questions:
 *   invia({ nome, titolo, istruzione, nodo, nuovo, testo }) → Promise that ends with the turn, or `false` when the send was refused;
 *   ferma() stops the turn · occupato() a turn is running · locale() the chosen model is local (no `blocco_aggiorna` for it,
 *   `src/kernel/talosHarness.mjs`, `nominaVivi`); nelCompositore({ nome, titolo, istruzione }) is optional (variant B as a link).
 * Mockup: giudice/bozzetti/bozzetto-247-modifica-blocco-2026-12-14.html, scenes 2-4 and the four edge cases. Hermes closes its inline
 * comment card with Esc (`apps/desktop/src/app/chat/right-rail/preview-annotate-card.tsx:98`); here Esc also gives the focus back to «⋯».
 */
import { t } from '../lingua.js';
import { el, linguaDeiNumeri } from './comune.js';
import { tornaAllaVersione, versioneCorrente } from '../../../../src/blocchi/versioni.mjs';

let campi = 0;

const lingua = () => (linguaDeiNumeri() === 'it' ? 'it' : 'en');
const correnteDi = section => versioneCorrente((section.__originale ?? section).__storico);
const versioneDi = section => correnteDi(section)?.versione ?? 1;

function mostraEsito(section, esito) {
  for (const vista of section.__viste ?? [section]) {
    vista.__esitoModifica = esito;
    rimettiModifica(vista);
  }
}

function tastoPiccolo(doc, testo, classe = 'talos-button--ghost') {
  const b = el(doc, 'button', `talos-button talos-button--small ${classe}`, testo);
  b.type = 'button';
  return b;
}

/**
 * The «Modifica…» entry: opens the field, or closes it when it is already open (the same toggle as «Versioni»).
 * @param {HTMLElement} section the shell
 * @param {object} ctx `{ opzioni, nome, titolo, cambia }`
 */
export function apriModifica(section, ctx) {
  section.__ctxModifica = ctx;
  const stato = section.__modifica;
  if (stato && stato.fase !== 'attesa') { chiudiModifica(section, true); return; }
  if (stato?.fase === 'attesa') return;
  mostraEsito(section, null);
  section.__modifica = { fase: 'campo', testo: '' };
  /* round 2: a local model has no `blocco_aggiorna`, and an unnamed block cannot be reached by name: the change comes as a NEW block in
     the answer (mockup, case «Modello locale»: only the question, the field and the warning; Enter sends) */
  rimettiModifica(section, { fuoco: true });
}

function chiudiModifica(section, rifocalizza) {
  section.__modifica = null;
  section.querySelector('.gu__modifica')?.remove();
  if (rifocalizza) section.__menu?.tasto?.focus?.({ preventScroll: true });
}

/** After a redraw (or a change of state) the panel and the outcome line are drawn again, under the block. */
export function rimettiModifica(section, { fuoco = false } = {}) {
  const ctx = section.__ctxModifica;
  section.querySelector('.gu__modifica')?.remove();
  section.querySelector('.gu__modifica-esito')?.remove();
  const corpo = section.querySelector('.gu__corpo');
  if (!ctx || !corpo) return;
  const doc = ctx.opzioni.document;
  const esito = section.__esitoModifica;
  if (esito && esito.versione === versioneDi(section)) corpo.append(rigaDellEsito(doc, section, esito));
  const stato = section.__modifica;
  if (!stato) return;
  const pannello = stato.fase === 'attesa' ? rigaDellAttesa(doc, section, stato) : campoDellaModifica(doc, section, stato);
  corpo.append(pannello);
  if (fuoco) pannello.querySelector('input')?.focus();
}

function campoDellaModifica(doc, section, stato) {
  const { opzioni } = section.__ctxModifica;
  const host = opzioni.modifica;
  const nuovo = comeBloccoNuovo(section);
  const pannello = el(doc, 'div', 'gu__modifica');
  const id = `gu-modifica-${++campi}`;
  if (stato.fase === 'errore') {
    const errore = el(doc, 'div', 'gu__modifica-errore', t('blocchi.edit.failed'));
    errore.setAttribute('role', 'status');
    pannello.append(errore);
  } else {
    const etichetta = el(doc, 'label', 'gu__modifica-etichetta', t('blocchi.edit.question'));
    etichetta.setAttribute('for', id);
    pannello.append(etichetta);
  }
  const campo = el(doc, 'input', 'gu__modifica-campo');
  campo.id = id;
  campo.type = 'text';
  campo.value = stato.testo;
  campo.setAttribute('placeholder', t('blocchi.edit.placeholder'));
  campo.setAttribute('autocomplete', 'off');
  if (stato.fase === 'errore') campo.setAttribute('aria-label', t('blocchi.edit.question'));
  const riga = el(doc, 'div', 'gu__modifica-tasti');
  const invia = tastoPiccolo(doc, stato.fase === 'errore' ? t('blocchi.edit.retry') : t('blocchi.edit.send'), 'talos-button--primary');
  const annulla = tastoPiccolo(doc, t('blocchi.edit.cancel'));
  const nota = () => riga.querySelector('.gu__modifica-nota');
  const aggiornaOccupato = () => {
    const occupato = Boolean(host.occupato?.());
    invia.disabled = occupato;
    if (occupato && !nota()) {
      const n = el(doc, 'span', 'gu__modifica-nota', t('blocchi.edit.busy'));
      if (annulla.parentNode === riga) annulla.before(n); else riga.append(n); // the mockup: «Aspetta la fine della risposta» next to «Modifica»
      if (nuovo) { const avviso = pannello.querySelector('.gu__modifica-avviso'); if (avviso) avviso.before(riga); else pannello.append(riga); } // no buttons in the local panel: the note alone says why Enter waits
    }
    if (!occupato) { nota()?.remove(); if (nuovo) riga.remove(); }
    return occupato;
  };
  if (!nuovo) riga.append(invia);
  if (stato.fase !== 'errore' && !nuovo) riga.append(annulla);
  if (stato.fase !== 'errore' && !nuovo && typeof host.nelCompositore === 'function') {
    riga.append(el(doc, 'span', 'gu__modifica-spazio'));
    const link = el(doc, 'button', 'gu__modifica-link', t('blocchi.edit.composer'));
    link.type = 'button';
    link.addEventListener('click', () => {
      const ctx = section.__ctxModifica;
      if (host.nelCompositore({ nome: ctx.nome, titolo: ctx.titolo, istruzione: campo.value.trim() }) === false) return;
      chiudiModifica(section, false);
    });
    riga.append(link);
  }
  const manda = () => {
    if (section.__modifica !== stato) return; // a field already sent (a second Enter) or closed never sends again
    const testo = campo.value.trim();
    stato.testo = campo.value;
    if (!testo || aggiornaOccupato()) { campo.focus(); return; }
    inviaModifica(section, testo);
  };
  invia.addEventListener('click', manda);
  annulla.addEventListener('click', () => chiudiModifica(section, true));
  campo.addEventListener('input', () => { stato.testo = campo.value; aggiornaOccupato(); });
  campo.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); chiudiModifica(section, true); return; }
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); manda(); }
  });
  pannello.append(campo);
  if (!nuovo) pannello.append(riga);
  aggiornaOccupato();
  if (stato.fase !== 'errore' && !nuovo) pannello.append(el(doc, 'div', 'gu__modifica-aiuto', t('blocchi.edit.hint')));
  /* round 3: «Con un modello locale…» only when the model IS local; an unnamed block with a cloud model gets the neutral sentence */
  if (nuovo) pannello.append(el(doc, 'div', 'gu__modifica-avviso', t(host.locale?.() ? 'blocchi.edit.local' : 'blocchi.edit.newBlock')));
  return pannello;
}

const comeBloccoNuovo = (section) => !section.__ctxModifica.nome || Boolean(section.__ctxModifica.opzioni.modifica.locale?.());

function inviaModifica(section, istruzione) {
  const ctx = section.__ctxModifica;
  const { opzioni, nome, titolo } = ctx;
  const timer = opzioni.timer || globalThis;
  const da = versioneDi(section);
  const nuovo = comeBloccoNuovo(section);
  const stato = { fase: 'attesa', testo: istruzione, secondi: 0, fermata: false };
  section.__modifica = stato;
  let esito;
  try { esito = opzioni.modifica.invia({ nome, titolo, istruzione, nodo: section, nuovo, testo: ctx.testo || '' }); } catch { esito = false; }
  if (esito === false) {
    section.__modifica = { fase: 'errore', testo: istruzione };
    rimettiModifica(section, { fuoco: true });
    return;
  }
  const batti = () => {
    stato.orologio = timer.setTimeout(() => {
      if (section.__modifica !== stato) return;
      stato.secondi += 1;
      const conto = section.querySelector('.gu__modifica-conto');
      if (conto) conto.textContent = t('blocchi.edit.waiting', { s: stato.secondi });
      batti();
    }, 1000);
  };
  rimettiModifica(section);
  batti();
  Promise.resolve(esito).catch(() => false).then((riuscito) => {
    timer.clearTimeout(stato.orologio);
    if (section.__modifica !== stato) return;
    const ora = versioneDi(section);
    if (nuovo && riuscito && !stato.fermata) { section.__modifica = null; rimettiModifica(section); return; } // the new block is in the answer: done
    if (!nuovo && riuscito && !stato.fermata && ora > da && correnteDi(section)?.origine === 'modello') {
      section.__modifica = null;
      mostraEsito(section, { tipo: 'fatto', versione: ora, da });
      /* cura 247 «esito visibile» (judge v3828): the end of the edit shows ITS outcome row, never the bottom of the chat; the chat
         host stops its follow first (`esitoInVista`, `legacy/app.js`); Hermes stops the stick-to-bottom during an inline edit
         (`thread/list.tsx:870-880`) */
      const riga = section.querySelector('.gu__modifica-esito');
      if (riga && typeof opzioni.modifica.esitoInVista === 'function') opzioni.modifica.esitoInVista(riga);
      else riga?.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    section.__modifica = { fase: stato.fermata ? 'campo' : 'errore', testo: istruzione };
    rimettiModifica(section, { fuoco: true });
  });
}

function rigaDellAttesa(doc, section, stato) {
  const riga = el(doc, 'div', 'gu__modifica gu__modifica-attesa');
  riga.setAttribute('role', 'status');
  riga.setAttribute('aria-live', 'polite');
  const giro = el(doc, 'span', 'gu__giro');
  giro.setAttribute('aria-hidden', 'true');
  const ferma = tastoPiccolo(doc, t('blocchi.edit.stop'));
  ferma.addEventListener('click', () => {
    stato.fermata = true;
    ferma.disabled = true;
    section.__ctxModifica.opzioni.modifica.ferma?.();
  });
  riga.append(giro, el(doc, 'span', 'gu__modifica-conto', t('blocchi.edit.waiting', { s: stato.secondi })), ferma);
  return riga;
}

function rigaDellEsito(doc, section, esito) {
  const riga = el(doc, 'div', 'gu-fatto gu__modifica-esito');
  riga.setAttribute('role', 'status');
  if (esito.tipo === 'tornato') {
    riga.textContent = t('blocchi.edit.undone', { n: esito.lasciata });
    return riga;
  }
  riga.append(doc.createTextNode(`${t('blocchi.edit.done', { n: esito.versione })} · `));
  const annulla = el(doc, 'button', 'gu__modifica-link', t('blocchi.edit.undo'));
  annulla.type = 'button';
  annulla.addEventListener('click', () => {
    const ctx = section.__ctxModifica;
    const storico = section.__storico;
    const nuovo = tornaAllaVersione(storico, esito.da, { lingua: lingua() });
    if (nuovo === storico) return;
    ctx.cambia(nuovo);
    mostraEsito(section, { tipo: 'tornato', versione: versioneDi(section), lasciata: esito.versione });
  });
  riga.append(annulla);
  return riga;
}

/*
 * The chat's side of «Modifica…» (row 247, round 4), given to the hook as `modifica.invia` by `legacy/app.js`. The wait ends ONLY with
 * the RunFinished/RunError of its chat and its run (server shapes: `src/agui-events.mjs`): a turn of another chat, of another run or of a
 * replayed history never closes it. Hermes drops a session event that is not the focused one (`use-preview-routing.ts:192`); Codex
 * hands TurnCompleted only to the waiter of the same thread (`codex-rs/tui/src/app/app_server_events.rs:343-349`).
 */
/* the bubble's words: a block with no title and no name reads «Modifica il blocco: …», never «Modifica «»: …» */
export const richiestaDellaModifica = ({ nome, titolo, istruzione }) => (titolo || nome
  ? t('blocchi.edit.request', { titolo: titolo || nome, istruzione }) : t('blocchi.edit.requestUntitled', { istruzione }));
/*
 * Round 5 (G4-R1): `inRigiocata` is true for the whole replay of a reconnection, gap included, so it cannot tell an old event from a new
 * one. The wait keeps the last `_sequenza` seen at the send (`sequenza`): at or below it is a replay, above it is new even inside a
 * replay. Hermes skips a replayed event at or below its last sequence (`acp_adapter/gateway_server.py:958`); with nothing to compare
 * (no sequence seen, or an event without one) the replay flag decides, as before.
 */
export function creaModificaDellaChat({ sessione, locale, manda, sequenza = () => 0 }) {
  const attese = new Map();
  function termina(attesa, esito) {
    if (!attesa || attese.get(attesa.sessione) !== attesa) return;
    attese.delete(attesa.sessione);
    attesa.fine(esito);
  }
  return {
    invia: ({ nome, titolo, istruzione, nuovo, testo, nodo }) => {
      const qui = sessione();
      const vista = Number(sequenza());
      const bolla = richiestaDellaModifica({ nome, titolo, istruzione });
      const creaNuovo = nuovo || locale();
      // The fence can include clipped cells, invisible characters and fields never drawn.
      // Only the rendered body is context. Never include the editor or another open panel.
      if (nodo) {
        const corpo = nodo.querySelector('.gu__dentro');
        testo = corpo?.innerText ?? corpo?.textContent ?? '';
      }
      const perIlModello = creaNuovo
        ? `${bolla}\n\n(${nome ? `block ${nome}` : 'this block'}: answer with a NEW block that has the change; this one stays as it is${testo ? `. Its text now:\n${testo}` : ''})`
        : `${bolla}\n\n(block ${nome}: change it in place with blocco_aggiorna)`;
      const id = nome || 'blocco';
      const blocco = { tipo: 'modifica', idBlocco: id, chiave: `modifica:${id}#${id}`, ...(titolo ? { titolo } : {}) };
      const invio = {};
      const inviata = manda(perIlModello, { mostra: bolla, blocco }, istruzione, creaNuovo ? 'nuovo' : 'blocco_aggiorna', invio);
      if (inviata === false) return false;
      termina(attese.get(qui), false);
      return new Promise((fine) => {
        const attesa = { invio, sessione: qui, run: null, fine, vista: Number.isSafeInteger(vista) && vista > 0 ? vista : null };
        attese.set(qui, attesa);
        // An HTTP refusal produces no run event. A late refusal cannot settle a newer edit.
        Promise.resolve(inviata).then(ok => { if (ok === false) termina(attesa, false); }, () => termina(attesa, false));
      });
    },
    occupato: () => attese.has(sessione()),
    lascia: () => termina(attese.get(sessione()), false),
    annullaPrimaDellInvio: () => {
      const attesa = attese.get(sessione());
      if (!attesa?.invio.annulla) return false;
      attesa.invio.annulla();
      termina(attesa, false);
      return true;
    },
    /* every event of the chat, with the chat it belongs to; a live RunError without `runId` (refused before it started) is ours */
    evento: (evento, { sessione: di, inRigiocata = false }) => {
      const attesa = attese.get(di);
      if (!attesa) return;
      const run = typeof evento?.runId === 'string' ? evento.runId : null;
      const vecchio = attesa.vista !== null && Number.isSafeInteger(evento._sequenza) ? evento._sequenza <= attesa.vista : inRigiocata;
      if (evento.type === 'RunStarted') { if (!vecchio && attesa.run === null) attesa.run = run; return; }
      if (evento.type !== 'RunFinished' && evento.type !== 'RunError') return;
      if (run !== null ? run !== attesa.run : vecchio) return;
      termina(attesa, evento.type === 'RunFinished' && (!evento.outcome?.type || evento.outcome.type === 'success'));
    },
  };
}
