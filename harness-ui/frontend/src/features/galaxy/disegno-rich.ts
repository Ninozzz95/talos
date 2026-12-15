/*
 * Galaxy V2, il disegno della Rich (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 5). Contratto: il bozzetto approvato (UFFICIALE,
 * sha256 bb3decc3…5ca5): `disegnaTuttoRich` :676 con gli agganci B4-B12 (`effettoStato` :615, `lampoRich` :639, `brillamenti` :1542,
 * `cinturaPunti11` :1613, le comete :786-810), le opzioni accese di serie (`QUATTRO10` :1767: Token e grandezza, Capitali incise, Ronda d'oro, Grana;
 * `ronda9` :2288, `gruppiRonda10` :1879, `tacche9` :2431, `pillola9` :2435, `b9Opz` :2298). Il faro di «ti serve» è quello della Minimal (B3).
 * Quattro tele: il FONDO e le due dello SCINTILLIO (disegno-rich-cielo.ts, rifatte solo quando cambia la firma), la VIVA a ogni fotogramma (scie,
 * effetti, fari, lampi, brillamenti, comete, corpi, nomi), le OPZIONI (la pillola della ronda) sotto la viva. Le altre opzioni del bozzetto non entrano.
 * Nessun testo inventato qui: nomi, frasi, righe dei token e della pillola arrivano da chi chiama, nella lingua di chi guarda.
 */
import { STATI, type StatoGalaxy } from './stati.ts';
import { ORBITE, TONDO, esteso, type Area, type Camera, type CorpoDisposto, type CorpoIn, type SistemaDisposto } from './disposizione.ts';
import { CAR, faro, livelloDi, ordina, segno, type Bersaglio, type CreaTela, type Momento, type Penna, type Tavolozza } from './disegno-minimal.ts';
import { DisegnoRichCielo, TAVOLOZZE_RICH, bagliori, type BaglioreSole, type SoleCielo, type TavolozzaRich } from './disegno-rich-cielo.ts';
import { FasiCorpi, SpritePianeti, alone, anelliDietro, conAtmosfera, filo, pianeta, rgba, spessoreAtm, type DatiPianeta, type Livello, type Riquadro, type SpritePianetiTema } from './disegno-rich-pianeti.ts';
import { MONO, SpriteRighe, dividiRighe, nomeSopraOpzioni, pesoNome, rigaCapitali, rigaToken, type NomeRich, type Occupato, type Riga } from './etichette-rich.ts';

/** Le quattro opzioni accese di serie (owner, B10); le altre del bozzetto non entrano. */
export interface OpzioniRich { readonly tokmag: boolean; readonly capitali: boolean; readonly ronda: boolean; readonly grana: boolean }
export const QUATTRO: OpzioniRich = Object.freeze({ tokmag: true, capitali: true, ronda: true, grana: true });

export interface SistemaRich {
  readonly chiave: string; /** l'ordine del progetto: il caso fisso di corona, brillamenti, cintura */ readonly ordine: number;
  readonly sx: number; readonly sy: number; readonly disposto: SistemaDisposto;
  /** il raggio del sistema nel mondo senza orbite (la cintura ci sta sopra) */ readonly raggioMondo: number; /** l'ingombro nel mondo (r12) */ readonly ingombroMondo: number;
  /** gli stati mostrati di tutte le sue sessioni, cintura compresa */ readonly visti: readonly StatoGalaxy[];
  readonly nome: string; readonly riassunto: string; readonly libere?: boolean; /** i token del progetto, null se nessuno misurato */ readonly tok: number | null;
  /** la riga «Token e grandezza» del sole, già scritta */ readonly rigaToken?: string;
}
export interface CometaRich { readonly id: string; readonly x: number; readonly y: number; /** la direzione d'arrivo */ readonly a0: number; readonly nome: string; readonly frase: string }
export interface TestiRich {
  readonly nome: (c: CorpoIn) => string; readonly frase: (c: CorpoIn) => string; readonly finite: (n: number) => string; readonly dati: (c: CorpoIn) => DatiPianeta;
  /** la riga «Token e grandezza» di un pianeta */ readonly token?: (c: CorpoIn) => string; /** il motivo per intero di «ti serve» */ readonly motivoIntero?: (c: CorpoIn) => string;
  /** l'ora dell'ultimo lampo (nascita, fine, errore, richiesta) */ readonly lampo?: (c: CorpoIn) => number; /** appena nata */ readonly nasce?: (c: CorpoIn) => boolean;
  readonly altriAgenti?: (n: number) => string; /** la pillola della ronda: «n ti servono fuori vista…» */ readonly fuoriVista?: (n: number) => string;
}
export interface ScenaRich {
  readonly W: number; readonly H: number; readonly dpr: number; readonly camera: Camera; readonly sistemi: readonly SistemaRich[]; readonly comete: readonly CometaRich[];
  readonly testi: TestiRich; /** più di 100 sessioni */ readonly enorme: boolean; /** la lingua di chi guarda, per le maiuscole */ readonly locale: string;
}
export interface ScelteRich {
  readonly sopra?: string | null; readonly fuoco?: string | null; readonly scelto?: string | null;
  /** L7 (WCAG 1.4.13): Esc ha chiuso il nome del pianeta col fuoco; l'anello resta */ readonly fuocoSenzaNome?: boolean;
  /** il sole sotto il puntatore, col fuoco o scelto */ readonly stella?: string | null; /** il sole che accende le sue costellazioni (ordine) */ readonly acc?: number | null;
  readonly passa?: (st: StatoGalaxy) => boolean; /** barre, coda, pannello: né nomi né camera ci vanno sotto */ readonly zone?: readonly Riquadro[];
  /** l'area libera (la ronda guarda fuori da qui) */ readonly area?: Area; /** minuti indietro (guarda indietro) */ readonly indietro?: number; /** il fondo del pannello (cartiglio) */ readonly pannello?: string;
}
export interface Tele { readonly fondo: Penna; readonly brilli: readonly (Penna | null)[]; readonly vivo: Penna; readonly opz: Penna | null }
/** Chi ti serve fuori vista: un segno sul bordo, nella sua direzione (bozzetto `ronda9` :2288); qui il posto vero del pianeta disegnato. */
export interface FuoriVista { readonly x: number; readonly y: number; readonly a: number; readonly id: string }
export interface GruppoRonda { readonly lato: number; readonly ids: string[]; x: number; y: number; sx: number; sy: number; a: number }
export interface EsitoRich {
  bersagli: Bersaglio[]; nomi: number; bagliori: BaglioreSole[] | null; fuori: FuoriVista[]; ronda: GruppoRonda[]; zoneOpz: Riquadro[];
  /** L7: il riquadro del nome del pianeta col fuoco, null se non c'è */ nomeFuoco: Riquadro | null;
}

export function rondaFuori(A: Area, pianeti: readonly { readonly id: string; readonly x: number; readonly y: number }[]): FuoriVista[] {
  const out: FuoriVista[] = []; const m = 14; const cx = (A.x0 + A.x1) / 2, cy = (A.y0 + A.y1) / 2;
  for (const { id, x, y } of pianeti) {
    if (x > A.x0 + m && x < A.x1 - m && y > A.y0 + m && y < A.y1 - m) continue;
    const dx = x - cx, dy = y - cy; const k = Math.min(((A.x1 - A.x0) / 2 - 7) / Math.max(1e-6, Math.abs(dx)), ((A.y1 - A.y0) / 2 - 7) / Math.max(1e-6, Math.abs(dy)));
    out.push({ x: cx + dx * k, y: cy + dy * k, a: Math.atan2(dy, dx), id });
  }
  return out;
}
/** I segni della ronda per lato (8 direzioni) e per gruppo entro 72 px, col numero (bozzetto `gruppiRonda10` :1879). */
export function gruppiRonda(fuori: readonly FuoriVista[]): GruppoRonda[] {
  const lato = (f: FuoriVista): number => Math.round(((f.a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  const ord = [...fuori].sort((p, q) => lato(p) - lato(q) || p.x + p.y - (q.x + q.y)); const gr: GruppoRonda[] = [];
  for (const f of ord) {
    const g = gr.find((x) => x.lato === lato(f) && Math.hypot(x.x - f.x, x.y - f.y) < 72);
    if (g) { g.ids.push(f.id); g.sx += Math.cos(f.a); g.sy += Math.sin(f.a); g.x = (g.x * (g.ids.length - 1) + f.x) / g.ids.length; g.y = (g.y * (g.ids.length - 1) + f.y) / g.ids.length; }
    else gr.push({ lato: lato(f), ids: [f.id], x: f.x, y: f.y, sx: Math.cos(f.a), sy: Math.sin(f.a), a: 0 });
  }
  for (const g of gr) g.a = Math.atan2(g.sy, g.sx); return gr;
}
/** La tacca d'oro sul bordo, nella direzione di chi ti aspetta (bozzetto `tacche9` :2431); la schermata ne fa pulsanti veri. */
export function tacche(g: Penna, pal: Tavolozza, dpr: number, fuori: readonly { readonly x: number; readonly y: number; readonly a: number }[]): void {
  g.save();
  for (const f of fuori) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.translate(f.x, f.y); g.rotate(f.a); g.beginPath(); g.moveTo(10, 0); g.lineTo(-5, -9.5); g.lineTo(-1.5, 0); g.lineTo(-5, 9.5); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = pal.cielo; g.stroke(); g.fillStyle = pal.serve; g.fill(); g.lineWidth = 1.2; g.strokeStyle = pal.serveP; g.stroke();
  }
  g.restore();
}
/** La pillola «n ti servono fuori vista» in alto al centro dell'area libera (bozzetto `pillola9` :2435). Torna la zona che occupa. */
export function pillola(g: Penna, pal: Tavolozza, A: Area, testo: string): Riquadro {
  g.save(); g.font = `600 12.5px ${CAR}`; const w = g.measureText(testo).width + 24; const x = (A.x0 + A.x1) / 2 - w / 2; const y = A.y0 + 8 + 2;
  g.fillStyle = pal.cielo; g.globalAlpha = 0.92; g.beginPath(); g.roundRect(x, y, w, 26, 13); g.fill(); g.globalAlpha = 1; g.strokeStyle = pal.serve; g.lineWidth = 1.3; g.stroke();
  g.fillStyle = pal.serveP; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(testo, x + w / 2, y + 13.5); g.restore(); return [x - 4, y - 4, w + 8, 34];
}

/** L'errore come un anello spezzato a denti, fermo, nel rosso che è solo dell'errore (bozzetto `denti` :614). */
function denti(g: Penna, x: number, y: number, r0: number, r1: number, n: number, col: string, w: number): void {
  g.save(); g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'miter'; g.beginPath();
  for (let k = 0; k <= n * 2; k += 1) { const a = (k / (n * 2)) * TONDO - Math.PI / 2; const rr = k % 2 ? r1 : r0; if (k) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.stroke(); g.restore();
}
interface Pianeta { readonly P: CorpoDisposto; readonly st: StatoGalaxy; readonly dati: DatiPianeta; readonly dietro: boolean; readonly alfa: number }
interface SoleVivo { readonly S: SistemaRich; readonly rs: number; readonly nLav: number; readonly haServe: boolean; readonly haErrore: boolean; readonly pianeti: readonly Pianeta[] }

/** Il disegno della Rich: tiene il cielo fisso, gli sprite, le fasi dei corpi e le righe dei nomi fra un fotogramma e l'altro. */
export class DisegnoRich {
  readonly cielo: DisegnoRichCielo; readonly sp: SpritePianeti; readonly fasi = new FasiCorpi(); readonly righe: SpriteRighe;
  constructor(crea: CreaTela) { this.cielo = new DisegnoRichCielo(crea); this.sp = new SpritePianeti(crea); this.righe = new SpriteRighe(crea); }

  /** Un fotogramma. `forza` rifà il cielo fisso (tema, finestra, ritorno sulla schermata). */
  disegna(t: Tele, s: ScenaRich, pal: Tavolozza, m: Momento, sc: ScelteRich = {}, o: OpzioniRich = QUATTRO, forza = false): EsitoRich {
    const { W, H, dpr } = s; const z = s.camera.z; const liv: Livello = livelloDi(z); const passa = sc.passa ?? (() => true);
    const p = pal.scuro ? TAVOLOZZE_RICH.scuro : TAVOLOZZE_RICH.chiaro; const S = this.sp.tema(pal, p.alone, p.polvere);
    /* prima i dati di ogni sole in vista, poi il cielo fisso se la sua firma è cambiata, poi la tela viva */
    const vivi: SoleVivo[] = []; const soli: SoleCielo[] = [];
    for (const Q of s.sistemi) {
      const e = (Q.ingombroMondo || Q.raggioMondo) * z;
      if (Q.sx < -e - 80 || Q.sy < -e - 80 || Q.sx > W + e + 80 || Q.sy > H + e + 80) continue;
      let haServe = false, haErrore = false, nLav = 0, finite = 0;
      for (const v of Q.visti) { if (v === 'serve') haServe = true; if (v === 'errore') haErrore = true; if (STATI[v].fam === 'lavoro') nLav += 1; if (v === 'finita') finite += 1; }
      const pianeti = ordina(Q.disposto.corpi).map((P): Pianeta => ({ P, st: P.corpo.stato, dati: s.testi.dati(P.corpo), dietro: Math.sin(P.a) < 0, alfa: passa(P.corpo.stato) ? 1 : 0.16 }));
      vivi.push({ S: Q, rs: Q.disposto.rs, nLav, haServe, haErrore, pianeti });
      soli.push({ i: Q.ordine, x: Q.sx, y: Q.sy, rs: Q.disposto.rs, nLav, nVis: Q.visti.length, finite, tok: Q.tok, libere: !!Q.libere, cintura: Q.disposto.cintura.length,
        ext: Q.disposto.ext, raggioMondo: Q.raggioMondo, raggi: pianeti.filter((x) => x.P.R && x.alfa === 1).map((x) => x.P.R) });
    }
    const scenaCielo = { W, H, dpr, camera: s.camera, soli, tutte: s.sistemi.map((Q): [number, number, number] => [Q.sx, Q.sy, Q.ordine]),
      estesi: new Map(s.sistemi.map((Q) => [Q.ordine, Q.disposto.ext])), acc: sc.acc ?? null };
    const rifatto = this.cielo.disegna(t.fondo, t.brilli, scenaCielo, pal, { grana: o.grana }, forza);
    /* le opzioni: la ronda guarda tutti i «ti serve», anche dei sistemi fuori vista */
    const fuori = o.ronda && sc.area ? rondaFuori(sc.area, s.sistemi.flatMap((Q) => Q.disposto.corpi.filter((P) => P.corpo.stato === 'serve').map((P) => ({ id: P.corpo.id, x: P.px, y: P.py })))) : [];
    const zoneOpz: Riquadro[] = [];
    if (t.opz) { t.opz.setTransform(dpr, 0, 0, dpr, 0, 0); t.opz.clearRect(0, 0, W, H); if (fuori.length && sc.area && s.testi.fuoriVista) zoneOpz.push(pillola(t.opz, pal, sc.area, s.testi.fuoriVista(fuori.length))); }
    const g = t.vivo; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const bers: Bersaglio[] = []; const nomi: NomeRich[] = []; const occupati: Occupato[] = []; const dopo: (() => void)[] = [];
    const cintCorpi: [number, number, number][] = [];
    for (const V of vivi) for (const X of V.pianeti) cintCorpi.push([X.P.px, X.P.py, esteso(X.st, X.P.r) + this.atm(X) + 3.2 + 1.6 + 1.6]);
    for (const V of vivi) this.sotto(g, pal, p, S, s, m, V, liv);
    const comete = s.comete.map((cm) => ({ cm, al: passa('arrivo') ? 1 : 0.2 }));
    for (const { cm, al } of comete) this.coda(g, p, S, cm, al);
    for (const V of vivi) dopo.push(() => this.corpi(g, pal, p, S, s, m, sc, V, liv, bers, nomi, occupati, cintCorpi));
    for (const { cm, al } of comete) {
      g.save(); g.globalAlpha = al; filo(g, pal, cm.x, cm.y, 5.5); g.restore(); segno(g, pal, 'arrivo', cm.x, cm.y, 4.2, { verso: cm.a0 + Math.PI, alfa: al });
      bers.push({ k: 'cometa', id: cm.id, x: cm.x, y: cm.y, r: 12, occupa: Math.max(5, 12 - 5) + 3.5 });
      if (liv !== 'galassia') nomi.push({ x: cm.x, y: cm.y, r: 6, righe: [{ t: cm.nome, px: 12.5, peso: 500 }, { t: cm.frase, px: 12, col: pal.arrivoP }] });
    }
    for (const f of dopo) f(); /* i corpi dopo le comete: il filo della cometa copriva «nuova» */
    const ordinati = nomi.map((e, i) => ({ e, i })).sort((a, b) => pesoNome(b.e) - pesoNome(a.e) || a.i - b.i).map((x) => x.e);
    for (const o of occupati) o.corpo = true; /* L7 (4): lune, anelli e distintivi sono parti dei corpi; il nome col fuoco può coprirli */
    for (const z0 of sc.zone ?? []) occupati.push([...z0]);
    for (const z0 of zoneOpz) occupati.push(Object.assign([...z0] as Riquadro, { opz: true }));
    for (const b of bers) occupati.push(Object.assign([b.x - b.occupa, b.y - b.occupa, b.occupa * 2, b.occupa * 2] as Riquadro, { corpo: true }));
    const pagina = { W, H, dpr, lontano: liv !== 'galassia', pannello: sc.pannello ?? pal.cielo, corpi: bers.map((b) => ({ k: b.k, x: b.x, y: b.y, ...(b.ext === undefined ? {} : { ext: b.ext }) })) };
    let posati = 0; let nomeFuoco: Riquadro | null = null;
    for (const e of ordinati) if (nomeSopraOpzioni(g, pal, this.righe, pagina, occupati, e)) { posati += 1; if (sc.fuoco && e.chiave === sc.fuoco) nomeFuoco = occupati[occupati.length - 1] ?? null; }
    return { bersagli: bers, nomi: posati, bagliori: rifatto ? bagliori(soli, pal.scuro) : null, fuori, ronda: gruppiRonda(fuori), zoneOpz, nomeFuoco };
  }

  private atm(X: Pianeta): number { return conAtmosfera(X.st) ? spessoreAtm(X.dati.contesto, X.P.r) : 0; }

  /** La passata di sotto di un sistema: brillamenti, faro del sole, scie, effetti, fari dei pianeti, metà dietro degli anelli. */
  private sotto(g: Penna, pal: Tavolozza, p: TavolozzaRich, S: SpritePianetiTema, s: ScenaRich, m: Momento, V: SoleVivo, liv: Livello): void {
    const { sx, sy } = V.S; const z = s.camera.z; const tf = m.tDissolvenze;
    const respiro = (periodo: number): number => (m.fermo ? 0.75 : 0.55 + 0.45 * (0.5 + 0.5 * Math.sin((tf / periodo) * TONDO)));
    this.brillamenti(g, p, V, m);
    if (V.haServe && liv === 'galassia') faro(g, pal, sx, sy, V.rs + 6, m);
    for (const X of V.pianeti) {
      const { P, st, alfa } = X; const { px, py, r, a } = P; const fam = STATI[st].fam; const ext = esteso(st, r) + this.atm(X);
      if (fam === 'lavoro' && st !== 'muta' && alfa === 1) { /* la scia di chi lavora: tre tratti che sfumano */
        const w = Math.min(0.9, 40 / P.R); g.save(); g.strokeStyle = pal.lavoro; g.lineCap = 'round';
        for (const [d0, d1, al] of [[0.62, 0.42, 0.18], [0.42, 0.22, 0.36], [0.22, 0.02, 0.6]] as const) {
          g.globalAlpha = al * (m.calma ? respiro(3.2) : 1); g.lineWidth = Math.max(1.5, r * (0.3 + al * 0.6)); g.beginPath(); g.ellipse(sx, sy, P.R, P.R * ORBITE.fy, 0, a - d0 * w, a - d1 * w); g.stroke();
        }
        g.restore();
        if (m.calma) { g.save(); g.globalAlpha = respiro(3.2); g.strokeStyle = pal.lavoro; g.lineWidth = 1.4; g.beginPath(); g.arc(px, py, ext + 5, 0, TONDO); g.stroke(); g.restore(); }
      }
      if (alfa === 1) this.effetto(g, pal, S, st, px, py, r, ext, sx, sy, P.R / z, a, z);
      if (st === 'serve' && alfa === 1) faro(g, pal, px, py, esteso('serve', r) + 1, m);
      anelliDietro(g, pal, st, X.dati, px, py, r, alfa, liv);
    }
  }
  /** L'effetto di ogni stato attorno al corpo (bozzetto `effettoStato` :615). */
  private effetto(g: Penna, pal: Tavolozza, S: SpritePianetiTema, st: StatoGalaxy, x: number, y: number, r: number, ext: number, sx: number, sy: number, rr: number, a: number, z: number): void {
    const fam = STATI[st].fam;
    if (st === 'errore') alone(g, pal, S, 'errore', x, y, ext * 1.8 + 5, 0.5);
    else if (st === 'pausa') { g.save(); g.strokeStyle = pal.pausa; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, ext + 5, Math.PI * 0.78, Math.PI * 1.22); g.stroke();
      g.beginPath(); g.arc(x, y, ext + 5, -Math.PI * 0.22, Math.PI * 0.22); g.stroke(); g.restore(); }
    else if (st === 'fermata') { g.save(); g.strokeStyle = pal.fermata; g.globalAlpha = 0.85; g.lineWidth = 1.2; const l = (ext + 5) * 2; g.beginPath(); g.roundRect(x - l / 2, y - l / 2, l, l, 3); g.stroke(); g.restore(); }
    else if (st === 'interrotta') { /* la scia tagliata: il lavoro si è rotto a metà strada */
      const fy = ORBITE.fy; const w = Math.min(0.9, 40 / (rr * z)); g.save(); g.strokeStyle = pal.interrotta; g.lineCap = 'butt'; g.lineWidth = Math.max(1.6, r * 0.5);
      g.globalAlpha = 0.75; g.beginPath(); g.ellipse(sx, sy, rr * z, rr * z * fy, 0, a - 0.62 * w, a - 0.3 * w); g.stroke();
      const b = a - 0.3 * w; const tx0 = sx + Math.cos(b) * rr * z, ty0 = sy + Math.sin(b) * rr * z * fy; g.globalAlpha = 1; g.lineWidth = 1.6; g.beginPath(); g.moveTo(tx0 - 5, ty0 - 5);
      g.lineTo(tx0 + 5, ty0 + 5); g.stroke(); g.restore();
    }
    else if (st === 'nuova') alone(g, pal, S, 'nuova', x, y, ext * 3, 0.4);
    else if (fam === 'lavoro') alone(g, pal, S, 'lavoro', x, y, ext * 3.6 + 6, 0.7);
  }
  /** I brillamenti: un arco di plasma per ogni sessione al lavoro, al massimo 5; col movimento ridotto fermi (bozzetto `brillamenti` :1542). */
  private brillamenti(g: Penna, p: TavolozzaRich, V: SoleVivo, m: Momento): void {
    const n = Math.min(5, V.nLav); if (!n) return; const fermi = m.calma || m.fermo; const col = p.scuro ? '#eef3ff' : p.sole; const { sx, sy, ordine } = V.S; const rs = V.rs;
    g.save(); g.lineCap = 'round';
    for (let k = 0; k < n; k += 1) {
      const a = ordine * 1.7 + k * (TONDO / n) + (fermi ? 0 : m.tMoto * 0.04); const puls = fermi ? 0.5 : 0.5 + 0.5 * Math.sin(m.tDissolvenze * 0.9 + k * 1.9);
      const h = rs * (0.2 + 0.14 * puls); const d = 0.3 + 0.05 * (k % 2); const R0 = rs * 0.98;
      const x0 = sx + Math.cos(a - d) * R0, y0 = sy + Math.sin(a - d) * R0, x1 = sx + Math.cos(a + d) * R0, y1 = sy + Math.sin(a + d) * R0;
      const cx = sx + Math.cos(a) * (rs + h * 1.7), cy = sy + Math.sin(a) * (rs + h * 1.7);
      g.strokeStyle = rgba(col, p.scuro ? 0.22 : 0.2); g.lineWidth = Math.max(2.6, rs * 0.17); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
      g.strokeStyle = rgba(col, p.scuro ? 0.85 : 0.7); g.lineWidth = Math.max(1, rs * 0.06); g.stroke();
    }
    g.restore();
  }
  /** La coda di una cometa (un'automazione in arrivo): un ventaglio sfumato (polvere) e un filo dritto (ioni), poi la testa. */
  private coda(g: Penna, p: TavolozzaRich, S: SpritePianetiTema, cm: CometaRich, al: number): void {
    const { x: cx, y: cy } = cm; const lx = Math.cos(cm.a0), ly = Math.sin(cm.a0) * 0.62; const ll = Math.hypot(lx, ly); const ux = lx / ll, uy = ly / ll; const L = 64, w = 7;
    const col = p.scuro ? '#ffffff' : p.polvere; g.save();
    const gp = g.createLinearGradient(cx, cy, cx + ux * L, cy + uy * L); gp.addColorStop(0, rgba(col, 0.4 * al)); gp.addColorStop(1, rgba(col, 0));
    g.fillStyle = gp; g.beginPath(); g.moveTo(cx - uy * 2, cy + ux * 2);
    g.quadraticCurveTo(cx + ux * L * 0.5 - uy * w, cy + uy * L * 0.5 + ux * w, cx + ux * L - uy * w * 1.6, cy + uy * L + ux * w * 1.6); g.lineTo(cx + ux * L * 0.9 + uy * w * 0.4, cy + uy * L * 0.9 - ux * w * 0.4);
    g.lineTo(cx + uy * 2, cy - ux * 2); g.closePath(); g.fill();
    const ion = p.scuro ? '#cfe0ff' : p.polvere; const gi = g.createLinearGradient(cx, cy, cx + ux * L * 1.3, cy + uy * L * 1.3); gi.addColorStop(0, rgba(ion, 0.55 * al)); gi.addColorStop(1, rgba(ion, 0));
    g.strokeStyle = gi; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + ux * L * 1.3, cy + uy * L * 1.3); g.stroke();
    g.globalAlpha = al * 0.8; g.drawImage(S.testa, cx - 10, cy - 10, 20, 20); g.restore();
  }
  /** I lampi, a tempo: chi nasce (onde e raggi), chi finisce (un anello che si chiude), l'errore (un'onda a denti), gli altri un'onda (bozzetto `lampoRich` :639). */
  private lampo(g: Penna, pal: Tavolozza, p: TavolozzaRich, st: StatoGalaxy, quando: number, nasce: boolean, x: number, y: number, r: number, ora: number, calma: boolean): void {
    const eta = ora - quando; const D = 1400; if (eta >= D) return; const k = eta / D; const via = 1 - k; g.save(); g.lineCap = 'round';
    if (st === 'errore') { if (calma) denti(g, x, y, r + 8, r + 13, 9, rgba(pal.errore, via), 2); else denti(g, x, y, r + 6 + k * 18, r + 11 + k * 22, 9, rgba(pal.errore, via), 2); }
    else if (st === 'finita') {
      const rr = calma ? r + 8 : r + 4 + 30 * via; g.strokeStyle = pal.finita; g.globalAlpha = via; g.lineWidth = 2; g.beginPath(); g.arc(x, y, rr, 0, TONDO); g.stroke();
      if (!calma) { g.strokeStyle = p.alone; g.lineWidth = 1.2; for (let q = 0; q < 6; q += 1) { const a = (q * TONDO) / 6 + 0.3; g.beginPath(); g.moveTo(x + Math.cos(a) * (rr + 3), y + Math.sin(a) * (rr + 3));
        g.lineTo(x + Math.cos(a) * (rr + 7), y + Math.sin(a) * (rr + 7)); g.stroke(); } }
    } else if (nasce && st !== 'serve') {
      g.strokeStyle = p.alone; const rr = calma ? r + 10 : r + 4 + k * 36; g.globalAlpha = via * 0.95; g.lineWidth = 2.2; g.beginPath(); g.arc(x, y, rr, 0, TONDO); g.stroke();
      g.globalAlpha = via * 0.6; g.lineWidth = 1; g.beginPath(); g.arc(x, y, rr * 0.62, 0, TONDO); g.stroke();
      if (!calma) { g.globalAlpha = via; g.lineWidth = 1.4; for (let q = 0; q < 8; q += 1) { const a = (q * TONDO) / 8; g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 6 + k * 10), y + Math.sin(a) * (r + 6 + k * 10));
        g.lineTo(x + Math.cos(a) * (r + 10 + k * 28), y + Math.sin(a) * (r + 10 + k * 28)); g.stroke(); } }
    } else { g.strokeStyle = pal[STATI[st]?.fam ?? 'finita']; g.lineWidth = 2; g.globalAlpha = via * 0.9; g.beginPath(); g.arc(x, y, calma ? r + 9 : r + 3 + k * 28, 0, TONDO); g.stroke(); }
    g.restore();
  }

  /** La passata dei corpi di un sistema: errore sul sole, anello del sole scelto, pianeti dietro, nome del sole, pianeti davanti e «ti serve», cintura. */
  private corpi(g: Penna, pal: Tavolozza, p: TavolozzaRich, S: SpritePianetiTema, s: ScenaRich, m: Momento, sc: ScelteRich, V: SoleVivo, liv: Livello, bers: Bersaglio[], nomi: NomeRich[],
    occupati: Occupato[], cintCorpi: readonly [number, number, number][]): void {
    const Q = V.S; const { sx, sy } = Q; const rs = V.rs; const z = s.camera.z;
    if (V.haErrore && liv === 'galassia') { const ex = sx + rs * 0.71, ey = sy - rs * 0.71; filo(g, pal, ex, ey, 7.5); segno(g, pal, 'errore', ex, ey, 5.2); }
    if (sc.stella === Q.chiave) {
      g.save(); g.strokeStyle = pal.anello; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, rs + 7, 0, TONDO); g.stroke(); g.setLineDash([3, 5]); g.lineDashOffset = m.calma || m.fermo ? 0 : m.tDissolvenze * 10;
      g.globalAlpha = 0.6; g.beginPath(); g.arc(sx, sy, rs + 12, 0, TONDO); g.stroke(); g.restore();
    }
    for (const X of V.pianeti) if (X.dietro && X.st !== 'serve') this.pianeta(g, pal, p, S, s, m, sc, V, X, liv, bers, nomi, occupati);
    const rStella = Math.max(14, rs + 4); bers.push({ k: 'stella', id: Q.chiave, x: sx, y: sy, r: rStella, occupa: rStella });
    const righe: Riga[] = [{ t: Q.nome, px: liv === 'galassia' ? 15 : 17 },
      { t: Q.riassunto, px: 12, col: V.haServe ? pal.serveP : V.haErrore ? pal.erroreP : pal.tenue, peso: V.haServe || V.haErrore ? 600 : 500 }];
    if (this.opz.capitali) righe[0] = rigaCapitali(righe[0]!, s.locale, pal);
    if (this.opz.tokmag && liv !== 'galassia' && Q.rigaToken !== undefined) righe.push(rigaToken(Q.rigaToken, pal));
    nomi.push({ forte: true, x: sx, y: sy, r: rs + 2, righe });
    for (const X of V.pianeti) if (!X.dietro || X.st === 'serve') this.pianeta(g, pal, p, S, s, m, sc, V, X, liv, bers, nomi, occupati);
    if (Q.disposto.cintura.length) {
      const a = -0.35; const e12 = Q.disposto.ext; const Rc = e12 || (Q.raggioMondo - 4) * z; const bx = sx + Math.cos(a) * Rc, by = sy + Math.sin(a) * Rc * (e12 ? ORBITE.fy : 0.62);
      const vicini = cintCorpi.filter(([px, py, rr]) => Math.abs(px - bx) < rr + 12 && Math.abs(py - by) < rr + 4); g.fillStyle = pal.finita;
      for (let k = -2; k <= 2; k += 1) { const x = bx + k * 4; if (vicini.some(([px, py, rr]) => Math.hypot(px - x, py - by) < rr)) continue; g.beginPath(); g.arc(x, by, 1.6, 0, TONDO); g.fill(); }
      bers.push({ k: 'cintura', id: Q.chiave, x: bx, y: by, r: 14, occupa: Math.max(5, 14 - 5) + 3.5 });
      if (liv !== 'galassia') nomi.push({ x: bx, y: by, r: 10, righe: [{ t: s.testi.finite(Q.disposto.cintura.length), px: 12, peso: 500, col: pal.finitaP }] });
    }
  }
  private opz: OpzioniRich = QUATTRO;
  /** Le opzioni del prossimo fotogramma (le stesse di `disegna`): la schermata le cambia senza ricaricare. */
  usaOpzioni(o: OpzioniRich): void { this.opz = o; }

  private pianeta(g: Penna, pal: Tavolozza, p: TavolozzaRich, S: SpritePianetiTema, s: ScenaRich, m: Momento, sc: ScelteRich, V: SoleVivo, X: Pianeta, liv: Livello, bers: Bersaglio[],
    nomi: NomeRich[], occupati: Occupato[]): void {
    const { P, st, alfa, dati } = X; const { px, py, r } = P; const c = P.corpo; const fam = STATI[st].fam; const ext = esteso(st, r) + this.atm(X);
    const versoSole = Math.atan2(V.S.sy - py, V.S.sx - px);
    const sopra = sc.sopra === c.id, fuoco = sc.fuoco === c.id, scelto = sc.scelto === c.id; const vicinoP = sopra || fuoco || scelto;
    const nomeVip = sopra || (fuoco && !sc.fuocoSenzaNome) || scelto; /* L7 (3): Esc chiude il nome del fuoco, non l'anello */
    if (st !== 'arrivo') {
      pianeta(g, pal, S, this.fasi, { dati, st, x: px, y: py, r, versoSole, sole: [V.S.sx, V.S.sy], vicino: alfa === 1 && (liv === 'sessione' || vicinoP), liv, nomi: alfa === 1 && (liv === 'sessione' || vicinoP),
        calma: m.calma, ora: m.ora, tMoto: m.tMoto, alfa, etichette: nomi as unknown as { x: number; y: number; r: number; righe: Riga[] }[], occupati, ...(s.testi.altriAgenti ? { altriAgenti: s.testi.altriAgenti } : {}) });
    }
    if (alfa === 1) this.lampo(g, pal, p, st, s.testi.lampo?.(c) ?? 0, s.testi.nasce?.(c) ?? false, px, py, ext, m.ora, m.calma);
    if (vicinoP) { g.save(); g.strokeStyle = pal.anello; g.lineWidth = 2; if (fuoco && !sopra) g.setLineDash([3, 3]); g.beginPath(); g.arc(px, py, ext + (st === 'serve' ? 8 : 7), 0, TONDO); g.stroke(); g.restore(); }
    bers.push({ k: 'pianeta', id: c.id, x: px, y: py, r: Math.max(12, ext + 6), occupa: Math.max(5, ext) + 3.5, stato: st, rc: r, ext });
    const conNomi = (st !== 'finita' && st !== 'nuova') || liv !== 'galassia';
    if (alfa === 1 && (st === 'serve' || (conNomi && !(s.enorme && liv === 'galassia')) || nomeVip)) {
      const righe: Riga[] = [{ t: s.testi.nome(c), px: liv === 'sessione' ? 15 : 13.5 }, { t: s.testi.frase(c), px: 12, col: pal[`${fam}P`] }];
      if (this.opz.tokmag && liv !== 'galassia' && s.testi.token) righe.push(rigaToken(s.testi.token(c), pal));
      const vicino12 = liv !== 'galassia' || nomeVip; /* da lontano solo il titolo, intero al passaggio del mouse o al fuoco */
      if (st === 'serve' && !vicino12) righe.splice(1); else if (st === 'serve') righe[0] = { ...righe[0]!, peso: 500 };
      const conMotivo = st === 'serve' && !!dati.motivo && (sc.indietro ?? 0) === 0 && !(s.enorme && liv === 'galassia') && vicino12 && !!s.testi.motivoIntero;
      if (conMotivo) for (const rg of dividiRighe(g, s.testi.motivoIntero!(c), `500 11px ${MONO}`, 300)) righe.push({ t: rg, px: 11, mono: true, peso: 500, col: pal.testo });
      nomi.push({ forte: st === 'serve' || scelto, vip: nomeVip, serve: st === 'serve', x: px, y: py, r: ext + 5, righe, cartiglio: conMotivo, ses: true, chiave: c.id });
    }
  }
}
