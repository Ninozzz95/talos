/*
 * Git senza i comandi della configurazione del repository — `PROPOSTA-GIT-SICURO-2026-10-31.md` (Desktop, revisione 2; OK della CLI,
 * correzioni del Mobile accolte; Performance in attesa al momento della scrittura).
 *
 * ⛔ Il difetto, MISURATO il 31/10/2026 con Git 2.55.0.windows.3: una cartella COPIATA (zip, rsync, cartella condivisa) porta il suo
 *   `.git/config`, e alcune chiavi sono COMANDI che Git esegue da solo — `core.fsmonitor` a ogni `git status`, `filter.<n>.clean` a
 *   `status`/`diff`/`add`, `diff.<n>.textconv` a `diff`. `statoGit` di TALOS (ogni inizio giro) ha eseguito un `core.fsmonitor`.
 *   Stato dell'arte: GitHub Copilot CLI CVE-2026-45033 (chiavi eseguibili di un repo scoperto, cura con `safe.bareRepository=explicit`
 *   via `GIT_CONFIG_COUNT`); TruffleHog CVE-2025-41390 (Talos: sovrascrivere le chiavi da riga di comando; Red Hat: colpisce i repo
 *   copiati file per file, non i cloni).
 *
 * La cura, più stretta di quelle e senza rompere LFS: si neutralizzano le chiavi eseguibili con ambito `local` o `worktree` (quelle che
 *   arrivano con la cartella), lette con `--show-scope` su TUTTI gli ambiti — ⛔ mai con `--local`, che non segue le inclusioni
 *   (misurato dal Desktop e dal Mobile: una chiave in `include.path` sparisce con `--local`, con `--show-scope` risulta `local`).
 *   Le `system` (Git per Windows porta `filter.lfs.*`) e le `global` della persona restano: sono sue. Leggere la configurazione non
 *   esegue niente. In più, sempre, `SEMPRE_NELLE_LETTURE` (sottomoduli, repo nudi, firma di `log`).
 *
 * Forma chiesta dalla CLI (31/10): `ambienteGitSicuro` restituisce le sole AGGIUNTE all'ambiente, in coda a un `GIT_CONFIG_COUNT` già
 *   presente (mai sovrascritto); `ARGOMENTI_DIFF_SICURI` per diff/show/log; `chiaviEseguibiliLocali` per il classificatore;
 *   `cartellaGitDelComando` per `-C`.
 */
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { ambienteSenzaVariabiliDelServer } from '../ambiente-solo-server.mjs';

export const ARGOMENTI_DIFF_SICURI = Object.freeze(['--no-textconv', '--no-ext-diff']);

/* Revisione 2: la lista INTERA delle chiavi che eseguono un comando (documentazione di git-config), non solo quelle viste. */
export const SCHEMA_CHIAVI_ESEGUIBILI = [
  '^(core\\.(fsmonitor|hookspath|pager|editor|sshcommand|askpass)',
  'credential\\.helper',
  'diff\\.external',
  'diff\\..+\\.(command|textconv)',
  'filter\\..+\\.(clean|smudge|process)',
  'gpg\\.program',
  'gpg\\..+\\.program',
  'merge\\..+\\.driver',
  'sequence\\.editor',
  'pager\\..+)$',
].join('|');
/* Per la carta della shell (lavoro 06g): lo stesso elenco, più le chiavi che avviano un programma solo quando la persona usa git
   (alias col «!», inclusioni di un altro file, aiutanti per indirizzo). Non entrano sopra: spegnerle con `-c` cambierebbe le letture. */
export const SCHEMA_CHIAVI_DA_CARTA = `^(?:alias\\..+|include\\.path|includeif\\..+\\.path|credential\\..+\\.helper|core\\.gitproxy)$|${SCHEMA_CHIAVI_ESEGUIBILI}`;

/* Sempre, nelle letture automatiche (revisione 2): un repo nudo non si scopre da solo (Copilot CLI); i sottomoduli non si guardano
   (Mobile, misurato: il fsmonitor di un sottomodulo lo esegue lo `status` del padre, che non ha chiavi sue); `log` non verifica firme
   (`gpg.program`). Revisione 3 (Mobile, misurato; `add` misurato dal Desktop): i GANCI copiati con la cartella in `.git/hooks`
   (`post-index-change` parte già con uno `status` che riscrive l'indice, e con `git add` dei punti di ripristino) non hanno nessuna
   chiave da leggere ⇒ `core.hooksPath` vuoto SEMPRE, non solo quando è locale. */
export const SEMPRE_NELLE_LETTURE = Object.freeze([
  Object.freeze(['core.hooksPath', '']),
  Object.freeze(['safe.bareRepository', 'explicit']),
  Object.freeze(['diff.ignoreSubmodules', 'all']),
  Object.freeze(['log.showSignature', 'false']),
]);

/* Giro 6 della riga 78 (verifica R5 ROSSA): oltre alle chiavi che ESEGUONO, quelle che fanno LEGGERE a git un file nominato dalla
   configurazione. Un `core.attributesFile` o un `mailmap.file` fuori dal progetto finiva nella risposta di `git log` (stderr degli
   attributi, autore del mailmap). Al lancio delle letture su richiesta si spengono TUTTE quelle che una lettura apre (elenco controllato
   contro `git help --config` da R78-82); misurato con Git 2.55.0.windows.3 che il vuoto spegne, salvo `diff.orderFile` (vuoto = errore
   fatale: /dev/null) e `log.mailmap` (booleano, spegne anche `mailmap.blob` e il .mailmap). `include.path` vuoto da riga è un errore
   fatale: le inclusioni della cartella le ferma già la sonda della .git (`[include` = carta). */
export const CHIAVI_DEI_FILE_SPENTE = Object.freeze([
  ['core.attributesFile', ''], ['core.excludesFile', ''], ['mailmap.file', ''], ['mailmap.blob', ''], ['log.mailmap', 'false'],
  ['diff.orderFile', '/dev/null'], ['commit.template', ''], ['blame.ignoreRevsFile', ''], ['gpg.ssh.allowedSignersFile', ''],
  ['gpg.ssh.revocationFile', ''],
].map((c) => Object.freeze(c)));
/* Difesa doppia: le chiavi il cui valore è un PERCORSO che una lettura può aprire. Con `soloNellaCartella` uno che esce dalla cartella
   (assoluto, ~, %(prefix), .., una giunzione o un hardlink lungo la strada) è un motivo di carta, anche se il lancio lo spegne.
   Gruppi semplici: lo schema va anche a `git config --get-regexp` (regex POSIX estese, niente `(?:`). */
export const SCHEMA_CHIAVI_DEI_FILE = '^(core\\.(attributesfile|excludesfile|hookspath|worktree)|mailmap\\.file|commit\\.template|blame\\.ignorerevsfile|diff\\.orderfile|gpg\\.ssh\\.(allowedsignersfile|revocationfile)|include\\.path|includeif\\..+\\.path|submodule\\..+\\.gitdir)$';
const CHIAVE_DEI_FILE = new RegExp(SCHEMA_CHIAVI_DEI_FILE, 'u');
/** Il valore di una chiave dei file resta nella cartella: relativo vale sia dalla radice sia dalla .git (dove git lancia le letture). */
function fileNellaCartella(cartella, valore) {
  if (valore === '') return true; // vuoto spegne
  if (valore === null || /^(?:~|%\()/u.test(valore)) return false;
  const radice = path.resolve(cartella);
  const candidati = path.isAbsolute(valore) ? [valore] : [path.resolve(radice, valore), path.resolve(radice, '.git', valore)];
  return candidati.every((c) => {
    const rel = path.relative(radice, path.resolve(c));
    if (rel.startsWith('..') || path.isAbsolute(rel)) return false;
    let qui = radice;
    for (const parte of rel.split(path.sep).filter(Boolean)) {
      qui = path.join(qui, parte);
      let s;
      try { s = lstatSync(qui); } catch (e) { return e?.code === 'ENOENT' || e?.code === 'ENOTDIR'; } // un file che non c'è non si legge
      if (s.isSymbolicLink() || (s.isFile() && s.nlink > 1)) return false;
    }
    return true;
  });
}

const AMBITI_DELLA_CARTELLA = new Set(['local', 'worktree']);
const TEMPO_MASSIMO_MS = 4_000;

/** `git config --show-scope --null --name-only` ⇒ [{ ambito, chiave }] (coppie separate da NUL). */
export function leggiChiaviConAmbito(testo) {
  const pezzi = String(testo ?? '').split('\0');
  const fuori = [];
  for (let i = 0; i + 1 < pezzi.length; i += 2) {
    const ambito = pezzi[i].trim();
    const chiave = pezzi[i + 1].trim().toLowerCase();
    if (ambito && chiave) fuori.push({ ambito, chiave });
  }
  return fuori;
}

/* ⛔ Via B della cura 0.2.7 (ROSSO 1 del terzo giro, giudice v3217): una lettura di controllo non scarica MAI. Con un indice sparso e un clone
   parziale, `ls-files` espandeva l'indice, leggeva un albero mancante e il fetch pigro faceva partire `remote.<r>.uploadpack` della cartella
   durante il CONTROLLO, in tutti i 7 livelli. `GIT_NO_LAZY_FETCH=1` (Git 2.44+) fa fallire subito l'oggetto mancante; `GIT_ALLOW_PROTOCOL`
   vuoto nega ogni trasporto anche ai git più vecchi (file, ssh, ext::). Come Hermes (`hermes_cli/_subprocess_compat.py:303-308`) e Codex
   (`codex-rs/tui/src/get_git_diff.rs:58-62`). Vengono DOPO l'ambiente della riga: la riga non li toglie. */
const SENZA_RETE = Object.freeze({ GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' });
/** Git lanciato SENZA shell: `null` se non c'è o non risponde (mai un'eccezione); codice 1 = nessuna chiave, la risposta normale. */
export function eseguiGitReale(argomenti, cartella, ambienteDellaRiga = {}) {
  return new Promise((risolvi) => {
    let figlio;
    try {
      /* ⛔ 17/09/2026 (A-bis, SPAWN-AMBIENTE-01; rosso nella suite del blocco del 31/10): `env` dichiarato come negli altri lanci di git
         (`workspace-info.mjs`) — senza, la lettura delle chiavi ereditava l'ambiente INTERO del server, token e chiavi compresi. */
      figlio = spawn('git', argomenti, { cwd: cartella, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...ambienteSenzaVariabiliDelServer(), ...ambienteDellaRiga, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', ...SENZA_RETE } }); // 0.2.7: l'ambiente che la riga dà a git (GIT_CONFIG_*); via B: mai un fetch
    } catch { risolvi(null); return; }
    const pezzi = [];
    const orologio = setTimeout(() => { try { figlio.kill(); } catch { /* già uscito */ } }, TEMPO_MASSIMO_MS);
    /* ⛔ L-2 (come `guardie-attese-e-lavoro.mjs`, misurato da R26-LUNGA): con una cartella oltre i 260 caratteri git non parte e i canali
       emettono `read ENOTCONN`; senza chi li ascolta l'errore non è gestito e cade l'INTERO processo. */
    figlio.stdout.on('error', () => {});
    figlio.stderr.on('error', () => {});
    figlio.stdout.on('data', (d) => pezzi.push(d));
    figlio.stderr.on('data', () => {});
    figlio.once('error', () => { clearTimeout(orologio); risolvi(null); });
    figlio.once('close', (codice) => {
      clearTimeout(orologio);
      risolvi(codice === 0 || codice === 1 ? Buffer.concat(pezzi).toString('utf8') : null);
    });
  });
}

/**
 * Le chiavi eseguibili che la CARTELLA porta con sé (ambito local/worktree, inclusioni comprese), senza doppioni. `[]` se non ce ne
 * sono; `null` se Git non ha saputo rispondere (assente, configurazione rotta). Niente cache (revisione 2): andrebbe invalidata anche
 * dai file inclusi e da `config.worktree`; prima la misura di Performance.
 */
export async function chiaviEseguibiliLocali(cartella, { eseguiGit = eseguiGitReale } = {}) {
  if (typeof cartella !== 'string' || !cartella) return [];
  const uscita = await eseguiGit(['config', '--show-scope', '--null', '--name-only', '--get-regexp', SCHEMA_CHIAVI_ESEGUIBILI], cartella);
  if (uscita === null) return null;
  return [...new Set(leggiChiaviConAmbito(uscita).filter((r) => AMBITI_DELLA_CARTELLA.has(r.ambito)).map((r) => r.chiave))];
}

/**
 * ⛔ Cura 0.2.7 (giudice v3208, buco trovato dalla CLI): le chiavi eseguibili del deposito che un comando git COLPISCE, non della cartella
 *   della chat. Git stesso risolve il bersaglio: si rilancia `git config` con le stesse opzioni globali della riga (`-C` anche ripetuto,
 *   `--git-dir`, `--work-tree`, `-c`, `--bare`…) e lo stesso ambiente (`GIT_DIR`, `GIT_WORK_TREE`, `GIT_CONFIG_COUNT/KEY_n/VALUE_n`),
 *   dalla cartella della chat. Conta il valore EFFETTIVO di ogni chiave (l'ultimo, come lo usa git: la riga vince sul deposito) quando viene
 *   da `local`, `worktree` o `command` (le `-c` e le `GIT_CONFIG_*` della riga) e accende un programma: vuoto spegne, e
 *   `core.fsmonitor` booleano (`false`, o `true` = il demone interno di git) non nomina nessun programma. Così `git -c core.fsmonitor=false
 *   status`, la cura che TALOS stesso usa, non chiede. Con `conAlias` anche gli `alias.<nome>` di quegli ambiti. `null` se Git non ha
 *   saputo rispondere. Leggere la configurazione non esegue
 *   niente (né `fsmonitor` né filtri: `config` non apre l'indice). Come Hermes, che segue `-C`/`--work-tree`/`-c` prima del sotto-comando
 *   (`approval/detection/self_repo_guard.py:53-55`, `:387-399`), e come Codex, che lascia solo il `core.fsmonitor` booleano vero
 *   (`codex-rs/git-utils/src/fsmonitor.rs:3-6`).
 */
const BOOLEANO_DI_GIT = /^(?:true|false|yes|no|on|off|1|0)?$/iu;
/** `git config --show-scope --null --get-regexp` (coi valori) ⇒ [{ ambito, chiave, valore }]: `ambito NUL chiave LF valore NUL`; senza LF il valore manca (`true` implicito). */
export function leggiChiaviConValore(testo) {
  const pezzi = String(testo ?? '').split('\0');
  const fuori = [];
  for (let i = 0; i + 1 < pezzi.length; i += 2) {
    const ambito = pezzi[i].trim();
    const a = pezzi[i + 1].indexOf('\n');
    const chiave = (a < 0 ? pezzi[i + 1] : pezzi[i + 1].slice(0, a)).trim().toLowerCase();
    if (ambito && chiave) fuori.push({ ambito, chiave, valore: a < 0 ? null : pezzi[i + 1].slice(a + 1) });
  }
  return fuori;
}
export async function chiaviEseguibiliDelBersaglio(cartella, { opzioni = [], ambiente = {}, conAlias = false, eseguiGit = eseguiGitReale } = {}) {
  if (typeof cartella !== 'string' || !cartella) return [];
  const schema = conAlias ? `${SCHEMA_CHIAVI_ESEGUIBILI}|^alias\\..+$` : SCHEMA_CHIAVI_ESEGUIBILI;
  const uscita = await eseguiGit([...opzioni, 'config', '--show-scope', '--null', '--get-regexp', schema], cartella, ambiente);
  if (uscita === null) return null;
  const effettive = new Map(leggiChiaviConValore(uscita).map((r) => [r.chiave, r])); // l'ultima vince, nell'ordine di git: system, global, local, worktree, command
  return [...effettive.values()].filter(({ ambito, chiave, valore }) => (AMBITI_DELLA_CARTELLA.has(ambito) || ambito === 'command')
    && (chiave.startsWith('alias.') || (chiave === 'core.fsmonitor' ? !BOOLEANO_DI_GIT.test(valore ?? '') : (valore ?? 'x') !== ''))).map((r) => r.chiave);
}

/*
 * ⛔⛔ Giro 2 della cura 0.2.7 (revisione avversaria ROSSA del 05/12): le chiavi non bastano. Git fa partire un programma, in una lettura, anche:
 *   - con un GANCIO: `post-index-change` parte quando l'indice si riscrive (githooks(5): «invoked when the index is written in read-cache.c
 *     do_write_locked_index»), e lo riscrivono `git status` (git-status(1), BACKGROUND REFRESH: «automatically refresh the index … writing
 *     out the result») e `git describe --dirty`; misurato su Git 2.55: il primo `status` di un deposito COPIATO lo lancia, e lo lancia anche
 *     una copia di lavoro collegata (i ganci stanno nella cartella comune). Gli altri ganci non li lancia nessuna lettura dell'elenco chiuso
 *     (`status log show shortlog diff blame ls-files rev-parse grep describe`): `reference-transaction` vuole un riferimento che cambia,
 *     `pre-commit`/`post-checkout`/`pre-auto-gc` un commit, un checkout, un gc. Il gancio conta se c'è il file `hooks/<nome>` (o `.exe`)
 *     nella cartella comune di git (su Windows basta che ci sia: misurato, git lo lancia se comincia con `#!`), solo quando nessun
 *     `core.hooksPath` lo sposta; `core.hooksPath` locale o della riga, non vuoto, conta da sé (vuoto spegne i ganci: misurato);
 *   - coi ganci della CONFIGURAZIONE (Git 2.54+, git-hook(1)): `hook.<nome>.command` con un `hook.<nome>.event` = `post-index-change`; li
 *     lancia anche un `core.hooksPath` vuoto (misurato);
 *   - con `diff.<driver>.command` e un `.gitattributes` (`git diff`);
 *   - con `gpg.program` / `gpg.<formato>.program` quando la lettura mostra le firme: `--show-signature` o `%G` nella riga, `log.showSignature`
 *     effettivo vero, un `format.pretty` o `pretty.<nome>` con `%G` (misurato: `log -1 --format=%G?` e `--format=<nome>` lo lanciano);
 *   - nei SOTTOMODULI: lo `status` (e `diff`, `describe --dirty`) del padre apre ogni sottomodulo con un albero di lavoro ed esegue il suo
 *     `fsmonitor` e i suoi ganci (misurato, anche un deposito incorporato senza `.gitmodules`). Si trovano dall'indice come fa
 *     `chiaviEseguibiliDeiSottomoduli` (revisione 4 del Mobile), per eccesso con ogni lettura; ognuno si guarda con le stesse regole (le `-c`
 *     e le `GIT_CONFIG_*` della riga passano ai git figli); uno che non si sa leggere, o oltre 3 livelli, è un motivo: la carta chiede.
 * Restituisce i MOTIVI (chiavi, `hooks/<nome>`, `sottomodulo:<percorso>:<motivo>`); `[]` se la lettura non fa partire niente; `null` se git
 * non ha saputo rispondere. Un bersaglio che non è un albero di lavoro (deposito nudo, fuori da un deposito: `rev-parse` esce con 128,
 * misurato) non ha indice da riscrivere né sottomoduli. Come Codex, che spegne il `core.fsmonitor` del deposito e i suoi ganci
 * (`codex-rs/git-utils/src/fsmonitor.rs:3-6`), e Claude Code, che ignora i driver di diff e i textconv del deposito (`CHANGELOG.md:7218`).
 */
/*
 * ⛔⛔ Giro 3 (revisione avversaria ROSSA del giro 2, giudice v3217), misurato con Git 2.55 (esperimento-git3.log):
 *   - R2: i booleani li legge GIT STESSO (`config --type=bool`, stesse opzioni e ambiente della riga): `log.showSignature=2`, `1k`, `-1`,
 *     `0x10`, `010` e la chiave senza `=` sono veri, `0x0` e il vuoto falsi; un valore storto fa morire git, qui vale vero (per eccesso);
 *   - R1: il CLONE PARZIALE: con `extensions.partialClone`, `remote.<r>.partialclonefilter` (anche da solo) o `remote.<r>.promisor` vero, un
 *     oggetto mancante fa un fetch pigro che esegue `remote.<r>.uploadpack`, `core.sshCommand`, `ext::`, `core.gitProxy` (`promisor=false` no);
 *   - hooksPath: conta solo se nella SUA cartella c'è un gancio che una lettura lancia (`post-index-change` o `.exe`: `.bat`, `.cmd`, `.ps1`,
 *     `.sh` git non li lancia); relativo vale dalla radice dell'albero (anche con `--git-dir` da fuori); vuoto spegne; husky 9 non chiede.
 * ⛔⛔ Via B (giudice v3217, terzo giro ROSSO): qui arriva solo la cartella della chat (e i suoi sottomoduli), con le sole `-c` e `GIT_CONFIG_*`
 *   della riga: `-C`, `--git-dir`, `--work-tree`, `GIT_DIR` e i `cd` non sono più letture (`invocazioniDiGitInLettura`). Le tre letture non
 *   scaricano mai (`SENZA_RETE`, `ls-files --sparse`); `core.fsmonitor` è booleano solo scritto ESATTO come lo legge git (`"true "` o con lo
 *   spazio duro git lo lancia come programma); un indice che non si legge non cancella i motivi già trovati.
 */
const CHIAVI_CHE_UNA_LETTURA_ESEGUE = /^(?:core\.(?:fsmonitor|pager)|diff\.external|diff\..+\.(?:textconv|command)|pager\..+|filter\..+\.(?:clean|process))$/u;
const CHIAVI_DELLA_FIRMA = /^gpg\.(?:[^.]+\.)?program$/u;
/* via B, il PAVIMENTO di 7165b06c4: sulle righe che allora chiedevano (`comeLaBase`: una lettura semplice nella cartella della chat) conta
   ogni chiave locale con questi nomi, qualunque valore (`core.fsmonitor=true`, `core.pager=` compresi), come allora: mai più muti della base */
const CHIAVI_DI_7165B06C4 = /^(?:core\.(?:fsmonitor|pager)|diff\.external|diff\..+\.textconv|pager\..+|filter\..+\.(?:clean|process))$/u;
export const GANCI_DELLE_LETTURE = Object.freeze(['post-index-change']);
const SCHEMA_DELLE_LETTURE = `${SCHEMA_CHIAVI_ESEGUIBILI}|^(log\\.showsignature|format\\.pretty|pretty\\..+|hook\\..+\\.(command|event)|extensions\\.partialclone|remote\\..+\\.(promisor|partialclonefilter))$`;
const BOOLEANI_LETTI = '^(log\\.showsignature|remote\\..+\\.promisor)$';
function gancioPresente(file) {
  for (const f of [file, `${file}.exe`]) {
    try { const s = statSync(f); if (s.isFile() && (process.platform === 'win32' || (s.mode & 0o111) !== 0)) return true; } catch { /* non c'è */ }
  }
  return false;
}
export async function programmiDiUnaLettura(cartella, { opzioni = [], ambiente = {}, alias, firmeNellaRiga = false, comeLaBase = false, soloStoria = false, eseguiGit = eseguiGitReale, esisteGancio = gancioPresente, profondita = PROFONDITA_SOTTOMODULI, verificaIndice, soloNellaCartella = false } = {}) {
  if (typeof cartella !== 'string' || !cartella) return [];
  const schema = `${alias === undefined ? SCHEMA_DELLE_LETTURE : `${SCHEMA_DELLE_LETTURE}|^alias\\..+$`}${soloNellaCartella ? `|${SCHEMA_CHIAVI_DEI_FILE}` : ''}`;
  /* tre letture di git insieme (misura del rumore: una dopo l'altra ~120 ms a comando, insieme quanto una): la configurazione, dove stanno
     cartella comune e albero di lavoro, l'indice letto senza riscriverlo (GIT_OPTIONAL_LOCKS=0) e coi comandi del deposito spenti — le `-c`
     dopo quelle della riga vincono. Nessuna delle tre esegue niente. */
  const [uscita, dove, indice] = await Promise.all([
    eseguiGit([...opzioni, 'config', '--show-scope', '--null', '--get-regexp', schema], cartella, ambiente),
    eseguiGit([...opzioni, 'rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel'], cartella, ambiente),
    eseguiGit([...opzioni, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', 'ls-files', '--sparse', '--stage', '-z', '--full-name'], cartella, ambiente), // via B: un indice sparso resta sparso (nessun albero da leggere)
  ]);
  if (uscita === null) return null;
  const righe = leggiChiaviConValore(uscita);
  const effettive = new Map(righe.map((r) => [r.chiave, r])); // l'ultima vince, nell'ordine di git: system, global, local, worktree, command
  const dellaCartella = (r) => AMBITI_DELLA_CARTELLA.has(r.ambito) || r.ambito === 'command';
  const accesa = (r) => (r.chiave === 'core.fsmonitor' ? !BOOLEANO_DI_GIT.test(r.valore ?? '') : (r.valore ?? 'x') !== '');
  const booleani = new Map(); // ciò che git dice dei booleani letti; uno che git non sa leggere manca e vale vero
  if (righe.some((r) => new RegExp(BOOLEANI_LETTI, 'u').test(r.chiave))) {
    const b = await eseguiGit([...opzioni, 'config', '--type=bool', '--null', '--get-regexp', BOOLEANI_LETTI], cartella, ambiente);
    for (const x of (b ?? '').split('\0')) { const a = x.indexOf('\n'); if (a > 0) booleani.set(x.slice(0, a).toLowerCase(), x.slice(a + 1)); }
  }
  const vero = (chiave) => booleani.get(chiave) !== 'false';
  const firme = firmeNellaRiga || [...effettive.values()].some((r) => (r.chiave === 'log.showsignature' && vero(r.chiave))
    || ((r.chiave === 'format.pretty' || r.chiave.startsWith('pretty.')) && (r.valore ?? '').includes('%G')));
  const motivi = [];
  if ([...effettive.values()].some((r) => r.chiave === 'extensions.partialclone' || /^remote\..+\.partialclonefilter$/u.test(r.chiave) || (/^remote\..+\.promisor$/u.test(r.chiave) && vero(r.chiave)))) motivi.push('clone-parziale');
  if (comeLaBase) for (const r of righe) if (AMBITI_DELLA_CARTELLA.has(r.ambito) && CHIAVI_DI_7165B06C4.test(r.chiave)) motivi.push(r.chiave);
  if (soloNellaCartella) for (const r of righe) if (dellaCartella(r) && CHIAVE_DEI_FILE.test(r.chiave) && !fileNellaCartella(cartella, r.valore)) motivi.push(`fuori:${r.chiave}`);
  for (const r of effettive.values()) {
    if (soloStoria && /^filter\..+\.(?:clean|process)$/u.test(r.chiave)) continue; // log/show/shortlog/rev-parse non passano dai filtri (il pavimento qui sopra resta)
    if (dellaCartella(r) && accesa(r) && (CHIAVI_CHE_UNA_LETTURA_ESEGUE.test(r.chiave) || (alias !== undefined && r.chiave === `alias.${alias}`) || (firme && CHIAVI_DELLA_FIRMA.test(r.chiave)))) motivi.push(r.chiave);
  }
  for (const r of righe) { // un gancio può avere più eventi: si guardano tutte le righe, non solo l'ultima
    const nome = /^hook\.(.+)\.event$/u.exec(r.chiave)?.[1];
    const comando = nome === undefined ? undefined : effettive.get(`hook.${nome}.command`);
    if (comando && accesa(comando) && GANCI_DELLE_LETTURE.includes((r.valore ?? '').trim()) && (dellaCartella(r) || dellaCartella(comando))) motivi.push(comando.chiave);
  }
  const [comune, radice] = (dove ?? '').split('\n').map((x) => x.trim());
  // Su richiesta senza pathspec: fermarsi prima di cercare sottomoduli.
  // Solo show con hash esplicito deve anche distinguere un commit da un blob.
  if (verificaIndice) {
    const tipoOggetto = async (id) => (await eseguiGit([...opzioni, 'cat-file', '-t', id], cartella, ambiente))?.trim();
    if (!await verificaIndice(indice, Boolean(comune && radice), tipoOggetto)) return null;
  }
  if (!comune || !radice) return [...new Set(motivi)]; // nudo o fuori da un deposito: nessun indice da riscrivere, nessun sottomodulo
  const hp = effettive.get('core.hookspath'), v = hp?.valore; // la cartella dei ganci: quella comune, o dove la sposta il valore effettivo
  if (hp !== undefined && (v === null || /^(?:~[^\\/]|%\()/u.test(v))) motivi.push('core.hookspath'); // senza valore, ~altro, %(prefix): lo sa solo git
  else if (v !== '') {
    const dir = hp === undefined ? path.join(comune, 'hooks') : path.resolve(radice, v.replace(/^~(?=$|[\\/])/u, () => process.env.HOME || homedir()));
    const dellaPersona = hp !== undefined && !dellaCartella(hp) && (v.startsWith('~') || path.isAbsolute(v)); // globale assoluto: i ganci restano suoi
    for (const g of GANCI_DELLE_LETTURE) if (!dellaPersona && esisteGancio(path.join(dir, g))) motivi.push(hp === undefined ? `hooks/${g}` : 'core.hookspath');
  }
  if (indice === null) return motivi.length > 0 ? [...new Set(motivi)] : null; // via B: i motivi già trovati valgono anche se l'indice non si legge (mai più muto di 7165b06c4)
  const sottomoduli = indice.split('\0').filter((r) => r.startsWith('160000 ')).map((r) => r.slice(r.indexOf('\t') + 1)).filter(Boolean)
    .filter((p) => existsSync(path.join(radice, p, '.git')));
  if (sottomoduli.length > 0 && profondita <= 0) motivi.push('sottomodulo:oltre-3-livelli');
  else if (sottomoduli.length > 0) {
    const sueOpzioni = opzioni.flatMap((o, i) => (o === '-c' && i + 1 < opzioni.length ? ['-c', opzioni[i + 1]] : []));
    const suoAmbiente = Object.fromEntries(Object.entries(ambiente).filter(([k]) => k.startsWith('GIT_CONFIG_')));
    for (const p of sottomoduli) {
      const sue = await programmiDiUnaLettura(path.join(radice, p), { opzioni: sueOpzioni, ambiente: suoAmbiente, eseguiGit, esisteGancio, profondita: profondita - 1 });
      if (sue === null) motivi.push(`sottomodulo:${p}:illeggibile`);
      else motivi.push(...sue.map((m) => `sottomodulo:${p}:${m}`));
    }
  }
  return [...new Set(motivi)];
}

/**
 * Le AGGIUNTE all'ambiente che spengono le chiavi date, in coda a un `GIT_CONFIG_COUNT` già presente in `envBase` (un conteggio storto
 * o assente vale 0), più `SEMPRE_NELLE_LETTURE`. `core.fsmonitor` va a `false`, le altre a vuoto (misurato: tutte e due spengono il
 * comando, l'uscita di Git resta corretta).
 */
export function aggiunteConChiaviSpente(envBase = {}, chiavi = []) {
  const contatoPrima = Number.parseInt(envBase?.GIT_CONFIG_COUNT ?? '', 10);
  let n = Number.isSafeInteger(contatoPrima) && contatoPrima > 0 ? contatoPrima : 0;
  const aggiunte = {};
  const metti = (chiave, valore) => { aggiunte[`GIT_CONFIG_KEY_${n}`] = chiave; aggiunte[`GIT_CONFIG_VALUE_${n}`] = valore; n += 1; };
  for (const [chiave, valore] of SEMPRE_NELLE_LETTURE) metti(chiave, valore);
  for (const chiave of chiavi ?? []) if (Array.isArray(chiave)) metti(chiave[0], chiave[1]); else metti(chiave, chiave === 'core.fsmonitor' ? 'false' : '');
  aggiunte.GIT_CONFIG_COUNT = String(n);
  /* revisione 3 (Mobile): una lettura non riscrive l'indice della persona, quindi niente `post-index-change` nemmeno così */
  aggiunte.GIT_OPTIONAL_LOCKS = '0';
  return aggiunte;
}

/**
 * L'ambiente sicuro per lanciare Git in `cartella`: le aggiunte da unire a `envBase` (`{ ...envBase, ...aggiunte }`), oppure `null` se
 * Git non ha saputo dire quali chiavi porta la cartella: chi chiama SALTA la lettura automatica, mai «procede senza cura». Non lancia
 * eccezioni e non aspetta oltre il tempo massimo.
 */
export async function ambienteGitSicuro(cartella, envBase = process.env, opzioni = {}) {
  const chiavi = await chiaviEseguibiliLocali(cartella, opzioni);
  return chiavi === null ? null : aggiunteConChiaviSpente(envBase, chiavi);
}

/**
 * La stessa cura come argomenti `-c chiave=valore` da mettere PRIMA del sottocomando, per chi lancia Git con un ambiente filtrato
 * (`process-policy` con `envAllowlist`, dove le variabili `GIT_CONFIG_*` non passerebbero). `GIT_OPTIONAL_LOCKS` resta una variabile:
 * chi può la passa. `null` se Git non ha saputo dire le chiavi (si salta la lettura).
 */
export async function argomentiGitSicuri(cartella, opzioni = {}) {
  const { conSottomoduli = false } = opzioni;
  const chiavi = await chiaviEseguibiliLocali(cartella, opzioni);
  if (chiavi === null) return null;
  let sempre = SEMPRE_NELLE_LETTURE;
  if (conSottomoduli) {
    const { chiavi: delleSottocartelle, completo } = await chiaviEseguibiliDeiSottomoduli(cartella, opzioni);
    chiavi.push(...delleSottocartelle.filter((c) => !chiavi.includes(c)));
    /* completo: si guarda dentro ogni sottomodulo (le sue chiavi sono spente). Non completo (oltre 3 livelli, una lettura fallita):
       ripiego a chiusura sicura del Mobile, `dirty` — Git non entra nell'albero di lavoro dei sottomoduli (misurato: spia=0) e vede
       ancora un commit del sottomodulo spostato; la persona perde solo «modificato dentro», per quella volta. */
    /* completo: la chiave non si mette affatto, così resta la scelta della persona (mai un `none` imposto) */
    sempre = SEMPRE_NELLE_LETTURE
      .filter(([chiave]) => !(completo && chiave === 'diff.ignoreSubmodules'))
      .map(([chiave, valore]) => (chiave === 'diff.ignoreSubmodules' ? [chiave, 'dirty'] : [chiave, valore]));
  }
  const coppie = [...sempre, ...chiavi.map((c) => [c, c === 'core.fsmonitor' ? 'false' : ''])];
  return coppie.flatMap(([chiave, valore]) => ['-c', `${chiave}=${valore}`]);
}

const PROFONDITA_SOTTOMODULI = 3;

/**
 * Le chiavi eseguibili dei SOTTOMODULI con un albero di lavoro (fino a 3 livelli), per chi deve vederne le modifiche (lo stato della
 * scheda Git): invece di non guardarli si spengono anche le loro chiavi — le `-c` valgono per tutti i Git figli (Git le passa in
 * `GIT_CONFIG_PARAMETERS`), e un nome di filtro spento vale per tutti i repo; ganci e `fsmonitor` sono già spenti per tutti.
 * ⛔ Revisione 4 (Mobile, misurato): i sottomoduli si trovano dall'INDICE (`ls-files --stage`, modo 160000), mai da `.gitmodules`,
 *   `.git/modules` o `git submodule`: un repo INCORPORATO (voce 160000 e `emb/.git` dentro, senza `.gitmodules`) lo `status` del padre
 *   lo apre ed esegue il suo `fsmonitor`, e quelle tre strade non lo vedono. Per ognuno si legge la sua `.git` (cartella o file).
 * `{ chiavi, completo }`: `completo:false` oltre i 3 livelli o se una lettura fallisce ⇒ chi chiama usa il ripiego `dirty`.
 */
export async function chiaviEseguibiliDeiSottomoduli(cartella, { eseguiGit = eseguiGitReale, profondita = PROFONDITA_SOTTOMODULI } = {}) {
  const radice = await eseguiGit(['rev-parse', '--show-toplevel'], cartella);
  if (radice === null) return { chiavi: [], completo: true }; // non un repository: nessun sottomodulo; la lettura dirà il resto
  const top = radice.trim();
  if (!top) return { chiavi: [], completo: true };
  /* l'indice si legge senza aggiornarlo, e comunque coi comandi della cartella spenti */
  const indice = await eseguiGit(['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=', 'ls-files', '--stage', '-z'], top);
  if (indice === null) return { chiavi: [], completo: false };
  const percorsi = indice.split('\0').filter((r) => r.startsWith('160000 ')).map((r) => r.slice(r.indexOf('\t') + 1)).filter(Boolean);
  const conAlbero = percorsi.map((p) => path.resolve(top, p)).filter((dentro) => existsSync(path.join(dentro, '.git')));
  if (conAlbero.length === 0) return { chiavi: [], completo: true };
  if (profondita <= 0) return { chiavi: [], completo: false }; // un livello in più di quelli che si leggono
  const chiavi = new Set();
  for (const dentro of conAlbero) {
    const sue = await chiaviEseguibiliLocali(dentro, { eseguiGit });
    if (sue === null) return { chiavi: [...chiavi], completo: false };
    for (const c of sue) chiavi.add(c);
    const sotto = await chiaviEseguibiliDeiSottomoduli(dentro, { eseguiGit, profondita: profondita - 1 });
    for (const c of sotto.chiavi) chiavi.add(c);
    if (!sotto.completo) return { chiavi: [...chiavi], completo: false };
  }
  return { chiavi: [...chiavi], completo: true };
}

/**
 * La cartella del repo che un comando git aprirà davvero (CLI, revisione 2): quella di `-C <dir>` (anche ripetuto, ognuno relativo al
 * precedente, come fa Git) quando c'è, altrimenti `cwd`. `--git-dir`, `--work-tree` e `GIT_DIR` non si risolvono qui: chi classifica
 * non li auto-approva.
 */
export function cartellaGitDelComando(argomenti, cwd) {
  let cartella = cwd;
  const a = Array.isArray(argomenti) ? argomenti : [];
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    if (x === '-C' && typeof a[i + 1] === 'string') { cartella = path.resolve(cartella, a[i + 1]); i += 1; continue; }
    if (x === '-c' && typeof a[i + 1] === 'string') { i += 1; continue; }
    if (typeof x === 'string' && !x.startsWith('-')) break; // il sottocomando: le opzioni globali sono finite
  }
  return cartella;
}
