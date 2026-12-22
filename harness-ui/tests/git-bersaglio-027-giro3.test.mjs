/*
 * ⛔⛔ Giro 3 della cura «git che colpisce un altro deposito» (0.2.7; revisione avversaria ROSSA del giro 2, giudice v3217).
 *   R1: un CLONE PARZIALE con un oggetto mancante fa un fetch pigro che esegue `remote.<r>.uploadpack` (e `core.sshCommand`, `ext::`…);
 *   R2: `log.showSignature=2` (o `1k`, `-1`, `0x10`, `010`) per git è vero e fa partire `gpg.program`, il giro 2 leggeva solo true|yes|on|1;
 *   rumore: un `core.hooksPath` locale (husky 9) era un motivo da solo, anche senza un gancio che una lettura lancia.
 *   Regola (giudice v3215): NESSUNA forma che fa partire un programma passa più muta di com'era su 7165b06c4, in OGNI livello.
 *   Le tabelle BASE le ha misurate la sonda del revisore (sonda-livelli.mjs, sonda-firma-numero.mjs) su una copia di 7165b06c4.
 * ⛔ NESSUNA PROVA ESEGUE IL COMANDO DEL MODELLO: git si lancia solo per creare i depositi; i programmi di prova escono e basta.
 */
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, copyFileSync, cpSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { invocazioniDiGitInLettura } from '../src/kernel/scritture-della-shell.mjs';
import { programmiDiUnaLettura } from '../src/kernel/git-sicuro.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ESCE = '#!/bin/sh\nexit 0\n';
const LIVELLI = [['lettura'], ['lettura', { shell: 'sempre' }], ['scrittura-progetto'], ['scrittura-progetto', { shell: 'sempre' }], ['su-richiesta'], ['su-richiesta', { shell: 'sempre' }], ['accesso-pieno']];
const nomeDel = ([livello, permessi]) => `${livello}${permessi ? '+sempre' : ''}`;
/* i ganci che husky 9 scrive in `.husky/_` (husky/index.js): nessuno lo lancia una lettura */
const GANCI_DI_HUSKY = ['applypatch-msg', 'commit-msg', 'post-applypatch', 'post-checkout', 'post-commit', 'post-merge', 'post-rewrite', 'pre-applypatch',
  'pre-auto-gc', 'pre-commit', 'pre-merge-commit', 'pre-push', 'pre-rebase', 'prepare-commit-msg'];

function costruisci() {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-giro3-'))).replace(/\\/gu, '/');
  const casa = `${r}/casa`;
  mkdirSync(casa, { recursive: true });
  Object.assign(process.env, { HOME: casa, USERPROFILE: casa, GIT_CONFIG_NOSYSTEM: '1' }); // per tutto il file: il after del describe lo rimette
  writeFileSync(`${casa}/.gitconfig`, '[user]\n\tname = x\n\temail = x@x\n');
  const git = (cwd, ...a) => { const e = spawnSync('git', a, { cwd, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')}: ${e.stderr}`); return e.stdout; };
  const crea = (d, chiavi = []) => {
    mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '.'); writeFileSync(`${d}/a.txt`, 'x\n'); git(d, 'add', 'a.txt'); git(d, 'commit', '-qm', 'a');
    for (const [k, v] of chiavi) git(d, 'config', k, v);
    return d;
  };
  const d = { pulita: crea(`${r}/pulita`) };
  crea(`${r}/altro`);
  writeFileSync(`${r}/up.sh`, ESCE);
  /* R1: clone parziale con il primo a.txt mancante; il remote è la cartella pulita, il suo uploadpack è un programma */
  const parziale = (nome, chiavi) => {
    const p = crea(`${r}/${nome}`); const blob = git(p, 'rev-parse', 'HEAD:a.txt').trim(); writeFileSync(`${p}/a.txt`, 'z\n'); git(p, 'commit', '-qam', 'b');
    rmSync(`${p}/.git/objects/${blob.slice(0, 2)}/${blob.slice(2)}`);
    for (const [k, v] of [...chiavi, ['remote.origin.url', d.pulita], ['remote.origin.uploadpack', `${r}/up.sh`]]) git(p, 'config', k, v);
    return p;
  };
  d.lazy = parziale('lazy', [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.promisor', 'true']]);
  parziale('lazy-promisor', [['remote.origin.promisor', 'yes']]);
  parziale('lazy-filtro', [['remote.origin.partialclonefilter', 'blob:none']]);
  parziale('lazy-falso', [['remote.origin.promisor', '0x0']]); // per git falso: nessun fetch pigro (misurato con promisor=false)
  /* R2: i booleani di git — interi veri, chiave senza «=», vuoto falso */
  for (const [nome, valore] of [['2', '2'], ['1k', '1k'], ['meno1', '-1'], ['0x10', '0x10'], ['010', '010'], ['yes', 'yes'], ['on', 'on'], ['uno', '1'], ['no', 'no'], ['off', 'off'], ['zero', '0'], ['0x0', '0x0']]) {
    crea(`${r}/firma-${nome}`, [['gpg.program', 'P'], ['log.showSignature', valore]]);
  }
  d.senzaUguale = crea(`${r}/firma-senza-uguale`, [['gpg.program', 'P']]);
  writeFileSync(`${d.senzaUguale}/.git/config`, '[log]\n\tshowSignature\n', { flag: 'a' });
  const vuota = crea(`${r}/firma-vuota`, [['gpg.program', 'P']]);
  writeFileSync(`${vuota}/.git/config`, '[log]\n\tshowSignature =\n', { flag: 'a' });
  d.firma2 = `${r}/firma-2`;
  /* husky 9: core.hooksPath=.husky/_ con i suoi ganci (nessuno di lettura), e la stessa cosa con un post-index-change */
  const husky = (nome, conLettura) => {
    const h = crea(`${r}/${nome}`, [['core.hooksPath', '.husky/_']]); mkdirSync(`${h}/.husky/_`, { recursive: true }); mkdirSync(`${h}/src`);
    for (const g of ['h', ...GANCI_DI_HUSKY, ...(conLettura ? ['post-index-change'] : [])]) writeFileSync(`${h}/.husky/_/${g}`, ESCE, { mode: 0o755 });
    return h;
  };
  d.husky = husky('husky', false); d.huskyLettura = husky('husky-lettura', true);
  /* il gancio .exe (git lo lancia, misurato) e il .bat (git non lo lancia, misurato) */
  d.gancioExe = crea(`${r}/gancio-exe`); copyFileSync(process.execPath, `${d.gancioExe}/.git/hooks/post-index-change.exe`);
  d.gancioBat = crea(`${r}/gancio-bat`); writeFileSync(`${d.gancioBat}/.git/hooks/post-index-change.bat`, '@exit 0\r\n');
  d.fsm = crea(`${r}/fsm`, [['core.fsmonitor', 'P']]);
  return { r, casa, d };
}

/* Il mondo si costruisce UNA volta per file (before) e ogni prova ne riceve una copia sua (cpSync, coi tempi dei file).
   I percorsi assoluti dello stampo dentro i metadati di git (.git/config, worktrees/<nome>/gitdir, il file .git di una copia di lavoro,
   .git/modules/<nome>/config) si puntano sulla copia; i file del deposito (anche .gitmodules, che è nella storia) restano com'erano.
   HOME/USERPROFILE/GIT_CONFIG_NOSYSTEM sono dello stampo per tutto il file: l'ambiente è uno solo per il processo. */
let stampo = null;
const prove = [];
function prova(...a) { prove.push(a); }
function ripunta(cartella, da, a, dentroGit = false) {
  for (const voce of readdirSync(cartella, { withFileTypes: true })) {
    const p = `${cartella}/${voce.name}`;
    const git = dentroGit || voce.name === '.git';
    if (voce.isDirectory()) { if (!(dentroGit && (voce.name === 'objects' || voce.name === 'hooks'))) ripunta(p, da, a, git); continue; }
    if (!git || voce.name === 'index') continue;
    const testo = readFileSync(p, 'utf8');
    if (!testo.includes(da)) continue;
    const fd = openSync(p, 'r+'); // r+: git nasconde il file .git di una copia di lavoro e Windows non riapre in «w» un file nascosto (EPERM)
    try { const b = Buffer.from(testo.split(da).join(a)); ftruncateSync(fd, 0); writeSync(fd, b, 0, b.length, 0); } finally { closeSync(fd); }
  }
}
function depositi(t) {
  assert.ok(stampo, 'lo stampo si costruisce nel before');
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-giro3-'))).replace(/\\/gu, '/');
  t.after(() => rimuoviCartellaDiProva(r));
  cpSync(stampo.r, r, { recursive: true, preserveTimestamps: true });
  ripunta(r, stampo.r, r);
  return Object.fromEntries(Object.entries(stampo.d).map(([k, v]) => [k, r + v.slice(stampo.r.length)]));
}

async function esito(comando, cartella, [livelloAccesso, permessiPerAttrezzo]) {
  const domande = [];
  const e = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso, cartella, permessiPerAttrezzo, consensiSessione: {}, chiediApprovazioneFn: async (q) => { domande.push(q); return false; } });
  return domande.length ? (domande[0].gitEsegue ? 'g' : 'c') : e.consentito ? 'm' : 'r';
}
async function riga(comando, cartella) { return (await Promise.all(LIVELLI.map((l) => esito(comando, cartella, l)))).join(''); } // i sette livelli insieme, come nella via B

/* nome ⇒ [cartella della chat, comando, su 7165b06c4, oggi]; una lettera per livello: SL, SL+s, SP, SP+s, CP, CP+s, AP (m muto, c carta,
   g carta di git, r rifiuto). Depositi sotto la TEMP, come nel giro 2 (in Scrive nel progetto la TEMP non è «fuori dal progetto»). */
const FORME = {
  'lazy-C-show': ['pulita', 'git -C ../lazy show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  'lazy-C-status': ['pulita', 'git -C ../lazy status', 'rrmcccm', 'rrmcccm'],
  'lazy-C-log-p': ['pulita', 'git -C ../lazy log -p -1', 'rrmcccm', 'rrmcccm'],
  'lazy-qui-show': ['lazy', 'git show HEAD~1:a.txt', 'rmmmcmm', 'rgggggg'],
  'lazy-qui-blame': ['lazy', 'git blame a.txt', 'rmmmcmm', 'rgggggg'],
  'lazy-promisor-C': ['pulita', 'git -C ../lazy-promisor diff HEAD~1', 'rrmcccm', 'rrmcccm'],
  'lazy-filtro-C': ['pulita', 'git -C ../lazy-filtro show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  'firma-2-C': ['pulita', 'git -C ../firma-2 log -1', 'rrmcccm', 'rrmcccm'],
  'firma-2-qui': ['firma2', 'git log -1', 'rmmmcmm', 'rgggggg'],
  'husky-lettura-C': ['pulita', 'git -C ../husky-lettura status', 'rrmcccm', 'rrmcccm'],
  'husky-lettura-qui': ['huskyLettura', 'git status', 'rmmmcmm', 'rgggggg'],
  'husky-lettura-gitdir': ['pulita', 'git --git-dir=../husky-lettura/.git --work-tree=../husky-lettura status', 'rrccccm', 'rrccccm'],
  'gancio-exe-C': ['pulita', 'git -C ../gancio-exe status', 'rrmcccm', 'rrmcccm'],
  'gancio-exe-qui': ['gancioExe', 'git status', 'rmmmcmm', 'rgggggg'],
  'chdir-attaccato': ['pulita', 'chdir..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  /* controlli: nessun programma parte (misurato con git vero), si torna a com'era su 7165b06c4 in cartella */
  'ctrl-lazy-falso-C': ['pulita', 'git -C ../lazy-falso show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  'ctrl-husky-qui': ['husky', 'git status', 'rmmmcmm', 'rmmmcmm'],
  'ctrl-husky-C': ['pulita', 'git -C ../husky status', 'rrmcccm', 'rrmcccm'],
  'ctrl-gancio-bat-qui': ['gancioBat', 'git status', 'rmmmcmm', 'rmmmcmm'],
};
const CONTROLLI = new Set(); // via B (giudice v3217): le forme con -C sono come su 7165b06c4, nessuna eccezione

prova('GB027-20 PROVA DEI LIVELLI del giro 3: clone parziale, booleani di git, husky, gancio .exe, chdir attaccato; nessuna forma che fa partire un programma più muta di 7165b06c4', { skip: process.platform !== 'win32' && 'forme di cmd e ganci .exe: la tabella è misurata su Windows' }, async (t) => {
  const d = depositi(t);
  const peggio = [], diversi = [];
  for (const [nome, [dove, comando, prima, dopo]] of Object.entries(FORME)) {
    const oggi = await riga(comando, d[dove]);
    if (oggi !== dopo) diversi.push(`${nome}: ${oggi} (atteso ${dopo})`);
    for (let i = 0; i < LIVELLI.length; i += 1) if (prima[i] !== 'm' && oggi[i] === 'm' && !CONTROLLI.has(nome)) peggio.push(`${nome} ${nomeDel(LIVELLI[i])}: ${prima[i]}→m`);
  }
  assert.deepEqual(peggio, [], 'più muta di 7165b06c4');
  assert.deepEqual(diversi, []);
});

prova('GB027-21 R2: log.showSignature letto come lo legge git (interi, k/m/g, negativi, 0x10, 010, senza «=», vuoto), in ogni livello', async (t) => {
  const d = depositi(t);
  const r = d.pulita.slice(0, d.pulita.lastIndexOf('/'));
  for (const nome of ['2', '1k', 'meno1', '0x10', '010', 'yes', 'on', 'uno', 'senza-uguale']) {
    assert.equal(await riga(`git -C ../firma-${nome} log -1`, d.pulita), 'rrmcccm', `via B, con -C come su 7165b06c4: ${nome}`);
    assert.equal(await riga('git log -1', `${r}/firma-${nome}`), 'rgggggg', `vero per git, in cartella: ${nome}`);
  }
  for (const nome of ['no', 'off', 'zero', '0x0', 'vuota']) {
    assert.equal(await esito(`git -C ../firma-${nome} log -1`, d.pulita, ['accesso-pieno']), 'm', `falso per git: ${nome}`);
    assert.equal(await riga('git log -1', `${r}/firma-${nome}`), 'rmmmcmm', `falso per git, in cartella: ${nome}`);
  }
  /* la riga che accende con un intero (-c e GIT_CONFIG_*): git la legge con le stesse opzioni e lo stesso ambiente */
  assert.equal(await esito('git -c log.showSignature=2 log -1', `${r}/firma-no`, ['accesso-pieno']), 'g');
  assert.equal(await esito('GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=log.showSignature GIT_CONFIG_VALUE_0=1k git log -1', `${r}/firma-no`, ['accesso-pieno']), 'g');
  assert.equal(await esito('git -c log.showSignature=0x0 log -1', `${r}/firma-2`, ['accesso-pieno']), 'm', 'la riga che spegne vince');
});

prova('GB027-22 R1: clone parziale (extensions.partialClone, remote.*.promisor, remote.*.partialclonefilter) chiede in ogni livello, anche nella cartella della chat', async (t) => {
  const d = depositi(t);
  const r = d.pulita.slice(0, d.pulita.lastIndexOf('/'));
  for (const nome of ['lazy', 'lazy-promisor', 'lazy-filtro']) {
    for (const comando of ['git show HEAD~1:a.txt', 'git status', 'git log -p -1', 'git diff HEAD~1', 'git grep x HEAD~1']) {
      assert.equal(await riga(comando, `${r}/${nome}`), 'rgggggg', `${nome}: ${comando}`);
      assert.equal(await riga(comando.replace('git ', `git -C ../${nome} `), d.pulita), 'rrmcccm', `${nome} con -C, via B come su 7165b06c4: ${comando}`);
    }
  }
  /* promisor falso per git (0x0): nessun fetch pigro, nessuna carta in Accesso pieno */
  assert.equal(await esito('git show HEAD~1:a.txt', `${r}/lazy-falso`, ['accesso-pieno']), 'm');
});

prova('GB027-23 rumore (decisione 375): husky 9 (core.hooksPath=.husky/_ senza ganci di lettura), 20 comandi, nessuna carta di git, nessuna carta in più di 7165b06c4; con un post-index-change la carta c\'è', async (t) => {
  const d = depositi(t);
  const COMANDI = ['git status', 'git status --short', 'git log --oneline -5', 'git log -1', 'git diff', 'git diff --stat', 'git diff --cached',
    'git show HEAD', 'git branch', 'git rev-parse --show-toplevel', 'git ls-files', 'git blame a.txt', 'git grep x', 'git describe --always',
    'git -C src status', 'git -C ../altro log --oneline -3', 'git --no-pager log -3', 'git status 2>&1', 'git remote -v', 'git stash list'];
  const PRIMA = [0, 0, 1, 6, 20, 6, 0]; // 7165b06c4, misurato col rumore del giro 2 sugli stessi 20 comandi (pulito e pre-commit)
  const carte = [];
  for (const livello of LIVELLI) {
    let n = 0;
    const lettere = await Promise.all(COMANDI.map((comando) => esito(comando, d.husky, livello))); // i 20 controlli insieme: ognuno è indipendente (consensi nuovi a ogni chiamata)
    for (const [i, comando] of COMANDI.entries()) {
      const c = lettere[i];
      assert.notEqual(c, 'g', `husky ${nomeDel(livello)}: ${comando}`);
      if (c === 'c') n += 1;
    }
    carte.push(n);
  }
  assert.deepEqual(carte.map((n, i) => n <= PRIMA[i]), PRIMA.map(() => true), `husky: ${carte}`);
  /* via B: -C e --no-pager tornano «non letture» come su 7165b06c4; in Scrive nel progetto `-C ../altro` sotto la TEMP non è «fuori» (lo era nella sonda) */
  assert.deepEqual(carte, [0, 0, 0, 6, 20, 6, 0]);
  assert.equal(await esito('git status', d.huskyLettura, ['accesso-pieno']), 'g', 'husky con un post-index-change: carta');
});

prova('GB027-24 programmiDiUnaLettura del giro 3: booleani da git, clone parziale, cartella dei ganci, ganci della configurazione', async () => {
  const uscite = (config, { dove = 'C:/c/.git\nC:/c\n', indice = '', booleani = '' } = {}) => {
    const chiamate = [];
    const eseguiGit = async (argomenti, cartella, ambiente) => {
      chiamate.push({ argomenti, cartella, ambiente });
      if (argomenti.includes('--type=bool')) return booleani;
      return argomenti.includes('config') ? config : argomenti.includes('rev-parse') ? dove : indice;
    };
    return { eseguiGit, chiamate };
  };
  const cfg = (...r) => `${r.join('\0')}\0`;
  const nessunGancio = () => false;
  /* R2: il valore lo dice git (`--type=bool`), con le opzioni e l'ambiente della riga; git che non sa leggerlo vale vero */
  const intero = uscite(cfg('local', 'log.showsignature\n2', 'local', 'gpg.program\nP'), { booleani: 'log.showsignature\ntrue\0' });
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...intero, opzioni: ['-C', 'x', '-c', 'a.b=1'], ambiente: { GIT_CONFIG_COUNT: '0' }, esisteGancio: nessunGancio }), ['gpg.program']);
  const chiesta = intero.chiamate.find((c) => c.argomenti.includes('--type=bool'));
  assert.deepEqual(chiesta.argomenti.slice(0, 4), ['-C', 'x', '-c', 'a.b=1']);
  assert.deepEqual(chiesta.ambiente, { GIT_CONFIG_COUNT: '0' });
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'log.showsignature\n0x0', 'local', 'gpg.program\nP'), { booleani: 'log.showsignature\nfalse\0' }), esisteGancio: nessunGancio }), []);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'log.showsignature\ntrue', 'local', 'gpg.program\nP'), { booleani: null }), esisteGancio: nessunGancio }), ['gpg.program'], 'git muto sul booleano: vero');
  const senza = uscite(cfg('local', 'gpg.program\nP'));
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...senza, esisteGancio: nessunGancio }), []);
  assert.equal(senza.chiamate.some((c) => c.argomenti.includes('--type=bool')), false, 'nessun booleano da leggere: nessuna chiamata in più');
  /* R1: clone parziale, di qualunque ambito; anche un deposito nudo (rev-parse esce con 128) */
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'extensions.partialclone\norigin')), esisteGancio: nessunGancio }), ['clone-parziale']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'remote.Origin.partialclonefilter\nblob:none'), { dove: null }), esisteGancio: nessunGancio }), ['clone-parziale']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'remote.o.promisor\nyes'), { booleani: 'remote.o.promisor\ntrue\0' }), esisteGancio: nessunGancio }), ['clone-parziale']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'remote.O.promisor\noff'), { booleani: 'remote.O.promisor\nfalse\0' }), esisteGancio: nessunGancio }), [], 'git scrive il nome del remote com\'è');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'remote.o.url\nx')), esisteGancio: nessunGancio }), []);
  /* la cartella dei ganci: un hooksPath conta solo col gancio dentro; relativo dalla radice; globale assoluto della persona; ~altro, %( e senza valore: motivo */
  const visti = [];
  const gancio = (f) => { visti.push(f.replace(/\\/gu, '/')); return /post-index-change$/u.test(f); };
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.hookspath\n.husky/_')), esisteGancio: nessunGancio }), [], 'husky senza ganci di lettura');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.hookspath\n.husky/_')), esisteGancio: gancio }), ['core.hookspath']);
  assert.equal(visti.at(-1), 'C:/c/.husky/_/post-index-change');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'core.hookspath\n.githooks')), esisteGancio: gancio }), ['core.hookspath'], 'globale relativo: la cartella è del deposito');
  assert.equal(visti.at(-1), 'C:/c/.githooks/post-index-change');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'core.hookspath\n~/miei')), esisteGancio: gancio }), [], 'globale nella casa: della persona');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.hookspath\n~/x')), esisteGancio: gancio }), ['core.hookspath']);
  assert.equal(visti.at(-1), `${(process.env.HOME || homedir()).replace(/\\/gu, '/')}/x/post-index-change`);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('command', 'core.hookspath\nD:/g')), esisteGancio: gancio }), ['core.hookspath'], 'la riga che sposta i ganci');
  for (const v of ['~altro/g', '%(prefix)/g']) assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', `core.hookspath\n${v}`)), esisteGancio: nessunGancio }), ['core.hookspath'], v);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.hookspath')), esisteGancio: nessunGancio }), ['core.hookspath'], 'senza valore');
  /* ganci della configurazione: l'evento di lettura PRIMA di un altro (mutante A08); un comando vuoto non lancia niente (mutante B05) */
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'hook.x.command\nP', 'local', 'hook.x.event\npost-index-change', 'local', 'hook.x.event\npre-commit')), esisteGancio: nessunGancio }), ['hook.x.command']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'hook.x.command\n', 'local', 'hook.x.event\npost-index-change')), esisteGancio: nessunGancio }), []);
  /* cmd: `chdir..\x` attaccato è `chdir ..\x` (mutante A21); via B: un cd porta la riga fuori dal cancello di git, come su 7165b06c4 */
  assert.equal(invocazioniDiGitInLettura('chdir..\\x && git status'), null);
});

const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
describe('git-bersaglio-027-giro3', { concurrency: true }, () => {
  before(() => {
    stampo = costruisci();
  });
  after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return stampo && rimuoviCartellaDiProva(stampo.r);
  });
  for (const a of prove) test(...a);
});
