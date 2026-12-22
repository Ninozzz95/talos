// @ts-check
/*
 * Galaxy V2, lotto 2 (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, L2): i campi facoltativi nuovi dell'elenco e la storia di un'ora.
 * ⛔ CONTRATTO CONDIVISO (il telefono legge `GET /api/v1/sessions` in `elencoSessioniR4.ts`, la CLI la stessa rotta): i campi si
 *   AGGIUNGONO in fondo alla riga e mancano quando non c'è niente da dire (come `discendentiAlLavoro`), i vecchi restano com'erano.
 * - `motivoAttesa`: dal dato della carta già in memoria (`approvazionePendente.azione`, `domandaPendente.questions`), un oggetto per
 *   carta (WeakMap): il taglio e l'oscuramento si fanno una volta, non a ogni lettura;
 * - `ultimoErrore`, `attrezziInCorso`, `ultimoEventoAlle` (in ms): tenuti da `consegnaEvento` evento per evento (`aggiornaCampiGalaxy`), mai
 *   scorrendo `voce.eventi` a ogni lettura (l'elenco si legge ogni 2 s quando qualcosa lavora, `app.js:30396`).
 * Hermes fa lo stesso con lo stato dei puntini (`apps/desktop/src/store/session-dot-state.ts:107-113`, «needs-input» prima di tutto) e
 * tiene la riga dal flusso degli eventi, non rileggendo la storia.
 */
import { datoDellAzione } from './approvabile-fuori.mjs';
import { oscuraFormeDiSegreto } from './forme-di-segreto.mjs';
import { titoloBreve } from './titolo-breve.mjs';

/** I tetti della forma, in grafemi con i puntini. */
export const TETTI_GALAXY = Object.freeze({ cosa: 80, domanda: 120, errore: 160, attrezzi: 4 });
/*
 * L'interruttore `galaxyV2` (forma, riga 3; giudice v3252): ACCESO di serie dalla 0.2.9 (owner 18/12 13:23, dopo il giro 3 verde); la persona
 * la spegne per sé in Impostazioni o nelle Labs (`frontend/src/features/galaxy/interruttore.ts`, `preferenzaGalaxy`). Come
 * `COMPUTER_USE_DI_SERIE` (`computer-use/interruttore.mjs:60`): una costante nel codice, niente variabile d'ambiente; `http-app.mjs` la
 * riceve come funzione (`galaxyV2AccesoFn`, come `computerUseAccesoFn`) e solo il vero `true` accende. Spento: `GET /api/v1/galaxy/storia`
 * risponde 404 come una rotta inventata. I campi facoltativi di `elenca()` restano accesi: sono solo in aggiunta (0,02 ms a lettura).
 * Si accende in L10 con un commit che cambia questa riga, dopo la revisione.
 */
export const GALAXY_V2_ACCESO = true;
/** Quanto indietro può guardare «Guarda indietro» (bozzetto: un'ora con Riproduci). */
export const MINUTI_STORIA = Object.freeze({ massimo: 60, predefinito: 60 });

/**
 * Una riga, segreti oscurati PRIMA del taglio (un segreto tagliato a metà resta un segreto), al più `tetto` grafemi.
 * Due passaggi (giro 3): sul testo grezzo (un blocco PEM tagliato finisce le righe all'a capo) e di nuovo con gli spazi stretti, perché
 * «Bearer» + a capo + token diventa una forma solo su una riga. Hermes accetta ogni spazio dopo lo schema (`redact_headers.py:87`, `\s+`).
 */
function corto(testo, tetto) {
  if (typeof testo !== 'string') return null;
  /* giro 4 (v3256): anche i caratteri di controllo e di formato (NEL, ZWSP, WJ, NUL, ESC) sono spazi, e un «\n» scritto subito dopo lo
     schema (la CLI che stampa un JSON) separa come un a capo vero; altrove un «\n» scritto resta (un percorso di Windows) */
  const unaRiga = oscuraFormeDiSegreto(testo).replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').replace(/\b(bearer|basic|token)(?:\\[nrt]| )+/giu, '$1 ');
  const pulito = titoloBreve(oscuraFormeDiSegreto(unaRiga), tetto);
  return pulito ? pulito : null;
}

/** @type {WeakMap<object, object>} */
const motiviPerCarta = new WeakMap();
const memo = (carta, fai) => {
  const gia = motiviPerCarta.get(carta);
  if (gia) return gia;
  const nuovo = Object.freeze(fai());
  motiviPerCarta.set(carta, nuovo);
  return nuovo;
};

/**
 * Perché la sessione aspetta la persona, con lo stesso ordine di precedenza delle bandierine dell'elenco (permesso, domanda, piano,
 * MCP). L'attesa di una discendente non ha un motivo suo: lo dice la riga della figlia (lotto 1, `statoMostrato`).
 * @param {any} voce
 */
export function motivoAttesaDellaVoce(voce) {
  const permesso = voce?.approvazionePendente;
  if (permesso && typeof permesso === 'object') {
    return memo(permesso, () => {
      const azione = permesso.azione && typeof permesso.azione === 'object' ? permesso.azione : null;
      const attrezzo = typeof azione?.tipo === 'string' && azione.tipo ? azione.tipo : null;
      return { tipo: 'permesso', attrezzo, cosa: corto(datoDellAzione(azione)?.valore, TETTI_GALAXY.cosa) };
    });
  }
  const domanda = voce?.domandaPendente;
  if (domanda && typeof domanda === 'object') {
    return memo(domanda, () => {
      const prima = Array.isArray(domanda.questions) ? domanda.questions[0] : null;
      const t = prima && typeof prima === 'object' ? (prima.question ?? prima.domanda ?? prima.header ?? null) : null;
      return { tipo: 'domanda', testo: corto(t, TETTI_GALAXY.domanda) };
    });
  }
  if (voce?.pianoPendente) return PIANO;
  if (voce?.elicitazionePendente) return MCP;
  return null;
}
const PIANO = Object.freeze({ tipo: 'piano' });
const MCP = Object.freeze({ tipo: 'mcp' });

/*
 * «Mai codici HTTP» (forma L2): la frase per la persona, non il numero del protocollo. Si toglie il codice dove è scritto come
 * codice (HTTP 429, status 503, error: 500, (429), «429:» in testa), mai un numero qualsiasi della frase.
 */
const CODICI_HTTP = [
  /\bHTTP(?:\/\d(?:\.\d)?)?\s*[:#]?\s*[1-5]\d\d\b/giu,
  /\[\s*[1-5]\d\d\s*\]|\(\s*[1-5]\d\d\s*\)/gu,
  /^\s*[1-5]\d\d\b\s*[:\-–]?/u,
];
const CODICE_DOPO_PAROLA = /\b(status(?:\s+code)?|code|error|errore|stato|codice)\s*[:=#]?\s*[1-5]\d\d\b/giu;

/** La frase dell'errore per la Galaxy: senza codici HTTP, segreti oscurati, una riga, ≤ 160. Null se non resta niente da dire. */
export function fraseErrore(messaggio) {
  if (typeof messaggio !== 'string' || !messaggio.trim()) return null;
  let t = oscuraFormeDiSegreto(messaggio);
  for (const forma of CODICI_HTTP) t = t.replace(forma, () => ' ');
  t = t.replace(CODICE_DOPO_PAROLA, (_, parola) => parola);
  t = t.replace(/\s+/gu, ' ').replace(/\s+([:;,.!?])/gu, (_, segno) => segno).replace(/^[\s:;,.\-–]+/u, '').trim();
  return /[\p{L}]/u.test(t) ? corto(t, TETTI_GALAXY.errore) : null;
}

/** Un RunError che non è un guasto: lo Stop della persona e la pausa di una delega (`motivoChiusuraDaEventi`). */
const NON_ERRORI = new Set(['fermato', 'in-pausa']);
/** Eventi che non sono la sessione che parla: il guardiano dei file e il rigioco della carta che aspetta. */
const nonDellaSessione = (evento) => evento.type === 'WorkspaceChanged' || evento.rigiocoAttesa === true
  || (evento.type === 'CUSTOM' && evento.name === 'attesa-approvazione-silenzio');

/**
 * Da `consegnaEvento`, dopo che il server ha deciso se l'evento si scrive (`effimero`): un avviso su una chat tenuta da un altro
 * TALOS (`SESSION_LEASED`, effimero) non chiude il giro e non è un errore della sessione.
 * @param {any} voce
 * @param {any} evento
 * @param {{ effimero: boolean, adessoMs: () => number }} opzioni
 */
export function aggiornaCampiGalaxy(voce, evento, { effimero, adessoMs }) {
  if (!voce || !evento || typeof evento.type !== 'string') return;
  if (!nonDellaSessione(evento)) { voce.galaxyUltimoEventoMs = adessoMs(); voce.galaxyVersione = (voce.galaxyVersione ?? 0) + 1; }
  if (effimero) return;
  const tipo = evento.type; // ogni evento che segue ha già cambiato `galaxyVersione` qui sopra: nessuno è del guardiano o del rigioco
  if (tipo === 'ToolCallStart' && typeof evento.toolCallId === 'string' && typeof evento.toolCallName === 'string' && evento.toolCallName) {
    (voce.galaxyAttrezzi ??= new Map()).set(evento.toolCallId, evento.toolCallName);
  } else if (tipo === 'ToolCallResult' && typeof evento.toolCallId === 'string') {
    voce.galaxyAttrezzi?.delete(evento.toolCallId);
  } else if (tipo === 'RunStarted' || tipo === 'RunFinished' || tipo === 'RunError') {
    voce.galaxyAttrezzi?.clear();
    voce.galaxyUltimoErrore = tipo === 'RunError' && !NON_ERRORI.has(evento.code) ? fraseErrore(evento.message) : null;
  }
}

/** I nomi diversi degli attrezzi in corso, in ordine di partenza, al più 4. */
function nomiInCorso(mappa) {
  if (!(mappa instanceof Map) || mappa.size === 0) return null;
  const nomi = [];
  for (const nome of mappa.values()) {
    if (!nomi.includes(nome)) nomi.push(nome);
    if (nomi.length === TETTI_GALAXY.attrezzi) break;
  }
  return Object.freeze(nomi);
}

const NIENTE = Object.freeze({});
/**
 * I campi nuovi della riga, da mettere IN FONDO all'oggetto di `elenca()`. Assenti quando non c'è niente da dire.
 * Misura (L2): rifatti a ogni lettura costavano +70-80% all'elenco di 1000 sessioni; ora si rifanno solo se è passato un evento
 * (`galaxyVersione`) o è cambiata una carta in attesa, altrimenti torna lo stesso oggetto della lettura prima.
 * @param {any} voce
 */
export function campiGalaxyDellaRiga(voce) {
  if (!voce) return NIENTE;
  const c = voce.galaxyRiga;
  if (c && c.versione === voce.galaxyVersione && c.permesso === voce.approvazionePendente && c.domanda === voce.domandaPendente
    && c.piano === voce.pianoPendente && c.mcp === voce.elicitazionePendente) return c.campi;
  /** @type {Record<string, unknown>} */
  const campi = {};
  const motivo = motivoAttesaDellaVoce(voce);
  if (motivo) campi.motivoAttesa = motivo;
  if (typeof voce.galaxyUltimoErrore === 'string') campi.ultimoErrore = voce.galaxyUltimoErrore;
  const attrezzi = nomiInCorso(voce.galaxyAttrezzi);
  if (attrezzi) campi.attrezziInCorso = attrezzi;
  if (Number.isFinite(voce.galaxyUltimoEventoMs)) campi.ultimoEventoAlle = voce.galaxyUltimoEventoMs; // ms, come inAttesaApprovazioneDalle: la stringa costava l 80%
  voce.galaxyRiga = { versione: voce.galaxyVersione, permesso: voce.approvazionePendente, domanda: voce.domandaPendente,
    piano: voce.pianoPendente, mcp: voce.elicitazionePendente, campi: Object.freeze(campi) };
  return voce.galaxyRiga.campi;
}

/** `?minuti=N`, 1..60, una volta sola; nessun'altra chiave. Assente = 60. Altrimenti `QUERY_INVALID` (400). @param {URL} url */
export function minutiDellaStoria(url) {
  const chiavi = [...url.searchParams.keys()];
  const valori = url.searchParams.getAll('minuti');
  const sbagliata = () => Object.assign(new Error('Invalid query'), { code: 'QUERY_INVALID' });
  if (chiavi.some((k) => k !== 'minuti') || valori.length > 1) throw sbagliata();
  if (valori.length === 0) return MINUTI_STORIA.predefinito;
  if (!/^[1-9]\d?$/u.test(valori[0])) throw sbagliata();
  const n = Number(valori[0]);
  if (n > MINUTI_STORIA.massimo) throw sbagliata();
  return n;
}

/** Lo stato che un evento porta, nei nomi della Galaxy (lotto 1, `features/galaxy/stati.ts`). Null = non cambia lo stato. */
function statoDaEvento(evento) {
  switch (evento?.type) {
    case 'RunStarted': case 'ApprovalResolved': case 'UserQuestionResolved': return 'lavoro';
    /* il rigioco della carta (`rigiocoAttesa`) è effimero e non entra mai in `voce.eventi` (session-registry, `consegnaEvento`): qui non arriva */
    case 'ApprovalRequested': case 'UserQuestionRequested': return 'serve';
    case 'RunFinished': return 'finita';
    case 'RunError': return evento.code === 'fermato' ? 'fermata' : evento.code === 'in-pausa' ? 'pausa' : 'errore';
    default: return null;
  }
}
/** L'istante di un evento: quello scritto sul disco (inizio e fine dei giri), poi quello in memoria (`istantiEvento`). */
function istante(voce, evento) {
  if (Number.isFinite(evento?.timestamp)) return evento.timestamp;
  const t = Number.isSafeInteger(evento?._sequenza) ? voce.istantiEvento?.get?.(evento._sequenza) : undefined;
  return Number.isFinite(t) ? t : null;
}

/**
 * La storia di un'ora per «Guarda indietro»: per ogni sessione con almeno un cambio nella finestra, lo stato di prima (`prima`, null
 * se nata dentro) e i cambi in ordine di tempo. Si calcola SOLO quando la si chiede: si salta chi tace da prima della finestra, e
 * per gli altri si scorre all'indietro fino al primo cambio con l'ora prima della finestra (un giro ha sempre l'ora d'inizio).
 * @param {Iterable<[string, any]>} sessioni
 * @param {{ adesso: number, minuti: number }} opzioni
 */
export function storiaGalaxy(sessioni, { adesso, minuti }) {
  const da = adesso - minuti * 60_000;
  const uscita = [];
  for (const [sessionId, voce] of sessioni) {
    /* una sessione ripristinata non ha l'ora in memoria: vale la fine (o l'inizio) dell'ultimo giro, scritta sul disco */
    const ultimo = voce?.galaxyUltimoEventoMs ?? Date.parse(voce?.fineGiroAlle ?? voce?.inizioGiroAlle ?? '');
    if (!Number.isFinite(ultimo) || ultimo < da || !Array.isArray(voce.eventi)) continue;
    const cambi = [];
    let prima = null;
    for (let i = voce.eventi.length - 1; i >= 0; i -= 1) {
      const stato = statoDaEvento(voce.eventi[i]);
      if (!stato) continue;
      const alle = istante(voce, voce.eventi[i]);
      if (alle === null) continue;
      if (alle < da) { prima = stato; break; }
      if (alle <= adesso) cambi.push({ alle, stato });
    }
    if (cambi.length) uscita.push({ sessionId, prima, cambi: cambi.reverse() });
  }
  return { da, a: adesso, minuti, sessioni: uscita };
}
