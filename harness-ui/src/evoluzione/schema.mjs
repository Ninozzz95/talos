// @ts-check
/*
 * EV-1: lo schema del manifesto di una versione, `talos.evoluzione.creazione.v1` (architettura, cap. 8, l'esempio completo; i nomi dei
 * campi li fissa questa forma). `validaManifesto(m) → { ok, codice, percorso, avvisi, pulito }`. Puro: niente disco, niente rete.
 *
 * Le due regole sulle cose sconosciute (cap. 1, «Versioni»):
 * - un campo obbligatorio sconosciuto = RIFIUTO `campoFuoriSchema` (come i blocchi, `src/blocchi/catalogo.mjs:22-40`): un manifesto non
 *   porta mai un campo che il server non capisce, perché il server decide su ciò che il manifesto dice;
 * - un'estensione facoltativa sconosciuta = SCARTATA con un avviso (regola di AG-UI 1.0). Le estensioni stanno in `metadata.extensions`
 *   con chiavi `talos_*`; lo spazio `a2ui_` è riservato da A2UI («reserved `a2ui_` namespace», `a2ui-2026-11-27/specification/v1_0/docs/
 *   evolution_guide.md:14`) e qui si RIFIUTA.
 * Le lingue (cap. 2, «Lingue»): ogni testo ha `en` e `it`; se ne manca una si copia l'altra e si avvisa, mai una rottura.
 * Gli id dei posti, dei luoghi e delle capacità qui si controllano solo nella forma: il registro dei luoghi e il catalogo delle capacità
 * (lotto C) dicono se esistono.
 */
import { eImpronta, improntaDiTesto } from './impronte.mjs';
import { TETTI } from './tetti.mjs';

export const SCHEMA_DEL_MANIFESTO = 'talos.evoluzione.creazione.v1';
export const GRADINI = Object.freeze(['L0', 'L1', 'L2', 'L3']);
export const OPERAZIONI_DEI_RITOCCHI = Object.freeze(['stile', 'disposizione', 'sostituisci', 'riveste', 'sposta', 'rinomina', 'nascondi', 'tasto']);
/** Le quattro chiavi di v1 (cap. 1, «Estensioni»). */
export const ESTENSIONI_DI_V1 = Object.freeze(['talos_fonte', 'talos_azione', 'talos_testo', 'talos_posto']);

class Rifiuto {
  /** @param {string} codice @param {string} percorso */
  constructor(codice, percorso) { this.codice = codice; this.percorso = percorso; }
}
const rifiuta = (codice, percorso) => { throw new Rifiuto(codice, percorso); };
const dove = (base, chiave) => (base ? `${base}.${chiave}` : chiave);

function eOggetto(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === null || p === Object.prototype;
}

/* ---- mattoni: ognuno ritorna il valore pulito o rifiuta ---- */
const T = {
  testo: (max = 4096) => (v, p) => (typeof v === 'string' && v.length > 0 && v.length <= max && v.isWellFormed() ? v : rifiuta('valoreNonValido', p)),
  id: (re) => (v, p) => (typeof v === 'string' && re.test(v) ? v : rifiuta('valoreNonValido', p)),
  intero: (min = 0) => (v, p) => (Number.isSafeInteger(v) && v >= min ? v : rifiuta('valoreNonValido', p)),
  costante: (c) => (v, p) => (v === c ? v : rifiuta('valoreNonValido', p)),
  scelta: (...valori) => (v, p) => (valori.includes(v) ? v : rifiuta('valoreNonValido', p)),
  impronta: () => (v, p) => (eImpronta(v) ? v : rifiuta('valoreNonValido', p)),
  oNull: (f) => (v, p) => (v === null ? null : f(v, p)),
  lista: (f) => (v, p) => (Array.isArray(v) ? v.map((x, i) => f(x, `${p}[${i}]`)) : rifiuta('valoreNonValido', p)),
  /**
   * Un oggetto chiuso: `obbligatori` e `facoltativi` sono mappe nome → mattone. Una chiave che non c'è nello schema è `campoFuoriSchema`.
   * @param {Record<string, Function>} obbligatori @param {Record<string, Function>} [facoltativi]
   */
  oggetto: (obbligatori, facoltativi = {}) => (v, p) => {
    if (!eOggetto(v)) rifiuta('valoreNonValido', p);
    for (const k of Object.keys(v)) if (!Object.hasOwn(obbligatori, k) && !Object.hasOwn(facoltativi, k)) rifiuta('campoFuoriSchema', dove(p, k));
    const fuori = {};
    for (const [k, f] of Object.entries(obbligatori)) {
      if (!Object.hasOwn(v, k) || v[k] === undefined) rifiuta('campoMancante', dove(p, k));
      fuori[k] = f(v[k], dove(p, k));
    }
    for (const [k, f] of Object.entries(facoltativi)) if (Object.hasOwn(v, k) && v[k] !== undefined) fuori[k] = f(v[k], dove(p, k));
    return fuori;
  },
};

const ID_CREAZIONE = /^crz_[0-9A-Za-z]{6,40}$/u;
/* UAX #31 come A2UI (`a2ui_protocol.md:499`): lettera o `_`, poi lettere, cifre, `_` */
const ID_SEMPLICE = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u;
const NOME_DI_COMPONENTE = /^[A-Z][A-Za-z0-9]{0,63}$/u;
/* un luogo: `talos:<parte>/<nome>`, `talos:finestra`, `creazione:<id>/<superficie>`, `libero` */
const LUOGO = /^(?:talos:[a-z][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*|creazione:crz_[0-9A-Za-z]{6,40}\/[A-Za-z_][A-Za-z0-9_]{0,63}|libero)$/u;
const TIPO_DI_POSTO = /^[a-z][a-z0-9-]{0,40}$/u;
const ORIGINE_HTTPS = /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/u;
const CAPACITA = /^[a-z]+\.[a-zA-Z]+$/u;

const RICHIESTA = T.oggetto({ sessionId: T.testo(200), messageId: T.testo(200) });
const ORIGINE = T.oggetto({
  tipo: T.scelta('fatta-qui', 'importata', 'ritorno'),
  richiesta: T.oNull(RICHIESTA),
  autore: T.oggetto({ modello: T.oNull(T.testo(200)), costruttore: T.oNull(T.testo(200)) }),
  importataDa: T.oNull(T.testo(400)),
});
const PROTOCOLLO = T.oggetto({
  tep: T.id(/^1\.\d{1,4}$/u),
  a2ui: T.costante('1.0'),
  catalogo: T.id(/^talos:catalogo\/nucleo\/\d{1,4}$/u),
  capacita: T.id(/^talos:capacita\/\d{1,4}$/u),
});
const POSTO = T.oggetto({ tipo: T.id(TIPO_DI_POSTO) }, {
  superficie: T.id(ID_SEMPLICE), etichetta: T.id(ID_SEMPLICE), icona: T.id(/^i-[a-z0-9-]{1,40}$/u),
  apre: T.oggetto({ superficie: T.id(ID_SEMPLICE) }), luogo: T.id(LUOGO), dopo: T.id(LUOGO), prima: T.id(LUOGO), comando: T.id(/^[a-z][a-z0-9-]{0,40}$/u),
});
const RITOCCO = T.oggetto({ luogo: T.id(LUOGO), fa: T.scelta(...OPERAZIONI_DEI_RITOCCHI) }, {
  dopo: T.id(LUOGO), prima: T.id(LUOGO), albero: T.impronta(), superficie: T.id(ID_SEMPLICE), stile: T.impronta(),
  etichetta: T.id(ID_SEMPLICE), tasto: T.id(/^(?:(?:Ctrl|Alt|Shift|Meta)\+){0,3}[A-Za-z0-9]{1,10}$/u),
});
/* I campi del prodotto (giudice 16/12 09:32): ciò che la gestione, la carta e la riprova leggono è DICHIARATO qui, con tipo; un campo
   che non c'è resta `campoFuoriSchema`. */
const testoAncheVuoto = (max) => (v, p) => (typeof v === 'string' && v.length <= max && v.isWellFormed() ? v : rifiuta('valoreNonValido', p));
const positivo = (v, p) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : rifiuta('valoreNonValido', p));
/** Un valore JSON puro (gli argomenti compilati): niente funzioni, niente numeri non finiti, niente prototipi strani. */
function valoreJson(v, p, profondita = 0) {
  if (profondita > 64) rifiuta('valoreNonValido', p);
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : rifiuta('valoreNonValido', p);
  if (Array.isArray(v)) return v.map((x, i) => valoreJson(x, `${p}[${i}]`, profondita + 1));
  if (!eOggetto(v)) rifiuta('valoreNonValido', p);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valoreJson(x, dove(p, k), profondita + 1)]));
}
const LETTURA_COMPILATA = T.oggetto({ id: T.testo(200), capacita: T.testo(200), aggiornaOgni: T.oNull(positivo) },
  { argomenti: valoreJson, riga: T.intero(0) });
const AZIONE_COMPILATA = T.oggetto({ id: T.testo(200), azione: T.testo(200) }, { argomenti: valoreJson, riga: T.intero(0) });
const CAMPI_DEL_PRODOTTO = {
  intento: T.testo(500), criteri: T.lista(testoAncheVuoto(4096)), sorgente: T.testo(TETTI.caratteriDiRisorsa),
  letture: T.lista(LETTURA_COMPILATA), azioni: T.lista(AZIONE_COMPILATA),
  provenienza: T.oggetto({ statoSegreto: T.lista(T.testo(200)) }),
  riprovaDi: T.oggetto({ versione: T.intero(1), impronta: T.impronta() }),
  descrizione: T.testo(500), variazioni: T.lista(T.testo(200)), ordine: T.intero(0), nome: T.testo(200),
  icona: T.id(/^[a-z0-9-]{1,40}$/u),
};
const COMPONENTE_DELLA_PERSONA = T.oggetto({ id: T.id(ID_CREAZIONE), nome: T.id(NOME_DI_COMPONENTE), versione: T.intero(1), impronta: T.impronta() });
const SUPERFICIE = T.oggetto({ id: T.id(ID_SEMPLICE), sorgente: T.impronta(), documento: T.impronta(), compilatore: T.id(/^tep-\d+\.\d+\.\d+$/u) });
const LETTURA = T.oggetto({ id: T.id(ID_SEMPLICE), capacita: T.id(CAPACITA) }, {
  dominio: T.id(ORIGINE_HTTPS), aggiornaOgni: T.intero(1), server: T.testo(200), attrezzo: T.testo(200), cartella: T.testo(400),
});
const AZIONE = T.oggetto({ id: T.id(ID_SEMPLICE), capacita: T.id(CAPACITA) }, {
  attrezzo: T.testo(200), server: T.testo(200), dominio: T.id(ORIGINE_HTTPS), carta: T.scelta('di-sempre'),
});
const CAPACITA_DICHIARATE = T.oggetto({ legge: T.lista(LETTURA), fa: T.lista(AZIONE), rete: T.lista(T.id(ORIGINE_HTTPS)) });
const TETTI_DEL_MANIFESTO = T.oggetto({ statoPrivatoByte: T.intero(0), lettureInsieme: T.intero(1) });
const PROVE = T.oggetto({ fascicolo: T.oNull(T.impronta()), esito: T.scelta('verde', 'rosso', 'nessuna'), controlli: T.intero(0) });
const FIRMA = T.oggetto({ alg: T.scelta('Ed25519', 'ES256'), chiave: T.testo(400), valore: T.id(/^[A-Za-z0-9+/]+={0,2}$/u) }, { custodia: T.scelta('tpm', 'software') });

/** I testi: chiave → `{ en, it }`; una lingua che manca si copia dall'altra (avviso), nessuna delle due è un rifiuto. */
function testi(avvisi) {
  return (v, p) => {
    if (!eOggetto(v)) rifiuta('valoreNonValido', p);
    const fuori = {};
    for (const [chiave, lingue] of Object.entries(v)) {
      const q = dove(p, chiave);
      if (!/^[a-z][a-z0-9_.]{0,80}$/u.test(chiave)) rifiuta('valoreNonValido', q);
      const t = T.oggetto({}, { en: T.testo(), it: T.testo() })(lingue, q);
      if (t.en === undefined && t.it === undefined) rifiuta('campoMancante', q);
      if (t.en === undefined || t.it === undefined) avvisi.push({ codice: 'linguaCopiata', percorso: q });
      fuori[chiave] = { en: t.en ?? t.it, it: t.it ?? t.en };
    }
    return fuori;
  };
}

/** `metadata.extensions`: `a2ui_*` rifiutata, `talos_*` di v1 tenuta, il resto scartato con un avviso. */
function metadata(avvisi) {
  return (v, p) => {
    const m = T.oggetto({}, { extensions: (x, q) => (eOggetto(x) ? x : rifiuta('valoreNonValido', q)) })(v, p);
    if (!m.extensions) return m;
    const tenute = {};
    for (const [k, val] of Object.entries(m.extensions)) {
      const q = `${dove(p, 'extensions')}.${k}`;
      if (k.startsWith('a2ui_')) rifiuta('campoFuoriSchema', q);
      if (ESTENSIONI_DI_V1.includes(k)) tenute[k] = val;
      else avvisi.push({ codice: 'estensioneScartata', percorso: q });
    }
    return { extensions: tenute };
  };
}

/** La forma dell'intero manifesto. `precedente` è `null` solo per la versione 1, e solo lì. */
function forma(avvisi) {
  return T.oggetto({
    schema: T.costante(SCHEMA_DEL_MANIFESTO), protocollo: PROTOCOLLO, id: T.id(ID_CREAZIONE), versione: T.intero(1),
    precedente: T.oNull(T.impronta()), gradino: T.scelta(...GRADINI), origine: ORIGINE, testi: testi(avvisi), posti: T.lista(POSTO),
    ritocchi: T.lista(RITOCCO), componentiDellaPersona: T.lista(COMPONENTE_DELLA_PERSONA), superfici: T.lista(SUPERFICIE),
    capacita: CAPACITA_DICHIARATE, tetti: TETTI_DEL_MANIFESTO, prove: PROVE, impronte: T.oggetto({ manifesto: T.impronta() }), firma: T.oNull(FIRMA),
  }, { metadata: metadata(avvisi), ...CAMPI_DEL_PRODOTTO });
}

/**
 * @param {unknown} m il manifesto, com'è arrivato
 * @returns {{ ok: true, avvisi: { codice: string, percorso: string }[], pulito: Record<string, any> }
 *   | { ok: false, codice: string, percorso: string, avvisi: { codice: string, percorso: string }[] }}
 */
export function validaManifesto(m) {
  /** @type {{ codice: string, percorso: string }[]} */
  const avvisi = [];
  try {
    if (!eOggetto(m)) rifiuta('valoreNonValido', '');
    const v = /** @type {Record<string, any>} */ (m);
    if (Object.hasOwn(v, 'schema') && v.schema !== SCHEMA_DEL_MANIFESTO) rifiuta('valoreNonValido', 'schema');
    const pulito = forma(avvisi)(v, '');
    if (pulito.versione === 1 && pulito.precedente !== null) rifiuta('valoreNonValido', 'precedente');
    if (pulito.versione > 1 && pulito.precedente === null) rifiuta('campoMancante', 'precedente');
    const nomi = new Set();
    pulito.superfici.forEach((s, i) => { if (nomi.has(s.id)) rifiuta('valoreNonValido', `superfici[${i}].id`); nomi.add(s.id); });
    // La sorgente tenuta è quella che la superficie principale dichiara.
    const principale = pulito.superfici.findIndex((s) => s.id === 'principale');
    if (principale >= 0 && pulito.sorgente !== undefined && improntaDiTesto(pulito.sorgente) !== pulito.superfici[principale].sorgente)
      rifiuta('valoreNonValido', `superfici[${principale}].sorgente`);
    return { ok: true, avvisi, pulito };
  } catch (e) {
    if (e instanceof Rifiuto) return { ok: false, codice: e.codice, percorso: e.percorso, avvisi };
    return { ok: false, codice: 'erroreInterno', percorso: '', avvisi };
  }
}

/** Il messaggio di un record senza `schema` (giudice 16/12 09:15): chiuso, mai attivato né eseguito. */
export const MESSAGGIO_CREAZIONE_VECCHIA = 'This creation comes from an older version: make it again.';

/** Il messaggio di un documento la cui superficie nomina un'altra creazione: rifiutato al salvataggio, niente scritto. */
export const MESSAGGIO_SUPERFICIE_ALTRUI = 'This surface belongs to another creation: it cannot be saved here.';

/** Un posto o una superficie che la lettura rifiuterebbe (`magazzino.mjs`, `superficiDi`): rifiutato già al salvataggio, niente scritto. */
export const MESSAGGIO_SUPERFICIE_NON_VALIDA = 'A surface or place of this creation is missing or not valid: it cannot be saved.';

/** Un record oltre `TETTI.recordByte` senza il sorgente: tetto di risorsa (disco e letture), niente scritto. */
export const MESSAGGIO_TROPPO_GRANDE = 'This creation is too large to save (over 1 MiB without its source): make it smaller.';

/**
 * Il record salvato è il manifesto v1 più due soli campi di contorno, scritti dal magazzino: `richiesta` (uguale a `origine.richiesta`,
 * la leggono politica e gestione) e `improntaDocumento` (l'indirizzo del documento). Senza `schema` = `creazioneVecchia`, chiuso.
 * @param {unknown} record
 * @returns {{ ok: true, avvisi: { codice: string, percorso: string }[], manifesto: Record<string, any>,
 *   richiesta: { sessionId: string, messageId: string } | null, improntaDocumento: string | null }
 *   | { ok: false, codice: string, percorso: string, avvisi: { codice: string, percorso: string }[] }}
 */
export function separaIlRecord(record) {
  if (!eOggetto(record)) return { ok: false, codice: 'valoreNonValido', percorso: '', avvisi: [] };
  const r = /** @type {Record<string, any>} */ (record);
  if (!Object.hasOwn(r, 'schema')) return { ok: false, codice: 'creazioneVecchia', percorso: 'schema', avvisi: [] };
  const { richiesta, improntaDocumento, ...manifesto } = r;
  const esito = validaManifesto(manifesto);
  if (!esito.ok) return esito;
  const daOrigine = esito.pulito.origine.richiesta;
  try {
    if (improntaDocumento !== undefined) T.oNull(T.impronta())(improntaDocumento, 'improntaDocumento');
    if (richiesta !== undefined) {
      const data = RICHIESTA(richiesta, 'richiesta');
      if (!daOrigine || data.sessionId !== daOrigine.sessionId || data.messageId !== daOrigine.messageId) rifiuta('valoreNonValido', 'richiesta');
    }
  } catch (e) {
    if (e instanceof Rifiuto) return { ok: false, codice: e.codice, percorso: e.percorso, avvisi: esito.avvisi };
    throw e;
  }
  return { ok: true, avvisi: esito.avvisi, manifesto: esito.pulito, richiesta: daOrigine, improntaDocumento: improntaDocumento ?? null };
}

/** `talos:catalogo/nucleo/3` → 3; `1.4` → 1 */
const maggiore = (v) => Number(String(v).match(/(\d+)(?:\.\d+)?$/u)?.[1] ?? Number.NaN);
const minore = (v) => Number(String(v).match(/\.(\d+)$/u)?.[1] ?? 0);

/**
 * La classe di un cambio fra due `protocollo` (cap. 1, dal disegno di settembre, `DESIGN.md:334-336`): **C0** compatibile (stesse maggiori,
 * minore uguale o più alta), **C1** migrabile (cambia una maggiore e per ognuna c'è la migrazione `parte:da>a`), **C2** rottura semantica.
 * @param {Record<string, unknown>} prima
 * @param {Record<string, unknown>} dopo
 * @param {{ migrazioni?: string[] }} [opzioni]
 * @returns {'C0'|'C1'|'C2'}
 */
export function classeDelCambio(prima, dopo, { migrazioni = [] } = {}) {
  let classe = 'C0';
  for (const parte of ['tep', 'a2ui', 'catalogo', 'capacita']) {
    const a = maggiore(prima?.[parte]);
    const b = maggiore(dopo?.[parte]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 'C2';
    if (a === b) {
      if (minore(dopo?.[parte]) < minore(prima?.[parte])) return 'C2';
      continue;
    }
    if (!migrazioni.includes(`${parte}:${a}>${b}`)) return 'C2';
    classe = 'C1';
  }
  return /** @type {'C0'|'C1'|'C2'} */ (classe);
}
