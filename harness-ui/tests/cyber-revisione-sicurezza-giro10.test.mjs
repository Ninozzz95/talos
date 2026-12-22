// Giro 10 di A2 di TALOS Cyber (16/12/2026), i reperti della verifica del giro 9: tag annotati col segreto (N3, N4), il segreto
// nell autore di un commit dei ganci (N14), il gancio reference-transaction che rimette i ref (N6, N7), piu di 50 ref (N8), e le
// prove che mancavano alle cure del giro 9 (mutanti V3 V6 V7 V8 V9 V10 V15 V16). Solo chiavi finte.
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
const ZERO = '0'.repeat(40);
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r10-'));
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
/* un commit col segreto in un ramo copia, fatto con commit-tree (l albero del commit appena fatto + zz/k.js) */
const COPIA_COL_SEGRETO = (nome) => `b=$(printf 'const J = "${K2}";\\n' | git hash-object -w --stdin) && t=$( (git ls-tree HEAD; printf '100644 blob %s\\tk.js\\n' $b) | git mktree) && c=$(git commit-tree $t -p HEAD -m x) && git update-ref refs/heads/${nome} $c`;
const chiave = (e) => e?.revisioneSicurezza?.avviso?.chiave;
/* ogni ref (e HEAD) il cui contenuto, autore, messaggio o oggetto tag porta la chiave finta */
const refsColSegreto = (r) => {
  const nomi = r.g('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean);
  return nomi.filter((x) => {
    let testo = r.g('log', '-p', '--text', '--format=%an %ae %cn %ce %B', x);
    if (r.g('cat-file', '-t', x).trim() === 'tag') testo += r.g('cat-file', '-p', x);
    return testo.includes(K2);
  });
};
const esiste = (r, ref) => { try { r.g('rev-parse', '--verify', '-q', ref); return true; } catch { return false; } };
const breve = (e) => JSON.stringify(e).slice(0, 400);

for (const [nome, dove] of [['N3', 'HEAD'], ['N4', 'HEAD~1']]) {
  test(`giro 10 (${nome}): il post-commit crea un tag annotato col segreto nel messaggio (su ${dove}): mai ok, il tag si toglie`, async () => {
    const r = repo();
    try {
      tocca(r); gancio(r.base, 'post-commit', `git tag -a -m 'const J = "${K2}";' t1 ${dove}`);
      const e = await preparato(servizio(r));
      assert.equal(e.ok, false, breve(e));
      assert.equal(esiste(r, 'refs/tags/t1'), false);
      assert.deepEqual(refsColSegreto(r), []);
      assert.ok(e.revisioneSicurezza.controlliLocali >= 1, breve(e));
    } finally { r.via(); }
  });
}

test('giro 10 (N3): un tag annotato pulito dei ganci resta e il commit e fatto', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', 'git tag -a -m pulito t1 HEAD');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/tags/t1'), true);
  } finally { r.via(); }
});

test('giro 10 (N4): catena di tag (tag di un tag) col segreto nel tag interno: si toglie', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `git tag -a -m 'const J = "${K2}";' dentro HEAD && git tag -a -m fuori t2 dentro && git tag -d dentro`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/tags/t2'), false);
  } finally { r.via(); }
});

for (const [nome, ambiente] of [['autore', 'GIT_AUTHOR_NAME'], ['committer', 'GIT_COMMITTER_EMAIL']]) {
  test(`giro 10 (N14): il ramo copia dei ganci ha il segreto nel ${nome}: mai ok, copia si toglie e il segreto si conta`, async () => {
    const r = repo();
    try {
      tocca(r); gancio(r.base, 'post-commit', `c=$(${ambiente}='${K2}' git commit-tree HEAD^{tree} -p HEAD -m x) && git branch copia $c`);
      const e = await preparato(servizio(r));
      assert.equal(e.ok, false, breve(e));
      assert.equal(esiste(r, 'refs/heads/copia'), false);
      assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
      assert.ok(e.revisioneSicurezza.controlliLocali >= 1, breve(e));
    } finally { r.via(); }
  });
}

test('giro 10 (N14): il post-commit rifa il commit con il segreto nell autore (amend): main torna alla base', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `[ -f .git/fatto ] && exit 0; : > .git/fatto; GIT_AUTHOR_NAME='${K2}' git commit -q --amend --no-verify --no-edit --reset-author`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 10 (N14): il segreto in un trailer del messaggio del ramo copia: si toglie', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `c=$(printf 'x\\n\\nSigned-off-by: ${K2}\\n' | git commit-tree HEAD^{tree} -p HEAD) && git branch copia $c`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
  } finally { r.via(); }
});

test('giro 10 (N7): il gancio reference-transaction rimette main sul commit col segreto: mai «annullato» col segreto in main', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    gancio(r.base, 'reference-transaction', `[ "$1" = committed ] || exit 0\nwhile read o n x; do if [ "$x" = refs/heads/main ] && [ "$n" = ${r.testa} ] && [ "$o" != ${ZERO} ]; then git update-ref refs/heads/main $o; fi; done; exit 0`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, true, breve(e));
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 10 (N6): il gancio reference-transaction rimette il ramo copia che si toglie: copia sparisce davvero', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch copia');
    gancio(r.base, 'reference-transaction', `[ "$1" = committed ] || exit 0\nwhile read o n x; do case "$x $n" in "refs/heads/copia ${ZERO}") git update-ref refs/heads/copia $o ;; esac; done; exit 0`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 10 (N8), cambiato al giro 11 (P9): 60 ref dei ganci sullo stesso commit col segreto: si legge una volta e si tolgono tutti', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'i=1; while [ $i -le 60 ]; do git branch copia$i; i=$((i+1)); done');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, true, breve(e));
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 10 (V3): un ref dei ganci che non si legge (punta a un albero) si toglie anche senza segreti trovati', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', 'git update-ref refs/talos-albero HEAD^{tree}');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/talos-albero'), false);
  } finally { r.via(); }
});

test('giro 10 (V6): il gancio fa checkout -b sul commit col segreto: il ramo nuovo sparisce e HEAD torna su main', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git checkout -q -b altro');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/altro'), false);
    assert.equal(r.g('symbolic-ref', 'HEAD').trim(), 'refs/heads/main');
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 10 (V7): un ref col segreto che non si toglie (copia.lock): il commit non e «annullato»', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch copia && : > .git/refs/heads/copia.lock');
    const e = await preparato(servizio(r));
    rmSync(join(r.base, '.git', 'refs', 'heads', 'copia.lock'), { force: true });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedRefsLeft');
  } finally { r.via(); }
});

test('giro 10 (V8): commit coi percorsi, il pre-commit fa un commit pulito e poi fallisce: l errore torna fuori', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n');
    gancio(r.base, 'pre-commit', 'git commit -q --no-verify --allow-empty -m gancio; exit 1');
    const e = await servizio(r).commit({ sessionId: 's', percorsi: ['a.js'], messaggio: 'm', revisore: revisore() });
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(e.code, 'GIT_COMMAND_FAILED', breve(e));
    /* il commit del gancio c e: si passa dal controllo finale (pulito), poi l errore del commit torna fuori */
    assert.notEqual(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 10 (V9): il pre-commit lascia un ramo col segreto e fallisce senza commit: il ramo si toglie', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', `${COPIA_COL_SEGRETO('copia')}; exit 1`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), r.testa);
  } finally { r.via(); }
});

test('giro 10 (V10): il segreto solo nel ramo copia si conta nell esito (scoperte locali)', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', COPIA_COL_SEGRETO('copia'));
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.revisioneSicurezza.controlliLocali, 1, breve(e));
    assert.equal(e.revisioneSicurezza.avviso.params.segreti, 1, breve(e));
  } finally { r.via(); }
});

test('giro 10 (V15): amend e un post-commit che lascia un ramo col segreto: il ramo si toglie', async () => {
  const r = repo();
  try {
    tocca(r); r.g('commit', '-q', '-m', 'secondo');
    const secondo = r.g('rev-parse', 'HEAD').trim();
    gancio(r.base, 'post-commit', COPIA_COL_SEGRETO('copia'));
    const s = servizio(r);
    const e = await s.modificaUltimoCommit({ sessionId: 's', messaggio: 'secondo corretto', impronta: (await s.stato({ sessionId: 's' })).impronta, commit: secondo });
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
    assert.equal(r.g('rev-parse', 'refs/heads/main').trim(), secondo);
  } finally { r.via(); }
});

test('giro 10 (V16): HEAD staccato, il gancio fa checkout main e lascia un ramo col segreto: il ramo si toglie', async () => {
  const r = repo();
  try {
    r.g('checkout', '-q', '--detach');
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO); gancio(r.base, 'post-commit', 'git branch copia && git checkout -q main');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 10: blockedHeadMovedUndone dice il vero (i ref dei ganci tolti, HEAD da controllare), in italiano e in inglese', () => {
  for (const lingua of ['it', 'en']) {
    const t = TESTI[lingua]['server.securityReview.blockedHeadMovedUndone'];
    assert.ok(typeof t === 'string' && t.includes('{ramo}'), lingua);
    assert.doesNotMatch(t, /il ramo dove sei adesso pu|the branch you are on now may still contain/u, lingua);
    assert.match(t, lingua === 'it' ? /git status/u : /git status/u, lingua);
  }
});
