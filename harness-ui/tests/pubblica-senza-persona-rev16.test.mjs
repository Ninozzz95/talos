/*
 * Cura rev16 (corsia STABILE, 12/12/2026): i reperti del revisore rev16 sulla guardia «pubblica senza persona» (PSP-01..125), con le
 *   attese rovesciate. 1 il taglio di rev15 aggirato: `${x:-"}"}` chiuso alla prima graffa e il corpo di un here-document letto come
 *   comandi (bash legge le virgolette e gli annidamenti dentro `${..}` e salta il corpo fino al delimitatore; man bash, Parameter
 *   Expansion e Here Documents); 2 il programma in `& (..)` scritto in ogni altra forma (`& (gcm -Name:gh)`, `& @(gcm gh)`, `& (-join
 *   ('g','h'))`); 3 `-F nul` (per l'ssh di Git for Windows `nul` è un file vero); 4 `-I`, `PKCS11Provider` e `SecurityKeyProvider` di ssh
 *   caricano una libreria; 5 i tempi a 64 KB; 6 tre falsi rifiuti (un here-document con un apostrofo, `${x:-"}"}`, `foreach ($f in ..)`).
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
const BT = '`';

gruppo('PSP-126 rev16 ALTO 1: `${x:-"}"}` e il corpo di un here-document non nascondono le righe dopo', () => {
  for (const c of [': ${x:-"}"}\ng\\h pr create --fill', "echo ${x:-'}'}\ng\\h pr create --fill", 'echo ${x:-"}"}; g\\h pr create --fill',
    ": ${x:-\"}\"}\ng''h pr create --fill", ': ${x:-"}"}\nx=g; ${x}h pr create --fill', ': ${x:-"}"}\ng\\h workflow run deploy.yml',
    ': ${x:-"}"}\ng\\h api -X POST repos/o/r/issues -f title=x', `cat <<'X'\nit's\nX\ng\\h pr create --fill\necho ${BT}`,
    ': ${x:-"}"}\n"g"h pr create --fill', 'echo "${x:-"}"}"\ng\\h pr create --fill', "echo \"${x:-'}'}\"\ng\\h pr create --fill",
    'echo ${x:-$(echo })}\ng\\h pr create --fill', 'echo ${x:-${y:-}}}\ng\\h pr create --fill', `echo \${x:-${BT}echo }${BT}}\ng\\h pr create --fill`,
    `cat <<-X\n\tit's\n\tX\ng\\h pr create --fill\necho ${BT}`, `cat <<"X"\nit's\nX\ng\\h pr create --fill\necho ${BT}`,
    `cat <<X\r\nit's\r\nX\r\ng\\h pr create --fill\r\necho ${BT}`, `cat <<'X' ; g\\h pr create --fill\nit's\nX\necho ${BT}`,
    "echo ${x:-\\'}\ngh pr create --fill\necho '}", 'echo ${x:-$(gh pr create --fill)}', 'x=${y:-$(gh pr create)}']) rifiuta(c);
  /* the body of a here-document is still read when it is a program's input or expanded (`sh <<X`, `$(..)` in an unquoted body) */
  for (const c of ["sh <<'X'\ng\\h pr create --fill\nX", 'bash <<X\ngit push\nX', 'cat <<X\n$(g\\h pr create --fill)\nX',
    '((1<<2))\ng\\h pr create --fill\n2', 'echo $((1<<2))\ng\\h pr create --fill']) rifiuta(c);
  for (const c of ["cat <<'EOF'\nhello\nEOF", "cat <<EOF > notes.txt\nit's fine\nEOF\nnpm test", 'echo ${x:-"}"}', 'echo ${HOME}/x; git status']) passa(c);
});

gruppo('PSP-127 rev16 ALTO 2: il programma in `& (..)` e in `. (..)` scritto in ogni altra forma', () => {
  const forme = ['(gcm -Name:gh)', '((gcm gh))', '( (gcm gh) )', '@(gcm gh)', '(gcm gh | select -First 1)', '(gcm gh).Source',
    '(Get-Command gh -ErrorAction Stop)', "(-join ('g','h'))", "(('g','h') -join '')", "('{0}{1}' -f 'g','h')", "('xgh'.Substring(1))",
    "('GH'.ToLower())", '("g$(\'h\')")', '(gcm gh)[0]', '(gcm gh).Path', "(gcm ('g'+'h'))", '(gal gh)'];
  for (const f of forme) { rifiuta(`& ${f} pr create --fill`); rifiuta(`. ${f} pr create --fill`); }
  for (const c of ['& (gcm -Name:gh) workflow run deploy.yml', "& (-join ('g','h')) api -X POST repos/o/r/issues -f title=x",
    'git status; &(gcm gh).Source pr merge 3', '& (gcm git -CommandType Application) push origin main', "& (('n','pm') -join '') publish",
    "saps ('g'+'h') -ArgumentList 'pr','create'", "Start-Process -FilePath (gcm gh) 'pr create --fill'", "saps $q -ArgumentList 'pr','create'",
    "Start-Process $q 'workflow run deploy.yml'", "saps -ArgumentList 'pr','create' -FilePath $q", "saps 'pr create' -FilePath $q",
    "Start-Process -ArgumentList 'pr create --fill' -FilePath ('g'+'h')", "saps -ArgumentList 'pr','create' -FilePath gh",
    "Start-Process -ArgumentList 'push' git", "saps -Args 'pr create' gh", "saps -ArgumentList 'pr','create' $q", "saps -Args 'pr create' $q",
"Start-Process -Wait ('g'+'h') -ArgumentList 'pr create'",
    "saps -Verb RunAs ('g'+'h') 'pr create'", "saps -ArgumentList 'pr create' ('g'+'h')", "saps cmd -ArgumentList ('/c gh pr create')"]) rifiuta(c);
  for (const c of ['Start-Process (gcm node) --version', "Start-Process (Join-Path $PWD 'app.exe')", "saps $exe -ArgumentList '/S'", "saps -ArgumentList '--version' -FilePath $q",
    "Start-Process -ArgumentList '/S' -FilePath setup.exe", "Start-Process -ArgumentList 'pr','list' -FilePath gh",
    "Start-Process -Wait (Join-Path $d 'setup.exe') -ArgumentList '/S'", "saps -FilePath cmd -ArgumentList ('/c gh pr list')", 'saps -Wait (gcm node) --version']) passa(c);
  for (const c of ['& (gcm node) --version', '& $exe pr list', '& (gcm gh) pr view 12', '.(gcm git) status', "& (Join-Path $PSScriptRoot 'build.ps1') -Configuration Debug",
    ". (Join-Path $PSScriptRoot 'env.ps1')", "& ('{0}{1}' -f 'no','de') --version", 'echo 3.(14)', '$x = (Get-Date).Year; Write-Host $x']) passa(c);
});

gruppo('PSP-128 rev16 MEDIO 3: `-F nul` di ssh è un file vero (l\'ssh di Git for Windows): solo `/dev/null` passa', () => {
  for (const c of ['GIT_SSH_COMMAND="ssh -F nul" git fetch', 'GIT_SSH_COMMAND="ssh -F NUL" git fetch', "git -c core.sshCommand='ssh -qF nul' fetch",
    'GIT_SSH_COMMAND="ssh -F NUL:" git fetch', 'GIT_SSH_COMMAND="ssh -F ./nul" git fetch', 'GIT_SSH_COMMAND="ssh -F //dev/null" git fetch',
    'GIT_SSH_COMMAND="ssh -F /dev/null/../x" git fetch', 'GIT_SSH_COMMAND="ssh -F /dev/./null" git fetch', 'git config core.sshCommand "ssh -Fnul"']) rifiuta(c);
  for (const c of ['GIT_SSH_COMMAND="ssh -F /dev/null" git fetch', 'GIT_SSH_COMMAND="ssh -F/dev/null" git fetch',
    "git -c core.sshCommand=\"ssh -F '/dev/null'\" fetch", 'git config core.sshCommand "ssh -qF /dev/null -i ~/.ssh/k"']) passa(c);
});

gruppo('PSP-129 rev16 BASSO 4: `-I`, `PKCS11Provider` e `SecurityKeyProvider` di ssh caricano una libreria', () => {
  for (const c of ['GIT_SSH_COMMAND="ssh -I evil.dll" git fetch', 'git -c core.sshCommand="ssh -oPKCS11Provider=./evil.dll" fetch',
    "GIT_SSH_COMMAND='ssh -oSecurityKeyProvider=lib.so' git fetch", 'GIT_SSH_COMMAND="ssh -I/tmp/x.so" git fetch', 'GIT_SSH_COMMAND="ssh -qI x.dll" git fetch',
    'git -c core.sshCommand=\'ssh -o "PKCS11Provider x.dll"\' fetch', 'git config core.sshCommand "ssh -o SecurityKeyProvider=./k.so"',
    "GIT_SSH_COMMAND='ssh -o=pkcs11provider=x.so' git fetch"]) rifiuta(c);
  for (const c of ['GIT_SSH_COMMAND="ssh -i ~/.ssh/k" git fetch', "GIT_SSH_COMMAND='ssh -o IdentitiesOnly=yes' git fetch"]) passa(c);
});

gruppo('PSP-130 rev16 BASSO 6: i falsi rifiuti del revisore passano, il resto della lettura no', () => {
  for (const c of ["cat <<'EOF2'\nit's fine\nEOF2\nnpm test", 'echo ${x:-"}"}\nnpm test',
    "$ErrorActionPreference = 'Stop'\n$files = Get-ChildItem -Recurse -Filter *.ts\nforeach ($f in $files) { Write-Host $f.Name }",
    "cat <<-EOF\n\tit's\n\tEOF\nnpm run build", 'echo "${x:-"}"}"\nnpm test', 'foreach ($f in Get-ChildItem *.ts) { Write-Host $f }',
    'foreach ($n in 1..3) { Write-Host $n }', 'foreach ($f in $files) { Write-Host $f.Name }', "echo ${x:-'}'}\nnpm test",
    "((x = 1<<2))\necho '$(gh pr create)'", "cat <<X\r\na\r\nX\r\necho '$(gh pr create)'"]) passa(c);
  for (const c of ['foreach ($f in gh pr create --fill) { }', 'foreach ($r in $repos) { git -C $r push }', "foreach ($x in 1) { & (-join ('g','h')) pr create --fill }",
    `cat <<'EOF2'\nit's fine\nEOF2\ng\\h pr create --fill`, "$f = 'C:\\x\\.git\\config'; foreach ($f in $l) { Set-Content $f x }",
    "$_ = 'gh'; ls | % { & $_ -R o/r pr create }; & $_ -R o/r pr create"]) rifiuta(c);
});

test('PSP-131 rev16: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`${'.('.repeat(r(32_766))}\n${BT}`, `${'${x:-"}"} '.repeat(r(5_000))}echo ${BT}`, `${"cat <<'X'\nit's\nX\n".repeat(r(4_000))}`,
    `${'& (gcm node) --version; '.repeat(r(2_500))}`, `${'& ('.repeat(r(20_000))}`, `${'& @('.repeat(r(15_000))}`, `cat <<X\n${'line\n'.repeat(r(12_000))}X\n`,
    `${'git <<X\n'.repeat(r(8_000))}`, `${'echo x <<X '.repeat(r(6_000))}\n`, `${'${'.repeat(r(30_000))}`, `${'${x:-$('.repeat(r(9_000))}`,
    `${'echo "${x:-\'}\'}"\n'.repeat(r(3_000))}echo ${BT}`, `${'$x = "${a}"\n'.repeat(r(5_000))}echo ${BT}`, `${"& (-join ('g','h')) pr view 1; ".repeat(r(2_000))}`,
    `${'foreach ($f in $files) { Write-Host $f }\n'.repeat(r(1_500))}`, `${'g\\h pr view 1\n'.repeat(r(4_000))}echo ${BT}`,
    `${'.(a)x\n'.repeat(r(11_000))}${BT}`, `${Array.from({ length: r(9_000) }, (_, i) => `.(a)${i}`).join('\n')}\n${BT}`, `${'.(a)\n'.repeat(r(13_000))}${BT}`,
    `saps ${'-a (1) '.repeat(r(9_000))}`, `saps ${'-Verb x '.repeat(r(8_000))}(a)`, `${"saps -a 'pr create' -f ('g'+'h')\n".repeat(r(2_000))}`];
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona, { taglio: 64 * 1024 }), []);
});
