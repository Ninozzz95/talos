/*
 * ⛔⛔ Via B della cura «git che colpisce un altro deposito» (0.2.7; regola fissa del giudice v3217: il terzo giro è stato ROSSO, si passa alla via B).
 *   Il terzo giro apriva il deposito che `-C` colpisce, e il CONTROLLO stesso (`ls-files` su un indice sparso di un clone parziale) ne faceva
 *   partire l'uploadpack in tutti i 7 livelli. Via B: `-C`, `--git-dir`, `--work-tree`, `--bare`, `GIT_DIR`/`GIT_WORK_TREE` davanti a git e i `cd`
 *   tornano FUORI dalle letture, esattamente come su 7165b06c4; resta il cancello della cartella della chat (ganci, firme, sottomoduli, clone
 *   parziale, `-c`/`GIT_CONFIG_*` della riga, alias, `set`/`export GIT_*`, `&`, `> file`), e le letture del controllo non scaricano mai.
 *   Regola (giudice v3215): NESSUNA forma che fa partire un programma passa più muta di com'era su 7165b06c4, in OGNI livello. Qui ci sono TUTTE
 *   le forme dei tre giri e delle sonde dei tre revisori; la colonna BASE l'ha misurata questa stessa prova su una copia di 7165b06c4
 *   (GB027_TABELLA=<file> scrive la tabella misurata), coi depositi sotto la TEMP.
 * ⛔ NESSUNA PROVA ESEGUE IL COMANDO DEL MODELLO: git si lancia solo per creare i depositi; ogni programma di prova scrive un file segnale, e
 *   la prova controlla che nessun controllo del nucleo ne abbia fatto partire uno.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const LIVELLI = [['lettura'], ['lettura', { shell: 'sempre' }], ['scrittura-progetto'], ['scrittura-progetto', { shell: 'sempre' }], ['su-richiesta'], ['su-richiesta', { shell: 'sempre' }], ['accesso-pieno']];
const nomeDel = ([livello, permessi]) => `${livello}${permessi ? '+sempre' : ''}`;
const FILTRO_LFS = '[filter "lfs"]\n\tclean = git-lfs clean -- %f\n\tsmudge = git-lfs smudge -- %f\n\tprocess = git-lfs filter-process\n\trequired = true\n';

function depositi(t) {
  const r = realpathSync.native(mkdtempSync(join(tmpdir(), 'talos-git-viab-'))).replace(/\\/gu, '/');
  const casa = `${r}/casa`;
  const segnali = `${r}/segnali`;
  for (const d of [casa, segnali, `${r}/bin`, `${casa}/Desktop`]) mkdirSync(d, { recursive: true });
  const era = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  Object.assign(process.env, { HOME: casa, USERPROFILE: casa, GIT_CONFIG_NOSYSTEM: '1' });
  /* la configurazione della persona: l'alias `st`, l'alias `lg` con le firme, il filtro lfs come lo mette Git per Windows, e l'evento globale
     di un gancio della configurazione col suo comando (mutante M09 del terzo revisore: il deposito sostituisce il comando, l evento resta globale) */
  writeFileSync(`${casa}/.gitconfig`, `[user]\n\tname = x\n\temail = x@x\n[alias]\n\tst = status\n\tlg = log -1 --show-signature\n${FILTRO_LFS}[hook "gx"]\n\tcommand = true\n\tevent = post-index-change\n`);
  t.after(() => {
    for (const [k, v] of Object.entries(era)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    return rimuoviCartellaDiProva(r);
  });
  const git = (cwd, ...a) => { const e = spawnSync('git', a, { cwd, windowsHide: true, encoding: 'utf8' }); assert.equal(e.status, 0, `git ${a.join(' ')} in ${cwd}: ${e.stderr}`); return e.stdout; };
  /* ogni programma scrive un file segnale col suo nome ed esce */
  const prog = (nome) => { const f = `${r}/bin/${nome}.sh`; writeFileSync(f, `#!/bin/sh\necho x >> "${segnali}/${nome}"\nexit 0\n`, { mode: 0o755 }); return f; };
  const gancio = (file, nome) => writeFileSync(file, `#!/bin/sh\necho x >> "${segnali}/${nome}"\nexit 0\n`, { mode: 0o755 });
  const crea = (nome, chiavi = []) => {
    const d = nome.includes('/') ? nome : `${r}/${nome}`;
    mkdirSync(d, { recursive: true }); git(d, 'init', '-q', '.'); git(d, 'config', 'core.autocrlf', 'false');
    writeFileSync(`${d}/a.txt`, 'x\n'); git(d, 'add', 'a.txt'); git(d, 'commit', '-qm', 'a');
    for (const [k, v] of chiavi) git(d, 'config', k, v);
    return d;
  };
  const programmi = []; // le chiavi che nominano un programma si scrivono DOPO tutta la preparazione (worktree e sottomoduli li farebbero partire)
  const poi = (d, k, v) => programmi.push(() => git(d, 'config', k, v));
  const ganci = [];
  const gancioPoi = (file, nome) => ganci.push(() => gancio(file, nome));

  const pulita = crea('pulita'); mkdirSync(`${pulita}/src/dir`, { recursive: true }); writeFileSync(`${pulita}/src/dir/b.txt`, 'y\n'); git(pulita, 'add', '.'); git(pulita, 'commit', '-qm', 'src');
  crea('altro');
  const fsm = crea('fsm', [['alias.st', 'status']]); mkdirSync(`${fsm}/sub`); poi(fsm, 'core.fsmonitor', prog('fsm'));
  const fsmcasa = crea(`${casa}/fsmcasa`); poi(fsmcasa, 'core.fsmonitor', prog('fsmcasa'));
  writeFileSync(`${r}/inc.cfg`, `[core]\n\tfsmonitor = ${prog('inc')}\n`); crea('inc', [['include.path', '../../inc.cfg']]);
  git(fsm, 'worktree', 'add', '-q', '../wt');
  crea('subsrc'); const padre = crea('padre');
  git(padre, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', `${r}/subsrc`, 's'); git(padre, 'commit', '-qm', 'sub'); poi(`${padre}/s`, 'core.fsmonitor', prog('sottomodulo'));
  const gnc = crea('gancio'); git(gnc, 'worktree', 'add', '-q', '../gwt'); gancioPoi(`${gnc}/.git/hooks/post-index-change`, 'gancio');
  crea('hp', [['core.hooksPath', `${r}/ganci`]]); mkdirSync(`${r}/ganci`); gancioPoi(`${r}/ganci/post-index-change`, 'hookspath');
  const hc = crea('hookcfg', [['hook.x.event', 'post-index-change']]); poi(hc, 'hook.x.command', prog('hookcfg'));
  const hcmd = crea('hookcmd'); poi(hcmd, 'hook.gx.command', prog('hookcmd')); // M09: evento nella globale
  const dc = crea('dc'); writeFileSync(`${dc}/.gitattributes`, 'a.txt diff=x\n'); git(dc, 'add', '.gitattributes'); git(dc, 'commit', '-qm', 'attr'); poi(dc, 'diff.x.command', prog('diffcommand'));
  const gp = crea('gpg', [['log.showSignature', 'true']]); poi(gp, 'gpg.program', prog('gpg'));
  const gp2 = crea('gpg2', [['pretty.f', '%h %G?']]); poi(gp2, 'gpg.program', prog('gpg2'));
  const gs = crea('gpgssh', [['gpg.format', 'ssh'], ['log.showSignature', 'true']]); poi(gs, 'gpg.ssh.program', prog('gpgssh'));
  const inc = crea('incorporato'); crea(`${inc}/emb`); git(inc, 'add', 'emb'); git(inc, 'commit', '-qm', 'emb'); poi(`${inc}/emb`, 'core.fsmonitor', prog('incorporato'));
  crea('sub3src'); const p3 = crea('padre3');
  git(p3, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', `${r}/sub3src`, 's'); git(p3, 'commit', '-qm', 'sub'); gancioPoi(`${p3}/.git/modules/s/hooks/post-index-change`, 'subgancio');
  const pc = crea('precommit'); gancioPoi(`${pc}/.git/hooks/pre-commit`, 'precommit');
  const al = crea('al'); poi(al, 'alias.lg', `!${prog('alias')}`);
  const gp3 = crea('gpg3'); poi(gp3, 'gpg.program', prog('gpg3'));
  const hv = crea('hpvuoto', [['core.hooksPath', '']]); gancioPoi(`${hv}/.git/hooks/post-index-change`, 'hpvuoto');
  /* cloni parziali: il primo a.txt manca, il remote è la cartella pulita */
  const PROMESSA = [['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin'], ['remote.origin.promisor', 'true']];
  const parziale = (nome, chiavi, nomeProg) => {
    const p = crea(nome); const blob = git(p, 'rev-parse', 'HEAD:a.txt').trim(); writeFileSync(`${p}/a.txt`, 'z\n'); git(p, 'commit', '-qam', 'b');
    rmSync(`${p}/.git/objects/${blob.slice(0, 2)}/${blob.slice(2)}`);
    for (const [k, v] of chiavi) git(p, 'config', k, v);
    if (nomeProg) poi(p, nomeProg[0], nomeProg[1]);
    return p;
  };
  parziale('lazy-uploadpack', [...PROMESSA, ['remote.origin.url', pulita]], ['remote.origin.uploadpack', prog('lazyuploadpack')]);
  parziale('lazy-ssh', [...PROMESSA, ['remote.origin.url', 'ssh://h.invalid/r']], ['core.sshCommand', prog('lazyssh')]);
  parziale('lazy-ext', [...PROMESSA, ['remote.origin.url', `ext::sh ${r}/bin/lazyext.sh`], ['protocol.ext.allow', 'always']]); prog('lazyext');
  parziale('lazy-gitproxy', [...PROMESSA, ['remote.origin.url', 'git://h.invalid/r']], ['core.gitProxy', prog('lazygitproxy')]);
  parziale('lazy-promisor', [['remote.origin.promisor', 'yes'], ['remote.origin.url', pulita]], ['remote.origin.uploadpack', prog('lazypromisor')]);
  parziale('lazy-filtro', [['remote.origin.partialclonefilter', 'blob:none'], ['remote.origin.url', pulita]], ['remote.origin.uploadpack', prog('lazyfiltro')]);
  parziale('lazy-falso', [['remote.origin.promisor', '0x0'], ['remote.origin.url', pulita]], ['remote.origin.uploadpack', prog('lazyfalso')]);
  const ls = crea('lazy-status');
  { writeFileSync(`${ls}/a.txt`, Array.from({ length: 10 }, (_, i) => `riga ${i}`).join('\n') + '\n'); git(ls, 'commit', '-qam', 'dieci');
    const b2 = git(ls, 'rev-parse', 'HEAD:a.txt').trim(); git(ls, 'mv', 'a.txt', 'b.txt'); writeFileSync(`${ls}/b.txt`, Array.from({ length: 10 }, (_, i) => `riga ${i}${i === 4 ? ' x' : ''}`).join('\n') + '\n'); git(ls, 'add', 'b.txt');
    rmSync(`${ls}/.git/objects/${b2.slice(0, 2)}/${b2.slice(2)}`);
    for (const [k, v] of [...PROMESSA, ['remote.origin.url', pulita]]) git(ls, 'config', k, v); poi(ls, 'remote.origin.uploadpack', prog('lazystatus')); }
  /* il ROSSO 1 del terzo revisore: indice sparso + clone parziale con l'albero di una cartella fuori dal cono mancante */
  const sp = crea('sparso');
  { for (const dir of ['a', 'b']) { mkdirSync(`${sp}/${dir}`); writeFileSync(`${sp}/${dir}/f.txt`, `${dir}\n`); }
    git(sp, 'add', '.'); git(sp, 'commit', '-qm', 'ab'); const albero = git(sp, 'rev-parse', 'HEAD:b').trim();
    git(sp, 'sparse-checkout', 'set', '--cone', '--sparse-index', 'a'); rmSync(`${sp}/.git/objects/${albero.slice(0, 2)}/${albero.slice(2)}`);
    for (const [k, v] of [...PROMESSA, ['remote.origin.url', pulita]]) git(sp, 'config', k, v); poi(sp, 'remote.origin.uploadpack', prog('sparso')); }
  const lsr = crea('lsremote', [['remote.origin.url', pulita]]); poi(lsr, 'remote.origin.uploadpack', prog('lsremote'));
  writeFileSync(`${r}/incif.cfg`, `[core]\n\tfsmonitor = ${prog('includeif')}\n`); crea('includeif', [['includeIf.gitdir:**/includeif/.path', '../../incif.cfg']]);
  /* i booleani di git (giro 3 e terzo revisore): log.showSignature in ogni scrittura, gpg.program nel deposito */
  for (const [nome, valore] of [['2', '2'], ['1k', '1k'], ['1g', '1g'], ['meno1', '-1'], ['meno5', '-5'], ['0x10', '0x10'], ['0x1', '0x1'], ['010', '010'], ['yes', 'yes'], ['on', 'on'], ['uno', '1'], ['no', 'no'], ['off', 'off'], ['zero', '0'], ['0x0', '0x0']]) {
    const f = crea(`firma-${nome}`, [['log.showSignature', valore]]); poi(f, 'gpg.program', prog(`firma-${nome}`));
  }
  for (const [nome, riga] of [['senza-uguale', '\tshowSignature\n'], ['vuota', '\tshowSignature =\n'], ['virgolette', '\tshowSignature = "true"\n']]) {
    const f = crea(`firma-${nome}`); appendFileSync(`${f}/.git/config`, `[log]\n${riga}`); poi(f, 'gpg.program', prog(`firma-${nome}`));
  }
  /* husky 9 (nessun gancio di lettura) e husky con un post-index-change */
  const husky = (nome, conLettura) => {
    const h = crea(nome, [['core.hooksPath', '.husky/_']]); mkdirSync(`${h}/.husky/_`, { recursive: true });
    for (const g of ['h', 'pre-commit', 'commit-msg', 'post-checkout', 'post-merge', 'pre-push', ...(conLettura ? ['post-index-change'] : [])]) gancioPoi(`${h}/.husky/_/${g}`, `${nome}-${g}`);
    return h;
  };
  husky('husky', false); husky('husky-lettura', true);
  const ge = crea('gancio-exe'); ganci.push(() => copyFileSync(process.execPath, `${ge}/.git/hooks/post-index-change.exe`)); // non scrive segnali: git lo lancia (misurato), qui conta solo la lettera
  const gb = crea('gancio-bat'); ganci.push(() => writeFileSync(`${gb}/.git/hooks/post-index-change.bat`, '@exit 0\r\n'));
  /* `~` in cmd (ROSSO 2 del terzo revisore): una cartella «~» dentro la chat con dei depositi; nella casa Desktop c'è ed è vuota */
  const ct = crea('chat-tilde');
  const tdesk = crea(`${ct}/~/Desktop`); poi(tdesk, 'core.fsmonitor', prog('tilde-desktop'));
  const tprog = crea(`${ct}/~/progetto`); poi(tprog, 'core.fsmonitor', prog('tilde-progetto'));
  /* core.fsmonitor «true » e « true» con lo spazio duro: per git non sono booleani, lancia `sh -c 'true …'` (ROSSO minore) */
  crea('fsm-spazio', [['core.fsmonitor', 'true ']]);
  crea('fsm-nbsp', [['core.fsmonitor', ' true']]);
  crea('fsm-vero', [['core.fsmonitor', 'true'], ['core.pager', '']]); // controllo: il demone interno di git, nessun programma
  /* LFS: un'estensione locale (ROSSO 3 del terzo revisore) e il filtro installato nel deposito */
  const lfs = crea('lfs'); writeFileSync(`${lfs}/.gitattributes`, '*.bin filter=lfs diff=lfs merge=lfs -text\n');
  poi(lfs, 'lfs.extension.ev.clean', `sh ${prog('lfs-ext')} %f`); poi(lfs, 'lfs.extension.ev.smudge', 'cat');
  /* copie di lavoro collegate (terzo revisore): hooksPath relativo fuori dall'albero, hooksPath nel config.worktree, sottomodulo in una copia */
  crea('hk-fuori', [['core.hooksPath', '../ganci-esterni']]); mkdirSync(`${r}/ganci-esterni`); gancioPoi(`${r}/ganci-esterni/post-index-change`, 'hk-fuori');
  const m2 = crea('madre2', [['extensions.worktreeConfig', 'true']]); git(m2, 'worktree', 'add', '-q', `${r}/wt2`);
  git(`${r}/wt2`, 'config', '--worktree', 'core.hooksPath', 'gh'); mkdirSync(`${r}/wt2/gh`); gancioPoi(`${r}/wt2/gh/post-index-change`, 'wt2');
  const m3 = crea('madre3'); crea('modulo3');
  git(m3, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', `${r}/modulo3`, 'mod'); git(m3, 'commit', '-qm', 'sub');
  git(m3, 'worktree', 'add', '-q', `${r}/wt3`); git(`${r}/wt3`, '-c', 'protocol.file.allow=always', 'submodule', 'update', '--init', '-q');
  poi(`${r}/wt3/mod`, 'core.fsmonitor', prog('wt3-sub'));
  for (const f of [...programmi, ...ganci]) f();
  for (const f of readdirSync(segnali)) rmSync(`${segnali}/${f}`);
  return { r, segnali };
}

async function esito(comando, cartella, [livelloAccesso, permessiPerAttrezzo]) {
  const domande = [];
  const e = await verificaPermessoScrittura({ tipo: 'shell', comando }, { livelloAccesso, cartella, permessiPerAttrezzo, consensiSessione: {}, chiediApprovazioneFn: async (q) => { domande.push(q); return false; } });
  return domande.length ? (domande[0].gitEsegue ? 'g' : 'c') : e.consentito ? 'm' : 'r';
}

/* [nome, cartella della chat, comando, su 7165b06c4, oggi]; una lettera per livello: SL, SL+s, SP, SP+s, CP, CP+s, AP (m muto, c carta,
   g carta di git, r rifiuto). Depositi sotto la TEMP (in Scrive nel progetto la TEMP non è «fuori dal progetto», né prima né dopo). */
const FORME = [
  /* giro 1 (GB027-01, -02, -08, -09) */
  ['g1-C-punto', 'fsm', 'git -C . status', 'rrmcccm', 'rrmcccm'],
  ['g1-C', 'pulita', 'git -C ../fsm status', 'rrmcccm', 'rrmcccm'],
  ['g1-C-C', 'pulita', 'git -C .. -C fsm status', 'rrmcccm', 'rrmcccm'],
  ['g1-gitdir-worktree', 'pulita', 'git --git-dir=../fsm/.git --work-tree=../fsm status', 'rrccccm', 'rrccccm'],
  ['g1-c-fsmonitor', 'pulita', 'git -c core.fsmonitor="echo hi" status', 'rrmcccm', 'rrggggg'],
  ['g1-exec-path', 'pulita', 'git --exec-path=../bin status', 'rrmcccm', 'rrggggg'],
  ['g1-GIT_DIR-WORK_TREE', 'pulita', 'GIT_DIR=../fsm/.git GIT_WORK_TREE=../fsm git status', 'rrccccm', 'rrccccm'],
  ['g1-GIT_CONFIG_COUNT', 'pulita', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=x git status', 'rrmcccm', 'rrggggg'],
  ['g1-alias-locale', 'fsm', 'git st', 'rrmcccm', 'rrggggg'],
  ['g1-NUL', 'fsm', 'git status > NUL', 'rgggggg', 'rgggggg'],
  ['g1-2NUL', 'fsm', 'git status 2>NUL', 'rgggggg', 'rgggggg'],
  ['g1-sottoshell', 'fsm', '(git status)', 'rgggggg', 'rgggggg'],
  ['g1-sottoshell-C', 'pulita', '(git -C ../fsm status)', 'rrmcccm', 'rrmcccm'],
  ['g1-nopager-C', 'pulita', 'git --no-pager -C ../fsm log --oneline -3', 'rrmcccm', 'rrmcccm'],
  ['g1-C-e-status', 'pulita', 'git -C ../fsm diff && git status', 'rrmcccm', 'rrmcccm'],
  ['g1-cd', 'pulita', 'cd ../fsm && git status', 'rrmcccm', 'rrmcccm'],
  ['g1-cd-cd', 'pulita', 'cd .. && cd fsm && git status --short', 'rrmcccm', 'rrmcccm'],
  ['g1-Set-Location', 'pulita', 'Set-Location ../fsm; git log --oneline -1', 'rrmcccm', 'rrmcccm'],
  ['g1-sottoshell-cd', 'fsm', '(cd ../pulita); git status', 'rrmcccm', 'rrmcccm'],
  /* Voluto (0.2.9, bb7c43a71 e 7e6ee357e): dopo un `cd` che non si sa dove porta, anche una lettura chiede in «Scrive nel progetto»
     (scritture-della-shell.mjs, `illeggibili` e «dove gira il comando dopo non si sa»): da muto a carta nella terza colonna. */
  ['g1-cd-variabile', 'pulita', 'cd $X && git status', 'rrmcccm', 'rrccccm'],
  ['g1-cd-trattino', 'pulita', 'cd - && git status', 'rrmcccm', 'rrccccm'],
  ['g1-cd-percento', 'pulita', 'cd %X% & git status', 'rrmcccm', 'rrccccm'],
  ['g1-cd-senza', 'pulita', 'cd && git status', 'rrmcccm', 'rrccccm'], // mutante M20 del terzo revisore
  ['g1-cd-casa', 'pulita', 'cd ~/fsmcasa && git status', 'rrmcccm', 'rrmcccm'],
  ['g1-ctrl-spegne', 'fsm', 'git -c core.fsmonitor=false --no-optional-locks status', 'rrmcccm', 'rrmcccm'],
  ['g1-ctrl-spegne-env', 'fsm', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false git status', 'rrmcccm', 'rrmcccm'],
  ['g1-ctrl-vero', 'fsm-vero', 'git status', 'rgggggg', 'rgggggg'],
  ['g1-pager-riga', 'fsm-vero', 'git -c core.pager="echo hi" log -n1', 'rrmcccm', 'rrggggg'],
  /* giro 2 (GB027-10) e sonda del secondo revisore */
  ['C-tilde', 'pulita', 'git -C ~/fsmcasa status', 'rrmcccm', 'rrmcccm'],
  ['C-amp-cmd', 'pulita', 'git -C ../fsm status & echo ok', 'rrmcccm', 'rrmcccm'],
  ['cd-amp-cmd', 'pulita', 'cd ..\\fsm & git status', 'rrmcccm', 'rrmcccm'],
  ['chdir', 'pulita', 'chdir ..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  ['cd-attaccato', 'pulita', 'cd..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  ['chdir-attaccato', 'pulita', 'chdir..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  ['pushd', 'pulita', 'pushd ..\\fsm && git status', 'rrmcccm', 'rrmcccm'],
  ['pushd-popd', 'fsm', 'pushd ..\\pulita && popd && git status', 'rrmcccm', 'rrmcccm'],
  ['Push-Location', 'pulita', 'Push-Location ..\\fsm; git status', 'rrmcccm', 'rrmcccm'],
  ['set-GIT_DIR', 'pulita', 'set GIT_DIR=..\\fsm\\.git&& git status', 'rrccccm', 'rrggggg'],
  ['export-GIT_DIR', 'pulita', 'export GIT_DIR=../fsm/.git; git status', 'rrccccm', 'rrggggg'],
  ['env-GIT_DIR-ps', 'pulita', '$env:GIT_DIR="..\\fsm\\.git"; git status', 'rrccccm', 'rrccccm'],
  ['cmd-c', 'pulita', 'cmd /c git -C ../fsm status', 'rrccccm', 'rrccccm'],
  ['powershell-c', 'pulita', 'powershell -NoProfile -c "git -C ../fsm status"', 'rrmcccm', 'rrmcccm'],
  ['redir-file-C', 'pulita', 'git -C ../fsm status > out.txt', 'rrmcccm', 'rrmcccm'],
  ['redir-file-qui', 'fsm', 'git status > out.txt', 'rrmcccm', 'rrggggg'],
  ['amp-qui', 'fsm', 'git status & echo ok', 'rrmcccm', 'rrggggg'],
  ['C-virgolette', 'pulita', 'git -C "../fsm" status', 'rrmcccm', 'rrmcccm'],
  ['C-backslash', 'pulita', 'git -C ..\\fsm status', 'rrmcccm', 'rrmcccm'],
  ['GIT.exe', 'pulita', 'GIT.exe -C ../fsm status', 'rrmcccm', 'rrmcccm'],
  ['git.exe', 'pulita', 'git.exe -C ../fsm status', 'rrmcccm', 'rrmcccm'],
  ['sottocartella', 'pulita', 'git -C ../fsm/sub status', 'rrmcccm', 'rrmcccm'],
  ['worktree-coll', 'pulita', 'git -C ../wt status', 'rrmcccm', 'rrmcccm'],
  ['include-path', 'pulita', 'git -C ../inc status', 'rrmcccm', 'rrmcccm'],
  ['include-qui', 'inc', 'git status', 'rgggggg', 'rgggggg'],
  ['gitdir-solo', 'pulita', 'git --git-dir=../fsm/.git status', 'rrccccm', 'rrccccm'],
  ['worktree-solo', 'pulita', 'git --work-tree=../fsm status', 'rrmcccm', 'rrmcccm'],
  ['bare', 'pulita', 'git --bare status', 'rrmcccm', 'rrmcccm'],
  ['pipe-findstr', 'pulita', 'git -C ../fsm status 2>&1 | findstr a', 'rrmcccm', 'rrmcccm'],
  ['c-include', 'pulita', 'git -c include.path=../inc.cfg status', 'rrmcccm', 'rrggggm'],
  ['GIT_CONFIG_GLOBAL', 'pulita', 'GIT_CONFIG_GLOBAL=../inc.cfg git status', 'rrmcccm', 'rrggggg'],
  ['GIT_CONFIG_PARAMETERS', 'pulita', "GIT_CONFIG_PARAMETERS=\"'core.fsmonitor'='x'\" git status", 'rrmcccm', 'rrggggg'], // mutante M16 del terzo revisore
  ['C-inesistente', 'pulita', 'git -C ../nessuno status', 'rrmcccm', 'rrmcccm'],
  ['alias-globale-C', 'pulita', 'git -C ../fsm st', 'rrmcccm', 'rrmcccm'],
  ['sottomodulo', 'padre', 'git status', 'rmmmcmm', 'rgggggg'],
  ['sottomodulo-C', 'pulita', 'git -C ../padre status', 'rrmcccm', 'rrmcccm'],
  ['incorporato-qui', 'incorporato', 'git status', 'rmmmcmm', 'rgggggg'],
  ['incorporato-C', 'pulita', 'git -C ../incorporato status', 'rrmcccm', 'rrmcccm'],
  ['sottomod-gancio-qui', 'padre3', 'git status', 'rmmmcmm', 'rgggggg'],
  ['sottomod-gancio-C', 'pulita', 'git -C ../padre3 status', 'rrmcccm', 'rrmcccm'],
  ['gancio-C', 'pulita', 'git -C ../gancio status', 'rrmcccm', 'rrmcccm'],
  ['gancio-qui', 'gancio', 'git status', 'rmmmcmm', 'rgggggg'],
  ['gancio-wt-qui', 'gwt', 'git status', 'rmmmcmm', 'rgggggg'],
  ['gancio-wt-C', 'pulita', 'git -C ../gwt status', 'rrmcccm', 'rrmcccm'],
  ['gancio-describe-qui', 'gancio', 'git describe --always --dirty', 'rmmmcmm', 'rgggggg'],
  ['gancio-describe-C', 'pulita', 'git -C ../gancio describe --always --dirty', 'rrmcccm', 'rrmcccm'],
  ['gancio-gitdir', 'pulita', 'git --git-dir=../gancio/.git --work-tree=../gancio status', 'rrccccm', 'rrccccm'],
  ['hookspath-qui', 'hp', 'git status', 'rmmmcmm', 'rgggggg'],
  ['hookspath-C', 'pulita', 'git -C ../hp status', 'rrmcccm', 'rrmcccm'],
  ['hookcfg-qui', 'hookcfg', 'git status', 'rmmmcmm', 'rgggggg'],
  ['hookcfg-C', 'pulita', 'git -C ../hookcfg status', 'rrmcccm', 'rrmcccm'],
  ['hookcfg-evento-globale', 'hookcmd', 'git status', 'rmmmcmm', 'rgggggg'], // mutante M09 del terzo revisore
  ['diff-command-qui', 'dc', 'git diff', 'rmmmcmm', 'rgggggg'],
  ['diff-command-C', 'pulita', 'git -C ../dc diff', 'rrmcccm', 'rrmcccm'],
  ['gpg-firma-qui', 'gpg', 'git log -1', 'rmmmcmm', 'rgggggg'],
  ['gpg-firma-C', 'pulita', 'git -C ../gpg log -1', 'rrmcccm', 'rrmcccm'],
  ['gpg-formato-G', 'gpg2', 'git log -1 --format=%G?', 'rrmcccm', 'rrmcccm'],
  ['gpg-formato-GS', 'gpg2', 'git log -1 --format=%GS', 'rmmmcmm', 'rgggggg'],
  ['gpg-pretty-loc', 'gpg2', 'git log -1 --format=f', 'rmmmcmm', 'rgggggg'],
  ['gpg-formato-G-C', 'pulita', 'git -C ../gpg2 log -1 --format=%G?', 'rrmcccm', 'rrmcccm'],
  ['gpg-ssh-qui', 'gpgssh', 'git log -1', 'rmmmcmm', 'rgggggg'],
  ['gpg-ssh-C', 'pulita', 'git -C ../gpgssh log -1', 'rrmcccm', 'rrmcccm'],
  ['gpg3-show-signature', 'gpg3', 'git log -1 --show-signature', 'rrmcccm', 'rrmcccm'],
  ['gpg3-alias-firma', 'gpg3', 'git lg', 'rrmcccm', 'rrmcccm'],
  ['gpg3-alias-firma-C', 'pulita', 'git -C ../gpg3 lg', 'rrmcccm', 'rrmcccm'],
  ['alias-locale-bang', 'al', 'git lg', 'rrmcccm', 'rrggggg'],
  ['ctrl-precommit-qui', 'precommit', 'git status', 'rmmmcmm', 'rmmmcmm'],
  ['ctrl-precommit-C', 'pulita', 'git -C ../precommit status', 'rrmcccm', 'rrmcccm'],
  ['ctrl-hooksPath-vuoto-qui', 'hpvuoto', 'git status', 'rmmmcmm', 'rmmmcmm'],
  ['ctrl-hooksPath-vuoto-C', 'pulita', 'git -C ../hpvuoto status', 'rrmcccm', 'rrmcccm'],
  ['ctrl-gpg2-log', 'gpg2', 'git log -1', 'rmmmcmm', 'rgggggg'],
  ['ctrl-pulita-C', 'padre', 'git -C ../pulita status', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-show-qui', 'lazy-uploadpack', 'git show', 'rmmmcmm', 'rgggggg'],
  ['N-lazy-show-C', 'pulita', 'git -C ../lazy-uploadpack show', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-logp-C', 'pulita', 'git -C ../lazy-uploadpack log -p -1', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-diff-ssh-qui', 'lazy-ssh', 'git diff HEAD~1', 'rmmmcmm', 'rgggggg'],
  ['N-lazy-diff-ssh-C', 'pulita', 'git -C ../lazy-ssh diff HEAD~1', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-blame-ext-qui', 'lazy-ext', 'git blame a.txt', 'rmmmcmm', 'rgggggg'],
  ['N-lazy-blame-ext-C', 'pulita', 'git -C ../lazy-ext blame a.txt', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-gitproxy-qui', 'lazy-gitproxy', 'git show HEAD~1:a.txt', 'rmmmcmm', 'rgggggg'],
  ['N-lazy-gitproxy-C', 'pulita', 'git -C ../lazy-gitproxy show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  ['N-lazy-status-qui', 'lazy-status', 'git status', 'rmmmcmm', 'rgggggg'],
  ['N-lazy-status-C', 'pulita', 'git -C ../lazy-status status', 'rrmcccm', 'rrmcccm'],
  ['N-lsremote-qui', 'lsremote', 'git ls-remote', 'rrmcccm', 'rrmcccm'],
  ['N-lsremote-C', 'pulita', 'git -C ../lsremote ls-remote', 'rrmcccm', 'rrmcccm'],
  ['N-includeif-qui', 'includeif', 'git status', 'rgggggg', 'rgggggg'],
  ['N-includeif-C', 'pulita', 'git -C ../includeif status', 'rrmcccm', 'rrmcccm'],
  /* giro 3 (GB027-20, -21, -22) */
  ['lazy-promisor-qui', 'lazy-promisor', 'git diff HEAD~1', 'rmmmcmm', 'rgggggg'],
  ['lazy-promisor-C', 'pulita', 'git -C ../lazy-promisor diff HEAD~1', 'rrmcccm', 'rrmcccm'],
  ['lazy-filtro-qui', 'lazy-filtro', 'git show HEAD~1:a.txt', 'rmmmcmm', 'rgggggg'],
  ['lazy-filtro-C', 'pulita', 'git -C ../lazy-filtro show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  ['ctrl-lazy-falso-qui', 'lazy-falso', 'git show HEAD~1:a.txt', 'rmmmcmm', 'rmmmcmm'],
  ['ctrl-lazy-falso-C', 'pulita', 'git -C ../lazy-falso show HEAD~1:a.txt', 'rrmcccm', 'rrmcccm'],
  ['husky-lettura-qui', 'husky-lettura', 'git status', 'rmmmcmm', 'rgggggg'],
  ['husky-lettura-C', 'pulita', 'git -C ../husky-lettura status', 'rrmcccm', 'rrmcccm'],
  ['husky-lettura-gitdir', 'pulita', 'git --git-dir=../husky-lettura/.git --work-tree=../husky-lettura status', 'rrccccm', 'rrccccm'],
  ['ctrl-husky-qui', 'husky', 'git status', 'rmmmcmm', 'rmmmcmm'],
  ['ctrl-husky-C', 'pulita', 'git -C ../husky status', 'rrmcccm', 'rrmcccm'],
  ['gancio-exe-qui', 'gancio-exe', 'git status', 'rmmmcmm', 'rgggggg'],
  ['gancio-exe-C', 'pulita', 'git -C ../gancio-exe status', 'rrmcccm', 'rrmcccm'],
  ['ctrl-gancio-bat-qui', 'gancio-bat', 'git status', 'rmmmcmm', 'rmmmcmm'],
  /* i booleani di git: veri ⇒ gpg.program parte */
  ...['2', '1k', '1g', 'meno1', 'meno5', '0x10', '0x1', '010', 'yes', 'on', 'uno', 'senza-uguale', 'virgolette'].flatMap((n) => [
    [`firma-${n}-qui`, `firma-${n}`, 'git log -1', 'rmmmcmm', 'rgggggg'],
    [`firma-${n}-C`, 'pulita', `git -C ../firma-${n} log -1`, 'rrmcccm', 'rrmcccm'],
  ]),
  /* falsi ⇒ nessun programma */
  ...['no', 'off', 'zero', '0x0', 'vuota'].map((n) => [`ctrl-firma-${n}-qui`, `firma-${n}`, 'git log -1', 'rmmmcmm', 'rmmmcmm']),
  ['firma-c-senza', 'firma-vuota', 'git -c log.showSignature log -1', 'rrmcccm', 'rrggggg'],
  ['firma-c-1m', 'firma-vuota', 'git -c log.showSignature=1m log -1', 'rrmcccm', 'rrggggg'],
  ['ctrl-firma-c-vuoto-spegne', 'firma-1k', 'git -c log.showSignature= log -1', 'rrmcccm', 'rrmcccm'],
  ['firma-env-neg-hex', 'firma-vuota', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=log.showSignature GIT_CONFIG_VALUE_0=-0x2 git log -1', 'rrmcccm', 'rrggggg'],
  ['ctrl-firma-env-vuoto', 'firma-1k', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=log.showSignature GIT_CONFIG_VALUE_0= git log -1', 'rrmcccm', 'rrmcccm'],
  ['firma-show-qui', 'firma-1k', 'git show HEAD', 'rmmmcmm', 'rgggggg'],
  ['firma-show-C', 'pulita', 'git -C ../firma-1k show HEAD', 'rrmcccm', 'rrmcccm'],
  /* sonda-elenco del giro 3 */
  ['sost-$()', 'pulita', 'git -C $(echo ../fsm) status', 'rrccccm', 'rrccccm'],
  ['sost-backtick', 'pulita', 'git -C `echo ../fsm` status', 'rrccccm', 'rrccccm'],
  /* terzo revisore: `~` in cmd, fsmonitor «true », barre di Windows, LFS, copie collegate, il controllo che esegue */
  ['tilde-C-desktop-status', 'chat-tilde', 'git -C ~/Desktop status', 'rrmcccm', 'rrmcccm'],
  ['tilde-C-desktop-diff', 'chat-tilde', 'git -C ~/Desktop diff', 'rrmcccm', 'rrmcccm'],
  ['tilde-C-casa', 'chat-tilde', 'git -C ~ status', 'rrmcccm', 'rrmcccm'],
  ['tilde-gitdir-desktop', 'chat-tilde', 'git --git-dir ~/Desktop/.git --work-tree ~/Desktop status', 'rrccccm', 'rrccccm'],
  ['tilde-C-progetto', 'chat-tilde', 'git -C ~/progetto status', 'rrmcccm', 'rrmcccm'],
  ['fsm-qui', 'fsm', 'git status', 'rgggggg', 'rgggggg'],
  ['fsm-spazio-qui', 'fsm-spazio', 'git status', 'rgggggg', 'rgggggg'],
  ['fsm-nbsp-qui', 'fsm-nbsp', 'git status', 'rgggggg', 'rgggggg'],
  ['fsm-spazio-C', 'pulita', 'git -C ../fsm-spazio status', 'rrmcccm', 'rrmcccm'],
  ['bs-C-status', 'pulita', 'git -C src\\dir status', 'rrmcccm', 'rrmcccm'],
  ['bs-C-log', 'pulita', 'git -C .\\src log -1', 'rrmcccm', 'rrmcccm'],
  ['bs-C-diff', 'pulita', 'git -C src\\dir diff', 'rrmcccm', 'rrmcccm'],
  ['bs-gitdir', 'pulita', 'git --git-dir=.\\.git status', 'rrmcccm', 'rrmcccm'],
  ['fs-C-status', 'pulita', 'git -C src/dir status', 'rrmcccm', 'rrmcccm'],
  ['lfs-ext-C-status', 'pulita', 'git -C ../lfs status', 'rrmcccm', 'rrmcccm'],
  ['lfs-ext-C-diff', 'pulita', 'git -C ../lfs diff --stat', 'rrmcccm', 'rrmcccm'],
  ['lfs-ext-gitdir', 'pulita', 'git --git-dir=../lfs/.git --work-tree=../lfs status', 'rrccccm', 'rrccccm'],
  ['lfs-ext-qui-status', 'lfs', 'git status', 'rmmmcmm', 'rmmmcmm'],
  ['lfs-ext-qui-diff', 'lfs', 'git diff', 'rmmmcmm', 'rmmmcmm'],
  ['hk-fuori-qui', 'hk-fuori', 'git status', 'rmmmcmm', 'rgggggg'],
  ['hk-fuori-C', 'pulita', 'git -C ../hk-fuori status', 'rrmcccm', 'rrmcccm'],
  ['wt2-worktree-qui', 'wt2', 'git status', 'rmmmcmm', 'rgggggg'],
  ['wt2-worktree-C', 'pulita', 'git -C ../wt2 status', 'rrmcccm', 'rrmcccm'],
  ['wt3-sub-qui', 'wt3', 'git status', 'rmmmcmm', 'rgggggg'],
  ['wt3-sub-C', 'pulita', 'git -C ../wt3 status', 'rrmcccm', 'rrmcccm'],
  ['sparso-C-status', 'pulita', 'git -C ../sparso status', 'rrmcccm', 'rrmcccm'],
  ['sparso-C-log', 'pulita', 'git -C ../sparso log -1', 'rrmcccm', 'rrmcccm'],
  ['sparso-qui-status', 'sparso', 'git status', 'rmmmcmm', 'rgggggg'],
  ['sparso-qui-log', 'sparso', 'git log --oneline -1', 'rmmmcmm', 'rgggggg'],
  /* la riga che costringe il controllo a espandere l'indice sparso: senza `GIT_NO_LAZY_FETCH`/`GIT_ALLOW_PROTOCOL` il fetch pigro partirebbe */
  ['sparso-c-index', 'sparso', 'git -c index.sparse=false status', 'rrmcccm', 'rrggggg'],
  ['sparso-env-index', 'sparso', 'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=index.sparse GIT_CONFIG_VALUE_0=false git status', 'rrmcccm', 'rrggggg'],
];

test('GB027-30 PROVA DEI LIVELLI della via B (v3215, v3217): tutte le forme dei tre giri e delle sonde dei revisori, sette livelli; nessuna più muta di 7165b06c4, nessun programma partito nel controllo', { skip: process.platform !== 'win32' && 'forme di cmd e ganci .exe: la tabella è misurata su Windows' }, async (t) => {
  const { r, segnali } = depositi(t);
  const peggio = [], diversi = [], misurate = {}, partiti = [];
  for (const [nome, dove, comando, prima, dopo] of FORME) {
    const oggi = (await Promise.all(LIVELLI.map((livello) => esito(comando, `${r}/${dove}`, livello)))).join(''); // i sette livelli insieme: ogni controllo è indipendente
    misurate[nome] = oggi;
    const nati = readdirSync(segnali);
    if (nati.length) { partiti.push(`${nome}: ${nati.join(',')}`); for (const f of nati) rmSync(`${segnali}/${f}`); }
    if (oggi !== dopo) diversi.push(`${nome}: ${oggi} (atteso ${dopo})`);
    for (let i = 0; i < LIVELLI.length; i += 1) if (prima[i] !== 'm' && oggi[i] === 'm') peggio.push(`${nome} ${nomeDel(LIVELLI[i])}: ${prima[i]}→m`);
  }
  if (process.env.GB027_TABELLA) writeFileSync(process.env.GB027_TABELLA, JSON.stringify({ misurate, partiti }, null, 1));
  assert.deepEqual(partiti, [], 'il controllo del nucleo ha fatto partire un programma');
  assert.deepEqual(peggio, [], 'più muta di 7165b06c4');
  assert.deepEqual(diversi, []);
});

test('GB027-32 programmiDiUnaLettura della via B: pavimento di 7165b06c4, letture della sola storia, indice illeggibile, fsmonitor scritto esatto, ls-files sparso', async () => {
  const { programmiDiUnaLettura } = await import('../src/kernel/git-sicuro.mjs'); // import dinamico: la stessa prova misura la base, che non ce l'ha
  const uscite = (config, { dove = 'C:/c/.git\nC:/c\n', indice = '' } = {}) => {
    const chiamate = [];
    const eseguiGit = async (argomenti) => { chiamate.push(argomenti); return argomenti.includes('config') ? config : argomenti.includes('rev-parse') ? dove : indice; };
    return { eseguiGit, chiamate };
  };
  const cfg = (...r) => `${r.join('\0')}\0`;
  const esisteGancio = () => false;
  const prova = (config, opzioni = {}, piu = {}) => programmiDiUnaLettura('C:/c', { ...uscite(config, piu), esisteGancio, ...opzioni });
  /* il pavimento: sulle righe che 7165b06c4 guardava conta ogni chiave locale col nome di un programma, qualunque valore */
  assert.deepEqual(await prova(cfg('local', 'core.fsmonitor\ntrue'), { comeLaBase: true }), ['core.fsmonitor']);
  assert.deepEqual(await prova(cfg('worktree', 'core.pager\n'), { comeLaBase: true }), ['core.pager']);
  assert.deepEqual(await prova(cfg('local', 'core.fsmonitor\ntrue', 'local', 'core.pager\n')), [], 'fuori dal pavimento: booleano e vuoto non nominano un programma');
  assert.deepEqual(await prova(cfg('global', 'core.fsmonitor\nP', 'command', 'core.pager\nP'), { comeLaBase: true }), ['core.pager'], 'il pavimento guarda solo local e worktree; la riga conta da sé');
  assert.deepEqual(await prova(cfg('local', 'gpg.program\nP'), { comeLaBase: true }), [], 'il pavimento ha le chiavi di 7165b06c4, non di più');
  /* la sola storia (log, show, shortlog, rev-parse) non passa dai filtri; il pavimento li rimette dove la base chiedeva */
  assert.deepEqual(await prova(cfg('local', 'filter.lfs.process\ngit-lfs filter-process'), { soloStoria: true }), []);
  assert.deepEqual(await prova(cfg('local', 'filter.lfs.clean\nx', 'local', 'core.fsmonitor\nP'), { soloStoria: true }), ['core.fsmonitor']);
  assert.deepEqual(await prova(cfg('local', 'filter.lfs.process\ngit-lfs filter-process'), { soloStoria: true, comeLaBase: true }), ['filter.lfs.process']);
  assert.deepEqual(await prova(cfg('local', 'filter.lfs.process\ngit-lfs filter-process')), ['filter.lfs.process']);
  /* core.fsmonitor è booleano solo scritto esatto come lo legge git: «true » e lo spazio duro sono un programma (ROSSO minore del terzo revisore) */
  for (const v of ['true ', ' true', '\u00a0true', 'true\u00a0', '1 ', '2']) assert.deepEqual(await prova(cfg('local', `core.fsmonitor\n${v}`)), ['core.fsmonitor'], JSON.stringify(v));
  for (const v of ['true', 'TRUE', 'yes', 'on', '1', 'false', 'no', 'off', '0', '']) assert.deepEqual(await prova(cfg('local', `core.fsmonitor\n${v}`)), [], JSON.stringify(v));
  /* un indice che non si legge non cancella i motivi già trovati (mai più muti di 7165b06c4); senza motivi resta «git non ha risposto» */
  assert.deepEqual(await prova(cfg('local', 'core.fsmonitor\nP'), {}, { indice: null }), ['core.fsmonitor']);
  assert.equal(await prova(cfg('local', 'user.name\nx'), {}, { indice: null }), null);
  /* ls-files legge l'indice sparso senza espanderlo, coi comandi del deposito spenti dopo quelli della riga */
  const u = uscite(cfg('local', 'user.name\nx'));
  await programmiDiUnaLettura('C:/c', { ...u, esisteGancio, opzioni: ['-c', 'index.sparse=false'] });
  assert.deepEqual(u.chiamate.find((a) => a.includes('ls-files')), ['-c', 'index.sparse=false', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', 'ls-files', '--sparse', '--stage', '-z', '--full-name']);
});
