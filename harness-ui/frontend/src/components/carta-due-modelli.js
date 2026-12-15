/*
 * carta-due-modelli.js — 13/12/2026, riga 62 (D1 + G1 + G2): la carta del Laboratorio modelli quando si apre un modello locale e un
 * altro è già aperto, anche mentre sta ancora caricando. Bozzetto approvato da rispettare alla lettera:
 * `giudice/bozzetti/carta-due-modelli-2026-12-13.html`.
 *
 * Il server decide, la carta chiede: `POST /api/v1/runtime/load` risponde 409 LOCAL_MODEL_CHOICE_REQUIRED con `params.aperto`,
 * `params.memoriaBytes` (se c'è) e `params.tieniPossibile` (1 solo dove il motore tiene due modelli, il router); la scelta torna come
 * `scelta: "chiudi" | "tieni"`. Con «chiudi» e il modello aperto che sta rispondendo altrove il server rifiuta con 409
 * LOCAL_MODEL_IN_USE e non tocca niente: la carta lo dice, e «Chiudi e apri» sparisce.
 * ⛔ «Annulla» non chiama il server. ⛔ Nessuna carta senza un modello aperto (nessun 409, o un 409 senza nome).
 * Stessi componenti delle carte dei motori (`runtime-modelli.js`): talos-card · talos-runtime-card · talos-kv · talos-button--sm.
 *
 * Concorrenti (13/12/2026): pi chiede prima di aprire il secondo modello sul llama.cpp (`docs/llama-cpp.md:100`); gli altri cambiano
 * modello senza una carta perché i loro modelli stanno nel cloud (vedi il rapporto della corsia).
 */
import { t } from './lingua.js';

const SCELTA = 'LOCAL_MODEL_CHOICE_REQUIRED';
const IN_USO = 'LOCAL_MODEL_IN_USE';

/** I dati della carta da un errore della rotta di apertura; `null` quando la carta non c'entra. */
export function datiCartaDueModelli(errore) {
  const codice = errore?.code;
  if (codice !== SCELTA && codice !== IN_USO) return null;
  const params = errore?.problem?.params ?? errore?.params ?? {};
  const aperto = typeof params.aperto === 'string' && params.aperto.trim() ? params.aperto.trim() : null;
  if (!aperto) return null;
  const byte = Number(params.memoriaBytes);
  const memoria = params.memoriaBytes != null && Number.isFinite(byte) && byte > 0 ? `${(byte / 1024 ** 3).toFixed(1)} GB` : '';
  return { stato: codice === IN_USO ? 'in-uso' : 'scelta', aperto, memoria, tieni: Number(params.tieniPossibile) === 1 };
}

/** I bottoni nell'ordine del bozzetto: [azione, chiave del testo, variante]. «Chiudi e apri» non c'è più quando il modello è in uso. */
export function azioniCartaDueModelli(dati) {
  const azioni = [];
  if (dati?.stato === 'scelta') azioni.push(['chiudi', 'modelli.dueModelli.closeAndOpen', 'primary']);
  if (dati?.tieni) azioni.push(['tieni', 'modelli.dueModelli.keepBoth', 'secondary']);
  azioni.push(['annulla', 'modelli.dueModelli.cancel', 'ghost']);
  return azioni;
}

function el(tag, cls, testo) { const n = document.createElement(tag); if (cls) n.className = cls; if (testo != null) n.textContent = testo; return n; }
let progressivo = 0;

/** La carta, già con i bottoni; `scegli(azione)` riceve «chiudi», «tieni» o «annulla». */
export function creaCartaDueModelli(dati, scegli) {
  const inUso = dati.stato === 'in-uso';
  const carta = el('article', 'talos-card talos-card--pad talos-runtime-card talos-due-modelli');
  carta.dataset.c = 'RuntimeCard'; carta.dataset.dueModelli = dati.stato;
  const idTitolo = `cartaDueModelli${(progressivo += 1)}`;
  carta.setAttribute('role', 'group'); carta.setAttribute('aria-labelledby', idTitolo);
  const testa = el('div', 'talos-cluster');
  const titolo = el('h3', 'talos-lab__heading', t(inUso ? 'modelli.dueModelli.inUseTitle' : 'modelli.dueModelli.title')); titolo.id = idTitolo;
  const badge = el('span', `talos-badge talos-badge--sm talos-badge--${inUso ? 'danger' : 'warning'}`, t(inUso ? 'modelli.dueModelli.inUseBadge' : 'modelli.dueModelli.badge'));
  badge.dataset.c = 'Badge';
  testa.append(titolo, badge);
  const frase = el('p', 'talos-muted', t(inUso ? 'modelli.dueModelli.inUseBody' : dati.tieni ? 'modelli.dueModelli.bodyKeep' : 'modelli.dueModelli.bodyClose', { aperto: dati.aperto }));
  if (inUso) frase.setAttribute('role', 'status');
  carta.append(testa, frase);
  const righe = [[t('modelli.dueModelli.openLabel'), dati.aperto, 'open']];
  if (!inUso && dati.memoria) righe.push([t('modelli.dueModelli.memoryLabel'), dati.memoria, 'memory']);
  for (const [k, v, chiave] of righe) {
    const riga = el('div', 'talos-kv'); const valore = el('span', 'talos-kv__v', v); valore.dataset.dueModelliValore = chiave;
    riga.append(el('span', 'talos-kv__k', k), valore); carta.append(riga);
  }
  const azioni = el('div', 'talos-cluster talos-due-modelli__azioni');
  for (const [azione, chiave, variante] of azioniCartaDueModelli(dati)) {
    const bottone = el('button', `talos-button talos-button--${variante} talos-button--sm`, t(chiave));
    bottone.type = 'button'; bottone.dataset.c = 'Button'; bottone.dataset.dueModelliAzione = azione;
    bottone.addEventListener('click', () => scegli(azione));
    azioni.append(bottone);
  }
  carta.append(azioni);
  return carta;
}

/** Monta la carta nel contenitore e aspetta la scelta; la carta sparisce appena si sceglie. Senza contenitore: `null`. */
export function mostraCartaDueModelli(contenitore, dati) {
  if (!contenitore) return Promise.resolve(null);
  return new Promise((risolvi) => {
    contenitore.replaceChildren(creaCartaDueModelli(dati, (azione) => { contenitore.replaceChildren(); risolvi(azione); }));
  });
}

/**
 * Apre il modello passando dalla carta quando serve: `post(percorso, corpo)` è la chiamata del client, `chiedi(dati)` mostra la carta e
 * risolve con la scelta. «Annulla» (o nessuna carta montata) ferma tutto senza altre chiamate; un errore che non è della carta passa com'è.
 */
export async function caricaConLaCarta({ post, corpo, chiedi, percorso = '/api/v1/runtime/load' }) {
  let richiesta = { ...corpo };
  for (let giro = 0; giro < 4; giro += 1) {
    try {
      return { annullato: false, dati: await post(percorso, richiesta) };
    } catch (errore) {
      const dati = datiCartaDueModelli(errore);
      if (!dati) throw errore;
      const scelta = await chiedi(dati);
      if (scelta == null) throw errore;
      if (scelta === 'annulla' || !azioniCartaDueModelli(dati).some(([a]) => a === scelta)) return { annullato: true };
      richiesta = { ...corpo, scelta };
    }
  }
  return { annullato: true };
}
