/*
 * 0.2.10, fast start, second round: the reads of the start are asked ONCE.
 *
 * 1. `anticipaSessioni` (bundled in `avvio.js`, so in the `<head>`) asks for the conversation list while `app.js` is still being
 *    downloaded. `conLettureAvvio` hands that one answer to whoever asks for the list DURING the start (Home, the reopening, the
 *    sidebar): they used to make one request each.
 *    It never serves old data: `chiudi()` is called in the same task that issues those requests, and any write closes it too. From then
 *    on every request is a real one. A refused or broken early read is thrown away and the normal request is made, so a lost access is
 *    still seen by `accesso-perso.js`.
 * 2. `unaInVolo`: the same GET asked by several cards at once travels once; each gets its own copy. Nothing is kept after the answer,
 *    and a write to the same address forgets the read in flight (it may have left before the write).
 */
export const INDIRIZZO_SESSIONI = '/api/v1/sessions';
const CHIAVE = '__talosLettureAvvio';
const metodoDi = (init) => String(init?.method ?? 'GET').toUpperCase();

/** Asked from the `<head>`, only by the page the server gives at `/` and never on the phone (its host answers in another way). */
export function anticipaSessioni(finestra) {
  if (finestra[CHIAVE] || finestra.__talosHarnessHost || finestra.__talosHarnessApiBase || typeof finestra.fetch !== 'function') return;
  const risposta = finestra.fetch(INDIRIZZO_SESSIONI, { cache: 'no-store', headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r : null), () => null);
  finestra[CHIAVE] = { risposta };
}

/** A `fetch` that answers the list of the start with the early read, as long as the start is open. */
export function conLettureAvvio({ finestra = globalThis, chiama = (url, init) => finestra.fetch(url, init) } = {}) {
  return async function fetchDellAvvio(url, init) {
    if (metodoDi(init) !== 'GET') { chiudiLettureAvvio(finestra); return chiama(url, init); }
    const presa = url === INDIRIZZO_SESSIONI ? finestra[CHIAVE] : null;
    if (!presa) return chiama(url, init);
    const risposta = await presa.risposta;
    init?.signal?.throwIfAborted();
    return risposta ? risposta.clone() : chiama(url, init);
  };
}
/** The start has issued its requests: from here on, who asks gets a fresh read. */
export function chiudiLettureAvvio(finestra = globalThis) { finestra[CHIAVE] = null; }

/** One GET in flight per address, shared by those who ask meanwhile. */
export function unaInVolo(chiama) {
  const inVolo = new Map();
  return async function fetchCondivisa(url, init) {
    const metodo = metodoDi(init);
    if (metodo !== 'GET') {
      inVolo.delete(url);
      try { return await chiama(url, init); } finally { inVolo.delete(url); } // a read that left DURING the write may be older than it
    }
    if (init?.signal) return chiama(url, init); // who can cancel keeps a request of its own
    let volo = inVolo.get(url);
    if (!volo) {
      volo = Promise.resolve(chiama(url, init));
      inVolo.set(url, volo);
      const fine = () => { if (inVolo.get(url) === volo) inVolo.delete(url); };
      volo.then(fine, fine);
    }
    return (await volo).clone();
  };
}
