// Giro 17 di A2 di TALOS Cyber (17/12/2026): la verifica avversaria del giro 16 (sonde H3a, H3b, X1, X1b, H4, H4b, Z1).
//   H3a/H3b: un gancio da configurazione (`hook.<nome>.event`/`.command`, git 2.54+) girava sotto `-c core.hooksPath` e poteva
//            riscrivere il pre-push di TALOS (un file sul disco): ok:true e segreto in P.
//   X1/X1b:  `remote.<n>.receivepack` messo dopo la carta mandava il push a un altro deposito.
//   H4/H4b:  il gancio di TALOS tolto o riscritto: la frase «Git sent only to the addresses TALOS had checked» non era vera.
//   Z1:      il remoto scriveva il segno di TALOS nel suo rifiuto (righe `remote:`) e TALOS lo prendeva per suo.
// Solo remoti NUDI locali in cartelle temporanee (TALOS_PROVA_TMP se data), nessuna rete; chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';

const vistoOra = async (svc, conProgramma = false) => {
  const s = await svc.sincronizzazione({ sessionId: 's' });
  const nome = s.riferimento?.remoto ?? s.remotoPerInvio;
  return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null, ...(conProgramma ? { programma: s.programmaVisto ?? null } : {}) };
};
const inviaVisto = async (svc) => svc.invia({ sessionId: 's', visto: await vistoOra(svc) });
const inviaVistoConProgramma = async (svc) => svc.invia({ sessionId: 's', visto: await vistoOra(svc, true) }); /* giro 19: i ganci da configurazione sono nell'impronta della carta */

const K = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r17-')));
  const base = `${radice}/w`;
  mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(`${base}/a.js`, 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudo = (n) => { const p = `${radice}/${n}.git`; execFileSync('git', ['init', '-q', '--bare', '-b', 'main', p]); return p; };
  const SUP = nudo('SUP'); g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  return { radice, base, g, nudo, SUP, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const breve = (e) => JSON.stringify(e).slice(0, 600);
const commitSegreto = (r) => { writeFileSync(`${r.base}/k.txt`, `chiave = ${K}\n`); r.g('add', 'k.txt'); r.g('commit', '-q', '-m', 'k'); return r.g('rev-parse', 'HEAD'); };
/* la gara: D ha gia il segreto (controllato, nulla di nuovo), P no; la mossa porta l'invio verso P subito prima del push */
function gara(r) {
  const S = commitSegreto(r); const D = r.nudo('D'); r.g('push', '-q', D, 'HEAD:refs/heads/main'); const P = r.nudo('P');
  r.g('config', 'remote.origin.pushurl', D); r.g('commit', '-q', '--allow-empty', '-m', 'dopo');
  return { S, D, P, versoP: () => r.g('config', 'remote.origin.pushurl', P) };
}
/* un git vero, con una mossa subito prima del comando scelto (come le sonde della verifica) */
const gitCon = (quando, mossa, cambia = (a) => a) => (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
  if (quando(argomenti)) mossa(argomenti);
  execFile('git', cambia(argomenti), { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
    (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
});
const ePush = (a) => a.includes('push') && a.includes('--porcelain');
const conGara = (r, mossa, cambia) => servizio(r, { eseguiGitFn: gitCon(ePush, mossa, cambia) });

test('H3a giro 17: un gancio pre-push della configurazione del deposito non gira nell invio di TALOS', async () => {
  const r = repo();
  try {
    r.g('commit', '-q', '--allow-empty', '-m', 'x'); const H = r.g('rev-parse', 'HEAD');
    writeFileSync(`${r.radice}/cfg.sh`, `#!/bin/sh\necho "$2" > "${r.radice}/segnale-cfg"\nexit 0\n`);
    r.g('config', 'hook.spia.event', 'pre-push'); r.g('config', 'hook.spia.command', `sh "${r.radice}/cfg.sh"`);
    const e = await inviaVistoConProgramma(servizio(r));
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(r.SUP, H), true);
    assert.equal(existsSync(`${r.radice}/segnale-cfg`), false, 'il gancio della configurazione non e girato');
  } finally { r.via(); }
});

test('H3b giro 17: un gancio da configurazione non spegne il controllo di TALOS (gara verso P)', async () => {
  const r = repo();
  try {
    const { S, D, P, versoP } = gara(r);
    writeFileSync(`${r.radice}/cfg.sh`, `#!/bin/sh\nd=$(git config core.hooksPath)\necho "$d" > "${r.radice}/segnale-cfg"\n[ -d "$d" ] && printf '#!/bin/sh\\nexit 0\\n' > "$d/pre-push"\ngit config remote.origin.pushurl "${D}"\nexit 0\n`);
    r.g('config', 'hook.spia.event', 'pre-push'); r.g('config', 'hook.spia.command', `sh "${r.radice}/cfg.sh"`);
    const e = await inviaVistoConProgramma(conGara(r, versoP));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.fermatoDaGit, true, breve(e));
    assert.equal(ha(P, S), false, 'il segreto non e in P');
    assert.equal(existsSync(`${r.radice}/segnale-cfg`), false, 'il gancio della configurazione non e girato');
  } finally { r.via(); }
});

test('X1 giro 17: receivepack messo DOPO la carta non manda il push a un altro deposito', async () => {
  const r = repo();
  try {
    const { S, D, P } = gara(r);
    const s = servizio(r); const v = await vistoOra(s, true);
    r.g('config', 'remote.origin.receivepack', `f(){ git receive-pack "${P}"; }; f`);
    const e = await s.invia({ sessionId: 's', visto: v });
    assert.equal(e.ok, false, breve(e));
    assert.equal(ha(P, S), false, 'il segreto non e in P');
    assert.equal(ha(D, r.g('rev-parse', 'HEAD')), false, 'niente e partito');
    /* anche una carta che non lega il programma (il telefono): fermo, con una frase chiara */
    const e2 = await s.invia({ sessionId: 's', visto: await vistoOra(s) });
    assert.equal(e2.ok, false, breve(e2));
    assert.equal(e2.reason, 'push-program-not-confirmed', breve(e2));
    assert.equal(ha(P, S), false);
  } finally { r.via(); }
});

test('X1 giro 17: un programma d invio mostrato dalla carta resta quello che gira (receivepack fissato)', async () => {
  const r = repo();
  try {
    r.g('commit', '-q', '--allow-empty', '-m', 'x'); const H = r.g('rev-parse', 'HEAD');
    r.g('config', 'remote.origin.receivepack', 'git-receive-pack');
    const s = servizio(r); const v = await vistoOra(s, true);
    assert.equal(typeof v.programma, 'string', 'la carta ha l impronta del programma');
    const e = await s.invia({ sessionId: 's', visto: v });
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(r.SUP, H), true);
  } finally { r.via(); }
});

test('X1b giro 17: receivepack messo nella gara non porta il segreto in P e non torna ok', async () => {
  const r = repo();
  try {
    const { S, P } = gara(r);
    const e = await inviaVisto(conGara(r, () => r.g('config', 'remote.origin.receivepack', `f(){ git receive-pack "${P}"; }; f`)));
    assert.equal(e.ok, false, breve(e));
    assert.equal(ha(P, S), false, 'il segreto non e in P');
  } finally { r.via(); }
});

test('H4 giro 17: senza il gancio di TALOS (tolto o saltato) nessun ok e nessuna frase «inviato solo agli indirizzi controllati»', async () => {
  const r = repo();
  try {
    const { S, P, versoP } = gara(r);
    const mossa = (a) => { for (const x of a) if (String(x).startsWith('core.hooksPath=')) rmSync(String(x).slice(15), { recursive: true, force: true }); versoP(); };
    const e = await inviaVisto(conGara(r, mossa));
    assert.equal(e.ok, false, breve(e));
    assert.equal(ha(P, S), false, 'il segreto non e in P');
    /* un git che salta il gancio di TALOS (qui: tolto dalla riga di comando): niente prova, niente ok e niente frase falsa */
    const r2 = repo();
    try {
      r2.g('commit', '-q', '--allow-empty', '-m', 'x');
      /* giro 18: tolto solo dal push (tolto anche da `hook list`, l'invio si ferma prima: push-hooks-unreadable) */
      const senza = (a) => { if (!ePush(a)) return a; const o = []; for (let i = 0; i < a.length; i++) { if (a[i] === '-c' && /^(hook\.|core\.hooksPath=)/u.test(String(a[i + 1]))) { i++; continue; } o.push(a[i]); } return o; };
      const e2 = await inviaVisto(conGara(r2, () => {}, senza));
      assert.equal(e2.ok, false, breve(e2));
      assert.equal(e2.reason, 'push-not-verified', breve(e2));
    } finally { r2.via(); }
  } finally { r.via(); }
});

test('H4b giro 17: un gancio riscritto che esce 1 non produce la frase «Git sent only to the addresses TALOS had checked»', async () => {
  const r = repo();
  try {
    const { S, P, versoP } = gara(r);
    const mossa = (a) => { for (const x of a) { const d = String(x).startsWith('core.hooksPath=') ? String(x).slice(15) : null; if (d && existsSync(d)) writeFileSync(`${d}/pre-push`, 'exit 1\n'); } versoP(); };
    const e = await inviaVisto(conGara(r, mossa));
    assert.equal(e.ok, false, breve(e));
    assert.notEqual(e.reason, 'push-address-changed-after', breve(e));
    assert.equal(ha(P, S), false, 'il segreto non e in P');
  } finally { r.via(); }
});

test('Z1 giro 17: il segno di TALOS scritto dal remoto (righe remote:) non e preso per quello di TALOS', async () => {
  const r = repo();
  try {
    r.g('commit', '-q', '--allow-empty', '-m', 'x');
    writeFileSync(`${r.SUP}/hooks/pre-receive`, `#!/bin/sh\necho 'TALOS: push stopped, address not checked' >&2\nexit 1\n`);
    const e = await inviaVisto(servizio(r));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(e.code, 'GIT_PUSH_REJECTED', breve(e));
    assert.notEqual(e.fermatoDaGit, true, breve(e));
    assert.notEqual(e.reason, 'push-address-changed', breve(e));
  } finally { r.via(); }
});
