// Giro 14 di A2 di TALOS Cyber (17/12/2026): i tre reperti ALTI della verifica del giro 13.
//   C1: `refs/replace` nascondeva il segreto al controllo (cat-file, rev-list, diff-tree seguono i sostituti, il push manda gli oggetti veri).
//   C4: l'indirizzo d'invio cambiato DURANTE il controllo (dopo ls-remote, prima o durante il push).
//   C3: la carta del computer non mandava «visto»; il servizio ora lo esige prima di ogni invio.
// Solo remoti NUDI locali in cartelle temporanee (TALOS_PROVA_TMP se data), nessuna rete; chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';

/* A2 giro 14 (C3): `invia` esige il `visto` della carta; qui la carta e letta subito prima, come la mostra la scheda */
const vistoOra = async (svc, sessionId, remoto) => { const s = await svc.sincronizzazione({ sessionId }); const nome = remoto ?? s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc, a) => svc.invia({ ...a, visto: a.visto ?? await vistoOra(svc, a.sessionId, a.remoto) });

const K = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');

function repo() {
  const radice = mkdtempSync(join(BASE, 'a2r14-'));
  const base = join(radice, 'w');
  mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudo = (nome) => { const n = barre(join(radice, `${nome}.git`)); execFileSync('git', ['init', '-q', '--bare', n]); return n; };
  const SUP = nudo('SUP'); g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  const commitColSegreto = () => { writeFileSync(join(base, 'k.txt'), `chiave = ${K}\n`); g('add', 'k.txt'); g('commit', '-q', '-m', 'k'); return g('rev-parse', 'HEAD'); };
  return { radice, base, g, nudo, SUP, commitColSegreto, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;
const haOggetto = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', sha]).status === 0;
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const breve = (e) => JSON.stringify(e).slice(0, 600);

/* git vero, con una mossa dell'avversario PRIMA di un comando scelto (come la sonda C4 della verifica del giro 13) */
const gitConMossa = (quando, mossa) => (cartella, argomenti, timeoutMs, o = {}) => new Promise((esci) => {
  if (quando(argomenti)) mossa(cartella);
  execFile('git', argomenti, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
    (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
});

test('C1 giro 14: un commit col segreto coperto da refs/replace non parte (il controllo legge gli oggetti veri)', async () => {
  const r = repo();
  try {
    const S = r.commitColSegreto();
    const blob = r.g('rev-parse', 'HEAD:k.txt');
    const pulito = r.g('commit-tree', 'HEAD~1^{tree}', '-p', 'HEAD~1', '-m', 'k');
    r.g('replace', S, pulito);
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(ha(r.SUP, S), false, 'il commit col segreto non e sul remoto');
    assert.equal(haOggetto(r.SUP, blob), false, 'il file col segreto non e sul remoto');
  } finally { r.via(); }
});

test('C1 giro 14: il sostituto di un ALBERO non nasconde il file col segreto', async () => {
  const r = repo();
  try {
    const S = r.commitColSegreto();
    const albero = r.g('rev-parse', 'HEAD^{tree}');
    r.g('replace', albero, r.g('rev-parse', 'HEAD~1^{tree}'));
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(ha(r.SUP, S), false);
  } finally { r.via(); }
});

/* C4: D e una copia nuda che ha gia il commit col segreto; il controllo chiede a D (niente di nuovo), poi l'indirizzo diventa P */
function garaDellIndirizzo() {
  const r = repo();
  const P = r.nudo('P');
  const S = r.commitColSegreto();
  const D = barre(join(r.radice, 'D.git'));
  execFileSync('git', ['clone', '-q', '--bare', r.base, D]);
  r.g('remote', 'set-url', '--push', 'origin', D);
  r.g('commit', '-q', '--allow-empty', '-m', 'c2');
  const versoP = (cartella) => execFileSync('git', ['remote', 'set-url', '--push', 'origin', P], { cwd: cartella });
  return { r, P, S, D, versoP };
}

test('C4 giro 14: l indirizzo cambia dopo il controllo e prima del push: NIENTE parte, «indirizzo-cambiato»', async () => {
  const { r, P, S, versoP } = garaDellIndirizzo();
  try {
    const s = servizio(r, { eseguiGitFn: gitConMossa((a) => a.includes('ls-remote'), versoP) });
    const e = await inviaVisto(s, { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'indirizzo-cambiato', breve(e));
    assert.equal(e.reason, 'push-address-changed', breve(e));
    assert.equal(e.dopoLInvio, false, breve(e));
    assert.equal(ha(P, S), false, 'il commit col segreto non e arrivato in P');
  } finally { r.via(); }
});

test('C4 giro 14: l indirizzo cambia DURANTE il push: l esito e un errore dichiarato, mai ok:true', async () => {
  const { r, P, versoP } = garaDellIndirizzo();
  try {
    const s = servizio(r, { eseguiGitFn: gitConMossa((a) => a.includes('push') && a.includes('--porcelain'), versoP) });
    const e = await inviaVisto(s, { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'indirizzo-cambiato', breve(e));
    /* giro 15: il pre-push di TALOS ferma git prima di mandare: niente parte verso P */
    assert.equal(e.dopoLInvio, false, breve(e));
    assert.equal(e.fermatoDaGit, true, breve(e));
    assert.equal(ha(P, r.g('rev-parse', 'HEAD')), false);
  } finally { r.via(); }
});

test('C4 giro 14: senza cambi l invio verso D parte come prima (nessun falso allarme)', async () => {
  const { r, D } = garaDellIndirizzo();
  try {
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(D, r.g('rev-parse', 'HEAD')), true);
  } finally { r.via(); }
});

/* C3: le chiamate dirette (`s['invia']`) sono senza l'aiuto delle prove: qui si prova proprio la carta che manca o e vecchia */
test('C3 giro 14: senza il «visto» della carta NIENTE parte («non-confermato»)', async () => {
  const r = repo();
  try {
    r.g('commit', '-q', '--allow-empty', '-m', 'c1');
    const sha = r.g('rev-parse', 'HEAD');
    const e = await servizio(r)['invia']({ sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'non-confermato', breve(e));
    assert.equal(e.reason, 'push-not-confirmed', breve(e));
    assert.equal(ha(r.SUP, sha), false, 'il commit non e partito');
  } finally { r.via(); }
});

test('C3 giro 14: carta del computer vecchia (pushurl cambiato dopo la carta): niente parte, «cambiato»', async () => {
  const r = repo();
  try {
    const P = r.nudo('P');
    r.g('commit', '-q', '--allow-empty', '-m', 'c1');
    const sha = r.g('rev-parse', 'HEAD');
    const s = servizio(r);
    const carta = await s.sincronizzazione({ sessionId: 's' });
    const visto = { ramo: carta.ramo, remoto: 'origin', urlInvio: carta.indirizziVisti.origin, destinazione: carta.destinazione, commit: carta.commitVisto };
    r.g('remote', 'set-url', '--push', 'origin', P);
    const e = await s['invia']({ sessionId: 's', remoto: 'origin', visto });
    assert.equal(e.ok, false, breve(e));
    assert.ok(e.cambiato, breve(e));
    assert.equal(ha(P, sha), false);
    assert.equal(ha(r.SUP, sha), false);
    /* con la carta di adesso parte, e va dove la carta dice */
    const ora = await s.sincronizzazione({ sessionId: 's' });
    const ok = await s['invia']({ sessionId: 's', remoto: 'origin', visto: { ...visto, urlInvio: ora.indirizziVisti.origin } });
    assert.equal(ok.ok, true, breve(ok));
    assert.equal(ha(P, sha), true);
  } finally { r.via(); }
});

test('C3 giro 14: la carta mostra l indirizzo senza utente:parola', async () => {
  const r = repo();
  try {
    const finto = 'FINTOTOK' + 'EN123';
    r.g('remote', 'set-url', '--push', 'origin', `https://utente:${finto}@127.0.0.1:9/x.git`);
    const carta = await servizio(r).sincronizzazione({ sessionId: 's' });
    assert.equal(typeof carta.indirizziVisti?.origin, 'string', breve(carta));
    assert.doesNotMatch(carta.indirizziVisti.origin, new RegExp(finto, 'u'));
    assert.match(carta.indirizziVisti.origin, /127\.0\.0\.1/u);
  } finally { r.via(); }
});
