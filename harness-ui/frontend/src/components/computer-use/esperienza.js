import { t } from '../lingua.js';
import { creaCentroPermessi, cornicePc } from './centro-permessi.js';
import { cartaDelCompito } from './carte.js';
import { chatPagamento,pagamentoValido } from './scontrino.js';

const tr = (k, args) => t('computer.' + k, args);
function api(fetchFn) {
  return async (path, body) => {
    const response = await fetchFn('/api/v1/computer-use/' + path, {
      method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error('Computer use unavailable');
    return (await response.json()).data;
  };
}

function sessioni(doc) {
  return Array.from(doc.querySelectorAll('#sessionList [data-real-session-id]'), nodo => ({
    id: nodo.dataset.realSessionId, title: nodo.querySelector('.talos-session-item__title')?.textContent,
    corrente: nodo.getAttribute('aria-current') === 'true', apri: () => nodo.click(),
  })).filter(v => v.title);
}

function vai(doc, nome) {
  if (typeof nome === 'object') { nome.apri(); return; }
  const route = nome === 'history' ? 'board' : nome === 'phone' || nome === 'install' ? 'impostazioni' : 'chat';
  // Le viste sono gestite dal router delegato della finestra principale.
  const link = doc.createElement('button');
  link.type = 'button';
  link.hidden = true;
  link.setAttribute('data-vaia', route);
  (doc.querySelector('#schermoChat') ?? doc.body).append(link);
  link.click();
  link.remove();
  if (nome === 'model') doc.querySelector('[data-open-sheet="model"]')?.click();
  if (nome === 'phone' || nome === 'install') {
    doc.querySelector('[data-settings-tab="' + (nome === 'phone' ? 'telefoni' : 'account') + '"]')?.click();
    if (nome === 'install') doc.querySelector('[data-setting-row="aggiornamentiStato"]')?.scrollIntoView();
  }
}

function finestra(doc, leggi, quandoChiusa) {
  const d = doc.createElement('dialog');
  d.setAttribute('data-cu-approved', '');
  d.setAttribute('aria-label', tr('setup.title'));
  doc.body.append(d);
  let numero = 0, visibile = 0, tab = 0, occupata = false, avviso = null;
  let torna = null;
  const chiudi = () => {
    numero++;
    clearTimeout(avviso);
    if (d.open) d.close();
    d.remove();
  };
  d.addEventListener('close', () => { d.remove(); quandoChiusa?.(); });
  d.addEventListener('cancel', e => {
    if (!torna) return;
    e.preventDefault();
    const annulla = d.querySelector('[data-a="cancel"]');
    if (!annulla) torna();
    else if (!annulla.disabled) annulla.dispatchEvent(new Event('click', { bubbles: true }));
  });
  function messaggio(testo, errore = false) {
    d.querySelector('#alert')?.remove();
    const n = doc.createElement('div');
    n.id = 'alert';
    n.setAttribute('role', errore ? 'alert' : 'status');
    n.textContent = testo;
    d.append(n);
    clearTimeout(avviso);
    if (!errore) avviso = setTimeout(() => n.remove(), 2900);
  }
  function mostra(contenuto, device, chat = false) {
    const elenco = sessioni(doc);
    const corrente = elenco.find(x => x.corrente);
    const naviga = azione => {
      if (azione === 'tools') { void centro(); return; }
      if (azione === 'chat' && torna) { torna(); return; }
      chiudi();
      vai(doc,azione);
    };
    d.replaceChildren(cornicePc({ document: doc, contenuto, chat, sessioni: elenco, device,
      sistema: doc.defaultView?.navigator?.platform?.startsWith('Win') ? 'Windows' : '',
      titoloChat: corrente?.title ?? tr('setup.title'), naviga }));
    if (!d.open) d.showModal();
  }
  async function centro(focus) {
    const n = ++numero;
    const model = doc.querySelector('#modelLabActiveModel')?.dataset.modelloId;
    try {
      const flags = await leggi('experience');
      if (n !== numero || !d.isConnected) return;
      if (flags?.active !== true) { chiudi(); return; }
      const [stato, luoghi] = await Promise.all([
        leggi('readiness' + (model ? '?modelId=' + encodeURIComponent(model) : '')),
        tab === 1 ? leggi('remembered-places') : null,
      ]);
      if (n !== numero || !d.isConnected) return;
      if (typeof stato?.acceso !== 'boolean' || (tab && !Array.isArray(luoghi?.grants))) throw Error('Invalid readiness');
      const alAzione = async (a, v, name) => {
        if (occupata || n !== visibile || !d.isConnected) return;
        occupata = true;
        try {
          if (a === 'startChat') {
            if (torna) torna();
            else { chiudi(); vai(doc,'chat'); }
            return;
          }
          if (a === 'fix0' || a === 'model0' || a === 'model1') { chiudi(); vai(doc,'model'); return; }
          if (a === 'fix1') {
            if (doc.querySelector('[data-setting-row="aggiornamentiStato"]')) { chiudi(); vai(doc,'install'); }
            else messaggio(tr('setup.installHelp'), true);
            return;
          }
          if (a === 'on') await leggi('settings', { acceso: !stato.acceso });
          if (a === 'tab0' || a === 'tab1') tab = Number(a.slice(-1));
          if (a === 'declineChange') await leggi('control', { action: 'rejectChange', id: stato.incident.id });
          if (v) await leggi('remembered-places/remove', { id: v.id });
          if (!d.isConnected) return;
          await centro(a);
          if (v) messaggio(tr('grant.toast',{ name }));
        } catch { messaggio(tr('setup.error'),true); }
        finally { occupata = false; }
      };
      mostra(creaCentroPermessi({ document: doc, stato, tab, grants: luoghi?.grants, alAzione }), flags.device);
      visibile = n;
      if (focus) (d.querySelector('[data-a="' + focus + '"]') ?? d.querySelector('[aria-pressed="true"]'))?.focus();
    } catch {
      if (n !== numero || !d.isConnected) return;
      if (!d.open) {
        const retry = doc.createElement('button');
        retry.textContent = tr('setup.retry');
        retry.addEventListener('click', () => centro());
        mostra(retry, '');
      }
      messaggio(tr('setup.error'), true);
    }
  }
  return { centro, chiudi, chat(contenuto, device) {
    torna = () => { numero++; mostra(contenuto, device, true); };
    torna();
  } };
}

export function montaEsperienza({ documento: doc = globalThis.document, fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  const leggi = api(fetchFn);
  let pagina = null, versione = 0;
  async function aggiorna({ scheda, riga }) {
    const attuale = ++versione;
    let active = false;
    try { active = (await leggi('experience'))?.active === true; } catch { /* compatibilità col server precedente */ }
    if (versione !== attuale || !scheda.isConnected) return;
    riga.hidden = active;
    const prima = scheda.querySelector('[data-cu-centro]');
    if (!active) { prima?.remove(); pagina?.chiudi(); return; }
    const b = prima ?? doc.createElement('button');
    b.textContent = tr('setup.center');
    if (!prima) {
      b.type = 'button';
      b.className = 'talos-button talos-button--secondary';
      b.setAttribute('data-cu-centro','');
      b.addEventListener('click', () => {
        pagina?.chiudi();
        pagina = finestra(doc,leggi);
        void pagina.centro();
      });
      scheda.append(b);
    }
  }
  return { aggiorna };
}

// La normale ricevuta e la scadenza rimangono del dock. La selezione è solo
// una bozza del browser e vale per quella domanda e quella revisione.
export function collegaConsenso({ card, question, fetchFn = globalThis.fetch?.bind(globalThis) }) {
  if (question.questions.length !== 1 || question.questions[0]?.id !== 'computer_use' || !fetchFn) return null;
  const doc = card.ownerDocument;
  const leggi = api(fetchFn);
  let finita = false, pagina = null, key = null;
  const { sessionId, requestId } = question;
  const chiudi = () => { finita = true; pagina?.chiudi(); card.hidden = false; };
  async function carica() {
    try {
      const params = new URLSearchParams({ sessionId, requestId });
      const snapshot = await leggi('supervision?' + params);
      if (finita || !snapshot || snapshot.version !== 1 || !Number.isSafeInteger(snapshot.revision)
        || snapshot.requestId !== requestId || snapshot.sessionId !== sessionId || !snapshot.runId || !snapshot.toolCallId) return;
      const { card: dati, runId, toolCallId, revision } = snapshot;
      if (snapshot.phase === 'payment' && pagamentoValido(snapshot)) {
        const flags = await leggi('experience');
        if (finita || !card.isConnected || flags?.active !== true || flags.paymentReceipt !== true) return;
        const contenuto = chatPagamento(doc,snapshot,async action => {
          if (finita || !card.isConnected) throw Error('Stale question');
          if (action === 'chatView') { doc.defaultView.open('talos-bolla:mostra-barra'); return; }
          const commandId = crypto.randomUUID();
          const r = await leggi('control',{ sessionId,runId,toolCallId,commandId,expectedRevision:revision,
            action,payload:action === 'stop' ? {} : { requestId } });
          if (r?.commandId !== commandId || r.status !== 'applied') throw Error('Stale decision');
        });
        pagina = finestra(doc,leggi,() => { card.hidden = false; });
        pagina.chat(contenuto,flags.device);
        card.hidden = true;
        return;
      }
      if (snapshot.phase !== 'consent') return;
      if (typeof dati?.blocked !== 'boolean' || !Array.isArray(dati.app) || !Array.isArray(dati.domini)
        || typeof dati.testo !== 'string' || (!dati.blocked && typeof dati.model?.local !== 'boolean')) return;
      const flags = await leggi('experience');
      if (finita || !card.isConnected || flags?.active !== true) return;
      key = 'talos.cu.scope.v1:' + JSON.stringify([sessionId,requestId,revision]);
      let scope = 'once';
      try { scope = doc.defaultView.sessionStorage.getItem(key) ?? scope; } catch { /* memoria disabilitata */ }
      const alCambio = value => { try { doc.defaultView.sessionStorage.setItem(key,value); } catch { /* solo in memoria */ } };
      const alAzione = async action => {
        if (finita || !card.isConnected) throw Error('Stale question');
        if (action === 'go0') { await pagina.centro(); return; }
        await leggi('control', { sessionId, runId, toolCallId, expectedRevision: revision, commandId: crypto.randomUUID(),
          action, payload: { requestId } });
      };
      const contenuto = cartaDelCompito(dati, { document: doc, approvata: true, scope, alCambio, alAzione });
      pagina = finestra(doc,leggi, () => { card.hidden = false; });
      pagina.chat(contenuto,flags.device);
      card.hidden = true;
    } catch { pagina?.chiudi(); card.hidden = false; }
  }
  void carica();
  return { distruggi: chiudi, risolta() {
    chiudi();
    try { if (key) doc.defaultView.sessionStorage.removeItem(key); } catch { /* memoria disabilitata */ }
  } };
}
