/**
 * git-invio-accesso.mjs - 20/12/2026, 0.2.9: a push to an http(s) remote that asks for the login, and a git that stops by itself.
 *
 * 1. `improntaFuoriDalDeposito`: the guard of round 27 (`aiutanteDiGuardia` in git-service.mjs) compares the configuration git sees at
 *    the moment of the login with the one TALOS read. The check (`ls-remote`) runs in a neutral folder, where git does not see the
 *    deposit: compared with the fingerprint of the deposit it was always different, and no private deposit could be sent. The check has
 *    its own fingerprint, read by git itself outside of every deposit (an `includeIf gitdir:` does not count there: filtering the
 *    list read in the deposit would not be the same). The push keeps the fingerprint of the deposit.
 * 2. `aiutantiDaFissare`: git gives a login that worked to EVERY helper in the list (`store`). When a helper of the person (system or
 *    global) answers for that address, the ones the deposit adds are not pinned: they would be given the person's token. A deposit
 *    with the only helper, or that empties the list first, keeps its own, confirmed on the card. A password in the address or in the
 *    proxy is given to every helper too, and no empty value takes it away: then no helper of the deposit is pinned. Same for a user
 *    name in the address that the deposit did not write: people write a token there alone (`https://<token>@host`). What the deposit
 *    wrote is read without includes (git calls `local` the lines a deposit includes, also `~/.gitconfig`), with no name of a person's
 *    address (global, system), and with none at all when its config file is a link: `elencoENomi`, under the same fingerprint.
 *    A deposit whose git dir shares its common dir with another one, and is not `<common>/worktrees/<id>` (a `.git` file with a
 *    `commondir` that points to another deposit of the person), has no name of its own: the lines of that deposit are not its own.
 *    A user name the person writes for the address (`credential.username`, `credential.<url>.username`, global or system) is given
 *    to every helper: the address is the person's, as with a name in it. A token in the PATH of an address the person wrote or
 *    rewrote (`url.http://host/<token>/`, `remote.<n>.pushurl` in global) never reaches the deposit's helper: its useHttpPath is
 *    pinned false for that address, and, when the person wrote a remote address, for every address the rewrites touch. A rule
 *    of the deposit that rewrites a remote address of the person (`url.https://.insteadOf=https://host/`) can put its path in the
 *    host: then no helper of the deposit is kept.
 * 3. `fermoPrimaDellaRete`, `nienteInviato`: the proof that git died on its connection settings (unknown SSL backend, curloptResolve
 *    with openssl on Git for Windows) before opening a connection. The same keys, with no network (`capabilities` on stdin), must
 *    stop git with code 128 and no answer, AND the command that failed must have said those same lines. Otherwise: no proof.
 * 4. `accessoEffettivo`: the user name and useHttpPath git uses in the deposit (two accounts), for the check outside of it.
 * 5. `accessoRifiutato`, `rifiutoDelControllo`: the remote asks for a login and the saved one is missing or refused.
 */
import { lstat, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { cartellaScratchAttesa, fuoriDaOgniDeposito } from './scratch.mjs';

const DEL_DEPOSITO = new Set(['local', 'worktree']);
const eHttp = (u) => /^https?:\/\//iu.test(u);

/** @param {Function} git the one of git-service.mjs @param {Function} improntaDiConfig @returns {Promise<string[]|null>} null = closed */
export async function improntaFuoriDalDeposito(git, improntaDiConfig) {
  const neutra = (await cartellaScratchAttesa('talos-controllo-')).replace(/\\/gu, '/');
  try {
    const r = await git(neutra, ['config', '--list', '--show-scope', '-z'], { tollera: true, ambiente: fuoriDaOgniDeposito(neutra) });
    const testo = String(r?.stdout ?? '');
    /* someone put a deposit in the folder just created: its keys never enter the fingerprint */
    if (r?.codice !== 0 || testo.split('\0').some((x, i) => i % 2 === 0 && DEL_DEPOSITO.has(x))) return null;
    return improntaDiConfig(testo);
  } finally { await rm(neutra, { recursive: true, force: true }).catch(() => {}); }
}

/** Does `credential.<context>.helper` answer for this address? On doubt (wildcards, partial forms) yes: the deposit's helper stays out. */
function vale(chiave, indirizzo) {
  if (chiave === 'credential.helper') return true;
  const contesto = chiave.slice('credential.'.length, -'.helper'.length);
  const host = contesto.replace(/^[a-z][a-z0-9+.-]*:\/\//iu, '').split('/')[0].split('@').at(-1).replace(/:\d*$/u, '');
  try { return !/^[a-z0-9.-]+$/iu.test(host) || host.toLowerCase() === new URL(indirizzo).hostname.toLowerCase(); } catch { return true; }
}
/** Does this key, left empty, empty the list for sure? The generic one, this address and its host do; on doubt no. */
function azzera(chiave, indirizzo) {
  if (chiave === 'credential.helper') return true;
  try { return [indirizzo, new URL(indirizzo).origin].some((x) => chiave === `credential.${x}.helper`); } catch { return false; }
}
const conParola = (u) => /^https?:\/\/[^/]*:[^/]*@/iu.test(u);
/** Whom an address names: all that stands before the last `@` of its host part, decoded as git does. '' = nobody. */
const nomeIn = (u) => { const host = String(u ?? '').replace(/^[a-z][a-z0-9+.-]*:\/\//iu, '').split('/')[0]; return decodifica(host.slice(0, Math.max(0, host.lastIndexOf('@')))); };
/** `git config --list --show-scope -z` as [scope, key, value] */
const voci = (elenco) => {
  const p = String(elenco ?? '').split('\0'); const v = [];
  for (let i = 0; i + 1 < p.length; i += 2) { const a = p[i + 1].indexOf('\n'); v.push(a < 0 ? [p[i], p[i + 1], ''] : [p[i], p[i + 1].slice(0, a), p[i + 1].slice(a + 1)]); }
  return v;
};
const baseDi = (k) => /^url\.(.+)\.(?:push)?insteadof$/u.exec(k)?.[1];
const nomeDi = ([, k, v]) => (/^remote\..+\.(?:push)?url$/u.test(k) ? nomeIn(v) : nomeIn(baseDi(k)));
/** The user names the deposit itself wrote in an address: remote.<n>.url/pushurl and url.<base>.* of its own files, read without
 *  includes, minus every name in an address of the person; `basi`: the rewrites (url.<base>) the deposit did not write.
 *  @param {string} soli `git config --no-includes --list --show-scope -z` @param {string} tutto the same with includes
 *  @param {boolean} collegato a config file of the deposit is a link: none of its names is surely the deposit's */
export function nomiDelDeposito(soli, tutto = soli, collegato = false) {
  const altrui = voci(tutto).filter(([a]) => !DEL_DEPOSITO.has(a));
  const indirizziAltrui = altrui.filter(([, k]) => /^remote\..+\.(?:push)?url$/u.test(k)).map(([, , v]) => v);
  const propri = collegato ? [] : voci(soli).filter(([a]) => DEL_DEPOSITO.has(a));
  const nomi = new Set(propri.map(nomeDi));
  for (const v of voci(tutto)) if (!DEL_DEPOSITO.has(v[0])) nomi.delete(nomeDi(v));
  const proprie = new Set(propri.map(([, k]) => baseDi(k)));
  nomi.basi = voci(tutto).filter(([a, k]) => baseDi(k) && (!DEL_DEPOSITO.has(a) || !proprie.has(baseDi(k)))).map(([, k]) => baseDi(k)).concat(indirizziAltrui);
  /* a remote address of the person, rewritten by any rule (also the deposit's): the path may be the person's */
  nomi.riscritte = indirizziAltrui.length ? voci(tutto).map(([, k]) => baseDi(k)).filter(Boolean) : [];
  /* a rule of the deposit that rewrites an address of the person can turn its path into the host: no helper of the deposit */
  nomi.presi = indirizziAltrui.some((u) => voci(tutto).some(([a, k, v]) => DEL_DEPOSITO.has(a) && baseDi(k) && u.toLowerCase().startsWith(v.toLowerCase())));
  nomi.utenti = altrui.filter(([, k]) => /^credential\.(?:.+\.)?username$/u.test(k)).map(([, k]) => k.replace(/username$/u, 'helper'));
  return nomi;
}
const collegato = async (p) => { try { return (await lstat(p)).isSymbolicLink() || (await stat(p)).nlink > 1; } catch (e) { return e?.code !== 'ENOENT'; } };
/** The list of the fingerprint and the names of the deposit read under it: whole list, list without includes and the links of the
 *  config files, whole list again. Changed in between, or git failed: null. @returns {Promise<{testo: string, nomi: Set}|null>} */
export async function elencoENomi(git, cartella) {
  const elenco = async (...x) => { const r = await git(cartella, ['config', ...x, '--list', '--show-scope', '-z'], { tollera: true }); return r?.codice === 0 ? String(r.stdout ?? '') : null; };
  const prima = await elenco(); const soli = await elenco('--no-includes');
  const file = await git(cartella, ['rev-parse', '--path-format=absolute', '--git-path', 'config', '--git-path', 'config.worktree', '--git-dir', '--git-common-dir'], { tollera: true });
  const righe = String(file?.stdout ?? '').split('\n').map((x) => x.trim()).filter(Boolean); const [dir, comune] = righe.slice(2);
  /* a git dir that shares the common one is only `<common>/worktrees/<id>`: else the lines read as `local` are of another deposit */
  const altrove = !comune || (dir !== comune && dirname(dir) !== `${comune}/worktrees`);
  const legato = file?.codice !== 0 || altrove || (await Promise.all(righe.slice(0, 2).map(collegato))).some(Boolean);
  const dopo = await elenco();
  return prima === null || soli === null || dopo !== prima ? null : { testo: prima, nomi: nomiDelDeposito(soli, prima, legato) };
}
/** @param {Array} aiutanti the `credential.*helper` entries [scope, key, value], in the order of git @param {string[]} indirizzi
 *  @param {string[]} proxy the effective proxies: never of the deposit (TALOS refuses those before), so a login there is the person's
 *  @param {Set<string>} nomi the ones of `nomiDelDeposito`; not given = none, so every user name in an address is the person's */
export function aiutantiDaFissare(aiutanti, indirizzi, proxy = [], nomi = new Set()) {
  const dellaPersona = (u) => conParola(u) || (eHttp(u) && ((nomeIn(u) !== '' && !nomi.has(nomeIn(u))) || (nomi.utenti ?? []).some((k) => vale(k, u))));
  /* git has the password already: it asks no helper for that address, and `store`s it to all of them. Nothing is lost without the deposit's */
  if (nomi.presi || indirizzi.some(dellaPersona) || proxy.some((p) => String(p ?? '').includes('@'))) return aiutanti.filter(([ambito, , v]) => v === '' || !DEL_DEPOSITO.has(ambito));
  const misto = indirizzi.filter(eHttp).some((u) => {
    let persona = false;
    let deposito = false;
    for (const [ambito, k, v] of aiutanti) {
      if (v === '' && azzera(k, u)) { persona = false; deposito = false; } else if (v !== '' && vale(k, u)) {
        if (DEL_DEPOSITO.has(ambito)) deposito = true; else persona = true;
      }
    }
    return persona && deposito;
  });
  const tenuti = misto ? aiutanti.filter(([ambito, , v]) => v === '' || !DEL_DEPOSITO.has(ambito)) : aiutanti;
  /* a helper of the deposit stays: the path of an address rewritten by the person (`url.http://host/<token>/`) is never given to it */
  const riscritti = tenuti.some(([a, , v]) => v !== '' && DEL_DEPOSITO.has(a)) ? indirizzi.filter((u) => eHttp(u) && ((nomi.basi ?? []).some((b) => /^[a-z][a-z0-9+.-]*:\/\/[^/]*\/./iu.test(b) && u.startsWith(b)) || (nomi.riscritte ?? []).some((b) => u.startsWith(b)))) : [];
  return [...tenuti, ...riscritti.map((u) => ['command', `credential.${u}.usehttppath`, 'false'])];
}

const righeDi = (testo) => String(testo ?? '').split('\n').map((r) => r.trim()).filter(Boolean);
const unaRiga = (x) => String(x ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
const decodifica = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
/* a path, also with spaces: quoted, up to its closing quote; bare, the words go on while a later one has a slash and does not start
   another path, then up to an extension, then while they are capitalised (a surname). On doubt it covers more. */
const INIZIO = String.raw`(?:[A-Za-z]:[\\/]|[\\/])`;
const FRA_VIRGOLETTE = new RegExp(String.raw`(['"])${INIZIO}.*?\1(?![\p{L}\p{N}])`, 'gu');
const NUDO = new RegExp(String.raw`(^|[\s'"(=])${INIZIO}[^\s'"]*(?:(?: (?!${INIZIO})[^\s'"\\/]+)* (?!${INIZIO})[^\s'"\\/]+[\\/][^\s'"]*)*(?:(?: [^\s'"\\/:]+){0,2} [^\s'"\\/:]*\.[A-Za-z0-9]{1,5}(?![\p{L}\p{N}]))?(?: \p{Lu}[^\s'"]*)*`, 'gu');
/** What git said, for the person: one short line, without addresses, logins, proxies or paths. */
export function erroreDiGitPulito(testo, indirizzi = [], proxy = []) {
  let t = unaRiga(testo);
  const aghi = new Set();
  for (const u of [...indirizzi, ...proxy].map(unaRiga)) {
    const nudo = u.replace(/^[a-z][a-z0-9+.-]*:\/\//iu, '');
    const utente = nudo.slice(0, Math.max(0, nudo.lastIndexOf('@')));
    for (const x of [u, nudo, utente, utente.includes(':') ? utente.slice(utente.indexOf(':') + 1) : '']) for (const y of [x, unaRiga(decodifica(x))]) if (y) aghi.add(y);
  }
  for (const x of [...aghi].sort((a, b) => b.length - a.length)) t = t.split(x).join('…');
  t = t.slice(0, 4000).replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s'"]*/giu, '$1…').replace(/[^\s'"]*@[^\s'"]*/gu, '…')
    .replace(FRA_VIRGOLETTE, '$1…$1').replace(NUDO, '$1…').replace(/^fatal: /u, '');
  return t.length > 110 ? `${t.slice(0, 109)}…` : t;
}
/** The user name and useHttpPath git uses for each address IN the deposit, as keys for the check. git itself is asked (`credential
 *  fill`): which key wins is not what `--get-urlmatch` says. The only helper is this one: it repeats the question and closes. */
const CHI_CHIEDE = 'credential.helper=!f() { while IFS= read -r l; do case "$l" in username=*|path=*) printf "talos-chiede %s\\n" "$l" >&2;; esac; done; echo "talos-chiede fine" >&2; echo quit=1; }; f';
export async function accessoEffettivo(git, cartella, indirizzi) {
  const chiavi = [];
  for (const u of indirizzi.filter((x) => eHttp(x) && !conParola(x))) {
    const r = await git(cartella, ['-c', 'credential.helper=', '-c', CHI_CHIEDE, '-c', 'core.askPass=', 'credential', 'fill'], { tollera: true, timeoutMs: 10_000, ingresso: `url=${u}\n\n`, ambiente: { GIT_TERMINAL_PROMPT: '0' } });
    const dette = String(r?.stderr ?? '').split('\n').filter((x) => x.startsWith('talos-chiede ')).map((x) => x.slice('talos-chiede '.length));
    if (dette.at(-1) !== 'fine') continue; // git did not get to ask: the check goes on with what it sees by itself
    const utente = dette.find((x) => x.startsWith('username='));
    if (utente !== undefined) chiavi.push('-c', `credential.${u}.${utente}`);
    chiavi.push('-c', `credential.${u}.useHttpPath=${dette.some((x) => x.startsWith('path='))}`);
  }
  return chiavi;
}
/** Did git itself (not a `remote:` line) say that the login is missing or refused? Read with LC_ALL=C. */
export const accessoRifiutato = (testo) => /^fatal: (?:Authentication failed for|could not read (?:Username|Password) for) /mu.test(String(testo ?? ''));
const ACCESSO = Symbol('login refused');
/** Why one address did not answer to the check: the login, what git said about its settings, or null (it cannot be reached). */
export async function perche(git, dove, u, errore) {
  return accessoRifiutato(errore) ? ACCESSO : fermoPrimaDellaRete(git, dove, u, String(errore).split('\n'));
}
/** One reason for all the addresses, or null. */
export const motivoUnico = (motivi) => (motivi.every((m) => m === ACCESSO) || motivi.every((m) => typeof m === 'string' && m) ? motivi[0] : null);
/** @param {object} dove { cartella, ambiente, chiavi }: the folder, the environment and the pinned keys of the command that failed
 *  @param {string[]} righe the local lines that command wrote @param {number} volte how many times they must be there
 *  @returns {Promise<string|null>} what git said, cleaned; null = not proved */
export async function fermoPrimaDellaRete(git, { cartella, ambiente, chiavi }, indirizzo, righe, volte = 1) {
  if (!eHttp(indirizzo)) return null;
  /* no login here: the list of helpers is emptied as the last key, no proactive login, no password of the certificate */
  const mute = ['credential.helper=', `http.${indirizzo}.proactiveAuth=none`, `http.${indirizzo}.sslCertPasswordProtected=false`].flatMap((x) => ['-c', x]);
  const r = await git(cartella, [...chiavi, ...mute, `remote-${/^https:/iu.test(indirizzo) ? 'https' : 'http'}`, indirizzo, indirizzo],
    { tollera: true, timeoutMs: 10_000, ingresso: 'capabilities\n', ambiente: { ...ambiente, GIT_TERMINAL_PROMPT: '0' } });
  const dette = righeDi(r?.stderr);
  if (r?.codice !== 128 || String(r.stdout ?? '').trim() !== '' || dette.length === 0) return null;
  if (!dette.every((d) => righe.filter((x) => x.trim() === d).length >= volte)) return null;
  const proxy = chiavi.map((x) => /^(?:http|remote)\..*\.proxy=(.+)$/su.exec(x)?.[1]).filter(Boolean);
  return erroreDiGitPulito(dette.join(' '), [indirizzo], proxy);
}
/** After a push that failed with the settings changed under it: proved that git connected to nobody? Only if every address stops git
 *  before the network, git said so once per address, and nothing but `http.*` changed (another program could have sent). */
export async function nienteInviato(git, dove, indirizzi, esito, righe, prima, dopo) {
  if (!esito.codice || String(esito.stdout ?? '').trim() !== '') return null;
  const senzaHttp = (voci) => JSON.stringify(voci.filter(([, k]) => !k.startsWith('http.')));
  if (!prima || !dopo || indirizzi.length === 0 || senzaHttp(prima) !== senzaHttp(dopo)) return null;
  let detto = null;
  for (const u of indirizzi) { detto = await fermoPrimaDellaRete(git, dove, u, righe, indirizzi.length); if (!detto) return null; }
  return detto;
}
/** The refusal for the person: its own reason, never «unreachable» nor «something may have been sent». */
export const rifiutoPerLeImpostazioni = (errore, remoto, ramo) => ({
  ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'git-fermo-prima-della-rete', reason: 'push-git-connection-settings', params: { errore }, remoto, ramo,
  erroreAvvio: `Not sent: git stopped on its own connection settings before contacting the remote, so nothing left. Git said: ${errore}`,
});
/** The refusal after the check: the login, or the settings. */
export const rifiutoDelControllo = (motivo, remoto, ramo) => (motivo !== ACCESSO ? rifiutoPerLeImpostazioni(motivo, remoto, ramo) : {
  ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'accesso-rifiutato', reason: 'push-login-refused', remoto, ramo,
  erroreAvvio: 'Not sent: the remote asks for a login, and the saved one is missing or no longer valid, so nothing left. Sign in to this remote again, then retry.',
});
