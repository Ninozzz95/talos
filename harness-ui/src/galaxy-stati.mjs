// @ts-check
/*
 * Galaxy V2, gli stati: UNA fonte per la finestra e per il server (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L1 e L9). Prima stavano solo in
 * `frontend/src/features/galaxy/stati.ts`, che il server non può importare (TypeScript, e fuori dal pacchetto del server): ora la funzione del
 * lotto 1 vive qui e `stati.ts` la riesporta così com'è (tipi in `galaxy-stati.d.mts`), come la finestra già fa con `forme-di-segreto.mjs`.
 * `conversation_search` (conversazioni-per-il-modello.mjs) la usa per dire al modello gli stessi stati della Galaxy e il motivo dell'attesa.
 * Funzioni pure, niente testi: le parole stanno nei dizionari della finestra e, per il modello, in conversazioni-per-il-modello.mjs.
 * Codex dà ogni agente nello stesso insieme di stati che vede la persona (`codex-rs/tui/src/app/agents_overview_view.rs:75-80`: NeedsYou,
 * Working, Ready, Finished); Hermes tiene lo stato del puntino da una funzione sola (`apps/desktop/src/store/session-dot-state.ts:107-113`).
 */

/** Dalle classi della Bacheca (`board.js` STATO, `CLASSI_STATO_BOARD`) più l'automazione in arrivo (`cielo-dati.js` comete). */
export const DA_BOARD = Object.freeze({
  attesa: 'serve', errore: 'errore', vivo: 'lavoro', agenti: 'agenti', 'in-pausa': 'pausa', interrotto: 'interrotta',
  fermata: 'fermata', pendente: 'nuova', successo: 'finita', ignoto: 'finita', automazione: 'arrivo',
});
/** Una classe che la Bacheca imparerà domani: resta visibile come «da riprendere» (come `cielo-dati.js` `statoInCielo`), mai sparita. */
export const STATO_DI_RIPIEGO = 'interrotta';
/** Dopo quanto silenzio «al lavoro» diventa «al lavoro, in silenzio» (bozzetto, aggancio B5: «la muta parte dopo 2 min senza niente»). */
export const SILENZIO_MS = 120_000;

/**
 * Lo stato di una sessione dalla sua classe. «Muta» RAFFINA «al lavoro» e solo quando l'ora dell'ultimo evento c'è davvero: senza
 * quel dato non si indovina un silenzio (Hermes `session-dot-state.ts:206`, «Stalled REFINES working rather than rivalling it»).
 * @param {string} chiave @param {{ adesso: number, ultimoEventoAlle?: number | null }} opzioni
 */
export function statoDaChiave(chiave, { adesso, ultimoEventoAlle = null }) {
  const stato = Object.hasOwn(DA_BOARD, chiave) ? /** @type {Record<string, string>} */ (DA_BOARD)[chiave] ?? STATO_DI_RIPIEGO : STATO_DI_RIPIEGO;
  if (stato === 'lavoro' && typeof ultimoEventoAlle === 'number' && Number.isFinite(ultimoEventoAlle) && adesso - ultimoEventoAlle >= SILENZIO_MS) return 'muta';
  return stato;
}

/** @param {unknown} v */
const testo = (v) => (typeof v === 'string' && v.length > 0 ? v : null);
/**
 * Il motivo dell'attesa. Il TIPO lo decide la bandierina del server (è quella che accende la carta nella chat); il testo viene dal campo
 * nuovo solo se è dello stesso tipo e ben fatto, altrimenti resta null: si dice «Permesso» senza inventare l'attrezzo.
 * L'attesa di una discendente non ha un motivo proprio: lo dà la figlia (`statoMostrato` in stati.ts).
 * @param {any} s una riga dell'elenco
 */
export function motivoDa(s) {
  const m = s?.motivoAttesa && typeof s.motivoAttesa === 'object' ? s.motivoAttesa : null;
  if (s?.inAttesaApprovazione === true) return m?.tipo === 'permesso' ? { tipo: 'permesso', attrezzo: testo(m.attrezzo), cosa: testo(m.cosa) } : { tipo: 'permesso', attrezzo: null, cosa: null };
  if (s?.inAttesaDomanda === true) return { tipo: 'domanda', testo: m?.tipo === 'domanda' ? testo(m.testo) : null };
  if (s?.inAttesaPiano === true) return { tipo: 'piano' };
  if (s?.inAttesaRichiestaMcp === true) return { tipo: 'mcp' };
  return null;
}

/**
 * La classe della riga per il server, con la precedenza di `statoSessione` della Bacheca (`frontend/src/components/session-item.js:77-112`):
 * la finestra usa quella, il server questa; la prova `frontend/tests/unit/galaxy-stati-server.test.mjs` le confronta su ogni caso.
 * @param {any} r una riga di `elenca()`
 */
export function classeDellaRiga(r) {
  if (r.inAttesaApprovazione || r.inAttesaDomanda || r.inAttesaPiano || r.inAttesaRichiestaMcp || r.inAttesaDiscendente) return 'attesa';
  if (r.interrotta) return 'interrotto';
  if (!r.conclusa) return 'vivo';
  if (Number(r.discendentiAlLavoro) > 0) return 'agenti';
  if (r.primoMessaggioAtteso === true) return 'pendente';
  if (r.ultimoEsito === 'errore' && r.motivoChiusura === 'fermata') return 'fermata';
  if (r.ultimoEsito === 'errore' && r.motivoChiusura === 'in-pausa') return 'in-pausa';
  if (r.ultimoEsito === 'errore') return 'errore';
  if (r.ultimoEsito === 'successo') return 'successo';
  return 'ignoto';
}

/** @param {unknown} v l'ora dell'ultimo evento: in ms (lotto 2) o una data */
const ms = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);
/**
 * Lo stato della Galaxy di una riga dell'elenco, come lo disegna la mappa per la sessione stessa (senza le figlie: il server le conta già nelle
 * bandierine `inAttesaDiscendente` e `discendentiAlLavoro`).
 * @param {any} r @param {number} adesso
 */
export const statoGalaxyDellaRiga = (r, adesso) => statoDaChiave(classeDellaRiga(r), { adesso, ultimoEventoAlle: ms(r?.ultimoEventoAlle) });
