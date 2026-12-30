/*
 * Riga 41 (owner 19/12/2026, «resta leggibile») — la chat eliminata da un altro dispositivo mentre questo PC era senza rete.
 *
 * Prima, al ritorno della rete il flusso si riapriva senza chiedere: l'EventSource non vede il 404, e la chat restava «al lavoro»
 * riprovando per sempre (64 tentativi in 90 s). Ora ogni riapertura chiede PRIMA se la chat c'è ancora, con la stessa domanda
 * dell'apertura di una voce (`conversazioneDellaVoceCe`, app.js): solo un 404 ferma; con un 500 o la rete giù si riprova come prima.
 * Con il 404 la chat resta leggibile, il compositore si spegne, e un avviso con «Chiudi» lo dice; chiudendo, la voce esce dall'elenco.
 * Domande insieme sulla stessa chat (il ritorno della rete e la sorveglianza del server) diventano una sola.
 * Claude Code dà solo una riga nel terminale per una sessione eliminata altrove (TALOS-RICERCHE/concorrenti/claude-code-2026-12-02,
 * CHANGELOG.md:7044); Codex riprova un filo «thread not found» con un'attesa che raddoppia fino a 1 s (codex-2026-12-02,
 * codex-rs/tui/src/app/app_server_thread_ownership.rs:35-42). Qui il testo resta, in sola lettura, con l'avviso e il tasto Chiudi.
 */
export function creaChatSparita({ chiedi, quandoSparita }) {
  const sparite = new Set();
  const inCorso = new Map();
  const verifica = (id) => {
    if (!inCorso.has(id)) {
      inCorso.set(id, Promise.resolve().then(() => chiedi(id)).then(() => true, (errore) => errore?.status !== 404)
        .finally(() => inCorso.delete(id)));
    }
    return inCorso.get(id);
  };
  return Object.freeze({
    /** Riapre solo se la chat c'è ancora; con un 404 chiama `quandoSparita` una volta e non riapre più. Torna se ha riaperto. */
    async primaDiRiaprire(id, riapri) {
      if (!id || sparite.has(id)) return false;
      if (!(await verifica(id))) {
        if (!sparite.has(id)) { sparite.add(id); quandoSparita(id); }
        return false;
      }
      riapri();
      return true;
    },
    sparita: (id) => sparite.has(id),
  });
}

/** L'avviso sopra il compositore: il testo della chat resta, il compositore si spegne. Torna `togli`, che rimette tutto com'era. */
export function mostraAvvisoChatSparita({ ancora, compositore, titolo, corpo, etichettaChiudi, suChiudi, documento = globalThis.document }) {
  const avviso = documento.createElement('div');
  avviso.className = 'talos-chat-sparita';
  avviso.setAttribute('role', 'alert');
  avviso.dataset.chatSparita = '';
  const testo = documento.createElement('p');
  testo.textContent = `${titolo}. ${corpo}`;
  const chiudi = documento.createElement('button');
  chiudi.type = 'button';
  chiudi.textContent = etichettaChiudi;
  chiudi.addEventListener('click', () => { togli(); suChiudi(); });
  avviso.append(testo, chiudi);
  ancora.before(avviso);
  if (compositore) { compositore.disabled = true; compositore.dataset.chatSparita = ''; }
  function togli() {
    avviso.remove();
    if (compositore && 'chatSparita' in compositore.dataset) { compositore.disabled = false; delete compositore.dataset.chatSparita; }
  }
  return togli;
}

/** Cambiando chat l'avviso se ne va e il compositore torna acceso. Senza stato: si può chiamare da qualunque punto, anche prima dell'avvio. */
export function togliAvvisiChatSparita(documento = globalThis.document) {
  for (const avviso of documento?.querySelectorAll?.('.talos-chat-sparita') ?? []) avviso.remove();
  for (const compositore of documento?.querySelectorAll?.('[data-chat-sparita]') ?? []) { compositore.disabled = false; delete compositore.dataset.chatSparita; }
}
