import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalModelStore, LOCAL_MODEL_MISSING, LocalModelStoreError } from '../src/local-model-store.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const valid = {
  id: 'lfm2-6b-q6',
  repo: 'LiquidAI/LFM2.5-2.6B-GGUF',
  revision: 'dc72703fc69698b1ea68ece8d2dd8a96e6a4e1fe',
  files: [{ path: 'LFM2.5-2.6B-Q6_K.gguf', bytes: 1024, sha256: 'a'.repeat(64) }],
  bytes: 1024,
  sha256: 'a'.repeat(64),
  license: 'apache-2.0',
  path: 'lfm2-6b-q6/LFM2.5-2.6B-Q6_K.gguf',
  state: 'ready',
  updatedAt: '2026-08-30T12:00:00.000Z',
};

async function withStore(run, options = {}) {
  const rootDir = await mkdtemp(join(tmpdir(), 'talos-model-store-'));
  try {
    await run(createLocalModelStore({ rootDir, ...options }), rootDir);
  } finally {
    await rimuoviCartellaDiProvaAttesa(rootDir);
  }
}

/* Row 88: a «ready» manifest reads as ready only when its weights are on disk with the declared size. */
async function pesiDelValido(rootDir) {
  const cartella = join(rootDir, valid.path);
  await mkdir(cartella, { recursive: true });
  await writeFile(join(cartella, valid.files[0].path), Buffer.alloc(valid.files[0].bytes));
}

test('register and inspect persist a validated manifest atomically', async () => {
  await withStore(async (store, rootDir) => {
    await pesiDelValido(rootDir);
    assert.deepEqual(await store.register(valid), valid);
    assert.deepEqual(await store.inspect(valid.id), valid);
  });
});

test('rejects traversal, absolute paths, short revisions, invalid hashes and unknown fields', async () => {
  await withStore(async (store) => {
    await assert.rejects(store.register({ ...valid, path: '../outside.gguf' }), (error) => error.code === 'MODEL_INVALID');
    await assert.rejects(store.register({ ...valid, path: 'C:\\models\\model.gguf' }), (error) => error.code === 'MODEL_INVALID');
    await assert.rejects(store.register({ ...valid, revision: 'short' }), (error) => error.code === 'MODEL_INVALID');
    await assert.rejects(store.register({ ...valid, sha256: 'invalid' }), (error) => error.code === 'MODEL_INVALID');
    await assert.rejects(store.register({ ...valid, prompt: 'secret' }), (error) => error.code === 'MODEL_INVALID');
  });
});

test('rejects an id collision instead of overwriting the existing manifest', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    await assert.rejects(store.register({ ...valid, license: 'mit' }), (error) => error.code === 'MODEL_EXISTS');
    assert.equal((await store.inspect(valid.id)).license, valid.license);
  });
});

test('allows one lock, rejects a second lock, and releases it explicitly', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    assert.equal(await store.lock(valid.id), true);
    await assert.rejects(store.lock(valid.id), (error) => error.code === 'MODEL_LOCKED');
    assert.equal(await store.unlock(valid.id), true);
    assert.equal(await store.lock(valid.id), true);
  });
});

test('RIPRESA-MODEL-LOCKED-STORE — remove rifiutato conserva nome, manifest e file fisico', async () => {
  await withStore(async (store, rootDir) => {
    const { mkdir, writeFile, readFile, stat } = await import('node:fs/promises');
    const file = join(rootDir, valid.path);
    await mkdir(join(rootDir, valid.id), { recursive: true });
    const pesi = Buffer.alloc(valid.bytes, 0x47);
    await writeFile(file, pesi);
    await store.register(valid);
    const prima = await store.rename(valid.id, 'Nome da conservare');
    await store.lock(valid.id);
    await assert.rejects(store.remove(valid.id), error => error.code === 'MODEL_LOCKED');
    assert.deepEqual(await readFile(file), pesi);
    assert.deepEqual(await store.inspect(valid.id), prima);
    assert.equal((await store.list()).some(model => model.id === valid.id), true);
    await store.unlock(valid.id);
    assert.equal(await store.remove(valid.id), true);
    await assert.rejects(stat(file), error => error.code === 'ENOENT');
    assert.equal(await store.inspect(valid.id), null);
  });
});

test('does not publish a manifest when the atomic rename fails', async () => {
  await withStore(async (_unused, rootDir) => {
    const store = createLocalModelStore({
      rootDir,
      fsImpl: { rename: async () => { throw new Error('disk full'); } },
    });
    await assert.rejects(store.register(valid), (error) => error instanceof LocalModelStoreError && error.code === 'MODEL_WRITE_FAILED');
    assert.equal(await store.inspect(valid.id), null);
  });
});

test('MODEL-STORE-STATE-01 aggiorna lo stato del manifest con rename atomico', async () => {
  await withStore(async (store, rootDir) => {
    await store.register({ ...valid, state: 'incomplete' });
    await pesiDelValido(rootDir);
    const updated = await store.setState(valid.id, 'ready');
    assert.equal(updated.state, 'ready');
    assert.equal((await store.inspect(valid.id)).state, 'ready');
    const files = await readdir(join(rootDir, 'manifests'));
    assert.deepEqual(files, [`${valid.id}.json`]);
  });
});

test('MODEL-STORE-LIST-01 elenca solo manifest validi, ordinati per id', async () => {
  await withStore(async (store) => {
    await store.register({ ...valid, id: 'z-model' });
    await store.register({ ...valid, id: 'a-model' });
    assert.deepEqual((await store.list()).map(({ id }) => id), ['a-model', 'z-model']);
  });
});

test('MODEL-STORE-RENAME-01 rinomina il nome visualizzato senza cambiare id o percorso', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    const renamed = await store.rename(valid.id, 'Modello cucina');
    assert.equal(renamed.id, valid.id);
    assert.equal(renamed.name, 'Modello cucina');
    assert.equal(renamed.path, valid.path);
    assert.equal((await store.inspect(valid.id)).name, 'Modello cucina');
  });
});

test('MODEL-STORE-RENAME-02 rifiuta nomi vuoti o troppo lunghi', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    await assert.rejects(store.rename(valid.id, ''), (error) => error.code === 'MODEL_INVALID');
    await assert.rejects(store.rename(valid.id, 'x'.repeat(161)), (error) => error.code === 'MODEL_INVALID');
  });
});

test('MODEL-STORE-REMOVE-01 «Elimina» toglie anche i pesi e la cartella del modello, mai la radice', async () => {
  await withStore(async (store, rootDir) => {
    const { mkdir, writeFile, stat } = await import('node:fs/promises');
    const cartella = join(rootDir, 'lfm2-6b-q6');
    await mkdir(cartella, { recursive: true });
    await writeFile(join(cartella, 'LFM2.5-2.6B-Q6_K.gguf'), 'pesi');
    await writeFile(join(rootDir, 'altro.txt'), 'non mio');
    await store.register(valid);
    assert.equal(await store.remove(valid.id), true);
    await assert.rejects(stat(join(cartella, 'LFM2.5-2.6B-Q6_K.gguf')), 'il peso è stato cancellato');
    await assert.rejects(stat(cartella), 'la cartella del modello è stata cancellata');
    assert.equal(await store.inspect(valid.id), null, 'il manifest non c\'è più');
    await stat(join(rootDir, 'altro.txt')); // il verso contrario: un file fuori dalla cartella del modello resta
    await stat(rootDir);
  });
});

test('MODEL-STORE-REMOVE-02 senza manifest cancella solo ciò che è suo e non tocca la radice', async () => {
  await withStore(async (store, rootDir) => {
    const { writeFile, stat } = await import('node:fs/promises');
    await writeFile(join(rootDir, 'altro.txt'), 'non mio');
    assert.equal(await store.remove('inesistente'), true);
    await stat(join(rootDir, 'altro.txt'));
  });
});

/*
 * ⭐⭐⭐ BC-13 (11/09/2026) — «i modelli locali devono comparire ISTANTANEI».
 *
 * Il principio arriva dal mobile, che ci ha lavorato oggi:
 * `AVM/mobile/src/lib/models/localCatalogueSignal.ts:1-89` — «un elenco che non
 * si aggiorna da solo è un elenco che mente finché qualcuno non lo interroga».
 *
 * ⛔ Una cache si prova DUE volte: che risponda senza toccare il disco (sotto,
 *   CACHE-01) e che NON menta quando il disco cambia — dall'interno (02, 03, 04)
 *   e da FUORI dallo store (05). Provare solo il primo verso è come provare un
 *   cancello facendo passare chi ha il permesso: un cancello inerte supera quella
 *   prova esattamente come uno vero.
 */

/** Avvolge `fs` contando quante volte si legge davvero un manifest dal disco. */
function contaLetture() {
  const conteggio = { readFile: 0, readdir: 0 };
  return {
    conteggio,
    fsImpl: {
      readFile: async (...args) => { conteggio.readFile += 1; return (await import('node:fs/promises')).readFile(...args); },
      readdir: async (...args) => { conteggio.readdir += 1; return (await import('node:fs/promises')).readdir(...args); },
    },
  };
}

test('BC-13-CACHE-01 la seconda list() risponde senza rileggere un solo manifest', async () => {
  const spia = contaLetture();
  await withStore(async (store) => {
    await store.register({ ...valid, id: 'a-model' });
    await store.register({ ...valid, id: 'z-model' });
    await store.list();
    const dopoIlPrimoGiro = { ...spia.conteggio };
    const secondo = await store.list();
    assert.deepEqual(secondo.map(({ id }) => id), ['a-model', 'z-model']);
    assert.equal(spia.conteggio.readFile, dopoIlPrimoGiro.readFile, 'nessuna readFile in più: la risposta viene dalla cache');
    assert.equal(spia.conteggio.readdir, dopoIlPrimoGiro.readdir, 'nemmeno la cartella si rilegge');
  }, { fsImpl: spia.fsImpl });
});

test('BC-13-CACHE-02 VERSO CONTRARIO: un modello registrato DOPO compare subito', async () => {
  await withStore(async (store) => {
    await store.register({ ...valid, id: 'a-model' });
    assert.deepEqual((await store.list()).map(({ id }) => id), ['a-model']);
    await store.register({ ...valid, id: 'b-model' });
    assert.deepEqual((await store.list()).map(({ id }) => id), ['a-model', 'b-model'], 'la cache non deve nascondere un modello nuovo');
  });
});

test('BC-13-CACHE-03 VERSO CONTRARIO: un modello rimosso sparisce dall\'elenco', async () => {
  await withStore(async (store) => {
    await store.register({ ...valid, id: 'a-model' });
    await store.register({ ...valid, id: 'b-model' });
    await store.list();
    await store.remove('b-model');
    assert.deepEqual((await store.list()).map(({ id }) => id), ['a-model'], 'la cache non deve resuscitare un modello cancellato');
  });
});

test('BC-13-CACHE-04 VERSO CONTRARIO: un nome cambiato arriva nell\'elenco', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    assert.equal((await store.list())[0].name, undefined);
    await store.rename(valid.id, 'Il mio modello');
    assert.equal((await store.list())[0].name, 'Il mio modello', 'la cache non deve tenere il nome vecchio');
  });
});

test('BC-13-CACHE-05 VERSO CONTRARIO: un manifest scritto da FUORI dallo store viene visto', async () => {
  await withStore(async (store, rootDir) => {
    const { writeFile, utimes } = await import('node:fs/promises');
    await store.register({ ...valid, id: 'a-model' });
    await store.list(); // scalda la cache
    /*
     * ⛔ Questo è il caso che il solo contatore interno NON prende: nessuna
     * scrittura è passata dallo store. Lo prende il mtime della cartella —
     * misurato l'11/09 su NTFS: una voce NUOVA lo muove sempre.
     */
    await writeFile(join(rootDir, 'manifests', 'fuori-model.json'), JSON.stringify({ ...valid, id: 'fuori-model', path: 'fuori-model/x.gguf' }));
    /*
     * ⛔ 14/09 — il mtime della cartella si muove A MANO, e la prova ci guadagna. Su questa macchina una voce nuova lo
     *   muoveva sempre (misurato l'11/09 su NTFS); sul runner del tag `desktop-v0.1.6` NON si è mosso, e questa prova
     *   è diventata rossa mentre il prodotto non aveva niente che non andasse — la cache decade eccome, quando la
     *   cartella cambia. ⇒ Si misura ciò che si voleva misurare (la cache rilegge il disco quando la cartella cambia)
     *   invece della risoluzione del timestamp del filesystem sotto, che è un fatto della macchina, non del prodotto.
     */
    const quando = new Date(Date.now() + 2000);
    await utimes(join(rootDir, 'manifests'), quando, quando);
    assert.deepEqual((await store.list()).map(({ id }) => id), ['a-model', 'fuori-model'], 'il disco è l\'unica fonte che non può essere in ritardo');
  });
});

test('BC-13-CACHE-06 list({fresco:true}) rilegge il disco anche a cache calda', async () => {
  const spia = contaLetture();
  await withStore(async (store) => {
    await store.register(valid);
    await store.list();
    const prima = spia.conteggio.readFile;
    await store.list({ fresco: true });
    assert.ok(spia.conteggio.readFile > prima, 'con `fresco` si torna sul disco per davvero');
  }, { fsImpl: spia.fsImpl });
});

test('BC-13-CACHE-07 chi riceve l\'elenco può maneggiarlo senza avvelenare il giro dopo', async () => {
  await withStore(async (store) => {
    await store.register(valid);
    const primo = await store.list();
    primo[0].id = 'manomesso';
    primo[0].files.push({ path: 'intruso.gguf', bytes: 1, sha256: 'd'.repeat(64) });
    const secondo = await store.list();
    assert.equal(secondo[0].id, valid.id, 'la cache non si lascia riscrivere da chi legge');
    assert.equal(secondo[0].files.length, 1);
  });
});

// Row 88 (16/12/2026): the contract changed on purpose. One corrupt manifest used to make list() fail, so every other model vanished
// from the screen; now it is skipped and recorded in listCorrupt(), still reading in parallel.
test('BC-13-PAR-01 un manifest corrotto si salta e si registra, anche leggendo in parallelo', async () => {
  await withStore(async (store, rootDir) => {
    const { writeFile, mkdir } = await import('node:fs/promises');
    await mkdir(join(rootDir, 'manifests'), { recursive: true });
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'rotto.json'), 'non è JSON');
    assert.deepEqual((await store.list()).map((m) => m.id), [valid.id]);
    assert.deepEqual(store.listCorrupt().map((r) => r.id), ['rotto']);
    assert.ok(store.listCorrupt()[0].message.includes('rotto'));
  });
});

/*
 * Row 62, point 12 (13/12/2026): when the weights refuse to go (Windows keeps a file in use by an open model: EBUSY or EPERM) «Delete»
 * used to drop the manifest and answer `true`, so the list said «deleted» while the gigabytes stayed on disk with no way to find them.
 * Now the manifest stays and the answer says why, so the person closes the model and tries again.
 */
test('R62-12a a weights rm that fails answers { tolto: false, motivo } and keeps the manifest', async () => {
  const { rm } = await import('node:fs/promises');
  const occupato = async (bersaglio, opzioni) => {
    if (String(bersaglio).includes('lfm2-6b-q6') && !String(bersaglio).endsWith('.json')) { const e = new Error('resource busy or locked'); e.code = 'EBUSY'; throw e; }
    return rm(bersaglio, opzioni);
  };
  await withStore(async (store, rootDir) => {
    const { mkdir, writeFile, stat } = await import('node:fs/promises');
    const cartella = join(rootDir, 'lfm2-6b-q6');
    await mkdir(cartella, { recursive: true });
    await writeFile(join(cartella, 'LFM2.5-2.6B-Q6_K.gguf'), 'pesi');
    await store.register(valid);
    assert.deepEqual(await store.remove(valid.id), { tolto: false, motivo: 'EBUSY' });
    assert.deepEqual(JSON.parse(await readFile(join(rootDir, 'manifests', `${valid.id}.json`), 'utf8')), valid, 'the manifest stays, so the model is still listed');
    assert.equal((await store.inspect(valid.id)).id, valid.id);
    await stat(join(cartella, 'LFM2.5-2.6B-Q6_K.gguf'));
  }, { fsImpl: { rm: occupato } });
});

/*
 * MODEL-STORE-MISSING (row 88): a manifest that says «ready» while its
 * weights are gone, or have another size, must read as «missing», never
 * «ready»: the screen offers «Download again» and the loader refuses it.
 * The manifest itself is never deleted on its own.
 */
const conPesi = {
  ...valid,
  id: 'pesi-veri',
  path: 'pesi-veri',
  files: [{ path: 'modello.gguf', bytes: 16, sha256: 'b'.repeat(64) }, { path: 'mmproj-modello-f16.gguf', bytes: 8, sha256: 'c'.repeat(64) }],
  bytes: 24,
};
async function scriviPesi(rootDir, byte = 16) {
  await mkdir(join(rootDir, 'pesi-veri'), { recursive: true });
  await writeFile(join(rootDir, 'pesi-veri', 'modello.gguf'), Buffer.alloc(byte));
}

test('MODEL-STORE-MISSING-01 weights deleted: inspect and list say «missing», the manifest stays on disk', async () => {
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register(conPesi);
    assert.equal((await store.inspect(conPesi.id)).state, 'ready', 'weights present, projector absent: still ready');
    await unlink(join(rootDir, 'pesi-veri', 'modello.gguf'));
    assert.equal((await store.inspect(conPesi.id)).state, LOCAL_MODEL_MISSING);
    assert.equal((await store.list({ fresco: true })).find((m) => m.id === conPesi.id).state, 'missing');
    assert.ok((await readdir(join(rootDir, 'manifests'))).includes('pesi-veri.json'), 'the manifest is never deleted on its own');
    assert.equal(JSON.parse(await readFile(join(rootDir, 'manifests', 'pesi-veri.json'), 'utf8')).state, 'ready', '«missing» is computed, never persisted');
  });
});

test('MODEL-STORE-MISSING-02 a size that differs from the manifest is «missing», also from a warm list() cache', async () => {
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register(conPesi);
    assert.equal((await store.list())[0].state, 'ready');
    await writeFile(join(rootDir, 'pesi-veri', 'modello.gguf'), Buffer.alloc(15));
    assert.equal((await store.list())[0].state, 'missing', 'the cache keeps manifests, not the verdict on the weights');
    await unlink(join(rootDir, 'pesi-veri', 'modello.gguf'));
    assert.equal((await store.list())[0].state, 'missing');
    await scriviPesi(rootDir);
    assert.equal((await store.list())[0].state, 'ready', 'weights back: ready again');
  });
});

test('MODEL-STORE-MISSING-03 AL CONTRARIO: incomplete and failed stay what they are; setState still persists over a missing model', async () => {
  await withStore(async (store, rootDir) => {
    await store.register({ ...conPesi, state: 'incomplete' });
    assert.equal((await store.inspect(conPesi.id)).state, 'incomplete');
    await store.setState(conPesi.id, 'failed');
    assert.equal((await store.inspect(conPesi.id)).state, 'failed');
    await store.setState(conPesi.id, 'ready');
    assert.equal((await store.inspect(conPesi.id)).state, 'missing');
    await scriviPesi(rootDir);
    assert.equal((await store.inspect(conPesi.id)).state, 'ready');
  });
});

test('MODEL-STORE-MISSING-04: a path that is no longer a folder (ENOTDIR) reads missing; any other stat error keeps ready (the file may be there)', async () => {
  const { stat } = await import('node:fs/promises');
  let codice = 'ENOTDIR';
  const fsImpl = { stat: async (percorso, ...resto) => {
    if (String(percorso).endsWith('.gguf')) { const errore = new Error(`finto ${codice}`); errore.code = codice; throw errore; }
    return stat(percorso, ...resto);
  } };
  await withStore(async (store, rootDir) => {
    await store.register({ ...conPesi, state: 'ready' });
    await scriviPesi(rootDir);
    assert.equal((await store.inspect(conPesi.id)).state, 'missing');
    codice = 'EACCES';
    assert.equal((await store.inspect(conPesi.id)).state, 'ready');
    codice = 'EBUSY';
    assert.equal((await store.list({ fresco: true })).find((m) => m.id === conPesi.id).state, 'ready');
  }, { fsImpl });
});

/*
 * Row 88, second round (adversarial review): three holes the first round left.
 * - setState over a renamed model: the `name` read from .name.json broke the
 *   exact manifest shape, so «Download again» ended in MODEL_INVALID;
 * - a model folder that is a junction to a folder OUTSIDE the models root,
 *   holding a file of the same size, read «ready": the real target is checked;
 * - one corrupt manifest made the whole list() fail: it is skipped and recorded.
 */
test('MODEL-STORE-88B-01 setState over a renamed model keeps working and keeps the name', async () => {
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register({ ...conPesi, state: 'incomplete' });
    await store.rename(conPesi.id, 'Il mio modello');
    const pronto = await store.setState(conPesi.id, 'ready');
    assert.equal(pronto.state, 'ready');
    assert.equal(pronto.name, 'Il mio modello');
    assert.equal((await store.inspect(conPesi.id)).name, 'Il mio modello');
    const scritto = JSON.parse(await readFile(join(rootDir, 'manifests', 'pesi-veri.json'), 'utf8'));
    assert.equal(Object.hasOwn(scritto, 'name'), false, 'the name stays in its own file, never in the manifest');
  });
});

test('MODEL-STORE-88B-02 AL CONTRARIO: a model folder that is a junction OUT of the models root is not ready, even with a file of the right size', async () => {
  const { symlink } = await import('node:fs/promises');
  const fuori = await mkdtemp(join(tmpdir(), 'talos-model-fuori-'));
  try {
    await writeFile(join(fuori, 'modello.gguf'), Buffer.alloc(16));
    await withStore(async (store, rootDir) => {
      await symlink(fuori, join(rootDir, 'pesi-veri'), 'junction');
      await store.register(conPesi);
      assert.equal((await store.inspect(conPesi.id)).state, LOCAL_MODEL_MISSING);
      assert.equal((await store.list({ fresco: true }))[0].state, LOCAL_MODEL_MISSING);
    });
    // a junction that stays INSIDE the root is still the model's own file
    await withStore(async (store, rootDir) => {
      await mkdir(join(rootDir, 'vera'), { recursive: true });
      await writeFile(join(rootDir, 'vera', 'modello.gguf'), Buffer.alloc(16));
      await symlink(join(rootDir, 'vera'), join(rootDir, 'pesi-veri'), 'junction');
      await store.register(conPesi);
      assert.equal((await store.inspect(conPesi.id)).state, 'ready');
    });
  } finally { await rimuoviCartellaDiProvaAttesa(fuori); }
});

test('MODEL-STORE-88B-03 the models root reached through a junction is fine: weights inside the real root stay ready', async () => {
  const { symlink } = await import('node:fs/promises');
  const vera = await mkdtemp(join(tmpdir(), 'talos-model-radice-'));
  const ponte = `${vera}-ponte`;
  try {
    await symlink(vera, ponte, 'junction');
    const store = createLocalModelStore({ rootDir: ponte });
    await scriviPesi(vera);
    await store.register(conPesi);
    assert.equal((await store.inspect(conPesi.id)).state, 'ready');
  } finally {
    const { rm } = await import('node:fs/promises');
    await rm(ponte, { force: true, recursive: false }).catch(async () => { const { rmdir } = await import('node:fs/promises'); await rmdir(ponte).catch(() => {}); });
    await rimuoviCartellaDiProvaAttesa(vera);
  }
});

test('MODEL-STORE-88B-04 a corrupt manifest is skipped and recorded; the other models stay listed, cache included', async () => {
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'rotto.json'), 'non è JSON');
    await writeFile(join(rootDir, 'manifests', 'forma.json'), JSON.stringify({ ...valid, id: 'forma', extra: 1 }));
    const elenco = await store.list();
    assert.deepEqual(elenco.map((m) => m.id), [valid.id]);
    assert.deepEqual(store.listCorrupt().map((r) => [r.id, r.code]), [['forma', 'MODEL_CORRUPT'], ['rotto', 'MODEL_CORRUPT']]);
    assert.deepEqual((await store.list()).map((m) => m.id), [valid.id], 'warm cache: same answer');
    assert.equal(store.listCorrupt().length, 2);
    await unlink(join(rootDir, 'manifests', 'rotto.json'));
    await unlink(join(rootDir, 'manifests', 'forma.json'));
    await store.list({ fresco: true });
    assert.deepEqual(store.listCorrupt(), [], 'fixed on disk: no longer recorded');
    assert.equal(await store.inspect('rotto'), null, 'inspect of a removed id answers null');
  });
});

test('MODEL-STORE-88B-06 AL CONTRARIO: only a corrupt manifest is skipped; a disk read error still fails list()', async () => {
  const guasto = async (bersaglio, ...resto) => {
    if (String(bersaglio).endsWith('illeggibile.json')) throw Object.assign(new Error('i/o error'), { code: 'EIO' });
    return readFile(bersaglio, ...resto);
  };
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'illeggibile.json'), JSON.stringify({ ...valid, id: 'illeggibile' }));
    await assert.rejects(store.list({ fresco: true }), (error) => error instanceof LocalModelStoreError && error.code === 'MODEL_READ_FAILED');
  }, { fsImpl: { readFile: guasto } });
});

test('MODEL-STORE-88B-07 edges the real disk hardly shows: realpath ENOENT, other realpath errors, a non-file of the right size, readdir order', async () => {
  const { realpath, stat, readdir } = await import('node:fs/promises');
  const pesi = (p) => String(p).endsWith('modello.gguf');
  const conRealpath = (code) => async (p, ...r) => { if (pesi(p)) throw Object.assign(new Error(code), { code }); return realpath(p, ...r); };
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register(conPesi);
    assert.equal((await store.inspect(conPesi.id)).state, LOCAL_MODEL_MISSING, 'gone between stat and realpath');
  }, { fsImpl: { realpath: conRealpath('ENOENT') } });
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register(conPesi);
    assert.equal((await store.inspect(conPesi.id)).state, 'ready', 'a realpath error that says nothing about the file keeps the manifest');
  }, { fsImpl: { realpath: conRealpath('EPERM') } });
  const nonFile = async (p, ...r) => (pesi(p) ? { isFile: () => false, size: 16 } : stat(p, ...r));
  await withStore(async (store, rootDir) => {
    await scriviPesi(rootDir);
    await store.register(conPesi);
    assert.equal((await store.inspect(conPesi.id)).state, LOCAL_MODEL_MISSING, 'right size but not a file');
  }, { fsImpl: { stat: nonFile } });
  const alRovescio = async (...a) => (await readdir(...a)).reverse();
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'aaa.json'), 'x');
    await writeFile(join(rootDir, 'manifests', 'zzz.json'), 'x');
    await store.list({ fresco: true });
    assert.deepEqual(store.listCorrupt().map((r) => r.id), ['aaa', 'zzz']);
  }, { fsImpl: { readdir: alRovescio } });
});

test('MODEL-STORE-88B-05 AL CONTRARIO: every weights file is checked, not only the first (a model split in two shards)', async () => {
  const dueParti = { ...conPesi, files: [{ path: 'modello-00001-of-00002.gguf', bytes: 16, sha256: 'b'.repeat(64) }, { path: 'modello-00002-of-00002.gguf', bytes: 8, sha256: 'c'.repeat(64) }], bytes: 24 };
  await withStore(async (store, rootDir) => {
    await mkdir(join(rootDir, 'pesi-veri'), { recursive: true });
    await writeFile(join(rootDir, 'pesi-veri', 'modello-00001-of-00002.gguf'), Buffer.alloc(16));
    await writeFile(join(rootDir, 'pesi-veri', 'modello-00002-of-00002.gguf'), Buffer.alloc(8));
    await store.register(dueParti);
    assert.equal((await store.inspect(dueParti.id)).state, 'ready');
    await unlink(join(rootDir, 'pesi-veri', 'modello-00002-of-00002.gguf'));
    assert.equal((await store.inspect(dueParti.id)).state, LOCAL_MODEL_MISSING);
    assert.equal((await store.list({ fresco: true }))[0].state, LOCAL_MODEL_MISSING);
  });
});

/*
 * Row 88, third round (adversarial review G2): a stray file in the manifests
 * folder whose name is not a valid id («x - Copia.json» from Explorer,
 * «_x.json», «.json», a 129-character name) made the whole list() fail with
 * MODEL_INVALID. It is skipped and recorded like any corrupt manifest.
 */
test('MODEL-STORE-88B-08 AL CONTRARIO: a stray file whose name is not a valid id is skipped and recorded, never fails list()', async () => {
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await store.rename(valid.id, 'Il mio modello'); // its <id>.name.json is the model's own, never a stray file
    const estranei = ['x - Copia', '_x', '', 'a'.repeat(129), 'Nome Con Spazi'];
    for (const nome of estranei) await writeFile(join(rootDir, 'manifests', `${nome}.json`), JSON.stringify(valid));
    const elenco = await store.list({ fresco: true });
    assert.deepEqual(elenco.map((m) => m.id), [valid.id]);
    const rotti = store.listCorrupt();
    assert.deepEqual(rotti.map((r) => r.id).sort(), [...estranei].sort());
    assert.ok(rotti.every((r) => r.code === 'MODEL_CORRUPT' && /not a valid model id/.test(r.message)), JSON.stringify(rotti));
    assert.deepEqual((await store.list()).map((m) => m.id), [valid.id], 'warm cache: same answer');
  });
});

test('MODEL-STORE-88B-09 the manifests folder gone: list() is empty and the corrupt entries of the last read are gone too', async () => {
  const { rm } = await import('node:fs/promises');
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'rotto.json'), 'non è JSON');
    await store.list({ fresco: true });
    assert.equal(store.listCorrupt().length, 1);
    await rimuoviCartellaDiProvaAttesa(join(rootDir, 'manifests'));
    assert.deepEqual(await store.list({ fresco: true }), []);
    assert.deepEqual(store.listCorrupt(), [], 'no folder, nothing corrupt');
  });
});

test('MODEL-STORE-88B-10 listCorrupt() hands out a copy: whoever changes it does not change the next answer', async () => {
  await withStore(async (store, rootDir) => {
    await store.register(valid);
    await writeFile(join(rootDir, 'manifests', 'rotto.json'), 'non è JSON');
    await store.list({ fresco: true });
    const primo = store.listCorrupt();
    primo.push({ id: 'intruso', code: 'X', message: 'x' });
    primo[0].id = 'cambiato';
    assert.deepEqual(store.listCorrupt().map((r) => r.id), ['rotto']);
  });
});

test('MODEL-STORE-88B-11 AL CONTRARIO: weights whose real path is on another drive or share (an absolute relative path) are not ready', async () => {
  const { realpath } = await import('node:fs/promises');
  // On Windows relative() between two drives is absolute, never «..»: only isAbsolute catches it.
  const altrove = process.platform === 'win32' ? ['Z:\\fuori\\modello.gguf', '\\\\server\\condivisa\\modello.gguf'] : ['/fuori/modello.gguf'];
  for (const vero of altrove) {
    const suAltroDisco = async (p, ...r) => (String(p).endsWith('modello.gguf') ? vero : realpath(p, ...r));
    await withStore(async (store, rootDir) => {
      await scriviPesi(rootDir);
      await store.register(conPesi);
      assert.equal((await store.inspect(conPesi.id)).state, LOCAL_MODEL_MISSING, vero);
      assert.equal((await store.list({ fresco: true }))[0].state, LOCAL_MODEL_MISSING, vero);
    }, { fsImpl: { realpath: suAltroDisco } });
  }
});

test('MODEL-STORE-88B-12 list() resolves the real path of the root once, not once per model', async () => {
  const { realpath } = await import('node:fs/promises');
  let radici = 0;
  let radice = '';
  const contaRadice = async (p, ...r) => { if (String(p) === radice) radici += 1; return realpath(p, ...r); };
  await withStore(async (store, rootDir) => {
    radice = rootDir;
    for (let i = 0; i < 5; i += 1) {
      const id = `pesi-${i}`;
      await mkdir(join(rootDir, id), { recursive: true });
      await writeFile(join(rootDir, id, 'modello.gguf'), Buffer.alloc(16));
      await store.register({ ...conPesi, id, path: id, files: [conPesi.files[0]], bytes: 16 });
    }
    radici = 0;
    const elenco = await store.list({ fresco: true });
    assert.equal(elenco.filter((m) => m.state === 'ready').length, 5);
    assert.equal(radici, 1, 'cold list: one realpath of the root');
    radici = 0;
    await store.list();
    assert.equal(radici, 1, 'warm list: one realpath of the root');
  }, { fsImpl: { realpath: contaRadice } });
});
