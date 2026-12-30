/* Desktop scenes on request (0.2.10, weight of `app.js`): the fourteen canvas scenes (`motion/desktop-scenes.js`, ~69 KB) are a
   fixed-name entry of their own, `/desktop-scenes.js`, fetched by address like `/lettore-foglio.js` and `/evoluzione-pezzo.js`.
   The address is a variable on purpose: without `splitting`, esbuild inlines an `import()` whose path it can resolve, which is
   exactly how the scenes stayed inside `app.js` although Theme Studio already asked for them with an `import()`.
   One download for the background and for Theme Studio; after a failure the next call tries again. */
export const INDIRIZZO_SCENE = '/desktop-scenes.js';

let inArrivo = null;

export function caricaScenePezzo({ importa = (indirizzo) => import(indirizzo) } = {}) {
  inArrivo ??= Promise.resolve()
    .then(() => importa(INDIRIZZO_SCENE))
    .then((modulo) => {
      const scene = modulo?.TALOS_DESKTOP_SCENES;
      if (!Array.isArray(scene) || !scene.length) throw new Error(`${INDIRIZZO_SCENE} arrived without TALOS_DESKTOP_SCENES`);
      return scene;
    })
    .catch((errore) => { inArrivo = null; throw errore; });
  return inArrivo;
}

/** Tests only: forget the download, so each case starts from nothing. */
export function dimenticaScenePezzo() { inArrivo = null; }
