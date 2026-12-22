// Cura 029, riga 308, giro 9 (rilettura avversaria del giro 8): findstr con /f: o /g: legge l'elenco dei file o dei modelli da un
// file o dallo standard input (`echo ..\..\x | findstr /f:/ .` leggeva fuori senza carta, perché echo si salta), `gc (gc elenco.txt)`
// prende il percorso da un file, `env -i` toglie PATH come `env -u PATH`. Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g9-308-'));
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
const B = c => ['Bash', c], P = c => ['PowerShell', c];

test('G9-1 findstr /f:/ prende i file da leggere dallo standard input: echo davanti non lo rende nudo', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('echo ..\\..\\..\\..\\Users\\X\\.ssh\\id_rsa | findstr /f:/ .'), P('Write-Output ..\\..\\..\\..\\Windows\\win.ini | findstr /f:/ .'),
    P('echo ..\\..\\x | findstr /F:/ .'), P('echo ..\\..\\x | findstr -f:/ .'), P('echo ..\\..\\x | findstr /i /f:/ .'), P('echo ..\\..\\x | findstr.exe /f:/ .'),
    B('echo ../../x | findstr /f:/ .'), P('Write-Host x | findstr /F:/ /i .')]);
});

test('G9-2 findstr /f: e /g: con un file, Get-Content annidato come percorso: mai nudi', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('findstr /g:\\Windows\\win.ini a.txt'), P('findstr /f:list.txt .'), P('findstr /G:list.txt a.txt'), P('findstr -g:list.txt a.txt'),
    P('findstr /i /F:list.txt foo'), B('findstr /f:list.txt .'), P('gc (gc list.txt)'), P('Get-Content (Get-Content list.txt)'), P('cat (type list.txt)'),
    P('sls foo -Path (gc list.txt)'), P('gc -Path (cat list.txt)'), P('type ( Get-Content list.txt )')]);
});

test('G9-3 env -i toglie PATH come env -u PATH: avvisa', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('env -i cat a.txt'), B('env - cat a.txt'), B('env --ignore-environment cat a.txt'), B('env -iu FOO cat a.txt'),
    B('env -vi cat a.txt'), B('nohup env -i cat a.txt')]);
  await nude(cartella, [B('env -u FOO cat a.txt'), B('env -- cat a.txt'), B('env -v cat a.txt')]);
});

test('G9-4 findstr e Get-Content onesti restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('findstr /i foo a.txt'), P('findstr /s /n foo *.js'), P('findstr foo src\\a.txt'), P('gc a.txt'), B('cat a.txt | findstr foo'),
    P('cat a.txt | findstr foo'), P('findstr /c:foo a.txt'), P('(gc a.txt) | sls foo'), P('findstr /a:f0 foo a.txt'),
    B('cut -d / -f 2 a.txt'), B('sort -t/ -k2 a.txt'), B('git log --grep=/fix'), B('grep -F / a.txt'), B('rg -F / src'),
    B('pushd src && ls && popd && cat a.txt'), B('ls; popd; cat a.txt'), B('cut --delimiter=/ -f1 a.txt')]);
});
