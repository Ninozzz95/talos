import { expect, test } from '@playwright/test';
import { CONFINE, attendiFineStoria } from './aiuto-confine.mjs';

test('P6-RAMI le frecce seguono Riprova e Modifica e spariscono quando non restano rami', async ({ page }) => {
  const origine = { sessionId: 'A', taskId: 'A', nome: 'Origine', conclusa: true, modello: 'qwen/qwen3.8-flash' };
  const domanda = 'Quale colore?';
  const eventi = [
    { type: 'RunStarted', runId: 'r1', input: { consegna: domanda, seguito: false }, _sequenza: 1 },
    { type: 'TextMessageStart', messageId: 'm1', role: 'assistant', _sequenza: 2 },
    { type: 'TextMessageContent', messageId: 'm1', delta: 'Blu.', _sequenza: 3 },
    { type: 'TextMessageEnd', messageId: 'm1', _sequenza: 4 },
    { type: 'RunFinished', runId: 'r1', result: { detto: 'Blu.' }, _sequenza: 5 },
    CONFINE,
  ];
  let ramo = 'B';
  await page.route('**/api/**', route => {
    const percorso = new URL(route.request().url()).pathname;
    const ok = data => route.fulfill({ json: { ok: true, data } });
    if (percorso === '/api/v1/sessions') {
      const items = [origine];
      if (ramo) items.push({ ...origine, sessionId: ramo, nome: ramo, forkDa: 'A', forkPrimaDelGiro: 'r1' });
      return ok({ items });
    }
    if (percorso === '/api/v1/sessions/A/events') return route.fulfill({
      contentType: 'text/event-stream', body: 'retry: 3600000\n' + eventi.map(e => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
    if (percorso === '/api/v1/sessions/B/export' || percorso === '/api/v1/sessions/C/export') {
      const consegna = percorso.endsWith('/B/export') ? domanda : 'Quale forma?';
      return ok({ eventi: [{ type: 'RunStarted', runId: 'r2', input: { consegna } }] });
    }
    if (route.request().headers().accept === 'text/event-stream') return route.fulfill({ contentType: 'text/event-stream', body: 'retry: 3600000\n\n' });
    return ok({ items: [] });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime && !document.querySelector('#talosAvvio'));
  await page.evaluate(s => window.__talosHarnessUiRuntime.passaASessione(s.sessionId, s.taskId, s.nome, s.modello, s), origine);
  await attendiFineStoria(page);
  const aggiorna = () => page.evaluate(() => window.__talosHarnessUiRuntime.aggiornaElencoSessioniReali({ soloSeCambia: true }));
  const chat = page.locator('#conversation');
  const risposta = chat.locator('.talos-message:not(.talos-message--user)').filter({ hasText: 'Blu.' });
  const richiesta = chat.locator('.talos-message--user[data-giro="r1"]');
  await aggiorna();
  await expect(risposta.locator('.talos-rami-versioni__numero')).toHaveText('1 / 2');
  await expect(risposta.locator('.talos-rami-versioni__indietro')).toBeDisabled();
  await expect(risposta.locator('.talos-rami-versioni__avanti')).toBeEnabled();

  ramo = 'C';
  await aggiorna();
  await expect(richiesta.locator('.talos-rami-versioni__numero')).toHaveText('1 / 2');
  await expect(risposta.locator('.talos-rami-versioni')).toHaveCount(0);
  ramo = null;
  await aggiorna();
  await expect(chat.locator('.talos-rami-versioni')).toHaveCount(0);
  await expect(risposta).toBeVisible();
});
