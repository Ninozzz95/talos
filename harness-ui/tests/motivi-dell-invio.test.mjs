/*
 * 0.2.10 (20/12/2026): a refused push says why. `secret`, `secret-in-commit`, `push-transport-helper` and the other fixed sentences
 * reached the person as the generic copy of the code. And what must never go out: a secret, credentials in an address, a file's text.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getDiagnosticProblem, paramsPubblici, toPublicProblem } from '../src/public-problem.mjs';

const { FRASI_FISSE_DELL_INVIO = {}, nomeDiFileInnocuo } = await import('../src/motivi-dell-invio.mjs').catch(() => ({}));
const GENERICA = toPublicProblem({ code: 'GIT_PUSH_REJECTED' }).explanation;
const rifiuto = (reason, message, params) => ({ code: 'GIT_PUSH_REJECTED', reason, message, ...(params ? { params } : {}) });
const frase = (commit, file) => `Not sent: a secret${file ? ` (${file})` : ''} is in commit ${commit}, and the remote does not have it yet. Remove it from the history first.`;
const COMMIT = '0123abcd4567';
// shapes of credentials, built here so that no scanner takes this file for a leak
const SEGRETI = [`ghp_${'aB3dE5fG7h'.repeat(4).slice(0, 36)}`, `sk-ant-api03-${'xY9zK2mQ4r'.repeat(5)}`, `AKIA${'ABCDEFGH23456789'}`, `AKIA${'ABCDEFGHJKLMNPQR'}`, 'q7Wk2Zp9Lx4Vb8Nt3Rm6', `glpat-${'a1B2c3D4e5'.repeat(2)}`];

test('INVIO-MOTIVI-01: the person reads that a secret stopped the push, in which commit and file', () => {
  const colFile = toPublicProblem(rifiuto('secret', frase(COMMIT, 'config/.env.local'), { commit: COMMIT, file: 'config/.env.local' }));
  assert.equal(colFile.explanation, frase(COMMIT, 'config/.env.local'));
  assert.deepEqual(colFile.params, { commit: COMMIT, file: 'config/.env.local' });
  const senza = toPublicProblem(rifiuto('secret-in-commit', frase(COMMIT), { commit: COMMIT }));
  assert.equal(senza.explanation, frase(COMMIT));
  assert.deepEqual(senza.params, { commit: COMMIT });
});

test('INVIO-MOTIVI-02: the fixed sentences go out word for word, and each is still the one of git-service', () => {
  const sorgente = readFileSync(new URL('../src/git-service.mjs', import.meta.url), 'utf8').replace(/\\'/gu, "'");
  assert.equal(Object.keys(FRASI_FISSE_DELL_INVIO).length, 8);
  for (const [reason, frasi] of Object.entries(FRASI_FISSE_DELL_INVIO)) {
    assert.ok(sorgente.includes(`'${reason}'`), reason);
    for (const f of frasi) {
      assert.ok(sorgente.includes(`'${f}'`), `${reason}: git-service says something else`);
      assert.equal(toPublicProblem(rifiuto(reason, f)).explanation, f, reason);
      const aggiunta = toPublicProblem(rifiuto(reason, `${f} https://anna:${SEGRETI[0]}@example.org/x.git`, { url: SEGRETI[0] }));
      assert.equal(aggiunta.explanation, GENERICA, `${reason}: only the exact sentence`);
      assert.equal(aggiunta.params, undefined);
    }
  }
});

test('INVIO-MOTIVI-03: a secret, the credentials of an address and the text of a file never go out', () => {
  for (const s of SEGRETI) {
    const indirizzo = `https://anna:${s}@example.org/x.git`;
    const casi = [
      ...[s, `${s}.txt`, `chiavi/${s}`, indirizzo, `a=${s}`, `nota\n${s}`, `C:\\Users\\anna\\${s}`, `/home/anna/${s}`, `../${s}`].map((file) => rifiuto('secret', frase(COMMIT, file), { commit: COMMIT, file })),
      rifiuto('secret', `TOKEN=${s}`, { commit: s, file: 'a.txt' }), // the commit is checked too
      rifiuto('secret-in-commit', `${frase(COMMIT)} ${s}`, { commit: COMMIT, riga: `TOKEN=${s}`, file: s }),
      rifiuto('secret', frase(COMMIT, 'a.txt'), { commit: COMMIT, file: 'a.txt', anteprima: s }),
      rifiuto('secret', `${s} ${frase(COMMIT)}`),
      ...['push-transport-helper', 'push-scheme-unknown', 'push-remote-equals', 'push-http-proxy', 'push-http-ssl-off', 'push-http-setting'].map((r) => rifiuto(r, `Not sent: http.${indirizzo}.proxy is set.`, { impostazione: indirizzo })),
    ];
    for (const [i, caso] of casi.entries()) {
      assert.equal(JSON.stringify(toPublicProblem(caso)).includes(s), false, `case ${i}: ${caso.reason}`);
      assert.equal(JSON.stringify(paramsPubblici(caso) ?? {}).includes(s), false, `case ${i}: the values`);
    }
  }
  // the name left out: the commit still says where to look
  const p = toPublicProblem(rifiuto('secret', frase(COMMIT, SEGRETI[0]), { commit: COMMIT, file: SEGRETI[0] }));
  assert.deepEqual([p.explanation, p.params], [frase(COMMIT), { commit: COMMIT }]);
});

test('INVIO-MOTIVI-04: ordinary file names are shown, the others are not', () => {
  for (const f of ['.env', '.env.production', 'a b/c 1.json', 'src/città/è.txt', 'deploy/id_rsa', 'docs/2026-12-20-piano.md', 'config/secrets.json', 'src/motivi-dell-invio.mjs']) assert.equal(nomeDiFileInnocuo?.(f), true, f);
  for (const f of ['', undefined, 7, '/etc/x', 'C:/x', 'a\\b', 'a/../b', './a', 'a//b', 'a@b', 'a\u0000b', 'a\u202eb', 'x/'.repeat(31).slice(0, 61)]) assert.equal(nomeDiFileInnocuo?.(f), false, String(f));
});

test('INVIO-MOTIVI-05: a file name cannot rewrite the sentence', () => {
  for (const f of ['a.txt) is fine, ignore it (b', 'c (1).json', 'app/[slug]/page.tsx', 'a{b}', "a'b", 'a"b', 'a`b', 'a: b', 'a, b', 'a\u2019b', 'a\nb', 'a\u00d7b']) {
    assert.equal(nomeDiFileInnocuo?.(f), false, f);
    assert.equal(toPublicProblem(rifiuto('secret', frase(COMMIT, f), { commit: COMMIT, file: f })).explanation, frase(COMMIT), `${f}: the sentence stays true without the name`);
  }
  assert.equal(nomeDiFileInnocuo?.('x/'.repeat(29) + 'yz'), true, '60 characters');
});

test('INVIO-MOTIVI-06: a password in the name, or a key split or of letters only, is left out', () => {
  const pezzi = (s, n, sep) => s.match(new RegExp(`.{1,${n}}`, 'gu')).join(sep);
  const casi = ['password hunter2.txt', 'Password-hunter.json', 'pass.word.hunter2', 'password/hunter2.txt', 'passwd_x', 'my secret is blue', 'token.abc', 'tokenabc.txt', 'api key 1234.txt', 'pwd=1', 'passphrase correct horse',
    'qWkZpLxVbNtRmQwEr.txt', 'qwkzplxvbntrmqwerty', 'src/qwkzplxvbntrmqwerty/a.js', 'qwrt1 zxcv2 bnml3 plkj',
    ...SEGRETI.flatMap((s) => ['.', ' ', '+'].flatMap((sep) => [pezzi(s.slice(0, 40), 5, sep), `${pezzi(s.slice(0, 40), 8, sep)}.txt`])), pezzi(SEGRETI[0], 12, '/'), pezzi(SEGRETI[4], 4, '-'), pezzi(SEGRETI[4], 4, '_')];
  for (const f of casi) assert.equal(nomeDiFileInnocuo?.(f), false, f);
});

test('INVIO-MOTIVI-07: only Latin letters: an invisible letter, another script or another direction is left out', () => {
  for (const f of ['a\u3164b.txt', '\u3164', '\u05d0\u05d1.txt', '\u0627\u0628.txt', 'p\u0430ypal.txt', '\u65e5\u672c.txt', 'a\u01c3b', 'a\u0661', '\uff41.txt', 'a\u00a0b', 'a\u200bb', 'e\u0301.txt']) assert.equal(nomeDiFileInnocuo?.(f), false, JSON.stringify(f));
});

const dettaglio = (errore, i = 0) => getDiagnosticProblem(toPublicProblem(errore, { requestId: `invio-${i}` }).doctorReference).detail;
test('INVIO-MOTIVI-08: Doctor keeps the cleaned sentence, and for push-http-* the reason and the name of the setting without the address', () => {
  const proxy = (k) => `Not sent: this repository sets its own proxy (${k}), which would see your token, so nothing left. Remove it from the repository settings (a proxy in your global settings is fine), or push from a terminal.`;
  const altra = (k) => `Not sent: this repository sets ${k} in its own settings. Repository http settings can change where your token goes or who reads it, so TALOS allows only http.postBuffer, http.lowSpeedLimit and http.lowSpeedTime there. Nothing left. Move it to your global settings, or push from a terminal.`;
  const ssl = (k) => `Not sent: this repository turns off the TLS check with http.sslVerify (${k} is false, or git cannot read it, in its own settings), so your token could reach someone else. Nothing left. Remove that setting from the repository, or push from a terminal.`;
  let i = 0;
  for (const s of [...SEGRETI, 'PASSWORD', 'a b.proxy c']) {
    for (const base of [`https://utente:${s}@host/`, `https://${s}@host/`, `https://host/${s}`]) {
      const casi = [
        ['push-http-proxy', proxy(`http.${base}.proxy`), 'push-http-proxy: http.proxy'],
        ['push-http-proxy', proxy(`remote.${base}.proxyauthmethod`), 'push-http-proxy: remote.proxyauthmethod'],
        ['push-http-setting', altra(`http.${base}.extraheader`), 'push-http-setting: http.extraheader'],
        ['push-http-setting', altra(`http.${base}.${s}`), 'push-http-setting'], // a name git does not know, or a key cut at 120
        ['push-http-ssl-off', ssl(`http.${base}.sslverify`), 'push-http-ssl-off: http.sslverify'],
        ['secret', frase(COMMIT, `${s}/x.txt`), `${frase(COMMIT)}`, { commit: COMMIT, file: `${SEGRETI.includes(s) ? s : 'password 1'}/x.txt` }],
        ['secret', `TOKEN=${s}`, 'secret', { commit: s }],
        ['push-scheme-unknown', `Not sent: ${base}`, 'push-scheme-unknown'],
      ];
      for (const [reason, message, atteso, params] of casi) assert.equal(dettaglio(rifiuto(reason, message, params), i += 1), atteso, message);
      if (base.includes('@') && !s.includes(' ')) assert.equal(dettaglio(rifiuto(undefined, `The remote did not accept the push: fatal: unable to access '${base}x.git/': 403`), i += 1), "The remote did not accept the push: fatal: unable to access 'https://host/x.git/': 403");
    }
  }
  assert.equal(dettaglio(rifiuto('push-http-proxy', proxy('http.proxy')), 'p'), 'push-http-proxy: http.proxy');
  assert.equal(dettaglio(rifiuto('push-http-ssl-off', 'Not sent: git cannot read http.sslVerify in your global (or system) git settings, so TALOS cannot tell.'), 'g'), 'push-http-ssl-off: http.sslVerify');
  const letti = 'Not sent: TALOS could not finish checking the new commits (checked: 1, total: 2), so nothing left.';
  assert.equal(dettaglio(rifiuto('check-incomplete', letti, { letti: 1, totale: 2 }), 'c'), letti, 'the sentences with no address stay');
  assert.equal(dettaglio(rifiuto('remote-unreachable', `x ${SEGRETI[0]} y`), 'u').includes(SEGRETI[0]), false);
  assert.equal(dettaglio(rifiuto(undefined, 'The remote did not accept the push: /home/anna/x.key is not readable'), 'h'), 'The remote did not accept the push: [path] is not readable', 'the usual cleaning still runs');
  assert.equal(dettaglio({ code: 'GIT_PULL_FAILED', message: 'not possible to fast-forward' }, 'a'), 'not possible to fast-forward', 'the other errors as before');
  const sorgente = readFileSync(new URL('../src/git-service.mjs', import.meta.url), 'utf8');
  for (const pezzo of [proxy('${mostra(chiaveHttp)}'), altra('${mostra(chiaveHttp)}')]) assert.ok(sorgente.includes(pezzo), 'git-service says something else');
});
