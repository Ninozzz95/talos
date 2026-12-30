// @ts-check
/*
 * QUANDO TALOS LEGGE CIÒ CHE SI SCRIVE MENTRE LAVORA (riga 316, owner 24/12/2026, bozzetto
 * `bozzetto-messaggi-durante-il-lavoro-2026-12-24.html`): appena finisce il passo in corso (`'subito'`, di serie) o alla fine del
 * lavoro (`'fine'`). «Invia ora» funziona sempre, qualunque sia la scelta.
 *
 * Qui stanno le due metà: la scelta condivisa con la chat, che ne prende le parole della testata e del segnaposto, e la riga in
 * Impostazioni → Chat. La scelta sta sul SERVER (`GET/POST /api/v1/message-during-run-settings`,
 * `impostazione-messaggi-durante-il-lavoro.mjs`), come «Proponi i prossimi messaggi» (`seguiti-impostazione.js`): a schermo la scrive
 * solo la sua risposta, e un salvataggio fallito rimette la scelta di prima e lo dice.
 *
 * Un server vecchio non ha la rotta: la riga non entra nella pagina e la chat vale `'subito'`, che è ciò che quel server fa. La riga si
 * toglie invece di nasconderla: `.talos-setting` è un flex e vincerebbe su `hidden`.
 */
import { t } from './lingua.js';

/** @typedef {'subito'|'fine'} Momento */

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONE = '/api/v1/message-during-run-settings';
const RIGA = 'messageDuringRunSelect';
const DOPO = 'stopWithAgentsSelect';
/** @type {readonly Momento[]} */
const MOMENTI = ['subito', 'fine'];

/* ------------------------------------------------------------- la scelta, condivisa con la chat */

/** @type {Momento} */
let momento = 'subito';
/** @type {Set<() => void>} */
const ascoltatori = new Set();

/** TALOS legge i messaggi solo alla fine del lavoro? Finché il server non lo dice, no. */
export function leggeAllaFine() { return momento === 'fine'; }

/** Ciò che ha detto il server. Chi mostra le parole lo sa subito, anche a giro vivo. @param {unknown} valore */
export function segnaMomento(valore) {
  const nuovo = valore === 'fine' ? 'fine' : 'subito';
  if (nuovo === momento) return;
  momento = nuovo;
  for (const avvisa of [...ascoltatori]) avvisa();
}

/** @param {() => void} avvisa @returns {() => void} per smettere */
export function quandoCambiaMomento(avvisa) {
  ascoltatori.add(avvisa);
  return () => { ascoltatori.delete(avvisa); };
}

/** Il segnaposto del compositore a giro vivo. */
export const segnapostoAGiroVivo = () => t(leggeAllaFine() ? 'attesa.composer.liveEnd' : 'attesa.composer.live');

/* ------------------------------------------------------------- la riga in Impostazioni → Chat */

/** La forma delle righe vicine (`creaSettingRow` di `impostazioni.js`). @param {Document} documento */
function creaRiga(documento) {
  const riga = documento.createElement('div');
  riga.className = 'talos-setting';
  riga.dataset.c = 'SettingRow';
  riga.dataset.settingRow = RIGA;
  const testi = documento.createElement('div');
  testi.className = 'settings-field-info';
  const etichetta = documento.createElement('label');
  etichetta.className = 'talos-setting__label';
  etichetta.setAttribute('for', `setting-${RIGA}`);
  const aiuto = documento.createElement('p');
  aiuto.className = 'talos-setting__help';
  aiuto.setAttribute('id', `settingsHelp-${RIGA}`);
  aiuto.setAttribute('role', 'status');
  testi.append(etichetta, aiuto);
  const comandi = documento.createElement('div');
  comandi.className = 'settings-field-control';
  const scelta = documento.createElement('select');
  scelta.className = 'talos-select';
  scelta.setAttribute('id', `setting-${RIGA}`);
  scelta.setAttribute('aria-describedby', `settingsHelp-${RIGA}`);
  const voci = MOMENTI.map((valore) => {
    const voce = documento.createElement('option');
    voce.setAttribute('value', valore);
    voce.value = valore;
    return voce;
  });
  scelta.append(...voci);
  comandi.append(scelta);
  riga.append(testi, comandi);
  return { riga, etichetta, aiuto, scelta, voci };
}

/** @param {{ documento?: Document, fetchFn?: typeof fetch }} [o] */
export function montaMessaggiDuranteIlLavoro({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!documento?.body || typeof fetchFn !== 'function') return null;
  /** @type {Momento | null} la scelta detta dal server; `null`: non l'ha detta, o non ha la rotta */
  let salvato = null;
  let fallito = false;
  /** @type {Momento | null} l'ultima scelta della persona che aspetta di partire */
  let voluto = null;
  let salvando = false;
  let scritture = 0;
  /** @type {ReturnType<typeof creaRiga> | null} */
  let parti = null;

  /** @param {'GET'|'POST'} metodo @param {{ messageDuringRun: Momento }} [corpo] @returns {Promise<Momento>} */
  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONE, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    const valore = dati?.data?.messageDuringRun;
    if (!risposta.ok || !MOMENTI.includes(valore)) throw Object.assign(new Error('message-during-run-settings'), { senzaRotta: risposta.ok || risposta.status === 404 });
    return valore;
  }

  function disegna() {
    if (salvato === null) { parti?.riga.remove(); return; }
    const pannello = documento.body.querySelector('[data-settings-panel="chat"]');
    if (!pannello) return;
    const casa = pannello.querySelector('[data-settings-chat-controls]') ?? pannello;
    if (!parti) {
      parti = creaRiga(documento);
      parti.scelta.addEventListener('change', salva);
    }
    const sorella = casa.querySelector(`[data-setting-row="${DOPO}"]`);
    if (sorella && sorella.nextSibling !== parti.riga) sorella.after(parti.riga);
    else if (!sorella && parti.riga.parentNode !== casa) casa.append(parti.riga);
    parti.etichetta.textContent = t('impostazioni.messageDuringRun.title');
    parti.aiuto.textContent = t(fallito ? 'impostazioni.messageDuringRun.notSaved' : 'impostazioni.messageDuringRun.help');
    parti.voci.forEach((voce, i) => { voce.textContent = t(`impostazioni.messageDuringRun.${MOMENTI[i]}`); });
    if (!salvando) parti.scelta.value = salvato;
  }

  async function leggi() {
    const prima = scritture;
    /** @type {Momento | null} */
    let letto = null;
    try { letto = await chiama('GET'); }
    catch (e) { if (!(/** @type {any} */ (e).senzaRotta)) return; } // rete o server che inciampa: resta ciò che si sapeva
    if (prima !== scritture || salvando) return; // la persona ha scelto intanto: questa lettura è più vecchia
    salvato = letto; fallito = false;
    segnaMomento(letto);
    disegna();
  }

  /* Le scelte partono una alla volta e l'ultima vince; il menu resta usabile, così le frecce della tastiera non perdono il fuoco. */
  async function salva() {
    if (!parti) return;
    voluto = parti.scelta.value === 'fine' ? 'fine' : 'subito';
    scritture += 1;
    if (salvando) return;
    salvando = true;
    while (voluto !== null) {
      const richiesto = voluto;
      voluto = null;
      try { salvato = await chiama('POST', { messageDuringRun: richiesto }); fallito = false; segnaMomento(salvato); }
      catch { fallito = true; } // `salvato` resta quello di prima: il menu ci torna al ridisegno
    }
    salvando = false;
    disegna();
  }

  /* Si rilegge ogni volta che si apre la scheda «Chat» (il telefono o un'altra finestra possono averla cambiata), e si ridisegna al
     cambio di lingua — `talos:lingua` parte dalla radice e non risale (`lingua.js`). */
  /** @param {Event} evento */
  const suClic = (evento) => { if (/** @type {any} */ (evento.target)?.closest?.('[data-settings-tab="chat"]')) void leggi(); };
  documento.addEventListener?.('click', suClic);
  documento.documentElement?.addEventListener?.(EVENTO_LINGUA, disegna);
  void leggi();
  return { leggi, disegna, distruggi() { documento.removeEventListener?.('click', suClic); documento.documentElement?.removeEventListener?.(EVENTO_LINGUA, disegna); } };
}
