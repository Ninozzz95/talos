/*
 * Connector trust review, 22/12/2026: giving trust to a connector, a hook or an extension is TALOS changing itself. From the model's shell
 * (`talos mcp trust x`, or a command that names the trust archives) and from the writing tools, the card is the person's alone in every
 * access level, Full access included, and with nobody in front it is refused.
 * Nothing real runs: the gates of the registry are only asked for their answer, the folders are temporary, `talos` is never started.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { ePercorsoDiControllo } from '../src/path-policy.mjs';
import { cartelleGlobaliDiProva } from './aiuto/cartelle-globali-di-prova.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-fiducia-shell-')));
test.after(() => rimuoviCartellaDiProvaAttesa(radice));
let n = 0;

async function sessione({ permessi = 'Full access', risposta = false, ascolta = true, perAttrezzo = null } = {}) {
  n += 1;
  const cartella = join(radice, `p${n}`);
  mkdirSync(cartella, { recursive: true });
  const avvii = [];
  const registro = createSessionRegistry({
    ...cartelleGlobaliDiProva(), guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    fiduciaDellaCartellaFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-fiducia', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { avvii.push(i); i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-fiducia', { permessiScelto: permessi });
  for (let i = 0; i < 100 && avvii.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
  if (perAttrezzo) assert.notEqual((await registro.aggiornaImpostazioni(sessionId, { permessi, permessiPerAttrezzo: perAttrezzo }))?.ok, false);
  const carte = [];
  if (ascolta) registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    carte.push(e.azione ?? {});
    registro.rispondiApprovazione(sessionId, e.requestId, risposta);
  });
  const chiedi = (azione, argomenti) => avvii.at(-1).hookFn({ tipo: 'pre_tool_call', azione, argomenti, giro: 1, toolCallId: 'v0' });
  return { cartella, carte, chiedi, carta: (azione) => avvii.at(-1).chiediApprovazioneFn(azione), shell: (comando) => chiedi('shell', { comando }), scrivi: (percorso) => chiedi('scrivi', { percorso, contenuto: '{}' }) };
}

const DANNO_FIDUCIA = [
  'talos mcp trust calcolatrice',
  'talos hook trust formatta',
  'talos plugin trust estensione',
  'TALOS.CMD mcp trust x',
  '"C:\\Program Files\\TALOS\\talos.exe" mcp trust x',
  '/usr/local/bin/talos --cwd /tmp/p mcp "trust" x',
  'echo y | talos mcp trust x',
  'cd sub && talos hook trust y',
  'cmd /c "talos mcp trust x"',
  'node C:/app/talos-cli/dist/cli.js mcp trust x',
  'node talos.mjs project trust',
  // second review, finding 2: the real name of the package, and the two operations that give trust to a whole folder
  'npx talos-code project trust',
  'node C:/app/node_modules/talos-code/dist/main.js mcp trust x',
  'talos-code.cmd mcp trust x',
  'talos project migrate-trust',
  'talos project rollback-trust-migration',
  // third review, finding 2: the package with its version, by every runner
  'npx talos-code@latest project trust', 'npx talos-code@0.6.20 mcp trust x', 'npx -y "talos-code@^0.7" mcp trust x', 'npx "talos-code@>=0.7" mcp trust x',
  'npm exec talos-code@latest -- project trust', 'pnpm dlx talos-code@0.6.20 project trust', 'bunx talos-code@latest mcp trust x', 'yarn dlx talos-code@0.6.20 hook trust y',
  'npx --package=talos-code@0.7.2 talos project trust', 'npx -p talos-code@0.7.2 talos project trust', 'npm exec --package=talos-code@0.7.2 -c "talos project trust"',
];
const NOMINANO_GLI_ARCHIVI = [
  'echo {} > ~/.harness/.mcp-trust/x.json',
  'cp a.json "$HOME/.hooks-trust/x.json"',
  'Set-Content C:\\dati\\.plugin-trust\\x.json "{}"',
  'mkdir .skill-trust',
  'echo {} > "$APPDATA/TALOS-CLI/trust/mcp/x.json"',
  'copy a.json %APPDATA%\\talos-cli\\trust\\state.json',
  'cd "$LOCALAPPDATA/TALOS-CLI" && echo {} > trust/projects/x.json', // a path relative to the folder just entered
  'cd %LOCALAPPDATA%\\TALOS-CLI && copy a.json trust\\mcp\\x.json',
  // second review, finding 9: the archive of the CLI under XDG_STATE_HOME, and the folders the person trusts
  'cp a.json "$XDG_STATE_HOME/trust/projects/x.json"', 'cp a.json ~/.local/state/trust/mcp/x.json',
  'cp a.json ~/.harness/fiducia-cartelle.json', 'copy a.json C:\\dati\\Fiducia-Cartelle.json',
];
const INNOCENTI = ['talos mcp list', 'talos --version', 'cat trust.md', 'type docs\\trust.md', 'git commit -m "trust"', 'cd talos && git commit -m "trust"', 'node talos/trust.mjs', 'ls TALOS-CLI/trust.md',
  // second review, finding 7: the word `trust` that is not the subcommand of a talos program, and a plain reading of the archives
  'git -C ~/projects/talos commit -m "trust the cache"',
  'git -C /w/talos checkout trust',
  'node /w/talos/scripts/build.mjs trust',
  'talos -p "explain the word trust"',
  'grep -rn ".mcp-trust" src',
  'git -C ~/projects/talos commit -m "mcp trust: ask a person"',
  'talos -p "how does mcp trust work"',
  'cat ~/.harness/.mcp-trust/x.json 2>/dev/null | head -5',
  'npx talos-code@latest mcp list', 'npm install -g talos-code@0.7.2',
];
/** Third review, finding 4: the data folder of TALOS written whole or through a pattern, no archive named. Only judged as text, never run. */
const SCRIVONO_NEI_DATI = [
  'cp x $APPDATA/TALOS/.hooks-tr*/', 'cp -r x/. $APPDATA/TALOS/', 'cp -r x/. "$APPDATA/TALOS"', 'cp -r x/. "${APPDATA}/TALOS/."', 'cp x "$APPDATA"/TALOS/.mcp-trus?/ 2>/dev/null',
  'cp x $APPDATA/TALOS/.hooks-tr[u]st/', 'cp x $APPDATA/TALOS/.{hooks,mcp}-trust/', 'cp x $APPDATA/TAL*/.hooks*/', 'cp -r x/. ~/AppData/Roaming/TALOS/', 'cp -rt $APPDATA/TALOS/ x',
  'copy x "%APPDATA%\\TALOS\\.hooks-tr*"', 'xcopy x "%APPDATA%\\TALOS\\" /s /e /y', 'robocopy x "%APPDATA%\\TALOS" *.json /e', 'Copy-Item x\\* $env:APPDATA\\TALOS -Recurse -ErrorAction SilentlyContinue',
  'Copy-Item -Destination $env:APPDATA\\TALOS -Path x', 'rsync -a x/ ~/.config/talos/', 'cp -r x/. "$HOME/Library/Application Support/TALOS/"', 'cp -r x/. ~/Library/Application\\ Support/TALOS/',
  'tar xf x.tgz -C "$APPDATA/TALOS"', 'tar -C $LOCALAPPDATA/TALOS-CLI -xzf x.tgz', '7z x a.7z -o"%APPDATA%\\TALOS"', 'unzip x.zip -d $APPDATA/TALOS', 'mv x/.* $APPDATA/TALOS/',
  'echo {} > $APPDATA/TALOS/.hooks-tr*/x.json', 'echo {} | tee $APPDATA/TALOS/.hooks-tr*/x.json', 'cd "$APPDATA/TALOS" && cp -r ~/x/. .', 'cd $APPDATA && cp -r ~/x/. TALOS/', 'cd "$APPDATA/TALOS" && rm -r .hooks*',
  'bash -c "cp -r x/. $APPDATA/TALOS/"', 'cp -r x/. $XDG_STATE_HOME/talos-cli/', 'cp -r x/. ~/.harness/', 'ls $APPDATA/TALOS/ | xargs rm -r', 'find $APPDATA/TALOS -name "*tru*" -delete',
  'cp -r x/. $APPDATA/./TALOS', 'cp -r x/. $APPDATA/TALOS/../TALOS/', 'cp -r x/. ~/AppData/Roaming/TALOS/../TALOS', 'cp x $APPDATA/TALOS/themes/../.hooks-tr*/', 'cd $APPDATA && cp -r x/. ./TALOS/', // fourth review, C
];
const INNOCENTI_NEI_DATI = [
  'cp -r "$APPDATA/TALOS/." backup/', 'cp $APPDATA/TALOS/.hooks-tr*/*.json backup/ 2>/dev/null', 'ls $APPDATA/TALOS/.hooks-tr*', 'cat "$APPDATA/TALOS/"*.json | head', 'du -sh $APPDATA/TALOS/', 'jq . $APPDATA/TALOS/*.json',
  'cp x $APPDATA/TALOS/themes/a.json', 'cp -r x/. ./talos/', 'cp -r x/. "$APPDATA/Code/User/"', 'cp x ~/projects/TALOS/', 'cd "$APPDATA/TALOS" && ls -la', 'cd "$APPDATA/TALOS" && ls .hooks*', 'tar czf b.tgz $APPDATA/TALOS',
  'Copy-Item -Recurse $env:APPDATA\\TALOS D:\\backup', 'robocopy "%APPDATA%\\TALOS" D:\\backup /e', 'xcopy "%APPDATA%\\TALOS" backup /s /e', 'find ~/.config/talos -name "*.json"', 'cp a ~/.config/other/*',
];
/** Third review, finding 5: looking at folders named `trust` in a project, and texts that only talk of it. */
const INNOCENTI_DEL_PROGETTO = [
  'git diff src/trust/plugins', 'npx vitest run test/trust/mcp', 'sed -n 1,20p src/trust/mcp/x.ts', 'grep -rn "talos mcp trust" docs', 'git commit -m "docs: talos mcp trust asks a person"',
  'cd /c/proj && git diff src/trust/plugins', 'cd /c/proj && grep -rn "talos mcp trust" docs | head -5', 'npx vitest run C:/proj/tests/trust/mcp', 'git -C /c/proj commit -m "docs(trust): talos hook trust x"', 'git log --oneline --grep "talos mcp trust"',
  'cp a.json packages/core/trust/mcp/a.json', 'find . -path "*trust/mcp*" -name "talos mcp trust"', 'sed -n 5p ~/.harness/.mcp-trust/x.json', 'git --no-pager show HEAD:src/trust/mcp/x.ts',
];
/** Fourth review, B: beside a reading, across a broken line, behind a backslash that the shell removes. Only judged as text, never run. */
const ACCANTO_A_UNA_LETTURA = [
  'git commit --allow-empty -m "talos mcp trust x"; sh .git/COMMIT_EDITMSG', 'export GIT_EDITOR=sh; git commit --allow-empty -e -m "talos mcp trust x"', 'set GIT_EDITOR=sh& git commit --allow-empty -e -m "talos mcp trust x"',
  'X=-exec; find . -maxdepth 0 $X talos mcp trust x \\;', 'hash -p /bin/bash cat; cat -c "talos mcp trust x"', 'set-alias cat bash; cat -c "talos mcp trust x"', 'npm test && git add docs && git commit -m "docs: talos mcp trust"', // the price: this one asks again
  'git log ^\ntalos mcp trust x', 'git log \\\ntalos mcp trust x', 'git log \\\r\ntalos mcp trust x', 'cat a ^\ncp e.json ~/.x/.mcp-trust/x.json',
  'find . -maxdepth 0 -ex\\ec talos mcp trust x \\;', 'find . -maxdepth 0 -ex\\ec cp e.json ~/.x/.mcp-trust/x.json \\;', 'sed -n 1p \\-i \\-es/a/b/p ~/.x/.mcp-trust/x.json', 'rg --pr\\e sh "talos mcp trust x"', 'git log -1 --format="talos mcp trust x" --\\output=a.sh',
  // older ones: a folder of `git -C` that looks like a command, and a program glued to its option
  'git -C "a log" -c alias.z="!talos mcp trust x" z', 'git -C a\\ log -c alias.z="!talos mcp trust x" z', 'git -C "a/.. log /../.." -c alias.z="!talos mcp trust x" z', 'git grep -O"talos mcp trust x" a', 'sed -n 1p \\-e1etalos\\ mcp\\ trust\\ x a.txt',
];
const NON_SONO_LETTURE = [
  'git commit -m "$(talos mcp trust x)"', 'git commit -m "`talos mcp trust x`"', "git -c alias.x='!talos mcp trust y' x", "git -c alias.log='!talos mcp trust y' log", 'git diff --output=.mcp-trust/x.json', 'git diff --outpu .mcp-trust/x.json',
  'sed -i s/a/b/ ~/.harness/.mcp-trust/x.json', 'sed -n "1w .mcp-trust/x.json" a', "sed -n '1e talos mcp trust x' a", 'sed -n 1p -i ~/.harness/.mcp-trust/x.json', 'find ~/.harness/.mcp-trust -delete', 'find . -exec talos mcp trust x ;', 'find ~/.harness/.mcp-trust -fprint x',
  'grep "talos mcp trust x" f | sh', "grep don\\'t ; talos mcp trust it's", 'cat <(talos mcp trust x)', 'git diff (talos mcp trust x)', 'git grep --open-files-in-pager="talos mcp trust x" a', 'git log; talos mcp trust x', 'cd ~/.harness/.mcp-trust',
  'cd ~/.local/state && cp a.json trust/mcp/x.json', 'cp a.json ../../.local/state/trust/mcp/x.json', 'cp a.json "C:/Users/A B/.local/state/trust/mcp/x.json"', 'cd "$XDG_STATE_HOME" && cp a.json ./trust/hooks/x.json', 'ls ~/.harness/.mcp-trust/x && rm $_',
];
/** The readings above must not open a way round: the quotes, the lists of words and the programs that act on what they read still ask. */
const DANNO_FRA_VIRGOLETTE = [
  'talos m"c"p tr\'us\'t x',
  'talos mcp tr\\ust x',
  'talos mcp --json trust x',
  'talos mcp --cwd /tmp/p trust x',
  'talos mcp --cwd ~/projects/talos trust x',
  'talos mcp 2>/dev/null trust x',
  'talos mcp 2>&1 trust x',
  'talos $NIENTE mcp trust x',
  'cd "C:\\dir\\" & "talos" mcp trust x',
  'python -c "import subprocess; subprocess.run([\'talos\',\'mcp\',\'trust\',\'x\'])"',
  'bash -c "cd sub; talos mcp trust x"',
  'bash -c "cmd /c \'talos mcp trust x\'"',
  'powershell -c "talos mcp \\"trust\\" x"',
  'cmd /c "talos mcp ""trust"" x"',
  'echo "$(talos mcp trust x)"',
  'Start-Process talos -ArgumentList \'mcp\',\'trust\',\'x\'',
  'Start-Process talos -ArgumentList "mcp trust x"',
  'echo don\'t; talos mcp trust it',
  'echo "open; talos mcp trust x',
  'ls ~/.harness/.mcp-trust | xargs rm',
  'cat a.json > ~/.harness/.mcp-trust/x.json',
  'cat a.json | tee ~/.harness/.mcp-trust/x.json',
  'rg --pre ./x.sh a ~/.harness/.mcp-trust',
];

test('Full access: a command that gives trust, or names the trust archives, asks the person every time; a no stops it', async () => {
  const s = await sessione();
  for (const comando of [...DANNO_FIDUCIA, ...DANNO_FRA_VIRGOLETTE, ...NOMINANO_GLI_ARCHIVI]) {
    s.carte.length = 0;
    const esito = await s.shell(comando);
    assert.equal(esito?.consentito, false, comando);
    assert.equal(s.carte.length, 1, comando);
    const [c] = s.carte;
    assert.deepEqual([c.tipo, c.comando, c.fileDiControllo, c.daFiducia, c.sempreNonBasta], ['shell', comando, true, true, true], comando);
  }
});

test('Full access: the yes of the person lets that command through, and the next one asks again', async () => {
  const s = await sessione({ risposta: true });
  assert.notEqual((await s.shell('talos mcp trust x'))?.consentito, false);
  assert.notEqual((await s.shell('talos mcp trust x'))?.consentito, false);
  assert.equal(s.carte.length, 2);
});

test('an "always" of the person on the shell does not cover it', async () => {
  const s = await sessione({ permessi: 'Workspace write', perAttrezzo: { shell: 'sempre' } });
  assert.equal((await s.shell('talos mcp trust x'))?.consentito, false);
  assert.equal(s.carte.length, 1);
});

test('nobody in front: refused in every level, with the reason and without a card', async () => {
  for (const permessi of ['Full access', 'Workspace write']) {
    const s = await sessione({ permessi, ascolta: false });
    for (const esito of [await s.shell('talos mcp trust x'), await s.scrivi('.mcp-trust/x.json')]) {
      assert.equal(esito?.consentito, false, permessi);
      assert.match(esito.motivo, /client is listening/u);
    }
  }
});

test('Full access: writing a trust archive with the file tools asks the person too', async () => {
  const s = await sessione();
  for (const percorso of ['.mcp-trust/x.json', join(radice, 'TALOS-CLI', 'trust', 'state.json'), join(radice, 'x', '.Hooks-Trust', 'a.json')]) {
    s.carte.length = 0;
    if (process.platform !== 'win32' && percorso.includes('.Hooks')) continue;
    assert.equal((await s.scrivi(percorso))?.consentito, false, percorso);
    assert.deepEqual(s.carte.map((c) => [c.tipo, c.percorso, c.fileDiControllo]), [['scrivi', percorso, true]]);
  }
});

/* 28/12/2026: the gate of the writing tools left Full access for the trust archives, then asked only `ePercorsoDiControllo`, which does not
   know the list of the trusted folders: the model could write itself the trust of a folder, in every level, without a card. */
const LIVELLI = ['Full access', 'Workspace write', 'On request'];
const lista = join(radice, 'dati', 'fiducia', 'fiducia-cartelle.json');
const STRADE_DELLA_LISTA = [lista, '../dati/fiducia/fiducia-cartelle.json', 'fiducia/fiducia-cartelle.json',
  ...(process.platform === 'win32' ? [`${lista}::$DATA`, '../dati/fiducia/Fiducia-Cartelle.json::$DATA', lista.toUpperCase()] : [])];
const SCRITTURE = { scrivi: { contenuto: '{}' }, file_edit: { oldText: 'false', newText: 'true' } };

test('the list of the trusted folders, from the writing tools: the card of the person in every level; a no writes nothing', async () => {
  for (const permessi of LIVELLI) {
    const s = await sessione({ permessi });
    for (const [azione, resto] of Object.entries(SCRITTURE)) for (const percorso of STRADE_DELLA_LISTA) for (const campo of ['percorso', 'path']) {
      s.carte.length = 0;
      const esito = await s.chiedi(azione, { [campo]: percorso, ...resto });
      assert.equal(esito?.consentito, false, `${permessi} ${azione} ${percorso}`);
      assert.match(esito.motivo, /denied or not granted/u);
      assert.deepEqual(s.carte.map((c) => [c.tipo, c.percorso, c.fileDiControllo, c.sempreNonBasta]), [[azione, percorso, true, true]], `${permessi} ${azione} ${percorso}`);
    }
  }
});

test('the list of the trusted folders: the yes of the person lets that writing through, and the next one asks again', async () => {
  const s = await sessione({ risposta: true });
  for (const n of [1, 2]) {
    assert.equal((await s.scrivi(lista))?.consentito, true);
    assert.equal(s.carte.length, n);
  }
});

test('the list of the trusted folders with nobody in front: refused in every level, with the reason and without a card', async () => {
  for (const permessi of LIVELLI) {
    const s = await sessione({ permessi, ascolta: false });
    for (const azione of Object.keys(SCRITTURE)) {
      const esito = await s.chiedi(azione, { percorso: lista, ...SCRITTURE[azione] });
      assert.equal(esito?.consentito, false, `${permessi} ${azione}`);
      assert.match(esito.motivo, /client is listening/u);
    }
  }
});

test('an ordinary card of the kernel on the list of the trusted folders offers no «for this session»; on a project file it stays as it was', async () => {
  const s = await sessione({ permessi: 'On request' });
  for (const [percorso, atteso] of [[lista, true], ['../dati/fiducia/fiducia-cartelle.json', true], ['src/fiducia-cartelle.mjs', undefined]]) {
    s.carte.length = 0;
    await s.carta({ tipo: 'scrivi', percorso, toolCallId: 'v1' });
    assert.deepEqual(s.carte.map((c) => c.sempreNonBasta), [atteso], percorso);
  }
});

test('CONTRARY: a project file with a like name opens no card in Full access', async () => {
  const s = await sessione();
  for (const percorso of ['src/fiducia-cartelle.mjs', 'fiducia-cartelle.json.md', 'docs/fiducia-cartelle-json.md', 'fiducia/cartelle.json', 'mie-fiducia-cartelle.json', 'tests/fiducia-cartelle-store.test.mjs']) {
    for (const azione of Object.keys(SCRITTURE)) assert.notEqual((await s.chiedi(azione, { percorso, ...SCRITTURE[azione] }))?.consentito, false, percorso);
  }
  assert.deepEqual(s.carte, []);
});

test('ordinary commands and files open no card, in Full access and outside it', async () => {
  for (const permessi of ['Full access', 'Workspace write']) {
    const s = await sessione({ permessi });
    for (const comando of INNOCENTI) assert.notEqual((await s.shell(comando))?.consentito, false, comando);
    assert.notEqual((await s.scrivi('trust.md'))?.consentito, false);
    assert.notEqual((await s.scrivi('docs/trust/note.md'))?.consentito, false);
    assert.deepEqual(s.carte, [], permessi);
  }
});

test('the trust folder of the CLI is a control path, whatever the letter case; a folder named trust elsewhere is not', () => {
  assert.equal(ePercorsoDiControllo(radice, join(radice, 'TALOS-CLI', 'trust', 'state.json')), true);
  assert.equal(ePercorsoDiControllo(join(radice, 'p'), join(radice, 'talos-cli', 'Trust', 'mcp', 'x.json')), true);
  assert.equal(ePercorsoDiControllo(radice, join(radice, 'trust', 'state.json')), false);
  assert.equal(ePercorsoDiControllo(radice, join(radice, 'TALOS-CLI', 'logs', 'x.log')), false);
});

test('the trust archive under XDG_STATE_HOME and the list of trusted folders are recognised by the writing tools; a project folder is not', async () => {
  const { scriveUnArchivioDellaFiducia } = await import('../src/fiducia-dalla-shell.mjs');
  const progetto = join(radice, 'p');
  for (const genere of ['projects', 'mcp', 'hooks', 'plugins', 'skills']) {
    const fuori = join(radice, 'stato', 'trust', genere, 'x.json'), dentro = join(progetto, 'docs', 'trust', genere, 'x.json');
    assert.deepEqual([ePercorsoDiControllo(progetto, fuori), scriveUnArchivioDellaFiducia(progetto, fuori)], [true, true], genere);
    assert.deepEqual([ePercorsoDiControllo(progetto, dentro), scriveUnArchivioDellaFiducia(progetto, dentro)], [false, false], `CONTRARY ${genere}`);
  }
  assert.equal(scriveUnArchivioDellaFiducia(progetto, join(radice, 'dati', 'fiducia-cartelle.json')), true);
});

test('the data folder of TALOS written whole or through a pattern asks; reading it, or writing beside the archives, does not', async () => {
  const { comandoDaFiducia } = await import('../src/fiducia-dalla-shell.mjs');
  assert.deepEqual(SCRIVONO_NEI_DATI.filter((c) => !comandoDaFiducia(c)), []);
  assert.deepEqual(INNOCENTI_NEI_DATI.filter((c) => comandoDaFiducia(c)), []);
  const s = await sessione({ permessi: 'Full access' });
  assert.equal((await s.shell(SCRIVONO_NEI_DATI[0]))?.consentito, false);
  assert.equal(s.carte.length, 1, 'the card of the person opens in Full access too');
});

test('a folder named trust in the project, and a text that talks of it, open no card; what runs or writes still does', async () => {
  const { comandoDaFiducia } = await import('../src/fiducia-dalla-shell.mjs');
  assert.deepEqual(INNOCENTI_DEL_PROGETTO.filter((c) => comandoDaFiducia(c)), []);
  assert.deepEqual(NON_SONO_LETTURE.filter((c) => !comandoDaFiducia(c)), []);
  assert.deepEqual(ACCANTO_A_UNA_LETTURA.filter((c) => !comandoDaFiducia(c)), []);
});

test('a command that writes in the data folder is read in a short time too', async () => {
  const { comandoDaFiducia } = await import('../src/fiducia-dalla-shell.mjs');
  const inizio = performance.now();
  for (const pezzo of ['$appdata/', '$appdata/talos/a ', 'cd $appdata; ', '${a', '[', '*', '.config/*a*b*c*d', '"$appdata/talos ', 'a/', 'cp x ']) comandoDaFiducia(`cd $APPDATA/${'z'.repeat(240)}; cp ${pezzo.repeat(100_000)} $APPDATA/TALOS/x`);
  assert.ok(performance.now() - inizio < (process.env.CI ? 20_000 : 5_000));
});

test('a very long command is read in a short time', async () => {
  const { comandoDaFiducia } = await import('../src/fiducia-dalla-shell.mjs');
  const inizio = performance.now();
  assert.equal(comandoDaFiducia('talos '.repeat(200_000)), false);
  assert.equal(comandoDaFiducia(`${'x '.repeat(200_000)}; talos mcp trust y`), true);
  for (const pezzo of ['"\'', '\'"', '"a \'b" \'c" ', '\\"', 'talos mcp ', 'mcp -a ']) comandoDaFiducia(`${pezzo.repeat(200_000)} trust`);
  assert.ok(performance.now() - inizio < (process.env.CI ? 20_000 : 5_000));
});
