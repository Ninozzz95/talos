/*
 * Galaxy V2, il disegno della Minimal (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 4). Contratto: il bozzetto Minimal B13 (`disegnaTutto` :3007,
 * `disegnaFondo` :2966, `segno` :2846, `faro` :3077, `etichetta` :2990, `fissoMinimal13` :1842, `soleMinimal13` :1814, `luceMinimal13` :1824).
 * Due tele: il cielo FISSO (nebbia, polvere, linee fra i progetti, orbite, soli) si rifà solo quando cambia la sua firma o un raggio si sposta oltre
 * 1,5 px (il sole 0,75: `fissoDaRifare`); la tela VIVA ogni fotogramma (scie, fari, lampi, corpi, nomi). I corpi vanno alla fine, sopra soli e fari
 * di tutte le stelle, e «ti serve» per ultimo (`ordina`). Nessun testo inventato qui: nomi e frasi arrivano da chi chiama (le lingue stanno fuori).
 */
import { STATI, type Famiglia, type Motivo, type StatoGalaxy } from './stati.ts';
import { ORBITE, TONDO, ZOOM, esteso, ingombro, fissoDaRifare, type CorpoDisposto, type CorpoIn, type Fisso, type SistemaDisposto } from './disposizione.ts';
import { PaginaNomi, limitiDi, posaEtichette, type Posato, type Richiesta, type Riquadro } from './etichette.ts';

export const CAR = '"Instrument Sans", system-ui, sans-serif';
type Colore = 'cielo' | 'nc' | 'nf' | 'polvere' | 'sole' | 'linea' | 'testo' | 'tenue' | 'contorno' | 'anello' | 'serveAlone' | Famiglia | `${Famiglia}P`;
export type Tavolozza = Readonly<Record<Colore, string>> & { readonly scuro: boolean };
const famiglie = (pieni: string[], tenui: string[]): Record<Famiglia | `${Famiglia}P`, string> => {
  const F: Famiglia[] = ['serve', 'lavoro', 'errore', 'pausa', 'fermata', 'interrotta', 'finita', 'nuova', 'arrivo']; const o: Record<string, string> = {};
  F.forEach((f, i) => { o[f] = pieni[i]!; o[`${f}P`] = tenui[i]!; }); return o as Record<Famiglia | `${Famiglia}P`, string>;
};
/** Le due tavolozze del bozzetto (variabili --g-* e --st-* di temi.css, lette dal bozzetto in tutti e due i temi). */
export const TAVOLOZZE: Readonly<{ scuro: Tavolozza; chiaro: Tavolozza }> = Object.freeze({
  scuro: Object.freeze({ scuro: true, cielo: '#141519', nc: 'rgb(192 139 60 / 7%)', nf: 'rgb(141 170 162 / 6%)', polvere: '#d9d4c7', sole: '#efe9dc', linea: 'rgb(169 171 178 / 16%)',
    testo: '#f3f1ec', tenue: '#a9abb2', contorno: 'rgb(20 21 25 / 88%)', anello: '#efc57e', serveAlone: 'rgb(252 221 134 / 16%)',
    ...famiglie(['#fcdd86', '#3776bf', '#d04237', '#8464b9', '#70757e', '#3c8077', '#6f7480', '#71757c', '#567a86'],
      ['#fcdd86', '#6699d3', '#de7770', '#a18aca', '#91969e', '#4ca397', '#91959f', '#92959c', '#769aa8']) }),
  chiaro: Object.freeze({ scuro: false, cielo: '#ece9e2', nc: 'rgb(155 104 35 / 6%)', nf: 'rgb(105 107 112 / 5%)', polvere: '#6e675c', sole: '#3b3630', linea: 'rgb(90 92 98 / 22%)',
    testo: '#232427', tenue: '#5a5c62', contorno: 'rgb(236 233 226 / 90%)', anello: '#6f4815', serveAlone: 'rgb(156 115 4 / 16%)',
    ...famiglie(['#9c7304', '#16304c', '#581915', '#362653', '#2d2f32', '#183430', '#2c2e33', '#2d2f32', '#223136'],
      ['#725503', '#16304c', '#581915', '#362653', '#2d2f32', '#183430', '#2c2e33', '#2d2f32', '#223136']) }),
});
/** La tinta del sole dal dato vero (B12 `tintaSole12`): caldo se qualcuno lavora, neutro se le vive sono ferme, freddo se tutte finite. */
const TINTE = Object.freeze({ caldo: { scuro: '#ffb35c', chiaro: '#d9822b' }, freddo: { scuro: '#8fb4ff', chiaro: '#5f86c9' } });
type Tinta = 'caldo' | 'neutro' | 'freddo';
export const tintaSole = (nLav: number, nVis: number, finite: number): Tinta => (nLav > 0 ? 'caldo' : nVis > finite ? 'neutro' : 'freddo');
/** La polvere del cielo: 260 granelli fissi (bozzetto :2865), con la parallasse 0,3 della camera. */
export const FONDO = Object.freeze(Array.from({ length: 260 }, (_, i) => ({ x: ((i * 811) % 3400) - 1700, y: ((i * 547) % 2400) - 1200, r: ((i * 7) % 12) / 10 + 0.25, f: (i * 13) % 3 })));

const rgbDi = (c: string): number[] => { const s = c.trim(); if (s.startsWith('#')) return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return (s.match(/[\d.]+/gu) ?? ['0', '0', '0']).slice(0, 3).map(Number); };
const rgba = (c: string, a: number): string => { const [r, g, b] = rgbDi(c); return `rgba(${r},${g},${b},${a})`; };
const mescola = (c: string, k: string, t: number): string => { const a = rgbDi(c), b = rgbDi(k); return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(',')})`; };
const lwServe = (r: number): number => Math.max(2.6, r * 0.24);

export type Penna = CanvasRenderingContext2D;
export type CreaTela = (n: number) => HTMLCanvasElement;
/** Gli sprite fatti una volta per tema e tinta: l'alone del sole e la luce dei corpi tondi (prima un gradiente nuovo a ogni fotogramma). */
export class SpriteMinimal {
  private readonly soli = new Map<string, { disco: string; alone: HTMLCanvasElement }>();
  private readonly luci = new Map<boolean, HTMLCanvasElement>();
  private readonly crea: CreaTela;
  constructor(crea: CreaTela) { this.crea = crea; }
  private tela(n: number, f: (h: Penna, n: number) => void): HTMLCanvasElement { const c = this.crea(n); c.width = n; c.height = n; f(c.getContext('2d')!, n); return c; }
  sole(pal: Tavolozza, t: Tinta): { disco: string; alone: HTMLCanvasElement } {
    const k = `${pal.sole}|${t}|${pal.scuro ? 1 : 0}`; let c = this.soli.get(k); if (c) return c;
    const tinta = t === 'neutro' ? null : TINTE[t][pal.scuro ? 'scuro' : 'chiaro']; const disco = tinta ? mescola(pal.sole, tinta, pal.scuro ? 0.3 : 0.34) : pal.sole;
    const base = pal.scuro ? disco : tinta ? mescola('#9b6823', tinta, 0.6) : '#9b6823'; const a = pal.scuro ? 0.26 : 0.18;
    const alone = this.tela(128, (h, n) => { const r = n / 2; const gr = h.createRadialGradient(r, r, 0, r, r, r); gr.addColorStop(0, rgba(base, a)); gr.addColorStop(0.48, rgba(base, a * 0.8));
      gr.addColorStop(0.7, rgba(base, a * 0.22)); gr.addColorStop(1, rgba(base, 0)); h.fillStyle = gr; h.fillRect(0, 0, n, n); });
    c = { disco, alone }; this.soli.set(k, c); return c;
  }
  luce(scuro: boolean): HTMLCanvasElement {
    let S = this.luci.get(scuro); if (S) return S;
    S = this.tela(96, (h, n) => { const r0 = n / 2; h.beginPath(); h.arc(r0, r0, r0, 0, TONDO); h.clip();
      const om = h.createLinearGradient(0, 0, n, 0); om.addColorStop(0, `rgba(0,0,0,${scuro ? 0.42 : 0.3})`); om.addColorStop(0.42, `rgba(0,0,0,${scuro ? 0.16 : 0.1})`);
      om.addColorStop(0.6, 'rgba(0,0,0,0)'); h.fillStyle = om; h.fillRect(0, 0, n, n);
      const lu = h.createRadialGradient(n * 0.7, n * 0.36, 0, n * 0.7, n * 0.36, n * 0.42); lu.addColorStop(0, `rgba(255,255,255,${scuro ? 0.3 : 0.38})`); lu.addColorStop(1, 'rgba(255,255,255,0)');
      h.fillStyle = lu; h.fillRect(0, 0, n, n);
      h.globalCompositeOperation = 'destination-in'; const m = h.createRadialGradient(r0, r0, 0, r0, r0, r0); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.72, 'rgba(0,0,0,1)');
      m.addColorStop(1, 'rgba(0,0,0,0)'); h.fillStyle = m; h.fillRect(0, 0, n, n); });
    this.luci.set(scuro, S); return S;
  }
}

/* ---------- i segni: la forma di ogni stato (WCAG 1.4.1: lo stato si legge anche in grigio) ---------- */
function mano(g: Penna, x: number, y: number, s: number, col: string): void {
  g.save(); g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = Math.max(1, s * 0.22);
  for (let i = 0; i < 4; i += 1) { const fx = x - s * 0.5 + i * s * 0.33; g.beginPath(); g.moveTo(fx, y + s * 0.1); g.lineTo(fx, y - s * (0.55 + (i === 1 || i === 2 ? 0.15 : 0))); g.stroke(); }
  g.beginPath(); g.ellipse(x, y + s * 0.3, s * 0.62, s * 0.42, 0, 0, TONDO); g.fill(); g.restore();
}
export function distintivo(g: Penna, pal: Tavolozza, mot: Motivo, x: number, y: number, s: number): void {
  const tipo = mot.tipo === 'agente' ? (mot.dentro?.tipo ?? 'permesso') : mot.tipo;
  g.beginPath(); g.arc(x, y, s, 0, TONDO); g.fillStyle = pal.cielo; g.fill(); g.lineWidth = Math.max(1.2, s * 0.22); g.strokeStyle = pal.serve; g.stroke();
  if (tipo === 'permesso') mano(g, x, y, s * 0.62, pal.serveP);
  else { g.fillStyle = pal.serveP; g.font = `700 ${Math.round(s * 1.25)}px ${CAR}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tipo === 'domanda' ? '?' : '≡', x, y + s * 0.05); }
  if (mot.tipo === 'agente') { g.beginPath(); g.arc(x + s * 0.85, y + s * 0.85, s * 0.34, 0, TONDO); g.fillStyle = pal.lavoro; g.fill(); }
}
/** Il filo di cielo attorno a un corpo: lo stacca da ciò che ha sotto (3,2 px; 2,4 per le lune). */
const filo = (g: Penna, pal: Tavolozza, x: number, y: number, rr: number, spazio: number): void => { g.fillStyle = pal.cielo; g.beginPath(); g.arc(x, y, rr + spazio, 0, TONDO); g.fill(); };
function filoTriangolo(g: Penna, pal: Tavolozza, x: number, y: number, r: number): void {
  const k = r * 1.35; g.save(); g.fillStyle = pal.cielo; g.strokeStyle = pal.cielo; g.lineJoin = 'round'; g.lineWidth = Math.max(1, r * 0.25) + 3.2 * 2;
  g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.92, y + k * 0.62); g.lineTo(x - k * 0.92, y + k * 0.62); g.closePath(); g.fill(); g.stroke(); g.restore();
}
export interface OpzioniSegno { alfa?: number; filo?: boolean; motivo?: Motivo | null; nLune?: number; faseLune?: number; verso?: number }
export function segno(g: Penna, pal: Tavolozza, st: StatoGalaxy, x: number, y: number, r: number, o: OpzioniSegno = {}): void {
  const S = STATI[st] ?? STATI.finita; const col = pal[S.fam]; g.save(); g.globalAlpha *= o.alfa ?? 1; g.fillStyle = col; g.strokeStyle = col;
  switch (S.forma) {
    case 'disco': case 'lune': g.beginPath(); g.arc(x, y, r, 0, TONDO); g.fill(); break;
    case 'anello': g.lineWidth = Math.max(1.6, r * 0.38); g.setLineDash([Math.max(2, r * 0.5), Math.max(1.5, r * 0.32)]); g.beginPath(); g.arc(x, y, r * 0.85, 0, TONDO); g.stroke(); break;
    case 'serve': g.beginPath(); g.arc(x, y, r * 1.12, 0, TONDO); g.fill(); g.lineWidth = lwServe(r); g.beginPath(); g.arc(x, y, r * 1.12 + Math.max(2.5, r * 0.45), 0, TONDO); g.stroke(); break;
    case 'triangolo': {
      const k = r * 1.35; g.beginPath(); g.moveTo(x, y - k); g.lineTo(x + k * 0.92, y + k * 0.62); g.lineTo(x - k * 0.92, y + k * 0.62); g.closePath(); g.lineJoin = 'round';
      g.lineWidth = Math.max(1, r * 0.25); g.fill(); g.stroke();
      if (r >= 4.5) { g.fillStyle = pal.cielo; g.fillRect(x - r * 0.12, y - k * 0.42, r * 0.24, k * 0.58); g.beginPath(); g.arc(x, y + k * 0.36, r * 0.14, 0, TONDO); g.fill(); }
      break;
    }
    case 'barre': { const w = r * 0.62, h = r * 1.9, gap = r * 0.42; g.beginPath(); g.roundRect(x - gap / 2 - w, y - h / 2, w, h, w * 0.3); g.roundRect(x + gap / 2, y - h / 2, w, h, w * 0.3);
      g.fill(); break; }
    case 'quadrato': { const l = r * 1.62; g.beginPath(); g.roundRect(x - l / 2, y - l / 2, l, l, l * 0.18); g.fill(); break; }
    case 'freccia': {
      g.lineWidth = Math.max(1.6, r * 0.42); g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r * 0.88, -Math.PI * 0.35, Math.PI * 1.35); g.stroke();
      const a = -Math.PI * 0.35, ax = x + Math.cos(a) * r * 0.88, ay = y + Math.sin(a) * r * 0.88, s = r * 0.62;
      g.beginPath(); g.moveTo(ax + s * 0.9, ay - s * 0.1); g.lineTo(ax - s * 0.25, ay - s * 0.75); g.lineTo(ax - s * 0.2, ay + s * 0.55); g.closePath(); g.fill(); break;
    }
    case 'tratteggio': g.lineWidth = Math.max(1.4, r * 0.3); g.setLineDash([Math.max(2, r * 0.42), Math.max(2, r * 0.42)]); g.beginPath(); g.arc(x, y, r * 0.9, 0, TONDO); g.stroke(); break;
    case 'spunta':
      g.lineWidth = Math.max(1.3, r * 0.26); g.beginPath(); g.arc(x, y, r * 0.88, 0, TONDO); g.stroke();
      if (r >= 4.5) {
        g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, r * 0.22); g.beginPath(); g.moveTo(x - r * 0.42, y + r * 0.02); g.lineTo(x - r * 0.1, y + r * 0.34);
        g.lineTo(x + r * 0.45, y - r * 0.32); g.stroke();
      }
      break;
    case 'cometa': {
      const a = o.verso ?? -0.6; const lx = Math.cos(a), ly = Math.sin(a); const gr = g.createLinearGradient(x, y, x - lx * r * 7, y - ly * r * 7); gr.addColorStop(0, col);
        gr.addColorStop(1, 'transparent');
      g.strokeStyle = gr; g.lineWidth = r * 0.9; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - lx * r * 7, y - ly * r * 7); g.stroke();
      g.fillStyle = col; g.beginPath(); g.moveTo(x + lx * r * 1.2, y + ly * r * 1.2); g.lineTo(x - ly * r * 0.8, y + lx * r * 0.8); g.lineTo(x - lx * r * 0.9, y - ly * r * 0.9);
        g.lineTo(x + ly * r * 0.8, y - lx * r * 0.8);
      g.closePath(); g.fill(); break;
    }
  }
  g.restore();
  if (S.forma === 'lune') {
    const n = Math.min(o.nLune ?? 2, 4); g.save(); g.globalAlpha *= o.alfa ?? 1; /* il bozzetto disegnava le lune piene anche fuori dal filtro */
    for (let i = 0; i < n; i += 1) {
      const a = (o.faseLune ?? 0) + i * (TONDO / n); const mr = Math.max(2.2, r * 0.36); const dd = Math.max(r * 2, r + mr + 3); const mx = x + Math.cos(a) * dd, my = y + Math.sin(a) * dd;
      if (o.filo) filo(g, pal, mx, my, mr, 2.4); g.beginPath(); g.arc(mx, my, mr, 0, TONDO); g.fillStyle = pal.lavoro; g.fill();
    }
    g.restore();
  }
  if (st === 'serve' && o.motivo) distintivo(g, pal, o.motivo, x + r * 1.6, y - r * 1.6, Math.max(5.5, r * 0.85));
}
/** Luce e ombra leggere sui corpi tondi (al lavoro, con agenti, ti serve), dentro l'orlo pieno di 2,4 px: il bordo resta il colore dello stato. */
function luce(g: Penna, sp: SpriteMinimal, pal: Tavolozza, st: StatoGalaxy, x: number, y: number, r: number, verso: number, alfa: number): void {
  const f = STATI[st]?.forma; if (f !== 'disco' && f !== 'lune' && f !== 'serve') return; const rr = (f === 'serve' ? r * 1.12 : r) - 2.4; if (rr < 3.6) return;
  g.save(); g.globalAlpha *= alfa; g.translate(x, y); g.rotate(verso); g.drawImage(sp.luce(pal.scuro), -rr, -rr, rr * 2, rr * 2); g.restore();
}
export interface Momento { readonly ora: number; readonly tMoto: number; readonly tDissolvenze: number; readonly calma: boolean; readonly fermo: boolean; readonly faro?: 'minimal' | 'alone' }
/** Il faro di «ti serve»: due onde che si allargano; fermo o col movimento ridotto un alone che respira, mai spento. */
export function faro(g: Penna, pal: Tavolozza, x: number, y: number, r: number, m: Momento): void {
  g.save(); g.strokeStyle = pal.serve;
  if (m.calma || m.fermo || m.faro === 'alone') {
    const k = m.fermo ? 0.7 : 0.5 + 0.5 * Math.sin((m.tDissolvenze / 3.2) * TONDO);
    g.fillStyle = pal.serveAlone; g.globalAlpha = 0.6 + 0.4 * k; g.beginPath(); g.arc(x, y, r + 9, 0, TONDO); g.fill(); g.globalAlpha = 0.45 + 0.5 * k; g.lineWidth = 1.5; g.beginPath();
      g.arc(x, y, r + 9, 0, TONDO); g.stroke();
  } else for (let i = 0; i < 2; i += 1) { const k = ((m.tDissolvenze / 2.4) + i * 0.5) % 1; g.globalAlpha = (1 - k) * 0.85; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r + 2 + k * 22, 0, TONDO);
    g.stroke(); }
  g.restore();
}

/* ---------- la scena di un fotogramma: tutto già disposto (disposizione.ts), i testi già nella lingua di chi guarda ---------- */
export interface SistemaScena {
  readonly chiave: string; readonly sx: number; readonly sy: number; readonly disposto: SistemaDisposto;
  /** il raggio del sistema nel mondo (r12): la cintura di un sistema senza pianeti ci sta sopra */ readonly raggioMondo: number;
  /** gli stati mostrati di tutte le sue sessioni, cintura compresa */ readonly visti: readonly StatoGalaxy[];
  readonly nome: string; readonly riassunto: string; /** le chat libere: un anello di cielo sul sole */ readonly libere?: boolean;
}
export interface CometaScena { readonly id: string; readonly x: number; readonly y: number; readonly verso: number; readonly nome: string; readonly frase: string }
export interface AgenteScena { readonly nome: string; readonly stato: StatoGalaxy; readonly motivo: Motivo | null }
export interface TestiCorpo {
  readonly nome: (c: CorpoIn) => string; readonly frase: (c: CorpoIn) => string; readonly finite: (n: number) => string;
  readonly motivo?: (c: CorpoIn) => Motivo | null; readonly lune?: (c: CorpoIn) => number; readonly lampo?: (c: CorpoIn) => number; readonly agenti?: (c: CorpoIn) => readonly AgenteScena[];
}
export interface Scena {
  readonly W: number; readonly H: number; readonly dpr: number; readonly z: number; readonly centro: readonly [number, number]; readonly camera: readonly [number, number];
  readonly sistemi: readonly SistemaScena[]; readonly comete: readonly CometaScena[]; readonly testi: TestiCorpo;
  /** più di 100 sessioni: d'insieme solo i nomi di «ti serve» e di chi ha il fuoco */ readonly enorme: boolean;
}
export interface Scelte {
  readonly sopra?: string | null; readonly fuoco?: string | null; readonly scelto?: string | null;
  readonly passa?: (st: StatoGalaxy) => boolean; readonly zone?: readonly Riquadro[]; readonly nomi?: 'sempre' | 'vicino';
  /** L7 (WCAG 1.4.13): Esc ha chiuso il nome del pianeta col fuoco; l'anello resta */ readonly fuocoSenzaNome?: boolean;
  /** il sole col fuoco della tastiera: il suo anello tratteggiato (bozzetto Minimal :774) */ readonly stella?: string | null;
}
/** Un fotogramma della Minimal: i corpi da colpire, quanti nomi, e il riquadro del nome del pianeta col fuoco (null se non c'è). */
export interface EsitoMinimal { bersagli: Bersaglio[]; nomi: number; nomeFuoco: Riquadro | null }
export type Livello = 'galassia' | 'progetto' | 'sessione';
export const livelloDi = (z: number): Livello => (z < ZOOM.progetto ? 'galassia' : z < ZOOM.sessione ? 'progetto' : 'sessione');
export interface Bersaglio {
  readonly k: 'stella' | 'pianeta' | 'cintura' | 'cometa'; readonly id: string; readonly x: number; readonly y: number; readonly r: number; readonly occupa: number;
  /** di un pianeta: lo stato, il raggio del corpo e il bordo esterno del segno */ readonly stato?: StatoGalaxy; readonly rc?: number; readonly ext?: number;
}
interface Riga { readonly t: string; readonly px: number; readonly col?: string; readonly peso?: number }
type Nome = Richiesta & { readonly righe: readonly Riga[] };
interface Dopo { readonly serve: boolean; readonly f: () => void }
/** Disegno sopra tutto: prima i più grandi, «ti serve» per ultimo (bozzetto `ordinaDisegno` :1254). */
export const ordina = (l: readonly CorpoDisposto[]): CorpoDisposto[] => [...l].sort((a, b) => Number(a.corpo.stato === 'serve') - Number(b.corpo.stato === 'serve') || b.r - a.r);
/** Il cielo di base: il colore del tema, due veli di nebbia, la polvere con la parallasse; le due tele dei bagliori, se ci sono. */
export function disegnaFondo(g: Penna, s: Scena, pal: Tavolozza, bagliori: readonly (Penna | null)[] = []): void {
  const { W, H } = s; g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); g.fillStyle = pal.cielo; g.fillRect(0, 0, W, H);
  const [nx, ny] = s.centro;
  const n1 = g.createRadialGradient(nx, ny, 0, nx, ny, Math.max(W, H) * 0.75); n1.addColorStop(0, pal.nc); n1.addColorStop(1, 'transparent'); g.fillStyle = n1; g.fillRect(0, 0, W, H);
  const n2 = g.createRadialGradient(nx + W * 0.35, ny - H * 0.3, 0, nx + W * 0.35, ny - H * 0.3, W * 0.5); n2.addColorStop(0, pal.nf); n2.addColorStop(1, 'transparent'); g.fillStyle = n2;
    g.fillRect(0, 0, W, H);
  const pos = (q: { x: number; y: number }): [number, number] => [((q.x - s.camera[0] * 0.3) % 3400 + 3400) % 3400 - 1700 + W / 2, ((q.y - s.camera[1] * 0.3) % 2400 + 2400) % 2400 - 1200 + H / 2];
  g.fillStyle = pal.polvere;
  for (const q of FONDO) { const [x, y] = pos(q); if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue; g.globalAlpha = q.f === 0 ? 0.55 : 0.28; g.fillRect(x, y, q.r, q.r); }
  g.globalAlpha = 1;
  bagliori.forEach((h, quale) => {
    if (!h) return; h.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); h.clearRect(0, 0, W, H); h.fillStyle = pal.polvere; h.strokeStyle = pal.polvere;
    FONDO.forEach((q, i) => {
      if (i % 6 !== (quale === 0 ? 0 : 3)) return; const [x, y] = pos(q);
      h.globalAlpha = 0.75; h.beginPath(); h.arc(x, y, q.r + 0.5, 0, TONDO); h.fill();
      if (i % 18 === 0) { h.globalAlpha = 0.35; h.lineWidth = 0.8; h.beginPath(); h.moveTo(x - 6, y); h.lineTo(x + 6, y); h.moveTo(x, y - 6); h.lineTo(x, y + 6); h.stroke(); }
    });
  });
}
interface FissoSistema { readonly sx: number; readonly sy: number; readonly rs: number; readonly raggi: number[]; readonly extC: number; readonly tinta: Tinta; readonly nLav: number }

/** Il disegno della Minimal: tiene il cielo fisso fra un fotogramma e l'altro e lo rifà solo quando serve. */
export class DisegnoMinimal {
  private ultimo: Fisso | null = null;
  /** quante volte si è rifatto il cielo fisso: serve alle misure */ fissiRifatti = 0;
  private readonly sp: SpriteMinimal;
  constructor(crea: CreaTela) { this.sp = new SpriteMinimal(crea); }
  /** Un fotogramma: `fisso` è il cielo fermo (si tocca solo se serve), `vivo` la tela di sopra. `fondo` forza il cielo fisso (tema, finestra, ritorno). */
  disegna(fisso: Penna, vivo: Penna, s: Scena, pal: Tavolozza, m: Momento, sc: Scelte = {}, fondo = false, bagliori: readonly (Penna | null)[] = []): EsitoMinimal {
    const { W, H, z } = s; const liv = livelloDi(z); const passa = sc.passa ?? (() => true);
    const g = vivo; g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0); g.clearRect(0, 0, W, H);
    const bers: Bersaglio[] = []; const nomi: Nome[] = []; const dopo: Dopo[] = []; const fissi: FissoSistema[] = [];
    const respiro = (periodo: number): number => (m.fermo ? 0.75 : 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((m.tDissolvenze / periodo) * TONDO)));
    const ext = new Map<string, number>();
    for (const st of s.sistemi) {
      const d = st.disposto; const ingS = Math.max(st.raggioMondo * z, d.ext); ext.set(st.chiave, d.ext);
      if (st.sx < -ingS - 60 || st.sy < -ingS - 60 || st.sx > W + ingS + 60 || st.sy > H + ingS + 60) continue;
      const conti = new Map<StatoGalaxy, number>(); let haServe = false, nLav = 0;
      for (const v of st.visti) { conti.set(v, (conti.get(v) ?? 0) + 1); if (v === 'serve') haServe = true; if (STATI[v].fam === 'lavoro') nLav += 1; }
      const corpi = ordina(d.corpi); const rs = d.rs;
      const raggi = [...new Set(corpi.filter((P) => P.R && passa(P.corpo.stato)).map((P) => Math.round(P.R * 10) / 10))];
      fissi.push({ sx: st.sx, sy: st.sy, rs, raggi, extC: d.cintura.length ? d.ext : 0, tinta: tintaSole(nLav, st.visti.length, conti.get('finita') ?? 0), nLav });
      if (st.libere) { g.strokeStyle = pal.cielo; g.lineWidth = 1.5; g.beginPath(); g.arc(st.sx, st.sy, rs * 0.55, 0, TONDO); g.stroke(); }
      if (haServe && liv === 'galassia') faro(g, pal, st.sx, st.sy, rs + 6, m);
      const rStella = Math.max(14, rs + 4); bers.push({ k: 'stella', id: st.chiave, x: st.sx, y: st.sy, r: rStella, occupa: rStella });
      if (sc.stella === st.chiave) {
        const anello = (): void => { g.save(); g.strokeStyle = pal.anello; g.lineWidth = 2; g.setLineDash([3, 3]); g.beginPath(); g.arc(st.sx, st.sy, rs + 7, 0, TONDO); g.stroke(); g.restore(); };
        dopo.push({ serve: true, f: anello });
      }
      nomi.push({ id: `stella:${st.chiave}`, forte: true, x: st.sx, y: st.sy, r: rs + 2, w: 0, h: 0, righe: [{ t: st.nome, px: liv === 'galassia' ? 15 : 17 },
        { t: st.riassunto, px: 12, col: haServe ? pal.serveP : pal.tenue, peso: haServe ? 600 : 500 }] });
      for (const P of corpi) this.pianeta(g, s, pal, m, sc, st, P, liv, passa, respiro, dopo, bers, nomi);
      if (d.cintura.length) {
        const a = -0.35; const Rc = d.ext || (st.raggioMondo - 4) * z; const bx = st.sx + Math.cos(a) * Rc, by = st.sy + Math.sin(a) * Rc * (d.ext ? ORBITE.fy : 0.62);
        g.fillStyle = pal.finita; for (let k = -2; k <= 2; k += 1) { g.beginPath(); g.arc(bx + k * 4, by, 1.6, 0, TONDO); g.fill(); }
        bers.push({ k: 'cintura', id: st.chiave, x: bx, y: by, r: 14, occupa: 9 });
        if (liv !== 'galassia') nomi.push({ id: `cintura:${st.chiave}`, x: bx, y: by, r: 10, w: 0, h: 0, righe: [{ t: s.testi.finite(d.cintura.length), px: 12, peso: 500, col: pal.finitaP }] });
      }
    }
    this.fisso(fisso, s, pal, fissi, ext, sc, fondo, bagliori);
    for (const cm of s.comete) {
      segno(g, pal, 'arrivo', cm.x, cm.y, 4.2, { verso: cm.verso, alfa: passa('arrivo') ? 1 : 0.2 }); bers.push({ k: 'cometa', id: cm.id, x: cm.x, y: cm.y, r: 12, occupa: 7 });
      if (liv !== 'galassia') nomi.push({ id: `cometa:${cm.id}`, x: cm.x, y: cm.y, r: 6, w: 0, h: 0, righe: [{ t: cm.nome, px: 12.5, peso: 500 }, { t: cm.frase, px: 12, col: pal.arrivoP }] });
    }
    for (const x of dopo) if (!x.serve) x.f(); /* «ti serve» sopra i corpi di tutte le stelle, non solo della sua (il bozzetto: solo della sua) */
    for (const x of dopo) if (x.serve) x.f();
    const posati = this.nomi(g, s, pal, nomi, bers, sc);
    return { bersagli: bers, nomi: posati.size, nomeFuoco: sc.fuoco ? posati.get(`pianeta:${sc.fuoco}`)?.riquadro ?? null : null };
  }

  private pianeta(g: Penna, s: Scena, pal: Tavolozza, m: Momento, sc: Scelte, st: SistemaScena, P: CorpoDisposto, liv: Livello, passa: (x: StatoGalaxy) => boolean,
    respiro: (p: number) => number, dopo: Dopo[], bers: Bersaglio[], nomi: Nome[]): void {
    const { px, py, r, a } = P; const c = P.corpo; const v = c.stato; const alfa = passa(v) ? 1 : 0.16; const sx = st.sx, sy = st.sy;
    if ((v === 'lavoro' || v === 'agenti') && alfa === 1) {
      const R = P.R, w = Math.min(0.9, 40 / R);
      g.save(); g.globalAlpha = (m.calma ? respiro(3.2) : 0.9) * 0.6; g.strokeStyle = pal.lavoro; g.lineWidth = Math.max(1.5, r * 0.55); g.lineCap = 'round';
      g.beginPath(); g.ellipse(sx, sy, R, R * ORBITE.fy, 0, a - 0.5 * w, a); g.stroke(); g.restore();
      if (m.calma) { g.save(); g.globalAlpha = respiro(3.2); g.strokeStyle = pal.lavoro; g.lineWidth = 1.4; g.beginPath(); g.arc(px, py, r + 4, 0, TONDO); g.stroke(); g.restore(); }
    }
    if (v === 'serve' && alfa === 1) faro(g, pal, px, py, esteso('serve', r) + 1, m);
    const lampo = m.ora - (s.testi.lampo?.(c) ?? 0);
    if (lampo < 1200 && alfa === 1) {
      const k = lampo / 1200; g.save(); g.strokeStyle = pal[STATI[v].fam]; g.lineWidth = 2; g.globalAlpha = m.calma ? 1 - k : (1 - k) * 0.9;
      g.beginPath(); g.arc(px, py, r + 3 + (m.calma ? 6 : k * 26), 0, TONDO); g.stroke(); g.restore();
    }
    const motivo = s.testi.motivo?.(c) ?? null; const nLune = s.testi.lune?.(c) || 1;
    const serve = v === 'serve';
    dopo.push({ serve, f: () => {
      g.save(); g.globalAlpha = alfa; if (v === 'errore') filoTriangolo(g, pal, px, py, r); else filo(g, pal, px, py, esteso(v, r), 3.2); g.restore();
      segno(g, pal, v, px, py, r, { alfa, filo: true, motivo, nLune, faseLune: m.tMoto * 0.8 }); luce(g, this.sp, pal, v, px, py, r, Math.atan2(sy - py, sx - px), alfa);
    } });
    const sopra = sc.sopra === c.id, fuoco = sc.fuoco === c.id, scelto = sc.scelto === c.id; const fuocoNome = fuoco && !sc.fuocoSenzaNome;
    if (sopra || fuoco || scelto) dopo.push({ serve, f: () => {
      g.save(); g.strokeStyle = pal.anello; g.lineWidth = 2; if (fuoco && !sopra) g.setLineDash([3, 3]); g.beginPath(); g.arc(px, py, r + (v === 'serve' ? 9 : 7), 0, TONDO); g.stroke(); g.restore();
    } });
    bers.push({ k: 'pianeta', id: c.id, x: px, y: py, r: Math.max(12, ingombro(v, r) + 2), occupa: ingombro(v, r) + 1.1, stato: v, rc: r, ext: esteso(v, r) });
    const conNomi = (sc.nomi ?? 'sempre') === 'sempre' ? (v !== 'finita' && v !== 'nuova') || liv !== 'galassia' : liv !== 'galassia';
    if (alfa === 1 && (v === 'serve' || (conNomi && !(s.enorme && liv === 'galassia')) || sopra || fuocoNome || scelto)) {
      nomi.push({ id: `pianeta:${c.id}`, sessione: true, forte: v === 'serve' || scelto, vip: sopra || fuocoNome || scelto, serve: v === 'serve', x: px, y: py, r: ingombro(v, r) + 1.6, w: 0, h: 0,
        righe: [{ t: s.testi.nome(c), px: liv === 'sessione' ? 15 : 13.5 }, { t: s.testi.frase(c), px: 12, col: pal[`${STATI[v].fam}P`] }] });
    }
    const agenti = liv === 'sessione' && alfa === 1 ? s.testi.agenti?.(c) ?? [] : [];
    agenti.forEach((ag, k) => {
      const aa = m.tMoto * 0.8 + k * (TONDO / agenti.length); const ax = px + Math.cos(aa) * (r * 2 + 16), ay = py + Math.sin(aa) * (r * 2 + 16);
      segno(g, pal, ag.stato, ax, ay, 3.6, { motivo: ag.motivo }); nomi.push({ id: `agente:${c.id}:${k}`, x: ax, y: ay, r: 5, w: 0, h: 0, righe: [{ t: ag.nome, px: 12, peso: 500, col: pal.tenue }] });
    });
  }

  private fisso(g: Penna, s: Scena, pal: Tavolozza, fissi: readonly FissoSistema[], ext: ReadonlyMap<string, number>, sc: Scelte, fondo: boolean, bagliori: readonly (Penna | null)[]): void {
    const f1 = (v: number): number => Math.round(v * 10) / 10; const passaFinite = (sc.passa ?? (() => true))('finita');
    const firma = `${f1(s.camera[0])}|${f1(s.camera[1])}|${s.z.toFixed(4)}|${s.W}x${s.H}|${s.dpr}|${passaFinite}|`
      + `${pal.scuro ? 1 : 0}|${pal.cielo}|${pal.nc}|${pal.nf}|${pal.polvere}|${pal.sole}|${pal.linea}|`
      + fissi.map((q) => `${f1(q.sx)},${f1(q.sy)},${q.raggi.length},${q.extC ? 1 : 0},${q.tinta}`).join(';');
    const adesso: Fisso = { firma, sistemi: [...fissi.map((q) => ({ rs: q.rs, ext: q.extC, raggi: q.raggi })), ...[...ext.values()].map((e) => ({ rs: 0, ext: e, raggi: [] }))] };
    if (!fondo && !fissoDaRifare(this.ultimo, adesso)) return;
    this.ultimo = adesso; this.fissiRifatti += 1;
    disegnaFondo(g, s, pal, bagliori); g.save(); g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    if (s.sistemi.length >= 2) {
      g.save(); g.strokeStyle = pal.linea; g.lineWidth = 1; g.setLineDash([2, 7]); g.globalAlpha = 0.5; g.beginPath();
      for (let k = 1; k < s.sistemi.length; k += 1) {
        const A = s.sistemi[k - 1]!, B = s.sistemi[k]!; const L = Math.hypot(B.sx - A.sx, B.sy - A.sy);
        const ea = (ext.get(A.chiave) || 30) + 8, eb = (ext.get(B.chiave) || 30) + 8; if (L <= ea + eb + 12) continue;
        const ux = (B.sx - A.sx) / L, uy = (B.sy - A.sy) / L; g.moveTo(A.sx + ux * ea, A.sy + uy * ea); g.lineTo(B.sx - ux * eb, B.sy - uy * eb);
      }
      g.stroke(); g.restore();
    }
    for (const q of fissi) {
      g.save(); g.strokeStyle = pal.linea; g.lineWidth = 1; g.globalAlpha = pal.scuro ? 0.5 : 0.6; g.beginPath();
      for (const r of q.raggi) { g.moveTo(q.sx + r, q.sy); g.ellipse(q.sx, q.sy, r, r * ORBITE.fy, 0, 0, TONDO); } g.stroke();
      if (q.extC) { g.setLineDash([1, 5]); g.beginPath(); g.ellipse(q.sx, q.sy, q.extC + 2, (q.extC + 2) * ORBITE.fy, 0, 0, TONDO); g.stroke(); }
      g.restore();
      const so = this.sp.sole(pal, q.tinta); const RH = q.rs * 2.1;
      g.save(); g.globalAlpha = q.nLav > 0 ? 1 : 0.7; g.drawImage(so.alone, q.sx - RH, q.sy - RH, RH * 2, RH * 2); g.restore();
      g.fillStyle = so.disco; g.beginPath(); g.arc(q.sx, q.sy, q.rs, 0, TONDO); g.fill();
    }
    g.restore();
  }

  /** I nomi: misurati, posati senza incroci (etichette.ts), poi il filo e il testo con il contorno del cielo. Ritorna i nomi posati. */
  private nomi(g: Penna, s: Scena, pal: Tavolozza, nomi: Nome[], bers: readonly Bersaglio[], sc: Scelte): Map<string, Posato> {
    const misurate: Nome[] = nomi.map((e) => {
      const [r0, r1] = e.righe as [Riga, Riga | undefined]; g.font = `600 ${r0.px}px ${CAR}`; let w = g.measureText(r0.t).width;
      if (r1) { g.font = `500 ${r1.px}px ${CAR}`; w = Math.max(w, g.measureText(r1.t).width); }
      return { ...e, w, h: r0.px + (r1 ? r1.px + 3 : 0) };
    });
    const corpi: Riquadro[] = bers.map((b) => [b.x - b.occupa, b.y - b.occupa, b.occupa * 2, b.occupa * 2]);
    const posati = posaEtichette(misurate, new PaginaNomi(limitiDi(s.W, s.H), corpi, sc.zone ?? []));
    const perId = new Map(misurate.map((e) => [e.id, e]));
    for (const [id, p] of posati) {
      const e = perId.get(id)!;
      if (p.filo) { g.save(); g.strokeStyle = pal.tenue; g.globalAlpha = 0.85; g.lineWidth = 1; g.beginPath(); g.moveTo(p.filo[0], p.filo[1]); g.lineTo(p.filo[2], p.filo[3]); g.stroke();
        g.restore(); }
      g.textAlign = 'left'; g.textBaseline = 'top'; g.lineJoin = 'round'; g.strokeStyle = pal.contorno; g.lineWidth = 4; let yy = p.y;
      for (const rg of e.righe) { g.font = `${rg.peso ?? 600} ${rg.px}px ${CAR}`; g.strokeText(rg.t, p.x, yy); g.fillStyle = rg.col ?? pal.testo; g.fillText(rg.t, p.x, yy); yy += rg.px + 3; }
    }
    return posati;
  }
}
