/*
 * Galaxy V2, dalla lettura alla scena di un fotogramma (lotto 6): il modello (modello.ts), i posti dei sistemi (disponiSistemi, fermi fra una
 * lettura e l'altra), la camera e i corpi sullo schermo (disponiSistema), nelle due forme che i disegni chiedono (ScenaRich e Scena della
 * Minimal). Il bozzetto lo fa in `disponi` :2808, `disegnaTutto` :2907 e nel suo blocco B6; la prova di pixel del lotto 5
 * (`confronta-rich.mjs`) costruisce la stessa scena dal modello del bozzetto. Niente DOM qui: solo numeri e testi già tradotti.
 * Filtri e «guarda indietro di giorni» (la 5 delle 8 del Cielo, `cielo-dati.js:82` `esistevaAllora`) tolgono corpi PRIMA della disposizione dei
 * corpi, mai dei posti: un sistema non si sposta perché lo guardi com'era ieri.
 */
import { costruisciModello, type CorpoGalaxy, type Ingressi, type ModelloGalaxy, type SistemaGalaxy } from './modello.ts';
import { nelFiltro, type Filtro, type StatoGalaxy } from './stati.ts';
import {
  ZOOM, aSchermo, centra, disponiSistema, disponiSistemi, distanzeVicini, inquadraTutto, origineSoli, raggioBase, tieniToken,
  type Area, type Camera, type CorpoIn, type Disposizione, type SistemaIn, type Tenuto,
} from './disposizione.ts';
import { magnitudineCorta, tokenCorti } from './etichette-rich.ts';
import type { ScenaRich, SistemaRich, TestiRich, CometaRich } from './disegno-rich.ts';
import type { Scena, SistemaScena, Bersaglio } from './disegno-minimal.ts';
import { fraseStato, nomeStato, tg, motivoIntero, type Traduci } from './testi.ts';

export const GIORNO_MS = 86_400_000;
export interface Lettura { readonly sessioni: readonly unknown[] | null; readonly automazioni?: readonly unknown[] | null; readonly cartelle?: Readonly<Record<string, string | null>> }
export interface Vista { readonly W: number; readonly H: number; readonly dpr: number; readonly area: Area }

/** Il corpo come lo vuole la disposizione: niente contesto inventato (null = non misurato). */
export const corpoIn = (c: CorpoGalaxy): CorpoIn => ({ id: c.id, stato: c.stato, token: c.token, da: c.da, haMotivo: c.motivo !== null, contesto: null });
/** Nata almeno `giorni` giorni fa: c'era allora (la regola del Cielo di oggi). Senza l'ora di nascita non si indovina: resta fuori. */
export const esistevaAllora = (c: CorpoGalaxy, giorni: number, ora: number): boolean => giorni <= 0 || (c.nata !== null && (ora - c.nata) / GIORNO_MS >= giorni);

export function riassuntoSistema(t: Traduci, s: SistemaGalaxy, corpi: readonly CorpoGalaxy[]): string {
  const T = tg(t); const conti: Partial<Record<StatoGalaxy, number>> = {}; for (const c of corpi) conti[c.stato] = (conti[c.stato] ?? 0) + 1;
  const parti: string[] = []; const serve = conti.serve ?? 0; const lav = (conti.lavoro ?? 0) + (conti.agenti ?? 0) + (conti.muta ?? 0); const err = conti.errore ?? 0;
  if (serve) parti.push(serve === 1 ? T('serveOne') : T('serveMany', { n: serve }));
  if (lav) parti.push(T('workingN', { n: lav }));
  if (err) parti.push(err === 1 ? T('errorOne') : T('errorMany', { n: err }));
  void s; return parti.length ? parti.join(', ') : corpi.length === 1 ? T('sessionsOne') : T('sessionsMany', { n: corpi.length });
}

/** La mappa tiene ciò che deve restare fermo fra una lettura e l'altra: l'ordine dei sistemi, i loro posti, l'origine dei soli, i token a passi. */
export class Mappa {
  modello: ModelloGalaxy | null = null;
  private dispo: Disposizione | null = null; private ordine: ReadonlyMap<string, number> | undefined; private origine: number | null = null;
  private readonly tenuti = new Map<string, Tenuto>();
  camera: Camera = { x: 0, y: 0, z: 0.5 };
  /** «Guarda indietro»: lo stato di allora di chi è cambiato nell'ultima ora (null = adesso) */ allora: ReadonlyMap<string, StatoGalaxy> | null = null;
  statoDi(c: CorpoGalaxy): StatoGalaxy { return this.allora?.get(c.id) ?? c.stato; }
  private cin(c: CorpoGalaxy): CorpoIn { const st = this.statoDi(c); return st === c.stato ? corpoIn(c) : { ...corpoIn(c), stato: st, haMotivo: st === 'serve' && c.motivo !== null }; }
  private camIniziale = false;

  /** Una lettura nuova dell'elenco: modello, posti (fermi per chi c'era), origine dei soli (scende soltanto). */
  leggi(l: Lettura, ingressi: Ingressi, ora: number, area: Area, W: number, H: number): ModelloGalaxy {
    const m = this.soloModello(l, ingressi, ora);
    const ins = this.sistemiIn(null);
    this.origine = origineSoli(ins, this.origine);
    this.dispo = disponiSistemi(ins, { area, origine: this.origine, prima: this.dispo, nomeDi: (s) => s.chiave });
    if (!this.camIniziale && m.sistemi.length) { this.camera = inquadraTutto(this.dispo.posti, area, W, H); this.camIniziale = true; }
    return m;
  }
  /** Revisione L10 (R7): a vista chiusa basta il modello (la bolla «ti serve» della barra); posti e camera si rifanno all'apertura. */
  soloModello(l: Lettura, ingressi: Ingressi, ora: number): ModelloGalaxy {
    const m = costruisciModello(l.sessioni, ingressi, { adesso: ora, automazioni: l.automazioni ?? null, cartelle: l.cartelle ?? {}, ...(this.ordine ? { ordinePrecedente: this.ordine } : {}) });
    this.modello = m; this.ordine = m.ordine; return m;
  }
  get posti(): ReadonlyMap<string, { x: number; y: number; r12: number }> { return this.dispo?.posti ?? new Map(); }
  get haDati(): boolean { return (this.modello?.sistemi.length ?? 0) > 0; }

  sistemiIn(passa: ((c: CorpoGalaxy) => boolean) | null): SistemaIn[] {
    return (this.modello?.sistemi ?? []).map((s) => ({ chiave: s.chiave, ordine: s.ordine, corpi: s.corpi.filter((c) => !passa || passa(c)).map(corpoIn) }));
  }
  corpo(id: string): CorpoGalaxy | null { for (const s of this.modello?.sistemi ?? []) for (const c of s.corpi) if (c.id === id) return c; return null; }
  sistema(chiave: string): SistemaGalaxy | null { return this.modello?.sistemi.find((s) => s.chiave === chiave) ?? null; }
  sistemaDi(id: string): SistemaGalaxy | null { return this.modello?.sistemi.find((s) => s.corpi.some((c) => c.id === id)) ?? null; }

  /** «Tutta la galassia»: la camera che inquadra tutti i sistemi nell'area libera. */
  tutto(area: Area, W: number, H: number): Camera { return inquadraTutto(this.posti, area, W, H); }
  /** La camera sul sole di un sistema (bozzetto `scegli` :3228: almeno il livello di progetto). */
  suSistema(chiave: string, area: Area, W: number, H: number): Camera | null {
    const p = this.posti.get(chiave); if (!p) return null;
    const z = Math.max(ZOOM.progetto + 0.45, Math.min(2.2, this.camera.z < ZOOM.progetto ? 1.5 : this.camera.z));
    return centra(p.x, p.y, z, area, W, H);
  }
  /** La camera su un pianeta come il bozzetto (`scegli` :3229): almeno il livello di sessione, al 60% fra il sole e il corpo. Il posto del
   *  corpo si calcola ALLO ZOOM DI ARRIVO: da vicino i corpi crescono e le orbite si allargano (disponiSistema), quindi il punto letto dal
   *  fotogramma della vista d'insieme mandava il pianeta fuori vista (revisione interfaccia, giro 3, G-e). Senza posto in orbita: il sistema. */
  suCorpo(id: string, area: Area, W: number, H: number, tMoto: number, rich: boolean, passa: ((c: CorpoGalaxy) => boolean) | null): Camera | null {
    const s = this.sistemaDi(id); const p = s ? this.posti.get(s.chiave) : null; if (!s || !p || !this.dispo || this.origine === null) return null;
    const z = Math.max(this.camera.z, ZOOM.sessione + 0.2);
    const ins: SistemaIn = { chiave: s.chiave, ordine: s.ordine, corpi: s.corpi.filter((c) => !passa || passa(c)).map((c) => this.cin(c)) };
    const tok = this.tenuti.get(s.chiave)?.tok;
    const d = disponiSistema(ins, { sx: 0, sy: 0, z, tMoto, origine: this.origine, dVicino: distanzeVicini(this.dispo.posti).get(s.chiave) ?? Infinity, ...(tok === undefined ? {} : { tokSole: tok }), rich });
    const k = d.corpi.find((x) => x.corpo.id === id); if (!k) return this.suSistema(s.chiave, area, W, H);
    return centra(p.x + (k.px / z) * 0.6, p.y + (k.py / z) * 0.6, z, area, W, H);
  }
  frase(t: Traduci, id: string, ora: number): string { const k = this.corpo(id); if (!k) return ''; return this.allora ? nomeStato(t, this.statoDi(k)) : fraseStato(t, k, ora); }
  aMondo(x: number, y: number, W: number, H: number): [number, number] { const c = this.camera; return [(x - W / 2) / c.z + c.x, (y - H / 2) / c.z + c.y]; }

  /** I sistemi in vista, già disposti sullo schermo. `passa` filtra i corpi (giorni); il filtro degli stati attenua, non toglie. */
  private disposti(v: Vista, tMoto: number, ora: number, passa: ((c: CorpoGalaxy) => boolean) | null, rich: boolean) {
    const m = this.modello; if (!m || !this.dispo || this.origine === null) return [];
    const vicini = distanzeVicini(this.dispo.posti); const out = [];
    for (const s of m.sistemi) {
      const p = this.dispo.posti.get(s.chiave); if (!p) continue;
      const corpi = s.corpi.filter((c) => !passa || passa(c)); if (!corpi.length && passa) continue;
      const ins: SistemaIn = { chiave: s.chiave, ordine: s.ordine, corpi: corpi.map((c) => this.cin(c)) };
      const tok = corpi.reduce<number | null>((n, c) => (c.token === null ? n : (n ?? 0) + c.token), null);
      const tenuto = tieniToken(this.tenuti.get(s.chiave), tok, ora); this.tenuti.set(s.chiave, tenuto);
      const [sx, sy] = aSchermo(this.camera, v.W, v.H, p.x, p.y);
      const disposto = disponiSistema(ins, { sx, sy, z: this.camera.z, tMoto, origine: this.origine, dVicino: vicini.get(s.chiave) ?? Infinity, tokSole: tenuto.tok, rich });
      out.push({ s, p, corpi, sx, sy, disposto, tok: tenuto.tok });
    }
    return out;
  }

  scenaRich(v: Vista, tMoto: number, ora: number, t: Traduci, locale: string, passa: ((c: CorpoGalaxy) => boolean) | null): ScenaRich {
    const T = tg(t); const unita = (n: number): string => (locale.startsWith('it') || n === 1 ? 'token' : 'tokens');
    const righeToken = (tok: number | null, sole: boolean): string => (tok === null ? `${T('notMeasured')}`
      : `${tokenCorti(tok, locale, unita(tok))}${sole ? (locale.startsWith('it') ? ' in tutto,' : ' in all,') : ','} mag. ${magnitudineCorta(tok, locale)}`);
    const sistemi: SistemaRich[] = this.disposti(v, tMoto, ora, passa, true).map(({ s, p, corpi, sx, sy, disposto, tok }) => ({
      chiave: s.chiave, ordine: s.ordine, sx, sy, disposto, raggioMondo: raggioBase(corpi.map(corpoIn)), ingombroMondo: p.r12,
      visti: corpi.map((c) => this.statoDi(c)), nome: s.nome ?? T('freeChats'), riassunto: riassuntoSistema(t, s, corpi), libere: s.libere, tok, rigaToken: righeToken(tok, true),
    }));
    const testi: TestiRich = {
      nome: (c) => this.corpo(c.id)?.titolo ?? '', frase: (c) => this.frase(t, c.id, ora),
      finite: (n) => T('moreDone', { n }),
      dati: (c) => { const k = this.corpo(c.id); return { id: c.id, contesto: null, superficie: null, compattazioni: 0, cicatrici: 0, attrezzi: [], agenti: (k?.figlie ?? []).map((f) => ({ nome: f.nome ?? '', stato: f.stato })), motivo: k?.motivo ?? null }; },
      token: (c) => righeToken(this.corpo(c.id)?.token ?? null, false), motivoIntero: (c) => motivoIntero(t, this.corpo(c.id)?.motivo ?? null),
      fuoriVista: (n) => (n === 1 ? T('serveOne') : T('serveMany', { n })),
    };
    const comete: CometaRich[] = [];
    const n = (this.modello?.sistemi ?? []).reduce((a, s) => a + s.corpi.length, 0);
    return { W: v.W, H: v.H, dpr: v.dpr, camera: this.camera, sistemi, comete, testi, enorme: n > 100, locale };
  }

  scenaMinimal(v: Vista, tMoto: number, ora: number, t: Traduci, passa: ((c: CorpoGalaxy) => boolean) | null): Scena {
    const T = tg(t);
    const sistemi: SistemaScena[] = this.disposti(v, tMoto, ora, passa, false).map(({ s, corpi, sx, sy, disposto }) => ({
      chiave: s.chiave, sx, sy, disposto, raggioMondo: raggioBase(corpi.map(corpoIn)), visti: corpi.map((c) => this.statoDi(c)), nome: s.nome ?? T('freeChats'),
      riassunto: riassuntoSistema(t, s, corpi), libere: s.libere,
    }));
    const n = (this.modello?.sistemi ?? []).reduce((a, s) => a + s.corpi.length, 0);
    const [cx, cy] = aSchermo(this.camera, v.W, v.H, 0, 0);
    return { W: v.W, H: v.H, dpr: v.dpr, z: this.camera.z, centro: [cx, cy], camera: [this.camera.x, this.camera.y], sistemi, comete: [], enorme: n > 100,
      testi: { nome: (c) => this.corpo(c.id)?.titolo ?? '', frase: (c) => this.frase(t, c.id, ora), finite: (k) => T('moreDone', { n: k }),
        motivo: (c) => this.corpo(c.id)?.motivo ?? null, lune: (c) => this.corpo(c.id)?.figlie.length ?? 0 } };
  }
}

/** Il bersaglio sotto il punto: il più vicino che lo contiene, i pianeti prima delle stelle (sono sopra). */
export function bersaglioIn(bersagli: readonly Bersaglio[], x: number, y: number): Bersaglio | null {
  let best: Bersaglio | null = null; let d0 = Infinity;
  for (const b of bersagli) {
    const d = Math.hypot(b.x - x, b.y - y); if (d > Math.max(b.r, 8)) continue;
    const peso = d - (b.k === 'pianeta' ? 1000 : b.k === 'cometa' ? 500 : 0);
    if (peso < d0) { d0 = peso; best = b; }
  }
  return best;
}

/** Il filtro degli stati: chi non passa si attenua sulla mappa (bozzetto `filtroPassa` :2890). */
export const passaFiltro = (f: Filtro) => (st: StatoGalaxy): boolean => nelFiltro(st, f);
/** La ricerca all'inizio delle parole (bozzetto `allInizio`: «rate» non trova «Migrate»). */
export function allInizio(nome: string, q: string): number {
  const s = nome.toLocaleLowerCase(); const qq = q.trim().toLocaleLowerCase(); if (!qq) return -1; let i = s.indexOf(qq);
  while (i >= 0) { if (i === 0 || !/[\p{L}\p{N}]/u.test(s[i - 1] ?? '')) return i; i = s.indexOf(qq, i + 1); }
  return -1;
}
export interface Risultato { readonly k: 'stella' | 'pianeta'; readonly id: string; readonly nome: string; readonly dove: string }
export function cerca(m: ModelloGalaxy | null, q: string, t: Traduci, max = 8): Risultato[] {
  if (!m || !q.trim()) return [];
  const out: Risultato[] = [];
  for (const s of m.sistemi) {
    const nome = s.nome ?? tg(t)('freeChats'); if (allInizio(nome, q) >= 0) out.push({ k: 'stella', id: s.chiave, nome, dove: tg(t)('sessionsMany', { n: s.corpi.length }) });
    for (const c of s.corpi) if (allInizio(c.titolo, q) >= 0) out.push({ k: 'pianeta', id: c.id, nome: c.titolo, dove: `${nome}, ${nomeStato(t, c.stato)}` });
  }
  return out.slice(0, max);
}

/** La storia di un'ora (`GET /api/v1/galaxy/storia`, lotto 2): per chi è cambiato, lo stato a quell'ora; chi non c'è non è cambiato. */
export interface StoriaGalaxy { readonly sessioni?: readonly { readonly sessionId: string; readonly prima: string | null; readonly cambi: readonly { readonly alle: number; readonly stato: string }[] }[] }
const STATI_STORIA: ReadonlySet<string> = new Set(['lavoro', 'serve', 'finita', 'fermata', 'pausa', 'errore']);
export function statiAllora(storia: StoriaGalaxy | null, quando: number): Map<string, StatoGalaxy> {
  const out = new Map<string, StatoGalaxy>();
  for (const s of storia?.sessioni ?? []) {
    let st: string | null = s.prima; for (const c of s.cambi) { if (c.alle <= quando) st = c.stato; else break; }
    if (st && STATI_STORIA.has(st)) out.set(s.sessionId, st as StatoGalaxy); else if (st === null) out.set(s.sessionId, 'nuova');
  }
  return out;
}
