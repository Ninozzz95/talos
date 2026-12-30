/**
 * The sentence of a refused push (`GIT_PUSH_REJECTED`) that the person may read (20/12/2026, 0.2.10). Before, `secret`,
 * `secret-in-commit`, `push-transport-helper` and others were in no list of `public-problem.mjs`: the person read «The request could
 * not be completed», without knowing that a secret had stopped the push. Two ways out, and nothing else of the error goes through:
 *
 *  1. a FIXED sentence, only when the error's message is word for word one of this table (`tests/motivi-dell-invio.test.mjs` compares
 *     it with `git-service.mjs`). A message with anything added stays generic.
 *  2. the secret found in a commit: the sentence is BUILT here from the checked values, the error's message is never read. The commit
 *     is hexadecimal or nothing is said; the file name goes out only if it is a plain relative path. A name that looks like a
 *     credential (people do commit files named after a key) is left out: the person gets the commit, `git show --stat` gives the file.
 *
 * ⛔ On purpose NOT here: `push-http-ssl-off`, `push-http-proxy`, `push-http-setting`. Their sentences carry the name of a git setting
 *   (`http.<url>.proxy`), and that address may hold a user and a token. Doctor gets the reason and the setting without the address.
 */
import { formaDiSegretoNelTesto } from './forme-di-segreto.mjs';

export const FRASI_FISSE_DELL_INVIO = Object.freeze({
  'push-transport-helper': Object.freeze([
    'Not sent: the push address of this remote starts a program (a <name>:: transport such as ext::), which TALOS does not push through, so nothing left. Use an ssh or https address, or push from a terminal.',
    'Not sent: this remote names a transport helper program (remote.<name>.vcs), which TALOS does not push through, so nothing left. Remove that setting, or push from a terminal.',
  ]),
  'push-scheme-uppercase': Object.freeze(['Not sent: the push address of this remote writes its scheme in capital letters (such as HTTPS:// or SSH://). Git only knows lowercase schemes, so nothing left. Write the scheme in lowercase (https://, ssh://, http:// or file://).']),
  'push-scheme-unknown': Object.freeze(['Not sent: TALOS pushes only to ssh://, https://, http://, file://, user@host:path or a local folder. This push address uses another scheme, which makes git start a helper program (such as codecommit://), so nothing left. Use an ssh or https address, or push from a terminal.']),
  'push-remote-equals': Object.freeze(['Not sent: the remote name or address contains =, so TALOS cannot pin its network settings safely. Nothing left. Rename the remote or use an address without =, or push from a terminal.']),
  'push-url-rewrite': Object.freeze(['Not sent: a url.*.insteadOf or pushInsteadOf rule in the git settings rewrites the push address TALOS checked, so nothing left. Remove that rule (git config --get-regexp insteadof), or push from a terminal.']),
  'push-address-changed-stopped': Object.freeze(['Stopped: the push address of this remote changed after the secret check. The TALOS check stopped git before it sent the commits, but git had already connected to the new address, and a program set for that address may have run. Check the push addresses of this remote.']),
  // these two were already in the list of `public-problem.mjs`, but their sentences are over its 240 characters: never published
  'push-program-not-confirmed': Object.freeze(['Not sent: this repository sets its own push program (receivepack, sshCommand, gitProxy, a credential helper, a signing program, askPass or a config hook) that the confirmation card did not confirm, or it changed after the card, so nothing left. Open the card again on this computer, or push from a terminal.']),
  'push-not-verified': Object.freeze(['TALOS could not confirm what git did while sending: its address check did not run, or the push settings of this repository changed. Something may have been sent. Check the push addresses and the push program of this remote, and what reached it.']),
});

const COMMIT = /^[0-9a-f]{7,40}$/u;
// relative, Latin letters, digits and « ._+-»: no bracket, quote, comma or «:» that could rewrite the sentence, no invisible or right-to-left letter
const NOME_SEMPLICE = /^[A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u017f ._+-]+(?:\/[A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u017f ._+-]+)*$/u;
// «password hunter2.txt»: the word of a secret followed by anything but the end of the name or a common extension (separators already removed)
const PAROLA_DI_SEGRETO = /(?:password|passwd|passphrase|pwd|secret|segret[io]|token|key|chiave)(?!s?(?:txt|json|ya?ml|toml|ini|env|pem|md|[cm]?[jt]sx?|py)?$)/iu;
/** A file name that can be shown: a short plain relative path in which no piece looks like a credential. In doubt it is left out. */
export function nomeDiFileInnocuo(file) {
  if (typeof file !== 'string' || file.length > 60 || !NOME_SEMPLICE.test(file)) return false;
  if (file.split('/').some((pezzo) => pezzo === '.' || pezzo === '..')) return false;
  if (formaDiSegretoNelTesto(file) !== null || formaDiSegretoNelTesto(file.replace(/[ .+/]/gu, '')) !== null) return false; // also a key split by dots
  if (PAROLA_DI_SEGRETO.test(file.replace(/[ ._+/-]/gu, ''))) return false;
  // 16 characters or more, separators aside: with a capital, three digits or no separator it is a key more often than a name
  return !file.split('/').some((pezzo) => pezzo.replace(/[ ._+-]/gu, '').length >= 16 && /\p{Lu}|(?:\d.*){3}|[^ ._+-]{16}/u.test(pezzo));
}

/** The numbers of a refusal (how many addresses did not answer): the other reasons of a push never publish a text as a value. */
function soloNumeri(params) {
  const voci = params && typeof params === 'object' ? Object.entries(params).filter(([, v]) => typeof v === 'number') : [];
  return voci.length > 0 ? Object.fromEntries(voci) : null;
}

/**
 * `{ explanation, params }` for a refused push, `null` for any other error. `explanation` '' ⇒ the generic copy of the code;
 * `undefined` ⇒ a reason not handled here, `public-problem.mjs` decides with its list as before.
 */
export function rifiutoDellInvioPubblico(error) {
  if (error?.code !== 'GIT_PUSH_REJECTED' || typeof error.reason !== 'string') return null;
  if (error.reason === 'secret' || error.reason === 'secret-in-commit') {
    const { commit, file } = error.params && typeof error.params === 'object' ? error.params : {};
    if (typeof commit !== 'string' || !COMMIT.test(commit)) return { explanation: '', params: null };
    const colFile = error.reason === 'secret' && nomeDiFileInnocuo(file);
    return {
      explanation: `Not sent: a secret${colFile ? ` (${file})` : ''} is in commit ${commit}, and the remote does not have it yet. Remove it from the history first.`,
      params: colFile ? { commit, file } : { commit },
    };
  }
  if (!Object.hasOwn(FRASI_FISSE_DELL_INVIO, error.reason)) return { explanation: undefined, params: soloNumeri(error.params) };
  return { explanation: FRASI_FISSE_DELL_INVIO[error.reason].includes(error.message) ? error.message : '', params: null };
}

const MOTIVI_HTTP = new Set(['push-http-ssl-off', 'push-http-proxy', 'push-http-setting']);
// the key as git-service writes it, `http.<url>.<name>`: only the section and a name git knows are read, never the address between them
const CHIAVE_HTTP = /(?:\(|sets |read )(http|remote)\.(?:.*\.)?(proxy(?:authmethod|ssl(?:cert|key|certpasswordprotected|cainfo))?|ssl(?:verify|version|cipherlist|cert|key|certpasswordprotected|certtype|keytype|cainfo|capath|backend|try)|schannel(?:checkrevoke|usesslcainfo)|extraheader|cookiefile|savecookies|followredirects|emptyauth|proactiveauth|delegation|curloptresolve|pinnedpubkey|useragent|version|maxrequests|minsessions|noepsv)(?=\), which| is false| in its own settings| in your global)/iu;
/** What Doctor keeps of a refused push, never more than the person may read. `null`: the usual cleaning of `public-problem.mjs`. */
export function dettaglioDellInvio(error) {
  if (error?.code !== 'GIT_PUSH_REJECTED') return null;
  const messaggio = typeof error.message === 'string' ? error.message : '';
  if (MOTIVI_HTTP.has(error.reason)) {
    const [, sezione, nome] = CHIAVE_HTTP.exec(messaggio) ?? [];
    return nome ? `${error.reason}: ${sezione}.${nome}` : error.reason;
  }
  const pubblica = rifiutoDellInvioPubblico(error)?.explanation;
  return pubblica === undefined ? null : pubblica || error.reason; // null: what git or the remote said
}
