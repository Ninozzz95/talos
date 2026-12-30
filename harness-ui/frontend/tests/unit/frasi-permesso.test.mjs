/*
 * Riga 108 (22/12/2026, 0.2.10): la frase della carta che cambia le impostazioni. Le azioni hanno la forma di `servizio-impostazioni.mjs`
 *   (`cartaDi`), coi nomi del catalogo vero del server; il ramo della pagina si legge dal sorgente.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { fraseCambioImpostazioni } from '../../src/components/frasi-permesso.js';
import { registraCatalogoImpostazioni } from '../../src/components/impostazioni-dalla-chat.js';
import { impostaLingua } from '../../src/components/lingua.js';

const PAGINA = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
const TEMA = { chiave: 'ui.theme', nome: { en: 'Theme', it: 'Tema' }, prima: 'light', dopo: 'dark' };
const LINGUA = { chiave: 'ui.language', nome: { en: 'Language', it: 'Lingua' }, prima: 'it', dopo: 'en' };
const IGNOTA = { chiave: 'zz.voce_mai_vista', prima: 1, dopo: 2 };
const carta = (...cambi) => ({ tipo: 'app_settings', azione: 'set', cambi });
const inLingua = (lingua, fai) => { impostaLingua(lingua); try { return fai(); } finally { impostaLingua('it'); } };

test('FRASI-01: un cambio e più cambi, coi nomi delle Impostazioni nella lingua della persona', () => {
  registraCatalogoImpostazioni({ voci: [] });
  assert.equal(inLingua('it', () => fraseCambioImpostazioni(carta(TEMA))), 'Vuole cambiare un’impostazione: Tema');
  assert.equal(inLingua('en', () => fraseCambioImpostazioni(carta(TEMA))), 'It wants to change a setting: Theme');
  assert.equal(inLingua('it', () => fraseCambioImpostazioni(carta(TEMA, LINGUA))), 'Vuole cambiare 2 impostazioni: Tema, Lingua');
  assert.equal(inLingua('en', () => fraseCambioImpostazioni(carta(TEMA, LINGUA))), 'It wants to change 2 settings: Theme, Language');
});

test('FRASI-02: senza il nome nella carta lo dice il catalogo; senza nemmeno quello, mai la chiave grezza', () => {
  registraCatalogoImpostazioni({ voci: [{ key: 'ui.theme', text: { en: 'Theme', it: 'Tema' } }] });
  try {
    assert.equal(inLingua('it', () => fraseCambioImpostazioni(carta({ chiave: 'ui.theme' }))), 'Vuole cambiare un’impostazione: Tema');
  } finally { registraCatalogoImpostazioni({ voci: [] }); }
  for (const lingua of ['it', 'en']) {
    for (const azione of [carta(IGNOTA), carta(IGNOTA, IGNOTA), carta(TEMA, IGNOTA), carta(TEMA, IGNOTA, null), carta({ chiave: 'zz.voce_mai_vista', nome: {} })]) {
      assert.doesNotMatch(inLingua(lingua, () => fraseCambioImpostazioni(azione)), /zz|voce_mai_vista|undefined|null|\{n\}/u);
    }
  }
  assert.equal(inLingua('it', () => fraseCambioImpostazioni(carta(IGNOTA))), 'Vuole cambiare un’impostazione');
  assert.equal(inLingua('it', () => fraseCambioImpostazioni(carta(TEMA, IGNOTA))), 'Vuole cambiare 2 impostazioni: Tema, un’altra che non so descrivere');
  assert.equal(inLingua('en', () => fraseCambioImpostazioni(carta(TEMA, IGNOTA, null))), 'It wants to change 3 settings: Theme, 2 others I can’t describe');
});

test('FRASI-03: i valori non si leggono, nemmeno quando sono un segreto', () => {
  const segreto = ['sk', '-', 'aB3dE5fG7h'.repeat(3)].join('');
  const letti = [];
  const cambio = { chiave: 'providers.key', nome: { en: 'Access key', it: 'Chiave d’accesso' } };
  for (const campo of ['prima', 'dopo', 'prezzo']) Object.defineProperty(cambio, campo, { enumerable: true, get() { letti.push(campo); return segreto; } });
  const frase = inLingua('it', () => fraseCambioImpostazioni(carta(cambio)));
  assert.equal(frase, 'Vuole cambiare un’impostazione: Chiave d’accesso');
  assert.deepEqual(letti, []);
});

test('FRASI-04: chi non è una carta di impostazioni, o non porta cambi, tiene la sua frase', () => {
  for (const azione of [null, undefined, {}, { tipo: 'shell', cambi: [TEMA] }, carta(), { tipo: 'app_settings', cambi: 'x' }, { tipo: 'app_settings' }]) {
    assert.equal(fraseCambioImpostazioni(azione), null);
  }
});

test('FRASI-05: la pagina chiede la frase prima di quella generica, e usa quella che riceve', () => {
  const corpo = PAGINA.match(/tr\('app\.approval\.wantsRunTests'\); (const perLeImpostazioni = [^\n]*?return perLeImpostazioni;)/u)?.[1];
  assert.ok(corpo, 'il ramo c’è');
  const ramo = new Function('azione', 'fraseCambioImpostazioni', `${corpo} return 'generica';`);
  assert.equal(ramo(carta(TEMA), fraseCambioImpostazioni), 'Vuole cambiare un’impostazione: Tema');
  assert.equal(ramo({ tipo: 'altro' }, fraseCambioImpostazioni), 'generica');
  assert.ok(PAGINA.indexOf(corpo) < PAGINA.lastIndexOf("tr('app.approval.wantsChangeSomething')"));
});
