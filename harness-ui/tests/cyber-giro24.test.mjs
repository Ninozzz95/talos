// Giro 24 di A2 di TALOS Cyber (17/12/2026): le cure della rilettura del giro 23.
//   M1 e B1: il controllo ls-remote e il push fissano per indirizzo intero anche sslCAInfo, sslCAPath, sslBackend, sslCert, sslKey,
//       sslCertPasswordProtected, cookieFile, extraHeader e curloptResolve (le liste: prima il vuoto, poi i valori) ai valori letti prima:
//       la sonda P3 (chiavi del deposito e globali scritte durante il controllo o tra la rilettura e il push, poi tolte) non cambia nulla.
//       Una chiave senza valore non si fissa: la rilettura subito dopo il controllo ferma l'invio.
//   B2: = nel nome o nell'indirizzo ha la sua frase. B4: sslVerify globale illeggibile: la frase dice globale.
//   B5: la frase di push-http-setting dice come spostare la chiave nella configurazione globale.
// Solo remoti NUDI locali in cartelle temporanee, git finto per gli indirizzi finti, HOME finta; rete solo verso 127.0.0.1 (git vero).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r24-casa-')));
const GLOBALE = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit, protocolloDi, protocolliConsentiti } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r24-')));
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


const U_MAIU = URL_H.replace('https://example.invalid', 'HTTPS://EXAMPLE.INVALID');
const ONESTE = [['sslCAInfo', 'C:/onesto/ca.pem'], ['sslCAPath', 'C:/onesto/certs'], ['sslBackend', 'openssl'], ['sslCert', 'C:/onesto/c.pem'],
  ['sslKey', 'C:/onesto/k.pem'], ['cookieFile', 'C:/onesto/cookie'], ['extraHeader', 'X-Onesto: 1'], ['curloptResolve', 'example.invalid:443:192.0.2.7']];
const GLOBALE_ONESTO = `[http]\n${ONESTE.map(([k, v]) => `\t${k} = ${v}\n`).join('')}`;
const MALE_CHIAVI = [['sslCAInfo', 'C:/attaccante/ca.pem'], ['sslCAPath', 'C:/attaccante/certs'], ['sslBackend', 'schannel'], ['sslCert', 'C:/attaccante/c.pem'],
  ['sslKey', 'C:/attaccante/k.pem'], ['sslCertPasswordProtected', 'true'], ['cookieFile', 'C:/attaccante/cookie'], ['extraHeader', 'X-Male: 1'],
  ['curloptResolve', 'example.invalid:443:127.0.0.1']];
/* P3: nel deposito (generica e per indirizzo con maiuscole) e nel globale (per indirizzo), scritte dopo i controlli */
const attacca = (r) => {
  for (const [k, v] of MALE_CHIAVI) { r.g('config', `http.${k}`, v); r.g('config', `http.${U_MAIU}.${k}`, v); r.g('config', '--global', '--add', `http.${U_MAIU}.${k}`, v); }
};
const togli = (r) => { for (const [k] of MALE_CHIAVI) { r.g('config', '--unset-all', `http.${k}`); r.g('config', '--unset-all', `http.${U_MAIU}.${k}`); } writeFileSync(GLOBALE, GLOBALE_ONESTO); };
function chiaviUsate(r, argomenti, verbo) {
  const pre = argomenti.slice(0, argomenti.indexOf(verbo));
  const q = (k) => { try { return execFileSync('git', [...pre, 'config', '--get-urlmatch', `http.${k}`, URL_H], { cwd: r.base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\r?\n$/u, ''); } catch (e) { return `<errore ${e.status}>`; } };
  return Object.fromEntries(MALE_CHIAVI.map(([k]) => [k, q(k)]));
}
const ATTESE = { ...Object.fromEntries(ONESTE), sslCertPasswordProtected: 'false' };

test('M1 P3: chiavi http del deposito e globali scritte durante il controllo ls-remote, poi tolte: git usa i valori fissati', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, GLOBALE_ONESTO);
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
    let visto = null;
    const { e, visti } = await invia(r, { rispondi: (a) => {
      if (a.includes('ls-remote') && !visto) { attacca(r); visto = chiaviUsate(r, a, 'ls-remote'); togli(r); }
      if (a.includes('push') && a.includes('--porcelain')) return { codice: 1, stdout: '', stderr: 'prova' };
      return { codice: 0, stdout: '', stderr: '' };
    } });
    assert.ok(visto, breve(e));
    assert.deepEqual(visto, ATTESE, breve(visto));
    assert.notEqual(e.ok, true, breve(e));
    if (visti.push) assert.deepEqual(chiaviUsate(r, visti.push, 'push'), ATTESE);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('M1 P3: chiavi http scritte tra la rilettura e il push: il push usa i valori fissati', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, GLOBALE_ONESTO);
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
    let visto = null;
    const { e, visti } = await invia(r, { rispondi: (a) => {
      if (a.includes('push') && a.includes('--porcelain')) { attacca(r); visto = chiaviUsate(r, a, 'push'); togli(r); return { codice: 1, stdout: '', stderr: 'prova' }; }
      return { codice: 0, stdout: '', stderr: '' };
    } });
    assert.ok(visti.push, `il push non e partito: ${breve(e)}`);
    assert.deepEqual(visto, ATTESE, breve(visto));
    assert.notEqual(e.ok, true, breve(e));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('M1: una chiave http senza valore (non fissabile) scritta durante il controllo e lasciata: niente push', async () => {
  for (const [k, v] of [['sslCAPath', 'C:/attaccante/certs'], ['sslCAInfo', 'C:/attaccante/ca.pem']]) {
    const r = repo();
    try {
      r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true');
      let scritto = false;
      const { e, visti } = await invia(r, { rispondi: (a) => {
        if (a.includes('ls-remote') && !scritto) { scritto = true; r.g('config', '--global', `http.${k}`, v); }
        return { codice: 0, stdout: '', stderr: '' };
      } });
      assert.equal(scritto, true);
      assert.equal(visti.push, null, `${k}: ${breve(e)}`);
      assert.equal(e.reason, 'push-program-not-confirmed', breve(e));
    } finally { writeFileSync(GLOBALE, ''); r.via(); }
  }
});

test('git vero: il vuoto per indirizzo azzera curloptResolve anche nella forma per indirizzo del deposito; il vuoto generico no', () => {
  const r = repo();
  try {
    r.g('config', `http.${U_MAIU}.curloptResolve`, 'example.invalid:443:127.0.0.1');
    const prova = (...pre) => { try { execFileSync('git', [...pre, 'ls-remote', URL_H], { cwd: r.base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }); return 'ok'; } catch (err) { return String(err.stderr ?? err.message); } };
    const senza = prova();
    assert.doesNotMatch(senza, /resolve host/iu, senza);
    assert.match(senza, /connect|127\.0\.0\.1/iu, senza);
    const generico = prova('-c', 'http.curloptResolve=');
    assert.doesNotMatch(generico, /resolve host/iu, `il vuoto generico non azzera la forma per indirizzo: ${generico}`);
    const perIndirizzo = prova('-c', `http.${URL_H}.curloptResolve=`);
    assert.match(perIndirizzo, /resolve host/iu, perIndirizzo);
    const vuotoPoiValore = prova('-c', `http.${URL_H}.curloptResolve=`, '-c', `http.${URL_H}.curloptResolve=example.invalid:443:127.0.0.1`);
    assert.doesNotMatch(vuotoPoiValore, /resolve host/iu, vuotoPoiValore);
  } finally { r.via(); }
});

test('B2: = nell indirizzo o nel nome del remoto: frase propria, nessuna rete', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'https://example.invalid/a=b/r.git'); r.g('config', 'credential.helper', '!true');
    const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'push-remote-equals', breve(e));
    assert.match(e.erroreAvvio, /contains =/u);
    assert.equal(visti.rete, 0);
    let rinominato = true;
    try { r.g('remote', 'rename', 'origin', 'o=x'); } catch { rinominato = false; }
    if (rinominato) {
      r.g('remote', 'set-url', 'o=x', URL_H);
      const due = await invia(r, { rispondi: nonRaggiungibile });
      assert.equal(due.e.reason, 'push-remote-equals', breve(due.e));
      assert.equal(due.visti.rete, 0);
    }
  } finally { r.via(); }
});

test('B4: sslVerify GLOBALE illeggibile e sslVerify vero nel deposito: la frase dice globale', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, '[http]\n\tsslVerify = forse\n');
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true'); r.g('config', 'http.sslVerify', 'true');
    const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'push-http-ssl-off', breve(e));
    assert.match(e.erroreAvvio, /global/u);
    assert.doesNotMatch(e.erroreAvvio, /this repository turns off/u);
    assert.equal(visti.rete, 0);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('B5: http.version nel deposito: la frase dice come spostarla nel globale', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H); r.g('config', 'credential.helper', '!true'); r.g('config', 'http.version', 'HTTP/2');
    const { e } = await invia(r, { rispondi: nonRaggiungibile });
    assert.equal(e.reason, 'push-http-setting', breve(e));
    assert.match(e.erroreAvvio, /git config --global http\.version <value>/u);
  } finally { r.via(); }
});

test('onesti: nessun falso rifiuto (postBuffer + proxy globale, ssh, due indirizzi col proxy globale, chiavi http globali)', async () => {
  const casi = [
    ['https, postBuffer, proxy globale', '[http]\n\tproxy = http://127.0.0.1:8\n', (r) => { r.g('remote', 'set-url', 'origin', 'https://github.com/me/r.git'); r.g('config', 'http.postBuffer', '524288000'); }],
    ['ssh', '', (r) => r.g('remote', 'set-url', 'origin', 'git@github.com:me/r.git')],
    ['due indirizzi, stesso proxy globale', '[http]\n\tproxy = http://127.0.0.1:8\n', (r) => { r.g('remote', 'set-url', '--add', '--push', 'origin', URL_H); r.g('remote', 'set-url', '--add', '--push', 'origin', 'https://example.invalid/me/r2.git'); }],
    ['chiavi http globali', GLOBALE_ONESTO, (r) => r.g('remote', 'set-url', 'origin', URL_H)],
  ];
  for (const [nome, globale, prepara] of casi) {
    const r = repo();
    try {
      writeFileSync(GLOBALE, globale); r.g('config', 'credential.helper', '!true'); prepara(r);
      const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
      assert.equal(e.reason, 'remote-unreachable', `${nome}: ${breve(e)}`);
      if (nome === 'chiavi http globali') {
        const c = chiaviC(visti.controlli[0]);
        for (const [k, v] of ONESTE) assert.equal(c.get(`http.${URL_H}.${k}`.toLowerCase()), v, k);
        assert.equal(c.get(`http.${URL_H}.sslcertpasswordprotected`), 'false');
        for (const k of ['extraHeader', 'curloptResolve']) {
          const i = visti.controlli[0].indexOf(`http.${URL_H}.${k}=`);
          assert.ok(i > 0 && visti.controlli[0].indexOf(`http.${URL_H}.${k}=${ONESTE.find(([n]) => n === k)[1]}`) > i, `${k}: prima il vuoto, poi il valore`);
        }
      }
      if (nome === 'ssh') assert.equal(visti.controlli[0].some((x) => /sslcainfo/iu.test(x)), false);
    } finally { writeFileSync(GLOBALE, ''); r.via(); }
  }
});
