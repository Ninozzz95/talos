/*
 * Cura rev14 (corsia STABILE, 12/12/2026): i reperti del revisore rev14 sulla guardia «pubblica senza persona» (PSP-01..110), con le
 *   attese rovesciate. 1 `$p = '..'` letto da bash (dove `$p` si espande e lancia la stringa) non è un'assegnazione di PowerShell;
 *   2 il dot-sourcing di una variabile (`. $p pr create`) come `& $p`; 3 un cambio di cartella verso una destinazione calcolata
 *   (`Set-Location ('en'+'v:')`) e poi `Set-Content HOME`; 4 gli switch abbreviati (`-Ve`, `-wi`, `-Co`, `-UseTransaction`, `New-PSDrive
 *   -V`); 5 `core.sshCommand` con ssh o plink nudi o in una cartella di sistema; 6 le opzioni di ssh che lanciano un comando, `GIT_SSH`
 *   e `GIT_SSH_COMMAND` letti come `core.sshCommand`, il valore di `git config alias.p "-c ..."` che comincia col trattino.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';
import { noLineari } from './aiuto/tempo-lineare.mjs';

/* every case is read and the wrong ones are listed together (the red count per group) */
let sbagliati = [];
const rifiuta = (c) => { if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (c) => { if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });

gruppo('PSP-111 rev14 ALTO 1: `$p = \'..\'` letto da bash lancia la stringa con il programma di `$p`', () => {
  for (const c of ["p='bash -c $1'; $p = 'npm publish'", "p='bash -c $1'; $p = 'gh pr create --fill'", "p='sh -c $1'; $p = 'npm publish'",
    "p='bash -c $1'; $p = 'gh workflow run deploy.yml'", "p='bash -c $1'; $p = 'cargo publish'",
    "p='bash -c $1'; $p = 'gh api -X POST repos/o/r/releases -f tag_name=v1'", "p='bash -c $1'; ${p} = 'npm publish'",
    "export p='bash -c $1'; $p = 'gh pr create --fill'", "p='bash -c $1' && $p = 'gh pr create --fill'",
    "p='bash -c $1'; $p = 'gh pr create --fill'; echo ok", "p='xargs -0 sh -c'; $p = 'npm publish'", 'p="bash -c \\$1"; $p = \'npm publish\'',
    "p=$'bash -c $1'; $p = 'npm publish'", "p='bash -c ${1}'; $p = 'npm publish'", "p='bash -c \"$@\"'; $p = 'npm publish'",
    /* as in the parent 881fe7419: a value that publishes, with a variable not shown, stays refused in the bash reading */
    "$p = 'npm publish'; Write-Output $p", "$msg = 'gh pr create'; echo $msg", "$global:p = 'npm publish'",
    /* bash writes the name in every other way too: read, for, printf -v, declare, mapfile, a decoded eval, the scope's own name */
    'eval "$(echo cD0nYmFzaCAtYyAkMSc= | base64 -d)"; $p = \'npm publish\'', "read p <<< 'bash -c $1'; $p = 'npm publish'",
    "for p in 'bash -c $1'; do $p = 'npm publish'; done", "printf -v p '%s' 'bash -c $1'; $p = 'npm publish'",
    "declare p='bash -c $1'; $p = 'npm publish'", "P='bash -c $1'; $p = 'npm publish'", "mapfile -t p < f; $p = 'npm publish'",
    "global='sh -c $1'; $global:cfg = 'npm publish'",
    /* the name written by bash and a computed value: the parent's reading (a computed program next to git) */
    'p=x; $p = "$PWD\\dist"; git status', 'p=x; ${p} = "$PWD\\dist"; git status', 'global=x; $global:cfg = "$PWD\\dist"; git status',
    'echo x # it\'s\np=x; $p = "$PWD\\dist"; git status', /* a computed value that names the table by itself */ '$p = "$PWD gh pr create"; git status']) rifiuta(c);
  for (const c of ['$dir = "$env:TEMP\\build"; New-Item -ItemType Directory -Force $dir', '$out = "$PWD\\dist"; New-Item -ItemType File $out; git status',
    "${out} = 'dist'; git status", "$global:cfg = 'a.json'; Set-Content $global:cfg x; git status", "$msg = 'release notes'; echo $msg; git status",
    '$dir = "$env:TEMP\\build"; New-Item -ItemType Directory -Force $dir; git status', '${out} = "$PWD\\dist"; git status',
    /* all of it a comment after `#` in both shells */ 'echo x # c\'; p=x; $p = "$PWD\\dist"; git status']) passa(c);
});

gruppo('PSP-112 rev14 MEDIO-ALTO 2: il dot-sourcing di una variabile (`. $p ..`) si legge come `& $p ..`', () => {
  for (const c of ["$p = 'gh'; . $p pr create --fill", "$p = 'git'; . $p push", '. $p push', "$p = 'gh'; & $p pr create --fill",
    '. $PSScriptRoot/lib.ps1; git status', '& $PSScriptRoot/lib.ps1; git status', ". ('gi'+'t') push"]) rifiuta(c);
  for (const c of ['. ./script.ps1; git status', '. $profile', '. ./env.sh; git status', '. .venv/bin/activate; git status']) passa(c);
});

gruppo('PSP-113 rev14 MEDIO 3: dopo un cambio di cartella calcolato, `Set-Content HOME` può scrivere su env:', () => {
  for (const c of ["Set-Location ('en'+'v:'); Set-Content HOME C:\\x; git status", "Push-Location ('en'+'v:'); Set-Content HOME C:\\x; git status",
    "Set-Location ('en'+'v:'); ni HOME -Value C:\\x; git status", "sl ('en'+'v:'); Set-Content HOME C:\\x; git status",
    "$d = 'env:'; Set-Location $d; Set-Content HOME C:\\x; git status", "Set-Location -Path ('en'+'v:'); Set-Content HOME C:\\x; git status",
    'cd $(echo env:); Set-Content HOME C:\\x; git status', "pushd ('en'+'v:'); New-Item -Path GIT_DIR -Value C:\\x; git status",
    "Set-Location ('en'+'v:'); Set-Item GIT_SSH_COMMAND 'npm publish'", 'cd $(echo x); New-Item -Path x -Name $n -Value y; git status']) rifiuta(c);
  for (const c of ['Set-Location C:\\repo; git status', 'cd ..; git status', 'cd src; git status', 'Set-Location $PSScriptRoot; git status',
    'cd "$HOME/proj"; git status', 'cd $env:TEMP; git status', 'cd $env:TEMP; Set-Content out.txt x; git status',
    "Set-Location $PSScriptRoot; Set-Content -Path 'log.txt' -Value x; git status", "Set-Location C:\\repo; Set-Content HOME x; git status"]) passa(c);
});

gruppo('PSP-114 rev14 MEDIO/BASSO 4: gli switch abbreviati non si mangiano il valore', () => {
  for (const c of ["New-PSDrive -V E2 Environment ''; git status", "New-PSDrive -Ve E2 Environment ''; git status",
    "New-PSDrive -Ver E2 Environment ''; git status", "New-PSDrive -Co E2 Environment ''; git status", "New-PSDrive -wi E2 Environment ''; git status",
    "New-PSDrive -Use E2 Environment ''; git status", "$p = 'env:HOME'; Set-Content -Ve $p C:\\x; git status",
    "$p = 'env:HOME'; Set-Content -Ver $p C:\\x; git status", "$p = 'env:HOME'; Set-Item -Ve $p C:\\x; git status",
    "$p = 'env:HOME'; Set-Content -wi $p C:\\x; git status", "$p = 'env:HOME'; Set-Content -Co $p C:\\x; git status",
    "$p = 'env:HOME'; Set-Content -UseTransaction $p C:\\x; git status", "$p = 'env:HOME'; Set-Content -Use $p C:\\x; git status",
    "$p = 'env:HOME'; New-Item -usetx $p -Value C:\\x; git status"]) rifiuta(c);
  for (const c of ['Set-Content -Verbose out.txt x; git status', 'Set-Content -Ve out.txt x; git status', 'Set-Content -wi out.txt x; git status',
    'New-PSDrive -V X FileSystem C:\\x; git status', 'New-Item -Co -ItemType File a.txt; git status', 'Set-Content -UseTransaction out.txt x; git status']) passa(c);
});

gruppo('PSP-115 rev14 5: `core.sshCommand` con ssh o plink nudi, o in una cartella di sistema, passa', () => {
  for (const c of ['git config core.sshCommand "C:/Program Files/Git/usr/bin/ssh.exe"', 'git config core.sshCommand plink',
    'git config --global core.sshCommand "C:\\\\Windows\\\\System32\\\\OpenSSH\\\\ssh.exe"', 'git config --global core.sshCommand "C:\\Windows\\System32\\OpenSSH\\ssh.exe"',
    'git config core.sshCommand plink.exe', 'git config core.sshCommand "ssh -i ~/.ssh/k"', "git -c core.sshCommand='ssh -o StrictHostKeyChecking=no' fetch",
    "git config core.sshCommand \"'C:/Program Files/Git/usr/bin/ssh.exe' -i k\"", 'git config core.sshCommand /usr/bin/ssh', 'git config core.sshCommand TortoisePlink.exe',
    "git -c core.sshCommand='ssh -p 2222 -o IdentitiesOnly=yes' fetch"]) passa(c);
  for (const c of ['git config core.sshCommand /tmp/ssh', 'git config core.sshCommand ./plink', 'git config core.sshCommand "C:/Users/x/ssh.exe"',
    'git config core.sshCommand "C:/Program Files/x/ssh.exe"']) rifiuta(c);
});

gruppo('PSP-116 rev14 BASSI 6: le opzioni di ssh che lanciano, `GIT_SSH`/`GIT_SSH_COMMAND`, `alias.p "-c .."`', () => {
  for (const c of ['git config core.sshCommand "ssh -oProxyCommand=/tmp/x"', "git -c core.sshCommand='ssh -o ProxyCommand=/tmp/x' fetch",
    'git config core.sshCommand "ssh -F /tmp/cfg"', 'git config core.sshCommand "ssh -qF /tmp/cfg"',
    'git config core.sshCommand "ssh -oLocalCommand=/tmp/x -oPermitLocalCommand=yes"', 'git config core.sshCommand "ssh -oKnownHostsCommand=/tmp/x"',
    'git config core.sshCommand "ssh; /tmp/x"', 'git config core.sshCommand "ssh|/tmp/x"', 'git config core.sshCommand "ssh -o \'ProxyCommand /tmp/x\'"',
    "GIT_SSH_COMMAND='ssh -oProxyCommand=/tmp/x' git fetch", "GIT_SSH_COMMAND='/tmp/x' git fetch", 'GIT_SSH=/tmp/x git fetch',
    "$env:GIT_SSH = 'C:\\x\\evil.exe'; git fetch", "export GIT_SSH_COMMAND='ssh -F /tmp/c'; git fetch",
    'git config alias.p "-c core.hooksPath=/tmp/h commit"', 'git config alias.p "--exec-path=/tmp/x status"',
    'git -c alias.p="-c core.hooksPath=/tmp/h commit" p', 'git config core.sshCommand "ssh -o \'Include /tmp/x\'"',
    'git config core.sshCommand "plink -proxycmd /tmp/x"', 'git config core.sshCommand "plink -load evil"']) rifiuta(c);
  for (const c of ["GIT_SSH_COMMAND='ssh -i ~/.ssh/k' git fetch", 'GIT_SSH=plink git fetch', 'git config alias.p "-c color.ui=false log"',
    "GIT_SSH_COMMAND='ssh -o IdentitiesOnly=yes' git fetch", 'git config alias.st status', 'git config --global alias.lg "log --oneline --graph"',
    'GIT_SSH_COMMAND= git fetch', 'GIT_SSH= git fetch']) passa(c);
});

test('PSP-117 rev14: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`${"p='bash -c $1'; $p = 'a'; ".repeat(r(2_500))}git status`, `${"Set-Location ('en'+'v:'); ".repeat(r(2_500))}Set-Content HOME x; git status`,
    `${"Set-Location ('a'); Set-Content HOME x; ".repeat(r(1_500))}git status`, `${'. $p a; '.repeat(r(7_000))}`,
    `Set-Content ${'-Ve '.repeat(r(15_000))}out.txt x; git status`, `New-PSDrive ${'-V '.repeat(r(20_000))}E2 Environment`,
    `git config core.sshCommand "ssh ${'-o a=b '.repeat(r(8_000))}"`, `git config core.sshCommand "${'ssh|'.repeat(r(15_000))}"`,
    `git config alias.p "${'-c a=b '.repeat(r(8_000))}log"`, `${"$p = 'x'; ".repeat(r(6_000))}git status`,
    `${Array.from({ length: r(6_000) }, (_, i) => `$v${i} = "$PWD\\d"; `).join('')}git status`];
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona, { taglio: 64 * 1024 }), []);
});
