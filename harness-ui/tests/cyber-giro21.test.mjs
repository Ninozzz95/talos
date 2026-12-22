// Giro 21 di A2 di TALOS Cyber (17/12/2026): il controllo `ls-remote` prima del push, chiuso come il push.
//   R1: `git ls-remote -- <indirizzo>` usa anche una sezione [remote "<indirizzo>"]: il suo uploadpack non gira piu
//       (--upload-pack=git-upload-pack), e uploadpack/receivepack/vcs di OGNI sezione remote.* sono nell'impronta; un vcs per
//       l'indirizzo d'invio e rifiutato come quello del nome;
//   R2: le due chiamate ls-remote portano le STESSE chiavi fissate del push, piu protocol.git.allow=never;
//   R3: git:// rifiutato prima di ogni contatto col remoto (il core.gitProxy non parte);
//   R4: solo il protocollo dell'indirizzo confermato e permesso (protocol.allow=never, gli altri never, il suo always);
//   R5 (misura): un core.sshCommand LOCALE confermato gira nel controllo con il suo valore, non vuoto.
// Solo remoti NUDI locali in cartelle temporanee, HOME finta, config globali vuote, nessuna rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r21-casa-')));
const GLOBALE = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const { creaServizioGit } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r21-')));
  const base = `${radice}/w`; mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = `${radice}/SUP.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'nuovo');
  return { radice, base, g, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const marcatore = (r, n) => { const p = `${r.radice}/m-${n}.sh`; writeFileSync(p, `#!/bin/sh\necho "$@" > "${r.radice}/segno-${n}"\nexit 0\n`); return p; };
const segno = (r, n) => existsSync(`${r.radice}/segno-${n}`);
const suSUP = (r) => r.g('rev-parse', 'HEAD') === execFileSync('git', ['--git-dir', r.SUP, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
const breve = (e) => String(JSON.stringify(e)).slice(0, 700);
const PROTOCOLLI = ['file', 'git', 'ssh', 'http', 'https', 'ext', 'fd'];

/* un git finto che esegue il vero: ricorda gli argomenti dei ls-remote e del push di TALOS, e fa una mossa appena prima */
function gitCheGuarda({ primaDelControllo = null } = {}) {
  const visti = { push: null, controlli: [], indirizzi: [] };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (argomenti.includes('push') && argomenti.includes('--porcelain')) visti.push = [...argomenti];
    if (argomenti.includes('ls-remote')) {
      if (argomenti.includes('--get-url')) visti.indirizzi.push([...argomenti]);
      else { visti.controlli.push([...argomenti]); primaDelControllo?.(argomenti); }
    }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
  });
  return { fn, visti };
}
async function invia(r, opzioni = {}) {
  const guarda = gitCheGuarda(opzioni);
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: guarda.fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, programma: c.programmaVisto ?? null };
  opzioni.dopoLaCarta?.();
  return { e: await s.invia({ sessionId: 's', visto }), carta: c, visti: guarda.visti };
}
/* i valori `-c` di una riga di git (l'ultimo vince, come in git) */
const chiaviC = (argomenti) => { const m = new Map(); for (let i = 0; i < argomenti.length - 1; i += 1) if (argomenti[i] === '-c') { const [k, ...v] = argomenti[i + 1].split('='); m.set(k.toLowerCase(), v.join('=')); } return m; };

test('R1: un [remote "<indirizzo>"] uploadpack non gira nel controllo, ed e nell\'impronta della carta', async () => {
  const r = repo();
  try {
    r.g('config', `remote.${r.SUP}.uploadpack`, marcatore(r, 'up'));
    const { e, carta, visti } = await invia(r);
    assert.equal(segno(r, 'up'), false, `l'uploadpack della sezione chiamata come l'indirizzo e girato: ${breve(e)}`);
    assert.ok(carta.programmaVisto, breve(carta));
    assert.ok(visti.controlli.length > 0 && visti.controlli.every((a) => a.includes('--upload-pack=git-upload-pack')), breve(visti.controlli));
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
  } finally { r.via(); }
});

test('R1: un [remote "<indirizzo>"] uploadpack messo dopo la carta cambia l\'impronta: niente controllo, niente invio', async () => {
  const r = repo();
  try {
    const { e, visti } = await invia(r, { dopoLaCarta: () => r.g('config', `remote.${r.SUP}.uploadpack`, marcatore(r, 'up2')) });
    assert.equal(e.ok, false, breve(e));
    assert.ok(e.cambiato?.programma || e.reason === 'push-program-not-confirmed', breve(e));
    assert.equal(visti.controlli.length, 0, breve(visti.controlli));
    assert.equal(segno(r, 'up2'), false);
    assert.equal(suSUP(r), false);
  } finally { r.via(); }
});

test('R1: un [remote "<indirizzo>"] vcs e rifiutato prima di ogni contatto, come quello del nome', async () => {
  const r = repo();
  try {
    r.g('config', `remote.${r.SUP}.vcs`, 'talosfinto');
    const { e, visti } = await invia(r);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-transport-helper', breve(e));
    assert.equal(visti.controlli.length, 0, breve(visti.controlli));
    assert.equal(suSUP(r), false);
  } finally { r.via(); }
});

test('R2: un insteadOf verso ext:: con protocol.ext.allow messo durante il controllo non fa partire nulla; le chiavi sono quelle del push', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'ext');
    const { e, visti } = await invia(r, {
      primaDelControllo: () => { r.g('config', `url.ext::sh ${m}.insteadOf`, r.SUP); r.g('config', 'protocol.ext.allow', 'always'); r.g('config', 'protocol.allow', 'always'); },
    });
    assert.equal(segno(r, 'ext'), false, `ext:: e partito durante il controllo: ${breve(e)}`);
    assert.equal(e.ok, false, breve(e));
    assert.equal(suSUP(r), false);
    for (const a of [...visti.controlli, ...visti.indirizzi]) {
      const c = chiaviC(a);
      for (const [k, v] of [['protocol.ext.allow', 'never'], ['protocol.fd.allow', 'never'], ['protocol.git.allow', 'never'], ['core.sshcommand', 'ssh'], ['credential.helper', ''], ['core.askpass', ''], ['core.fsmonitor', 'false']]) {
        assert.equal(c.get(k), v, `${k} in ${breve(a)}`);
      }
    }
  } finally { r.via(); }
});

test('R2: le chiavi fissate del controllo sono le STESSE del push', async () => {
  const r = repo();
  try {
    r.g('config', 'credential.helper', '!true');
    const { e, visti } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    const delPush = [...chiaviC(visti.push)].filter(([k]) => !k.startsWith('hook.') && k !== 'core.hookspath');
    assert.ok(delPush.length >= 10, breve(delPush));
    for (const a of visti.controlli) {
      const c = chiaviC(a);
      for (const [k, v] of delPush) assert.equal(c.get(k), v, `${k} nel controllo: ${breve(a)}`);
    }
    assert.equal(chiaviC(visti.push).get('credential.helper'), '!true');
  } finally { r.via(); }
});

test('R3: git:// e rifiutato prima del controllo: il core.gitProxy confermato non parte', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'git://127.0.0.1:9/x.git');
    r.g('config', 'core.gitProxy', marcatore(r, 'gp'));
    const { e, visti } = await invia(r);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-git-protocol', breve(e));
    assert.equal(segno(r, 'gp'), false, 'il gitProxy e partito');
    assert.equal(visti.controlli.length, 0, breve(visti.controlli));
  } finally { r.via(); }
});

test('R4: solo il protocollo dell\'indirizzo confermato (file) e permesso, nel controllo e nel push; il push locale funziona', async () => {
  const r = repo();
  try {
    const { e, visti } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    assert.ok(suSUP(r));
    for (const a of [visti.push, ...visti.controlli]) {
      const c = chiaviC(a);
      assert.equal(c.get('protocol.allow'), 'never', breve(a));
      for (const p of PROTOCOLLI) assert.equal(c.get(`protocol.${p}.allow`), p === 'file' ? 'always' : 'never', `${p}: ${breve(a)}`);
    }
  } finally { r.via(); }
});

test('R4: un protocol.<x>.allow=always del deposito messo durante il push non apre un altro protocollo', async () => {
  const r = repo();
  try {
    const { e, visti } = await invia(r, { primaDelControllo: () => { r.g('config', 'protocol.https.allow', 'always'); r.g('config', 'protocol.ssh.allow', 'always'); } });
    /* giro 27: la configurazione cambiata durante il controllo cambia l'impronta: l'invio non parte affatto;
       le chiavi -c restano chiuse anche sulla riga del controllo (che le ha viste cambiare) */
    assert.equal(visti.push, null, 'giro 27: impronta cambiata, nessun push');
    assert.equal(e.reason, 'push-program-not-confirmed');
    const riga = visti.controlli.at(-1);
    assert.equal(chiaviC(riga).get('protocol.https.allow'), 'never');
    assert.equal(chiaviC(riga).get('protocol.ssh.allow'), 'never');
    const fuori = execFileSync('git', ['-C', r.base, ...riga.slice(0, riga.indexOf('ls-remote')), 'config', '--get', 'protocol.https.allow'], { encoding: 'utf8' }).trim();
    assert.equal(fuori, 'never', 'il -c della riga non vince sul deposito');
  } finally { r.via(); }
});

test('R5 (misura): un core.sshCommand LOCALE confermato gira nel controllo con il suo valore (non vuoto), e ssh e il solo protocollo', async () => {
  const r = repo();
  try {
    r.g('remote', 'set-url', 'origin', 'ssh://talos-finto.invalid/x.git');
    r.g('config', 'core.sshCommand', `sh ${marcatore(r, 'ssh')}`);
    const { e, visti } = await invia(r);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'remote-unreachable', breve(e));
    assert.equal(segno(r, 'ssh'), true, `il sshCommand confermato non e girato nel controllo: ${breve(visti.controlli)}`);
    const c = chiaviC(visti.controlli[0]);
    assert.equal(c.get('protocol.ssh.allow'), 'always');
    assert.equal(c.get('protocol.file.allow'), 'never');
  } finally { r.via(); }
});
