import { t } from './lingua.js';

/*
 * ⭐ 27/10/2026 (parità col Mobile, T8; owner «ogni parola in inglese e italiano»): il nome di un argomento d'attrezzo nel corpo
 *   dell'attività si legge nella lingua dell'interfaccia — «path:» / «percorso:» — invece del campo grezzo dello schema, che nel
 *   kernel è misto italiano/inglese (percorso, comando, path, query…). Le voci stanno in `app.activity.arg.<campo>`; la guardia
 *   `tests/unit/etichette-argomenti.test.mjs` legge i campi dagli schemi del kernel e pretende una voce per ognuno.
 *   Un campo senza voce (un server MCP, un attrezzo nuovo) resta il suo nome grezzo: è un identificatore, come il codice. È la
 *   ricaduta sulla chiave di i18next (configuration-options, «fallback to key», letto il 27/10/2026), qui sul nome del campo.
 *   Il Mobile legge le stesse voci con la stessa ricaduta.
 */
export function etichettaArgomento(nome) {
  const campo = String(nome ?? '');
  if (!/^[A-Za-z0-9_]+$/u.test(campo)) return campo;
  const chiave = `app.activity.arg.${campo}`;
  const voce = t(chiave);
  return voce === chiave ? campo : voce;
}

/*
 * ⭐ 11/12/2026, riga 47 (P1): anche il VALORE di un argomento annidato si legge. La carta del computer use manda
 *   `apps: [{ name, exe }]` (talosHarness.mjs, schema di `computer_use`) e il corpo della riga mostrava `[{"name":…,"exe":…}]`.
 *   Un oggetto piatto con campi da schema diventa «nome: System Information · file del programma: msinfo32.exe» (i nomi dalle
 *   voci di `etichettaArgomento`), un elenco (di questi oggetti o di valori semplici) un elemento per riga. Il resto resta il JSON di prima: una forma che
 *   non si sa leggere (un server MCP, oggetti dentro oggetti) non si indovina; `valoreGrezzo` lo dice, e chi disegna la mette
 *   dentro «Dettagli tecnici», chiuso, come Hermes tiene il grezzo dietro un'apertura chiusa di serie
 *   (`apps/desktop/src/components/assistant-ui/tool/fallback.tsx:121-124`, clone del 02/12). Il Mobile legge le stesse voci.
 */
const semplice = (v) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

function oggettoLeggibile(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const voci = Object.entries(v);
  return voci.length > 0 && voci.every(([k, x]) => /^[A-Za-z0-9_]+$/u.test(k) && semplice(x));
}

const vuoto = (v) => v !== null && typeof v === 'object' && Object.keys(v).length === 0;
const leggibile = (v) => oggettoLeggibile(v) || (Array.isArray(v) && v.length > 0 && v.every((x) => semplice(x) || oggettoLeggibile(x)));

const rigaDiOggetto = (o) => Object.entries(o).map(([k, x]) => `${etichettaArgomento(k)}: ${x}`).join(' · ');

/** Il valore di un argomento come si legge nel corpo della riga: un elemento per riga, i campi coi nomi della lingua scelta. */
export function valoreArgomento(valore) {
  if (typeof valore === 'string') return valore;
  if (!leggibile(valore)) return JSON.stringify(valore);
  if (!Array.isArray(valore)) return rigaDiOggetto(valore);
  return valore.map((x) => (semplice(x) ? String(x) : rigaDiOggetto(x))).join('\n');
}

/** true per un oggetto o un elenco che `valoreArgomento` lascia in JSON: va mostrato solo dentro «Dettagli tecnici». Vuoti esclusi. */
export function valoreGrezzo(valore) {
  return valore !== null && typeof valore === 'object' && !vuoto(valore) && !leggibile(valore);
}
