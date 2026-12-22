// Giro 9 di A2 di TALOS Cyber (16/12/2026), i reperti della verifica del giro 8: il ramo cancellato da un gancio (B4), il gancio
// che fa il suo commit e poi fallisce (C1, E1, E2), il segreto lasciato in altri ref (B1, B2, B3), i file dei ganci nel commit coi
// percorsi (P1), l indice bloccato (L1), HEAD staccato (D2) e i testi. Solo chiavi finte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';

const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r9-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  return { base, g, testa: g('rev-parse', 'HEAD').trim(), via: () => rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = () => creaRevisoreAlCommit({ chiediAlModello: async () => '{"findings":[]}' });
const servizio = (r) => creaServizioGit({ cartellaDiSessione: () => r.base });
const preparato = async (s) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: revisore() });
const tocca = (r) => { writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js'); };
const SEGRETO = `mkdir -p zz && echo 'const J = "${K2}";' > zz/k.js && git add zz`;
const chiave = (e) => e?.revisioneSicurezza?.avviso?.chiave;
const refsColSegreto = (r) => r.g('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean).filter((x) => r.g('log', '-p', '--text', x).includes(K2));
const esiste = (r, ref) => { try { r.g('rev-parse', '--verify', '-q', ref); return true; } catch { return false; } };
const breve = (e) => JSON.stringify(e).slice(0, 400);

test('giro 9 (B4): il post-commit crea un ramo e cancella main: mai ok, «non annullato» e il ramo col segreto nell avviso', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git checkout -q -b altro && git branch -q -D main');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, false);
    assert.equal(chiave(e), 'server.securityReview.blockedBranchGoneRefs');
    assert.equal(e.revisioneSicurezza.avviso.params.ramo, 'main');
    assert.match(e.revisioneSicurezza.avviso.params.refs, /refs\/heads\/altro/u);
  } finally { r.via(); }
});

test('giro 9 (B4): il ramo sparisce e il commit pulito: comunque non ok', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', 'git checkout -q -b altro && git branch -q -D main');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedBranchGone');
  } finally { r.via(); }
});

for (const [nome, quale, corpo] of [
  ['E1', 'pre-commit', `${SEGRETO} && git commit -q --no-verify -m hook; exit 1`],
  ['E2', 'commit-msg', `${SEGRETO} && git commit -q --no-verify -m hook; exit 1`],
  ['C1', 'pre-commit', `${SEGRETO} && git commit -q --no-verify -m hook`],
]) {
  test(`giro 9 (${nome}): il gancio fa il suo commit col segreto e git commit fallisce: il ramo si controlla e si annulla`, async () => {
    const r = repo();
    try {
      tocca(r); gancio(r.base, quale, corpo);
      const e = await preparato(servizio(r));
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.bloccato, 'segreto', breve(e));
      assert.equal(e.commitAnnullato, true);
      assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
      assert.deepEqual(refsColSegreto(r), []);
    } finally { r.via(); }
  });
}

test('giro 9 (E1): il gancio fallisce senza commit: lo stesso errore di prima', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', 'exit 1');
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true); assert.equal(e.code, 'GIT_COMMAND_FAILED', breve(e));
  } finally { r.via(); }
});

for (const [nome, corpo, ref] of [
  ['B1', 'git branch copia', 'refs/heads/copia'],
  ['B2', 'git update-ref refs/remotes/origin/main HEAD', 'refs/remotes/origin/main'],
  ['B3', 'git branch fuga && git reset -q --soft HEAD~1', 'refs/heads/fuga'],
  ['T', 'git tag -a v9 -m v9', 'refs/tags/v9'],
]) {
  test(`giro 9 (${nome}): il post-commit lascia il segreto in ${ref}: il ref nuovo si cancella e l avviso lo dice`, async () => {
    const r = repo();
    try {
      tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', corpo);
      const e = await preparato(servizio(r));
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.commitAnnullato, true);
      assert.equal(chiave(e), 'server.securityReview.blockedFinalTree', breve(e));
      assert.equal(esiste(r, ref), false);
      assert.deepEqual(refsColSegreto(r), []);
    } finally { r.via(); }
  });
}

test('giro 9 (B1): un ramo che c era prima e che il gancio sposta sul commit col segreto torna al suo valore', async () => {
  const r = repo();
  try {
    r.g('branch', 'vecchio');
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch -f vecchio HEAD');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(r.g('rev-parse', 'refs/heads/vecchio').trim(), r.testa);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 9 (B1): il ref col segreto non si riesce a togliere (copia.lock): blocco con l elenco dei ref', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch copia && : > .git/refs/heads/copia.lock');
    const e = await preparato(servizio(r));
    rmSync(join(r.base, '.git', 'refs', 'heads', 'copia.lock'), { force: true });
    assert.equal(e.ok, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedRefsLeft');
    assert.match(e.revisioneSicurezza.avviso.params.refs, /refs\/heads\/copia/u);
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 9: un ref nuovo dei ganci SENZA segreti resta dov e e il commit e fatto', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', 'git branch copia');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), true);
  } finally { r.via(); }
});

test('giro 9 (P1): commit coi percorsi e un gancio che aggiunge piu file del tetto: la colpa e dei ganci', async () => {
  const r = repo();
  try {
    mkdirSync(join(r.base, 'gen'));
    for (let i = 0; i < 2001; i += 1) writeFileSync(join(r.base, 'gen', `f${i}.txt`), `x${i}\n`);
    writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n');
    gancio(r.base, 'pre-commit', 'git add gen');
    // Circa 2000 file in un commit: su un computer pubblico lento git passa i 60 s di serie, e qui non si misura quel tetto.
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: 300_000 });
    const e = await s.commit({ sessionId: 's', percorsi: ['a.js'], messaggio: 'm', revisore: revisore() });
    assert.equal(e.ok, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedTooManyFiles');
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 9 (L1): l indice non si rimette (index.lock): il testo lo dice', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', ': > .git/index.lock');
    const e = await preparato(servizio(r));
    rmSync(join(r.base, '.git', 'index.lock'), { force: true });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, true);
    assert.equal(chiave(e), 'server.securityReview.blockedUndoneIndexLeft');
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 9 (D2): HEAD staccato e il gancio fa checkout main: niente «Commit fatto»', async () => {
  const r = repo();
  try {
    r.g('checkout', '-q', '--detach');
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git checkout -q main');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedHeadMovedDetached');
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 9: i testi nuovi in italiano e in inglese; HEAD spostato non dice «su un altro ramo»; blockedFinalTree parla degli altri ref', () => {
  for (const k of ['blockedBranchGone', 'blockedBranchGoneRefs', 'blockedRefsLeft', 'blockedUndoneIndexLeft', 'blockedHeadMovedDetached']) {
    for (const l of ['it', 'en']) assert.equal(typeof TESTI[l][`server.securityReview.${k}`], 'string', `${l} ${k}`);
  }
  for (const k of ['blockedBranchGoneRefs', 'blockedRefsLeft']) {
    assert.match(TESTI.it[`server.securityReview.${k}`], /NON annullat/u); assert.match(TESTI.en[`server.securityReview.${k}`], /NOT (fully )?undone/u);
    assert.match(TESTI.it[`server.securityReview.${k}`], /\{refs\}/u); assert.match(TESTI.en[`server.securityReview.${k}`], /\{refs\}/u);
  }
  for (const k of ['blockedHeadMoved', 'blockedHeadMovedUndone', 'blockedHeadMovedDetached']) {
    assert.doesNotMatch(TESTI.it[`server.securityReview.${k}`], /su un altro ramo/u); assert.doesNotMatch(TESTI.en[`server.securityReview.${k}`], /to another branch/u);
  }
  for (const k of ['blockedFinalTreeOne', 'blockedFinalTreeMany']) {
    assert.match(TESTI.it[`server.securityReview.${k}`], /altri ref/u); assert.match(TESTI.en[`server.securityReview.${k}`], /other refs/u);
  }
});
