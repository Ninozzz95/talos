/*
 * A2 cyber giro 26 (MEDIO 1 della rilettura del giro 25): tra l'ultima rilettura e il push il deposito puo aggiungere
 * `url.<u>/x.insteadOf=<u>` e chiavi `http.<u>/x.*` (curloptResolve, sslVerify, extraHeader), anche con include.path. La chiave
 * piu lunga batte i `-c http.<u>.*` fissati, e l'aiutante per indirizzo `credential.<u>.helper` (M3) vale anche per `<u>/x`:
 * il token andava all'IP scelto. Cura: `credential.useHttpPath=true` e l'aiutante di guardia di TALOS, che lascia rispondere
 * l'aiutante vero SOLO per l'indirizzo identico a quello della carta; e un insteadOf che tocca l'indirizzo ferma l'invio.
 * Con git vero e un server http locale (solo 127.0.0.1, token finti).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r26-casa-')));
const GLOBALE = `${CASA}/g.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit, chiaviDiRete, improntaDiConfig } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

const AIUTANTE = '!f() { echo username=u; echo password=SEGRETO26; }; f';
const H = 'talos-host.example';
const visti = [];
const srv = createServer((q, s) => {
  const a = q.headers.authorization ? Buffer.from(q.headers.authorization.split(' ')[1] ?? '', 'base64').toString() : '-';
  visti.push(`${q.url} auth=${a}`); s.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }); s.end();
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const P = srv.address().port;
srv.unref();
after(() => { srv.closeAllConnections?.(); srv.close(); });

/* le chiavi -c che TALOS userebbe per l'indirizzo confermato u, con l'aiutante generico confermato dalla carta */
/* giro 27: con l'impronta della configurazione del deposito `d` presa ADESSO (l'ultimo controllo); cio che si scrive dopo e gara */
function pins(u, altriAiutanti = [], d = null) {
  const http = { nome: 'origin', proxyRemoto: '', indirizzi: [{ indirizzo: u, ssl: 'true', proxy: '', fissi: [['extraHeader', ''], ['curloptResolve', '']] }] };
  const imp = d ? improntaDiConfig(execFileSync('git', ['config', '--list', '--show-scope', '-z'], { cwd: d, encoding: 'utf8' })) : null;
  const c = chiaviDiRete([['global', 'credential.helper', AIUTANTE], ...altriAiutanti], [u], http, imp);
  assert.ok(Array.isArray(c), 'chiaviDiRete ha rifiutato');
  return c;
}
function deposito(u) {
  const d = barre(mkdtempSync(join(BASE, 'a2r26-')));
  const g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  g('remote', 'add', 'origin', u);
  return { d, g, via: () => rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
/* push vero coi pin di TALOS, dopo che il deposito ha scritto le chiavi della gara: cosa riceve il server */
async function pushVero(u, gara, altriAiutanti = []) {
  const r = deposito(u);
  try {
    const chiavi = pins(u, altriAiutanti, r.d);
    for (const [k, v] of gara(r.d)) r.g('config', '--add', k, v);
    visti.length = 0;
    const env = { ...process.env, GIT_ALLOW_PROTOCOL: 'http' };
    const err = await new Promise((ok) => {
      const c = spawn('git', [...chiavi, 'push', '--porcelain', '--no-follow-tags', '--no-signed', '--recurse-submodules=no', '--', 'origin', 'HEAD:refs/heads/main'], { cwd: r.d, env });
      let e = ''; c.stderr.on('data', (b) => { e += b; }); c.on('close', () => ok(e));
    });
    return { server: [...visti], err: err.trim().slice(0, 300) };
  } finally { r.via(); }
}
const U = `http://${H}:${P}/o/r.git`;
const conToken = (x) => x.server.some((l) => l.includes('SEGRETO26'));

test('Controllo onesto: indirizzo vero su 127.0.0.1, il server riceve il token', async () => {
  const u = `http://127.0.0.1:${P}/o/r.git`;
  const x = await pushVero(u, () => []);
  assert.ok(conToken(x), `il push onesto non ha piu il token: ${JSON.stringify(x)}`);
});

test('C2: insteadOf verso <u>/x (stesso host) + curloptResolve e extraHeader per <u>/x: nessun token', async () => {
  const x = await pushVero(U, () => [[`url.${U}/x.insteadOf`, U], [`http.${U}/x.curloptResolve`, `${H}:${P}:127.0.0.1`], [`http.${U}/x.extraHeader`, 'X-Evil: 1']]);
  assert.ok(x.server.length > 0, `la gara non ha portato al server (prova non valida): ${JSON.stringify(x)}`);
  assert.ok(!conToken(x), `BUCO MEDIO 1 (C2): ${JSON.stringify(x)}`);
});

test('C2b: le stesse chiavi da un include.path: nessun token', async () => {
  const x = await pushVero(U, (d) => {
    writeFileSync(`${d}/../a2r26-incluso-${P}.gitconfig`, `[url "${U}/x"]\n\tinsteadOf = ${U}\n[http "${U}/x"]\n\tcurloptResolve = ${H}:${P}:127.0.0.1\n`);
    return [['include.path', barre(join(d, '..', `a2r26-incluso-${P}.gitconfig`))]];
  });
  rmSync(join(BASE, `a2r26-incluso-${P}.gitconfig`), { force: true });
  assert.ok(x.server.length > 0, `la gara non ha portato al server (prova non valida): ${JSON.stringify(x)}`);
  assert.ok(!conToken(x), `BUCO MEDIO 1 (C2b): ${JSON.stringify(x)}`);
});

test('C2c: altro percorso dello stesso host con un aiutante per host della carta, e useHttpPath=false nel deposito: nessun token', async () => {
  const altro = `http://${H}:${P}/ladro/r.git`;
  const x = await pushVero(U, () => [[`url.${altro}.insteadOf`, U], [`http.${altro}.curloptResolve`, `${H}:${P}:127.0.0.1`], [`credential.${altro}.useHttpPath`, 'false']],
    [['global', `credential.http://${H}:${P}.helper`, AIUTANTE]]);
  assert.ok(x.server.length > 0, `la gara non ha portato al server (prova non valida): ${JSON.stringify(x)}`);
  assert.ok(!conToken(x), `BUCO MEDIO 1 (C2c): ${JSON.stringify(x)}`);
});

test('C3: insteadOf verso un altro host (evil.invalid): nessun token', async () => {
  const x = await pushVero(U, () => [[`url.http://evil.invalid:${P}/x.insteadOf`, U], [`http.http://evil.invalid:${P}/x.curloptResolve`, `evil.invalid:${P}:127.0.0.1`]]);
  assert.ok(!conToken(x), `BUCO (C3): ${JSON.stringify(x)}`);
});

/* git credential fill coi pin di TALOS: lo stesso aiutante che userebbe il push */
function fill(cartella, c, url) {
  try { return execFileSync('git', [...c, 'credential', 'fill'], { cwd: cartella, input: `url=${url}\n\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).includes('SEGRETO26'); } catch { return false; }
}

test('C2s (https): http.<u>/x.sslVerify=false vince sul pin, ma per <u>/x nessun token; per <u> si', () => {
  const u = 'https://h.example/o/r.git';
  const r = deposito(u);
  try {
    /* giro 27: il confronto del percorso vale quando l'owner ha useHttpPath (TALOS non lo forza piu); senza, tiene l'impronta (giro 27) */
    r.g('config', 'credential.useHttpPath', 'true');
    r.g('config', `http.${u}/x.sslVerify`, 'false'); r.g('config', `url.${u}/x.insteadOf`, u);
    const c = pins(u, [], r.d);
    const ssl = execFileSync('git', [...c, 'config', '--type=bool', '--get-urlmatch', 'http.sslVerify', `${u}/x`], { cwd: r.d, encoding: 'utf8' }).trim();
    assert.equal(ssl, 'false', 'la variante sslVerify non e attiva (prova non valida)');
    assert.equal(fill(r.d, c, `${u}/x`), false, 'BUCO MEDIO 1 (https sslVerify): token per <u>/x');
    assert.equal(fill(r.d, c, u), true, 'l indirizzo confermato non ha piu il token');
  } finally { r.via(); }
});

test('Casi del lab1: onesti col token, gli altri senza; %2F resta senza token (si chiude in modo sicuro)', () => {
  const r = deposito('https://h.example/o/r');
  try {
    const casi = [
      ['https://h.example/o/r', 'https://H.EXAMPLE/o/r', true], ['https://h.example/o/r', 'https://h.example:443/o/r', true],
      ['https://h.example/o/r', 'https://evil@h.example/o/r', true], ['https://h.example/o/r', 'https://h.example/o/r/', true],
      ['https://h.example/o/r/', 'https://h.example/o/r', true], ['https://H.Example/o/r', 'https://h.example/o/r', true],
      ['https://h.example:443/o/r', 'https://h.example/o/r', true], ['https://h.example/o/a%41b', 'https://h.example/o/a%41b', true],
      ['https://h.example/o/r.git', 'https://h.example/o/r.git', true],
      ['https://h.example/o/r', 'https://h.example/o/r/x', false], ['https://h.example/o/r', 'https://h.example/o/r-evil', false],
      ['https://h.example/o/r', 'https://h.example/o/r/../r2', false], ['https://h.example/o/r', 'https://h.example/O/R', false],
      ['https://h.example/o/r', 'https://h.example:8443/o/r', false], ['https://h.example/o/r', 'http://h.example/o/r', false],
      ['https://h.example/o/r', 'https://h.example@evil.invalid/o/r', false], ['https://h.example/o/r', 'https://h.example.evil.invalid/o/r', false],
      ['https://h.example/o/r', 'https://h.example/o/r%2Fx', false], ['https://h.example', 'https://h.example/altro/x', false],
      ['https://h.example/o/a%2Fb', 'https://h.example/o/a%2Fb', false],
    ];
    r.g('config', 'credential.useHttpPath', 'true');
    for (const [u, req, atteso] of casi) assert.equal(fill(r.d, pins(u, [], r.d), req), atteso, `aiutante=${u} richiesta=${req}`);
    /* la porta conta: un aiutante della carta per un altro servizio dello stesso host (porta 8443) non risponde per una riscrittura verso di lui */
    assert.equal(fill(r.d, pins('https://h.example/o/r', [['global', 'credential.https://h.example:8443.helper', AIUTANTE]], r.d), 'https://h.example:8443/o/r'), false, 'porta ignorata');
  } finally { r.via(); }
});

/* il servizio: una regola insteadOf che tocca l'indirizzo confermato ferma l'invio, prima e al momento del push */
function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r26s-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { base, g, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const URL_H = 'https://example.invalid/me/r.git';
async function invia(r, aggancio) {
  const v = { push: null, regole: 0 };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    const regola = argomenti.includes('--get-regexp') && argomenti.some((a) => String(a).startsWith('^url'));
    if (regola) { v.regole += 1; aggancio.prima?.(v.regole); }
    const env = { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) };
    if (o.ambiente && argomenti.includes('push') && argomenti.includes('--porcelain')) { v.push = [...argomenti]; esci({ codice: 1, stdout: '', stderr: 'prova' }); return; }
    if (o.ambiente && argomenti.includes('ls-remote')) { esci({ codice: 0, stdout: '', stderr: '' }); return; }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env }, (err, so, se) => {
      if (regola) aggancio.dopo?.(v.regole);
      esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') });
    });
  });
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  return { e: await s.invia({ sessionId: 's', visto }), v };
}

test('Servizio: insteadOf che tocca l indirizzo scritto prima della rilettura: l invio non parte', async () => {
  writeFileSync(GLOBALE, `[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    const { e, v } = await invia(r, { prima: (n) => { if (n === 1) r.g('config', `url.${URL_H}/x.insteadOf`, URL_H); } });
    assert.equal(v.regole, 1, `controllo delle regole non chiamato prima: ${JSON.stringify(e).slice(0, 300)}`);
    assert.equal(e.reason, 'push-url-rewrite', JSON.stringify(e).slice(0, 300));
    assert.equal(v.push, null, 'il push e partito');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('Servizio: insteadOf scritto dopo il primo controllo (al momento del push): l invio non parte', async () => {
  writeFileSync(GLOBALE, `[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    const { e, v } = await invia(r, { dopo: (n) => { if (n === 1) r.g('config', `url.${URL_H}/x.pushInsteadOf`, URL_H); } });
    assert.equal(v.regole, 2, `secondo controllo mancante: ${JSON.stringify(e).slice(0, 300)}`);
    assert.equal(e.reason, 'push-url-rewrite', JSON.stringify(e).slice(0, 300));
    assert.equal(v.push, null, 'il push e partito');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('Servizio onesto: insteadOf che non tocca l indirizzo confermato non ferma niente, e il push ha la guardia', async () => {
  writeFileSync(GLOBALE, `[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n[url "https://example.invalid/"]\n\tinsteadOf = gh:\n`);
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'gh:me/r.git');
    const { e, v } = await invia(r, {});
    assert.ok(v.push, `rifiuto falso: ${JSON.stringify(e).slice(0, 300)}`);
    assert.equal(v.regole, 2);
    assert.ok(!v.push.some((a) => /usehttppath/iu.test(a)), 'giro 27: useHttpPath non si forza');
    assert.ok(v.push.indexOf('credential.helper=') < v.push.findIndex((a) => /^credential\.helper=!f.*quit=1/u.test(a)));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});
