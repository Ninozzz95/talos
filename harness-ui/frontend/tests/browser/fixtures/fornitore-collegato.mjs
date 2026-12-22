/*
 * Un fornitore collegato, FISSO, per le prove della finestra «Nuova sessione» (giudice 18/12 15:12, cura 029 CI). Dal 03/11 (f3ea1edc5,
 * avviso-modello.js `nessunoCollegato`) senza modello, senza chiavi, senza ChatGPT e senza modelli locali il tasto dice «Scegli un modello»:
 * è voluto e resta provato (unità AM-20, AM-13). Qui la risposta VERA del server di prova cambia solo il segno `keyConfigured` di
 * OpenRouter: nessuna chiave, nemmeno finta, e nessuna rete fuori dal server di prova.
 */
export async function fornitoreCollegato(page) {
  await page.route((url) => url.pathname === '/api/v1/providers', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch(); const j = await res.json();
    for (const p of j?.data?.items ?? []) if (p?.id === 'openrouter') p.keyConfigured = true;
    return r.fulfill({ response: res, json: j });
  });
}
