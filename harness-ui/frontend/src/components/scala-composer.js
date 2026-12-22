/*
 * ⛔⛔ 26/09/2026 — LA SCALA DEL COMPOSER SI SCEGLIE MISURANDO, NON CON UNA SOGLIA FISSA. Difetto (3) delle foto di Ask e
 *   del Piano, riverificato sul 4174 il 26/09 in sola lettura: a 1024 (composer 614 px) tre etichette tagliate coi puntini —
 *   «glm-5.3-fl…», «Scrive nel prog…», «Termin…». Le regole a soglia (`index.css`, D2 del 17/09) scattano solo con la
 *   pillola della spesa accesa, e la misura di una sonda ha mostrato perché una soglia sola non basta: il primo taglio va
 *   da 552 px (niente acceso) a 828 px («Giri 24/24» + «Reindirizza» durante un giro). Una soglia fissa o comprime quando
 *   lo spazio c'è — il difetto del 17/09 — o taglia.
 * ⭐ Letto nel codice il 26/09: Hermes collassa per STADI («Progressive collapse: full pill → icon pill → stacked»,
 *   `apps/desktop/src/app/chat/composer/composer-utils.ts:13-25`, clone 65ad529) con soglie misurate sul costo dei
 *   controlli; Pi misura il contenuto VERO e toglie prima le parti facoltative, troncando solo come ultima risorsa
 *   (`packages/coding-agent/src/modes/interactive/components/footer.ts:192-217`, clone bf8e4b9). Qui le due cose insieme:
 *   gli stadi sono quelli della nostra scala, e si sceglie il primo in cui NIENTE è tagliato.
 * ⛔ La regola del 17/09 resta: una parola cede solo se nella pillola resta qualcosa che dice di che cosa si tratta — il
 *   terminale ha la sua icona, il permesso lo scudo, «Sessione» il `~$`. Il nome del modello NON cede mai (è l'informazione):
 *   si stringe fino ai sei caratteri, come prima.
 * ⛔ Nessun `setTimeout`: la misura si rifà una volta per fotogramma quando la barra cambia (contenuto o larghezza), e
 *   non si rifà se niente è cambiato.
 */

/** Gli stadi: 0 tutto intero · 1 «Terminale» solo icona · 2 anche il permesso e «Sessione» solo icona · 3 anche il ragionamento
    solo cervello (owner 27/10/2026: il suo livello resta scritto più a lungo del permesso) · 4 anche il piano ChatGPT solo puntino
    (11/10/2026: cede per ultimo, è la frase che OpenAI chiede di mostrare). */
export const STADIO_MASSIMO = 4;

const ETICHETTE_MISURATE = ['[data-open-sheet="model"] .talos-chip__label', '[data-open-sheet="permissions"] .talos-chip__label', '#pillTerminale .talos-chip__label',
  '[data-piano-chatgpt] .talos-chip__label', // 11/10/2026: la pastiglia del piano ChatGPT cede per ultima, all'ultimo gradino (resta il puntino)
  '#pillRagionamento .talos-chip__label']; // owner 27/10/2026: il ragionamento cede al gradino 3, dopo il permesso

/** Un 64° di pixel: l'unità con cui Chromium impagina (LayoutUnit). Sotto, il testo non tocca il bordo e i puntini non compaiono. */
const MARGINE_SOTTOPIXEL = 1 / 64;

/**
 * Vero se l'etichetta si vede ma non ci sta intera. Un'etichetta ceduta (resa per la sola voce) non è tagliata.
 * ⛔ 29/10/2026 — la vecchia misura (`scrollWidth > clientWidth + 1`) lasciava passare i tagli di un pixel: a 1400 px «Molto alto»
 *   stava 61 su 60 e si leggeva «Molto al…» (prova D2 (d), foto). `scrollWidth` e `clientWidth` sono interi arrotondati e non vedono
 *   un taglio di una frazione di pixel (Mozilla bug 1250824; CSSWG, «text-overflow» 2019): con `text-overflow: ellipsis` basta
 *   quella frazione per i puntini. ⇒ Si confronta la larghezza VERA del testo (un Range, al sottopixel) col riquadro del contenuto.
 *   Nessuna tolleranza sul tetto: la tolleranza vale solo in salita.
 */
export function etichettaTagliata(el, win = globalThis, tolleranza = 0) {
  if (!el || !el.isConnected || el.getClientRects().length === 0) return false;
  const st = win.getComputedStyle(el);
  if (st.position === 'absolute') return false;
  if (el.scrollWidth > el.clientWidth + tolleranza) return true;
  const range = el.ownerDocument?.createRange?.();
  if (!range || typeof range.getBoundingClientRect !== 'function') return false;
  range.selectNodeContents(el);
  const testo = range.getBoundingClientRect().width;
  const px = (v) => Number.parseFloat(v) || 0;
  const riquadro = el.getBoundingClientRect().width - px(st.paddingLeft) - px(st.paddingRight) - px(st.borderLeftWidth) - px(st.borderRightWidth);
  return testo > riquadro + MARGINE_SOTTOPIXEL + tolleranza;
}

/**
 * FE-047 (Frontend, 01/11/2026): lo spazio del fulmine lo paga il nome del modello, non il permesso. Il nome del permesso dice
 * cosa può fare l'agente, e non deve sparire perché si è acceso un'altra cosa. ⇒ Da accesa il nome può perdere al massimo la
 * larghezza del fulmine senza far salire la scala: sopra quella, si cede come sempre.
 */
function spazioDelFulmine(barra, win) {
  const fulmine = barra.querySelector?.('.talos-chip__veloce');
  if (!fulmine || fulmine.hidden) return 0;
  const chip = fulmine.parentElement;
  return fulmine.getBoundingClientRect().width + (chip ? Number.parseFloat(win.getComputedStyle(chip).columnGap) || 0 : 0);
}

/**
 * 16/12/2026, 029 fase 1b (foto del giudice): la pillola del consumo era rigida e a 1600 tagliava a metà le icone degli altri
 *   pulsanti. Ora si stringe lei, prima di tutti (CSS: `flex-shrink` alto), e cede per gradini suoi: 1 i consigli solo pallino,
 *   2 la memoria senza la parola (resta l'anello), 3 restano i token e il pallino, 4 resta il numero dei token col pallino (la
 *   parola è nel titolo e nel nome accessibile; misurato a 1280 px: senza il gradino 4 si leggeva «1,84 M to»). Solo se non ci
 *   sta nemmeno così sale la scala degli altri pulsanti; e quando quelli hanno ceduto, la pillola si riprende lo spazio liberato.
 */
export const CONSUMO_MASSIMO = 4;

function consumoTagliato(barra, win) {
  const pillola = barra.querySelector?.('#consumoRiga');
  if (!pillola || pillola.hidden) return false;
  return etichettaTagliata(pillola.querySelector?.('.riassunto'), win);
}

function gradinoConsumo(barra, gradino) {
  const pillola = barra.querySelector?.('#consumoRiga');
  if (!pillola?.dataset) return;
  if (gradino === 0 || pillola.hidden) delete pillola.dataset.consumoScala; else pillola.dataset.consumoScala = String(gradino);
}

/** Porta la barra al primo stadio in cui nessuna etichetta è tagliata; torna lo stadio scelto. */
export function adattaScala(barra, win = globalThis) {
  if (!barra) return 0;
  const fulmine = spazioDelFulmine(barra, win);
  const tagliataQualcosa = () => ETICHETTE_MISURATE.some((sel, i) => etichettaTagliata(barra.querySelector(sel), win, i === 0 ? fulmine : 0))
    || consumoTagliato(barra, win);
  /* il gradino più basso della pillola che, con la scala già scelta, non taglia niente */
  const riprendiSpazio = () => {
    const ora = Number(barra.querySelector?.('#consumoRiga')?.dataset?.consumoScala ?? 0);
    for (let gradino = 0; gradino < ora; gradino += 1) {
      gradinoConsumo(barra, gradino);
      if (!tagliataQualcosa()) return;
    }
    gradinoConsumo(barra, ora);
  };
  delete barra.dataset.scala;
  for (let gradino = 0; gradino <= CONSUMO_MASSIMO; gradino += 1) {
    gradinoConsumo(barra, gradino);
    if (!consumoTagliato(barra, win)) break;
  }
  for (let stadio = 0; stadio <= STADIO_MASSIMO; stadio += 1) {
    if (stadio === 0) delete barra.dataset.scala; else barra.dataset.scala = String(stadio);
    if (tagliataQualcosa()) continue;
    if (stadio > 0) riprendiSpazio();
    return stadio;
  }
  return STADIO_MASSIMO;
}

/**
 * Collega la scala alla barra: si riadatta quando cambia la larghezza del composer o il contenuto della barra (testi,
 * pillole che compaiono e spariscono). Torna la funzione che scollega.
 */
export function collegaScalaComposer(barra, { win = globalThis, contenitore = barra?.closest?.('.talos-composer') ?? barra } = {}) {
  if (!barra || typeof win.requestAnimationFrame !== 'function') return () => {};
  let fotogramma = null;
  let firma = null;
  /* ⛔ La larghezza viene dall'osservatore, non dal layout: una lettura in meno a ogni fotogramma (Hermes decide dalla
     larghezza del suo ResizeObserver, `use-composer-metrics.ts`). */
  let larghezza = null;
  const firmaAttuale = () => {
    const nascosti = [...barra.children].map((c) => (c.hidden ? '0' : '1')).join('');
    /* FE-047: il fulmine della modalità veloce non è un figlio della barra e non ha testo, ma toglie spazio al nome del modello */
    const veloce = barra.querySelector('.talos-chip__veloce')?.hidden === false ? '1' : '0';
    return `${larghezza ?? '?'}|${nascosti}|${veloce}|${barra.textContent}`;
  };
  /* ⛔ 26/09 — trovato dalla suite intera (RESIZE-COMPOSER): mentre la persona TRASCINA la maniglia del composer, misurare
     a ogni fotogramma leggeva il layout 7,4 volte per movimento contro un tetto di 2 — il «layout thrashing» che quella
     prova esiste per impedire. Durante il gesto (`composer-resizing`) la scala aspetta; si rifà UNA volta al rilascio. */
  const inTrascinamento = () => Boolean(contenitore.classList?.contains('composer-resizing'));
  const adatta = () => {
    fotogramma = null;
    if (inTrascinamento()) return;
    const ora = firmaAttuale();
    if (ora === firma) return;
    adattaScala(barra, win);
    firma = firmaAttuale();
  };
  const programma = () => { if (fotogramma === null) fotogramma = win.requestAnimationFrame(adatta); };
  const ro = typeof win.ResizeObserver === 'function'
    ? new win.ResizeObserver((voci) => { for (const v of voci) larghezza = Math.round(v.contentRect.width); programma(); })
    : null;
  ro?.observe(contenitore);
  const mo = typeof win.MutationObserver === 'function' ? new win.MutationObserver(programma) : null;
  mo?.observe(barra, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] }); // ⛔ non `data-consumo-scala`: lo scrive la scala stessa
  // la fine del trascinamento (la classe che se ne va) è il momento di rifarla
  mo?.observe(contenitore, { attributes: true, attributeFilter: ['class'] });
  programma();
  return () => { ro?.disconnect(); mo?.disconnect(); if (fotogramma !== null) win.cancelAnimationFrame?.(fotogramma); };
}
