import { expect, test } from '@playwright/test';

import { CAMPI_IMPOSTAZIONI, SEZIONI_IMPOSTAZIONI } from '../../src/components/impostazioni-campi.js';
import { CONTROLLI_MIGRATI } from '../../src/components/theme-studio.js';

/*
 * ============================================================================
 * LA PARITÀ DELLA SEZIONE ASPETTO COL MOCKUP — corsia A, 18/09/2026
 * ============================================================================
 * Prova, SULLA PAGINA VIVA, la struttura che il mockup `TALOS-Calm-Lab-04.html` ha e l'app non
 * aveva: i CINQUE GRUPPI con titolo e conteggio, la BANDA del tema, la PASTIGLIA contata, la
 * colonna riservata, e «Aggiungi modello» con le sue due strade vere.
 *
 * ⛔ LE PROVE SI MISURANO, NON SI LEGGONO DAL CSS. Il 18/09 il CSS dichiarava `.settings-group__title
 *   { font-size: 1.125rem }` (18px) e il DOM vivo rendeva **16px**: a vincere era
 *   `src/styles/index.css:1748 .talos-settings__section h3 { font-size:16px }`, peso (0,1,1) contro
 *   (0,1,0), in un ALTRO foglio. La differenza si è vista solo misurando il computed style — quindi
 *   qui si misura il computed style, non si leggono le regole.
 *
 * ⛔ I NUMERI DEL CONTRATTO SI RICONTANO, NON SI COPIANO. `9 · 4 · 11 · 1 · 1` e `40 · 14` non sono
 *   scritti a mano nella prova: si ricalcolano da `CAMPI_IMPOSTAZIONI` (campo `gruppo`, meno i
 *   `CONTROLLI_MIGRATI`, che vivono nello studio temi) e dalle opzioni di `themePresetSelect`.
 *   Se il contratto cambia, questa prova cambia da sola e l'app deve seguirla.
 *
 * ⛔ COME SI LANCIA (dalla cartella `harness-ui/frontend`), sul pacchetto temporaneo — `dist` e
 *   `harness-ui/public` NON si toccano:
 *
 *     node -e "import('./scripts/build.mjs').then(m=>m.buildProduction({outputDir:process.env.TEMP+'/talos-phase1-corsiaA'}))"
 *     TALOS_HARNESS_UI_TEST_PORT=4240 TALOS_HARNESS_UI_PUBLIC_DIR="$TEMP/talos-phase1-corsiaA" \
 *     npx playwright test -c playwright.config.mjs tests/browser/parita-sezioni.spec.mjs --reporter=line
 *
 * ⛔ COSA FA DIVENTARE ROSSA QUESTA PROVA — MISURATO riga per riga, non previsto: ogni riga è stata
 *   tolta dal sorgente, la suite rilanciata INTERA su un pacchetto ricostruito, e il sorgente
 *   ripristinato. L'elenco sta in fondo al file, sezione «LE MUTAZIONI PROVATE».
 */

/** I cinque gruppi del mockup (`prototypes/calm-lab/src/settings.mjs`, letto il 18/09/2026):
 *  la chiave è il `gruppo` del contratto, il titolo è la parola del mockup. */
const GRUPPI_MOCKUP = [
  ['design', 'Interfaccia e conversazione'],
  ['sfondo', 'Accessibilità e risorse'],
  ['animazioni', 'Movimento dell’interfaccia'],
  ['desktop', 'Desktop'],
  ['chat', 'Spazio di lettura'],
];

/** I temi che il contratto dichiara: la metà «14» della pastiglia, e l'elenco dello studio. */
const TEMI = CAMPI_IMPOSTAZIONI.find((campo) => campo.id === 'themePresetSelect')?.opzioni ?? [];

/** Quanti controlli il gruppo mostra DAVVERO: i suoi campi, meno quelli che vivono nello studio. */
function contati(gruppo) {
  return CAMPI_IMPOSTAZIONI.filter((campo) => campo.gruppo === gruppo && !CONTROLLI_MIGRATI.includes(campo.id)).length;
}

/** Apre l'app in italiano, entra nelle Impostazioni e sceglie la sezione. La lingua va DICHIARATA:
 *  senza, l'app parte in inglese e i confronti con le parole del mockup (italiane) mentirebbero.
 *  `persist:false` è obbligatorio — col default `true` la prova SCRIVEREBBE in localStorage. */
async function apriAspetto(page, sezione = 'appearance') {
  await page.addInitScript(() => {
    window.localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ version: 1, appearance: { uiLanguage: 'it', colorMode: 'dark' }, chat: {}, workspaces: {} }));
  });
  await page.goto('/');
  await expect(page.locator('.talos-sidebar [data-vaia="impostazioni"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate((s) => {
    const voce = document.querySelector('.talos-sidebar [data-vaia="impostazioni"]');
    const gruppo = voce?.closest('.td-nav-group');
    const testata = gruppo?.id ? document.querySelector(`.talos-sidebar [aria-controls="${gruppo.id}"]`) : null;
    if (testata?.getAttribute('aria-expanded') === 'false') testata.click();
    voce?.click();
    window.__talosHarnessUiRuntime?.setSettingsSection?.(s, { persist: false });
  }, sezione);
  await expect(page.locator('#schermoImpostazioni')).toBeVisible({ timeout: 10_000 });
}

test.beforeEach(async ({ page }) => {
  /* ⛔ NESSUNA RETE FUORI CASA. La strada «Hugging Face» porta a una scheda che parla con
   *  huggingface.co: si ferma qui, come si ferma ogni richiesta non-GET sul server vivo. */
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' ? route.continue() : route.abort();
  });
});

/** Le righe a schermo che il contratto delle preferenze NON elenca, per nome (PARITA-03, PARITA-07). */
/* 13/10/2026 (bugfixer): `linkDove` — dove si aprono i link della chat (owner 12/10, `756ecdedd`): una riga della carta «Link dalla
   chat», che scrive nella sua memoria (`siti-fidati.js`), non in `values[field.chiave]`. Fuori dal contratto come le altre due. */
/* 01/11/2026 (rossa della suite del blocco 24, classificata dalle cure del blocco 25): «Modello dei riassunti» e «Riserva» della carta «Memoria e
   compattazione» (`carta-compattazione.js`, `5acee6a51`; owner 28/10 «catena scritta nelle Impostazioni») scrivono le impostazioni del SERVER
   (`/api/v1/context-settings`), come `motoreContesto`: fuori dal contratto delle preferenze locali. */
/* 07/11/2026 (curatore, rossa del treno M): due righe nuove fuori dal contratto, ciascuna con la sua memoria: «Blocchi vivi nelle risposte»
   (`liveBlocksToggle`, 803a748a3, 04/11) e «Uso del computer» in Anteprima (`computerUseToggle`, 17b6c7a17 + 92607b484, decisione 310, 06/11). */
/* 12/11/2026 (D3 a del blocco del nucleo, giudice v1605): due righe nuove fuori dal contratto, tutte e due impostazioni del SERVER, non
   preferenze locali in `values[field.chiave]`: «Scarica l'elenco dei modelli di OpenRouter» (`publicCatalogToggle`, rete spegnibile,
   965f53023: `/api/v1/public-catalog/settings`) e il menu dei modelli della carta «Memoria del modello» (`memoriaModello`, ramo della soglia,
   c22d02a0b: `/api/v1/context-settings`, `finestreDeiModelli`). Si montano DOPO la loro lettura dal server: PARITA-03 e PARITA-07 le
   aspettano tutte (`aspettaFuoriContratto`), poi il confronto resta ESATTO, per nome e per numero. */
/* 12/11/2026 (cura del secondo blocco del nucleo, giudice v1692; rosse PARITA-03 e PARITA-07 portate dalla testa dell'Assistente): «Modello
   dell'Assistente» (`modelloDellAssistente`, `carta-assistente.js:28`, 856ab456a; decisione 1645 punto 2 dell'11/11: «con che modello pensa»),
   la riga della carta «Assistente» in Impostazioni → Memoria e contesto. Scrive un'impostazione del SERVER (`/api/v1/assistant-settings`,
   archivio a sé `src/impostazioni-assistente.mjs`), non `values[field.chiave]`: fuori dal contratto delle preferenze locali, come
   `modelloDelRiassunto`. La sua parità, misurata il 12/11: sul PC questa riga, più le tre scelte nel pannello dell'Assistente (`a-lato.js`),
   che scrivono lo stesso dato; sul telefono nessuna riga (`mobile/` non nomina `assistant-settings`: l'Assistente sul telefono arriva dopo
   la 0.2.2, owner 11/11 17:25); nella CLI nessuna riga e nessun comando (`cli/src` non nomina né l'Assistente né `assistant-settings`). */
/* 03/12/2026 (suite della 0.2.6): «Unisci i passi in un piccolo programma» (`codeModeToggle`, CodeMode, decisione 265; f59140938 con
   658583e48), la riga della carta in Impostazioni → Strumenti. Scrive un'impostazione del SERVER (`/api/v1/code-mode-settings`; la seconda
   porta è `app_settings`, voce `tools.codeMode`), non `values[field.chiave]`: fuori dal contratto, come `computerUseToggle`. Sul telefono e
   nella CLI nessuna riga (misurato il 03/12: `mobile/src` e `cli/src` non nominano `code-mode-settings`). */
/* 05/12/2026 (riga 238, 0.2.7): «Proponi i prossimi messaggi» (`followUpsToggle`) in Impostazioni → Chat, dopo «Blocchi vivi». Scrive
   un'impostazione del SERVER (`/api/v1/follow-up-settings`; seconda porta `app_settings`, voce `chat.followUps`, gruppo costo), non
   `values[field.chiave]`: fuori dal contratto, come `codeModeToggle`. Sul telefono nessuna riga (la voce arriva da `app-settings.apply`). */
/* 11/12/2026 (rossi del browser della 0.2.8, giudice v3616): la carta «Finestra di lavoro» (riga 31, 1779fbb7c, `carta-finestra-di-lavoro.js`)
   in Impostazioni → Memoria e contesto porta due righe, `finestraLavoroModello` (quale modello) e `finestraLavoroScelta` (quanta finestra).
   Scrivono un'impostazione del SERVER (`POST /api/v1/context-settings`, campo `finestreDiLavoro`), non `values[field.chiave]`: fuori dal
   contratto, come `motoreContesto`. Si montano dopo la lettura dal server: `aspettaFuoriContratto` le aspetta con le altre. La CLI scrive
   lo stesso dato (`cli/src/runtime/talos-composition.ts:594`); il telefono non ha la riga (`mobile/src` non nomina `context-settings`). */
/* 24/12/2026 (riga 316): «Messaggi mentre TALOS lavora» (`messageDuringRunSelect`) in Impostazioni → Chat, dopo «Stop con agenti al lavoro».
   Scrive un'impostazione del SERVER (`/api/v1/message-during-run-settings`), non `values[field.chiave]`: fuori dal contratto, come
   `followUpsToggle`. Con un server senza la rotta la riga non si monta: questa prova vuole il nucleo della riga 316. */
const FUORI_CONTRATTO = ['workspaceRestore', 'motoreContesto', 'linkDove', 'modelloDelRiassunto', 'riservaDelRiassunto', 'liveBlocksToggle', 'computerUseToggle',
  'publicCatalogToggle', 'memoriaModello', 'modelloDellAssistente', 'codeModeToggle', 'followUpsToggle', 'finestraLavoroModello', 'finestraLavoroScelta', 'messageDuringRunSelect',
  'computerUseDrawings', // owner 28/12/2026: «Disegni sullo schermo», stessa rotta del server di `computerUseToggle`; solo sul PC
  'cyberFeaturesToggle', 'cachePrewarmToggle']; // interruttori del server, usciti con la 0.2.9 (28f5d7e7c, ce61b6cb7)
async function aspettaFuoriContratto(page) {
  await page.waitForFunction((ids) => ids.every((id) => document.querySelector(`#schermoImpostazioni [data-setting-row="${id}"]`)), FUORI_CONTRATTO, { timeout: 8000 }).catch(() => {});
}

test('PARITA-01 · i cinque gruppi del mockup, nell’ordine del mockup, con i suoi titoli', async ({ page }) => {
  await apriAspetto(page);
  const gruppi = page.locator('#setting-panel-appearance > [data-settings-group]');
  await expect(gruppi).toHaveCount(GRUPPI_MOCKUP.length);
  const letti = await page.evaluate(() => [...document.querySelectorAll('#setting-panel-appearance > [data-settings-group]')]
    .map((card) => ({
      chiave: card.dataset.settingsGroup,
      titolo: card.querySelector(':scope > [data-settings-group-head] [data-settings-group-title]')?.textContent,
      ruolo: card.getAttribute('role'),
      etichettato: card.getAttribute('aria-labelledby'),
      idTitolo: card.querySelector(':scope > [data-settings-group-head] [data-settings-group-title]')?.id,
    })));
  expect(letti.map((g) => g.chiave)).toEqual(GRUPPI_MOCKUP.map(([chiave]) => chiave));
  expect(letti.map((g) => g.titolo)).toEqual(GRUPPI_MOCKUP.map(([, titolo]) => titolo));
  // Il gruppo è una cosa con un nome: `role="group"` + `aria-labelledby` che punta al SUO titolo.
  for (const g of letti) {
    expect(g.ruolo, `il gruppo ${g.chiave} non è annunciato come gruppo`).toBe('group');
    expect(g.etichettato).toBe(g.idTitolo);
  }
  /*
   * ⛔ IL NUMERO CHE IL CSS DICHIARAVA E IL DOM NON RENDEVA — 18px, non 16px.
   *   Il 18/09 il mio `.settings-group__title { font-size: 1.125rem }` (peso 0,1,0) perdeva contro
   *   `src/styles/index.css:1748 .talos-settings__section h3 { font-size:16px; margin:4px 0 4px }`
   *   (peso 0,1,1), in un ALTRO foglio: il titolo usciva a 16px e con 4px di margine, e dal sorgente
   *   non si vedeva. La cura è stata alzare la specificità. Qui si misura il computed style, perché
   *   è l'unica cosa che distingue «la regola c'è» da «la regola vince».
   */
  const misure = await page.evaluate(() => {
    const titolo = document.querySelector('#setting-panel-appearance [data-settings-group-title]');
    const conteggio = document.querySelector('#setting-panel-appearance [data-settings-group-count]');
    const stile = getComputedStyle(titolo);
    return { titolo: [stile.fontSize, stile.fontWeight, `${stile.marginTop} ${stile.marginBottom}`], conteggio: getComputedStyle(conteggio).fontSize };
  });
  expect(misure.titolo, 'il titolo del gruppo non è più quello del mockup: 18px/600/senza margine').toEqual(['18px', '600', '0px 0px']);
  expect(misure.conteggio).toBe('11px');
  // Le parole VECCHIE restano nel DOM e sono nascoste: `static-copy.ts` localizza su quei nodi
  // (`[data-settings-group="sfondo"] > .talos-eyebrow`, `> h3`), toglierli spegnerebbe la traduzione.
  const vecchie = await page.evaluate(() => [...document.querySelectorAll('#setting-panel-appearance > [data-settings-group] > .talos-eyebrow, #setting-panel-appearance > [data-settings-group] > h3')]
    .map((el) => ({ nascosto: el.hidden, visibile: el.getBoundingClientRect().width > 0 })));
  expect(vecchie.length, 'le testate vecchie sono sparite dal DOM').toBeGreaterThan(0);
  for (const v of vecchie) { expect(v.nascosto).toBe(true); expect(v.visibile).toBe(false); }
});

test('PARITA-02 · i conteggi sono CONTATI dal contratto, non scritti nel markup', async ({ page }) => {
  await apriAspetto(page);
  const attesi = GRUPPI_MOCKUP.map(([chiave]) => contati(chiave));
  // La prova si regge da sola: se il contratto cambia, qui cambia l'atteso.
  // 23/09/2026: la prima partizione passa da 9 a 8 perché l'owner ha tolto «Forma del composer»
  // (ledger R4 «DESK-COMPOSER-STANDARD-2026-09-23»). Il mockup PR27 ne aveva 9: la differenza è voluta.
  // 28/10/2026: torna a 9 perché l'owner ha voluto «Lingua delle risposte e della dettatura» subito dopo «Lingua dei menu» (decisione «come
  // scrivi o parli», impostazione Automatica). Una scelta nuova, non quella tolta il 23/09.
  // 03/11/2026: 10, con «Come si apre Nuova sessione» (Finestra o Cielo Beta, FE-040): una scelta nuova del contratto
  // (impostazioni-campi.js, `newSessionViewSelect`), non una riga del mockup che torna.
  expect(attesi, 'le partizioni del contratto non sono più quelle del mockup').toEqual([10, 4, 11, 1, 1]);
  const letti = await page.locator('#setting-panel-appearance > [data-settings-group] [data-settings-group-count]').allTextContents();
  expect(letti).toEqual(attesi.map((n) => `${n} ${n === 1 ? 'CONTROLLO' : 'CONTROLLI'}`));
});

// 24/09/2026, decisione owner 35: con «Scadenza delle domande» i controlli del contratto sono 41 (righe a schermo 42).
test('PARITA-03 · la pastiglia dice i controlli del contratto e i 14 temi, e sono due conteggi diversi', async ({ page }) => {
  await apriAspetto(page);
  const pastiglia = page.locator('#schermoImpostazioni .settings-badge');
  await expect(pastiglia).toBeVisible();
  await expect(pastiglia).toHaveText(`${CAMPI_IMPOSTAZIONI.length} controlli · ${TEMI.length} temi`);
  /*
   * ⛔ I DUE NUMERI SI DIMOSTRANO DAL DOM, e non coincidono con le righe in pagina — ecco perché
   *   vanno spiegati invece che copiati. Le righe dello schermo sono 41: i 40 controlli del
   *   contratto, più una riga che il contratto NON elenca. Quale sia, lo dice il DOM.
   */
  await aspettaFuoriContratto(page);
  const righe = await page.evaluate(() => [...document.querySelectorAll('#schermoImpostazioni [data-setting-row]')].map((r) => r.dataset.settingRow));
  /* C1 (10/10/2026): «Motore del contesto» (Memoria e contesto) è un'impostazione del SERVER (`/api/v1/context-settings`), non una
     preferenza locale: fuori dal contratto `CAMPI_IMPOSTAZIONI`, che lega ogni riga a `values[field.chiave]`, come `workspaceRestore`. */
  const contratto = new Set(CAMPI_IMPOSTAZIONI.map((campo) => campo.id));
  // prima QUALI righe stanno fuori dal contratto (dice i nomi), poi quante
  expect(righe.filter((id) => !contratto.has(id)).sort()).toEqual([...FUORI_CONTRATTO].sort());
  expect(righe.length).toBe(CAMPI_IMPOSTAZIONI.length + FUORI_CONTRATTO.length);
  // E la metà «temi» ha una sorgente sua: le opzioni del select del tema, che sono 14.
  await expect(page.locator('[data-setting-row="themePresetSelect"] select option')).toHaveCount(TEMI.length);
});

test('PARITA-04 · la banda mostra il tema VERO, letto dalla radice', async ({ page }) => {
  await apriAspetto(page);
  const nome = page.locator('#schermoImpostazioni [data-settings-band-name]');
  const radice = await page.evaluate(() => document.documentElement.dataset.talosTheme ?? null);
  const etichetta = TEMI.find(([id]) => id === radice)?.[1] ?? '';
  await expect(nome, 'la banda non dice il tema che la radice dichiara').toHaveText(etichetta);
  // Il verso che morde: il nome segue la radice invece di essere la parola scritta a mano «Calm».
  const conRadice = async (valore) => {
    await page.evaluate((t) => {
      if (t === null) document.documentElement.removeAttribute('data-talos-theme');
      else document.documentElement.setAttribute('data-talos-theme', t);
    }, valore);
    return nome.textContent();
  };
  expect(await conRadice('forge')).toBe('Forge');
  expect(await conRadice('noir')).toBe('Noir');
  // ⛔ Senza radice, e con un tema che il contratto non conosce, il nome RESTA VUOTO: un tema
  //   inventato a schermo è peggio di un nome mancante.
  expect(await conRadice(null)).toBe('');
  expect(await conRadice('tema-inventato')).toBe('');
});

test('PARITA-05 · le misure della banda, come il mockup le dichiara', async ({ page }) => {
  await apriAspetto(page);
  const m = await page.locator('#schermoImpostazioni .settings-band').evaluate((banda) => {
    const cs = getComputedStyle(banda);
    const swatch = banda.querySelector('.settings-band__swatch');
    const barre = [...banda.querySelectorAll('.settings-band__swatch i')];
    const r = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
    return {
      stile: { display: cs.display, allineamento: cs.alignItems, gap: cs.gap, padding: cs.padding, raggio: cs.borderRadius, margine: cs.margin },
      swatch: { box: r(swatch), raggio: getComputedStyle(swatch).borderRadius, nascosta: swatch.getAttribute('aria-hidden') },
      barre: barre.map((b) => r(b)[0]),
      bottone: r(banda.querySelector('.settings-band__button'))[1],
      etichetta: banda.querySelector('.settings-band__button')?.textContent?.trim(),
      /* ⭐ L'icona del bottone: il mockup disegna `ic:'sun'` (`TALOS-Calm-Lab-04.html:2046`) e il
         path di quel sole sta nel suo dizionario a `:2013`. Si controlla il RIFERIMENTO e le
         COORDINATE: un port fatto «a somiglianza» passerebbe il nome e non queste due. */
      icona: (() => {
        const use = banda.querySelector('.settings-band__button use');
        const sim = document.querySelector('#i-sun');
        return {
          riferimento: use?.getAttribute('href') ?? null,
          sole: sim?.querySelector('circle')?.getAttribute('r') ?? null,
          razzi: sim?.querySelector('path')?.getAttribute('d') ?? null,
          /* ⛔ Il simbolo NON deve avere un `fill` proprio: un `fill` cablato nel sorgente batte il
             CSS che lo dipinge (svgicons.com, «Build an SVG Sprite…», letto 18/09/2026). */
          dipinto: sim?.getAttribute('fill') ?? null,
        };
      })(),
    };
  });
  expect(m.stile.display).toBe('flex');
  expect(m.stile.allineamento).toBe('center');
  expect(m.stile.gap).toBe('22px');
  expect(m.stile.padding).toBe('23px');
  expect(m.stile.raggio).toBe('14px');
  expect(m.stile.margine).toBe('28px 0px');
  expect(m.swatch.box).toEqual([86, 64]);
  expect(m.swatch.raggio).toBe('9px');
  // La miniatura è un disegno: uno screen reader non deve annunciarla.
  expect(m.swatch.nascosta).toBe('true');
  // Le due barre: la prima piena, la seconda accorciata a metà (44 e 22 nel mockup).
  expect(m.barre).toEqual([44, 22]);
  expect(m.icona.riferimento, 'la banda non usa più il sole del mockup').toBe('#i-sun');
  expect(m.icona.razzi, 'il path del sole non è più quello del mockup, carattere per carattere').toBe('M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5');
  expect(m.icona.sole).toBe('4');
  expect(m.icona.dipinto, 'il simbolo si è preso un fill proprio: il CSS non lo dipinge più').toBe(null);
  await expect(page.locator('#schermoImpostazioni .settings-band__button')).toHaveText('Temi e atmosfere');
});

test('PARITA-06 · «Temi e atmosfere» apre lo studio, dove i 14 temi sono raggiungibili', async ({ page }) => {
  await apriAspetto(page);
  await page.locator('#schermoImpostazioni .settings-band__button').click();
  const elenco = page.locator('dialog.td-modal[open] .td-theme-list[role="radiogroup"]');
  await expect(elenco).toBeVisible();
  const voci = elenco.locator('[role="radio"]');
  await expect(voci).toHaveCount(TEMI.length);
  // Le voci sono i temi del CONTRATTO, non un altro elenco: i nomi combaciano.
  const etichette = (await voci.allTextContents()).map((t) => t.replace(/[✓✓\s]+$/, '').trim());
  expect([...etichette].sort()).toEqual(TEMI.map(([, nome]) => nome).sort());
});

test('PARITA-07 · niente si perde: le righe sono ESATTAMENTE quelle di prima', async ({ page }) => {
  await apriAspetto(page);
  /*
   * ⛔ IL CONTRATTO HA DUE ASSI, E NON VANNO CONFUSI — misurato il 18/09/2026 sul pacchetto
   *   temporaneo, non dedotto: `sezione` dice in QUALE pannello la riga si disegna, `gruppo` dice a
   *   QUALE dei cinque gruppi appartiene. Il gruppo «design» ha 12 controlli nel contratto ma solo
   *   **7** si disegnano in questo pannello: gli altri 5 sono comandi della conversazione e vivono
   *   nel pannello della Chat (`sezione:'chat'`) — ed è esattamente per questo che il gruppo si
   *   chiama «Interfaccia e **conversazione**».
   *   ⇒ Le RIGHE IN PAGINA si contano su `sezione`; i NUMERI della pastiglia si contano su `gruppo`.
   *     Due domande diverse, due numeri diversi: 35 righe disegnate contro 26 controlli contati.
   */
  const attesi = CAMPI_IMPOSTAZIONI.filter((campo) => campo.sezione === 'appearance');
  const righe = await page.evaluate(() => [...document.querySelectorAll('#setting-panel-appearance [data-setting-row]')]
    .map((r) => ({ id: r.dataset.settingRow, migrata: r.dataset.tdMigrata ?? null, gruppo: r.closest('[data-settings-group]')?.dataset.settingsGroup ?? null, visibile: r.getBoundingClientRect().width > 0 })));
  // Nessuna riga del contratto è sparita: l'unica in più è quella fuori contratto, per nome.
  const ids = new Set(attesi.map((campo) => campo.id));
  expect(righe.filter((r) => !ids.has(r.id)).map((r) => r.id), 'la riga in più non è più quella di prima').toEqual(['workspaceRestore']);
  expect(attesi.filter((campo) => !righe.some((r) => r.id === campo.id)).map((campo) => campo.id), 'una riga del contratto è sparita').toEqual([]);
  expect(new Set(righe.map((r) => r.id)).size, 'una riga è duplicata nel DOM').toBe(righe.length);
  // Le 14 migrate sono ESATTAMENTE quelle del contratto, e sono nascoste ma presenti.
  expect(righe.filter((r) => r.migrata === 'si').map((r) => r.id).sort()).toEqual([...CONTROLLI_MIGRATI].sort());
  for (const r of righe.filter((x) => x.migrata === 'si')) expect(r.visibile, `${r.id} non è più nascosta`).toBe(false);
  // Ogni gruppo disegna le SUE righe: il conteggio in testata non è un numero appeso, ha sotto le righe.
  const perGruppo = {};
  for (const r of righe) { const g = (perGruppo[r.gruppo] ??= { righe: 0, migrate: 0 }); g.righe += 1; if (r.migrata === 'si') g.migrate += 1; }
  for (const [chiave] of GRUPPI_MOCKUP) {
    const suoi = CAMPI_IMPOSTAZIONI.filter((campo) => campo.gruppo === chiave && campo.sezione === 'appearance');
    const fuoriContratto = righe.filter((r) => r.gruppo === chiave && !ids.has(r.id)).length;
    expect(perGruppo[chiave]?.righe ?? 0, `le righe disegnate nel gruppo ${chiave}`).toBe(suoi.length + fuoriContratto);
    expect(perGruppo[chiave]?.migrate ?? 0, `le righe migrate del gruppo ${chiave}`).toBe(suoi.filter((campo) => CONTROLLI_MIGRATI.includes(campo.id)).length);
  }
  // Lo schermo INTERO: i 40 controlli del contratto più la riga fuori contratto, tutti vivi, senza doppioni.
  await aspettaFuoriContratto(page);
  const schermo = await page.evaluate(() => [...document.querySelectorAll('#schermoImpostazioni [data-setting-row]')].map((r) => r.dataset.settingRow));
  expect(schermo.length).toBe(CAMPI_IMPOSTAZIONI.length + FUORI_CONTRATTO.length);
  expect(new Set(schermo).size).toBe(schermo.length);
  // Il gruppo «Spazio di lettura» non duplica il suo controllo (sarebbero due posti che scrivono
  // lo stesso dato): lo NOMINA, e apre la porta dove il controllo vive davvero.
  const chat = page.locator('#setting-panel-appearance > [data-settings-group="chat"]');
  await expect(chat.locator('[data-settings-group-field-name]')).toHaveText('Chat a tutta larghezza');
  await expect(chat.locator('[data-settings-row]')).toHaveCount(0);
  await chat.locator('[data-settings-group-go="chat"]').click();
  await expect(page.locator('#setting-panel-chat')).toBeVisible();
  await expect(page.locator('[data-setting-row="chatFullWidthToggle"]')).toBeVisible();
});

test('PARITA-08 · la colonna da 300px è PRENOTATA, e finché è vuota non si vede', async ({ page }) => {
  await apriAspetto(page);
  const telaio = page.locator('#schermoImpostazioni .settings-layout');
  await expect(telaio).toHaveCount(1);
  const colonne = async () => telaio.evaluate((el) => {
    const aside = el.querySelector(':scope > .settings-aside');
    return { griglia: getComputedStyle(el).gridTemplateColumns, gap: getComputedStyle(el).gap, vuota: aside.childElementCount === 0, display: getComputedStyle(aside).display };
  });
  /*
   * ⛔ AGGIORNATA il 19/09/2026 — qui la prova difendeva la PRENOTAZIONE VUOTA: «una colonna sola,
   *   la colonna non deve rubare spazio a nessuno», e per provare il secondo tempo ci si infilava a
   *   mano un `div` dentro lo slot. Quello stato **non esiste più nel prodotto**: la colonna
   *   dell'anteprima è diventata una **funzione vera** (la corsia B l'ha montata in Aspetto,
   *   `sincronizzaAnteprima` → `montaAnteprimaTema`), quindi lo slot è **occupato** appena la
   *   sezione si apre, con dentro il canvas dell'anteprima.
   * ⇒ Si asserisce la verità nuova, e non serve più iniettare niente: la griglia è a **due** colonne,
   *   la seconda è **300px**, e la colonna ha **il suo contenuto** (non è più vuota).
   * ⛔ E il verso che conta resta: **a finestra stretta il mockup la NASCONDE**, non la impila.
   */
  const conAnteprima = await colonne();
  expect(conAnteprima.vuota, 'lo slot dell\'anteprima è occupato: l\'anteprima è una funzione vera').toBe(false);
  expect(conAnteprima.display).not.toBe('none');
  expect(conAnteprima.gap).toBe('36px');
  const due = await telaio.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').map((v) => Math.round(Number.parseFloat(v))));
  expect(due).toHaveLength(2);
  expect(due[1], 'la colonna riservata non è più da 300px').toBe(300);
  await expect(page.locator('#schermoImpostazioni .settings-aside .appearance-preview')).toBeVisible();
  /* ⛔ E LA METÀ CHE MANCAVA, dallo STESSO blocco del mockup: `@media (max-width:1080px)` non
     accorcia solo la griglia — `.appearance-preview{display:none}`. A finestra stretta l'anteprima
     SPARISCE, non si impila sotto il contenuto. Il contenitore è la schermata: a 1024 di viewport
     sono 748px, sotto la soglia degli 820. */
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.waitForTimeout(150);
  const stretta = await telaio.evaluate((el) => {
    const aside = el.querySelector(':scope > .settings-aside');
    return { griglia: getComputedStyle(el).gridTemplateColumns, slot: getComputedStyle(aside).display, figli: aside.childElementCount };
  });
  expect(stretta.figli, 'la prova misura un caso vuoto: l’anteprima non è più dentro lo slot').toBe(1);
  expect(stretta.griglia.split(' '), 'a finestra stretta la griglia non è più a una colonna sola').toHaveLength(1);
  expect(stretta.slot, 'il mockup a finestra stretta l’anteprima la NASCONDE, non la impila').toBe('none');
});

test('PARITA-09 · «Aggiungi modello» apre la modale, e le due strade portano a cose vere', async ({ page }) => {
  await apriAspetto(page, 'appearance');
  const bottone = page.locator('#schermoImpostazioni [data-settings-add-model]');
  // Fuori dal Laboratorio il bottone non c'è: appartiene alla testata di quella sezione.
  await expect(bottone).toBeHidden();
  await page.evaluate(() => window.__talosHarnessUiRuntime?.setSettingsSection?.('models', { persist: false }));
  await expect(bottone).toBeVisible();
  const modale = page.locator('#settingsAddModel');
  await expect(modale).toBeHidden();
  await bottone.click();
  await expect(modale).toBeVisible();
  await expect(modale.locator('[data-settings-add-title]')).toHaveText('Aggiungi al tuo laboratorio');
  // Esc la chiude e il fuoco torna a chi l'ha aperta: è il contratto di `showModal()`.
  await page.keyboard.press('Escape');
  await expect(modale).toBeHidden();
  await expect(bottone).toBeFocused();
  // STRADA 1 — il file dal disco: la modale si chiude e si arriva al vero bottone d'importazione,
  // che è quello di sempre (`#modelLabImportButton`): nessun import riscritto per l'occasione.
  await bottone.click();
  await expect(modale).toBeVisible();
  await modale.locator('[data-settings-road="file"]').click();
  await expect(modale).toBeHidden();
  await expect(page.locator('#setting-panel-models')).toBeVisible();
  await expect(page.locator('#modelLabImportButton')).toBeVisible();
  // STRADA 2 — il catalogo Hugging Face, dove la ricerca è vera.
  await bottone.click();
  await expect(modale).toBeVisible();
  await modale.locator('[data-settings-road="hf"]').click();
  await expect(modale).toBeHidden();
  await expect(page.locator('#modelLabHfSearch')).toBeVisible();
});

// 23/09/2026, decisione owner: «Provider e accessi» tolta del tutto — le «altre» sezioni sono otto, non nove.
test('PARITA-10 · le altre otto sezioni non hanno una testata di gruppo e si aprono come prima', async ({ page }) => {
  await apriAspetto(page);
  /*
   * ⛔ AGGIORNATA il 19/09/2026 — e la ragione è un CAMBIO DI PROGETTO, non un test da piegare.
   *   Diceva: «le testate dei gruppi esistono SOLO nell'Aspetto: cinque, tutte lì dentro», e
   *   pretendeva 5 in tutto e **0** fuori. Era vero prima della FASE 2; la fase ha poi dato a ogni
   *   carta delle altre otto la **stessa testata**, dalla **stessa fabbrica** (`testataCarta`,
   *   `settings-view.ts:490`) — una sola forma per un solo mestiere, che è la scelta giusta.
   * ⇒ L'invariante che questa prova esiste per difendere resta VERO, e si dice meglio: fuori
   *   dall'Aspetto una testata appartiene a **una carta** (`.talos-settings__section`), cioè non è
   *   l'apparato dei gruppi del mockup rovesciato altrove — ed è esattamente ciò che il conteggio
   *   16-contro-5 segnalava senza dirlo.
   */
  const testate = await page.evaluate(() => {
    const tutte = [...document.querySelectorAll('#schermoImpostazioni [data-settings-group-head]')];
    const fuori = tutte.filter((t) => !t.closest('#setting-panel-appearance'));
    return {
      totali: tutte.length,
      fuoriAspetto: fuori.length,
      fuoriSenzaCarta: fuori.filter((t) => !t.closest('.talos-settings__section')).length,
      unaPerCarta: fuori.every((t) => t.closest('.talos-settings__section')?.querySelectorAll(':scope > [data-settings-group-head]').length === 1),
    };
  });
  expect(testate.totali).toBeGreaterThanOrEqual(GRUPPI_MOCKUP.length);
  expect(testate.fuoriAspetto).toBe(testate.totali - GRUPPI_MOCKUP.length);
  expect(testate.fuoriSenzaCarta, 'una testata fuori dall\'Aspetto che non appartiene a una carta è l\'apparato del mockup sparso altrove').toBe(0);
  expect(testate.unaPerCarta, 'ogni carta ha UNA testata, non due').toBe(true);
  // E ogni sezione si apre ancora, con la sua intestazione: la corsia non ha rubato la navigazione.
  /* 29/10/2026: una sezione «solo nell'app» (oggi «Aggiornamenti») nel browser non esiste: la prova la salta per il SEGNO, non per nome
     (la sua apertura la prova AGG-UI-04, con lo stato del guscio). */
  for (const sezione of SEZIONI_IMPOSTAZIONI.filter((s) => !s.soloApp).map((s) => s.id)) {
    await page.evaluate((s) => window.__talosHarnessUiRuntime?.setSettingsSection?.(s, { persist: false }), sezione);
    const pannello = page.locator(`#setting-panel-${sezione}`);
    await expect(pannello, `la sezione ${sezione} non si apre più`).toBeVisible();
    await expect(page.locator('#schermoImpostazioni .settings-section-heading h2')).not.toBeEmpty();
    // Banda e pastiglia sono dell'Aspetto: fuori di lì non devono restare appese.
    if (sezione !== 'appearance') {
      await expect(page.locator('#schermoImpostazioni .settings-band'), `la banda resta accesa in ${sezione}`).toBeHidden();
      await expect(page.locator('#schermoImpostazioni .settings-badge')).toBeHidden();
    }
  }
});
