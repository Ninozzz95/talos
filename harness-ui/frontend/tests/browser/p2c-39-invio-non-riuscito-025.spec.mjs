import { expect, test } from '@playwright/test';

import { avvisi, bancoBlocco, bolle, fermo, manda, scrivi } from './aiuto-p2c-025.mjs';

/*
 * P2-C della PC 0.2.5, riga 39 (decisione 411, note 11o e 11p del Tester). Server finto, ogni rotta intercettata.
 *  - 11o: la risposta di un blocco che non parte non lascia una bolla «mandata» né la nota d'errore: lo dice il blocco, una frase sola.
 *    Tolta dalla 0.2.5 (giudice v2584, D2 del Tester: lasciava un turno «TALOS» vuoto con l'anello che gira), rifatta nella 0.2.6:
 *    se ne va anche il turno di TALOS aperto dall'attesa di quell'invio, se è rimasto vuoto.
 *  - 11p: «Failed to fetch» non arriva più in chat (la frase è del dizionario), e lo stesso avviso «Invio non riuscito» non si impila.
 * La nota 11q (il ramo col titolo vecchio) è del server: `harness-ui/tests/ramo-nome-del-padre.test.mjs`.
 */

const turni = (page) => page.locator('#conversation > .talos-turn');
async function scegliSenzaRete(page) {
  const blocco = page.locator('#conversation .gu').first();
  await blocco.scrollIntoViewIfNeeded();
  await fermo(page);
  await blocco.locator('.gu-scelte button', { hasText: 'Continua' }).click();
  await expect.poll(() => page.messaggi.length).toBe(1);
  return blocco;
}

test.describe('riga 39 · 11o e 11p', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('P2C-11o la scelta di un blocco che non parte: niente bolla «mandata», niente nota d\'errore, niente turno TALOS vuoto', async ({ page }) => {
    await bancoBlocco(page);
    const primaBolle = await bolle(page).count();
    const primaTurni = await turni(page).count();
    const blocco = await scegliSenzaRete(page);
    await expect(blocco).toContainText('La tua scelta non è partita');
    await expect(avvisi(page, 'Invio non riuscito')).toHaveCount(1);
    await expect(bolle(page), 'la bolla della scelta non partita se ne va').toHaveCount(primaBolle);
    await expect(page.locator('#conversation')).not.toContainText('Invio non riuscito');
    await expect(turni(page), 'D2: nessun turno nuovo resta, né della persona né di TALOS').toHaveCount(primaTurni);
    await expect(page.locator('#conversation .talos-waiting')).toHaveCount(0);
    await expect(page.locator('#conversation .talos-message__head .talos-orb.working'), 'D2: nessun anello gira').toHaveCount(0);
    expect(page.errori).toEqual([]);
  });

  test('P2C-11o la scelta rifatta dopo il guasto parte una volta sola, col suo turno', async ({ page }) => {
    await bancoBlocco(page);
    const primaBolle = await bolle(page).count();
    const primaTurni = await turni(page).count();
    const blocco = await scegliSenzaRete(page);
    await expect(blocco).toContainText('La tua scelta non è partita');
    page.invio = 'ok'; // la rete torna: la persona rifà la stessa scelta dal blocco, non la scrive
    await fermo(page);
    await blocco.locator('.gu-scelte button', { hasText: 'Continua' }).click();
    await expect.poll(() => page.messaggi.length).toBe(2);
    expect(page.messaggi[1], 'parte la stessa scelta del blocco').toBe(page.messaggi[0]);
    await expect(bolle(page), 'una bolla sola, quella della scelta partita').toHaveCount(primaBolle + 1);
    await expect(turni(page), 'la bolla della scelta e il turno di TALOS che la aspetta').toHaveCount(primaTurni + 2);
    await expect(page.locator('#conversation')).not.toContainText('Invio non riuscito');
    expect(page.errori).toEqual([]);
  });

  test('P2C-11o dopo la scelta non partita, un giro partito altrove disegna la sua bolla (il segno dell\'attesa si spegne)', async ({ page }) => {
    await bancoBlocco(page);
    await scegliSenzaRete(page);
    await expect(page.locator('#conversation .gu').first()).toContainText('La tua scelta non è partita');
    const prima = await bolle(page).count();
    await manda(page, [{ type: 'RunStarted', runId: 'r-altrove', _sequenza: 500, input: { consegna: 'Mandata da un\'altra finestra', seguito: true }, contesto: { cartella: 'C:\\progetti\\AVM', modello: 'z-ai/glm-5.3-flash' } }]);
    await expect(bolle(page)).toHaveCount(prima + 1);
    await expect(bolle(page).last()).toContainText('Mandata da un\'altra finestra');
    expect(page.errori).toEqual([]);
  });

  /* il turno di TALOS dell'attesa se ne va solo se è quello aperto da questo invio, subito sotto la sua bolla, ed è rimasto vuoto */
  async function sceltaTrattenuta(page, mentreAspetta) {
    await bancoBlocco(page);
    let rilascia = () => {};
    page.trattieniInvio = new Promise((r) => { rilascia = r; });
    const primaTurni = await turni(page).count();
    const blocco = page.locator('#conversation .gu').first();
    await blocco.scrollIntoViewIfNeeded();
    await fermo(page);
    await blocco.locator('.gu-scelte button', { hasText: 'Continua' }).click();
    await expect.poll(() => page.messaggi.length).toBe(1);
    await page.evaluate(mentreAspetta);
    rilascia();
    await expect(blocco).toContainText('La tua scelta non è partita');
    return primaTurni;
  }
  test('P2C-11o il turno di TALOS che ha già qualcosa dentro resta', async ({ page }) => {
    const primaTurni = await sceltaTrattenuta(page, () => {
      const turno = document.querySelector('#conversation .talos-waiting').closest('.talos-turn');
      turno.dataset.provaTurno = 'scritto';
      const testo = document.createElement('div'); testo.className = 'assistant-copy'; testo.textContent = 'Già arrivato';
      turno.querySelector(':scope > .talos-message').append(testo);
    });
    await expect(page.locator('#conversation [data-prova-turno="scritto"]')).toHaveCount(1);
    await expect(turni(page)).toHaveCount(primaTurni + 1);
    expect(page.errori).toEqual([]);
  });
  test('P2C-11o un turno di TALOS che non sta subito sotto la bolla di questo invio non è suo e resta', async ({ page }) => {
    const primaTurni = await sceltaTrattenuta(page, () => {
      const turno = document.querySelector('#conversation .talos-waiting').closest('.talos-turn');
      turno.dataset.provaTurno = 'staccato';
      const inMezzo = document.createElement('div'); inMezzo.className = 'talos-turn'; inMezzo.dataset.provaTurno = 'in-mezzo';
      turno.before(inMezzo);
    });
    await expect(page.locator('#conversation [data-prova-turno="staccato"]')).toHaveCount(1);
    await expect(turni(page)).toHaveCount(primaTurni + 2);
    expect(page.errori).toEqual([]);
  });

  for (const tema of ['light', 'dark']) {
    test(`P2C-11o-FOTO blocco non partito (${tema})`, async ({ page }) => {
      test.skip(!process.env.TALOS_FOTO_DIR, 'solo su richiesta: TALOS_FOTO_DIR');
      await page.setViewportSize({ width: 1920, height: 1080 });
      await bancoBlocco(page, { tema });
      await scegliSenzaRete(page);
      await expect(avvisi(page, 'Invio non riuscito')).toHaveCount(1);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${process.env.TALOS_FOTO_DIR}/39-blocco-non-partito-${tema}.png` });
    });
  }

  test('P2C-11o al contrario: un messaggio SCRITTO che non parte resta in chat con la sua nota (la persona l\'ha scritto davvero)', async ({ page }) => {
    await bancoBlocco(page);
    const primaBolle = await bolle(page).count();
    await scrivi(page, 'Una domanda scritta da me');
    await expect.poll(() => page.messaggi.length).toBe(1);
    await expect(bolle(page)).toHaveCount(primaBolle + 1);
    await expect(page.locator('#conversation')).toContainText('Invio non riuscito');
    expect(page.errori).toEqual([]);
  });

  test('P2C-11p senza rete la chat dice la frase del dizionario, mai «Failed to fetch»; due invii falliti = un avviso solo', async ({ page }) => {
    await bancoBlocco(page);
    await scrivi(page, 'Primo tentativo');
    await expect.poll(() => page.messaggi.length).toBe(1);
    await expect(page.locator('#conversation')).toContainText('Il server non risponde');
    await scrivi(page, 'Secondo tentativo');
    await expect.poll(() => page.messaggi.length).toBe(2);
    await expect(page.locator('#conversation .talos-message--user')).toContainText(['Secondo tentativo']);
    await expect(page.locator('#conversation')).not.toContainText('Failed to fetch');
    await expect(avvisi(page, 'Invio non riuscito'), 'lo stesso avviso non si ripete').toHaveCount(1);
    await expect(avvisi(page, 'Invio non riuscito')).toContainText('Il server non risponde');
    expect(page.errori).toEqual([]);
  });

  test('P2C-11p l\'avviso «Invio non riuscito» se ne va quando un invio dopo arriva (2b del collaudo 4174)', async ({ page }) => {
    await bancoBlocco(page);
    await scrivi(page, 'Senza rete');
    await expect.poll(() => page.messaggi.length).toBe(1);
    await expect(avvisi(page, 'Invio non riuscito')).toHaveCount(1);
    page.invio = 'ok';
    await scrivi(page, 'Con la rete');
    await expect.poll(() => page.messaggi.length).toBe(2);
    await expect(avvisi(page, 'Invio non riuscito'), 'il guasto non è più vero: l\'avviso non resta a schermo').toHaveCount(0);
    expect(page.errori).toEqual([]);
  });

  test('P2C-11p al contrario: un invio che arriva non lascia note né avvisi d\'errore', async ({ page }) => {
    await bancoBlocco(page, { invio: 'ok' });
    await scrivi(page, 'Questa arriva');
    await expect.poll(() => page.messaggi.length).toBe(1);
    await expect(page.locator('#conversation')).toContainText('Questa arriva');
    await page.waitForTimeout(300);
    await expect(page.locator('#conversation')).not.toContainText('Invio non riuscito');
    await expect(avvisi(page, 'Invio non riuscito')).toHaveCount(0);
    expect(page.errori).toEqual([]);
  });
});

