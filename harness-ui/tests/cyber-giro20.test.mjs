// Giro 20 di A2 di TALOS Cyber (17/12/2026): un solo principio per il tasto «invia». Ogni chiave di configurazione che nomina un
//   programma o un aiutante durante il push e FISSATA sulla riga di comando del push, oppure e nell'IMPRONTA della carta (la carta la
//   mostra; senza impronta, come il telefono, l'invio non parte: programma-non-confermato) e il push la rilegge dopo, in ogni ambito.
//   La tabella e CHIAVI_PROGRAMMA_INVIO in src/git-service.mjs. Nuovo in questo giro:
//   - remote.<n>.vcs (aiutante git-remote-<vcs>): rifiuto prima di ogni contatto, reason push-transport-helper; messo durante il push
//     (nel deposito o nella configurazione globale) l'invio non torna mai ok;
//   - core.fsmonitor fissato a false; push nei sottomoduli spento (--recurse-submodules=no);
//   - la rilettura dopo il push guarda i valori di OGNI ambito, non solo quelli del deposito.
// Solo remoti NUDI locali in cartelle temporanee, HOME finta, config globali vuote, nessuna rete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r20-casa-')));
const GLOBALE = `${CASA}/vuoto.gitconfig`;
writeFileSync(GLOBALE, '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: GLOBALE, GIT_CONFIG_SYSTEM: GLOBALE, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const { creaServizioGit, CHIAVI_PROGRAMMA_INVIO } = await import('../src/git-service.mjs');
process.on('exit', () => rmSync(CASA, { recursive: true, force: true }));

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r20-')));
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
const breve = (e) => String(JSON.stringify(e)).slice(0, 600);

/* un git finto che esegue il vero: ricorda gli argomenti del push di TALOS e fa una mossa appena prima (la gara) */
function gitCheGuarda(mossa = null) {
  const visti = { push: null };
  const fn = (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
    if (argomenti.includes('push') && argomenti.includes('--porcelain')) { visti.push = [...argomenti]; mossa?.(argomenti); }
    execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
  });
  return { fn, visti };
}
/* la carta del computer (con l'impronta), oppure quella del telefono (`telefono`: la carta non lega il programma d'invio) */
async function invia(r, { mossa = null, telefono = false, dopoLaCarta = null } = {}) {
  const guarda = gitCheGuarda(mossa);
  const s = creaServizioGit({ cartellaDiSessione: () => r.base, eseguiGitFn: guarda.fn });
  const c = await s.sincronizzazione({ sessionId: 's' });
  const nome = c.riferimento?.remoto ?? c.remotoPerInvio;
  const visto = { ramo: c.ramo, remoto: nome, urlInvio: c.indirizziVisti?.[nome] ?? null, destinazione: c.destinazione ?? c.ramo, commit: c.commitVisto ?? null, ...(telefono ? {} : { programma: c.programmaVisto ?? null }) };
  dopoLaCarta?.();
  return { e: await s.invia({ sessionId: 's', visto }), carta: c, args: guarda.visti.push };
}

test('tabella: ogni chiave che nomina un programma nel push e nella tabella, con un modo e come e fissata', () => {
  const attese = ['core.sshCommand', 'core.gitProxy', 'core.askPass', 'core.fsmonitor', 'core.hooksPath', 'gpg.program', 'gpg.<format>.program', 'gpg.ssh.defaultKeyCommand',
    'hook.*', 'credential.helper', 'credential.<url>.helper', 'remote.<name>.receivepack', 'remote.<name>.uploadpack', 'remote.<name>.vcs', 'push.recurseSubmodules / submodule.recurse'];
  const nomi = CHIAVI_PROGRAMMA_INVIO.map((v) => v.chiave);
  for (const k of attese) assert.ok(nomi.includes(k), `manca ${k}`);
  for (const v of CHIAVI_PROGRAMMA_INVIO) {
    assert.ok(['impronta', 'fissata', 'rifiuto'].includes(v.modo), breve(v));
    assert.ok(typeof v.fisso === 'string' && v.fisso.length > 0, breve(v));
    if (v.modo !== 'fissata' && !v.re) assert.ok(nomi.some((n) => n !== v.chiave && v.chiave.startsWith(n.split('.')[0])), breve(v));
  }
  assert.equal(CHIAVI_PROGRAMMA_INVIO.find((v) => v.chiave === 'remote.<name>.vcs').modo, 'rifiuto');
  assert.ok(Object.isFrozen(CHIAVI_PROGRAMMA_INVIO));
  /* contro git stesso: le chiavi di queste sezioni che nominano un programma sono nella tabella, o dichiarate non-programma */
  const nonProgramma = new Set(['core.alternateRefsCommand', 'http.proxy', 'remote.<name>.proxy', 'core.fsmonitorHookVersion']);
  const elenco = execFileSync('git', ['help', '--config'], { encoding: 'utf8' }).split(/\r?\n/u).map((s) => s.trim()).filter(Boolean);
  const daGit = elenco.filter((k) => /^(core|credential|gpg|remote|hook|http|push|protocol)\./u.test(k) && /(command|program|helper|receivepack|uploadpack|vcs|fsmonitor|askpass|proxy|hookspath)$/iu.test(k));
  assert.ok(daGit.length >= 10, breve(daGit));
  for (const k of daGit) {
    const coperta = nomi.includes(k) || (k.startsWith('hook.') && nomi.includes('hook.*')) || nonProgramma.has(k);
    assert.ok(coperta, `chiave di git non coperta dalla tabella: ${k}`);
  }
});

test('remote.<n>.vcs messo prima della carta: rifiuto prima di ogni contatto, reason push-transport-helper', async () => {
  const r = repo();
  try {
    r.g('config', 'remote.origin.vcs', 'talosfinto');
    const { e, carta, args } = await invia(r);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-transport-helper', breve(e));
    assert.equal(e.motivo, 'protocollo-comando', breve(e));
    assert.equal(args, null, 'nessun push lanciato');
    assert.ok(carta.programmaDInvio.includes('remote.origin.vcs'), breve(carta.programmaDInvio));
    assert.equal(suSUP(r), false);
  } finally { r.via(); }
});

test('remote.<n>.vcs nella configurazione globale: rifiuto anche col telefono', async () => {
  const r = repo();
  try {
    execFileSync('git', ['config', '--file', GLOBALE, 'remote.origin.vcs', 'talosfinto']);
    const { e, args } = await invia(r, { telefono: true });
    assert.equal(e.reason, 'push-transport-helper', breve(e));
    assert.equal(args, null);
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('remote.<n>.vcs messo DURANTE il push (deposito): mai ok, invio-non-verificato', async () => {
  const r = repo();
  try {
    const { e } = await invia(r, { mossa: () => r.g('config', 'remote.origin.vcs', 'talosfinto') });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
  } finally { r.via(); }
});

test('remote.<n>.vcs messo DURANTE il push nella configurazione GLOBALE: la rilettura dopo guarda ogni ambito', async () => {
  const r = repo();
  try {
    const { e } = await invia(r, { mossa: () => execFileSync('git', ['config', '--file', GLOBALE, 'remote.origin.vcs', 'talosfinto']) });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});

test('core.fsmonitor: fissato a false sul push, il programma del deposito non gira', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'fsm');
    r.g('config', 'core.fsmonitor', m);
    const { e, args } = await invia(r);
    assert.ok(args, breve(e));
    const i = args.indexOf('core.fsmonitor=false');
    assert.ok(i > 0 && args[i - 1] === '-c' && i < args.indexOf('push'), breve(args));
    assert.equal(e.ok, true, breve(e));
    assert.equal(segno(r, 'fsm'), false);
  } finally { r.via(); }
});

test('push nei sottomoduli spento: --recurse-submodules=no vince su push.recurseSubmodules e submodule.recurse', async () => {
  const r = repo();
  try {
    r.g('config', 'push.recurseSubmodules', 'on-demand'); r.g('config', 'submodule.recurse', 'true');
    const { e, args } = await invia(r);
    assert.ok(args && args.indexOf('--recurse-submodules=no') > args.indexOf('push'), breve(args));
    assert.equal(e.ok, true, breve(e));
  } finally { r.via(); }
});

/* le chiavi in impronta: la carta le mostra, e senza impronta (il telefono) un valore messo ferma l'invio */
const inImpronta = [
  ['core.sshCommand', 'core.sshcommand', (m) => `sh "${m}"`],
  ['core.gitProxy', 'core.gitproxy', (m) => m],
  ['core.askPass', 'core.askpass', (m) => m],
  ['gpg.program', 'gpg.program', (m) => m],
  ['gpg.ssh.program', 'gpg.ssh.program', (m) => m],
  ['credential.helper', 'credential.helper', (m) => `!sh "${m}"`],
  ['credential.https://h.invalid.helper', 'credential.https://h.invalid.helper', (m) => `!sh "${m}"`],
  ['remote.origin.receivepack', 'remote.origin.receivepack', () => 'git-receive-pack'],
  ['remote.origin.uploadpack', 'remote.origin.uploadpack', (m) => `sh "${m}"`],
  ['hook.h20.command', 'hook.h20.command', (m) => `sh "${m}"`],
];
for (const [chiave, comeLaScriveGit, valore] of inImpronta) {
  test(`${chiave}: la carta la mostra, e senza impronta l'invio non parte (programma-non-confermato)`, async () => {
    const r = repo();
    try {
      r.g('config', chiave, valore(marcatore(r, 'k')));
      const { e, carta, args } = await invia(r, { telefono: true });
      assert.ok(carta.programmaDInvio.includes(comeLaScriveGit), breve(carta.programmaDInvio));
      assert.equal(e.motivo, 'programma-non-confermato', breve(e));
      assert.equal(args, null);
      assert.equal(segno(r, 'k'), false);
      assert.equal(suSUP(r), false);
    } finally { r.via(); }
  });
}

test('sshCommand, aiutanti delle credenziali, receivepack e askPass confermati: fissati ai valori della carta; uploadpack non gira', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'up');
    r.g('config', 'core.sshCommand', 'ssh -o BatchMode=yes');
    r.g('config', 'credential.https://h.invalid.helper', '!true');
    r.g('config', 'remote.origin.receivepack', 'git-receive-pack');
    r.g('config', 'remote.origin.uploadpack', `sh "${m}"`);
    const { e, args } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    assert.equal(segno(r, 'up'), false, 'upload-pack del deposito non gira nel push ne nel controllo');
    for (const atteso of ['core.sshCommand=ssh -o BatchMode=yes', 'credential.helper=', 'credential.https://h.invalid.helper=!true', 'core.askPass=', '--receive-pack=git-receive-pack', '--no-signed', 'push.gpgSign=false']) {
      assert.ok(args.includes(atteso), `${atteso}: ${breve(args)}`);
    }
    assert.ok(args.indexOf('credential.helper=') < args.indexOf('credential.https://h.invalid.helper=!true'));
  } finally { r.via(); }
});

test('uploadpack cambiato DOPO la carta: l invio non parte', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'up2');
    const { e, args } = await invia(r, { dopoLaCarta: () => r.g('config', 'remote.origin.uploadpack', `sh "${m}"`) });
    assert.equal(e.ok, false, breve(e));
    assert.ok(e.motivo === 'programma-non-confermato' || e.cambiato?.programma, breve(e));
    assert.equal(args, null);
    assert.equal(segno(r, 'up2'), false);
  } finally { r.via(); }
});

test('gpg.ssh.defaultKeyCommand con push.gpgSign=true: nessuna firma, il comando non gira', async () => {
  const r = repo();
  try {
    const m = marcatore(r, 'dkc');
    r.g('config', 'gpg.format', 'ssh'); r.g('config', 'gpg.ssh.defaultKeyCommand', `sh "${m}"`); r.g('config', 'push.gpgSign', 'true');
    const { e, args } = await invia(r);
    assert.equal(e.ok, true, breve(e));
    assert.ok(args.includes('--no-signed') && args.includes('push.gpgSign=false'), breve(args));
    assert.equal(segno(r, 'dkc'), false);
  } finally { r.via(); }
});

test('rilettura dopo il push: sshCommand GLOBALE cambiato durante il push non torna ok', async () => {
  const r = repo();
  try {
    const { e } = await invia(r, { mossa: () => execFileSync('git', ['config', '--file', GLOBALE, 'core.sshCommand', 'ssh -o X=1']) });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'invio-non-verificato', breve(e));
  } finally { writeFileSync(GLOBALE, ''); r.via(); }
});
