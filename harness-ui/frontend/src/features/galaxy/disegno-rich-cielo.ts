/*
 * Galaxy V2, il cielo fisso della Rich (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 5, prima parte). Contratto: il bozzetto approvato
 * (UFFICIALE, sha256 bb3decc3…5ca5): `leggiPaletteRich` :478, `faiCieloRich` :504, `dipingiFondoRich` :516, `disegnaFondoRich` :554 (B2 e B6),
 * il blocco B6 :1479 (stelle lontanissime e corsie di polvere), `preparaSoli` :1485, `stratoFisso` :1515, `corona12` :1683, `sole12` :1676,
 * `aggiornaBagliori12` :1654, `orbiteSistema12` :1707 (B12), `granaFondo9` :2041 (B9, già ×0,7 da B11).
 * Tre tele: il FONDO (cielo decorativo, grana, costellazioni, corone, cinture, soli, orbite) si rifà solo quando cambia la sua firma; le due tele
 * dello SCINTILLIO (le stelle in due gruppi, i bagliori sulla seconda) respirano in CSS e si rifanno insieme al fondo. Tutto ciò che sta qui è
 * decorativo o viene da un dato già misurato da chi chiama (raggio del sole, sessioni al lavoro, finite, cintura): niente finge un dato.
 * I raggi e le orbite arrivano dalla disposizione della Rich (lotto 5, seconda parte); qui solo il disegno.
 */
import { tintaSole, type CreaTela, type Penna, type Tavolozza } from './disegno-minimal.ts';
import { TONDO, impronta, type Camera } from './disposizione.ts';

/** La tavolozza propria della Rich (bozzetto `RPAL` :468): Via Lattea, stelle, reticolo, soli, velo dei bordi. */
export interface TavolozzaRich {
  readonly via1: string; readonly via2: string; readonly polvere: string; readonly stelle: readonly [string, string, string]; readonly griglia: string;
  readonly sole: string; readonly sole2: string; readonly luce: string; readonly vign: string; readonly alone: string; readonly scuro: boolean;
}
export const TAVOLOZZE_RICH: Readonly<{ scuro: TavolozzaRich; chiaro: TavolozzaRich }> = Object.freeze({
  scuro: Object.freeze({ via1: '#9a9086', via2: '#6f8fa8', polvere: '#d9d4c7', stelle: ['#d9d4c7', '#ffe2ba', '#bad0ff'] as const, griglia: 'rgba(169,171,178,0.075)',
    sole: '#eef0f3', sole2: '#c9cdd6', luce: '#ffffff', vign: 'rgba(4,5,7,0.55)', alone: '#dfe4ee', scuro: true }),
  chiaro: Object.freeze({ via1: '#7a7268', via2: '#4f6578', polvere: '#6e675c', stelle: ['#6e675c', '#6e675c', '#5f6a78'] as const, griglia: 'rgba(90,92,98,0.13)',
    sole: '#3b3630', sole2: '#5a5148', luce: '#ffffff', vign: 'rgba(90,85,78,0.10)', alone: '#5d6068', scuro: false }),
});

const rgbDi = (c: string): number[] => { const s = c.trim(); if (s.startsWith('#')) return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return (s.match(/[\d.]+/gu) ?? ['0', '0', '0']).slice(0, 3).map(Number); };
const rgba = (c: string, a: number): string => { const [r, g, b] = rgbDi(c); return `rgba(${r},${g},${b},${a})`; };
const mescola = (c: string, k: string, t: number): string => { const a = rgbDi(c), b = rgbDi(k); return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(',')})`; };
/** Il caso fisso del bozzetto (Park-Miller, 16807): lo stesso cielo a ogni apertura. */
const casoDa = (seme0: number): (() => number) => { let seme = seme0; return () => { seme = (seme * 16807) % 2147483647; return (seme - 1) / 2147483646; }; };
/** Il caso della grana (B9 `caso9`, 48271). */
const caso9 = (seme0: number): (() => number) => { let s = seme0; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; };

/* ---------- il cielo decorativo, fatto una volta (bozzetto `faiCieloRich` :504 e il blocco B6 :1479) ---------- */
export interface Nube { readonly x: number; readonly y: number; readonly r: number; readonly b: boolean; readonly a: number; readonly rot: number; readonly nucleo: boolean }
export interface Granello { readonly x: number; readonly y: number; readonly r: number; readonly a: number }
export interface StellaFondo { readonly x: number; readonly y: number; readonly r: number; readonly d: 0 | 1 | 2; readonly tinta: 0 | 1 | 2 }
export interface Bagliore { readonly x: number; readonly y: number; readonly s: number; readonly rot: number }
export interface Corsia { readonly x: number; readonly y: number; readonly r: number; readonly sch: number; readonly rot: number; readonly a: number }
export interface CieloRich {
  readonly blob: readonly Nube[]; readonly polvere: readonly Granello[]; readonly stelle: readonly StellaFondo[]; readonly bagliori: readonly Bagliore[];
  readonly lontane: readonly Granello[]; readonly corsie: readonly Corsia[];
}
function faiCielo(): CieloRich {
  const caso = casoDa(7); const ang = -0.42, dx = Math.cos(ang), dy = Math.sin(ang); const blob: Nube[] = [], polvere: Granello[] = [];
  for (let k = 0; k < 54; k += 1) {
    const u = (k / 53 - 0.5) * 3600; const v = (caso() + caso() + caso() - 1.5) * 260; const r = 180 + caso() * 320; const a = 0.5 + caso() * 0.5; const rot = ang + (caso() - 0.5) * 0.5;
    blob.push({ x: 300 + dx * u - dy * v, y: 120 + dy * u + dx * v, r, b: k % 3 === 1, a, rot, nucleo: k > 14 && k < 40 && k % 2 === 0 });
  }
  for (let k = 0; k < 900; k += 1) {
    const u = (caso() - 0.5) * 4000; const v = (caso() + caso() + caso() + caso() - 2) * 230; const r = caso() < 0.85 ? 0.8 : 1.4;
    polvere.push({ x: 300 + dx * u - dy * v, y: 120 + dy * u + dx * v, r, a: 0.15 + caso() * 0.45 });
  }
  /* 260 stelle in tre profondità (parallasse 0,22 / 0,4 / 0,6) e 18 bagliori */
  const stelle = Array.from({ length: 260 }, (_, i): StellaFondo => ({ x: ((i * 811) % 3400) - 1700, y: ((i * 547) % 2400) - 1200, r: ((i * 7) % 12) / 10 + 0.3,
    d: (i % 3) as 0 | 1 | 2, tinta: i % 5 === 3 ? 1 : i % 5 === 4 ? 2 : 0 }));
  const bagliori = Array.from({ length: 18 }, (_, i): Bagliore => ({ x: ((i * 389 + 170) % 3400) - 1700, y: ((i * 613 + 90) % 2400) - 1200, s: 7 + (i % 4) * 2.5, rot: i * 0.9 }));
  /* B6: 1500 stelle lontanissime, più fitte lungo la Via Lattea, e 26 corsie di polvere scura */
  const c6 = casoDa(26); const lontane: Granello[] = []; const corsie: Corsia[] = [];
  for (let k = 0; k < 1500; k += 1) {
    const inBanda = k % 5 < 3; const u = (c6() - 0.5) * 3400; const v = inBanda ? (c6() + c6() + c6() - 1.5) * 220 : (c6() - 0.5) * 2400; const r = c6() < 0.9 ? 1 : 1.5;
    lontane.push({ x: Math.max(-1699, Math.min(1699, u * 0.91 + v * 0.41)), y: Math.max(-1199, Math.min(1199, -u * 0.41 * 0.6 + v * 0.91)), r, a: 0.12 + c6() * 0.3 });
  }
  for (let k = 0; k < 26; k += 1) {
    const u = (k / 25 - 0.5) * 3200 + (c6() - 0.5) * 120; const v = (c6() - 0.5) * 70; const r = 120 + c6() * 160; const sch = 0.12 + c6() * 0.1; const rot = ang + (c6() - 0.5) * 0.3;
    corsie.push({ x: 300 + dx * u - dy * v, y: 120 + dy * u + dx * v, r, sch, rot, a: 0.5 + c6() * 0.4 });
  }
  return { blob, polvere, stelle, bagliori, lontane, corsie };
}
export const CIELO_RICH: CieloRich = Object.freeze(faiCielo());
/** Le tre profondità delle stelle (parallasse della camera). */
export const PROF = Object.freeze([0.22, 0.4, 0.6] as const);

/* ---------- gli sprite: fatti una volta per tema (bozzetto `leggiPaletteRich`, `preparaSoli`, `sole12`, `corona12`) ---------- */
type Tinta = 'caldo' | 'neutro' | 'freddo';
const TINTE: Readonly<Record<'caldo' | 'freddo', { scuro: string; chiaro: string }>> = Object.freeze({ caldo: { scuro: '#ffb35c', chiaro: '#d9822b' }, freddo: { scuro: '#8fb4ff', chiaro: '#5f86c9' } });
interface SpriteTema {
  readonly via1: HTMLCanvasElement; readonly via2: HTMLCanvasElement; readonly galassia: HTMLCanvasElement; readonly punti: readonly HTMLCanvasElement[]; readonly bagliore: HTMLCanvasElement;
  readonly nebula: HTMLCanvasElement; readonly nucleo: HTMLCanvasElement; readonly corsia: HTMLCanvasElement; readonly sole: HTMLCanvasElement;
}
export class SpriteRich {
  private readonly temi = new Map<string, SpriteTema>();
  private readonly soli = new Map<string, HTMLCanvasElement>();
  private readonly corone = new Map<string, HTMLCanvasElement>();
  private granaT: { chiave: string; tela: HTMLCanvasElement } | null = null;
  private readonly crea: CreaTela;
  /** quanti sprite si sono fatti: serve alle misure (si fanno una volta per tema) */ fatti = 0;
  constructor(crea: CreaTela) { this.crea = crea; }
  private tela(w: number, h: number, f: (g: Penna) => void): HTMLCanvasElement { const c = this.crea(w); c.width = w; c.height = h; f(c.getContext('2d')!); this.fatti += 1; return c; }
  private sfuma(col: string, ferm: readonly (readonly [number, number])[], n = 128): HTMLCanvasElement {
    return this.tela(n, n, (g) => { const r = n / 2; const gr = g.createRadialGradient(r, r, 0, r, r, r); for (const [o, a] of ferm) gr.addColorStop(o, rgba(col, a)); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
  }
  tema(pal: Tavolozza, p: TavolozzaRich): SpriteTema {
    const k = `${p.scuro ? 1 : 0}|${pal.cielo}`; const c = this.temi.get(k); if (c) return c;
    const S = { via1: this.sfuma(p.via1, [[0, 1], [0.5, 0.35], [1, 0]], 256), via2: this.sfuma(p.via2, [[0, 1], [0.5, 0.3], [1, 0]], 256), galassia: this.sfuma(p.alone, [[0, 0.16], [0.55, 0.05], [1, 0]], 256),
      punti: p.stelle.map((col) => this.tela(16, 16, (g) => { const r = 8; if (p.scuro) { const gr = g.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(0.3, rgba(col, 0.85));
        gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, 16, 16); } else { g.fillStyle = rgba(col, 1); g.beginPath(); g.arc(r, r, r * 0.42, 0, TONDO); g.fill(); } })),
      bagliore: this.bagliore(p), ...this.sei(p) };
    this.temi.set(k, S); return S;
  }
  private bagliore(p: TavolozzaRich): HTMLCanvasElement {
    return this.tela(64, 64, (g) => { const r = 32; g.translate(r, r);
      if (p.scuro) {
        for (const [lx, ly] of [[r, 1.1], [1.1, r]] as const) { const gr = g.createLinearGradient(-lx, -ly, lx, ly); gr.addColorStop(0, rgba(p.polvere, 0)); gr.addColorStop(0.5, rgba(p.polvere, 0.95));
          gr.addColorStop(1, rgba(p.polvere, 0)); g.fillStyle = gr; g.fillRect(-lx, -ly, lx * 2, ly * 2); }
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.35); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, rgba(p.polvere, 0)); g.fillStyle = gr; g.fillRect(-r, -r, 64, 64);
      } else {
        g.fillStyle = rgba(p.polvere, 0.9); g.beginPath();
        for (let k = 0; k < 8; k += 1) { const a = (k * Math.PI) / 4; const rr = k % 2 ? r * 0.16 : r * 0.62; if (k) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill();
      } });
  }
  /** B6 `preparaSoli`: nebulose, nucleo della Via Lattea, corsie, il disco del sole con la granulazione (texture, non dato). Un solo caso, seme 5, nell'ordine del bozzetto. */
  private sei(p: TavolozzaRich): Pick<SpriteTema, 'nebula' | 'nucleo' | 'corsia' | 'sole'> {
    const scuro = p.scuro; const caso = casoDa(5);
    const nebula = this.tela(512, 308, (g) => {
      const tinte = scuro ? ['#3b4f8f', '#5b3d7a', '#2f6a6a', '#7a4050', '#44507a'] : ['#7d8fb8', '#9b84b5', '#7aa3a0', '#b88a92', '#8d96ad'];
      for (let k = 0; k < 18; k += 1) {
        const x = 40 + caso() * 432, y = 30 + caso() * 248, r = 40 + caso() * 110; const col = tinte[k % tinte.length]!; const a = (scuro ? 0.16 : 0.1) + caso() * (scuro ? 0.14 : 0.06);
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(col, a)); gr.addColorStop(0.55, rgba(col, a * 0.4)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      g.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 10; k += 1) { const x = caso() * 512, y = caso() * 308, r = 20 + caso() * 50; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(0,0,0,0.45)');
        gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      /* B10: l'alfa scende a zero su un'ellisse dentro la tela, così stirata sul cielo non si vede il rettangolo */
      g.globalCompositeOperation = 'destination-in'; g.save(); g.translate(256, 154); g.scale(1, 154 / 256); const mk = g.createRadialGradient(0, 0, 0, 0, 0, 256);
      mk.addColorStop(0, 'rgba(0,0,0,1)'); mk.addColorStop(0.42, 'rgba(0,0,0,1)'); mk.addColorStop(0.72, 'rgba(0,0,0,0.55)'); mk.addColorStop(0.95, 'rgba(0,0,0,0)'); mk.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = mk; g.fillRect(-256, -256, 512, 512); g.restore(); g.globalCompositeOperation = 'source-over';
    });
    const nucleo = this.tela(128, 128, (g) => { const r = 64; const gr = g.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, rgba(scuro ? '#fff4e6' : p.via1, 1));
      gr.addColorStop(0.4, rgba(scuro ? '#e8dccb' : p.via1, 0.45)); gr.addColorStop(1, rgba(p.via1, 0)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
    const corsia = this.tela(128, 128, (g) => { const r = 64; const col = scuro ? '#05060a' : '#ffffff'; const a = scuro ? 0.55 : 0.4; const gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, rgba(col, a)); gr.addColorStop(0.6, rgba(col, a * 0.35)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
    const sole = this.tela(192, 192, (g) => {
      const r = 96; const gr = g.createRadialGradient(r - r * 0.18, r - r * 0.18, 0, r, r, r); gr.addColorStop(0, scuro ? '#ffffff' : mescola(p.sole, '#ffffff', 0.4)); gr.addColorStop(0.5, p.sole);
      gr.addColorStop(0.86, p.sole2); gr.addColorStop(1, scuro ? mescola(p.sole2, '#5d6474', 0.45) : mescola(p.sole, '#000000', 0.35));
      g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 1, 0, TONDO); g.fill(); g.save(); g.beginPath(); g.arc(r, r, r - 1, 0, TONDO); g.clip();
      for (let k = 0; k < 900; k += 1) {
        const a = caso() * TONDO, d = Math.sqrt(caso()) * r; const x = r + Math.cos(a) * d, y = r + Math.sin(a) * d; const rr = 1.4 + caso() * 3.2 * (1 - (d / r) ** 2 * 0.6);
        g.fillStyle = k % 2 ? rgba('#ffffff', scuro ? 0.12 : 0.1) : rgba(scuro ? '#7c8494' : '#000000', scuro ? 0.1 : 0.12); g.beginPath(); g.ellipse(x, y, rr, rr * (1 - (d / r) * 0.5), a, 0, TONDO); g.fill();
      }
      g.restore();
    });
    /* il bozzetto fa qui anche una corona di B6 che B12 non usa più: si consuma il suo caso (18 raggi × 3) perché il conto resti uguale, senza disegnarla */
    for (let k = 0; k < 18 * 3; k += 1) caso();
    return { nebula, nucleo, corsia, sole };
  }
  /** Il sole tinto dal dato vero (B12 `sole12`): caldo se qualcuno lavora, freddo se tutte finite; neutro = il sole di B6. */
  sole(pal: Tavolozza, p: TavolozzaRich, t: Tinta): HTMLCanvasElement {
    const base = this.tema(pal, p).sole; if (t === 'neutro') return base;
    const k = `${p.scuro ? 1 : 0}|${pal.cielo}|${t}`; let c = this.soli.get(k); if (c) return c;
    c = this.tela(192, 192, (g) => { g.drawImage(base, 0, 0, 192, 192); g.globalCompositeOperation = 'source-atop'; g.fillStyle = rgba(TINTE[t][p.scuro ? 'scuro' : 'chiaro'], p.scuro ? 0.24 : 0.18);
      g.fillRect(0, 0, 192, 192); });
    this.soli.set(k, c); return c;
  }
  /** La corona di B12: bagliore morbido e raggi fini, in tre famiglie (numero, lunghezza, larghezza a caso fisso), tinta come il sole. */
  corona(pal: Tavolozza, p: TavolozzaRich, t: Tinta, fam: number): HTMLCanvasElement {
    const k = `${p.scuro ? 1 : 0}|${pal.cielo}|${t}|${fam}`; let S = this.corone.get(k); if (S) return S;
    const scuro = p.scuro; const base = scuro ? '#e6ebf5' : p.alone; const col = t !== 'neutro' ? mescola(base, TINTE[t][scuro ? 'scuro' : 'chiaro'], 0.35) : base; const a0 = scuro ? 0.42 : 0.2;
    const caso = casoDa(11 + fam * 97);
    S = this.tela(256, 256, (c) => {
      const r = 128; const gr = c.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, rgba(col, a0)); gr.addColorStop(0.2, rgba(col, a0 * 0.45)); gr.addColorStop(0.5, rgba(col, a0 * 0.12));
      gr.addColorStop(1, rgba(col, 0)); c.fillStyle = gr; c.fillRect(0, 0, 256, 256);
      c.translate(r, r); const nr = 22 + fam * 6;
      for (let q = 0; q < nr; q += 1) {
        const a = (q / nr) * TONDO + (caso() - 0.5) * 0.3; const L = r * (0.3 + caso() * caso() * 0.65); const w = r * (0.006 + caso() * 0.012);
        c.save(); c.rotate(a); const lg = c.createLinearGradient(r * 0.13, 0, L, 0); lg.addColorStop(0, rgba(col, a0 * (0.35 + caso() * 0.3))); lg.addColorStop(1, rgba(col, 0)); c.fillStyle = lg;
        c.beginPath(); c.moveTo(r * 0.13, -w); c.lineTo(L, 0); c.lineTo(r * 0.13, w); c.closePath(); c.fill(); c.restore();
      }
    });
    this.corone.set(k, S); return S;
  }
  /** La grana (B9 `granaFondo9`, opzione di serie): 2600 granelli su 256 px, alfa già ×0,7 (B11). */
  grana(p: TavolozzaRich): HTMLCanvasElement {
    const k = p.scuro ? 'scuro' : 'chiaro'; if (this.granaT?.chiave === k) return this.granaT.tela;
    const rnd = caso9(1603); const [r0, g0, b0] = rgbDi(p.polvere);
    const tela = this.tela(256, 256, (h) => { for (let i = 0; i < 2600; i += 1) { h.fillStyle = `rgba(${r0},${g0},${b0},${((p.scuro ? 0.09 : 0.08) + rnd() * 0.07) * GRANA})`;
      h.fillRect(rnd() * 256, rnd() * 256, 0.6 + rnd() * 1.1, 0.6 + rnd() * 0.6); } });
    this.granaT = { chiave: k, tela }; return tela;
  }
}
/** Grana ×0,7 (B11: «−30%»). */
export const GRANA = 0.7;

/* ---------- la scena del cielo fisso: tutto già disposto da chi chiama ---------- */
export interface SoleCielo {
  /** l'ordine del progetto: fa il caso fisso della corona e della cintura */ readonly i: number;
  readonly x: number; readonly y: number; readonly rs: number; readonly nLav: number; readonly nVis: number; readonly finite: number; readonly tok: number | null;
  /** le chat libere: un anello di cielo sul sole */ readonly libere: boolean;
  /** quante finite nella cintura */ readonly cintura: number; /** l'ingombro del sistema dal sole (ultima orbita), 0 se senza pianeti */ readonly ext: number;
  /** il raggio del sistema nel mondo (se senza orbite, la cintura ci sta sopra) */ readonly raggioMondo: number;
  /** i raggi delle orbite dei pianeti visibili (che passano il filtro) */ readonly raggi: readonly number[];
}
export interface ScenaCielo {
  readonly W: number; readonly H: number; readonly dpr: number; readonly camera: Camera;
  /** i soli sullo schermo (o quasi) */ readonly soli: readonly SoleCielo[];
  /** tutti i soli, anche fuori vista, nell'ordine dei progetti: [x, y, ordine] sullo schermo (le costellazioni) */ readonly tutte: readonly (readonly [number, number, number])[];
  /** l'ingombro di ogni sistema per ordine: le costellazioni si fermano dove comincia il sistema */ readonly estesi: ReadonlyMap<number, number>;
  /** il sole sotto il puntatore o scelto: le sue due costellazioni si accendono */ readonly acc: number | null;
}
export interface OpzioniCielo { readonly grana: boolean }
type Posto = (s: StellaFondo, k: number) => [number, number, number];
const giro = (v: number, L: number): number => ((v % L) + L) % L - L / 2;
/** La firma del fondo: se non cambia, il fondo non si rifà (B6: «si rifà solo se cambia la camera o la firma»). */
export function firmaCielo(s: ScenaCielo, pal: Tavolozza, o: OpzioniCielo): string {
  const f1 = (v: number): number => Math.round(v * 10) / 10;
  return `${f1(s.camera.x)}|${f1(s.camera.y)}|${s.camera.z.toFixed(4)}|${s.W}x${s.H}|${s.dpr}|${pal.scuro ? 1 : 0}|${pal.cielo}|${s.acc}|${o.grana ? 1 : 0}|${s.tutte.length}|`
    + s.soli.map((q) => `${q.i}:${Math.round(q.rs * 2)}:${q.nLav > 0 ? 1 : 0}:${tintaSole(q.nLav, q.nVis, q.finite)}:${q.cintura}:${f1(q.ext)}:${q.libere ? 1 : 0}:${q.raggi.map(f1).join(',')}`).join(';');
}

/** Il cielo della Rich: tiene gli sprite e la firma, rifà il fondo e lo scintillio solo quando serve. */
export class DisegnoRichCielo {
  private firma = '';
  /** quante volte si è rifatto il fondo: serve alle misure */ fondiRifatti = 0;
  readonly sp: SpriteRich;
  constructor(crea: CreaTela) { this.sp = new SpriteRich(crea); }
  /** Rifà fondo e scintillio se la firma è cambiata (o se `forza`). Ritorna se ha disegnato. */
  disegna(fondo: Penna, brilli: readonly (Penna | null)[], s: ScenaCielo, pal: Tavolozza, o: OpzioniCielo, forza = false): boolean {
    const firma = firmaCielo(s, pal, o); if (!forza && firma === this.firma) return false;
    this.firma = firma; this.fondiRifatti += 1;
    const p = pal.scuro ? TAVOLOZZE_RICH.scuro : TAVOLOZZE_RICH.chiaro;
    fondo.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    const posto = this.dipingi(fondo, s, pal, p, o); this.scintillio(brilli, s, this.sp.tema(pal, p), posto);
    fondo.save(); fondo.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); for (const q of s.soli) orbite(fondo, pal, q); fondo.restore();
    return true;
  }

  /** Il fondo (bozzetto `dipingiFondoRich`): nebulose, stelle lontanissime, Via Lattea, polvere, reticolo, galassia, stelle in base, velo, grana, strato fisso. */
  private dipingi(g: Penna, s: ScenaCielo, pal: Tavolozza, p: TavolozzaRich, o: OpzioniCielo): Posto {
    const { W, H } = s; const cam = s.camera; const z = cam.z; const zf = Math.sqrt(z); const S = this.sp.tema(pal, p);
    g.fillStyle = pal.cielo; g.fillRect(0, 0, W, H);
    { const pp = 0.45; const L = 5400 * zf * pp; const nx = W / 2 + (300 - cam.x) * zf * pp, ny = H / 2 + (120 - cam.y) * zf * pp; g.drawImage(S.nebula, nx - L / 2, ny - L * 0.3, L, L * 0.6); }
    { const sh = 0.12; g.fillStyle = p.polvere;
      for (const q of CIELO_RICH.lontane) { const x = giro(q.x - cam.x * z * sh, 3400) + W / 2, y = giro(q.y - cam.y * z * sh, 2400) + H / 2; if (x < 0 || y < 0 || x > W || y > H) continue;
        g.globalAlpha = q.a; g.fillRect(x, y, q.r, q.r); }
      g.globalAlpha = 1; }
    const pp = 0.6; const PX = (x: number): number => W / 2 + (x - cam.x) * zf * pp; const PY = (y: number): number => H / 2 + (y - cam.y) * zf * pp;
    for (const b of CIELO_RICH.blob) {
      const x = PX(b.x), y = PY(b.y), r = b.r * zf * pp * 1.25; if (x < -r * 2 || x > W + r * 2 || y < -r || y > H + r) continue;
      g.save(); g.translate(x, y); g.rotate(b.rot); g.scale(1, 0.42); g.globalAlpha = b.a * (p.scuro ? (b.b ? 0.1 : 0.12) : (b.b ? 0.06 : 0.085)); g.drawImage(b.b ? S.via2 : S.via1, -r, -r, r * 2, r * 2);
      if (b.nucleo) { g.globalAlpha = p.scuro ? 0.09 : 0.05; g.drawImage(S.nucleo, -r * 0.55, -r * 0.55, r * 1.1, r * 1.1); } g.restore();
    }
    for (const b of CIELO_RICH.corsie) {
      const x = PX(b.x), y = PY(b.y), r = b.r * zf * pp; if (x < -r * 2 || x > W + r * 2 || y < -r || y > H + r) continue;
      g.save(); g.translate(x, y); g.rotate(b.rot); g.scale(1, b.sch); g.globalAlpha = b.a; g.drawImage(S.corsia, -r, -r, r * 2, r * 2); g.restore();
    }
    g.fillStyle = p.polvere;
    for (const d of CIELO_RICH.polvere) { const x = PX(d.x), y = PY(d.y); if (x < 0 || y < 0 || x > W || y > H) continue; g.globalAlpha = d.a * (p.scuro ? 0.7 : 0.45); g.fillRect(x, y, d.r, d.r); }
    g.globalAlpha = 1;
    /* il reticolo di una carta celeste: cerchi, 12 meridiani, tacche dei gradi */
    const cx = (0 - cam.x) * z + W / 2, cy = (0 - cam.y) * z + H / 2; g.strokeStyle = p.griglia; g.lineWidth = 1; g.beginPath();
    for (let r = 300; r < 2100; r += 300) { g.moveTo(cx + r * z, cy); g.arc(cx, cy, r * z, 0, TONDO); }
    for (let k = 0; k < 12; k += 1) { const a = (k * Math.PI) / 6; g.moveTo(cx + Math.cos(a) * 300 * z, cy + Math.sin(a) * 300 * z); g.lineTo(cx + Math.cos(a) * 2100 * z, cy + Math.sin(a) * 2100 * z); }
    for (let k = 0; k < 72; k += 1) { const a = (k * Math.PI) / 36; const r1 = k % 6 ? 2085 : 2062; g.moveTo(cx + Math.cos(a) * 2100 * z, cy + Math.sin(a) * 2100 * z);
      g.lineTo(cx + Math.cos(a) * r1 * z, cy + Math.sin(a) * r1 * z); }
    g.stroke();
    const RG = 1100 * z; g.drawImage(S.galassia, cx - RG, cy - RG, RG * 2, RG * 2);
    const posto: Posto = (q, k) => { const sh = PROF[q.d]; return [giro(q.x - cam.x * z * sh, 3400) + W / 2, giro(q.y - cam.y * z * sh, 2400) + H / 2, q.r * (1.6 + q.d * 0.7) * k]; };
    for (const q of CIELO_RICH.stelle) { const [x, y, r] = posto(q, 1); if (x < -6 || y < -6 || x > W + 6 || y > H + 6) continue; g.globalAlpha = 0.28; g.drawImage(S.punti[q.tinta]!, x - r, y - r, r * 2, r * 2); }
    g.globalAlpha = 1;
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, p.vign);
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    if (o.grana) { g.save(); g.fillStyle = g.createPattern(this.sp.grana(p), 'repeat') ?? 'transparent'; g.fillRect(0, 0, W, H); g.restore(); }
    this.strato(g, s, pal, p);
    return posto;
  }

  /** Lo strato fisso (B6 `stratoFisso`): costellazioni tratteggiate, corone, cinture delle finite, soli. */
  private strato(g: Penna, s: ScenaCielo, pal: Tavolozza, p: TavolozzaRich): void {
    const z = s.camera.z; const T = s.tutte;
    if (T.length > 1) {
      g.save(); g.strokeStyle = pal.linea; g.lineWidth = 1; g.setLineDash([2, 7]); g.globalAlpha = 0.5; g.beginPath();
      for (let k = 1; k < T.length; k += 1) {
        const [ax, ay, ia] = T[k - 1]!, [bx, by, ib] = T[k]!; const L = Math.hypot(bx - ax, by - ay); const ea = (s.estesi.get(ia) || 30) + 8, eb = (s.estesi.get(ib) || 30) + 8;
        if (L <= ea + eb + 12) continue; const ux = (bx - ax) / L, uy = (by - ay) / L; g.moveTo(ax + ux * ea, ay + uy * ea); g.lineTo(bx - ux * eb, by - uy * eb);
      }
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      const i = s.acc === null ? -1 : T.findIndex((q) => q[2] === s.acc);
      if (i >= 0) { g.strokeStyle = rgba(p.alone, 0.7); g.lineWidth = 1.5; g.beginPath(); const A = T[i]!;
        for (const j of [i - 1, i + 1]) { const B = T[j]; if (B) { g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); } } g.stroke(); }
      g.fillStyle = pal.linea; for (const [x, y] of T) { g.beginPath(); g.arc(x, y, 2, 0, TONDO); g.fill(); } g.restore();
    }
    for (const q of s.soli) {
      const t = tintaSole(q.nLav, q.nVis, q.finite); const attiva = q.nLav > 0;
      { const h = impronta(`corona|${q.i}`); const S = this.sp.corona(pal, p, t, h % 3); const RC = q.rs * (attiva ? 5.4 : 4) * (0.9 + ((h >>> 8) % 100) / 500);
        g.save(); g.globalAlpha = attiva ? 1 : 0.72; g.translate(q.x, q.y); g.rotate(((h >>> 4) % 628) / 100); g.drawImage(S, -RC, -RC, RC * 2, RC * 2); g.restore(); }
      if (q.cintura) {
        const zz = Math.min(z, 1.4); const rb = q.ext ? q.ext + 2 : (q.raggioMondo - 4) * z; const fy = q.ext ? 0.88 : 0.62; const n = Math.min(140, q.cintura * 6 + 24);
        g.strokeStyle = pal.finita; g.globalAlpha = p.scuro ? 0.14 : 0.06; g.lineWidth = Math.max(3, 8 * zz); g.beginPath(); g.ellipse(q.x, q.y, rb + 4 * zz, (rb + 4 * zz) * fy, 0, 0, TONDO); g.stroke();
        g.fillStyle = pal.finita;
        for (let k = 0; k < n; k += 1) { const a = k * 2.399 + q.i; const w = rb + ((k * 37) % 11) * 0.8 * zz; const rr = Math.max(0.5, zz * (k % 7 === 0 ? 1.5 : 0.8)); g.globalAlpha = Math.sin(a) < 0 ? 0.32 : 0.6;
          g.beginPath(); g.arc(q.x + Math.cos(a) * w, q.y + Math.sin(a) * w * fy, rr, 0, TONDO); g.fill(); }
        g.globalAlpha = 1;
      }
      g.drawImage(this.sp.sole(pal, p, t), q.x - q.rs, q.y - q.rs, q.rs * 2, q.rs * 2);
      if (q.libere) { g.strokeStyle = pal.cielo; g.lineWidth = 1.5; g.beginPath(); g.arc(q.x, q.y, q.rs * 0.55, 0, TONDO); g.stroke(); }
    }
  }

  /** Lo scintillio sulle due tele che respirano in CSS: le stelle in due gruppi, i bagliori sulla seconda; mai sopra un sole. */
  private scintillio(brilli: readonly (Penna | null)[], s: ScenaCielo, T: SpriteTema, posto: Posto): void {
    const { W, H } = s; const cam = s.camera;
    const suSole = (x: number, y: number): boolean => s.soli.some((q) => Math.hypot(x - q.x, y - q.y) < q.rs * 1.6 + 4);
    brilli.forEach((h, k) => {
      if (!h || k > 1) return; h.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); h.clearRect(0, 0, W, H);
      CIELO_RICH.stelle.forEach((q, i) => { if (i % 2 !== k) return; const [x, y, r] = posto(q, 1.25); if (x < -6 || y < -6 || x > W + 6 || y > H + 6 || suSole(x, y)) return;
        h.globalAlpha = 0.9; h.drawImage(T.punti[q.tinta]!, x - r, y - r, r * 2, r * 2); });
    });
    const h = brilli[1]; if (!h) return;
    for (const b of CIELO_RICH.bagliori) {
      const sh = 0.5; const x = giro(b.x - cam.x * cam.z * sh, 3400) + W / 2, y = giro(b.y - cam.y * cam.z * sh, 2400) + H / 2;
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20 || suSole(x, y)) continue;
      h.save(); h.translate(x, y); h.rotate(b.rot); h.globalAlpha = 0.85; h.drawImage(T.bagliore, -b.s, -b.s, b.s * 2, b.s * 2); h.restore();
    }
  }
}

/** Le orbite di un sistema sul fondo (B12 `orbiteSistema12`), una volta per raggio: il filo di cielo dei corpi, disegnato dopo, copre la linea accanto al bordo. */
export function orbite(g: Penna, pal: Tavolozza, q: SoleCielo): void {
  const raggi = [...new Set(q.raggi.map((r) => Math.round(r * 10) / 10))]; if (!raggi.length) return;
  g.save(); g.strokeStyle = pal.linea; g.globalAlpha = pal.scuro ? 0.5 : 0.6; g.lineWidth = 1;
  g.beginPath(); for (const r of raggi) { g.moveTo(q.x + r, q.y); g.ellipse(q.x, q.y, r, r * 0.88, 0, 0, TONDO); } g.stroke(); g.restore();
}

/** I bagliori dei soli (B12 `aggiornaBagliori12`): un elemento per sole sotto la tela dei corpi, animato dal compositore. L'intensità viene dalle sessioni
    al lavoro (fino a 3) e, meno, dai token del progetto; il respiro ha un periodo diverso per ogni sole (5-9 s). Qui solo i numeri: l'elemento lo fa la schermata. */
export interface BaglioreSole { readonly i: number; readonly x: number; readonly y: number; readonly lato: number; readonly alfa: number; readonly colore: string; readonly periodo: number; readonly ritardo: number }
const COLORI_BAGLIORE: Readonly<Record<Tinta, { scuro: string; chiaro: string }>> = Object.freeze({
  caldo: { scuro: '255,214,160', chiaro: '255,190,110' }, neutro: { scuro: '255,241,214', chiaro: '255,214,140' }, freddo: { scuro: '196,214,255', chiaro: '170,195,240' } });
export function bagliori(soli: readonly SoleCielo[], scuro: boolean): BaglioreSole[] {
  return soli.map((q) => {
    const lav = Math.min(1, q.nLav / 3); const tok = q.tok !== null && q.tok > 0 ? Math.max(0, Math.min(1, (Math.log10(q.tok) - 4) / 3)) : 0; const forza = 0.18 + 0.55 * lav + 0.27 * tok;
    const h = impronta(`sole|${q.i}`); const raggio = q.rs * (2 + 1.2 * forza);
    return { i: q.i, x: q.x - raggio, y: q.y - raggio, lato: raggio * 2, alfa: (scuro ? 0.6 : 0.4) * forza, colore: COLORI_BAGLIORE[tintaSole(q.nLav, q.nVis, q.finite)][scuro ? 'scuro' : 'chiaro'],
      periodo: 5 + (h % 400) / 100, ritardo: -((h % 900) / 100) };
  });
}
