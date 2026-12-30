/*
 * The refusals of a push (`GIT_PUSH_REJECTED`) are written by `git-service.mjs`, not by the session registry, and on more than one
 * line, so neither the registry scan nor `letterali-del-server.mjs` (code and sentence on one line) sees them (20/12/2026; the
 * entries came with e0c379b6e, 17/12/2026, and RIFIUTI-REG-02 called them leftovers).
 * An entry is legitimate only if git-service still has BOTH its reason and its sentence: the whole literal when the sentence has
 * no values, its longest fixed piece when it has some. Once the server stops saying it, the entry is a leftover again.
 */
import { readFileSync } from 'node:fs';

const CODICE = 'GIT_PUSH_REJECTED';
/* 0.2.9: git-invio-accesso.mjs holds the refusals about the login and the connection settings of a push, for git-service.mjs */
export const sorgenteDelServizioGit = () => ['git-service.mjs', 'git-invio-accesso.mjs'].map((f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8')).join('\n');

/** The reasons in the source: one literal, the two of a `cond ? 'a' : 'b'`, or the one that replaces a spread refusal's own. */
export function motiviDellInvio(sorgente = sorgenteDelServizioGit()) {
  const motivi = new Set();
  for (const m of sorgente.matchAll(/code: 'GIT_PUSH_REJECTED', motivo: '[a-z-]+', reason: ([^,]+),/gu)) {
    for (const l of m[1].matchAll(/'([a-z0-9]+(?:-[a-z0-9]+)*)'/gu)) motivi.add(l[1]);
  }
  for (const m of sorgente.matchAll(/\.\.\.indirizzoCambiato\([a-z]+\), reason: '([a-z0-9-]+)'/gu)) motivi.add(m[1]);
  return motivi;
}

/** A reason with two sentences has a second entry, `<reason>_vcs` (`push-transport-helper`: the address, or remote.<name>.vcs). */
export const chiaviDelMotivo = (motivo) => [motivo, `${motivo}-vcs`].map((m) => `${CODICE}.${m.replace(/-/gu, '_')}`);

/** The dictionary keys (without `errori.`) that repeat a refusal git-service still gives. */
export function vociDellInvio(dizionarioEn, sorgente = sorgenteDelServizioGit()) {
  const frasi = sorgente.replace(/\\'/gu, "'");
  const voci = new Set();
  for (const chiave of [...motiviDellInvio(sorgente)].flatMap(chiaviDelMotivo)) {
    const inglese = dizionarioEn[chiave];
    if (typeof inglese !== 'string') continue;
    const pezzi = inglese.split(/\{[a-zA-Z]+\}/u);
    const cercato = pezzi.length === 1 ? `'${inglese}'` : pezzi.sort((a, b) => b.length - a.length)[0];
    if (frasi.includes(cercato)) voci.add(chiave);
  }
  return voci;
}
