/*
 * TALOS Cyber B5, giro 2 (16/12/2026) — «FUNZIONI CYBER» in Impostazioni → Sicurezza e privacy: l'interruttore VERO della Console Kali.
 * Prima la Console rimandava a «Impostazioni › Sicurezza», dove l'interruttore non c'era. Spente di serie.
 * Una porta: `GET/POST /api/v1/cyber/settings` (`src/http-app.mjs`, `src/kali-del-server.mjs` `impostazioneCyber`). La scrittura passa dal
 * gettone, dal gesto della finestra (Origin della stessa porta, Sec-Fetch-Site same-origin, JSON) e mai da un'origine remota. Se
 * l'interruttore o la cartella `.cyber` sono un collegamento, il server risponde `motivo: 'collegamento'`: la riga resta spenta e lo dice.
 * Forma e comportamento: la carta di «Catalogo pubblico dei modelli» (`catalogo-pubblico-impostazione.js`), copiata riga per riga; lo
 * stato a schermo lo scrive SOLO la risposta del server. Posto: subito DOPO «Catalogo pubblico dei modelli» (o «Link dalla chat»).
 */
import { t } from './lingua.js';

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONI = '/api/v1/cyber/settings';
const RIGA = 'cyberFeaturesToggle';

function creaScheda(documento) {
  const scheda = documento.createElement('div');
  scheda.className = 'talos-card talos-settings__section';
  scheda.dataset.c = 'SettingsSection';
  scheda.dataset.settingsCard = 'privacy-cyber';
  scheda.setAttribute('role', 'group');
  scheda.setAttribute('aria-labelledby', 'settings-group-privacy-cyber');
  const testata = documento.createElement('div');
  testata.className = 'settings-group__head';
  testata.dataset.settingsGroupHead = '';
  const titolo = documento.createElement('h3');
  titolo.className = 'settings-group__title';
  titolo.setAttribute('id', 'settings-group-privacy-cyber');
  const conteggio = documento.createElement('span');
  conteggio.className = 'settings-group__count';
  conteggio.dataset.settingsGroupCount = '';
  conteggio.hidden = true;
  testata.append(titolo, conteggio);
  const descrizione = documento.createElement('p');
  descrizione.dataset.cyberDescrizione = '';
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

/** Il posto della carta: subito dopo «Catalogo pubblico» o «Link dalla chat» se ci sono, altrimenti in cima. */
export function mettiNelPannello(pannello, scheda) {
  const link = pannello.querySelector(':scope > [data-settings-card="privacy-public-catalog"]') ?? pannello.querySelector(':scope > [data-settings-card="privacy-link"]');
  if (link) { if (link.nextElementSibling !== scheda) link.after(scheda); return; }
  if (pannello.firstElementChild !== scheda) pannello.insertBefore(scheda, pannello.firstElementChild);
}

export function montaCyberImpostazione({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (!documento || typeof fetchFn !== 'function') return null;
  /* `stato`: null = non ancora letto; { acceso, collegamento } = la risposta del server; 'non-disponibile' = la rotta risponde con un errore. */
  let stato = null; let errore = null; let parti = null; let salvando = false;

  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONI, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || typeof dati?.data?.acceso !== 'boolean') throw Object.assign(new Error('cyber-settings'), { code: dati?.error?.code ?? 'HTTP_ERROR' });
    return { acceso: dati.data.acceso === true && dati.data.motivo === undefined, collegamento: dati.data.motivo === 'collegamento' };
  }

  function disegna() {
    const pannello = documento.getElementById?.('setting-panel-privacy');
    if (!pannello) return;
    if (!parti || !parti.scheda.isConnected) {
      parti = creaScheda(documento);
      parti.interruttore.addEventListener('change', salva);
    }
    mettiNelPannello(pannello, parti.scheda);
    parti.titolo.textContent = t('cyber.impostazione.titolo');
    parti.descrizione.textContent = t('cyber.impostazione.descrizione');
    parti.etichetta.textContent = t('cyber.impostazione.etichetta');
    const disponibile = stato !== null && stato !== 'non-disponibile';
    const bloccato = disponibile && stato.collegamento === true;
    parti.aiuto.textContent = stato === 'non-disponibile' ? t('cyber.impostazione.nonDisponibile')
      : errore ? t('cyber.impostazione.nonSalvata') : bloccato ? t('cyber.impostazione.collegamento') : t('cyber.impostazione.aiuto');
    parti.interruttore.disabled = !disponibile || salvando || bloccato;
    if (disponibile) parti.interruttore.checked = stato.acceso === true;
  }

  async function leggi() {
    try { stato = await chiama('GET'); } catch { stato = 'non-disponibile'; }
    errore = null; disegna();
  }

  async function salva() {
    if (!parti || stato === null || stato === 'non-disponibile' || salvando || stato.collegamento) return;
    const voluto = parti.interruttore.checked === true;
    salvando = true; disegna(); parti.interruttore.checked = voluto;
    try { stato = await chiama('POST', { acceso: voluto }); errore = null; }
    catch (e) { errore = e; } // lo stato resta quello di prima: l'interruttore torna com'era al ridisegno
    finally { salvando = false; disegna(); }
  }

  /* Si rilegge a ogni apertura della scheda «Privacy» e si ridisegna al cambio di lingua. */
  const suClic = (evento) => { if (evento.target?.closest?.('[data-settings-tab="privacy"]')) void leggi(); };
  documento.addEventListener?.('click', suClic);
  documento.documentElement?.addEventListener?.(EVENTO_LINGUA, disegna);
  void leggi();
  return { leggi, disegna, salva, distruggi() { documento.removeEventListener?.('click', suClic); documento.documentElement?.removeEventListener?.(EVENTO_LINGUA, disegna); } };
}
