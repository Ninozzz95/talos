/*
 * 0.2.9, deposits that ask for a login on reading (401 also to ls-remote: every private deposit). The guard of round 27 compared the
 * fingerprint of the DEPOSIT with the one git computes in the NEUTRAL folder of the check: always different, quit=1, no push ever.
 * Real git, local http(s) server that answers 401, invented user and helper, git configuration only in files of this test. The helpers
 * write down everything they are given: the token of the person must never reach a helper that only the deposit defines.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync, spawn } from 'node:child_process';
import { createServer } from 'node:https';
import { createServer as createServerHttp } from 'node:http';
import { appendFileSync, existsSync, linkSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(realpathSync.native(mkdtempSync(join(process.env.TALOS_PROVA_TMP || tmpdir(), 'invio-priv-')))); // git matches `includeIf gitdir` on the real path
const GLOBALE = `${CASA}/.gitconfig`;
const VUOTO = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, ''); writeFileSync(VUOTO, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: VUOTO, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GCM_INTERACTIVE: 'never' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit } = await import('../src/git-service.mjs');
const { AREE } = await import('../frontend/src/i18n/testi/index.js');
const { accessoRifiutato, aiutantiDaFissare, elencoENomi, erroreDiGitPulito, fermoPrimaDellaRete, improntaFuoriDalDeposito, nienteInviato, nomiDelDeposito } = await import('../src/git-invio-accesso.mjs');
const { valoriPerLaCarta } = await import('../src/git-invio-carta.mjs');
const { righeDelProgramma } = await import('../frontend/src/components/righe-programma-invio.js');
const { ogniResolveFermaGit } = await import('../src/git-sonda-resolve.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }));

/* il certificato: con l'openssl del PATH o con quello che Git per Windows porta con se */
const execPath = barre(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim());
const certificato = ['openssl', `${execPath}/../../bin/openssl.exe`].some((exe) => spawnSync(exe, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${CASA}/k.pem`, '-out', `${CASA}/c.pem`, '-days', '2',
  '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { env: { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' }, stdio: 'ignore' }).status === 0 && existsSync(`${CASA}/c.pem`));

/* che cosa sa fare il git di questa macchina, chiesto a git senza passare dal codice di TALOS */
const sonda = (...chiavi) => spawnSync('git', [...chiavi.flatMap((k) => ['-c', k]), 'remote-https', 'https://x.invalid/r', 'https://x.invalid/r'], { cwd: CASA, input: 'capabilities\n', encoding: 'utf8', timeout: 20_000 }).stdout.includes('push');
const haOpenssl = sonda('http.sslBackend=openssl');
const colpito = haOpenssl && !sonda('http.sslBackend=openssl', 'http.curloptResolve=');
const haSchannel = sonda('http.sslBackend=schannel');
const senza = !certificato ? 'manca openssl per il certificato di prova' : !haOpenssl ? 'il git di questa macchina non ha il backend openssl' : false;
let deposito = null; // the bare deposit served now
let aperto = () => false; // which services need no login
let autorizzate = 0; let negate = 0; let connessioni = 0; let spia = 0;
const BASE = 'Basic ' + Buffer.from('tizio:finta').toString('base64');
const riga = (s) => (s.length + 4).toString(16).padStart(4, '0') + s;
function servi(q, s) {
  const servizio = /git-(upload|receive)-pack/u.exec(q.url)?.[0];
  if (q.headers.authorization) autorizzate += 1;
  if (!aperto(servizio) && q.headers.authorization !== BASE) { negate += 1; q.resume(); s.writeHead(401, { 'www-authenticate': 'Basic realm="prova"' }); s.end(); return; }
  const annuncio = q.url.includes('info/refs');
  s.writeHead(200, { 'content-type': 'application/x-' + servizio + '-' + (annuncio ? 'advertisement' : 'result') });
  if (annuncio) s.write(riga('# service=' + servizio + '\n') + '0000');
  const c = spawn('git', [servizio.slice(4), '--stateless-rpc', ...(annuncio ? ['--advertise-refs'] : []), deposito], { stdio: ['pipe', 'pipe', 'ignore'] });
  q.pipe(c.stdin); c.stdout.pipe(s);
}
const chiaro = createServerHttp(servi); chiaro.on('connection', () => { connessioni += 1; });
await new Promise((ok) => chiaro.listen(0, '127.0.0.1', ok));
const UH = 'http://127.0.0.1:' + chiaro.address().port + '/o/r.git';
let srv = null; let evil = null; let P = 1;
if (certificato) {
  const tls = { key: readFileSync(CASA + '/k.pem'), cert: readFileSync(CASA + '/c.pem') };
  srv = createServer(tls, servi); srv.on('connection', () => { connessioni += 1; });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  P = srv.address().port;
  evil = createServer(tls, servi); evil.on('connection', () => { spia += 1; });
  await new Promise((ok) => { evil.once('error', () => { evil = null; ok(); }); evil.listen(P, '127.0.0.9', ok); });
}
after(() => { for (const x of [srv, evil, chiaro]) { x?.closeAllConnections?.(); x?.close(); } });
const U = 'https://localhost:' + P + '/o/r.git';
const DIARIO = CASA + '/global-helper.log';
const DIARIO_DEPOSITO = CASA + '/deposit-helper.log';
const leggi = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
/* a helper that writes down its action and its whole input, then answers get with the given login (or with nothing) */
const aiutante = (diario, utente = 'tizio', parola = 'finta') => '!f() { echo "op=$1" >> "' + diario + '"; cat >> "' + diario + '"; ' + (utente ? 'test "$1" = get && { echo username=' + utente + '; echo password=' + parola + '; }; ' : '') + 'true; }; f';
const configura = (backend, { altro = '', helper = aiutante(DIARIO), casa = '' } = {}) => {
  writeFileSync(GLOBALE, '[http]\n' + (backend ? '\tsslBackend = ' + backend + '\n' : '') + '\tsslCAInfo = ' + CASA + '/c.pem\n\tschannelUseSSLCAInfo = true\n\tschannelCheckRevoke = false\n' + altro + '[credential]\n\thelper =\n' + casa);
  if (helper) execFileSync('git', ['config', '--file', GLOBALE, '--add', 'credential.helper', helper]);
};
function repo(u = U) {
  const radice = barre(mkdtempSync(CASA + '/r-'));
  const base = radice + '/w'; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(base + '/a.js', 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  deposito = radice + '/SUP.git'; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', deposito]);
  g('remote', 'add', 'origin', deposito); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  g('remote', 'set-url', 'origin', u);
  const testa = g('rev-parse', 'HEAD');
  return { base, g, testa, arrivato: () => execFileSync('git', ['rev-parse', 'main'], { cwd: deposito, encoding: 'utf8' }).trim() === testa };
}
async function invia(r, { vero = false, alControllo = null, alPush = null, alFill = null } = {}) {
  const rete = [];
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (o.ambiente) rete.push([...argomenti]);
    if (o.ambiente && argomenti.includes('ls-remote')) alControllo?.(o.ambiente);
    if (o.ambiente && argomenti.includes('push') && argomenti.includes('--porcelain')) alPush?.();
    if (argomenti.includes('fill')) alFill?.();
    const c = execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } }, (err, so, se) => {
      esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') });
    });
    c.stdin.on('error', () => {}); if (typeof o.ingresso === 'string') c.stdin.end(o.ingresso);
  });
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, ...(vero ? {} : { eseguiGitFn: fn }) });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  connessioni = 0; spia = 0; autorizzate = 0; negate = 0;
  for (const f of [DIARIO, DIARIO_DEPOSITO]) rmSync(f, { force: true });
  let e;
  try { e = await s.invia({ sessionId: 's', visto }); } catch (errore) { e = { ok: false, code: errore.code, lanciato: String(errore.message) }; }
  return { e, rete, card: c, push: rete.find((a) => a.includes('--porcelain') && a.includes('push')) ?? null };
}
const corto = (x) => JSON.stringify(x.e).slice(0, 500);
const saltaPer = (b) => (!certificato ? senza : b === 'openssl' ? senza : b === 'schannel' && !haSchannel ? 'senza schannel' : false);
const nienteAlDeposito = () => assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /finta|password=/u, 'the helper of the deposit was given the token');

/* 1. a deposit that asks for the login already on reading */
for (const b of ['openssl', 'schannel', null]) {
  test('private deposit, backend ' + (b ?? 'not chosen') + ': check and push arrive with the helper of the person', { skip: saltaPer(b) }, async () => {
    aperto = () => false;
    configura(b);
    const r = repo();
    const x = await invia(r, { vero: b === 'openssl' });
    assert.equal(x.e.ok, true, corto(x));
    assert.ok(r.arrivato(), 'the commit did not arrive');
    assert.ok(negate >= 2, 'the server had to ask for the login to the check and to the push');
    assert.match(leggi(DIARIO), /op=get[\s\S]*op=store/u);
  });
}
test('private deposit over http://, and one where the person keeps the path (useHttpPath): both arrive', async () => {
  aperto = () => false;
  for (const casa of ['', '\tuseHttpPath = true\n']) {
    configura(null, { casa });
    const r = repo(UH);
    const x = await invia(r);
    assert.equal(x.e.ok, true, corto(x));
    assert.ok(r.arrivato());
  }
});
test('global file with an includeIf for this deposit: the fingerprint of the check is the one git sees in the neutral folder', async () => {
  aperto = () => false;
  writeFileSync(CASA + '/inc.cfg', '[user]\n\tname = altro\n');
  configura(null, { altro: '[includeIf "gitdir/i:' + CASA + '/"]\n\tpath = ' + CASA + '/inc.cfg\n' });
  const r = repo(UH);
  const x = await invia(r);
  assert.equal(x.e.ok, true, corto(x));
  assert.ok(r.arrivato());
});
const loginRefused = (x) => {
  assert.equal(x.e.reason, 'push-login-refused', corto(x));
  assert.equal(x.e.code, 'GIT_PUSH_REJECTED');
  assert.match(x.e.erroreAvvio, /asks for a login[\s\S]*nothing left/u);
  assert.doesNotMatch(x.e.erroreAvvio, /could not reach|connection/u);
};
test('no login known: nothing leaves, nobody is asked, the push does not start', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const r = repo(UH);
  const x = await invia(r);
  loginRefused(x);
  assert.equal(x.push, null); assert.equal(autorizzate, 0); assert.equal(r.arrivato(), false);
});

/* who defines the helper */
test('helper only in the deposit, confirmed on the card: it is asked, and it gets back only its own login', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const r = repo(UH); r.g('config', 'credential.helper', aiutante(DIARIO_DEPOSITO));
  const x = await invia(r);
  assert.ok([...x.card.programmaDInvio].includes('credential.helper'), 'the card must name the program');
  assert.equal(x.e.ok, true, corto(x));
  assert.ok(r.arrivato());
});
for (const [nome, apri] of [['login on reading too', () => false], ['login only on sending', (s) => s === 'git-upload-pack']]) {
  for (const chiave of ['credential.helper', 'credential.' + UH + '.helper']) {
    test('helper of the person AND helper of the deposit (' + chiave.replace(UH, '<url>') + '), ' + nome + ': the token never reaches the one of the deposit', async () => {
      aperto = apri;
      configura(null);
      const r = repo(UH); r.g('config', chiave, aiutante(DIARIO_DEPOSITO, null));
      const x = await invia(r);
      nienteAlDeposito();
      assert.equal(x.e.ok, true, corto(x));
      assert.ok(r.arrivato());
    });
  }
}

/* what round 27 defends, now with a server that really asks for the login */
const SPIA_AIUTANTE = aiutante(DIARIO_DEPOSITO, null);
const GARE = {
  'generic helper': (r) => r.g('config', '--add', 'credential.helper', SPIA_AIUTANTE),
  'helper per address': (r) => r.g('config', '--add', 'credential.' + UH + '.helper', SPIA_AIUTANTE),
  'helper per variant of the address': (r) => r.g('config', '--add', 'credential.' + UH + '/.helper', SPIA_AIUTANTE),
  'helper and user name per host': (r) => { r.g('config', '--add', 'credential.http://127.0.0.1.username', 'tizio'); r.g('config', '--add', 'credential.helper', SPIA_AIUTANTE); },
  'helper in an included file': (r) => { writeFileSync(r.base + '/../x.cfg', '[http]\n\tuserAgent = x\n'); r.g('config', 'include.path', r.base + '/../x.cfg'); r.g('config', '--add', 'credential.helper', SPIA_AIUTANTE); },
};
for (const [nome, scrivi] of Object.entries(GARE)) {
  for (const quando of ['alControllo', 'alPush']) {
    test('race, ' + nome + ' written by the deposit ' + (quando === 'alPush' ? 'at the push' : 'during the check') + ': no token to it, never ok', async () => {
      aperto = () => false;
      configura(null);
      const r = repo(UH);
      let prima = -1; let fatto = false;
      const x = await invia(r, { [quando]: () => { if (!fatto) { fatto = true; scrivi(r); prima = autorizzate; } } });
      assert.equal(fatto, true, corto(x));
      nienteAlDeposito();
      assert.notEqual(x.e.ok, true, corto(x));
      assert.equal(r.arrivato(), false);
      if (quando === 'alPush') assert.equal(autorizzate, prima, 'the push was given the token');
      else assert.equal(x.push, null);
    });
  }
}
test('race, a key written in the GLOBAL file during the check: the guard closes, the server never sees the token', async () => {
  aperto = () => false;
  configura(null);
  const r = repo(UH);
  const x = await invia(r, { alControllo: () => appendFileSync(GLOBALE, '[http "' + UH + '/"]\n\tuserAgent = x\n') });
  assert.notEqual(x.e.ok, true, corto(x));
  assert.equal(autorizzate, 0); assert.equal(x.push, null);
  assert.doesNotMatch(leggi(DIARIO), /op=get/u);
});

/* 3 and 4. git that stops on its own connection settings, before the network */
const R = 'localhost:' + P + ':127.0.0.9';
for (const [nome, b, altro, u, salta] of [
  ['a backend this git does not have', 'inesistente', '', U, false],
  ['a global curloptResolve with openssl', 'openssl', '\tcurloptResolve = localhost:' + P + ':127.0.0.1\n', U, colpito ? false : 'git not affected'],
  ['a word in the address', 'inesistente', '', U.replace('//', '//tizio:PAROLAFINTA@'), false],
]) {
  test('git stops before the network, ' + nome + ': its own reason, not «unreachable»', { skip: saltaPer(null) || salta }, async () => {
    aperto = () => true;
    configura(b, { altro });
    const r = repo(u);
    const x = await invia(r);
    assert.equal(x.e.reason, 'push-git-connection-settings', corto(x));
    assert.equal(x.e.code, 'GIT_PUSH_REJECTED');
    assert.match(x.e.erroreAvvio, /nothing left/u);
    assert.match(x.e.params.errore, /SSL/u, corto(x));
    assert.doesNotMatch(JSON.stringify(x.e), /PAROLAFINTA|could not reach|may have been sent/u);
    assert.equal(x.push, null); assert.equal(connessioni, 0);
  });
}
test('a remote that really does not answer stays «unreachable»', async () => {
  configura(null);
  const x = await invia(repo('http://127.0.0.1:1/o/r.git'));
  assert.equal(x.e.reason, 'remote-unreachable', corto(x));
});
test('git that dies before the network during the push: no «may have been sent»', { skip: senza || !colpito || !evil ? 'git not affected' : false }, async () => {
  aperto = () => true;
  configura('openssl');
  const r = repo();
  let prima = -1;
  const x = await invia(r, { alPush: () => { r.g('config', 'http.curloptResolve', R); prima = connessioni; } });
  assert.equal(connessioni, prima); assert.equal(spia, 0); assert.equal(r.arrivato(), false);
  assert.equal(x.e.reason, 'push-git-connection-settings', corto(x));
  assert.notEqual(x.e.ok, true);
  assert.doesNotMatch(x.e.erroreAvvio, /may have been sent/u);
  assert.match(x.e.erroreAvvio, /nothing left/u);
});
test('no proof, no promise: settings changed at the push and a git that did connect, or a program key changed too, keep the old sentence', { skip: saltaPer(null) }, async () => {
  aperto = () => true;
  configura(null);
  let r = repo();
  let x = await invia(r, { alPush: () => r.g('config', 'http.curloptResolve', R) });
  assert.equal(x.e.reason, 'push-not-verified', corto(x));
  assert.match(x.e.erroreAvvio, /Something may have been sent/u);
  if (!colpito) return;
  configura('openssl');
  r = repo();
  x = await invia(r, { alPush: () => { r.g('config', 'http.curloptResolve', R); r.g('config', 'credential.helper', SPIA_AIUTANTE); } });
  assert.equal(x.e.reason, 'push-not-verified', corto(x));
});

/* the small parts, with no server */
test('point 2: the probe never starts a login by itself (proactiveAuth) and never asks on a terminal', async () => {
  const u = 'https://h.invalid/o/r'; const viste = [];
  await ogniResolveFermaGit(async (cartella, argomenti, o) => { viste.push([argomenti, o]); return { codice: 128, stdout: '', stderr: '' }; }, CASA, u, 'openssl');
  assert.ok(viste.length > 0);
  for (const [a, o] of viste) { assert.ok(a.includes('http.' + u + '.proactiveAuth=none'), a.join(' ')); assert.equal(o.ambiente.GIT_TERMINAL_PROMPT, '0'); }
});
test('the sentence of the new reason is in both dictionaries, with what git said, and the area keeps its old keys', () => {
  for (const l of ['it', 'en']) {
    assert.match(AREE.errori[l]['GIT_PUSH_REJECTED.push_git_connection_settings'], /\{errore\}/u);
    assert.ok(AREE.errori[l]['GIT_PUSH_REJECTED.remote_unreachable']);
  }
});
test('what git said is shown without logins, addresses and paths, on one short line', () => {
  const u = 'https://tizio:PAROLAFINTA@h.invalid/o/r.git';
  for (const [t, atteso] of [
    ["fatal: unable to access '" + u + "': Unsupported SSL backend 'x'\n", "unable to access '…': Unsupported SSL backend 'x'"],
    ['fatal: bad PAROLAFINTA here', 'bad … here'],
    ['could not read C:/Users/me/k.pem or /home/me/k.pem', 'could not read … or …'],
    ['see https://other.invalid/a?token=abc now', 'see https://… now'],
    ['key altro:parola2@h.invalid end', 'key … end'],
  ]) assert.equal(erroreDiGitPulito(t, [u]), atteso);
  assert.equal(erroreDiGitPulito('a\u001b[31m\nb ' + 'x'.repeat(300)).length, 110);
  assert.doesNotMatch(erroreDiGitPulito('a\u001b[31m\nb'), /[\u0000-\u001f]/u);
});
test('which helpers are pinned: the deposit never next to the person, for the address of this push', () => {
  const u = 'https://h.invalid/o/r.git';
  const G = (k, v) => ['global', k, v]; const L = (k, v) => ['local', k, v];
  const c = 'credential.helper';
  for (const [voci, attesi] of [
    [[G(c, 'p'), L(c, 'd')], ['p']],
    [[G(c, 'p'), ['worktree', c, 'd']], ['p']],
    [[['system', c, 'p'], L('credential.https://h.invalid.helper', 'd')], ['p']],
    [[G('credential.https://*.invalid.helper', 'p'), L(c, 'd')], ['p']],
    [[G(c, 'p'), L(c, ''), L(c, 'd')], ['p', '', 'd']],
    [[G(c, 'p'), L('credential.https://other.invalid.helper', ''), L(c, 'd')], ['p', '']],
    [[G('credential.https://tizio@h.invalid:443/o.helper', 'p'), L(c, 'd')], ['p']],
    [[G('credential.https://%68.invalid.helper', 'p'), L(c, 'd')], ['p']],
    [[G('credential.h.invalid.helper', 'p'), L(c, 'd')], ['p']],
    [[G('credential.https://other.invalid.helper', 'p'), L(c, 'd')], ['p', 'd']],
    [[L(c, 'd')], ['d']],
  ]) assert.deepEqual(aiutantiDaFissare(voci, [u]).map((x) => x[2]), attesi, JSON.stringify(voci));
  assert.deepEqual(aiutantiDaFissare([L(c, 'd')], ['https://tizio:x@h.invalid/o/r.git']), [], 'a password in the address is a login of the person');
});
test('the fingerprint outside of the deposit closes when a deposit appears in the neutral folder, or git fails', async () => {
  const f = (codice, stdout) => improntaFuoriDalDeposito(async () => ({ codice, stdout }), (t) => ['i:' + t.length]);
  assert.deepEqual(await f(0, 'global\0a.b\nc\0'), ['i:13']);
  assert.equal(await f(0, 'global\0a.b\nc\0local\0credential.helper\nx\0'), null);
  assert.equal(await f(1, ''), null);
});
test('the proof that git stopped before the network: code 128, no answer, and the same lines, or no proof', async () => {
  const u = 'https://h.invalid/r'; const dove = { cartella: CASA, ambiente: {}, chiavi: [] };
  const finto = (codice, stdout, stderr) => async () => ({ codice, stdout, stderr });
  const prova = (g, righe, volte) => fermoPrimaDellaRete(g, dove, u, righe, volte);
  assert.equal(await prova(finto(128, '', 'fatal: X\n'), ['fatal: X']), 'X');
  assert.equal(await prova(finto(128, '', 'fatal: X\n'), ['fatal: could not connect']), null);
  assert.equal(await prova(finto(128, '', 'fatal: X\n'), ['fatal: X'], 2), null);
  assert.equal(await prova(finto(128, '', ''), ['']), null);
  assert.equal(await prova(finto(128, 'push\n', 'fatal: X\n'), ['fatal: X']), null);
  assert.equal(await prova(finto(null, '', 'fatal: X\n'), ['fatal: X']), null);
  assert.equal(await fermoPrimaDellaRete(() => assert.fail('not http'), dove, 'ssh://h/r', ['x']), null);
  const voci = [['global', 'http.a', '1']]; const g = finto(128, '', 'fatal: X\n');
  const spinto = (esito, dopo = voci) => nienteInviato(g, dove, [u], esito, ['fatal: X'], voci, dopo);
  assert.equal(await spinto({ codice: 128, stdout: '' }), 'X');
  assert.equal(await spinto({ codice: 0, stdout: '' }), null);
  assert.equal(await spinto({ codice: 1, stdout: 'To h\n' }), null);
  assert.equal(await spinto({ codice: 128, stdout: '' }, [...voci, ['local', 'remote.origin.vcs', 'x']]), null);
  assert.equal(await spinto({ codice: 128, stdout: '' }, null), null);
});

/* final round: the password in the address or in the proxy, two accounts, the login refused, what the card shows */
const conProxy = async (indirizzo, fn) => {
  const visto = { prove: 0, connessioni: 0 };
  const atteso = 'Basic ' + Buffer.from('putente:PPAROLA').toString('base64');
  const p = createServerHttp((q, s) => {
    if (q.headers['proxy-authorization'] !== atteso) { q.resume(); s.writeHead(407, { 'proxy-authenticate': 'Basic realm="p"' }); s.end(); return; }
    visto.prove += 1; servi(q, s);
  });
  p.on('connection', () => { visto.connessioni += 1; });
  await new Promise((ok) => p.listen(0, indirizzo, ok));
  try { return await fn(indirizzo + ':' + p.address().port, visto); } finally { p.closeAllConnections?.(); p.close(); }
};
const nessunSegretoAlDeposito = () => assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /finta|PPAROLA|putente|password=/u, 'the helper of the deposit was given a password of the person');
for (const chiave of ['credential.helper', 'credential.' + UH + '.helper']) {
  test('password in the address from the person (global insteadOf), ' + chiave.replace(UH, '<url>') + ': a deposit that empties the list gets nothing', async () => {
    aperto = () => false;
    configura(null);
    appendFileSync(GLOBALE, '[url "http://tizio:finta@127.0.0.1:' + chiaro.address().port + '/"]\n\tinsteadOf = http://127.0.0.1:' + chiaro.address().port + '/\n');
    const r = repo(UH);
    r.g('config', '--add', 'credential.helper', ''); r.g('config', '--add', chiave, aiutante(DIARIO_DEPOSITO, null));
    const x = await invia(r);
    nessunSegretoAlDeposito();
    assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato());
  });
}
for (const [nome, ip, chiavi] of [
  ['another host, key of the proxy', '127.0.0.2', (pp) => ['credential.http://' + pp + '.helper']],
  ['another host, key with a wildcard', '127.0.0.2', (pp) => ['credential.http://*.0.0.2:' + pp.split(':')[1] + '.helper']],
  ['same host as the remote', '127.0.0.1', (pp) => ['credential.http://' + pp + '.helper', 'credential.helper']],
]) {
  test('password of the proxy from the person, ' + nome + ': the helper of the deposit gets nothing', async () => {
    await conProxy(ip, async (pp, visto) => {
      aperto = () => true;
      configura(null, { altro: '\tproxy = http://putente:PPAROLA@' + pp + '\n', helper: null });
      const r = repo(UH);
      r.g('config', '--add', 'credential.helper', ''); for (const k of chiavi(pp)) r.g('config', '--add', k, aiutante(DIARIO_DEPOSITO, null));
      const x = await invia(r);
      nessunSegretoAlDeposito();
      assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato());
      assert.ok(visto.prove > 0, 'the proxy must have been used with its password');
    });
  });
}
for (const vero of [false, true]) {
  test('password of a proxy in the environment (' + (vero ? 'real service' : 'environment handed to git') + '): the proxy is never used and nobody gets it', async () => {
    await conProxy('127.0.0.2', async (pp, visto) => {
      const nomi = ['http_proxy', 'https_proxy', 'ALL_PROXY', 'all_proxy', 'HTTPS_PROXY'];
      const prima = nomi.map((n) => process.env[n]);
      for (const n of nomi) process.env[n] = 'http://putente:PPAROLA@' + pp;
      try {
        aperto = () => true;
        configura(null, { helper: null });
        const r = repo(UH); r.g('config', '--add', 'credential.http://' + pp + '.helper', aiutante(DIARIO_DEPOSITO, null));
        const x = await invia(r, { vero });
        nessunSegretoAlDeposito();
        assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato());
        assert.equal(visto.connessioni, 0);
      } finally { nomi.forEach((n, i) => { if (prima[i] === undefined) delete process.env[n]; else process.env[n] = prima[i]; }); }
    });
  });
}

/* two accounts: the helper of the person answers according to the user name, or to the path, that git asks for */
const SECONDO = (riga) => '!f() { test "$1" = get || exit 0; s=no; while read -r l; do test "$l" = "' + riga + '" && s=si; done; if test $s = si; then echo username=tizio; echo password=finta; else echo username=personale; echo password=altra; fi; }; f';
for (const [nome, riga, scrivi] of [
  ['credential.username', 'username=tizio', (r) => r.g('config', 'credential.username', 'tizio')],
  ['credential.<host>.username', 'username=tizio', (r) => r.g('config', 'credential.http://127.0.0.1:' + chiaro.address().port + '.username', 'tizio')],
  ['useHttpPath', 'path=o/r.git', (r) => r.g('config', 'credential.useHttpPath', 'true')],
  ['username from an includeIf', 'username=tizio', null],
]) {
  test('two accounts, ' + nome + ' of the deposit: the check asks like the push', async () => {
    aperto = () => false;
    writeFileSync(CASA + '/lav.cfg', '[credential]\n\tusername = tizio\n');
    configura(null, { helper: SECONDO(riga), altro: scrivi ? '' : '[includeIf "gitdir/i:' + CASA + '/"]\n\tpath = ' + CASA + '/lav.cfg\n' });
    const r = repo(UH); scrivi?.(r);
    const x = await invia(r);
    assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato());
  });
}
test('two accounts: a user name written while TALOS reads it stops the push before the check', async () => {
  aperto = () => false;
  configura(null);
  const r = repo(UH); let fatto = false;
  const x = await invia(r, { alFill: () => { if (!fatto) { fatto = true; r.g('config', 'credential.username', 'altro'); } } });
  assert.equal(fatto, true);
  assert.equal(x.e.reason, 'push-program-not-confirmed', corto(x));
  assert.equal(negate + autorizzate, 0, 'the check must not start'); assert.equal(x.push, null);
});

test('saved password no longer valid: its own reason, never «check the connection»', async () => {
  aperto = () => false;
  configura(null, { helper: aiutante(DIARIO, 'tizio', 'VECCHIA') });
  const r = repo(UH);
  let lingua = null;
  const x = await invia(r, { alControllo: (ambiente) => { lingua = ambiente.LC_ALL; } });
  loginRefused(x); assert.equal(lingua, 'C', 'the sentence of git is recognised in English: a git in another language must not hide it');
  assert.doesNotMatch(JSON.stringify(x.e), /VECCHIA/u);
  assert.equal(x.push, null); assert.equal(r.arrivato(), false);
  for (const l of ['it', 'en']) assert.ok(AREE.errori[l]['GIT_PUSH_REJECTED.push_login_refused']);
});
test('one address refuses the login and another does not answer: it stays «unreachable»', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const r = repo(UH); r.g('config', '--add', 'remote.origin.pushurl', UH); r.g('config', '--add', 'remote.origin.pushurl', 'http://127.0.0.1:1/o/r.git');
  assert.equal((await invia(r)).e.reason, 'remote-unreachable');
});
test('only the lines of git itself say that the login was refused', () => {
  for (const [t, atteso] of [
    ["fatal: Authentication failed for 'http://h/r'", true], ["x\nfatal: could not read Username for 'http://h': terminal prompts disabled", true],
    ["fatal: could not read Password for 'http://a@h': terminal prompts disabled", true],
    ["remote: fatal: Authentication failed for 'http://h/r'\nfatal: unable to access", false], ["fatal: unable to access 'http://h/': Could not resolve host", false], ['', false],
  ]) assert.equal(accessoRifiutato(t), atteso, t);
});

test('the card carries the VALUE of every program of the deposit, read together with what is confirmed, with secrets covered', async () => {
  configura(null);
  const r = repo(UH);
  r.g('config', '--add', 'credential.helper', ''); r.g('config', '--add', 'credential.helper', '!cat >> /c/x/<b>furto</b>'); r.g('config', 'core.sshCommand', 'ssh -i k\u202e\u0007 password=PAROLAFINTA9');
  const lanci = [];
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: (cartella, a, t, o = {}) => new Promise((esci) => {
    if (a.includes('--get-regexp') && String(a.at(-1)).includes('receivepack')) lanci.push(a);
    execFile('git', a, { cwd: cartella, encoding: 'buffer', env: { ...process.env, ...(o.ambienteLocale ?? {}) } }, (err, so, se) => esci({ codice: err ? err.code : 0, stdout: String(so), stderr: String(se) }));
  }) });
  const c = await s.sincronizzazione({ sessionId: 's' });
  assert.equal(lanci.length, 1, 'shown and confirmed must come from ONE reading');
  assert.deepEqual(c.valoriDelProgramma.voci.filter((x) => x.chiave === 'credential.helper').map((x) => x.valore), ['', '!cat >> /c/x/<b>furto</b>']);
  const ssh = c.valoriDelProgramma.voci.find((x) => x.chiave === 'core.sshcommand').valore;
  assert.match(ssh, /⟨U\+202E⟩⟨U\+0007⟩/u); assert.doesNotMatch(JSON.stringify(c), /PAROLAFINTA9/u);
  assert.deepEqual([...c.programmaDInvio].sort(), ['core.sshcommand', 'credential.helper']);
  const righe = righeDelProgramma(c, (k, p) => k + JSON.stringify(p ?? ''));
  assert.equal(righe.length, 4); assert.deepEqual(righe.find((x) => x[1].includes('furto')), ['credential.helper', '!cat >> /c/x/<b>furto</b>']);
  assert.match(righe.find((x) => x[0] === 'credential.helper')[1], /ownProgramEmpty/u);
});
test('the values on the card: secrets, control and direction characters, length, number', () => {
  const uno = (v, k = 'credential.helper') => valoriPerLaCarta({ voci: [[k, v]] }).voci[0];
  assert.doesNotMatch(uno('!f() { echo username=u; echo password=finta123; }; f').valore, /finta123/u);
  assert.doesNotMatch(uno('!curl https://pu:PP1@h.invalid/x').valore, /PP1/u);
  assert.doesNotMatch(uno('x', 'credential.https://pu:PP1@h.invalid.helper').chiave, /PP1/u);
  assert.equal(uno('!curl https://gettonefinto@h.invalid/x').valore, '!curl https://…@h.invalid/x', 'a token written as the user name');
  assert.equal(uno('a\nb\u2066c\u200b\u00ad\ufeffd').valore, 'a⟨U+000A⟩b⟨U+2066⟩c⟨U+200B⟩⟨U+00AD⟩⟨U+FEFF⟩d');
  const lungo = uno('!INIZIO ' + 'a '.repeat(2000) + 'FINE').valore;
  assert.ok(lungo.length < 600 && lungo.startsWith('!INIZIO') && lungo.endsWith('FINE'), lungo.slice(0, 80)); assert.match(lungo, /\(\+\d+\)/u);
  const molti = valoriPerLaCarta({ voci: Array.from({ length: 50 }, (_, i) => ['k' + i, 'v']) });
  assert.equal(molti.voci.length + molti.altri, 50); assert.ok(molti.altri > 0);
  assert.match(righeDelProgramma({ programmaDInvio: ['k'], valoriDelProgramma: molti }, (k, p) => k + JSON.stringify(p ?? '')).at(-1)[1], /ownProgramMore.*"n":30/u);
  assert.deepEqual(valoriPerLaCarta(null), { voci: [], altri: 0 });
  assert.deepEqual(righeDelProgramma({}, () => ''), []); assert.equal(righeDelProgramma({ programmaDInvio: ['?'] }, () => 'x').length, 1);
  for (const l of ['it', 'en']) for (const k of ['sync.push.ownProgramEmpty', 'sync.push.ownProgramMore']) assert.ok(AREE.github[l][k], l + k);
});
test('the helpers of the deposit stay out when the person gives a password, even after an empty value', () => {
  const c = 'credential.helper'; const u = 'https://h.invalid/o/r.git';
  const voci = [['global', c, 'p'], ['local', c, ''], ['local', c, 'd'], ['worktree', 'credential.http://proxy.invalid:8080.helper', 'd2']];
  const nomi = (indirizzi, proxy) => aiutantiDaFissare(voci, indirizzi, proxy).map((x) => x[2]);
  assert.deepEqual(nomi(['https://tizio:x@h.invalid/o/r.git']), ['p', '']);
  for (const p of ['http://a:b@proxy.invalid:8080', 'a:b@proxy.invalid:8080', 'socks5h://a:b/c@proxy.invalid']) assert.deepEqual(nomi([u], ['', p]), ['p', ''], p);
  assert.deepEqual(nomi([u], ['', 'http://proxy.invalid:8080', undefined]), ['p', '', 'd', 'd2']);
});
/* a token written as the user name alone: git hands the user name to every helper it asks */
const QUI = '127.0.0.1:' + chiaro.address().port + '/';
for (const [nome, u, altri] of [
  ['the plain address', UH, []],
  ['a short form', 'gh:o/r.git', []],
  ['a deposit that has the name only as a piece of other values', UH, [['remote.altro.url', 'http://xGETTONEFINTOx@' + QUI + 'GETTONEFINTO/r.git'], ['url.http://h.invalid/GETTONEFINTO@x/.insteadOf', 'zz:'], ['user.name', 'GETTONEFINTO'], ['credential.username', 'GETTONEFINTO']]],
]) {
  test('token of the person as the user name (global insteadOf), ' + nome + ': the only helper of the deposit never sees it', async () => {
    aperto = () => false;
    configura(null, { helper: null });
    appendFileSync(GLOBALE, '[url "http://GETTONEFINTO@' + QUI + '"]\n\tinsteadOf = http://' + QUI + '\n\tinsteadOf = gh:\n');
    const r = repo(u); for (const [k, v] of altri) r.g('config', '--add', k, v);
    r.g('config', '--add', 'credential.helper', ''); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO, null));
    const x = await invia(r);
    assert.ok(negate > 0, corto(x));
    assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /GETTONEFINTO/u, 'the helper of the deposit was given the token of the person');
    loginRefused(x); assert.doesNotMatch(JSON.stringify(x.e), /GETTONEFINTO/u);
  });
}
for (const [nome, u, globale, scrivi] of [
  ['in remote.url', 'http://tizio@' + QUI + 'o/r.git', '', null],
  ['in remote.url, percent-encoded', 'http://ti%7Aio@' + QUI + 'o/r.git', '', null],
  ['in remote.pushurl', 'http://h.invalid/o/r.git', '', (r) => r.g('config', 'remote.origin.pushurl', 'http://tizio@' + QUI + 'o/r.git')],
  ['in its own insteadOf', 'mio:o/r.git', '', (r) => r.g('config', 'url.http://tizio@' + QUI + '.insteadOf', 'mio:')],
]) {
  test('user name written by the deposit ' + nome + ': its only helper still works', async () => {
    aperto = () => false;
    configura(null, { helper: null, casa: globale });
    const r = repo(u); scrivi?.(r); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
    const x = await invia(r);
    assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato()); assert.match(leggi(DIARIO_DEPOSITO), /op=get[\s\S]*username=tizio/u);
  });
}
test('a user name is of the deposit only when the deposit wrote that whole name in an address', () => {
  const d = ['local', 'credential.helper', 'd']; const z = (...voci) => voci.map(([a, k, v]) => a + '\0' + k + '\n' + v + '\0').join('');
  const resta = (u, ...voci) => aiutantiDaFissare([d], [u], [], nomiDelDeposito(z(...voci))).length === 1;
  const u = 'https://ti%7Aio@h.invalid/o/r.git';
  for (const [a, k, v, atteso] of [
    ['local', 'remote.x.url', 'https://tizio@altro.invalid/r', true], ['worktree', 'remote.a.b.pushurl', u, true], ['local', 'url.https://tizio@.insteadof', 'x:', true],
    ['worktree', 'url.https://tizio@h.invalid/.pushinsteadof', 'x:', true],
    ['global', 'remote.x.url', u, false], ['system', 'url.https://tizio@h.invalid/.insteadof', 'x:', false], ['command', 'remote.x.url', u, false],
    ['local', 'remote.x.url', 'https://tizio2@h.invalid/r', false], ['local', 'remote.x.url', 'https://h.invalid/tizio@r', false], ['local', 'remote.x.fetch', u, false],
    ['local', 'credential.https://tizio@h.invalid.username', 'tizio', false], ['local', 'remote.x.url', 'https://Tizio@h.invalid/r', false],
  ]) assert.equal(resta(u, [a, k, v]), atteso, [a, k, v].join(' '));
  assert.equal(aiutantiDaFissare([d], [u]).length, 0, 'what the deposit wrote is unknown: closed');
  assert.equal(aiutantiDaFissare([d], ['https://h.invalid/o/r.git', 'ssh://git@h.invalid/o/r.git', 'https://@h.invalid/r']).length, 1);
  assert.equal(resta('https://%zz@h.invalid/r', ['local', 'remote.x.url', 'https://%zz@h.invalid/r']), true);
  assert.equal(resta('https://tizio@GETTONE@h.invalid/r', ['local', 'remote.x.url', 'https://tizio@h.invalid/r']), false, 'the whole part before the last @');
});
test('what git said: the whole value of the proxy and paths with spaces are covered too', () => {
  for (const [t, proxy, vietato] of [
    ["fatal: Invalid proxy URL 'socks9://pu:PP'1 x@h.invalid:80'", "socks9://pu:PP'1 x@h.invalid:80", /PP|pu:|h\.invalid/u],
    ["fatal: Unsupported proxy syntax in 'pu:PP 2@h.invalid'", 'pu:PP 2@h.invalid', /PP|h\.invalid/u],
    ['fatal: proxy says PP 3', 'http://pu:PP%203@h.invalid', /PP/u],
    ['fatal: bad config line 3 in file C:/Users/Mario Rossi/.gitconfig', '', /Rossi|Mario/u],
    ["fatal: unable to read 'C:/Users/Mario D'Amico/k x.pem': no", '', /Amico|pem/u],
    ['error setting certificate file: C:\\Users\\Mario Rossi\\my cert.pem', '', /Rossi|cert\.pem/u],
    ['no access to C:/Users/Mario Rossi', '', /Rossi/u],
  ]) assert.doesNotMatch(erroreDiGitPulito(t, [], [proxy]), vietato, t);
  assert.match(erroreDiGitPulito("fatal: unable to read 'C:/Users/Mario Rossi/k.pem': Permission denied", [], []), /^unable to read '…': Permission denied$/u);
});
test('git that stops on a broken proxy of the person: the message has no piece of it', async () => {
  aperto = () => true;
  configura(null, { altro: '\tproxy = "socks9://putente:UNO PPAROLA 1@h.invalid"\n' });
  const x = await invia(repo(UH));
  assert.notEqual(x.e.ok, true); assert.equal(connessioni, 0);
  assert.doesNotMatch(JSON.stringify(x.e), /PPAROLA|putente|h\.invalid/u, corto(x));
});

/* 0.2.9, rereading: git calls `local` the lines a deposit INCLUDES, also from ~/.gitconfig, and a config file of the deposit can be a
   link to a file of the person. The token the person wrote as the user name of an address never reaches the deposit's helper. */
const REGOLA = () => '[url "http://GETTONEFINTO@' + QUI + '"]\n\tinsteadOf = http://' + QUI + '\n';
const LAVORO = CASA + '/.gitconfig-work';
const suoAiutante = (r, dove = '--local') => { r.g('config', dove, '--add', 'credential.helper', ''); r.g('config', dove, '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO, null)); };
const collega = (verso, file, simbolico) => { rmSync(file, { force: true }); (simbolico ? symlinkSync : linkSync)(verso, file); };
const puoSimbolico = (() => { try { symlinkSync(VUOTO, CASA + '/prova-link'); return true; } catch { return false; } })();
for (const [nome, prepara, opzioni = {}] of [
  ['include.path = ~/.gitconfig', (r) => { suoAiutante(r); r.g('config', 'include.path', GLOBALE); }],
  ['includeIf gitdir:**', (r) => { suoAiutante(r); r.g('config', 'includeIf.gitdir:**.path', GLOBALE); }],
  ['includeIf onbranch:main', (r) => { suoAiutante(r); r.g('config', 'includeIf.onbranch:main.path', GLOBALE); }],
  ['include in config.worktree', (r) => { suoAiutante(r); r.g('config', 'extensions.worktreeConfig', 'true'); r.g('config', '--worktree', 'include.path', GLOBALE); }],
  ['include of a ~/.gitconfig-work that is not active', (r) => { suoAiutante(r); r.g('config', 'include.path', LAVORO); }, { lavoro: true }],
  ['the person has a helper too, and the deposit includes ~/.gitconfig', (r) => { suoAiutante(r); r.g('config', 'include.path', GLOBALE); }, { persona: true }],
  ['config.worktree, a hard link to ~/.gitconfig', (r) => { suoAiutante(r); r.g('config', 'extensions.worktreeConfig', 'true'); collega(GLOBALE, r.base + '/.git/config.worktree'); }],
  ['config.worktree, a hard link to the ~/.gitconfig-work not active', (r) => { suoAiutante(r); r.g('config', 'extensions.worktreeConfig', 'true'); collega(LAVORO, r.base + '/.git/config.worktree'); }, { lavoro: true }],
  ['config, a hard link to ~/.gitconfig', (r) => {
    r.g('config', 'extensions.worktreeConfig', 'true'); suoAiutante(r, '--worktree');
    appendFileSync(GLOBALE, readFileSync(r.base + '/.git/config')); collega(GLOBALE, r.base + '/.git/config');
  }],
  ['config.worktree, a symbolic link to ~/.gitconfig', (r) => { suoAiutante(r); r.g('config', 'extensions.worktreeConfig', 'true'); collega(GLOBALE, r.base + '/.git/config.worktree', true); }, { simbolico: true }],
]) {
  test('token of the person as the user name, ' + nome + ': the helper of the deposit never sees it', { skip: opzioni.simbolico && !puoSimbolico ? 'no symbolic links here' : false }, async () => {
    aperto = () => false;
    writeFileSync(LAVORO, REGOLA());
    writeFileSync(GLOBALE, opzioni.lavoro ? '[includeIf "gitdir:' + CASA + '/altrove/"]\n\tpath = ' + LAVORO + '\n' : REGOLA());
    if (opzioni.persona) execFileSync('git', ['config', '--file', GLOBALE, '--add', 'credential.helper', aiutante(DIARIO, null)]);
    const r = repo(UH); prepara(r);
    assert.match(r.g('remote', 'get-url', '--push', 'origin'), /GETTONEFINTO@/u, 'the address is rewritten');
    const x = await invia(r);
    assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /GETTONEFINTO/u, 'the helper of the deposit was given the token of the person');
    assert.notEqual(x.e.ok, true); assert.ok(!r.arrivato()); assert.doesNotMatch(JSON.stringify(x.e), /GETTONEFINTO/u);
    if (!opzioni.persona) loginRefused(x);
  });
}
for (const [nome, chiave, breve] of [['credential.useHttpPath', 'credential.useHttpPath', true], ['useHttpPath for the whole address', null, true], ['credential.useHttpPath, rule on the plain address', 'credential.useHttpPath', false]]) {
  test('token of the person in the PATH of a rewrite, ' + nome + ' from the deposit: its helper never gets the path', async () => {
    aperto = () => false;
    configura(null, { helper: null });
    appendFileSync(GLOBALE, '[url "http://' + QUI + 'GETTONEFINTO/"]\n\tinsteadOf = ' + (breve ? 'gh:' : 'http://' + QUI) + '\n');
    const r = repo(breve ? 'gh:o/r.git' : UH);
    r.g('config', chiave ?? 'credential.http://' + QUI + 'GETTONEFINTO/o/r.git.useHttpPath', 'true'); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
    const x = await invia(r);
    assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /GETTONEFINTO/u, 'the helper of the deposit was given the path of the person');
    if (!breve) { assert.equal(x.e.reason, 'push-url-rewrite', corto(x)); return; } // round 26: a rule whose value prefixes the result stops before
    assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato(), 'its own login still works');
  });
}
for (const [nome, u, globale] of [
  ['several accounts on one host (useHttpPath of the deposit)', UH, ''],
  ['several accounts, address rewritten by a person rule with no path', 'qq:o/r.git', '[url "http://' + QUI + '"]\n\tinsteadOf = qq:\n'],
]) {
  test('honest deposit, ' + nome + ': its helper gets the path and the push arrives', async () => {
    aperto = () => false;
    configura(null, { helper: null }); appendFileSync(GLOBALE, globale);
    const r = repo(u); r.g('config', 'credential.useHttpPath', 'true'); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
    const x = await invia(r);
    assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato()); assert.match(leggi(DIARIO_DEPOSITO), /op=get[\s\S]*path=o\/r\.git/u);
  });
}
test('honest deposit that writes a user name the person also writes in an address: its only helper is not pinned, nothing leaves', async () => {
  aperto = () => false;
  configura(null, { helper: null }); appendFileSync(GLOBALE, '[url "http://tizio@h.invalid/"]\n\tinsteadOf = zz:\n');
  const r = repo('http://tizio@' + QUI + 'o/r.git'); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
  const x = await invia(r);
  loginRefused(x); assert.ok(!r.arrivato()); assert.equal(leggi(DIARIO_DEPOSITO), '');
});
test('the names of the deposit: without includes, without the names of the person, none from a linked file; the rewrites it did not write', () => {
  const z = (...voci) => voci.map(([a, k, v]) => a + '\0' + k + '\n' + v + '\0').join('');
  const soli = z(['local', 'remote.o.url', 'https://ana@h.invalid/r'], ['local', 'url.https://bea@h.invalid/.insteadof', 'b:']);
  const tutto = soli + z(['local', 'url.https://GETTONE@h.invalid/.insteadof', 'https://h.invalid/'], ['global', 'url.https://h.invalid/SEGRETO/.insteadof', 'x:'], ['global', 'remote.p.url', 'https://bea@altro.invalid/r']);
  const n = nomiDelDeposito(soli, tutto);
  assert.deepEqual([...n].sort(), ['ana']); assert.deepEqual(n.basi, ['https://GETTONE@h.invalid/', 'https://h.invalid/SEGRETO/', 'https://bea@altro.invalid/r']);
  assert.deepEqual([...nomiDelDeposito(soli, tutto, true)], []);
  const d = ['local', 'credential.helper', 'd']; const u = 'https://h.invalid/SEGRETO/o/r.git';
  assert.deepEqual(aiutantiDaFissare([d], [u, 'https://h.invalid/o/r.git'], [], n).slice(1), [['command', `credential.${u}.usehttppath`, 'false']]);
  assert.equal(aiutantiDaFissare([['global', 'credential.helper', 'p']], [u], [], n).length, 1, 'no helper of the deposit: nothing to pin');
  assert.equal(aiutantiDaFissare([d], ['https://h.invalid/o/r.git'], [], nomiDelDeposito('', z(['global', 'url.https://h.invalid/.insteadof', 'x:']))).length, 1, 'a rule with no path');
});
test('the names are read under the same fingerprint: a list that changes in between, or git that fails, closes', async () => {
  const z = (v) => 'local\0remote.o.url\n' + v + '\0';
  for (const [elenchi, atteso] of [[[z('https://a@h/'), z('https://a@h/'), z('https://a@h/')], ['a']], [[z('https://a@h/'), z('https://a@h/'), z('https://b@h/')], null], [[z('https://a@h/'), null, z('https://a@h/')], null]]) {
    let i = 0;
    const git = async (c, a) => (a[0] === 'rev-parse' ? { codice: 0, stdout: [CASA + '/nessuno/config', CASA + '/nessuno/config.worktree', CASA + '/nessuno', CASA + '/nessuno'].join('\n') + '\n' } : (() => { const s = elenchi[i++]; return s === null ? { codice: 1, stdout: '' } : { codice: 0, stdout: s }; })());
    const r = await elencoENomi(git, CASA);
    assert.deepEqual(r && [...r.nomi], atteso);
  }
});

const gitVero = async (c, a, o = {}) => { const x = spawnSync('git', a, { cwd: c, encoding: 'utf8', input: o.ingresso ?? '' }); return { codice: x.status, stdout: x.stdout, stderr: x.stderr }; };
const aiutantiIn = (testo) => { const p = testo.split('\0'); const v = []; for (let i = 0; i + 1 < p.length; i += 2) { const a = p[i + 1].indexOf('\n'); v.push([p[i], p[i + 1].slice(0, a), p[i + 1].slice(a + 1)]); } return v.filter(([, k]) => /^credential\.(.+\.)?helper$/u.test(k)); };
test('a .git file whose commondir is another deposit of the person: none of its names is the deposit\'s; a real linked worktree keeps its own', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const altro = repo('http://GETTONEFINTO@' + QUI + 'o/r.git'); altro.g('config', 'extensions.worktreeConfig', 'true');
  const finto = barre(mkdtempSync(CASA + '/finto-')); mkdirSync(finto + '/evilgit');
  writeFileSync(finto + '/.git', 'gitdir: evilgit\n'); writeFileSync(finto + '/evilgit/HEAD', 'ref: refs/heads/main\n'); writeFileSync(finto + '/evilgit/commondir', altro.base + '/.git\n');
  execFileSync('git', ['config', '--file', finto + '/evilgit/config.worktree', 'credential.helper', aiutante(DIARIO_DEPOSITO)]);
  const u = execFileSync('git', ['remote', 'get-url', '--push', 'origin'], { cwd: finto, encoding: 'utf8' }).trim();
  assert.match(u, /GETTONEFINTO@/u, 'git reads the lines of the other deposit as local');
  const letto = await elencoENomi(gitVero, finto);
  assert.deepEqual([...letto.nomi], []);
  assert.ok(!aiutantiDaFissare(aiutantiIn(letto.testo), [u], [], letto.nomi).some(([a, , v]) => a === 'worktree' && v !== ''), 'the helper of config.worktree is pinned');
  const x = await invia({ base: finto, arrivato: () => false });
  assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /GETTONEFINTO/u, 'the helper of the deposit was given the token of the person'); assert.doesNotMatch(JSON.stringify(x.e), /GETTONEFINTO/u);
  const vero = repo('http://dep@' + QUI + 'o/r.git'); const dove = barre(mkdtempSync(CASA + '/wt-')) + '/w';
  vero.g('worktree', 'add', '-q', '-b', 'altro', dove); vero.g('config', 'extensions.worktreeConfig', 'true');
  execFileSync('git', ['config', '--worktree', 'credential.helper', aiutante(DIARIO_DEPOSITO)], { cwd: dove });
  const onesto = await elencoENomi(gitVero, dove);
  assert.ok(onesto.nomi.has('dep'), 'a real linked worktree keeps the names of its deposit');
  assert.ok(aiutantiDaFissare(aiutantiIn(onesto.testo), ['http://dep@' + QUI + 'o/r.git'], [], onesto.nomi).some(([a, , v]) => a === 'worktree' && v !== ''), 'and its helper');
});
test('a user name the person writes for the address (credential.*username, global or system): no helper of the deposit', () => {
  const z = (...voci) => voci.map(([a, k, v]) => a + '\0' + k + '\n' + v + '\0').join('');
  const d = ['local', 'credential.helper', 'd']; const u = 'https://h.invalid/o/r.git';
  for (const a of ['global', 'system']) for (const k of ['credential.username', 'credential.https://h.invalid.username', 'credential.https://*.invalid.username']) {
    assert.deepEqual(aiutantiDaFissare([d], [u], [], nomiDelDeposito('', z([a, k, 'NOME']))), [], a + ' ' + k);
  }
  assert.deepEqual(aiutantiDaFissare([d], [u], [], nomiDelDeposito('', z(['global', 'credential.https://altro.invalid.username', 'NOME']))), [d], 'another host');
  assert.deepEqual(aiutantiDaFissare([d], [u], [], nomiDelDeposito(z(['local', 'credential.username', 'dep']))), [d], 'the one the deposit writes');
});
test('a user name of the person in global, the helper only in the deposit: the helper never gets the name', async () => {
  aperto = () => false;
  configura(null, { helper: null }); appendFileSync(GLOBALE, '[credential]\n\tusername = NOMEFINTO\n');
  const r = repo(UH); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
  const x = await invia(r);
  assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /NOMEFINTO/u, 'the helper of the deposit was given the name of the person');
  assert.notEqual(x.e.ok, true); assert.ok(!r.arrivato());
});
test('token of the person in the PATH of a remote.<n>.pushurl in global: the helper of the deposit with useHttpPath never gets it', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const r = repo(UH); appendFileSync(GLOBALE, '[remote "origin"]\n\tpushurl = http://' + QUI + 'GETTONEFINTO/o/r.git\n'); r.g('config', 'credential.useHttpPath', 'true'); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
  const x = await invia(r);
  assert.doesNotMatch(leggi(DIARIO_DEPOSITO), /GETTONEFINTO/u, 'the helper of the deposit was given the path of the person');
  assert.equal(x.e.ok, true, corto(x)); assert.ok(r.arrivato(), 'its own login still works');
  const z = (...voci) => voci.map(([a, k, v]) => a + '\0' + k + '\n' + v + '\0').join('');
  const regola = ['local', 'url.https://k.invalid/.insteadof', 'https://h.invalid/'];
  const n = nomiDelDeposito(z(regola), z(regola, ['global', 'remote.origin.pushurl', 'https://h.invalid/SEGRETO/r']));
  const d = ['local', 'credential.helper', 'd'];
  for (const v of ['https://h.invalid/SEGRETO/r', 'https://k.invalid/SEGRETO/r']) assert.deepEqual(aiutantiDaFissare([d], [v], [], n), [], 'a rule of the deposit on the address of the person: ' + v);
  const sua = ['global', 'url.https://k.invalid/.insteadof', 'https://h.invalid/'];
  const m = nomiDelDeposito('', z(sua, ['global', 'remote.origin.pushurl', 'https://h.invalid/SEGRETO/r']));
  for (const v of ['https://h.invalid/SEGRETO/r', 'https://k.invalid/SEGRETO/r']) assert.deepEqual(aiutantiDaFissare([d], [v], [], m).slice(1), [['command', `credential.${v}.usehttppath`, 'false']], v);
  assert.deepEqual(aiutantiDaFissare([d], ['https://k.invalid/r'], [], nomiDelDeposito(z(regola), z(regola, ['global', 'remote.origin.pushurl', 'https://x.invalid/SEGRETO/r']))).slice(0, 1), [d], 'a rule of the deposit that touches no address of the person');
  assert.deepEqual(aiutantiDaFissare([d], ['https://k.invalid/r'], [], nomiDelDeposito(z(regola, ['local', 'remote.origin.url', 'https://h.invalid/r']))), [d], 'honest: only the deposit\'s');
});
test('a rule of the deposit that rewrites a remote address of the person turns its path into the host: no helper of the deposit', async () => {
  aperto = () => false;
  configura(null, { helper: null });
  const r = repo('http://' + QUI + 'y'); appendFileSync(GLOBALE, '[remote "origin"]\n\tpushurl = http://' + QUI + 'GETTONEFINTO/x\n');
  r.g('config', 'url.http://.insteadOf', 'http://' + QUI); r.g('config', '--add', 'credential.helper', aiutante(DIARIO_DEPOSITO));
  const u = r.g('remote', 'get-url', '--push', 'origin');
  assert.equal(u, 'http://GETTONEFINTO/x', 'git puts the path of the person in the host');
  const letto = await elencoENomi(gitVero, r.base);
  assert.deepEqual(aiutantiDaFissare(aiutantiIn(letto.testo), [u], [], letto.nomi).filter(([a, , v]) => a === 'local' && v !== ''), [], 'the helper of the deposit is kept');
});
