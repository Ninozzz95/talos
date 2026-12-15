// @ts-check
/*
 * Da usare con `node --import` per far girare un albero estratto (l'oracolo o la copia del ramo, `oracolo-evoluzione.mjs`) coi pacchetti
 * del repo, senza giunzioni: un nome senza percorso importato da un file sotto `TALOS_ALBERO_ESTRATTO` si risolve come se lo importasse
 * il file corrispondente del repo (`TALOS_ALBERO_VIVO`). È la stessa idea di `tests/aiuto/oracolo-0.2.1.mjs` (`module.registerHooks`,
 * nodejs.org/api/module.html: «synchronous hook functions that are run directly on the thread where the modules are loaded»).
 */
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const estratto = process.env.TALOS_ALBERO_ESTRATTO;
const vivo = process.env.TALOS_ALBERO_VIVO;
if (estratto && vivo) {
  const sotto = pathToFileURL(estratto).href.replace(/\/?$/u, '/').toLowerCase();
  const viva = pathToFileURL(vivo).href.replace(/\/?$/u, '/');
  registerHooks({
    resolve(specificatore, contesto, prossimo) {
      const genitore = contesto.parentURL;
      if (typeof genitore === 'string' && genitore.toLowerCase().startsWith(sotto) && !/^(?:\.{1,2}\/|\/|[A-Za-z]:|node:|file:|data:|#)/u.test(specificatore)) {
        return prossimo(specificatore, { ...contesto, parentURL: viva + genitore.slice(sotto.length) });
      }
      return prossimo(specificatore, contesto);
    },
  });
}
