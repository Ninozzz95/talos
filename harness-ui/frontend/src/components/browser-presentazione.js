/*
 * Dal fotogramma arrivato a quello dipinto, e la riga breve sopra la vista.
 *
 * ⛔ 20/12/2026 (browser, fase 1, punto 3). La decodifica è asincrona e due possono essere in volo insieme: quella del fotogramma
 *   vecchio poteva finire DOPO e coprire quello nuovo, così si vedeva (e si cliccava) una pagina già cambiata. Ogni fotogramma
 *   prende un numero d'ordine quando arriva; chi torna dopo uno più recente non si dipinge.
 */
export function creaPresentazione({ decodifica, disegna, chiediFotogramma, annullaFotogramma, suIlleggibile, segnala }) {
  let attesa = null;    // l'ULTIMO fotogramma arrivato e non ancora dipinto
  let prenotato = null; // l'id del requestAnimationFrame in volo
  let inCoda = false;
  let finita = false;
  let ricevuti = 0;
  let scartati = 0;
  let ultimoDipinto = 0;

  async function dipingi() {
    inCoda = false;
    prenotato = null;
    const fotogramma = attesa;
    attesa = null;
    if (!fotogramma || finita) return;
    const superato = () => finita || fotogramma.ordine < ultimoDipinto;
    let immagine = null;
    try {
      immagine = await decodifica(fotogramma.dati);
    } catch (errore) {
      if (superato()) { scartati += 1; return; } // sopra c'è già qualcosa di più nuovo, e si legge
      suIlleggibile(errore);
      return;
    }
    if (superato()) scartati += 1;
    else if (disegna(immagine, fotogramma.metadati)) ultimoDipinto = fotogramma.ordine;
    // ⛔ Un ImageBitmap tiene la sua memoria grafica finché non lo si chiude (MDN, 07/09/2026).
    immagine?.close?.();
  }

  return {
    /**
     * Un fotogramma arrivato. Non si dipinge subito: si tiene solo l'ultimo e si dipinge una volta
     * per fotogramma di schermo. Torna `true` se è stato preso in carico.
     */
    frame(fotogramma) {
      if (finita) return false;
      const dati = fotogramma?.dati;
      if (typeof dati !== 'string' || dati.length === 0) { segnala('fotogramma-vuoto'); return false; }
      ricevuti += 1;
      if (attesa) scartati += 1; // quello di prima non si vedrà mai: si conta, non si nasconde
      attesa = { dati, metadati: fotogramma.metadati || null, ordine: ricevuti };
      if (!inCoda) { inCoda = true; prenotato = chiediFotogramma(dipingi); }
      return true;
    },
    conti: () => ({ ricevuti, scartati }),
    distruggi() {
      finita = true;
      if (inCoda && prenotato !== null) annullaFotogramma(prenotato);
      inCoda = false;
      prenotato = null;
      attesa = null;
    },
  };
}

/** Una riga breve sopra la vista, che se ne va da sola (punto 4). Sta nella vista: un gesto perso si guarda dove si è cliccato. */
export function creaAvvisoBreve(radice, { documento, finestra, classe, durataMs = 5000 }) {
  const riga = documento.createElement('p');
  riga.className = classe;
  riga.setAttribute('role', 'status');
  riga.hidden = true;
  radice.append(riga);
  const metti = typeof finestra?.setTimeout === 'function' ? finestra : globalThis;
  let timer = null;
  const via = () => { if (timer !== null) metti.clearTimeout(timer); timer = null; riga.hidden = true; };
  return {
    mostra(testo) {
      via();
      riga.textContent = testo;
      riga.hidden = false;
      timer = metti.setTimeout(via, durataMs);
    },
    via,
  };
}
