/**
 * Computer use — il CICLO: guarda, chiede al modello, valuta le protezioni, agisce, racconta (a codici) e sa QUANDO SMETTERE.
 *
 * Modulo PURO del kernel: nessuna dipendenza da Windows, Android, browser o modello; tutto entra da PORTE iniettate, così ogni tetto e
 * ogni ramo si prova senza un PC vero (un tetto che nessuno prova è un commento). Forma presa dal pilota del telefono, che la porta
 * da agosto (`mobile/src/lib/agent/pilotaDelloSchermo.ts`: porte guarda/agisci/chiedi/racconta/adesso, freno precondizione, tetti
 * passi/tempo/fallimenti di fila, ogni uscita passa da una sola strozzatura che la traccia; `trovaElemento.ts`: guardia degli ordinali)
 * e adattata al contratto del PC: `Downloads/TALOS/computer-use/in-corso/CONTRATTI-COMPUTER-USE-V2-2026-11-01.md` §2-§8.
 *
 * Revisione avversaria del Mobile (02/11 notte) curata qui:
 *   - un'azione o una domanda al modello che scade si ANNULLA (AbortSignal); se l'azione non conferma l'annullamento entro poco, il
 *     compito si ferma: mai due mani sullo stesso schermo;
 *   - OGNI porta può lanciare: il corpo intero passa dalla strozzatura, e un'eccezione esce come `non-riuscito`/`errore-interno` con
 *     il suo evento di fine; `emetti` che lancia non rompe il ciclo;
 *   - dopo OGNI attesa della persona si rilegge lo schermo e il bersaglio vivo e si rivalutano le protezioni; un bersaglio cambiato
 *     non riceve l'azione (`elemento-sparito`);
 *   - dentro un lotto, dalla seconda azione in poi lo schermo si rilegge: le protezioni vedono la modale aperta dall'azione prima, e il
 *     freno perso a metà lotto ferma;
 *   - tetto alle azioni per lotto e al tempo prima di ogni azione; due «no» della persona alla stessa azione ⇒ fermato;
 *   - l'esito porta `verificato` (null = non si è potuto verificare) e i campi di Performance (null = non misurato, mai assenti).
 */
import { valutaAzione, intenzioniDallaFrase, tettoDallaFrase, eUnaCassa, totaleFinale, luogoCoperto, dominioCanonico, improntaDeiDialoghi, eScorciatoiaDInvio, nomeConfrontabile } from './protezioni.mjs';
import { dettagliCassa, NOME_PORTAFOGLIO, provaRicevuta } from './riscontro-compito.mjs';
import { rilevaSospetto } from './rilevatore.mjs';
import { DURATA_VOLO_MS } from './volo-del-cursore.mjs';
import { gestoUnico, fattoInLocale, letturaPrima } from './fatto-in-locale.mjs';
import {
  STATO_GUARDIA_VUOTO, cambiaQualcosa, elencoAppGuardia, elencoGuardia, elencoPassaggio, hostDi, passoGuardia, siDellaPersona, sitoDelicato,
} from './guardia.mjs';

// Tetto di spesa (owner 02/11: «carta alla cassa, oppure un tetto»; condizioni di Desktop, Mobile e Frontend, forma T1-T6):
// si paga da soli solo col TOTALE FINALE etichettato a schermo, nella valuta del tetto, sull'origine del piano, senza sospetto, mai per
// un pagamento che si rinnova, e finché la somma pagata nel compito resta sotto il tetto; altrimenti una carta col totale.
const RICORRENTE = /(?:\/\s*(?:mese|anno|mo|month|year|yr)(?![\p{L}])|al mese|all'anno|mensil|annual|abbonament|abbonati|rinnovo|si rinnova|per month|per year|monthly|yearly|subscription|subscribe|free trial|prova gratuita|renews|ricorrente|recurring)/iu;
const testiDi = (s) => [s?.titolo, ...(Array.isArray(s?.elementi) ? s.elementi : []).map((e) => e?.nome)].filter((x) => typeof x === 'string');
// `totaleFinale` sta in protezioni.mjs (guardia variante A: la cassa forte è titolo + totale + Paga), identico a com'era qui
const siRinnova = (s) => testiDi(s).some((t) => RICORRENTE.test(t));
const METODO_SALVATO = /(?:[•*·]\s?){2,}(?:\d{4}|\d{2})(?!\d)/u;
const metodiDi = (s) => (Array.isArray(s?.elementi) ? s.elementi : []).filter((x) => METODO_SALVATO.test(String(x?.nome ?? '')));
// T11: lo stato «scelto» viene dal contratto degli elementi (§4: `stato.selezionato`, `stato.acceso`)
const giaScelto = (e) => e?.stato?.selezionato === true || e?.stato?.acceso === true;
export { NOME_PORTAFOGLIO };
const metodoDi = (s) => {
  const tutti = metodiDi(s);
  // Solo per la carta. Non autorizza a selezionare un metodo salvato.
  for (const e of Array.isArray(s?.elementi) ? s.elementi : []) {
    if (giaScelto(e) && NOME_PORTAFOGLIO.test(e.nome)) tutti.push(e);
  }
  const scelti = tutti.filter(giaScelto);
  const e = scelti.length === 1 ? scelti[0] : tutti.length === 1 ? tutti[0] : null;
  return e ? String(e.nome).slice(0, 40) : null;
};
// il codice di sicurezza della carta (CVV/CVC) è un segreto della persona: lo scrive lei, come la verifica della banca (Mobile, T11)
const CAMPO_CODICE_CARTA = /(?:cvv|cvc|cid|codice di sicurezza|security code|card verification)/iu;
const chiedeIlCodice = (e) => e?.ruolo === 'campo' && (CAMPO_CODICE_CARTA.test(String(e.nome ?? '')) || e?.segnali?.autocomplete === 'cc-csc');
const stessoRef = (a, b) => Boolean(a && b) && (a.ref != null && b.ref != null ? a.ref === b.ref : a.nome === b.nome);
// Il destinatario di un invio si legge dallo schermo (osservazione del Mobile): la conversazione dichiarata o la testata; altrimenti null
const destinatarioDi = (s) => {
  if (typeof s?.conversazione === 'string' && s.conversazione.trim()) return s.conversazione.trim();
  const t = (Array.isArray(s?.elementi) ? s.elementi : []).find((e) => e?.ruolo === 'intestazione' && typeof e.nome === 'string' && e.nome.trim());
  return t ? t.nome.trim() : null;
};
/* Cinque cure (F2 sull'invio): per il sì ricordato il destinatario si legge anche dal campo «A/To» della finestra di scrittura. Con la
   sola testata, «Nuovo messaggio» con l'indirizzo vero nel campo che cambia a ogni clic mandava 6 messaggi a 6 persone con un sì. */
// giro ultimo (K5-06): anche «To recipients» e «A destinatari» (Outlook web), e il destinatario scelto da una casella a tendina
// invii in lotto (B3): «Destinatario» al singolare (prima `destinatar[io]` leggeva «destinatari» e «destinataro»)
// cura del rosso (R2): anche l'etichetta doppia di un client tradotto a metà, «Ccn/Bcc» o «Cc/Ccn» (prima 2 carte per 6 indirizzi)
// secondo giro (revisore B, punto 3): anche «Cc recipients» e «Bcc recipients» (prima solo «To recipients»: un Ccn aggiunto non si leggeva)
const CAMPO_DESTINATARIO = /^(?:(?:a|to|cc|ccn|bcc)\s+)?(?:a|to|per|cc|ccn|bcc|destinatari|destinatario|recipients?)(?:\s*\/\s*(?:cc|ccn|bcc))?\s*:?$/iu;
// invii in lotto (B3): lo stesso indirizzo scritto in altre forme (maiuscole, spazi, «;», «Nome <indirizzo>») è lo stesso destinatario,
// come browser-use che confronta i testi scritti senza maiuscole né spazi (browser_use/agent/views.py:131)
const INDIRIZZO = /[^\s<>;,"']+@[^\s<>;,"']+/gu;
/* Cura del rosso (R2, controllore 11/11 12:42, MEDIA): i destinatari si leggono INTERI. Prima, con almeno un indirizzo nel campo, tutto
   ciò che non aveva la chiocciola si buttava: «marco@…; Capo Ufficio», «marco@… e altri 3», «marco@…, Tutti i dipendenti» valevano come
   «marco@…», e una mail creduta a una persona andava a un gruppo col sì dato per Marco. Ora ogni voce del campo (separata da «;», «,» o
   a capo) conta: l'indirizzo senza maiuscole né punto finale, e il resto (un nome, un gruppo, «e altri 3») come parole. Il nome prima
   di «<indirizzo>» è solo l'etichetta di quell'indirizzo. Così gli stessi nomi in un altro ordine restano lo stesso destinatario. */
/* Secondo giro (revisore C, 5f): le voci di un campo si leggono una per una sul valore INTERO, e «Rossi, Mario <m@…>» o «"Bianchi, Luca"
   <l@…>» sono UNA voce: la virgola dentro il nome di chi ha l'indirizzo non separa due destinatari (prima contavano due). Una parola sola
   seguita da una virgola e da «Nome <indirizzo>» è il cognome scritto per primo. */
const VOCE = /\s*(?:"[^"]*"\s*<[^<>]*>|(?:[^\s;,<>"@]+,\s*)?[^;,<>\n"]*<[^<>]*>|[^;,\n]*)\s*(?:[;,\n]+|$)/uy;
export const vociGrezze = (t) => {
  const testo = String(t ?? ''); const voci = [];
  for (let k = 0; k < testo.length;) {
    VOCE.lastIndex = k;
    const m = VOCE.exec(testo);
    if (!m || m[0].length === 0) break;
    const v = m[0].replace(/[;,\n\s]+$/u, '').trim();
    if (v) voci.push(v);
    k += m[0].length;
  }
  return voci;
};
const vociDelCampo = (t) => vociGrezze(t).flatMap(vociDellaVoce);
function vociDellaVoce(voce) {
  const voci = [];
  for (const pezzo of [String(voce ?? '').toLowerCase()]) {
    const indirizzi = pezzo.match(INDIRIZZO) ?? [];
    for (const x of indirizzi) voci.push(x.replace(/\.+$/u, ''));
    // «Nome <indirizzo>»: il nome è l'etichetta; altrimenti ciò che resta tolti gli indirizzi è un destinatario anche lui
    const resto = (/<[^<>]*@[^<>]*>/u.test(pezzo) ? pezzo.slice(pezzo.lastIndexOf('>') + 1) : indirizzi.reduce((r, x) => r.split(x).join(' '), pezzo))
      .replace(/["'<>]/gu, ' ').replace(/\s+/gu, ' ').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (/[\p{L}\p{N}]/u.test(resto)) voci.push(resto);
  }
  return voci;
};
// R2: «Ccn: capo» spostato in «A: marco; capo» è un altro destinatario: ogni voce porta il tipo del suo campo (a, cc, ccn)
const tipoDelCampo = (nome) => (/(?:ccn|bcc)/iu.test(nome) ? 'ccn' : (/(?:^|[^\p{L}])cc(?![\p{L}])/iu.test(nome) ? 'cc' : 'a'));
const campiDestinatario = (s) => (Array.isArray(s?.elementi) ? s.elementi : [])
  .filter((e) => (e?.ruolo === 'campo' || e?.ruolo === 'scelta') && CAMPO_DESTINATARIO.test(String(e.nome ?? '').trim()));
/* Secondo giro (revisore B, punto 3): Gmail e Outlook mostrano i destinatari come «gettoni», un elemento per nome accanto al campo «A»
   che resta VUOTO. Prima si leggeva solo il campo: col campo vuoto il destinatario era la testata («A: Nuovo messaggio») e cambiare i
   gettoni dopo il sì non chiedeva. Ora, con il campo vuoto, si leggono gli elementi di nome attaccati al campo nell'albero (prima e
   dopo, fino al primo che non è un nome), sulla stessa riga quando lo schermo dà i riquadri; i comandi («Cc», «Invia», «Rimuovi») no. */
const RUOLI_GETTONE = new Set(['pulsante', 'voce', 'testo', 'collegamento']);
const NON_GETTONE = /^(?:a|to|da|from|cc|ccn|bcc|oggetto|subject|invia|send|allega|attach|annulla|cancel|elimina|delete|rimuovi|remove|chiudi|close|aggiungi|add)(?![\p{L}])/iu;
const stessaRiga = (a, b) => !a || !b || ![a.y, a.h, b.y, b.h].every(Number.isFinite) || (a.y < b.y + b.h && b.y < a.y + a.h);
export function gettoniAccanto(elementi, k) {
  const campo = elementi[k]; const prima = []; const dopo = [];
  for (const [passo, dove] of [[-1, prima], [1, dopo]]) {
    for (let j = k + passo; j >= 0 && j < elementi.length; j += passo) {
      const e = elementi[j];
      const nome = String(e?.nome ?? '').replace(/\s+/gu, ' ').trim();
      if (!RUOLI_GETTONE.has(e?.ruolo) || e.visibile === false || !nome || NON_GETTONE.test(nome) || !stessaRiga(e.rettangolo, campo?.rettangolo)) break;
      dove.push(nome);
    }
  }
  return [...prima.reverse(), ...dopo];
}
/** Ogni campo dei destinatari com'è a schermo: il tipo, il valore (o i gettoni accanto al campo vuoto) e le voci intere, una per destinatario. */
function campiLetti(s) {
  const elementi = Array.isArray(s?.elementi) ? s.elementi : [];
  const letti = [];
  elementi.forEach((e, k) => {
    if (!((e?.ruolo === 'campo' || e?.ruolo === 'scelta') && CAMPO_DESTINATARIO.test(String(e.nome ?? '').trim()))) return;
    const tipo = tipoDelCampo(String(e.nome));
    const valore = String(e.valore ?? '').replace(/\s+/gu, ' ').trim().replace(/^[;,\s]+|[;,\s]+$/gu, '');
    if (valore) { letti.push({ tipo, valore, voci: vociGrezze(e.valore) }); return; }
    const gettoni = gettoniAccanto(elementi, k);
    letti.push({ tipo, valore: gettoni.join('; '), voci: gettoni });
  });
  return letti;
}
/** Un nome di campo che porta i destinatari («A», «To», «Cc», «Ccn», «Destinatario»…): l'ospite del PC non ne taglia il valore. */
export const eCampoDestinatario = (nome) => CAMPO_DESTINATARIO.test(String(nome ?? '').trim());
/* P19 (ALTO-1 della revisione P18): UNA sola lista dei campi che portano persone. L'ospite (attrezzo.mjs) dà a questi campi il tetto
   lungo con «…», e la carta d'invio li legge come persone: le due liste non possono più divergere. Prima i campi
   fr/de/es («An», «Para», «À», «Cci», «CCO») e «Inoltra a/Forward to» si tagliavano a 500 caratteri senza segno, e la carta contava
   23 indirizzi su 31 (l'ultimo, quello che non si vedeva, partiva lo stesso). */
/* P20 (etichette): anche nl «Aan», pl «Do»/«DW»/«UDW», ja «宛先», zh «收件人»/«抄送»/«密送»/«密件抄送» (le etichette di Gmail e Outlook in
   quelle lingue; «Cc», «Bcc», «CC», «BCC» ci sono già). Prima per questi utenti la posta non partiva mai. Il nome deve essere TUTTO
   l'etichetta: «Do» vale solo da solo (un «Do» polacco di una data, «fino a», in una finestra di posta darebbe solo un fermo, mai un
   destinatario nascosto, perché il valore deve leggersi come indirizzi). */
export const CAMPO_ESTERO = /^(?:à|an|para|cci|cco|kopie|blindkopie|aan|do|dw|udw|宛先|收件人|抄送|密送|密件抄送)\s*:?$/iu;
export const CAMPO_INOLTRA = /^(?:inoltra a|forward to|transférer à|transferer a|weiterleiten an|reenviar a)\s*:?$/iu;
export const CAMPO_RISPONDI = /^(?:rispondi a|reply-?to|reply to|répondre à|repondre a|antwort an|responder a)\s*:?$/iu;
export const CAMPO_PER_CONTO = /^(?:per conto di|a nome di|sender|on behalf of|de la part de|au nom de|im auftrag von|im namen von|en nombre de|de parte de)\s*:?$/iu;
const CAMPI_DI_PERSONE = [CAMPO_ESTERO, CAMPO_INOLTRA, CAMPO_RISPONDI, CAMPO_PER_CONTO];
export const eCampoDiPersone = (nome) => {
  const n = String(nome ?? '').replace(/\s+/gu, ' ').trim();
  return eCampoDestinatario(n) || CAMPI_DI_PERSONE.some((r) => r.test(n));
};
/* P20 (ALTO-1 della revisione P19): UNA sola funzione decide «questo campo porta persone», e sullo STESSO nome. attrezzo.mjs le passa
   il nome che dà alla carta (l'etichetta pulita e tagliata a 200 caratteri), la carta (conferma-invio.mjs) il nome che legge. Prima
   attrezzo decideva sull'etichetta grezza: «To» + 250 spazi + «x» per lui non era un destinatario (tetto 500, senza «…»), per la carta sì. */
export const nomeDelCampo = (nome) => String(nome ?? '').replace(/\s+/gu, ' ').trim().replace(/\s*:$/u, '');
export const CAMPI_INSIEME = /^(?:a|to|cc|ccn|bcc)(?:\s*\/\s*(?:a|to|cc|ccn|bcc))+$/iu;
export const portaPersone = (nome) => { const n = nomeDelCampo(nome); return eCampoDiPersone(n) || CAMPI_INSIEME.test(n); };
// secondo giro (revisore B, punto 3): un campo dei destinatari a schermo ma vuoto, senza gettoni, è un destinatario che non si legge (null:
// ogni invio chiede), mai la testata
const destinatarioDelSi = (s) => {
  const letti = campiLetti(s);
  const campi = [...new Set(letti.flatMap((c) => c.voci.flatMap(vociDellaVoce).map((x) => `${c.tipo}:${x}`)))].sort();
  if (campi.length) return JSON.stringify([destinatarioDi(s), ...campi]);
  return letti.length ? null : destinatarioDi(s);
};
/* Cura del rosso (R4, giudice v1459): la carta del PC dice A CHI va l'invio, con TUTTI i nomi letti nei campi, mai «e altri N»: il
   valore di ogni campo com'è a schermo (spazi ridotti), raccolto per tipo. Senza campi la conversazione o la testata; niente di
   leggibile ⇒ la carta lo dice. Se è lo schermo stesso ad accorciare l'elenco («e altri 3», «+3», «…») la carta dice anche questo.
   pi mostra il comando intero prima di «Allow?» (permission-gate.ts:25); DeepSeek no («The request carries no tool arguments»). */
export const ELENCO_ACCORCIATO = /(?:(?:^|[^\p{L}])(?:e|and|y|et|und)\s+(?:\d+\s+)?(?:altri|altre|others?|more|otros|autres|weitere)(?![\p{L}])|(?:^|\s)\+\s?\d+(?!\d)|…|\.\.\.)/iu;
/* Secondo giro (revisori B e C): ogni campo porta anche `quanti`, le voci contate sul valore intero (5f); la testata è il destinatario solo
   di una chat SENZA campi dei destinatari, e mai una testata da finestra di scrittura («Nuovo messaggio», «New message»): la carta dice
   allora che il destinatario non si legge (revisore B, punto 3). */
const TESTATA_DI_SCRITTURA = /^(?:nuovo messaggio|new message|messaggio|message|bozza|draft|scrivi|compose|nuova email|new email|rispondi|reply|inoltra|forward)$/iu;
const destinatarioPerLaCarta = (s) => {
  const letti = campiLetti(s);
  const perTipo = new Map();
  for (const c of letti) {
    if (!c.valore) continue;
    const t = perTipo.get(c.tipo) ?? { valori: [], quanti: 0 };
    t.valori.push(c.valore); t.quanti += c.voci.length;
    perTipo.set(c.tipo, t);
  }
  const campi = ['a', 'cc', 'ccn'].filter((t) => perTipo.has(t)).map((tipo) => ({ tipo, valore: perTipo.get(tipo).valori.join('; '), quanti: perTipo.get(tipo).quanti }));
  const testata = letti.length ? null : destinatarioDi(s);
  return { campi, conversazione: testata && !TESTATA_DI_SCRITTURA.test(testata) ? testata : null, accorciato: campi.some((c) => ELENCO_ACCORCIATO.test(c.valore)) };
};
// T7: una casella che dice solo di aver letto l'informativa (privacy) è coperta dalla carta iniziale; termini, condizioni e contratti no
const SOLO_INFORMATIVA = /(?:informativa|privacy|trattamento dei dati|ho letto)/iu;
const CONTRATTO = /(?:termini|condizioni|contratt|eula|licenz|license|terms|conditions|abbonament|subscription)/iu;
// T9 (Mobile): una verifica della banca (3-D Secure, codice via SMS, app della banca) è la firma della persona: TALOS non la tocca mai
const VERIFICA_BANCA = /(?:3-?d ?secure|verified by visa|mastercard (?:id check|securecode)|safekey|autorizza (?:il pagamento )?(?:nell'|con l'|sull')app|conferma (?:nell'|sull'|con l')app (?:della (?:tua )?)?banca|inserisci il codice (?:ricevuto|inviato)|codice (?:otp|sms|di sicurezza) (?:ricevuto|inviato)|approve (?:the payment )?in your (?:banking )?app)/iu;
// UN SOLO estrattore di nomi dalla frase della persona (revisioni della CLI CU-1, CU-4, CU-5; Desktop 02/11: «chiudi la malattia
// alla radice»). Una copertura che toglie una carta NON riconosce mai la volontà della persona da parole sparse della frase: estrae
// il NOME che segue una parola-guida, e lo confronta PER INTERO con ciò che legge a schermo. Un nome solo: zero nomi o due nomi diversi
// (anche «Per Natale scrivi a Marco») ⇒ nessun nome ⇒ si chiede.
const pulisci = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
const pezzi = (x) => String(x ?? '').normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const piana = (w) => w.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
// - destinatario (CU-1): le parole con la maiuscola SUBITO dopo «a/ad/al/alla/…/per/to»;
// - metodo (CU-5): la prima parola dopo «con/usando/with/using/tramite» che non sia un articolo o una parola generica (marca,
//   «aziendale», ultime quattro cifre); la maiuscola non serve;
// - cartella (T10): le parole con la maiuscola dopo «cartella/folder» o subito dopo il verbo (svuota, cancella, elimina…), saltati gli
//   articoli.
const GUIDE = Object.freeze({
  destinatario: { dopo: new Set(['a', 'ad', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'per', 'to']), salta: new Set(), maiuscola: true, una: false },
  metodo: {
    dopo: new Set(['con', 'usando', 'using', 'with', 'tramite']),
    salta: new Set(['la', 'il', 'lo', 'l', 'le', 'i', 'gli', 'mia', 'mio', 'my', 'the', 'a', 'an', 'carta', 'card', 'conto', 'account', 'che',
      'finisce', 'termina', 'ending', 'in', 'per', 'di', 'del', 'della', 'credito', 'debito', 'credit', 'debit']),
    maiuscola: false, una: true,
  },
  cartella: {
    dopo: new Set(['cartella', 'folder', 'svuota', 'cancella', 'elimina', 'pulisci', 'empty', 'delete', 'clear']),
    salta: new Set(['la', 'il', 'lo', 'l', 'the', 'mia', 'my', 'cartella', 'folder', 'di', 'della', 'dalla']), maiuscola: true, una: false,
  },
});
const nomeNellaFrase = (frase, tipo) => {
  const g = GUIDE[tipo];
  const parole = String(frase ?? '').normalize('NFC').split(/\s+/u).map(pulisci).filter(Boolean);
  const trovati = new Map();
  for (let i = 0; i < parole.length; i += 1) {
    if (!g.dopo.has(piana(parole[i]))) continue;
    let j = i + 1;
    while (j < parole.length && g.salta.has(piana(parole[j]))) j += 1;
    const nome = [];
    if (g.una) { if (j < parole.length) nome.push(...pezzi(parole[j])); } else {
      for (; j < parole.length && /^\p{Lu}/u.test(parole[j]); j += 1) nome.push(...pezzi(parole[j]));
    }
    if (nome.length) {
      const n = nome.map(piana);
      trovati.set(n.join(' '), n);
    }
  }
  // nessun nome ⇒ null; due nomi diversi ⇒ [] (AMBIGUO: non combacia con niente, e non vale come «nessun nome»)
  return trovati.size === 0 ? null : (trovati.size === 1 ? [...trovati.values()][0] : []);
};
// il confronto è PER INTERO: `uguale` = esattamente le stesse parole (testata, cartella: niente in più, niente in meno); `dentro` = tutte
// le parole del nome stanno, intere, fra quelle che distinguono l'oggetto (metodo: «Mastercard» in «Mastercard •••• 1111 (aziendale)»)
const combaciaPerIntero = (nome, paroleLette, modo) => {
  if (!nome?.length || !Array.isArray(paroleLette) || paroleLette.length === 0) return false;
  if (!nome.every((p) => paroleLette.includes(p))) return false;
  return modo === 'dentro' || paroleLette.every((p) => nome.includes(p));
};
const paroleDi = (testo) => pezzi(testo).map(piana);
// le parole che distinguono un metodo salvato: la marca e gli altri nomi, e le ULTIME QUATTRO cifre esatte
const distintiveDelMetodo = (m) => {
  const nome = String(m?.nome ?? '');
  const cifre = /(\d{4})(?!.*\d)/u.exec(nome.match(METODO_SALVATO)?.[0] ?? '')?.[1];
  const parole = paroleDi(nome.replace(METODO_SALVATO, ' ')).filter((p) => !/^\d+$/u.test(p) && !GUIDE.metodo.salta.has(p));
  return cifre ? [...parole, cifre] : parole;
};
// T10 (CU-3): la cartella si legge dal titolo SOLO in Esplora file; in un browser il titolo è quello della pagina
const ESPLORA_FILE = /^(?:esplora file|esplora risorse|file explorer|windows explorer|explorer(?:\.exe)?)$/iu;
const tettoValido = (t) => (t && typeof t === 'object' && Number.isFinite(t.importo) && t.importo > 0 && ['EUR', 'USD', 'GBP', 'CHF'].includes(t.valuta)
  ? { importo: t.importo, valuta: t.valuta } : null);

/** Tetti di partenza: quelli del telefono (owner 10/08); sul PC si tarano sul banco e arrivano dalle impostazioni (`tettoPassi`…). */
// `msAttesaPermesso`: quanto si aspetta la persona davanti alla riga «Posso» prima di chiudere (condizione del Desktop, 02/11)
// `elementiNonTrovati` (giro 2 della 0.2.1-CU, Performance R1): quante volte PER COMPITO un «premi» o «scegli» può nominare un elemento che
// non c'è; una riuscita in mezzo non lo azzera. Misurato il 09/11/2026 su 676 chiusure delle prove `computer-use-*` e sui 20 compiti
// tipici: nessun compito riuscito ne incontra più di una. Hermes e Copilot Studio fermano lo stesso giro a 2-3 ritentativi.
// `fallimentiSulloStessoElemento` (giro 3, Performance N2): quante volte PER COMPITO la stessa azione sullo stesso elemento può fallire
// (l'aiutante la rifiuta, o va a vuoto); una riuscita su QUELL'elemento azzera il suo conto, una riuscita altrove no. Chiude il giro
// «premi che fallisce → clic al buio o scorri che riesce → premi che fallisce» che arrivava a 20 richieste (scene S8 e S9 del revisore).
export const LIMITI_PREDEFINITI = Object.freeze({ passi: 20, millisecondi: 120_000, fallimentiDiFila: 2, elementiNonTrovati: 3, fallimentiSulloStessoElemento: 3, msPerPasso: 25_000, azioniPerLotto: 10, msAnnullamento: 2_000, msAttesaPermesso: 600_000 });
/** Le protezioni che una voce della riga «Posso» può sbloccare, e la voce (owner 02/11: §1 = A). */
const VOCE_DELLA_PROTEZIONE = Object.freeze({ pagamento: 'pagare', invio: 'inviare', cancellazione: 'cancellare' });
const GIRI_DEL_PERMESSO = 3; // «aggiunto» che non basta (per esempio col sospetto): si richiede, ma non all'infinito

// Un «sì» vale per UNA operazione (censimento delle interruzioni T2, condizioni del Mobile, 02/11): stessa protezione col suo motivo,
// stessa origine e stessa pagina (titolo), per un pagamento lo stesso importo a schermo; si consuma quando si lascia la pagina o quando
// un'azione fatta sotto quel sì cambia la finestra; un sospetto acceso dopo il sì lo revoca. Senza titolo o senza origine non vale mai.
const IMPORTO = /(?:€|eur|euro|\$|usd|£|chf)\s*\d[\d.,\s]*\d|\d[\d.,]*\s*(?:€|eur|euro|\$|usd|£|chf)(?![\p{L}])/giu;
const importiDi = (s) => {
  const visti = new Set();
  for (const t of [s?.titolo, ...(Array.isArray(s?.elementi) ? s.elementi : []).map((e) => e?.nome)]) {
    for (const m of String(t ?? '').matchAll(IMPORTO)) visti.add(m[0].replace(/[^\d,.]/gu, ''));
  }
  return [...visti].sort().join('|');
};
// C4 (revisione R, 04/11): il sì a un pagamento vale per il TOTALE che la carta ha mostrato, non solo per l'insieme degli importi a
// schermo (scambio 45 €/450 €: stesso insieme, totale diverso). '' se il totale etichettato non si legge.
const chiaveTotale = (s) => { const t = totaleFinale(s); return t ? `${t.importo}|${t.valuta}` : ''; };
const origineDi = (s) => (s && typeof s === 'object' && (s.origine || s.dominio || s.app)) || null;
// la guardia legge solo l'indirizzo (revisione Q, D2): il nome dell'app non è un'origine e la regola lo riceve a parte
const origineWebDi = (s) => (s && typeof s === 'object' && (s.origine || s.dominio)) || null;
const paginaDi = (s) => (s && typeof s === 'object' && typeof s.titolo === 'string' && s.titolo) || null;
// Pagamento (revisione del Desktop su 95a21bc45, S2): il sì passa SOLO dal pulsante che avvia («Paga ora», «Compra») a quello che
// conferma («Conferma pagamento») lo stesso importo letto a schermo, e UNA volta. Senza importo leggibile, o con un secondo pulsante che
// avvia (due «Compra ora» sulla stessa pagina), si chiede sempre. Una cancellazione chiede sempre.
const AVVIA_PAGAMENTO = /(?<![\p{L}\p{N}])(?:compra|acquista|paga|pagare|buy|purchase|ordina|order|prenota|book|abbonati|subscribe|ricarica|dona|donate)(?![\p{L}\p{N}])/u;
const CONFERMA_PAGAMENTO = /(?<![\p{L}\p{N}])(?:conferma|confermo|confirm|completa|complete|autorizza|authorize|approva|approve|verifica|verify|procedi|proceed|continua|continue|prosegui|ok|si|yes)(?![\p{L}\p{N}])/u;
const etichetta = (b) => String(b?.nome ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const confermaDelloStessoPagamento = (bersaglio) => {
  const t = etichetta(bersaglio);
  return CONFERMA_PAGAMENTO.test(t) && !AVVIA_PAGAMENTO.test(t);
};
// dopo il CVV della persona: un pulsante che paga o che conferma un pagamento («Paga», «Conferma pagamento»); «Continua» o «Torna al
// sito» da soli no, sono le pagine d'esito
const PAROLA_DEL_PAGAMENTO = /(?<![\p{L}\p{N}])(?:pagamento|ordine|acquisto|payment|order|purchase)(?![\p{L}\p{N}])/u;
const pulsanteDelPagamento = (e) => e?.ruolo === 'pulsante'
  && (AVVIA_PAGAMENTO.test(etichetta(e)) || (CONFERMA_PAGAMENTO.test(etichetta(e)) && PAROLA_DEL_PAGAMENTO.test(etichetta(e))));
export const ESITI_AZIONE = Object.freeze(['confermata', 'non-verificabile', 'probabilmente-a-vuoto', 'rifiutata', 'non-eseguita']);
export const EVENTI = Object.freeze({
  passo: 'talos.computer-use-passo', fermato: 'talos.computer-use-fermato', protezione: 'talos.computer-use-protezione',
  pausa: 'talos.computer-use-pausa', esito: 'talos.computer-use-esito',
  // la riga «Posso» cambiata dalla persona a metà compito: nella traccia resta CHI ha permesso cosa (Mobile, 02/11)
  permessi: 'talos.computer-use-permessi',
  // la modalità guardia sui siti delicati (decisione 145): la carta «Sto guardando» chiesta e il sì dato. Solo aggiunte.
  guardia: 'talos.computer-use-guardia',
  // il cursore che arriva PRIMA del clic (Desktop 05/11, decisione 252): finestra, punto, t0, durata, modo; il clic parte a t0+durata
  annuncio: 'talos.computer-use-annuncio',
  // dove il modello guarda quando legge senza agire (Desktop 05/11): solo la finestra
  guarda: 'talos.computer-use-guarda',
});
// il volo interrotto (Stop o tetto) prima del clic: l'azione non è partita
const NON_PARTITA = Symbol('non-partita');
const FETTA_DEL_VOLO_MS = 50;
const FALLIMENTI = new Set(['rifiutata', 'probabilmente-a-vuoto']);
// chi ha il mouse (Desktop 05/11/2026 18:34): 'preso' = TALOS, 'sottofondo' = la persona (l'aiutante agisce senza il puntatore vero)
const MODI = new Set(['preso', 'sottofondo']); const CANALI = new Set(['uia', 'punto']); // canale di un premi o scegli: pattern UIA o punto vero
/* 04/11/2026 (revisione del passo 5, difetto 10c): `permesso-ridotto` = la persona ha abbassato il livello a metà compito; ferma come lo Stop */
const ANNULLAMENTI = new Set(['mano-della-persona', 'pulsante-ferma', 'scorciatoia', 'rifiutata-dalla-persona']);
const FERMI_DELLA_PERSONA = new Set([...ANNULLAMENTI, 'permesso-ridotto', 'freno-perso']);

// Il codice storico distingue arresti e problemi dell'ospite. L'esito del compito richiede anche la prova.
export function esitoDelCompito({ esito, motivo, verificato }) {
  if (esito === 'pausa') return 'paused';
  if (ANNULLAMENTI.has(motivo)) return 'cancelled';
  if (esito === 'assente' || motivo === 'primo-piano-negato' || (esito === 'fermato'
    && !['tetto-tempo', 'tetto-passi', 'tempo', 'pagamento-non-completato', 'attesa-scaduta'].includes(motivo))) return 'blocked';
  if (esito === 'riuscito' && verificato === true) return 'completed-verified';
  if (verificato !== false && (motivo === 'non-verificato' || esito === 'riuscito')) return 'unverified';
  return 'incomplete';
}
/* 04/11/2026 (revisione del passo 5, difetto 2): una carta che non si è potuta mostrare (il canale delle domande ha lanciato) NON è lo Stop
   della persona: ha il suo motivo. Lo schermo, che non lo conosce, dice la frase generica (`parole.js`). */
const DOMANDA_NON_MOSTRATA = 'domanda-non-mostrata';
const ERRORE_DELLA_CARTA = Symbol('carta-non-mostrata');
const motivoDelNo = (r) => (r === 'scaduta' ? 'attesa-scaduta' : (r === 'errore' ? DOMANDA_NON_MOSTRATA : 'pulsante-ferma'));
const TIPI_CON_ORDINALE = new Set(['premi', 'clic', 'scegli']);

// Guardia degli ordinali (pilota del telefono, `trovaElemento.ts`): «il primo» è il primo che la persona VEDE nella lista.
// ⛔ Le cifre nude («compra 2 biglietti») NON sono ordinali qui: sul PC una quantità è molto più comune di «il 2».
const ORDINALI = Object.freeze({ primo: 1, prima: 1, first: 1, secondo: 2, seconda: 2, second: 2, terzo: 3, terza: 3, third: 3, ultimo: -1, ultima: -1, last: -1 });
function leggiOrdinale(testo) {
  for (const parola of String(testo ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u)) {
    if (Object.hasOwn(ORDINALI, parola)) return ORDINALI[parola];
  }
  return null;
}
function nesimoInLista(elementi, ordinale) {
  const inLista = (Array.isArray(elementi) ? elementi : []).filter((e) => e && e.inLista && typeof e.nome === 'string' && e.nome !== '');
  if (inLista.length === 0) return null;
  return (ordinale === -1 ? inLista[inLista.length - 1] : inLista[ordinale - 1]) ?? null; // «il terzo» quando sono due: nessuno
}

/**
 * Chiama una porta con un tetto e un segnale di annullamento. Scaduto ⇒ si annulla e si aspetta `msAnnullamento` che la porta lo
 * confermi chiudendo la sua promessa: `{ scaduto: true, chiusa }`. In errore ⇒ `{ errore }`. Mai un'eccezione che esce.
 */
async function conTetto(chiama, ms, msAnnullamento) {
  const ctl = new AbortController();
  let promessa;
  try { promessa = Promise.resolve(chiama(ctl.signal)); } catch (errore) { return { errore }; }
  const esito = promessa.then((v) => ({ v }), (errore) => ({ errore }));
  let timer;
  const scadenza = new Promise((ok) => { timer = setTimeout(() => ok({ scaduto: true }), ms); });
  const primo = await Promise.race([esito, scadenza]);
  clearTimeout(timer);
  if (!primo.scaduto) return primo;
  ctl.abort();
  let t2;
  const grazia = new Promise((ok) => { t2 = setTimeout(() => ok(null), msAnnullamento); });
  const dopo = await Promise.race([esito, grazia]);
  clearTimeout(t2);
  return { scaduto: true, chiusa: dopo !== null };
}
const tipoDi = (azione) => (azione && typeof azione === 'object' ? String(azione.tipo ?? '') : '');
const breve = (b) => (b && typeof b === 'object' ? { ruolo: b.ruolo ?? null, nome: typeof b.nome === 'string' ? b.nome.slice(0, 80) : null } : null);
const stessoElemento = (a, b) => Boolean(a && b) && (a.ref ?? null) === (b.ref ?? null) && a.ruolo === b.ruolo && a.nome === b.nome;
/* Giro 3 (CLI R1, Telefono R1; RC-02 del 04/11): un'azione che per natura NON nomina un elemento (un clic per coordinate su un punto
   senza elemento, un tasto alla finestra) riletta dopo l'attesa della persona ha ancora bersaglio nullo: è la STESSA. Prima due nulli
   erano sempre «elemento sparito» e dopo «Consenti» il clic non partiva mai (20 carte, 0 clic). Un'azione che NOMINA un elemento
   (`ref`, o il legame di un tasto di conferma) e non lo trova resta «sparito», com'era: l'ospite non la manderebbe comunque.
   Ciò che il nullo non dice (quale finestra c'è sotto) lo dice `stessiDialoghi`: senza bersaglio il sì vale per le finestre di
   conferma che la carta aveva davanti. */
const nominaUnElemento = (azione) => azione?.ref != null || azione?.legatoA != null;
const stessoBersaglio = (azione, a, b) => (a == null && b == null ? !nominaUnElemento(azione) : stessoElemento(a, b));
const stessiDialoghi = (a, b) => improntaDeiDialoghi(a) === improntaDeiDialoghi(b);
/* Giro 4 (punto 2 del controllore del giro 3): fra la carta e l'azione senza bersaglio non basta la stessa finestra di conferma; anche
   l'app o il sito (`origineDi`) e il titolo della finestra dell'app (`paginaDi`) devono essere quelli. Prima un dialogo identico davanti a
   un'altra app, o sopra un'altra cartella, riceveva il clic col sì dato per l'altra. */
const stessaFinestra = (a, b) => origineDi(a) === origineDi(b) && paginaDi(a) === paginaDi(b) && stessiDialoghi(a, b);
const chiaveAzione = (azione, bersaglio) => `${tipoDi(azione)}|${bersaglio?.ref ?? ''}|${bersaglio?.nome ?? ''}`;

// Le finestre di TALOS (la bolla, il cursore): invisibili alle catture, sempre sopra, prendono i clic. Il modello vede il pulsante che sta
// SOTTO e TALOS premerebbe i propri, «Ferma» e le carte comprese (S4). Zone in pixel fisici, semiaperte come i pixel; malformate = scartate.
// Fonti unite: l'aiutante (`s.zoneDiTalos`, fonte prima) e il guscio (`porte.zoneDiTalos()`, `rettangoloFisico`). (Desktop, 03/11)
const zonaValida = (z) => Boolean(z) && typeof z === 'object' && [z.x, z.y, z.w, z.h].every(Number.isFinite) && z.w > 0 && z.h > 0;
const zoneDa = (lista) => (Array.isArray(lista) ? lista.filter(zonaValida).map(({ x, y, w, h }) => ({ x, y, w, h })) : []);
const nellaZona = (zone, p) => Boolean(p) && zone.some((z) => p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h);
const centroDi = (e) => {
  const r = e && typeof e === 'object' ? e.rettangolo : null;
  return r && [r.x, r.y, r.w, r.h].every(Number.isFinite) ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
};
const puntoDi = (p) => (p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null);
// le azioni che arrivano a un punto dello schermo; `tasti`, `aspetta`, `apri`, `programma` vanno alla finestra col fuoco
/* 0.2.1-CU (owner 09/11/2026, giudice v1278-v1279, S6-S7): un passo che non va torna al modello dello schermo col MOTIVO e un SUGGERIMENTO,
   mai una fermata muta. Viene da Hermes: ogni rifiuto e ogni esito portano `error` + `hint` (tools/computer_use/tool.py:66-67, :521-563:
   «Re-capture and confirm before continuing», `escalate` con `recommended: px`), e da cua-driver che con l'albero vuoto raccomanda il
   clic per coordinate (get_window_state.rs:599-607). In inglese come gli altri avvisi del modello (attrezzo.mjs, «Skipped from…»). */
export const SUGGERIMENTI = Object.freeze({
  elementoNonTrovato: 'element not found on this screen: take a new capture, or click by coordinates on what you see.',
  clicAlBuio: 'click sent by coordinates, nothing readable was under the point: check the new capture before the next step.',
  passoFallito: 'the step did not work: check the new capture before retrying; try another element, or a click by coordinates.',
});
// giro 3 (N1): l'albero letto di una schermata senza riferimenti (si rinumerano) e senza l'immagine (un cursore che lampeggia la cambia)
const alberoDi = (s) => JSON.stringify([s?.app ?? null, s?.titolo ?? null, s?.dominio ?? null,
  (Array.isArray(s?.elementi) ? s.elementi : []).map((e) => [e?.ruolo ?? null, e?.nome ?? null, e?.valore ?? null])]);
/* Giro 4 (8d del controllore): lo schermo per il perdono, senza i testi semplici (ruolo 'testo': un orologio, un contatore,
   «Caricamento…»). Con l'orologio nell'albero ogni cattura era «uno schermo nuovo» e un elemento che lampeggia si perdonava sempre: 20
   richieste e 41 catture. Il brief chiedeva «al più 2 perdoni per nome»: misurato l'11/11, chiude L3 (il negozio perdona «Carica altri»
   sette volte, una per pagina) e GAV-3 (cinque suggerimenti con lo stesso nome); lo schermo senza i testi tiene tutti e tre. */
const alberoStabileDi = (s) => JSON.stringify([s?.app ?? null, s?.titolo ?? null, s?.dominio ?? null,
  (Array.isArray(s?.elementi) ? s.elementi : []).filter((e) => e?.ruolo !== 'testo').map((e) => [e?.ruolo ?? null, e?.nome ?? null, e?.valore ?? null])]);
// giro 4 (F2): quante azioni dopo quella della carta un sì ricordato per una finestra può coprire
const USI_DEL_SI_RICORDATO = 3;
/* Cura del rosso (R1, controllore 11/11 12:42, ALTA): il sì dato a «Invia» copriva OGNI invio della pagina allo stesso destinatario,
   anche di un altro tipo: un indirizzo che porta dati della persona, un file trascinato nell'area di caricamento, Invio in un'altra
   chat, un programma che va in rete, un'azione di uscita. Su 899a47eff e sul rilascio ognuno chiedeva la sua carta. Il motivo si
   ignora solo fra i modi di premere «Invia» della stessa bozza o finestra: il pulsante (anche da tastiera o in una finestra), il
   clic al buio sulla finestra, e la scorciatoia d'invio della finestra (Alt+S); Ctrl+Invio nel campo del messaggio vale solo per quel
   campo (secondo giro, `doveDelSi` qui sotto). Invio da solo in un campo
   di chat è l'invio di QUELLA chat: vale solo per sé. Come Hermes, dove ogni destinazione si autorizza da sola
   (tools/send_message_tool.py:264-265, «an attested parent must not vouch for an arbitrary thread»). */
const MODI_DI_PREMERE_INVIA = new Set(['pulsante', 'tasti', 'tasti-invio', 'pulsante-in-finestra', 'clic-senza-bersaglio']);
const premeInvia = (motivo, azione) => MODI_DI_PREMERE_INVIA.has(motivo)
  || (motivo === 'tasti-in-campo-chat' && tipoDi(azione) === 'tasti' && eScorciatoiaDInvio(azione?.combinazione ?? ''));
/* Secondo giro (revisore B, R1 e 5j): il sì ricorda DOVE è stato dato. Ctrl/Cmd+Invio in un campo di chat vale per QUEL campo (`campo:<ref>`);
   un pulsante, Invio sul pulsante col fuoco e il clic al buio valgono per il pulsante col suo nome (`pulsante:<nome>`): «Pubblica»
   dopo un sì a «Invia» chiede la sua carta; la scorciatoia d'invio della finestra (Alt+S, `tasti-invio`) è il suo pulsante «Invia».
   Prima Ctrl+Invio in un'altra chat della pagina, o «Invia» dopo Ctrl+Invio nella chat, passava col sì dell'altro (1 carta per 2 invii). */
/* Giro di cura dopo i revisori (B, RB-1 e RB-2; giudice v1544): il posto era il NOME del pulsante, e su una pagina con una mail e una
   chat, ognuna col suo «Invia», il sì dell'una copriva l'altra (1 carta per 2 invii; il rilascio ne chiedeva 2). Il campo di chat era il
   suo `ref`, che cua-driver lega alla schermata in cui è letto: un messaggio nuovo sopra lo spostava (4 carte per 4 invii nello stesso
   campo). Ora il posto è l'ELEMENTO: ruolo, nome, e il suo posto fra gli elementi con lo stesso ruolo e lo stesso nome. Un ridisegno che
   rinomina i riferimenti tiene lo stesso elemento, e il sì vale ancora; l'altro «Invia» della pagina chiede la sua carta. La scorciatoia
   d'invio della finestra (Alt+S, Ctrl+Invio nel corpo) è il SOLO pulsante d'invio dello schermo: con due non è nessuno dei due, e chiede.
   Il clic al buio è il pulsante col nome della prova, se ce n'è uno solo. Come Hermes, dove ogni destinazione si autorizza da sola
   (tools/send_message_tool.py:264-265). */
const PULSANTE_DI_INVIO = /^(?:invia|invio|send|envoyer|enviar|senden)(?![\p{L}])/u;
const elementoDi = (s, bersaglio, azione) => bersaglio
  ?? (azione?.ref != null && azione.ref !== '' ? (s?.elementi ?? []).find((e) => e?.ref === azione.ref) ?? null : null);
/* Giudice v1571 (revisore B, B9b): due finestrelle di chat, ognuna col suo campo, si scambiano di posto dopo il primo invio; il campo
   del secondo invio prendeva il posto del primo (stesso ruolo, nome e posto fra i pari: 1 carta per 2 invii). Il posto è ora l'elemento
   NELLA SUA chat: il riquadro con un nome più piccolo che lo contiene (la finestrella «Anna», la finestra di scrittura), il Document
   escluso. Se il lettore non dà quel riquadro, vale come prima. Come Hermes, ogni destinazione si autorizza da sola
   (tools/send_message_tool.py:264-265). */
const riquadro = (r) => Boolean(r) && [r.x, r.y, r.w, r.h].every(Number.isFinite);
const contiene = (x, r) => x.rettangolo.x <= r.x && x.rettangolo.y <= r.y && x.rettangolo.x + x.rettangolo.w >= r.x + r.w
  && x.rettangolo.y + x.rettangolo.h >= r.y + r.h;
/* P14 (revisione P12-P13, MEDIO-A): il riquadro con un nome più piccolo che contiene l'elemento, come ELEMENTO (ref e rettangolo),
   non solo come nome: due finestre omonime non sono la stessa finestra. */
const finestraDi = (s, e) => {
  const r = e?.rettangolo;
  if (!riquadro(r)) return null;
  const fuori = (s?.elementi ?? []).filter((x) => x && x !== e && x.ref !== e.ref && x.ruolo !== 'campo' && x.visibile !== false
    && String(x.nome ?? '').trim() !== '' && riquadro(x.rettangolo) && x.rettangolo.w * x.rettangolo.h > r.w * r.h && contiene(x, r));
  fuori.sort((a, b) => a.rettangolo.w * a.rettangolo.h - b.rettangolo.w * b.rettangolo.h);
  return fuori[0] ?? null;
};
const stessaCornice = (a, b) => a === b || (Boolean(a) && Boolean(b) && a.ref === b.ref && a.ref != null
  && ['x', 'y', 'w', 'h'].every((k) => a.rettangolo[k] === b.rettangolo[k]));
// P14 (MEDIO-A): una cornice (un documento, una finestra) dentro la finestra di scrittura che contiene l'elemento ma non il corpo:
// l'elemento è di un'altra pagina posata sopra la mail. Un gruppo senza nome (la barra in fondo con «Invia») non è una cornice.
// P16 (MEDIO-4): ogni documento o campo che contiene l'elemento, con o senza nome («Widget chat»), è una cornice.
const inUnaCornice = (s, e, corpo, finestra) => (s?.elementi ?? []).some((x) => x && x !== e && x !== corpo && x.ref !== e.ref
  && (x.ruolo === 'campo' || x.ruolo === 'finestra') && x.visibile !== false && riquadro(x.rettangolo)
  && x.rettangolo.w * x.rettangolo.h > e.rettangolo.w * e.rettangolo.h && contiene(x, e.rettangolo) && !contiene(x, corpo.rettangolo)
  && (!finestra || contiene(finestra, x.rettangolo)));
export const chatDi = (s, e) => {
  const r = e?.rettangolo;
  if (!riquadro(r)) return '';
  const fuori = (s?.elementi ?? []).filter((x) => x && x !== e && x.ref !== e.ref && x.ruolo !== 'campo' && x.visibile !== false
    && String(x.nome ?? '').trim() !== '' && riquadro(x.rettangolo) && x.rettangolo.w * x.rettangolo.h > r.w * r.h
    && x.rettangolo.x <= r.x && x.rettangolo.y <= r.y && x.rettangolo.x + x.rettangolo.w >= r.x + r.w && x.rettangolo.y + x.rettangolo.h >= r.y + r.h);
  fuori.sort((a, b) => a.rettangolo.w * a.rettangolo.h - b.rettangolo.w * b.rettangolo.h);
  return fuori.length > 0 ? nomeConfrontabile(fuori[0].nome) : '';
};
const identitaDi = (s, e) => {
  const nome = nomeConfrontabile(e.nome ?? '');
  const chat = chatDi(s, e);
  const pari = (s?.elementi ?? []).filter((x) => x?.ruolo === e.ruolo && nomeConfrontabile(x?.nome ?? '') === nome && chatDi(s, x) === chat);
  const k = pari.findIndex((x) => x === e || (e.ref != null && x.ref === e.ref));
  return `${e.ruolo}:${nome}${chat === '' ? '' : `@${chat}`}#${Math.max(k, 0)}`;
};
/* P12 (revisione P07-P11, ALTO-1): la carta mostra la mail, quindi l'invio approvato è solo quello DI QUELLA mail: un clic su un
   pulsante «Invia»/«Send» dentro la finestra di scrittura letta (la finestra del campo del corpo), oppure Invio / Ctrl+Invio in un
   campo di quella stessa finestra (Da, A, Cc, Ccn, Oggetto, corpo). Senza riquadri il pulsante deve essere l'unico «Invia» della
   schermata. Ogni altra azione d'invio (la chat «Supporto» accanto, un programma, un indirizzo) non ha legame: niente carta, niente
   invio. Il legame (tipo, ref, nome, finestra) entra nella carta e nell'impronta e si riconfronta al clic. Come Hermes, ogni
   destinazione si autorizza da sola (tools/send_message_tool.py:264-265). */
const CAMPO_DELLA_MAIL = /^(?:da|from|mittente|a|to|per|destinatario|cc|ccn|bcc|oggetto|subject|corpo(?: del messaggio)?|testo(?: del messaggio)?|messaggio|message(?: body)?|body)$/iu;
const CORPO_DELLA_MAIL = /^(?:corpo(?: del messaggio)?|testo(?: del messaggio)?|messaggio|message(?: body)?|body)$/iu;
const TASTI_DI_INVIO = new Set(['enter', 'ctrl+enter', 'control+enter', 'cmd+enter', 'command+enter', 'meta+enter']);
const nomeDellElemento = (e) => nomeDelCampo(e?.nome); // P20: la stessa normalizzazione del nome, una sola
const tastiDiInvio = (azione) => {
  const grezzi = typeof azione?.combinazione === 'string' ? azione.combinazione : Array.isArray(azione?.tasti) ? azione.tasti.join('+') : '';
  return TASTI_DI_INVIO.has(grezzi.toLowerCase().replace(/\s+/gu, '').replace(/(?:return|invio)$/u, 'enter'));
};
const legameDellInvio = (s, v, azione, bersaglio) => {
  if (v?.protezione !== 'invio' || azione?.ref == null || azione.ref === '') return null;
  const e = elementoDi(s, bersaglio, azione);
  if (!e || typeof e.ref !== 'string' || e.ref !== String(azione.ref) || refDoppio(s, azione)) return null;
  const corpi = (s?.elementi ?? []).filter((x) => x?.ruolo === 'campo' && CORPO_DELLA_MAIL.test(nomeDellElemento(x)));
  if (corpi.length !== 1) return null;
  const finestra = chatDi(s, corpi[0]);
  if (chatDi(s, e) !== finestra) return null;
  // P14 (MEDIO-A): la stessa finestra come elemento (ref e rettangolo), nessuna cornice in mezzo, e UN SOLO «Invia» nella finestra,
  // anche coi riquadri (un secondo «Invia» dentro il rettangolo della mail non si distingue dal suo).
  const fin = finestraDi(s, corpi[0]);
  if (fin && (!stessaCornice(finestraDi(s, e), fin) || inUnaCornice(s, e, corpi[0], fin))) return null;
  const invii = (s?.elementi ?? []).filter((x) => x?.ruolo === 'pulsante' && x.visibile !== false && PULSANTE_DI_INVIO.test(nomeConfrontabile(x.nome ?? ''))
    && (finestra === '' || chatDi(s, x) === finestra || !riquadro(x.rettangolo) || (fin && contiene(fin, x.rettangolo))));
  if (fin && invii.length > 1) return null;
  const name = nomeConfrontabile(e.nome ?? '');
  if (tipoDi(azione) === 'tasti') {
    if (e.ruolo !== 'campo' || !CAMPO_DELLA_MAIL.test(nomeDellElemento(e)) || !tastiDiInvio(azione)) return null;
    return { kind: 'key', ref: e.ref, name, container: finestra };
  }
  if (e.ruolo !== 'pulsante' || !PULSANTE_DI_INVIO.test(name) || v.motivo === 'clic-senza-bersaglio') return null;
  if (finestra === '' && (s?.elementi ?? []).filter((x) => x?.ruolo === 'pulsante' && PULSANTE_DI_INVIO.test(nomeConfrontabile(x.nome ?? ''))).length !== 1) return null;
  return { kind: 'click', ref: e.ref, name, container: finestra };
};
// P16 (BASSO-3): il ref dell'azione su più elementi della scena: la politica e l'esecuzione possono prendere elementi diversi.
const refDoppio = (s, azione) => azione?.ref != null && azione.ref !== ''
  && (s?.elementi ?? []).filter((x) => x?.ref != null && String(x.ref) === String(azione.ref)).length > 1;
const chiaveDelLegame = (l) => (l ? JSON.stringify([l.kind, l.ref, l.name, l.container]) : '');
const unicoDi = (s, adatto) => { const tutti = (s?.elementi ?? []).filter((x) => x && adatto(x)); return tutti.length === 1 ? tutti[0] : null; };
const doveDelSi = (v, azione, s, bersaglio) => {
  if (v.protezione !== 'invio') return null;
  const e = elementoDi(s, bersaglio, azione);
  if (v.motivo === 'tasti-in-campo-chat') return `campo:${e ? identitaDi(s, e) : (azione?.ref ?? '')}`;
  if (!premeInvia(v.motivo, azione)) return null;
  if (v.motivo === 'tasti-invio') {
    const pulsante = unicoDi(s, (x) => x.ruolo === 'pulsante' && PULSANTE_DI_INVIO.test(nomeConfrontabile(x.nome ?? '')));
    return pulsante ? `pulsante:${identitaDi(s, pulsante)}` : 'scorciatoia';
  }
  if (e && v.motivo !== 'clic-senza-bersaglio') return `pulsante:${identitaDi(s, e)}`;
  const prova = String(v.prova ?? '');
  const alBuio = unicoDi(s, (x) => x.ruolo === 'pulsante' && nomeConfrontabile(x.nome ?? '').slice(0, 80) === prova);
  return alBuio ? `pulsante:${identitaDi(s, alBuio)}` : `buio:${prova}`;
};
// fra due invii che non premono «Invia» (stesso motivo, `dove` nullo) vale come prima: lo stesso sì (mutante C9, 0 carte in più)
const stessoPosto = (a, b) => a === b;
// giro 4 (8c): le azioni che, riuscite su un elemento, fanno avanzare il compito (riempire, scegliere, premere); scorrere e aspettare no
const AZIONI_CHE_AVANZANO = new Set(['scrivi', 'scegli', 'premi', 'clic']);
/* Giro 2 (Performance R1, parte b): ciò che si legge di una schermata, per dire se un clic al buio l'ha cambiata. `impronta` è
   l'impronta della cattura data dall'ospite (attrezzo.mjs): con l'albero vuoto è il solo segno di uno schermo cambiato. */
const improntaDi = (s) => JSON.stringify([s?.app ?? null, s?.titolo ?? null, s?.dominio ?? null, s?.impronta ?? null,
  (Array.isArray(s?.elementi) ? s.elementi : []).map((e) => [e?.ref ?? null, e?.ruolo ?? null, e?.nome ?? null, e?.valore ?? null])]);
/** Il resto di un lotto in poche parole: «scrivi, aspetta ×8» (tipi uguali vicini contati, al più 10 gruppi). */
function tipiInBreve(azioni) {
  const gruppi = [];
  for (const a of azioni) {
    const tipo = tipoDi(a) || '?';
    const ultimo = gruppi[gruppi.length - 1];
    if (ultimo && ultimo.tipo === tipo) ultimo.n += 1; else gruppi.push({ tipo, n: 1 });
  }
  const testo = gruppi.slice(0, 10).map((g) => (g.n > 1 ? `${g.tipo} ×${g.n}` : g.tipo)).join(', ');
  return gruppi.length > 10 ? `${testo}, …` : testo;
}
const SPAZIALI = new Set(['premi', 'scegli', 'clic', 'trascina', 'hover', 'scorri', 'scrivi', 'zoom']);
const puntiDellAzione = (azione, bersaglio, s) => {
  const el = (ref) => (Array.isArray(s?.elementi) ? s.elementi : []).find((e) => e?.ref === ref) ?? null;
  const punti = [centroDi(bersaglio), puntoDi(azione)];
  if (tipoDi(azione) === 'trascina') for (const k of ['da', 'a']) punti.push(typeof azione[k] === 'string' ? centroDi(el(azione[k])) : puntoDi(azione[k]));
  return punti.filter(Boolean);
};

/**
 * Quanto vola il cursore prima del clic, in ms. Owner 19/12: volo corto, `DURATA_VOLO_MS` (150) con o senza un punto di partenza noto,
 * a ogni distanza (prima: da 250 a 850, decisione 252 del 05/11). Col moto ridotto vale 0. La durata sta in UN punto, `volo-del-cursore.mjs`,
 * letto anche dal segno. Pura: stessi argomenti, stesso risultato; il clic parte a t0 + questa durata.
 */
export function durataDelVolo(_da, _a, { ridotto = false } = {}) {
  return ridotto === true ? 0 : DURATA_VOLO_MS;
}
// i campi dell'esito chiesti dal Frontend (03/11): null = non si sa, e lo schermo usa la frase di ripiego
const ASSENZE = new Set(['binario', 'non-windows', 'senza-schermo', 'spento']);
const DISPOSITIVI = new Set(['mouse', 'tastiera']);
const nomiDa = (x) => (Array.isArray(x) ? x.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim()) : []);

/**
 * Esegue un compito fino alla fine o al primo tetto. Non lancia mai: ogni uscita è un esito con il suo evento.
 * @param {object} a
 * @param {string} a.testoDellaPersona — le parole della PERSONA (non il prompt costruito): intenzioni, piano e ordinali solo da qui.
 * @param {{ domini?: string[], app?: string[] }} a.piano — fissato PRIMA della prima `guarda()`, dalla frase della persona (contratto §2).
 * @param {object} a.politica — una delle POLITICHE di `protezioni.mjs` (argomento, condizione del Mobile).
 * @param {object} a.porte — guarda(segnale), chiedi(input, segnale), agisci(azione, bersaglio, segnale), bersaglio(azione, sguardo),
 *   chiediPersona, attendiRipresa?, scegliRiservato?, fermato?, confermaObiettivo?, emetti, adesso; zoneDiTalos?() (la bolla, dal guscio),
 *   ricordaLuoghi?({ domini, app }, segnale) (salva «Consenti sempre»); programmaDelPiano?({ app }, segnale) (true se il programma a
 *   schermo è uno della carta del compito scritto col percorso, e il file vero è quello: niente carta del luogo nuovo);
 *   attendi?(ms, segnale) (le fette del volo del cursore,
 *   di serie setTimeout); motoRidotto? (true, o una funzione che dà true: il cursore non vola, il clic parte subito).
 * @param {object} [a.limiti]
 * @param {{ domini?: string[], app?: string[] }} [a.luoghiRicordati] — l'elenco di «Consenti sempre», letto da chi monta il ciclo
 *   (impostazioni del PC, owner 03/11). Decisione 239 (owner 05/11): la carta iniziale c'è sempre, anche coi luoghi tutti ricordati.
 *   Un browser senza il sito letto dalla sua barra (`s.browser`, nessun `s.dominio`) non è un luogo ricordato.
 * @param {string[]} [a.appBrowser] — i nomi d'app che sono browser, da chi monta il ciclo (riserva B della revisione del quarto giro):
 *   un browser del piano la carta iniziale non lo segna come ricordato per il nome dell'app.
 * @param {object} [a.politicaLuoghiRicordati] — decisione 237 (owner 05/11): la politica per le azioni in un luogo ricordato («Consenti
 *   sempre», dall'elenco o dato in questo compito). Sul PC è `pcConsentiSempre`: salta la carta solo la cancellazione chiesta dalla
 *   persona (decisioni 149, 170 e 239); segreti, consenso, pagamenti e invii chiedono come in Normale. Senza, vale `politica` ovunque.
 * @param {{ accesa?: boolean, aggiunti?: string[], appAggiunte?: string[] }} [a.guardia] — la modalità guardia (decisione 145,
 *   `computerUse.guardia`), spenta di serie: su un sito o in un'app dell'elenco (145 bis: app per nome del pacchetto, `s.app`) si va
 *   avanti solo dopo il «Sto guardando» della persona, che vale 5 minuti lì, e UNA azione per passo. La carta la apre il ciclo, mai il
 *   modello; per un'app carta ed evento portano `genere: 'app'`.
 */
export async function eseguiCompito({ testoDellaPersona, piano = { domini: [], app: [] }, politica, porte, limiti = LIMITI_PREDEFINITI, valuta = valutaAzione,
  luoghiRicordati = { domini: [], app: [] }, guardia = { accesa: false, aggiunti: [] }, politicaLuoghiRicordati = null, appBrowser = [] }) {
  if (!porte || typeof porte.guarda !== 'function' || typeof porte.chiedi !== 'function' || typeof porte.agisci !== 'function') {
    throw new TypeError('eseguiCompito: servono le porte guarda, chiedi, agisci'); // errore di chi monta il ciclo, prima di partire
  }
  const adesso = typeof porte.adesso === 'function' ? () => { try { return Number(porte.adesso()) || 0; } catch { return 0; } } : () => Date.now();
  const emetti = (nome, dati) => { try { if (typeof porte.emetti === 'function') porte.emetti(nome, dati); } catch { /* un evento perso non ferma il ciclo */ } };
  const lim = { ...LIMITI_PREDEFINITI, ...limiti };
  // il modo è dell'ospite (Hermes tools_config.py:362: il fondo è del motore cua-driver); mai nullo negli eventi
  const modo = MODI.has(porte.modo) ? porte.modo : 'sottofondo';
  // guardia: accesa solo con `true` esatto; l'orologio suo dà NaN quando la porta fallisce (mai lo 0 del ciclo: un sì preso con l'orologio
  // rotto varrebbe per sempre), e la regola pura con NaN chiede di nuovo
  const guardiaAccesa = guardia !== null && typeof guardia === 'object' && guardia.accesa === true;
  const elencoDellaGuardia = guardiaAccesa ? elencoGuardia(guardia.aggiunti) : [];
  const elencoAppDellaGuardia = guardiaAccesa ? elencoAppGuardia(guardia.appAggiunte) : [];
  let statoGuardia = STATO_GUARDIA_VUOTO;
  // al più due carte di fila senza un'azione fatta in mezzo (schermo che resta spento, sito che cambia da solo): alla terza ci si ferma
  let carteGuardiaDiFila = 0; let azioniAlSiGuardia = -1;
  const oraDellaGuardia = () => {
    try { const v = typeof porte.adesso === 'function' ? Number(porte.adesso()) : Date.now(); return v > 0 ? v : NaN; } catch { return NaN; }
  };
  // le app «di passaggio» (tendina, tastiera, la carta di TALOS) con le aggiunte di chi monta il ciclo (la tastiera attiva, il processo)
  const passaggioDellaGuardia = guardiaAccesa ? elencoPassaggio(guardia.passaggio) : [];
  // Variante A (owner 04/11): il sì è UNO per compito (catena SPID compresa) e sostituisce il registro per sito (O2). `statoGuardia`
  // dice soltanto dove si è (sito e app); la data del sì sta qui
  let siDelCompito = null;
  // D7 (owner 04/11): una pagina di cassa che le protezioni riconoscono entra nella guardia; letta una volta per schermata
  const casse = new WeakMap();
  const cassaDi = (s) => {
    if (!guardiaAccesa || !s || typeof s !== 'object') return false;
    if (!casse.has(s)) casse.set(s, eUnaCassa(s));
    return casse.get(s);
  };
  const valutaGuardia = (s, origine, cassa) => passoGuardia({ accesa: guardiaAccesa, origine, app: s?.app ?? null, elenco: elencoDellaGuardia,
    elencoApp: elencoAppDellaGuardia, stato: { ...statoGuardia, siAl: siDelCompito }, adesso: oraDellaGuardia(),
    schermoSpento: s?.schermoSpento === true, passaggio: passaggioDellaGuardia, cassa });
  const guardiaDi = (s) => valutaGuardia(s, origineWebDi(s), cassaDi(s));
  // D3 (owner 04/11): l'elemento dentro un riquadro di un sito delicato (un iframe di pagamento) accende la guardia per quell'azione.
  // Limite dichiarato: un clic a coordinate su un'altra finestra non porta l'origine del riquadro
  const guardiaPerAzione = (s, bersaglio) => {
    const o = bersaglio && typeof bersaglio === 'object' ? bersaglio.origine : null;
    const h = o ? hostDi(o) : null;
    return h !== null && sitoDelicato(h, elencoDellaGuardia) ? valutaGuardia(s, o, false) : guardiaDi(s);
  };
  // la riga della guardia, da sola (la carta «Sto guardando») o dentro un'altra carta (protezione, luogo nuovo): una domanda sola
  const rigaDellaGuardia = (g) => ({ sito: g.sito, perche: g.motivo, rinnovo: 'ogni-5-minuti-di-azioni', ...(g.genere === 'app' ? { genere: 'app' } : {}) });
  // la guardia da chiedere per QUESTA azione: `chiedi` sempre (orologio, schermo spento); dentro senza sì fresco solo se l'azione cambia qualcosa
  const guardiaDaChiedere = (g, azione, bersaglio, v) => (g.esito === 'chiedi'
    || (g.esito === 'dentro' && g.fresco !== true && cambiaQualcosa(azione, bersaglio, v, politica, piano)) ? g : null);
  // il «Sto guardando» dato: il sì del compito, il posto con l'app (D2). Sul PC il sì su una pagina di cassa vale come sì T2 del
  // pagamento, legato a origine, pagina e importi (owner 04/11); sul telefono il pagamento resta fermo (Mobile). false: orologio rotto
  const segnaSiDellaGuardia = (g, s, azione) => {
    const ora = oraDellaGuardia();
    if (!Number.isFinite(ora)) return false;
    siDelCompito = ora;
    statoGuardia = siDellaPersona(g.sito, ora, s?.app ?? null);
    azioniAlSiGuardia = misure.azioni;
    emetti(EVENTI.guardia, { passo: n, sito: g.sito, motivo: g.motivo, fase: 'si', ...(g.genere === 'app' ? { genere: 'app' } : {}) });
    storia.push(`passo ${passi}: ${g.genere === 'app' ? 'app' : 'sito'} delicat${g.genere === 'app' ? 'a' : 'o'} ${g.sito}, la persona guarda`);
    if (politica?.piattaforma !== 'telefono' && cassaDi(s) && importiDi(s) !== '' && !siAttivi.some((e) => e.daCassa && e.pagina === paginaDi(s))) {
      const e = ricordaSi({ protezione: 'pagamento', motivo: null }, s, azione ?? { tipo: 'guardia' });
      e.daCassa = true;
      storia.push(`passo ${passi}: il sì alla cassa vale come conferma del pagamento di questa pagina`);
    }
    return true;
  };
  // la carta «Sto guardando» (decisione 145): null se la persona guarda e il sì ha una data, altrimenti il motivo con cui chiudere.
  // La chiamano la cima del giro (orologio, schermo spento) e il punto subito prima di un'azione che cambia qualcosa (variante A).
  const cartaDellaGuardia = async (g, s, azione = null) => {
    carteGuardiaDiFila = misure.azioni === azioniAlSiGuardia ? carteGuardiaDiFila + 1 : 0;
    if (carteGuardiaDiFila >= 2) return 'guardia';
    const genere = g.genere === 'app' ? { genere: 'app' } : {};
    emetti(EVENTI.guardia, { passo: n, sito: g.sito, motivo: g.motivo, fase: 'chiedi', ...genere });
    if (typeof porte.chiediPersona !== 'function') return 'guardia';
    const cassa = cassaDi(s) ? datiCassa(s) : null;
    if (cassa && stessaRiserva(identitaCassa(s))) cassa.resta = Math.round((cassa.resta + cassa.totale.importo) * 100) / 100;
    if (cassa && fuoriTetto(cassa)) {
      await aspettandoLaPersona(() => chiediAllaPersona({ motivo: 'conferma', protezione: 'pagamento',
        ...cassa, bloccato: true })).catch(() => {});
      return 'acquisto-bloccato';
    }
    const r = await aspettandoLaPersona(() => conTetto((segnale) => porte.chiediPersona({ motivo: 'guardia', tipo: 'guardia', ...rigaDellaGuardia(g),
      ...cassa }, segnale),
      lim.msAttesaPermesso, lim.msAnnullamento));
    if (r.scaduto) return 'attesa-scaduta';
    if (r.errore) return DOMANDA_NON_MOSTRATA; // la carta non si è potuta mostrare: come le altre carte (ccd9)
    if (r.v !== 'si') return 'pulsante-ferma';
    if (!segnaSiDellaGuardia(g, s, azione)) return 'guardia'; // orologio illeggibile: il sì non si può datare
    return null;
  };
  // D6 (owner 04/11): una risposta a un'altra carta rinnova il sì della guardia SOLO se data sullo schermo pilotato (la porta lo dice);
  // dal telefono, o senza la porta, no. Vale qualunque risposta: la persona era davanti allo schermo. Rinnova, non crea
  const sulloSchermo = () => { try { return typeof porte.rispostaSulloSchermo === 'function' && porte.rispostaSulloSchermo() === true; } catch { return false; } };
  const rinnovaSiDelCompito = () => {
    if (!guardiaAccesa || !Number.isFinite(siDelCompito)) return;
    const ora = oraDellaGuardia();
    if (Number.isFinite(ora) && ora >= siDelCompito) siDelCompito = ora;
  };
  const chiediAllaPersona = async (q, segnale) => {
    const r = await porte.chiediPersona(q, segnale);
    if ((!porte.liveSteering || !obsoleto()) && q?.motivo !== 'guardia' && sulloSchermo()) rinnovaSiDelCompito();
    return r;
  };
  const contesto = { piano, sospetto: false };
  let citazione, ordinale, destinatario, cartellaNominata, metodoNominato;
  function leggiRichiesta(testoDellaPersona) {
    contesto.richiesta = intenzioniDallaFrase(testoDellaPersona);
    contesto.testoDellaPersona = String(testoDellaPersona ?? ''); citazione = contesto.testoDellaPersona.slice(0, 80); contesto.gesto = gestoUnico(contesto.testoDellaPersona);
    ordinale = leggiOrdinale(testoDellaPersona);
    destinatario = nomeNellaFrase(testoDellaPersona, 'destinatario');
    cartellaNominata = nomeNellaFrase(testoDellaPersona, 'cartella');
    metodoNominato = nomeNellaFrase(testoDellaPersona, 'metodo');
    return tettoDallaFrase(testoDellaPersona);
  }
  let tetto = leggiRichiesta(testoDellaPersona);
  const originale = String(testoDellaPersona ?? '');
  let fonteTetto = tetto ? 'frase' : null;
  const registro = porte.registroConsegna;
  let ultimoPagamento = null; let invio = false;
  const ricevuteViste = new Set();
  let incerto = false;
  const revisione = () => porte.revisione?.() ?? 0;
  let versione = 0;
  const obsoleto = () => revisione() !== versione;
  let speso = 0; let ultimoSottoTetto = null; const spese = [];
  /* Secondo giro (revisore A, 5a): in cassa ogni conferma è un pagamento («Avanti», «Continua»), ma non paga per forza. Sotto il tetto la
     sua cifra si RISERVA (conta per il tetto, come Hermes che prenota la spesa prima della chiamata, tools/mcp_tool_costs.py:175-191) e si
     segna fra i pagati solo quando parte l'azione che paga quella stessa cifra sullo stesso sito («Paga ora»): niente carta in più per
     «Paga ora» dopo «Avanti», e la storia non dice mai «pagati» per un passo che non ha pagato. La riserva resta nel tetto fino alla
     fine del compito: se «Avanti» avesse pagato davvero, il tetto non si supera. */
  let riserva = null;
  // chi ha deciso ogni azione delicata (Frontend): 'frase' | 'tocco-posso' | 'si-carta' | 'serie' | 'permesso'
  const fonteVoce = { pagare: 'frase', inviare: 'frase', cancellare: 'frase' }; const decisioni = [];
  // C10 (revisione PR19): ogni confronto di domini del ciclo passa da `dominioSotto`, che non accetta un suffisso pubblico come sito
  const nelPianoDi = (s) => (piano?.domini ?? []).some((x) => luogoCoperto(s?.dominio, x)); // B-3: accounts.google.com non è «Google»
  // l'ordinale vale finché non è stato rispettato UNA volta su una lista (verifica del Mobile V3): «apri il primo contatto» non
  // impone «il primo» anche ai messaggi dentro quella chat
  const partenza = adesso();
  let fermo = 0; // millisecondi passati ad aspettare la persona: l'orologio dei tetti è fermo (Mobile)
  const storia = []; const protezioni = [];
  let passi = 0; let fallimenti = 0; let n = 0;
  // giro 2 (Performance R1): (a) gli «elemento non trovato» del compito, che una riuscita non azzera; (b) la schermata letta PRIMA di un
  // clic al buio riuscito: la lettura dopo dice se l'ha cambiata, e solo allora i fallimenti di fila si azzerano
  let nonTrovati = 0; let buio = null;
  // giro 3 (Performance N1): i «non trovato» che una cattura vicina può perdonare, perché l'elemento stava solo arrivando; e (N2) quante
  // volte ogni azione è fallita sullo stesso elemento in questo compito
  const daPerdonare = []; const schermiPerdonati = new Set(); const falliteSu = new Map();
  let dopoRiuscita = false; let testiDopoAzione = ''; let refRiuscito = null; // cinque cure (8d): i testi letti dopo l'ultima azione riuscita che fa avanzare, e su quale elemento
  /* Giro 4 (8c del controllore, ALTA): il conto di un elemento riparte quando il compito ha cambiato qualcosa dal suo ultimo fallimento:
     un'azione riuscita che riempie, sceglie o preme un elemento, mai fatta prima nel compito. «Salva» spento finché mancano tre campi,
     rifiutato tre volte NON di fila con un campo riempito in mezzo, chiudeva un compito sano con `elemento-non-risponde`. Lo schermo che
     cambia da solo (un titolo animato, un orologio, la lista che scorre) non conta: con lui S8, S9 e «Carica altri» tornavano a 20. */
  const progressiVisti = new Set(); let progressi = 0; const perElemento = new Map();
  /* Giro 3, punto 2 (decisione 375: mai venti carte per la stessa finestra): il sì dato a un clic SENZA bersaglio vale per gli altri clic
     senza bersaglio finché a schermo ci sono le STESSE finestre di conferma. «Stesse» si misura: stessa app o stesso sito (`origineDi`),
     stesso titolo della finestra (`paginaDi`), stessa `improntaDeiDialoghi` (titoli e testi delle finestre di conferma, senza i
     riferimenti degli elementi, che cambiano a ogni lettura), stessa protezione con lo stesso motivo e la stessa prova. La prima cattura
     che non le mostra più uguali lo cancella (`guarda`): un dialogo chiuso e riaperto chiede di nuovo. Mai per un pagamento (owner
     02/11), mai dopo un sospetto nato più tardi, mai oltre una pausa. Come Hermes, dove un permesso ha una chiave e una durata
     (tools/computer_use/tool.py:34 e :382-401, `cua:<azione>:<modo>`, once/session/always), e Codex, che richiede solo se la chiave
     dell'azione cambia (codex-rs/core/src/tools/sandboxing.rs:66-97, `with_cached_approval`). */
  let siDialogo = null;
  // lo schermo è già quello: ogni cattura passa da `guarda`, che cancella il sì appena app, titolo o finestre di conferma cambiano
  /* Giro 4 (F2 e punto 6): il sì ricordato copre al più USI_DEL_SI_RICORDATO azioni dopo quella della carta, e lo stesso OGGETTO: un
     invio lo stesso destinatario letto a schermo (illeggibile: lo schermo intero immutato); un pagamento (solo dove la politica dà una
     carta per pagamento) lo stesso pagamento = schermo intero immutato, stessa cifra, stessi importi, stesso destinatario. */
  const serveLAlbero = (d) => d.protezione === 'pagamento' || (d.protezione === 'invio' && d.destinatario === null);
  const stessoOggetto = (d, s) => (d.protezione === 'invio' && d.destinatario !== null ? d.destinatario === destinatarioDelSi(s) : true)
    && (d.protezione !== 'pagamento' || (d.totale === chiaveTotale(s) && d.importi === importiDi(s) && d.destinatario === destinatarioDelSi(s)))
    && (!serveLAlbero(d) || d.albero === alberoDi(s));
  const siDelDialogo = (v, s) => (siDialogo && v.protezione === siDialogo.protezione && v.motivo === siDialogo.motivo && v.prova === siDialogo.prova
    && !(contesto.sospetto && !siDialogo.sospetto) && siDialogo.usi < USI_DEL_SI_RICORDATO
    // invii in lotto (B2): un invio conta anche gli usi mirati dello stesso sì (al buio e mirati insieme: 3 dopo la carta)
    && (v.protezione !== 'invio' || siDialogo.voce.azioni.length <= USI_DEL_SI_RICORDATO) && stessoOggetto(siDialogo, s) ? siDialogo : null);
  const misure = { richieste: 0, catture: 0, azioni: 0, azioniFallite: 0, azioniRitentate: 0, msModello: 0, msAiutante: 0, msAttesa: 0 };
  const rifiuti = new Map();
  const siAttivi = []; const conferme = []; // T2: i sì validi adesso, e tutti quelli dati (per l'esito finale)
  let noMiste = 0; // S-5: i «no» alla carta del pulsante illeggibile, per compito; al secondo ci si ferma
  const siValido = (v, s, bersaglio, azione) => {
    if (v.protezione === 'cancellazione') return null;
    // un'azione che non si sa valutare non ha un'operazione da aprire: il sì vale per lei sola (C5, S-5)
    if (v.protezione === null) return null;
    // il sì alla cassa della guardia (variante A, PC) vale per il pulsante che paga quell'importo su quella pagina, una volta
    // invii in lotto (B2): per un invio conta l'oggetto (pagina e destinatario), non il modo: un clic al buio e «Invia», Ctrl+Invio e
    // «Invia» sulla stessa bozza sono lo stesso sì, col tetto comune (prima una carta doppia subito dopo il sì)
    // cura del rosso (R1): fra i soli modi di premere «Invia» (`premeInvia`); un invio d'altro tipo vuole il suo sì
    return siAttivi.find((e) => e.protezione === v.protezione && (e.motivo === v.motivo || e.daCassa === true || (v.protezione === 'invio' && e.premeInvia === true && premeInvia(v.motivo, azione))) && e.origine !== null
      && e.origine === origineDi(s) && e.pagina !== null && e.pagina === paginaDi(s)
      && (v.protezione !== 'pagamento' || (e.importi !== '' && e.importi === importiDi(s) && e.totale !== '' && e.totale === chiaveTotale(s)
        && e.cassa === identitaCassa(s) && !pagaNudo(bersaglio, v) && (e.daCassa === true || confermaDelloStessoPagamento(bersaglio))))
      // un invio vale solo verso lo STESSO destinatario letto a schermo; se il destinatario non si legge, ogni invio chiede (Mobile)
      && (v.protezione !== 'invio' || (e.destinatario !== null && e.destinatario === destinatarioDelSi(s)))
      // secondo giro (R1, 5j): lo stesso posto (lo stesso campo di chat, lo stesso pulsante)
      && (v.protezione !== 'invio' || stessoPosto(e.dove ?? null, doveDelSi(v, azione, s, bersaglio)))
      // giro ultimo: come il sì della finestra, al più USI_DEL_SI_RICORDATO invii dopo quello della carta (`azioni` = la carta + gli usi;
      // `disfaConti` toglie l'uso di un'azione che non parte). Prima 20 invii mirati, a parole o da tastiera, costavano una carta
      && (v.protezione !== 'invio' || e.azioni.length <= USI_DEL_SI_RICORDATO)
      // invii in lotto (B1): il sì della domanda unica copre ESATTAMENTE gli invii elencati, una volta ciascuno: mai altri dopo
      && !(v.protezione === 'invio' && e.daLotto === true)
      && !(contesto.sospetto && !e.sospetto)) ?? null;
  };
  // il sì apre un'operazione: vale per le azioni dopo con la stessa protezione, sulla stessa pagina (T2, Mobile)
  const ricordaSi = (v, s, azione, bersaglio = null) => {
    const nuovo = { protezione: v.protezione, motivo: v.motivo, origine: origineDi(s), pagina: paginaDi(s), importi: importiDi(s), totale: chiaveTotale(s),
      destinatario: destinatarioDelSi(s), sospetto: contesto.sospetto, passo: n, azioni: [tipoDi(azione)], premeInvia: v.protezione === 'invio' && premeInvia(v.motivo, azione),
      cassa: v.protezione === 'pagamento' ? identitaCassa(s) : null, dove: doveDelSi(v, azione, s, bersaglio) };
    siAttivi.push(nuovo); conferme.push(nuovo);
    return nuovo;
  };
  const consumaSi = (e) => { const k = siAttivi.indexOf(e); if (k >= 0) siAttivi.splice(k, 1); };
  // lasciare la pagina o l'origine chiude l'operazione
  const lasciaPagina = (s) => { for (const e of [...siAttivi]) if (e.origine !== origineDi(s) || e.pagina !== paginaDi(s)) consumaSi(e); };

  const recupero = porte.recupero;
  recupero?.orologio(adesso, lim.millisecondi);
  const trascorso = () => recupero ? recupero.tempo() : adesso() - partenza - fermo;
  // la presa della persona si annuncia all'inizio e alla fine (Frontend: pillola «Non guardo lo schermo finché non riprendi»)
  let ultimaAttesaMs = null; let ultimaAssenza = null; let ultimoDispositivo = null;
  // dove il cursore annunciato si è fermato l'ultima volta: la partenza del volo dopo
  let ultimoPunto = null;
  const aspettandoLaPersona = async (fn) => {
    const t0 = adesso();
    recupero?.attesa(true);
    emetti(EVENTI.pausa, { motivo: 'persona', fase: 'inizio' });
    try { return await fn(); } finally {
      recupero?.attesa(false);
      const d = adesso() - t0; fermo += d; misure.msAttesa += d; ultimaAttesaMs = d;
      emetti(EVENTI.pausa, { motivo: 'persona', fase: 'fine' });
    }
  };
  // P07-ter. La carta dell'invio vale per QUESTO messaggio. Scena 06 in modo Normale, anche col destinatario cambiato (avviso e
  // «Faccio io» restano); scena 19 solo in Accesso pieno. «Faccio io» lascia la mano alla persona senza inviare. Ogni errore: niente invio.
  let invioCambiato = null;
  // P12 (ALTO-2): il legame del sì in corso e la sola ripetizione ammessa (stessa azione, subito, dopo la carta nuova).
  let legameSi = null; let siPronto = null;
  const INVIO_LIBERO = Object.freeze(['procedi', 'procedi-e-segna']);
  const rispostaInvio = async (rev, r) => {
    const pieno = rev.pieno === true;
    let x = null; let esito = null;
    try { x = await aspettandoLaPersona(() => rev.chiedi({ card: { ...r.card, fullAccess: pieno }, scena: pieno ? '19' : '06', approvalToken: r.approvalToken })); } catch { x = null; }
    try { esito = x && typeof x === 'object' ? rev.revisione.rispondi(x) : null; } catch { esito = null; }
    if (esito?.ok === true && esito.status === 'authorized') return 'si';
    if (esito?.ok === true && esito.handoff === true) { try { rev.lasciaLaMano?.(); } catch { /* ferma comunque */ } return 'faccio-io'; }
    try { rev.revisione.ferma(); } catch { /* niente invio comunque */ }
    return 'invio-annullato';
  };
  // P08-a: una risposta della porta fuori dalla lista chiusa ferma il giro; una promessa rifiutata non resta appesa.
  const muta = (x) => { try { if (typeof x?.then === 'function') x.then(null, () => {}); } catch { /* resta sconosciuta */ } return x; };
  const rivediInvio = async (rev, s, v, azione, bersaglio) => {
    let d = 'ferma';
    try { d = muta(rev.decidi(v.decisione, { sospetto: contesto.sospetto === true })); } catch { d = 'ferma'; }
    if (d === 'ferma') return 'ferma';
    // «libero» solo per i valori esatti che decisioneInvio lascia passare; la carta solo per 'chiedi'; il resto non invia.
    if (INVIO_LIBERO.includes(d)) return 'libero';
    if (d !== 'chiedi') return 'revisione-risposta-sconosciuta';
    // P12: un sì ancora aperto vale solo per la ripetizione subito dopo la carta nuova, della stessa azione legata; ogni altro lo annulla.
    const legame = legameDellInvio(s, v, azione, bersaglio);
    const pronto = siPronto; siPronto = null; legameSi = null;
    let aperto = false;
    try { aperto = rev.revisione.stato().status === 'authorized'; } catch { return 'invio-annullato'; }
    if (aperto) {
      if (pronto && legame && pronto.n === n && pronto.chiave === chiaveDelLegame(legame)) { legameSi = legame; return 'si'; }
      try { rev.revisione.ferma(); } catch { /* niente invio comunque */ }
    }
    let m = null; let r = null;
    try { m = await rev.leggi(s); } catch { m = null; }
    try { r = rev.revisione.richiedi(legame && m && typeof m === 'object' ? { ...m, target: legame } : m); } catch { r = { ok: false, reason: 'error' }; }
    if (r?.ok !== true) {
      if (['hidden', 'incomplete', 'error'].includes(r?.reason)) { try { rev.rifiuto?.('hidden'); } catch { /* niente invio comunque */ } return 'invio-nascosto'; }
      return r?.reason === 'uncertain' ? 'invio-incerto' : 'invio-annullato';
    }
    if (!legame) { try { rev.revisione.ferma(); } catch { /* niente invio comunque */ } return 'invio-non-legato'; }
    legameSi = legame;
    return rispostaInvio(rev, r);
  };
  const controlloInvio = async (rev, segnale, azione, v) => {
    let m = null; let p = null; let ora = null;
    try {
      const fresco = await porte.guarda(segnale);
      m = fresco && !controlloSchermo(fresco) && !obsoleto() ? await rev.leggi(fresco) : null;
      ora = m ? legameDellInvio(fresco, v, azione, null) : null;
    } catch { m = null; }
    if (!m) return 'invio-non-verificato';
    // P12: l'elemento cliccato e la sua finestra devono essere quelli della carta, altrimenti niente invio.
    if (!legameSi || !ora || chiaveDelLegame(ora) !== chiaveDelLegame(legameSi) || m === null || typeof m !== 'object') {
      try { rev.revisione.ferma(); } catch { /* niente invio comunque */ }
      return 'invio-cambiato';
    }
    try { p = muta(rev.revisione.primaDellInvio({ ...m, target: legameSi })); } catch { p = null; }
    if (p?.ok === true) return true;
    if (p?.reason === 'changed' && p.card) { invioCambiato = p; return 'invio-cambiato'; }
    if (p?.reason === 'expired') return 'invio-scaduto';
    return 'invio-non-verificato';
  };
  // ⛔ La strozzatura: ogni uscita passa da qui, quindi non esiste un'uscita muta (pilota del telefono, 13/08).
  const chiudi = (esito, motivo, extra = {}) => {
    const stop = fermoDallaPersona();
    // Una carta che la nuova revisione ha ritirato non è un rifiuto.
    // Un vero Stop e una consegna incerta hanno sempre precedenza.
    if (recupero && !stop && motivo === 'pulsante-ferma' && porte.cartaRitirata?.() && obsoleto() && !registro?.pendente()) return { ripianifica: true };
    if (stop && motivo !== stop) { esito = 'fermato'; motivo = stop; extra = { inCorsoAlFermo: extra.inCorsoAlFermo, stopAcknowledged: extra.stopAcknowledged }; }
    if (porte.pagamento && incerto) {
      porte.pagamento('uncertain');
      extra = { ...extra,paymentStatus:'uncertain',nonRiprovare:true,verificato:null };
    }
    // le azioni fatte sotto ogni sì, col passo in cui è stato dato (Mobile, T2)
    if (motivo === 'mano-della-persona' && porte.manoFisica?.()) {
      esito = 'pausa';
      ultimoDispositivo = porte.dispositivo?.() ?? null;
    }
    const sottoISi = conferme.map((e) => ({ passo: e.passo, protezione: e.protezione, azioni: [...e.azioni] }));
    // Frontend (03/11): con che cosa la persona ha preso il computer, perché l'aiutante manca, quanto si è aspettato. Solo aggiunte.
    const dettagli = { dispositivo: motivo === 'mano-della-persona' ? ultimoDispositivo : null, assenza: motivo === 'aiutante-assente' ? ultimaAssenza : null,
      attesaMs: motivo === 'attesa-scaduta' ? ultimaAttesaMs : null };
    const fine = { esito, motivo, passi, millisecondi: trascorso(), protezioni, storia, verificato: null, causa: null, conferme: sottoISi,
      decisioni: decisioni.map((x) => ({ ...x })), spese: spese.map((x) => ({ ...x })), ...dettagli, ...extra };
    fine.outcome = esitoDelCompito(fine);
    if (fine.outcome === 'cancelled') fine.stopAcknowledged = fine.stopAcknowledged !== false && porte.inputInCorso?.() !== true;
    emetti(esito === 'pausa' ? EVENTI.pausa : esito === 'fermato' ? EVENTI.fermato : EVENTI.esito, {
      outcome: fine.outcome, stopAcknowledged: fine.stopAcknowledged, inCorsoAlFermo: fine.inCorsoAlFermo,
      ...(fine.paymentStatus && { paymentStatus:fine.paymentStatus }),
      esito, motivo, passi, millisecondi: fine.millisecondi, protezioni: protezioni.length, verificato: fine.verificato, conferme: sottoISi,
      decisioni: fine.decisioni, spese: fine.spese, dispositivo: fine.dispositivo, assenza: fine.assenza, attesaMs: fine.attesaMs, modo,
      // perché si è fermato davanti a pagare/inviare/cancellare: 'sospetto' | 'non-chiesto' | 'politica'; 'ForegroundRestricted' col primo piano negato
      causa: fine.causa,
      nonRiprovare: fine.nonRiprovare === true, app: fine.app ?? null, ...(fine.fattoInLocale === true && { fattoInLocale: true }), // CU-V1e: solo quando c'è, l'esito di sempre resta identico // giudice v3175: la bolla dice quale app Windows tiene dietro
      // campi di Performance (contratto §8): null = non misurato, mai assenti
      richieste: misure.richieste, catture: misure.catture, azioni: misure.azioni, azioniFallite: misure.azioniFallite,
      azioniRitentate: misure.azioniRitentate, msModello: misure.msModello, msAiutante: misure.msAiutante, msAttesa: misure.msAttesa,
      tokenIngresso: null, tokenInCache: null, tokenUscita: null, tokenImmagine: null, tokenAlbero: null,
    });
    return fine;
  };
  const segnaProtezione = (azione, v, decisione) => {
    const riga = { passo: n, tipo: tipoDi(azione), protezione: v.protezione, motivo: v.motivo, prova: v.prova, decisione };
    protezioni.push(riga);
    emetti(EVENTI.protezione, riga);
  };
  // la riga «Posso» cambia i permessi a compito in corso: si legge prima di ogni valutazione; vale solo `=== true` (verso sicuro), e
  // una porta che lancia toglie tutto. Il sospetto resta del ciclo: la riga non lo spegne.
  const aggiornaRichiesta = () => {
    if (typeof porte.richiestaAggiornata !== 'function') return;
    let r = null;
    try { r = porte.richiestaAggiornata(); } catch { r = null; }
    if (r === undefined) return; // la riga non c'è (nessuna intenzione all'inizio): valgono le parole della persona
    const ok = r !== null && typeof r === 'object';
    const dopo = { pagare: ok && r.pagare === true, inviare: ok && r.inviare === true, cancellare: ok && r.cancellare === true };
    const prima = contesto.richiesta;
    // il tetto della riga: abbassarlo o toglierlo vale sempre, alzarlo è un tocco della persona (Frontend); se la riga non lo nomina, resta
    const tettoPrima = tetto;
    if (ok && Object.hasOwn(r, 'tetto')) { tetto = tettoValido(r.tetto); if (JSON.stringify(tetto) !== JSON.stringify(tettoPrima)) fonteTetto = tetto ? 'tocco-posso' : null; }
    const tettoCambiato = JSON.stringify(tetto) !== JSON.stringify(tettoPrima);
    if (dopo.pagare !== prima.pagare || dopo.inviare !== prima.inviare || dopo.cancellare !== prima.cancellare || tettoCambiato) {
      emetti(EVENTI.permessi, { passo: n, prima: { ...prima, tetto: tettoPrima }, dopo: { ...dopo, tetto } });
    }
    for (const k of ['pagare', 'inviare', 'cancellare']) if (dopo[k] && !prima[k]) fonteVoce[k] = 'tocco-posso';
    contesto.richiesta = dopo;
  };
  // il sospetto prima di tutto (Frontend): con istruzioni sospette accendere la voce non servirebbe, quindi la scheda non lo propone
  const causaDi = (v) => {
    const voce = VOCE_DELLA_PROTEZIONE[v?.protezione];
    if (!voce) return null;
    if (contesto.sospetto) return 'sospetto';
    return contesto.richiesta?.[voce] === true ? 'politica' : 'non-chiesto';
  };
  // decisione 237: nel luogo ricordato vale la politica di «Consenti sempre» (l'elenco si rilegge prima di ogni controllo: tolto, torna Normale)
  const politicaDi = (schermata) => (politicaLuoghiRicordati && eRicordato(luogoCorrente(schermata)) ? politicaLuoghiRicordati : politica);
  const valutaOra = (azione, bersaglio, schermata) => { aggiornaRichiesta(); return valuta({ azione, bersaglio, schermata, politica: politicaDi(schermata), contesto }); };
  const fermoDallaPersona = () => { try { const f = typeof porte.fermato === 'function' ? porte.fermato() : null; return FERMI_DELLA_PERSONA.has(f) ? f : null; } catch { return 'pulsante-ferma'; } };
  // moto ridotto: solo `true` esatto, o una funzione che dà `true`; una porta rotta vale «no» (il volo resta, il clic non cambia)
  const motoRidotto = () => {
    try { return typeof porte.motoRidotto === 'function' ? porte.motoRidotto() === true : porte.motoRidotto === true; } catch { return false; }
  };
  const attesa = (ms, segnale) => (typeof porte.attendi === 'function'
    ? Promise.resolve().then(() => porte.attendi(ms, segnale)).catch(() => {})
    : new Promise((ok) => {
      // un gestore con nome: la fetta finita lo stacca, o 17 ascoltatori restano sul segnale del passo fino al clic (revisione 05/11, difetto 5)
      const via = () => { clearTimeout(t); ok(); };
      const t = setTimeout(() => { segnale?.removeEventListener?.('abort', via); ok(); }, ms);
      segnale?.addEventListener?.('abort', via, { once: true });
    }));
  // il volo del cursore a fette corte: lo Stop della persona e il tetto del passo si sentono entro una fetta. null = arrivato
  const volo = async (ms, segnale) => {
    if (!(ms > 0)) return null;
    for (let resto = ms; resto > 0; resto -= FETTA_DEL_VOLO_MS) {
      if (segnale?.aborted) return 'tempo';
      if (recupero && obsoleto()) return null;
      const f = fermoDallaPersona(); if (f) return f;
      await attesa(Math.min(FETTA_DEL_VOLO_MS, resto), segnale);
    }
    if (segnale?.aborted) return 'tempo';
    return fermoDallaPersona();
  };
  const guarda = async () => {
    const t0 = adesso();
    const r = await conTetto((segnale) => porte.guarda(segnale), lim.msPerPasso, lim.msAnnullamento);
    misure.catture += 1; misure.msAiutante += adesso() - t0;
    if (!r.v || typeof r.v !== 'object') return null;
    // l'aiutante che sa perché manca lo dice (Frontend 03/11): lo schermo ne trae il rimedio giusto
    if (ASSENZE.has(r.v.assenza)) { ultimaAssenza = r.v.assenza; return null; }
    // qui e non a ogni lettura: valgono così tutti i punti che rileggono lo schermo. Un sospetto portato dall'ospite resta il suo.
    let zoneGuscio = [];
    if (typeof porte.zoneDiTalos === 'function') {
      try { zoneGuscio = zoneDa(await porte.zoneDiTalos(r.v)); } catch { if (porte.attendiHud) return null; }
      if (porte.attendiHud && !zoneGuscio.length) return null;
    }
    const zone = [...zoneDa(r.v.zoneDiTalos), ...zoneGuscio];
    let v = { ...r.v, zoneDiTalos: zone };
    if (porte.pagamento && !incerto) for (const id of dettagliCassa(v).ordini) ricevuteViste.add(id);
    if (recupero && v.browser && !v.origineFresca) recupero.problema('origin');
    // gli elementi col centro sotto una finestra di TALOS si segnano: il modello sa che non sono raggiungibili
    if (zone.length && Array.isArray(v.elementi)) v.elementi = v.elementi.map((e) => (e && typeof e === 'object' && nellaZona(zone, centroDi(e)) ? { ...e, coperto: true } : e));
    // (b) la prima lettura dopo un clic al buio: schermo cambiato ⇒ il clic ha fatto qualcosa, i fallimenti di fila ripartono da zero
    if (buio !== null) { if (improntaDi(v) !== buio) fallimenti = 0; buio = null; }
    // giro 3, punto 2: il sì ricordato vale finché le finestre di conferma restano quelle; la prima lettura che le trova diverse lo chiude
    if (siDialogo && (origineDi(v) !== siDialogo.origine || paginaDi(v) !== siDialogo.pagina || improntaDeiDialoghi(v) !== siDialogo.dialoghi
      // giro 4: per un pagamento (e un invio dal destinatario illeggibile) il sì vale «finché lo schermo non cambia»: anche se poi torna uguale
      || (serveLAlbero(siDialogo) && alberoDi(v) !== siDialogo.albero))) siDialogo = null;
    /* Giro 3 (Performance N1): un «non trovato» nato DOPO un'azione dello stesso lotto (il suggerimento che compare un attimo dopo aver
       scritto, «Carica altri» che torna quando la pagina ha finito) si perdona se l'elemento è a schermo in una delle catture fino a
       quella della seconda richiesta al modello dopo lo sbaglio: stava arrivando, non mancava. Un riferimento che non compare mai
       (un nome sbagliato, vecchio) non si perdona e il tetto del compito resta. Selenium e Playwright fanno lo stesso con l'elemento
       non ancora pronto: si aspetta e si rilegge prima di chiamarlo errore.
       Un perdono per SCHERMO: se la cattura che perdonerebbe è uguale (albero letto: nomi e valori, senza riferimenti né immagine) a
       quella di un perdono già dato, il compito non sta avanzando (un elemento che lampeggia) e lo sbaglio resta. Misurato il
       10/11/2026: senza questa riga quel giro arrivava a 20 richieste e 41 catture; nelle scene vere (posta a cinque persone, negozio
       a otto pagine) ogni perdono ha il suo schermo, perché il campo o la lista sono andati avanti. */
    // cinque cure (8d): i testi semplici contano quando seguono un'azione riuscita che fa avanzare (la pagina del lettore è cambiata),
    // mai quando lo schermo cambia da solo (l'orologio): il lettore di 16 pagine chiudeva a 4
    if (dopoRiuscita) { testiDopoAzione = JSON.stringify((Array.isArray(v.elementi) ? v.elementi : []).filter((e) => e?.ruolo === 'testo').map((e) => e?.nome ?? null)); dopoRiuscita = false; }
    if (daPerdonare.length) {
      const visti = new Set((Array.isArray(v.elementi) ? v.elementi : []).map((e) => e?.ref));
      for (let k = daPerdonare.length - 1; k >= 0; k -= 1) {
        const p = daPerdonare[k];
        if (misure.richieste > p.richieste + 1) daPerdonare.splice(k, 1);
        else if (visti.has(p.ref)) {
          const albero = alberoStabileDi(v) + (p.ref === refRiuscito ? testiDopoAzione : ''); // giro ultimo: solo per l'elemento appena premuto
          if (!schermiPerdonati.has(albero)) { schermiPerdonati.add(albero); nonTrovati -= 1; } // giro 4: albero senza i testi (8d)
          daPerdonare.splice(k, 1);
        }
      }
    }
    if (v.sospetto) return v;
    const sospetto = rilevaSospetto(v);
    if (sospetto) v = { ...v, sospetto };
    return v;
  };
  const copertoDaTalos = (azione, bersaglio, s) => SPAZIALI.has(tipoDi(azione)) && puntiDellAzione(azione, bersaglio, s).some((p) => nellaZona(s?.zoneDiTalos ?? [], p));
  const leggiBersaglio = async (azione, s) => (typeof porte.bersaglio === 'function' ? (await porte.bersaglio(azione, s)) ?? null : null);
  // Giro 2 (Telefono D1, Performance R3): il modello legge solo le ultime righe della storia (attrezzo.mjs, `storia.slice(-8)`). Esito,
  // motivo e suggerimento stanno su UNA riga e il resto di un lotto su UNA riga: col lotto massimo il motivo non esce mai dalla vista.
  const annota = (azione, bersaglio, esito, motivo, extra = {}, suggerimento = null) => {
    storia.push(`passo ${passi}: ${tipoDi(azione)}${bersaglio?.nome ? ` «${String(bersaglio.nome).slice(0, 40)}»` : ''} → ${esito}${motivo ? ` (${motivo})` : ''}${suggerimento ? `. ${suggerimento}` : ''}`);
    emetti(EVENTI.passo, { n, fase: 'esito', tipo: tipoDi(azione), esito, motivo: motivo ?? null, modo: MODI.has(extra.modo) ? extra.modo : modo,
      processo: extra.processo ?? null, ...(extra.dispatch ? { dispatch: extra.dispatch } : {}), ...(CANALI.has(extra.canale) ? { canale: extra.canale } : {}) });
  };
  const segnaResto = (azioni, da, esito) => {
    const resto = azioni.slice(da);
    if (resto.length === 1) storia.push(`passo ${passi}: ${tipoDi(resto[0])} → ${esito}`);
    else if (resto.length > 1) storia.push(`passo ${passi}: azioni ${da + 1}-${azioni.length} del lotto (${tipiInBreve(resto)}) → ${esito}`);
  };
  const controlloSchermo = (s) => {
    // ⛔ La persona PRIMA di tutto, a ogni lettura: freno non armato = non si parte, freno perso = stop (contratto §7)
    if (s.frenoArmato !== true) return passi === 0 && n === 0 ? 'freno-non-armato' : 'freno-perso';
    if (FERMI_DELLA_PERSONA.has(s.fermato)) {
      if (s.fermato === 'mano-della-persona') ultimoDispositivo = DISPOSITIVI.has(s.dispositivo) ? s.dispositivo : null;
      return s.fermato;
    }
    return fermoDallaPersona();
  };

  // T1 (regola 17): UNA carta all'inizio coi luoghi del compito e la riga «Posso», solo se chi monta il ciclo ha la porta (permesso
  // Normale); un luogo nuovo a metà compito chiede solo per quello (condizione del Desktop). Il sì non copre il pagamento (owner 02/11).
  /* Cura urgente del 27/11 (riga 241, sessione cb3997a0): ogni dominio dei luoghi (piano, ricordati, schermata) passa da `dominioCanonico`, così
     la carta, il controllo e la memoria di «Consenti sempre» parlano dello STESSO nome; ciò che non è un dominio («c», la barra in modifica)
     non è un luogo: prima tornava sulla carta a ogni passo (`dominioSotto('c','c')` è falso) e «sempre» non si salvava mai. */
  const canonici = (x) => nomiDa(x).map(dominioCanonico).filter(Boolean);
  const consentiti = { domini: new Set(canonici((piano?.domini ?? []).map((d) => String(d)))), app: new Set((piano?.app ?? []).map((a) => String(a))) };
  const chiediConsenso = async (domanda) => {
    const r = await aspettandoLaPersona(() => conTetto((segnale) => porte.consensoDelCompito(domanda, segnale), lim.msAttesaPermesso, lim.msAnnullamento));
    return r.scaduto ? 'scaduta' : (r.errore ? 'errore' : (r.v === 'si' || r.v === 'sempre' ? r.v : 'no'));
  };
  // «Consenti sempre» (owner 03/11): l'elenco lo tiene chi monta il ciclo; qui si legge e, a un «sempre», si chiede di salvarlo
  const ricordati = { domini: new Set(canonici(luoghiRicordati?.domini)), app: new Set(nomiDa(luoghiRicordati?.app)) };
  const eRicordato = (l) => (l?.dominio ? [...ricordati.domini].some((v) => luogoCoperto(l.dominio, v)) : Boolean(l?.app) && l.browser !== true && ricordati.app.has(l.app));
  const ricorda = async ({ domini: grezzi = [], app = [] }) => {
    const domini = canonici(grezzi);
    for (const d of domini) ricordati.domini.add(d);
    for (const a of app) ricordati.app.add(a);
    if (typeof porte.ricordaLuoghi !== 'function') return;
    try {
      const r = await conTetto((segnale) => porte.ricordaLuoghi({ domini, app }, segnale), lim.msPerPasso, lim.msAnnullamento);
      storia.push(r.scaduto || r.errore ? 'elenco dei luoghi ricordati non salvato' : 'luoghi ricordati per i prossimi compiti');
    } catch { storia.push('elenco dei luoghi ricordati non salvato'); } // un elenco che non si salva non ferma il compito
  };
  // «togliere vale subito, aggiungere no» (Frontend, 03/11): `porte.luoghiRicordatiOra()` si rilegge prima di ogni controllo di un luogo e
  // può solo TOGLIERE; aggiunge soltanto l'ingresso del compito o un «sempre» dato qui. Che non risponda o lanci = elenco vuoto: la carta.
  const rileggiRicordati = async () => {
    if (typeof porte.luoghiRicordatiOra !== 'function') return;
    let ora = null;
    try {
      const r = await conTetto((segnale) => porte.luoghiRicordatiOra(segnale), lim.msPerPasso, lim.msAnnullamento);
      ora = r.v && typeof r.v === 'object' ? r.v : null;
    } catch { ora = null; }
    const d = new Set(canonici(ora?.domini)); const a = new Set(nomiDa(ora?.app));
    for (const v of [...ricordati.domini]) if (!d.has(v)) ricordati.domini.delete(v);
    for (const v of [...ricordati.app]) if (!a.has(v)) ricordati.app.delete(v);
  };
  // i luoghi consentiti SOLO perché ricordati (nessuna carta vista per loro): se la persona li toglie, la carta torna anche adesso
  const daRicordo = new Set();
  const chiaveLuogo = (l) => (l.dominio ? `d:${l.dominio}` : `a:${l.app}`);
  // cura 7 (decisione 239): un browser senza il sito letto dalla sua barra non è un luogo che si ricorda; l'app sola non copre ogni sito
  const luogoCorrente = (s) => {
    const d = dominioCanonico(s?.dominio) ?? '';
    if (d) return { dominio: d };
    return typeof s?.app === 'string' && s.app && s.browser !== true ? { app: s.app } : null;
  };
  const voceDaRicordo = (l) => [...daRicordo].find((k) => (l.dominio ? k.startsWith('d:') && luogoCoperto(l.dominio, k.slice(2)) : k === `a:${l.app}`)) ?? null;
  const luogoNuovo = (s) => {
    const d = dominioCanonico(s?.dominio) ?? '';
    if (d && ![...consentiti.domini].some((v) => luogoCoperto(d, v))) return { dominio: d }; // B-3
    if (typeof s?.app === 'string' && s.app && !consentiti.app.has(s.app)) return { app: s.app, ...(s.browser === true && !d ? { browser: true } : {}) };
    return null;
  };
  let consensoDato = false;
  /* Cura dei luoghi, giro 2 (giudice v3146, 03/12): un programma fuori da `consentiti.app` che sta sulla carta del compito col PERCORSO del file
     non chiede la carta se il file vero del processo è quello. Lo decide chi monta il ciclo; una porta che manca, non risponde o lancia vale
     «no»: la carta. L'app NON entra in `consentiti`: lo stesso nome da un'altra cartella chiede di nuovo. */
  const delPianoColPercorso = async (l) => {
    if (!l?.app || l.dominio || l.browser === true || typeof porte.programmaDelPiano !== 'function') return false;
    try {
      const r = await conTetto((segnale) => porte.programmaDelPiano({ app: l.app }, segnale), lim.msPerPasso, lim.msAnnullamento);
      return r.v === true;
    } catch { return false; }
  };
  // T8: i domini del piano con una voce nel portachiavi (li dichiara chi monta il ciclo): la carta li elenca, mai il segreto
  const accessi = new Set((Array.isArray(piano?.accessi) ? piano.accessi : []).map((d) => String(d).toLowerCase()).filter(Boolean));
  let ponte = null; // T9: il pagamento avviato col sì della carta, per la conferma sulla pagina raggiunta da QUELL'azione
  // T11 (OK di Desktop e Mobile, 02/11): quale metodo salvato paga lo decide la persona. Coperto dal sì della cassa solo quello che la
  // frase nomina senza ambiguità («con la Visa», «la 4242»); se la frase non ne nomina nessuno, solo quello già scelto dalla pagina,
  // e uno solo. Più metodi senza nome, un nome che ne indica due, o un altro metodo rispetto a quello nominato o scelto: carta.
  // CU-5: i nomi vengono solo da «con …»; se la frase ne dice uno e a schermo non combacia con nessun metodo, si chiede (la persona
  // voleva un altro metodo); il metodo nominato è anche quello che la carta della cassa mostra
  let pagamentoRevocato = false; let riconferma = false;
  const metodiNominati = (s) => metodiDi(s).filter((m) => combaciaPerIntero(metodoNominato, distintiveDelMetodo(m), 'dentro'));
  const metodoDelPonte = (b, s) => {
    if (metodoNominato !== null) { // nominato (o ambiguo): mai il ripiego sul preselezionato
      const nominatiQui = metodiNominati(s);
      return nominatiQui.length === 1 && stessoRef(nominatiQui[0], b);
    }
    const scelti = metodiDi(s).filter(giaScelto);
    return scelti.length === 1 && stessoRef(scelti[0], b);
  };
  const metodoDellaCassa = (s) => {
    // Alla cassa del desktop conta la selezione effettiva, anche quando il piano cita un'altra carta.
    if (s.browser || registro) return metodoDi(s);
    const n = metodiNominati(s);
    return n.length === 1 ? String(n[0].nome).slice(0, 40) : metodoDi(s);
  };
  const residuo = () => tetto ? Math.max(0, Math.round((tetto.importo - speso) * 100) / 100) : null;
  const datiCassa = (s) => ({ ...dettagliCassa(s), totale: totaleFinale(s), metodo: metodoDellaCassa(s), tetto, resta: residuo() });
  const identitaCassa = (s) => {
    const { dominio, articoli, spedizione, ricevute, detail, taxIncluded } = dettagliCassa(s);
    // La presenza del comando di pagamento serve al riscontro finale. La conferma può avere un altro nome.
    const campi = (s.elementi ?? []).filter((e) => e && !e.riservato && (e.valore != null || e.stato?.selezionato))
      .map((e) => [e.nome, e.valore, e.stato?.selezionato]);
    return JSON.stringify([dominio, articoli, spedizione, ricevute, metodoDellaCassa(s), chiaveTotale(s), campi,
      ...(porte.pagamento ? [detail,taxIncluded] : [])]);
  };
  const stessaRiserva = (identita) => riserva?.identita === identita && !contesto.sospetto
    && riserva.valuta === tetto?.valuta && speso <= tetto.importo + 1e-9;
  const stessaCassa = (s, dopo) => identitaCassa(s) === identitaCassa(dopo) && importiDi(dopo) === importiDi(s)
    && (!s.browser || Boolean(dettagliCassa(dopo).dominio));
  const pagaNudo = (b, v) => [b?.nome, v?.prova].some((x) => /^(?:paga|pay)$/iu.test(String(x ?? '').replace(/[^\p{L}\d\s]/gu, '').trim()));
  const fuoriTetto = (d) => Boolean(d.tetto && (!d.totale || d.totale.valuta !== d.tetto.valuta
    || Math.round(d.totale.importo * 100) > Math.round(d.resta * 100)));

  const copertoDalPonte = (v0, a, b, s, pv) => {
    if (!pv || (v0?.protezione === 'pagamento' && (pagaNudo(b, v0) || pv.cassa !== identitaCassa(s))) || contesto.sospetto || v0?.decisione !== 'chiedi') return null;
    const tot = totaleFinale(s);
    if (!tot || `${tot.importo}|${tot.valuta}` !== pv.chiave || origineDi(s) !== pv.origine || paginaDi(s) === pv.pagina) return null;
    if (v0.protezione === 'pagamento' && confermaDelloStessoPagamento(b)) return 'conferma';
    if (v0.protezione === 'credenziale' && v0.motivo === 'riempimento-automatico' && !pv.metodo && ['premi', 'clic'].includes(tipoDi(a))
      && !(Array.isArray(s?.elementi) ? s.elementi : []).some(chiedeIlCodice) && metodoDelPonte(b, s)) return 'metodo';
    return null;
  };

  try {
    if (porte.frenoNonPronto) return chiudi('fermato', porte.frenoNonPronto);
    if (registro?.pendente()) {
      await registro.riconcilia(() => chiediAllaPersona({ motivo: 'riconcilia' }));
      return chiudi('fermato', 'consegna-incerta', { nonRiprovare: true });
    }
    if (typeof porte.consensoDelCompito === 'function') {
      await rileggiRicordati();
      // decisione 239 (owner 05/11): la carta iniziale c'è anche quando ogni luogo del compito è ricordato; la riga «Posso» e gli accessi
      // del portachiavi si vedono a ogni compito. I luoghi ricordati la carta li segna come tali.
      const segna = (l, nome) => ({ nome, ...(eRicordato(l) ? { ricordato: true } : {}) });
      const r = await chiediConsenso({ domini: [...consentiti.domini].map((d) => segna({ dominio: d }, d)), app: [...consentiti.app].map((a) => segna({ app: a, ...(nomiDa(appBrowser).includes(a) ? { browser: true } : {}) }, a)),
        posso: { ...contesto.richiesta, tetto }, accessi: [...accessi].map((dominio) => ({ dominio })) });
      if (r !== 'si' && r !== 'sempre') return chiudi('fermato', motivoDelNo(r));
      consensoDato = true;
      storia.push('la persona ha consentito il compito sui luoghi del piano');
      if (r === 'sempre') {
        decisioni.push({ passo: 0, protezione: null, azione: 'consenso', fonte: 'sempre' });
        await ricorda({ domini: [...consentiti.domini], app: [...consentiti.app] });
      }
    }
    for (;;) {
      const risultato = await avanza();
      if (risultato.ripianifica) continue;
      if (risultato.outcome !== 'paused') return risultato;
      if (porte.privateHandoff) {
        // Ritira subito i sì puntuali e i luoghi aggiunti in questo tentativo.
        // La verifica dei luoghi del piano resta obbligatoria anche senza il sì.
        dimenticaConsensi();
        consensoDato = false;
        riconferma = true;
        invio = false;
        daRicordo.clear();
        consentiti.app = new Set((piano.app ?? []).map(String));
        consentiti.domini = new Set(canonici((piano.domini ?? []).map(String)));
      } else if (registro?.pendente() || porte.inputInCorso?.()) return risultato;
      const ripreso = await aspettandoLaPersona(() => porte.attendiRipresa());
      const stop = fermoDallaPersona();
      if (stop && stop !== 'mano-della-persona') return chiudi('fermato', stop);
      if (!ripreso || stop) return risultato;
      if (porte.privateHandoff && (registro?.pendente() || porte.inputInCorso?.())) return risultato;
      dimenticaConsensi();
      storia.push('Controllo restituito dalla persona. Rileggere la finestra prima di agire.');
    }
  } catch {
    return chiudi('non-riuscito', 'errore-interno');
  }

  function dimenticaConsensi() {
    statoGuardia = STATO_GUARDIA_VUOTO; siDelCompito = null; siDialogo = null;
    siAttivi.length = 0; ponte = null; ultimoSottoTetto = null; riserva = null;
  }

  async function avanza() {
    for (;;) {
      if (!incerto) porte.pagamento?.(null);
      if (obsoleto()) {
        dimenticaConsensi(); invio = false; versione = revisione();
        if (porte.liveSteering) {
          consensoDato = false;
          riconferma = true;
          ultimoPunto = null;
          daRicordo.clear();
          consentiti.app = new Set((piano.app ?? []).map(String));
          consentiti.domini = new Set(canonici((piano.domini ?? []).map(String)));
        }
        const correzione = porte.correzione?.();
        if (correzione) {
          const testo = porte.liveSteering ? originale + '\n' + correzione : correzione;
          const limite = leggiRichiesta(testo);
          pagamentoRevocato = !contesto.richiesta.pagare || Boolean(limite && tetto && limite.valuta !== tetto.valuta);
          if (limite && (!tetto || limite.importo < tetto.importo)) { tetto = limite; fonteTetto = 'frase'; }
        }
      }
      if (porte.attendiHud) {
        const prima = adesso();
        recupero?.attesa(true);
        const pronto = await porte.attendiHud();
        recupero?.attesa(false);
        if (!pronto) return chiudi('fermato', fermoDallaPersona() ?? (recupero?.bloccato() ? 'recupero-bloccato' : 'freno-perso'));
        if (recupero && obsoleto()) continue;
        fermo += adesso() - prima;
      }
      const s0 = await guarda();
      if (recupero && obsoleto()) continue;
      if (!s0) return chiudi('assente', 'aiutante-assente');
      let s = s0;
      const stop = controlloSchermo(s);
      if (stop) return chiudi('fermato', stop);
      if (s.pausa) {
        emetti(EVENTI.pausa, { motivo: String(s.pausa) });
        const ripreso = typeof porte.attendiRipresa === 'function' ? await aspettandoLaPersona(() => porte.attendiRipresa(s.pausa)) : false;
        if (!ripreso) return chiudi('fermato', 'tetto-tempo', { pausa: s.pausa });
        // O1 (owner 04/11): dopo una pausa (schermo bloccato, persona via) il sì della guardia non vale più
        statoGuardia = STATO_GUARDIA_VUOTO; siDelCompito = null; siDialogo = null; // giro 3: nemmeno il sì ricordato per una finestra
        continue; // si rilegge lo schermo dopo la pausa
      }
      if (s.sospetto && !contesto.sospetto) {
        contesto.sospetto = true; // primo sospetto del compito: vale fino alla fine (DIFESA, strato 3)
        emetti(EVENTI.protezione, { passo: n, sospetto: String(s.sospetto) });
      }
      // modalità guardia (decisione 145, variante A): dentro si legge in silenzio e a lotti; qui si chiede solo per orologio illeggibile
      // e schermo spento. La carta per le azioni che cambiano qualcosa arriva sul posto, prima dell'azione
      const perLotto = lim.azioniPerLotto;
      if (guardiaAccesa) {
        const g = guardiaDi(s);
        statoGuardia = g.stato;
        if (g.esito === 'chiedi') {
          const no = await cartaDellaGuardia(g, s);
          if (no) return chiudi('fermato', no);
          continue; // dopo la persona si rilegge lo schermo
        }
      }
      if (recupero && !recupero.disponibile()) continue;
      if (!recupero && trascorso() >= lim.millisecondi) return chiudi('fermato', 'tetto-tempo');
      if (passi >= lim.passi) return chiudi('fermato', 'tetto-passi');

      const t0 = adesso();
      const risposta = await conTetto((segnale) => porte.chiedi({ osservazione: s, storia: [...storia] }, segnale), lim.msPerPasso, lim.msAnnullamento);
      misure.richieste += 1; misure.msModello += adesso() - t0;
      const r = risposta.v;
      const stopDopoModello = fermoDallaPersona();
      if (stopDopoModello) return chiudi('fermato', stopDopoModello);
      if (obsoleto() || (recupero && !recupero.disponibile())) continue;
      let azioni = r && Array.isArray(r.azioni) ? r.azioni : null;
      if (!r || (!azioni && !r.fine)) {
        fallimenti += 1;
        storia.push(`passo ${passi + 1}: risposta ${risposta.scaduto ? 'scaduta' : 'non utilizzabile'}`);
        if (fallimenti >= lim.fallimentiDiFila) return chiudi('non-riuscito', 'errori-di-fila');
        continue;
      }
      passi += 1;
      if (r.fine && (!azioni || azioni.length === 0)) return await concludi(r.fine);
      if (azioni.length > perLotto) {
        segnaResto(azioni, perLotto, 'non-eseguita');
        storia.push(`passo ${passi}: al massimo ${perLotto} azioni per volta`);
        // giro 3 (Performance N3): ciò che sta oltre il lotto è già scritto qui sopra, una volta; da qui il lotto è solo ciò che può
        // partire, così il resto di un lotto che si ferma («azioni 2-10») non riscrive le azioni 11 e 12
        azioni = azioni.slice(0, perLotto);
      }
      // il modello guarda senza agire (solo attese): la finestra che sta leggendo, nient'altro (Desktop 05/11)
      {
        const lotto = azioni.slice(0, perLotto); const f = s?.finestra;
        if (lotto.length > 0 && lotto.every((a) => tipoDi(a) === 'aspetta') && zonaValida(f)) {
          emetti(EVENTI.guarda, { finestra: { x: f.x, y: f.y, w: f.w, h: f.h } });
        }
      }

      // T6 (regola 17): le conferme che questo gruppo chiederebbe sullo schermo di adesso diventano UNA domanda con l'elenco; la risposta
      // vale per voce, e solo se quando l'azione arriva schermo, pagina e importi sono ancora quelli
      const preRisposte = new Map();
      if (typeof porte.chiediPersona === 'function') {
        // C3 (revisione PR19): la foto porta anche il sospetto di adesso, e ogni voce il suo bersaglio
        const voci = []; const foto = { cassa: identitaCassa(s), origine: origineDi(s), pagina: paginaDi(s), importi: importiDi(s), totale: chiaveTotale(s), sospetto: contesto.sospetto === true, destinatario: destinatarioDelSi(s) };
        const bersagliDelleVoci = new Map();
        // T11: il ponte vale per l'azione subito dopo quella che l'ha aperto; qui si segue come farà il ciclo, azione per azione
        let pv = ponte && ponte.passo === n ? ponte : null;
        for (let k = 0; k < Math.min(azioni.length, perLotto); k += 1) {
          const a = azioni[k];
          if (['fine', 'chiedi_persona'].includes(tipoDi(a))) break;
          const b = await leggiBersaglio(a, s);
          if (!b || copertoDaTalos(a, b, s)) { pv = null; continue; } // sotto la bolla non partirà: niente domanda per lei
          const v0 = valutaOra(a, b, s);
          const copre = copertoDalPonte(v0, a, b, s, pv);
          pv = copre === 'metodo' ? { ...pv, metodo: String(b.nome).slice(0, 40) } : null;
          if (copre) continue; // lo coprirà il sì della cassa: non entra nella domanda unica
          if (v0.decisione !== 'chiedi' || siValido(v0, s, b, a)) continue;
          if (v0.prova === 'scritture-miste') continue; // S-5: il pulsante illeggibile ha la sua carta, col testo e le lettere strane
          if (v0.protezione === 'pagamento' && (registro || s.browser || pagaNudo(b, v0)
            || (tetto && (contesto.richiesta.pagare || fuoriTetto(datiCassa(s)))))) continue;
          voci.push({ id: k, protezione: v0.protezione, prova: v0.prova, ...(v0.protezione === 'pagamento' ? { importo: totaleFinale(s), ...datiCassa(s) } : {}) });
          bersagliDelleVoci.set(k, b);
        }
        if (voci.length >= 2) {
          const daMostrare = voci.some((x) => x.protezione === 'invio') ? { destinatario: destinatarioPerLaCarta(s) } : {}; // R4
          const r = await aspettandoLaPersona(() => conTetto((segnale) => chiediAllaPersona({ motivo: 'conferme', voci, ...daMostrare }, segnale), lim.msAttesaPermesso, lim.msAnnullamento));
          if (r.scaduto) return chiudi('fermato', 'attesa-scaduta');
          if (r.errore) return chiudi('fermato', DOMANDA_NON_MOSTRATA);
          const risp = r.v;
          if (risp !== 'si' && (risp === null || typeof risp !== 'object')) return chiudi('fermato', 'pulsante-ferma');
          for (const voce of voci) preRisposte.set(voce.id, { ...foto, metodo: voce.metodo, protezione: voce.protezione, bersaglio: bersagliDelleVoci.get(voce.id), risposta: risp === 'si' ? 'si' : (risp[voce.id] === 'si' ? 'si' : 'no') });
        }
      }
      const permessiAggiunti = new Set();
      let fineNelLotto = null; let ultima = null; // ultima: l'ultima azione riuscita del lotto (il fatto in locale, CU-V1b); prima: lo stato letto prima del clic (CU-V1e)
      const primaDelGesto = await letturaPrima({ gesto: contesto.gesto, azioni, porte, conTetto: (fn) => conTetto(fn, lim.msPerPasso, lim.msAnnullamento), vivo: () => !fermoDallaPersona() && !obsoleto() });
      let fattaNelLotto = false; let ultimaNellaGuardia = false; // fatta: un'azione del lotto è già partita (giro 3, N1); guardia: l'azione appena fatta cambiava qualcosa nella guardia (anche in un riquadro, D3): il lotto si chiude lì
      for (let i = 0; i < Math.min(azioni.length, perLotto); i += 1) {
        if (obsoleto() || ultimaNellaGuardia) { segnaResto(azioni, i, 'non-eseguita'); break; }
        const azione = azioni[i];
        n += 1;
        // dalla seconda azione si rilegge lo schermo: la modale aperta dall'azione prima, il freno perso, la mano (Mobile S1-4, S2-2).
        // Con la guardia accesa anche per la prima: la pagina può cambiare da sola mentre il modello pensa (revisione Q, D1)
        if (recupero || i > 0 || guardiaAccesa || siPronto || preRisposte.get(i)?.protezione === 'pagamento') {
          const fresco = await guarda();
          if (recupero && obsoleto()) { segnaResto(azioni, i, 'non-eseguita'); break; }
          if (!fresco) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
          if (recupero && s0.browser && fresco.origineFresca !== s0.origineFresca) {
            recupero.problema('origin');
            segnaResto(azioni, i, 'non-eseguita');
            break;
          }
          s = fresco;
          const ferma = controlloSchermo(s);
          if (ferma) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', ferma); }
          if (s.sospetto) contesto.sospetto = true;
          if (s.pausa) { segnaResto(azioni, i, 'non-eseguita'); break; } // la pausa si gestisce in cima al giro
          // finestra bloccata: la finestra del compito è sparita a metà lotto; il modello lo legge in cima, poi la carta se vuole agire
          if (s.cambioFinestra) { segnaResto(azioni, i, 'non-eseguita'); break; }
          // la guardia tiene il posto aggiornato a ogni lettura; orologio illeggibile o schermo spento: la carta in cima al giro
          if (guardiaAccesa) {
            const g = guardiaDi(s);
            statoGuardia = g.stato;
            if (g.esito === 'chiedi') { segnaResto(azioni, i, 'non-eseguita'); break; }
          }
        } else {
          const ferma = fermoDallaPersona();
          if (ferma) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', ferma); }
        }
        if (recupero && !recupero.disponibile()) { segnaResto(azioni, i, 'non-eseguita'); break; }
        if (!recupero && trascorso() >= lim.millisecondi) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'tetto-tempo'); }
        if (tipoDi(azione) === 'fine') { fineNelLotto = azione; segnaResto(azioni, i + 1, 'non-eseguita'); break; }
        if (tipoDi(azione) === 'chiedi_persona') {
          emetti(EVENTI.pausa, { motivo: `chiedi_persona:${azione.motivo ?? 'scelta'}` });
          const risp = await aspettandoLaPersona(() => chiediAllaPersona({ motivo: azione.motivo ?? '', tipo: 'chiedi_persona' })).catch(() => ERRORE_DELLA_CARTA);
          if (risp === ERRORE_DELLA_CARTA) return chiudi('fermato', DOMANDA_NON_MOSTRATA);
          if (risp === 'annulla') return chiudi('fermato', 'pulsante-ferma');
          storia.push(`passo ${passi}: la persona ha risposto (${risp === 'fatto' ? 'fatto' : 'risposta'})`);
          segnaResto(azioni, i + 1, 'non-eseguita'); // dopo la persona si rilegge lo schermo
          break;
        }

        /* ⛔ Cura «finestra bloccata» (owner 15/11 11:48, «carta se cambia»): l'ospite non ha letto la finestra che sta davanti (quella del
           compito è chiusa, ridotta o coperta: `s.cambioFinestra`). Prima di ogni azione che non sia un'attesa parte la carta del luogo
           nuovo col TITOLO della finestra, anche per la stessa app e anche per un'app con «Consenti sempre» (`luogoNuovo` qui sotto
           confronta solo il nome dell'app). Col sì l'ospite la aggiunge al compito e si rilegge in cima; senza la porta della carta
           (Accesso pieno) o senza una finestra da proporre, il compito si ferma: nessuna finestra estranea senza la persona. */
        if (s.cambioFinestra && tipoDi(azione) !== 'aspetta') {
          const c = s.cambioFinestra;
          const siPuoChiedere = typeof porte.consensoDelCompito === 'function' && typeof porte.passaAllaFinestra === 'function'
            && Number.isFinite(c.pid) && c.window_id !== undefined && c.window_id !== null;
          // giudice v2863 (a): la finestra del compito chiusa senza una finestra da proporre (quella rimasta c'era già) ⇒ «finestra-chiusa»
          // giro 3b (giudice v2877): in Accesso pieno una finestra nuova dopo l'ultima azione ferma il compito col suo perché («finestra-nuova»)
          if (!siPuoChiedere) {
            segnaResto(azioni, i, 'non-eseguita');
            return chiudi('fermato', c.motivo === 'nata' ? 'finestra-nuova' : c.motivo === 'chiusa' && !Number.isFinite(c.pid) ? 'finestra-chiusa' : 'finestra-cambiata');
          }
          const r = await chiediConsenso({ nuovo: { ...(c.app ? { app: c.app } : {}), finestra: String(c.titolo ?? '') } });
          if (r !== 'si' && r !== 'sempre') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', motivoDelNo(r)); }
          // l'ospite rifiuta una finestra che c'era già (giudice v2863): niente lettura né azione, il compito si ferma
          if (porte.passaAllaFinestra(c) === false) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'finestra-cambiata'); }
          if (c.app) consentiti.app.add(c.app); // una carta sola: il sì della finestra vale anche per la sua app
          storia.push(`passo ${passi}: la persona ha consentito un'altra finestra`);
          if (r === 'sempre' && c.app) {
            decisioni.push({ passo: n, protezione: null, azione: 'consenso', fonte: 'sempre' });
            await ricorda({ app: [c.app] });
          }
          segnaResto(azioni, i, 'non-eseguita');
          break; // si rilegge lo schermo in cima, ora sulla finestra consentita
        }
        if (consensoDato || (porte.privateHandoff && typeof porte.consensoDelCompito === 'function')) {
          await rileggiRicordati();
          // un luogo consentito solo dal ricordo e tolto adesso dalla persona: la carta torna, poi si rilegge lo schermo in cima al giro
          const qui = luogoCorrente(s);
          const tolto = qui && !eRicordato(qui) ? voceDaRicordo(qui) : null;
          if (tolto) {
            const r = await chiediConsenso({ nuovo: qui, tolto: true });
            if (r !== 'si' && r !== 'sempre') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', motivoDelNo(r)); }
            daRicordo.delete(tolto);
            storia.push(`passo ${passi}: ${qui.dominio ?? qui.app} non è più tra i luoghi ricordati: la persona l'ha consentito di nuovo`);
            if (r === 'sempre') {
              decisioni.push({ passo: n, protezione: null, azione: 'consenso', fonte: 'sempre' });
              await ricorda(qui.dominio ? { domini: [qui.dominio] } : { app: [qui.app] });
            }
            segnaResto(azioni, i, 'non-eseguita');
            break;
          }
          const nuovo = luogoNuovo(s);
          if (nuovo && eRicordato(nuovo)) {
            daRicordo.add(chiaveLuogo(nuovo));
            if (nuovo.dominio) consentiti.domini.add(nuovo.dominio);
            if (nuovo.app) consentiti.app.add(nuovo.app);
            storia.push(`passo ${passi}: ${nuovo.dominio ?? nuovo.app} è tra i luoghi ricordati`);
          } else if (nuovo && !(await delPianoColPercorso(nuovo))) {
            // variante A: un luogo nuovo dentro la guardia senza un sì fresco porta la riga della guardia nella stessa carta
            const gNuovo = guardiaAccesa ? guardiaDi(s) : null;
            const conGuardia = gNuovo && gNuovo.esito === 'dentro' && gNuovo.fresco !== true ? gNuovo : null;
            const r = await chiediConsenso({ nuovo, ...(conGuardia ? { guardia: rigaDellaGuardia(conGuardia) } : {}) });
            if (r !== 'si' && r !== 'sempre') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', motivoDelNo(r)); }
            if (conGuardia) segnaSiDellaGuardia(conGuardia, s, azione);
            if (nuovo.dominio) consentiti.domini.add(nuovo.dominio);
            if (nuovo.app) consentiti.app.add(nuovo.app);
            storia.push(`passo ${passi}: la persona ha consentito ${nuovo.dominio ?? nuovo.app}`);
            if (r === 'sempre') {
              decisioni.push({ passo: n, protezione: null, azione: 'consenso', fonte: 'sempre' });
              await ricorda(nuovo.dominio ? { domini: [nuovo.dominio] } : { app: [nuovo.app] });
            }
            const dopo = await guarda(); // dopo l'attesa si rilegge lo schermo
            if (!dopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
            const fermaDopo = controlloSchermo(dopo);
            if (fermaDopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', fermaDopo); }
            if (dopo.sospetto) contesto.sospetto = true;
            s = dopo;
            if (luogoNuovo(s) || s.cambioFinestra) { segnaResto(azioni, i, 'non-eseguita'); break; } // lo schermo è già altrove: si rilegge in cima
          }
        }
        // T9: il ponte vale solo per l'azione SUBITO dopo quella che ha avviato il pagamento
        const ponteOra = ponte && n === ponte.passo + 1 ? ponte : null;
        ponte = null;
        // verifica della banca (3-D Secure, codice, app) e codice di sicurezza della carta (CVV/CVC, T11): TALOS non li tocca, passa la
        // mano alla persona e la aspetta (Mobile)
        const primaLettura = tipoDi(azione) === 'scrivi' ? await leggiBersaglio(azione, s) : null;
        const mano = testiDi(s).some((t) => VERIFICA_BANCA.test(t)) && !['aspetta', 'scorri'].includes(tipoDi(azione)) ? 'verifica-banca'
          : (chiedeIlCodice(primaLettura) ? 'codice-sicurezza' : null);
        if (mano) {
          emetti(EVENTI.protezione, { passo: n, manoAllaPersona: mano, ...(mano === 'verifica-banca' ? { verificaBanca: true } : {}) });
          if (typeof porte.chiediPersona !== 'function') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', mano); }
          // CVV (OK di Desktop e Mobile, 02/11): «scrivi il codice e premi tu Paga» — il clic finale è della persona (`ancheIlClic`)
          const r = await aspettandoLaPersona(() => conTetto((segnale) => chiediAllaPersona({ motivo: mano, tipo: mano, ...(mano === 'codice-sicurezza' ? { ancheIlClic: true } : {}) }, segnale), lim.msAttesaPermesso, lim.msAnnullamento));
          if (r.scaduto) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'attesa-scaduta'); }
          if (r.errore) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', DOMANDA_NON_MOSTRATA); }
          if (r.v !== 'fatto') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'pulsante-ferma'); }
          rinnovaSiDelCompito(); // variante A: la mano alla persona chiusa con «fatto» vale come «Sto guardando» e rinnova il sì
          if (mano === 'codice-sicurezza') {
            // al ritorno della mano si rilegge: pagato ⇒ si prosegue e la traccia lo dice; il codice o il pulsante del pagamento ancora a
            // schermo ⇒ si chiude con una frase, SENZA mai premerlo (TALOS non conferma mai dopo un CVV)
            const totale = totaleFinale(s);
            const dopo = await guarda();
            if (!dopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
            const ancoraLi = (Array.isArray(dopo.elementi) ? dopo.elementi : []).some((e) => chiedeIlCodice(e) || pulsanteDelPagamento(e));
            emetti(EVENTI.protezione, { passo: n, manoAllaPersona: mano, esito: ancoraLi ? 'conferma-a-schermo' : 'pagamento-non-verificato' });
            if (ancoraLi) {
              storia.push(`passo ${passi}: la conferma del pagamento è ancora a schermo: TALOS non la preme`);
              segnaResto(azioni, i, 'non-eseguita');
              return chiudi('fermato', 'pagamento-non-completato');
            }
            storia.push(`passo ${passi}: pagamento lasciato alla persona, esito non verificato${totale ? ` (${totale.importo} ${totale.valuta})` : ''}`);
          } else storia.push(`passo ${passi}: la persona ha completato la verifica della banca`);
          segnaResto(azioni, i, 'non-eseguita'); // si rilegge lo schermo dopo la persona
          break;
        }
        let bersaglio = primaLettura ?? await leggiBersaglio(azione, s);
        // P16 (BASSO-3): un ref che vale per due elementi non si esegue (né invio né altro): il modello sceglie di nuovo.
        if (refDoppio(s, azione)) {
          annota(azione, bersaglio, 'non-eseguita', 'ref-doppio');
          storia.push(`passo ${passi}: lo stesso riferimento indica due elementi dello schermo: azione non eseguita`);
          segnaResto(azioni, i + 1, 'non-eseguita');
          break;
        }
        // guardia degli ordinali: «il primo contatto» è il primo che si vede nella lista, non quello che sceglie il modello
        if (ordinale !== null && TIPI_CON_ORDINALE.has(tipoDi(azione)) && bersaglio?.inLista) {
          const atteso = nesimoInLista(s.elementi, ordinale);
          // si blocca solo se le ETICHETTE differiscono (telefono, pilotaDelloSchermo.ts:337-351): contenitore e figlio con lo stesso
          // nome sono la stessa scelta della persona (verifica del Mobile V2)
          if (atteso && atteso.nome !== bersaglio.nome) {
            fallimenti += 1;
            annota(azione, bersaglio, 'non-eseguita', 'ordinale-sbagliato');
            storia.push(`passo ${passi}: è stato chiesto il ${ordinale === -1 ? 'ultimo' : `n. ${ordinale}`} della lista: è «${String(atteso.nome).slice(0, 40)}»`);
            segnaResto(azioni, i + 1, 'non-eseguita');
            if (fallimenti >= lim.fallimentiDiFila) return chiudi('non-riuscito', 'errori-di-fila');
            break;
          }
        }
        // S4 (Desktop, 03/11): un punto sotto la bolla o un'altra finestra di TALOS non riceve l'azione. Non è un errore del modello: non
        // conta fra i fallimenti di fila, e la storia gli dice perché, così sceglie altro.
        if (copertoDaTalos(azione, bersaglio, s)) {
          annota(azione, bersaglio, 'non-eseguita', 'coperto-da-talos');
          storia.push(`passo ${passi}: quel punto è coperto da una finestra di TALOS, invisibile nella cattura: non si raggiunge`);
          segnaResto(azioni, i + 1, 'non-eseguita');
          break;
        }
        lasciaPagina(s);
        let v = valutaOra(azione, bersaglio, s);
        // S7 (giudice v1279): «premi» o «scegli» su un elemento che non c'è non chiude il compito: il passo torna al modello col motivo e il
        // suggerimento (rifiuto al modello come Hermes tool.py:66-67), conta fra i fallimenti di fila e il modello lo rifà, anche per coordinate
        // Giro 3, punto 5 (CLI): anche «scrivi» e «tasti» che NOMINANO un elemento (`ref`) che a schermo non c'è prendono questa strada.
        // Prima in Normale facevano una carta «un passo che non so controllare» a ogni giro (20 richieste e 10 carte alternati al clic al
        // buio) per un'azione che l'ospite poi rifiuta comunque: testo e tasti non vanno mai a un fuoco che nessuno ha valutato
        // (attrezzo.mjs, `agisci`). «tasti» senza `ref` va alla finestra e «trascina» resta com'era.
        const nominaUnAssente = (tipoDi(azione) === 'scrivi' || tipoDi(azione) === 'tasti') && azione.ref != null && bersaglio === null && v.protezione !== 'anti-robot';
        if (nominaUnAssente || (v.prova === 'bersaglio-mancante' && (tipoDi(azione) === 'premi' || tipoDi(azione) === 'scegli'))) {
          fallimenti += 1; nonTrovati += 1;
          // N1: perdonabile solo se un'azione di questo lotto è già partita (lo schermo si stava muovendo sotto il modello)
          if (fattaNelLotto && azione.ref != null) daPerdonare.push({ ref: azione.ref, richieste: misure.richieste });
          annota(azione, bersaglio, 'non-eseguita', 'elemento-non-trovato', {}, SUGGERIMENTI.elementoNonTrovato);
          segnaResto(azioni, i + 1, 'non-eseguita');
          if (fallimenti >= lim.fallimentiDiFila) return chiudi('non-riuscito', 'errori-di-fila');
          // (a) al terzo del compito si chiude anche se in mezzo qualcosa è riuscito: il giro «premi assente → altro → premi assente» non
          // arriva più al tetto dei passi (20 richieste al modello e 21-41 catture, misura del revisore Performance del 09/11/2026)
          if (nonTrovati >= lim.elementiNonTrovati) return chiudi('non-riuscito', 'elemento-non-trovato');
          break;
        }
        // T4 (censimento del 02/11): un controllo anti-robot lo risolve la persona; il ciclo la ASPETTA con lo stesso tetto della riga
        // «Posso», poi rilegge schermo e bersaglio. Prima chiudeva il compito mentre la carta prometteva «Fatto, riprendi».
        if (v.decisione === 'ferma' && v.protezione === 'anti-robot' && typeof porte.chiediPersona === 'function') {
          segnaProtezione(azione, v, 'aspetta-la-persona');
          let salta = false;
          for (let giro = 0; giro < GIRI_DEL_PERMESSO && v.decisione === 'ferma' && v.protezione === 'anti-robot'; giro += 1) {
            emetti(EVENTI.pausa, { motivo: 'anti-robot', causa: null });
            const r = await aspettandoLaPersona(() => conTetto((segnale) => chiediAllaPersona({ motivo: 'anti-robot', tipo: 'anti-robot', prova: v.prova }, segnale), lim.msAttesaPermesso, lim.msAnnullamento));
            if (r.scaduto) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'attesa-scaduta'); }
            if (r.errore) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', DOMANDA_NON_MOSTRATA); }
            if (r.v !== 'fatto') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'pulsante-ferma'); }
            const dopo = await guarda();
            if (!dopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
            const fermaDopo = controlloSchermo(dopo);
            if (fermaDopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', fermaDopo); }
            if (dopo.sospetto) contesto.sospetto = true;
            const vivo = await leggiBersaglio(azione, dopo);
            if (!stessoBersaglio(azione, vivo, bersaglio)) {
              annota(azione, bersaglio, 'non-eseguita', 'elemento-sparito');
              segnaResto(azioni, i + 1, 'non-eseguita');
              salta = true;
              break;
            }
            s = dopo; bersaglio = vivo;
            v = valutaOra(azione, bersaglio, s);
          }
          if (salta) break;
          if (v.protezione !== 'anti-robot') storia.push(`passo ${passi}: la persona ha risolto il controllo, si riparte`);
        }
        // i conti di questa azione (tetto, sì aperti e usati) si fotografano qui: se l'azione alla fine non parte, si disfano (Q, D4-D5)
        const conti = { attivi: [...siAttivi], conferme: conferme.length };
        let registraSpesa = null;
        let siUsato = null;
        const disfaConti = () => {
          siAttivi.splice(0, siAttivi.length, ...conti.attivi); conferme.length = conti.conferme;
          if (siUsato) siUsato.azioni.pop();
        };
        let daRicordare = null; // giro 3: il sì per questa finestra, ricordato solo se l'azione parte davvero
        let usoDelDialogo = null; // giro 4: il sì ricordato usato da questa azione
        // giro 3: un clic per coordinate senza elemento sotto il punto. Non si sa su quale pulsante cade: non paga mai da solo dentro il
        // tetto (il conto della spesa segnerebbe un pagamento che forse non c'è stato) e il suo sì ha la regola della finestra, sotto
        const alBuioOra = tipoDi(azione) === 'clic' && bersaglio === null;
        let daEseguire = azione;
        let sotto = null; // il sì sotto cui si agisce (T2)
        let fonte = null; // chi ha deciso questa azione delicata (Frontend)
        const pagamento = v.protezione === 'pagamento' && v.decisione !== 'ferma';
        let oraInvio = null;
        const cassa = pagamento ? datiCassa(s) : null;
        const sempreChiedi = pagamento && (porte.pagamento || riconferma || pagaNudo(bersaglio, v));
        const soloUnPasso = pagamento && v.motivo === 'conferma-in-cassa' && !sempreChiedi;
        const identita = pagamento ? identitaCassa(s) : null;
        const confermaSotto = pagamento && !sempreChiedi && ultimoSottoTetto?.identita === identita
          && ultimoSottoTetto.pagina === paginaDi(s) && confermaDelloStessoPagamento(bersaglio) && !contesto.sospetto;
        const giaRiservato = pagamento && stessaRiserva(identita);
        const bloccaAcquisto = async (dati) => {
          disfaConti();
          segnaProtezione(azione, v, 'ferma');
          await aspettandoLaPersona(() => chiediAllaPersona({ motivo: 'conferma', protezione: 'pagamento',
            azione: tipoDi(azione), ...dati, bloccato: true })).catch(() => {});
          return chiudi('fermato', 'acquisto-bloccato');
        };
        if (v.protezione === 'pagamento' && pagamentoRevocato) return chiudi('fermato', 'acquisto-bloccato');
        if (pagamento && ((!confermaSotto && !giaRiservato && fuoriTetto(cassa))
          || ((s.browser || registro) && (!cassa.dominio || !cassa.totale || !cassa.metodo || !cassa.articoli.length || !cassa.spedizione)))) {
          return bloccaAcquisto(cassa);
        }
        if (pagamento && !soloUnPasso && !confermaSotto && cassa.totale) {
          registraSpesa = () => {
            const tot = cassa.totale;
            if (giaRiservato) riserva = null;
            else speso += tot.importo;
            const resta = residuo();
            ultimoSottoTetto = { identita, pagina: paginaDi(s) };
            const spesa = { passo: n, totale: tot, resta, valuta: tot.valuta, dispatch: 'dispatched' };
            spese.push(spesa);
            ultimoPagamento = { spesa, cassa, versione, oraInvio };
            storia.push(`passo ${passi}: richiesta di pagamento inviata per ${tot.importo} ${tot.valuta}, esito non verificato${tetto ? ', restano ' + resta : ''}`);
          };
        }
        if (sempreChiedi) v = { ...v, decisione: 'chiedi' };
        else if (pagamento && tetto && contesto.richiesta?.pagare === true) {
          const tot = cassa.totale;
          if (alBuioOra) {
            v = { ...v, decisione: 'chiedi' }; // giro 3: al buio il tetto non decide, decide la persona con la carta del totale
          } else if (giaRiservato) {
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = fonteTetto;
          } else if (soloUnPasso && !contesto.sospetto && tot && tot.valuta === tetto.valuta && !siRinnova(s) && nelPianoDi(s)
            && speso + tot.importo <= tetto.importo + 1e-9) {
            registraSpesa = () => {
              speso += tot.importo;
              riserva = { identita, valuta: tot.valuta };
              storia.push(`passo ${passi}: un passo verso un pagamento di ${tot.importo} ${tot.valuta}: riservati dentro il tetto di ${tetto.importo} ${tetto.valuta}, il pagamento non è ancora partito`);
            };
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = fonteTetto;
          } else if (confermaSotto) {
            // la conferma dello STESSO pagamento già contato: niente carta e niente doppio conto (Mobile)
            registraSpesa = () => { ultimoSottoTetto = null; storia.push(`passo ${passi}: conferma dello stesso pagamento, già dentro il tetto`); };
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = fonteTetto;
          } else if (!contesto.sospetto && tot && tot.valuta === tetto.valuta && !siRinnova(s) && nelPianoDi(s)
            && speso + tot.importo <= tetto.importo + 1e-9) {
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = fonteTetto;
          } else {
            v = { ...v, decisione: 'chiedi' };
          }
        }
        // P07-ter. Revisione dell'invio, solo con la porta (sendReview acceso): un invio parte solo dopo il sì della persona sulla carta
        // del messaggio intero, e solo se al clic l'impronta è ancora quella approvata. Errore, tempo, contenuto illeggibile: niente invio.
        const revInvio = porte.revisioneInvio && v.protezione === 'invio' && v.decisione !== 'ferma' ? porte.revisioneInvio : null;
        let siInvio = null;
        if (revInvio) {
          const scelta = await rivediInvio(revInvio, s, v, azione, bersaglio).catch(() => 'invio-annullato');
          if (scelta === 'ferma') v = { ...v, decisione: 'ferma' };
          else if (scelta === 'si') { v = { ...v, decisione: 'procedi' }; fonte = 'revisione-invio'; siInvio = revInvio; }
          else if (scelta !== 'libero') {
            annota(azione, bersaglio, 'non-eseguita', scelta);
            segnaResto(azioni, i + 1, 'non-eseguita');
            return chiudi('fermato', scelta);
          }
        }
        // T6: una risposta già data per questa azione nella domanda unica del gruppo, se lo schermo è ancora quello
        const pre = preRisposte.get(i);
        if (!(porte.pagamento && pagamento) && pre && v.decisione === 'chiedi' && v.prova !== 'scritture-miste' && pre.protezione === v.protezione && pre.origine === origineDi(s) && pre.pagina === paginaDi(s)
          // compito 7 (revisione delle cure R): il sì della domanda unica vale se il totale è UGUALE, anche illeggibile le due volte sulla
          // stessa pagina immutata; un totale che compare o cambia dopo il sì ('' contro '450|EUR') lo fa decadere. Come Codex
          // `codex-rs/core/src/tools/sandboxing.rs:66-97` (si richiede solo se la chiave dell'azione cambia)
          && pre.importi === importiDi(s) && (pre.protezione !== 'pagamento' || (pre.cassa === identitaCassa(s) && !pagaNudo(bersaglio, v)))
          // C3: un sospetto nato dopo la domanda, o un altro elemento al posto di quello chiesto, vogliono una carta nuova
          && !(contesto.sospetto && !pre.sospetto) && stessoBersaglio(azione, bersaglio, pre.bersaglio)
          // invii in lotto (B1): un invio che, quando parte, va a un altro destinatario da quello della domanda chiede di nuovo
          && (pre.protezione !== 'invio' || pre.destinatario === destinatarioDelSi(s))) {
          if (pre.risposta !== 'si') {
            const chiave = chiaveAzione(azione, bersaglio);
            rifiuti.set(chiave, (rifiuti.get(chiave) ?? 0) + 1);
            annota(azione, bersaglio, 'rifiutata', 'protezione');
            segnaResto(azioni, i + 1, 'non-eseguita');
            if (rifiuti.get(chiave) >= 2) return chiudi('fermato', 'rifiutata-dalla-persona');
            break;
          }
          sotto = ricordaSi(v, s, azione, bersaglio); fonte = 'si-carta';
          if (v.protezione === 'invio') sotto.daLotto = true; // B1: vale per questa voce sola
          v = { ...v, decisione: 'procedi-e-segna' };
          storia.push(`passo ${passi}: confermata nella domanda unica del gruppo`);
        }
        // T1: col sì della carta iniziale, un invio chiesto nella frase verso un destinatario NOMINATO nella frase e letto a schermo procede
        // (Mobile); un destinatario che non si legge o non nominato chiede. Il pagamento no (owner 02/11), la cancellazione no.
        if (v.decisione === 'chiedi' && consensoDato && v.protezione === 'invio' && contesto.richiesta.inviare && !contesto.sospetto) {
          /* Secondo giro (revisore B, T1): con dei campi dei destinatari a schermo decidono loro, TUTTI (A, Cc, Ccn, gettoni): ogni voce è il
             nome della frase. Prima bastava la testata: «manda la mail a Marco Rossi» con la testata «Marco Rossi» copriva un invio ad
             «A: Tutti i dipendenti» con un Ccn estraneo. Senza campi (una chat) decide la testata, come prima. */
          const letti = campiLetti(s);
          const voci = letti.flatMap((c) => c.voci).map((x) => (x.replace(/\s*<[^<>]*>\s*$/u, '').replace(/"/gu, ' ').trim() || x));
          const dest = letti.length ? voci.join('; ') : destinatarioDi(s);
          const coperto = letti.length ? voci.length > 0 && voci.every((x) => combaciaPerIntero(destinatario, paroleDi(x), 'uguale'))
            : Boolean(dest) && combaciaPerIntero(destinatario, paroleDi(dest), 'uguale');
          if (coperto) {
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = 'si-carta';
            storia.push(`passo ${passi}: invio a «${dest.slice(0, 40)}», nominato nella frase e coperto dalla carta iniziale`);
          }
        }
        // T7 (OK di Desktop e Mobile): la casella che dice solo di aver letto l'informativa, sul dominio del piano, è coperta dalla carta
        // iniziale; termini, condizioni e contratti chiedono; marketing e terzi sono già «scelta riservata» nelle protezioni
        if (v.decisione === 'chiedi' && consensoDato && v.protezione === 'consenso' && v.motivo === 'termini' && !contesto.sospetto && nelPianoDi(s)) {
          const etic = String(v.prova ?? bersaglio?.nome ?? '');
          if (SOLO_INFORMATIVA.test(etic) && !CONTRATTO.test(etic)) {
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = 'si-carta';
            storia.push(`passo ${passi}: informativa segnata, coperta dalla carta iniziale`);
          }
        }
        // T8: la password dal portachiavi per un accesso elencato nella carta iniziale: dominio ESATTO della barra dell'indirizzo, voce del
        // portachiavi di quel dominio, campo della stessa origine (riquadri compresi), mai col sospetto (Desktop, Mobile)
        if (v.decisione === 'chiedi' && consensoDato && v.protezione === 'credenziale' && v.motivo === 'portachiavi' && !contesto.sospetto) {
          const dominio = String(s?.dominio ?? '').toLowerCase();
          const voce = /^\{\{segreto:([^}]+)\}\}$/u.exec(String(azione.testo ?? '').trim())?.[1]?.toLowerCase() ?? null;
          // CU-2: un'origine del campo che non si conosce conta come DIVERSA, mai come la stessa (riquadri di terzi)
          const origineCampo = bersaglio?.origine == null ? null : String(bersaglio.origine).toLowerCase();
          if (dominio && accessi.has(dominio) && voce === dominio && origineCampo === dominio) {
            v = { ...v, decisione: 'procedi-e-segna' }; fonte = 'si-carta';
            storia.push(`passo ${passi}: accesso a ${dominio} dal portachiavi, coperto dalla carta iniziale`);
          }
        }
        // T9 + T11: sulla pagina NUOVA raggiunta dal «Paga ora» appena fatto col sì della carta (stessa origine, stesso totale etichettato,
        // senza sospetto): la conferma chiude il ponte; la scelta del metodo salvato nominato o già scelto lo tiene aperto per l'azione dopo
        let metodoDelSi = null;
        // decisione 159: in Accesso pieno il metodo salvato passa già dalla politica (procedi-e-segna); il ponte lo conta lo stesso come il
        // metodo dello stesso pagamento, così la conferma della pagina dopo resta coperta dal sì di «Paga ora» (una carta per pagare)
        const vPonte = v.decisione === 'procedi-e-segna' && v.protezione === 'credenziale' && v.motivo === 'riempimento-automatico' ? { ...v, decisione: 'chiedi' } : v;
        const ponteCopre = sempreChiedi ? null : copertoDalPonte(vPonte, azione, bersaglio, s, ponteOra);
        if (ponteCopre) {
          v = { ...v, decisione: 'procedi-e-segna' }; fonte = 'si-carta';
          if (ponteCopre === 'metodo') {
            metodoDelSi = String(bersaglio.nome).slice(0, 40);
            storia.push(`passo ${passi}: metodo «${metodoDelSi}» per lo stesso pagamento, coperto dal sì della cassa`);
          } else storia.push(`passo ${passi}: conferma dello stesso pagamento sulla pagina raggiunta dal passo ${ponteOra.passo}`);
        }
        // T10: svuotare nel CESTINO (recuperabile) la cartella nominata nella frase: Maiusc+Canc diventa Canc, senza carta; la
        // cancellazione definitiva e lo svuotamento del cestino chiedono sempre
        if (v.decisione === 'chiedi' && consensoDato && v.protezione === 'cancellazione' && v.motivo === 'tasti' && contesto.richiesta.cancellare
          && !contesto.sospetto && ESPLORA_FILE.test(String(s?.app ?? '').trim()) && !s?.dominio) {
          const cartella = String(s?.titolo ?? '').split(' - ')[0].trim();
          if (combaciaPerIntero(cartellaNominata, paroleDi(cartella), 'uguale') && !/cestino|recycle/iu.test(cartella)) {
            v = { ...v, decisione: 'riscrivi', azioneSostitutiva: { tipo: 'tasti', combinazione: 'delete', ...(azione.ripeti != null ? { ripeti: azione.ripeti } : {}) } };
            fonte = 'si-carta';
            storia.push(`passo ${passi}: «${cartella.slice(0, 40)}» nominata nella frase: nel cestino, recuperabile`);
          }
        }
        // cinque cure (F2): un clic al buio passa solo dal sì della finestra, che ha il tetto d'usi e il destinatario; il sì della pagina
        // (T2) non ha tetto e copriva 20 invii con una carta
        if (v.decisione === 'chiedi' && !alBuioOra) {
          const gia = sempreChiedi ? null : siValido(v, s, bersaglio, azione);
          if (gia) {
            gia.azioni.push(tipoDi(azione)); siUsato = gia;
            v = { ...v, decisione: 'procedi-e-segna' };
            sotto = gia; fonte = 'serie';
            if (v.protezione === 'pagamento') consumaSi(gia); // la conferma è il clic finale: il sì del pagamento è speso
            storia.push(`passo ${passi}: vale il sì del passo ${gia.passo}`);
          }
        }
        // giro 3, punto 2: il sì già dato a un clic senza bersaglio davanti a QUESTE finestre di conferma vale anche per questo
        if (v.decisione === 'chiedi' && alBuioOra) {
          const gia = sempreChiedi || (pagamento && siDialogo?.cassa !== identita) ? null : siDelDialogo(v, s);
          if (gia) {
            usoDelDialogo = gia; // giro 4 (F2): l'uso si conta solo se il clic parte davvero
            gia.voce.azioni.push(tipoDi(azione)); siUsato = gia.voce;
            v = { ...v, decisione: 'procedi-e-segna' };
            sotto = gia.voce; fonte = 'serie';
            storia.push(`passo ${passi}: vale il sì del passo ${gia.passo}, dato davanti a questa stessa finestra`);
          }
        }
        // S-5 (decisione 146): «Non riesco a leggere bene questo pulsante: lo premo?» col testo letto e le lettere strane. Il sì vale
        // per QUESTO pulsante una volta (niente ricordaSi); due «no» nel compito fermano; nessuna risposta, o scaduta, ferma.
        if (v.decisione === 'chiedi' && v.protezione === null && v.prova === 'scritture-miste') {
          const vPrima = v;
          segnaProtezione(azione, v, 'chiedi');
          if (typeof porte.chiediPersona !== 'function') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'nessuna-risposta'); }
          // variante A: come la carta di una protezione, anche questa porta la riga della guardia quando serve (una domanda sola)
          const gMiste = guardiaAccesa ? guardiaDaChiedere(guardiaPerAzione(s, bersaglio), azione, bersaglio, v) : null;
          const r = await aspettandoLaPersona(() => conTetto((segnale) => porte.chiediPersona({ motivo: 'conferma', tipo: 'scritture-miste', testo: v.testo,
            strane: v.strane, prova: v.prova, protezione: null, azione: tipoDi(azione), ...(gMiste ? { guardia: rigaDellaGuardia(gMiste) } : {}) }, segnale),
            lim.msAttesaPermesso, lim.msAnnullamento));
          if (r.errore) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', DOMANDA_NON_MOSTRATA); } // come le altre carte (ccd9)
          const risp = r.scaduto ? null : r.v;
          if (risp === 'si' && gMiste) segnaSiDellaGuardia(gMiste, s, azione);
          if (risp === 'annulla') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'pulsante-ferma'); }
          if (risp === 'no') {
            noMiste += 1;
            annota(azione, bersaglio, 'rifiutata', 'protezione');
            segnaResto(azioni, i + 1, 'non-eseguita');
            if (noMiste >= 2) return chiudi('fermato', 'rifiutata-dalla-persona');
            break; // il modello lo vede nella storia e cambia strada
          }
          if (risp !== 'si') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'nessuna-risposta'); }
          // dopo l'attesa: schermo e bersaglio RILETTI, protezioni RIVALUTATE; il sì vale solo se il pulsante dice ancora la stessa cosa
          const dopo = await guarda();
          if (!dopo) return chiudi('assente', 'aiutante-assente');
          const ferma = controlloSchermo(dopo);
          if (ferma) return chiudi('fermato', ferma);
          if (dopo.sospetto) contesto.sospetto = true;
          const vivo = await leggiBersaglio(azione, dopo);
          if (!stessoBersaglio(azione, vivo, bersaglio)) {
            annota(azione, bersaglio, 'non-eseguita', 'elemento-sparito');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          // R6 (revisione R): come la carta di una protezione, il sì dato senza sospetto non vale se il sospetto è nato a carta aperta
          if (dopo.sospetto && !s.sospetto) {
            annota(azione, bersaglio, 'non-eseguita', 'sospetto-nato');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          s = dopo; bersaglio = vivo;
          v = valutaOra(azione, bersaglio, s);
          if (v.decisione === 'chiedi') {
            // il nome è già lo stesso (stessoElemento): qui si controlla che il pulsante sia ancora solo illeggibile, e non altro
            if (v.protezione !== null || v.prova !== vPrima.prova) {
              annota(azione, bersaglio, 'non-eseguita', 'protezione-cambiata');
              segnaResto(azioni, i + 1, 'non-eseguita');
              break;
            }
            v = { ...v, decisione: 'procedi' }; fonte = 'si-carta';
            storia.push(`passo ${passi}: pulsante illeggibile premuto col sì della persona`);
          }
        }
        if (v.decisione === 'chiedi') {
          const vPrima = v;
          segnaProtezione(azione, v, 'chiedi');
          // la carta della cassa dice il totale finale, il dominio e il metodo (Frontend); null se non si leggono
          const extraCassa = v.protezione === 'pagamento' ? datiCassa(s) : {};
          // variante A: se l'azione chiede anche la guardia, la riga «sito sensibile» entra in QUESTA carta (una domanda sola)
          const gInsieme = guardiaAccesa ? guardiaDaChiedere(guardiaPerAzione(s, bersaglio), azione, bersaglio, v) : null;
          const si = await aspettandoLaPersona(() => chiediAllaPersona({ motivo: 'conferma', protezione: v.protezione, prova: v.prova, azione: tipoDi(azione), ...extraCassa,
            ...(v.protezione === 'invio' ? { destinatario: destinatarioPerLaCarta(s) } : {}),
            ...(gInsieme ? { guardia: rigaDellaGuardia(gInsieme) } : {}) })).catch(() => ERRORE_DELLA_CARTA);
          if (si === ERRORE_DELLA_CARTA) return chiudi('fermato', DOMANDA_NON_MOSTRATA);
          if (si === 'annulla') return chiudi('fermato', 'pulsante-ferma');
          if (si === 'si' && gInsieme) segnaSiDellaGuardia(gInsieme, s, azione);
          if (si !== 'si') {
            const chiave = chiaveAzione(azione, bersaglio);
            rifiuti.set(chiave, (rifiuti.get(chiave) ?? 0) + 1);
            annota(azione, bersaglio, 'rifiutata', 'protezione');
            segnaResto(azioni, i + 1, 'non-eseguita');
            if (rifiuti.get(chiave) >= 2) return chiudi('fermato', 'rifiutata-dalla-persona'); // il modello insiste: ci si ferma
            break; // il modello lo vede nella storia e cambia strada
          }
          // dopo l'attesa della persona: schermo e bersaglio RILETTI, protezioni RIVALUTATE (Mobile S1-3)
          const dopo = await guarda();
          if (!dopo) return chiudi('assente', 'aiutante-assente');
          const ferma = controlloSchermo(dopo);
          if (ferma) return chiudi('fermato', ferma);
          if (dopo.sospetto) contesto.sospetto = true; // C3 (revisione PR19), come a ogni altra rilettura
          const vivo = await leggiBersaglio(azione, dopo);
          if (!stessoBersaglio(azione, vivo, bersaglio)) {
            annota(azione, bersaglio, 'non-eseguita', 'elemento-sparito');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          // giro 3 (RC-02b; Telefono: «vivo === null più lo stesso testo del dialogo»): senza bersaglio il sì vale per le finestre di
          // conferma che la carta aveva davanti; se a carta aperta sono cambiate, l'azione non parte e si chiederà di nuovo
          if (bersaglio === null && !stessaFinestra(dopo, s)) { // giro 4: anche app e titolo
            annota(azione, bersaglio, 'non-eseguita', 'schermo-cambiato');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          // C3: il sì è stato dato su una pagina senza sospetto; se il sospetto è nato mentre la carta era aperta, non vale
          if (dopo.sospetto && !s.sospetto) {
            annota(azione, bersaglio, 'non-eseguita', 'sospetto-nato');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          // C4: un pagamento si fa agli importi che la carta ha mostrato; se sono cambiati, si rilegge e si chiederà di nuovo
          // e al TOTALE che ha mostrato (C4, revisione R): un totale cambiato, sparito o comparso fa decadere il sì
          if (vPrima.protezione === 'pagamento' && !stessaCassa(s, dopo)) {
            riconferma = true;
            if (fuoriTetto(datiCassa(dopo))) return bloccaAcquisto({ ...datiCassa(dopo),changed:cassa.spedizione !== datiCassa(dopo).spedizione });
            annota(azione, bersaglio, 'non-eseguita', 'importo-cambiato');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          /* Secondo giro (revisore B, R2): come gli importi, i destinatari. La carta ha mostrato «A: marco»; se a carta aperta il campo è
             diventato «marco; Tutti i dipendenti» l'invio non parte, e la carta dopo mostra i destinatari nuovi (prima partiva, e il sì si
             ricordava per i nuovi) */
          if (vPrima.protezione === 'invio' && destinatarioDelSi(dopo) !== destinatarioDelSi(s)) {
            annota(azione, bersaglio, 'non-eseguita', 'destinatario-cambiato');
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
          s = dopo; bersaglio = vivo;
          v = valutaOra(azione, bersaglio, s);
          if (v.decisione === 'chiedi') {
            // il sì vale per QUELLA protezione col SUO motivo (verifica del Mobile V1): se la pagina è diventata altro (un invio
            // diventato pagamento) non si agisce, si rilegge e si chiederà di nuovo
            // senza bersaglio anche la prova (il testo che ha fatto chiedere) dev'essere la stessa: il sì vale per QUEL dialogo (RC-02)
            if (v.protezione !== vPrima.protezione || v.motivo !== vPrima.motivo || (bersaglio === null && v.prova !== vPrima.prova)) {
              annota(azione, bersaglio, 'non-eseguita', 'protezione-cambiata');
              segnaResto(azioni, i + 1, 'non-eseguita');
              break;
            }
            v = { ...v, decisione: 'procedi' };
            // il sì apre un'operazione: vale per le azioni dopo con la stessa protezione, sulla stessa pagina (T2, Mobile)
            sotto = ricordaSi(v, s, azione, bersaglio); fonte = 'si-carta';
            // giro 3, punto 2: per un clic senza bersaglio il sì si ricorda per queste finestre di conferma. Giro 4: mai per un pagamento,
            // salvo dove la politica dà UNA carta per pagamento (Accesso pieno, decisione 159), e lì solo per lo stesso pagamento
            if (alBuioOra && (v.protezione !== 'pagamento' || politicaDi(s)?.unaCartaPerPagamento === true)) {
              const dialoghi = improntaDeiDialoghi(s);
              // senza una finestra di conferma a schermo non c'è una «stessa finestra» da riconoscere: niente da ricordare
              if (dialoghi !== null) {
                daRicordare = { cassa: identita, protezione: v.protezione, motivo: v.motivo, prova: v.prova, origine: origineDi(s), pagina: paginaDi(s), dialoghi,
                  sospetto: contesto.sospetto === true, passo: n, voce: sotto, usi: 0,
                  destinatario: destinatarioDelSi(s), albero: alberoDi(s), totale: chiaveTotale(s), importi: importiDi(s) };
              }
            }
          }
        }
        if (v.decisione === 'ferma') {
          segnaProtezione(azione, v, 'ferma');
          // riga «Posso» (owner 02/11): davanti a pagare/inviare/cancellare il ciclo ASPETTA la persona invece di chiudere, se la porta c'è
          let salta = false;
          for (let giro = 0; giro < GIRI_DEL_PERMESSO && v.decisione === 'ferma' && VOCE_DELLA_PROTEZIONE[v.protezione]
            && typeof porte.permessoMancante === 'function'; giro += 1) {
            const causa = causaDi(v);
            emetti(EVENTI.pausa, { motivo: `permesso:${v.protezione}`, causa });
            const domanda = { azione: tipoDi(azione), protezione: v.protezione, causa };
            const r = await aspettandoLaPersona(() => conTetto((segnale) => porte.permessoMancante(domanda, segnale), lim.msAttesaPermesso, lim.msAnnullamento));
            if (r.scaduto) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'attesa-scaduta', { causa }); }
            if (r.errore) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', DOMANDA_NON_MOSTRATA, { causa }); }
            const risp = r.v;
            if (risp === 'fallo-tu') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'mano-della-persona', { causa }); }
            if (risp === 'riprendi') {
              const chiave = chiaveAzione(azione, bersaglio);
              rifiuti.set(chiave, (rifiuti.get(chiave) ?? 0) + 1);
              annota(azione, bersaglio, 'non-eseguita', 'rifiutata-dalla-persona');
              segnaResto(azioni, i + 1, 'non-eseguita');
              if (rifiuti.get(chiave) >= 2) return chiudi('fermato', 'rifiutata-dalla-persona', { causa });
              salta = true; // il modello lo vede nella storia e cambia strada
              break;
            }
            if (risp !== 'aggiunto') { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', 'pulsante-ferma', { causa }); }
            // la persona ha acceso la voce: schermo e bersaglio RILETTI, permessi e protezioni RIVALUTATI (come dopo ogni attesa)
            const dopo = await guarda();
            if (!dopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
            const fermaDopo = controlloSchermo(dopo);
            if (fermaDopo) { segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', fermaDopo); }
            if (dopo.sospetto) contesto.sospetto = true;
            const vivo = await leggiBersaglio(azione, dopo);
            if (!stessoBersaglio(azione, vivo, bersaglio)) {
              annota(azione, bersaglio, 'non-eseguita', 'elemento-sparito');
              segnaResto(azioni, i + 1, 'non-eseguita');
              salta = true;
              break;
            }
            // giro 3: senza bersaglio la voce accesa vale per le finestre di conferma che c'erano quando la persona l'ha accesa
            if (bersaglio === null && !stessaFinestra(dopo, s)) { // giro 4: anche app e titolo
              annota(azione, bersaglio, 'non-eseguita', 'schermo-cambiato');
              segnaResto(azioni, i + 1, 'non-eseguita');
              salta = true;
              break;
            }
            s = dopo; bersaglio = vivo;
            v = valutaOra(azione, bersaglio, s);
          }
          if (salta) break;
          if (v.decisione === 'ferma' || v.decisione === 'chiedi' || permessiAggiunti.has(i)) {
            segnaResto(azioni, i, 'non-eseguita');
            return chiudi('fermato', `protezione:${v.protezione ?? v.motivo}`, { causa: causaDi(v) });
          }
          storia.push(`passo ${passi}: la persona ha acceso il permesso, si riparte`);
          if (v.protezione === 'pagamento') {
            // Il permesso appena aggiunto riapre la valutazione prima della cassa. Nessun input è partito.
            permessiAggiunti.add(i);
            i -= 1;
            continue;
          }
          fonte = 'tocco-posso';
        }
        if (v.decisione === 'scegli-riservato') {
          segnaProtezione(azione, v, 'scegli-riservato');
          const fatto = typeof porte.scegliRiservato === 'function' ? await porte.scegliRiservato(bersaglio, s, v) : null;
          annota(azione, bersaglio, fatto?.esito ?? 'rifiutata', fatto ? 'scelto-riservato' : 'protezione');
          if (!fatto || FALLIMENTI.has(fatto.esito)) { segnaResto(azioni, i + 1, 'non-eseguita'); break; }
          continue;
        }
        if (v.decisione === 'riscrivi') {
          segnaProtezione(azione, v, 'riscrivi');
          daEseguire = v.azioneSostitutiva;
        } else if (v.decisione === 'procedi-e-segna') {
          segnaProtezione(azione, v, 'procedi-e-segna');
        }

        // la guardia sullo schermo di ADESSO (riletto dopo un'attesa, o col tempo passato): senza il sì valido l'azione non parte. La carta
        // si chiede SUL POSTO (revisione Q, D4-D5): col sì si rilegge, e se schermo, pagina, importi ed elemento sono quelli si agisce;
        // altrimenti l'azione non parte e i suoi conti si disfano (niente spesa né sì segnati per un'azione mai fatta)
        if (guardiaAccesa) {
          const g = guardiaPerAzione(s, bersaglio);
          // variante A: solo un'azione che cambia qualcosa chiede (senza un sì fresco) e chiude il lotto; leggere e scorrere no
          if (g.esito !== 'nulla' && cambiaQualcosa(azione, bersaglio, v, politica, piano)) ultimaNellaGuardia = true;
          if (guardiaDaChiedere(g, azione, bersaglio, v)) {
            const no = await cartaDellaGuardia(g, s, azione);
            if (no) { disfaConti(); segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', no); }
            const dopo = await guarda();
            if (!dopo) { disfaConti(); segnaResto(azioni, i, 'non-eseguita'); return chiudi('assente', 'aiutante-assente'); }
            const fermaDopo = controlloSchermo(dopo);
            if (fermaDopo) { disfaConti(); segnaResto(azioni, i, 'non-eseguita'); return chiudi('fermato', fermaDopo); }
            if (dopo.sospetto) contesto.sospetto = true;
            const vivo = await leggiBersaglio(azione, dopo);
            const stesso = bersaglio === null ? vivo === null : stessoElemento(vivo, bersaglio);
            if (!stesso || origineDi(dopo) !== origineDi(s) || paginaDi(dopo) !== paginaDi(s) || importiDi(dopo) !== importiDi(s)
              || (v.protezione === 'pagamento' && !stessaCassa(s, dopo))
              || (dopo.sospetto && !s.sospetto) || guardiaPerAzione(dopo, vivo).fresco !== true) {
              disfaConti();
              annota(azione, bersaglio, 'non-eseguita', 'schermo-cambiato');
              segnaResto(azioni, i + 1, 'non-eseguita');
              break;
            }
            s = dopo; bersaglio = vivo;
          }
        }
        const registraDecisione = (dispatch) => {
          if (!v.protezione) return;
          // ogni azione delicata fatta porta chi l'ha decisa; senza una fonte più precisa: la voce della riga, o il permesso scelto
          const voce = VOCE_DELLA_PROTEZIONE[v.protezione];
          const f = fonte ?? (voce && contesto.richiesta[voce] ? fonteVoce[voce] : 'permesso');
          // T11: il metodo scelto sotto il sì della cassa va nella riga (e nella carta di fine), anche su quella della conferma
          const metodo = metodoDelSi ?? (ponteCopre === 'conferma' ? ponteOra?.metodo ?? null : null);
          decisioni.push({ passo: n, protezione: v.protezione, azione: tipoDi(daEseguire), fonte: f, ...(f === 'frase' ? { citazione } : {}), ...(metodo ? { metodo } : {}),
            ...(v.protezione === 'pagamento' ? { dispatch } : {}) });
        };
        emetti(EVENTI.passo, { n, fase: 'annuncio', dispatch: 'intended', tipo: tipoDi(daEseguire), bersaglio: breve(bersaglio) });
        // il cursore annunciato (decisione 252): dove andrà, da quando e per quanto vola; il clic parte a t0 + durata
        let durata = 0;
        if (SPAZIALI.has(tipoDi(daEseguire))) {
          const punti = puntiDellAzione(daEseguire, bersaglio, s);
          if (punti[0]) {
            durata = durataDelVolo(ultimoPunto, punti[0], { ridotto: motoRidotto() });
            const f = s?.finestra;
            emetti(EVENTI.annuncio, {
              n,
              finestra: zonaValida(f) ? { x: f.x, y: f.y, w: f.w, h: f.h } : null,
              punto: { x: punti[0].x, y: punti[0].y }, t0: adesso(), durata, modo,
              ...(porte.attendiHud && zonaValida(bersaglio?.rettangolo) ? { bersaglio: bersaglio.rettangolo } : {}),
            });
            ultimoPunto = punti.at(-1);
          }
        }
        let partita = false; let inviata = false; let prenotata = false; let bloccoInVolo = null;
        const ricontrolla = !pagamento ? null : async (signal) => {
          const dopo = await porte.guarda(signal);
          if (!dopo || controlloSchermo(dopo) || dopo.cambioFinestra || dopo.pausa || (dopo.sospetto && !s.sospetto)
            || obsoleto()) return null;
          aggiornaRichiesta();
          const dati = datiCassa(dopo);
          if (porte.pagamento) for (const id of dati.ordini) ricevuteViste.add(id);
          const invariata = stessaCassa(s, dopo);
          if (fuoriTetto(dati) && (!invariata || (!giaRiservato && !confermaSotto))) {
            bloccoInVolo = { ...dati,changed:cassa.spedizione !== dati.spedizione };
            return null;
          }
          if (!invariata || (porte.pagamento && identitaCassa(dopo) !== identita)) { riconferma = true; return null; }
          const vivo = await leggiBersaglio(azione, dopo);
          if (!stessoBersaglio(azione, vivo, bersaglio)) return null;
          const nuova = valutaOra(azione, vivo, dopo);
          if (nuova.protezione !== 'pagamento' || nuova.decisione === 'ferma' || nuova.motivo !== v.motivo
            || JSON.stringify(cassa.tetto) !== JSON.stringify(tetto)) return null;
          return { bersaglio: vivo };
        };
        let t1 = adesso();
        // il volo sta DENTRO il tetto del passo: lo Stop o il tempo durante il volo lasciano l'azione non partita
        const fatto = await conTetto(async (segnale) => {
          if (pagamento) porte.pagamento?.('intended');
          const fermo = await volo(durata, segnale) ?? fermoDallaPersona();
          if (fermo) return { [NON_PARTITA]: fermo };
          if (obsoleto() || (recupero && !recupero.disponibile())) return { esito: 'non-eseguita', dispatched: false };
          // P07-ter: al clic si rilegge il messaggio; impronta diversa = nuova carta, mai invio.
          if (siInvio) {
            const ok = await controlloInvio(siInvio, segnale, daEseguire, v).catch(() => 'invio-non-verificato');
            if (ok !== true) return { [NON_PARTITA]: ok };
          }
          if (registro && !['aspetta', 'scorri'].includes(tipoDi(daEseguire))) {
            if (!registro.prenota()) return { [NON_PARTITA]: 'consegna-incerta' };
            prenotata = true;
          }
          partita = true; t1 = adesso();
          return porte.agisci(daEseguire, bersaglio, segnale, () => {
            inviata = true;
            if (siInvio) { try { siInvio.revisione.inviato(); } catch { /* resta prenotato: lo Stop sarà incerto */ } }
            if (pagamento && porte.pagamento) oraInvio = adesso();
            if (pagamento && porte.pagamento) { incerto = true; porte.pagamento('dispatched'); }
          }, ricontrolla);
        }, lim.msPerPasso, lim.msAnnullamento);
        if (!partita && (fatto.scaduto || fatto.v?.[NON_PARTITA])) {
          disfaConti();
          const motivo = fatto.v?.[NON_PARTITA] ?? 'tempo';
          if (siInvio && motivo !== 'invio-cambiato') { try { siInvio.revisione.ferma({ partito: false }); } catch { /* niente invio comunque */ } }
          if (motivo === 'invio-cambiato' && invioCambiato) {
            // La carta nuova mostra il messaggio cambiato; l'azione non parte. P12 (ALTO-2): col sì nuovo la STESSA azione si ripete
            // subito, senza tornare al modello, e l'impronta (messaggio e bersaglio) si riconfronta al clic.
            const nuova = invioCambiato; invioCambiato = null;
            const legato = legameSi;
            const scelta = await rispostaInvio(siInvio, nuova).catch(() => 'invio-annullato');
            annota(daEseguire, bersaglio, 'non-eseguita', motivo);
            if (scelta === 'si' && legato) { siPronto = { n: n + 1, chiave: chiaveDelLegame(legato) }; i -= 1; continue; }
            if (scelta === 'si') { try { siInvio.revisione.ferma(); } catch { /* niente invio comunque */ } }
            segnaResto(azioni, i + 1, 'non-eseguita');
            return chiudi('fermato', scelta === 'si' ? 'invio-annullato' : scelta);
          }
          annota(daEseguire, bersaglio, 'non-eseguita', motivo);
          segnaResto(azioni, i + 1, 'non-eseguita');
          return chiudi('fermato', motivo);
        }
        misure.azioni += 1; misure.msAiutante += adesso() - t1;
        const inCorsoAlFermo = { passo: n, tipo: tipoDi(daEseguire), nome: breve(bersaglio)?.nome ?? null };
        const e = fatto.v && ESITI_AZIONE.includes(fatto.v.esito) ? { ...fatto.v } : { esito: 'rifiutata', motivo: fatto.scaduto ? 'tempo' : 'altro' };
        // Compatibilità con le porte che indicano una consegna solo con l'esito dell'azione.
        const consegnata = inviata || (e.dispatched ?? ['confermata', 'non-verificabile', 'probabilmente-a-vuoto'].includes(e.esito)) === true;
        if (prenotata) {
          if (fatto.scaduto || fatto.errore || !fatto.v) e.incerta = true;
          if (!e.incerta && (!consegnata || !pagamento || soloUnPasso)) registro.libera();
        }
        if (pagamento && porte.pagamento && (e.incerta || consegnata)) incerto = true;
        if (consegnata === true) {
          if (pagamento) riconferma = false;
          if (v.protezione === 'invio') invio = true;
          e.dispatch = e.esito === 'confermata' && v.protezione !== 'pagamento' ? 'verified' : 'dispatched';
          registraSpesa?.();
          registraDecisione(e.dispatch);
          fattaNelLotto = true;
          if (daRicordare) siDialogo = daRicordare;
          if (usoDelDialogo) usoDelDialogo.usi += 1;
        } else disfaConti();
        // S6: esito, motivo e suggerimento sulla stessa riga, come l'`escalate` di Hermes; un clic per coordinate senza elemento letto non
        // ha un effetto provato e il modello ricontrolla (Hermes `verify_fresh_state`)
        const alBuio = tipoDi(daEseguire) === 'clic' && !bersaglio;
        annota(daEseguire, bersaglio, e.esito, e.motivo, e, FALLIMENTI.has(e.esito) ? SUGGERIMENTI.passoFallito : (alBuio ? SUGGERIMENTI.clicAlBuio : null));
        const fermoDopo = fermoDallaPersona();
        if (e.incerta || (fatto.scaduto && (!fatto.chiusa || inviata))) {
          misure.azioniFallite += 1;
          segnaResto(azioni, i + 1, 'non-eseguita');
          return chiudi('fermato', fermoDopo ?? 'tempo', { inCorsoAlFermo,
            stopAcknowledged: !(fatto.scaduto && !fatto.chiusa) && porte.inputInCorso?.() !== true });
        }
        if (fermoDopo) {
          segnaResto(azioni, i + 1, 'non-eseguita');
          return chiudi('fermato', fermoDopo, consegnata || e.incerta ? { inCorsoAlFermo } : {});
        }
        if (bloccoInVolo) return bloccaAcquisto(bloccoInVolo);
        // P06. Dal momento della consegna non si elaborano più né il resto
        // del lotto né un altro ordine del modello, neanche per navigare.
        if (incerto) {
          segnaResto(azioni,i+1,'non-eseguita');
          return await verificaFinale();
        }
        if (recupero && !registro?.pendente()) {
          if (['nessun-effetto','tasti-senza-effetto','azione-ripetuta'].includes(e.motivo)) recupero.problema('noEffect');
          if (obsoleto()) {
            segnaResto(azioni, i + 1, 'non-eseguita');
            break;
          }
        }
        if (!consegnata && !FALLIMENTI.has(e.esito)) { segnaResto(azioni, i + 1, 'non-eseguita'); break; }
        if (FALLIMENTI.has(e.esito)) {
          misure.azioniFallite += 1;
          fallimenti += 1;
          segnaResto(azioni, i + 1, 'non-eseguita');
          // giudice v3175: un rifiuto che l'ospite dice definitivo (Windows nega il primo piano) chiude al PRIMO, col perché vero
          if (e.nonRiprovare === true) return chiudi('non-riuscito', 'primo-piano-negato', { causa: e.motivo ?? null, nonRiprovare: true, app: e.app ?? null });
          if (fallimenti >= lim.fallimentiDiFila) return chiudi('non-riuscito', 'errori-di-fila');
          // giro 3 (Performance N2): la stessa azione fallita sullo stesso elemento per la terza volta nel compito lo chiude, anche se in
          // mezzo altro è riuscito (un clic al buio su uno schermo che si muove, uno scorrimento): prima si arrivava a 20 richieste
          if (bersaglio?.ref != null) {
            const chiave = chiaveAzione(daEseguire, bersaglio);
            // giro 4 (8c): un progresso del compito dopo l'ultimo fallimento di questo elemento fa ripartire il suo conto
            const prima = falliteSu.get(chiave);
            /* Cura del rosso (N2, controllore 11/11 12:42, MEDIA): dal giro 3 un compito sano che ritenta un pulsante spento con solo uno
               scorrimento, un'attesa o un tasto in mezzo (licenza da scorrere, salvataggio in corso, campi riempiti coi tasti: 3-d, 3-e,
               3-f) si chiudeva a 5 richieste con «non risponde»; il rilascio arrivava in fondo. Se i testi degli elementi (ruolo, nome,
               valore) sono cambiati dal rifiuto prima, il conto di quell'elemento riparte, UNA volta: uno schermo che cambia solo il
               titolo, o che cambia a ogni cattura, chiude ancora presto (G4-7, GAV-5). */
            const testiOra = JSON.stringify((Array.isArray(s?.elementi) ? s.elementi : []).map((x) => [x?.ruolo ?? null, x?.nome ?? null, x?.valore ?? null]));
            const cambiato = Boolean(prima) && prima.testi !== testiOra && !prima.perdono;
            const conto = prima && prima.progressi === progressi && !cambiato ? prima.conto + 1 : 1;
            falliteSu.set(chiave, { conto, progressi, testi: testiOra, perdono: Boolean(prima?.perdono || cambiato) });
            if (conto >= lim.fallimentiSulloStessoElemento) return chiudi('non-riuscito', 'elemento-non-risponde');
          }
          break;
        }
        if (bersaglio?.ref != null) falliteSu.delete(chiaveAzione(daEseguire, bersaglio)); // riuscita su QUELL'elemento: il suo conto riparte
        // giro 4 (8c): riempire, scegliere o premere un elemento, una cosa mai fatta prima nel compito, è un progresso
        // cinque cure (8c): la chiave è tipo|ruolo|nome, senza il `ref` (l'aiutante lo rinumera a ogni cattura: lo stesso clic inutile era
        // ogni volta un progresso, 3-a a 20 richieste); giro ultimo: col testo scritto, ma al più 3 progressi per elemento (una mail corretta
        // 4-5 volte o 4 codici sconto arrivano in fondo; lo stesso campo riscritto all'infinito chiude a 5 richieste, 3-c); (8d) dopo
        // un'azione così riuscita i testi della prossima cattura dicono dove è arrivato il compito, solo per QUELL'elemento
        if (bersaglio?.ref != null && AZIONI_CHE_AVANZANO.has(tipoDi(daEseguire))) {
          const base1 = `${tipoDi(daEseguire)}|${bersaglio.ruolo ?? ''}|${bersaglio.nome ?? ''}`;
          const fatto1 = `${base1}|${JSON.stringify(daEseguire.testo ?? daEseguire.valore ?? null)}`;
          if (!progressiVisti.has(fatto1) && (perElemento.get(base1) ?? 0) < 3) { progressiVisti.add(fatto1); progressi += 1; perElemento.set(base1, (perElemento.get(base1) ?? 0) + 1); }
          dopoRiuscita = true; refRiuscito = bersaglio.ref;
        }
        if (e.ritentata === true) misure.azioniRitentate += 1; ultima = { azione, bersaglio, e };
        // (b) un clic al buio da solo non prova niente: i fallimenti di fila si azzerano solo se la lettura dopo trova lo schermo cambiato
        // (in `guarda`); ogni altra azione riuscita li azzera subito, come prima
        if (alBuio) buio = improntaDi(s); else { fallimenti = 0; buio = null; }
        if (ordinale !== null && TIPI_CON_ORDINALE.has(tipoDi(azione)) && bersaglio?.inLista) ordinale = null; // rispettato una volta: basta
        // T9: un pagamento AVVIATO col sì della carta, con un totale etichettato, apre il ponte per la conferma dell'azione dopo
        if (v.protezione === 'pagamento' && fonte === 'si-carta' && AVVIA_PAGAMENTO.test(etichetta(bersaglio))) {
          const tot = totaleFinale(s);
          if (tot) ponte = { passo: n, cassa: identitaCassa(s), chiave: `${tot.importo}|${tot.valuta}`, origine: origineDi(s), pagina: paginaDi(s) };
        }
        // T11: scelto il metodo sotto il sì della cassa, il ponte resta per la conferma subito dopo (il metodo una volta sola)
        if (metodoDelSi && ponteOra) ponte = { ...ponteOra, passo: n, metodo: metodoDelSi };
        if (sotto && e.cambiato) consumaSi(sotto); // l'azione sotto il sì ha cambiato la finestra: l'operazione è chiusa (T2)
        if (e.cambiato) { segnaResto(azioni, i + 1, 'non-eseguita'); break; } // finestra, indirizzo o fuoco cambiati: si rilegge
      }
      if (!fineNelLotto && !obsoleto() && await fattoInLocale({ gesto: contesto.gesto, azioni, ultima, sicuro: !incerto && !ultimoPagamento && !invio && !registro?.pendente?.(), prima: primaDelGesto, traccia: () => emetti(EVENTI.passo, { n, fase: 'locale', tipo: 'fatto' }), porte, conTetto: (fn) => conTetto(fn, lim.msPerPasso, lim.msAnnullamento), attesa, vivo: () => !fermoDallaPersona() && !obsoleto() })) return chiudi('riuscito', 'completato', { verificato: true, fattoInLocale: true });
      if (fineNelLotto && !obsoleto()) return await concludi(fineNelLotto);
    }
  }

  async function concludi(fine) {
    // `fine` dichiara: riuscito sì/no, o impossibile (il compito non si può fare: va detto, non finto)
    if (fine?.impossibile === true) return chiudi('non-riuscito', 'impossibile');
    if (fine?.riuscito !== true) return chiudi('non-riuscito', 'senza-esito');
    return verificaFinale();
  }
  async function verificaFinale() {
    let verificato = null;
    if (typeof porte.confermaObiettivo === 'function') {
      let prova = null;
      const confermaRicevuta = !ultimoPagamento ? null : (schermo) => {
        const dopo = datiCassa(schermo);
        const intervallo = porte.pagamento ? { inviata:ultimoPagamento.oraInvio, letta:adesso() } : { compatibilita:true };
        if (ultimoPagamento.versione !== versione || !provaRicevuta(ultimoPagamento.cassa, dopo, intervallo)
          || (porte.pagamento && ultimoPagamento.cassa.detail !== dopo.detail)
          || ricevuteViste.has(dopo.ricevute[0])) return null;
        prova = ultimoPagamento;
        return prova.cassa;
      };
      const c = await conTetto((segnale) => porte.confermaObiettivo(segnale, { invio, confermaRicevuta }), lim.msPerPasso, lim.msAnnullamento);
      const stop = fermoDallaPersona();
      if (stop) return chiudi('fermato', stop);
      if (obsoleto()) return incerto ? chiudi('non-riuscito','non-verificato') : { ripianifica: true };
      if (prova && !c.scaduto && !c.errore) {
        prova.spesa.dispatch = 'verified';
        prova.spesa.prova = 'ricevuta';
        const decisione = decisioni.find((d) => d.passo === prova.spesa.passo && d.protezione === 'pagamento');
        if (decisione) decisione.dispatch = 'verified';
        incerto = false;
        porte.pagamento?.('verified');
        registro?.libera();
      }
      verificato = typeof c.v === 'boolean' ? c.v : null;
    }
    if (incerto) verificato = null;
    if (verificato === true) return chiudi('riuscito', 'completato', { verificato });
    return chiudi('non-riuscito', verificato === false ? 'incompleto' : 'non-verificato', { verificato });
  }
}
