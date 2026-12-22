/*
 * Galaxy V2, le 8 cose del Cielo di oggi che la Galaxy tiene nascoste (lotto 6). Contratto: lo strato Cielo8 approvato (sha256 8e8d1231…),
 * varianti di serie A per la 1 (minimappa da vicino, mentre ti muovi), la 3 (la frase della casella è il pulsante, in pannello.ts) e la 5
 * (il ⋯ sopra il cursore Guarda indietro). Qui: la riga della barra «A cosa serve / Dove sono le 8», il foglio con le otto righe e «Mostrami»
 * (un faro sull'elemento VERO a schermo, seguito a ogni fotogramma), il menu del cielo (tasto destro sul vuoto, il ⋯ in fondo a destra,
 * Maiusc+F10 e il tasto Menu sul vuoto), la minimappa (M), i giorni (Adesso, Ieri, 3 giorni, Settimana: `cielo-dati.js:82`), la cintura, le
 * carte 7 e 8 (fuori dal cielo: non cambiano). Le frasi del bozzetto che parlavano di varianti e di finte sono adattate al prodotto.
 * Windows fa lo stesso in Esplora file: Maiusc+F10 sull'elemento scelto, oppure sul fondo; il W3C APG «Menu Button» per i menu.
 */
import type { Area } from './disposizione.ts';
import type { CorpoGalaxy, SistemaGalaxy } from './modello.ts';
import type { SchermataGalaxy, Voce } from './vista.ts';

const GIORNI = [[1, 'dYesterday', 'asYesterday', 'outYesterday', 'titYesterday'], [3, 'd3', 'as3', 'out3', 'tit3'], [7, 'dWeek', 'asWeek', 'outWeek', 'titWeek']] as const;
const VELOCE_MS = 1800;
/** La misura della minimappa (galaxy.css `.gx-mini`: 200x130). */
const MINI_W = 200, MINI_H = 130;
/** Prova dal vivo 18/12, difetto 4: a 900x600 col pannello aperto la minimappa automatica andava al centro della poca area libera e copriva il
 *  sole scelto. Si accende da sola solo se l'area libera (`area()`) ha un angolo per lei senza prendersi il centro: l'area è larga almeno 1,8
 *  volte e alta almeno 2,2 volte la minimappa (a 1024x640 col pannello sì, come nella prova GALAXY-VISTA-03; a 900x600 col pannello no). Come Hermes, che tiene i suoi riquadri sulla mappa negli angoli e mai sul centro (`star-map.tsx:975-981`). */
export function miniHaPosto(A: Area, w = MINI_W, h = MINI_H): boolean { return A.x1 - A.x0 >= w * 1.8 && A.y1 - A.y0 >= h * 2.2; }

export class Otto {
  private readonly v: SchermataGalaxy;
  miniFissa = false; private miniForza = false; private miniFino = 0; private miniRaf = 0; private mini: HTMLElement | null = null; private miniScala: { s: number; ox: number; oy: number } | null = null;
  private faroRaf = 0; private faro: { anello: HTMLElement; dida: HTMLElement; cerca: () => Element | null } | null = null;
  private ultimoGesto = -1e9;
  constructor(v: SchermataGalaxy) {
    this.v = v;
    for (const tipo of ['pointerdown', 'keydown', 'wheel']) v.radice.addEventListener(tipo, () => { this.ultimoGesto = performance.now(); }, { capture: true, passive: true });
    v.radice.addEventListener('pointermove', (e) => { const r = v.radice.getBoundingClientRect(); v.radice.classList.toggle('gx-vicino', e.clientY > r.bottom - 96 && e.clientX > r.left + r.width * 0.62); });
    v.radice.addEventListener('pointerleave', () => v.radice.classList.remove('gx-vicino'));
  }
  private T(k: string, x?: Readonly<Record<string, string | number>>): string { return this.v.T(k, x); }
  rendi(): void { this.aggiornaBottone(); }

  /* ---------- la barra in alto e i giorni ---------- */
  rigaBarra(): HTMLElement {
    const v = this.v; const aperto = Boolean(v.radice.querySelector('.gx-otto'));
    return v.h('div', { class: 'gx-c8', role: 'group', 'aria-label': this.T('eightTitle') }, v.h('span', { text: this.T('whatFor') }),
      v.h('button', { type: 'button', 'data-gx': 'otto', title: this.T('whatFor'), 'aria-pressed': String(aperto), 'aria-haspopup': 'dialog', onclick: () => (v.radice.querySelector('.gx-otto') ? this.chiudiFoglio() : this.apriFoglio()),
        oncontextmenu: (e) => { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }, this.T('whereEight')));
  }
  private aggiornaBottone(): void { this.v.su.querySelector('[data-gx="otto"]')?.setAttribute('aria-pressed', String(Boolean(this.v.radice.querySelector('.gx-otto')))); }
  prefissoTitolo(): string { const g = GIORNI.find((x) => x[0] === this.v.S.giorni); return g ? `${this.T(g[4])}. ` : ''; }
  testoQuando(): string | null { const g = GIORNI.find((x) => x[0] === this.v.S.giorni); return g ? this.T(g[3]) : null; }
  entraGiorni(g: number): void {
    const v = this.v; v.S.replay = false; v.S.indietro = 0; v.mappa.allora = null; v.S.giorni = g;
    if (v.S.sel?.k === 'pianeta') { const c = v.mappa.corpo(v.S.sel.id); if (!c || !this.passa(c)) v.chiudiPannello(false); }
    v.rendiTutto(); v.ridisegna(true); const k = GIORNI.find((x) => x[0] === g); if (k) v.annuncia(this.T(k[4]));
  }
  private passa(c: CorpoGalaxy): boolean { return this.v.S.giorni <= 0 || (c.nata !== null && (Date.now() - c.nata) / 86_400_000 >= this.v.S.giorni); }
  esciGiorni(silenzio = false): void { const v = this.v; if (!v.S.giorni) return; v.S.giorni = 0; if (!silenzio) { v.rendiTutto(); v.ridisegna(true); v.annuncia(this.T('now')); } }
  private vociGiorni(): Voce[] {
    const g0 = this.v.S.giorni;
    return [{ k: 'gg0', t: `${this.T('lastHour')}${g0 === 0 ? '  ✓' : ''}`, f: () => this.esciGiorni() },
      ...GIORNI.map(([g, k]) => ({ k: `gg${g}`, t: `${this.T(k)}${g0 === g ? '  ✓' : ''}`, f: () => this.entraGiorni(g) }))];
  }
  /** Il ⋯ sopra il cursore Guarda indietro (variante A della 5) e il tasto destro sul cursore. */
  agganciaGiu(ind: HTMLElement): void {
    const v = this.v; ind.classList.add('gx-ind'); ind.classList.toggle('gx-giorni', v.S.giorni > 0);
    const b = v.h('button', { class: 'gx-tondo gx-vetro', type: 'button', 'data-gx': 'ind-altro', 'aria-haspopup': 'menu', 'aria-label': this.T('lookBackDays'), title: this.T('lookBackDays'),
      onclick: (e) => v.menuSopra(this.vociGiorni(), e.currentTarget as HTMLElement, this.T('lookBackDays')) }, '⋯');
    ind.append(v.h('div', { class: 'gx-ind-pop' }, b));
    ind.addEventListener('contextmenu', (e) => { e.preventDefault(); v.menuSopra(this.vociGiorni(), ind.querySelector<HTMLElement>('[data-gx="indietro"]') ?? ind, this.T('lookBackDays')); });
    if (v.S.giorni) { const c = ind.querySelector<HTMLElement>('[data-gx="indietro"]'); c?.style.setProperty('--k', '0'); c?.setAttribute('aria-valuetext', this.testoQuando() ?? ''); }
  }
  /** Il ⋯ in fondo a destra, che si accende vicino all'angolo: il menu del cielo. */
  angolo(): HTMLElement {
    const v = this.v;
    return v.h('span', { class: 'gx-angolo' }, v.h('button', { class: 'gx-tondo', type: 'button', 'data-gx': 'angolo', 'aria-haspopup': 'menu', 'aria-label': this.T('moreInSky'), title: this.T('moreInSky'),
      onclick: (e) => { const b = e.currentTarget as HTMLElement; const r = b.getBoundingClientRect(); const q = v.radice.getBoundingClientRect(); this.menuCielo(r.right - q.left - 240, r.top - q.top - 210, b, false); },
      oncontextmenu: (e) => { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }, '⋯'));
  }

  /* ---------- il menu del cielo e la cintura ---------- */
  vociCielo(alPunto: boolean): Voce[] {
    const v = this.v; const out: Voce[] = [
      { k: 'nuovo', t: this.T(alPunto ? 'newProjectHere' : 'newProject'), f: () => v.porte.apriFinestra(null) },
      { k: 'finestra', t: this.T('useWindow'), f: () => v.porte.apriFinestra(null) },
      { k: 'mini', t: this.T(this.miniSu() && this.miniFissa ? 'hideMinimap' : 'showMinimap'), f: () => this.fissaMini(!(this.miniSu() && this.miniFissa)) }];
    if (v.S.giorni) out.push({ k: 'adesso', t: this.T('backToNow'), f: () => this.esciGiorni() });
    for (const [g, , come] of GIORNI) if (v.S.giorni !== g) out.push({ k: `g${g}`, t: this.T(come), f: () => this.entraGiorni(g) });
    return out;
  }
  menuCielo(x: number, y: number, da: HTMLElement, alPunto: boolean): void { this.v.apriMenu(this.vociCielo(alPunto), x, y, da, this.T('skyMenu')); }
  vociCintura(s: SistemaGalaxy): Voce[] {
    return [{ k: 'bacheca', t: this.T('openBoard'), f: () => this.v.porte.apriBacheca() }, { k: 'apri-p', t: this.T('openProject'), f: () => this.v.scegli({ k: 'stella', id: s.chiave }) }];
  }
  /** Il punto più lontano dai corpi nell'area libera: dove apre il menu del cielo la tastiera. */
  puntoVuoto(): [number, number] {
    const v = this.v; const A = v.area(); let best: [number, number] = [v.W / 2, v.H / 2]; let d0 = -1;
    for (let gx = 0; gx < 9; gx += 1) for (let gy = 0; gy < 6; gy += 1) {
      const x = A.x0 + 40 + (gx / 8) * (A.x1 - A.x0 - 80); const y = A.y0 + 40 + (gy / 5) * (A.y1 - A.y0 - 80); let d = Infinity;
      for (const b of v.bersagli) d = Math.min(d, Math.hypot(b.x - x, b.y - y) - (b.r || 10));
      if (d > d0) { d0 = d; best = [x, y]; }
    }
    return best;
  }

  /* ---------- 1. la minimappa ---------- */
  /** solo sulla Mappa: nell Elenco la minimappa non ha niente da indicare */
  miniSu(): boolean { return this.v.S.vista === 'mappa' && (this.miniForza || this.miniFissa || performance.now() < this.miniFino); }
  fissaMini(si = !this.miniFissa): void { this.miniFissa = si; this.miniFino = 0; if (!si) this.miniForza = false; this.mostraMini(); this.v.annuncia(this.T(si ? 'showMinimap' : 'hideMinimap')); }
  /** Come oggi la minimappa automatica serve solo da vicino (cielo.js:185): se tutto il cielo sta nella vista, non si sveglia. */
  private vistaParziale(): boolean {
    const v = this.v; const [ax, ay] = v.mappa.aMondo(0, 0, v.W, v.H); const [bx, by] = v.mappa.aMondo(v.W, v.H, v.W, v.H);
    for (const p of v.mappa.posti.values()) if (p.x - p.r12 < ax || p.x + p.r12 > bx || p.y - p.r12 < ay || p.y + p.r12 > by) return true;
    return false;
  }
  /** Una mossa della camera: se viene da un gesto della persona e da vicino, la minimappa si accende per poco. */
  mossa(): void { if (performance.now() - this.ultimoGesto > 1500 || !this.v.aperta || !miniHaPosto(this.v.area()) || !this.vistaParziale()) return; this.miniFino = performance.now() + VELOCE_MS; this.mostraMini(); }
  private mostraMini(): void {
    const v = this.v; let box = this.mini;
    if (!box) {
      const tela = v.h('canvas', { 'aria-hidden': 'true' });
      box = v.h('div', { class: 'gx-mini gx-vetro', role: 'group', 'aria-label': this.T('minimap') }, tela,
        v.h('button', { class: 'gx-x', type: 'button', 'data-gx': 'mini-x', 'aria-label': this.T('hideMinimap'), onclick: () => { this.fissaMini(false); v.tela.focus(); } }, v.ico('x')));
      let tira = false;
      const vai = (e: PointerEvent): void => { const k = this.miniScala; if (!k) return; const r = tela.getBoundingClientRect(); const c = v.mappa.camera; v.vola({ x: (e.clientX - r.left - k.ox) / k.s, y: (e.clientY - r.top - k.oy) / k.s, z: c.z }, true); };
      tela.addEventListener('pointerdown', (e) => { tira = true; tela.setPointerCapture?.(e.pointerId); vai(e); });
      tela.addEventListener('pointermove', (e) => { if (tira) vai(e); }); tela.addEventListener('pointerup', () => { tira = false; });
      v.radice.append(box); this.mini = box;
    }
    const su = this.miniSu(); box.classList.toggle('gx-mini-acceso', su); (box.querySelector('.gx-x') as HTMLElement).hidden = !(this.miniFissa || this.miniForza);
    /* G4: la minimappa fissata entra nella pila UNA volta; una mossa della camera non la riporta in cima sopra il pannello o la carta aperti dopo */
    if (this.miniFissa || this.miniForza) { if (!v.pila.ha('mini')) v.pila.apri({ nome: 'mini', chiudi: () => { this.miniFissa = false; this.miniForza = false; this.miniFino = 0; this.mostraMini(); } }); } else v.pila.togli('mini');
    if (su) this.posMini(box);
    if (su && !this.miniRaf) this.miniRaf = requestAnimationFrame(() => this.giroMini());
  }
  /** Mai sopra la coda o il pannello: se si toccano, la minimappa va alla loro sinistra. */
  private posMini(box: HTMLElement): void {
    box.style.right = ''; const g = this.v.radice.getBoundingClientRect(); const m = box.getBoundingClientRect(); let destra = 0;
    for (const x of this.v.radice.querySelectorAll('.gx-coda, .gx-pan')) { const r = x.getBoundingClientRect(); if (r.width && r.bottom > m.top && r.top < m.bottom && r.left < m.right && r.right > m.left) destra = Math.max(destra, g.right - r.left + 12); }
    if (destra) box.style.right = `${Math.round(destra)}px`;
  }
  private giroMini(): void {
    this.miniRaf = 0; const box = this.mini; if (!box) return; const su = this.miniSu(); box.classList.toggle('gx-mini-acceso', su); if (!su || !this.v.aperta) return;
    this.disegnaMini(box); this.miniRaf = requestAnimationFrame(() => this.giroMini());
  }
  private disegnaMini(box: HTMLElement): void {
    const v = this.v; const tela = box.querySelector('canvas'); if (!tela) return; const dpr = window.devicePixelRatio || 1; const w = box.clientWidth, h = box.clientHeight;
    if (tela.width !== Math.round(w * dpr)) { tela.width = Math.round(w * dpr); tela.height = Math.round(h * dpr); }
    const g = tela.getContext('2d'); if (!g) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const posti = [...v.mappa.posti.entries()]; if (!posti.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [, p] of posti) { x0 = Math.min(x0, p.x - p.r12); x1 = Math.max(x1, p.x + p.r12); y0 = Math.min(y0, p.y - p.r12 * 0.72); y1 = Math.max(y1, p.y + p.r12 * 0.72); }
    const pad = 10; const s = Math.min((w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0)); const ox = (w - (x1 - x0) * s) / 2 - x0 * s; const oy = (h - (y1 - y0) * s) / 2 - y0 * s;
    this.miniScala = { s, ox, oy }; const cs = getComputedStyle(v.radice); const col = (n: string): string => cs.getPropertyValue(n).trim() || '#c9a24a';
    for (const [chiave, p] of posti) {
      const serve = v.mappa.sistema(chiave)?.corpi.some((c) => v.mappa.statoDi(c) === 'serve') ?? false;
      g.fillStyle = serve ? col('--gx-st-serve') : col('--gx-sole'); g.globalAlpha = serve ? 1 : 0.85;
      g.beginPath(); g.arc(ox + p.x * s, oy + p.y * s, Math.max(2.2, Math.min(6, p.r12 * s * 0.22)), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1; const [ax, ay] = v.mappa.aMondo(0, 0, v.W, v.H); const [bx, by] = v.mappa.aMondo(v.W, v.H, v.W, v.H);
    const rx = Math.max(1, ox + ax * s), ry = Math.max(1, oy + ay * s), rx2 = Math.min(w - 1, ox + bx * s), ry2 = Math.min(h - 1, oy + by * s);
    g.strokeStyle = col('--gx-anello'); g.lineWidth = 1.5; if (rx2 > rx && ry2 > ry) g.strokeRect(rx, ry, rx2 - rx, ry2 - ry);
  }
  dopoDisegno(): void { if (this.mini && this.miniSu()) this.posMini(this.mini); }
  /** al cambio fra Mappa ed Elenco la minimappa si rivaluta (sparisce nell Elenco, torna sulla Mappa se era tenuta) */
  aggiornaMini(): void { if (this.mini || this.miniSu()) this.mostraMini(); }

  /* ---------- il foglio «Dove sono le 8» ---------- */
  private righe(): { n: number; gesto: (string | Node)[] }[] {
    const v = this.v; const kb = (k: string): HTMLElement => v.h('kbd', { text: k });
    return [{ n: 1, gesto: [this.T('e1Gesture'), ' ', kb('M')] }, { n: 2, gesto: [this.T('e2Gesture'), ' ', kb(this.T('shift')), '+', kb('F10')] }, { n: 3, gesto: [this.T('e3Gesture')] },
      { n: 4, gesto: [this.T('e4Gesture'), ' ', kb('W')] }, { n: 5, gesto: [this.T('e5Gesture')] }, { n: 6, gesto: [this.T('e6Gesture')] }, { n: 7, gesto: [this.T('e7Gesture')] }, { n: 8, gesto: [this.T('e8Gesture')] }];
  }
  apriFoglio(): void {
    const v = this.v; this.chiudiFaro(); this.chiudiCarta(false); this.chiudiFoglio(false); v.chiudiMenu(false);
    const righe = this.righe().map((r) => v.h('tr', null, v.h('td', { class: 'gx-n', text: String(r.n) }),
      v.h('td', null, v.h('b', { text: this.T(`e${r.n}Name`) }), this.T(`e${r.n}Today`)), v.h('td', { text: this.T(`e${r.n}Where`) }), v.h('td', null, ...r.gesto),
      v.h('td', { class: 'gx-az' }, v.h('button', { class: 'gx-btn', type: 'button', 'data-gx': `mostra-${r.n}`, onclick: () => this.mostrami(r.n) }, this.T('showMe')))));
    const f = v.h('section', { class: 'gx-otto gx-vetro', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'gx-otto-t' },
      v.h('button', { class: 'gx-x', type: 'button', 'data-gx': 'otto-x', 'aria-label': this.T('close'), onclick: () => this.chiudiFoglio() }, v.ico('x')),
      v.h('h2', { id: 'gx-otto-t', tabindex: '-1', text: this.T('eightTitle') }), v.h('p', { text: this.T('eightIntro') }),
      v.h('div', { class: 'gx-scorre' }, v.h('table', { class: 'gx-tab' }, v.h('thead', null, v.h('tr', null, v.h('th'), v.h('th', { text: this.T('colToday') }), v.h('th', { text: this.T('colWhere') }), v.h('th', { text: this.T('colGesture') }), v.h('th'))), v.h('tbody', null, ...righe))),
      v.h('p', { class: 'gx-piede', text: this.T('escCloses') }));
    v.radice.append(f); v.pila.apri({ nome: 'otto', chiudi: () => this.chiudiFoglio() }); this.aggiornaBottone();
    f.querySelector('h2')?.focus(); /* subito: un Esc premuto un attimo dopo trova già il foglio */
  }
  chiudiFoglio(ridai = true): boolean {
    const f = this.v.radice.querySelector('.gx-otto'); this.v.pila.togli('otto'); if (!f) return false; f.remove(); this.aggiornaBottone();
    if (ridai) this.v.su.querySelector<HTMLElement>('[data-gx="otto"]')?.focus(); return true;
  }

  /* ---------- «Mostrami»: apre la cosa e accende il faro sull'elemento vero ---------- */
  private cerca(n: number): () => Element | null {
    const r = this.v.radice;
    const tab: Record<number, () => Element | null> = { 1: () => r.querySelector('.gx-mini'), 2: () => r.querySelector('[data-gx="menu-nuovo"]'), 3: () => r.querySelector('[data-gx="comp-frase"]'),
      4: () => r.querySelector('[data-gx="menu-finestra"]'), 5: () => r.querySelector('.gx-menu'), 6: () => r.querySelector('[data-gx="menu-bacheca"]') ?? r.querySelector('[data-gx="pan-altre"]') };
    return tab[n] ?? (() => null);
  }
  private sistemaPieno(conVecchie: boolean): SistemaGalaxy | null {
    const l = [...(this.v.mappa.modello?.sistemi ?? [])]; const p = conVecchie ? l.filter((s) => this.v.pannello.haVecchie(s)) : l;
    return (p.length ? p : l).sort((a, b) => b.corpi.length - a.corpi.length)[0] ?? null;
  }
  mostrami(n: number): void {
    const v = this.v; this.chiudiFaro(); this.chiudiFoglio(false); this.chiudiCarta(false); v.chiudiMenu(false); if (v.S.vista !== 'mappa') v.cambiaVista('mappa');
    if (n === 7) { this.cartaSette(); return; } if (n === 8) { this.cartaOtto(); return; }
    if (n === 1) { this.miniForza = true; this.mostraMini(); }
    else if (n === 2 || n === 4) { if (v.S.sel) v.chiudiPannello(false); const [x, y] = this.puntoVuoto(); this.menuCielo(x, y, v.tela, true); }
    else if (n === 3) { const s = this.sistemaPieno(false); if (s) v.scegli({ k: 'stella', id: s.chiave }); }
    else if (n === 5) { const b = v.giu.querySelector<HTMLElement>('[data-gx="ind-altro"]'); if (b) v.menuSopra(this.vociGiorni(), b, this.T('lookBackDays')); }
    else if (n === 6) { const s = this.sistemaPieno(true); if (s) v.scegli({ k: 'stella', id: s.chiave }); }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (n === 6) v.pan.querySelector<HTMLElement>('[data-gx="pan-altre"]')?.click();
      this.accendiFaro(n, this.cerca(n), [2, 4, 5, 6].includes(n));
    }));
  }
  private accendiFaro(n: number, cerca: () => Element | null, restaNelMenu: boolean): void {
    const v = this.v; const r = this.righe().find((x) => x.n === n); if (!r) return;
    const anello = v.h('div', { class: 'gx-faro', 'aria-hidden': 'true' });
    const dida = v.h('div', { class: 'gx-dida gx-vetro', role: 'dialog', 'aria-labelledby': 'gx-dida-t' },
      v.h('h3', { id: 'gx-dida-t', tabindex: '-1' }, v.h('span', { text: String(n) }), this.T(`e${n}Name`)), v.h('p', { text: this.T(`show${n}`) }),
      v.h('p', { class: 'gx-g' }, `${this.T('colGesture')}: `, ...r.gesto),
      v.h('div', { class: 'gx-az' }, v.h('button', { class: 'gx-btn', type: 'button', 'data-gx': 'dida-torna', onclick: () => { this.chiudiFaro(); v.chiudiMenu(false); this.apriFoglio(); } }, this.T('backToList')),
        v.h('button', { class: 'gx-btn gx-pr', type: 'button', 'data-gx': 'dida-ok', onclick: () => { this.chiudiFaro(); v.chiudiMenu(false); v.tela.focus(); } }, this.T('done'))));
    v.radice.append(anello, dida); this.faro = { anello, dida, cerca };
    /* Esc toglie il faro e lascia il fuoco sul pezzo vero che indicava (se lo può prendere), altrimenti sulla mappa: mai sul corpo della pagina */
    v.pila.apri({ nome: 'faro', chiudi: () => {
      const b = cerca(); const dove = b instanceof HTMLElement && b.isConnected ? b.closest<HTMLElement>('button, textarea, input, [tabindex]') : null;
      this.chiudiFaro(); (dove ?? v.tela).focus({ preventScroll: true });
    } });
    if (v.pila.ha('menu')) { v.pila.togli('menu'); v.pila.apri({ nome: 'menu', chiudi: () => v.chiudiMenu(true) }); } /* il menu aperto da «Mostrami» resta sopra il faro */
    const segui = (): void => { this.faroRaf = 0; if (!this.faro) return; this.posizionaFaro(); this.faroRaf = requestAnimationFrame(segui); };
    segui(); v.annuncia(`${n}. ${this.T(`e${n}Name`)}. ${this.T(`show${n}`)}`);
    if (!restaNelMenu) requestAnimationFrame(() => (dida.querySelector('h3') as HTMLElement | null)?.focus({ preventScroll: true }));
  }
  private posizionaFaro(): void {
    const f = this.faro; if (!f) return; const q = this.v.radice.getBoundingClientRect(); const b = f.cerca(); const r = b && (b as HTMLElement).offsetParent !== null ? b.getBoundingClientRect() : null;
    f.anello.hidden = !r;
    if (r) Object.assign(f.anello.style, { left: `${r.left - q.left - 6}px`, top: `${r.top - q.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
    const dw = f.dida.offsetWidth || 340, dh = f.dida.offsetHeight || 160;
    let x = r ? r.left - q.left - dw - 18 : (q.width - dw) / 2; if (x < 8) x = r ? Math.min(q.width - dw - 8, r.right - q.left + 18) : 8;
    let y = r ? r.top - q.top : (q.height - dh) / 2; y = Math.max(64, Math.min(q.height - dh - 60, y));
    f.dida.style.left = `${Math.round(x)}px`; f.dida.style.top = `${Math.round(y)}px`;
  }
  chiudiFaro(): void {
    if (this.faroRaf) cancelAnimationFrame(this.faroRaf); this.faroRaf = 0; const f = this.faro; this.faro = null; this.v.pila.togli('faro');
    f?.anello.remove(); f?.dida.remove(); if (this.miniForza) { this.miniForza = false; this.mostraMini(); }
  }

  /* ---------- 7 e 8: le carte di ciò che sta fuori dal cielo ---------- */
  private daCarta: HTMLElement | null = null;
  private carta(titolo: string, ...corpo: (Node | null)[]): HTMLElement {
    const v = this.v; this.chiudiCarta(false); this.daCarta = v.doc.activeElement as HTMLElement | null;
    const c = v.h('section', { class: 'gx-carta gx-vetro', role: 'dialog', 'aria-labelledby': 'gx-carta-t' },
      v.h('button', { class: 'gx-x', type: 'button', 'data-gx': 'carta-x', 'aria-label': this.T('close'), onclick: () => this.chiudiCarta() }, v.ico('x')),
      v.h('h2', { id: 'gx-carta-t', tabindex: '-1', text: titolo }), ...corpo,
      v.h('div', { class: 'gx-az' }, v.h('button', { class: 'gx-btn gx-pr', type: 'button', 'data-gx': 'carta-ok', onclick: () => this.chiudiCarta() }, this.T('gotIt'))));
    v.radice.append(c); v.pila.apri({ nome: 'carta', chiudi: () => this.chiudiCarta() });
    c.querySelector('h2')?.focus();
    return c;
  }
  chiudiCarta(ridai = true): boolean {
    const c = this.v.radice.querySelector('.gx-carta'); this.v.pila.togli('carta'); if (!c) return false; c.remove();
    /* G8: chi l'aveva aperta può essere sparito (il «Mostrami 7/8» del foglio, che si chiude): allora il bottone del foglio, o la mappa; mai il corpo della pagina */
    if (ridai) { const d = this.daCarta; const doc = this.v.doc; const vivo = d && d.isConnected && d !== doc.body && d !== doc.documentElement ? d : null;
      (vivo ?? this.v.su.querySelector<HTMLElement>('[data-gx="otto"]') ?? this.v.tela).focus(); }
    this.daCarta = null; return true;
  }
  cartaSette(): void {
    const v = this.v;
    this.carta(this.T('c7Title'), v.h('p', { text: this.T('c7Body') }), v.h('p', { class: 'gx-g', text: this.T('c7NoteWindow') }), v.h('p', { class: 'gx-g', text: this.T('c7NoteGalaxy') }),
      v.h('button', { class: 'gx-btn', type: 'button', 'data-gx': 'c7-impostazioni', onclick: () => { this.chiudiCarta(false); v.porte.impostazioniApp(); } }, this.T('settingsOpensIn')));
  }
  cartaOtto(): void {
    const v = this.v;
    const menu = v.h('div', { class: 'gx-menuwin', role: 'img', 'aria-label': this.T('winMenuPicture') },
      v.h('div', { text: this.T('w1') }), v.h('div', { text: this.T('w2') }), v.h('div', { class: 'gx-su-win', text: this.T('winItem') }), v.h('hr'), v.h('div', { text: this.T('w4') }), v.h('div', { text: this.T('w5') }));
    this.carta(this.T('c8Title'), v.h('p', { text: this.T('c8Body') }), menu, v.h('p', { class: 'gx-g', text: this.T('c8Inside') }), v.h('p', { class: 'gx-g', text: this.T('c8Outside') }));
  }
}
