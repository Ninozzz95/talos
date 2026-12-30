/**
 * Scorciatoie locali (CU-V1c, voce 3): poche richieste senza nessun dubbio («scorri giù», «vai in cima», «apri la barra di ricerca»,
 * in italiano e in inglese) diventano la stessa risposta che darebbe il modello, senza chiamarlo.
 *
 * ⛔ Sicurezza pari alla velocità:
 *   - la scorciatoia produce solo il testo JSON della risposta e lo passa da `dalModello` di attrezzo.mjs: vocabolario, azioni scartate,
 *     carta, permessi, guardia e rilettura dello schermo del ciclo restano quelli di sempre;
 *   - vale solo alla PRIMA domanda del compito, comunque vada (CU-V1e: anche se quella è andata al modello), con nessuna azione già nella
 *     storia, su una finestra del compito già scelta e letta (nessun cambio di finestra in sospeso), senza correzioni
 *     né parole della persona arrivate durante il compito; ogni altra cosa va al modello;
 *   - la frase deve combaciare per intero con una voce della tabella: «trova Jev», «scorri giù e poi clicca», «non scorrere» vanno al
 *     modello. «Trova <testo>» va al modello come in Freefall (`src/freefall/instant.py:77-81`): il campo della barra in cui scrivere
 *     si conosce solo dopo che la barra è aperta, e indovinarlo sarebbe un dubbio;
 *   - il «fatto» arriva dopo l'azione nello stesso lotto: se la carta la rifiuta o l'azione fallisce, il ciclo chiude il lotto prima
 *     del «fatto» (`segnaResto` in ciclo.mjs) e il passo dopo va al modello; l'esito resta «non verificato» come per la via del modello;
 *   - CU-V1d (SL-04): ctrl+f sposta il fuoco nella barra, il ciclo chiude il lotto (`e.cambiato`) e lascia il «fatto» non eseguito. Solo
 *     per la barra di ricerca, la seconda domanda riceve in locale il solo «fatto» se la storia dice che il tasto è partito (confermato o
 *     non verificabile) e che solo il «fatto» è rimasto indietro, sulla stessa app, senza Stop, correzioni né parole nuove. Il «fatto»
 *     passa poi dal ciclo come quello del modello, sullo schermo appena riletto: nessun controllo saltato.
 * Freefall: «Local shortcuts» (BENCHMARKS.md), `src/freefall/instant.py` (`_SCROLL`, `_SHORTCUT_PHRASES`).
 */

const GIU = ['scorri giu', 'scorri in basso', 'scorri verso il basso', 'scendi', 'scroll down'];
const SU = ['scorri su', 'scorri in alto', 'scorri verso l alto', 'scroll up'];
const CIMA = ['vai in cima', 'torna in cima', 'scorri in cima', 'vai all inizio', 'go to the top', 'scroll to the top', 'scroll to top'];
const FONDO = ['vai in fondo', 'scorri in fondo', 'vai alla fine', 'go to the bottom', 'scroll to the bottom', 'scroll to bottom'];
const BARRA = ['trova', 'cerca nella pagina', 'apri la barra di ricerca', 'apri la ricerca', 'apri trova', 'find', 'open the find bar', 'open find'];

const TABELLA = new Map([
  ...GIU.map((f) => [f, { actions: [{ type: 'scroll', direction: 'down' }], note: 'scrolled down' }]),
  ...SU.map((f) => [f, { actions: [{ type: 'scroll', direction: 'up' }], note: 'scrolled up' }]),
  ...CIMA.map((f) => [f, { actions: [{ type: 'keys', keys: 'ctrl+home' }], note: 'went to the top' }]),
  ...FONDO.map((f) => [f, { actions: [{ type: 'keys', keys: 'ctrl+end' }], note: 'went to the bottom' }]),
  ...BARRA.map((f) => [f, { actions: [{ type: 'keys', keys: 'ctrl+f' }], note: 'find bar opened', chiudeDopo: true }]),
]);

/** La frase ripulita: minuscole, senza accenti né punteggiatura finale, apostrofi come spazi, cortesie in testa e in coda tolte. */
export function ripulisci(testo) {
  return String(testo ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’'`]/gu, ' ')
    .replace(/[.!]+$/u, '').replace(/\s+/gu, ' ').trim()
    .replace(/^(?:per favore|perfavore|please|puoi|can you|could you)\s+/u, '').replace(/\s+(?:per favore|please)$/u, '').trim();
}

/**
 * La risposta locale per la frase della persona, o null. `app`: il nome dell'app della finestra già scelta (il processo, «notepad»);
 * `programmi`: la tabella dei nomi detti dei programmi (PROGRAMMI di attrezzo.mjs). Un «Nel <app>» in testa vale solo se nomina per intero
 * quell'app. CU-V1e: mai il titolo della finestra, che la pagina o il documento scelgono da sé.
 */
export function scorciatoia(testo, { app = '', programmi = [] } = {}) {
  const f = ripulisci(testo);
  const voce = TABELLA.get(f) ?? conLaFinestra(f, ripulisci(app), programmi);
  return voce ? { actions: voce.actions.map((a) => ({ ...a })), done: { success: true, note: voce.note }, ...(voce.chiudeDopo ? { chiudeDopo: true } : {}) } : null;
}
/** Il nome detto è per intero il nome dell'app scelta: uguale al processo, o un nome detto di quel programma, senza maiuscole né minuscole. */
function nominaLApp(nome, app, programmi) {
  if (!app || !nome) return false;
  if (nome === app) return true;
  return programmi.some(([re, processo]) => {
    if (processo !== app) return false;
    const intero = new RegExp(`^(?:${re.source})$`, re.flags.replace(/[gyi]/gu, '') + 'i');
    return intero.test(nome);
  });
}
/** «Nel Blocco note, scorri giù»: il nome dopo «nel» è per intero il nome dell'app scelta, il resto nella tabella. */
function conLaFinestra(f, app, programmi) {
  const p = /^(?:nel|nella|nello|in the|in|on the|on)\s+(.+)$/u.exec(f);
  if (!p) return null;
  const parole = p[1].split(' ');
  for (let k = 1; k < parole.length; k += 1) {
    const nome = parole.slice(0, k).join(' ').replace(/,$/u, '');
    const voce = TABELLA.get(parole.slice(k).join(' '));
    if (voce && nominaLApp(nome, app, programmi)) return voce;
  }
  return null;
}

/**
 * L'involucro del porto `chiedi` di attrezzo.mjs. `stato()` dà ciò che serve a decidere: { testo, finestra, programmi, correzione, parole, fermo };
 * `segna()` lega la risposta alla revisione corrente come fa `chiedi`; `dalModello(testo, s)` è la via della risposta del modello.
 */
/** La storia dopo il lotto della barra: il tasto partito (confermato o non verificabile) e solo il «fatto» rimasto indietro, nello stesso passo. */
export function soloFattoIndietro(storia) {
  const [a, b] = (Array.isArray(storia) ? storia : []).slice(-2);
  const t = /^passo (\d+): tasti → (?:confermata|non-verificabile)(?: \([^()]*\))?$/u.exec(String(a ?? ''));
  return Boolean(t) && b === `passo ${t[1]}: fine → non-eseguita`;
}

const UN_AZIONE = /^passo \d+: .*→/u; // una riga d'azione della storia («passo 1: clic «Search» → confermata»)

export function conScorciatoie(chiedi, { stato, segna, dalModello, traccia = () => {} }) {
  let usata = false; let barra = null; // barra: l'app su cui la scorciatoia della barra di ricerca ha mandato ctrl+f
  return async (arg, segnale) => {
    const s = arg?.osservazione;
    if (barra !== null) { // seconda domanda dopo la barra: il solo «fatto» in locale, una volta, alle condizioni di sopra
      const app = barra; barra = null; const st = s && !segnale?.aborted && !s.cambioFinestra && s.app === app ? stato() : null;
      if (!st?.finestra || st.fermo || st.correzione || st.parole > 0 || !soloFattoIndietro(arg.storia)) return chiedi(arg, segnale);
      segna(); traccia({ tipo: 'fatto' });
      return dalModello(JSON.stringify({ done: { success: true, note: 'find bar opened' } }), s);
    }
    // solo la prima domanda del compito (nella storia c'è al più il sì della carta, già dato): dopo, sempre il modello
    // CU-V1e: la prima domanda consuma la scorciatoia comunque vada; un'azione già nella storia vuol dire che non è più l'inizio
    const prima = !usata; usata = true;
    if (!prima || segnale?.aborted || !s || s.cambioFinestra || !s.app) return chiedi(arg, segnale);
    if ((Array.isArray(arg?.storia) ? arg.storia : []).some((r) => UN_AZIONE.test(String(r)))) return chiedi(arg, segnale);
    const st = stato();
    if (!st?.finestra || st.fermo || st.correzione || st.parole > 0) return chiedi(arg, segnale);
    const r = scorciatoia(st.testo, { app: s.app, programmi: st.programmi ?? [] });
    if (!r) return chiedi(arg, segnale);
    if (r.chiudeDopo) { delete r.chiudeDopo; barra = s.app; }
    segna(); traccia({ tipo: 'scorciatoia' });
    return dalModello(JSON.stringify(r), s);
  };
}
