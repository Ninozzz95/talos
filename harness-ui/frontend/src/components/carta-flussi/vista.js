/*
 * Carta dei flussi, the view (owner 18/12/2026 09:39, mockup `bozzetto-carta-flussi-2026-12-18-grafo.html`): pure HTML strings from
 * modello.js `modelloCarta`, no DOM, so the five states are provable in node. PC: the card in chat with the phase bar (mockup cardB)
 * and the right panel with the «Helpers» and «Graph» tabs. Phone: the compact card (cardA) whose «⋯» opens a sheet with «Open the
 * graph»; the graph opens as a full sheet. The graph runs top to bottom in the panel and on the phone, left to right on a full PC
 * page. The graph is NOT drawn here: the view leaves a placeholder (segnapostoGrafo) where monta.js mounts the existing workflow
 * graph (grafo-workflow.js montaGrafoWorkflow, judge 18/12 10:52: one graph grammar only). No «Resume with a new cap».
 * Competitors: Hermes delegate.tsx:58-66 (one row per child, status + model), Codex multi_agents.rs:657-680 (tone per state).
 */
import { t, tn, linguaCorrenteDiT } from '../lingua.js';
import { tonoCarta } from './modello.js';

/* The mockup's icons (bozzetto I table, lines 565-579), copied verbatim; class cf-i for the size rules. */
const ico = (d, attr) => `<svg class="cf-i" viewBox="0 0 16 16" aria-hidden="true" ${attr}>${d}</svg>`;
const I = Object.freeze({
  check: ico('<path d="M3.5 8.5l3 3 6-7"/>', 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'),
  warn: ico('<path d="M8 2.2l6.2 11H1.8z"/><path d="M8 6.5v3.2M8 11.6v.1" stroke-linecap="round"/>', 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"'),
  dots: ico('<circle cx="3.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="12.5" cy="8" r="1.3"/>', 'fill="currentColor"'),
  right: ico('<path d="M6 3.5L10.5 8 6 12.5"/>', 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'),
  stop: ico('<rect x="3.5" y="3.5" width="9" height="9" rx="2"/>', 'fill="currentColor"'),
  people: ico('<circle cx="6" cy="5.5" r="2.3"/><path d="M1.8 13c.4-2.4 2.1-3.6 4.2-3.6s3.8 1.2 4.2 3.6"/><circle cx="11.4" cy="6" r="1.8"/><path d="M11 9.6c1.8 0 3 .9 3.3 2.9"/>', 'fill="none" stroke="currentColor" stroke-width="1.4"'),
  coin: ico('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8v6.4M10 6.3c-.4-.7-1.1-1-2-1-1.1 0-2 .6-2 1.5s.9 1.2 2 1.4 2 .6 2 1.5-.9 1.5-2 1.5c-.9 0-1.6-.3-2-1" stroke-linecap="round"/>', 'fill="none" stroke="currentColor" stroke-width="1.4"'),
  clock: ico('<circle cx="8" cy="8" r="5.8"/><path d="M8 4.8V8l2.2 1.4"/>', 'fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"'),
  ret: ico('<path d="M6 4L2.5 7.5 6 11"/><path d="M2.5 7.5H10a3.5 3.5 0 010 7H8"/>', 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'),
  graph: ico('<rect x="5.5" y="1.5" width="5" height="3.5" rx="1"/><rect x="1.5" y="11" width="5" height="3.5" rx="1"/><rect x="9.5" y="11" width="5" height="3.5" rx="1"/><path d="M8 5v3M4 11V8h8v3"/>', 'fill="none" stroke="currentColor" stroke-width="1.4"'),
});
/** A bar's fill as a stepped data-p (multiples of 5): the CSP forbids inline styles, carta-flussi.css maps each step to --p. */
export const passo = (frazione) => Math.max(0, Math.min(100, Math.round((Number.isFinite(frazione) ? frazione : 0) * 20) * 5));
const esc = (s) => String(s ?? '').replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const k = (chiave, p) => t(`flussi.${chiave}`, p), kn = (chiave, n, p) => tn(`flussi.${chiave}One`, `flussi.${chiave}Many`, n, p);

/** Money as the mockup writes it: «$0.25» in English, «0,25 $» in Italian. */
export function soldi(usd) {
  if (typeof usd !== 'number' || !Number.isFinite(usd)) return '—';
  const lingua = linguaCorrenteDiT() === 'it' ? 'it-IT' : 'en-US';
  return new Intl.NumberFormat(lingua, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: usd > 0 && usd < 0.01 ? 4 : 2 }).format(usd);
}
/** A clock m:ss. */
export function orologio(ms) {
  if (!Number.isFinite(ms)) return '—';
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The status line: the bold part and what follows, per state. */
export function rigaDiStato(m) {
  const n = m.totali.aperti, forzati = m.conti.forced ?? 0, tetto = m.conti.capped ?? 0;
  switch (m.stato) {
    case 'corso': return [kn('stato.corso', m.totali.aiutanti, { n, totale: m.totali.aiutanti }), m.totali.tetto !== null ? k('stato.corsoDopo', { tetto: soldi(m.totali.tetto) }) : ''];
    case 'tetto': return [kn('stato.tetto', Math.max(tetto, 1)), k('stato.tettoDopo')];
    case 'chiusura': return [k('stato.chiusura'), k('stato.chiusuraDopo', { s: m.secondi })];
    case 'forzato': return [k('stato.forzato'), forzati > 0 ? kn('stato.forzatoDopo', forzati) : k('stato.forzatoNessuno')];
    default: return [m.errore ? k('stato.finitoErrore') : k('stato.finito'), k('stato.finitoDopo')];
  }
}

/** The one primary action: Stop while running or at cap, Close now while stopping, nothing once ended. */
export function azionePrimaria(m) {
  if (m.stato === 'corso' || m.stato === 'tetto') return { azione: 'ferma', testo: k('azione.ferma'), tono: 'stop' };
  if (m.stato === 'chiusura') return { azione: 'chiudiSubito', testo: k('azione.chiudiSubito'), tono: 'warn' };
  return null;
}

/** The «⋯» menu and the right-click menu: the same complete list (menu ⊇ row). */
export function vociDelMenu(m, { telefono = false } = {}) {
  const voci = [];
  const p = azionePrimaria(m);
  if (p) voci.push(p);
  voci.push(telefono ? { azione: 'apriGrafo', testo: k('azione.apriGrafo') } : { azione: 'apriPannello', testo: k('azione.apriPannello') });
  if (!telefono) voci.push({ azione: 'apriGrafo', testo: k('azione.apriGrafo') });
  voci.push({ azione: 'copiaRiassunto', testo: k('azione.copiaRiassunto') });
  if (m.ritorno?.testo) voci.push({ azione: 'copiaRisultato', testo: k('azione.copiaRisultato') });
  return voci;
}

/** The card's tone: run while working, warn at cap or stopping, bad when closed by force, ok when finished well. */
export function tonoDellaCarta(m) {
  return { corso: 'run', tetto: 'warn', chiusura: 'warn', forzato: (m.conti.forced ?? 0) > 0 ? 'bad' : 'warn', finito: m.errore ? 'bad' : 'ok' }[m.stato] ?? '';
}

const glifo = (stato) => ({ working: '<span class="cf-g cf-spin" aria-hidden="true"></span>', closing: '<span class="cf-g cf-spin cf-spin--warn" aria-hidden="true"></span>',
  waiting: '<span class="cf-g cf-dot" aria-hidden="true"></span>', done: '<span class="cf-g cf-ok" aria-hidden="true">✓</span>',
  forced: '<span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"></span>', failed: '<span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"></span>' })[stato]
  ?? '<span class="cf-g cf-sq" aria-hidden="true"></span>';

const etichettaAiutante = (r, m) => (r.stato === 'closing' ? k('aiutante.closing', { s: m.secondi ?? 0 }) : k(`aiutante.${r.stato}`));

function barraTetto(r) {
  if (r.tettoUsd === null) return '';
  const pc = Math.max(0, Math.min(100, Math.round((r.spesoUsd / r.tettoUsd) * 100)));
  const tono = r.stato === 'forced' ? 'bad' : (r.stato === 'capped' || pc >= 80) ? 'warn' : r.stato === 'done' ? 'ok' : '';
  return `<span class="cf-cap" data-tone="${tono}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pc}" aria-label="${esc(k('aiutante.spesa', { speso: soldi(r.spesoUsd), tetto: soldi(r.tettoUsd) }))}" data-p="${passo(r.spesoUsd / r.tettoUsd)}"><span></span></span>`;
}

function righeAiutanti(m) {
  return m.aiutanti.map((r, i) => `<li class="cf-kid" data-child="${esc(r.childId)}" data-stato="${r.stato}" data-tone="${tonoCarta(r.stato)}">
  ${glifo(r.stato)}<span class="cf-kid__name">${esc(r.nome ?? k('aiutante.senzaNome', { n: i + 1 }))}</span>
  <span class="cf-kid__model">${esc(r.modello ?? '')}</span>
  <span class="cf-kid__spend">${esc(r.tettoUsd !== null ? k('aiutante.spesa', { speso: soldi(r.spesoUsd), tetto: soldi(r.tettoUsd) }) : soldi(r.spesoUsd))}</span>${barraTetto(r)}
  <span class="cf-kid__st" data-tone="${tonoCarta(r.stato)}">${esc(etichettaAiutante(r, m))}</span></li>`).join('');
}

/** Stopped by the person with nobody closed by force: the mockup (legend 488, glyph 608) keeps red for «closed by force» only. */
const fermataPulita = (m) => m.stato === 'forzato' && tonoDellaCarta(m) !== 'bad';

/** The glyph before the kind in the head (mockup progGlyph 622-627): ✓ finished, red square closed by force, plain square stopped, amber spinner stopping. */
function glifoCarta(m) {
  if (m.stato === 'finito') return m.errore ? '<span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"></span>' : `<span class="cf-g cf-ok" aria-hidden="true">${I.check}</span>`;
  if (fermataPulita(m)) return '<span class="cf-g cf-sq" aria-hidden="true"></span>';
  if (m.stato === 'forzato') return '<span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"></span>';
  if (m.stato === 'chiusura') return '<span class="cf-g cf-spin cf-spin--warn" aria-hidden="true"></span>';
  return '<span class="cf-g cf-spin" aria-hidden="true"></span>';
}

/** Helpers · spent · time at the top right (mockup meters 636-639): a finished program shows every helper out of the total. */
function contatori(m) {
  const n = m.stato === 'finito' ? m.totali.aiutanti : m.totali.aperti;
  const voce = (chiave, icona, valore) => `<span title="${esc(k(chiave))}">${icona}<span class="cf-sr">${esc(k(chiave))}</span>${valore}</span>`;
  return `<span class="cf-meters">${voce('metro.aiutanti', I.people, `${n}/${m.totali.aiutanti}`)}${voce('metro.speso', I.coin, esc(soldi(m.totali.speso)))}${voce('metro.tempo', I.clock, `<span>${esc(orologio(m.durataMs))}</span>`)}</span>`;
}

function testa(m, { titolo, telefono }) {
  const p = azionePrimaria(m);
  return `<div class="cf-head">
  <button type="button" class="cf-open" data-azione="${telefono ? 'espandi' : 'apriPannello'}" aria-label="${esc(k('azione.apriPannello'))}">${glifoCarta(m)}<span class="cf-kind">${esc(k('tipo'))}</span><span class="cf-title">${esc(titolo ?? '')}</span></button>
  ${contatori(m)}
  ${p ? `<button type="button" class="cf-btn cf-btn--${p.tono}" data-azione="${p.azione}">${p.tono === 'stop' ? I.stop : ''}${esc(p.testo)}</button>` : ''}
  <button type="button" class="cf-icon-btn" data-azione="menu" aria-haspopup="menu" aria-label="${esc(k('azione.altro'))}" title="${esc(k('azione.altro'))}">${I.dots}</button>
</div>`;
}

function sotto(m) {
  const [forte, resto] = rigaDiStato(m);
  const conto = m.stato === 'chiusura' ? `<div class="cf-cd" data-p="${passo((m.secondi ?? 0) / 30)}" aria-hidden="true"><span></span></div>` : '';
  return `<div class="cf-sub" data-tone="${tonoDellaCarta(m)}" role="status" aria-live="polite"><b>${esc(forte)}</b>${resto ? ` · ${esc(resto)}` : ''}</div>${conto}`;
}

function blocchoRitorno(m) {
  if (!m.ritorno) return '';
  const testo = m.ritorno.testo ? esc(m.ritorno.testo) : esc(k('ritorno.vuoto'));
  const meta = k('ritorno.totale', { costo: soldi(m.totali.speso), tempo: orologio(m.durataMs) });
  return `<div class="cf-ret" data-errore="${m.errore ? 'si' : 'no'}"><div class="cf-ret__t">${I.ret}${esc(k('ritorno.titolo'))}</div><p>${testo}</p><span class="cf-ret__meta">${esc(meta)}</span></div>`;
}

/** Finished helpers, whatever the way they ended: the fill of the one bar drawn when the server sent no phases. */
const FINITI = ['done', 'capped', 'forced', 'stopped', 'failed'];

/** The phase bars (mockup cardB 683-689): done ones full, the first open one is the current (now, halt while stopping or stopped, dead when forced), the rest to do. */
function barraFasi(m) {
  const fasi = m.fasi.length ? m.fasi : [{ nome: k('fase.aiutanti'), totale: m.aiutanti.length, finiti: m.aiutanti.filter((r) => FINITI.includes(r.stato)).length }];
  const attuale = m.stato === 'chiusura' || fermataPulita(m) ? 'halt' : m.stato === 'forzato' || (m.stato === 'finito' && m.errore) ? 'dead' : 'now';
  let corrente = false;
  return `<ol class="cf-phases" aria-label="${esc(k('dato.fase'))}">${fasi.map((f) => {
    const frazione = f.totale > 0 ? f.finiti / f.totale : 0;
    let ph = 'todo';
    if (f.totale > 0 && f.finiti >= f.totale) ph = 'done';
    else if (!corrente) { ph = attuale; corrente = true; }
    const sub = kn('fase.aiutanti', f.totale);
    return `<li data-ph="${ph}" data-p="${passo(frazione)}"><span class="cf-phases__bar" aria-hidden="true"></span><span class="cf-phases__lbl">${esc(f.nome)}</span><span class="cf-phases__sub">${esc(sub)}</span></li>`;
  }).join('')}</ol>`;
}

/** The counters under the phases (mockup cardB 686 and 690): one per state that has helpers, then spent of the program's cap. */
const ORDINE_CONTI = ['done', 'working', 'waiting', 'closing', 'stopped', 'failed', 'capped', 'forced', 'notStarted'];
function rigaConti(m) {
  const parti = ORDINE_CONTI.filter((st) => (m.conti[st] ?? 0) > 0)
    .map((st) => { const n = m.conti[st]; return `<span><b>${n}</b> ${esc(k(n === 1 ? `contoUno.${st}` : `conto.${st}`))}</span>`; });
  const speso = m.totali.tettoRun !== null && m.totali.tettoRun !== undefined
    ? `<span><b>${esc(soldi(m.totali.speso))}</b> ${esc(k('dato.di'))} ${esc(soldi(m.totali.tettoRun))}</span>`
    : `<span><b>${esc(soldi(m.totali.speso))}</b> ${esc(k('metro.speso'))}</span>`;
  return `<div class="cf-sumline">${parti.join('')}${speso}</div>`;
}

/** Pinned rows (mockup pins 660-666): a helper stopped at its cap or closed by force stays in sight; a click opens its details. */
function spilli(m) {
  const righe = m.aiutanti.filter((r) => r.stato === 'capped' || r.stato === 'forced').map((r, i) => {
    const nome = `<b>${esc(r.nome ?? k('aiutante.senzaNome', { n: i + 1 }))}</b>`;
    return r.stato === 'capped'
      ? `<button type="button" class="cf-pin" data-tone="warn" data-azione="apriPannello" data-child="${esc(r.childId)}">${I.warn}<span>${nome} ${esc(k('spillo.tetto', { tetto: soldi(r.tettoUsd) }))}</span></button>`
      : `<button type="button" class="cf-pin" data-tone="bad" data-azione="apriPannello" data-child="${esc(r.childId)}"><span class="cf-g cf-sq cf-sq--bad" aria-hidden="true"></span><span>${nome} ${esc(k('spillo.forzato'))}</span></button>`;
  });
  return righe.length ? `<div class="cf-pins">${righe.join('')}</div>` : '';
}

/** The PC card in chat (mockup cardB): head, status, phase bars, counters, pins, return block, foot. */
export function cartaPC(m, { titolo = '' } = {}) {
  return `<article class="cf-flow" data-stato="${m.stato}" data-tone="${tonoDellaCarta(m)}" data-vista="pc" aria-label="${esc(k('tipo'))}">
${testa(m, { titolo, telefono: false })}
${sotto(m)}
${barraFasi(m)}
${rigaConti(m)}
${spilli(m)}${blocchoRitorno(m)}
<div class="cf-foot"><button type="button" class="cf-btn cf-btn--accent" data-azione="apriPannello">${esc(kn('azione.mostraAiutanti', m.totali.aiutanti))}${I.right}</button><button type="button" class="cf-btn" data-azione="apriGrafo">${I.graph}${esc(k('azione.apriGrafo'))}</button></div>
</article>`;
}

/** The phone card (mockup cardA): compact, one row per helper; «⋯» opens the sheet with «Open the graph». */
export function cartaTelefono(m, { titolo = '' } = {}) {
  return `<article class="cf-flow cf-flow--mobile" data-stato="${m.stato}" data-tone="${tonoDellaCarta(m)}" data-vista="telefono">
${testa(m, { titolo, telefono: true })}
${sotto(m)}
<ul class="cf-kids">${righeAiutanti(m)}</ul>
${blocchoRitorno(m)}
</article>`;
}

/** The action sheet of the phone and the «⋯» menu of the PC: same items, buttons with role menuitem, no native controls. */
export function menu(m, { telefono = false } = {}) {
  const voci = vociDelMenu(m, { telefono });
  const corpo = voci.map((v) => `<button type="button" role="menuitem" class="cf-menu__voce" data-azione="${v.azione}">${esc(v.testo)}</button>`).join('');
  return telefono
    ? `<div class="cf-sheet" role="menu" aria-label="${esc(k('azione.altro'))}"><span class="cf-sheet__grip" aria-hidden="true"></span>${corpo}<button type="button" class="cf-menu__voce cf-menu__annulla" data-azione="annulla">${esc(k('azione.annulla'))}</button></div>`
    : `<div class="cf-menu" role="menu" aria-label="${esc(k('azione.altro'))}">${corpo}</div>`;
}

/** The right panel: two tabs, «Helpers» and «Graph» (design-system tab grammar). */
export function pannello(m, { scheda = 'aiutanti', titolo = '' } = {}) {
  // the product's underline tabs (design-system/controls.css), «Helpers 4» with its count as in the mockup
  const conto = (id) => (id === 'aiutanti' ? `<span class="cf-tab-n">${m.totali.aiutanti}</span>` : '');
  const tab = (id) => `<button type="button" role="tab" class="talos-tabs__tab" id="cf-tab-${id}" aria-selected="${scheda === id}" aria-controls="cf-pane-${id}" data-azione="scheda" data-scheda="${id}">${esc(k(`scheda.${id}`))}${conto(id)}</button>`;
  const p = azionePrimaria(m);
  const corpo = scheda === 'grafo' ? segnapostoGrafo('pannello', 'verticale') : `<ul class="cf-kids">${righeAiutanti(m)}</ul>`;
  return `<section class="cf-panel" aria-label="${esc(k('riquadro.etichetta'))}">
<header class="cf-panel__head"><span class="cf-kind">${esc(k('tipo'))}</span><span class="cf-title">${esc(titolo)}</span></header>
<div class="talos-tabs talos-tabs--underline"><div role="tablist" class="talos-tabs__list">${tab('aiutanti')}${tab('grafo')}</div></div>
<div class="cf-panel__state">${sotto(m)}${p ? `<button type="button" class="cf-btn cf-btn--${p.tono}" data-azione="${p.azione}">${esc(p.testo)}</button>` : ''}</div>
<div role="tabpanel" id="cf-pane-${scheda}" aria-labelledby="cf-tab-${scheda}">${corpo}</div>
</section>`;
}

/**
 * Where the existing workflow graph goes (monta.js `innestaGrafi` swaps it for a live node and calls montaGrafoWorkflow):
 * posto = pannello | foglio | pagina; orientamento = verticale (panel, phone) | orizzontale (full PC page).
 */
export function segnapostoGrafo(posto, orientamento) {
  return `<div class="cf-grafo-host" data-posto="${esc(posto)}" data-orientamento="${esc(orientamento)}"></div>`;
}
