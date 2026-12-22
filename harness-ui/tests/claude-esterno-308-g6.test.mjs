// Cura 029, riga 308, giro 6 (revisione ROSSA di d79d40b32): regola strutturale come Codex. Una parola che, tolti gli apici della
// shell, tiene ancora una variabile o un'espansione, un backtick, una `~` in testa, una barra rovescia di Bash fuori dagli apici, un `<`
// o una `@` in testa non è letterale: la carta avvisa. Più i casi del giro: backtick di PowerShell nel nome .git, cd con variabile,
// liste con la virgola, tsc @file, glob su .git, --version solo per un elenco, e cinque falsi allarmi tolti.
// Niente qui esegue i comandi: si classificano e basta.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const NON_SO = { percorso: '', verificato: false };
const SCRIPT = { ...NON_SO, motivo: 'script' }, GIT = { ...NON_SO, motivo: 'git' };
function progetto(t) {
  const radice = fs.mkdtempSync(join(tmpdir(), 'g6-308-'));
  const cartella = join(radice, 'proj');
  fs.mkdirSync(join(cartella, 'src'), { recursive: true });
  fs.mkdirSync(join(cartella, '.git'));
  fs.writeFileSync(join(cartella, '.git', 'config'), '[core]\n');
  fs.writeFileSync(join(cartella, 'a.txt'), 'a\n');
  fs.writeFileSync(join(radice, 'a.txt'), 'fuori\n');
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

test('G6-1 regola strutturale: variabili, $\'..\', $"..", barra rovescia, ~, < e @ in testa avvisano; il testo di echo senza redirezione resta nudo', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('cat $".."/fuori/x'), B("cat $'..'/fuori/x"), B("cat $'\\x2e\\x2e/fuori/x'"), B("wc -c $'\\x2e\\x2e'/fuori/x"),
    B("grep -r token $'..'"), B('cat .\\./fuori/x'), B('cat <../fuori/x'), B('sort<../fuori/x'), B('head -1 <~/.ssh/id_rsa'), B('cat 0<../fuori/x'),
    B('cat ~/.ssh/id_rsa'), B('cat "$HOME"/.ssh/id_rsa'), B('ls @x'), B('echo "$HOME" | cat'), B('echo $HOME > a.txt'), B('cat $null../fuori/x'),
    P('Get-Content $HOME\\.ssh\\id_rsa'), P('Get-Content "$env:USERPROFILE\\.ssh\\id_rsa"'), P('Get-Content .`.\\fuori\\x'), P('Get-Content @a'),
    P('Get-Content ~\\.ssh\\id_rsa')], NON_SO);
  await conAvviso(cartella, [B('echo "$HOME"'), B("printf '%s\\n' \"$PATH\""), P('Write-Host "Path: $env:PATH"'), B("grep -rn '$HOME' src"),
    B('git log --format=%h%n%s -5'), B('date +%Y%m%d%H')], null);
});

test('G6-2 PowerShell: il backtick nel nome .git si toglie prima di cercarlo', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [P('git log -1 --format=x --output=.g`it\\config'), P('git log --output .`git\\config'),
    P('git log -1 --output .gi`t\\hooks\\pre-commit'), P('Add-Content .g`it\\config x')], GIT);
});

test('G6-3 cd, pushd, Set-Location con una variabile o un disco senza cartella avvisano; in Bash $null e $args sono variabili vuote', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('cd "$@" && echo x >> .bashrc'), B('cd $*; touch .bashrc'), B("cd $@; echo '[core]' >> .gitconfig; git status"),
    B('cd "$@"; git log -1 --output=.gitconfig'), B('cd $null; cat .ssh/id_rsa'), B('cd $args; cat .aws/credentials'), B('cd $lastexitcode; cat .ssh/id_rsa'),
    B('cd $!; cat .aws/credentials'), B('cd "$*" ; cat .ssh/id_rsa'), B('pushd $null; cat .ssh/id_rsa'), B('echo ..; cd $_ && cat fuori/x'),
    B('printf ~; cd $_ && cat .ssh/id_rsa'), B('echo ..; cat $_/fuori/x')]);
  await conAvviso(cartella, [P('cd $null; Get-Content .ssh\\id_rsa'), P('Set-Location $args; Get-Content .ssh\\id_rsa'), P('pushd $true; Get-Content x'),
    P('Set-Location C:; Get-Content x')], NON_SO);
});

test('G6-4 letture fuori: <percorso, liste con la virgola, -Path:C:.., opzione attaccata', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [P('Get-Content a.txt,..\\fuori\\x'), P('gc a.txt,~\\.ssh\\id_rsa'), P('Get-Content -Path a.txt,..\\fuori\\x'),
    P("Get-Content a.txt,'..\\fuori\\x'"), P('Get-ChildItem a.txt,..'), P('gc -Path:C:..\\fuori\\x'), B('cat C:../fuori/x'),
    B('grep -f../fuori/x a.txt'), B('rg -f../fuori/x a.txt')], NON_SO);
});

test('G6-5 tsc col file di risposta @ avvisa come script', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('tsc @opts.txt a.ts'), B('tsc a.ts @opts.txt'), B('tsc @../fuori/o.txt a.ts'), P('tsc @opts.txt a.ts')], SCRIPT);
});

test('G6-6 un glob che può prendere .git (*git, *it, *) in testa al percorso avvisa', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [P('Add-Content *git\\config x'), P('Add-Content -Path *it\\config -Value x'), P('Add-Content *\\config x'),
    P('Copy-Item x.cfg *git\\config -Force'), P('Set-Content *git\\hooks\\pre-commit calc')], GIT);
});

test('G6-7 --version e version nudi solo per un elenco di programmi noti', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('bazel --version'), B('mvn --version'), B('gradle --version'), B('cargo --version'),
    B('uv --version'), B('bazel --help'), B('make'), B('make all'), B('make version'), B('yarn version'), B('npm version patch')], SCRIPT);
  await maiNuda(cartella, [B('ninja -C build'), B('ninja version'), B('cmake version'), B('ctest -C x')]);
  await conAvviso(cartella, [B('node --version'), B('go version'), B('rustc --version'), B('dotnet --version'), B('git --version'),
    B('tsc --version'), B('python --version'), P('npm --version'), B('cmake --version'), B('cmake --help'), B('ctest --version'),
    B('ctest --help'), B('make --version'), B('make --help'), B('ninja --version'), P('ninja --help')], null);
});

test('G6-9 git --ext-diff e --textconv eseguono i programmi della config del repo: avvisano come script', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('git log --ext-diff -p'), B('git diff --ext-diff'), B('git log -p --textconv'), B('git show --ext-diff HEAD'),
    P('git diff --ext-diff HEAD~1'), P('git show --textconv HEAD:a.txt')], SCRIPT);
  await conAvviso(cartella, [B('git diff'), B('git log -p'), B('git diff --no-ext-diff'), B('git log -p --no-textconv')], null);
});

test('G6-10 sicurezza della regola strutturale: $, %VAR% di cmd, backtick, ~, < e @ nel bersaglio, nel cd, nella lettura e in --output', async t => {
  const cartella = progetto(t);
  await maiNuda(cartella, [B('echo x > $HOME/.bashrc'), B('echo x > "$HOME"/.bashrc'), B('touch ~/.bashrc'), B('echo x > `echo ~`/.bashrc'),
    B("echo x > $'..'/fuori/y"), B('tee ${HOME}/.bashrc < a.txt'), B('cp a.txt $X'), P('Set-Content $HOME\\x y'),
    P('Set-Content -Path $env:USERPROFILE\\.gitconfig -Value x'), P('Add-Content ~\\.gitconfig x'), P('Out-File -FilePath `$HOME\\x'),
    P('Copy-Item a.txt @p'), P('New-Item $p -Value x'), B('cmd //c "echo x > %USERPROFILE%\\.bashrc"'), P('cmd /c "echo x > %USERPROFILE%\\.bashrc"'),
    P('cmd /c copy a.txt %USERPROFILE%\\x'), P('cmd /c type %USERPROFILE%\\.ssh\\id_rsa'), P('cmd /c "cd %USERPROFILE% && type .ssh\\id_rsa"'),
    B('cd $HOME; touch .bashrc'), B('cd ~; cat .ssh/id_rsa'), B('cd `echo ..`; cat fuori/x'), B('cd @x; cat y'), B('pushd $OLDPWD; cat x'),
    B('cd <x; cat y'), P('Set-Location $HOME; Get-Content .ssh\\id_rsa'), P('cd ~; gc .ssh\\id_rsa'), P('cd @a; gc x'), P('cd `..; gc fuori\\x'),
    B('cat $HOME/.ssh/id_rsa'), B('cat <~/.ssh/id_rsa'), B('cat `printf ..`/fuori/x'), B('head ${HOME}/.aws/credentials'), B('grep -r k @x'),
    P('Get-Content $env:USERPROFILE\\.ssh\\id_rsa'), P('gc `~\\.ssh\\id_rsa'), P('gc @a'), P('Get-Content -Path "$HOME\\.ssh\\id_rsa"'),
    B('git log -1 --output=$HOME/.gitconfig'), B('git log --output ~/.gitconfig'), B('git diff --output=`echo x`'), B('git log --output=<x'),
    B('git log --output @x'), P('git log -1 --output=$env:USERPROFILE\\.gitconfig'), P('git log --output `$HOME\\x'), P('git log --output=~\\.gitconfig'),
    P('git log --output @a'), P('git log --output="$HOME\\.gitconfig"')]);
});

test('G6-8 falsi allarmi tolti: punto finale nel testo, barra tra doppi apici, rev:percorso di git, cd in una cartella, @ dentro la parola', async t => {
  const cartella = progetto(t);
  await conAvviso(cartella, [B('echo "Done."'), P('Write-Host "Build ok."'), B('printf "%s\\n" a b'), B('grep -rn "\\.ts" src'),
    B('git show HEAD~1:src/a.js'), P('git show HEAD~1:src/a.js'), P('git show HEAD:src/a.js'), B('cd src && cat ../a.txt'), P('git log --author=@me'),
    B('find . -name "*.js"'), B('grep -rn "e.g." src'), B('rg -n "fix." src'), P("Select-String -Pattern 'e.g.' -Path a.txt"),
    B('git log --grep="fix." --oneline'), B('echo "fatto: 3 file."'), P('Write-Output "Fatto."')], null);
  // e le stesse forme restano avvisi quando servono
  await conAvviso(cartella, [B('echo "Done." > b.'), B('cat b.'), B('git show HEAD:../fuori/x'), B('cd src; cat ../a.txt'), B('(cd src) && cat ../a.txt'),
    B('cd src | cat ../a.txt'), B('cd src && cat ../../fuori/x'), B('grep -n x .\\./fuori/x')], NON_SO);
});
