/*
 * Galaxy V2, la pila di Esc (giudice v3280, giallo G1): Esc chiude SEMPRE il livello più in alto e uno solo per volta. Il menu, la carta
 * «Ti fidi di questa cartella?», il foglio «Dove sono le 8», il faro di «Mostrami», le carte 7 e 8, il pannello: ognuno entra quando si apre e
 * esce quando si chiude, da sé o da Esc. Una finestra dell'app aperta sopra la Galaxy (la finestra Nuova sessione, un dialogo) è un livello
 * più alto ancora e la sua Esc è sua: la pila non risponde finché c'è (`sopra()`), così il primo Esc chiude la finestra, il secondo la carta.
 * Come il W3C APG «Dialog (Modal)»: Esc chiude il dialogo che ha il fuoco, e il fuoco torna a chi l'aveva aperto.
 */

export interface Livello {
  /** un nome stabile: un livello con lo stesso nome sostituisce il vecchio (un menu che si riapre) */ readonly nome: string;
  /** chiude davvero il pezzo; la pila lo ha già tolto */ readonly chiudi: () => void;
}

export class PilaEsc {
  private readonly livelli: Livello[] = [];
  /** c'è una finestra dell'app sopra la Galaxy? La sua Esc vince. */
  private readonly sopra: () => boolean;
  constructor(sopra: () => boolean = () => false) { this.sopra = sopra; }

  /** Un livello entra in cima (se c'era già col suo nome, si sposta in cima). */
  apri(l: Livello): void { this.togli(l.nome); this.livelli.push(l); }
  /** Il livello è stato chiuso da sé (clic, risposta): esce senza richiamarne la chiusura. */
  togli(nome: string): void { const i = this.livelli.findIndex((x) => x.nome === nome); if (i >= 0) this.livelli.splice(i, 1); }
  ha(nome: string): boolean { return this.livelli.some((x) => x.nome === nome); }
  get cima(): string | null { return this.livelli.at(-1)?.nome ?? null; }
  get profondita(): number { return this.livelli.length; }
  /** Esc: chiude il livello in cima e torna true; false se non c'era niente o se una finestra dell'app sta sopra. */
  esc(): boolean {
    if (this.sopra()) return false;
    const l = this.livelli.pop(); if (!l) return false;
    l.chiudi(); return true;
  }
  svuota(): void { while (this.livelli.length) this.livelli.pop()?.chiudi(); }
}
