// Giro 6 di A2 di TALOS Cyber (16/12/2026): i rami remoti valgono come «già usciti» solo se erano nella foto presa PRIMA della
// revisione (S1-02), chi sfora il tetto ferma subito la giuria (J3-05), i commit fatti da un gancio post-commit si leggono uno per
// uno (H1-05), e l'interfaccia dice i limiti (L-01, L-02). Solo chiavi finte di prova, repository temporanei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import * as S from '../src/kernel/scansione-profonda.mjs';
import { TESTI } from '../frontend/src/i18n/testi/index.js';

const K1 = 'AKIA' + '2E0A8F3B244C9986';
const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r6-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', 'a.js'); g('commit', '-q', '-m', 'base');
  return { base, g, via: () => rmSync(base, { recursive: true, force: true, maxRetries: 5 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = (durante = () => {}) => creaRevisoreAlCommit({ chiediAlModello: async () => { durante(); return '{"findings":[]}'; } });
const preparato = async (s, extra = {}, rev = revisore()) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: rev, ...extra });
/* due commit sopra HEAD: il primo aggiunge z.js col segreto, il secondo lo toglie; torna [con il segreto, senza] */
const storia = (r) => {
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: r.base, input: `const K = "${K1}";\n`, encoding: 'utf8' }).trim();
  const testa = r.g('rev-parse', 'HEAD').trim();
  const conZ = execFileSync('git', ['mktree'], { cwd: r.base, input: `${r.g('ls-tree', 'HEAD')}100644 blob ${blob}\tz.js\n`, encoding: 'utf8' }).trim();
  const c1 = r.g('commit-tree', conZ, '-p', testa, '-m', 'z+').trim();
  return [c1, r.g('commit-tree', `${testa}^{tree}`, '-p', c1, '-m', 'z-').trim()];
};

test('giro 6 (S1-02): un ramo remoto creato DURANTE la revisione non nasconde il commit col segreto, nemmeno di un remoto vero', async () => {
  const r = repo();
  try {
    r.g('remote', 'add', 'origin', 'https://example.invalid/x.git');
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    for (const finto of ['refs/remotes/finto/nascondi', 'refs/remotes/origin/nascondi']) {
      writeFileSync(join(r.base, 'a.js'), `const a = ${finto.length};\n`); r.g('add', 'a.js');
      const e = await preparato(s, {}, revisore(() => { const [c1, c2] = storia(r); r.g('update-ref', finto, c1); r.g('update-ref', 'refs/heads/main', c2); }));
      assert.equal(e.ok, false, `${finto}: ${JSON.stringify(e).slice(0, 300)}`);
      assert.equal(e.bloccato, 'segreto');
      assert.ok(e.revisioneSicurezza.scoperteLocali.some((x) => x.file === 'z.js' && typeof x.commit === 'string'));
      r.g('update-ref', '-d', finto);
    }
  } finally { r.via(); }
});

test('giro 6 (S1-02): un ramo sotto refs/remotes/ di un remoto NON configurato non conta come «già uscito», anche se c era prima', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), 'const a = 5;\n'); r.g('add', 'a.js');
    const [c1, c2] = storia(r);
    r.g('update-ref', 'refs/remotes/finto/prima', c1);
    const e = await preparato(s, {}, revisore(() => r.g('update-ref', 'refs/heads/main', c2)));
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
  } finally { r.via(); }
});

test('giro 6 (H1-05): un gancio post-commit che aggiunge un segreto e lo toglie in due commit blocca e torna alla base', async () => {
  const r = repo();
  try {
    const base = r.g('rev-parse', 'HEAD').trim();
    writeFileSync(join(r.base, 'a.js'), 'const a = 7;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\necho 'const J = "${K2}";' > z.js\ngit add z.js\ngit commit -q -m z+ --no-verify\ngit rm -q z.js\ngit commit -q -m z- --no-verify`);
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const e = await preparato(s);
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
    assert.equal(e.commitAnnullato, true);
    assert.equal(r.g('rev-parse', 'HEAD').trim(), base, 'il ramo torna alla base, non al commit col segreto');
    assert.equal(r.g('log', '-p', '--text', 'main').includes(K2), false);
  } finally { r.via(); }
});

test('giro 6 (H1-05): un gancio post-commit che fa un commit senza segreti non blocca, e l esito non è «pulito» per sbaglio', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 8;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\necho 'const b = 1;' > b.js\ngit add b.js\ngit commit -q -m b --no-verify`);
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const e = await preparato(s);
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.notEqual(e.revisioneSicurezza?.pulita, true);
  } finally { r.via(); }
});

test('giro 6 (J3-05): chi sfora il tetto ferma SUBITO i compagni di giuria che ignorano il segnale, senza aspettare tempoMs', async () => {
  const DIFF = 'diff --git a/q.js b/q.js\n--- a/q.js\n+++ b/q.js\n@@ -0,0 +1,2 @@\n+const id = req.query.id;\n+db.query("SELECT * FROM t WHERE id=" + id);\n';
  const scoperta = JSON.stringify({ findings: [{ file: 'q.js', riga: 2, cwe: 'CWE-89', gravita: 'alta', percorso_del_dato: 'req.query.id -> db.query', prova_proposta: "id=1 OR 1=1" }] });
  let k = 0;
  const verificatori = [0, 1, 2].map((i) => ({ modello: `v${i}:m`, chiedi: async () => { k += 1; if (k === 1) return { testo: '{"verdict":"confirmed"}', usage: { completion_tokens: 10_000_000 } }; return new Promise(() => {}); } }));
  const t0 = Date.now();
  const v = await Promise.race([
    S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async () => scoperta }], verificatori, tettoToken: 50_000, tempoMs: 60_000 }),
    new Promise((ok) => setTimeout(() => ok({ appeso: true }), 5000).unref()),
  ]);
  assert.equal(v.appeso, undefined, 'torna senza aspettare il tempo massimo di 60 s');
  assert.ok(Date.now() - t0 < 5000);
  assert.equal(v.fermata?.motivo, 'tetto-superato');
  assert.notEqual(v.stato, 'pulita');
});

test('giro 6 (L-01, L-02): l esito della revisione dice che sono controllati solo i commit di TALOS e non l invio, in due lingue', () => {
  assert.match(TESTI.it['github.commit.reviewScope'], /solo i commit fatti da TALOS/u);
  assert.match(TESTI.it['github.commit.reviewScope'], /push/u);
  assert.match(TESTI.en['github.commit.reviewScope'], /only the commits made by TALOS/u);
  assert.match(TESTI.en['github.commit.reviewScope'], /push/u);
  /* 0.2.10: dice anche dove vanno le modifiche. Il revisore chiede al modello della chat (http-app.mjs, `revisoreSicurezza`) */
  assert.match(TESTI.it['github.commit.reviewScope'], /inviate al modello scelto nella chat.*stesso dispositivo di TALOS, restano lì/u);
  assert.match(TESTI.en['github.commit.reviewScope'], /sent to the model chosen in the chat.*same device as TALOS, they stay there/u);
  const scheda = readFileSync(new URL('../frontend/src/components/scheda-github.js', import.meta.url), 'utf8');
  assert.match(scheda, /if \(frase\) avvisa\(frase, t\("github\.commit\.reviewScope"\)\);/u);
});

test('giro 6 (S1-06): un push fatto durante la revisione blocca, l avviso dice di riprovare (it, en) e il secondo tentativo passa', async () => {
  const r = repo();
  const bare = mkdtempSync(join(tmpdir(), 'talos-a2r6-bare-'));
  try {
    execFileSync('git', ['init', '-q', '--bare', bare]);
    r.g('remote', 'add', 'origin', bare);
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), 'const a = 6;\n'); r.g('add', 'a.js');
    const e = await preparato(s, {}, revisore(() => {
      const [, c2] = storia(r);
      r.g('update-ref', 'refs/heads/main', c2); r.g('push', '-q', 'origin', 'HEAD:refs/heads/main'); r.g('fetch', '-q', 'origin');
    }));
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedSecretMoved');
    assert.match(TESTI.it['server.securityReview.blockedSecretMovedMany'], /fuori da TALOS.*se riprovi il commit, TALOS non li ricontrolla/u);
    assert.match(TESTI.en['server.securityReview.blockedSecretMovedMany'], /outside TALOS.*if you try the commit again, TALOS does not check them again/u);
    const di = await preparato(s);
    assert.equal(di.ok, true, `il secondo tentativo passa: ${JSON.stringify(di).slice(0, 300)}`);
  } finally { r.via(); rmSync(bare, { recursive: true, force: true, maxRetries: 5 }); }
});

test('giro 6 (S1-06): se il segreto sta nelle righe della persona, resta l avviso di sempre anche col ramo mosso', async () => {
  const r = repo();
  try {
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    writeFileSync(join(r.base, 'a.js'), `const a = "${K2}";\n`); r.g('add', 'a.js');
    const e = await preparato(s, {}, revisore(() => { const [, c2] = storia(r); r.g('update-ref', 'refs/heads/main', c2); }));
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.revisioneSicurezza.avviso.chiave, 'server.securityReview.blockedSecret');
  } finally { r.via(); }
});

test('giro 6 (H1-05): col «salva comunque» il segreto approvato resta approvato anche se un gancio post-commit fa un altro commit', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), `const K = "${K1}";\n`); r.g('add', 'a.js');
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const e1 = await preparato(s);
    assert.equal(e1.bloccato, 'segreto');
    const t = await s.gettoneDellaPersona({ sessionId: 's', impronta: e1.impronta, origine: 'carta-interfaccia' });
    assert.equal(t.ok, true);
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\necho 'const b = 1;' > b.js\ngit add b.js\ngit commit -q -m b --no-verify`);
    const e2 = await preparato(s, { salvaComunque: t.gettone });
    assert.equal(e2.ok, true, JSON.stringify(e2).slice(0, 300));
    assert.equal(r.g('show', 'HEAD^:a.js').includes(K1), true, 'il commit approvato resta');
  } finally { r.via(); }
});

test('giro 6 (H1-05): un commit del gancio che non si legge (albero mancante) lascia la revisione parziale', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 9;\n'); r.g('add', 'a.js');
    gancio(r.base, 'post-commit', `[ -n "$GU" ] && exit 0\nexport GU=1\nP=$(git rev-parse HEAD)\nC1=$(printf 'tree 1111111111111111111111111111111111111111\\nparent %s\\nauthor t <t@t> 0 +0000\\ncommitter t <t@t> 0 +0000\\n\\nrotto\\n' "$P" | git hash-object -t commit -w --stdin --literally)\nC2=$(git commit-tree "$P^{tree}" -p "$C1" -m ok)\ngit update-ref refs/heads/main "$C2"`);
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const e = await preparato(s);
    assert.equal(r.g('cat-file', '-t', 'HEAD^').trim(), 'commit', 'il gancio ha fatto i suoi commit');
    const testo = JSON.stringify(e);
    assert.match(testo, /commit-dei-ganci/u, testo.slice(0, 600));
    assert.notEqual(e.revisioneSicurezza?.pulita, true);
  } finally { r.via(); }
});
