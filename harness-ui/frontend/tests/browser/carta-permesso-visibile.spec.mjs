import { test, expect } from '@playwright/test';

/*
 * A permission card that waits for the person must be SEEN before it is answered. Measured before the cure (1280x720, chat reopened):
 * the pinned question covered the head of the card, 118 px of 309 visible at 100%, 36 of 293 at 150%, 0 at 200% and no button at all.
 * While a card waits: the card is whole under the pinned question when both fit; when they do not, the question goes back into the flow;
 * a card taller than the view starts from its head and its buttons are reached by scrolling and by Tab, never covered (WCAG 2.2 SC 2.4.11).
 * A person who scrolled up to read is never moved. Once answered, reserve, half-page tail and pinned question are those of always.
 * Fake events and the test server of playwright.config.mjs only, never the 4174. Every write is stopped.
 */
const CONFINE = { type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null };
const VISTE = [['100', 1280, 720, 1], ['125', 1024, 576, 1.25], ['150', 853, 480, 1.5], ['200', 640, 360, 2]];
const CORTA = 'Installa le dipendenze del progetto.';
const LUNGA = Array.from({ length: 9 }, (_, i) => `Riga ${i + 1} della richiesta: controlla i pacchetti, prepara il giro e poi scrivi il riassunto per il gruppo.`).join('\n');
const TESTO = (n) => Array.from({ length: n }, (_, i) => `Paragrafo ${i + 1}: prima di toccare i file guardo la cartella e leggo le note del progetto.`).join('\n\n');
const PERMESSO = (id, comando = 'npm install --save-exact esbuild@0.28.2') => ({ type: 'ApprovalRequested', requestId: id, azione: { tipo: 'shell', toolCallId: `call-${id}`, comando } });
/** Two finished turns, then the turn that asks: the pinned question of the card is the third one. */
function storia(domanda) {
  const eventi = [];
  for (const [i, consegna] of ['Leggi il progetto.', 'Riassumi le note.', domanda].entries()) {
    eventi.push({ type: 'RunStarted', runId: `run-${i}`, input: { consegna, seguito: i > 0 } });
    eventi.push({ type: 'TextMessageStart', messageId: `m${i}`, role: 'assistant' }, { type: 'TextMessageContent', messageId: `m${i}`, delta: TESTO(i === 2 ? 8 : 5) }, { type: 'TextMessageEnd', messageId: `m${i}` });
    if (i < 2) eventi.push({ type: 'RunFinished', runId: `run-${i}`, result: { ok: true } });
  }
  return eventi;
}
const numerati = (eventi) => eventi.map((e, i) => ({ ...e, _sequenza: i + 1 }));

async function apri(page, eventi, { sessione = 'carta-visibile', tema = 'light', lingua = 'it' } = {}) {
  await page.addInitScript(({ colorMode, uiLanguage }) => {
    localStorage.setItem('talos.harness.desktop.settings.v1', JSON.stringify({ appearance: { colorMode, uiLanguage } }));
  }, { colorMode: tema, uiLanguage: lingua });
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.fallback() : r.abort()));
  await page.route(`**/api/v1/sessions/${sessione}/events*`, (r) => r.fulfill({ contentType: 'text/event-stream',
    body: `retry: 3600000\n${[...numerati(eventi), CONFINE].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')}` }));
  await page.route(`**/api/v1/sessions/${sessione}/children`, (r) => r.fulfill({ json: { ok: true, data: { figli: [] } } }));
  await page.route(`**/api/v1/sessions/${sessione}/tree*`, (r) => r.fulfill({ json: { ok: true, data: { voci: [] } } }));
  await page.goto('/');
  await page.locator('#talosAvvio').waitFor({ state: 'detached', timeout: 10_000 });
  await page.waitForFunction(() => window.__talosHarnessUiRuntime);
  await page.evaluate((s) => window.__talosHarnessUiRuntime.passaASessione(s, 'workspace', 'Carta visibile', 'z-ai/glm-5.3-flash', { conclusa: false }), sessione);
  await page.waitForFunction(() => window.__talosHarnessUiRuntime.realSessionState.inRigiocata === false
    && !document.querySelector('#conversation').classList.contains('is-restoring'));
  // The finite stream of this bench ends at once, so the page says «Collegato di nuovo» in a floating notice that would lie over the
  // sample points. It is not what is measured here: it is closed as a person would. If it stays, the measures below go red.
  await page.getByRole('button', { name: 'Chiudi messaggio collegato di nuovo' }).first().click({ timeout: 3000 }).catch(() => {});
  await ferma(page);
}
const manda = (page, eventi) => page.evaluate((lista) => {
  const rt = window.__talosHarnessUiRuntime;
  lista.forEach((e) => rt.handleRealEvent(e, rt.realSessionState.generation));
}, eventi);
/** The view is still: same scroll position and same height for twelve frames in a row. */
const ferma = (page) => page.evaluate(() => new Promise((fatto) => {
  const sc = document.querySelector('.talos-conversation'); let prima = ''; let uguali = 0;
  const giro = () => { const ora = `${sc.scrollTop}|${sc.scrollHeight}|${sc.clientHeight}`; uguali = ora === prima ? uguali + 1 : 0; prima = ora; if (uguali >= 12) fatto(); else requestAnimationFrame(giro); };
  requestAnimationFrame(giro);
}));
/** What the eye gets: rows of the card painted by the card itself (a pixel row every 2, on its left edge), and the state around it. */
const guarda = (page, indice = 0) => page.evaluate((n) => {
  const sc = document.querySelector('.talos-conversation'); const vista = sc.getBoundingClientRect();
  const carta = [...document.querySelectorAll('#conversation .talos-approval')][n]; const r = carta.getBoundingClientRect();
  const suo = (x, y) => { if (y < vista.top || y >= vista.top + sc.clientHeight) return false; const el = document.elementFromPoint(x, y); return Boolean(el && carta.contains(el)); };
  let viste = 0; let righe = 0;
  for (let y = Math.ceil(r.top) + 1; y < r.bottom - 1; y += 2) { righe += 1; if (suo(r.left + 24, y) && suo(r.right - 24, y)) viste += 1; }
  const testa = carta.querySelector('.talos-approval__head').getBoundingClientRect();
  const bottoni = [...carta.querySelectorAll('.talos-approval__foot button')].filter((b) => b.getClientRects().length).map((b) => { const q = b.getBoundingClientRect(); return suo((q.left + q.right) / 2, (q.top + q.bottom) / 2); });
  const corrente = document.querySelector('#conversation [data-domanda-corrente]');
  return { visibili: Math.round((viste / righe) * r.height), alta: Math.round(r.height), vista: sc.clientHeight, top: Math.round(sc.scrollTop), massimo: sc.scrollHeight - sc.clientHeight,
    testa: suo(testa.left + 12, testa.top + 3) && suo(testa.left + 12, testa.bottom - 3), daCima: Math.round(r.top - vista.top), bottoni, segue: sc.dataset.segue ?? null,
    riserva: getComputedStyle(sc).getPropertyValue('--stream-follow-space').trim(), domanda: corrente ? getComputedStyle(corrente).position : null,
    lunga: corrente?.dataset.domandaLunga ?? null, imbottitura: sc.style.scrollPaddingTop };
}, indice);

/** The list of the waiting requests above the composer: how tall it is and what a person finds in it (only what is drawn). */
const barraDelleRichieste = (page) => page.evaluate(() => {
  const nodo = document.querySelector('.talos-approvazioni'); const disegnato = (el) => el.getClientRects().length > 0;
  return { alta: Math.round(nodo.getBoundingClientRect().height), frase: nodo.querySelector('.talos-queue__text')?.textContent ?? null,
    righe: [...nodo.querySelectorAll('li')].filter(disegnato).length, pulsanti: [...nodo.querySelectorAll('button')].filter(disegnato).map((b) => b.textContent) };
});

/** The rule of the cure on a measured view: whole when it can be, else from the head; never a covered head. */
function eVista(m, dove) {
  expect(m.testa, `${dove}: the head of the card is not covered ${JSON.stringify(m)}`).toBe(true);
  if (m.alta <= m.vista) {
    expect(m.visibili, `${dove}: the card is whole ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(m.alta - 4);
    expect(m.bottoni.every(Boolean), `${dove}: every button is in view ${JSON.stringify(m)}`).toBe(true);
  } else {
    expect(m.daCima, `${dove}: a tall card starts from its head ${JSON.stringify(m)}`).toBeLessThanOrEqual(24);
    expect(m.visibili, `${dove}: it fills the view ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(m.vista - 40);
  }
}
const foto = async (page, nome) => { if (process.env.TALOS_FOTO_CARTA) await page.screenshot({ path: `${process.env.TALOS_FOTO_CARTA}/${nome}.png` }); };
const annota = (nome, m) => console.log(`[misura] ${nome} visibili ${m.visibili}/${m.alta} vista ${m.vista} testa ${m.testa} bottoni ${m.bottoni.filter(Boolean).length}/${m.bottoni.length} domanda ${m.domanda} riserva ${m.riserva}`);

for (const [scala, width, height, deviceScaleFactor] of VISTE) {
  test.describe(`${scala}%`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce' });
    for (const [nomeDomanda, domanda] of [['corta', CORTA], ['lunga', LUNGA]]) {
      test(`CARTA-VISIBILE-01 ${scala}% ${nomeDomanda}: a card that arrives while the chat is open is seen, and every button is reached`, async ({ page }) => {
        await apri(page, storia(domanda));
        await manda(page, [{ ...PERMESSO('viva'), _sequenza: 500 }]);
        await ferma(page);
        const m = await guarda(page); annota(`arrivo ${scala} ${nomeDomanda}`, m);
        eVista(m, 'arrival');
        await tuttiIBottoni(page);
      });
      test(`CARTA-VISIBILE-02 ${scala}% ${nomeDomanda}: the chat reopened with the card waiting shows the card`, async ({ page }) => {
        await apri(page, [...storia(domanda), PERMESSO('riaperta')]);
        const m = await guarda(page); annota(`riapertura ${scala} ${nomeDomanda}`, m);
        eVista(m, 'reopened');
        await page.waitForTimeout(500); // the last replica of the restore guard is at 250 ms
        eVista(await guarda(page), 'reopened, later');
        await tuttiIBottoni(page);
      });
    }

    test(`CARTA-VISIBILE-03 ${scala}%: with two cards waiting the first one is seen, then the second`, async ({ page }) => {
      await apri(page, storia(CORTA));
      await manda(page, [{ ...PERMESSO('prima'), _sequenza: 500 }, { ...PERMESSO('seconda', 'npm run build'), _sequenza: 501 }]);
      await ferma(page);
      const m = await guarda(page, 0); const barra = await barraDelleRichieste(page); annota(`due carte ${scala} barra ${JSON.stringify(barra)}`, m);
      eVista(m, 'first card');
      // The list is whole where the card has room next to it (100 and 125%); where it has not, it is one row with one «Vedi».
      expect(barra.frase).toBe('2 richieste in attesa');
      expect([barra.righe, barra.pulsanti]).toEqual(Number(scala) < 150 ? [2, ['Vedi', 'Vedi']] : [0, ['Vedi']]);
      await manda(page, [{ type: 'ApprovalResolved', requestId: 'prima', approvato: true, _sequenza: 502 }]);
      await ferma(page);
      eVista(await guarda(page, 1), 'second card');
    });

    test(`CARTA-VISIBILE-07 ${scala}%: from far away, «Vedi» of the list goes to the first request`, async ({ page }) => {
      await apri(page, storia(CORTA));
      await manda(page, [{ ...PERMESSO('prima'), _sequenza: 500 }, { ...PERMESSO('seconda', 'npm run build'), _sequenza: 501 }]);
      await ferma(page);
      await page.mouse.move(width / 2, (await guarda(page, 0)).vista / 2 + 60); await page.mouse.wheel(0, -6000); await ferma(page);
      expect((await guarda(page, 0)).visibili, 'far from the card').toBe(0);
      await page.locator('.talos-approvazioni').getByRole('button', { name: 'Vedi' }).first().click(); await ferma(page);
      const m = await guarda(page, 0); annota(`dopo Vedi ${scala} daCima ${m.daCima} barra ${JSON.stringify(await barraDelleRichieste(page))}`, m);
      // The strip «back to the bottom» takes its 48 px while the reader is away from the end. A card that fits is centred, as before the
      // cure (a few px of its edge may be out); one that does not fit fills the view from its head.
      if (m.alta <= m.vista) expect(m.visibili).toBeGreaterThanOrEqual(m.alta * 0.9);
      else { expect(m.visibili).toBeGreaterThanOrEqual(m.vista - 4); expect(Math.abs(m.daCima)).toBeLessThanOrEqual(2); }
    });

    test(`CARTA-VISIBILE-04 ${scala}%: a person who scrolled up to read is not moved`, async ({ page }) => {
      await apri(page, storia(CORTA));
      await page.locator('.talos-conversation:not(.talos-conversation--empty)').hover();
      await page.mouse.wheel(0, -500);
      await ferma(page);
      const prima = await page.evaluate(() => { const sc = document.querySelector('.talos-conversation'); return { top: sc.scrollTop, segue: sc.dataset.segue }; });
      expect(prima.segue).toBe('no');
      await manda(page, [{ ...PERMESSO('lontana'), _sequenza: 500 }]);
      await ferma(page);
      expect(await page.evaluate(() => document.querySelector('.talos-conversation').scrollTop)).toBe(prima.top);
    });

    test(`CARTA-VISIBILE-05 ${scala}%: once answered, reserve, tail and pinned question are those of a chat that never had to wait`, async ({ page }) => {
      const dopo = [{ type: 'TextMessageStart', messageId: 'fine', role: 'assistant', _sequenza: 502 }, { type: 'TextMessageContent', messageId: 'fine', delta: TESTO(6), _sequenza: 503 }];
      await apri(page, storia(LUNGA));
      await manda(page, [{ ...PERMESSO('risposta'), _sequenza: 500 }]);
      await ferma(page);
      expect((await guarda(page)).riserva, 'no empty space under a card that waits').toBe('0px');
      await manda(page, [{ type: 'ApprovalResolved', requestId: 'risposta', approvato: true, _sequenza: 501 }, ...dopo]);
      await ferma(page);
      const misura = () => page.evaluate(() => {
        const sc = document.querySelector('.talos-conversation'); const vista = sc.getBoundingClientRect(); const corrente = document.querySelector('#conversation [data-domanda-corrente]');
        const coda = [...document.querySelectorAll('#conversation .assistant-copy')].at(-1).getBoundingClientRect().bottom - vista.top;
        return { riserva: getComputedStyle(sc).getPropertyValue('--stream-follow-space').trim(), meta: Math.ceil(sc.clientHeight / 2), coda, posizione: corrente && getComputedStyle(corrente).position,
          lunga: corrente?.dataset.domandaLunga, imbottitura: parseFloat(sc.style.scrollPaddingTop) || 0, testo: corrente?.textContent.includes('Riga 1 della richiesta') };
      });
      const m = await misura();
      /* the same story and the same last text in a chat that never had a card */
      await apri(page, storia(LUNGA), { sessione: 'mai-aspettato' });
      await manda(page, dopo);
      await ferma(page);
      const mai = await misura();
      const confronto = `after the card ${JSON.stringify(m)} never a card ${JSON.stringify(mai)}`; console.log(`[misura] 05 ${scala} ${confronto}`);
      expect(m.riserva, 'the half-page reserve is back').toBe(`${m.meta}px`);
      expect({ ...m, coda: 0, imbottitura: 0 }, confronto).toEqual({ ...mai, coda: 0, imbottitura: 0 });
      expect(Math.abs(m.coda - mai.coda), `the tail: ${confronto}`).toBeLessThanOrEqual(2);
      expect(Math.abs(m.imbottitura - mai.imbottitura), `the room for the focus: ${confronto}`).toBeLessThanOrEqual(2);
      expect(m, 'the question of the turn is pinned again').toMatchObject({ posizione: 'sticky', lunga: 'si', testo: true });
      expect(m.imbottitura, 'and so is the room kept for what takes the focus').toBeGreaterThan(20);
    });
  });
}

/** From the composer backwards or forwards, with the keyboard only: every button of the card takes the focus and none is covered. */
async function tuttiIBottoni(page) {
  const quanti = await page.locator('#conversation .talos-approval .talos-approval__foot button:visible').count();
  expect(quanti).toBeGreaterThan(1);
  await page.locator('#conversation .talos-approval .talos-approval__foot button:visible').first().evaluate((b) => b.focus());
  for (let i = 0; i < quanti; i += 1) {
    await ferma(page);
    const m = await page.evaluate(() => {
      const el = document.activeElement; const r = el.getBoundingClientRect(); const sc = document.querySelector('.talos-conversation'); const v = sc.getBoundingClientRect();
      const punti = [[r.left + 6, r.top + 4], [r.right - 6, r.top + 4], [r.left + 6, r.bottom - 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
      return { piede: Boolean(el.closest('.talos-approval__foot')), nome: el.textContent.trim(), dentro: r.top >= v.top - 1 && r.bottom <= v.top + sc.clientHeight + 1, scoperto: punti.every(([x, y]) => el.contains(document.elementFromPoint(x, y))) };
    });
    expect(m, `button ${i + 1} of ${quanti} with the focus`).toMatchObject({ piede: true, dentro: true, scoperto: true });
    await page.keyboard.press('Tab');
  }
}

test.describe('tall card', () => {
  test.use({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  test('CARTA-VISIBILE-06: whoever goes down to the buttons of a card taller than the view stays there', async ({ page }) => {
    await apri(page, storia(CORTA));
    await manda(page, [{ ...PERMESSO('alta', Array.from({ length: 24 }, (_, i) => `npm run passo-${i + 1}`).join('\n')), _sequenza: 500 }]);
    await ferma(page);
    const m = await guarda(page); annota('alta 200', m);
    expect(m.alta).toBeGreaterThan(m.vista);
    eVista(m, 'tall');
    await page.locator('.talos-conversation:not(.talos-conversation--empty)').hover({ position: { x: 20, y: 60 } });
    for (let i = 0; i < 12; i += 1) await page.mouse.wheel(0, 200);
    await ferma(page);
    const sotto = await guarda(page);
    expect(sotto.top).toBeGreaterThan(m.top);
    expect(sotto.bottoni.some(Boolean), JSON.stringify(sotto)).toBe(true);
    await manda(page, [{ type: 'CUSTOM', name: 'talos.nota-di-prova', value: null, _sequenza: 501 }]);
    await page.setViewportSize({ width: 640, height: 352 }); // the view changes: the reader is not pulled back to the head
    await ferma(page);
    expect((await guarda(page)).top).toBeGreaterThan(m.top + 40);
  });
});

for (const tema of ['light', 'dark']) for (const [scala, width, height, deviceScaleFactor] of VISTE) {
  test.describe(`photos ${tema} ${scala}`, () => {
    test.skip(!process.env.TALOS_FOTO_CARTA, 'only with TALOS_FOTO_CARTA=<folder>');
    test.use({ viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce', colorScheme: tema });
    test('CARTA-VISIBILE-FOTO', async ({ page }) => {
      await apri(page, [...storia(CORTA), PERMESSO('foto')], { tema });
      await page.waitForTimeout(400);
      annota(`foto riapertura ${tema} ${scala}`, await guarda(page));
      await foto(page, `riapertura-${tema}-${scala}`);
    });
    test('CARTA-VISIBILE-FOTO-ARRIVO', async ({ page }) => {
      await apri(page, storia(CORTA), { tema });
      await manda(page, [{ ...PERMESSO('foto'), _sequenza: 500 }]);
      await ferma(page);
      annota(`foto arrivo ${tema} ${scala}`, await guarda(page));
      await foto(page, `arrivo-${tema}-${scala}`);
    });
    test('CARTA-VISIBILE-FOTO-DUE', async ({ page }) => {
      await apri(page, storia(CORTA), { tema });
      await manda(page, [{ ...PERMESSO('prima'), _sequenza: 500 }, { ...PERMESSO('seconda', 'npm run build'), _sequenza: 501 }]);
      await ferma(page);
      annota(`foto due ${tema} ${scala}`, await guarda(page));
      await foto(page, `due-${tema}-${scala}`);
    });
  });
}
