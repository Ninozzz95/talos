// Giro 22 di A2 di TALOS Cyber (17/12/2026): le cure della rilettura del giro 21.
//   A1: prima di ogni contatto col remoto, solo `ssh://`, `https://`, `http://`, `file://` in minuscolo, scp `[utente@]host:percorso` o
//       una cartella; ogni altro schema (`SSH://` con `protocol.SSH.allow` e `alias.remote-ssh`, `github-https://`, `codecommit://`) e
//       rifiutato. Il controllo ls-remote e il push portano `GIT_ALLOW_PROTOCOL=<protocolli confermati>` nell'ambiente;
//   B2: `HTTPS://` in maiuscolo: una frase chiara (lo schema va in minuscolo), mai «irraggiungibile»;
//   M1: senza carta nessuna chiamata di rete (il rifiuto prima del controllo ls-remote);
//   M2: le chiavi http.* del deposito (local e worktree) nell'impronta; http.sslVerify=false o http.proxy del deposito: niente invio.
// Solo remoti NUDI locali in cartelle temporanee, programmi finti, HOME finta, config globali vuote, nessuna rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r22-casa-')));
const GLOBALE = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
delete process.env.GIT_ALLOW_PROTOCOL;
const { creaServizioGit } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r22-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { radice, base, g, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
/* un programma innocuo: lascia un segno (con GIT_ALLOW_PROTOCOL dentro) e basta */
const marcatore = (r, n, uscita = 0) => { const p = `${r.radice}/m-${n}.sh`; writeFileSync(p, `#!/bin/sh\necho "\${GIT_ALLOW_PROTOCOL-<assente>}" > "${r.radice}/segno-${n}"\nexit ${uscita}\n`); return p; };
const segno = (r, n) => existsSync(`${r.radice}/segno-${n}`);
const testoDelSegno = (r, n) => readFileSync(`${r.radice}/segno-${n}`, 'utf8').trim();
const suSUP = (r) => r.g('rev-parse', 'HEAD') === execFileSync('git', ['--git-dir', r.SUP, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
const breve = (e) => String(JSON.stringify(e)).slice(0, 700);
const chiaviC = (argomenti) => { const m = new Map(); for (let i = 0; i < argomenti.length - 1; i += 1) if (argomenti[i] === '-c') { const [k, ...v] = argomenti[i + 1].split('='); m.set(k.toLowerCase(), v.join('=')); } return m; };

/* un git finto che esegue il vero: ricorda argomenti e ambiente dei ls-remote e del push; `rispondi` sostituisce le chiamate di rete
   (indirizzi finti, nessuna rete); `primaDelControllo` fa una mossa appena prima del controllo */
function gitCheGuarda({ primaDelControllo = null, rispondi = null } = {}) {
  const visti = { push: null, ambientePush: null, controlli: [], ambientiControlli: [], rete: 0 };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (o.ambiente) visti.rete += 1;
    if (argomenti.includes('push') && argomenti.includes('--porcelain')) { visti.push = [...argomenti]; visti.ambientePush = { ...o.ambiente }; }
    if (argomenti.includes('ls-remote') && !argomenti.includes('--get-url')) {
      visti.controlli.push([...argomenti]); visti.ambientiControlli.push({ ...(o.ambiente ?? {}) }); primaDelControllo?.(argomenti);
    }
    if (o.ambiente && rispondi) { esci(rispondi(argomenti)); return; }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
  });
  return { fn, visti };
}
const nonRaggiungibile = () => ({ codice: 128, stdout: '', stderr: 'fatal: unable to access (prova, nessuna rete)' });
async function invia(r, opzioni = {}) {
  const guarda = gitCheGuarda(opzioni);
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, ...(opzioni.vero ? {} : { eseguiGitFn: guarda.fn }) });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  opzioni.dopoLaCarta?.();
  return { e: await s.invia({ sessionId: 's', visto: opzioni.senzaCarta ? null : visto }), carta: c, visti: guarda.visti };
}

test('A1: SSH:// con [protocol "SSH"] allow=always e alias.remote-ssh: rifiutato prima di ogni contatto, il programma non parte', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'SSH://git@example.invalid/me/r.git');
    r.g('config', 'protocol.SSH.allow', 'always');
    r.g('config', 'alias.remote-ssh', `!${marcatore(r, 'alias')}`);
    const { e, visti } = await invia(r);
    assert.equal(segno(r, 'alias'), false, `l'aiutante «SSH» e partito: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-scheme-uppercase', breve(e));
    assert.equal(visti.controlli.length, 0, breve(visti.controlli));
    assert.equal(visti.rete, 0);
  } finally { r.via(); }
});

test('A1: uno schema ignoto (github-https://) con protocol.<x>.allow=always e alias: rifiutato, il programma non parte', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'github-https://github.com/me/r.git');
    r.g('config', 'protocol.github-https.allow', 'always');
    r.g('config', 'protocol.allow', 'always');
    r.g('config', 'alias.remote-github-https', `!${marcatore(r, 'ignoto')}`);
    const { e, visti } = await invia(r);
    assert.equal(segno(r, 'ignoto'), false, `l'aiutante ignoto e partito: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-scheme-unknown', breve(e));
    assert.match(e.erroreAvvio, /ssh:\/\/, https:\/\//u);
    assert.equal(visti.rete, 0);
  } finally { r.via(); }
});

test('B1 (limite noto): un aiutante esterno come codecommit:// resta fermo, con la frase dello schema', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'codecommit://us-east-1/r');
    const { e, visti } = await invia(r);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-scheme-unknown', breve(e));
    assert.equal(visti.rete, 0);
  } finally { r.via(); }
});

test('B2: HTTPS:// e File:// in maiuscolo: frase chiara sul minuscolo, mai «irraggiungibile», nessun contatto', async () => {
  for (const u of ['HTTPS://example.invalid/me/r.git', 'File:///c/nessuna/r.git']) {
    const r = repo();
    try {
      r.g('remote', 'set-url', 'origin', u);
      const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.reason, 'push-scheme-uppercase', `${u}: ${breve(e)}`);
      assert.match(e.erroreAvvio, /lowercase/u);
      assert.doesNotMatch(e.erroreAvvio, /reach/u);
      assert.equal(visti.rete, 0);
    } finally { r.via(); }
  }
});

test('A1: un insteadOf verso SSH:// con protocol.SSH.allow e alias messo durante il controllo: GIT_ALLOW_PROTOCOL lo ferma', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'gara');
    const { e, visti } = await invia(r, {
      primaDelControllo: () => { r.g('config', 'url.SSH://git@example.invalid/x.insteadOf', r.SUP); r.g('config', 'protocol.SSH.allow', 'always'); r.g('config', 'alias.remote-ssh', `!${m}`); },
    });
    assert.equal(segno(r, 'gara'), false, `l'aiutante «SSH» e partito durante il controllo: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(suSUP(r), false);
    assert.ok(visti.ambientiControlli.length > 0);
    for (const a of visti.ambientiControlli) assert.equal(a.GIT_ALLOW_PROTOCOL, 'file', breve(a));
  } finally { r.via(); }
});

test('A1: GIT_ALLOW_PROTOCOL arriva davvero al processo git (esecutore vero, lista bianca dell\'ambiente)', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'ssh://git@example.invalid/me/r.git');
    r.g('config', 'core.sshCommand', marcatore(r, 'ssh', 1));
    const { e } = await invia(r, { vero: true });
    assert.equal(e.ok, false, breve(e));
    assert.equal(segno(r, 'ssh'), true, `il sshCommand confermato non e girato: ${breve(e)}`);
    assert.equal(testoDelSegno(r, 'ssh'), 'ssh');
  } finally { r.via(); }
});

test('M1: senza carta nessuna chiamata di rete: il core.sshCommand del deposito non parte', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'ssh://git@example.invalid/me/r.git');
    r.g('config', 'core.sshCommand', marcatore(r, 'senza'));
    const { e, visti } = await invia(r, { senzaCarta: true });
    assert.equal(segno(r, 'senza'), false, `il programma e partito senza carta: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-not-confirmed', breve(e));
    assert.equal(visti.rete, 0);
  } finally { r.via(); }
});

test('M2: http.sslVerify=false del deposito (anche per indirizzo): niente invio, con la frase', async () => {
  for (const k of ['http.sslVerify', 'http.https://example.invalid/.sslVerify']) {
    const r = repo();
    try {
      r.g('config', k, 'false');
      const { e, visti } = await invia(r);
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.reason, 'push-http-ssl-off', `${k}: ${breve(e)}`);
      assert.match(e.erroreAvvio, /sslVerify/u);
      assert.equal(visti.rete, 0);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  }
});

test('M2: http.proxy del deposito (anche per indirizzo): niente invio, con la frase', async () => {
  for (const k of ['http.proxy', 'http.https://example.invalid/.proxy']) {
    const r = repo();
    try {
      r.g('config', k, 'http://127.0.0.1:9');
      const { e, visti } = await invia(r);
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.reason, 'push-http-proxy', `${k}: ${breve(e)}`);
      assert.match(e.erroreAvvio, /proxy/u);
      assert.equal(visti.rete, 0);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  }
});

test('M2: le chiavi http.* del deposito sono nell\'impronta: la carta le mostra, cambiate dopo la carta fermano l\'invio', async () => {
  for (const k of ['http.sslCAInfo', 'http.sslCAPath', 'http.sslCert', 'http.sslKey', 'http.cookieFile', 'http.extraHeader', 'http.https://example.invalid/.sslCAInfo']) {
    const r = repo();
    try {
      const { e, visti } = await invia(r, { dopoLaCarta: () => r.g('config', k, `${r.radice}/x`) });
      assert.equal(e.ok, false, `${k}: ${breve(e)}`);
      /* giro 23 (M2): ogni http.* del deposito fuori da postBuffer/lowSpeed* ferma l'invio da sola, prima del confronto con la carta */
      assert.ok(e.cambiato?.programma || ['push-program-not-confirmed', 'push-http-setting'].includes(e.reason), `${k}: ${breve(e)}`);
      assert.equal(visti.rete, 0, k);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  }
  const r = repo();
  try {
    /* giro 23 (M2): l'onesto che il giro 22 lasciava passare con http.extraHeader nel deposito ora si ferma; postBuffer passa ancora,
       nell'impronta della carta */
    r.g('config', 'http.postBuffer', '524288000');
    const { e, carta } = await invia(r);
    assert.ok(carta.programmaVisto, breve(carta));
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
  } finally { r.via(); }
});

test('M2: http.* globale resta com\'era (nessun rifiuto, nessun cambio dell\'impronta)', async () => {
  const r = repo();
  try {
    writeFileSync(GLOBALE, '[http]\n\tproxy = http://127.0.0.1:9\n\tsslVerify = false\n');
    const { e, carta } = await invia(r);
    assert.equal(carta.programmaVisto ?? null, null, breve(carta));
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('onesti: https con un aiutante delle credenziali, ssh di serie (scp, anche senza utente), ssh://: accettati, protocollo giusto', async () => {
  for (const [u, p] of [['https://example.invalid/me/r.git', 'https'], ['git@example.invalid:me/r.git', 'ssh'], ['alias-host:me/r.git', 'ssh'], ['ssh://git@example.invalid/me/r.git', 'ssh']]) {
    const r = repo();
    try {
      r.g('remote', 'set-url', 'origin', u);
      if (p === 'https') r.g('config', 'credential.helper', '!true');
      const { e, visti } = await invia(r, { rispondi: nonRaggiungibile });
      assert.equal(e.reason, 'remote-unreachable', `${u}: ${breve(e)}`);
      assert.equal(visti.controlli.length, 1, u);
      assert.equal(visti.ambientiControlli[0].GIT_ALLOW_PROTOCOL, p, u);
      const c = chiaviC(visti.controlli[0]);
      assert.equal(c.get(`protocol.${p}.allow`), 'always', u);
      if (p === 'https') { /* giro 25 (M3): l'aiutante generico si fissa per indirizzo */ /* giro 26: l'unico aiutante generico e la guardia di TALOS (quit=1 se non identico), giro 27: useHttpPath non forzato (rompeva gli store per host) */ assert.match(c.get('credential.helper'), /^!f\(\) \{ test "\$1" = get.*echo quit=1; \}; f$/u); assert.equal(c.get('credential.usehttppath'), undefined); assert.equal(c.get(`credential.${u.toLowerCase()}.helper`), '!true', u); }
      else assert.equal(c.get('core.sshcommand'), 'ssh');
    } finally { r.via(); }
  }
});

test('onesti: cartella e file:// spingono davvero, con GIT_ALLOW_PROTOCOL=file nel controllo e nel push', async () => {
  for (const comeFile of [false, true]) {
    const r = repo();
    try {
      if (comeFile) r.g('remote', 'set-url', 'origin', `file:///${r.SUP.replace(/^\//u, '')}`);
      const { e, visti } = await invia(r);
      assert.equal(e.ok, true, breve(e));
      assert.ok(suSUP(r));
      assert.equal(visti.ambientePush?.GIT_ALLOW_PROTOCOL, 'file', breve(visti.ambientePush));
      for (const a of visti.ambientiControlli) assert.equal(a.GIT_ALLOW_PROTOCOL, 'file');
    } finally { r.via(); }
  }
});
