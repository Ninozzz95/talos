// @ts-check
/*
 * Row 92 (0.2.10): which two commits the «Evolution off» guards compare. The helper used the fixed pair only when the merge was an
 * ancestor of HEAD; on any other line it fell back to 9f2ee18c7 against today's code, and EVV-01, EVV-02, EVB-01, EVB-03, EVB-04 went
 * red for changes that have nothing to do with Evolution. Here the REAL helper runs in a throwaway repository, with only its two hashes
 * replaced by commits of that repository: the pair counts when both commits EXIST, a missing one is a declared skip, and an older
 * oracle comes in only through TALOS_EVOLUZIONE_ORACOLO.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const AIUTO = readFileSync(fileURLToPath(new URL('./aiuto/oracolo-evoluzione.mjs', import.meta.url)), 'utf8');
const MANCANTE = 'd'.repeat(40);
const FILE = 'harness-ui/src/voce.mjs';
const SONDA = `const m = await import(process.argv[1]);
const con = m.conLOracolo();
const d = con ? m.differenze(['harness-ui/src']) : null;
process.stdout.write(JSON.stringify({ oracolo: m.ORACOLO, lato: m.LATO, con, salta: m.SALTA_SENZA_ORACOLO ?? null,
  lavoro: con ? [...m.blobDelLavoro(['harness-ui/src']).keys()] : null, differenze: d && { aggiunti: d.aggiunti, cambiati: d.cambiati, tolti: d.tolti } }));`;

/** A repository with `before` -> `union` on one line and HEAD on an unrelated one, whose code is different from both. */
function deposito(t) {
  const base = mkdtempSync(path.join(tmpdir(), 'talos-evv-scelta-'));
  t.after(() => rimuoviCartellaDiProva(base));
  const radice = path.join(base, 'repo');
  const casa = path.join(base, 'casa');
  mkdirSync(path.join(radice, 'harness-ui', 'src'), { recursive: true });
  mkdirSync(casa);
  const config = path.join(base, 'config');
  writeFileSync(config, '');
  /** @type {NodeJS.ProcessEnv} */
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:GIT_|TALOS_EVOLUZIONE_)/iu.test(k)));
  Object.assign(env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_SYSTEM: config, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', HOME: casa, USERPROFILE: casa, TALOS_PROVA_ISOLATA: '1' });
  const git = (/** @type {string[]} */ ...argomenti) => {
    const r = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...argomenti],
      { cwd: radice, env, encoding: 'utf8', windowsHide: true, timeout: 15_000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (/** @type {string} */ file, /** @type {string} */ testo) => {
    writeFileSync(path.join(radice, ...file.split('/')), testo);
    git('add', '--', file);
    git('commit', '-m', `${file} ${testo.length}`);
    return git('rev-parse', 'HEAD');
  };
  git('init', '--initial-branch=evolution');
  const prima = commit(FILE, 'before\n');
  const unione = commit('harness-ui/src/evolution.mjs', 'evolution\n');
  git('checkout', '--orphan', 'other');
  const testa = commit(FILE, 'another line, much later\n');
  assert.notEqual(spawnSync('git', ['merge-base', '--is-ancestor', unione, 'HEAD'], { cwd: radice, env, windowsHide: true }).status, 0, 'the merge is not an ancestor of HEAD');

  const chiedi = (/** @type {{ prima?: string, unione?: string, ambiente?: Record<string, string> }} */ { prima: p = prima, unione: u = unione, ambiente = {} } = {}) => {
    const dove = path.join(radice, 'harness-ui', 'tests', 'aiuto', 'oracolo-evoluzione.mjs');
    let testo = AIUTO;
    for (const [nome, valore] of [['UNIONE_027', u], ['PRIMA_DELL_UNIONE_027', p]]) {
      const riga = new RegExp(`(const ${nome} = ')[0-9a-f]{40}(')`, 'u');
      assert.match(testo, riga, `the helper declares ${nome}`);
      testo = testo.replace(riga, `$1${valore}$2`);
    }
    mkdirSync(path.dirname(dove), { recursive: true });
    writeFileSync(dove, testo);
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', SONDA, pathToFileURL(dove).href], { cwd: radice, env: { ...env, ...ambiente }, encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  return { git, prima, unione, testa, chiedi };
}

test('EVV-SCELTA-01: both commits exist but are not ancestors of HEAD: the fixed pair is compared, never the code of today', (t) => {
  const { prima, unione, chiedi } = deposito(t);
  const r = chiedi();
  assert.deepEqual({ oracolo: r.oracolo, lato: r.lato, con: r.con, salta: r.salta }, { oracolo: prima, lato: unione, con: true, salta: false });
  assert.deepEqual(r.differenze, { aggiunti: ['harness-ui/src/evolution.mjs'], cambiati: [], tolti: [] }, 'only what the merge brought');
  assert.deepEqual(r.lavoro.sort(), ['harness-ui/src/evolution.mjs', FILE]);
});

test('EVV-SCELTA-02: when the commits are ancestors of HEAD the pair is the same', (t) => {
  const { git, prima, unione, chiedi } = deposito(t);
  git('checkout', 'evolution');
  const r = chiedi();
  assert.deepEqual({ oracolo: r.oracolo, lato: r.lato, con: r.con, salta: r.salta }, { oracolo: prima, lato: unione, con: true, salta: false });
});

test('EVV-SCELTA-03: one of the two commits missing: declared skip that names it, no older oracle instead', (t) => {
  const { prima, unione, chiedi } = deposito(t);
  for (const caso of [{ unione: MANCANTE }, { prima: MANCANTE }]) {
    const r = chiedi(caso);
    assert.equal(r.con, false, JSON.stringify(caso));
    assert.equal(typeof r.salta, 'string', JSON.stringify(caso));
    assert.ok(r.salta.includes(MANCANTE), r.salta);
    assert.ok(!r.salta.includes(caso.unione ? prima : unione), `the commit that exists is not blamed: ${r.salta}`);
    assert.equal(r.oracolo, caso.prima ?? prima);
  }
});

test('EVV-SCELTA-04: TALOS_EVOLUZIONE_ORACOLO is the only way to another oracle, and it compares the code of today', (t) => {
  const { unione, testa, chiedi } = deposito(t);
  const r = chiedi({ ambiente: { TALOS_EVOLUZIONE_ORACOLO: unione } });
  assert.deepEqual({ oracolo: r.oracolo, lato: r.lato, con: r.con, salta: r.salta }, { oracolo: unione, lato: null, con: true, salta: false });
  assert.deepEqual(r.differenze, { aggiunti: [], cambiati: [FILE], tolti: [] }, 'the other line starts from the same files and changes one');
  const conLato = chiedi({ ambiente: { TALOS_EVOLUZIONE_ORACOLO: unione, TALOS_EVOLUZIONE_LATO: testa } });
  assert.equal(conLato.lato, testa);
  const assente = chiedi({ ambiente: { TALOS_EVOLUZIONE_ORACOLO: MANCANTE } });
  assert.equal(assente.con, false);
  assert.ok(String(assente.salta).includes(MANCANTE), String(assente.salta));
});
