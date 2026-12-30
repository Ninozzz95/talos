// Funzione 029 (18/12/2026): the controller of the flows card. It follows ONE program run (the `programma.runId` the server
// puts on every child snapshot), folds the root's `talos.agenti` events, renders card + «⋯» menu + right panel + phone sheet,
// and sends the two run commands through the graph client: «Stop» → cancel, «Close now» → close-now.
// Hermes run_agent.py:992 (close → _close_active_children(soft=False)) and Codex thread_manager.rs:1840 (shutdown_all_threads_bounded):
// the person can cut the wait short; the outcome is the server's, the card only shows it.
import { unisciEvento, modelloCarta, esitoDalTesto, runFinito, ATTESA_CHIUSURA_MS } from './modello.js';
import { cartaPC, cartaTelefono, menu, pannello, segnapostoGrafo } from './vista.js';
import { t, tn } from '../lingua.js';

/** Card action → server command of the run. */
const escTesto = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const COMANDO_DELL_AZIONE = Object.freeze({ ferma: 'cancel', chiudiSubito: 'close-now' });

/**
 * Card 029 round 4 (live test 18/12: cancel answered 500 and the card said «Stopping» anyway; close-now answered {closed:0} and
 * the card kept counting down): the card reads the server's REAL answer. Returns the warning to show, or null.
 */
export function avvisoDelComando(azione, r) {
  if (azione === 'ferma') {
    if (r?.ok) return null;
    if (r?.ambiguo) return { chiave: 'fermaIncerta' };
    if (r?.code === 'WORKFLOW_RUN_STATE_CONFLICT') return { chiave: 'giaFinito' };
    return { chiave: 'fermaFallita', codice: r?.code ?? r?.status ?? '?' };
  }
  if (r?.ok) {
    const n = Number(r.dati?.closed);
    if (!Number.isFinite(n)) return null;
    return n === 0 ? { chiave: 'nienteDaChiudere', tono: 'status' } : { chiave: 'chiusiOra', plurale: true, n, tono: 'status' };
  }
  return r?.ambiguo ? { chiave: 'chiudiIncerta' } : { chiave: 'chiudiNonAndata' };
}

/** The run a `workflow_run` start result talks about (`{ runId, stato: 'avviato', … }`, also when shortened), or null. */
function runDellAvvio(testo) {
  if (typeof testo !== 'string' || !/"stato"\s*:\s*"avviato"/.test(testo)) return null;
  return runNelTesto(testo);
}
const runNelTesto = (testo) => (typeof testo === 'string' ? /"runId"\s*:\s*"([^"]+)"/.exec(testo)?.[1] ?? null : null);

const runDelValore = (v) => (typeof v?.agent?.programma?.runId === 'string' ? v.agent.programma.runId : null);

/**
 * One card per program run. `client` is the graph client of the root session (creaClientGrafo); `onApriPannello(scheda)` opens
 * the right panel on the PC. On the phone «Open graph» opens a full sheet inside the card instead.
 */
export function creaCartaFlussi({
  runId, client, telefono = false, titolo = '', stima = null, avviataAlle = null,
  adesso = () => Date.now(), uuid = undefined, onApriPannello = null, onCambio = null,
  // the EXISTING workflow graph: app.js passes (nodo, { runId, orientamento, posto }) => montaGrafoWorkflow(...) (judge 18/12 10:52)
  montaGrafo = null,
} = {}) {
  const st = { aiutanti: new Map(), panoramica: null, fermataAlle: null, avviso: null, esito: null, ordine: 0, menu: false, foglio: false, scheda: 'aiutanti' };
  const cambiato = () => { if (typeof onCambio === 'function') onCambio(); };
  const modello = () => modelloCarta({
    panoramica: st.panoramica, aiutanti: st.aiutanti, stima, fermataAlle: st.fermataAlle, ora: adesso(), esito: st.esito, avviataAlle,
  });

  function riceviAgenti(valore) {
    if (runDelValore(valore) !== runId) return false;
    // round 4 (live 18/12, «0,00 $ of —»): the run's cap, most agents and start come with the child snapshot (server), also after a reload
    const p = valore.agent.programma;
    if (stima === null && Number.isFinite(p.tettoRunUsd) && p.tettoRunUsd > 0) stima = { costoStimato: { maxUsd: p.tettoRunUsd }, agentiMax: p.agentiMax };
    if (!Number.isFinite(avviataAlle) && Number.isFinite(p.avviataAlle)) avviataAlle = p.avviataAlle;
    unisciEvento(st.aiutanti, { type: 'CUSTOM', name: 'talos.agenti', value: valore }, { runId, ordine: st.ordine++ });
    cambiato();
    return true;
  }

  /** Sends the command and applies the server's answer: «Stopping» only after the server took the Stop; «Close now» taken ends the wait. */
  async function comanda(azione) {
    st.menu = false; st.avviso = null; cambiato();
    let r;
    try { r = await client.comando({ tipo: 'run', runId }, COMANDO_DELL_AZIONE[azione], uuid ? { uuid } : {}); }
    catch { r = { ok: false, ambiguo: true }; }
    if (r?.ok && azione === 'ferma' && !Number.isFinite(st.fermataAlle)) st.fermataAlle = adesso();
    if (r?.ok && azione === 'chiudiSubito') st.fermataAlle = Math.min(Number.isFinite(st.fermataAlle) ? st.fermataAlle : Infinity, adesso() - ATTESA_CHIUSURA_MS);
    st.avviso = avvisoDelComando(azione, r);
    cambiato();
    return r;
  }

  function azione(nome, dati = {}) {
    switch (nome) {
      case 'ferma':
      case 'chiudiSubito':
        return comanda(nome);
      case 'menu': st.menu = !st.menu; break;
      case 'annulla': st.menu = false; break;
      case 'apriGrafo':
        st.menu = false;
        if (telefono) st.foglio = true;
        else { st.scheda = 'grafo'; onApriPannello?.('grafo'); }
        break;
      case 'apriPannello':
      case 'espandi':
        st.menu = false; st.scheda = 'aiutanti';
        if (!telefono) onApriPannello?.('aiutanti');
        break;
      case 'chiudiFoglio': st.foglio = false; break;
      case 'scheda': if (dati.scheda === 'grafo' || dati.scheda === 'aiutanti') st.scheda = dati.scheda; break;
      default: return null;
    }
    cambiato();
    return null;
  }

  /* one live graph per place (pannello | foglio | pagina): the node survives the card's redraws, so pan, zoom and selection stay */
  const grafiVivi = new Map();
  const spegni = (istanza) => {
    if (istanza && typeof istanza.then === 'function') istanza.then((g) => g?.distruggi?.(), () => {});
    else istanza?.distruggi?.();
  };
  function lasciaGrafo(posto) {
    const g = grafiVivi.get(posto);
    if (!g) return;
    grafiVivi.delete(posto);
    spegni(g.istanza);
  }
  /** Swaps every graph placeholder under `radice` for its live node; the places in `posti` that are gone lose their graph. */
  function innestaGrafi(radice, posti) {
    const visti = new Set();
    for (const segnaposto of radice?.querySelectorAll?.('.cf-grafo-host') ?? []) {
      const { posto, orientamento } = segnaposto.dataset;
      visti.add(posto);
      let g = grafiVivi.get(posto);
      if (g && g.orientamento !== orientamento) { lasciaGrafo(posto); g = null; }
      if (!g) {
        if (typeof montaGrafo !== 'function') continue;
        const nodo = radice.ownerDocument.createElement('div');
        nodo.className = 'cf-grafo-vivo';
        g = { nodo, orientamento, istanza: null };
        grafiVivi.set(posto, g);
        segnaposto.replaceWith(nodo);
        g.istanza = montaGrafo(nodo, { runId, orientamento, posto });
        continue;
      }
      segnaposto.replaceWith(g.nodo);
    }
    for (const posto of posti ?? []) if (!visti.has(posto)) lasciaGrafo(posto);
  }

  function html() {
    const m = modello();
    const carta = telefono ? cartaTelefono(m, { titolo }) : cartaPC(m, { titolo });
    const aperto = st.menu ? menu(m, { telefono }) : '';
    // the phone's full sheet: the graph top to bottom, like the panel
    const foglio = telefono && st.foglio
      ? `<div class="cf-foglio-grafo" role="dialog" aria-modal="true"><button type="button" class="cf-icon-btn" data-azione="chiudiFoglio" aria-label="${t('flussi.azione.annulla')}">×</button>${segnapostoGrafo('foglio', 'verticale')}</div>`
      : '';
    const a = st.avviso;
    const avviso = a ? `<p class="cf-avviso" role="${a.tono === 'status' ? 'status' : 'alert'}">${escTesto(a.plurale ? tn(`flussi.avviso.${a.chiave}One`, `flussi.avviso.${a.chiave}Many`, a.n) : t(`flussi.avviso.${a.chiave}`, { n: a.n, codice: a.codice }))}</p>` : '';
    return `${carta}${avviso}${aperto}${foglio}`;
  }

  return {
    runId,
    modello,
    riceviAgenti,
    /** A helper's own journal event (provider spend, RunError) with that helper's id. */
    riceviDelFiglio(childId, evento) { unisciEvento(st.aiutanti, evento, { childId, runId }); cambiato(); },
    /** The Workflow outcome text the root received. */
    riceviEsito(testo) { const e = esitoDalTesto(testo, runId); if (e) { st.esito = e; cambiato(); } return e !== null; },
    /** Changes when a helper appears or ends: the moment to read the run's state again. */
    firma: () => [...st.aiutanti.values()].map((a) => `${a.childId}:${a.agente?.conclusa === true || a.agente?.interrotta === true}`).join('|'),
    impostaPanoramica(p) { if (p && (p.runId === undefined || p.runId === runId)) { st.panoramica = p; cambiato(); } },
    azione,
    html,
    /** The right panel (PC): tabs «Helpers» and «Graph», the graph top to bottom. */
    htmlPannello: () => pannello(modello(), { scheda: st.scheda, titolo }),
    /** The full PC page: the graph left to right. */
    htmlPagina: () => segnapostoGrafo('pagina', 'orizzontale'),
    innestaGrafi,
    lasciaGrafo,
    /** Session change or card gone: every live graph of this card is destroyed. */
    spegniGrafi() { for (const posto of [...grafiVivi.keys()]) lasciaGrafo(posto); },
  };
}

/** Routes a `talos.agenti` value to the card of its program run, creating it on first sight; children with no program → null. */
export function instradaAgenti(carte, valore, crea) {
  const runId = runDelValore(valore);
  if (runId === null) return null;
  let carta = carte.get(runId);
  if (!carta) { carta = crea(runId); carte.set(runId, carta); }
  carta.riceviAgenti(valore);
  return carta;
}

/**
 * The host of the card's panel: right before the VISIBLE Agents section and outside it, because that section redraws itself with
 * replaceChildren (pannello/comune.js) and would wipe it. carta-flussi.css hides it whenever the section is hidden.
 */
export function hostDelPannello(sezione) {
  if (!sezione?.parentElement) return null;
  const prima = sezione.previousElementSibling;
  if (prima?.classList.contains('cf-panel-host')) return prima;
  const host = sezione.ownerDocument.createElement('div');
  host.className = 'cf-panel-host';
  sezione.before(host);
  return host;
}

/**
 * The mounting in the app: one card per program run, put in the chat (`nellaChat`) on its first `talos.agenti` event.
 * PC: «Open graph» / «Show helpers» open the right panel (`apriPannello(scheda)`) and draw the card's panel into `hostPannello()`
 * (tabs Helpers and Graph, graph top to bottom). Phone: the card's own full sheet. `azzera()` on a session change.
 */
export function montaCarteFlussi({
  client, telefono = false, creaHost, nellaChat, hostPannello = () => null, apriPannello = () => {},
  pianifica = (f) => f(), opzioni = {}, montaGrafo = null,
} = {}) {
  let carte = new Map();
  const collegamenti = new Map();
  let nelPannello = null;
  let pannelloCollegato = null;
  let disegnataNelPannello = null;
  // what a reload hands over in any order: the place of a run (its replayed start), its helpers (the list), its outcome text
  const luoghi = new Map();
  const inAttesa = new Map();
  const esiti = new Map();
  const lette = new Map();

  // the panel's own clicks: tabs and zoom act on the card shown there
  const alClicDelPannello = (e) => {
    const b = e.target?.closest?.('[data-azione]');
    if (!b || !pannelloCollegato?.contains(b) || !nelPannello || b.closest?.('.cf-grafo-vivo')) return; // the graph's own buttons are its own
    nelPannello.azione(b.dataset.azione, { scheda: b.dataset.scheda });
    disegnaPannello();
  };

  function disegnaPannello() {
    const host = hostPannello();
    if (!host || !nelPannello) return;
    if (disegnataNelPannello && disegnataNelPannello !== nelPannello) disegnataNelPannello.lasciaGrafo('pannello');
    disegnataNelPannello = nelPannello;
    if (pannelloCollegato !== host) {
      pannelloCollegato?.removeEventListener('click', alClicDelPannello);
      host.addEventListener('click', alClicDelPannello);
      pannelloCollegato = host;
    }
    host.dataset.runId = nelPannello.runId;
    host.innerHTML = nelPannello.htmlPannello();
    nelPannello.innestaGrafi(host, ['pannello']);
  }

  function crea(runId) {
    const posto = luoghi.get(runId);
    const host = posto ?? creaHost(runId);
    const carta = creaCartaFlussi({
      runId, client, telefono, montaGrafo, ...opzioni,
      onApriPannello: (scheda) => { nelPannello = carta; apriPannello(scheda); disegnaPannello(); },
      onCambio: () => pianifica(() => {
        collegamenti.get(runId)?.aggiorna();
        if (nelPannello === carta) disegnaPannello();
      }),
    });
    if (!posto) { luoghi.set(runId, host); nellaChat(host); }
    collegamenti.set(runId, collegaCarta(host, carta));
    if (esiti.has(runId)) { carta.riceviEsito(esiti.get(runId)); esiti.delete(runId); }
    return carta;
  }

  /** The helpers held for `runId` go into its card (created here, at its place). */
  function consegna(runId) {
    const tenuti = inAttesa.get(runId);
    if (!tenuti) return;
    inAttesa.delete(runId);
    for (const valore of tenuti.values()) instradaAgenti(carte, valore, crea);
    void leggiStato(runId);
  }

  /** The run's real state, from its overview: read when the listed helpers change, never again once the run is over. */
  async function leggiStato(runId) {
    const carta = carte.get(runId);
    if (!carta || typeof client?.panoramica !== 'function') return;
    const firma = carta.firma();
    const prima = lette.get(runId);
    if (prima && (prima.finita || prima.firma === firma)) return;
    const lettura = { firma, finita: false };
    lette.set(runId, lettura);
    const ultima = () => lette.get(runId) === lettura; // two readings may cross: only the last one asked counts (F0210-V-11)
    try {
      const stato = (await client.panoramica({ tipo: 'run', runId }))?.data;
      if (!ultima()) return;
      lettura.finita = runFinito(stato);
      carta.impostaPanoramica(stato);
    } catch { if (ultima()) lette.delete(runId); } // the next list tries again
  }

  /** Nothing of these cards stays in the right panel: its clicks, its text, the live graphs. */
  function lasciaPannello() {
    for (const c of carte.values()) c.spegniGrafi();
    if (pannelloCollegato) { pannelloCollegato.removeEventListener('click', alClicDelPannello); pannelloCollegato.innerHTML = ''; }
    pannelloCollegato = null;
    disegnataNelPannello = null;
    nelPannello = null;
  }

  return {
    /**
     * A `talos.agenti` value. `daElenco`: it comes from the server's list of helpers (after a reload), which has no place in the chat:
     * without a card or a place it is held until the history shows the run's start, never put on top of the chat.
     */
    riceviAgenti(valore, { daElenco = false } = {}) {
      const runId = runDelValore(valore);
      if (runId === null) return null;
      if (daElenco && !carte.has(runId) && !luoghi.has(runId)) {
        if (!inAttesa.has(runId)) inAttesa.set(runId, new Map());
        inAttesa.get(runId).set(valore.childId, valore);
        return null;
      }
      consegna(runId);
      const carta = instradaAgenti(carte, valore, crea);
      if (daElenco) void leggiStato(runId);
      return carta;
    },
    /** The start result of workflow_run, live or replayed: the card's place in the chat is right there. */
    riceviAvvio(testo) {
      const runId = runDellAvvio(testo);
      if (runId === null) return false;
      let host = luoghi.get(runId);
      if (!host) { host = creaHost(runId); luoghi.set(runId, host); nellaChat(host); }
      else if (host.isConnected === false) nellaChat(host);
      consegna(runId);
      return true;
    },
    carta: (runId) => carte.get(runId) ?? null,
    /** The Workflow outcome text the root received (workflow_run result): only the card of that run takes it. */
    riceviEsito(testo) {
      const runId = runNelTesto(testo);
      if (runId === null || esitoDalTesto(testo, runId) === null) return false;
      const carta = carte.get(runId);
      if (carta) return carta.riceviEsito(testo);
      esiti.set(runId, testo); // replayed before the helpers were listed: the card takes it when it appears
      return true;
    },
    /**
     * The chat is put aside as it is (a ready chat): the cards stay wired to their nodes and travel with them; what they drew
     * outside the chat (panel, sheets, live graphs) goes away. Returns these same cards, for `ripristina`.
     */
    parcheggia() {
      for (const [runId, carta] of carte) {
        carta.azione('annulla'); // the open menu or question
        carta.azione('chiudiFoglio');
        collegamenti.get(runId).aggiorna(); // now, not at the next frame: the phone's sheet lives in <body>
      }
      lasciaPannello();
      return this;
    },
    /** The chat is back on screen: the runs that were not over are read again, whatever happened meanwhile. */
    ripristina() {
      for (const runId of carte.keys()) {
        collegamenti.get(runId).aggiorna();
        if (!lette.get(runId)?.finita) lette.delete(runId);
        void leggiStato(runId);
      }
    },
    azzera() {
      for (const c of collegamenti.values()) c.smonta();
      lasciaPannello();
      for (const m of [collegamenti, luoghi, inAttesa, esiti, lette]) m.clear();
      carte = new Map();
    },
  };
}

/** Wires a host element: renders and delegates clicks on `[data-azione]` (with `data-scheda` for tabs). Returns { aggiorna, smonta }. */
export function collegaCarta(host, carta) {
  const velo = creaVelo(host, carta, (e) => alClic(e), () => aggiorna());
  const aggiorna = () => {
    const inFuoco = host.ownerDocument?.activeElement;
    const eraSulMenu = inFuoco?.dataset?.azione === 'menu' && host.contains(inFuoco); // a redraw does not take the focus away
    host.innerHTML = carta.html();
    if (velo.disegna()) return;
    carta.innestaGrafi?.(host, ['foglio']);
    if (eraSulMenu) host.querySelector('[data-azione="menu"]')?.focus();
  };
  const alClic = (e) => {
    const b = e.target?.closest?.('[data-azione]');
    if (!b || !(host.contains(b) || velo.contiene(b)) || b.closest?.('.cf-grafo-vivo')) return;
    const r = carta.azione(b.dataset.azione, { scheda: b.dataset.scheda });
    aggiorna();
    if (r && typeof r.then === 'function') r.then(aggiorna, aggiorna);
  };
  host.addEventListener('click', alClic);
  aggiorna();
  return { aggiorna, smonta: () => { host.removeEventListener('click', alClic); velo.togli(); } };
}

/**
 * The phone's sheets («⋯» and the graph) in the product's modal layer, a child of <body>: a closed turn has content-visibility
 * (streaming-fluido.css), whose containment traps a fixed child under the composer whatever its z-index. The same sheet is not
 * written twice, so a helper that arrives does not take it from under the finger. A host with no page keeps its sheets inside.
 */
function creaVelo(host, carta, alClic, aggiorna) {
  const pagina = host.ownerDocument;
  let nodo = null;
  let scritto = '';
  const chiudi = (e) => { e.stopPropagation(); carta.azione('annulla'); carta.azione('chiudiFoglio'); aggiorna(); };
  const alTasto = (e) => {
    if (e.key === 'Escape') { chiudi(e); return; }
    if (e.key !== 'Tab') return;
    const voci = [...nodo.querySelectorAll('button:not([disabled])')]; // modal: Tab goes round inside the sheet
    const orlo = e.shiftKey ? voci[0] : voci.at(-1);
    if (!nodo.contains(pagina.activeElement) || pagina.activeElement === orlo) { e.preventDefault(); (e.shiftKey ? voci.at(-1) : voci[0])?.focus(); }
  };
  function togli() {
    if (!nodo) return;
    pagina.removeEventListener('keydown', alTasto, true);
    nodo.remove();
    nodo = null;
    scritto = '';
  }
  /** Moves the open sheet out of the card just drawn; false when there is none. */
  function disegna() {
    const fogli = pagina?.body && typeof host.querySelectorAll === 'function' ? [...host.querySelectorAll('.cf-sheet, .cf-foglio-grafo')] : [];
    if (fogli.length === 0) {
      if (nodo) { togli(); host.querySelector('[data-azione="menu"]')?.focus(); }
      return false;
    }
    const testo = fogli.map((f) => f.outerHTML).join('');
    for (const f of fogli) f.remove();
    if (!nodo) {
      nodo = pagina.createElement('div');
      nodo.className = 'cf-velo overlay-layer overlay-layer--modal';
      nodo.addEventListener('click', (e) => (e.target === nodo ? chiudi(e) : alClic(e)));
      pagina.addEventListener('keydown', alTasto, true);
      pagina.body.append(nodo);
    }
    if (testo !== scritto) {
      scritto = testo;
      nodo.innerHTML = testo;
      carta.innestaGrafi?.(nodo, ['foglio']);
      nodo.querySelector('[data-azione]')?.focus();
    }
    return true;
  }
  return { disegna, togli, contiene: (n) => nodo?.contains(n) === true };
}
