/**
 * fiducia-per-progetto.mjs: the two rules shared by everything of a project a person says yes to (MCP connectors, hooks, plugins).
 *
 * 1. The yes counts for ONE project (trust reviews of 22/12/2026): with the name and the content alone, a yes given in a project also
 *    started the same row of a repository cloned later. One file per item, so taking the trust away stays one deletion:
 *      { hash, fidatoIl,                      <- a yes outside projects (a connector of the user), and every yes saved before this rule
 *        progetti: { <real root>: { hash, fidatoIl } } }
 *    `cartella` is the project that defines the item. A yes saved without a project never covers an item of a project. The root is
 *    compared in its real form, whatever the letter case on Windows.
 * 2. The yes counts for the fingerprint that was SHOWN: what changed between the card and the click is refused, never trusted.
 */
import { promises as fsp, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { prontoDaRiscrivere } from './file-rotto.mjs';
import { scriviAtomico } from './research-store.mjs';

function radiceDelProgetto(cartella, deps) {
  try {
    const vera = (deps.realpathFn ?? realpathSync.native)(cartella);
    return process.platform === 'win32' ? vera.toLowerCase() : vera;
  } catch {
    throw Object.assign(new Error('The project folder cannot be resolved'), { code: 'TRUST_PROJECT_UNRESOLVED' });
  }
}

const eUnOggetto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The saved yeses of an item; a missing, unreadable or malformed file is no yes at all, never an error. */
export async function consensiSalvati(percorso, deps = {}) {
  try {
    const dati = JSON.parse(await (deps.readFileFn ?? fsp.readFile)(percorso, 'utf8'));
    if (!eUnOggetto(dati)) return { progetti: {} };
    return { ...dati, progetti: eUnOggetto(dati.progetti) ? dati.progetti : {} };
  } catch {
    return { progetti: {} };
  }
}

/* The worktrees THIS process made for a child: real folder -> { root it was copied from, identity of the folder on disk }. In memory only
   and written by `worktree-figlia.mjs` alone: a name, a session field or an archive proves nothing, and after a restart there is no yes. */
const WORKTREE_DELLE_FIGLIE = new Map();
const identita = (cartella) => { const s = statSync(cartella, { bigint: true }); return `${s.dev}:${s.ino}:${s.birthtimeNs}`; };
export function ricordaWorktreeFiglia(percorso, radice) {
  WORKTREE_DELLE_FIGLIE.set(radiceDelProgetto(percorso, {}), { madre: radiceDelProgetto(radice, {}), id: identita(percorso) });
}

/** The same folder in the project a child's worktree was copied from (the innermost one: a grandchild climbs step by step), or `null`. */
function dallaMadre(cartella) {
  for (let su = cartella; ; su = dirname(su)) {
    const nato = WORKTREE_DELLE_FIGLIE.get(su);
    if (nato) { try { return identita(su) === nato.id ? join(nato.madre, relative(su, cartella)) : null; } catch { return null; } }
    if (dirname(su) === su) return null;
  }
}

/** The yes for this project, or the one outside projects when there is no `cartella`; `undefined` when there is none. */
export function consensoPer(consensi, cartella, deps = {}) {
  if (cartella === undefined) return typeof consensi.hash === 'string' ? consensi : undefined;
  for (let radice = radiceDelProgetto(cartella, deps); radice !== null; radice = dallaMadre(radice)) {
    const consenso = Object.hasOwn(consensi.progetti, radice) ? consensi.progetti[radice] : undefined;
    if (typeof consenso?.hash === 'string') return consenso;
  }
  return undefined;
}

/** True when this same content has a yes elsewhere: in another project, or one saved without a project. */
export function fidatoAltrove(consensi, hash, vale = () => true) {
  return typeof hash === 'string' && [consensi, ...Object.values(consensi.progetti)].some((c) => c?.hash === hash && vale(c));
}

/** The saved yeses for who is about to rewrite the file, read ONCE: a damaged file is set aside first, one that cannot be read throws. */
async function consensiDaRiscrivere(percorso, deps) {
  let testo;
  try { testo = await (deps.readFileFn ?? fsp.readFile)(percorso, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return { progetti: {} }; throw e; }
  try {
    const { progetti, ...fuori } = JSON.parse(testo);
    if (progetti === undefined ? typeof fuori.hash === 'string' : eUnOggetto(progetti)) return { ...fuori, progetti: progetti ?? {} };
  } catch { /* not JSON: damaged, as below */ }
  prontoDaRiscrivere(percorso, 'rotto', (m) => console.warn(m));
  return { progetti: {} };
}

/* One write at a time per file: two yeses given together would each read the file without the other. */
const CODE = new Map();

/** Writes the yes, leaving those of the other projects where they are. The project is resolved first: a refusal writes nothing.
 *  A damaged file is set aside before; one that cannot be read or replaced stays as it is, and the yes is refused. */
export async function salvaConsenso(percorso, consenso, cartella, deps = {}) {
  const radice = cartella === undefined ? null : radiceDelProgetto(cartella, deps);
  const turno = (CODE.get(percorso) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { progetti, ...fuoriDaiProgetti } = await consensiDaRiscrivere(percorso, deps);
    const nuovi = radice === null ? { ...consenso, progetti } : { ...fuoriDaiProgetti, progetti: { ...progetti, [radice]: consenso } };
    await scriviAtomico(percorso, JSON.stringify(nuovi), deps);
  });
  CODE.set(percorso, turno);
  try { await turno; } catch (cause) {
    throw Object.assign(new Error('The file with your approvals cannot be opened right now: close any program using it and try again', { cause }), { code: 'TRUST_FILE_UNAVAILABLE' });
  } finally { if (CODE.get(percorso) === turno) CODE.delete(percorso); }
}

/** A hook, connector or extension that had the yes and lost it no longer runs, and nothing else says so: each is named once per conversation, never at every
 *  turn, and a new notice carries the names not said yet, checked again right before it goes (two turns can read together). Its id is new too: the page
 *  keeps one row per id. The lists are read at every turn, as when nothing is lost; only the fingerprints of what is already named are skipped.
 *  A yes with no project in it (up to 0.2.9) counted here too; one given only in another project never did: silence. A child speaks only from its own
 *  worktree, against its mother's project: after a restart that worktree is not remembered. The path decides the notice, never the trust. */
export async function avvisaFiduciaPersa(voce, fonti, trasmetti) {
  const madre = voce.padreId && voce.cartella.replace(/[\\/]\.worktrees[\\/]talos-figlia-[^\\/]+/gu, '');
  if (madre && madre === voce.cartella) return;
  const dette = () => new Set(voce.eventi?.flatMap((evento) => (evento?.value?.genere === 'fiducia' ? evento.value.file : [])));
  const prima = dette(), persi = [];
  for (const [carica, elenco, stato, nomeId, cartellaTrust] of fonti) {
    const voci = await Promise.resolve(carica({ cartella: voce.cartella })).then((letti) => letti[elenco] ?? [], () => []);
    for (const x of voci.filter(({ id }) => !prima.has(id))) {
      const motivo = async (cartella) => (await stato({ ...x, [nomeId]: x.id, cartellaTrust, cartella })).motivo, qui = await motivo(voce.cartella);
      if (qui !== 'fidato' && [qui, await motivo(), madre && await motivo(madre)].some((m) => /^(?:fidato|contenuto-cambiato|regola-precedente)$/u.test(m))) persi.push(x.id);
    }
  }
  const gia = dette(), file = persi.filter((id) => !gia.has(id));
  if (file.length > 0) trasmetti({ idAvviso: `fiducia-persa${gia.size > 0 ? `-${gia.size + 1}` : ''}`, genere: 'fiducia', file });
}

/** The refusal for an item that is no longer the one that was shown; `null` when it is. */
export function cambiatoDopoLaCarta(hash, impronta, nome, code) {
  return hash === impronta ? null : { erroreAvvio: `This ${nome} changed after it was shown, so it was not trusted. Look at it again.`, code };
}
