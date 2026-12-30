import { test, expect } from '@playwright/test';
import { PNG } from 'pngjs';
import { attendiFineStoria, flussoConConfine } from './aiuto-confine.mjs';
import { catalogoModelliFisso } from './fixtures/catalogo-modelli-fisso.mjs';

const png = new PNG({ width: 16, height: 16 }); png.data.fill(255);
const bytes = PNG.sync.write(png);
const image = { id: 'e'.repeat(64), tipo: 'immagine', nome: 'prova.png', mimeType: 'image/png', byte: bytes.length, url: '/api/v1/chat-images/' + 'e'.repeat(64) };
const envelope = data => ({ ok: true, data });
async function apri(page, name = 'prima', closed = true) {
  await page.evaluate(({name, closed}) => window.__talosHarnessUiRuntime.passaASessione(`image-proof-${name}`, 'workspace', name, 'google/gemini-3.8-flash', { conclusa: closed, modello: 'google/gemini-3.8-flash' }), { name, closed });
  await attendiFineStoria(page); // ⛔ 08/10/2026: la storia finisce al confine (aiuto-confine.mjs); gli eventi dopo arrivano dal vivo
}
async function events(page, events) { await page.evaluate(events => { const r = window.__talosHarnessUiRuntime; for (const event of events) r.handleRealEvent(event, r.realSessionState.generation); }, events); }
async function attach(page) {
  await page.getByRole('button', { name: 'Aggiungi contesto', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: /Immagine Una foto/ }).click();
  await (await chooser).setFiles({ name: 'prova.png', mimeType: 'image/png', buffer: bytes });
}
test.beforeEach(async ({ page }) => {
  await catalogoModelliFisso(page, [{ id: 'google/gemini-3.8-flash', nome: 'Google: Gemini 3.8 Flash', provider: 'google', contextLength: 1000000 }]);
  await page.route('**/api/v1/sessions/image-proof-*/events*', flussoConConfine);
  await page.route('**/api/v1/chat-images', r => r.fulfill({ json: envelope(image) }));
  await page.route('**/api/v1/chat-images/' + image.id, r => r.fulfill({ contentType: 'image/png', body: bytes }));
  await page.goto('/');
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await apri(page);
  await events(page, [{ type: 'RunStarted', input: { consegna: 'Ciao' } }, { type: 'RunFinished' }]);
});

test('IMAGE-08 seguito mostra la foto fuori dalla bolla, apre il dialogo e ritorna al fuoco', async ({page}) => {
  let submitted;
  await page.route('**/api/v1/sessions/image-proof-prima/resume', r => { submitted = r.request().postDataJSON(); return r.fulfill({ json: envelope({sessionId:'image-proof-prima'}) }); });
  await attach(page);
  await expect(page.locator('.talos-image-card--compact')).toBeVisible();
  await page.getByRole('textbox', {name:'Messaggio', exact:true}).fill('Guarda questa foto per favore');
  await page.getByRole('textbox', {name:'Messaggio', exact:true}).press('Enter');
  const preview = page.locator('#conversation .talos-image-card');
  await expect(preview).toBeVisible();
  /* ⛔ 08/10/2026 (bugfixer): l'invio salva prima le impostazioni della sessione (POST …/settings) e POI chiede il giro (…/resume);
     l'anteprima compare prima di entrambe. Misurato: anteprima a +0 ms, resume a +10 ms ⇒ la richiesta si ASPETTA, non si legge. */
  await expect.poll(() => submitted?.immagini, { message: 'il giro chiesto porta la foto' }).toEqual([{id:image.id}]);
  expect(await preview.evaluate(el => !el.closest('.message-bubble'))).toBe(true);
  await preview.click();
  await expect(page.getByRole('dialog', {name:'Immagine: prova.png'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toBeFocused();
  await apri(page, 'altra'); await apri(page);
  await events(page, [{type:'RunStarted', input:{consegna:'Guarda questa foto per favore',immagini:[image]}},{type:'RunFinished'}]);
  await expect(preview).toBeVisible();
});

test('NATIVE-UI-01 la testata del giro atteso segue il modello attestato dal server', async ({page}) => {
  await events(page,[{type:'TextMessageContent',messageId:'old',delta:'Risposta precedente'},{type:'RunFinished'}]);
  await page.route('**/api/v1/sessions/image-proof-prima/resume', r => r.fulfill({json:envelope({sessionId:'image-proof-prima'})}));
  await page.getByRole('textbox',{name:'Messaggio',exact:true}).fill('Guarda di nuovo la foto');
  await page.getByRole('textbox',{name:'Messaggio',exact:true}).press('Enter');
  const headers = page.locator('#conversation [data-turno="talos"] .talos-message__meta');
  const old = await headers.first().textContent();
  await events(page,[{type:'RunStarted',input:{seguito:true,consegna:'Guarda di nuovo la foto'},contesto:{modello:'anthropic:claude-sonnet-5'}}]);
  await expect(headers.last()).toContainText('claude-sonnet-5');
  await expect(headers.first()).toHaveText(old);
});

test('NATIVE-UI-02 la scheda del fornitore diretto cerca e salva il modello scelto senza esporre la chiave', async ({page}) => {
  let saved;
  await page.route('**/api/v1/providers', r=>r.fulfill({json:envelope({items:[{id:'gemini',label:'Gemini',keyConfigured:true}]})}));
  await page.route('**/api/v1/providers/gemini/models', r=>r.fulfill({json:envelope({provider:'gemini',modelli:[{id:'gemini:gemini-3.8-flash',nome:'Gemini Flash',provider:'gemini',contextLength:1000000}]})}));
  await page.route('**/api/v1/sessions/image-proof-prima/settings',r=>{saved=r.request().postDataJSON();return r.fulfill({json:envelope({ok:true,...saved})});});
  /* ⛔ AGGIORNATA il 15/10/2026 (bugfixer) — il difetto era della PROVA, non del prodotto. Dall'11/10/2026 (d40c5bf00,
     `chat-foot.js:192-198`, «il prefisso `fornitore:` è instradamento, non il nome del modello: via») la pillola dice
     «gemini-3.8-flash» anche per il modello diretto `gemini:gemini-3.8-flash`, e l'identificatore intero sta nel suggerimento
     (`chat-foot.js:503-505`). La prova cercava ancora un pulsante «gemini:gemini-3.8-flash»: rossa identica su 5793bd468 e su
     2bd1b3e27. Il nome a schermo è lo STESSO prima e dopo (google/… e gemini:… finiscono tutti e due in «gemini-3.8-flash»),
     quindi il salvataggio si prova sul suggerimento, letto PRIMA e DOPO: senza il «prima» la prova passerebbe anche senza
     salvare niente. ⛔ Owner 13/10/2026 sera (D7, punto 7): «la pillola del modello per un fornitore DIRETTO dice anche da dove
     arriva (es. "Gemini · gemini-3.8-flash")» — fatto in L3-10 (15/10/2026, `nomePillolaModello` in app.js): l'ultima riga ora
     pretende il nome CON l'origine, e il «prima» (OpenRouter) resta senza. */
  const pillola = page.locator('[data-open-sheet="model"]');
  await expect(pillola).toHaveAttribute('title', 'Cambia modello · google/gemini-3.8-flash');
  /* 07/11/2026 (curatore, rossa del treno M): 68ebab480 (revisione d'uso 04/11, reperto 11) — la pillola dice il nome del catalogo
     («Gemini 3.8 Flash», da `adottaCatalogoModelli` + `nomeBreve` di selettore-modelli.js:80-83), non più l'id: l'id resta nel suggerimento. */
  await page.getByRole('button',{name:'Gemini 3.8 Flash',exact:true}).click();
  // ⛔ AGGIORNATA il 18/09/2026 — il difetto era della PROVA, non del prodotto.
  // «Diretti» non è più una scheda: l'owner l'11/09/2026 ha chiesto una tab PER FORNITORE
  // («diretti deve diventare per provider, quindi una tab dedicata per gemini openai e
  // anthropic»). Fonte nel prodotto: `src/components/fonti-modelli.js:5-8` e
  // `src/legacy/app.js:5779` («Diretti NON È PIÙ UNA SCHEDA: sono tre»).
  // Ricerca 18/09/2026 — playwright.dev/docs/api/class-locator: con `getByRole` il `name`
  // accetta una RegExp «to match the accessible name» e `exact` è IGNORATO quando la regex
  // c'è; la regex è la forma giusta quando il nome varia «following a predictable pattern»,
  // cioè qui, dove il conteggio fa parte del nome. Mai `.first()`/`.nth()`.
  // ⛔ Il nome accessibile della tab porta il CONTEGGIO («Gemini 1»): serve un prefisso,
  // non `exact` — che qui fallirebbe come falliva `/Diretti/`.
  await page.getByRole('tab',{name:/^Gemini/}).click();
  await page.getByRole('searchbox').fill('gemini');
  await page.getByRole('option',{name:/Gemini Flash gemini:gemini-3.8-flash/}).click();
  /* ⛔ AGGIORNATA il 29/10/2026 — il difetto era della PROVA: nel selettore nuovo (bozzetto approvato dall'owner, «Sì, implementala»)
     un clic SEGNA il modello e il pulsante del piede lo APPLICA (SEL-BOZZ-06); il doppio clic sceglie e chiude. Si preme il pulsante
     per il suo attributo, non per la parola (che cambia con la lingua). */
  await page.locator('#veloModello .talos-dialog__footer [data-chiudi="veloModello"]').click();
  await expect.poll(()=>saved?.modello).toBe('gemini:gemini-3.8-flash');
  await expect(pillola, 'il modello salvato è quello diretto: lo dice il suggerimento').toHaveAttribute('title', 'Cambia modello · gemini:gemini-3.8-flash');
  /* owner 28/10/2026 (parità col Mobile): nella pillola SOLO il nome; l'origine diretta la dice il LOGO della via d'accesso (supera L3-10) */
  /* 68ebab480 (reperto 11): anche il diretto scelto dal selettore registra il suo nome (app.js voceDiModello), qui «Gemini Flash» */
  await expect(page.getByRole('button',{name:'Gemini Flash',exact:true}), 'a schermo solo il nome del modello').toBeVisible();
  await expect(pillola.locator(':scope > [data-via-del-modello="gemini"]'), 'e il logo della via diretta').toHaveCount(1);
  await expect(page.getByRole('button',{name:'gemini:gemini-3.8-flash',exact:true}), 'mai il prefisso d’instradamento grezzo').toHaveCount(0);
});

test('IMAGE-11 upload in corso blocca invio e non entra nella sessione successiva', async ({page}) => {
  let release; const pending = new Promise(resolve => release = resolve);
  await page.route('**/api/v1/chat-images', async r => { await pending; await r.fulfill({json:envelope(image)}); });
  await attach(page);
  await expect(page.getByRole('button',{name:'Invia',exact:true})).toBeDisabled();
  await apri(page,'seconda');
  release();
  await expect(page.getByRole('button',{name:'Invia',exact:true})).toBeEnabled();
  await expect(page.locator('.talos-image-card--compact')).toHaveCount(0);
});

test('IMAGE-12 risposta resume tardiva non riapre la sessione precedente', async ({page}) => {
  let release; const pending = new Promise(resolve => release = resolve);
  let arrived = false;
  await page.route('**/api/v1/sessions/image-proof-prima/resume', async r => { arrived = true; await pending; await r.fulfill({json:envelope({sessionId:'image-proof-prima'})}); });
  await page.getByRole('textbox',{name:'Messaggio',exact:true}).fill('Continuiamo?');
  await page.getByRole('textbox',{name:'Messaggio',exact:true}).press('Enter');
  await expect.poll(() => arrived).toBe(true);
  await apri(page,'seconda'); release();
  await expect.poll(() => page.evaluate(() => window.__talosHarnessUiRuntime.realSessionState.id)).toBe('image-proof-seconda');
  await expect(page.getByRole('heading',{name:'seconda',exact:true,level:1})).toBeVisible();
});

for (const via of ['Control+Enter','Enter']) test(`IMAGE-13 ${via} accoda anche i pixel`, async ({page}) => {
  let submitted;
  await page.route('**/api/v1/sessions/image-proof-prima/queue', r => { submitted = r.request().postDataJSON(); return r.fulfill({json:envelope({accodato:true,coda:1})}); });
  await apri(page,'altra');
  await apri(page,'prima',false);
  await events(page,[{type:'RunStarted',input:{consegna:'Aspetta un momento'}}]);
  await attach(page); await expect(page.locator('.talos-image-card--compact')).toBeVisible();
  const composer = page.getByRole('textbox',{name:'Messaggio',exact:true});
  await composer.fill('Poi guarda anche questa');
  await composer.press(via);
  await expect.poll(() => submitted?.immagini).toEqual([{id:image.id}]);
  await expect(page.locator('.talos-image-card--compact')).toHaveCount(0);
});
