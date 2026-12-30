/* The two files of the computer use control, recognised by name in a shell command or in a path. Moved as it was out of
   `session-registry.mjs` (20/12/2026): pure functions, no state. */
import { basename as nomeDelPercorso } from 'node:path';
import { FILE_DI_CONTROLLO } from '../path-policy.mjs';

/*
 * ⛔ Decisione 373 dell'owner (07/11/2026, «Prima del rilascio»): fuori dall'Accesso pieno un comando della shell che NOMINA uno dei due
 *   file del controllo del computer chiede la carta, come Hermes (tools/approval_detection.py:24-25: il file di configurazione «IS the
 *   security policy», e la copertura dal terminale, «sed -i, tee, >, cp», accompagna il divieto degli attrezzi dei file). I nomi vengono
 *   da FILE_DI_CONTROLLO (path-policy.mjs), un posto solo: il nome intero, la radice senza estensione e il nome senza il punto davanti.
 * ⛔ Giro 5, ridirezione del giudice (08/11/2026 00:35, regola di arresto): quattro giri di automa sul testo del comando hanno lasciato
 *   glob veri senza carta, tempo quadratico e rumore (`ls -la .*.json`). Nessuno dei tre concorrenti lo fa: Hermes riconosce il nome,
 *   Codex e Claude Code si affidano alla sandbox. Il cancello torna ai soli NOMI IN CHIARO, quattro letture e nient'altro:
 *   - il nome letterale;
 *   - il nome dentro virgolette semplici o doppie, anche a metà nome e anche le tipografiche che PowerShell legge come virgolette
 *     (U+2018-U+201F), che si tolgono prima del confronto;
 *   - il nome spezzato da barra rovescia + a capo (Hermes tools/approval_detection.py:529);
 *   - maiuscole e minuscole diverse (Windows non distingue).
 *   Glob, classi, escape, `$'..'`, `${..}`, graffe e grafie note solo quando il comando gira passano senza carta: le prende la 374
 *   (impronta dei due file prima e dopo il comando). Tempo lineare: tre sostituzioni e un `includes`.
 *   ⚠ Limite dichiarato, lo stesso di Hermes: un comando che scrive il file SENZA nominarlo in chiaro passa senza carta. Non è una
 *   barriera, è la carta per il caso visibile.
 */
const NOMI_DEL_COMPUTER_USE = Object.freeze(FILE_DI_CONTROLLO.file.filter((f) => f.startsWith('.computer-use-'))
  .flatMap((f) => { const radice = f.toLowerCase().replace(/\.json$/, ''); return [radice, radice.slice(1) + '.json']; }));
const VIRGOLETTE_DELLA_SHELL = /["'\u2018-\u201f]/g;
const pianoDelComando = (comando) => comando.replace(/\\\r?\n/g, '').replace(VIRGOLETTE_DELLA_SHELL, '').toLowerCase();
export function comandoNominaFileDelComputerUse(comando) {
  if (typeof comando !== 'string' || comando.length === 0) return false;
  const piano = pianoDelComando(comando);
  return NOMI_DEL_COMPUTER_USE.some((nome) => piano.includes(nome));
}
/* Owner 20/12/2026: in accesso completo i due file del computer use non chiedono più (supera 374 giro 8, decisioni 323 e 370): la chat
   riceve l'avviso (`git-senza-carta.mjs`). Negli altri livelli la carta resta. Il nome come lo apre il kernel su Windows:
   maiuscole e minuscole uguali, senza lo stream NTFS (`x.json::$DATA` è `x.json`). I punti e gli spazi in coda restano: Node li tiene
   (misurato il 12/11/2026, `a.json.` scritto da Node è un altro file), come `ePercorsoDiControllo` in path-policy. */
const FILE_DEL_COMPUTER_USE = Object.freeze(FILE_DI_CONTROLLO.file.filter((f) => f.startsWith('.computer-use-')).map((f) => f.toLowerCase()));
export function scriveUnFileDelComputerUse(percorso) {
  if (typeof percorso !== 'string' || percorso.length === 0) return false;
  const nome = nomeDelPercorso(percorso).toLowerCase().replace(/:.*$/u, '');
  return FILE_DEL_COMPUTER_USE.includes(nome);
}
/* ⛔ Decisione 374 giro 2 (revisore A, A2): dopo una carta 373 accettata si adottano SOLO i file custoditi che il comando nomina, con lo
   stesso riconoscimento della carta; l'altro file resta custodito (un processo che lo scrive durante il comando torna indietro). */
export function fileDelComputerUseNominati(comando, custoditi) {
  if (typeof comando !== 'string' || comando.length === 0) return [];
  const piano = pianoDelComando(comando);
  return custoditi.filter((f) => {
    const radice = nomeDelPercorso(f).toLowerCase().replace(/\.json$/, '');
    return piano.includes(radice) || piano.includes(`${radice.slice(1)}.json`);
  });
}
