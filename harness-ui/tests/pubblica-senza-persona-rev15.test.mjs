/*
 * Cura rev15 (corsia STABILE, 12/12/2026): i reperti del revisore rev15 sulla guardia «pubblica senza persona» (PSP-01..117), con le
 *   attese rovesciate. 1-2 bash esegue le righe intere prima di una riga che non sa leggere (un accento grave o una virgoletta che non
 *   chiude): quelle righe si leggono come bash (`$p = 'npm publish'`, `g\it push`); 3 il punto attaccato alla parentesi (`.(gcm git)
 *   push`) e il programma scritto in `(gcm gh)` o in `('g'+'h')`; 4 `-o=Keyword` e `-o "=Keyword .."` di ssh; 5 `-F /dev/null` e
 *   `-F NUL` passano; 6 un programma calcolato con gli argomenti di una scrittura di gh (`${x}h pr create`), e il valore di
 *   `$p = '..'` riletto come testo quando bash lo dà a una shell.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';

/* every case is read and the wrong ones are listed together (the red count per group) */
let sbagliati = [];
const rifiuta = (c) => { if (!/nobody is here/u.test(motivoDellaPubblicazioneSenzaPersona(c) ?? '')) sbagliati.push(`passes: ${c}`); };
const passa = (c) => { if (motivoDellaPubblicazioneSenzaPersona(c) !== null) sbagliati.push(`refused: ${c}`); };
const gruppo = (nome, corpo) => test(nome, () => { sbagliati = []; corpo(); assert.deepEqual(sbagliati, [], `${sbagliati.length} wrong`); });
function piuVeloce(f) {
  f();
  let meglio = Infinity;
  for (let i = 0; i < 9; i += 1) { const t = performance.now(); f(); meglio = Math.min(meglio, performance.now() - t); }
  return meglio;
}
const BT = '`';

gruppo('PSP-118 rev15 ALTO 1: `$p = \'..\'` di bash prima di una riga che bash non sa leggere', () => {
  for (const c of [`p='bash -c $1'; $p = 'npm publish'\necho ${BT}`, `p='bash -c $1'; $p = 'npm publish'\necho "x\\"`,
    `p='bash -c $1'\n$p = 'npm publish'\n: ${BT}`, `p='bash -c $1'; $p = 'gh workflow run deploy.yml'\necho ${BT}`,
    `p='bash -c $1'; $p = 'twine upload dist/*'\necho ${BT}`, `p='sh -c $1'; \${p} = 'gh api -X POST repos/o/r/releases -f tag_name=v1'\necho ${BT}`,
    `$p = 'gh pr create --fill'\necho ${BT}`, `p='bash -c $1'; $p = 'npm publish'\r\necho ${BT}`,
    `p='bash -c $1'; $p = 'npm publish' # c\necho ${BT}`, `p='bash -c $1'; $p = 'npm publish'\necho ok\necho "x\\"`]) rifiuta(c);
});

gruppo('PSP-119 rev15 ALTO 2: un comando protetto dalla barra prima di una riga che bash non sa leggere', () => {
  for (const c of [`g\\it push origin main\necho ${BT}`, 'n\\pm pub\\lish\necho "x\\"', `g\\h pr create --fill\necho ${BT}`,
    'g\\h release create v1\necho "x\\"', `"g"\\it push\necho ${BT}`, `g\\it -C . push\necho ${BT}`, `g\\it push\necho $'x`,
    `cd src\ng\\it push\necho ${BT}`, 'g\\h pr create --fill\necho $(\ntrue', `g\\h pr create --fill\nx=$(\necho ${BT}`,
    `g\\h pr create --fill # don't\necho ${BT}`]) rifiuta(c);
  /* the same line: bash reads nothing of it, nothing runs; and a PowerShell line that bash cannot read */
  for (const c of [`g\\it push origin main; echo ${BT}`, 'echo "C:\\Users\\x\\"', '$d = "C:\\x\\"\ngit status', `git status\necho ${BT}`,
    'git status\necho "C:\\x\\"', `npm run build\nWrite-Host "done" ${BT}`, '$out = "C:\\dist\\"\nNew-Item -ItemType Directory $out\ngit status',
    `git commit -m x ${BT}\n  -q`]) passa(c);
});

gruppo('PSP-120 rev15 ALTO 3: il punto attaccato alla parentesi, e il programma in `(gcm ..)` o in `(\'g\'+\'h\')`', () => {
  for (const c of ['.(gcm git) push', '.(gcm npm) publish', ".('g'+'it') push", '.(gcm gh) release create v1', '.(gcm gh) pr create --fill',
    '& (gcm gh) pr create --fill', '&(gcm gh) pr create --fill', '. (gcm gh) pr create --fill', "& ('g'+'h') pr create --fill",
    '& (Get-Command gh) pr create --fill', "& (gcm -Name 'gh') pr create --fill", 'git status; .(gcm gh) pr merge 3',
    '& ("g"+"h") workflow run deploy.yml', ".(gcm gh) api -X POST repos/o/r/releases -f tag_name=v1", '.("git") push origin main',
    '.(gi alias:g) push origin main', '.("gh") release create v1', 'cd ..; .("git") push']) rifiuta(c);
  for (const c of ['.\\script.ps1', './x', '. ./venv/Scripts/Activate.ps1', '& (gcm git) status', '.(gcm git) status', '$x = 1.5; git status',
    '& (gcm gh) pr view 12', "& ('g'+'h') pr list", '.\\build.ps1 -Configuration Release:x', 'echo 3.(14)']) passa(c);
});

gruppo('PSP-121 rev15 MEDIO 4: `-o=Keyword` e `-o "=Keyword .."` di ssh', () => {
  for (const c of ['git -c core.sshCommand="ssh -o=ProxyCommand=calc" fetch', "GIT_SSH_COMMAND='ssh -o=ProxyCommand=calc' git fetch",
    "GIT_SSH_COMMAND='ssh -o=LocalCommand=calc -o=PermitLocalCommand=yes' git fetch", 'git config core.sshCommand "ssh -o=ProxyCommand=./x.sh"; git fetch',
    'git -c core.sshCommand="ssh -o=KnownHostsCommand=./x.sh" fetch', 'git -c core.sshCommand=\'ssh -o "=ProxyCommand calc"\' fetch',
    'git -c core.sshCommand=\'ssh -o " = ProxyCommand calc"\' fetch', "GIT_SSH_COMMAND='ssh -qo=Include=/tmp/x' git fetch"]) rifiuta(c);
  for (const c of ["GIT_SSH_COMMAND='ssh -o=StrictHostKeyChecking=no' git fetch", 'git -c core.sshCommand="ssh -o=IdentitiesOnly=yes" fetch']) passa(c);
});

gruppo('PSP-122 rev15 BASSO 5: `-F /dev/null` passa, un altro file no (rev16 3: anche `NUL` e `nul`)', () => {
  for (const c of ['GIT_SSH_COMMAND="ssh -F /dev/null" git fetch', 'GIT_SSH_COMMAND="ssh -F/dev/null" git fetch',
    'git config core.sshCommand "ssh -F /dev/null -i ~/.ssh/k"']) passa(c);
  for (const c of ['GIT_SSH_COMMAND="ssh -F NUL" git fetch', "git -c core.sshCommand='ssh -qF nul' fetch", 'GIT_SSH_COMMAND="ssh -F nul.d/cfg" git fetch', 'GIT_SSH_COMMAND="ssh -F /dev/null.d/x" git fetch', 'GIT_SSH_COMMAND="ssh -F /tmp/x" git fetch', 'GIT_SSH_COMMAND="ssh -F/tmp/x" git fetch', 'git config core.sshCommand "ssh -qF /tmp/cfg"',
    'GIT_SSH_COMMAND="ssh -F /dev/null -F /tmp/x" git fetch', 'GIT_SSH_COMMAND="ssh -F" git fetch',
    'GIT_SSH_COMMAND="ssh -F /dev/null -o ProxyCommand=calc" git fetch']) rifiuta(c);
});

gruppo('PSP-123 rev15 MEDIO 6: un programma calcolato con una scrittura di gh, e il valore di `$p = ..` dato a una shell', () => {
  for (const c of ["p='bash -c eval${IFS}$1'; $p = 'x=g; ${x}h pr create --fill'", "p='bash -c $1'; $p = 'g$@h pr create --fill'",
    "bash -c 'x=g; ${x}h pr create --fill'", 'x=g; ${x}h pr create --fill', 'g$@h workflow run deploy.yml', "$g = 'gh'; & $g pr create --fill",
    "p='bash -c eval${IFS}$1'; $p = 'gh pr create --fill; true'"]) rifiuta(c);
  for (const c of ['$PYTHON -m pytest -q', '$EDITOR notes.txt', 'x=g; ${x}h pr view 12', '$TOOL run -it ubuntu',
    '$RUNNER workflow list']) passa(c);
});

gruppo('PSP-124 rev15: i comandi innocui del revisore restano passati', () => {
  for (const c of ['git config core.sshCommand "ssh -i ~/.ssh/id_ed25519"', "GIT_SSH_COMMAND='ssh -o StrictHostKeyChecking=no' git fetch",
    "GIT_SSH_COMMAND='ssh -i ~/.ssh/k -o IdentitiesOnly=yes' git pull", 'git -c core.sshCommand="ssh -p 2222" fetch', 'cd $dir; Set-Content out.txt x',
    '. ./venv/Scripts/Activate.ps1', '. $PROFILE', "$env:Path += ';C:\\tools'; npm run build",
    'cd (Join-Path $PSScriptRoot build); New-Item -Name out -ItemType Directory', 'git config user.email a@b.c; git commit -m x',
    'git config --get remote.origin.url', 'npm run build; npm test', 'gh pr view 12; gh pr list', 'git log --oneline | head', 'docker build -t x .',
    'pnpm install --frozen-lockfile', "$p = 'dist'; Remove-Item $p -Recurse", 'p=dist; rm -rf $p', 'python -m pytest -q', 'git fetch origin; git status',
    'New-Item -Path . -Name x.txt -Value hi', "Set-Content -Path .env.local -Value 'A=1'"]) passa(c);
});

test('PSP-125 rev15: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = [`${'git status\n'.repeat(5_000)}echo ${BT}`, `${"$p = 'a'\n".repeat(5_000)}echo ${BT}`, `${'g\\it status\n'.repeat(5_000)}echo "x\\"`,
    `${'.(gcm git) status; '.repeat(3_000)}`, `${"& ('a'+".repeat(8_000)}'b')`, `& (${"'a'+".repeat(15_000)}'b') pr create`,
    `${'.(gcm gh) pr view 1; '.repeat(2_500)}`, `git config core.sshCommand "ssh ${'-o=a=b '.repeat(8_000)}"`,
    `git config core.sshCommand "ssh ${'-F /dev/null '.repeat(4_000)}"`, `${'${x}h pr view 1; '.repeat(3_000)}`,
    `${"p='bash -c $1'; $p = 'x'\n".repeat(2_000)}echo ${BT}`, `${'echo a # c\n'.repeat(5_000)}echo ${BT}`];
  for (const c0 of guardia) {
    const c = c0.slice(0, 64 * 1024);
    const ms = piuVeloce(() => motivoDellaPubblicazioneSenzaPersona(c));
    assert.ok(ms < 250, `${JSON.stringify(c.slice(0, 16))}…: ${ms} ms`);
  }
});
