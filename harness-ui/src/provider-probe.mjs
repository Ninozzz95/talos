/**
 * «Questa chiave funziona davvero?» — la domanda che il pannello Provider non
 * sapeva porre.
 *
 * ## Perché esiste
 *
 * Owner, 03/9: la scheda Provider «è bruttissima», e guardandola è emerso un
 * difetto più grave dell'estetica: si poteva salvare una chiave e non sapere
 * MAI se era buona. Lo stato diceva «Chiave presente sul server» — cioè che
 * una stringa era stata scritta da qualche parte, non che il provider la
 * accetti. Sono due cose diverse, e la seconda è l'unica che interessa a chi
 * sta per lanciare una sessione.
 *
 * ⭐ Ricerca 03/9 (docs.openwebui.com — «Connect a provider»; auth0 «check
 * connection status»): il pattern affermato è una verifica esplicita che
 * chiama davvero il provider e riporta l'esito con le sue parole — 200 =
 * credenziale sufficiente, 401 = non autorizzata. Non un controllo di forma
 * sulla stringa.
 *
 * ## Cosa fa, e cosa NON fa
 *
 * La sonda ordinaria chiede l'ELENCO DEI MODELLI, quando documentato, senza
 * generare token. P-J: quando manca, lo dichiara; la sonda minima di generazione
 * si può eseguire solo passando consentiGenerazione: true. Può consumare quota
 * o credito e non viene attivata dalla rotta HTTP ordinaria.
 *
 * ⛔ Non prova che una GENERAZIONE riuscirà: una chiave valida può avere
 * credito esaurito o un modello negato. Prova che il provider ci riconosce, e
 * la UI non dice più di questo.
 *
 * ⛔ La chiave non esce mai da qui verso il browser: entra dal portachiavi,
 * viaggia nell'intestazione, e di ritorno va solo l'esito.
 */

import { ID_CON_CREDENZIALE, REGISTRO_FORNITORI, catalogoDiRiservaPer } from './provider-registry.mjs';
// P-K
import { destinazioneCloud } from './provider-auth-cloud.mjs';
import { leggiRuntimeAgenteEsterno, connettiAgenteAcp } from './acp-agent.mjs'; // P-L-bis

/**
 * Come si chiede l'elenco dei modelli a ciascuno.
 *
 * ⛔ Una tabella e non un `if` per provider: quando se ne aggiunge uno, il
 * posto dove scriverlo è uno solo e si vede subito cosa manca. E ogni riga
 * dice come si autentica QUEL provider — sono tre schemi diversi (Bearer,
 * `x-api-key`, chiave in query), e confonderli è il modo tipico di ottenere
 * un 401 che sembra «chiave sbagliata» quando è «intestazione sbagliata».
 *
 * ⛔⛔ 12/09 — P-A: la tabella era GIÀ la forma giusta, e per questo non si riscrive: le si toglie
 *   il suo elenco e le si dà quello del registro (§6c dell'inventario). Il commento qui sopra
 *   prometteva «il posto dove scriverlo è uno solo» — era vero dentro questo file, e falso nel
 *   repo: gli stessi sette nomi stavano in altri dodici posti. Adesso la promessa è mantenuta.
 */
export const SONDE_PROVIDER = Object.freeze(Object.fromEntries(ID_CON_CREDENZIALE.map((id) => {
  const sonda = REGISTRO_FORNITORI[id].sonda;
  return [id, Object.freeze({
    ...(sonda.urlAssoluto ? { urlAssoluto: sonda.urlAssoluto } : { percorso: sonda.percorso }),
    auth: sonda.auth,
    attiva: sonda.attiva !== false,
    conta: sonda.conta,
    ...(sonda.dallaRadice ? { dallaRadice: true } : {}),
    ...(sonda.catalogoPubblico ? { catalogoPubblico: true } : {}),
    // P-J — descrizione della sonda minima, mai un'autorizzazione implicita a generare.
    ...(sonda.richiestaMinima ? { richiestaMinima: sonda.richiestaMinima } : {}),
    // CLI-REQ-06 — il wire viaggia con la sonda: è ciò che dice COME si legge la risposta minima,
    // e una tabella iniettata nei test deve poterlo dichiarare senza passare dal registro.
    wire: REGISTRO_FORNITORI[id].wire,
  })];
})));

/**
 * Gli esiti che la UI sa disegnare. Nessun altro valore esce da qui.
 *
 * ⛔ `non-sondabile` è il sesto, aggiunto il 12/09 col registro: è il fornitore il cui elenco
 *   modelli risponde 401 **anche con una chiave buona** (in Hermes è il caso Xiaomi MiMo,
 *   `supports_health_check=False`). Senza quello stato la sonda **accuserebbe una chiave valida**
 *   — cioè esattamente il difetto contro cui questa sonda è nata. Oggi nessuno dei nostri lo
 *   dichiara: la riga esiste perché il primo che lo farà non debba inventarsi uno stato.
 */
export const ESITI_SONDA = Object.freeze(['collegato', 'non-autorizzato', 'irraggiungibile', 'non-provabile', 'non-sondabile', 'errore']);

/**
 * I fornitori il cui catalogo si chiede **a loro**, e che hanno una scheda propria nel selettore.
 *
 * ⛔ Era un array letterale dentro la funzione — `['openai','anthropic','gemini']`, il terzo dei
 *   tredici elenchi. Adesso è il registro a dirlo: `catalogo.inUI` (ha una scheda) più
 *   `catalogo.fonte === 'fornitore'` (il catalogo arriva dalla sua API, non da un motore locale —
 *   LM Studio ha la scheda ma il suo elenco lo dà il runtime che lo carica e lo scarica già).
 */
export const CATALOGHI_DIRETTI = Object.freeze(
  Object.values(REGISTRO_FORNITORI).filter((r) => r.catalogo?.inUI === true && r.catalogo?.fonte === 'fornitore').map((r) => r.id),
);

export class ProviderProbeError extends Error {
  /** @param {{chiave?: string, params?: object}} [dettaglio] la chiave del dizionario e i valori, se il testo arriva alla persona */
  constructor(message, code = 'PROVIDER_PROBE_FAILED', dettaglio = null) {
    super(message);
    this.name = 'ProviderProbeError';
    this.code = code;
    if (dettaglio?.chiave) { this.chiave = dettaglio.chiave; if (dettaglio.params) this.params = dettaglio.params; }
  }
}

/*
 * ⛔⛔ K4a (03/10/2026, owner: «ogni singola parola nella app deve essere sia in inglese che in italiano») — il `motivo` di una
 *   prova arriva a schermo (`provider-card.js`: la riga sotto il fornitore quando la prova non è `collegato`). Non è più prosa
 *   italiana: `motivo` porta la frase INGLESE (riserva per la CLI e per chi non ha il dizionario), `motivoChiave` la chiave
 *   dell'area `server` del dizionario dell'interfaccia (`server.probe.…`) e `motivoParams` i valori. Il fornitore si dice col
 *   suo nome (`provider`); i quattro che hanno una parola italiana nel nome portano anche `providerChiave`.
 *   Stesso schema del «contenuto sospetto» (8d894b012). Ricerca 03/10/2026: codice stabile + valori + riserva inglese,
 *   tradotto dal cliente (Google AIP-193; Hermes `agent/i18n.py:1`).
 */
const motivoDi = (testo, chiave, params) => ({ motivo: testo, motivoChiave: chiave, ...(params ? { motivoParams: params } : {}) });
/** Il motivo di un errore già costruito altrove: con la sua chiave se l'ha, altrimenti il solo testo (mai una chiave inventata). */
const motivoDaErrore = (errore) => (errore?.chiave ? motivoDi(errore.message, errore.chiave, errore.params) : { motivo: errore?.message });


function urlDellaSonda(sonda, endpoint) {
  if (sonda.urlAssoluto) return sonda.urlAssoluto;
  if (typeof endpoint !== 'string' || endpoint.trim() === '') {
    throw new ProviderProbeError('provider endpoint is missing', 'PROVIDER_RUNTIME_INVALID');
  }
  if (sonda.dallaRadice) return new URL(sonda.percorso, endpoint).toString();
  return `${endpoint.replace(/\/+$/u, '')}${sonda.percorso}`;
}

/**
 * CLI-REQ-06 — quanti byte si accettano dalla risposta alla richiesta minima.
 *
 * ⛔ Perché un tetto esiste. L'indirizzo del fornitore lo imposta la persona (`runtime.endpoint`) e
 *   il corpo lo decide chi risponde: senza limite, `risposta.json()` legge tutto quello che arriva
 *   PRIMA che qualcuno possa giudicarlo. Misurato il 17/09/2026 su questa stessa funzione: 400 MiB
 *   letti per intero, 1710 MiB di memoria di picco — e poi la risposta veniva pure ACCETTATA.
 *
 * ⛔ Perché SESSANTAQUATTRO KiB. La risposta a una generazione da UN token sta in poche centinaia
 *   di byte: il tetto è ~100 volte quello, così ci stanno impronte, metadati e un `error` lungo
 *   senza che un fornitore onesto venga mai tagliato. È lo stesso ordine di grandezza dei tetti già
 *   in uso nel repo per i corpi di controllo (`leggiCorpoJson(req, 16 * 1024)` in `http-app.mjs`),
 *   quattro volte più largo perché qui il corpo lo scrive un estraneo e non la nostra UI.
 *
 * ⛔ Non si applica all'elenco modelli: quello può avere migliaia di righe legittime.
 */
const TETTO_RISPOSTA_MINIMA = 64 * 1024;

/**
 * Legge il corpo a flusso e si FERMA al tetto, senza mai accumularlo tutto.
 *
 * @returns {Promise<{testo?: string, troppoGrande?: boolean, interrotta?: unknown}>}
 *   `troppoGrande` quando si supera il tetto (la lettura viene annullata sul posto),
 *   `interrotta` con l'errore quando la lettura si spezza o scade a metà — che NON è
 *   «il fornitore ha risposto male»: è «non abbiamo la risposta».
 */
async function corpoEntroIlTetto(risposta, tetto) {
  if (!risposta.body) {
    try {
      const testo = await risposta.text();
      return Buffer.byteLength(testo) > tetto ? { troppoGrande: true } : { testo };
    } catch (errore) { return { interrotta: errore }; }
  }
  const lettore = risposta.body.getReader();
  const pezzi = [];
  let byte = 0;
  try {
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      byte += value.byteLength;
      if (byte > tetto) {
        await lettore.cancel().catch(() => {});
        return { troppoGrande: true };
      }
      pezzi.push(value);
    }
  } catch (errore) {
    await lettore.cancel().catch(() => {});
    return { interrotta: errore };
  }
  return { testo: Buffer.concat(pezzi).toString('utf8') };
}

/**
 * CLI-REQ-06 — dà a un guasto di rete il SUO nome.
 *
 * ⛔ Prima c'erano due frasi per tre cause, e la terza finiva nella più generica: un fornitore che
 *   risponde `302` verso un altro indirizzo (che non seguiamo, `redirect: 'error'`) veniva
 *   annunciato come «non è stato possibile raggiungere», cioè come se fosse spento. Ha risposto,
 *   eccome: ci ha mandati altrove, e chi legge deve poter guardare l'indirizzo che ha impostato.
 */
function motivoDiRete(errore, etichetta, secondi, nome = { provider: etichetta }) {
  if (errore?.name === 'TimeoutError' || errore?.name === 'AbortError') return motivoDi(`${etichetta}: no response within ${secondi} seconds.`, 'server.probe.noResponse', { ...nome, seconds: secondi });
  const dettaglio = `${errore?.message ?? ''} ${errore?.cause?.message ?? ''}`;
  if (/redirect/iu.test(dettaglio)) return motivoDi(`${etichetta}: the response redirects to another address, and we do not follow it. Check the address set for this provider.`, 'server.probe.redirected', nome);
  return motivoDi(`Could not reach ${etichetta}.`, 'server.probe.unreachable', nome);
}

/** P-I: catalogo nativo DashScope v1; HTTP 200 non basta se il corpo dichiara un errore. */
function paginaDashScope(corpo, numero = 1) {
  const p = corpo?.output;
  if (corpo?.success !== true || !p || !Number.isSafeInteger(p.total) || p.total < 0
    || p.page_no !== numero || !Number.isSafeInteger(p.page_size) || p.page_size < 1
    || !Array.isArray(p.models) || p.models.length > p.page_size || p.models.length > p.total
    || (p.total > 0 && !p.models.length)
    || p.models.some(m => !m || typeof m.model !== 'string' || !m.model.trim())
    || new Set(p.models.map(m => m.model)).size !== p.models.length) {
    throw new ProviderProbeError('Qwen: catalog page invalid or incomplete.', 'CATALOG_UPSTREAM_ERROR');
  }
  return p;
}

/**
 * @param {object} deps
 * @param {(provider: string) => string|null} deps.leggiChiave dal portachiavi, mai dal browser
 * @param {(provider: string) => {endpoint: string|null, timeoutSeconds: number}} deps.leggiRuntime
 * @param {typeof fetch} [deps.fetchImpl]
 * @param {() => number} [deps.orologio] millisecondi monotoni, per la latenza
 * @param {Record<string,object>} [deps.sonde] la tabella delle sonde. ⛔ Iniettabile per UNA
 *   ragione sola: lo stato `non-sondabile` deve poter essere provato PRIMA che esista un
 *   fornitore che lo dichiara — una guardia che nessuno sa far scattare è una guardia che nessuno
 *   sa se funziona. In produzione resta sempre quella del registro.
 */
export function createProviderProbe({ leggiChiave, leggiRuntime, fetchImpl = fetch, orologio = () => performance.now(), sonde = SONDE_PROVIDER, env = process.env } = {}) {
  if (typeof leggiChiave !== 'function' || typeof leggiRuntime !== 'function') {
    throw new ProviderProbeError('probe dependencies are invalid', 'PROVIDER_PROBE_MISCONFIGURED');
  }

  let identitaAgente = null;
  function runtimeAgente() {
    try { return leggiRuntimeAgenteEsterno(leggiRuntime('esterno'), { env }); }
    catch (e) {
      if (e.code === 'ACP_NOT_CONFIGURED') throw new ProviderProbeError('Set up the external agent in Providers and access', 'CATALOG_CONFIGURATION_REQUIRED', { chiave: 'server.probe.configureAgent' });
      throw e;
    }
  }
  const modelliConfigurati = (provider, runtime) => (runtime?.modelli ?? []).map(m => ({
    id: `${provider}:${m.id}`, modelId: m.id, nome: m.nome || m.id, provider,
    fonte: 'configurazione', credenzialeVerificata: false, toolCalling: 'ignoto',
    capacita: { toolCall: null, reasoning: null }, contextLength: null,
  }));

  /*
   * CLI-REQ-06 — il CONTRATTO di `credenzialeVerificata`, per chi legge da fuori (oggi la CLI).
   *
   *   true  → il fornitore ha accettato una richiesta autenticata fatta con QUESTA chiave;
   *   false → l'ha guardata e non la conferma. `esito` dice come: `non-autorizzato` = rifiutata,
   *           `collegato` = raggiunto un catalogo PUBBLICO, che di quella chiave non dice nulla;
   *   null  → nessuno l'ha giudicata (nessuna chiave, fornitore irraggiungibile, traffico, 404,
   *           risposta illeggibile). ⛔ Mai `undefined`: chi legge JSON non distingue «campo
   *           assente» da «non lo so», e sarebbe costretto a indovinare proprio dove sbagliare
   *           costa il salvataggio di una chiave rifiutata.
   */
  const nonGiudicata = (campi) => ({ credenzialeVerificata: null, ...campi });

  async function prova(provider, { consentiGenerazione = false } = {}) { // P-J: opzione solo esplicita.
    // P-L-bis: il catalogo non avvia il processo; solo questa azione negozia e chiude.
    if (provider === 'esterno') {
      let runtime;
      try { runtime = runtimeAgente(); }
      catch (e) { return { provider, esito: 'non-provabile', ...motivoDaErrore(e), codice: e.code, modelli: null, millisecondi: null }; }
      const partito = orologio();
      identitaAgente = null;
      try {
        const agente = await connettiAgenteAcp(runtime, { env, soloInizializzazione: true });
        await agente.chiudi();
        identitaAgente = { runtime: JSON.stringify(runtime), nome: agente.nome };
        return { provider, esito: 'collegato', ...motivoDi('Agent initialized and closed. No message sent.', 'server.probe.agentInitialized'),
          modelli: 1, millisecondi: Math.round(orologio() - partito), credenzialeVerificata: false };
      } catch (e) { return { provider, esito: 'errore', ...motivoDaErrore(e), codice: e.code, modelli: null, millisecondi: Math.round(orologio() - partito) }; }
    }
    const sonda = sonde[provider];
    if (!sonda) throw new ProviderProbeError(`unknown provider ${provider}`, 'PROVIDER_INVALID');
    const record = REGISTRO_FORNITORI[provider];
    const etichetta = record?.etichetta ?? 'The provider';
    /* il nome del fornitore: una parola italiana nel nome (`Z.AI (Anthropic port)`…) si dice col dizionario (`providerChiave`) */
    const nome = { provider: etichetta, ...(record?.etichettaChiave ? { providerChiave: record.etichettaChiave } : {}) };

    /*
     * ⛔ Chi dichiara di non essere sondabile NON viene chiamato: zero richieste, e lo si dice.
     *   Una sonda che parte comunque su un `/models` che risponde 401 per progetto restituirebbe
     *   «credenziale rifiutata» su una chiave buona.
     */
    if (sonda.attiva === false && !sonda.richiestaMinima) {
      return nonGiudicata({ provider, esito: 'non-sondabile', ...motivoDi('This provider does not expose a model list to test the credential on.', 'server.probe.noModelList'), modelli: null, millisecondi: null });
    }

    const chiave = leggiChiave(provider);
    /*
     * ⛔ Senza chiave NON si chiama e NON si dice «non autorizzato»: non c'è
     * niente da autorizzare. «non-provabile» è un terzo stato, e serve —
     * confonderlo con un rifiuto manderebbe la persona a cercare una chiave
     * sbagliata invece di inserirne una.
     */
    if (sonda.auth !== 'nessuna' && sonda.auth !== 'bearer-facoltativo' && !chiave) {
      return nonGiudicata({ provider, esito: 'non-provabile', ...motivoDi(`No key saved for ${etichetta}.`, 'server.probe.noKeySaved', nome), modelli: null, millisecondi: null });
    }

    /*
     * P-J — l'azione ordinaria resta senza generazione. Solo il chiamante che dichiara il consenso
     * può eseguire il POST minimo della sonda, separato dalle chat del kernel.
     *
     * ⛔ CLI-REQ-06, 17/09 — la prova da un token AFFIANCA l'elenco modelli, non lo sostituisce.
     *   Chi ha entrambi (i quattro a catalogo pubblico) senza consenso continua a chiedere il
     *   catalogo, come ha sempre fatto; solo chi non ha un elenco su cui provare (`attiva: false`,
     *   oggi `zai-anthropic`) si dichiara non sondabile. Legare il rifiuto alla sola presenza della
     *   richiesta minima avrebbe SPENTO la sonda ordinaria di quattro fornitori per aggiungerne una.
     */
    const generabile = sonda.richiestaMinima;
    const minima = generabile && consentiGenerazione === true ? generabile : null;
    if (generabile && !minima && sonda.attiva === false) {
      return nonGiudicata({ provider, esito: 'non-sondabile', ...motivoDi(`${etichetta}: a model list to check the key is not documented. The minimal test needs a generation limited to one token and may use credit or quota; it has to be requested explicitly.`, 'server.probe.noDocumentedList', nome), modelli: null, millisecondi: null });
    }

    const runtime = leggiRuntime(provider) || {};
    /* ⛔ 14/10/2026, owner: la chiave va solo all'indirizzo scelto; senza una scelta nemmeno la prova la manda da qualche parte. */
    if (runtime.endpointDaScegliere === true) {
      return nonGiudicata({ provider, esito: 'non-provabile', ...motivoDi(`${etichetta}: choose where the key goes first, in Configure.`, 'server.probe.endpointNotChosen', nome), codice: 'PROVIDER_ENDPOINT_NOT_CHOSEN', modelli: null, millisecondi: null });
    }
    let url;
    // P-K — la costruzione è condivisa con il trasporto, compresa l'eventuale scadenza.
    let cloud;
    if (record?.cloud) {
      try { cloud = destinazioneCloud(provider, runtime, chiave, null, { catalogo: true }); }
      catch (errore) { return { provider, esito: 'non-provabile', ...motivoDaErrore(errore), codice: errore.code, modelli: null, millisecondi: null }; }
    }
    // P-K — fine
    try {
      url = cloud?.url ?? urlDellaSonda(minima ?? sonda, runtime.endpoint); // P-J (richiesta minima) + P-K (indirizzo cloud)
    } catch (errore) {
      return nonGiudicata({ provider, esito: 'non-provabile', ...motivoDi(`The address of ${etichetta} is missing.`, 'server.probe.addressMissing', nome), modelli: null, millisecondi: null, codice: errore.code });
    }

    const intestazioni = { Accept: 'application/json' };
    if (sonda.auth === 'bearer' || (sonda.auth === 'bearer-facoltativo' && chiave)) intestazioni.Authorization = `Bearer ${chiave}`;
    if (sonda.auth === 'x-api-key') { intestazioni['x-api-key'] = chiave; intestazioni['anthropic-version'] = '2023-06-01'; }
    // P-J — versione anche per la porta Anthropic autenticata con Bearer.
    if (record?.wire === 'anthropic-messages') intestazioni['anthropic-version'] = '2023-06-01';
    if (minima) intestazioni['Content-Type'] = 'application/json';
    if (sonda.auth === 'query') url += `${url.includes('?') ? '&' : '?'}key=${encodeURIComponent(chiave)}`;
    // P-K — una chiave Azure e un token Entra usano intestazioni diverse.
    if (cloud) { for (const key of Object.keys(intestazioni)) delete intestazioni[key]; Object.assign(intestazioni, { Accept: 'application/json' }, cloud.headers); }
    // P-K — fine

    const secondi = Number.isFinite(runtime.timeoutSeconds) && runtime.timeoutSeconds > 0 ? runtime.timeoutSeconds : 60;
    // ⛔ Il tempo massimo è quello che la persona ha impostato per questo
    // provider, non una costante nostra: un pannello che ignora il proprio
    // campo insegna che quel campo non serve.
    const stop = AbortSignal.timeout(Math.min(secondi, 30) * 1_000);
    const partito = orologio();
    let risposta;
    try {
      risposta = await fetchImpl(url, { method: minima ? 'POST' : 'GET', ...(minima ? { body: JSON.stringify(minima.corpo) } : {}), headers: intestazioni, signal: stop, redirect: 'error' }); // P-J
    } catch (errore) {
      return nonGiudicata({
        provider,
        esito: 'irraggiungibile',
        ...motivoDiRete(errore, etichetta, Math.min(secondi, 30), nome),
        modelli: null,
        millisecondi: Math.round(orologio() - partito),
      });
    }
    const millisecondi = Math.round(orologio() - partito);
    if (risposta.status === 401 || risposta.status === 403) {
      // P-K — un 403 non dimostra una chiave errata; può essere il permesso del progetto/modello.
      // CLI-REQ-06 — un rifiuto è un GIUDIZIO sulla chiave: `false`, mai `null`.
      if (record?.cloud) return { provider, esito: 'non-autorizzato', credenzialeVerificata: false, ...(risposta.status === 401
        ? motivoDi(`${etichetta}: credential not accepted (HTTP 401).`, 'server.probe.credentialNotAccepted', nome)
        : motivoDi(`${etichetta}: access denied (HTTP 403); check the permissions.`, 'server.probe.accessDeniedPermissions', nome)), modelli: null, millisecondi, httpStatus: risposta.status };
      // P-K — fine
      const chiaveInviata = Boolean(chiave && (intestazioni.Authorization || intestazioni['x-api-key'] || sonda.auth === 'query'));
      if (!chiaveInviata || (risposta.status === 403 && !record?.chiaveObbligatoria)) {
        return nonGiudicata({ provider, esito: 'non-autorizzato', ...(risposta.status === 401
          ? motivoDi(`${etichetta}: the endpoint requires authentication (HTTP 401); check the address and the access you set up.`, 'server.probe.endpointNeedsAuth', nome)
          : motivoDi(`${etichetta}: access denied (HTTP 403); check the permissions of the server or of the model.`, 'server.probe.accessDeniedServer', nome)), modelli: null, millisecondi, httpStatus: risposta.status });
      }
      return { provider, esito: 'non-autorizzato', credenzialeVerificata: false, ...motivoDi(`${etichetta} rejected the credential (HTTP ${risposta.status}).`, 'server.probe.credentialRejected', { ...nome, status: risposta.status }), modelli: null, millisecondi, httpStatus: risposta.status };
    }
    if (!risposta.ok) {
      /*
       * ⛔ CLI-REQ-06 — un 404 sulla PROVA DA UN TOKEN non ha la stessa causa di un 404 sull'elenco.
       *   L'indirizzo della chat lo usa tutto il prodotto: se fosse sbagliato non funzionerebbe
       *   niente. Su questa strada la causa di gran lunga più probabile è che il modello scelto per
       *   la prova non sia più servito — e dirlo indirizza chi legge verso la cosa da cambiare,
       *   invece di mandarlo a caccia di un indirizzo che va benissimo.
       */
      const motivo = risposta.status === 404
        ? minima
          ? motivoDi(`${etichetta}: the test did not find the model it uses to check the key; it may no longer be available. This response does not verify the key.`, 'server.probe.minimalModelNotFound', nome)
          : motivoDi(`${etichetta}: model list not found (HTTP 404). This response does not verify that the key is valid.`, 'server.probe.listNotFound', nome)
        : motivoDi(`${etichetta} answered HTTP ${risposta.status}.`, 'server.probe.httpStatus', { ...nome, status: risposta.status });
      return nonGiudicata({ provider, esito: 'errore', ...motivo, modelli: null, millisecondi, httpStatus: risposta.status });
    }
    let corpo = null;
    let letturaInterrotta = null;
    let rispostaTroppoGrande = false;
    if (minima) {
      // ⛔ Il corpo di una generazione da un token si legge a flusso e con un tetto: vedi
      //   `TETTO_RISPOSTA_MINIMA`. L'elenco modelli no — quello può essere legittimamente grande.
      const letto = await corpoEntroIlTetto(risposta, TETTO_RISPOSTA_MINIMA);
      if (letto.troppoGrande) rispostaTroppoGrande = true;
      else if (letto.interrotta) letturaInterrotta = letto.interrotta;
      else { try { corpo = JSON.parse(letto.testo); } catch { corpo = null; } }
    } else {
      try { corpo = await risposta.json(); } catch { corpo = null; }
    }
    /*
     * ⛔ CLI-REQ-06 — una lettura che si SPEZZA a metà non è «il fornitore ha risposto male»: è
     *   «non abbiamo la risposta». Prima finiva nel ramo del corpo malformato e usciva come
     *   «HTTP 200 senza un messaggio valido», cioè accusava il fornitore di un guasto nostro o
     *   della rete. Il tempo massimo scade proprio qui quando il corpo non finisce mai.
     */
    if (letturaInterrotta) {
      return nonGiudicata({ provider, esito: 'irraggiungibile', ...motivoDiRete(letturaInterrotta, etichetta, Math.min(secondi, 30), nome),
        modelli: null, millisecondi: Math.round(orologio() - partito), httpStatus: risposta.status });
    }
    /*
     * P-J — 200 senza una risposta riconoscibile non verifica la chiave.
     *
     * ⛔ CLI-REQ-06 — «riconoscibile» dipende dal WIRE del fornitore, non dalla forma che la sonda
     *   ha imparato per prima: fino al 17/09 questo blocco accettava solo un corpo Anthropic
     *   Messages, quindi un 200 perfettamente valido in forma OpenAI sarebbe stato letto come
     *   «credenziale non verificata». Un wire che non sappiamo leggere NON diventa un successo.
     */
    if (minima) {
      if (rispostaTroppoGrande) {
        return nonGiudicata({ provider, esito: 'errore',
          ...motivoDi(`${etichetta}: the response is too large to be a one-token generation, and it was not read past the limit. The key was not judged.`, 'server.probe.minimalTooBig', nome),
          modelli: null, millisecondi, httpStatus: risposta.status });
      }
      const wire = sonda.wire ?? record?.wire;
      /*
       * ⛔ UN 200 CHE DICHIARA UN ERRORE NON È UN SÌ. Misurato il 17/09/2026 sulla prima stesura:
       *   `{choices:[…], usage:{…}, error:{message:'invalid api key'}}` usciva come `collegato` +
       *   `credenzialeVerificata: true` — cioè il prodotto avrebbe SALVATO una chiave rifiutata.
       *   La regola esisteva già in questo file, su un altro catalogo (`paginaDashScope`: «HTTP 200
       *   non basta se il corpo dichiara un errore»); semplicemente non era stata applicata qui.
       *   Vale per ENTRAMBI i wire: un intermediario può impacchettare un rifiuto dentro un 200.
       *   `error: null` non è una dichiarazione di errore — è come molti fornitori dicono «tutto ok».
       */
      const dichiaraErrore = corpo != null && typeof corpo === 'object' && corpo.error != null;
      /*
       * ⛔ `usage` si controlla SE c'è, e non si pretende. Il handoff della CLI chiedeva «choices
       *   non vuoto E `usage.prompt_tokens` finito»: pretenderlo sarebbe un falso NEGATIVO su una
       *   chiave buona, perché due dei quattro fornitori (Novita e Ollama Cloud) non documentano il
       *   corpo della risposta e non possiamo promettere che quel campo arrivi. Se però arriva e non
       *   è un numero, la risposta non è quella che dice di essere.
       */
      const usoCoerente = (valore) => valore === undefined || (typeof valore === 'number' && Number.isFinite(valore));
      const valida = !dichiaraErrore && (wire === 'anthropic-messages'
        ? corpo?.type === 'message' && corpo.role === 'assistant' && typeof corpo.id === 'string'
          && Array.isArray(corpo.content) && typeof corpo.usage?.input_tokens === 'number' && Number.isFinite(corpo.usage.input_tokens)
        : wire === 'openai-chat'
          ? Array.isArray(corpo?.choices) && corpo.choices.length > 0 && usoCoerente(corpo.usage?.prompt_tokens)
          : false);
      return { provider, esito: valida ? 'collegato' : 'errore',
        // ⛔ Questa è l'unica strada che può dire di sì a una chiave: quando passa, si dichiara.
        //   Quando NON passa, il fornitore ha comunque risposto qualcosa che la riguarda: `false`.
        credenzialeVerificata: valida,
        ...(valida
          ? motivoDi(`${etichetta}: minimal generation request succeeded; model list not verified.`, 'server.probe.minimalOk', nome)
          : dichiaraErrore
            ? motivoDi(`${etichetta}: the response declares an error, so the key is not confirmed.`, 'server.probe.minimalErrorDeclared', nome)
            : motivoDi(`${etichetta}: HTTP ${risposta.status} response without a valid message; credential not verified.`, 'server.probe.minimalNoValidMessage', { ...nome, status: risposta.status })),
        modelli: null, millisecondi, httpStatus: risposta.status };
    }
    let catalogoValido = true;
    if (record?.catalogo.forma === 'dashscope-output') {
      try { paginaDashScope(corpo); } catch { catalogoValido = false; }
    } else if (record?.sonda.richiedeCatalogoValido) {
      catalogoValido = Array.isArray(corpo?.data) && corpo.data.every(m => m && typeof m.id === 'string' && m.id.trim());
    }
    if (!catalogoValido) {
      return nonGiudicata({ provider, esito: 'errore', ...motivoDi(`${etichetta}: HTTP ${risposta.status} response without a valid model list; credential not verified.`, 'server.probe.noValidList', { ...nome, status: risposta.status }), modelli: null, millisecondi, httpStatus: risposta.status });
    }
    const modelli = Number(sonda.conta(corpo));
    return {
      provider,
      esito: 'collegato',
      /*
       * CLI-REQ-06 — il terzo stato, dichiarato anche qui:
       *   catalogo PUBBLICO → `false`: raggiunto, ma di questa chiave non dice niente (invariato);
       *   catalogo autenticato con una chiave → `true`: il fornitore l'ha accettata (è la premessa
       *     su cui questa sonda è nata — «200 = credenziale sufficiente, 401 = non autorizzata»);
       *   senza chiave (`auth: nessuna`, locali) → `null`: non c'era niente da giudicare.
       */
      credenzialeVerificata: sonda.catalogoPubblico ? false : chiave ? true : null,
      ...(sonda.catalogoPubblico
        ? motivoDi(`${etichetta}: public catalog reached, ${modelli} models visible; key not verified. Generation was not tested.`, 'server.probe.publicCatalogReached', { ...nome, count: modelli })
        : Number.isFinite(modelli) && modelli >= 0
        ? (record?.catalogo.forma === 'dashscope-output'
          ? motivoDi(`${etichetta}: catalog reached, ${modelli} models visible on the first page. Generation was not tested.`, 'server.probe.catalogReachedFirstPage', { ...nome, count: modelli })
          : motivoDi(`${etichetta}: catalog reached, ${modelli} models visible. Generation was not tested.`, 'server.probe.catalogReached', { ...nome, count: modelli }))
        : motivoDi(`${etichetta}: credential accepted.`, 'server.probe.credentialAccepted', nome)),
      modelli: Number.isFinite(modelli) ? modelli : null,
      millisecondi,
      httpStatus: risposta.status,
    };
  }

  async function elencaModelli(provider) {
    if (provider === 'esterno') {
      const runtime = runtimeAgente();
      const nome = identitaAgente?.runtime === JSON.stringify(runtime) ? identitaAgente.nome : 'Agente esterno';
      return { provider, fonte: 'configurazione', credenzialeVerificata: false,
        modelli: [{ id: 'esterno:predefinito', nome, provider, toolCalling: 'ignoto', capacita: { toolCall: null, reasoning: null } }] };
    }
    if (!CATALOGHI_DIRETTI.includes(provider)) throw new ProviderProbeError('Direct catalog not available.', 'PROVIDER_INVALID');
    const record = REGISTRO_FORNITORI[provider];
    const etichetta = record.etichetta;
    const runtime = leggiRuntime(provider);
    const configurati = record.cloud ? modelliConfigurati(provider, runtime) : [];
    // P-K-bis: la preferenza non verifica credenziali né disponibilità remota.
    if (record.cloud && provider !== 'bedrock') {
      if (configurati.length) return { provider, fonte: 'configurazione', credenzialeVerificata: false, modelli: configurati };
      throw new ProviderProbeError(provider === 'azure'
        ? 'Azure AI Foundry: enter the deployment name in Configured models, on the Providers and access page.'
        : 'Google Vertex AI: enter a model enabled in the project in Configured models, on the Providers and access page.', 'CATALOG_CONFIGURATION_REQUIRED');
    }
    const key = leggiChiave(provider);
    if (!key) throw new ProviderProbeError(`Enter the ${etichetta} key in the Providers panel.`, 'PROVIDER_KEY_MISSING');
    if (runtime?.endpointDaScegliere === true) throw new ProviderProbeError(`${etichetta}: choose where the key goes first, in Configure.`, 'PROVIDER_ENDPOINT_NOT_CHOSEN'); // owner 14/10
    // P-J — nessun catalogo remoto documentato: nessuna generazione o GET sostitutivo.
    // ⛔ CLI-REQ-06 — la condizione è «non ha un elenco», non «ha una richiesta minima»: i quattro
    //   fornitori a catalogo pubblico hanno entrambe le cose, e il loro elenco vero si chiede a loro.
    if (record.sonda.richiestaMinima && record.sonda.attiva === false) {
      const riserva = catalogoDiRiservaPer(provider);
      return { provider, fonte: 'documentazione', credenzialeVerificata: false,
        avviso: `${etichetta}: list from the documentation dated ${record.data}; access to the models not verified.`,
        modelli: riserva.modelli };
    }
    // P-J — il wire governa auth/paginazione anche quando il nome non è «anthropic».
    const catalogoAnthropic = record.wire === 'anthropic-messages';
    const cloud = record.cloud ? destinazioneCloud(provider, runtime, key, null, { catalogo: true }) : null;
    // P-K — fine
    const headers = { Accept: 'application/json' };
    if (catalogoAnthropic) {
      if (record.auth.tipo === 'bearer') headers.Authorization = `Bearer ${key}`;
      else headers[record.auth.header] = key;
      headers['anthropic-version'] = '2023-06-01';
    }
    else if (provider === 'gemini') headers['x-goog-api-key'] = key;
    else headers.Authorization = `Bearer ${key}`;
    // P-K
    if (cloud) Object.assign(headers, cloud.headers);
    const signal = AbortSignal.timeout(Math.min(runtime.timeoutSeconds || 30, 30) * 1000);
    const rows = []; const cursors = new Set(); let cursor;
    const dashscope = record.catalogo.forma === 'dashscope-output';
    let numeroPagina = 1; let totaleAtteso;
    do {
      const url = new URL(cloud?.url ?? urlDellaSonda(SONDE_PROVIDER[provider], runtime.endpoint));
      if (dashscope) url.searchParams.set('page_no', String(numeroPagina));
      if (provider === 'gemini') { url.searchParams.set('pageSize', '1000'); if (cursor) url.searchParams.set('pageToken', cursor); }
      if (catalogoAnthropic) { url.searchParams.set('limit', '1000'); if (cursor) url.searchParams.set('after_id', cursor); }
      let response;
      try { response = await fetchImpl(url.toString(), { headers, signal, redirect: 'error' }); }
      catch { throw new ProviderProbeError(`${etichetta} catalog unreachable.`, 'CATALOG_UNREACHABLE'); }
      if (response.status === 404 && record.catalogo.ripiegoSu404 === 'documentazione') {
        return { provider, fonte: 'documentazione', credenzialeVerificata: false,
          avviso: `${etichetta}: remote catalog HTTP 404; list from the documentation dated ${record.prezzi.data}, access to the models not verified.`,
          modelli: record.modelliNoti.map(m => ({ ...metadatiNoti(record, m.id), id: `${provider}:${m.id}`, provider, nome: `${m.nome} · catalogo documentato`, fonte: 'documentazione' })),
        };
      }
      if (!response.ok) throw new ProviderProbeError(`${etichetta} catalog: HTTP ${response.status}.`, 'CATALOG_UPSTREAM_ERROR');
      let data;
      try { data = await response.json(); }
      catch { throw new ProviderProbeError(`${etichetta} catalog invalid.`, 'CATALOG_UPSTREAM_ERROR'); }
      if (dashscope) {
        const pagina = paginaDashScope(data, numeroPagina);
        if ((totaleAtteso !== undefined && totaleAtteso !== pagina.total)
          || rows.length + pagina.models.length > pagina.total
          || pagina.models.some(m => rows.some(r => r.id === m.model))) {
          throw new ProviderProbeError('Qwen: catalog pagination inconsistent.', 'CATALOG_UPSTREAM_ERROR');
        }
        totaleAtteso = pagina.total;
        rows.push(...pagina.models.map(m => ({ id: m.model, display_name: m.name })));
        cursor = rows.length < totaleAtteso ? ++numeroPagina : null;
        if (cursor > 20) throw new ProviderProbeError('Qwen: catalog incomplete after twenty pages.', 'CATALOG_UPSTREAM_ERROR');
        continue;
      }
      const page = provider === 'gemini' ? data?.models : data?.data;
      if (!Array.isArray(page) || page.some(row => !row || typeof (provider === 'gemini' ? row.name : row.id) !== 'string')) throw new ProviderProbeError(`${etichetta} catalog invalid.`, 'CATALOG_UPSTREAM_ERROR');
      if (catalogoAnthropic && data.has_more === true && (typeof data.last_id !== 'string' || !data.last_id)) throw new ProviderProbeError('Catalog pagination incomplete.', 'CATALOG_UPSTREAM_ERROR');
      rows.push(...page);
      cursor = provider === 'gemini' ? data.nextPageToken : catalogoAnthropic && data.has_more ? data.last_id : null;
      if (cursor && (cursors.has(cursor) || cursors.size >= 20)) throw new ProviderProbeError('Catalog pagination invalid.', 'CATALOG_UPSTREAM_ERROR');
      cursors.add(cursor);
    } while (cursor);
    /*
     * ⛔ 16/10/2026 (segnalato dalla CLI, stress test della 0.6.6, riprodotto sulla 0.6.6 pubblicata) — il filtro dei NOMI di OpenAI vale
     *   solo sul catalogo di OpenAI. Con un indirizzo scelto dalla persona (LiteLLM, vLLM, LM Studio, un proxy) i nomi li decide quel
     *   server: `/^(gpt-|chatgpt-|o[1-9])/` li buttava tutti, `/model` non li elencava e un sotto-agente su uno di loro veniva rifiutato
     *   («is not one of the models this app can use»). Lì valgono tutti gli id, come per ogni fornitore compatibile.
     */
    /* Owner 16/10/2026 (FILTRO-REV-02 del bugfixer, «Nascondili anche lì»): su un indirizzo scelto dalla persona un proxy davanti a
       OpenAI elenca anche voce, embedding, immagini e trascrizione. Lì si tolgono solo i modelli che non conversano, riconosciuti dal
       nome; il filtro dei nomi «gpt-» resta del solo catalogo di OpenAI. Rischio accettato: un modello della persona chiamato così
       non compare. */
    /* 16/10 sera (bugfixer della CLI): anche moderazione e i vecchi modelli a completamento (babbage, davinci). ⛔ «instruct» NO: nasconderebbe
       ogni modello aperto «…-Instruct» (Qwen2.5-7B-Instruct, Llama-3.1-8B-Instruct), proprio quelli che si caricano in LM Studio e vLLM. */
    const NON_CONVERSANO_SU_UN_INDIRIZZO_SCELTO = /(tts|embedding|dall-e|gpt-image|whisper|audio|realtime|transcribe|moderation|babbage|davinci)/iu;
    const host = (indirizzo) => new URL(indirizzo).hostname.replace(/\.$/u, ''); // «api.openai.com.» (punto finale del DNS) è lo stesso host: FILTRO-REV-01 del bugfixer
    const catalogoUfficiale = (() => { try { return host(runtime?.endpoint || record.baseUrl) === host(record.baseUrl); } catch { return true; } })();
    const modelli = rows.filter(row => provider === 'gemini' ? row.supportedGenerationMethods?.includes('generateContent') && !/(tts|image)/u.test(row.name) : provider === 'openai' && catalogoUfficiale ? /^(gpt-|chatgpt-|o[1-9])/u.test(row.id) && !/(audio|realtime|transcribe|tts|image|codex|instruct)/u.test(row.id) : provider === 'openai' ? typeof row.id === 'string' && !NON_CONVERSANO_SU_UN_INDIRIZZO_SCELTO.test(row.id) : typeof row.id === 'string').map(row => {
      const id = provider === 'gemini' ? row.name.replace(/^models\//u, '') : row.id;
      const noti = metadatiNoti(record, id);
      return { ...noti, id: `${provider}:${id}`, nome: row.display_name || row.displayName || noti.nome || id, provider,
        contextLength: row.max_input_tokens ?? row.inputTokenLimit ?? noti.contextLength ?? null,
        ...(row.capabilities?.image_input ? { inputModalities: row.capabilities.image_input.supported ? ['text','image'] : ['text'] } : {}),
        ...ragionamentoDaCapacitaAnthropic(row.capabilities),
      };
    });
    // P-K-bis: conserva i dati letti dal catalogo, aggiunge soltanto gli id mancanti.
    const presenti = new Set(modelli.map(m => m.id));
    modelli.push(...configurati.filter(m => !presenti.has(m.id)));
    return { provider, modelli };
  }
  return Object.freeze({ prova, elencaModelli });
}

/**
 * ⭐ 08/10/2026 (owner: «impossibile che su Anthropic 5.x non si possa aggiustare il ragionamento») — il catalogo vivo di Anthropic dichiara
 * per ogni modello se pensa (`capabilities.thinking.supported`) e a quali livelli (`capabilities.effort.{low,medium,high,xhigh,max}.supported`,
 * platform.claude.com/docs/en/api/models/list, letta 08/10/2026), e qui si buttava: ogni Claude risultava senza ragionamento, e lo sforzo
 * configurato dalla persona veniva scartato a monte. Letto dal DATO e non dall'id del modello (OpenCode transform.ts:657-684 lo deduce con
 * una regex sull'id e va riscritta a ogni modello nuovo).
 * Si OFFRE, non si impone: `defaultEnabled:false` e mai `mandatory`. Misurato 08/10/2026: i modelli solo-adattivi (senza `types.disabled`:
 * Opus 5.5, Fable 5…) ragionano comunque da soli, in modo adattivo, e non si possono spegnere; ma `mandatory:true` farebbe imporre a
 * `normalizzaReasoningPerModello` il livello PIÙ BASSO della lista a chi non ne sceglie uno (cambierebbe costo e qualità di chi non ha chiesto
 * niente). Senza scelta non si manda niente: vale il livello di serie di Anthropic. Un modello che pensa solo a budget (`types.enabled`, senza `effort`) ha ragionamento e nessun livello.
 * Senza `thinking.supported` la riga non porta niente, come prima. I livelli sono i cinque che il kernel conosce, in ordine di intensità.
 */
const LIVELLI_SFORZO_ANTHROPIC = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
function ragionamentoDaCapacitaAnthropic(capacita) {
  if (capacita?.thinking?.supported !== true) return {};
  const supportedEfforts = LIVELLI_SFORZO_ANTHROPIC.filter((livello) => capacita.effort?.[livello]?.supported === true);
  return { reasoning: { supportedEfforts, defaultEffort: null, defaultEnabled: false, mandatory: false } };
}

/** Metadati dichiarati, mai trasformati in misure della chiamata o prezzi osservati. */
function metadatiNoti(record, id) {
  const modello = record.modelliNoti?.find(m => m.id === id);
  if (!modello) return {};
  return { nome: modello.nome, contextLength: modello.contextLength, contestoDichiarato: modello.contestoDichiarato,
    fonteMetadati: modello.fonte, dataMetadati: modello.data, maxOutputTokens: modello.maxOutputTokens,
    prezzi: { ...record.prezzi, ...modello.prezzi }, ragionamento: modello.ragionamento, cache: record.cache.etichetta,
    reasoning: { supportedEfforts: modello.ragionamento.livelli,
      /* Revisione D2, 21/10/2026: il predefinito è quello DICHIARATO dal fornitore (DeepSeek high, Z.AI max); «max se c'è» era la
         regola di Z.AI applicata a tutti. Senza dichiarazione resta la regola di prima.
         Riga 31 (giudice v3577, 11/12/2026): un predefinito scritto sul MODELLO (glm-5.3 «low», misurato) vince su quello del fornitore. */
      defaultEffort: modello.ragionamento.livelloPredefinito !== undefined && modello.ragionamento.livelli.includes(modello.ragionamento.livelloPredefinito)
        ? modello.ragionamento.livelloPredefinito
        : record.ragionamento?.livelloPredefinito !== undefined
        ? (modello.ragionamento.livelli.includes(record.ragionamento.livelloPredefinito) ? record.ragionamento.livelloPredefinito : null)
        : (modello.ragionamento.livelli.includes('max') ? 'max' : null),
      defaultEnabled: true, mandatory: !modello.ragionamento.thinking.includes('disabled') },
  };
}
