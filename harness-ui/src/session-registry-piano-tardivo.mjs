// @ts-nocheck — come `session-registry-carte-aperte.mjs`, che lo compone
/*
 * Riga 316, N1e-E3 — UN PIANO DA APPROVARE NON FERMA PIÙ IL GIRO.
 *   Un messaggio della persona scioglie l'attesa: il nucleo va avanti IN PIANO, la scheda resta con tutte e quattro le scelte
 *   (`voce.pianoRimandato`, uno solo). Finché la persona non sceglie sulla scheda non si scrive niente: un «sì» in chat è un messaggio come gli
 *   altri. La scelta vale per quel testo (impronta) e per quel piano; un piano diverso chiude il vecchio prima di proporsi.
 *   La scelta tardiva è una voce della coda con id = `requestId`: a giro vivo il nucleo cambia modo, permesso e attrezzi quando la legge.
 *   Lo Stop, la chat chiusa e la storia tornata indietro chiudono anche il piano rimandato. Dopo un riavvio la scheda torna aperta.
 */
import { eRimandata } from './kernel/carta-rimandata.mjs';
import { improntaPiano, testoDellaSceltaTardiva } from './plan-contract.mjs';

export const ORIGINE_PIANO_TARDIVO = 'risposta-piano';

const eProcedi = (decisione) => decisione === 'procedi-con-conferma' || decisione === 'procedi-accetta-modifiche';
const ePiano = (evento) => evento?.name === 'talos.plan' && Boolean(evento.value?.requestId);

/** L'evento di un piano chiuso senza scelta: una forma sola per chi aspettava e per chi era rimandato. */
export const pianoChiuso = (sessionId, piano, { motivo, da, at }) => ({ type: 'CUSTOM', name: 'talos.plan', value: {
  schema: 'talos.plan.v1', planId: piano.planId, sessionId, revision: piano.revision, status: 'cancelled',
  requestId: piano.requestId, hash: piano.hash, toolCallId: piano.toolCallId, motivo, da, at,
} });

const improntaDellaChiamata = (chiamata) => {
  try { return chiamata?.function?.name === 'present_plan' ? improntaPiano(JSON.parse(chiamata.function.arguments).plan) : null; } catch { return null; }
};
const letto = (contenuto) => { try { return JSON.parse(contenuto); } catch { return null; } };

/** Gli esiti, in ordine, delle presentazioni di QUESTO testo; `null` = nessun esito. L'id di una chiamata può ripetersi, il testo no. */
function esitiNellaStoria(messaggi, hash) {
  return (messaggi ?? []).flatMap((m, i) => (m?.role === 'assistant' ? m.tool_calls ?? [] : []).filter((c) => improntaDellaChiamata(c) === hash).map((c) => {
    for (let j = i + 1; messaggi[j]?.role === 'tool'; j += 1) if (messaggi[j].tool_call_id === c.id) return letto(messaggi[j].content);
    return null;
  }));
}

export function creaPianoTardivo(d) {
  const { broadcast } = d;
  const adesso = () => (d.clock?.() ?? new Date()).toISOString();
  const esitoRimandato = (piano, altro = {}) => ({ status: 'pending', reason: 'person_sent_message', revision: piano.revision, hash: piano.hash, ...altro });

  const ilPianoSiRimanda = (voce) => voce.pianoPendente?.rimandabile === true && !voce.pianoPendente.dopoRiavvio;
  const pianiAperti = (voce) => (voce.pianoRimandato ? [{ requestId: voce.pianoRimandato.requestId, tipo: 'piano' }] : []);

  /** Il messaggio è salvato: il piano smette di fermare il giro. Nessun evento, perché la scheda resta com'è. */
  function sciogliIlPiano(voce) {
    if (!ilPianoSiRimanda(voce)) return false;
    const piano = voce.pianoPendente;
    voce.pianoPendente = null;
    voce.pianoRimandato = piano;
    piano.resolve(esitoRimandato(piano));
    return true;
  }

  function chiudiIlPianoRimandato(voce, motivo, da) {
    const piano = voce.pianoRimandato;
    if (!piano) return;
    voce.pianoRimandato = null;
    broadcast(voce, pianoChiuso(voce.sessionId, piano, { motivo, da, at: adesso() }));
  }

  /** Il modello presenta un piano mentre un altro è rimandato. `null` = proposta nuova, come sempre: il vecchio è già chiuso. Lo stesso testo
   *  torna ad aspettare sulla stessa scheda; se la persona ha già scelto, il modello legge prima quella scelta. */
  function ripresentaIlPiano(voce, { hash, toolCallId, messaggi, rimandabile }) {
    const inCoda = voce.codaMessaggi?.find((item) => item?.origine === ORIGINE_PIANO_TARDIVO);
    const siLegge = inCoda && (!voce.codaInPausa || (inCoda.giroVivo && inCoda.giroVivo === voce.idDelGiro)); // riga 316, S2: anche in pausa, se è di questo giro
    if (voce.sceltaPianoInCorso || siLegge) return Promise.resolve(esitoRimandato(voce.sceltaPianoInCorso ?? {}, { sceltaInArrivo: true }));
    if (inCoda) { // in pausa: era la scelta su un piano che questo sostituisce, e un sì vale solo per il suo testo
      voce.codaMessaggi = voce.codaMessaggi.filter((item) => item !== inCoda);
      d.annunciaCoda(voce);
    }
    const piano = voce.pianoRimandato;
    if (!piano) return null;
    if (piano.hash !== hash) { chiudiIlPianoRimandato(voce, 'interrotta', 'sistema'); return null; }
    voce.pianoRimandato = null;
    const ripristinabile = d.salvaStoriaAllaRichiesta(voce, messaggi, { requestId: piano.requestId, toolCallId, richiesta: 'piano' });
    return new Promise((resolve) => {
      voce.pianoPendente = { ...piano, toolCallId, ripristinabile, rimandabile, resolve };
      void d.sveglia(voce);
    });
  }

  const pianoDaDecidere = (voce, requestId) => [voce.pianoRimandato, voce.pianoPendente].find((piano) => piano && piano.requestId === requestId) ?? null;

  /** La scelta si sta salvando: da qui una seconda non trova più il piano. Torna se la scelta è tardiva. */
  function prendiIlPiano(voce, piano) {
    if (voce.pianoRimandato !== piano) { voce.pianoPendente = null; return false; }
    voce.pianoRimandato = null;
    voce.sceltaPianoInCorso = piano;
    return true;
  }

  /** La scelta non si è salvata: il piano torna dov'era. `false` = nel frattempo la chat o il suo giro sono stati chiusi. */
  function rimettiIlPiano(voce, piano) {
    if (voce.sceltaPianoInCorso !== piano) { voce.pianoPendente = piano; void d.sveglia(voce); return true; }
    voce.sceltaPianoInCorso = null;
    voce.pianoRimandato = piano;
    if (d.puoRiaprire(voce)) return true;
    chiudiIlPianoRimandato(voce, 'fermato', 'persona');
    return false;
  }

  const voceDellaScelta = (piano, scelta, dispositivo = null) => ({ id: piano.requestId, requestId: piano.requestId, origine: ORIGINE_PIANO_TARDIVO,
    testo: testoDellaSceltaTardiva(scelta, piano.content), decisione: scelta.decisione, ...(dispositivo ? { dispositivo } : {}) });

  /** La scelta tardiva è salvata: entra nella coda una volta. Se il lavoro è andato in una chat nuova e qui è tutto fermo, non riparte niente. */
  function consegnaLaScelta(voce, piano, scelta, dispositivoDelGiro) {
    voce.sceltaPianoInCorso = null;
    const ferma = d.aGiroFermo(voce) || d.inFinestraDiChiusura(voce);
    if (scelta.decisione !== 'conversazione-pulita' || !ferma) d.mettiInCoda(voce, voceDellaScelta(piano, scelta, d.dispositivoValido(dispositivoDelGiro)), dispositivoDelGiro);
    return { ok: true };
  }

  /** Il sì letto a giro vivo porta al nucleo il modo nuovo, col permesso di ADESSO. Se la persona ha rimesso il Piano, resta Piano. */
  function comeLeggeLaScelta(item, contenuto, voce) {
    if (!eProcedi(item.decisione)) return contenuto;
    if (voce.modalitaOperativa !== 'normale') return `${contenuto}\n\nThe session is in Plan mode again: do not implement until the user leaves it.`;
    return { testo: contenuto, pianoDeciso: { decisione: item.decisione, livelloAccesso: d.livelloDaPermessi(voce.permessi) } };
  }

  /** La storia è tornata a prima della proposta: quel piano non aspetta più nessuno. */
  function chiudiIlPianoSparito(voce) {
    const piano = voce.pianoRimandato;
    if (piano && !(voce.eventi ?? []).some((e) => ePiano(e) && e.value.requestId === piano.requestId && e.value.status === 'proposed')) chiudiIlPianoRimandato(voce, 'interrotta', 'sistema');
  }

  /** La storia salvata può fermarsi alla presentazione, senza esito: si rimette «ancora aperto», perché la scelta arriva come messaggio. */
  function conLEsitoRimandato(voce, piano) {
    const ultimo = voce.messaggiPendente?.findLast((m) => m?.role === 'assistant');
    const chiamata = ultimo?.tool_calls?.find((c) => improntaDellaChiamata(c) === piano.hash);
    if (chiamata) voce.messaggiPendente = d.conEsitoDellaChiamata(voce.messaggiPendente, chiamata.id, JSON.stringify(esitoRimandato(piano))) ?? voce.messaggiPendente;
  }

  /** Dopo un riavvio conta l'ultimo piano proposto. Rimandato (lo dicono `carteAperte` o la storia) torna sulla sua scheda; mai rimandato segue la
   *  decisione owner 39: riprende dalla sua chiamata senza esito, o si chiude «interrotto». Una scelta tardiva salvata e mai messa in coda rientra. */
  function pianiDopoIlRiavvio(voce, eventi, { record, consegneCoda }) {
    const { consegnate, viste } = d.vociSulGiornale(record, consegneCoda);
    const prima = voce.codaMessaggi?.length ?? 0;
    if (prima) voce.codaMessaggi = voce.codaMessaggi.filter((item) => item?.origine !== ORIGINE_PIANO_TARDIVO || !consegnate.has(item.id));
    if (prima && voce.codaMessaggi.length !== prima) d.annunciaCoda(voce);
    const v = eventi.findLast((e) => ePiano(e) && e.value.status === 'proposed')?.value;
    if (!v) return;
    const deciso = eventi.findLast((e) => ePiano(e) && e.value.requestId === v.requestId && e.value.status && e.value.status !== 'proposed')?.value;
    const piano = { requestId: v.requestId, revision: v.revision, hash: v.hash, planId: v.planId, toolCallId: v.toolCallId, ripristinabile: v.ripristinabile === true, content: v.content };
    const segnato = eventi.some((e) => e?.type === 'QueuedMessageDelivered' && Array.isArray(e.carteAperte) && e.carteAperte.some((carta) => carta?.requestId === v.requestId));
    const esiti = esitiNellaStoria(voce.messaggiPendente ?? voce.messaggiFinali, v.hash);
    const rimandato = segnato || esiti.some(eRimandata);
    if (deciso) {
      if (consegnate.has(v.requestId) || viste.has(v.requestId)) return conLEsitoRimandato(voce, piano);
      /* La presentazione che la persona ha deciso è l'ultima: se il giro la aspettava, la scelta è (o diventa alla ripresa) il suo esito */
      const tardiva = esiti.length ? eRimandata(esiti.at(-1)) : segnato;
      if (!tardiva || !deciso.decisione || deciso.decisione === 'conversazione-pulita') return;
      voce.codaMessaggi.push(voceDellaScelta(piano, deciso));
      voce.codaInPausa = true; // come ogni coda ritrovata dopo un riavvio: la manda la persona
      d.annunciaCoda(voce);
      return;
    }
    const chiuso = record.some((r) => ePiano(r) && r.value.requestId === v.requestId && r.value.status === 'cancelled'); // anche se il suo giro è stato tolto
    if (rimandato && !chiuso && !d.nessunoRiprende(voce) && ilTestoEQuello(piano)) {
      voce.pianoRimandato = { ...piano, rimandabile: true, resolve: () => {} };
      conLEsitoRimandato(voce, piano);
    } else if (!rimandato && piano.ripristinabile && !voce.padreId && d.conEsitoDellaChiamata(voce.messaggiPendente, v.toolCallId, '') !== null) {
      voce.pianoPendente = { ...piano, resolve: null, dopoRiavvio: true };
    } else broadcast(voce, pianoChiuso(voce.sessionId, piano, { motivo: 'interrotta', da: 'sistema', at: adesso() }));
  }

  /** Una riga rovinata: un sì non può valere per un testo diverso da quello della sua impronta. */
  function ilTestoEQuello(piano) {
    try { return improntaPiano(piano.content) === piano.hash; } catch { return false; }
  }

  return { ilPianoSiRimanda, sciogliIlPiano, pianiAperti, chiudiIlPianoRimandato, chiudiIlPianoSparito, ripresentaIlPiano, pianoDaDecidere, prendiIlPiano, rimettiIlPiano, consegnaLaScelta, comeLeggeLaScelta, pianiDopoIlRiavvio };
}
