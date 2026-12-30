/*
 * Riga 138, cura 4: un'immagine si salva con due rinomine (byte, poi metadati). Se cadeva la seconda restavano i byte senza
 * metadati: un file che nessuna lettura trova più. Rifiuti sempre finti, passati come dipendenza.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { rename, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGeneratedImageStore } from '../src/generated-image-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const IMMAGINE = { bytes: Buffer.from([137, 80, 78, 71, 1, 2, 3]), mimeType: 'image/png', source: 'openrouter/prova' };
const negato = () => Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
const radice = (t) => { const c = mkdtempSync(join(tmpdir(), 'talos-138-')); t.after(() => rimuoviCartellaDiProva(c)); return c; };
const soloMetadati = { rename: async (da, a) => { if (a.endsWith('.json')) throw negato(); return rename(da, a); } };

test('138 immagini: ogni rinomina rifiutata due volte e poi accettata, l immagine è salvata e si rilegge', async (t) => {
  const attese = [];
  const rifiuti = new Map();
  const fsImpl = { rename: async (da, a) => { const n = rifiuti.get(a) ?? 0; rifiuti.set(a, n + 1); if (n < 2) throw negato(); return rename(da, a); } };
  const archivio = createGeneratedImageStore({ rootDir: radice(t), fsImpl, attendi: async (ms) => { attese.push(ms); } });
  const { id } = await archivio.persistGeneratedImage(IMMAGINE);
  assert.deepEqual((await archivio.readGeneratedImage(id)).bytes, IMMAGINE.bytes);
  assert.deepEqual(attese, [20, 40, 20, 40]);
});

test('138 immagini: la seconda rinomina cade sempre, l errore si dice e non restano byte orfani né provvisori', async (t) => {
  const rootDir = radice(t);
  const archivio = createGeneratedImageStore({ rootDir, fsImpl: soloMetadati, attendi: async () => {} });
  await assert.rejects(archivio.persistGeneratedImage(IMMAGINE), { code: 'TALOS_IMAGE_PERSIST_FAILED', message: /could not be saved safely: EPERM/u });
  assert.deepEqual(readdirSync(rootDir), []);
});

test('138 immagini: la stessa immagine già salvata non si perde mai quando il nuovo salvataggio cade', async (t) => {
  const rootDir = radice(t);
  const buono = createGeneratedImageStore({ rootDir });
  const { id } = await buono.persistGeneratedImage(IMMAGINE);
  const prima = readdirSync(rootDir);
  // i metadati ci sono: l immagine di prima è completa e si rende quella
  const cade = createGeneratedImageStore({ rootDir, fsImpl: soloMetadati, attendi: async () => {} });
  assert.equal((await cade.persistGeneratedImage(IMMAGINE)).id, id);
  // i metadati ci sono ma ora non si leggono (né si sa se ci sono): errore detto, i byte di prima restano
  const cieco = createGeneratedImageStore({ rootDir, attendi: async () => {}, fsImpl: { ...soloMetadati, readFile: async () => { throw negato(); }, stat: async (f) => { if (f.endsWith('.json')) throw negato(); return stat(f); } } });
  await assert.rejects(cieco.persistGeneratedImage(IMMAGINE), { code: 'TALOS_IMAGE_PERSIST_FAILED' });
  assert.deepEqual(readdirSync(rootDir), prima);
  assert.deepEqual((await buono.readGeneratedImage(id)).bytes, IMMAGINE.bytes);
});
