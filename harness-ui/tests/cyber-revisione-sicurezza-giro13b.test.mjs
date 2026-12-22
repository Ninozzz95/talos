// Giro 13 di A2 di TALOS Cyber (17/12/2026), pezzo 3 (B2 della verifica del giro 12, MEDIA) e B8b (BASSA):
// l'indirizzo che la carta dell'invio mostra e quello che il controllo dei segreti interroga devono essere quelli a cui git invia
// davvero (pushInsteadOf, insteadOf, pushurl multipli, pushRemote del ramo). Lo chiede a git (`remote get-url --push --all`), mai
// ricostruito a mano; se git non lo sa, l'invio non parte. Un remoto d'invio irraggiungibile si dice tale, non «segreto».
// Solo remoti NUDI locali in cartelle temporanee (TALOS_PROVA_TMP se data), nessuna rete; chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';

/* A2 giro 14 (C3): `invia` esige il `visto` della carta; qui la carta e letta subito prima, come la mostra la scheda */
const vistoOra = async (svc, sessionId, remoto) => { const s = await svc.sincronizzazione({ sessionId }); const nome = remoto ?? s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc, a) => svc.invia({ ...a, visto: a.visto ?? await vistoOra(svc, a.sessionId, a.remoto) });

const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');

function repo() {
  const radice = mkdtempSync(join(BASE, 'a2r13b-'));
  const base = join(radice, 'w');
  mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  /* un remoto nudo per nome (D, P, Q...), o solo il suo indirizzo se `crea` e falso (un indirizzo che non esiste) */
  const nudo = (nome, crea = true) => { const n = barre(join(radice, `${nome}.git`)); if (crea) execFileSync('git', ['init', '-q', '--bare', n]); return n; };
  let conta = 0;
  const commitPulito = () => { conta += 1; writeFileSync(join(base, 'a.js'), `const a = ${conta + 1};\n`); g('add', 'a.js'); g('commit', '-q', '-m', `c${conta}`); return g('rev-parse', 'HEAD').trim(); };
  const commitColSegreto = () => { writeFileSync(join(base, 'k.txt'), `chiave = ${K2}\n`); g('add', 'k.txt'); g('commit', '-q', '-m', 'k'); return g('rev-parse', 'HEAD').trim(); };
  return { base, g, nudo, commitPulito, commitColSegreto, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;
const ordinati = (l) => [...l].map(barre).sort();
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const breve = (e) => JSON.stringify(e).slice(0, 600);

/* dichiarato = arrivato: la carta (sincronizzazione) dice gli indirizzi, l'invio parte, i commit sono SOLO in quegli indirizzi */
async function dichiaratoEArrivato(r, nudi) {
  const s = servizio(r);
  const sha = r.commitPulito();
  const sinc = await s.sincronizzazione({ sessionId: 's' });
  const e = await inviaVisto(s, { sessionId: 's' });
  assert.equal(e.ok, true, breve(e));
  const arrivati = nudi.filter((n) => ha(n, sha));
  assert.ok(arrivati.length > 0, 'il commit e arrivato da qualche parte');
  assert.deepEqual(ordinati(sinc.urlsInvio), ordinati(arrivati), `dichiarati ${sinc.urlsInvio} arrivati ${arrivati}`);
  return sinc;
}

test('P3-a: pushInsteadOf devia l invio verso un secondo remoto, la carta lo dice e lo segnala', async () => {
  const r = repo();
  try {
    const A = r.nudo('A'); const B = r.nudo('B');
    r.g('remote', 'add', 'origin', A);
    r.g('config', `url.${B}.pushInsteadOf`, A);
    const sinc = await dichiaratoEArrivato(r, [A, B]);
    assert.deepEqual(ordinati(sinc.urlsInvio), [B]);
    assert.equal(sinc.invioAltrove, true, 'l indirizzo d invio non e quello mostrato per origin');
  } finally { r.via(); }
});

test('P3-b: due pushurl, git invia a TUTTI e la carta li mostra tutti', async () => {
  const r = repo();
  try {
    const A = r.nudo('A'); const B = r.nudo('B'); const C = r.nudo('C');
    r.g('remote', 'add', 'origin', A);
    r.g('remote', 'set-url', '--add', '--push', 'origin', B);
    r.g('remote', 'set-url', '--add', '--push', 'origin', C);
    const sinc = await dichiaratoEArrivato(r, [A, B, C]);
    assert.deepEqual(ordinati(sinc.urlsInvio), ordinati([B, C]));
    assert.equal(sinc.invioAltrove, true);
  } finally { r.via(); }
});

test('P3-c: pushRemote del ramo diverso dall upstream: la carta dice dove va davvero l invio', async () => {
  const r = repo();
  try {
    const A = r.nudo('A'); const B = r.nudo('B');
    r.g('remote', 'add', 'origin', A); r.g('push', '-q', '-u', 'origin', 'main');
    r.g('remote', 'add', 'altro', B);
    r.g('config', 'branch.main.pushRemote', 'altro');
    await dichiaratoEArrivato(r, [A, B]);
  } finally { r.via(); }
});

test('P3-d: insteadOf semplice: indirizzo finto riscritto verso un remoto vero, dichiarato quello vero', async () => {
  const r = repo();
  try {
    const X = r.nudo('X', false); const A = r.nudo('A');
    r.g('remote', 'add', 'origin', X);
    r.g('config', `url.${A}.insteadOf`, X);
    const sinc = await dichiaratoEArrivato(r, [A]);
    assert.deepEqual(ordinati(sinc.urlsInvio), [A]);
    assert.equal(sinc.invioAltrove, false, 'stesso indirizzo per recupero e invio: nessun avviso');
  } finally { r.via(); }
});

test('P3-e (B2): pushInsteadOf verso P e insteadOf P->Q: Q ha gia il segreto, P no: l invio verso P si ferma', async () => {
  const r = repo();
  try {
    const X = r.nudo('X', false); const P = r.nudo('P'); const Q = r.nudo('Q');
    const segreto = r.commitColSegreto();
    r.g('push', '-q', Q, `${segreto}:refs/heads/main`);
    r.g('remote', 'add', 'origin', X);
    r.g('config', `url.${P}.pushInsteadOf`, X);
    r.g('config', `url.${Q}.insteadOf`, P);
    const s = servizio(r);
    const sinc = await s.sincronizzazione({ sessionId: 's' });
    assert.deepEqual(ordinati(sinc.urlsInvio), [P], 'git invia a P');
    const e = await inviaVisto(s, { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(ha(P, segreto), false, 'il segreto non e arrivato in P');
  } finally { r.via(); }
});

/* un esecutore di git vero, per poter rompere SOLO la domanda dell'indirizzo */
const veroGit = (cartella, argomenti, timeoutMs, { ambiente = null } = {}) => {
  const x = spawnSync('git', argomenti, { cwd: cartella, encoding: 'utf8', env: { ...process.env, ...(ambiente ?? {}) }, maxBuffer: 256 * 1024 * 1024, timeout: timeoutMs });
  return { codice: x.status, stdout: x.stdout ?? '', stderr: x.stderr ?? '' };
};

test('P3-f: git non sa dare l indirizzo d invio: chiuso, ok:false e niente parte', async () => {
  const r = repo();
  try {
    const A = r.nudo('A');
    r.g('remote', 'add', 'origin', A);
    const sha = r.commitPulito();
    const s = servizio(r, { eseguiGitFn: (c, a, ...x) => (a.includes('get-url') ? { codice: 2, stdout: '', stderr: 'error: rotto' } : veroGit(c, a, ...x)) });
    const e = await inviaVisto(s, { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'indirizzo-ignoto', breve(e));
    assert.equal(ha(A, sha), false, 'niente e partito');
    const sinc = await s.sincronizzazione({ sessionId: 's' });
    assert.equal(sinc.indirizzoIgnoto, true, breve(sinc));
  } finally { r.via(); }
});

test('P3-g: programma d invio proprio del deposito (sshCommand, receivepack, credential.helper locali): la carta lo dice; il globale no', async () => {
  const r = repo();
  const globale = join(mkdtempSync(join(BASE, 'a2r13b-glob-')), 'gitconfig');
  const prima = process.env.GIT_CONFIG_GLOBAL;
  try {
    const A = r.nudo('A');
    r.g('remote', 'add', 'origin', A);
    writeFileSync(globale, '[core]\n\tsshCommand = ssh -o BatchMode=yes\n');
    process.env.GIT_CONFIG_GLOBAL = globale;
    const s = servizio(r);
    assert.deepEqual((await s.sincronizzazione({ sessionId: 's' })).programmaDInvio, [], 'il globale non conta');
    r.g('config', 'core.sshCommand', 'ssh -o BatchMode=yes');
    assert.deepEqual((await s.sincronizzazione({ sessionId: 's' })).programmaDInvio, ['core.sshcommand']);
    r.g('config', 'remote.origin.receivepack', 'git-receive-pack');
    r.g('config', 'credential.helper', 'store');
    assert.deepEqual([...(await s.sincronizzazione({ sessionId: 's' })).programmaDInvio].sort(), ['core.sshcommand', 'credential.helper', 'remote.origin.receivepack']);
  } finally {
    if (prima === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = prima;
    rmSync(join(globale, '..'), { recursive: true, force: true });
    r.via();
  }
});

test('B8b: un pushurl irraggiungibile e un segreto vecchio gia sul remoto: si dice «remoto irraggiungibile», non «segreto»', async () => {
  const r = repo();
  try {
    const A = r.nudo('A'); const U = r.nudo('U', false);
    const vecchio = r.commitColSegreto();
    r.g('remote', 'add', 'origin', A); r.g('push', '-q', '-u', 'origin', 'main');
    assert.equal(ha(A, vecchio), true);
    r.g('remote', 'set-url', '--add', '--push', 'origin', A);
    r.g('remote', 'set-url', '--add', '--push', 'origin', U);
    const sha = r.commitPulito();
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'remoto-irraggiungibile', breve(e));
    assert.equal(e.reason, 'remote-unreachable', breve(e));
    assert.equal(ha(A, sha), false, 'niente e partito');
  } finally { r.via(); }
});
