/*
 * La bolla nata o riaccesa a metà di un compito (0.2.10): alla nascita dice `pronta`, e il ponte le ridà quello che serve per essere subito quella di prima, con
 * «Ferma» e la carta aperta, senza aspettare l'evento seguente. Qui si ricorda solo questo, per la sessione che la bolla sta mostrando.
 * ⛔ Il messaggio è UNO, di tipo `ripresa`: lo legge solo la bolla. Un `evento` ripetuto arriverebbe anche al segno, che ridisegnerebbe un'azione già finita.
 */
const FINITO = new Set(['talos.computer-use-fermato', 'talos.computer-use-esito']);

export function creaRipresa() {
  let sessione = null;
  let annuncio = null; // l'ultimo passo annunciato: è lui che accende la pillola e «Ferma»
  let esito = null; // com'è andato, se è già finito
  let pausa = null; // una pausa ancora aperta
  let domanda = null; // l'ultima carta mandata

  function scorda() { annuncio = null; esito = null; pausa = null; domanda = null; }

  return {
    /** Ogni messaggio che va alla bolla passa di qui, e torna com'è. */
    segna(m, id) {
      if (id !== sessione) { scorda(); sessione = id; }
      if (m.tipo === 'domanda') domanda = m;
      if (m.tipo !== 'evento') return m;
      const { name, value } = m.evento;
      if (FINITO.has(name)) scorda();
      else if (name === 'talos.computer-use-passo' && value.fase === 'annuncio') { annuncio = m; esito = null; }
      else if (name === 'talos.computer-use-passo' && value.fase === 'esito') esito = m;
      else if (name === 'talos.computer-use-pausa') pausa = value.motivo === 'persona' && value.fase === 'fine' ? null : m; // come `statoPillola`
      return m;
    },
    /** Il giro è finito o il server ha spento il computer use: una bolla nuova non deve credere che TALOS lavori ancora. */
    dimentica(id) { if (id === sessione) scorda(); },
    /** Il messaggio per la bolla appena nata, o `null` se non c'è niente in corso. `aperta(id)`: la carta aspetta ancora una risposta. */
    messaggio(aperta) {
      const carta = domanda && aperta(domanda.id) ? domanda : null;
      if (!annuncio && !pausa && !carta) return null;
      return { tipo: 'ripresa', messaggi: [sessione === null ? null : { tipo: 'sessione', sessionId: sessione }, annuncio, esito, pausa, carta].filter(Boolean) };
    },
  };
}
