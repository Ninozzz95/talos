/*
 * Galaxy V2, la schermata (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 6; giudice v3280-v3281). Contratto: il bozzetto ufficiale
 * (sha256 bb3decc3…: `rendiGalaxy` :3149, `rendiSu` :3172, `rendiCoda` :3190, `rendiGiu` :3210, `rendiElenco` :3289, `rendiFoglio` :3348,
 * `rendiVuoto` :3361, `tastiTela` :3417, `apriMenu` :1375, `zoneOccupate` :1260, `areaLibera` :1280) e lo strato Cielo8 approvato (sha256
 * 8e8d1231…) per le 8 cose del Cielo di oggi, in `cielo8.ts`; il pannello e la casella in `pannello.ts`.
 * La tela la disegnano i lotti 3-5 (Rich o Minimal secondo «Aspetto della Galaxy»), col ciclo che dorme (ciclo.ts). Il permesso si concede SOLO
 * nella chat: «Portami alla richiesta» porta sulla carta col fuoco sul titolo, mai su un pulsante che concede. Esc chiude il livello in cima
 * (pila.ts, G1). Niente dati come HTML: tutto testo.
 * Hermes fa la stessa mappa (`apps/desktop/src/app/starmap/star-map.tsx`: tela unica, ciclo a ~30 fps, strato fisso a parte; `render.ts:582-583`:
 * il nome del corpo col fuoco si misura per primo e si scansa); Codex elenca gli agenti per stato (`agents_overview_view.rs:75-80`).
 */
import { RaccoltaSonda, SOGLIA_SONDA_MS, decidiAutomatico, disegnoDaUsare, type Automatico, type Composizione, type Disegno } from './capacita.ts';
import { CicloGalaxy, densitaTela, fpsDelDisegno, seguiMotoRidotto } from './ciclo.ts';
import { DisegnoMinimal, TAVOLOZZE, livelloDi, type Bersaglio, type Penna } from './disegno-minimal.ts';
import { DisegnoRich } from './disegno-rich.ts';
import { ZOOM, centra, type Area, type Camera } from './disposizione.ts';
import { el, ico, segnoEl } from './dom.ts';
import type { ImpostazioniGalaxy } from './impostazioni.ts';
import type { CorpoGalaxy, Ingressi, ModelloGalaxy, SessioneElenco, SistemaGalaxy } from './modello.ts';
import { PilaEsc } from './pila.ts';
import { Mappa, bersaglioIn, cerca, esistevaAllora, passaFiltro, riassuntoSistema, statiAllora, type Lettura, type StoriaGalaxy } from './scena.ts';
import { FILTRI, nelFiltro, type Filtro, type StatoGalaxy } from './stati.ts';
import { breveMotivo, durata, fraseStato, riassunto, testoMotivo, tg, type Traduci } from './testi.ts';
import { Pannello } from './pannello.ts';
import { Otto } from './cielo8.ts';
import { RAGGIUNGIBILI, daSpostare, fuoriDaiRiquadri, giroTastiera, passoFreccia } from './tastiera.ts';
import type { Fiducia, Nata, Richiesta } from './cancello.ts';

export interface SceltaVoce { readonly valore: string | null; readonly nome: string; readonly rischio?: string; readonly consigliato?: string }
export interface SceltePorte { readonly iniziale: { readonly modello: string | null; readonly sforzo: string | null; readonly accesso: string }; readonly modelli: readonly SceltaVoce[]; readonly sforzi: readonly SceltaVoce[]; readonly accessi: readonly SceltaVoce[] }
/** Ciò che la Galaxy chiede all'app: le stesse strade della finestra e della Bacheca, mai una sua. */
export interface Porte {
  readonly t: Traduci; readonly locale: () => string; readonly lettura: () => Lettura; readonly ingressi: Ingressi;
  readonly scuro: () => boolean; readonly calma: () => boolean; readonly impostazioni: () => ImpostazioniGalaxy;
  readonly apriSessione: (s: SessioneElenco) => void; readonly portami: (s: SessioneElenco) => void;
  readonly riprendi: (s: SessioneElenco) => void; readonly ferma: (s: SessioneElenco) => void;
  readonly apriFinestra: (cartella: string | null) => void; readonly apriBacheca: () => void;
  readonly scelte: () => SceltePorte; readonly cartellaDi: (s: SistemaGalaxy) => Promise<string | null>;
  /** l'avviso di oggi sotto le carte quando si sceglie l'Accesso pieno (avvio-sessione.js:205-206) */ readonly avvisoPieno: (cartella: string) => string;
  /** «Non so in quale cartella lavora questo progetto» (sezioni.cielo.noFolder) */ readonly senzaCartella: () => string;
  readonly leggiFiducia: (cartella: string) => Promise<Fiducia | null>;
  /** la carta di oggi «Ti fidi di questa cartella?» (creaCartaFiducia) che salva da sé la risposta; `salvando` sa quando un Sì o un No
   *  parte verso il server (G-b: un Esc a metà salvataggio deve dire se la cartella è rimasta fidata) */
  readonly cartaFiducia: (cartella: string, nome: string, salvando?: (fidata: boolean, salvataggio: Promise<unknown>) => void) => { readonly scheda: HTMLElement; readonly risposta: Promise<boolean | null> };
  /** cura 5: torna con l'istantanea della sessione nata (`Nata`, cancello.ts), da cui si annuncia ciò che il server ha deciso */ readonly avvia: (r: Richiesta) => Promise<Nata>;
  /** «spenta»: il server non ha la Galaxy (interruttore unico, giudice v3308) e lo si dice; null: adesso non c'è */
  readonly telefono: () => boolean; readonly storia: (minuti: number) => Promise<StoriaGalaxy | 'spenta' | null>;
  /** una finestra dell'app è aperta sopra la Galaxy: la sua Esc vince */ readonly finestraSopra: () => boolean;
  /** cura 6 (G5-3): la regione viva dell'app, fuori dalla vista (resta visibile dopo il passaggio alla chat); assente: la regione della vista */
  readonly annunciaFuori?: (testo: string) => void;
  readonly impostazioniApp: () => void;
  /** L8: GPU o software secondo il guscio (capacita.ts); assente: «ignota» */ readonly composizione?: () => Composizione;
  /** L8: salva la decisione di «Automatico» dopo la sonda; assente: la sonda non gira e Automatico resta Dettagliato */ readonly salvaAutomatico?: (a: Automatico) => void;
}
export type Sel = { readonly k: 'stella' | 'pianeta'; readonly id: string };
export interface Voce { readonly k: string; readonly t: string | Node; readonly f: () => void; readonly cl?: string }
const FILTRO_CHIAVE: Readonly<Record<Filtro, string>> = Object.freeze({ tutte: 'fAll', serve: 'fServe', lavoro: 'fWorking', errore: 'fErrors', fermi: 'fStopped', nuove: 'fNew', finite: 'fDone' });
const SEGNO_FILTRO: Readonly<Partial<Record<Filtro, StatoGalaxy>>> = Object.freeze({ serve: 'serve', lavoro: 'lavoro', errore: 'errore', fermi: 'pausa', nuove: 'nuova', finite: 'finita' });
const MIN_MS = 60_000;
/** Il posto della scheda di passaggio (bozzetto `mostraPassa` :3400-3406): a destra e sotto il corpo, non oltre W-310 e H-90, come nel bozzetto.
 *  Difetto 900x600 (revisione 16-17/12): a misura fissa copriva le barre dei comandi e, alta, usciva sotto. Si sposta SOLO quando non c'è spazio:
 *  dentro [8, W-8] in largo e fra le barre (`area()`) in alto; alta al massimo quanto l'area, poi scorre dentro (galaxy.css `.gx-passa`).
 *  Prova dal vivo 18/12, difetto 3: a destra il bordo è quello dell'area (A.x1), che si ferma prima della coda «Ti serve» o del pannello: a 900x600
 *  la scheda copriva la coda e il suo bottone. Come il tooltip della mappa di Hermes, tenuto dentro il riquadro libero (`render.ts:631-632`). */
export function postoPassa(x: number, y: number, w: number, h: number, W: number, H: number, A: Area): { left: number; top: number; alta: number } {
  const alta = Math.max(0, A.y1 - A.y0); const hh = Math.min(h, alta);
  return { left: Math.max(8, Math.min(Math.min(W - 8, A.x1) - w, W - 310, x + 16)), top: Math.max(A.y0, Math.min(A.y1 - hh, H - 90, y + 14)), alta };
}

/** La scheda di passaggio va via quando sotto il puntatore non c'è più il suo corpo (prova dal vivo 18/12, difetto 2: clic su un sole, Esc, «0»
 *  e la camera si sposta col puntatore fermo; la scheda restava sul cielo vuoto). Hermes ripesca il corpo sotto il puntatore a ogni mossa
 *  (`star-map.tsx:836-846`); qui anche dopo ogni fotogramma, perché la camera si muove pure senza mossa del puntatore. */
/** Giro 3 (giudice 18/12 12:33): la chiave di ciò che la vista mostra dopo una lettura dell'elenco. Col movimento ridotto e sessioni vive il
 *  ciclo si svegliava a ogni lettura (ogni 2 s) anche con gli stessi dati: dal vivo 1,7 fotogrammi e 0,7 disegni al secondo a vista ferma.
 *  Dentro: sistemi, corpi, stati, motivi, token, lune, titoli, le comete al minuto, il minuto dell'orologio (le scritte «da 14 min») e il posto
 *  (area e misure: la disposizione le legge). Fuori la riga grezza e l'ordine: le azioni leggono la riga al clic. Come il ciclo di Hermes che si
 *  ferma quando niente cambia (`budgeted-loop.ts:14-17`) e si risveglia solo dagli abbonati del negozio (`star-map.tsx:211-213`). */
export function chiaveDellaLettura(m: ModelloGalaxy | null, adesso: number, posto: unknown): string {
  return JSON.stringify([Math.floor(adesso / 60_000), posto, m], (k, v: unknown) => (k === 'sessione' || k === 'ordine' ? undefined : k === 'tra' && typeof v === 'number' ? Math.floor(v / 60_000) : v));
}
/** Cosa fa una lettura: niente con la stessa chiave; con una chiave nuova la vista e UN disegno, col cielo fisso solo se cambia la firma dei dati (G1). */
export function decidiLettura(prima: { readonly chiave: string; readonly firma: string }, ora: { readonly chiave: string; readonly firma: string }): { rendi: boolean; fondo: boolean } {
  const rendi = ora.chiave !== prima.chiave; return { rendi, fondo: rendi && ora.firma !== prima.firma };
}

export function passaDaTogliere(passaDi: string, sotto: { readonly k: string; readonly id: string } | null): boolean {
  return !sotto || !passaDi || `${sotto.k}:${sotto.id}` !== passaDi;
}

export class SchermataGalaxy {
  readonly doc: Document; readonly radice: HTMLElement; readonly porte: Porte; readonly mappa = new Mappa(); readonly pila: PilaEsc;
  readonly S = { filtro: 'tutte' as Filtro, vista: 'mappa' as 'mappa' | 'elenco', movFermo: false, sel: null as Sel | null, foglio: null as 'legenda' | 'tasti' | null,
    indietro: 0, replay: false, giorni: 0, errore: null as string | null, sopra: null as string | null, fuoco: null as Bersaglio | null,
    /** L7 (WCAG 1.4.13): Esc ha chiuso il nome del corpo col fuoco, il fuoco resta */ nomeChiuso: false, /** «Guarda indietro» non c'è: perché */ notaStoria: null as string | null,
    /** L10-A (A3): Spazio sbircia il corpo col fuoco, la sua scheda resta aperta (bozzetto `G.peek`) */ sbircia: false };
  bersagli: Bersaglio[] = []; W = 1; H = 1; dpr = 1;
  readonly tela: HTMLCanvasElement; readonly su: HTMLElement; readonly giu: HTMLElement; readonly coda: HTMLElement; readonly pan: HTMLElement;
  private readonly elenco: HTMLElement; private readonly foglio: HTMLElement; private readonly vuoto: HTMLElement; private readonly passa: HTMLElement;
  private readonly annuncio: HTMLElement; private readonly tele: HTMLCanvasElement[];
  private readonly rich: DisegnoRich; private readonly minimal: DisegnoMinimal; readonly ciclo: CicloGalaxy;
  readonly pannello: Pannello; readonly otto: Otto;
  private volo: { da: Camera; a: Camera; t0: number; ms: number } | null = null; private trascina: { x: number; y: number; cam: Camera; mosso: boolean } | null = null;
  private storia: StoriaGalaxy | null = null; private storiaChiesta = false; private visibile = false;
  private daRifinire = false; private spinteNome = 0; private readonly ricordati = new Map<string, Bersaglio>(); private ricordo = ''; private ro: ResizeObserver | null = null;
  private readonly via = new AbortController();
  /** L8: la sonda della prima apertura con «Automatico» (2 s di Dettagliato); null quando non gira */ private sonda: RaccoltaSonda | null = null;
  /** L10-A (A1): l'ultimo fotogramma ha disegnato il nome del corpo col fuoco (solo i pianeti ne hanno uno) */ private nomeFuocoAVista = false;
  /** L10-A (A4): le comete dell'ultimo fotogramma (automazioni in arrivo), per nome e frase */ private comete = new Map<string, { readonly nome: string; readonly frase: string }>();
  /** L10-A (A3): quale corpo dice la scheda di Sbircia e quando è stata scritta (si rifà al cambio o ogni secondo, non a ogni fotogramma) */ private passaDi = ''; private passaAlle = 0;
  /** difetto 2 del 18/12: l'ultimo posto del puntatore sulla tela (null quando è fuori), per ripescare il corpo della scheda dopo ogni disegno */ private puntatore: [number, number] | null = null;

  constructor(doc: Document, radice: HTMLElement, porte: Porte) {
    this.doc = doc; this.radice = radice; this.porte = porte; this.pila = new PilaEsc(() => porte.finestraSopra());
    radice.classList.add('gx-vista'); radice.setAttribute('aria-label', this.T('title'));
    const tela = (cl: string): HTMLCanvasElement => this.h('canvas', { class: cl, 'aria-hidden': 'true' });
    this.tele = [tela('gx-fondo'), tela('gx-b1 gx-brilla'), tela('gx-b2 gx-brilla'), tela('gx-opz')];
    this.tela = this.h('canvas', { class: 'gx-tela', tabindex: '0', role: 'application', 'aria-roledescription': this.T('mapRole'), 'aria-label': this.T('title'), 'aria-describedby': 'gx-aiuto' });
    this.su = this.h('div', { class: 'gx-su' }); this.giu = this.h('div', { class: 'gx-giu' }); this.coda = this.h('div', { class: 'gx-coda-box' }); this.pan = this.h('div', { class: 'gx-pan-box' });
    this.elenco = this.h('div', { class: 'gx-elenco-box' }); this.foglio = this.h('div', { class: 'gx-foglio-box' }); this.vuoto = this.h('div', { class: 'gx-vuoto-box' });
    this.passa = this.h('div', { class: 'gx-passa gx-vetro', hidden: true }); this.annuncio = this.h('div', { class: 'gx-sr', 'aria-live': 'polite', role: 'status' });
    radice.replaceChildren(...this.tele, this.tela, this.h('p', { id: 'gx-aiuto', class: 'gx-sr', text: this.T('mapHelp') }), this.su, this.coda, this.pan, this.elenco, this.giu, this.foglio, this.vuoto, this.passa, this.annuncio);
    const crea = (n: number): HTMLCanvasElement => { const c = doc.createElement('canvas'); c.width = n; c.height = n; return c; };
    this.rich = new DisegnoRich(crea); this.minimal = new DisegnoMinimal(crea);
    const vista = doc.defaultView ?? globalThis as unknown as Window;
    this.ciclo = new CicloGalaxy({ disegna: (ora, fondo) => this.disegna(ora, fondo), vivo: () => this.vivo(), avanza: (dt) => this.avanza(dt), anima: () => this.volo !== null || this.S.replay || (this.sonda !== null && this.mappa.haDati),
      fps: () => fpsDelDisegno(this.disegnoOra() === 'rich', this.calma),
      pianificatore: { richiedi: (f) => vista.requestAnimationFrame(f), annulla: (id) => vista.cancelAnimationFrame(id), adesso: () => vista.performance.now() } });
    this.pannello = new Pannello(this); this.otto = new Otto(this);
    this.ascolta(vista);
  }

  /* ---------- piccoli attrezzi ---------- */
  h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Readonly<Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>> | null, ...f: (Node | string | null | undefined | false | (Node | string | null | undefined | false)[])[]): HTMLElementTagNameMap[K] { return el(this.doc, tag, props, ...f); }
  T(k: string, v?: Readonly<Record<string, string | number>>): string { return tg(this.porte.t)(k, v); }
  get t(): Traduci { return this.porte.t; }
  ico(n: string): SVGSVGElement { return ico(this.doc, n); }
  segno(st: StatoGalaxy, px = 14): SVGSVGElement { return segnoEl(this.doc, st, px); }
  annuncia(testo: string): void { this.annuncio.textContent = ''; this.doc.defaultView?.setTimeout(() => { this.annuncio.textContent = testo; }, 30); }
  /** Cura 6 (G5-3): l'esito di Avvia arriva spesso quando la vista è già nascosta (la chat si apre): va nella regione viva dell'app. */
  annunciaPartenza(testo: string): void { if (this.porte.annunciaFuori) this.porte.annunciaFuori(testo); else this.annuncia(testo); }
  get calma(): boolean { return this.porte.calma(); }
  ridisegna(fondo = false): void { this.ciclo.ridisegna(fondo); }
  /** Rifà le parti del DOM (barra, coda, pannello, elenco, vuoto, barra di sotto): il fuoco resta dove stava (bozzetto `ricostruisci` :3158). */
  rifai(box: HTMLElement, nodi: (Node | null)[]): void {
    /* L7 (1): anche la voce dell'albero col fuoco resta col fuoco quando l'elenco si rifà (a ogni lettura, ogni 2 s se qualcosa lavora) */
    const a = this.doc.activeElement as HTMLElement | null; const dentro = a && box.contains(a) ? a : null;
    const k = dentro?.dataset.gx ? `[data-gx="${CSS.escape(dentro.dataset.gx)}"]` : dentro?.dataset.id ? `[data-id="${CSS.escape(dentro.dataset.id)}"]` : null;
    box.replaceChildren(...nodi.filter((n): n is Node => n !== null));
    const torna = k ? box.querySelector<HTMLElement>(k) : null; if (!torna) return;
    if (torna.getAttribute('role') === 'treeitem') for (const v of box.querySelectorAll<HTMLElement>('[role=treeitem]')) v.tabIndex = v === torna ? 0 : -1;
    torna.focus();
  }

  /* ---------- l'area libera e la camera ---------- */
  area(): Area {
    const r = this.radice.getBoundingClientRect(); let su = 58, giu = 52;
    for (const e of this.su.children) { const q = e.getBoundingClientRect(); if (q.height) su = Math.max(su, q.bottom - r.top); }
    for (const e of this.giu.children) { const q = e.getBoundingClientRect(); if (q.height) giu = Math.max(giu, r.bottom - q.top); }
    const A = { x0: 8, y0: su + 6, x1: this.W - 8, y1: this.H - giu - 6 };
    const lato = (this.pan.firstElementChild ?? this.coda.firstElementChild) as HTMLElement | null;
    if (lato && lato.offsetWidth) { const q = lato.getBoundingClientRect(); if (q.width < this.W * 0.6) A.x1 = Math.min(A.x1, q.left - r.left - 8); else A.y1 = Math.min(A.y1, q.top - r.top - 8); }
    if (A.x1 - A.x0 < 120) A.x1 = A.x0 + 120; if (A.y1 - A.y0 < 80) A.y1 = A.y0 + 80;
    return A;
  }
  zone(): [number, number, number, number][] {
    const r = this.radice.getBoundingClientRect(); const out: [number, number, number, number][] = [];
    /* cura 5: anche la minimappa accesa (Cielo8, variante A della 1): a 1024×640 copriva metà del nome del pianeta portato a vista */
    for (const e of this.radice.querySelectorAll('.gx-su > *, .gx-giu > *, .gx-coda, .gx-pan, .gx-foglio, .gx-menu, .gx-mini.gx-mini-acceso')) {
      const q = e.getBoundingClientRect(); if (q.width && q.height) out.push([q.left - r.left - 6, q.top - r.top - 6, q.width + 12, q.height + 12]);
    }
    return out;
  }
  /** Vola verso una camera (subito col movimento ridotto). */
  vola(a: Camera, subito = false): void {
    const z = Math.max(ZOOM.min, Math.min(ZOOM.max, a.z)); const dove = { x: a.x, y: a.y, z };
    if (subito || this.calma) { this.mappa.camera = dove; this.volo = null; this.otto.mossa(); this.aggiornaZoom(); this.ridisegna(true); return; }
    this.volo = { da: this.mappa.camera, a: dove, t0: this.doc.defaultView?.performance.now() ?? 0, ms: 380 }; this.otto.mossa(); this.ciclo.sveglia();
  }
  private avanza(dt: number): void {
    if (this.volo) {
      const k = Math.min(1, ((this.doc.defaultView?.performance.now() ?? 0) - this.volo.t0) / this.volo.ms); const e = 1 - (1 - k) ** 3; const { da, a } = this.volo;
      this.mappa.camera = { x: da.x + (a.x - da.x) * e, y: da.y + (a.y - da.y) * e, z: da.z * (a.z / da.z) ** e };
      if (k >= 1) { this.volo = null; this.aggiornaZoom(); } this.ciclo.ridisegna(true);
    }
    if (this.S.replay) { this.S.indietro = Math.max(0, this.S.indietro - (dt / 1000) * 5); if (this.S.indietro <= 0) { this.S.replay = false; this.rendiGiu(); } this.dopoIndietro(); }
  }
  private vivo(): boolean { return (this.mappa.modello?.sistemi ?? []).some((s) => s.corpi.some((c) => c.stato === 'serve' || c.stato === 'lavoro' || c.stato === 'agenti' || c.stato === 'muta')); }

  /* ---------- il disegno ---------- */
  private passaCorpo(): ((c: CorpoGalaxy) => boolean) | null {
    const ora = Date.now(); const g = this.S.giorni; const quando = this.S.indietro > 0 ? ora - this.S.indietro * MIN_MS : null;
    if (!g && quando === null) return null;
    return (c) => esistevaAllora(c, g, ora) && (quando === null || c.nata === null || c.nata <= quando);
  }
  private disegna(ora: number, fondo: boolean): void {
    if (!this.visibile || !this.mappa.haDati) return;
    const v = { W: this.W, H: this.H, dpr: this.dpr, area: this.area() }; const pal = TAVOLOZZE[this.porte.scuro() ? 'scuro' : 'chiaro'];
    const momento = { ora: Date.now(), tMoto: this.ciclo.tMoto, tDissolvenze: this.ciclo.tDissolvenze, calma: this.calma, fermo: this.ciclo.motoFermo, faro: 'minimal' as const };
    /* L7 (2): l'anello e il nome del fuoco solo mentre il fuoco sta sulla mappa; fuori resta ricordato e torna al ritorno */
    const sel = this.S.sel; const fuoco = this.fuocoSullaMappa ? this.S.fuoco : null; const imp = this.porte.impostazioni(); const passa = passaFiltro(this.S.filtro);
    const senzaNome = this.S.nomeChiuso; let nomeFuoco: readonly number[] | null = null;
    const idDi = (k: string, b: { k: string; id: string } | null): string | null => (b && b.k === k ? b.id : null);
    const g = (c: HTMLCanvasElement): Penna => c.getContext('2d') as Penna; void ora;
    if (this.sonda && imp.aspetto !== 'auto') this.sonda = null; /* la persona ha scelto durante la sonda: vince lei, niente si salva */
    if (this.disegnoDa(imp) === 'rich') {
      const t0 = this.adesso(); this.rich.usaOpzioni(imp.opzioni);
      const scena = this.mappa.scenaRich(v, this.ciclo.tMoto, Date.now(), this.t, this.porte.locale(), this.passaCorpo()); this.ricordaComete(scena.comete);
      const stella = idDi('stella', sel) ?? idDi('stella', fuoco) ?? (this.S.sopra && this.mappa.sistema(this.S.sopra) ? this.S.sopra : null);
      const acc = stella ? this.mappa.sistema(stella)?.ordine ?? null : null;
      const esito = this.rich.disegna({ fondo: g(this.tele[0]!), brilli: [g(this.tele[1]!), g(this.tele[2]!)], vivo: g(this.tela), opz: g(this.tele[3]!) }, scena, pal, momento,
        { sopra: this.S.sopra, fuoco: idDi('pianeta', fuoco), fuocoSenzaNome: senzaNome, scelto: idDi('pianeta', sel), stella, acc, passa, zone: this.zone(), area: v.area, indietro: this.S.indietro },
        imp.opzioni, fondo);
      this.bersagli = esito.bersagli; nomeFuoco = esito.nomeFuoco;
      /* L8: si misura il moto ambiente (il cielo fisso, `fondo`, si rifà solo ai cambi e non è il costo di ogni fotogramma) */
      if (this.sonda && !fondo) { const t1 = this.adesso(); if (this.sonda.registra(t1, t1 - t0)) this.chiudiSonda(); }
    } else {
      const scena = this.mappa.scenaMinimal(v, this.ciclo.tMoto, Date.now(), this.t, this.passaCorpo()); this.ricordaComete(scena.comete);
      const esito = this.minimal.disegna(g(this.tele[0]!), g(this.tela), scena, pal, momento, { sopra: this.S.sopra, fuoco: idDi('pianeta', fuoco), fuocoSenzaNome: senzaNome,
        stella: idDi('stella', fuoco), scelto: idDi('pianeta', sel), passa, zone: this.zone() }, fondo, [g(this.tele[1]!), g(this.tele[2]!)]);
      g(this.tele[3]!).clearRect(0, 0, this.W * this.dpr, this.H * this.dpr); this.bersagli = esito.bersagli; nomeFuoco = esito.nomeFuoco;
    }
    this.otto.dopoDisegno(); this.scriviFuoco(fuoco, nomeFuoco); this.seguiPassa();
  }
  private adesso(): number { return (this.doc.defaultView ?? globalThis).performance.now(); }
  private ricordaComete(comete: readonly { readonly id: string; readonly nome: string; readonly frase: string }[]): void {
    if (comete.length || this.comete.size) this.comete = new Map(comete.map((c) => [c.id, { nome: c.nome, frase: c.frase }]));
  }
  /** Il disegno di adesso (L8): la scelta della persona; con «Automatico» Dettagliato durante la sonda, poi la decisione salvata. */
  private disegnoDa(imp: ImpostazioniGalaxy): Disegno { return imp.aspetto === 'auto' && this.sonda ? 'rich' : disegnoDaUsare(imp.aspetto, imp.automatico); }
  disegnoOra(): Disegno { return this.disegnoDa(this.porte.impostazioni()); }
  /** L8: alla prima apertura con «Automatico» e nessuna decisione salvata parte la sonda; una volta salvata non riparte più. */
  private avviaSonda(): void {
    const imp = this.porte.impostazioni();
    this.sonda = this.porte.salvaAutomatico && imp.aspetto === 'auto' && !imp.automatico ? new RaccoltaSonda() : null;
  }
  /** L8: 2 s finiti: si decide UNA volta, si salva con le altre impostazioni e si ridisegna (Minimal se il PC è debole). */
  private chiudiSonda(): void {
    const sonda = this.sonda?.risultato ?? null; this.sonda = null;
    const composizione = this.porte.composizione?.() ?? 'ignota';
    this.porte.salvaAutomatico?.({ ...decidiAutomatico(composizione, sonda, SOGLIA_SONDA_MS), composizione, sonda, soglia: SOGLIA_SONDA_MS, alle: Date.now() });
    this.ridisegna(true);
  }
  /** Il fuoco sta sulla mappa (la tela ha il fuoco del documento): solo allora anello e nome del fuoco si disegnano. */
  get fuocoSullaMappa(): boolean { return this.visibile && this.doc.activeElement === this.tela; }
  /** Ciò che l'ultimo fotogramma ha disegnato del fuoco, sulla tela: il corpo con l'anello e il suo posto, il riquadro del suo nome, quanti
   *  corpi si raggiungono coi tasti. Gli stessi valori che il disegno ha usato; si scrive solo quando cambiano. */
  private scriviFuoco(f: Bersaglio | null, nome: readonly number[] | null): void {
    const b = f ? this.bersagli.find((x) => x.k === f.k && x.id === f.id) ?? null : null; const d = this.tela.dataset;
    this.ricorda(); if (b && this.daRifinire) { this.daRifinire = false; this.portaAVista(b); }
    else if (b && b.k === 'pianeta' && !nome && !this.S.nomeChiuso) this.spingiPerIlNome(b);
    this.nomeFuocoAVista = Boolean(b && nome); if (this.S.sbircia) this.mostraSbircia();
    const val = { gxFuoco: b ? `${b.k}:${b.id} ${Math.round(b.x)} ${Math.round(b.y)}` : '', gxNomeFuoco: b && nome ? nome.map((v) => Math.round(v)).join(' ') : '',
      gxCorpi: String(new Set(this.bersagli.filter((x) => RAGGIUNGIBILI.has(x.k)).map((x) => `${x.k}:${x.id}`)).size) }; /* contati dal disegno, non dal giro */
    for (const [k, v] of Object.entries(val)) if (d[k] !== v) d[k] = v;
  }
  private misura(): void {
    const r = this.radice.getBoundingClientRect(); const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height)); const dpr = densitaTela(this.doc.defaultView?.devicePixelRatio);
    if (W === this.W && H === this.H && dpr === this.dpr) return;
    this.W = W; this.H = H; this.dpr = dpr;
    for (const c of [...this.tele, this.tela]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    this.ridisegna(true);
  }

  /* ---------- i dati ---------- */
  /** Una lettura nuova dell'elenco (l'app la chiama a ogni lettura, ogni 2 s se qualcosa lavora, ogni 15 s se no). */
  aggiorna(): void {
    this.S.errore = null;
    /* revisione L10 (R7): a vista chiusa niente posti, niente misura della radice e niente ridisegno, solo il modello per la bolla della barra;
       il resto si rifà una volta all'apertura (mostra) */
    if (!this.visibile) {
      this.mappa.soloModello(this.porte.lettura(), this.porte.ingressi, Date.now()); this.daRifare = true;
      if (this.S.sel?.k === 'pianeta' && !this.mappa.corpo(this.S.sel.id)) this.S.sel = null;
      return;
    }
    this.daRifare = false; const r = this.radice.getBoundingClientRect();
    this.mappa.leggi(this.porte.lettura(), this.porte.ingressi, Date.now(), this.area(), Math.max(1, r.width || this.W), Math.max(1, r.height || this.H));
    if (this.S.sel?.k === 'pianeta' && !this.mappa.corpo(this.S.sel.id)) this.S.sel = null;
    /* G1: il cielo fisso si rifà quando i dati cambiano (stati, token, sistemi), non a ogni lettura (ogni 2 s se qualcosa lavora): il bozzetto
       lo rifà solo se la sua firma cambia (:705); la firma dei due disegni copre anche il resto (soli, orbite, camera, tema).
       Giro 3: con la stessa chiave (decidiLettura) niente DOM e niente disegno, così col movimento ridotto il ciclo dorme anche fra le letture. */
    const ora = { chiave: chiaveDellaLettura(this.mappa.modello, Date.now(), [this.area(), this.W, this.H]), firma: this.firmaDati() };
    const d = decidiLettura({ chiave: this.ultimaChiave, firma: this.ultimaFirmaDati }, ora); this.ultimaChiave = ora.chiave; this.ultimaFirmaDati = ora.firma;
    if (!d.rendi) return;
    this.rendiTutto(); this.ridisegna(d.fondo);
  }
  private ultimaFirmaDati = ''; private ultimaChiave = ''; private daRifare = false;
  private firmaDati(): string {
    return (this.mappa.modello?.sistemi ?? []).map((s) => `${s.chiave}:${s.corpi.map((c) => `${c.id}/${this.mappa.statoDi(c)}/${c.token ?? ''}`).join(',')}`).join(';');
  }
  /** L'elenco non risponde: niente falsa calma (bozzetto, aggancio B5). */
  erroreElenco(dalle: string): void { this.S.errore = dalle; this.ultimaChiave = ''; if (this.visibile) this.rendiTutto(); }
  contaServe(): number { return this.mappa.modello?.tiServe.length ?? 0; }

  /** La vista entra a schermo. */
  mostra(): void {
    this.visibile = true; this.avviaSonda(); this.misura(); if (this.daRifare) this.aggiorna(); this.pannello.nuovaApertura(); this.rendiTutto();
    if (this.mappa.haDati) this.vola(this.mappa.camera, true);
    this.ciclo.impostaNascosta(false); this.doc.defaultView?.requestAnimationFrame(() => this.tela.focus({ preventScroll: true }));
  }
  /** g1 (cura 5): la pila chiude anche il pannello (`chiudiPannello`), quindi un Avvia ancora in attesa non parte a vista nascosta. */
  nascondi(): void { this.visibile = false; this.sonda = null; /* L8: sonda a metà, niente si salva: riparte alla prossima apertura */ this.pila.svuota(); this.ciclo.impostaNascosta(true); }
  get aperta(): boolean { return this.visibile; }
  chiudi(): void { this.nascondi(); this.ciclo.chiudi(); this.ro?.disconnect(); this.via.abort(); }

  rendiTutto(): void { this.rendiSu(); this.rendiCoda(); this.pannello.rendi(); this.rendiElenco(); this.rendiGiu(); this.rendiFoglio(); this.rendiVuoto(); this.otto.rendi(); }

  /* ---------- la barra in alto ---------- */
  private conti(): Partial<Record<StatoGalaxy, number>> {
    const c: Partial<Record<StatoGalaxy, number>> = {}; const passa = this.passaCorpo();
    for (const s of this.mappa.modello?.sistemi ?? []) for (const k of s.corpi) { if (passa && !passa(k)) continue; const st = this.mappa.statoDi(k); c[st] = (c[st] ?? 0) + 1; }
    return c;
  }
  rendiSu(): void {
    const c = this.conti(); const err = this.S.errore !== null; const f = riassunto(this.t, c, err);
    const prima = this.S.indietro > 0 ? `${this.T('lookingBackAt', { t: `${Math.round(this.S.indietro)} min` })} ` : this.otto.prefissoTitolo();
    const tit = this.h('div', { class: 'gx-tit' }, this.h('h1', { text: this.T('title') }),
      this.h('p', null, prima, ...f.map((x, i) => (i === 0 && c.serve && !err ? this.h('b', { class: 'gx-p-serve', text: x }) : i ? `, ${x}` : x))));
    const totali = (k: Filtro): number => { const l = FILTRI[k]; return l === null ? Object.values(c).reduce((a, b) => a + (b ?? 0), 0) : l.reduce((n, st) => n + (c[st] ?? 0), 0); };
    const filtri = this.h('div', { class: 'gx-filtri gx-vetro', role: 'group', 'aria-label': this.T('filterGroup') }, ...(Object.keys(FILTRI) as Filtro[]).map((k) => {
      const st = SEGNO_FILTRO[k];
      return this.h('button', { type: 'button', 'data-gx': `f-${k}`, 'aria-pressed': String(this.S.filtro === k), onclick: () => { this.S.filtro = k; this.ridisegna(); this.rendiSu(); this.rendiElenco(); } },
        st ? this.segno(st) : null, this.T(FILTRO_CHIAVE[k]), this.h('em', { text: err ? '—' : String(totali(k)) }));
    }));
    const vecchio = this.su.querySelector<HTMLInputElement>('.gx-cerca input'); const valore = vecchio?.value ?? '';
    const ris = this.h('div', { class: 'gx-ris gx-vetro', role: 'listbox', id: 'gx-ris', hidden: true });
    const input: HTMLInputElement = this.h('input', { type: 'search', 'data-gx': 'cerca', placeholder: this.T('search'), 'aria-label': this.T('search'), 'aria-controls': 'gx-ris', autocomplete: 'off', spellcheck: 'false',
      oninput: () => this.risultati(input.value, ris), onkeydown: (e) => this.tastiRicerca(e as KeyboardEvent, input, ris) });
    input.value = valore;
    const cercaBox = this.h('div', { class: 'gx-cerca', role: 'search' }, this.ico('cerca'), input, this.h('kbd', { text: '/' }), ris);
    const scambio = this.h('div', { class: 'gx-scambio gx-vetro', role: 'radiogroup', 'aria-label': this.T('viewGroup') },
      ...(['mappa', 'elenco'] as const).map((v) => this.h('button', { type: 'button', role: 'radio', 'data-gx': `v-${v}`, title: this.T(v === 'mappa' ? 'map' : 'list'), 'aria-checked': String(this.S.vista === v), onclick: () => this.cambiaVista(v) },
        this.ico(v === 'mappa' ? 'galaxy' : 'elenco'), this.h('span', { text: this.T(v === 'mappa' ? 'map' : 'list') }))));
    const mov = this.h('button', { class: 'gx-tondo', type: 'button', 'data-gx': 'movimento', 'aria-pressed': String(this.S.movFermo), title: this.T('keyP'), onclick: () => this.fermaMovimento() },
      this.ico(this.S.movFermo ? 'play' : 'pausa'), this.h('span', { text: this.T(this.S.movFermo ? 'resumeMotion' : 'pauseMotion') }));
    this.rifai(this.su, [tit, filtri, cercaBox, scambio, mov, this.otto.rigaBarra()]);
    this.radice.style.setProperty('--gx-su-h', `${Math.round(this.su.offsetHeight + 18)}px`);
  }
  fermaMovimento(): void { this.S.movFermo = !this.S.movFermo; this.ciclo.impostaFermo(this.S.movFermo); this.radice.classList.toggle('gx-fermo', this.S.movFermo); this.rendiSu(); this.annuncia(this.T(this.S.movFermo ? 'motionPaused' : 'motionResumed')); }
  private risultati(q: string, box: HTMLElement): void {
    const l = cerca(this.mappa.modello, q, this.t);
    if (!q.trim()) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;
    box.replaceChildren(...(l.length ? l.map((r, i) => this.h('button', { type: 'button', role: 'option', 'data-gx': `ris-${i}`, 'aria-selected': 'false',
      onclick: () => { box.hidden = true; this.scegli({ k: r.k, id: r.id }); } }, this.h('b', { text: r.nome }), this.h('small', { text: r.dove })))
      : [this.h('p', { class: 'gx-niente', text: this.T('noMatch', { q: q.trim() }) })]));
  }
  private tastiRicerca(e: KeyboardEvent, input: HTMLInputElement, box: HTMLElement): void {
    const voci = [...box.querySelectorAll<HTMLButtonElement>('[role=option]')];
    if (e.key === 'ArrowDown' && voci.length) { e.preventDefault(); voci[0]!.focus(); }
    else if (e.key === 'Enter' && voci.length) { e.preventDefault(); voci[0]!.click(); input.value = ''; }
    else if (e.key === 'Escape' && (input.value || !box.hidden)) { e.preventDefault(); e.stopPropagation(); input.value = ''; box.hidden = true; }
  }
  cambiaVista(v: 'mappa' | 'elenco'): void {
    this.S.vista = v; this.rendiSu(); this.rendiElenco(); this.rendiCoda(); this.otto.aggiornaMini();
    if (v === 'elenco') this.doc.defaultView?.requestAnimationFrame(() => this.elenco.querySelector<HTMLElement>('[role=treeitem][tabindex="0"]')?.focus()); else this.tela.focus();
  }

  /* ---------- la coda «Ti serve» ---------- */
  rendiCoda(): void {
    const m = this.mappa.modello; const ora = Date.now();
    if (!m || !m.sistemi.length || (this.S.sel && this.S.vista === 'mappa')) { this.rifai(this.coda, []); return; }
    const lista = m.tiServe.filter((c) => !this.passaCorpo() || this.passaCorpo()!(c));
    const nomeSis = (c: CorpoGalaxy): string => this.mappa.sistemaDi(c.id)?.nome ?? this.T('freeChats');
    const sez = this.h('section', { class: 'gx-coda gx-vetro', 'aria-labelledby': 'gx-coda-tit' },
      this.h('header', null, this.segno('serve'), this.h('h2', { id: 'gx-coda-tit' }, `${this.T('queueTitle')} `, this.h('span', { class: 'gx-p-serve', text: String(lista.length) }))),
      lista.length ? this.h('ol', null, ...lista.map((c) => this.h('li', null, this.h('div', { class: 'gx-voce' }, this.segno('serve', 18),
        this.h('button', { class: 'gx-nome', type: 'button', 'data-gx': `coda-n-${c.id}`, onclick: () => this.scegli({ k: 'pianeta', id: c.id }) }, c.titolo),
        this.h('div', { class: 'gx-mot' }, this.h('b', { text: `${breveMotivo(this.t, c.motivo)}${testoMotivo(this.t, c.motivo) ? ': ' : ''}` }), testoMotivo(this.t, c.motivo)),
        this.h('div', { class: 'gx-meta', text: c.da === null ? nomeSis(c) : `${nomeSis(c)}, ${this.T('sinceT', { t: durata(ora - c.da) })}` }),
        this.h('button', { class: 'gx-btn gx-serve', type: 'button', 'data-gx': `coda-p-${c.id}`, onclick: () => this.porte.portami(c.sessione) }, this.T('takeMe'))))))
        : this.h('p', { class: 'gx-coda-vuota', text: this.T('queueEmpty') }));
    this.rifai(this.coda, [sez]);
  }

  /* ---------- la barra in basso ---------- */
  rendiGiu(): void {
    const liv = livelloDi(this.mappa.camera.z); const v = Math.round(this.S.indietro); const quando = v > 0 ? this.S.notaStoria ?? this.T('agoT', { t: `${v} min` }) : this.T('now');
    const out = this.h('output', { class: 'gx-quando', text: this.otto.testoQuando() ?? quando });
    const cur = this.h('div', { class: 'gx-cursore', role: 'slider', tabindex: '0', 'data-gx': 'indietro', 'aria-label': this.T('lookBack'), 'aria-valuemin': '-60', 'aria-valuemax': '0',
      'aria-valuenow': String(-v), 'aria-valuetext': this.otto.testoQuando() ?? quando, style: `--k:${(60 - v) / 60}` }, this.h('span', { class: 'gx-binario' }, this.h('span', { class: 'gx-pieno' })), this.h('span', { class: 'gx-pomo' }));
    const metti = (min: number): void => { this.S.replay = false; this.S.indietro = Math.max(0, Math.min(60, min)); this.dopoIndietro(); };
    cur.addEventListener('keydown', (e) => {
      const passo = ({ ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1, PageDown: 10, PageUp: -10 } as Record<string, number>)[e.key];
      if (passo !== undefined) { e.preventDefault(); metti(Math.round(this.S.indietro) + passo); } else if (e.key === 'Home') { e.preventDefault(); metti(60); } else if (e.key === 'End') { e.preventDefault(); metti(0); }
    });
    const daX = (e: PointerEvent): void => { const r = cur.getBoundingClientRect(); const k = Math.max(0, Math.min(1, (e.clientX - r.left - 12) / Math.max(1, r.width - 24))); metti(Math.round(60 - k * 60)); };
    cur.addEventListener('pointerdown', (e) => { cur.setPointerCapture?.(e.pointerId); cur.focus(); daX(e); const mv = (ev: PointerEvent): void => daX(ev); const fine = (): void => { cur.removeEventListener('pointermove', mv); cur.removeEventListener('pointerup', fine); }; cur.addEventListener('pointermove', mv); cur.addEventListener('pointerup', fine); });
    const ind = this.h('div', { class: 'gx-indietro gx-vetro' },
      this.h('button', { class: 'gx-tondo', type: 'button', 'data-gx': 'replay', title: this.T(this.S.replay ? 'pause' : 'replay'), onclick: () => { if (this.S.replay) this.S.replay = false; else { this.S.replay = true; if (this.S.indietro <= 0) this.S.indietro = 60; this.dopoIndietro(); } this.ciclo.sveglia(); this.rendiGiu(); } },
        this.ico(this.S.replay ? 'pausa' : 'play'), this.h('span', { text: this.T(this.S.replay ? 'pause' : 'replay') })), this.h('label', { text: this.T('lookBack') }), cur, out);
    const zoom = this.h('div', { class: 'gx-zoom gx-vetro', role: 'group', 'aria-label': 'Zoom' },
      this.h('button', { type: 'button', 'data-gx': 'z-meno', 'aria-label': this.T('zoomOut'), onclick: () => this.zoomDi(1 / 1.4) }, '−'),
      this.h('span', { class: 'gx-livello', text: this.T(liv === 'galassia' ? 'zGalaxy' : liv === 'progetto' ? 'zProject' : 'zSession') }),
      this.h('button', { type: 'button', 'data-gx': 'z-piu', 'aria-label': this.T('zoomIn'), onclick: () => this.zoomDi(1.4) }, '+'));
    const tondo = (k: string, icona: string, testo: string, f: () => void, premuto?: boolean): HTMLButtonElement =>
      this.h('button', { class: 'gx-tondo', type: 'button', 'data-gx': k, title: testo, 'aria-pressed': premuto === undefined ? null : String(premuto), onclick: f }, this.ico(icona), this.h('span', { text: testo }));
    this.rifai(this.giu, [ind, zoom, tondo('tutto', 'tutto', this.T('wholeGalaxy'), () => this.tuttaLaGalassia()),
      tondo('legenda', 'info', this.T('howToRead'), () => this.apriFoglio('legenda'), this.S.foglio === 'legenda'),
      tondo('tasti', 'tastiera', this.T('keys'), () => this.apriFoglio('tasti'), this.S.foglio === 'tasti'), this.otto.angolo()]);
    this.otto.agganciaGiu(ind);
    this.radice.style.setProperty('--gx-giu-h', `${Math.round(this.giu.offsetHeight + 18)}px`);
  }
  aggiornaZoom(): void { const s = this.giu.querySelector('.gx-livello'); if (s) { const liv = livelloDi(this.mappa.camera.z); s.textContent = this.T(liv === 'galassia' ? 'zGalaxy' : liv === 'progetto' ? 'zProject' : 'zSession'); } }
  zoomDi(k: number, x = this.W / 2, y = this.H / 2): void {
    const c = this.mappa.camera; const z = Math.max(ZOOM.min, Math.min(ZOOM.max, c.z * k)); const [wx, wy] = this.mappa.aMondo(x, y, this.W, this.H);
    this.vola({ x: wx - (x - this.W / 2) / z, y: wy - (y - this.H / 2) / z, z }, true);
  }
  tuttaLaGalassia(): void { this.chiudiPannello(false); this.vola(this.mappa.tutto(this.area(), this.W, this.H)); }
  dopoIndietro(): void {
    /* interruttore unico (giudice v3308): senza storia lo si dice a vista e alla regione viva, mai in silenzio */
    const manca = (k: string): void => { this.storia = null; this.S.notaStoria = this.T(k); this.annuncia(this.S.notaStoria); this.dopoIndietro(); };
    if (this.S.indietro > 0 && !this.storiaChiesta) {
      this.storiaChiesta = true;
      void this.porte.storia(60).then((s) => {
        if (s === 'spenta') manca('historyOff'); else if (!s) manca('historyMissing');
        /* L10-A: la storia c'è ma nell'ultima ora non è cambiato niente (accesa dalle Labs, nessun dato ancora): lo si dice, la mappa resta com'è */
        else if (!s.sessioni?.length) { this.storia = s; this.S.notaStoria = this.T('historyEmpty'); this.annuncia(this.S.notaStoria); this.dopoIndietro(); }
        else { this.storia = s; this.S.notaStoria = null; this.dopoIndietro(); }
      })
        .catch(() => manca('historyMissing'));
    }
    if (this.S.indietro <= 0) { this.storiaChiesta = false; this.storia = null; this.S.notaStoria = null; }
    this.mappa.allora = this.S.indietro > 0 && this.storia ? statiAllora(this.storia, Date.now() - this.S.indietro * MIN_MS) : null;
    if (this.S.indietro > 0) this.otto.esciGiorni(true);
    const o = this.giu.querySelector('.gx-quando'); const v = Math.round(this.S.indietro); const testo = v > 0 ? this.S.notaStoria ?? this.T('agoT', { t: `${v} min` }) : this.T('now');
    if (o) o.textContent = testo; const c = this.giu.querySelector<HTMLElement>('.gx-cursore');
    if (c) { c.setAttribute('aria-valuenow', String(-v)); c.setAttribute('aria-valuetext', testo); c.style.setProperty('--k', String((60 - v) / 60)); }
    this.rendiSu(); this.rendiCoda(); this.pannello.rendi(); this.ridisegna(true);
  }

  /* ---------- i fogli «Come si legge» e «Tasti» ---------- */
  apriFoglio(k: 'legenda' | 'tasti'): void {
    this.S.foglio = this.S.foglio === k ? null : k; if (this.S.foglio) this.pila.apri({ nome: 'foglio', chiudi: () => { this.S.foglio = null; this.rendiFoglio(); this.rendiGiu(); } }); else this.pila.togli('foglio');
    this.rendiFoglio(); this.rendiGiu();
  }
  rendiFoglio(): void {
    if (!this.S.foglio) { this.rifai(this.foglio, []); return; }
    if (this.S.foglio === 'legenda') {
      const stati: StatoGalaxy[] = ['serve', 'errore', 'lavoro', 'agenti', 'muta', 'pausa', 'interrotta', 'fermata', 'nuova', 'finita', 'arrivo'];
      this.rifai(this.foglio, [this.h('section', { class: 'gx-foglio gx-vetro', 'aria-label': this.T('howToRead') }, this.h('h2', { text: this.T('howToRead') }),
        this.h('dl', null, ...stati.flatMap((k) => [this.h('dt', null, this.segno(k, 22)), this.h('dd', null, this.h('b', { class: `gx-p-${k}`, text: this.T(`st${k[0]!.toUpperCase()}${k.slice(1)}`) }), this.h('small', { text: this.T(`ds${k[0]!.toUpperCase()}${k.slice(1)}`) }))])),
        this.h('p', { class: 'gx-nota', text: this.T('legendLine') }))]);
      return;
    }
    const righe: [string[], string][] = [[['←', '↑', '→', '↓'], 'kArrows'], [['Enter'], 'kEnter'], [[this.T('keySpace')], 'kSpace'], [['Esc'], 'kEsc'], [['N'], 'kN'], [['+', '−', '0'], 'kZoom'], [['/'], 'kSearch'], [['L'], 'kL'], [['P'], 'kP'],
      [[this.T('shift'), 'F10'], 'keyMenu'], [['M'], 'keyM'], [['W'], 'keyW'], [['?'], 'kHelp']];
    this.rifai(this.foglio, [this.h('section', { class: 'gx-foglio gx-vetro', 'aria-label': this.T('keyboard') }, this.h('h2', { text: this.T('keyboard') }),
      this.h('table', null, this.h('tbody', null, ...righe.map(([k, d]) => this.h('tr', null, this.h('td', null, ...k.map((x) => this.h('kbd', { text: x }))), this.h('td', { text: this.T(d) }))))),
      this.h('p', { class: 'gx-nota', text: this.T('kList') }))]);
  }

  /* ---------- vuoto ed errore ---------- */
  rendiVuoto(): void {
    if (this.S.errore !== null) {
      this.rifai(this.vuoto, [this.h('div', { class: 'gx-vuoto' }, this.h('div', { class: 'gx-vetro' }, this.h('h2', { text: this.T('errorTitle') }), this.h('p', { text: this.T('errorBody', { e: this.S.errore }) }),
        this.h('div', { class: 'gx-az' }, this.h('button', { class: 'gx-btn gx-pr', type: 'button', 'data-gx': 'riprova', onclick: () => this.aggiorna() }, this.T('retry')))))]); return;
    }
    if (!this.mappa.haDati) {
      this.rifai(this.vuoto, [this.h('div', { class: 'gx-vuoto' }, this.h('div', null, this.h('h2', { text: this.T('emptyTitle') }), this.h('p', { text: this.T('emptyBody') }),
        this.h('div', { class: 'gx-az' }, this.h('button', { class: 'gx-btn gx-pr', type: 'button', 'data-gx': 'vuoto-nuova', onclick: () => this.porte.apriFinestra(null) }, this.T('emptyStart')))))]); return;
    }
    this.rifai(this.vuoto, []);
  }

  /* ---------- l'elenco completo: albero APG ---------- */
  rendiElenco(): void {
    if (this.S.vista !== 'elenco') { this.rifai(this.elenco, []); return; }
    const ora = Date.now(); let primo = true; const passa = this.passaCorpo();
    const voce = (id: string, livello: number, contenuto: Node, figli: Node[] | null): HTMLLIElement => {
      const li = this.h('li', { role: 'treeitem', 'aria-level': String(livello), 'data-id': id, tabindex: primo ? '0' : '-1', 'aria-selected': 'false', 'aria-expanded': figli ? 'true' : null }, contenuto, figli ? this.h('ul', { role: 'group' }, ...figli) : null);
      primo = false; return li;
    };
    const gruppi = (this.mappa.modello?.sistemi ?? []).map((s) => ({ s, corpi: s.corpi.filter((c) => (!passa || passa(c)) && nelFiltro(this.mappa.statoDi(c), this.S.filtro)) })).filter((g) => g.corpi.length);
    const albero = this.h('ul', { class: 'gx-albero', role: 'tree', 'aria-label': this.T('list') }, ...gruppi.map(({ s, corpi }) => voce(`s:${s.chiave}`, 1,
      this.h('div', { class: 'gx-tr' }, this.h('span'), this.h('b', { text: s.nome ?? this.T('freeChats') }), this.h('small', { text: String(corpi.length) })),
      corpi.map((c) => voce(`c:${c.id}`, 2, this.h('div', { class: 'gx-tr' }, this.segno(this.mappa.statoDi(c)), this.h('b', { text: c.titolo }), this.h('small', { class: `gx-p-${this.mappa.statoDi(c)}`, text: this.mappa.frase(this.t, c.id, ora) })), null)))));
    albero.addEventListener('keydown', (e) => this.tastiAlbero(e, albero));
    albero.addEventListener('click', (e) => { const li = (e.target as HTMLElement).closest<HTMLElement>('[role=treeitem]'); if (li) this.attivaVoce(li); });
    this.rifai(this.elenco, [this.h('section', { class: 'gx-elenco gx-vetro' }, albero)]);
  }
  private attivaVoce(li: HTMLElement): void {
    const id = li.dataset.id ?? ''; if (id.startsWith('c:')) { this.S.vista = 'mappa'; this.rendiElenco(); this.rendiSu(); this.scegli({ k: 'pianeta', id: id.slice(2) }); }
    else if (id.startsWith('s:')) { this.S.vista = 'mappa'; this.rendiElenco(); this.rendiSu(); this.scegli({ k: 'stella', id: id.slice(2) }); }
  }
  private tastiAlbero(e: KeyboardEvent, albero: HTMLElement): void {
    const voci = [...albero.querySelectorAll<HTMLElement>('[role=treeitem]')]; const i = voci.indexOf(this.doc.activeElement as HTMLElement); if (i < 0) return;
    const vai = (j: number): void => { const v = voci[Math.max(0, Math.min(voci.length - 1, j))]; if (!v) return; voci.forEach((x) => { x.tabIndex = -1; }); v.tabIndex = 0; v.focus(); };
    if (e.key === 'ArrowDown') vai(i + 1); else if (e.key === 'ArrowUp') vai(i - 1); else if (e.key === 'Home') vai(0); else if (e.key === 'End') vai(voci.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') this.attivaVoce(voci[i]!);
    else if (e.key.length === 1 && /\S/u.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      /* APG, come il bozzetto (`tastiAlbero`): nell'albero OGNI lettera è la ricerca per iniziale, con 600 ms di memoria e il giro a capo, e resta
         lì: non diventa un tasto della schermata (N, L, P, M, W). Dall'Elenco si torna alla mappa con Esc (revisione L7, ROSSO 1). */
      const ora = this.doc.defaultView?.performance.now() ?? Date.now();
      this.cercaIniziale = (ora - this.cercaTempo < 600 ? this.cercaIniziale : '') + e.key.toLocaleLowerCase(); this.cercaTempo = ora;
      const dopo = [...voci.slice(i + 1), ...voci.slice(0, i + 1)];
      const x = dopo.find((v) => (v.querySelector('b')?.textContent ?? '').toLocaleLowerCase().startsWith(this.cercaIniziale));
      if (x) vai(voci.indexOf(x));
    }
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  private cercaIniziale = '';
  private cercaTempo = Number.NEGATIVE_INFINITY;

  /* ---------- scelta, pannello, menu ---------- */
  scegli(sel: Sel | null): void {
    /* cura 6, G5-2: un ALTRO corpo scelto mentre un Avvia aspetta (cartella, fiducia) è un'interruzione, come chiudere il pannello (g1) */
    const prima = this.S.sel; if (prima && (sel?.k !== prima.k || sel.id !== prima.id)) this.pannello.interrompi();
    this.chiudiMenu(false); this.S.sel = sel; this.pannello.rendi(); this.rendiCoda(); this.ridisegna();
    if (sel) this.pila.apri({ nome: 'pannello', chiudi: () => this.chiudiPannello() }); else this.pila.togli('pannello');
    const A = this.area();
    if (sel?.k === 'stella') { const c = this.mappa.suSistema(sel.id, A, this.W, this.H); if (c) this.vola(c); }
    else if (sel?.k === 'pianeta') { const c = this.camSuCorpo(sel.id, A); if (c) this.vola(c); }
    this.doc.defaultView?.requestAnimationFrame(() => this.pan.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }));
  }
  /** G-e: la camera che porta un pianeta a vista, col suo posto calcolato allo zoom di arrivo (scena.ts `suCorpo`). */
  camSuCorpo(id: string, A = this.area()): Camera | null { return this.mappa.suCorpo(id, A, this.W, this.H, this.ciclo.tMoto, this.disegnoOra() === 'rich', this.passaCorpo()); }
  chiudiPannello(fuoco = true): void {
    this.pannello.interrompi(); /* g1 (cura 5): un Avvia ancora in attesa non parte dietro il pannello chiuso */
    this.pila.togli('pannello'); this.S.sel = null; this.pannello.rendi(); this.rendiCoda(); this.ridisegna(); if (fuoco) this.tela.focus();
  }
  private menuDa: HTMLElement | null = null;
  /** Un menu APG (Menu Button): frecce, Home, Fine, Esc che torna a chi l'ha aperto, Tab che chiude (bozzetto `apriMenu` :1375). */
  apriMenu(voci: readonly Voce[], x: number, y: number, da: HTMLElement | null, titolo: string): HTMLElement | null {
    this.chiudiMenu(false); if (!voci.length) return null;
    const m = this.h('div', { class: 'gx-menu gx-vetro', role: 'menu', 'aria-label': titolo },
      ...voci.map((v, i) => this.h('button', { type: 'button', role: 'menuitem', tabindex: i ? '-1' : '0', 'data-gx': `menu-${v.k}`, class: v.cl ?? null, onclick: () => { this.chiudiMenu(false); v.f(); } }, v.t)));
    m.addEventListener('keydown', (e) => {
      const b = [...m.querySelectorAll<HTMLElement>('[role=menuitem]')]; const i = b.indexOf(this.doc.activeElement as HTMLElement); const k = e.key;
      if (k === 'ArrowDown') b[(i + 1) % b.length]!.focus(); else if (k === 'ArrowUp') b[(i - 1 + b.length) % b.length]!.focus(); else if (k === 'Home') b[0]!.focus(); else if (k === 'End') b[b.length - 1]!.focus();
      else if (k === 'Escape') { this.pila.esc(); } else if (k === 'Tab') this.chiudiMenu(true); else return;
      e.preventDefault(); e.stopPropagation();
    });
    m.addEventListener('contextmenu', (e) => e.preventDefault());
    this.radice.append(m); const bw = this.radice.clientWidth, bh = this.radice.clientHeight;
    m.style.left = `${Math.max(8, Math.min(bw - m.offsetWidth - 8, x))}px`; m.style.top = `${Math.max(8, Math.min(bh - m.offsetHeight - 8, y))}px`;
    this.menuDa = da; this.pila.apri({ nome: 'menu', chiudi: () => this.chiudiMenu(true) }); m.querySelector<HTMLElement>('button')?.focus();
    return m;
  }
  /** Il menu sopra un pulsante (le scelte della casella, il ⋯ di Guarda indietro). */
  menuSopra(voci: readonly Voce[], b: HTMLElement, titolo: string): void {
    const m = this.apriMenu(voci, 0, 0, b, titolo); if (!m) return; const r = b.getBoundingClientRect(); const q = this.radice.getBoundingClientRect();
    const y = r.top - q.top - m.offsetHeight - 6; m.style.top = `${Math.round(y > 8 ? y : Math.min(q.height - m.offsetHeight - 8, r.bottom - q.top + 6))}px`;
    m.style.left = `${Math.round(Math.max(8, Math.min(q.width - m.offsetWidth - 8, r.left - q.left)))}px`;
  }
  chiudiMenu(ridai = true): boolean {
    const m = this.radice.querySelector('.gx-menu'); this.pila.togli('menu'); if (!m) return false; m.remove();
    if (ridai && this.menuDa?.isConnected) this.menuDa.focus(); this.menuDa = null; return true;
  }
  get menuAperto(): boolean { return Boolean(this.radice.querySelector('.gx-menu')); }

  /* ---------- puntatore e tastiera ---------- */
  private ascolta(vista: Window): void {
    const sig = { signal: this.via.signal };
    if (typeof globalThis.ResizeObserver === 'function') { const ro = new globalThis.ResizeObserver(() => { if (this.visibile) this.misura(); }); ro.observe(this.radice); this.ro = ro; }
    this.doc.addEventListener('visibilitychange', () => { if (this.doc.hidden) this.sonda?.azzera(); /* L8: una pagina nascosta non misura il PC */ this.ciclo.impostaNascosta(this.doc.hidden || !this.visibile); }, sig);
    vista.addEventListener('blur', () => this.ciclo.impostaFuoco(false), sig); vista.addEventListener('focus', () => this.ciclo.impostaFuoco(true), sig);
    /* cura 17/12 (prova da utente, difetto 8): il moto ridotto del sistema o «Riduci movimento» di TALOS arriva al ciclo all'avvio e a ogni cambio */
    seguiMotoRidotto(() => this.calma, (m) => { this.ciclo.impostaMovimento(m); this.radice.classList.toggle('gx-ridotto', m === 'ridotto'); }, [
      (f) => vista.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', f, sig),
      (f) => { const MO = (vista as unknown as { MutationObserver?: typeof MutationObserver }).MutationObserver; const corpo = this.doc.body; if (!MO || !corpo) return;
        const mo = new MO(f); mo.observe(corpo, { attributes: true, attributeFilter: ['class'] }); this.via.signal.addEventListener('abort', () => mo.disconnect()); },
    ]);
    const t = this.tela; const pos = (e: MouseEvent): [number, number] => { const r = t.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    t.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; this.trascina = { x: e.clientX, y: e.clientY, cam: this.mappa.camera, mosso: false }; t.setPointerCapture?.(e.pointerId); }, sig);
    t.addEventListener('pointermove', (e) => {
      const d = this.trascina;
      if (d && (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 4 || d.mosso)) { d.mosso = true; this.mappa.camera = { ...d.cam, x: d.cam.x - (e.clientX - d.x) / d.cam.z, y: d.cam.y - (e.clientY - d.y) / d.cam.z }; this.otto.mossa(); this.ridisegna(true); return; }
      const [x, y] = pos(e); this.puntatore = [x, y]; const b = bersaglioIn(this.bersagli, x, y); const id = b ? b.id : null; t.style.cursor = b ? 'pointer' : 'grab';
      if (id !== this.S.sopra) { this.S.sopra = id; this.ridisegna(); } if (!this.S.sbircia) this.mostraPassa(b, x, y); /* Sbircia accesa: la scheda è del fuoco */
    }, sig);
    t.addEventListener('pointerleave', () => { this.puntatore = null; if (!this.S.sbircia) this.passa.hidden = true; if (this.S.sopra) { this.S.sopra = null; this.ridisegna(); } }, sig);
    t.addEventListener('pointerup', (e) => { const d = this.trascina; this.trascina = null; if (d?.mosso) return; const [x, y] = pos(e); this.clic(bersaglioIn(this.bersagli, x, y)); }, sig);
    t.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = pos(e); this.zoomDi(e.deltaY < 0 ? 1.12 : 1 / 1.12, x, y); }, { ...sig, passive: false });
    t.addEventListener('contextmenu', (e) => { e.preventDefault(); const [x, y] = pos(e); this.menuSu(bersaglioIn(this.bersagli, x, y), x, y); }, sig);
    t.addEventListener('keydown', (e) => this.tastiTela(e), sig);
    for (const tipo of ['focus', 'blur'] as const) t.addEventListener(tipo, () => this.ridisegna(), sig); /* L7 (2): l'anello segue il fuoco */
    t.addEventListener('blur', () => this.sbirciaSu(false), sig); /* A3: la scheda di Sbircia è del fuoco sulla mappa: il fuoco esce, lei si chiude */
    this.radice.addEventListener('keydown', (e) => this.tastiRadice(e), sig);
    /* un pezzo tolto (il foglio, una carta, un menu) lascia il fuoco sul corpo della pagina: a Galaxy aperta Esc vale lo stesso (gli altri tasti restano della mappa) */
    this.doc.addEventListener('keydown', (e) => {
      const a = this.doc.activeElement; if (e.key !== 'Escape' || !this.visibile || !this.radice.isConnected || (a && a !== this.doc.body && a !== this.doc.documentElement)) return;
      this.tastiRadice(e);
    }, sig);
    this.doc.addEventListener('pointerdown', (e) => { const m = this.radice.querySelector('.gx-menu'); if (m && !m.contains(e.target as Node)) this.chiudiMenu(false); }, { ...sig, capture: true });
  }
  /** Difetto 2 del 18/12: la scheda del passaggio è del corpo SOTTO il puntatore; se la camera lo ha portato via (clic, Esc, «0», zoom da tasti), via anche lei. */
  private seguiPassa(): void {
    if (this.S.sbircia || this.passa.hidden) return;
    const p = this.puntatore; const sotto = p ? bersaglioIn(this.bersagli, p[0], p[1]) : null;
    if (passaDaTogliere(this.passaDi, sotto)) { this.passa.hidden = true; this.passaDi = ''; }
  }
  /** La scheda di passaggio (bozzetto `mostraPassa` :3400-3406): il pianeta col suo stato, il sole coi conti, la cintura, la cometa. */
  private mostraPassa(b: Bersaglio | null, x: number, y: number): void {
    if (!b || !this.scriviPassa(b)) { this.passa.hidden = true; this.passaDi = ''; return; }
    this.passa.hidden = false; this.mettiPassa(x, y);
  }
  /** Mette la scheda al suo posto (postoPassa): misura la scheda vera e la tiene dentro l area fra le barre. */
  private mettiPassa(x: number, y: number): void {
    const p = this.passa; const P = postoPassa(x, y, p.offsetWidth, p.offsetHeight, this.W, this.H, this.area());
    const l = `${P.left}px`, t = `${P.top}px`, a = Number.isFinite(P.alta) ? `${Math.round(P.alta)}px` : '';
    if (p.style.left !== l) p.style.left = l; if (p.style.top !== t) p.style.top = t; if (p.style.maxHeight !== a) p.style.maxHeight = a;
  }
  private scriviPassa(b: Bersaglio): boolean {
    const T = this.T.bind(this); let pezzi: Node[] | null = null;
    if (b.k === 'pianeta') {
      const c = this.mappa.corpo(b.id); if (!c) return false; const st = this.mappa.statoDi(c);
      pezzi = [this.h('b', { text: c.titolo }), this.h('span', { class: `gx-st gx-p-${st}` }, this.segno(st), this.mappa.frase(this.t, c.id, Date.now())),
        ...(st === 'serve' && testoMotivo(this.t, c.motivo) ? [this.h('small', { text: testoMotivo(this.t, c.motivo) })] : [])];
    } else if (b.k === 'stella') {
      const s = this.mappa.sistema(b.id); if (!s) return false; const n = this.sessioniDi(s); const conti = riassuntoSistema(this.t, s, s.corpi);
      pezzi = [this.h('b', { text: s.nome ?? T('freeChats') }), this.h('small', { text: conti === n ? n : `${n}. ${conti}` })];
    } else if (b.k === 'cintura') {
      const s = this.mappa.sistema(b.id); if (!s) return false;
      pezzi = [this.h('b', { text: T('moreDone', { n: this.finiteDi(s) }) }), this.h('small', { text: T('clickSeeAll') })];
    } else if (b.k === 'cometa') {
      const c = this.comete.get(b.id); if (!c) return false;
      pezzi = [this.h('b', { text: c.nome }), this.h('span', { class: 'gx-st gx-p-arrivo' }, this.segno('arrivo' as StatoGalaxy), c.frase)];
    }
    if (!pezzi) return false; this.passa.replaceChildren(...pezzi); this.passaDi = `${b.k}:${b.id}`; this.passaAlle = Date.now(); return true;
  }
  private sessioniDi(s: SistemaGalaxy): string { return s.corpi.length === 1 ? this.T('sessionsOne') : this.T('sessionsMany', { n: s.corpi.length }); }
  private finiteDi(s: SistemaGalaxy): number { return s.corpi.filter((c) => c.stato === 'finita').length; }
  /** L10-A (A3): Spazio sbircia il corpo col fuoco (bozzetto `tastiTela` :3423, `G.peek`): la scheda resta mentre le frecce muovono il fuoco;
   *  un altro Spazio, Esc (è un livello della pila) o il fuoco che lascia la mappa la chiudono. */
  private sbirciaSu(su: boolean): void {
    if (su === this.S.sbircia) return; this.S.sbircia = su;
    if (su) { this.pila.apri({ nome: 'sbircia', chiudi: () => { this.S.sbircia = false; this.passa.hidden = true; this.passaDi = ''; } }); this.passaDi = ''; this.mostraSbircia(); }
    else { this.pila.togli('sbircia'); this.passa.hidden = true; this.passaDi = ''; }
  }
  /** La scheda del fuoco: il contenuto si rifà quando il fuoco cambia (o ogni secondo, le durate), il posto segue il corpo a ogni fotogramma. */
  private mostraSbircia(): void {
    const f = this.fuocoOra(); if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.y)) { this.passa.hidden = true; return; }
    if (this.passaDi !== `${f.k}:${f.id}` || Date.now() - this.passaAlle > 1000) { this.mostraPassa(f, f.x, f.y); return; }
    this.passa.hidden = false; this.mettiPassa(f.x, f.y);
  }
  private clic(b: Bersaglio | null): void {
    this.tela.focus({ preventScroll: true });
    if (!b) { if (this.S.sel) this.chiudiPannello(); return; }
    if (b.k === 'pianeta') this.scegli({ k: 'pianeta', id: b.id }); else if (b.k === 'stella' || b.k === 'cintura') this.scegli({ k: 'stella', id: b.id });
    else if (b.k === 'cometa') { /* bozzetto `attiva` :3399: la cometa non ha una pagina, si sbircia */ const era = this.S.fuoco?.k === 'cometa' && this.S.fuoco.id === b.id;
      this.S.fuoco = b; this.sbirciaSu(!(era && this.S.sbircia)); if (this.S.sbircia) this.mostraSbircia(); }
  }
  /** Il tasto destro (e Maiusc+F10, e il tasto Menu): sul corpo il suo menu, tutte le voci; sul vuoto il menu del cielo. */
  menuSu(b: Bersaglio | null, x: number, y: number): void {
    if (!b) { this.otto.menuCielo(x, y, this.tela, true); return; }
    if (b.k === 'pianeta') { const c = this.mappa.corpo(b.id); if (c) this.apriMenu(this.pannello.azioniSessione(c), x, y, this.tela, c.titolo); }
    else if (b.k === 'stella') { const s = this.mappa.sistema(b.id); if (s) this.apriMenu(this.pannello.azioniStella(s), x, y, this.tela, s.nome ?? this.T('freeChats')); }
    else if (b.k === 'cintura') { const s = this.mappa.sistema(b.id); if (s) this.apriMenu(this.otto.vociCintura(s), x, y, this.tela, this.T('moreDone', { n: this.finiteDi(s) })); }
  }
  /** L7 (1): il giro dei corpi per ← e →, ogni corpo disegnato una volta (tastiera.ts `giroTastiera`): i sistemi nel loro ordine fisso. */
  giro(): Bersaglio[] {
    /* i corpi visti a questo livello e ora fuori vista (la camera ha seguito il fuoco) restano nel giro senza posto: il giro non si accorcia */
    const ora = new Set(this.bersagli.map((b) => `${b.k}:${b.id}`));
    const fuori = [...this.ricordati.entries()].filter(([k, b]) => !ora.has(k) && (b.k === 'pianeta' ? this.mappa.corpo(b.id) : b.k === 'cometa' ? this.comete.has(b.id) : this.mappa.sistema(b.id)))
      .map(([, b]) => ({ ...b, x: NaN, y: NaN }));
    return giroTastiera([...this.bersagli, ...fuori], this.mappa.modello?.sistemi ?? []);
  }
  /** Ricorda i corpi disegnati finché non cambiano livello, filtro o aspetto: sono il giro anche quando la camera li porta fuori vista. */
  private ricorda(): void {
    const chiave = `${livelloDi(this.mappa.camera.z)}|${this.S.filtro}|${this.disegnoOra()}`; /* L8: il disegno vero, anche quando «Automatico» passa a Minimal dopo la sonda */
    if (chiave !== this.ricordo) { this.ricordati.clear(); this.ricordo = chiave; }
    for (const b of this.bersagli) if (RAGGIUNGIBILI.has(b.k)) this.ricordati.set(`${b.k}:${b.id}`, b);
  }
  private tastiTela(e: KeyboardEvent): void {
    const k = e.key;
    if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) {
      e.preventDefault(); const f = this.fuocoOra();
      if (!f) { const [x, y] = this.otto.puntoVuoto(); this.menuSu(null, x, y); } else this.menuSu(f, f.x, f.y); return;
    }
    if (k === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault(); const prossimo = passoFreccia(this.giro(), this.S.fuoco, k); if (!prossimo) return;
      if (!this.S.fuoco || prossimo.k !== this.S.fuoco.k || prossimo.id !== this.S.fuoco.id) { this.S.nomeChiuso = false; this.spinteNome = 0; }
      this.S.fuoco = prossimo; this.annunciaFuoco(); this.portaAVista(prossimo); if (this.S.sbircia) this.mostraSbircia(); this.ridisegna();
      return;
    }
    if (k === 'Enter' && this.S.fuoco) { e.preventDefault(); this.clic(this.fuocoOra() ?? this.S.fuoco); return; }
    if (k === ' ' && this.S.fuoco && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); this.sbirciaSu(!this.S.sbircia); }
  }
  /** Il corpo col fuoco com'è disegnato adesso (i pianeti girano, la camera si muove): il posto dell'ultimo fotogramma. */
  private fuocoOra(): Bersaglio | null { const f = this.S.fuoco; return f ? this.bersagli.find((b) => b.k === f.k && b.id === f.id) ?? f : null; }
  /** L7 (2), WCAG 2.4.11: il corpo col fuoco sotto il pannello, sotto le barre o sul bordo fa spostare la camera di quanto basta. */
  private portaAVista(b: Bersaglio): void {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) { /* fuori vista: la camera va sul suo sistema, poi il fotogramma dopo rifinisce */
      const chiave = b.k === 'pianeta' ? this.mappa.sistemaDi(b.id)?.chiave : b.k === 'cometa' ? undefined : b.id; /* una cometa fuori vista non ha un sistema */ const p = chiave ? this.mappa.posti.get(chiave) : undefined; if (!p) return;
      this.daRifinire = true; this.vola(centra(p.x, p.y, this.mappa.camera.z, this.area(), this.W, this.H)); return;
    }
    const [dx0, dy0] = daSpostare(b.x, b.y, this.area()); this.sposta(b, dx0, dy0);
  }
  /** Sposta la camera perché il corpo si muova di [dx, dy] sullo schermo, e non finisca sotto la minimappa accesa. */
  private sposta(b: Bersaglio, dx0: number, dy0: number): void {
    const A = this.area(); const r = this.radice.getBoundingClientRect();
    const sopra = [...this.radice.querySelectorAll('.gx-mini.gx-mini-acceso')].map((e) => { const q = e.getBoundingClientRect(); return [q.left - r.left, q.top - r.top, q.width, q.height]; });
    const [ex, ey] = fuoriDaiRiquadri(b.x + dx0, b.y + dy0, sopra, A); const dx = dx0 + ex, dy = dy0 + ey; if (!dx && !dy) return;
    const c = this.mappa.camera; this.vola({ x: c.x - dx / c.z, y: c.y - dy / c.z, z: c.z });
  }
  /** L7 (4): il nome del pianeta col fuoco non ha trovato posto (corpo sul bordo, fra il bordo e la coda o la minimappa): il corpo va verso il
   *  centro dell'area, al più due volte per fuoco, finché il nome ci sta. */
  private spingiPerIlNome(b: Bersaglio): void {
    if (this.spinteNome >= 2) return; this.spinteNome += 1;
    const A = this.area(); const tra = (v: number, m: number): number => Math.max(-m, Math.min(m, v));
    this.sposta(b, tra((A.x0 + A.x1) / 2 - b.x, 220), tra((A.y0 + A.y1) / 2 - b.y, 140));
  }
  private annunciaFuoco(): void {
    const f = this.S.fuoco; if (!f) return;
    if (f.k === 'pianeta') { const c = this.mappa.corpo(f.id); if (c) this.annuncia(`${c.titolo}. ${this.mappa.frase(this.t, c.id, Date.now())}`); return; }
    if (f.k === 'cometa') { const c = this.comete.get(f.id); if (c) this.annuncia(`${c.nome}. ${c.frase}`); return; }
    /* L10-A (A5), bozzetto `annunciaFuoco` :3414: il sole dice che è un progetto e quante sessioni; la cintura dice che è la cintura delle finite */
    const s = this.mappa.sistema(f.id); if (!s) return; const p = s.nome ?? this.T('freeChats');
    this.annuncia(f.k === 'cintura' ? this.T('beltAnnounce', { p, n: this.finiteDi(s) }) : this.T('starAnnounce', { p, s: this.sessioniDi(s) }));
  }
  /** Esc a pila e i tasti della schermata (bozzetto `tastiTela` :3417; lo strato Cielo8 aggiunge M e W). */
  private tastiRadice(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (this.porte.finestraSopra()) return;
      /* dall'Elenco Esc torna alla mappa (bozzetto, tasti della schermata: `cambiaVista('mappa')` dopo pannello e menu). La minimappa fissata
         con M è nella pila ma nell'Elenco non si vede: la Esc fa prima la cosa che si vede, e la minimappa torna con la mappa. */
      if (this.S.vista === 'elenco' && (this.pila.cima === null || this.pila.cima === 'mini')) { e.preventDefault(); e.stopPropagation(); this.cambiaVista('mappa'); return; }
      if (this.pila.esc()) { e.preventDefault(); e.stopPropagation(); return; }
      /* L7 (3), WCAG 1.4.13: la prima Esc chiude il nome del corpo col fuoco e il fuoco resta lì; la seconda fa ciò che faceva prima.
         L10-A (A1): solo se un nome c'è davvero (i pianeti; un sole o una cintura non ne hanno): se no la prima Esc toglie già il fuoco. */
      if (this.doc.activeElement === this.tela && this.S.fuoco && !this.S.nomeChiuso && this.nomeFuocoAVista) { e.preventDefault(); this.S.nomeChiuso = true; this.ridisegna(); return; }
      if (this.doc.activeElement === this.tela && this.S.fuoco) { e.preventDefault(); this.S.fuoco = null; this.S.nomeChiuso = false; this.annuncia(this.T('emptyFocus')); this.ridisegna(); return; }
      if (this.mappa.camera.z >= ZOOM.progetto && this.doc.activeElement === this.tela) { e.preventDefault(); this.tuttaLaGalassia(); }
      return;
    }
    const a = this.doc.activeElement as HTMLElement | null; const scrive = !!a && (/^(INPUT|TEXTAREA|SELECT)$/u.test(a.tagName) || a.isContentEditable);
    if (scrive || e.ctrlKey || e.metaKey || e.altKey || this.porte.finestraSopra()) return;
    const k = e.key;
    if (k === 'n' || k === 'N') this.prossimoServe(); else if (k === 'l' || k === 'L') this.cambiaVista(this.S.vista === 'mappa' ? 'elenco' : 'mappa');
    else if (k === 'p' || k === 'P') this.fermaMovimento(); else if (k === '/') this.su.querySelector<HTMLInputElement>('.gx-cerca input')?.focus();
    else if (k === '?') this.apriFoglio('tasti'); else if (k === '+' || k === '=') this.zoomDi(1.4); else if (k === '-' || k === '−') this.zoomDi(1 / 1.4); else if (k === '0') this.tuttaLaGalassia();
    else if (k === 'm' || k === 'M') this.otto.fissaMini(); else if (k === 'w' || k === 'W') this.porte.apriFinestra(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  }
  prossimoServe(): void {
    const l = this.mappa.modello?.tiServe ?? []; if (!l.length) { this.annuncia(this.T(this.S.errore !== null ? 'cantTell' : 'nothingWaits')); return; }
    const i = l.findIndex((c) => this.S.sel?.id === c.id); const c = l[(i + 1) % l.length]!; if (this.S.vista !== 'mappa') this.cambiaVista('mappa'); this.scegli({ k: 'pianeta', id: c.id });
  }
  /** La frase di stato di un corpo (per pannello e coda). */
  frase(c: CorpoGalaxy): string { return this.S.indietro > 0 ? this.mappa.frase(this.t, c.id, Date.now()) : fraseStato(this.t, c, Date.now()); }
}

/** Monta la schermata in un contenitore (la vista `galaxy` che l'app crea solo con l'interruttore acceso). */
export const montaGalaxy = (doc: Document, contenitore: HTMLElement, porte: Porte): SchermataGalaxy => new SchermataGalaxy(doc, contenitore, porte);
