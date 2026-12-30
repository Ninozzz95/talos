/*
 * Durante il ripristino gran parte dei turni finisce nel registro degli smontati.
 * Manteniamo il posto della barra (anche per le note che le si inseriscono davanti)
 * ma costruendo i pulsanti e i loro gestori solo per i turni che si vedranno.
 * Nessun riferimento forte ai turni: eliminare una chat elimina anche le sue attese.
 */
const attese = new WeakMap();
const pesiPerDocumento = new WeakMap();
const SELETTORE = '.talos-message__actions[data-azioni-rinviate]';

export function azioniDiReplay(messaggio, forma, crea) {
  if (!messaggio.closest('#conversation.is-restoring')) return crea();
  const documento = messaggio.ownerDocument;
  let pesi = pesiPerDocumento.get(documento);
  if (!pesi) { pesi = new Map(); pesiPerDocumento.set(documento, pesi); }
  if (!pesi.has(forma)) {
    // Il primo esemplare misura la struttura vera, inclusi gli SVG. La finestra
    // conserva lo stesso peso anche prima che i controlli tornino a schermo.
    const barra = crea();
    pesi.set(forma, barra.querySelectorAll('*').length);
    return barra;
  }
  const posto = documento.createElement('div');
  posto.className = 'talos-message__actions';
  posto.hidden = true;
  posto.dataset.azioniRinviate = '';
  attese.set(posto, { crea, peso: pesi.get(forma) });
  return posto;
}

export function pesoAzioniRinviate(turno) {
  let peso = 0;
  for (const posto of turno.querySelectorAll(SELETTORE)) peso += attese.get(posto)?.peso ?? 0;
  return peso;
}

export function completaAzioni(radice) {
  if (!radice) return;
  for (const posto of radice.querySelectorAll(SELETTORE)) {
    const attesa = attese.get(posto);
    if (!attesa) continue;
    posto.replaceWith(attesa.crea());
    attese.delete(posto);
  }
}
