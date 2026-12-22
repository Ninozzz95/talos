import { t, tn, linguaCorrenteDiT } from './lingua.js';
import { indicazioneAccesso } from './abbonamento-claude.js';
/* Numeri e date nella lingua dell'interfaccia (come fanno gli altri componenti): italiano → it-IT, inglese → en-US. */
const localeUI = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT');
/*
 * BC-12 — LE SCHEDE DEL SELETTORE MODELLI: «Diretti» si spezza per fornitore.
 *
 * ## Che cosa ha chiesto l'owner, e che cosa c'era prima
 *
 * Owner 11/09/2026: «diretti deve diventare per provider, quindi una tab dedicata per gemini
 * openai e anthropic». Prima c'erano tre schede — OpenRouter · Locali · Diretti — e dentro
 * «Diretti» i tre fornitori erano gruppi richiudibili: per arrivare a un modello Anthropic
 * servivano due gesti (apri la scheda, apri il gruppo) e un conteggio solo, 113, che non diceva
 * quanti ne avesse ciascuno.
 *
 * ## Ricerca prima di scrivere (11/09/2026) — letta nel CODICE dei concorrenti, non nei blog
 *
 * ⭐ Hermes Agent v0.21 (`apps/desktop/src/components/model-picker.tsx`, clone a commit fissato in
 *   `%LOCALAPPDATA%\Temp\talos-competitor`): un solo elenco cercabile in cui OGNI fornitore è un
 *   `CommandGroup` di primo livello, con intestazione `nome` + `slug · numero di modelli`. Non
 *   esiste nessun contenitore «diretti»: il fornitore È l'asse. E i fornitori senza chiave non
 *   compaiono fra i selezionabili — si passa da un'azione esplicita «Add provider».
 * ⭐ opencode (`packages/app/src/components/dialog-select-model.tsx`): stessa scelta —
 *   `groupBy(provider.name)` dentro un elenco unico, più un parametro `provider` che restringe la
 *   vista a UN fornitore solo. Anche qui nessun ombrello «diretti».
 * ⇒ Nessuno dei due mette i fornitori sotto un contenitore: la richiesta dell'owner è lo stato
 *   dell'arte, non un gusto. Qui diventano SCHEDE perché la striscia delle fonti esiste già ed è
 *   il posto dove questa app fa scegliere «da dove»; il gruppo richiudibile resta per l'AUTORE del
 *   modello dentro OpenRouter, che è un asse diverso (51 famiglie: quelle non sono schede).
 * BC-50, 12/09/2026: nessun tetto artificiale ai fornitori collegati. Apple HIG «Tab views»
 *   raccomanda un'altra presentazione oltre sei; Material «Tabs» ammette una riga scorrevole.
 *   Misurati 8/12 fornitori: a 1024 nella nuova sessione quattro righe occupavano 141 px,
 *   lasciando 54,5 px ai modelli. Ora la striscia scorre senza comprimere le schede, con ombre ai capi
 *   e barra visibile (`mockup-td.css`). Frecce/Home/End e tabindex mobile restano quelli del
 *   picker condiviso; il focus porta in vista anche l'ultima fonte. Nessun gruppo «Altri».
 *   Fonti, misure e limiti: `.claude/RAPPORTO-BC50-BC51-2026-09-12.md` nell'harness.
 *
 * ## I tre stati di un fornitore diretto, che prima erano uno solo
 *
 * ⛔ `caricaDiretti` appiattiva tutto in una lista sola e in un array di errori: «nessun modello»
 *   e «nessuna chiave» finivano indistinguibili, e il pannello diceva a tutti la stessa frase.
 *   Sono TRE stati diversi e vogliono tre risposte diverse (è la lezione «gli stati sono TRE»):
 *     · chiave non collegata → niente conteggio, e si dice DOVE si collega;
 *     · catalogo letto, zero modelli → conteggio 0, ed è un fatto, non un errore;
 *     · catalogo non raggiungibile → il messaggio del fornitore, per esteso.
 *
 * ⛔ Perché la scheda resta anche senza chiave: è la stessa scelta già motivata in `app.js` per la
 *   scheda «Locali» — la scheda esiste, risponde alla domanda vera («dove sono i miei modelli
 *   Anthropic?») e dichiara il limite invece di nasconderlo. Nasconderla farebbe sparire la
 *   domanda insieme alla risposta.
 */

/**
 * I fornitori con un catalogo proprio, nell'ordine in cui si presentano. Gli id sono quelli del
 * server, cioe quelli del registro.
 *
 * ⛔⛔ 12/09 — QUESTO ELENCO E UNA COPIA, E LO SI DICE. Il frontend si impacchetta a parte e non
 *   puo importare `src/provider-registry.mjs`, che e codice di server: quei nomi vivono quindi in
 *   due posti. ⇒ `tests/provider-registry-parita.test.mjs` importa **questo file** e il registro e
 *   fallisce se divergono, in tutti e due i versi. E' lo stesso contratto che Hermes presidia in
 *   `hermes_cli/provider_catalog.py:35` — «l'unione delle schede della GUI e uguale all'universo
 *   del picker» — nato li perche prima «ogni provider aggiunto dopo che quelle liste sono state
 *   scritte spariva in silenzio dalla GUI». Senza il test, questa riga e' la prossima bugia.
 *
 * ⭐ 12/09, P-C — LM Studio entra qui: e' scoperto, sondato, caricabile e scaricabile dal 90% del
 *   lavoro gia' fatto, e finalmente ha una scheda dove i suoi modelli si scelgono. ⛔ Non chiede
 *   una chiave: `caricaDiretti` non deve pretenderla, o la scheda resterebbe vuota per sempre.
 */
import { prezzoPerMilione } from './catalogo-modelli.js';

/** BC-50: il picker ricrea i pulsanti a ogni scelta. Il roving tabindex resta nel chiamante;
 * qui il nuovo pulsante focalizzato viene anche portato in vista, senza animazione.
 * In Chromium 151 il solo focus() lasciava Home fuori dalla striscia (BC50-03 del banco).
 * Un listener delegato del modulo serve entrambi i picker, anche dopo rimozione/rimontaggio. */
function portaInVistaFonteSelettore(evento) {
  const scheda = evento.target;
  if (!scheda?.matches?.('.model-picker-source[role="tab"]')
    || !scheda.parentElement?.matches('.model-picker-sources[role="tablist"]')) return;
  scheda.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant', container: 'nearest' });
}
if (typeof document !== 'undefined') document.addEventListener('focusin', portaInVistaFonteSelettore);

/* 11/10/2026 (owner, «inutile»): qui c'era la scelta delle riserve («se non risponde, continua con…», `creaSceltaFallback`
   e `opzioniFallback`). La funzione è tolta: il registro delle sessioni le tiene sempre vuote. */

export const PROVIDER_DIRETTI = Object.freeze([
  Object.freeze({ id: 'anthropic', etichetta: 'Anthropic' }),
  Object.freeze({ id: 'gemini', etichetta: 'Gemini' }),
  Object.freeze({ id: 'openai', etichetta: 'OpenAI' }),
  Object.freeze({ id: 'lmstudio', etichetta: 'LM Studio', senzaChiave: true }),
  Object.freeze({ id: 'zai', etichetta: 'Z.AI', soloSeCollegato: true }),
  Object.freeze({ id: 'deepseek', etichetta: 'DeepSeek', soloSeCollegato: true }),
  // 11/10/2026, «Continue with ChatGPT»: i modelli pagati dal piano stanno in un gruppo loro, mai mescolati a quelli della chiave.
  // Sta dopo i sei storici: il loro ordine è presidiato (BC50-01); il posto accanto a «OpenAI» si decide col ridisegno della modale.
  Object.freeze({ id: 'chatgpt', etichetta: 'ChatGPT plan', senzaChiave: true, soloSeCollegato: true }),
  Object.freeze({ id: 'groq', etichetta: 'Groq', soloSeCollegato: true }),
  Object.freeze({ id: 'cerebras', etichetta: 'Cerebras', soloSeCollegato: true }),
  Object.freeze({ id: 'mistral', etichetta: 'Mistral', soloSeCollegato: true }),
  Object.freeze({ id: 'together', etichetta: 'Together', soloSeCollegato: true }),
  Object.freeze({ id: 'fireworks', etichetta: 'Fireworks', soloSeCollegato: true }),
  Object.freeze({ id: 'deepinfra', etichetta: 'DeepInfra', soloSeCollegato: true }),
  Object.freeze({ id: 'novita', etichetta: 'Novita', soloSeCollegato: true }),
  Object.freeze({ id: 'nebius', etichetta: 'Nebius', soloSeCollegato: true }),
  Object.freeze({ id: 'xai', etichetta: 'xAI', soloSeCollegato: true }),
  Object.freeze({ id: 'ollama-cloud', etichetta: 'Ollama Cloud', soloSeCollegato: true }),
  Object.freeze({ id: 'huggingface', etichetta: 'Hugging Face', soloSeCollegato: true }),
  Object.freeze({ id: 'kimi', etichetta: 'Kimi', soloSeCollegato: true }),
  Object.freeze({ id: 'minimax', etichetta: 'MiniMax', soloSeCollegato: true }),
  Object.freeze({ id: 'qwen', etichetta: 'Qwen', soloSeCollegato: true }),
  Object.freeze({ id: 'tencent', etichetta: 'Tencent Hy', soloSeCollegato: true }), // riga 286, 18/12/2026
  // P-J — porte distinte, nomi umani; nessuna disponibilità senza collegamento.
  Object.freeze({ id: 'zai-anthropic', get etichetta() { return t('modelli.sources.zaiAnthropicPort'); }, soloSeCollegato: true }),
  Object.freeze({ id: 'minimax-anthropic', get etichetta() { return t('modelli.sources.minimaxAnthropicPort'); }, soloSeCollegato: true }),
  // P-K — inizio
  Object.freeze({ id: 'azure', etichetta: 'Azure AI Foundry', soloSeCollegato: true }),
  Object.freeze({ id: 'bedrock', etichetta: 'Amazon Bedrock', soloSeCollegato: true }),
  Object.freeze({ id: 'vertex', etichetta: 'Google Vertex AI', soloSeCollegato: true }),
  // P-K — fine
  Object.freeze({ id: 'esterno', get etichetta() { return t('modelli.sources.externalAgent'); }, senzaChiave: true, soloSeCollegato: true }), // P-L-bis
]);

/** Vero se quel fornitore si legge senza collegare nessuna chiave (i motori locali). */
export function senzaChiave(fonte) {
  return PROVIDER_DIRETTI.some((p) => p.id === fonte && p.senzaChiave === true);
}

/*
 * 11/10/2026 — CHI HA UN CATALOGO DA LEGGERE. Stava scritto dentro `caricaDiretti` (app.js) e guardava solo l'elenco delle chiavi
 *   (`/api/v1/providers`): il piano ChatGPT non è una chiave, è un ACCESSO (`/api/v1/auth/chatgpt/stato`), quindi il suo gruppo non
 *   compariva mai nel selettore, nemmeno da collegati (trovato dal vivo con l'account dell'owner).
 * ⛔ Il piano c'è solo se l'account è collegato E l'uso del piano è abilitato: uno stato non letto vale «non c'è», mai il contrario.
 */
export function fornitoriConCatalogo(elenco = [], { pianoChatgpt = null } = {}) {
  const ids = new Set((Array.isArray(elenco) ? elenco : []).filter((p) => p?.keyConfigured || senzaChiave(p?.id)).map((p) => p.id));
  if (pianoChatgpt?.collegato === true && pianoChatgpt.pianoAbilitato === true) ids.add('chatgpt'); else ids.delete('chatgpt');
  /* D18 del collaudo del 02/11: l'agente esterno non ha chiave ma va configurato; finché non lo è, chiederne il catalogo dava un 422 a ogni apertura del
     selettore. L'elenco lo dice (`execution`, `provider-credential-store.mjs`, `listPublic`): uno stato non detto vale «non configurato», come il piano. */
  const esterno = (Array.isArray(elenco) ? elenco : []).find((p) => p?.id === 'esterno');
  if (esterno?.execution !== 'configurato') ids.delete('esterno');
  return ids;
}

/**
 * I cataloghi dei fornitori diretti, uno per fornitore: la stessa lettura per il selettore della chat (`caricaDiretti`, app.js) e per la carta delle compattazioni. Revisione del
 * Blocco 22, F1: la carta diceva «lo stesso elenco del selettore» e leggeva solo OpenRouter, il piano e i locali, quindi chi aveva solo chiavi dirette non trovava i suoi modelli.
 * Un descrittore solo per ogni superficie, come Hermes: «One provider, as seen by every surface» (`hermes_cli/provider_catalog.py:29`, clone del 22/10).
 * ⛔ Ogni fornitore ha la sua casella: `null` = chiave non collegata · `[]` = letto, zero modelli · `[…]` = i suoi modelli. Uno che fallisce non porta giù gli altri.
 *
 * @param {(url:string)=>Promise<any>} leggi legge una rotta e torna i suoi dati. Se lancia, l'errore di `/api/v1/providers` arriva a chi chiama e quello di un catalogo finisce
 *   in `errori`; se torna `null`, quella lettura vale vuota.
 * @returns {Promise<{perFornitore: Record<string, Array|null>, errori: Record<string, string>}>}
 */
export async function leggiCataloghiDiretti(leggi, { selettoreChat = false } = {}) {
  const dati = await leggi('/api/v1/providers');
  /* ⛔ 12/09, P-C: LM Studio gira su questo computer e non chiede nessuna chiave. */
  /* 11/10/2026: il piano ChatGPT non sta fra le chiavi; il suo stato si legge a parte (un guasto qui non porta giù gli altri) */
  const pianoChatgpt = await leggi('/api/v1/auth/chatgpt/stato').catch(() => null);
  const conChiave = fornitoriConCatalogo(dati?.items || dati?.providers || [], { pianoChatgpt });
  const perFornitore = {}; const errori = {};
  await Promise.all(PROVIDER_DIRETTI.map(async ({ id, etichetta }) => {
    if (!conChiave.has(id)) { perFornitore[id] = null; return; } // niente chiave ≠ zero modelli
    try {
      const risposta = await leggi(`/api/v1/providers/${id}/models`);
      perFornitore[id] = risposta?.modelli || [];
      /* Decisione 63 (03/11/2026): un motore locale spento arriva come dato; si disegna come prima, «non acceso», mai «zero modelli» */
      if (risposta?.raggiungibile === false) errori[id] = t('modelli.fonti.nonAcceso', { nome: etichetta });
    }
    catch (e) { perFornitore[id] = []; errori[id] = `${etichetta}: ${e.message}`; }
  }));
  // Solo la chat principale può aprire il processo. Nessuna sonda ACP per l'abbonamento.
  if (selettoreChat && dati?.claudeCodeEsterno === 'installato') {
    perFornitore.esterno = [{ id: 'esterno:abbonamento-claude', provider: 'esterno',
      nome: t('modelli.abbonamento.nome'), descrizione: t('modelli.abbonamento.esegue'),
      accesso: indicazioneAccesso(dati.accessoAgenteDesktop),
      capacita: { toolCall: true, reasoning: true } }, ...(perFornitore.esterno ?? [])];
  } else if (selettoreChat && dati?.claudeCodeEsterno === 'assente') {
    perFornitore.esterno ??= [];
    return { perFornitore, errori, guidaAbbonamento: t('modelli.abbonamento.installa') };
  }
  return { perFornitore, errori };
}

/*
 * ⭐⭐⭐ BC-61, secondo giro (17/09/2026) — IL NOME UMANO DI UN FORNITORE, IN UN POSTO SOLO.
 *
 * Il primo giro leggeva il nome da `PROVIDER_DIRETTI` e teneva il ponte fra le grafie dentro
 * `workspace-footer.js`. Il revisore ha misurato due buchi:
 *  · D13 — `openrouter`, `ollama` e `local` NON stanno in `PROVIDER_DIRETTI` (è l'elenco dei
 *    fornitori DIRETTI, e quei tre non lo sono) ⇒ il piede restava muto proprio per i fornitori
 *    che la app elenca per primi: chi lavora via OpenRouter non leggeva niente;
 *  · D14 — la cassa: `Z-AI/glm-…` non è `z-ai/glm-…`, e un id scritto in maiuscolo tornava ignoto.
 * ⇒ Il ponte vive QUI, accanto alla mappa che completa, e non in casa di chi la consuma.
 *
 * ⛔ Le tre voci nuove non sono nomi inventati: sono gli stessi che la striscia delle fonti già
 *   scrive due funzioni più in basso («OpenRouter», «Locali») e che il registro del backend usa.
 *   Un quarto nome scritto a mano sarebbe la terza mappa che questa corsia sta togliendo.
 */
const NOMI_FUORI_DAI_DIRETTI = Object.freeze({
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
  /* ⛔ «locale» resta «locale», la parola che il piede scrive dal 05/09 ed è documentata in testa a
     `workspace-footer.js`. Non è un fornitore: è «gira su questo computer». Cambiarla qui sarebbe
     un ritocco di copia che nessuno ha chiesto, dentro un giro che cura tutt'altro. */
  get local() { return t('modelli.sources.local'); },
  get locale() { return t('modelli.sources.local'); },
  get locali() { return t('modelli.sources.local'); },
});

/* Le due grafie dello stesso fornitore: API diretta ↔ prefisso del catalogo OpenRouter. */
const PONTE_CATALOGO = Object.freeze({
  'z-ai': 'zai', 'x-ai': 'xai', google: 'gemini', moonshotai: 'kimi', mistralai: 'mistral',
});

/**
 * Il nome umano di un fornitore, o `null` se nessuna mappa lo conosce.
 * ⛔ Di un fornitore che non si sa nominare non si scrive l'ID: chi chiama tace la sua metà. Le
 *   tre strade erano inventare un nome (bugia), stampare l'id (il difetto) o lasciare un buco
 *   visibile — e la lezione del 10/09 sul tema «Violet» dice che un ripiego che trasforma un buco
 *   in una bugia è peggio del buco.
 */
export function nomeFornitore(id) {
  const chiave = String(id ?? '').trim().toLowerCase(); // D14: `Z-AI` e `z-ai` sono lo stesso fornitore
  if (chiave === '') return null;
  if (Object.hasOwn(NOMI_FUORI_DAI_DIRETTI, chiave)) return NOMI_FUORI_DAI_DIRETTI[chiave];
  const cercato = PONTE_CATALOGO[chiave] || chiave;
  return PROVIDER_DIRETTI.find((p) => p.id === cercato)?.etichetta ?? null;
}

const ID_DIRETTI = new Set(PROVIDER_DIRETTI.map((p) => p.id));

/** Vero se la scheda è uno dei tre fornitori diretti (e non OpenRouter o i locali). */
export function eFonteDiretta(fonte) {
  return ID_DIRETTI.has(String(fonte || ''));
}

/**
 * @typedef {object} Cataloghi
 * @property {Array|null} openrouter i modelli di OpenRouter (`null` = non ancora letti)
 * @property {Array|null} locali i modelli installati su questo computer (`null` = non ancora letti)
 * @property {Record<string, Array|null>|null} diretti per fornitore: array di modelli, `null` se la
 *   chiave non è collegata (che NON è «zero modelli»), l'intera mappa `null` se non si è ancora letto
 */

/**
 * La striscia delle schede: etichetta e conteggio VERI, mai un numero fisso.
 *
 * `conto` è `null` quando il numero non si sa ancora (catalogo in lettura) oppure quando non può
 * esistere (chiave non collegata): in tutti e due i casi la pillola del conteggio non si disegna,
 * perché uno zero inventato è peggio di nessun numero.
 *
 * @param {Cataloghi} cataloghi
 * @returns {Array<{id:string, etichetta:string, conto:number|null, collegato:boolean}>}
 */
export function fontiDelSelettore({ openrouter = null, locali = null, diretti = null, guidaAbbonamento = null } = {}) {
  /* 0.2.2 (SignPath): con il catalogo pubblico spento la lista è quella incorporata per scelta, non «di riserva» per un guasto */
  const etichetta = (nome, modelli) => !modelli?.some(m => m.catalogo?.fonte === 'riserva') ? nome
    : modelli.some(m => m.catalogo?.catalogoPubblicoSpento === true) ? t('modelli.sources.builtInList', { name: nome })
      : t('modelli.sources.reserveList', { name: nome });
  const fonti = [
    { id: 'openrouter', etichetta: etichetta('OpenRouter', openrouter), conto: contaOppureNull(openrouter), collegato: true },
    { id: 'locali', etichetta: t('modelli.sources.localModels'), conto: contaOppureNull(locali), collegato: true },
  ];
  for (const provider of PROVIDER_DIRETTI) {
    const elenco = diretti ? diretti[provider.id] : null;
    // P-L-bis: app.js rappresenta anche gli errori HTTP con []; serve la destinazione reale.
    if (provider.id === 'esterno' && !guidaAbbonamento && !elenco?.some(m => m.id === 'esterno:predefinito' || m.id === 'esterno:abbonamento-claude')) continue;
    // P-D: Z.AI diventa disponibile dopo il caricamento con una chiave presente.
    if (provider.soloSeCollegato && !Array.isArray(elenco)) continue;
    fonti.push({
      id: provider.id,
      etichetta: provider.id === 'esterno' && elenco?.length === 1 && elenco[0].id === 'esterno:abbonamento-claude'
        ? t('modelli.abbonamento.nome') : etichetta(provider.etichetta, elenco),
      conto: contaOppureNull(elenco),
      // `collegato` è falso solo quando SAPPIAMO che la chiave manca: prima di leggere non si accusa.
      collegato: !diretti || Array.isArray(elenco),
    });
  }
  return fonti;
}

/** I modelli della scheda scelta, o `null` se quel catalogo non è ancora stato letto. */
export function modelliDellaFonte(fonte, { openrouter = null, locali = null, diretti = null } = {}) {
  if (fonte === 'openrouter') return openrouter;
  if (fonte === 'locali') return locali;
  if (!eFonteDiretta(fonte)) return null;
  if (!diretti) return null;
  const elenco = diretti[fonte];
  return Array.isArray(elenco) ? elenco : null;
}

/**
 * Che cosa dire quando la scheda di un fornitore diretto non ha righe da mostrare.
 *
 * ⛔ Tre stati, tre frasi: una sola frase per tutti è il difetto che questo modulo esiste per
 *   togliere. E ogni frase dice il passo successivo, non solo il fatto.
 *
 * @param {string} fonte l'id del fornitore
 * @param {{diretti: Record<string, Array|null>|null, errori?: Record<string, string>}} stato
 * @returns {string}
 */
export function fraseVuotoDiretto(fonte, { diretti = null, errori = {} } = {}) {
  const etichetta = PROVIDER_DIRETTI.find((p) => p.id === fonte)?.etichetta || fonte;
  if (errori && errori[fonte]) return t('modelli.sources.catalogUnavailable', { provider: etichetta, error: errori[fonte] });
  if (fonte === 'esterno') return t('modelli.sources.configureExternalAgent');
  if (!diretti) return t('modelli.sources.readingCatalog', { provider: etichetta });
  if (!Array.isArray(diretti[fonte])) {
    /* ⛔ Un motore locale non ha una chiave da collegare: dirgli di collegarla manderebbe la
       persona a cercare una pagina che non esiste. Il passo successivo e' un altro: accenderlo. */
    return senzaChiave(fonte)
      ? t('modelli.sources.startLocalProvider', { provider: etichetta })
      : t('modelli.sources.connectProviderKey', { provider: etichetta });
  }
  return t('modelli.sources.noProviderModels', { provider: etichetta });
}

function contaOppureNull(elenco) {
  return Array.isArray(elenco) ? elenco.length : null;
}

/** Dettagli per la scelta, non spesa del giro. Riusa il formato monetario italiano del catalogo. */
export function descrizioneModelloSelettore(modello = {}) {
  const numero = new Intl.NumberFormat(localeUI(), { maximumFractionDigits: 0, useGrouping: true });
  const prezzo = valore => {
    const testo = prezzoPerMilione(valore);
    const dichiarato = valore != null && typeof valore !== 'boolean' && typeof valore !== 'object' && String(valore).trim() !== '' && Number.isFinite(Number(valore)) && Number(valore) >= 0;
    return dichiarato ? t('modelli.sources.pricePerMillion', { price: testo }) : t('modelli.sources.unavailable');
  };
  const capacita = valore => valore === true ? t('modelli.sources.yes') : valore === false ? t('modelli.sources.no') : t('modelli.sources.unavailable');
  const dettagli = [
    t('modelli.sources.context', { value: Number.isFinite(modello.contextLength) && modello.contextLength > 0 ? tn('modelli.sources.contextOneToken', 'modelli.sources.contextTokens', modello.contextLength, { n: numero.format(modello.contextLength) }) : t('modelli.sources.unavailable') }),
    t('modelli.sources.input', { value: prezzo(modello.prezzoPrompt) }),
    t('modelli.sources.output', { value: prezzo(modello.prezzoCompletion) }),
    t('modelli.sources.cacheRead', { value: prezzo(modello.prezzoCacheRead) }),
    t('modelli.sources.cacheWrite', { value: prezzo(modello.prezzoCacheWrite) }),
    t('modelli.sources.tools', { value: capacita(modello.capacita?.toolCall) }),
    t('modelli.sources.reasoning', { value: capacita(modello.capacita?.reasoning) }),
  ];
  if (modello.alias) dettagli.unshift(t('modelli.sources.latestVersion'));
  if (modello.prezziPerMilione?.tiers?.length || modello.prezziPerMilione?.context_over_200k) dettagli.push(t('modelli.sources.contextPricing'));
  if (modello.catalogo?.fonte === 'riserva') {
    const data = modello.catalogo.dataRiserva;
    const parti = typeof data === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/u.exec(data);
    /* 0.2.2 (SignPath): spento dalla persona non è «non raggiungibile» (`catalogo-pubblico.mjs`, `model-catalog.mjs`) */
    const chiaveRiserva = modello.catalogo.catalogoPubblicoSpento === true ? 'modelli.sources.reserveCatalogOff' : 'modelli.sources.reserveCatalog';
    dettagli.unshift(t(chiaveRiserva, { date: parti ? t('modelli.sources.reserveDate', { date: `${parti[3]}/${parti[2]}/${parti[1]}` }) : '' }));
    if (modello.catalogo.avvisi?.some(a => a.codice === 'CATALOG_CACHE_CORRUPT')) dettagli.push(t('modelli.sources.corruptCacheRejected'));
    return dettagli.join(' · ');
  }
  const data = modello.catalogo?.aggiornatoAlle;
  dettagli.push(typeof data === 'string' && Number.isFinite(Date.parse(data))
    ? t('modelli.sources.catalogDataDate', { date: new Intl.DateTimeFormat(localeUI(), { timeZone: 'Europe/Rome' }).format(new Date(data)) })
    : t('modelli.sources.catalogDateUnavailable'));
  if (modello.catalogo?.fallbackRete) {
    const etaMs = modello.catalogo.etaCacheMs;
    dettagli.push(t('modelli.sources.savedCopy', { age: Number.isFinite(etaMs) && etaMs >= 0 ? tn('modelli.sources.cacheAgeOneSecond', 'modelli.sources.cacheAge', Math.floor(etaMs / 1000), { n: numero.format(Math.floor(etaMs / 1000)) }) : t('modelli.sources.cacheAgeUnavailable') }));
  }
  if (modello.catalogo?.avvisi?.some(a => a.codice === 'CATALOG_CACHE_CORRUPT')) dettagli.push(t('modelli.sources.corruptCacheRejected'));
  if (modello.catalogo?.avvisi?.some(a => a.codice === 'CATALOG_CACHE_WRITE_FAILED')) dettagli.push(t('modelli.sources.catalogSaveUnavailable'));
  return dettagli.join(' · ');
}

/** Il chiamante conserva il pulsante e i gesti: questo frammento scrive soltanto testo sicuro. */
export function aggiornaTestoModelloSelettore(contenitore, modello) {
  const nome = contenitore.ownerDocument.createElement('strong');
  nome.textContent = modello.nome || t('modelli.sources.modelNameUnavailable');
  const dettagli = contenitore.ownerDocument.createElement('small');
  dettagli.textContent = descrizioneModelloSelettore(modello);
  contenitore.replaceChildren(nome, dettagli);
}
