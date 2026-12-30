/*
 * Riga 31 (owner 11/12/2026, progetto PROGETTO-31-FINESTRA-VERA, punti 3, 4 e 9; Q1 e Q3): la FINESTRA DI LAVORO, le parti PURE che
 * servono a due porte: la carta «Finestra di lavoro» delle Impostazioni (`carta-finestra-di-lavoro.js`) e la riga della scheda Contesto
 * della chat («Compatta a 525k di 700k · ~0,16 $ a messaggio» con «Cambia»). I numeri li dice il server (`GET /api/v1/context-settings/
 * model-window`, campo `finestraDiLavoro`, scritto da `descriviFinestraDiLavoro` in `src/impostazioni-contesto.mjs`): qui si scrivono e
 * basta. Un costo che il server non sa resta senza numero (mai inventato); il piano ChatGPT dice «incluso nel piano», il motore locale
 * «gratis, più lento» (punto 4).
 * Fonti: Claude Code CHANGELOG.md:4418 (la finestra dell'auto-compattazione scelta per modello, fino a 1M); Hermes
 *   cli-config.yaml.example (la lunghezza del contesto scritta per modello); Codex `model_info.rs` (i valori sopra la finestra non si offrono).
 */
import { t, linguaCorrenteDiT } from './lingua.js';

/* Il salto dalla scheda Contesto alle Impostazioni: la scheda lo chiede, `app.js` apre Memoria e contesto, la carta apre la scelta */
export const EVENTO_APRI_FINESTRA_DI_LAVORO = 'talos:apri-finestra-di-lavoro';
export const EVENTO_SCEGLI_FINESTRA_DI_LAVORO = 'talos:scegli-finestra-di-lavoro';

/* I modelli dei motori locali (gli stessi prefissi di `carta-memoria-modello.js` e di `finestra-di-ripiego.mjs` sul server) */
export const MOTORE_LOCALE = /^(?:local|locale-ospite|lmstudio|ollama|llama\.cpp|esterno):/u;
/* Il piano ChatGPT: i messaggi li paga il piano, non la chiave (`fonti-modelli.js`, PROVIDER_DIRETTI «ChatGPT plan») */
const DEL_PIANO = /^chatgpt:/u;

const localeUI = () => (linguaCorrenteDiT() === 'en' ? 'en-US' : 'it-IT');

/** 700000 ⇒ «700k», 1000000 ⇒ «1M», 1050000 ⇒ «1,05M» (nella lingua dell'interfaccia); '' senza numero. PURA. */
export function kiloToken(n) {
  if (!Number.isSafeInteger(n) || n <= 0) return '';
  const f = (v, cifre) => new Intl.NumberFormat(localeUI(), { maximumFractionDigits: cifre }).format(v);
  return n >= 1_000_000 ? `${f(n / 1_000_000, 2)}M` : `${f(n / 1000, 1)}k`;
}

/** Dollari nella forma della lingua: «$0.16» / «0,16 $»; sotto il centesimo tre decimali («$0.004»). '' senza numero. PURA. */
export function formatoDollari(valore) {
  if (!Number.isFinite(valore) || valore < 0) return '';
  const cifre = valore > 0 && valore < 0.01 ? 3 : 2;
  const numero = new Intl.NumberFormat(localeUI(), { minimumFractionDigits: cifre, maximumFractionDigits: cifre }).format(valore);
  return linguaCorrenteDiT() === 'en' ? `$${numero}` : `${numero} $`;
}

/**
 * Il costo di UN messaggio quando la conversazione arriva alla soglia di quella scelta, come testo: memoria calda e fredda, solo fredda,
 * «incluso nel piano», «gratis, più lento», o '' quando il prezzo non si sa. PURA.
 * @param {{ costoPerMessaggio?: { freddo:number, caldo:number|null }|null }|null} voce una delle `scelte` del blocco
 * @param {{ prezzi?: 'noti'|'ignoti'|'locale', modello?: string }} blocco
 */
export function testoCostoDellaScelta(voce, { prezzi = 'ignoti', modello = '' } = {}) {
  if (MOTORE_LOCALE.test(String(modello)) || prezzi === 'locale') return t('varie.workingWindow.card.costLocal');
  if (DEL_PIANO.test(String(modello))) return t('varie.workingWindow.card.costPlan');
  const c = voce?.costoPerMessaggio;
  if (prezzi !== 'noti' || !c || !Number.isFinite(c.freddo)) return '';
  const freddo = formatoDollari(c.freddo);
  return Number.isFinite(c.caldo) ? t('varie.workingWindow.card.costWarmCold', { caldo: formatoDollari(c.caldo), freddo }) : t('varie.workingWindow.card.costCold', { freddo });
}

/**
 * Il costo di una scelta che il server non ha nell'elenco (un valore libero di Avanzate): la stessa proporzione della voce «Automatica»,
 * perché il costo è soglia × prezzo. `null` se manca un dato. PURA.
 */
export function costoInProporzione(scelte, soglia) {
  const base = Array.isArray(scelte) ? scelte.find((s) => s?.valore === 'auto') : null;
  const c = base?.costoPerMessaggio;
  if (!c || !Number.isFinite(c.freddo) || !Number.isSafeInteger(base.soglia) || base.soglia <= 0 || !Number.isSafeInteger(soglia) || soglia <= 0) return null;
  const r = soglia / base.soglia;
  const tondo = (v) => Math.round(v * r * 1e6) / 1e6;
  return { freddo: tondo(c.freddo), caldo: Number.isFinite(c.caldo) ? tondo(c.caldo) : null, valuta: c.valuta ?? 'USD' };
}

/** «Automatica · tutta la finestra (1M)», o «Automatica · 400k su 1M» dove il server la riduce (0.2.10, `finestraAutomaticaPer`). PURA. */
function nomeAutomatica(token, finestra) {
  if (!kiloToken(token)) return t('varie.workingWindow.card.auto');
  return Number.isSafeInteger(finestra) && token < finestra
    ? t('varie.workingWindow.card.autoPart', { n: kiloToken(token), finestra: kiloToken(finestra) })
    : t('varie.workingWindow.card.autoWith', { n: kiloToken(token) });
}

/**
 * Le voci del menu della carta, nell'ordine del server (Automatica, poi 200k/400k/600k/900k sotto la finestra vera, poi la finestra vera
 * se sta sotto 900k): `[{ valore, testo }]`. Una scelta libera salvata da Avanzate che non è nell'elenco si aggiunge in coda. PURA.
 */
export function vociDelMenu(blocco, modello = '') {
  if (!blocco || !Array.isArray(blocco.scelte)) return [];
  const contesto = { prezzi: blocco.prezzi, modello };
  const testo = (voce, costo) => {
    const nome = voce.valore === 'auto'
      ? nomeAutomatica(voce.token, blocco.finestra)
      : kiloToken(voce.token ?? voce.valore);
    return costo ? `${nome} · ${costo}` : nome;
  };
  const voci = blocco.scelte.filter((s) => s && (s.valore === 'auto' || Number.isSafeInteger(s.valore)))
    .map((s) => ({ valore: String(s.valore), testo: testo(s, testoCostoDellaScelta(s, contesto)) }));
  if (Number.isSafeInteger(blocco.scelta) && !voci.some((v) => v.valore === String(blocco.scelta))) {
    const libera = { valore: blocco.scelta, token: blocco.token ?? blocco.scelta, costoPerMessaggio: costoInProporzione(blocco.scelte, blocco.soglia) };
    voci.push({ valore: String(blocco.scelta), testo: testo(libera, testoCostoDellaScelta(libera, contesto)) });
  }
  return voci;
}

/**
 * Il valore libero di Avanzate: «350k», «350000», «350.000», «350,000» ⇒ `{ ok:true, valore }`; fuori dai passi o dai limiti ⇒
 * `{ ok:false }`. Valgono i passi di 50k da `minima` a `massima`, e la finestra vera esatta quando sta sotto 900k (come il server,
 * `sceltaDiLavoroAmmessa`). PURA.
 */
export function leggiFinestraLibera(testo, { minima = 100_000, massima = null, passo = 50_000, vera = null } = {}) {
  const grezzo = String(testo ?? '').trim().toLowerCase().replace(/\s+/gu, '');
  if (!grezzo || !Number.isSafeInteger(massima) || massima <= 0) return { ok: false };
  let valore = Number.NaN;
  const conK = /^(\d{1,4}(?:[.,]\d{1,3})?)k$/u.exec(grezzo);
  const conM = /^(\d(?:[.,]\d{1,2})?)m$/u.exec(grezzo);
  if (conK) valore = Math.round(Number(conK[1].replace(',', '.')) * 1000);
  else if (conM) valore = Math.round(Number(conM[1].replace(',', '.')) * 1_000_000);
  else if (/^\d{1,3}(?:[.,]\d{3})+$/u.test(grezzo)) valore = Number(grezzo.replace(/[.,]/gu, ''));
  else if (/^\d{1,9}$/u.test(grezzo)) valore = Number(grezzo);
  if (!Number.isSafeInteger(valore) || valore <= 0) return { ok: false };
  if (Number.isSafeInteger(vera) && valore === vera && vera < 900_000) return { ok: true, valore };
  return valore >= minima && valore <= massima && valore % passo === 0 ? { ok: true, valore } : { ok: false };
}

/**
 * La riga della scheda Contesto: «Compatta a 525k di 700k · ~0,16 $ a messaggio». La soglia e la finestra sono quelle del limite che
 * AGISCE (`limiteCheAgisce`); il costo è quello della scelta attiva del blocco del server, solo se il blocco parla dello STESSO modello.
 * `null` quando manca il limite. PURA.
 */
export function rigaFinestraDiLavoro({ limite = null, blocco = null, modello = '' } = {}) {
  if (!limite || !Number.isSafeInteger(limite.soglia) || limite.soglia <= 0) return null;
  const finestra = Number.isSafeInteger(limite.lavoro) && limite.lavoro > 0 ? limite.lavoro : limite.finestra;
  const base = Number.isSafeInteger(finestra) && finestra > 0
    ? t('varie.workingWindow.line.compactsAtOf', { soglia: kiloToken(limite.soglia), finestra: kiloToken(finestra) })
    : t('varie.workingWindow.line.compactsAt', { soglia: kiloToken(limite.soglia) });
  let costo = '';
  if (blocco && Array.isArray(blocco.scelte)) {
    const attiva = blocco.scelte.find((s) => s?.valore === blocco.scelta)
      ?? { valore: blocco.scelta, costoPerMessaggio: costoInProporzione(blocco.scelte, blocco.soglia) };
    costo = testoCostoDellaScelta(attiva, { prezzi: blocco.prezzi, modello });
  } else if (MOTORE_LOCALE.test(String(modello)) || DEL_PIANO.test(String(modello))) {
    costo = testoCostoDellaScelta(null, { modello });
  }
  return { testo: costo ? `${base} · ${costo}` : base, modello: typeof modello === 'string' ? modello : '' };
}

/** «Cambia» dalla scheda Contesto: chiede le Impostazioni con la carta aperta su quel modello (chi le apre è `app.js`). */
export function apriFinestraDiLavoroDalContesto(doc = globalThis.document, modello = '') {
  const Evento = doc?.defaultView?.CustomEvent ?? globalThis.CustomEvent;
  doc?.dispatchEvent?.(new Evento(EVENTO_APRI_FINESTRA_DI_LAVORO, { detail: { modello } }));
}
