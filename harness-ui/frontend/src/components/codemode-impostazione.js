/*
 * CodeMode (decisione 265, rifatto sulla 0.2.6) — «UNISCI I PASSI IN UN PICCOLO PROGRAMMA» in Impostazioni → Strumenti agente e permessi.
 * Spenta di serie: il server risponde `acceso: false` finché la persona non la accende qui o approva `app_settings` (voce `tools.codeMode`,
 * dietro la carta dei permessi). Vale dal messaggio dopo, senza riavviare. Come Codex (`code_mode`, `default_enabled: false`) e Claude Code
 * («Code Mode, an experimental opt-in», CHANGELOG.md:1409).
 *
 * Forma: la carta con la riga-interruttore di «Uso del computer» (`computer-use-impostazione.js`), senza segno, prima di «Origine della
 * ricerca web». Lo stato a schermo lo scrive SOLO la risposta del server: se il salvataggio fallisce l'interruttore torna com'era e la riga
 * lo dice. Costruita elemento per elemento (niente `innerHTML`).
 */
import { t } from './lingua.js';

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONI = '/api/v1/code-mode-settings';
const RIGA = 'codeModeToggle';
const CARTA = 'tools-code-mode';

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
  descrizione.dataset.codeModeDescrizione = '';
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

export function montaCodeModeImpostazione({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!documento || typeof fetchFn !== 'function') return null;
  /* `stato`: null = non ancora letto; { acceso } = la risposta del server; 'non-disponibile' = la rotta risponde con un errore. */
  let stato = null; let errore = null; let parti = null; let salvando = false;

  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONI, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || typeof dati?.data?.acceso !== 'boolean') throw Object.assign(new Error('code-mode-settings'), { code: dati?.error?.code ?? 'HTTP_ERROR' });
    return { acceso: dati.data.acceso };
  }

  function disegna() {
    const pannello = documento.getElementById?.('setting-panel-tools');
    if (!pannello) return;
    if (!parti || !parti.scheda.isConnected) {
      parti = creaScheda(documento);
      parti.interruttore.addEventListener('change', salva);
      /* prima della carta FISSA della ricerca (come «Uso del computer», decisione 331); senza, prima delle azioni; senza, in fondo.
         28/12 (FORME-07): se il preriscaldo della cache ha risposto prima, si mette prima di lui: l'ordine non dipende da chi risponde prima */
      const dopo = pannello.querySelector('[data-settings-card="tools-cache-prewarm"]') ?? pannello.querySelector('[data-settings-card="tools-search"]');
      const azioni = pannello.querySelector(':scope > .talos-settings__actions');
      if (dopo) dopo.before(parti.scheda); else if (azioni) azioni.before(parti.scheda); else pannello.append(parti.scheda);
    }
    parti.titolo.textContent = t('varie.codeMode.title');
    parti.descrizione.textContent = t('varie.codeMode.description');
    parti.etichetta.textContent = t('varie.codeMode.label');
    const disponibile = stato !== null && stato !== 'non-disponibile';
    parti.aiuto.textContent = stato === 'non-disponibile' ? t('varie.codeMode.unavailable')
      : errore ? t('varie.codeMode.notSaved') : t('varie.codeMode.help');
    parti.interruttore.disabled = !disponibile || salvando;
    if (disponibile) parti.interruttore.checked = stato.acceso === true;
  }

  async function leggi() {
    try { stato = await chiama('GET'); } catch { stato = 'non-disponibile'; }
    errore = null; disegna();
  }

  async function salva() {
    if (!parti || stato === null || stato === 'non-disponibile' || salvando) return;
    const voluto = parti.interruttore.checked === true;
    salvando = true; disegna(); parti.interruttore.checked = voluto;
    try { stato = await chiama('POST', { acceso: voluto }); errore = null; }
    catch (e) { errore = e; } // lo stato resta quello di prima: l'interruttore torna com'era al ridisegno
    finally { salvando = false; disegna(); }
  }

  /* Si rilegge a ogni apertura della scheda «Strumenti» (il modello o il telefono possono averla cambiata) e si ridisegna al cambio di lingua. */
  const suClic = (evento) => { if (evento.target?.closest?.('[data-settings-tab="tools"]')) void leggi(); };
  documento.addEventListener?.('click', suClic);
  documento.documentElement?.addEventListener?.(EVENTO_LINGUA, disegna);
  void leggi();
  return { leggi, disegna, salva, distruggi() { documento.removeEventListener?.('click', suClic); documento.documentElement?.removeEventListener?.(EVENTO_LINGUA, disegna); } };
}
