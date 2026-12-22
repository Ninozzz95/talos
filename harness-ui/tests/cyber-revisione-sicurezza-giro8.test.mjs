// Giro 8 di A2 di TALOS Cyber (16/12/2026), i reperti della verifica A2R7: un post-commit lento che fa scadere `git commit` a
// commit fatto (R1), un post-commit che cambia ramo o HEAD simbolico (R2), l annullamento che fallisce (R3), l indice dopo
// l annullamento (R4), i testi (R5) e le cancellazioni che non contano nel tetto dei file (mutante V4). Solo chiavi finte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';

const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo(extra = () => {}) {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r8-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); extra(base); g('add', '-A'); g('commit', '-q', '-m', 'base');
  return { base, g, testa: g('rev-parse', 'HEAD').trim(), via: () => rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = () => creaRevisoreAlCommit({ chiediAlModello: async () => '{"findings":[]}' });
const preparato = async (s) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: revisore() });
const tocca = (r) => { writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js'); };
const SEGRETO = `mkdir -p zz && echo 'const J = "${K2}";' > zz/k.js && git add zz`;
const main = (r) => r.g('rev-parse', 'refs/heads/main').trim();
const s2InMain = (r) => r.g('log', '-p', '--text', 'refs/heads/main').includes(K2);
const chiave = (e) => e?.revisioneSicurezza?.avviso?.chiave;
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Circa 2000 file in un commit: su un computer pubblico lento git passa i 60 s di serie. Le prove R1 misurano il tetto e tengono il loro.
const TEMPO_LARGO_MS = 300_000;

test('giro 8 (R1): un post-commit lento oltre il tempo di scrittura, col segreto del pre-commit: il controllo finale parte e annulla', async () => {
  const r = repo();
  try {
    // The write cap leaves a slow public machine time to commit; the hook still outlasts it, and the last wait lets the hook end.
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: 8000 });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'sleep 15');
    const e = await preparato(s);
    assert.notEqual(e.code, 'GIT_TIMEOUT', JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
    assert.equal(e.commitAnnullato, true);
    assert.equal(main(r), r.testa);
    assert.equal(s2InMain(r), false);
    await attendi(9000);
  } finally { r.via(); }
});

test('giro 8 (R1): post-commit lento senza segreti: il commit c e, l esito non dice «timeout»', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: 8000 });
    tocca(r); gancio(r.base, 'post-commit', 'sleep 15');
    const e = await preparato(s);
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.equal(e.gancioScaduto, true);
    assert.notEqual(main(r), r.testa);
    await attendi(9000);
  } finally { r.via(); }
});

test('giro 8 (R2, B1): il post-commit fa checkout -b: si annulla il ramo dove e nato il commit, non quello nuovo', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git checkout -q -b fuga');
    const e = await preparato(s);
    assert.equal(e.ok, false); assert.equal(e.commitAnnullato, true);
    assert.equal(main(r), r.testa); assert.equal(s2InMain(r), false);
    assert.equal(chiave(e), 'server.securityReview.blockedHeadMovedUndone');
    assert.equal(e.revisioneSicurezza.avviso.params.ramo, 'main');
  } finally { r.via(); }
});

test('giro 8 (R2, B2): il post-commit sposta HEAD simbolico su un ramo alla base: main si controlla e torna indietro', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch vuoto HEAD~1 && git symbolic-ref HEAD refs/heads/vuoto');
    const e = await preparato(s);
    assert.notEqual(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.equal(main(r), r.testa); assert.equal(s2InMain(r), false);
  } finally { r.via(); }
});

test('giro 8 (R2): il post-commit cambia ramo e il commit e pulito: l esito non e ok e il commit resta dov e', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    tocca(r); gancio(r.base, 'post-commit', 'git checkout -q -b altro');
    const e = await preparato(s);
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.commitAnnullato, false);
    assert.equal(e.bloccato, 'ramo-spostato');
    assert.equal(chiave(e), 'server.securityReview.blockedHeadMoved');
    assert.notEqual(main(r), r.testa);
  } finally { r.via(); }
});

test('giro 8 (R3): l annullamento fallisce (main.lock): il testo non dice che il ramo e tornato, la scheda legge commitAnnullato', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'touch .git/refs/heads/main.lock');
    const e = await preparato(s);
    rmSync(join(r.base, '.git', 'refs', 'heads', 'main.lock'), { force: true });
    assert.equal(e.ok, false); assert.equal(e.commitAnnullato, false);
    assert.equal(chiave(e), 'server.securityReview.blockedNotUndone');
    assert.doesNotMatch(TESTI.it['server.securityReview.blockedNotUndone'], /tornato com/u);
    assert.doesNotMatch(TESTI.en['server.securityReview.blockedNotUndone'], /back as it was/u);
    const scheda = readFileSync(new URL('../frontend/src/components/scheda-github.js', import.meta.url), 'utf8');
    assert.match(scheda, /esito\.commitAnnullato === false/u);
  } finally { r.via(); }
});

test('giro 8 (R4): dopo l annullamento l indice torna com era prima del commit, senza il file col segreto del gancio', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    const e = await preparato(s);
    assert.equal(e.commitAnnullato, true);
    assert.deepEqual(r.g('diff', '--cached', '--name-only', 'HEAD').split('\n').filter(Boolean), ['a.js']);
  } finally { r.via(); }
});

test('giro 8 (R5): plurali One/Many per {segreti}, il limite di {tetto} senza plurale fisso, e l avviso dei troppi file della persona non accusa gli hook', async () => {
  for (const k of ['blockedFinalTree', 'blockedSecret', 'blockedSecretMoved']) for (const l of ['it', 'en']) {
    assert.equal(TESTI[l][`server.securityReview.${k}`], undefined, `${l} ${k} senza forma`);
    assert.match(TESTI[l][`server.securityReview.${k}One`], /\{segreti\}/u); assert.match(TESTI[l][`server.securityReview.${k}Many`], /\{segreti\}/u);
  }
  assert.match(TESTI.it['server.securityReview.blockedFinalTreeOne'], /1 segreto\b|\{segreti\} segreto\b/u);
  assert.match(TESTI.en['server.securityReview.blockedFinalTreeOne'], /\{segreti\} secret\b/u);
  assert.match(TESTI.it['server.securityReview.blockedTooManyFiles'], /entro il limite di \{tetto\}/u);
  assert.match(TESTI.en['server.securityReview.blockedTooManyFiles'], /within the limit of \{tetto\}/u);
  assert.doesNotMatch(TESTI.it['server.securityReview.blockedTooManyFilesOwn'], /hook/u);
  assert.doesNotMatch(TESTI.en['server.securityReview.blockedTooManyFilesOwn'], /hook/u);
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    const e = await preparato(s);
    assert.equal(e.revisioneSicurezza.avviso.params.n, 1);
    /* la persona prepara lei 2001 file; un post-commit qualsiasi fa un commit piccolo */
    rmSync(join(r.base, '.git', 'hooks', 'pre-commit'));
    gancio(r.base, 'post-commit', '[ -n "$GU" ] && exit 0\nexport GU=1\necho y > h.txt && git add h.txt && git commit -q -m h --no-verify');
    mkdirSync(join(r.base, 'm'));
    for (let i = 0; i <= 2000; i += 1) writeFileSync(join(r.base, 'm', `f${i}.txt`), `x${i}\n`);
    r.g('add', 'm');
    const p = await preparato(s);
    assert.equal(p.ok, false, JSON.stringify(p).slice(0, 300));
    assert.equal(chiave(p), 'server.securityReview.blockedTooManyFilesOwn');
  } finally { r.via(); }
});

test('giro 8 (V4): un gancio che cancella un file dopo 2000 file da leggere non fa scattare il tetto (le cancellazioni non contano)', async () => {
  const r = repo((b) => writeFileSync(join(b, 'zzz.js'), 'const z = 1;\n'));
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
    tocca(r);
    gancio(r.base, 'pre-commit', 'mkdir -p m\ni=1\nwhile [ $i -le 1999 ]; do echo "x$i" > m/f$i.txt; i=$((i+1)); done\ngit add m && git rm -q zzz.js');
    const e = await preparato(s);
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.ok(!(e.revisioneSicurezza?.alberoFinale?.parziale ?? []).some((x) => x.motivo === 'troppi-file'));
  } finally { r.via(); }
});

const FILE_DEL_GANCIO = (quanti) => `mkdir -p m\ni=1\nwhile [ $i -le ${quanti} ]; do echo "x$i" > m/f$i.txt; i=$((i+1)); done\ngit add m`;

test('giro 8 (V2): soglia esatta: 2000 file cambiati (1 della persona, 1999 del gancio) passano, 2001 si annullano', async () => {
  for (const [quanti, passa] of [[1999, true], [2000, false]]) {
    const r = repo();
    try {
      const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
      tocca(r); gancio(r.base, 'pre-commit', FILE_DEL_GANCIO(quanti));
      const e = await preparato(s);
      if (passa) { assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300)); assert.notEqual(main(r), r.testa); }
      else {
        assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300)); assert.equal(e.commitAnnullato, true);
        assert.equal(chiave(e), 'server.securityReview.blockedTooManyFiles'); assert.equal(main(r), r.testa);
      }
    } finally { r.via(); }
  }
});

test('giro 8 (V11): l annullamento usa il valore atteso: se il ramo si muove prima dell update-ref, il commit altrui non si cancella', async () => {
  const r = repo();
  let altro = null;
  /* git vero, ma un attimo prima dell annullamento un altro programma fa un commit sul ramo */
  const eseguiGitFn = async (cartella, argomenti) => {
    if (argomenti.includes('update-ref') && argomenti.some((a) => String(a).startsWith('talos: commit undone')) && !altro) {
      execFileSync('git', ['commit', '-q', '--allow-empty', '--no-verify', '-m', 'altro'], { cwd: cartella });
      altro = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: cartella, encoding: 'utf8' }).trim();
    }
    try {
      const stdout = execFileSync('git', argomenti, { cwd: cartella, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
      return { codice: 0, stdout, stderr: '' };
    } catch (x) { return { codice: x.status ?? 1, stdout: String(x.stdout ?? ''), stderr: String(x.stderr ?? '') }; }
  };
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn });
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    const e = await preparato(s);
    assert.ok(altro, 'l annullamento e stato tentato');
    assert.equal(e.ok, false); assert.equal(e.commitAnnullato, false, JSON.stringify(e).slice(0, 300));
    assert.equal(main(r), altro, 'il commit dell altro programma resta');
    assert.equal(chiave(e), 'server.securityReview.blockedNotUndone');
  } finally { r.via(); }
});
