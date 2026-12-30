import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaRegistroNotifiche } from '../src/notifiche-registro.mjs';

const istante = '2026-12-26T09:00:00.000Z';
async function impostazioni(t) {
  const dir = await mkdtemp(join(tmpdir(), 'p7-notifiche-'));
  t.after(() => rimuoviCartellaDiProvaAttesa(dir));
  return { file: join(dir, 'notifiche.jsonl'), adesso: () => Date.parse(istante) };
}

test('P7 a current cursor skips sorting and still counts all unresolved requests', async (t) => {
  const r = creaRegistroNotifiche(await impostazioni(t));
  await r.scrivi({ id: 'p7:a', fatto: 'domanda' });
  await r.scrivi({ id: 'p7:b', fatto: 'fiducia-cartella' });
  const ultima = await r.scrivi({ id: 'p7:c', fatto: 'fine' });

  // Escludi gli ordinamenti per la potatura in scrittura, misura solo le due letture.
  const sort = Array.prototype.sort;
  const dimensioni = [];
  let vuota, una;
  try {
    Array.prototype.sort = function (...args) {
      if (this[0]?.id?.startsWith?.('p7:')) dimensioni.push(this.length);
      return sort.apply(this, args);
    };
    vuota = await r.elenco({ dopo: 3 });
    una = await r.elenco({ dopo: 2 });
  } finally { Array.prototype.sort = sort; }
  assert.deepEqual(vuota, { voci: [], altre: false, ultimoSeq: 3, totaleDaFare: 2 });
  assert.deepEqual(una, { ...vuota, voci: [ultima] });
  assert.deepEqual(dimensioni, []);
});

test('P7 the page follows updated sequence numbers and the notices count requests outside it', async (t) => {
  const opzioni = await impostazioni(t);
  const r = creaRegistroNotifiche(opzioni);
  const avvisi = [];
  r.ascolta(({ voce, ultimoSeq, totaleDaFare }) => avvisi.push([voce.id, ultimoSeq, totaleDaFare]));
  await r.scrivi({ id: 'a', fatto: 'approvazione' });
  await r.scrivi({ id: 'b', fatto: 'domanda' });
  await r.scrivi({ id: 'c', fatto: 'fiducia-cartella' });
  const [vista] = await r.segnaViste(['a']);
  const [risolta] = await r.risolvi((v) => v.id === 'c');
  assert.deepEqual(avvisi, [['a', 1, 1], ['b', 2, 2], ['c', 3, 3], ['a', 4, 3], ['c', 5, 2]]);
  for (const registro of [r, creaRegistroNotifiche(opzioni)]) {
    const totale = { ultimoSeq: 5, totaleDaFare: 2 };
    assert.deepEqual(await registro.riassunto(), totale);
    assert.deepEqual(await registro.elenco({ dopo: 2, limite: 0 }), { voci: [vista], altre: true, ...totale });
    assert.deepEqual(await registro.elenco({ dopo: 4 }), { voci: [risolta], altre: false, ...totale });
    assert.deepEqual((await registro.elenco()).voci.map((v) => v.id), ['b', 'a', 'c']);
  }
});

test('P7 a pruned cursor restarts before pagination and equal sequences retain file order', async (t) => {
  const opzioni = await impostazioni(t);
  const righe = [['a', 1], ['b', 4], ['c', 3], ['d', 3], ['e', 2]].map(([id, seq]) => ({
    id, seq, fatto: id === 'a' ? 'domanda' : 'fine', istante, stato: { visto: false, risolto: false },
  }));
  await writeFile(opzioni.file, righe.map((v) => JSON.stringify(v)).join('\n') + '\n');
  const r = creaRegistroNotifiche({ ...opzioni, tettoVoci: 4 });
  assert.deepEqual(await r.elenco({ dopo: 1, limite: 2 }), {
    voci: [righe[0], righe[2]], altre: true, ultimoSeq: 4, totaleDaFare: 1, ripartito: true,
  });
  assert.deepEqual(await r.elenco({ dopo: 2 }), {
    voci: [righe[2], righe[3], righe[1]], altre: false, ultimoSeq: 4, totaleDaFare: 1,
  });
});
