/*
 * Refusals added after `errori.js` reached its size ratchet (20/12/2026). Not an area of its own: `index.js` joins them to the
 * area `errori`, so the public keys stay `errori.<CODE>.<reason_with_underscores>`.
 * The English repeats the server's sentence word for word (`session-registry.mjs`, `git-service.mjs`): `testoErroreServer` finds the
 * entry by that sentence. ⛔ No imports here, and `errori.js` never imports this file: the phone extractor loads each file alone.
 */
export default {
  it: {
    'APPROVAL_ANSWER_FORBIDDEN.permission_answer_only_in_window': 'Rispondi a questa richiesta per una volta sola, nella finestra del desktop.',
    'NOT_FOUND.skill_not_found': 'Skill "{skillId}" non trovata',
    'GIT_PUSH_REJECTED.push_git_protocol': 'Non inviato: TALOS non invia a indirizzi git:// (non sono cifrati, e la loro impostazione del proxy non si può bloccare), quindi non è partito niente. Usa un indirizzo ssh o https, o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_hooks_unreadable': 'Non inviato: git non ha saputo elencare i ganci di questo deposito (un’impostazione hook.* potrebbe essere rotta), quindi TALOS non ha potuto spegnerli e non è partito niente. Correggi le impostazioni dei ganci (git hook list pre-push), o invia da un terminale.',
  },
  en: {
    'APPROVAL_ANSWER_FORBIDDEN.permission_answer_only_in_window': 'Answer this request once in the desktop window.',
    'NOT_FOUND.skill_not_found': 'Skill "{skillId}" not found',
    'GIT_PUSH_REJECTED.push_git_protocol': 'Not sent: TALOS does not push to git:// addresses (no encryption, and their proxy setting cannot be pinned), so nothing left. Use an ssh or https address, or push from a terminal.',
    'GIT_PUSH_REJECTED.push_hooks_unreadable': 'Not sent: git could not list the hooks of this repository (a hook.* setting may be broken), so TALOS could not turn them off and nothing left. Fix the hook settings (git hook list pre-push), or push from a terminal.',
  },
};
