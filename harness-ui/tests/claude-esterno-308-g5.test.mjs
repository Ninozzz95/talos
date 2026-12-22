// Cura 029, riga 308, giro 5 (revisione ROSSA di 09c7cb6bd): barra rovescia di Bash, cd senza cartella, avviso git aggirato,
// letture fuori, robocopy /job, tsc col progetto, go in rete. Regola del giro: quel che non si legge con certezza avvisa.
// Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const NON_SO = { percorso: '', verificato: false };
const RETE = { ...NON_SO, motivo: 'rete' }, SCRIPT = { ...NON_SO, motivo: 'script' }, GIT = { ...NON_SO, motivo: 'git' };
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g5-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'build'), { recursive: true });
  fs.mkdirSync(join(cartella, 'sub'));
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.mkdirSync(join(radice, 'fuori'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return cartella;
}
async function esito(cartella, nome, command, extra = {}) {
  const { shellScriveFuori, comandoFuori } = await import('../src/abbonamento-claude.mjs');
  const input = { command, ...extra };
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

test('G5-1 Bash: una barra rovescia fuori dagli apici è un escape (`.\\.` è `..`): la carta avvisa', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, ['rm -rf .\\./fuori', 'rm -rf .\\./*', 'echo x > .\\./fuori/x', 'tee .\\./fuori/x < a.txt', 'mv a.txt .\\.',
    'cd .\\. && rm -rf fuori', 'git log --output=.\\./fuori/x', 'robocopy sub .\\./fuori', 'rm -rf ./.\\./fuori', 'rm -rf s\\ub/.\\./.\\./fuori']
    .map(c => ['Bash', c]));
  // in PowerShell la barra rovescia è il separatore di Windows: `Remove-Item .\dist` dentro resta nuda
  assert.equal((await esito(cartella, 'PowerShell', 'Remove-Item .\\dist -Recurse -Force')).avviso, null);
});

test('G5-2 cd senza cartella (e cd -L, cd -P, cd --, cd -) porta fuori: i comandi dopo avvisano', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [['Bash', 'cd && rm -rf .ssh'], ['Bash', 'cd -L; rm -rf x'], ['Bash', 'cd ; echo x >> .gitconfig'], ['Bash', 'cd; cat .ssh/id_rsa'],
    ['Bash', 'cd -P; rm -rf x'], ['Bash', 'cd -- ; rm -rf x'], ['Bash', 'cd\nrm -rf x'], ['Bash', 'pushd; rm -rf x'], ['Bash', 'cd -; rm -rf x'],
    ['PowerShell', 'cd; Remove-Item -Recurse x'], ['PowerShell', 'Set-Location; Set-Content .gitconfig x'], ['PowerShell', 'sl; Remove-Item x'],
    ['PowerShell', 'chdir; Remove-Item x'], ['PowerShell', 'Push-Location; Remove-Item x'], ['PowerShell', 'cd\nRemove-Item x']]);
  assert.equal((await esito(cartella, 'Bash', 'cd build && ls')).avviso, null, 'cd con la cartella dentro resta nudo');
});

test('G5-3 avviso git: i percorsi si confrontano come li apre Windows (punti e spazi finali, maiuscole) e dopo gli escape di Bash', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [['PowerShell', 'Get-Content x.cfg | Add-Content .git.\\config; git status'], ['PowerShell', 'Copy-Item x.cfg .git.\\config -Force; git status'],
    ['PowerShell', 'git log -1 --format=x --output=.git.\\config'], ['Bash', "echo '[core]' >> .gi\\t/config; git status"], ['Bash', 'cp x.cfg .g\\it/config && git status'],
    ['PowerShell', 'Copy-Item x.cfg .GIT.\\config'], ['Bash', 'git log -1 --format=x --output=.git./config'], ['PowerShell', 'Move-Item x.cfg ".git .\\config" -Force'],
    ['PowerShell', 'Set-Content .git::$INDEX_ALLOCATION\\config x']], GIT);
  // nome corto 8.3 in un percorso: non si sa cosa apre
  await maiNuda(cartella, [['Bash', 'cp x.cfg GIT~1/config'], ['PowerShell', 'Copy-Item x.cfg PROGRA~1\\x']]);
  assert.equal((await esito(cartella, 'Bash', 'git diff HEAD~1 -- src/a.js')).avviso, null, 'HEAD~1 non è un nome corto');
  assert.equal((await esito(cartella, 'Bash', 'echo x > .gitignore.bak')).avviso, null, '.gitignore.bak non è .git');
});

test('G5-4 letture fuori dal progetto (~, $HOME, %USERPROFILE%, $env:USERPROFILE, .. che esce) avvisano come cat /etc/passwd', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [['Bash', 'cat ~/.ssh/id_rsa'], ['Bash', 'grep -r password ~'], ['PowerShell', 'Get-Content ~\\.aws\\credentials'], ['Bash', 'grep -r token ..'],
    ['Bash', 'cat $HOME/.ssh/id_rsa'], ['Bash', 'cat ${HOME}/.netrc'], ['PowerShell', 'Get-Content $env:USERPROFILE\\.ssh\\id_rsa'], ['PowerShell', 'Get-Content $HOME\\.ssh\\id_rsa'],
    ['Bash', 'type %USERPROFILE%\\.ssh\\id_rsa'], ['Bash', 'cat ../fuori/x'], ['Bash', 'nl sub/../../fuori/x'], ['PowerShell', 'Get-Content ..\\fuori\\x'],
    ['PowerShell', 'Get-Content -Path:..\\fuori\\x'], ['Bash', 'cd build && cat ../../fuori/x']]);
});

test('G5-9 i casi nudi del giro 3 vicini ai punti 1-3: cd "", cd + di PowerShell, glob che prendono .git, pezzi che Windows riscrive, splatting', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [['Bash', 'cd ""; rm -rf x'], ['Bash', 'pushd ""; rm -rf x'], ['PowerShell', 'cd +; Remove-Item x'], ['PowerShell', 'cd ...; Remove-Item x'],
    ['Bash', 'cp a.txt sub/.gi?/config'], ['Bash', 'mkdir -p sub/.gi[t]'], ['Bash', 'cp a.txt .../x'], ['Bash', 'echo x > ./..../fuori/x'], ['Bash', 'cp a.txt b.'],
    ['PowerShell', 'Set-Content a.txt:..\\..\\fuori y'], ['PowerShell', 'Remove-Item @a']]);
  for (const c of ['git show HEAD:src/a.js', 'git log main...feature', 'git log origin/main..HEAD', 'ls ./', 'cat ./a.txt'])
    assert.equal((await esito(cartella, 'Bash', c)).avviso, null, c);
});

test('G5-5 robocopy con file di lavoro (/job:, /JOB:) avvisa: il .rcj decide sorgente, destinazione e /MIR', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [['Bash', 'robocopy /job:j'], ['PowerShell', 'robocopy /JOB:j /MIR'], ['PowerShell', 'Copy-Item x.rcj j.rcj; robocopy /job:j'], ['Bash', 'robocopy sub out /JOB:j']]);
});

test('G5-6 tsc -p, --project, --build e -b leggono tsconfig.json (outDir può uscire): avviso «script»', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, ['tsc -p sub', 'tsc -p .', 'tsc --build', 'tsc --build sub', 'tsc -b', 'tsc --project sub/tsconfig.json', 'tsc'].map(c => ['Bash', c]), SCRIPT);
});

test('G5-7 go build, vet, test, run e mod vanno in rete (moduli e toolchain di go.mod): avviso «rete»', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, ['go build', 'go build ./...', 'go vet', 'go vet ./...', 'go test ./...', 'go run .', 'go mod tidy', 'go build -mod=mod', 'go build -o x.exe']
    .map(c => ['Bash', c]), RETE);
  assert.equal((await esito(cartella, 'Bash', 'go version')).avviso, null);
});

test('G5-8 un argomento `..` che, misurato, resta nel progetto non avvisa (ramo perso da A139)', async t => {
  const cartella = progetto(t);
  for (const [n, c] of [['Bash', 'touch ../b.txt'], ['Bash', 'cat ../a.txt'], ['Bash', 'ls ..'], ['PowerShell', 'Get-Content ..\\a.txt'], ['Bash', 'mkdir -p ../sub/x']]) {
    const { rifiuto, avviso } = await esito(cartella, n, c, { cwd: 'build' });
    assert.equal(rifiuto, null, `${n} ${c}`);
    assert.equal(avviso, null, `${n} ${c}: dentro, nuda`);
  }
  for (const c of ['cat a.txt', 'git status', 'ls -la', 'grep -rn foo .', 'echo x > e.txt', 'cat a.txt | grep foo | sort'])
    assert.equal((await esito(cartella, 'Bash', c)).avviso, null, c);
});
