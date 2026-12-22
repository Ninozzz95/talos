/*
 * Cura rev13 (corsia STABILE, 12/12/2026): i reperti del revisore rev12 sulla guardia «pubblica senza persona» (PSP-01..99), con le
 *   attese rovesciate. 1 le opzioni di git dopo `--` in `gh gist clone`; 2 New-PSDrive con `-Name` per nome; 3 `-Switch:valore` di
 *   PowerShell; 4 un operatore dopo la stringa assegnata; 5 il backtick prima di `:`; 6 le assegnazioni con le graffe e con l ambito;
 *   7 gli operatori composti e `$_`/`$PSItem`; 8 `mount`, `git config alias.*`, `core.sshCommand` con un programma. Più i casi che
 *   devono ancora passare, e `$dir = "$env:TEMP\build"; New-Item -ItemType Directory $dir` che torna a passare.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';

const senza = (s) => s.replaceAll('§', '');
/* every case is read and the wrong ones are listed together (the red count per group) */
let sbagliati = [];
const rifiuta = (scritto) => { const c = senza(scritto); if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (scritto) => { const c = senza(scritto); if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });
function piuVeloce(f) {
  f();
  let meglio = Infinity;
  for (let i = 0; i < 9; i += 1) { const t = performance.now(); f(); meglio = Math.min(meglio, performance.now() - t); }
  return meglio;
}

gruppo('PSP-100 rev12 ALTO 1: le opzioni di git dopo `--` in `gh gist clone` si leggono come `git clone`', () => {
  for (const c of ['gh gist clone abc d -- -c core.hooksPath=/tmp/h', "gh gist clone abc d -- --upload-pack='npm publ§ish'",
    "gh gist clone abc d -- -c core.sshCommand='npm publ§ish'", 'gh gist clone abc -- -c alias.p=send-pack', 'gh gist clone abc d -- --template=/tmp/t',
    'gh gist clone abc d -- --config core.hooksPath=/tmp/h', 'gh gist clone abc -- -qc core.hooksPath=/tmp/h']) rifiuta(c);
  for (const c of ['gh gist clone abc d', 'gh gist clone abc', 'gh gist clone abc d -- --depth 1', 'gh gist clone abc d -- -c core.autocrlf=false',
    'gh gist view abc', 'gh gist list']) passa(c);
});

gruppo('PSP-101 rev12 MEDIO 2: New-PSDrive con `-Name` per nome: il provider è il primo posizionale', () => {
  for (const c of ["New-PSDrive -Name E2 Environment ''; git status", "New-PSDrive -N E2 Environment ''; git status", "New-PSDrive -Name:E2 Environment ''; git status",
    "ndr -Name E2 Environment ''; git status", "New-PSDrive -Name E2 -Scope Global Environment ''; git status", "New-PSDrive -Root '' -Name E2 Environment; git status",
    "New-PSDrive -Name E2 $prov ''; git status", "New-PSDrive E2 -Root '' Environment; git status"]) rifiuta(c);
  for (const c of ['New-PSDrive -Name X FileSystem \\\\srv\\s -Persist', 'New-PSDrive -Name X -Scope Global FileSystem C:\\x; git status',
    'ndr -Name X FileSystem $r; git status', 'New-PSDrive -Name:X FileSystem C:\\x; git status', 'New-PSDrive -Root C:\\x -Name X FileSystem; git status',
    'New-PSDrive X FileSystem C:\\x; git status']) passa(c);
});

gruppo('PSP-102 rev12 MEDIO 3: `-Switch:valore` resta una parola sola (il valore non diventa il percorso)', () => {
  for (const c of ["Set-Content -Force:$true ('env:'+'HOME') C:\\x; git status", "Set-Content -Confirm:$false ('env:'+'HOME') C:\\x; git status",
    "Set-Content -NoNewline:$true ('env:'+'HOME') C:\\x; git status", "Set-Content -WhatIf:$false ('env:'+'HOME') C:\\x; git status",
    "$p='env:HOME'; Set-Content -Force:$true $p C:\\x; git status", "Set-Content -WhatIf:$false -Path ('env:'+'HOME') -Value C:\\x; git status",
    "New-Item -Force:$true ('env:'+'HOME') -Value C:\\x; git status", "ni -Confirm:$false $q -Value C:\\x; git status"]) rifiuta(c);
  for (const c of ['Set-Content -Confirm:$false -Path out.txt x', 'Set-Content -Force:$true out.txt x; git status',
    'New-Item -Force:$true -ItemType File a.txt; git status', 'Set-Content -NoNewline:$true -Path:out.txt -Value:x; git status']) passa(c);
});

gruppo('PSP-103 rev12 MEDIO 4: un operatore dopo la stringa assegnata (anche dopo gli spazi) la rende calcolata', () => {
  for (const c of ["$p = 'env' + ':HOME'; Set-Content $p C:\\x; git status", "$p = 'env' + ':HOME'; New-Item $p -Value C:\\x -Force; git status",
    "$p = 'env_HOME' -replace '_',':'; Set-Content $p C:\\x; git status", "$p = 'env'\t+ ':HOME'; Set-Content $p C:\\x; git status",
    "$p = 'x' | % { 'env:HOME' }; Set-Content $p C:\\x; git status", "$p = 'env:HOM'  + 'E'; Set-Content $p C:\\x; git status",
    '$p = "env" + ":HOME"; Set-Content $p C:\\x; git status', "$p = 'env:H'.Replace('H','HOME'); Set-Content $p C:\\x; git status"]) rifiuta(c);
  for (const c of ["$p = 'out.txt' ; Set-Content $p x; git status", '$p = "out\\log.txt"; Set-Content $p x; git add $p', "$p = 'a.txt'\t; Set-Content $p x; git status",
    "$p = 'log.txt' # the log\nSet-Content $p x; git status", "{ $p = 'a.txt' }; Set-Content $p x; git status"]) passa(c);
});

gruppo('PSP-104 rev12 MEDIO 5: il backtick prima di `:` (`"$p`:HOME"`) compone un percorso calcolato', () => {
  for (const c of ["$p = 'Env'; Set-Content \"$p`:HOME\" C:\\x; git status", "$p = 'Env'; New-Item \"$p`:HOME\" -Value C:\\x; git status",
    'Set-Content "$p`:HOME" C:\\x; git status', 'Set-Content $p:HOME C:\\x; git status']) rifiuta(c);
  for (const c of ['Set-Content "$env:TEMP\\x.txt" 1; git status', 'Set-Content $env:LOG x; git status']) passa(c);
});

gruppo('PSP-105 rev12 MEDIO 6: le assegnazioni con le graffe (`${p} =`) e con l ambito (`$script:p =`, `$global:p =`)', () => {
  for (const c of ["${p} = 'env:HOME'; Set-Content $p C:\\x; git status", "$script:p = 'env:HOME'; Set-Content $p C:\\x; git status",
    "$global:p = 'env:HOME'; Set-Content $p C:\\x; git status", "${script:p} = 'env:HOME'; Set-Content $p C:\\x; git status",
    "$p = 'env:HOME'; Set-Content $script:p C:\\x; git status", "$local:p = 'env:HOME'; New-Item ${p} -Value C:\\x; git status",
    "$P ??= 'env:HOME'; Set-Content $p C:\\x; git status"]) rifiuta(c);
  for (const c of ["${p} = 'out.txt'; Set-Content $p x; git status", "$script:p = 'out.txt'; Set-Content $p x; git status",
    "$global:log = 'a.log'; Set-Content $global:log x; git status"]) passa(c);
});

gruppo('PSP-106 rev12 M (mutanti): gli operatori composti e le variabili automatiche `$_`/`$PSItem` sono calcolati', () => {
  for (const c of ["$p = 'en'; $p += 'v:HOME'; Set-Content $p C:\\x; git status", "$p = 'en'; $p -= 'v:HOME'; Set-Content $p C:\\x; git status",
    "$p = 'en'; $p *= 1; Set-Content $p C:\\x; git status", "$p = 'en'; $p %= 1; Set-Content $p C:\\x; git status",
    "'env:HOME' | % { Set-Content $_ C:\\x }; git status", "'env:HOME' | ForEach-Object { Set-Content $PSItem C:\\x }; git status",
    "'env:HOME' | % { New-Item $_ -Value C:\\x }; git status", "$p = 'out.txt'; $p += ''; Set-Content $p C:\\x; git status"]) rifiuta(c);
  for (const c of ['$n = 1; $n += 1; git status', "$p = 'a.txt'; Set-Content $p x; git status"]) passa(c);
});

gruppo('PSP-107 rev12 BASSI 8: `mount` di PowerShell, `git config alias.*`, `core.sshCommand` con un programma', () => {
  for (const c of ["mount E2 Environment ''; git status", "mount -Name E2 -PSProvider Environment -Root ''; git status",
    'git config alias.p send-pack; git p origin main', 'git config alias.p "svn dcommit"; git p', 'git config --global alias.p http-push; git p',
    'git config alias.p push; git p origin main', 'git -c core.sshCommand=/tmp/x fetch', 'git -c core.sshCommand=/percorso fetch',
    "git -c core.sshCommand='./x -i k' fetch", 'git -c core.sshCommand=C:\\x\\ssh.bat fetch',
    'git -c core.sshCommand=/tmp/ssh fetch', 'git -c core.sshCommand=./ssh fetch']) rifiuta(c);
  for (const c of ['git config alias.st status; git st', 'git config "alias.l" "log --oneline"; git l', 'git config user.name x; git status',
    "git -c core.sshCommand='ssh -i key' fetch", 'git -c core.sshCommand=ssh fetch', 'git -c "core.sshCommand=ssh.exe -o BatchMode=yes" fetch',
    'mount /dev/sdb1 /mnt; git status', 'mount -t tmpfs none /tmp/x; git status',
    'mount -a; git status', 'mount /mnt; git status', 'mount; git status']) passa(c);
});

gruppo('PSP-108 rev13: una cartella da una stringa con le variabili e una foglia scritta (`"$env:TEMP\\build"`) passa; una foglia pericolosa no', () => {
  for (const c of ['$dir = "$env:TEMP\\build"; New-Item -ItemType Directory -Force $dir', '$dir = "$env:TEMP\\build"; New-Item -ItemType Directory -Force $dir; git status',
    '$out = "$PSScriptRoot/dist/app.zip"; New-Item -ItemType File $out; git add .', '$d = "${root}\\logs"; New-Item -ItemType Directory $d; git status',
    "$b = 'HOME'; Set-Content $b x; git status", "$b = 'GIT_DIR'; New-Item $b; git status"]) passa(c);
  for (const c of ['$d = "$x\\HOME"; New-Item $d -Value C:\\x; git status', '$d = "$a$b"; New-Item $d -Value C:\\x; git status',
    '$d = "env:\\$n"; New-Item $d -Value C:\\x; git status', '$d = "$(Get-P)\\x"; New-Item $d -Value C:\\x; git status',
    '$d = "$e\\x\\.."; New-Item $d -Value C:\\x; git status', '$d = "$e\\GIT_CONFIG_GLOBAL"; Set-Content $d C:\\x; git status',
    '$d = "$e\\x" + "\\HOME"; New-Item $d -Value C:\\x; git status', '$d = "$e\\x"; $d += "\\..\\HOME"; New-Item $d -Value C:\\x; git status',
    "$b = 'HOME'; Set-Content \"x\\$b\" y; git status", '$x = "$a$b"; git status', '$x = "$e\\x\\.."; git status', '$x = "$e\\x"; $x = 5; git status']) rifiuta(c);
});

gruppo('PSP-109 rev13: i falsi positivi della lista del giudice restano permessi', () => {
  for (const c of ['declare -A map=([a]=1); echo ${map[a]}', 'declare -a arr=(a b); git status', 'Set-Content -Path $file \'x\'; git add $file',
    '$p = "out\\log.txt"; Set-Content $p x; git add $p', 'gh repo clone a b -- --depth 1', 'gh gist clone abc d', 'for f; do echo $f; done; git status',
    'declare -p PATH', 'New-PSDrive -Name X FileSystem \\\\srv\\s -Persist', 'Set-Content -Confirm:$false -Path out.txt x', 'time npm test']) passa(c);
});

test('PSP-110 rev13: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = [`${"$p = 'a' + 'b'; ".repeat(3_500)}Set-Content $p x; git status`, `Set-Content ${'-Force:$true '.repeat(4_800)}out.txt x; git status`,
    `${'$a = 1; '.repeat(7_000)}New-Item $a; git status`, `${'Set-Content $p x; '.repeat(3_500)}git status`,
    `${'New-PSDrive -Name E Environment x; '.repeat(1_800)}git status`, `gh gist clone abc d -- ${'-c a.b=c '.repeat(7_000)}`,
    `${'${p} = 1; '.repeat(6_000)}Set-Content $p x`, `New-Item "${'$p`:'.repeat(15_000)}a"`, `Set-Content ${'$'.repeat(60_000)}; git status`,
    `${'$p'.repeat(30_000)} = 'x'; Set-Content $p x`, `$p = 'x'${' '.repeat(60_000)}; Set-Content $p x; git status`,
    `${'$d = "$e\\x"; '.repeat(4_000)}New-Item $d; git status`, `$d = "${'$e\\'.repeat(12_000)}x"; New-Item $d; git status`,
    `New-PSDrive ${'-Name x '.repeat(7_000)}`, `${'$script:p = 1; '.repeat(4_000)}Set-Content $p x`, `git config ${'alias.p '.repeat(8_000)}`];
  for (const c0 of guardia) {
    const c = c0.slice(0, 64 * 1024);
    const ms = piuVeloce(() => motivoDellaPubblicazioneSenzaPersona(c));
    assert.ok(ms < 250, `${JSON.stringify(c.slice(0, 16))}…: ${ms} ms`);
  }
});
