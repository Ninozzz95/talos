// @ts-check
/**
 * 22/12/2026: why the security chip gave no key, in plain words, for the signature row in Settings. The notices of `firmatore.mjs`
 * keep the technical detail; these are the sentences the page shows, English first, then Italian. They say only what Windows
 * answered: where it cannot tell, neither do we.
 */
const causa = (/** @type {string} */ en, /** @type {string} */ it) => Object.freeze({ en, it });

/** Not the cause of a stop, so not in the list below: the chip answered a clear «no key», and the person's choice of software holds. */
export const CAUSA_CHIAVE_NON_TROVATA = causa(
  'The security chip of this PC answered, and TALOS did not find its signature key there.',
  'Il chip di sicurezza di questo PC ha risposto, e TALOS non ci ha trovato la sua chiave della firma.',
);

export const CAUSE_DELLA_FIRMA = Object.freeze({
  rifiutata: causa(
    'Windows did not confirm that the key is really inside the security chip of this PC. Someone may have replaced it.',
    'Windows non ha confermato che la chiave stia davvero nel chip di sicurezza di questo PC. Qualcuno potrebbe averla cambiata.',
  ),
  rifiutataRegistrata: causa(
    'Windows did not confirm that the key is really inside the security chip of this PC. Someone may have replaced it. TALOS already signed with a key of this chip, so it does not move to software.',
    'Windows non ha confermato che la chiave stia davvero nel chip di sicurezza di questo PC. Qualcuno potrebbe averla cambiata. TALOS ha già firmato con una chiave di questo chip, quindi non passa al software.',
  ),
  visto: causa(
    'The security chip of this PC answered before, and now Windows does not find it. It may have been turned off, or someone may have changed the chip or its key.',
    'Il chip di sicurezza di questo PC prima aveva risposto, e ora Windows non lo trova. Può essere stato spento, oppure qualcuno potrebbe aver cambiato il chip o la sua chiave.',
  ),
  registrata: causa(
    'TALOS has a key in the security chip of this PC, and now Windows does not find the chip. It may have been turned off in the startup settings of the PC.',
    'TALOS ha una chiave nel chip di sicurezza di questo PC, e ora Windows non trova il chip. Può essere stato spento nelle impostazioni di avvio del PC.',
  ),
  assente: causa(
    'Windows finds no security chip. If this PC has one, it may be turned off in the startup settings of the PC.',
    'Windows non trova nessun chip di sicurezza. Se questo PC ne ha uno, può essere spento nelle impostazioni di avvio del PC.',
  ),
  spento: causa(
    'The security chip is turned off in the startup settings of this PC, or the Windows service that talks to it is stopped.',
    'Il chip di sicurezza è spento nelle impostazioni di avvio di questo PC, oppure il servizio di Windows che gli parla è fermo.',
  ),
  servizioSpento: causa(
    'The Windows service «TPM Base Services» (TBS) is turned off. TALOS needs it to reach the security chip, where the signature key is kept. You can turn it on again from the Services app of Windows; if it is disabled, you may need the administrator of this PC. If you do not find it in the Services app, check that the chip is turned on in the startup settings of the PC. TALOS never turns it on by itself.',
    'Il servizio di Windows «TPM Base Services» (TBS) è spento. A TALOS serve per arrivare al chip di sicurezza, dove sta la chiave della firma. Puoi riaccenderlo dall’app Servizi di Windows; se risulta disabilitato, può servire l’amministratore del PC. Se nell’app Servizi non lo trovi, controlla che il chip sia acceso nelle impostazioni di avvio del PC. TALOS non lo riaccende mai da solo.',
  ),
  muto: causa(
    'The security chip is there, but it did not answer in time or gave an error. It may be busy or locked: wait a little, then try again.',
    'Il chip di sicurezza c’è, ma non ha risposto in tempo o ha dato un errore. Può essere occupato o bloccato: aspetta un poco, poi riprova.',
  ),
  incerta: causa(
    'Windows did not say clearly whether the key is in the security chip, so TALOS did not move to software.',
    'Windows non ha detto con chiarezza se la chiave sta nel chip di sicurezza, quindi TALOS non è passato al software.',
  ),
  prova: causa(
    'TALOS is running in test mode, and in test mode it does not touch the security chip.',
    'TALOS gira in modalità di prova, e in modalità di prova non tocca il chip di sicurezza.',
  ),
});
