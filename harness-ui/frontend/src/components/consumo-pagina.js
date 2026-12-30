/*
 * La pagina «Consumo» della Bacheca (029, fase 1b, parte 2, owner 16/12/2026): `#/board/consumo`, bozzetto approvato
 * `giudice/bozzetti/consumo-sessione/consumo-C-pagina-board.html`, alla lettera. È la terza vista dello stesso consumo, dopo
 * la riga nel piede (B) e il pannello a destra (A): usa gli stessi pezzi di `consumo-pannello.js`, a tutta larghezza.
 *
 * Lo schermo legge SOLO dalla rotta `GET /api/v1/sessions/:id/consumo` e mostra la causa di ogni rottura così come arriva:
 * non ricalcola niente. Si rilegge allo StateDelta `/usage` e a fine turno, solo mentre la pagina è aperta.
 *
 * CSP: niente `innerHTML` e niente `style` nel markup; tutti i testi dalle chiavi `consumo.*`.
 */
import { t } from './lingua.js';
import {
  vistaConsumo, eventoDiConsumo, ora, el, box, icona, riassunto, grafico, titoloCare,
  elencoConsigli, elencoPerdite, elencoCare, elencoAgenti, numeriEsatti,
} from './consumo-pannello.js';

export const ROTTA_CONSUMO = '#/board/consumo';

/** `#/board/consumo` → `{ sessione: null }`; `#/board/consumo/<id>` → `{ sessione: id }`; tutto il resto → `null`. */
export function leggiRottaConsumo(hash) {
  const h = String(hash ?? '');
  if (h === ROTTA_CONSUMO || h === `${ROTTA_CONSUMO}/`) return { sessione: null };
  if (!h.startsWith(`${ROTTA_CONSUMO}/`)) return null;
  try {
    const id = decodeURIComponent(h.slice(ROTTA_CONSUMO.length + 1));
    return { sessione: id || null };
  } catch {
    return null;
  }
}

const msDi = (iso) => { const ms = Date.parse(String(iso ?? '')); return Number.isFinite(ms) ? ms : null; };
const stessoGiorno = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
function giorno(ms) { const d = new Date(ms); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; }

/** «Pagina prezzi · oggi 14:05» / «Vecchia · il 13/12 alle 14:05» / «Pagina prezzi» (senza l'ora d'inizio). */
function etichettaSessione(s, adesso) {
  const nome = String(s?.nome ?? '').trim() || t('consumo.board.sessioneSenzaNome');
  const ms = msDi(s?.avviataAlle);
  if (ms == null) return nome;
  if (stessoGiorno(ms, adesso)) return t('consumo.board.sessioneOggi', { nome, ora: ora(ms) });
  return t('consumo.board.sessioneGiorno', { nome, giorno: giorno(ms), ora: ora(ms) });
}

function carta(doc, id, larghezza, titolo, conta, spiega, figli) {
  const c = box(doc, 'section', `carta ${larghezza}`);
  c.setAttribute('data-carta', id);
  if (titolo != null) {
    const h2 = el(doc, 'h2', null, titolo);
    if (conta !== '') h2.append(' ', el(doc, 'span', 'conta', conta));
    c.append(h2);
  }
  if (spiega) c.append(el(doc, 'p', 'spiega', spiega));
  c.append(...figli);
  return c;
}

/**
 * La pagina. `sessioni()` sono le voci della Bacheca (`{ sessionId, nome, avviataAlle, … }`), `sessioneCorrente()` la sessione
 * aperta nella chat (`{ id, nome }` o l'id). `vai(id)` cambia la rotta, `apriChat(voce)` porta alla chat di quella sessione.
 */
export function creaPaginaConsumo({
  documento, schermo, radice, leggi, sessioni = () => [], sessioneCorrente = () => null,
  apriChat = () => {}, vai = () => {}, timer = globalThis, attesaMs = 400, opzioniVista = {}, adesso = () => Date.now(),
  chatNuova = () => false,
}) {
  let aperta = false;
  let sessione = null;
  let rapporto = null;
  let vista = null;
  let errore = false;
  let caricamento = false;
  let attesa = null;
  let generazione = 0;
  let menuAperto = false;
  let nuova = false;

  const corrente = () => {
    const c = sessioneCorrente();
    if (!c) return null;
    return typeof c === 'string' ? { id: c, nome: '' } : (c.id ? c : null);
  };
  const elenco = () => [...(sessioni() ?? [])].filter((s) => s && typeof s.sessionId === 'string')
    .sort((a, b) => (msDi(b.avviataAlle) ?? 0) - (msDi(a.avviataAlle) ?? 0));
  function voceDi(id) {
    if (!id) return null;
    const v = elenco().find((s) => s.sessionId === id);
    if (v) return v;
    const c = corrente();
    return c?.id === id ? { sessionId: id, nome: c.nome } : { sessionId: id };
  }

  function testa(doc) {
    const d = box(doc, 'div', 'testa');
    const h1 = el(doc, 'h1', null, t('consumo.titolo'));
    h1.setAttribute('tabindex', '-1');
    d.append(h1);
    const voce = voceDi(sessione) ?? (nuova && elenco().length ? { sessionId: '', nome: t('consumo.board.sessioneNuova') } : null);
    if (!voce) return d;
    const scelta = box(doc, 'span', 'scelta');
    const scegli = box(doc, 'button', 'scegli');
    scegli.setAttribute('type', 'button');
    scegli.setAttribute('title', t('consumo.board.scegli'));
    scegli.setAttribute('aria-haspopup', 'menu');
    scegli.setAttribute('aria-expanded', 'false');
    scegli.setAttribute('data-consumo-scegli', '');
    scegli.append(icona(doc, 'i-chat'), el(doc, 'span', 'nome', etichettaSessione(voce, adesso())), icona(doc, 'i-chev', 'freccia'));
    const menu = box(doc, 'div', 'menu-sessioni');
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', t('consumo.board.menuAria'));
    menu.hidden = true;
    scelta.append(scegli, menu);
    const apri = box(doc, 'button', 'btn');
    apri.setAttribute('type', 'button');
    apri.setAttribute('data-consumo-apri-chat', '');
    apri.append(icona(doc, 'i-chat'), ` ${t('consumo.board.apriChat')}`);
    d.append(scelta, box(doc, 'span', 'spazio'), apri);
    return d;
  }

  function disegna() {
    if (!radice) return;
    const doc = radice.ownerDocument;
    const esattiAperti = Boolean(radice.querySelector('details[data-sez="esatti"]')?.open);
    menuAperto = false;
    const pezzi = [el(doc, 'div', 'briciole', t('consumo.board.briciole')), testa(doc)];
    if (!sessione) {
      pezzi.push(el(doc, 'p', 'spiega', t(nuova ? 'consumo.board.sessioneNuovaVuota' : 'consumo.board.nessunaSessione')));
    } else if (!vista) {
      const msg = el(doc, 'p', 'spiega', errore ? t('consumo.pannello.errore') : t('consumo.board.caricamento'));
      msg.setAttribute('role', 'status');
      pezzi.push(msg);
    } else {
      const v = vista;
      const fascia = box(doc, 'div', 'fascia');
      fascia.append(riassunto(doc, v, { aCapo: true }), box(doc, 'span', 'spazio'),
        el(doc, 'span', 'dopo', v.costo ? `${v.richieste} · ${t('consumo.dopo.costo', { costo: v.costo })}` : v.richieste));
      const griglia = v.nienteNumeri ? el(doc, 'p', 'spiega', t('consumo.pannello.senzaMisura')) : box(doc, 'div', 'griglia');
      if (!v.nienteNumeri) griglia.append(
        carta(doc, 'tempo', 'w4', t('consumo.sez.tempo'), '', t('consumo.board.tempoSpiega'), [grafico(doc, v, { w: 720, h: 190 })]),
        carta(doc, 'consigli', 'w2', t('consumo.sez.consigli'), v.consigli.length || '', t('consumo.board.consigliSpiega'), elencoConsigli(doc, v)),
        carta(doc, 'perdite', 'w2', t('consumo.sez.perdite'), v.perdite.length, t('consumo.board.perditeSpiega'), elencoPerdite(doc, v)),
        carta(doc, 'care', 'w2', titoloCare(v), '', t('consumo.board.careSpiega'), [elencoCare(doc, v)]),
        carta(doc, 'agenti', 'w2', t('consumo.sez.agenti'), v.agenti.length, null, elencoAgenti(doc, v)),
        carta(doc, 'esatti', 'w6', null, '', null, [numeriEsatti(doc, v, esattiAperti)]),
      );
      pezzi.push(fascia, griglia);
    }
    radice.replaceChildren(...pezzi);
    if (caricamento && !vista) radice.setAttribute('aria-busy', 'true');
    else radice.removeAttribute('aria-busy');
  }

  async function ricarica() {
    if (attesa) { timer.clearTimeout(attesa); attesa = null; }
    const id = sessione;
    const mia = ++generazione;
    if (!id || !aperta) return null;
    caricamento = true;
    try {
      const r = await leggi(id);
      if (mia !== generazione || id !== sessione) return null;
      rapporto = r;
      vista = vistaConsumo(r, opzioniVista);
      errore = !vista;
    } catch {
      if (mia !== generazione || id !== sessione) return null;
      errore = true;
    }
    caricamento = false;
    disegna();
    return vista;
  }
  function programma() {
    if (!sessione || !aperta) return;
    if (attesa) timer.clearTimeout(attesa);
    attesa = timer.setTimeout(() => { attesa = null; ricarica(); }, attesaMs);
  }

  /**
   * Apre la pagina sulla sessione `id`; senza, sulla sessione aperta nella chat, poi sulla più recente della Bacheca. Con una
   * conversazione nuova ancora in attesa nella chat, lo stato vuoto di quella, mai i numeri della sessione precedente.
   */
  function apri(id) {
    nuova = !id && !corrente()?.id && Boolean(chatNuova());
    const scelta = id || corrente()?.id || (nuova ? null : elenco()[0]?.sessionId) || null;
    if (scelta !== sessione) { rapporto = null; vista = null; errore = false; }
    sessione = scelta;
    aperta = true;
    if (radice) radice.hidden = false;
    schermo?.setAttribute('data-consumo', 'aperta');
    disegna();
    radice?.querySelector('h1')?.focus?.();
    return ricarica();
  }
  function chiudi() {
    if (attesa) { timer.clearTimeout(attesa); attesa = null; }
    generazione++;
    aperta = false;
    menuAperto = false;
    if (radice) radice.hidden = true;
    schermo?.removeAttribute('data-consumo');
  }

  /* ── Il menu delle sessioni ── */
  const scegliBtn = () => radice?.querySelector('[data-consumo-scegli]');
  const menuEl = () => radice?.querySelector('[role="menu"]');
  const voci = () => menuEl()?.querySelectorAll('[role="menuitem"]') ?? [];
  function apriMenu() {
    const menu = menuEl();
    if (!menu) return;
    const doc = radice.ownerDocument;
    const ora0 = adesso();
    menu.replaceChildren(...elenco().map((s) => {
      const b = el(doc, 'button', 'voce', etichettaSessione(s, ora0));
      b.setAttribute('type', 'button');
      b.setAttribute('role', 'menuitem');
      b.setAttribute('data-sessione', s.sessionId);
      if (s.sessionId === sessione) b.setAttribute('aria-current', 'true');
      return b;
    }));
    menu.hidden = false;
    menuAperto = true;
    scegliBtn()?.setAttribute('aria-expanded', 'true');
    const tutte = voci();
    (tutte.find((b) => b.getAttribute('aria-current') === 'true') ?? tutte[0])?.focus?.();
  }
  function chiudiMenu({ fuoco = false } = {}) {
    const menu = menuEl();
    if (menu) menu.hidden = true;
    menuAperto = false;
    scegliBtn()?.setAttribute('aria-expanded', 'false');
    if (fuoco) scegliBtn()?.focus?.();
  }

  const alClic = (e) => {
    const bersaglio = e.target;
    const voce = bersaglio?.closest?.('[role="menuitem"]');
    if (voce) { const id = voce.getAttribute('data-sessione'); chiudiMenu(); if (id) vai(id); return; }
    if (bersaglio?.closest?.('[data-consumo-scegli]')) { if (menuAperto) chiudiMenu(); else apriMenu(); return; }
    if (bersaglio?.closest?.('[data-consumo-apri-chat]')) { const v = voceDi(sessione) ?? (nuova ? { sessionId: '' } : null); if (v) apriChat(v); }
  };
  const alClicFuori = (e) => { if (menuAperto && !e.target?.closest?.('.scelta')) chiudiMenu(); };
  const alTasto = (e) => {
    if (!aperta || !menuAperto) return;
    const tutte = voci();
    const doc = radice.ownerDocument;
    const qui = tutte.indexOf(doc.activeElement);
    let dove = null;
    if (e.key === 'Escape') { e.preventDefault?.(); e.stopPropagation?.(); chiudiMenu({ fuoco: true }); return; }
    if (e.key === 'ArrowDown') dove = qui < 0 ? 0 : (qui + 1) % tutte.length;
    else if (e.key === 'ArrowUp') dove = qui < 0 ? tutte.length - 1 : (qui - 1 + tutte.length) % tutte.length;
    else if (e.key === 'Home') dove = 0;
    else if (e.key === 'End') dove = tutte.length - 1;
    else if (e.key === 'Tab') { chiudiMenu(); return; }
    if (dove == null || !tutte.length) return;
    e.preventDefault?.();
    tutte[dove].focus?.();
  };
  radice?.addEventListener('click', alClic);
  documento?.addEventListener('click', alClicFuori);
  documento?.addEventListener('keydown', alTasto, true);

  return {
    apri, chiudi, ricarica,
    /** Ridisegna nella lingua corrente, dal rapporto già letto (nessuna lettura nuova). */
    ridisegna() { if (rapporto) { vista = vistaConsumo(rapporto, opzioniVista); errore = !vista; } if (aperta) disegna(); },
    evento(ev) { if (aperta && eventoDiConsumo(ev)) programma(); },
    get aperta() { return aperta; },
    get sessione() { return sessione; },
    get vista() { return vista; },
    distruggi() {
      if (attesa) timer.clearTimeout(attesa);
      radice?.removeEventListener('click', alClic);
      documento?.removeEventListener('click', alClicFuori);
      documento?.removeEventListener('keydown', alTasto, true);
    },
  };
}
