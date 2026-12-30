// @ts-nocheck — come `session-registry-coda.mjs`, da cui riceve la forma delle voci e l'annuncio della coda
/*
 * Riga 316, N1c — «INVIA ORA» A GIRO VIVO, e quando le voci della coda entrano fra un passo e l'altro.
 *   Prima «Invia ora» fermava il giro (abort) e ne apriva un altro: i comandi in corso morivano. Ora la voce va in testa come `urgente`,
 *   si salva, i comandi di shell e di prova del giro continuano in sfondo e il nucleo taglia solo la frase che il modello sta scrivendo
 *   (`kernel/correzione-del-giro.mjs`); ciò che non può andare in sfondo si aspetta. Lo Stop vince sempre.
 */
import { randomUUID } from 'node:crypto';
import { runRedirectRequested } from './agui-events.mjs';
import { MOTIVO_SFONDO_DEL_MESSAGGIO } from './kernel/correzione-del-giro.mjs';
import { eInModifica, indiceDellaPrimaLibera, indiceDelSiDelGiro } from './session-registry-modifica-coda.mjs';

export function creaInviaOra(d) {
  const { cartellaStore, broadcast, rifiuto, dispositivoValido, mano, segnaDaAllegare, chiAspettaUnAgente, messageDuringRunFn, voceDiCoda, statoCodaDi, annunciaCoda } = d;

  /** Un permesso, una domanda o un piano che ferma il giro, un dialogo fra agenti o una correzione già presa: lì «Invia ora» resta quello di prima. */
  const haUnaCartaAperta = (voce) => Boolean((voce.approvazionePendente && !d.ilPermessoSiRimanda(voce)) || (voce.domandaPendente && !d.siPuoRimandare(voce.domandaPendente)) || (voce.pianoPendente && !d.ilPianoSiRimanda(voce)) || voce.elicitazionePendente
    || voce.reindirizzamentoPendente || chiAspettaUnAgente().includes(voce.sessionId));

  /** La prima voce libera è stata scelta con «Invia ora»? Quella che una finestra sta modificando non conta, e non manda comandi in sfondo. */
  const urgenteInTesta = (voce) => !voce.codaInPausa && voceDiCoda(voce.codaMessaggi[indiceDellaPrimaLibera(voce.codaMessaggi)]).urgente;
  const inModifica = () => rifiuto('SESSION_NOT_READY', 'queue-message-in-edit', 'This message is being edited: save or cancel the edit first');

  /** La voce che il nucleo può leggere adesso, o -1. Fra un passo e l'altro, con `'fine'`, i messaggi della persona aspettano: passano
   *  quelli scelti con «Invia ora» e, come sempre, i risultati di agenti, workflow e comandi. */
  function indiceDaConsegnare(voce, traIPassi) {
    if (voce.codaMessaggi.length === 0) return -1;
    if (voce.codaInPausa) return indiceDelSiDelGiro(voce.codaMessaggi, voce.idDelGiro); // in pausa passa solo un sì dato per questo giro
    let quando = null;
    if (traIPassi) try { quando = messageDuringRunFn?.(); } catch { /* un'impostazione che non si legge vale quella di serie */ }
    if (quando !== 'fine') return indiceDellaPrimaLibera(voce.codaMessaggi);
    return voce.codaMessaggi.findIndex((item) => { if (eInModifica(item)) return false; const { urgente, origine } = voceDiCoda(item); return urgente || origine !== null; });
  }

  /** Solo le letture vere, o la correzione già presa e in partenza. `RunRedirectRequested` porta lo stesso `codaId` ma non basta: dopo uno
   *  Stop la voce torna in coda e la persona può toglierla. Senza un id non si afferma niente: tanti eventi non hanno `codaId`. */
  const LETTURE = new Set(['QueuedMessageDelivered', 'RunRedirectApplied']);
  function giaLetta(voce, id) {
    if (typeof id !== 'string' || id === '') return null;
    const letta = voce.reindirizzamentoPendente?.consegnaCoda?.codaId === id || (voce.eventi ?? []).some((evento) => evento?.codaId === id && LETTURE.has(evento.type));
    return letta ? { ok: true, modo: 'reindirizzato', coda: statoCodaDi(voce), consegna: 'gia-letta' } : null;
  }

  /** In testa, dopo le altre già scelte: due «Invia ora» si leggono nell'ordine in cui la persona li ha premuti. `false` = non salvata, tutto torna com'era. */
  function mettiInTesta(voce, item) {
    const prima = [...voce.codaMessaggi];
    const pausaPrima = voce.codaInPausa;
    const altre = prima.filter((altra) => altra !== item);
    const urgenti = altre.filter((altra) => voceDiCoda(altra).urgente);
    item.urgente = true;
    voce.codaMessaggi.splice(0, prima.length, ...urgenti, item, ...altre.filter((altra) => !urgenti.includes(altra)));
    voce.codaInPausa = false;
    if (annunciaCoda(voce) !== false) return true;
    delete item.urgente;
    voce.codaMessaggi.splice(0, voce.codaMessaggi.length, ...prima);
    voce.codaInPausa = pausaPrima;
    annunciaCoda(voce, { persisti: false });
    return false;
  }

  /**
   * @param {() => Promise<object>} daCapo la porta intera, quando nell'attesa del disco lo stato è cambiato (giro finito, carta aperta)
   * @returns {Promise<object>} gli stessi campi di sempre più `consegna`: 'ora' | 'dopo-il-passo' | 'gia-letta'
   */
  async function inviaAGiroVivo(voce, item, dispositivoDelGiro, daCapo) {
    const { id } = voceDiCoda(item);
    const controller = voce.controller;
    const fermata = () => rifiuto('SESSION_NOT_READY', 'redirect-cancelled-by-stop', 'The redirect was cancelled by the stop');
    const nonSalvata = () => rifiuto('SESSION_STORE_WRITE_FAILED', 'redirect-message-not-saved', 'The queued message could not be saved. Try again without closing the session.');
    if (controller?.signal.aborted) return fermata();
    const dispositivo = dispositivoValido(dispositivoDelGiro);
    if (dispositivo) { voce.dispositivoDelGiro = dispositivo; mano.segna(voce, 'dispositivo'); } // come `reindirizza`: segna, mai toglie
    if ((item.urgente !== true || voce.codaInPausa) && !mettiInTesta(voce, item)) return nonSalvata();
    const salvata = await (cartellaStore ? voce.scritturaCodaFiglie : true);
    if (!voce.codaMessaggi.includes(item)) return giaLetta(voce, id) ?? rifiuto('NOT_FOUND', 'queue-message-gone', 'This message is no longer in the queue');
    if (salvata === false) {
      delete item.urgente;
      annunciaCoda(voce, { persisti: false });
      return nonSalvata();
    }
    if (controller?.signal.aborted) return fermata();
    if (eInModifica(item)) return inModifica(); // aperta da una finestra mentre si aspettava il disco
    if (voce.controller !== controller || voce.conclusa || voce.interrotta || haUnaCartaAperta(voce)) return daCapo();
    for (const comando of voce.comandiFermabili?.values() ?? []) if (comando.segnaleDelGiro === controller.signal) comando.sfonda?.(MOTIVO_SFONDO_DEL_MESSAGGIO);
    const sciolta = d.sciogliOra(voce); // N1e: la domanda della chat smette di fermare il giro, la carta resta aperta
    const detto = voce.correzioneDelGiro?.chiedi();
    return { ok: true, modo: 'reindirizzato', coda: statoCodaDi(voce), consegna: sciolta || detto === 'tagliata' ? 'ora' : 'dopo-il-passo' };
  }

  /* «Invia ora» arrivato dopo l'ultimo sguardo del nucleo alla coda: il giro finisce e la voce non può restare ferma. Diventa la
     correzione che apre il giro dopo, per la strada di sempre (`reindirizzamentoPendente`). Mai dopo uno Stop, una pausa o lo spegnimento. */
  function urgenteRimasta(voce, segnali) {
    if (!urgenteInTesta(voce) || d.chiuso() || segnali.some((segnale) => segnale.aborted)) return null;
    const indiceCoda = indiceDellaPrimaLibera(voce.codaMessaggi);
    const item = voce.codaMessaggi[indiceCoda];
    const { id, testo, immagini, origine, childId, bolla, autore, allegaSeTroppoGrande, dispositivo, dalPc } = voceDiCoda(item);
    const redirectId = randomUUID();
    const registrato = broadcast(voce, { ...runRedirectRequested({ redirectId, testo }), codaId: id, ...(origine ? { origine } : {}), ...(childId ? { childId } : {}) }, { durableSync: true });
    if (registrato === false) return null; // il disco non la prende: resta in coda, a vista
    if (dispositivo) { voce.dispositivoDelGiro = dispositivo; mano.segna(voce, 'dispositivo'); }
    if (allegaSeTroppoGrande) segnaDaAllegare(voce, testo);
    voce.codaMessaggi.splice(indiceCoda, 1);
    annunciaCoda(voce, { persisti: false }); // la fotografia sul disco resta finché `RunRedirectApplied` non prova la consegna
    return { redirectId, testo, ...(immagini.length ? { immagini } : {}), ...(bolla ? { bolla } : {}), ...(dalPc !== null ? { dalPc } : {}),
      consegnaCoda: { codaId: id, ...(autore ? { autore } : {}), ...(origine ? { origine } : {}), ...(childId ? { childId } : {}), item, indiceCoda } };
  }

  return { rifiutoInModifica: (item) => (eInModifica(item) ? inModifica() : null), haUnaCartaAperta, urgenteInTesta, indiceDaConsegnare, giaLetta, inviaAGiroVivo, urgenteRimasta };
}
