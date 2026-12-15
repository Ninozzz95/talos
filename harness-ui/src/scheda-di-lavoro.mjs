/**
 * scheda-di-lavoro.mjs — BLOCCO 2 del preambolo: dove sei, con che permesso, con che modello, e
 * con quali comandi si verifica il lavoro. Dieci-quindici righe, mai un file nominato.
 *
 * ── DA CHI LO PRENDIAMO, e perché ────────────────────────────────────────────────────────────
 *
 * È il «workspace snapshot» di Hermes v0.21 (`agent/coding_context.py:836-932`), che fra i quattro
 * concorrenti letti nel codice l'11/09/2026 è il più ricco al costo più basso (~100-130 token), più
 * il blocco `Environment` di Claude Code 2.1.268 (otto righe, zero file) e il suo `gitStatus`
 * tagliato a 2.000 caratteri. La cosa da rubare per intero è il commento di Hermes sui
 * «project facts», verbatim:
 *
 *   *«Hands the model its verify loop up front — which manifest, which package manager, and the
 *   exact test/lint/build commands — instead of making it rediscover them every session. Built once
 *   at prompt-build time; the string output must stay byte-stable to preserve the prompt cache.»*
 *
 * ⛔ E il vincolo di cache, dichiarato da loro e valido per noi (`coding_context.py:31-38`):
 *   *«The workspace snapshot is built once at prompt-build time and baked into the stable
 *   system-prompt tier — never re-probed per turn (that would shatter the prompt cache). Branch and
 *   dirty state drift mid-session, so the brief tells the model to re-check with git before acting
 *   on the snapshot.»*
 * ⇒ Qui si fa lo stesso: si costruisce UNA VOLTA e si DICHIARA che invecchia. Chi chiama non deve
 *   rifarlo a ogni giro — `contesto-del-progetto.mjs` tiene la cache che lo garantisce.
 *
 * ⛔⛔ IL RITRATTO DELLA CARTELLA CE L'AVEVAMO GIÀ, E NON LO MANDAVAMO AL MODELLO.
 *    `workspace-info.mjs` calcola da mesi ramo, file non salvati, repo annidati (`:105-113`) e
 *    quali `CLAUDE.md`/`AGENTS.md`/`TALOS.md`/`.talos` esistono (`:132-140`). Tutto questo finiva
 *    **nella modale «Nuova sessione»**, cioè davanti alla persona, e mai dentro il prompt. È la
 *    lezione [[chi-guarda-da-fuori-inventa-quello-che-dentro-aveva-gia]], di nuovo: prima di
 *    scrivere codice nuovo si cerca nel PROPRIO codebase. Questo modulo RIUSA quelle funzioni, non
 *    ne scrive di nuove.
 *
 * RICERCA WEB, letta l'11/09/2026 PRIMA di scrivere:
 *  · Anthropic, «Effective context engineering for AI agents», 29/09/2025 — il principio guida è
 *    *«find the smallest set of high-signal tokens that maximize the likelihood of your desired
 *    outcome»*. Il comando di verifica è il token a segnale più alto che esista in un progetto di
 *    codice: risponde in una riga alla domanda che l'agente si pone a ogni giro («ho finito?»).
 *  · Claude Platform Docs, «Prompt caching» (letto 11/09/2026) — *«Cache hits require 100%
 *    identical prompt segments»*. ⇒ In questa scheda NON entra niente che cambi da una chiamata
 *    all'altra senza una ragione: nessun orario, nessuna durata, nessun percorso assoluto.
 *    ⛔ L'unica cosa volatile che resta di proposito è lo stato di git (file non salvati), perché
 *    vale più di quanto costa — ed è dietro l'argomento `statoVolatile`, così l'A/B può misurare
 *    la differenza invece di discuterne.
 */
import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { numeroItaliano, statoGit, istruzioniPresenti } from './workspace-info.mjs';
import { ambienteSenzaVariabiliDelServer } from './ambiente-solo-server.mjs';
import { ambienteGitSicuro } from './kernel/git-sicuro.mjs';

/** Hermes `_MAX_VERIFY_COMMANDS = 8`: oltre, la scheda smette di essere una scheda. */
export const MASSIMO_COMANDI_VERIFICA = 8;

/**
 * I manifesti che si riconoscono, e il gestore di pacchetti che si deduce dal lockfile.
 * ⛔ È una lista, e una lista invecchia: quando non riconosce niente la scheda TACE su questa
 *    riga invece di indovinare. Un «Progetto: sconosciuto» costerebbe token per non dire niente.
 */
export const MANIFESTI = Object.freeze([
  'package.json', 'deno.json', 'deno.jsonc', 'pyproject.toml', 'requirements.txt', 'setup.py',
  'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'composer.json',
  'Gemfile', 'CMakeLists.txt', 'Makefile', 'pubspec.yaml', 'Package.swift', 'mix.exs',
]);

const LOCKFILE = Object.freeze([
  ['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun'],
  ['package-lock.json', 'npm'], ['poetry.lock', 'poetry'], ['uv.lock', 'uv'],
  ['Cargo.lock', 'cargo'], ['Gemfile.lock', 'bundler'],
]);

/** Gli script che valgono come «verifica», nell'ordine in cui servono. */
const SCRIPT_DI_VERIFICA = Object.freeze(['test', 'typecheck', 'lint', 'build', 'check', 'verify']);

/**
 * Quali manifesti ci sono, quale gestore di pacchetti, e i comandi con cui si verifica.
 * Non lancia mai: una cartella illeggibile produce una scheda più povera, non un errore.
 */
export async function fattiDelProgetto(cartella, { fs } = {}) {
  const disco = { readFile, stat, ...(fs ?? {}) };
  const manifesti = [];
  for (const nome of MANIFESTI) {
    try { await disco.stat(join(cartella, nome)); manifesti.push(nome); } catch { /* non c'è */ }
  }
  let gestore = null;
  for (const [lock, quale] of LOCKFILE) {
    try { await disco.stat(join(cartella, lock)); gestore = quale; break; } catch { /* non c'è */ }
  }

  const comandi = [];
  if (manifesti.includes('package.json')) {
    try {
      const pacchetto = JSON.parse(await disco.readFile(join(cartella, 'package.json'), 'utf8'));
      const script = pacchetto?.scripts && typeof pacchetto.scripts === 'object' ? pacchetto.scripts : {};
      const eseguibile = gestore === 'yarn' || gestore === 'bun' || gestore === 'pnpm' ? gestore : 'npm';
      const prefisso = eseguibile === 'npm' ? 'npm run' : `${eseguibile} run`;
      /*
       * ⛔⛔ SI GUARDA ANCHE IL PREFISSO, non solo il nome esatto — trovato GUARDANDO IL TESTO
       *   VERO l'11/09, non da un test: su `harness-ui/` la riga «Verifica» NON USCIVA, perché
       *   gli script di questo repo si chiamano `verify:all`, `verify:ui`, `test:kernel`, e
       *   nessuno di quei nomi è `test` o `verify` esatti. Era il difetto peggiore possibile in
       *   questo blocco: la riga a segnale più alto della scheda — quella che risponde da sola a
       *   «ho finito?», e che Hermes cita come la ragione d'essere dei suoi «project facts» —
       *   spariva in silenzio proprio sul progetto su cui stavo misurando la cura.
       * ⭐ L'ordine è deterministico due volte: prima la priorità della parola (`test` prima di
       *   `build`), poi il nome per unità di codice. La chiave della cache è il TESTO, e un ordine
       *   che dipende da come è scritto il `package.json` lo farebbe cambiare senza motivo.
       */
      const nomiScript = Object.keys(script).filter((k) => typeof script[k] === 'string');
      const candidati = [];
      for (const parola of SCRIPT_DI_VERIFICA) {
        const uguale = nomiScript.filter((k) => k === parola);
        const conPrefisso = nomiScript.filter((k) => k.startsWith(`${parola}:`)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        candidati.push(...uguale, ...conPrefisso);
      }
      for (const nome of candidati) {
        comandi.push(nome === 'test' && eseguibile === 'npm' ? 'npm test' : `${prefisso} ${nome}`);
        if (comandi.length >= MASSIMO_COMANDI_VERIFICA) break;
      }
    } catch { /* package.json rotto o illeggibile: nessun comando inventato */ }
  }
  if (comandi.length === 0 && manifesti.includes('Cargo.toml')) comandi.push('cargo test');
  if (comandi.length === 0 && manifesti.includes('go.mod')) comandi.push('go test ./...');
  if (comandi.length === 0 && manifesti.includes('Makefile')) comandi.push('make test');

  return { manifesti, gestore, comandi };
}

/**
 * Il testo del blocco 2.
 *
 * @param {object} input
 * @param {string} input.cartella — usata SOLO per ricavarne il NOME (vedi sotto)
 * @param {string} [input.nomeProgetto] — il nome della radice del progetto, se diversa dal cwd
 * @param {object|null} [input.git] — l'esito di `statoGit`
 * @param {string[]} [input.commit] — le righe «hash oggetto» degli ultimi commit
 * @param {object} [input.fatti] — l'esito di `fattiDelProgetto`
 * @param {string[]} [input.istruzioni] — i nomi dei file di istruzioni trovati
 * @param {string|null} [input.permesso] — l'etichetta del permesso del giro
 * @param {string|null} [input.modello]
 * @param {string|null} [input.piattaforma]
 */
export function testoSchedaDiLavoro({
  cartella, nomeProgetto = null, git = null, commit = [], fatti = null,
  istruzioni = [], permesso = null, modello = null, piattaforma = null, confine,
} = {}) {
  /* ⛔ Il NOME della cartella, mai il percorso: contiene il nome della persona e questo testo esce
     dalla macchina dentro un prompt — [[cancello-4-non-guardava-tutto-mobile]]. Ed è anche ciò che
     rende il prefisso identico fra due macchine diverse sullo stesso progetto. */
  const nome = basename(String(cartella ?? '').replace(/[\\/]+$/, '')) || 'the working folder';
  const righe = [];
  righe.push('Working sheet — snapshot taken at session start. Git status GROWS STALE while you work: check it before relying on it.');
  righe.push(nomeProgetto && nomeProgetto !== nome
    ? `Working folder: «${nome}», inside project «${nomeProgetto}».`
    : `Working folder: «${nome}».`);

  if (git) {
    const pezzi = [];
    if (git.ramo) pezzi.push(`branch ${git.ramo}`);
    if (Number.isFinite(git.nonSalvate)) pezzi.push(git.nonSalvate === 0 ? 'nothing to save' : `${git.nonSalvate} unsaved files`);
    if (git.repoAnnidati?.length) pezzi.push(`${git.repoAnnidati.length} nested repos`);
    if (pezzi.length) righe.push(`Git: ${pezzi.join(' · ')}.`);
  } else {
    /* ⛔ «Non è un repo git» è un FATTO, e cambia cosa ha senso fare: niente `git diff`, niente
       «guarda l'ultimo commit». Tacere lo farebbe scoprire con un giro sprecato. */
    righe.push('Git: this folder is not a repository.');
  }
  if (Array.isArray(commit) && commit.length > 0) {
    righe.push(`Ultimi commit: ${commit.slice(0, 3).join(' | ')}`);
  }

  if (fatti?.manifesti?.length) {
    righe.push(`Progetto: ${fatti.manifesti.slice(0, 6).join(', ')}${fatti.gestore ? ` (gestore: ${fatti.gestore})` : ''}.`);
  }
  if (fatti?.comandi?.length) {
    /* La riga a segnale più alto della scheda: risponde a «ho finito?» senza un giro di scoperta. */
    righe.push(`Verifica: ${fatti.comandi.join(' ; ')}`);
  }

  /*
   * ⛔ F-027, estensione (owner 03/10/2026): dalla seconda riga fin qui la scheda porta ciò che viene dal progetto — il nome della
   *   cartella, il ramo, i MESSAGGI DEI COMMIT (li scrive chiunque abbia scritto nella storia), i manifesti, i comandi dei suoi
   *   script. Con `confine` quelle righe entrano nel confine dei dati; la prima riga e i fatti di TALOS che seguono (permesso,
   *   modello, piattaforma) restano fuori. Senza `confine` il testo è quello di sempre, byte per byte.
   */
  if (typeof confine === 'function') righe.splice(1, righe.length - 1, confine(righe.slice(1).join('\n')));
  if (permesso) righe.push(`Turn permission: ${permesso}.`);
  if (modello) righe.push(`Model you are using: ${modello}.`);
  if (piattaforma) righe.push(`Piattaforma: ${piattaforma}.`);
  /*
   * ⛔ TOLTA l'11/09 la riga «Istruzioni di progetto presenti: …». Guardava SOLO il cwd, mentre il
   *   blocco 3 raccoglie la catena dalla RADICE DEL PROGETTO in giù: su `harness-ui/` la scheda
   *   avrebbe detto «nessuna» mentre due righe sotto c'era l'`AGENTS.md` della radice, per intero.
   *   Due verità diverse sulla stessa cosa nello stesso testo sono peggio di una sola incompleta.
   *   Chi ha bisogno del dato lo trova in `istruzioni`, che `schedaDiLavoro()` restituisce lo stesso.
   */
  return righe.join('\n');
}

/**
 * Costruisce la scheda leggendo davvero il disco. Non lancia mai.
 * ⛔ Le tre sonde girano IN PARALLELO: sono tre `spawn` di git più una manciata di `stat`, e in
 *    serie sarebbero la parte lenta di un preambolo che deve costare niente. Misurato su questo
 *    repo: 60-90 ms in parallelo.
 */
export async function schedaDiLavoro({
  cartella, permesso = null, modello = null, piattaforma = null, nomeProgetto = null,
  statoVolatile = true, fs, eseguiGit, confine,
} = {}) {
  if (typeof cartella !== 'string' || cartella.trim() === '') return null;
  const opzioniGit = eseguiGit ? { eseguiGit } : {};
  /* ⛔ Riga 51, P2 (linea Performance 0.2.7, 06/12/2026): fuori da un deposito niente `git`. Prima partivano quattro processi
     (`rev-parse` e `config` di `statoGit`, poi `config` e `log -3` in fila in `ultimiCommit`) per sapere che non c'era niente: su
     Windows ognuno costa decine di ms (11/11: 63,5 ms su 72,7 del primo messaggio). Il disco lo dice prima, senza lanciare niente,
     come Codex (`git-utils/src/info.rs:763-780`), Hermes (`coding_context.py:208-210`) e pi (`footer-data-provider.ts:17-48`).
     Il testo della scheda resta byte per byte quello di prima («not a repository», nessun commit). Con un esecutore iniettato
     (prove, CLI) decide lui, come prima.
     ⛔ Giro 2 (revisione del 06/12): il controllo gira accanto a `fattiDelProgetto` e `istruzioniPresenti`, ma DAVANTI a `statoGit` e
     `ultimiCommit`: dentro un deposito git parte solo dopo la sua risposta. Scelto così e non «git accanto»: lanciare git insieme al
     controllo rimetterebbe i quattro processi proprio fuori da un deposito, dove la cura li toglie. Il ritardo dentro è la sola
     risalita, 0,3-0,6 ms su un disco locale (misurato), contro le decine di ms di un `spawn`; su una cartella di rete profonda ogni
     livello è un giro di rete, e il controllo non ha un tempo massimo. */
  const conGit = !statoVolatile ? Promise.resolve(false)
    : eseguiGit ? Promise.resolve(true) : forseDentroUnDeposito(cartella).catch(() => true);

  const [git, commit, fatti, istruzioni] = await Promise.all([
    /* ⛔ `statoVolatile:false` toglie la riga che cambia più spesso (i file non salvati), per l'A/B
       sulla cache fra sessioni consecutive: è l'unica cosa in tutto il preambolo che si muove senza
       che nessuno abbia cambiato cartella, permesso o modello. Si misura, non si discute. */
    conGit.then((si) => (si ? statoGit(cartella, opzioniGit) : null)).catch(() => null),
    conGit.then((si) => (si ? ultimiCommit(cartella, opzioniGit) : [])).catch(() => []),
    fattiDelProgetto(cartella, { fs }).catch(() => null),
    istruzioniPresenti(cartella).catch(() => []),
  ]);

  return {
    testo: testoSchedaDiLavoro({ cartella, nomeProgetto, git, commit, fatti, istruzioni, permesso, modello, piattaforma, confine }),
    git, commit, fatti, istruzioni,
  };
}

/** Le variabili con cui git trova un deposito senza guardare il disco della cartella (git(1), «ENVIRONMENT VARIABLES»). */
const VARIABILI_CHE_SPOSTANO_IL_DEPOSITO = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR'];

/** ⛔ Giro 2: «non c'è» SOLO con ENOENT e ENOTDIR. Un permesso negato (EPERM, EACCES) o ogni altro errore vale «forse»: nel dubbio
 *  git parte come prima. Come DeepSeek `agent-instructions/src/files.ts:145-147` (`isMissingPathError`). */
const MANCA = new Set(['ENOENT', 'ENOTDIR']);
async function esiste(percorso, leggi = stat) {
  try { await leggi(percorso); return true; } catch (errore) { return !MANCA.has(errore?.code); }
}

/** La cartella è essa stessa una cartella di git (un deposito senza albero, o dentro `.git`): HEAD, objects e refs, come
 *  `is_git_directory()` di git (setup.c). */
async function eCartellaDiGit(cartella, leggi) {
  const [testa, oggetti, riferimenti] = await Promise.all([
    esiste(join(cartella, 'HEAD'), leggi), esiste(join(cartella, 'objects'), leggi), esiste(join(cartella, 'refs'), leggi),
  ]);
  return testa && oggetti && riferimenti;
}

/**
 * Riga 51, P2: `false` SOLO quando git non può trovare un deposito da `cartella`: nessun `.git` (cartella o file: worktree,
 * sottomodulo) risalendo fino alla radice del disco, nessun livello che sia esso stesso una cartella di git, nessuna variabile
 * che sposti il deposito. ⛔ Prudente di proposito: un `.git` rotto o vuoto dice «forse» e lascia decidere a git, come prima;
 * la risalita non si ferma a `GIT_CEILING_DIRECTORIES` né ai confini dei dischi, così vede sempre almeno quanto vede git.
 * Codex `codex-rs/git-utils/src/info.rs:763-780` (risale cercando `.git`), Hermes `agent/coding_context.py:208-210`,
 * pi `packages/coding-agent/src/core/footer-data-provider.ts:17-48`, DeepSeek `packages/context/agent-instructions/src/files.ts:232`.
 */
export async function forseDentroUnDeposito(cartella, { ambiente = process.env, disco = {} } = {}) {
  if (typeof cartella !== 'string' || cartella.trim() === '') return false;
  if (VARIABILI_CHE_SPOSTANO_IL_DEPOSITO.some((nome) => ambiente[nome])) return true;
  const { stat: leggi = stat, realpath: percorsoVero = realpath } = disco;
  const scritto = resolve(cartella);
  if (await risaliCercandoGit(scritto, leggi)) return true;
  /* ⛔ Giro 2: git risale dal percorso VERO (Git for Windows scioglie la cartella corrente con GetFinalPathNameByHandleW; altrove
     `getcwd()` è già fisico). Una giunzione, un link simbolico o un'unità subst o di rete verso una SOTTOCARTELLA di un deposito
     davano un falso «fuori». Solo quando la prima risalita dice «fuori»: dentro un deposito non costa niente. Hermes risale da
     `cwd.resolve()` (`agent/coding_context.py:209`), pi canonicalizza per lo stesso motivo (`core/resource-loader.ts:240-241`). */
  let vero;
  try { vero = await percorsoVero(scritto); } catch (errore) { return !MANCA.has(errore?.code); }
  return vero !== scritto && risaliCercandoGit(vero, leggi);
}

async function risaliCercandoGit(partenza, leggi) {
  let corrente = partenza;
  for (;;) {
    const [punto, diGit] = await Promise.all([esiste(join(corrente, '.git'), leggi), eCartellaDiGit(corrente, leggi)]);
    if (punto || diGit) return true;
    const sopra = dirname(corrente);
    if (sopra === corrente) return false;
    corrente = sopra;
  }
}

/**
 * Gli ultimi tre commit, in una riga ciascuno. Stessa forma di Hermes
 * (`coding_context.py:354`: `_git(root, "log", "-3", "--pretty=%h %s")`).
 * ⛔ Il soggetto si taglia a 72 caratteri: i nostri messaggi di commit sono lunghi apposta, e tre
 *    righe da 200 caratteri sono un terzo della scheda.
 */
export async function ultimiCommit(cartella, { eseguiGit } = {}) {
  if (typeof eseguiGit !== 'function') {
    /* Nessun esecutore iniettato: si usa quello di `workspace-info.mjs` passando da `statoGit`?
       No — quello non espone `git log`. Si fa qui, con lo stesso stile: spawn, timeout, mai throw. */
    const { spawn } = await import('node:child_process');
    /* ⛔ Blocco 9 del Git sicuro (31/10/2026, misurato): questo `git log` parte da solo all'inizio del lavoro, e con una cartella copiata
       che porta `log.showSignature` + `gpg.program` e un commit firmato faceva partire quel programma. Ora con la cura delle letture
       (chiavi eseguibili della cartella spente, `log.showSignature=false`); se Git non sa dirle, la scheda resta senza commit. */
    const base = ambienteSenzaVariabiliDelServer();
    const sicuro = await ambienteGitSicuro(cartella, base);
    if (!sicuro) return [];
    return await new Promise((risolvi) => {
      let uscita = '';
      let processo;
      /* ⛔ 17/09/2026 (A-bis): `env` dichiarato — senza, il figlio eredita l'ambiente INTERO del server (token e chiavi compresi). */
      try { processo = spawn('git', ['log', '-3', '--pretty=%h %s'], { cwd: cartella, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...base, ...sicuro } }); }
      catch { risolvi([]); return; }
      processo.stdout?.on('error', () => {}); // L-2: con una cartella oltre i 260 caratteri il canale emette `read ENOTCONN`
      const timer = setTimeout(() => { try { processo.kill(); } catch { /* già morto */ } risolvi([]); }, 4000);
      processo.stdout?.on('data', (pezzo) => { uscita += String(pezzo); });
      processo.on('error', () => { clearTimeout(timer); risolvi([]); });
      processo.on('close', (codice) => { clearTimeout(timer); risolvi(codice === 0 ? tagliaCommit(uscita) : []); });
    });
  }
  const uscita = await eseguiGit(['log', '-3', '--pretty=%h %s'], cartella);
  return uscita ? tagliaCommit(uscita) : [];
}

function tagliaCommit(uscita) {
  return String(uscita).split('\n').map((r) => r.trim()).filter(Boolean)
    .map((r) => (r.length > 72 ? `${r.slice(0, 71)}…` : r))
    .slice(0, 3);
}
