/*
 * Galaxy V2, il cancello di Avvia (giudice v3280, gialli G2 e G4; bozzetto Cielo8, B3): la casella della Galaxy parte SOLO da qui, col pulsante
 * Avvia e con Invio, e l'Accesso pieno passa dalla stessa conferma della finestra, senza strade più corte.
 * La finestra di oggi: al primo messaggio in Accesso pieno, su una cartella mai chiesta, `startCustomSession` (legacy/app.js) chiede
 * `chiediFiduciaDellaCartella`, che legge `/api/v1/folder-trust` e, con `fidata: null`, mette la carta «Ti fidi di questa cartella?»
 * (`creaCartaFiducia`, components/fiducia-cartella.js:45) e aspetta la risposta salvata; una cartella già decisa non si chiede due volte; senza
 * risposta del server si va avanti (il server tratta «mai chiesta» come fidata); sul telefono collegato no.
 * Qui la stessa lettura e la stessa carta, ma DENTRO la Galaxy, sopra il cielo e col fuoco (G3): la sessione nasce solo dopo il Sì o il No già
 * salvati. Esc sulla carta: non parte niente, niente si salva, l'accesso torna quello di prima e il testo resta nella casella.
 * La fiducia si legge OGNI volta dal server per QUELLA cartella: niente memoria qui, così la risposta data a un progetto non vale per un altro e
 * un Esc non lascia niente dietro. L'accesso di prima non cambia la domanda.
 * R1-bis (giudice v3298): l'accesso con cui si parte si legge UNA volta sola, al momento esatto di `porte.avvia`, da `passi.scelta()`: la
 * scelta che la frase della casella mostra adesso. La carta dell'Accesso pieno compare solo se lo STESSO valore dice Accesso pieno. Prima della
 * carta e prima di `porte.avvia`, se la persona ha cambiato l'accesso da quando l'avvio è cominciato (`passi.cambiata()`), non parte niente.
 * Codex chiede la fiducia di un progetto prima di lavorarci e la ricorda per progetto (`thread_processor.rs:1479-1505`); la scelta della
 * persona si legge al `turn_start`, non quando si scrive (`app_server_session/user_message_submission.rs:202` e `:333`, `start_settings()`).
 * Cura 5 (giudice v3301, variante A; ROSSO r1 della revisione accesso giro 4): l'annuncio dopo Avvia dice SOLO ciò che il server ha deciso per
 * la sessione nata. La porta avvia restituisce l'istantanea della sessione nata (`permessi`, `pienoTrattenuto`, `cartellaNonFidata`, la forma
 * di `fiduciaDa` in components/fiducia-cartella.js) e `annuncioDellaPartenza` ne ricava il testo: istantanea assente o illeggibile ⇒ nessun
 * livello; il No del client (`trattenuta`) vale solo come ripiego verso il basso. Come Codex, che prende la politica d'approvazione dalla
 * sessione avviata dal server (`tui/src/app/safety_buffering.rs:221`, `started.session.approval_policy`), non da ciò che aveva chiesto.
 * Cura 6 (giudice v3303, GIALLO G5-1): la porta distingue «nessuna nascita entro il tempo» (`aspettaLaNascita` qui sotto: carta della chat senza
 * risposta, rifiuto dopo i 20 s, chat lasciata) da «nata ma istantanea assente»: il primo è `nonConfermata`, mai «avviata» né un livello.
 */

export const PIENO = 'Full access';
/** Ciò che la frase della casella mostra: modello, sforzo e accesso già risolti coi predefiniti. */
export interface Scelta { readonly modello: string | null; readonly sforzo: string | null; readonly accesso: string }
/** L'avvio dalla casella: testo e cartella; la scelta NON viaggia qui, si rilegge dalla frase (R1-bis). */
export interface Avvio { readonly testo: string; readonly cartella: string | null; readonly nomeCartella: string | null; readonly accessoPrima: string | null }
/** Ciò che arriva alla porta avvia: l'avvio più la scelta letta al momento di partire. */
export interface Richiesta extends Avvio, Scelta {}
export interface Fiducia { readonly fidata?: boolean | null; readonly soloPerLaConversazione?: boolean; readonly cartella?: string }
/** 'annullaFidata': Esc arrivato mentre il Sì si salvava, e il Sì è stato salvato (G-b, Q18) */
export type RispostaCarta = 'si' | 'no' | 'annulla' | 'annullaFidata';
/** Cura 5: ciò che la porta avvia dice della sessione nata. `istantanea` è ciò che il server ha deciso (riga dell'elenco della sessione nata),
 *  `null` o assente quando non si sa (elenco che non risponde, sessione che non si trova); qui non si fida della forma: la legge
 *  `annuncioDellaPartenza`. Cura 6: `nonConfermata` quando entro il tempo non è nato niente (o la chat è stata lasciata): nessuna istantanea. */
export interface Nata { readonly ok: boolean; readonly messaggio?: string; readonly istantanea?: unknown; readonly nonConfermata?: true }
export interface Passi {
  /** GET /api/v1/folder-trust per la cartella; un errore = si va avanti, come oggi */ readonly leggiFiducia: (cartella: string) => Promise<Fiducia | null>;
  /** la carta «Ti fidi di questa cartella?» dentro la Galaxy; torna dopo che il Sì o il No sono SALVATI, o 'annulla' con Esc */
  readonly carta: (o: { readonly cartella: string; readonly nome: string; readonly radice: boolean }) => Promise<RispostaCarta>;
  /** la strada della finestra: la sessione nasce col primo messaggio; torna con l'istantanea della sessione nata (cura 5) */ readonly avvia: (r: Richiesta) => Promise<Nata>;
  /** il telefono collegato: la sua domanda la disegna il Mobile, come in `startCustomSession` */ readonly telefono?: boolean;
  /** R1-bis: la scelta che la frase mostra ADESSO; l'unica fonte dell'accesso di partenza */ readonly scelta: () => Scelta;
  /** R1-bis: vero se la persona ha cambiato l'accesso da quando questo avvio è cominciato */ readonly cambiata: () => boolean;
}
export type Esito =
  | { readonly stato: 'vuoto' } | { readonly stato: 'senzaCartella' } | { readonly stato: 'annullato'; readonly accesso: string | null; readonly fidata?: true }
  | { readonly stato: 'sceltaCambiata' }
  | { readonly stato: 'partita'; readonly fiducia: 'chiesta' | 'gia' | 'nessuna'; readonly accesso: string; readonly trattenuta?: true; readonly istantanea?: unknown }
  | { readonly stato: 'fallita'; readonly messaggio: string }
  /** cura 6 (G5-1): la porta non ha visto nascere niente entro il tempo, o si è rotta a metà: non si sa, si guarda nella chat */
  | { readonly stato: 'nonConfermata' };

/** Il nome della cartella come `nomeDellaCartella` (fiducia-cartella.js): una RADICE (`C:\`, `/`, `\\server\quota\`) si nomina intera. */
const eRadice = (s: string): boolean => /^[A-Za-z]:[\\/]*$/u.test(s) || /^[\\/]+$/u.test(s) || /^[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/]*$/u.test(s);
const nomeCorto = (p: string): string => (eRadice(p) ? p : p.split(/[\\/]/u).filter(Boolean).pop() ?? p);

/** Avvia dalla casella: il pulsante e Invio chiamano QUESTA funzione e nient'altro. */
export async function avviaDallaGalaxy(r: Avvio, passi: Passi): Promise<Esito> {
  const testo = r.testo.trim();
  if (!testo) return { stato: 'vuoto' };
  if (!r.cartella) return { stato: 'senzaCartella' }; /* oggi: «Non so in quale cartella lavora questo progetto» (sezioni.cielo.noFolder) */
  let fiducia: 'chiesta' | 'gia' | 'nessuna' = 'nessuna'; let negata = false;
  if (passi.scelta().accesso === PIENO && !passi.telefono) {
    let letta: Fiducia | null = null;
    try { letta = await passi.leggiFiducia(r.cartella); } catch { letta = null; }
    if (letta && letta.fidata === null && letta.soloPerLaConversazione !== true) {
      if (passi.cambiata()) return { stato: 'sceltaCambiata' }; /* R1-bis, prima della carta: la scelta fatta mentre si leggeva vince */
      if (passi.scelta().accesso === PIENO) { /* la carta dell'Accesso pieno solo se la frase lo dice ancora */
        const radice = typeof letta.cartella === 'string' && nomeCorto(letta.cartella) === letta.cartella;
        const risposta = await passi.carta({ cartella: r.cartella, nome: radice ? String(letta.cartella) : (r.nomeCartella || nomeCorto(r.cartella)), radice });
        if (risposta === 'annulla' || risposta === 'annullaFidata') return { stato: 'annullato', accesso: r.accessoPrima, ...(risposta === 'annullaFidata' ? { fidata: true as const } : {}) };
        fiducia = 'chiesta'; negata = risposta === 'no';
      }
    } else if (letta && typeof letta.fidata === 'boolean') { fiducia = 'gia'; negata = letta.fidata === false; }
  }
  if (passi.cambiata()) return { stato: 'sceltaCambiata' }; /* R1-bis, prima di porte.avvia */
  const ora = passi.scelta(); /* R1-bis: l'UNICA lettura dell'accesso di partenza, nel momento esatto di porte.avvia */
  let esito: Nata;
  try { esito = await passi.avvia({ testo, cartella: r.cartella, nomeCartella: r.nomeCartella, accessoPrima: r.accessoPrima, modello: ora.modello, sforzo: ora.sforzo, accesso: ora.accesso }); }
  catch { return { stato: 'nonConfermata' }; } /* cura 6: una porta rotta a metà può aver già inviato: mai «avviata», si guarda nella chat */
  if (!esito.ok) return { stato: 'fallita', messaggio: esito.messaggio ?? '' };
  if (esito.nonConfermata === true) return { stato: 'nonConfermata' }; /* G5-1: nessuna nascita entro il tempo */
  /* G-b: con un No (anche già dato) il server trattiene l'Accesso pieno; cura 5: è solo il ripiego, l'annuncio viene dall'istantanea */
  return { stato: 'partita', fiducia, accesso: ora.accesso, ...(negata && ora.accesso === PIENO ? { trattenuta: true as const } : {}),
    ...(esito.istantanea !== undefined ? { istantanea: esito.istantanea } : {}) };
}

/** Cura 6 (G5-1): quanto la porta avvia aspetta la nascita. Il prodotto chiama `aspettaLaNascita` con due argomenti: il terzo esiste SOLO per le prove. */
export const ATTESA_NASCITA_MS = 20_000;
export type Nascita = { readonly esito: 'nata'; readonly sessionId: string } | { readonly esito: 'rifiutata' } | { readonly esito: 'nonConfermata' };
/**
 * L'attesa della nascita (`startCustomSession` della chat in attesa, legacy/app.js). Nata: un `sessionId` entro il tempo. Rifiutata: è tornata vuota
 * (o con un errore) entro il tempo E la chat in attesa è tornata (`tornata`: `startCustomSession` la rimette quando il server dice no). Altrimenti
 * non confermata: tempo scaduto (la carta della chat senza risposta, il rifiuto dopo i 20 s) o tornata vuota senza rimettere la chat (chat
 * lasciata durante la carta o la POST), o nessuna nascita agganciata.
 */
export async function aspettaLaNascita(nascita: PromiseLike<unknown> | null | undefined, tornata: () => boolean, attesaMs = ATTESA_NASCITA_MS): Promise<Nascita> {
  if (!nascita) return { esito: 'nonConfermata' };
  const SCADUTO = Symbol('scaduto'); let tempo: ReturnType<typeof setTimeout> | undefined;
  const v = await Promise.race([Promise.resolve(nascita).then((x) => x, () => undefined), new Promise<typeof SCADUTO>((ok) => { tempo = setTimeout(() => ok(SCADUTO), attesaMs); })]);
  clearTimeout(tempo);
  if (v === SCADUTO) return { esito: 'nonConfermata' };
  if (typeof v === 'string' && v) return { esito: 'nata', sessionId: v };
  return tornata() ? { esito: 'rifiutata' } : { esito: 'nonConfermata' };
}

const ACCESSI: ReadonlySet<string> = new Set(['Read only', 'Workspace write', 'On request', PIENO]);
/** L'istantanea della sessione nata, se è leggibile: `permessi` uno dei quattro livelli, i due segnali assenti o booleani. */
function leggiIstantanea(x: unknown): { readonly permessi: string; readonly trattenuta: boolean; readonly nonFidata: boolean } | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null;
  const o = x as { permessi?: unknown; pienoTrattenuto?: unknown; cartellaNonFidata?: unknown };
  if (typeof o.permessi !== 'string' || !ACCESSI.has(o.permessi)) return null;
  for (const v of [o.pienoTrattenuto, o.cartellaNonFidata]) if (v !== undefined && typeof v !== 'boolean') return null;
  return { permessi: o.permessi, trattenuta: o.pienoTrattenuto === true, nonFidata: o.cartellaNonFidata === true };
}
export type ChiaveAnnuncio = 'startedFull' | 'startedHeld' | 'startedHeldAsk' | 'startedAt' | 'startedCheckBar';
/**
 * Cura 5: il testo dopo una partenza, da ciò che il server ha deciso. (1) istantanea assente o illeggibile: mai un livello, «controlla l'accesso
 * nella barra»; (2) il No del client (`trattenuta`) solo come ripiego verso il basso, e solo quando l'istantanea manca. Un livello non pieno
 * uguale a quello chiesto non si annuncia (come prima della cura).
 */
export interface Annuncio { readonly chiave: ChiaveAnnuncio; readonly accesso?: string }
export function annuncioDellaPartenza(e: { readonly accesso: string; readonly trattenuta?: true; readonly istantanea?: unknown }): Annuncio | null {
  const ist = leggiIstantanea(e.istantanea);
  if (!ist) return { chiave: e.trattenuta && e.accesso === PIENO ? 'startedHeld' : 'startedCheckBar' };
  if (ist.trattenuta) return { chiave: ist.nonFidata ? 'startedHeld' : 'startedHeldAsk' };
  if (ist.permessi === PIENO) return { chiave: 'startedFull' };
  return ist.permessi === e.accesso ? null : { chiave: 'startedAt', accesso: ist.permessi };
}

/**
 * L10-D (B11): «Riprendi» dalla mappa riprende SOLO la sessione scelta. Dopo `passaASessione` la sessione aperta può essere un'altra (con la
 * selezione multipla attiva `passaASessione` esce prima e non apre niente): allora non si riprende niente, se no il ▶ partirebbe sulla
 * sessione sbagliata. Pura: (sessione aperta adesso, id scelto) → si riprende sì o no.
 */
export const riprendeLaScelta = (aperta: unknown, scelta: unknown): boolean => aperta === scelta;
/** Ciò che la porta «Riprendi» della mappa usa dalla finestra (legacy/app.js): le stesse chiamate di prima, nello stesso ordine. */
export interface PassiRiprendi<S extends { readonly sessionId: unknown }> {
  /** `passaASessione` della finestra */ readonly passa: (s: S) => void;
  /** l'id della sessione aperta adesso (`state.realSession.id`) */ readonly aperta: () => unknown;
  /** `tastoRiprendiAcceso()`: lo stesso cancello del ▶ di oggi (decisione 198) */ readonly acceso: () => boolean;
  /** il toast «Niente da riprendere» */ readonly nienteDaRiprendere: () => void;
  /** `resumeSession()` */ readonly riprendi: () => void;
}
/** La porta «Riprendi» (G5, giudice v3287): apre la sessione, si ferma se quella aperta non è la scelta, poi il cancello del ▶. */
export function portaRiprendi<S extends { readonly sessionId: unknown }>(p: PassiRiprendi<S>): (s: S) => void {
  return (s) => {
    p.passa(s);
    if (!riprendeLaScelta(p.aperta(), s.sessionId)) return;
    if (!p.acceso()) { p.nienteDaRiprendere(); return; }
    p.riprendi();
  };
}

/** Invio nella casella: senza Maiusc e fuori da una composizione (IME) vale come Avvia; Maiusc+Invio va a capo. */
export const invioAvvia = (e: { readonly key: string; readonly shiftKey?: boolean; readonly isComposing?: boolean; readonly altKey?: boolean; readonly ctrlKey?: boolean; readonly metaKey?: boolean }): boolean =>
  e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey;
