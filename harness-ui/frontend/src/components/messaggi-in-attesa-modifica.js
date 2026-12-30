/*
 * MODIFICARE E SPOSTARE I MESSAGGI IN ATTESA (riga 316, lotto N2d, bozzetto del 24/12/2026). Si corregge un messaggio al suo posto e se ne
 * cambia l'ordine coi tasti, con Alt+↑/↓ o trascinando la maniglia. Solo i messaggi della persona: quelli di agenti, Workflow e comandi
 * restano dove il server li ha messi, e non si toccano.
 *
 * Il contratto col server (lotto N1d): `revisione` della coda in ogni richiesta; `/queue/modifica` con `apri`, `rinnova`, `annulla`,
 * `salva`; `/queue/riordina` con tutti gli id della persona. Un server che non manda `revisione` non sa fare né l'una né l'altra cosa: i
 * tasti non si vedono. La coda che si vede è sempre quella del server: qui non si anticipa niente.
 *
 * ⛔ Il testo che la persona sta scrivendo non si perde mai: un aggiornamento della coda non tocca il campo; un messaggio già letto lo
 * manda nel compositore; un cambio di chat o un'apertura rifiutata lo tiene da parte per la prossima «Modifica».
 */
import { t } from './lingua.js';
import { motivoDelRifiuto } from './carte-aperte-durante-il-lavoro.js';

/** Il server tiene fermo il messaggio per 60 secondi: si rinnova tre volte in quel tempo, così una richiesta persa non lo libera. */
export const RINNOVO_MS = 20_000;

/** Una voce scritta dalla persona, con l'id che serve per nominarla. */
export const dellaPersona = (voce) => Boolean(voce?.id) && !voce.origine;

export function el(documento, tag, classe, testo) {
  const nodo = documento.createElement(tag);
  if (classe) nodo.className = classe;
  if (testo !== undefined) nodo.textContent = testo;
  return nodo;
}

export function icona(documento, nome) {
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = documento.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'i i--sm');
  svg.setAttribute('aria-hidden', 'true');
  const uso = documento.createElementNS(SVG, 'use');
  uso.setAttribute('href', `#i-${nome}`);
  svg.append(uso);
  return svg;
}

function tastoIcona(documento, nome, segno, fai) {
  const b = el(documento, 'button', 'talos-attesa__icona');
  b.type = 'button';
  b.dataset.attesaAzione = nome;
  b.append(icona(documento, segno));
  b.addEventListener('click', fai);
  return b;
}
function scriviTasto(tasto, parola, titolo = parola) {
  tasto.setAttribute('aria-label', t(parola));
  tasto.title = t(titolo);
}

/** Il motivo di un rifiuto: come codice o come `reason` accanto a un codice generale (`ApiError`, `services/api-client.ts`). */
const rifiuto = (errore, motivo) => errore?.code === motivo || errore?.problem?.reason === motivo;

/* ----------------------------------------------------------- l'editor */

/** @param {object} c lo stato in comune, da `creaModificaAttesa` */
function creaEditor(c) {
  const { documento, porte, timer } = c;
  let editor = null; // uno solo alla volta
  const bozze = new Map(); // id → testo lasciato a metà

  function segnaFerma(riga) {
    if (riga.voce.inModifica || editor?.id === riga.voce.id) riga.nodo.dataset.inModifica = ''; else delete riga.nodo.dataset.inModifica;
  }
  function mostraEditor(riga, si) {
    if (!riga) return;
    riga.azioni.hidden = si;
    riga.bolla.hidden = si;
    segnaFerma(riga);
  }

  /** Una richiesta dopo l'altra: «annulla» non arriva mai prima dell'«apri» a cui risponde. */
  function chiedi(e, azione, altro) {
    const passo = e.catena.then(() => manda(e, azione, altro));
    e.catena = passo.catch(() => {});
    return passo;
  }
  async function manda(e, azione, altro = {}, seconda = false) {
    const applica = (coda) => { // anche a editor già chiuso, quando `stato` non lo aggiorna più, «annulla» parte con la revisione giusta
      if (!coda) return;
      if (Number.isSafeInteger(coda.revisione)) e.revisione = coda.revisione;
      porte.applicaCoda(e.sessione, coda);
    };
    try {
      const dati = await porte.richiedi(e.sessione, 'modifica', { id: e.id, revisione: e.revisione, azione, ...(e.segno === undefined ? {} : { segno: e.segno }), ...altro });
      if (dati?.segno !== undefined) e.segno = dati.segno; // di chi è la modifica, fra due finestre: lo dà il server con `apri`
      applica(dati?.coda);
      return dati;
    } catch (errore) {
      const coda = errore?.problem?.coda;
      applica(coda);
      /* La coda è cambiata un attimo prima, ma aprire, rinnovare e annullare non dipendono dall'ordine: si ripete una volta con quella nuova. */
      if (coda && !seconda && azione !== 'salva' && rifiuto(errore, 'queue-changed')) return manda(e, azione, altro, true);
      throw errore;
    }
  }

  function chiudi(e) {
    if (e.chiuso) return;
    e.chiuso = true;
    timer.clearInterval(e.battito);
    if (editor === e) editor = null;
    e.nodo.remove();
    mostraEditor(c.rigaDi(e.id), false);
  }
  const cambiato = (e) => { const testo = e.campo.value.trim(); return testo !== '' && testo !== e.originale.trim(); };

  /** Si lascia l'editor senza averlo deciso: il testo resta da parte per la prossima «Modifica» di quel messaggio. */
  function lascia(e, { libera = true } = {}) {
    if (e.chiuso) return;
    if (cambiato(e)) bozze.set(e.id, e.campo.value);
    chiudi(e);
    if (libera) chiedi(e, 'annulla').catch(() => {});
  }
  /** Il messaggio non aspetta più: il testo nuovo va nel compositore, sotto quello che c'è. */
  function perso(e) {
    if (e.chiuso) return;
    const testo = cambiato(e) ? e.campo.value.trim() : '';
    const mio = c.fuocoLibero(e.nodo);
    chiudi(e);
    bozze.delete(e.id);
    if (!testo) { if (mio) c.fuocoDiRiserva(); return; }
    Promise.resolve().then(() => { // dopo il ridisegno che l'ha scoperto
      porte.alCompositore(testo);
      porte.avvisa(t('attesa.edit.gone'), t('attesa.edit.goneNote'));
    });
  }

  function annulla(e) {
    if (e.salvando || e.chiuso) return;
    const mio = c.fuocoLibero(e.nodo);
    bozze.delete(e.id);
    chiudi(e);
    chiedi(e, 'annulla').catch(() => {}); // se non arriva, la scadenza lo libera da sola
    if (mio) c.metteFuoco(c.rigaDi(e.id)?.modifica);
  }

  async function salva(e) {
    if (e.salvando || e.chiuso) return;
    if (!cambiato(e)) { annulla(e); return; }
    const occupa = (si) => { e.salvando = si; e.campo.readOnly = si; e.salva.disabled = si; };
    occupa(true);
    try {
      await chiedi(e, 'salva', { testo: e.campo.value.trim() });
      bozze.delete(e.id);
      if (e.chiuso) return;
      const mio = c.fuocoLibero(e.nodo);
      chiudi(e);
      if (mio) c.metteFuoco(c.rigaDi(e.id)?.modifica);
    } catch (errore) {
      if (e.chiuso) return;
      occupa(false);
      if (e.sparita || rifiuto(errore, 'queue-message-gone')) { perso(e); return; }
      if (rifiuto(errore, 'queue-changed')) porte.avvisa(t('attesa.queue.changed'), t('attesa.edit.changedNote'));
      else porte.avvisa(t('attesa.edit.failed'), motivoDelRifiuto(errore));
      if (c.fuocoLibero(e.nodo)) e.campo.focus();
    }
  }

  function costruisci(e) {
    e.nodo = el(documento, 'div', 'talos-attesa__scrivo');
    e.campo = el(documento, 'textarea', 'talos-attesa__campo');
    e.campo.setAttribute('aria-label', t('attesa.edit.label'));
    e.campo.value = bozze.get(e.id) ?? e.originale;
    const piede = el(documento, 'div', 'talos-attesa__piede');
    const tasto = (classe, parola, fai) => {
      const b = el(documento, 'button', `talos-attesa__tasto ${classe}`, t(parola));
      b.type = 'button';
      b.addEventListener('click', fai);
      return b;
    };
    e.salva = tasto('talos-attesa__tasto--primo', 'attesa.edit.save', () => { void salva(e); });
    piede.append(el(documento, 'span', null, t('attesa.edit.holds')), tasto('talos-attesa__tasto--lieve', 'attesa.edit.cancel', () => annulla(e)), e.salva);
    e.nodo.append(e.campo, piede);
    /* ⛔ Esc qui chiude l'editor e basta: più in alto fermerebbe il giro. Durante una composizione (IME) è della composizione. */
    e.nodo.addEventListener('keydown', (evento) => {
      if (evento.key !== 'Escape') return;
      evento.stopPropagation();
      if (evento.isComposing) return;
      evento.preventDefault();
      annulla(e);
    });
  }

  function apri(riga) {
    if (editor?.salvando) return;
    if (editor) lascia(editor);
    const { voce } = riga;
    const e = { id: voce.id, sessione: c.sessione, revisione: c.revisione, originale: voce.mostra ?? voce.testo, catena: Promise.resolve() };
    costruisci(e);
    editor = e;
    riga.nodo.append(e.nodo);
    mostraEditor(riga, true);
    e.campo.focus();
    e.campo.setSelectionRange?.(e.campo.value.length, e.campo.value.length);
    chiedi(e, 'apri').then(() => {
      if (e.chiuso) return;
      e.battito = timer.setInterval(() => {
        chiedi(e, 'rinnova').catch((errore) => { if (!e.salvando && rifiuto(errore, 'queue-message-gone')) perso(e); });
      }, RINNOVO_MS);
    }).catch((errore) => {
      if (e.chiuso) return;
      if (rifiuto(errore, 'queue-message-gone')) { perso(e); return; }
      const mio = c.fuocoLibero(e.nodo);
      lascia(e, { libera: false });
      if (rifiuto(errore, 'queue-changed')) porte.avvisa(t('attesa.queue.changed'), t('attesa.edit.reopenNote'));
      else porte.avvisa(t('attesa.edit.failed'), motivoDelRifiuto(errore));
      if (mio) c.metteFuoco(c.rigaDi(e.id)?.modifica);
    });
  }

  return {
    apri,
    segnaFerma,
    inCorso: (id) => editor?.id === id,
    /** La coda è cambiata. Senza `revisione` la chat si sta cambiando o il server è vecchio: l'editor si lascia. */
    segui() {
      const e = editor;
      if (!e) return;
      if (e.sessione !== c.sessione || c.revisione === null) { lascia(e); return; }
      e.revisione = c.revisione;
      if (c.persona.includes(e.id)) return;
      /* Mentre si salva decide la risposta: TALOS può aver letto il testo nuovo prima che la risposta arrivi. */
      if (e.salvando) e.sparita = true; else perso(e);
    },
  };
}

/* ----------------------------------------------------------- lo spostamento */

/** @param {object} c lo stato in comune, da `creaModificaAttesa` */
function creaSpostamento(c, inCorso) {
  const { documento, righe, porte } = c;
  let mosse = Promise.resolve(); // uno spostamento alla volta, ognuno sull'ordine lasciato dal precedente
  let altezze = null; // dove stavano le righe prima di uno spostamento
  let presa = null; // l'id della riga trascinata

  /** @param {(da:number)=>number} dove la posizione nuova, letta quando tocca a questo spostamento */
  function sposta(id, dove) {
    mosse = mosse.then(() => esegui(id, dove)).catch(() => {});
  }
  async function esegui(id, dove) {
    const quale = c.sessione;
    const ids = [...c.persona];
    const da = ids.indexOf(id);
    const a = dove(da);
    if (c.revisione === null || da < 0 || a < 0 || a >= ids.length || a === da) return;
    ids.splice(a, 0, ...ids.splice(da, 1));
    altezze = new Map([...righe.values()].map((r) => [r.nodo, r.nodo.offsetTop]));
    try {
      const dati = await porte.richiedi(quale, 'riordina', { revisione: c.revisione, ids: [...c.inPartenza, ...ids] });
      if (dati?.coda) porte.applicaCoda(quale, dati.coda);
    } catch (errore) {
      altezze = null;
      if (errore?.problem?.coda) porte.applicaCoda(quale, errore.problem.coda);
      if (quale !== c.sessione) return;
      if (['queue-changed', 'queue-message-gone', 'queue-order-incomplete'].some((motivo) => rifiuto(errore, motivo))) porte.avvisa(t('attesa.queue.changed'), t('attesa.move.changedNote'));
      else porte.avvisa(t('attesa.move.failed'), motivoDelRifiuto(errore));
      return;
    }
    altezze = null;
    if (quale !== c.sessione) return;
    c.annuncia(t('attesa.announce.moved', { n: a + 1, totale: ids.length }));
    const riga = c.rigaDi(id);
    if (riga && !inCorso(id) && c.fuocoLibero(riga.nodo)) c.metteFuoco(a < da ? riga.su : riga.giu, riga.modifica);
  }

  /** Le righe scivolano al posto nuovo; con meno movimento ci sono già. */
  function scivola() {
    if (!altezze) return;
    const prima = altezze;
    const salti = [...righe.values()].map((r) => [r.nodo, (prima.get(r.nodo) ?? r.nodo.offsetTop) - r.nodo.offsetTop]).filter(([, salto]) => salto);
    if (!salti.length) return;
    altezze = null;
    if (documento.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const [nodo, salto] of salti) nodo.animate?.([{ transform: `translateY(${salto}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  }

  function ascoltaTrascinamento(riga) {
    const { nodo, maniglia } = riga;
    maniglia.addEventListener('dragstart', (evento) => {
      presa = riga.voce.id;
      evento.dataTransfer?.setData('text/plain', riga.testo.textContent);
      if (evento.dataTransfer) evento.dataTransfer.effectAllowed = 'move';
      evento.dataTransfer?.setDragImage?.(nodo, nodo.offsetWidth - 24, 24);
      nodo.classList.add('talos-attesa__riga--presa');
    });
    maniglia.addEventListener('dragend', () => {
      presa = null;
      for (const r of righe.values()) r.nodo.classList.remove('talos-attesa__riga--presa', 'talos-attesa__riga--sopra');
      nodo.classList.remove('talos-attesa__riga--presa');
    });
    const bersaglio = () => presa !== null && c.persona.includes(presa) && c.persona.includes(riga.voce.id);
    nodo.addEventListener('dragover', (evento) => {
      if (!bersaglio()) return;
      evento.preventDefault();
      nodo.classList.toggle('talos-attesa__riga--sopra', riga.voce.id !== presa);
    });
    nodo.addEventListener('dragleave', (evento) => { if (!nodo.contains(evento.relatedTarget)) nodo.classList.remove('talos-attesa__riga--sopra'); });
    nodo.addEventListener('drop', (evento) => {
      if (!bersaglio()) return;
      evento.preventDefault();
      evento.stopPropagation();
      nodo.classList.remove('talos-attesa__riga--sopra');
      const qui = riga.voce.id;
      sposta(presa, () => c.persona.indexOf(qui));
    });
  }

  function pulsanti(riga) {
    riga.maniglia = el(documento, 'span', 'talos-attesa__icona talos-attesa__maniglia');
    riga.maniglia.setAttribute('aria-hidden', 'true');
    riga.maniglia.setAttribute('draggable', 'true');
    riga.maniglia.append(icona(documento, 'grip'));
    riga.su = tastoIcona(documento, 'su', 'chevron-up', () => sposta(riga.voce.id, (da) => da - 1));
    riga.giu = tastoIcona(documento, 'giu', 'chevron', () => sposta(riga.voce.id, (da) => da + 1));
    riga.su.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp');
    riga.giu.setAttribute('aria-keyshortcuts', 'Alt+ArrowDown');
    riga.nodo.addEventListener('keydown', (evento) => {
      if (!evento.altKey || (evento.key !== 'ArrowUp' && evento.key !== 'ArrowDown') || riga.su.hidden) return;
      evento.preventDefault();
      evento.stopPropagation();
      const passo = evento.key === 'ArrowUp' ? -1 : 1;
      sposta(riga.voce.id, (da) => da + passo);
    });
    ascoltaTrascinamento(riga);
    return [riga.maniglia, riga.su, riga.giu];
  }

  return { pulsanti, scivola };
}

/* ----------------------------------------------------------- le porte verso il gruppo */

/**
 * @param {object} opzioni
 * @param {Document} opzioni.documento
 * @param {Map<string,object>} opzioni.righe le righe a vista, tenute da `messaggi-in-attesa.js`
 * @param {{richiedi:Function, applicaCoda:Function, alCompositore:Function, avvisa:Function}|null} opzioni.porte
 *   `richiedi(sessioneId, rotta, corpo)` → la risposta del server; `applicaCoda(sessioneId, coda)`; `alCompositore(testo)`; `avvisa(titolo, nota)`
 */
export function creaModificaAttesa({ documento, righe, porte, annuncia, fuocoDiRiserva, timer = globalThis }) {
  const c = {
    documento, righe, porte, annuncia, fuocoDiRiserva, timer,
    sessione: null,
    revisione: null,
    persona: [], // gli id della persona a vista, nell'ordine in cui TALOS li leggerà
    inPartenza: [], // «Invia ora» a giro fermo: non si vedono, ma il server li conta ancora
    rigaDi: (id) => [...righe.values()].find((r) => r.voce.id === id) ?? null,
    /** Il fuoco è nostro solo se sta ancora lì, o da nessuna parte: chi nel frattempo scrive altrove non si sposta. */
    fuocoLibero: (nodo) => { const a = documento.activeElement; return !a || a === documento.body || Boolean(nodo?.contains(a)); },
    metteFuoco: (...tasti) => { const buono = tasti.find((x) => x && !x.hidden && !x.disabled); if (buono) buono.focus(); else fuocoDiRiserva(); },
  };
  const editor = creaEditor(c);
  const ordine = creaSpostamento(c, editor.inCorso);

  return {
    /** I tasti di una riga nuova, nell'ordine del disegno; stanno prima di «Togli». */
    pulsanti(riga) {
      riga.modifica = tastoIcona(documento, 'modifica', 'edit', () => editor.apri(riga));
      return [...ordine.pulsanti(riga), riga.modifica];
    },

    /** La coda appena arrivata, prima di disegnarla. */
    stato({ sessioneId, revisione, aVista, nascoste }) {
      c.sessione = sessioneId;
      c.revisione = porte && Number.isSafeInteger(revisione) ? revisione : null;
      c.persona = aVista.filter(dellaPersona).map((v) => v.id);
      c.inPartenza = nascoste;
      editor.segui();
    },

    scrivi(riga, voce) {
      const posto = c.revisione === null ? -1 : c.persona.indexOf(voce.id);
      riga.modifica.hidden = posto < 0;
      riga.maniglia.hidden = riga.su.hidden = riga.giu.hidden = posto < 0 || c.persona.length < 2;
      riga.su.disabled = posto <= 0;
      riga.giu.disabled = posto >= c.persona.length - 1;
      riga.maniglia.title = t('attesa.move.drag');
      scriviTasto(riga.su, 'attesa.move.up', 'attesa.move.upTitle');
      scriviTasto(riga.giu, 'attesa.move.down', 'attesa.move.downTitle');
      scriviTasto(riga.modifica, 'attesa.edit.open');
      editor.segnaFerma(riga);
    },

    /** A disegno finito. */
    disegnato: ordine.scivola,
    metteFuoco: c.metteFuoco,
  };
}
