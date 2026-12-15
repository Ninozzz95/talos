/*
 * Area `seguiti` — le PROPOSTE DI SEGUITO (riga 238, 0.2.7): l'interruttore in Impostazioni → Chat e i pulsanti sotto l'ultima risposta.
 * Chiavi stabili `<gruppo>.<voce>` in camelCase, senza trattini (`index.js`). L'inglese è scritto per primo (regola 10), l'italiano è la
 * traduzione. ⛔ I testi delle proposte li scrive il modello: qui solo le parole intorno.
 */
export default {
  en: {
    'settings.title': 'Suggest next messages',
    'settings.help': 'After each reply, TALOS asks the chat model for up to three next messages: short ones become buttons under the reply, the first waits in the empty box and Tab accepts it. One extra request per reply, on the same model.',
    'settings.notSaved': 'Not saved: the switch is back where it was. Try again.',
    'settings.unavailable': 'This setting is not available right now.',
    'buttons.label': 'Suggested next messages',
    'buttons.send': 'Send: {testo}',
  },
  it: {
    'settings.title': 'Proponi i prossimi messaggi',
    'settings.help': 'Dopo ogni risposta TALOS chiede al modello della chat fino a tre messaggi da mandare dopo: quelli corti diventano pulsanti sotto la risposta, il primo aspetta nel campo vuoto e Tab lo accetta. Una richiesta in più a risposta, sullo stesso modello.',
    'settings.notSaved': 'Non salvato: l’interruttore è tornato com’era. Riprova.',
    'settings.unavailable': 'Questa impostazione ora non è disponibile.',
    'buttons.label': 'Prossimi messaggi proposti',
    'buttons.send': 'Manda: {testo}',
  },
};
