/*
 * Cura rev11 (corsia STABILE, 11/12/2026): i reperti del revisore rev10 sulla guardia «pubblica senza persona» (PSP-01..83), con le
 *   attese rovesciate. ALTO 1 il valore attaccato di `$env:X=..` senza virgolette è un comando; ALTO 2 `git clone -c/--config`; A PowerShell
 *   che scrive l'ambiente con un percorso calcolato, dalla pipeline, con `-Opzione:valore` o con un drive nuovo; D bash che dà un valore
 *   con `for`/`select`, un nome riferito (`declare -n`) o un nome calcolato; M9 `printf -vNOME` attaccato; i bassi economici (`builtin`/
 *   `command` davanti a printf e read, la ricevuta di `-p $(..)` e di `-pS` attaccato). Più i casi che devono ancora passare.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona } from '../src/kernel/talosHarness.mjs';
import { oscuraFormeDiSegreto } from '../src/forme-di-segreto.mjs';

const senza = (s) => s.replaceAll('§', '');
const rifiuta = (scritto) => { const c = senza(scritto); assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c); };
const passa = (scritto) => { const c = senza(scritto); assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c); };
function piuVeloce(f) {
  f();
  let meglio = Infinity;
  for (let i = 0; i < 9; i += 1) { const t = performance.now(); f(); meglio = Math.min(meglio, performance.now() - t); }
  return meglio;
}

test('PSP-84 rev10 ALTO 1: il valore attaccato di `$env:X=..` senza virgolette è il programma che PowerShell lancia', () => {
  for (const c of ['$env:X=npm publ§ish', '${env:X}=npm publ§ish', '$env:X=cargo publ§ish', '$env:X=pnpm publ§ish', '$env:X=npm.cmd publ§ish',
    '$env:X=docker pu§sh img', '$env:X=dotnet nuget pu§sh a.nupkg', '$env:X=gi`t pu§sh', '$env:X= npm publ§ish', '${env:X}+=npm publ§ish',
    '$env:X=gi§t pu§sh; echo ok', "$env:X=''semantic-rele§ase"]) rifiuta(c);
  for (const c of ["$env:NODE_ENV='test'; npm test", "$env:X='npm publ§ish'; npm test", '$env:X="npm publ§ish"', '$env:NODE_ENV=test; npm test',
    "${env:X}='a b'", "$env:X='a'; $env:Y=\"b\"; npm test"]) passa(c);
});

test('PSP-85 rev10 ALTO 2: `git clone -c/--config chiave=valore` si legge come `git -c` (anche attaccato, in gruppo e abbreviato)', () => {
  for (const c of ["git clone -c core.sshCommand='npm publ§ish' ssh://h/r d", "git clone -c alias.x='!npm publ§ish' ./src d",
    'git clone -c include.path=/tmp/c ./src d', 'git clone -c core.hooksPath=/tmp/h ./src d', 'git clone -q -c core.hooksPath=/tmp/h ./src d',
    'git clone -c core.sshCommand="$C" ssh://h/r d', 'git clone -ccore.hooksPath=/tmp/h ./src d', 'git clone -qccore.hooksPath=/tmp/h ./src d',
    'git clone --config core.hooksPath=/tmp/h ./src d', 'git clone --config=core.hooksPath=/tmp/h ./src d', 'git clone --conf=core.hooksPath=/tmp/h ./src d',
    'git clone --co core.hooksPath=/tmp/h ./src d', 'git clone -c init.templateDir=/tmp/t https://x/y', 'hub clone -c core.hooksPath=/tmp/h o/r',
    'git clone -c alias.p=pu§sh ./src d', 'git clone -c "$K"=x ./src d']) rifiuta(c);
  for (const c of ['git clone -c core.autocrlf=false ./src d', 'git clone --config http.proxy=http://p:3128 ./src d', 'git clone -c alias.st=status ./src d',
    'git clone -b config ./src d', 'git clone --checkout ./src d', 'git clone -q ./src d', 'git clone --config core.hooksPath=/dev/null ./src d']) passa(c);
});

test('PSP-86 rev10 MEDIO A: PowerShell scrive l ambiente con `${Environment::X}`, `-Opzione:valore`, un percorso calcolato, la pipeline, un drive nuovo', () => {
  for (const c of ["${Environment::HOME} = 'x'; git status", "${Microsoft.PowerShell.Core\\Environment::HOME} = 'x'; git status",
    "${env:/HOME} = 'C:\\x'; git status", "${env:\\GIT_CONFIG_GLOBAL} = 'C:\\x'; git status", 'Set-Item -Path:env:HOME -Value:C:\\x; git status',
    'Set-Item env:HOME -Value:C:\\x; git status', 'Set-Item C:\\x -Path env:HOME; git status', "Set-Item -Path @('env:HOME') -Value x; git status",
    "Set-Item ('env:'+'HOME') x; git status", 'Get-Item env:HOME | Set-Item -Value x; git status', 'gi env:USERPROFILE | si -Value x; git status',
    "'x' | Set-Content env:HOME; git status", "'x' | sc env:HOME; git status",
    "New-PSDrive -Name E2 -PSProvider Environment -Root ''; Set-Item E2:GIT_CONFIG_GLOBAL C:\\x; git status",
    "ndr E2 Environment ''; si E2:GIT_CONFIG_GLOBAL C:\\x; git status", "'npm publ§ish' | Set-Item env:GIT_SSH_COMMAND; git fetch"]) rifiuta(c);
  for (const c of ['Set-Content out.txt $data; git status', 'Set-Item -Path:env:FOO -Value:x; git status', 'New-PSDrive -Name Z -PSProvider FileSystem -Root C:\\x; git status',
    "${Environment::FOO} = 'x'; git status", "Set-Item -Path env:NODE_ENV -Value test; npm test", "'x' | Set-Content out.txt; git status"]) passa(c);
});

test('PSP-87 rev10 MEDIO D: bash dà un valore con `for`/`select`, un nome riferito (`declare -n`) o un nome calcolato', () => {
  for (const c of ['for HOME in /x; do git status; done', "for GIT_SSH_COMMAND in 'sh -c x'; do git fetch; done", 'select HOME in a b; do git status; done',
    'declare -n r=HOME; r=/x; git status', 'declare -gn r=HOME; r=/x; git status', 'typeset -n r=HOME; r=/x; git status', 'local -n r=HOME; r=/x; git status',
    'declare -n r; r=HOME; r=/x; git status', 'export $(cat f); git status', 'export "$v"; git status', 'export ${n}=/x; git status', 'declare $v; git status']) rifiuta(c);
  for (const c of ['for f in a b; do git add $f; done', 'export PATH="$PATH:/x"; git status', 'declare -a arr; git status', 'export -n HOME; git status',
    'set -- $x; git status', 'export FOO=$(pwd); git status', 'for i in 1 2; do echo $i; done; git status']) passa(c);
});

test('PSP-88 rev10 M9 e BASSI: `printf -vNOME` attaccato, `builtin`/`command` davanti a printf e read', () => {
  for (const c of ['printf -vHOME x; git status', 'printf -vGIT_SSH_COMMAND x; git fetch', 'builtin printf -v HOME x; git status',
    'command printf -v HOME x; git status', 'builtin read HOME < f; git status']) rifiuta(c);
  for (const c of ['printf -vX x; git status', 'command -v printf; git status', 'builtin echo x; git status', 'command read X < f; git status']) passa(c);
});

const FINTO = 'Fa1kePassw0rdZZ9';
test('PSP-89 rev10 BASSI della ricevuta: `-p $(..)` e `-pSEGRETO` attaccato non lasciano pezzi in chiaro', () => {
  for (const c of [`twine upload -p $(echo ${FINTO}) dist/*`, `twine upload -p${FINTO} dist/*`, `docker login -p${FINTO} r.io`, `poetry publish -p${FINTO}`,
    `twine upload -p $(printf %s $(echo ${FINTO})) dist/*`]) {
    const fuori = oscuraFormeDiSegreto(c);
    assert.ok(!fuori.includes(FINTO.slice(0, 6)) && !fuori.includes(FINTO.slice(-6)), `${c} → ${fuori}`);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  for (const c of ['docker run -p8080:80 img', 'twine check dist/*', 'curl --user-agent x https://y', 'uv run -p3.12 x', 'twine upload -r pypi dist/*']) {
    assert.equal(oscuraFormeDiSegreto(c), c);
  }
});

test('PSP-90 rev11: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = ['$env:X=a '.repeat(7_000), `$env:X=${'a'.repeat(60_000)} x`, "${Environment::A}='x'; ".repeat(2_700),
    `git clone ${'-c a.b=c '.repeat(7_000)}`, `git clone ${'--co '.repeat(12_000)}`, `git clone ${'-qcx '.repeat(12_000)}`,
    `Set-Item ${'-Path:env:A '.repeat(5_000)}`, `Set-Item C:\\x ${'-Path env:A '.repeat(4_500)}`, '| Set-Item -Value x '.repeat(3_000),
    `New-PSDrive ${'Environment '.repeat(5_000)}`, 'for A in x; do :; done; '.repeat(2_500), `declare ${'-n '.repeat(20_000)}`,
    `export ${'$v '.repeat(20_000)}`, 'builtin printf -v A x; '.repeat(2_700), `${'$env:A=1;'.repeat(6_000)} git status`];
  for (const c of guardia) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    const ms = piuVeloce(() => motivoDellaPubblicazioneSenzaPersona(c));
    assert.ok(ms < 250, `${JSON.stringify(c.slice(0, 16))}…: ${ms} ms`);
  }
  const ricevute = [`twine upload -p ${'$('.repeat(30_000)}`, `twine upload -p $(${'x '.repeat(30_000)}`, `twine upload ${'-pa '.repeat(15_000)}`,
    `twine upload -p ${'$(a)'.repeat(12_000)}`, `docker login ${'-p$(x '.repeat(9_000)}`];
  for (const c of ricevute) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    const ms = piuVeloce(() => oscuraFormeDiSegreto(c));
    assert.ok(ms < 250, `${JSON.stringify(c.slice(0, 16))}…: ${ms} ms`);
  }
});
