/*
 * Galaxy V2, interruttore UNICO (giudice v3308; L10-A): la Galaxy c'è se il server la dà, e il client lo legge dal Doctor (`labs.galaxyV2`).
 * Il server di prova ha la Galaxy SPENTA (`GALAXY_V2_ACCESO = false`): le prove che la vogliono accesa prendono la risposta VERA del Doctor
 * e cambiano solo quella voce, così ogni altra riga del Doctor resta quella del server.
 */
export async function accendiGalaxy(page) {
  await page.route('**/api/v1/doctor', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch(); const j = await res.json().catch(() => null);
    if (!j?.data) return r.fulfill({ response: res });
    j.data.labs = { ...(j.data.labs ?? {}), galaxyV2: true };
    return r.fulfill({ response: res, json: j });
  });
}
