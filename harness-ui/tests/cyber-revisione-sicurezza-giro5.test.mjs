// Giro 5 di A2 di TALOS Cyber (16/12/2026): il «salva comunque» vale per i SEGRETI visti (non per il file), la storia mai vista
// si legge commit per commit, il gettone non si dà senza il gettone del server, lo scopritore che ignora il segnale non appende
// la scansione e un `usage` bugiardo non abbassa il conto. Solo chiavi finte di prova, repository temporanei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { controlliLocali, creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import * as S from '../src/kernel/scansione-profonda.mjs';

const K1 = 'AKIA' + '2E0A8F3B244C9986';
const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r5-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', 'a.js'); g('commit', '-q', '-m', 'base');
  return { base, g, via: () => rmSync(base, { recursive: true, force: true, maxRetries: 5 }) };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = (durante = () => {}) => creaRevisoreAlCommit({ chiediAlModello: async () => { durante(); return '{"findings":[]}'; } });
const inHead = (g, ago) => g('show', '--text', 'HEAD').includes(ago);
const preparato = async (s, extra = {}, rev = revisore()) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: rev, ...extra });
const gettone = (s, impronta) => s.gettoneDellaPersona({ sessionId: 's', impronta, origine: 'carta-interfaccia' });

test('giro 5 (H1): le impronte dei segreti, una per valore, mai il valore in chiaro; gli esempi ufficiali non ne hanno', () => {
  const impronte = new Set();
  const diff = `diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n@@ -0,0 +1,2 @@\n+const K = "${K1}"; const J = "${K2}";\n+const E = "${'AKIAIOSFODNN7' + 'EXAMPLE'}";\n`;
  const l = controlliLocali(diff, { messaggio: `token ${K2}`, impronte });
  assert.equal(l.filter((x) => x.regola === 'segreto').length, 2, 'una scoperta per la riga, una per il messaggio');
  const delFile = [...impronte].filter((k) => k.startsWith('a.js\u0000'));
  const delMessaggio = [...impronte].filter((k) => k.startsWith('\u0000'));
  assert.equal(delFile.length, 2, 'due segreti sulla stessa riga: due impronte');
  assert.equal(delMessaggio.length, 1);
  for (const k of impronte) { assert.equal(k.includes(K1) || k.includes(K2) || k.includes('EXAMPLE'), false); assert.match(k, /\u0000[0-9a-f]{64}$/u); }
  const senza = new Set();
  controlliLocali(diff.replace(K2, 'x'), { impronte: senza });
  assert.equal([...senza].filter((k) => k.startsWith('a.js\u0000')).length, 1);
});

test('giro 5 (H1): dopo il «salva comunque» un gancio che aggiunge un SECONDO segreto nello stesso file blocca e annulla', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), `const K = "${K1}";\n`); r.g('add', 'a.js');
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const e1 = await preparato(s);
    assert.equal(e1.bloccato, 'segreto');
    const t = await gettone(s, e1.impronta);
    assert.equal(t.ok, true);
    gancio(r.base, 'pre-commit', `echo 'const J = "${K2}";' >> a.js\ngit add a.js`);
    const e2 = await preparato(s, { salvaComunque: t.gettone });
    assert.equal(e2.ok, false, JSON.stringify(e2).slice(0, 300));
    assert.equal(e2.bloccato, 'segreto');
    assert.equal(inHead(r.g, K2), false, 'il segreto mai visto non resta nel ramo');
  } finally { r.via(); }
});

test('giro 5 (H1): il gancio che non tocca i segreti non toglie il «salva comunque»; quello che scrive un segreto nel messaggio sì', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), `const K = "${K1}";\n`); r.g('add', 'a.js');
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    gancio(r.base, 'pre-commit', "echo '// formattato' >> a.js\ngit add a.js");
    const e1 = await preparato(s);
    const t = await gettone(s, e1.impronta);
    const e2 = await preparato(s, { salvaComunque: t.gettone });
    assert.equal(e2.ok, true, JSON.stringify(e2).slice(0, 300));
    assert.equal(inHead(r.g, K1), true);
    writeFileSync(join(r.base, 'a.js'), `const K = "${K1}";\nconst L = "${K1}";\n`); r.g('add', 'a.js');
    rmSync(join(r.base, '.git', 'hooks', 'pre-commit'));
    gancio(r.base, 'commit-msg', `echo 'token ${K2}' >> "$1"`);
    const e3 = await preparato(s);
    const t3 = await gettone(s, e3.impronta);
    const e4 = await preparato(s, { salvaComunque: t3.gettone });
    assert.equal(e4.ok, false, JSON.stringify(e4).slice(0, 300));
    assert.equal(r.g('log', '-1', '--format=%B', 'HEAD').includes(K2), false);
  } finally { r.via(); }
});

test('giro 5 (S1): un segreto aggiunto e poi tolto nei commit arrivati durante la revisione blocca; quelli già sul remoto no', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 5;\n'); r.g('add', 'a.js');
    const s = creaServizioGit({ cartellaDiSessione: () => r.base });
    const storia = () => {
      const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: r.base, input: `const K = "${K1}";\n`, encoding: 'utf8' }).trim();
      const testa = r.g('rev-parse', 'HEAD').trim();
      const conZ = execFileSync('git', ['mktree'], { cwd: r.base, input: `${r.g('ls-tree', 'HEAD')}100644 blob ${blob}\tz.js\n`, encoding: 'utf8' }).trim();
      const c1 = r.g('commit-tree', conZ, '-p', testa, '-m', 'z+').trim();
      const c2 = r.g('commit-tree', `${testa}^{tree}`, '-p', c1, '-m', 'z-').trim();
      return c2;
    };
    const e = await preparato(s, {}, revisore(() => r.g('update-ref', 'refs/heads/main', storia())));
    assert.equal(e.ok, false, JSON.stringify(e).slice(0, 300));
    assert.equal(e.bloccato, 'segreto');
    assert.ok(e.revisioneSicurezza.scoperteLocali.some((x) => x.file === 'z.js' && typeof x.commit === 'string'));
    /* giro 6 (S1-02): «già sul remoto» = nella foto dei rami di un remoto configurato presa PRIMA della revisione */
    r.g('remote', 'add', 'origin', 'https://example.invalid/x.git');
    const c = storia(); r.g('update-ref', 'refs/remotes/origin/main', c);
    const e2 = await preparato(s, {}, revisore(() => { r.g('update-ref', 'refs/heads/main', c); }));
    assert.equal(e2.ok, true, 'la storia già uscita non si ferma qui: ' + JSON.stringify(e2).slice(0, 300));
    assert.notEqual(e2.revisioneSicurezza?.pulita, true);
  } finally { r.via(); }
});

test('giro 5 (O3/O4): in modo prove il gettone del «salva comunque» non si dà mai, né senza intestazioni né con un Origin finto', async () => {
  const r = repo();
  const app = createHttpApp({ staticHandler: async () => null, sessionRegistry: { cartellaDi: (id) => (id === 's1' ? r.base : null), chiediAllaSessione: async () => '{"findings":[]}' }, gitService: creaServizioGit({ cartellaDiSessione: (id) => (id === 's1' ? r.base : null) }), senzaGettone: 'prove', origineStrettaSenzaGettone: true });
  const srv = createServer(app); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/api/v1/sessions/s1/git/security-override`;
  try {
    const posta = (h) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ impronta: 'a'.repeat(64) }) }).then((x) => x.status);
    assert.equal(await posta({}), 403);
    assert.equal(await posta({ origin: url.replace(/\/api\/.*$/u, ''), 'sec-fetch-site': 'same-origin' }), 403);
  } finally { await new Promise((ok) => srv.close(ok)); r.via(); }
  const app2 = createHttpApp({ staticHandler: async () => null, sessionRegistry: { cartellaDi: () => null }, gitService: creaServizioGit({ cartellaDiSessione: () => null }), senzaGettone: 'prove' });
  const srv2 = createServer(app2); await new Promise((ok) => srv2.listen(0, '127.0.0.1', ok));
  try {
    const st = await fetch(`http://127.0.0.1:${srv2.address().port}/api/v1/sessions/s1/git/security-override`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ impronta: 'a'.repeat(64) }) }).then((x) => x.status);
    assert.equal(st, 403, 'anche le prove in processo senza origine stretta');
  } finally { await new Promise((ok) => srv2.close(ok)); }
});

const DIFF = 'diff --git a/q.js b/q.js\n--- a/q.js\n+++ b/q.js\n@@ -0,0 +1,2 @@\n+const id = req.query.id;\n+db.query("SELECT * FROM t WHERE id=" + id);\n';
const SCOPERTA = JSON.stringify({ findings: [{ file: 'q.js', riga: 2, cwe: 'CWE-89', gravita: 'alta', percorso_del_dato: 'req.query.id', prova_proposta: "id=1' OR '1'='1" }] });
const verif = (f) => [0, 1, 2].map((i) => ({ modello: `v${i}:m`, chiedi: f }));

test('giro 5 (J3): lo scopritore che ignora il segnale non tiene appesa la scansione, e c è un tempo massimo', async () => {
  const entro = (p, ms) => Promise.race([p.then((v) => ({ v })), new Promise((ok) => setTimeout(() => ok({ appeso: true }), ms).unref())]);
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 100);
  const t0 = Date.now();
  const a = await entro(S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: () => new Promise(() => {}) }], verificatori: verif(async () => '{}'), tettoToken: 50_000, tempoMs: 60_000, signal: ctl.signal }), 4000);
  assert.equal(a.appeso, undefined, 'torna dopo l annullo');
  assert.ok(Date.now() - t0 < 4000);
  assert.notEqual(a.v.stato, 'pulita');
  const b = await entro(S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: () => new Promise(() => {}) }], verificatori: verif(async () => '{}'), tettoToken: 50_000, tempoMs: 300 }), 4000);
  assert.equal(b.appeso, undefined, 'torna al tempo massimo anche senza segnale');
  assert.notEqual(b.v.stato, 'pulita');
});

test('giro 5 (J5): `usage` che dice 0 su un testo lungo conta almeno la stima del testo', async () => {
  const lungo = SCOPERTA + ' '.repeat(400_000);
  const e = await S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async () => ({ testo: lungo, usage: { completion_tokens: 0 } }) }], verificatori: verif(async () => '{"voto":"confermo"}'), tettoToken: 50_000, tempoMs: 2000 });
  assert.ok(e.token.usati >= 100_000, `usati=${e.token.usati}`);
  assert.match(String(e.fermata?.motivo), /^tetto/u);
});

test('giro 5 (A5, mutante M11): con un tetto sotto la riserva lo scopritore chiede il residuo, mai la riserva intera', async () => {
  const chiesti = [];
  const e = await S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async (d, o) => { chiesti.push(o.maxOutputTokens); return '{"findings":[]}'; } }], verificatori: verif(async () => '{"voto":"smentisco"}'), tettoToken: 1500, tempoMs: 2000 });
  assert.equal(chiesti.length, 1);
  assert.ok(chiesti[0] >= S.USCITA_MINIMA && chiesti[0] < S.RISERVA_SCOPRITORE && chiesti[0] < 1500, `chiesti=${chiesti[0]}`);
  assert.ok(e.token.usati <= 1500, `usati=${e.token.usati}`);
});
