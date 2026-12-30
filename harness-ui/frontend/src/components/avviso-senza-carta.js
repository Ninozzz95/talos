/*
 * Owner 20/12/2026 («Permessi in accesso completo»): con tutta la catena in Accesso pieno i ganci e la configurazione di git e i file
 * dell'uso del computer si cambiano senza carta; al suo posto la persona VEDE questa riga, nella chat a cui l'evento appartiene, anche
 * quando la conversazione si riapre (il server conserva `talos.senza-carta`, `src/git-senza-carta.mjs`).
 *
 * Stesso aspetto e stesso aggancio della riga sorella: la chiama `avviso-file-computer-use.js`, così la finestra e l'esportazione hanno una
 * porta sola. Una riga per avviso (`idAvviso`): la rigiocata la aggiorna, «annullato» la riscrive.
 * ⛔ «Annulla» si vede SOLO dopo che il server ha detto che la copia di prima c'è: mai un pulsante che non può fare niente.
 * ⛔ Il comando arriva già oscurato dal server; qui tutto entra come testo, mai come HTML.
 */
import { t } from './lingua.js';

export const EVENTO_SENZA_CARTA = 'talos.senza-carta';
const ID_ANNULLA = /^git-[0-9a-f-]{36}$/u; // la forma che la rotta accetta (`SCHEMA_ANNULLA_GIT`)
const PERCHE = { 'copia-assente': 'senzaCarta.undo.gone', 'cambiato-dopo': 'senzaCarta.undo.changedLater' };

/** Il valore dell'evento, ridotto a ciò che si mostra; `null` se non è questo evento, non ha un id o è di un genere sconosciuto. */
export function leggiAvvisoSenzaCarta(evento) {
  if (evento?.type !== 'CUSTOM' || evento.name !== EVENTO_SENZA_CARTA) return null;
  const v = evento.value;
  if (!v || typeof v !== 'object' || typeof v.idAvviso !== 'string' || !v.idAvviso) return null;
  if (!['git', 'computer-use', 'fiducia'].includes(v.genere)) return null;
  const annullato = v.annullato === true;
  return {
    senzaCarta: true, idAvviso: v.idAvviso, genere: v.genere, annullato,
    file: (Array.isArray(v.file) ? v.file : []).filter((x) => typeof x === 'string' && x),
    comando: typeof v.comando === 'string' ? v.comando : '',
    annulla: !annullato && v.genere === 'git' && typeof v.annulla === 'string' && ID_ANNULLA.test(v.annulla) ? v.annulla : null,
    testo: typeof v.testo === 'string' ? v.testo : '',
  };
}

/** Le parole della riga e dei dettagli, senza DOM (servono anche all'esportazione della conversazione). */
export function testiAvvisoSenzaCarta(v) {
  if (v.genere === 'fiducia') return { riga: t('senzaCarta.row.trust'), dettagli: t('senzaCarta.details.trust', { nomi: v.file.join(', ') }) };
  const git = v.genere === 'git';
  const frasi = [];
  if (!v.annullato) frasi.push(t(git ? 'senzaCarta.details.git' : 'senzaCarta.details.computerUse'));
  if (v.file.length > 0) frasi.push(t(v.annullato ? 'senzaCarta.details.filesBack' : 'senzaCarta.details.files', { file: v.file.join(', ') }));
  if (git && !v.annullato && !v.annulla) frasi.push(t('senzaCarta.details.noUndo'));
  if (v.comando) frasi.push(t('senzaCarta.details.command', { comando: v.comando }));
  return { riga: t(v.annullato ? 'senzaCarta.row.undone' : git ? 'senzaCarta.row.git' : 'senzaCarta.row.computerUse'), dettagli: frasi.join(' ') };
}

function el(doc, tag, classe = '', testo = null) {
  const nodo = doc.createElement(tag);
  if (classe) nodo.className = classe;
  if (testo !== null) nodo.textContent = testo;
  return nodo;
}

function riempiDettagli(doc, nodo, testi, valore) {
  nodo.replaceChildren(doc.createTextNode(testi.dettagli));
  if (!valore.testo) return;
  const tecnico = el(doc, 'details', 'talos-system-note__tecnico');
  tecnico.append(el(doc, 'summary', '', t('chat.note.serverText')), el(doc, 'pre', 'talos-system-note__grezzo', valore.testo));
  nodo.append(tecnico);
}

/** «Annulla»: nascosto finché il server non conferma la copia; dopo il clic dice com'è andata. `api`: `apiAnnullaFile(sessionId)`. */
function creaAnnulla(doc, id, api, esito, fatto) {
  const tasto = el(doc, 'button', 'talos-button talos-button--ghost talos-button--sm talos-senza-carta__annulla', t('senzaCarta.undo.button'));
  tasto.type = 'button'; tasto.hidden = true;
  const di = (testo) => { esito.textContent = testo; esito.hidden = testo === ''; };
  Promise.resolve().then(() => api.anteprima(id)).then((r) => { if (r?.disponibile === true) tasto.hidden = false; }, () => { /* senza risposta niente pulsante */ });
  tasto.addEventListener('click', async () => {
    if (tasto.disabled) return;
    tasto.disabled = true; di('');
    let r = null;
    try { r = await api.annulla(id, []); } catch { /* detto qui sotto */ }
    tasto.disabled = false;
    if (r?.ok === true) { fatto(); return; }
    di(t(PERCHE[r?.perche] ?? 'senzaCarta.undo.failed'));
    if (r?.perche === 'copia-assente') tasto.hidden = true;
  });
  return tasto;
}

/** La riga nella conversazione: una per (chat, avviso); se c'è già si aggiorna al posto suo. `annulla`: la fabbrica delle chiamate. */
export function aggiornaRigaAvvisoSenzaCarta(container, valore, { sessionId, document: doc = container?.ownerDocument ?? globalThis.document, inserisci = null, annulla = null } = {}) {
  if (!container || !sessionId || !valore) return null;
  const chiave = `${sessionId}|${valore.idAvviso}`;
  const testi = testiAvvisoSenzaCarta(valore);
  for (const nodo of container.querySelectorAll('[data-avviso-senza-carta]')) {
    if (nodo.dataset.avvisoSenzaCarta !== chiave) continue;
    if (nodo.dataset.annullato === 'si' && !valore.annullato) return nodo; // la rigiocata dell'avviso di prima non cancella l'annullo
    nodo.querySelector('.talos-context-separator')?.setAttribute('aria-label', testi.riga);
    nodo.querySelector('span').textContent = testi.riga;
    riempiDettagli(doc, nodo.querySelector('.talos-senza-carta__dettagli'), testi, valore);
    if (valore.annullato) {
      nodo.dataset.annullato = 'si';
      for (const c of ['.talos-senza-carta__annulla', '.talos-senza-carta__esito']) { const n = nodo.querySelector(c); if (n) n.hidden = true; }
    }
    return nodo;
  }
  const gruppo = el(doc, 'div', 'talos-window-note talos-senza-carta');
  gruppo.dataset.avvisoSenzaCarta = chiave; gruppo.dataset.contextSession = sessionId;
  if (valore.annullato) gruppo.dataset.annullato = 'si';
  const row = el(doc, 'div', 'talos-context-separator talos-context-separator--window');
  row.setAttribute('role', 'group'); row.setAttribute('aria-label', testi.riga);
  const dettagli = el(doc, 'div', 'talos-window-note__details talos-senza-carta__dettagli'); dettagli.hidden = true;
  dettagli.id = `senza-carta-${chiave.replace(/[^\w-]/gu, '-')}`;
  riempiDettagli(doc, dettagli, testi, valore);
  const apri = el(doc, 'button', 'talos-button talos-button--ghost talos-button--sm', t('chat.context.separator.details'));
  apri.type = 'button';
  apri.setAttribute('aria-expanded', 'false'); apri.setAttribute('aria-controls', dettagli.id);
  apri.addEventListener('click', () => {
    const mostra = dettagli.hidden;
    dettagli.hidden = !mostra;
    apri.setAttribute('aria-expanded', String(mostra));
    apri.textContent = t(mostra ? 'chat.context.separator.hide' : 'chat.context.separator.details');
  });
  const esito = el(doc, 'div', 'talos-window-note__details talos-senza-carta__esito'); esito.hidden = true;
  esito.setAttribute('role', 'status');
  row.append(el(doc, 'span', '', testi.riga), apri);
  if (valore.annulla && typeof annulla === 'function') {
    const fatto = () => aggiornaRigaAvvisoSenzaCarta(container, { ...valore, annullato: true, annulla: null, comando: '', testo: '' }, { sessionId, document: doc });
    row.append(creaAnnulla(doc, valore.annulla, annulla(sessionId), esito, fatto));
  }
  gruppo.append(row, dettagli, esito);
  if (typeof inserisci === 'function') inserisci(gruppo); else container.append(gruppo);
  return gruppo;
}
