/*
 * 20/12/2026 (0.2.10): Doctor kept the raw message of git and gh: an address with a user and a password, or a key, could be read there.
 * One point for every error, `safeDiagnosticDetail`: the secrets go out BEFORE the cut at 240. All the secrets here are fake.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getDiagnosticProblem, toPublicProblem } from '../src/public-problem.mjs';

let n = 0;
const dettaglio = (message, code = 'GIT_COMMAND_FAILED') => getDiagnosticProblem(toPublicProblem({ code, message }, { requestId: `dettaglio-${n += 1}` }).doctorReference).detail;
const GHP = `ghp_${'aB3dE5fG7h'.repeat(4).slice(0, 36)}`;
const PAT = `github_pat_${'a1B2c3D4e5'.repeat(8)}`;

test('DETTAGLIO-01: the credentials of an address never reach Doctor, whatever the error', () => {
  for (const code of ['GIT_COMMAND_FAILED', 'GIT_PULL_FAILED', 'GIT_HUNK_FAILED', 'GH_COMMAND_FAILED', 'GH_EXTRACT_FAILED', 'GIT_PUSH_REJECTED', 'ENOENT', undefined]) {
    for (const prima of ['anna:finta', 'anna:p@ss', 'anna:p/w@x', 'anna:12/34x', 'parolafinta', ':finta', GHP, `x-access-token:${GHP}`, 'git:finta', 'git@x:finta']) {
      assert.equal(dettaglio(`fatal: unable to access 'https://${prima}@example.com/a/b.git/': 403`, code), "fatal: unable to access 'https://example.com/a/b.git/': 403", `${code} ${prima}`);
    }
  }
  assert.equal(dettaglio('from https://a:b@one.example/x to ssh://c:d@two.example/y'), 'from https://one.example/x to ssh://two.example/y', 'every address');
});

test('DETTAGLIO-02: a key in the text is masked, the rest stays', () => {
  for (const chiave of [GHP, PAT]) {
    assert.equal(dettaglio(`remote: bad token ${chiave} for this repo`), 'remote: bad token [redacted] for this repo');
    assert.equal(dettaglio(`gh: ${chiave}`, 'GH_COMMAND_FAILED'), 'gh: [redacted]');
  }
});

test('DETTAGLIO-03: a secret across a cut does not leave its first half', () => {
  for (const chiave of [GHP, PAT, `https://anna:${'finta'.repeat(12)}@example.com/x`]) {
    const inizio = chiave.slice(0, 12);
    for (let prima = 200; prima < 240; prima += 1) {
      const visto = dettaglio(`${'b'.repeat(prima - 1)} ${chiave} end`);
      assert.equal(visto.includes(inizio), false, `at ${prima}: ${visto.slice(-40)}`);
      assert.ok(visto.length <= 240);
    }
    // the wide cut: the text before it shrinks, so its edge could come into view
    for (let prima = 4000; prima < 4097; prima += 1) {
      const visto = dettaglio(`start${' '.repeat(prima)}${chiave} end`);
      assert.equal(visto.includes(inizio), false, `at ${prima}: ${visto}`);
      assert.ok(visto.startsWith('start'));
    }
  }
});

test('DETTAGLIO-03b: a quoted password with spaces across the cut, and a text that shrinks, are read before the cut', () => {
  for (let prima = 200; prima < 240; prima += 1) assert.equal(dettaglio(`${'b'.repeat(prima - 1)} db_password: "correct horse battery staple" end`).includes('correct'), false, `at ${prima}`);
  assert.equal(dettaglio(`one${' '.repeat(400)}two`), 'one two');
});

test('DETTAGLIO-04: a normal message is the same as before', () => {
  for (const uguale of [
    "fatal: not a git repository (or any of the parent directories): .git",
    "error: patch failed: src/app.js:12 error: src/app.js: patch does not apply",
    "fatal: unable to access 'https://github.com/example/repo.git/': Could not resolve host: github.com",
    "fatal: unable to access 'http://localhost:3000/@scope/pkg.git/': The requested URL returned error: 404",
    "GET https://registry.example/@scope/pkg@1.2.3 404",
    "fatal: could not read from ssh://git@github.com/example/repo.git",
    "git@github.com: Permission denied (publickey).",
    "error: The branch 'feature/token-page' is not fully merged. If you are sure, run 'git branch -D feature/token-page'.",
    "fatal: Authentication failed for 'https://github.com/example/repo.git/'",
    "error: pathspec '0123456789abcdef0123456789abcdef01234567' did not match any file(s) known to git",
    "stash@{0}: WIP on main: 1a2b3c4 fix: password page",
    "gh: Not Found (HTTP 404)",
  ]) assert.equal(dettaglio(uguale), uguale);
  assert.equal(dettaglio('  one\n two\t three  '), 'one two three');
  assert.equal(dettaglio('cannot open /home/anna/x.key now'), 'cannot open [path] now');
  assert.equal(dettaglio('x'.repeat(300)), 'x'.repeat(240));
});

test('DETTAGLIO-05: a huge message is fast', () => {
  dettaglio('warm up https://a:b@c/d');
  for (const pezzo of ['error: x ', 'a', ' ', '://a:b', '://a:b@', 'https://', '@', 'password="', '-----BEGIN ' + 'PRIVATE KEY-----', `${GHP} `]) {
    const testo = pezzo.repeat(Math.ceil(5_000_000 / pezzo.length));
    const tempi = [0, 1, 2].map(() => { const da = performance.now(); assert.ok(dettaglio(testo).length <= 240); return performance.now() - da; });
    // Measured under 5 ms each (22/12/2026); the defect, a pattern that reads the 5 MB again from every position, takes many seconds.
    assert.ok(Math.min(...tempi) < 500, `${JSON.stringify(pezzo.slice(0, 12))}: ${tempi.map(Math.round)} ms`);
  }
});

test('DETTAGLIO-06: an error without a readable message gives an empty detail, never a throw', () => {
  for (const message of [undefined, null, 7, {}, '']) assert.equal(dettaglio(message), '');
  for (const errore of [undefined, null, 'text', {}]) assert.equal(getDiagnosticProblem(toPublicProblem(errore, { requestId: `senza-${n += 1}` }).doctorReference).detail, '');
  assert.equal(typeof dettaglio('\ud800 https://\udc00:x@y \u0000'), 'string');
});

test('DETTAGLIO-07: one copy only: the refused push uses the same cleaning', () => {
  const sorgente = readFileSync(new URL('../src/motivi-dell-invio.mjs', import.meta.url), 'utf8');
  assert.equal(sorgente.includes('oscuraFormeDiSegretoNellaProsa'), false);
});
