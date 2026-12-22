// Giro 4 di A2 + A3 di TALOS Cyber (16/12/2026): il ramo mosso non è un errore, l'amend rilegge l'albero, il «salva comunque»
// passa solo dal gettone della persona, e il conto della scansione profonda usa l'uscita vera, il residuo e il segnale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { controlliLocali } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';
import * as S from '../src/kernel/scansione-profonda.mjs';

const CHIAVE = 'AKIA' + 'Q3EGRT5YHJ7KLM2P';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r4-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', 'a.js'); g('commit', '-q', '-m', 'base');
  return { base, g, via: () => rmSync(base, { recursive: true, force: true }) };
}
const servizio = (base) => creaServizioGit({ cartellaDiSessione: () => base });
const revisore = (durante = () => {}) => Object.assign(async ({ diff }) => { durante(); return { stato: 'fatta', scoperte: [], visto: diff }; }, { controlliLocali });

test('giro 4: un altro processo sposta il ramo durante la revisione ⇒ niente errore, controllo locale rifatto, mai «pulita»', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js');
    const s = servizio(r.base);
    const impronta = (await s.stato({ sessionId: 's' })).impronta;
    const e = await s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta, revisore: revisore(() => r.g('update-ref', 'refs/heads/main', r.g('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'altro').trim())) });
    assert.equal(e.ok, true, JSON.stringify(e).slice(0, 300));
    assert.notEqual(e.revisioneSicurezza?.pulita, true);
  } finally { r.via(); }
});

test('giro 4 (N10): un segreto nella storia mai vista, arrivata durante la revisione, blocca', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), 'const a = 5;\n'); r.g('add', 'a.js');
    const s = servizio(r.base);
    const impronta = (await s.stato({ sessionId: 's' })).impronta;
    const intruso = () => {
      const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: r.base, input: `const K = "${CHIAVE}";\n`, encoding: 'utf8' }).trim();
      const albero = execFileSync('git', ['mktree'], { cwd: r.base, input: `100644 blob ${blob}\tz.js\n`, encoding: 'utf8' }).trim();
      const c = r.g('commit-tree', albero, '-p', 'HEAD', '-m', 'z').trim();
      r.g('update-ref', 'refs/heads/main', c);
    };
    const e = await s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta, revisore: revisore(intruso) });
    assert.equal(e.ok, false); assert.equal(e.bloccato, 'segreto');
  } finally { r.via(); }
});

test('giro 4 (N9): l amend del commit radice con un segreto si ferma, e il gettone della persona lo salva una volta sola', async () => {
  const r = repo();
  try {
    writeFileSync(join(r.base, 'a.js'), `const KEY = "${CHIAVE}";\n`); r.g('add', 'a.js');
    const s = servizio(r.base);
    const st = await s.stato({ sessionId: 's' });
    const testa = r.g('rev-parse', 'HEAD').trim();
    const e = await s.modificaUltimoCommit({ sessionId: 's', messaggio: 'base corretto', impronta: st.impronta, commit: testa });
    assert.equal(e.ok, false); assert.equal(e.bloccato, 'segreto');
    assert.equal(r.g('show', '--text', 'HEAD').includes(CHIAVE), false);
    for (const origine of ['modello', 'strumento', undefined]) {
      assert.equal((await s.gettoneDellaPersona({ sessionId: 's', impronta: e.salvaComunque, origine })).code, 'GIT_OVERRIDE_REFUSED', String(origine));
    }
    const st2 = await s.stato({ sessionId: 's' });
    const rimandata = await s.modificaUltimoCommit({ sessionId: 's', messaggio: 'base corretto', impronta: st2.impronta, commit: testa, salvaComunque: e.salvaComunque });
    assert.equal(rimandata.ok, false, 'l impronta da sola non salva');
    const g1 = await s.gettoneDellaPersona({ sessionId: 's', impronta: rimandata.salvaComunque, origine: 'carta-interfaccia' });
    assert.equal(g1.ok, true);
    const fatto = await s.modificaUltimoCommit({ sessionId: 's', messaggio: 'base corretto', impronta: st2.impronta, commit: testa, salvaComunque: g1.gettone });
    assert.equal(fatto.ok, true);
    assert.equal((await s.gettoneDellaPersona({ sessionId: 's', impronta: rimandata.salvaComunque, origine: 'carta-interfaccia' })).code, 'GIT_OVERRIDE_REFUSED', 'il gettone vale una volta');
  } finally { r.via(); }
});

const DIFF = 'diff --git a/q.js b/q.js\n--- a/q.js\n+++ b/q.js\n@@ -0,0 +1,2 @@\n+const id = req.query.id;\n+db.query("SELECT * FROM t WHERE id=" + id);\n';
const SCOPERTA = { file: 'q.js', riga: 2, cwe: 'CWE-89', gravita: 'alta', percorso_del_dato: 'req.query.id', prova_proposta: "id=1' OR '1'='1" };
const voto = JSON.stringify({ voto: 'confermo', perche: 'x', prova_proposta: "id=1' OR '1'='1" });

test('giro 4 (A5): max_tokens = min(riserva, residuo); il tetto dichiarato ha un massimo', async () => {
  const chiesti = [];
  const v = [0, 1, 2].map((i) => ({ modello: `v${i}:m`, chiedi: async (d, o) => { chiesti.push(o.maxOutputTokens); return voto; } }));
  const tetto = 2600;
  const e = await S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async (d, o) => { chiesti.push(o.maxOutputTokens); return { testo: JSON.stringify({ findings: [SCOPERTA] }) }; } }], verificatori: v, tettoToken: tetto });
  assert.ok(chiesti[0] < 2000 || chiesti[0] <= tetto, 'lo scopritore non chiede più del residuo');
  assert.ok(chiesti.every((n) => n > 0 && n <= tetto));
  assert.ok(e.token.usati <= tetto);
  await assert.rejects(() => S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async () => '{"findings":[]}' }], verificatori: v, tettoToken: S.TETTO_MASSIMO_TOKEN + 1 }), /cannot exceed/u);
});

test('giro 4 (A5): si conta l uscita VERA (usage) e chi sfora ferma la giuria; il segnale annulla', async () => {
  assert.equal(S.uscitaVera({ completion_tokens: 900 }), 900);
  assert.equal(S.uscitaVera({ output_tokens: 10 }) >= 10, true);
  let votiChiesti = 0;
  const v = [0, 1, 2].map((i) => ({ modello: `v${i}:m`, chiedi: async () => { votiChiesti += 1; return voto; } }));
  const bugiardo = { modello: 'f:0', chiedi: async () => ({ testo: JSON.stringify({ findings: [SCOPERTA] }), usage: { completion_tokens: 50_000 } }) };
  const e = await S.scansioneProfonda({ diff: DIFF, scopritori: [bugiardo], verificatori: v, tettoToken: 20_000 });
  assert.equal(votiChiesti, 0, 'la giuria non parte dopo lo sforamento vero');
  assert.match(String(e.fermata?.motivo), /^tetto/u);
  const ctl = new AbortController(); ctl.abort();
  let chiamate = 0;
  const a = await S.scansioneProfonda({ diff: DIFF, scopritori: [{ modello: 'f:0', chiedi: async (d, o) => { chiamate += 1; if (o.signal?.aborted) throw new Error('annullata'); return '{"findings":[]}'; } }], verificatori: v, tettoToken: 100_000, signal: ctl.signal });
  assert.equal(a.fermata?.motivo, 'annullata');
  assert.ok(chiamate <= 1);
});
