/*
 * The sentences of a push that git refused by itself (20/12/2026, 0.2.9) and of a waiting message that cannot be edited or moved (row 316),
 * out of `errori.js` (size ratchet). Not an area of its own: `index.js` joins them to the area `errori`, so the public keys stay `errori.*`.
 * ⛔ No imports here, and `errori.js` never imports this file: the phone extractor loads each dictionary file alone.
 */
export default {
  it: {
    'GIT_PUSH_REJECTED.push_git_connection_settings': 'Non inviato: git si è fermato per le sue impostazioni di connessione prima di contattare il remoto, quindi non è partito niente. Git dice: {errore}. Controlla le chiavi http.* della configurazione di git.',
    'GIT_PUSH_REJECTED.push_login_refused': 'Non inviato: il remoto chiede l’accesso e quello salvato non vale più o manca, quindi non è partito niente. Accedi di nuovo a questo remoto e riprova.',
    'QUERY_INVALID.queue_answer_not_removable': 'Questa voce non l’hai scritta tu: non si può modificare, spostare né togliere',
    'QUERY_INVALID.queue_message_not_yours': 'Questa voce non l’hai scritta tu: non si può modificare né spostare',
    'QUERY_INVALID.queue_message_too_long_to_edit': 'Questo messaggio è troppo lungo per modificarlo qui: toglilo e riscrivilo',
    'QUERY_INVALID.queue_order_incomplete': 'Il nuovo ordine deve contenere ciascuno dei tuoi messaggi in attesa, una volta sola',
    'SESSION_NOT_READY.queue_changed': 'Intanto la coda è cambiata: guardala e riprova',
    'SESSION_NOT_READY.queue_message_in_edit': 'Stai modificando questo messaggio: prima salva o annulla la modifica',
    'SESSION_NOT_READY.queue_message_edited_elsewhere': 'Questo messaggio è già aperto in modifica in un’altra finestra',
    'SESSION_STORE_WRITE_FAILED.queue_change_not_saved_to_disk': 'Non è stato possibile salvare su disco la modifica alla coda: il messaggio resta com’era. Riprova.',
  },
  en: {
    'GIT_PUSH_REJECTED.push_git_connection_settings': 'Not sent: git stopped on its own connection settings before contacting the remote, so nothing left. Git said: {errore}. Check the http.* keys of the git configuration.',
    'GIT_PUSH_REJECTED.push_login_refused': 'Not sent: the remote asks for a login, and the saved one is missing or no longer valid, so nothing left. Sign in to this remote again, then retry.',
    'QUERY_INVALID.queue_answer_not_removable': 'You did not write this item: it cannot be edited, moved or removed',
    'QUERY_INVALID.queue_message_not_yours': 'This item was not written by you: it cannot be edited or moved',
    'QUERY_INVALID.queue_message_too_long_to_edit': 'This message is too long to be edited here: remove it and write it again',
    'QUERY_INVALID.queue_order_incomplete': 'The new order must contain each of your waiting messages exactly once',
    'SESSION_NOT_READY.queue_changed': 'The queue has changed in the meantime: check it and try again',
    'SESSION_NOT_READY.queue_message_in_edit': 'This message is being edited: save or cancel the edit first',
    'SESSION_NOT_READY.queue_message_edited_elsewhere': 'This message is already being edited in another window',
    'SESSION_STORE_WRITE_FAILED.queue_change_not_saved_to_disk': 'The change to the queue could not be saved to disk: the message stays as it was. Try again.',
  },
};
