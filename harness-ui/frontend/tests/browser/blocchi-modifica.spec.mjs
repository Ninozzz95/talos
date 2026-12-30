/*
 * Row 247 (owner decision 278, variant A, 14/12/2026), round 2: the main path of «Modifica…» in the real chat page, headless.
 * Menu «⋯» → «Modifica…» → the field under the block → Enter → ONE message to a FAKE server (every write is answered here or aborted) →
 * the model's `blocco_aggiorna` arrives as the server's `talos.blocco.versione` v2 → «v2 · …» and «✓ Modificato, ora è la v2 · Annulla» →
 * «Annulla» adds a return version (v3), v2 stays in «Versioni». Mockup: giudice/bozzetti/bozzetto-247-modifica-blocco-2026-12-14.html,
 * scenes 2-4 and the case «Annulla dopo la modifica». Events handed to the page handler as in `blocchi-versioni.spec.mjs`: never a model.
 */
import { expect, test } from '@playwright/test';

const ID = 'chat-blocchi-modifica';
/* the catalog's Tabella: id, titolo, colonne as objects, righe (the form of `blocchi-pc.spec.mjs`); a list of bare headers is «rotto» */
const COLONNE = '[{id: "v", titolo: "Voce", tipo: "testo"}, {id: "e", titolo: "Euro", tipo: "soldi"}]';
const TABELLA = `root = Tabella("costi", "Costi di ottobre", ${COLONNE}, [["Uno", 12], ["Due", 30], ["Tre", 21]])`;
const TABELLA_V2 = `root = Tabella("costi", "Costi di ottobre", ${COLONNE}, [["Due", 30], ["Tre", 21], ["Uno", 12], ["Totale", 63]])`;
const RECINTO = (corpo) => `Ecco:\n\n\`\`\`talos-blocco nome=b1\n${corpo}\n\`\`\`\n\nDimmi tu.`;
const IMPOSTAZIONI = (tema) => JSON.stringify({ version: 1, appearance: { uiLanguage: 'it', colorMode: tema }, chat: {}, workspaces: {} });

async function apri(page, tema) {
  sequenza = 0;
  const inviati = [];
  const fermati = [];
  await page.addInitScript((valore) => { try { localStorage.setItem('talos.harness.desktop.settings.v1', valore); } catch { /* niente */ } }, IMPOSTAZIONI(tema));
  await page.route('**/*', (route) => {
    const req = route.request();
    if (req.method() === 'GET' || req.method() === 'HEAD') return route.fallback();
    const percorso = new URL(req.url()).pathname;
    /* the page aligns the chat's language with the server (`allineaLinguaDellaSessione`, POST …/settings): answered, never counted as a message */
    if (percorso === `/api/v1/sessions/${ID}/settings`) return route.fulfill({ json: { ok: true, data: {} } });
    if (percorso.startsWith(`/api/v1/sessions/${ID}`)) {
      inviati.push({ url: req.url(), corpo: req.postDataJSON?.() ?? req.postData() });
      return route.fulfill({ json: { ok: true, data: {} } });
    }
    fermati.push(`${req.method()} ${req.url()}`);
    return route.abort();
  });
  await page.route(`**/api/v1/sessions/${ID}/events*`, () => { /* pending: the events come from the test */ });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.evaluate((id) => {
    const r = window.__talosHarnessUiRuntime;
    r.passaASessione(id, 'workspace', 'Modifica', 'z-ai/glm-5.3-flash', { conclusa: false, modello: 'z-ai/glm-5.3-flash' });
    r.handleRealEvent({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }, r.realSessionState.generation);
  }, ID);
  await page.waitForFunction(() => !document.querySelector('#conversation')?.classList.contains('is-restoring'), null, { timeout: 5_000 });
  return { inviati, fermati };
}
/* Every kept event carries the server's `_sequenza` (session-registry stamps it, http-app.mjs:3511 sends it as the SSE id); only
   transport CUSTOM events such as `talos.fine-rigiocata` go without one and are never replayed (http-app.mjs:11366-11380). The send
   reconnects the stream (`submitPrompt` → `collegaEventiSessione`, so `inRigiocata` is true until `fine-rigiocata`): the wait tells the
   model's new turn from history by comparing with the last sequence seen at the send, as on the real server. */
let sequenza = 0;
const manda = (page, eventi) => page.evaluate((lista) => {
  const r = window.__talosHarnessUiRuntime;
  for (const e of lista) r.handleRealEvent(e, r.realSessionState.generation);
}, eventi.map((e) => (e.type === 'CUSTOM' && e.name === 'talos.fine-rigiocata' ? e : { ...e, _sequenza: ++sequenza })));
const testo = (n, t) => [
  { type: 'TextMessageStart', messageId: `m${n}`, role: 'assistant' },
  { type: 'TextMessageContent', messageId: `m${n}`, delta: t },
  { type: 'TextMessageEnd', messageId: `m${n}` },
];
const blocco = (page) => page.locator('#conversation .gu').first();

test.use({ viewport: { width: 1280, height: 860 } });

for (const tema of ['light', 'dark']) {
test(`UIG-247.R1 (${tema}) «Modifica…» → field → Enter → fake server → v2 and «✓ Modificato, ora è la v2 · Annulla» → Annulla`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: tema });
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e.message)));
  const { inviati, fermati } = await apri(page, tema);
  await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
  await manda(page, [{ type: 'RunStarted', threadId: ID, runId: 'r1' }, ...testo(1, RECINTO(TABELLA)), { type: 'RunFinished', threadId: ID, runId: 'r1', outcome: { type: 'success' } }]);
  await expect(blocco(page)).toHaveAttribute('data-nome', 'b1');

  /* menu «⋯» → «Modifica…» */
  await blocco(page).locator('.gu__testa button[aria-haspopup="menu"]').click();
  await page.locator('#menuDelBlocco [role="menuitem"]', { hasText: 'Modifica…' }).click();
  const campo = blocco(page).locator('.gu__modifica input');
  await expect(blocco(page).locator('.gu__modifica-etichetta')).toHaveText('Cosa cambio in questo blocco?');
  await expect(campo).toBeFocused();
  await campo.fill('ordina dal più caro e aggiungi il totale');
  const prima = inviati.length;
  await campo.press('Enter');

  /* ONE message to the fake server: the bubble's words, the block name and the tool; the bubble says «dal blocco» */
  await expect.poll(() => inviati.length - prima).toBe(1);
  const corpo = JSON.stringify(inviati.at(-1).corpo);
  expect(corpo).toContain('Modifica «Costi di ottobre»: ordina dal più caro e aggiungi il totale');
  expect(corpo).toContain('blocco_aggiorna');
  await expect(blocco(page).locator('.gu__modifica-attesa')).toContainText('Sto modificando il blocco…');
  await expect(page.locator('#conversation .talos-message--user').last()).toContainText('dal blocco «Costi di ottobre»');

  /* the model changes the block in place: the server's v2 event, then the end of the turn */
  await manda(page, [
    { type: 'RunStarted', threadId: ID, runId: 'r2' },
    { type: 'CUSTOM', name: 'talos.blocco.versione', value: { conversazione: ID, messaggio: 'm1', blocco: 'b1', versione: 2, sorgente: TABELLA_V2, cosaECambiato: 'ordinato, totale aggiunto', origine: 'modello', quando: '2026-12-14T10:00:00.000Z' } },
    ...testo(2, 'Fatto: ho ordinato dal più caro e aggiunto il totale.'),
    { type: 'RunFinished', threadId: ID, runId: 'r2', outcome: { type: 'success' } },
  ]);
  await expect(page.locator('#conversation .gu')).toHaveCount(1);
  await expect(blocco(page).locator('.gu__versione:not(.gu__aggiornato)')).toHaveText(/^v2 · ordinato, totale aggiunto/);
  const esito = blocco(page).locator('.gu__modifica-esito');
  await expect(esito).toHaveText('✓ Modificato, ora è la v2 · Annulla');
  await expect(blocco(page).locator('.gu__modifica-attesa')).toHaveCount(0);

  /* «Annulla»: a return version, v2 still in «Versioni» */
  await esito.getByRole('button', { name: 'Annulla' }).click();
  await expect(blocco(page).locator('.gu__versione')).toHaveText(/^v3 · /);
  await expect(blocco(page).locator('.gu__modifica-esito')).toHaveText('✓ Tornato com’era prima · la v2 resta in «Versioni»');
  /* the return version v3 is saved with ONE POST (answered here); the menu opens after it, so the save never redraws under it */
  await expect.poll(() => inviati.filter((r) => r.url.endsWith('/blocchi/versione')).map((r) => r.corpo?.versione)).toEqual([3]);
  /* Playwright scrolls «⋯» into view inside the click, and the scroll event arrives one frame AFTER the click: the menu closes on it
     by design (R-10, menu-del-blocco.js:262-266). The scroll is done and let land first, then the click, as a person would */
  const tre = blocco(page).locator('.gu__testa button[aria-haspopup="menu"]');
  await tre.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  await tre.click();
  await expect(page.locator('#menuDelBlocco')).toBeVisible();
  await page.locator('#menuDelBlocco [role="menuitem"]', { hasText: 'Versioni' }).click();
  await expect(blocco(page).locator('.gu__versioni li')).toHaveCount(3);
  await page.screenshot({ path: `test-results/uig-247-r1-${tema === 'light' ? 'chiaro' : 'scuro'}.png`, fullPage: true });

  /* decision 277: the block is never locked */
  await expect(blocco(page)).not.toHaveAttribute('data-usato', /.+/);
  expect(fermati.filter((u) => !u.includes('/blocchi/versione'))).toEqual([]);
  expect(errori).toEqual([]);
});
}
