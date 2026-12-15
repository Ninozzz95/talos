/*
 * Galaxy V2, la disposizione (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 3). Funzioni pure, senza tela né DOM: il disegno (lotto 4)
 * le chiama con l'area libera, la camera e il tempo del moto. Contratto: il bozzetto approvato e le rifiniture B13 della Minimal.
 * - grandezze: pianeti dai token (`corpiDellaStella` :1227), soli dalla somma dei token del progetto su una scala logaritmica con l'origine sul
 *   sole più piccolo (`raggioSole` B10 :1788, `fattoreSole10`, origine che scende soltanto: `origine11` :1585), tenuti a passi di 10 s (`tokTenuto11`);
 * - orbite: una per pianeta fino a 4, poi due, oltre 10 tre, fuori dalla corona del sole (`raggiOrbite12` :1635, `orbite12` :1642);
 * - spazio: due corpi dello stesso sole non si toccano (`spazio10` :1806); più token = mai più piccolo; «ti serve» non cede;
 * - sistemi sullo spazio disponibile (`disponi12` :1730), con la regola di oggi «una stella nuova non sposta le altre» (`cielo-dati.js:6`);
 * - cielo fisso: si rifà solo se un'orbita si sposta di più di 1,5 px o un sole di più di 0,75 px (B13 `fissoMinimal13`);
 * - la Rich (lotto 5): la scala dei dettagli da vicino (`scalaDett` :977) e l'atmosfera del contesto usato nell'ingombro (`spessoreAtm` :978,
 *   `corpiDellaStella` con rich, `cerchi10` e `spazio10` con atm); senza `rich` la disposizione è quella della Minimal.
 */
import { STATI, type StatoGalaxy } from './stati.ts';
import { TOK, fattoreToken } from './modello.ts';

export const TONDO = Math.PI * 2;
/** Zoom: d'insieme fino a 0,95, poi il progetto, oltre 2,4 la sessione (bozzetto :2722-2723). */
export const ZOOM = Object.freeze({ min: 0.06, max: 5, progetto: 0.95, sessione: 2.4 });
/** Orbite della Rich e della Minimal (B12 :1628): inclinazione, spazio dalla corona, corona come multiplo del sole. */
export const ORBITE = Object.freeze({ fy: 0.88, gap: 3, corona: 1.15, base: 6, minimo: 3.2, moto: 0.05 });
/** La scala dei soli (B10 :1767): f = 1 + (T − 1)·(1 − e^(−P·Δ/(T − 1))), Δ = decadi sopra il sole più piccolo. */
export const SOLE = Object.freeze({ P: 2.0, T: 3.6, base: 3.75, tettoPx: 48, tettoVicino: 0.3, minimo: 5, passoMs: 10_000 });
/** Soglie del cielo fisso (B13): il filo di cielo di 3,2 px attorno al corpo copre lo scarto. */
export const SOGLIE_FISSO = Object.freeze({ orbita: 1.5, sole: 0.75 });

export interface CorpoIn {
  readonly id: string; readonly stato: StatoGalaxy; readonly token: number | null; readonly da: number | null; readonly haMotivo?: boolean;
  /** il contesto usato, in percento (null = non misurato): l'atmosfera della Rich */ readonly contesto?: number | null;
}
export interface SistemaIn { readonly chiave: string; readonly ordine: number; readonly corpi: readonly CorpoIn[] }
export interface Area { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }
export interface Posto { readonly x: number; readonly y: number; readonly r12: number }
export interface CorpoDisposto { readonly corpo: CorpoIn; r: number; a: number; R: number; px: number; py: number; readonly fattore: number }
export interface SistemaDisposto { readonly corpi: CorpoDisposto[]; readonly rs: number; readonly ext: number; readonly raggi: number[]; readonly cintura: CorpoIn[] }

/** Quanto si allarga ogni segno (bozzetto `ESTESO` :574): serve al filo di cielo e allo spazio. */
const lwServe = (r: number): number => Math.max(2.6, r * 0.24);
const lineare = (r: number): number => r;
const ESTESO: Readonly<Record<string, (r: number) => number>> = Object.freeze({
  serve: (r: number) => r * 1.12 + Math.max(2.5, r * 0.45) + lwServe(r) / 2 + 0.9, triangolo: (r: number) => r * 1.38, barre: (r: number) => r * 1.05,
  quadrato: (r: number) => r * 1.18, freccia: (r: number) => r * 1.22, tratteggio: (r: number) => r * 1.08, spunta: (r: number) => r * 1.08,
  anello: (r: number) => r * 1.05, cometa: (r: number) => r * 1.25, disco: (r: number) => r, lune: (r: number) => r,
});
export const esteso = (stato: StatoGalaxy, r: number): number => (ESTESO[STATI[stato]?.forma ?? 'spunta'] ?? lineare)(r);
/** Quanto occupa un corpo col suo filo di cielo (le lune della Minimal stanno a 2r): bozzetto `ingombro` :1224. */
export const ingombro = (stato: StatoGalaxy, r: number, extra = 0): number =>
  (STATI[stato]?.forma === 'lune' ? r * 2 + Math.max(2.2, r * 0.36) + 2.4 : esteso(stato, r) + extra + 2.4);
/** Gli stati col distintivo accanto al corpo (B10 `DISTINTIVO10`). */
const DISTINTIVO = new Set<StatoGalaxy>(['pausa', 'interrotta', 'fermata', 'finita', 'errore']);
/** Chi avrebbe l'atmosfera nella Rich: la stima dell'ingombro ne tiene 3 px (`conAtm` :1476, `stimaSistema12` :1694). */
const conAtmosfera = (s: StatoGalaxy): boolean => s !== 'serve' && s !== 'finita' && s !== 'nuova';

/** La scala dei corpi della Rich: come la Minimal fino al livello della sessione, poi il pianeta cresce perché la superficie si legga (`scalaDett` :977). */
export const scalaDettagli = (z: number): number => (z < ZOOM.sessione ? Math.min(1.8, Math.sqrt(z)) : Math.min(3.6, Math.sqrt(ZOOM.sessione) * (z / ZOOM.sessione) ** 1.15));
/** Lo spessore dell'atmosfera della Rich dal contesto usato: almeno 2,6 px, fino a 0,3 r col contesto pieno; niente se non misurato (`spessoreAtm` :978, B11). */
export const spessoreAtmosfera = (contesto: number | null | undefined, r: number): number => (contesto == null ? 0 : Math.max(2.6, r * (0.08 + (0.22 * Math.min(100, contesto)) / 100)));
/** L'atmosfera di un corpo disposto nella Rich: solo per chi ce l'ha (non «ti serve», «finita», «nuova»). */
export const atmosferaDi = (P: CorpoDisposto): number => (conAtmosfera(P.corpo.stato) ? spessoreAtmosfera(P.corpo.contesto, P.r) : 0);
type Atmosfera = (P: CorpoDisposto) => number;
const senzaAtmosfera: Atmosfera = () => 0;

/** Il corpo più piccolo: 3,2 px fino a zoom 0,22, poi scende con lo zoom fino a 1,7 px a 0,06 (B12 `min12` :1630). */
export const minimoPianeta = (z: number): number => ORBITE.minimo * Math.min(1, Math.sqrt(Math.max(0.01, z) / 0.22));
/** La scala dei corpi della Minimal a uno zoom (bozzetto `Math.min(1.8, Math.sqrt(z))`). */
export const scalaDi = (z: number): number => Math.min(1.8, Math.sqrt(z));
/** Il raggio di un pianeta: il più piccolo mai sotto 3,2 px, e il rapporto fra grandi e piccoli uguale a ogni zoom. */
export const raggioPianeta = (fattore: number, scala: number): number => Math.max(ORBITE.minimo, (ORBITE.base * TOK.fMin) * scala) * (fattore / TOK.fMin);

/** Chi sta in orbita e chi nella cintura (bozzetto `disponi` :2808): prima per stato, poi i più recenti; le vive tutte, le finite fino a 6 corpi. */
export function inOrbita(corpi: readonly CorpoIn[]): { orbita: CorpoIn[]; cintura: CorpoIn[] } {
  const ordinate = [...corpi].sort((a, b) => STATI[a.stato].rango - STATI[b.stato].rango || (b.da ?? 0) - (a.da ?? 0));
  const vive = ordinate.filter((c) => c.stato !== 'finita');
  const finite = ordinate.filter((c) => c.stato === 'finita');
  const posto = Math.max(0, 6 - vive.length);
  return { orbita: [...vive, ...finite.slice(0, posto)], cintura: finite.slice(posto) };
}
/** I token del progetto: la somma di quelli misurati, null se nessuno lo è (mai uno zero inventato). */
export const tokenDelSistema = (corpi: readonly CorpoIn[]): number | null =>
  corpi.reduce<number | null>((n, c) => (c.token === null ? n : (n ?? 0) + c.token), null);
/** Il raggio minimo di un sistema in unità del mondo, dalle orbite fisse di prima (bozzetto `disponi` :2816): fa da pavimento all'ingombro. */
export function raggioBase(corpi: readonly CorpoIn[]): number {
  const { orbita } = inOrbita(corpi); const vive = corpi.filter((c) => c.stato !== 'finita').length;
  return 48 + orbita.length * (vive > 10 ? 13 : 19) + 18;
}

/** L'origine della scala dei soli: il log10 dei token del sole più piccolo; scende soltanto (B11: se seguiva il piccolo che cresce, tutti i soli cambiavano). */
export function origineSoli(sistemi: readonly SistemaIn[], prima: number | null = null): number {
  let m = Infinity;
  for (const s of sistemi) { const t = tokenDelSistema(s.corpi); if (t !== null && t > 0) m = Math.min(m, Math.log10(t)); }
  const v = Number.isFinite(m) ? m : 3;
  return prima === null ? v : Math.min(prima, v);
}
export function fattoreSole(tok: number | null, origine: number): number {
  if (tok === null || tok <= 0) return 1;
  const d = Math.max(0, Math.log10(tok) - origine);
  return 1 + (SOLE.T - 1) * (1 - Math.exp((-SOLE.P * d) / (SOLE.T - 1)));
}
/** I token che fanno la grandezza del sole, tenuti fino al prossimo passo di 10 s; subito se compaiono, spariscono o scendono (B11 `tokTenuto11`). */
export interface Tenuto { readonly tok: number | null; readonly passo: number }
export function tieniToken(prima: Tenuto | undefined, tok: number | null, adessoMs: number): Tenuto {
  const passo = Math.floor(adessoMs / SOLE.passoMs);
  if (!prima || prima.passo !== passo || (tok === null) !== (prima.tok === null) || (tok !== null && prima.tok !== null && tok < prima.tok)) return { tok, passo };
  return prima;
}
export interface IngressiSole { readonly tok: number | null; readonly origine: number; readonly z: number; readonly scala: number; readonly maxR: number; readonly dVicino: number; readonly rich?: boolean }
/** Il raggio del sole: la somma dei token sulla scala dei soli, il tetto del vicino, mai sotto 1,2 volte il suo pianeta più grande. Ogni stile segue il SUO
 *  bozzetto (R5, giudice v3287): la Rich l'ufficiale (`raggioSole` :1788, il pianeta più grande conta per intero), la Minimal B13 (:1887, `kL`). */
export function raggioSole({ tok, origine, z, scala, maxR, dVicino, rich = false }: IngressiSole): number {
  const u = Math.max(minimoPianeta(z), (ORBITE.base * TOK.fMin) * scala);
  const tetto = Math.min(SOLE.tettoPx, SOLE.tettoVicino * dVicino * z);
  const kL = rich ? 1 : minimoPianeta(z) / ORBITE.minimo; /* solo la Minimal (B13): oltre lo zoom 0,22 il pianeta più grande conta in proporzione al sole che rimpicciolisce (B13 :1889; Enormi era sceso a 1,8) */
  return Math.max(Math.min(SOLE.base * u * fattoreSole(tok, origine), tetto), maxR * kL * 1.2 + 1, SOLE.minimo);
}
/** I raggi delle orbite e l'ingombro del sistema dal sole (B12 `raggiOrbite12`). */
export function raggiOrbite(rs: number, es: readonly number[]): { R: number[]; per: number; ext: number } {
  const corona = rs * ORBITE.corona + 3; const per = es.length <= 4 ? 1 : es.length <= 10 ? 2 : 3;
  const eG: number[] = []; for (let k = 0; k < es.length; k += per) eG.push(Math.max(...es.slice(k, k + per)));
  const R: number[] = []; let r = (corona + eG[0]! + ORBITE.gap) / ORBITE.fy; R.push(r);
  for (let g = 1; g < eG.length; g += 1) { r += Math.max(7, (eG[g - 1]! + eG[g]!) * 0.45 + 3); R.push(r); }
  return { R, per, ext: r + eG[eG.length - 1]! + 4 };
}

/** I cerchi che un corpo occupa: il corpo col filo, il distintivo col suo dischetto, il segno del motivo di «ti serve» (B10 `cerchi10`). */
export function cerchiDelCorpo(P: CorpoDisposto, atm: Atmosfera = senzaAtmosfera): [number, number, number][] {
  const st = P.corpo.stato, r = P.r; const a = atm(P); const e = esteso(st, r) + a;
  const c: [number, number, number][] = [[0, 0, Math.max(ingombro(st, r, a), st === 'muta' || st === 'nuova' ? r + 5.2 + 2.4 : 0)]];
  if (DISTINTIVO.has(st)) { const s = Math.max(4.8, e * 0.62); const d = (e + 1 + s * 0.7) * 0.7071; c.push([d, -d, s * (st === 'errore' ? 1.4 : 1) + 3.4]); }
  if (st === 'serve' && P.corpo.haMotivo) { const s = Math.max(5.5, r * 0.85); c.push([r * 1.6, -r * 1.6, s + 3.4]); }
  return c;
}
/** Due corpi dello stesso sole che si toccherebbero si scostano lungo la congiungente; «ti serve» non si sposta (B10 `spazio10`). */
export function scostaCorpi(out: CorpoDisposto[], atm: Atmosfera = senzaAtmosfera): void {
  const C = out.map((P) => cerchiDelCorpo(P, atm));
  for (let giro = 0; giro < 5; giro += 1) {
    let mosso = false;
    for (let i = 0; i < out.length; i += 1) for (let j = i + 1; j < out.length; j += 1) {
      const A = out[i]!, B = out[j]!; let peggio: { ux: number; uy: number; manca: number } | null = null;
      for (const a of C[i]!) for (const b of C[j]!) {
        let dx = B.px + b[0] - (A.px + a[0]), dy = B.py + b[1] - (A.py + a[1]); let d = Math.hypot(dx, dy); const serve = a[2] + b[2] + 1;
        if (d >= serve) continue;
        if (d < 1e-3) { dx = 0; dy = 1; d = 1e-3; }
        const manca = serve - d + 0.2; if (!peggio || manca > peggio.manca) peggio = { ux: dx / d, uy: dy / d, manca };
      }
      if (!peggio) continue;
      const fA = A.corpo.stato === 'serve' ? 0 : B.corpo.stato === 'serve' ? 1 : 0.5; const fB = 1 - fA;
      A.px -= peggio.ux * peggio.manca * fA; A.py -= peggio.uy * peggio.manca * fA; B.px += peggio.ux * peggio.manca * fB; B.py += peggio.uy * peggio.manca * fB; mosso = true;
    }
    if (!mosso) break;
  }
}

export interface IngressiSistema {
  readonly sx: number; readonly sy: number; readonly z: number; readonly tMoto: number; readonly origine: number; readonly dVicino: number;
  /** i token tenuti a passi di 10 s (tieniToken); senza, la somma di adesso */ readonly tokSole?: number | null;
  /** la Rich: scala dei dettagli e atmosfera nell'ingombro */ readonly rich?: boolean;
}
/** I corpi di un sistema sullo schermo (bozzetto `corpiDellaStella` con `orbite12`, come la Minimal di B13): grandezze, orbite, poi lo spazio. */
export function disponiSistema(sistema: SistemaIn, { sx, sy, z, tMoto, origine, dVicino, tokSole, rich = false }: IngressiSistema): SistemaDisposto {
  const { orbita, cintura } = inOrbita(sistema.corpi); const scala = rich ? scalaDettagli(z) : scalaDi(z); const atm = rich ? atmosferaDi : senzaAtmosfera;
  const out: CorpoDisposto[] = orbita.map((corpo) => {
    const fattore = fattoreToken(corpo.token, corpo.stato); return { corpo, fattore, r: raggioPianeta(fattore, scala), a: 0, R: 0, px: sx, py: sy };
  });
  let maxR = 0; for (const P of out) maxR = Math.max(maxR, P.corpo.stato === 'serve' ? P.r * 1.12 : P.r);
  const tok = tokSole === undefined ? tokenDelSistema(sistema.corpi) : tokSole;
  const rs = raggioSole({ tok, origine, z, scala, maxR, dVicino, rich });
  if (!out.length) return { corpi: out, rs, ext: 0, raggi: [], cintura };
  const { R, per, ext } = raggiOrbite(rs, out.map((P) => ingombro(P.corpo.stato, P.r, atm(P))));
  const giri = R.length; const moto = out.some((P) => P.corpo.stato === 'serve') ? 0 : tMoto * ORBITE.moto; /* il sistema gira tutto insieme; con un «ti serve» sta fermo */
  out.forEach((P, k) => {
    const g0 = Math.floor(k / per), j = k % per; const a = (g0 / giri) * Math.PI + sistema.ordine * 0.7 + (j * TONDO) / per + moto;
    P.a = a; const Rg = R[g0]!; P.R = Rg; P.px = sx + Math.cos(a) * Rg; P.py = sy + Math.sin(a) * Rg * ORBITE.fy;
  });
  for (let i = 0; i < out.length; i += 1) for (let j = i + 1; j < out.length; j += 1) { /* se due corpi si toccherebbero il più grande si stringe, mai sotto il piccolo */
    const A = out[i]!, B = out[j]!; const d = Math.hypot(A.px - B.px, A.py - B.py);
    const eA = ingombro(A.corpo.stato, A.r, atm(A)), eB = ingombro(B.corpo.stato, B.r, atm(B)); if (eA + eB + 2 <= d) continue;
    const [gr, pi] = A.corpo.stato === 'serve' ? [B, A] : B.corpo.stato === 'serve' ? [A, B] : A.r >= B.r ? [A, B] : [B, A];
    if (gr.corpo.stato === 'serve') continue;
    const libero = d - 2 - ingombro(pi.corpo.stato, pi.r, atm(pi)); const k = ingombro(gr.corpo.stato, gr.r, atm(gr)) / gr.r;
    gr.r = Math.min(gr.r, Math.max(pi.r, ORBITE.minimo, libero / k));
  }
  const ord = out.filter((P) => P.corpo.stato !== 'serve').sort((a, b) => b.fattore - a.fattore); /* più token = mai più piccolo */
  for (let i = 1; i < ord.length; i += 1) { const q = ord[i]!, p = ord[i - 1]!; if (q.r > p.r) q.r = p.r; }
  scostaCorpi(out, atm);
  return { corpi: out, rs, ext, raggi: [...new Set(out.map((P) => Math.round(P.R * 10) / 10))], cintura };
}

/** L'ingombro di un sistema a uno zoom, senza disegnarlo, senza il tetto del vicino (B12 `stimaSistema12`). */
export function stimaSistema(sistema: SistemaIn, z: number, origine: number): number {
  const scala = scalaDi(z); const u = Math.max(ORBITE.minimo, (ORBITE.base * TOK.fMin) * scala); const es: number[] = []; let maxR = 0;
  for (const c of inOrbita(sistema.corpi).orbita) {
    const r = u * (fattoreToken(c.token, c.stato) / TOK.fMin); maxR = Math.max(maxR, r); es.push(ingombro(c.stato, r, conAtmosfera(c.stato) ? 3 : 0));
  }
  const rs = raggioSole({ tok: tokenDelSistema(sistema.corpi), origine, z, scala, maxR: maxR ? maxR : 0, dVicino: Infinity });
  return es.length ? raggiOrbite(rs, es).ext : rs * ORBITE.corona + 10;
}

/** Il caso fisso di un progetto (lo stesso a ogni apertura): FNV-1a come il bozzetto (`hashId` :875). */
export const impronta = (t: string): number => { let h = 2166136261; for (const ch of String(t)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export interface Disposizione { readonly posti: ReadonlyMap<string, Posto>; readonly zInsieme: number }
export interface OpzioniDisposizione { readonly area: Area; readonly origine: number; readonly prima?: Disposizione | null; readonly nomeDi?: (s: SistemaIn) => string }

/**
 * I sistemi sullo spazio disponibile (B12 `disponi12`): un girasole con un po' di caso fisso per progetto, poi ogni sistema tiene il suo spazio e
 * tutti sono tirati verso il centro, più in verticale; lo zoom d'insieme e la grandezza dei sistemi si ripetono finché si accordano.
 * Con `prima`, i sistemi che c'erano restano fermi dove stavano e si muovono solo i nuovi (cielo-dati.js:6). Un cambio di stato non sposta niente.
 */
export function disponiSistemi(sistemi: readonly SistemaIn[], { area, origine, prima = null, nomeDi = (s) => s.chiave }: OpzioniDisposizione): Disposizione {
  const S = [...sistemi]; const posti = new Map<string, Posto>();
  if (!S.length) return { posti, zInsieme: 1 };
  const fermi = S.map((s) => prima?.posti.get(s.chiave) ?? null);
  if (fermi.every(Boolean)) { S.forEach((s, i) => posti.set(s.chiave, fermi[i] as Posto)); return { posti, zInsieme: prima?.zInsieme ?? 1 }; }
  const solo = S[0]!; if (S.length === 1) { posti.set(solo.chiave, { x: 0, y: 0, r12: Math.max(raggioBase(solo.corpi), stimaSistema(solo, 1, origine)) }); return { posti, zInsieme: 1 }; }
  const LW = area.x1 - area.x0 - 140, LH = area.y1 - area.y0 - 70; const asp = Math.max(1.2, Math.min(2.4, LW / Math.max(1, LH)));
  const kv = 1 / 0.86; /* i sistemi sono più bassi che larghi */
  const caso = S.map((s): [number, number] => { const h = impronta(`pos|${nomeDi(s)}`); return [(h % 1000) / 1000 - 0.5, ((h >>> 10) % 1000) / 1000 - 0.5]; });
  const mobile = fermi.map((f) => !f); const tuttiNuovi = mobile.every(Boolean);
  let z = tuttiNuovi ? 0.16 : prima?.zInsieme ?? 0.16; let P: [number, number][] = []; let rad: number[] = [];
  for (let giro = 0; giro < 6; giro += 1) {
    rad = S.map((s, i) => (fermi[i] ? (fermi[i] as Posto).r12 + 22 / z : (stimaSistema(s, z, origine) + 22) / z));
    const medio = rad.reduce((a, b) => a + b, 0) / S.length;
    P = S.map((s, i): [number, number] => {
      const f = fermi[i]; if (f) return [f.x, f.y];
      const [c0, c1] = caso[i]!; const ang = i * 2.399963 + c0 * 1.1; const rr = Math.sqrt(i + 0.35) * medio * 1.25 * (1 + c1 * 0.35);
      return [Math.cos(ang) * rr * Math.sqrt(asp), Math.sin(ang) * rr / Math.sqrt(asp)];
    });
    for (let it = 0; it < 420; it += 1) {
      for (let i = 0; i < S.length; i += 1) for (let j = i + 1; j < S.length; j += 1) {
        if (!mobile[i] && !mobile[j]) continue;
        const Pi = P[i]!, Pj = P[j]!; let dx = Pj[0] - Pi[0], dy = (Pj[1] - Pi[1]) * kv; let d = Math.hypot(dx, dy); const serve = rad[i]! + rad[j]!;
        if (d >= serve) continue;
        if (d < 1e-3) { dx = 1; dy = 0; d = 1; }
        const m = serve - d; const wi = mobile[i] && mobile[j] ? 0.5 : mobile[i] ? 1 : 0; const wj = mobile[i] && mobile[j] ? 0.5 : mobile[j] ? 1 : 0;
        Pi[0] -= (dx / d) * m * wi; Pi[1] -= ((dy / d) * m * wi) / kv; Pj[0] += (dx / d) * m * wj; Pj[1] += ((dy / d) * m * wj) / kv;
      }
      if (it < 320 && tuttiNuovi) { const k = 0.012; for (const p of P) { p[0] -= p[0] * k; p[1] -= p[1] * k * asp * asp; } } /* in verticale tira di più */
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    P.forEach((p, i) => { const q = rad[i]!; x0 = Math.min(x0, p[0] - q); x1 = Math.max(x1, p[0] + q); y0 = Math.min(y0, p[1] - q * 0.86); y1 = Math.max(y1, p[1] + q * 0.86); });
    const zf = Math.max(ZOOM.min, Math.min(ZOOM.progetto - 0.01, Math.min(LW / (x1 - x0), LH / (y1 - y0))));
    const fermo = Math.abs(zf - z) / z < 0.04; z = fermo ? zf : Math.sqrt(z * zf);
    if (fermo || !tuttiNuovi) break;
  }
  if (tuttiNuovi) {
    const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cy = P.reduce((a, p) => a + p[1], 0) / P.length;
    P = P.map((p): [number, number] => [p[0] - cx, p[1] - cy]);
  }
  S.forEach((s, i) => posti.set(s.chiave, fermi[i] ?? { x: P[i]![0], y: P[i]![1], r12: Math.max(raggioBase(s.corpi), rad[i]! - 22 / z) }));
  return { posti, zInsieme: z };
}

/** La camera che porta il punto del mondo al centro dell'area libera (bozzetto `centra` :1290 e `aSchermo` :2804). */
export interface Camera { readonly x: number; readonly y: number; readonly z: number }
export function centra(wx: number, wy: number, z: number, area: Area, W: number, H: number): Camera {
  const zz = Math.max(ZOOM.min, Math.min(ZOOM.max, z));
  return { x: wx - ((area.x0 + area.x1) / 2 - W / 2) / zz, y: wy - ((area.y0 + area.y1) / 2 - H / 2) / zz, z: zz };
}
export const aSchermo = (cam: Camera, W: number, H: number, wx: number, wy: number): [number, number] => [(wx - cam.x) * cam.z + W / 2, (wy - cam.y) * cam.z + H / 2];
/** «Tutta la galassia»: tutti i sistemi nell'area libera, restando al livello d'insieme (bozzetto `inquadraTutto` :2821). */
export function inquadraTutto(posti: ReadonlyMap<string, Posto>, area: Area, W: number, H: number): Camera {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of posti.values()) { x0 = Math.min(x0, p.x - p.r12); x1 = Math.max(x1, p.x + p.r12); y0 = Math.min(y0, p.y - p.r12); y1 = Math.max(y1, p.y + p.r12); }
  if (!Number.isFinite(x0)) return centra(0, 0, 1, area, W, H);
  const z = Math.max(ZOOM.min, Math.min(ZOOM.progetto - 0.01, Math.min((area.x1 - area.x0 - 140) / (x1 - x0), (area.y1 - area.y0 - 70) / (y1 - y0))));
  return centra((x0 + x1) / 2 + 30 / z, (y0 + y1) / 2, z, area, W, H);
}
/** La distanza dal sole più vicino, in unità del mondo: il tetto perché un sole non copra il vicino (B10 `dVicino10`). */
export function distanzeVicini(posti: ReadonlyMap<string, Posto>): Map<string, number> {
  const out = new Map<string, number>(); const l = [...posti.entries()];
  for (const [k, p] of l) { let d = Infinity; for (const [k2, q] of l) if (k2 !== k) d = Math.min(d, Math.hypot(q.x - p.x, q.y - p.y)); out.set(k, d); }
  return out;
}

/** Ciò che sta sul cielo fisso per un sistema: il sole e i raggi delle orbite sullo schermo. */
export interface Fisso { readonly firma: string; readonly sistemi: readonly { readonly rs: number; readonly ext: number; readonly raggi: readonly number[] }[] }
/** Il cielo fisso va rifatto? Sì se cambia la firma esatta (camera, finestra, tema, posti, numero di orbite) o se un'orbita si è spostata di più di 1,5 px
    o un sole di più di 0,75 px. Sotto, il filo di cielo di 3,2 px copre lo scarto (B13: con la firma esatta si rifaceva 26 volte in 5 s con Pieni). */
export function fissoDaRifare(prima: Fisso | null, adesso: Fisso): boolean {
  if (!prima || prima.firma !== adesso.firma || prima.sistemi.length !== adesso.sistemi.length) return true;
  const lontano = (a: number, b: number, t: number): boolean => Math.abs(a - b) > t;
  return adesso.sistemi.some((q, i) => {
    const p = prima.sistemi[i]!;
    return q.raggi.length !== p.raggi.length || lontano(q.rs, p.rs, SOGLIE_FISSO.sole) || lontano(q.ext, p.ext, SOGLIE_FISSO.orbita)
      || q.raggi.some((r, k) => lontano(r, p.raggi[k]!, SOGLIE_FISSO.orbita));
  });
}
