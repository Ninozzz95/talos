// Giro 23 di A2 di TALOS Cyber (17/12/2026): le cure della rilettura del giro 22.
//   M1: http.sslVerify del deposito letto da git stesso (--type=bool): ogni valore che git legge falso (0x0, 00, -0, 0k) o che git non
//       sa leggere ferma l'invio (push-http-ssl-off). Nessuna lista scritta a mano.
//   M2: nel deposito (local e worktree) remote.<qualunque>.proxy e proxyAuthMethod, e ogni http.* / http.<url>.* salvo postBuffer,
//       lowSpeedLimit, lowSpeedTime (e sslVerify vero) fermano l'invio, con la chiave nella frase. Globali e di sistema: come sono.
//   B1: il controllo ls-remote e il push fissano -c http.<indirizzo>.sslVerify, -c http.<indirizzo>.proxy, -c remote.<nome>.proxy e
//       -c remote.<indirizzo>.proxy ai valori letti prima: una chiave scritta dopo non cambia cosa usa git (provato con git config).
//   B2: `C:percorso` (unita senza barra) e una cartella su Windows, non ssh.
//   B3: la frase di un remoto http:// irraggiungibile dice che il rimando a https:// non si segue.
// Solo remoti NUDI locali in cartelle temporanee, git finto per gli indirizzi finti, HOME finta, nessuna rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r23-casa-')));
const GLOBALE = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit, protocolloDi, protocolliConsentiti } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r23-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { radice, base, g, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const suSUP = (r) => r.g('rev-parse', 'HEAD') === execFileSync('git', ['--git-dir', r.SUP, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
const breve = (e) => String(JSON.stringify(e)).slice(0, 700);
const chiaviC = (argomenti) => { const m = new Map(); for (let i = 0; i < argomenti.length - 1; i += 1) if (argomenti[i] === '-c') { const [k, ...v] = argomenti[i + 1].split('='); m.set(k.toLowerCase(), v.join('=')); } return m; };

function gitCheGuarda({ rispondi = null } = {}) {
  const visti = { push: null, ambientePush: null, controlli: [], ambientiControlli: [], rete: 0 };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (o.ambiente) visti.rete += 1;
    if (argomenti.includes('push') && argomenti.includes('--porcelain')) { visti.push = [...argomenti]; visti.ambientePush = { ...o.ambiente }; }
    if (argomenti.includes('ls-remote') && !argomenti.includes('--get-url')) { visti.controlli.push([...argomenti]); visti.ambientiControlli.push({ ...(o.ambiente ?? {}) }); }
    if (o.ambiente && rispondi) { esci(rispondi(argomenti)); return; }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
  });
  return { fn, visti };
}
const nonRaggiungibile = () => ({ codice: 128, stdout: '', stderr: 'fatal: unable to access (prova, nessuna rete)' });
async function invia(r, opzioni = {}) {
  const guarda = gitCheGuarda(opzioni);
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: guarda.fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  return { e: await s.invia({ sessionId: 's', visto }), carta: c, visti: guarda.visti };
}
const URL_H = 'https://example.invalid/me/r.git';
const MALE = 'http://127.0.0.1:9';
/* cosa userebbe git con le chiavi -c di quella chiamata, chiesto a git stesso (config, nessuna rete) */
function valutaCon(r, argomenti, verbo) {
  const pre = argomenti.slice(0, argomenti.indexOf(verbo));
  const q = (...a) => { try { return execFileSync('git', [...pre, 'config', ...a], { cwd: r.base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\r?\n$/u, ''); } catch (e) { return `<errore ${e.status}>`; } };
  return { ssl: q('--type=bool', '--get-urlmatch', 'http.sslVerify', URL_H), proxy: q('--get-urlmatch', 'http.proxy', URL_H), remoto: q('--get', 'remote.origin.proxy'), remotoUrl: q('--get', `remote.${URL_H}.proxy`) };
}
/* la gara: chiavi del deposito scritte dopo la carta, anche con maiuscole strane nell'indirizzo */
const avvelena = (r) => {
  r.g('config', 'http.sslVerify', 'false'); r.g('config', `http.${URL_H.replace('https://example.invalid', 'HTTPS://EXAMPLE.INVALID')}.sslVerify`, '0x0');
  r.g('config', 'http.proxy', MALE); r.g('config', `http.${URL_H.replace('https://example.invalid', 'HTTPS://EXAMPLE.INVALID')}.proxy`, MALE);
  r.g('config', 'remote.origin.proxy', MALE); r.g('config', `remote.${URL_H}.proxy`, MALE);
};

test('M1: http.sslVerify che git legge falso (0x0, 00, -0, 0k, anche per indirizzo) o illeggibile: niente invio, nessuna rete', async () => {
  for (const [k, v] of [['http.sslVerify', '0x0'], ['http.sslVerify', '00'], ['http.sslVerify', '-0'], ['http.sslVerify', '0k'], ['http.https://example.invalid/.sslVerify', '00'], ['http.sslVerify', 'forse']]) {
    const r = repo();
    try {
      r.g('config', k, v);
      const { e, visti } = await invia(r);
      assert.equal(e.ok, false, `${k}=${v}: ${breve(e)}`);
      assert.equal(e.reason, 'push-http-ssl-off', `${k}=${v}: ${breve(e)}`);
      assert.equal(visti.rete, 0, `${k}=${v}`);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  }
});

test('M2: remote.<n>.proxy, remote.<indirizzo>.proxy, proxyAuthMethod, http.curloptResolve, extraHeader, http.<url>.proxy con maiuscole: niente invio, la chiave nella frase', async () => {
  for (const [k, v, reason] of [
    ['remote.origin.proxy', MALE, 'push-http-proxy'], [`remote.${URL_H}.proxy`, MALE, 'push-http-proxy'], ['remote.origin.proxyAuthMethod', 'basic', 'push-http-proxy'],
    ['http.HTTPS://EXAMPLE.invalid/.PROXY', MALE, 'push-http-proxy'], ['http.curloptResolve', 'example.invalid:443:127.0.0.1', 'push-http-setting'],
    ['http.extraHeader', 'X-Prova: 1', 'push-http-setting'], ['http.sslCAInfo', 'C:/x/ca.pem', 'push-http-setting'], ['http.https://example.invalid/.sslBackend', 'schannel', 'push-http-setting'],
  ]) {
    const r = repo();
    try {
      r.g('config', k, v);
      const { e, visti } = await invia(r);
      assert.equal(e.ok, false, `${k}: ${breve(e)}`);
      assert.equal(e.reason, reason, `${k}: ${breve(e)}`);
      const nomeChiave = k.slice(k.lastIndexOf('.') + 1).toLowerCase();
      assert.ok(e.erroreAvvio.toLowerCase().includes(nomeChiave), `${k}: la frase non nomina la chiave: ${e.erroreAvvio}`);
      assert.equal(visti.rete, 0, k);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  }
});

test('B1: una chiave scritta dopo la carta, appena prima del controllo ls-remote, non cambia cosa usa git', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
    let visto = null;
    const { e, visti } = await invia(r, { rispondi: (a) => {
      if (a.includes('ls-remote') && !visto) { avvelena(r); visto = valutaCon(r, a, 'ls-remote'); }
      return { codice: 0, stdout: '', stderr: '' };
    } });
    assert.ok(visto, breve(e));
    assert.equal(visti.controlli.length >= 1, true);
    assert.deepEqual(visto, { ssl: 'true', proxy: '', remoto: '', remotoUrl: '' }, breve(visto));
  } finally { r.via(); }
});

test('B1: una chiave scritta dopo la carta, appena prima del push, non cambia cosa usa git', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
    let visto = null;
    const { e, visti } = await invia(r, { rispondi: (a) => {
      if (a.includes('push') && a.includes('--porcelain')) { avvelena(r); visto = valutaCon(r, a, 'push'); return { codice: 1, stdout: '', stderr: 'prova' }; }
      return { codice: 0, stdout: '', stderr: '' };
    } });
    assert.ok(visti.push, `il push non e partito: ${breve(e)}`);
    assert.deepEqual(visto, { ssl: 'true', proxy: '', remoto: '', remotoUrl: '' }, breve(visto));
    assert.equal(e.ok, false);
  } finally { r.via(); }
});

test('onesti: https con aiutante e http.proxy GLOBALE: il controllo usa il proxy globale, fissato, e la verifica TLS', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, '[http]\n\tproxy = http://127.0.0.1:8\n');
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
    const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'remote-unreachable', breve(e));
    const c = chiaviC(visti.controlli[0]);
    assert.equal(c.get(`http.${URL_H}.proxy`), 'http://127.0.0.1:8');
    assert.equal(c.get('remote.origin.proxy'), 'http://127.0.0.1:8');
    assert.equal(c.get(`http.${URL_H}.sslverify`), 'true');
    /* giro 26: l'unico aiutante generico e la guardia di TALOS (quit=1 se non identico), giro 27: useHttpPath non forzato (rompeva gli store per host) */ assert.match(c.get('credential.helper'), /^!f\(\) \{ test "\$1" = get.*echo quit=1; \}; f$/u); assert.equal(c.get('credential.usehttppath'), undefined); /* giro 25 (M3): l'aiutante generico si fissa per indirizzo */
    assert.equal(c.get(`credential.${URL_H}.helper`), '!true');
    assert.doesNotMatch(e.erroreAvvio, /redirect/iu, 'https: niente frase sul rimando');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('onesti: http.postBuffer, lowSpeedLimit, lowSpeedTime e sslVerify vero nel deposito; http.proxy globale; cartella: spinge davvero', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, '[http]\n\tproxy = http://127.0.0.1:8\n');
    r.g('config', 'http.postBuffer', '524288000'); r.g('config', 'http.lowSpeedLimit', '1000'); r.g('config', 'http.https://example.invalid/.lowSpeedTime', '30'); r.g('config', 'http.sslVerify', 'true');
    const { e } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('onesti: ssh di serie arriva al controllo con il protocollo ssh', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'git@example.invalid:me/r.git');
    const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'remote-unreachable', breve(e));
    assert.equal(visti.ambientiControlli[0].GIT_ALLOW_PROTOCOL, 'ssh');
  } finally { r.via(); }
});

test('B2: `C:percorso` (unita senza barra) e una cartella su Windows: protocollo file, e il push parte davvero', { skip: process.platform !== 'win32' }, async () => {
  assert.equal(protocolloDi('C:path'), 'file');
  assert.equal(protocolloDi('c:\\x'), 'file');
  assert.equal(protocolliConsentiti(['C:path']), 'file');
  assert.equal(protocolloDi('git@h:me/r'), 'ssh');
  const r = repo();
  try {
    const rel = barre(relative(r.base, r.SUP));
    r.g('remote', 'set-url', 'origin', `${r.base.slice(0, 2)}${rel}`);
    const { e, visti } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
    assert.equal(visti.ambientePush?.GIT_ALLOW_PROTOCOL, 'file');
  } finally { r.via(); }
});

test('B3: un remoto http:// irraggiungibile: la frase dice che il rimando a https:// non si segue', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'http://example.invalid/me/r.git'); r.g('config', 'credential.helper', '!true');
    const { e } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'remote-unreachable', breve(e));
    assert.match(e.erroreAvvio, /redirect/iu);
    assert.match(e.erroreAvvio, /https:\/\//u);
  } finally { r.via(); }
});
