// @ts-nocheck — come `session-registry-coda.mjs`, da cui riceve l'annuncio della coda
/*
 * Riga 316, N1e — UNA DOMANDA APERTA NON FERMA PIÙ IL GIRO.
 *   Un messaggio della persona, una volta salvato, scioglie l'attesa della domanda: il nucleo va avanti, la carta resta aperta e rispondibile
 *   (`voce.domandeRimandate`, per `requestId`). La risposta tardiva entra una volta sola come voce della coda. Si rimanda solo la domanda che il
 *   nucleo dichiara `rimandabile`: uso del computer, richieste MCP e Claude con l'abbonamento continuano ad aspettare. I permessi e i piani hanno
 *   le loro regole in `session-registry-permesso-tardivo.mjs` e `session-registry-piano-tardivo.mjs`, e passano da qui.
 *   Resta rispondibile anche a giro finito e dopo un riavvio (N1e-E2): la risposta si salva, entra nella coda e fa partire un giro nuovo. La
 *   chiudono lo Stop, la chiusura della chat e la storia che torna a prima di lei; e la fine del giro dove nessuno riprenderebbe (figlie, flussi,
 *   automazioni). La voce della coda ha per id il `requestId` della domanda: è la prova sul disco che la risposta c'è entrata, una volta sola.
 */
import { userQuestionResolved } from './agui-events.mjs';
import { ESITO_DOMANDA_RIMANDATA, eRimandata, testoDellaRispostaTardiva } from './kernel/carta-rimandata.mjs';
import { eInModifica } from './session-registry-modifica-coda.mjs';
import { creaPermessiTardivi } from './session-registry-permesso-tardivo.mjs';
import { creaPianoTardivo, ORIGINE_PIANO_TARDIVO } from './session-registry-piano-tardivo.mjs';
import { validaDomandeUtente } from './user-question-contract.mjs';

export const ORIGINE_RISPOSTA_TARDIVA = 'risposta-domanda';

/** Quante domande rimandate restano aperte in una chat; con una in più si chiude la più vecchia, `interrotta` dal sistema. */
export const MASSIMO_DOMANDE_RIMANDATE = 10;

const siPuoRimandare = (pendente) => pendente?.rimandabile === true && !pendente.bloccante && !pendente.dopoRiavvio;

/** C'è un messaggio della persona che il giro leggerebbe adesso, se nessuna carta lo fermasse? Quello che una finestra sta modificando no;
 *  con «alla fine del lavoro» solo quelli scelti con «Invia ora». */
function haUnMessaggioDaLeggere(voce, messageDuringRunFn) {
  if (voce?.codaInPausa || voce?.conclusa !== false || voce.interrotta) return false;
  const libere = (voce.codaMessaggi ?? []).filter((item) => !eInModifica(item) && typeof item?.origine !== 'string');
  if (libere.length === 0) return false;
  let quando = null;
  try { quando = messageDuringRunFn?.(); } catch { /* un'impostazione che non si legge vale quella di serie */ }
  return quando !== 'fine' || libere.some((item) => item?.urgente === true);
}

/** La carta che trattiene un messaggio pronto da leggere, o `null`. La frase la sceglie l'interfaccia. `siRimanda` è `ilPermessoSiRimanda`,
 *  la stessa risposta che scrive `rimandabile` sulla carta: un permesso che si rimanda non trattiene niente, ogni altro sì. */
export function motivoDellAttesa(voce, messageDuringRunFn, siRimanda = () => false) {
  const motivo = voce?.elicitazionePendente ? 'mcp'
    : voce?.approvazionePendente?.azione?.tipo === 'abbonamento' ? 'abbonamento'
      : voce?.domandaPendente?.bloccante ?? (voce?.approvazionePendente && !siRimanda(voce) ? 'permesso' : null);
  return motivo && haUnMessaggioDaLeggere(voce, messageDuringRunFn) ? motivo : null;
}

/** Il messaggio della storia con la chiamata che ha aperto questa domanda, o -1. L'id di una chiamata può ripetersi («call_0» a ogni
 *  risposta), quindi le domande e le chiamate con lo stesso id si appaiano dal fondo. */
function postoDellaChiamata(messaggi, eventi, domanda) {
  const stesse = eventi.filter((e) => e?.type === 'UserQuestionRequested' && e.toolCallId === domanda.toolCallId);
  const chiamate = (messaggi ?? []).flatMap((m, i) => (m?.role === 'assistant' && Array.isArray(m.tool_calls)
    && m.tool_calls.some((c) => c?.id === domanda.toolCallId && c.function?.name === 'ask_user_question') ? [i] : []));
  return chiamate[chiamate.length - stesse.length + stesse.indexOf(domanda)] ?? -1;
}

function esitoNellaStoria(messaggi, eventi, domanda) {
  const posto = postoDellaChiamata(messaggi, eventi, domanda);
  for (let i = posto + 1; posto >= 0 && messaggi[i]?.role === 'tool'; i += 1) {
    if (messaggi[i].tool_call_id !== domanda.toolCallId) continue;
    try { return JSON.parse(messaggi[i].content); } catch { return null; }
  }
  return null;
}

const domandeLeggibili = (domanda) => {
  try { validaDomandeUtente(domanda.questions); return typeof domanda.requestId === 'string' && domanda.requestId !== ''; } catch { return false; }
};

/** Gli id della coda che il giornale conosce: `consegnate` sono già arrivate al modello, `viste` anche quelle solo entrate nella coda. */
function vociSulGiornale(record, consegneCoda) {
  const consegnate = new Set(consegneCoda);
  const viste = new Set();
  for (const r of record) {
    if (r?.tipo === 'coda' && Array.isArray(r.voci)) for (const v of r.voci) viste.add(v?.id);
    if (r?.type === 'QueuedMessageDelivered' || r?.type === 'RunRedirectApplied') consegnate.add(r.codaId);
    if (r?.type === 'RunStarted') consegnate.add(r.input?.codaId);
  }
  return { consegnate, viste };
}

export function creaCarteAperte(d) {
  const { cartellaStore, broadcast, messageDuringRunFn, annunciaCoda, sessioni } = d;
  const adesso = () => (d.clock?.() ?? new Date()).toISOString();
  const aGiroFermo = (voce) => voce.conclusa !== false || voce.interrotta === true;
  /** Dove nessuno riprenderebbe il lavoro (una figlia, un flusso, un'automazione) una domanda non sopravvive al suo giro. */
  const nessunoRiprende = (voce) => Boolean(voce.padreId || voce.legameWorkflow) || d.nessunoDavanti(voce);
  const permessi = creaPermessiTardivi({ ...d, mettiInCoda }); // N1e-E5b: i permessi rimandati, stesse strade
  const piano = creaPianoTardivo({ ...d, mettiInCoda, nessunoRiprende, aGiroFermo, puoRiaprire, vociSulGiornale, sveglia }); // N1e-E3: il piano rimandato

  function chiudi(voce, requestId, motivo, da) {
    voce.domandeRimandate?.delete(requestId);
    broadcast(voce, userQuestionResolved({ requestId, status: 'cancelled', at: adesso(), da, ...(motivo ? { motivo } : {}) }));
  }

  function tieni(voce, pendente) {
    const aperte = (voce.domandeRimandate ??= new Map());
    aperte.set(pendente.requestId, pendente);
    while (aperte.size > MASSIMO_DOMANDE_RIMANDATE) chiudi(voce, aperte.keys().next().value, 'interrotta', 'sistema');
  }

  /** Le carte che aspettano ancora la persona mentre il giro va avanti. */
  const carteAperteDi = (voce) => [...[...(voce.domandeRimandate?.keys() ?? [])].map((requestId) => ({ requestId, tipo: 'domanda' })), ...permessi.permessiAperti(voce), ...piano.pianiAperti(voce)];

  /** Il messaggio è già salvato: la domanda, il permesso o il piano smette di fermare il giro. Nessun evento, perché la carta resta com'è. */
  function sciogliOra(voce) {
    if (voce.reindirizzamentoPendente || voce.controller?.signal.aborted || d.chiuso()) return false;
    if (!haUnMessaggioDaLeggere(voce, messageDuringRunFn)) return false;
    const permesso = permessi.sciogliIlPermesso(voce);
    const conPiano = piano.sciogliIlPiano(voce);
    const pendente = voce.domandaPendente;
    if (!siPuoRimandare(pendente)) return permesso || conPiano;
    voce.domandaPendente = null;
    tieni(voce, pendente);
    pendente.resolve({ ...ESITO_DOMANDA_RIMANDATA });
    return true;
  }

  /** Prima si salva, poi si scioglie: se il disco rifiuta, la domanda, il permesso o il piano continua ad aspettare e il messaggio è in pausa. */
  async function sveglia(voce) {
    const domanda = siPuoRimandare(voce.domandaPendente) ? voce.domandaPendente : null;
    const permesso = permessi.ilPermessoSiRimanda(voce) ? voce.approvazionePendente : null;
    const proposto = piano.ilPianoSiRimanda(voce) ? voce.pianoPendente : null;
    if ((!domanda && !permesso && !proposto) || !haUnMessaggioDaLeggere(voce, messageDuringRunFn)) return;
    if (await (cartellaStore ? voce.scritturaCodaFiglie : true) === false) return;
    if ((domanda && voce.domandaPendente === domanda) || (permesso && voce.approvazionePendente === permesso) || (proposto && voce.pianoPendente === proposto)) sciogliOra(voce);
  }

  function chiudiLeDomande(voce, motivo, da) {
    for (const requestId of [...(voce.domandeRimandate?.keys() ?? [])]) chiudi(voce, requestId, motivo, da);
  }

  /** La persona ha fermato il giro o chiuso la chat: le carte rimandate si chiudono, a vista. */
  function chiudiLeRimandate(voce, motivo, da) {
    chiudiLeDomande(voce, motivo, da);
    permessi.decadonoIPermessi(voce, 'stop', motivo);
    piano.chiudiIlPianoRimandato(voce, motivo, da);
  }

  /** Il giro è finito da sé, bene o male: nella chat della persona le carte restano aperte, altrove si chiudono. Il sì non usato decade. */
  function alFineDelGiro(voce, terminale) {
    const nessuno = nessunoRiprende(voce);
    if (nessuno) chiudiLeDomande(voce, 'interrotta', 'sistema');
    if (nessuno) piano.chiudiIlPianoRimandato(voce, 'interrotta', 'sistema');
    permessi.permessiAFineGiro(voce, nessuno, terminale);
  }

  /** La storia è tornata a prima: una domanda che non c'è più nella conversazione non aspetta più nessuno. */
  function chiudiLeSparite(voce) {
    const ancora = new Set((voce.eventi ?? []).filter((e) => e?.type === 'UserQuestionRequested').map((e) => e.requestId));
    for (const requestId of [...(voce.domandeRimandate?.keys() ?? [])]) if (!ancora.has(requestId)) chiudi(voce, requestId, 'interrotta', 'sistema');
    permessi.chiudiIPermessiSpariti(voce);
    piano.chiudiIlPianoSparito(voce);
  }

  const voceDellaRisposta = (domanda, validata, dispositivo = null) => ({ id: domanda.requestId, testo: testoDellaRispostaTardiva(domanda, validata), origine: ORIGINE_RISPOSTA_TARDIVA,
    requestId: domanda.requestId, haRisposto: validata.status === 'answered', ...(dispositivo ? { dispositivo } : {}) });

  /** La risposta è salvata: entra nella coda una volta. A giro vivo la legge lui; a giro finito ne parte uno. Una scadenza è solo una ricevuta. */
  function consegnaTardiva(voce, pendente, validata, dispositivoDelGiro = undefined) {
    if (validata.status === 'expired') return;
    mettiInCoda(voce, voceDellaRisposta(pendente, validata, d.dispositivoValido(dispositivoDelGiro)), dispositivoDelGiro);
  }

  /** `parte: false` = a giro fermo la voce aspetta il prossimo giro; `seNonParte` sostituisce la pausa se il giro non parte. */
  function mettiInCoda(voce, item, dispositivoDelGiro, { parte = true, seNonParte } = {}) {
    voce.codaMessaggi.push(item);
    const ferma = aGiroFermo(voce) || d.inFinestraDiChiusura(voce);
    const giro = ferma ? voce.idGiroRiservato : voce.idDelGiro;
    /* Un sì (permesso o piano) sa per quale giro è stato dato: lo si legge anche con la coda in pausa. Solo in memoria. */
    if (typeof giro === 'string' && [ORIGINE_PIANO_TARDIVO, 'risposta-permesso'].includes(item.origine)) item.giroVivo = giro;
    if (!ferma) voce.codaLiberata = voce.codaLiberata === true || !voce.controller?.signal.aborted;
    annunciaCoda(voce);
    if (!ferma) d.ripartiDallaCoda(voce);
    else if (parte) void mandaAGiroFermo(voce, item.id, dispositivoDelGiro, seNonParte);
  }

  /** Parte la risposta, non la prima voce della coda: le altre restano dove sono, e una pausa resta una pausa. Se la porta rifiuta, la risposta
   *  resta a vista in pausa e la manda la persona. */
  async function mandaAGiroFermo(voce, id, dispositivoDelGiro, seNonParte) {
    if (d.inFinestraDiChiusura(voce)) await d.attendiFuoriDallaFinestra(voce);
    const aspetta = () => sessioni.get(voce.sessionId) === voce && voce.codaMessaggi.some((item) => item?.id === id);
    if (d.chiuso() || !aspetta() || voce.controller?.signal.aborted) { if (aGiroFermo(voce)) seNonParte?.(); return; }
    if (!aGiroFermo(voce)) { voce.codaLiberata = true; return; } // nel frattempo è partito un altro giro: la legge lui
    let esito;
    try { esito = await d.inviaDallaCoda(voce.sessionId, id, dispositivoDelGiro); } catch (errore) { esito = { erroreAvvio: String(errore) }; }
    if (!esito || !('erroreAvvio' in esito) || !aspetta() || !aGiroFermo(voce)) return;
    if (seNonParte) return seNonParte();
    voce.codaInPausa = true;
    annunciaCoda(voce);
  }

  /** Per il modello una risposta data vale come parola della persona, mai come il permesso di adottare un file nominato; una domanda saltata no. */
  function comeLaLeggeIlNucleo(item, contenuto, voce) {
    if (item?.origine === ORIGINE_PIANO_TARDIVO) return piano.comeLeggeLaScelta(item, contenuto, voce);
    return item?.origine === ORIGINE_RISPOSTA_TARDIVA && item.haRisposto ? { testo: contenuto, dallaPersona: true, rispostaAllaDomanda: true } : contenuto;
  }

  /** La chat e il suo giro ci sono ancora, o la persona può riprenderli? */
  function puoRiaprire(voce) {
    if (sessioni.get(voce.sessionId) !== voce || (voce.controller?.signal.aborted && !voce.reindirizzamentoPendente)) return false;
    return !((aGiroFermo(voce) || d.inFinestraDiChiusura(voce)) && nessunoRiprende(voce));
  }

  /** Una scrittura della risposta non riuscita: la domanda torna aperta. `false` = nel frattempo è stata chiusa (Stop, chat eliminata, figlia
   *  finita). */
  function riapri(voce, pendente) {
    if (!puoRiaprire(voce)) return false;
    tieni(voce, pendente);
    return true;
  }

  /** Dopo un riavvio. Una domanda rimandata torna aperta: lo dicono `carteAperte` del messaggio consegnato o, se il processo è caduto prima
   *  della consegna, il suo esito «ancora aperta» già nella storia. Una riga che non si legge si chiude. Torna l'ultima delle altre, che segue
   *  la strada di sempre. Poi rientra ciò che la persona aveva già risposto e nessuno aveva messo in coda. */
  function orfanaDaRiprendere(voce, eventi, risolte, { record, consegneCoda }) {
    const storia = voce.messaggiPendente ?? voce.messaggiFinali;
    const segnate = new Set(eventi.flatMap((e) => (e?.type === 'QueuedMessageDelivered' && Array.isArray(e.carteAperte) ? e.carteAperte.map((carta) => carta?.requestId) : [])));
    const orfane = eventi.filter((e) => e?.type === 'UserQuestionRequested' && !risolte.has(e.requestId));
    const rimandate = orfane.filter((e) => segnate.has(e.requestId) || eRimandata(esitoNellaStoria(storia, eventi, e)));
    const chiuse = new Set(record.filter((r) => r?.type === 'UserQuestionResolved').map((r) => r.requestId)); // anche se il suo giro è stato tolto
    for (const e of rimandate) {
      if (nessunoRiprende(voce) || chiuse.has(e.requestId) || !domandeLeggibili(e)) { chiudi(voce, e.requestId, 'interrotta', 'sistema'); continue; }
      tieni(voce, { requestId: e.requestId, questions: e.questions, toolCallId: e.toolCallId, ripristinabile: e.ripristinabile === true, rimandabile: true, resolve: () => {} });
      senzaUnSecondoEsito(voce, eventi, e);
    }
    permessi.chiudiIPermessiDopoIlRiavvio(voce, eventi);
    rientraLeRisposte(voce, eventi, record, consegneCoda);
    return orfane.findLast((e) => !rimandate.includes(e));
  }

  /** La storia salvata può fermarsi alla chiamata, senza l'esito «ancora aperta»: si rimette quello, perché la risposta arriva come messaggio. */
  function senzaUnSecondoEsito(voce, eventi, domanda) {
    const posto = postoDellaChiamata(voce.messaggiPendente, eventi, domanda);
    if (posto < 0 || posto !== voce.messaggiPendente.findLastIndex((m) => m?.role === 'assistant')) return; // solo l'ultimo passo può essere rimasto a metà
    voce.messaggiPendente = d.conEsitoDellaChiamata(voce.messaggiPendente, domanda.toolCallId, JSON.stringify(ESITO_DOMANDA_RIMANDATA)) ?? voce.messaggiPendente;
  }

  function rientraLeRisposte(voce, eventi, record, consegneCoda) {
    const { consegnate, viste } = vociSulGiornale(record, consegneCoda);
    const ultime = new Map(eventi.filter((e) => e?.type === 'UserQuestionResolved').map((e) => [e.requestId, e]));
    const prima = voce.codaMessaggi.length;
    voce.codaMessaggi = voce.codaMessaggi.filter((item) => item.origine !== ORIGINE_RISPOSTA_TARDIVA || !consegnate.has(item.id));
    let cambiata = voce.codaMessaggi.length !== prima;
    for (const domanda of eventi) {
      const risposta = domanda?.type === 'UserQuestionRequested' ? ultime.get(domanda.requestId) : null;
      if (risposta?.tardiva !== true) continue;
      senzaUnSecondoEsito(voce, eventi, domanda);
      if (risposta.status === 'expired' || consegnate.has(domanda.requestId) || viste.has(domanda.requestId) || !domandeLeggibili(domanda)) continue;
      voce.codaMessaggi.push(voceDellaRisposta(domanda, risposta));
      cambiata = true;
    }
    if (!cambiata) return;
    voce.codaInPausa = voce.codaMessaggi.length > 0; // come ogni coda ritrovata dopo un riavvio: la manda la persona
    annunciaCoda(voce);
  }

  /* Il motivo dell'attesa fa parte di ciò che si vede della coda: se una carta si apre o si chiude e il motivo cambia, la coda si riannuncia. */
  const CARTE = new Set(['UserQuestionRequested', 'UserQuestionResolved', 'ApprovalRequested', 'ApprovalResolved', 'McpElicitationRequested', 'McpElicitationResolved']);
  function laCartaCambia(voce, evento) {
    if (!CARTE.has(evento?.type) || !voce.codaMessaggi?.length) return;
    queueMicrotask(() => { if (voce.codaMessaggi.length && motivoDellAttesa(voce, messageDuringRunFn, permessi.ilPermessoSiRimanda) !== (voce.attesaAnnunciata ?? null)) annunciaCoda(voce, { persisti: false }); });
  }

  return { ...permessi, ...piano, siPuoRimandare, carteAperteDi, laRimandata: (voce, requestId) => voce.domandeRimandate?.get(requestId) ?? null, sciogliOra, sveglia, chiudiLeRimandate, alFineDelGiro, chiudiLeSparite, consegnaTardiva, comeLaLeggeIlNucleo, riapri, orfanaDaRiprendere, laCartaCambia };
}
