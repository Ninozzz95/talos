/*
 * Refusals added after `errori.js` reached its size ratchet (20/12/2026). Not an area of its own: `index.js` joins them to the
 * area `errori`, so the public keys stay `errori.<CODE>.<reason_with_underscores>`.
 * The English repeats the server's sentence word for word (`session-registry.mjs`, `git-service.mjs`): `testoErroreServer` finds the
 * entry by that sentence. ⛔ No imports here, and `errori.js` never imports this file: the phone extractor loads each file alone.
 */
export default {
  it: {
    'APPROVAL_ANSWER_FORBIDDEN.permission_answer_only_in_window': 'Rispondi a questa richiesta per una volta sola, nella finestra del desktop.',
    'APPROVAL_ANSWER_FORBIDDEN.permission_yes_only_on_computer': 'Questo si consente solo sul computer. Da questo dispositivo puoi solo negare.',
    'APPROVAL_WORLD_CHANGED.message': 'Dopo questa richiesta TALOS ha continuato a lavorare: i file possono essere cambiati.',
    'APPROVAL_WORLD_CHANGED.permission_world_changed': 'Dopo questa richiesta TALOS ha continuato a lavorare: i file possono essere cambiati.',
    'PAIR_COMPUTER_IN_USE.message': 'TALOS sta usando il computer: aspetta che finisca, poi conferma tu il codice',
    'NOT_FOUND.skill_not_found': 'Skill "{skillId}" non trovata',
    'GIT_PUSH_REJECTED.push_git_protocol': 'Non inviato: TALOS non invia a indirizzi git:// (non sono cifrati, e la loro impostazione del proxy non si può bloccare), quindi non è partito niente. Usa un indirizzo ssh o https, o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_hooks_unreadable': 'Non inviato: git non ha saputo elencare i ganci di questo deposito (un’impostazione hook.* potrebbe essere rotta), quindi TALOS non ha potuto spegnerli e non è partito niente. Correggi le impostazioni dei ganci (git hook list pre-push), o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_transport_helper_vcs': 'Non inviato: questo remoto indica un programma di trasporto (remote.<nome>.vcs), e TALOS non invia così, quindi non è partito niente. Togli quell’impostazione, o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_scheme_uppercase': 'Non inviato: l’indirizzo d’invio di questo remoto scrive lo schema in maiuscolo (come HTTPS:// o SSH://). Git conosce solo gli schemi in minuscolo, quindi non è partito niente. Scrivi lo schema in minuscolo (https://, ssh://, http:// o file://).',
    'GIT_PUSH_REJECTED.push_scheme_unknown': 'Non inviato: TALOS invia solo a ssh://, https://, http://, file://, utente@host:percorso o una cartella locale. Questo indirizzo usa un altro schema, che fa partire a git un programma aiutante (come codecommit://), quindi non è partito niente. Usa un indirizzo ssh o https, o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_remote_equals': 'Non inviato: il nome o l’indirizzo del remoto contiene =, quindi TALOS non può bloccare in modo sicuro le sue impostazioni di rete. Non è partito niente. Rinomina il remoto o usa un indirizzo senza =, o invia da un terminale.',
    'GIT_PUSH_REJECTED.push_url_rewrite': 'Non inviato: una regola url.*.insteadOf o pushInsteadOf nelle impostazioni di git riscrive l’indirizzo d’invio che TALOS ha controllato, quindi non è partito niente. Togli quella regola (git config --get-regexp insteadof), o invia da un terminale.',
  },
  en: {
    'APPROVAL_ANSWER_FORBIDDEN.permission_answer_only_in_window': 'Answer this request once in the desktop window.',
    'APPROVAL_ANSWER_FORBIDDEN.permission_yes_only_on_computer': 'You can allow this only on the computer. From this device you can only deny it.',
    'APPROVAL_WORLD_CHANGED.message': 'TALOS kept working after this request: files may have changed.',
    'APPROVAL_WORLD_CHANGED.permission_world_changed': 'TALOS kept working after this request: files may have changed.',
    'PAIR_COMPUTER_IN_USE.message': 'TALOS is using the computer: wait until it finishes, then confirm the code yourself',
    'NOT_FOUND.skill_not_found': 'Skill "{skillId}" not found',
    'GIT_PUSH_REJECTED.push_git_protocol': 'Not sent: TALOS does not push to git:// addresses (no encryption, and their proxy setting cannot be pinned), so nothing left. Use an ssh or https address, or push from a terminal.',
    'GIT_PUSH_REJECTED.push_hooks_unreadable': 'Not sent: git could not list the hooks of this repository (a hook.* setting may be broken), so TALOS could not turn them off and nothing left. Fix the hook settings (git hook list pre-push), or push from a terminal.',
    'GIT_PUSH_REJECTED.push_transport_helper_vcs': 'Not sent: this remote names a transport helper program (remote.<name>.vcs), which TALOS does not push through, so nothing left. Remove that setting, or push from a terminal.',
    'GIT_PUSH_REJECTED.push_scheme_uppercase': 'Not sent: the push address of this remote writes its scheme in capital letters (such as HTTPS:// or SSH://). Git only knows lowercase schemes, so nothing left. Write the scheme in lowercase (https://, ssh://, http:// or file://).',
    'GIT_PUSH_REJECTED.push_scheme_unknown': 'Not sent: TALOS pushes only to ssh://, https://, http://, file://, user@host:path or a local folder. This push address uses another scheme, which makes git start a helper program (such as codecommit://), so nothing left. Use an ssh or https address, or push from a terminal.',
    'GIT_PUSH_REJECTED.push_remote_equals': 'Not sent: the remote name or address contains =, so TALOS cannot pin its network settings safely. Nothing left. Rename the remote or use an address without =, or push from a terminal.',
    'GIT_PUSH_REJECTED.push_url_rewrite': 'Not sent: a url.*.insteadOf or pushInsteadOf rule in the git settings rewrites the push address TALOS checked, so nothing left. Remove that rule (git config --get-regexp insteadof), or push from a terminal.',
  },
};
