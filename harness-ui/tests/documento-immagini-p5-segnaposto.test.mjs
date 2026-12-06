import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';

import { generateTalosDocument } from '../src/document-generator.mjs';
import { leggiImmaginiDelDocumento, IMMAGINI_MASSIME, BYTE_MASSIMI_PER_IMMAGINE } from '../src/immagini-del-documento.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

/*
 * 11d (giudice v2911, 30/11/2026) — il MEDIO e il BASSO del controllo di P5 (`rapporti/11-strumenti-p0p5-controllo.md`).
 *   Una foto «[image N]» scritta in una riga, attaccata a una riga o in un elenco non sparisce nel pdf e nel docx: o si disegna al suo
 *   posto, o va in fondo; e nel documento non resta mai il testo «[image N]» senza la foto. I primi sei casi sono la sonda del
 *   controllore (`sonda-p5.test.mjs`, 5 rossi su 6); poi le prove dei limiti: 10 MB, 12 immagini, una cartella, GIF e WebP nel pdf,
 *   html senza `</body>`.
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
const im = (numero) => ({ numero, byte: new Uint8Array(PNG), mime: 'image/png', larghezza: 1, altezza: 1, relativo: `foto/${numero}.png` });
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

async function pdf(body, immagini) {
  const d = await generateTalosDocument({ format: 'pdf', title: 'G', body, immagini });
  const bytes = Buffer.from(d.bytes);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise;
  let testo = '';
  for (let i = 1; i <= doc.numPages; i += 1) testo += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str ?? '').join(' ');
  await doc.cleanup?.();
  // il PNG di prova è RGBA: la sua maschera alfa (/SMask) è un'altra /Subtype /Image, che non è una foto in più
  const latin1 = bytes.toString('latin1');
  return { immagini: latin1.split('/Subtype /Image').length - latin1.split('/SMask ').length, testo };
}
async function docx(body, immagini) {
  const d = await generateTalosDocument({ format: 'docx', title: 'G', body, immagini });
  const xml = await (await JSZip.loadAsync(Buffer.from(d.bytes))).file('word/document.xml').async('string');
  return { immagini: xml.split('<pic:pic').length - 1, testo: xml.replace(/<[^>]+>/gu, ' ') };
}
const CASI = [['in riga', 'Look at the hole [image 1] before filling it.'], ['riga attaccata', 'Step 1\n[image 1]'], ['in elenco', '- step one\n- [image 1]'],
  ['in titolo', '## The hole [image 1]\n\nText'], ['in tabella', '| a | b |\n|---|---|\n| x [image 1] | y |']];

test('P5-SEGNAPOSTO docx: dentro una riga la foto si disegna al suo posto, fra il testo di prima e quello di dopo', async () => {
  const d = await generateTalosDocument({ format: 'docx', title: 'G', body: 'Look at the hole [image 1] before filling it.', immagini: [im(1)] });
  const xml = await (await JSZip.loadAsync(Buffer.from(d.bytes))).file('word/document.xml').async('string');
  const [prima, foto, dopo] = [xml.indexOf('Look at the hole'), xml.indexOf('<pic:pic'), xml.indexOf('before filling it.')];
  assert.ok(prima >= 0 && prima < foto && foto < dopo, `ordine ${prima} ${foto} ${dopo}`);
});

for (const [nome, leggi] of [['pdf', pdf], ['docx', docx]]) {
  for (const [caso, body] of CASI) {
    test(`P5-SEGNAPOSTO ${nome}, ${caso}: la foto c'è una volta, e il testo «[image 1]» non resta`, async () => {
      const d = await leggi(body, [im(1)]);
      assert.equal(d.immagini, 1, 'la foto, una volta sola');
      assert.doesNotMatch(d.testo, /\[image 1\]/u);
    });
  }
  test(`P5-SEGNAPOSTO ${nome}: da solo sulla riga resta al suo posto; il resto del testo resta; una foto senza segnaposto va in fondo`, async () => {
    const d = await leggi('Before\n\n[image 1]\n\nAfter [image 2] here', [im(1), im(2), im(3)]);
    assert.equal(d.immagini, 3);
    assert.match(d.testo, /Before/u);
    assert.match(d.testo, /After/u);
    assert.match(d.testo, /here/u);
    assert.doesNotMatch(d.testo, /\[image \d\]/u);
  });
  test(`P5-SEGNAPOSTO ${nome}: senza immagini il testo resta com'era`, async () => {
    const d = await leggi('See [image 1] here', undefined);
    assert.equal(d.immagini, 0);
    assert.match(d.testo, /\[image 1\]/u);
  });
}

function cartellaDiProva(t) {
  const cartella = mkdtempSync(join(tmpdir(), 'p5-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  return cartella;
}

test('P5-LIMITI: oltre 10 MB si rifiuta, a 10 MB esatti si accetta', async (t) => {
  const cartella = cartellaDiProva(t);
  writeFileSync(join(cartella, 'a.png'), PNG);
  const conGrandezza = (size) => async (p) => ({ isFile: () => true, size, percorso: p });
  const troppo = await leggiImmaginiDelDocumento({ cartella, percorsi: ['a.png'], statFn: conGrandezza(BYTE_MASSIMI_PER_IMMAGINE + 1) });
  assert.equal(troppo.ok, false);
  assert.match(troppo.esito, /more than 10 MB/u);
  const giusto = await leggiImmaginiDelDocumento({ cartella, percorsi: ['a.png'], statFn: conGrandezza(BYTE_MASSIMI_PER_IMMAGINE) });
  assert.equal(giusto.ok, true);
  assert.equal(BYTE_MASSIMI_PER_IMMAGINE, 10 * 1024 * 1024);
});

test('P5-LIMITI: 12 immagini sì, 13 no; una cartella al posto di un file no', async (t) => {
  const cartella = cartellaDiProva(t);
  writeFileSync(join(cartella, 'a.png'), PNG);
  mkdirSync(join(cartella, 'foto.png'));
  assert.equal(IMMAGINI_MASSIME, 12);
  const dodici = await leggiImmaginiDelDocumento({ cartella, percorsi: Array(12).fill('a.png') });
  assert.equal(dodici.ok, true);
  assert.equal(dodici.immagini.length, 12);
  const tredici = await leggiImmaginiDelDocumento({ cartella, percorsi: Array(13).fill('a.png') });
  assert.equal(tredici.ok, false);
  assert.match(tredici.esito, /At most 12 pictures/u);
  const cart = await leggiImmaginiDelDocumento({ cartella, percorsi: ['foto.png'] });
  assert.equal(cart.ok, false);
  assert.match(cart.esito, /is not a file/u);
});

test('P5-LIMITI: GIF e WebP nel pdf si rifiutano e non si crea niente; PNG sì; GIF nel docx sì, WebP no', async (t) => {
  const { avviaSessione } = await import('../src/agent-service.mjs');
  const cartella = cartellaDiProva(t);
  writeFileSync(join(cartella, 'a.gif'), GIF);
  writeFileSync(join(cartella, 'a.webp'), WEBP);
  writeFileSync(join(cartella, 'a.png'), PNG);
  const esiti = [];
  await avviaSessione({ cartella, task: { consegna: 'prova' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k', onEvento: () => {},
    talosLavoraFn: async (i) => {
      esiti.push(await i.onDocumento({ format: 'pdf', title: 'g1', body: '[image 1]', images: ['a.gif'] }));
      esiti.push(await i.onDocumento({ format: 'pdf', title: 'w1', body: '[image 1]', images: ['a.webp'] }));
      esiti.push(await i.onDocumento({ format: 'pdf', title: 'p1', body: '[image 1]', images: ['a.png'] }));
      esiti.push(await i.onDocumento({ format: 'docx', title: 'g2', body: '[image 1]', images: ['a.gif'] }));
      esiti.push(await i.onDocumento({ format: 'docx', title: 'w2', body: '[image 1]', images: ['a.webp'] }));
      return { comeFinita: 'concluso', detto: 'fatto' };
    } });
  assert.deepEqual(esiti.map((e) => e.ok), [false, false, true, true, false]);
  assert.match(esiti[0].esito, /is GIF: a pdf document takes PNG or JPEG/u);
  assert.match(esiti[1].esito, /is WebP: a pdf document takes PNG or JPEG/u);
  assert.equal(existsSync(join(cartella, 'g1.pdf')), false);
  assert.equal(existsSync(join(cartella, 'w1.pdf')), false);
  assert.equal(existsSync(join(cartella, 'p1.pdf')), true);
});

test('P5-LIMITI: html completo senza </body> — le foto senza segnaposto in fondo; con </body> dentro il body', async () => {
  const testo = (d) => Buffer.from(d.bytes).toString('utf8');
  const senza = testo(await generateTalosDocument({ format: 'html', title: 'G', body: '<!doctype html><html><body><p>Ciao</p>', immagini: [im(1)] }));
  assert.match(senza, /^<!doctype html><html><body><p>Ciao<\/p>\n<p><img src="data:image\/png;base64,/u);
  const con = testo(await generateTalosDocument({ format: 'html', title: 'G', body: '<!doctype html><html><body><p>Ciao</p></body></html>', immagini: [im(1)] }));
  assert.match(con, /<p>Ciao<\/p><p><img src="data:image\/png;base64,[^"]+" alt="image 1" style="max-width:100%"><\/p><\/body><\/html>$/u);
});
