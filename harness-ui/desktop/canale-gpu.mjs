/*
 * Galaxy V2, lotto 8: la composizione di Chromium per la pagina («Minimal di serie sui PC deboli», frontend/src/features/galaxy/capacita.ts).
 * L'app non ha preload (prova R01, owner 27/09 «senza ponte»): come gli aggiornamenti (`canale-aggiornamenti.mjs`), il guscio posa un dato JSON
 * nella pagina con un copione fisso e lancia un evento. Passa SOLO `gpu_compositing` di `app.getGPUFeatureStatus()`, e solo se è una parola
 * di Chromium (minuscole e trattini bassi): niente nomi di schede, driver o altro. Solo lettura, niente rete, niente esce dal PC.
 */
export const EVENTO_GPU = 'talos:gpu';

/** Lo stato per la pagina: `{ gpu_compositing }` se è una parola di Chromium, altrimenti vuoto (la pagina lo legge «ignota»). */
export function statoGpuPerLaPagina(stato) {
  const v = stato && typeof stato === 'object' ? stato.gpu_compositing : undefined;
  return typeof v === 'string' && /^[a-z_]{1,40}$/u.test(v) ? { gpu_compositing: v } : {};
}

/** Il copione per `webContents.executeJavaScript`: dati JSON, mai testo interpolato. */
export function copioneGpu(perLaPagina) {
  const dati = JSON.stringify(perLaPagina);
  return `(() => { const d = ${dati}; window.__talosGpu = d; window.dispatchEvent(new CustomEvent(${JSON.stringify(EVENTO_GPU)}, { detail: d })); })();`;
}
