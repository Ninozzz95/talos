/* EV1-WOW (c): le creazioni di Evolution dentro il monolite, tolte da `app.js` per il cricchetto delle taglie (comportamento
   identico). Inerti se il server non ha Evolution. `k` porta ciò che il monolite possiede; ciò che cambia nel tempo (gli allegati
   del compositore, l'ultimo elenco delle sessioni, la vista viva) arriva con una funzione, letta a ogni uso come prima. */
import { creaEvoluzioneUi } from '../components/evoluzione.js';
import { creaImpostazioniCreazioni } from '../components/evoluzione-impostazioni.js';
import { iconaCreazione } from '../components/evoluzione-segno.js';
import { registraSezioneCreazioni } from '../components/impostazioni.js';
import { t as tr } from '../components/lingua.js';

export function creaEvoluzioneUiDelMonolite(k) {
  const { apiGet, apiPost, nellaChat, chiudiCassettoBarra, apriCassettoBarra, API, state, views, setView, createNewSession, setSettingsSection,
    $, composerInput, toast, mostraToast, apriMenuAzioni, apriSessioneDaRiga } = k;
  return creaEvoluzioneUi({ apiGet, apiPost, nellaChat, chiudiCassetto: chiudiCassettoBarra,
    apriEventi: percorso => new EventSource(API(percorso)),
    sessioneInfo: () => k.allegati().length || state.realSession.approvazioniPendenti?.size
      ? null : k.elenco().find(r => r.sessionId === state.realSession.id),
    views, setView, apriCassetto: apriCassettoBarra, nuovaCreazione: createNewSession,
    apriImpostazioni: () => { chiudiCassettoBarra(); setView('settings'); setSettingsSection('creazioni'); },
    richiestaViva: (id, richiesta, scheda) => state.realSession.id === id &&
      state.realSession.approvazioniPendenti.get(richiesta) === scheda && !state.realSession.inRigiocata,
    vaiAlMessaggio: ({ sessionId, messageId }) => {
      if (state.realSession.id !== sessionId) return false;
      const messaggio = [...$('#conversation').querySelectorAll('.talos-message--user')].find(n =>
        n.dataset.giro === messageId && n.dataset.giroDi === sessionId);
      if (!messaggio) return false;
      setView('chat');
      messaggio.scrollIntoView({ block: 'center' });
      messaggio.tabIndex = -1;
      messaggio.focus({ preventScroll: true });
      return true;
    },
    preparaRichiesta: testo => {
      composerInput.value = [composerInput.value, testo].filter(Boolean).join('\n');
      composerInput.dispatchEvent(new Event('input', { bubbles: true }));
      composerInput.focus();
    },
    storage: { getItem: chiave => window.sessionStorage.getItem(chiave), setItem: (chiave, v) => window.sessionStorage.setItem(chiave, v) },
    toast, chiudiToast: mostraToast.chiudi, apriMenuAzioni, sessione: () => state.view === 'chat' ? state.realSession.id : null,
    apriChat: (id) => { apriSessioneDaRiga(id); return !state.realSession.inRigiocata; } });
}

/** L'elenco delle sessioni dice se Evolution è accesa: la vista si avvia o si spegne, la sezione delle Impostazioni si registra o sparisce. */
export function sincronizzaEvoluzioneDaElenco(risposta, k) {
  const { $, apiGet, apiPost, setSettingsSection, apriCassettoBarra, state, SETTINGS_SECTION_STORAGE_KEY } = k;
  if (risposta.evoluzione === true) {
    const ui = k.evoluzioneUi();
    const sospese = risposta.creazioniSospese === true;
    if (ui.sospese() !== sospese || (!sospese && ui.attiva() !== true)) void ui.avvia(true, !sospese);
    const screen = $('#schermoImpostazioni');
    if (screen && !screen.dataset.creazioniDisponibili) {
      registraSezioneCreazioni(screen, {
        icona: () => iconaCreazione('segno'),
        parole: () => [tr('evoluzione.settings.proposals'), tr('evoluzione.settings.storage'), tr('evoluzione.settings.changeLimit')],
        crea: contenitore => creaImpostazioniCreazioni({contenitore, apiGet, apiPost,
          soloPc: () => !ui.sospese() && ui.soloPc(), scegliSezione: setSettingsSection, apriCassetto: apriCassettoBarra,
          aggiornate: dati => { if (ui === k.viva()) return ui.avvia(true, dati.accesa === true); },
        }),
      });
      try {
        if (window.localStorage.getItem(SETTINGS_SECTION_STORAGE_KEY) === 'creazioni') setSettingsSection('creazioni', {persist:false});
      } catch { /* Il salvataggio della sezione è facoltativo. */ }
    }
  } else if (k.viva()) {
    registraSezioneCreazioni($('#schermoImpostazioni'), null);
    if (state.settingsSection === 'creazioni') setSettingsSection('appearance', {persist:false});
    k.viva().avvia(false);
    k.spegni();
  }
}
