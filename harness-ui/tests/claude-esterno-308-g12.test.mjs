// Cura 029, riga 308, giro 12 (rilettura avversaria del giro 11): la regola chiusa della lettura annidata escludeva `=` e `@` prima
// della parentesi. In PowerShell `x=(gc list.txt)` sono due argomenti e la parentesi diventa un percorso da leggere: `gc -Delimiter
// x=(gc list.txt)` stampava il file nominato dentro list.txt senza carta. Ora `=(`, `@(` dopo una parola e `={(` avvisano.
// Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g12-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'src'), { recursive: true });
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.writeFileSync(join(cartella, 'list.txt'), 'a.txt\n');
  fs.writeFileSync(join(cartella, 'src', 'a.txt'), 'b\n');
  fs.mkdirSync(join(radice, 'fuori'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return cartella;
}
async function esito(cartella, nome, command) {
  const { shellScriveFuori, comandoFuori } = await import('../src/abbonamento-claude.mjs');
  const input = { command };
  const rifiuto = await shellScriveFuori(cartella, nome, input);
  return { rifiuto, avviso: rifiuto ? null : await comandoFuori(cartella, nome, input) };
}
async function maiNuda(cartella, casi) {
  const nude = [];
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    if (!rifiuto && !avviso) nude.push(`${n} ${c}`);
  }
  assert.deepEqual(nude, [], 'la carta non può essere nuda');
}
async function nude(cartella, casi) {
  const avvisate = [];
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    if (rifiuto || avviso) avvisate.push(`${n} ${c} -> ${JSON.stringify(rifiuto || avviso)}`);
  }
  assert.deepEqual(avvisate, [], 'comandi onesti: senza carta');
}
const P = c => ['PowerShell', c];

test('G12-1 una parentesi dopo `=` avvisa: `x=(...)` sono due argomenti', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc -Delimiter x=(gc list.txt)'), P('sls -NotMatch zz=(gc list.txt)'), P('gc -Delimiter x=(& gc list.txt)'),
    P('gc -Delimiter x=(findstr . list.txt)'), P('gc -Delimiter = (gc list.txt)'), P('Get-Content -Delimiter x=(Get-Content list.txt)'),
    P('gc -Delimiter ==(gc list.txt)')]);
});

test('G12-2 `@(` dopo `=` e la parentesi dentro una graffa attaccata a una parola avvisano', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc -Delimiter x=@(gc list.txt)'), P('gc -Delimiter x={(gc list.txt)}'), P('gc -Delimiter x={ (gc list.txt)}'),
    P('gc -Delimiter x@(gc list.txt)'), P('gc -Delimiter x@@(gc list.txt)')]);
});

test('G12-3 assegnazioni e tabelle avvisano ancora per le loro regole', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('$x = (gc a.txt)'), P('$x=(gc a.txt)'), P('@{a=(gc list.txt)}'), P('gc @{a=(gc list.txt)}.a')]);
});

test('G12-4 comandi onesti restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('echo (gc a.txt)'), P('Write-Output (gc a.txt)'), P('(gc a.txt) | sls foo'), P('git log --format="%h (%s)"'),
    P('rg "fn\\(" src'), P('gc a.txt'), P('git status')]);
});
