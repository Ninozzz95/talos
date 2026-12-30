/*
 * Languages and scenes on request (0.2.10, weight of `app.js`): the Italian dictionary is the piece `/lingua-it.js` and the
 * canvas scenes are `/desktop-scenes.js`, both fetched by address. These tests pin the loader (once, shared, retried after a
 * failure), the start language (saved choice first, then the browser), the Italian `app.js` must keep because the code
 * recognises it, and the keys the build keeps because a template names them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { caricaLingua, impostaLingueARichiesta, linguaPronta, linguaDiAvvio, preparaLinguaDiAvvio, linguaCorrenteDiT, impostaLingua, t, CHIAVE_IMPOSTAZIONI_DESKTOP } from '../../src/components/lingua.js';
import { ITALIANO_NEL_BUNDLE, italianoNelBundle, PEZZI_DELLE_LINGUE } from '../../src/i18n/lingue-a-richiesta.js';
import { TESTI, aggiungiTesti } from '../../src/i18n/testi/index.js';
import { caricaScenePezzo, dimenticaScenePezzo, INDIRIZZO_SCENE } from '../../src/motion/scene-a-richiesta.js';
import { chiaviDeiModelli } from '../../scripts/build.mjs';

const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('LINGUE-1: a language on request is loaded once, concurrent calls share it, its entries join TESTI', async (t0) => {
  t0.after(() => impostaLingueARichiesta({ lingue: [] }));
  const chiesti = [];
  impostaLingueARichiesta({ lingue: ['it'], importa: async (indirizzo) => { chiesti.push(indirizzo); return { default: { 'provaLingue.voce': 'voce di prova' } }; } });
  assert.equal(linguaPronta('it'), false);
  assert.equal(linguaPronta('en'), true);
  await Promise.all([caricaLingua('it'), caricaLingua('it')]);
  assert.deepEqual(chiesti, [PEZZI_DELLE_LINGUE.it]);
  assert.equal(linguaPronta('it'), true);
  assert.equal(TESTI.it['provaLingue.voce'], 'voce di prova');
  await caricaLingua('it');
  assert.equal(chiesti.length, 1, 'a language already whole is never fetched again');
});

test('LINGUE-2: a failed or empty piece is not remembered; the next call tries again', async (t0) => {
  t0.after(() => impostaLingueARichiesta({ lingue: [] }));
  let volta = 0;
  impostaLingueARichiesta({ lingue: ['it'], importa: async () => { volta += 1; if (volta === 1) throw new Error('offline'); if (volta === 2) return { default: {} }; return { default: { 'provaLingue.riprova': 'riprova' } }; } });
  await assert.rejects(caricaLingua('it'), /offline/u);
  assert.equal(linguaPronta('it'), false);
  await assert.rejects(caricaLingua('it'), /empty/u);
  assert.equal(linguaPronta('it'), false);
  assert.equal(await caricaLingua('it'), true);
  assert.equal(volta, 3);
});

test('LINGUE-3: the start language: the saved choice wins over the browser, unreadable counts as not saved', () => {
  assert.equal(linguaDiAvvio({ salvate: JSON.stringify({ appearance: { uiLanguage: 'it' } }), lingueBrowser: ['en-US'] }), 'it');
  assert.equal(linguaDiAvvio({ salvate: JSON.stringify({ appearance: { uiLanguage: 'en' } }), lingueBrowser: ['it-IT'] }), 'en');
  assert.equal(linguaDiAvvio({ salvate: '{rotto', lingueBrowser: ['it-IT'] }), 'it');
  assert.equal(linguaDiAvvio({ salvate: null, lingueBrowser: ['en-GB'] }), 'en');
});

test('LINGUE-4: the start in Italian awaits the piece BEFORE the monolith and speaks Italian from the first t()', async (t0) => {
  const prima = linguaCorrenteDiT();
  t0.after(() => { impostaLingueARichiesta({ lingue: [] }); impostaLingua(prima); });
  impostaLingua('en'); // from English: the start must SET Italian, not find it already there
  aggiungiTesti('en', { 'provaLingue.avvio': 'start in English' });
  let arrivato = false;
  impostaLingueARichiesta({ lingue: ['it'], importa: async () => { await new Promise((r) => setTimeout(r, 5)); arrivato = true; return { default: { 'provaLingue.avvio': 'avvio in italiano' } }; } });
  const finestra = { localStorage: { getItem: (k) => (k === CHIAVE_IMPOSTAZIONI_DESKTOP ? JSON.stringify({ appearance: { uiLanguage: 'it' } }) : null) }, navigator: { languages: ['en-US'] }, location: { hash: '' } };
  assert.equal(await preparaLinguaDiAvvio({ finestra }), 'it');
  assert.equal(arrivato, true, 'the piece arrived before preparaLinguaDiAvvio resolved');
  assert.equal(linguaCorrenteDiT(), 'it');
  assert.equal(t('provaLingue.avvio'), 'avvio in italiano');
});

test('LINGUE-5: every Italian entry the code reads as TESTI.it[…] stays in app.js', async () => {
  const sorgenti = ['src/components/context-compactor.js', 'src/legacy/app.js'];
  const lette = new Set();
  for (const file of sorgenti) {
    const testo = await readFile(path.join(FRONTEND, file), 'utf8');
    for (const [, chiave] of testo.matchAll(/TESTI\.it\['([\w.]+)'\]/gu)) lette.add(chiave);
  }
  const compattatore = await readFile(path.join(FRONTEND, 'src/components/context-compactor.js'), 'utf8');
  const tabella = compattatore.slice(compattatore.indexOf('const ETICHETTE_DEL_MODELLO'), compattatore.indexOf('.map((chiave) => [TESTI.it[chiave], chiave])'));
  for (const [, chiave] of tabella.matchAll(/'([\w.]+)'/gu)) lette.add(chiave);
  assert.ok(lette.size >= 30, `found ${lette.size} keys`);
  for (const chiave of lette) assert.ok(italianoNelBundle(chiave), `${chiave} is read as Italian by the code but would leave app.js`);
  assert.equal(italianoNelBundle('chat.qualcosa.dinuovo'), false);
  assert.ok(ITALIANO_NEL_BUNDLE.chiavi.length > 0);
});

test('LINGUE-6: the build keeps the Italian of every key a template names (data-t, data-t-attr)', async () => {
  const modelli = await chiaviDeiModelli();
  const modello = await readFile(path.join(FRONTEND, 'index.template.html'), 'utf8');
  const nominate = [...modello.matchAll(/data-t="([\w.-]+)"/gu)].map(([, chiave]) => chiave);
  assert.ok(nominate.length > 10);
  for (const chiave of nominate) assert.ok(modelli.has(chiave), chiave);
  const attributo = modello.match(/data-t-attr="\[[\w-]+\]([\w.-]+)/u);
  if (attributo) assert.ok(modelli.has(attributo[1]), attributo[1]);
  assert.ok(italianoNelBundle(nominate[0], modelli));
});

test('SCENE-1: the scenes come by address once; a failure is retried; a piece without scenes is an error', async (t0) => {
  t0.after(() => dimenticaScenePezzo());
  dimenticaScenePezzo();
  const chiesti = [];
  await assert.rejects(caricaScenePezzo({ importa: async (i) => { chiesti.push(i); throw new Error('404'); } }), /404/u);
  await assert.rejects(caricaScenePezzo({ importa: async () => ({ TALOS_DESKTOP_SCENES: [] }) }), /without TALOS_DESKTOP_SCENES/u);
  const scene = [{ id: 'calm' }];
  const importa = async (i) => { chiesti.push(i); return { TALOS_DESKTOP_SCENES: scene }; };
  assert.deepEqual(await Promise.all([caricaScenePezzo({ importa }), caricaScenePezzo({ importa })]), [scene, scene]);
  assert.deepEqual(chiesti, [INDIRIZZO_SCENE, INDIRIZZO_SCENE]);
});
