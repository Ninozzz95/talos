import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createStaticHandler } from '../../../src/static-files.mjs';
import { createHttpApp } from '../../../src/http-app.mjs';
import { createSessionRegistry } from '../../../src/session-registry.mjs';
import { avviaSessione, chiediSeguitiAlModello } from '../../../src/agent-service.mjs';
import { talosLavora } from '../../../src/kernel/talosHarness.mjs';
import { creaImpostazioneSeguiti } from '../../../src/impostazione-seguiti.mjs';
import { rimuoviCartellaDiProvaAttesa } from '../../../tests/aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * PROPOSTE DI SEGUITO (riga 238, 0.2.7) — dal vivo nella finestra, server vero (registro, nucleo, trasporto del giro), fornitore finto
 * che risponde come in rete (SSE), interruttore sul server vero (`impostazione-seguiti.mjs`). Si guarda ciò che la persona vede:
 *   - acceso: sotto la risposta i pulsanti del modello, nel compositore vuoto la voce 1, Tab la accetta, il clic manda; UNA chiamata in
 *     più per giro, con lo stesso prefisso, gli stessi attrezzi del giro (la cache si rilegge) — la misura va in un file;
 *   - spento: niente cambia — nessuna chiamata in più, il Tab propone la frase fissa di oggi, nessun pulsante.
 * La porta è nella fascia di questa corsia (4940-4959), il portachiavi in memoria (lo dice la corsa).
 */
test.use({ viewport: { width: 1920, height: 1080 } });

const sse = (pezzi) => new Response(pezzi.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
const delta = (d, finish = null, usage = undefined) => ({ id: 'c', object: 'chat.completion.chunk', choices: [{ index: 0, delta: d, finish_reason: finish }], ...(usage ? { usage } : {}) });
const MODELLO = 'openrouter:prova/modello-chat';
const SEGUITI = ['Summarize README.md in five bullet points and flag anything that looks out of date', 'Show the setup steps', 'What is missing?'];
const prefissoComune = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i += 1; return i; };
let porta = 4940;

async function banco({ acceso }) {
  const root = mkdtempSync(join(tmpdir(), 'talos-seg238-'));
  writeFileSync(join(root, 'README.md'), '# Demo\n\nRun npm ci, then npm test.\n');
  const richieste = [];
  const impostazioneSeguiti = creaImpostazioneSeguiti({ file: join(root, 'seguiti.json'), avvisa: () => {} });
  if (acceso) await impostazioneSeguiti.scrivi({ acceso: true });
  let ultimaDelGiro = null;
  /* il primo giro parte quando la finestra è già sulla sessione: i seguiti sono effimeri, una rigiocata non li riporta (come nel prodotto) */
  let parti; const pronto = new Promise((r) => { parti = r; });
  const fetchDelGiro = (giro) => async (_url, opzioni) => {
    const corpo = JSON.parse(opzioni.body);
    await pronto;
    /* dal secondo giro il modello finto ci mette un attimo, come uno vero: un giro istantaneo che finisce prima che la finestra riapra il flusso
       blocca la risposta a metà anche a interruttore SPENTO (misurato: 1 su 6 col secondo messaggio scritto a mano), un difetto di prima */
    if (giro > 1) await new Promise((r) => setTimeout(r, 1200));
    richieste.push({ tipo: 'giro', giro, corpo });
    ultimaDelGiro = corpo;
    const n = richieste.filter((r) => r.tipo === 'giro' && r.giro === giro).length;
    if (n === 1) return sse([delta({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: `l${giro}`, type: 'function', function: { name: 'leggi', arguments: '' } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: '{"percorso":"README.md"}' } }] }), delta({}, 'tool_calls')]);
    return sse([delta({ role: 'assistant', content: `Fatto, giro ${giro}.` }), delta({}, 'stop', { prompt_tokens: 1000, completion_tokens: 5 })]);
  };
  /* il fornitore finto dei seguiti: dichiara come letti dalla cache i token del prefisso uguale alla richiesta del giro (attrezzi + messaggi) */
  const fetchSeguiti = async (_url, opzioni) => {
    const corpo = JSON.parse(opzioni.body);
    const forma = JSON.stringify({ tools: corpo.tools ?? [], messages: corpo.messages });
    const prima = ultimaDelGiro ? JSON.stringify({ tools: ultimaDelGiro.tools ?? [], messages: ultimaDelGiro.messages }) : '';
    const misura = { caratteri: forma.length, caratteriInCache: prefissoComune(forma, prima) };
    richieste.push({ tipo: 'seguiti', corpo, misura });
    const usage = { prompt_tokens: Math.ceil(misura.caratteri / 4), completion_tokens: 42, prompt_tokens_details: { cached_tokens: Math.floor(misura.caratteriInCache / 4) } };
    /* la chiamata dei seguiti è senza streaming (come il riassunto): risposta intera, `r.json()` */
    return new Response(JSON.stringify({ id: 's', object: 'chat.completion', model: corpo.model, choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify({ seguiti: SEGUITI }) }, finish_reason: 'stop' }], usage }), { headers: { 'Content-Type': 'application/json' } });
  };
  let giro = 0;
  const eventi = [];
  const registry = createSessionRegistry({ cartellaStore: join(root, 'sessions'), modello: MODELLO, chiave: 'fixture', guardaWorkspaceFn: () => () => {},
    preparaEsecuzioneFn: (id) => ({ cartella: root, task: { id, consegna: 'What does the README say?' } }),
    seguitiAccesiFn: () => impostazioneSeguiti.acceso(),
    chiediSeguitiFn: (o) => chiediSeguitiAlModello({ ...o, fetchDiRete: fetchSeguiti }),
    avviaSessioneFn: (input) => avviaSessione({ ...input, cartella: root, contestoDelProgettoFn: async () => null, leggiContestoWorkspaceFn: () => ({}),
      talosLavoraFn: (args) => { giro += 1; return talosLavora({ ...args, _giriMassimiInterno: 6, ambienteComandiFn: () => ({ dove: 'windows', revisione: 0 }), fetchDiRete: fetchDelGiro(giro) }); } }) });
  const { sessionId } = registry.avvia('seg', { permessiScelto: 'On request', modalitaOperativaScelta: 'normale' });
  const tipi = [];
  /* secondo giro (R-REG-03): questo ascoltatore della prova NON dichiara `talos.seguiti` (come il telefono di oggi): la chiamata parte solo perché
     la finestra la dichiara all'apertura del flusso, e l'evento arriva solo a lei. Lo stato dei seguiti si legge da `statoSeguiti`. */
  registry.iscriviti(sessionId, (e) => { tipi.push(e?.type === 'CUSTOM' ? e.name : e?.type); if (e?.name === 'talos.seguiti') eventi.push(e.value); });
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: createStaticHandler(fileURLToPath(new URL('../../dist/', import.meta.url))), token: 'seg', sessionRegistry: registry, impostazioneSeguiti });
  const server = createServer(async (req, res) => {
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/v1/sessions') || req.url.startsWith('/api/v1/follow-up-settings')) return app(req, res);
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true,"data":{}}');
  });
  const qui = porta; porta += 1;
  await new Promise((r, no) => { server.once('error', no); server.listen(qui, '127.0.0.1', r); });
  return { root, registry, sessionId, richieste, eventi, tipi, impostazioneSeguiti, parti, base: `http://127.0.0.1:${qui}`,
    async chiudi() { parti(); server.closeAllConnections(); await new Promise((r) => server.close(r)); await registry.chiudi(); await rimuoviCartellaDiProvaAttesa(root).catch(() => {}); } };
}

async function apri(page, b, tema, lingua) {
  await page.addInitScript(([t, l]) => { if (window !== window.top) return; localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { colorMode: t, uiLanguage: l, interfaceMotion: false } })); localStorage.setItem('talos.harness.desktop.barra.gruppi.v1', '{"lavoro":true}'); }, [tema, lingua]);
  await page.context().addCookies([{ name: 'talos_token', value: 'seg', url: b.base, httpOnly: true, sameSite: 'Strict' }]);
  await page.goto(b.base); await page.waitForFunction(() => window.__talosHarnessUiRuntime); await page.locator('#talosAvvio').waitFor({ state: 'detached' });
  const m = b.registry.elenca().find((r) => r.sessionId === b.sessionId);
  await page.evaluate((s) => window.__talosHarnessUiRuntime.passaASessione(s.sessionId, s.taskId, s.nome, s.modello, s), m);
  await page.waitForTimeout(300);
  b.parti();
}
const pulsanti = (page) => page.locator('#conversation [data-c="SuggestedNext"] button');

for (const [tema, lingua] of [['light', 'en'], ['dark', 'it']]) {
  test(`SEG238-ACCESO-${tema}: pulsanti del modello sotto la risposta, voce 1 nel compositore, Tab la accetta; una chiamata in più, sulla cache`, async ({ page }) => {
    test.setTimeout(90_000);
    const b = await banco({ acceso: true });
    try {
      await apri(page, b, tema, lingua);
      await expect(page.locator('#conversation')).toContainText('Fatto, giro 1.', { timeout: 20_000 });
      await expect(pulsanti(page)).toHaveCount(2, { timeout: 10_000 });
      await expect(pulsanti(page)).toHaveText([SEGUITI[1], SEGUITI[2]]);
      const composer = page.locator('#composerInput');
      await expect(composer).toHaveAttribute('placeholder', SEGUITI[0]);
      await expect(page.locator('#conversation')).not.toContainText(lingua === 'en' ? 'Tell me more about' : 'Dimmi di più su');
      await page.waitForTimeout(400);
      await page.screenshot({ path: test.info().outputPath(`seg238-acceso-${tema}.png`) });
      /* la misura: per giro una chiamata del giro in più? no — UNA chiamata dei seguiti per giro, sul prefisso della richiesta del giro */
      const delGiro = b.richieste.filter((r) => r.tipo === 'giro');
      const seguiti = b.richieste.filter((r) => r.tipo === 'seguiti');
      expect(delGiro.length).toBe(2);
      expect(seguiti.length).toBe(1);
      const ultima = delGiro.at(-1).corpo;
      expect(seguiti[0].corpo.tools).toEqual(ultima.tools);
      expect(seguiti[0].corpo.messages.slice(0, ultima.messages.length)).toEqual(ultima.messages);
      expect(seguiti[0].corpo.model).toBe(ultima.model);
      expect(b.eventi.length).toBe(0); // l'ascoltatore cieco della prova non lo riceve
      const ultimo = b.registry.statoSeguiti(b.sessionId)?.value;
      expect(ultimo.forma).toBe('cache');
      const misura = { chiamateDelGiro: delGiro.length, chiamateInPiu: seguiti.length, forma: ultimo.forma, ...ultimo.misura,
        quotaInCache: Number((ultimo.misura.daCache / ultimo.misura.ingresso).toFixed(3)), maxTokens: seguiti[0].corpo.max_tokens ?? seguiti[0].corpo.max_completion_tokens ?? null };
      writeFileSync(test.info().outputPath(`misura-${tema}.json`), JSON.stringify(misura, null, 2));
      /* Tab: la voce 1 diventa testo; un tasto toglie i pulsanti */
      await composer.focus();
      await page.keyboard.press('Tab');
      await expect(composer).toHaveValue(SEGUITI[0]);
      await expect(pulsanti(page)).toHaveCount(0);
      await composer.fill('');
    } finally { await b.chiudi(); }
  });
}

test('SEG238-CLIC: il clic su un pulsante manda il messaggio (come scritto dal modello, mai un comando) e parte il giro dopo', async ({ page }) => {
  test.setTimeout(90_000);
  const b = await banco({ acceso: true });
  try {
    await apri(page, b, 'light', 'en');
    await expect(pulsanti(page)).toHaveCount(2, { timeout: 20_000 });
    await page.screenshot({ path: test.info().outputPath('seg238-prima-del-clic.png') });
    await pulsanti(page).first().click();
    await expect(page.locator('#conversation')).toContainText('Fatto, giro 2.', { timeout: 20_000 });
    const domandaDelGiro2 = b.richieste.filter((r) => r.tipo === 'giro' && r.giro === 2)[0].corpo.messages.filter((m) => m.role === 'user').at(-1);
    expect(JSON.stringify(domandaDelGiro2.content)).toContain(SEGUITI[1]);
    await expect(pulsanti(page)).toHaveCount(2, { timeout: 10_000 }); // quelli del giro 2, uno solo per volta
    expect(await page.locator('#conversation [data-c="SuggestedNext"]').count()).toBe(1);
    expect(b.richieste.filter((r) => r.tipo === 'seguiti').length).toBe(2);
  } finally { await b.chiudi(); }
});

test('SEG238-SPENTO: AL CONTRARIO — nessuna chiamata in più, nessun pulsante, il Tab propone la frase fissa di oggi', async ({ page }) => {
  test.setTimeout(90_000);
  const b = await banco({ acceso: false });
  try {
    await apri(page, b, 'light', 'en');
    await expect(page.locator('#conversation')).toContainText('Fatto, giro 1.', { timeout: 20_000 });
    await expect(page.locator('#composerInput')).toHaveAttribute('placeholder', /README\.md/u, { timeout: 5_000 });
    await page.waitForTimeout(800);
    expect(b.richieste.filter((r) => r.tipo === 'seguiti').length).toBe(0);
    expect(b.richieste.filter((r) => r.tipo === 'giro').length).toBe(2);
    await expect(pulsanti(page)).toHaveCount(0);
    expect(b.eventi.length).toBe(0);
    expect(b.registry.statoSeguiti(b.sessionId)).toBe(null);
    await page.screenshot({ path: test.info().outputPath('seg238-spento.png') });
  } finally { await b.chiudi(); }
});

test('SEG238-IMPOSTAZIONI: la riga «Suggest next messages» in Impostazioni → Chat, spenta di serie, si accende dal server', async ({ page }) => {
  test.setTimeout(60_000);
  const b = await banco({ acceso: false });
  try {
    await apri(page, b, 'dark', 'en');
    await page.locator('[data-vaia="impostazioni"]').click();
    await page.locator('#setting-tab-chat').click();
    const riga = page.locator('[data-setting-row="followUpsToggle"]');
    await expect(riga).toHaveCount(1, { timeout: 10_000 });
    await expect(riga.locator('label')).toHaveText('Suggest next messages');
    await expect(riga.getByRole('switch')).not.toBeChecked();
    expect(b.impostazioneSeguiti.acceso()).toBe(false);
    await riga.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('seg238-impostazioni-spenta.png') });
    await riga.getByRole('switch').click(); // l'interruttore «calmo» del tema: l'input nativo resta nascosto (niente controlli nativi)
    await expect(riga.getByRole('switch')).toBeChecked();
    await expect.poll(() => b.impostazioneSeguiti.acceso()).toBe(true);
    await page.screenshot({ path: test.info().outputPath('seg238-impostazioni-accesa.png') });
  } finally { await b.chiudi(); }
});

test('SEG238-SPENTO-DA-FUORI (secondo giro, punto 6): spento dal telefono o dal modello, a fine giro la finestra torna alla frase fissa del Tab', async ({ page }) => {
  test.setTimeout(90_000);
  const b = await banco({ acceso: true });
  try {
    await apri(page, b, 'light', 'en');
    await expect(pulsanti(page)).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator('#composerInput')).toHaveAttribute('placeholder', SEGUITI[0]);
    /* il telefono (app-settings.apply) o il modello (app_settings) la spengono: la finestra non riapre le Impostazioni */
    await b.impostazioneSeguiti.scrivi({ acceso: false });
    await pulsanti(page).first().click();
    await expect(page.locator('#conversation')).toContainText('Fatto, giro 2.', { timeout: 20_000 });
    await expect(page.locator('#composerInput')).toHaveAttribute('placeholder', /README\.md/u, { timeout: 5_000 });
    await expect(pulsanti(page)).toHaveCount(0);
    expect(b.richieste.filter((r) => r.tipo === 'seguiti').length).toBe(1); // nessuna chiamata dopo lo spegnimento
    await page.screenshot({ path: test.info().outputPath('seg238-spento-da-fuori.png') });
  } finally { await b.chiudi(); }
});
