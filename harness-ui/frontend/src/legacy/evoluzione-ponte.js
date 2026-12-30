/* Evolution on request (0.2.10): the ONE door from the Evolution piece to the modules of `app.js`.
   The piece (`/evoluzione-pezzo.js`) is a fixed-name entry of its own, loaded by address like `/lettore-foglio.js`; the build
   points every import of an Evolution module that is not Evolution itself here, so the piece never carries a second copy of
   the language (its state: the current language, the plural rules), of the Settings registry or of the navigation map.
   `app.js` puts the very same functions on `globalThis[CHIAVE]` just before the `import()` and takes them away right after
   (`evoluzione-a-richiesta.js`): the piece reads them once, while it is evaluated. A name missing here stops the build
   («No matching export»), a name missing over there stops the load with the error below: never a silent `undefined`. */
const CHIAVE = '__talosPonteEvoluzione';
const condivisi = globalThis[CHIAVE];
if (!condivisi) throw new Error(`Evolution piece loaded without the bridge of app.js (globalThis.${CHIAVE})`);
const mancanti = ['t', 'tn', 'elenco', 'linguaCorrenteDiT', 'DURATA_CON_ANNULLA', 'creaNavItem', 'impostaConteggioNav', 'disegnaBlocco',
  'giriDellaSessione', 'dataBreve', 'sintesiSessione', 'registraSezioneCreazioni', 'SCREEN_BY_VIEW', 'VIEW_BY_DESTINATION', 'CATALOGO'].filter((nome) => !(nome in condivisi));
if (mancanti.length) throw new Error(`Evolution bridge without: ${mancanti.join(', ')}`);

export const { t, tn, elenco, linguaCorrenteDiT, DURATA_CON_ANNULLA, creaNavItem, impostaConteggioNav, disegnaBlocco,
  giriDellaSessione, dataBreve, sintesiSessione, registraSezioneCreazioni, SCREEN_BY_VIEW, VIEW_BY_DESTINATION, CATALOGO } = condivisi;
