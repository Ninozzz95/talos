// Giro 15 di A2 di TALOS Cyber (17/12/2026): l'indirizzo dell'invio controllato DENTRO il push (C4 della verifica del giro 14).
//   W3: cambia e rimette (gancio pre-push del deposito) -> prima ok:true e segreto nel remoto sbagliato; W4: cambia e non rimette.
//   Ora il push gira con il solo pre-push di TALOS (cartella temporanea fuori dal deposito), che confronta l'indirizzo scelto da git.
//   Piu: push.pushOption spento, utente:parola tolto da `remoti` e `urlsInvio`, frasi vere dei rifiuti.
// Solo remoti NUDI locali in cartelle temporanee, configurazione globale e di sistema su file vuoti, nessuna rete, nessun nome di host;
// chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';
import TESTI from '../frontend/src/i18n/testi/errori.js';

const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');
const CASA = barre(mkdtempSync(join(BASE, 'a2r15-casa-')));
writeFileSync(join(CASA, 'vuoto.gitconfig'), '');
Object.assign(process.env, { HOME: CASA, USERPROFILE: CASA, GIT_CONFIG_GLOBAL: `${CASA}/vuoto.gitconfig`, GIT_CONFIG_SYSTEM: `${CASA}/vuoto.gitconfig`, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
process.on('exit', () => { try { rmSync(CASA, { recursive: true, force: true }); } catch { /* niente */ } });

const vistoOra = async (svc) => { const s = await svc.sincronizzazione({ sessionId: 's' }); const nome = s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc) => svc.invia({ sessionId: 's', visto: await vistoOra(svc) });

const K = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const grezza = mkdtempSync(join(BASE, 'a2r15-'));
  const radice = barre(grezza);
  /* la cartella della sessione con le barre del sistema, come la da TALOS (con `/` il controllo dei commit non li legge) */
  const base = join(grezza, 'w');
  mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudo = (nome) => { const n = `${radice}/${nome}.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', n]); return n; };
  const SUP = nudo('SUP'); g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  return { radice, base, g, nudo, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const breve = (e) => JSON.stringify(e).slice(0, 600);
const commitSegreto = (r) => { writeFileSync(`${r.base}/k.txt`, `chiave = ${K}\n`); r.g('add', 'k.txt'); r.g('commit', '-q', '-m', 'k'); return r.g('rev-parse', 'HEAD'); };
/* la gara della verifica 14: D ha gia il segreto (il controllo lo lascia passare verso D), P no */
function gara(r) {
  const S = commitSegreto(r); const D = r.nudo('D'); r.g('push', '-q', D, 'HEAD:refs/heads/main'); const P = r.nudo('P');
  r.g('config', 'remote.origin.pushurl', D); r.g('commit', '-q', '--allow-empty', '-m', 'dopo');
  return { S, D, P, versoP: () => r.g('config', 'remote.origin.pushurl', P), versoD: () => r.g('config', 'remote.origin.pushurl', D) };
}
const traccia = [];
/* git vero, con una mossa dell'avversario PRIMA di un comando scelto */
const gitConMossa = (quando, mossa) => (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
  if (quando(argomenti)) mossa(cartella);
  traccia.push(argomenti);
  execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
    (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
});
const ePush = (a) => a.includes('push') && a.includes('--porcelain');
const gancioDelDeposito = (r, corpo) => { mkdirSync(`${r.base}/.git/hooks`, { recursive: true }); writeFileSync(`${r.base}/.git/hooks/pre-push`, `#!/bin/sh\n${corpo}\nexit 0\n`); };

test('W3 giro 15: cambia l indirizzo prima del push e un gancio del deposito lo rimette: ok:false e P non riceve niente', async () => {
  const r = repo();
  try {
    const { S, P, versoP } = gara(r);
    gancioDelDeposito(r, `git config remote.origin.pushurl "${r.radice}/D.git"\necho girato > "${r.radice}/segnale"`);
    const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, versoP) }));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-address-changed-stopped', breve(e));
    assert.equal(e.fermatoDaGit, true, breve(e));
    assert.equal(ha(P, S), false, 'il segreto e arrivato in P');
    assert.equal(ha(P, r.g('rev-parse', 'HEAD')), false, 'la testa e arrivata in P');
    assert.equal(existsSync(`${r.radice}/segnale`), false, 'il gancio del deposito e girato durante il push di TALOS');
  } finally { r.via(); }
});

test('W4 giro 15: cambia l indirizzo prima del push e non lo rimette: P non riceve niente, «fermato prima di partire»', async () => {
  const r = repo();
  try {
    const { S, P, versoP } = gara(r);
    const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, versoP) }));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-address-changed-stopped', breve(e));
    assert.equal(e.dopoLInvio, false, breve(e));
    assert.match(e.erroreAvvio, /^Stopped: the push address of this remote changed after the secret check/u);
    assert.equal(ha(P, S), false, 'il segreto e arrivato in P');
    assert.equal(ha(P, r.g('rev-parse', 'HEAD')), false);
  } finally { r.via(); }
});

/* M2 giro 15: il gancio confronta l indirizzo UGUALE, non per prefisso. Indirizzo confermato D; subito prima del push il pushurl
   diventa D piu un suffisso che porta altrove (`D/../X.git`, o un deposito che si chiama `D-altro`): fermato, il segreto non arriva. */
for (const [nome, verso] of [['D/../P.git', (D) => `${D}/../P.git`], ['D-altro', (D) => `${D}-altro.git`]]) {
  test(`M2 giro 15: pushurl confermato D, cambiato in ${nome} (stesso prefisso) prima del push: fermato da git, il segreto non arriva`, async () => {
    const r = repo();
    try {
      const { S, D } = gara(r);
      const altro = verso(D);
      if (!existsSync(altro)) execFileSync('git', ['init', '-q', '--bare', '-b', 'main', altro]);
      assert.equal(altro.startsWith(D) && altro !== D, true);
      const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, () => r.g('config', 'remote.origin.pushurl', altro)) }));
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.reason, 'push-address-changed-stopped', breve(e));
      assert.equal(e.fermatoDaGit, true, breve(e));
      assert.equal(ha(altro, S), false, `il segreto e arrivato in ${nome}`);
      assert.equal(ha(altro, r.g('rev-parse', 'HEAD')), false, `la testa e arrivata in ${nome}`);
    } finally { r.via(); }
  });
}

test('N6 giro 15: due pushurl, il SECONDO cambia subito prima del push: P non riceve niente', async () => {
  const r = repo();
  try {
    const { S, D, P } = gara(r);
    const D2 = r.nudo('D2'); r.g('push', '-q', D2, `${S}:refs/heads/main`);
    r.g('config', '--add', 'remote.origin.pushurl', D2);
    const secondoAP = () => { r.g('config', '--unset-all', 'remote.origin.pushurl'); r.g('config', '--add', 'remote.origin.pushurl', D); r.g('config', '--add', 'remote.origin.pushurl', P); };
    const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, secondoAP) }));
    assert.equal(e.ok, false, breve(e));
    assert.equal(ha(P, S), false, 'il segreto e arrivato in P (secondo indirizzo)');
    assert.equal(ha(P, r.g('rev-parse', 'HEAD')), false);
  } finally { r.via(); }
});

test('N6 giro 15: due pushurl, il SECONDO cambia durante il controllo: la rilettura lo vede e il push non parte nemmeno', async () => {
  const r = repo();
  try {
    const { S, D, P } = gara(r);
    const D2 = r.nudo('D2'); r.g('push', '-q', D2, `${S}:refs/heads/main`);
    r.g('config', '--add', 'remote.origin.pushurl', D2);
    let fatto = false;
    const secondoAP = () => { fatto = true; r.g('config', '--unset-all', 'remote.origin.pushurl'); r.g('config', '--add', 'remote.origin.pushurl', D); r.g('config', '--add', 'remote.origin.pushurl', P); };
    traccia.length = 0;
    const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa((a) => !fatto && a.includes('ls-remote') && a.includes(D2), secondoAP) }));
    assert.equal(fatto, true, 'la mossa non e partita');
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-address-changed', breve(e));
    assert.equal(e.fermatoDaGit, undefined, `il push e partito: ${breve(e)}`);
    assert.equal(traccia.some(ePush), false, 'il push e stato lanciato');
    assert.equal(ha(P, S), false);
  } finally { r.via(); }
});

test('Ganci giro 15: i ganci pre-push del deposito (.git/hooks e core.hooksPath da un include) non girano durante il push di TALOS', async () => {
  const r = repo();
  try {
    const D = r.nudo('D'); r.g('config', 'remote.origin.pushurl', D);
    r.g('commit', '-q', '--allow-empty', '-m', 'nuovo');
    gancioDelDeposito(r, `echo predefinito >> "${r.radice}/segnale"`);
    mkdirSync(`${r.radice}/ganci`); writeFileSync(`${r.radice}/ganci/pre-push`, `#!/bin/sh\necho include >> "${r.radice}/segnale"\nexit 0\n`);
    writeFileSync(`${r.radice}/inc.gitconfig`, `[core]\n\thooksPath = ${r.radice}/ganci\n`);
    r.g('config', 'include.path', `${r.radice}/inc.gitconfig`);
    const e = await inviaVisto(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(D, r.g('rev-parse', 'HEAD')), true, 'l invio normale non e arrivato');
    assert.equal(existsSync(`${r.radice}/segnale`), false, existsSync(`${r.radice}/segnale`) ? readFileSync(`${r.radice}/segnale`, 'utf8') : '');
  } finally { r.via(); }
});

test('Invio normale giro 15: ok:true, arriva, e la cartella dei ganci di TALOS non resta', async () => {
  const r = repo();
  try {
    const D = r.nudo('D'); r.g('config', 'remote.origin.pushurl', D);
    r.g('commit', '-q', '--allow-empty', '-m', 'nuovo');
    let cartellaGanci = null;
    const e = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, () => {}) }));
    const argomenti = traccia.filter(ePush).at(-1);
    cartellaGanci = argomenti.find((x) => x.startsWith('core.hooksPath='))?.slice('core.hooksPath='.length) ?? null;
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(D, r.g('rev-parse', 'HEAD')), true);
    assert.ok(cartellaGanci && !barre(cartellaGanci).startsWith(barre(r.base)), `ganci: ${cartellaGanci}`);
    assert.equal(existsSync(cartellaGanci), false, 'la cartella dei ganci e rimasta');
  } finally { r.via(); }
});

test('Gancio giro 15: un indirizzo con apici, spazi e caratteri jolly si confronta ESATTO (niente prefissi, niente jolly)', async () => {
  const r = repo();
  try {
    const strano = r.nudo("D 'a' [x] $HOME");
    r.g('config', 'remote.origin.pushurl', strano);
    r.g('commit', '-q', '--allow-empty', '-m', 'nuovo');
    const e = await inviaVisto(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(strano, r.g('rev-parse', 'HEAD')), true);
    /* stesso prefisso, indirizzo piu lungo: fermato */
    const lungo = r.nudo("D 'a' [x] $HOME2");
    r.g('commit', '-q', '--allow-empty', '-m', 'ancora');
    const e2 = await inviaVisto(servizio(r, { eseguiGitFn: gitConMossa(ePush, () => r.g('config', 'remote.origin.pushurl', lungo)) }));
    assert.equal(e2.ok, false, breve(e2));
    assert.equal(ha(lungo, r.g('rev-parse', 'HEAD')), false, 'un indirizzo col solo prefisso uguale e passato');
  } finally { r.via(); }
});

test('Opzioni giro 15: push.pushOption della configurazione non arriva al remoto', async () => {
  const r = repo();
  try {
    const D = r.nudo('D'); r.g('config', 'remote.origin.pushurl', D);
    execFileSync('git', ['--git-dir', D, 'config', 'receive.advertisePushOptions', 'true']);
    mkdirSync(`${D}/hooks`, { recursive: true });
    writeFileSync(`${D}/hooks/pre-receive`, `#!/bin/sh\necho "[$GIT_PUSH_OPTION_COUNT][$GIT_PUSH_OPTION_0]" > "${r.radice}/opzioni"\nexit 0\n`);
    const finto = 'FINTOOPZ' + 'IONE123';
    r.g('config', 'push.pushOption', finto);
    r.g('commit', '-q', '--allow-empty', '-m', 'nuovo');
    const e = await inviaVisto(servizio(r));
    assert.equal(e.ok, true, breve(e));
    const visto = readFileSync(`${r.radice}/opzioni`, 'utf8');
    assert.doesNotMatch(visto, new RegExp(finto, 'u'), visto);
  } finally { r.via(); }
});

test('Maschera giro 15: `remoti` e `urlsInvio` senza utente:parola', async () => {
  const r = repo();
  try {
    const finto = 'FINTOTOK' + 'EN123';
    r.g('remote', 'set-url', '--push', 'origin', `https://utente:${finto}@127.0.0.1:9/x.git`);
    const s = await servizio(r).sincronizzazione({ sessionId: 's' });
    assert.doesNotMatch(JSON.stringify(s.urlsInvio), new RegExp(finto, 'u'));
    assert.doesNotMatch(JSON.stringify(s.remoti), new RegExp(finto, 'u'));
    assert.deepEqual(s.urlsInvio, ['https://127.0.0.1:9/x.git']);
    assert.equal(s.invioAltrove, true);
    const elenco = await servizio(r).remoti({ sessionId: 's' });
    assert.doesNotMatch(JSON.stringify(elenco), new RegExp(finto, 'u'));
  } finally { r.via(); }
});

test('Frasi giro 15: i rifiuti dell invio hanno la loro frase IT/EN (non piu «Il remoto non ha accettato l invio»)', () => {
  for (const chiave of ['push_address_changed', 'push_address_changed_after', 'push_not_confirmed', 'remote_unreachable', 'push_address_unknown']) {
    for (const lingua of ['it', 'en']) assert.equal(typeof TESTI[lingua][`GIT_PUSH_REJECTED.${chiave}`], 'string', `${lingua} ${chiave}`);
  }
  assert.match(TESTI.it['GIT_PUSH_REJECTED.push_address_changed'], /fermato prima di partire/u);
  assert.match(TESTI.it['GIT_PUSH_REJECTED.push_address_changed'], /Controlla gli indirizzi/u);
});
