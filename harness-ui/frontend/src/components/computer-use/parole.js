/*
 * FE-016: dal codice alla frase, in un posto solo (`computer-use/in-corso/FRASI-COMPUTER-USE-PC-2026-11-01.md`, revisione del Frontend §5 e tabella del bozzetto
 * `bozzetto-computer-use-posso`). Il nucleo manda solo codici (`ciclo.mjs`, EVENTI): qui diventano parole, mai il contrario, e `fine.nota` del modello non si legge.
 * ⛔ Un codice che non si conosce non arriva a schermo: esce la frase generica. Gli stop sono al passato; «mi fermo» solo dove dice cosa sta per succedere.
 */
import { t, tn } from '../lingua.js';

const FINE = Object.freeze({
  'pulsante-ferma': 'computer.end.stoppedByYou', scorciatoia: 'computer.end.shortcut', 'errori-di-fila': 'computer.end.errors',
  'freno-non-armato': 'computer.end.noStop', 'esc-assente': 'computer.end.noEsc', 'sensore-assente': 'computer.end.noSensor',
  'modello-non-vede': 'computer.end.modelBlind', occupato: 'computer.end.busy', sospetto: 'computer.end.suspicious', 'schermo-protetto': 'computer.end.protectedScreen',
  'finestra-protetta': 'computer.end.protectedWindow', 'pagamento-non-completato': 'computer.end.paymentNotDone', 'codice-sicurezza': 'computer.end.securityCode',
  impossibile: 'computer.end.impossible', 'senza-esito': 'computer.end.noOutcome', 'errore-interno': 'computer.end.internal', 'freno-perso': 'computer.end.brakeLost',
  // revisione O, nota 7 (04/11/2026): i due motivi nuovi del passo 5 hanno la loro frase, non quella generica
  'permesso-ridotto': 'computer.end.permissionLowered', 'domanda-non-mostrata': 'computer.end.questionNotShown',
  // 0.2.1-CU, giro 2 (09/11/2026): il terzo elemento cercato e non trovato nel compito chiude con la sua frase, non con quella generica
  'elemento-non-trovato': 'computer.end.notFound',
  // 0.2.2-CU, giro 3 (10/11/2026): la stessa cosa provata tre volte senza risposta chiude con la sua frase
  'elemento-non-risponde': 'computer.end.notResponding',
  // 0.2.3, cura «finestra bloccata»: la finestra del compito chiusa, ridotta o coperta e nessuna carta possibile (Accesso pieno)
  'finestra-cambiata': 'computer.end.windowChanged',
  // giudice v2863 (a): la finestra del compito chiusa, e TALOS non passa mai a una finestra che c'era già
  'finestra-chiusa': 'computer.end.windowClosed',
  // giro 3b (giudice v2877): in Accesso pieno si è aperta una finestra nuova dopo l'ultima azione; TALOS si è fermato prima di agire
  'finestra-nuova': 'computer.end.windowNew',
});
const AIUTANTE = Object.freeze({ binario: 'computer.end.helperMissing', 'non-windows': 'computer.end.helperNotWindows', 'senza-schermo': 'computer.end.helperNoScreen', spento: 'computer.end.helperOff',
  // giudice v1794 (13/11): il cursore di TALOS non si vede più e l'aiutante non è ripartito col suo (`ciclo.mjs`, assenza `cursore`)
  cursore: 'computer.end.helperCursorLost' });
const VOCE_DELLA_PROTEZIONE = Object.freeze({ pagamento: 'pay', invio: 'send', cancellazione: 'delete' });
const CAUSE = Object.freeze({ 'non-chiesto': 'notAsked', sospetto: 'suspicious', politica: 'policy' });
const NOMI_PROTEZIONE = Object.freeze({ pagamento: 'payment', invio: 'send', cancellazione: 'delete', credenziale: 'password', consenso: 'consent', termini: 'terms', cookie: 'cookies' });

/* `attesaMs` è quanto si è aspettato davvero: `msAttesa` dell'esito è la somma di tutte le attese del compito, e qui direbbe il falso */
function testoDurata(ms) {
  const secondi = Math.round(ms / 1000);
  if (secondi < 60) return tn('computer.time.secondsOne', 'computer.time.secondsMany', secondi);
  const minuti = Math.round(secondi / 60);
  return tn('computer.time.minuteOne', 'computer.time.minutesMany', minuti);
}
const durataVera = (ms) => Number.isFinite(ms) && ms >= 0;

function fraseDellaProtezione(motivo, causa) {
  const voce = VOCE_DELLA_PROTEZIONE[motivo.slice('protezione:'.length)];
  return voce && CAUSE[causa] ? t(`computer.guard.${voce}.${CAUSE[causa]}`) : null;
}

/**
 * La frase di chiusura di un compito.
 * @param {{ motivo?: string, causa?: string, assenza?: string|null, n?: number, millisecondi?: number, attesaMs?: number|null, allaCassa?: boolean, dispositivo?: 'mouse'|'tastiera'|null, via?: 'chrome' }} d
 *   `causa` è solo per pagare, inviare e cancellare; `assenza` dice perché manca il pezzo che usa il computer: i due non si confondono.
 */
export function fraseDiFine(d = {}) {
  if (d.paymentStatus === 'uncertain') return t('computer.checkout.uncertain');
  const { outcome, esito, motivo, verificato } = d;
  if (outcome === 'paused') return t('computer.pause.takeover');
  if (motivo === 'acquisto-bloccato') return t('computer.checkout.overCap');
  if (motivo === 'consegna-incerta') return t('computer.end.pending');
  if (d.stopAcknowledged === false) return t('computer.end.stopPending');
  const motivoFine = ['completato', 'incompleto', 'non-verificato'].includes(motivo);
  if (outcome === 'cancelled' || outcome === 'blocked' || outcome === 'incomplete') {
    const stato = t(`computer.end.${outcome}`);
    const ragione = motivo && !motivoFine ? ' ' + fraseDelMotivo(d) : '';
    return stato + ragione + (d.inCorsoAlFermo ? ' ' + t('computer.end.lastActionMaybe') : '');
  }
  if (motivoFine || outcome === 'completed-verified' || outcome === 'unverified' || esito === 'riuscito') {
    if (verificato === false || motivo === 'incompleto' || esito === 'non-riuscito' && motivo === 'completato') return t('computer.end.incomplete');
    return verificato === true && (outcome === 'completed-verified' || !outcome && esito === 'riuscito')
      ? t('computer.end.done') : t('computer.end.unverified');
  }
  return fraseDelMotivo(d);
}

function fraseDelMotivo({ motivo, causa = null, assenza = null, n, millisecondi, attesaMs = null, allaCassa = false, dispositivo, via, app = null }) {
  const generica = () => t('computer.end.generic');
  if (typeof motivo !== 'string' || motivo === '') return generica();
  // giudice v3175: Windows non porta davanti la finestra del compito; `app` è il nome che dà l'ospite (`attrezzo.mjs`, NOMI_ESATTI)
  if (motivo === 'primo-piano-negato') return typeof app === 'string' && app ? t('computer.end.foregroundDenied', { app }) : t('computer.end.foregroundDeniedPlain');
  if (motivo.startsWith('protezione:')) return fraseDellaProtezione(motivo, causa) ?? generica();
  if (motivo === 'mano-della-persona') return t(dispositivo === 'tastiera' ? 'computer.end.handKeyboard' : dispositivo === 'mouse' ? 'computer.end.handMouse' : 'computer.end.hand');
  if (motivo === 'pulsante-ferma' && via === 'chrome') return t('computer.end.stoppedInChrome');
  if (motivo === 'tetto-passi') return Number.isFinite(n) ? tn('computer.end.stepsLimitOne', 'computer.end.stepsLimitMany', n) : generica();
  if (motivo === 'tetto-tempo') return durataVera(millisecondi) ? t('computer.end.timeLimit', { min: Math.round(millisecondi / 60000) }) : t('computer.end.timeLimitPlain');
  if (motivo === 'attesa-scaduta') {
    if (!durataVera(attesaMs)) return t(allaCassa ? 'computer.end.waitedAtCheckoutPlain' : 'computer.end.waitedPlain');
    return t(allaCassa ? 'computer.end.waitedAtCheckout' : 'computer.end.waited', { durata: testoDurata(attesaMs) });
  }
  if (motivo === 'aiutante-assente') return t(AIUTANTE[assenza] ?? 'computer.end.helperUnknown'); // senza il dato nessun rimedio: «reinstalla» sarebbe un consiglio inventato
  return Object.hasOwn(FINE, motivo) ? t(FINE[motivo]) : generica();
}

/** La frase di una pausa, per la pillola. `persona`, a inizio presa, è la promessa di non guardare lo schermo (FORMA-T1-T6, condizione 3 del Frontend). */
export function frasePausa({ motivo, fase } = {}) {
  const m = String(motivo ?? '');
  if (['window','noEffect','limit','origin'].includes(m)) return t('computer.recover.' + m, { app: t('computer.recover.fallback') });
  if (m === 'mano-della-persona') return t('computer.pause.takeover');
  if (m === 'persona') return fase === 'inizio' ? t('computer.pause.notLooking') : '';
  if (m === 'bloccato') return t('computer.pause.locked');
  if (m === 'uac') return t('computer.pause.uac');
  if (m.startsWith('chiedi_persona') || m.startsWith('permesso:') || m === 'anti-robot') return t('computer.pause.askedYou');
  return t('computer.pause.generic');
}

/** Chi ha deciso (`esito.decisioni[].fonte`). Una fonte che non si conosce resta muta: una parola inventata qui sarebbe una bugia su chi ha scelto. */
export function paroleDellaFonte({ fonte, citazione } = {}, { nomePermesso = '' } = {}) {
  if (fonte === 'frase') return citazione ? t('computer.source.sentence', { citazione }) : '';
  if (fonte === 'tocco-posso') return t('computer.source.touch');
  if (fonte === 'si-carta') return t('computer.source.card');
  if (fonte === 'serie') return t('computer.source.default');
  if (fonte === 'ricordato') return t('computer.source.remembered');
  if (fonte === 'sempre') return t('computer.source.always');
  if (fonte === 'permesso') return nomePermesso ? t('computer.source.permission', { nome: nomePermesso }) : '';
  return '';
}

export function nomeProtezione(protezione) {
  return t(`computer.protection.${NOMI_PROTEZIONE[protezione] ?? 'other'}`);
}

/** La frase di un passo che non è andato per una ragione da dire (`talos.computer-use-passo`, fase 'esito'). Il resto degli esiti resta della pillola com'è. */
export function fraseDelPasso({ esito, motivo } = {}) {
  return esito === 'non-eseguita' && motivo === 'coperto-da-talos' ? t('computer.step.coveredByTalos') : '';
}
