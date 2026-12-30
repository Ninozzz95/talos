/*
 * Cura 029 (regola 0.2.4 B3, un comando una carta): dopo il sì alla carta dei ganci di git (registro owner riga 46) lo STESSO comando
 * non mostra una seconda carta quando questa è solo la carta critica generica «troppo-complesso» del pavimento (riga 196, 94eec37c9),
 * come già vale per `gitEsegue`. Una carta critica con un'altra ragione (una cancellazione vera, una scrittura fuori dal progetto)
 * arriva ancora alla persona; col no niente gira.
 * Ambiente: cartelle temporanee, nessuna chiave, git vero solo dentro la cartella di prova.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const radice = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-ganci-029-')));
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
function fuoriDalProgetto() {
  n += 1;
  const fuori = join(radice, `fuori${n}`);
  mkdirSync(fuori, { recursive: true });
  writeFileSync(join(fuori, 'tieni.txt'), 'x');
  return fuori;
}

/** `risposta`: un booleano per ogni carta, o una funzione della carta. */
async function giro(cartella, comandi, permessiScelto, risposta) {
  let input = null;
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella, comandoProva: null, task: { id: 'task-ganci-029', consegna: 'prova' } }),
    caricaHooksFn: async () => ({ hooks: [] }),
    avviaSessioneFn: (i) => { input = i; i.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' }); return new Promise(() => {}); },
  });
  const { sessionId } = registro.avvia('task-ganci-029', { permessiScelto });
  const carte = [];
  registro.iscriviti(sessionId, (e) => {
    if (e.type !== 'ApprovalRequested') return;
    const azione = e.azione ?? {};
    carte.push(azione);
    if (process.env.GANCI_029_CHIAVI) console.log('carta', JSON.stringify(Object.keys(azione)), JSON.stringify(azione.cancellazioneCritica ?? null), JSON.stringify(azione.fuoriDalProgetto ?? null));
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
  return { livello: input.livelloAccesso, carte, per: (comando) => carte.filter((a) => a.comando === comando) };
}

const LIVELLI = [['On request', 'su-richiesta'], ['Workspace write', 'scrittura-progetto'], ['Full access', 'accesso-pieno']];
const hooksPath = (cartella) => spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], { cwd: cartella, windowsHide: true, encoding: 'utf8' }).stdout.trim();

/* 1. Il caso curato: col sì alla carta della 46 una carta sola, e il comando gira. */
test('029, On request: git config core.hooksPath, col sì una carta sola (la 46 vale anche per la critica «troppo-complesso») e il comando gira', { skip: !gitPresente && 'git assente' }, async () => {
  const cartella = progetto();
  const comando = 'git config core.hooksPath tools/hooks';
  const esito = await giro(cartella, [comando], 'On request', true);
  assert.equal(esito.livello, 'su-richiesta');
  assert.equal(esito.per(comando).length, 1, 'una carta sola');
  assert.equal(esito.per(comando)[0].ganciDiGit, true, 'la carta è quella della 46');
  assert.equal(hooksPath(cartella), 'tools/hooks', 'col sì il comando gira');
});

for (const [permessi, livello] of LIVELLI) {
  test(`029, ${permessi}: git -c core.fsmonitor=… status, col sì alla 46 resta la seconda carta, quella critica del pavimento`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const comando = 'git -c core.fsmonitor=./talos-gancio-assente status';
    const esito = await giro(cartella, [comando], permessi, true);
    assert.equal(esito.livello, livello);
    if (livello === 'accesso-pieno') { // owner 20/12/2026: la 46 non chiede più in Accesso pieno, la critica del pavimento resta
      assert.deepEqual(esito.per(comando).map((a) => [a.ganciDiGit === true, Boolean(a.cancellazioneCritica)]), [[false, true]]);
      return;
    }
    // fsmonitor runs a program: second card since round 4
    assert.equal(esito.per(comando).length, 2, permessi);
    assert.equal(esito.per(comando)[0].ganciDiGit, true);
    assert.notEqual(esito.per(comando)[1].ganciDiGit, true, 'la seconda carta non è un altra 46');
    assert.equal(esito.carte.filter((a) => a.cancellazioneCritica).length, 1, 'la seconda carta è quella critica del pavimento');
  });
}

/* 2. Lo stesso comando dei ganci che cancella anche fuori dal progetto: la seconda carta (con la sua ragione vera) resta. */
for (const [permessi] of LIVELLI.slice(0, 2)) {
  test(`029, ${permessi}: ganci + cancellazione fuori dal progetto, il sì alla 46 non basta: una seconda carta con la ragione vera; col no a quella niente gira`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const fuori = fuoriDalProgetto();
    const comando = `git config core.hooksPath tools/hooks && rm -rf "${fuori.replaceAll('\\', '/')}"`;
    const esito = await giro(cartella, [comando], permessi, (azione) => azione.ganciDiGit === true);
    const carte = esito.per(comando);
    assert.ok(carte.length >= 2, `${permessi}: carte ${carte.length}`);
    assert.equal(carte[0].ganciDiGit, true);
    /* il pavimento (riga 196, 365ae73e8) chiede sulla scrittura fuori con la carta critica: anche la generica qui NON si copre col sì della 46 */
    const seconda = carte[1];
    assert.equal(seconda.ganciDiGit, undefined, 'la seconda è una carta del nucleo');
    assert.ok(Boolean(seconda.fuoriDalProgetto) || Boolean(seconda.cancellazioneCritica), `la seconda carta è critica o «fuori»: ${JSON.stringify(Object.keys(seconda))}`);
    assert.equal(existsSync(join(fuori, 'tieni.txt')), true, 'niente cancellato');
    assert.equal(hooksPath(cartella), '', 'niente scritto');
  });
}

/* In Accesso pieno (owner 20/12/2026: niente carta della 46, quella critica resta) la stessa coppia è solo VALUTATA, mai eseguita:
   «GIT-SHELL comando misto con una cancellazione critica» in accesso-pieno-senza-carta-git.test.mjs. */
for (const [permessi] of LIVELLI.slice(0, 2)) {
  test(`029, ${permessi}: ganci + cancellazione della cartella del progetto, la carta critica specifica arriva ancora; col no niente gira`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    writeFileSync(join(cartella, 'tieni.txt'), 'x');
    const comando = `git config core.hooksPath tools/hooks && rm -rf "${cartella.replaceAll('\\', '/')}"`;
    const esito = await giro(cartella, [comando], permessi, (azione) => azione.ganciDiGit === true);
    const carte = esito.per(comando);
    /* il pavimento può rifiutarlo prima di ogni carta; se la carta della 46 arriva e ha il sì, la critica specifica deve seguire */
    if (carte.some((a) => a.ganciDiGit)) {
      assert.ok(carte.length >= 2, `${permessi}: carte ${carte.length}`);
      assert.ok(carte.slice(1).some((a) => a.cancellazioneCritica && a.cancellazioneCritica.perche !== 'troppo-complesso'), JSON.stringify(carte.map((a) => Object.keys(a))));
    }
    assert.equal(existsSync(join(cartella, 'tieni.txt')), true, 'niente cancellato');
    assert.equal(hooksPath(cartella), '', 'niente scritto');
  });
}

test('029, On request: ganci + una cancellazione dentro il progetto, il sì alla 46 non copre la carta che segue; col no a quella niente gira', { skip: !gitPresente && 'git assente' }, async () => {
  const cartella = progetto();
  mkdirSync(join(cartella, 'sub'), { recursive: true });
  writeFileSync(join(cartella, 'sub', 'tieni.txt'), 'x');
  const comando = 'git config core.hooksPath tools/hooks && rm -rf sub';
  const esito = await giro(cartella, [comando], 'On request', (azione) => azione.ganciDiGit === true);
  const carte = esito.per(comando);
  assert.ok(carte.length >= 2, `carte ${carte.length}`);
  assert.equal(carte[0].ganciDiGit, true);
  assert.equal(existsSync(join(cartella, 'sub', 'tieni.txt')), true, 'niente cancellato');
  assert.equal(hooksPath(cartella), '', 'niente scritto');
});

for (const [permessi] of LIVELLI.slice(0, 2)) {
  test(`029, ${permessi}: ganci + una scrittura fuori dal progetto, il sì alla 46 non copre la carta che segue; col no a quella niente gira`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const fuori = fuoriDalProgetto();
    const comando = `git config core.hooksPath tools/hooks && echo x > "${fuori.replaceAll('\\', '/')}/nuovo.txt"`;
    const esito = await giro(cartella, [comando], permessi, (azione) => azione.ganciDiGit === true);
    const carte = esito.per(comando);
    assert.ok(carte.length >= 2, `${permessi}: carte ${carte.length}`);
    assert.equal(carte[0].ganciDiGit, true);
    assert.equal(existsSync(join(fuori, 'nuovo.txt')), false, 'niente scritto fuori');
    assert.equal(hooksPath(cartella), '', 'niente scritto');
  });
}

/* 3. Il no: una carta sola e niente gira. In Accesso pieno la 46 non chiede più (owner 20/12/2026): accesso-pieno-senza-carta-git.test.mjs. */
for (const [permessi] of LIVELLI.slice(0, 2)) {
  test(`029, ${permessi}: col no alla carta della 46 niente gira e nessuna seconda carta`, { skip: !gitPresente && 'git assente' }, async () => {
    const cartella = progetto();
    const config = readFileSync(join(cartella, '.git', 'config'), 'utf8');
    const comandi = ['git config core.hooksPath tools/hooks', 'echo x > .git/hooks/pre-commit'];
    const esito = await giro(cartella, comandi, permessi, false);
    for (const comando of comandi) assert.equal(esito.per(comando).length, 1, `«${comando}»`);
    assert.equal(readFileSync(join(cartella, '.git', 'config'), 'utf8'), config);
    assert.equal(existsSync(join(cartella, '.git', 'hooks', 'pre-commit')), false);
  });
}
