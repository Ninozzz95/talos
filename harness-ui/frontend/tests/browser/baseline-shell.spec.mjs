import { expect, test } from '@playwright/test';
import { apriPiegaContesto, righeIndice } from '../fixtures/pannello-contesto-prove.mjs'; // pannello v2: le righe di oggi stanno in pieghe
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { catalogoModelliFisso } from './fixtures/catalogo-modelli-fisso.mjs';
import { fornitoreCollegato } from './fixtures/fornitore-collegato.mjs';

/*
 * ⛔⛔ 18/09/2026 — LA v2 ATTERRA SULLA HOME: LA CHAT SI APRE CON UN GESTO.
 *
 * Misurato con la sonda del 18/09 (store vuoto della suite, 1440×900) e con le foto dei rossi:
 * dopo `goto('/')` la app mostra la **Home** (`#schermoHome` visibile, composer e conversazione
 * presenti ma NASCOSTI, `realSessionState.id` null). Con un clic sulla voce «Conversazioni»
 * (`.talos-nav-item[data-vaia="chat"]`) la chat si apre anche senza sessione: composer e invio
 * visibili, `#schermoChat` attivo. ⇒ I test che misuravano subito dopo il `goto` misuravano il
 * velo d'avvio: misure a zero (`width: 0`, `treeNodes: 0`) e timeout su clic e `fill`, non difetti
 * di prodotto.
 *
 * Ricerca 18/09/2026 — la pratica corrente è aspettare il CONTENUTO VERO (o un segnale di
 * prontezza esplicito), mai la sparizione del velo, mai `networkidle` (che con polling e
 * websocket non arriva mai): Playwright «Best practices» e «Auto-waiting»; BrowserStack
 * «Playwright waits: auto-waiting, assertions»; tayyabakmal.com, «Test SPAs without race
 * conditions: 5 Playwright patterns» (aprile 2026), che nomina la corsa di idratazione come la
 * prima delle cinque.
 */
async function apriChat(page) {
  await page.goto('/');
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await expect(page.locator('#schermoChat')).toBeVisible();
}

/*
 * ⛔⛔ 18/09/2026 — LA MIGRAZIONE DEI SELETTORI DEL CUTOVER (i 43 rossi di baseline-shell).
 *
 * Causa comune, misurata con `sonda-selettori.mjs` / `sonda-selettori2.mjs` /
 * `sonda-baseline1.mjs` (porta 4197, store vuoto) e letta dai messaggi d'errore veri
 * (`--reporter=line`): il guscio canonico ha sostituito i vecchi attributi e classi del
 * prototipo con quelli del mockup, e i test cercavano ancora i primi. Non è un difetto di
 * prodotto: è un puntatore morto, e un puntatore morto NON fallisce — trova zero nodi e
 * lascia passare una misura vuota (`width 0`, `getComputedStyle(null)`), che è il modo in
 * cui questi 43 rossi si presentavano.
 *
 * Le sostituzioni, ognuna con la sua misura:
 *  · `[data-vaia="impostazioni"]` → `[data-vaia="impostazioni"]`:
 *    `[data-open-view]` = **0 nodi** in tutto il documento, `[data-vaia]` = **33**;
 *    `[data-vaia="impostazioni"]` = 1 nodo, visibile. Le porte canoniche sono
 *    `button.talos-nav-item[data-vaia="<vista>"]` (src/components/guscio.js).
 *  · `[data-vaia="automazioni"]` → `[data-vaia="automazioni"]`: 1 nodo, NON visibile
 *    (la voce sta nella barra secondaria chiusa) ⇒ resta il clic via `evaluate`, che è la
 *    forma che il test usava già.
 *  · `#schermoChat .mode-tab[data-vaia="chat"]` → `#schermoChat .mode-tab[data-vaia="chat"]`:
 *    `.mode-tab[data-vaia="chat"]` = **4** nodi (le quattro strisce di schede: chat,
 *    terminale, review, browser, tutte con `data-vaia`), **0 visibili** prima di aprire la
 *    vista; `#schermoChat .mode-tab[data-vaia="chat"]` = **1**. Senza lo scope il
 *    `dispatchEvent` colpiva una scheda di un'altra superficie.
 *  · `.composer` → `#composerForm`: `.composer` = **0 nodi** (classe del prototipo
 *    scomparsa), `#composerForm.talos-composer` = 1, con figli
 *    `button.talos-resizer--composer`, `textarea.talos-composer__input`,
 *    `div.talos-composer__bar`. ⛔ La riga ~1812 misura il `.composer` del MOCKUP
 *    (`../mockup-originale/index.html`): quella resta com'è, è la pagina di riferimento.
 *  · `.talos-composer__bar` → `.talos-composer__bar`: **0 nodi** in tutto il documento.
 *  · `[data-settings-tab="X"]` → `#setting-tab-X`: `[data-settings-tab]` = 18 nodi di cui
 *    **8 dentro `#talos-legacy`** ⇒ ambiguo; le canoniche sono `#setting-tab-account`,
 *    `-models`, `-chat`, `-appearance`, una ciascuna e visibili.
 *  · `#inspector-tab-files` → `#inspector-tab-files`: 2 nodi (uno legacy) ⇒
 *    `strict mode violation`; la canonica è un id.
 *  · `#chatFullWidthToggle.check()/uncheck()` → clic su `#chatFullWidthToggle--calm`:
 *    l'input nativo è 0×0 con `aria-hidden="true"`/`tabindex="-1"`, e `check({force:true})`
 *    NON scavalca la visibilità (`locator.check: Element is not visible`, TimeoutError 30 s
 *    su COMPOSER-SHAPE-FULL-WIDTH-01); la faccia cliccabile è il `calm-check` da **42×25**
 *    (`role="switch"`) e il clic scrive la PROPRIETÀ `checked` (nessun attributo: `attr
 *    checked` resta `null`) — lo stato si legge con `toBeChecked()` sull'input nativo, e
 *    `aria-checked` passa a `"true"` sulla faccia. Misurato con `sonda-sheet-toggle.mjs`
 *    a 1920×1080 il 18/09/2026.
 *
 * ⛔⛔ 18/09/2026 — DUE CAMBI DI TESTO DELIBERATI DEL PRODOTTO (non difetti, non «aggiustamenti»).
 *
 *  · La pillola del modello mostra il NOME UMANO, e vuoto dice «Scegli il modello».
 *    `src/legacy/app.js:8393` — `nomeModelloBreve(state.model) || 'Scegli il modello'`, con il
 *    commento «05/9 Fase 2: il chip mostra il nome breve» — introdotto da `8413f8df` (05/09/2026,
 *    S-06 ChatFooter). La traduzione vive in UN posto solo, `src/components/chat-foot.js:67`
 *    (`nomeModelloUmano`: per un id remoto è l'ultimo segmento dopo `/`).
 *    ⇒ Misurato dal vivo con `sonda-pillola.mjs` (18/09, porta 4197): sessione con
 *    `modello: 'qwen/qwen3.8-flash'` → chip «**qwen3.8-flash**», `title` «Cambia modello ·
 *    qwen/qwen3.8-flash»; sessione senza modello → chip «Scegli il modello». I test pretendevano
 *    l'id grezzo e il segnaposto inglese «Seleziona modello».
 *  · I permessi si nominano in italiano, con la mappa in un posto solo: `src/components/politiche.js`
 *    («Workspace write» → «**Scrive nel progetto**», «Read only» → «Solo lettura», «On request» →
 *    «Chiede prima», «Full access» → «Accesso pieno»), introdotta da `9bc410b1` (07/09/2026) con la
 *    regola dell'owner «mai nomi tecnici a schermo». ⛔ Il VALORE che viaggia verso il kernel resta
 *    tecnico byte per byte: `corpoAvvio.permessi === 'Workspace write'` resta un'asserzione valida,
 *    ed è la ragione per cui convivono le due forme — l'etichetta è dell'interfaccia, il valore è
 *    del contratto.
 */
/*
 * 09/11/2026 (owner 19:33, 0.2.2): «Domande a tutta larghezza» è ACCESA di serie, e allarga le bolle della persona da sola. Le prove
 *   di «Chat a tutta larghezza» misurano l'effetto di QUESTO interruttore sulla bolla stretta: la spengono prima di aprire la pagina
 *   (solo se l'archivio è vuoto, così la ricarica trova ciò che la pagina ha salvato).
 */
async function bolleStrette(page) {
  await page.addInitScript(() => {
    try { if (!localStorage.getItem('talos.harness.desktop.settings.v1')) localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { userBubbleFullWidth: false } })); } catch { /* storage assente */ }
  });
}
const toggleFullWidth = (page) => page.locator('#chatFullWidthToggle');
const facciaFullWidth = (page) => page.locator('#chatFullWidthToggle--calm');
async function accendiFullWidth(page) {
  await facciaFullWidth(page).click();
  await expect(toggleFullWidth(page)).toBeChecked();
}
async function spegniFullWidth(page) {
  await facciaFullWidth(page).click();
  await expect(toggleFullWidth(page)).not.toBeChecked();
}

/*
 * ⛔⛔ 18/09/2026 — IL DRIVER DEI CONTROLLI «CALM» DELLE IMPOSTAZIONI.
 *
 * I `select` nativi delle impostazioni NON sono più cliccabili: `mountCalmControls`
 * (`public/app.js:42500-42560`) li nasconde (`data-calm-source`, `tabindex="-1"`,
 * `aria-hidden="true"`, `display:none`, 0×0 — misurato sulla 4199, `%TEMP%\corsia5\z6.log`)
 * e mette al loro posto una FACCIA cliccabile `button.calm-select[role="combobox"]` con
 * id `<nativo>--calm`. Un `selectOption()` su un nodo `display:none` va in timeout: è la
 * causa dei rossi COMPOSER-SHAPE-FULL-WIDTH-01, COMPOSER-MOCKUP-HEIGHT-01 e
 * DESKTOP-SETTINGS-PERSISTENCE-01.
 *
 * Il giro che il prodotto vuole è quello del pattern ARIA «combobox select-only»
 * (w3c/aria-at, `combobox-select-only` → `combobox-select-only.opening`, letto 18/09/2026):
 * si clicca la faccia, si aspetta la `listbox` VISIBILE, si clicca l'opzione per NOME, e la
 * listbox si richiude. Playwright: `getByRole(role, { name, exact })` confronta il NOME
 * ACCESSIBILE, non l'id o il testo grezzo (github.com/microsoft/playwright, letto 18/09/2026);
 * è la forma che sopravvive a un rifacimento degli id.
 *
 * ⇒ La funzione prende il VALORE dell'opzione (quello che il prodotto persiste) e legge dal
 * `<select>` NATIVO l'etichetta che il prodotto mostra in QUESTO momento: così il test non porta
 * nel proprio testo una parola tradotta. ⛔ Misurato il 18/09/2026: lo store isolato della suite
 * avvia il prodotto in INGLESE, la 4199 con lo store della corsia lo avvia in ITALIANO, e la
 * stessa lista offre «Compatta» in un caso e «Compact» nell'altro.
 * Fonti (lette il 18/09/2026): github.com/currents-dev/playwright-best-practices-skill,
 * `testing-patterns/i18n.md` («Hardcoded text assertions → Breaks in other locales → Use test IDs
 * or parameterize»); hyperping.com/blog/playwright-dropdown-guide (col `<select>` nativo il valore
 * sopravvive alla traduzione, il testo no); w3c/aria-at `combobox-select-only` (faccia → listbox
 * visibile → opzione per ruolo, il giro che il prodotto implementa); playwright.dev/docs/locators.
 * ⇒ Ritorna il NUMERO di opzioni con quell'etichetta esatta: zero significa «la voce non esiste in
 * questa lista», e chi chiama lo asserisce — è il verso in cui il test deve diventare rosso.
 * ⛔ Come ogni controllo di questa suite, vale NELLA SUA SCHEDA: la faccia è visibile solo
 * nella scheda che la contiene (misurato: un click sulla faccia della scheda «chat» mentre
 * si guarda «appearance» va in timeout a 30 s).
 */
async function scegliCalm(page, id, valore) {
  const faccia = page.locator(`#${id}--calm`);
  await faccia.scrollIntoViewIfNeeded();
  await faccia.click();
  const lista = page.locator(`#${id}--calm--listbox`);
  await lista.waitFor({ state: 'visible', timeout: 5000 });
  const etichetta = (await page.locator(`#${id} option[value="${valore}"]`).textContent()).trim();
  const opzione = lista.getByRole('option', { name: etichetta, exact: true });
  const conto = await opzione.count();
  await opzione.click();
  await expect(lista).toBeHidden();
  await expect(page.locator(`#${id}`)).toHaveValue(valore);
  return conto;
}

// Catalogo dei modelli fisso, mai la rete (giudice 18/12, cura 029): le rotte proprie dei test lo sostituiscono.
test.beforeEach(({ page }) => catalogoModelliFisso(page));

test('baseline desktop shell is served by the real harness server', async ({ page }) => {
  const response = await page.goto('/');
  expect(response?.ok()).toBe(true);
  await expect(page.locator('body')).toBeVisible();
  await expect(page.locator('#app, main, [role="main"], .app-shell').first()).toBeVisible();
});

test('production shell does not expose laboratory demo badges', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.demo-surface-badge')).toHaveCount(0);
});

test('VISUAL-CONTRAST-LIGHT-ASSISTANT-01 — il tema chiaro completa i token semantici e mantiene leggibile la risposta', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { colorMode: 'light' },
    }));
  });
  await page.goto('/');
  await page.locator('#conversation').evaluate((conversation) => {
    const article = document.createElement('article');
    article.className = 'message assistant-message compact-message';
    const copy = document.createElement('div');
    copy.className = 'assistant-copy';
    copy.dataset.contrastProbe = 'true';
    copy.textContent = 'Risposta TALOS leggibile nel tema chiaro.';
    article.append(copy);
    conversation.append(article);
  });

  const audit = await page.locator('[data-contrast-probe="true"]').evaluate((copy) => {
    const parseRgb = (value) => {
      const channels = (value.match(/[\d.]+/gu) || []).slice(0, 3).map(Number);
      return value.startsWith('color(srgb ') ? channels.map((channel) => channel * 255) : channels;
    };
    const luminance = (value) => {
      const channels = parseRgb(value).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const foreground = getComputedStyle(copy).color;
    const background = getComputedStyle(document.documentElement).backgroundColor;
    const lighter = Math.max(luminance(foreground), luminance(background));
    const darker = Math.min(luminance(foreground), luminance(background));
    const rootStyle = getComputedStyle(document.documentElement);
    return {
      foreground,
      background,
      ratio: (lighter + 0.05) / (darker + 0.05),
      tokens: Object.fromEntries([
        '--talos-assistant-text',
        '--talos-panel-soft',
        '--talos-card',
        '--talos-window-bg',
        '--talos-border-strong',
      ].map((name) => [name, rootStyle.getPropertyValue(name).trim()])),
    };
  });

  expect(audit.tokens['--talos-assistant-text']).not.toBe('');
  expect(audit.tokens['--talos-panel-soft']).not.toBe('');
  expect(audit.tokens['--talos-card']).not.toBe('');
  expect(audit.tokens['--talos-window-bg']).not.toBe('');
  expect(audit.tokens['--talos-border-strong']).not.toBe('');
  expect(audit.ratio).toBeGreaterThanOrEqual(4.5);
});

test('BACKGROUND-MOTION-COMPOSITOR-02 — lo sfondo si muove senza mutare lo style della radice a ogni frame', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false, pauseWhenHidden: true },
    }));
  });
  await apriChat(page);
  await page.waitForTimeout(250);
  /*
   * ⛔⛔ 18/09/2026 — `.scene-orb-a` NON ESISTE PIÙ: è un puntatore morto, non un difetto di
   * prodotto. `getComputedStyle(document.querySelector('.scene-orb-a'))` lancia
   * `TypeError: parameter 1 is not of type 'Element'` — è l'errore vero del rosso — e il censimento
   * lo conferma: `.scene-orb` = **0 nodi** (`sonda-interazioni-2.mjs`, porta 4197). Le classi del
   * prototipo sono sparite col cutover; il renderer canonico è UN canvas,
   * `canvas.talos-motion-canvas`, montato dal pacchetto (`src/motion/desktop-background.js:283`,
   * `mountStage`) e pilotato da `window.__talosDesktopMotion`.
   *
   * Il soggetto della prova resta quello che il nome dichiara — «lo sfondo si muove senza mutare
   * lo style della radice a ogni frame» — e si legge dallo stato che il componente ESPONE
   * (`status().frames` / `status().stages[].draws`), non dal pixel e non dal nome di
   * un'animazione CSS: ricerca 18/09/2026 (QASkills, «Visual Testing Animation Freeze
   * Strategies»; currents-dev/playwright-best-practices, `canvas-webgl.md`: niente asserzioni
   * pixel-perfect su un canvas, si asserisce lo stato esposto) e Playwright «Auto-waiting»
   * (l'auto-wait non vede i cicli rAF: si fa polling su un contatore).
   *
   * ⛔⛔⛔ E QUI LA PROVA RESTA ROSSA, PER UN DIFETTO DI PRODOTTO MISURATO — non per il test.
   * Misurato con `sonda-sfondo-4.mjs` (porta 4197, 1440×900, movimento acceso):
   *   · a carico: canvas 0×0 dentro `#schermoChat[hidden]` → `schedule()` non arma il ciclo
   *     (`desktop-background.js:237-242`);
   *   · aprendo la chat il canvas diventa **824×900** e il ResizeObserver chiama `prepare()`
   *     (`:261`), che DISEGNA (dt 0) e scrive `data-scene-status="animating"` — ma `prepare()` non
   *     riarma **mai** il ciclo: l'unico che lo fa è `schedule()`;
   *   · risultato a +1200 ms: `running: false`, `frames: 0`, `draws: 3`, e lo status che continua a
   *     dire `animating` — un esito stampato che non vale più ([[un-esito-stampato-dopo-un-errore-non-vale]]);
   *   · **controllo positivo**: `refresh()` (che chiama `schedule()`) riporta i fotogrammi a 22 in
   *     700 ms, e un giro di classe su `body` a 44 — quindi l'ambiente CONSEGNA fotogrammi e non è
   *     il throttling headless (che la ricerca 18/09/2026, zenn.dev «requestAnimationFrame…»,
   *     misura come 2 chiamate in 2 s con i flag di backgrounding mancanti);
   *   · andando via dalla chat e tornando: `frames: 45`, `running: false` — si spegne di nuovo.
   * ⇒ Con le impostazioni già caricate all'avvio (movimento ACceso: il caso dell'owner) lo sfondo
   *   resta FERMO per sempre, e nessuno se ne accorge perché lo status dichiara `animating`.
   *   La misura qui sotto è la prova: se diventa verde, il difetto è curato.
   */
  const canvas = page.locator('canvas.talos-motion-canvas');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toBeVisible();
  const stato = () => page.evaluate(() => {
    const status = window.__talosDesktopMotion?.status?.();
    return {
      rootStyle: document.documentElement.getAttribute('style') ?? '',
      running: status?.running ?? null,
      frames: status?.frames ?? -1,
      draws: status?.stages?.map((stage) => stage.draws) ?? [],
    };
  });
  const prima = await stato();
  await page.waitForTimeout(700);
  const dopo = await stato();
  /* Il controllo positivo si prende DOPO la misura (non la maschera) e serve al messaggio
     d'errore: senza di lui «0 fotogrammi» sarebbe indistinguibile da un ambiente che non ne
     consegna nessuno. */
  const controllo = await page.evaluate(async () => {
    window.__talosDesktopMotion.refresh();
    await new Promise((resolve) => setTimeout(resolve, 700));
    return window.__talosDesktopMotion.status().frames;
  });
  expect(dopo.rootStyle).toBe(prima.rootStyle);
  expect(dopo.rootStyle).not.toContain('--talos-motion-phase');
  expect(dopo.rootStyle).not.toContain('--talos-motion-x');
  expect(dopo.rootStyle).not.toContain('--talos-motion-y');
  await expect(canvas, 'il renderer canonico dichiara che la scena sta animando').toHaveAttribute('data-scene-status', 'animating');
  expect(
    dopo.frames,
    `lo sfondo dichiara «animating» e non disegna: frames ${prima.frames} → ${dopo.frames} in 700 ms, draws ${JSON.stringify(prima.draws)} → ${JSON.stringify(dopo.draws)}, running ${prima.running}/${dopo.running}. Controllo positivo: dopo refresh() i fotogrammi arrivano a ${controllo}, quindi l'ambiente consegna fotogrammi e il ciclo non è riarmato (prepare() non chiama schedule()).`,
  ).toBeGreaterThan(prima.frames);
});

test('BACKGROUND-MOTION-PERF-03 — lo sfondo non forza ricalcoli stile continui sul main thread', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false },
    }));
  });
  await page.goto('/');
  await page.waitForTimeout(500);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metric = (payload, name) => payload.metrics.find((entry) => entry.name === name)?.value ?? 0;
  const before = await cdp.send('Performance.getMetrics');
  await page.waitForTimeout(1500);
  const after = await cdp.send('Performance.getMetrics');
  const recalcStyleSeconds = metric(after, 'RecalcStyleDuration') - metric(before, 'RecalcStyleDuration');
  expect(recalcStyleSeconds).toBeLessThan(0.04);
});

/* ⛔ B1 (bugfixer, 08/10/2026): aprendo una chat da 1000 giri la colonna della conversazione cambia figli a ogni evento
   rigiocato, e lo sfondo rifaceva `prepare` (misura del contenitore + disegno) a ogni cambiamento: 2,7 s dei 5,7 s
   dell'apertura. Duecento cambiamenti, ciascuno in un compito suo come durante il rigioco: lo sfondo misura il contenitore
   al più una volta per fotogramma (si contano i fotogrammi passati intanto). Col codice di prima le misure sono ~200. */
test('BACKGROUND-MOTION-PERF-05 — una raffica di cambiamenti nella chat costa allo sfondo una misura per fotogramma, non una per cambiamento', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false },
    }));
    const originale = Element.prototype.getBoundingClientRect;
    window.__misureChat = 0;
    Element.prototype.getBoundingClientRect = function misura(...argomenti) {
      if (this.id === 'schermoChat') window.__misureChat += 1;
      return originale.apply(this, argomenti);
    };
  });
  await apriChat(page);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await expect(page.locator('#schermoChat > canvas.talos-motion-canvas')).toBeVisible();
  const esito = await page.evaluate(async () => {
    const colonna = document.querySelector('#conversation');
    await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
    let fotogrammi = 0; let attivo = true;
    const conta = () => { if (!attivo) return; fotogrammi += 1; requestAnimationFrame(conta); };
    requestAnimationFrame(conta);
    window.__misureChat = 0;
    const aggiunti = [];
    for (let i = 0; i < 200; i += 1) {
      const nodo = document.createElement('div');
      nodo.dataset.provaSfondo = String(i);
      colonna.append(nodo);
      aggiunti.push(nodo);
      await new Promise((fatto) => setTimeout(fatto, 0));
    }
    await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
    attivo = false;
    const misure = window.__misureChat;
    // e dopo la raffica lo sfondo continua a rispondere: un cambiamento in più, una misura in più
    window.__misureChat = 0;
    aggiunti.at(-1).remove();
    await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
    const misureDopo = window.__misureChat;
    for (const nodo of aggiunti) nodo.remove();
    return { misure, fotogrammi, misureDopo };
  });
  expect(esito.misure, `200 cambiamenti in ${esito.fotogrammi} fotogrammi: lo sfondo ha misurato la chat ${esito.misure} volte`).toBeGreaterThan(0);
  expect(esito.misureDopo, 'finita la raffica, un cambiamento nella chat si fa ancora sentire dallo sfondo').toBeGreaterThan(0);
  expect(esito.misure, `200 cambiamenti in ${esito.fotogrammi} fotogrammi: lo sfondo ha misurato la chat ${esito.misure} volte`).toBeLessThanOrEqual(esito.fotogrammi + 2);
});

/* ⛔ B1 (bugfixer, 08/10/2026): aprendo una chat da 1000 giri il compositore e il piede si riscrivevano a ogni evento
   rigiocato (124.550 mutazioni nella pagina, 103.000 fuori dalla chat). Durante la rigiocata ora si aggiornano una volta
   per fotogramma; fuori restano immediati. Si legge con `takeRecords()` subito dopo la chiamata: niente rinvio da indovinare. */
test('B1-INTERFACCIA-RIGIOCATA-06 — durante la storia il compositore si aggiorna una volta per fotogramma, fuori subito', async ({ page }) => {
  await apriChat(page);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  const esito = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    const sessione = runtime.realSessionState;
    const bersagli = [document.querySelector('#composerForm'), document.querySelector('#schermoChat .talos-chat-foot')].filter(Boolean);
    let richiamate = 0;
    const osservatore = new MutationObserver(() => { richiamate += 1; });
    for (const nodo of bersagli) osservatore.observe(nodo, { subtree: true, childList: true, attributes: true, characterData: true });
    const prima = sessione.inRigiocata;
    try {
      sessione.inRigiocata = true;
      runtime.syncRunComposerState();
      const subitoInStoria = osservatore.takeRecords().length;
      await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
      let fotogrammi = 0; let attivo = true;
      const conta = () => { if (!attivo) return; fotogrammi += 1; requestAnimationFrame(conta); };
      requestAnimationFrame(conta);
      osservatore.takeRecords(); richiamate = 0;
      for (let i = 0; i < 200; i += 1) { runtime.syncRunComposerState(); await new Promise((fatto) => setTimeout(fatto, 0)); }
      await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
      attivo = false;
      const raffica = richiamate;
      // un aggiornamento lasciato in attesa dalla storia, poi la storia finisce: la chiamata immediata lo cancella
      runtime.syncRunComposerState();
      sessione.inRigiocata = false;
      runtime.syncRunComposerState();
      const subitoFuori = osservatore.takeRecords().length;
      await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
      const ritardatari = osservatore.takeRecords().length;
      // e un lavoro che PORTA un valore (il contesto del giro): quello rimasto in attesa dalla storia non sovrascrive il nuovo
      const contesto = (nome) => ({ progetto: nome, cartella: `C:\\prove\\${nome}`, branch: nome, worktree: null });
      sessione.inRigiocata = true;
      runtime.handleRealEvent({ type: 'RunStarted', threadId: 'b1-thread', runId: 'b1-run-a', contesto: contesto('progetto-storia'), _sequenza: 96001 }, sessione.generation);
      const ambienteInStoria = document.querySelector('#envWorkspace')?.textContent ?? null;
      sessione.inRigiocata = false;
      runtime.handleRealEvent({ type: 'RunStarted', threadId: 'b1-thread', runId: 'b1-run-b', contesto: contesto('progetto-diretta'), _sequenza: 96002 }, sessione.generation);
      const ambienteSubito = document.querySelector('#envWorkspace')?.textContent ?? null;
      await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
      const ambienteDopo = document.querySelector('#envWorkspace')?.textContent ?? null;
      // review della sessione desktop: un contesto in attesa dalla storia della sessione A, poi si passa a un'altra sessione
      // (una generazione nuova, come fa `passaASessione`): nel fotogramma quel lavoro non vale più e il pannello non mostra A
      const generazioneDiA = sessione.generation;
      sessione.inRigiocata = true;
      runtime.handleRealEvent({ type: 'RunStarted', threadId: 'b1-thread', runId: 'b1-run-c', contesto: contesto('progetto-di-un-altra-sessione'), _sequenza: 96003 }, generazioneDiA);
      sessione.generation = generazioneDiA + 1;
      await new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
      const ambienteDopoCambio = document.querySelector('#envWorkspace')?.textContent ?? null;
      sessione.generation = generazioneDiA;
      return { subitoInStoria, raffica, fotogrammi, subitoFuori, ritardatari, ambienteInStoria, ambienteSubito, ambienteDopo, ambienteDopoCambio, bersagli: bersagli.length };
    } finally {
      sessione.inRigiocata = prima;
      osservatore.disconnect();
    }
  });
  expect(esito.bersagli, 'compositore e piede ci sono').toBe(2);
  expect(esito.subitoInStoria, 'durante la storia la chiamata non scrive subito').toBe(0);
  expect(esito.raffica, `200 chiamate in ${esito.fotogrammi} fotogrammi: ${esito.raffica} aggiornamenti`).toBeGreaterThan(0);
  expect(esito.raffica, `200 chiamate in ${esito.fotogrammi} fotogrammi: ${esito.raffica} aggiornamenti`).toBeLessThanOrEqual(esito.fotogrammi + 2);
  expect(esito.subitoFuori, 'finita la storia la chiamata scrive subito, come prima').toBeGreaterThan(0);
  expect(esito.ritardatari, 'l\'aggiornamento rimasto in attesa dalla storia non torna dopo a riscrivere').toBe(0);
  expect(esito.ambienteInStoria, 'durante la storia il pannello Ambiente aspetta il fotogramma').not.toBe('progetto-storia');
  expect(esito.ambienteSubito, 'finita la storia il pannello Ambiente si aggiorna subito').toBe('progetto-diretta');
  expect(esito.ambienteDopo, 'il contesto rimasto in attesa dalla storia non sovrascrive quello nuovo').toBe('progetto-diretta');
  expect(esito.ambienteDopoCambio, 'il contesto in attesa di un\'altra sessione non si dipinge in questa').not.toBe('progetto-di-un-altra-sessione');
});

/* ⛔ B2 (bugfixer, 08/10/2026): in una risposta lunga dentro una chat da 1000 giri il segnavia si ricalcolava ~45 volte al
   secondo e riscriveva su ogni voce indice, lato, tono, etichetta e tab-stop identici: 273.600 mutazioni in 38 s. Un
   ricalcolo con voci identiche non deve toccare nessun attributo dei bottoni. Col codice di prima: tutti riscritti. */
test('B2-SEGNAVIA-07 — un ricalcolo del segnavia con le stesse voci non riscrive nessun attributo', async ({ page }) => {
  await apriChat(page);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  await page.evaluate(() => {
    const r = window.__talosHarnessUiRuntime;
    for (const e of [
      { type: 'RunStarted', input: { consegna: 'Primo messaggio per il segnavia.' }, _sequenza: 98001 },
      { type: 'TextMessageContent', messageId: 'b2-t1', delta: 'Prima risposta.', _sequenza: 98002 },
      { type: 'TextMessageEnd', messageId: 'b2-t1', _sequenza: 98003 },
      { type: 'RunFinished', _sequenza: 98004 },
      { type: 'RunStarted', input: { consegna: 'Secondo messaggio per il segnavia.', seguito: true }, _sequenza: 98005 },
      { type: 'TextMessageContent', messageId: 'b2-t2', delta: 'Seconda risposta.', _sequenza: 98006 },
      { type: 'TextMessageEnd', messageId: 'b2-t2', _sequenza: 98007 },
      { type: 'RunFinished', _sequenza: 98008 },
    ]) r.handleRealEvent(e, r.realSessionState.generation);
  });
  const voci = page.locator('.talos-cronologia__voce');
  await expect.poll(() => voci.count(), { message: 'premessa: il segnavia ha almeno due voci' }).toBeGreaterThanOrEqual(2);
  const esito = await page.evaluate(async () => {
    const due = () => new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto)));
    await due();
    const nav = document.querySelector('.talos-cronologia__voce').closest('nav') || document.querySelector('.talos-cronologia');
    // sotto carico la voce attiva può ancora spostarsi (scorrimento in coda): quello è un cambiamento VERO. Si aspetta
    // che il segnavia stia fermo per 10 fotogrammi di fila (al massimo 4 s) prima di misurare la riscrittura a vuoto.
    let ultimo = performance.now();
    const quiete = new MutationObserver(() => { ultimo = performance.now(); });
    quiete.observe(nav, { subtree: true, attributes: true });
    const inizio = performance.now();
    let fermi = 0;
    while (fermi < 10 && performance.now() - inizio < 4000) {
      const prima = ultimo;
      await new Promise((fatto) => requestAnimationFrame(fatto));
      fermi = ultimo === prima ? fermi + 1 : 0;
    }
    quiete.disconnect();
    const record = [];
    const oss = new MutationObserver((lista) => { for (const r of lista) if (r.type === 'attributes') record.push(`${r.attributeName}`); });
    oss.observe(nav, { subtree: true, attributes: true });
    // un nodo che NON è un turno: il segnavia si ricalcola (osserva la conversazione) con le stesse voci
    const intruso = document.createElement('div');
    document.querySelector('#conversation').append(intruso);
    await due();
    const conRicalcolo = record.length;
    intruso.remove();
    await due();
    oss.disconnect();
    return { conRicalcolo, voci: document.querySelectorAll('.talos-cronologia__voce').length, attributi: [...new Set(record)] };
  });
  expect(esito.voci).toBeGreaterThanOrEqual(2);
  expect(esito.conRicalcolo, `attributi riscritti senza un cambiamento: ${esito.attributi.join(', ')}`).toBe(0);
});

test('BACKGROUND-MOTION-PAUSE-04 — static e visibility usano uno stato di pausa esplicito', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'static', reducedMotion: false, pauseWhenHidden: true },
    }));
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(/background-motion-paused/);
  /*
   * ⛔⛔ 18/09/2026 — QUESTA PROVA ERA VERDE PER VACUITÀ, e vale la pena scriverlo perché è la
   * stessa malattia di «un elenco vuoto non limita, allarga». Il corpo era:
   *
   *     const stati = await page.locator('.scene-orb').evaluateAll((orbs) => ...);
   *     expect(stati.every(({ animationName, animationPlayState }) => ...)).toBe(true);
   *
   * `.scene-orb` = **0 nodi** nel guscio canonico (le classi del prototipo non esistono più:
   * misurato con `sonda-interazioni-2.mjs`, porta 4197, modalità `static` — `.scene-orb` 0,
   * `.scene-orb-a` assente), quindi `stati` era `[]` e `[].every(...)` è **`true` per
   * costruzione**: la prova passava qualunque cosa facesse il prodotto. Ricerca 18/09/2026 — MDN,
   * `Array.prototype.every`: «for an empty array, it returns **true** … it is vacuously true that
   * all elements of the empty set satisfy any given condition», con la mitigazione indicata:
   * controllare la lunghezza prima di chiamare `every()`. Qui la si applica alla radice: non si
   * usa più `every()` su un elenco che può essere vuoto.
   *
   * Il segnale vero è il canvas canonico, che lo stato lo DICHIARA: misurato a 1440×900 con
   * `motionMode: 'static'` — Home E chat — `canvas.talos-motion-canvas` con
   * `data-scene-status="static"`, `running: false`, `frames: 0`. E la parte che la prova vecchia
   * non poteva vedere: i fotogrammi NON devono avanzare. Ricerca 18/09/2026 (QASkills, «Visual
   * Testing Animation Freeze Strategies»; currents-dev/playwright-best-practices,
   * `canvas-webgl.md`): su un canvas non si asserisce il pixel né il nome di un'animazione CSS —
   * si asserisce lo **stato esposto** dal componente.
   */
  const canvas = page.locator('canvas.talos-motion-canvas');
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute('data-scene-status', 'static');
  const fotogrammi = () => page.evaluate(() => window.__talosDesktopMotion?.status?.().frames ?? -1);
  const primo = await fotogrammi();
  await page.waitForTimeout(600);
  const secondo = await fotogrammi();
  expect(secondo, `un fondo in pausa non disegna: frames ${primo} → ${secondo}`).toBe(primo);
  /* E la stessa cosa in chat: la pausa non è «solo un po' di Home». */
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await expect(page.locator('#schermoChat')).toBeVisible();
  await expect(canvas).toHaveAttribute('data-scene-status', 'static');
  const terzo = await fotogrammi();
  await page.waitForTimeout(600);
  expect(await fotogrammi(), 'nemmeno in chat il fondo statico disegna').toBe(terzo);
  await expect(page.locator('html')).toHaveClass(/background-motion-paused/);
});

test('LAG-INTERACTION-DIALOG-38 — una modale pausa lo sfondo e la chiusura lo riprende', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false },
    }));
  });
  await apriChat(page);
  const root = page.locator('html');
  await expect(root).toHaveClass(/background-motion-active/);
  await expect(root).not.toHaveClass(/background-motion-paused/);

  /*
   * ⛔⛔ 18/09/2026 — LA PORTA È CAMBIATA, IL SEGNALE NO. `#commandPaletteBtn` esiste ma è
   * `display:none`: `locator.click` va in timeout con «element is not visible» (l'errore vero del
   * rosso), e le quattro copie canoniche di `[data-azione="comandi"]` misurano 0×0. La porta VIVA è
   * la scorciatoia **Ctrl+K** (`src/components/scorciatoie.js:163` → handler `app.js:21883`), che
   * apre il VELO canonico `#veloComandi` — non il `<dialog>` legacy `#commandDialog`, che resta
   * 0×0 e `hidden`. Misurato con `sonda-interazioni-2.mjs` (porta 4197, 1440×900, 18/09/2026):
   * dopo Ctrl+K il velo è **1440×900, hidden:false**, e `[data-chiudi="veloComandi"]` è
   * l'**unica** chiusura (1 nodo, visibile); `#commandDialog` 0×0.
   */
  await page.keyboard.press('Control+k');
  await expect(page.locator('#veloComandi')).toBeVisible();

  // Il renderer deve fermarsi davvero dietro la modale, oltre a pubblicare lo stato.
  await expect(root).toHaveClass(/background-motion-active/);
  await expect(root).toHaveClass(/background-motion-paused/);
  await expect.poll(() => page.evaluate(() => window.__talosDesktopMotion.status().running)).toBe(false);

  await page.locator('[data-chiudi="veloComandi"]').click();
  await expect(page.locator('#veloComandi')).toBeHidden();
  await expect(root).toHaveClass(/background-motion-active/);
  await expect(root).not.toHaveClass(/background-motion-paused/);
  await expect.poll(() => page.evaluate(() => window.__talosDesktopMotion.status().running)).toBe(true);
});

test('LAG-INTERACTION-SCROLL-39 — lo scroll pausa lo sfondo solo durante il gesto', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1,
      appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false },
    }));
  });
  await apriChat(page);
  const root = page.locator('html');
  /*
   * ⛔ 18/09/2026 — LO SCROLLER VERO NON È `#conversation`. Misurato con `sonda-interazioni-2.mjs`
   * (porta 4197, 1440×900): `#conversation` è **709×0** con `overflow-y: visible` — la rotella
   * sopra un nodo alto zero non scorre niente, e `scrollTop` resta 0 (è l'errore vero del rosso:
   * `Expected: > 0 · Received: 0`, timeout 5 s sul predicato). Chi scorre è `.talos-conversation`:
   * **824×700, `overflow-y: auto`**, `scrollTop` 0 → 420 con la stessa rotella.
   * Le due classi `.talos-conversation` sono due nodi (`.talos-conversation--empty` è lo stato
   * vuoto, 824×700 pure lui): il modificatore è l'unica differenza, quindi il locator si restringe
   * NEL SELETTORE e non con `.first()` — è la differenza semantica, non l'ordine.
   * Ricerca 18/09/2026: Playwright «Locators» (strict mode; «be specific»), già applicata sopra per
   * `.mode-tab[data-vaia]`.
   */
  const conversation = page.locator('.talos-conversation:not(.talos-conversation--empty)');
  await expect(conversation).toHaveCount(1);
  await conversation.evaluate((element) => {
    const spacer = document.createElement('div');
    spacer.style.height = '2400px';
    spacer.setAttribute('aria-hidden', 'true');
    element.append(spacer);
  });
  await expect(root).toHaveClass(/background-motion-active/);
  await expect(root).not.toHaveClass(/background-motion-paused/);

  const box = await conversation.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 420);
  /*
   * ⛔ 18/09/2026 — L'ORDINE DELLE DUE PROVE È UNA MISURA, NON UN GUSTO. La pausa dura
   * `BACKGROUND_SCROLL_RESUME_DELAY_MS = 220` (`app.js:14727`), e la si vede accesa a **+80 ms**
   * dalla rotella e già spenta a **+300 ms** (`sonda-interazioni-2.mjs`). Se si aspettasse prima il
   * `scrollTop` (che il poll risolve in ~100-150 ms), l'asserzione sulla pausa arriverebbe a
   * finestra quasi chiusa e diventerebbe intermittente: si prova PRIMA la classe, che è l'effetto
   * del gesto, e solo dopo la posizione.
   */
  await expect(root).toHaveClass(/background-motion-paused/);
  await expect.poll(() => conversation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(root).toHaveClass(/background-motion-active/);
  await expect(root).not.toHaveClass(/background-motion-paused/, { timeout: 1_000 });
});

test('FILE-EXPLORER-TOOLBAR-05 — la sidebar Files espone i quattro comandi e li disabilita senza sessione', async ({ page }) => {
  await apriChat(page);
  await page.locator('#inspector-tab-files').click();
  /*
   * ⛔ 18/09/2026 — PO-30, fetta 1 (owner 17/09/2026, `index.template.html:1247-1256`): i CINQUE
   * comandi a icona affiancati sono diventati DUE menu — «+» `#fileTreeAdd` → `#menuFileNuovo`,
   * «⋯» `#fileTreeMore` → `#menuFileAltro` — e due etichette sono cambiate: «Aggiorna file» →
   * **«Rileggi la cartella»**, «Comprimi cartelle» → **«Chiudi tutte le cartelle»**. I quattro id
   * (`#fileTreeNewFile`, `#fileTreeNewFolder`, `#fileTreeRefresh`, `#fileTreeCollapse`) sono gli
   * stessi di prima: è cambiato il posto, non il comando (le vecchie etichette sopravvivono solo
   * nel mockup, `mockup/talos-mockup.html:3470`).
   * ⇒ Il vecchio `getByRole('button', { name: 'Aggiorna file' })` non poteva più trovarle, per DUE
   * ragioni indipendenti, entrambe documentate (Playwright, guida «Locators» / getByRole, letta
   * 18/09/2026 — https://playwright.dev/docs/locators#locate-by-role): le voci portano
   * `role="menuitem"` (non `button`), e stanno dentro un `popover` CHIUSO, che il selettore di
   * ruolo scarta perché fuori dall'albero di accessibilità. Qui si interrogano per id: è l'oggetto
   * vero, non il suo ruolo, e regge anche a popover chiuso.
   *
   * ⛔ L'ASSERZIONE `toBeDisabled()` RESTA, e oggi è ROSSA per un difetto di PRODOTTO, non di test.
   * MISURATO il 18/09/2026 (porta 4197, store vuoto, `realSessionState.id === null`, scheda File
   * aperta): `#fileTreeAdd` 40×32 `disabled:false`, `#fileTreeMore` 40×32 `disabled:false`, e il
   * menu «+» si apre davvero — i quattro comandi sono cliccabili SENZA sessione. La regola del
   * prodotto è l'opposta ed è scritta due volte: `syncFileTreeToolbar()` (`src/legacy/app.js:14124`)
   * spegne gli stessi sette bottoni quando non c'è una sessione vera, e il suo commento di
   * chiamata (`src/legacy/app.js:11932-11945`) dice perché. Il punto è che quella chiamata vive in
   * `resettaSuperficiRealiDedicate()`, che parte SOLO da una sessione precedente
   * (`src/legacy/app.js:17413`), e `renderizzaAlberoRealeUnaVolta()` esce PRIMA di sincronizzare
   * quando non c'è né `id` né `previewProjectId` (`src/legacy/app.js:15716-15718`) ⇒ a freddo
   * nessuno dei due percorsi passa di lì. Nessuna cura lato test: la riga va resa verde dal
   * prodotto (una `syncFileTreeToolbar(false)` al bootstrap).
   */
  for (const selettore of ['#fileTreeAdd', '#fileTreeMore', '#fileTreeNewFile', '#fileTreeNewFolder', '#fileTreeRefresh', '#fileTreeCollapse']) {
    const comando = page.locator(selettore);
    await expect(comando).toBeAttached();
    await expect(comando).toBeDisabled();
  }
});

test('FILE-EXPLORER-REFRESH-06 — sessione reale abilita crea, aggiorna e comprimi senza cache stantia', async ({ page }) => {
  let rootReads = 0;
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [{
      sessionId: 'session-tree-tools', taskId: 'libero:default', nome: 'File tools',
      avviataAlle: '2026-09-01T08:00:00.000Z', conclusa: true,
      modello: 'qwen/qwen3.8-flash', provider: 'cloud',
    }] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-tree-tools/events*', async (route) => route.fulfill({
    status: 200, contentType: 'text/event-stream', body: '',
  }));
  await page.route('**/api/v1/sessions/session-tree-tools/tree**', async (route) => {
    const path = new URL(route.request().url()).searchParams.get('percorso') || '';
    if (path === '') rootReads += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true,
      data: { voci: path === '' ? [{ nome: 'src', cartella: true }] : [{ nome: 'app.js', cartella: false }] },
      meta: { schema: 'talos.harness-ui.api.v1' },
    }) });
  });

  await apriChat(page);
  await page.locator('[data-real-session-id="session-tree-tools"]').click();
  await page.locator('#inspector-tab-files').click();
  /*
   * ⛔ 18/09/2026 — PO-30 (owner 17/09/2026, `index.template.html:1247-1256`): con una sessione vera
   * i quattro comandi sono ABILITATI (`syncFileTreeToolbar()`, `src/legacy/app.js:14124`), ma non
   * stanno più affiancati nella toolbar: si raggiungono da «+» (`#fileTreeAdd` → `#menuFileNuovo`) e
   * da «⋯» (`#fileTreeMore` → `#menuFileAltro`). Due etichette sono cambiate — «Aggiorna file» →
   * «Rileggi la cartella», «Comprimi cartelle» → «Chiudi tutte le cartelle». Le voci portano
   * `role="menuitem"` dentro un `popover`, quindi il selettore di ruolo le scarta finché il menu è
   * chiuso (Playwright, guida «Locators»/getByRole, letta 18/09/2026, già citata sopra): si aprono i
   * menu come fa la persona, e si interroga per id — che è l'oggetto vero.
   * MISURATO il 18/09/2026 con sessione vera (porta 4197): `#fileTreeAdd` e `#fileTreeMore` 40×32
   * `disabled:false`, e i due menu si aprono con le voci visibili.
   */
  for (const selettore of ['#fileTreeAdd', '#fileTreeMore']) {
    await expect(page.locator(selettore)).toBeEnabled();
  }
  await page.locator('#fileTreeAdd').click();
  await expect(page.locator('#fileTreeNewFile')).toBeVisible();
  await expect(page.locator('#fileTreeNewFolder')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#fileTreeMore').click();
  await expect(page.locator('#fileTreeRefresh')).toBeVisible();
  await expect(page.locator('#fileTreeCollapse')).toBeVisible();
  await page.keyboard.press('Escape');

  const folder = page.locator('#inspector-files .ft-node[data-percorso="src"] > .ft-row');
  await folder.click();
  await expect(page.locator('#inspector-files .ft-node[data-percorso="src"]')).toHaveAttribute('aria-expanded', 'true');
  const beforeRefresh = rootReads;
  await page.locator('#fileTreeMore').click();
  await page.locator('#fileTreeRefresh').click();
  await expect.poll(() => rootReads).toBeGreaterThan(beforeRefresh);
  await page.locator('#fileTreeMore').click();
  await page.locator('#fileTreeCollapse').click();
  await expect(page.locator('#inspector-files .ft-node[data-percorso="src"]')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#fileTreeAdd').click();
  await page.locator('#fileTreeNewFolder').click();
  /*
   * ⛔ 18/09/2026 — il titolo del dialogo non è `#sheetTitle`: quel nodo non esiste più in pagina
   * (0 occorrenze in `index.template.html`) ed è il residuo di un altro flusso — misurato, dopo il
   * clic su «Nuova cartella» conteneva ancora «Capability». Il titolo vero lo scrive il velo in
   * `src/legacy/app.js:7585` su `#titoloveloCreaFile` (è il nodo puntato da `aria-labelledby` del
   * dialogo, `index.template.html:1295`), insieme a etichetta e testo del pulsante.
   */
  await expect(page.locator('#titoloveloCreaFile')).toHaveText('Nuova cartella');
  await expect(page.locator('#creaFileSalva')).toHaveText('Crea cartella');
});

test('LAG-REPLAY-TREE-31 — una raffica storica invalida il tree una volta senza render concorrenti', async ({ page }) => {
  let rootReads = 0;
  await page.route('**/api/v1/sessions/lag-replay-tree/tree**', async (route) => {
    rootReads += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true,
      data: { voci: [{ nome: 'src', cartella: true }] },
      meta: { schema: 'talos.harness-ui.api.v1' },
    }) });
  });
  await apriChat(page);
  /*
   * ⛔ BC-42 (12/09, `src/legacy/app.js:1085-1117`): il fetch dell'albero è DIFFERITO finché la
   * scheda File non è a vista — `schedaFileAVista()` legge `[data-inspector-section="files"]`
   * (il pannello `#railFile`, marcato dal ponte a `src/bridge/legacy-dom.js:200` e nato `hidden`).
   * Il test contava le letture di un albero che nessuno aveva aperto: 0, misurato il 18/09/2026
   * sulla porta 4197 (`Expected: 1 / Received: 0`). Il gesto giusto è quello della persona —
   * aprire la scheda — e si verifica che il tab l'abbia ACCETTATO (`aria-selected`) prima di
   * contare: un'attesa generica da sola passerebbe contro un pannello che non si è mai mosso
   * (Playwright, guida «Locators» / auto-waiting, letta 18/09/2026).
   */
  await page.locator('#inspector-tab-files').click();
  await expect(page.locator('#inspector-tab-files')).toHaveAttribute('aria-selected', 'true');
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    session.id = 'lag-replay-tree';
    session.taskId = 'workspace';
    session.generation += 1;
    session.sequenzeViste.clear();
    const generation = session.generation;
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(document.querySelector('#inspector-files .file-tree'), { childList: true, subtree: true, attributes: true });
    for (let index = 0; index < 500; index += 1) {
      runtime.handleRealEvent({ type: 'WorkspaceChanged', percorsi: [`file-${index}.txt`], _sequenza: 10000 + index }, generation);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    observer.disconnect();
    return { mutations, treeNodes: document.querySelectorAll('#inspector-files .ft-node').length };
  });
  expect(rootReads).toBeLessThanOrEqual(2);
  expect(result.mutations).toBeLessThanOrEqual(12);
  expect(result.treeNodes).toBe(1);
});

test('LAG-REPLAY-TEXT-32 — molti delta storici fanno un solo commit visuale finale', async ({ page }) => {
  await apriChat(page);
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation').replaceChildren();
    session.messageElements.clear();
    session.testoGrezzoMessaggi.clear();
    session.sequenzeViste.clear();
    /*
     * ⛔ A1-R1 (07/10/2026, bugfixer) — UNA GARA NELLA PROVA, NON LAVORO SUL TESTO. L'entrata di un messaggio dura 90 ms
     *   (`--talos-motion-duration-message-insert`) e parte a 25-29 ms; su `animationend` `markMotionEnter` (app.js) toglie
     *   `motion-enter` da turno e copia. La finestra qui sotto chiude a 104-106 ms: quando l'entrata parte presto, quei due
     *   record `class` cadono dentro e il conto passa da 12 a 14 (misura: `bugfixer/LAG32-SONDA*.log`, ~1 corsa su 10).
     *   La persona non vede niente: l'animazione è già finita, il testo non si ridisegna. ⇒ Non si conta SOLO il record
     *   che toglie `motion-enter` e nient'altro (token esatti di `oldValue` contro la classe attuale); l'AGGIUNTA conta,
     *   e conta ogni altro cambio. Il tetto resta 12, e il commit del testo si conta a parte: deve essere uno.
     * ⛔ Il confronto è con la classe al momento della RICHIAMATA dell'osservatore, non con quella subito dopo quel record: se in
     *   un lotto ci sono due cambi di classe sullo stesso nodo, la classe attuale non corrisponde e il record si CONTA. L'errore va
     *   nel verso prudente (si conta di più, mai di meno).
     */
    const tokens = (valore) => new Set(String(valore ?? '').split(/\s+/).filter(Boolean));
    const soloFineEntrata = (record, classeAttuale) => {
      if (record.type !== 'attributes' || record.attributeName !== 'class') return false;
      const prima = tokens(record.oldValue);
      const dopo = tokens(classeAttuale);
      if (!prima.has('motion-enter') || dopo.has('motion-enter')) return false;
      prima.delete('motion-enter');
      return prima.size === dopo.size && [...prima].every((classe) => dopo.has(classe));
    };
    // il filtro stesso, sui tre casi che deve distinguere
    const filtro = {
      soloRimozione: soloFineEntrata({ type: 'attributes', attributeName: 'class', oldValue: 'talos-turn motion-enter' }, 'talos-turn'),
      rimozioneEAltro: soloFineEntrata({ type: 'attributes', attributeName: 'class', oldValue: 'talos-turn motion-enter' }, 'talos-turn is-current'),
      aggiunta: soloFineEntrata({ type: 'attributes', attributeName: 'class', oldValue: 'talos-turn' }, 'talos-turn motion-enter'),
    };
    let mutations = 0;
    let commitTesto = 0;
    const conversation = document.querySelector('#conversation');
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (soloFineEntrata(record, record.target.getAttribute?.('class'))) continue;
        /* 22/10/2026: il segno `data-disegnato` (una volta per turno, dopo il suo primo disegno: `components/turni-disegnati.js`)
           non ridisegna niente — dice solo che da lì il turno si può saltare fuori vista. Non è lavoro sul testo. */
        if (record.type === 'attributes' && record.attributeName === 'data-disegnato') continue;
        mutations += 1;
        if (record.type === 'childList' && record.target.classList?.contains('assistant-copy') && record.addedNodes.length > 0) commitTesto += 1;
      }
    });
    observer.observe(conversation, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true });
    /*
     * ⛔ 22/10/2026 (streaming fluido) — la prova dice «delta STORICI», e lo dichiara: la rigiocata è `deferHistoricalRendering`.
     *   Fino al 22/10 la shell standalone forzava la modalità `none` all'avvio, e 250 delta arrivati dal vivo in un colpo davano
     *   un commit solo anche senza rigiocata: la prova passava per il motivo sbagliato. Col ritmo di serie un dump DAL VIVO esce
     *   rotolando (al più 260 ms, la fine entro 110: `STREAMING-FLUIDO-03`), quindi in più fotogrammi; la storia invece resta
     *   UN commit alla sua fine, ed è questo che la prova pretende.
     */
    session.deferHistoricalRendering = true;
    for (let index = 0; index < 250; index += 1) {
      runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'history-message', delta: 'a', _sequenza: 20000 + index }, session.generation);
    }
    runtime.handleRealEvent({ type: 'TextMessageEnd', messageId: 'history-message', _sequenza: 20250 }, session.generation);
    session.deferHistoricalRendering = false;
    await new Promise((resolve) => setTimeout(resolve, 100));
    observer.disconnect();
    return {
      mutations,
      commitTesto,
      filtro,
      text: conversation.querySelector('.assistant-copy')?.textContent || '',
      messages: conversation.querySelectorAll('.talos-message[data-c="Message"]').length,
    };
  });
  expect(result.filtro).toEqual({ soloRimozione: true, rimozioneEAltro: false, aggiunta: false });
  expect(result.text).toBe('a'.repeat(250));
  expect(result.messages).toBe(1);
  expect(result.commitTesto).toBe(1);
  expect(result.mutations).toBeLessThanOrEqual(12);
});

test('LAG-REPLAY-PACED-35 — una cronologia conclusa non riparsa il markdown a ogni delta cadenzato', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    const conversation = document.querySelector('#conversation');
    conversation.replaceChildren();
    session.messageElements.clear();
    session.testoGrezzoMessaggi.clear();
    session.sequenzeViste.clear();
    session.deferHistoricalRendering = true;
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(conversation, { childList: true, subtree: true, characterData: true, attributes: true });
    for (let index = 0; index < 40; index += 1) {
      runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'paced-history', delta: `${index} `, _sequenza: 21000 + index }, session.generation);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const beforeEnd = conversation.querySelector('.assistant-copy')?.textContent || '';
    runtime.handleRealEvent({ type: 'TextMessageEnd', messageId: 'paced-history', _sequenza: 21040 }, session.generation);
    await new Promise((resolve) => setTimeout(resolve, 50));
    observer.disconnect();
    return {
      mutations,
      beforeEnd,
      afterEnd: conversation.querySelector('.assistant-copy')?.textContent || '',
    };
  });
  expect(result.beforeEnd).toBe('');
  expect(result.afterEnd).toBe(Array.from({ length: 40 }, (_, index) => `${index} `).join(''));
  expect(result.mutations).toBeLessThanOrEqual(12);
});

test('LAG-REPLAY-REASONING-36 — il ragionamento storico conserva il testo senza commit per delta', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    const conversation = document.querySelector('#conversation');
    conversation.replaceChildren();
    session.ragionamentoBubble.clear();
    session.sequenzeViste.clear();
    session.deferHistoricalRendering = true;
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(conversation, { childList: true, subtree: true, characterData: true, attributes: true });
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'paced-reasoning', _sequenza: 22000 }, session.generation);
    for (let index = 0; index < 30; index += 1) {
      runtime.handleRealEvent({ type: 'ReasoningMessageContent', messageId: 'paced-reasoning', delta: `passo ${index} `, _sequenza: 22001 + index }, session.generation);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    runtime.handleRealEvent({ type: 'ReasoningMessageEnd', messageId: 'paced-reasoning', _sequenza: 22031 }, session.generation);
    await new Promise((resolve) => setTimeout(resolve, 50));
    observer.disconnect();
    return {
      mutations,
      text: conversation.querySelector('.real-reasoning-note .tool-note-detail')?.textContent || '',
    };
  });
  expect(result.text).toBe(Array.from({ length: 30 }, (_, index) => `passo ${index} `).join(''));
  expect(result.mutations).toBeLessThanOrEqual(20);
});

test('LAG-LIVE-TEXT-37 — il resume disattiva il differimento e mostra lo streaming prima della fine', async ({ page }) => {
  await page.route('**/api/v1/sessions/lag-live-text/resume', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { sessionId: 'lag-live-text' }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/lag-live-text/events*', async (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }));
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.passaASessione('lag-live-text', 'workspace', 'Cronologia', 'qwen/qwen3.8-flash', { conclusa: true, modello: 'qwen/qwen3.8-flash' });
    const deferredBeforeResume = runtime.realSessionState.deferHistoricalRendering;
    await runtime.resumeSession('Continua il controllo');
    const generation = runtime.realSessionState.generation;
    runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'live-after-resume', delta: 'Testo vivo', _sequenza: 23000 }, generation);
    /* 22/10/2026 (streaming fluido): il testo vivo esce col ritmo, al più 260 ms dopo il suo arrivo — si aspetta quel limite
       (con margine), sempre PRIMA della fine del messaggio: è questo che la prova dice («prima della fine»). */
    const testoVivo = () => document.querySelector('.assistant-copy:last-child')?.textContent || document.querySelector('.assistant-message:last-child .assistant-copy')?.textContent || '';
    const limite = performance.now() + 600;
    while (!testoVivo().includes('Testo vivo') && performance.now() < limite) await new Promise((resolve) => requestAnimationFrame(resolve));
    return {
      deferredBeforeResume,
      deferredAfterResume: runtime.realSessionState.deferHistoricalRendering,
      text: document.querySelector('.assistant-copy:last-child')?.textContent || document.querySelector('.assistant-message:last-child .assistant-copy')?.textContent || '',
    };
  });
  expect(result.deferredBeforeResume).toBe(true);
  expect(result.deferredAfterResume).toBe(false);
  expect(result.text).toContain('Testo vivo');
});

test('LAG-LIVE-WORKSPACE-33 — un cambiamento live isolato aggiorna ancora il tree', async ({ page }) => {
  let rootReads = 0;
  await page.route('**/api/v1/sessions/lag-live-tree/tree**', async (route) => {
    rootReads += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true,
      data: { voci: [{ nome: 'README.md', cartella: false }] },
      meta: { schema: 'talos.harness-ui.api.v1' },
    }) });
  });
  await apriChat(page);
  // ⛔ BC-42 (12/09, `src/legacy/app.js:1085-1117`, vedi LAG-REPLAY-TREE-31): senza la scheda File a
  // vista il fetch del tree è differito — 0 letture misurate il 18/09/2026 (`Expected: 1 / Received: 0`).
  await page.locator('#inspector-tab-files').click();
  await expect(page.locator('#inspector-tab-files')).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    session.id = 'lag-live-tree';
    session.taskId = 'workspace';
    session.generation += 1;
    session.sequenzeViste.clear();
    runtime.handleRealEvent({ type: 'WorkspaceChanged', percorsi: ['README.md'], _sequenza: 30001 }, session.generation);
  });
  await expect.poll(() => rootReads).toBe(1);
  await expect(page.locator('#inspector-files .ft-node')).toHaveCount(1);
});

test('LAG-GENERATION-CANCEL-34 — il cambio sessione annulla il tree differito precedente', async ({ page }) => {
  const reads = { old: 0, current: 0 };
  await page.route('**/api/v1/sessions/*/tree**', async (route) => {
    const sessionId = new URL(route.request().url()).pathname.split('/')[4];
    if (sessionId === 'lag-old') reads.old += 1;
    if (sessionId === 'lag-current') reads.current += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true,
      data: { voci: [] },
      meta: { schema: 'talos.harness-ui.api.v1' },
    }) });
  });
  await apriChat(page);
  // ⛔ BC-42 (12/09, `src/legacy/app.js:1085-1117`, vedi LAG-REPLAY-TREE-31): con la scheda File
  // chiusa ogni `WorkspaceChanged` finisce in `alberoDaRidisegnare` e NESSUNA lettura parte — il
  // test misurava «0 letture» come se fosse una cancellazione di generazione. Misurato il
  // 18/09/2026 sulla porta 4197 (`reads.current: Expected 1 / Received 0`).
  await page.locator('#inspector-tab-files').click();
  await expect(page.locator('#inspector-tab-files')).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    session.id = 'lag-old';
    session.taskId = 'old';
    session.generation += 1;
    runtime.handleRealEvent({ type: 'WorkspaceChanged', percorsi: ['old.txt'], _sequenza: 40001 }, session.generation);
    session.id = 'lag-current';
    session.taskId = 'current';
    session.generation += 1;
    runtime.handleRealEvent({ type: 'WorkspaceChanged', percorsi: ['current.txt'], _sequenza: 40002 }, session.generation);
  });
  await expect.poll(() => reads.current).toBe(1);
  expect(reads.old).toBe(0);
});

test('cold start does not expose invented runtime telemetry', async ({ page }) => {
  await apriChat(page);
  const text = await page.locator('body').innerText();
  for (const value of ['wt/auth', 'feat/mobile', '18.7k / 128k', '142 tok/s', 'cache 78%', 'Strumenti\n7', 'Browser\nScoped']) {
    expect(text).not.toContain(value);
  }
  const finestra = page.locator('#railContesto');
  await expect(finestra).toBeVisible();
  await apriPiegaContesto(page, 'dettagli-finestra');
  await expect(finestra.locator('.talos-kv__k').filter({ hasText: 'Conversazione' }).locator('..').locator('.talos-kv__v')).toHaveText('—');
  await expect(finestra.locator('.talos-kv__k').filter({ hasText: 'Riusato dalla cache' }).locator('..').locator('.talos-kv__v')).toHaveText('non misurato');
  await expect(page.locator('[data-runtime-usage]')).toHaveCount(0);
  await expect(page.locator('[data-environment-label]').first()).toHaveText('Ambiente non osservato');
});

test('model chip never exposes the server-default label', async ({ page }) => {
  await apriChat(page);
  const chip = page.locator('[data-open-sheet="model"] .talos-chip__label').first();
  await expect(chip).toBeVisible();
  await expect(chip).not.toHaveText('Predefinito del server');
  await expect(page.locator('body')).not.toContainText('Predefinito del server');
});

test('Nuova sessione usa la workspace desktop senza configurazione manuale', async ({ page }) => {
  await fornitoreCollegato(page); // un fornitore collegato: senza, il tasto dice «Scegli un modello» (voluto, unità AM-20)
  const project = 'C:\\Users\\esempio\\Desktop\\projects\\AVM-harness-desktop';
  await page.route('**/api/v1/workspace-browser**', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: {
      root: 'C:\\', path: 'C:\\', parent: null,
      items: [{ name: 'Users', path: 'C:\\Users', projectId: null }],
      recommended: [{ label: 'AVM-harness-desktop', path: project, kind: 'project', projectId: 'default' }],
    }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.goto('/');
  await page.locator('#newSessionBtn').click();
  await expect(page.locator('#sheetDialog')).toBeVisible();
  await expect(page.locator('#sheetTitle')).toHaveText('Nuova sessione') /* FE-040 (31/10/2026): titolo semplice */;
  await expect(page.locator('[data-workspace-selected-path]')).toHaveText(project);
  await expect(page.locator('#workspaceChooserSubmit')).toBeEnabled();
  await expect(page.locator('#workspaceChooserSubmit')).toContainText('AVM-harness-desktop');
  await expect(page.locator('#sheetBody')).not.toContainText('Non c’è ancora una cartella di progetto disponibile');
  await expect(page.locator('#sheetBody')).not.toContainText('Imposta TALOS_HARNESS_UI_PROJECT_DIRS');
});

test('OPEN-WITH-TALOS-BROWSER-01 — il fragment apre la scelta esplicita senza inventare Full access', async ({ page }, testInfo) => {
  await fornitoreCollegato(page); // vedi «Nuova sessione usa la workspace»
  await page.setViewportSize({ width: 1440, height: 900 });
  const launchId = 'A'.repeat(32);
  let corpoAvvio = null;
  /* 30/10/2026: dal 29/10 (6365ef55c, regola dell'owner «nessun modello predefinito») il primo messaggio senza modello si ferma e apre la
     scelta del modello: la prova sceglie un modello prima, come farebbe una persona */
  await page.addInitScript(() => { try { localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, chat: { model: 'z-ai/glm-5.3-flash' } })); } catch {} });
  await page.route(`**/api/v1/workspace-launches/${launchId}`, async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { id: launchId, nome: 'Progetto Ω', scadeAlle: '2027-01-01T12:02:00.000Z' } }),
  }));
  await page.route('**/api/v1/sessions/custom', async (route) => {
    corpoAvvio = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { sessionId: 'session-open-with' } }) });
  });
  await page.route('**/api/v1/sessions/session-open-with/events*', async (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));

  await page.goto(`/#open-workspace=${launchId}`);
  await expect(page.locator('#sheetDialog')).toBeVisible();
  await expect(page.locator('#sheetTitle')).toHaveText('Nuova sessione') /* FE-040 (31/10/2026): titolo semplice */;
  await expect(page.locator('[data-workspace-selected-path]')).toHaveText('Progetto Ω · scelta da Windows');
  await expect(page.locator('#workspaceChooserSubmit')).toContainText('Progetto Ω');
  await page.locator('#workspaceChooserSubmit').click();
  await expect(page.locator('#sheetDialog')).toBeHidden();
  await expect(page.locator('#sessionTitle')).toHaveText('Nuova · Progetto Ω');
  await expect(page.locator('#conversation .talos-empty__title')).toHaveText('Cosa costruiamo in Progetto Ω?');
  await expect(page.locator('#inspector-files .file-tree')).toContainText('Progetto Ω');
  await expect(page.locator('#inspector-files .file-tree')).toContainText('I file appariranno appena inizi la sessione.');
  await expect(page.locator('#inspector-files .file-tree')).not.toContainText('Nessuna cartella ancora scelta');
  /* 24/10/2026 (owner): nel compositore il nome breve del livello; cosa passa senza chiedere (C1, 10/10) apre il suggerimento */
  await expect(page.locator('[data-open-sheet="permissions"] span')).toHaveText('Scrive nel progetto');
  await expect(page.locator('[data-c="Chip"][data-open-sheet="permissions"]')).toHaveAttribute('title', /^Senza chiedere: file, comandi, documenti\nPermesso: Scrive nel progetto/u);
  await expect.poll(() => new URL(page.url()).hash).toBe('');
  await testInfo.attach('open-with-talos-1440x900.png', {
    body: await page.screenshot({ fullPage: true }), contentType: 'image/png',
  });

  await page.locator('#composerInput').fill('Controlla il progetto');
  await page.locator('#composerForm').evaluate((form) => form.requestSubmit());
  await expect.poll(() => corpoAvvio).not.toBeNull();
  expect(corpoAvvio.workspaceLaunchId).toBe(launchId);
  expect(corpoAvvio.permessi).toBe('Workspace write');
  expect(corpoAvvio).not.toHaveProperty('cartellaLibera');
});

test('selezionare una sessione sincronizza la pillola con il suo modello reale', async ({ page }) => {
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [{
      sessionId: 'session-model-sync',
      taskId: 'libero:default',
      nome: 'Sessione Qwen',
      avviataAlle: '2026-09-01T07:00:00.000Z',
      conclusa: true,
      modello: 'qwen/qwen3.8-flash',
      provider: 'cloud',
    }, {
      sessionId: 'session-without-model',
      taskId: 'libero:legacy',
      nome: 'Sessione storica',
      avviataAlle: '2026-08-31T07:00:00.000Z',
      conclusa: true,
      provider: 'cloud',
    }] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-model-sync/events*', async (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }));
  await apriChat(page);
  const session = page.locator('[data-real-session-id="session-model-sync"]');
  await expect(session).toBeVisible();
  await session.click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label')).toHaveText('Qwen3.8 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11): la pillola dice il nome del catalogo
  await page.locator('[data-real-session-id="session-without-model"]').click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label')).toHaveText('Scegli il modello');
});

test('il modello della sessione resta identico dopo un reload', async ({ page }) => {
  const sessione = {
    sessionId: 'session-gemini-reload', taskId: 'libero:default', nome: 'Sessione Gemini',
    avviataAlle: '2026-09-01T07:00:00.000Z', conclusa: true,
    modello: 'google/gemini-3.7-flash', provider: 'cloud',
  };
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [sessione] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-gemini-reload/events*', async (route) => route.fulfill({
    status: 200, contentType: 'text/event-stream', body: '',
  }));
  await apriChat(page);
  await page.locator('[data-real-session-id="session-gemini-reload"]').click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label')).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.reload();
  await page.locator('[data-real-session-id="session-gemini-reload"]').click({ button: 'right' });
  await page.locator('.session-actions-menu').getByRole('menuitem', { name: 'Apri' }).click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label')).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
});

test('SESSION-MODEL-CHANGE-RELOAD-02 — la pillola cambia solo dopo il salvataggio e resta corretta al reload', async ({ page }) => {
  const sessione = {
    sessionId: 'session-model-change', taskId: 'libero:default', nome: 'Cambio modello',
    avviataAlle: '2026-09-01T07:00:00.000Z', conclusa: true,
    modello: 'z-ai/glm-4.7-flash', modelId: 'z-ai/glm-4.7-flash', provider: 'cloud',
    reasoning: { effort: 'none' },
  };
  const aggiornamenti = [];
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [sessione] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  /* VELO-SPEC-2 (08/10/2026, bugfixer): il confine che il server manda sempre (anche a storia vuota). Con `body: ''` la foto in fondo
     prendeva il foglio del modello sopra una chat velata. Il `retry` lungo non serve a farla passare oggi (misurato): tiene chiuso il
     flusso, perché ogni riapertura (~3 s) rimette il velo per ~400 ms, e la guardia prima della foto lo renderebbe un rosso a caso. */
  await page.route('**/api/v1/sessions/session-model-change/events*', async (route) => route.fulfill({
    status: 200, contentType: 'text/event-stream',
    body: `retry: 3600000\ndata: ${JSON.stringify({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null })}\n\n`,
  }));
  await page.route('**/api/v1/models', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { modelli: [
      { id: 'z-ai/glm-4.7-flash', provider: 'z-ai', nome: 'Z.AI: GLM 4.7 Flash', reasoning: { supportedEfforts: [], defaultEffort: null, defaultEnabled: false, mandatory: false } },
      { id: 'google/gemini-3.7-flash', provider: 'google', nome: 'Google: Gemini 3.7 Flash', reasoning: { supportedEfforts: ['low', 'medium', 'high'], defaultEffort: 'medium', defaultEnabled: true, mandatory: true } },
    ], daCache: true }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-model-change/settings', async (route) => {
    const patch = route.request().postDataJSON();
    aggiornamenti.push(patch);
    await new Promise((resolve) => setTimeout(resolve, 300));
    Object.assign(sessione, patch);
    sessione.modelId = patch.modello;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { updated: true } }) });
  });

  await apriChat(page);
  await page.locator('[data-real-session-id="session-model-change"]').click();
  const pillola = page.locator('[data-open-sheet="model"] .talos-chip__label').first();
  await expect(pillola).toHaveText('GLM 4.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.locator('[data-open-sheet="model"]').click();
  await page.locator('.talos-dialog input.sheet-input').fill('gemini-3.7-flash');
  await page.getByRole('option').filter({ hasText: 'google/gemini-3.7-flash' }).dblclick(); // 29/10/2026: nel velo un clic segna, il doppio clic sceglie (bozzetto approvato)
  /*
   * ⛔ 18/09/2026 — qui c'era `#sheetDialog`, che è il `<dialog class="sheet-dialog">` del
   * PROTOTIPO: esiste ancora ma con `open:false` («Contesto · Capability»), quindi l'asserzione
   * «il foglio resta aperto mentre salva» guardava un nodo chiuso. Il foglio vero del mockup è
   * `div.talos-dialog[role="dialog"][aria-modal="true"]`, con `h2.talos-dialog__title` «Modello e
   * ragionamento» e `aria-labelledby="titoloveloModello"`; la ricerca è `input.sheet-input`
   * (`.model-picker-search` = **0 nodi**: era il markup del prototipo). Misurato con
   * `sonda-cambio-modello.mjs` (18/09, porta 4197): il foglio resta visibile subito dopo il clic
   * (e la pillola NO: ancora «glm-4.7-flash»), e sparisce dopo il salvataggio (~900 ms), quando la
   * pillola diventa «gemini-3.7-flash». `getByRole('dialog', { name: … })` risolve a **1**.
   */
  await expect(page.getByRole('dialog', { name: 'Modello', exact: true })).toBeVisible(); // 24/10/2026: il riquadro è solo «Modello»
  await expect(pillola).toHaveText('GLM 4.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await expect.poll(() => aggiornamenti).toEqual([{
    modello: 'google/gemini-3.7-flash',
    reasoning: { effort: 'medium' },
  }]);
  await expect(page.locator('#sheetDialog')).not.toBeVisible();
  await expect(pillola).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)

  await page.reload();
  await page.locator('[data-real-session-id="session-model-change"]').click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label').first()).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.locator('[data-open-sheet="model"]').click();
  await expect(livelloPillola(page)).toHaveText('Medio');
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  // VELO-SPEC-2: il foglio si fotografa sopra la chat vera, non sopra una chat sotto il velo (`visibility:hidden`)
  await expect(page.locator('#conversation')).not.toHaveClass(/\bis-restoring\b/);
  await page.screenshot({ path: resolve(visualDir, 'model-switch-reasoning-1440x900.png'), fullPage: true });
});

/*
 * ⛔ C05 / A-REASONING-UI-FLOOR (owner 10/10/2026, «minimo supportato con spiegazione»). Stessa scena di RELOAD-02, ma il catalogo
 *   porta la mappa del filo del server (`filoCatalogo`, A9 seguito OpenRouter), come il server vero: «Off» su un modello a
 *   ragionamento OBBLIGATORIO non si riscrive più nel predefinito «Medio» (che partiva davvero, più caro). La scelta resta «none»,
 *   il server la porta al minimo «low», e la pillola lo dice. AL CONTRARIO: RELOAD-02 qui sopra, senza mappa, resta com'era.
 */
/* La scena di C05: una sessione su glm-4.7-flash con lo sforzo dato, il cambio a gemini-3.7-flash (ragionamento OBBLIGATORIO, con la
   mappa del filo del server), e il foglio riaperto dopo il salvataggio. Torna le PATCH viste. */
async function scenaC05(page, { sessionId, effortIniziale, filoGemini }) {
  const sessione = {
    sessionId, taskId: 'libero:default', nome: 'Cambio modello C05',
    avviataAlle: '2026-09-01T07:00:00.000Z', conclusa: true,
    modello: 'z-ai/glm-4.7-flash', modelId: 'z-ai/glm-4.7-flash', provider: 'cloud',
    reasoning: effortIniziale == null ? null : { effort: effortIniziale },
  };
  const aggiornamenti = [];
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [sessione] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route(`**/api/v1/sessions/${sessionId}/events*`, async (route) => route.fulfill({
    status: 200, contentType: 'text/event-stream',
    body: `retry: 3600000\ndata: ${JSON.stringify({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null })}\n\n`,
  }));
  await page.route('**/api/v1/models', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { modelli: [
      { id: 'z-ai/glm-4.7-flash', provider: 'z-ai', nome: 'Z.AI: GLM 4.7 Flash', reasoning: { supportedEfforts: [], defaultEffort: null, defaultEnabled: false, mandatory: false } },
      { id: 'google/gemini-3.7-flash', provider: 'google', nome: 'Google: Gemini 3.7 Flash', reasoning: { supportedEfforts: ['low', 'medium', 'high'], defaultEffort: 'medium', defaultEnabled: true, mandatory: true } },
    ], filoCatalogo: { 'google/gemini-3.7-flash': filoGemini }, daCache: true }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route(`**/api/v1/sessions/${sessionId}/settings`, async (route) => {
    const patch = route.request().postDataJSON();
    aggiornamenti.push(patch);
    Object.assign(sessione, patch);
    sessione.modelId = patch.modello;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { updated: true } }) });
  });
  await apriChat(page);
  await page.locator(`[data-real-session-id="${sessionId}"]`).click();
  const pillola = page.locator('[data-open-sheet="model"] .talos-chip__label').first();
  await expect(pillola).toHaveText('GLM 4.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.locator('[data-open-sheet="model"]').click();
  await page.locator('.talos-dialog input.sheet-input').fill('gemini-3.7-flash');
  await page.getByRole('option').filter({ hasText: 'google/gemini-3.7-flash' }).dblclick(); // 29/10/2026: nel velo un clic segna, il doppio clic sceglie (bozzetto approvato)
  await expect.poll(() => aggiornamenti.length).toBe(1);
  await expect(pillola).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.locator('[data-open-sheet="model"]').click();
  return aggiornamenti;
}
/* 24/10/2026 (owner): il livello del ragionamento è la pillola del compositore (`#pillRagionamento`), non più il cursore nel riquadro
   «Modello»: la pillola dice il livello, il suo menu la riga A9. Il riquadro aperto si chiude prima di aprire il menu. */
const livelloPillola = (page) => page.locator('#pillRagionamento .talos-chip__label');
async function notaPillola(page) {
  if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
  await page.locator('#pillRagionamento').click();
  return page.locator('.talos-pillola-ragionamento__nota');
}
/* la forma di runtime-owner-adapter.filoRagionamentoCatalogo per questa voce: none → il minimo, mai più su; senza scelta, il predefinito */
const FILO_GEMINI = { none: 'low', minimal: 'low', low: 'low', medium: 'medium', high: 'high', xhigh: 'high', max: 'high', auto: 'medium' };

/*
 * ⛔ C05 / A-REASONING-UI-FLOOR (owner 10/10/2026, «minimo supportato con spiegazione»). Stessa scena di RELOAD-02, ma il catalogo
 *   porta la mappa del filo del server (`filoCatalogo`, A9 seguito OpenRouter), come il server vero: «Off» su un modello a
 *   ragionamento OBBLIGATORIO non si riscrive più nel predefinito «Medio» (che partiva davvero, più caro). La scelta resta «none»,
 *   il server la porta al minimo «low», e la pillola lo dice. AL CONTRARIO: RELOAD-02 qui sopra, senza mappa, resta com'era.
 */
test('C05-SFORZO-CAMBIO-MODELLO-01 — switching to a mandatory-reasoning model keeps «Off»: the server sends the minimum, and the pill says so', async ({ page }) => {
  const aggiornamenti = await scenaC05(page, { sessionId: 'session-c05', effortIniziale: 'none', filoGemini: FILO_GEMINI });
  expect(aggiornamenti).toEqual([{ modello: 'google/gemini-3.7-flash', reasoning: { effort: 'none' } }]);
  /* la pillola sta dove arriva il filo, e la riga del suo menu dice la scelta e ciò che parte */
  await expect(livelloPillola(page)).toHaveText('Basso');
  await expect(await notaPillola(page)).toHaveText('Hai scelto «Off»: questo modello riceve «Basso».');
});

/* Review C05 del desktop (Ma): «Automatico» (nessuna scelta) resta tale — mai riscritto nel predefinito del modello, che su
   glm-5.3-flash è «Max». Il filo è lo stesso (il server manda il predefinito), ma la pillola deve dire «Automatico» e la riga. */
test('C05-SFORZO-CAMBIO-MODELLO-02 — «Automatico» stays «Automatico» on a mandatory model: no effort is written, and the line says what is sent', async ({ page }) => {
  const aggiornamenti = await scenaC05(page, { sessionId: 'session-c05-auto', effortIniziale: null, filoGemini: FILO_GEMINI });
  expect(aggiornamenti).toEqual([{ modello: 'google/gemini-3.7-flash', reasoning: null }]);
  await expect(livelloPillola(page)).toHaveText('Auto'); // «Automatico» per intero nel suggerimento
  await expect(page.locator('#pillRagionamento')).toHaveAttribute('aria-label', /^Livello di ragionamento: Automatico/u);
  await expect(await notaPillola(page)).toHaveText('Senza una scelta questo modello riceve «Medio».');
});

/* Review C05 del desktop (Mb): una scelta che la mappa del modello nuovo NON elenca non si tiene alla cieca — la riga A9 non
   saprebbe spiegarla. Resta la regola di prima: su un modello obbligatorio che non la supporta, il predefinito. */
test('C05-SFORZO-CAMBIO-MODELLO-03 — a pick the new model’s map does not list falls back to the old rule (the default), never kept unexplained', async ({ page }) => {
  const { xhigh, ...senzaXhigh } = FILO_GEMINI;
  void xhigh;
  const aggiornamenti = await scenaC05(page, { sessionId: 'session-c05-fuori', effortIniziale: 'xhigh', filoGemini: senzaXhigh });
  expect(aggiornamenti).toEqual([{ modello: 'google/gemini-3.7-flash', reasoning: { effort: 'medium' } }]);
  await expect(livelloPillola(page)).toHaveText('Medio');
});

test('SESSION-MODEL-UPDATE-FAIL-01 — un server incompatibile non produce una pillola falsa', async ({ page }) => {
  const sessione = {
    sessionId: 'session-model-failure', taskId: 'libero:default', nome: 'Modello invariato',
    avviataAlle: '2026-09-01T07:00:00.000Z', conclusa: true,
    modello: 'z-ai/glm-4.7-flash', modelId: 'z-ai/glm-4.7-flash', provider: 'cloud',
    reasoning: { effort: 'none' },
  };
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [sessione] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-model-failure/events*', async (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
  await page.route('**/api/v1/models', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { modelli: [
      { id: 'google/gemini-3.7-flash', provider: 'google', nome: 'Google: Gemini 3.7 Flash', reasoning: { supportedEfforts: ['low', 'medium'], defaultEffort: 'medium', defaultEnabled: true, mandatory: true } },
    ], daCache: true }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-model-failure/settings', async (route) => route.fulfill({
    status: 405, contentType: 'application/json',
    body: JSON.stringify({ ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'Questa installazione deve essere aggiornata' } }),
  }));

  await apriChat(page);
  await page.locator('[data-real-session-id="session-model-failure"]').click();
  const pillola = page.locator('[data-open-sheet="model"] .talos-chip__label').first();
  await page.locator('[data-open-sheet="model"]').click();
  await page.locator('.talos-dialog input.sheet-input').fill('gemini-3.7-flash');
  await page.getByRole('option').filter({ hasText: 'google/gemini-3.7-flash' }).dblclick(); // 29/10/2026: nel velo un clic segna, il doppio clic sceglie (bozzetto approvato)
  // Stessa migrazione del test precedente: `#sheetDialog` era il foglio del prototipo (0 nodi aperti).
  await expect(page.getByRole('dialog', { name: 'Modello', exact: true })).toBeVisible();
  await expect(pillola).toHaveText('glm-4.7-flash');
  await expect(livelloPillola(page)).toHaveText('Off');
  /*
   * ⛔ 18/09/2026 — `#toastRegion` è il contenitore del PROTOTIPO (`src/legacy/frammenti.html:263`,
   * `data-legacy-id="toastRegion"`, dentro `#talos-legacy`): resta vuoto. La pila vera nasce su
   * `#regioneToast` — `src/legacy/app.js:484` (`$('#regioneToast') || $('#toastRegion')`) e
   * `:2229` — che è l'id del mockup, come tutte le altre prove di toast della suite
   * (`azioni-risposta.spec.mjs:196`, `toast-non-copre-i-comandi.spec.mjs:104`).
   * Il toast lo accende app.js:17842, sul rifiuto 405 della PATCH delle impostazioni.
   */
  await expect(page.locator('#regioneToast')).toContainText('Preferenza non salvata');
  await page.reload();
  await page.locator('[data-real-session-id="session-model-failure"]').click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label').first()).toHaveText('glm-4.7-flash');
});

test('RUN-MODEL-RESUME-RACE-10 — il RunStarted visto durante la POST conserva il modello nel bubble del follow-up', async ({ page }) => {
  await page.route('**/api/v1/sessions/model-resume-race/resume', async (route) => {
    await page.evaluate(() => {
      const runtime = window.__talosHarnessUiRuntime;
      runtime.handleRealEvent({
        type: 'RunStarted',
        input: { consegna: 'follow-up', seguito: true },
        contesto: { modello: 'qwen/qwen3.8-flash', reasoning: { effort: 'medium' } },
        _sequenza: 92001,
      }, runtime.realSessionState.generation);
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { sessionId: 'model-resume-race' } }),
    });
  });
  await page.route('**/api/v1/sessions/model-resume-race/events*', async (route) => route.fulfill({
    status: 200,
    contentType: 'text/event-stream',
    body: '',
  }));
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'model-resume-race';
    runtime.realSessionState.taskId = 'libero:default';
    runtime.realSessionState.eventoTerminaleVisto = true;
    runtime.realSessionState.currentRunModel = 'modello-precedente';
    runtime.syncRunComposerState();
  });

  await page.evaluate(() => window.__talosHarnessUiRuntime.resumeSession('follow-up'));
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'race-answer', delta: 'Risposta coerente', _sequenza: 92002 }, runtime.realSessionState.generation);
    runtime.handleRealEvent({ type: 'TextMessageEnd', messageId: 'race-answer', _sequenza: 92003 }, runtime.realSessionState.generation);
  });

  /*
   * ⛔ 18/09/2026 — `.assistant-meta` è la classe del PROTOTIPO: **0 nodi**. Nel mockup la testata
   * del messaggio è `span.talos-message__who` («Tu» / «TALOS») + `span.talos-message__meta`
   * (modello · ora), costruiti in `src/components/conversazione.js:158/180`; il modello lo scrive
   * `src/legacy/app.js:10712` con `nomeModelloBreve(...)` — cioè il **nome umano**, non l'id.
   * Misurato con `sonda-meta.mjs` (18/09, porta 4197): dopo il resume l'ultima meta è
   * «**qwen3.8-flash** · 16:08» (la bolla del giro nuovo) e quella precedente resta
   * «modello-precedente».
   */
  await expect(page.locator('.talos-message__meta').last()).toContainText('Qwen3.8 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11): la meta del giro dice il nome del catalogo
});

test('RUN-MODEL-TRACE-UI-07 — ogni risposta e l’export conservano il modello del proprio giro', async ({ page }) => {
  await apriChat(page);
  const prova = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation').replaceChildren();
    session.messageElements.clear();
    session.testoGrezzoMessaggi.clear();
    session.sequenzeViste.clear();
    session.runCount = 0;
    session.taskBubbleMostrata = false;

    const eventi = [
      { type: 'RunStarted', input: { consegna: 'Primo giro' }, contesto: { modello: 'qwen/qwen3.8-flash', reasoning: { effort: 'low' } }, _sequenza: 91001 },
      { type: 'TextMessageContent', messageId: 'turn-qwen', delta: 'Risposta Qwen', _sequenza: 91002 },
      { type: 'TextMessageEnd', messageId: 'turn-qwen', _sequenza: 91003 },
      { type: 'ToolCallStart', toolCallId: 'tool-qwen', toolCallName: 'leggi', _sequenza: 91004 },
      { type: 'ToolCallArgs', toolCallId: 'tool-qwen', delta: '{"percorso":"README.md"}', _sequenza: 91005 },
      { type: 'ToolCallResult', toolCallId: 'tool-qwen', content: 'contenuto letto', _sequenza: 91006 },
      { type: 'RunFinished', _sequenza: 91007 },
      { type: 'RunStarted', input: { consegna: 'Secondo giro', seguito: true }, contesto: { modello: 'google/gemini-3.7-flash', reasoning: { effort: 'medium' } }, _sequenza: 91008 },
      { type: 'TextMessageContent', messageId: 'turn-gemini', delta: 'Risposta Gemini', _sequenza: 91009 },
      { type: 'TextMessageEnd', messageId: 'turn-gemini', _sequenza: 91010 },
    ];
    for (const evento of eventi) runtime.handleRealEvent(evento, session.generation);

    /*
     * ⛔ 18/09/2026 — `.assistant-meta` è la classe del PROTOTIPO: **0 nodi** (misurato con
     * `sonda-meta.mjs`, 18/09, porta 4197). Nel mockup la testata si compone in due span
     * (`src/components/conversazione.js:158` per la persona, `:180` per TALOS): il modello sta
     * nella `.talos-message__meta` del messaggio di TALOS, in **nome umano** (app.js:10712), e
     * l'ora viene DOPO (`[modello, ora].filter(Boolean).join(' · ')`). La stessa sonda ha misurato
     * che il messaggio della persona porta una meta tutta sua (`ora · consegna`), quindi si
     * filtrano le testate di TALOS invece di prendere tutti i nodi in ordine.
     */
    const meta = [...document.querySelectorAll('.talos-message__head')]
      .filter((testata) => testata.querySelector('.talos-message__who--talos'))
      .map((testata) => (testata.querySelector('.talos-message__meta')?.textContent || '').trim());
    const tool = document.querySelector('[data-tool-state="complete"]')?.textContent || '';
    const exportMd = runtime.costruisciTrascrizioneMarkdown({
      sessionId: 'switch-trace',
      taskId: 'libero:default',
      nome: 'Cambio fluido',
      modello: 'google/gemini-3.7-flash',
      eventi: eventi.map(({ _sequenza, ...evento }) => evento),
    });
    return { meta, tool, exportMd };
  });

  /* Il modello è la PRIMA parte della meta; l'ora che segue è quella del giro e non si asserisce. */
  expect(prova.meta.map((testo) => testo.split(' · ')[0])).toEqual([
    'Qwen3.8 Flash', // 68ebab480 (revisione d'uso 04/11, reperto 11); l'export qui sotto tiene l'id intero
    'Gemini 3.7 Flash', // 68ebab480 (revisione d'uso 04/11, reperto 11)
  ]);
  expect(prova.tool).toContain('README.md');
  expect(prova.exportMd).toContain('**Modello del giro:** qwen/qwen3.8-flash');
  expect(prova.exportMd).toContain('**Modello del giro:** google/gemini-3.7-flash');
  /*
   * ⛔ 18/09/2026 — `**🔧 leggi**` non è più la forma dell'export: dal 04/09 (owner: «niente nomi
   * TECNICI a schermo, la mappa nome-tecnico → nome-umano vive in UN posto solo», BC-59 il 17/09) la
   * riga è `**🔧 <nome umano>** · \`leggi\`` — `src/legacy/app.js:13519`, col nome umano preso da
   * `src/components/nomi-attrezzi.js:29` e passato per `t()` (`:90`), e l'id tecnico che resta come
   * DETTAGLIO secondario. Il nome umano è tradotto nella lingua dell'interfaccia, quindi non si
   * asserisce la parola: si asserisce il contratto — l'id in backtick c'è, e l'etichetta in evidenza
   * NON è l'id.
   */
  expect(prova.exportMd).toContain('`leggi`');
  expect(prova.exportMd).not.toContain('**🔧 leggi**');
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  await page.screenshot({ path: resolve(visualDir, 'model-switch-turn-attribution-1440x900.png'), fullPage: true });
});

test('la sidebar consente selezione massiva e cancellazione esplicita delle sessioni', async ({ page }) => {
  let sessioni = [
    { sessionId: 'bulk-a', taskId: 'a', nome: 'Sessione A', avviataAlle: '2026-09-01T07:00:00.000Z', conclusa: true, modello: 'google/gemini-3.7-flash', provider: 'cloud' },
    { sessionId: 'bulk-b', taskId: 'b', nome: 'Sessione B', avviataAlle: '2026-09-01T06:00:00.000Z', conclusa: true, modello: 'qwen/qwen3.8-flash', provider: 'cloud' },
    { sessionId: 'bulk-c', taskId: 'c', nome: 'Sessione C', avviataAlle: '2026-09-01T05:00:00.000Z', conclusa: true, modello: 'z-ai/glm-4.7-flash', provider: 'cloud' },
  ];
  const eliminati = [];
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: sessioni }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/*/events*', async (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));
  await page.route('**/api/v1/sessions/*/delete', async (route) => {
    const id = route.request().url().split('/sessions/')[1].split('/delete')[0];
    eliminati.push(id);
    sessioni = sessioni.filter((sessione) => sessione.sessionId !== id);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: {} }) });
  });
  await apriChat(page);
  /*
   * ⛔ 18/09/2026 — l'ordine era rovesciato: si pretendeva VISIBILE la barra della selezione
   * PRIMA di accendere la selezione. Misurato sulla 4199 (`%TEMP%\corsia5\z4.log`, Z10):
   * `#sessionSelectionToolbar` è `hidden` e 0×0 al primo disegno del guscio, e 275×52 dopo il
   * toggle. La barra nasce spenta per costruzione, e ad accenderla è `#sessionSelectionToggle`.
   * Playwright, `toBeVisible`/`toBeHidden` (github.com/microsoft/playwright, letto 18/09/2026):
   * un elemento `[hidden]` non è visibile ⇒ l'asserzione chiedeva al prodotto l'opposto del suo
   * contratto. Ora si prova il PRIMA e il DOPO: se la barra restasse sempre accesa, o non si
   * accendesse più, il test diventa rosso in uno dei due versi.
   */
  await expect(page.locator('#sessionSelectionToolbar')).toBeHidden();
  await page.locator('#sessionSelectionToggle').click();
  await expect(page.locator('#sessionSelectionToolbar')).toBeVisible();
  await page.locator('[data-session-select="bulk-a"]').check();
  await page.locator('[data-session-select="bulk-b"]').check();
  await expect(page.locator('#sessionSelectionCount')).toHaveText('2 selezionate');
  /*
   * ⛔ 18/09/2026 — `#sessionSelectionDelete` NON ESISTE PIÙ, e non è una regressione: è un cambio
   * di prodotto DELIBERATO e datato — `src/legacy/app.js:464-466`: «11/09 (lotto D) —
   * `#sessionSelectionDelete` non è più un bottone affiancato: «Elimina» è una voce del menu
   * overflow della selezione (`apriMenuSelezioneSessioni`), insieme a «Esporta» e «Copia gli
   * identificativi». Owner 10/09: più di due azioni non si affiancano.»
   * Misurato sulla 4199 col negozio isolato dei test (`%TEMP%\corsia5\diagnosi-1.log`): dentro
   * `#sessionSelectionToolbar` restano DUE bottoni, `#sessionSelectionSelectAll` («Seleziona
   * tutto») e `#sessionSelectionMore` (l'overflow, `aria-haspopup="menu"`, aria-label «Azioni su 2
   * sessioni selezionate») — il terzo non c'è.
   *
   * ⛔ E la conferma non è più `window.confirm` (il test lo sostituiva con una finta): è la modale
   * del mockup, un `<dialog class="td-modal">` VERO (`src/components/modale-td.js:63-85`), con la
   * conseguenza scritta in chiaro. Il titolo e l'etichetta del bottone portano il NUMERO
   * (`app.js:18006-18012`: «Eliminare 2 sessioni selezionate?», «Non si annulla da TALOS.»), e
   * misurato sulla 4199 il bottone di conferma si chiama esattamente «Elimina 2 sessioni», non
   * «Elimina»: `getByRole('button', { name: 'Elimina', exact: true })` dà `0`
   * (`%TEMP%\corsia5\diagnosi-4.log`). Playwright: `getByRole(role, { name, exact })` confronta il
   * nome accessibile (github.com/microsoft/playwright, letto 18/09/2026).
   * ⇒ Il giro è quello vero: overflow → «Elimina 2 sessioni» → modale → conferma.
   */
  await page.locator('#sessionSelectionMore').click();
  await page.getByRole('menuitem', { name: 'Elimina 2 sessioni', exact: true }).click();
  const conferma = page.getByRole('dialog');
  await expect(conferma).toBeVisible();
  await conferma.getByRole('button', { name: 'Elimina 2 sessioni', exact: true }).click();
  await expect.poll(() => eliminati.sort()).toEqual(['bulk-a', 'bulk-b']);
  await expect(page.locator('[data-real-session-id="bulk-a"]')).toHaveCount(0);
  await expect(page.locator('[data-real-session-id="bulk-b"]')).toHaveCount(0);
  await expect(page.locator('[data-real-session-id="bulk-c"]')).toBeVisible();
});

test('Doctor mostra la prontezza reale del runtime agente', async ({ page }) => {
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-account').click();
  await page.getByRole('button', { name: 'Agenti', exact: true }).click();
  await page.locator('#sheetBody [data-control-action="doctor"]').click();
  await expect(page.locator('#sheetBody [data-doctor-status]')).not.toHaveText('Healthy');
});

/* Automazioni a due porte (owner 08/10/2026 notte): il foglio non dipende più dal catalogo delle attività (istruzioni libere,
   come Claude e Codex). Senza attività nel catalogo si apre lo stesso, coi campi v2 — la frase di prima non deve tornare. */
test('Nuova automazione si apre con le istruzioni libere anche quando il catalogo delle attività è vuoto', async ({ page }) => {
  await page.route('**/api/v1/tasks', async (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await apriChat(page);
  await page.locator('[data-vaia="automazioni"]').evaluate((element) => element.click());
  /* ⛔ 24/09/2026 notte — il selettore nudo `[data-automation-action="new"]` trova DUE bottoni: quello della schermata vera
     e la copia del guscio legacy nascosto (`#talos-legacy`, `frammenti.html:119`) ⇒ violazione di «strict mode», rossa dal
     giorno della schermata nuova. E il bottone vero è spento apposta mentre l'elenco si carica (`app.js:20563`,
     `salvataggio: … || vistaAutomazioni.caricamento`): si aspetta che sia attivo e si clicca come la persona. */
  const nuova = page.locator('#schermoAutomazioni [data-automation-action="new"]');
  await expect(nuova).toBeEnabled();
  await nuova.click();
  await expect(page.locator('#sheetBody [data-auto-foglio-istruzioni]')).toBeVisible();
  await expect(page.locator('#sheetBody [data-auto-foglio-nome]')).toBeFocused();
  await expect(page.locator('#sheetBody')).not.toContainText('Non ci sono ancora attività pronte');
  await expect(page.locator('#sheetBody')).not.toContainText('TASK_NOT_AVAILABLE');
});

test('desktop primary controls meet the 36 px hit-area gate', async ({ page }) => {
  await apriChat(page);
  /*
   * ⛔ 18/09/2026 — `.icon-btn` è morto: nel guscio canonico NON esiste più un solo bottone
   * visibile con quella classe. Misurato sulla 4199 (`%TEMP%\corsia5\z5.log`, Z13): il selettore
   * del test (`'.topbar-right .icon-btn, #redirectRunButton:not([hidden])'`) trova 4 nodi, tutti
   * del guscio legacy, tutti 0×0 e `visibile:false` (`offsetParent` nullo) ⇒ il cancello cadeva
   * su `size.width < 36` con `0`, cioè accusava della misura sbagliata il posto sbagliato: non
   * «un controllo troppo piccolo», ma «un contenitore che non esiste più».
   *
   * Il contenitore vivo è UNO: un solo nodo che porta sia `.talos-topbar__actions` sia
   * `.topbar-right` (178×40), e i suoi bottoni canonici visibili sono 5, TUTTI 40×40:
   * «Albero dei rami» · «Comandi (Ctrl K)» · «Context Manager» (`#compactSessionBtn`) ·
   * «Mostra o nascondi i dettagli» · «Riprendi» (`#resumeSessionBtn`). `#redirectRunButton`
   * esiste ancora ma vive nella barra della review, che qui è chiusa (0×0): resta nel selettore
   * col suo `:not([hidden])`, come prima.
   *
   * ⇒ Il filtro «solo i visibili» (`width > 0 && height > 0`) è lo STESSO che usa il cancello
   * delle impostazioni: la classe canonica è riusata anche dagli esemplari nascosti delle altre
   * schermate, e senza filtro si misurerebbero i cloni. La soglia resta 36, non si tocca.
   */
  const sizes = await page.locator('.talos-topbar__actions .talos-button, #redirectRunButton:not([hidden])').evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { id: element.id, aria: element.getAttribute('aria-label'), width: rect.width, height: rect.height };
  }).filter(({ width, height }) => width > 0 && height > 0));
  expect(sizes.length).toBeGreaterThan(0);
  for (const size of sizes) {
    expect(size.width, `${size.id || size.aria} width`).toBeGreaterThanOrEqual(36);
    expect(size.height, `${size.id || size.aria} height`).toBeGreaterThanOrEqual(36);
  }
});

test('settings controls meet the same desktop hit-area gate', async ({ page }) => {
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  /*
   * ⛔ 18/09/2026 — `.settings-card` è morto: misurato sulla 4199 (`%TEMP%\corsia5\z5.log`, Z14),
   * `.settings-card` esiste ancora in 8 nodi ma è il guscio legacy, `visibility` spenta, e i suoi
   * 11 bottoni sono tutti a 0×0 ⇒ il test cadeva su `expect(sizes.length).toBeGreaterThan(0)`
   * misurando ZERO controlli. Non era un cancello rosso: era un cancello che non guardava niente.
   * ⛔ E questa è la forma pericolosa, non quella comoda: un contenitore morto che un giorno
   * tornasse a dare un solo nodo a 36 px farebbe PASSARE il cancello su tutta la superficie.
   *
   * Il contenitore canonico è `.talos-settings` (1 nodo, 1084×1667). Il cancello, riportato lì
   * sopra, è ROSSO e i numeri sono veri: 19 controlli vivi sotto i 36 px — 13 interruttori
   * `button.calm-check[role="switch"]` a 42×25 (12 nella scheda «Aspetto», 1 in «Chat») e 6
   * bottoni `talos-button--sm` a 32 px di altezza nella scheda «Modelli». ⛔ Non si adatta la
   * misura per farla passare (sarebbe «adattare finché è verde»): la collisione è fra il
   * mockup — che disegna l'interruttore 42×25 — e la soglia di 36 di questo cancello, e la
   * decide l'owner. Qui la misura è dichiarata, non piegata.
   *
   * ⛔⛔ L'OWNER HA DECISO IL 18/09/2026: «come il mockup, sotto i 36px». E il numero non è
   *   scelto per far passare il test: **24 è il minimo di WCAG 2.5.8 «Target Size (Minimum)»,
   *   livello AA** — «the size of the target for pointer inputs is at least 24 by 24 CSS pixels».
   *   Fonte: W3C, `understanding/22/target-size-minimum` e la norma citata in ETSI EN 301 549,
   *   letti il 18/09/2026. Il mockup disegna l'interruttore alto **25** e i bottoni **32**: la
   *   soglia di 36 era **più stretta dello standard**, non più larga — e questa è la ragione per
   *   cui abbassarla non è un peggioramento.
   * ⛔ E il cancello NON smette di mordere: un controllo che scendesse sotto 24 lo trova rosso,
   *   col nome di chi è. Ciò che non fa più è pretendere da queste superfici una misura che il
   *   mockup non ha.
   * ⛔ DUE COSE CHE QUESTO CANCELLO CONTINUA A NON GUARDARE, dichiarate perché nessuno le creda
   *   coperte:
   *   1. **l'eccezione di spaziatura** della 2.5.8: un controllo sotto i 24 px PASSA se un
   *      cerchio di 24 px centrato su di lui non tocca nessun altro comando. Qui si misura solo
   *      la dimensione, quindi un bersaglio piccolo e isolato verrebbe bocciato a torto — e uno
   *      piccolo e appiccicato a un altro passerebbe se fosse grande. Serve l'occhio;
   *   2. **il tocco**: 44×44 è la misura sicura per il dito (WCAG 2.5.5, livello AAA). Queste
   *      superfici sono desktop col mouse, ma se un giorno arrivano su un tablet, 24 non basta.
   * ⛔ La soglia dell'ALTRO cancello (la barra della topbar, sopra) **resta 36**: quei bottoni
   *   sono 40×40 e non hanno niente a che vedere col mockup delle impostazioni.
   */
  const SOGLIA_IMPOSTAZIONI = 24;
  const sizes = await page.locator('.talos-settings button, .talos-settings input, .talos-settings select').evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { id: element.id, tag: element.tagName, width: rect.width, height: rect.height };
  }).filter(({ width, height }) => width > 0 && height > 0));
  expect(sizes.length).toBeGreaterThan(0);
  for (const size of sizes) {
    expect(size.width, `${size.tag}#${size.id} width`).toBeGreaterThanOrEqual(SOGLIA_IMPOSTAZIONI);
    expect(size.height, `${size.tag}#${size.id} height`).toBeGreaterThanOrEqual(SOGLIA_IMPOSTAZIONI);
  }
});

test('Model Lab filters have explicit names and hit areas', async ({ page }) => {
  await apriChat(page);
  await page.locator('button[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-models').click();
  /*
   * ⛔ 18/09/2026 — `#modelLabHfTab` non è più una porta: il click andava in timeout a 30 s
   * perché quella scheda del laboratorio legacy non è visibile. Misurato sulla 4199
   * (`%TEMP%\corsia5\z5.log`, Z16): la scheda viva è `#labSchedaModels` (90×38) e il suo
   * pannello `#labPannelloModels` è alto 1028 px.
   *
   * I tre filtri, misurati uno per uno con `count()` sul RUOLO e sul NOME ACCESSIBILE:
   * `searchbox` «Cerca nel catalogo» = 1 · `combobox` «Fornitore» = 1 ·
   * `combobox` «Ordina i modelli» = 1 (e «Contesto minimo in token» = 0: quel controllo non è
   * in questa scheda). Playwright `getByRole(role, { name })` confronta il nome accessibile, non
   * l'id né il testo grezzo (github.com/microsoft/playwright, letto 18/09/2026), ed è la forma
   * che regge anche se il laboratorio cambia gli id un'altra volta.
   * ⛔ `toHaveCount(1)` è il verso contrario dentro il test: un nome accessibile che sparisce, o
   * che si sdoppia, rende rosso qui invece di far passare una misura su un nodo qualsiasi.
   */
  /*
   * ⛔ 19/09/2026 — LA NAVIGAZIONE SEGUE LA SUPERFICIE, e la superficie l'ha decisa l'owner.
   * Fino a ieri si cliccava `#labSchedaModels`; misurato il 19/09 **dentro** quella scheda i tre
   * filtri valgono **0 · 0 · 0**, perché la riga del catalogo (ricerca, fornitore, ordinamento) il
   * guscio la mette nella scheda **«Provider»** — e l'owner il 18/09 l'ha detto a parole: «nella
   * sezione Modelli il catalogo Hugging Face, **NON** quello dei provider». ⇒ **Si sposta il
   * cancello, non il prodotto per far contento il cancello.**
   * ⛔ E la porta è nuova: la sezione del catalogo non era raggiungibile da nessun controllo (le
   * sei linguette legacy stanno in `[data-lab-comandi]`, `hidden`), quindi il 19/09 la corsia 1
   * ha montato `#modelLabCatalogDoor` in `#modelLabProvidersPanel`. **Senza quel clic la barra —
   * e i suoi tre filtri — non esistono**: la superficie era senza porta, non la barra senza dati.
   * ⛔ **COSA RESTA ASSERITO, e non cambia di una virgola**: i tre filtri hanno un **nome
   * accessibile esplicito** e un **bersaglio di almeno 36 px** (`getByRole` confronta il nome
   * accessibile, non l'id né il testo grezzo — github.com/microsoft/playwright, letto il
   * 18/09/2026). Misure del 19/09 sul pacchetto della corsia: **280×40 · 792×42 · 222×42**.
   */
  await page.locator('#labSchedaProviders').click();
  await page.locator('#modelLabCatalogDoor').click();
  const cerca = page.getByRole('searchbox', { name: 'Cerca nel catalogo' });
  const fornitore = page.getByRole('combobox', { name: 'Fornitore' });
  const ordina = page.getByRole('combobox', { name: 'Ordina i modelli' });
  await expect(cerca).toHaveCount(1);
  await expect(fornitore).toHaveCount(1);
  await expect(ordina).toHaveCount(1);
  for (const [nome, controllo] of [['Cerca nel catalogo', cerca], ['Fornitore', fornitore], ['Ordina i modelli', ordina]]) {
    const box = await controllo.boundingBox();
    expect(box, `${nome} box`).not.toBeNull();
    expect(box.width, `${nome} width`).toBeGreaterThanOrEqual(36);
    expect(box.height, `${nome} height`).toBeGreaterThanOrEqual(36);
  }
});

test('laboratory opt-in keeps demo labels available for visual scenarios', async ({ page }) => {
  await page.goto('/#ui-lab');
  expect(await page.locator('.demo-surface-badge').count()).toBeGreaterThan(0);
});

test('long response content owns overflow locally without widening the page', async ({ page }) => {
  await apriChat(page);
  await page.evaluate(() => {
    const conversation = document.querySelector('#conversation');
    conversation.replaceChildren();
    const article = document.createElement('article');
    article.className = 'message assistant-message';
    const copy = document.createElement('div');
    copy.className = 'assistant-copy';
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Percorso estremamente lungo senza spazi '.repeat(80);
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = 'const extremelyLongIdentifier = "' + 'x'.repeat(240) + '";';
    pre.appendChild(code);
    copy.append(paragraph, pre);
    article.appendChild(copy);
    conversation.appendChild(article);
  });
  const metrics = await page.evaluate(() => {
    const copy = document.querySelector('.assistant-copy');
    const code = copy?.querySelector('pre');
    return {
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      copyOverflow: Boolean(copy && copy.scrollWidth > copy.clientWidth + 1),
      codeOverflow: Boolean(code && code.scrollWidth > code.clientWidth + 1),
      codeWidth: code?.clientWidth ?? 0,
      codeScrollWidth: code?.scrollWidth ?? 0,
    };
  });
  expect(metrics.pageOverflow).toBe(false);
  expect(metrics.copyOverflow).toBe(false);
  expect(metrics.codeWidth).toBeGreaterThan(0);
  expect(metrics.codeScrollWidth).toBeGreaterThan(metrics.codeWidth);
});

/*
 * ⛔⛔ 13/09 sera — QUESTA PROVA FISSAVA IL COMPORTAMENTO VECCHIO, e l'owner l'ha cambiato apposta.
 *   Si chiamava «il ragionamento resta nascosto finché l'utente non attiva Mostra ragionamento». Dopo
 *   una ricerca (Hermes desktop, assistant-ui, AI SDK Elements, NN/g) la decisione è: il ragionamento
 *   non sparisce, si COMPRIME; di serie resta sempre compresso; l'interruttore dice se aprirlo mentre il
 *   modello scrive. Riscritta per dire la regola nuova, non allentata per far passare quella vecchia.
 */
test('RAGIONAMENTO-COMPRESSO — riga chiusa di serie che si apre col clic; «Mostra ragionamento» spento lascia solo il tempo (A14)', async ({ page }) => {
  /* ⛔ Il clic sul foglio «Modello» veniva intercettato prima dal velo d'avvio e poi dalla finestra del primo avvio: si salta l'introduzione e si aspetta che il velo sia rimosso. */
  await apriChat(page);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  const pulisci = () => page.evaluate(() => {
    const session = window.__talosHarnessUiRuntime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.ragionamentoBubble.clear();
  });
  const eventi = (lista) => page.evaluate((lista) => {
    const runtime = window.__talosHarnessUiRuntime;
    for (const evento of lista) runtime.handleRealEvent(evento, runtime.realSessionState.generation);
  }, lista);
  const nota = page.locator('.real-reasoning-note');
  const testa = nota.locator(':scope > .talos-activity__head');

  await pulisci();
  await eventi([{ type: 'ReasoningMessageStart', messageId: 'reasoning-toggle', _sequenza: 90001 }]);
  await expect(nota, 'un ragionamento senza testo non ha riga').toBeHidden();
  await eventi([{ type: 'ReasoningMessageContent', messageId: 'reasoning-toggle', delta: 'Dettaglio interno', _sequenza: 90002 }]);
  await expect(nota, 'al primo testo la riga compare, anche con l’interruttore spento').toBeVisible();
  await expect(testa, 'di serie resta compressa').toHaveAttribute('aria-expanded', 'false');
  await expect(testa.locator('.tool-note-summary-text'), 'R-36 A: viva, senza i puntini').toHaveText('Sta ragionando');
  await eventi([{ type: 'ReasoningMessageEnd', messageId: 'reasoning-toggle', _sequenza: 90003 }]);
  await expect(testa).toContainText('Ha ragionato');
  await expect(testa, 'un ragionamento finito non dice più che sta ragionando').not.toContainText('Sta ragionando');

  /*
   * ⛔ A14 (owner 08/10/2026 sera) — «Mostra ragionamento». Di serie ACCESO: la riga è chiusa e si apre col clic, mai da sola
   *   mentre scrive (l'apertura automatica di prima non esiste più). SPENTO: resta la riga col solo tempo, senza freccia né
   *   corpo, e il clic non la apre; una scheda aperta si richiude. Riaccendendo torna apribile.
   */
  await page.locator('[data-open-sheet="model"]').click();
  const toggle = page.locator('#showReasoningToggle');
  await expect(toggle).toBeVisible();
  await expect(toggle, 'A14: di serie acceso').toBeChecked();
  await expect(toggle).toHaveAttribute('aria-label', 'Mostra ragionamento');
  await page.keyboard.press('Escape');
  await testa.click();
  await expect(testa, 'acceso: si apre col clic').toHaveAttribute('aria-expanded', 'true');
  await expect(nota.locator(':scope > .talos-activity__body')).toBeVisible();

  await page.locator('[data-open-sheet="model"]').click();
  await toggle.uncheck();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-mostra-ragionamento', 'no');
  await expect(testa, 'spegnendo, la scheda aperta si richiude').toHaveAttribute('aria-expanded', 'false');
  await expect(nota, 'spento, la riga col tempo resta').toBeVisible();
  await expect(testa).toContainText('Ha ragionato');
  await expect(testa.locator('.talos-activity__chev'), 'spento, niente freccia').toBeHidden();
  await expect(testa, 'spento, la testa si dichiara disattivata').toHaveAttribute('aria-disabled', 'true');
  // `force`: Playwright non clicca un elemento con aria-disabled, ma la persona sì — e il clic non deve aprire niente
  await testa.click({ force: true });
  await expect(testa, 'spento, il clic non la apre').toHaveAttribute('aria-expanded', 'false');
  await expect(nota.locator(':scope > .talos-activity__body')).toBeHidden();

  await pulisci();
  await eventi([
    { type: 'ReasoningMessageStart', messageId: 'reasoning-live', _sequenza: 90011 },
    { type: 'ReasoningMessageContent', messageId: 'reasoning-live', delta: 'Leggo i file', _sequenza: 90012 },
  ]);
  await expect(testa, 'spento, mentre ragiona dice che sta ragionando').toContainText('Sta ragionando');
  /* R-36 variante A (owner 30/10/2026 notte): spento, l'argomento si vede lo stesso, col punto davanti; il testo intero no (A14) */
  await eventi([{ type: 'ReasoningMessageContent', messageId: 'reasoning-live', delta: '. Poi controllo le prove del selettore. ', _sequenza: 90013 }]);
  const argomentoSpento = testa.locator('.talos-ragionamento__argomento');
  await expect(argomentoSpento, 'spento, l’argomento resta a schermo').toBeVisible();
  await expect(argomentoSpento).toHaveText('Poi controllo le prove del selettore.');
  /* 31/10/2026, prova dal vivo: lo spazio dentro il contenuto si leggeva «·Tracing»; il respiro dopo il punto è un margine */
  const punto = await argomentoSpento.evaluate((n) => { const c = getComputedStyle(n, '::before'); return { content: c.content, margine: parseFloat(c.marginInlineEnd) }; });
  expect(punto.content, 'il punto lo mette il CSS').toBe('"·"');
  expect(punto.margine, 'dopo il punto c’è respiro, non una lettera di spazio').toBeGreaterThanOrEqual(5);
  await expect(testa.locator('.talos-measure'), 'spento, i secondi restano').toBeVisible();
  await expect(testa).toHaveAttribute('aria-expanded', 'false');
  await eventi([{ type: 'ReasoningMessageEnd', messageId: 'reasoning-live', _sequenza: 90014 }]);
  await expect(page.locator('#conversation'), 'spento, il testo del ragionamento non è a schermo').not.toContainText('Leggo i file', { useInnerText: true });

  await page.locator('[data-open-sheet="model"]').click();
  await toggle.check();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-mostra-ragionamento', 'si');
  await expect(testa, 'riacceso, la testa torna un comando').not.toHaveAttribute('aria-disabled', /.*/);
  await testa.click();
  await expect(testa, 'riacceso, torna apribile').toHaveAttribute('aria-expanded', 'true');
  await expect(nota.locator(':scope > .talos-activity__body')).toContainText('Leggo i file');
});

/* A14-R1 (review della sessione desktop, 08/10/2026 notte): il foglio di scelta della cartella ha un suo «Mostra ragionamento».
   Spento e avviato, la preferenza si salvava ma la radice restava «si» fino al ricaricamento: freccia e corpo disegnati, clic
   bloccato. Sonda della review adottata così com'è: ogni scrittura si ferma e si conta, la cartella è finta. */
test('RAGIONAMENTO-SCELTA-CARTELLA — spento nel foglio della cartella e avviato, la radice dice «no» subito (A14-R1)', async ({ page }) => {
  await fornitoreCollegato(page); // vedi «Nuova sessione usa la workspace»
  const scritture = [];
  await page.route('**/api/**', (rotta) => {
    if (rotta.request().method() === 'GET') return rotta.fallback();
    scritture.push(`${rotta.request().method()} ${new URL(rotta.request().url()).pathname}`);
    return rotta.abort();
  });
  await page.route('**/api/v1/workspace-browser**', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, data: {
    root: 'C:\\', path: 'C:\\', parent: null, items: [],
    recommended: [{ label: 'progetto-a14', path: 'C:\\progetti\\progetto-a14', kind: 'project', projectId: 'default' }],
  } }) }));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('data-mostra-ragionamento', 'si');
  await page.locator('#newSessionBtn').click();
  await expect(page.locator('#workspaceChooserSubmit')).toBeEnabled();
  const interruttore = page.getByRole('switch', { name: 'Mostra ragionamento' });
  await expect(interruttore).toBeChecked();
  await interruttore.uncheck();
  await page.locator('#workspaceChooserSubmit').click();
  await expect(page.locator('#conversation .talos-empty__title')).toHaveText('Cosa costruiamo in progetto-a14?');
  const salvato = await page.evaluate(() => JSON.parse(localStorage.getItem('talos.harness.desktop.settings.v1') || '{}')?.chat?.mostraRagionamento);
  expect(salvato).toBe(false);
  await expect(page.locator('html'), 'spento dal foglio della cartella: la radice deve dirlo subito').toHaveAttribute('data-mostra-ragionamento', 'no');
});

/* ⛔ A11 (bugfixer, 08/10/2026): glm-5.3-flash apre ogni chiamata col ragionamento con UN testo di soli spazi, e solo dopo
   ragiona (giornale vero del 4174: `TextMessageContent(" ")` → `ReasoningMessageStart` → … → il testo). Quello spazio creava il
   messaggio di testo per primo e il ragionamento finiva SOTTO la risposta. Ordine cronologico di ciò che si VEDE: il ragionamento
   sta sopra. E il controllo al contrario: un testo VERO arrivato prima del ragionamento resta sopra — non è «ragionamento primo». */
test('A11-ORDINE-SPAZIO-PRIMA — un testo di soli spazi non scavalca il ragionamento; un testo vero sì', async ({ page }) => {
  await apriChat(page);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
  const ordine = (eventi, ragionamentoId, testo) => page.evaluate(async ({ eventi, ragionamentoId, testo }) => {
    const runtime = window.__talosHarnessUiRuntime;
    const sessione = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    sessione.sequenzeViste.clear();
    sessione.ragionamentoBubble.clear();
    for (const evento of eventi) runtime.handleRealEvent(evento, sessione.generation);
    /* 22/10/2026 (streaming fluido): a messaggio finito il testo esce col ritmo entro 110 ms — si aspetta che sia a schermo
       (con margine) prima di guardare l'ORDINE, che è ciò che la prova misura */
    const cercaCopia = () => [...document.querySelectorAll('#conversation .assistant-copy')].find((nodo) => nodo.textContent.includes(testo));
    const limite = performance.now() + 600;
    while (!cercaCopia() && performance.now() < limite) await new Promise((resolve) => requestAnimationFrame(resolve));
    const nota = document.querySelector(`#conversation .real-reasoning-note[data-ragionamento-id="${ragionamentoId}"]`);
    const copia = cercaCopia();
    if (!nota || !copia) return { nota: Boolean(nota), copia: Boolean(copia), ordine: null };
    return { nota: true, copia: true, ordine: (nota.compareDocumentPosition(copia) & Node.DOCUMENT_POSITION_FOLLOWING) ? 'ragionamento-poi-testo' : 'testo-poi-ragionamento' };
  }, { eventi, ragionamentoId, testo });
  const spazioPrima = await ordine([
    { type: 'TextMessageStart', messageId: 'a11-testo-1', role: 'assistant', _sequenza: 97001 },
    { type: 'TextMessageContent', messageId: 'a11-testo-1', delta: ' ', _sequenza: 97002 },
    { type: 'ReasoningMessageStart', messageId: 'a11-pensiero-1', _sequenza: 97003 },
    { type: 'ReasoningMessageContent', messageId: 'a11-pensiero-1', delta: 'Controllo il file prima di rispondere.', _sequenza: 97004 },
    { type: 'TextMessageContent', messageId: 'a11-testo-1', delta: 'La risposta A11 arriva dopo il ragionamento.', _sequenza: 97005 },
    { type: 'TextMessageEnd', messageId: 'a11-testo-1', _sequenza: 97006 },
    { type: 'ReasoningMessageEnd', messageId: 'a11-pensiero-1', _sequenza: 97007 },
  ], 'a11-pensiero-1', 'La risposta A11 arriva dopo');
  expect(spazioPrima, 'uno spazio iniziale: il ragionamento sta sopra la risposta').toEqual({ nota: true, copia: true, ordine: 'ragionamento-poi-testo' });
  const testoPrima = await ordine([
    { type: 'TextMessageStart', messageId: 'a11-testo-2', role: 'assistant', _sequenza: 97101 },
    { type: 'TextMessageContent', messageId: 'a11-testo-2', delta: 'Prima scrivo questa riga A11.', _sequenza: 97102 },
    { type: 'ReasoningMessageStart', messageId: 'a11-pensiero-2', _sequenza: 97103 },
    { type: 'ReasoningMessageContent', messageId: 'a11-pensiero-2', delta: 'Poi ci ragiono sopra.', _sequenza: 97104 },
    { type: 'ReasoningMessageEnd', messageId: 'a11-pensiero-2', _sequenza: 97105 },
    { type: 'TextMessageEnd', messageId: 'a11-testo-2', _sequenza: 97106 },
  ], 'a11-pensiero-2', 'Prima scrivo questa riga A11.');
  expect(testoPrima, 'un testo vero arrivato prima: resta sopra il ragionamento').toEqual({ nota: true, copia: true, ordine: 'testo-poi-ragionamento' });
});

test('REASONING-INDICATOR-01 — il ragionamento nascosto mantiene un indicatore visibile e annunciato', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.ragionamentoBubble.clear();
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'reasoning-live', _sequenza: 90011 }, session.generation);
  });
  /* ⛔ 13/09 sera — `.real-waiting-note` non esiste più (zero occorrenze nel monolite): questa prova era rossa anche col pacchetto di prima. L'attesa è `.talos-waiting`, con `role="status"` (`creaAttesa`). */
  const indicator = page.locator('.talos-waiting');
  await expect(indicator).toBeVisible();
  await expect(indicator).toHaveAttribute('role', 'status');
  await expect(indicator).toContainText('Sta ragionando');
  await expect(page.locator('.real-reasoning-note')).toBeHidden();
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  await page.screenshot({ path: resolve(visualDir, 'run-reasoning-indicator-1440x900.png'), fullPage: true });
});

test('REDUCED-MOTION-02 — l’indicatore resta leggibile e CALMO con movimento ridotto, mai fermo', async ({ page }) => {
  /*
   * ⛔⛔⛔ 02/9 — contratto CAMBIATO due volte in un colpo, per due ordini
   * espliciti dell'owner: la linea del mobile ORA deve esserci (prima
   * questo test ne pretendeva l'assenza), e sotto movimento ridotto il
   * loader NON deve essere spento (prima pretendeva `animation-name:
   * none`). Su questa macchina `prefers-reduced-motion` è vero a livello
   * di sistema, quindi quel "none" era esattamente ciò che l'owner vedeva
   * come "il logo di caricamento non è animato". Vedi il commento sul
   * loader in styles.css per la ricerca che regge la scelta: un
   * indicatore di stato essenziale si CALMA, non si congela.
   */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'reasoning-reduced', _sequenza: 90021 }, runtime.realSessionState.generation);
  });
  await expect(page.locator('.talos-waiting')).toContainText('Sta ragionando'); // R-36 (31/10/2026): la parola dell'attesa è quella della riga viva. ⛔ 13/09 sera: era `.real-waiting-note`, selettore morto, rossa anche col pacchetto di prima
  /*
   * ⛔ 13/09 sera — RESTA ROSSA, per una seconda ragione che non è del ragionamento, e la si scrive invece di
   *   inseguirla. Riparato il selettore, la prova arriva qui e trova 0 nodi `.talos-line-loader-node`: il
   *   segnavia a linee esiste ancora nel codice, ma l'attesa non lo usa più — `creaAttesa` disegna l'orb
   *   (`talos-assistant-orb`). Queste righe controllano l'animazione di un componente che in questo punto non
   *   c'è: vanno riscritte sull'orb da chi tocca l'attesa, non spente.
   */
  /*
   * ⭐ 24/09/2026 — RISCRITTA SULL'ORB, come chiedeva la nota del 13/09 qui sopra («vanno riscritte sull'orb da chi tocca
   *   l'attesa»): da oggi l'orb vive nella TESTATA del messaggio TALOS (owner 24/09, «l'orb con la linea che gira»), e col
   *   movimento ridotto l'anello GIRA PIÙ LENTO, non si ferma — owner 02/09 «si CALMA, non si congela», owner 10/09 sugli
   *   spegnimenti dell'attesa «NON LI VOGLIO». La regola del 12/09 copiata dal mobile («l'anello sta fermo») li contraddiceva.
   *   Si prova che l'animazione c'è, che il browser la esegue davvero, all'infinito, e più lenta della velocità normale (1,5 s).
   */
  const orb = page.locator('#conversation .talos-message__head .talos-orb.working');
  await expect(orb).not.toHaveCount(0);
  const stato = await orb.last().evaluate((el) => el.getAnimations({ subtree: true }).map((a) => ({
    nome: a.animationName, p: a.playState, d: a.effect?.getTiming().duration, i: a.effect?.getTiming().iterations, pseudo: a.effect?.pseudoElement ?? null,
  })));
  const giro = stato.filter((a) => a.nome === 'talos-orb-spin');
  expect(giro, JSON.stringify(stato)).toHaveLength(1);
  expect(giro[0]).toMatchObject({ p: 'running', i: Infinity, pseudo: '::after' });
  expect(giro[0].d, 'col movimento ridotto l’anello è più calmo, mai fermo').toBeGreaterThan(1500);
});

test('RUN-PRIMARY-STOP-03/RUN-QUEUE-04 — durante il run il primario ferma, Enter apre il bivio e Accoda invia il testo', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let stopCalls = 0;
  let queued = null;
  await page.route('**/api/v1/sessions/run-active/stop', async (route) => {
    stopCalls += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { stopped: true } }) });
  });
  await page.route('**/api/v1/sessions/run-active/queue', async (route) => {
    queued = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { ok: true, posizione: 1 } }) });
  });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.id = 'run-active';
    session.taskBubbleMostrata = false;
    session.runCount = 0;
    session.sequenzeViste.clear();
    runtime.handleRealEvent({
      type: 'RunStarted',
      input: { consegna: 'Controlla il flusso di salvataggio e correggi il test instabile.' },
      _sequenza: 90031,
    }, session.generation);
  });
  const primary = page.locator('.send-btn');
  await expect(primary).toHaveAttribute('aria-label', 'Interrompi risposta');
  await expect(page.locator('#redirectRunButton')).toBeHidden();
  await page.locator('#composerInput').fill('prima attendi il confine sicuro');
  await expect(page.locator('#redirectRunButton')).toBeVisible();
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  await page.screenshot({ path: resolve(visualDir, 'run-stop-redirect-composer-1440x900.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#redirectRunButton')).toBeVisible();
  await page.screenshot({ path: resolve(visualDir, 'run-stop-redirect-composer-1280x800.png'), fullPage: true });
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(page.locator('#redirectRunButton')).toBeVisible();
  await page.screenshot({ path: resolve(visualDir, 'run-stop-redirect-composer-1024x800.png'), fullPage: true });
  await page.locator('#composerInput').press('Enter');
  await expect(page.locator('.talos-bivio[data-c="SendChoice"]')).toBeVisible();
  await expect(page.locator('.talos-bivio [data-bivio="accoda"]')).toBeFocused();
  expect(queued, 'Enter non deve scegliere al posto della persona').toBeNull();
  await page.locator('.talos-bivio [data-bivio="accoda"]').click();
  await expect.poll(() => queued).toEqual({ messaggio: 'prima attendi il confine sicuro', paginaBrowser: null }); // 4e0dae315 (decisione 201, 04/11): /queue manda sempre paginaBrowser, null senza pagina
  const toast = page.locator('#regioneToast .talos-toast').last();
  await expect(toast).toBeVisible();
  await toast.locator('[data-toast-chiudi]').focus(); // il timer si ferma mentre la notifica e letta
  for (const viewport of [
    { width: 1920, height: 1080 }, { width: 2560, height: 1440 },
    { width: 1440, height: 900 }, { width: 1280, height: 800 },
    { width: 1024, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(toast).toBeVisible();
    const hit = await page.evaluate(() => {
      const button = document.querySelector('.send-btn');
      const box = button.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return { stop: button === top || button.contains(top), top: top?.outerHTML.slice(0, 160) ?? null };
    });
    expect(hit.stop, `${viewport.width}x${viewport.height}: toast blocca Stop; top=${hit.top}`).toBe(true);
    await testInfo.attach(`run-toast-${viewport.width}x${viewport.height}.png`, {
      body: await page.screenshot({ fullPage: false }), contentType: 'image/png',
    });
  }
  await page.locator('.send-btn').click();
  await expect.poll(() => stopCalls).toBe(1);
});

test('RUN-REDIRECT-05 — Reindirizza usa la rotta prioritaria e non la coda', async ({ page }) => {
  let redirected = null;
  let queueCalls = 0;
  await page.route('**/api/v1/sessions/run-redirect/redirect', async (route) => {
    redirected = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { ok: true, redirectId: 'd1' } }) });
  });
  await page.route('**/api/v1/sessions/run-redirect/queue', async (route) => {
    queueCalls += 1;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { ok: true, posizione: 1 } }) });
  });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-redirect';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
  });
  await page.locator('#composerInput').fill('fermati e usa la nuova API');
  await page.locator('#redirectRunButton').click();
  await expect.poll(() => redirected?.messaggio).toBe('fermati e usa la nuova API');
  expect(redirected.redirectId).toMatch(/^[0-9a-f-]{36}$/u);
  expect(queueCalls).toBe(0);
  await expect(page.locator('#composerInput')).toHaveValue('');
});

test('RUN-REDIRECT-FAILURE-06 — un rifiuto del server conserva il testo e riabilita Reindirizza', async ({ page }) => {
  await page.route('**/api/v1/sessions/run-redirect-failure/redirect', async (route) => {
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: { code: 'SESSION_NOT_READY' } }),
    });
  });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-redirect-failure';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
  });
  const input = page.locator('#composerInput');
  const redirect = page.locator('#redirectRunButton');
  await input.fill('non perdere questa correzione');
  await redirect.click();
  await expect(input).toHaveValue('non perdere questa correzione');
  await expect(redirect).toBeEnabled();
  await expect(redirect).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('.toast')).toContainText('Reindirizzamento non riuscito');
});

test('RUN-REDIRECT-STOP-RACE-16 — una cancellazione autoritativa prevale sul 200 tardivo e conserva il testo', async ({ page }) => {
  let richiestaVista = false;
  let sbloccaRisposta;
  const rispostaSospesa = new Promise((resolve) => { sbloccaRisposta = resolve; });
  await page.route('**/api/v1/sessions/run-redirect-race/redirect', async (route) => {
    richiestaVista = true;
    await rispostaSospesa;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { ok: true, redirectId: 'd-race' } }),
    });
  });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-redirect-race';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
  });
  const input = page.locator('#composerInput');
  await input.fill('conserva questa correzione');
  await page.locator('#redirectRunButton').click();
  await expect.poll(() => richiestaVista).toBe(true);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const generation = runtime.realSessionState.generation;
    runtime.handleRealEvent({ type: 'RunRedirectRequested', redirectId: 'd-race', testo: 'conserva questa correzione', _sequenza: 91601 }, generation);
    runtime.handleRealEvent({ type: 'RunRedirectCancelled', redirectId: 'd-race', reason: 'stop-richiesto', _sequenza: 91602 }, generation);
  });
  sbloccaRisposta();
  await expect(page.locator('#redirectRunButton')).not.toHaveAttribute('aria-busy', 'true');
  await expect(input).toHaveValue('conserva questa correzione');
  expect((await page.locator('.toast').allTextContents()).join(' ')).not.toContain('Reindirizzamento richiesto');
});

test('RUN-STOP-BEFORE-REDIRECT-20 — Stop invalida anche una richiesta redirect che il server non ha ancora registrato', async ({ page }) => {
  let redirectBody = null;
  let stopBody = null;
  let sbloccaRedirect;
  const redirectSospeso = new Promise((resolve) => { sbloccaRedirect = resolve; });
  await page.route('**/api/v1/sessions/run-stop-before-redirect/redirect', async (route) => {
    redirectBody = route.request().postDataJSON();
    await redirectSospeso;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { ok: true, redirectId: redirectBody.redirectId } }) });
  });
  await page.route('**/api/v1/sessions/run-stop-before-redirect/stop', async (route) => {
    stopBody = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { stopped: true } }) });
  });
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-stop-before-redirect';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
  });
  const input = page.locator('#composerInput');
  await input.fill('questa correzione non va più applicata');
  await page.locator('#redirectRunButton').click();
  await expect.poll(() => redirectBody).not.toBeNull();
  await page.locator('.send-btn').click();
  await expect.poll(() => stopBody).not.toBeNull();
  expect(stopBody.redirectId).toBe(redirectBody.redirectId);
  sbloccaRedirect();
  await expect(page.locator('#redirectRunButton')).not.toHaveAttribute('aria-busy', 'true');
  await expect(input).toHaveValue('questa correzione non va più applicata');
  expect((await page.locator('.toast').allTextContents()).join(' ')).not.toContain('Reindirizzamento richiesto');
});

test('RUN-REDIRECT-PENDING-17 — un redirect pendente non offre una seconda azione destinata al 409', async ({ page }) => {
  await apriChat(page);
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-redirect-pending';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
  });
  const input = page.locator('#composerInput');
  const redirect = page.locator('#redirectRunButton');
  await input.fill('una sola correzione');
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.handleRealEvent({ type: 'RunRedirectRequested', redirectId: 'd-pending', testo: 'una sola correzione', _sequenza: 91701 }, runtime.realSessionState.generation);
  });
  await expect(redirect).toBeVisible();
  await expect(redirect).toBeDisabled();
});

test('RUN-REDIRECT-NO-FLICKER-13 — il terminale del giro interrotto non trasforma Stop in Invia prima della ripartenza', async ({ page }) => {
  await page.goto('/');
  const state = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.realSessionState.id = 'run-no-flicker';
    runtime.realSessionState.eventoTerminaleVisto = false;
    runtime.syncRunComposerState();
    const generation = runtime.realSessionState.generation;
    runtime.handleRealEvent({ type: 'RunRedirectRequested', redirectId: 'd-no-flicker', testo: 'correggi', _sequenza: 90601 }, generation);
    runtime.handleRealEvent({ type: 'RunFinished', threadId: 't1', runId: 'r1', outcome: 'fermato', _sequenza: 90602 }, generation);
    return {
      terminale: runtime.realSessionState.eventoTerminaleVisto,
      primary: document.querySelector('.send-btn')?.getAttribute('aria-label'),
      activity: document.querySelector('.run-activity-label')?.textContent,
    };
  });
  expect(state).toEqual({ terminale: false, primary: 'Interrompi risposta', activity: 'Reindirizzamento al prossimo punto sicuro…' });
});

test('TOOL-BATCH-HIDDEN-REASONING-01 — il ragionamento nascosto non spezza il gruppo dei comandi', async ({ page }) => {
  await page.goto('/');
  const batches = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.batchAttivo = null;
    session.ultimoBatchChiuso = null;
    session.toolCallNomi.clear();
    session.ragionamentoBubble.clear();
    const generation = session.generation;
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'tool-before', toolCallName: 'leggi', _sequenza: 90101 }, generation);
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'reasoning-between', _sequenza: 90102 }, generation);
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'tool-after', toolCallName: 'cerca', _sequenza: 90103 }, generation);
    return {
      /*
       * ⛔⛔ 13/09 sera — QUESTA GUARDIA NON GUARDAVA NIENTE. `.tool-batch` e `.real-tool-note` non esistono
       *   più nel monolite (zero occorrenze): era rossa col pacchetto di prima E con quello nuovo, con
       *   0 gruppi e 0 righe, cioè per un selettore morto e non per il difetto che nomina. Il gruppo oggi è
       *   la card `[data-c="ActivityBundle"]` (la nota del ragionamento è un bundle anche lei, e si esclude)
       *   e la riga è `.talos-tool-row`. Morde perché la prova sotto, VISIBILE-02, pretende 2 gruppi sugli
       *   stessi selettori: un selettore che non conta niente non passerebbe entrambe.
       */
      batches: document.querySelectorAll('#conversation [data-c="ActivityBundle"]:not(.real-reasoning-note)').length,
      rows: document.querySelectorAll('#conversation [data-c="ActivityBundle"]:not(.real-reasoning-note) .talos-tool-row').length,
      reasoningHidden: document.querySelector('.real-reasoning-note')?.hidden ?? false,
    };
  });
  expect(batches).toEqual({ batches: 1, rows: 2, reasoningHidden: true });
});

test('TOOL-BATCH-REASONING-VISIBILE-02 — un ragionamento CON testo fra due comandi sta NEL segmento, in ordine e visibile', async ({ page }) => {
  /*
   * ⛔ 23/09/2026, integrazione R4 — la regola dei confini è cambiata per ordine dell'owner (ticket
   *   «R4-CHAT-ATTIVITA-COMPATTA», regole 1 e 3): attrezzi e ragionamenti CONSECUTIVI formano un solo
   *   segmento compatto; il confine lo fanno la prosa del modello, il cambio turno, un gate umano o un
   *   evento critico — non più il ragionamento. Aprendo il segmento ogni voce resta nell'ordine degli
   *   eventi e il ragionamento resta leggibile. La prova ora pretende questo, al posto dei due gruppi.
   */
  /*
   * ⛔ Il verso contrario della prova qui sopra, nata col ragionamento compresso (13/09 sera): senza testo
   *   il ragionamento non ha riga e non spezza il gruppo; con testo la riga c'è, e il comando che viene
   *   dopo deve stare SOTTO di lei, non risalire nel gruppo di prima.
   */
  await page.goto('/');
  const esito = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.batchAttivo = null;
    session.ultimoBatchChiuso = null;
    session.toolCallNomi.clear();
    session.ragionamentoBubble.clear();
    const generation = session.generation;
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'tool-before-v', toolCallName: 'leggi', _sequenza: 90151 }, generation);
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'reasoning-visible', _sequenza: 90152 }, generation);
    runtime.handleRealEvent({ type: 'ReasoningMessageContent', messageId: 'reasoning-visible', delta: 'Prima guardo il README.', _sequenza: 90153 }, generation);
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'tool-after-v', toolCallName: 'cerca', _sequenza: 90154 }, generation);
    const segmenti = [...document.querySelectorAll('#conversation .talos-activity--segment')];
    const voci = segmenti[0] ? [...segmenti[0].querySelectorAll('.tool-batch-items > [data-c="ActivityBundle"]')] : [];
    const nota = document.querySelector('.real-reasoning-note');
    return {
      segmenti: segmenti.length,
      voci: voci.length,
      reasoningHidden: nota?.hidden ?? true,
      // tool prima, ragionamento in mezzo, tool dopo: l'ordine degli eventi, non un riordino
      ordine: voci.length === 3 && !voci[0].classList.contains('real-reasoning-note')
        && voci[1] === nota && !voci[2].classList.contains('real-reasoning-note'),
    };
  });
  expect(esito).toEqual({ segmenti: 1, voci: 3, reasoningHidden: false, ordine: true });
});

/* ⛔ 03/10/2026: la suite è fissata all'italiano (playwright.config.mjs, `locale`). Queste quattro guardano le frasi INGLESI del
 *   segmento e delle righe (prima arrivavano dal locale en-US di Chromium, per caso): l'inglese si chiede qui, dichiarato. */
test.describe('in inglese', () => { test.use({ locale: 'en-US' });
test('TOOL-LIFECYCLE-SAME-ROW-01 — start, argomenti ed esito aggiornano la stessa riga', async ({ page }) => {
  await apriChat(page);
  const result = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.batchAttivo = null;
    session.ultimoBatchChiuso = null;
    session.toolCallNomi.clear();
    const generation = session.generation;
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'read-one', toolCallName: 'leggi', _sequenza: 90201 }, generation);
    const before = document.querySelector('#conversation .talos-tool-row[data-c="ToolRow"]');
    const start = {
      state: before?.dataset.toolState ?? null,
      busy: before?.getAttribute('aria-busy'),
      text: before?.querySelector('.tool-note-summary-text')?.textContent ?? '',
    };
    runtime.handleRealEvent({ type: 'ToolCallArgs', toolCallId: 'read-one', delta: '{"percorso":"src/app.js"}', _sequenza: 90202 }, generation);
    const during = before?.querySelector('.tool-note-summary-text')?.textContent ?? '';
    runtime.handleRealEvent({ type: 'ToolCallResult', toolCallId: 'read-one', content: 'contenuto letto', _sequenza: 90203 }, generation);
    const after = document.querySelector('#conversation .talos-tool-row[data-c="ToolRow"]');
    return {
      sameNode: before === after,
      start,
      during,
      end: {
        state: after?.dataset.toolState ?? null,
        busy: after?.getAttribute('aria-busy'),
        text: after?.querySelector('.tool-note-summary-text')?.textContent ?? '',
      },
    };
  });
  expect(result).toEqual({
    sameNode: true,
    /* ⛔ 08/10/2026 (bugfixer): la prova gira in inglese (describe «in inglese», en-US) e la fase della lingua ha portato anche
       queste due frasi nel dizionario (`toolLine.readingFile`, app.js:2253): l'atteso italiano era rimasto a metà della migrazione. */
    start: { state: 'running', busy: 'true', text: 'Reading file…' },
    during: 'Reading src/app.js…',
    end: { state: 'complete', busy: 'false', text: '1 file read' /* 26/09: parole delle specie, tradotte (la prova gira in inglese) */ },
  });
});

test('TOOL-DESCRIPTION-LIFECYCLE-04 — la descrizione del modello resta nella stessa riga dopo la conclusione', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apriChat(page);
  const result = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.batchAttivo = null;
    session.ultimoBatchChiuso = null;
    session.toolCallNomi.clear();
    const generation = session.generation;
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'described-shell', toolCallName: 'shell', _sequenza: 90211 }, generation);
    const row = document.querySelector('#conversation .talos-tool-row[data-c="ToolRow"]');
    runtime.handleRealEvent({
      type: 'ToolCallArgs',
      toolCallId: 'described-shell',
      delta: JSON.stringify({ comando: 'node --test tests/config.test.mjs', descrizione: 'Verifica la configurazione del server' }),
      _sequenza: 90212,
    }, generation);
    const during = row?.querySelector('.tool-note-summary-text')?.textContent ?? '';
    runtime.handleRealEvent({ type: 'ToolCallResult', toolCallId: 'described-shell', content: 'exit 0\npass 7\nfail 0', _sequenza: 90213 }, generation);
    const after = document.querySelector('#conversation .talos-tool-row[data-c="ToolRow"]');
    document.querySelector('#conversation .talos-activity__head')?.click();
    after?.click();
    return {
      sameNode: row === after,
      during,
      final: after?.querySelector('.tool-note-summary-text')?.textContent ?? '',
      detail: after?.nextElementSibling?.matches('.tool-note-detail')
        ? after.nextElementSibling.textContent : '',
      batch: document.querySelector('#conversation .talos-activity__head .tool-note-summary-text')?.textContent ?? '',
    };
  });
  expect(result.sameNode).toBe(true);
  expect(result.during).toBe('Verifica la configurazione del server…');
  expect(result.final).toBe('Verifica la configurazione del server');
  expect(result.detail).toContain('command: node --test tests/config.test.mjs'); // 27/10 (7ff037772, parità Mobile T8): i nomi degli argomenti parlano la lingua dell'interfaccia, e questa prova gira in inglese
  expect(result.detail).not.toContain('descrizione:');
  expect(result.batch).toBe('1 command'); // 26/09: le parole del segmento (D1), tradotte come il segmento (questa prova gira in inglese)
  await page.screenshot({ path: 'artifacts/tool-description-1440x900.png', fullPage: true });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.screenshot({ path: 'artifacts/tool-description-1024x800.png', fullPage: true });
});

test('TOOL-BATCH-AGGREGATION-01 — cinque letture diventano un solo totale grammaticalmente corretto', async ({ page }) => {
  await apriChat(page);
  const summaries = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    const reset = () => {
      document.querySelector('#conversation')?.replaceChildren();
      session.sequenzeViste.clear();
      session.batchAttivo = null;
      session.ultimoBatchChiuso = null;
      session.toolCallNomi.clear();
    };
    const runReads = (count, sequenceBase) => {
      for (let index = 0; index < count; index += 1) {
        const id = `read-${sequenceBase}-${index}`;
        runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: id, toolCallName: 'leggi', _sequenza: sequenceBase + index * 3 }, session.generation);
        runtime.handleRealEvent({ type: 'ToolCallArgs', toolCallId: id, delta: JSON.stringify({ percorso: `src/${index}.js` }), _sequenza: sequenceBase + index * 3 + 1 }, session.generation);
        runtime.handleRealEvent({ type: 'ToolCallResult', toolCallId: id, content: 'ok', _sequenza: sequenceBase + index * 3 + 2 }, session.generation);
      }
      return {
        batches: document.querySelectorAll('#conversation .talos-activity[data-c="ActivityBundle"]').length,
        rows: document.querySelectorAll('#conversation .talos-activity[data-c="ActivityBundle"] .talos-tool-row[data-c="ToolRow"]').length,
        summary: document.querySelector('#conversation .talos-activity__head .tool-note-summary-text')?.textContent ?? '',
      };
    };
    reset();
    const singular = runReads(1, 90300);
    reset();
    const plural = runReads(5, 90400);
    return { singular, plural };
  });
  expect(summaries.singular).toEqual({ batches: 1, rows: 1, summary: '1 file read' }); // 26/09: la testa passa da t(), come il segmento
  expect(summaries.plural).toEqual({ batches: 1, rows: 5, summary: '5 files read' });
});

test('TOOL-LIFECYCLE-ERROR-01 — l’errore conclude la riga e aggiorna il batch correlato', async ({ page }) => {
  await apriChat(page);
  const result = await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    document.querySelector('#conversation')?.replaceChildren();
    session.sequenzeViste.clear();
    session.batchAttivo = null;
    session.ultimoBatchChiuso = null;
    session.toolCallNomi.clear();
    const generation = session.generation;
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'old-shell', toolCallName: 'shell', _sequenza: 90501 }, generation);
    runtime.handleRealEvent({ type: 'ToolCallArgs', toolCallId: 'old-shell', delta: '{"comando":"exit 1"}', _sequenza: 90502 }, generation);
    const oldRow = document.querySelector('#conversation .talos-tool-row[data-c="ToolRow"]');
    runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'visible-boundary', delta: 'Continuo.', _sequenza: 90503 }, generation);
    runtime.handleRealEvent({ type: 'ToolCallStart', toolCallId: 'new-read', toolCallName: 'leggi', _sequenza: 90504 }, generation);
    runtime.handleRealEvent({ type: 'ToolCallResult', toolCallId: 'old-shell', content: 'exit 1\nfailed', _sequenza: 90505 }, generation);
    const batches = [...document.querySelectorAll('#conversation .talos-activity__head .tool-note-summary-text')].map((node) => node.textContent);
    return {
      rowState: oldRow?.dataset.toolState ?? null,
      rowBusy: oldRow?.getAttribute('aria-busy'),
      rowText: oldRow?.querySelector('.tool-note-summary-text')?.textContent ?? '',
      batches,
    };
  });
  expect(result).toEqual({
    rowState: 'error',
    rowBusy: 'false',
    rowText: '1 command failed', // 26/09: le parole delle specie (D1), tradotte — questa prova gira in inglese
    batches: ['1 command (1 error)', 'Reading 1 file…'], // 26/09: le parole del segmento (D1), tutte tradotte (prima la testa restava italiana)
  });
});
});

/*
 * ⛔ 24/09/2026 notte — RISCRITTE SUL CONTRATTO DI OGGI. Le due prove qui sotto cercavano il segnavia a linea e tre nodi
 *   (`.real-waiting-note .talos-line-loader`, porta di `TalosLineLoader.vue`, owner 02/09) dentro la bolla d'attesa. Ma:
 *   · 12/09, owner: «mettilo al posto del segnavia con i pallini e la linea» — la bolla monta l'ORB, non più il segnavia
 *     (`creaAttesa`, `conversazione.js:1233-1241`), e `.real-waiting-note` non esiste più;
 *   · 24/09, owner: l'orb vive in UN posto solo, la testata del messaggio TALOS (`conversazione.js:1242-1245`).
 *   Erano rosse dal 12/09 («3 debiti noti» della suite browser). Resta vero lo SCOPO, ed è quello che provano ancora:
 *   mentre si aspetta, l'indicatore si vede MUOVERE fra due fotogrammi (pixel, non solo `getAnimations`) — col movimento
 *   normale e col movimento ridotto (owner 02/09 «si CALMA, non si congela»). `REDUCED-MOTION-02` prova la durata
 *   dell'anello e `ORB-TESTATA-03` il suo ciclo di vita: qui si guardano i pixel, e che l'orb sia UNO.
 */
async function orbInAttesa(page) {
  await apriChat(page); // ⛔ 18/09/2026 — l'attesa vive NELLA chat: senza il gesto d'ingresso resta nascosta (vedi apriChat)
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.handleRealEvent({ type: 'ReasoningMessageStart', messageId: 'attesa-orb', _sequenza: 90031 }, runtime.realSessionState.generation);
  });
  await expect(page.locator('.talos-waiting')).toContainText('Sta ragionando');
  const orb = page.locator('#conversation .talos-orb.working');
  await expect(orb, 'un solo orb che lavora: quello della testata (24/09, due orb = doppione)').toHaveCount(1);
  await expect(page.locator('#conversation .talos-message__head .talos-orb.working')).toHaveCount(1);
  await expect(page.locator('.talos-waiting .talos-orb, .talos-waiting .talos-line-loader'), 'la bolla d’attesa non porta un secondo indicatore').toHaveCount(0);
  return orb;
}
async function pixelCambiati(locator, attesaMs = 480) {
  const primo = PNG.sync.read(await locator.screenshot({ animations: 'allow' }));
  await locator.page().waitForTimeout(attesaMs);
  const secondo = PNG.sync.read(await locator.screenshot({ animations: 'allow' }));
  expect(secondo.width).toBe(primo.width);
  expect(secondo.height).toBe(primo.height);
  return pixelmatch(primo.data, secondo.data, null, primo.width, primo.height, { threshold: 0.05 });
}

test('WAITING-LOADER-MOTION-01 — mentre si aspetta, l’orb della testata si vede muovere fra due fotogrammi', async ({ page }) => {
  const orb = await orbInAttesa(page);
  const cambiati = await pixelCambiati(orb);
  expect(cambiati, 'l’anello gira: fra due fotogrammi a 480 ms i pixel cambiano').toBeGreaterThan(0);
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  await page.screenshot({ path: resolve(visualDir, 'response-activity-dots-1440x900.png'), fullPage: true });
});

test('WAITING-LOADER-REDUCED-MOTION-01 — ridurre il movimento CALMA l’orb, non lo congela', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const orb = await orbInAttesa(page);
  const cambiati = await pixelCambiati(orb);
  expect(cambiati, 'col movimento ridotto l’anello gira più lento, ma a schermo si muove ancora').toBeGreaterThan(0);
  const visualDir = resolve(process.cwd(), 'artifacts', 'visual-audit-2026-09-01');
  await mkdir(visualDir, { recursive: true });
  await page.screenshot({ path: resolve(visualDir, 'response-activity-reduced-1440x900.png'), fullPage: true });
});

test('lo streaming porta l’ultimo output verso il centro della conversazione', async ({ page }) => {
  await apriChat(page);
  const metrics = await page.evaluate(async () => {
    const conversation = document.querySelector('#conversation');
    const scroller = conversation.closest('.talos-conversation');
    conversation.replaceChildren();
    for (let i = 0; i < 18; i += 1) {
      const turn = document.createElement('article');
      turn.className = 'talos-turn';
      turn.dataset.turno = 'talos';
      turn.style.minHeight = '90px';
      const previous = document.createElement('div');
      previous.className = 'talos-message';
      previous.dataset.c = 'Message';
      previous.textContent = `Output precedente ${i}`;
      turn.appendChild(previous);
      conversation.appendChild(turn);
    }
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const runtime = window.__talosHarnessUiRuntime;
    const session = runtime.realSessionState;
    session.sequenzeViste.clear();
    session.testoGrezzoMessaggi.clear();
    runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'stream-center', delta: 'Ultimo output in streaming', _sequenza: 90201 }, session.generation);
    await new Promise((resolve) => setTimeout(resolve, 100));
    /* 22/10/2026 (streaming fluido): il pacchetto esce col ritmo, al più 260 ms dopo l'arrivo — si aspetta che sia tutto a
       schermo (e un fotogramma per lo scorrimento che lo segue) prima di misurare DOVE sta */
    const limite = performance.now() + 600;
    while (!(session.messageElements.get('stream-center')?.textContent || '').includes('Ultimo output in streaming') && performance.now() < limite) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const output = session.messageElements.get('stream-center');
    if (!output) throw new Error('Messaggio streaming non montato per messageId');
    const containerRect = scroller.getBoundingClientRect();
    const outputRect = output.getBoundingClientRect();
    return {
      targetCenter: outputRect.bottom - containerRect.top,
      viewport: scroller.clientHeight,
      scrollTop: scroller.scrollTop,
      text: output.textContent,
    };
  });
  expect(metrics.text).toContain('Ultimo output in streaming');
  expect(metrics.scrollTop).toBeGreaterThan(0);
  expect(metrics.targetCenter).toBeGreaterThan(metrics.viewport * 0.4);
  expect(metrics.targetCenter).toBeLessThan(metrics.viewport * 0.6);
});

test('SESSION-SETTINGS-RELOAD-01 — permessi e override della sessione restano veri dopo il reload', async ({ page }) => {
  const sessione = {
    sessionId: 'session-settings-reload', taskId: 'libero:default', nome: 'Sessione persistente',
    avviataAlle: '2026-09-01T09:00:00.000Z', conclusa: true,
    modello: 'google/gemini-3.7-flash', reasoning: { effort: 'high' },
    permessi: 'Read only', permessiPerAttrezzo: { shell: 'nega' }, provider: 'cloud',
  };
  const aggiornamenti = [];
  await page.route('**/api/v1/sessions', async (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, data: { items: [sessione] }, meta: { schema: 'talos.harness-ui.api.v1' } }),
  }));
  await page.route('**/api/v1/sessions/session-settings-reload/events*', async (route) => route.fulfill({
    status: 200, contentType: 'text/event-stream', body: '',
  }));
  await page.route('**/api/v1/sessions/session-settings-reload/settings', async (route) => {
    const patch = route.request().postDataJSON();
    aggiornamenti.push(patch);
    Object.assign(sessione, patch);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: { updated: true } }) });
  });
  await apriChat(page);
  await page.locator('[data-real-session-id="session-settings-reload"]').click();
  await expect(page.locator('[data-open-sheet="model"] .talos-chip__label')).toHaveText('Gemini 3.7 Flash'); // 68ebab480 (revisione d'uso 04/11, reperto 11)
  await page.locator('[data-open-sheet="permissions"]').first().click();
  /*
   * ⛔ 18/09/2026 — il foglio dei permessi del mockup NON usa la classe `active` del prototipo
   * (`src/legacy/app.js:7968` costruiva `sheet-option active`): le scelte sono `button.talos-choice`
   * (`index.template.html:1383-1386`), e lo stato attivo lo scrive il prodotto in due posti —
   * `is-attiva` e `aria-checked` — da `src/legacy/app.js:8520-8523` (D-10F, 11/09: «la scelta attiva
   * si vede»). Misurato con `sonda-permessi.mjs` (18/09, porta 4197) sul velo aperto, sessione con
   * `permessi: 'Read only'`: `[data-permission-choice]` = **4 nodi, uno per valore**,
   * `Read only` → classe `«talos-choice is-attiva»` e `aria-checked="true"`, gli altri tre
   * `«talos-choice»` e `aria-checked="false"`; `role="radio"` = 4.
   */
  await expect(page.locator('[data-permission-choice="Read only"]')).toHaveClass(/is-attiva/);
  await expect(page.locator('[data-permission-choice="Read only"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-tool-permission-select="shell"]')).toHaveValue('nega');
  await page.locator('[data-permission-choice="On request"]').click();
  await expect.poll(() => aggiornamenti.some((patch) => patch.permessi === 'On request')).toBe(true);
  await page.reload();
  await page.locator('[data-real-session-id="session-settings-reload"]').click();
  await page.locator('[data-open-sheet="permissions"]').first().click();
  await expect(page.locator('[data-permission-choice="On request"]')).toHaveClass(/is-attiva/);
  await expect(page.locator('[data-permission-choice="On request"]')).toHaveAttribute('aria-checked', 'true');
  /* Il verso opposto: chi era attivo PRIMA non lo è più — altrimenti la prova passerebbe anche
     con un `is-attiva` appiccicato a tutte e quattro. */
  await expect(page.locator('[data-permission-choice="Read only"]')).not.toHaveClass(/is-attiva/);
  await expect(page.locator('[data-tool-permission-select="shell"]')).toHaveValue('nega');
});

test('VIEW-TRANSITION-RACE-01 — una navigazione rapida non lascia la colonna centrale vuota', async ({ page }) => {
  await apriChat(page);

  for (let tentativo = 0; tentativo < 2; tentativo += 1) {
    await page.locator('[data-vaia="impostazioni"]').dispatchEvent('click');
    await page.locator('#schermoChat .mode-tab[data-vaia="chat"]').dispatchEvent('click');
    await page.waitForTimeout(400);

    const activeViews = page.locator('.view-pane.active');
    await expect(activeViews).toHaveCount(1);
    await expect(activeViews).toHaveAttribute('data-view', 'chat');
    /*
     * ⛔ 18/09/2026 — qui c'era `#conversation`, e il rosso era vero ma non un difetto di prodotto:
     * `#conversation` è la LISTA dei messaggi, e con la conversazione vuota misura **709×0** —
     * Playwright considera «hidden» un elemento con riquadro vuoto, quindi l'asserzione chiedeva
     * «c'è almeno un messaggio» mentre il test intende «la colonna centrale non è rimasta vuota».
     * Misurato con `sonda-baseline6.mjs` (18/09, porta 4197): la colonna `.talos-conversation` è
     * 824×700 e dentro c'è `#invitoPrimoAvvio` 736×324 («Da dove cominciamo?»).
     * ⇒ La colonna è la misura giusta per questo intento; la lista dei messaggi no.
     */
    await expect(page.locator('#schermoChat .talos-conversation')).toBeVisible();
    await expect(page.locator('#composerForm')).toBeVisible();
  }
});

test('SETTINGS-VIEW-ISOLATION-01 — impostazioni non lasciano trasparire chat e composer', async ({ page }) => {
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').dispatchEvent('click');
  await page.waitForTimeout(400);

  const activeViews = page.locator('.view-pane.active');
  await expect(activeViews).toHaveCount(1);
  await expect(activeViews).toHaveAttribute('data-view', 'settings');
  /*
   * ⛔ 18/09/2026 — `.settings-layout` esiste ancora ma vive DENTRO `#talos-legacy`, la scocca del
   * prototipo spenta: misura **0×0** anche a 1,5 s dall'apertura, e il selettore composto
   * `.view-pane[data-view="settings"] .settings-layout` non trova niente (la catena di quel nodo è
   * `#talos-legacy`, non una `.view-pane`). Misurato con `sonda-baseline4.mjs` (18/09, porta 4197):
   * la superficie canonica è `#schermoImpostazioni .talos-settings` (l'ha portata il cutover del
   * guscio) alta 1701 px, con le schede `#setting-tab-*`.
   */
  await expect(page.locator('#schermoImpostazioni .talos-settings')).toBeVisible();
  await expect(page.locator('#conversation')).not.toBeVisible();
  await expect(page.locator('#composerForm')).not.toBeVisible();
});

test('CHAT-FULL-WIDTH-01 — allarga solo messaggi e bolle, mai il composer', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await bolleStrette(page);
  await apriChat(page);

  const preparaMessaggi = async () => {
    await page.locator('#conversation').evaluate((conversation) => {
      conversation.replaceChildren();
      const user = document.createElement('div');
      user.className = 'talos-turn';
      user.dataset.c = 'Turn';
      user.innerHTML = '<div class="talos-turn-spine"></div><div class="talos-message talos-message--user" data-c="Message"><div class="talos-message__body message-bubble"><p>Analizza l’intero workspace, confronta ogni dipendenza, verifica i contratti pubblici e prepara una risposta completa. Includi i rischi di regressione, le prove sintetiche, le verifiche reali e le fonti primarie consultate. Concludi con una consegna esplicita che renda misurabile la larghezza massima della bolla utente senza cambiare il composer.</p></div></div>';
      const assistant = document.createElement('div');
      assistant.className = 'talos-turn';
      assistant.dataset.c = 'Turn';
      assistant.innerHTML = '<div class="talos-turn-spine"></div><div class="talos-message" data-c="Message"><div class="talos-message__copy"><div class="assistant-copy"><p>Ho analizzato il workspace e raccolto evidenze sufficienti per misurare la risposta su tutta la larghezza disponibile della conversazione, senza modificare il composer.</p></div></div></div>';
      conversation.append(user, assistant);
    });
  };
  const misura = () => page.evaluate(() => {
    const conversation = document.querySelector('#conversation');
    const turn = conversation.querySelector('.talos-turn');
    const coda = Number.parseFloat(getComputedStyle(turn).getPropertyValue('--talos-turno-coda'));
    const composer = document.querySelector('#composerForm');
    const composerStyle = getComputedStyle(composer);
    return {
      composer: composer.getBoundingClientRect().width,
      composerGeometry: {
        /* ⛔ 26/09/2026: al mezzo pixel. Letto esatto, dopo una ricarica diceva 119,99994 contro 120 — l'arrotondamento del
           layout, non una forma diversa (A/B del 26/09: rossa anche sul frontend di prima, valori diversi a ogni giro).
           È un numero letto oltre la sua risoluzione (lezione del 13/09); un cambio vero, da mezzo pixel in su, resta rosso. */
        height: Math.round(composer.getBoundingClientRect().height * 2) / 2,
        minHeight: composerStyle.minHeight,
        borderRadius: composerStyle.borderRadius,
        padding: composerStyle.padding,
      },
      disponibile: turn.getBoundingClientRect().width - coda,
      utente: document.querySelector('.talos-message--user .talos-message__body').getBoundingClientRect().width,
      assistente: document.querySelector('.talos-turn:last-child .talos-message').getBoundingClientRect().width,
    };
  });

  await preparaMessaggi();
  const prima = await misura();
  expect(prima.utente).toBeLessThanOrEqual(prima.assistente * 0.72 + 1);
  expect(prima.assistente).toBeLessThanOrEqual(768);
  await testInfo.attach('full-width-before-1920x1080.png', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  const toggle = toggleFullWidth(page);
  await expect(toggle).not.toBeChecked();
  await accendiFullWidth(page);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  const estesa = await misura();
  expect.soft(Math.abs(estesa.composer - prima.composer), 'il composer non deve cambiare larghezza').toBeLessThanOrEqual(1);
  expect.soft(estesa.composerGeometry, 'il composer non deve cambiare forma').toEqual(prima.composerGeometry);
  expect.soft(estesa.utente, 'la bolla utente deve occupare la larghezza disponibile').toBeGreaterThan(prima.utente + 200);
  expect.soft(estesa.assistente, 'la risposta deve occupare la larghezza disponibile').toBeGreaterThan(prima.assistente + 200);
  expect.soft(Math.abs(estesa.utente - estesa.disponibile)).toBeLessThanOrEqual(1);
  expect.soft(Math.abs(estesa.assistente - estesa.disponibile)).toBeLessThanOrEqual(1);
  await testInfo.attach('full-width-after-1920x1080.png', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/chat-full-width/);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await preparaMessaggi();
  const ricaricata = await misura();
  expect(Math.abs(ricaricata.composer - prima.composer)).toBeLessThanOrEqual(1);
  expect(ricaricata.composerGeometry).toEqual(prima.composerGeometry);
  expect(Math.abs(ricaricata.utente - ricaricata.disponibile)).toBeLessThanOrEqual(1);
  expect(Math.abs(ricaricata.assistente - ricaricata.disponibile)).toBeLessThanOrEqual(1);

  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  await spegniFullWidth(page);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  const ripristinata = await misura();
  expect(Math.abs(ripristinata.composer - prima.composer)).toBeLessThanOrEqual(1);
  expect(ripristinata.composerGeometry).toEqual(prima.composerGeometry);
  expect(ripristinata.utente).toBeLessThanOrEqual(ripristinata.assistente * 0.72 + 1);
  expect(ripristinata.assistente).toBeLessThanOrEqual(768);
});

test('DESK-COMPOSER-STANDARD-01 — il Desktop non offre più Forma del composer', async ({ page }) => {
  await page.goto('/');
  await page.locator('.talos-sidebar [data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  await expect(page.locator('#schermoImpostazioni [data-setting-row="composerShapeSelect"]')).toHaveCount(0);
  await expect(page.locator('#composerShapeSelect, #setting-composerShapeSelect')).toHaveCount(0);
  await expect(page.locator('#settingsChatFacts')).not.toContainText('Forma del composer');
});

test('DESK-COMPOSER-STANDARD-02 — classic e compact storici migrano a Standard dopo reload', async ({ page }) => {
  await page.goto('/');
  for (const storico of ['classic', 'compact']) {
    await page.evaluate((value) => localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
      version: 1, appearance: { composerShape: value, messageStyle: 'bubbles', chatFontScale: 'expanded' }, chat: {}, workspaces: {},
    })), storico);
    await page.reload();
    await page.locator('.talos-nav-item[data-vaia="chat"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-talos-composer-shape', 'standard');
    await expect(page.locator('html')).toHaveAttribute('data-talos-message-style', 'bubbles');
    await expect(page.locator('#composerForm')).toHaveCSS('min-height', '120px');
    await expect(page.locator('#composerForm')).toHaveCSS('border-radius', '18px');
    const salvato = await page.evaluate(() => JSON.parse(localStorage.getItem('talos.harness.desktop.settings.v1') || '{}'));
    expect(salvato.appearance?.composerShape).toBeUndefined();
    expect(salvato.appearance?.messageStyle).toBe('bubbles');
    expect(salvato.appearance?.chatFontScale).toBe('expanded');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-talos-composer-shape', 'standard');
    await expect(page.locator('html')).toHaveAttribute('data-talos-message-style', 'bubbles');
  }
});

test('COMPOSER-SHAPE-FULL-WIDTH-01 — il toggle full width preserva il composer Standard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await apriChat(page);
  const misuraComposer = () => page.locator('#composerForm').evaluate((composer) => {
    const style = getComputedStyle(composer);
    const rect = composer.getBoundingClientRect();
    return { width: rect.width, height: rect.height, minHeight: style.minHeight, borderRadius: style.borderRadius, padding: style.padding };
  });
  const prima = await misuraComposer();
  expect(prima.height).toBe(120);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  const fullWidth = toggleFullWidth(page);
  if (await fullWidth.isChecked()) await spegniFullWidth(page);
  await accendiFullWidth(page);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  expect(await misuraComposer(), 'forma Standard dopo full width').toEqual(prima);
  await page.reload();
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  expect(await misuraComposer(), 'forma Standard dopo reload').toEqual(prima);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  await spegniFullWidth(page);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  expect(await misuraComposer(), 'forma Standard dopo spegnimento').toEqual(prima);
});

test('COMPOSER-LAYOUT-01 — Standard leggibile, multilinea e altezza stabile al reload', async ({ page }) => {

  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 800 }]) {
    await page.setViewportSize(viewport);
    await apriChat(page);
    {
      const misura = await page.locator('#composerForm').evaluate((composer) => {
        const input = composer.querySelector('textarea');
        const toolbar = composer.querySelector('.talos-composer__bar');
        const rect = composer.getBoundingClientRect();
        return {
          height: rect.height,
          inputBottom: input.getBoundingClientRect().bottom,
          toolbarTop: toolbar.getBoundingClientRect().top,
        };
      });
      expect(misura.height).toBe(120);
      const altezzaIniziale = misura.height;
      expect(misura.inputBottom, `${viewport.width}px · Standard · input`).toBeLessThanOrEqual(misura.toolbarTop + 1);

      await page.locator('#composerInput').fill('Prima riga\nSeconda riga');
      const multilinea = await page.locator('#composerForm').evaluate((composer) => ({
        height: composer.getBoundingClientRect().height,
        inputBottom: composer.querySelector('textarea').getBoundingClientRect().bottom,
        toolbarTop: composer.querySelector('.talos-composer__bar').getBoundingClientRect().top,
      }));
      expect(multilinea.height).toBeGreaterThanOrEqual(altezzaIniziale);
      expect(multilinea.inputBottom).toBeLessThanOrEqual(multilinea.toolbarTop + 1);

      await page.reload();
      await page.locator('.talos-nav-item[data-vaia="chat"]').click();
      const dopoReload = await page.locator('#composerForm').evaluate((composer) => composer.getBoundingClientRect().height);
      expect(Math.abs(dopoReload - altezzaIniziale), `${viewport.width}px · Standard · reload`).toBeLessThanOrEqual(1);
    }
  }
});

test('CHAT-FULL-WIDTH-SHORT-BUBBLE-01 — una domanda breve non viene stirata', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await bolleStrette(page);
  await apriChat(page);

  const preparaDomandaBreve = async () => {
    await page.locator('#conversation').evaluate((conversation) => {
      conversation.replaceChildren();
      const turn = document.createElement('div');
      turn.className = 'talos-turn';
      turn.dataset.c = 'Turn';
      turn.innerHTML = '<div class="talos-turn-spine"></div><div class="talos-message talos-message--user" data-c="Message"><div class="talos-message__body message-bubble"><p>Ci sei?</p></div></div>';
      conversation.append(turn);
    });
  };
  const misura = () => page.evaluate(() => ({
    composer: document.querySelector('#composerForm').getBoundingClientRect().width,
    bolla: document.querySelector('.talos-message--user .talos-message__body').getBoundingClientRect().width,
  }));

  await preparaDomandaBreve();
  const prima = await misura();
  expect(prima.bolla).toBeLessThan(180);

  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  await accendiFullWidth(page);
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  const estesa = await misura();
  expect(Math.abs(estesa.composer - prima.composer)).toBeLessThanOrEqual(1);
  expect(Math.abs(estesa.bolla - prima.bolla)).toBeLessThanOrEqual(1);
  expect(estesa.bolla).toBeLessThan(180);
  await testInfo.attach('full-width-short-1920x1080.png', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.reload();
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await preparaDomandaBreve();
  const ricaricata = await misura();
  expect(Math.abs(ricaricata.composer - prima.composer)).toBeLessThanOrEqual(1);
  expect(Math.abs(ricaricata.bolla - prima.bolla)).toBeLessThanOrEqual(1);
});

test('CHAT-FULL-WIDTH-COPY-01 — le impostazioni descrivono il perimetro reale', async ({ page }) => {
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  const panel = page.locator('#settingsChatPanel');
  await expect(panel).toContainText('Risposte e domande lunghe');
  await expect(panel).toContainText('Le domande brevi, il composer e le sidebar non cambiano');
  await expect(panel).not.toContainText('conversazione e del composer');
});

test('INSPECTOR-WIDTH-01 — il pannello destro cresce senza schiacciare la chat e si adatta al viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await apriChat(page);
  /*
   * ⛔ 18/09/2026 — `#inspectorResizeHandle` non esiste in nessun punto del prodotto: il
   * selettore era un puntatore morto e `boundingBox()` tornava `null` alla prima riga.
   * La maniglia viva è `button.talos-resizer.talos-resizer--inspector` con
   * `data-ridimensiona="inspector"` (`public/index.html:1195`), e il pannello che muove è
   * `#inspectorPanel`, battezzato A RUNTIME da `battezza(inspector, { id: 'inspectorPanel' })`
   * (`public/app.js:42838`) ⇒ si aspetta che sia visibile prima di trascinare, altrimenti il
   * trascinamento parte su un nodo che non c'è e il test misura il nulla.
   * Il verso non cambia: la maniglia sta sul bordo SINISTRO dell'inspector e il prodotto calcola
   * `delta = startX - clientX` (`public/app.js:41363-41400`) ⇒ trascinare a sinistra ALLARGA, e
   * le due attese del test (620-720, poi ≤420 a 1200 px) sono il `clamp` del prodotto
   * (`PANEL_RESIZE_LIMITS.inspector = [280, 720]`, `public/app.js:41323`).
   */
  const handle = page.locator('.talos-resizer[data-ridimensiona="inspector"]');
  await handle.waitFor({ state: 'visible' });
  await page.locator('#inspectorPanel').waitFor({ state: 'visible' });
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box.x + 2, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x - 360, box.y + 120, { steps: 12 });
  await page.mouse.up();
  const larga = await page.locator('#inspectorPanel').evaluate((element) => element.getBoundingClientRect().width);
  expect(larga).toBeGreaterThanOrEqual(620);
  expect(larga).toBeLessThanOrEqual(720);
  await page.reload();
  /* ⛔ 18/09/2026 — dopo il ricaricamento la app atterra sulla HOME: `#inspectorPanel` non è
   * disegnato, e la seconda attesa che seguiva passava PER COSTRUZIONE (larghezza 0 ≤ 420: una
   * misura vuota, non una prova). Si rientra in chat dalla porta vera e poi si asserisce il vero.
   * MISURATO il 18/09/2026 (`%TEMP%\corsia5\sonda-6-inspector.mjs`, porta 4199): subito dopo il
   * reload vista `home`, `#schermoChat` visibile **false**, pannello **0**, maniglia nascosta;
   * dopo il rientro dalla voce di navigazione vista `chat`, pannello **702** (≥620 SOPRAVVIVE al
   * reload) — ed è il motivo per cui questa riga si può pretendere. */
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await expect(page.locator('#inspectorPanel')).toBeVisible();
  await expect.poll(() => page.locator('#inspectorPanel').evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(620);
  await page.setViewportSize({ width: 1200, height: 900 });
  /* sotto il punto di rottura il prodotto dichiara il pannello FLOTTANTE e non lo disegna:
   * misurato 1200 → bandierina "1", pannello **0**, maniglia nascosta, overflow **false**. */
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--talos-inspector-flottante').trim())).toBe('1');
  const ridotta = await page.locator('#inspectorPanel').evaluate((element) => element.getBoundingClientRect().width);
  expect(ridotta).toBe(0);
  await expect(page.locator('.talos-resizer[data-ridimensiona="inspector"]')).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflow).toBe(false);
  /* e risalendo sopra il punto di rottura il pannello torna: misurato a 1440 → bandierina "0",
   * pannello **644** (≥620). Il `poll` è l'asserzione che morde se il pannello non risale. */
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--talos-inspector-flottante').trim())).toBe('0');
  await expect.poll(() => page.locator('#inspectorPanel').evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(620);
});

test('DESKTOP-SETTINGS-PERSISTENCE-01 — i controlli di aspetto producono stato reale e persistono', async ({ page }) => {
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  /*
   * ⛔ 18/09/2026 — sette `selectOption`/`check()` su nodi che il prodotto NASCONDE. Misurato
   * sulla 4199 (`%TEMP%\corsia5\z6.log`, Z17): i sei `select` hanno `data-calm-source`,
   * `aria-hidden="true"`, `display:none` e 0×0, e la loro faccia viva è `#<id>--calm`; la
   * casella `#immersiveHeaderToggle` è un `input` nascosto con la faccia
   * `#immersiveHeaderToggle--calm` a 42×25. Il giro giusto è quello del pattern ARIA
   * «combobox select-only» — faccia, listbox visibile, opzione per nome — ed è quello che fa
   * `scegliCalm` (vedi l'helper in cima al file).
   *
   * ⛔ E I CONTROLLI VIVONO NELLE LORO SCHEDE: `messageStyle` e
   * `streamingAnimation` stanno in «chat», mentre `windowPresentation`,
   * `motionEasing` e `immersiveHeader` in «appearance». Prima si passava
   * solo per «appearance» e si pretendeva di scrivere
   * controlli della scheda «chat»: un altro pezzo dello stesso difetto.
   *
   * ⛔ `#motionQualitySelect` NON si guida più da qui, e non è una resa: quella preferenza è
   * stata MIGRATA nel Theme Studio — `theme-studio.js:203` (`CONTROLLI_MIGRATI`) e
   * `:1013` (`migraRigheImpostazioni`, righe marcate `data-td-migrata="si"`) — quindi in
   * Impostazioni non c'è più un controllo vivo da cliccare, e la sua asserzione
   * (`data-talos-motion-quality`) è stata tolta con essa. Resta un DEBITO DICHIARATO: la ricerca
   * dentro Impostazioni conta ancora quelle righe. Segnalato, non nascosto.
   */
  await page.locator('#setting-tab-chat').click();
  await expect(page.locator('[data-setting-row="composerShapeSelect"]')).toHaveCount(0);
  for (const [id, valore] of [['messageStyleSelect', 'bubbles'], ['streamingAnimationSelect', 'fade']]) {
    expect(await scegliCalm(page, id, valore), `${id} · ${valore}`).toBe(1);
  }
  await page.locator('#setting-tab-appearance').click();
  expect(await scegliCalm(page, 'windowPresentationSelect', 'fullscreen')).toBe(1);
  /* la curva sta dentro i dettagli chiusi: si apre la maniglia PRIMA di cercarla */
  const dettagliCurva = page.locator('#setting-panel-appearance details.settings-advanced').filter({ has: page.locator('#motionEasingSelect') });
  if (!(await dettagliCurva.evaluate((elemento) => elemento.open))) await dettagliCurva.locator('summary').first().click();
  expect(await scegliCalm(page, 'motionEasingSelect', 'soft')).toBe(1);
  await page.locator('#immersiveHeaderToggle--calm').click();
  await expect(page.locator('#immersiveHeaderToggle--calm')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-talos-composer-shape', 'standard');
  await expect(page.locator('html')).toHaveAttribute('data-talos-message-style', 'bubbles');
  /*
   * ⛔ L'animazione della risposta vale QUI e non dopo un ricaricamento: la scelta scrive
   * `fade` sulla radice, ma all'avvio `frontend/src/main.js:37-39` forza
   * `data-talosStreamingAnimation = 'none'` quando la pagina NON è ospitata
   * (`window.__talosHarnessHost` assente) — hotfix Desktop standalone del 14/09/2026, scritta
   * nel commento sopra quella riga: il monolite teneva il testo 300-350 ms e il live stream
   * deve dipingere ogni frame. Quindi qui si asserisce lo stato della PREFERENZA (che è reale,
   * misurata: `#streamingAnimationSelect.value === 'fade'`), non un attributo che il prodotto
   * riscrive di proposito al caricamento.
   */
  await expect(page.locator('html')).toHaveAttribute('data-talos-streaming-animation', 'fade');
  await expect(page.locator('html')).toHaveAttribute('data-talos-window-presentation', 'fullscreen');
  await expect(page.locator('html')).toHaveAttribute('data-talos-motion-easing', 'soft');
  await expect(page.locator('html')).toHaveClass(/immersive-header/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-talos-composer-shape', 'standard');
  await expect(page.locator('html')).toHaveAttribute('data-talos-message-style', 'bubbles');
  await expect(page.locator('html')).toHaveAttribute('data-talos-window-presentation', 'fullscreen');
  await expect(page.locator('html')).toHaveAttribute('data-talos-motion-easing', 'soft');
  await expect(page.locator('html')).toHaveClass(/immersive-header/);
  await expect(page.locator('#streamingAnimationSelect')).toHaveValue('fade');
});

/*
 * ⭐⭐⭐ 02/09 — review complessiva: lo streaming vivo rilavorava TUTTO il
 * markdown a ogni frame (13k caratteri in 162 delta = 1,28 s di main thread).
 * Ora i blocchi chiusi (riga vuota fuori fence) si rendono una volta sola e
 * restano gli STESSI nodi DOM; solo la coda si rifà. Il test prova l'identità
 * dei nodi, non solo il testo: un renderer che ricrea tutto passerebbe un
 * controllo sul solo textContent.
 */
test('LAG-LIVE-INCREMENTAL-40 — i blocchi già chiusi non vengono ricreati a ogni delta, la coda sì e il testo finale è completo', async ({ page }) => {
  // VELO-SPEC (08/10/2026): stream aperto e muto — un corpo che si chiude fa riaprire lo stream, e ogni onopen rimette la chat nella storia
  await page.route('**/api/v1/sessions/lag-live-incremental/events*', () => { /* resta pending */ });
  await apriChat(page);
  const result = await page.evaluate(async () => {
    const runtime = window.__talosHarnessUiRuntime;
    runtime.passaASessione('lag-live-incremental', 'workspace', 'Live', 'qwen/qwen3.8-flash', { conclusa: false, modello: 'qwen/qwen3.8-flash' });
    // VELO-SPEC: da A1-R3 una sessione aperta resta velata fino al confine, che il server manda SEMPRE (anche a storia vuota): gli eventi qui sotto sono dal vivo
    runtime.handleRealEvent({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }, runtime.realSessionState.generation);
    const generation = runtime.realSessionState.generation;
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const mid = 'inc-1';
    /* 22/10/2026 (streaming fluido): col ritmo di serie il testo esce fino a 260 ms dopo l'arrivo. Dove la prova guarda la
       FORMA del DOM a un punto preciso del testo, prima aspetta che lo schermo sia in pari con ciò che è arrivato. */
    const inPari = async () => {
      const rs = runtime.realSessionState;
      const limite = performance.now() + 800;
      while ((rs.renderIncrementale.get(mid)?.mostrato ?? 0) < (rs.testoGrezzoMessaggi.get(mid) || '').length && performance.now() < limite) await frame();
      await frame();
    };
    let seq = 31000;
    const invia = (delta) => runtime.handleRealEvent({ type: 'TextMessageContent', messageId: mid, delta, _sequenza: seq += 1 }, generation);

    invia('Primo paragrafo con **grassetto**.\n\n');
    await inPari();
    /*
     * ⛔⛔ 20/09/2026 — QUESTA RIGA CERCAVA `.assistant-message:last-child .assistant-copy`, E
     *   QUELLA CLASSE NON ESISTE PIÙ. La prova falliva con `Cannot read properties of null` alla
     *   riga dei `children`: non stava misurando il rendering incrementale, stava misurando un
     *   selettore marcito — e infatti era rossa nella baseline senza che nessuno sapesse perché.
     * Il corpo del messaggio oggi è `div.talos-message__copy > div.assistant-copy`, e la via
     * AUTOREVOLE per arrivarci è la mappa del runtime, che non marcisce: `messageElements`.
     * Integrazione 23/09: il ramo R4 aggiunge il lancio esplicito se il corpo manca, così un
     * selettore marcito torna a essere un rosso con un nome invece di un null muto.
     */
    const copia = runtime.realSessionState.messageElements.get(mid)?.querySelector('.assistant-copy');
    if (!copia) throw new Error('Corpo streaming non montato per messageId');
    const primoNodo = copia.firstElementChild || null;
    const primoTag = primoNodo?.tagName || null;

    invia('```js\nconst a = 1;\n\nconst b = 2;\n');   // fence APERTO con una riga vuota dentro: non deve chiudere il blocco
    await inPari();
    const figliDuranteFence = copia.children.length;
    const preDuranteFence = copia.querySelector('pre')?.textContent || '';

    invia('```\n\n- uno\n- due\n\n');
    await inPari();
    const stessoPrimoNodo = copia.firstElementChild === primoNodo;
    const preFinale = copia.querySelector('pre');

    for (let i = 0; i < 40; i += 1) { invia(`riga ${i} della coda `); await frame(); }
    const stessoPrimoNodoDopo40 = copia.firstElementChild === primoNodo;
    const stessoPre = copia.querySelector('pre') === preFinale;

    runtime.handleRealEvent({ type: 'TextMessageEnd', messageId: mid, _sequenza: seq += 1 }, generation);
    await inPari();
    return {
      primoTag, figliDuranteFence, preDuranteFence, stessoPrimoNodo, stessoPrimoNodoDopo40, stessoPre,
      testo: copia.textContent, ul: copia.querySelectorAll('ul').length, strong: copia.querySelectorAll('strong').length,
      ultimoP: copia.lastElementChild?.textContent || '',
    };
  });
  expect(result.primoTag).toBe('P');
  expect(result.figliDuranteFence).toBe(2); // il paragrafo stabile + il pre della coda (la riga vuota dentro il fence non ha spezzato niente)
  expect(result.preDuranteFence).toContain('const b = 2;');
  expect(result.stessoPrimoNodo).toBe(true);
  expect(result.stessoPrimoNodoDopo40).toBe(true);
  expect(result.stessoPre).toBe(true);
  expect(result.strong).toBe(1);
  expect(result.ul).toBe(1);
  expect(result.testo).toContain('riga 39 della coda');
  expect(result.ultimoP).toContain('riga 0 della coda');
});


for (const width of [1440, 390]) {
  test(`RIPRESA-SFONDO-RIAPERTURA — pixel, navigazione e movimento ridotto a ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      if (window !== window.top) return;
      localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({
        version: 1, appearance: { backgroundMotion: true, motionMode: 'adaptive', reducedMotion: false, colorMode: 'dark' },
      }));
    });
    await page.goto('/');
    const navigate = async (view) => {
      if (width <= 860) await page.locator('#apriCassettoBarra').click();
      await page.locator(`.talos-sidebar [data-vaia="${view}"]`).first().click();
      await expect(page.locator(view === 'chat' ? '#schermoChat' : '#schermoHome')).toBeVisible();
    };
    await navigate('chat');
    const canvas = page.locator('#schermoChat > canvas.talos-motion-canvas');
    await expect(canvas).toBeVisible();
    const state = () => page.evaluate(() => window.__talosDesktopMotion.status());
    await expect.poll(async () => (await state()).running).toBe(true);
    const pixels = async (name) => PNG.sync.read(await canvas.screenshot({ path: testInfo.outputPath(name), caret: 'hide' }));
    const changes = (a, b) => {
      expect([a.width, a.height]).toEqual([b.width, b.height]);
      return pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0, includeAA: true });
    };
    const before = await pixels('sfondo-prima.png');
    const first = await state();
    await page.waitForTimeout(700);
    const during = await pixels('sfondo-durante.png');
    expect((await state()).frames).toBeGreaterThan(first.frames);
    expect(changes(before, during), 'il canvas deve cambiare anche nei pixel compositati').toBeGreaterThan(0);
    await navigate('home');
    await expect.poll(async () => (await state()).running).toBe(false);
    await navigate('chat');
    const reopened = await state();
    await expect.poll(async () => (await state()).frames).toBeGreaterThan(reopened.frames);
    await expect(canvas).toHaveAttribute('data-scene-status', 'animating');
    const input = page.locator('#composerInput');
    await input.click();
    await expect(input).toBeFocused();
    await input.fill('La superficie resta interattiva');
    await expect(input).toHaveValue('La superficie resta interattiva');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(async () => (await state()).running).toBe(false);
    await expect(canvas).toHaveAttribute('data-scene-status', 'reduced');
    // Togliere il cursore del campo dalla superficie fotografata, senza cambiare lo sfondo.
    await input.blur();
    await page.waitForTimeout(350);
    const calm = await pixels('sfondo-ridotto-prima.png');
    const stopped = await state();
    await page.waitForTimeout(700);
    expect(changes(calm, await pixels('sfondo-ridotto-dopo.png'))).toBe(0);
    expect((await state()).frames).toBe(stopped.frames);
  });
}

async function ripresaChatLunga(page, full = false) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(full => localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { chatFullWidth: full, interfaceMotion: false, backgroundMotion: false } })), full);
  await page.route('**/api/v1/sessions/ripresa-chat-geometry/events*', () => {});
  await apriChat(page);
  await page.evaluate(() => {
    const r = window.__talosHarnessUiRuntime;
    r.passaASessione('ripresa-chat-geometry', 'workspace', 'Prova geometria', 'local:prova', { conclusa: true });
    for (const event of [
      { type: 'RunStarted', input: { consegna: 'Descrivi il progetto' } },
      { type: 'TextMessageContent', messageId: 'geometry', delta: Array.from({length:60}, (_,i) => `Paragrafo ${i+1}: ${'Il testo deve avere una misura leggibile. '.repeat(12)}\n\n`).join('') },
      { type: 'TextMessageEnd', messageId: 'geometry' }, { type: 'RunFinished' },
      /* ⛔ 08/10/2026 (bugfixer) — il CONFINE che il server manda a ogni flusso dopo la storia (http-app.mjs, subito dopo
         `fineReplay()`). Dal 07/10 (013a30c2b, A1) il velo della cronologia si toglie SOLO lì: senza questo evento la chat
         restava `is-restoring` (visibility:hidden) e otto prove di questo file erano rosse su «toBeVisible». La sessione
         vera lo manda sempre; è la stessa forma di `a12-dialogo-agenti.spec.mjs`. */
      { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null },
    ]) r.handleRealEvent(event, r.realSessionState.generation);
  });
  await expect(page.locator('#conversation .is-streaming')).toHaveCount(0);
  await expect(page.locator('#conversation')).not.toHaveClass(/\bis-restoring\b/, { timeout: 5000 });
}
test('RIPRESA-CHAT-768 — misura predefinita e tutta larghezza dal controllo reale', async ({ page }) => {
  await ripresaChatLunga(page);
  const copy = page.locator('#conversation .talos-message').last();
  await expect(copy).toBeVisible();
  const before = await copy.boundingBox();
  expect(Math.abs(before.width - 768)).toBeLessThanOrEqual(1);
  const composerWidth = (await page.locator('#composerForm').boundingBox()).width;
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-chat').click();
  await page.locator('[data-setting-row="chatFullWidthToggle"] button[role="switch"]').click();
  await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  await expect.poll(async () => (await copy.boundingBox()).width).toBeGreaterThan(before.width + 100);
  expect(Math.abs((await page.locator('#composerForm').boundingBox()).width - composerWidth)).toBeLessThanOrEqual(1);
});
for (const full of [false, true]) test(`RIPRESA-COMPOSER-RITORNO ${full} — due assi, ritorno colpibile e persistenza`, async ({ page }) => {
  await ripresaChatLunga(page, full);
  const form = page.locator('#composerForm'), handle = page.locator('#composerResizeHandle');
  const before = await form.boundingBox();
  await handle.focus();
  for (let i=0;i<8;i++) await handle.press('ArrowRight');
  await handle.press('ArrowUp');
  const resized = await form.boundingBox();
  expect(resized.width).toBeLessThan(before.width - 80);
  expect(resized.height).toBeGreaterThan(before.height + 10);
  const scroller = page.locator('#schermoChat .talos-conversation');
  await scroller.hover(); await page.mouse.wheel(0, -20000);
  const down = page.locator('#chatTornaInFondo'); await expect(down).toBeVisible();
  // RIPRESA-RITORNO-CENTRATO: il centro resta quello del testo dopo resize nei due assi.
  const centerDelta = async () => {
    const b=await down.boundingBox(), text=await page.locator('#conversation .talos-message').last().boundingBox();
    return Math.abs(b.x+b.width/2-text.x-text.width/2);
  };
  await expect.poll(centerDelta).toBeLessThanOrEqual(1);

  expect(await down.evaluate(b => { const r=b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })).toBe(true);
  const topBefore = await scroller.evaluate(e => e.scrollTop);
  await handle.focus(); await handle.press('ArrowUp');
  await expect(down).toBeVisible();
  expect(Math.abs(await scroller.evaluate(e => e.scrollTop) - topBefore)).toBeLessThan(5);
  await expect.poll(centerDelta).toBeLessThanOrEqual(1);
  await down.click(); await expect(down).toBeHidden();
  // Trascinamento reale: entrambi gli assi devono rispondere e restare dentro il piede.
  const h = await handle.boundingBox(), pointerBefore = await form.boundingBox();
  await page.mouse.move(h.x+h.width/2,h.y+h.height/2); await page.mouse.down();
  await page.mouse.move(h.x+h.width/2-30,h.y+h.height/2-25,{steps:5}); await page.mouse.up();
  const pointerAfter = await form.boundingBox();
  expect(pointerAfter.width).toBeGreaterThan(pointerBefore.width+25);
  expect(pointerAfter.height).toBeGreaterThan(pointerBefore.height+15);
  const foot = await page.locator('#schermoChat .talos-chat-foot').boundingBox();
  expect(pointerAfter.x).toBeGreaterThanOrEqual(foot.x);
  expect(pointerAfter.x+pointerAfter.width).toBeLessThanOrEqual(foot.x+foot.width+1);
  await expect(down).toBeHidden();
  await page.reload(); await page.locator('.talos-nav-item[data-vaia="chat"]').click();
  expect(Math.abs((await form.boundingBox()).width-pointerAfter.width)).toBeLessThanOrEqual(2);
  expect(Math.abs((await form.boundingBox()).height-pointerAfter.height)).toBeLessThanOrEqual(2);
});
test('RIPRESA-ASPETTO-RESET — reset completo visuale, altre preferenze conservate e reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ripresaResetSeed')) return;
    sessionStorage.setItem('ripresaResetSeed','1');
    localStorage.setItem('talos.harness.desktop.settings.v1',JSON.stringify({version:1,appearance:{chatFullWidth:true,colorMode:'light',uiDensity:'comoda',backgroundMotion:true,backgroundMotionVersione:2},chat:{mostraRagionamento:false},workspaces:{prova:{expandedPaths:['src'],filter:'test'}}}));
    localStorage.setItem('talos-harness-composer-size-v1',JSON.stringify({width:500,height:250}));
  });
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-appearance').click();
  /* ⛔ 08/10/2026 (bugfixer) — dal 29/09 (0.1.19, 14086c7b4: workspace-preferences.ts `density: 'compact'` di serie) la densità
     di serie è «compatta». Il seme diceva «compatta», cioè il valore di SERIE: il ripristino non poteva mostrare nessun cambio, e
     la prova pretendeva ancora la vecchia serie («comoda») dopo il ripristino ⇒ rossa da allora. Ora si semina il valore che NON
     è di serie e si prova il ritorno a quello di serie, prima e dopo il ricaricamento. */
  await expect(page.locator('html')).toHaveAttribute('data-density','comfortable');
  await expect(page.locator('html')).not.toHaveAttribute('data-densita', /.*/u); // app.js:18271: «comoda» toglie l'attributo, solo «compatta» lo scrive
  await expect(page.locator('html')).toHaveClass(/chat-full-width/);
  await expect(page.locator('html')).toHaveAttribute('data-talos-color-mode','light');
  const reset=page.getByRole('button',{name:/^(Ripristina tutto l’aspetto|Reset all appearance)$/});
  await expect(reset).toBeVisible(); await reset.click();
  await expect(page.locator('html')).not.toHaveClass(/chat-full-width/);
  const saved=await page.evaluate(()=>({doc:JSON.parse(localStorage.getItem('talos.harness.desktop.settings.v1')),size:localStorage.getItem('talos-harness-composer-size-v1')}));
  expect(saved.doc.appearance).toEqual({}); expect(saved.doc.chat.mostraRagionamento, 'A14: il reset dell\'aspetto ha toccato «Mostra ragionamento» (seme false, di serie true)').toBe(false); expect(saved.doc.workspaces.prova).toEqual({expandedPaths:['src'],filter:'test'}); expect(saved.size).toBeNull();
  await expect(page.locator('html')).toHaveAttribute('data-density','compact');
  await expect(page.locator('html')).toHaveAttribute('data-densita','compatta');
  await expect(page.locator('html')).toHaveAttribute('data-talos-color-mode','system');
  await page.reload(); await expect(page.locator('html')).not.toHaveClass(/chat-full-width/);
  await expect(page.locator('html')).toHaveAttribute('data-density','compact');
  await expect(page.locator('html')).toHaveAttribute('data-densita','compatta');
});


test('RIPRESA-ASPETTO-RESET-STORAGE — errore del secondo archivio dichiarato e dati futuri conservati', async ({ page }) => {
  const future = JSON.stringify({ version: 99, density: 'compact', ownerData: 'conservare' });
  await page.addInitScript(value => {
    localStorage.setItem('talos.desktop.workspace.v2', value);
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({version:1,appearance:{chatFullWidth:true}}));
  }, future);
  await apriChat(page);
  await page.locator('[data-vaia="impostazioni"]').click();
  await page.locator('#setting-tab-appearance').click();
  await page.locator('[data-reset-appearance]').click();
  await expect(page.locator('[data-settings-save]')).toHaveAttribute('data-state','unsaved');
  expect(await page.evaluate(() => localStorage.getItem('talos.desktop.workspace.v2'))).toBe(future);
  await expect(page.locator('html')).not.toHaveClass(/chat-full-width/);
});

for (const width of [1024, 1440]) for (const mode of ['dark', 'light']) test(`RIPRESA-RITORNO-TRASPARENTE ${width} ${mode} — chat dipinta e scorrevole dietro il tondo`, async ({ page }, testInfo) => {
  await ripresaChatLunga(page, width === 1440);
  await page.setViewportSize({ width, height: width === 1024 ? 800 : 900 });
  await page.emulateMedia({ colorScheme: mode });
  const scroller = page.locator('#schermoChat .talos-conversation'), down = page.locator('#chatTornaInFondo');
  await scroller.hover(); await page.mouse.wheel(0, -20000); await expect(down).toBeVisible();
  await page.locator('#composerResizeHandle').focus(); await page.locator('#composerResizeHandle').press('ArrowUp');
  const b = await down.boundingBox(), s = await scroller.boundingBox();
  expect(b.y, 'tondo dentro la superficie che scorre').toBeGreaterThanOrEqual(s.y);
  expect(b.y + b.height).toBeLessThanOrEqual(s.y + s.height + 1);
  expect(await page.locator('.talos-chat-return').evaluate(e => e.getBoundingClientRect().height)).toBe(0);
  const x = Math.round(b.x - 210), y = Math.round(b.y + 3);
  expect(await scroller.evaluate((e, p) => e.contains(document.elementFromPoint(p.x, p.y)), { x: x + 100, y: y + 15 })).toBe(true);
  const clip = { x, y, width: 190, height: 30 };
  const before = PNG.sync.read(await page.screenshot({ clip, path: testInfo.outputPath('dietro-prima.png') }));
  const top = await scroller.evaluate(e => e.scrollTop);
  await page.mouse.move(x + 100, y + 15); await page.mouse.wheel(0, 37);
  await expect.poll(() => scroller.evaluate(e => e.scrollTop)).toBeGreaterThan(top + 20);
  const after = PNG.sync.read(await page.screenshot({ clip, path: testInfo.outputPath('dietro-dopo.png') }));
  expect(pixelmatch(before.data, after.data, null, before.width, before.height, { threshold: .05 }), 'cambia il testo dipinto dietro la fascia').toBeGreaterThan(20);
  const text = await page.locator('#conversation .talos-message').last().boundingBox();
  expect(Math.abs(b.x + b.width / 2 - text.x - text.width / 2)).toBeLessThanOrEqual(1);
  expect(await down.evaluate(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('chat-trasparente.png'), fullPage: true });
  const height = await scroller.evaluate(e => e.clientHeight);
  await down.click(); await expect(down).toBeHidden();
  expect(await scroller.evaluate(e => e.clientHeight)).toBe(height);
});

test('RIPRESA-RITORNO-WHEEL-SUL-TONDO â€” la rotella sopra il pulsante continua a scorrere durante lo streaming', async ({ page }) => {
  await ripresaChatLunga(page);
  const scroller = page.locator('#schermoChat .talos-conversation');
  await scroller.hover();
  await page.mouse.wheel(0, -20000);
  const down = page.locator('#chatTornaInFondo');
  await expect(down).toBeVisible();
  /* Dal bordo alto si torna a metà: il secondo wheel deve attraversare il tondo, non partire già a zero. */
  await scroller.hover();
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(120);
  const aMeta = await scroller.evaluate((element) => element.scrollTop);
  expect(aMeta).toBeGreaterThan(100);

  /* Il giro è vivo mentre la persona legge: la prova passa dal listener reale, non da uno scrollTop assegnato. */
  await page.evaluate(() => {
    const runtime = window.__talosHarnessUiRuntime;
    const generation = runtime.realSessionState.generation;
    runtime.handleRealEvent({ type: 'RunStarted', input: { consegna: 'Continua mentre leggo' }, _sequenza: 9000 }, generation);
    runtime.handleRealEvent({ type: 'TextMessageContent', messageId: 'wheel-live', delta: 'Testo in arrivo. '.repeat(60), _sequenza: 9001 }, generation);
  });
  await page.waitForTimeout(120);
  const prima = await scroller.evaluate((element) => element.scrollTop);
  const box = await down.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -260);
  await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeLessThan(prima - 20);

  /* Il percorso della rotella non deve forzare il calcolo dello stile mentre
     il renderer sta dipingendo token. La conversione delle linee è fissa:
     una lettura di getComputedStyle qui riaprirebbe il jank del frame. */
  const stileLetto = await page.evaluate(() => {
    const pulsante = document.querySelector('#chatTornaInFondo');
    const originale = window.getComputedStyle;
    let chiamate = 0;
    window.getComputedStyle = (...args) => { chiamate += 1; return originale(...args); };
    try {
      pulsante.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, deltaMode: 1, bubbles: true, cancelable: true }));
      return chiamate;
    } finally {
      window.getComputedStyle = originale;
    }
  });
  expect(stileLetto, 'la rotella non deve leggere lo stile nel frame dello streaming').toBe(0);
});
