/*
 * Galaxy V2, il ciclo dei fotogrammi (forma FORMA-GALAXY-V2-CODICE-027-2026-12-06, lotto 4). Contratto: il bozzetto approvato (`ciclo` :2848,
 * `sveglia` :2847, `serveMoto` :2839, gli ascoltatori :2861-2863). Oggi `cielo.js:483-488` ridisegna a ogni fotogramma per sempre.
 * - dorme: senza niente di vivo nessun fotogramma in coda e nessun timer, finché `sveglia()` (Hermes `budgeted-loop.ts:14-17`, «nothing visible
 *   to animate must cost nothing»);
 * - il cielo ambiente al massimo 30 disegni al secondo; camera, clic e cambi di dati subito (`sporco`);
 * - pagina nascosta: nessun fotogramma; finestra senza fuoco: il moto si ferma e il ciclo dorme;
 * - il moto va col tempo vero (dt, al più 100 ms a passo): la stessa velocità a 60 e a 144 Hz; movimento ridotto: fermo, o lento (0,2) a scelta;
 *   col ridotto si fermano anche le dissolvenze e il ciclo dorme fra un cambio di stato e l'altro (giro 3, giudice 18/12; Hermes
 *   `star-map.tsx:406-411`, il ciclo finisce quando niente si muove più); il respiro lento resta solo col movimento normale (e lento);
 * - `chiudi()` toglie il fotogramma in coda e rende muto ogni `sveglia()` dopo (Hermes `budgeted-loop.ts:18-20`, teardown).
 */

/** Il cielo ambiente al massimo 30 volte al secondo (bozzetto :2858); dt al più 100 ms (una scheda tornata visibile non fa saltare il moto). */
export const CICLO = Object.freeze({ fps: 30, margineMs: 2, dtMassimo: 100, lento: 0.2 });
/** G1 (giudice v3287): la Rich ridisegna il moto ambiente 15 volte al secondo, 12 col movimento ridotto (bozzetto ufficiale `disegnaTuttoRich` :681,
    «aggancio B6»: a 30 la Rich costava il doppio); la Minimal 30 (B13 `ciclo` :2957). Camera, clic e dati restano subito (sporco). */
export const fpsDelDisegno = (rich: boolean, calma: boolean): number => (rich ? (calma ? 12 : 15) : CICLO.fps);
/** La densità dei pixel della tela: al più 2 (Hermes `star-map.tsx:682`); oltre, quattro volte i pixel per un guadagno che non si vede. */
export const densitaTela = (dpr: number | undefined | null): number => Math.min(2, typeof dpr === 'number' && dpr > 0 ? dpr : 1);

export interface Pianificatore { readonly richiedi: (f: (ora: number) => void) => number; readonly annulla: (id: number) => void; readonly adesso: () => number }
export interface OpzioniCiclo {
  /** disegna un fotogramma; `fondo` dice se va rifatto anche il cielo fisso */ readonly disegna: (ora: number, fondo: boolean) => void;
  /** c'è qualcosa che si muove da sé (chi lavora, chi chiede, una cometa, un volo della camera, un lampo)? */ readonly vivo: () => boolean;
  /** avanza ciò che va col tempo e non è il moto (volo della camera, riproduzione): dt in ms */ readonly avanza?: (dt: number, ora: number) => void;
  /** un volo della camera, una riproduzione, una grandezza che cresce: tengono vivo il ciclo anche a moto fermo (bozzetto :2840) */ readonly anima?: () => boolean;
  /** quanti disegni al secondo per il moto ambiente (di serie CICLO.fps): lo stile lo decide (fpsDelDisegno) */ readonly fps?: () => number;
  readonly pianificatore: Pianificatore;
}
export type Movimento = 'normale' | 'ridotto' | 'lento';

export class CicloGalaxy {
  /** il tempo del moto in secondi: le orbite e le scie lo leggono */ tMoto = 0;
  /** il tempo delle dissolvenze (il respiro): fermo col movimento ridotto, come il moto */ tDissolvenze = 0;
  private sporco = false; private fondo = false; private nascosta = false; private senzaFuoco = false; private fermo = false; private chiuso = false;
  private movimento: Movimento = 'normale'; private id = 0; private dentro = false; private ultimo = 0; private ultimoDisegno = -Infinity;
  /** quanti disegni ha fatto: serve alle misure */ disegni = 0;
  private readonly o: OpzioniCiclo;
  constructor(o: OpzioniCiclo) { this.o = o; }

  /** Chiede un fotogramma, se non ce n'è già uno e la pagina si vede. */
  sveglia(): void {
    if (this.id || this.nascosta || this.chiuso || this.dentro) return; /* dentro un passo: il passo decide se ce n'è un altro */
    this.ultimo = this.o.pianificatore.adesso(); this.id = this.o.pianificatore.richiedi((t) => this.passo(t));
  }
  /** Qualcosa è cambiato (camera, clic, dati): il prossimo fotogramma disegna subito. `fondo`: anche il cielo fisso. */
  ridisegna(fondo = false): void { this.sporco = true; if (fondo) this.fondo = true; this.sveglia(); }
  impostaNascosta(nascosta: boolean): void {
    this.nascosta = nascosta;
    if (nascosta && this.id) { this.o.pianificatore.annulla(this.id); this.id = 0; }
    if (!nascosta) this.ridisegna();
  }
  impostaFuoco(conFuoco: boolean): void { this.senzaFuoco = !conFuoco; if (conFuoco) this.ridisegna(); }
  /** «Ferma il movimento» della barra: il moto si ferma, il disegno resta. */
  impostaFermo(fermo: boolean): void { this.fermo = fermo; this.ridisegna(); }
  impostaMovimento(m: Movimento): void { this.movimento = m; this.ridisegna(); }
  /** Il moto è fermo adesso? (bottone premuto o finestra senza fuoco) */
  get motoFermo(): boolean { return this.fermo || this.senzaFuoco; }
  chiudi(): void { this.chiuso = true; if (this.id) { this.o.pianificatore.annulla(this.id); this.id = 0; } }
  /** C'è un fotogramma in coda? */
  get inCoda(): boolean { return this.id !== 0; }

  private passo(ora: number): void {
    this.id = 0; if (this.nascosta || this.chiuso) return;
    const dt = Math.min(CICLO.dtMassimo, Math.max(0, ora - this.ultimo)); this.ultimo = ora;
    const fattore = this.movimento === 'normale' ? 1 : this.movimento === 'lento' ? CICLO.lento : 0;
    const calmo = this.movimento === 'ridotto';
    if (!this.motoFermo) { this.tMoto += (dt / 1000) * fattore; if (!calmo) this.tDissolvenze += dt / 1000; }
    let moto = false; this.dentro = true; /* avanza e disegna possono chiedere un altro disegno: lo decide la riga in fondo, mai due fotogrammi in coda */
    try {
      this.o.avanza?.(dt, ora);
      moto = (this.o.anima?.() ?? false) || (!this.motoFermo && !calmo && this.o.vivo()); /* ridotto: chi lavora non tiene sveglio il ciclo */
      if (this.sporco || (moto && ora - this.ultimoDisegno >= 1000 / (this.o.fps?.() ?? CICLO.fps) - CICLO.margineMs)) { /* il cielo fisso arriva sempre con sporco (ridisegna) */
        const fondo = this.fondo; this.sporco = false; this.fondo = false; this.ultimoDisegno = ora; this.disegni += 1; this.o.disegna(ora, fondo);
      }
    } finally { this.dentro = false; }
    if (moto || this.sporco) this.id = this.o.pianificatore.richiedi((t) => this.passo(t));
  }
}

/** Moto ridotto (cura del 17/12; bozzetto `MQ` e `calmaOra` :3004-3006, `applicaCalma` :3120): la preferenza del sistema o «Riduci movimento» di
    TALOS arriva al ciclo all'avvio e a ogni cambio, a vista aperta. Ridotto: il moto (orbite, comete, scie) e le dissolvenze si fermano e il ciclo
    dorme fra un cambio di stato e l'altro (giro 3, giudice 18/12: supera il vRidotto «dissolvenze» del bozzetto, `ciclo` :2851). `fonti`: chi avvisa di un cambio (matchMedia «change»,
    la classe del corpo). Rende la funzione che rilegge la preferenza. */
export function seguiMotoRidotto(calma: () => boolean, applica: (m: Movimento) => void, fonti: readonly ((avvisa: () => void) => void)[]): () => boolean {
  let ora: boolean | null = null;
  const leggi = (): boolean => { const c = calma(); if (c !== ora) { ora = c; applica(c ? 'ridotto' : 'normale'); } return c; };
  leggi(); for (const f of fonti) f(leggi);
  return leggi;
}
