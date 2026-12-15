/*
 * Gli allegati del composer: cosa si può attaccare a un messaggio, e quanto costa attaccarlo.
 *
 * Decisioni del 04/09: B4 «il + serve SOLO ad allegare» (il Capability hub esce dal composer),
 * B6 «allega tutte e quattro le cose: file del workspace · file dal disco · immagini · ultimo
 * screenshot», B7 «incolla E trascina, entrambi», B9 «ogni allegato dichiara quanto contesto costa,
 * in token stimati — è il nostro +1: nessun concorrente lo fa».
 *
 * ⛔ La stima è una STIMA, e si dice. Il conto vero lo fa il modello quando riceve il messaggio;
 * qui si risponde alla domanda che una persona si fa prima di premere invio: «questo allegato mi
 * mangia il contesto?». Meglio un numero dichiarato approssimato che nessun numero.
 *
 * Ricerca 06/09/2026, prima di scrivere:
 * - un'immagine vale circa `larghezza × altezza / 750` token, con un tetto intorno a 1.568;
 * - GPT-4o usa i riquadri: 85 token di base più 170 per ogni riquadro da 512 px;
 * - Gemini usa riquadri da 768 px a 258 token l'uno;
 * - per il testo la regola d'uso comune è ~4 caratteri per token sulle lingue latine;
 * - e il consiglio che vale per tutti: i byte di un'immagine bruciano la finestra in fretta, quindi
 *   dove si può si passa il PERCORSO invece del contenuto (assistant-ui, Macha AI, marzo 2026).
 * Fonti: mochify.app «LLM image token costs», tokencost.app «Vision API cost per image»,
 * jamesmcroft/openai-image-token-calculator, assistant-ui «File attachments».
 */

/** Le quattro vie del «+», nell'ordine in cui si usano (B6). */
/* 03/10/2026, seconda ondata della lingua: etichetta e aiuto si leggono dal dizionario (`chat.attachments.via.*`), nella lingua
   corrente; `id` e `icona` sono dati di logica. */
import { t, linguaCorrenteDiT } from './lingua.js';
import { presentazioneFileLibreria } from './libreria-scheda.js';
import { dimensioneLeggibile } from './conversazione.js';
import { TETTI_ALLEGATI_CONDIVISI } from '../../../src/allegati-tetti.mjs'; // riga 8 (PC 0.2.7): i tetti da un posto solo, uguali al server e all aiutante Go
/* Owner 03/10/2026 «ogni parola in inglese e italiano»: anche il numero del costo segue la lingua (1.3k / 1,3k). */
const localeUI = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT');
const via = (id, icona) => Object.freeze(Object.defineProperties({ id, icona }, {
  etichetta: { enumerable: true, get: () => t(`chat.attachments.via.${id}.label`) },
  aiuto: { enumerable: true, get: () => t(`chat.attachments.via.${id}.help`) },
}));
export const VIE_ALLEGATO = Object.freeze([
  via('workspace', 'i-folder'),
  via('disco', 'i-file'),
  via('immagine', 'i-image'),
  via('schermata', 'i-camera'),
]);

/*
 * Decisione B8: «i tetti (quanti file, quanto grandi) scritti nel foglio, non scoperti sbattendoci».
 * Stanno qui perché sono dati, non frasi: il menu li scrive, la riga li fa rispettare, e la prova
 * unitaria li legge da un posto solo.
 */
export const TETTI_ALLEGATI = Object.freeze({
  quanti: TETTI_ALLEGATI_CONDIVISI.perMessaggio,
  caratteriPerAllegato: 200_000, // ~50k token: oltre, un file da solo mangia mezza finestra
});

/**
 * D28 del collaudo del 02/11: più file scelti insieme. Entrano i primi che stanno nel tetto, contando `dentro` (già allegati e in caricamento); gli altri si
 * CONTANO, così la riga dice quanti sono rimasti fuori invece di un avviso per ogni file. open-webui li rifiuta tutti se superano il tetto
 * (`src/lib/components/chat/MessageInput.svelte:1153-1165`, letto il 03/11/2026): qui si tiene ciò che sta, come la bozza (`dividiBozza`, BD24).
 */
/* N8 della seconda revisione: `valido` dice quali file `allegaFile` terrà. Uno che verrà scartato passa (lo scarto lo dice lui, col suo perché) ma non occupa un posto. */
export function sceltiNelTetto(file, { dentro = 0, tetto = TETTI_ALLEGATI.quanti, valido = () => true } = {}) {
  let liberi = Math.max(0, tetto - dentro);
  const entrano = [];
  let fuori = 0;
  for (const f of [...(file ?? [])]) {
    if (!valido(f)) entrano.push(f);
    else if (liberi > 0) { entrano.push(f); liberi -= 1; } else fuori += 1;
  }
  return { entrano, fuori };
}

/**
 * Riga 8 (PC 0.2.7, forma punto 1): un immagine va al modello visivo come immagine solo se è PNG, JPEG o WebP entro 5 MiB; oltre, o in un
 * altro formato, non si scarta più: entra come FILE (la riga «file: $TALOS_ALLEGATI/nome» e gli attrezzi della shell).
 */
export function eImmagineVisiva(file) {
  const tipo = String(file?.type || '');
  return ['image/png', 'image/jpeg', 'image/webp'].includes(tipo) && Number(file?.size) <= TETTI_ALLEGATI_CONDIVISI.byteImmagineVisiva;
}
/** N8: perché `allegaFile` scarterebbe un file prima di caricarlo (le chiavi del titolo e del corpo dell'avviso), o `null`. Una regola sola, per il tetto e per l'avviso. */
export function scartoDelFile(file) {
  return Number(file?.size) > TETTI_ALLEGATI_CONDIVISI.bytePerFile ? ['app.attachments.fileTooLarge', 'app.attachments.fileTooLargeBody'] : null;
}

/** N8: i file che il selettore ha già accettato e che aspettano il loro turno di caricamento, per bozza. Un trascinamento nel frattempo li conta. */
export function creaPrenotazioni() {
  const perBozza = new Map();
  return {
    prenota(chiave, n) { perBozza.set(chiave, Math.max(0, (perBozza.get(chiave) ?? 0) + n)); },
    quante(chiave) { return perBozza.get(chiave) ?? 0; },
  };
}

/** La frase che dichiara i tetti, quella che si legge PRIMA di sbatterci. */
export function frasiTetti() {
  return t('chat.attachments.limits', { count: TETTI_ALLEGATI.quanti, k: Math.round(TETTI_ALLEGATI.caratteriPerAllegato / 1000) });
}

/** Vero quando un allegato supera il tetto per file: non si rifiuta, si avvisa. */
export function allegatoPesante(allegato) {
  if (!allegato || allegato.tipo === 'immagine') return false;
  return Number(allegato.caratteri) > TETTI_ALLEGATI.caratteriPerAllegato;
}

const TETTO_IMMAGINE = 1568; // oltre questo il conto non sale più

/** ~4 caratteri per token: la regola d'uso sulle lingue latine. */
export function stimaTokenTesto(caratteri) {
  const n = Number(caratteri);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.ceil(n / 4);
}

/**
 * I token di un'immagine, secondo la famiglia del modello scelto.
 * @param {number} larghezza in pixel
 * @param {number} altezza in pixel
 * @param {'claude'|'openai'|'gemini'|string} [famiglia]
 */
export function stimaTokenImmagine(larghezza, altezza, famiglia = 'claude') {
  const w = Number(larghezza); const h = Number(altezza);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 0;
  if (famiglia === 'openai') {
    const riquadri = Math.ceil(w / 512) * Math.ceil(h / 512);
    return 85 + 170 * riquadri;
  }
  if (famiglia === 'gemini') {
    const riquadri = Math.ceil(w / 768) * Math.ceil(h / 768);
    return 258 * Math.max(1, riquadri);
  }
  return Math.min(TETTO_IMMAGINE, Math.ceil((w * h) / 750));
}

/** La famiglia si ricava dall'identificatore del modello: una mappa sola, niente indovinelli sparsi. */
export function famigliaModello(id) {
  const s = String(id || '').toLowerCase();
  if (/claude|anthropic/.test(s)) return 'claude';
  if (/gpt|openai|o[1-9]-/.test(s)) return 'openai';
  if (/gemini|google/.test(s)) return 'gemini';
  return 'claude'; // il conto più prudente fra i tre sulle immagini grandi
}

/** «~1,3k token» — con la tilde, perché è una stima e non deve sembrare una misura. */
export function etichettaCosto(token) {
  const n = Number(token);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1000) return `~${n} token`;
  const cifre = n < 10000 ? 1 : 0;
  return `~${new Intl.NumberFormat(localeUI(), { minimumFractionDigits: cifre, maximumFractionDigits: cifre }).format(Number((n / 1000).toFixed(cifre)))}k token`;
}

/**
 * Il costo di un allegato, qualunque sia la sua forma.
 * @param {{tipo:'testo'|'immagine', caratteri?:number, larghezza?:number, altezza?:number}} allegato
 * @param {string} [modello] l'identificatore del modello scelto
 */
export function costoAllegato(allegato, modello) {
  if (!allegato) return { token: 0, etichetta: '' };
  const token = allegato.tipo === 'immagine'
    ? stimaTokenImmagine(allegato.larghezza, allegato.altezza, famigliaModello(modello))
    : stimaTokenTesto(allegato.caratteri);
  return { token, etichetta: etichettaCosto(token) };
}

/** Quanto costano tutti insieme, per la riga sotto il composer. */
export function costoTotale(allegati = [], modello) {
  const token = (Array.isArray(allegati) ? allegati : []).reduce((somma, a) => somma + costoAllegato(a, modello).token, 0);
  return { token, etichetta: etichettaCosto(token) };
}

/** Il nome corto di un file, senza mai perdere l'estensione: è quella che dice cos'è. */
export function nomeBreveAllegato(percorso, massimo = 28) {
  const nome = String(percorso || '').split(/[\\/]/).pop() || '';
  if (nome.length <= massimo) return nome;
  const punto = nome.lastIndexOf('.');
  const estensione = punto > 0 ? nome.slice(punto) : '';
  const testa = nome.slice(0, Math.max(1, massimo - estensione.length - 1));
  return `${testa}…${estensione}`;
}

/*
 * ⛔⛔ 07/9, owner con lo screenshot: «gli allegati di questo messaggio non devono apparire nella
 * bolla ma fuori o nascosti — la bolla è riservata ai messaggi dell'utente». Aveva ragione due
 * volte. Nella sua bolla c'erano quattro parole («mm h ti ricorda qualcosa?») affogate in quattro
 * righe di URL e un «404: Not Found» che lui non aveva scritto: il messaggio vero diventava
 * illeggibile, e spariva la distinzione fra ciò che ha detto una persona e ciò che il sistema ha
 * aggiunto. Rileggendo una conversazione per capire cosa era stato chiesto, non si distingue più.
 *
 * Ricerca 07/09/2026 — shadcn/ui, «Components for Chat Interfaces» (giugno 2026): gli Attachment
 * sono componenti SEPARATI dai Bubble, «file attachments can be shown with the user profile and
 * timestamp OUTSIDE the chat bubble». La bolla rende la superficie del messaggio; gli allegati sono
 * oggetti a fianco, coi loro metadati e le loro azioni.
 *
 * ⛔ Ciò che si manda al MODELLO non cambia: il contenuto continua a viaggiare nel messaggio, che è
 *   quello che serve al giro. Cambia solo cosa si legge a schermo.
 */

/** Il tipo di allegato, detto come lo direbbe una persona. */
export function generePerLoSchermo(allegato) {
  /* C09 (10/10/2026, trovato rigiocando la bolla): queste parole stavano scritte in italiano qui dentro, fuori dal dizionario, e
     restavano italiane anche con l'interfaccia in inglese. */
  if (!allegato) return t('chat.attachments.genre.attachment');
  if (allegato.daBrowser) return t('chat.attachments.genre.page');
  if (allegato.tipo === 'immagine') return t('chat.attachments.genre.image');
  if (allegato.tipo === 'schermata') return t('chat.attachments.genre.screenshot');
  return t('chat.attachments.genre.file');
}

/*
 * Owner 26/10/2026: «dalla chat il file ordini dal pad si deve poter aprire se ci clicco sopra, come qualunque altro file». Hermes
 * lascia inerti i chip dei file nei messaggi inviati (`directive-text.tsx:524-536`: si attivano solo sessioni e link): qui si aprono nel
 * lettore, come dall'albero dei file.
 * ⛔ Revisione del blocco (26/10, A-F1/A-F2): un file della chat sta nella cartella di PARTENZA della sessione (`cartellaPerChatFile`,
 *   `session-registry.mjs`), che non è sempre la radice dei permessi (Accesso pieno da un progetto: radice = il disco); e la radice
 *   può cambiare a sessione aperta. ⇒ Il chip ricorda la DESTINAZIONE (assoluta quando si sa la base) e il percorso relativo si calcola
 *   AL CLIC, contro la radice di quel momento.
 */
const normaPercorso = (p) => String(p ?? '').trim().replace(/\\/gu, '/').replace(/^(?:\.\/)+/u, '');
const eAssoluto = (p) => /^(?:[A-Za-z]:\/|\/)/u.test(p);
const segmentiSani = (rel) => Boolean(rel) && !rel.startsWith('~') && !/^[A-Za-z]:/u.test(rel)
  && !rel.split('/').some((s) => s === '..' || s === '.' || s === '');

/** Dove sta il file di un allegato: un assoluto (dato, o la base + il relativo), un relativo nudo se la base non si sa, o '' (etichetta). */
export function destinazioneAllegato(allegato, { base = '' } = {}) {
  if (!allegato || allegato.daBrowser) return '';
  const p = normaPercorso(allegato.assoluto || allegato.percorso);
  if (!p || p.startsWith('//')) return '';
  if (eAssoluto(p)) return segmentiSani(p.replace(/^(?:[A-Za-z]:)?\//u, '')) ? p : '';
  if (!segmentiSani(p)) return '';
  const b = normaPercorso(base).replace(/\/+$/u, '');
  return b && eAssoluto(`${b}/`) ? `${b}/${p}` : p;
}

/** Il percorso dentro la radice di ADESSO con cui il lettore apre la destinazione, o '' se ne sta fuori (maiuscole indifferenti solo su Windows). */
export function relativoNellaRadice(destinazione, radice = '') {
  const d = normaPercorso(destinazione);
  if (!d) return '';
  if (!eAssoluto(d)) return segmentiSani(d) ? d : '';
  const r = normaPercorso(radice).replace(/\/+$/u, '');
  if (!r) return '';
  const windows = /^[A-Za-z]:/u.test(d);
  const dentro = windows ? d.toLowerCase().startsWith(`${r.toLowerCase()}/`) : d.startsWith(`${r}/`);
  if (!dentro) return '';
  const rel = d.slice(r.length + 1);
  return segmentiSani(rel) ? rel : '';
}

/* Il riferimento che il server dà a un allegato nei suoi dati (`riferimentoAllegato`, allegati-dati.mjs): `attachments/<24 esadecimali>/<nome>` */
const RIFERIMENTO_ALLEGATO = /^attachments\/([0-9a-f]{24})\/[^/]+$/u;
/** L'`allegatoId` scritto nel percorso di un chip, se il percorso è il riferimento di un allegato nei dati di TALOS; altrimenti ''. */
export function idDalRiferimento(allegato) {
  if (!allegato || allegato.daBrowser) return '';
  const trovato = RIFERIMENTO_ALLEGATO.exec(normaPercorso(allegato.percorso));
  return trovato ? trovato[1] : '';
}

/** Comodità per le prove: il relativo con cui si aprirebbe adesso (base = radice se non detta). */
export function percorsoApribile(allegato, radice = '', base = '') {
  return relativoNellaRadice(destinazioneAllegato(allegato, { base: base || radice }), radice);
}

/**
 * La riga corta di un allegato per il chip sotto la bolla: genere, nome, e quanto pesa.
 * ⛔ Per una pagina il «nome» è il suo dominio, non l'URL intero: un chip che porta 90 caratteri di
 *    URL rifà, in piccolo, il difetto che stiamo curando.
 * `apribile` = la destinazione del file, se oggi sta dentro la radice (o la radice non si sa ancora): il clic la riporta relativa.
 */
export function chipAllegato(allegato, modello = '', { radice = '', base = '' } = {}) {
  if (!allegato) return null;
  const genere = generePerLoSchermo(allegato);
  let nome;
  if (allegato.daBrowser) {
    try { nome = new URL(allegato.percorso || allegato.nome || '').host || allegato.nome || ''; }
    catch { nome = nomeBreveAllegato(allegato.percorso || allegato.nome, 32); }
  } else {
    nome = nomeBreveAllegato(allegato.percorso || allegato.nome, 32);
  }
  const { etichetta } = costoAllegato(allegato, modello);
  /* Decisioni 43 e 47: un allegato nei dati di TALOS non sta nella cartella: si apre per riferimento, e il nome corto non si mostra */
  if (allegato.allegatoId) return { genere, nome, costo: etichetta, titolo: allegato.nome || '', apribile: '', allegatoId: allegato.allegatoId };
  /* Owner 04/11/2026 («Il file non si è aperto: File not found»): un chip rifatto dal TESTO del messaggio (`bollaDaConsegna`: un
     messaggio accodato senza bolla, una sessione vecchia) ha perso `allegatoId` e porta solo il riferimento `attachments/<id>/<nome>`.
     Cercato nella cartella della chat non c'è mai: si apre per riferimento, e il server dice se è ancora di questa chat. */
  const daRiferimento = idDalRiferimento(allegato);
  if (daRiferimento) return { genere, nome, costo: etichetta, titolo: allegato.nome || '', apribile: '', allegatoId: daRiferimento };
  const destinazione = destinazioneAllegato(allegato, { base: base || radice });
  const apribile = destinazione && (!radice || relativoNellaRadice(destinazione, radice)) ? destinazione : '';
  return { genere, nome, costo: etichetta, titolo: allegato.percorso || allegato.nome || '', apribile };
}

/** I chip di un messaggio, nell'ordine in cui sono stati allegati. */
export function chipDegliAllegati(allegati, modello = '', opzioni = {}) {
  return (Array.isArray(allegati) ? allegati : []).map((a) => chipAllegato(a, modello, opzioni)).filter(Boolean);
}

/*
 * FE-065 (owner 02/11/2026: «il file deve essere stilizzato bene con icona e nome estensione»; versione B, schede sopra la bolla).
 * La scheda di un file del messaggio: estensione e famiglia come la Libreria (`presentazioneFileLibreria`, la stessa del telefono,
 * che sceglie anche l'icona), il tipo in parole e il peso solo se misurato (`dimensioneLeggibile`: un dato assente non diventa 0).
 */
const PAROLA_DELLA_FAMIGLIA = Object.freeze({
  image: 'chat.attachments.kind.image', pdf: 'chat.attachments.kind.pdf', word: 'chat.attachments.kind.word',
  spreadsheet: 'chat.attachments.kind.spreadsheet', presentation: 'chat.attachments.kind.presentation', code: 'chat.attachments.kind.code',
  data: 'chat.attachments.kind.data', archive: 'chat.attachments.kind.archive', text: 'chat.attachments.kind.text', file: 'chat.attachments.kind.file',
});

/** @returns {{ estensione: string, famiglia: string, tipo: string, peso: string } | null} */
export function schedaDelFile(allegato) {
  if (!allegato) return null;
  /* la Libreria toglie da sé le cartelle, con tutte e due le barre (`estensioneDalNome`) */
  const { estensione, famiglia } = presentazioneFileLibreria(allegato.nome || allegato.percorso || '', allegato.mediaType || allegato.formato);
  return { estensione, famiglia, tipo: t(PAROLA_DELLA_FAMIGLIA[famiglia] || PAROLA_DELLA_FAMIGLIA.file), peso: dimensioneLeggibile(allegato.byte) };
}
