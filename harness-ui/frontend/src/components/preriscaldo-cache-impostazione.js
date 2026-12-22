/*
 * VELOCITA V1.2 (riga 309), cura 4 — «Preriscaldo della cache (Anthropic)» in Impostazioni → Strumenti agente e permessi.
 * Accesa di serie: mentre la persona scrive, TALOS prepara la memoria del modello e la risposta arriva prima, a poco prezzo.
 * Copia della carta di CodeMode (`codemode-impostazione.js`): stessa riga-interruttore, subito dopo CodeMode e prima di «Origine della
 * ricerca web». Lo stato a schermo lo scrive SOLO la risposta del server; se il salvataggio fallisce l interruttore torna com era e lo dice.
 * A ogni lettura e salvataggio riusciti lancia `talos:preriscaldo-cache` ({ acceso }): lo ascolta il preriscaldo al tasto.
 */
import { t } from './lingua.js';
import { EVENTO_IMPOSTAZIONE } from './preriscaldo-al-tasto.js';

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONI = '/api/v1/cache-prewarm-settings';
const RIGA = 'cachePrewarmToggle';
const CARTA = 'tools-cache-prewarm';

function creaScheda(documento) {
  const scheda = documento.createElement('div');
  scheda.className = 'talos-card talos-settings__section';
  scheda.dataset.c = 'SettingsSection';
  scheda.dataset.settingsCard = CARTA;
  scheda.setAttribute('role', 'group');
  scheda.setAttribute('aria-labelledby', `settings-group-${CARTA}`);
  const testata = documento.createElement('div');
  testata.className = 'settings-group__head';
  testata.dataset.settingsGroupHead = '';
  const titolo = documento.createElement('h3');
  titolo.className = 'settings-group__title';
  titolo.setAttribute('id', `settings-group-${CARTA}`);
  titolo.dataset.settingsGroupTitle = CARTA;
  const conteggio = documento.createElement('span');
  conteggio.className = 'settings-group__count';
  conteggio.dataset.settingsGroupCount = '';
  conteggio.hidden = true;
  testata.append(titolo, conteggio);
  const descrizione = documento.createElement('p');
  descrizione.dataset.preriscaldoDescrizione = '';
  scheda.append(testata, descrizione);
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
  scheda.append(riga);
  return { scheda, titolo, descrizione, etichetta, aiuto, interruttore };
}

export function montaPreriscaldoCacheImpostazione({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!documento || typeof fetchFn !== 'function') return null;
  /* `stato`: null = non ancora letto; { acceso } = la risposta del server; 'non-disponibile' = la rotta risponde con un errore. */
  let stato = null; let errore = null; let parti = null; let salvando = false;

  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONI, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || typeof dati?.data?.acceso !== 'boolean') throw Object.assign(new Error('cache-prewarm-settings'), { code: dati?.error?.code ?? 'HTTP_ERROR' });
    return { acceso: dati.data.acceso };
  }

  function annuncia() {
    if (stato === null || stato === 'non-disponibile' || typeof globalThis.CustomEvent !== 'function') return;
    documento.documentElement?.dispatchEvent?.(new globalThis.CustomEvent(EVENTO_IMPOSTAZIONE, { detail: { acceso: stato.acceso } }));
  }

  function disegna() {
    const pannello = documento.getElementById?.('setting-panel-tools');
    if (!pannello) return;
    if (!parti || !parti.scheda.isConnected) {
      parti = creaScheda(documento);
      parti.interruttore.addEventListener('change', salva);
      /* prima della carta FISSA della ricerca (dopo CodeMode, montata prima); senza, prima delle azioni; senza, in fondo */
      const dopo = pannello.querySelector('[data-settings-card="tools-search"]');
      const azioni = pannello.querySelector(':scope > .talos-settings__actions');
      if (dopo) dopo.before(parti.scheda); else if (azioni) azioni.before(parti.scheda); else pannello.append(parti.scheda);
    }
    parti.titolo.textContent = t('varie.cachePrewarm.title');
    parti.descrizione.textContent = t('varie.cachePrewarm.description');
    parti.etichetta.textContent = t('varie.cachePrewarm.label');
    const disponibile = stato !== null && stato !== 'non-disponibile';
    parti.aiuto.textContent = stato === 'non-disponibile' ? t('varie.cachePrewarm.unavailable')
      : errore ? t('varie.cachePrewarm.notSaved') : t('varie.cachePrewarm.help');
    parti.interruttore.disabled = !disponibile || salvando;
    if (disponibile) parti.interruttore.checked = stato.acceso === true;
  }

  async function leggi() {
    try { stato = await chiama('GET'); annuncia(); } catch { stato = 'non-disponibile'; }
    errore = null; disegna();
  }

  async function salva() {
    if (!parti || stato === null || stato === 'non-disponibile' || salvando) return;
    const voluto = parti.interruttore.checked === true;
    salvando = true; disegna(); parti.interruttore.checked = voluto;
    try { stato = await chiama('POST', { acceso: voluto }); errore = null; annuncia(); }
    catch (e) { errore = e; } // lo stato resta quello di prima: l interruttore torna com era al ridisegno
    finally { salvando = false; disegna(); }
  }

  /* Si rilegge a ogni apertura della scheda «Strumenti» (il modello o il telefono possono averla cambiata) e si ridisegna al cambio di lingua. */
  const suClic = (evento) => { if (evento.target?.closest?.('[data-settings-tab="tools"]')) void leggi(); };
  documento.addEventListener?.('click', suClic);
  documento.documentElement?.addEventListener?.(EVENTO_LINGUA, disegna);
  void leggi();
  return { leggi, disegna, salva, distruggi() { documento.removeEventListener?.('click', suClic); documento.documentElement?.removeEventListener?.(EVENTO_LINGUA, disegna); } };
}
