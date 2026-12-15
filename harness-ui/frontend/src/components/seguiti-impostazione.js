// @ts-check
/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7) — «Suggest next messages» / «Proponi i prossimi messaggi» in Impostazioni → Chat, SPENTA di serie.
 *
 * Accesa: a ogni risposta finita il server chiede al modello della chat fino a tre messaggi da mandare dopo (`harness-ui/src/seguiti.mjs`);
 * i corti diventano pulsanti sotto la risposta, il primo aspetta grigio nel compositore vuoto e Tab lo accetta. Spenta: il compositore
 * propone le frasi di sempre dell'ultimo attrezzo. La scelta sta sul SERVER (`GET/POST /api/v1/follow-up-settings`,
 * `impostazione-seguiti.mjs`), come CodeMode; seconda porta: il modello con `app_settings` (voce `chat.followUps`, gruppo costo, carta).
 *
 * Forma: la stessa riga-interruttore di «Blocchi vivi nelle risposte» (`blocchi-vivi-impostazione.js`), nel gruppo dei controlli della
 * chat, subito dopo di lei. Lo stato a schermo lo scrive SOLO la risposta del server: se il salvataggio fallisce l'interruttore torna
 * com'era e la riga lo dice. Ogni risposta del server aggiorna anche lo stato condiviso con la chat (`seguiti.js`). Niente `innerHTML`.
 */
import { t } from './lingua.js';
import { segnaSeguitiAccesi } from './seguiti.js';

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONE = '/api/v1/follow-up-settings';
const RIGA = 'followUpsToggle';

/** @param {Document} documento */
function creaRiga(documento) {
  const riga = documento.createElement('div');
  riga.className = 'talos-setting';
  riga.dataset.c = 'SettingRow';
  riga.dataset.settingRow = RIGA;
  const testi = documento.createElement('div');
  const etichetta = documento.createElement('label');
  etichetta.className = 'talos-setting__label';
  etichetta.setAttribute('for', `setting-${RIGA}`);
  const aiuto = documento.createElement('p');
  aiuto.className = 'talos-setting__help';
  aiuto.setAttribute('id', `settingsHelp-${RIGA}`);
  aiuto.setAttribute('role', 'status');
  testi.append(etichetta, aiuto);
  const interruttore = documento.createElement('input');
  interruttore.setAttribute('id', `setting-${RIGA}`);
  interruttore.setAttribute('type', 'checkbox');
  interruttore.className = 'talos-switch';
  interruttore.dataset.c = 'Switch';
  interruttore.setAttribute('role', 'switch');
  interruttore.setAttribute('aria-describedby', `settingsHelp-${RIGA}`);
  interruttore.disabled = true;
  riga.append(testi, interruttore);
  return { riga, etichetta, aiuto, interruttore };
}

/** @param {{ documento?: Document, fetchFn?: typeof fetch }} [o] */
export function montaSeguitiImpostazione({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!documento?.body || typeof fetchFn !== 'function') return null;
  /** @type {null | 'non-disponibile' | { acceso: boolean }} */
  let stato = null;
  /** @type {unknown} */
  let errore = null;
  /** @type {ReturnType<typeof creaRiga> | null} */
  let parti = null;
  let salvando = false;

  /** @param {'GET'|'POST'} metodo @param {{ acceso: boolean }} [corpo] */
  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONE, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || typeof dati?.data?.acceso !== 'boolean') throw Object.assign(new Error('follow-up-settings'), { code: dati?.error?.code ?? 'HTTP_ERROR' });
    segnaSeguitiAccesi(dati.data.acceso);
    return /** @type {{ acceso: boolean }} */ (dati.data);
  }

  function disegna() {
    const pannello = documento.body.querySelector('[data-settings-panel="chat"]');
    if (!pannello) return;
    const casa = pannello.querySelector('[data-settings-chat-controls]') ?? pannello;
    if (!parti) {
      parti = creaRiga(documento);
      parti.interruttore.addEventListener('change', salva);
    }
    /* subito dopo «Blocchi vivi nelle risposte», se c'è: le due righe che decidono cosa arriva sotto una risposta stanno insieme */
    const sorella = casa.querySelector('[data-setting-row="liveBlocksToggle"]');
    if (sorella && sorella.nextSibling !== parti.riga) sorella.after(parti.riga);
    else if (!sorella && parti.riga.parentNode !== casa) casa.append(parti.riga);
    parti.etichetta.textContent = t('seguiti.settings.title');
    const disponibile = stato !== null && stato !== 'non-disponibile';
    parti.aiuto.textContent = stato === 'non-disponibile' ? t('seguiti.settings.unavailable')
      : errore ? t('seguiti.settings.notSaved') : t('seguiti.settings.help');
    parti.interruttore.disabled = !disponibile || salvando;
    if (stato !== null && stato !== 'non-disponibile') parti.interruttore.checked = stato.acceso === true;
  }

  async function leggi() {
    try { stato = await chiama('GET'); } catch { stato = 'non-disponibile'; }
    errore = null; disegna();
  }

  async function salva() {
    if (!parti || stato === null || stato === 'non-disponibile') return;
    const voluto = parti.interruttore.checked === true;
    salvando = true; disegna(); parti.interruttore.checked = voluto;
    try { stato = await chiama('POST', { acceso: voluto }); errore = null; }
    catch (e) { errore = e; } // lo stato resta quello di prima: l'interruttore torna com'era al ridisegno
    finally { salvando = false; disegna(); }
  }

  /* Si rilegge ogni volta che si apre la scheda «Chat» (il modello o il telefono possono averla cambiata), e si ridisegna al cambio di
     lingua — `talos:lingua` parte dalla radice e non risale (`lingua.js`). */
  /** @param {Event} evento */
  const suClic = (evento) => { if (/** @type {any} */ (evento.target)?.closest?.('[data-settings-tab="chat"]')) void leggi(); };
  documento.addEventListener?.('click', suClic);
  documento.documentElement?.addEventListener?.(EVENTO_LINGUA, disegna);
  void leggi();
  return { leggi, disegna, distruggi() { documento.removeEventListener?.('click', suClic); documento.documentElement?.removeEventListener?.(EVENTO_LINGUA, disegna); } };
}
