import { test, expect } from '@playwright/test';

/* 0.2.10, fast start: what happens to the message typed while the last conversation is still coming back. API answers are scripted, the page is the real one. */
const ID = 'ultima-chat';
const STORIA = [
  { type: 'RunStarted', threadId: 't', runId: 'r-1', input: { consegna: 'Prima domanda' } },
  { type: 'TextMessageStart', messageId: 'a-1', role: 'assistant' },
  { type: 'TextMessageContent', messageId: 'a-1', delta: 'Prima risposta.' },
  { type: 'TextMessageEnd', messageId: 'a-1' },
  { type: 'RunFinished', threadId: 't', runId: 'r-1', outcome: { type: 'success' } },
].map((e, i) => ({ ...e, _sequenza: i + 1 }));
const FLUSSO = `retry: 3600000\n${[...STORIA, { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')}`;
const riga = (resto) => ({ sessionId: ID, taskId: 'workspace', nome: 'Ultima chat', modello: 'prova/modello-della-chat', permessi: 'Read only', conclusa: true, interrotta: false, creataIl: '2026-12-20T08:00:00Z', ...resto });
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function apri(page, { ultima = true, permessi = 'Read only', elencoMs = 0, figlieMs = 0, bozza = null } = {}) {
  const posti = []; const inizio = Date.now();
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.addInitScript(({ id, ultima, bozza }) => {
    localStorage.setItem('talos.desktop.workspace.v2', JSON.stringify({ version: 2, density: 'compact', restoreWorkspace: ultima, lastSession: ultima ? id : null }));
    if (bozza) sessionStorage.setItem('talos.bozze.v2', JSON.stringify({ version: 2, voci: [[`sessione:${id}`, { testo: bozza, allegati: [] }]] }));
  }, { id: ID, ultima, bozza });
  await page.route('**/api/v1/sessions', async (route) => {
    if (route.request().method() !== 'GET') { posti.push({ dove: 'sessions', ms: Date.now() - inizio, corpo: route.request().postDataJSON() }); return route.fulfill({ status: 201, json: { ok: true, data: { sessionId: 'nuova' } } }); }
    await pausa(elencoMs); return route.fulfill({ json: { ok: true, data: { items: [riga({ permessi })] } } });
  });
  await page.route(`**/api/v1/sessions/${ID}/**`, async (route) => {
    const dove = new URL(route.request().url()).pathname.split('/').slice(5).join('/');
    if (dove === 'events') return route.fulfill({ contentType: 'text/event-stream', body: FLUSSO });
    if (dove === 'children') { await pausa(figlieMs); return route.fulfill({ json: { ok: true, data: { items: [] } } }); }
    /* Like the real server (`session-registry-coda.mjs`, `concluded-use-resume`): a concluded chat has no queue, and the page then goes through `resume`. */
    if (route.request().method() === 'POST' && dove === 'queue') {
      posti.push({ dove, rifiutato: true, ms: Date.now() - inizio, corpo: route.request().postDataJSON() });
      return route.fulfill({ status: 409, json: { ok: false, error: { code: 'SESSION_NOT_READY', message: 'The session is already concluded: use resume(), not the queue' } } });
    }
    if (route.request().method() === 'POST') { if (dove !== 'settings') posti.push({ dove, ms: Date.now() - inizio, corpo: route.request().postDataJSON() }); return route.fulfill({ status: 202, json: { ok: true, data: {} } }); }
    return route.fulfill({ status: 404, json: { ok: false, error: { code: 'NONE', message: 'none' } } });
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('#talosAvvio', { state: 'attached' });
  return posti;
}
const campo = (page) => page.locator('#composerInput');
const aFuoco = (page) => page.evaluate(() => document.activeElement?.id);

for (const [permessi, parole] of [['Read only', /Solo lettura|Read only/u], ['Full access', /Accesso pieno|Full access/u]]) {
  test(`the early message waits until the page knows the permission and the model of its chat, then leaves once (${permessi})`, async ({ page }) => {
    const posti = await apri(page, { permessi, elencoMs: 3000 });
    await page.keyboard.type('ciao presto'); await page.keyboard.press('Enter');
    await expect(campo(page)).toBeVisible();
    await page.waitForTimeout(1500);
    expect(posti, 'nothing leaves before the list has answered').toEqual([]);
    await expect(campo(page)).toHaveValue('ciao presto');
    await expect.poll(() => posti.length, { timeout: 8000 }).toBe(1);
    await expect(page.locator('#schermoChat .talos-composer')).toContainText(parole);
    await expect(page.locator('#schermoChat .talos-composer')).toContainText('modello-della-chat');
    await page.waitForTimeout(1000);
    /* The row has just said that the chat is concluded: the right door at the first try is `resume`, never the queue. */
    expect(posti.map(({ dove, corpo }) => [dove, corpo.messaggio])).toEqual([['resume', 'ciao presto']]);
  });
}
test('a reopening slower than the splash: no new conversation, and the early message reaches the reopened one once', async ({ page }) => {
  const posti = await apri(page, { elencoMs: 7000, figlieMs: 7000 });
  await page.keyboard.type('ciao presto'); await page.keyboard.press('Enter');
  await page.waitForTimeout(5000); expect(posti).toEqual([]);
  const accettati = () => posti.filter((p) => !p.rifiutato);
  await expect.poll(() => accettati().length, { timeout: 8000 }).toBe(1);
  await page.waitForTimeout(1000);
  /* Here the message can leave before the page knows that the chat is concluded: the queue refuses it, at most once, and `resume` takes the same words. */
  expect(accettati().map(({ dove, corpo }) => [dove, corpo.messaggio])).toEqual([['resume', 'ciao presto']]);
  expect(posti.filter((p) => p.rifiutato).map(({ corpo }) => corpo.messaggio)).toEqual(posti.length > 1 ? ['ciao presto'] : []);
});
test('a kept draft and the words typed during a slow start both stay, in sight', async ({ page }) => {
  const posti = await apri(page, { elencoMs: 7000, figlieMs: 7000, bozza: 'bozza vecchia' });
  await page.keyboard.type('testo nuovo');
  await expect(campo(page)).toBeVisible({ timeout: 12000 });
  await expect(campo(page)).toHaveValue('bozza vecchia\ntesto nuovo');
  expect(posti).toEqual([]);
});
test('on Home the words typed early are in sight and focused, and are not sent', async ({ page }) => {
  await page.route('**/app.js', async (route) => { await pausa(1000); await route.continue(); }); // the splash is still there while the words are typed
  const posti = await apri(page, { ultima: false });
  await page.keyboard.type('testo in home'); await page.keyboard.press('Enter');
  await expect(campo(page)).toHaveValue('testo in home'); await expect(campo(page)).toBeVisible();
  await expect.poll(() => aFuoco(page)).toBe('composerInput');
  await page.keyboard.type(' e poi'); await expect(campo(page)).toHaveValue('testo in home e poi');
  expect(posti).toEqual([]);
});
