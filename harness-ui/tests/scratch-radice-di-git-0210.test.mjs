// SCRATCH-CANCELLO-01: the temporary folders of the git service live under the TALOS scratch root, not in the system TEMP. That root can have
// spaces, an apostrophe and accents, can sit inside a repository (a home with its dotfiles) and behind a link. Only local bare remotes and a
// local http server; nothing leaves this computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const breve = (e) => String(JSON.stringify(e)).slice(0, 600);
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;

/** A project with a bare remote, and a home that is itself a repository whose config rewrites every http address. */
function banco(forma) {
  const radice = barre(mkdtempSync(join(BASE, 'scratch-git-')));
  const base = `${radice}/w`; const casa = `${radice}/Casa dell'\u00e0n\u00f2`;
  mkdirSync(base); mkdirSync(casa);
  const in_ = (cwd) => (...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const g = in_(base);
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main'); g('commit', '-q', '--allow-empty', '-m', 'dopo');
  in_(casa)('init', '-q'); in_(casa)('config', 'url.http://dotfiles.invalid/.insteadOf', 'http://127.0.0.1');
  const vera = `${casa}/${forma === 'separatore' ? `cartella${delimiter}dati` : 'cartella dati'}/cache/scratch`;
  mkdirSync(vera, { recursive: true });
  let scratch = vera;
  if (forma === 'collegamento') { symlinkSync(casa, `${radice}/legame`, 'junction'); scratch = `${radice}/legame/cartella dati/cache/scratch`; }
  /* Git for Windows 2.55 with http.sslBackend=openssl (its system setting) refuses every http address once curloptResolve is pinned empty, as the
     send does: an older defect, reported apart. The global setting below keeps it out of this test, which is about the folders. */
  const globale = `${radice}/globale.gitconfig`; writeFileSync(globale, process.platform === 'win32' ? '[http]\n\tsslBackend = schannel\n' : '');
  const prima = { TALOS_SCRATCH_DIR: process.env.TALOS_SCRATCH_DIR, GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL };
  Object.assign(process.env, { TALOS_SCRATCH_DIR: scratch, GIT_CONFIG_GLOBAL: globale });
  return { radice, base, g, SUP, scratch, resti: () => readdirSync(vera), via: () => {
    for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rimuoviCartellaDiProva(radice);
  } };
}
/** Real git; every call is noted, and a call can be answered by the test. */
function servizio(r, { versione = null, rompi = null } = {}) {
  const chiamate = [];
  const eseguiGitFn = (cartella, a, timeoutMs, o = {}) => new Promise((esci, cadi) => {
    if (versione && a.at(-1) === 'version') { esci({ codice: 0, stdout: `git version ${versione}\n`, stderr: '' }); return; }
    const voce = { cartella: barre(cartella), a: a.map(String), esito: null }; chiamate.push(voce);
    if (rompi?.(voce.a)) { cadi(Object.assign(new Error('git broke'), { code: 'GIT_TIMEOUT' })); return; }
    const figlio = execFile('git', a, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => { voce.esito = { codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }; esci(voce.esito); });
    figlio.stdin.on('error', () => {}); if (typeof o.ingresso === 'string') figlio.stdin.end(o.ingresso); // 0.2.9: `credential fill` reads its question here
  });
  return { svc: creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn }), chiamate };
}
async function invia(svc) {
  const s = await svc.sincronizzazione({ sessionId: 's' }); const nome = s.riferimento?.remoto ?? s.remotoPerInvio;
  return svc.invia({ sessionId: 's', visto: { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null, programma: s.programmaVisto ?? null } });
}
const ganciDi = (chiamate) => chiamate.find((c) => c.a.includes('--porcelain') && c.a.includes('push'))?.a.find((x) => x.startsWith('core.hooksPath='))?.slice('core.hooksPath='.length);

for (const forma of ['casa', 'collegamento', 'separatore']) {
  for (const versione of ['2.40.1', null]) {
    test(`SCRATCH-GIT-01 ${forma}, git ${versione ?? 'of this computer'}: the push goes, its hooks folder is under the root, nothing is left`, async () => {
      const r = banco(forma);
      try {
        const { svc, chiamate } = servizio(r, { versione });
        const e = await invia(svc);
        assert.equal(e.ok, true, breve(e)); // with an old git, ok needs the proof printed by the pre-push file in that folder
        assert.equal(ha(r.SUP, r.g('rev-parse', 'HEAD')), true);
        const ganci = ganciDi(chiamate);
        assert.ok(ganci.startsWith(`${r.scratch}/talos-${versione ? 'invio' : 'nessun-gancio'}-`), ganci);
        assert.equal(existsSync(ganci), false);
        assert.deepEqual(r.resti(), []);
      } finally { r.via(); }
    });
  }

  test(`SCRATCH-GIT-02 ${forma}: the http check runs in a neutral folder that does not read the repository around the root`, async () => {
    const r = banco(forma); const visti = [];
    const server = createServer((q, s) => { visti.push(q.url); if (q.url.startsWith('/x.git/info/refs')) { s.writeHead(200, { 'Content-Type': 'text/plain' }); s.end(''); } else { s.writeHead(404); s.end(); } });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    try {
      const u = `http://127.0.0.1:${server.address().port}/x.git`;
      r.g('remote', 'set-url', '--push', 'origin', u);
      const { svc, chiamate } = servizio(r);
      const e = await invia(svc).catch((errore) => ({ errore: errore.message })); // this server takes no push: here only the check counts
      assert.notEqual(e.ok, true, breve(e));
      const neutre = chiamate.filter((c) => c.a.includes('ls-remote'));
      assert.equal(neutre.length, 2, breve(neutre));
      assert.ok(neutre.every((c) => c.cartella.startsWith(`${r.scratch}/talos-controllo-`)), breve(neutre));
      assert.equal(neutre[0].esito.stdout.trim(), u, 'the insteadOf of the repository around the root does not count');
      assert.equal(neutre[1].esito.codice, 0, neutre[1].esito.stderr);
      assert.ok(visti.length >= 1, 'the check asked the server');
      const carta = chiamate.filter((c) => c.a.includes('--file')).map((c) => c.a[c.a.indexOf('--file') + 1]);
      assert.ok(carta.length > 0 && carta.every((f) => f.startsWith(`${r.scratch}/talos-carta-http-`)), breve(carta));
      assert.ok(chiamate.filter((c) => c.a.includes('--file')).every((c) => [0, 1].includes(c.esito.codice)), 'git reads the file at that path');
      assert.deepEqual(r.resti(), []);
    } finally { server.closeAllConnections(); server.close(); r.via(); }
  });
}

test('SCRATCH-GIT-04: the same with the executor of the product, whose list of allowed variables must let the protection through', async () => {
  const r = banco('separatore'); const visti = []; const casaDiPrima = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  const server = createServer((q, s) => { visti.push(q.url); s.writeHead(q.url.startsWith('/x.git/info/refs') ? 200 : 404, { 'Content-Type': 'text/plain' }); s.end(''); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    writeFileSync(`${r.radice}/.gitconfig`, readFileSync(process.env.GIT_CONFIG_GLOBAL)); // the product does not pass GIT_CONFIG_GLOBAL on
    Object.assign(process.env, { HOME: r.radice, USERPROFILE: r.radice });
    r.g('remote', 'set-url', '--push', 'origin', `http://127.0.0.1:${server.address().port}/x.git`);
    await invia(creaServizioGit({ cartellaDiSessione: () => r.base })).catch(() => {}); // this server takes no push
    /* A rewritten address is not asked at all: the check skips it, and the server never hears of the read. */
    assert.ok(visti.some((u) => u.includes('service=git-upload-pack')), breve(visti));
    assert.deepEqual(r.resti(), []);
  } finally {
    for (const [k, v] of Object.entries(casaDiPrima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    server.closeAllConnections(); server.close(); r.via();
  }
});

for (const [quale, rompi, versione, http] of [
  ['the push, old git', (a) => a.includes('--porcelain') && a.includes('push'), '2.40.1', false],
  ['the read of the http file', (a) => a.includes('--file'), null, true],
  ['the http check', (a) => a.includes('--get-url'), null, true],
]) {
  test(`SCRATCH-GIT-03: git breaks during ${quale}: no folder is left under the root`, async () => {
    const r = banco('casa');
    try {
      if (http) r.g('remote', 'set-url', '--push', 'origin', 'http://127.0.0.1:9/x.git');
      let rotto = 0; let resti = null;
      const { svc } = servizio(r, { versione, rompi: (a) => { if (!rompi(a)) return false; rotto += 1; resti ??= r.resti(); return true; } });
      const e = await invia(svc).catch((errore) => ({ errore: errore.message }));
      assert.notEqual(e.ok, true, breve(e));
      assert.ok(rotto >= 1, 'the break happened');
      assert.equal(resti.length, 1, 'and the folder was there');
      assert.deepEqual(r.resti(), []);
    } finally { r.via(); }
  });
}
