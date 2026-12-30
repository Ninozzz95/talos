/* Riga 316, N1a (24/12/2026): la coda dei messaggi di una sessione. Tolta da `session-registry.mjs` per il cricchetto delle taglie: ciò che
   è del registro arriva in `d` (`chiuso` come lettura, perché cambia). Lo stato resta nella voce: `codaMessaggi`, `codaInPausa`,
   `scritturaCodaFiglie`, `erroreUltimaCoda`; qui non c'è stato di modulo. */
import { randomUUID } from 'node:crypto';

import { bollaPerLaConsegna } from './bolla-della-persona.mjs';
import { creaCarteAperte, motivoDellAttesa, ORIGINE_RISPOSTA_TARDIVA } from './session-registry-carte-aperte.mjs';
import { creaInviaOra } from './session-registry-invia-ora.mjs';
import { creaModificaCoda, eInModifica, paginaDaScrivere, revisioneDellaCoda } from './session-registry-modifica-coda.mjs';
import { ORIGINE_PERMESSO_TARDIVO } from './session-registry-permesso-tardivo.mjs';
import { ORIGINE_PIANO_TARDIVO } from './session-registry-piano-tardivo.mjs';
import { voceDiCodaPerLoSchermo } from './sfondo-per-lo-schermo.mjs';

/*
 * ⭐⭐ 14/09/2026 — LA CODA È DELLA SESSIONE, NON DELLA FINESTRA CHE L'HA SCRITTA. Owner: «i competitor lo fanno, lo
 *   facciamo anche noi». Trovato col giro vero del 13/09: un messaggio accodato non si vedeva in un'altra finestra né dopo
 *   una ricarica, e dopo uno stop il banner prometteva «parte alla fine di questo giro» su un giro già fermo.
 * Letto nei cloni il 14/09/2026:
 *   · Codex tiene la coda sul server, nel `ThreadStore`, con elenco, aggiunta, modifica, cancellazione e avvio
 *     (`app-server-protocol/src/protocol/common.rs:596-627`, `thread/queue/*`; `thread_queue_processor.rs`): ogni
 *     client la vede, e sopravvive a un riavvio.
 *   · Hermes desktop mette la coda IN PAUSA allo Stop (`app/chat/composer/index.tsx`, `haltRun`): «an explicit halt must
 *     not roll straight into the next queued prompt (that read as Stop not working; the queued text also seemed to
 *     vanish)»; a schermo «N Queued — paused», «Paused by Stop — resume sending the queued turns» (`i18n/en.ts`).
 *   · Da noi il kernel consegna un messaggio in coda SOLO quando il modello si ferma da solo (`talosHarness.mjs`, zero
 *     chiamate): dopo uno stop la coda restava viva e partiva in silenzio alla fine della risposta SUCCESSIVA.
 * ⇒ Ogni voce ha un id; lo stop mette in pausa; ogni cambio si annuncia a chi guarda con un `CUSTOM talos.coda` di
 *   SOLO TRASPORTO (effimero come WorkspaceChanged: niente `_sequenza`, mai in `voce.eventi`, BC-07) e si scrive in un
 *   record `coda` — l'ultimo vince al ripristino, come `impostazioni-sessione`.
 */
const ORIGINI_DI_CODA = new Set(['delega', 'workflow', 'agent-dialogue', 'sfondo', ORIGINE_RISPOSTA_TARDIVA, ORIGINE_PERMESSO_TARDIVO, ORIGINE_PIANO_TARDIVO]);

/* Riga 316: la risposta data in ritardo, mentre aspetta il giro. La frase vale solo per lo stato mostrato: mai per il modello, la storia o il disco. */
const FRASI_DELLE_RISPOSTE = {
  [ORIGINE_RISPOSTA_TARDIVA]: { it: 'La tua risposta a una domanda è in attesa', en: 'Your answer to a question is waiting' },
  [ORIGINE_PERMESSO_TARDIVO]: { it: 'La tua risposta a un permesso è in attesa', en: 'Your answer to a permission request is waiting' },
  [ORIGINE_PIANO_TARDIVO]: { it: 'La tua scelta sul piano è in attesa', en: 'Your choice on the plan is waiting' },
};
const eUnaRispostaTardiva = (item) => Object.hasOwn(FRASI_DELLE_RISPOSTE, item?.origine ?? '');

/** Il no della persona a un permesso rimandato: non approva nulla, perciò attraversa il riavvio. */
const eUnNoTardivo = (item) => item?.origine === ORIGINE_PERMESSO_TARDIVO && item.negato === true;

/** Le forme di una voce: in memoria, a schermo, sul disco e di ritorno dal disco. */
export function creaFormeDellaCoda({ fattiUscitaSfondo, dispositivoValido, messageDuringRunFn, siRimanda }) {
  function voceDiCoda(item) {
    if (typeof item === 'string') return { id: null, testo: item, immagini: [], origine: null, childId: null, runId: null, toolCallId: null, sfondo: null, requestId: null, dialogueKind: null, bolla: null, autore: null, allegaSeTroppoGrande: false, dispositivo: null, dalPc: null, urgente: false };
    return {
      id: typeof item?.id === 'string' ? item.id : null,
      testo: String(item?.testo ?? ''),
      immagini: Array.isArray(item?.immagini) ? item.immagini : [],
      origine: ORIGINI_DI_CODA.has(item?.origine) ? item.origine : null,
      childId: typeof item?.childId === 'string' ? item.childId : null,
      runId: item?.origine === 'workflow' && typeof item?.runId === 'string' ? item.runId : null, // C3b: l'esito di un run Workflow
      toolCallId: item?.origine === 'sfondo' && typeof item?.toolCallId === 'string' ? item.toolCallId : null, // C06: il comando in sottofondo finito
      sfondo: item?.origine === 'sfondo' ? fattiUscitaSfondo(item?.sfondo) : null,
      requestId: typeof item?.requestId === 'string' ? item.requestId : null,
      dialogueKind: item?.dialogueKind === 'request' || item?.dialogueKind === 'reply' ? item.dialogueKind : null,
      bolla: bollaPerLaConsegna(item?.bolla, String(item?.testo ?? '')), // C09: ciò che la persona ha scritto e i suoi chip, accanto al testo per il modello
      autore: item?.autore === 'persona' && !ORIGINI_DI_CODA.has(item?.origine) ? 'persona' : null, // owner 15/10/2026
      allegaSeTroppoGrande: item?.allegaSeTroppoGrande === true, // §4.2, regola N: «Invia come allegato» scelto per questa voce
      /* owner 27/10/2026: il dispositivo che ha messo in coda questa voce (solo una voce della persona) — le sue cartelle bloccate */
      dispositivo: item?.autore === 'persona' && typeof item?.dispositivo === 'string' && item.dispositivo ? item.dispositivo : null, dalPc: item?.autore === 'persona' && Number.isSafeInteger(item?.dalPc) ? item.dalPc : null, // owner 20/12/2026: `mano.consegnato`
      urgente: item?.urgente === true, // riga 316, N1c: scelta con «Invia ora» mentre il giro lavora
      negato: eUnNoTardivo(item),
    };
  }

  /** Quello che si mostra: niente riferimenti alle immagini, solo quante sono. */
  function statoCodaDi(voce) {
    const voci = (voce?.codaMessaggi ?? []).map((item) => ({ ...voceDiCodaPerLoSchermo(voceDiCoda(item)), inModifica: eInModifica(item) })).map(({ id, testo, immagini, origine, childId, runId, toolCallId, sfondo, requestId, dialogueKind, bolla, urgente, inModifica }) => ({ id, testo, immagini: immagini.length,
      ...(urgente && !voce.codaInPausa && !inModifica ? { urgente: true } : {}), // riga 316: sta per essere letta; in pausa (Stop, riavvio) aspetta la persona come le altre
      ...(inModifica ? { inModifica: true } : {}), // riga 316, N1d: una finestra la sta cambiando, il giro non la legge
      ...(bolla ? { bolla } : {}), // C09: il banner della coda mostra la frase della persona, non i file incollati per il modello
      ...(origine ? { origine } : {}),
      ...(childId ? { childId } : {}),
      ...(runId ? { runId } : {}),
      ...(toolCallId ? { toolCallId } : {}),
      ...(sfondo ? { sfondo } : {}), // C06: l'interfaccia compone la frase dai fatti, mai dal testo per il modello
      ...(requestId ? { requestId } : {}),
      ...(dialogueKind ? { dialogueKind } : {}),
    }));
    const aspettaLaCarta = motivoDellAttesa(voce, messageDuringRunFn, siRimanda); // riga 316, N1e: un messaggio è pronto, ma una carta che ferma il giro lo trattiene
    const visibile = { voci, inPausa: Boolean(voce?.codaInPausa) && voci.length > 0, ...(aspettaLaCarta ? { aspettaLaCarta } : {}) };
    /* La revisione si conta senza la frase: cambiare lingua non deve dire «la coda è cambiata». Lingua sconosciuta (dopo un riavvio): inglese. */
    const revisione = revisioneDellaCoda(voce, visibile);
    const lingua = voce?.linguaInterfaccia === 'it' ? 'it' : 'en';
    return { ...visibile, voci: voci.map((v) => (eUnaRispostaTardiva(v) ? { ...v, bolla: { testo: FRASI_DELLE_RISPOSTE[v.origine][lingua], allegati: [] } } : v)), revisione };
  }

  /** La voce come va nella riga `coda` del giornale: solo i campi che ha. */
  function voceNellaRiga(item) {
    const { id, testo, immagini, origine, childId, runId, toolCallId, sfondo, requestId, dialogueKind, bolla, autore, allegaSeTroppoGrande, dispositivo, dalPc, urgente } = voceDiCoda(item);
    const paginaBrowser = paginaDaScrivere(item); // decisione 201: la pagina riportata col messaggio sopravvive al riavvio
    return { ...(paginaBrowser !== undefined ? { paginaBrowser } : {}), ...(urgente ? { urgente: true } : {}), ...(dispositivo ? { dispositivo } : {}), ...(dalPc !== null ? { dalPc } : {}),
      id: id ?? randomUUID(), testo,
      ...(autore ? { autore } : {}),
      ...(allegaSeTroppoGrande ? { allegaSeTroppoGrande: true } : {}), // riga 316: la scelta «Invia come allegato» sopravvive al riavvio
      ...(bolla ? { bolla } : {}),
      ...(immagini.length ? { immagini } : {}),
      ...(origine ? { origine } : {}),
      ...(childId ? { childId } : {}),
      ...(runId ? { runId } : {}),
      ...(toolCallId ? { toolCallId } : {}),
      ...(sfondo ? { sfondo } : {}),
      ...(requestId ? { requestId } : {}), ...(origine === ORIGINE_RISPOSTA_TARDIVA && item?.haRisposto === true ? { haRisposto: true } : {}),
      ...(dialogueKind ? { dialogueKind } : {}), ...(eUnNoTardivo(item) ? { negato: true } : {}),
    };
  }

  /** Le voci di una riga `coda` riletta dal giornale; una riga di prima, senza un campo, vale come se la voce non l'avesse. L'avviso di un sì a
   *  un permesso non rientra: col riavvio quel sì non vale più (N1e-E5b). */
  function vociDallaRiga(riga) {
    return (riga?.voci ?? [])
      .filter((v) => v && typeof v.id === 'string' && typeof v.testo === 'string' && v.testo.trim() !== '' && (v.origine !== ORIGINE_PERMESSO_TARDIVO || eUnNoTardivo(v)))
      .map((v) => ({
        id: v.id,
        testo: v.testo,
        ...(Array.isArray(v.immagini) && v.immagini.length ? { immagini: v.immagini } : {}),
        ...(ORIGINI_DI_CODA.has(v.origine) ? { origine: v.origine } : {}),
        ...(typeof v.childId === 'string' ? { childId: v.childId } : {}),
        ...(v.origine === 'workflow' && typeof v.runId === 'string' ? { runId: v.runId } : {}),
        ...(v.origine === 'sfondo' && typeof v.toolCallId === 'string' ? { toolCallId: v.toolCallId, sfondo: fattiUscitaSfondo(v.sfondo) } : {}), // C06
        ...(typeof v.requestId === 'string' ? { requestId: v.requestId } : {}), ...(v.origine === ORIGINE_RISPOSTA_TARDIVA && v.haRisposto === true ? { haRisposto: true } : {}),
        ...(v.dialogueKind === 'request' || v.dialogueKind === 'reply' ? { dialogueKind: v.dialogueKind } : {}),
        ...(bollaPerLaConsegna(v.bolla, v.testo) ? { bolla: bollaPerLaConsegna(v.bolla, v.testo) } : {}), // C09
        ...(v.autore === 'persona' && !ORIGINI_DI_CODA.has(v.origine) ? { autore: 'persona' } : {}), ...(dispositivoValido(v.dispositivo) ? { dispositivo: v.dispositivo } : {}), ...(Number.isSafeInteger(v.dalPc) ? { dalPc: v.dalPc } : {}), // owner 15/10 e 20/12/2026
        ...(v.allegaSeTroppoGrande === true ? { allegaSeTroppoGrande: true } : {}), // riga 316
        ...(v.urgente === true ? { urgente: true } : {}), ...(eUnNoTardivo(v) ? { negato: true } : {}),
        ...(paginaDaScrivere(v) !== undefined ? { paginaBrowser: paginaDaScrivere(v) } : {}),
      }));
  }

  return { voceDiCoda, statoCodaDi, voceNellaRiga, vociDallaRiga };
}

/** La coda del registro: le forme qui sopra, l'annuncio col salvataggio, e le due porte della persona (accoda, togli). */
export function creaCodaDelRegistro(d) {
  const { sessioni, cartellaStore, broadcast, scriviRigaSyncOInCoda, eRifiutoDellAffitto, eOrigineAsincrona, aspettaLAffitto,
    inFinestraDiChiusura, rifiuto, rifiutoPerChiusura, dispositivoValido, mano, consegnaNota } = d;
  const forme = creaFormeDellaCoda({ ...d, siRimanda: (voce) => carte.ilPermessoSiRimanda(voce) }); // `carte` nasce in fondo: si legge a ogni stato
  const { voceDiCoda, statoCodaDi, voceNellaRiga } = forme;

  function annunciaCoda(voce, { persisti = true } = {}) {
    const value = statoCodaDi(voce);
    voce.attesaAnnunciata = value.aspettaLaCarta ?? null;
    broadcast(voce, { type: 'CUSTOM', name: 'talos.coda', value });
    if (!persisti || !cartellaStore || !voce?.sessionId) return true;
    try {
      const voci = voce.codaMessaggi.map(voceNellaRiga);
      /* F3 (24/09): con una scrittura in volo la riga si accoda; se poi non atterra, lo dice `codaNonAtterrata`. */
      const fermate = (voce.noteSfondoFermate ?? []).map(({ id, testo, toolCallId, sfondo, chiaveEsito }) => ({ id, testo, toolCallId, sfondo, chiaveEsito }));
      const scrittura = scriviRigaSyncOInCoda(voce, { tipo: 'coda', voci, inPausa: value.inPausa, revisione: value.revisione, ...(fermate.length ? { fermate } : {}) }, { suErroreInCoda: (e) => codaNonAtterrata(voce, voci, e) });
      if (scrittura === true) diCheOraEAtterrata(voce);
      voce.scritturaCodaFiglie = scrittura === true ? Promise.resolve(true) : Promise.resolve(scrittura).then(() => { diCheOraEAtterrata(voce); return true; }, () => false);
      voce.erroreUltimaCoda = null;
      return true;
    } catch (errore) {
      voce.erroreUltimaCoda = errore; // affitto (review Y1): chi accoda guarda PERCHÉ non è stata scritta
      // ⛔ Stessa disciplina di `persistiTempiDelGiro`: una coda non scritta non rompe il giro, ma si DICE.
      console.error(`[session-store] queue not saved for ${voce.sessionId}:`, errore instanceof Error ? errore.message : errore);
      return false;
    }
  }

  /* N1c: a giro vivo un `RunError` farebbe da evento finale (la sessione passa per conclusa mentre il modello lavora, e il messaggio dopo è
     rifiutato). Lì la frase esce come nota della conversazione, la stessa delle righe che aspettano il disco (`talos.riga-in-attesa`).
     N1d: un nome per episodio, perché la pagina non riapre una nota già chiusa; finché nessuna riga atterra è lo stesso episodio. */
  function diCheNonEAtterrata(voce, frase, dellaPersona = false) {
    if (voce.conclusa === false && voce.interrotta !== true) {
      if (!voce.notaCodaAperta) voce.ultimaNotaCoda = Math.max((voce.ultimaNotaCoda ?? 0) + 1, Date.now());
      voce.notaCodaAperta = { id: `coda-non-salvata-${voce.ultimaNotaCoda}`, dellaPersona };
      consegnaNota(voce, { type: 'CUSTOM', name: 'talos.riga-in-attesa', value: { id: voce.notaCodaAperta.id, stato: 'in-attesa', ...frase } });
    } else broadcast(voce, { type: 'RunError', code: 'SESSION_STORE_WRITE_FAILED', ...frase });
  }

  /* N1d: ogni riga `coda` porta la coda intera, quindi la prima che atterra salva anche ciò che mancava: la nota si chiude. */
  function diCheOraEAtterrata(voce) {
    const aperta = voce.notaCodaAperta;
    if (!aperta) return;
    voce.notaCodaAperta = null;
    consegnaNota(voce, { type: 'CUSTOM', name: 'talos.riga-in-attesa', value: { id: aperta.id, stato: 'adottata', ...(aperta.dellaPersona
      ? { message: 'The waiting message is now saved.', messageChiave: 'server.sessionPersistence.queueSavedNow' }
      : { message: 'The line that was waiting has been saved in this chat.', messageChiave: 'server.sessionPersistence.lateLineAdded' }) } });
  }

  /* La riga accodata sul disco non è atterrata; `voci` sono quelle della riga, la memoria intanto può essere cambiata. */
  function codaNonAtterrata(voce, voci, e) {
    // affitto (review Y1, 10/10/2026): la chat è tenuta da un altro processo vivo — non è il disco, e la voce aspetta
    if (eRifiutoDellAffitto(e) && voci.some((item) => eOrigineAsincrona(item.origine))) {
      aspettaLAffitto(voce, voci.some((item) => item.origine === 'delega') ? 'delega' : voci.some((item) => item.origine === 'sfondo') ? 'sfondo' : 'workflow');
      return;
    }
    if (voci.some((item) => eOrigineAsincrona(item.origine))) {
      voce.codaInPausa = true;
      diCheNonEAtterrata(voce, { ...(voci.some((item) => item.origine === 'delega')
        ? { message: "The sub-agent result was not confirmed on disk. The in-memory queue remains paused: keep the diagnosis before restarting.", messageChiave: 'server.sessionPersistence.childNotConfirmed' }
        : voci.some((item) => item.origine === 'sfondo')
          ? { message: 'The end of a background command was not confirmed on disk. The in-memory queue remains paused: keep the diagnosis before restarting.', messageChiave: 'server.sessionPersistence.backgroundNotConfirmed' }
          : { message: 'The Workflow outcome was not confirmed on disk. The in-memory queue remains paused: keep the diagnosis before restarting.', messageChiave: 'server.sessionPersistence.workflowNotConfirmed' }) });
      annunciaCoda(voce, { persisti: false });
    } else if (voce.codaMessaggi.some((item) => !voceDiCoda(item).origine)) {
      /* Riga 316 (24/12/2026): ciò che la persona ha scritto non si butta, anche se il disco non l'ha preso. Prima la coda si svuotava
         («com'è sul disco») e perdeva pure le voci già salvate da righe di prima. Resta in pausa e si dice, come per i sotto-agenti. */
      voce.codaInPausa = true;
      diCheNonEAtterrata(voce, { message: 'The waiting message was not saved to disk. TALOS paused it: send it yourself whenever you like.', messageChiave: 'server.sessionPersistence.messageNotConfirmed' }, true);
      annunciaCoda(voce, { persisti: false });
    } else {
      /* Una risposta tardiva, a una domanda, a un permesso o a un piano, ha già il suo evento (N1e): il giro la legge lo stesso, qui non si perde. */
      voce.codaMessaggi.splice(0, voce.codaMessaggi.length, ...voce.codaMessaggi.filter((item) => eUnaRispostaTardiva(voceDiCoda(item))));
      annunciaCoda(voce, { persisti: false });
    }
  }

  /**
   * ⭐⭐⭐ FASE D (28/8) — coda messaggi. Un messaggio mentre la sessione
   * è ANCORA IN CORSO non viene rifiutato: entra in `voce.codaMessaggi`
   * (FIFO), consegnato dal kernel al punto giusto (vedi
   * LEDGER-FASE-D-CODA.md, D.1). Una sessione GIÀ CONCLUSA rifiuta —
   * lì il percorso giusto è `resume()`, due meccanismi per due stati
   * diversi, mai sovrapposti.
   * @returns {{ok:true, posizione:number}|{erroreAvvio:string, code:string}}
   */
  function accodaMessaggio(sessionId, testo, immagini = [], { bolla = null, allegaSeTroppoGrande = false, dispositivoDelGiro = undefined, paginaBrowser = undefined } = {}) {
    const voce = sessioni.get(sessionId);
    if (!voce) return rifiuto('NOT_FOUND', 'session-not-found', 'Session not found');
    if (d.chiuso()) return rifiutoPerChiusura(); // F3 (24/09): il fence dello spegnimento, prima di ogni altro controllo
    /* v3 (owner 27/09, «decide all'assestamento»): nella finestra di chiusura il messaggio non entra nella coda — il kernel
       l'ha già guardata per l'ultima volta e nessuno lo consegnerebbe. Si dice; la rotta HTTP aspetta e poi decide. */
    if (inFinestraDiChiusura(voce)) return rifiuto('SESSION_NOT_READY', 'closing-turn-retry', 'The session is closing its turn: try again as soon as the turn is over.');
    if (voce.conclusa) return rifiuto('SESSION_NOT_READY', 'concluded-use-resume', 'The session is already concluded: use resume(), not the queue');
    /*
     * ⭐⭐⭐ FASE L (30/8) — trovato leggendo questo gate con lo stesso
     * occhio già applicato a resume()/forka()/compatta()/shell(): senza
     * questo controllo, una sessione `interrotta` (processo morto,
     * conclusa:false) accoderebbe SILENZIOSAMENTE un messaggio che
     * nessuno consumerà mai — nessun talosLavora vivo lo leggerà, mai
     * un errore, mai una consegna. Non "inventa un dato", ma promette
     * un effetto che non arriverà mai: stessa famiglia di guasto,
     * rifiutato onestamente invece che accettato a vuoto.
     */
    if (voce.interrotta) {
      return rifiuto('SESSION_NOT_READY', 'interrupted-by-restart-queue', 'This session was interrupted by a server restart: a queued message here would never be delivered. Start a new session.');
    }
    if (typeof testo !== 'string' || testo.trim() === '') return rifiuto('QUERY_INVALID', 'queue-message-empty', 'The queued message cannot be empty');
    const pausaPrima = voce.codaInPausa;
    /* owner 15/10/2026: `autore: 'persona'` lo mette SOLO questa porta; una voce senza il marchio (figlie, workflow, sfondo, dialogo,
       una voce di prima) non adotta mai un file, anche se la sua origine si perde */
    voce.codaMessaggi.push({ id: randomUUID(), testo, autore: 'persona', ...(immagini.length ? { immagini } : {}), ...(bollaPerLaConsegna(bolla, testo) ? { bolla: bollaPerLaConsegna(bolla, testo) } : {}),
      ...(allegaSeTroppoGrande === true ? { allegaSeTroppoGrande: true } : {}), // §4.2, regola N
      ...(dispositivoValido(dispositivoDelGiro) ? { dispositivo: dispositivoValido(dispositivoDelGiro) } : {}), // owner 27/10/2026
      ...mano.aspetta(voce, dispositivoDelGiro),
      ...(paginaBrowser !== undefined ? { paginaBrowser } : {}) }); // decisione 201: la pagina del Browser che la voce riporta
    // ⭐ 14/09 — accodare di nuovo scioglie una pausa di prima, come in Hermes (`store/composer-queue.ts`): la persona ha ripreso a parlare.
    voce.codaInPausa = false;
    /*
     * ⭐ F3 (24/09/2026) — `ok:true` solo se la coda è salvata (o accodata in ordine sul disco): zeroclaw RFC #10526,
     *   «un append fallito è un fallimento del turno». Prima l'esito di `annunciaCoda` veniva ignorato e la persona
     *   vedeva «in coda» un messaggio che un riavvio avrebbe perso. Qui si torna indietro e si dice.
     */
    if (annunciaCoda(voce) === false) {
      voce.codaMessaggi.pop();
      voce.codaInPausa = pausaPrima;
      annunciaCoda(voce, { persisti: false });
      return rifiuto('SESSION_STORE_WRITE_FAILED', 'queue-message-not-saved-to-disk', 'The queued message could not be saved to disk: it was not queued. Keep the diagnosis.');
    }
    void carte.sveglia(voce); // riga 316, N1e: salvato, il messaggio scioglie l'attesa di una domanda aperta
    return { ok: true, posizione: voce.codaMessaggi.length, coda: statoCodaDi(voce) };
  }

  /**
   * Toglie UN messaggio dalla coda. ⭐ 14/09: con `id` quello che la persona vede nel banner; senza, l'ULTIMO accodato
   * che nessuna finestra sta modificando (il comportamento di prima, per chi non manda l'id). Mai un azzeramento di messaggi più vecchi già in attesa.
   * Riga 316: la risposta data in ritardo a una domanda o a un permesso non si toglie (la carta è già chiusa, e il modello non lo saprebbe mai).
   * @returns {{ok:true, rimosso:boolean, coda:object}|{erroreAvvio:string, code:string}}
   */
  function svuotaCoda(sessionId, { id = null } = {}) {
    const voce = sessioni.get(sessionId);
    if (!voce) return rifiuto('NOT_FOUND', 'session-not-found', 'Session not found');
    const indice = postoDaTogliere(voce, id);
    /* senza `id` non c'è niente da togliere, ma una risposta aspetta: si dice perché, invece di un «non c'era» */
    if (indice >= 0 ? eUnaRispostaTardiva(voce.codaMessaggi[indice]) : id === null && voce.codaMessaggi.some(eUnaRispostaTardiva)) {
      return rifiuto('QUERY_INVALID', 'queue-answer-not-removable', 'You did not write this item: it cannot be edited, moved or removed');
    }
    const rimosso = indice >= 0;
    if (rimosso) voce.codaMessaggi.splice(indice, 1);
    if (voce.codaMessaggi.length === 0) voce.codaInPausa = false;
    if (rimosso) annunciaCoda(voce);
    return { ok: true, rimosso, coda: statoCodaDi(voce) };
  }

  /* Il posto della voce da togliere, o -1: quella con `id`, o l'ultima libera che non è una risposta in ritardo se `id` è `null`. */
  const postoDaTogliere = (voce, id) => (id === null
    ? voce.codaMessaggi.findLastIndex((item) => !eInModifica(item) && !eUnaRispostaTardiva(item))
    : voce.codaMessaggi.findIndex((item) => voceDiCoda(item).id === id));

  /** Le voci che si possono consegnare, nell'ordine: quella che una finestra sta modificando non c'è. */
  const vociLibere = (voce) => (voce.codaMessaggi ?? []).filter((item) => !eInModifica(item)).map(voceDiCoda);

  const insieme = { ...d, ...forme, annunciaCoda };
  const carte = creaCarteAperte({ ...insieme, ripartiDallaCoda: (voce) => modifica.ripartiDallaCoda(voce) });
  const modifica = creaModificaCoda({ ...insieme, sveglia: carte.sveglia });
  return { ...forme, vociLibere, annunciaCoda, accodaMessaggio, svuotaCoda, ...creaInviaOra({ ...insieme, ...carte }), ...modifica, ...carte };
}
