// Giro 7 di A2 di TALOS Cyber (16/12/2026): un gancio che aggiunge piu file del tetto dell albero (2000) non fa entrare un segreto
// nei file non letti (N14, N6), il messaggio di un commit del gancio che non e HEAD si legge (N15), il ramo mosso conta i segreti
// dei commit arrivati e dice il vero (S1-06, N4). Solo chiavi finte di prova, repository temporanei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';

const K1 = 'AKIA' + '2E0A8F3B244C9986';
const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r7-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', 'a.js'); g('commit', '-q', '-m', 'base');
  return { base, g, via: () => rmSync(base, { recursive: true, force: true, maxRetries: 5 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = (durante = () => {}) => creaRevisoreAlCommit({ chiediAlModello: async () => { durante(); return '{"findings":[]}'; } });
const preparato = async (s, extra = {}, rev = revisore()) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: rev, ...extra });
const tuttaLaStoria = (r) => r.g('log', '-p', '--text', '--all', '--format=%B');
const MOLTI = 'mkdir -p m\ni=0\nwhile [ $i -le 2000 ]; do echo "x$i" > m/f$i.txt; i=$((i+1)); done';
// Circa 2000 file in un commit: su un computer pubblico lento git passa i 60 s di serie, e qui non si misura quel tetto.
const TEMPO_LARGO_MS = 300_000;

test('giro 7 (N14): un gancio pre-commit con piu di 2000 file e un segreto: il commit si annulla e l avviso dice «troppi file»', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
    const testa = r.g('rev-parse', 'HEAD').trim();
    writeFileSync(join(r.base, 'a.js'), 'const a = 7;\n'); r.g('add', 'a.js');
    gancio(r.base, 'pre-commit', `${MOLTI}\necho 'const J = "${K2}";' > m/zz.js\ngit add m`);
    const e = await preparato(s);
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.commitAnnullato, true);
    assert.equal(e.revisioneSicurezza.motivo, 'troppi-file');
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedTooManyFiles');
    assert.equal(e.revisioneSicurezza.avviso.params.tetto, 2000);
    assert.match(TESTI.it['server.securityReview.blockedTooManyFiles'], /troppi file/u);
    assert.match(TESTI.en['server.securityReview.blockedTooManyFiles'], /too many files/u);
    assert.equal(r.g('rev-parse', 'HEAD').trim(), testa, 'il ramo torna alla base');
    assert.ok(!r.g('log', '-p', '--text', 'main').includes(K2), 'il segreto non entra nel ramo');
  } finally { r.via(); }
});

test('giro 7 (N6): un commit del gancio post-commit con piu di 2000 file e un segreto, poi tutto tolto: blocca e torna alla base', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
    const testa = r.g('rev-parse', 'HEAD').trim();
    writeFileSync(join(r.base, 'a.js'), 'const a = 8;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\n${MOLTI}\necho 'const J = "${K2}";' > m/zz.js\ngit add m\ngit commit -q -m molti --no-verify\ngit rm -rq m\ngit commit -q -m via --no-verify`);
    const e = await preparato(s);
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedTooManyFiles');
    assert.equal(r.g('rev-parse', 'HEAD').trim(), testa);
  } finally { r.via(); }
});

test('giro 7 (N14): i 2001 file preparati dalla persona, senza ganci, restano un commit fatto con la revisione parziale', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base, timeoutScritturaMs: TEMPO_LARGO_MS });
    mkdirSync(join(r.base, 'm'));
    for (let i = 0; i <= 2000; i += 1) writeFileSync(join(r.base, 'm', `f${i}.txt`), `x${i}\n`);
    r.g('add', 'm');
    const e = await preparato(s);
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.pulita, false);
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.finalTreePartial');
    assert.match(TESTI.it['server.securityReview.finalTreePartial'], /troppi file/u);
    assert.match(TESTI.en['server.securityReview.finalTreePartial'], /too many files/u);
  } finally { r.via(); }
});

test('giro 7 (N15): il segreto nel messaggio di un commit del gancio che non e HEAD blocca e torna alla base', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const testa = r.g('rev-parse', 'HEAD').trim();
    writeFileSync(join(r.base, 'a.js'), 'const a = 9;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\ngit commit -q --allow-empty -m "k ${K2}" --no-verify\ngit commit -q --allow-empty -m pulito --no-verify`);
    const e = await preparato(s);
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
    assert.equal(r.g('rev-parse', 'HEAD').trim(), testa);
    assert.ok(!r.g('log', '--format=%B', 'main').includes(K2));
  } finally { r.via(); }
});

test('giro 7 (S1-06, N4): ramo mosso da un commit fuori da TALOS: l avviso conta i segreti arrivati e non promette un ricontrollo', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), 'const a = 6;\n'); r.g('add', 'a.js');
    const e = await preparato(s, {}, revisore(() => {
      writeFileSync(join(r.base, 'z.js'), `const K = "${K1}";\nconst J = "${K2}";\n`);
      const blob = execFileSync('git', ['hash-object', '-w', 'z.js'], { cwd: r.base, encoding: 'utf8' }).trim();
      const albero = execFileSync('git', ['mktree'], { cwd: r.base, input: `${r.g('ls-tree', 'HEAD')}100644 blob ${blob}\tz.js\n`, encoding: 'utf8' }).trim();
      r.g('update-ref', 'refs/heads/main', r.g('commit-tree', albero, '-p', 'HEAD', '-m', 'fuori').trim());
      rmSync(join(r.base, 'z.js'));
    }));
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedSecretMoved');
    assert.equal(e.revisioneSicurezza.avviso.params.segreti, 2, 'i due segreti del commit arrivato, non le righe della persona');
    const it = TESTI.it['server.securityReview.blockedSecretMovedMany'];
    const en = TESTI.en['server.securityReview.blockedSecretMovedMany'];
    assert.doesNotMatch(it, /push/u); assert.doesNotMatch(en, /push/u);
    assert.match(it, /pull o un merge/u); assert.match(en, /pull or a merge/u);
    assert.match(it, /non li ricontrolla/u); assert.match(en, /does not check them again/u);
  } finally { r.via(); }
});

test('giro 7 (S1-06, Y1): commit per percorsi col segreto della persona e il ramo mosso: resta l avviso di sempre, non «ramo cambiato»', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), `const a = "${K2}";\n`);
    const e = await s.commit({ sessionId: 's', percorsi: ['a.js'], messaggio: 'm', revisore: revisore(() => r.g('commit', '-q', '--allow-empty', '-m', 'fuori')) });
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedSecret');
  } finally { r.via(); }
});

test('giro 7 (H1-05, Y3): oltre 50 commit del gancio post-commit la revisione dice «parziale» per i commit dei ganci', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), 'const a = 10;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', '[ -n "$GU" ] && exit 0\nexport GU=1\ni=0\nwhile [ $i -lt 52 ]; do git commit -q --allow-empty -m "g$i" --no-verify; i=$((i+1)); done');
    const e = await preparato(s);
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.pulita, false);
    assert.ok(e.revisioneSicurezza.alberoFinale?.parziale?.some((x) => x.motivo === 'commit-dei-ganci'), JSON.stringify(e.revisioneSicurezza).slice(0, 300));
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.finalTreePartial');
  } finally { r.via(); }
});
