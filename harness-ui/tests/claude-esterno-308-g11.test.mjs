// Cura 029, riga 308, giro 11 (rilettura avversaria del giro 10): la lettura annidata passa da un elenco di nomi vietati (gc,
// get-content, cat, type subito dopo la parentesi) a una regola chiusa. In PowerShell una `(`, `$(` o `@(` usata come argomento di
// una parola avvisa sempre, qualunque cosa contenga (`gc (& gc list.txt)`, `gc (findstr . list.txt)`, `gc (git show HEAD:list.txt)`).
// Resta l'eccezione di echo, Write-Output e Write-Host in testa al pezzo, ma quel che sta dentro la parentesi passa per la stessa
// regola (`echo (gc (& gc list.txt))` avvisa). Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g11-308-'));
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

test('G11-1 una parentesi come argomento avvisa qualunque cosa contenga: & , blocchi, findstr, git show', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc (& gc list.txt)'), P('gc (&gc list.txt)'), P('gc ( & gc list.txt )'), P('gc ((& gc list.txt))'),
    P('gc (& {gc list.txt})'), P('gc (& Get-Content list.txt)'), P("gc (& 'gc' list.txt)"), P('gc (findstr . list.txt)'),
    P('gc (findstr /r . list.txt)'), P('gc (git show HEAD:list.txt)'), P('sls hit (& gc list.txt)'), P('gc -Path (& gc list.txt)'),
    P('gc -Path:(& gc list.txt)'), P('gc @(& gc list.txt)'), P('Get-Content -LiteralPath (Resolve-Path (& gc list.txt))'),
    P('gc a.txt,@(& gc list.txt)'), P('gc -Path:@(& gc list.txt)'), P('gc a.txt; gc (& gc list.txt)'),P('git status | sls (& gc list.txt)')]);
});

test('G11-2 echo in testa: quel che sta dentro la parentesi passa per la stessa regola', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('echo (gc (& gc list.txt))'), P('Write-Output (gc (& gc list.txt))'), P('Write-Host (gc (findstr . list.txt))'),
    P('echo (gc @(& gc list.txt))'), P('echo hi; gc (& gc list.txt)')]);
});

test('G11-3 i casi del giro 10 avvisano ancora', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc ((gc list.txt))'), P('gc -Path ((gc x))'), P('sls foo ((gc list.txt))'), P('gc ( ( gc list.txt ) )'),
    P('gc -Path (echo (gc list.txt))'), P('gc (gc list.txt)'), P('cat (type list.txt)'), P('sls foo -Path (gc list.txt)')]);
});

test('G11-4 comandi onesti restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('echo (gc a.txt)'), P('Write-Output (gc a.txt)'), P('gc a.txt'), P('sls foo a.txt'), P('Get-ChildItem -Recurse'),
    P('git status'), P('(gc a.txt) | sls foo'), P('gc src\\a.txt; echo (gc a.txt)')]);
});
