import { test, expect } from '@playwright/test';

/*
 * ⭐⭐ LA CODA È DELLA SESSIONE — provato sul pacchetto SERVITO, nei DUE temi. Owner, 14/09/2026: «i competitor lo fanno,
 * lo facciamo anche noi».
 *
 * Il difetto, trovato col giro vero del 13/09: la coda la conosceva solo la finestra che l'aveva scritta, e dopo uno stop il
 * banner prometteva «parte alla fine di questo giro» su un giro fermo. Da oggi il banner mostra SOLO quello che dice il
 * server (`CUSTOM talos.coda`, o la risposta di una rotta della coda). Fonti nel modulo `components/coda-messaggi.js`.
 *
 * ⛔ Mai il 4174: `playwright.config.mjs` avvia un server suo con uno store isolato. Le rotte della coda qui sono INTERCETTATE:
 *   la prova guarda cosa manda la chat e cosa disegna con la risposta, non il server (che ha le sue prove).
 */

const INVOLUCRO = (data) => JSON.stringify({ ok: true, data, meta: { schema: 'talos.harness-ui.api.v1' } });
const coda = (voci, inPausa = false) => ({ type: 'CUSTOM', name: 'talos.coda', value: { voci, inPausa } });
const VOCE = { id: 'q-1', testo: 'poi aggiorna il README coi numeri veri', immagini: 0 };

for (const modo of ['dark', 'light']) {
  test.describe(`tema ${modo === 'dark' ? 'scuro' : 'chiaro'}`, () => {
    test.use({ colorScheme: modo });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript((colorMode) => {
        try {
          localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { colorMode } }));
        } catch { /* un frame in sandbox non ha storage */ }
      }, modo);
      /* VELO-SPEC-2 (08/10/2026, bugfixer): flusso APERTO E MUTO, come in scroll-p0.spec.mjs, e il confine in `apri`. Senza confine la
         chat restava sotto il velo (`#conversation.is-restoring`, `visibility:hidden`) e le foto della coda la mostravano vuota. */
      await page.route('**/api/v1/sessions/coda-proof-*/events*', () => { /* resta pending: aperto e muto */ });
      await page.goto('/');
      await page.waitForFunction(() => window.__talosHarnessUiRuntime);
      await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 8000 });
    });

    async function apri(page, id, { conclusa = false } = {}) {
      await page.evaluate(([id, conclusa]) => {
        const r = window.__talosHarnessUiRuntime;
        r.passaASessione(`coda-proof-${id}`, 'workspace', 'Prova della coda', 'z-ai/glm-5.3-flash', { conclusa, modello: 'z-ai/glm-5.3-flash' });
        // VELO-SPEC-2: il confine che il server manda sempre (anche a storia vuota), prima degli eventi vivi della prova
        r.handleRealEvent({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null }, r.realSessionState.generation);
      }, [id, conclusa]);
    }
    async function eventi(page, lista) {
      await page.evaluate((lista) => {
        const r = window.__talosHarnessUiRuntime;
        for (const e of lista) r.handleRealEvent(e, r.realSessionState.generation);
      }, lista);
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
    }
    const banner = (page) => page.locator('.talos-attesa'); // riga 316: il gruppo in fondo alla chat al posto del banner
    // VELO-SPEC-2: niente foto di una chat sotto il velo (`visibility:hidden`): aspetta che si tolga, o la prova è rossa
    const fotografa = async (page, percorso) => {
      await expect(page.locator('#conversation')).not.toHaveClass(/\bis-restoring\b/);
      await page.screenshot({ path: percorso });
    };

    test(`CODA-SCHERMO-01 — a giro vivo: quanti, cosa, quando parte, e le due azioni (${modo})`, async ({ page }, testInfo) => {
      await apri(page, `viva-${modo}`);
      await eventi(page, [{ type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 }, coda([VOCE])]);
      await expect(banner(page)).toBeVisible();
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('In attesa');
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('TALOS lo legge appena finisce il passo in corso');
      await expect(banner(page)).not.toHaveAttribute('data-pausa');
      await expect(banner(page).locator('.talos-attesa__testo')).toHaveText('poi aggiorna il README coi numeri veri');
      await expect(banner(page).locator('.talos-attesa__ora')).toHaveText('Invia ora');
      await expect(banner(page).locator('.talos-attesa__togli')).toHaveAttribute('aria-label', 'Togli');
      await fotografa(page, testInfo.outputPath(`1-coda-viva-${modo}.png`));
    });

    test(`CODA-SCHERMO-02 — dopo uno stop: IN PAUSA, e non promette più una partenza che non avverrà (${modo})`, async ({ page }, testInfo) => {
      await apri(page, `pausa-${modo}`);
      await eventi(page, [
        { type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 },
        { type: 'RunError', code: 'fermato', message: '⛔ interrotto su richiesta: mentre il modello stava rispondendo, al giro 1.', _sequenza: 2 },
        coda([VOCE, { id: 'q-2', testo: 'e i test', immagini: 0 }], true),
      ]);
      await expect(banner(page)).toHaveAttribute('data-pausa', '');
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('In pausa dallo stop');
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('Partono solo se li invii tu');
      await expect(banner(page).locator('.talos-attesa__testa')).not.toContainText(/appena finisce/u);
      await expect(banner(page).locator('.talos-attesa__testo'), 'tutti e due a vista, nell’ordine').toHaveText(['poi aggiorna il README coi numeri veri', 'e i test']);
      await expect(banner(page).locator('.talos-attesa__ora')).toHaveText(['Invia ora', 'Invia ora']);
      const larghezza = await banner(page).locator('.talos-attesa__testo').first().evaluate((el) => el.getBoundingClientRect().width);
      expect(larghezza, 'le due azioni lasciano al messaggio una larghezza leggibile').toBeGreaterThan(160);
      await fotografa(page, testInfo.outputPath(`2-coda-in-pausa-${modo}.png`));
    });

    test(`CODA-SCHERMO-03 — «Togli» manda l’id del messaggio che si VEDE, e disegna la coda che il server rimanda (${modo})`, async ({ page }) => {
      const corpi = [];
      await page.route('**/api/v1/sessions/coda-proof-*/queue/annulla', async (route) => {
        corpi.push(route.request().postDataJSON());
        await route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ ok: true, rimosso: true, coda: { voci: [], inPausa: false } }) });
      });
      await apri(page, `togli-${modo}`);
      await eventi(page, [{ type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 }, coda([VOCE, { id: 'q-2', testo: 'secondo', immagini: 0 }])]);
      await banner(page).locator('.talos-attesa__riga').first().hover(); // «Togli» si vede passando col mouse (disegno del 24/12)
      await banner(page).locator('.talos-attesa__togli').first().click();
      await expect.poll(() => corpi.length).toBe(1);
      expect(corpi[0], 'quello della riga, per id: non l’ultimo accodato').toEqual({ id: 'q-1' });
      await expect(banner(page)).toBeHidden();
    });

    test(`CODA-SCHERMO-04 AL CONTRARIO — il banner è quello del server: una coda vuota lo toglie, una pausa senza voci non lo accende (${modo})`, async ({ page }) => {
      await apri(page, `vuota-${modo}`);
      await eventi(page, [{ type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 }, coda([VOCE])]);
      await expect(banner(page)).toBeVisible();
      await eventi(page, [coda([])]);
      await expect(banner(page)).toBeHidden();
      await eventi(page, [coda([], true)]);
      await expect(banner(page)).toBeHidden();
      await eventi(page, [{ type: 'QueuedMessageDelivered', testo: 'arrivato senza annuncio', _sequenza: 2 }]);
      await expect(banner(page), 'una consegna da sola non inventa una coda').toBeHidden();
    });

    test(`CODA-SCHERMO-05 — «Invia ora» a giro FERMO usa la rotta della coda con l’id, non /resume col testo (${modo})`, async ({ page }) => {
      const invii = [];
      const riprese = [];
      await page.route('**/api/v1/sessions/coda-proof-*/queue/invia', async (route) => {
        invii.push(route.request().postDataJSON());
        await route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ ok: true, modo: 'ripreso', coda: { voci: [], inPausa: false } }) });
      });
      await page.route('**/api/v1/sessions/coda-proof-*/resume', async (route) => {
        riprese.push(route.request().postDataJSON());
        await route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ sessionId: 'x' }) });
      });
      await apri(page, `invia-${modo}`, { conclusa: true });
      await eventi(page, [
        { type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 },
        { type: 'RunError', code: 'fermato', message: '⛔ interrotto su richiesta: mentre il modello stava rispondendo, al giro 1.', _sequenza: 2 },
        coda([VOCE], true),
      ]);
      await expect(banner(page).locator('.talos-attesa__ora')).toHaveText('Invia ora');
      await banner(page).locator('.talos-attesa__ora').click();
      await expect.poll(() => invii.length).toBe(1);
      expect(invii[0]).toEqual({ id: 'q-1' });
      expect(riprese, '⛔ il testo sta sul server: nessuna ripresa col testo copiato dalla finestra').toEqual([]);
      await expect(page.locator('#conversation')).toContainText('poi aggiorna il README coi numeri veri');
      /* ⛔ 14/09, foto 12: su una sessione aperta CONCLUSA la domanda mandata da qui usciva senza ora — un invio è diretta. */
      await expect(page.locator('#conversation .talos-message--user').last().locator('.talos-message__meta')).toHaveText(/^\d{2}:\d{2} · Seguito/); // decisione owner 165
    });

    test(`CODA-SCHERMO-06 — il giro ripreso da «Invia ora» si può INTERROMPERE (${modo})`, async ({ page }, testInfo) => {
      /*
       * ⛔ 14/09, giro vero (banco 5475): ripreso con «Invia ora», il modello ha ragionato 2 min 18 s e il pulsante è rimasto
       *   «Invia» per tutto il giro — nessun modo di fermarlo. `chiusaDalServer` si azzera dove parte un invio vero (O-48, in
       *   `submitPrompt`), e «Invia ora» è un invio vero che da lì non passava.
       */
      await page.route('**/api/v1/sessions/coda-proof-*/queue/invia', (route) => route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ ok: true, modo: 'ripreso', coda: { voci: [], inPausa: false } }) }));
      await apri(page, `interrompi-${modo}`, { conclusa: true });
      await eventi(page, [
        { type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 },
        { type: 'RunError', code: 'fermato', message: '⛔ interrotto su richiesta: mentre il modello stava rispondendo, al giro 1.', _sequenza: 2 },
        coda([VOCE], true),
      ]);
      await expect(page.locator('#stopRunButton:not([hidden])'), 'a giro fermo non c’è niente da interrompere').toHaveCount(0);
      const generazione = await page.evaluate(() => window.__talosHarnessUiRuntime.realSessionState.generation);
      await banner(page).locator('.talos-attesa__ora').click();
      await page.waitForFunction((g) => window.__talosHarnessUiRuntime.realSessionState.generation !== g, generazione);
      await eventi(page, [{ type: 'RunStarted', input: { consegna: VOCE.testo, seguito: true }, contesto: { permessi: 'Full access', modello: 'z-ai/glm-5.3-flash' }, _sequenza: 3 }]);
      await expect(page.locator('#stopRunButton:not([hidden])'), 'il giro ripreso ha il suo «Interrompi»').toHaveCount(1);
      /* ⛔ 14/09, giro vero (parte 5): la domanda mandata da qui prende il permesso che il server dichiara, come nelle altre finestre. */
      await expect(page.locator('#conversation .talos-message--user').last().locator('.talos-message__meta')).toHaveText(/^\d{2}:\d{2} · Seguito · \S/); // decisione owner 165
      await fotografa(page, testInfo.outputPath(`6-ripreso-interrompibile-${modo}.png`));
    });

    test(`CODA-SCHERMO-07 — una voce in pausa resta «In pausa dallo stop» mentre un giro lavora e quando si ferma, con «Invia ora» (${modo})`, async ({ page }, testInfo) => {
      /*
       * ⛔ 14/09, giro vero (foto 06 e 07): ripreso il giro con «Invia ora», la voce rimasta in pausa diceva ancora «Invia ora» e
       *   «Il giro è fermo» mentre il modello lavorava. Hermes: `const canSteer = busy && …` (queue-panel.tsx:79).
       * Riga 316 (owner 24/12/2026): l'azione è una sola, «Invia ora», a giro vivo e a giro fermo; non cambia parola quando il giro si ferma.
       */
      await apri(page, `vivo-in-pausa-${modo}`);
      await eventi(page, [{ type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 }, coda([VOCE], true)]);
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('In pausa dallo stop');
      await expect(banner(page).locator('.talos-attesa__ora')).toHaveText('Invia ora');
      await fotografa(page, testInfo.outputPath(`7-in-pausa-a-giro-vivo-${modo}.png`));
      await eventi(page, [{ type: 'RunError', code: 'fermato', message: '⛔ interrotto su richiesta: mentre il modello stava rispondendo, al giro 1.', _sequenza: 2 }]);
      await expect(banner(page).locator('.talos-attesa__ora')).toHaveText('Invia ora');
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('Parte solo se lo invii tu');
    });

    /* Riga 316, lotto N2d: il server finto del contratto (revisione, `/queue/modifica`, `/queue/riordina`). */
    async function serverDellaCoda(page, voci) {
      const s = { voci, revisione: 1, chiamate: [], letto: false };
      s.evento = () => ({ type: 'CUSTOM', name: 'talos.coda', value: { voci: s.voci, inPausa: false, revisione: s.revisione } });
      await page.route('**/api/v1/sessions/coda-proof-*/queue/{modifica,riordina,invia}', async (route) => {
        const corpo = route.request().postDataJSON();
        const rotta = route.request().url().split('/').pop();
        s.chiamate.push({ rotta, ...corpo });
        const cose = () => ({ voci: s.voci, inPausa: false, revisione: s.revisione });
        if (s.letto) {
          await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'queue-message-gone', message: 'gone', coda: cose() } }) });
          return;
        }
        s.revisione += 1;
        if (rotta === 'riordina') s.voci = corpo.ids.map((id) => s.voci.find((v) => v.id === id));
        if (corpo.azione === 'apri') s.voci = s.voci.map((v) => (v.id === corpo.id ? { ...v, inModifica: true } : v));
        if (corpo.azione === 'annulla' || corpo.azione === 'salva') s.voci = s.voci.map((v) => (v.id === corpo.id ? { id: v.id, immagini: 0, testo: corpo.testo ?? v.testo } : v));
        await route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ ok: true, coda: cose() }) });
      });
      return s;
    }
    const DUE = () => [VOCE, { id: 'q-2', testo: 'e controlla i link', immagini: 0 }];
    const VIVO = { type: 'RunStarted', input: { consegna: 'Controlla i test' }, _sequenza: 1 };
    const riga = (page, id) => banner(page).locator(`.talos-attesa__riga[data-id="${id}"]`);

    test(`CODA-SCHERMO-08 — «Modifica» in posto: la coda che cambia non tocca il campo, Esc non ferma il giro, Salva cambia il testo (${modo})`, async ({ page }, testInfo) => {
      const s = await serverDellaCoda(page, DUE());
      const ferme = [];
      await page.route('**/api/v1/sessions/coda-proof-*/stop', (route) => { ferme.push(1); return route.fulfill({ contentType: 'application/json', body: INVOLUCRO({ ok: true }) }); });
      await apri(page, `modifica-${modo}`);
      await eventi(page, [VIVO, s.evento()]);
      await riga(page, 'q-1').hover();
      await riga(page, 'q-1').getByRole('button', { name: 'Modifica' }).click();
      const campo = page.getByRole('textbox', { name: 'Modifica il messaggio' });
      await expect(campo).toBeFocused();
      await expect(campo).toHaveValue(VOCE.testo);
      await expect(riga(page, 'q-1')).toContainText('TALOS aspetta che tu salvi');
      await fotografa(page, testInfo.outputPath(`8-modifica-${modo}.png`));
      await campo.fill('aggiorna anche il CHANGELOG');
      s.revisione += 1;
      s.voci = [...s.voci, { id: 'q-3', testo: 'poi il sito', immagini: 0 }];
      await eventi(page, [s.evento()]);
      await expect(banner(page).locator('.talos-attesa__riga')).toHaveCount(3);
      await expect(campo).toBeFocused();
      await expect(campo).toHaveValue('aggiorna anche il CHANGELOG');
      await page.keyboard.press('Escape');
      await expect(campo).toHaveCount(0);
      await expect(riga(page, 'q-1').getByRole('button', { name: 'Modifica' })).toBeFocused();
      expect(ferme, 'Esc nell’editor annulla e basta').toEqual([]);
      await page.keyboard.press('Enter');
      await campo.fill('aggiorna il CHANGELOG');
      await page.getByRole('button', { name: 'Salva', exact: true }).click();
      await expect(riga(page, 'q-1').locator('.talos-attesa__testo')).toHaveText('aggiorna il CHANGELOG');
      expect(s.chiamate.map((x) => x.azione)).toEqual(['apri', 'annulla', 'apri', 'salva']);
    });

    test(`CODA-SCHERMO-09 — letto mentre lo si corregge: il testo nuovo va nel compositore, sotto quello che c’è (${modo})`, async ({ page }) => {
      const s = await serverDellaCoda(page, DUE());
      await apri(page, `letto-${modo}`);
      await eventi(page, [VIVO, s.evento()]);
      await page.locator('#composerInput').fill('una bozza mia');
      await riga(page, 'q-1').hover();
      await riga(page, 'q-1').getByRole('button', { name: 'Modifica' }).click();
      await page.getByRole('textbox', { name: 'Modifica il messaggio' }).fill('testo nuovo');
      s.letto = true;
      s.voci = s.voci.slice(1);
      await page.getByRole('button', { name: 'Salva', exact: true }).click();
      await expect(page.locator('#composerInput')).toHaveValue(/^una bozza mia\s+testo nuovo\s*$/);
      await expect(page.getByText('Il messaggio non è più in attesa')).toBeVisible();
      await expect(banner(page).locator('.talos-attesa__riga')).toHaveCount(1);
    });

    test(`CODA-SCHERMO-10 — si sposta coi tasti, con Alt+↑ e trascinando la maniglia (${modo})`, async ({ page }) => {
      const s = await serverDellaCoda(page, DUE());
      await apri(page, `sposta-${modo}`);
      await eventi(page, [VIVO, s.evento()]);
      const ordine = () => banner(page).locator('.talos-attesa__riga').evaluateAll((r) => r.map((n) => n.dataset.id).join(' '));
      await riga(page, 'q-1').hover();
      await expect(riga(page, 'q-1').getByRole('button', { name: 'Sposta su' })).toBeDisabled();
      await riga(page, 'q-1').getByRole('button', { name: 'Sposta giù' }).click();
      await expect.poll(ordine).toBe('q-2 q-1');
      await expect(riga(page, 'q-1').getByRole('button', { name: 'Modifica' }), 'in fondo la freccia è spenta').toBeFocused();
      await page.keyboard.press('Alt+ArrowUp');
      await expect.poll(ordine).toBe('q-1 q-2');
      await riga(page, 'q-2').hover();
      await riga(page, 'q-2').locator('.talos-attesa__maniglia').dragTo(riga(page, 'q-1'));
      await expect.poll(ordine).toBe('q-2 q-1');
      expect(s.chiamate.map((x) => x.ids.join(' '))).toEqual(['q-2 q-1', 'q-1 q-2', 'q-2 q-1']);
    });

    test(`CODA-SCHERMO-11 — server senza \`revisione\`: né Modifica né Sposta; «Invia ora» a giro vivo non mostra avvisi (${modo})`, async ({ page }) => {
      await serverDellaCoda(page, DUE());
      await apri(page, `vecchio-${modo}`);
      await eventi(page, [VIVO, coda(DUE())]);
      await riga(page, 'q-1').hover();
      await expect(riga(page, 'q-1').getByRole('button', { name: 'Togli' })).toBeVisible();
      for (const nome of ['Modifica', 'Sposta su', 'Sposta giù']) await expect(riga(page, 'q-1').getByRole('button', { name: nome })).toHaveCount(0);
      await riga(page, 'q-1').locator('.talos-attesa__ora').click();
      await expect(page.getByText('Reindirizzamento richiesto')).toHaveCount(0);
    });

    test(`CODA-SCHERMO-12 — una domanda aperta non ferma TALOS: nota sotto la carta, risposta ancora possibile, risposta in ritardo mai a schermo (${modo})`, async ({ page }, testInfo) => {
      await apri(page, `domanda-${modo}`);
      await eventi(page, [
        VIVO,
        { type: 'UserQuestionRequested', requestId: 'req-316', questions: [{ id: 'strada', question: 'Quale strada prendo?', options: [{ label: 'Veloce' }, { label: 'Completa' }] }], _sequenza: 2 },
        { ...coda([VOCE]), value: { voci: [VOCE], inPausa: false, aspettaLaCarta: 'mcp' } },
      ]);
      await expect(banner(page).locator('.talos-attesa__testa')).toContainText('Rispondi prima alla domanda: TALOS legge il messaggio appena finisce il passo in corso.');
      await eventi(page, [{ type: 'QueuedMessageDelivered', codaId: VOCE.id, testo: VOCE.testo, carteAperte: [{ requestId: 'req-316', tipo: 'domanda' }], _sequenza: 3 }, coda([])]);
      const carta = page.locator('#userQuestionDock [data-c="UserQuestionCard"][data-request-id="req-316"]');
      const nota = page.getByText('TALOS ha letto il tuo messaggio. Puoi ancora rispondere alla domanda.');
      await expect(nota).toBeVisible();
      await expect(banner(page)).toBeHidden();
      await expect(carta.getByRole('radio', { name: 'Veloce' })).toBeEnabled();
      const [sotto, sopra] = [await nota.boundingBox(), await carta.locator('fieldset').first().boundingBox()];
      expect(sotto.y, 'la nota sta sotto la domanda').toBeGreaterThan(sopra.y + sopra.height - 1);
      await fotografa(page, testInfo.outputPath(`12-domanda-aperta-${modo}.png`));
      await eventi(page, [
        { type: 'UserQuestionResolved', requestId: 'req-316', status: 'answered', answers: { strada: 'Veloce' }, _sequenza: 4 },
        { type: 'QueuedMessageDelivered', codaId: 't-316', origine: 'risposta-domanda', requestId: 'req-316', testo: 'testo scritto per il modello', _sequenza: 5 },
      ]);
      await expect(nota).toHaveCount(0);
      await expect(page.getByText('testo scritto per il modello')).toHaveCount(0);
      await expect(page.locator('#conversation [data-c="UserQuestionCard"][data-request-id="req-316"]')).toContainText('Veloce');
    });

    test(`CODA-SCHERMO-13 — un permesso aperto non ferma TALOS: nota sotto la carta, restano il sì per una volta e il no, risposta in ritardo mai a schermo (${modo})`, async ({ page }, testInfo) => {
      await apri(page, `permesso-${modo}`);
      await eventi(page, [
        VIVO,
        { type: 'ApprovalRequested', requestId: 'req-316p', azione: { tipo: 'shell', comando: 'npm test' }, _sequenza: 2 },
        coda([VOCE]),
      ]);
      const carta = page.locator('.real-approval-card[data-request-id="req-316p"]');
      await expect(carta.getByRole('button', { name: 'Per questa sessione' })).toBeVisible();
      await eventi(page, [{ type: 'QueuedMessageDelivered', codaId: VOCE.id, testo: VOCE.testo, carteAperte: [{ requestId: 'req-316p', tipo: 'permesso' }], _sequenza: 3 }, coda([])]);
      const nota = carta.getByText('TALOS ha letto il tuo messaggio. Il permesso aspetta ancora: il sì vale una volta, solo per questa azione.');
      await expect(nota).toBeVisible();
      await expect(banner(page)).toBeHidden();
      await expect(carta.locator('.talos-approval__foot button')).toHaveCount(2);
      await expect(carta.locator('[data-approva-una-volta]')).toBeEnabled();
      await expect(carta.locator('[data-nega]')).toBeEnabled();
      const [sotto, sopra] = [await nota.boundingBox(), await carta.locator('.talos-approval__foot').boundingBox()];
      expect(sotto.y, 'la nota sta sotto i pulsanti').toBeGreaterThan(sopra.y + sopra.height - 1);
      await fotografa(page, testInfo.outputPath(`13-permesso-aperto-${modo}.png`));
      await eventi(page, [
        { type: 'ApprovalResolved', requestId: 'req-316p', approvato: true, tardiva: true, _sequenza: 4 },
        { type: 'QueuedMessageDelivered', codaId: 'p-316', origine: 'risposta-permesso', requestId: 'req-316p', testo: 'testo scritto per il modello', _sequenza: 5 },
      ]);
      await expect(nota).toHaveCount(0);
      await expect(carta.locator('.talos-approval__esito')).toBeVisible();
      await expect(page.getByText('testo scritto per il modello')).toHaveCount(0);
    });
  });
}
