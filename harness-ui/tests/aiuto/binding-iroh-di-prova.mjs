/*
 * Riga 224, parte del telefono: il binding iroh del server nelle prove (vedi `ponte-iroh-di-prova.mjs`). Lo stesso nativo, con due sole
 *   differenze: ogni relay diventa «spento» (solo percorso diretto, come `configuraRelay(..., { modo: 'solo-diretto' })`), e dopo il `bind`
 *   l'id e gli indirizzi diretti del PC si scrivono in un file, che il telefono della prova legge per collegarsi.
 *   Esporta i nomi di `src/remoto/binding.mjs` che `server.mjs` usa.
 */
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const VERO = process.env.TALOS_PROVA_IROH_VERO;
const FILE_INDIRIZZI = process.env.TALOS_PROVA_IROH_INDIRIZZI;
const GREZZO = Symbol('builder vero');

function pubblica(endpoint) {
  const inizio = Date.now();
  const giro = setInterval(() => {
    let diretti = [];
    try { diretti = endpoint.addr().directAddresses() ?? []; } catch { diretti = []; }
    if (diretti.length || Date.now() - inizio > 10_000) {
      clearInterval(giro);
      writeFileSync(FILE_INDIRIZZI, JSON.stringify({ id: endpoint.id().toString(), diretti }));
    }
  }, 100);
  giro.unref?.();
}

function avvolto(vero) {
  const nudo = (b) => b?.[GREZZO] ?? b;
  return {
    ...vero,
    presetMinimal: (b) => vero.presetMinimal(nudo(b)),
    presetN0: (b) => vero.presetMinimal(nudo(b)),
    RelayMode: { disabled: () => vero.RelayMode.disabled(), customFromUrls: () => vero.RelayMode.disabled(), custom: () => vero.RelayMode.disabled() },
    Endpoint: {
      builder() {
        const b = vero.Endpoint.builder();
        return new Proxy(b, {
          get(t, k) {
            if (k === GREZZO) return t;
            if (k === 'bind') return async (...a) => { const ep = await t.bind(...a); pubblica(ep); return ep; };
            const v = t[k];
            return typeof v === 'function' ? v.bind(t) : v;
          },
        });
      },
    },
  };
}

let memoria = null;
export async function caricaBindingIroh() {
  if (!VERO || !FILE_INDIRIZZI) return null;
  memoria ??= avvolto(createRequire(import.meta.url)(VERO));
  return memoria;
}
