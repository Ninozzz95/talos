// @ts-nocheck — come `session-registry-carte-aperte.mjs`, che lo compone
/*
 * Riga 316, N1e lotti E5b ed E5c — UN PERMESSO APERTO NON FERMA PIÙ IL GIRO. Vale solo per chi passa `azioneTardiva` accanto alla carta: il
 *   nucleo, e solo con `permessoTardivoAcceso`, acceso di serie. Senza, tutto resta com'era.
 *   Un messaggio della persona, una volta salvato, scioglie l'attesa: il nucleo va avanti senza eseguire, la carta resta aperta. Il sì tardivo
 *   vale una volta, per quella azione, in un giro solo; TALOS non esegue da sé: un avviso dice al modello di rifare la chiamata.
 *   F1a: se TALOS ha lavorato dopo la carta, una nota salvata lo dice, e il sì vale solo da chi l'ha vista.
 *   Tutto vive in memoria (`voce.permessiTardivi`): dopo un riavvio la carta si chiude a vista e il sì vecchio non vale.
 *
 * ⛔ `azioneTardiva` porta gli argomenti veri: resta nella carta in attesa finché aspetta, poi ne rimane solo l'impronta. Mai negli eventi,
 *   nella coda, sul disco o negli errori.
 */
import { randomUUID } from 'node:crypto';
import { resolve as percorsoIntero } from 'node:path';
import { approvalResolved, MOTIVI_DEL_SI_SENZA_PERSONA } from './agui-events.mjs';
import { dentroDi } from './automation-sicurezza.mjs';
import { CAPACITA_PERMESSO_TARDIVO, DISPOSITIVO_REMOTO } from './capacita-dei-client.mjs';
import { confermatoDaValido } from './impostazioni/servizio-impostazioni.mjs';
import { siPuoRimandareIlPermesso } from './kernel/azione-della-carta.mjs';
import { avvisoDellaScadenza, avvisoDelNoTardivo, creaRegistroPermessiTardivi } from './kernel/permesso-tardivo.mjs';
import { rifiutoDelSiDaUnDispositivo } from './remoto/si-solo-dal-pc.mjs';

export const ORIGINE_PERMESSO_TARDIVO = 'risposta-permesso';

/** F2c: il mondo di una carta rimandata mentre un comando in sottofondo lavora. Il conto non ci arriva mai: per lei il mondo è già cambiato. */
const MONDO_GIA_CAMBIATO = Number.MAX_SAFE_INTEGER;

/** Quanti permessi rimandati restano aperti in una chat; con uno in più si chiude il più vecchio. */
export const MASSIMO_PERMESSI_RIMANDATI = 10;

/** Ciò che decide un permesso, in testo: una copia, così anche un elenco ritoccato sul posto si vede. Nome della chat e modello non contano. */
function fotografia(d, voce) {
  const pieno = (v) => v !== undefined && v !== null && v !== false && !(Array.isArray(v) && v.length === 0);
  const inOrdine = (o) => Object.entries(o ?? {}).filter(([, v]) => pieno(v)).sort(([a], [b]) => (a < b ? -1 : 1));
  return {
    cartella: JSON.stringify([voce.cartella, voce.doveGiranoIComandi, voce.revisioneAmbienteComandi ?? 0]),
    modalita: String(voce.modalitaOperativa ?? 'normale'),
    permessi: JSON.stringify([voce.permessi, inOrdine(voce.permessiPerAttrezzo), inOrdine(voce.consensiSessione), Boolean(d.cartellaSpenta?.(voce))]),
  };
}

const cheCosaCambia = (prima, ora) => Object.keys(ora).find((campo) => ora[campo] !== prima?.[campo]);

/** Una carta di permesso che il lavoro di un'altra chat può invecchiare: rimandata, col sì non ancora usato, o ancora in attesa. */
const haUnPermessoVivo = (voce) => Boolean(voce.approvazionePendente?.azioneTardiva) || (voce.permessiTardivi?.registro.elenco() ?? []).some((c) => c.stato !== 'chiusa');

/** La nota di una carta superata, salvata, una volta sola. Vale come scritta solo quando il disco l'ha presa; se la rifiuta si riprova. */
function annota(broadcast, voce, requestId, carta) {
  if (carta.nota !== null) return;
  carta.nota = 'in-scrittura';
  const detta = (esito) => { carta.nota = esito === false ? null : 'salvata'; };
  try {
    const esito = broadcast(voce, { type: 'CUSTOM', name: 'talos.permesso-aperto', value: { requestId, altroLavoro: true } }, { durableSync: true });
    if (typeof esito?.then === 'function') void esito.then(detta, () => detta(false));
    else detta(esito);
  } catch { detta(false); }
}

/** Il mondo si è mosso: la nota va a ogni carta rimandata comparsa prima. */
function annotaIlLavoro(broadcast, voce) {
  const { aperte, mondo } = voce.permessiTardivi;
  for (const [requestId, carta] of aperte) if (carta.mondo !== mondo) annota(broadcast, voce, requestId, carta);
}

/** `aperte`: requestId → `{ azione, mondo, nota }`: la carta mostrata (mai gli argomenti veri), per i divieti di chi può dire sì; il mondo
 *  di quando è comparsa; e la nota «TALOS ha lavorato dopo»: `null`, `'in-scrittura'` o `'salvata'`.
 *  `scadute` (F2a): requestId → l'avviso per il modello di una carta chiusa da TALOS, finché un giro non lo legge. */
const statoDi = (voce) => (voce.permessiTardivi ??= { registro: creaRegistroPermessiTardivi(), aperte: new Map(), scadute: new Map(), mondo: 0 });
const aperteDi = (voce) => [...(voce.permessiTardivi?.aperte.keys() ?? [])];

/** Le carte di permesso che un messaggio già consegnato dice ancora aperte: a schermo sono «superate». */
const segnateDaUnMessaggio = (eventi) => new Set((eventi ?? []).flatMap((e) => (e?.type === 'QueuedMessageDelivered' && Array.isArray(e.carteAperte) ? e.carteAperte : []))
  .filter((c) => c?.tipo === 'permesso').map((c) => c.requestId));

/** F2a: TALOS ha chiuso la carta da sé, e il modello deve saperlo: non è un no, e può rifare la chiamata. Fuori dalla coda apposta: niente a
 *  schermo, niente sul disco, nessun giro che parte. */
function eScaduta(voce, { requestId, strumento, toolCallId }) {
  voce.permessiTardivi.scadute.set(requestId, avvisoDellaScadenza(strumento, toolCallId));
}

/** Il giro ha finito i messaggi in coda: gli avvisi di scadenza, ognuno una volta sola, o `null`. `avvisoDiTalos`: non ha parlato la persona,
 *  e il nucleo non dimentica un comando o una prova rossa. */
function avvisiDiScadenza(voce) {
  const scadute = voce.permessiTardivi?.scadute;
  if (!scadute?.size) return null;
  const testo = [...scadute.values()].join('\n');
  scadute.clear();
  return { testo, avvisoDiTalos: true };
}

/** F2b: due cartelle hanno file in comune se sono la stessa o una sta dentro l'altra. Si confrontano i percorsi, senza leggere il disco: la
 *  stessa cartella scritta in due modi (giunzione, nome corto 8.3, `\\?\`, Linux vista da Windows) non si riconosce. */
export function stessiFile(una, altra) {
  const [a, b] = [una, altra].map((c) => percorsoIntero(String(c)));
  return dentroDi(a, b) || dentroDi(b, a);
}

/** Le chat per cui è cambiato il mondo: questa e chi l'ha avviata, e (F2a) le altre con un permesso vivo aperte sulla stessa cartella, su una
 *  che la contiene o su una che ci sta dentro (F2b), perché i file sotto la loro carta sono gli stessi. */
function chiVedeIlLavoro(voce, sessioni) {
  const viste = new Set();
  for (let v = voce; v && !viste.has(v); v = v.padreId ? sessioni?.get(v.padreId) : null) viste.add(v);
  if (voce.cartella) {
    for (const v of sessioni?.values() ?? []) if (!viste.has(v) && v.cartella && haUnPermessoVivo(v) && stessiFile(v.cartella, voce.cartella)) viste.add(v);
  }
  return viste;
}

/** `comandiFermabili` è l'elenco dei comandi vivi del registro, ma tiene anche le attese ferme: in sottofondo è chi ha già dato al giro l'esito
 *  `inSfondo`, o un ripreso dopo un riavvio. */
function haUnSottofondoVivo(voce) {
  for (const [toolCallId, comando] of voce.comandiFermabili ?? []) {
    const ultimo = voce.eventi?.findLast((e) => e?.toolCallId === toolCallId && (e.type === 'ToolCallStart' || e.type === 'ToolCallResult'));
    if (comando?.adottato || ultimo?.inSfondo === true) return true;
  }
  return false;
}

/** F2c: `chiVedeIlLavoro` letto al contrario. Un comando in sottofondo vivo tocca la carta di `voce` se è suo, di una chat che discende da
 *  lei, o di una qualunque altra (anche di chi l'ha avviata) con file in comune. */
function unSottofondoLavora(voce, sessioni) {
  const chat = [...(sessioni?.values() ?? [])];
  const discende = new Set([voce]);
  for (const v of discende) for (const altra of chat) if (altra.padreId && altra.padreId === v.sessionId) discende.add(altra); // il giro prende anche le aggiunte
  const suiSuoiFile = (v) => Boolean(v.cartella && voce.cartella) && stessiFile(v.cartella, voce.cartella);
  return [voce, ...chat].some((v) => haUnSottofondoVivo(v) && (discende.has(v) || suiSuoiFile(v)));
}

/** F2c: le azioni del pannello Git che lasciano com'erano file, indice, ramo e commit su cui si lavora. Tutte le altre contano, anche una
 *  nuova che qui non è ancora scritta: commit, amend e undo-commit muovono il commit e l'indice; stage e unstage l'indice; discard, hunk,
 *  stash, stash-pop, switch e pull i file; branch-create, branch-rename e init il ramo.
 *  Queste no: fetch e push toccano solo i riferimenti del remoto; branch-delete mai il ramo in uso; stash-drop solo l'elenco degli accantonati;
 *  fetch-stop ferma una lettura; commit-message, security-deep e security-override non scrivono nel deposito. */
export const GIT_CHE_NON_CAMBIA_IL_MONDO = new Set(['fetch', 'fetch-stop', 'push', 'branch-delete', 'stash-drop', 'commit-message', 'security-deep', 'security-override']);

/** Il giro è finito bene ma non ha mai letto l'avviso, arrivato dopo il suo ultimo sguardo alla coda: il sì passa al giro che lo leggerà.
 *  Una volta sola (la tiene il registro), e mai dopo uno Stop, un errore o una scadenza. Il segno lo fa leggere anche con la coda in pausa. */
function passaISiMaiLetti(voce) {
  if (voce.interrotta || voce.controller?.signal.aborted) return;
  const maiLetti = (voce.codaMessaggi ?? []).filter((item) => item?.origine === ORIGINE_PERMESSO_TARDIVO);
  const prossimo = voce.idGiroRiservato ?? `${(voce.versioneGiro ?? 0) + 1}:${randomUUID()}`;
  if (!maiLetti.length || !voce.permessiTardivi.registro.passaAlGiro(voce.idDelGiro, prossimo, maiLetti.map((item) => item.id))) return;
  voce.idGiroRiservato = prossimo;
  for (const item of maiLetti) item.giroVivo = prossimo;
}

/** Un telefono collegato adesso a questa chat non dichiara `permesso-tardivo`: una carta rimandata non saprebbe darle un sì valido, quindi il
 *  permesso ferma il giro come prima. Contano solo i telefoni in controllo remoto: la finestra del PC è sempre della versione del nucleo.
 *  Se non si riesce a sapere, è come se ci fosse. Vale al momento del rinvio: chi si scollega non conta più, e (limite accettato) chi si
 *  collega dopo trova la carta già rimandata. Quando si scollega nessuno risveglia la coda: una connessione che cade e torna non deve
 *  rimandare la carta sotto gli occhi di chi la stava guardando. */
export function unTelefonoVecchioGuarda(voce, capacitaDi) {
  try {
    return [...(voce.ascoltatori ?? [])].map((ascoltatore) => capacitaDi(ascoltatore))
      .some((capacita) => capacita?.has(DISPOSITIVO_REMOTO) && !capacita.has(CAPACITA_PERMESSO_TARDIVO));
  } catch { return true; }
}

export function creaPermessiTardivi(d) {
  const { broadcast, rifiuto } = d;

  /** Cartella, ambiente, modo Piano, permessi, consensi o fiducia cambiati da quando la carta è rimandata: carte e sì non usati decadono.
   *  Si confronta, non si crede a chi chiama: un annuncio senza cambi non chiude niente. */
  function decadonoSeCambia(voce) {
    const prima = voce.permessiTardivi?.foto;
    if (!prima) return;
    const ora = fotografia(d, voce);
    const perche = cheCosaCambia(prima, ora);
    voce.permessiTardivi.foto = ora;
    if (perche) decadonoIPermessi(voce, perche);
  }

  /** Il permesso che aspetta adesso può smettere di fermare il giro? Lo script si riconosce dall'id della chiamata (`…#n`). */
  function ilPermessoSiRimanda(voce) {
    const pendente = voce.approvazionePendente;
    return Boolean(pendente?.azioneTardiva) && !unTelefonoVecchioGuarda(voce, d.capacitaDi) && siPuoRimandareIlPermesso(pendente.azione, { nessunoDavanti: Boolean(d.nessunoDavanti(voce)),
      sessioneFiglia: Boolean(voce.padreId || voce.legameWorkflow), dentroUnoScript: false }).si;
  }

  /** Ogni chiusura che non ha deciso la persona passa da qui. Senza `motivo` la pagina dice «scaduta» solo se un messaggio consegnato ha già
   *  segnato la carta; di una non segnata direbbe «You said no», che è falso: quella si chiude col motivo «fermato». */
  function chiudiAVista(voce, requestId, motivo, eventi = voce.eventi) {
    voce.permessiTardivi?.aperte.delete(requestId);
    const perche = motivo ?? (segnateDaUnMessaggio(eventi).has(requestId) ? null : 'fermato');
    broadcast(voce, approvalResolved({ requestId, approvato: false, ...(perche ? { motivo: perche } : {}) }));
  }

  /** Il messaggio è salvato (lo guarda chi chiama): la carta resta com'è, nessun evento. Se il registro non la prende, aspetta come prima. */
  function sciogliIlPermesso(voce) {
    if (!ilPermessoSiRimanda(voce)) return false;
    decadonoSeCambia(voce); // le carte di prima, coi permessi di prima
    const { registro, aperte } = statoDi(voce);
    const { requestId, azione, azioneTardiva, resolve, fermaOsservatore, foto } = voce.approvazionePendente;
    // F2c: un sottofondo vivo scrive senza dirlo, la nota esce subito. Si segna la carta, non il mondo: un sì già dato a un'altra resta buono.
    const mondo = unSottofondoLavora(voce, d.sessioni) ? MONDO_GIA_CAMBIATO : voce.approvazionePendente.mondo;
    if (registro.rimanda({ requestId, azione: azioneTardiva, mondo, toolCallId: azione.toolCallId, giro: voce.idDelGiro }).esito !== 'aperta') return false;
    voce.permessiTardivi.foto = fotografia(d, voce);
    fermaOsservatore?.();
    voce.approvazionePendente = null;
    aperte.set(requestId, { azione, mondo, nota: null });
    while (aperte.size > MASSIMO_PERMESSI_RIMANDATI) eScaduta(voce, chiudiUna(voce, aperte.keys().next().value));
    annotaIlLavoro(broadcast, voce); // un processo in sfondo, o una figlia, può aver lavorato mentre la carta fermava ancora il giro
    resolve({ approvato: false, automatico: true, rimandata: true, requestId });
    const perche = foto && cheCosaCambia(foto, voce.permessiTardivi.foto); // qualcosa è cambiato mentre la carta era già a schermo: non vale più
    if (perche) decadonoIPermessi(voce, perche);
    return true;
  }

  function chiudiUna(voce, requestId) {
    const carta = voce.permessiTardivi.registro.rispondi(requestId, false);
    chiudiAVista(voce, requestId);
    return carta;
  }

  function togliGliAvvisi(voce, ids) {
    const resta = voce.codaMessaggi.filter((item) => item?.origine !== ORIGINE_PERMESSO_TARDIVO || !ids.includes(item.id));
    if (resta.length === voce.codaMessaggi.length) return;
    voce.codaMessaggi = resta;
    d.annunciaCoda(voce);
  }

  /** Stop, chat chiusa (`stop`) o cambio di `cartella`, `modalita`, `permessi`: carte aperte e sì non usati decadono, con l'avviso ancora in coda.
   *  Solo un cambio dà l'avviso di scadenza: lo Stop l'ha premuto la persona. */
  function decadonoIPermessi(voce, perche, motivo) {
    if (!voce.permessiTardivi) return;
    const chiuse = voce.permessiTardivi.registro.decadi(perche);
    for (const requestId of aperteDi(voce)) chiudiAVista(voce, requestId, motivo);
    togliGliAvvisi(voce, chiuse.map((c) => c.requestId));
    if (perche === 'stop') voce.permessiTardivi.scadute.clear(); // nemmeno un avviso di prima dello Stop entra nel giro nuovo
    else for (const carta of chiuse) eScaduta(voce, carta);
  }

  /** Il sì di un giro finito non vale più: con lui se ne va dalla coda l'avviso «approvato», che non sarebbe più vero. */
  function bruciaISi(voce, giro) {
    const bruciati = voce.permessiTardivi?.registro.fineGiro(giro) ?? [];
    if (bruciati.length) togliGliAvvisi(voce, bruciati.map((c) => c.requestId));
  }

  /** Il giro è finito: il suo sì non usato decade; la carta senza risposta resta aperta, tranne dove nessuno riprenderebbe. */
  function permessiAFineGiro(voce, nessunoRiprende, terminale) {
    if (!voce.permessiTardivi) return;
    if (nessunoRiprende) return decadonoIPermessi(voce, 'stop');
    if (terminale === 'RunFinished') passaISiMaiLetti(voce);
    bruciaISi(voce, voce.idDelGiro);
  }

  /** Ogni giro ha un id suo. Quello che un sì ha appena fatto partire adotta l'id riservato per lui. */
  function nasceIlGiro(voce) {
    bruciaISi(voce, voce.idDelGiro); // un giro finito senza dirlo non lascia sì
    voce.idDelGiro = voce.idGiroRiservato ?? `${voce.versioneGiro}:${randomUUID()}`;
    voce.idGiroRiservato = null;
    for (const item of voce.codaMessaggi ?? []) if (item?.negato === true) item.giroVivo = voce.idDelGiro; // un no si legge anche con la coda in pausa: non approva nulla
  }

  /** Il giro non è partito: il sì decade e la carta si chiude a vista. Se serve ancora, il modello la richiederà. */
  function ilGiroNonParte(voce) {
    const ids = [voce.idGiroRiservato, voce.idDelGiro].filter(Boolean).flatMap((giro) => voce.permessiTardivi.registro.fineGiro(giro)).map((c) => c.requestId);
    voce.idGiroRiservato = null;
    for (const requestId of ids) chiudiAVista(voce, requestId);
    togliGliAvvisi(voce, ids);
  }

  /**
   * La risposta a una carta rimandata, o `null` se `requestId` non è una di queste. Un sì vale solo da una persona riconosciuta dal server
   * (`confermatoDa`, che la rotta scrive e il corpo della richiesta non può dare) e solo per una volta: altrimenti si rifiuta e la carta resta
   * aperta. La CLI, nello stesso processo, dice `{ tipo: 'terminale' }` quando ha risposto la persona; senza, il suo sì tardivo si rifiuta.
   * Se TALOS ha lavorato dopo la carta, il sì vale solo da chi ha visto la nota (`altroLavoroVisto`), e solo se la nota è scritta. Un no passa
   * sempre, e chiude solo questa carta: un ambito più largo non cambia niente altro.
   */
  function rispondiAlPermessoTardivo(voce, requestId, approvato, { ambito, rispostoDa, motivo, automazioneModificata, obiettivoModificato, domandaModificata, confermatoDa, altroLavoroVisto }) {
    decadonoSeCambia(voce);
    const carta = voce.permessiTardivi?.aperte.get(requestId);
    if (!carta) return null;
    const { azione } = carta;
    const si = approvato === true;
    const chi = confermatoDaValido(confermatoDa);
    const daPersona = chi !== null && !MOTIVI_DEL_SI_SENZA_PERSONA.includes(motivo);
    const divieto = rifiutoDelSiDaUnDispositivo(azione, si, confermatoDa)
      || (si && azione.soloSuQuestoPC === true && typeof d.rifiutoDelSiFn === 'function' && d.rifiutoDelSiFn(azione, confermatoDa));
    if (divieto) return divieto;
    if (si && ((ambito !== undefined && ambito !== 'volta') || !daPersona || [automazioneModificata, obiettivoModificato, domandaModificata].some((v) => v !== undefined))) {
      return rifiuto('APPROVAL_ANSWER_FORBIDDEN', 'permission-answer-only-in-window', 'Answer this request once in the desktop window.');
    }
    const { registro, aperte, mondo } = voce.permessiTardivi;
    const fermo = voce.conclusa !== false || voce.interrotta === true || d.inFinestraDiChiusura(voce);
    const giro = fermo ? voce.idGiroRiservato ?? `${(voce.versioneGiro ?? 0) + 1}:${randomUUID()}` : voce.idDelGiro;
    const visto = altroLavoroVisto === true && carta.nota === 'salvata'; // una nota non scritta nessuno può averla vista
    const esito = registro.rispondi(requestId, si, { giro, mondo, daPersona, ambito, altroLavoroVisto: visto });
    if (esito.motivo === 'mondo-cambiato') {
      annota(broadcast, voce, requestId, carta); // se il disco non l'aveva presa
      return rifiuto('APPROVAL_WORLD_CHANGED', 'permission-world-changed', 'TALOS kept working after this request: files may have changed.');
    }
    if (esito.esito === 'rifiutata') return rifiuto('APPROVAL_NOT_PENDING', 'permission-request-expired', 'This permission request is no longer pending');
    if (si && fermo) voce.idGiroRiservato = giro;
    aperte.delete(requestId);
    if (si && azione.tipo === 'app_settings') {
      const conferme = (voce.permessiTardivi.conferme ??= new Map()).set(requestId, chi);
      if (conferme.size > MASSIMO_PERMESSI_RIMANDATI) conferme.delete(conferme.keys().next().value); // sì mai usati
    }
    broadcast(voce, approvalResolved({ requestId, approvato: si, tardiva: true, ...(rispostoDa !== voce.sessionId ? { rispostoDa } : {}) }));
    const dispositivo = chi?.tipo === 'dispositivo' ? chi.dispositivoId ?? '' : null;
    d.mettiInCoda(voce, { id: requestId, requestId, origine: ORIGINE_PERMESSO_TARDIVO, testo: si ? esito.avviso : avvisoDelNoTardivo(esito.strumento, esito.toolCallId), ...(si ? {} : { negato: true }), ...(dispositivo ? { dispositivo } : {}) },
      dispositivo, { parte: si, seNonParte: () => ilGiroNonParte(voce) }); // un no non fa partire un giro: lo legge il prossimo
    return { ok: true };
  }

  /** La storia è tornata a prima: la carta che non c'è più si chiude. */
  function chiudiIPermessiSpariti(voce) {
    const ancora = new Set((voce.eventi ?? []).filter((e) => e?.type === 'ApprovalRequested').map((e) => e.requestId));
    for (const requestId of aperteDi(voce)) if (!ancora.has(requestId)) chiudiUna(voce, requestId);
    for (const requestId of voce.permessiTardivi?.scadute.keys() ?? []) if (!ancora.has(requestId)) voce.permessiTardivi.scadute.delete(requestId);
  }

  /** Dopo un riavvio il registro è vuoto: le carte che un messaggio consegnato segna come rimandate si chiudono a vista. */
  function chiudiIPermessiDopoIlRiavvio(voce, eventi) {
    const segnate = segnateDaUnMessaggio(eventi);
    const chiuse = new Set(eventi.filter((e) => e?.type === 'ApprovalResolved').map((e) => e.requestId));
    /* Una carta rimandabile che nessun messaggio segna (il PC si è spento prima della consegna) resterebbe aperta per sempre. */
    const orfana = (e) => e?.type === 'ApprovalRequested' && !chiuse.has(e.requestId) && (segnate.has(e.requestId) || e.rimandabile === true);
    for (const requestId of new Set(eventi.filter(orfana).map((e) => e.requestId))) chiudiAVista(voce, requestId, undefined, eventi);
  }

  /** Sale quando PARTE un'azione per cui `cambiaIlMondo` dice sì, dopo `consuma`. Una figlia lavora nel mondo di chi l'ha avviata: sale anche lì. */
  function mondoCambia(voce) {
    for (const v of chiVedeIlLavoro(voce, d.sessioni)) {
      statoDi(v).mondo += 1;
      annotaIlLavoro(broadcast, v);
    }
  }

  /** Ciò che cambia il mondo senza passare dal cancello del nucleo: il comando `!` della persona, l'annullo e il ripristino dei file, e
   *  (F2c) le azioni del pannello Git, col loro nome: quelle in `GIT_CHE_NON_CAMBIA_IL_MONDO` non contano. */
  function mondoCambiaDaFuori(voce, azioneGit = null) {
    if (d.permessoTardivoAcceso === true && voce && !GIT_CHE_NON_CAMBIA_IL_MONDO.has(azioneGit)) mondoCambia(voce);
  }

  /** Ciò che il nucleo riceve col giro. Legato a QUEL giro: uno vecchio ancora in piedi non consuma il sì di quello nuovo, e non lo chiude
   *  (il registro chiude il sì chiesto dal giro sbagliato). `acceso`: spento, il nucleo non chiama le altre due.
   *  Il sì a `app_settings` porta chi l'ha dato alla chiamata rifatta, dove lo legge la ricevuta: `toolCallId` è quello nuovo. */
  function permessiDelGiro(voce) {
    const giro = voce.idDelGiro;
    const consuma = (azione, { toolCallId } = {}) => {
      if (giro !== voce.idDelGiro) return { consentito: false, motivo: 'fine-giro' };
      decadonoSeCambia(voce); // anche i consensi che scrive il nucleo da sé (rete, root)
      const { registro, mondo, conferme, scadute } = statoDi(voce);
      if (scadute.size) for (const requestId of registro.chiusePer(azione)) scadute.delete(requestId); // la sta già rifacendo: niente «rifalla»
      const esito = registro.consuma(azione, { giro, mondo, toolCallId });
      const chi = esito.consentito === true ? conferme?.get(esito.requestId) : null;
      conferme?.delete(esito.requestId);
      if (chi && toolCallId) (voce.confermeImpostazioni ??= new Map()).set(toolCallId, chi);
      return esito;
    };
    return { acceso: d.permessoTardivoAcceso === true, consuma, mondoCambia: () => { decadonoSeCambia(voce); mondoCambia(voce); statoDi(voce).registro.partita(); } };
  }

  const permessiAperti = (voce) => aperteDi(voce).map((requestId) => ({ requestId, tipo: 'permesso' }));
  return { fotoDeiPermessi: (voce) => fotografia(d, voce), ilPermessoSiRimanda, sciogliIlPermesso, decadonoIPermessi, decadonoSeCambia, avvisiDiScadenza, mondoCambiaDaFuori, permessiAFineGiro, nasceIlGiro, rispondiAlPermessoTardivo, chiudiIPermessiSpariti, chiudiIPermessiDopoIlRiavvio, mondoCambia, permessiDelGiro, permessiAperti };
}
