import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as browser from '../../src/components/browser.js';

/*
 * ⛔ 0.2.7, cura di sicurezza (giudice 10/12 17:36) — IL SEGNO «L'HA SCRITTO LA PERSONA» VIAGGIA SOLO DALLA BARRA DELL'INDIRIZZO.
 *   Il server (`src/browser-frame.mjs`) di serie sonda solo indirizzi pubblici; la regola larga (rete di casa, localhost:3000) la
 *   apre `&locale=1`, e quel segno lo manda solo una scheda viva nata da un indirizzo scritto a mano. Una lettura dell'agente, un
 *   collegamento della chat, la riapertura automatica nel pilotato, la navigazione dentro una pagina proxata: mai.
 *   E una lettura che `naviga` ha rifiutato non fa partire né la sonda né la cornice.
 * Il comportamento vive in funzioni pure di `components/browser.js` (provate qui per davvero); il cablaggio dentro `legacy/app.js`
 *   e `creaBrowser`, che vogliono tutto il DOM, si tiene fermo sul sorgente, come `browser-torna-alla-pagina.test.mjs`.
 */

const togliCommenti = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
/** Come `assert.match`, ma senza ristampare un sorgente di un milione di caratteri quando manca. */
const trova = (sorgente, re, msg) => assert.ok(re.test(sorgente), `${msg || 'manca nel sorgente'} — ${re}`);
const BROWSER = togliCommenti(readFileSync(new URL('../../src/components/browser.js', import.meta.url), 'utf8'));
const APP = togliCommenti(readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8'));

test('SEGNO-ROTTA: la barra dell\'indirizzo manda `&locale=1`; letture, collegamenti e schede senza il segno no', () => {
  assert.equal(typeof browser.rottaSonda, 'function');
  const base = '/api/v1/browser/incorniciabile?url=http%3A%2F%2F192.168.1.1%2F';
  assert.equal(browser.rottaSonda({ id: 'lettura-1', url: 'http://192.168.1.1/' }), base, 'una lettura dell\'agente');
  assert.equal(browser.rottaSonda({ id: 'lettura-1', tipo: 'lettura', origine: 'agente', url: 'http://192.168.1.1/', scrittaAMano: true }), base, 'una lettura non porta il segno nemmeno se qualcuno ce lo scrive');
  assert.equal(browser.rottaSonda({ id: 'viva-1', tipo: 'viva', origine: 'tu', url: 'http://192.168.1.1/' }), base, 'una viva aperta da un collegamento');
  assert.equal(browser.rottaSonda({ id: 'viva-1', tipo: 'viva', origine: 'tu', url: 'http://192.168.1.1/', scrittaAMano: 'si' }), base, 'solo `true` è il segno');
  assert.equal(browser.rottaSonda({ id: 'viva-1', tipo: 'viva', origine: 'tu', url: 'http://192.168.1.1/', scrittaAMano: true }), `${base}&locale=1`);
});

test('SEGNO-LETTURA: una lettura che `naviga` ha rifiutato si riconosce dal suo esito', () => {
  assert.equal(typeof browser.letturaRifiutata, 'function');
  assert.equal(browser.letturaRifiutata('blocked: TALOS_WEB_URL_BLOCKED:address'), true);
  assert.equal(browser.letturaRifiutata('blocked: TALOS_WEB_ADDRESS_NOT_PUBLIC'), true);
  assert.equal(browser.letturaRifiutata('naviga failed [DENIED]: the person said no'), true);
  assert.equal(browser.letturaRifiutata(''), true);
  assert.equal(browser.letturaRifiutata(undefined), true);
  assert.equal(browser.letturaRifiutata('testo HTTP 200 · https://esempio.org/'), true, 'l\'intestazione vale solo in testa');
  assert.equal(browser.letturaRifiutata('HTTP 200 · https://esempio.org/\n<html>'), false);
  assert.equal(browser.letturaRifiutata('HTTP 404 · https://esempio.org/x\nNot found'), false, 'un 404 letto è una lettura vera');
});

test('SEGNO-CORNICE: senza il segno una pagina interna non va nella cornice, nemmeno con incorniciabile:true', () => {
  assert.equal(typeof browser.corniceAmmessa, 'function');
  const interni = ['http://192.168.1.1/', 'http://10.0.0.8/', 'http://127.0.0.1:8080/', 'http://169.254.169.254/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/',
    'http://[fd00::1]/', 'http://localhost:3000/', 'http://nas.local/', 'http://router/', 'http://172.20.0.1/', 'http://100.64.0.1/', 'http://0.0.0.0/'];
  for (const url of interni) {
    assert.equal(browser.corniceAmmessa({ tipo: 'viva', origine: 'tu', url, incorniciabile: true }), false, `${url} senza segno`);
    assert.equal(browser.corniceAmmessa({ id: 'lettura-1', url, incorniciabile: true }), false, `${url} lettura`);
    assert.equal(browser.corniceAmmessa({ tipo: 'viva', origine: 'tu', url, incorniciabile: true, scrittaAMano: true }), true, `${url} scritto a mano`);
  }
  for (const url of ['https://esempio.org/', 'https://8.8.8.8/', 'https://[2606:4700::1111]/', 'http://172.32.0.1/']) {
    assert.equal(browser.corniceAmmessa({ tipo: 'viva', origine: 'tu', url }), true, `${url} è pubblico`);
  }
  assert.equal(browser.corniceAmmessa({ tipo: 'viva', origine: 'tu', url: 'non è un indirizzo' }), false);
  assert.equal(browser.corniceAmmessa(null), false);
});

test('SEGNO-CABLAGGIO (barra): solo l\'Invio del campo indirizzo apre col segno', () => {
  const invio = /if \(u\) \{ azioni\.apri\?\.\(u, null, \{ scrittaAMano: true \}\);/;
  trova(BROWSER, invio, 'la barra dell\'indirizzo apre col segno');
  const conSegno = BROWSER.match(/scrittaAMano: true/g) || [];
  assert.equal(conSegno.length, 1, 'nessun\'altra apertura del pannello (letture, pilotato, server locali, pagina proxata) porta il segno');
});

test('SEGNO-CABLAGGIO (app): la sonda usa la rotta col segno della scheda, le aperture lo passano solo dalla barra', () => {
  trova(APP, /apiGetBrowser\(rottaSonda\(voce\), volo\.controller\.signal\)/, 'la domanda al server passa da `rottaSonda`');
  assert.ok(!/incorniciabile\?url=/.test(APP), 'nessuna rotta della sonda composta a mano in app.js');
  trova(APP, /apri: \(url, _id, opzioni\) => \{\s*apriPaginaVivaBrowser\(url, null, \{ scrittaAMano: opzioni\?\.scrittaAMano === true \}\)/, '`apri` del pannello passa il segno solo se la barra lo dà');
  const chiamate = APP.match(/(?<!function )apriPaginaVivaBrowser\([^)]*\)/g) || []; // le CHIAMATE, non la definizione
  const conSegno = chiamate.filter((c) => /scrittaAMano/.test(c));
  assert.equal(conSegno.length, 1, `una sola apertura col segno: ${conSegno.join(' | ')}`);
  /* il collegamento della chat (prova (a) del giudice) non porta il segno */
  trova(APP, /setView\('browser'\);\s*apriPaginaVivaBrowser\(indirizzo\)\.catch/, 'il clic su un collegamento della chat apre senza segno');
});

test('SEGNO-CABLAGGIO (scheda viva): il segno nasce con la scheda, si eredita solo riaprendo la stessa, e la cornice lo chiede', () => {
  trova(APP, /async function apriPaginaVivaBrowser\(url, idEsistente = null, \{ scrittaAMano = false \} = \{\}\)/);
  trova(APP, /const segno = idEsplicito \? gia\?\.scrittaAMano === true : scrittaAMano === true;/, 'riaprire la stessa scheda eredita; ogni altra apertura decide da sé');
  trova(APP, /if \(\(esito\?\.incorniciabile && corniceAmmessa\(voce\)\) \|\| voce\.proxata\)/, 'senza segno una pagina interna non va in cornice anche se la sonda dice sì');
});

test('SEGNO-CABLAGGIO (lettura): una lettura rifiutata non chiede la cornice e non si incornicia', () => {
  trova(APP, /pagine\.push\(\{ id, url, testo, quando: new Date\(\)\.toISOString\(\), rifiutata: letturaRifiutata\(testo\) \}\)/);
  trova(BROWSER, /function corniceDellaLettura\(s\) \{\s*if \(!s \|\| s\.tipo === 'viva' \|\| s\.rifiutata \|\| !s\.url/, 'nessuna domanda al server per una lettura rifiutata');
  trova(BROWSER, /const vuoleLettura = s && s\.tipo !== 'viva' && !s\.rifiutata && corniceAmmessa\(s\) &&/, 'nessuna cornice per una lettura rifiutata o interna');
  trova(BROWSER, /const vuoleIlPilotato = s && s\.tipo !== 'viva' && !s\.rifiutata && /, 'nessuna riapertura automatica nel pilotato per una lettura rifiutata');
  trova(APP, /if \(!pagina \|\| pagina\.rifiutata \|\| pagina\.incorniciabile !== undefined\) return;/, '`chiediCornice` non parte per una lettura rifiutata');
});
