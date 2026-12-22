/*
 * 0.2.9: l'invio https con `http.sslBackend=openssl` su Git per Windows. La chiave vuota `http.<u>.curloptResolve=` che TALOS fissa
 * prima dell'invio faceva caricare a git la libcurl di serie (solo schannel): «Unsupported SSL backend 'openssl'», nessuna connessione.
 * La cura non fissa quel vuoto solo dove git dimostra di fermarsi con qualsiasi curloptResolve (src/git-sonda-resolve.mjs).
 * Qui: git vero, server https locale con un certificato generato adesso, invio vero del servizio, e le gare dei giri 24-26: il
 * deposito scrive la chiave all'istante del push. Solo 127.0.0.x, configurazione git solo in file nostri.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync, spawn } from 'node:child_process';
import { createServer } from 'node:https';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(process.env.TALOS_PROVA_TMP || tmpdir(), 'invio-ssl-')));
const GLOBALE = `${CASA}/.gitconfig`;
const VUOTO = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, ''); writeFileSync(VUOTO, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: VUOTO, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit } = await import('../src/git-service.mjs');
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

let deposito = null; // il deposito nudo che il server serve adesso
let connessioni = 0;
let spia = 0;
const riga = (s) => (s.length + 4).toString(16).padStart(4, '0') + s;
function servi(q, s) {
  const servizio = /git-(upload|receive)-pack/u.exec(q.url)?.[0];
  const annuncio = q.url.includes('info/refs');
  s.writeHead(200, { 'content-type': `application/x-${servizio}-${annuncio ? 'advertisement' : 'result'}` });
  if (annuncio) s.write(`${riga(`# service=${servizio}\n`)}0000`);
  const c = spawn('git', [servizio.slice(4), '--stateless-rpc', ...(annuncio ? ['--advertise-refs'] : []), deposito], { stdio: ['pipe', 'pipe', 'ignore'] });
  q.pipe(c.stdin); c.stdout.pipe(s);
}
let srv = null; let evil = null; let P = 0;
if (certificato) {
  const tls = { key: readFileSync(`${CASA}/k.pem`), cert: readFileSync(`${CASA}/c.pem`) };
  srv = createServer(tls, servi); srv.on('connection', () => { connessioni += 1; });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  P = srv.address().port;
  evil = createServer(tls, servi); evil.on('connection', () => { spia += 1; });
  await new Promise((ok) => { evil.once('error', () => { evil = null; ok(); }); evil.listen(P, '127.0.0.9', ok); }); // macOS: 127.0.0.9 non c'e
}
after(() => { for (const x of [srv, evil]) { x?.closeAllConnections?.(); x?.close(); } });
const U = `https://localhost:${P}/o/r.git`;
const configura = (backend, altro = '') => writeFileSync(GLOBALE, `[http]\n${backend ? `\tsslBackend = ${backend}\n` : ''}\tsslCAInfo = ${CASA}/c.pem\n\tschannelUseSSLCAInfo = true\n\tschannelCheckRevoke = false\n${altro}`);

function repo() {
  const radice = barre(mkdtempSync(`${CASA}/r-`));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  deposito = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', deposito]);
  g('remote', 'add', 'origin', deposito); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  g('remote', 'set-url', 'origin', U);
  const testa = g('rev-parse', 'HEAD');
  return { base, g, testa, arrivato: () => execFileSync('git', ['rev-parse', 'main'], { cwd: deposito, encoding: 'utf8' }).trim() === testa };
}
async function invia(r, { vero = false, alPush = null } = {}) {
  const rete = [];
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (o.ambiente) rete.push([...argomenti]);
    if (o.ambiente && argomenti.includes('push') && argomenti.includes('--porcelain')) alPush?.();
    const c = execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } }, (err, so, se) => {
      esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') });
    });
    c.stdin.on('error', () => {}); if (typeof o.ingresso === 'string') c.stdin.end(o.ingresso);
  });
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, ...(vero ? {} : { eseguiGitFn: fn }) });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  connessioni = 0; spia = 0;
  const e = await s.invia({ sessionId: 's', visto });
  return { e, rete, push: rete.find((a) => a.includes('--porcelain') && a.includes('push')) ?? null };
}
const valoriDi = (argomenti, chiave) => argomenti.filter((a) => a.startsWith(`http.${U}.${chiave}=`)).map((a) => a.slice(`http.${U}.${chiave}=`.length));
const corto = (x) => JSON.stringify(x.e).slice(0, 400);

test('Invio https vero col backend openssl, esecutore vero di TALOS: il commit arriva', { skip: senza }, async () => {
  configura('openssl');
  const r = repo();
  const x = await invia(r, { vero: true });
  assert.equal(x.e.ok, true, corto(x));
  assert.ok(connessioni > 0 && r.arrivato(), 'il commit non e arrivato');
});

test('openssl: il backend della persona resta fissato; il vuoto di curloptResolve manca solo dove fermerebbe git', { skip: senza }, async () => {
  configura('openssl');
  const r = repo();
  const x = await invia(r);
  assert.equal(x.e.ok, true, corto(x));
  assert.ok(r.arrivato());
  for (const a of x.rete.filter((y) => y.includes('ls-remote') || y.includes('--porcelain'))) {
    assert.deepEqual(valoriDi(a, 'sslBackend'), ['openssl']);
    assert.deepEqual(valoriDi(a, 'curloptResolve'), colpito ? [] : ['']);
    assert.deepEqual(valoriDi(a, 'extraHeader'), ['']);
  }
});

for (const backend of [null, 'schannel']) {
  test(`Backend ${backend ?? 'non scelto'}: il vuoto resta fissato e l invio arriva`, { skip: !certificato ? senza : backend === 'schannel' && !haSchannel ? 'senza schannel' : false }, async () => {
    configura(backend);
    const r = repo();
    const x = await invia(r);
    assert.equal(x.e.ok, true, corto(x));
    assert.ok(r.arrivato());
    assert.deepEqual(valoriDi(x.push, 'curloptResolve'), ['']);
    assert.deepEqual(valoriDi(x.push, 'sslBackend'), backend ? [backend] : []);
  });
}

/* LA GARA: il deposito scrive all'istante del push. La spia su 127.0.0.9 (stessa porta, stesso certificato) non deve ricevere niente */
const R = `localhost:${P}:127.0.0.9`;
const GARE = {
  'generica': [['http.curloptResolve', R]],
  'per indirizzo': [[`http.${U}.curloptResolve`, R]],
  'host in maiuscolo': [[`http.${U.replace('localhost', 'LOCALHOST')}.curloptResolve`, R]],
  'vuota e poi piena': [['http.curloptResolve', ''], [`http.${U}.curloptResolve`, R]],
  'col backend cambiato': [[`http.${U}.sslBackend`, 'schannel'], ['http.sslBackend', 'schannel'], [`http.${U}.curloptResolve`, R]],
  'con sslVerify spento': [[`http.${U}.sslVerify`, 'false'], [`http.${U}.curloptResolve`, R]],
};
for (const backend of ['openssl', null]) {
  for (const [nome, righe] of Object.entries(GARE)) {
    test(`Gara al push, backend ${backend ?? 'non scelto'}, chiave ${nome}: nessuna connessione alla spia`, { skip: backend ? senza : !certificato ? senza : false }, async () => {
      configura(backend);
      const r = repo();
      let prima = -1;
      const x = await invia(r, { alPush: () => { for (const [k, v] of righe) r.g('config', '--add', k, v); prima = connessioni; } });
      assert.ok(x.push, `il push non e partito: ${corto(x)}`);
      assert.equal(spia, 0, 'il push e andato alla spia');
      if (backend && colpito) {
        assert.equal(connessioni, prima, 'git doveva fermarsi prima della rete');
        assert.notEqual(x.e.ok, true);
        assert.equal(r.arrivato(), false);
      }
    });
  }
}

test('Controllo della spia: senza le chiavi di TALOS la stessa riga ci porta la connessione', { skip: !certificato || !evil ? 'senza spia' : false }, async () => {
  configura(null);
  spia = 0;
  const r = repo();
  await new Promise((ok) => execFile('git', ['-c', `http.curloptResolve=${R}`, 'ls-remote', U], { cwd: r.base }, ok));
  assert.ok(spia > 0, 'la spia non vede niente: le gare non proverebbero niente');
});

test('Chi ha un curloptResolve suo, globale: resta fissato col suo valore, anche con openssl', { skip: senza }, async () => {
  configura('openssl', `\tcurloptResolve = localhost:${P}:127.0.0.1\n`);
  const x = await invia(repo());
  const chiamata = x.rete.find((a) => a.includes('ls-remote'));
  assert.ok(chiamata, corto(x));
  assert.deepEqual(valoriDi(chiamata, 'curloptResolve'), ['', `localhost:${P}:127.0.0.1`]);
  if (colpito) assert.notEqual(x.e.ok, true); // quel git si ferma anche nel terminale: TALOS non gli toglie la riga
});

test('La sonda: solo la prova completa toglie il vuoto; ogni dubbio lo lascia', async () => {
  const { ogniResolveFermaGit } = await import('../src/git-sonda-resolve.mjs');
  const vivo = { codice: 0, stdout: 'fetch\npush\n\n' }; const morto = { codice: 128, stdout: '' };
  const prova = async (vuoto, niente, pieno, backend = 'openssl', u = 'https://h.invalid/r') => {
    const visti = [];
    const git = async (_c, a, o) => {
      visti.push(a);
      assert.equal(o.ingresso, 'capabilities\n'); assert.equal(o.rete, undefined);
      const v = a.filter((x) => x.startsWith(`http.${u}.curloptResolve=`));
      return v.length === 0 ? niente : v[0].endsWith('=') ? vuoto : pieno;
    };
    const esito = await ogniResolveFermaGit(git, CASA, u, backend);
    for (const a of visti) assert.ok(a.includes(`http.${u}.sslBackend=${backend}`), 'la sonda deve usare il backend dell invio');
    return esito;
  };
  assert.equal(await prova(morto, vivo, morto), true);
  assert.equal(await prova(vivo, vivo, vivo), false, 'git sano');
  assert.equal(await prova(morto, morto, morto), false, 'git rotto comunque');
  assert.equal(await prova(morto, vivo, vivo), false, 'un valore passa: sarebbe il varco');
  const dubbi = [{ codice: null, stdout: '' }, { codice: 1, stdout: '' }, { codice: 128, stdout: 'fetch\n' }, undefined];
  for (const d of dubbi) { assert.equal(await prova(d, vivo, morto), false); assert.equal(await prova(morto, d, morto), false); assert.equal(await prova(morto, vivo, d), false); }
  for (const b of [undefined, null, '']) assert.equal(await ogniResolveFermaGit(() => assert.fail('nessuna sonda senza backend'), CASA, 'https://h.invalid/r', b), false);
  assert.equal(await prova(morto, vivo, morto, 'openssl', 'https://h.invalid/a=b'), false);
});
