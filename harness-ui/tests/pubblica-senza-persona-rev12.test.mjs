/*
 * Cura rev12 (corsia STABILE, 11/12/2026): i reperti del revisore rev11 sulla guardia «pubblica senza persona» (PSP-01..90), con le
 *   attese rovesciate. 1 le opzioni di git dopo `--` in `gh repo clone`; 2 il valore di `alias.*` in `git clone -c` letto come una riga
 *   di git; 3 New-Item/ni con un percorso calcolato; 4 le scritture ordinarie di Set-Content che devono passare di nuovo; 5 gli array di
 *   bash (`declare -a arr=()`) e `declare -p`; 6 `for NOME;`, `for NOME do`, `select NOME;`, `time for ..`; 9 New-PSDrive sul FileSystem;
 *   M6 Set-Content dalla pipeline. Più i casi che devono ancora passare.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';
import { noLineari } from './aiuto/tempo-lineare.mjs';

const senza = (s) => s.replaceAll('§', '');
/* every case is read and the wrong ones are listed together (the red count per group) */
let sbagliati = [];
const rifiuta = (scritto) => { const c = senza(scritto); if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (scritto) => { const c = senza(scritto); if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });

gruppo('PSP-91 rev11 ALTO 1: le opzioni di git dopo `--` in `gh repo clone` (e `gh repo fork --clone --`) si leggono come `git clone`', () => {
  for (const c of ['gh repo clone o/r d -- -c core.hooksPath=/tmp/h', 'gh repo clone o/r d -- --config core.hooksPath=/tmp/h',
    'gh repo clone o/r d -- -c alias.p=pu§sh', 'gh repo clone o/r d -- --template=/tmp/t', "gh repo clone o/r d -- --upload-pass='npm publ§ish'",
    "gh repo clone o/r d -- --upload-pack='npm publ§ish'", 'gh repo clone o/r -- --upload-pack="$C"', 'gh repo clone o/r -- -qc core.hooksPath=/tmp/h',
    'gh repo clone o/r d -- "--config=core.sshCommand=npm publ§ish"', 'gh repo fork o/r --clone -- -c core.hooksPath=/tmp/h']) rifiuta(c);
  for (const c of ['gh repo clone o/r', 'gh repo clone o/r d', 'gh repo clone o/r d -- --depth 1', 'gh repo clone o/r -- -b main --single-branch',
    'gh repo clone o/r d -- -c core.autocrlf=false', 'gh repo view o/r', 'git clone --depth=1 ./src d']) passa(c);
});

gruppo('PSP-92 rev11 MEDIO 2: il valore di `alias.*` in `git clone -c` è una riga di git (send-pack, svn dcommit, p4 submit, send-email)', () => {
  for (const c of ['git clone -c alias.p=send-pack ./src d', 'git clone -c "alias.p=svn dcommit" ./src d', 'git clone -c "alias.p=p4 submit" ./src d',
    'git clone -c alias.p=send-email ./src d', 'git clone -c alias.p=http-push ./src d', 'git clone -c "alias.p=-c core.x=y pu§sh" ./src d',
    'git clone --config alias.p=send-pack ./src d', 'gh repo clone o/r -- -c alias.p=send-pack']) rifiuta(c);
  for (const c of ['git clone -c alias.st=status ./src d', 'git clone -c "alias.l=log --oneline" ./src d', 'git clone -c alias.co=checkout ./src d',
    'git clone -c "alias.s=svn log" ./src d']) passa(c);
});

gruppo('PSP-93 rev11 MEDIO 3: New-Item/ni con un percorso calcolato che può arrivare a `env:`', () => {
  for (const c of ["ni ('env:'+'HOME') -Value C:\\x; git status", 'New-Item -Path $p -Value C:\\x; git status',
    "New-Item -Path ('env:'+'HOME') -Value C:\\x -Force; git status", 'New-Item -Path $d -Name HOME -Value C:\\x; git status',
    'New-Item "env:$n" -Value C:\\x; git status', '$p = \'env:HOME\'; New-Item $p -Value C:\\x; git status', 'Get-Item env:HOME | ni -Value C:\\x; git status',
    'New-Item -Path "$d\\GIT_CONFIG_GLOBAL" -Value C:\\x; git status']) rifiuta(c);
  for (const c of ['New-Item "$root\\a.txt"; git status', 'New-Item -ItemType Directory "$root\\build"; git status', 'New-Item -Path $d -Name notes.txt -Value x; git status',
    '$p = \'out\\log.txt\'; New-Item $p -Value x; git add $p', 'New-Item -Path "$PSScriptRoot\\x.txt" -Value 1; git status', 'New-Item -ItemType File a.txt; git status']) passa(c);
});

gruppo('PSP-94 rev11 MEDIO 4: le scritture ordinarie di Set-Content passano di nuovo; quelle che arrivano a `env:` no', () => {
  for (const c of ["Set-Content $file 'hello'; git status", "$f = 'log.txt'; Set-Content $f 'hello'; git add $f", 'Set-Content -Path $p -Value $text; git add .; git commit -m x',
    'Set-Content -Path "$PSScriptRoot\\x.txt" -Value 1; git status', "sc $out 'x'; git status"]) passa(c);
  for (const c of ["Set-Content ('env:'+'HOME') C:\\x; git status", 'Set-Content "env:$n" C:\\x; git status', "$p = 'env:HOME'; Set-Content $p C:\\x; git status",
    '$p = "Env:\\HOME"; Set-Content -Path $p -Value C:\\x; git status', 'Set-Content -Path $d -Name x; Set-Content "$d\\HOME" C:\\x; git status',
    'Set-Content $(Get-P) C:\\x; git status', 'Get-Item env:HOME | Set-Content -Value C:\\x; git status']) rifiuta(c);
});

gruppo('PSP-95 rev11 MEDIO 5: gli array di bash (`declare -a arr=()`) e `declare -p` passano; un array su un nome pericoloso no', () => {
  for (const c of ['declare -a arr=(); git status', 'declare -a arr=(a b); git status', 'local arr=(x y); git status', 'readonly LIST=(a b); git status',
    'export X=(a); git status', 'declare arr=(); git commit -m x', 'declare -p "$name"; git status', 'declare -p arr; git status', 'typeset -a xs=(1 2); git status']) passa(c);
  for (const c of ['declare -a GIT_SSH_COMMAND=(ssh); git fetch', 'export GIT_DIR=(x); git status', 'declare -a HOME=(/x); git status',
    'local GIT_CONFIG_GLOBAL=(/x); git status', 'declare -p -n r=HOME; r=/x; git status', 'export "$v"; git status']) rifiuta(c);
});

gruppo('PSP-96 rev11 MEDIO 6: i cicli con la lista implicita (`for NOME;`, `for NOME do`, `select NOME;`) e `time for`', () => {
  for (const c of ['set -- /x; for HOME; do git status; done', 'for HOME do git status; done', 'select HOME; do git status; done',
    'time for HOME in /x; do git status; done', 'time -p for HOME in /x; do git status; done', "for GIT_SSH_COMMAND; do git fetch; done"]) rifiuta(c);
  for (const c of ['for f; do git add "$f"; done', 'for f do echo $f; done; git status', 'time git status', 'for ((i=0;i<3;i++)); do git status; done',
    'time for f in a b; do git add $f; done']) passa(c);
});

gruppo('PSP-97 rev11 BASSO 9: New-PSDrive col provider FileSystem scritto passa; calcolato o Environment no', () => {
  for (const c of ['New-PSDrive -Name P -PSProvider FileSystem -Root \\\\srv\\share -Credential $cred; git status',
    'New-PSDrive -Name P -PSProvider FileSystem -Root $root; git status', 'New-PSDrive P FileSystem $root; git status',
    'New-PSDrive -Name P -PSProvider:FileSystem -Root $root; git status', 'ndr -Name P -PSP FileSystem -Root $r; git status']) passa(c);
  for (const c of ['New-PSDrive -Name P -PSProvider $prov -Root $root; git status', "New-PSDrive -Name E2 -PSProvider Environment -Root ''; git status",
    "New-PSDrive E2 Environment ''; git status", 'New-PSDrive @args; git status', "New-PSDrive -Name E2 -PSProvider:Environment -Root ''; git status",
    'New-PSDrive -Name E2 -Root $r -PSProvider Microsoft.PowerShell.Core\\Environment; git status']) rifiuta(c);
});

gruppo('PSP-98 rev11 M6: Set-Content dalla pipeline sull ambiente', () => {
  for (const c of ["'C:\\x' | Set-Content env:HOME; git status", "'C:\\x' | sc env:GIT_CONFIG_GLOBAL; git status", 'Get-Item env:HOME | sc -Value C:\\x; git status']) rifiuta(c);
  /* rev12: as MEDIO 4, a Set-Content path that is only a variable never set here counts as a file, also with the value from the pipeline */
  for (const c of ["'C:\\x' | Set-Content -Path $p; git status", "'C:\\x' | Set-Content env:FOO; git status", "'x' | Set-Content out.txt; git status"]) passa(c);
});

test('PSP-99 rev12: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`gh repo clone o/r -- ${'-c a.b=c '.repeat(r(7_000))}`, `gh repo clone o/r ${'-- '.repeat(r(20_000))}`,
    `git clone ${'-c alias.p=status '.repeat(r(3_500))}`, `git clone -c "alias.p=${'-c a=b '.repeat(r(9_000))}status"`,
    `New-Item ${'$p '.repeat(r(20_000))}`, `New-Item "${'$p\\'.repeat(r(15_000))}a.txt"`, `${"$p = 'x'; ".repeat(r(5_000))}Set-Content $p x; git status`,
    `Set-Content ${'$a$b'.repeat(r(12_000))}; git status`, `declare ${'a=() '.repeat(r(12_000))}`, `declare -p ${'"$n" '.repeat(r(12_000))}`,
    'for A; do :; done; '.repeat(r(3_000)), `time ${'-p '.repeat(r(20_000))}for A in x; do :; done`, `New-PSDrive ${'-PSProvider FileSystem '.repeat(r(2_800))}`,
    `New-PSDrive ${'$x '.repeat(r(20_000))}`];
  for (const c of guardia((n) => n)) assert.ok(c.length <= 64 * 1024, `${c.length}`);
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona), []);
});
