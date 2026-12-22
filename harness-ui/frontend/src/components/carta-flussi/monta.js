// Funzione 029 (18/12/2026): the controller of the flows card. It follows ONE program run (the `programma.runId` the server
// puts on every child snapshot), folds the root's `talos.agenti` events, renders card + «⋯» menu + right panel + phone sheet,
// and sends the two run commands through the graph client: «Stop» → cancel, «Close now» → close-now.
// Hermes run_agent.py:992 (close → _close_active_children(soft=False)) and Codex thread_manager.rs:1840 (shutdown_all_threads_bounded):
// the person can cut the wait short; the outcome is the server's, the card only shows it.
import { unisciEvento, modelloCarta, esitoDalTesto, ATTESA_CHIUSURA_MS } from './modello.js';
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

  function disegnaPannello() {
    const host = hostPannello();
    if (!host || !nelPannello) return;
    if (disegnataNelPannello && disegnataNelPannello !== nelPannello) disegnataNelPannello.lasciaGrafo('pannello');
    disegnataNelPannello = nelPannello;
    if (pannelloCollegato !== host) {
      // the panel's own clicks: tabs and zoom act on the card shown there
      host.addEventListener('click', (e) => {
        const b = e.target?.closest?.('[data-azione]');
        if (!b || !host.contains(b) || !nelPannello || b.closest?.('.cf-grafo-vivo')) return; // the graph's own buttons are its own
        nelPannello.azione(b.dataset.azione, { scheda: b.dataset.scheda });
        disegnaPannello();
      });
      pannelloCollegato = host;
    }
    host.dataset.runId = nelPannello.runId;
    host.innerHTML = nelPannello.htmlPannello();
    nelPannello.innestaGrafi(host, ['pannello']);
  }

  function crea(runId) {
    const host = creaHost(runId);
    const carta = creaCartaFlussi({
      runId, client, telefono, montaGrafo, ...opzioni,
      onApriPannello: (scheda) => { nelPannello = carta; apriPannello(scheda); disegnaPannello(); },
      onCambio: () => pianifica(() => {
        collegamenti.get(runId)?.aggiorna();
        if (nelPannello === carta) disegnaPannello();
      }),
    });
    nellaChat(host);
    collegamenti.set(runId, collegaCarta(host, carta));
    return carta;
  }

  return {
    riceviAgenti: (valore) => instradaAgenti(carte, valore, crea),
    carta: (runId) => carte.get(runId) ?? null,
    /** The Workflow outcome text the root received (workflow_run result): only the card of that run takes it. */
    riceviEsito(testo) { let presa = false; for (const c of carte.values()) presa = c.riceviEsito(testo) || presa; return presa; },
    azzera() {
      for (const c of collegamenti.values()) c.smonta();
      for (const c of carte.values()) c.spegniGrafi();
      disegnataNelPannello = null;
      collegamenti.clear();
      carte = new Map();
      nelPannello = null;
    },
  };
}

/** Wires a host element: renders and delegates clicks on `[data-azione]` (with `data-scheda` for tabs). Returns { aggiorna, smonta }. */
export function collegaCarta(host, carta) {
  const aggiorna = () => { host.innerHTML = carta.html(); carta.innestaGrafi?.(host, ['foglio']); };
  const alClic = (e) => {
    const b = e.target?.closest?.('[data-azione]');
    if (!b || !host.contains(b) || b.closest?.('.cf-grafo-vivo')) return;
    const r = carta.azione(b.dataset.azione, { scheda: b.dataset.scheda });
    aggiorna();
    if (r && typeof r.then === 'function') r.then(aggiorna, aggiorna);
  };
  host.addEventListener('click', alClic);
  aggiorna();
  return { aggiorna, smonta: () => host.removeEventListener('click', alClic) };
}
