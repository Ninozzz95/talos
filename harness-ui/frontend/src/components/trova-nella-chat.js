/*
 * trova-nella-chat.js — LA RICERCA DENTRO LA CHAT (decisione dell'owner del 12/11/2026 09:49, «come Codex»; 0.2.7, corsia NUOVO).
 *
 * Ctrl/Cmd+F apre una barra che cerca su TUTTA la chat senza montarla: i turni che la finestra della storia ha smontato sono nodi
 * staccati, interi e in ordine (`registroTurniSmontati()` in `legacy/app.js`), e `textContent` su un nodo staccato non chiede layout
 * né lo rimette nella pagina. Si salta al giro trovato montando solo il suo intorno (lo fa `app.js`, che possiede la finestra);
 * F3 / Ctrl+G / Invio al successivo, con Maiusc al precedente; Esc nel campo chiude e lascia la vista dove sta.
 * Forma: `desktop/in-corso/FORMA-RICERCA-NELLA-CHAT-027-2026-12-05.md`.
 *
 * Fonti, aperte il 05/12/2026 nei cloni del 02/12:
 *   · Codex `codex-rs/tui/src/transcript_view/search.rs:1-6` — «Incremental literal search over full transcript content, independent of
 *     collapsed display … Accepting a match keeps it readable»: ricerca letterale, maiuscole piegate (`:920`, `char::to_lowercase`).
 *   · Hermes `apps/desktop/src/lib/find-in-page.ts:23-38` (il contatore: niente testo = niente contatore, zero onesto, ordinale dentro
 *     [1, totale]) e `:71-80` (i tasti: Invio solo nel campo, Ctrl+G ovunque a barra aperta, Alt esclude); `components/find-bar.tsx:300-370`
 *     (la barra in alto a destra: campo, contatore, precedente, successivo, chiudi). Hermes cerca col `findInPage` di Electron
 *     (`electron/find-in-page.ts:57-72`), che vede solo il DOM montato: qui l'indice copre anche i giri smontati.
 *   · MDN «CSS Custom Highlight API»: l'evidenza è un `Highlight` di `Range`, nessun nodo aggiunto o tolto dalla risposta.
 *
 * ⛔ SPENTA DI SERIE (lavoro nuovo della 0.2.7): si accende con `localStorage['talos.labs.ricercaNellaChat'] = '1'` o aprendo l'indirizzo
 *   con `?ricerca-chat=1` (che lo ricorda; `?ricerca-chat=0` lo spegne). Spenta, Ctrl+F resta del browser come prima.
 */
import { t as traduci } from './lingua.js';
import { SELETTORE_RISPOSTA_TURNO, SELETTORE_TESTO_UTENTE } from './inspector.js';

export const CHIAVE_ACCESA = 'talos.labs.ricercaNellaChat';
const SVG_NS = 'http://www.w3.org/2000/svg';
const EVIDENZA = 'talos-trova';
const EVIDENZA_CORRENTE = 'talos-trova-corrente';
const ATTESA_DIGITAZIONE_MS = 150;

/** Accesa o spenta. L'indirizzo vince e si ricorda; senza memoria resta spenta. */
export function ricercaNellaChatAccesa({ storage = globalThis.localStorage ?? null, search = globalThis.location?.search ?? '' } = {}) {
  let richiesta = null;
  try { richiesta = new URLSearchParams(search || '').get('ricerca-chat'); } catch { richiesta = null; }
  if (richiesta === '1' || richiesta === '0') {
    try { if (richiesta === '1') storage?.setItem(CHIAVE_ACCESA, '1'); else storage?.removeItem(CHIAVE_ACCESA); } catch { /* memoria rifiutata: vale l'indirizzo */ }
    return richiesta === '1';
  }
  try { return storage?.getItem(CHIAVE_ACCESA) === '1'; } catch { return false; }
}

/** Minuscole che tengono la LUNGHEZZA: gli scostamenti del testo piegato sono quelli dei nodi di testo (servono all'evidenza). */
export function piega(testo) {
  const s = typeof testo === 'string' ? testo : '';
  const basso = s.toLowerCase();
  if (basso.length === s.length) return basso;
  let fuori = '';
  for (let i = 0; i < s.length; i += 1) { const c = s[i].toLowerCase(); fuori += c.length === 1 ? c : s[i]; }
  return fuori;
}

/** Gli inizi delle occorrenze letterali, senza sovrapposizioni. */
export function occorrenzeIn(piegato, ago) {
  const fuori = [];
  if (!ago || !piegato) return fuori;
  for (let i = piegato.indexOf(ago); i !== -1; i = piegato.indexOf(ago, i + ago.length)) fuori.push(i);
  return fuori;
}

export function contaOccorrenze(piegato, ago) {
  if (!ago || !piegato) return 0;
  let n = 0;
  for (let i = piegato.indexOf(ago); i !== -1; i = piegato.indexOf(ago, i + ago.length)) n += 1;
  return n;
}

/** Le parti di un turno che si cercano: la bolla della persona e la risposta di TALOS (mai ragionamento, uscite, bottoni). */
export function partiCercabili(turno) {
  if (!turno || typeof turno.querySelectorAll !== 'function') return [];
  return [...turno.querySelectorAll(`${SELETTORE_TESTO_UTENTE}, ${SELETTORE_RISPOSTA_TURNO}`)];
}

/*
 * Cura 2 (revisione D-3): dentro la risposta ci sono anche scritte dell'INTERFACCIA — la barra dei blocchi di codice (lingua, «Copia»,
 *   «⋯»), i bottoni delle azioni. Non sono testo della persona né di TALOS: in italiano «copia» trovava il bottone. Si salta il loro
 *   sottoalbero. I bottoni che portano testo della risposta (i collegamenti a una conversazione o a un file, `markdown.js`) restano.
 *   Hermes cerca col `findInPage` di Electron e vede anche i bottoni (`electron/find-in-page.ts:57-72`); Codex cerca solo il testo del
 *   trascritto (`transcript_view/search.rs:1-6`): qui si fa come Codex.
 */
export const SELETTORE_FUORI_RICERCA = [
  '.code-block-head', '[data-trova-fuori]', 'button:not(.talos-link-conversazione):not(.talos-link-file)', '[role="button"]',
  'input', 'select', 'textarea', 'svg', 'script', 'style', 'template',
].join(', ');

const FILTRO_ACCETTA = 1; const FILTRO_RIFIUTA = 2; const FILTRO_SALTA = 3; // NodeFilter.FILTER_*

/** I nodi di testo cercabili di una parte, in ordine: il sottoalbero delle scritte dell'interfaccia si salta per intero. */
export function nodiDiTestoCercabili(documento, parte) {
  const nodi = [];
  const doc = documento || parte?.ownerDocument;
  if (!doc || typeof doc.createTreeWalker !== 'function') return nodi;
  const camminatore = doc.createTreeWalker(parte, 1 | 4 /* SHOW_ELEMENT | SHOW_TEXT */, {
    acceptNode: (n) => (n.nodeType === 3 ? FILTRO_ACCETTA : (n.matches?.(SELETTORE_FUORI_RICERCA) ? FILTRO_RIFIUTA : FILTRO_SALTA)),
  });
  for (let n = camminatore.nextNode(); n; n = camminatore.nextNode()) if (n.nodeType === 3) nodi.push(n);
  return nodi;
}

/** Il testo cercabile di UNA parte. Strada corta (la più comune): nessuna scritta dell'interfaccia dentro, vale `textContent`. */
export function testoDellaParte(parte) {
  if (!parte) return '';
  if (typeof parte.querySelector !== 'function' || !parte.querySelector(SELETTORE_FUORI_RICERCA)) return parte.textContent || '';
  return nodiDiTestoCercabili(parte.ownerDocument, parte).map((n) => n.data).join('');
}

/** Il testo che si cerca di un turno: le parti unite da un a capo (un ago senza a capo non le scavalca). */
export function testoCercabile(turno) {
  return partiCercabili(turno).map((p) => testoDellaParte(p)).join('\n');
}

/** L'indice dei risultati: i turni con almeno un'occorrenza, i loro conti e le somme prefisse. Niente elenco di migliaia di oggetti. */
export function indiceDeiRisultati(turni, ago, testoDi) {
  const indice = { turni: [], conti: [], prefissi: [], totale: 0 };
  if (!ago) return indice;
  for (const turno of turni) {
    const n = contaOccorrenze(testoDi(turno), ago);
    if (n === 0) continue;
    indice.turni.push(turno); indice.conti.push(n); indice.prefissi.push(indice.totale); indice.totale += n;
  }
  return indice;
}

/** Ordinale globale (da 0) → posizione nell'indice e occorrenza dentro il turno. */
export function posizioneDellOrdinale(indice, ordinale) {
  if (!indice || !Number.isInteger(ordinale) || ordinale < 0 || ordinale >= indice.totale) return null;
  let basso = 0; let alto = indice.prefissi.length - 1;
  while (basso < alto) { const meta = (basso + alto + 1) >> 1; if (indice.prefissi[meta] <= ordinale) basso = meta; else alto = meta - 1; }
  return { pos: basso, occorrenza: ordinale - indice.prefissi[basso] };
}

/** Il successivo (verso 1) o il precedente (verso -1), ripartendo dall'altro capo. */
export function ordinaleVicino(ordinale, totale, verso) {
  if (!totale) return -1;
  return (((ordinale + verso) % totale) + totale) % totale;
}

/** «3 di 12», «Nessun risultato», o niente senza testo (Hermes `find-in-page.ts:23-38`). */
export function etichettaContatore(ago, ordinale, totale, t = traduci) {
  if (!ago) return '';
  if (!totale) return t('chat.trova.nessuno');
  return t('chat.trova.conto', { n: Math.min(Math.max(ordinale, 0), totale - 1) + 1, totale });
}

/**
 * Che cosa vuol dire un tasto per la barra; `null` = non è suo (Hermes `find-in-page.ts:71-80`). Esc chiude da QUALUNQUE punto della
 * barra (campo, contatore, bottoni: Hermes `find-in-page.ts:66` «Escape closes from anywhere», `:78-79`, Esc senza modificatori); fuori
 * dalla barra resta allo Stop e ai menu della chat.
 */
export function azioneDelTasto(evento, { aperta = false, inCampo = false, inBarra = inCampo } = {}) {
  if (!evento || evento.altKey || evento.isComposing || evento.keyCode === 229) return null;
  const tasto = String(evento.key || '');
  const mod = Boolean(evento.ctrlKey || evento.metaKey);
  const lettera = tasto.toLowerCase();
  if (mod && lettera === 'f') return evento.shiftKey ? null : 'apri';
  if (tasto === 'F3' && !mod) return aperta ? (evento.shiftKey ? 'precedente' : 'successivo') : 'apri';
  if (mod && lettera === 'g') return aperta ? (evento.shiftKey ? 'precedente' : 'successivo') : null;
  if (!aperta || mod) return null;
  if (tasto === 'Escape') return inBarra || inCampo ? 'chiudi' : null;
  if (tasto === 'Enter' && inCampo) return evento.shiftKey ? 'precedente' : 'successivo';
  return null;
}

/** L'intorno da montare attorno al turno `indice`: `raggio` prima e dopo, mai dentro la coda montata (che parte da `inizioCoda`). */
export function intornoDelSalto(indice, inizioCoda, raggio = 2) {
  return { inizio: Math.max(0, indice - raggio), fine: Math.min(inizioCoda - 1, indice + raggio) };
}

/** I `Range` delle occorrenze dentro una parte montata: testo unito dei suoi nodi, scostamenti riportati ai nodi. */
export function rangeDelleOccorrenze(documento, parte, ago) {
  const nodi = [];
  let testo = '';
  for (const n of nodiDiTestoCercabili(documento, parte)) { nodi.push({ nodo: n, inizio: testo.length }); testo += n.data; }
  if (!nodi.length) return [];
  const piegato = piega(testo);
  const dove = (pos, fine) => {
    let basso = 0; let alto = nodi.length - 1;
    while (basso < alto) { const meta = (basso + alto + 1) >> 1; if (nodi[meta].inizio < pos || (!fine && nodi[meta].inizio === pos)) basso = meta; else alto = meta - 1; }
    return { nodo: nodi[basso].nodo, scarto: pos - nodi[basso].inizio };
  };
  return occorrenzeIn(piegato, ago).map((inizio) => {
    const a = dove(inizio, false); const b = dove(inizio + ago.length, true);
    const range = documento.createRange();
    range.setStart(a.nodo, a.scarto); range.setEnd(b.nodo, b.scarto);
    return range;
  });
}

function icona(documento, id, classe) {
  const svg = documento.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', classe);
  svg.setAttribute('aria-hidden', 'true');
  const use = documento.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

function bottone(documento, chiave, idIcona) {
  const b = documento.createElement('button');
  b.type = 'button';
  b.className = 'talos-button talos-button--ghost talos-icon-button talos-trova__bottone';
  b.dataset.c = 'IconButton';
  b.dataset.trova = chiave;
  b.append(icona(documento, idIcona, `i talos-trova__icona talos-trova__icona--${chiave}`));
  return b;
}

/** La barra: campo con la lente, contatore, precedente, successivo, chiudi. Costruita elemento per elemento (niente `innerHTML`). */
function creaBarra(documento) {
  const barra = documento.createElement('div');
  barra.className = 'talos-trova';
  barra.dataset.c = 'TrovaNellaChat';
  barra.setAttribute('role', 'search');
  barra.hidden = true;
  const campo = documento.createElement('div');
  campo.className = 'talos-field talos-field--sm talos-trova__campo';
  campo.append(icona(documento, 'i-search', 'i talos-field__icon'));
  const input = documento.createElement('input');
  input.className = 'talos-field__input talos-trova__input';
  input.type = 'search';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.maxLength = 512;
  campo.append(input);
  const conto = documento.createElement('span');
  conto.className = 'talos-trova__conto';
  conto.dataset.trovaConto = '';
  conto.setAttribute('aria-live', 'polite');
  const precedente = bottone(documento, 'precedente', 'i-chev');
  const successivo = bottone(documento, 'successivo', 'i-chev');
  const chiudi = bottone(documento, 'chiudi', 'i-x');
  barra.append(campo, conto, precedente, successivo, chiudi);
  return { barra, input, conto, precedente, successivo, chiudi };
}

/** Un `Range` che dice ancora l'ago. Lo streaming rifà i nodi del turno vivo: un Range sui nodi tolti collassa (testo "", rettangolo 0,0). */
export function rangeAncoraValido(range, ago) {
  if (!range || !ago || range.collapsed || !range.startContainer?.isConnected) return false;
  return piega(range.toString()) === ago;
}

const MARGINE_INTERNO = 24;

/**
 * Cura 3 (revisione 2, N-2): il punto in fondo a una riga lunga di codice (`<pre>`) o nell'ultima cella di una tabella larga
 *   (`.md-table-wrap`) stava fuori vista DI LATO, col contatore «1 di 1». Si scorrono i contenitori INTERNI al turno che scorrono
 *   (orizzontale e verticale), dal più vicino al punto in su, fino al turno escluso: lo scorrevole della chat resta a `scorriAlPunto`.
 *   Come il Trova di Chromium che usa Hermes (`electron/find-in-page.ts:57-72`, `webContents.findInPage`), che porta il risultato in
 *   vista attraverso ogni contenitore che scorre. Il punto va a un terzo del contenitore, come in verticale; se è già dentro, niente.
 */
export function scorriContenitoriInterni(range, limite, finestra = globalThis.window) {
  if (!range?.startContainer) return 0;
  let mossi = 0;
  for (let el = range.startContainer.parentElement ?? null; el && el !== limite; el = el.parentElement) {
    const lato = el.scrollWidth > el.clientWidth + 1;
    const alto = el.scrollHeight > el.clientHeight + 1;
    if (!lato && !alto) continue;
    const cs = finestra?.getComputedStyle?.(el);
    if (!cs) return mossi;
    const r = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (lato && (cs.overflowX === 'auto' || cs.overflowX === 'scroll')) {
      const sinistra = box.left + el.clientLeft; const destra = sinistra + el.clientWidth;
      if (r.left < sinistra + MARGINE_INTERNO || r.right > destra - MARGINE_INTERNO) { el.scrollLeft += Math.round(r.left - sinistra - el.clientWidth / 3); mossi += 1; }
    }
    if (alto && (cs.overflowY === 'auto' || cs.overflowY === 'scroll')) {
      const cima = box.top + el.clientTop; const fondo = cima + el.clientHeight;
      if (r.top < cima + 8 || r.bottom > fondo - 8) { el.scrollTop += Math.round(r.top - cima - el.clientHeight / 3); mossi += 1; }
    }
  }
  return mossi;
}

/**
 * Il controllore. `app.js` gli dà:
 *   · `turniInOrdine()` — tutti i turni della chat aperta in ordine, montati e staccati;
 *   · `portaAlTurno(turno)` — rende montato il turno (solo l'intorno) e dice se c'è riuscito;
 *   · `scorriAlPunto(rect)` — porta il punto nella vista con UNA scrittura dello scroll e spegne il seguito;
 *   · `svelaPunto(nodo)` — cura 3 (N-3): apre ciò che nasconde il punto (un blocco di codice compresso);
 *   · `casa()` — dove sta la barra, e `primaDi()` il nodo prima del quale sta (cura 2: in colonna sopra la conversazione, non sopra
 *     le bolle); `chatAScreen()`, `inRigiocata()`, `accesa()`.
 */
export function montaTrovaNellaChat({
  documento = globalThis.document, finestra = globalThis.window, accesa = () => ricercaNellaChatAccesa(), chatAScreen = () => true,
  turniInOrdine = () => [], portaAlTurno = () => false, scorriAlPunto = () => {}, svelaPunto = () => false, inRigiocata = () => false,
  casa = () => null, primaDi = () => null, t = traduci, alCambio = () => {},
} = {}) {
  if (!documento?.body) return null;
  let parti = null;
  let aperta = false;
  let ago = '';
  let indice = null;
  let ordinale = -1;
  let cache = new WeakMap(); // turno STACCATO → testo piegato, solo finché la barra è aperta
  let timer = null;
  let fuocoPrima = null;
  let turnoReso = null; // il turno del risultato corrente, impaginato per intero (`data-trova-corrente`)
  let ricontrollo = null; // il fotogramma che ricontrolla il punto dopo il primo disegno
  let rangeCorrente = null; // il punto corrente e la sua occorrenza nel turno: si rimisura solo finché dice ancora l'ago
  let occorrenzaCorrente = 0;
  let inAttesa = false; // cura 3: riaperta col testo ricordato, il primo Invio/F3 mostra il risultato contato senza avanzare
  let osservatore = null; // cura 3: il turno del risultato corrente, osservato mentre cresce (streaming)
  let rilettura = null;

  /*
   * Cura 2 (revisione D-1): un turno chiuso fuori vista ha `content-visibility:auto` (`streaming-fluido.css`); appena rimontato dal
   *   registro non ha più l'altezza ricordata e misura la sagoma di 360 px. Il punto letto su quella sagoma mandava lo scroll nel posto
   *   sbagliato. Il turno del risultato si impagina per intero PRIMA di misurare (`[data-trova-corrente]` toglie il salto
   *   dell'impaginazione) e resta così finché è il risultato corrente.
   */
  function segnaTurnoCorrente(turno) {
    if (turnoReso && turnoReso !== turno) delete turnoReso.dataset.trovaCorrente;
    if (turnoReso !== (turno || null)) osservaTurno(turno || null);
    turnoReso = turno || null;
    if (turnoReso && !('trovaCorrente' in turnoReso.dataset)) turnoReso.dataset.trovaCorrente = '';
  }

  /*
   * Cura 3 (revisione 2, N-1 e il contatore fermo): il turno del risultato corrente, se cresce o si rifà (lo streaming di TALOS), si
   *   rilegge UNA volta per fotogramma: l'evidenza torna sui nodi nuovi e il contatore conta le occorrenze arrivate. Niente scroll:
   *   chi segue il fondo resta col seguito. Solo il turno corrente: un'occorrenza nuova in un altro turno si conta alla ricerca dopo.
   */
  function osservaTurno(turno) {
    osservatore?.disconnect();
    osservatore = null;
    if (rilettura !== null) finestra.cancelAnimationFrame?.(rilettura);
    rilettura = null;
    const Osservatore = finestra.MutationObserver ?? globalThis.MutationObserver;
    if (!turno || typeof Osservatore !== 'function' || typeof finestra.requestAnimationFrame !== 'function') return;
    osservatore = new Osservatore(() => {
      if (rilettura === null) rilettura = finestra.requestAnimationFrame(() => { rilettura = null; rileggiTurnoCorrente(); });
    });
    osservatore.observe(turno, { childList: true, subtree: true, characterData: true });
  }
  function rileggiTurnoCorrente() {
    if (!aperta || !ago || !indice || !turnoReso?.isConnected) return;
    const ranges = partiCercabili(turnoReso).flatMap((p) => rangeDelleOccorrenze(documento, p, ago));
    const pos = indice.turni.indexOf(turnoReso);
    if (pos >= 0 && ranges.length > indice.conti[pos]) {
      const piu = ranges.length - indice.conti[pos];
      indice.conti[pos] = ranges.length;
      for (let i = pos + 1; i < indice.prefissi.length; i += 1) indice.prefissi[i] += piu;
      indice.totale += piu;
      scriviTesti();
    }
    const nuovo = ranges[occorrenzaCorrente] ?? null;
    if (!rangeAncoraValido(nuovo, ago)) return;
    const h = evidenze();
    if (h && typeof globalThis.Highlight === 'function') {
      h.set(EVIDENZA, new globalThis.Highlight(...ranges));
      h.set(EVIDENZA_CORRENTE, new globalThis.Highlight(nuovo));
    }
    rangeCorrente = nuovo;
  }
  function annullaRicontrollo() { if (ricontrollo !== null) finestra.cancelAnimationFrame?.(ricontrollo); ricontrollo = null; }

  const evidenze = () => globalThis.CSS?.highlights ?? null;
  function togliEvidenza() { const h = evidenze(); h?.delete(EVIDENZA); h?.delete(EVIDENZA_CORRENTE); }

  function testoDi(turno) {
    if (turno.isConnected) return piega(testoCercabile(turno));
    let s = cache.get(turno);
    if (s === undefined) { s = piega(testoCercabile(turno)); cache.set(turno, s); }
    return s;
  }

  function scriviTesti() {
    if (!parti) return;
    parti.barra.setAttribute('aria-label', t('chat.trova.etichetta'));
    parti.input.placeholder = t('chat.trova.segnaposto');
    parti.input.setAttribute('aria-label', t('chat.trova.etichetta'));
    for (const [b, chiave] of [[parti.precedente, 'chat.trova.precedente'], [parti.successivo, 'chat.trova.successivo'], [parti.chiudi, 'chat.trova.chiudi']]) {
      b.setAttribute('aria-label', t(chiave)); b.title = t(chiave);
    }
    parti.conto.textContent = etichettaContatore(ago, ordinale, indice?.totale ?? 0, t);
    const senza = !indice?.totale;
    parti.precedente.disabled = senza; parti.successivo.disabled = senza;
  }

  function assicuraBarra() {
    if (!parti) {
      parti = creaBarra(documento);
      parti.input.addEventListener('input', () => {
        if (timer) finestra.clearTimeout(timer);
        timer = finestra.setTimeout(() => { timer = null; cerca(parti.input.value); }, ATTESA_DIGITAZIONE_MS);
      });
      parti.precedente.addEventListener('click', () => vai(-1));
      parti.successivo.addEventListener('click', () => vai(1));
      parti.chiudi.addEventListener('click', () => chiudi());
    }
    const dove = casa();
    const prima = primaDi();
    if (dove && prima && prima.parentNode === dove) { if (parti.barra.nextSibling !== prima) dove.insertBefore(parti.barra, prima); }
    else if (dove && parti.barra.parentNode !== dove) dove.append(parti.barra);
    return parti;
  }

  function evidenziaNelTurno(turno, occorrenza) {
    const ranges = partiCercabili(turno).flatMap((p) => rangeDelleOccorrenze(documento, p, ago));
    const h = evidenze();
    if (!ranges.length) { togliEvidenza(); return false; }
    const corrente = ranges[Math.min(occorrenza, ranges.length - 1)];
    if (h && typeof globalThis.Highlight === 'function') {
      h.set(EVIDENZA, new globalThis.Highlight(...ranges));
      h.set(EVIDENZA_CORRENTE, new globalThis.Highlight(corrente));
    }
    segnaTurnoCorrente(turno); // prima della misura: il rettangolo si legge sul turno impaginato davvero
    rangeCorrente = corrente; occorrenzaCorrente = occorrenza;
    portaInVista(corrente);
    programmaRicontrollo();
    return true;
  }

  /** Il punto nella vista: prima ciò che lo nasconde (blocco compresso), poi i contenitori interni che scorrono, poi lo scorrevole. */
  function portaInVista(range) {
    svelaPunto(range.startContainer);
    scorriContenitoriInterni(range, turnoReso, finestra);
    scorriAlPunto(range.getBoundingClientRect());
  }

  /*
   * Cura 3 (revisione 2, N-1): il punto corrente, se il turno vivo l'ha rifatto. Durante lo streaming i nodi della risposta si
   *   ricostruiscono fra la ricerca e il fotogramma dopo: il Range collassava (testo "", rettangolo 0,0) e la sua misura mandava la
   *   vista ~390 px più su, col seguito spento, in 5 corse su 6. Un Range che non dice più l'ago si ricostruisce sul turno, alla
   *   stessa occorrenza (la risposta cresce in coda: le occorrenze prima restano al loro posto); se non si può, niente si misura.
   */
  function puntoValido() {
    if (!rangeAncoraValido(rangeCorrente, ago)) rileggiTurnoCorrente();
    return rangeAncoraValido(rangeCorrente, ago) ? rangeCorrente : null;
  }

  /* dopo il primo disegno (vicini che si impaginano, una pagina della spina) il punto si ricontrolla UNA volta; se è in vista
     `scorriAlPunto` non muove niente, e un punto che non c'è più non muove niente (N-1) */
  function programmaRicontrollo() {
    annullaRicontrollo();
    if (typeof finestra.requestAnimationFrame !== 'function') return;
    ricontrollo = finestra.requestAnimationFrame(() => {
      ricontrollo = null;
      if (!aperta) return;
      const punto = puntoValido();
      if (punto) portaInVista(punto);
    });
  }

  function mostra() {
    const posizione = posizioneDellOrdinale(indice, ordinale);
    annullaRicontrollo();
    inAttesa = false;
    rangeCorrente = null;
    if (!posizione) { togliEvidenza(); segnaTurnoCorrente(null); scriviTesti(); return false; }
    const turno = indice.turni[posizione.pos];
    scriviTesti();
    if (!turno.isConnected && (inRigiocata() || !portaAlTurno(turno))) { togliEvidenza(); return false; }
    if (!turno.isConnected) { togliEvidenza(); return false; }
    return evidenziaNelTurno(turno, posizione.occorrenza);
  }

  /**
   * Una ricerca nuova: indice su tutta la chat, poi il risultato più recente (il più vicino al fondo, dove sta la persona).
   * Con `salta: false` (cura 3, R2-10: la barra riaperta col testo ricordato) si conta e basta: la vista non si muove finché la
   * persona non preme Invio o F3, che mostrano il risultato contato.
   */
  function cerca(testo, { salta = true } = {}) {
    const t0 = finestra.performance?.now?.() ?? Date.now();
    ago = piega(String(testo ?? '').replace(/[\r\n]+/g, ' '));
    if (!ago.trim()) ago = '';
    indice = indiceDeiRisultati(ago ? turniInOrdine() : [], ago, testoDi);
    ordinale = indice.totale ? indice.totale - 1 : -1;
    const t1 = finestra.performance?.now?.() ?? Date.now();
    if (parti && parti.input.value !== String(testo ?? '')) parti.input.value = String(testo ?? '');
    if (salta) mostra();
    else { annullaRicontrollo(); togliEvidenza(); segnaTurnoCorrente(null); rangeCorrente = null; scriviTesti(); inAttesa = indice.totale > 0; }
    const t2 = finestra.performance?.now?.() ?? Date.now();
    alCambio({ aperta, totale: indice.totale });
    return { totale: indice.totale, msIndice: Math.round(t1 - t0), msSalto: Math.round(t2 - t1) };
  }

  function vai(verso) {
    if (!indice?.totale) return false;
    if (!inAttesa) ordinale = ordinaleVicino(ordinale, indice.totale, verso);
    return mostra();
  }

  function apri() {
    const p = assicuraBarra();
    if (!aperta) {
      fuocoPrima = documento.activeElement && documento.activeElement !== documento.body ? documento.activeElement : null;
      cache = new WeakMap();
      aperta = true;
      p.barra.hidden = false;
      alCambio({ aperta, totale: indice?.totale ?? 0 });
    }
    scriviTesti();
    p.input.focus();
    p.input.select();
    /* il testo di prima resta, selezionato (il tasto dopo lo sostituisce, come Chrome): la ricerca si rifà sulla chat di adesso, ma
       conta soltanto (cura 3, R2-10: la vista lasciava il fondo di 603 px); Invio o F3 portano al risultato */
    if (p.input.value && !ago) cerca(p.input.value, { salta: false });
  }

  /** Esc o la X: via l'evidenza e la barra, la vista resta dove sta (Codex: «accepting a match keeps it readable»). */
  function chiudi() {
    if (timer) { finestra.clearTimeout(timer); timer = null; }
    togliEvidenza();
    annullaRicontrollo();
    segnaTurnoCorrente(null);
    indice = null; ordinale = -1; ago = ''; rangeCorrente = null; inAttesa = false;
    cache = new WeakMap();
    if (!aperta) return;
    aperta = false;
    if (parti) parti.barra.hidden = true; // il testo resta nel campo: alla riapertura c'è ancora, selezionato
    alCambio({ aperta, totale: 0 });
    const torna = fuocoPrima; fuocoPrima = null;
    if (torna?.isConnected && typeof torna.focus === 'function') torna.focus({ preventScroll: true });
  }

  function suTasto(evento) {
    const azione = azioneDelTasto(evento, {
      aperta, inCampo: Boolean(parti && evento.target === parti.input), inBarra: Boolean(parti && evento.target && parti.barra.contains(evento.target)),
    });
    if (!azione) return;
    if (!aperta && (!accesa() || !chatAScreen())) return; // spenta o fuori dalla chat: il tasto resta del browser
    if (aperta && azione !== 'apri' && !chatAScreen()) return;
    evento.preventDefault();
    evento.stopPropagation();
    if (azione === 'apri') apri();
    else if (azione === 'chiudi') chiudi();
    else vai(azione === 'successivo' ? 1 : -1);
  }
  documento.addEventListener('keydown', suTasto, { capture: true });
  const suLingua = () => scriviTesti();
  documento.documentElement?.addEventListener?.('talos:lingua', suLingua);
  /*
   * Cura 3 (revisione 2, R2-06): la finestra ristretta dopo il salto (900×700) lasciava il punto 9 px sotto il bordo. Al
   *   ridimensionamento il punto si ricontrolla UNA volta per fotogramma, solo se è ancora vicino alla vista (dentro mezza finestra
   *   sopra o sotto): chi si è allontanato scorrendo resta dov'è.
   */
  /*
   * Revisione 3 (R3-06b): il ridimensionamento non riapre mai un blocco che la persona ha ricompresso a barra aperta, e non insegue
   *   un punto che quella scelta ha nascosto: il blocco si riapre solo con un salto (Invio, F3), come il Trova di Chromium.
   */
  const suRidimensiona = () => {
    if (!aperta || !rangeAncoraValido(rangeCorrente, ago)) return;
    const nodo = rangeCorrente.startContainer;
    if ((nodo?.nodeType === 1 ? nodo : nodo?.parentElement)?.closest?.('.code-block--compresso')) return;
    const r = rangeCorrente.getBoundingClientRect();
    const alta = finestra.innerHeight || 0;
    if (r.bottom >= -alta / 2 && r.top <= alta * 1.5) programmaRicontrollo();
  };
  finestra.addEventListener?.('resize', suRidimensiona);

  return {
    apri, chiudi, cerca,
    successivo: () => vai(1),
    precedente: () => vai(-1),
    get aperta() { return aperta; },
    stato: () => ({ aperta, ago, ordinale, totale: indice?.totale ?? 0 }),
    distruggi() { chiudi(); documento.removeEventListener('keydown', suTasto, { capture: true }); documento.documentElement?.removeEventListener?.('talos:lingua', suLingua); finestra.removeEventListener?.('resize', suRidimensiona); parti?.barra.remove(); },
  };
}
