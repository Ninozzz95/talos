/*
 * Cura 029, giro finale (buco vecchio, MEDIO): `git config <chiave> <valore>` scrive per sempre la stessa configurazione che `-c`
 * cambia per un comando solo. Col sì alla carta dei ganci di git (registro owner riga 46) passavano `core.fsmonitor`, `core.hooksPath`
 * fuori dal progetto, `core.pager`, `core.sshCommand` e `include.path` con una carta sola. Ora la chiave passa lo stesso elenco chiuso
 * di `-c`; la sola lettura resta a una carta; `--file`, `--edit`, `--global` e `--system` tengono sempre la seconda carta.
 * Ambiente: cartelle temporanee, nessuna chiave, git vero solo dentro la cartella di prova. I programmi sono assenti, i percorsi
 * esterni puntano alla cartella di prova; col no alla seconda carta niente gira.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-029-fin-')));
test.after(() => rimuoviCartellaDiProvaAttesa(radice));
const gitPresente = spawnSync('git', ['--version'], { windowsHide: true }).status === 0;
const fuori = join(radice, 'fuori').replaceAll('\\', '/');
mkdirSync(fuori, { recursive: true });
writeFileSync(join(fuori, 'tieni.txt'), 'x');
let n = 0;
function progetto() {
  n += 1;
  const cartella = join(radice, `p${n}`);
  mkdirSync(cartella, { recursive: true });
  const r = spawnSync('git', ['init', '-q'], { cwd: cartella, windowsHide: true, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });
  assert.equal(r.status, 0, r.stderr);
  mkdirSync(join(cartella, '.git', 'hooks'), { recursive: true });
  writeFileSync(join(cartella, 'README.md'), 'leggimi\n');
  return cartella;
}

/** `risposta`: un booleano per ogni carta, o una funzione della carta. */
async function giro(cartella, comandi, permessiScelto, risposta) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-ganci-029-fin', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-ganci-029-fin', { permessiScelto });
  const carte = [];
  registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    const azione = e.azione ?? {};
    carte.push(azione);
    registro.rispondiApprovazione(sessionId, e.requestId, typeof risposta === 'function' ? risposta(azione) : risposta);
  });
  const risposte = [...comandi.map((comando, i) => ({ role: 'assistant', content: null, tool_calls: [{ id: `c${i}`, type: 'function', function: { name: 'shell', arguments: JSON.stringify({ comando }) } }] })),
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
  return { carte, per: (comando) => carte.filter((a) => a.comando === comando) };
}

const ASSENTE = 'talos-assente-029-fin';
const sì46 = (azione) => azione.ganciDiGit === true;

/* Il buco: una chiave fuori elenco scritta con `git config` tiene la seconda carta; `--file`, `--edit`, `--global`, `--system` sempre. */
const BUCHI = [
  `git config core.fsmonitor ${ASSENTE} && git status`,
  `git config core.hooksPath ${fuori}`,
  'git config core.pager sh && git log',
  `git config core.sshCommand ${ASSENTE}`,
  `git config include.path ${fuori}/c`,
  `git config --add core.pager ${ASSENTE}`,
  `git config --replace-all core.pager ${ASSENTE}`,
  `git config --worktree core.fsmonitor ${ASSENTE}`,
  `git config Core.Pager ${ASSENTE}`,
  `git config --file ${fuori}/c user.name a`,
  `git config --fil=${fuori}/c user.name a`,
  `git config -f ${fuori}/c user.name a`,
  'git config -e',
  'git config --edit',
  'git config --global user.name a',
  'git config --system user.name a',
  'git config --glob user.name a',
];
for (const [i, comando] of BUCHI.entries()) {
  test(`029 finale buco ${i + 1}, On request: «${comando.slice(0, 80)}», il sì alla 46 non copre la seconda carta`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', sì46);
    const carte = esito.per(comando);
    assert.ok(carte.length >= 1, 'almeno una carta');
    assert.ok(carte.some((c) => c.ganciDiGit !== true), `la seconda carta resta (carte: ${carte.length}, ${JSON.stringify(carte.map((c) => c.ganciDiGit))})`);
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true);
  });
}

/* I casi onesti restano a una carta sola. `.githooks` è dentro il progetto: l elenco chiuso la ammette. */
for (const comando of [
  'git config user.name a',
  'git config --get core.hooksPath',
  'git config -l',
  'git config --list',
  'git config --get-regexp core',
  'git config core.hooksPath .githooks',
  'git config --local user.email a',
  'git config --unset commit.gpgsign',
]) {
  test(`029 finale onesto, On request: «${comando}», col sì una carta sola`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const esito = await giro(cartella, [comando], 'On request', true);
    const carte = esito.per(comando);
    assert.equal(carte.length, 1, `una carta sola (carte: ${carte.length}, ${JSON.stringify(carte.map((c) => c.ganciDiGit))})`);
    if (comando.includes('hooksPath .githooks')) assert.equal(carte[0].ganciDiGit, true, 'la carta è quella della 46'); // le altre: una carta generica
  });
}
