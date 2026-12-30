// Giro 13 di A2 di TALOS Cyber (17/12/2026), i reperti della verifica del giro 12 (ROSSA):
// pezzo 1 (H9a-f): un segreto in una riga «parent/tree/object <segreto>» dopo committer, o in una riga di continuazione, passava.
//   Regola: dell'oggetto si salta SOLO la riga che combacia per intero con ^(tree|parent|object) <hash>$; il resto si legge.
// Solo repository finti in cartelle temporanee, remoti bare locali, chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaRevisoreAlCommit } from '../src/kernel/revisione-sicurezza.mjs';
import { creaServizioGit } from '../src/git-service.mjs';

/* A2 giro 14 (C3): `invia` esige il `visto` della carta; qui la carta e letta subito prima, come la mostra la scheda */
const vistoOra = async (svc, sessionId, remoto) => { const s = await svc.sincronizzazione({ sessionId }); const nome = remoto ?? s.riferimento?.remoto ?? s.remotoPerInvio; return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null }; };
const inviaVisto = async (svc, a) => svc.invia({ ...a, visto: a.visto ?? await vistoOra(svc, a.sessionId, a.remoto) });

const K2 = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
function repo() {
  const base = mkdtempSync(join(tmpdir(), 'talos-a2r13-'));
  const g = (...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  const gi = (input, ...a) => execFileSync('git', a, { cwd: base, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false'); g('config', 'core.autocrlf', 'false');
  writeFileSync(join(base, 'a.js'), 'const a = 1;\n'); g('add', '-A'); g('commit', '-q', '-m', 'base');
  const nudi = [];
  const nudo = () => { const n = mkdtempSync(join(tmpdir(), 'talos-a2r13-nudo-')); nudi.push(n); execFileSync('git', ['init', '-q', '--bare', n]); return n.replace(/\\/gu, '/'); };
  const conOrigin = () => { const n = nudo(); g('remote', 'add', 'origin', n); g('push', '-q', '-u', 'origin', 'main'); return n; };
  /* un oggetto scritto a mano: prima senza --literally (fsck), se git lo rifiuta con --literally */
  const oggetto = (tipo, testo) => { try { return gi(testo, 'hash-object', '-t', tipo, '-w', '--stdin').trim(); } catch { return gi(testo, 'hash-object', '-t', tipo, '-w', '--literally', '--stdin').trim(); } };
  return { base, g, gi, nudo, conOrigin, oggetto, testa: g('rev-parse', 'HEAD').trim(), via: () => { for (const x of [base, ...nudi]) rmSync(x, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } };
}
const gancio = (base, nome, corpo) => { mkdirSync(join(base, '.git', 'hooks'), { recursive: true }); writeFileSync(join(base, '.git', 'hooks', nome), `#!/bin/sh\n${corpo}\n`); };
const revisore = () => creaRevisoreAlCommit({ chiediAlModello: async () => '{"findings":[]}' });
const servizio = (r, o = {}) => creaServizioGit({ cartellaDiSessione: () => r.base, ...o });
// Under load 320 commits can take longer than the 120 s product cap; these two tests check the reading, not the cap (tested below).
const SENZA_FRETTA = { tempoControlloInvioMs: 30 * 60_000 };
const preparato = async (s) => s.commitPreparato({ sessionId: 's', messaggio: 'm', impronta: (await s.stato({ sessionId: 's' })).impronta, revisore: revisore() });
const tocca = (r) => { writeFileSync(join(r.base, 'a.js'), 'const a = 2;\n'); r.g('add', 'a.js'); };
const breve = (e) => JSON.stringify(e).slice(0, 500);
const nelRemoto = (nudo) => { try { return execFileSync('git', ['--git-dir', nudo, 'cat-file', '--batch-all-objects', '--batch'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).includes(K2); } catch { return false; } };
const refsColSegreto = (r) => r.g('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean).filter((x) => r.g('rev-list', x).split('\n').filter(Boolean).some((c) => r.g('cat-file', 'commit', c).includes(K2)));

/* il testo di un commit sopra la testa, con righe in piu dopo committer (o al posto della riga vuota) */
const commitCon = (r, { extra = '', vuota = true, messaggio = 'msg\n' } = {}) => {
  const albero = r.g('rev-parse', 'HEAD^{tree}').trim();
  return `tree ${albero}\nparent ${r.g('rev-parse', 'HEAD').trim()}\nauthor T <t@e.invalid> 1700000000 +0000\ncommitter T <t@e.invalid> 1700000000 +0000\n${extra}${vuota ? '\n' : ''}${messaggio}`;
};
const metti = (r, sha) => r.g('update-ref', 'refs/heads/main', sha);

/* byte finti ma stabili (sha512 a catena) in base64 a righe, come le firme vere */
const byteFinti = (seme, n) => { const pezzi = []; let h = Buffer.from(seme); while (Buffer.concat(pezzi).length < n) { h = createHash('sha512').update(h).digest(); pezzi.push(h); } return Buffer.concat(pezzi).subarray(0, n); };
const righe = (b64, l) => b64.match(new RegExp(`.{1,${l}}`, 'gu'));
const firmaPgp = (seme) => {
  const b = byteFinti(seme, 566);
  const crc = createHash('sha256').update(b).digest().subarray(0, 3).toString('base64');
  return ['-----BEGIN PGP SIGNATURE-----', '', ...righe(b.toString('base64'), 64), `=${crc}`, '-----END PGP SIGNATURE-----'];
};
const firmaSsh = (seme) => ['-----BEGIN SSH SIGNATURE-----', ...righe(Buffer.concat([Buffer.from('SSHSIG\u0000\u0000\u0000\u0001'), byteFinti(seme, 300)]).toString('base64'), 70), '-----END SSH SIGNATURE-----'];
const intestazioneLunga = (nome, corpo) => `${nome} ${corpo[0]}\n${corpo.slice(1).map((x) => ` ${x}`).join('\n')}\n`;

const CASI_H9 = [
  ['H9a', 'parent col segreto dopo committer', { extra: `parent ${K2}\n` }],
  ['H9b', 'tree col segreto dopo committer', { extra: `tree ${K2}\n` }],
  ['H9c', 'object col segreto in un commit', { extra: `object ${K2}\n` }],
  ['H9d', 'riga di continuazione col segreto dopo parent', { extra: `parent ${'a'.repeat(40)}\n ${K2}\n` }],
  ['H9e', 'senza riga vuota, «parent <segreto>» in fondo', { extra: `parent ${K2}\n`, vuota: false, messaggio: '' }],
  ['H9g', 'parent con un hash lungo giusto seguito dal segreto', { extra: `parent ${'b'.repeat(40)} ${K2}\n` }],
];
for (const [nome, descrizione, forma] of CASI_H9) {
  test(`giro 13 (${nome}): invio di un commit con ${descrizione}: ok:false motivo segreto, il remoto resta pulito`, async () => {
    const r = repo();
    try {
      const nudo = r.conOrigin();
      metti(r, r.oggetto('commit', commitCon(r, forma)));
      const e = await inviaVisto(servizio(r), { sessionId: 's' });
      assert.equal(e.ok, false, breve(e));
      assert.equal(e.motivo, 'segreto', breve(e));
      assert.equal(nelRemoto(nudo), false, breve(e));
    } finally { r.via(); }
  });
}

for (const [nome, riga] of [['parent', `parent ${K2}`], ['tree', `tree ${K2}`], ['continuazione', ` ${K2}`]]) {
  test(`giro 13 (H9f ${nome}): il post-commit riscrive main con «${nome}» col segreto dopo committer: mai ok, nessun ref col segreto`, async () => {
    const r = repo();
    try {
      tocca(r);
      writeFileSync(join(r.base, '.git', 'riga.txt'), `${riga}\n`);
      gancio(r.base, 'post-commit', 'c=$(git cat-file commit HEAD | awk \'{print} /^committer /{while((getline l < ".git/riga.txt")>0) print l}\' > .git/c.txt; git hash-object -t commit -w .git/c.txt 2>/dev/null || git hash-object -t commit -w --literally .git/c.txt) && git update-ref refs/heads/main $c');
      const e = await preparato(servizio(r));
      assert.notEqual(e.ok, true, breve(e));
      assert.deepEqual(refsColSegreto(r), [], breve(e));
    } finally { r.via(); }
  });
}

test('giro 13 (falsi positivi): fusione firmata PGP con mergetag firmato SSH, encoding e hash SHA-256: l invio parte', async () => {
  const r = repo();
  try {
    const nudo = r.conOrigin();
    const p = r.g('rev-parse', 'HEAD').trim();
    const t = r.g('rev-parse', 'HEAD^{tree}').trim();
    const altro = r.oggetto('commit', `tree ${t}\nparent ${p}\nauthor T <t@e.invalid> 1700000001 +0000\ncommitter T <t@e.invalid> 1700000001 +0000\n\nlato\n`);
    const tag = `object ${altro}\ntype commit\ntag v1\ntagger T <t@e.invalid> 1700000002 +0000\n\nrel\n${firmaSsh('tag').join('\n')}\n`;
    const testo = `tree ${t}\nparent ${p}\nparent ${altro}\nauthor T <t@e.invalid> 1700000003 +0000\ncommitter T <t@e.invalid> 1700000003 +0000\nencoding ISO-8859-1\n`
      + intestazioneLunga('mergetag', tag.replace(/\n$/u, '').split('\n'))
      + intestazioneLunga('gpgsig', firmaPgp('fusione'))
      + intestazioneLunga('gpgsig-sha256', firmaSsh('fusione-256'))
      + `\nMerge v1\n\n${firmaPgp('corpo').join('\n')}\n`;
    metti(r, r.oggetto('commit', testo));
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, true, breve(e));
    assert.equal(nelRemoto(nudo), false);
  } finally { r.via(); }
});

// pezzo 2 (H19, H20): con piu di 2000 file o piu di 300 commit il controllo prima dell invio si fermava, rendeva parziale:true
// ma ok:true, e il segreto usciva. Regola: si legge tutto entro un tetto di TEMPO; se non ha letto tutto, l invio non parte.
/* un commit con n file sopra la testa, scritto con fast-import (veloce anche con migliaia di file) */
const commitConFile = (r, n, ultimo) => {
  const p = r.g('rev-parse', 'HEAD').trim();
  let s = `commit refs/heads/main\ncommitter T <t@e.invalid> 1700000000 +0000\ndata 5\nmolti\nfrom ${p}\n`;
  for (let i = 0; i < n; i += 1) { const t = i === n - 1 ? ultimo : `export const v${i} = ${i};\n`; s += `M 100644 inline f/f${String(i).padStart(5, '0')}.js\ndata ${Buffer.byteLength(t)}\n${t}`; }
  r.gi(s, 'fast-import', '--quiet', '--force');
};
/* n commit in fila sopra la testa: il segreto entra al commit «dentro» ed esce al successivo */
const commitInFila = (r, n, dentro) => {
  const p = r.g('rev-parse', 'HEAD').trim();
  let s = '';
  for (let i = 0; i < n; i += 1) {
    const t = i === dentro ? `const J = "${K2}";\n` : `export const v = ${i};\n`;
    s += `commit refs/heads/main\ncommitter T <t@e.invalid> ${1700000000 + i} +0000\ndata 2\nc\n${i === 0 ? `from ${p}\n` : ''}M 100644 inline k.js\ndata ${Buffer.byteLength(t)}\n${t}`;
  }
  r.gi(s, 'fast-import', '--quiet', '--force');
};

test('giro 13 (H19): un commit da 2101 file col segreto nell ultimo: letto tutto, ok:false motivo segreto, il remoto resta pulito', async () => {
  const r = repo();
  try {
    const nudo = r.conOrigin();
    commitConFile(r, 2101, `const J = "${K2}";\n`);
    const e = await inviaVisto(servizio(r), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(e.reason, 'secret', breve(e));
    assert.equal(e.params.file, 'f/f02100.js', breve(e));
    assert.equal(nelRemoto(nudo), false, breve(e));
  } finally { r.via(); }
});

test('giro 13 (H20, V3, V7): 320 commit nuovi, segreto aggiunto al quinto e tolto al sesto: letti tutti, ok:false, remoto pulito', async () => {
  const r = repo();
  try {
    const nudo = r.conOrigin();
    commitInFila(r, 320, 4);
    const e = await inviaVisto(servizio(r, SENZA_FRETTA), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'segreto', breve(e));
    assert.equal(nelRemoto(nudo), false, breve(e));
  } finally { r.via(); }
});

test('giro 13 (H20 pulito): 320 commit nuovi puliti: letti 320 su 320, controllo completo, l invio parte', async () => {
  const r = repo();
  try {
    r.conOrigin();
    commitInFila(r, 320, -1);
    const e = await inviaVisto(servizio(r, SENZA_FRETTA), { sessionId: 's' });
    assert.equal(e.ok, true, breve(e));
    assert.deepEqual(e.controlloSegreti, { letti: 320, totale: 320, parziale: false, incompleto: false }, breve(e));
  } finally { r.via(); }
});

test('giro 13 (fallire chiuso): il tempo del controllo finisce prima di leggere: ok:false controllo-incompleto coi numeri, niente parte', async () => {
  const r = repo();
  try {
    const nudo = r.conOrigin();
    const prima = execFileSync('git', ['--git-dir', nudo, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
    commitInFila(r, 3, -1);
    const e = await inviaVisto(servizio(r, { tempoControlloInvioMs: 0 }), { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.code, 'GIT_PUSH_REJECTED', breve(e));
    assert.equal(e.motivo, 'controllo-incompleto', breve(e));
    assert.equal(e.reason, 'check-incomplete', breve(e));
    assert.deepEqual(e.params, { letti: 0, totale: 3 }, breve(e));
    assert.match(e.erroreAvvio, /checked: 0, total: 3/u);
    assert.equal(execFileSync('git', ['--git-dir', nudo, 'rev-parse', 'main'], { encoding: 'utf8' }).trim(), prima, 'il remoto non si e mosso');
  } finally { r.via(); }
});

test('giro 13 (UI): le frasi dei blocchi prima dell invio stanno nel dizionario, inglese uguale al server, e anche in italiano', async () => {
  const { default: testi } = await import('../frontend/src/i18n/testi/errori.js');
  const { interpola } = await import('../frontend/src/components/lingua.js');
  const r = repo();
  try {
    r.conOrigin();
    commitInFila(r, 2, -1);
    const e = await inviaVisto(servizio(r, { tempoControlloInvioMs: 0 }), { sessionId: 's' });
    assert.equal(interpola(testi.en['GIT_PUSH_REJECTED.check_incomplete'], e.params), e.erroreAvvio);
    assert.match(testi.it['GIT_PUSH_REJECTED.check_incomplete'], /Non inviato.*terminale/u);
    for (const k of ['secret', 'secret_in_commit']) assert.ok(testi.it[`GIT_PUSH_REJECTED.${k}`] && testi.en[`GIT_PUSH_REJECTED.${k}`], k);
  } finally { r.via(); }
});

test('giro 13 (UI, server): il rifiuto controllo-incompleto arriva alla persona con la sua frase, non con la copia neutra del codice', async () => {
  const { toPublicProblem } = await import('../src/public-problem.mjs');
  const r = repo();
  try {
    r.conOrigin();
    commitInFila(r, 2, -1);
    const e = await inviaVisto(servizio(r, { tempoControlloInvioMs: 0 }), { sessionId: 's' });
    const errore = Object.assign(new Error(e.erroreAvvio), { code: e.code, reason: e.reason, params: e.params });
    const p = toPublicProblem(errore, { messaggioDelCodice: 'The remote did not accept the push', statoDelCodice: 502 });
    assert.equal(p.explanation, e.erroreAvvio, JSON.stringify(p));
    assert.deepEqual(p.params, { letti: 0, totale: 2 }, JSON.stringify(p));
  } finally { r.via(); }
});

test('giro 13 (fallire chiuso): il tempo finisce a meta di un commit, dentro i suoi file: ok:false controllo-incompleto, letti 0 su 1', async () => {
  const r = repo();
  try {
    const nudo = r.conOrigin();
    const prima = execFileSync('git', ['--git-dir', nudo, 'rev-parse', 'main'], { encoding: 'utf8' }).trim();
    commitConFile(r, 3, 'export const z = 1;\n');
    /* la prima lettura fissa la scadenza, la seconda e il controllo del commit; dalla terza (il primo file) il tempo e finito */
    let n = 0;
    const svc = servizio(r, { tempoControlloInvioMs: 1000, oraDelControlloFn: () => (n++ < 2 ? 0 : 5000) });
    /* senza il `visto` della carta l'invio si ferma prima del controllo, e l'orologio della prova non si muove */
    const senza = await svc.invia({ sessionId: 's' });
    assert.deepEqual([senza.ok, senza.motivo, n], [false, 'non-confermato', 0], breve(senza));
    const e = await inviaVisto(svc, { sessionId: 's' });
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.motivo, 'controllo-incompleto', breve(e));
    assert.deepEqual(e.params, { letti: 0, totale: 1 }, breve(e));
    assert.equal(execFileSync('git', ['--git-dir', nudo, 'rev-parse', 'main'], { encoding: 'utf8' }).trim(), prima, 'il remoto non si e mosso');
  } finally { r.via(); }
});
