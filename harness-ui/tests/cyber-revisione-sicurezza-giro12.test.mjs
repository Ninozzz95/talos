// Giro 12 di A2 di TALOS Cyber (16/12/2026), i reperti della verifica del giro 11: il segreto in una finta intestazione di firma
// gpgsig / gpgsig-sha256 di un commit o di un tag passava con ok:true (G1, G2, G3, G4, G6); invia() spingeva un commit col segreto
// rimesso sul ramo da un processo dei ganci dopo il blocco (I1); e le prove che mancavano per i mutanti vivi del giro 11 (M15, Y4,
// Y10, Y11, Y18). Le firme "vere" qui sono di forma vera (armatura PGP, SSHSIG) ma fatte di byte finti: niente gpg, niente chiavi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';

/* A2 giro 14 (C3): `invia` esige il `visto` della carta; qui la carta e letta subito prima, come la mostra la scheda */
const vistoOra = async (svc, sessionId, remoto) => { const s = await svc.sincronizzazione({ sessionId }); const nome = remoto ?? s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc, a) => svc.invia({ ...a, visto: a.visto ?? await vistoOra(svc, a.sessionId, a.remoto) });

const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r12-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudi = [];
  const nudo = () => { const n = mkdtempSync(join(tmpdir(), 'talos-a2r12-nudo-')); nudi.push(n); execFileSync('git', ['init', '-q', '--bare', n]); return n.replace(/\\/gu, '/'); };
  return { base, g, nudo, testa: g('rev-parse', 'HEAD').trim(), via: () => { for (const x of [base, ...nudi]) rmSync(x, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = () => creaRevisoreAlCommit({ chiediAlModello: async () => '{"findings":[]}' });
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const preparato = async (s) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: revisore() });
const tocca = (r) => { writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js'); };
const SEGRETO = `mkdir -p zz && echo 'const J = "${K2}";' > zz/k.js && git add zz`;
const chiave = (e) => e?.revisioneSicurezza?.avviso?.chiave;
const testoDi = (g, x) => {
  let t = g('log', '-p', '--text', '--format=%an %ae %cn %ce %B', x);
  if (g('cat-file', '-t', x).trim() === 'tag') t += g('cat-file', 'tag', x);
  for (const c of g('rev-list', x).split('\n').filter(Boolean)) t += g('cat-file', 'commit', c);
  return t;
};
const refsColSegreto = (r) => r.g('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean).filter((x) => testoDi(r.g, x).includes(K2));
const esiste = (r, ref) => { try { r.g('rev-parse', '--verify', '-q', ref); return true; } catch { return false; } };
const breve = (e) => JSON.stringify(e).slice(0, 500);
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
const nelRemoto = (nudo) => { try { return execFileSync('git', ['--git-dir', nudo, 'log', '-p', '--all', '--format=%B'], { encoding: 'utf8' }).includes(K2); } catch { return false; } };

/* byte finti ma stabili (sha512 a catena) in base64 a righe, come le firme vere */
const byteFinti = (seme, n) => { const pezzi = []; let h = Buffer.from(seme); while (Buffer.concat(pezzi).length < n) { h = createHash('sha512').update(h).digest(); pezzi.push(h); } return Buffer.concat(pezzi).subarray(0, n); };
const righe = (b64, l) => b64.match(new RegExp(`.{1,${l}}`, 'gu'));
const firmaPgp = (seme) => {
  const b = byteFinti(seme, 566);
  const crc = createHash('sha256').update(b).digest().subarray(0, 3).toString('base64');
  return ['-----BEGIN PGP SIGNATURE-----', '', ...righe(b.toString('base64'), 64), `=${crc}`, '-----END PGP SIGNATURE-----'];
};
const firmaSsh = (seme) => ['-----BEGIN SSH SIGNATURE-----', ...righe(Buffer.concat([Buffer.from('SSHSIG\u0000\u0000\u0000\u0001'), byteFinti(seme, 300)]).toString('base64'), 70), '-----END SSH SIGNATURE-----'];
const firmaColSegreto = () => ['-----BEGIN PGP SIGNATURE-----', '', K2, '-----END PGP SIGNATURE-----'];
/* il file con l intestazione di firma (prima riga col nome, poi righe di continuazione), che il gancio inserisce dopo committer */
const fileFirma = (r, nome, intestazione, corpo) => { const p = join(r.base, '.git', nome); writeFileSync(p, `${intestazione} ${corpo[0]}\n${corpo.slice(1).map((x) => ` ${x}`).join('\n')}\n`); return `.git/${nome}`; };
const conFirma = (f) => `awk -v f=${f} '{print} /^committer /{while((getline l < f)>0) print l}'`;
const tagConFirma = (f, nome) => `o=$(git rev-parse HEAD); { printf 'object %s\\ntype commit\\ntag ${nome}\\ntagger T <t@e.invalid> 0 +0000\\n' $o; cat ${f}; printf '\\nrel\\n'; } > .git/t.txt; c=$(git hash-object -t tag -w .git/t.txt 2>/dev/null || git hash-object -t tag -w --literally .git/t.txt) && git update-ref refs/tags/${nome} $c`;

test('giro 12 (G1): il post-commit riscrive main con una finta intestazione gpgsig col segreto: mai ok, main torna alla base', async () => {
  const r = repo();
  try {
    tocca(r); const f = fileFirma(r, 'f.txt', 'gpgsig', firmaColSegreto());
    gancio(r.base, 'post-commit', `c=$(git cat-file commit HEAD | ${conFirma(f)} | git hash-object -t commit -w --stdin) && git update-ref refs/heads/main $c`);
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.deepEqual(refsColSegreto(r), [], breve(e));
  } finally { r.via(); }
});

for (const [nome, intestazione] of [['G2', 'gpgsig'], ['G3', 'gpgsig-sha256']]) {
  test(`giro 12 (${nome}): ramo copia dei ganci col segreto in un intestazione ${intestazione}: copia si toglie, mai ok`, async () => {
    const r = repo();
    try {
      tocca(r); const f = fileFirma(r, 'f.txt', intestazione, firmaColSegreto());
      gancio(r.base, 'post-commit', `k=$(git commit-tree HEAD^{tree} -p HEAD -m x) && c=$(git cat-file commit $k | ${conFirma(f)} | git hash-object -t commit -w --stdin) && git branch copia $c`);
      const e = await preparato(servizio(r));
      assert.notEqual(e.ok, true, breve(e));
      assert.equal(esiste(r, 'refs/heads/copia'), false, breve(e));
      assert.deepEqual(refsColSegreto(r), [], breve(e));
    } finally { r.via(); }
  });
}

test('giro 12 (G4): commit-tree -S con un gpg.program finto che firma col segreto: la copia firmata si toglie', async () => {
  const r = repo();
  try {
    tocca(r);
    const p = join(r.base, '.git', 'finto-gpg.sh');
    writeFileSync(p, `#!/bin/sh\ncat >/dev/null\necho "[GNUPG:] SIG_CREATED D 1 8 00 1 X" >&2\nprintf -- '-----BEGIN PGP SIGNATURE-----\\n\\n${K2}\\n-----END PGP SIGNATURE-----\\n'\n`, { mode: 0o755 });
    gancio(r.base, 'post-commit', `c=$(git -c gpg.program="${p.replace(/\\/gu, '/')}" commit-tree -S HEAD^{tree} -p HEAD -m x) && git branch copia $c`);
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false, breve(e));
  } finally { r.via(); }
});

test('giro 12 (G6): tag dei ganci con intestazione gpgsig-sha256 col segreto: il tag si toglie, mai ok', async () => {
  const r = repo();
  try {
    tocca(r); const f = fileFirma(r, 'f.txt', 'gpgsig-sha256', firmaColSegreto());
    gancio(r.base, 'post-commit', tagConFirma(f, 'tq'));
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/tags/tq'), false, breve(e));
  } finally { r.via(); }
});

test('giro 12 (falsi positivi): firme PGP e SSH di forma vera su main, su una copia e su due tag non bloccano niente', async () => {
  const r = repo();
  try {
    tocca(r);
    const a = fileFirma(r, 'a.txt', 'gpgsig', firmaPgp('uno'));
    const b = fileFirma(r, 'b.txt', 'gpgsig-sha256', firmaSsh('due'));
    const c = fileFirma(r, 'c.txt', 'gpgsig-sha256', firmaPgp('tre'));
    writeFileSync(join(r.base, '.git', 'corpo.txt'), `${firmaSsh('quattro').join('\n')}\n`);
    gancio(r.base, 'post-commit', [
      `m=$(git cat-file commit HEAD | ${conFirma(a)} | git hash-object -t commit -w --stdin) && git update-ref refs/heads/main $m`,
      `k=$(git commit-tree HEAD^{tree} -p HEAD -m x) && c=$(git cat-file commit $k | ${conFirma(b)} | git hash-object -t commit -w --stdin) && git branch copia $c`,
      tagConFirma(c, 'tv'),
      `o=$(git rev-parse HEAD); { printf 'object %s\\ntype commit\\ntag ts\\ntagger T <t@e.invalid> 0 +0000\\n\\nrel\\n' $o; cat .git/corpo.txt; } > .git/u.txt; u=$(git hash-object -t tag -w .git/u.txt) && git update-ref refs/tags/ts $u`,
    ].join('\n'));
    const e = await preparato(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(chiave(e), 'server.securityReview.cleanByModel', breve(e));
    assert.match(r.g('cat-file', 'commit', 'main'), /^gpgsig -----BEGIN PGP SIGNATURE-----$/mu);
    assert.match(r.g('cat-file', 'commit', 'copia'), /^gpgsig-sha256 -----BEGIN SSH SIGNATURE-----$/mu);
    for (const t of ['refs/tags/tv', 'refs/tags/ts']) assert.equal(esiste(r, t), true, `${t} ${breve(e)}`);
  } finally { r.via(); }
});

test('giro 12 (Y11): ramo copia col segreto dopo il 200esimo carattere del messaggio: copia si toglie', async () => {
  const r = repo();
  try {
    tocca(r); writeFileSync(join(r.base, '.git', 'msg.txt'), `titolo\n\n${'parole innocue '.repeat(30)}\nconst J = "${K2}";\n`);
    gancio(r.base, 'post-commit', 'k=$(git commit-tree HEAD^{tree} -p HEAD -F .git/msg.txt) && git branch copia $k');
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false, breve(e));
  } finally { r.via(); }
});

test('giro 12 (Y10, C2): 50 tag annotati e poi un tag z col segreto nel messaggio: mai ok pulito, z si toglie o si dice', async () => {
  const r = repo();
  try {
    tocca(r); gancio(r.base, 'post-commit', `for i in $(seq 10 59); do git tag -a -m t$i a$i HEAD; done; git tag -a -m 'const J = "${K2}";' z HEAD`);
    const e = await preparato(servizio(r));
    const detto = String(e?.revisioneSicurezza?.avviso?.params?.refs ?? '').includes('refs/tags/z');
    assert.ok(!(e.ok === true && chiave(e) === 'server.securityReview.cleanByModel'), breve(e));
    assert.ok(!esiste(r, 'refs/tags/z') || detto, breve(e));
  } finally { r.via(); }
});

test('giro 12 (M15, Y4, C15): un commit dei ganci con 2001 file (segreto nell ultimo) su due rami: mai ok, i due rami si tolgono o si dicono', async () => {
  const r = repo();
  const x = mkdtempSync(join(tmpdir(), 'talos-a2r12-x-'));
  try {
    mkdirSync(join(x, 'd', 's'), { recursive: true });
    for (let i = 0; i < 2000; i += 1) writeFileSync(join(x, 'd', 's', `f${String(i).padStart(5, '0')}.txt`), `x${i}\n`);
    mkdirSync(join(x, 'zz')); writeFileSync(join(x, 'zz', 'k.js'), `const K = "${K2}";\n`);
    const env = { ...process.env, GIT_INDEX_FILE: join(r.base, '.git', 'idx2') };
    execFileSync('git', ['--work-tree', x, 'add', '-A'], { cwd: r.base, env });
    const albero = execFileSync('git', ['write-tree'], { cwd: r.base, env, encoding: 'utf8' }).trim();
    tocca(r); gancio(r.base, 'post-commit', `k=$(git commit-tree ${albero} -p HEAD -m x) && git branch c1 $k && git branch c2 $k`);
    // 2001 file: su un computer pubblico lento la prova sfiora i 60 s di serie, e qui non si misura quel tetto.
    const e = await preparato(servizio(r, { timeoutScritturaMs: 300_000 }));
    assert.notEqual(e.ok, true, breve(e));
    const detti = String(e?.revisioneSicurezza?.avviso?.params?.refs ?? '');
    for (const ramo of ['refs/heads/c1', 'refs/heads/c2']) assert.ok(!esiste(r, ramo) || detti.includes(ramo), `${ramo} ${breve(e)}`);
  } finally { rmSync(x, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); r.via(); }
});

test('giro 12 (Y18): commit dei percorsi con gancio scaduto: l esito non dice «pulita», dice che il gancio era in corso', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 3;\n'); gancio(r.base, 'post-commit', 'sleep 15');
    // The write cap leaves a slow public machine time to commit; the hook still outlasts it, and the last wait lets the hook end.
    const s = servizio(r, { timeoutScritturaMs: 8000 });
    const e = await s.commit({ sessionId: 's', percorsi: ['a.js'], messaggio: 'm', revisore: revisore() });
    assert.equal(e.ok, true, breve(e));
    assert.equal(e.gancioScaduto, true, breve(e));
    assert.equal(chiave(e), 'server.securityReview.cleanHookTimedOut', breve(e));
    assert.equal(e.revisioneSicurezza.pulita, false, breve(e));
    await attendi(9000);
  } finally { r.via(); }
});

test('giro 12 (I1): dopo il blocco un processo dei ganci rimette main sul segreto: invia() non spinge, ok:false, il remoto resta pulito', async () => {
  const r = repo();
  try {
    const n = r.nudo(); r.g('remote', 'add', 'origin', n); r.g('push', '-q', '-u', 'origin', 'main');
    tocca(r); gancio(r.base, 'pre-commit', SEGRETO);
    // The process acts when the test says so, after the block: a fixed pause ended before the block on a busy machine, and the block undid it.
    gancio(r.base, 'post-commit', 'k=$(git rev-parse HEAD); ( n=0; while [ ! -f .git/adesso ] && [ $n -lt 300 ]; do sleep 0.2; n=$((n+1)); done; git update-ref refs/heads/main $k ) >/dev/null 2>&1 &');
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(refsColSegreto(r).includes('refs/heads/main'), false, 'the block took the secret off main first');
    writeFileSync(join(r.base, '.git', 'adesso'), 'x');
    for (const fine = Date.now() + 60_000; Date.now() < fine && !refsColSegreto(r).includes('refs/heads/main');) await attendi(200);
    assert.equal(refsColSegreto(r).includes('refs/heads/main'), true, 'il processo dei ganci ha rimesso main sul segreto');
    const p = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(p.ok, false, breve(p));
    assert.equal(p.motivo, 'segreto', breve(p));
    assert.equal(nelRemoto(n), false, breve(p));
  } finally { r.via(); }
});

test('giro 12 (I1): un commit col segreto fatto fuori da TALOS (albero, messaggio lungo, aggiunto e tolto): invia() non spinge niente', async () => {
  for (const tipo of ['albero', 'messaggio', 'aggiunto-e-tolto']) {
    const r = repo();
    try {
      const n = r.nudo(); r.g('remote', 'add', 'origin', n); r.g('push', '-q', '-u', 'origin', 'main');
      if (tipo === 'messaggio') { tocca(r); r.g('commit', '-q', '-m', `titolo\n\n${'x'.repeat(300)}\nconst J = "${K2}";`); }
      else { writeFileSync(join(r.base, 'k.js'), `const J = "${K2}";\n`); r.g('add', 'k.js'); r.g('commit', '-q', '-m', 'k'); }
      if (tipo === 'aggiunto-e-tolto') { r.g('rm', '-q', 'k.js'); r.g('commit', '-q', '-m', 'via'); }
      /* un ref remoto finto fatto in locale non scusa il commit: conta quello che il remoto ha davvero */
      r.g('update-ref', 'refs/remotes/origin/finto', 'HEAD');
      const p = await inviaVisto(servizio(r), { sessionId: 's' });
      assert.equal(p.ok, false, `${tipo} ${breve(p)}`);
      assert.equal(p.code, 'GIT_PUSH_REJECTED', `${tipo} ${breve(p)}`);
      assert.equal(p.motivo, 'segreto', `${tipo} ${breve(p)}`);
      assert.ok(Array.isArray(p.segreti) && p.segreti.length > 0 && p.segreti.every((x) => /^[0-9a-f]{40}$/u.test(x.commit)), `${tipo} ${breve(p)}`);
      assert.equal(nelRemoto(n), false, `${tipo} ${breve(p)}`);
    } finally { r.via(); }
  }
});

test('giro 12 (I1): invio pulito, tracciato e pubblicato: parte lo SHA letto, il tracciamento resta', async () => {
  const r = repo();
  try {
    const n = r.nudo(); r.g('remote', 'add', 'origin', n); r.g('push', '-q', '-u', 'origin', 'main');
    tocca(r); r.g('commit', '-q', '-m', 'due');
    const s = servizio(r);
    const p = await inviaVisto(s, { sessionId: 's' });
    assert.equal(p.ok, true, breve(p));
    assert.equal(p.commitInviato, r.g('rev-parse', 'HEAD').trim(), breve(p));
    assert.equal(execFileSync('git', ['--git-dir', n, 'rev-parse', 'main'], { encoding: 'utf8' }).trim(), p.commitInviato);
    r.g('checkout', '-q', '-b', 'nuovo'); writeFileSync(join(r.base, 'b.js'), 'const b = 1;\n'); r.g('add', 'b.js'); r.g('commit', '-q', '-m', 'b');
    const q = await inviaVisto(s, { sessionId: 's', remoto: 'origin' });
    assert.equal(q.ok, true, breve(q));
    assert.equal(q.pubblicato, true, breve(q));
    assert.equal(r.g('rev-parse', '--abbrev-ref', 'nuovo@{upstream}').trim(), 'origin/nuovo');
    assert.equal(execFileSync('git', ['--git-dir', n, 'rev-parse', 'nuovo'], { encoding: 'utf8' }).trim(), q.commitInviato);
  } finally { r.via(); }
});

test('giro 12 (Y12): ramo copia col segreto in un primo paragrafo che comincia con «object »: il corpo parte dalla PRIMA riga vuota, copia si toglie', async () => {
  const r = repo();
  try {
    tocca(r); writeFileSync(join(r.base, '.git', 'msg.txt'), `titolo\n\nobject const J = "${K2}";\n\nsecondo paragrafo\n`);
    gancio(r.base, 'post-commit', 'k=$(git commit-tree HEAD^{tree} -p HEAD -F .git/msg.txt) && git branch copia $k');
    const e = await preparato(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(esiste(r, 'refs/heads/copia'), false, breve(e));
  } finally { r.via(); }
});
