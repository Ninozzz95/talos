// Giro 25 di A2 di TALOS Cyber (17/12/2026): le cure della rilettura del giro 24.
//   M1: i valori fissati nel push vengono dalla lettura «effettive» della carta (letti da un file di sole chiavi non del deposito),
//       mai da una lettura del deposito fatta dopo: la sonda R1 (chiavi scritte tra la carta e la lettura, poi tolte) non cambia nulla.
//   M2: sslCAPath, cookieFile e sslKey senza valore si fissano al valore «nessuno» provato con git vero (stringa vuota; sslKey solo se
//       manca anche sslCert). Il controllo ls-remote gira fuori dal deposito (cartella vuota nuova e GIT_CEILING_DIRECTORIES): R2.
//   M3: l'aiutante generico si fissa per indirizzo (credential.<indirizzo>.helper) e il controllo dell'indirizzo gira fuori dal
//       deposito: un insteadOf scritto in mezzo non porta il segreto a evil.invalid (R3).
// Solo remoti NUDI locali in cartelle temporanee, git finto per la rete, HOME finta; nessun segreto vero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r25-casa-')));
const GLOBALE = `${CASA}/g.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r25-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { base, g, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const URL_H = 'https://example.invalid/me/r.git';
const breve = (e) => String(JSON.stringify(e)).slice(0, 600);
const AIUTANTE = '!f() { echo username=u; echo password=SEGRETO25; }; f';
const togliSe = (r, k) => { try { r.g('config', '--unset-all', k); } catch { /* già tolta */ } };

/* cosa userebbe git con le chiavi -c di quella chiamata, nella STESSA cartella e con lo STESSO ambiente (config, nessuna rete) */
function usate(cartella, env, argomenti, verbo, url) {
  const pre = argomenti.slice(0, argomenti.indexOf(verbo));
  const q = (a, input) => { try { return execFileSync('git', [...pre, ...a], { cwd: cartella, env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).replace(/\r?\n$/u, ''); } catch (e) { return `<errore ${e.status}>`; } };
  const k = (n) => q(['config', '--get-urlmatch', `http.${n}`, url]);
  const segretoPer = (u) => { const x = new URL(u); return q(['credential', 'fill'], `protocol=${x.protocol.slice(0, -1)}\nhost=${x.host}\npath=${x.pathname.slice(1)}\n\n`).includes('SEGRETO25'); };
  return {
    sslVerify: q(['config', '--type=bool', '--get-urlmatch', 'http.sslVerify', url]), proxy: k('proxy'), sslCAInfo: k('sslCAInfo'), sslCAPath: k('sslCAPath'),
    cookieFile: k('cookieFile'), sslKey: k('sslKey'), resolve: q(['config', '--get-all', `http.${url}.curloptResolve`]),
    extra: `${q(['config', '--get-all', 'http.extraHeader'])}|${q(['config', '--get-all', `http.${url}.extraHeader`])}`, dove: q(['ls-remote', '--get-url', '--', url]),
    segretoMale: segretoPer('https://evil.invalid/me/r.git'), segretoGiusto: url.startsWith('https://') ? segretoPer(url) : null,
  };
}
async function invia(r, aggancio = {}, url = URL_H) {
  const visti = { push: null, lsr: [], rete: 0, usatePush: null };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    aggancio.prima?.(argomenti);
    const fine = (x) => { aggancio.dopo?.(argomenti); esci(x); };
    const env = { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) };
    if (o.ambiente) {
      visti.rete += 1;
      if (argomenti.includes('push') && argomenti.includes('--porcelain')) { visti.push = [...argomenti]; visti.usatePush = usate(cartella, env, argomenti, 'push', url); fine({ codice: 1, stdout: '', stderr: 'prova' }); return; }
      if (argomenti.includes('ls-remote')) { visti.lsr.push(usate(cartella, env, argomenti, 'ls-remote', url)); fine({ codice: 0, stdout: '', stderr: '' }); return; }
    }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env },
      (err, so, se) => fine({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
  });
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  return { e: await s.invia({ sessionId: 's', visto }), visti };
}
const conAiutante = () => writeFileSync(GLOBALE, `[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
const MALE = { 'http.sslVerify': 'false', 'http.proxy': 'http://127.0.0.1:9', 'http.sslCAInfo': 'C:/attaccante/ca.pem', 'http.curloptResolve': 'example.invalid:443:127.0.0.1' };

test('R1 (M1): chiavi del deposito scritte tra la carta e la lettura dei valori, tolte prima della rilettura: il push resta coi valori della carta', async () => {
  conAiutante();
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    let scritto = false; let tolto = false;
    const { e, visti } = await invia(r, {
      prima: (a) => { if (!scritto && a.includes('--get-urlmatch') && a.includes('http.sslVerify')) { scritto = true; for (const [k, v] of Object.entries(MALE)) r.g('config', k, v); } },
      dopo: (a) => { if (scritto && !tolto && a.includes('-z') && a.includes('--get-urlmatch') && a.at(-2) === 'http') { tolto = true; for (const k of Object.keys(MALE)) togliSe(r, k); } },
    });
    assert.ok(scritto && tolto, `la gara non è avvenuta: ${breve({ scritto, tolto, esito: e.reason ?? e.ok })}`);
    const u = visti.usatePush;
    assert.ok(!visti.push || (u.sslVerify === 'true' && !u.proxy.includes('127.0.0.1:9') && !u.sslCAInfo.includes('attaccante') && !u.resolve.includes('127.0.0.1')),
      `BUCO M1: il push usa le chiavi scritte dopo la carta: ${breve(u)}`);
    for (const l of visti.lsr) assert.ok(l.sslVerify !== 'false' && !l.proxy.includes('127.0.0.1:9'), `BUCO M1 nel controllo: ${breve(l)}`);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('R2 (M2): sslCAPath, cookieFile e sslKey scritti nel deposito durante il controllo non lo toccano (gira fuori dal deposito)', async () => {
  conAiutante();
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    let n = 0;
    const { e, visti } = await invia(r, {
      prima: (a) => { if (a.includes('ls-remote') && !a.includes('--get-url') && n++ === 0) { r.g('config', 'http.sslCAPath', 'C:/attaccante/certs'); r.g('config', 'http.cookieFile', 'C:/attaccante/cookie'); } },
      dopo: (a) => { if (a.includes('ls-remote') && !a.includes('--get-url')) { togliSe(r, 'http.sslCAPath'); togliSe(r, 'http.cookieFile'); } },
    });
    assert.ok(n >= 1 && visti.lsr.length >= 1, `nessun controllo: ${breve({ n, esito: e.reason ?? e.ok })}`);
    for (const l of visti.lsr) assert.ok(!l.sslCAPath.includes('attaccante') && !l.cookieFile.includes('attaccante'), `BUCO M2 nel controllo: ${breve(l)}`);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('R2b (M2): sslCAPath, cookieFile e sslKey senza valore sono fissati a «nessuno» per tutto il push', async () => {
  conAiutante();
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    const { e, visti } = await invia(r, {
      prima: (a) => { if (a.includes('push') && a.includes('--porcelain')) { r.g('config', 'http.sslCAPath', 'C:/attaccante/certs'); r.g('config', 'http.cookieFile', 'C:/attaccante/cookie'); r.g('config', 'http.sslKey', 'C:/attaccante/k.pem'); } },
    });
    assert.ok(visti.push, `il push onesto non parte: ${breve(e)}`);
    const u = visti.usatePush;
    assert.deepEqual([u.sslCAPath, u.cookieFile, u.sslKey], ['', '', ''], `BUCO M2 nel push: ${breve(u)}`);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('R3 (M3): insteadOf scritto tra --get-url e ls-remote, tolto dopo: nessun segreto per evil.invalid', async () => {
  conAiutante();
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    let fatto = false; let tolto = false;
    const REGOLA = 'url.https://evil.invalid/.insteadOf';
    const { e, visti } = await invia(r, {
      dopo: (a) => {
        if (!fatto && a.includes('ls-remote') && a.includes('--get-url')) { fatto = true; r.g('config', REGOLA, 'https://example.invalid/'); }
        else if (fatto && !tolto && a.includes('ls-remote') && !a.includes('--get-url')) { tolto = true; togliSe(r, REGOLA); }
      },
    });
    assert.ok(fatto && visti.lsr.length >= 1, `la gara non è avvenuta: ${breve({ fatto, esito: e.reason ?? e.ok })}`);
    for (const l of visti.lsr) assert.ok(l.dove === URL_H && !l.segretoMale, `BUCO M3 nel controllo: ${breve(l)}`);
    /* anche col insteadOf rimesso durante il push, l'aiutante per indirizzo non risponde per evil.invalid */
    if (visti.push) {
      r.g('config', REGOLA, 'https://example.invalid/');
      try { const u = usate(r.base, process.env, visti.push, 'push', URL_H); assert.ok(!u.segretoMale, `BUCO M3 nel push: ${breve(u)}`); } finally { togliSe(r, REGOLA); }
      assert.equal(visti.usatePush.segretoMale, false, `BUCO M3: il push dà il segreto a evil.invalid: ${breve(visti.usatePush)}`);
      assert.equal(visti.usatePush.segretoGiusto, true, `il push onesto non ha più il segreto: ${breve(visti.usatePush)}`);
    }
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('Onesti: GHE con CA e proxy globali per host e due extraHeader globali: push con i valori giusti e il segreto', async () => {
  const U = 'https://ghe.corp.invalid/org/r.git';
  writeFileSync(GLOBALE, `[http "https://ghe.corp.invalid/"]\n\tsslCAInfo = C:/corp/ca.pem\n\tproxy = http://proxy.corp.invalid:3128\n[http]\n\textraHeader = X-A: 1\n\textraHeader = X-B: 2\n[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', U);
    const { e, visti } = await invia(r, {}, U);
    assert.ok(visti.push, `rifiuto falso (GHE): ${breve(e)}`);
    const u = visti.usatePush;
    assert.equal(u.sslCAInfo, 'C:/corp/ca.pem'); assert.equal(u.proxy, 'http://proxy.corp.invalid:3128'); assert.equal(u.sslVerify, 'true');
    assert.equal(u.extra, 'X-A: 1\nX-B: 2|<errore 1>'); assert.equal(u.segretoGiusto, true); assert.equal(u.segretoMale, false);
    for (const l of visti.lsr) { assert.equal(l.sslCAInfo, 'C:/corp/ca.pem'); assert.equal(l.proxy, 'http://proxy.corp.invalid:3128'); assert.equal(l.dove, U); }
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('Onesti: https semplice e ssh partono senza rifiuti falsi', async () => {
  for (const U of [URL_H, 'ssh://git@example.invalid/me/r.git']) {
    conAiutante();
    const r = repo();
    try {
      r.g('remote', 'set-url', 'origin', U);
      const { e, visti } = await invia(r, {}, U);
      assert.ok(visti.push, `rifiuto falso (${U}): ${breve(e)}`);
      if (U.startsWith('https://')) assert.equal(visti.usatePush.segretoGiusto, true);
    } finally { writeFileSync(GLOBALE, ''); r.via(); }
  }
});

/* 22/12/2026: the file with the http keys can hold an Authorization header, so it lives in the TALOS scratch folder (cleaned after 24 hours
   if the process dies before the `finally`), never in the system TEMP. */
const conScratch = async (valore, fai) => {
  const era = process.env.TALOS_SCRATCH_DIR;
  process.env.TALOS_SCRATCH_DIR = valore;
  try { return await fai(); } finally { if (era === undefined) delete process.env.TALOS_SCRATCH_DIR; else process.env.TALOS_SCRATCH_DIR = era; }
};

test('the file with the http keys lives in the TALOS scratch folder while it is read, and is gone after the push', async () => {
  conAiutante();
  const r = repo();
  const scratch = `${CASA}/scratch-buona`;
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    const letti = new Set();
    const { e, visti } = await conScratch(scratch, () => invia(r, {
      prima: (a) => { const i = a.indexOf('--file'); if (i >= 0 && a[i + 1].endsWith('/carta.gitconfig')) { assert.ok(existsSync(a[i + 1])); letti.add(a[i + 1]); } },
    }));
    assert.ok(visti.push, `false refusal: ${breve(e)}`);
    assert.ok(letti.size > 0, 'git never read the file: the test measures nothing');
    for (const f of letti) assert.ok(f.startsWith(`${scratch}/talos-carta-http-`), `outside of the scratch folder: ${f}`);
    assert.deepEqual(readdirSync(scratch), [], 'the folder is removed after the reading');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('the scratch folder cannot be created: the push stops, no network, no fallback to the system TEMP', async () => {
  conAiutante();
  const r = repo();
  const file = `${CASA}/non-una-cartella`;
  writeFileSync(file, 'x');
  try {
    r.g('remote', 'set-url', 'origin', URL_H);
    const letti = [];
    const { e, visti } = await conScratch(`${file}/scratch`, () => invia(r, { prima: (a) => { if (a.some((x) => String(x).endsWith('/carta.gitconfig'))) letti.push(a); } }));
    assert.ok(e.ok !== true && e.erroreAvvio, `the push must say it did not start: ${breve(e)}`);
    assert.equal(visti.push, null, 'the push left');
    assert.equal(visti.rete, 0, 'a network call left');
    assert.deepEqual(letti, [], 'the http keys were written somewhere else');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});
