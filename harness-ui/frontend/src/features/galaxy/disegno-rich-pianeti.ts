/*
 * Galaxy V2, i pianeti dettagliati della Rich (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 5, terza parte). Contratto: il bozzetto approvato
 * (UFFICIALE, sha256 bb3decc3…5ca5), blocco B4 :860-1112 (`strisciaSup` :916, `faiOmbra` :950, `preparaPianeti` :963, `faseDi` :976, `globo` :981,
 * `cicatrici` :992, `luci` :1006, `geoAnelli`/`anelliDett` :1019, `ombraAnelli` :1033, `geoLune`/`disegnaLune` :1039, `pianetaCompleto` :1066,
 * `sottoDett`/`corpoDett` :1103), più B6 `distintivo` :1555, B11 `filoCorpo11` :1592 e `tintaSicura11` :1605, B12 `atmosfera12` :1713 e `orlo12` :1719.
 * Ogni dettaglio legge un dato vero che arriva da chi chiama: superficie = famiglia del modello, atmosfera = contesto usato, anelli = compattazioni,
 * bande che scorrono = lavoro in corso, luci sul lato notte = attrezzi in corso, lune = agenti, cicatrici = errori già superati. Niente sorteggi.
 * Superfici e ombre sono sprite fatti una volta per tema (MDN «Optimizing canvas»: «pre-render similar primitives»). Nessun testo inventato qui.
 */
import { STATI, type Famiglia, type Motivo, type StatoGalaxy } from './stati.ts';
import { TONDO, esteso, impronta } from './disposizione.ts';
import { distintivo as distintivoMotivo, segno, type CreaTela, type Penna, type Tavolozza } from './disegno-minimal.ts';

/* ---------- i colori (le stesse regole del bozzetto) ---------- */
const rgbDi = (c: string): number[] => { const s = c.trim(); if (s.startsWith('#')) return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  return (s.match(/[\d.]+/gu) ?? ['0', '0', '0']).slice(0, 3).map(Number); };
export const rgba = (c: string, a: number): string => { const [r, g, b] = rgbDi(c); return `rgba(${r},${g},${b},${a})`; };
export const mescola = (c: string, k: string, t: number): string => { const a = rgbDi(c), b = rgbDi(k); return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(',')})`; };
const lum = (c: string): number => { const f = (v: number): number => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = rgbDi(c) as [number, number, number]; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const rapporto = (a: string, b: string): number => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Il caso fisso delle superfici (bozzetto `rng` :2576, mulberry32): la stessa superficie a ogni apertura. */
const rng = (seme: number): (() => number) => { let a = seme >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; };
const lwServe = (r: number): number => Math.max(2.6, r * 0.24);
const FAM: readonly Famiglia[] = ['serve', 'lavoro', 'errore', 'pausa', 'fermata', 'interrotta', 'finita', 'nuova', 'arrivo'];
const W_STR = 256, H_STR = 128; /* una striscia = un giro intero di superficie; sul disco se ne vede metà */
const INCL = -0.42, SCH_ANELLI = 0.34, SCH_LUNE = 0.8;

/* ---------- i dati ---------- */
export type Superficie = 'bande' | 'roccia' | 'ghiaccio';
/** La famiglia del modello dà la superficie: una tabella piccola e fissa; una famiglia nuova resta liscia (bozzetto `superficieDi` :880). */
const FAMIGLIE_MODELLO: Readonly<Record<string, Superficie>> = Object.freeze({ aion: 'bande', glm: 'roccia' });
export function superficieDi(modello: string | null | undefined): Superficie | null {
  const m = String(modello ?? '').trim(); if (!m) return null;
  if (/\(locale\)$|^local:/iu.test(m)) return 'ghiaccio';
  const k = (m.split(/\s+/u)[0] ?? '').toLowerCase(); return Object.hasOwn(FAMIGLIE_MODELLO, k) ? FAMIGLIE_MODELLO[k] ?? null : null; /* «constructor» non è una famiglia */
}
/** Gli stati con l'atmosfera: non «ti serve» (anello staccato), non «finita» né «nuova» (bozzetto `conAtm` :1476). */
export const conAtmosfera = (st: StatoGalaxy): boolean => st !== 'serve' && st !== 'finita' && st !== 'nuova';
/** Lo spessore dell'atmosfera dal contesto usato (`spessoreAtm` :978, B11): almeno 2,6 px; niente se non misurato. */
export const spessoreAtm = (ctx: number | null, r: number): number => (ctx == null ? 0 : Math.max(2.6, r * (0.08 + (0.22 * Math.min(100, ctx)) / 100)));
export interface Attrezzo { readonly nome: string; readonly da: number }
export interface Agente { readonly nome: string; readonly stato: StatoGalaxy }
/** Ciò che un pianeta disegna oltre al posto: tutto dato vero dell'elenco, mai inventato qui. */
export interface DatiPianeta {
  readonly id: string; readonly contesto: number | null; readonly superficie: Superficie | null;
  /** le compattazioni (fino a 3 anelli) */ readonly compattazioni: number; /** gli errori già superati (fino a 3 cicatrici) */ readonly cicatrici: number;
  readonly attrezzi: readonly Attrezzo[]; readonly agenti: readonly Agente[]; readonly motivo: Motivo | null;
}
export const fino3 = (n: number): number => Math.max(0, Math.min(3, Math.floor(Number.isFinite(n) ? n : 0)));

/* ---------- gli sprite: si fanno al cambio di tema e basta ---------- */
export interface SpritePianetiTema {
  readonly sfera: Readonly<Partial<Record<Famiglia, HTMLCanvasElement>>>; readonly alone: Readonly<Partial<Record<Famiglia, HTMLCanvasElement>>>;
  readonly testa: HTMLCanvasElement; readonly str: ReadonlyMap<string, HTMLCanvasElement>; readonly ombra: HTMLCanvasElement; readonly ombraServe: HTMLCanvasElement;
  readonly ombraSpenta: HTMLCanvasElement; readonly globi: Readonly<Partial<Record<Famiglia, HTMLCanvasElement>>>; readonly luce: HTMLCanvasElement;
}
export class SpritePianeti {
  private readonly temi = new Map<string, SpritePianetiTema>();
  private readonly crea: CreaTela;
  /** quanti sprite si sono fatti (si fanno una volta per tema) */ fatti = 0;
  constructor(crea: CreaTela) { this.crea = crea; }
  private tela(w: number, h: number, f: (g: Penna) => void): HTMLCanvasElement { const c = this.crea(w); c.width = w; c.height = h; f(c.getContext('2d')!); this.fatti += 1; return c; }
  private sfuma(col: string, ferm: readonly (readonly [number, number])[], n = 128): HTMLCanvasElement {
    return this.tela(n, n, (g) => { const r = n / 2; const gr = g.createRadialGradient(r, r, 0, r, r, r); for (const [o, a] of ferm) gr.addColorStop(o, rgba(col, a)); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
  }
  /** Gli sprite di un tema (bozzetto `leggiPaletteRich` :478 per sfere, aloni e testa delle comete; `preparaPianeti` :963 per superfici e ombre). */
  tema(pal: Tavolozza, alonePal: string, polvere: string): SpritePianetiTema {
    const k = `${pal.scuro ? 1 : 0}|${pal.cielo}`; const c = this.temi.get(k); if (c) return c;
    const scuro = pal.scuro; const sfera: Partial<Record<Famiglia, HTMLCanvasElement>> = {}; const alone: Partial<Record<Famiglia, HTMLCanvasElement>> = {};
    for (const f of FAM) {
      const col = pal[f];
      alone[f] = this.sfuma(col, [[0, scuro ? 0.6 : 0.34], [0.35, scuro ? 0.22 : 0.12], [1, 0]]);
      sfera[f] = this.tela(64, 64, (g) => { const r = 32; const gr = g.createRadialGradient(r + r * 0.42, r, 0, r + r * 0.2, r, r * 0.95);
        gr.addColorStop(0, mescola(col, '#ffffff', scuro ? 0.62 : 0.42)); gr.addColorStop(0.42, col); gr.addColorStop(1, col); g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 0.5, 0, TONDO); g.fill(); });
    }
    void alonePal;
    const testa = this.sfuma(scuro ? '#ffffff' : polvere, [[0, 1], [0.3, 0.55], [1, 0]], 32);
    const str = new Map<string, HTMLCanvasElement>();
    for (const f of FAM) { if (f === 'arrivo') continue; for (const tipo of ['bande', 'roccia', 'ghiaccio'] as const) str.set(`${f}|${tipo}`, this.striscia(pal[f], tipo, scuro, f === 'serve')); }
    const ombra = this.ombra(scuro ? 0.56 : 0.45, scuro ? 0.42 : 0.3); const ombraServe = this.ombra(0.22, scuro ? 0.3 : 0.2); const ombraSpenta = this.ombra(scuro ? 0.66 : 0.55, 0.1);
    const globi: Partial<Record<Famiglia, HTMLCanvasElement>> = {};
    for (const f of FAM) {
      if (f === 'arrivo') continue; const omb = f === 'serve' ? ombraServe : f === 'finita' || f === 'fermata' ? ombraSpenta : ombra; const s = sfera[f]!;
      globi[f] = this.tela(128, 128, (g) => { g.drawImage(s, 0, 0, 128, 128); g.beginPath(); g.arc(64, 64, 63, 0, TONDO); g.clip(); g.drawImage(omb, 0, 0, 128, 128); });
    }
    const luce = this.tela(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(244,248,255,0.95)'); gr.addColorStop(0.35, 'rgba(244,248,255,0.4)');
      gr.addColorStop(1, 'rgba(244,248,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
    const S: SpritePianetiTema = { sfera, alone, testa, str, ombra, ombraServe, ombraSpenta, globi, luce }; this.temi.set(k, S); return S;
  }
  /** Una striscia di superficie: bande (gigante gassoso), roccia (mari e crateri), ghiaccio (calotte e crepe); si chiude su se stessa (`strisciaSup` :916). */
  private striscia(col: string, tipo: Superficie, scuro: boolean, serve: boolean): HTMLCanvasElement {
    const t = this.tela(W_STR, H_STR, (g) => {
      const r = rng(tipo === 'bande' ? 11 : tipo === 'roccia' ? 23 : 37);
      /* la superficie si muove solo LONTANO dallo stato vicino: al lavoro verso lo scuro, ti serve verso il chiaro */
      const lav = !serve; const kC = lav ? (scuro ? 0.35 : 0.25) : (scuro ? 1 : 0.8), capC = lav ? (scuro ? 0.1 : 0.08) : 0.4, kS = lav ? 1.3 : 0.35, capS = lav ? 0.6 : 0.12;
      const chi = (a: number): string => mescola(col, '#ffffff', Math.min(capC, a * kC)); const scu = (a: number): string => mescola(col, '#000000', Math.min(capS, a * kS));
      const giro = (f: (dx: number) => void): void => { for (const dx of [-W_STR, 0, W_STR]) f(dx); };
      if (tipo === 'bande') {
        g.fillStyle = col; g.fillRect(0, 0, W_STR, H_STR);
        const tinte = [scu(0.32), chi(0.24), col, scu(0.18), chi(0.32), scu(0.38), chi(0.15), col]; let y = 5 + r() * 6; let q = 0;
        while (y < H_STR) {
          const amp = 0.8 + r() * 2.6, onde = 1 + Math.floor(r() * 3), fase = r() * TONDO; g.fillStyle = tinte[q % tinte.length]!;
          g.beginPath(); g.moveTo(0, H_STR); for (let x = 0; x <= W_STR; x += 4) g.lineTo(x, y + amp * Math.sin(fase + (x / W_STR) * TONDO * onde)); g.lineTo(W_STR, H_STR); g.closePath(); g.fill();
          y += 7 + r() * 14; q += 1;
        }
        const ox = r() * W_STR, oy = H_STR * (0.58 + r() * 0.12);
        giro((dx) => { g.fillStyle = chi(0.34); g.beginPath(); g.ellipse(ox + dx, oy, 14, 6.5, 0, 0, TONDO); g.fill(); g.strokeStyle = scu(0.25); g.lineWidth = 1.6; g.stroke(); });
      } else if (tipo === 'roccia') {
        g.fillStyle = chi(0.14); g.fillRect(0, 0, W_STR, H_STR);
        for (let q = 0; q < 9; q += 1) { const x = r() * W_STR, y = r() * H_STR, rx = 10 + r() * 26, ry = rx * (0.45 + r() * 0.4), rot = r() * Math.PI;
          giro((dx) => { g.globalAlpha = 0.85; g.fillStyle = scu(0.3); g.beginPath(); g.ellipse(x + dx, y, rx, ry, rot, 0, TONDO); g.fill(); }); }
        g.globalAlpha = 1;
        for (let q = 0; q < 18; q += 1) { const x = r() * W_STR, y = 8 + r() * (H_STR - 16), cr = 3.5 + r() ** 2 * 9;
          giro((dx) => { g.fillStyle = scu(0.42); g.beginPath(); g.arc(x + dx, y, cr, 0, TONDO); g.fill(); g.strokeStyle = chi(0.4); g.lineWidth = 2; g.beginPath(); g.arc(x + dx, y, cr, Math.PI * 0.95, Math.PI * 1.8); g.stroke(); }); }
      } else {
        g.fillStyle = chi(0.22); g.fillRect(0, 0, W_STR, H_STR);
        for (let q = 0; q < 6; q += 1) { const x = r() * W_STR, y = 20 + r() * (H_STR - 40), rx = 14 + r() * 30;
          giro((dx) => { g.globalAlpha = 0.55; g.fillStyle = chi(0.36); g.beginPath(); g.ellipse(x + dx, y, rx, rx * 0.5, 0, 0, TONDO); g.fill(); }); }
        g.globalAlpha = 1; g.fillStyle = chi(0.55);
        for (const [y0, verso] of [[0, 1], [H_STR, -1]] as const) { const fase = r() * TONDO; g.beginPath(); g.moveTo(0, y0);
          for (let x = 0; x <= W_STR; x += 4) g.lineTo(x, y0 + verso * (11 + 3 * Math.sin(fase + (x / W_STR) * TONDO * 3))); g.lineTo(W_STR, y0); g.closePath(); g.fill(); }
        for (let q = 0; q < 13; q += 1) {
          const x0 = r() * W_STR, y0 = 16 + r() * (H_STR - 32), len = 40 + r() * 110, ang = (r() - 0.5) * 0.9, curva = (r() - 0.5) * 30, w = 0.9 + r() * 1.1;
          giro((dx) => { g.strokeStyle = scu(0.32); g.lineWidth = w; g.beginPath(); g.moveTo(x0 + dx, y0);
            g.quadraticCurveTo(x0 + dx + (Math.cos(ang) * len) / 2, y0 + (Math.sin(ang) * len) / 2 + curva, x0 + dx + Math.cos(ang) * len, y0 + Math.sin(ang) * len); g.stroke(); });
        }
      }
    });
    return this.tela(W_STR * 2, H_STR, (h) => { h.drawImage(t, 0, 0); h.drawImage(t, W_STR, 0); });
  }
  /** Il terminatore: notte netta dal lato opposto alla stella, oscuramento al bordo, un lucido piccolo; luce verso +x (`faiOmbra` :950). */
  private ombra(maxNotte: number, lucidoMax: number): HTMLCanvasElement {
    const n = 96;
    return this.tela(n, n, (g) => {
      const im = g.createImageData(n, n); const d = im.data; const Lx = 0.9, Ly = -0.2, Lz = 0.39, ll = Math.hypot(Lx, Ly, Lz);
      for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
        const x = (i + 0.5 - n / 2) / (n / 2), y = (j + 0.5 - n / 2) / (n / 2); const d2 = x * x + y * y; if (d2 > 1) continue;
        const zz = Math.sqrt(1 - d2); const lam = (x * Lx + y * Ly + zz * Lz) / ll; const giorno = Math.min(1, Math.max(0, (lam + 0.03) / 0.14));
        const notte = (1 - giorno) * maxNotte + giorno * (1 - zz) ** 2 * 0.2; const lucido = giorno * Math.max(0, (lam - 0.82) / 0.18) ** 2 * lucidoMax; const q = (j * n + i) * 4;
        if (lucido > notte) { d[q] = 255; d[q + 1] = 255; d[q + 2] = 255; d[q + 3] = Math.round(lucido * 255); } else d[q + 3] = Math.round(notte * 255);
      }
      g.putImageData(im, 0, 0);
    });
  }
}

/** La fase di rotazione di ogni corpo, sul tempo del moto: si muove solo quando la velocità è sopra zero, e riparte da dove era (`faseDi` :976). */
export class FasiCorpi {
  private readonly m = new Map<string, { a: number; t: number }>();
  /** riprende una fase già avviata (dopo un cambio di schermata, o dal bozzetto nelle prove) */
  semina(chiave: string, a: number, t: number): void { this.m.set(chiave, { a, t }); }
  fase(chiave: string, vel: number, tMoto: number): number {
    let f = this.m.get(chiave); if (!f) { f = { a: (impronta(chiave) % 6283) / 1000, t: tMoto }; this.m.set(chiave, f); }
    const dt = tMoto - f.t; if (dt > 0) f.a += dt * vel; f.t = tMoto; return f.a;
  }
  get dimensione(): number { return this.m.size; }
}

/* ---------- i pezzi ---------- */
/** Il filo di cielo attorno a un corpo (`filo` :576, 2,4 px) e, per i corpi della Rich, 3,2 px (`filoCorpo11` :1592). */
export const filo = (g: Penna, pal: Tavolozza, x: number, y: number, rr: number, spazio = 2.4): void => { g.fillStyle = pal.cielo; g.beginPath(); g.arc(x, y, rr + spazio, 0, TONDO); g.fill(); };
/** La tinta dell'atmosfera contro il cielo: almeno 3,6:1, se no verso il colore pieno, poi verso l'inchiostro del tema (`tintaSicura11`, `tintaAtm` :980). */
const tinte = new Map<string, string>();
export function tintaAtm(pal: Tavolozza, col: string, ctx: number): string {
  const t = pal.scuro ? mescola(col, '#ffffff', ctx >= 80 ? 0.8 : 0.45) : ctx >= 80 ? mescola(col, '#000000', 0.3) : mescola(col, '#ffffff', 0.24);
  const k = `${col}|${t}|${pal.cielo}`; let v = tinte.get(k); if (v) return v; v = t;
  for (let i = 0; i < 14 && rapporto(v, pal.cielo) < 3.6; i += 1) v = mescola(v, i < 4 ? col : pal.scuro ? '#ffffff' : '#000000', 0.3);
  if (tinte.size > 400) tinte.clear(); tinte.set(k, v); return v;
}
/** L'atmosfera come un lembo di luce: la metà esterna piena (almeno 2,1 px), quella interna velata (`atmosfera12` :1713). */
export function atmosfera(g: Penna, x: number, y: number, r: number, w: number, tinta: string): void {
  if (!w) return; g.save(); g.strokeStyle = tinta; const wi = Math.max(0, Math.min(w * 0.42, w - 2.1)), we = w - wi;
  g.globalAlpha = 0.35; g.lineWidth = wi; g.beginPath(); g.arc(x, y, r + wi / 2, 0, TONDO); g.stroke();
  g.globalAlpha = 1; g.lineWidth = we; g.beginPath(); g.arc(x, y, r + wi + we / 2, 0, TONDO); g.stroke(); g.restore();
}
/** L'orlo del corpo: niente anello pieno dove c'è l'atmosfera; un corpo di 2-3 px è un punto pieno (`orlo12` :1719). */
export const orlo = (atm: number, rb: number): number => (atm ? 0 : rb < 3.6 ? rb : Math.max(2.6, rb * 0.07));
function globo(g: Penna, x: number, y: number, r: number, str: HTMLCanvasElement, fase: number, versoSole: number, omb: HTMLCanvasElement): number {
  g.save(); g.beginPath(); g.arc(x, y, r, 0, TONDO); g.clip(); g.translate(x, y); g.rotate(INCL);
  const N = r >= 9 ? 16 : 10, mezza = W_STR / 2; const off = ((((fase / TONDO) * W_STR) % W_STR) + W_STR) % W_STR;
  for (let i = 0; i < N; i += 1) { /* fette verticali: vicino al bordo la superficie si stringe, come su una sfera */
    const x0 = -r + (2 * r * i) / N, x1 = x0 + (2 * r) / N; const u0 = Math.asin(Math.max(-1, Math.min(1, x0 / r))), u1 = Math.asin(Math.max(-1, Math.min(1, x1 / r)));
    g.drawImage(str, off + (u0 / Math.PI + 0.5) * mezza, 0, Math.max(0.3, ((u1 - u0) / Math.PI) * mezza), H_STR, x0 - 0.3, -r, x1 - x0 + 0.6, 2 * r);
  }
  g.rotate(versoSole - INCL); g.drawImage(omb, -r, -r, 2 * r, 2 * r); g.restore();
  return off;
}
/** Le cicatrici: zig-zag scuri fissi sulla superficie (girano con lei); mai rossi, il rosso è solo dell'errore di adesso (`cicatrici` :992). */
function cicatrici(g: Penna, pal: Tavolozza, x: number, y: number, r: number, n: number, off: number, col: string): void {
  if (!n) return; g.save(); g.beginPath(); g.arc(x, y, r, 0, TONDO); g.clip(); g.translate(x, y); g.rotate(INCL); g.lineJoin = 'round'; g.lineCap = 'round'; const mezza = W_STR / 2;
  for (let k = 0; k < n; k += 1) {
    const X = (k * 97 + 40) % W_STR, lat = [-0.32, 0.3, 0.02][k]!; const u = Math.PI * ((((X - off) % W_STR + W_STR) % W_STR) / mezza - 0.5); if (u > Math.PI / 2 - 0.15) continue;
    const cx = r * Math.sin(u), cy = lat * r, sc = Math.cos(u), L = r * 0.3 * sc, A = r * 0.13;
    for (const [w, c] of [[Math.max(1.6, r * 0.15), mescola(col, '#ffffff', pal.scuro ? 0.25 : 0.45)], [Math.max(0.9, r * 0.075), mescola(col, '#000000', 0.6)]] as const) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(cx - L, cy); g.lineTo(cx - L * 0.35, cy - A); g.lineTo(cx + L * 0.3, cy + A * 0.8); g.lineTo(cx + L, cy - A * 0.2); g.stroke();
    }
  }
  g.restore();
}
const LUCI: readonly (readonly [number, number])[] = [[-0.5, -0.36], [-0.66, 0.14], [-0.38, 0.46], [-0.8, -0.1], [-0.28, -0.02]];
/** Le luci sul lato notte: una per attrezzo in corso; si accendono in 0,45 s, col movimento ridotto subito e ferme (`luci` :1006). */
function luci(g: Penna, S: SpritePianetiTema, x: number, y: number, r: number, versoSole: number, lista: readonly Attrezzo[], ora: number, calma: boolean): void {
  if (!lista.length) return; g.save(); g.translate(x, y); g.rotate(versoSole);
  lista.slice(0, LUCI.length).forEach((a, k) => {
    const [ux, uy] = LUCI[k]!; const al = calma ? 1 : Math.min(1, Math.max(0, (ora - a.da) / 450)); const lx = ux * r, ly = uy * r; const s = Math.max(2.4, r * 0.34);
    g.globalAlpha = 0.8 * al; g.drawImage(S.luce, lx - s, ly - s, 2 * s, 2 * s); g.globalAlpha = al; g.fillStyle = '#f4f8ff'; g.beginPath(); g.arc(lx, ly, Math.max(0.8, r * 0.075), 0, TONDO); g.fill();
  });
  g.restore();
}
export interface Anelli { readonly n: number; readonly bw: number; readonly gap: number; readonly r0: number; readonly esterno: number; readonly ext: number }
export function geoAnelli(rb: number, ext: number, n: number): Anelli {
  const bw = Math.max(1.3, rb * 0.16), gap = Math.max(0.8, rb * 0.07); const r0 = ext + 2.4 + 1.2; return { n, bw, gap, r0, esterno: r0 + n * bw + (n - 1) * gap, ext };
}
/** Gli anelli delle compattazioni: la metà dietro sotto il corpo, quella davanti sopra; mai dentro il filo di cielo del segno (`anelliDett` :1020, B11). */
export function anelliDett(g: Penna, pal: Tavolozza, x: number, y: number, A: Anelli, col: string, meta: 'dietro' | 'davanti'): void {
  g.save(); g.translate(x, y); g.rotate(INCL); const tinta = mescola(pal.tenue, col, 0.3); const da = meta === 'dietro' ? Math.PI : 0;
  if (meta === 'davanti') {
    g.save(); g.rotate(-INCL); g.beginPath(); g.arc(0, 0, A.ext, 0, TONDO); g.clip(); g.rotate(INCL); g.strokeStyle = pal.cielo;
    for (let q = 0; q < A.n; q += 1) { const ra = A.r0 + q * (A.bw + A.gap) + A.bw / 2; g.lineWidth = A.bw + 2.2; g.beginPath(); g.ellipse(0, 0, ra, ra * SCH_ANELLI, 0, da, da + Math.PI); g.stroke(); }
    g.restore();
    g.rotate(-INCL); g.beginPath(); g.rect(-A.esterno - 20, -A.esterno - 20, A.esterno * 2 + 40, A.esterno * 2 + 40); g.moveTo(A.ext + 3.2, 0); g.arc(0, 0, A.ext + 3.2, 0, TONDO);
    g.moveTo(A.ext, 0); g.arc(0, 0, A.ext, 0, TONDO); g.clip('evenodd'); g.rotate(INCL);
  }
  for (let q = 0; q < A.n; q += 1) {
    const ra = A.r0 + q * (A.bw + A.gap) + A.bw / 2; g.strokeStyle = tinta; g.globalAlpha = [0.95, 0.78, 0.62][q]!; g.lineWidth = A.bw; g.beginPath();
    g.ellipse(0, 0, ra, ra * SCH_ANELLI, 0, da, da + Math.PI); g.stroke();
  }
  g.restore();
}
function ombraAnelli(g: Penna, x: number, y: number, rb: number, A: Anelli, versoSole: number): void {
  g.save(); g.beginPath(); g.arc(x, y, rb, 0, TONDO); g.clip(); g.translate(x - Math.cos(versoSole) * A.bw * 1.6, y - Math.sin(versoSole) * A.bw * 1.6); g.rotate(INCL);
  g.strokeStyle = 'rgba(0,0,0,0.38)';
  for (let q = 0; q < A.n; q += 1) { const ra = A.r0 + q * (A.bw + A.gap) + A.bw / 2; g.lineWidth = A.bw; g.beginPath(); g.ellipse(0, 0, ra, ra * SCH_ANELLI, 0, 0, Math.PI); g.stroke(); }
  g.restore();
}
export type Livello = 'galassia' | 'progetto' | 'sessione';
export type Riquadro = [number, number, number, number];
export interface RigaNome { readonly t: string; readonly px: number; readonly peso?: number; readonly col?: string }
export interface NomeChiesto { readonly x: number; readonly y: number; readonly r: number; readonly righe: RigaNome[] }
/** Il pianeta da disegnare: posto e raggio dalla disposizione, il resto dai dati e dal momento. */
export interface PianetaDa {
  readonly dati: DatiPianeta; readonly st: StatoGalaxy; readonly x: number; readonly y: number; readonly r: number; readonly versoSole: number; readonly sole: readonly [number, number];
  readonly vicino: boolean; readonly liv: Livello; readonly nomi: boolean; readonly calma: boolean; readonly ora: number; readonly tMoto: number; readonly alfa: number;
  readonly etichette: NomeChiesto[] | null; readonly occupati: Riquadro[] | null; readonly ritratto?: boolean;
  /** il nome di chi ha più agenti di quante lune si vedono */ readonly altriAgenti?: (n: number) => string;
}
interface Lune { readonly lune: readonly Agente[]; readonly mr: number; readonly a: number; readonly b: number; readonly fase: number; readonly extra: number }
function geoLune(F: FasiCorpi, d: PianetaDa, ext: number, A: Anelli | null): Lune | null {
  const ag = d.dati.agenti; if (!ag.length) return null;
  if (d.liv === 'galassia' && !d.ritratto && d.st !== 'agenti') return null; /* da lontano solo dove le lune SONO il segno */
  const vive = ag.filter((a) => a.stato !== 'finita'), fin = ag.filter((a) => a.stato === 'finita');
  const lune = [...vive.slice(0, 4), ...fin.slice(0, Math.max(0, Math.min(2, 4 - vive.length)))]; if (!lune.length) return null;
  const mr = Math.max(2.6, d.r * 0.42); const n = lune.length; const sep = mr + 2.4 + 0.9;
  const fuori = (A ? A.esterno : ext + 2.4) + sep; let a = fuori / SCH_LUNE; if (n > 1) a = Math.max(a, sep / (SCH_LUNE * Math.sin(Math.PI / n)));
  return { lune, mr, a, b: a * SCH_LUNE, fase: F.fase(`${d.dati.id}#lune`, vive.some((x) => x.stato === 'lavoro') ? 0.5 : 0.12, d.tMoto), extra: ag.length - lune.length };
}
function disegnaLune(g: Penna, pal: Tavolozza, S: SpritePianetiTema, d: PianetaDa, L: Lune, quale: 'dietro' | 'davanti'): void {
  const { x, y } = d; const n = L.lune.length;
  if (quale === 'dietro') { g.save(); g.strokeStyle = pal.linea; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, L.a, L.b, 0, 0, TONDO); g.stroke(); g.restore(); }
  L.lune.forEach((m, k) => {
    const th = L.fase + (k * TONDO) / n; if ((Math.sin(th) < 0) !== (quale === 'dietro')) return;
    const mx = x + Math.cos(th) * L.a, my = y + Math.sin(th) * L.b; const mr = L.mr; const vs = Math.atan2(d.sole[1] - my, d.sole[0] - mx);
    if (m.stato === 'lavoro' && !d.calma) { g.save(); g.strokeStyle = pal.lavoro; g.globalAlpha = 0.4; g.lineWidth = mr * 0.9; g.lineCap = 'round'; g.beginPath();
      g.ellipse(x, y, L.a, L.b, 0, th - 0.45, th - 0.08); g.stroke(); g.restore(); }
    filo(g, pal, mx, my, m.stato === 'serve' ? mr + 2.6 : mr);
    if (m.stato === 'serve') { sfera(g, S, 'serve', mx, my, mr, vs); g.save(); g.strokeStyle = pal.serve; g.lineWidth = 1.3; g.beginPath(); g.arc(mx, my, mr + 2.2, 0, TONDO); g.stroke(); g.restore(); }
    else if (m.stato === 'finita') { g.save(); g.strokeStyle = pal.finita; g.lineWidth = 1.4; g.beginPath(); g.arc(mx, my, mr * 0.88, 0, TONDO); g.stroke(); g.restore(); }
    else {
      const fam = STATI[m.stato]?.fam ?? 'lavoro'; sfera(g, S, fam, mx, my, mr, vs);
      if (d.vicino) { g.save(); g.beginPath(); g.arc(mx, my, mr, 0, TONDO); g.clip(); g.translate(mx, my); g.rotate(vs); g.drawImage(S.ombra, -mr, -mr, 2 * mr, 2 * mr); g.restore();
        g.save(); g.strokeStyle = pal[fam]; g.lineWidth = 1; g.beginPath(); g.arc(mx, my, mr - 0.5, 0, TONDO); g.stroke(); g.restore(); }
    }
    d.occupati?.push([mx - mr - 3, my - mr - 3, (mr + 3) * 2, (mr + 3) * 2]);
    if (d.nomi && d.etichette) d.etichette.push({ x: mx, y: my, r: mr + 3, righe: [{ t: m.nome, px: 12, peso: 500, col: m.stato === 'serve' ? pal.serveP : pal.tenue }] });
  });
  if (quale === 'davanti' && L.extra > 0 && d.nomi && d.etichette && d.altriAgenti) d.etichette.push({ x: x + L.a, y, r: 4, righe: [{ t: d.altriAgenti(L.extra), px: 12, peso: 500, col: pal.tenue }] });
}
/** La sfera illuminata: il lume verso il sole, il bordo nel colore dello stato (`sfera` :578). */
export function sfera(g: Penna, S: SpritePianetiTema, fam: Famiglia, x: number, y: number, r: number, versoSole: number): void {
  const s = S.sfera[fam]; if (!s) return; g.save(); g.translate(x, y); g.rotate(versoSole); g.drawImage(s, -r, -r, r * 2, r * 2); g.restore();
}
/** L'alone di uno stato (`alone` :577). */
export function alone(g: Penna, pal: Tavolozza, S: SpritePianetiTema, fam: Famiglia, x: number, y: number, rr: number, a: number): void {
  const s = S.alone[fam]; if (!s || a <= 0) return; g.save(); g.globalAlpha = a * (pal.scuro ? 1 : 0.8); g.drawImage(s, x - rr, y - rr, rr * 2, rr * 2); g.restore();
}
/** Il distintivo dello stato sul bordo del pianeta, su un dischetto di cielo; torna il riquadro occupato (B6 `distintivo` :1555, B10 per il ritratto). */
export function distintivo(g: Penna, pal: Tavolozza, st: StatoGalaxy, x: number, y: number, r: number, mot: Motivo | null, ritratto = false): Riquadro | null {
  if (st === 'lavoro' || st === 'agenti') return null;
  if (st === 'serve') { if (!mot) return null; const s = Math.max(5.5, r * 0.85); distintivoMotivo(g, pal, mot, x + r * 1.6, y - r * 1.6, s); return [x + r * 1.6 - s - 2, y - r * 1.6 - s - 2, s * 2 + 4, s * 2 + 4]; }
  const col = pal[STATI[st].fam];
  if (st === 'muta' || st === 'nuova') { g.save(); g.strokeStyle = col; g.lineWidth = 1.6; g.setLineDash([3, 2.6]); g.beginPath(); g.arc(x, y, r + 4.2, 0, TONDO); g.stroke(); g.restore(); return null; }
  const s = ritratto ? Math.max(7.2, r * 0.7) : Math.max(4.8, r * 0.62); const d = (r + 1 + s * 0.7) * 0.7071; const bx = x + d, by = y - d;
  if (st === 'errore') { filo(g, pal, bx, by, s * 1.38); segno(g, pal, 'errore', bx, by, s); return [bx - s * 1.4 - 2, by - s * 1.4 - 2, s * 2.8 + 4, s * 2.8 + 4]; }
  g.save(); g.fillStyle = pal.cielo; g.beginPath(); g.arc(bx, by, s + 2.4, 0, TONDO); g.fill(); g.strokeStyle = col; g.lineWidth = ritratto ? 1.8 : 1.4; g.beginPath(); g.arc(bx, by, s + 0.7, 0, TONDO);
  g.stroke(); g.restore();
  if (st === 'finita') { g.save(); g.strokeStyle = col; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(ritratto ? 2 : 1.4, s * 0.24); g.beginPath(); g.moveTo(bx - s * 0.45, by + s * 0.02);
    g.lineTo(bx - s * 0.1, by + s * 0.36); g.lineTo(bx + s * 0.48, by - s * 0.34); g.stroke(); g.restore(); }
  else segno(g, pal, st, bx, by, s * (ritratto ? 0.74 : 0.62));
  return [bx - s - 3, by - s - 3, s * 2 + 6, s * 2 + 6];
}
/** Un pianeta intero: ogni stato è una sfera; il segno dello stato è il distintivo, non la sostituisce (`pianetaCompleto` :1066). */
export function pianeta(g: Penna, pal: Tavolozza, S: SpritePianetiTema, F: FasiCorpi, d: PianetaDa): { ext: number; anelli: Anelli | null } {
  const { dati, st, x, y, r, versoSole, vicino, alfa } = d; const fam = STATI[st].fam; const col = pal[fam];
  const serve = st === 'serve'; const rb = serve ? r * 1.12 : r; const lavora = fam === 'lavoro'; const spento = st === 'finita' || st === 'fermata';
  const atm = conAtmosfera(st) ? spessoreAtm(dati.contesto, r) : 0; const ext = serve ? esteso('serve', r) : rb + atm;
  const nAn = !serve && alfa === 1 && (d.liv !== 'galassia' || d.ritratto) ? fino3(dati.compattazioni) : 0; const A = nAn ? geoAnelli(rb, ext, nAn) : null;
  const L = alfa === 1 ? geoLune(F, d, ext, A) : null;
  if (d.ritratto && A) anelliDett(g, pal, x, y, A, col, 'dietro');
  if (L) disegnaLune(g, pal, S, d, L, 'dietro');
  g.save(); g.globalAlpha *= alfa; filo(g, pal, x, y, ext, 3.2);
  if (atm) atmosfera(g, x, y, rb, atm, tintaAtm(pal, col, dati.contesto ?? 0));
  let off = 0;
  if (vicino) {
    const str = dati.superficie ? S.str.get(`${fam}|${dati.superficie}`) : undefined;
    const fase = F.fase(dati.id, lavora && st !== 'muta' ? 0.22 : 0, d.tMoto); /* le bande scorrono solo mentre lavora */
    const omb = serve ? S.ombraServe : spento ? S.ombraSpenta : S.ombra;
    if (str) off = globo(g, x, y, rb, str, fase, versoSole, omb);
    else { sfera(g, S, fam, x, y, rb, versoSole); g.save(); g.beginPath(); g.arc(x, y, rb, 0, TONDO); g.clip(); g.translate(x, y); g.rotate(versoSole); g.drawImage(omb, -rb, -rb, 2 * rb, 2 * rb); g.restore(); }
    if (atm) { g.save(); g.globalAlpha = 0.55; const gr = g.createRadialGradient(x, y, rb * 0.72, x, y, rb); const tA = tintaAtm(pal, col, dati.contesto ?? 0); gr.addColorStop(0, rgba(tA, 0));
      gr.addColorStop(1, rgba(tA, 0.75)); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rb, 0, TONDO); g.fill(); g.restore(); }
  } else { const s = S.globi[fam]; if (s) { g.save(); g.translate(x, y); g.rotate(versoSole); g.drawImage(s, -rb, -rb, rb * 2, rb * 2); g.restore(); } }
  const lw = orlo(atm, rb);
  if (!serve && lw) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, rb - g.lineWidth / 2, 0, TONDO); g.stroke(); }
  if (vicino) { cicatrici(g, pal, x, y, rb, fino3(dati.cicatrici), off, col); if (lavora) luci(g, S, x, y, rb, versoSole, dati.attrezzi, d.ora, d.calma); }
  if (serve) { g.strokeStyle = pal.serve; g.lineWidth = lwServe(r); g.beginPath(); g.arc(x, y, r * 1.12 + Math.max(2.5, r * 0.45), 0, TONDO); g.stroke(); }
  g.restore();
  if (A) {
    if (vicino) ombraAnelli(g, x, y, rb, A, versoSole); anelliDett(g, pal, x, y, A, col, 'davanti');
    g.save(); g.globalAlpha *= alfa; if (atm) atmosfera(g, x, y, rb, atm, tintaAtm(pal, col, dati.contesto ?? 0));
    if (lw) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, rb - lw / 2, 0, TONDO); g.stroke(); } g.restore();
    d.occupati?.push([x - A.esterno, y - A.esterno * 0.62, A.esterno * 2, A.esterno * 1.24]);
  }
  if (L) disegnaLune(g, pal, S, d, L, 'davanti');
  g.save(); g.globalAlpha *= alfa; const box = distintivo(g, pal, st, x, y, serve ? r : ext, dati.motivo, d.ritratto ?? false); g.restore();
  if (box && alfa === 1) d.occupati?.push(box);
  return { ext, anelli: A };
}
/** La passata di sotto: la metà dietro degli anelli, sotto tutto, in ogni stato tranne «ti serve», non d'insieme (`sottoDett` :1103). */
export function anelliDietro(g: Penna, pal: Tavolozza, st: StatoGalaxy, dati: DatiPianeta, x: number, y: number, r: number, alfa: number, liv: Livello): void {
  if (st === 'serve' || st === 'arrivo' || alfa !== 1 || liv === 'galassia') return;
  const n = fino3(dati.compattazioni); if (!n) return; const atm = conAtmosfera(st) ? spessoreAtm(dati.contesto, r) : 0;
  anelliDett(g, pal, x, y, geoAnelli(r, r + atm, n), pal[STATI[st].fam], 'dietro');
}
