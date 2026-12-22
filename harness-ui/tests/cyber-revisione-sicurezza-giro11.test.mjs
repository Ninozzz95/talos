// Giro 11 di A2 di TALOS Cyber (16/12/2026), i reperti della verifica del giro 10: un finto blocco di firma (PGP/SSH) nel messaggio
// di un commit o di un tag nascondeva il segreto (P1, P2, P3), il tetto dei ref lasciava un ramo col segreto dopo 50 rami puliti
// (P9), e le prove che mancavano: processo dei ganci rimasto vivo (W4), gancio scaduto (T5), tagger (X3), storia dei ganci (X17),
// commit arrivati durante la revisione (X19), mergetag (X1). Solo chiavi finte.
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
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r11-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  return { base, g, testa: g('rev-parse', 'HEAD').trim(), via: () => rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = (durante = () => {}) => creaRevisoreAlCommit({ chiediAlModello: async () => { durante(); return '{"findings":[]}'; } });
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const preparato = async (s, rev = revisore()) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: rev });
const tocca = (r) => { writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js'); };
const SEGRETO = `mkdir -p zz && echo 'const J = "${K2}";' > zz/k.js && git add zz`;
const PGP = `\\n-----BEGIN PGP SIGNATURE-----\\n${K2}\\n-----END PGP SIGNATURE-----\\n`;
const chiave = (e) => e?.revisioneSicurezza?.avviso?.chiave;
const refsColSegreto = (r) => r.g('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean).filter((x) => {
  let testo = r.g('log', '-p', '--text', '--format=%an %ae %cn %ce %B', x);
  if (r.g('cat-file', '-t', x).trim() === 'tag') testo += r.g('cat-file', '-p', x);
  for (const c of r.g('rev-list', x).split('\n').filter(Boolean)) testo += r.g('cat-file', 'commit', c);
  return testo.includes(K2);
});
const esiste = (r, ref) => { try { r.g('rev-parse', '--verify', '-q', ref); return true; } catch { return false; } };
const breve = (e) => JSON.stringify(e).slice(0, 400);
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('giro 11 (P1): il commit-msg mette il segreto dentro un finto blocco PGP nel messaggio: mai ok, main torna alla base', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'commit-msg', `printf '${PGP}' >> "$1"`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(r.g('rev-parse', 'main').trim(), r.testa);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 11 (P2): il post-commit crea un ramo copia col segreto dentro un finto blocco SSH SIGNATURE: copia si toglie', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `c=$(printf 'x\\n-----BEGIN SSH SIGNATURE-----\\n${K2}\\n-----END SSH SIGNATURE-----\\n' | git commit-tree HEAD^{tree} -p HEAD) && git branch copia $c`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 11 (P3, X22): tag annotato col segreto dentro un finto blocco PGP in fondo al messaggio: il tag si toglie e il segreto e suo', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `printf 'rel${PGP}' > .git/tagmsg && git tag -a -F .git/tagmsg t1 HEAD; rm -f .git/tagmsg`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/tags/t1'), false);
    assert.deepEqual(refsColSegreto(r), []);
    assert.ok((e.revisioneSicurezza?.scoperteLocali ?? []).some((x) => x.ref === 'refs/tags/t1'), breve(e.revisioneSicurezza?.scoperteLocali));
  } finally { r.via(); }
});

test('giro 11 (X3): un tag annotato dei ganci col segreto nel tagger: il tag si toglie', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `GIT_COMMITTER_NAME=${K2} git tag -a -m x tg HEAD`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/tags/tg'), false);
  } finally { r.via(); }
});

test('giro 11 (P9): 50 rami puliti e poi un ramo col segreto (il 51esimo): il ramo col segreto si toglie lo stesso', async () => {
  const r = repo();
  try {
    tocca(r);
    gancio(r.base, 'post-commit', `i=10; while [ $i -le 59 ]; do git branch b$i; i=$((i+1)); done; c=$(printf 'const J = "${K2}";\\n' | git hash-object -w --stdin) && t=$(printf '100644 blob %s\\tk.js\\n' $c | git mktree) && k=$(git commit-tree $t -p HEAD -m x) && git branch zz $k`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/zz'), false, breve(e));
    assert.deepEqual(refsColSegreto(r), []);
    assert.equal(e.commitAnnullato, true, breve(e));
  } finally { r.via(); }
});

test('giro 11 (M8): il ramo oltre il tetto porta un commit nuovo non letto sopra un commit col segreto gia letto: si toglie lo stesso', async () => {
  const r = repo();
  try {
    tocca(r);
    gancio(r.base, 'post-commit', `c=$(printf 'const J = "${K2}";\\n' | git hash-object -w --stdin) && t=$(printf '100644 blob %s\\tk.js\\n' $c | git mktree) && s=$(git commit-tree $t -p HEAD^ -m s) && git branch a0 $s; i=10; while [ $i -le 58 ]; do c=$(git commit-tree HEAD^{tree} -p HEAD^ -m y$i) && git branch b$i $c; i=$((i+1)); done; n=$(git commit-tree HEAD^{tree} -p $s -m n) && git branch zz $n`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/zz'), false, breve(e));
    assert.equal(esiste(r, 'refs/heads/a0'), false, breve(e));
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 11 (N8): oltre 50 ref dei ganci con commit DIVERSI col segreto, quelli non letti restano nell avviso, mai «annullato»', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    gancio(r.base, 'post-commit', 'i=1; while [ $i -le 60 ]; do c=$(git commit-tree HEAD^{tree} -p HEAD^ -m x$i) && git branch copia$i $c; i=$((i+1)); done');
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.commitAnnullato, false, breve(e));
    assert.equal(chiave(e), 'server.securityReview.blockedRefsLeft');
    const rimasti = refsColSegreto(r);
    assert.equal(rimasti.length, 10, String(rimasti));
    for (const x of rimasti) assert.ok(e.revisioneSicurezza.avviso.params.refs.includes(x), `${x} non e nell avviso`);
  } finally { r.via(); }
});

test('giro 11 (W4): processi lasciati vivi dal post-commit rimettono main sul commit col segreto: mai «annullato» con main sul segreto', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    const giro = 'i=0; while [ ! -f .git/ferma ] && [ $i -lt 600 ]; do git update-ref refs/heads/main $k 2>/dev/null; i=$((i+1)); done';
    gancio(r.base, 'post-commit', `k=$(git rev-parse HEAD); for n in 1 2 3; do ( ${giro} ) >/dev/null 2>&1 & done`);
    const e = await preparato(servizio(r));
    const mainSubito = r.g('rev-parse', 'main').trim();
    writeFileSync(join(r.base, '.git', 'ferma'), '');
    await attendi(1500);
    assert.equal(e.ok, false, breve(e));
    if (e.commitAnnullato === true) assert.equal(mainSubito, r.testa, `«annullato» ma main e sul commit col segreto: ${breve(e)}`);
    else assert.equal(chiave(e), 'server.securityReview.blockedNotUndone', breve(e));
  } finally { r.via(); }
});

test('giro 11 (T5): gancio scaduto e nessun segreto: il commit e fatto ma l esito non dice «pulita», dice che il gancio era in corso', async () => {
  const r = repo();
  try {
    // The write cap leaves a slow public machine time to commit; the hook still outlasts it, and the last wait lets the hook end.
    tocca(r); gancio(r.base, 'post-commit', 'sleep 15');
    const e = await preparato(servizio(r, { timeoutScritturaMs: 8000 }));
    assert.equal(e.ok, true, breve(e));
    assert.equal(e.gancioScaduto, true);
    assert.notEqual(chiave(e), 'server.securityReview.cleanByModel', breve(e));
    assert.equal(chiave(e), 'server.securityReview.cleanHookTimedOut', breve(e));
    assert.equal(e.revisioneSicurezza.pulita, false);
    await attendi(9000);
  } finally { r.via(); }
});

test('giro 11 (X17): il post-commit fa due commit su main, il primo col segreto nell autore: main torna alla base', async () => {
  const r = repo();
  try {
    tocca(r);
    gancio(r.base, 'post-commit', `git -c core.hooksPath=/nonesiste commit -q --allow-empty -m uno --author="${K2} <a@e.invalid>" && git -c core.hooksPath=/nonesiste commit -q --allow-empty -m due`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(r.g('rev-parse', 'main').trim(), r.testa);
    assert.deepEqual(refsColSegreto(r), []);
  } finally { r.via(); }
});

test('giro 11 (X19): un commit arrivato durante la revisione ha il segreto nell autore: il commit si blocca', async () => {
  const r = repo();
  try {
    tocca(r);
    const durante = () => { const c = r.g('-c', `user.name=${K2}`, 'commit-tree', `${r.testa}^{tree}`, '-p', r.testa, '-m', 'z').trim(); r.g('update-ref', 'refs/heads/main', c); };
    const e = await preparato(servizio(r), revisore(durante));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.bloccato, 'segreto', breve(e));
  } finally { r.via(); }
});

test('giro 11 (X1): ramo copia dei ganci col segreto in un intestazione mergetag (righe di continuazione): copia si toglie', async () => {
  const r = repo();
  try {
    tocca(r);
    const corpo = `tree $t\\nparent $p\\nauthor a <a@e.invalid> 1 +0000\\ncommitter a <a@e.invalid> 1 +0000\\nmergetag object $p\\n type commit\\n tag ts\\n tagger a <a@e.invalid> 1 +0000\\n \\n ${K2}\\n\\nx\\n`;
    gancio(r.base, 'post-commit', `t=$(git rev-parse HEAD^{tree}) && p=$(git rev-parse HEAD) && c=$(printf "${corpo}" | git hash-object --literally -t commit -w --stdin) && git branch copia $c`);
    const e = await preparato(servizio(r));
    assert.equal(e.ok, false, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false);
  } finally { r.via(); }
});

test('giro 11 (T5): cleanHookTimedOut dice il vero (gancio scaduto, non «pulita»), in italiano e in inglese', () => {
  for (const l of ['it', 'en']) {
    const t = TESTI[l]['server.securityReview.cleanHookTimedOut'];
    assert.ok(typeof t === 'string' && t.includes('{locali}'), `${l}: ${t}`);
  }
});
