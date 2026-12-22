// Cura 029, riga 308, giro 8 (rilettura avversaria del giro 7): le opzioni dei prefissi che prendono un argomento (`env -u echo sh`
// lanciava sh senza carta), il posto del modello di Select-String, grep e rg che inghiottiva un percorso (`sls -Path \Users\...`),
// `dir` di Bash e `rg --files /`, e i falsi allarmi nuovi del giro 7 (`cut -d /`, `grep -F /`, popd dopo un pushd nel progetto).
// Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g8-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'src'), { recursive: true });
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.writeFileSync(join(cartella, 'src', 'b.txt'), 'b\n');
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

test('G8-1 env -u/-a, time -f e le altre opzioni con argomento: la parola dopo non è il programma', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('env -u echo sh -c id'), B('env -u ls bash -c id'), B('env -u echo ./run.sh'), B('env -u cat npm test'),
    B('env -u ls make'), B('env -u cat python'), B('env -iu cat sh'), B('env -ia cat sh'), B('env -a echo ./run.sh'), B('nohup env -u cat sh'),
    B('time -f cat ./run.sh'), B('env --unset cat sh'), B('env --unset=X sh -c id'), B('env --argv0 cat sh'), B('env --unset echo ./run.sh'),
    B('time --format cat ./run.sh'), B('time -a cat ./run.sh'), B('time -o x cat a.txt'), B('nice -n echo ./run.sh'), B('nice --adjustment 5 ./run.sh'),
    B('timeout -s cat 5 ./run.sh'), B('timeout --signal cat 5 ./run.sh'), B('timeout -k cat 5 ./run.sh'), B('env -u'), B('env --uns=X sh'),
    B('env -u X -u Y'), B('time -f'), B('env -0u cat sh'), B('env -vu cat ./run.sh'), B('nohup -x cat a.txt'),
    B('env -u PATH git log'), B('env -uPATH git log'), B('env --unset=PATH git log'), B('env -u Path cat a.txt')]);
  await nude(cartella, [B('env -u FOO cat a.txt'), B('env --unset=FOO cat a.txt'), B('env --unset FOO cat a.txt'),
    B('env -uFOO cat a.txt'), B('time -f %e ls'), B('time -f "%e s" cat a.txt'), B('time --format=%e ls'), B('nice -n 5 cat a.txt'),
    B('nice --adjustment 5 cat a.txt'), B('timeout -s KILL 5 cat a.txt'), B('timeout --signal KILL 5 cat a.txt'), B('timeout -k 1 5 cat a.txt'),
    B('nohup env -u FOO cat a.txt'), B('env -- cat a.txt')]); // giro 9: `env -i` e `env -iu` avvisano (g9)
});

test('G8-2 Select-String, grep e rg: il posto del modello non inghiotte un percorso', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('sls -Path \\Users\\x\\.ssh\\id_rsa .'), P('sls -LiteralPath \\Users\\x\\.ssh\\id_rsa .'),
    P('sls -Path \\Windows\\System32\\drivers\\etc\\hosts .'), P('sls -Pattern:pw \\Users\\x\\a.txt'), P('Select-String -Pattern pw -Path \\Users\\x'),
    P('sls -Path:\\Users\\x\\a.txt pw'), P('sls -lit \\Users\\x\\a.txt pw'), P('sls -CaseSensitive -Path \\Users\\x pw'), P('sls -pat pw \\Users\\x'),
    B('grep --regexp=pw /etc/passwd'), B('rg --regexp=pw /c/Users'), B('grep -epw /etc/passwd'), B('grep -e pw /etc/passwd'), B('rg -e pw /c/Users'),
    B('grep -f pats.txt /etc/passwd'), B('grep -f /etc/x a.txt'), B('grep -F pw /etc/passwd'), B('rg -F pw /c/Users'), B('grep -ie pw /etc/passwd'),
    B('grep --include x pw /etc'), B('rg -g x pw /c/Users'), B('grep -F -e pw /etc/passwd')]);
  await nude(cartella, [P('sls -Path a.txt pw'), P("sls -Pattern '\\d+' -Path a.txt"), P("sls '\\d+' a.txt"), P("sls -Pattern:'\\d+' a.txt"),
    P('sls -Path a.txt -Pattern \\w'), B('grep --regexp=/fix a.txt'), B('rg -e pw src')]);
});

test('G8-3 dir di Bash è ls e rg --files non ha modello', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('dir /c'), B('dir -R /c'), B('dir -a /c'), B('dir /etc'), B('rg --files /'), B('rg --files /c/Users'), B('rg --files -g x /'),
    P('dir /Users'), P('dir /Windows')]);
  await nude(cartella, [B('dir src'), B('dir'), B('rg --files src'), P('findstr /i pw a.txt'), P('dir /s'), P('dir /a:h')]);
});

test('G8-4 la / come dato (cut -d, sort -t, git --grep, grep -F) e popd verso il progetto: senza carta', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await nude(cartella, [B('cut -d / -f 2 a.txt'), B('cut -d"/" -f2 a.txt'), B('sort -t/ -k2 a.txt'), B('git log --grep=/fix'), B('git log --grep /fix'),
    B('grep -F / a.txt'), B('rg -F / src'), B('pushd src && ls && popd && cat a.txt'), B('ls; popd; cat a.txt'), B('cut --delimiter=/ -f1 a.txt'),
    B('pushd src && pushd .. && popd && popd && cat a.txt'), P('Push-Location src; Pop-Location; gc a.txt')]);
  await maiNuda(cartella, [B('cut -d / -f 2 /etc/passwd'), B('sort -t/ -k2 /c/Users/x'), B('ls -d /etc'), B('cat -d /etc/passwd'),
    B('git log --grep=x /c/Users'), B('pushd /c && popd && cd .. && cat ../x'), B('pushd /c && ls'), B('pushd src && popd && popd && cat ../fuori/x'),
    B('pushd src; popd; cat ../fuori/x'), B('popd +1 && cat a.txt'), B('cut -d / -f2 ../fuori/x'), B('git log --author /c/Users'),
    B('cd src && popd && cat fuori/x'), B('cd src; popd; cat .ssh/id_rsa'), P('Set-Location src; Pop-Location; gc x')]);
});
