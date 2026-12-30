/* Evolution on request (0.2.10, giudice 19/12 14:08). After the merge of Evolution `app.js` weighed 8,748,900 bytes, over the
   8,388,608 the static server serves (`MAX_STATIC_BYTES`, `harness-ui/src/static-files.mjs`): a 413 and an app that does not
   start. Evolution is OFF in the code (`EVOLUZIONE_NEL_CODICE`, `harness-ui/src/evoluzione/interruttore.mjs`) and the page
   learns it from `GET /api/v1/sessions` (`evoluzione: true`), so its modules become a piece of their own, `/evoluzione-pezzo.js`
   plus `/evoluzione-pezzo.css`, downloaded with an `import()` by address — the same mechanism as `/lettore-foglio.js`
   (`components/lettore/fonti.js`): a fixed-name entry, no esbuild `splitting` (that would also cut `main.js`'s own
   `import('./legacy/app.js')`). Evolution off ⇒ the piece is never requested. The piece reads the modules it shares with the
   app through `evoluzione-ponte.js`, never from a copy of its own. */
import { t, tn, elenco, linguaCorrenteDiT } from '../components/lingua.js';
import { DURATA_CON_ANNULLA } from '../components/toast.js';
import { creaNavItem, impostaConteggioNav } from '../components/nav-item.js';
import { disegnaBlocco } from '../components/blocchi/guscio.js';
import { giriDellaSessione } from '../components/consumo-sessione.js';
import { dataBreve, sintesiSessione } from '../components/sintesi-sessione.js';
import { registraSezioneCreazioni } from '../components/impostazioni.js';
import { SCREEN_BY_VIEW, VIEW_BY_DESTINATION } from '../domain/navigation.ts';
import { CATALOGO } from '../../../src/blocchi/catalogo.mjs';

export const PEZZO_EVOLUZIONE = Object.freeze({ script: '/evoluzione-pezzo.js', stile: '/evoluzione-pezzo.css' });
export const CHIAVE_PONTE = '__talosPonteEvoluzione';

/** What the piece receives from the app: the same functions and maps, one instance (the bridge checks every name). */
export function condivisiDelPonte() {
  return Object.freeze({ t, tn, elenco, linguaCorrenteDiT, DURATA_CON_ANNULLA, creaNavItem, impostaConteggioNav, disegnaBlocco,
    giriDellaSessione, dataBreve, sintesiSessione, registraSezioneCreazioni, SCREEN_BY_VIEW, VIEW_BY_DESTINATION, CATALOGO });
}

/**
 * The loader of the piece. `pronto()` is the module once it has arrived (null before); `carica()` downloads it once, styles
 * first, and after a failure the next call tries again; `sincronizza` is the list's door, `rimanda` the card's.
 */
export function creaCaricatoreEvoluzione({ importa = (indirizzo) => import(indirizzo), documento = globalThis.document, radice = globalThis } = {}) {
  let modulo = null;
  let inArrivo = null;
  const caricatore = {
    pronto: () => modulo,
    carica() {
      if (modulo) return Promise.resolve(modulo);
      inArrivo ??= (async () => {
        if (documento?.head && !documento.querySelector('link[data-evoluzione-pezzo]')) {
          const stile = documento.createElement('link');
          stile.rel = 'stylesheet';
          stile.href = PEZZO_EVOLUZIONE.stile;
          stile.dataset.evoluzionePezzo = '';
          documento.head.append(stile);
        }
        radice[CHIAVE_PONTE] = condivisiDelPonte();
        try {
          modulo = await importa(PEZZO_EVOLUZIONE.script);
        } finally {
          delete radice[CHIAVE_PONTE];
        }
        return modulo;
      })().catch((errore) => { inArrivo = null; throw errore; });
      return inArrivo;
    },
    /** The session list says whether Evolution is on: off and never seen ⇒ nothing is downloaded, as before nothing happened. */
    async sincronizza(risposta, k) {
      if (risposta?.evoluzione !== true && !k.viva()) return;
      try {
        (await caricatore.carica()).sincronizzaEvoluzioneDaElenco(risposta, k);
      } catch (errore) {
        console.warn('Evolution piece not loaded, the next session list tries again', errore); // eslint-disable-line no-console
      }
    },
    /**
     * A creation card that arrives before the piece: the card is drawn as soon as the piece is there, in the same session
     * (`generation`), unless one is already on screen. Returns null now, as the callers already accept for a card without id.
     */
    rimanda({ sessione, requestId, figlia, disegna, aggiorna }) {
      const generazione = sessione().generation;
      void caricatore.carica().then(() => {
        if (sessione().generation !== generazione) return;
        const carte = figlia ? sessione().carteDelleFiglie : sessione().approvazioniPendenti;
        if (carte.get(requestId)?.isConnected) return;
        const carta = disegna();
        if (!carta?.dataset?.requestId) return;
        carte.set(requestId, carta);
        aggiorna();
      }, () => {});
      return null;
    },
  };
  return caricatore;
}
