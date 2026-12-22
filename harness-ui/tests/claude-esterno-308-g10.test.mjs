// Cura 029, riga 308, giro 10 (rilettura avversaria del giro 9): findstr passa a un elenco chiuso di opzioni innocue (lettere
// b e i l m n o p r s v x, `c:testo`, `a:` con due cifre esadecimali, attaccate tra loro); ogni altro argomento che parte da `/` o `-`
// (`/a:0f/f:/`, `/i/f:/`, `/off/f:/`, `/d:..\x`) rende il comando «ignoto». La lettura annidata avvisa anche con più parentesi
// (`gc ((gc list.txt))`). Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g10-308-'));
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

test('G10-1 findstr: ogni opzione fuori dall elenco chiuso, anche attaccata dopo /a: o tra apici, avvisa', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('findstr /a:0f/f:/ .'), P('echo ..\\..\\x | findstr /a:0f/f:/ .'), P('findstr /a:0f/f:list.txt .'), P('findstr /a:0f/g:list.txt .'),
    P('echo ..\\..\\x | findstr /a:0f/g:/ .'), P('echo ..\\..\\x | findstr /i/f:/ .'), P('echo ..\\..\\x | findstr /off/f:/ .'), P('echo ..\\..\\x | findstr "/f:/" .'),
    P("echo ..\\..\\x | findstr '/f:/' ."), P('findstr /d:..\\x foo *.txt'), P('findstr /D:..\\x foo *.txt'), P('echo ..\\..\\x | findstr /a:0fi/f:/ .'),
    P('echo ..\\..\\x | findstr /i-f:/ .'), P('echo ..\\..\\x | findstr /N/F:/ .'), P('echo ..\\..\\x | findstr /A:0F/F:/ .'), P('findstr /a:zz foo a.txt'),
    P('findstr /i /n /g:list.txt a.txt'), B('echo ../../x | findstr /a:0f/f:/ .'), B('echo ../../x | findstr "/i/f:/" .'), B('findstr /a:0f/g:list.txt .')]);
});

test('G10-2 lettura annidata con una o più parentesi, anche con spazi: mai nuda', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc ((gc list.txt))'), P('gc (((gc x)))'), P('gc -Path ((gc x))'), P('gc -LiteralPath ((Get-Content x))'), P('sls foo ((gc list.txt))'),
    P('gc ( ( gc list.txt ) )'), P('Get-Content ((type list.txt))'), P('gc -Path (echo (gc list.txt))'),
    P('gc (gc list.txt)'), P('Get-Content (Get-Content list.txt)'), P('cat (type list.txt)'), P('sls foo -Path (gc list.txt)'), P('gc -Path (cat list.txt)'),
    P('type ( Get-Content list.txt )')]);
});

test('G10-3 findstr onesti e echo di una lettura restano senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [P('findstr foo a.txt'), P('findstr /i /n foo a.txt'), P('findstr /s /n foo src\\a.txt'), P('findstr /c:"a b" a.txt'),
    P('findstr /a:0f foo a.txt'), P('cat a.txt | findstr foo'), B('cat a.txt | findstr foo'), P('findstr /I /N /C:foo a.txt'),
    P('findstr /c:a/f:/ a.txt'), P('findstr /b /e /l /r /v /x /m /o /p foo a.txt'), B('findstr /i foo a.txt'),
    P('echo (gc a.txt)'), P('Write-Output (gc a.txt)'), P('(gc a.txt) | sls foo'), P('gc a.txt')]);
});
