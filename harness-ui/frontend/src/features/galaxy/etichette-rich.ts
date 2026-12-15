/*
 * Galaxy V2, i nomi della Rich (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 5, terza parte). Contratto: il bozzetto approvato (UFFICIALE,
 * sha256 bb3decc3…5ca5): `etichettaRich` :651 (B5, B9, B10, B12), `largo10`/`riga10` :1839 (ogni riga è uno sprite fatto una volta: testo, contorno,
 * spaziatura), `tagliLinea` :1295, `dividiRighe` :1333, `filoNome12` :1721, `b9Etichetta` :2443, le righe delle due opzioni «Token e grandezza» e
 * «Capitali incise» (`b9Righe` :2014, `b9RigheSole` :2024: Source Serif 4 600, corsivo sintetico, spaziatura 0,14 em, inchiostro pieno del tema),
 * `tokCorto10` :1861, `mag9`/`fmtMag9` :1950. I testi arrivano già nella lingua di chi guarda: qui solo misure, posti e disegno.
 */
import { TONDO } from './disposizione.ts';
import { CAR, type CreaTela, type Penna, type Tavolozza } from './disegno-minimal.ts';

export const SERIF = '"Source Serif 4", Georgia, serif';
export const MONO = '"JetBrains Mono", ui-monospace, monospace';
export type Riquadro = [number, number, number, number];
/** Una riga di nome: testo, grandezza, peso, colore; `car` cambia carattere (le opzioni), `it` corsivo, `spazio` la spaziatura in em. */
export interface Riga {
  readonly t: string; readonly px: number; readonly peso?: number; readonly col?: string;
  readonly car?: string; readonly it?: boolean; readonly mono?: boolean; readonly spazio?: number;
}
/** L'inchiostro pieno dei testi delle opzioni (B11 `INCHIOSTRO11`): nero nel chiaro, bianco nello scuro. */
export const inchiostro = (pal: Tavolozza): string => (pal.scuro ? '#ffffff' : '#000000');
export const fontDi = (rg: Riga): string => (rg.car ? `${rg.it ? 'italic ' : ''}${rg.peso ?? 600} ${rg.px}px ${rg.car}` : rg.mono ? `${rg.peso ?? 500} ${rg.px}px ${MONO}` : `${rg.peso ?? 600} ${rg.px}px ${CAR}`);

/* ---------- le due opzioni dei testi ---------- */
/** La magnitudine dai token, senza tagli: 6 a mille, 1 a un milione, sotto 1 oltre (bozzetto `mag9` :1949). */
export const magnitudine = (tok: number): number => 6 - (5 * (Math.log10(Math.max(1, tok)) - 3)) / 3;
export const magnitudineCorta = (tok: number, locale: string): string => magnitudine(tok).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** I token in forma corta («52 k token»): l'unità arriva da chi chiama, nella sua lingua (bozzetto `tokCorto10` :1861). */
export function tokenCorti(n: number, locale: string, unita: string): string {
  if (n < 1000) return `${n.toLocaleString(locale)} ${unita}`;
  if (n < 1e6) return `${(n / 1e3).toLocaleString(locale, { maximumFractionDigits: n < 1e4 ? 1 : 0 })} k ${unita}`;
  return `${(n / 1e6).toLocaleString(locale, { maximumFractionDigits: n < 1e7 ? 2 : 1 })} M ${unita}`;
}
/** La riga «Token e grandezza» sotto un nome, da vicino: corsivo 14 px, inchiostro pieno. */
export const rigaToken = (t: string, pal: Tavolozza): Riga => ({ t, px: 14, car: SERIF, it: true, peso: 600, col: inchiostro(pal) });
/** Il nome di un progetto come «Capitali incise»: maiuscole nella lingua di chi guarda, Source Serif 4 600, spaziatura 0,14 em. */
export const rigaCapitali = (r: Riga, locale: string, pal: Tavolozza): Riga => ({ ...r, t: r.t.toLocaleUpperCase(locale), car: SERIF, peso: 600, spazio: 0.14, col: inchiostro(pal) });

/* ---------- le righe come sprite ---------- */
/** Ogni riga è uno sprite fatto una volta (testo, contorno, spaziatura) e ridisegnato solo se cambia; le larghezze stanno in memoria (B10). */
export class SpriteRighe {
  private readonly larg = new Map<string, number>();
  private readonly spr = new Map<string, HTMLCanvasElement>();
  private chiave = '';
  private readonly crea: CreaTela;
  /** quanti sprite di riga si sono fatti */ fatti = 0;
  constructor(crea: CreaTela) { this.crea = crea; }
  largo(g: Penna, f: string, rg: Riga): number {
    const k = `${f}|${rg.spazio ?? 0}|${rg.t}`; let w = this.larg.get(k); if (w != null) return w;
    g.save(); g.font = f; if (rg.spazio) g.letterSpacing = `${(rg.px * rg.spazio).toFixed(2)}px`; w = g.measureText(rg.t).width; g.restore();
    if (this.larg.size > 1500) this.larg.clear(); this.larg.set(k, w); return w;
  }
  riga(g: Penna, pal: Tavolozza, dpr: number, f: string, rg: Riga, x: number, y: number, conContorno: boolean): void {
    const ck = `${dpr}|${pal.scuro ? 1 : 0}|${pal.contorno}`; if (ck !== this.chiave) { this.spr.clear(); this.chiave = ck; }
    const col = rg.col ?? pal.testo; const k = `${f}|${rg.spazio ?? 0}|${col}|${conContorno ? 1 : 0}|${rg.t}`; let c = this.spr.get(k);
    if (!c) {
      const w = this.largo(g, f, rg); const m = 4; c = this.crea(1); c.width = Math.ceil((w + m * 2) * dpr); c.height = Math.ceil((rg.px * 1.45 + m * 2) * dpr);
      const h = c.getContext('2d')!; h.setTransform(dpr, 0, 0, dpr, 0, 0); h.font = f; h.textAlign = 'left'; h.textBaseline = 'top'; h.lineJoin = 'round';
      if (rg.spazio) h.letterSpacing = `${(rg.px * rg.spazio).toFixed(2)}px`;
      if (conContorno) { h.strokeStyle = pal.contorno; h.lineWidth = 4; h.strokeText(rg.t, m, m); }
      h.fillStyle = col; h.fillText(rg.t, m, m);
      if (this.spr.size > 900) this.spr.clear(); this.spr.set(k, c); this.fatti += 1;
    }
    const X = Math.round((x - 4) * dpr) / dpr, Y = Math.round((y - 4) * dpr) / dpr; g.drawImage(c, X, Y, c.width / dpr, c.height / dpr);
  }
  /** al cambio dei caratteri caricati (document.fonts «loadingdone») le misure vecchie non valgono più */
  svuota(): void { this.spr.clear(); this.larg.clear(); }
}

/** Una frase lunga va su più righe, mai tagliata: due righe pari se basta, altrimenti quante servono (bozzetto `dividiRighe` :1333). */
export function dividiRighe(g: Penna, testo: string, font: string, max: number): string[] {
  g.save(); g.font = font; const w = (x: string): number => g.measureText(x).width; const tutto = w(testo);
  if (tutto <= max) { g.restore(); return [testo]; }
  const parole = testo.split(' '); const n = Math.ceil(tutto / max); const larga = Math.max((tutto / n) * 1.12, Math.min(max, tutto / n + 40));
  const righe: string[] = []; let cur = '';
  for (const p of parole) { const prova = cur ? `${cur} ${p}` : p; if (cur && w(prova) > larga) { righe.push(cur); cur = p; } else cur = prova; }
  if (cur) righe.push(cur); g.restore(); return righe;
}

/** Un corpo che la linea di un cartiglio attraverserebbe (bozzetto `tagliLinea` :1295): null se nessuno, così niente ritaglio. */
export interface CorpoTaglio { readonly k: string; readonly x: number; readonly y: number; readonly ext?: number }
export function tagliLinea(corpi: readonly CorpoTaglio[], ax: number, ay: number, x: number, y: number): { corpi: CorpoTaglio[]; x0: number; y0: number; w: number; h: number } | null {
  const dx = x - ax, dy = y - ay, L2 = dx * dx + dy * dy || 1; const sotto: CorpoTaglio[] = [];
  for (const o of corpi) {
    if (o.k !== 'pianeta' || Math.hypot(o.x - x, o.y - y) <= 1) continue; const k = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / L2));
    if (Math.hypot(ax + k * dx - o.x, ay + k * dy - o.y) < (o.ext ?? 8) + 2.4) sotto.push(o);
  }
  if (!sotto.length) return null; return { corpi: sotto, x0: Math.min(ax, x) - 40, y0: Math.min(ay, y) - 40, w: Math.abs(dx) + 80, h: Math.abs(dy) + 80 };
}

/** Il nome della Rich da posare. `ses` = il nome di una sessione (prova più in là e resta legato col filo); `cartiglio` = il motivo di «ti serve». */
export interface NomeRich {
  readonly x: number; readonly y: number; readonly r: number; readonly righe: readonly Riga[];
  readonly forte?: boolean; readonly vip?: boolean; readonly serve?: boolean; readonly cartiglio?: boolean; readonly ses?: boolean;
  /** l'id del pianeta, per sapere dov'è finito il nome del corpo col fuoco */ readonly chiave?: string;
}
/** L'ordine: sotto il puntatore o col fuoco, poi i cartigli, poi «ti serve», poi i soli (bozzetto `pesoEtichetta` :1256); l'ordinamento è stabile. */
export const pesoNome = (e: NomeRich): number => (e.vip ? 8 : 0) + (e.cartiglio ? 4 : 0) + (e.serve ? 2 : 0) + (e.forte ? 1 : 0);
export type Occupato = Riquadro & { opz?: boolean; corpo?: boolean };
export interface Pagina { readonly W: number; readonly H: number; readonly dpr: number; readonly lontano: boolean; readonly pannello: string; readonly corpi: readonly CorpoTaglio[] }
const tocca = (a: Riquadro, o: Riquadro): boolean => a[0] < o[0] + o[2] && a[0] + a[2] > o[0] && a[1] < o[1] + o[3] && a[1] + a[3] > o[1];

/** Il filo dal nome al suo pianeta, quando il nome si è dovuto allontanare (bozzetto `filoNome12` :1721). */
function filoNome(g: Penna, pal: Tavolozza, x: number, y: number, r: number, box: Riquadro): void {
  const [bx, by, bw, bh] = box; const ax = Math.max(bx, Math.min(bx + bw, x)), ay = Math.max(by, Math.min(by + bh, y)); const d = Math.hypot(x - ax, y - ay); if (d < r + 12) return;
  g.save(); g.strokeStyle = pal.tenue; g.globalAlpha = 0.85; g.lineWidth = 1; g.beginPath(); g.moveTo(ax, ay); g.lineTo(x - ((x - ax) / d) * (r + 2), y - ((y - ay) / d) * (r + 2)); g.stroke(); g.restore();
}

/** Posa e disegna un nome nel primo posto libero; senza posto si nasconde (compare al passaggio del mouse). Ritorna se l'ha posato. */
export function nomeRich(g: Penna, pal: Tavolozza, sp: SpriteRighe, p: Pagina, occupati: Occupato[], e: NomeRich): boolean {
  const { x, y, r, righe } = e; let w = 0; for (const rg of righe) w = Math.max(w, sp.largo(g, fontDi(rg), rg));
  const pad = e.cartiglio ? 7 : 0; const h = righe.reduce((n, rg) => n + rg.px + 3, -3) + pad * 2; w += pad * 2;
  const prove: [number, number][] = [];
  for (const d of e.forte ? [10, 24, 42, 64] : e.ses && p.lontano ? [8, 20, 34, 50] : [8, 20]) {
    prove.push([x + r + d, y - h / 2], [x - r - d - w, y - h / 2], [x - w / 2, y - r - d - h], [x - w / 2, y + r + d], [x + r + d, y - r - h], [x + r + d, y + r], [x - r - d - w, y - r - h],
      [x - r - d - w, y + r]);
  }
  let posto: [number, number, Riquadro] | null = null;
  for (const [px, py] of prove) {
    const box: Riquadro = [px - 2, py - 2, w + 4, h + 4]; if (box[0] < 4 || box[1] < 60 || box[0] + box[2] > p.W - 4 || box[1] + box[3] > p.H - 56) continue;
    if (!occupati.some((o) => tocca(box, o))) { posto = [px, py, box]; break; }
  }
  /* L7 (4), come B13 `vicino13` nella Minimal: il nome col fuoco, sotto il puntatore o scelto non si nasconde mai. Senza un posto pulito va nel
     primo posto vicino (da 8 a 36 px) che non va sotto l'interfaccia né sopra un altro nome; può coprire un corpo, come la scheda del fuoco di
     Hermes (render.ts:582-583, «Tooltip on focus — measured first so its rect joins the avoidance set») */
  if (!posto && e.vip) {
    vicino: for (const d of [8, 14, 24, 36]) for (const [px, py] of [[x + r + d, y - h / 2], [x - r - d - w, y - h / 2], [x - w / 2, y - r - d - h], [x - w / 2, y + r + d], [x + r + d, y - r - h],
      [x + r + d, y + r], [x - r - d - w, y - r - h], [x - r - d - w, y + r]] as [number, number][]) {
      const box: Riquadro = [px - 2, py - 2, w + 4, h + 4]; if (box[0] < 4 || box[1] < 60 || box[0] + box[2] > p.W - 4 || box[1] + box[3] > p.H - 56) continue;
      if (!occupati.some((o) => !o.corpo && tocca(box, o))) { posto = [px, py, box]; break vicino; }
    }
  }
  if (!posto) return false;
  occupati.push(posto[2]);
  if (e.ses && !e.cartiglio) filoNome(g, pal, x, y, r, posto[2]);
  if (e.cartiglio) { /* il cartiglio: fondo del pannello mezzo trasparente, bordo oro sottile, una linea che lo lega al corpo e non passa sopra un altro corpo */
    g.save(); g.fillStyle = p.pannello; g.strokeStyle = pal.serve; g.lineWidth = 1;
    g.beginPath(); g.roundRect(posto[0], posto[1], w, h, 8); g.globalAlpha = 0.8; g.fill(); g.globalAlpha = 0.75; g.stroke(); g.globalAlpha = 1;
    const ax = Math.max(posto[0], Math.min(posto[0] + w, x)), ay = Math.max(posto[1], Math.min(posto[1] + h, y)); g.globalAlpha = 0.8; const tagli = tagliLinea(p.corpi, ax, ay, x, y);
    if (tagli) { g.beginPath(); g.rect(tagli.x0, tagli.y0, tagli.w, tagli.h); for (const o of tagli.corpi) { const R = (o.ext ?? 8) + 2.4; g.moveTo(o.x + R, o.y); g.arc(o.x, o.y, R, 0, TONDO); } g.clip('evenodd'); }
    g.beginPath(); g.moveTo(ax, ay); const dd = Math.hypot(x - ax, y - ay) || 1; g.lineTo(x - ((x - ax) / dd) * (r + 2), y - ((y - ay) / dd) * (r + 2)); g.stroke(); g.restore();
  }
  g.textAlign = 'left'; g.textBaseline = 'top'; g.lineJoin = 'round'; g.strokeStyle = pal.contorno; g.lineWidth = 4;
  let yy = posto[1] + pad;
  for (const rg of righe) { sp.riga(g, pal, p.dpr, fontDi(rg), rg, posto[0] + pad, yy, !e.cartiglio); yy += rg.px + 3; }
  return true;
}
/** «Ti serve» sopra tutto: se il suo nome non trova posto per colpa della pillola della ronda, ci passa sopra (bozzetto `b9Etichetta` :2443). */
export function nomeSopraOpzioni(g: Penna, pal: Tavolozza, sp: SpriteRighe, p: Pagina, occupati: Occupato[], e: NomeRich): boolean {
  if (nomeRich(g, pal, sp, p, occupati, e)) return true;
  if (!e.serve || !occupati.some((o) => o.opz)) return false;
  const libero = occupati.filter((o) => !o.opz); const n = libero.length; const ok = nomeRich(g, pal, sp, p, libero, e);
  if (ok && libero.length > n) occupati.push(libero[libero.length - 1]!); return ok;
}
