/*
 * CU-V1b, voce 2 (owner 19/12): il «fatto» deciso in locale, senza una seconda chiamata al modello solo per dirlo.
 * Il banco CU-V0 misurava +1 primo token (circa 1200 ms) su ogni compito con azioni: il modello agiva, poi tornava solo per «done».
 * Freefall chiude in locale quando il gesto chiesto è fatto (`C:/T/concorrenti-freefall/freefall-mac/BENCHMARKS.md:59-75`).
 *
 * ⛔ MAI «fatto» senza una verifica positiva (lezione del telefono del 19/12: «Bluetooth attivato» detto quando era falso). Tutte insieme:
 *  - la persona ha chiesto UN solo gesto su un elemento col suo nome («attiva A capo automatico», «click the Search button»), letto da
 *    `gestoUnico` fra gli estrattori dei nomi del ciclo (`leggiRichiesta`), mai dal compito scritto dal modello;
 *  - nessuna correzione della persona nel compito (CU-STEER-02): dopo una correzione il «fatto» lo dice sempre il modello;
 *  - il lotto era quell'unico gesto, sull'elemento con quel nome, riuscito e senza esito incerto; niente pagamento né invio;
 *  - la lettura indipendente dell'ospite (`confermaObiettivo`, la richiesta verificabile) dice FALSO prima del clic (`letturaPrima`) e VERO
 *    due volte di fila dopo, la seconda su una lettura nuova ad almeno ATTESA_STABILE_MS dalla prima (CU-GOAL-03). Il successo
 *    dell'aiutante da solo non prova niente (CU-GOAL-02);
 *  - CU-V1e (rilettura avversaria): Bluetooth, Wi-Fi e modalità aereo si mostrano accesi e tornano spenti dopo 0,5-2 s. Per questo il
 *    fatto locale vale solo se lo stato è davvero CAMBIATO (falso prima, vero dopo): già giusto, illeggibile prima o mai cambiato, decide
 *    il modello; e la seconda lettura aspetta almeno 1000 ms.
 * Ogni altro caso (una lettura negativa, assente o scaduta, uno stop, uno schermo cambiato in mezzo) torna al modello, come prima.
 */
const CLIC = new Set(['clic', 'click', 'premi', 'press']);
// CU-V1e: l'unico punto della distanza fra le due letture dopo il clic. Non è ATTESE_VERIFICA_MS di attrezzo.mjs (250 e 600 ms, le attese
// dell'ospite prima di rileggere l'elemento toccato): quella dice se il clic ha preso, questa se lo stato nuovo resta.
export const ATTESA_STABILE_MS = 1000;
// più di un gesto, o una condizione: al modello
// i limiti delle parole sono Unicode (CU-V1e): `\b` di JavaScript non vede le lettere accentate, e «finché» passava
const LEGAMI = /(?:[,;:]|(?<![\p{L}\p{N}_])(?:then|and|after|before|if|unless|until|poi|e|ed|quindi|dopo|prima|infine|se|finché|perché|però|non|not|don'?t|never|mai)(?![\p{L}\p{N}_]))/iu;
const VERBO = '(?:fai\\s+clic|clicca|premi|click|press|tap|attiva|disattiva|abilita|disabilita|spunta|enable|disable|check|uncheck|turn\\s+on|turn\\s+off)';
const GESTO = new RegExp(`^(?:(?:nel|nella|nello|in|on)\\s+[\\p{L}\\p{N} ]{1,40}?\\s+)?${VERBO}\\s+(?:on\\s+)?`
  + '(?:su(?:l|lla|llo)?\\s+|the\\s+|il\\s+|la\\s+|lo\\s+)?(?:pulsante|tasto|bottone|casella|opzione)?\\s*'
  + '["«]?([\\p{L}\\p{N}][\\p{L}\\p{N} \'-]{0,60}?)["»]?(?:\\s+(?:button|checkbox|option))?\\s*[.!]?$', 'iu');
const piano = (t) => String(t ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

/** Il gesto unico chiesto dalla persona («fai clic sul pulsante Search», «attiva A capo automatico»), o null se non è certo. */
export function gestoUnico(testo) {
  const t = String(testo ?? '').normalize('NFKC').trim();
  if (!t || t.length > 120) return null;
  const m = GESTO.exec(t);
  if (!m) return null;
  // i legami si cercano dopo il verbo: «Nel Blocco note» non è un secondo gesto
  if (LEGAMI.test(t.slice(t.search(new RegExp(VERBO, 'iu'))))) return null;
  return { tipo: 'gesto', nome: piano(m[1]) };
}

const candidato = (gesto, azioni, porte) => Boolean(gesto) && !porte?.correzione?.() && typeof porte?.confermaObiettivo === 'function'
  && Array.isArray(azioni) && azioni.length === 1 && CLIC.has(String(azioni[0]?.tipo ?? ''));

/**
 * CU-V1e: la lettura indipendente PRIMA del clic, solo per un lotto che potrebbe chiudersi in locale (altrimenti nessuna lettura in più).
 * Torna false solo se l'ospite ha letto davvero che l'obiettivo NON è ancora raggiunto; null in ogni altro caso (già vero, illeggibile, stop).
 */
export async function letturaPrima({ gesto, azioni, porte, conTetto, vivo }) {
  if (!candidato(gesto, azioni, porte) || !vivo()) return null;
  const c = await conTetto((segnale) => porte.confermaObiettivo(segnale, {}));
  return c && !c.scaduto && !c.errore && c.v === false && vivo() ? false : null;
}

/**
 * true se il compito si chiude in locale, false se si richiama il modello. `ultima` è l'ultima azione riuscita del lotto
 * ({ azione, bersaglio, e }); `sicuro` è falso con pagamento, invio o esito incerto; `vivo()` è falso dopo uno stop o una revisione;
 * `prima` è il risultato di `letturaPrima`; `traccia()` dice il fatto locale negli eventi del passo (fase 'locale').
 */
export async function fattoInLocale({ gesto, azioni, ultima, sicuro, prima, porte, conTetto, attesa, vivo, traccia }) {
  if (sicuro !== true || prima !== false || !ultima || !candidato(gesto, azioni, porte) || azioni[0] !== ultima.azione) return false;
  if (ultima.e?.incerta === true || piano(ultima.bersaglio?.nome) !== gesto.nome) return false;
  for (let k = 0; k < 2; k += 1) {
    if (k > 0) await attesa(ATTESA_STABILE_MS);
    if (!vivo()) return false;
    const c = await conTetto((segnale) => porte.confermaObiettivo(segnale, {}));
    if (!c || c.scaduto || c.errore || c.v !== true || !vivo()) return false;
  }
  traccia?.();
  return true;
}
