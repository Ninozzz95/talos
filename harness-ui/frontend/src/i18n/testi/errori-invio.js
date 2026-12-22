/*
 * The sentences of a push that git refused by itself (20/12/2026, 0.2.9), out of `errori.js` (size ratchet). Not an area of its own:
 * `index.js` joins them to the area `errori`, so the public keys stay `errori.GIT_PUSH_REJECTED.*`.
 * ⛔ No imports here, and `errori.js` never imports this file: the phone extractor loads each dictionary file alone.
 */
export default {
  it: {
    'GIT_PUSH_REJECTED.push_git_connection_settings': 'Non inviato: git si è fermato per le sue impostazioni di connessione prima di contattare il remoto, quindi non è partito niente. Git dice: {errore}. Controlla le chiavi http.* della configurazione di git.',
    'GIT_PUSH_REJECTED.push_login_refused': 'Non inviato: il remoto chiede l’accesso e quello salvato non vale più o manca, quindi non è partito niente. Accedi di nuovo a questo remoto e riprova.',
  },
  en: {
    'GIT_PUSH_REJECTED.push_git_connection_settings': 'Not sent: git stopped on its own connection settings before contacting the remote, so nothing left. Git said: {errore}. Check the http.* keys of the git configuration.',
    'GIT_PUSH_REJECTED.push_login_refused': 'Not sent: the remote asks for a login, and the saved one is missing or no longer valid, so nothing left. Sign in to this remote again, then retry.',
  },
};
