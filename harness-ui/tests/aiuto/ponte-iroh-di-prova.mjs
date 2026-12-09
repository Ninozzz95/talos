/*
 * Riga 224, parte del telefono (0.1.53): il PONTE iroh vero dentro `server.mjs` vero, per le prove che lo avviano con `--import`.
 *   Il server cerca il binding iroh solo accanto a sé o, senza la cartella dei dati, in `TALOS_IROH_BINDING` (`src/remoto/binding.mjs`); le
 *   prove tengono i dati in una cartella temporanea (`TALOS_DESKTOP_DATA_DIR`), quindi qui un gancio di risoluzione sostituisce SOLO quel
 *   modulo, e solo per chi lo importa (`server.mjs`), con `binding-iroh-di-prova.mjs`: lo stesso binding nativo (`TALOS_PROVA_IROH_VERO`),
 *   il relay spento (mai la rete vera nelle prove, contratto §17) e gli indirizzi diretti del PC scritti in `TALOS_PROVA_IROH_INDIRIZZI`,
 *   perché il telefono della prova, senza scoperta, li deve conoscere. Trasporto, servizio, accoppiamento, operazioni e chiamata in processo
 *   restano quelli veri.
 */
import { registerHooks } from 'node:module';

const SOSTITUTO = new URL('./binding-iroh-di-prova.mjs', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const risolto = nextResolve(specifier, context);
    if (/\/src\/remoto\/binding\.mjs$/u.test(risolto.url) && /\/server\.mjs$/u.test(context.parentURL ?? '')) return { ...risolto, url: SOSTITUTO };
    return risolto;
  },
});
