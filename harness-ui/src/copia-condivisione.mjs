import { messaggiDaEventi } from './conversazioni-per-il-modello.mjs';
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs';
import { contieneValoreNoto, ripulisciTestoComune } from './segnalazione-comune.mjs';
import { aggiungiValore, segretiDelPortachiavi } from './segnalazione-segreti-portachiavi.mjs';
import { valoriDelleChiaviConosciute } from './kernel/talosHarness.mjs';

// Una lista chiusa di messaggi. Non serializzare il journal per poi togliere
// singoli campi: anche un tipo di evento introdotto domani deve restare fuori.
export async function copiaCondivisione(eventi, {
  providerStore, searchSourceStore, portachiaviSegnalazione, riapriPortachiaviSegnalazione,
  token, ambiente = process.env,
} = {}) {
  if (!Array.isArray(eventi)) throw new TypeError('Invalid session events');
  const noti = await valoriDelleChiaviConosciute({ ambiente });
  try {
    let portachiavi = portachiaviSegnalazione;
    if (!portachiavi && riapriPortachiaviSegnalazione) {
      portachiavi = await riapriPortachiaviSegnalazione();
      if (!portachiavi) throw new Error();
    }
    if (portachiavi) {
      for (const valore of await segretiDelPortachiavi({ keyring: portachiavi })) aggiungiValore(noti, valore);
    }
    for (const valore of await providerStore?.segretiInMemoria?.() ?? []) aggiungiValore(noti, valore);
    aggiungiValore(noti, searchSourceStore?.perKernel?.()?.ricercaWeb?.apiKey);
    aggiungiValore(noti, token);
  } catch {
    // Non offrire l'esportazione integrale come ripiego.
    throw Object.assign(new Error('Cannot prepare the share copy'), { code: 'PROVIDER_STORE_UNAVAILABLE' });
  }
  const valori = [...noti];
  const conclusi = new Set(eventi.filter(e => e?.type === 'TextMessageEnd').map(e => e.messageId));
  const pubblicabili = eventi.filter(e => {
    if (e?.type === 'RunStarted') {
      return !e.input?.comandoDiretto && !['risposta-domanda', 'risposta-permesso', 'risposta-piano'].includes(e.input?.origine);
    }
    return e?.type === 'TextMessageContent' && !!e.messageId && conclusi.has(e.messageId);
  });
  // Prima si ricompone una risposta intera: una credenziale può arrivare in più pezzi.
  const copri = testo => {
    if (contieneValoreNoto(testo, valori)) return '[redacted]';
    const pulito = ripulisciTestoComune(oscuraFormeDiSegreto(testo));
    return contieneValoreNoto(pulito, valori) ? '[redacted]' : pulito;
  };
  const messaggi = messaggiDaEventi(pubblicabili, { copri }).map(({ ruolo, testo }) => ({ ruolo, testo }));
  return { schema: 'talos.desktop.share.v1', messaggi };
}
