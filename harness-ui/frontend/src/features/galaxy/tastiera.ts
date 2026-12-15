/*
 * Galaxy V2, la tastiera della mappa (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 7: i 4 obblighi della B13). Funzioni pure, niente DOM.
 * - (1) ogni corpo si raggiunge: la mappa è UNA fermata del Tab (APG, widget composto) e dentro le frecce. ← e → seguono un giro fisso che passa
 *   da tutti i corpi disegnati (i sistemi nel loro ordine, in ognuno il sole, i pianeti nell'ordine del modello, la cintura), così nessun corpo
 *   resta fuori anche dove la regola dello spazio del bozzetto (`tastiTela` :3417, cono di 60°) non porterebbe mai; ↑ e ↓ restano quella regola.
 * - (2) WCAG 2.4.11: il corpo col fuoco sotto il pannello, sotto le barre o sul bordo fa spostare la camera (`daSpostare`), di quanto basta.
 * Hermes misura per prima la scheda del corpo col fuoco (`apps/desktop/src/app/starmap/render.ts:582-583`, «Tooltip on focus — measured first
 * so its rect joins the avoidance set»): qui il nome del corpo col fuoco ha lo stesso posto per primo (etichette.ts `vip`).
 */
import type { Area } from './disposizione.ts';

export type TipoCorpo = 'stella' | 'pianeta' | 'cintura' | 'cometa';
export interface CorpoTasti { readonly k: string; readonly id: string; readonly x: number; readonly y: number }
export interface SistemaTasti { readonly chiave: string; readonly ordine: number; readonly corpi: readonly { readonly id: string }[] }
export const RAGGIUNGIBILI: ReadonlySet<string> = new Set<TipoCorpo>(['stella', 'pianeta', 'cintura', 'cometa']);
/** Quanto spazio serve attorno al corpo col fuoco: l'anello (7-9 px), e un nome accanto (due righe, ~34 px) dentro l'area libera. */
export const MARGINE_FUOCO = Object.freeze({ x: 48, y: 40 });

const chiave = (b: { readonly k: string; readonly id: string }): string => `${b.k}:${b.id}`;

/**
 * Il giro di ← e →: ogni corpo una volta sola. I sistemi nel loro ordine fisso (il posto non cambia con la camera), dentro il sistema il
 * sole, i pianeti come il modello li elenca e la cintura delle finite; poi le comete (le automazioni in arrivo, L10-A A4) nell'ordine in cui
 * la scena le disegna; ciò che non sta in un sistema noto va in fondo.
 */
export function giroTastiera<B extends CorpoTasti>(bersagli: readonly B[], sistemi: readonly SistemaTasti[]): B[] {
  const per = new Map<string, B>(); for (const b of bersagli) if (RAGGIUNGIBILI.has(b.k) && !per.has(chiave(b))) per.set(chiave(b), b);
  const out: B[] = []; const preso = new Set<string>();
  const metti = (k: string): void => { const b = per.get(k); if (b && !preso.has(k)) { preso.add(k); out.push(b); } };
  for (const s of [...sistemi].sort((a, b) => a.ordine - b.ordine)) {
    metti(`stella:${s.chiave}`); for (const c of s.corpi) metti(`pianeta:${c.id}`); metti(`cintura:${s.chiave}`);
  }
  for (const k of per.keys()) if (k.startsWith('cometa:')) metti(k);
  for (const k of per.keys()) metti(k);
  return out;
}

/** Il passo di una freccia. Senza fuoco (o col fuoco su un corpo sparito) si parte dal primo del giro. */
export function passoFreccia<B extends CorpoTasti>(giro: readonly B[], da: { readonly k: string; readonly id: string } | null, tasto: string): B | null {
  if (!giro.length) return null;
  const i = da ? giro.findIndex((b) => b.k === da.k && b.id === da.id) : -1;
  if (i < 0) return tasto === 'ArrowLeft' || tasto === 'ArrowUp' ? giro[giro.length - 1]! : giro[0]!;
  if (tasto === 'ArrowRight') return giro[(i + 1) % giro.length]!;
  if (tasto === 'ArrowLeft') return giro[(i - 1 + giro.length) % giro.length]!;
  const dy = tasto === 'ArrowDown' ? 1 : tasto === 'ArrowUp' ? -1 : 0; if (!dy) return giro[i]!;
  const f = giro[i]!; let best: B | null = null; let d0 = Infinity;
  for (const b of giro) {
    if (b === f) continue; const vx = b.x - f.x, vy = b.y - f.y; const d = Math.hypot(vx, vy); if (d < 1) continue;
    const cos = (vy * dy) / d; if (cos < 0.5) continue; const costo = d * (2 - cos); if (costo < d0) { d0 = costo; best = b; }
  }
  return best ?? giro[(i + (dy > 0 ? 1 : giro.length - 1)) % giro.length]!;
}

/**
 * WCAG 2.4.11 (il fuoco non resta coperto): di quanti pixel spostare il corpo sullo schermo perché stia nell'area libera (a sinistra del
 * pannello, fra le barre) col suo margine. [0, 0] se è già a vista. Un'area più stretta del margine mette il corpo al centro.
 */
export function daSpostare(x: number, y: number, A: Area, m: { readonly x: number; readonly y: number } = MARGINE_FUOCO): [number, number] {
  const asse = (v: number, a: number, b: number, mm: number): number => {
    if (b - a < mm * 2) return (a + b) / 2 - v;
    if (v < a + mm) return a + mm - v; if (v > b - mm) return b - mm - v; return 0;
  };
  return [asse(x, A.x0, A.x1, m.x), asse(y, A.y0, A.y1, m.y)];
}

/**
 * WCAG 2.4.11 anche per ciò che galleggia DENTRO l'area libera (la minimappa accesa di Cielo8): se il corpo, già spostato di [dx, dy], sta
 * sotto uno di questi riquadri (col margine), si aggiunge lo spostamento più corto verso un lato che resta nell'area. Riquadri: [x, y, w, h].
 */
export function fuoriDaiRiquadri(x: number, y: number, riquadri: readonly (readonly number[])[], A: Area, m: { readonly x: number; readonly y: number } = MARGINE_FUOCO): [number, number] {
  let ox = 0, oy = 0;
  for (const [rx = 0, ry = 0, rw = 0, rh = 0] of riquadri) {
    const px = x + ox, py = y + oy;
    if (px <= rx - m.x || px >= rx + rw + m.x || py <= ry - m.y || py >= ry + rh + m.y) continue;
    const mosse: [number, number][] = [[0, ry - m.y - py], [rx + rw + m.x - px, 0], [rx - m.x - px, 0], [0, ry + rh + m.y - py]];
    const dentro = mosse.filter(([a, b]) => px + a >= A.x0 + m.x && px + a <= A.x1 - m.x && py + b >= A.y0 + m.y && py + b <= A.y1 - m.y);
    const [a, b] = (dentro.length ? dentro : mosse).reduce((p, q) => (Math.abs(q[0]) + Math.abs(q[1]) < Math.abs(p[0]) + Math.abs(p[1]) ? q : p));
    ox += a; oy += b;
  }
  return [ox, oy];
}
