/*
 * Cura rev18 (corsia STABILE, 12/12/2026): i reperti del revisore rev17 sulla guardia «pubblica senza persona» (PSP-01..131), con le
 *   attese rovesciate. ALTO A un here-document finto (`$[1<<2]`, `a[1<<2]=x`, `` `cat <<X` ``, la parola `$'X'` o `$"X"`) nascondeva
 *   le righe dopo, e un payload spezzato con `\<a capo>` non veniva riletto; ALTO B lo stesso nel corpo di un here-document vero dato a
 *   una shell (`bash <<'X'`, `sh <<X`, `| bash`); MEDIO il programma calcolato fuori da gh (`& (-join ('tw','ine')) upload`); BASSO i
 *   `foreach` in sola lettura; i mutanti m19 e m24 senza un test che li distinguesse; i tempi a 64 KB.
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

gruppo('PSP-132 rev17 ALTO A: un here-document che bash non apre non nasconde le righe dopo', () => {
  for (const c of ['echo $[1<<2]\ng\\\nh pr create --fill', 'echo $[1<<2]\ng\\\nit p\\\nush', 'echo $[1<<2]\nnp\\\nm pub\\\nlish',
    'x=$[1<<2]\nnp\\\nm pub\\\nlish', 'a[1<<2]=x\ng\\\nh pr create --fill', 'b[1<<2]+=y\ng\\\nh pr create --fill',
    "cat <<$'X'\nhi\nX\ng\\\nh pr create --fill", 'cat <<$"X"\nhi\nX\ng\\\nh pr create --fill', "cat <<$'\\x58'\nhi\nX\ng\\\nh pr create --fill",
    `echo ${BT}cat <<X${BT}\ng\\\nh pr create --fill`, ': $[1<<0]\ng\\\nh pr create --fill', 'echo $[1<<2]; \ng\\\nh pr create --fill',
    'echo $[a[1]<<2]\ng\\\nh pr create --fill', `echo "${BT}cat <<X${BT}"\ng\\\nh pr create --fill`, 'echo $[1<<2]\ngit p\\\nush',
    "cat <<$'X\\'Y'\nhi\nX'Y\ng\\\nh pr create --fill"]) rifiuta(c);
  /* a line that only bash's reading refuses (a program from braces), with nothing that makes a hidden text read again */
  for (const c of ['echo $[1<<2]\n{a,b} upload dist', 'a[1<<2]=x\ng{h,} pr create', 'x=$[1<<2]\n{x,y} submit', `echo ${BT}cat <<X${BT}\n{a,b} upload dist`,
    `echo "${BT}cat <<X${BT}"\ng{h,} pr create`]) rifiuta(c);
  for (const c of ['echo $[1<<2]\nls', 'a[1<<2]=x\nls', "cat <<$'X'\nhi\nX\nls", 'cat <<$"X"\nhi\nX\nnpm test', 'echo $((1<<2))\nls',
    "cat <<'EOF'\nline one \\\nline two\nEOF\nnpm test", "git commit -F - <<'EOF'\nfix: x\n\nmore\nEOF",
    "cat <<$'\\x58'\nhi\nX\nls", 'declare -a b[1<<2]=x\necho hi',
    /* after `]` the here-documents open again: their body is text */
    "echo $[1+1]\ncat <<'EOF'\n{a,b} upload dist\nEOF\nls", "a[1]=x; cat <<'EOF'\n{a,b} upload dist\nEOF",
    `echo ${BT}date${BT}; cat <<'EOF'\n{a,b} upload dist\nEOF`]) passa(c);
});

gruppo('PSP-133 rev17 ALTO B: il corpo di un here-document dato a una shell, spezzato con `\\<a capo>`, si rilegge', () => {
  for (const c of ["bash <<'X'\ng\\\nh pr create --fill\nX", 'sh <<X\ng\\\nh pr create --fill\nX', 'sh <<X\ng\\\nit p\\\nush\nX',
    'bash -s <<EOF\nnp\\\nm pub\\\nlish\nEOF', "cat <<'X' | bash\ng\\\nh pr create --fill\nX", "bash <<'X'\ngh pr create --fill\nX",
    "ssh host <<'X'\ng\\\nh pr create --fill\nX"]) rifiuta(c);
  /* the programs of the table with a common name (hub, tea, gt, ko, ..), written with `\` in a body given to a shell */
  for (const c of ["bash <<'X'\nh\\ub pull-request\nX", "sh <<X\nt\\ea pr create\nX", "bash <<'X'\ng\\t submit\nX", "bash <<'X'\nk\\o build .\nX"]) rifiuta(c);
  for (const c of ["git commit -F - <<'EOF'\nfix: the hub of the team\nEOF", "cat <<'EOF'\nthe pod is ok\nEOF\nnpm test"]) passa(c);
  for (const c of ["bash <<'X'\nl\\\ns -la\nX", "cat <<'X' | bash\nl\\\ns -la\nX"]) passa(c);
});

gruppo('PSP-134 rev17 BASSO: i `foreach` in sola lettura passano', () => {
  for (const c of ['foreach ($f in $files) { Write-Host $f }', 'foreach ($f in $files) { $f }', 'foreach ($f in Get-ChildItem *.md) { Get-Content $f }',
    'foreach ($f in (Get-ChildItem)) { $f.Name }', 'foreach ($i in 1..3) { $i }']) passa(c);
});

gruppo('PSP-135 rev17 mutanti m19 e m24: i casi che li distinguono', () => {
  /* m19: the rewrite of `& (..)` is skipped only when the text names nothing of the table */
  for (const c of ['&(gcm twine).Source upload dist', "& (-join ('tw','ine')) upload dist # twine", '&(gcm svn).Source commit -m x',
    "& (-join ('s','vn')) commit -m x # svn"]) rifiuta(c);
  /* m24: a `(` inside `$(` in `${..}` hides the `}` up to its own `)` */
  for (const c of ['echo "${x:-$( (a); echo }; g\\h pr create )}"', 'echo "${x:-$( case x in (a) echo }; esac; g\\h pr create )}"',
    'echo "${x:-$( echo $((1)) }; g\\h pr create )}"']) rifiuta(c);
});

gruppo('PSP-136 rev17 MEDIO: un programma calcolato con gli argomenti di una forma della tabella', () => {
  for (const c of ["& (-join ('tw','ine')) upload dist/*", "& (-join ('gl','ab')) mr create", "$p = -join ('gl','ab'); & $p mr create",
    "saps (-join ('tw','ine')) -ArgumentList 'upload dist/*'", "& (-join ('g','t')) submit", "& (-join ('wr','angler')) deploy",
    "& $t nuget push x.nupkg", "$t = -join ('do','tnet'); & $t nuget push x.nupkg"]) rifiuta(c);
  for (const c of ['& (gcm node) --version', '& $exe pr list', '.(gcm git) status', "& (Join-Path $d 'x.exe') commit -m x",
    "& $exe --version", '& $tool create x', '& $tool version', "& (Join-Path $PSScriptRoot 'build.ps1') -Configuration Debug"]) passa(c);
});

test('PSP-137 rev17: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => [`${'echo $[1<<2]\n'.repeat(r(5_000))}`, `${'a[1<<2]=x\n'.repeat(r(6_000))}`, `${"cat <<$'X'\nhi\nX\n".repeat(r(4_000))}`,
    `${`echo ${BT}cat <<X${BT}\n`.repeat(r(3_000))}`, `${'$['.repeat(r(30_000))}`, `${'a['.repeat(r(30_000))}=`, `${'g\\\nh '.repeat(r(15_000))}`,
    `bash <<'X'\n${'g\\\nh pr view 1\n'.repeat(r(4_000))}X\n`, `${"& $t upload x; ".repeat(r(4_000))}`, `${"& (-join ('a','b')) upload x\n".repeat(r(2_000))}`,
    `${'${x:-$(a)} '.repeat(r(5_000))}`];
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona, { taglio: 64 * 1024 }), []);
});
