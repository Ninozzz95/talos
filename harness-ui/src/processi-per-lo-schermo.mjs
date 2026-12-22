/*
 * ⛔ Cura 0.2.9 (rilettura avversaria del giudice, 19/12/2026, R3) — LA RISPOSTA DEI PROCESSI, COME LA VEDE LO SCHERMO.
 *   `elencaProcessi` (session-registry.mjs, rotta `/processes` di http-app.mjs) dava il comando di ogni `shell` com'era negli argomenti,
 *   più gli argomenti grezzi e le segnalazioni della guardia di stallo che li ripetono: `curl -H "Authorization: Bearer sk-…" … &`
 *   faceva vedere il token al pannello Processi.
 * ⇒ Qui solo la COPIA per lo schermo, con la stessa regola della coda (`comandoSfondoPerLoSchermo`, sfondo-per-lo-schermo.mjs): il
 *   comando coperto, gli argomenti coperti campo per campo (`oscuraPerStruttura`), e nelle descrizioni della guardia il vero sostituito
 *   dal coperto. Gli eventi della sessione non si toccano: il modello legge sempre il vero.
 * Concorrenti: Hermes copre il comando di un processo in sottofondo prima di mostrarlo (`tools/process_registry.py:2653`,
 *   `redact_sensitive_text(command, code_file=True)`) e dà agli schermi una copia coperta degli argomenti (`agent/display.py:327`).
 */
import { oscuraFormeDiSegreto, oscuraPerStruttura } from './forme-di-segreto.mjs';
import { comandoSfondoPerLoSchermo } from './sfondo-per-lo-schermo.mjs';

/** Gli argomenti grezzi di una chiamata (il JSON che il modello ha mandato) coperti campo per campo; un JSON rotto come testo. */
function argomentiPerLoSchermo(grezzi) {
  if (typeof grezzi !== 'string' || !grezzi) return grezzi;
  let letti;
  try { letti = JSON.parse(grezzi); } catch { return oscuraFormeDiSegreto(grezzi); }
  const coperti = oscuraPerStruttura(letti);
  return JSON.stringify(coperti) === JSON.stringify(letti) ? grezzi : JSON.stringify(coperti);
}

function sostituisci(testo, coppie) {
  if (typeof testo !== 'string') return testo;
  let fuori = testo;
  for (const [vero, coperto] of coppie) if (typeof vero === 'string' && vero && vero !== coperto) fuori = fuori.split(vero).join(coperto);
  return fuori;
}

function processoPerLoSchermo(p) {
  if (!p || typeof p !== 'object') return p;
  const comando = comandoSfondoPerLoSchermo(p.comando);
  const argomentiGrezzi = argomentiPerLoSchermo(p.argomentiGrezzi);
  return comando === p.comando && argomentiGrezzi === p.argomentiGrezzi ? p : { ...p, comando, argomentiGrezzi };
}

function segnalazionePerLoSchermo(s) {
  if (!s || typeof s !== 'object') return s;
  const fuori = { ...s };
  if ('comando' in s) fuori.comando = comandoSfondoPerLoSchermo(s.comando);
  if ('argomenti' in s) fuori.argomenti = argomentiPerLoSchermo(s.argomenti);
  if ('descrizione' in s) fuori.descrizione = sostituisci(s.descrizione, [[s.argomenti, fuori.argomenti], [s.comando, fuori.comando]]);
  return Object.keys(fuori).every((k) => fuori[k] === s[k]) ? s : fuori;
}

/** La risposta di `elencaProcessi` per lo schermo: processi e segnalazioni della guardia con comandi e argomenti coperti. */
export function processiPerLoSchermo(risposta) {
  if (!risposta || risposta.ok !== true) return risposta;
  const processi = Array.isArray(risposta.processi) ? risposta.processi.map(processoPerLoSchermo) : risposta.processi;
  const segnalazioni = risposta.guardia?.segnalazioni;
  const guardia = Array.isArray(segnalazioni) ? { ...risposta.guardia, segnalazioni: segnalazioni.map(segnalazionePerLoSchermo) } : risposta.guardia;
  const uguali = guardia === risposta.guardia || guardia.segnalazioni.every((s, i) => s === segnalazioni[i]);
  return uguali && (processi === risposta.processi || processi.every((p, i) => p === risposta.processi[i])) ? risposta : { ...risposta, processi, guardia };
}
