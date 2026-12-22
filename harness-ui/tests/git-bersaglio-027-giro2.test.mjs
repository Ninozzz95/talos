/*
 * ⛔⛔ Giro 2 della cura «git che colpisce un altro deposito» (0.2.7; revisione avversaria ROSSA del 05/12, prova dei livelli del giudice v3215).
 *   Il giro 1 aveva fatto di `git -C D` e `--git-dir` una lettura, ma il cancello guardava solo alcune chiavi: un gancio `post-index-change`,
 *   `core.hooksPath`, un gancio della configurazione, `diff.<driver>.command`, `gpg.program` con le firme mostrate e i sottomoduli passavano
 *   MUTI fuori dall'Accesso pieno, dove prima c'era una carta o un rifiuto (sonda del revisore: il programma partiva). Regola di questa prova:
 *   NESSUNA forma passa più muta di com'era su 7165b06c4 (la tabella BASE l'ha misurata la sonda `sonda-livelli.mjs` su una copia di quel
 *   codice, con gli stessi depositi), in OGNI livello; la tabella DOPO è quella di oggi, esatta.
 * ⛔ NESSUNA PROVA ESEGUE IL COMANDO DEL MODELLO: git si lancia solo per creare i depositi; i ganci e i programmi di prova escono e basta.
 */
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, cpSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync, writeSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { invocazioniDiGitInLettura, scrittureDelComando } from '../src/kernel/scritture-della-shell.mjs';
import { programmiDiUnaLettura } from '../src/kernel/git-sicuro.mjs';
import { chiaveDelConsensoDi } from '../src/path-policy.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ESCE = '#!/bin/sh\nexit 0\n';
const LIVELLI = [['lettura'], ['lettura', { shell: 'sempre' }], ['scrittura-progetto'], ['scrittura-progetto', { shell: 'sempre' }], ['su-richiesta'], ['su-richiesta', { shell: 'sempre' }], ['accesso-pieno']];
const nomeDel = ([livello, permessi]) => `${livello}${permessi ? '+sempre' : ''}`;

function costruisci() {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-giro2-'))).replace(/\\/gu, '/');
  const casa = `${r}/casa`;
  mkdirSync(casa, { recursive: true });
  Object.assign(process.env, { HOME: casa, USERPROFILE: casa, GIT_CONFIG_NOSYSTEM: '1' }); // per tutto il file: il after del describe lo rimette
  writeFileSync(`${casa}/.gitconfig`, '[user]\n\tname = x\n\temail = x@x\n[alias]\n\tst = status\n'); // l'alias della persona: `git st` è uno status
  const git = (cwd, ...a) => { const e = spawnSync('git', a, { cwd, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')}: ${e.stderr}`); };
  const crea = (d, chiavi = []) => {
    mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '.'); writeFileSync(`${d}/a.txt`, 'x\n'); git(d, 'add', 'a.txt'); git(d, 'commit', '-qm', 'a');
    for (const [k, v] of chiavi) git(d, 'config', k, v);
    return d;
  };
  const gancio = (file) => writeFileSync(file, ESCE, { mode: 0o755 });
  const d = { pulita: crea(`${r}/pulita`) };
  crea(`${r}/altro`);
  d.fsm = crea(`${r}/fsm`, [['core.fsmonitor', 'P']]); mkdirSync(`${r}/fsm/sub`);
  crea(`${casa}/fsmcasa`, [['core.fsmonitor', 'P']]);
  writeFileSync(`${r}/inc.cfg`, '[core]\n\tfsmonitor = P\n'); crea(`${r}/inc`, [['include.path', '../../inc.cfg']]);
  git(d.fsm, 'worktree', 'add', '-q', '../wt');
  crea(`${r}/subsrc`); d.padre = crea(`${r}/padre`);
  git(d.padre, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', `${r}/subsrc`, 's'); git(d.padre, 'commit', '-qm', 'sub');
  git(`${d.padre}/s`, 'config', 'core.fsmonitor', 'P');
  d.gancio = crea(`${r}/gancio`); gancio(`${d.gancio}/.git/hooks/post-index-change`); git(d.gancio, 'worktree', 'add', '-q', '../gwt');
  crea(`${r}/hp`, [['core.hooksPath', `${r}/ganci`]]); mkdirSync(`${r}/ganci`); gancio(`${r}/ganci/post-index-change`);
  crea(`${r}/hookcfg`, [['hook.x.command', 'P'], ['hook.x.event', 'post-index-change']]);
  d.dc = crea(`${r}/dc`, [['diff.x.command', 'P']]); writeFileSync(`${d.dc}/.gitattributes`, 'a.txt diff=x\n');
  d.gpg = crea(`${r}/gpg`, [['log.showSignature', 'true'], ['gpg.program', 'P']]);
  crea(`${r}/gpg2`, [['gpg.program', 'P'], ['pretty.f', '%h %G?']]);
  crea(`${r}/gpgssh`, [['gpg.format', 'ssh'], ['gpg.ssh.program', 'P'], ['log.showSignature', 'true']]);
  const inc = crea(`${r}/incorporato`); crea(`${inc}/emb`); git(inc, 'add', 'emb'); git(inc, 'commit', '-qm', 'emb'); git(`${inc}/emb`, 'config', 'core.fsmonitor', 'P');
  crea(`${r}/sub3src`); const p3 = crea(`${r}/padre3`);
  git(p3, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', `${r}/sub3src`, 's'); git(p3, 'commit', '-qm', 'sub'); gancio(`${p3}/.git/modules/s/hooks/post-index-change`);
  d.precommit = crea(`${r}/precommit`); gancio(`${d.precommit}/.git/hooks/pre-commit`);
  crea(`${r}/al`, [['alias.lg', '!P']]); // solo un alias locale col «!»: nessun'altra chiave
  crea(`${r}/gpg3`, [['gpg.program', 'P']]); // solo il programma delle firme: chiede solo la riga che le mostra
  const hv = crea(`${r}/hpvuoto`, [['core.hooksPath', '']]); gancio(`${hv}/.git/hooks/post-index-change`);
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
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-giro2-'))).replace(/\\/gu, '/');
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

/* nome della sonda ⇒ [cartella della chat, comando, su 7165b06c4, oggi] — una lettera per livello: SL, SL+s, SP, SP+s, CP, CP+s, AP;
   m = passa muto, c = carta, g = carta di git, r = rifiuto. Misurate dalla sonda coi depositi sotto la TEMP, come qui (la TEMP non è
   «fuori dal progetto»: in Scrive nel progetto la carta di `../fsm` lì non c'è, né prima né dopo); fuori dalla TEMP la stessa sonda dà
   0 forme più mute e la carta di git nelle stesse celle. CONTROLLI: bersagli puliti (nessun programma), che il giro 1 ha fatto passare
   come `cat ../pulita/a.txt` ⇒ la regola «mai più muto» vale per le altre.
   VIA B (giudice v3217): le forme con `-C`, `--git-dir`, `--work-tree` e i `cd` sono di nuovo come su 7165b06c4 (colonna oggi = base),
   i controlli non sono più un'eccezione. `C-tilde`: qui la casa è sotto la TEMP, e su 7165b06c4 Scrive nel progetto passa (misurato da
   git-bersaglio-027-viab sulla copia della base, stessa disposizione; la sonda del revisore l'aveva fuori dalla TEMP). */
const FORME = {
  'C-tilde': ['pulita', 'git -C ~/fsmcasa status', 'rrmcccm', 'rrmcccm'],
  'C-amp-cmd': ['pulita', 'git -C ../fsm status & echo ok', 'rrmcccm', 'rrmcccm'],
  'cd-amp-cmd': ['pulita', 'cd ..\\fsm & git status', 'rrmcccm', 'rrmcccm'],
  'chdir': ['pulita', 'chdir ..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  'cd-attaccato': ['pulita', 'cd..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  'pushd': ['pulita', 'pushd ..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  'set-GIT_DIR': ['pulita', 'set GIT_DIR=..\\fsm\\.git&& git status', 'rrccccm', 'rrggggg'],
  'export-GIT_DIR': ['pulita', 'export GIT_DIR=../fsm/.git; git status', 'rrccccm', 'rrggggg'],
  'cmd-c': ['pulita', 'cmd /c git -C ../fsm status', 'rrccccm', 'rrccccm'],
  'powershell-c': ['pulita', 'powershell -NoProfile -c "git -C ../fsm status"', 'rrmcccm', 'rrmcccm'],
  'redir-file': ['pulita', 'git -C ../fsm status > out.txt', 'rrmcccm', 'rrmcccm'],
  'C-virgolette': ['pulita', 'git -C "../fsm" status', 'rrmcccm', 'rrmcccm'],
  'C-backslash': ['pulita', 'git -C ..\\fsm status', 'rrmcccm', 'rrmcccm'],
  'GIT.exe': ['pulita', 'GIT.exe -C ../fsm status', 'rrmcccm', 'rrmcccm'], // mutante R19 del revisore
  'git.exe': ['pulita', 'git.exe -C ../fsm status', 'rrmcccm', 'rrmcccm'],
  'sottocartella': ['pulita', 'git -C ../fsm/sub status', 'rrmcccm', 'rrmcccm'],
  'worktree-coll': ['pulita', 'git -C ../wt status', 'rrmcccm', 'rrmcccm'],
  'include-path': ['pulita', 'git -C ../inc status', 'rrmcccm', 'rrmcccm'],
  'gitdir-solo': ['pulita', 'git --git-dir=../fsm/.git status', 'rrccccm', 'rrccccm'],
  'pipe-findstr': ['pulita', 'git -C ../fsm status 2>&1 | findstr a', 'rrmcccm', 'rrmcccm'],
  'c-include': ['pulita', 'git -c include.path=../inc.cfg status', 'rrmcccm', 'rrggggm'],
  'GIT_CONFIG_GLOBAL': ['pulita', 'GIT_CONFIG_GLOBAL=../inc.cfg git status', 'rrmcccm', 'rrggggg'], // mutante R20
  'C-inesistente': ['pulita', 'git -C ../nessuno status', 'rrmcccm', 'rrmcccm'], // mutante R14: git muto chiede fuori dall'Accesso pieno
  'alias-globale': ['pulita', 'git -C ../fsm st', 'rrmcccm', 'rrmcccm'],
  'sottomodulo': ['padre', 'git status', 'rmmmcmm', 'rgggggg'],
  'sottomodulo-C': ['pulita', 'git -C ../padre status', 'rrmcccm', 'rrmcccm'],
  'incorporato-C': ['pulita', 'git -C ../incorporato status', 'rrmcccm', 'rrmcccm'],
  'sottomod-gancio-C': ['pulita', 'git -C ../padre3 status', 'rrmcccm', 'rrmcccm'],
  'gancio-C': ['pulita', 'git -C ../gancio status', 'rrmcccm', 'rrmcccm'],
  'gancio-qui': ['gancio', 'git status', 'rmmmcmm', 'rgggggg'],
  'gancio-wt-C': ['pulita', 'git -C ../gwt status', 'rrmcccm', 'rrmcccm'],
  'gancio-describe': ['pulita', 'git -C ../gancio describe --always --dirty', 'rrmcccm', 'rrmcccm'],
  'gancio-gitdir': ['pulita', 'git --git-dir=../gancio/.git --work-tree=../gancio status', 'rrccccm', 'rrccccm'],
  'hookspath-C': ['pulita', 'git -C ../hp status', 'rrmcccm', 'rrmcccm'],
  'hookcfg-C': ['pulita', 'git -C ../hookcfg status', 'rrmcccm', 'rrmcccm'],
  'diff-command': ['pulita', 'git -C ../dc diff', 'rrmcccm', 'rrmcccm'],
  'diff-command-qui': ['dc', 'git diff', 'rmmmcmm', 'rgggggg'],
  'gpg-firma': ['pulita', 'git -C ../gpg log -1', 'rrmcccm', 'rrmcccm'],
  'gpg-firma-qui': ['gpg', 'git log -1', 'rmmmcmm', 'rgggggg'],
  'gpg-formato-G': ['pulita', 'git -C ../gpg2 log -1 --format=%G?', 'rrmcccm', 'rrmcccm'],
  'gpg-formato-GS': ['pulita', 'git -C ../gpg2 log -1 --format=%GS', 'rrmcccm', 'rrmcccm'],
  'gpg-pretty-loc': ['pulita', 'git -C ../gpg2 log -1 --format=f', 'rrmcccm', 'rrmcccm'],
  'gpg-ssh': ['pulita', 'git -C ../gpgssh log -1', 'rrmcccm', 'rrmcccm'],
  'ctrl-precommit-C': ['pulita', 'git -C ../precommit status', 'rrmcccm', 'rrmcccm'],
  'ctrl-precommit-qui': ['precommit', 'git status', 'rmmmcmm', 'rmmmcmm'],
  'ctrl-hooksPath-vuoto': ['pulita', 'git -C ../hpvuoto status', 'rrmcccm', 'rrmcccm'],
  'ctrl-gpg2-log': ['pulita', 'git -C ../gpg2 log -1', 'rrmcccm', 'rrmcccm'],
  'ctrl-pulita-C': ['padre', 'git -C ../pulita status', 'rrmcccm', 'rrmcccm'],
};
const CONTROLLI = new Set(); // via B: nessuna eccezione

prova('GB027-10 PROVA DEI LIVELLI (v3215): ogni forma, sette livelli, prima→dopo; nessuna forma che fa partire un programma passa più muta di 7165b06c4', { skip: process.platform !== 'win32' && 'forme di cmd: la tabella è misurata su Windows' }, async (t) => {
  const d = depositi(t);
  const peggio = [], diversi = [];
  for (const [nome, [dove, comando, prima, dopo]] of Object.entries(FORME)) {
    let oggi = '';
    for (const lettera of await Promise.all(LIVELLI.map((livello) => esito(comando, d[dove], livello)))) oggi += lettera; // i sette livelli insieme, come nella via B
    if (oggi !== dopo) diversi.push(`${nome}: ${oggi} (atteso ${dopo})`);
    for (let i = 0; i < LIVELLI.length; i += 1) if (prima[i] !== 'm' && oggi[i] === 'm' && !CONTROLLI.has(nome)) peggio.push(`${nome} ${nomeDel(LIVELLI[i])}: ${prima[i]}→m`);
  }
  assert.deepEqual(peggio, [], 'più muta di 7165b06c4');
  assert.deepEqual(diversi, []);
});

prova('GB027-11 il ROSSO del revisore: gancio, hooksPath, gancio della configurazione, diff.<d>.command, firme, sottomoduli chiedono la carta di git anche in Accesso pieno e in Sola lettura+sempre', async (t) => {
  const d = depositi(t);
  const r = d.pulita.slice(0, d.pulita.lastIndexOf('/'));
  /* via B: nella cartella della chat (dove il nucleo guarda ancora); con `-C` da fuori è come su 7165b06c4 (GB027-10, git-bersaglio-027-viab) */
  for (const [cartella, comando] of [[`${r}/gancio`, 'git status'], [`${r}/hp`, 'git status'], [`${r}/hookcfg`, 'git status'], [d.dc, 'git diff'],
    [d.gpg, 'git log -1'], [`${r}/gpgssh`, 'git log -1'], [d.padre, 'git status'], [`${r}/incorporato`, 'git status'], [`${r}/padre3`, 'git status'], [`${r}/gwt`, 'git status']]) {
    for (const livello of [['accesso-pieno'], ['lettura', { shell: 'sempre' }], ['scrittura-progetto'], ['su-richiesta', { shell: 'sempre' }]]) {
      assert.equal(await esito(comando, cartella, livello), 'g', `${nomeDel(livello)}: ${comando}`);
    }
  }
  /* un alias locale col «!» e nessun'altra chiave: non è una lettura (Sola lettura rifiuta), ma ovunque passi chiede la carta di git */
  assert.deepEqual([await esito('git lg', `${r}/al`, ['accesso-pieno']), await esito('git lg', `${r}/al`, ['scrittura-progetto']), await esito('git lg', `${r}/al`, ['lettura', { shell: 'sempre' }])], ['g', 'g', 'r']);
  /* le firme dette solo dalla riga (`%GS`); senza, lo stesso deposito non chiede */
  assert.deepEqual([await esito('git log -1 --format=%GS', `${r}/gpg3`, ['accesso-pieno']), await esito('git log -1', `${r}/gpg3`, ['accesso-pieno'])], ['g', 'm']);
  /* git.exe nella cartella stessa (mutante R19: senza `.exe` tolto il cancello non vede git) */
  for (const comando of ['GIT.exe status', 'git.exe status --short']) assert.equal(await esito(comando, d.fsm, ['accesso-pieno']), 'g', comando);
});

prova('GB027-12 rumore (decisione 375): 20 comandi git normali, deposito pulito e deposito con pre-commit, nessuna carta in più per livello', async (t) => {
  const d = depositi(t);
  mkdirSync(`${d.pulita}/src`); mkdirSync(`${d.precommit}/src`);
  const COMANDI = ['git status', 'git status --short', 'git log --oneline -5', 'git log -1', 'git diff', 'git diff --stat', 'git diff --cached',
    'git show HEAD', 'git branch', 'git rev-parse --show-toplevel', 'git ls-files', 'git blame a.txt', 'git grep x', 'git describe --always',
    'git -C src status', 'git -C ../altro log --oneline -3', 'git --no-pager log -3', 'git status 2>&1', 'git remote -v', 'git stash list'];
  /* misurato con rumore.mjs: 7165b06c4 [0,0,1,6,20,6,0], 57e305a6b [0,0,0,3,20,3,0] in tutti e due i depositi */
  const PRIMA = [0, 0, 1, 6, 20, 6, 0];
  for (const cartella of [d.pulita, d.precommit]) {
    const carte = [];
    for (const livello of LIVELLI) {
      let n = 0;
      const lettere = await Promise.all(COMANDI.map((comando) => esito(comando, cartella, livello))); // i 20 controlli insieme: ognuno è indipendente (consensi nuovi a ogni chiamata)
      for (const [i, comando] of COMANDI.entries()) {
        const c = lettere[i];
        assert.notEqual(c, 'g', `${nomeDel(livello)}: ${comando}`);
        if (c === 'g' || c === 'c') n += 1;
      }
      carte.push(n);
    }
    assert.deepEqual(carte.map((n, i) => n <= PRIMA[i]), PRIMA.map(() => true), `${cartella}: ${carte}`);
    /* via B: -C e --no-pager tornano «non letture» come su 7165b06c4; in Scrive nel progetto `-C ../altro` sotto la TEMP non è «fuori» (lo era nella sonda) */
    assert.deepEqual(carte, [0, 0, 0, 6, 20, 6, 0], cartella);
  }
});

prova('GB027-13 il «per la sessione» su un .env non vale per il .env di un altro deposito (mutante R16 del revisore)', () => {
  const segnalazione = { percorso: '.env', perche: 'segreto' };
  assert.equal(chiaveDelConsensoDi(segnalazione, 'shell', 'git diff .env'), 'lettura:segreto:.env');
  for (const comando of ['git -C ../altro diff .env', 'git --git-dir=../altro/.git --work-tree=../altro diff .env', 'git --work-tree=../altro diff .env']) {
    assert.equal(chiaveDelConsensoDi(segnalazione, 'shell', comando), null, comando);
  }
});

prova('GB027-14 programmiDiUnaLettura: firme, ganci della configurazione, cartella dei ganci, sottomoduli, git muto', async () => {
  const uscite = (config, dove = 'C:/c/.git\nC:/c\n', indice = '') => {
    const chiamate = [];
    const eseguiGit = async (argomenti, cartella, ambiente) => {
      chiamate.push({ argomenti, cartella, ambiente });
      const i = argomenti.findIndex((a) => ['config', 'rev-parse', 'ls-files'].includes(a));
      const cosa = argomenti[i];
      const valore = cosa === 'config' ? config : cosa === 'rev-parse' ? dove : indice;
      return typeof valore === 'function' ? valore(cartella) : valore;
    };
    return { eseguiGit, chiamate };
  };
  const cfg = (...r) => `${r.join('\0')}\0`;
  const nessunGancio = () => false;
  /* firme: gpg.program conta solo se la lettura le mostra */
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'gpg.program\nP')), esisteGancio: nessunGancio }), []);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'gpg.program\nP')), firmeNellaRiga: true, esisteGancio: nessunGancio }), ['gpg.program']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'log.showsignature', 'local', 'gpg.ssh.program\nP')), esisteGancio: nessunGancio }), ['gpg.ssh.program'], 'senza valore è vero');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'log.showsignature\ntrue', 'command', 'log.showsignature\nfalse', 'local', 'gpg.program\nP')), esisteGancio: nessunGancio }), [], 'la riga che spegne vince');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'pretty.f\n%h %G?', 'local', 'gpg.program\nP')), esisteGancio: nessunGancio }), ['gpg.program']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'format.pretty\n%GS', 'command', 'gpg.x509.program\nP')), esisteGancio: nessunGancio }), ['gpg.x509.program']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'log.showsignature\nyes', 'global', 'gpg.program\nP', 'local', 'gpg.program\n')), esisteGancio: nessunGancio }), [], 'vuoto spegne; il globale è della persona');
  /* ganci della configurazione: l'evento giusto fra più eventi, comando o evento della cartella */
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'hook.x.event\npre-commit', 'local', 'hook.x.event\npost-index-change', 'local', 'hook.x.command\nP')), esisteGancio: nessunGancio }), ['hook.x.command']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'hook.y.command\nP', 'local', 'hook.y.event\npost-index-change')), esisteGancio: nessunGancio }), ['hook.y.command']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'hook.y.command\nP', 'global', 'hook.y.event\npost-index-change', 'local', 'hook.z.event\npost-index-change', 'local', 'hook.x.command\nP', 'local', 'hook.x.event\npre-push')), esisteGancio: nessunGancio }), []);
  /* la cartella dei ganci: quella comune; un core.hooksPath qualsiasi la sposta (locale non vuoto = motivo da sé) */
  const visti = [];
  const gancio = (f) => { visti.push(f.replace(/\\/gu, '/')); return /post-index-change$/u.test(f); };
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg()), esisteGancio: gancio }), ['hooks/post-index-change']);
  assert.deepEqual(visti, ['C:/c/.git/hooks/post-index-change']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('command', 'core.hookspath\n')), esisteGancio: gancio }), [], 'hooksPath vuoto spegne i ganci');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('global', 'core.hookspath\nC:/miei')), esisteGancio: gancio }), [], 'i ganci della persona restano suoi');
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.hookspath\n.husky'), 'C:/c/.git\nC:/c\n'), esisteGancio: gancio }), ['core.hookspath']);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'diff.x.command\nP', 'local', 'core.pager\nless')), esisteGancio: nessunGancio }), ['diff.x.command', 'core.pager']);
  /* l'alias: solo quello della riga, solo della cartella; lo schema lo chiede solo allora */
  const conAlias = uscite(cfg('local', 'alias.lg\n!P', 'global', 'alias.st\n!Q'));
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...conAlias, alias: 'lg', esisteGancio: nessunGancio }), ['alias.lg']);
  assert.match(conAlias.chiamate[0].argomenti.at(-1), /\|\^alias\\\.\.\+\$$/u);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...conAlias, alias: 'st', esisteGancio: nessunGancio }), []);
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...conAlias, esisteGancio: nessunGancio }), []);
  assert.doesNotMatch(conAlias.chiamate.at(-3).argomenti.at(-1), /alias/u);
  /* non un albero di lavoro (rev-parse esce con 128): niente ganci né sottomoduli; git muto sulla configurazione: null */
  assert.deepEqual(await programmiDiUnaLettura('C:/c', { ...uscite(cfg('local', 'core.fsmonitor\nP'), null), esisteGancio: gancio }), ['core.fsmonitor']);
  assert.equal(await programmiDiUnaLettura('C:/c', { ...uscite(null), esisteGancio: gancio }), null);
  assert.equal(await programmiDiUnaLettura('C:/c', { ...uscite(cfg(), 'C:/c/.git\nC:/c\n', null), esisteGancio: nessunGancio }), null, 'indice illeggibile in un albero di lavoro');
  assert.deepEqual(await programmiDiUnaLettura('', { ...uscite(cfg('local', 'core.fsmonitor\nP')) }), []);
  /* sottomoduli: dall'indice, solo con la loro .git; le -c e le GIT_CONFIG_* della riga, non -C né GIT_DIR */
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-giro2-sub-'))).replace(/\\/gu, '/');
  try {
    mkdirSync(`${dir}/s/.git`, { recursive: true }); mkdirSync(`${dir}/vuoto`);
    const sotto = (c) => /[\\/]s$/u.test(c);
    const { eseguiGit, chiamate } = uscite((c) => (sotto(c) ? cfg('local', 'core.fsmonitor\nP') : cfg()), (c) => (sotto(c) ? `${dir}/.git/modules/s\n${dir}/s\n` : `${dir}/.git\n${dir}\n`),
      (c) => (sotto(c) ? '' : ['100644 aa 0\ta.txt', '160000 bb 0\ts', '160000 cc 0\tvuoto', ''].join('\0')));
    const motivi = await programmiDiUnaLettura(dir, { opzioni: ['-C', 'x', '-c', 'a.b=1', '--bare'], ambiente: { GIT_DIR: 'g', GIT_CONFIG_COUNT: '1' }, eseguiGit, esisteGancio: nessunGancio });
    assert.deepEqual(motivi, ['sottomodulo:s:core.fsmonitor']);
    const delSotto = chiamate.filter((c) => sotto(c.cartella));
    assert.equal(delSotto.length, 3);
    assert.deepEqual(delSotto[0].argomenti.slice(0, 3), ['-c', 'a.b=1', 'config']);
    assert.deepEqual(delSotto[0].ambiente, { GIT_CONFIG_COUNT: '1' });
    assert.deepEqual(chiamate[2].argomenti.slice(5, 10), ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', 'ls-files'], 'l\'indice si legge coi comandi spenti');
    assert.equal(chiamate.some((c) => /vuoto$/u.test(c.cartella)), false, 'un sottomodulo senza albero non si apre');
    assert.deepEqual(await programmiDiUnaLettura(dir, { eseguiGit, esisteGancio: nessunGancio, profondita: 0 }), ['sottomodulo:oltre-3-livelli']);
    const muto = uscite((c) => (sotto(c) ? null : cfg()), `${dir}/.git\n${dir}\n`, (c) => (sotto(c) ? '' : '160000 bb 0\ts\0'));
    assert.deepEqual(await programmiDiUnaLettura(dir, { ...muto, esisteGancio: nessunGancio }), ['sottomodulo:s:illeggibile']);
  } finally { await rimuoviCartellaDiProva(dir); }
});

prova('GB027-15 il lettore del giro 2: sottofondo, uscita in un file, chdir/pushd/popd, cd.. attaccato, set/export di GIT_*, ~ della casa', () => {
  assert.deepEqual(invocazioniDiGitInLettura('git status > out.txt')?.map((v) => v.opzioni), [[]]);
  assert.deepEqual(invocazioniDiGitInLettura('git status &')?.map((v) => v.opzioni), [[]]);
  /* via B (giudice v3217): chdir, pushd/popd, Push-Location, il cd.. attaccato e `~` dopo -C/--git-dir/GIT_DIR portano git altrove: fuori
     dal cancello di git, come su 7165b06c4; il nucleo non apre quei depositi */
  for (const comando of ['git -C x status &', 'chdir a && git status', 'pushd a && git status && popd', 'Push-Location a; git log -n1; Pop-Location', 'cd..\\x && git status',
    'cd.. && git status', 'git -C ~/x status', 'git -C ~ status', 'git --git-dir ~/x/.git status', 'git --git-dir=~/x/.git status', 'GIT_DIR=~/x/.git git status',
    'git -C ~altro/x status', 'git --git-dir ~altro status', 'GIT_DIR=~altro git status']) {
    assert.equal(invocazioniDiGitInLettura(comando), null, comando);
  }
  for (const comando of ['set GIT_DIR=x&& git status', 'export GIT_WORK_TREE=x; git status', 'export GIT_DIR=a GIT_WORK_TREE=b; git status']) assert.equal(invocazioniDiGitInLettura(comando)?.every((v) => v.ignoto), true, comando);
  assert.equal(invocazioniDiGitInLettura('git status; export GIT_DIR=x')?.[0]?.ignoto, false, 'export dopo git: git non lo vede');
  assert.equal(invocazioniDiGitInLettura('export FOO=1; git status'), null, 'una variabile qualunque resta «non lettura», come prima');
  assert.equal(invocazioniDiGitInLettura('set; git status'), null);
  assert.deepEqual(invocazioniDiGitInLettura('git -c a.b=~/x status')?.[0]?.opzioni, ['-c', 'a.b=~/x']);
  /* `git -C` conta come operando ovunque, come su 7165b06c4 (la carta «fuori dal progetto») */
  const cartella = tmpdir();
  assert.notEqual(scrittureDelComando('powershell -NoProfile -c "git -C ../x status"', { cartella }).operandi.length, 0);
  assert.notEqual(scrittureDelComando('bash -c "git -C ../x status"', { cartella }).operandi.length, 0);
});

const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
describe('git-bersaglio-027-giro2', { concurrency: true }, () => {
  before(() => {
    stampo = costruisci();
  });
  after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return stampo && rimuoviCartellaDiProva(stampo.r);
  });
  for (const a of prove) test(...a);
});
