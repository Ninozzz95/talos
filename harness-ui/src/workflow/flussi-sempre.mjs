/**
 * G1 flows, lot L2, piece d2 (17/12/2026; judge decision DECISIONE-GIUDICE-2026-12-17-L2-FLUSSI condition 1): the key of an
 * «always» given on the card of a workflow program.
 *
 * The key binds five things: the sha256 of the program text, the sha256 of its arguments' stable JSON (cure C1 of the judge's
 * re-read, MEDIO 4a: the same program with other arguments is another run the person never saw), the resolved project
 * folder, and the two caps the person saw on the card (agentiMax, maximum cost in USD). A relaunch skips the card only when
 * both fingerprints and the folder are the same AND the new dry run stays at or under both approved caps: one changed byte,
 * other arguments, another folder, or arguments that raise the agents or the cost bring the card back. Arguments JSON cannot
 * hold give no key at all (opencode docs/permissions, 17/12/2026: an «always» saves the tool's proposed pattern, so the
 * pattern must be as narrow as the run the person approved). It lives in the session consents (`consensiSessione.flussiSempre`), like the exact
 * commands (`comandiEsatti`): in memory, for the session only, never on disk in this piece. It never covers the children's
 * tools: they keep the normal session cards (condition 2).
 *
 * Sources (17/12/2026): hermes-agent-2026-12-02/tools/computer_use/tool.py:87-89 (an «always» is one allowlist entry keyed by
 * the gate's session key); codex-2026-12-02/codex-rs/protocol/src/protocol.rs:4658-4660 (ApprovedForSession: a session-scoped
 * cache); claude-code-2026-12-02/CHANGELOG.md:1923 («a rule alone is offered only when saving it would allow that command
 * again»). Web: pi-permission-system docs/session-approvals.md (session approvals are ephemeral, never persisted to disk).
 */
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { jsonStabile } from './json-stabile.mjs';

export const CAMPO_FLUSSI_SEMPRE = 'flussiSempre';

const IMPRONTA = /^[0-9a-f]{64}$/u;

/** The folder as compared: resolved; on Windows case does not matter. */
export function cartellaDelSempre(cartella) {
  const piena = resolve(String(cartella ?? ''));
  return process.platform === 'win32' ? piena.toLowerCase() : piena;
}

/** sha256 hex of the arguments' stable JSON (absent arguments count as null); null when JSON cannot hold them. */
export function improntaArgomentiFlusso(argomenti) {
  try { return createHash('sha256').update(jsonStabile(argomenti ?? null), 'utf8').digest('hex'); } catch { return null; }
}

function valido({ impronta, improntaArgomenti, cartella, agentiMax, maxUsd } = {}) {
  return IMPRONTA.test(String(impronta)) && IMPRONTA.test(String(improntaArgomenti)) && typeof cartella === 'string' && cartella !== ''
    && Number.isSafeInteger(agentiMax) && agentiMax >= 0 && typeof maxUsd === 'number' && Number.isFinite(maxUsd) && maxUsd >= 0;
}

const conArgomenti = (parti) => ({ ...parti, improntaArgomenti: improntaArgomentiFlusso(parti?.argomenti) });

/** One line per «always»: `<impronta>\n<improntaArgomenti>\n<cartella>\n<agentiMax>\n<maxUsd>`; `parti.argomenti` are the run's
    arguments. Null when a part is missing or malformed. */
export function chiaveSempreFlusso(parti) {
  const piene = conArgomenti(parti);
  if (!valido(piene)) return null;
  return [piene.impronta, piene.improntaArgomenti, cartellaDelSempre(piene.cartella), String(piene.agentiMax), String(piene.maxUsd)].join('\n');
}

function leggiChiave(riga) {
  if (typeof riga !== 'string') return null;
  const pezzi = riga.split('\n');
  if (pezzi.length !== 5) return null;
  const [impronta, improntaArgomenti, cartella, agenti, usd] = pezzi;
  const parti = { impronta, improntaArgomenti, cartella, agentiMax: Number(agenti), maxUsd: Number(usd) };
  return valido(parti) ? parti : null;
}

/** True when an «always» of this session covers this run: same program and arguments fingerprints, same folder, caps not above
    the approved ones. `parti.argomenti` are the new run's arguments. */
export function sempreCopreFlusso(consensiSessione, partiDelGiro) {
  const parti = conArgomenti(partiDelGiro);
  if (!valido(parti)) return false;
  const elenco = consensiSessione?.[CAMPO_FLUSSI_SEMPRE];
  if (!Array.isArray(elenco)) return false;
  const cartella = cartellaDelSempre(parti.cartella);
  return elenco.some((riga) => {
    const dato = leggiChiave(riga);
    return dato !== null && dato.impronta === parti.impronta && dato.improntaArgomenti === parti.improntaArgomenti && dato.cartella === cartella
      && parti.agentiMax <= dato.agentiMax && parti.maxUsd <= dato.maxUsd;
  });
}
