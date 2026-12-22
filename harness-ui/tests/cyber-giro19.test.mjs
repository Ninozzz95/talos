// Giro 19 di A2 di TALOS Cyber (17/12/2026): la verifica avversaria 18b (sonda att18b) sul tasto «invia».
//   D1a: un gancio da configurazione per un altro evento (reference-transaction) girava dentro il push: ora ogni nome di gancio
//        della configurazione (tutti gli ambiti) e spento con `-c hook.<n>.enabled=false`.
//   D1b3, D1c: un gancio messo DOPO la lista e prima del push gira (la gara non si impedisce), ma l'invio non torna mai ok:true.
//   D2c: `push.gpgSign=if-asked` + `gpg.program`: il push ora e `--no-signed` e la carta vede gpg.program.
//   D2g, D2h: `ext::` (diretto o via pushInsteadOf) rifiutato prima di ogni contatto, motivo `protocollo-comando`.
//   D2i: ext:: messo dopo la carta: il comando non gira (`protocol.ext.allow=never`) e il messaggio non dice «nothing went».
//   D1d: remoto cartella locale: la carta avvisa che i ganci di quel deposito gireranno su questo computer.
// Solo remoti NUDI locali in cartelle temporanee, HOME finta, config globali vuote, nessuna rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r19-casa-')));
writeFileSync(`${CASA}/vuoto.gitconfig`, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: `${CASA}/vuoto.gitconfig`, GIT_CONFIG_SYSTEM: `${CASA}/vuoto.gitconfig`, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const { creaServizioGit } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r19-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudo = (n) => { const p = `${radice}/${n}.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', p]); return p; };
  const SUP = nudo('SUP'); g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { radice, base, g, nudo, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const marcatore = (r, n) => { const p = `${r.radice}/m-${n}.sh`; writeFileSync(p, `#!/bin/sh\necho "$@" > "${r.radice}/segno-${n}"\nexit 0\n`); return p; };
const segno = (r, n) => existsSync(`${r.radice}/segno-${n}`);
const fintoGpg = (r, n) => { const p = `${r.radice}/gpg-${n}.sh`; writeFileSync(p, `#!/bin/sh\necho "$@" > "${r.radice}/segno-${n}"\ncat >/dev/null\necho "[GNUPG:] SIG_CREATED D 1 8 00 1 X" >&2\nprintf -- "-----BEGIN PGP SIGNATURE-----\\nAA==\\n-----END PGP SIGNATURE-----\\n"\nexit 0\n`); return p; };
const suSUP = (r) => r.g('rev-parse', 'HEAD') === execFileSync('git', ['--git-dir', r.SUP, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
const breve = (e) => String(JSON.stringify(e)).slice(0, 600);

/* un git finto che esegue il vero, e fa una mossa appena prima del push di TALOS (la gara) */
const conMossa = (mossa) => (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
  if (argomenti.includes('push') && argomenti.includes('--porcelain')) mossa(argomenti);
  execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
    (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
});
async function invia(r, mossa = null) {
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, ...(mossa ? { eseguiGitFn: conMossa(mossa) } : {}) });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  return { e: await s.invia({ sessionId: 's', visto }), carta: c };
}

test('D1a: un gancio da configurazione per reference-transaction non gira dentro il push', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'rt');
    r.g('config', 'hook.h-rt.event', 'reference-transaction'); r.g('config', 'hook.h-rt.command', `sh "${m}"`);
    const { e } = await invia(r);
    assert.equal(segno(r, 'rt'), false, `il gancio reference-transaction e girato: ${breve(e)}`);
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
  } finally { r.via(); }
});

test('D1b3: un gancio pre-push messo tra la lista e il push non porta mai ok:true', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'tardi3');
    const { e } = await invia(r, () => { r.g('config', 'hook.tardi3.event', 'pre-push'); r.g('config', 'hook.tardi3.command', `sh "${m}"`); });
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
    assert.equal(e.dopoLInvio, true, breve(e));
  } finally { r.via(); }
});

test('D1b3 globale: un gancio messo nella config GLOBALE tra la lista e il push non porta mai ok:true', async () => {
  const r = repo();
  const prima = process.env.GIT_CONFIG_GLOBAL;
  const globale = `${r.radice}/globale.gitconfig`; writeFileSync(globale, '');
  process.env.GIT_CONFIG_GLOBAL = globale;
  try {
    const m = marcatore(r, 'glob');
    const { e } = await invia(r, () => {
      execFileSync('git', ['config', '--file', globale, 'hook.glob.event', 'reference-transaction']);
      execFileSync('git', ['config', '--file', globale, 'hook.glob.command', `sh "${m}"`]);
    });
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
    assert.equal(e.dopoLInvio, true, breve(e));
  } finally { process.env.GIT_CONFIG_GLOBAL = prima; r.via(); }
});

test('D1c: un gancio reference-transaction messo tra la lista e il push non porta mai ok:true', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'rtc');
    const { e } = await invia(r, () => { r.g('config', 'hook.rtc.event', 'reference-transaction'); r.g('config', 'hook.rtc.command', `sh "${m}"`); });
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
    assert.equal(e.dopoLInvio, true, breve(e));
  } finally { r.via(); }
});

test('D2c: push.gpgSign=if-asked + gpg.program non fa partire il programma, e la carta lo vede', async () => {
  const r = repo();
  try {
    const m = fintoGpg(r, 'gpg');
    execFileSync('git', ['--git-dir', r.SUP, 'config', 'receive.certNonceSeed', 'seme']);
    r.g('config', 'push.gpgSign', 'if-asked'); r.g('config', 'gpg.program', m);
    const { e, carta } = await invia(r);
    assert.equal(segno(r, 'gpg'), false, `gpg.program e girato: ${breve(e)}`);
    assert.notEqual(carta.programmaVisto, null, 'la carta non vede gpg.program');
    assert.ok(carta.programmaDInvio.includes('gpg.program'), breve(carta.programmaDInvio));
    assert.equal(e.ok, true, breve(e));
  } finally { r.via(); }
});

test('D2d: gpg.ssh.program e core.askPass sono nella carta', async () => {
  const r = repo();
  try {
    r.g('config', 'gpg.ssh.program', marcatore(r, 'ssh')); r.g('config', 'gpg.x509.program', marcatore(r, 'x509')); r.g('config', 'core.askPass', marcatore(r, 'ask'));
    const { carta } = await invia(r);
    for (const k of ['gpg.ssh.program', 'gpg.x509.program', 'core.askpass']) assert.ok(carta.programmaDInvio.includes(k), `${k}: ${breve(carta.programmaDInvio)}`);
  } finally { r.via(); }
});

const comandoExt = (r, n) => `ext::sh -c echo% x>${r.radice}/segno-${n};git% receive-pack% ${r.SUP}`;

test('D2g: un indirizzo ext:: con protocol.ext.allow=always e rifiutato prima di partire', async () => {
  const r = repo();
  try {
    r.g('config', 'protocol.ext.allow', 'always');
    r.g('config', 'remote.origin.pushurl', comandoExt(r, 'ext'));
    const { e } = await invia(r);
    assert.equal(segno(r, 'ext'), false, `il comando ext:: e girato: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'protocollo-comando', breve(e));
    assert.equal(e.reason, 'push-transport-helper', breve(e));
    assert.equal(suSUP(r), false);
  } finally { r.via(); }
});

test('D2h: pushInsteadOf verso ext:: e rifiutato (controllo DOPO la riscrittura)', async () => {
  const r = repo();
  try {
    r.g('config', 'protocol.ext.allow', 'always');
    r.g('config', `url.${comandoExt(r, 'ins')}.pushInsteadOf`, r.SUP);
    const { e } = await invia(r);
    assert.equal(segno(r, 'ins'), false, `il comando ext:: e girato: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'protocollo-comando', breve(e));
    assert.equal(suSUP(r), false);
  } finally { r.via(); }
});

test('D2i: ext:: messo dopo la carta non gira, e il messaggio non dice «nothing went»', async () => {
  const r = repo();
  try {
    const { e } = await invia(r, () => { r.g('config', 'protocol.ext.allow', 'always'); r.g('config', `url.${comandoExt(r, 'gara')}.pushInsteadOf`, r.SUP); });
    assert.equal(segno(r, 'gara'), false, `il comando ext:: e girato: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.doesNotMatch(String(e.erroreAvvio ?? e.message ?? ''), /nothing went/u, breve(e));
  } finally { r.via(); }
});

test('D2i bis: indirizzo cambiato dopo la carta e fermato dal controllo: frase neutra, non «nothing went»', async () => {
  const r = repo();
  try {
    const ALTRO = r.nudo('ALTRO');
    const { e } = await invia(r, () => { r.g('config', 'remote.origin.pushurl', ALTRO); });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-address-changed-stopped', breve(e));
    assert.doesNotMatch(String(e.erroreAvvio ?? ''), /nothing went/u, breve(e));
  } finally { r.via(); }
});

test('D1d: remoto cartella locale: la carta avvisa dei ganci di quella cartella (it + en)', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const c = await s.sincronizzazione({ sessionId: 's' });
    assert.ok(c.avvisoGanciRemoto, breve(c));
    assert.match(c.avvisoGanciRemoto.it, /ganci/u);
    assert.match(c.avvisoGanciRemoto.en, /hooks/u);
    r.g('remote', 'set-url', 'origin', 'https://example.invalid/x.git');
    const d = await s.sincronizzazione({ sessionId: 's' });
    assert.equal(d.avvisoGanciRemoto ?? null, null, breve(d.avvisoGanciRemoto));
  } finally { r.via(); }
});
