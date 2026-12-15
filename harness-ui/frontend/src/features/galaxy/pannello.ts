/*
 * Galaxy V2, il pannello a destra e la casella «Nuova sessione qui» (lotto 6). Contratto: bozzetto ufficiale `rendiPannello` :3236 e
 * `azioniSessione`/`azioniStella` :1353 (due azioni a vista, le altre nel ⋯, disgiunte; col tasto destro tutte), e lo strato Cielo8 approvato:
 * `azioniStella8` (Usa la finestra, Apri la Bacheca solo con sessioni più vecchie), `rendiPannello8` (il ⋯ del sole SENZA le voci già a vista),
 * `casella8` variante A (la frase è il pulsante di modello, sforzo e accesso; l'avviso dell'Accesso pieno sotto la casella), `avviaQui8` e
 * `annullaFiducia` (Esc: non parte niente, l'accesso torna quello di prima, il testo resta).
 * ⛔ Avvia e Invio passano dallo STESSO cancello (cancello.ts, gialli G2 e G4); la carta «Ti fidi di questa cartella?» è quella di oggi e si
 * mostra QUI, col fuoco sul titolo (G3). Dalla mappa non si concede niente: «Portami alla richiesta» apre la chat sulla carta.
 * Hermes: un elenco di azioni per le due porte, menu e tasto destro (`session-actions-menu.tsx:866` e `:902`).
 * Cura 6 (giudice v3302-v3303): «Avvio…» sul pulsante Avvia dal clic (o da Invio) finché l'avvio non ha un esito, senza nessun livello; un
 * secondo Avvia resta ignorato e «Avvio…» resta. Un'interruzione PRIMA della porta avvia (Esc, chiusura, vista nascosta, un altro corpo scelto)
 * lo toglie subito; dopo la porta avvia l'avvio è impegnato e «Avvio…» resta fino all'annuncio. Gli esiti si annunciano nella regione viva
 * dell'app (`annunciaPartenza`, vista.ts: G5-3), che resta visibile dopo il passaggio alla chat.
 */
import { annuncioDellaPartenza, avviaDallaGalaxy, invioAvvia, PIENO, type Esito, type RispostaCarta, type Scelta as SceltaMostrata } from './cancello.ts';
import { inOrbita } from './disposizione.ts';
import type { CorpoGalaxy, SistemaGalaxy } from './modello.ts';
import { STATI } from './stati.ts';
import { breveMotivo, testoMotivo } from './testi.ts';
import { corpoIn } from './scena.ts';
import { nomeModello } from '../../components/session-item.js'; /* G3: il nome del modello come nella Board (board.js:53), mai la targa */
import type { SchermataGalaxy, SceltaVoce, Voce } from './vista.ts';

type Scelta = { modello: string | null; sforzo: string | null; accesso: string | null };
const RIPRENDIBILI = new Set(['interrotta', 'pausa', 'fermata', 'errore']);
const VIVI = new Set(['lavoro', 'agenti', 'muta']);
/** Il ⋯ del sole non ripete ciò che il pannello ha già a vista (Cielo8 G5, regola B5 «disgiunti»). */
export const A_VISTA_STELLA: readonly string[] = Object.freeze(['apri-p', 'nuova']);

export class Pannello {
  private readonly v: SchermataGalaxy;
  /** le scelte valgono finché la Galaxy è aperta (Cielo8: «Qui li cambi finché il cielo è aperto») */
  scelta: Scelta = { modello: null, sforzo: null, accesso: null };
  private accessoPrima: string | null = null;
  /** R1 (revisioni dei lotti 5-6): cresce a ogni accesso scelto a mano. Un Avvia la cui carta si chiude dopo una scelta più recente non
   *  rimette l'accesso di prima: la scelta della persona vince sempre; l'accesso di prima torna solo con un Esc vero sulla carta.
   *  R1-bis (giudice v3298): un Avvia in corso parte solo se il contatore è quello dell'inizio (cancello.ts, `passi.cambiata`). */
  private versioneAccesso = 0;
  /** Cura 5, GIALLO g1: cresce quando il pannello si chiude (Esc, ×, «Tutta la galassia») o la vista si nasconde. Un Avvia in attesa (cartella,
   *  fiducia) che vede cambiare questo numero non parte: come una scelta cambiata (Q16), niente parte fuori dalla vista. */
  private interruzioni = 0;
  private readonly bozze = new Map<string, string>();
  /** la carta della fiducia aperta: per quale sistema, e come chiuderla con Esc */
  private carta: { chiave: string; scheda: HTMLElement; annulla: () => void } | null = null;
  private inVolo = false;
  /** Cura 6 (A): l'avvio in corso, per quale sistema; `impegnato` dal momento della porta avvia (da lì un'interruzione non lo ferma più). */
  private partenza: { readonly chiave: string; impegnato: boolean } | null = null;
  constructor(v: SchermataGalaxy) { this.v = v; }

  /** Riaperta, le scelte tornano di serie: per un Avvia ancora in volo è un cambio (R1-bis), quindi non parte. */
  nuovaApertura(): void { this.versioneAccesso += 1; this.scelta = { modello: null, sforzo: null, accesso: null }; this.accessoPrima = null; this.bozze.clear(); this.lasciaAvvio(); }
  /** Il pannello si è chiuso, la vista si è nascosta o si è scelto un altro corpo (vista.ts): per un Avvia ancora in attesa è un'interruzione (g1, G5-2). */
  interrompi(): void { this.interruzioni += 1; this.lasciaAvvio(); }
  /** Cura 6 (A): un avvio non ancora impegnato non partirà più: «Avvio…» va via subito. */
  private lasciaAvvio(): void { if (this.partenza && !this.partenza.impegnato) { this.partenza = null; this.segnaAvvio(); } }
  /** Cura 6 (A): il pulsante Avvia dice «Avvio…» mentre l'avvio di QUESTO sistema è in corso; scritto subito, senza rifare il pannello. */
  private segnaAvvio(): void {
    const b = this.v.pan.querySelector<HTMLElement>('[data-gx="comp-avvia"]'); if (!b) return;
    const su = this.partenza !== null && this.partenza.chiave === this.v.pan.dataset.chiave;
    b.textContent = this.T(su ? 'starting' : 'start'); if (su) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
  }
  private get T() { return this.v.T.bind(this.v); }

  /* ---------- le azioni: un elenco per il pannello, il ⋯ e il tasto destro ---------- */
  azioniSessione(c: CorpoGalaxy): Voce[] {
    const v = this.v; const st = v.mappa.statoDi(c); const out: Voce[] = []; const s = v.mappa.sistemaDi(c.id);
    const riprendi: Voce | null = RIPRENDIBILI.has(st) ? { k: 'riprendi', t: this.T('resume'), f: () => v.porte.riprendi(c.sessione) } : null;
    if (st === 'serve') out.push({ k: 'portami', t: this.T('takeMe'), cl: 'gx-serve', f: () => v.porte.portami(c.sessione) });
    else if (st === 'errore' && riprendi) out.push({ ...riprendi, cl: 'gx-pr' }, { k: 'apri', t: this.T('openSession'), f: () => v.porte.apriSessione(c.sessione) });
    else out.push({ k: 'apri', t: this.T('openSession'), cl: 'gx-pr', f: () => v.porte.apriSessione(c.sessione) });
    if (riprendi && st !== 'errore') out.push(riprendi);
    if (VIVI.has(st)) out.push({ k: 'ferma', t: this.T('stop'), f: () => v.porte.ferma(c.sessione) });
    out.push({ k: 'inquadra', t: this.T('zoomOnMap'), f: () => { const cam = v.camSuCorpo(c.id); if (cam) v.vola(cam); } });
    if (s) {
      const nome = s.nome ?? this.T('freeChats');
      out.push({ k: 'progetto', t: this.T('openProjectNamed', { p: nome }), f: () => v.scegli({ k: 'stella', id: s.chiave }) });
      out.push({ k: 'nuova', t: this.T('newSameProject'), f: () => this.nuovaNelProgetto(s) });
    }
    return out;
  }
  /** Ha sessioni più vecchie di quelle in orbita (la cintura): solo allora «Apri la Bacheca», come oggi (cielo.js:325). */
  haVecchie(s: SistemaGalaxy): boolean { return inOrbita(s.corpi.map(corpoIn)).cintura.length > 0; }
  azioniStella(s: SistemaGalaxy): Voce[] {
    const v = this.v;
    return [{ k: 'apri-p', t: this.T('openProject'), f: () => v.scegli({ k: 'stella', id: s.chiave }) },
      { k: 'nuova', t: this.T('newHere'), f: () => this.nuovaNelProgetto(s) },
      { k: 'inquadra', t: this.T('zoomOnMap'), f: () => { const cam = v.mappa.suSistema(s.chiave, v.area(), v.W, v.H); if (cam) v.vola(cam); } },
      { k: 'finestra-p', t: this.T('useWindow'), f: () => { void this.finestraDi(s); } },
      ...(this.haVecchie(s) ? [{ k: 'bacheca', t: this.T('openBoard'), f: () => v.porte.apriBacheca() }] : [])];
  }
  /** «Usa la finestra» di un progetto: la finestra di oggi con la sua cartella; le chat libere non ne hanno. La bozza non passa. */
  async finestraDi(s: SistemaGalaxy): Promise<void> { this.v.porte.apriFinestra(s.libere ? null : await this.v.porte.cartellaDi(s).catch(() => null)); }
  nuovaNelProgetto(s: SistemaGalaxy): void {
    this.v.scegli({ k: 'stella', id: s.chiave });
    this.v.doc.defaultView?.requestAnimationFrame(() => this.v.pan.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true }));
  }

  /* ---------- il pannello ---------- */
  rendi(): void {
    const v = this.v; const sel = v.S.sel; const box = v.pan;
    const ta = box.querySelector<HTMLTextAreaElement>('textarea'); if (ta && box.dataset.chiave) this.bozze.set(box.dataset.chiave, ta.value);
    const scorso = box.querySelector('.gx-pan')?.scrollTop ?? 0; const primaSel = box.dataset.sel ?? '';
    if (!sel) { if (this.carta) this.chiudiCarta(); box.dataset.sel = ''; box.dataset.chiave = ''; v.rifai(box, []); return; }
    const chiudi = v.h('button', { class: 'gx-x', type: 'button', 'data-gx': 'pan-x', 'aria-label': this.T('close'), title: this.T('close'), onclick: () => v.chiudiPannello() }, v.ico('x'));
    let corpo: (Node | null)[]; let altre: HTMLElement | null = null; let chiave = '';
    if (sel.k === 'pianeta') {
      const c = v.mappa.corpo(sel.id); const s = v.mappa.sistemaDi(sel.id); if (!c) { v.S.sel = null; v.rifai(box, []); return; }
      const st = v.mappa.statoDi(c); const tutte = this.azioniSessione(c); const resto = tutte.slice(2); const nome = s?.nome ?? this.T('freeChats');
      if (resto.length) altre = this.bottoneAltre(resto);
      corpo = [v.h('button', { class: 'gx-sudi', type: 'button', 'data-gx': 'pan-su', onclick: () => s && v.scegli({ k: 'stella', id: s.chiave }) }, '← ', nome),
        v.h('h2', { tabindex: '-1', 'data-gx': 'pan-tit', text: c.titolo }), v.h('p', { class: 'gx-dove', text: this.T('projectOf', { p: nome }) }),
        v.h('span', { class: `gx-chip gx-p-${st}` }, v.segno(st, 16), v.frase(c)),
        st === 'errore' ? v.h('div', { class: 'gx-motivo gx-err', role: 'note' }, v.h('b', { text: this.T('whatHappened') }), v.h('span', { class: 'gx-nota', text: this.T('resumeNote') })) : null,
        st === 'serve' ? v.h('div', { class: 'gx-motivo' }, v.h('b', { text: `${breveMotivo(v.t, c.motivo)}${testoMotivo(v.t, c.motivo) ? ': ' : ''}` }), testoMotivo(v.t, c.motivo), v.h('span', { class: 'gx-nota', text: this.T('answerInChat') })) : null,
        v.h('div', { class: 'gx-azioni' }, ...tutte.slice(0, 2).map((a) => v.h('button', { class: `gx-btn ${a.cl ?? ''}`, type: 'button', 'data-gx': `pan-${a.k}`, onclick: a.f }, a.t))),
        v.h('div', { class: 'gx-numeri' }, v.h('div', null, v.h('b', { text: nomeModello(c.modello) || '—' }), v.h('small', { text: this.T('model') })),
          v.h('div', null, v.h('b', { text: '—' }), v.h('small', { text: this.T('notMeasured') }))),
        c.figlie.length ? v.h('h3', { text: this.T('agents') }) : null,
        c.figlie.length ? v.h('div', { class: 'gx-lista' }, ...c.figlie.map((f) => v.h('div', { class: 'gx-riga' }, v.segno(f.stato), v.h('b', { text: f.nome ?? '' }),
          v.h('small', { class: `gx-p-${f.stato}`, text: f.stato === 'serve' ? `${breveMotivo(v.t, f.motivo)}: ${testoMotivo(v.t, f.motivo)}` : v.T(`st${f.stato[0]!.toUpperCase()}${f.stato.slice(1)}`) })))) : null];
    } else {
      const s = v.mappa.sistema(sel.id); if (!s) { v.S.sel = null; v.rifai(box, []); return; } chiave = s.chiave;
      const ora = Date.now(); const ordinate = [...s.corpi].sort((a, b) => STATI[v.mappa.statoDi(a)].rango - STATI[v.mappa.statoDi(b)].rango || (b.da ?? 0) - (a.da ?? 0));
      altre = this.bottoneAltre(this.azioniStella(s).filter((x) => !A_VISTA_STELLA.includes(x.k)));
      corpo = [v.h('button', { class: 'gx-sudi', type: 'button', 'data-gx': 'pan-su', onclick: () => v.tuttaLaGalassia() }, '← ', this.T('upGalaxy')),
        v.h('h2', { tabindex: '-1', 'data-gx': 'pan-tit', text: s.nome ?? this.T('freeChats') }),
        v.h('p', { class: 'gx-dove', text: s.corpi.length === 1 ? this.T('sessionsOne') : this.T('sessionsMany', { n: s.corpi.length }) }),
        v.h('div', { class: 'gx-lista' }, ...ordinate.map((c) => { const st = v.mappa.statoDi(c); return v.h('button', { class: 'gx-riga', type: 'button', 'data-gx': `pan-s-${c.id}`, onclick: () => v.scegli({ k: 'pianeta', id: c.id }) },
          v.segno(st), v.h('b', { text: c.titolo }), v.h('small', { class: `gx-p-${st}`, text: v.mappa.frase(v.t, c.id, ora) })); })),
        this.casella(s)];
    }
    const aside = v.h('aside', { class: 'gx-pan gx-vetro', 'aria-label': this.T('details') }, chiudi, altre, ...corpo);
    if (this.carta && this.carta.chiave === chiave) aside.append(this.carta.scheda); else if (this.carta) this.chiudiCarta();
    v.rifai(box, [aside]); box.dataset.chiave = chiave; const selOra = `${sel.k}:${sel.id}`; box.dataset.sel = selOra;
    if (selOra === primaSel) aside.scrollTop = scorso;
  }
  private bottoneAltre(voci: readonly Voce[]): HTMLElement | null {
    if (!voci.length) return null; const v = this.v;
    const apri = (b: HTMLElement): void => { const r = b.getBoundingClientRect(); const q = v.radice.getBoundingClientRect(); v.apriMenu(voci, r.right - q.left - 220, r.bottom - q.top + 6, b, this.T('moreActions')); };
    return v.h('button', { class: 'gx-x gx-altre', type: 'button', 'data-gx': 'pan-altre', 'aria-label': this.T('moreActions'), title: this.T('moreActions'), 'aria-haspopup': 'menu',
      onclick: (e) => apri(e.currentTarget as HTMLElement), oncontextmenu: (e) => { e.preventDefault(); apri(e.currentTarget as HTMLElement); } }, '⋯');
  }

  /* ---------- la casella, variante A di Cielo8 ---------- */
  private nomeDi(lista: readonly SceltaVoce[], val: string | null, iniziale: string | null): string {
    return (lista.find((x) => x.valore === (val ?? iniziale)) ?? lista.find((x) => x.valore === val) ?? lista[0])?.nome ?? '';
  }
  private sceltoQualcosa(): boolean { return Object.values(this.scelta).some((x) => x != null); }
  /** R1-bis: ciò che la frase mostra, coi predefiniti già risolti. È l'UNICO valore da cui il cancello legge con che cosa si parte
   *  (`passi.scelta`, letto al momento di `porte.avvia`), e da cui la frase si scrive: le due cose non possono divergere. */
  sceltaMostrata(): SceltaMostrata {
    const ini = this.v.porte.scelte().iniziale;
    return { modello: this.scelta.modello ?? ini.modello, sforzo: this.scelta.sforzo ?? ini.sforzo, accesso: this.scelta.accesso ?? ini.accesso };
  }
  accessoOra(): string { return this.sceltaMostrata().accesso; }
  private riassuntoScelte(): string {
    const sc = this.v.porte.scelte(); const m = this.sceltaMostrata();
    return [this.nomeDi(sc.modelli, m.modello, null), this.nomeDi(sc.sforzi, m.sforzo, null), this.nomeDi(sc.accessi, m.accesso, null)].join(' · ');
  }
  private casella(s: SistemaGalaxy): HTMLElement {
    const v = this.v; const pieno = this.accessoOra() === PIENO;
    const ta = v.h('textarea', { 'data-gx': 'comp', 'aria-label': this.T('newHere'), placeholder: this.T('newHerePlaceholder'), rows: '2' });
    ta.value = this.bozze.get(s.chiave) ?? '';
    ta.addEventListener('input', () => this.bozze.set(s.chiave, ta.value));
    ta.addEventListener('keydown', (e) => { if (invioAvvia(e)) { e.preventDefault(); void this.avvia(s, ta); } });
    const frase = v.h('button', { class: `gx-frase${pieno ? ' gx-alto' : ''}`, type: 'button', 'data-gx': 'comp-frase', 'aria-haspopup': 'menu',
      'aria-label': `${this.T('choices')}: ${this.sceltoQualcosa() ? this.riassuntoScelte() : this.T('usual')}`,
      onclick: (e) => this.menuScelte(e.currentTarget as HTMLElement, s), oncontextmenu: (e) => { e.preventDefault(); this.menuScelte(e.currentTarget as HTMLElement, s); } },
    this.sceltoQualcosa() ? this.riassuntoScelte() : this.T('usual'));
    const su = this.partenza !== null && this.partenza.chiave === s.chiave; /* cura 6 (A): rifatto durante l'attesa (la carta), dice ancora «Avvio…» */
    const avvia = v.h('button', { class: 'gx-btn gx-pr', type: 'button', 'data-gx': 'comp-avvia', 'aria-busy': su ? 'true' : null, onclick: () => { void this.avvia(s, ta); } }, this.T(su ? 'starting' : 'start'));
    const comp = v.h('div', { class: 'gx-comp' }, ta, v.h('div', null, frase, avvia));
    const avviso = pieno ? v.h('p', { class: 'gx-porta', role: 'status', 'data-gx': 'comp-porta', text: s.libere ? v.porte.senzaCartella() : v.porte.avvisoPieno(s.nome ?? '') }) : null;
    return v.h('div', { class: 'gx-casella' }, comp, avviso);
  }
  private menuScelte(b: HTMLElement, s: SistemaGalaxy): void {
    const v = this.v; const sc = v.porte.scelte();
    const voci: Voce[] = ([['modello', 'modelK', sc.modelli, sc.iniziale.modello], ['sforzo', 'effortK', sc.sforzi, sc.iniziale.sforzo], ['accesso', 'accessK', sc.accessi, sc.iniziale.accesso]] as const)
      .map(([k, et, lista, ini]) => ({ k: `s-${k}`, t: `${this.T(et)}: ${this.nomeDi(lista, this.scelta[k], ini)}`, f: () => v.doc.defaultView?.requestAnimationFrame(() => this.menuUna(b, k, lista, s)) }));
    if (this.sceltoQualcosa()) voci.push({ k: 's-predef', t: this.T('backToDefaults'), f: () => { this.versioneAccesso += 1; this.scelta = { modello: null, sforzo: null, accesso: null }; this.accessoPrima = null; if (this.carta) this.chiudiCarta(); this.rifaiEFrase(); } });
    voci.push({ k: 'finestra-p', t: this.T('useWindow'), f: () => { void this.finestraDi(s); } });
    v.menuSopra(voci, b, this.T('choices'));
  }
  private menuUna(b: HTMLElement, k: keyof Scelta, lista: readonly SceltaVoce[], s: SistemaGalaxy): void {
    const v = this.v; const attuale = this.scelta[k]; const ini = v.porte.scelte().iniziale[k];
    const voci: Voce[] = lista.map((x) => {
      const nome = `${x.nome}${k === 'accesso' && x.valore === ini ? `, ${this.T('yourUsual')}` : ''}${(attuale ?? ini) === x.valore ? '  ✓' : ''}`;
      const t: Node | string = k === 'accesso' && (x.rischio || x.consigliato)
        ? v.h('span', { class: 'gx-voce-acc' }, v.h('span', { text: nome }), ' ', x.rischio ? v.h('span', { class: `gx-rischio${x.valore === PIENO ? ' gx-alto' : ''}`, text: x.rischio }) : null, x.consigliato ? v.h('span', { class: 'gx-rischio gx-cons', text: x.consigliato }) : null)
        : nome;
      return { k: `s-${k}-${x.valore ?? 'predef'}`, t, f: () => this.scegliUna(k, x.valore, s) };
    });
    v.menuSopra(voci, b, this.T(k === 'modello' ? 'modelK' : k === 'sforzo' ? 'effortK' : 'accessK'));
  }
  /** Una scelta: con l'Accesso pieno si ricorda l'accesso di prima (per l'Esc sulla carta); lasciandolo, la carta aperta si chiude e la
   *  scelta resta quella fatta (R1: `versioneAccesso` dice all'Avvia in attesa che non deve rimettere l'accesso di prima). */
  scegliUna(k: keyof Scelta, val: string | null, s: SistemaGalaxy | null): void {
    if (k === 'accesso') {
      const prima = this.accessoOra(); if (val !== prima) this.versioneAccesso += 1;
      if (val === PIENO && prima !== PIENO) this.accessoPrima = this.scelta.accesso;
      if (val !== PIENO) { this.accessoPrima = null; this.scelta = { ...this.scelta, accesso: val }; if (this.carta) this.chiudiCarta(); }
    }
    this.scelta = { ...this.scelta, [k]: val }; this.rifaiEFrase(); void s;
  }
  private rifaiEFrase(): void { this.rendi(); this.v.doc.defaultView?.requestAnimationFrame(() => this.v.pan.querySelector<HTMLElement>('[data-gx="comp-frase"]')?.focus({ preventScroll: true })); }

  /* ---------- Avvia: un cancello per il pulsante e per Invio ---------- */
  async avvia(s: SistemaGalaxy, ta: HTMLTextAreaElement): Promise<Esito | null> {
    const v = this.v; if (this.inVolo) return null;
    if (!ta.value.trim()) { ta.placeholder = this.T('writeFirst'); ta.focus(); return { stato: 'vuoto' }; }
    this.inVolo = true; this.partenza = { chiave: s.chiave, impegnato: false }; this.segnaAvvio(); /* cura 6 (A): «Avvio…» subito, prima di ogni attesa */
    /* R1-bis: il contatore delle scelte a mano all'inizio dell'avvio, PRIMA di ogni attesa (cartella, fiducia, carta, salvataggio) */
    const versione = this.versioneAccesso; const interrotto = this.interruzioni; const accessoPrima = this.accessoPrima;
    try {
      const cartella = s.libere ? null : await v.porte.cartellaDi(s).catch(() => null);
      const esito = await avviaDallaGalaxy({ testo: ta.value, cartella, nomeCartella: s.nome, accessoPrima: this.accessoPrima }, {
        leggiFiducia: v.porte.leggiFiducia, carta: (o) => this.mostraCarta(s, o.cartella, o.nome), telefono: v.porte.telefono(),
        avvia: (q) => { if (this.partenza) this.partenza.impegnato = true; return v.porte.avvia(q); },
        scelta: () => this.sceltaMostrata(), cambiata: () => this.versioneAccesso !== versione || this.interruzioni !== interrotto,
      });
      const nomeAccesso = (a: string | null): string => { const sce = v.porte.scelte(); return this.nomeDi(sce.accessi, a, sce.iniziale.accesso); };
      if (esito.stato === 'senzaCartella') { v.annunciaPartenza(v.porte.senzaCartella()); v.pan.querySelector('[data-gx="comp-porta"]')?.classList.add('gx-scuoti'); }
      else if (esito.stato === 'sceltaCambiata' && this.versioneAccesso === versione) {
        /* g1: il pannello chiuso o la vista nascosta mentre si aspettava. Con l'Accesso pieno vale come Esc sulla carta: torna l'accesso di prima */
        if (this.accessoOra() === PIENO) {
          this.scelta = { ...this.scelta, accesso: accessoPrima }; this.accessoPrima = null; this.rendi();
          v.annunciaPartenza(this.T('trustCancelled', { a: nomeAccesso(accessoPrima) }));
        } else v.annunciaPartenza(this.T('closedNothingStarted', { a: nomeAccesso(this.accessoOra()) }));
      } else if (esito.stato === 'sceltaCambiata' || (esito.stato === 'annullato' && this.versioneAccesso !== versione)) {
        /* R1 e R1-bis: una scelta fatta a mano durante l'attesa vince e la frase la mostra già; niente è partito */
        const a = nomeAccesso(this.accessoOra());
        v.annunciaPartenza(esito.stato === 'annullato' && esito.fidata ? this.T('trustedNothingStarted', { a }) : this.T('choiceKept', { a }));
      } else if (esito.stato === 'annullato') {
        this.scelta = { ...this.scelta, accesso: esito.accesso }; this.accessoPrima = null; this.rendi();
        const a = nomeAccesso(esito.accesso); v.annunciaPartenza(esito.fidata ? this.T('trustedNothingStarted', { a }) : this.T('trustCancelled', { a }));
        v.doc.defaultView?.requestAnimationFrame(() => v.pan.querySelector<HTMLTextAreaElement>('textarea')?.focus());
      } else if (esito.stato === 'partita') {
        this.bozze.delete(s.chiave);
        /* cura 5 (r1): ciò che il server ha deciso per la sessione nata, mai ciò che il client crede; senza istantanea nessun livello */
        const ann = annuncioDellaPartenza(esito);
        if (ann) v.annunciaPartenza(this.T(ann.chiave, ann.accesso ? { a: nomeAccesso(ann.accesso) } : undefined));
      } else if (esito.stato === 'fallita') v.annunciaPartenza(this.T('startFailed', { m: esito.messaggio }));
      else if (esito.stato === 'nonConfermata') { this.bozze.delete(s.chiave); v.annunciaPartenza(this.T('notConfirmed')); } /* G5-1: mai «avviata», mai un livello */
      return esito;
    } finally { this.inVolo = false; this.partenza = null; this.segnaAvvio(); }
  }
  /** La carta di oggi dentro il pannello, col fuoco sul titolo; Esc la chiude senza salvare niente (G3, G2-m3). */
  private mostraCarta(s: SistemaGalaxy, cartella: string, nome: string): Promise<RispostaCarta> {
    const v = this.v; void cartella;
    return new Promise<RispostaCarta>((risolvi) => {
      /* G-b (Q18): se Esc arriva mentre il Sì si salva, la carta si chiude subito e l'esito aspetta il salvataggio, per dire il vero */
      const salva: { p: Promise<boolean> | null } = { p: null };
      const { scheda, risposta } = v.porte.cartaFiducia(cartella, nome, (fidata, p) => {
        salva.p = Promise.resolve(p).then((e) => fidata && (typeof (e as { fidata?: unknown } | null)?.fidata === 'boolean' ? (e as { fidata: boolean }).fidata : fidata), () => false);
      });
      scheda.classList.add('gx-fid'); scheda.setAttribute('role', 'group');
      const tit = (scheda.querySelector('.talos-approval__head') ?? scheda) as HTMLElement; tit.tabIndex = -1; tit.dataset.gx = 'fid-tit';
      let finita = false;
      const annulla = (): void => {
        if (finita) return; finita = true; this.carta = null; scheda.remove();
        if (salva.p) void salva.p.then((si) => risolvi(si ? 'annullaFidata' : 'annulla')); else risolvi('annulla');
      };
      this.carta = { chiave: s.chiave, scheda, annulla };
      v.pila.apri({ nome: 'fiducia', chiudi: annulla });
      risposta.then((si) => { if (finita) return; finita = true; v.pila.togli('fiducia'); this.carta = null; scheda.remove(); risolvi(si === null ? 'annulla' : si ? 'si' : 'no'); }, () => annulla());
      this.rendi();
      v.doc.defaultView?.requestAnimationFrame(() => { const pan = v.pan.querySelector<HTMLElement>('.gx-pan'); if (pan && scheda.offsetParent === pan) pan.scrollTop = Math.max(0, scheda.offsetTop - 4); tit.focus({ preventScroll: true }); });
    });
  }
  chiudiCarta(): void { const c = this.carta; if (!c) return; this.v.pila.togli('fiducia'); c.annulla(); }
  get cartaAperta(): boolean { return this.carta !== null; }
}
