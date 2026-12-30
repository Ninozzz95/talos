import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { banco, manca } from './aiuto/banco-annullo.mjs';

/*
 * 22/12/2026, cura 0.2.10 — i file che alla foto erano ignorati si chiedono a git con una domanda sola, sui percorsi esatti. Una risposta che
 * non si capisce per intero vale «erano tutti ignorati»: il file resta, mai cancellato.
 */
const eLaDomanda = (argomenti) => argomenti.includes('check-ignore');
const risponde = (codice, uscita = '') => ({ codice, stdout: Buffer.from(uscita), stderr: '', assente: false });

/** Prima del turno 1 `regole` è il `.gitignore`; nel turno la shell lo svuota e fa nascere `nati`. */
async function turnoCheSvuotaLeRegole(b, regole, nati) {
  await b.metti('.gitignore', regole);
  await b.scrive(1, null, async () => {
    await writeFile(join(b.progetto, '.gitignore'), '# niente\n');
    for (const rel of nati) await b.metti(rel, 'x');
  });
}

test('IGN-01 sessanta file nuovi: un solo git, e l\'elenco giusto', async () => {
  const b = await banco({ passante: true });
  try {
    const nati = Array.from({ length: 60 }, (_, i) => `f${String(i).padStart(2, '0')}.${i % 2 ? 'loc' : 'txt'}`);
    await turnoCheSvuotaLeRegole(b, '*.loc\n', nati);
    b.comandi.length = 0;
    const resta = await b.resta(1);
    assert.equal(b.comandi.filter(eLaDomanda).length, 1);
    assert.deepEqual(resta.filter((x) => x.endsWith(':non-nella-foto')), nati.filter((n) => n.endsWith('.loc')).map((n) => `${n}:non-nella-foto`));
    assert.equal(resta.length, 61, 'gli altri li ha fatti la shell: restano con un altro motivo');
  } finally { await b.via(); }
});

test('IGN-02 nomi strani, regola con «!» e `.gitignore` annidato', async () => {
  const b = await banco();
  try {
    const allora = ['con spazio.loc', '[a].loc', '#x.loc', '!x.loc', 'però.loc', 'sub/locale.dat', '-n.loc'];
    const nuovi = ['tenuto.loc', '[a].txt', '#x', '!x', 'locale.dat', 'sub/tenuto.loc'];
    await b.metti('sub/.gitignore', 'locale.dat\n');
    await turnoCheSvuotaLeRegole(b, '*.loc\n!tenuto.loc\n', [...allora, ...nuovi]);
    await writeFile(join(b.progetto, 'sub', '.gitignore'), '# niente\n');
    const detti = (await b.resta(1)).filter((x) => x.endsWith(':non-nella-foto')).map((x) => x.slice(0, -':non-nella-foto'.length));
    assert.deepEqual(detti.sort(), allora.sort());
  } finally { await b.via(); }
});

for (const [nome, esito, resta] of [
  ['codice 1 e nessuna uscita: nessuno era ignorato', risponde(1), []],
  ['codice 128', risponde(128), ['a.txt', 'b.txt']],
  ['git ucciso a metà', risponde(-1, './a.txt\0'), ['a.txt', 'b.txt']],
  ['codice 0 e uscita vuota', risponde(0), ['a.txt', 'b.txt']],
  ['codice 1 con un\'uscita', risponde(1, './a.txt\0'), ['a.txt', 'b.txt']],
  ['un nome mai chiesto', risponde(0, './a.txt\0./estraneo\0'), ['a.txt', 'b.txt']],
  ['un\'uscita troncata', risponde(0, './a.txt\0./b.t'), ['a.txt', 'b.txt']],
  ['l\'ultimo nome senza la fine', risponde(0, './a.txt\0./b.txt'), ['a.txt', 'b.txt']],
]) {
  test(`IGN-03 ${nome}: restano ${resta.length} file`, async () => {
    const b = await banco({ passante: true });
    try {
      await b.metti('.gitignore', '*.loc\n');
      await b.scrive(1, '.gitignore', '# niente\n');
      await b.scrive(1, 'a.txt', 'a');
      await b.scrive(1, 'b.txt', 'b');
      b.quando.git = ({ argomenti }) => (eLaDomanda(argomenti) ? esito : null);
      const r = await b.annulla(1);
      assert.deepEqual(r.senzaCopia.sort(), resta);
      for (const rel of ['a.txt', 'b.txt']) assert.equal(await manca(join(b.progetto, rel)), !resta.includes(rel), rel);
    } finally { await b.via(); }
  });
}
