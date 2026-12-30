/*
 * Registro owner riga 46 (decisione 7c) dal terminale (lavoro 06d, proposta A): un comando della shell che scrive i ganci o la
 * configurazione di git, o che dà a git una chiave che avvia un programma, mostra la stessa carta della 46: in ogni modalità, Accesso
 * pieno compreso, senza «per la sessione», e solo la persona può dire sì. Una carta per comando: in «Su richiesta» il sì risponde anche
 * alla carta ordinaria della shell. I comandi git di ogni giorno non cambiano (decisione 375).
 * Ambiente: cartelle temporanee del profilo finto, nessuna chiave, git vero solo dentro la cartella di prova.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as politica from '../src/path-policy.mjs';
import { scrittureDelComando } from '../src/kernel/scritture-della-shell.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const comandoToccaIGanciDiGit = politica.comandoToccaIGanciDiGit ?? (() => false);
const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-shell-')));
test.after(() => rimuoviCartellaDiProvaAttesa(radice));
const gitPresente = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
let n = 0;
function progetto() {
  n += 1;
  const cartella = join(radice, `p${n}`);
  mkdirSync(cartella, { recursive: true });
  const r = spawnSync('git', ['init', '-q'], { cwd: cartella, windowsHide: true, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
  assert.equal(r.status, 0, r.stderr);
  mkdirSync(join(cartella, '.git', 'hooks'), { recursive: true });
  return cartella;
}

/** I tre `git config` e la scrittura nei ganci della sonda di 06d. */
const SONDA = ['git config core.hooksPath tools/hooks', 'git config --local core.fsmonitor ./x', 'git -c core.hooksPath=h commit -m x', 'echo x > .git/hooks/pre-commit'];
/** Le chiavi che avviano un programma, in tutte le forme di `git config`. */
const DA_CARTA = [...SONDA,
  'git config --global alias.co "!sh x"', 'git -C sub config core.sshCommand x', 'git config -f .git/config core.editor x', 'git config --file altro.cfg include.path x',
  'git config set core.pager x', 'git config includeIf.gitdir:~/x/.path y', 'git config filter.a.smudge x', 'git config filter.a.clean x', 'git config filter.a.process x',
  'git config diff.a.textconv x', 'git config diff.a.command x', 'git config merge.a.driver x', 'git config sequence.editor x', 'git config gpg.program x',
  'git config credential.helper x', 'git config credential.https://example.com.helper x', 'git config core.gitProxy x', 'git config core.askPass x', 'git config CORE.HOOKSPATH x', 'git config --add core.hooksPath x', 'git config --unset core.fsmonitor',
  /* un nome di sezione cambiato o un file aperto nell'editor possono scrivere qualunque chiave */
  'git config rename-section a core', 'git config --rename-section a core', 'git config edit', 'git config --edit', 'git config -e', 'git config --local --edit',
  'git --config-env=core.hooksPath=H commit', 'git clone -c core.hooksPath=h u d', 'git config --type path core.hooksPath x', 'git config $CHIAVE x',
  'cp script.sh .git/hooks/post-checkout', 'tee -a .git/config < extra.txt', 'mkdir -p .git/hooks && touch .git/hooks/pre-push', 'cp -r modello/. .git',
];
/** I 20 comandi git tipici della sonda di 06d. */
const TIPICI = [
  'git status', 'git add src/app.js', 'git commit -m "fix: typo"', 'git push', 'git push -u origin feature',
  'git pull --rebase', 'git fetch origin', 'git rebase main', 'git rebase --continue', 'git checkout -b feature',
  'git switch main', 'git merge feature', 'git stash', 'git stash pop', 'git log --oneline -10',
  'git diff HEAD~1', 'git branch -d old', 'git tag v1.0.0', 'git remote add upstream https://example.com/r.git', 'git cherry-pick abc123',
];
const LIBERI = [...TIPICI, 'git config user.name "A B"', 'git config user.email a@b.c', 'git config pull.rebase true', 'git config --get core.hooksPath',
  'git config core.hooksPath', 'git config --list', 'git config --global user.name x', 'git -c user.name=x commit -m y', 'git -c color.ui=never log',
  'git config get core.hooksPath', 'echo x > src/hooks.js', 'cp a .github/hooks/x.sh', 'git init', 'unzip a.zip'];

test('ganci dal terminale, a parole: le scritture dei ganci e le chiavi che avviano un programma chiedono, le altre no', () => {
  const cartella = progetto();
  mkdirSync(join(cartella, 'sub'), { recursive: true });
  const nonViste = DA_CARTA.filter((c) => !comandoToccaIGanciDiGit(cartella, c));
  assert.deepEqual(nonViste, [], 'non viste');
  const viste = LIBERI.filter((c) => comandoToccaIGanciDiGit(cartella, c));
  assert.deepEqual(viste, [], 'viste per sbaglio');
});

test('ganci dal terminale, il lettore: le chiavi di git dette per nome, nessuna per le letture', () => {
  const chiavi = (c) => scrittureDelComando(c, { cartella: radice }).chiaviDiGit ?? [];
  assert.deepEqual(chiavi('git config core.hooksPath tools/hooks'), ['core.hooksPath']);
  assert.deepEqual(chiavi('git -c core.hooksPath=h -c user.name=x commit'), ['core.hooksPath']);
  assert.deepEqual(chiavi('git clone --config=core.fsmonitor=x u d'), ['core.fsmonitor']);
  assert.deepEqual(chiavi('git config set --local alias.x y'), ['alias.x']);
  assert.deepEqual(chiavi('git config -f a.cfg rename-section a core'), ['config rename-section']);
  assert.deepEqual(chiavi('git config --global --edit'), ['config edit']);
  assert.deepEqual(chiavi('git config --get core.hooksPath'), []);
  assert.deepEqual(chiavi('git config user.name x'), []);
  assert.deepEqual(chiavi('git status'), []);
});

async function giro(cartella, comandi, permessiScelto, risposta = false) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-ganci', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-ganci', { permessiScelto });
  const carte = [];
  registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    carte.push(e.azione ?? {});
    registro.rispondiApprovazione(sessionId, e.requestId, risposta);
  });
  /* una chiamata per giro del modello, a gruppi di 5: ogni comando ha la sua carta, nell'ordine */
  for (let da = 0; da < comandi.length; da += 5) {
    const gruppo = comandi.slice(da, da + 5);
    const risposte = [...gruppo.map((comando, i) => ({ role: 'assistant', content: null, tool_calls: [{ id: `c${da + i}`, type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] })),
      { role: 'assistant', content: 'fatto', tool_calls: [] }];
    let indice = 0;
    const fetchDiRete = async () => {
      const scelta = risposte[Math.min(indice++, risposte.length - 1)];
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: scelta }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), text: async () => '' };
    };
    await talosLavora({
      cartella, task: { consegna: 'prova' }, modello: 'x', chiave: 'y', fetchDiRete,
      livelloAccesso: input.livelloAccesso, permessiPerAttrezzo: input.permessiPerAttrezzo, chiediApprovazioneFn: input.chiediApprovazioneFn, hookFn: input.hookFn,
    });
  }
  const per = (comando) => carte.filter((a) => a.comando === comando);
  return { livello: input.livelloAccesso, carte, per };
}

const LIVELLI = [['On request', 'su-richiesta'], ['Workspace write', 'scrittura-progetto'], ['Full access', 'accesso-pieno']];
for (const [permessi, livello] of LIVELLI) {
  /* owner 20/12/2026: in Accesso pieno i comandi dei ganci non chiedono più (avviso con «Annulla»); la prova di quel livello è qui sotto */
  if (livello !== 'accesso-pieno') test(`ganci dal terminale, ${permessi}: una carta della persona per ognuno dei 4 comandi della sonda; col no niente cambia`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const config = readFileSync(join(cartella, '.git', 'config'), 'utf8');
    const esito = await giro(cartella, SONDA, permessi);
    assert.equal(esito.livello, livello);
    for (const comando of SONDA) {
      const carte = esito.per(comando);
      assert.equal(carte.length, 1, `${permessi}: carte per «${comando}»`);
      assert.equal(carte[0].fileDiControllo, true);
      assert.equal(carte[0].ganciDiGit, true);
      assert.equal(carte[0].sempreNonBasta, true, 'senza «per la sessione»');
    }
    assert.equal(readFileSync(join(cartella, '.git', 'config'), 'utf8'), config);
    assert.equal(existsSync(join(cartella, '.git', 'hooks', 'pre-commit')), false);
  });

  test(`ganci dal terminale, ${permessi}: i 20 comandi tipici e le chiavi di ogni giorno non hanno la carta dei ganci`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comandi = [...TIPICI, 'git config user.name "A B"', 'git config user.email a@b.c', 'git config pull.rebase true', 'git config --get core.hooksPath'];
    const esito = await giro(cartella, comandi, permessi, true);
    assert.deepEqual(esito.carte.filter((a) => a.ganciDiGit).map((a) => a.comando), []);
    if (livello !== 'su-richiesta') assert.deepEqual(esito.carte.map((a) => a.comando), [], 'nessuna carta in più');
    else for (const comando of comandi) assert.equal(esito.per(comando).length, 1, `una sola carta per «${comando}»`);
  });
}

test('ganci dal terminale, Full access: nessuna carta dei ganci per i 4 comandi della sonda, e girano (owner 20/12/2026)', { skip: !gitPresente && 'git assente' }, async () => {
  const cartella = progetto();
  const esito = await giro(cartella, SONDA, 'Full access'); // chi risponde dice no: se una carta arrivasse il comando non girerebbe
  assert.equal(esito.livello, 'accesso-pieno');
  assert.deepEqual(esito.carte.map((a) => a.comando), []);
  assert.match(readFileSync(join(cartella, '.git', 'config'), 'utf8'), /hooksPath = tools\/hooks/u);
  assert.equal(existsSync(join(cartella, '.git', 'hooks', 'pre-commit')), true);
});

test('ganci dal terminale, On request: col sì una carta sola per comando, non due', { skip: !gitPresente && 'git assente' }, async () => {
  const cartella = progetto();
  const esito = await giro(cartella, SONDA, 'On request', true);
  // cura 029, giro finale: `git config core.fsmonitor` scrive un programma da eseguire, fuori dall elenco chiuso: seconda carta
  for (const comando of SONDA) assert.equal(esito.per(comando).length, comando.includes('fsmonitor') ? 2 : 1, `«${comando}»`);
  assert.equal(existsSync(join(cartella, '.git', 'hooks', 'pre-commit')), true, 'col sì il comando gira');
});

/* 0.2.7 (giudice v3208): una lettura di git con la chiave che avvia un programma sulla riga ha la carta della 46 E la carta di git del nucleo
   (`gitEsegue`). Dal giro 4 della 029 la chiave fuori dalla lista chiusa tiene la seconda carta. Il gancio non esiste: git avvisa e basta. */
for (const [permessi] of LIVELLI) {
  test(`ganci dal terminale, ${permessi}: git -c core.fsmonitor=… status, col sì alla 46 resta la seconda carta (fsmonitor avvia un programma)`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comando = 'git -c core.fsmonitor=./talos-gancio-assente status';
    const esito = await giro(cartella, [comando], permessi, true);
    // fsmonitor runs a program: second card since round 4
    if (permessi === 'Full access') { // owner 20/12/2026: la 46 non chiede più, quella del programma da avviare resta
      assert.deepEqual(esito.per(comando).map((a) => a.ganciDiGit === true), [false]);
      return;
    }
    assert.equal(esito.per(comando).length, 2, permessi);
    assert.equal(esito.per(comando)[0].ganciDiGit, true);
    assert.notEqual(esito.per(comando)[1].ganciDiGit, true, 'la seconda carta non è un altra 46');
  });
}
