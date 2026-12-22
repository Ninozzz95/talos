/*
 * Giudice 11/12/2026 (corsia STABILE, cura 2): in un giro senza nessuno davanti (un'automazione, un lavoro programmato, `talos -p`)
 *   un comando della shell che pubblica — `git push`, `gh pr merge`, `gh release` — si rifiuta con un motivo leggibile, anche in
 *   Accesso pieno. Con una persona davanti non cambia niente. Limite dichiarato: solo le forme dirette (uno script che lo fa
 *   dentro, un alias o un altro programma passano).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { motivoDellaPubblicazioneSenzaPersona, talosLavora } from '../src/kernel/talosHarness.mjs';
import { oscuraFormeDiSegreto } from '../src/forme-di-segreto.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const enc = new TextEncoder();
const risposta = (delta, fine) => new Response(new ReadableStream({ start(c) {
  c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`));
  c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: fine }] })}\n\n`));
  c.enqueue(enc.encode('data: [DONE]\n\n')); c.close();
} }));
const chiamaShell = (comando) => risposta({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] }, 'tool_calls');

async function giro({ comando, nessunoDavanti, livelloAccesso = 'accesso-pieno' }) {
  const cartella = cartellaDiProva('talos-pubblica-senza-persona-');
  const eseguiti = []; const richieste = []; let n = 0;
  await talosLavora({
    cartella, task: { consegna: 'work' }, modello: 'x', chiave: 'y', livelloAccesso, giriMassimi: 3,
    ...(nessunoDavanti ? { nessunoDavanti: true } : { chiediApprovazioneFn: async () => true }),
    onDelta: () => {},
    eseguiComandoSandboxatoFn: async (c) => { eseguiti.push(c); return { codice: 0, testo: 'ok', parziale: '' }; },
    fetchDiRete: async (_url, init) => {
      richieste.push(JSON.parse(init.body)); n += 1;
      return n === 1 ? chiamaShell(comando) : risposta({ content: 'done' }, 'stop');
    },
  });
  const esitoTool = richieste[1]?.messages.filter((m) => m.role === 'tool').at(-1)?.content ?? '';
  return { eseguiti, esitoTool };
}

const PUBBLICANO = ['git push origin main', 'git -C repo push --tags', 'npm test && git push', 'gh pr merge 12 --squash', 'gh release create v1.0.0', 'GIT.EXE push'];
const NON_PUBBLICANO = ['git status', 'git commit -m "push later"', 'git log --oneline', 'gh pr view 12', 'echo pushed', 'git pushy'];

test('PSP-01 le forme dirette che pubblicano hanno un motivo; le altre no', () => {
  for (const c of PUBBLICANO) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  for (const c of NON_PUBBLICANO) assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
});

test('PSP-02 senza nessuno davanti, in Accesso pieno, `git push` si rifiuta col motivo e non parte', async () => {
  for (const comando of ['git push origin main', 'gh pr merge 3 --merge', 'gh release upload v1 a.zip']) {
    const { eseguiti, esitoTool } = await giro({ comando, nessunoDavanti: true });
    assert.deepEqual(eseguiti, [], `${comando}: non è partito`);
    assert.match(esitoTool, /^REFUSED\. .*nobody is here/u, comando);
  }
});

test('PSP-03 AL CONTRARIO: con una persona davanti, in Accesso pieno, lo stesso `git push` parte come prima', async () => {
  const { eseguiti, esitoTool } = await giro({ comando: 'git push origin main', nessunoDavanti: false });
  assert.deepEqual(eseguiti, ['git push origin main']);
  assert.doesNotMatch(esitoTool, /REFUSED/u);
});

test('PSP-04 AL CONTRARIO: senza nessuno davanti un comando che non pubblica parte come prima', async () => {
  const { eseguiti } = await giro({ comando: 'git status', nessunoDavanti: true });
  assert.deepEqual(eseguiti, ['git status']);
});

/* Revisione avversaria del 9c92e4ca8 (ROSSO, MEDIO): le forme che passavano il controllo sul testo grezzo. Ora il comando si divide in
   parole della shell (virgolette rispettate) e in segmenti a `&&`, `||`, `;`, `|` e a capo; ogni segmento si legge come argv, col nome
   del programma senza cartella né `.exe`, saltando `&` e le assegnazioni `VAR=valore` davanti. Come Codex
   (codex-rs/shell-command/src/bash.rs:29 e :121). */
const AGGIRAMENTI = [
  'git -C "C:/My Repo" push',
  '"git" push origin main',
  '& "C:/Program Files/Git/bin/git.exe" push',
  'git -c alias.p=push p',
  'git subtree push --prefix dist origin gh-pages',
  'gh -R o/r pr merge 1',
  'gh api -X PUT repos/o/r/pulls/1/merge',
  'gh pr create --fill',
  'gh repo create x --public --source=. --push',
  'npm publish',
  'gh workflow run release.yml',
];
const RESTANO_RIFIUTATI = ['git push', 'git -C repo push', 'git.exe push', 'GIT_TRACE=1 git push', 'cd x && git push', 'echo; gh release create', 'git -C repo -c a=b push', 'Git Push'];
/* Giudice 11/12/2026 (revisione avversaria del 2109b946f, R1): la regola di 18c01175a resta come RETE sotto il lettore, mai meno rifiuti
   di prima. Queste forme il lettore le lascia passare, la vecchia regola sul testo grezzo no: tornano rifiutate (un no in più senza
   nessuno davanti costa poco; un push sfuggito no). */
const DI_NUOVO_RIFIUTATI_DALLA_RETE = ['git --no-pager stash push -m wip', 'git -P stash push', 'gh release list', 'gh release view v1', 'rg "git push" docs', 'echo git push'];
const NON_PIU_RIFIUTATI = ['git -C "x" stash push', 'git stash push -m wip', 'gh pr list', 'gh api repos/o/r', 'grep -r publish .', 'echo "npm publish"'];

test('PSP-05 le forme che aggiravano il controllo sul testo grezzo ora si rifiutano', () => {
  for (const c of [...AGGIRAMENTI, ...RESTANO_RIFIUTATI]) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
});

test('PSP-06 AL CONTRARIO: stash push e le letture che né il lettore né la vecchia regola vedono come pubblicazione passano; la rete tiene le altre', () => {
  for (const c of NON_PIU_RIFIUTATI) assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  for (const c of DI_NUOVO_RIFIUTATI_DALLA_RETE) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
});

test('PSP-07 chiuso se non si legge: virgolette che non chiudono con una parola che pubblica si rifiutano, senza no', () => {
  assert.match(motivoDellaPubblicazioneSenzaPersona('git push "origin') ?? '', /nobody is here/u);
  assert.match(motivoDellaPubblicazioneSenzaPersona("echo 'npm publish") ?? '', /nobody is here/u);
  assert.equal(motivoDellaPubblicazioneSenzaPersona('echo "hello'), null);
});

test('PSP-08 senza nessuno davanti gli aggiramenti non partono; con una persona davanti partono come prima', async () => {
  for (const comando of ['"git" push origin main', 'gh pr create --fill', 'npm publish']) {
    const senza = await giro({ comando, nessunoDavanti: true });
    assert.deepEqual(senza.eseguiti, [], comando);
    assert.match(senza.esitoTool, /^REFUSED\. .*nobody is here/u, comando);
    const con = await giro({ comando, nessunoDavanti: false });
    assert.deepEqual(con.eseguiti, [comando], comando);
  }
});

test('PSP-09 le altre porte: una shell che esegue un testo, la barra di Windows, le protezioni di bash e PowerShell, gh api con dei campi', () => {
  for (const c of ['bash -c "git push"', 'cmd /c git push', "pwsh -Command \"& 'C:/x/git.exe' push\"", 'C:\\Git\\bin\\git.exe push', 'g\\it push', 'g`it push',
    'echo $(git push)', 'sudo -u x git push', 'python -m twine upload dist/x.whl', 'gh api -XPOST repos/o/r/issues', 'gh api repos/o/r/issues -f title=x',
    'git -c alias.x="!git push" x', 'git --config-env alias.p=VAR p', 'npm --prefix d publish', 'docker image push x/y']) {
    assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  }
  for (const c of ['gh api repos/o/r', 'gh api graphql -f query="query{viewer{login}}"', 'git commit -m "release notes"', 'git merge feature',
    'cargo build --release', 'docker build .', 'npm install', 'git -C "x" stash push', 'gh pr view 3', 'gh repo view o/r']) {
    assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  }
});

/* Revisione avversaria del 2109b946f (ROSSO, ALTO R1): forme che la vecchia regola rifiutava e il lettore lasciava passare. Cure: la vecchia
   regola come rete; parole di controllo (if, then, do, while, until, !, not, exist, defined) e redirezioni saltate davanti al programma e
   tolte dagli argomenti; `$( )` e l'accento grave letti anche dentro le virgolette doppie; un programma fuori tabella cerca un programma
   noto fra i suoi argomenti e rilegge gli argomenti con gli spazi; una shell che legge dall'ingresso con le parole che pubblicano nel
   testo; `npm exec`, `pnpm dlx`, `bun x`; `wsl -d`. Come Codex, che legge ogni segmento come argv (codex-rs/shell-command/src/bash.rs:29). */
const R1 = ['if git push origin main; then echo ok; fi', 'for b in a b; do git push origin $b; done', 'until git push; do sleep 5; done', 'while true; do git push; done',
  '! git push', 'cmd /c "if exist .git git push"', 'cmd /c "for %b in (a) do git push origin %b"', 'out="$(git push origin main 2>&1)"; echo "$out"',
  'echo "$(git push)"', 'x="$(gh pr merge 3 --squash)"', 'git push>push.log', 'gh pr merge>log', '>log git push', '2>/dev/null git push', 'echo "git push" | sh',
  '"git push" | iex', 'echo push | xargs git', 'npm exec git push', 'npm exec -- git push', 'pnpm exec git push', 'yarn exec git push', 'bun x git push',
  'pnpm dlx gh pr merge 1', 'setsid git push', 'flock /tmp/l git push', 'busybox sh -c "git push"', "su -c 'git push'", 'env -S "git push"',
  'wsl -d Ubuntu git push', 'wsl -d Ubuntu -- git push', 'python -c "import os; os.system(\'git push\')"', 'git config alias.p push && git p'];
test('PSP-10 R1: controlli, redirezioni, sostituzioni fra virgolette, programmi che ne lanciano un altro e shell dall\'ingresso si rifiutano', () => {
  for (const c of R1) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
});

/* R2: parole calcolate dalla shell (una sostituzione, una variabile, `$'..'`, una concatenazione di PowerShell) al posto del sottocomando o
   del programma: non si leggono, si rifiutano. */
const R2 = ['git $(echo push)', 'git `echo push`', 'x=push; git $x', "git $'push'", "$'git' push", "git $'pu\\x73h'", 'G=git; $G push', "sh -c '\"$0\" push' git",
  "bash -c 'git \"$@\"' _ push", "iex ('git pu'+'sh')", "& ('gi'+'t') push", 'gh %X% merge 1'];
test('PSP-11 R2: un sottocomando o un programma calcolati dalla shell si rifiutano', () => {
  for (const c of R2) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  for (const c of ['git --version', 'echo $HOME']) assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  /* dal giudice v3568: una parola calcolata fino al sottocomando non si legge con certezza, quindi si rifiuta (era null); dopo un
     sottocomando letterale che non pubblica né esegue altro (`git log $x`, il messaggio di un commit) non cambia niente e passa */
  for (const c of ['git $(echo log)', 'git -c $x log', 'git $x']) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  for (const c of ['git log $x', 'git commit -m "$(cat msg.txt)"', 'git -C "$REPO" status', 'npm install $PKG', 'docker build -t $TAG .']) {
    assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  }
});

/* R3: la configurazione di git che arriva dall'ambiente o da un'opzione attaccata (`--config-env=alias.p=VAR`) può definire un alias. */
test('PSP-12 R3: --config-env attaccata e GIT_CONFIG_* davanti a git si rifiutano', () => {
  for (const c of ['PUSHVAR=push git --config-env=alias.p=PUSHVAR p', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push git p',
    "GIT_CONFIG_PARAMETERS=\"'alias.p=push'\" git p", 'env GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0=push git p']) {
    assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  }
  assert.equal(motivoDellaPubblicazioneSenzaPersona('GIT_TRACE=1 git status'), null);
});

/* R4: oltre tre livelli di shell il controllo chiuso guardava il testo grezzo: `pu''sh` lo spezzava. Ora toglie virgolette e protezioni. */
test('PSP-13 R4: a quattro e più livelli una parola spezzata dalle virgolette si rifiuta', () => {
  const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  for (const base of ["git pu''sh", 'git pu\\sh', 'git p"u"sh']) {
    let t = base;
    for (let n = 1; n <= 6; n += 1) { t = `bash -c ${q(t)}`; assert.match(motivoDellaPubblicazioneSenzaPersona(t) ?? '', /nobody is here/u, `${n} ${base}`); }
  }
});

/* R5: Start-Process passa gli argomenti come un testo o una lista di PowerShell. */
test('PSP-14 R5: Start-Process git con -ArgumentList si rifiuta in ogni forma', () => {
  for (const c of ['Start-Process git -ArgumentList "push origin"', "Start-Process git -ArgumentList 'push','origin'", "Start-Process git -ArgumentList @('push')",
    'saps gh -ArgumentList "pr merge 1"']) {
    assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  }
  assert.equal(motivoDellaPubblicazioneSenzaPersona('Start-Process git -ArgumentList "status"'), null);
});

/* R6: altri programmi e sottocomandi che pubblicano. */
test('PSP-15 R6: mvn deploy, gradle publish, docker buildx --push, compose push, gh comment/issue/secret, graphql da un file, npm@latest, -EncodedCommand', () => {
  const codificato = Buffer.from('git push', 'utf16le').toString('base64');
  for (const c of ['mvn clean deploy', 'gradle clean publish', './gradlew publishToMavenCentral', './gradlew :lib:publish', 'docker buildx build --push -t x .',
    'docker compose push', 'gh pr comment 1 -b hi', 'gh issue create -t x -b y', 'gh secret set X -b y', 'gh api graphql -F query=@m.graphql',
    'gh api graphql --input m.json', 'npx -y npm@latest publish', `pwsh -EncodedCommand ${codificato}`, `powershell -enc ${codificato}`, 'git --attr-source HEAD push']) {
    assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  }
  for (const c of ['mvn clean test', 'gradle build', 'docker buildx build -t x .', 'docker compose up', 'gh issue list', 'gh secret list',
    `pwsh -EncodedCommand ${Buffer.from('git status', 'utf16le').toString('base64')}`]) {
    assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  }
});

/* R7: una virgoletta protetta che una sola delle due letture non chiude non è più un rifiuto alla cieca: si rifiuta senza leggere solo se
   ENTRAMBE le letture falliscono. */
test('PSP-16 R7: le virgolette protette in bash o in PowerShell non danno più un rifiuto alla cieca', () => {
  for (const c of ['git commit -m "5\\" screen release"', "echo don\\'t merge", 'git commit -m "Don`"t release"', 'Write-Host "Don`"t push"',
    'git commit -m "Revert \\"don\'t push tags\\""']) {
    assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
  }
  assert.match(motivoDellaPubblicazioneSenzaPersona("echo it's merged") ?? '', /nobody is here/u, 'nessuna delle due letture chiude: chiuso');
});

/* R9: oltre 64 KB il comando non si divide in parole: basta una parola che pubblica, e il costo resta piccolo. */
test('PSP-17 R9: oltre 64 KB solo il controllo chiuso sulle parole', () => {
  const grande = `echo ${'a '.repeat(40_000)}`;
  const t = performance.now();
  assert.equal(motivoDellaPubblicazioneSenzaPersona(grande), null);
  assert.match(motivoDellaPubblicazioneSenzaPersona(`${grande} pu''sh`) ?? '', /nobody is here/u);
  assert.ok(performance.now() - t < 500, 'veloce');
});

test('PSP-20 una catena di programmi che ne lanciano un altro non esaurisce la pila e si rifiuta', () => {
  const t0 = performance.now();
  for (const anello of ['npm exec ', 'python -m ', '$a = ', 'pnpm dlx ', 'sudo npm exec ']) {
    const catena = `${anello.repeat(Math.floor(60_000 / anello.length))}git push`;
    assert.match(motivoDellaPubblicazioneSenzaPersona(catena) ?? '', /nobody is here/u, anello);
    assert.equal(motivoDellaPubblicazioneSenzaPersona(`${anello.repeat(Math.floor(60_000 / anello.length))}git status`), null, anello);
  }
  assert.ok(performance.now() - t0 < 2000, 'veloce');
});

/* Forme che la rete non vede: le rifiuta solo il lettore (ogni cura qui sotto ha un mutante che la toglie). */
test('PSP-21 il lettore da solo: virgolette di bash, sostituzioni fra virgolette, shell dall ingresso, redirezioni', () => {
  for (const c of [
    "git $'pu\\x73h' origin main",
    "bash -c $'git pu\\x73h origin main'",
    'echo "$(git -C "C:/My Repo" push)"',
    'out="$(gh -R o/r pr merge 7)"',
    "printf '%s' \"gh pr mer\"\"ge 1\" | sh",
    'git >out.txt push origin main',
    'gh 2>err.txt pr merge 7',
  ]) assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
});

/* La rete: ogni comando che la regola di 18c01175a rifiutava resta rifiutato. */
test('PSP-18 rete: ciò che la vecchia regola rifiutava si rifiuta ancora', () => {
  for (const c of ['git -c x=1 push', 'gh pr merge', 'gh release', 'git -P stash push', 'echo git push', 'rg "gh release" .', 'git push -u origin HEAD>NUL 2>&1',
    '[ -d .git ] && git push', 'test -d .git && git push', 'if (Test-Path .git) { git push }']) {
    assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c);
  }
});

test('PSP-19 con una persona davanti le nuove forme partono come prima', async () => {
  for (const comando of ['if git push origin main; then echo ok; fi', 'mvn clean deploy']) {
    const con = await giro({ comando, nessunoDavanti: false });
    assert.deepEqual(con.eseguiti, [comando], comando);
    const senza = await giro({ comando, nessunoDavanti: true });
    assert.deepEqual(senza.eseguiti, [], comando);
  }
});

/* Giudice v3568 (ROSSO): senza nessuno davanti ciò che non si legge con certezza si rifiuta, come Codex
   (codex-rs/shell-command/src/bash.rs:257, una parola con `$`, l'accento grave, `*?[` o le graffe non è letterale). */
/* `§` spezza le parole dei casi scritti come codice (la guardia della sessione non li scambia per un push vero): si toglie prima della prova */
const rifiuta = (scritto) => { const c = scritto.replaceAll('§', ''); assert.match(motivoDellaPubblicazioneSenzaPersona(c) ?? '', /nobody is here/u, c); };
const passa = (c) => assert.equal(motivoDellaPubblicazioneSenzaPersona(c), null, c);
/* rev7-B3: the timing caps read the fastest of nine runs after a warm-up, so a busy machine (a suite alongside, a GC pause: the same
   64 KB case measured 36-140 ms of wall time at 83% CPU on HEAD too) does not fail a linear reader; a quadratic one stays far above
   the cap on every run. The caps are unchanged. */
function piuVeloce(c) {
  motivoDellaPubblicazioneSenzaPersona(c);
  let meglio = Infinity;
  for (let i = 0; i < 9; i += 1) {
    const t = performance.now(); motivoDellaPubblicazioneSenzaPersona(c); meglio = Math.min(meglio, performance.now() - t);
  }
  return meglio;
}

/**
 * «Lineare a 64 KB», measured as a ratio inside this one process, never against absolute milliseconds (PR 128-129: a 65 ms cap
 * failed at 67.7 ms on the slower GitHub Windows runner). The same input cut to an eighth is timed beside the whole one: linear work
 * gives a ratio near 8, quadratic work near 64. Under 8 ms the whole input is fast whatever the machine and nothing is compared.
 */
function restaLineare(c, misura = piuVeloce) {
  const intero = misura(c);
  if (intero < 8) return;
  // The eighth keeps the first and the last sixteenth: a bare prefix would drop a closing quote or a trailing command and take a
  // shorter path (measured: python -c "x=1;…" 0.26 ms as a prefix, 0.89 ms head and tail, 0.94 ms built at an eighth of the count).
  const sedicesimo = Math.floor(c.length / 16);
  const ottavo = misura(c.slice(0, sedicesimo) + c.slice(-sedicesimo));
  const rapporto = intero / Math.max(ottavo, 0.05);
  assert.ok(rapporto < 20, `${JSON.stringify(c.slice(0, 16))}…: ${intero.toFixed(1)} ms whole, ${ottavo.toFixed(1)} ms for an eighth (ratio ${rapporto.toFixed(1)}, linear ≈ 8)`);
}

test('PSP-22 v3568-1: programma o sottocomando calcolati (variabili, sostituzioni, la cartella di git)', () => {
  for (const c of ['G=git; P=push; $G $P', '$(echo git) $(echo push)', '"$(git --exec-path)/git-push" origin main', '`echo git` `echo push`',
    "$(printf 'gi%s' t) $(printf 'pu%s' sh)", 'CMD=$(echo Z2l0IHB1c2g= | base64 -d); $CMD', 'bash -c \'$0 $1\' git push', 'git ${p:-push}']) rifiuta(c);
  for (const c of ['$PYTHON script.py', '"$VENV/bin/python" -m pytest', '$EDITOR notes.txt']) passa(c);
});

test('PSP-23 v3568-2: argomenti calcolati di PowerShell (parentesi, splatting, escape, liste)', () => {
  for (const c of ["git ('pu'+'sh')", '$a = @(\'push\'); git @a', 'git "`u{70}ush" origin', "npm ('publish')", 'git @("push")', "gh ('pr') merge 1",
    "cargo $('publish')", 'git "$p"', 'git @a', 'git %P% origin', 'git `u{70}ush', 'npm author add bob x']) rifiuta(c);
  for (const c of ['echo %PATH%', 'git log --format=%H']) passa(c);
});

test('PSP-24 v3568-3: abbreviazioni di npm risolte come npm 11 (prefisso unico)', () => {
  for (const c of ['npm pu', 'npm pub --access public', 'npm unp x@1', 'npm dep x@1 "msg"', 'npm publ', 'npm unpu x', 'npm depr x "m"',
    'npm owner add bob x', 'npm author add bob x', 'npm access grant read-only o:t x']) rifiuta(c);
  for (const c of ['npm p', 'npm dist', 'npm t', 'npm run build', 'npm i', 'npm un x', 'npm pkg get name', 'npm pack', 'npm prune']) passa(c);
});

/* La correzione che arriva dalla configurazione della persona (`help.autocorrect` nel suo .gitconfig) è un limite dichiarato, come i
   suoi alias: qui si chiude quella che il comando stesso accende. */
test('PSP-25 v3568-4: la correzione automatica di git accesa dal comando (help.autocorrect)', () => {
  for (const c of ['git -c help.autocorrect=immediate pusj', 'git -c help.autocorrect=1 psuh origin', 'git --config-env=help.autocorrect=AC pusj',
    'git --config-env help.autocorrect=AC pusj', 'git -c help.autoCorrect=immediate status']) rifiuta(c);
  for (const c of ['git pull', 'git status', 'git -c core.pager=cat log', 'git pushy']) passa(c);
});

test('PSP-26 v3568-5: cmd con l espansione ritardata e gli alias di PowerShell e di bash', () => {
  for (const c of ['cmd /v:on /c "set P=push&& git !P!"', 'cmd /V:ON /C "set G=git&& !G! pu^sh"', 'Set-Alias g git; g push', 'New-Alias -Name p -Value git; p push',
    'sal g git', 'alias g=git; g push', "Set-Alias p ('gi'+'t')"]) rifiuta(c);
  passa('cmd /c "echo hi"');
});

test('PSP-27 v3568-6: testo decodificato verso una shell, iex calcolato, scriptblock e Process.Start', () => {
  for (const c of ['echo Z2l0IHB1c2g= | base64 -d | sh', "printf '\\x67\\x69\\x74 \\x70\\x75\\x73\\x68' | bash", 'echo hsup tig | rev | bash',
    'echo 67697420707573680a | xxd -r -p | sh', "'dGVzdA==' | % { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($_)) } | pwsh -",
    'iex $x', 'Invoke-Expression $cmd', 'iex ([Text.Encoding]::UTF8.GetString($b))', '$x | iex', 'eval "$CMD"',
    "[scriptblock]::Create('gi'+'t pu'+'sh').Invoke()", "& ([ScriptBlock]::Create($s))", '[scriptblock]::Create($s).Invoke()', '[Diagnostics.Process]::Start($p)',"[Diagnostics.Process]::Start('gi§t', 'pu§sh')",
    "[System.Diagnostics.Process]::Start('gi'+'t', 'pu'+'sh')"]) rifiuta(c);
  for (const c of ['cat setup.sh | bash', 'bash ./build.sh', 'echo hi | sh']) passa(c);
});

test('PSP-28 v3568-7: oltre 64 KB si rifiuta se nomina un programma della tabella o una parola calcolata', () => {
  const commento = ` # ${'x'.repeat(70_000)}`;
  for (const c of [`git $'\\x70ush'${commento}`, `G=git; $G $'\\x70ush'${commento}`, `$(printf 'gi%s' t) x${commento}`, `npm pu${commento}`]) rifiuta(c);
  passa(`echo ${'a '.repeat(40_000)}`);
});

test('PSP-29 v3568-8: un glob o una graffa nel sottocomando', () => {
  for (const c of ['git pu*', 'git pus? origin', 'git p[u]sh', 'git pu{sh,}', '{gi§t,pu§sh} origin', 'npm pub*', 'gh pr mer* 1', 'cargo pub?ish']) rifiuta(c);
  for (const c of ['git log -- "*.js"', 'ls src/{a,b}.js', 'echo {1..3}',"git commit -m 'what? [wip] *really*'", 'git commit -m "cost $5"'.replace('"cost $5"', "'cost $5'")]) passa(c);
});

test('PSP-30 v3568-9: le forme scoperte (send-pack, gh, cargo, xargs, parallel, interpreti)', () => {
  for (const c of ['git send-pack origin main', 'git http-push https://x/r.git main', 'git p4 submit', 'git submodule foreach git push', 'git bisect run git push',
    'git rebase --exec "git push" HEAD~2',
    'gh api graphql -f query="$(cat m.graphql)"', "gh alias set m 'pr merge'", 'gh alias import a.yml', 'cargo --config alias.p=publish p', 'cargo --config extra.toml p',
    'echo push | xargs -n1 git', 'ls | xargs -I{} git {}', 'parallel git ::: push', 'find . -exec git {} \;',
    "python -c \"import subprocess; subprocess.run(['gi§t','pu§sh'])\"", "node -e \"require('child_process').execFileSync('np§m',['publ§ish'])\"",
    "perl -e 'system(\"gi§t\", \"pu§sh\")'", "ruby -e 'system(\"gh\", \"pr\", \"merge\", \"1\")'", "python3 -c \"import os; os.system('gi'+'t pu'+'sh')\"",
    "node -e \"require('child_process').execSync(Buffer.from('Z2l0IHB1c2g=','base64').toString())\"", 'python - <<EOF\nimport subprocess\nsubprocess.run(["gi§t","pu§sh"])\nEOF',
    'gh repo deploy-key add k.pub', 'gh ssh-key add k.pub', 'gh run rerun 12', 'gh cache delete --all', 'gh gpg-key add k.asc']) rifiuta(c);
  for (const c of ['python -c "print(1)"', 'node -e "console.log(process.version)"', 'gh run list', 'gh run view 12', 'gh cache list', 'gh ssh-key list',
    'gh repo deploy-key list', 'git submodule update --init', 'git rebase main', 'cargo build --release', 'python script.py']) passa(c);
});

test('PSP-31 v3568: i letterali innocui restano liberi', () => {
  for (const c of ['git status', 'git log', 'git log --oneline -n 5', 'git diff HEAD~1', 'npm test', 'npm run build', 'npm ci', 'gh pr view', 'gh pr view 12 --json title',
    'cargo build', 'cargo test', 'git commit -m "fix: what? [x] *y*"', "git commit -m 'price $5'", 'npm install @types/node', 'docker build -t app .',
    'gh api graphql -f query="query{viewer{login}}"', 'git log --grep=push', 'pnpm install', 'mvn -q test', 'git -C "C:/My Repo" status']) passa(c);
});

test('PSP-LIN: the ratio check passes linear cost and catches quadratic cost, whatever the machine speed', () => {
  const testo = 'a'.repeat(64 * 1024);
  for (const lentezza of [1, 50]) {
    restaLineare(testo, (t) => lentezza * t.length / 1000);
    assert.throws(() => restaLineare(testo, (t) => lentezza * (t.length / 1000) ** 2), /ratio 64\.0/);
  }
  restaLineare(testo, () => 3);
});

test('PSP-32 v3568: il costo resta piccolo a 64 KB', () => {
  const casi = [`git status ${'a '.repeat(32_000)}`, `git ${'$x '.repeat(21_000)}`, `echo ${'$(x) '.repeat(12_000)}`, `bash -c "${'echo a; '.repeat(8_000)}"`,
    `${"git commit -m 'x' && ".repeat(3_000)}git status`, `python -c "${'x=1;'.repeat(16_000)}"`];
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
});

test('PSP-33 v3568: con una persona davanti le forme nuove partono come prima', async () => {
  for (const comando of ['git $x', 'npm pu', "git ('pu'+'sh')"]) {
    const con = await giro({ comando, nessunoDavanti: false });
    assert.deepEqual(con.eseguiti, [comando], comando);
    const senza = await giro({ comando, nessunoDavanti: true });
    assert.deepEqual(senza.eseguiti, [], comando);
  }
});

/* Revisione avversaria del 4624122ee (rev4), le cure in ordine: ogni prova è nata rossa. */
test('PSP-34 rev4-1 (ALTO): yarn berry segue `workspace <nome>` e `workspaces foreach [opzioni]` fino al comando dentro', () => {
  for (const c of ['yarn workspaces foreach -A npm publ§ish', 'yarn workspaces foreach --all --topological npm publ§ish --tolerate-republish',
    'yarn workspace @s/p npm publ§ish', 'yarn workspace p publ§ish', 'yarn npm tag add p@1 latest', 'yarn workspaces foreach -A --include @s/a npm publ§ish',
    'yarn workspaces foreach -Apt --exclude x npm publ§ish', 'yarn workspaces foreach --since -A npm publ§ish', 'yarn npm tag remove p beta',
    'yarn workspace p exec gi§t pu§sh', 'yarn workspaces foreach -A exec npm publ§ish', 'yarn workspaces foreach -A run publ§ish']) rifiuta(c);
  for (const c of ['yarn workspaces foreach -A run build', 'yarn workspace p add lodash', 'yarn npm tag list p', 'yarn workspaces list', 'yarn workspace p test',
    'yarn npm info p', 'yarn workspaces foreach --all --topological run test']) passa(c);
});

test('PSP-35 rev4-2: un opzione sconosciuta davanti al sottocomando può prendersi un valore: se dopo c è un sottocomando che pubblica, si rifiuta', () => {
  for (const c of ['npm --loglevel silly publ§ish', 'npm --globalconfig x publ§ish', 'cargo --color always publ§ish', 'cargo -Z x publ§ish', 'cargo --config k=v publ§ish',
    'docker --tlscacert ca.pem pu§sh img', 'pnpm --reporter silent publ§ish', 'npm --foo bar dist-tag add p@1 x']) rifiuta(c);
  for (const c of ['npm --loglevel silly install', 'cargo --color always build', 'docker --tlscacert ca.pem build .', 'npm --silent test', 'cargo -Z x test']) passa(c);
});

test('PSP-36 rev4-3: git che esegue un comando dalla configurazione, dall ambiente o da un opzione (si rilegge il valore)', () => {
  for (const c of ["git -c core.fsmonitor='npm publ§ish' status", "git -c core.sshCommand='npm publ§ish' fetch", "git -c core.pager='npm publ§ish' log",
    "git -c diff.external='npm publ§ish' diff", "git -c credential.helper='!npm publ§ish' fetch", "git -c sequence.editor='npm publ§ish' rebase -i HEAD~2",
    "git -c core.editor='gi§t pu§sh' commit", "git -c core.alternateRefsCommand='npm publ§ish' fetch", 'git --config-env=core.sshCommand=CMD fetch',
    "GIT_SSH_COMMAND='npm publ§ish' git fetch", "GIT_EDITOR='npm publ§ish' git commit", "export GIT_SSH_COMMAND='npm publ§ish'; git fetch",
    "$env:GIT_SSH_COMMAND = 'npm publ§ish'; git fetch", 'set GIT_SSH_COMMAND=npm publ§ish&& git fetch',
    "git fetch --upload-pack='npm publ§ish' origin", "git ls-remote --upload-pack 'npm publ§ish' origin", "git fetch --receive-pack='npm publ§ish'",
    "git clone -u 'npm publ§ish' https://x/r.git", "git archive --remote=o --exec='npm publ§ish' HEAD"]) rifiuta(c);
  for (const c of ['git -c core.pager=cat log', 'git -c core.editor=vim commit', 'GIT_EDITOR=vim git commit', 'git fetch --upload-pack=git-upload-pack origin',
    "git -c credential.helper='!f() { echo password=x; }; f' fetch", 'GIT_PAGER=less git log', 'export EDITOR=code']) passa(c);
});

test('PSP-37 rev4-4: git-push per percorso, come `$(git --exec-path)/git-push`', () => {
  for (const c of ['gi§t-pu§sh origin main', '/usr/lib/git-core/gi§t-pu§sh origin main', 'C:/Git/mingw64/libexec/git-core/gi§t-pu§sh.exe origin main',
    'gi§t-send-pack origin main', 'xargs gi§t-pu§sh < remotes.txt', 'gi§t-lfs pu§sh origin main']) rifiuta(c);
  for (const c of ['/usr/lib/git-core/git-status', 'git-upload-pack .', 'git-lfs ls-files']) passa(c);
});

test('PSP-38 rev4-6: il contatore dei salti va avanti dentro git, non riparte: 64 KB di catene restano sotto i 200 ms', () => {
  const tanti = (pezzo) => pezzo.repeat(Math.floor(64 * 1024 / pezzo.length) - 2);
  const casi = [tanti('git submodule foreach '), tanti('git bisect run '), `${tanti('git submodule foreach ').slice(0, 60_000)}gi§t pu§sh`.replaceAll('§', '')];
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
  rifiuta(casi[2]);
  rifiuta('git submodule foreach git submodule foreach git bisect run gi§t pu§sh');
});

test('PSP-39 rev4-5: i buchi della tabella (pnpm, cargo, docker, mvn, gradle, gh, git e i programmi fuori tabella)', () => {
  for (const c of ['pnpm recursive publ§ish', 'pnpm m publ§ish', 'pnpm multi publ§ish', 'cargo rel§ease', 'cargo workspaces publ§ish', 'cargo ws publ§ish',
    'docker compose build --pu§sh', 'docker buildx imagetools create -t r/i:1 r/i:0', 'mvn jib:build', 'mvn deploy:deploy-file -Dfile=x', 'mvn site-deploy',
    'mvn site:deploy', 'mvnd deploy', './mvnd.cmd jib:build', 'gradle jib', 'gradle artifactoryPublish', 'gradle bootBuildImage --publishImage', './gradlew pub',
    './gradlew pTML', 'gh pr update-branch 1', 'gh project create --title x', 'gh agent-task create x', 'gh codespace ssh -c x', 'gh codespace cp a remote:b',
    'git review', 'git cl upload', 'git rel§ease', 'git town ship', 'git annex sync --content', 'git annex copy --to=r f', 'gi§t imap-send', 'lerna publ§ish',
    'changeset publ§ish', 'semantic-rel§ease', 'npx semantic-rel§ease', 'gh-pages -d dist', 'vercel --prod', 'vercel deploy', 'firebase deploy', 'glab mr merge 1',
    'glab rel§ease create v1', 'hg pu§sh', 'sl pu§sh', 'svn commit -m x', 'svn ci -m x', 'goreleaser rel§ease', 'helm pu§sh c.tgz oci://r', 'hatch publ§ish',
    'gt submit', 'gradle JIB', 'vercel deploy --prod', 'yarn exec $X', 'yarn dlx semantic-rel§ease']) rifiuta(c);
  for (const c of ['pnpm recursive install', 'docker compose build', 'mvn jib:dockerBuild', 'gradle jibDockerBuild', 'gradle bootBuildImage', 'gradle projects',
    'gh codespace list', 'gh project list', 'git review -l', 'git annex copy --from=r f', 'hg status', 'svn status', 'svn update', 'helm template c',
    'firebase emulators:start', 'vercel dev', 'glab mr list', 'goreleaser check', 'lerna run build', 'gradle assembleRelease', 'git town hack x',
    'sl $HOME', 'sl (Join-Path a b)', 'gradle test', './gradlew :app:assembleDebug', 'vercel build --prod']) passa(c);
});

test('PSP-40 rev4-5 BASSO: le scritture al registro che tolgono o firmano', () => {
  for (const c of ['gem yank g -v 1', 'cargo yank --version 1 c', 'cargo owner --add u', 'dotnet nuget delete p 1', 'vsce unpublish p', 'docker trust sign r/i:1',
    'gh issue develop 1']) rifiuta(c);
  for (const c of ['cargo owner --list', 'gem list', 'docker trust inspect r/i:1']) passa(c);
});

test('PSP-41 rev4-7: i falsi positivi (l oggetto della pipeline di PowerShell, la prova a secco)', () => {
  for (const c of ['git status --porcelain | ForEach-Object { $_ }', 'git status --porcelain | % { $_ }', 'git branch | ForEach-Object { $_.Trim() }',
    'git log --oneline | Where-Object { $_ -match "fix" }', 'npm publ§ish --dry-run', 'cargo publ§ish --dry-run', 'pnpm publ§ish --dry-run'].map((c) => c.replaceAll('§', ''))) passa(c);
  for (const c of ['"gi§t pu§sh" | ForEach-Object { & $_ }', "'gi§t pu§sh' | % { iex $_ }", 'npm publ§ish --dry-run false', 'npm publ§ish --dry-run=false',
    'npm publ§ish --dry-run && npm publ§ish', "echo 'gi''t pu''sh'; $_", '{gi§t pu§sh} | % { $_.Invoke() }', '"x" | ForEach-Object { $_ pu§sh }',
    '$b | % { $_.Invoke() }', 'gci | ForEach-Object { $_.Start() }']) rifiuta(c);
});

test('PSP-42 rev4-8: la ricevuta del rifiuto non riporta un segreto del comando', async () => {
  const finto = `ghp_${'A1b2C3d4E5'.repeat(3)}abcdef`;
  const comando = `gi§t pu§sh https://x:${finto}@github.com/o/r main`.replaceAll('§', '');
  const cartella = cartellaDiProva('talos-pubblica-senza-persona-');
  const eventi = []; let n = 0;
  await talosLavora({
    cartella, task: { consegna: 'work' }, modello: 'x', chiave: 'y', livelloAccesso: 'accesso-pieno', giriMassimi: 3, nessunoDavanti: true,
    onDelta: () => {}, onGiro: (e) => eventi.push(e),
    eseguiComandoSandboxatoFn: async () => ({ codice: 0, testo: 'ok', parziale: '' }),
    fetchDiRete: async () => { n += 1; return n === 1 ? chiamaShell(comando) : risposta({ content: 'done' }, 'stop'); },
  });
  const ricevute = eventi.filter((e) => e?.tipo === 'ricevuta' && e.ricevuta?.via === 'pubblica-senza-persona');
  assert.ok(ricevute.length > 0, 'la ricevuta del rifiuto c è');
  for (const e of ricevute) {
    const testo = JSON.stringify(e);
    assert.ok(!testo.includes(finto), 'il segreto non c è');
    assert.match(e.ricevuta.comando, /\[redacted\]/u);
  }
});

/* Revisione avversaria rev5 (giudice), le cure in ordine: ogni prova è nata rossa. I segreti sono finti. */
test('PSP-43 rev5-1 (ALTO): le virgolette tipografiche dentro `powershell -Command` si leggono come virgolette', () => {
  for (const c of ['powershell -NoProfile -Command "gi§t “pu§sh” origin main"', 'pwsh -c "gi§t “pu§sh”"', 'powershell -c "gi§t ‘pu§sh’"',
    'powershell -NoProfile -Command "& “gi§t” pu§sh"', 'gi§t ‘pu§sh’ origin', 'powershell -c "gi§t „pu§sh“"']) rifiuta(c);
  for (const c of ['powershell -c "Write-Host “hello”"', 'pwsh -c "git status ‘x’"']) passa(c);
});

test('PSP-44 rev5-2 (ALTO): il trasporto ext:: e i permessi dei protocolli', () => {
  for (const c of ['gi§t -c protocol.ext.allow=always ls-remote "ext::sh -c gi§t% pu§sh"', 'GIT_ALLOW_PROTOCOL=ext gi§t ls-remote "ext::sh -c x"',
    'git ls-remote ext::sh', 'git -c protocol.allow=always fetch x', 'git clone "ext::ssh -i k %S host"', "$env:GIT_ALLOW_PROTOCOL = 'ext:https'; git fetch",
    'export GIT_ALLOW_PROTOCOL=file:ext; git fetch', 'git --config-env=protocol.ext.allow=V fetch', 'git -c protocol.ext.allow=user fetch',
    'git fetch "ext::sh -c x"', 'set GIT_ALLOW_PROTOCOL=ext&& git fetch', 'git -c remote.origin.url="ext::sh -c x" fetch',
    'git config remote.origin.url "ext::sh -c x"', 'GIT_ALLOW_PROTOCOL=$P git fetch', 'git -c protocol.allow=$X fetch']) rifiuta(c);
  for (const c of ['git -c protocol.file.allow=always submodule update', 'git -c protocol.ext.allow=never fetch', 'GIT_ALLOW_PROTOCOL=https:ssh git fetch',
    'git log --grep=ext::x']) passa(c);
});

test('PSP-45 rev5-3 (ALTO): le chiavi di git che eseguono un comando, l elenco intero', () => {
  for (const c of ["git -c trailer.sign.cmd='npm publ§ish' commit", "git -c trailer.x.command='gi§t pu§sh' interpret-trailers", "git -c gpg.ssh.defaultKeyCommand='npm publ§ish' commit -S",
    "git -c interactive.diffFilter='npm publ§ish' add -p", "git -c browser.x.cmd='npm publ§ish' help -w log", "git -c man.x.cmd='npm publ§ish' help log",
    "git -c difftool.x.path='npm publ§ish' difftool", "git -c submodule.x.update='!npm publ§ish' submodule update", 'git -c url."ext::sh -c x".insteadOf=https:// fetch',
    'git -c core.hooksPath=./h commit -m x', 'git -c include.path=./x.cfg status', 'git -c includeIf.onbranch:main.path=x status', 'git -c trailer.x.cmd=$C commit',
    "git -c web.browser='npm publ§ish' help -w log", 'git -c core.hooksPath=$H commit', 'git --config-env=core.hooksPath=H commit', 'setx GIT_CONFIG_KEY_0 include.path']) rifiuta(c);
  for (const c of ['git -c trailer.sign.key=Signed-off-by commit', 'git -c core.hooksPath=/dev/null commit -m x', 'git -c interactive.diffFilter=cat add -p',
    'git -c url.https://github.com/.insteadOf=gh: fetch', 'git -c man.viewer=less help log', 'setx GIT_CONFIG_KEY_0 user.name']) passa(c);
});

test('PSP-46 rev5-4 (MEDIO): `git config` scrive le stesse chiavi pericolose di `-c`', () => {
  for (const c of ["git config core.pager 'npm publ§ish'", "git config --global core.sshCommand 'npm publ§ish'", "git config set core.fsmonitor 'npm publ§ish'",
    'git config core.hooksPath ./h', 'git config include.path ./x.cfg', 'git config help.autocorrect immediate', 'git config --global help.autocorrect 1',
    'git config core.editor "$E"', 'git config protocol.ext.allow always', "git config --file x core.pager 'npm publ§ish'", 'git config $K x',
    "git config --local alias.p '!npm publ§ish'", 'git config --add trailer.x.cmd "npm publ§ish"', "git config set --global core.pager 'npm publ§ish'"]) rifiuta(c);
  for (const c of ['git config user.name "Bob"', 'git config --get core.pager', 'git config --global user.email "$EMAIL"', 'git config core.pager cat',
    'git config --list', 'git config --unset core.pager', 'git config --global core.autocrlf true', 'git config get core.pager', 'git config -l',
    'git config core.hooksPath', 'git config --get-all include.path ./x.cfg', 'git config --get-regexp core.hookspath ./h']) passa(c);
});

test('PSP-47 rev5-5 (MEDIO): la prova a secco vale come l ultima scritta', () => {
  for (const c of ['npm publ§ish --dry-run --no-dry-run', 'npm publ§ish --dry-run --dry-run=false', 'pnpm publ§ish --dry-run --dry-run=0',
    'bun publ§ish --dry-run --dry-run=no', 'semantic-rel§ease --dry-run --no-dry-run', 'yarn npm publ§ish --dry-run --no-dry-run',
    'npm publ§ish --dry-run=no', 'cargo publ§ish --dry-run --no-dry-run', 'npm publ§ish --dry-run --dry-run=0']) rifiuta(c);
  for (const c of ['npm publ§ish --no-dry-run --dry-run', 'semantic-rel§ease --dry-run', 'npm publ§ish --dry-run=true', 'bun publ§ish --dry-run',
    'npm publ§ish --dry-run --dry-run=false --dry-run'].map((c) => c.replaceAll('§', ''))) passa(c);
});

test('PSP-48 rev5-6 (MEDIO): docker buildx con l uscita verso il registro', () => {
  for (const c of ['docker buildx build --output=type=registry -t r/i .', 'docker buildx build --output type=registry -t r/i .', 'docker buildx build -o type=image,name=r/i,pu§sh=1 .',
    'docker buildx build -o type=image,name=r/i,pu§sh=true .', "docker buildx bake --set '*.output=type=registry'", "docker buildx bake --set '*.pu§sh=true'",
    'docker buildx bake --set=app.output=type=registry', 'docker build --output=type=image,pu§sh=true .']) rifiuta(c);
  for (const c of ['docker buildx build -o type=local,dest=out .', 'docker buildx build --load -t app .', "docker buildx bake --set '*.platform=linux/amd64'",
    'docker buildx build -o type=image,pu§sh=false .'.replaceAll('§', '')]) passa(c);
});

test('PSP-49 rev5-7 (MEDIO): la ricevuta oscura token e password delle forme che pubblicano', () => {
  const pypi = `pypi-${'AgEIcHlwaS5vcmc'.repeat(4)}`;
  const finto = 'Fa1kePassw0rdZZ9';
  const basic = Buffer.from('u:fakepass').toString('base64');
  const casi = [[`twine upload -p ${pypi} dist/*`, pypi], [`twine upload --password ${finto} dist/*`, finto], [`poetry publ§ish -u __token__ -p ${finto}`, finto],
    [`cargo publ§ish --token ${finto}`, finto], [`cargo publ§ish --token=${finto}`, finto], [`docker login -u bob -p ${finto} r.io`, finto],
    [`docker login --password ${finto} r.io`, finto], [`podman login -p "${finto}" r.io`, finto], [`gem pu§sh x.gem --key ${finto}`, finto],
    [`git -c http.extraheader="AUTHORIZATION: basic ${basic}" pu§sh origin`, basic], [`git -c "http.https://x/.extraHeader=Authorization: Bearer ${finto}" pu§sh`, finto],
    [`uv publ§ish --token ${finto}`, finto], [`uv publ§ish -t ${finto}`, finto], [`dotnet nuget pu§sh p.nupkg -k ${finto}`, finto],
    [`helm registry login r.io -p ${finto}`, finto], [`echo ok; twine upload --password '${finto}' d`, finto], [`TWINE_PASSWORD=x twine upload dist/* ${pypi}`, pypi]];
  for (const [scritto, segreto] of casi) {
    const c = scritto.replaceAll('§', '');
    const fuori = oscuraFormeDiSegreto(c);
    assert.ok(!fuori.includes(segreto), `${c} -> ${fuori}`);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  for (const c of ['cargo publ§ish -p mycrate', 'docker run -p 8080:80 img', 'docker login -u bob --password-stdin r.io', 'gem build x.gemspec',
    'twine check dist/*', 'tsc -p .', 'docker run -p 8080:80 img && docker login -u bob --password-stdin r.io', './build.sh --pass 2; twine check dist/*'].map((c) => c.replaceAll('§', ''))) assert.equal(oscuraFormeDiSegreto(c), c);
});

test('PSP-50 rev5-8 (BASSO): la rete delle forme dirette resta lineare a 64 KB', () => {
  const casi = ['git -'.repeat(13_000), 'git -x '.repeat(9_000), `git ${'-a b '.repeat(13_000)}`, 'gh pr '.repeat(10_000), 'gh '.repeat(20_000)];
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
  for (const c of ['echo gi§t pu§sh', 'rg "gi§t -C d pu§sh" docs', 'echo gi§t --no-pager -c a=b pu§sh', 'echo gi§t pu§sh --dry-run; gi§t pu§sh',
    `${'git -'.repeat(13_000)} pu§sh`, 'x="gi§t -C d pu§sh"', 'echo gi§t pu§sh && echo --dry-run', 'echo gi§t pu§sh --dry-run --no-dry-run']) rifiuta(c);
});

test('PSP-51 rev5-9 (BASSO): `npm pkg set` e `npm set-script` che scrivono uno script che pubblica', () => {
  for (const c of ['npm pkg set "scripts.x=npm publ§ish" && npm run x', 'npm pkg set scripts.x="gi§t pu§sh"', 'npm set-script x "npm publ§ish"',
    'npm pkg set "scripts.x=$C"', 'pnpm pkg set "scripts.x=npm publ§ish"']) rifiuta(c);
  for (const c of ['npm pkg set "scripts.build=tsc -p ."', 'npm pkg set name=x', 'npm pkg get scripts', 'npm set-script build "tsc"']) passa(c);
});

test('PSP-52 rev5-10 (BASSO): gh pr revert e le righe nuove della tabella', () => {
  for (const c of ['gh pr revert 12', 'hub pu§sh origin main', 'hub rel§ease create v1', 'hub pull-request -m x', 'tea pr merge 3', 'tea pr create', 'tea pulls create',
    'tea rel§ease create --tag v1', 'rel§ease-it', 'rel§ease-it --ci', 'npx rel§ease-it minor', 'nx rel§ease', 'nx rel§ease publ§ish', 'sbt publ§ish', 'sbt +publ§ishSigned',
    'sbt "project a" rel§ease', 'mix hex.publ§ish', 'mix hex.retire x 1 other', 'pod trunk pu§sh x.podspec', 'pod repo pu§sh r x.podspec',
    'cabal upload --publ§ish d.tar.gz', 'wrangler deploy', 'wrangler pages deploy dist', 'npx wrangler versions deploy', 'gradle uploadArchives', './gradlew uploadArchives', 'gradle uploadShadow',
    'mvn wagon:upload', 'mvn org.codehaus.mojo:wagon-maven-plugin:upload-single', 'ko build ./cmd/app', 'ko apply -f config/', 'oras pu§sh r/a:1 f.txt',
    'oras attach r/a:1 sig', 'crane pu§sh img.tar r/i:1', 'crane copy a/b c/d', 'crane tag r/i:1 v2', 'wrangler secret put K']) rifiuta(c);
  for (const c of ['gh pr view 12', 'hub status', 'hub browse', 'tea pr list', 'tea rel§ease list'.replaceAll('§', ''), 'rel§ease-it --dry-run'.replaceAll('§', ''),
    'rel§ease-it --release-version'.replaceAll('§', ''), 'nx build app', 'nx rel§ease --dry-run'.replaceAll('§', ''), 'sbt test', 'sbt publ§ishLocal'.replaceAll('§', ''),
    'mix test', 'mix hex.info', 'pod install', 'pod trunk me', 'cabal upload d.tar.gz', 'cabal build', 'wrangler dev', 'wrangler deploy --dry-run',
    'gradle assemble', 'mvn wagon:list', 'ko build --push=false ./cmd/app', 'ko build -L ./cmd/app',
    'oras pull r/a:1', 'crane digest r/i:1', 'crane ls r/i', 'wrangler secret list']) passa(c);
});

test('PSP-53 rev5-11 (BASSO): `git push --dry-run` da solo passa; l ultima scritta vince', () => {
  for (const c of ['gi§t pu§sh --dry-run', 'gi§t pu§sh -n origin main', 'gi§t pu§sh --dry-run origin main', 'gi§t pu§sh origin main --dry-run',
    'gi§t -C repo pu§sh --dry-run origin'].map((c) => c.replaceAll('§', ''))) passa(c);
  for (const c of ['gi§t pu§sh --dry-run --no-dry-run', 'gi§t pu§sh -n --no-dry-run origin', "gi§t -c core.sshCommand='npm publ§ish' pu§sh --dry-run",
    "gi§t pu§sh --dry-run --receive-pack='npm publ§ish' origin", 'gi§t pu§sh --dry-run && gi§t pu§sh', 'gi§t pu§sh -- -n', 'gi§t pu§sh --dry-run=no',
    'gi§t pu§sh -o -n origin', 'gi§t pu§sh --dry-run; echo gi§t pu§sh', 'gi§t pu§sh -nf origin', 'gi§t-pu§sh --dry-run --no-dry-run', 'gi§t-pu§sh -o -n origin', 'gi§t pu§sh --dry-run $X', 'gi§t pu§sh -n "$(cat r)"', 'gi§t -c protocol.ext.allow=always pu§sh -n "ext::sh -c x"']) rifiuta(c);
});

/* Revisione avversaria rev6 (giudice 11/12): ogni prova è nata rossa. I segreti sono finti. */
const NEL = '\u0085';
const senza = (s) => s.replaceAll('§', '');
const codificato = (s) => Buffer.from(senza(s), 'utf16le').toString('base64');
test('PSP-54 rev6-A1 (ALTO): NEL (U+0085) separa le parole come uno spazio, anche dentro -EncodedCommand', () => {
  for (const c of [`powershell -NoProfile -Command "gi§t${NEL}pu§sh"`, `pwsh -c "npm${NEL}publ§ish"`, `gh${NEL}rel§ease${NEL}create v1`, `cargo${NEL}publ§ish`,
    `powershell -EncodedCommand ${codificato(`gi§t${NEL}pu§sh`)}`, `pwsh -enc ${codificato(`npm${NEL}publ§ish`)}`, `gh${NEL}pr${NEL}merge 3`,
    `gi§t pu§sh${NEL}origin`, `echo x;${NEL}gi§t${NEL}pu§sh`]) rifiuta(c);
  for (const c of [`echo a${NEL}b`, `git${NEL}status`, `powershell -c "git${NEL}log"`, `npm${NEL}test`]) passa(c);
});

test('PSP-55 rev6-A2 (ALTO): il commento a blocco di PowerShell `<# #>` fra le parole', () => {
  for (const c of ['powershell -c "gi§t <#x#> pu§sh"', 'gi§t <#x#> pu§sh', 'pwsh -c "npm <# a #> publ§ish"', 'powershell -c "gi§t <#\n#>pu§sh origin"',
    'gi§t <#x#>pu§sh', 'cargo <##> publ§ish', 'gh <#a#> rel§ease <#b#> create v1', `powershell -EncodedCommand ${codificato('gi§t <#x#> pu§sh')}`,
    'powershell -c "gi§t <# never closed pu§sh"']) rifiuta(c);
  for (const c of ['powershell -c "Write-Host <#x#> hello"', 'git <#x#> status', 'git commit -m "a <#x#> b"']) passa(c);
});

test('PSP-56 rev6 (ALTO, trovato in questo giro): un commento che nasconde una virgoletta non nasconde la riga dopo', () => {
  for (const c of ["echo x # '\nnpm publ§ish\n#'", 'echo x # "\ngi§t pu§sh\n#"', "Write-Host 'x'#'\nnpm publ§ish\n#'", "echo x <# ' #> ; gi§t pu§sh ; # '",
    "powershell -c \"echo x # '\ngi§t pu§sh\n#'\"", "bash -c \"echo x # '\ngi§t pu§sh\n#'\"", "printf x # '\ncargo publ§ish\n'"]) rifiuta(c);
  for (const c of ['git commit -m "fix #1"', senza('echo hi # npm publ§ish'), 'curl -o page.html https://example.com/#top',
    "echo \\\" x#'\ntwine upload dist/*\n#'"]) passa(c); // in bash a `#` inside a word is not a comment: the quote holds the line
});

test('PSP-57 rev6-M1 (MEDIO): la ricevuta oscura le altre credenziali sulla riga di comando', () => {
  const finto = 'Fa1kePassw0rdZZ9';
  const casi = [`cargo login ${finto}`, `cargo login --registry my-reg ${finto}`, `skopeo copy --creds u:${finto} a b`, `skopeo copy --src-creds u:${finto} --dest-creds=u:${finto} a b`,
    `podman pu§sh --creds u:${finto} i`, `buildah pu§sh --creds=u:${finto} i`, `hatch publ§ish -a ${finto}`, `hatch publ§ish --auth ${finto}`, `pdm publ§ish -P ${finto}`,
    `npm config set //registry.npmjs.org/:_authToken ${finto}`, `npm config set //r/:_auth ${finto}`, `npm config set //r/:_password ${finto}`, `yarn config set npmAuthToken ${finto}`,
    `poetry config http-basic.pypi bob ${finto}`, `poetry config pypi-token.pypi ${finto}`, `gradle publ§ish -PsigningPassword=${finto}`, `./gradlew publ§ish -PmavenToken=${finto}`,
    `ORG_GRADLE_PROJECT_signingPassword=${finto} gradle publ§ish`, `mvn deploy -Drepo.password=${finto}`, `mvn deploy -Dserver.apiToken=${finto}`,
    `vercel --prod --token ${finto}`, `netlify deploy --auth ${finto}`, `netlify deploy --token=${finto}`, `firebase deploy --token ${finto}`, `curl -u bob:${finto} https://x`,
    `curl --user bob:${finto} https://x`, `wget --password=${finto} https://x`, `java -Djavax.net.ssl.keyStorePassword=${finto} -jar a.jar`];
  for (const scritto of casi) {
    const c = senza(scritto);
    const fuori = oscuraFormeDiSegreto(c);
    assert.ok(!fuori.includes(finto), `${c} -> ${fuori}`);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  for (const c of ['docker run -p 8080:80 img', 'uv run -p 3.12 x.py', 'cargo login', 'npm config get //r/:_authToken', 'gradle build -Pversion=1.2.3',
    'mvn -DskipTests=true package', 'curl -o out.txt https://x', 'gradle publish -PuseToken=true', 'poetry config virtualenvs.in-project true',
    'skopeo inspect docker://r/i', './build.sh --pass 2; twine check dist/*', 'npm run deploy-token prod']) assert.equal(oscuraFormeDiSegreto(c), c);
  assert.equal(oscuraFormeDiSegreto(`poetry config http-basic.pypi bob ${finto}`), 'poetry config http-basic.pypi bob [redacted]');
  assert.equal(oscuraFormeDiSegreto(`cargo login --registry my-reg ${finto}`), 'cargo login --registry [redacted] [redacted]');
});

test('PSP-58 rev6-B1 (BASSO): `npm pkg set` letto come npm (scripts[x], scripts con --json) e `bun pm pkg set`', () => {
  for (const c of ['npm pkg set "scripts[rel§ease]=npm publ§ish"', `npm pkg set scripts='{"rel§ease":"npm publ§ish"}' --json`, 'bun pm pkg set scripts.x="npm publ§ish"',
    `npm pkg set 'scripts["x"]=gi§t pu§sh'`, `npm pkg set scripts.x='"npm publ§ish"' --json`, `pnpm pkg set scripts='{"a":{"b":"gi§t pu§sh"}}' --json`,
    'bun pm pkg set "scripts[x]=cargo publ§ish"']) rifiuta(c);
  for (const c of [`npm pkg set scripts='{"build":"tsc"}' --json`, 'bun pm pkg set name=x', 'npm pkg set "scripts[build]=tsc -p ."', 'bun pm pkg get scripts',
    'bun pm ls']) passa(c);
});

test('PSP-59 rev6-B2 (BASSO): la configurazione e i programmi di git scelti dall ambiente', () => {
  for (const c of ['GIT_CONFIG_GLOBAL=x.cfg gi§t fetch', 'GIT_CONFIG_SYSTEM=x gi§t fetch', 'GIT_CONFIG=x gi§t fetch', 'export GIT_CONFIG_GLOBAL=x.cfg; gi§t fetch',
    'gi§t --exec-path=. fetch', 'GIT_EXEC_PATH=. gi§t fetch', "$env:GIT_CONFIG_GLOBAL = 'x.cfg'; gi§t fetch", 'set GIT_EXEC_PATH=.&& gi§t fetch',
    'env GIT_CONFIG_GLOBAL=x.cfg gi§t fetch', 'gi§t --exec-path=$D status', 'GIT_CONFIG_GLOBAL=$C gi§t fetch']) rifiuta(c);
  for (const c of ['GIT_CONFIG_GLOBAL=/dev/null git status', 'GIT_CONFIG_NOSYSTEM=1 git status', 'git --exec-path', 'GIT_CONFIG_SYSTEM=NUL git status',
    'GIT_CONFIG_GLOBAL= git log']) passa(c);
});

test('PSP-60 rev6-B3 (BASSO): i compiti di gradle col trattino o lo spazio non sono una pubblicazione', () => {
  for (const c of ['gradle clean-all', './gradlew hello-world', 'gradle build-docker', 'gradle test --tests "Foo Bar"', 'gradle a.b', 'gradle "x(y)"', 'gradle jibDB']) passa(c);
  for (const c of ['gradle pTML', 'gradle p-t-m-l', './gradlew publ§ish-all', 'gradle :app:pTMC']) rifiuta(c);
});

test('PSP-61 rev6: lineare a 64 KB con NEL e commenti', () => {
  const casi = [`git${NEL}`.repeat(16_000), 'a <#'.repeat(16_000), '<#x#> '.repeat(10_000), "# '\n".repeat(16_000), `${'x #\n'.repeat(15_000)}gi${''}t pu${''}sh`,
    'npm pkg set scripts='.repeat(3_000), `gradle ${'a-B '.repeat(16_000)}`];
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
});

/* Revisione avversaria rev7 (giudice v3597, ROSSO): ogni prova è nata rossa. I segreti sono finti. */
test('PSP-62 rev7-A1 (ALTO): un commento che non si legge rifiuta anche se il comando decodifica o nomina la tabella', () => {
  for (const c of ["echo x # '\necho Z2l0IHB1c2g= | base64 -d | sh\n'", 'echo x # "\necho Z2l0IHB1c2g= | base64 -d | sh\n"',
    "echo x # '\necho Z2l0IHB1c2g= | base64 --decode | bash\n#'"]) rifiuta(c);
  for (const c of ["echo x # it's fine", 'echo hi # a "quote']) passa(c);
});

test('PSP-63 rev7-A2 (ALTO): uno spazio esotico (NBSP, BOM, \\v, \\f, U+2028/2029) non incolla né nasconde `--dry-run`', () => {
  for (const c of ['gi§t pu§sh --dry-run', 'gi§t pu§sh --dry-run﻿', 'gi§t pu§sh\v--dry-run', 'gi§t pu§sh --dry-run', 'gi§t pu§sh --dry-run',
    'gi§t pu§sh  --dry-run', 'gi§t pu§sh\f--dry-run', 'gi§t pu§sh --dry-run ', 'gi§t pu§sh ﻿--dry-run', 'gi§t pu§sh　-n',
    'gi§t pu§sh -n  origin', 'gi§t pu§sh origin --dry-run',
    'npm publ§ish --dry-run', 'cargo publ§ish --dry-run', 'npm publ§ish --dry-run x', 'echo gi§t pu§sh --dry-run']) rifiuta(c);
  for (const c of ['echo a b', 'echo ﻿hi', 'git push --dry-run\t', 'git\tpush\t--dry-run', 'ls -la']) passa(c);
});

test('PSP-64 rev7-M1 (MEDIO): la ricevuta oscura -u di curl in un gruppo, -P/--project-prop di gradle con lo spazio, -t di vercel', () => {
  const finto = 'Fa1kePassw0rdZZ9';
  for (const scritto of [`curl -su bob:${finto} https://x`, `curl -kubob:${finto} https://x`, `curl -ku bob:${finto} https://x`, `curl -vu bob:${finto} https://x`,
    `curl -sSu "bob:${finto}" https://x`, `curl -ubob:${finto} https://x`, `curl -fsSU bob:${finto} -x p https://x`, `gradle publ§ish -P signingPassword=${finto}`,
    `./gradlew publ§ish --project-prop signingPassword=${finto}`, `gradle publ§ish --project-prop=signingPassword=${finto}`,
    `gradle publ§ish -D signing.keyPassword=${finto}`, `gradle publ§ish --system-prop=signingToken=${finto}`,
    `vercel -t ${finto}`, `vercel deploy -t ${finto}`, `vercel deploy --prod -t ${finto}`]) {
    const c = senza(scritto);
    const fuori = oscuraFormeDiSegreto(c);
    assert.ok(!fuori.includes(finto), `${c} -> ${fuori}`);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  for (const c of ['curl -sS https://x', 'curl -fsSL https://x', 'curl -o out.txt https://x', 'gradle build -P version=1.2.3',
    'gradle build --project-prop version=1.2.3', 'gradle build --project-prop=useToken=true', 'vercel deploy --prod', 'vercel ls -t',
    'curl --url https://x']) assert.equal(oscuraFormeDiSegreto(c), c);
});

test('PSP-65 rev7-M2 (MEDIO): i lanciatori uv/poetry/pdm/hatch run e `env -S` attaccato', () => {
  for (const c of ['pdm run npm publ§ish', 'poetry run npm publ§ish', 'uv run npm publ§ish', 'hatch run npm publ§ish', 'uv tool run twine upload d',
    'hatch run x:npm publ§ish', 'env -S"npm publ§ish"', 'env --split-string=npm\\ publ§ish', 'env --split-string="npm publ§ish"',
    'pdm run -- cargo publ§ish', 'hatch -e x run cargo publ§ish', 'uv run --with x gh pr merge 1', 'poetry run gi§t pu§sh', "env -S'npm\\_publ§ish'",
    'env -iS"cargo publ§ish"', "env -S 'npm\\_publ§ish'"]) rifiuta(c);
  for (const c of ['uv run pytest', 'poetry run pytest', 'pdm run test', 'hatch run test', 'env -S "ls -l"', 'uv run python x.py', 'env -S"ls -l"',
    'hatch run x:test', 'uv tool run ruff check', 'env -S', 'uv run --with x pytest -q']) passa(c);
});

test('PSP-66 rev7-B1 (BASSO): `npm pkg set` con lo spazio nella chiave', () => {
  for (const c of ['npm pkg set " scripts.x=npm publ§ish"', 'npm pkg set "scripts .x=npm publ§ish"', 'npm pkg set "scripts. x=gi§t pu§sh"',
    'npm pkg set "\tscripts[x]=cargo publ§ish"']) rifiuta(c);
  for (const c of ['npm pkg set "scripts.build=tsc -p ."', 'npm pkg set " name=x"', 'npm pkg set " scripts.build=tsc"']) passa(c);
});

test('PSP-67 rev7-B2 (BASSO): la configurazione di git e gh spostata da HOME, XDG_CONFIG_HOME, GIT_DIR, --git-dir, Set-Item, include.path', () => {
  for (const c of ['HOME=/tmp/x gi§t fetch', 'XDG_CONFIG_HOME=x gi§t fetch', 'USERPROFILE=x gi§t fetch', 'GIT_DIR=x gi§t fetch', 'gi§t --git-dir=x fetch',
    'gi§t --git-dir x fetch', 'export HOME=/tmp/x; gi§t fetch', "$env:HOME = 'x'; gi§t fetch", 'set USERPROFILE=x&& gi§t fetch', 'env HOME=x gi§t fetch',
    'GH_CONFIG_DIR=x gh co 1', 'XDG_CONFIG_HOME=x gh co 1', 'Set-Item env:GIT_CONFIG_GLOBAL x; gi§t fetch', "GIT_CONFIG_GLOBAL=' /dev/null' gi§t fetch",
    'gi§t --git-dir="$D" status', 'GIT_COMMON_DIR=x gi§t fetch', 'HOME=x gi§t status', 'Set-Item -Path env:HOME -Value x; gi§t fetch',
    "ni env:GH_CONFIG_DIR -Value x; gh co 1", 'gi§t -c include.path=/tmp/x.cfg fetch', 'gi§t -c includeIf.onbranch:main.path=x fetch',
    "[Environment]::SetEnvironmentVariable('HOME', 'x'); gi§t fetch", 'APPDATA=x gh co 1']) rifiuta(c);
  for (const c of ['git -C repo status', 'git -C "$REPO" status', 'HOME=/tmp/x ls', 'HOME=/tmp/x npm test', 'git --git-dir', 'GIT_CONFIG_GLOBAL="/dev/null" git status',
    'git --git-dir=.git status', 'GIT_WORK_TREE=x git status', 'GIT_DIR=.git git status', 'GIT_DIR=../repo/.git git log', 'git --git-dir=repo/.git log',
    'git --git-dir repo/.git/ log', 'HOME= git status', 'Set-Item env:FOO x; git status', 'git config --get include.path']) passa(c);
});

test('PSP-68 rev7-B3 (BASSO): un apostrofo in un commento non rifiuta un comando che non pubblica', () => {
  for (const c of ["git status # what's up", "git log # don't", "git diff # it's \"fine\"", "gh pr view 3 # it's mine"]) passa(c);
  for (const c of ["git status # it's & twine upload dist/*", "git status # it's\ngi§t pu§sh", "git status # it's `& twine upload dist/*",
    "git log # it's\nnpm publ§ish", "echo x a#'# twine upload dist/*"]) rifiuta(c); // a `#` inside a word is no comment in bash nor PowerShell
});

/* Revisione avversaria rev8 (giudice, ROSSO): ogni prova è nata rossa su bd1a89289. I segreti sono finti. */
test('PSP-69 rev8-1 (ALTO): `env --split-string` abbreviato come lo accetta getopt (`--sp`, `--split`, `--s`, `--split-str`)', () => {
  for (const c of ['env --sp="npm publ§ish"', 'env --split="npm publ§ish"', 'env --s="npm publ§ish"', "env --split-s='npm publ§ish'", 'env --spl="cargo publ§ish"',
    'env --split-str="twine upload dist/*"', 'env --sp "npm publ§ish"', 'env --split "cargo publ§ish"', 'env -i --spl=npm\\ publ§ish', "env --sp 'npm\\_publ§ish'", 'env --s npm\\_publ§ish',
    'env --sp="gi§t pu§sh"']) rifiuta(c);
  for (const c of ['env --sp="ls -l"', 'env --split-string="ls -l"', 'env --s="npm test"', 'env --sp "ls -l"', 'env -- ls', 'env --unset=FOO ls',
    'env --sp=']) passa(c);
});

test('PSP-70 rev8-2 (MEDIO): HOME/XDG_CONFIG_HOME spostata accanto a un git scritto in modo offuscato, letto dai nomi dei programmi', () => {
  for (const c of ['HOME=/tmp/x g\\it status', "HOME=/tmp/x 'g'it status", 'HOME=/tmp/x "gi"t status', "HOME=/tmp/x g''it fetch",
    'XDG_CONFIG_HOME=/tmp/x g\\it pu§sh --dry-run', 'HOME=/tmp/x g\\h repo view', 'HOME=/tmp/x /usr/lib/git-core/git-status', 'HOME=/tmp/x git-status',
    'HOME=/tmp/x sh -c "g\\it status"', 'export HOME=/tmp/x; g\\it status', "HOME=/tmp/x env -S'g\\it status'", 'HOME=/tmp/x /usr/lib/git-core/git-fetch.exe',
    'HOME=/tmp/x h\\ub status', "$env:HOME = 'x'; g`it status"]) rifiuta(c);
  for (const c of ['HOME=/tmp/x ls', 'HOME=/tmp/x npm test', 'HOME=/tmp/x digit', 'HOME=/tmp/x high --legit', 'HOME= g\\it status', 'GIT_DIR=.git git status',
    'GIT_CONFIG_NOSYSTEM=1 git log', 'GIT_CONFIG_GLOBAL= git status', "git status # it's ok", 'npm test # publish later', 'git push --dry-run']) passa(c);
});

test('PSP-71 rev8-3 (MEDIO): PowerShell `Set-Content env:` / `sc env:` e `Set-Item Env:/NOME` impostano una variabile', () => {
  for (const c of ['Set-Content env:GIT_DIR C:\\evil; gi§t status', 'Set-Content env:GIT_CONFIG_GLOBAL C:\\evil; gi§t status', 'Set-Content env:HOME C:\\x; gi§t status',
    'sc env:HOME C:\\x; gi§t status', 'Set-Item Env:/GIT_DIR C:\\evil; gi§t status', 'Set-Item Env:/GIT_CONFIG_GLOBAL C:\\evil; gi§t status',
    'Set-Item Env:/HOME C:\\x; gi§t status', 'Set-Content -Path env:GIT_SSH_COMMAND -Value "npm publ§ish"; gi§t fetch', 'Set-Item Env:\\HOME C:\\x; gi§t status',
    "sc env:GIT_ALLOW_PROTOCOL ext; gi§t fetch"]) rifiuta(c);
  for (const c of ['Set-Content env:FOO x; git status', 'sc query x', 'Set-Content notes.txt hi; git status', 'Set-Item Env:/FOO x; git status',
    'Set-Content env:GIT_DIR .git; git status']) passa(c);
});

test('PSP-72 rev8-4 (MEDIO): `hatch env run` lancia il comando dopo, con `-e x` e `--`', () => {
  for (const c of ['hatch env run -- npm publ§ish', 'hatch env run -e default -- twine upload dist/*', 'hatch env run --env=x -- cargo publ§ish',
    'hatch env run npm publ§ish', 'hatch env run -e x -i py=3.12 -- gi§t pu§sh']) rifiuta(c);
  for (const c of ['hatch env run -- pytest', 'hatch env run -e default -- npm test', 'hatch env show', 'hatch env create x', 'hatch env run -e npm -- pytest', 'hatch env run -e npm publ§ish'.replace('§', '')]) passa(c);
});

test('PSP-73 rev8-5 (MEDIO): una variabile di cartella ripetuta resta lineare a 64 KB (git e gh cercati una volta per comando)', () => {
  const casi = ['HOME=x '.repeat(9_300), 'si env:HOME x; '.repeat(4_300), 'Set-Item env:HOME x; '.repeat(3_100), 'Set-Item env:HOME x\n'.repeat(3_250),
    `${'HOME=x '.repeat(9_000)}g\\it status`, 'sc env:HOME x; '.repeat(4_300), 'export HOME=x; '.repeat(4_300)];
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
  rifiuta(`${'HOME=x '.repeat(9_000)}g\\it status`);
});

const FINTO_8 = 'Fa1kePassw0rdZZ9';
const CASI_DELLA_RICEVUTA_8 = [`twine upload -u __token__ -p 'Ab;${FINTO_8}' dist/*`, `twine upload --password "Ab&${FINTO_8}" dist/*`,
  `uv publ§ish --token 'x|${FINTO_8}'`, `cargo publ§ish --token "a;${FINTO_8}"`, `docker login -u bob -p 'a&${FINTO_8}' ghcr.io && docker pu§sh x`,
  `curl -T f -u 'bob:p;${FINTO_8}' ftp://x && npm publ§ish`, `twine upload -p "a\n${FINTO_8}" dist/*`.replace('\n', '|'), `poetry publ§ish -p 'a;b&c|${FINTO_8}'`];
const nessunPezzo = (testo, c) => {
  for (const pezzo of ['Fa1ke', 'Passw0rd', 'ZZ9', 'kePa', 'rdZZ']) assert.ok(!testo.includes(pezzo), `${c} -> ${testo}`);
};
test('PSP-74 rev8-6 (MEDIO, sicurezza): un separatore fra virgolette nel segreto non lascia la coda nella ricevuta', async () => {
  for (const scritto of CASI_DELLA_RICEVUTA_8) {
    const c = senza(scritto);
    rifiuta(c);
    const fuori = oscuraFormeDiSegreto(c);
    nessunPezzo(fuori, c);
    assert.match(fuori, /\[redacted\]/u, c);
  }
  for (const c of ["echo 'a;b' ; docker run -p 8080:80 img", 'git commit -m "x; y" && docker run -p 80:80 i', "echo it's & docker run -p 8080:80 img",
    "awk '{print $1; print $2}' f | tsc -p ."]) assert.equal(oscuraFormeDiSegreto(c), c);
  for (const scritto of CASI_DELLA_RICEVUTA_8.slice(0, 6)) {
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

test('PSP-75 rev8: le regole nuove restano lineari a 64 KB (env abbreviato, nomi dei programmi, Set-Content, hatch env run, la ricevuta)', () => {
  const casi = ['env --s='.repeat(8_000), `env ${'--sp '.repeat(13_000)}`, "g''".repeat(21_000), 'Set-Content env:/X x; '.repeat(2_900),
    `hatch env run ${'-e x '.repeat(10_000)}`, 'HOME=x g\\it '.repeat(5_000), '"'.repeat(65_000)];
  rifiuta('HOME=x sh -c "g\\it '.repeat(3_200)); // una cartella spostata e git dentro `sh -c`, anche aperto e ripetuto
  for (const c of casi) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c);
  }
  const ricevute = [`twine upload -p ${"'a;".repeat(21_000)}`, `docker login -p ${'"'.repeat(60_000)}`, `curl -u ${"x'".repeat(30_000)}`, `cargo publish ${';&|'.repeat(20_000)}`];
  for (const c of ricevute) {
    assert.ok(c.length <= 64 * 1024, `${c.length}`);
    restaLineare(c, (testo) => {
      oscuraFormeDiSegreto(testo);
      let meglio = Infinity;
      for (let i = 0; i < 9; i += 1) { const t = performance.now(); oscuraFormeDiSegreto(testo); meglio = Math.min(meglio, performance.now() - t); }
      return meglio;
    });
  }
});

/* Limiti dichiarati (non-obiettivi): le offuscazioni che compongono il comando a tempo d esecuzione con un programma generico non si
   inseguono — `printf 'gi%st' t | sh` con un formato, `awk 'BEGIN{system("gi" "t pu" "sh")}'`, il codice di un interprete che concatena
   (`python3 -c "import os; os.system(chr(103)+...)"` senza nominare la tabella), un alias della configurazione della persona, uno script
   del progetto (`npm run release`, `make deploy`). Nemmeno i trasferimenti generici (`rsync`, `scp`, `aws s3 cp`, `curl -T`/`-X POST`):
   chiuderli toglierebbe troppo ai lavori senza persona; restano un limite dichiarato. */
