/*
 * La lingua dei menu e delle superfici (B8 + P-i18n, 06/09) — la meccanica del mockup (H21): la
 * PREFERENZA («Segui il sistema», Italiano, English) e la LINGUA RISOLTA sono due cose; i dati
 * restano neutri.
 *
 * Due strade, una sola lingua:
 *   · i menu del template, marcati `data-t` (testo) e `data-ph` (placeholder), con chiavi astratte;
 *   · tutto ciò che il codice scrive a schermo, con `t('frase italiana')`: la chiave È la frase
 *     italiana (stile gettext/Lingui, lingui.dev «Explicit vs generated IDs», letto il
 *     06/09/2026); senza traduzione resta l'italiano, mai un vuoto. `tn(uno, molti, n)` sceglie la
 *     forma col plurale della lingua risolta (`Intl.PluralRules`, locize «i18n pluralization 2026»).
 * Il dizionario inglese sta in `src/i18n/en.js`, organizzato per categorie.
 *
 * Ricerca 06/09/2026: la scelta esplicita della persona vince sempre sul rilevamento automatico;
 * senza scelta si negozia da `navigator.languages`; `lang` sull'elemento radice dichiara la lingua
 * risolta (phrase.com, MDN Navigator.language, W3C i18n). Un difetto noto in strumenti simili:
 * «Segui il sistema» che non viene ricordato al riavvio — qui la preferenza vive nello store dell'aspetto.
 */
import EN from '../i18n/en.js';
import { TESTI, aggiungiTesti } from '../i18n/testi/index.js';
import { PEZZI_DELLE_LINGUE } from '../i18n/lingue-a-richiesta.js';

export const LINGUE = Object.freeze(['sistema', 'it', 'en']);
/* La lingua delle chiavi VECCHIE (la frase italiana come chiave, stile gettext): resta finché il cricchetto del cancello non
   porta a zero le chiamate `t('frase italiana')` (owner 03/10/2026, «chiavi stabili, inglese di riserva»). */
export const LINGUA_PREDEFINITA = 'it';
/* La riserva delle chiavi stabili: una voce che mancasse nella lingua scelta si dice in inglese, mai in italiano. */
export const LINGUA_DI_RISERVA = 'en';
/*
 * ⛔ La PSEUDO-LINGUA del cancello (strato 3, owner 03/10/2026). Non si offre alla persona: si accende con `#lingua=qps` (il
 *   codice della pseudo-lingua di Windows, «qps-ploc»). Ogni testo che passa dal dizionario esce come «⟦Šéttíñgš⟧»; ciò che
 *   sulla pagina resta in chiaro è un testo sfuggito al dizionario (pseudo-localizzazione: simplelocalize, l10n.dev, 03/10).
 */
export const LINGUA_PSEUDO = 'qps';

/* Le vocali accentate della pseudo-lingua: il testo resta leggibile, e si vede a colpo d'occhio che è passato di qui. */
const ACCENTI = Object.freeze({ a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', n: 'ñ', s: 'š', c: 'ç' });
/** La forma pseudo di un testo: lettere accentate, segnaposto `{nome}` intatti, fra «⟦» e «⟧». */
export function pseudo(testo) {
  const corpo = String(testo ?? '').split(/(\{[a-zA-Z0-9_]+\})/u)
    .map((pezzo) => (/^\{[a-zA-Z0-9_]+\}$/u.test(pezzo) ? pezzo : pezzo.replace(/[aeiouAEIOUnsc]/gu, (c) => ACCENTI[c] ?? c)))
    .join('');
  return `⟦${corpo}⟧`;
}
export const EVENTO_LINGUA = 'talos:lingua';

const DIZIONARI = Object.freeze({ en: EN, [LINGUA_PSEUDO]: EN });

/** I menu del template (chiavi astratte): l'italiano è la lingua di partenza, l'inglese sta nel dizionario. */
export const DIZIONARIO = Object.freeze({
  it: Object.freeze({
    nuova: 'Nuova', luoghi: 'Luoghi', altro: 'Altro', fissate: 'Fissate', sessioni: 'Sessioni', cerca: 'Cerca chat…',
    capability: 'Capability', board: 'Board', libreria: 'Libreria', memoria: 'Memoria', attivita: 'Attività',
    chat: 'Chat', terminale: 'Terminale', review: 'Review', browser: 'Browser', comandi: 'Comandi',
  }),
  en: EN.menu,
  [LINGUA_PSEUDO]: Object.freeze(Object.fromEntries(Object.entries(EN.menu).map(([k, v]) => [k, pseudo(v)]))),
});

export const NOMI_LINGUA = Object.freeze({ it: 'italiano', en: 'English' });

/* ---------- the languages on request (0.2.10, weight of `app.js`) ---------- */

/*
 * The build of `app.js` defines `__TALOS_LINGUE_A_RICHIESTA__` (`scripts/build.mjs`): the languages whose dictionary is NOT in the
 *   bundle and arrives as a piece by address (`PEZZI_DELLE_LINGUE`, `i18n/lingue-a-richiesta.js`). Everywhere else (Node tests, the
 *   bubble, the sign) the name is not defined and every language is already whole. Same idea as goose
 *   (`ui/desktop/src/i18n/index.ts:104-113`, English in the code, every other catalogue a dynamic `import()`).
 */
/* global __TALOS_LINGUE_A_RICHIESTA__ */
const LINGUE_FUORI_DAL_BUNDLE = typeof __TALOS_LINGUE_A_RICHIESTA__ !== 'undefined' && Array.isArray(__TALOS_LINGUE_A_RICHIESTA__) ? __TALOS_LINGUE_A_RICHIESTA__ : [];
let daCaricare = new Set(LINGUE_FUORI_DAL_BUNDLE);
const importaDiSerie = (indirizzo) => import(indirizzo); // a variable on purpose: esbuild would inline a path it can resolve
let importaPezzo = importaDiSerie;
const inCorso = new Map();

/** Whether the dictionary of `lingua` is whole (in the bundle, or its piece already arrived). */
export function linguaPronta(lingua) { return !daCaricare.has(lingua); }

/**
 * Loads the piece of `lingua` once (concurrent calls share the promise) and adds its entries to `TESTI`. A failure is not
 *   remembered: the next call tries again. Resolves `true`; rejects when the piece is missing, empty or unreachable.
 */
export function caricaLingua(lingua) {
  if (!daCaricare.has(lingua)) return Promise.resolve(true);
  if (inCorso.has(lingua)) return inCorso.get(lingua);
  const promessa = (async () => {
    const indirizzo = PEZZI_DELLE_LINGUE[lingua];
    if (!indirizzo) throw new Error(`no piece for the language "${lingua}"`);
    const voci = (await importaPezzo(indirizzo))?.default;
    if (!voci || typeof voci !== 'object' || !Object.keys(voci).length) throw new Error(`the piece of the language "${lingua}" is empty`);
    aggiungiTesti(lingua, voci);
    daCaricare.delete(lingua);
    return true;
  })().finally(() => inCorso.delete(lingua));
  inCorso.set(lingua, promessa);
  return promessa;
}

/** For the tests only: which languages are «on request» and how a piece is imported (no argument = back to the defaults). */
export function impostaLingueARichiesta({ lingue = LINGUE_FUORI_DAL_BUNDLE, importa = importaDiSerie } = {}) {
  daCaricare = new Set(lingue);
  inCorso.clear();
  importaPezzo = importa;
}

/** The key of the desktop settings in `localStorage` (the same as `DESKTOP_SETTINGS_KEY` in `legacy/app.js`). */
export const CHIAVE_IMPOSTAZIONI_DESKTOP = 'talos.harness.desktop.settings.v1';

/**
 * The language the page will start in, chosen as `applicaAspettoDesktop` chooses it: the pseudo-language from the anchor, then
 *   the saved `appearance.uiLanguage`, then the browser languages, then English. `salvate` is the raw stored text: unreadable
 *   counts as not saved (Hermes `apps/desktop/src/i18n/context.tsx:191`: a saved choice wins over the machine).
 */
export function linguaDiAvvio({ salvate = null, lingueBrowser = [], ancora = '' } = {}) {
  let preferenza;
  try { const archivio = JSON.parse(salvate ?? 'null'); preferenza = archivio?.appearance?.uiLanguage ?? archivio?.uiLanguage; } catch { preferenza = undefined; }
  return linguaDaIndirizzo(ancora) ?? risolviLingua(preferenza, lingueBrowser);
}

/**
 * Called by `main.js` BEFORE the monolith is imported: when the start language is on request its piece is awaited here, so
 *   the first paint is already in that language and no screen ever shows English first. A failure is logged and the start
 *   goes on: `applicaLingua` keeps the language it has and tries again, never a raw key.
 */
export async function preparaLinguaDiAvvio({ finestra = globalThis } = {}) {
  let salvate = null;
  try { salvate = finestra.localStorage?.getItem(CHIAVE_IMPOSTAZIONI_DESKTOP) ?? null; } catch { salvate = null; }
  const navigatore = finestra.navigator || {};
  const lingua = linguaDiAvvio({ salvate, lingueBrowser: navigatore.languages || [navigatore.language], ancora: finestra.location?.hash });
  try { await caricaLingua(lingua); } catch (errore) { console.warn('[TALOS] language piece not loaded at start:', errore); }
  if (linguaPronta(lingua)) impostaLingua(lingua); // the monolith's own module-level `t()` calls already speak it
  return lingua;
}

/**
 * La pseudo-lingua dall'àncora dell'indirizzo (strato 3 del cancello, 03/10/2026): `#lingua=qps` e nient'altro. Torna
 *   `LINGUA_PSEUDO` o `null`; ogni altro valore non cambia la lingua, perché la pseudo-lingua non è una scelta della persona.
 *   L'àncora e non la query: il server rifiuta ogni parametro su `/` (QUERY_INVALID), e l'àncora non gli arriva mai — è lo
 *   stesso canale dei parametri del lanciatore (`#open-workspace=…`, `#avvia-doctor=1`).
 */
export function linguaDaIndirizzo(ancora) {
  try { return new URLSearchParams(String(ancora ?? '').replace(/^#/u, '')).get('lingua') === LINGUA_PSEUDO ? LINGUA_PSEUDO : null; } catch { return null; }
}

/** La lingua risolta: la preferenza esplicita, altrimenti la prima lingua del browser che conosciamo, altrimenti l'inglese. */
export function risolviLingua(preferenza, lingueBrowser = []) {
  if (preferenza && preferenza !== 'sistema' && DIZIONARIO[preferenza]) return preferenza;
  const elenco = Array.isArray(lingueBrowser) ? lingueBrowser : [lingueBrowser];
  for (const voce of elenco) {
    const codice = String(voce || '').slice(0, 2).toLowerCase();
    if (DIZIONARIO[codice]) return codice;
  }
  return 'en';
}

/** «Segui il sistema (italiano)» — la preferenza e la lingua che ne risulta, insieme. */
export function etichettaLinguaRisolta(preferenza, risolta) {
  const nome = NOMI_LINGUA[risolta] || risolta;
  /* 03/10/2026: chiavi stabili; il nome della lingua dentro la frase è nella lingua corrente («italiano» / «Italian»), la voce
     del menu fuori dalla frase resta il nome nativo (`NOMI_LINGUA`). */
  return preferenza === 'sistema' || !preferenza
    ? t('impostazioni.language.followSystem', { lingua: NOMI_LINGUA[risolta] ? t(`impostazioni.language.inline.${risolta}`) : nome })
    : nome;
}

/* ---------- t() e tn(): la lingua corrente ---------- */

let linguaCorrente = LINGUA_PREDEFINITA;
let indice = new Map();
let regolePlurale = new Intl.PluralRules(LINGUA_PREDEFINITA);

function costruisciIndice(dizionario) {
  const mappa = new Map();
  for (const [categoria, voci] of Object.entries(dizionario || {})) {
    if (categoria === 'menu') continue; // chiavi astratte, non frasi
    for (const [chiave, valore] of Object.entries(voci)) mappa.set(chiave, valore);
  }
  return mappa;
}

/** Imposta la lingua corrente di `t()`/`tn()`. Torna la lingua davvero impostata. */
export function impostaLingua(lingua) {
  linguaCorrente = DIZIONARI[lingua] || lingua === LINGUA_PREDEFINITA ? lingua : LINGUA_PREDEFINITA;
  indice = linguaCorrente === LINGUA_PREDEFINITA ? new Map() : costruisciIndice(DIZIONARI[linguaCorrente]);
  try { regolePlurale = new Intl.PluralRules(linguaCorrente === LINGUA_PSEUDO ? LINGUA_DI_RISERVA : linguaCorrente); } catch { regolePlurale = new Intl.PluralRules(LINGUA_PREDEFINITA); }
  return linguaCorrente;
}

export function linguaCorrenteDiT() { return linguaCorrente; }

export function interpola(frase, parametri) {
  if (!parametri) return frase;
  return String(frase).replace(/\{([a-zA-Z0-9_]+)\}/g, (tutto, nome) => (nome in parametri ? String(parametri[nome]) : tutto));
}

/* Una chiave stabile: `area.nome` (minuscole, punti, niente spazi). Ciò che non lo è, è una frase italiana vecchia. */
export const FORMA_DELLA_CHIAVE = /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_]+)+$/u;

/**
 * Il testo nella lingua corrente.
 * - Con una CHIAVE STABILE (`t('kernel.contenutoSospetto.segno')`): la voce della lingua, altrimenti quella inglese.
 * - Con una frase italiana (chiave vecchia): la traduzione di `en.js`, altrimenti la frase — è il difetto che il cricchetto
 *   del cancello porta a zero.
 */
export function t(frase, parametri) {
  if (FORMA_DELLA_CHIAVE.test(frase) && TESTI[LINGUA_DI_RISERVA][frase] !== undefined) {
    const lingua = linguaCorrente === LINGUA_PSEUDO ? LINGUA_DI_RISERVA : linguaCorrente;
    const voce = TESTI[lingua]?.[frase] ?? TESTI[LINGUA_DI_RISERVA][frase];
    return interpola(linguaCorrente === LINGUA_PSEUDO ? pseudo(voce) : voce, parametri);
  }
  const tradotta = linguaCorrente === LINGUA_PREDEFINITA ? frase : (indice.get(frase) ?? frase);
  /* 03/10/2026: in pseudo-lingua si marca solo ciò che ha davvero l'inglese. Una frase vecchia SENZA traduzione ricade
     sull'italiano anche in inglese: marcarla la nasconderebbe allo strato 3, che esiste proprio per vederla. */
  return interpola(linguaCorrente === LINGUA_PSEUDO && indice.has(frase) ? pseudo(tradotta) : tradotta, parametri);
}

/** Un elenco detto nella lingua corrente: «a, b e c» / «a, b and c» (`Intl.ListFormat`, congiunzione). */
export function elenco(voci) {
  const lista = (voci ?? []).map(String);
  try { return new Intl.ListFormat(linguaCorrente === LINGUA_PSEUDO ? LINGUA_DI_RISERVA : linguaCorrente, { style: 'long', type: 'conjunction' }).format(lista); }
  catch { return lista.join(', '); }
}

/** La forma singolare o plurale secondo la lingua corrente, con `{n}` già sostituito. */
export function tn(uno, molti, n, parametri) {
  const forma = regolePlurale.select(Number(n)) === 'one' ? uno : molti;
  return t(forma, { n, ...(parametri || {}) });
}

/**
 * Le frasi di `frasi` senza traduzione nella lingua data — per il test di copertura.
 * 03/10/2026 (corsia E): le tabelle dei componenti (nomi degli attrezzi, gruppo «Pull request»…) ora portano CHIAVI stabili.
 *   Una chiave è presente quando la voce c'è nella lingua data E nell'italiano, la lingua sorgente: è il controllo «chiave
 *   della sorgente assente nella lingua di destinazione» di i18n-check (github.com/lingualdev/i18n-check, letto il 03/10/2026).
 *   Una chiave inventata resta mancante, come una frase inventata.
 */
export function traduzioniMancanti(lingua, frasi) {
  const mappa = costruisciIndice(DIZIONARI[lingua]);
  const chiavePresente = (frase) => FORMA_DELLA_CHIAVE.test(frase)
    && TESTI[lingua]?.[frase] !== undefined && TESTI[LINGUA_PREDEFINITA]?.[frase] !== undefined;
  return frasi.filter((frase) => !mappa.has(frase) && !chiavePresente(frase));
}

/* ---------- il template ---------- */

/** `[title]a.b;[aria-label]c.d` → [['title', 'a.b'], ['aria-label', 'c.d']]. Un pezzo senza la forma giusta si scarta. */
export function attributiDaTradurre(valore) {
  return String(valore ?? '').split(';').map((pezzo) => /^\s*\[([a-zA-Z-]+)\]\s*(\S+)\s*$/u.exec(pezzo)).filter(Boolean).map((m) => [m[1], m[2]]);
}

function primoTesto(el) {
  for (const nodo of el.childNodes) if (nodo.nodeType === 3 && nodo.data.trim()) return nodo;
  return null;
}

/**
 * Applica la lingua alla radice: `lang`, i testi `[data-t]` (solo il PRIMO nodo di testo, così un
 * badge di conteggio dentro la scheda «Terminale 2» resta), i placeholder `[data-ph]`, e la lingua
 * di `t()`. Avvisa chi disegna (`talos:lingua` sulla radice) così le superfici si ridisegnano.
 * @returns {number} quanti elementi ha toccato
 */
/*
 * ⛔ Corsia S1 (03/10/2026): `applicaLingua` non gira solo all'avvio ma a OGNI applicazione delle preferenze (anche cambiando il
 *   tema), e i `data-t` del modello stanno anche su testi che il codice aggiorna da solo («Verifica in corso…», il numero delle
 *   notifiche, lo stato di un runtime). Una chiave STABILE si scrive quindi solo se il testo dice ancora la frase del modello (in
 *   una delle due lingue) o l'ultima cosa scritta da qui: un testo cambiato dal codice è uno stato vero, e non si riporta indietro.
 */
const scrittoDaQui = new WeakMap(); // elemento → { '#testo'?: string, [attributo]: string }
const normale = (x) => String(x ?? '').replace(/\s+/gu, ' ').trim();
function ancoraDelModello(el, dove, chiave, attuale) {
  const ora = normale(attuale);
  return ora === '' || ora === normale(scrittoDaQui.get(el)?.[dove]) || ora === TESTI.it?.[chiave] || ora === TESTI[LINGUA_DI_RISERVA][chiave];
}
function ricorda(el, dove, valore) {
  const voce = scrittoDaQui.get(el) ?? {};
  voce[dove] = valore;
  scrittoDaQui.set(el, voce);
}

let ultimaRichiesta = null;
export function applicaLingua(root, lingua) {
  /* 0.2.10: a language whose piece has not arrived yet is NOT applied half-way (English mixed with the few resident Italian
     entries): the screen keeps the language it has, the piece is fetched, and the switch happens in one go — only if nobody asked
     for another language meanwhile (EN→IT→EN quickly must end in English). */
  ultimaRichiesta = lingua;
  if (!linguaPronta(lingua)) {
    caricaLingua(lingua).then(
      () => { if (ultimaRichiesta === lingua) applicaLingua(root, lingua); },
      (errore) => console.warn('[TALOS] language piece not loaded:', errore),
    );
    return 0;
  }
  const d = DIZIONARIO[lingua] || DIZIONARIO[LINGUA_PREDEFINITA];
  const radice = root.documentElement || root;
  radice.setAttribute('lang', lingua);
  const cambiata = impostaLingua(lingua) !== undefined && lingua !== radice.dataset?.linguaApplicata;
  if (radice.dataset) radice.dataset.linguaApplicata = lingua;
  let toccati = 0;
  /* 03/10/2026, corsia S1: un `data-t` con una CHIAVE STABILE (`modello.home.titolo`) si legge con `t()`, nella lingua corrente
     e in pseudo-lingua; un `data-t` con una frase italiana (quelli di prima) continua col dizionario vecchio. */
  const stabile = (k) => FORMA_DELLA_CHIAVE.test(k || '') && TESTI[LINGUA_DI_RISERVA][k] !== undefined;
  for (const el of root.querySelectorAll('[data-t]')) {
    const chiave = el.getAttribute('data-t');
    const valore = stabile(chiave) ? t(chiave) : d[chiave];
    if (!valore) continue;
    const testo = primoTesto(el);
    if (stabile(chiave)) {
      if (!ancoraDelModello(el, '#testo', chiave, testo ? testo.data : el.textContent)) continue;
      ricorda(el, '#testo', valore);
    }
    /* 03/10/2026, corsia S1: si conserva anche lo spazio in TESTA (`<button><svg/> Nuova</button>`): senza, fra l'icona e la
       parola lo spazio sparirebbe anche in italiano. Uno spazio solo: è come il browser rende qualunque spazio iniziale. */
    if (testo) { const testaSpazio = /^\s/.test(testo.data) ? ' ' : ''; const codaSpazio = /\s$/.test(testo.data) ? ' ' : ''; testo.data = testaSpazio + valore + codaSpazio; } else el.textContent = valore;
    toccati += 1;
  }
  for (const el of root.querySelectorAll('[data-ph]')) {
    const valore = d[el.getAttribute('data-ph')];
    if (!valore) continue;
    el.placeholder = valore;
    toccati += 1;
  }
  /* Gli attributi: `data-t-attr="[title]area.chiave;[aria-label]area.chiave2"` — la forma di jquery-i18next (README, letto il
     03/10/2026), un attributo solo con il nome fra parentesi quadre e il punto e virgola come separatore. Solo chiavi stabili. */
  for (const el of root.querySelectorAll('[data-t-attr]')) {
    for (const [nome, chiave] of attributiDaTradurre(el.getAttribute('data-t-attr'))) {
      if (!stabile(chiave)) continue;
      if (!ancoraDelModello(el, nome, chiave, el.getAttribute(nome))) continue;
      const valore = t(chiave);
      ricorda(el, nome, valore);
      el.setAttribute(nome, valore);
      toccati += 1;
    }
  }
  if (cambiata && typeof radice.dispatchEvent === 'function' && typeof CustomEvent === 'function') radice.dispatchEvent(new CustomEvent(EVENTO_LINGUA, { detail: { lingua } }));
  return toccati;
}
