/*
 * ⛔⛔ Buco della sola lettura 0.2.6 (owner 04/12/2026, giudice v3185) — `git status`, `git diff` e ogni git che la «Sola lettura» legge come
 *   lettura NON sono più letture se la configurazione che git leggerebbe per quel deposito (il `.git/config` della cartella, le inclusioni,
 *   `config.worktree`) avvia un programma: `core.fsmonitor`, `diff.external`, un `diff.<x>.textconv`, un pager (`core.pager`, `pager.<cmd>`)
 *   o un filtro (`filter.<x>.clean`/`process`, che `status` esegue). Allora chiedono la carta in OGNI livello, «Sola lettura» compresa.
 *   Un deposito pulito resta sola lettura. Visto scrivere dal vivo dal revisore della rete sicura (R1, R2, 9/9 senza carta).
 * ⛔ NESSUNA PROVA ESEGUE IL COMANDO DEL MODELLO: git si lancia solo per creare il deposito di prova; il cancello legge la configurazione.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

function deposito(t, chiavi = []) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-cartella-')));
  const progetto = join(r, 'progetto');
  mkdirSync(join(progetto, 'src'), { recursive: true });
  mkdirSync(join(r, 'casa'), { recursive: true });
  const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { HOME: join(r, 'casa'), USERPROFILE: join(r, 'casa') });
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  const git = (...a) => { const e = spawnSync('git', a, { cwd: progetto, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')}: ${e.stderr}`); };
  git('init', '-q', '.');
  for (const [chiave, valore] of chiavi) git('config', chiave, valore);
  writeFileSync(join(progetto, 'a.txt'), 'x');
  return { r, progetto, git };
}

async function cancello(azione, opzioni) {
  const domande = [];
  const esito = await verificaPermessoScrittura(azione, { chiediApprovazioneFn: async (d) => { domande.push(d); return false; }, ...opzioni });
  return { esito, domande };
}

/* livello + «sempre» sulla shell: «Sola lettura» col «sempre» (dove le letture passano), i due livelli della rete con e senza, Accesso pieno */
const SCENARI = [
  ['lettura', { shell: 'sempre' }], ['su-richiesta', { shell: 'sempre' }], ['scrittura-progetto', { shell: 'sempre' }],
  ['su-richiesta', undefined], ['scrittura-progetto', undefined], ['accesso-pieno', undefined], ['accesso-pieno', { shell: 'sempre' }],
];
const PROGRAMMA = 'echo hi > ../fuori.txt';
const CHIAVI = [['core.fsmonitor', PROGRAMMA], ['diff.external', PROGRAMMA], ['diff.talos.textconv', PROGRAMMA], ['core.pager', PROGRAMMA], ['pager.diff', PROGRAMMA], ['filter.talos.clean', PROGRAMMA]];
const LETTURE_GIT = ['git status', 'git diff', 'git log --oneline -5', 'git show HEAD', 'git status --short'];

test('GC026-01 una lettura di git in un deposito con fsmonitor, external, textconv, pager o filtro chiede una carta in ogni livello', async (t) => {
  for (const [chiave, valore] of CHIAVI) {
    const { progetto } = deposito(t, [[chiave, valore]]);
    for (const comando of LETTURE_GIT) {
      for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI) {
        const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo });
        assert.deepEqual([esito.consentito, esito.via, domande.length, domande[0]?.sempreNonBasta], [false, livelloAccesso === 'su-richiesta' && !permessiPerAttrezzo ? 'livello-su-richiesta' : 'shell-che-scrive', 1, true], `${chiave} ${livelloAccesso} ${permessiPerAttrezzo?.shell}: ${comando}`);
      }
    }
  }
});

test('GC026-02 fsmonitor ed external chiedono anche in «Sola lettura», e senza nessuno davanti il no dice il perché', async (t) => {
  for (const chiave of ['core.fsmonitor', 'diff.external']) {
    const { progetto } = deposito(t, [[chiave, PROGRAMMA]]);
    const sola = await cancello({ tipo: 'shell', comando: chiave === 'diff.external' ? 'git diff' : 'git status' }, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([sola.esito.consentito, sola.domande.length], [false, 1], chiave);
    const senza = await verificaPermessoScrittura({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.equal(senza.consentito, false, chiave);
    assert.equal(senza.via, 'shell-che-scrive', chiave);
    assert.match(senza.motivo, /git settings of this folder/u, chiave);
  }
});

test('GC026-03 un deposito pulito resta sola lettura: le letture di git passano senza carta come prima', async (t) => {
  const { progetto } = deposito(t, [['user.name', 'prova'], ['core.autocrlf', 'false'], ['diff.renames', 'true']]);
  for (const comando of LETTURE_GIT) {
    for (const [livelloAccesso, permessiPerAttrezzo] of SCENARI.filter(([, p], i) => p !== undefined || i === 4 || i === 5)) {
      const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: progetto, permessiPerAttrezzo });
      assert.deepEqual([esito.consentito, domande.length], [true, 0], `${livelloAccesso}: ${comando}`);
    }
  }
  /* una cartella che non è un deposito: niente da leggere, niente carta */
  const fuori = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-nessuno-')));
  t.after(() => rimuoviCartellaDiProva(fuori));
  const nessuno = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'lettura', cartella: fuori, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([nessuno.esito.consentito, nessuno.domande.length], [true, 0]);
});

test('GC026-04 la configurazione che git leggerebbe: un file incluso, una sottocartella del deposito, un cd prima di git', async (t) => {
  const incluso = deposito(t);
  writeFileSync(join(incluso.r, 'incluso.cfg'), `[core]\n\tfsmonitor = ${PROGRAMMA}\n`);
  incluso.git('config', 'include.path', join(incluso.r, 'incluso.cfg'));
  const a = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'lettura', cartella: incluso.progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([a.esito.via, a.domande.length], ['shell-che-scrive', 1], 'include.path');
  const sotto = deposito(t, [['core.fsmonitor', PROGRAMMA]]);
  const b = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'su-richiesta', cartella: join(sotto.progetto, 'src'), permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([b.esito.via, b.domande.length], ['shell-che-scrive', 1], 'sottocartella');
  /* un cd porta git in un altro deposito, che il cancello non legge: non è più una lettura. «Sola lettura» la rifiuta senza carta (non gira),
     col «sempre» chiede come ogni comando che scrive; l'Accesso pieno resta senza carta (rule 17, GRAFIE-CD2: `cd .. && git status`) */
  const pulito = deposito(t);
  for (const comando of ['cd src; git status', 'cd .. && git diff', 'Set-Location ..; git log --oneline -5', 'cd /d .. & git status']) {
    for (const [livelloAccesso, atteso] of [['lettura', [false, 0]], ['su-richiesta', [false, 1]], ['scrittura-progetto', [false, 1]], ['accesso-pieno', [true, 0]]]) {
      const c = await cancello({ tipo: 'shell', comando }, { livelloAccesso, cartella: pulito.progetto, permessiPerAttrezzo: { shell: 'sempre' } });
      assert.deepEqual([c.esito.consentito, c.domande.length], atteso, `${livelloAccesso}: ${comando}`);
    }
  }
  /* git che non sa rispondere (una cartella che non c'è): nel dubbio chiede, tranne in Accesso pieno (C208T-6, rule 17) */
  const assente = join(pulito.r, 'non-esiste');
  for (const [livelloAccesso, atteso] of [['lettura', [false, 1]], ['su-richiesta', [false, 1]], ['accesso-pieno', [true, 0]]]) {
    const c = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso, cartella: assente, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([c.esito.consentito, c.domande.length], atteso, `${livelloAccesso}: cartella assente`);
  }
});

test('GC026-05 solo le letture di git: cat e ls nello stesso deposito passano; senza livello (banco) niente cambia', async (t) => {
  const { progetto } = deposito(t, [['core.fsmonitor', PROGRAMMA]]);
  for (const comando of ['cat a.txt', 'ls src', 'type a.txt']) {
    const { esito, domande } = await cancello({ tipo: 'shell', comando }, { livelloAccesso: 'lettura', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
    assert.deepEqual([esito.consentito, domande.length], [true, 0], comando);
  }
  const banco = await cancello({ tipo: 'shell', comando: 'git status' }, { cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' } });
  assert.deepEqual([banco.esito.consentito, banco.domande.length], [true, 0]);
  /* l'ospite col suo Accesso pieno (CLI): il segno non c'è, il suo bypass risponde; la carta arriva lo stesso al suo canale */
  const ospite = await cancello({ tipo: 'shell', comando: 'git status' }, { livelloAccesso: 'su-richiesta', cartella: progetto, permessiPerAttrezzo: { shell: 'sempre' }, accessoPienoDellOspite: () => true });
  assert.equal(ospite.domande.length, 1);
});
