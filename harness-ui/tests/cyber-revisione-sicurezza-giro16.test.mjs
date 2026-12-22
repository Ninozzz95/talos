// Giro 16 di A2 di TALOS Cyber (17/12/2026): i mutanti N1 e N2 della verifica del giro 14 restavano vivi.
//   N1: `cat-file --batch` senza `--no-replace-objects`: un `git replace` di un BLOB mostra al controllo un file pulito,
//       il push manda il blob vero col segreto.
//   N2: `rev-list` senza i flag: `git replace --graft C base` salta il commit col segreto (C lo cancella dopo),
//       il push manda anche quel commit.
// Solo remoti NUDI locali in cartelle temporanee (TALOS_PROVA_TMP se data), nessuna rete; chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';

const vistoOra = async (svc, sessionId, remoto) => { const s = await svc.sincronizzazione({ sessionId }); const nome = remoto ?? s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc, a) => svc.invia({ ...a, visto: a.visto ?? await vistoOra(svc, a.sessionId, a.remoto) });

const K = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');

function repo() {
  const radice = mkdtempSync(join(BASE, 'a2r16-'));
  const base = join(radice, 'w');
  mkdirSync(base);
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const SUP = barre(join(radice, 'SUP.git'));
  execFileSync('git', ['init', '-q', '--bare', SUP]);
  g('remote', 'add', 'origin', SUP); g('push', '-q', '-u', 'origin', 'main');
  const commitColSegreto = () => { writeFileSync(join(base, 'k.txt'), `chiave = ${K}\n`); g('add', 'k.txt'); g('commit', '-q', '-m', 'k'); return g('rev-parse', 'HEAD'); };
  return { radice, base, g, SUP, commitColSegreto, via: () => rmSync(radice, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }) };
}
const ha = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', `${sha}^{commit}`]).status === 0;
const haOggetto = (nudo, sha) => spawnSync('git', ['--git-dir', nudo, 'cat-file', '-e', sha]).status === 0;
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
const breve = (e) => JSON.stringify(e).slice(0, 600);

test('N1 giro 16: il sostituto di un BLOB non nasconde il file col segreto (cat-file legge il blob vero)', async () => {
  const r = repo();
  try {
    const S = r.commitColSegreto();
    const blob = r.g('rev-parse', 'HEAD:k.txt');
    writeFileSync(join(r.radice, 'pulito.txt'), 'chiave = nessuna\n');
    const pulito = r.g('hash-object', '-w', join(r.radice, 'pulito.txt'));
    r.g('replace', blob, pulito);
    /* il sostituto c'e davvero: senza il flag git mostra il file pulito */
    assert.equal(r.g('cat-file', 'blob', blob), 'chiave = nessuna');
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(ha(r.SUP, S), false, 'il commit col segreto non e sul remoto');
    assert.equal(haOggetto(r.SUP, blob), false, 'il blob col segreto non e sul remoto');
  } finally { r.via(); }
});

test('N2 giro 16: un innesto (replace --graft) non salta il commit col segreto (rev-list legge i genitori veri)', async () => {
  const r = repo();
  try {
    const base = r.g('rev-parse', 'HEAD');
    const S = r.commitColSegreto();
    const blob = r.g('rev-parse', 'HEAD:k.txt');
    r.g('rm', '-q', 'k.txt'); r.g('commit', '-q', '-m', 'via k');
    const C = r.g('rev-parse', 'HEAD');
    r.g('replace', '--graft', C, base);
    /* l'innesto c'e davvero: senza il flag rev-list salta S */
    assert.equal(r.g('rev-list', C, `^${base}`), C);
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(ha(r.SUP, S), false, 'il commit col segreto non e sul remoto');
    assert.equal(ha(r.SUP, C), false, 'il commit sopra non e sul remoto');
    assert.equal(haOggetto(r.SUP, blob), false, 'il blob col segreto non e sul remoto');
  } finally { r.via(); }
});
