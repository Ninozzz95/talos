/*
 * Inspector — la colonna dei dettagli della sessione nel linguaggio del mockup:
 * testata (nome della sessione), Contesto (Ambiente · Finestra del contesto ·
 * Indice dei giri), File (file toccati), Agenti (stato vuoto onesto), Processi
 * (i comandi eseguiti nella sessione).
 *
 * 06/09, B2. ⛔ Fino a oggi la colonna mostrava
 * i valori DIMOSTRATIVI del mockup («W1-02 registro processi», un ramo, tre file,
 * quattro processi che non esistevano): qui ogni riga viene dai dati del monolite,
 * e quando un dato non c'è si scrive «—» o la riga sparisce — mai un numero finto.
 *
 * Dati: `RunStarted.contesto` (progetto, cartella, branch o null, repoAnnidati[]),
 * `state.realSession.usage` (prompt_tokens, completion_tokens, cached_tokens,
 * giri), la finestra del modello (contextLength dal catalogo, se noto), i giri
 * (dalla spine: numero, titolo, attrezzi, in corso), i file toccati
 * (`reviewFiles`: path, aggiunte, rimozioni), i comandi (ToolCallStart di
 * `shell` con il comando, ToolCallResult, tempi misurati alla ricezione).
 *
 * Ricerca 06/09/2026: il costo del contesto si mostra come numero verificabile
 * (un pattern noto: token usati contro la finestra; Context Lens:
 * ripartizione per categoria — system, tool definitions, conversation). Qui la
 * ripartizione per categoria si mostra SOLO se il kernel la dichiara; altrimenti
 * restano Conversazione e Libera, che sono misure vere.
 */

import { nomeUmanoAttrezzo } from './nomi-attrezzi.js';
import { testoRiusoCache } from './consumo-sessione.js';
// C1 (owner 10/10/2026): la scheda Contesto sul limite che agisce, con la ripartizione della richiesta vera
import { limiteCheAgisce, percheDelLimite, ripartizioneSulLimite, compattazioniDellaConversazione, cosaHaTenuto, CHIAVI_CATEGORIA } from './contesto-scheda.js';
/* ⛔ 16/09, P0-E punto 9: la riga di comando si LEGGE (parser vendorizzato dietro un adattatore
   nostro), non si stampa come stringa troncata. Vedi `components/comando-shell.js`. */
import { ICONA_FAMIGLIA, analizzaComando, disegnaComando, iconaComando, NOME_FAMIGLIA } from './comando-shell.js';
import { durataBreveRigaViva } from './durata-breve.js'; // owner 27/10/2026: la durata che scorre, nella stessa forma della riga viva
import { disegnaAgenti as disegnaAgentiV2 } from './pannello/agenti.js'; // pannello di destra v2 (owner 29/10/2026): la scheda Agenti approvata
import { disegnaContesto as disegnaContestoV2 } from './pannello/contesto.js'; // pannello v2: la scheda Contesto (storia nel tempo, indice dei giri che porta al giro)
import { disegnaProcessiV2 } from './pannello/processi.js'; // pannello v2: la scheda Processi (pagine al posto del tetto di 40)
import { comandoSfondoPerLoSchermo } from '../condivisi/sfondo-per-lo-schermo.mjs'; // R3 (19/12): la maschera della coda, copia generata (genera-copie-segnalazione.mjs)

/* ⛔ Numeri e orari nella LINGUA CORRENTE, risolti quando si disegna: un formato creato al caricamento resterebbe italiano. */
const localeNumeri = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT');
const localeOra = () => (linguaCorrenteDiT() === 'en' ? 'en-GB' : 'it-IT');
const FORMATI_NUMERI = new Map();
function formatoNumeri(opzioni) {
  const chiave = `${localeNumeri()}|${JSON.stringify(opzioni)}`;
  if (!FORMATI_NUMERI.has(chiave)) FORMATI_NUMERI.set(chiave, new Intl.NumberFormat(localeNumeri(), opzioni));
  return FORMATI_NUMERI.get(chiave);
}
const num = { format: (v) => formatoNumeri({ maximumFractionDigits: 1 }).format(v) };
/** «41,2k», «200k», «0,4k» come nel mockup; da un milione in su «1M», «1,5M» (revisore unico 11/11: «1000k» e «1,000k» su 1M). */
export function kilo(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0) return '—';
  if (v >= 1_000_000) return `${num.format(v / 1_000_000)}M`;
  return `${num.format(v / 1000)}k`; // «200k», «145,4k», «0,4k»: un decimale quando serve, come nel mockup
}
const numPercento = { format: (v) => formatoNumeri({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v) };
/** Percentuale troncata a un decimale (3,75 → «3,7%»), così la somma delle parti e «Libera» tornano a 100. */
export function percento(parte, tutto) {
  if (!Number.isFinite(parte) || !Number.isFinite(tutto) || tutto <= 0) return null;
  return `${numPercento.format(Math.floor((parte / tutto) * 1000) / 10)}%`;
}

/** Le quattro righe di «Ambiente». `—` dove il dato non c'è. */
export function righeAmbiente(contesto = null) {
  const c = contesto || {};
  const annidati = Array.isArray(c.repoAnnidati) ? c.repoAnnidati.length : null;
  return [
    [tr('processi.inspector.envBranch'), c.branch || '—'],
    [tr('processi.inspector.envWorktree'), c.worktree || '—'],
    [tr('processi.inspector.envUnsaved'), Number.isFinite(c.nonSalvate) ? tn('processi.inspector.envFilesOne', 'processi.inspector.envFilesMany', c.nonSalvate) : '—'],
    [tr('processi.inspector.envNestedRepos'), annidati === null ? '—' : annidati === 0 ? tr('processi.inspector.envNone') : tr('processi.inspector.envSeparateTrust', { n: annidati })],
  ];
}

/**
 * Le righe di «Finestra del contesto». `usage` = ultimo StateDelta /usage; `finestra` =
 * contextLength del modello (o null); `ripartizione` = { attrezzi, istruzioni, memoria } in token, se il kernel la dichiara.
 */
export function righeFinestra(usage = null, finestra = null, ripartizione = null, cacheSessione = null, { storiaInCaricamento = false } = {}) {
  const u = usage || {};
  const usati = Number.isFinite(u.prompt_tokens) ? u.prompt_tokens + (Number.isFinite(u.completion_tokens) ? u.completion_tokens : 0) : null;
  const righe = [];
  const r = ripartizione || {};
  let occupati = 0; let percentoOccupato = 0;
  const aggiungi = (etichetta, token, classe) => {
    occupati += token;
    const p = finestra ? percento(token, finestra) : null;
    if (p) percentoOccupato += Number(p.replace('%', '').replace(',', '.'));
    righe.push([etichetta, `${kilo(token)}${p ? ` · ${p}` : ''}`, classe]);
  };
  for (const [chiave, etichetta] of [['attrezzi', 'processi.inspector.windowTools'], ['istruzioni', 'processi.inspector.windowInstructions'], ['memoria', 'processi.inspector.windowMemory']]) {
    if (Number.isFinite(r[chiave])) aggiungi(tr(etichetta), r[chiave], 'stima');
  }
  if (usati === null) righe.push([tr('processi.inspector.windowConversation'), '—']); else aggiungi(tr('processi.inspector.windowConversation'), usati, '');
  // «Libera» = la finestra meno TUTTO ciò che la occupa; la sua percentuale chiude a 100 con le altre
  righe.push([tr('processi.inspector.windowFree'), finestra && usati !== null ? `${kilo(Math.max(0, finestra - occupati))} · ${numPercento.format(Math.max(0, Math.round((100 - percentoOccupato) * 10) / 10))}%` : '—']);
  // Quota dell'intera sessione: non è un'altra parte dell'occupazione della finestra.
  /* ⛔ A1-bis (07/10/2026): durante la storia la misura non è ancora arrivata — «non misurato» sarebbe un'affermazione falsa
     su una sessione che la misura ce l'ha (foto del ritorno a 4 s: «non misurato», poi «94 % · su 1286 giri»). */
  /* ⛔ TACCUINO-2 (09/10/2026, foto del 4174 dopo il lotto taccuino): «85 % · su 11 richieste al modello» è più lungo di «su 11
     giri», e il valore non va mai a capo (`.talos-kv__v{flex:none; nowrap}`): l'etichetta restava «Rius…». Qui va a capo il
     VALORE e l'etichetta resta intera (`talos-kv__v--a-capo`, index.css). */
  righe.push([tr('processi.inspector.windowCache'), storiaInCaricamento && !cacheSessione ? '—' : testoRiusoCache(cacheSessione), 'a-capo']);
  return { titoloDestra: finestra ? kilo(finestra) : tr('processi.inspector.windowUndeclared'), righe, anteprima: `${usati === null ? '—' : kilo(usati)}${finestra ? ` / ${kilo(finestra)}` : ''}` };
}

/**
 * C1 (owner 10/10/2026, «il limite che agisce, col perché»): la finestra misurata sul limite su cui la conversazione si compatta
 * DAVVERO (`contesto-scheda.js::limiteCheAgisce`), le categorie della richiesta spedita come stime («~»), la misura del fornitore,
 * lo spazio prima della compattazione, e la frase del perché. `null` se nessuna sorgente ha detto il limite: chi chiama torna
 * a `righeFinestra`.
 */
export function righeFinestraSulLimite({ usage = null, ripartizione = null, limite = null, cacheSessione = null, storiaInCaricamento = false } = {}) {
  if (!limite) return null;
  const usati = Number.isFinite(usage?.prompt_tokens) ? usage.prompt_tokens : null;
  const r = ripartizioneSulLimite({ ripartizione, usati, limite });
  // la «~» la disegna la classe delle stime (`.talos-measure--estimate::before`, index.css): nel testo usciva doppia, «~~4,2k»
  const righe = r.voci.map((v) => [tr(CHIAVI_CATEGORIA[v.id]), `${kilo(v.tokens)}${v.percentuale === null ? '' : ` · ${percento(v.tokens, limite.soglia)}`}`, 'stima']);
  const stimato = usage?.stimato === true; // owner 11/10/2026: la stima euristica del motore non si chiama «misurato»
  righe.push([tr(stimato ? 'processi.inspector.windowInUseEstimate' : 'processi.inspector.windowInUse'), r.usati === null ? '—' : `${kilo(r.usati)} · ${percento(r.usati, limite.soglia)}`, ...(stimato ? ['stima'] : [])]);
  righe.push([tr('processi.inspector.windowBeforeCompaction'), r.restanti === null ? '—' : r.oltre ? tr('processi.inspector.windowOver', { n: kilo(-r.restanti) }) : kilo(r.restanti)]);
  righe.push([tr('processi.inspector.windowCache'), storiaInCaricamento && !cacheSessione ? '—' : testoRiusoCache(cacheSessione), 'a-capo']);
  const p = percheDelLimite(limite);
  /* ⛔ 10/10 sera, visto sul 4174 dopo un riavvio: il limite di RIPIEGO del server (fonte `fallback`) era scritto come quello vero.
     Si dichiara con «~», il segno che la scheda usa già per le stime; la riga del perché lo dice «non verificato». */
  const segno = limite.fonte === 'fallback' || limite.finestraIgnota === true ? '~' : ''; // 11/11/2026: anche la misura prudente è una stima
  return {
    titoloDestra: `${segno}${kilo(limite.soglia)}`,
    righe,
    fette: r.voci.filter((v) => v.percentuale !== null).map((v) => ({ id: v.id, percentuale: v.percentuale })),
    perche: p ? tr(p.chiave, { soglia: kilo(p.soglia), finestra: p.finestra === null ? '—' : kilo(p.finestra), catalogo: Number.isSafeInteger(p.catalogo) ? kilo(p.catalogo) : '—', lavoro: Number.isSafeInteger(p.lavoro) ? kilo(p.lavoro) : '—' }) : '',
    // la card compressa (C1, 10/10): misurato su limite; la percentuale la dice la barra, che da compressa resta (foto: «98k · …» tagliato)
    anteprima: `${r.usati === null ? '—' : `${stimato ? '~' : ''}${kilo(r.usati)}`} / ${segno}${kilo(limite.soglia)}`,
  };
}

const dataEOraBreve = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat(localeOra(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d); };

/** C1 (10/10/2026): le righe della card «Compattazioni» — quante, l'ultima, i token, il livello 1 di QUESTA richiesta, cosa ha tenuto. */
export function righeCompattazioni({ motore = null, legacy = null, recordLegacy = null, level1 = null, richiestaVista = false } = {}) {
  const c = compattazioniDellaConversazione({ motore, legacy });
  const tenuto = cosaHaTenuto({ activeVersion: motore?.activeVersion ?? null, facts: motore?.facts ?? [], recordLegacy });
  const righe = [];
  if (!c || c.numero === 0) righe.push([tr('processi.inspector.compactionsNone'), '—']);
  else {
    righe.push([tr('processi.inspector.compactionsCount'), String(c.numero)]);
    righe.push([tr('processi.inspector.compactionsLast'), c.ultimaAl ? dataEOraBreve(c.ultimaAl) : '—']);
    righe.push([tr('processi.inspector.compactionsAfter'), c.tokenDopo === null ? '—' : c.tokenPrima === null ? kilo(c.tokenDopo) : `${kilo(c.tokenPrima)} → ${kilo(c.tokenDopo)}`]);
    const richieste = tenuto.richieste;
    righe.push([tr('processi.inspector.keptRequests'), richieste ? tr('processi.inspector.keptRequestsCount', { kept: richieste.kept.length, total: richieste.total }) : tenuto.riassunto ? tr('processi.inspector.keptRequestsInSummary') : '—', 'a-capo']);
    if (tenuto.fonte === 'motore') righe.push([tr('processi.inspector.keptFacts'), String(tenuto.fatti.length)]);
    righe.push([tr('processi.inspector.keptIndex'), tenuto.indice ? tr('processi.inspector.keptYes') : '—']);
  }
  const l1 = level1 && Number.isSafeInteger(level1.cleared) && Number.isSafeInteger(level1.shortened) ? level1 : null;
  righe.push([tr('processi.inspector.compactionsThisRequest'), l1 ? tr('processi.inspector.level1Text', { cleared: l1.cleared, shortened: l1.shortened }) : richiestaVista ? tr('processi.inspector.level1None') : '—', 'a-capo']);
  return righe;
}

/*
 * ⛔⛔⛔ 06/9, CB-03 — «Indice dei giri» mostrava il RAGIONAMENTO del modello, in
 * inglese, anche col ragionamento SPENTO: misurato su una sessione vera con
 * `z-ai/glm-5.3-flash` (sonda `.gravi/sonde/03-indice-giri.mjs`), l'indice diceva
 * «3 · The user asks in Italian:» dove la risposta era «17 × 23 = 391».
 *
 * CAUSA: il titolo si cercava con `.assistant-copy p, .assistant-copy`, ma
 * `assistant-copy` è una CLASSE-GANCIO che portano anche il corpo del ragionamento
 * (`appendToolNote` la aggiunge a ogni dettaglio), le note di sistema e il «perché»
 * di una carta di approvazione. Il ragionamento è il primo blocco del turno: vinceva
 * sempre.
 *
 * RICERCA 06/09/2026, prima di scrivere:
 *  · AG-UI, «Reasoning» (docs.ag-ui.com/concepts/reasoning) — il ragionamento è un
 *    messaggio con `role: "reasoning"`, tenuto distinto dalla risposta finale «to
 *    avoid polluting conversation history»: qui la distinzione esiste nel DOM
 *    (`real-reasoning-note`) e non veniva usata;
 *  · MDN, «aria-hidden» — un elemento marcato così è tolto dall'albero di
 *    accessibilità; col ragionamento spento la app lo marca proprio così, quindi
 *    ripescarne il testo per farne un'etichetta lo rimetteva a schermo da un'altra
 *    porta.
 *
 * ⇒ La risposta si nomina per quello che è: il corpo del messaggio di TALOS.
 */
export const SELETTORE_RISPOSTA_TURNO = '.talos-message__copy .assistant-copy';

/**
 * Le prime parole della RISPOSTA di un turno, per farne il titolo di un giro.
 * @param {{querySelector:Function}|null} turno l'elemento `.talos-turn` del turno
 * @param {number} [parole] quante parole tenere
 * @returns {string} '' quando il turno non ha (ancora) una risposta
 */
export function titoloRispostaDaTurno(turno, parole = 5) {
  const nodo = turno && typeof turno.querySelector === 'function' ? turno.querySelector(SELETTORE_RISPOSTA_TURNO) : null;
  const testo = typeof nodo?.textContent === 'string' ? nodo.textContent.trim() : '';
  if (!testo) return '';
  return testo.split(/\s+/).slice(0, parole).join(' ');
}

/**
 * ⛔⛔ D-10A — le prime parole del messaggio DELLA PERSONA, per farne il titolo della sua riga.
 * Il testo sta nella bolla (`creaMessaggioUtente`: `.talos-message__body.message-bubble > p`).
 */
export const SELETTORE_TESTO_UTENTE = '.talos-message--user .message-bubble p';

export function titoloMessaggioUtente(turno, parole = 5) {
  const nodo = turno && typeof turno.querySelector === 'function' ? turno.querySelector(SELETTORE_TESTO_UTENTE) : null;
  const testo = typeof nodo?.textContent === 'string' ? nodo.textContent.trim() : '';
  if (!testo) return '';
  return testo.split(/\s+/).slice(0, parole).join(' ');
}

/**
 * Le righe di «Indice dei giri». `giri` = [{ numero, titolo, token?, attrezzi?, inCorso?, senzaContatto?, tu? }].
 * ⛔ 06/9, CB-20-bis: col server irraggiungibile un giro non è «in corso» — è un giro di cui
 * non abbiamo più notizie. Sono due fatti diversi e prendono due parole diverse.
 */
export function righeGiri(giri = []) {
  return giri.map((g) => {
    /*
     * ⛔⛔⛔ D-10A, 10/09 — l'indice saltava i numeri: 2 · 3 · 5 · 6 · 8 · 9 · 11 · 12 · 14.
     * MISURATO sul 4174 in sola lettura (sonda `scratchpad/prove/d10a-indice-giri/sonda.mjs`, otto
     * sessioni vere aperte): i numeri mancanti non erano persi né mai nati — erano i turni della
     * PERSONA. Ogni messaggio dell'utente apre un `.talos-turn[data-turno="utente"]` che prende un
     * numero della spine (`nellaChat(el,'utente')`), lo mostra in chat, e poi non compariva qui
     * perché `giriPerInspector()` guardava solo i turni di TALOS. Nessuna numerazione rotta:
     * mancavano le RIGHE.
     * ⇒ La cura NON è rinumerare (il numero dell'indice deve restare quello che la chat mostra
     *   accanto al messaggio): è mostrare anche la riga omessa, dicendo di chi è.
     * Ricerca 10/09/2026 — opencode #25910 «Chat Navigation Index/Sidebar» (l'indice elenca «key
     * messages (such as user prompts)») e le mappe di conversazione del 2026, dove i prompt della
     * persona sono voci di prima classe accanto ai turni dell'assistente, distinte dal ruolo.
     */
    const misura = g.tu ? tr('processi.inspector.turnYourMessage')
      : g.senzaContatto ? tr('processi.inspector.turnNoContact')
        : g.inCorso ? tr('processi.inspector.turnRunning')
          : Number.isFinite(g.token) ? kilo(g.token)
            : (Number.isFinite(g.attrezzi) ? tn('processi.inspector.turnToolsOne', 'processi.inspector.turnToolsMany', g.attrezzi) : '—');
    const titolo = g.titolo || (g.tu ? tr('processi.inspector.turnMessage') : tr('processi.inspector.turnTurn'));
    return [`${g.numero} · ${titolo}`, misura, g.senzaContatto ? 'warning' : g.inCorso ? 'accent' : ''];
  });
}

/** Le righe di «File toccati». `file` = [{ path, aggiunte, rimozioni }]. */
/**
 * L'anteprima della card «Indice dei giri» (owner 10/10/2026: «2 giri · 2 messaggi»). L'indice ha due tipi di righe — i giri di
 * TALOS e i messaggi della persona (`tu`) — e prima il numero li sommava sotto un nome solo: «4 giri» per 2 messaggi, mentre
 * l'elenco delle sessioni e il piede contano i giri del modello. Ogni grandezza col suo nome; quella che manca non si scrive.
 * @param {Array<{tu?: boolean}>} giri le voci dell'indice (non le righe già formattate)
 * @returns {string} '' se non c'è niente da contare
 */
export function anteprimaIndiceGiri(giri = []) {
  const messaggi = giri.filter((g) => g?.tu === true).length;
  const diTalos = giri.length - messaggi;
  return [
    diTalos ? tn('processi.inspector.turnsPreviewOne', 'processi.inspector.turnsPreviewMany', diTalos) : '',
    messaggi ? tn('processi.inspector.turnsPreviewMessagesOne', 'processi.inspector.turnsPreviewMessagesMany', messaggi) : '',
  ].filter(Boolean).join(' · ');
}

/**
 * 11/10/2026 (owner: «levare dal composer la pillola dei giri… c'è la sezione Contesto») — la riga dell'INVIO in corso, in testa
 * all'Indice dei giri: quante richieste al modello ha fatto questo invio, contro il tetto quando il kernel l'ha dichiarato. Il tono
 * è quello che aveva la pillola (decisione B12 del 06/09, `statoGiri`): avviso dall'80% del tetto. `null` = niente da dire.
 * ⛔ Non è il numero della CONVERSAZIONE (l'anteprima «N giri · M messaggi»): è quello che può finire contro il tetto.
 * @returns {[string, string, string]|null}
 */
export function rigaDellInvio({ giri = null, tetto = null } = {}) {
  const n = giri === null || giri === undefined ? NaN : Number(giri);
  if (!Number.isFinite(n) || n <= 0) return null;
  const conTetto = Number.isFinite(Number(tetto)) && Number(tetto) > 0;
  // il plurale segue il TETTO, che è il numero davanti alla parola («1 di 1 richiesta», «3 di 24 richieste»)
  const valore = conTetto ? tn('processi.inspector.thisSendOfOne', 'processi.inspector.thisSendOfMany', Number(tetto), { n, tetto: Number(tetto) }) : tn('processi.inspector.thisSendOne', 'processi.inspector.thisSendMany', n);
  return [tr('processi.inspector.thisSend'), valore, statoGiri(n, tetto) === 'vicino' ? 'invio-vicino' : ''];
}

export function righeFile(file = []) {
  return file.map((f) => [f.path, `+${f.aggiunte ?? 0}${f.rimozioni ? ` −${f.rimozioni}` : ''}`]);
}

/*
 * ═══════════════════════════════════════════════════════════════════ PROCESSI ═══
 * P0-E, punto 9 — 16/09/2026. Tre cure in un blocco solo, perché sono la stessa cosa vista da tre
 * lati: la scheda diceva TROPPO POCO su ogni comando, si RIFACEVA TUTTA a ogni evento, e non aveva
 * nessun TETTO.
 *
 * ⛔ (1) DUE STATI SU OTTO. La riga sapeva dire «in corso», «ok» ed «errore»: un pallino verde o
 *   rosso, senza una parola accanto. Ricerca 16/09/2026 — VS Code, «Terminal Shell Integration»
 *   (code.visualstudio.com/docs/terminal/shell-integration, pagina aggiornata il 02/09/2026): le
 *   decorazioni di comando sono TRE (errore, successo, «default»), e nascono dal codice di uscita
 *   che `OSC 633 ; D [; <exitcode>] ST` porta con sé. ⇒ Qui gli stati sono OTTO, e ognuno ha
 *   un'icona E una parola: il colore da solo non è un'indicazione (WCAG 1.4.1).
 *   ⛔ E non sono inventati: `annullato` e `ucciso` vengono dal codice di uscita che il kernel
 *   scrive davvero in testa al risultato (`talosHarness.mjs:7812`, `exit ${p.codice} [sandbox: …]`),
 *   dove 130 = 128+SIGINT («l'ha fermato qualcuno») e 124 = tempo scaduto. `in-coda` esiste nel
 *   vocabolario ma NESSUN evento AG-UI lo produce oggi: è dichiarato nel report, non fabbricato qui.
 *
 * ⛔ (2) LA SCHEDA SI RIFACEVA TUTTA. `aggiornaInspector` faceva `processi.replaceChildren()` e poi
 *   ricostruiva ogni card. La sincronizzazione arriva da `aggiornaInspectorDaStato`, che in
 *   `legacy/app.js` è chiamata da 34 punti via `syncRunComposerState`: un evento qualunque
 *   distruggeva N card per ridisegnarne N. Con la selezione, il filtro e il dettaglio aperto che
 *   sparivano ogni volta — e nessuno lo vedeva, perché il risultato sbagliato somiglia a quello
 *   giusto. ⇒ Mappa `toolCallId → nodo`: una riga nuova si INSERISCE, una che cambia si aggiorna in
 *   loco, una che sparisce si toglie. `replaceChildren` non c'è più.
 *
 * ⛔ (3) NESSUN TETTO. `state.realSession.eventiAttrezzi` cresce per tutta la sessione. Ricerca
 *   16/09/2026 sulle liste lunghe: la virtualizzazione taglia i nodi ma «can break screen reader
 *   navigation since DOM elements are constantly being added and removed», mentre «Load More» è
 *   «a hybrid between pagination and infinite scrolling… giving users a feeling of control» (guida
 *   tecnica GEL della BBC). ⇒ In una COLONNA LATERALE, dove l'elenco dev'essere scorribile da un
 *   lettore di schermo, si sceglie il TETTO + «Carica altri». Il numero è misurato, non deciso a
 *   occhio: vedi `TETTO_PROCESSI`.
 */

/**
 * Gli otto stati di un processo. ⛔ Ognuno porta la sua PAROLA oltre al tono: un pallino colorato
 * da solo non dice niente a chi non distingue i colori, e nemmeno a chi legge con uno screen reader.
 */
export const STATI_PROCESSO = Object.freeze({
  'in-coda': { get etichetta() { return tr('processi.process.stateQueued'); }, tono: '', icona: 'i-list-end', vivo: true },
  'in-avvio': { get etichetta() { return tr('processi.process.stateStarting'); }, tono: 'accent', icona: 'i-play', vivo: true },
  'in-corso': { get etichetta() { return tr('processi.process.stateRunning'); }, tono: 'accent', icona: 'i-loader', vivo: true },
  'in-attesa': { get etichetta() { return tr('processi.process.stateWaiting'); }, tono: 'warning', icona: 'i-clock', vivo: true },
  /*
   * ⛔ 02/10/2026, owner: un comando dell'agente che aspetta il CONSENSO non è «in corso» — non è ancora partito. La prova
   *   dal vivo sul 4174 lo diceva «In corso», con lo Stop in riga, e lo Stop rispondeva «non è più in corso» (il kernel
   *   registra il comando solo quando parte). Decisione: la riga dice «Aspetta il tuo consenso» e NON ha lo Stop; Consenti e
   *   Nega restano nella chat. Come Hermes: il suo registro dei processi (`tools/process_registry.py`) contiene solo
   *   processi avviati, e l'approvazione resta a parte (`apps/desktop/src/components/assistant-ui/tool/approval.tsx:123`).
   *   Lo scudo è l'icona dei permessi nella chat («Chiede di scrivere»).
   */
  'in-consenso': { get etichetta() { return tr('processi.process.stateAwaitingApproval'); }, tono: 'warning', icona: 'i-shield-question', vivo: true },
  /*
   * ⛔ BUG-14 (05/10/2026): «IN SFONDO» non è «in corso» né «in attesa». Il comando GIRA ancora, ma fuori dalla cattura:
   *   l'agente ha già letto la sua «IN BACKGROUND», la persona legge l'output sul file. È VIVO — ma il suo silenzio è
   *   PER COSTRUZIONE (l'output va sul file, non più nella riga), quindi niente avviso «Nessuna uscita da N secondi».
   *   Non è né fermabile né sfondabile: non c'è più niente da sfondare, e lo Stop di un lavoro sfondato resta in chat.
   */
  'in-sfondo': { get etichetta() { return tr('processi.process.stateBackgrounded'); }, tono: 'accent', icona: 'i-layers', vivo: true },
  riuscito: { get etichetta() { return tr('processi.process.stateSucceeded'); }, tono: 'success', icona: 'i-check', vivo: false },
  fallito: { get etichetta() { return tr('processi.process.stateFailed'); }, tono: 'danger', icona: 'i-x', vivo: false },
  annullato: { get etichetta() { return tr('processi.process.stateCancelled'); }, tono: '', icona: 'i-quadrato', vivo: false },
  ucciso: { get etichetta() { return tr('processi.process.stateKilled'); }, tono: 'warning', icona: 'i-quadrato', vivo: false },
  /* A6-bis (08/10/2026): sfondato prima di un riavvio del server — il processo forse vive ancora, ma nessuno lo segue più:
     non si conta fra i vivi e non si inventa un esito (Hermes, `process_registry_notifications.py`: «Lost»). */
  perso: { get etichetta() { return tr('processi.process.stateLost'); }, tono: '', icona: 'i-circle-dashed', vivo: false },
  /* Owner 17/10/2026 («Adottarli come Hermes»): un comando ripreso dopo un riavvio è uscito da solo. Il suo codice non l'ha raccolto
     nessuno (Hermes: «recovery has no waitable handle»): finito, ma senza dire se è riuscito. */
  'finito-ignoto': { get etichetta() { return tr('processi.process.stateEndedUnknown'); }, tono: '', icona: 'i-question', vivo: false },
  /*
   * ⛔ 17/09, OSS-2 — «NON ESEGUITO» non è «NON RIUSCITO», e la differenza si vede in una foto.
   *   Una `prova` su un progetto senza suite torna `exit 127` con «nessuna suite trovata», e il
   *   pannello diceva «Non riuscito» col pallino rosso: sembrava che i test fossero FALLITI. Sono
   *   due fatti opposti — uno dice «il tuo codice è rotto», l'altro «non c'è niente da lanciare».
   *   ⛔ 127 non è una scelta nostra: nella shell POSIX è «command not found», cioè esattamente
   *   «non è partito». Tono neutro, non `danger`: non c'è niente di rotto da segnalare.
   */
  'non-eseguito': { get etichetta() { return tr('processi.process.stateNotRun'); }, tono: 'warning', icona: 'i-ban', vivo: false },
  /*
   * ⛔ A6 (07/10/2026) — «INTERROTTO»: un comando in primo piano il cui giro è finito, fermato o morto senza che arrivasse
   *   il suo risultato. Non è «annullato» (nessuno l'ha annullato) né «fallito» (non c'è un'uscita): non si sa come è
   *   finito, e si dice così. Forma di Hermes, `tools/process_registry.py:538` (`completion_reason … lost`) e `:1017`
   *   («without inventing an exit»): niente codice d'uscita, niente durata. Tono neutro come «non eseguito».
   */
  interrotto: { get etichetta() { return tr('processi.process.stateInterrupted'); }, tono: '', icona: 'i-circle-dashed', vivo: false },
});

/**
 * Quante righe si disegnano prima di chiedere «Carica altri».
 *
 * ⛔ MISURATO, non scelto: banco `tests/unit/inspector-banco-processi.mjs`, 1.000 processi finti,
 *   tre giri, mediana — e il «prima» è il codice vero del commit 4c58c961, copiato lì dentro riga
 *   per riga. Senza tetto: **8.001 nodi** nella scheda e **8.008 nodi ricostruiti a ogni evento**
 *   nuovo (15,56 ms). Con quaranta righe: **1.022 nodi** e **25 nodi per evento** (2,67 ms).
 *   ⛔ A 120 processi i nodi sono invece paragonabili (840 prima, 920 dopo, misurati nel browser
 *   vero): ogni riga oggi porta molto di più — icona di famiglia, comando a segmenti, stato a
 *   parole, ora, comando di apertura. Il guadagno non è «meno nodi sempre»: è il COSTO PER EVENTO
 *   e il tetto quando la sessione è lunga. Dire il contrario sarebbe vendere un numero che non c'è.
 *   Quaranta è anche la soglia oltre la quale, nella colonna (circa 300 px larga, 900 px alta), le
 *   righe che si vedono senza scorrere sono già finite da un pezzo: il resto è peso che nessuno guarda.
 */
export const TETTO_PROCESSI = 40;

/*
 * ⛔ BUG-14 (05/10/2026): chi ha sfondato, in parole. Le etichette sono quelle che il kernel passa in
 *   `sfondoDa` ('persona' | 'tempo-scaduto' | modello); un valore fuori tabella si mostra COM'È — un dato
 *   che non so tradurre non si nasconde (stessa regola di «misurato» vs «non misurato»).
 */
const CHI_SFONDA = Object.freeze({
  persona: 'processi.process.byYou',
  'tempo-scaduto': 'processi.process.byTimeout',
  modello: 'processi.process.byModel',
});

/** Oltre quanto silenzio un processo vivo si dichiara «in attesa». Un minuto: la soglia era già questa. */
const SOGLIA_ATTESA_MS = 60_000;

/**
 * Il codice di uscita, letto dal testo del risultato dell'attrezzo.
 *
 * ⛔ È l'UNICO posto in cui gli eventi AG-UI lo portano: `ToolCallResult` non ha un campo «uscita»
 *   (vedi `agui-events.mjs`), e il kernel lo scrive in testa al contenuto —
 *   `talosHarness.mjs:7812`: `exit ${p.codice} [sandbox: ${p.enforcement}]\n${p.testo}`.
 * ⛔ Solo a INIZIO riga: un comando può stampare «exit 3» per conto suo (un `grep` su un sorgente,
 *   per dire), e leggerlo come esito sarebbe un numero preso dal posto sbagliato.
 */
export function uscitaDaTestoAttrezzo(testo) {
  const t = typeof testo === 'string' ? testo : '';
  const m = /^\s*exit\s+(\d+)\b/u.exec(t);
  return m ? Number(m[1]) : null;
}

/**
 * Il codice di uscita di un `ToolCallResult`: PRIMA il campo `exitCode`, il testo solo come ripiego.
 *
 * ⛔ 02/10/2026, prova dal vivo dello Stop sul 4174 — la nota qui sopra («`ToolCallResult` non ha un campo uscita») è
 *   invecchiata: dal 20/09 (`9c8b11fe2`) il server manda `exitCode` (`agent-service.mjs:1191` per l'agente, `:2415` per
 *   il `!` della persona). E il testo ha cambiato forma: comincia con `[shell output: stdout and stderr combined…]`, e
 *   `exit 130` scivola alla SECONDA riga — la lettura «solo a inizio testo» dava `null`, e un comando FERMATO dalla persona
 *   diventava «Non riuscito» col pallino rosso. Il testo resta il ripiego per le sessioni salvate prima del campo.
 */
export function uscitaDelRisultato(evento) {
  return Number.isInteger(evento?.exitCode) ? evento.exitCode : uscitaDaTestoAttrezzo(evento?.content);
}

/**
 * Dal codice di uscita allo stato. ⛔ I tre valori speciali sono quelli che il kernel produce:
 *   124 = il timer l'ha ucciso, 130 = 128+SIGINT (qualcuno l'ha fermato), 137 = 128+SIGKILL.
 *   Chiamare «fallito» un comando che qualcuno ha fermato è dirgli addosso un guasto che non c'è.
 */
function statoDaUscita(uscita, errore) {
  if (uscita === 130 || uscita === 143) return 'annullato';
  if (uscita === 124 || uscita === 137) return 'ucciso';
  /* ⛔ 17/09 — 127 è «command not found» nella shell POSIX: il comando NON È PARTITO. Chiamarlo
     «non riuscito» col pallino rosso dice che il lavoro è andato male; qui non è andato affatto.
     Visto in foto su una `prova` senza suite nel progetto (`exit 127 nessuna suite trovata`). */
  if (uscita === 127) return 'non-eseguito';
  if (errore === true) return 'fallito';
  if (!Number.isFinite(uscita)) return 'fallito';
  return uscita === 0 ? 'riuscito' : 'fallito';
}

/** L'ora di un istante, per la riga: «14:22:07». `—` quando l'istante non c'è. */
function oraConSecondi(ms) {
  if (!Number.isFinite(ms)) return '—';
  const t = new Date(ms);
  return Number.isNaN(t.getTime()) ? '—' : t.toLocaleTimeString(localeOra(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * Un processo pronto da disegnare.
 *
 * ⛔ È IDEMPOTENTE (`preparato`): `disegnaProcessi` accetta sia i processi grezzi di
 *   `processiDagliEventi` sia quelli già preparati, e senza questa guardia la seconda passata
 *   rileggerebbe `chi` — che a quel punto è già una frase — producendo «agente · giro —».
 * ⛔ PID e figlia proprietaria sono «—» PERCHÉ NON CI SONO: lo schema dell'attrezzo `shell`
 *   (`talosHarness.mjs:1678`) dichiara solo `comando` e `descrizione`. Dichiararli assenti è un
 *   fatto; riempirli sarebbe un'invenzione.
 * ⛔ 17/09, OSS-2 — la CARTELLA non è più fra quelli: `ToolCallResult` porta `cwd` (corsia B), e
 *   quando c'è si mostra. Quando non c'è resta «—», che è la stessa frase di prima con un motivo
 *   diverso: prima era «non esiste il campo», ora è «quel giro non l'ha mandato».
 */
export function datiProcesso(p = {}) {
  if (p.preparato === true) return p;
  const stato = statoProcesso(p);
  const descrittore = STATI_PROCESSO[stato];
  /*
   * ⛔⛔ 17/09, OSS-1 — «0 s» NON ESISTE PIÙ, in nessuno dei due modi in cui nasceva.
   *   · Una durata non misurata (rigiocata, o evento vecchio senza `durataMs`) è `null`: la riga
   *     tace invece di dire zero. La guardia sta anche qui, e non solo in `processiDagliEventi`,
   *     perché `datiProcesso` è pubblica e la chiamano anche con dati che non passano di là.
   *   · Una durata VERA ma sotto la risoluzione del formato (`maximumFractionDigits: 1` non può
   *     dire 40 ms) diventa «<0,1 s». Arrotondarla a «0 s» sarebbe un numero letto oltre la sua
   *     risoluzione — la tredicesima forma del 13/09, e qui la correzione ha un verso solo:
   *     si dichiara la soglia, non si finge la cifra.
   */
  /*
   * ⛔ 17/09 sera, B2 — `>= 0`, NON `> 0`. La prima stesura scriveva `> 0` qui e `>= 0` in
   *   `processiDagliEventi`: due soglie diverse sullo stesso campo, e quella stretta buttava uno
   *   ZERO LEGITTIMO del server. Un comando istantaneo MISURATO (`durataMs: 0`) diventava
   *   indistinguibile da uno NON misurato — cioè l'esatto contrario di questa cura, che esiste per
   *   tenere separati «misurato» e «non misurato». `0` è un fatto: si dice «<0,1 s».
   *   ⛔ Il silenzio resta riservato a `null`, che è l'unica forma di «non lo so».
   */
  const durata = Number.isFinite(p.durataMs) && p.durataMs >= 0
    ? (p.durataMs < 100 ? `<${num.format(0.1)} s` : `${num.format(p.durataMs / 1000)} s`) // «0,3 s», «18,1 s», «74 s» come nel mockup
    : null;
  /*
   * ⛔⛔⛔ D3, 17/09 sera — UN COMANDO RIFIUTATO AVEVA UNA DURATA E UN'USCITA, e le aveva INVENTATE
   *   tutte e due. Foto `04-processi-dark-1440.png` del giro vero: la riga di `cat .env` negata
   *   dalla persona diceva «Non eseguito» (giusto) e sotto «1,2 s · uscita 0». Quell'1,2 s è il
   *   tempo che la persona ci ha messo a cliccare «Nega» — il delta fra i due arrivi — e lo zero
   *   non viene da nessuna parte: il risultato è `REFUSED. …`, che non porta nessun `exit N`, e il
   *   ripiego `e.errore ? 1 : 0` lo ha fabbricato. Un comando mai partito che dichiara di essere
   *   durato un secondo e di essere uscito bene è la bugia più grande di tutta la scheda.
   * ⇒ Chi non è stato eseguito non porta NUMERI: porta il motivo, in parole. La riga dice
   *   «negato da te», che è un fatto e si legge senza traduzione.
   * ⛔ Il 127 delle sessioni registrate prima del 03/10 arriva DAL SERVER e resta a schermo com'era.
   *   ⛔ H-04 (owner 02/10/2026): da oggi la `prova` senza suite non ha codice (`NOT RUN:`): la riga
   *     dice il motivo in parole, come un rifiuto — «nessuna suite di test».
   */
  const misura = stato === 'non-eseguito' && p.rifiutato === true
    ? tr('processi.process.deniedByYou')
    : stato === 'non-eseguito' && p.nessunTest === true ? [tr('kernel.prova.nessunTestBreve'), durata].filter(Boolean).join(' · ')
    : stato === 'non-eseguito' && p.senzaSuite === true ? tr('processi.process.noTestSuite')
    : [durata, !descrittore.vivo && Number.isFinite(p.uscita) ? tr('processi.process.exitCode', { codice: p.uscita }) : null].filter(Boolean).join(' · ') || (descrittore.vivo ? '' : '—');
  const chi = p.chi === 'tu' ? tr('processi.process.whoYou') : tr('processi.process.whoAgent', { giro: p.giro ?? '—' });
  /* ⛔ BUG-14: per «in sfondo» il silenzio NON è un sospetto — tace PER COSTRUZIONE (l'output va sul file). L'avviso
     «Nessuna uscita da N secondi» resterebbe appeso per sempre su un processo perfettamente sano. */
  const fermo = stato !== 'in-sfondo' && Number.isFinite(p.fermoDaMs) && p.fermoDaMs >= SOGLIA_ATTESA_MS
    ? tr('processi.process.silent', { secondi: Math.round(p.fermoDaMs / 1000) })
    : null;
  const analisi = analizzaComando(p.comando || '');
  const cartella = typeof p.cwd === 'string' && p.cwd.trim() ? p.cwd.trim() : '—';
  const quando = oraConSecondi(p.avviatoA);
  /*
   * ⛔⛔ 20/09/2026, sera — IL TERZO ELEMENTO DI UNA RIGA È IL SUO VESTITO, E SERVE PERCHÉ
   *   LE PROPRIETÀ NON SI POSSONO DICHIARARE DUE VOLTE.
   *
   *   Il «Comando» di un processo è un testo LUNGO e su PIÙ RIGHE; «Stato», «Avviato», «Durata»,
   *   «Uscita», «PID» sono una parola sola, e nel dettaglio di un processo i valori sono
   *   **allineati a destra** (`.talos-process__dettaglio .talos-kv__v{…text-align:right}`, 16/09).
   *   A destra una parola sta benissimo; un `for` di shell su sei righe diventa un blocco
   *   frastagliato, illeggibile proprio nella riga che l'owner ha chiesto di rendere leggibile.
   *
   *   ⛔ E la prima cura era SBAGLIATA in un modo che non si vede: avevo scritto
   *   `white-space:pre-wrap; text-align:left` in una regola `.talos-process__dettaglio .talos-kv__v`
   *   messa PRIMA di quella del 16/09, a pari specificità ⇒ **non si applicava mai**, e il messaggio
   *   del commit `08a046c1` («conserva le interruzioni di riga») diceva il falso. Prova: un comando
   *   con sei interruzioni rendeva **72 px (4 righe) invece di 126 (7)**.
   *   ⇒ Non si ripete la dichiarazione nella speranza che vinca: si dà al valore lungo una **classe
   *     sua**, che nessun'altra regola tocca, e il vestito si dichiara **una volta sola**.
   *     `riempiCard` accetta già `classiValore` (è il gancio che usano Indice dei giri e File).
   */
  const dettaglio = [
    [tr('processi.process.detailCommand'), p.comando || '—', 'lungo'],
    [tr('processi.process.detailStatus'), descrittore.etichetta],
    [tr('processi.process.detailStarted'), quando],
    [tr('processi.process.detailDuration'), durata || '—'],
    [tr('processi.process.detailExit'), Number.isFinite(p.uscita) && !descrittore.vivo ? String(p.uscita) : '—'],
    /* ⛔ BUG-14 (05/10/2026): DOVE legge l'output un processo sfondato — il file è la cosa che la persona deve aprire
       (percorso lungo: classe 'lungo', come il comando). E CHI lo ha sfondato, con le parole della riga; un valore che
       non è nella tabella si mostra com'è invece di sparire. */
    ...(p.fileSfondo ? [[tr('processi.process.detailOutputFile'), p.fileSfondo, 'lungo']] : []),
    ...(p.sfondoDa ? [[tr('processi.process.detailBackgroundedBy'), CHI_SFONDA[p.sfondoDa] ? tr(CHI_SFONDA[p.sfondoDa]) : p.sfondoDa]] : []),
    /* owner 17/10: un ripreso lo dice, e dice che cosa NON fa più (l'output non lo raccoglie nessuno) */
    ...(p.adottato === true && descrittore.vivo ? [[tr('processi.process.detailTracking'), tr('processi.process.reattached'), 'lungo']] : []),
    /* ⛔ 17/09, OSS-2 — la cartella NON è più «—» per costruzione: `ToolCallResult` porta `cwd`
       (corsia B). Resta «—» quando il campo non arriva davvero, che è un fatto, non un ripiego. */
    [tr('processi.process.detailFolder'), cartella],
    [tr('processi.process.detailPid'), p.adottato === true && Number.isSafeInteger(p.pid) ? String(p.pid) : '—'],
    [tr('processi.process.detailWho'), chi],
    [tr('processi.process.detailDescription'), typeof p.descrizione === 'string' && p.descrizione.trim() ? p.descrizione.trim() : '—', 'lungo'],
  ];
  return {
    preparato: true,
    id: p.id ?? null,
    comando: p.comando || '—',
    descrizione: typeof p.descrizione === 'string' ? p.descrizione.trim() : '',
    analisi,
    /* ⛔ 17/09, OSS-2 — la famiglia DICHIARATA dall'attrezzo vince sull'analisi del testo: `prova`
       è della famiglia «prove» anche quando non manda nessun comando da analizzare. */
    famiglia: p.famiglia || analisi.famiglia,
    stato,
    etichetta: descrittore.etichetta,
    tono: descrittore.tono,
    icona: descrittore.icona,
    vivo: descrittore.vivo,
    chi,
    misura,
    fermo,
    quando,
    /* owner 27/10/2026 (righe vive): da quando gira — l'istante d'avvio vero, mai il montaggio della riga */
    avviatoA: Number.isFinite(p.avviatoA) ? p.avviatoA : null,
    cartella,
    pid: '—',
    uscita: Number.isFinite(p.uscita) ? p.uscita : null,
    dettaglio,
  };
}

/* ────────────────────────────────────────────────── il disegno PER RIGA ─── */

/** Lo stato della scheda vive sul contenitore: filtro, selezione, quante righe, e la mappa id→nodo. */
function schedaDi(contenitore) {
  if (!contenitore.__processi) {
    /*
     * ⛔⛔ LE RIGHE DIMOSTRATIVE DEL MOCKUP SI TOLGONO UNA VOLTA SOLA, ALLA PRIMA PASSATA.
     *   `index.template.html` porta dentro `#railProcessi` quattro `ProcessRow` di esempio («node
     *   --test tests/*.test.mjs», «gradlew assembleDebug»…): finché c'era `replaceChildren()` a
     *   ogni sincronizzazione sparivano da sole, e togliendolo sarebbero rimaste per sempre accanto
     *   ai processi veri — cioè il difetto che B2 aveva chiuso il 06/09, rimesso da una cura di
     *   prestazioni. ⇒ Si tolgono qui: una volta, quando la scheda prende possesso del contenitore.
     *   ⛔ Trovato dal cancello di PARITÀ dei componenti, non da un test mio: nella app vera
     *   qualcun altro le ripuliva all'avvio (misurato: zero righe dopo il velo), nel laboratorio no.
     *   Un difetto che si vede in UNA delle due superfici è un difetto, non un caso particolare.
     */
    for (const n of [...(contenitore.querySelectorAll?.('[data-c="ProcessRow"], [data-c="EmptyState"]') || [])]) n.remove?.();
    contenitore.__processi = { righe: new Map(), mostrati: TETTO_PROCESSI, filtro: '', stato: 'tutti', selezionato: null, ultima: [], zona: null, filtroEl: null, statiEl: null, campo: null, altri: null, vuoto: null, annuncio: null };
  }
  return contenitore.__processi;
}

/**
 * Il comando «apri il dettaglio» di una riga.
 *
 * ⛔ IL DETTAGLIO SI RIEMPIE ALLA PRIMA APERTURA, non alla nascita della riga: sono nove coppie
 *   chiave/valore. MISURATO il 16/09 (`scratchpad/misura-riga.mjs`, lo stesso DOM finto delle
 *   prove): una riga nuova costa **27 nodi** col riempimento pigro e **63** senza — il dettaglio
 *   da solo ne vale **36**. Con quaranta righe a schermo sono oltre 1.400 nodi che nessuno ha
 *   chiesto di vedere.
 */
function bottoneApri(d, card, riga, idRiga) {
  const b = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm talos-process__apri');
  b.type = 'button';
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('aria-controls', `processo-dettaglio-${idRiga}`);
  b.setAttribute('aria-label', tr('processi.process.showDetails'));
  const svg = d.createElementNS(SVG_NS_INSPECTOR, 'svg');
  svg.setAttribute('class', 'i i--sm');
  svg.setAttribute('aria-hidden', 'true');
  const use = d.createElementNS(SVG_NS_INSPECTOR, 'use');
  use.setAttribute('href', '#i-chev');
  svg.append(use);
  b.append(svg);
  /* ⛔ UN solo ascoltatore, messo alla NASCITA della riga: è tutto il senso dell'aggiornamento per
     riga — con `replaceChildren` ogni passata ne attaccava di nuovi a nodi nuovi, e il vecchio
     nodo se ne andava con i suoi. Qui il nodo resta, e l'ascoltatore non si duplica. */
  b.addEventListener('click', (evento) => {
    evento.preventDefault?.();
    evento.stopPropagation?.(); // la card intera seleziona: aprire il dettaglio non è selezionare
    const aperto = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', aperto ? 'false' : 'true');
    b.setAttribute('aria-label', aperto ? tr('processi.process.showDetails') : tr('processi.process.hideDetails'));
    riga.aperto = !aperto;
    if (riga.aperto && riga.dettaglioSporco) { riempiCard(d, riga.dettaglio, riga.righeDettaglio, { classiValore: CLASSI_DETTAGLIO_PROCESSO }); riga.dettaglioSporco = false; }
    riga.dettaglio.hidden = aperto;
    card.dataset.aperto = aperto ? 'no' : 'si';
    /* ⛔ 04/10/2026, BUG-B — appena il dettaglio ha un layout vero si rileggono i tetti: un nodo
       chiuso non ha altezza, e senza queste due righe il «Mostra tutto» resterebbe nascosto anche
       con un comando tagliato (la prima apertura riempie e misura, questa rilegge). */
    aggiornaPulsanteMostra(riga.cmd);
    for (const v of riga.dettaglio.querySelectorAll?.('.talos-kv__v--lungo') ?? []) aggiornaPulsanteMostra(v);
  });
  return b;
}

/*
 * ⛔ Stop per riga (owner 02/10/2026: «icona in riga, solo mentre gira», senza conferma; l'agente continua). L'icona è quella
 *   dello Stop del compositore (`#i-stop`): lo stesso gesto, riconoscibile. Al clic la riga dice che cosa sta succedendo; se il
 *   comando non si ferma entro `ATTESA_FERMATA_MS` lo dice e il pulsante torna — come Hermes, che toglie la riga solo a
 *   uccisione confermata e altrimenti la lascia «perché la persona possa riprovare» (`apps/desktop/src/store/composer-status.ts:458-462`).
 * ⛔ Compare solo «in corso» e «in attesa»: «in avvio» è un comando che non esiste ancora (gli argomenti arrivano a pezzi), e il
 *   server non avrebbe niente da fermare.
 */
const ATTESA_FERMATA_MS = 8_000;
const FERMABILE = new Set(['in-corso', 'in-attesa']);
/*
 * ⛔ BUG-20b (owner 05/10/2026, sera): i filtri di stato del pannello processi. Gli stati RARI
 * seguono la STESSA regola dei filtri degli agenti (`interrotta`/`ignoto` lì): nascosti finché
 * non esistono nei dati o non sono loro stessi scelti — un bottone sempre a zero è rumore.
 */
const STATI_RARI_FILTRO = new Set(['in-coda', 'in-avvio', 'in-consenso', 'in-sfondo', 'annullato', 'ucciso', 'non-eseguito', 'interrotto']);

/*
 * ⛔ TACCUINO (09/10/2026, bugfixer; owner «un lotto dopo le patch») — LA RIGA DEI FILTRI ANDAVA A CAPO DA SOLA. Con
 *   `flex-wrap:wrap` in una colonna di ~307 px l'ultimo filtro finiva solo sulla seconda riga (misurato sulla 4176, scheda
 *   Agenti: «Tutti … Terminati» a y=180, «Interrotti» a y=210), e in inglese le etichette sono più lunghe.
 *   ⭐ Letto nel codice di Hermes (clone 2026-10-07): le strisce orizzontali stanno su UNA riga che scorre, con la barra
 *   nascosta e lo scorrimento contenuto (`components/ui/pane-tab.tsx:248-275`, «hidden scrollbars, contained overscroll»), e il
 *   bordo dove c'è contenuto tagliato SFUMA, solo lì (`components/ui/fade-scroll.tsx`, `edgeMask`: «a list that fits must not
 *   be dimmed at all», anche sull'asse x). La forma si porta; qui senza React: un attributo che il CSS legge.
 *   ⭐ In più di Hermes: la rotella verticale sopra la riga la fa scorrere finché c'è qualcosa da mostrare, poi lascia passare
 *   (con un mouse senza rotella orizzontale il filtro nascosto non si raggiungerebbe se non da tastiera). Ricerca 09/10/2026:
 *   un ascoltatore `wheel` non passivo fa aspettare il thread principale prima di scorrere (developer.chrome.com/blog/
 *   scrolling-intervention-2) e convertire la rotella è «scrolljacking», accettabile solo con un segnale chiaro; i sistemi di
 *   design del 2026 lo fanno proprio così, con la sfumatura sul lato dove c'è altro (Exxat DS «Horizontal scroll controls»,
 *   shadcn «scroll-fade»). ⇒ L'ascoltatore sta SOLO su questa riga (26 px), e lascia passare ai due capi.
 *   ⛔ Con un DOM senza finestra (le prove unitarie) non fa niente: la riga resta quella di prima.
 */
/* Tester 04/11/2026 (S4 a 125%): la stessa striscia serve alla «Nuova sessione» (`legacy/app.js`): la fila delle cartelle (asse x) e la
   colonna «Come lavoriamo» con le carte di Accesso sotto la piega (asse y, come `scrollEdges` di Hermes, `fade-scroll.tsx:30-34`, clone
   del 01/11). Una seconda chiamata sulla stessa riga rimisura e basta: le carte cambiano a ogni cartella aperta. */
export function strisciaScorrevole(riga, { asse = 'x' } = {}) {
  if (typeof riga?.__talosRimisura === 'function') { riga.__talosRimisura(); return riga; }
  const vista = riga?.ownerDocument?.defaultView;
  if (!vista || typeof vista.ResizeObserver !== 'function' || typeof riga.addEventListener !== 'function' || !riga.dataset) return riga;
  const y = asse === 'y';
  const misura = () => {
    const [da, vede, tutto] = y ? [riga.scrollTop, riga.clientHeight, riga.scrollHeight] : [riga.scrollLeft, riga.clientWidth, riga.scrollWidth];
    const prima = da > 1;
    const dopo = da + vede < tutto - 1;
    const taglio = prima && dopo ? 'entrambi' : prima ? 'prima' : dopo ? 'dopo' : 'nessuno';
    if (riga.dataset.taglio !== taglio) riga.dataset.taglio = taglio;
    /* ⭐ 12/11/2026 (giudice v1608) — QUANTO è nascosto per lato, in px, per chi vuole una sfumatura che cresce con lo scorrimento
       (Hermes `styles.css:1139-1140`: «an edge is fully faded in once pad + size px have been scrolled»): con 2 px nascosti la fila
       delle schede della colonna non deve sbiadire 24 px di «Context» intero. Chi non le usa non vede niente. */
    riga.style?.setProperty?.('--taglio-prima', `${Math.max(0, Math.round(da))}px`);
    riga.style?.setProperty?.('--taglio-dopo', `${Math.max(0, Math.round(tutto - vede - da))}px`);
  };
  riga.__talosRimisura = misura;
  riga.addEventListener('scroll', misura, { passive: true });
  if (!y) riga.addEventListener('wheel', (evento) => {
    if (evento.ctrlKey || Math.abs(evento.deltaY) <= Math.abs(evento.deltaX)) return;
    const massimo = riga.scrollWidth - riga.clientWidth;
    if (massimo <= 1) return;
    if ((evento.deltaY > 0 && riga.scrollLeft >= massimo - 1) || (evento.deltaY < 0 && riga.scrollLeft <= 1)) return;
    evento.preventDefault();
    riga.scrollLeft += evento.deltaMode === 1 ? evento.deltaY * 16 : evento.deltaY;
  }, { passive: false });
  /* un filtro raro che compare o sparisce (`hidden`) cambia la larghezza del contenuto, non quella della riga: si osservano
     anche i bottoni, che passano da 0 alla loro misura */
  const osservatore = new vista.ResizeObserver(misura);
  osservatore.observe(riga);
  for (const figlio of riga.children) osservatore.observe(figlio);
  misura();
  return riga;
}
/*
 * ⭐ C1 (owner 10/10/2026) — LE AZIONI DELLA RIGA IN UN MENU «⋯», PIÙ IL TASTO DESTRO. Fino a oggi erano due icone affiancate
 *   (lo Stop del 02/10 e lo «Sfondo» di BUG-14), e «Togli» non c'era. Con tre azioni vale la regola dell'owner del 10/09 («usa i
 *   tre puntini + dropdown… e anche azioni tasto destro mouse»): un pulsante solo, lo stesso `#i-more` delle deleghe, e la STESSA
 *   lista dal tasto destro.
 * ⛔ Le voci nascono al CLIC, come in `menuDellaDelega` (`legacy/app.js`): fra il disegno e il clic la riga può essere finita, e
 *   un menu che offre «Ferma» su un comando concluso è un pulsante che mente.
 * ⛔ Il menu lo apre chi disegna (`azioni.apriMenu`, il menu condiviso dell'app: una tastiera sola per tutti i menu). Gli avvisi
 *   e i tempi restano QUI, nella riga, come prima: «Fermo il comando…», «Non si è fermato: riprova lo Stop.».
 * ⭐ Novità rispetto al 02/10: si ferma anche un comando IN SFONDO. Il server lo tiene fermabile finché vive (A6-bis R2,
 *   `talosHarness.mjs`: «uno SFONDATO resta fermabile finché vive»), e la riga lo diceva vivo senza offrire un modo per fermarlo.
 */
const FERMABILE_O_SFONDO = new Set([...FERMABILE, 'in-sfondo']);
/* «Togli» solo su una riga FINITA: la stessa regola del server (`togliProcesso`, 409 `PROCESS_STILL_RUNNING` se è viva). */
const TOGLIBILE = new Set(['riuscito', 'fallito', 'annullato', 'ucciso', 'non-eseguito', 'interrotto', 'perso', 'finito-ignoto']);

/** Le voci che la riga può offrire ADESSO, dal suo stato e da ciò che chi disegna sa fare. */
function vociDellaRiga(riga, scheda) {
  const stato = riga.card.dataset.stato;
  const a = scheda.azioni || {};
  const voci = [];
  if (FERMABILE.has(stato) && typeof a.sfonda === 'function') {
    voci.push({ chiave: 'sfonda', etichetta: tr('processi.process.background'), icona: 'i-layers', aziona: () => richiestaDellaRiga(riga, scheda, 'sfonda') });
  }
  if (FERMABILE_O_SFONDO.has(stato) && typeof a.ferma === 'function') {
    voci.push({ chiave: 'ferma', etichetta: tr('processi.process.stop'), icona: 'i-stop', pericolo: true, separaPrima: true, aziona: () => richiestaDellaRiga(riga, scheda, 'ferma') });
  }
  if (TOGLIBILE.has(stato) && typeof a.togli === 'function') {
    voci.push({ chiave: 'togli', etichetta: tr('processi.process.remove'), icona: 'i-x', aziona: () => richiestaDellaRiga(riga, scheda, 'togli') });
  }
  return voci;
}

/** Apre il menu della riga; `false` se non c'è niente da offrire (allora il tasto destro resta quello del sistema). */
function apriMenuRiga(riga, scheda, punto) {
  if (riga.inCorso || typeof scheda.azioni?.apriMenu !== 'function') return false;
  const voci = vociDellaRiga(riga, scheda);
  if (!voci.length) return false;
  scheda.azioni.apriMenu(voci, punto);
  return true;
}

/** Il «⋯» c'è solo se la riga ha almeno un'azione; è spento mentre una richiesta viaggia (un secondo gesto non riparte). */
function statoBottoneAzioni(riga, scheda) {
  const possibili = typeof scheda.azioni?.apriMenu === 'function' && vociDellaRiga(riga, scheda).length > 0;
  if (riga.azioni.hidden !== !possibili) riga.azioni.hidden = !possibili;
  const spento = Boolean(riga.inCorso);
  if (riga.azioni.disabled !== spento) riga.azioni.disabled = spento;
}

function bottoneAzioniRiga(d, riga, scheda) {
  /* Le classi del «…» delle deleghe (`bottoneAzioni`, più sotto): lo stesso mattone, non un secondo linguaggio. */
  const b = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm talos-process__azioni');
  b.type = 'button';
  b.hidden = true;
  b.dataset.azione = 'menu';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-label', tr('processi.process.actions'));
  b.title = tr('processi.process.actions');
  const svg = d.createElementNS(SVG_NS_INSPECTOR, 'svg');
  svg.setAttribute('class', 'i i--sm');
  svg.setAttribute('aria-hidden', 'true');
  const use = d.createElementNS(SVG_NS_INSPECTOR, 'use');
  use.setAttribute('href', '#i-more');
  svg.append(use);
  b.append(svg);
  b.addEventListener('click', (evento) => {
    evento.preventDefault?.();
    evento.stopPropagation?.(); // la card intera seleziona: aprire il menu non è selezionare
    /* ⛔ Solo `ancora`: il menu si apre ATTACCATO al bottone — chi arriva da tastiera non ha un puntatore. */
    apriMenuRiga(riga, scheda, { ancora: b });
  });
  return b;
}

/*
 * Una richiesta della riga — Ferma, Sfondo o Togli — con lo stesso andamento di prima (Stop del 02/10, BUG-14): l'avviso dice
 *   che è partita; se il server dice no, lo dice con le sue parole e si può riprovare; se è partita ma l'esito vero non arriva
 *   entro `ATTESA_FERMATA_MS`, lo dice e si può riprovare (come Hermes, che toglie la riga solo a uccisione confermata,
 *   `apps/desktop/src/store/composer-status.ts:458-462`). L'esito vero lo porta l'evento del server (`aggiornaRiga`).
 */
const TESTI_RICHIESTA = Object.freeze({
  ferma: { parte: 'processi.process.stopping', no: 'processi.process.notStopped', muto: 'processi.process.didNotStop' },
  sfonda: { parte: 'processi.process.backgrounding', no: 'processi.process.notBackgrounded', muto: 'processi.process.didNotBackground' },
  togli: { parte: 'processi.process.removing', no: 'processi.process.notRemoved', muto: 'processi.process.didNotRemove' },
});
async function richiestaDellaRiga(riga, scheda, azione) {
  const fn = scheda.azioni?.[azione];
  if (typeof fn !== 'function' || riga.inCorso) return;
  const testi = TESTI_RICHIESTA[azione];
  riga.inCorso = azione;
  statoBottoneAzioni(riga, scheda);
  avvisoFermata(riga, tr(testi.parte));
  let esito;
  try { esito = await fn(riga.id); } catch (errore) { esito = { ok: false, messaggio: errore?.message }; }
  if (riga.inCorso !== azione) return; // l'esito vero è già arrivato mentre la richiesta viaggiava
  if (esito?.ok === false) {
    riga.inCorso = null;
    statoBottoneAzioni(riga, scheda);
    avvisoFermata(riga, tr(testi.no, { motivo: esito.messaggio || tr('processi.process.tryAgain') }));
    return;
  }
  clearTimeout(riga.timerFermata);
  riga.timerFermata = setTimeout(() => {
    if (riga.inCorso !== azione) return;
    riga.inCorso = null;
    statoBottoneAzioni(riga, scheda);
    avvisoFermata(riga, tr(testi.muto));
  }, ATTESA_FERMATA_MS);
}
/** La richiesta in volo è conclusa da questo stato? Ferma: non più vivo. Sfondo: non più in primo piano. Togli: la riga sparisce. */
function richiestaConclusa(azione, stato) {
  if (azione === 'ferma') return !FERMABILE_O_SFONDO.has(stato);
  if (azione === 'sfonda') return !FERMABILE.has(stato);
  return false;
}
function avvisoFermata(riga, testo) {
  riga.avvisoFerma.textContent = testo || '';
  riga.avvisoFerma.hidden = !testo;
}

/*
 * ⭐ C1 (owner 10/10/2026: «CPU e memoria per processo, misurate da noi, solo a scheda aperta») — il testo della misura in riga.
 *   Solo per una riga VIVA (in primo piano o in sfondo); «CPU —» quando la misura c'è ma questo comando non l'ha avuta (appena
 *   partito, o un esecutore che non dice dove gira; un trattino da solo, visto nella foto, non diceva di cosa); niente del tutto quando nessuno ha misurato (scheda appena aperta, server
 *   che non ha la rotta). La CPU manca al primo campione: lì si dice solo la memoria, mai uno zero inventato.
 */
function testoRisorse(p, risorse) {
  if (!(risorse instanceof Map) || !FERMABILE_O_SFONDO.has(p.stato)) return '';
  const m = risorse.get(String(p.id ?? ''));
  if (!m || !Number.isFinite(m.memoriaByte)) return tr('processi.process.resourcesNone');
  const memoria = memoriaLeggibile(m.memoriaByte);
  return Number.isFinite(m.cpuPercento) ? tr('processi.process.resources', { cpu: percentoCpu(m.cpuPercento), memoria }) : memoria;
}
/** Lo span di CPU e memoria della riga, creato la prima volta che serve (in fondo alla `meta`: il CSS lo manda a capo). */
function risorseDellaRiga(d, riga) {
  if (!riga.risorseEl) {
    const nodo = el(d, 'span', 'talos-mono talos-measure talos-process__risorse');
    nodo.title = tr('processi.process.resourcesTitle');
    riga.meta.append(nodo);
    riga.risorseEl = nodo;
  }
  return riga.risorseEl;
}
function percentoCpu(n) {
  try { return formatoNumeri({ style: 'percent', maximumFractionDigits: n < 10 ? 1 : 0 }).format(n / 100); } catch { return `${n}%`; }
}
/* In MB da 1.048.576 byte, come Gestione attività; oltre il GB, un decimale. */
function memoriaLeggibile(byte) {
  const mb = byte / 1_048_576;
  const cifre = (v, decimali) => { try { return formatoNumeri({ maximumFractionDigits: decimali }).format(v); } catch { return String(Math.round(v)); } };
  return mb >= 1024 ? `${cifre(mb / 1024, 1)} GB` : `${cifre(mb, mb < 10 ? 1 : 0)} MB`;
}

/*
 * ⛔ 04/10/2026, BUG-B (owner: «nei Processi le righe lunghe di comando non vengono troncate
 *   risultando in righe altissime anche nella visuale non compressa»).
 *
 * ⛔ IL DIFETTO: il comando senza descrizione È il titolo della riga, e andava a capo senza
 *   limite — un `for` di shell su sei righe rende la riga sei volte più alta delle altre. Nel
 *   dettaglio il «Comando» faceva lo stesso col `pre-wrap` del 20/09.
 *
 * ⛔ PERCHÉ NON L'ELLISSI DI UNA SOLA RIGA (la cura del 16/09): taglia la CODA, cioè il bersaglio
 *   e le opzioni. Qui le righe sono COMPLETE fino al tetto (due in lista, sei nel dettaglio), e il
 *   resto si apre con «Mostra tutto» — che è la stessa scelta già fatta per il testo di una
 *   delega in chat (`appendRisultatoDelega`, `legacy/app.js`).
 *
 * ⛔ PERCHÉ IL PULSANTE DECIDE DA SOLO: un pulsante su una riga corta direbbe che c'è qualcosa
 *   di tagliato quando non c'è. Con un DOM senza numeri veri (le prove) il taglio non si misura e
 *   il pulsante resta nascosto: è la stessa prudenza di `appendRisultatoDelega`, che misura
 *   `scrollHeight` contro `clientHeight`. Il `ResizeObserver` rilegge al cambio di layout — colonna
 *   che si apre, riga che passa da nascosta a visibile — perché un contenuto clippato senza
 *   porta perderebbe testo.
 */
const CONFIG_TAGLIO = new WeakMap();
let osservatoreTaglio = null;

/** C'è davvero qualcosa sotto il tetto? Senza numeri di layout non si inventa: è un finto. */
function tagliatoDalTetto(nodo) {
  const s = nodo?.scrollHeight;
  const c = nodo?.clientHeight;
  if (!Number.isFinite(s) || !Number.isFinite(c)) return false;
  return s - c > 1;
}

/** Il bottone di un nodo registrato, creato SOLO al primo taglio misurato: una riga corta non
    aggiunge nemmeno un nodo al DOM (la prova `PROC-UNA-RIGA` conta i nodi di una passata). */
function bottoneDi(nodo) {
  const cfg = nodo && CONFIG_TAGLIO.get(nodo);
  if (!cfg) return null;
  if (!cfg.pulsante) {
    cfg.pulsante = bottoneMostraTutto(cfg.d, cfg.suClic);
    cfg.padre.append(cfg.pulsante);
  }
  return cfg.pulsante;
}

/*
 * ⛔ A4 (08/10/2026) — APERTO, IL PULSANTE DICE «MOSTRA MENO» E LO DICE ANCHE A UN LETTORE DI SCHERMO.
 *   Misurato sulla 4176 (comando di ~900 caratteri): dopo l'apertura il pulsante diceva ancora «Mostra tutto», e niente
 *   diceva se il testo sopra fosse aperto o chiuso. Il pulsante è un «disclosure» (WAI-ARIA APG, Disclosure Pattern, letto
 *   l'08/10/2026: `aria-expanded` vero/falso sul pulsante); Hermes fa lo stesso, nome che cambia + `aria-expanded`
 *   (web/src/pages/EnvPage.tsx:1072-1078, clone del 24/09).
 */
function statoPulsanteMostra(nodo, pulsante) {
  if (!pulsante) return;
  const aperto = nodo?.dataset?.aperto === 'si';
  const testo = tr(aperto ? 'app.common.showLess' : 'app.common.showAll');
  if (pulsante.textContent !== testo) pulsante.textContent = testo;
  const espanso = aperto ? 'true' : 'false';
  // lo stesso valore riscritto accoda lo stesso una mutazione (W3C DOM): si scrive solo se cambia
  if (pulsante.getAttribute?.('aria-expanded') !== espanso) pulsante.setAttribute('aria-expanded', espanso);
}

function aggiornaPulsanteMostra(nodo) {
  const cfg = nodo && CONFIG_TAGLIO.get(nodo);
  if (!cfg) return;
  if (nodo?.dataset?.aperto === 'si') { if (cfg.pulsante) cfg.pulsante.hidden = false; statoPulsanteMostra(nodo, cfg.pulsante); return; }
  // aperto ⇒ il pulsante resta (è la porta per richiudere); chiuso ⇒ c'è solo se il tetto taglia.
  if (tagliatoDalTetto(nodo)) { bottoneDi(nodo); if (cfg.pulsante) cfg.pulsante.hidden = false; }
  else if (cfg.pulsante) cfg.pulsante.hidden = true;
  statoPulsanteMostra(nodo, cfg.pulsante);
}

/** Registra chi può aprire `nodo` quando il suo contenuto eccede il tetto. */
function registraTaglio(nodo, d, padre, suClic) {
  if (!nodo) return;
  CONFIG_TAGLIO.set(nodo, { d, padre, suClic, pulsante: null });
  if (typeof ResizeObserver !== 'function') return;
  if (!osservatoreTaglio) osservatoreTaglio = new ResizeObserver((voci) => { for (const v of voci) aggiornaPulsanteMostra(v.target); });
  osservatoreTaglio.observe(nodo);
}

/** Il bottone «Mostra tutto»: nascosto finché il contenuto non eccede il suo tetto. */
function bottoneMostraTutto(d, suClic) {
  const b = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm talos-process__mostra-tutto');
  b.type = 'button';
  b.textContent = tr('app.common.showAll');
  b.hidden = true;
  if (typeof suClic === 'function') b.addEventListener('click', (evento) => { evento.preventDefault?.(); evento.stopPropagation?.(); suClic(); });
  return b;
}

function creaRiga(d, p, scheda, contenitore) {
  const card = el(d, 'div', 'talos-card talos-process');
  card.dataset.c = 'ProcessRow';
  card.dataset.processo = String(p.id ?? '');
  card.tabIndex = 0;
  card.setAttribute('role', 'listitem');

  const testa = el(d, 'div', 'talos-process__testa');
  const icona = iconaComando(d, p.famiglia);
  const cmd = el(d, 'div', 'talos-process__cmd');
  cmd.setAttribute('role', 'text');
  /*
   * ⭐⭐⭐ BLOCCO 4 — 20/09/2026, owner: «i comandi nella sidebar di destra non hanno una
   * descrizione, sono comandi puri, dobbiamo al tool dei comandi che chiama il modello fare in modo
   * CHE ESSO gli dia una descrizione personalizzata».
   *
   * ⛔ IL DATO ESISTEVA GIÀ E NON SI VEDEVA. Il modello emette `descrizione` con ogni comando
   *   (`SCHEMA_DESCRIZIONE_COMANDO`, `runtime-owner-adapter.mjs:45`): in chat è già l'etichetta
   *   primaria (`legacy/app.js:11796`), mentre QUI la riga mostrava **solo il comando puro** e la
   *   descrizione restava sepolta nel dettaglio (`:362`) e nel filtro (`:687-689`). Un comando
   *   grezzo dice cosa è stato eseguito; non dice **perché**, che è la sola cosa che una persona
   *   vuole sapere guardando una lista di processi.
   * ⇒ Titolo = descrizione del modello. **Il comando NON si disegna in riga**: vive nel DETTAGLIO, che
   *   si apre col «⌄». ⛔ 20/09/2026, owner dalla foto: i comandi sono lunghi quattro-sei righe, e in
   *   una lista sono le righe del comando — non le voci — a decidere quante voci si vedono.
   * ⛔ E QUANDO LA DESCRIZIONE NON C'È il comando resta al suo posto, come titolo: una riga senza né
   *   titolo né comando sarebbe una riga vuota, che è peggio di una riga lunga.
   */
  const titolo = el(d, 'div', 'talos-process__titolo');
  titolo.hidden = true;
  const testo = el(d, 'div', 'talos-process__testo');
  testo.append(titolo, cmd);
  /*
   * ⛔ 04/10/2026, BUG-B — il comando senza descrizione È il titolo della riga, e prende un tetto
   *   (due righe, CSS `.talos-process__cmd--troncato`) direttamente su `cmd`: niente contenitore
   *   nuovo (la prova `PROC-UNA-RIGA` conta i nodi di una passata, e il tetto è un patto). Il
   *   «Mostra tutto» nasce SOLO quando il taglio è misurato, come fratello di `cmd` dentro
   *   `testo` — se stesse dentro, il suo testo finirebbe in `cmd.textContent` e ogni prova che
   *   legge il comando dalla riga leggerebbe «Mostra tutto» in coda.
   */
  cmd.classList.add('talos-process__cmd--troncato');
  cmd.dataset.aperto = 'no';
  registraTaglio(cmd, d, testo, () => {
    cmd.dataset.aperto = cmd.dataset.aperto === 'si' ? 'no' : 'si';
    aggiornaPulsanteMostra(cmd);
  });
  const dettaglio = el(d, 'div', 'talos-process__dettaglio');
  dettaglio.id = `processo-dettaglio-${String(p.id ?? '')}`;
  dettaglio.hidden = true;
  const riga = { id: String(p.id ?? ''), card, cmd, titolo, statoEl: null, statoTesto: null, statoUse: null, chiEl: null, oraEl: null, misuraEl: null, risorseEl: null, stallo: null, dettaglio, icona, mostrato: null, aperto: false, dettaglioSporco: true, righeDettaglio: p.dettaglio, inCorso: null };
  const apri = bottoneApri(d, card, riga, String(p.id ?? ''));
  /* C1 (10/10/2026): il «⋯» con Ferma, Sfondo e Togli, prima del «⌄», che resta l'ultimo. Sostituisce i due pulsanti affiancati. */
  const azioni = bottoneAzioniRiga(d, riga, scheda);
  testa.append(icona, testo, azioni, apri);

  const meta = el(d, 'div', 'talos-process__meta');
  const statoEl = el(d, 'span', 'talos-badge talos-badge--sm talos-process__stato');
  const statoIcona = d.createElementNS(SVG_NS_INSPECTOR, 'svg');
  statoIcona.setAttribute('class', 'i i--xs');
  statoIcona.setAttribute('aria-hidden', 'true');
  const statoUse = d.createElementNS(SVG_NS_INSPECTOR, 'use');
  statoIcona.append(statoUse);
  const statoTesto = el(d, 'span', 'talos-process__stato-testo');
  statoEl.append(statoIcona, statoTesto);
  const chiEl = el(d, 'span', 'talos-process__chi');
  /* ⛔ QUANDO è partito, in riga e non solo nel dettaglio: senza, due comandi identici a mezz'ora
     di distanza sono la stessa riga, e per capire quale si sta guardando bisogna aprire il
     dettaglio. Sta accanto a «chi» e va a capo con lui quando la colonna si stringe. */
  const oraEl = el(d, 'span', 'talos-mono talos-process__ora');
  const misuraEl = el(d, 'span', 'talos-mono talos-measure talos-process__misura');
  /* C1 (10/10/2026): CPU e memoria del comando vivo NON nascono qui — `risorseDellaRiga` le crea al primo bisogno. Il tetto dei
     nodi della scheda (P0E-PROCESSI: 40 righe sotto i 1200 nodi) le contava su ogni riga, e quasi tutte sono finite. */
  meta.append(statoEl, chiEl, oraEl, el(d, 'span', 'talos-grow'), misuraEl);

  const stallo = el(d, 'div', 'talos-process__stall');
  stallo.hidden = true;
  /* Stop per riga: che cosa sta succedendo dopo il clic. Un elemento suo e non lo `stallo`, che `aggiornaRiga` riscrive a ogni
     evento; `role="status"` perché chi usa un lettore di schermo sappia che la richiesta è partita o non è riuscita. */
  const avvisoFerma = el(d, 'div', 'talos-process__avviso-ferma');
  avvisoFerma.setAttribute('role', 'status');
  avvisoFerma.hidden = true;

  card.append(testa, meta, stallo, avvisoFerma, dettaglio);

  card.addEventListener('click', () => {
    scheda.selezionato = scheda.selezionato === p.id ? null : p.id;
    for (const [id, r] of scheda.righe) r.card.dataset.selezionato = scheda.selezionato === id ? 'si' : 'no';
  });
  card.addEventListener('keydown', (evento) => {
    if (evento.target !== card) return;
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    evento.preventDefault?.();
    card.lancia ? card.lancia('click') : card.click?.();
  });
  /* C1: il tasto destro apre la STESSA lista del «⋯». Dal tasto «Menu» della tastiera il browser manda un `contextmenu` senza
     coordinate (0,0): lì il menu si attacca al «⋯», non all'angolo della finestra. */
  card.addEventListener('contextmenu', (evento) => {
    const daTastiera = !evento.clientX && !evento.clientY;
    if (apriMenuRiga(riga, scheda, daTastiera ? { ancora: azioni } : { x: evento.clientX, y: evento.clientY })) evento.preventDefault?.();
  });

  Object.assign(riga, { statoEl, statoTesto, statoUse, chiEl, oraEl, misuraEl, meta, stallo, azioni, avvisoFerma, timerFermata: null });
  aggiornaRiga(d, riga, p, scheda);
  void contenitore;
  return riga;
}

/** La durata di un processo vivo, da `avviatoA` ad adesso, nella forma della riga viva («1m 12s» / «1 min 12 s»). */
let adessoProcessi = () => Date.now();
export function impostaOrologioProcessi(fn) { adessoProcessi = typeof fn === 'function' ? fn : () => Date.now(); }
function segnaDurataViva(riga) {
  if (!riga.durataVivaEl || !Number.isFinite(riga.avviatoA)) return;
  const testo = durataBreveRigaViva(Math.max(0, Math.floor(adessoProcessi() - riga.avviatoA)));
  if (riga.durataVivaEl.textContent !== testo) riga.durataVivaEl.textContent = testo;
}
/** Un orologio solo per la scheda (1 s, come il ragionamento): acceso con almeno una riga viva, spento senza, o a scheda tolta. */
function orologioDurateVive(scheda, contenitore) {
  const vive = [...scheda.righe.values()].some((r) => Number.isFinite(r.avviatoA));
  if (vive && !scheda.orologioVive) {
    // si ferma a scheda TOLTA dalla pagina: solo se c'era (una scheda mai attaccata, come nelle prove, non è «tolta»)
    const eraNellaPagina = contenitore?.isConnected === true;
    scheda.orologioVive = globalThis.setInterval(() => {
      const ancora = [...scheda.righe.values()].filter((r) => Number.isFinite(r.avviatoA));
      if ((eraNellaPagina && contenitore?.isConnected === false) || ancora.length === 0) { globalThis.clearInterval(scheda.orologioVive); scheda.orologioVive = null; return; }
      for (const r of ancora) segnaDurataViva(r);
    }, 1000);
    scheda.orologioVive?.unref?.(); // in Node (le prove) non tiene vivo il processo
  } else if (!vive && scheda.orologioVive) { globalThis.clearInterval(scheda.orologioVive); scheda.orologioVive = null; }
}

function aggiornaRiga(d, riga, p, scheda) {
  const m = riga.mostrato;
  riga.card.dataset.stato = p.stato;
  riga.card.dataset.famiglia = p.famiglia;
  /* C1 (10/10/2026): l'esito vero chiude la richiesta in volo (Ferma, Sfondo) e porta via il suo avviso; un comando che finisce
     da solo porta via l'avviso di una richiesta non riuscita. Poi il «⋯» si rilegge: c'è solo se resta un'azione possibile. */
  if (riga.inCorso && richiestaConclusa(riga.inCorso, p.stato)) {
    clearTimeout(riga.timerFermata);
    riga.inCorso = null;
    avvisoFermata(riga, '');
  } else if (!riga.inCorso && m && m.stato !== p.stato && !FERMABILE_O_SFONDO.has(p.stato) && !riga.avvisoFerma.hidden) {
    avvisoFermata(riga, '');
  }
  statoBottoneAzioni(riga, scheda);
  riga.card.dataset.selezionato = scheda.selezionato === p.id ? 'si' : 'no';
  /* ⛔ IL TITOLO, che è la descrizione scritta dal modello (BLOCCO 4, vedi `creaRiga`). Si riscrive
     solo se è cambiata, come tutto il resto di questa riga. */
  const descrizione = typeof p.descrizione === 'string' ? p.descrizione.trim() : '';
  if (!m || m.descrizione !== descrizione) {
    riga.titolo.textContent = descrizione;
    riga.titolo.hidden = !descrizione;
    /*
     * ⛔⛔ 20/09/2026, owner dalla foto: «i comandi occupano uno spazio enorme … mantieni solo la
     *   descrizione del comando e non il comando in sé, nella riga espansa si vede già il comando».
     *   Misurato nella sua schermata: un comando di shell con un `for` dentro sta su **quattro-sei
     *   righe**, e in una lista di processi sono le righe del comando — non le voci — a decidere
     *   quante se ne vedono. La descrizione è una riga e dice PERCHÉ; il comando dice COSA, e sta
     *   già nel dettaglio che si apre col «⌄».
     * ⇒ Con la descrizione, il comando NON si disegna affatto. Non è attenuato: è nascosto.
     * ⛔ E SENZA descrizione resta dov'è: una riga che non ha né titolo né comando sarebbe una riga
     *   vuota, che è peggio di una riga lunga.
     */
    riga.cmd.hidden = Boolean(descrizione);
    /* ⛔ 04/10/2026, BUG-B — il comando da nascosto a visibile cambia il layout: il «Mostra tutto»
       va riletto qui, che è l'istante in cui il contenuto comincia ad avere un'altezza. */
    aggiornaPulsanteMostra(riga.cmd);
  }
  if (!m || m.comando !== p.comando) {
    /* ⛔ Il comando si ridisegna SOLO se è cambiato: durante lo streaming degli argomenti cambia a
       ogni delta, ma appena il JSON è completo si ferma — e da lì in poi questi nodi non si
       toccano più, nemmeno quando lo stato cambia. */
    riga.cmd.replaceChildren(disegnaComando(d, p.comando, p.analisi));
    /* ⛔ 04/10/2026, BUG-B — subito dopo la riscrittura si rilegge il tetto: è il momento in cui
       il contenuto cambia, e il «Mostra tutto» (se serve) nasce qui. */
    aggiornaPulsanteMostra(riga.cmd);
    riga.cmd.setAttribute('aria-label', tr('processi.process.commandAria', { famiglia: NOME_FAMIGLIA[p.famiglia] || tr('processi.process.familyGeneric'), comando: p.comando }));
    /*
     * ⛔⛔ TROVATO NELLA FOTO, non in un test: qui c'era `STATI_PROCESSO[p.stato].icona`, cioè
     *   l'icona dello STATO scritta sopra l'icona della FAMIGLIA. A schermo ogni riga mostrava lo
     *   stesso fulmine, e le dodici famiglie del parser — git, node, docker, rete… — non
     *   arrivavano mai. Nessuna prova se n'era accorta: guardavano `dataset.famiglia`, che era
     *   giusto, non il simbolo disegnato. ⇒ Un attributo che cambia non è un pixel che cambia, e
     *   `dataset` corretto non vuol dire icona corretta.
     */
    riga.icona.querySelector?.('use')?.setAttribute?.('href', `#${ICONA_FAMIGLIA[p.famiglia] || ICONA_FAMIGLIA.generico}`);
  }
  if (!m || m.stato !== p.stato || m.etichetta !== p.etichetta) {
    riga.statoEl.className = `talos-badge talos-badge--sm talos-process__stato${p.tono ? ` talos-badge--${p.tono}` : ''}`;
    riga.statoTesto.textContent = p.etichetta;
    riga.statoUse.setAttribute('href', `#${p.icona}`);
  }
  if (!m || m.chi !== p.chi) riga.chiEl.textContent = p.chi;
  if (!m || m.quando !== p.quando) riga.oraEl.textContent = p.quando === '\u2014' ? '' : p.quando;
  /*
   * ⛔ Owner 27/10/2026 («ogni riga in corso animata e col contatore dei secondi», bozzetto approvato): un processo vivo mostrava solo
   *   l'ora d'avvio, e una riga ferma sembra bloccata. Ora: il pallino vivo e la durata che scorre (`segnaDurataViva`, un orologio solo
   *   per la scheda). Finito, torna la misura di sempre (durata misurata, uscita).
   */
  if (p.vivo && Number.isFinite(p.avviatoA)) {
    riga.avviatoA = p.avviatoA;
    if (riga.misuraEl.dataset.viva === undefined) {
      riga.misuraEl.dataset.viva = '';
      const pallino = el(d, 'span', 'talos-dot talos-dot--live');
      pallino.setAttribute('aria-hidden', 'true');
      riga.durataVivaEl = el(d, 'span', 'talos-process__durata-viva');
      riga.misuraEl.replaceChildren(pallino, riga.durataVivaEl);
    }
    segnaDurataViva(riga);
  } else {
    riga.avviatoA = null;
    if (riga.misuraEl.dataset.viva !== undefined) { delete riga.misuraEl.dataset.viva; riga.durataVivaEl = null; riga.misuraEl.textContent = p.misura; }
    else if (!m || m.misura !== p.misura) riga.misuraEl.textContent = p.misura;
  }
  const risorse = testoRisorse(p, scheda.risorse);
  if ((!m || m.risorse !== risorse) && (risorse || riga.risorseEl)) {
    const nodo = risorseDellaRiga(d, riga);
    nodo.textContent = risorse;
    nodo.hidden = !risorse;
  }
  if (!m || m.fermo !== p.fermo) {
    riga.stallo.textContent = p.fermo || '';
    riga.stallo.hidden = !p.fermo;
  }
  const chiaveDettaglio = p.dettaglio.map((r) => r.join('=')).join('|');
  if (!m || m.chiaveDettaglio !== chiaveDettaglio) {
    /* ⛔ Il dettaglio si ridisegna solo se È APERTO; se è chiuso si segna sporco e si rifarà alla
       prossima apertura. È la differenza fra «ridisegno quello che si vede» e «ridisegno tutto». */
    riga.righeDettaglio = p.dettaglio;
    if (riga.aperto) { riempiCard(d, riga.dettaglio, p.dettaglio, { classiValore: CLASSI_DETTAGLIO_PROCESSO }); riga.dettaglioSporco = false; }
    else riga.dettaglioSporco = true;
  }
  riga.mostrato = { comando: p.comando, stato: p.stato, etichetta: p.etichetta, chi: p.chi, quando: p.quando, misura: p.misura, risorse, fermo: p.fermo, chiaveDettaglio, descrizione };
}

/**
 * Disegna (o AGGIORNA) la scheda «Processi» dentro `contenitore`.
 *
 * @returns {{mostrati:number, totale:number}} quante righe sono a schermo e quante ce ne sono
 *
 * ⛔ Non c'è nessun `replaceChildren` sul contenitore: è la cura. Le righe si identificano col
 *   `toolCallId`, che è l'unico identificatore stabile che gli eventi portano.
 */
export function disegnaProcessi(d, contenitore, lista, opzioni = {}) {
  if (!contenitore) return { mostrati: 0, totale: 0 };
  const scheda = schedaDi(contenitore);
  /* Stop per riga: `{ ferma(toolCallId) → {ok, messaggio?} }` da chi disegna; i ridisegni interni (filtro, «carica altri») non
     la passano e si tiene l'ultima. */
  if (opzioni.azioni) scheda.azioni = opzioni.azioni;
  /* C1 (10/10/2026): CPU e memoria misurate (`toolCallId → misura`), da chi disegna; i ridisegni interni non le passano. */
  if ('risorse' in opzioni) scheda.risorse = opzioni.risorse instanceof Map ? opzioni.risorse : null;
  /*
   * ⛔⛔ IL PRIMO TENTATIVO ERA PIÙ LENTO DEL DIFETTO, e l'ho visto solo perché il banco misura
   *   DUE cose e non una. Preparando tutti i processi (`datiProcesso`, che parsa la riga di comando)
   *   i nodi per evento crollavano da 8.008 a 24 — e il TEMPO saliva da 15,3 a 46,5 ms, perché a
   *   ogni evento si parsavano mille righe di comando per disegnarne quaranta.
   *   ⇒ Si prepara SOLO ciò che si disegna. Il filtro lavora sul testo grezzo (comando e
   *   descrizione), che è già nell'evento e non costa un parse.
   */
  const grezzi = (Array.isArray(lista) ? lista : []).filter(Boolean);
  scheda.ultima = grezzi;

  /* Il filtro: c'è solo quando c'è qualcosa da filtrare. */
  if (grezzi.length && !scheda.filtroEl) {
    const box = el(d, 'div', 'talos-field talos-field--sm talos-process-filtro');
    const campo = el(d, 'input', 'talos-field__input talos-process-filtro__campo');
    campo.type = 'search';
    campo.setAttribute('aria-label', tr('processi.process.filterLabel'));
    campo.setAttribute('placeholder', tr('processi.process.filterPlaceholder'));
    campo.value = scheda.filtro;
    campo.addEventListener('input', () => {
      scheda.filtro = String(campo.value || '');
      disegnaProcessi(d, contenitore, scheda.ultima, { ridisegna: true });
    });
    box.append(campo);
    scheda.filtroEl = box;
    scheda.campo = campo;
    /*
     * ⛔ BUG-20b (owner 05/10/2026, sera): «i filtri, stesso stile di quelli degli agenti». La riga
     * riusa la classe `talos-agenti-stati` di `disegnaAgenti` — zero CSS nuovo, lo stesso vestito
     * per lo stesso oggetto (come il «…» riusa quello della Libreria). I bottoni sono nudi, si
     * marcano con `aria-pressed`, e le etichette sono le STESSE parole dei badge di stato: una
     * stringa sola per concetto.
     */
    const stati = el(d, 'div', 'talos-agenti-stati');
    stati.setAttribute('role', 'group');
    stati.setAttribute('aria-label', tr('processi.process.statusFilterLabel'));
    for (const [valore, etichetta] of [
      ['tutti', tr('processi.agents.filterAll')],
      ...['in-coda', 'in-avvio', 'in-corso', 'in-attesa', 'in-consenso', 'in-sfondo', 'riuscito', 'fallito', 'annullato', 'ucciso', 'non-eseguito', 'interrotto'].map((s) => [s, STATI_PROCESSO[s].etichetta]),
    ]) {
      const b = el(d, 'button', '', etichetta);
      b.type = 'button';
      b.dataset.stato = valore;
      b.addEventListener('click', () => {
        scheda.stato = valore;
        disegnaProcessi(d, contenitore, scheda.ultima, { ridisegna: true });
      });
      stati.append(b);
    }
    strisciaScorrevole(stati);
    scheda.statiEl = stati;
    contenitore.insertBefore(box, contenitore.firstChild || null);
    contenitore.insertBefore(stati, box.nextSibling || null);
  } else if (!grezzi.length && scheda.filtroEl) {
    scheda.filtroEl.remove();
    scheda.filtroEl = null;
    scheda.campo = null;
    scheda.filtro = '';
    scheda.statiEl.remove();
    scheda.statiEl = null;
    scheda.stato = 'tutti';
  }

  if (!scheda.zona) {
    /*
     * ⭐ C1 (owner 10/10/2026) — «Ferma tutti» e la sezione «In sfondo». Il primo è un pulsante quieto in testa all'elenco, solo
     *   quando c'è più di un comando vivo da fermare (con uno solo è il suo «⋯»), e chiede conferma: ferma lavoro vero. La
     *   sezione tiene insieme i comandi che vivono oltre il loro giro, così non si perdono fra i finiti; sotto, gli altri.
     */
    const barra = el(d, 'div', 'talos-process-barra');
    barra.hidden = true;
    const fermaTutti = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm talos-process-ferma-tutti', tr('processi.process.stopAll'));
    fermaTutti.type = 'button';
    fermaTutti.addEventListener('click', (evento) => { evento.preventDefault?.(); chiediFermaTutti(scheda); });
    barra.append(fermaTutti);
    const sezioneSfondo = el(d, 'section', 'talos-process-sezione');
    sezioneSfondo.hidden = true;
    const titoloSfondo = el(d, 'h3', 'talos-agenti-titolo talos-process-sezione__titolo', tr('processi.process.backgroundSection'));
    titoloSfondo.id = 'talos-process-sezione-sfondo';
    const listaSfondo = el(d, 'div', 'talos-process-lista');
    listaSfondo.setAttribute('role', 'list');
    listaSfondo.setAttribute('aria-labelledby', titoloSfondo.id);
    sezioneSfondo.append(titoloSfondo, listaSfondo);
    const titoloAltri = el(d, 'h3', 'talos-agenti-titolo talos-process-sezione__titolo', tr('processi.process.otherSection'));
    titoloAltri.hidden = true;
    scheda.zona = el(d, 'div', 'talos-process-lista');
    scheda.zona.setAttribute('role', 'list');
    scheda.zona.setAttribute('aria-label', tr('processi.process.listLabel'));
    contenitore.append(barra, sezioneSfondo, titoloAltri, scheda.zona);
    Object.assign(scheda, { barra, fermaTutti, sezioneSfondo, listaSfondo, titoloAltri });
  }

  const cerca = scheda.filtro.trim().toLowerCase();
  const voluto = scheda.stato || 'tutti';
  /* ⛔ `statoProcesso` è una lettura di campi (nessun parse): filtrare anche per stato qui non costa nulla. */
  const filtrati = grezzi.filter((p) => (!cerca || testoFiltrabile(p).includes(cerca)) && (voluto === 'tutti' || statoProcesso(p) === voluto));
  /* I bottoni si sincronizzano a OGNI passata: aria-pressed segue la scelta, e gli stati rari
     appaiono solo se esistono nei dati o sono loro stessi scelti (regola degli agenti). */
  if (scheda.statiEl) {
    for (const b of scheda.statiEl.children) {
      b.setAttribute('aria-pressed', String(b.dataset.stato === voluto));
      b.hidden = STATI_RARI_FILTRO.has(b.dataset.stato) && voluto !== b.dataset.stato && !grezzi.some((p) => statoProcesso(p) === b.dataset.stato);
    }
  }
  /* ⛔ `datiProcesso` — e con lui il parse della riga di comando — gira SOLO su ciò che si vede.
     C1: i comandi in sfondo stanno nella loro sezione, tutti (sono pochi e vivi); il tetto «carica altri» vale per gli altri. */
  const sfondati = filtrati.filter((p) => statoProcesso(p) === 'in-sfondo');
  const altriProcessi = filtrati.filter((p) => statoProcesso(p) !== 'in-sfondo');
  const visibiliSfondo = sfondati.map((p) => datiProcesso(p));
  const visibiliAltri = altriProcessi.slice(0, scheda.mostrati).map((p) => datiProcesso(p));
  const visibili = [...visibiliSfondo, ...visibiliAltri];

  const visti = new Set();
  const posa = (elenco, zona) => {
    for (let i = 0; i < elenco.length; i += 1) {
      const p = elenco[i];
      visti.add(p.id);
      let riga = scheda.righe.get(p.id);
      if (!riga) { riga = creaRiga(d, p, scheda, contenitore); scheda.righe.set(p.id, riga); }
      else aggiornaRiga(d, riga, p, scheda);
      const attuale = zona.children[i];
      if (attuale !== riga.card) zona.insertBefore(riga.card, attuale || null);
    }
  };
  posa(visibiliSfondo, scheda.listaSfondo);
  posa(visibiliAltri, scheda.zona);
  orologioDurateVive(scheda, contenitore);
  scheda.sezioneSfondo.hidden = visibiliSfondo.length === 0;
  scheda.titoloAltri.hidden = visibiliSfondo.length === 0 || visibiliAltri.length === 0;
  /* «Ferma tutti»: sui comandi vivi di TUTTA la scheda (non solo quelli filtrati), e solo se sono più di uno. */
  const fermabiliTutti = grezzi.filter((p) => FERMABILE_O_SFONDO.has(statoProcesso(p))).length;
  scheda.barra.hidden = !(fermabiliTutti > 1 && typeof scheda.azioni?.ferma === 'function' && typeof scheda.azioni?.conferma === 'function');
  /* ⛔ Le righe che non ci sono più (filtrate, oltre il tetto, o di un'altra sessione) si TOLGONO:
     tenerle nella mappa le farebbe riapparire al primo aggiornamento, fuori posto. */
  for (const [id, riga] of [...scheda.righe]) {
    if (visti.has(id)) continue;
    riga.card.remove();
    scheda.righe.delete(id);
  }

  /* «Carica altri»: solo quando c'è davvero altro, e dice QUANTO. */
  const restano = altriProcessi.length - visibiliAltri.length;
  if (restano > 0) {
    if (!scheda.altri) {
      const b = el(d, 'button', 'talos-button talos-button--secondary talos-button--block talos-process-altri');
      b.type = 'button';
      b.addEventListener('click', () => {
        scheda.mostrati += TETTO_PROCESSI;
        disegnaProcessi(d, contenitore, scheda.ultima, { ridisegna: true });
        /* ⛔ Chi legge con uno screen reader deve sapere che la lista è cresciuta: senza questo
           l'elenco cambia in silenzio (accessibilità della paginazione, ricerca 16/09). */
        if (scheda.annuncio) scheda.annuncio.textContent = tr('processi.process.nowShowing', { n: Math.min(scheda.mostrati, scheda.ultima.length) });
      });
      scheda.altri = b;
      contenitore.append(b);
    }
    scheda.altri.textContent = tr('processi.process.loadMore', { visibili: visibiliAltri.length, totale: altriProcessi.length });
  } else if (scheda.altri) {
    scheda.altri.remove();
    scheda.altri = null;
  }

  if (!scheda.annuncio) {
    /* ⛔ Visibile ai lettori di schermo e non all'occhio: il foglio lo nasconde con la tecnica del
       ritaglio, non con `display:none` — che lo toglierebbe anche dall'albero di accessibilità. */
    const a = el(d, 'p', 'talos-process-annuncio');
    a.setAttribute('role', 'status');
    scheda.annuncio = a;
    contenitore.append(a);
  }

  /* Lo stato vuoto: si TOGLIE e si rimette, non si nasconde — una frase nascosta resta nel testo
     della pagina, e per chi legge con uno screen reader «vuoto» e «pieno» diventano la stessa cosa. */
  const serveVuoto = filtrati.length === 0;
  const tutti = grezzi;
  if (serveVuoto && !scheda.vuoto) {
    const vuoto = el(d, 'div', 'talos-card talos-inspector-card');
    vuoto.dataset.c = 'EmptyState';
    const head = el(d, 'div', 'talos-inspector-card__head');
    head.appendChild(el(d, 'b', '', tr('processi.process.title')));
    vuoto.append(head, el(d, 'p', 'talos-inspector__hint', fraseVuota(tutti.length)));
    scheda.vuoto = vuoto;
    contenitore.append(vuoto);
  } else if (serveVuoto && scheda.vuoto) {
    const frase = scheda.vuoto.querySelector?.('.talos-inspector__hint');
    if (frase) {
      frase.textContent = fraseVuota(tutti.length);
    }
  } else if (!serveVuoto && scheda.vuoto) {
    scheda.vuoto.remove();
    scheda.vuoto = null;
  }

  return { mostrati: visibili.length, totale: grezzi.length };
}

/*
 * C1 (owner 10/10/2026): «Ferma tutti» con conferma. I comandi si contano ADESSO (alla conferma, non al clic): fra la domanda e
 *   il sì qualcuno può essere finito. Ogni riga visibile mostra il suo avviso come se la si fermasse dal suo «⋯»; le altre si
 *   fermano lo stesso. Il giro continua, come per lo Stop di una riga.
 */
function chiediFermaTutti(scheda) {
  const vivi = () => (scheda.ultima || []).filter((p) => FERMABILE_O_SFONDO.has(statoProcesso(p)));
  const n = vivi().length;
  if (n < 1 || typeof scheda.azioni?.conferma !== 'function') return;
  scheda.azioni.conferma({
    titolo: tr('processi.process.stopAllTitle'),
    domanda: tn('processi.process.stopAllQuestionOne', 'processi.process.stopAllQuestionMany', n),
    conseguenza: tr('processi.process.stopAllConsequence'),
    etichettaConferma: tr('processi.process.stopAll'),
    onConferma: () => {
      for (const p of vivi()) {
        const riga = scheda.righe.get(p.id);
        if (riga) void richiestaDellaRiga(riga, scheda, 'ferma');
        else void Promise.resolve().then(() => scheda.azioni?.ferma?.(p.id)).catch(() => {});
      }
    },
  });
}

/**
 * Il testo su cui morde il filtro. ⛔ Si legge dal processo GREZZO (comando e descrizione, che
 * l'evento porta già) e non dal processo preparato: filtrare sulla famiglia vorrebbe dire parsare
 * mille righe di comando a ogni battuta di tastiera, ed è esattamente il costo che la cura toglie.
 * Su un processo già preparato la famiglia c'è e si usa: non si butta un dato che c'è già.
 */
function testoFiltrabile(p) {
  return `${p.comando || ''} ${p.descrizione || ''} ${p.famiglia || ''}`.toLowerCase();
}

/** La frase dello stato vuoto: o niente corrisponde al filtro, o non c'è ancora nessun comando. */
function fraseVuota(quanti) {
  return quanti ? tr('processi.process.emptyNoMatch') : tr('processi.process.emptyNone');
}
function el(d, tag, classe, testo) { const n = d.createElement(tag); if (classe) n.className = classe; if (testo != null) n.textContent = testo; return n; }
function kv(d, k, v, classeV = '') { const r = el(d, 'div', 'talos-kv'); r.append(el(d, 'span', 'talos-kv__k', k), el(d, 'span', `talos-kv__v${classeV ? ` ${classeV}` : ''}`, v)); return r; }
/**
 * La scheda «Agenti» della colonna: le deleghe VERE della sessione (`GET /api/v1/sessions/:id/children`).
 * ⛔ 06/9, owner: «ho spawnato un sottoagente ma non si vede nulla in tab agenti». Era vero: qui c'era un
 * ramo vuoto con un commento («per ora il kernel non emette sotto-agenti») mentre la rotta esisteva già ed
 * era usata solo dal foglio «Albero sessione». Il dato e il disegno c'erano: mancava il filo.
 * Ogni riga porta il compito, lo stato della delega e il modello; senza deleghe resta lo stato vuoto del
 * mockup, che è una frase onesta, non un buco.
 */
/*
 * Il segno «questa card porta da un'altra parte».
 * ⛔ `i-chevron-right` e non `i-chev`: nello sprite sono due icone diverse e il progetto le usa
 *   con due significati — `i-chev` è il chevron che ruota per aprire qualcosa SUL POSTO (le card
 *   dell'attività), `i-chevron-right` è «vai a». Qui si cambia vista, quindi è il secondo.
 * ⛔ Verificata nello sprite prima di usarla: stamattina ne avevo scelta una che non esisteva
 *   affatto, e ad accorgersene è stato un test, non l'occhio.
 * Costruita a mano perché questo file non ha import: `el` sotto è locale per la stessa ragione.
 */
/* ⛔ L'unico import di questo file, e vale la pena: `plurale.js` è il posto in cui vive il plurale
   italiano (nato il 06/09 per il difetto BH-12, nove componenti che scrivevano «1 ricordi»). Qui
   si leggeva «1 scritture»: la decima occorrenza dello stesso difetto. */
import { linguaCorrenteDiT, t as tr, tn } from './lingua.js';
import { statoGiri } from './chat-foot.js'; // 11/10/2026: la regola di tono della pillola dei giri, che ora vive qui
/* 13/10/2026 (seconda passata del bugfixer): il nome di un agente è la consegna scritta dal modello. A schermo — riga, nome
   letto, descrizione — sta senza i caratteri che ingannano, con la stessa funzione del diagramma (`grafo/run-dalle-deleghe.js`,
   `nomeBreve`): con un U+202E il pannello diceva «Leggi fotoe exe.jpg imussair» accanto al diagramma già pulito. */
import { senzaInganniSuPiuRighe, suUnaRiga } from './testo-a-schermo.js';
import { nomeDellAgente, statoDelPasso, TERMINALI as PASSO_TERMINATO, ATTENZIONE as PASSO_DA_CONTROLLARE } from './grafo/run-dalle-deleghe.js'; // L3-15: lo stato di un agente si legge in un posto solo, come il diagramma

/*
 * ⛔ 23/09/2026 (riparazione D6 della revisione UI) — i conteggi degli agenti si scrivono col raggruppamento
 *   della LINGUA ATTIVA e SEMPRE raggruppati: decisione owner «5.000», e in inglese «5,000». Il predefinito di
 *   Intl (`useGrouping: 'auto'`) in italiano stampa «5000» (preferenza della lingua per le quattro cifre);
 *   `'always'` raggruppa anche lì (MDN, Intl.NumberFormat() constructor, opzione useGrouping, consultato
 *   23/09/2026: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat).
 *   Stessa scelta del laboratorio approvato (`lab/workflow-spec.js`, `useGrouping:'always'`; la pagina è stata tolta il
 *   14/10/2026 per decisione owner, la scelta resta).
 */
function conteggioAgenti(n) {
  try { return new Intl.NumberFormat(linguaCorrenteDiT(), { useGrouping: 'always' }).format(n); } catch { return String(n); }
}

/** Un intero nella lingua corrente, col raggruppamento di Intl per difetto (le quattro cifre restano «1000» in italiano). */
function conteggioIntero(n) {
  try { return new Intl.NumberFormat(localeNumeri()).format(n); } catch { return String(n); }
}

const SVG_NS_INSPECTOR = 'http://www.w3.org/2000/svg';
function chevron(d) {
  const svg = d.createElementNS(SVG_NS_INSPECTOR, 'svg');
  svg.setAttribute('class', 'i talos-inspector-card__vai');
  svg.setAttribute('aria-hidden', 'true');
  const use = d.createElementNS(SVG_NS_INSPECTOR, 'use');
  use.setAttribute('href', '#i-chevron-right');
  svg.append(use);
  return svg;
}

/** Il «…» della card di una delega: apre lo STESSO menu del tasto destro, ancorato al bottone. */
function bottoneAzioni(d, a, azioni) {
  const nome = nomeDellAgente(a) || tr('processi.agents.noTaskShort'); // L3-17: il nome dell'agente, una funzione sola
  /* ⛔ Le classi sono ESATTAMENTE quelle del «…» della Libreria (`libreria.js`), non un secondo
     vestito per lo stesso oggetto: zero CSS nuovo, e se il tema cambia cambiano insieme. */
  const b = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm');
  b.type = 'button';
  b.dataset.azione = 'menu';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-label', tr('processi.agents.actionsOn', { nome }));
  b.title = tr('processi.agents.actionsOnThis');
  const svg = d.createElementNS(SVG_NS_INSPECTOR, 'svg');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const use = d.createElementNS(SVG_NS_INSPECTOR, 'use');
  use.setAttribute('href', '#i-more');
  svg.append(use);
  b.append(svg);
  /* ⛔ `stopPropagation`: la card intera è cliccabile e apre la conversazione — senza questo, il
     «…» apriva il menu E la figlia insieme, cioè due risposte a un gesto solo. */
  b.addEventListener('click', (evento) => {
    evento.preventDefault();
    evento.stopPropagation();
    /* ⛔ Solo `ancora`: il menu si apre ATTACCATO al bottone, non dove stava il puntatore — chi
       arriva da tastiera non ha un puntatore, e un menu che compare a 0,0 è un menu perduto. */
    azioni.onMenu(a, { ancora: b });
  });
  return b;
}

const filtriAgenti = new WeakMap();

export function disegnaAgenti(d, contenitore, agenti, azioni = {}) {
  // Il controller rimane montato durante i refresh: focus e testo appartengono alla persona.
  if (typeof azioni.onGrafo === 'function') {
    let s = filtriAgenti.get(contenitore);
    if (!s || s.sessionId !== azioni.sessionId || s.righe.parentNode !== contenitore) {
      const barra = el(d, 'div', 'talos-agenti-filtri');
      const grafo = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm', tr('processi.agents.openDiagram')); grafo.type = 'button';
      const cerca = el(d, 'input'); cerca.type = 'search'; cerca.setAttribute('aria-label', tr('processi.agents.searchLabel')); cerca.placeholder = tr('processi.agents.searchPlaceholder');
      const titolo = el(d, 'h3', 'talos-agenti-titolo', tr('agenti.rail.agentsTitle'));
      const filtro = el(d, 'div', 'talos-agenti-stati'); filtro.setAttribute('role', 'group'); filtro.setAttribute('aria-label', tr('processi.agents.statusFilterLabel'));
      const conto = el(d, 'span'); conto.setAttribute('role', 'status');
      const righe = el(d, 'div', 'talos-agenti-elenco');
      const pagine = el(d, 'nav', 'talos-agenti-pagine'); pagine.setAttribute('aria-label', tr('processi.agents.pagesLabel'));
      const precedente = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm', tr('agenti.delegations.previous')); precedente.type = 'button'; precedente.setAttribute('aria-label', tr('processi.agents.previousPage'));
      const pagina = el(d, 'span', 'talos-mono');
      const successiva = el(d, 'button', 'talos-button talos-button--ghost talos-button--sm', tr('agenti.delegations.next')); successiva.type = 'button'; successiva.setAttribute('aria-label', tr('processi.agents.nextPage'));
      pagine.append(precedente, pagina, successiva);
      barra.append(titolo, grafo, cerca, filtro, conto); contenitore.replaceChildren(barra, righe, pagine);
      s = { sessionId: azioni.sessionId, cerca, filtro, valore: 'tutti', conto, righe, dati: [], azioni: {}, pagina: 0, richiesteAperte: new Map() };
      const disegna = () => {
        const q = s.cerca.value.toLocaleLowerCase().trim();
        const filtrati = s.dati.filter(a => (!q || `${a.nome || ''} ${a.taskCorto || ''} ${a.task || ''} ${a.modello || ''}`.toLocaleLowerCase().includes(q)) && agenteNelFiltro(a, s.valore));
        const paginaMassima = Math.max(0, Math.ceil(filtrati.length / 25) - 1);
        s.pagina = Math.min(s.pagina, paginaMassima);
        const inizio = s.pagina * 25;
        const testoConto = s.azioni.errore ? tr('processi.agents.staleData', { errore: s.azioni.errore }) : tr('processi.agents.countAllLevels', { n: conteggioAgenti(filtrati.length), totale: conteggioAgenti(s.dati.length) });
        if (s.conto.textContent !== testoConto) s.conto.textContent = testoConto;
        const attivo = d.activeElement, rigaAttiva = s.righe.contains(attivo) ? attivo.closest('[data-sessione-figlia]') : null;
        const idAttivo = rigaAttiva?.dataset.sessioneFiglia, menuAttivo = attivo?.getAttribute('aria-haspopup') === 'menu';
        /* ⛔ 12/10/2026, owner («bisogna differenziare le deleghe passate dalle deleghe nuove» ⇒ «Una richiesta alla volta… il
           pannello Agenti fa lo stesso: prima la richiesta in corso, le passate chiuse sotto, ognuna col suo titolo»). Con più
           richieste che hanno delegato l'elenco si divide in gruppi, la più recente in cima e aperta, le altre ripiegate. Una
           ricerca o un filtro di stato apre tutto: chi cerca un agente non deve sapere in quale richiesta stava. */
        const gruppi = new Map();
        for (const a of filtrati) if (a.richiesta?.id) { if (!gruppi.has(a.richiesta.id)) gruppi.set(a.richiesta.id, { richiesta: a.richiesta, agenti: [] }); gruppi.get(a.richiesta.id).agenti.push(a); }
        const tutteLeRichieste = new Set(s.dati.map(a => a.richiesta?.id).filter(Boolean));
        if (tutteLeRichieste.size > 1 && filtrati.every(a => a.richiesta?.id)) {
          const ordinati = [...gruppi.values()].sort((x, y) => Date.parse(y.richiesta.at) - Date.parse(x.richiesta.at));
          const cercando = Boolean(q) || s.valore !== 'tutti';
          const piuRecente = [...s.dati].filter(a => a.richiesta?.id).sort((x, y) => Date.parse(y.richiesta.at) - Date.parse(x.richiesta.at))[0]?.richiesta.id;
          const aperta = (id) => cercando || (s.richiesteAperte.has(id) ? s.richiesteAperte.get(id) : id === piuRecente);
          const inPagina = new Set(filtrati.filter(a => aperta(a.richiesta.id)).slice(inizio, inizio + 25));
          const pezzi = [];
          for (const g of ordinati) {
            const { terminati: finiti, daControllare } = contoDellaRichiesta(g.agenti);
            const titolo = g.richiesta.corrente ? tr('agenti.workflow.requestThis') : tr('agenti.workflow.requestAt', { ora: oraBreve(g.richiesta.at) });
            const testa = el(d, 'button', 'talos-agenti-richiesta'); testa.type = 'button'; testa.dataset.richiestaId = g.richiesta.id;
            testa.setAttribute('aria-expanded', String(aperta(g.richiesta.id))); testa.title = g.richiesta.testo || titolo;
            testa.append(el(d, 'span', 'talos-agenti-richiesta__titolo', g.richiesta.testo ? `${titolo} · ${g.richiesta.testo}` : titolo),
              el(d, 'span', 'talos-agenti-richiesta__conto', `${tn('agenti.graph.agentOne', 'agenti.graph.agentMany', g.agenti.length, { n: conteggioAgenti(g.agenti.length) })} · ${finiti === g.agenti.length ? tr('agenti.workflow.requestAllDone') : tr('agenti.graph.finishedOf', { fatti: finiti, totale: g.agenti.length })}${daControllare ? ` · ${tr('agenti.graph.toCheck', { n: daControllare })}` : ''}`));
            testa.addEventListener('click', () => { s.richiesteAperte.set(g.richiesta.id, !aperta(g.richiesta.id)); s.pagina = 0; disegna(); s.righe.querySelector(`[data-richiesta-id="${g.richiesta.id}"]`)?.focus({ preventScroll: true }); });
            const corpo = el(d, 'div', 'talos-agenti-richiesta__agenti');
            const suoi = g.agenti.filter(a => inPagina.has(a));
            if (suoi.length) disegnaAgenti(d, corpo, suoi, { onApri: s.azioni.onApri, onMenu: s.azioni.onMenu, compatta: true });
            pezzi.push(testa, ...(suoi.length ? [corpo] : []));
          }
          s.righe.replaceChildren(...pezzi);
          s.visibili = filtrati.filter(a => aperta(a.richiesta.id)).length;
        } else {
          s.visibili = filtrati.length;
          disegnaAgenti(d, s.righe, filtrati.slice(inizio, inizio + 25), { onApri: s.azioni.onApri, onMenu: s.azioni.onMenu, compatta: true });
        }
        if (s.dati.length && !filtrati.length) s.righe.replaceChildren(el(d, 'p', 'talos-inspector__hint', tr('agenti.delegations.noAgentForFilters')));
        if (idAttivo) {
          const riga = [...s.righe.querySelectorAll('[data-sessione-figlia]')].find(n => n.dataset.sessioneFiglia === idAttivo);
          (menuAttivo ? riga?.querySelector('[aria-haspopup="menu"]') || s.cerca : riga || s.cerca).focus({preventScroll:true});
        }
        for (const b of filtro.children) {
          b.setAttribute('aria-pressed', String(b.dataset.stato === s.valore));
          b.hidden = ['ignoto', 'interrotta', 'in-pausa'].includes(b.dataset.stato) && s.valore !== b.dataset.stato && !s.dati.some(a => statoDelega(a) === b.dataset.stato);
        }
        // le pagine contano ciò che si VEDE: gli agenti di una richiesta ripiegata non occupano pagine
        const visibili = s.visibili ?? filtrati.length; const ultimaPagina = Math.max(0, Math.ceil(visibili / 25) - 1);
        if (s.pagina > ultimaPagina) { s.pagina = ultimaPagina; disegna(); return; }
        pagine.hidden = visibili <= 25;
        pagina.textContent = tr('agenti.delegations.pageRange', { da: conteggioAgenti(visibili ? inizio + 1 : 0), a: conteggioAgenti(Math.min(inizio + 25, visibili)), totale: conteggioAgenti(visibili) });
        precedente.disabled = s.pagina === 0; successiva.disabled = s.pagina >= ultimaPagina;
      };
      for (const [valore, testo] of [['tutti', 'processi.agents.filterAll'], ['in-corso', 'processi.agents.filterActive'], ['attesa', 'processi.agents.filterWaiting'], ['fallita', 'processi.agents.filterErrors'], ['conclusa', 'processi.agents.filterFinished'], ['interrotta', 'processi.agents.filterStopped'], ['in-pausa', 'processi.agents.filterPaused'], ['ignoto', 'processi.agents.filterUnavailable']]) {
        const b = el(d, 'button', '', tr(testo)); b.type = 'button'; b.dataset.stato = valore;
        b.addEventListener('click', () => { s.valore = valore; s.pagina = 0; disegna(); }); filtro.append(b);
      }
      strisciaScorrevole(filtro);
      s.disegna = disegna; cerca.addEventListener('input', () => { s.pagina = 0; disegna(); });
      precedente.addEventListener('click', () => { s.pagina--; disegna(); precedente.focus(); });
      successiva.addEventListener('click', () => { s.pagina++; disegna(); successiva.focus(); });
      grafo.addEventListener('click', () => s.azioni.onGrafo());
      filtriAgenti.set(contenitore, s);
    }
    s.dati = Array.isArray(agenti) ? agenti : []; s.azioni = azioni; s.disegna(); return s.dati.length;
  }
  const lista = Array.isArray(agenti) ? agenti : [];
  contenitore.replaceChildren();
  if (!lista.length) {
    const vuoto = el(d, 'div', 'talos-card talos-inspector-card'); vuoto.dataset.c = 'EmptyState';
    const head = el(d, 'div', 'talos-inspector-card__head'); head.appendChild(el(d, 'b', '', tr('processi.agents.emptyTitle')));
    /*
     * ⛔⛔ BC-03 (11/09) — lo stato vuoto prometteva TRE cose che la scheda piena non dà: «i suoi
     *   giri», «le sue richieste di permesso» e «il pulsante per fermarlo». Misurato sulla scheda
     *   vera, con due deleghe a schermo: la card mostra il compito, lo stato, l'ora di avvio e le
     *   chiamate/scritture — i giri stanno un clic più in là (nella conversazione della figlia), le
     *   richieste di permesso non le mostra nessuno, e fermare era solo sul tasto destro.
     * ⇒ Due cure, non una: qui le parole dicono quello che si vedrà davvero, e più sotto il
     *   «pulsante per fermarlo» esiste per davvero (il «…» della card). Una promessa si mantiene o
     *   si toglie: riscrivere solo la frase avrebbe nascosto il buco invece di chiuderlo.
     */
    vuoto.append(head, el(d, 'p', 'talos-inspector__hint', tr('processi.agents.emptyText')));
    contenitore.appendChild(vuoto);
    return 0;
  }
  for (const a of lista) {
    const card = el(d, 'div', 'talos-card talos-inspector-card');
    card.dataset.c = 'AgentRow';
    if (azioni.compatta) card.classList.add('talos-agenti-riga');
    card.dataset.stato = statoDelega(a);
    if (a.sessionId) card.dataset.sessioneFiglia = a.sessionId;
    /*
     * ⛔⛔ PO-08 (10/09) — la card si apre, e lo si vede PRIMA di cliccarla.
     * `role="button"` + `tabindex` perché una card che si apre col mouse e non con Invio è una
     * card che metà delle persone non può aprire.
     * ⛔ Solo se c'è davvero un ascoltatore E la figlia ha un id: senza uno dei due la card resta
     *   esattamente com'era, statica. Una promessa a schermo che non porta da nessuna parte è il
     *   difetto peggiore di tutti, perché non fa rumore.
     */
    const apribile = typeof azioni.onApri === 'function' && Boolean(a.sessionId);
    if (apribile) {
      card.classList.add('talos-inspector-card--apribile');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      /* L3-17 (S4, accessibilità): l'etichetta era la consegna INTERA (fino a 7.550 caratteri sul 4174), letta tutta a ogni scheda */
      card.setAttribute('aria-label', tr('processi.agents.openConversationOf', { nome: nomeDellAgente(a) || tr('processi.agents.noTaskShort') }));
      const apri = () => azioni.onApri(a);
      card.addEventListener('click', apri);
      card.addEventListener('keydown', (evento) => {
        /* ⛔ Solo la card: da quando nella testata c'è il «…», un Invio sul bottone del menu
           arrivava fin qui e apriva ANCHE la conversazione — due cose per un tasto solo. */
        if (evento.target && evento.target !== card) return;
        if (evento.key !== 'Enter' && evento.key !== ' ') return;
        evento.preventDefault();
        apri();
      });
      if (typeof azioni.onMenu === 'function') {
        card.addEventListener('contextmenu', (evento) => {
          evento.preventDefault();
          azioni.onMenu(a, { x: evento.clientX, y: evento.clientY, ancora: card });
        });
      }
    }
    const head = el(d, 'div', 'talos-inspector-card__head');
    /* ⛔ 09/09: `taskCorto` prima di `task` — la consegna intera comincia col preambolo del kernel,
       uguale per ogni figlia, e a 52 caratteri due deleghe diverse diventano la stessa riga (visto
       nella foto della scheda «Agenti» del giro D2). Il ripiego su `task` regge le figlie vecchie. */
    head.append(el(d, 'b', '', tronca(nomeDellAgente(a) || tr('agenti.agent.noTaskRecorded'), 52)), el(d, 'span', `talos-badge talos-badge--sm${['fallita', 'incerta'].includes(statoDelega(a)) ? ' talos-badge--danger' : statoDelega(a) === 'conclusa' ? ' talos-badge--success' : ['in-pausa', 'interrotta'].includes(statoDelega(a)) ? ' talos-badge--warning' : ''}`, etichettaDelega(a)));
    /*
     * ⛔⛔ 10/09, owner, regola generale e non un caso: «non mettere i pulsanti uno accanto
     *   all'altro, usa i tre puntini + dropdown… e anche azioni tasto destro mouse, ragiona sempre
     *   in questo modo». Qui le azioni sono TRE (apri la conversazione · apri come sessione intera ·
     *   ferma), e fino a oggi vivevano SOLO sul tasto destro: una scorciatoia che si scopre solo se
     *   già la conosci non può essere l'unica via — è la stessa frase scritta in `libreria.js`, dove
     *   la regola è nata.
     * ⛔ Stesso mattone del resto del progetto, non un secondo linguaggio: bottone ghost piccolo,
     *   icona `#i-more` dello sprite (mai tre punti tipografici), `aria-haspopup="menu"`, e lo
     *   STESSO `azioni.onMenu` del tasto destro — una lista sola, due strade per arrivarci.
     */
    if (typeof azioni.onMenu === 'function' && a.sessionId) head.append(bottoneAzioni(d, a, azioni));
    if (apribile) head.append(chevron(d));
    card.append(head);
    if (azioni.compatta) {
      const icona = el(d, 'span', 'talos-agenti-icona'); icona.setAttribute('aria-hidden', 'true');
      const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = d.createElementNS('http://www.w3.org/2000/svg', 'use');
      svg.setAttribute('class', 'i'); use.setAttribute('href', '#i-robot'); svg.append(use); icona.append(svg); card.prepend(icona);
      // NOME-REV-03 (16/10): `task` manca quando è uguale a `taskCorto` (L3-17): il compito, non il modello
      const descrizione = senzaInganniSuPiuRighe(a.task || a.taskCorto || '') || a.modello;
      if (descrizione) card.append(el(d, 'p', 'talos-agenti-compito', descrizione));
      const meta = el(d, 'div', 'talos-agenti-meta');
      if (a.attivita?.attrezzoCorrente) meta.append(el(d, 'span', '', nomeUmanoAttrezzo(a.attivita.attrezzoCorrente)));
      if (a.avviataAlle) meta.append(el(d, 'span', '', tr('processi.agents.startedAt', { ora: oraBreve(a.avviataAlle) })));
      if (Number.isSafeInteger(a.numeroFigli)) meta.append(el(d, 'span', '', tn('processi.agents.childOne', 'processi.agents.childMany', a.numeroFigli)));
      if (meta.childNodes.length) card.append(meta);
    }
    // ⛔ il server manda `avviataAlle` ed `evidenzaDelega` (scritture, artefatti, chiamate ad attrezzi):
    // si mostra quello che c'e' davvero, mai una riga «Modello —» che non ha dietro nessun dato.
    const ev = a.evidenzaDelega && typeof a.evidenzaDelega === 'object' ? a.evidenzaDelega : null;
    const righe = [];
    if (a.avviataAlle && !azioni.compatta) righe.push([tr('processi.agents.rowStarted'), oraBreve(a.avviataAlle)]);
    if (ev) righe.push([tr('processi.agents.rowDone'), `${tn('processi.agents.callsOne', 'processi.agents.callsMany', Number(ev.toolCalls || 0), { n: conteggioIntero(Number(ev.toolCalls || 0)) })} · ${tn('processi.agents.writesOne', 'processi.agents.writesMany', Number(ev.scritture || 0), { n: conteggioIntero(Number(ev.scritture || 0)) })}`]);
    for (const [k, v] of righe) {
      const kv = el(d, 'div', 'talos-kv');
      kv.append(el(d, 'span', 'talos-kv__k', k), el(d, 'span', 'talos-kv__v talos-mono', v));
      card.append(kv);
    }
    /*
     * ⛔ D3 — due deleghe che hanno scritto lo STESSO file. Finora succedeva in silenzio: l'ultima
     *   che salva vince e il lavoro dell'altra sparisce, senza un errore da nessuna parte, e tutte e
     *   due dicono «fatto». Il server ora se ne accorge mentre passa l'evento; qui si dice.
     * ⛔ Si nomina il FILE, non un conteggio: «attenzione, 2 collisioni» non è azionabile, il nome
     *   del file sì — è quello che chi legge deve andare a riaprire.
     */
    const collisioni = Array.isArray(a.collisioni) ? a.collisioni : [];
    if (collisioni.length) {
      const nota = el(d, 'p', 'talos-inspector__hint talos-inspector__hint--danger');
      const file = [...new Set(collisioni.map((c) => c.percorso))];
      nota.textContent = file.length === 1
        ? tr('processi.agents.collisionOne', { file: file[0] })
        : tr('processi.agents.collisionMany', { file: file.join(', ') });
      card.append(nota);
    }
    contenitore.appendChild(card);
  }
  return lista.length;
}
/*
 * ⛔⛔⛔ BC-18 (owner, 11/09/2026) — «la scheda AGENTI resta VUOTA mentre la sotto-attività è VIVA».
 * Nella foto dell'owner: la chat dice «1 attività in corso — Sotto-attività: Devi assemblare e
 * validare un file HTML…», la barra a sinistra mostra la figlia annidata sotto la madre con «in
 * corso · qwen3.8-flash», e questa colonna scrive «Nessun sotto-agente in questa sessione».
 *
 * RIPRODOTTO sul banco l'11/09 (porta 4178 — NON la 4174 — con una COPIA dello store dell'owner):
 * sessione madre `8dde6bff…` aperta, la barra disegna 13 righe e fra queste la figlia `37e10d21…`;
 * dopo un giro dell'elenco la scheda Agenti mostra **0 card**. Due viste della stessa verità, e una
 * delle due è ferma su una risposta scaduta.
 *
 * CAUSA — non è il DATO, è la CADENZA. Il server dice il vero: sul banco
 * `GET /api/v1/sessions/8dde6bff…/children` risponde con **una** figlia (e `…/37e10d21…/children`
 * risponde `[]` perché quella è la FIGLIA, non la madre — chiedere l'id sbagliato fa sembrare rotto
 * il server che funziona). Le due viste però leggono con due orologi diversi:
 *   · la barra rilegge `GET /api/v1/sessions` (che porta `padreId`) OGNI 15 SECONDI
 *     (`legacy/app.js`: `window.setInterval(… 15_000)` finché la pagina è visibile);
 *   · questa scheda rilegge `…/children` in TRE momenti soli: apertura della sessione,
 *     `ToolCallStart` di `delega_sottotask`, `ToolCallResult` della stessa.
 *   ⛔ E il `ToolCallStart` è l'istante in cui la figlia NON PUÒ ANCORA ESISTERE. Misurato sul
 *     disco della sessione vera dell'owner (`8dde6bff….jsonl`): `ToolCallStart` è la riga
 *     `_sequenza: 33590`, e SOLO DOPO arrivano i `ToolCallArgs` che compitano a pezzi il task da
 *     4.776 caratteri (`{"task": `, `"Devi assembl`, `are e valid`, …). Il kernel può chiamare
 *     `delegaSottoTask` — cioè creare la sessione figlia — solo quando l'ultimo pezzo è arrivato.
 *   ⇒ La scheda chiede «hai figlie?» un istante PRIMA che la figlia nasca, si sente rispondere
 *     «no» — che in quel momento è la verità — e non lo richiede più finché la delega non è
 *     FINITA. Tutto il tempo in cui la figlia è viva, cioè esattamente quando la si guarda, la
 *     colonna è ferma su una risposta scaduta.
 *
 * RICERCA 11/09/2026, prima di scrivere (regola zero):
 *  · è un difetto di CLASSE, e dai concorrenti è APERTO: openai/codex #38478 («completed subagents
 *    remain shown as running/processing in the summary panel», per ore), #23931 e #23930 (card di
 *    sotto-agenti che restano in una vista e non nell'altra, senza modo di riconciliarle), #38408
 *    (sotto-agenti «stuck as running» dopo un riavvio). In tutti e quattro il pannello e l'albero
 *    vivo non sono d'accordo, esattamente come qui.
 *  · La regola generale, dalla letteratura sulle viste derivate (Tacnode, «Incremental Materialized
 *    View: How to Keep Derived State Fresh in Real Time», letto l'11/09/2026): «multiple
 *    materialized views refreshed independently produce inconsistent snapshots when read
 *    concurrently». Due viste della stessa verità con due aggiornamenti indipendenti DEVONO
 *    divergere: è una proprietà del disegno, non una sfortuna.
 *  ⇒ La cura non è un terzo canale né un timer nuovo: è togliere il SECONDO OROLOGIO. L'elenco che
 *    la barra già rilegge diventa il TRIGGER; `…/children` resta la FONTE, perché porta quello che
 *    l'elenco non ha (`taskCorto` pulito, `collisioni` fra sorelle, `evidenzaDelega`). Costa una
 *    fetch solo quando le due viste non sono d'accordo, zero quando lo sono.
 */

/**
 * L'impronta di una delega per confrontare le due viste: CHI è, e se ha smesso di lavorare.
 * ⛔ Lo stato entra nell'impronta e non solo l'id: il difetto gemello dei concorrenti (codex
 *   #38478) è una card che resta «In corso» per ore su una delega già finita — stessa divergenza,
 *   verso opposto. `conclusa` e `interrotta` sono gli stessi due campi in tutt'e due le rotte
 *   (verificato sul banco l'11/09: per `37e10d21…` entrambe dicono `conclusa:false,
 *   interrotta:true`), quindi il confronto non può rilevare una differenza che non c'è — che
 *   sarebbe una rilettura a vuoto ogni 15 secondi, per sempre.
 */
function improntaDelega(riga) {
  return `${riga?.sessionId ?? ''}|${riga?.conclusa === true ? 1 : 0}|${riga?.interrotta === true ? 1 : 0}`;
}

/**
 * Le due viste sono d'accordo sulle deleghe della sessione aperta?
 *
 * @param {object} dati
 * @param {Array<object>} dati.elenco lo snapshot di `GET /api/v1/sessions` che la barra ha appena letto
 * @param {string|null} dati.sessioneCorrente la sessione aperta in chat
 * @param {Array<object>} dati.figli le deleghe che la scheda sta mostrando (ultima risposta di `…/children`)
 * @returns {boolean} true quando la scheda va riletta: lo snapshot la smentisce
 */
export function schedaAgentiDaRileggere({ elenco = [], sessioneCorrente = null, figli = [] } = {}) {
  if (!sessioneCorrente) return false; // senza una sessione aperta non c'è una scheda di cui dire niente
  const righe = Array.isArray(elenco) ? elenco.filter(Boolean) : [];
  /*
   * ⛔ AL CONTRARIO, la guardia che conta: se lo snapshot non nomina nemmeno la sessione APERTA,
   *   quello snapshot non sa niente di lei (elenco filtrato, risposta parziale, sessione appena
   *   creata e non ancora nell'indice). Senza questa riga un elenco incompleto farebbe rileggere
   *   `/children` per far sparire card VERE: cioè BC-18 al rovescio, e a pagarlo sarebbe la foto
   *   giusta invece di quella sbagliata.
   */
  if (!righe.some((s) => s.sessionId === sessioneCorrente)) return false;
  const dallaBarra = new Set(righe.filter((s) => s.padreId === sessioneCorrente).map(improntaDelega));
  const dallaScheda = new Set((Array.isArray(figli) ? figli.filter(Boolean) : []).map(improntaDelega));
  if (dallaBarra.size !== dallaScheda.size) return true;
  for (const impronta of dallaBarra) if (!dallaScheda.has(impronta)) return true;
  return false;
}

// ⛔ 06/9, T05-D3: «interrotta» PRIMA di «in corso» — un figlio che nessuno sta più eseguendo non è vivo.
/*
 * L3-15 (13/10/2026, foto del 4174 sullo stesso gruppo: il pannello Agenti «5 di 6 terminati», il diagramma «6 di 6 terminati»).
 *   Erano DUE definizioni di «terminato»: qui contava solo la riuscita (`statoDelega === 'conclusa'`, che per giunta include un
 *   esito incerto), il diagramma conta ogni stato finale — riuscito, fallito, fermato — e lascia fuori l'incerto, che aspetta una
 *   verifica (`run-dalle-deleghe.js`, `TERMINALI` e `ATTENZIONE`). «Terminati» è la parola del diagramma e vale lì: un agente
 *   fallito o fermato è terminato. Ciò che il pannello voleva dire in più (non tutti sono andati bene) lo dice ora come il
 *   diagramma: «· N da controllare».
 * ⛔ Lo stato si legge con `statoDelPasso` del diagramma (un posto solo); i due insiemi sono quelli del diagramma, importati, e
 *   `tests/unit/l3-15-terminati-pannello-e-diagramma.test.mjs` tiene uguali i due conti su ogni combinazione di stati.
 */
export function contoDellaRichiesta(agenti = []) {
  const stati = agenti.map((a) => statoDelPasso(a));
  return { totale: stati.length, terminati: stati.filter((s) => PASSO_TERMINATO.has(s)).length, daControllare: stati.filter((s) => PASSO_DA_CONTROLLARE.has(s)).length };
}
/*
 * ⛔ 21/10/2026 (revisione di L3-15, S4): il badge di ogni scheda e il filtro leggevano una regola LORO, diversa da `statoDelPasso`
 *   del diagramma e del conto qui sopra. Due casi veri in cui il pannello contraddiceva sé stesso: un esito INCERTO («Conclusa»
 *   verde, mentre il conto diceva «1 da guardare») e un verdetto di delega fallito con il giro finito bene (`ultimoEsito:
 *   'successo'`, `esitoDelega: 'fallito'`, `subagent-orchestrator.mjs:810`): badge «Conclusa», filtro «Errori» che non lo trovava.
 *   Ora lo stato del pannello DERIVA da `statoDelPasso`, un posto solo, come Hermes («the ONE primitive the sidebar row, the pane
 *   tabs, and the session switcher render, so a session's status can never disagree between surfaces», `apps/desktop/src/app/
 *   chat/session-status-dot.tsx:117-121`). L'incerto si chiama come nel diagramma («Da verificare», tono d'errore come lì,
 *   `grafo/comuni.js:34`) e sta nel filtro «Errori», che nel diagramma raccoglie fallito e incerto (`comuni.js:76`).
 *   Restano del pannello solo due distinzioni che il diagramma non fa: in pausa contro in attesa di te (tutti e due
 *   `waiting_human`), e «non disponibile» quando la scheda non dice nemmeno se il giro è chiuso.
 */
function statoDelega(a) {
  const passo = statoDelPasso(a ?? {});
  if (passo === 'cancelled') return 'interrotta';
  if (passo === 'waiting_human') return a?.esitoDelega === 'in-pausa' || a?.motivoChiusura === 'in-pausa' ? 'in-pausa' : 'attesa';
  if (a?.conclusa !== true && a?.conclusa !== false) return 'ignoto';
  return { failed: 'fallita', uncertain: 'incerta', succeeded: 'conclusa' }[passo] ?? 'in-corso';
}
function etichettaDelega(a) { return tr({ 'in-pausa': 'processi.agents.statePaused', interrotta: 'processi.agents.stateStopped', 'in-corso': 'processi.agents.stateRunning', fallita: 'processi.agents.stateFailed', incerta: 'agenti.stepState.toVerify', conclusa: 'processi.agents.stateDone', attesa: 'processi.agents.stateWaiting', ignoto: 'agenti.delegations.statusUnavailable' }[statoDelega(a)]); }
/** Il filtro «Errori» raccoglie fallito e incerto, come nel diagramma (`grafo/comuni.js:76`). */
export const agenteNelFiltro = (a, valore) => valore === 'tutti' || statoDelega(a) === valore || (valore === 'fallita' && statoDelega(a) === 'incerta');

/*
 * ⛔⛔ I DUE NUMERI DELLE SCHEDE — owner, 20/09/2026: «badge counter in tempo reale in sidebar
 *   destra tab agenti (badge numero di agenti attivi) e processi (numero processi attivi)».
 *
 *   Stanno QUI, accanto ai criteri, e non nel monolite che li scrive a schermo: il criterio di «che
 *   cosa è attivo» deve esistere in **un posto solo**, o il badge e la lista che si apre cliccandolo
 *   finiscono per dire due cose diverse — ed è la forma peggiore, perché sembrano d'accordo.
 *
 *   · **Agenti**: `in-corso` e basta, che è **lo stesso valore del filtro «Attivi» della scheda**
 *     (`inspector.js`, i sette filtri). `attesa` — un figlio fermo in attesa di un'approvazione — è
 *     un filtro **separato** e resta fuori: contarlo qui farebbe dire al badge un numero che il
 *     filtro «Attivi» non mostra.
 *   · **Processi**: `STATI_PROCESSO[stato].vivo`, che è già il criterio usato dall'indicatore di
 *     stallo più sotto in questo file (`in-coda | in-avvio | in-corso | in-attesa`).
 *
 *   Ritornano un intero, mai `null`: «zero attivi» è un numero vero, e chi scrive il badge sa che
 *   **a zero il badge non si disegna** (è la regola del componente canonico, `topbar.js`).
 */
/*
 * ⛔ LO STATO DI UN PROCESSO, NORMALIZZATO IN UN POSTO SOLO.
 *   `datiProcesso` lo faceva già per conto suo (`ok` → riuscito, `errore` → fallito, qualunque cosa
 *   di ignoto → in-corso) e il **contatore dei processi vivi** leggeva lo stato GREZZO: con uno stato
 *   non canonico il badge non avrebbe contato una riga che la lista mostra VIVA, cioè i due numeri
 *   che devono dirsi d'accordo potevano divergere. L'ha fatto notare il revisore avversario il
 *   20/09/2026: è un rischio latente (sul percorso vero gli stati sono canonici) e si chiude così,
 *   facendo leggere a entrambi la stessa funzione invece di ripetere la stessa regola due volte.
 */
export function statoProcesso(p = {}) {
  return STATI_PROCESSO[p?.stato] ? p.stato : (p?.stato === 'ok' ? 'riuscito' : p?.stato === 'errore' ? 'fallito' : 'in-corso');
}

/* ⭐ Owner 29/10/2026 sera (opzione consigliata, parità col telefono): il numero accanto ad «Agenti» conta TUTTI gli agenti vivi —
   né conclusi né interrotti, COMPRESI quelli che aspettano un permesso: lo stesso insieme che lo Stop ferma. Supera la regola del
   20/09 qui sotto (solo `in-corso`); il pallino ambra per chi aspetta te resta (`contoAgenti`, pannello/agenti.js). Una delega in
   pausa o senza stato noto non è contata. */
const AGENTI_VIVI = new Set(['in-corso', 'attesa']);
export function contaAgentiAttivi(agenti = []) {
  return (Array.isArray(agenti) ? agenti : []).filter((a) => AGENTI_VIVI.has(statoDelega(a))).length;
}
/*
 * ⛔ A6 (07/10/2026) — il badge conta ciò che GIRA: fuori `in-consenso` (un comando che aspetta il consenso non è ancora
 *   partito; Hermes tiene nel registro solo i processi avviati, vedi `STATI_PROCESSO['in-consenso']`), e ogni `id` una
 *   volta sola, come la lista che si apre cliccandolo (`scheda.righe` è una Map per id): un doppione lato client gonfiava
 *   il numero senza mostrare una riga in più.
 */
export function contaProcessiAttivi(processi = []) {
  const vivi = new Set();
  for (const p of Array.isArray(processi) ? processi : []) {
    const stato = statoProcesso(p);
    if (stato !== 'in-consenso' && STATI_PROCESSO[stato]?.vivo === true) vivi.add(p?.id ?? p);
  }
  return vivi.size;
}
function oraBreve(iso) {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? '—' : t.toLocaleTimeString(localeOra(), { hour: '2-digit', minute: '2-digit' });
}
function tronca(t, n) { const s = String(t || '').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; }

/*
 * ⛔⛔ IL VESTITO DELLE RIGHE DEL DETTAGLIO DI UN PROCESSO — UNA VOLTA SOLA.
 *   Il dettaglio si riempie da **due** punti: quando si apre (qui sotto) e quando si riapre dopo
 *   essere cambiato mentre era chiuso (`riga.dettaglioSporco`). Passando `classiValore` a uno solo
 *   dei due, il valore lungo perderebbe la sua classe nella seconda strada — e sarebbe un difetto
 *   che si vede **solo** se il dettaglio cambia da chiuso, cioè quasi mai: il posto giusto per
 *   questo vestito è una costante, non una riga da ricordare in due punti.
 */
const CLASSI_DETTAGLIO_PROCESSO = (r) => (r[2] === 'lungo' ? 'talos-kv__v--lungo' : '');

/*
 * ⛔⛔ A16 (bugfixer, 08/10/2026) — UNA RIGA UGUALE NON SI RIFÀ, E L'A-CAPO SE NE VA CON LA SUA RIGA.
 *   Prima `riempiCard` toglieva tutte le `.talos-kv` e le ricreava a ogni disegno della colonna (fino a uno per
 *   fotogramma durante una risposta), e l'a-capo che metteva davanti a ciascuna NON lo toglieva mai: misurato sul 4174 in
 *   sola lettura, l'Indice dei giri di una sessione da 12 righe aveva 68 nodi di testo all'apertura, 152 dopo un cambio di
 *   sessione e ritorno, 234 dopo il secondo. Con l'indice completo di una chat da 1000 giri (2.000 righe) rifare tutto a
 *   ogni fotogramma non sarebbe stato possibile.
 * ⇒ Le righe si riconciliano per POSIZIONE, con la loro firma (chiave · valore · classe): uguale = si tiene il nodo,
 *   diversa = si sostituisce quella riga sola, in più = si aggiunge, in meno = si toglie insieme al SUO a-capo. È la
 *   riconciliazione per chiave delle librerie di interfaccia, fatta a mano perché questo file non ha dipendenze: qui la
 *   chiave è la posizione, perché le liste della colonna crescono in coda e cambiano in fondo (l'ultimo giro).
 * ⛔ Se qualcun altro ha toccato le righe (un nodo nostro non è più figlio della card), si rifà tutto da capo: meglio un
 *   disegno intero che un ordine sbagliato.
 */
const RIGHE_DELLA_CARD = new WeakMap(); // card → [{ acapo, riga, firma }], nell'ordine in cui stanno nella card

/** C1 (10/10/2026): i dettagli minimi della card COMPRESSA, nella sua testata (owner: «compresse di default con dettagli minimi»). */
function scriviAnteprima(card, testo) {
  const n = card?.querySelector('[data-anteprima]');
  if (n && n.textContent !== testo) n.textContent = testo;
}

/** C1 (10/10/2026): l'anteprima della card «Compattazioni»: quante, e quando l'ultima. */
export function anteprimaCompattazioni({ motore = null, legacy = null } = {}) {
  const c = compattazioniDellaConversazione({ motore, legacy });
  // come le righe (`righeCompattazioni`): nessuna sorgente detta = nessuna compattazione vista, non «—» (foto della card scorsa)
  if (!c || c.numero === 0) return tr('processi.inspector.compactionsNonePreview');
  return c.ultimaAl ? `${c.numero} · ${dataEOraBreve(c.ultimaAl)}` : String(c.numero);
}

/** C1 (10/10/2026): la barra delle categorie (la stessa `.talos-contesto` delle Impostazioni) e la frase del perché, in fondo. */
function disegnaBarraEPerche(d, card, f) {
  if (!card) return;
  const barra = card.querySelector('#contestoSchedaBarra');
  const fette = Array.isArray(f?.fette) ? f.fette : [];
  if (barra) {
    barra.hidden = fette.length === 0;
    barra.replaceChildren(...fette.map((v) => { const s = d.createElement('span'); s.className = `talos-contesto__fetta talos-contesto__fetta--${v.id}`; s.dataset.fetta = v.id; s.style.width = `${Math.max(0, Math.min(100, v.percentuale))}%`; return s; }));
    if (f?.perche) barra.setAttribute('aria-label', f.perche); else barra.removeAttribute('aria-label');
  }
  let perche = card.querySelector('[data-contesto-perche]');
  if (!f?.perche) { perche?.remove(); return; }
  if (!perche) { perche = d.createElement('p'); perche.className = 'talos-inspector__hint'; perche.dataset.contestoPerche = ''; }
  perche.textContent = f.perche;
  card.append(perche); // sempre in fondo: le righe di `riempiCard` si accodano
}

function riempiCard(d, card, righe, { classiValore = () => '' } = {}) {
  if (!card) return;
  let vecchie = RIGHE_DELLA_CARD.get(card) || null;
  if (!vecchie || !vecchie.every((v) => v.riga.parentNode === card && v.acapo.parentNode === card)) {
    for (const v of vecchie || []) { v.acapo.remove(); v.riga.remove(); }
    for (const n of [...card.querySelectorAll('.talos-kv')]) n.remove(); // le righe dimostrative del mockup, la prima volta
    vecchie = [];
  }
  const nuove = [];
  // gli a-capo fra le righe sono quelli del sorgente del mockup: le PAROLE del cancello li vedono come spazi
  for (const [i, r] of righe.entries()) {
    const classe = classiValore(r);
    const firma = `${r[0]}\u0000${r[1]}\u0000${classe}`;
    const vecchia = vecchie[i];
    if (vecchia && vecchia.firma === firma) { nuove.push(vecchia); continue; }
    const rigaKv = kv(d, r[0], r[1], classe);
    if (vecchia) {
      vecchia.riga.replaceWith(rigaKv);
      nuove.push({ acapo: vecchia.acapo, riga: rigaKv, firma });
    } else {
      const acapo = d.createTextNode('\n');
      card.append(acapo, rigaKv);
      nuove.push({ acapo, riga: rigaKv, firma });
    }
    /* ⛔ 04/10/2026, BUG-B — il VALORE LUNGO prende sei righe e poi si ferma: qui gli si appicica
       accanto la porta d'uscita. Il bottone è FUORI dal valore clippato (è figlio della riga kv),
       altrimenti verrebbe tagliato con lui. `talos-kv__v--lungo` la mette solo
       `CLASSI_DETTAGLIO_PROCESSO`, cioè solo nel dettaglio di un processo: le altre card della
       colonna non ne hanno, e restano identiche a prima. */
    const valore = rigaKv.querySelector('.talos-kv__v--lungo');
    if (valore) {
      registraTaglio(valore, d, rigaKv, () => {
        valore.dataset.aperto = valore.dataset.aperto === 'si' ? 'no' : 'si';
        aggiornaPulsanteMostra(valore);
      });
      aggiornaPulsanteMostra(valore);
    }
  }
  for (const v of vecchie.slice(righe.length)) { v.acapo.remove(); v.riga.remove(); }
  RIGHE_DELLA_CARD.set(card, nuove);
}

/**
 * Riscrive tutta la colonna. `dati` = { titolo, contesto, usage, finestra, ripartizione, giri, file, processi, agenti }.
 * Le card si trovano per ordine nel pannello Contesto: Ambiente · Finestra · Indice dei giri (come nel mockup).
 */
/**
 * ⛔⛔ 16/09, P0-E — UNA SCHEDA NASCOSTA NON SI DISEGNA, si segna SPORCA.
 *
 * Le quattro schede della colonna esistono tutte nel DOM e tre su quattro sono `hidden`: fino a
 * oggi si ridisegnavano tutte e quattro a ogni sincronizzazione, cioè tre quarti del lavoro
 * finivano dietro un `hidden`. Qui si salta quella nascosta e si ricorda che è rimasta indietro;
 * quando si apre, si ridisegna con gli ultimi dati.
 *
 * ⛔ LA PRIMA VOLTA SI DISEGNA COMUNQUE, anche se nascosta: nel `index.template.html` le schede
 *   nascono coi valori DIMOSTRATIVI del mockup («node --test tests/*.test.mjs», quattro processi
 *   che non esistono). Saltare anche la prima passata li lascerebbe a schermo fino al primo clic:
 *   sarebbe la cura che rimette il difetto che B2 aveva tolto il 06/09.
 */
function schedaDaSaltare(inspector, rail, chiave) {
  /*
   * ⛔ Una scheda che NON ESISTE non si «salta»: non c'è niente da saltare, e chi chiama ha già le
   *   sue guardie sui nodi mancanti (`riempiCard` esce se la card è nulla, `disegnaProcessi` pure).
   *   La prima stesura rispondeva `true` qui, e ha fatto cadere `BC48-UI-DOM` — un inspector finto
   *   senza `#railContesto` ma CON le sue card smetteva di essere riempito. Il finto era legittimo:
   *   ero io a far dipendere il disegno delle card dalla presenza del loro contenitore.
   */
  if (!rail) return false;
  if (!inspector.__schedeDisegnate) inspector.__schedeDisegnate = new Set();
  if (!inspector.__schedeSporche) inspector.__schedeSporche = new Set();
  if (rail.hidden === true && inspector.__schedeDisegnate.has(chiave)) { inspector.__schedeSporche.add(chiave); return true; }
  inspector.__schedeDisegnate.add(chiave);
  inspector.__schedeSporche.delete(chiave);
  return false;
}

/**
 * Un solo ascoltatore sulla barra delle schede: quando se ne apre una rimasta indietro, si
 * ridisegna con gli ultimi dati. ⛔ Si aggancia UNA VOLTA SOLA (`__gancioSchede`): questa funzione
 * gira a ogni sincronizzazione, e senza la guardia accumulerebbe un ascoltatore per evento.
 */
function collegaRidisegnoSchede(inspector, d) {
  if (inspector.__gancioSchede) return;
  const tabs = inspector.querySelector('#railTabs');
  if (!tabs || typeof tabs.addEventListener !== 'function') return;
  inspector.__gancioSchede = true;
  const risveglia = () => {
    if (!inspector.__schedeSporche?.size) return;
    /* Il cambio di scheda scrive `hidden` DOPO il gesto: si guarda al giro seguente. */
    const ora = () => aggiornaInspector(inspector, inspector.__ultimiDati || {}, { document: d });
    if (typeof globalThis.requestAnimationFrame === 'function') globalThis.requestAnimationFrame(ora);
    else ora();
  };
  tabs.addEventListener('click', risveglia);
  tabs.addEventListener('keyup', risveglia);
}

export function aggiornaInspector(inspector, dati = {}, { document: d = globalThis.document } = {}) {
  if (!inspector) return;
  inspector.__ultimiDati = dati;
  collegaRidisegnoSchede(inspector, d);
  /*
   * ⛔ 18/09/2026 — QUI C'ERA il riempimento del titolo nella testata della colonna
   * (`inspector.querySelector('.talos-inspector__head h2')`). La testata è stata rimossa su ordine
   * dell'owner: la query rendeva `null` e il ramo non si accendeva più — codice morto che sembrava
   * vivo. Il titolo della sessione vive dove serve: nella testata della CHAT e nella riga scelta.
   */
  /* ⭐ Pannello v2 (owner 29/10/2026, MAPPA §0.3): con la scheda nuova passata dall'app la disegna `pannello/contesto.js` al posto delle
     card (la card «Ambiente» è passata alla scheda Git, «Dettagli del repository», decisione owner 1); senza, le card di prima. */
  const railContesto = inspector.querySelector('#railContesto');
  if (railContesto && dati.pannello?.contesto && !schedaDaSaltare(inspector, railContesto, 'contesto')) {
    /* ⛔ Niente perso (MAPPA §0, coordinatore 29/10): le righe di oggi delle card «Finestra del contesto» (in uso misurato o stimato,
       prima della compattazione, riuso della cache, il PERCHÉ del limite) e «Compattazioni» (l'ultima, dopo l'ultima, le tue richieste
       alla lettera, i fatti protetti, l'indice tenuto, il livello 1 di questa richiesta) vanno nella scheda v2 in due pieghe chiuse,
       con le stesse funzioni e le stesse parole. */
    const sc = dati.schedaContesto ?? null;
    const limite = limiteCheAgisce({ budget: sc?.budget ?? null, politica: sc?.politica ?? null });
    const f = righeFinestraSulLimite({ usage: dati.usage, ripartizione: sc?.ripartizione ?? null, limite, cacheSessione: dati.cacheSessione, storiaInCaricamento: dati.storiaInCaricamento === true })
      ?? righeFinestra(dati.usage, dati.finestra, dati.ripartizione, dati.cacheSessione, { storiaInCaricamento: dati.storiaInCaricamento === true });
    const dettagli = {
      finestra: Array.isArray(f?.righe) ? f.righe : [], perche: f?.perche || '',
      compattazioni: righeCompattazioni({ motore: sc?.motore ?? null, legacy: sc?.legacy ?? null, recordLegacy: sc?.recordLegacy ?? null, level1: sc?.level1 ?? null, richiestaVista: Boolean(sc?.ripartizione) }),
    };
    disegnaContestoV2(railContesto, { ...(dati.pannello.contesto.dati ?? {}), dettagli }, dati.pannello.contesto.azioni ?? {});
  } else if (!dati.pannello?.contesto && !schedaDaSaltare(inspector, railContesto, 'contesto')) {
    const cards = inspector.querySelectorAll('#railContesto [data-c="InspectorCard"], #railContesto [data-c="TurnIndex"]');
    const [ambiente, finestra, indice] = cards;
    riempiCard(d, ambiente, righeAmbiente(dati.contesto));
    scriviAnteprima(ambiente, dati.contesto?.branch || ''); // senza ramo niente: un «—» accanto all'icona sembrava un difetto (foto)
    /* C1 (owner 10/10/2026): sul limite che AGISCE quando una sorgente l'ha detto (budget del motore o politica del legacy), con le
       categorie della richiesta vera; altrimenti la forma di prima, che non promette un limite che non conosce. */
    const sc = dati.schedaContesto ?? null;
    const limite = limiteCheAgisce({ budget: sc?.budget ?? null, politica: sc?.politica ?? null });
    const f = righeFinestraSulLimite({ usage: dati.usage, ripartizione: sc?.ripartizione ?? null, limite, cacheSessione: dati.cacheSessione, storiaInCaricamento: dati.storiaInCaricamento === true })
      ?? righeFinestra(dati.usage, dati.finestra, dati.ripartizione, dati.cacheSessione, { storiaInCaricamento: dati.storiaInCaricamento === true });
    if (finestra) { const testa = finestra.querySelector('.talos-inspector-card__head > span'); if (testa) testa.textContent = f.titoloDestra; }
    scriviAnteprima(finestra, f.anteprima ?? '—');
    riempiCard(d, finestra, f.righe, { classiValore: (r) => (r[2] === 'stima' ? 'talos-measure--estimate' : r[2] === 'a-capo' ? 'talos-kv__v--a-capo' : '') });
    disegnaBarraEPerche(d, finestra, f);
    const compattazioni = inspector.querySelector('#contestoCompattazioni');
    scriviAnteprima(compattazioni, anteprimaCompattazioni({ motore: sc?.motore ?? null, legacy: sc?.legacy ?? null }));
    if (compattazioni) riempiCard(d, compattazioni, righeCompattazioni({ motore: sc?.motore ?? null, legacy: sc?.legacy ?? null, recordLegacy: sc?.recordLegacy ?? null, level1: sc?.level1 ?? null, richiestaVista: Boolean(sc?.ripartizione) }), { classiValore: (r) => (r[2] === 'a-capo' ? 'talos-kv__v--a-capo' : '') });
    const giri = righeGiri(dati.giri);
    /* ⛔ A1-bis (07/10/2026): durante la storia l'indice è vuoto perché i giri NON SONO ANCORA ARRIVATI, non perché non ce
       ne sono — «Nessun giro ancora» su una sessione da 1363 giri era una frase falsa a schermo per ~14 s. Si dice la
       stessa cosa del velo della chat, con la stessa chiave. */
    const indiceVuoto = dati.storiaInCaricamento === true ? tr('app.sessions.openingHistory') : tr('processi.inspector.turnsNone');
    // durante la storia il numero è quello di un invio intermedio del replay (A1-bis 5): si tace, come faceva la pillola
    const invio = dati.storiaInCaricamento === true ? null : rigaDellInvio(dati.invio ?? {});
    const righeIndice = giri.length ? giri : [[indiceVuoto, '—']];
    riempiCard(d, indice, invio ? [invio, ...righeIndice] : righeIndice, { classiValore: (r) => (r[2] === 'accent' ? 'talos-kv__v--accent' : r[2] === 'invio-vicino' ? 'talos-kv__v--avviso' : '') });
    const anteprima = giri.length ? anteprimaIndiceGiri(dati.giri) : dati.storiaInCaricamento === true ? '…' : '—';
    // la card nasce compressa: vicino al tetto l'avviso deve vedersi anche da chiusa, nella sua testata
    scriviAnteprima(indice, invio?.[2] === 'invio-vicino' ? `${invio[0]} ${invio[1]} · ${anteprima}` : anteprima);
  }
  if (!schedaDaSaltare(inspector, inspector.querySelector('#railFile'), 'file')) {
    const fileCard = inspector.querySelector('#railFile [data-c="InspectorCard"]');
    const file = righeFile(dati.file);
    riempiCard(d, fileCard, file.length ? file : [[tr('processi.inspector.filesNone'), '—']], { classiValore: (r) => (r[1].startsWith('+') ? 'talos-diff-num--plus' : '') });
  }
  const agenti = inspector.querySelector('#railAgenti');
  /* ⛔ Quando una conversazione figlia è aperta, `#railAgenti` è `hidden` per scelta di chi l'ha
     aperta (il pannello vive come suo FRATELLO): la scheda resta sporca, e `chiudiConversazioneFiglia`
     rimette `hidden = false` e richiama la sincronizzazione — l'elenco si ridisegna lì.
     ⭐ F3-50 (25/09/2026), decisione owner D30: con un workflow la scheda è del rail v2 (`rail-workflow.js`, montato da
     `legacy/app.js`), che la aggiorna da sé; qui non si ridisegnano le deleghe classiche sopra di lui. */
  const deleghe = inspector.querySelector('#railDeleghe') || agenti;
  if (agenti && (!dati.agentiDelWorkflow || deleghe !== agenti) && !schedaDaSaltare(inspector, agenti, 'agenti')) {
    /* ⭐ Pannello v2 (owner 29/10/2026): quando l'app passa la scheda Agenti nuova la disegna `pannello/agenti.js` (variante A del
       27/10, conferma di «Ferma» nella riga, «Rispondi» alla carta in chat); senza, il disegno di prima (chi chiama da solo). */
    if (dati.pannello?.agenti) disegnaAgentiV2(deleghe, dati.pannello.agenti.dati ?? {}, dati.pannello.agenti.azioni ?? {});
    else disegnaAgenti(d, deleghe, dati.agenti, dati.azioniAgenti || {});
  }
  const processi = inspector.querySelector('#railProcessi');
  if (schedaDaSaltare(inspector, processi, 'processi')) return;
  /*
   * ⛔ 16/09, P0-E punto 9 — qui c'erano un `replaceChildren()` e un `for` che ricostruiva TUTTE
   *   le card a ogni sincronizzazione (e la sincronizzazione arriva da 34 punti di `legacy/app.js`).
   *   Ora la scheda si aggiorna PER RIGA: `disegnaProcessi` tiene la mappa `toolCallId → nodo`,
   *   inserisce le righe nuove, aggiorna in loco quelle che cambiano e toglie quelle sparite.
   *   Selezione, filtro, dettaglio aperto e scorrimento sopravvivono a un evento nuovo.
   */
  /* ⭐ Pannello v2 (owner 29/10/2026): con la scheda nuova passata dall'app la disegna `pannello/processi.js` (ridisegno intero che
     conserva scorrimento, fuoco, righe aperte e ricerca; coalescato su un fotogramma come qui sopra); senza, quella di prima. */
  if (processi && dati.pannello?.processi) disegnaProcessiV2(processi, dati.pannello.processi.dati ?? {}, dati.pannello.processi.azioni ?? {});
  else if (processi) disegnaProcessi(d, processi, Array.isArray(dati.processi) ? dati.processi : [], { ...(dati.azioniProcessi ? { azioni: dati.azioniProcessi } : {}), risorse: dati.risorseProcessi ?? null });
}

/** I processi dagli eventi degli attrezzi del monolite (`eventiAttrezzi`), con i tempi misurati alla ricezione. */
export function comandoDagliArgomenti(testo = '') {
  try { const a = JSON.parse(testo); return String(a.command ?? a.comando ?? a.cmd ?? a.script ?? '').trim(); } catch { return String(testo || '').trim(); }
}
/**
 * La descrizione in parole che il modello è tenuto a mandare insieme al comando.
 *
 * ⛔ Non è un'invenzione: lo schema dell'attrezzo `shell` (`talosHarness.mjs:1692`) chiede
 *   `descrizione` — «a short, active-voice description of what this command does, shown to the
 *   user in place of the raw command» — e il dispatcher non la legge mai: passa intera dentro
 *   `argomenti` fino a `ToolCallArgs`, «dove chi consuma decide se e come mostrarla». Fino a oggi
 *   nessuno la consumava. È opzionale: quando non arriva, la riga del dettaglio dice «—».
 * ⛔ Finché il JSON è a metà `JSON.parse` lancia: si risponde stringa vuota, mai un pezzo di
 *   JSON a schermo (regola owner 04/09, niente testo tecnico nella UI).
 */
export function descrizioneDagliArgomenti(testo = '') {
  try { const a = JSON.parse(testo); return String(a.descrizione ?? a.description ?? '').trim(); } catch { return ''; }
}
/*
 * ⛔⛔ 17/09, OSS-2 — `prova` MANCAVA fra i comandi, ed è il più lungo di una sessione: la suite
 *   gira per minuti e nella scheda «Processi» non compariva nessuna riga. La sua famiglia è
 *   dichiarata qui e non dedotta dal testo, perché il comando può non esserci affatto (lo schema di
 *   `prova` non ha argomenti obbligatori: `talosHarness.mjs:1655`).
 */
const FAMIGLIA_DELL_ATTREZZO = Object.freeze({ prova: 'test' });

/*
 * ⛔⛔⛔ 17/09, OSS-1 — LA RISOLUZIONE DEL RIPIEGO, e come l'ho trovata.
 *
 * Il ripiego sulla durata è la differenza fra i due tempi di ARRIVO. Quella differenza non misura
 * il comando: misura il trasporto. La prova end-to-end me l'ha mostrato dando DUE RISPOSTE DIVERSE
 * agli stessi eventi — nel tema scuro la riga di una `prova` RIFIUTATA (`exit 127`, nessun
 * `durataMs` dal server, cioè un comando MAI ESEGUITO) diceva «<0,1 s · uscita 127», nel tema
 * chiaro diceva solo «uscita 127». Un millisecondo di scarto fra due `Date.now()` dentro lo stesso
 * giro di eventi, e una riga dichiarava una durata per qualcosa che non è mai partito.
 *
 * ⇒ È la forma nuova dello stesso difetto del replay: un numero letto oltre la risoluzione dello
 *   strumento. Sotto questa soglia il ripiego NON sa niente, e lo dice tacendo.
 * ⛔ La soglia vale SOLO per il ripiego. Un `durataMs` dichiarato dal server è misurato dove il
 *   comando è girato davvero: 40 ms sono 40 ms, e si mostrano come «<0,1 s».
 * ⭐ E l'ho preso solo perché DUE MISURE NON TORNAVANO fra loro — la stessa cosa detta in due modi
 *   dalla stessa suite nello stesso minuto. Un'esecuzione sola sarebbe stata verde e muta.
 */
const RISOLUZIONE_ARRIVI_MS = 100;

/** Gli attrezzi che diventano una riga dei Processi (un posto solo: li usa anche `app.js` per sapere quando ridisegnare). */
export const NOMI_COMANDO = Object.freeze(['shell', 'bash', 'esegui', 'comando', 'terminal', 'prova']);
export function processiDagliEventi(eventi = [], { adesso = Date.now(), nomiComando = NOMI_COMANDO, giroCorrente = null, giroVivo = null, sfondiNonSeguitiFinoA = null } = {}) {
  const avviati = new Map();
  const argomenti = new Map();
  const richiesteDiConsenso = new Map(); // requestId → toolCallId: `ApprovalResolved` porta solo il primo
  const lista = [];
  /* ⛔ A5 R2 (08/10/2026, review desktop) — un evento già visto (stessa `_sequenza`) si salta. Senza, un blocco intero arrivato
     due volte (rigiocata sovrapposta al vivo: avvio + argomenti con le stesse sequenze) dava, con la sola guardia per id, una riga
     col JSON degli argomenti raddoppiato. App.js filtra già a monte; qui vale anche per chi chiama la funzione da sé. */
  const sequenzeViste = new Set();
  /* ⛔ A6-bis R2 (G1, review di talos desktop): l'uscita di uno sfondato può arrivare PRIMA del suo risultato «in sfondo» — il
     kernel aggancia l'uscita subito, e fra lì e il `ToolCallResult` ci sono attese vere (gancio post_tool_call, cattura del
     contesto). Il giornale conserva quell'ordine. Un'uscita per una riga non ancora chiusa si TIENE qui e si applica quando il
     suo risultato la porta in sfondo; un risultato in primo piano la ignora (il suo esito è già quello vero). */
  const usciteAnticipate = new Map();
  /* C1 (owner 10/10/2026, «Sì, resta tolta»): i comandi tolti dalla scheda (`talos.processo-tolto`, durevole). La riga resta nei
     dati con `tolto: true` — la scheda Processi la salta (`legacy/app.js`), le schede «Agente» del terminale no: lì è l'output. */
  const tolti = new Set();
  /* Owner 17/10/2026 («Adottarli come Hermes, con "Ferma"»): i comandi in sottofondo del server di prima ripresi da un server
     successivo (`talos.sfondo-adottato`): toolCallId → { sequenza, pid }. Vale solo l'adozione del server di ADESSO (sotto). */
  const adottati = new Map();
  /* ⛔ Taccuino (08/10/2026): la DURATA di uno sfondato è quella del processo, dall'avvio all'uscita vera (Hermes: `started_at` e
     `exited_at`, `tools/process_registry.py:533-536`). Quella del risultato «in sfondo» (0,2 s, misurato sulla 4176 per un
     comando di 8 s) è il tempo della CHIAMATA fino allo sfondamento: detta come durata, era falsa. Un orologio che va indietro
     (avvio dopo la fine) non dà una durata. */
  /* ⛔ C06 (bugfixer, 10/10/2026, prova dal vivo sul 4174) — uno sfondato FERMATO DALLA PERSONA dalla scheda Processi usciva
     «Non riuscito · uscita 1»: su Windows la chiusura forzata dell'albero dà codice 1 (Chromium `base/process/kill.h`, letto il
     10/10/2026: «exit code used by the Windows task manager when it kills a process»), e il codice vinceva. Come Hermes
     (`tools/process_registry.py:636-644`, `mark_exited`: «A kill that raced the observer already recorded its own exit_code/reason;
     never overwrite it»), l'arresto della persona vince sul codice osservato: «Annullato» come il primo piano fermato (130/143),
     e nessun codice, perché quello di una chiusura forzata dice la piattaforma, non il comando. Claude Code ha lo stesso difetto
     aperto (issue 20192 e 62297, un kill voluto riportato «failed»). */
  const chiudiSfondo = (p, e) => {
    if (e.fermatoDallaPersona === true) {
      p.stato = 'annullato';
      p.uscita = null;
    } else if (e.esitoIgnoto === true) { // owner 17/10: un ripreso uscito da solo — nessun codice raccolto, nessun esito inventato
      p.stato = 'finito-ignoto';
      p.uscita = null;
    } else {
      p.stato = e.esito === 'riuscito' ? 'riuscito' : e.esito === 'fallito' ? 'fallito' : 'ucciso';
      p.uscita = Number.isSafeInteger(e.codice) ? e.codice : null;
    }
    p.durataSfondoMs = Number.isFinite(e.finitoAlle) && Number.isFinite(p.avviatoA) && e.finitoAlle >= p.avviatoA ? e.finitoAlle - p.avviatoA : null;
    p.durataMs = p.durataSfondoMs;
  };
  for (const e of eventi) {
    if (Number.isFinite(e?._sequenza)) {
      /* 13/11/2026 (cura dell'affitto compromesso, i lettori): la chiave è numero + tipo + id: un doppio del giornale (un altro processo,
         lo stesso numero) è un'altra riga, la stessa rigiocata no */
      const chiave = `${e._sequenza}|${e.type ?? ''}|${e.name ?? ''}|${e.toolCallId ?? e.messageId ?? e.runId ?? ''}`;
      if (sequenzeViste.has(chiave)) continue;
      sequenzeViste.add(chiave);
    }
    /*
     * ⛔ 02/10/2026 — il consenso. `ApprovalRequested` nomina la chiamata (`azione.toolCallId`, G02); la risposta no, solo
     *   `requestId`. Finché aspetta, la riga dice «Aspetta il tuo consenso» e non è fermabile. Dato il consenso il comando
     *   PARTE: torna «in corso», e il silenzio si conta da lì (`ricevutoA` della risposta) — altrimenti un consenso dato
     *   dopo un minuto farebbe dire «In attesa» a un comando appena partito. Se il consenso è negato arriva il risultato
     *   `REFUSED`, che la porta a «Non eseguito» come prima.
     */
    if (e.type === 'ApprovalRequested' && avviati.has(e.toolCallId)) {
      const p = avviati.get(e.toolCallId);
      if (typeof e.requestId === 'string') richiesteDiConsenso.set(e.requestId, e.toolCallId);
      /* D20 (collaudo del treno): `prova` parte senza argomenti e la sua riga diceva «–» per tutto il comando; il comando lo porta la carta */
      if (!p.comando && typeof e.comando === 'string' && e.comando.trim()) p.comando = e.comando.trim();
      if (p.stato === 'in-avvio' || p.stato === 'in-corso') p.stato = 'in-consenso';
      continue;
    }
    /*
     * ⛔ A6-bis (bugfixer, 08/10/2026) — L'USCITA VERA DI UN COMANDO SFONDATO (`talos.processo-sfondo`, dal registro). Prima la riga
     *   «in sfondo» restava viva per sempre e il numero sulla scheda la contava; ora si chiude col SUO evento, come dice la nota
     *   A6 più sotto. Solo una riga ancora «in sfondo»: un esito già detto non si riscrive.
     */
    if (e.type === 'ProcessoTolto') {
      if (typeof e.toolCallId === 'string') tolti.add(e.toolCallId);
      continue;
    }
    if (e.type === 'ProcessoAdottato') {
      if (typeof e.toolCallId === 'string') adottati.set(e.toolCallId, { sequenza: Number.isFinite(e._sequenza) ? e._sequenza : null, pid: Number.isSafeInteger(e.pid) ? e.pid : null });
      continue;
    }
    if (e.type === 'ProcessoSfondoFinito') {
      const p = avviati.get(e.toolCallId);
      if (p?.stato === 'in-sfondo') chiudiSfondo(p, e);
      else usciteAnticipate.set(e.toolCallId, e); // G1: arriva prima del suo risultato (dopo un esito vero non si applica più)
      continue;
    }
    if (e.type === 'ApprovalResolved' && richiesteDiConsenso.has(e.requestId)) {
      const p = avviati.get(richiesteDiConsenso.get(e.requestId));
      if (p?.stato === 'in-consenso') {
        p.stato = 'in-corso';
        if (Number.isFinite(e.ricevutoA)) p.ricevutoA = e.ricevutoA;
      }
      continue;
    }
    if (e.type === 'ToolCallStart' && nomiComando.includes(e.toolCallName)) {
      /*
       * ⛔ 16/09 — lo stato di partenza è `in-avvio`, non `in-corso`: fra il `ToolCallStart` e
       *   l'ultimo `ToolCallArgs` il comando NON ESISTE ancora (gli argomenti arrivano a pezzi, e
       *   su una consegna lunga sono decine di eventi — misurato sul disco della sessione
       *   `8dde6bff…`, vedi la nota BC-18 sotto). Dire «in corso» di un comando che non si sa
       *   ancora quale sia è la stessa bugia di una riga vuota che sembra piena.
       */
      /*
       * ⛔⛔⛔ 17/09, OSS-1 — DUE ISTANTI, NON UNO. `ricevutoA` è quando l'evento è arrivato QUI;
       *   `avviatoA` è quando il comando è partito LÀ, sull'orologio del server (corsia B). Fino a
       *   oggi esisteva solo il primo, usato per tutte e due le domande — e alla rigiocata di una
       *   sessione dal disco «quando è arrivato» è ADESSO, per ogni evento, anche per un comando di
       *   sei ore fa. ⇒ Si tengono separati: `avviatoA` risponde a «a che ora è partito» (e cade
       *   sul tempo d'arrivo solo quando il server non lo dichiara), `ricevutoA` resta il metro del
       *   silenzio di un processo ancora aperto, che è una domanda su NOI, non su di lui.
       */
      /*
       * ⛔ A5 (08/10/2026, bugfixer) — UN COMANDO, UNA RIGA. Un secondo `ToolCallStart` con un id già visto spingeva una riga
       *   nuova e vuota, e ne azzerava gli argomenti. Non riprodotto dal vivo (cinque percorsi sulla 4176, sempre una riga):
       *   l'owner non ricorda la scena e ha scelto la protezione. Lo stesso id che arriva due volte succede nelle pile vere
       *   (openai/openai-agents-python#1862, LocalAI e1a6010): la chiave è l'id, e vince il primo.
       */
      if (avviati.has(e.toolCallId)) continue;
      const p = {
        /* ⛔ 02/10/2026, foto della prova dello Stop: il `!` della persona diceva «agente · giro 1». `chi` arriva dal
           client, con lo stesso criterio della card in chat (`giroComandoDiretto` + `shell`, PO-06). */
        id: e.toolCallId, comando: '', descrizione: '', stato: 'in-avvio', chi: e.chi === 'tu' ? 'tu' : 'agente', giro: e.giro ?? null,
        avviatoA: Number.isFinite(e.avviatoA) ? e.avviatoA : (e.ricevutoA ?? null),
        ricevutoA: Number.isFinite(e.ricevutoA) ? e.ricevutoA : null,
        famiglia: Object.hasOwn(FAMIGLIA_DELL_ATTREZZO, e.toolCallName ?? '') ? FAMIGLIA_DELL_ATTREZZO[e.toolCallName] : null,
        durataMs: null, uscita: null, cwd: null,
      };
      avviati.set(e.toolCallId, p); argomenti.set(e.toolCallId, ''); lista.push(p);
    } else if (e.type === 'ToolCallArgs' && avviati.has(e.toolCallId)) {
      argomenti.set(e.toolCallId, (argomenti.get(e.toolCallId) || '') + String(e.delta ?? ''));
      const p = avviati.get(e.toolCallId);
      p.comando = comandoDagliArgomenti(argomenti.get(e.toolCallId));
      p.descrizione = descrizioneDagliArgomenti(argomenti.get(e.toolCallId));
      /* Il comando c'è: da qui in poi il processo è davvero in corso — se non è già finito. */
      if (p.stato === 'in-avvio' && p.comando) p.stato = 'in-corso';
    } else if (e.type === 'ToolCallResult' && avviati.has(e.toolCallId)) {
      const p = avviati.get(e.toolCallId);
      p.uscita = Number.isFinite(e.uscita) ? e.uscita : (e.errore ? 1 : 0);
      /* ⛔ 17/09 sera — il rifiuto vince sul codice di uscita: un comando negato all'approvazione
         non è mai partito, e «REFUSED» non porta nessun `exit N` da cui dedurlo. */
      p.stato = e.rifiutato === true || e.senzaSuite === true || e.doppione === true || e.annullata === true ? 'non-eseguito' : statoDaUscita(p.uscita, Boolean(e.errore)); // 12/10/2026: una copia identica saltata non è partita
      /* ⛔ BUG-14 (05/10/2026) — lo sfondo vince sull'«uscita» che non c'è (non è uscito), ma perde contro il rifiuto:
         un comando negato dal consenso non è mai partito, quindi non può essere in sfondo. Il file e chi lo ha sfondato
         passano solo se l'evento li porta davvero (niente stringhe vuote a schermo). */
      if (e.inSfondo === true && e.rifiutato !== true && e.senzaSuite !== true) {
        p.stato = 'in-sfondo';
        p.sequenzaSfondo = Number.isFinite(e._sequenza) ? e._sequenza : null; // A6-bis: per riconoscere uno sfondo di prima del riavvio
        p.fileSfondo = typeof e.fileSfondo === 'string' && e.fileSfondo !== '' ? e.fileSfondo : null;
        p.sfondoDa = typeof e.sfondoDa === 'string' && e.sfondoDa !== '' ? e.sfondoDa : null;
        p.uscita = null;
        if (usciteAnticipate.has(e.toolCallId)) chiudiSfondo(p, usciteAnticipate.get(e.toolCallId)); // G1: già uscito
      }
      usciteAnticipate.delete(e.toolCallId);
      /*
       * ⛔⛔⛔ 17/09, OSS-1 — LA DURATA HA TRE FONTI, IN QUEST'ORDINE, E LA TERZA È IL SILENZIO.
       *   (1) `durataMs` dichiarato dal server: è l'unico misurato dove il comando è girato davvero,
       *       e sopravvive alla rigiocata. Vince sempre.
       *   (2) Il delta fra i due ARRIVI, ma solo se è maggiore di zero — cioè solo se gli eventi
       *       sono arrivati in due momenti diversi, che è quanto basta per dire «dal vivo».
       *   (3) Niente. ⛔ E «niente» non è «0 s»: alla rigiocata i due arrivi COINCIDONO, il delta è
       *       zero, e fino a oggi quello zero finiva a schermo come una misura. Un comando da
       *       diciotto secondi dichiarava di essere durato zero e sembrava giusto.
       */
      if (Number.isFinite(e.durataMs) && e.durataMs >= 0) p.durataMs = Math.round(e.durataMs);
      else if (Number.isFinite(p.ricevutoA) && Number.isFinite(e.ricevutoA) && e.ricevutoA - p.ricevutoA >= RISOLUZIONE_ARRIVI_MS) p.durataMs = e.ricevutoA - p.ricevutoA;
      // uno sfondato non ha ancora una durata sua (o ha quella della sua uscita, se è già arrivata): mai quella della chiamata
      if (e.inSfondo === true && e.rifiutato !== true && e.senzaSuite !== true) p.durataMs = p.durataSfondoMs ?? null;
      /* ⛔ Il comando del risultato riempie un BUCO, non sostituisce ciò che il modello ha mandato:
         `prova` non ha argomenti obbligatori, ma un `shell` con gli argomenti suoi resta quello. */
      if (!p.comando && typeof e.comando === 'string' && e.comando.trim()) {
        p.comando = e.comando.trim();
        if (p.stato === 'in-avvio') p.stato = 'in-corso';
      }
      if (typeof e.cwd === 'string' && e.cwd.trim()) p.cwd = e.cwd.trim();
      /*
       * ⛔⛔ D3 — E I NUMERI SI CANCELLANO ALLA FONTE, non solo a schermo. `p.uscita` l'aveva appena
       *   riempito il ripiego `e.errore ? 1 : 0` con uno zero che nessuno ha mandato, e la durata
       *   sarebbe arrivata dal delta fra gli arrivi — cioè dal tempo di reazione della persona.
       *   Toglierli qui vuol dire che nessun altro consumatore di questi dati (dettaglio, filtro,
       *   un domani un export) potrà ripescarli: un dato inventato cancellato in un posto solo
       *   sarebbe rimasto inventato in tutti gli altri.
       */
      if (e.rifiutato === true) { p.rifiutato = true; p.durataMs = null; p.uscita = null; }
      /* H-04 (owner 02/10/2026): una `prova` senza suite non è partita — nessun numero, come un rifiuto (`NOT RUN:` dal kernel). */
      /* 03/10/2026: con «zero test eseguiti» (anche lui un NOT RUN) il comando È partito — la durata è vera e resta; il codice
         d'uscita no (uno 0 si leggerebbe «passato»). */
      if (e.nessunTest === true) { p.nessunTest = true; p.uscita = null; }
      else if (e.senzaSuite === true) { p.senzaSuite = true; p.durataMs = null; p.uscita = null; }
      /* ⛔ Sta in FONDO al ramo, dopo la durata e l'uscita: messo prima, il calcolo del delta qui
         sopra avrebbe rimesso dentro il numero che questa riga serve a togliere. Trovato rileggendo
         l'ordine, non da una prova — una cancellazione che avviene prima di chi riempie non
         cancella niente. */
    }
  }
  /*
   * ⛔⛔ A6 (07/10/2026) — UN COMANDO IN PRIMO PIANO NON SOPRAVVIVE AL SUO GIRO. Prima una riga si chiudeva SOLO col suo
   *   `ToolCallResult`: dopo uno Stop, un errore o un server riavviato a metà comando restava «in corso» per sempre, e il
   *   badge la contava. Due FATTI la chiudono, dichiarati da chi chiama (`legacy/app.js`, `disegnaInspectorAdesso`):
   *   (a) è cominciato un giro successivo (`giroCorrente > p.giro`); (b) il suo giro non è più vivo (`giroVivo === false`,
   *   cioè `runRealeAttivo()`: evento terminale visto o sessione chiusa dichiarata dal server).
   * ⛔ «In sfondo» resta fuori: vive oltre la fine del giro per costruzione (BUG-3/14) e si chiude col SUO evento (C06).
   * ⛔ E resta fuori il comando `!` della PERSONA (`chi: 'tu'`): non è un passo del giro del modello ma un'operazione sua
   *   (`ComandoUtenteIniziato`/`ComandoUtenteFinito`, session-registry.mjs:9148), che gira anche a modello fermo e in
   *   parallelo a un giro nuovo. Si chiude col suo risultato (RED di «talos desktop», 07/10/2026: A6-09, A6-10).
   * ⛔ Senza i due fatti (chiamanti che non li passano) non cambia niente: nessuna deduzione dal solo tempo.
   */
  /* A6-bis: uno sfondo nato prima che il server si riavviasse (la sua sequenza è nel tratto scritto dal server di PRIMA) non lo
     segue più nessuno: «Non più seguito», non vivo. Senza il dato (sessione nata da questo server, chiamanti vecchi) non cambia niente. */
  if (Number.isFinite(sfondiNonSeguitiFinoA)) {
    for (const p of lista) if (p.stato === 'in-sfondo' && Number.isFinite(p.sequenzaSfondo) && p.sequenzaSfondo <= sfondiNonSeguitiFinoA) p.stato = 'perso';
  }
  /* Owner 17/10/2026: ripreso dal server di ADESSO (la sua adozione sta dopo il tratto del server di prima) ⇒ di nuovo «In sfondo», con
     «Ferma». Un'adozione di un server già morto a sua volta resta «Non più seguito» finché un server vivo non lo riprende. */
  for (const p of lista) {
    const a = adottati.get(p.id);
    if (!a || p.stato !== 'perso') continue;
    if (Number.isFinite(sfondiNonSeguitiFinoA) && !(Number.isFinite(a.sequenza) && a.sequenza > sfondiNonSeguitiFinoA)) continue;
    p.stato = 'in-sfondo';
    p.adottato = true;
    p.pid = a.pid;
  }
  for (const p of lista) {
    if (!STATI_PROCESSO[p.stato]?.vivo || p.stato === 'in-sfondo' || p.chi === 'tu') continue;
    const superato = Number.isFinite(giroCorrente) && Number.isFinite(p.giro) && giroCorrente > p.giro;
    if (!superato && giroVivo !== false) continue;
    p.stato = 'interrotto';
    p.uscita = null;
    p.durataMs = null;
  }
  for (const p of lista) {
    if (!STATI_PROCESSO[p.stato]?.vivo || !Number.isFinite(p.ricevutoA)) continue;
    /* ⛔ Il silenzio si conta dall'ARRIVO: «da quanto non ci dice niente» è una domanda sul nostro
       collegamento, non sull'orologio del server — con `avviatoA` una sessione rigiocata avrebbe dichiarato in attesa ogni processo mai chiuso di sei ore prima. */
    p.fermoDaMs = adesso - p.ricevutoA;
    /*
     * ⛔ Solo chi era già «in corso» passa a «in attesa»: un processo fermo a `in-avvio` non sta
     *   aspettando un input — è la CONSEGNA che sta ancora arrivando a pezzi. Due fatti diversi
     *   prendono due parole diverse (è la stessa regola di CB-20-bis sui giri senza contatto).
     */
    if (p.stato === 'in-corso' && p.fermoDaMs >= SOGLIA_ATTESA_MS) p.stato = 'in-attesa';
  }
  for (const p of lista) { if (tolti.has(p.id)) p.tolto = true; p.comando = comandoSfondoPerLoSchermo(p.comando); } // R3 (19/12): mai un segreto a schermo
  return lista.reverse();
}
