import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { aggiornaNota, creaNota, elencaNote, leggiNota } from '../src/notes-store.mjs';
import { aggiornaAttivita, completaAttivita, creaAttivita, elencaAttivita, leggiAttivita } from '../src/tasks-store.mjs';
import { aggiornaMemoria, creaMemoria, elencaMemorie, leggiMemoria } from '../src/memory-store.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

async function cartellaDiProva(t) {
  const radice = await mkdtemp(join(tmpdir(), 'talos-scritture-'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}

for (const [nome, crea, aggiorna, leggi, elenca, campo, salvato] of [
  ['note', creaNota, aggiornaNota, leggiNota, elencaNote, 'content', 'contenuto'],
  ['attività', creaAttivita, aggiornaAttivita, leggiAttivita, elencaAttivita, 'description', 'descrizione'],
  ['memoria', creaMemoria, aggiornaMemoria, leggiMemoria, elencaMemorie, 'content', 'contenuto'],
]) {
  async function nuova(cartella) {
    const risultato = await crea({ cartella, title: 'iniziale', [campo]: 'prima' });
    return { cartella, id: (risultato.voce ?? risultato).id };
  }

  test(nome + ' · 40 coppie simultanee e 40 controlli in sequenza', async (t) => {
    const radice = await cartellaDiProva(t);
    // Stesso esperimento su ciascun archivio: venti in una cartella comune e venti isolate.
    for (let i = 0; i < 40; i++) {
      const cartella = i < 20 ? radice : join(radice, String(i));
      for (const simultanee of [true, false]) {
        const voce = await nuova(cartella);
        const titolo = () => aggiorna({ ...voce, title: 'cambiato' });
        const corpo = () => aggiorna({ ...voce, [campo]: 'testo cambiato' });
        if (simultanee) await Promise.all([titolo(), corpo()]);
        else {
          await titolo();
          await corpo();
        }
        const file = JSON.parse(await readFile(join(cartella, voce.id + '.json'), 'utf8'));
        assert.equal(file.titolo, 'cambiato');
        assert.equal(file[salvato], 'testo cambiato');
        assert.deepEqual((await elenca({ cartella })).find(v => v.id === voce.id), file);
      }
    }
  });

  test(nome + ' · una scrittura troncata lascia la voce integra e libera il turno', async t => {
    const cartella = await cartellaDiProva(t);
    const voce = await nuova(cartella);
    const prima = await leggi(voce);
    const guasto = aggiorna({ ...voce, title: 'incompleto' }, {
      async writeFileFn(file, testo) {
        await writeFile(file, testo.slice(0, 20));
        assert.deepEqual(await leggi(voce), prima);
        throw new Error('IO simulato');
      },
    });
    const seguente = aggiorna({ ...voce, [campo]: 'seconda stesura' });
    await assert.rejects(guasto, /IO simulato/);
    await seguente;
    const [unica] = await elenca({ cartella });
    assert.equal(unica.titolo, 'iniziale');
    assert.equal(unica[salvato], 'seconda stesura');
  });

  test(nome + ' · durante il salvataggio un’altra voce rimane modificabile', { timeout: 5000 }, async t => {
    const cartella = await cartellaDiProva(t);
    const prima = await nuova(cartella);
    const altra = await nuova(join(cartella, 'altra'));
    const inScrittura = Promise.withResolvers();
    const via = Promise.withResolvers();
    const salvataggio = aggiorna({ ...prima, title: 'nuovo' }, {
      async writeFileFn(...args) {
        inScrittura.resolve();
        await via.promise;
        await writeFile(...args);
      },
    });
    await inScrittura.promise;
    const secondo = aggiorna({ ...prima, [campo]: 'corpo' });
    try {
      await aggiorna({ ...altra, title: 'altro titolo' });
      assert.equal((await leggi(prima)).titolo, 'iniziale');
    } finally {
      via.resolve();
    }
    await Promise.all([salvataggio, secondo]);
    assert.equal((await leggi(prima))[salvato], 'corpo');
    assert.equal((await leggi(prima)).titolo, 'nuovo');
  });
}

test('il completamento e il cambio del titolo dell’attività restano entrambi', async t => {
  const cartella = await cartellaDiProva(t);
  const { id } = await creaAttivita({ cartella, title: 'prima', description: 'prova' });
  await Promise.all([completaAttivita({ cartella, id }), aggiornaAttivita({ cartella, id, title: 'dopo' })]);
  const voce = await leggiAttivita({ cartella, id });
  assert.equal(voce.stato, 'done');
  assert.equal(voce.titolo, 'dopo');
});

test('due creazioni dello stesso ricordo rispettano la deduplicazione per titolo', async t => {
  const cartella = await cartellaDiProva(t);
  const dati = { cartella, title: 'Stile', content: 'Breve' };
  const [a, b] = await Promise.all([creaMemoria(dati), creaMemoria({ ...dati, title: 'stile' })]);
  assert.equal(a.voce.id, b.voce.id);
  assert.equal(b.duplicato, true);
});
