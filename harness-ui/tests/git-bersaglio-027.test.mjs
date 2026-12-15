/*
 * ⛔⛔ Git che colpisce un altro deposito (cura 0.2.7, giudice v3208; buco trovato dalla CLI). Regola dell'owner (04/12, v3185): una lettura di
 *   git che la configurazione fa eseguire chiede in ogni livello, Accesso pieno compreso. Prima il nucleo leggeva la configurazione della
 *   cartella della chat, non quella del deposito che il comando colpisce: `git -C . status`, `git -C ../altro status`, `--git-dir/--work-tree`,
 *   `GIT_DIR=…`, `GIT_CONFIG_*`, `-c core.fsmonitor=…` e un alias locale passavano da soli in Accesso pieno (sonda: file segnale creato).
 *   Ora il bersaglio lo risolve git stesso con le opzioni e l'ambiente della riga; un bersaglio che il testo non dice chiede.
 *   In più: `vuotaComandiEsatti`, il metodo per la CLI che toglie i «sempre per questo comando esatto» (nota 2 di v3208).
 * ⛔⛔ VIA B (giudice v3217, terzo giro ROSSO): `-C`, `--git-dir`, `--work-tree`, `--bare`, `GIT_DIR`/`GIT_WORK_TREE` e i `cd` tornano fuori dalle
 *   letture come su 7165b06c4; qui restano la riga che nomina il programma (`-c`, `GIT_CONFIG_*`), gli alias e la cartella della chat. La prova
 *   cella per cella contro la base sta in git-bersaglio-027-viab.
 * ⛔ NESSUNA PROVA ESEGUE IL COMANDO DEL MODELLO: git si lancia solo per creare i depositi di prova; il cancello legge la configurazione.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura, vuotaComandiEsatti } from '../src/kernel/talosHarness.mjs';
import { invocazioniDiGitInLettura, soloLetture } from '../src/kernel/scritture-della-shell.mjs';
import { chiaviEseguibiliDelBersaglio } from '../src/kernel/git-sicuro.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const PROGRAMMA = 'echo hi > ../fuori.txt';

/* due depositi fratelli: `pulita` (nessuna chiave) e `fsm` (core.fsmonitor e un alias locale) */
function depositi(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-bersaglio-')));
  mkdirSync(join(r, 'casa'), { recursive: true });
  const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: join(r, 'casa'), USERPROFILE: join(r, 'casa') });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  const crea = (nome, chiavi) => {
    const d = join(r, nome);
    mkdirSync(join(d, 'src'), { recursive: true });
    const git = (...a) => { const e = spawnSync('git', a, { cwd: d, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')}: ${e.stderr}`); };
    git('init', '-q', '.');
    for (const [k, v] of chiavi) git('config', k, v);
    writeFileSync(join(d, 'a.txt'), 'x');
    return d;
  };
  return { r, pulita: crea('pulita', [['user.name', 'prova']]), fsm: crea('fsm', [['core.fsmonitor', PROGRAMMA], ['alias.st', 'status']]) };
}

async function cancello(azione, opzioni) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return false; }, consensiSessione: {}, ...opzioni });
  return { esito, domande };
}

const LIVELLI = [['accesso-pieno', undefined], ['accesso-pieno', { shell: 'sempre' }], ['su-richiesta', undefined], ['su-richiesta', { shell: 'sempre' }], ['scrittura-progetto', { shell: 'sempre' }]];

test('GB027-01 la riga che nomina il programma, l\'alias e il git della cartella con fsmonitor chiedono la carta di git in ogni livello; senza nessuno davanti, no col perché', async (t) => {
  const { pulita, fsm } = depositi(t);
  const assoluta = fsm.replace(/\\/gu, '/');
  /* VIA B (giudice v3217): le forme che portano git in un ALTRO deposito tornano fuori dalle letture, come su 7165b06c4 (la prova dei livelli
     git-bersaglio-027-viab le confronta cella per cella con la base): il lettore non le dà al cancello di git */
  for (const comando of ['git -C . status', 'git -C ../fsm status', 'git -C .. -C fsm status', `git -C ${assoluta} status --short`,
    'git --git-dir=../fsm/.git --work-tree=../fsm status', `git --git-dir ${assoluta}/.git --work-tree ${assoluta} status`, 'git --bare status',
    'GIT_DIR=../fsm/.git GIT_WORK_TREE=../fsm git status', '(git -C ../fsm status)', 'git --no-pager -C ../fsm log --oneline -3', 'git -C ../fsm diff && git status',
    'cd ../fsm && git status', 'cd .. && cd fsm && git status --short', 'Set-Location ../fsm; git log --oneline -1', '(cd ../pulita); git status']) {
    assert.equal(invocazioniDiGitInLettura(comando), null, comando);
  }
  const FORME = [
    [pulita, `git -c core.fsmonitor="${PROGRAMMA}" status`], [pulita, 'git --exec-path=../bin status'],
    [pulita, `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=x git status`],
    [fsm, 'git st'], [fsm, 'git status > NUL'], [fsm, 'git status 2>NUL'], [fsm, 'git status'], [fsm, 'git --no-pager log -n1'],
  ];
  for (const [cartella, comando] of FORME) {
    for (const [livelloAccesso, permessiPerAttrezzo] of LIVELLI) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella, permessiPerAttrezzo });
      assert.deepEqual([esito.consentito, domande.length, domande[0]?.gitEsegue], [false, 1, true], `${livelloAccesso} ${permessiPerAttrezzo?.shell}: ${comando}`);
    }
    const senza = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso: 'accesso-pieno', cartella });
    assert.equal(senza.consentito, false, comando);
    assert.match(senza.motivo, /git settings of this folder/u, comando);
  }
});

test('GB027-02 via B: -C, --git-dir, --work-tree e le globali di git non fanno della riga una lettura, come su 7165b06c4; in Accesso pieno un bersaglio pulito passa', async (t) => {
  const { pulita, fsm } = depositi(t);
  for (const comando of ['git -C src status --short', 'git --git-dir=.git log --oneline -1', 'git --no-pager -C src diff', 'git -P log -n1', 'git --work-tree=../fsm status', 'git --no-pager log', 'git -c color.ui=never log', 'git -C', 'git --git-dir', 'git -C src commit -m x', 'git -C * status']) {
    assert.equal(soloLetture(comando), false, comando);
  }
  for (const comando of ['git -C src status --short', 'git --git-dir=.git log --oneline -1', 'git -P log -n1', 'git --work-tree=../fsm status']) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'accesso-pieno', cartella: pulita });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
  /* il deposito con fsmonitor visto da fuori: `-C ../pulita` non è una lettura e in Accesso pieno passa, come su 7165b06c4 */
  const { esito, domande } = await cancello({ tipo: 'shell', comando: 'git -C ../pulita status' }, { livelloAccesso: 'accesso-pieno', cartella: fsm });
  assert.deepEqual([esito.consentito, domande.length], [true, 0]);
  for (const comando of ['git status', 'git log -n1', 'sed -n 1p a.txt', 'head -n 5 a.txt', 'grep -n x a.txt', 'cat a.txt']) assert.equal(soloLetture(comando), true, comando);
  assert.equal(soloLetture('sort -o x a.txt'), false);
});

test('GB027-09 cd verso cartelle pulite non chiede in Accesso pieno; un cd che il testo non dice chiede', async (t) => {
  const { pulita } = depositi(t);
  for (const comando of ['cd src && git status', 'cd .. && git -C pulita log -n1', 'cd ~ && git status', 'cd src; cd ..; git diff']) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'accesso-pieno', cartella: pulita });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
  /* via B (giudice v3217): ogni cd nella riga la porta fuori dal cancello di git, come su 7165b06c4 (`comandoCheSoloLegge`); il nucleo non
     apre il deposito dove il cd porta (mutante M20 del terzo revisore: anche il cd senza cartella) */
  for (const comando of ['cd $X && git status', 'cd - && git status', 'cd %X% & git status', 'cd ~altro && git status', 'cd ~/fsmc && git status', 'cd && git status',
    'cd a && cd b && git status', 'chdir a && git status', 'pushd a && git status && popd', 'Push-Location a; git log -n1; Pop-Location', 'cd..\\x && git status', 'cd a && npm test && git status']) {
    assert.equal(invocazioniDiGitInLettura(comando), null, comando);
  }
});

test('GB027-08 la riga che spegne non chiede: -c core.fsmonitor=false (la cura di TALOS), fsmonitor booleano, pager vuoto', async (t) => {
  const { r, fsm } = depositi(t);
  const vero = join(r, 'vero');
  mkdirSync(vero);
  for (const a of [['init', '-q', '.'], ['config', 'core.fsmonitor', 'true'], ['config', 'core.pager', '']]) assert.equal(spawnSync('git', a, { cwd: vero, windowsHide: true }).status, 0);
  for (const [cartella, comando] of [[fsm, 'git -c core.fsmonitor=false --no-optional-locks status'], [fsm, 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false git status'], [vero, 'git --no-pager status'], [vero, 'git -C . log -n1']]) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'accesso-pieno', cartella });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
  /* via B, il pavimento di 7165b06c4: dove la base chiedeva (`git status` con `core.fsmonitor=true` o `core.pager=` nel deposito) si chiede ancora */
  const { domande: pavimento } = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'accesso-pieno', cartella: vero });
  assert.deepEqual([pavimento.length, pavimento[0]?.gitEsegue], [1, true]);
  /* la riga che accende vince sul deposito che spegne */
  const { domande } = await cancello({ tipo: 'shell', comando: `git -c core.pager="${PROGRAMMA}" log -n1` }, { livelloAccesso: 'accesso-pieno', cartella: vero });
  assert.deepEqual([domande.length, domande[0]?.gitEsegue], [1, true]);
});

test('GB027-03 il lettore: opzioni da rigiocare, ambiente, bersaglio ignoto, alias; null quando il testo non è fatto di letture', () => {
  /* via B: restano da rigiocare solo le `-c` e le `GIT_CONFIG_*` della riga; `storia` per le letture che non toccano i file dell'albero */
  assert.deepEqual(invocazioniDiGitInLettura('git -c x.y=1 --no-pager -p --namespace n status'), [{ opzioni: ['-c', 'x.y=1'], ambiente: {}, ignoto: false }]);
  assert.deepEqual(invocazioniDiGitInLettura('GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=k GIT_CONFIG_VALUE_0=v LANG=C git log -n1'),
    [{ opzioni: [], ambiente: { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'k', GIT_CONFIG_VALUE_0: 'v' }, ignoto: false, storia: true }]);
  for (const comando of ['git --exec-path=x status', 'git --config-env=core.pager=E log', 'HOME=x git status', 'PAGER=less git log', 'GIT_EXTERNAL_DIFF=x git diff', 'GIT_CONFIG_PARAMETERS=x git status', 'GIT_CONFIG_COUNT=$N git status', 'git -c core.pager=$P log']) {
    assert.equal(invocazioniDiGitInLettura(comando)?.[0]?.ignoto, true, comando);
  }
  for (const comando of ['PAGER=cat git log', 'GIT_PAGER= git log', 'git --exec-path status', 'TERM=dumb git status']) assert.equal(invocazioniDiGitInLettura(comando)?.[0]?.ignoto, false, comando);
  assert.equal(invocazioniDiGitInLettura('git st -s')?.[0]?.alias, 'st');
  assert.equal(invocazioniDiGitInLettura('cat a.txt && git lg')?.[0]?.alias, 'lg');
  for (const [comando, storia] of [['git show HEAD', true], ['git shortlog -s', true], ['git rev-parse HEAD', true], ['git status', undefined], ['git diff', undefined], ['git blame a.txt', undefined], ['git grep x', undefined], ['git describe --dirty', undefined], ['git ls-files', undefined], ['git lg', undefined]]) {
    assert.equal(invocazioniDiGitInLettura(comando)?.[0]?.storia, storia, comando);
  }
  /* via B: le forme che portano git altrove (e quelle che non leggono) non vanno al cancello di git */
  for (const comando of ['git commit -m x', 'GIT_DIR=x git commit', 'git -C x status && npm test', 'git --version', 'git -C', 'cat a.txt', 'X=1 cat a.txt', 'git status <<EOF',
    'git -C a -C b --git-dir=g --work-tree w --bare -c x.y=1 status', 'git -C $R status', 'git -C %R% status', 'GIT_DIR=$X git status', 'GIT_DIR=g git log -n1', 'GIT_WORK_TREE=w git status',
    'git --git-dir=g status', 'git --work-tree=w status', 'git --bare log', 'cat a.txt && git -C x lg', 'git -C x status &', 'git -c a=b -C x status']) {
    assert.equal(invocazioniDiGitInLettura(comando), null, comando);
  }
  /* giro 2 (GIALLO del revisore): un git in sottofondo e un git con l'uscita in un file si guardano come gli altri (git-bersaglio-027-giro2) */
  for (const comando of ['git status > out.txt', 'git status &']) assert.notEqual(invocazioniDiGitInLettura(comando), null, comando);
});

test('GB027-04 le chiavi del bersaglio: git rigioca opzioni e ambiente della riga, conta il valore effettivo di local, worktree e command', async () => {
  const chiamate = [];
  const eseguiGit = async (argomenti, cartella, ambiente) => {
    chiamate.push({ argomenti, cartella, ambiente });
    return ['global', 'core.pager\nless', 'local', 'core.fsmonitor\nP', 'command', 'diff.external\nP', 'worktree', 'core.fsmonitor\nQ', 'system', 'filter.lfs.process\nP', 'command', 'alias.st\nstatus'].join('\0') + '\0';
  };
  const chiavi = await chiaviEseguibiliDelBersaglio('C:/x', { opzioni: ['-C', 'a'], ambiente: { GIT_DIR: 'g' }, conAlias: true, eseguiGit });
  assert.deepEqual(chiavi, ['core.fsmonitor', 'diff.external', 'alias.st']);
  /* il valore effettivo è l'ultimo: la riga che spegne vince sul deposito; booleani e vuoto non nominano un programma */
  const spente = async (...righe) => chiaviEseguibiliDelBersaglio('C:/x', { eseguiGit: async () => `${righe.join('\0')}\0` });
  assert.deepEqual(await spente('local', 'core.fsmonitor\nP', 'command', 'core.fsmonitor\nfalse'), []);
  assert.deepEqual(await spente('local', 'core.fsmonitor\ntrue', 'local', 'core.pager\n', 'local', 'diff.external\n'), []);
  assert.deepEqual(await spente('local', 'core.fsmonitor\nfalse', 'command', 'core.fsmonitor\n./P'), ['core.fsmonitor']);
  assert.deepEqual(await spente('command', 'core.pager\nfalse', 'local', 'diff.external'), ['core.pager', 'diff.external'], '«false» è un programma per il pager; senza valore conta');
  assert.deepEqual(await spente('system', 'diff.external\nP', 'global', 'core.pager\nP'), [], 'le chiavi della persona restano sue');
  /* via B: `core.fsmonitor` è booleano solo scritto esatto, come lo legge git (`"true "` lo prova a lanciare) */
  for (const v of ['true ', ' false', ' true']) assert.deepEqual(await spente('local', `core.fsmonitor\n${v}`), ['core.fsmonitor'], JSON.stringify(v));
  assert.deepEqual(chiamate[0].argomenti.slice(0, 3), ['-C', 'a', 'config']);
  assert.match(chiamate[0].argomenti.at(-1), /\|\^alias\\\.\.\+\$$/u);
  assert.deepEqual([chiamate[0].cartella, chiamate[0].ambiente], ['C:/x', { GIT_DIR: 'g' }]);
  assert.deepEqual(await chiaviEseguibiliDelBersaglio('C:/x', { eseguiGit }), ['core.fsmonitor', 'diff.external', 'alias.st']);
  assert.doesNotMatch(chiamate[1].argomenti.at(-1), /alias/u, 'senza alias lo schema non li chiede');
  assert.deepEqual(chiamate[1].argomenti.slice(0, 1), ['config']);
  assert.equal(await chiaviEseguibiliDelBersaglio('C:/x', { eseguiGit: async () => null }), null);
  assert.deepEqual(await chiaviEseguibiliDelBersaglio('', { eseguiGit }), []);
});

test('GB027-05 rumore (decisione 375): 20 comandi git normali in un deposito senza chiavi, nessuna carta di git e nessuna carta in più in Accesso pieno', async (t) => {
  const { pulita } = depositi(t);
  const NORMALI = [
    'git status', 'git add src/app.js', 'git commit -m "fix: typo"', 'git push', 'git push -u origin feature',
    'git pull --rebase', 'git fetch origin', 'git rebase main', 'git rebase --continue', 'git checkout -b feature',
    'git switch main', 'git merge feature', 'git stash', 'git stash pop', 'git log --oneline -10',
    'git diff HEAD~1', 'git branch -d old', 'git tag v1.0.0', 'git -C src status --short', 'git --no-pager log --oneline -3',
  ];
  for (const [livelloAccesso, permessiPerAttrezzo] of [['accesso-pieno', undefined], ['scrittura-progetto', undefined], ['scrittura-progetto', { shell: 'sempre' }], ['su-richiesta', { shell: 'sempre' }]]) {
    const carte = [];
    for (const comando of NORMALI) {
      const { domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: pulita, permessiPerAttrezzo });
      assert.equal(domande.some((d) => d.gitEsegue), false, `${livelloAccesso}: ${comando}`);
      carte.push(...domande.map(() => comando));
    }
    if (!permessiPerAttrezzo) assert.deepEqual(carte, [], livelloAccesso);
    else assert.equal(carte.length, 17, `${livelloAccesso}+sempre: 17 carte come su 7165b06c4 (via B: -C e --no-pager tornano «non letture»)`);
  }
});

test('GB027-06 vuotaComandiEsatti: tutte senza filtro, solo quelle che combaciano col filtro, sul posto; un filtro che lancia toglie la riga', () => {
  const elenco = ['C:/p\nnpm test', 'C:/p\ngit push', 'C:/q\nnpm test'];
  const consensi = { comandiEsatti: elenco };
  const viste = [];
  assert.equal(vuotaComandiEsatti(consensi, (comando, cartella) => { viste.push([comando, cartella]); return comando === 'npm test' && cartella === 'C:/p'; }), 1);
  assert.deepEqual(viste, [['npm test', 'C:/p'], ['git push', 'C:/p'], ['npm test', 'C:/q']]);
  assert.equal(consensi.comandiEsatti, elenco, 'lo stesso elenco, svuotato sul posto');
  assert.deepEqual(elenco, ['C:/p\ngit push', 'C:/q\nnpm test']);
  assert.equal(vuotaComandiEsatti(consensi, (comando) => { if (comando === 'git push') throw new Error('x'); return false; }), 1);
  assert.deepEqual(elenco, ['C:/q\nnpm test']);
  assert.equal(vuotaComandiEsatti(consensi, () => 'sì'), 0, 'solo true toglie');
  assert.equal(vuotaComandiEsatti(consensi), 1);
  assert.deepEqual(elenco, []);
  for (const vuoto of [undefined, null, {}, { comandiEsatti: [] }, { comandiEsatti: 'x' }]) assert.equal(vuotaComandiEsatti(vuoto), 0);
});

test('GB027-07 la riga vuotata torna a chiedere: dopo vuotaComandiEsatti il «sempre per questo comando» non vale più', async (t) => {
  const { pulita } = depositi(t);
  const consensiSessione = { comandiEsatti: [`${pulita}\nnpm test`] };
  const opzioni = { livelloAccesso: 'scrittura-progetto', cartella: pulita, permessiPerAttrezzo: { shell: 'sempre' }, consensiSessione };
  assert.deepEqual([(await cancello({ tipo: 'shell', comando: 'npm test' }, opzioni)).domande.length], [0]);
  vuotaComandiEsatti(consensiSessione, (comando) => comando.startsWith('npm'));
  assert.deepEqual([(await cancello({ tipo: 'shell', comando: 'npm test' }, opzioni)).domande.length], [1]);
});
