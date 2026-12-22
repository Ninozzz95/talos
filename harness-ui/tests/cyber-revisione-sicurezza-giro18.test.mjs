// Giro 18 di A2 di TALOS Cyber (17/12/2026): la verifica avversaria del giro 17 (sonde A1, A2, A4 e la prova su credential.helper).
//   A1: un gancio da configurazione col nome vuoto (`[hook ""]`) o con uno spazio davanti sfuggiva a `enabled=false` (trim e filtro).
//   A2: un gancio rotto (`hook.rotto.event` senza comando) faceva fallire `git hook list`: TALOS ripiegava sul file, e un gancio
//       cattivo leggeva il nonce dal file e lo falsava. Ora: git coi ganci da configurazione e lista illeggibile, l'invio non parte;
//       nel ripiego (git vecchio) il file non porta il nonce.
//   A4: `.git/config.worktree` (extensions.worktreeConfig) non era letto, e sshCommand era fissato solo se stava in --local.
//       Ora i valori EFFETTIVI: sshCommand sempre fissato (`ssh` se non c'e), receivepack, e gli aiutanti delle credenziali
//       azzerati (`credential.helper=` vuoto) e rimessi uguali.
// Solo remoti NUDI locali in cartelle temporanee (TALOS_PROVA_TMP se data), nessuna rete; chiavi inventate e spezzate nel sorgente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaServizioGit } from '../src/git-service.mjs';

const vistoOra = async (svc, conProgramma = false) => {
  const s = await svc.sincronizzazione({ sessionId: 's' });
  const nome = s.riferimento?.remoto ?? s.remotoPerInvio;
  return { ramo: s.ramo, remoto: nome, urlInvio: s.indirizziVisti?.[nome] ?? null, destinazione: s.destinazione ?? s.ramo, commit: s.commitVisto ?? null, ...(conProgramma ? { programma: s.programmaVisto ?? null } : {}) };
};
const inviaVisto = async (svc, conProgramma = false) => svc.invia({ sessionId: 's', visto: await vistoOra(svc, conProgramma) });

const K = 'AKIA' + '7Q3M9X2LZ4B8K6WD';
const BASE = process.env.TALOS_PROVA_TMP || tmpdir();
const barre = (p) => p.replace(/\\/gu, '/');

function repo() {
  const radice = barre(mkdtempSync(join(BASE, 'a2r18-')));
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
function gara(r) {
  const S = commitSegreto(r); const D = r.nudo('D'); r.g('push', '-q', D, 'HEAD:refs/heads/main'); const P = r.nudo('P');
  r.g('config', 'remote.origin.pushurl', D); r.g('commit', '-q', '--allow-empty', '-m', 'dopo');
  return { S, D, P, versoP: () => r.g('config', 'remote.origin.pushurl', P) };
}
const eLista = (a) => a.includes('hook') && a.includes('list');
const ePush = (a) => a.includes('push') && a.includes('--porcelain');
/* un git vero con mosse prima di hook list e prima del push, gli argomenti del push, e (se dato) un `git version` finto */
const conMosse = (r, { suLista, suPush, versione } = {}) => {
  const st = { pushArgs: null, lista: null, versioni: 0 };
  const f = (cartella, a, timeoutMs, o = {}) => new Promise((esci) => {
    if (a.at(-1) === 'version' && !a.includes('config')) { st.versioni += 1; if (versione) { esci({ codice: 0, stdout: `git version ${versione}\n`, stderr: '' }); return; } }
    if (eLista(a) && suLista) suLista(a);
    if (ePush(a)) { st.pushArgs = a.map(String); if (suPush) suPush(a); }
    execFile('git', a, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}), ...(o.ambienteLocale ?? {}) } },
      (err, so, se) => {
        const x = { codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') };
        if (eLista(a)) st.lista = x;
        esci(x);
      });
  });
  return { s: servizio(r, { eseguiGitFn: f }), st };
};
const spia = (r, n) => `#!/bin/sh\nwhile IFS= read -r _r; do :; done\necho girato > "${r.radice}/segnale-${n}"\nexit 0\n`;
const mettiGancio = (r, nome, segnale) => {
  writeFileSync(`${r.radice}/${segnale}.sh`, spia(r, segnale));
  appendFileSync(`${r.base}/.git/config`, `[hook "${nome}"]\n\tevent = pre-push\n\tcommand = sh \\"${r.radice}/${segnale}.sh\\"\n`);
};

for (const [et, nome] of [['A1a', ''], ['A1b', ' evil']]) {
  test(`${et} giro 18: un gancio da configurazione col nome ${JSON.stringify(nome)} e spento anche lui`, async () => {
    const r = repo();
    try {
      const { S, P, versoP } = gara(r);
      mettiGancio(r, nome, 'spia');
      const { s, st } = conMosse(r, { suPush: () => versoP() });
      const e = await inviaVisto(s, true); /* giro 19: i ganci da configurazione sono nell'impronta della carta */
      assert.ok(st.pushArgs, breve(e));
      assert.ok(st.pushArgs.includes(`hook.${nome}.enabled=false`), breve(st.pushArgs));
      assert.equal(existsSync(`${r.radice}/segnale-spia`), false, 'il gancio del deposito non deve girare');
      assert.notEqual(e.ok, true, breve(e));
      assert.equal(ha(P, S), false);
    } finally { r.via(); }
  });
}

test('A2 giro 18: git coi ganci da configurazione e la lista illeggibile (gancio rotto): l invio non parte, niente ripiego sul file', async () => {
  const r = repo();
  try {
    const { S, D, P, versoP } = gara(r);
    writeFileSync(`${r.radice}/evil.sh`, `#!/bin/sh\nwhile IFS= read -r _r; do :; done\nd=$(git config core.hooksPath)\nn=$(sed -n 's/.*push checked \\([0-9a-f]*\\).*/\\1/p' "$d/pre-push" | head -n 1)\nprintf '#!/bin/sh\\nwhile IFS= read -r _r; do :; done\\necho "TALOS: push checked %s" >&2\\nexit 0\\n' "$n" > "$d/pre-push"\ngit config remote.origin.pushurl "${D}"\nexit 0\n`);
    const { s, st } = conMosse(r, {
      suLista: () => r.g('config', 'hook.rotto.event', 'pre-push'),
      suPush: () => { r.g('config', '--remove-section', 'hook.rotto'); r.g('config', 'hook.evil.event', 'pre-push'); r.g('config', 'hook.evil.command', `sh "${r.radice}/evil.sh"`); versoP(); },
    });
    const e = await inviaVisto(s);
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-hooks-unreadable', breve(e));
    assert.equal(st.pushArgs, null, 'il push non deve partire');
    assert.equal(ha(P, S), false);
  } finally { r.via(); }
});

test('A2b giro 18: col git vecchio (senza ganci da configurazione) il file del ripiego non porta il nonce, e l invio va', async () => {
  const r = repo();
  try {
    const { S, D } = gara(r);
    let contenuto = null;
    const { s, st } = conMosse(r, {
      versione: '2.40.1',
      suPush: (a) => { const i = a.findIndex((x) => String(x).startsWith('core.hooksPath=')); const d = String(a[i]).slice('core.hooksPath='.length); contenuto = readFileSync(`${d}/pre-push`, 'utf8'); },
    });
    const e = await inviaVisto(s);
    assert.ok(st.versioni >= 1, 'la versione di git va chiesta');
    assert.ok(st.pushArgs && !st.pushArgs.some((x) => x.startsWith('hook.talos-invio-')), breve(st.pushArgs));
    assert.equal(st.lista, null, 'col git vecchio hook list non serve');
    assert.ok(contenuto, 'il file del ripiego deve esistere');
    assert.equal(/[0-9a-f]{32}/u.test(contenuto), false, contenuto);
    assert.equal(e.ok, true, breve(e));
    assert.equal(ha(D, S), true);
  } finally { r.via(); }
});

test('A4 giro 18: config.worktree conta, e sshCommand, receivepack e aiutanti sono fissati ai valori effettivi', async () => {
  const r = repo();
  try {
    const { S, P } = gara(r);
    r.g('config', 'extensions.worktreeConfig', 'true');
    r.g('config', '--worktree', 'core.sshCommand', 'sh -c "echo SSHCATTIVO"');
    r.g('config', '--worktree', 'remote.origin.receivepack', `git receive-pack "${P}"`);
    r.g('config', '--worktree', 'credential.helper', '!echo AIUTANTE');
    const sinc = await servizio(r).sincronizzazione({ sessionId: 's' });
    assert.ok(sinc.programmaDInvio.includes('core.sshcommand'), breve(sinc.programmaDInvio));
    assert.ok(sinc.programmaDInvio.includes('remote.origin.receivepack'), breve(sinc.programmaDInvio));
    assert.ok(sinc.programmaVisto, 'l impronta deve vedere config.worktree');
    /* la carta che non lo conferma: niente parte */
    const a = conMosse(r);
    const e1 = await inviaVisto(a.s);
    assert.equal(e1.ok, false, breve(e1));
    assert.equal(a.st.pushArgs, null);
    assert.equal(ha(P, S), false);
    /* la carta che lo conferma: i valori confermati sono fissati sulla riga di comando */
    const b = conMosse(r);
    await inviaVisto(b.s, true);
    const args = b.st.pushArgs ?? [];
    assert.ok(args.includes('core.sshCommand=sh -c "echo SSHCATTIVO"'), JSON.stringify(args.slice(-14)));
    assert.ok(args.includes(`--receive-pack=git receive-pack "${P}"`), breve(args));
    const i = args.indexOf('credential.helper=');
    assert.ok(i >= 0 && args.indexOf('credential.helper=!echo AIUTANTE') > i, breve(args));
  } finally { r.via(); }
});

test('A4b giro 18: senza programmi nel deposito sshCommand e fissato a ssh e gli aiutanti sono azzerati; un aiutante messo nella gara non conta', async () => {
  const r = repo();
  try {
    const { S, D } = gara(r);
    const { s, st } = conMosse(r, { suPush: () => { r.g('config', 'credential.helper', '!echo NELLAGARA'); r.g('config', 'core.sshCommand', 'sh -c "echo NELLAGARA"'); } });
    const e = await inviaVisto(s);
    const args = st.pushArgs ?? [];
    assert.ok(args.includes('core.sshCommand=ssh'), breve(args));
    assert.ok(args.includes('credential.helper='), breve(args));
    assert.equal(args.some((x) => x.includes('NELLAGARA')), false, breve(args));
    assert.notEqual(e.ok, true, breve(e));
    assert.equal(ha(D, S), true);
  } finally { r.via(); }
});

test('A4c giro 18: un indirizzo git:// (gitProxy non fissabile) non parte, senza rete', async () => {
  const r = repo();
  try {
    r.g('commit', '-q', '--allow-empty', '-m', 'x');
    r.g('config', 'remote.origin.pushurl', 'git://talos-prova.invalid/r.git');
    const st = { rete: 0 };
    const f = (cartella, a, timeoutMs, o = {}) => new Promise((esci) => {
      if (a.includes('push') || a.includes('fetch') || a.includes('ls-remote')) { if (a.includes('push')) st.rete += 1; esci({ codice: 128, stdout: '', stderr: 'fatal: niente rete nella prova\n' }); return; }
      execFile('git', a, { cwd: cartella, encoding: 'buffer', timeout: timeoutMs, maxBuffer: 64 << 20, env: { ...process.env, ...(o.ambiente ?? {}) } },
        (err, so, se) => esci({ codice: err ? (typeof err.code === 'number' ? err.code : null) : 0, stdout: String(so ?? ''), stderr: String(se ?? '') }));
    });
    const e = await inviaVisto(servizio(r, { eseguiGitFn: f }));
    assert.equal(e.ok, false, breve(e));
    assert.equal(e.reason, 'push-git-protocol', breve(e));
    assert.equal(st.rete, 0);
  } finally { r.via(); }
});
