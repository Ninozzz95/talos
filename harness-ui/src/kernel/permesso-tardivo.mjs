/*
 * Riga 316, N1e lotti E4 ed E5a — IL SÌ TARDIVO A UN PERMESSO: impronta dell'azione e gettone monouso. Modulo puro. Lo tiene la
 * sessione (`../session-registry-permesso-tardivo.mjs`, lotto E5b); il nucleo lo chiama da `./permesso-tardivo-nel-nucleo.mjs` (E5c).
 *
 * La persona scrive mentre un permesso è aperto: TALOS va avanti e la carta resta. Se dopo dice sì, il sì vale UNA volta e solo per
 * quella azione: il modello rifà la chiamata identica, che ripassa da tutti i cancelli. TALOS non esegue mai da solo.
 *
 * ⛔ CHE COSA DEVE PASSARE CHI COLLEGA (il nucleo, lotto E5c). `azione` la costruisce `azioneDellaCarta` (`./azione-della-carta.mjs`), di nuovo a ogni
 *   chiamata, con questi campi e nessun altro:
 *   - `strumento`: il nome della chiamata del modello, non il `tipo` della carta (più strumenti hanno lo stesso `tipo`);
 *   - `argomenti`: gli argomenti VERI, come li riceve l'esecutore. ⛔ Mai quelli della carta (`argomentiPerLaCarta`): lì i segreti sono
 *     mascherati e i testi tagliati, e due azioni diverse sembrano uguali. Questo modulo non può accorgersene;
 *   - `cartella`: la cartella della sessione, assoluta;
 *   - `cancello`: quale domanda è stata fatta (tipo della carta e segni). Una chiamata può aprire due carte in fila, per esempio la rete e poi
 *     la scrittura: il sì a una non vale per l'altra, e nemmeno la brucia;
 *   - `percorsi`: un elemento per ogni file toccato, col percorso già risolto: `{ percorso, stato: 'presente', sha256 }` coi byte del disco,
 *     oppure `{ percorso, stato: 'assente' }`. `[]` = di sicuro nessun file. `'ignoti'` = non si sa quali (comando, strumento di fuori): allora
 *     decide `mondo`. File illeggibile ⇒ l'azione non si costruisce; `null` resta rifiutato;
 *     In più, quando si sa, `reale`: il file vero, coi collegamenti seguiti. Una giunzione che cambia cambia l'azione;
 *   - `ambiente` e `origine`, solo quando servono: dove gira il comando, e di chi è lo strumento di fuori con quel nome (sha della definizione);
 *   - `mostrato`, solo quando serve: ciò che la carta ha mostrato e gli argomenti non dicono (computer di rete, link, sha del contenuto);
 *   - `modalita`: la modalità operativa di adesso;
 *   - `permessi`: `{ livello, perAttrezzo, … }`, con tutto ciò che decide il cancello (rete, consensi della sessione, livello del padre).
 *   `mondo` è un contatore della sessione, intero da 0, che sale quando PARTE un'azione per cui `cambiaIlMondo` dice sì, di tutti (figlie
 *   e processi in sfondo compresi), DOPO `consuma` per l'azione appena approvata. Non sale quando finisce: chi dice sì mentre un comando gira
 *   lo sa già, e anche con una carta che ferma il giro i processi in sfondo vanno avanti. `rimanda` ricorda quello di quando la
 *   carta è comparsa: se è cambiato, `rispondi` rifiuta il sì di chi non l'ha visto (`altroLavoroVisto`). Poi ricorda quello del sì, e con
 *   percorsi `'ignoti'` un valore diverso in `consuma` lo brucia. Non vede ciò che cambia fuori da TALOS: chi collega lo sappia.
 *   `daPersona: true` in `rispondi` solo se il sì viene da un gesto della persona: mai per i sì automatici, i timer, le regole o un altro agente.
 *   `giro` è l'id del giro vivo, diverso a ogni giro. Un registro per sessione, tenuto dalla sua voce e mai salvato: il riavvio perde tutto.
 *   Ordine: divieti, poi `consuma` nello stesso passo sincrono che apre l'azione, poi la carta. `ancora-aperta` ⇒ al modello
 *   `TESTO_ANCORA_APERTA`, nessuna carta nuova. Stop e cambi ⇒ `decadi`; fine del giro ⇒ `fineGiro`; dopo un'altra carta, `rimanda`.
 *   Le carte solo della persona (cancellazione critica, file di controllo) restano tali: chi può rispondere lo decide il server, prima.
 *
 * ⛔ Registro ed esiti portano solo impronte, id, strumento e motivo: mai gli argomenti, nemmeno negli errori.
 */
import { createHash } from 'node:crypto';
import { posix, win32 } from 'node:path';

const VERSIONE = 'talos.permesso-tardivo.v5';
const CAMPI = Object.freeze(['strumento', 'cancello', 'argomenti', 'cartella', 'percorsi', 'modalita', 'permessi']);
const CAMPI_FACOLTATIVI = Object.freeze(['ambiente', 'origine', 'mostrato']);
/** `percorsi` quando non si sa quali file tocca l'azione. */
export const PERCORSI_IGNOTI = 'ignoti';
const CAMBI = Object.freeze(['stop', 'cartella', 'modalita', 'permessi']);
const PROFONDITA_MASSIMA = 64;
const CHIUSE_RICORDATE = 256;

/** Per il modello: la chiamata non è partita. Non comincia con REFUSED, che il nucleo leggerebbe come un no della persona. */
export const TESTO_ANCORA_APERTA = 'NOT RUN. Approval is still pending. Do not repeat this call until told.';

/** Il nome può venire da un server di fuori: entra solo ripulito. */
const nomePulito = (strumento) => String(strumento).replace(/[^\w.:/-]/gu, '_').slice(0, 120);

/** Quale chiamata: lo strumento e, se c'è, il suo id, che il modello ha già davanti. Mai gli argomenti. L'id viene da un fornitore: ripulito. */
const laChiamata = (strumento, toolCallId) => `your pending "${nomePulito(strumento)}" call`
  + (testoPieno(toolCallId) ? ` (id: ${toolCallId.replace(/[^\w.:/|=+#~-]/gu, '_').slice(0, 120)})` : '');

/** Per il modello: la persona ha detto no. */
export const avvisoDelNoTardivo = (strumento, toolCallId) => `NOT APPROVED. The person has now declined ${laChiamata(strumento, toolCallId)}. It has not run. Do not make this call again.`;

/** Per il modello: il sì è arrivato. */
export function avvisoDelSiTardivo(strumento, toolCallId) {
  return `APPROVED. The person has now approved ${laChiamata(strumento, toolCallId)}. It has not run yet. If it is still needed, make the same call again `
    + 'with exactly the same arguments. The approval works once, for that call only, and only in this turn. Any change needs a new approval.';
}

/** Per il modello: TALOS ha chiuso la richiesta da sé (troppe aperte, permessi o cartella cambiati). Non è un no. */
export const avvisoDellaScadenza = (strumento, toolCallId) => `EXPIRED. The approval request for ${laChiamata(strumento, toolCallId)} is no longer valid: `
  + 'TALOS closed it, the person did not decline it. The call has not run. If it is still needed, make the call again.';

export class ErroreImpronta extends Error {
  constructor(motivo, campo) {
    super(`Late approval fingerprint refused: ${motivo} (${campo})`);
    this.name = 'ErroreImpronta';
    this.code = 'IMPRONTA_RIFIUTATA';
    this.motivo = motivo;
    this.campo = campo;
  }
}

const testoPieno = (v) => typeof v === 'string' && v !== '';
const oggettoSemplice = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** JSON con le chiavi in ordine: tipi, virgolette e parentesi tengono separati i campi. Ciò che JSON perderebbe in silenzio si rifiuta. */
function canonica(valore, campo, profondita = 0) {
  const no = () => { throw new ErroreImpronta('valore-non-rappresentabile', campo); };
  if (profondita > PROFONDITA_MASSIMA) no(); // anche un oggetto che contiene sé stesso
  if (valore === null || typeof valore === 'boolean' || typeof valore === 'string') return JSON.stringify(valore);
  if (typeof valore === 'number') return Number.isFinite(valore) ? (Object.is(valore, -0) ? '-0' : String(valore)) : no();
  if (typeof valore !== 'object') return no();
  const lista = Array.isArray(valore);
  if (!lista && !oggettoSemplice(valore)) no();
  const chiavi = Reflect.ownKeys(valore).filter((k) => !(lista && k === 'length'));
  if (lista && (chiavi.length !== valore.length || chiavi.some((k, i) => k !== String(i)))) no(); // buchi o campi in più
  const figlio = (k) => {
    const d = Object.getOwnPropertyDescriptor(valore, k);
    if (typeof k !== 'string' || !d?.enumerable || !('value' in d)) no();
    return canonica(d.value, campo, profondita + 1);
  };
  return lista ? `[${chiavi.map(figlio).join(',')}]`
    : `{${chiavi.map((k) => [k, figlio(k)]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',')}}`;
}

/** Copia profonda di un oggetto di soli dati: chi cambia dopo l'originale non cambia la copia. Il resto si rifiuta, senza dire che cosa c'era. */
export function copiaDiDati(valore, campo) {
  const no = () => { throw new ErroreImpronta('valore-non-rappresentabile', campo); };
  if (!oggettoSemplice(valore)) no();
  canonica(valore, campo);
  try { return structuredClone(valore); } catch { return no(); }
}

function controlla(azione) {
  const no = (motivo, campo) => { throw new ErroreImpronta(motivo, campo); };
  if (!oggettoSemplice(azione)) no('dato-mancante', 'azione');
  for (const campo of CAMPI) if (!Object.hasOwn(azione, campo) || azione[campo] === undefined || azione[campo] === null) no('dato-mancante', campo);
  if (Reflect.ownKeys(azione).some((k) => !CAMPI.includes(k) && !CAMPI_FACOLTATIVI.includes(k))) no('campo-sconosciuto', 'azione');
  for (const campo of CAMPI_FACOLTATIVI) if (Object.hasOwn(azione, campo) && !oggettoSemplice(azione[campo])) no('valore-non-rappresentabile', campo);
  for (const campo of ['strumento', 'cancello', 'cartella', 'modalita']) if (!testoPieno(azione[campo])) no('dato-mancante', campo);
  for (const campo of ['argomenti', 'permessi']) if (!oggettoSemplice(azione[campo])) no('valore-non-rappresentabile', campo);
  if (!testoPieno(azione.permessi.livello) || !oggettoSemplice(azione.permessi.perAttrezzo)) no('dato-mancante', 'permessi');
  const risolto = (p) => testoPieno(p) && (win32.isAbsolute(p) || posix.isAbsolute(p)) && !p.split(/[\\/]/u).some((s) => s === '..' || s === '.');
  if (!risolto(azione.cartella)) no('percorso-non-risolto', 'cartella');
  if (azione.percorsi === PERCORSI_IGNOTI) return;
  if (!Array.isArray(azione.percorsi)) no('valore-non-rappresentabile', 'percorsi');
  const visti = new Set();
  for (const f of azione.percorsi) {
    if (!oggettoSemplice(f) || !risolto(f.percorso) || visti.has(f.percorso)) no('percorso-non-risolto', 'percorsi');
    visti.add(f.percorso);
    const conReale = Object.hasOwn(f, 'reale');
    if (conReale && !risolto(f.reale)) no('percorso-non-risolto', 'percorsi');
    const attesi = (f.stato === 'presente' ? 3 : 2) + (conReale ? 1 : 0);
    const buono = f.stato === 'assente' || (f.stato === 'presente' && typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/u.test(f.sha256));
    if (!buono || Reflect.ownKeys(f).length !== attesi) no('impronta-del-file-mancante', 'percorsi');
  }
}

const sha256 = (testo) => createHash('sha256').update(testo, 'utf8').digest('hex');

/** L'impronta intera dell'azione, o un `ErroreImpronta`: mai un'impronta parziale. */
export function improntaDellAzione(azione) {
  controlla(azione);
  const campi = [...CAMPI, ...CAMPI_FACOLTATIVI.filter((campo) => Object.hasOwn(azione, campo))];
  return sha256(`[${[JSON.stringify(VERSIONE), ...campi.map((campo) => `[${JSON.stringify(campo)},${canonica(azione[campo], campo)}]`)].join(',')}]`);
}

/** Stesso strumento, stesso cancello e stessi argomenti, col resto libero: serve solo a bruciare un sì quando intorno è cambiato qualcosa. Non apre mai niente. */
const improntaDellaChiamata = (azione) => sha256(canonica([`${VERSIONE}.chiamata`, azione.strumento, azione.cancello, azione.argomenti], 'argomenti'));

const mondoValido = (v) => Number.isSafeInteger(v) && v >= 0;

export function creaRegistroPermessiTardivi() {
  /** requestId → { requestId, strumento, toolCallId, impronta, chiamata, ignoti, stato: 'aperta'|'approvata'|'chiusa', giro, mondo, motivo }.
   *  `toolCallId` serve solo agli avvisi: fuori dall'impronta, perché la chiamata rifatta ne ha uno nuovo. */
  const carte = new Map();
  const conStato = (stato) => [...carte.values()].filter((c) => c.stato === stato);
  const rifiutata = (motivo, altro = {}) => ({ esito: 'rifiutata', motivo, ...altro });
  const inBreve = ({ requestId, strumento, toolCallId, motivo }) => ({ requestId, strumento, ...(toolCallId ? { toolCallId } : {}), motivo });
  const leggi = (azione) => {
    try { return { impronta: improntaDellAzione(azione), chiamata: improntaDellaChiamata(azione) }; }
    catch (e) { return { errore: e instanceof ErroreImpronta ? { motivo: e.motivo, campo: e.campo } : { motivo: 'valore-non-rappresentabile', campo: 'azione' } }; }
  };
  const chiudi = (carta, motivo) => {
    Object.assign(carta, { stato: 'chiusa', motivo, giro: null, mondo: null });
    carte.delete(carta.requestId); // in coda: si dimenticano le chiuse da più tempo, non le aperte da più tempo
    carte.set(carta.requestId, carta);
    for (const vecchia of conStato('chiusa').slice(0, -CHIUSE_RICORDATE)) carte.delete(vecchia.requestId);
    return inBreve(carta);
  };
  /* F2a: una chiamata può avere due carte in fila (la rete, poi il segreto). Il sì alla prima si consuma prima che la seconda la fermi: se la chiamata
     non è partita, il sì alla seconda rimette in piedi anche il primo, o la prima tornerebbe a ogni giro. `usataDa` = quella chiamata, in quel giro. */
  const chiaveDUso = (azione, giro, toolCallId) => (testoPieno(giro) && testoPieno(toolCallId)
    ? sha256(canonica([giro, toolCallId, azione.strumento, azione.argomenti], 'argomenti')) : null);
  const chiudiTutte = (quali, motivo) => quali.flatMap((c) => { const breve = chiudi(c, motivo); return c.conLa ? [] : [breve]; }); // `conLa`: a schermo c'è l'altra

  return {
    /** Una carta già mostrata resta aperta mentre il giro va avanti. La stessa azione si riaggancia alla prima carta. */
    rimanda({ requestId, azione, mondo, toolCallId, giro } = {}) {
      if (!testoPieno(requestId)) return rifiutata('request-id-mancante');
      const { errore, impronta, chiamata } = leggi(azione);
      if (errore) return rifiutata(errore.motivo, { campo: errore.campo });
      if (!mondoValido(mondo)) return rifiutata('mondo-non-valido');
      const uguale = [...carte.values()].find((c) => c.stato !== 'chiusa' && c.impronta === impronta);
      if (uguale) return { esito: uguale.stato === 'aperta' ? 'riagganciata' : 'gia-approvata', requestId: uguale.requestId };
      if (carte.has(requestId)) return rifiutata('request-id-gia-usato');
      const ignoti = azione.percorsi === PERCORSI_IGNOTI;
      const uso = chiaveDUso(azione, giro, toolCallId);
      const prima = uso ? conStato('chiusa').filter((c) => c.usataDa === uso && c.impronta !== impronta) : [];
      carte.set(requestId, { requestId, strumento: azione.strumento, toolCallId, impronta, chiamata, ignoti, stato: 'aperta', giro: null, mondo, motivo: null, prima });
      return { esito: 'aperta', requestId };
    },

    /** La risposta della persona: solo `true` è un sì, solo per questa volta, solo per questo `requestId`. Conta la prima. Un rifiuto lascia la carta aperta.
     *  Se il mondo non è più quello della carta, il sì vale solo con `altroLavoroVisto: true`. Un no passa sempre. */
    rispondi(requestId, risposta, { giro, mondo, daPersona, ambito, altroLavoroVisto } = {}) {
      const carta = carte.get(requestId);
      if (!carta) return rifiutata('carta-sconosciuta');
      if (carta.stato !== 'aperta') return rifiutata('gia-chiusa', { prima: carta.stato === 'approvata' ? 'approvata' : carta.motivo });
      if (typeof risposta !== 'boolean') return rifiutata('risposta-non-valida');
      if (!risposta) return { esito: 'negata', ...chiudi(carta, 'negata') };
      if (ambito !== undefined && ambito !== 'volta') return rifiutata('ambito-largo');
      if (daPersona !== true) return rifiutata('senza-persona');
      if (!testoPieno(giro)) return rifiutata('giro-mancante');
      if (!mondoValido(mondo)) return rifiutata('mondo-non-valido');
      if (carta.mondo !== mondo && altroLavoroVisto !== true) return rifiutata('mondo-cambiato');
      Object.assign(carta, { stato: 'approvata', giro, mondo });
      for (const c of carta.prima) if (carte.get(c.requestId) === c && c.stato === 'chiusa') Object.assign(c, { stato: 'approvata', giro, mondo, motivo: null, passata: false, usataDa: null, conLa: requestId });
      return { esito: 'approvata', requestId, strumento: carta.strumento, avviso: avvisoDelSiTardivo(carta.strumento, carta.toolCallId) };
    },

    /** Sincrono: confronta l'azione ricalcolata e brucia il gettone PRIMA di dire sì. `consentito: true` esce una volta sola.
     *  Un dato sbagliato di chi chiama si rifiuta senza bruciare niente. */
    consuma(azione, { giro, mondo, toolCallId } = {}) {
      const { errore, impronta, chiamata } = leggi(azione);
      if (errore) return { consentito: false, ...errore };
      if (!testoPieno(giro)) return { consentito: false, motivo: 'giro-mancante' };
      if (!mondoValido(mondo)) return { consentito: false, motivo: 'mondo-non-valido' };
      const stessaChiamata = conStato('approvata').filter((c) => c.chiamata === chiamata);
      for (const c of stessaChiamata) {
        if (c.giro !== giro) chiudi(c, 'fine-giro');
        else if (c.impronta !== impronta) chiudi(c, 'azione-cambiata');
        else if (c.ignoti && c.mondo !== mondo) chiudi(c, 'mondo-cambiato');
      }
      const buona = stessaChiamata.find((c) => c.stato === 'approvata');
      if (buona) {
        chiudi(buona, 'consumata');
        for (const c of carte.values()) if (c.impronta === impronta) c.usataDa = null; // mai due sì in piedi dallo stesso uso
        buona.usataDa = chiaveDUso(azione, giro, toolCallId);
        return { consentito: true, requestId: buona.requestId };
      }
      const aperta = conStato('aperta').find((c) => c.impronta === impronta);
      if (aperta) return { consentito: false, motivo: 'ancora-aperta', requestId: aperta.requestId };
      const decaduta = stessaChiamata.at(-1);
      return { consentito: false, motivo: decaduta?.motivo ?? 'nessun-si', ...(decaduta ? { requestId: decaduta.requestId } : {}) };
    },

    /** È partita un'azione: ciò che è già stato usato non torna più in piedi. */
    partita() { for (const c of carte.values()) c.usataDa = null; },

    /** Stop, o cambio di cartella, modalità o permessi: chiude i sì non usati e le carte aperte. Torna quelle chiuse, da togliere a schermo. */
    decadi(motivo) {
      if (!CAMBI.includes(motivo)) throw new TypeError(`Unknown expiry reason: expected one of ${CAMBI.join(', ')}`);
      return chiudiTutte([...conStato('approvata'), ...conStato('aperta')], motivo);
    },

    /** Il giro è finito senza aver mai letto l'avviso di questi sì: passano al giro che lo leggerà, una volta sola. Torna quanti ne passano. */
    passaAlGiro(giro, prossimo, ids) {
      if (!testoPieno(prossimo)) return 0;
      const passano = conStato('approvata').filter((c) => c.giro === giro && c.passata !== true && ids.includes(c.conLa ?? c.requestId));
      for (const c of passano) Object.assign(c, { giro: prossimo, passata: true });
      return passano.length;
    },

    /** Finisce il giro che ha ricevuto il sì: il sì non usato decade. Una carta senza risposta resta aperta per il giro nuovo. */
    fineGiro(giro) {
      return chiudiTutte(conStato('approvata').filter((c) => c.giro === giro), 'fine-giro');
    },

    /** Le carte chiuse per questa stessa chiamata: chi la rifà ha già superato il loro avviso. */
    chiusePer(azione) {
      const { errore, chiamata } = leggi(azione);
      return errore ? [] : conStato('chiusa').filter((c) => c.chiamata === chiamata).map((c) => c.requestId);
    },

    /** Lo stato di adesso, senza argomenti: le carte ancora aperte o approvate, e quelle chiuse col motivo. */
    elenco() {
      return [...carte.values()].map(({ requestId, strumento, impronta, stato, motivo }) => ({ requestId, strumento, impronta, stato, motivo }));
    },
  };
}
