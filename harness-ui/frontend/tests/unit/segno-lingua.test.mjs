/*
 * Revisione del computer use 0.2.6 (giudice v3011, M-1): la pagina del segno aveva `lang="it"` fisso nel modello e la scritta sul bordo seguiva quel `lang`,
 * quindi una persona con TALOS in inglese leggeva l'avviso in italiano. Ora la pagina prende la lingua della app come la bolla (`linguaDellaBolla`): la
 * `uiLanguage` salvata, poi la lingua del browser, poi l'inglese; e la scrive nel `lang` della pagina. Prova di PAGINA: il modello HTML vero (il suo `lang`) e
 * l'ingresso vero (`src/segno.js`), impacchettato come nella build ed eseguito con un browser finto.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { documento, orologio } from './aiuto-dom-blocchi.mjs';
import { linguaDellaBolla } from '../../src/components/computer-use/bolla.js';
import * as segno from '../../src/components/computer-use/segno.js';

const MODELLO = readFileSync(new URL('../../segno.template.html', import.meta.url), 'utf8');
const CHIAVE = 'talos.harness.desktop.settings.v1';
const EN = 'TALOS is using the computer · Esc to stop';
const IT = 'TALOS sta usando il computer · Esc per fermare';

/** La pagina vera: `lang` dal modello, l'ingresso impacchettato, le impostazioni salvate e le lingue del browser date dalla prova. */
async function pagina({ salvate = null, lingue = [] } = {}) {
  const esbuild = await import('esbuild');
  const r = await esbuild.build({ entryPoints: [fileURLToPath(new URL('../../src/segno.js', import.meta.url))], bundle: true, format: 'iife', write: false, logLevel: 'silent' });
  const document = documento();
  document.documentElement = { lang: /<html[^>]*\slang="([^"]*)"/u.exec(MODELLO)?.[1] ?? '' };
  const clock = orologio(); const ascolta = {}; let canale = null; const archivio = { valore: salvate === null ? null : JSON.stringify(salvate) };
  const contesto = {
    document, navigator: { languages: lingue, language: lingue[0] },
    window: { open: () => null, addEventListener: (nome, fn) => { ascolta[nome] = fn; }, localStorage: { getItem: (k) => (k === CHIAVE ? archivio.valore : null) } },
    location: { search: '?fx=0&fy=0&fw=1920&fh=1080&scala=1', origin: 'http://127.0.0.1:51234' },
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    BroadcastChannel: class { constructor() { this.onmessage = null; canale = this; } },
    requestAnimationFrame: () => 0,
    setTimeout: clock.timer.setTimeout, clearTimeout: clock.timer.clearTimeout, setInterval: clock.timer.setInterval, clearInterval: clock.timer.clearInterval,
    Date, URLSearchParams, Object, Array, Map, Set, Math, Number, JSON, String,
  };
  runInNewContext(r.outputFiles[0].text, contesto);
  const evento = (name, value) => canale.onmessage({ data: { tipo: 'evento', evento: { name, value } } });
  const guarda = () => { evento('talos.computer-use-guarda', { finestra: { x: 100, y: 100, w: 800, h: 600 } }); return document.body.children[0].querySelector('.guarda .guarda__avviso')?.textContent; };
  const spegni = () => evento('talos.computer-use-fermato', {});
  return { document, guarda, spegni, archivio, ascolta };
}

test('SLING-01 la pagina del segno in inglese: `lang="en"` e la scritta inglese, anche col browser in italiano', async () => {
  const p = await pagina({ salvate: { uiLanguage: 'en' }, lingue: ['it-IT', 'it'] });
  assert.equal(p.document.documentElement.lang, 'en');
  assert.equal(p.guarda(), EN);
});

test('SLING-02 la pagina del segno in italiano: `lang="it"` e la scritta italiana, anche col browser in inglese', async () => {
  const p = await pagina({ salvate: { uiLanguage: 'it' }, lingue: ['en-US'] });
  assert.equal(p.document.documentElement.lang, 'it');
  assert.equal(p.guarda(), IT);
});

test('SLING-03 «segui il sistema» o niente salvato: la lingua del browser; una lingua che TALOS non ha: inglese (mai il `lang` del modello)', async () => {
  for (const [salvate, lingue, attesa] of [[{ uiLanguage: 'sistema' }, ['it-IT'], 'it'], [null, ['it-CH', 'en'], 'it'], [null, ['de-DE', 'fr'], 'en'], [null, [], 'en'], [{ uiLanguage: 'xx' }, ['en-GB'], 'en']]) {
    const p = await pagina({ salvate, lingue });
    assert.equal(p.document.documentElement.lang, attesa, JSON.stringify({ salvate, lingue }));
    assert.equal(p.guarda(), attesa === 'it' ? IT : EN, JSON.stringify({ salvate, lingue }));
  }
});

test('SLING-04 la lingua cambiata a pagina aperta vale per il bordo dopo, e il `lang` la segue', async () => {
  const p = await pagina({ salvate: { uiLanguage: 'it' }, lingue: ['en-US'] });
  assert.equal(p.guarda(), IT);
  p.spegni();
  p.archivio.valore = JSON.stringify({ uiLanguage: 'en' });
  p.ascolta.storage?.({ key: CHIAVE });
  assert.equal(p.guarda(), EN);
  assert.equal(p.document.documentElement.lang, 'en');
});

test('SLING-05 la stessa scelta della bolla, per ogni caso; le due lingue dicono la stessa cosa', () => {
  for (const salvate of [null, '{"uiLanguage":"en"}', '{"uiLanguage":"it"}', '{"uiLanguage":"sistema"}', '{"uiLanguage":"zz"}', 'non json']) {
    for (const lingueBrowser of [[], ['it-IT'], ['en-US', 'it'], ['de', 'it-CH'], ['fr']]) {
      assert.equal(segno.linguaDelSegno?.({ salvate, lingueBrowser }), linguaDellaBolla({ salvate, lingueBrowser }), `${salvate} ${lingueBrowser}`);
    }
  }
  assert.deepEqual(segno.AVVISO_DEL_SEGNO, { en: EN, it: IT });
});

test('SLING-06 prima che lo script parta, la pagina dice la lingua di riserva della scelta (inglese), mai un italiano fisso', () => {
  assert.match(MODELLO, /<html lang="en" data-talos-entrypoint="segno">/u);
  assert.equal(segno.linguaDelSegno?.({}), 'en');
});
