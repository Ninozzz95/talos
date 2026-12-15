/*
 * SEG-FE — le proposte di seguito nella finestra (riga 238, 0.2.7): la seconda lettura del testo non fidato dell'evento, i pulsanti
 * (solo testo, la grammatica delle scelte dei blocchi), lo stato condiviso dell'interruttore e la riga di Impostazioni → Chat, spenta di
 * serie, che scrive lo stato SOLO dalla risposta del server. I moduli si importano dentro le prove: sulla base ogni prova è rossa da sé.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { documento } from './aiuto-dom-blocchi.mjs';
import { impostaLingua } from '../../src/components/lingua.js';

const seguiti = () => import('../../src/components/seguiti.js');
const attesa = () => new Promise((r) => setImmediate(r));
const VALORE = (resto = {}) => ({ schema: 'talos.seguiti.v1', tab: 'Run the full suite and show me what fails', pulsanti: ['Show the diff', 'Commit it'], ...resto });

test('SEG-FE-01: l\'evento riletto — schema, tetti, comandi in testa, controlli, maschere della carta, doppioni, al più 3', async () => {
  const { pulisciSeguitiDellEvento, MASSIMO_TAB, MASSIMO_PULSANTE } = await seguiti();
  assert.deepEqual(pulisciSeguitiDellEvento(VALORE()), { tab: 'Run the full suite and show me what fails', pulsanti: ['Show the diff', 'Commit it'] });
  for (const rotto of [null, 'x', {}, { ...VALORE(), schema: 'altro' }]) assert.deepEqual(pulisciSeguitiDellEvento(rotto), { tab: null, pulsanti: [] });
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: 'x'.repeat(MASSIMO_TAB + 1) })).tab, null);
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: 'x'.repeat(MASSIMO_TAB) })).tab.length, MASSIMO_TAB);
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: '!rm -rf .' })).tab, null);
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: '/settings tools.computerUse=true' })).tab, null);
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: 'abc‮def' })).tab, null);
  assert.equal(pulisciSeguitiDellEvento(VALORE({ tab: 'due\nrighe' })).tab, 'due\nrighe', 'la voce del Tab può avere più passi');
  const p = pulisciSeguitiDellEvento(VALORE({ pulsanti: ['a', 'a', 'due\nrighe', 'y'.repeat(MASSIMO_PULSANTE + 1), 'b', '!x', 42, 'c', 'd'] })).pulsanti;
  assert.deepEqual(p, ['a', 'b', 'c']);
  const conMaschera = pulisciSeguitiDellEvento(VALORE({ tab: 'export KEY=segreto', pulsanti: ['ok', 'token segreto'] }), { maschera: (t) => t.replace(/segreto/gu, '•••') });
  assert.deepEqual(conMaschera, { tab: null, pulsanti: ['ok'] });
  assert.deepEqual(pulisciSeguitiDellEvento(VALORE(), { maschera: () => { throw new Error('x'); } }), { tab: null, pulsanti: [] }, 'una maschera che si rompe non fa passare niente');
});

test('SEG-FE-02: i pulsanti — solo testo (niente HTML del modello), gruppo con etichetta, il clic manda; via al primo tasto', async () => {
  const { creaPulsantiSeguiti, togliPulsantiSeguiti, SELETTORE_PULSANTI_SEGUITI } = await seguiti();
  const doc = documento();
  const scelti = [];
  const fila = creaPulsantiSeguiti(doc, ['<img src=x onerror=alert(1)>', 'Commit it'], { etichetta: 'Suggested next messages', titolo: (t) => `Send: ${t}`, onScegli: (t) => scelti.push(t) });
  doc.body.append(fila);
  assert.equal(fila.getAttribute('role'), 'group');
  assert.equal(fila.getAttribute('aria-label'), 'Suggested next messages');
  assert.equal(fila.dataset.c, 'SuggestedNext');
  const tasti = fila.querySelectorAll('button');
  assert.equal(tasti.length, 2);
  assert.equal(tasti[0].textContent, '<img src=x onerror=alert(1)>');
  assert.equal(tasti[0].querySelectorAll('img').length, 0, 'il testo resta testo');
  assert.equal(tasti[0].type, 'button');
  assert.match(tasti[0].className, /talos-button--secondary talos-button--sm/u);
  assert.equal(tasti[1].title, 'Send: Commit it');
  tasti[1].dispatchEvent(new Event('click'));
  assert.deepEqual(scelti, ['Commit it']);
  assert.equal(doc.body.querySelectorAll(SELETTORE_PULSANTI_SEGUITI).length, 1);
  togliPulsantiSeguiti(doc.body);
  assert.equal(doc.body.querySelectorAll(SELETTORE_PULSANTI_SEGUITI).length, 0);
});

function finestra() {
  const doc = documento();
  const pannello = doc.createElement('div');
  pannello.dataset.settingsPanel = 'chat';
  const controlli = doc.createElement('div');
  controlli.dataset.settingsChatControls = '';
  pannello.append(controlli);
  doc.body.append(pannello);
  doc.addEventListener = () => {};
  doc.removeEventListener = () => {};
  doc.documentElement = { addEventListener() {}, removeEventListener() {} };
  return { doc, controlli };
}

test('SEG-FE-03: la riga «Suggest next messages» — spenta di serie, lo stato lo scrive solo il server, e la chat lo legge', async () => {
  impostaLingua('en');
  const { seguitiAccesi } = await seguiti();
  const { montaSeguitiImpostazione } = await import('../../src/components/seguiti-impostazione.js');
  assert.equal(seguitiAccesi(), false, 'prima di leggere vale lo spento, come oggi');
  const { doc, controlli } = finestra();
  const chiamate = [];
  let rifiuta = false;
  let acceso = false;
  const fetchFn = async (url, o = {}) => {
    chiamate.push([url, o.method, o.body ? JSON.parse(o.body) : null]);
    if (o.method === 'POST' && rifiuta) return { ok: false, json: async () => ({ ok: false, error: { code: 'X' } }) };
    if (o.method === 'POST') acceso = JSON.parse(o.body).acceso;
    return { ok: true, json: async () => ({ ok: true, data: { acceso } }) };
  };
  montaSeguitiImpostazione({ documento: doc, fetchFn });
  await attesa(); await attesa();
  const riga = controlli.querySelector('[data-setting-row="followUpsToggle"]');
  assert.ok(riga, 'la riga è nei controlli della chat');
  const interruttore = riga.querySelector('input');
  assert.equal(interruttore.checked, false);
  assert.equal(interruttore.disabled, false);
  assert.equal(riga.querySelector('label').textContent, 'Suggest next messages');
  interruttore.checked = true;
  interruttore.dispatchEvent(new Event('change'));
  await attesa(); await attesa();
  assert.deepEqual(chiamate.at(-1), ['/api/v1/follow-up-settings', 'POST', { acceso: true }]);
  assert.equal(seguitiAccesi(), true, 'la chat sa che è acceso');
  rifiuta = true;
  interruttore.checked = false;
  interruttore.dispatchEvent(new Event('change'));
  await attesa(); await attesa();
  assert.equal(interruttore.checked, true, 'non salvato: torna com\'era');
  assert.match(riga.querySelector('p').textContent, /^Not saved/u);
  assert.equal(seguitiAccesi(), true);
});

test('SEG-FE-04 (secondo giro, punto 6): spento dal modello o dal telefono, la chat lo rilegge dal server senza riaprire le Impostazioni', async () => {
  const { seguitiAccesi, segnaSeguitiAccesi, rileggiSeguitiAccesi } = await seguiti();
  segnaSeguitiAccesi(true);
  const chiamate = [];
  let acceso = false; // l'ha spento il modello (`app_settings`) o il telefono
  const fetchFn = async (url, o = {}) => { chiamate.push([url, o.method]); return { ok: true, json: async () => ({ ok: true, data: { acceso } }) }; };
  assert.equal(await rileggiSeguitiAccesi(fetchFn), false);
  assert.deepEqual(chiamate, [['/api/v1/follow-up-settings', 'GET']]);
  assert.equal(seguitiAccesi(), false, 'la chat sa che è spento: torna la frase fissa');
  acceso = true;
  assert.equal(await rileggiSeguitiAccesi(fetchFn), true);
  assert.equal(seguitiAccesi(), true);
  /* il server che non risponde, o risponde male: la finestra resta com'era */
  assert.equal(await rileggiSeguitiAccesi(async () => { throw new Error('rete'); }), null);
  assert.equal(await rileggiSeguitiAccesi(async () => ({ ok: false, json: async () => ({}) })), null);
  assert.equal(await rileggiSeguitiAccesi(async () => ({ ok: true, json: async () => ({ data: { acceso: 'no' } }) })), null);
  assert.equal(seguitiAccesi(), true);
});
