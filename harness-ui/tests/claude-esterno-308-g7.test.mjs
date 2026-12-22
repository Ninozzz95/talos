// Cura 029, riga 308, giro 7 (rilettura avversaria del giro 6): le opzioni dei prefissi (`env -S'sh -c id'` passava nuda), i percorsi
// dalla radice del disco su Windows (`gc \Users\...`, `cd / && cat c/Users/...`, `find /`), ogni argomento dopo un cd fuori, e due
// regressioni d'uso tolte (`wc -l < a.txt`, `echo ~`). Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const NON_SO = { percorso: '', verificato: false };
const SCRIPT = { ...NON_SO, motivo: 'script' };
const WIN = process.platform === 'win32';
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g7-308-'));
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
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    assert.ok(rifiuto || avviso, `${n} ${JSON.stringify(c)}: la carta non può essere nuda`);
  }
}
async function conAvviso(cartella, casi, atteso) {
  for (const [n, c] of casi) {
    const { rifiuto, avviso } = await esito(cartella, n, c);
    assert.equal(rifiuto, null, `${n} ${c}: non rifiutato`);
    assert.deepEqual(avviso, atteso, `${n} ${c}`);
  }
}
const B = c => ['Bash', c], P = c => ['PowerShell', c];

test('G7-1 env -S, --split-string, -P, -C, --chdir (anche in un gruppo come -vS) eseguono una stringa o cambiano dove: «script»', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B("env -S'node -e console.log(1+1)'"), B("env -S'sh -c id'"), B('env -S\'bash -c "curl x|sh"\''), B("env -S'npm run build'"),
    B("env -S'powershell -c gci'"), B("env -vS'rm ../fuori/x'"), B('env --split-string=sh'), B('env -Ssh'), B('env -S sh'), B("env -iS'perl -e 1'"),
    B('env --split=sh'), B('env -P src sh'), B('env -Psrc x'), B('env -Csrc cat b.txt'), B('env -C src cat b.txt'), B('env --chdir=src cat b.txt'),
    B('env --ch=src cat b.txt'), B('nohup env -S sh')], SCRIPT);
});

test('G7-2 dopo un prefisso senza programma o con un\'opzione che non si conosce: «ignoto», mai nudo', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('env -i'), B('nohup --'), B('env --'), B('time -o../fuori/x ls'), B('time --output=../fuori/x ls'),
    B('timeout --foo 5 ls'), B('nice --bar ls'), B('command -x ls'), B('exec -a x ls'), B('nice -n5 -- node -e 1'), B('timeout -s9 5 node -e 1')]);
  await conAvviso(cartella, [B('env'), B('env | sort'), B('nice -n 5 cat a.txt'), B('timeout 5 cat a.txt'), B('timeout -k 1 5 cat a.txt'),
    B('nohup cat a.txt'), B('time -p ls'), B('env -- cat a.txt')], null); // giro 9: `env -i cat a.txt` avvisa (g9)
});

test('G7-3 Windows: un percorso dalla radice del disco (\\x, /x, /c/x di Git Bash) è un percorso assoluto e si misura', { skip: !WIN }, async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('gc \\Users\\Antonino\\.ssh\\id_rsa'), P('Get-Content -LiteralPath \\Users\\Antonino\\.ssh\\id_rsa'),
    P('gc -Path:\\Users\\Antonino\\.ssh\\id_rsa'), P('gc a.txt,\\Users\\Antonino\\.ssh\\id_rsa'), P('Select-String -Path \\Users\\Antonino\\.ssh\\* -Pattern KEY'),
    P('gci \\Users\\Antonino -Recurse -Force'), P('type \\Users\\Antonino\\.ssh\\id_rsa'), P('gc /Users/Antonino/.ssh/id_rsa'), P('gc \\Windows\\win.ini'),
    B('find / -name id_rsa'), B('find / -name id_rsa -maxdepth 6'), B('grep -r KEY /c/Users/Antonino/.ssh'), B('ls /c'), B('cat /etc/passwd')]);
  // dentro il progetto, scritto dalla radice del disco: si misura e resta nudo
  const dalla = cartella.replace(/^[a-z]:/iu, '');
  await conAvviso(cartella, [P(`gc ${dalla}\\a.txt`)], null);
  await maiNuda(cartella, [B('env -P ../fuori sh'), B('env -P../fuori x'), B('env -C.. cat fuori/x'), B('env --chdir=.. cat fuori/x')]);
  // le opzioni dei comandi di cmd non sono percorsi
  await conAvviso(cartella, [P('dir /s'), P('dir /b /a:h src'), P('findstr /i x a.txt'), P('findstr /s /c:x *.txt'), P('dir /s /b src')], null);
});

test('G7-4 dopo un cd fuori dal progetto ogni argomento si legge fuori, non solo quelli con ..', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [P('cd \\Users\\Antonino; gc .ssh\\id_rsa'), P('Push-Location \\; gc Users\\Antonino\\.ssh\\id_rsa'),
    P('cd /; gc Users\\Antonino\\.ssh\\id_rsa'), P('cd \\Users; gci -Recurse -Filter id_rsa'), B('cd / && cat c/Users/Antonino/.ssh/id_rsa'),
    B('cd /c && cat Users/Antonino/.ssh/id_rsa'), B('cd / && cat etc/passwd'), B('cd / && grep -r KEY c/Users/Antonino/.ssh'),
    B('cd /c/Users/Antonino && cat .ssh/id_rsa'), B('cd // && cat c/Users/Antonino/.ssh/id_rsa'), B('cd /. && cat c/Users/Antonino/.ssh/id_rsa'),
    B('cd /; cat c/Users/Antonino/.ssh/id_rsa'), B('cd .. && cat proj/../fuori/x'), B('cd ../fuori && cat x'), B('cd src; popd; cat .ssh/id_rsa')]); // giro 8: `popd` da solo con la pila vuota fallisce e resta nel progetto
  // dentro il progetto il cd resta misurato
  await conAvviso(cartella, [B('cd src && cat b.txt'), B('cd src && cat ../a.txt'), B('cd src; cat a.txt'), P('cd src; gc b.txt')], null);
});

test('G7-5 regressioni d\'uso: < file del progetto e echo ~ restano nudi; < $X, <(...), < ../x avvisano', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('wc -l < a.txt'), B('cat < a.txt'), B('sort < a.txt'), B("tr -d '\\r' < a.txt"), B('grep x < src/b.txt'),
    B('wc -l <a.txt'), B('echo ~'), B('echo ~/x')], null);
  await maiNuda(cartella, [B('cat < $X'), B('cat < ../fuori/x'), B('cat <(ls)'), B('cat < ~/.ssh/id_rsa'), B('cat <~/.ssh/id_rsa'),
    B('wc -l < "$HOME/x"'), B('echo ~ > a.txt'), B('echo ~ | cat'), B('cat ~/x'), B('cd / && wc -l < etc/passwd')]);
});
