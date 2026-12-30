// @ts-check
/*
 * L'interruttore di TALOS Evolution (EV-1, forma `FORMA-CODICE-EV1-027-2026-12-06.md`, regola 1; decisione dell'owner del 05/12 20:43:
 * «protocollo invisibile, spento di serie»). Due livelli, come `src/computer-use/interruttore.mjs:1-27`:
 * - `EVOLUZIONE_NEL_CODICE`, la COSTANTE: spenta, nessuno accende Evolution senza cambiare il codice e passare da una revisione (niente
 *   variabile d'ambiente, niente file di bandiere);
 * - `acceso`, la scelta della persona: una FUNZIONE che `server.mjs` passerà (lotto E) e che si rilegge; solo il vero `true` accende,
 *   un errore spegne.
 * In più serve `env.TALOS_DESKTOP_DATA_DIR`, che mette solo il guscio del PC (`desktop/runtime.mjs:122`): il telefono fa girare lo
 * stesso `server.mjs` (`mobile/scripts/kernel-r4/copia-r4.mjs:22-31` copia tutto `harness-ui/src`) senza quella variabile, e resta
 * spento anche a costante accesa. La CLI non carica `src/evoluzione/` (prova `tests/evoluzione-spenta-byte.test.mjs`).
 *
 * Spento: oggetti vuoti, il nucleo non riceve l'ospite e le rotte rispondono 404 come una rotta inventata (lotti E-F). Acceso: si carica
 * il servizio con un `import()` dinamico, così da spento il server legge solo questo file. ⛔ Nessun altro file importa `evoluzione/`.
 */

export const EVOLUZIONE_NEL_CODICE = false;

const vuote = () => ({ acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} });

/** La scelta dal vivo letta in sicurezza: solo il vero `true` accende, un errore spegne. */
function leggiDalVivo(acceso) {
  return () => { try { return acceso() === true; } catch { return false; } };
}

/**
 * Il cuore dell'interruttore con la costante passata: lo usano `porteDellEvoluzione` (con la costante vera) e le prove (con la costante
 * accesa, per provare gli altri due cancelli). Non si chiama da nessun'altra parte.
 * @param {boolean} costante
 * 21/12: `creaFirmatore` rende la porta del firmatore di QUESTA cartella. Crearla non tocca il TPM: qui `avvia()` non si chiama mai, la
 * prima prova parte dal gesto della persona nelle Impostazioni. Le prove passano un chip finto.
 * @param {{ acceso?: unknown, env?: Record<string, unknown>, carica?: () => Promise<any>, creaFirmatore?: (o: { cartellaDati: string }) => any }} [opzioni]
 */
export async function _porteConLaCostante(costante, { acceso, env = process.env, carica = () => import('./servizio.mjs'),
  creaFirmatore = async o => (await import('./firmatore.mjs')).creaPortaDelFirmatore(o) } = {}) {
  if (costante !== true || typeof acceso !== 'function') return vuote();
  const cartellaDati = env?.TALOS_DESKTOP_DATA_DIR;
  if (typeof cartellaDati !== 'string' || cartellaDati.trim() === '') return vuote();
  const accesoOra = leggiDalVivo(acceso);
  if (!accesoOra()) return vuote();
  const servizio = await carica();
  const porte = servizio.creaPorteDellEvoluzione({ cartellaDati, accesoOra, firmatore: await creaFirmatore({ cartellaDati }) });
  return { acceso: true, perHttp: porte?.perHttp ?? {}, perNucleo: porte?.perNucleo ?? {}, perRemoto: porte?.perRemoto ?? {},
    // 17/12: the shutdown hook travels with the gates only when the service gives one (server.mjs awaits it)
    ...(typeof porte?.ferma === 'function' ? { ferma: porte.ferma } : {}) };
}

/**
 * Ciò che `server.mjs` passerà alle porte (lotto E), deciso qui in un posto solo. Di serie: `{ acceso: false }` e oggetti vuoti.
 * @param {{ acceso?: unknown, env?: Record<string, unknown> }} [opzioni] `acceso`: la funzione dal vivo della scelta della persona
 */
export function porteDellEvoluzione({ acceso, env = process.env } = {}) {
  return _porteConLaCostante(EVOLUZIONE_NEL_CODICE, { acceso, env });
}
