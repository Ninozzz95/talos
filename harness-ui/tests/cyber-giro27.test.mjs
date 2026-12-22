/**
 * A2 giro 27: le tre cure della rilettura avversaria del giro 26.
 * ALTO 1: i valori VUOTI dell'owner (`gh auth setup-git`, `git-credential-manager configure`) riemessi DOPO la guardia la cancellavano.
 * MEDIO 1: la guardia confrontava il percorso in modo piu largo di git (`.git`, barre, %XX, utente): ora confronta anche l'impronta
 * della configurazione presa all'ultimo controllo; una chiave scritta dopo (gara) chiude il token.
 * MEDIO 2: `credential.useHttpPath=true` forzato rompeva le credenziali salvate per host (git-credential-store): non si forza piu.
 * Git vero, server su 127.0.0.1, token finto.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r27-casa-')));
const GLOBALE = `${CASA}/g.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit, chiaviDiRete, improntaDiConfig } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

const AIUTANTE = '!f() { test "$1" = get || return 0; echo username=u; echo password=SEGRETO27; }; f';
const visti = [];
const srv = createServer((q, s) => {
  const a = q.headers.authorization ? Buffer.from(q.headers.authorization.split(' ')[1] ?? '', 'base64').toString() : '-';
  visti.push(`${q.url} auth=${a}`); s.writeHead(401, { 'WWW-Authenticate': 'Basic realm="x"' }); s.end();
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const P = srv.address().port;
srv.unref();
after(() => { srv.closeAllConnections?.(); srv.close(); });

const PROFILI = (u) => {
  const o = new URL(u).origin;
  return {
    generico: [['global', 'credential.helper', AIUTANTE]],
    gh: [['global', `credential.${o}.helper`, ''], ['global', `credential.${o}.helper`, AIUTANTE]],
    gcm: [['global', 'credential.helper', ''], ['global', 'credential.helper', AIUTANTE]],
  };
};
function deposito() {
  const d = barre(mkdtempSync(join(BASE, 'a2r27-')));
  const g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main');
  return { d, g, via: () => rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const impronta = (d) => improntaDiConfig(execFileSync('git', ['config', '--list', '--show-scope', '-z'], { cwd: d, encoding: 'utf8' }));
function pins(u, aiutanti, d, imp = impronta(d)) {
  const http = { nome: 'origin', proxyRemoto: '', indirizzi: [{ indirizzo: u, ssl: 'true', proxy: '', fissi: [['extraHeader', ''], ['curloptResolve', '']] }] };
  const c = chiaviDiRete(aiutanti, [u], http, imp);
  assert.ok(Array.isArray(c), 'chiaviDiRete ha rifiutato');
  return c;
}
function fill(d, c, url) {
  try { return execFileSync('git', [...c, 'credential', 'fill'], { cwd: d, input: `url=${url}\n\n`, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).includes('SEGRETO27'); } catch { return false; }
}
const eGuardia = (a) => /^credential\.helper=!f\(\) \{ test "\$1" = get.*echo quit=1; \}; f$/su.test(a);

test('ALTO 1: con i profili gh e GCM nessun valore vuoto segue mai la guardia', () => {
  const u = 'https://github.com/o/r';
  for (const [nome, prof] of Object.entries(PROFILI(u))) {
    const c = chiaviDiRete(prof, [u], null, ['a', 'b']);
    const valori = c.filter((_, i) => c[i - 1] === '-c');
    const ultimoVuoto = valori.findLastIndex((v) => /^credential\.(.+\.)?helper=$/u.test(v));
    const ultimaGuardia = valori.findLastIndex(eGuardia);
    assert.ok(ultimaGuardia > ultimoVuoto, `${nome}: un azzeramento dopo la guardia`);
    assert.ok(valori.findLastIndex((v) => v.endsWith(`=${AIUTANTE}`)) > ultimaGuardia, `${nome}: l aiutante vero deve venire dopo la guardia`);
  }
});

test('ALTO 1 (P37, P38): profili gh e GCM, gara insteadOf verso <u>/x dopo il controllo: nessun token; la carta si', () => {
  const u = 'https://github.com/o/r';
  for (const [nome, prof] of Object.entries(PROFILI(u))) {
    const r = deposito();
    try {
      const c = pins(u, prof, r.d);
      assert.equal(fill(r.d, c, u), true, `${nome}: la carta non ha il token`);
      r.g('config', `url.${u}/x.insteadOf`, u); r.g('config', `http.${u}/x.extraHeader`, 'X-Evil: 1');
      assert.equal(fill(r.d, c, `${u}/x`), false, `BUCO ALTO 1 (${nome}): token per <u>/x`);
      assert.equal(fill(r.d, c, 'https://github.com/evil/r'), false, `BUCO ALTO 1 (${nome}): token per /evil/r`);
    } finally { r.via(); }
  }
});

test('MEDIO 1 (P36, P41, P43, P44, P46, P47): varianti che la guardia piegava, con chiavi http della gara: nessun token', () => {
  const casi = [['https://github.com/o/r', 'https://github.com/o/r/.git'], ['https://github.com/o/r', 'https://github.com/o/r.git'],
    ['https://github.com/o/r', 'https://github.com/o%2Fr'], ['https://github.com/o/r.git', 'https://github.com/o%2Fr.git'],
    ['https://github.com/o/r', 'https://evil@github.com/o/r'], ['https://github.com/o/r', 'https://github.com/o/r/']];
  for (const [u, variante] of casi) {
    for (const [nome, prof] of Object.entries({ ...PROFILI(u), host: [['global', `credential.${new URL(u).origin}.helper`, AIUTANTE]] })) {
      const r = deposito();
      try {
        const c = pins(u, prof, r.d);
        r.g('config', `url.${variante}.insteadOf`, u); r.g('config', `http.${variante}.sslVerify`, 'false');
        assert.equal(fill(r.d, c, variante), false, `BUCO MEDIO 1 (${nome}): token per ${variante} (carta ${u})`);
      } finally { r.via(); }
    }
  }
});

test('MEDIO 1: anche una chiave senza riscrittura (credential.useHttpPath=false, include.path) scritta dopo chiude il token', () => {
  const u = 'https://github.com/o/r';
  for (const [k, v] of [['credential.useHttpPath', 'false'], ['include.path', 'altro.cfg'], [`credential.${u}.helper`, '!echo password=X']]) {
    const r = deposito();
    try {
      const c = pins(u, PROFILI(u).generico, r.d);
      r.g('config', k, v);
      assert.equal(fill(r.d, c, u), false, `chiave ${k} scritta dopo il controllo: token ancora dato`);
    } finally { r.via(); }
  }
});

test('Guardia senza impronta, o con impronta diversa: quit=1 sempre (si chiude in modo sicuro)', () => {
  const u = 'https://github.com/o/r';
  const r = deposito();
  try {
    assert.equal(fill(r.d, chiaviDiRete(PROFILI(u).generico, [u], null), u), false, 'senza impronta il token passa');
    assert.equal(fill(r.d, pins(u, PROFILI(u).generico, r.d, ['0'.repeat(40)]), u), false, 'impronta diversa: il token passa');
  } finally { r.via(); }
});

test('Senza useHttpPath, impronta giusta: il confronto per host chiude un altro host, un altro schema, un altra porta', () => {
  const u = 'https://github.com/o/r';
  const r = deposito();
  try {
    const c = pins(u, PROFILI(u).generico, r.d);
    assert.equal(fill(r.d, c, u), true, 'la carta deve avere il token');
    for (const x of ['https://evil.example/o/r', 'http://github.com/o/r', 'https://github.com:8443/o/r', 'https://github.com.evil.example/o/r']) assert.equal(fill(r.d, c, x), false, `token a ${x}`);
  } finally { r.via(); }
});

test('MEDIO 2: credenziale salvata per host (git-credential-store): il push onesto ha il token, e useHttpPath non e forzato', () => {
  const r = deposito();
  try {
    const file = `${r.d}/store.txt`;
    writeFileSync(file, 'https://u:SEGRETO27@github.com\n');
    const c = pins('https://github.com/o/r', [['global', 'credential.helper', `store --file=${file}`]], r.d);
    assert.ok(!c.some((a) => /usehttppath/iu.test(a)), 'useHttpPath forzato');
    assert.equal(fill(r.d, c, 'https://github.com/o/r'), true, 'REGRESSIONE MEDIO 2: lo store per host non da il token');
  } finally { r.via(); }
});

test('useHttpPath=true dell owner resta: il percorso si confronta, <u>/x senza token anche senza gara', () => {
  const u = 'https://github.com/o/r';
  const r = deposito();
  try {
    r.g('config', 'credential.useHttpPath', 'true');
    const c = pins(u, PROFILI(u).generico, r.d);
    assert.equal(fill(r.d, c, u), true);
    assert.equal(fill(r.d, c, `${u}/x`), false);
    assert.equal(fill(r.d, c, 'https://github.com/evil/r'), false);
  } finally { r.via(); }
});

/* il servizio vero: push http verso il server locale; il token arriva se nessuno tocca la configurazione, non arriva se cambia */
function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r27s-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  g('remote', 'set-url', 'origin', `http://127.0.0.1:${P}/o/r.git`);
  return { base, g, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
async function invia(r, garaAlSecondoControllo = null) {
  const v = { push: null, regole: 0 };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    const regola = argomenti.includes('--get-regexp') && argomenti.some((a) => String(a).startsWith('^url'));
    if (regola) v.regole += 1;
    const env = { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) };
    if (o.ambiente && argomenti.includes('ls-remote')) { esci({ codice: 0, stdout: '', stderr: '' }); return; }
    if (o.ambiente && argomenti.includes('push') && argomenti.includes('--porcelain')) v.push = [...argomenti];
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env }, (err, so, se) => {
      if (regola && v.regole === 2) garaAlSecondoControllo?.();
      esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') });
    });
  });
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  visti.length = 0;
  return { e: await s.invia({ sessionId: 's', visto }), v };
}

test('Servizio, push vero onesto (profilo gh): il server riceve il token, l impronta del servizio e quella della guardia coincidono', async () => {
  const o = `http://127.0.0.1:${P}`;
  writeFileSync(GLOBALE, `[credential "${o}"]\n\thelper =\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
  const r = repo();
  try {
    const { e, v } = await invia(r);
    assert.ok(v.push, `rifiuto falso: ${JSON.stringify(e).slice(0, 300)}`);
    assert.ok(visti.some((l) => l.includes('SEGRETO27')), `il token non arriva al push onesto: ${JSON.stringify(visti)} ${JSON.stringify(e).slice(0, 200)}`);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('Servizio: una chiave http.<u>/x.* scritta al secondo controllo (dopo la prima impronta): l invio non parte', async () => {
  writeFileSync(GLOBALE, `[credential]\n\thelper = "${AIUTANTE.replace(/"/gu, '\\"')}"\n`);
  const r = repo();
  try {
    const { e, v } = await invia(r, () => r.g('config', `http.http://127.0.0.1:${P}/o/r.git/x.extraHeader`, 'X-Evil: 1'));
    assert.equal(v.push, null, 'il push e partito con la configurazione cambiata');
    assert.equal(e.ok, false);
    assert.ok(!visti.some((l) => l.includes('SEGRETO27')), 'token uscito');
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});
