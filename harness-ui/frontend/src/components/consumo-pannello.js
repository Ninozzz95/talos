/*
 * «TALOS misura il proprio consumo» (029, fase 1b, owner 16/12/2026): la riga nel piede della chat e il pannello a destra.
 * Bozzetti approvati, alla lettera: `giudice/bozzetti/consumo-sessione/consumo-B-riquadro-piede.html` (la riga) e
 * `consumo-A-pannello-destra.html` (il pannello).
 *
 * Lo schermo legge SOLO dalla rotta `GET /api/v1/sessions/:id/consumo` (il rapporto di `src/rapporto-consumo.mjs`) e mostra
 * la causa di ogni rottura così come arriva, comprese «sconosciuta», «servizio», «compattazione» e «persa-dal-fornitore»: un
 * codice che non conosce lo dice grezzo. La pagina «Consumo» della Bacheca (bozzetto C, `consumo-pagina.js`) usa gli stessi pezzi.
 * Niente chiamate continue: la lettura parte quando cambia la sessione, allo StateDelta `/usage` e a fine turno, con una
 * piccola attesa che raccoglie gli eventi vicini in una lettura sola.
 *
 * CSP: niente `innerHTML` e niente `style` nel markup; si costruisce col DOM e le misure passano dal CSSOM.
 */
import { t, tn, linguaCorrenteDiT } from './lingua.js';
import { titoloDiscendenti } from './consumo-sessione.js';

const SVG = 'http://www.w3.org/2000/svg';
const tc = (k, p) => t(`consumo.${k}`, p);
const haTesto = (k) => t(`consumo.${k}`) !== `consumo.${k}`;

/* ── Numeri ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

function localeNumeri() { return String(linguaCorrenteDiT() || 'it').startsWith('it') ? 'it-IT' : 'en-US'; }
function numero(n, cifre = 0) {
  return new Intl.NumberFormat(localeNumeri(), { minimumFractionDigits: cifre, maximumFractionDigits: cifre }).format(n);
}
/** «2,59 milioni» / «412 mila» / «840» (bozzetto A, `fmt`). */
export function fmtToken(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 1e6) return t('consumo.num.milioni', { n: numero(v / 1e6, 2) });
  if (v >= 1e3) return t('consumo.num.mila', { n: numero(Math.round(v / 1e3)) });
  return numero(v);
}
/** «2,59 M» / «412 mila» (bozzetto B, `fmtCorto`). */
export function fmtCorto(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 1e6) return t('consumo.num.corto.milioni', { n: numero(v / 1e6, 2) });
  if (v >= 1e3) return t('consumo.num.corto.mila', { n: numero(Math.round(v / 1e3)) });
  return numero(v);
}
const puntini = (n) => numero(Math.max(0, Number(n) || 0));
export function ora(ms) {
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function durata(prima, ultima) {
  if (!Number.isFinite(prima) || !Number.isFinite(ultima) || ultima - prima < 60_000) return t('consumo.durata.subito');
  const minuti = Math.round((ultima - prima) / 60_000);
  if (minuti < 60) return t('consumo.durata.minuti', { m: minuti });
  return t('consumo.durata.ore', { h: Math.floor(minuti / 60), m: minuti % 60 });
}
/**
 * Il costo dichiarato, l'unico formato di Consumo (pannello, pagina, numeri esatti). Da 0,01 in su due decimali; sotto, due cifre
 * significative («0,0026»), perché un modello economico costa frazioni di centesimo e «0,00» mentiva; sotto 0,0001 «meno di 0,0001».
 * Lo zero vero resta zero; assente (null) resta assente.
 */
export function fmtCosto(valore) {
  if (valore == null || valore === '' || !Number.isFinite(Number(valore))) return null;
  const v = Number(valore);
  const usd = (n, o) => new Intl.NumberFormat(localeNumeri(), { style: 'currency', currency: 'USD', ...o }).format(n);
  if (v === 0 || Math.abs(v) >= 0.01) return usd(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (Math.abs(v) >= 0.0001) return usd(v, { maximumSignificantDigits: 2 });
  return t('consumo.costo.sotto', { costo: usd(0.0001, { maximumSignificantDigits: 1 }) });
}
const percento = (q) => (Number.isFinite(q) ? Math.round(q * 100) : null);

/* ── Dal rapporto alla vista ─────────────────────────────────────────────────────────────────────────────────────── */

/* Le chiavi i18n non hanno trattini: «persa-dal-fornitore» → «persaDalFornitore». */
const voceDi = (codice) => String(codice ?? '').replace(/-([a-z0-9])/gu, (_, c) => c.toUpperCase());
/** Il titolo della causa così come arriva: la voce i18n se c'è, altrimenti il codice grezzo. */
function titoloCausa(codice) { const k = voceDi(codice); return haTesto(`causa.${k}.titolo`) ? t(`consumo.causa.${k}.titolo`) : String(codice ?? '?'); }
function dettCausa(codice) { const k = voceDi(codice); return haTesto(`causa.${k}.dett`) ? t(`consumo.causa.${k}.dett`) : t('consumo.causa.altra.dett'); }
/* Cura 029 (vivo 16/12): dietro «strumenti» si dice QUALE strumento, coi nomi che vede il modello; pochi, poi «e altri N»; mai le impronte. */
const NOMI_MOSTRATI = 3;
const nomiValidi = (v) => [...new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [])];
function elencoNomi(nomi) {
  if (nomi.length > NOMI_MOSTRATI) return t('consumo.attrezzi.eAltri', { nomi: nomi.slice(0, NOMI_MOSTRATI).join(', '), n: nomi.length - NOMI_MOSTRATI });
  return nomi.length < 2 ? nomi.join('') : t('consumo.attrezzi.e', { primi: nomi.slice(0, -1).join(', '), ultimo: nomi.at(-1) });
}
function dettStrumenti(ac) {
  if (!ac || typeof ac !== 'object') return null;
  const pezzi = [];
  if (typeof ac.cambiato?.nome === 'string' && ac.cambiato.nome) pezzi.push(t('consumo.attrezzi.cambiato', { nome: ac.cambiato.nome }));
  const aggiunti = nomiValidi(ac.aggiunti); const tolti = nomiValidi(ac.tolti);
  if (aggiunti.length) pezzi.push(t('consumo.attrezzi.aggiunti', { nomi: elencoNomi(aggiunti) }));
  if (tolti.length) pezzi.push(t('consumo.attrezzi.tolti', { nomi: elencoNomi(tolti) }));
  return pezzi.length ? t('consumo.causa.strumenti.dettNomi', { cosa: pezzi.join('; ') }) : null;
}

const REGOLE = new Set(['istruzioni', 'sistema', 'memoria', 'strumenti', 'abilita']);
const CAUSE_MISTE = new Set([...REGOLE, 'modello', 'fornitore']);
function testiConsiglio(c) {
  const volte = tn('consumo.volteOne', 'consumo.volteMany', Number(c.numero) || 0);
  const p = percento(c.guadagno?.quota) ?? 0;
  switch (c.codice) {
    case 'rotture-ripetute': {
      // giro 4 (verifica T1): modello o fornitore in un gruppo di più cause: il numero è del gruppo, quindi il testo nomina tutte le cause
      const cause = Array.isArray(c.cause) ? c.cause.filter((x) => CAUSE_MISTE.has(x)) : [];
      if (cause.length > 1 && cause.length === c.cause.length && (cause.includes('modello') || cause.includes('fornitore'))) {
        const nomi = cause.map((x) => t(`consumo.consiglio.misto.${x}`));
        const elenco = nomi.length < 2 ? nomi.join('') : `${nomi.slice(0, -1).join(', ')} ${t('consumo.consiglio.misto.e')} ${nomi.at(-1)}`;
        return { cosa: t('consumo.consiglio.misto.cosa'), perche: t('consumo.consiglio.misto.perche', { volte, cause: elenco }) };
      }
      const chiave = REGOLE.has(c.causa) ? 'regole' : voceDi(c.causa);
      if (['modello', 'fornitore', 'scadenza', 'regole', 'sconosciuta', 'servizio', 'compattazione', 'persaDalFornitore'].includes(chiave)) {
        return { cosa: t(`consumo.consiglio.${chiave}.cosa`), perche: t(`consumo.consiglio.${chiave}.perche`, { volte }) };
      }
      return { cosa: t('consumo.consiglio.altro.cosa'), perche: String(c.testo ?? '') };
    }
    case 'contesto-alto': return { cosa: t('consumo.consiglio.contesto.cosa'), perche: t('consumo.consiglio.contesto.perche', { p: c.percento ?? p }) };
    case 'ripetizioni': return { cosa: t('consumo.consiglio.ripetizioni.cosa'), perche: t('consumo.consiglio.ripetizioni.perche', { n: c.numero ?? 0 }) };
    case 'risultati-enormi': return { cosa: t('consumo.consiglio.enormi.cosa'), perche: t('consumo.consiglio.enormi.perche', { n: c.numero ?? 0 }) };
    case 'sotto-agenti': return { cosa: t('consumo.consiglio.agenti.cosa'), perche: t('consumo.consiglio.agenti.perche', { p: c.percento ?? p }) };
    case 'cache-bassa': return { cosa: t('consumo.consiglio.cache.cosa'), perche: t('consumo.consiglio.cache.perche', { p: c.percento ?? p }) };
    default: return { cosa: t('consumo.consiglio.altro.cosa'), perche: String(c.testo ?? '') };
  }
}
/* cura dell'unione 029: per le rotture della memoria mai «token in meno» (si rileggerebbero dalla memoria, scende solo la spesa);
   stesso testo della CLI (`testoDellaSpesa` del motore). */
function testoGuadagno(g, codice, causa) {
  // giro 2: la compattazione è voluta e non è evitabile: nessuna riga di guadagno, mai «−N% della spesa»
  if (codice === 'rotture-ripetute' && causa === 'compattazione') return null;
  const token = codice !== 'rotture-ripetute' && Number.isFinite(g?.token) && g.token > 0 ? fmtToken(g.token) : null;
  const quota = percento(g?.quota);
  if (token && quota) return t('consumo.consigli.guadagnoToken', { token, quota });
  if (token) return t('consumo.consigli.guadagnoSoloToken', { token });
  if (quota) return t('consumo.consigli.guadagnoQuota', { quota });
  return t('consumo.consigli.guadagnoIgnoto');
}
const somma = (x) => (Number(x?.nonInCache) || 0) + (Number(x?.cacheLetta) || 0) + (Number(x?.cacheScritta) || 0) + (Number(x?.usciti) || 0);
const riuso = (x) => { const ing = (Number(x?.nonInCache) || 0) + (Number(x?.cacheLetta) || 0) + (Number(x?.cacheScritta) || 0); return ing ? Math.round((Number(x.cacheLetta) || 0) / ing * 100) : 0; };

/**
 * La vista di una sessione, pronta per lo schermo: tutti i testi già nella lingua corrente.
 * `rapporto` è la risposta della rotta; `nomeModello` rende umano l'id del modello; `nomeAgente` quello del sotto-agente.
 */
export function vistaConsumo(rapporto, { nomeModello = (x) => x, nomeAgente = (id) => String(id).slice(0, 8) } = {}) {
  if (!rapporto || typeof rapporto !== 'object') return null;
  const tot = rapporto.totali ?? {};
  const tutti = rapporto.complessivo; // riga 89: coi sotto-agenti a ogni profondità; un server di prima non lo manda
  const totale = tutti && typeof tutti === 'object' ? (Number(tutti.prompt) || 0) + (Number(tutti.completion) || 0) : somma(tot);
  const chiamate = Number(rapporto.chiamate ?? rapporto.riassunto?.chiamate) || 0;
  const tasso = percento(rapporto.tassoCache ?? rapporto.tassoCacheLocale); // cura 0.2.9: senza cloud, la memoria riusata dei motori locali
  const contesto = Number.isFinite(rapporto.contesto?.ultimo) ? rapporto.contesto.ultimo : null; // l'ultima richiesta, mai la somma
  const nome = (m) => (m ? nomeModello(m) || m : '?');

  const rotture = [...(rapporto.rotture ?? [])].sort((a, b) => (Number.isFinite(a.alle) ? a.alle : Infinity) - (Number.isFinite(b.alle) ? b.alle : Infinity));
  const perdite = rotture.map((r) => {
    const cause = Array.isArray(r.causa) ? r.causa : [r.causa];
    const prima = titoloCausa(cause[0]);
    return {
      alle: Number.isFinite(r.alle) ? r.alle : null,
      causa: cause.length > 1 ? t('consumo.perdite.altre', { causa: prima }) : prima,
      codice: cause[0],
      ora: ora(r.alle) ?? t('consumo.perdite.oraIgnota'),
      dett: ((cause[0] === 'strumenti' || cause[0] === 'strumenti-caricati') && dettStrumenti(r.attrezziCambiati)) || dettCausa(cause[0]),
      costo: `+${fmtToken(r.tokenPersi)}`,
    };
  });

  const consigli = (rapporto.consigli ?? []).map((c) => ({ codice: c.codice, ...testiConsiglio(c), gain: testoGuadagno(c.guadagno, c.codice, c.causa) }));

  const care = (rapporto.piuCare ?? []).slice(0, 5).map((c) => ({
    t: c.origine && c.origine !== 'sessione' ? t('consumo.care.agente', { agente: nomeAgente(c.origine), modello: nome(c.model) }) : t('consumo.care.sessione', { modello: nome(c.model) }),
    n: somma(c), ora: ora(c.alle) ?? t('consumo.perdite.oraIgnota'), r: riuso(c),
  }));

  const agenti = (rapporto.sottoAgenti?.elenco ?? []).map((g) => ({ t: nomeAgente(g.id), n: somma(g), richieste: Number(g.chiamate) || 0, r: riuso(g) }));

  const intervallo = Number(rapporto.serie?.intervalloMs) || 300_000;
  const punti = [...(rapporto.serie?.punti ?? [])].filter((p) => Number.isFinite(p.inizio)).sort((a, b) => a.inizio - b.inizio);
  const barre = [];
  let inizio = null;
  if (punti.length) {
    inizio = punti[0].inizio;
    const ultimo = Math.min(punti.at(-1).inizio, inizio + intervallo * 287);
    const perInizio = new Map(punti.map((p) => [p.inizio, p]));
    for (let s = inizio; s <= ultimo; s += intervallo) {
      const p = perInizio.get(s);
      barre.push({
        inizio: s,
        b: p ? [(Number(p.cacheLetta) || 0) / 1e3, ((Number(p.nonInCache) || 0) + (Number(p.cacheScritta) || 0)) / 1e3, (Number(p.usciti) || 0) / 1e3] : [0, 0, 0],
      });
    }
  }
  const segni = perdite.map((p, k) => ({ k, ora: p.ora, causa: p.causa, i: p.alle == null || inizio == null ? -1 : Math.floor((p.alle - inizio) / intervallo) }))
    .filter((s) => s.i >= 0 && s.i < barre.length);

  const modelli = rapporto.modelli ?? [];
  let testoModelli = t('consumo.esatti.nessunModello');
  if (modelli.length === 1) testoModelli = t('consumo.esatti.unModello', { modello: nome(modelli[0].model) });
  else if (modelli.length > 1) {
    testoModelli = [t('consumo.esatti.finoAlle', { modello: nome(modelli[0].model), ora: ora(modelli[1].primaAlle) ?? '?' }),
      ...modelli.slice(1).map((m) => t('consumo.esatti.poi', { modello: nome(m.model) }))].join(', ');
  }

  const prima = rapporto.riassunto?.primaAlle;
  const ultima = rapporto.riassunto?.ultimaAlle;
  /* Cura 0.2.10: le richieste senza i token del fornitore (fermate, flussi interrotti) si dicono; mai uno 0 o un costo al loro posto. */
  const scartati = Number(rapporto.eventiScartati) || 0;
  const fermati = Number(rapporto.fermati) || 0;
  const senzaMisura = !scartati ? '' : [tn('consumo.dopo.senzaMisuraOne', 'consumo.dopo.senzaMisuraMany', scartati),
    ...(fermati ? [tn('consumo.dopo.fermateOne', 'consumo.dopo.fermateMany', fermati)] : [])].join(' · ');
  const nienteNumeri = !chiamate && scartati > 0;
  const costoDichiarato = nienteNumeri ? null : fmtCosto(rapporto.costoDichiarato ?? rapporto.riassunto?.costoDichiarato);
  return {
    chiamate, totale, tasso, contesto, senzaMisura, nienteNumeri, titoloAgenti: titoloDiscendenti(rapporto.discendenti),
    tono: consigli.length ? 'att' : 'ok',
    frase: consigli.length ? tn('consumo.riga.consigliOne', 'consumo.riga.consigliMany', consigli.length) : t('consumo.riga.tuttoBene'),
    richieste: nienteNumeri ? '' : [tn('consumo.dopo.richiesteOne', 'consumo.dopo.richiesteMany', chiamate, { durata: durata(prima, ultima) }), senzaMisura].filter(Boolean).join(' · '),
    costo: costoDichiarato,
    consigli, perdite, care, agenti, barre, segni,
    esatti: [
      ['esatti.nuovo', 'esatti.nuovoSpiega', Number(tot.nonInCache) || 0],
      ['esatti.riusata', 'esatti.riusataSpiega', Number(tot.cacheLetta) || 0],
      ['esatti.salvata', 'esatti.salvataSpiega', Number(tot.cacheScritta) || 0],
      ['esatti.scritto', 'esatti.scrittoSpiega', Number(tot.usciti) || 0],
    ],
    modelli: testoModelli,
    sottoAgenti: { somma: agenti.reduce((a, g) => a + g.n, 0) },
  };
}

/* ── Disegno ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

export function el(doc, tag, classe, testo) {
  const n = doc.createElement(tag);
  if (classe) n.setAttribute('class', classe);
  if (testo != null) n.textContent = String(testo);
  return n;
}
/* Un contenitore con le sole classi: non porta mai testo (il testo passa da el con t()). */
export function box(doc, tag, classe) {
  const n = doc.createElement(tag);
  if (classe) n.setAttribute('class', classe);
  return n;
}
function sv(doc, tag, attr = {}) {
  const n = doc.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attr)) n.setAttribute(k, String(v));
  return n;
}
export function icona(doc, id, extra = '') {
  const s = sv(doc, 'svg', { class: `i${extra ? ` ${extra}` : ''}`, 'aria-hidden': 'true' });
  s.append(sv(doc, 'use', { href: `#${id}` }));
  return s;
}
const sep = (doc) => el(doc, 'span', 'sep', '·');
function proprieta(n, nome, valore) { n.style?.setProperty?.(nome, valore); }

/** «Le 5 richieste più care»: il titolo dice quante sono nell'elenco, non sembra un totale. */
export const titoloCare = (v) => (v.care.length ? tn('consumo.sez.careOne', 'consumo.sez.careMany', v.care.length) : t('consumo.sez.care'));

/**
 * Il riassunto di una riga: token · anello + «N% memoria riusata» · frase (bozzetto B, `riassuntoHTML`). Con `aCapo` (pannello e
 * pagina, dove va a capo) ogni «·» sta in un pezzo col suo seguito: a capo scende col pezzo e il CSS lo nasconde in testa alla riga.
 */
export function riassunto(doc, v, { aCapo = false } = {}) {
  const r = box(doc, 'span', 'riassunto');
  if (v.nienteNumeri) { r.append(el(doc, 'span', 'tok', v.senzaMisura)); return r; }
  const tok = box(doc, 'span', 'tok');
  // cura 0.2.9: «contesto» = l'ultima richiesta; la somma di tutte le richieste dice «in tutto», in un pezzo che il piede stretto nasconde
  const tot = box(doc, 'span', 'tot');
  if (v.titoloAgenti) tot.setAttribute('title', v.titoloAgenti);
  tot.append(el(doc, 'b', 'mono', fmtCorto(v.totale)), ' ', el(doc, 'span', 'muted', t('consumo.riga.inTutto')));
  if (v.contesto == null) tok.append(tot);
  else { tot.prepend(sep(doc)); tok.append(el(doc, 'b', 'mono', fmtCorto(v.contesto)), ' ', el(doc, 'span', 'muted', t('consumo.riga.contesto')), tot); }
  const anello = box(doc, 'span', 'anello');
  anello.setAttribute('aria-hidden', 'true');
  proprieta(anello, '--p', String(v.tasso ?? 0));
  const riu = box(doc, 'span', 'riu');
  riu.append(el(doc, 'b', 'mono', v.tasso == null ? t('consumo.riga.nessunDato') : `${v.tasso}%`), ' ', el(doc, 'span', 'muted', t('consumo.riga.riusata')));
  const frase = box(doc, 'span', `frase ${v.tono}`);
  const pallino = box(doc, 'span', v.tono === 'att' ? 'pallino att' : 'pallino');
  pallino.setAttribute('aria-hidden', 'true');
  frase.append(pallino, el(doc, 'span', 'frase-testo', aCapo ? v.frase : fraseRiga(v))); // il testo in un elemento: nel piede stretto cede e resta il pallino
  if (!aCapo) { r.append(tok, sep(doc), anello, riu, sep(doc), frase); return r; }
  const pezzo = (...figli) => { const p = box(doc, 'span', 'pezzo'); p.append(sep(doc), ...figli); return p; };
  r.append(tok, pezzo(anello, riu), pezzo(frase));
  return r;
}

/* Nel piede la frase porta in coda le richieste senza misura; nel pannello e nella pagina stanno accanto a `richieste`. */
const fraseRiga = (v) => (v.senzaMisura ? `${v.frase} · ${v.senzaMisura}` : v.frase);

/** La riga nel piede: nascosta finché la sessione non ha almeno una richiesta, misurata o no. */
export function disegnaRiga(bottone, vista) {
  if (!bottone) return;
  const doc = bottone.ownerDocument;
  if (!vista || (!vista.chiamate && !vista.senzaMisura)) { bottone.hidden = true; bottone.replaceChildren(); return; }
  bottone.hidden = false;
  bottone.replaceChildren(riassunto(doc, vista));
  bottone.setAttribute('title', t('consumo.riga.titolo'));
  if (vista.nienteNumeri) { bottone.setAttribute('aria-label', t('consumo.riga.ariaSenzaMisura', { frase: vista.senzaMisura })); return; }
  bottone.setAttribute('aria-label', t(vista.contesto == null ? 'consumo.riga.ariaTotale' : 'consumo.riga.aria', { contesto: fmtToken(vista.contesto), token: fmtToken(vista.totale), riusata: vista.tasso == null ? t('consumo.riga.nessunDato') : `${vista.tasso}%`, frase: fraseRiga(vista) }));
}

function tuttoBene(doc, testo) {
  const d = box(doc, 'div', 'tutto-bene');
  d.append(icona(doc, 'i-check'), ` ${testo}`);
  return d;
}
/** Il grafico «Nel tempo»: 360 × 150 nel pannello (bozzetto A), 720 × 190 nella pagina (bozzetto C). */
export function grafico(doc, v, { w = 360, h = 150 } = {}) {
  const riquadro = box(doc, 'div', 'grafico');
  if (!v.barre.length) { riquadro.append(el(doc, 'p', 'spiega', t('consumo.grafico.vuoto'))); return riquadro; }
  const W = w, H = h, B = 20, T = 14;
  const max = Math.max(1, ...v.barre.map((x) => x.b[0] + x.b[1] + x.b[2]));
  const tetto = Math.ceil(max / 50) * 50;
  const etichetta = (q) => (q ? t('consumo.grafico.mila', { n: numero(q) }) : '0');
  // cura 029 (vivo 16/12): a 40 fisso «150 mila» usciva a sinistra («Ↄ mila»); il margine segue l etichetta più lunga
  // (mono a 10 px: 0,6 em = 6 px a carattere, 6,2 per i caratteri larghi, più 10 px fra testo e asse)
  const L = Math.max(40, Math.ceil(Math.max(...[0, tetto / 2, tetto].map((q) => etichetta(q).length)) * 6.2) + 10);
  const n = v.barre.length, passo = (W - L - 6) / n, lb = Math.min(26, passo * 0.62);
  const y = (q) => T + (H - T - B) * (1 - q / tetto);
  const s = sv(doc, 'svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t('consumo.grafico.aria') });
  for (const q of [0, tetto / 2, tetto]) {
    s.append(sv(doc, 'line', { class: 'linea-base', x1: L, x2: W, y1: y(q), y2: y(q), 'stroke-opacity': q ? 0.35 : 1 }));
    const tx = sv(doc, 'text', { class: 'asse', x: L - 6, y: y(q) + 3, 'text-anchor': 'end' });
    tx.textContent = etichetta(q);
    s.append(tx);
  }
  const k1 = (q) => numero(Math.round(q));
  v.barre.forEach(({ inizio, b }, i) => {
    const x = L + i * passo + (passo - lb) / 2;
    const g = sv(doc, 'g', { class: 'bar' });
    const tit = sv(doc, 'title');
    tit.textContent = t('consumo.grafico.barra', { ora: ora(inizio), tot: k1(b[0] + b[1] + b[2]), riu: k1(b[0]), nuo: k1(b[1]), scr: k1(b[2]) });
    g.append(tit);
    let base = 0;
    [['b-riu', b[0]], ['b-nuo', b[1]], ['b-scr', b[2]]].forEach(([c, q]) => {
      g.append(sv(doc, 'rect', { class: c, x, y: y(base + q), width: lb, height: Math.max(0, y(base) - y(base + q)), rx: 2 }));
      base += q;
    });
    s.append(g);
    if (i % 3 === 0) {
      const tx = sv(doc, 'text', { class: 'asse', x: x + lb / 2, y: H - 5, 'text-anchor': 'middle' });
      tx.textContent = ora(inizio);
      s.append(tx);
    }
  });
  for (const p of v.segni) {
    const x = L + p.i * passo + passo / 2;
    const g = sv(doc, 'g', { class: 'perdita' });
    const tit = sv(doc, 'title');
    tit.textContent = `${p.ora} · ${p.causa}`;
    const num = sv(doc, 'text', { x, y: T + 1 });
    num.textContent = String(p.k + 1);
    g.append(tit, sv(doc, 'line', { x1: x, x2: x, y1: T, y2: H - B }), sv(doc, 'circle', { cx: x, cy: T - 2, r: 7 }), num);
    s.append(g);
  }
  const leg = box(doc, 'div', 'legenda');
  for (const [classe, chiave] of [['riusata', 'legenda.riusata'], ['nuova', 'legenda.nuova'], ['scritta', 'legenda.scritta'], ['persa', 'legenda.persa']]) {
    const sp = el(doc, 'span');
    sp.append(box(doc, 'i', `segno-${classe}`), tc(chiave));
    leg.append(sp);
  }
  riquadro.append(s, leg);
  return riquadro;
}
function barretta(doc, quota) {
  const b = box(doc, 'span', 'barretta');
  const i = el(doc, 'i');
  if (i.style) i.style.width = `${Math.max(0, Math.min(100, Math.round(quota * 100)))}%`;
  b.append(i);
  return b;
}
export function elencoCare(doc, v) {
  if (!v.care.length) return el(doc, 'p', 'spiega', t('consumo.care.nessuna'));
  const top = Math.max(1, v.care[0].n);
  const ul = box(doc, 'ul', 'elenco');
  for (const c of v.care) {
    const li = el(doc, 'li');
    const tit = el(doc, 'span', 'tit', c.t);
    tit.setAttribute('title', c.t);
    const sotto = el(doc, 'span', 'sotto', t('consumo.care.sotto', { ora: c.ora, r: c.r }));
    if (c.r < 20) sotto.append(' ', el(doc, 'span', 'pill warn', t('consumo.care.rileggere')));
    li.append(tit, el(doc, 'span', 'num', fmtToken(c.n)), sotto, barretta(doc, c.n / top));
    ul.append(li);
  }
  return ul;
}
export function elencoAgenti(doc, v) {
  if (!v.agenti.length) return [el(doc, 'p', 'spiega', t('consumo.agenti.nessuno'))];
  const quota = v.totale ? Math.round(v.sottoAgenti.somma / v.totale * 100) : 0;
  const spiega = el(doc, 'p', 'spiega', t('consumo.agenti.insieme', { somma: fmtToken(v.sottoAgenti.somma), totale: fmtToken(v.totale), quota }));
  const ul = box(doc, 'ul', 'elenco');
  for (const g of v.agenti) {
    const li = el(doc, 'li');
    const tit = box(doc, 'span', 'tit');
    tit.append(icona(doc, 'i-robot'), ` ${g.t}`);
    li.append(tit, el(doc, 'span', 'num', fmtToken(g.n)), el(doc, 'span', 'sotto', tn('consumo.agenti.sottoOne', 'consumo.agenti.sottoMany', g.richieste, { r: g.r })),
      barretta(doc, v.totale ? g.n / v.totale : 0));
    ul.append(li);
  }
  return [spiega, ul];
}
export function elencoPerdite(doc, v) {
  if (!v.perdite.length) return [tuttoBene(doc, t('consumo.perdite.nessuna'))];
  return v.perdite.map((p, k) => {
    const d = box(doc, 'div', 'persa');
    const testo = el(doc, 'span');
    testo.append(el(doc, 'span', 'causa', p.causa), doc.createElement('br'), el(doc, 'span', 'quando', `${p.ora} · ${p.dett}`));
    d.append(el(doc, 'span', 'n', k + 1), testo, el(doc, 'span', 'costo', p.costo));
    return d;
  });
}
export function elencoConsigli(doc, v) {
  if (!v.consigli.length) return [tuttoBene(doc, t('consumo.consigli.nessuno'))];
  return v.consigli.map((c) => {
    const d = box(doc, 'div', 'consiglio');
    const btn = box(doc, 'button', 'btn-applica');
    btn.setAttribute('type', 'button');
    btn.disabled = true;
    btn.setAttribute('disabled', '');
    btn.setAttribute('aria-disabled', 'true');
    btn.setAttribute('title', t('consumo.consigli.applicaTitolo'));
    btn.setAttribute('aria-label', t('consumo.consigli.applicaAria'));
    btn.append(t('consumo.consigli.applica'), el(doc, 'small', null, t('consumo.consigli.presto')));
    d.append(el(doc, 'span', 'cosa', c.cosa), btn, el(doc, 'span', 'perche', c.perche));
    if (c.gain) { const gain = box(doc, 'span', 'guadagno'); gain.append(icona(doc, 'i-down'), ` ${c.gain}`); d.append(gain); }
    return d;
  });
}
export function numeriEsatti(doc, v, aperta) {
  const det = box(doc, 'details', 'avanzato');
  det.setAttribute('data-sez', 'esatti');
  if (aperta) { det.open = true; det.setAttribute('open', ''); }
  det.append(el(doc, 'summary', null, t('consumo.esatti.titolo')));
  const tab = box(doc, 'table', 'tabella');
  const riga = (sinistra, destra) => {
    const tr = el(doc, 'tr');
    const a = el(doc, 'td'); a.append(...sinistra);
    const b = el(doc, 'td'); b.append(...destra);
    tr.append(a, b);
    tab.append(tr);
  };
  for (const [nome, spiega, valore] of v.esatti) riga([tc(nome), ' ', el(doc, 'span', 'muted', `· ${tc(spiega)}`)], [puntini(valore)]);
  riga([el(doc, 'b', null, t('consumo.esatti.totale')), ' ', el(doc, 'span', 'muted', `· ${v.richieste}`)], [el(doc, 'b', null, puntini(v.totale))]);
  riga([t('consumo.esatti.modelli'), ' ', el(doc, 'span', 'muted', `· ${v.modelli}`)], []);
  if (v.costo) riga([t('consumo.esatti.costo')], [v.costo]);
  det.append(tab);
  return det;
}
function sezione(doc, id, titolo, conta, figli, aperta) {
  const det = box(doc, 'details', 'sez');
  det.setAttribute('data-sez', id);
  if (aperta) { det.open = true; det.setAttribute('open', ''); }
  const sum = el(doc, 'summary');
  sum.setAttribute('aria-label', t('consumo.sez.apri', { nome: titolo }));
  const h3 = el(doc, 'h3', null, titolo);
  if (conta !== '') h3.append(' ', el(doc, 'span', 'conta', conta));
  sum.append(h3, icona(doc, 'i-chev', 'freccia'));
  det.append(sum, ...figli);
  return det;
}

const APERTE_ALL_INIZIO = { consigli: true, tempo: true, perdite: true, care: false, agenti: false, esatti: false };

/**
 * Il pannello a destra (bozzetto A). `stato`: `{ caricamento, errore }`. Le sezioni aperte o chiuse dall'utente restano come
 * sono quando il pannello si ridisegna per un dato nuovo.
 */
export function disegnaPannello(aside, vista, stato = {}) {
  if (!aside) return;
  const doc = aside.ownerDocument;
  const aperte = { ...APERTE_ALL_INIZIO };
  for (const d of aside.querySelectorAll('details')) { const id = d.getAttribute('data-sez'); if (id) aperte[id] = Boolean(d.open); }

  aside.setAttribute('aria-label', t('consumo.pannello.aria'));
  const testa = el(doc, 'header');
  const chiudi = box(doc, 'button', 'icona-btn');
  chiudi.setAttribute('type', 'button');
  chiudi.setAttribute('data-consumo-chiudi', '');
  chiudi.setAttribute('aria-label', t('consumo.pannello.chiudi'));
  chiudi.setAttribute('title', t('consumo.pannello.chiudi'));
  chiudi.append(icona(doc, 'i-x'));
  testa.append(el(doc, 'h2', null, t('consumo.titolo')), chiudi);

  const suRiga = box(doc, 'div', 'su-riga');
  const corpo = box(doc, 'div', 'corpo');
  if (!vista) {
    const msg = el(doc, 'p', 'spiega', stato.errore ? t('consumo.pannello.errore') : t('consumo.pannello.caricamento'));
    msg.setAttribute('role', 'status');
    corpo.append(msg);
  } else {
    suRiga.append(riassunto(doc, vista, { aCapo: true }), el(doc, 'span', 'dopo', vista.costo ? `${vista.richieste} · ${t('consumo.dopo.costo', { costo: vista.costo })}` : vista.richieste));
    if (vista.nienteNumeri) corpo.append(el(doc, 'p', 'spiega', t('consumo.pannello.senzaMisura')));
    else corpo.append(
      sezione(doc, 'consigli', t('consumo.sez.consigli'), vista.consigli.length || '', elencoConsigli(doc, vista), aperte.consigli),
      sezione(doc, 'tempo', t('consumo.sez.tempo'), '', [grafico(doc, vista)], aperte.tempo),
      sezione(doc, 'perdite', t('consumo.sez.perdite'), vista.perdite.length, elencoPerdite(doc, vista), aperte.perdite),
      sezione(doc, 'care', titoloCare(vista), '', [elencoCare(doc, vista)], aperte.care),
      sezione(doc, 'agenti', t('consumo.sez.agenti'), vista.agenti.length, elencoAgenti(doc, vista), aperte.agenti),
      numeriEsatti(doc, vista, aperte.esatti),
    );
  }
  const piede = box(doc, 'div', 'piede-riq');
  const link = el(doc, 'a', 'link', t('consumo.pannello.paginaCompleta'));
  link.setAttribute('href', '#/board/consumo');
  link.setAttribute('data-consumo-pagina', '');
  piede.append(box(doc, 'span', 'spazio'), link);
  if (!vista) suRiga.hidden = true;
  aside.replaceChildren(testa, suRiga, corpo, piede);
}

/* ── Il controllo: chi legge, quando, apri e chiudi ──────────────────────────────────────────────────────────────── */

/** Un evento che cambia il consumo: lo StateDelta su `/usage` o la fine del turno. */
export function eventoDiConsumo(ev) {
  if (!ev || typeof ev !== 'object') return false;
  if (ev.type === 'StateDelta' || ev.type === 'STATE_DELTA') return (ev.delta ?? []).some((op) => op?.path === '/usage' || String(op?.path ?? '').startsWith('/usage/'));
  return ev.type === 'RunFinished' || ev.type === 'RunError' || ev.type === 'RUN_FINISHED' || ev.type === 'RUN_ERROR';
}

export function creaConsumo({ documento, riga, pannello, leggi, timer = globalThis, attesaMs = 400, opzioniVista = {}, finestra = globalThis.window }) {
  let sessione = null;
  let vista = null;
  let errore = false;
  let aperto = false;
  let attesa = null;
  let generazione = 0;

  const ridisegna = () => {
    disegnaRiga(riga, vista);
    if (aperto) disegnaPannello(pannello, vista, { errore });
  };
  async function ricarica() {
    if (attesa) { timer.clearTimeout(attesa); attesa = null; }
    const id = sessione;
    const mia = ++generazione;
    if (!id) return null;
    try {
      const rapporto = await leggi(id);
      if (mia !== generazione || id !== sessione) return null;
      vista = vistaConsumo(rapporto, opzioniVista);
      errore = !vista;
    } catch {
      if (mia !== generazione || id !== sessione) return null;
      errore = true;
    }
    ridisegna();
    return vista;
  }
  function programma() {
    if (!sessione) return;
    if (attesa) timer.clearTimeout(attesa);
    attesa = timer.setTimeout(() => { attesa = null; ricarica(); }, attesaMs);
  }
  function impostaSessione(id) {
    const nuovo = id || null;
    if (nuovo === sessione) return;
    sessione = nuovo;
    generazione++;
    vista = null;
    errore = false;
    if (attesa) { timer.clearTimeout(attesa); attesa = null; }
    if (!sessione && aperto) chiudi({ fuoco: false });
    ridisegna();
    if (sessione) ricarica();
  }
  function apri() {
    if (!pannello) return;
    aperto = true;
    disegnaPannello(pannello, vista, { errore });
    pannello.hidden = false;
    riga?.setAttribute('aria-expanded', 'true');
    pannello.querySelector('[data-consumo-chiudi]')?.focus();
  }
  function chiudi({ fuoco = true } = {}) {
    if (!pannello) return;
    aperto = false;
    pannello.hidden = true;
    riga?.setAttribute('aria-expanded', 'false');
    if (fuoco && riga && !riga.hidden) riga.focus();
  }
  const alterna = () => (aperto ? chiudi() : apri());

  const alClicRiga = () => alterna();
  /* la «pagina completa» porta alla Bacheca: il pannello si chiude, il fuoco va alla pagina */
  const alClicPannello = (e) => {
    if (e.target?.closest?.('[data-consumo-chiudi]')) chiudi();
    else if (e.target?.closest?.('a[data-consumo-pagina]')) chiudi({ fuoco: false });
  };
  const alTasto = (e) => {
    if (!aperto || e.key !== 'Escape') return;
    e.preventDefault?.();
    e.stopPropagation?.();
    chiudi();
  };
  /* cura 029 (vivo 16/12): la pagina Consumo aperta dall indirizzo ha già tutto; il pannello aperto prima le copriva Consigli e Sotto-agenti */
  const alIndirizzo = () => { if (aperto && /^#\/board\/consumo(?:[/?]|$)/u.test(String(finestra?.location?.hash ?? ''))) chiudi({ fuoco: false }); };
  riga?.addEventListener('click', alClicRiga);
  pannello?.addEventListener('click', alClicPannello);
  finestra?.addEventListener?.('hashchange', alIndirizzo);
  documento?.addEventListener('keydown', alTasto, true);

  return {
    impostaSessione,
    evento(ev) { if (eventoDiConsumo(ev)) programma(); },
    ricarica, apri, chiudi, alterna,
    get aperto() { return aperto; },
    get vista() { return vista; },
    distruggi() {
      if (attesa) timer.clearTimeout(attesa);
      riga?.removeEventListener('click', alClicRiga);
      pannello?.removeEventListener('click', alClicPannello);
      documento?.removeEventListener('keydown', alTasto, true);
      finestra?.removeEventListener?.('hashchange', alIndirizzo);
    },
  };
}
