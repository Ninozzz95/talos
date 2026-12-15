/*
 * Galaxy V2, i nomi sulla mappa (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 3). Funzioni pure: chi disegna misura i testi e passa i riquadri.
 * Contratto: il bozzetto della Minimal B13 (`etichetta` :2990, `postoLibero13` :1774, `vicino13` :1785, `filoNome12` :1721).
 * - fra le posizioni candidate vince la prima libera: non tocca un corpo, un nome già posato o le barre, e non si posa su un filo già tirato;
 * - un nome lontano dal suo pianeta ha un filo, e il filo non attraversa un altro nome né un altro corpo (MapServer RFC 81; Bekos et al.,
 *   etichettatura con linee guida); il taglio segmento-riquadro è quello di Liang-Barsky, col riquadro ristretto di 1 px;
 * - senza posto il nome si nasconde e compare al passaggio del mouse (aggancio B5), tranne quello col fuoco, sotto il puntatore o scelto, che va nel
 *   primo posto vicino anche sopra un corpo (Hermes `render.ts:582-583`: «Tooltip on focus — measured first so its rect joins the avoidance set»).
 */

export type Riquadro = [number, number, number, number];
/** Il segmento da (ax, ay) a (ex, ey) lungo cui si disegna il filo, e il centro del corpo a cui punta. */
export type Filo = readonly [number, number, number, number];
export interface Limiti { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
export interface Richiesta {
  readonly id: string; readonly x: number; readonly y: number; readonly r: number; readonly w: number; readonly h: number;
  /** il nome di un sole o di «ti serve»: prova più lontano */ readonly forte?: boolean;
  /** il nome di una sessione: due giri vicini, poi i lontani col filo */ readonly sessione?: boolean;
  /** col fuoco, sotto il puntatore o scelto: non si nasconde mai */ readonly vip?: boolean;
  readonly serve?: boolean; readonly cartiglio?: boolean;
}
export interface Posato { readonly id: string; readonly riquadro: Riquadro; readonly x: number; readonly y: number; readonly filo: Filo | null }

/** Le distanze dal bordo del corpo (B13: prima due giri vicini, 8 e 14 px, poi i lontani col filo). */
export const DISTANZE = Object.freeze({ forte: [8, 22, 40, 62], sessione: [8, 14, 20, 34, 50], altro: [8, 20], vicino: [8, 14] });
/** Oltre questa distanza dal bordo del corpo il nome ha il filo (8 px dal filo di cielo, stessa soglia per il disegno e per la prova). */
export const SOGLIA_FILO = 12;
/** I limiti della tela per i nomi: 4 px dai lati, sotto la barra in alto, sopra la barra in basso (bozzetto: 60 e H − 56). */
export const limitiDi = (W: number, H: number): Limiti => ({ x0: 4, y0: 60, x1: W - 4, y1: H - 56 });
/** L'ordine: sotto il puntatore o col fuoco, poi i cartigli, poi «ti serve», poi i soli; a parità l'ordine d'arrivo (bozzetto `pesoEtichetta`). */
export const pesoEtichetta = (e: Richiesta): number => (e.vip ? 8 : 0) + (e.cartiglio ? 4 : 0) + (e.serve ? 2 : 0) + (e.forte ? 1 : 0);

export const tocca = (a: Riquadro, o: Riquadro): boolean => a[0] < o[0] + o[2] && a[0] + a[2] > o[0] && a[1] < o[1] + o[3] && a[1] + a[3] > o[1];
/** Il segmento taglia il riquadro ristretto di 1 px? (Liang-Barsky: un filo che sfiora un bordo non conta) */
export function segmentoTaglia(x0: number, y0: number, x1: number, y1: number, o: Riquadro): boolean {
  const dx = x1 - x0, dy = y1 - y0; const p = [-dx, dx, -dy, dy];
  const q = [x0 - (o[0] + 1), o[0] + o[2] - 1 - x0, y0 - (o[1] + 1), o[1] + o[3] - 1 - y0]; let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i += 1) {
    if (p[i]! === 0) { if (q[i]! < 0) return false; continue; }
    const t = q[i]! / p[i]!;
    if (p[i]! < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 < t1;
}
/** Le otto posizioni attorno al corpo a una distanza: destra, sinistra, sopra, sotto, poi i quattro angoli. */
function candidati(x: number, y: number, r: number, w: number, h: number, d: number): [number, number][] {
  return [[x + r + d, y - h / 2], [x - r - d - w, y - h / 2], [x - w / 2, y - r - d - h], [x - w / 2, y + r + d],
    [x + r + d, y - r - h], [x + r + d, y + r], [x - r - d - w, y - r - h], [x - r - d - w, y + r]];
}
const fuori = (b: Riquadro, l: Limiti): boolean => b[0] < l.x0 || b[1] < l.y0 || b[0] + b[2] > l.x1 || b[1] + b[3] > l.y1;
/** Il punto del riquadro più vicino al corpo: lì parte il filo. */
const attacco = (b: Riquadro, x: number, y: number): [number, number] => [Math.max(b[0], Math.min(b[0] + b[2], x)), Math.max(b[1], Math.min(b[1] + b[3], y))];
/** Il filo di un nome posato, o null se il nome sta attaccato al corpo; finisce 2 px fuori dal corpo. */
export function filoDi(b: Riquadro, x: number, y: number, r: number): Filo | null {
  const [ax, ay] = attacco(b, x, y); const d = Math.hypot(x - ax, y - ay);
  if (d < r + SOGLIA_FILO) return null;
  return [ax, ay, x - ((x - ax) / d) * (r + 2), y - ((y - ay) / d) * (r + 2)];
}

/** La pagina dei nomi di un fotogramma: i riquadri occupati (corpi, barre, nomi già posati) e i fili già tirati. */
export class PaginaNomi {
  readonly occupati: Riquadro[];
  readonly zone: readonly Riquadro[];
  readonly nomi: Riquadro[] = [];
  readonly fili: Filo[] = [];
  readonly limiti: Limiti;
  constructor(limiti: Limiti, corpi: readonly Riquadro[] = [], zone: readonly Riquadro[] = []) {
    this.limiti = limiti; this.zone = zone; this.occupati = [...zone, ...corpi];
  }

  /** B13 `postoLibero13`: il nome non si posa su un filo già tirato, e il suo filo non taglia un altro riquadro (escluso quello del suo corpo). */
  private libero(e: Richiesta, b: Riquadro): boolean {
    for (const f of this.fili) if (segmentoTaglia(f[0], f[1], f[2], f[3], b)) return false;
    if (!e.sessione) return true;
    const filo = filoDi(b, e.x, e.y, e.r); if (!filo) return true;
    for (const o of this.occupati) {
      if (e.x > o[0] && e.x < o[0] + o[2] && e.y > o[1] && e.y < o[1] + o[3]) continue;
      if (segmentoTaglia(filo[0], filo[1], filo[2], filo[3], o)) return false;
    }
    return true;
  }

  /** B13 `vicino13`: il nome che non si nasconde mai va nel primo posto vicino che non va sotto le barre, non tocca un nome e non si posa su un filo. */
  private vicino(e: Richiesta): Riquadro | null {
    for (const d of DISTANZE.vicino) for (const [px, py] of candidati(e.x, e.y, e.r, e.w, e.h, d)) {
      const b: Riquadro = [px - 2, py - 2, e.w + 4, e.h + 4];
      if (fuori(b, this.limiti) || this.zone.some((o) => tocca(b, o)) || this.nomi.some((o) => tocca(b, o))) continue;
      if (this.fili.some((f) => segmentoTaglia(f[0], f[1], f[2], f[3], b))) continue;
      const [ax, ay] = attacco(b, e.x, e.y);
      if (Math.hypot(e.x - ax, e.y - ay) >= e.r + SOGLIA_FILO && this.nomi.some((o) => segmentoTaglia(ax, ay, e.x, e.y, o))) continue;
      return b;
    }
    return null;
  }

  /** Posa un nome: il riquadro e il filo, o null se non c'è posto (si nasconde e compare al passaggio del mouse). */
  posa(e: Richiesta): Posato | null {
    const distanze = e.forte ? DISTANZE.forte : e.sessione ? DISTANZE.sessione : DISTANZE.altro;
    let b: Riquadro | null = null;
    cerca: for (const d of distanze) for (const [px, py] of candidati(e.x, e.y, e.r, e.w, e.h, d)) {
      const c: Riquadro = [px - 2, py - 2, e.w + 4, e.h + 4];
      if (fuori(c, this.limiti) || this.occupati.some((o) => tocca(c, o)) || !this.libero(e, c)) continue;
      b = c; break cerca;
    }
    if (!b && e.vip) b = this.vicino(e);
    if (!b) return null;
    this.occupati.push(b); this.nomi.push(b);
    const filo = e.sessione ? filoDi(b, e.x, e.y, e.r) : null;
    if (filo) this.fili.push([filo[0], filo[1], e.x, e.y]);
    return { id: e.id, riquadro: b, x: b[0] + 2, y: b[1] + 2, filo };
  }
}

/** Posa tutti i nomi di un fotogramma nell'ordine giusto. Il risultato ha una voce per ogni richiesta posata. */
export function posaEtichette(richieste: readonly Richiesta[], pagina: PaginaNomi): Map<string, Posato> {
  const out = new Map<string, Posato>();
  const ordinate = richieste.map((e, i) => ({ e, i })).sort((a, b) => pesoEtichetta(b.e) - pesoEtichetta(a.e) || a.i - b.i);
  for (const { e } of ordinate) { const p = pagina.posa(e); if (p) out.set(e.id, p); }
  return out;
}
