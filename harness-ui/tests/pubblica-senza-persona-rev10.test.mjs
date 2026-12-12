/*
 * Cura rev10 (corsia STABILE, 11/12/2026): i reperti del revisore rev9 sulla guardia «pubblica senza persona» (PSP-01..75), con le
 *   attese rovesciate: ogni forma si rifiuta, e la ricevuta del rifiuto non lascia in chiaro nessun pezzo del segreto finto.
 *   F `env -S` dietro un involucro o un lanciatore; A PowerShell che scrive l'ambiente per altre vie; B un programma calcolato accanto
 *   a una cartella spostata; C `+=`; D `read`/`printf -v`/`set /p`; E i modelli di `git init`/`git clone`; R la ricevuta che legge le
 *   virgolette e gli escape delle shell. Più i casi che devono ancora passare.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona, talosLavora } from '../src/kernel/talosHarness.mjs';
import { noLineari } from './aiuto/tempo-lineare.mjs';
import { oscuraFormeDiSegreto } from '../src/forme-di-segreto.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const enc = new TextEncoder();
const risposta = (delta, fine) => new Response(new ReadableStream({ start(c) {
  c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`));
  c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: fine }] })}\n\n`));
  c.enqueue(enc.encode('data: [DONE]\n\n')); c.close();
} }));
const chiamaShell = (comando) => risposta({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] }, 'tool_calls');

const senza = (s) => s.replaceAll('§', '');
const rifiuta = (scritto) => { const c = senza(scritto); assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c); };
const passa = (scritto) => { const c = senza(scritto); assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c); };

test('PSP-76 rev9-F (ALTO): `env -S`/`--split-string` dietro un involucro o un lanciatore si legge come quello davanti', () => {
  for (const c of ["sudo env -S'npm publ§ish'", "nohup env --sp='npm publ§ish'", "uv run env -S'npm publ§ish'", 'hatch env run -- env -S"npm publ§ish"',
    "npx env -S'cargo publ§ish'", "echo x | xargs env -S'npm publ§ish'", "sudo -u bob env -S'gi§t pu§sh'", "timeout 5 env --split-string='gh rel§ease create v1'",
    "git submodule foreach env -S'gi§t pu§sh'", "nice -n 5 sudo env -iS'npm publ§ish'", "poetry run env -S'twine upload dist/x'"]) rifiuta(c);
  for (const c of ['env FOO=1 npm test', 'sudo npm install', 'npx eslint .', 'sudo env FOO=1 npm test', "sudo env -S'npm test'", "uv run env -S'pytest -q'",
    'conda env list', 'python -m venv env', 'nohup env node server.js', 'echo x | xargs env ls']) passa(c);
});

test('PSP-77 rev9-A (MEDIO): PowerShell scrive l ambiente anche con `${env:X}`, `+=`, `Environment::`, `-Path env: -Name`, Rename/Copy-Item e `Set-Location env:`', () => {
  for (const c of ["${env:HOME} = 'C:\\x'; git status", "$env:XDG_CONFIG_HOME += 'C:\\x'; git status", "${env:GIT_CONFIG_GLOBAL} = 'C:\\x'; git status",
    'Set-Item Environment::HOME C:\\x; git status', 'Set-Item Microsoft.PowerShell.Core\\Environment::GIT_CONFIG_GLOBAL C:\\x; git status',
    'New-Item -Path env: -Name HOME -Value C:\\x; git status', 'Rename-Item env:XYZ GIT_CONFIG_GLOBAL; git status', 'Copy-Item env:XYZ env:HOME; git status',
    'Set-Location env:; Set-Item HOME C:\\x; git status', "$env:HOME='C:\\x'; & ('gi'+'t') status", "Set-Item -Path Env:HOME -Value C:\\x; & ('gi'+'t') status",
    'Move-Item env:FOO env:GIT_DIR; git status', 'Rename-Item -Path env:FOO -NewName HOME; gh co 1', "${env:GIT_DIR}='C:\\evil'; git status",
    'New-Item -Path Environment:: -Name GIT_CONFIG_GLOBAL -Value C:\\x; git status', 'sl env:; si XDG_CONFIG_HOME C:\\x; git status',
    "$env:GIT_SSH_COMMAND += ' -v'; git fetch", "${env:GIT_PAGER} += 'less'; git log", 'New-Item -Path env: -Name $n -Value x; git status']) rifiuta(c);
  for (const c of ["$env:NODE_ENV='test'; npm test", "$env:NODE_ENV = 'test'; git status", "${env:FOO} = 'x'; git status", '$env:PATH += ";C:\\bin"; git status',
    'Set-Item Environment::FOO x; git status', 'New-Item -Path env: -Name FOO -Value x; git status', 'Rename-Item env:FOO BAR; git status',
    'Copy-Item a.txt b.txt; git status', 'Set-Location src; git status', 'Set-Location env:; Get-ChildItem', 'git status', "${env:GIT_DIR} = '.git'; git status"]) passa(c);
});

test('PSP-78 rev9-B (MEDIO): una cartella di configurazione spostata accanto a un programma calcolato dalla shell', () => {
  for (const c of ['HOME=/tmp/x g$@it status', 'HOME=/tmp/x g$()it status', 'HOME=/tmp/x g${X}it status', 'HOME=/tmp/x "$(echo g)it" status',
    'G=g""it; HOME=/tmp/x $G status', 'HOME=/tmp/x ?it status', 'XDG_CONFIG_HOME=/tmp/x g$@h co 1', 'export HOME=/tmp/x; g$()it status',
    'GH_CONFIG_DIR=/tmp/x `echo gh` co 1', "$env:APPDATA = 'C:\\x'; & $g status"]) rifiuta(c);
  for (const c of ['HOME=/tmp/x ls', 'HOME=/tmp/x npm test', '$PYTHON script.py', '$EDITOR notes.txt', "$env:HOME = 'C:\\x'; npm test",
    'HOME=/dev/null $EDITOR notes.txt', 'HOME= g$@it status']) passa(c);
});

test('PSP-79 rev9-C (MEDIO): `NOME+=valore` è un assegnamento (davanti al comando e dopo `export`)', () => {
  for (const c of ['XDG_CONFIG_HOME+=/tmp/x git status', 'GIT_CONFIG_GLOBAL+=/tmp/x.cfg git status', 'export XDG_CONFIG_HOME+=/tmp/x; gh co 1',
    'GIT_DIR+=/tmp/evil git status', 'HOME+=/x g"i"t status', "GIT_SSH_COMMAND+='; npm publ§ish' git fetch", 'GIT_EXEC_PATH+=/tmp/x git status']) rifiuta(c);
  for (const c of ['X+=1; echo $X', 'PATH+=:/opt/bin git status', 'CFLAGS+=-O2 make', 'export PATH+=:/x; git log', 'GIT_CONFIG_GLOBAL+= git status']) passa(c);
});

test('PSP-80 rev9-D (BASSO): `read`, `printf -v` e `set /p` di cmd danno un valore che non si vede', () => {
  for (const c of ['read HOME <<< /tmp/x; git status', 'printf -v XDG_CONFIG_HOME %s /tmp/x; git status', 'set /p HOME=<f.txt && git status',
    'read -r GIT_DIR < f; git status', 'read -p "dir: " GIT_CONFIG_GLOBAL; git status', 'printf -v GIT_SSH_COMMAND %s x; git fetch']) rifiuta(c);
  for (const c of ['read -r line < f; git status', 'printf -v x %s 1; git status', 'set /p NAME=Your name: && git status', 'printf "%s" HOME; git status',
    'read HOME <<< /tmp/x; npm test']) passa(c);
});

test('PSP-81 rev9-E (MEDIO): i modelli di `git init`/`git clone` (gli hook vengono copiati e girano)', () => {
  for (const c of ['GIT_TEMPLATE_DIR=/tmp/x git clone a b', 'git clone --template=/tmp/x a b', 'git -c init.templateDir=/tmp/x clone a b',
    'git clone --template /tmp/x a b', 'git init --templ=/tmp/x', 'git -c init.templatedir=/tmp/x init', 'export GIT_TEMPLATE_DIR=/tmp/x; git init']) rifiuta(c);
  for (const c of ['git clone a b', 'git init', 'git clone --depth 1 a b', 'GIT_TEMPLATE_DIR= git init', 'git clone --template= a b', 'git log --template=x']) passa(c);
});

const FINTO = 'Fa1kePassw0rdZZ9';
const RICEVUTE_RIFIUTATE = [`twine upload -u __token__ -p a\\;${FINTO} dist/*`, `twine upload -p "a\\";${FINTO}" dist/*`, `twine upload --password=a\\&${FINTO} dist/*`,
  `cargo publ§ish --token "x\\"|${FINTO}"`, `docker login -u bob -p 'a'\\'';${FINTO}' x && docker pu§sh x`, `twine upload -p $'a;${FINTO}' dist/*`,
  `twine upload -p "a\`";${FINTO}" dist/*`, `twine upload -p a^&${FINTO} dist/*`, `twine upload -p 'a\n${FINTO}' dist/*`, `poetry publ§ish -p "a\n${FINTO}"`,
  `twine upload -p @'\na;${FINTO}\n'@ dist/*`, `uv publ§ish --token a\\|${FINTO}`, `twine upload -p $'a\\';${FINTO}' dist/*`,
  `twine upload -p @'\nit's;${FINTO}\n'@ dist/*`];
const nessunPezzo = (testo, c) => {
  for (const pezzo of ['Fa1ke', 'Passw0rd', 'ZZ9', 'kePa', 'rdZZ']) assert.ok(!testo.includes(pezzo), `${c} -> ${testo}`);
};
test('PSP-82 rev9-R (MEDIO, sicurezza): la ricevuta legge le virgolette e gli escape (`\\`, il backtick, `^`, `$\'..\'`, `\'\\\'\'`, gli a-capo, le here-string)', async () => {
  for (const scritto of RICEVUTE_RIFIUTATE) {
    const c = senza(scritto);
    rifiuta(c);
    const fuori = oscuraFormeDiSegreto(c);
    nessunPezzo(fuori, c);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  nessunPezzo(oscuraFormeDiSegreto(`curl -u bob:a\\;${FINTO} -T f ftp://x`), 'curl -u'); // non rifiutato (limite dichiarato), ma la forma si oscura
  /* le ricevute senza segreti restano come prima */
  for (const c of ["echo 'a;b' ; docker run -p 8080:80 img", 'git commit -m "x; y" && docker run -p 80:80 i', "echo it's & docker run -p 8080:80 img",
    "awk '{print $1; print $2}' f | tsc -p .", 'git commit -m "fix \\"x\\"; done" && docker run -p 8080:80 img', 'echo a\\;b; twine check dist/*',
    'twine upload dist/*', 'docker login -u bob --password-stdin < f', 'curl -s https://x/y', "Write-Host \"a`\"b\"; uv run -p 3.12 x"]) assert.equal(oscuraFormeDiSegreto(c), c);
  for (const scritto of RICEVUTE_RIFIUTATE) {
    const comando = senza(scritto);
    const cartella = cartellaDiProva('talos-pubblica-senza-persona-');
    const eventi = []; let n = 0;
    await talosLavora({
      cartella, task: { consegna: 'work' }, modello: 'x', chiave: 'y', livelloAccesso: 'accesso-pieno', giriMassimi: 3, nessunoDavanti: true,
      onDelta: () => {}, onGiro: (e) => eventi.push(e),
      eseguiComandoSandboxatoFn: async () => ({ codice: 0, testo: 'ok', parziale: '' }),
      fetchDiRete: async () => { n += 1; return n === 1 ? chiamaShell(comando) : risposta({ content: 'done' }, 'stop'); },
    });
    const ricevute = eventi.filter((e) => e?.tipo === 'ricevuta' && e.ricevuta?.via === 'pubblica-senza-persona');
    assert.ok(ricevute.length > 0, `la ricevuta del rifiuto c è: ${comando}`);
    for (const e of ricevute) nessunPezzo(JSON.stringify(e), comando);
  }
});

test('PSP-83 rev10: le regole nuove restano lineari a 64 KB (sotto i 50 ms)', () => {
  const guardia = (r) => ['sudo env '.repeat(r(7_200)), `sudo ${'env -S x '.repeat(r(7_000))}`, 'Rename-Item env:A B; '.repeat(r(3_100)), '${env:HOME} = x; '.repeat(r(3_800)),
    'HOME=x g$@it '.repeat(r(5_000)), 'X+=1 '.repeat(r(13_000)), `git clone ${'--template=x '.repeat(r(5_000))}`, 'read HOME; '.repeat(r(5_900)),
    'Set-Location env:; '.repeat(r(3_400)), `New-Item -Path env: ${'-Name x '.repeat(r(7_000))}`, `${'HOME=x '.repeat(r(4_000))}${'$G '.repeat(r(10_000))}`];
  for (const c of guardia((n) => n)) assert.ok(c.length <= 64 * 1024, `${c.length}`);
  assert.deepEqual(noLineari(guardia, motivoDellaPubblicazioneSenzaPersona), []);
  const ricevute = (r) => [`twine upload -p ${'a\\;'.repeat(r(20_000))}`, `twine upload -p ${'"a\\'.repeat(r(20_000))}`, `twine upload -p @'${'x'.repeat(r(60_000))}`,
    `twine upload -p ${"$'".repeat(r(30_000))}`, `twine upload -p ${'^'.repeat(r(60_000))}`, `docker login -p ${"'\\''".repeat(r(15_000))}`,
    `twine upload -p ${'@"'.repeat(r(30_000))}`, `curl -u ${'`'.repeat(r(60_000))}`, `twine upload ${'-p a\\; '.repeat(r(8_000))}`];
  for (const c of ricevute((n) => n)) assert.ok(c.length <= 64 * 1024, `${c.length}`);
  assert.deepEqual(noLineari(ricevute, oscuraFormeDiSegreto), []);
});
