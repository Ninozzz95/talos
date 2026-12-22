/*
 * Galaxy V2, interruttore UNICO (giudice v3308; L10-A): la Galaxy c'è se il server la dà, e il client lo legge dal Doctor (`labs.galaxyV2`).
 * Dalla 0.2.9 il server di prova ha la Galaxy ACCESA di serie (`GALAXY_V2_ACCESO = true`, owner 18/12 13:23). Le prove che vogliono un
 * valore preciso prendono la risposta VERA del Doctor e cambiano solo quella voce, così ogni altra riga del Doctor resta quella del server:
 * `accendiGalaxy` la forza accesa (come prima), `spegniGalaxy` simula un server spento (versione senza Galaxy).
 */
async function galaxyDelServer(page, acceso) {
  // revisione L10 (R1): dopo L10-B la finestra chiede `/api/v1/doctor?solo=labs`, e il glob di prima (doctor senza query) copre l'URL intero,
  // query compresa, quindi lo mancava: si guarda solo il percorso, cosi' prende la lettura leggera e il Doctor intero
  await page.route((url) => url.pathname === '/api/v1/doctor', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch(); const j = await res.json().catch(() => null);
    if (!j?.data) return r.fulfill({ response: res });
    j.data.labs = { ...(j.data.labs ?? {}), galaxyV2: acceso };
    return r.fulfill({ response: res, json: j });
  });
}
export async function accendiGalaxy(page) { await galaxyDelServer(page, true); }
export async function spegniGalaxy(page) { await galaxyDelServer(page, false); }
