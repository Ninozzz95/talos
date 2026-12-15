/*
 * Riga 31 (owner 11/12/2026, PROGETTO-31-FINESTRA-VERA, punti 3, 4 e 9; Q1 e Q3): la carta «FINESTRA DI LAVORO» in Impostazioni → Memoria e
 * contesto, sotto «Memoria del modello». TALOS compatta alla finestra VERA del modello (Q1: «Automatica» = tutta la finestra); qui la persona
 * sceglie, PER QUEL MODELLO, di lavorare in meno: Automatica, 200k / 400k / 600k / 900k sotto la finestra vera, e la finestra vera stessa
 * quando sta sotto 900k (Q3); un valore libero a passi di 50k sotto «Avanzate». Accanto a ogni voce il costo di un messaggio alla soglia
 * (memoria calda e fredda) dal listino; il piano ChatGPT dice «incluso nel piano», il motore locale «gratis, più lento»; un prezzo che non
 * si sa resta senza numero (punto 4). Zero carte e zero avvisi nuovi (sezione 7): il costo si scrive, non si chiede.
 *
 * Forma: la sorella `carta-memoria-modello.js` (testata, menu dei modelli col suo elenco, campo di casa, righe con «Togli») e
 * `carta-compattazione.js` (Avanzate col chevron, apertura dichiarata del menu dal salto della chat). Nessun controllo nuovo: i due menu
 * sono `select.talos-select`, li veste `calm-controls.js`. I numeri li dice il server (`GET /api/v1/context-settings/model-window`,
 * campo `finestraDiLavoro`); la scelta si scrive con `POST /api/v1/context-settings` (`finestreDiLavoro`), che la rifiuta comunque
 * fuori dai passi o sopra la finestra vera (`impostazioni-contesto.mjs`, `sceltaDiLavoroAmmessa`).
 * Fonti: Hermes `cli-config.yaml.example` (la lunghezza del contesto scritta per modello); Claude Code CHANGELOG.md:4418 (la finestra
 *   dell'auto-compattazione scelta fino a 1M) e :1738; Codex `model_info.rs` (la finestra di lavoro mai sopra quella del modello).
 */
import { t } from './lingua.js';
import { nomeModelloUmano } from './chat-foot.js';
import { leggiCataloghiDiretti, PROVIDER_DIRETTI } from './fonti-modelli.js';
import { nomeInteroDelModello } from './carta-memoria-modello.js';
import {
  EVENTO_SCEGLI_FINESTRA_DI_LAVORO, MOTORE_LOCALE, kiloToken, leggiFinestraLibera, vociDelMenu,
} from './finestra-di-lavoro.js';

const EVENTO_LINGUA = 'talos:lingua';
const URL_IMPOSTAZIONI = '/api/v1/context-settings';
const URL_FINESTRA = '/api/v1/context-settings/model-window';
/* Il server salva l'id senza `openrouter:` (lo stesso modello del selettore): la carta li confronta nella stessa forma */
const senzaOpenRouter = (id) => String(id ?? '').replace(/^openrouter:/u, '');

function creaScheda(documento) {
  const scheda = documento.createElement('div');
  scheda.className = 'talos-card talos-settings__section';
  scheda.dataset.c = 'SettingsSection';
  scheda.dataset.settingsCard = 'memoria-finestra-di-lavoro';
  scheda.setAttribute('role', 'group');
  scheda.setAttribute('aria-labelledby', 'settings-group-memoria-finestra-di-lavoro');
  const riga = (id, extra = '') => `<div class="talos-setting" data-c="SettingRow" data-setting-row="${id}"><div class="settings-field-info"><label class="talos-setting__label" for="setting-${id}" data-etichetta></label><p class="talos-setting__help" data-aiuto${extra}></p></div><div class="settings-field-control"><select id="setting-${id}" class="talos-select"></select></div></div>`;
  scheda.innerHTML = '<div class="settings-group__head" data-settings-group-head>'
    + '<h3 class="settings-group__title" id="settings-group-memoria-finestra-di-lavoro" data-settings-group-title="memoria-finestra-di-lavoro"></h3></div>'
    + '<p data-finestra-lavoro-descrizione></p>'
    + riga('finestraLavoroModello')
    + riga('finestraLavoroScelta', ' data-finestra-lavoro-soglie')
    + '<p class="talos-setting__help" data-finestra-lavoro-stato role="status" hidden></p>'
    + '<button type="button" class="talos-button talos-button--ghost talos-button--sm" aria-expanded="false" data-finestra-lavoro-avanzate><svg class="i i--sm" aria-hidden="true"><use href="#i-chevron"></use></svg><span></span></button>'
    + '<div data-finestra-lavoro-corpo hidden>'
    + '<label class="talos-stack talos-provider__field"><span data-finestra-lavoro-libera-etichetta></span>'
    + '<input class="talos-field__input" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" data-finestra-lavoro-libera aria-describedby="settingsHelp-finestraLavoroLibera"></label>'
    + '<p class="talos-setting__help" id="settingsHelp-finestraLavoroLibera" data-finestra-lavoro-libera-aiuto></p>'
    + '<button type="button" class="talos-button talos-button--secondary talos-button--sm" data-finestra-lavoro-salva></button></div>'
    + '<div data-finestra-lavoro-elenco></div>';
  return scheda;
}

/**
 * Le soglie della scelta attiva, scritte: «Compatta a 525k a fine giro, e subito a 630k.» — o perché non si sceglie (finestra non nota,
 * motore locale). PURA (salvo `t`), esportata per la prova.
 */
export function aiutoDelleSoglie(blocco, modello = '') {
  if (MOTORE_LOCALE.test(String(modello)) || blocco?.prezzi === 'locale') return t('varie.workingWindow.card.localHelp');
  if (!blocco || !Number.isSafeInteger(blocco.finestra) || !Array.isArray(blocco.scelte) || blocco.scelte.length < 2) return t('varie.workingWindow.card.unknownWindow');
  if (!Number.isSafeInteger(blocco.soglia)) return '';
  return Number.isSafeInteger(blocco.emergenza)
    ? t('varie.workingWindow.card.thresholds', { soglia: kiloToken(blocco.soglia), emergenza: kiloToken(blocco.emergenza) })
    : t('varie.workingWindow.card.threshold', { soglia: kiloToken(blocco.soglia) });
}

export function montaCartaFinestraDiLavoro({ documento = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis), win = globalThis } = {}) {
  if (!documento || typeof fetchFn !== 'function') return null;
  /* `stato`: null = non letto; { finestreDiLavoro } = la risposta del server; 'non-disponibile' = la rotta risponde con un errore */
  let stato = null; let scheda = null; let salvando = false; let messaggio = null; let modelli = []; let scelto = ''; let aperta = false;
  let numeroStato = 0; // come le sorelle: lo stato lo scrive l'ultima domanda, non l'ultima risposta
  let blocco = null; let numeroBlocco = 0; // `finestraDiLavoro` del server per `scelto`

  async function chiama(metodo, corpo) {
    const risposta = await fetchFn(URL_IMPOSTAZIONI, { method: metodo, credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const dati = await risposta.json().catch(() => null);
    if (!risposta.ok || !dati?.data) throw Object.assign(new Error('context-settings'), { code: dati?.error?.code ?? 'HTTP_ERROR' });
    return { finestreDiLavoro: dati.data.finestreDiLavoro && typeof dati.data.finestreDiLavoro === 'object' ? dati.data.finestreDiLavoro : {} };
  }
  const leggiJson = async (url) => { const r = await fetchFn(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }); const d = await r.json().catch(() => null); return r.ok ? d?.data ?? null : null; };

  /* Lo stesso elenco della sorella: prima i modelli delle tue conversazioni (dalla più recente, ANCHE i locali: per loro la carta dice
     «gratis, più lento»), poi i piani e le chiavi, poi il catalogo. */
  async function leggiModelli() {
    const [cloud, diretti, conversazioni] = await Promise.allSettled([leggiJson('/api/v1/models'), leggiCataloghiDiretti(leggiJson), leggiJson('/api/v1/sessions')]);
    const voci = new Map();
    const metti = (id, nome) => { if (typeof id === 'string' && id && !voci.has(id)) voci.set(id, { nome: typeof nome === 'string' && nome ? nome : nomeModelloUmano(id), daCatalogo: typeof nome === 'string' && Boolean(nome) }); };
    const usate = (Array.isArray(conversazioni.value?.items) ? conversazioni.value.items : [])
      .map((c) => ({ id: c?.modello, quando: Date.parse(c?.ultimaRispostaAlle ?? c?.avviataAlle ?? '') || 0 }))
      .filter((c) => typeof c.id === 'string' && c.id).sort((a, b) => b.quando - a.quando);
    for (const c of usate) metti(c.id);
    const perFornitore = diretti.value?.perFornitore ?? {};
    for (const fonte of ['chatgpt', ...PROVIDER_DIRETTI.map((p) => p.id).filter((id) => id !== 'chatgpt')]) for (const m of (perFornitore[fonte] ?? [])) metti(m?.id, m?.nome);
    for (const m of (cloud.value?.modelli ?? [])) metti(m?.id, m?.nome);
    modelli = [...voci.entries()].map(([id, voce]) => ({ id, ...voce }));
  }
  const nomeDi = (id) => { const m = modelli.find((x) => x.id === id || senzaOpenRouter(x.id) === senzaOpenRouter(id)); return nomeInteroDelModello(id, m?.daCatalogo ? m.nome : null); };

  async function leggiBlocco() {
    const mio = ++numeroBlocco; const per = scelto;
    let letta = null;
    if (per) { try { letta = await leggiJson(`${URL_FINESTRA}?model=${encodeURIComponent(per)}`); } catch { letta = null; } }
    if (mio !== numeroBlocco) return;
    blocco = letta && letta.modello === per && letta.finestraDiLavoro && typeof letta.finestraDiLavoro === 'object' ? letta.finestraDiLavoro : null;
    disegna();
  }

  function riempi(select, voci, valore) {
    const firma = JSON.stringify(voci);
    if (select.dataset.firma !== firma) {
      select.replaceChildren(...voci.map((v) => { const o = documento.createElement('option'); o.value = v.valore; o.textContent = v.testo; return o; }));
      select.dataset.firma = firma;
    }
    select.value = valore;
    select.title = voci.find((v) => v.valore === valore)?.testo ?? '';
  }

  function vociDeiModelli(scritte) {
    const voci = modelli.map((m) => ({ valore: m.id, testo: nomeDi(m.id) }));
    for (const id of Object.keys(scritte)) if (!voci.some((v) => senzaOpenRouter(v.valore) === id)) voci.unshift({ valore: id, testo: nomeDi(id) });
    if (!scelto && voci.length) scelto = voci[0].valore;
    if (scelto && !voci.some((v) => v.valore === scelto)) voci.unshift({ valore: scelto, testo: nomeDi(scelto) });
    return voci;
  }

  /* L'apertura dichiarata di `carta-compattazione.js` (F8): fuoco sul controllo, e un clic solo se il menu è chiuso */
  function apriSelect(select) {
    win.requestAnimationFrame?.(() => {
      const controllo = select.closest('.settings-field-control')?.querySelector('.calm-select') ?? select;
      controllo.focus?.({ preventScroll: true });
      if (controllo.getAttribute?.('aria-expanded') !== 'true') controllo.click?.();
    });
  }

  function disegna() {
    const pannello = documento.getElementById('setting-panel-memoria');
    if (!pannello || stato === null) { scheda?.remove(); return; }
    if (!scheda) {
      scheda = creaScheda(documento);
      const q0 = (s) => scheda.querySelector(s);
      q0('#setting-finestraLavoroModello').addEventListener('change', (e) => { scelto = e.target.value; messaggio = null; blocco = null; q0('[data-finestra-lavoro-libera]').value = ''; disegna(); void leggiBlocco(); });
      q0('#setting-finestraLavoroScelta').addEventListener('change', (e) => { const v = e.target.value; void scrivi(scelto, v === 'auto' ? 'auto' : Number(v)); });
      q0('[data-finestra-lavoro-avanzate]').addEventListener('click', () => { aperta = !aperta; disegna(); });
      q0('[data-finestra-lavoro-salva]').addEventListener('click', () => { void salvaDalCampo(); });
      q0('[data-finestra-lavoro-libera]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void salvaDalCampo(); } });
    }
    const sorella = pannello.querySelector('[data-settings-card="memoria-modello"]') ?? pannello.querySelector('[data-settings-card="memoria-compattazione"]');
    if (sorella && sorella.nextElementSibling !== scheda) sorella.after(scheda); else if (!scheda.isConnected) pannello.append(scheda);
    const q = (s) => scheda.querySelector(s);
    q('.settings-group__title').textContent = t('varie.workingWindow.card.title');
    q('[data-finestra-lavoro-descrizione]').textContent = t('varie.workingWindow.card.description');
    const rigaM = q('[data-setting-row="finestraLavoroModello"]'); const rigaS = q('[data-setting-row="finestraLavoroScelta"]');
    rigaM.querySelector('[data-etichetta]').textContent = t('varie.workingWindow.card.modelLabel');
    const aiutoM = rigaM.querySelector('[data-aiuto]'); aiutoM.textContent = ''; aiutoM.hidden = true;
    rigaS.querySelector('[data-etichetta]').textContent = t('varie.workingWindow.card.windowLabel');

    const letta = stato !== 'non-disponibile';
    const statoRiga = q('[data-finestra-lavoro-stato]');
    const testoStato = !letta ? t('varie.contextEngine.card.unavailable') : messaggio ? t(messaggio) : '';
    statoRiga.textContent = testoStato; statoRiga.hidden = !testoStato;
    statoRiga.setAttribute('role', messaggio === 'varie.workingWindow.card.saved' ? 'status' : 'alert');
    statoRiga.style.color = (messaggio && messaggio !== 'varie.workingWindow.card.saved') || !letta ? 'var(--talos-warning)' : '';

    const scritte = letta ? stato.finestreDiLavoro : {};
    const selM = q('#setting-finestraLavoroModello'); const selS = q('#setting-finestraLavoroScelta');
    riempi(selM, vociDeiModelli(scritte), scelto);
    const mio = blocco;
    const voci = vociDelMenu(mio, scelto);
    const sceltaOra = mio ? String(mio.scelta ?? 'auto') : 'auto';
    riempi(selS, voci.length ? voci : [{ valore: 'auto', testo: t('varie.workingWindow.card.auto') }], voci.some((v) => v.valore === sceltaOra) ? sceltaOra : 'auto');
    const sceglibile = Boolean(mio) && Array.isArray(mio.scelte) && mio.scelte.length > 1 && !MOTORE_LOCALE.test(scelto);
    const aiutoS = rigaS.querySelector('[data-aiuto]'); const soglie = aiutoDelleSoglie(mio, scelto);
    aiutoS.textContent = mio || MOTORE_LOCALE.test(scelto) ? soglie : ''; aiutoS.hidden = !aiutoS.textContent;
    selM.disabled = salvando || !letta; selS.disabled = salvando || !letta || !sceglibile;

    const avanzate = q('[data-finestra-lavoro-avanzate]'); avanzate.hidden = !letta || !sceglibile;
    avanzate.setAttribute('aria-expanded', String(aperta)); avanzate.querySelector('span').textContent = t('varie.compaction.card.advanced');
    avanzate.style.cssText = 'justify-self:start;gap:6px'; avanzate.querySelector('svg').style.transform = aperta ? 'rotate(180deg)' : '';
    q('[data-finestra-lavoro-corpo]').hidden = !aperta || !letta || !sceglibile;
    q('[data-finestra-lavoro-libera-etichetta]').textContent = t('varie.workingWindow.card.freeLabel');
    q('[data-finestra-lavoro-libera-aiuto]').textContent = sceglibile
      ? t('varie.workingWindow.card.freeHelp', { passo: kiloToken(mio.passo ?? 50_000), minima: kiloToken(mio.minima ?? 100_000), massima: kiloToken(mio.massima) }) : '';
    const campo = q('[data-finestra-lavoro-libera]'); campo.disabled = salvando || !sceglibile;
    campo.placeholder = sceglibile && Number.isSafeInteger(mio.token) ? kiloToken(mio.token) : '';
    const salva = q('[data-finestra-lavoro-salva]'); salva.textContent = t('varie.workingWindow.card.save'); salva.style.justifySelf = 'start';
    salva.disabled = salvando || !sceglibile;

    const elenco = q('[data-finestra-lavoro-elenco]');
    const righe = Object.entries(scritte).filter(([, token]) => Number.isSafeInteger(token));
    elenco.replaceChildren(...(righe.length ? righe.map(([id, token]) => {
      const riga = documento.createElement('div');
      riga.className = 'talos-setting'; riga.dataset.c = 'SettingRow'; riga.dataset.finestraLavoroScritta = id;
      const testo = documento.createElement('p'); testo.className = 'talos-setting__help'; testo.style.maxWidth = 'none';
      testo.textContent = t('varie.workingWindow.card.row', { modello: nomeDi(id), n: kiloToken(token) });
      const togli = documento.createElement('button'); togli.type = 'button'; togli.className = 'talos-button talos-button--ghost talos-button--sm';
      togli.textContent = t('varie.workingWindow.card.remove'); togli.disabled = salvando;
      togli.setAttribute('aria-label', `${t('varie.workingWindow.card.remove')} · ${nomeDi(id)}`);
      togli.addEventListener('click', () => { void scrivi(id, 'auto'); });
      riga.append(testo, togli);
      return riga;
    }) : [Object.assign(documento.createElement('p'), { className: 'talos-setting__help', textContent: t('varie.workingWindow.card.none') })]));
  }

  async function leggi({ conModelli = true } = {}) {
    const mia = ++numeroStato;
    let letto;
    try { letto = await chiama('GET'); } catch { letto = 'non-disponibile'; }
    if (mia !== numeroStato) return;
    stato = letto; disegna();
    if (conModelli && stato !== 'non-disponibile') { await leggiModelli().catch(() => {}); disegna(); await leggiBlocco(); }
  }

  async function scrivi(id, valore) {
    if (stato === null || stato === 'non-disponibile' || !id) return;
    salvando = true; disegna();
    try { stato = await chiama('POST', { finestreDiLavoro: { [id]: valore } }); messaggio = 'varie.workingWindow.card.saved'; }
    catch (e) { messaggio = e?.code === 'CTX_SETTINGS_INVALID' ? 'varie.workingWindow.card.notSavedRange' : 'varie.workingWindow.card.notSaved'; } // lo stato resta quello di prima
    finally { numeroStato += 1; salvando = false; disegna(); await leggiBlocco(); }
  }

  async function salvaDalCampo() {
    if (!scheda || !blocco) return;
    const campo = scheda.querySelector('[data-finestra-lavoro-libera]');
    const letto = leggiFinestraLibera(campo.value, { minima: blocco.minima, massima: blocco.massima, passo: blocco.passo, vera: blocco.finestra });
    if (!letto.ok) { messaggio = 'varie.workingWindow.card.invalid'; disegna(); return; } // il valore resta nel campo, col messaggio sotto
    await scrivi(scelto, letto.valore);
    if (messaggio === 'varie.workingWindow.card.saved') campo.value = '';
  }

  const suClic = (evento) => { if (evento.target?.closest?.('[data-settings-tab="memoria"]')) void leggi(); };
  /* «Cambia» dalla scheda Contesto: chi apre le Impostazioni è `app.js`; qui il modello della chat e il menu delle finestre aperto */
  const suScegli = (evento) => {
    const modello = evento?.detail?.modello;
    if (typeof modello === 'string' && modello.trim()) { scelto = modello.trim(); blocco = null; messaggio = null; }
    void leggi().then(() => { if (scheda && stato !== 'non-disponibile') { disegna(); scheda.scrollIntoView?.({ block: 'center' }); apriSelect(scheda.querySelector('#setting-finestraLavoroScelta')); } });
  };
  documento.addEventListener('click', suClic);
  documento.addEventListener(EVENTO_SCEGLI_FINESTRA_DI_LAVORO, suScegli);
  documento.documentElement.addEventListener(EVENTO_LINGUA, disegna);
  void leggi({ conModelli: false });
  return {
    leggi, disegna,
    distruggi() { documento.removeEventListener('click', suClic); documento.removeEventListener(EVENTO_SCEGLI_FINESTRA_DI_LAVORO, suScegli); documento.documentElement.removeEventListener(EVENTO_LINGUA, disegna); },
  };
}

