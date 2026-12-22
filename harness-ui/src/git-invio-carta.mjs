/**
 * git-invio-carta.mjs - 20/12/2026, 0.2.9: what the push card shows of the programs the DEPOSIT defines (credential.helper, sshCommand...).
 * Before, only their names: a person confirmed a command without seeing it. The values come from the same reading whose fingerprint goes
 * back in `visto.programma`; here they only become text to look at: secrets covered, control and direction characters made visible,
 * a limit on length (start AND end stay) and on number, both declared. Only the desktop: the phone keeps the names.
 */
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs';

const MASSIMO = 480; const CODA = 160; const VOCI = 20;
/* controls, separators, and everything that has no shape of its own: bidi marks, zero width, fillers, tags, variation selectors */
const INVISIBILI = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu;
const visibile = (x) => x.replace(INVISIBILI, (c) => `⟨U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`);
function daMostrare(grezzo) {
  const coperto = oscuraFormeDiSegreto(String(grezzo ?? '').replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/]*@/giu, '$1…@'));
  const t = [...visibile(coperto)];
  if (t.length <= MASSIMO) return t.join('');
  return `${t.slice(0, MASSIMO - CODA).join('')} … (+${t.length - MASSIMO}) … ${t.slice(-CODA).join('')}`;
}
/** @param {{voci: string[][]}|null} programmi the reading of `programmiDInvioConValori` @returns {{voci: {chiave: string, valore: string}[], altri: number}} */
export function valoriPerLaCarta(programmi) {
  const voci = programmi?.voci ?? [];
  return { voci: voci.slice(0, VOCI).map(([k, v]) => ({ chiave: daMostrare(k), valore: daMostrare(v) })), altri: Math.max(0, voci.length - VOCI) };
}
