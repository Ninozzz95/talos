/**
 * git-service.mjs — W1-05 (05/09). Lo stato Git di una sessione: **status,
 * stage, unstage, commit, ramo**. Ledger: `.claude/LEDGER-W1-05-GIT-SERVICE-2026-09-05.md`.
 *
 * Serve a W1-06, la Review a **due sorgenti dichiarate**: «Ultimo giro
 * agente» viene dagli eventi, «Non committato» viene da qui. Le due non si
 * mescolano mai, e questo file risponde solo della seconda.
 *
 * ⛔⛔⛔ IL REMOTO — F6-2 (27/09/2026), che RISCRIVE il PIN del 05/09 («`push` non esiste in questo file»). Owner, 26-27/09
 * (memoria `decisioni-owner-f6-github-26-09`, punti 2 e 16-23): recupera, scarica e invia esistono, e valgono queste regole,
 * che `tests/git-service.test.mjs` pinna leggendo il sorgente:
 *   · `push` compare in UN solo posto (`invia`), sempre con `--porcelain`, MAI `--force`/`-f`/`--force-with-lease`/`--mirror`/
 *     `--delete`: un ramo indietro rispetto al remoto si RIFIUTA per nome (`GIT_BEHIND`), non si spinge; il remoto e il ramo si
 *     scrivono nella risposta, e la conferma (remoto + ramo) sta nella scheda, prima del clic — mai dall'agente;
 *   · nessuna richiesta nel terminale (`GIT_TERMINAL_PROMPT=0`, GitHub Desktop `lib/git/authentication.ts:5-9`): le credenziali
 *     le dà il gestore del sistema (su Windows Git Credential Manager, che se serve apre la SUA finestra — punto 17);
 *   · il recupero parte solo col clic (punto 18) e si può FERMARE (punto 23); scarica e invia no: hanno un tempo massimo
 *     (`TIMEOUT_RETE_MS`) oltre il quale si fermano da sole e lo dicono, e i lock che il nostro processo ucciso ha lasciato si
 *     tolgono (Hermes `apps/desktop/electron/gitlock.ts:1-20`: git non li ripulisce mai da solo);
 *   · scarica come GitHub Desktop (`lib/git/pull.ts:115-135`): se `pull.ff` tace si passa `--ff`; `pull.rebase` vale sempre;
 *     niente `--autostash` (punto 20): i file che il download sovrascriverebbe si dicono per nome (`GIT_WORKTREE_DIRTY`) e la
 *     scheda offre «Metti da parte e scarica»;
 *   · l'esito si legge da un formato per macchine — `push --porcelain` (flag ` `/`+`/`-`/`*`/`!`/`=`, git-push(1) 2.55),
 *     `rev-list --left-right --count` — mai dall'inglese di git (regola di F6-1);
 *   · `--` davanti al remoto e al ramo, e un remoto che comincia per `-` non esiste (GitHub Desktop `pull.ts:47-51`).
 *
 * ═══════════════════════════════════════════════════════════════════════
 * LA RICERCA CHE HA CAMBIATO IL DISEGNO (fonti + data, tutte del 05/09/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * 1. ⛔ `git status` si legge SEMPRE con `-z` — git-scm.com/docs/git-status,
 *    letto il 05/09/2026: «Without the `-z` option, pathnames with "unusual"
 *    characters are quoted as explained for the configuration variable
 *    `core.quotePath`». MISURATO su git 2.55.0.windows.3: senza `-z`
 *    `àccento.txt` arriva come `"\303\240ccento.txt"` (ottale, fra
 *    virgolette) e `con spazio.txt` fra virgolette. Con `-z`: byte grezzi,
 *    nessun escape da disfare. Su un progetto italiano non è un caso limite.
 *
 * 2. ⛔ Nel formato `-z` una RINOMINA cambia forma e **ordine** — stessa
 *    pagina: «the `->` is omitted from rename entries and the field order is
 *    reversed (e.g. `from -> to` becomes `to` `from`)». MISURATO: senza `-z`
 *    → `R  vecchio.txt -> nuovo.txt`; con `-z` → `R  nuovo.txt<NUL>vecchio.txt`.
 *    Un parser che non lo sa mostra ogni rinomina AL CONTRARIO.
 *
 * 3. ⭐ Perché **v1** e non `--porcelain=v2` (la domanda era aperta nel brief).
 *    Stessa pagina: «Version 1 porcelain format is similar to the short
 *    format, but is **guaranteed not to change in a backwards-incompatible
 *    way** between Git versions or based on user configuration. This makes it
 *    ideal for parsing by scripts.» Per v2 la stessa garanzia NON è scritta;
 *    dice solo che gli header sono estensibili e che «Parsers should ignore
 *    headers they don't recognize». ⇒ v1 è la scelta con la promessa scritta,
 *    e v2 non porterebbe niente che ci serva: i suoi campi in più sono modi,
 *    oggetti e punteggio di somiglianza, che la Review non mostra.
 *    ⛔ E v2 NON risolve la rinomina: MISURATO, anche lì l'ordine è
 *    `<path><sep><origPath>`, cioè di nuovo «prima il DOVE, poi il DA».
 *
 * 4. ⛔⛔⛔ **`git commit -- <percorsi>` NON committa quello che è in STAGE.**
 *    git-scm.com/docs/git-commit, `--only`, letto il 05/09/2026: «Make a
 *    commit by taking the **updated working tree contents** of the paths
 *    specified on the command line, disregarding any contents that have been
 *    staged for other paths. This is the default mode of operation of git
 *    commit if any paths are given on the command line». MISURATO: messo in
 *    stage `v1-STAGED`, poi cambiato il file in `v2-WORKTREE`, poi
 *    `git commit -F msg -- a.txt` ⇒ nel commit c'è **`v2-WORKTREE`**.
 *    ⇒ Due conseguenze opposte, ed entrambe contano:
 *      ⭐ BUONA — un percorso esplicito **non trascina** ciò che un'altra
 *        sessione ha messo in stage: MISURATO, `altro.txt` è rimasto in stage
 *        e fuori dal commit. È la cura vera del difetto «due sessioni, stessa
 *        cartella, intrecciano i commit», ed è git stesso a garantirla.
 *      ⛔ CATTIVA — se il file è cambiato DOPO lo stage, finisce nel commit
 *        la versione nuova, cioè **non quella che la Review ha mostrato**.
 *        Silenziosa. Per questo `commit()` **rifiuta** quel caso per nome
 *        (`GIT_WORKTREE_DIFFERS`) invece di committare la cosa sbagliata.
 *
 * 5. ⛔⛔ La magia dei pathspec **sopravvive a `--`**, e scavalca lo scoping.
 *    MISURATO: da una sottocartella, `git add -- :/` ha messo in stage
 *    **l'intero repository** (`:/` = "dalla radice del repo"), e
 *    `:(exclude)…` filtra a piacere. La cura è `--literal-pathspecs` —
 *    git-scm.com/docs/git, letto il 05/09/2026: «Treat pathspecs literally
 *    (i.e. no globbing, no pathspec magic)». MISURATO: con quel flag `:/`
 *    diventa un nome di file letterale che non esiste e git rifiuta.
 *    ⇒ Ogni comando di questo file lo porta, SEMPRE, anche in lettura.
 *
 * 6. ⛔⛔ L'indice è CONDIVISO con l'owner e con le altre sessioni, e
 *    `git status` di suo **scrive**: git-scm.com/docs/git, letto il
 *    05/09/2026 — «this will prevent `git status` from refreshing the index
 *    as a side effect. This is useful for processes running in the background
 *    which do not want to cause lock contention». ⇒ tutto ciò che LEGGE porta
 *    `--no-optional-locks`: un pannello Review che si aggiorna non deve
 *    prendersi `index.lock` sotto le mani di chi sta lavorando.
 *
 * 7. ⛔ `git branch --show-current`, non `rev-parse --abbrev-ref HEAD`.
 *    MISURATO, due casi in cui il secondo mente o muore:
 *      · repo appena creato, nessun commit ⇒ `rev-parse` esce **128**
 *        («ambiguous argument 'HEAD'»), `--show-current` risponde `master`;
 *      · HEAD staccata ⇒ `rev-parse` risponde la **stringa `HEAD`**, che
 *        sembra un nome di ramo; `--show-current` risponde `''`, cioè la
 *        verità: nessun ramo.
 *    ⛔ `src/workspace-context.mjs` usa ancora la prima forma: è un rilievo
 *    REGISTRATO nel ledger, non corretto qui — non è la mia riga.
 *
 * 8. ⛔ Su Windows `spawn`/`execFile` con argomenti non fidati è stato una
 *    RCE quando l'eseguibile è un `.bat`/`.cmd`: CVE-2024-27980, e il suo
 *    bypass CVE-2024-36138 (nodejs.org/en/blog/vulnerability/april-2024-security-releases-2,
 *    letto il 05/09/2026) — «command injection … even if the shell option is
 *    not enabled». Qui l'eseguibile è `git` (che risolve a `git.exe`) e
 *    `process-policy` impone `shell:false`; in più nessun argomento è mai
 *    concatenato in una stringa, i percorsi vanno dopo `--`, e i nomi che
 *    cominciano per `-` o `:` sono rifiutati a monte da `normalizzaPercorso`.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * I CONFINI — misurati su questo repository, non presunti
 * ═══════════════════════════════════════════════════════════════════════
 *
 * ⛔ **Questa cartella è un WORKTREE**: `.git` è un FILE
 * (`gitdir: …/AVM/.git/worktrees/AVM-harness-desktop`), non una directory.
 * Per questo NIENTE qui dentro cerca `.git` come cartella per decidere se
 * un posto è un repository: la domanda si fa a git, con
 * `rev-parse --show-toplevel --show-prefix`. VERIFICATO: da qui
 * `--show-toplevel` risponde `…/AVM-harness-desktop`, cioè la radice del
 * worktree, non quella del clone originale.
 *
 * ⛔ **La cartella della sessione può essere una SOTTOCARTELLA del repo.**
 * MISURATO: da una sottocartella, `git status` **senza** pathspec elenca
 * TUTTO il repository padre — cioè file che il workspace non contiene. Per
 * questo ogni lettura è ristretta con `-- .`, e i percorsi che git restituisce
 * (sempre relativi alla RADICE del repo: «paths shown will always be relative
 * to the repository root») vengono riportati al vocabolario della sessione
 * togliendo `--show-prefix`. ⇒ Fuori di qui esiste **un solo vocabolario**:
 * percorsi relativi alla cartella della sessione.
 *
 * ⛔ **Repo annidati — W1-13**: un repository dentro il workspace ha fiducia
 * PROPRIA e non si attraversa (`src/workspace-context.mjs`, che li elenca
 * fermandosi su `existsSync(join(sotto,'.git'))`). Qui il confine lo tiene
 * git stesso, ed è MISURATO: il padre vede `?? annidato/` — la cartella, mai
 * i file dentro — **anche con `-uall`**. Questo file non fa niente per
 * scavalcarlo; si limita a **dirlo**, marcando quella voce `repoAnnidato:true`
 * con lo stesso identico test del modulo di W1-13, così la Review non
 * presenta come «file da aggiungere» il contenuto di un altro repository.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile } from 'node:child_process';
import { ARGOMENTI_DIFF_SICURI, argomentiGitSicuri } from './kernel/git-sicuro.mjs';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

import { isPathInside } from './path-policy.mjs';
import { indirizziPerIlDispositivo, indirizzoPerIlDispositivo } from './remoto/indirizzo-git.mjs';
import { createProcessPolicy } from './process-policy.mjs';
import { cartellaScratchAttesa, fuoriDaOgniDeposito, radiceScratch } from './scratch.mjs';
import { ogniResolveFermaGit } from './git-sonda-resolve.mjs'; import { accessoEffettivo, aiutantiDaFissare, elencoENomi, improntaFuoriDalDeposito, motivoUnico, nienteInviato, perche, rifiutoDelControllo, rifiutoPerLeImpostazioni } from './git-invio-accesso.mjs'; import { valoriPerLaCarta } from './git-invio-carta.mjs';

/**
 * ⛔ Le chiavi d'ambiente che git può vedere. `HOME`/`USERPROFILE` NON sono
 * di comodo: senza, git non trova `~/.gitconfig` e quindi non trova
 * `user.name`/`user.email` — cioè `commit()` fallirebbe sull'identità.
 * ⛔ Nessuna variabile `GIT_*`: le due che ci servono (`GIT_OPTIONAL_LOCKS`,
 * `GIT_LITERAL_PATHSPECS`) sono passate come FLAG sulla riga di comando, dove
 * si vedono in un test e in un log, invece che come ambiente invisibile.
 */
const AMBIENTE_GIT = Object.freeze([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC',
  'HOME', 'USERPROFILE', 'TMP', 'TEMP', 'LANG', 'LC_ALL',
  /* giro 3 di A2: la revisione del commit spegne gli attributi di sistema (`GIT_ATTR_NOSYSTEM=1`) */
  'GIT_ATTR_NOSYSTEM',
]);

/**
 * ⛔ Davanti a OGNI sottocomando, con UNA eccezione nominata (`percorsiCostanti`, solo lo stash di F6-1: vedi `git()`). Il primo tiene le mani
 * lontane da `index.lock` su un indice condiviso (ricerca 6), il secondo
 * toglie ai percorsi del client ogni potere di pathspec (ricerca 5).
 * A2 giro 14 (C1): `--no-replace-objects` in un punto solo. `cat-file`, `rev-list`, `diff-tree` seguivano `refs/replace/*`, il push
 *   manda gli oggetti veri: un sostituto pulito nascondeva il commit col segreto al controllo. Ora ogni git del servizio legge
 *   gli oggetti veri, come li manda il push (gli innesti di `info/grafts` li rifiuta gia il remoto: verifica del giro 13).
 */
const FLAG_SEMPRE = Object.freeze(['--no-optional-locks', '--literal-pathspecs', '--no-replace-objects']);
/*
 * ⛔ 31/10/2026 (PROPOSTA-GIT-SICURO, rev. 3, OK di CLI e Mobile): ciò che la scheda Git fa da sola gira con le chiavi eseguibili della
 *   cartella spente (fsmonitor, filtri, textconv, ganci, firme, sottomoduli: misurato che `status` le esegue). Le AZIONI della persona
 *   (aggiungi, salva, cambia ramo, invia, annulla…) restano come in ogni IDE: i suoi filtri (LFS) e i suoi ganci girano.
 * ⛔ Blocco 9 (31/10, Mobile; OK di CLI e Performance): la lista è delle AZIONI, non delle letture. Prima si elencavano le letture e
 *   `stash` non c'era: `git stash list`, che la scheda lancia da sola, faceva partire il `gpg.program` di una cartella copiata (misurato).
 *   Ora la cura è DI SERIE e resta fuori solo ciò che sta qui: un sottocomando nuovo o dimenticato è protetto.
 * ⛔ Questa lista regge finché questi sottocomandi partono SOLO da un gesto della persona (Mobile): un `fetch` o un `pull` automatico
 *   (un timer, un aggiornamento della scheda) NON va aggiunto qui sotto un nome d'azione — una lettura automatica riceve la cura.
 */
/* una parola per sottocomando, in una stringa sola: la guardia del remoto (git-service.test, «PIN — il remoto») conta i comandi `push`
   scritti come argomento di git, e questa è una lista di nomi, non un comando.
   ⛔ D-14 (31/10): solo ciò che il servizio lancia davvero. Un nome tenuto «per sicurezza» è un sottocomando che esce dalla cura il giorno che
   qualcuno lo lancia: `worktree list`, `tag --list`, `submodule status` erano azioni. Chi ne aggiunge uno lo aggiunge qui, sapendo cosa fa. */
const AZIONI_DELLA_PERSONA = new Set('add apply checkout clean commit fetch init pull push reset switch update-ref'.split(' '));
const STASH_CHE_LEGGONO = new Set(['list', 'show']);
const RAMO_CHE_SCRIVE = /^(-[mMdDcC]|--(move|delete|copy|force|unset-upstream|set-upstream-to(=.*)?))$/u;
/* le opzioni con cui Git elenca invece di creare (builtin/branch.c): con queste il nome che segue è un filtro, non un ramo nuovo */
const RAMO_CHE_ELENCA = /^(-l|--list|--(no-)?contains(=.*)?|--(no-)?merged(=.*)?|--points-at(=.*)?)$/u;

/** Il sottocomando di una riga di Git (dopo le opzioni globali come `-c chiave=valore`) e ciò che lo segue. */
function sottocomandoDi(argomenti) {
  const a = Array.isArray(argomenti) ? argomenti : [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === '-c' || a[i] === '-C') { i += 1; continue; }
    if (typeof a[i] === 'string' && !a[i].startsWith('-')) return { sotto: a[i], resto: a.slice(i + 1) };
  }
  return { sotto: '', resto: [] };
}

/** Vero solo per un'azione della persona (fuori dalla cura); tutto il resto, anche ciò che nessuno ha elencato, riceve la cura. */
export function eAzioneDellaPersona(argomenti) {
  const { sotto, resto } = sottocomandoDi(argomenti);
  if (sotto === 'stash') return !STASH_CHE_LEGGONO.has(resto[0]);
  if (sotto === 'branch') {
    if (resto.some((x) => RAMO_CHE_SCRIVE.test(x))) return true;
    return !resto.some((x) => RAMO_CHE_ELENCA.test(x)) && resto.some((x) => !x.startsWith('-'));
  }
  return AZIONI_DELLA_PERSONA.has(sotto);
}

/* Performance (blocco 9): le chiavi della cartella si leggono UNA volta per chiamata del servizio e valgono per tutti i suoi comandi
   (uno «stato» ne lancia cinque o sei: ~13 ms invece di ~65). Finita la chiamata la lettura si butta: nessuna cache fra due aperture. */
const curaDellaChiamata = new AsyncLocalStorage();
/** I metodi del servizio, ognuno dentro la sua lettura delle chiavi (vuota all'inizio di ogni chiamata). */
function conUnaCuraPerChiamata(metodi) {
  return Object.freeze(Object.fromEntries(Object.entries(metodi).map(([nome, fn]) => [nome,
    typeof fn === 'function' ? (...argomenti) => curaDellaChiamata.run(new Map(), () => fn(...argomenti)) : fn])));
}

const TIMEOUT_LETTURA_MS = 15_000;
const TIMEOUT_SCRITTURA_MS = 60_000;
/**
 * F6-2 — parlare col remoto. Le chiavi in PIÙ servono a chi git lancia per le credenziali: Git Credential Manager su Windows
 * (config e tracce sotto `LOCALAPPDATA`/`APPDATA`, l'utente per il Credential Manager di Windows), OpenSSH (`SSH_AUTH_SOCK` per un
 * agente su Linux/macOS). `GIT_TERMINAL_PROMPT` la impostiamo noi a `0`; `GCM_INTERACTIVE` passa se l'owner l'ha impostata.
 * ⛔ Il tempo massimo di un'operazione di rete: oltre, si ferma da sola e lo dice (owner, punto 23).
 */
const AMBIENTE_REMOTO = Object.freeze([...AMBIENTE_GIT, 'LOCALAPPDATA', 'APPDATA', 'USERNAME', 'ProgramData', 'PROGRAMDATA', 'SSH_AUTH_SOCK', 'GIT_TERMINAL_PROMPT', 'GCM_INTERACTIVE']);
const TIMEOUT_RETE_MS = 5 * 60_000;
/** I lock che un `git fetch`/`pull`/`push` ucciso a metà può lasciare (Hermes `gitlock.ts:20`): si tolgono solo se sono NOSTRI (nati dopo il nostro avvio). */
const LOCK_DI_RETE = Object.freeze(['FETCH_HEAD.lock', 'shallow.lock', 'index.lock', 'HEAD.lock', 'ORIG_HEAD.lock']);
/** Un `git status` di un monorepo enorme non deve diventare un errore misterioso: oltre questo si dice PERCHÉ. */
const TETTO_USCITA_BYTE = 32 * 1024 * 1024;
const TETTO_MESSAGGIO_BYTE = 64 * 1024;

/**
 * A2 giro 15 (medio della verifica 14): un indirizzo senza utente:parola, per cio che esce dal servizio (`remoti`, `urlsInvio`).
 * Le forme comuni restano uguali (https senza credenziali, `git@host:percorso`, cartelle locali): la scheda e il ponte le confrontano.
 * Con schema: via tutto fino all'ultima `@` prima del primo `/`. Senza schema (`u:parola@host:r.git`): via la parte prima di `@` se
 * ha i due punti. Se dopo resta una `@` che non e `git@`, la forma non si separa: esce quella del dispositivo (solo impronta).
 */
export function senzaCredenziali(grezzo) {
  if (typeof grezzo !== 'string' || !grezzo.includes('@')) return grezzo;
  let fuori = grezzo;
  const schema = /^([A-Za-z][A-Za-z0-9+.-]*:\/\/)([^/]*)$|^([A-Za-z][A-Za-z0-9+.-]*:\/\/)([^/]*)(\/.*)$/su.exec(grezzo);
  if (schema) {
    const [testa, autorita, resto] = schema[1] ? [schema[1], schema[2], ''] : [schema[3], schema[4], schema[5]];
    const utente = autorita.slice(0, Math.max(0, autorita.lastIndexOf('@')));
    fuori = `${testa}${utente === 'git' ? 'git@' : ''}${autorita.slice(autorita.lastIndexOf('@') + 1)}${resto}`;
  } else {
    const scp = /^([^@/\\]*)@(.*)$/su.exec(grezzo);
    if (scp && scp[1].includes(':')) fuori = scp[2];
  }
  return /@/u.test(fuori.replace(/^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/)?git@/u, '')) ? indirizzoPerIlDispositivo(grezzo) : fuori;
}

/** A2 giro 15: la riga che il pre-push di TALOS scrive quando ferma un invio verso un indirizzo non controllato. */
const SEGNO_INDIRIZZO_FERMATO = 'TALOS: push stopped, address not checked';
/** Un valore dentro apici singoli di sh: letterale, anche con spazi, barre rovesciate, `*`, `$` o a capo. */
const apiciSh = (s) => `'${String(s).replace(/'/gu, `'\\''`)}'`;
/** A2 giro 17: la riga che il gancio di TALOS scrive quando ha controllato l'indirizzo (seguita dal nonce di QUEL push). */
const SEGNO_INDIRIZZO_CONTROLLATO = 'TALOS: push checked';
/**
 * A2 giro 17 (H3a, H3b, H4, cura 5): il controllo del pre-push di TALOS come funzione sh in una riga, senza comandi esterni.
 * git gli passa in $2 l'indirizzo che ha gia scelto; il gancio lo confronta ESATTO (`case` con la variabile tra virgolette: niente
 * prefissi, niente caratteri jolly) con gli indirizzi controllati, che arrivano nell'ambiente del processo git (`TALOS_INVIO_<i>`):
 * nessun indirizzo, e quindi nessun user:token, finisce in un file o sulla riga di comando. Uguale: scrive il segno col nonce (la
 * prova che il gancio e girato davvero) ed esce 0. Diverso: scrive il segno di arresto ed esce 1, e il push verso quell'indirizzo non parte.
 */
function controlloDInvioSh(quanti, nonce) {
  const casi = Array.from({ length: Math.max(quanti, 1) }, (_, i) => `"$TALOS_INVIO_${i}"`).join('|');
  /* A2 giro 18 (A2): `nonce` null = il nonce sta SOLO nell'ambiente del processo git (`TALOS_INVIO_PROVA`), mai nel file del ripiego */
  const prova = nonce === null ? `"${SEGNO_INDIRIZZO_CONTROLLATO} $TALOS_INVIO_PROVA"` : apiciSh(`${SEGNO_INDIRIZZO_CONTROLLATO} ${nonce}`);
  return `talos_invio(){ while IFS= read -r _r; do :; done; case "$2" in ${casi}) [ -n "$2" ] && { echo ${prova} >&2; exit 0; } ;; esac; echo ${apiciSh(SEGNO_INDIRIZZO_FERMATO)} >&2; exit 1; }`;
}
/**
 * A2 giro 18 (A1): i nomi che `git hook list -z` stampa, separati da NUL e SENZA trim: un nome vuoto (`[hook ""]`) o con spazi
 * davanti e un gancio vero, e si spegne con `-c hook.<nome esatto>.enabled=false`. Solo l'ultimo NUL chiude l'elenco. Un gancio gia
 * spento dal deposito esce come `disabled<TAB><nome>`: si spengono tutti e due (il deposito potrebbe riaccenderlo durante l'invio).
 */
function nomiDeiGanci(stdout) {
  const s = String(stdout ?? '');
  if (s === '') return [];
  const parti = s.split('\0');
  if (parti.at(-1) === '') parti.pop();
  return parti.flatMap((n) => (n.startsWith('disabled\t') ? [n, n.slice('disabled\t'.length)] : [n]));
}
/**
 * A2 giro 15 (C4), solo per un git SENZA ganci da configurazione (prima della 2.54): la cartella dei ganci di UN invio, fuori dal
 * deposito, con dentro il solo `pre-push` (lo stesso controllo, che legge gli indirizzi dall'ambiente). Se un altro processo la toglie
 * o la riscrive, manca la prova col nonce e l'invio non torna mai ok.
 */
async function preparaGanciDInvio(quanti) {
  const cartella = (await cartellaScratchAttesa('talos-invio-')).replace(/\\/gu, '/');
  const via = () => rm(cartella, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }).catch(() => {});
  try { await writeFile(`${cartella}/pre-push`, ['#!/bin/sh', controlloDInvioSh(quanti, null), 'talos_invio "$@"', ''].join('\n'), { mode: 0o700 }); } catch (errore) { await via(); throw errore; }
  return { cartella, via };
}
/** A2 giro 17 (Z1): le righe di stderr scritte da git e dai ganci locali; quelle `remote:` le scrive il remoto e non contano. */
const righeLocaliDi = (stderr) => String(stderr ?? '').split('\n').map((l) => l.replace(/\r$/u, '')).filter((l) => !l.startsWith('remote:'));
/** F6-3: i commit che la bozza di una PR legge (dal più recente); oltre, `commitOltre:true`. */
const TETTO_COMMIT_PR = 250;
/** F6-1: il diff di un file che la scheda mostra; oltre, torna troncato e lo dice. */
const TETTO_DIFF_BYTE = 2 * 1024 * 1024;
/** Le combinazioni XY che git documenta come "unmerged": un conflitto non è né staged né non-staged, è una terza cosa. */
const CONFLITTO = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

export class GitServiceError extends Error {
  constructor(message, code = 'GIT_COMMAND_FAILED') {
    super(message);
    this.name = 'GitServiceError';
    this.code = code;
  }
}

/**
 * Un percorso arrivato dal client è **testo non fidato**. Qui si decide, in
 * un posto solo, cosa può essere — e ogni rifiuto è per nome.
 *
 * ⛔ AL CONTRARIO, esplicitamente: assoluto no (porterebbe fuori dalla
 * sessione), `..` no (stessa cosa per un'altra strada), iniziale `-` no (un
 * argomento che sembra un'opzione), iniziale `:` no (è la magia di pathspec
 * MISURATA alla ricerca 5 — `--literal-pathspecs` la disinnesca già, e questa
 * è la seconda serratura sulla stessa porta), NUL no.
 *
 * @returns {string} il percorso normalizzato con `/`, relativo alla cartella
 */
export function normalizzaPercorso(cartella, percorso) {
  if (typeof percorso !== 'string' || percorso.trim() === '' || percorso.includes('\0')) {
    throw new GitServiceError('Invalid path', 'GIT_PATH_INVALID');
  }
  if (isAbsolute(percorso) || /^[a-zA-Z]:/u.test(percorso)) {
    throw new GitServiceError('The path must be relative to the session folder', 'GIT_PATH_INVALID');
  }
  if (percorso.startsWith('-')) {
    throw new GitServiceError('A path cannot start with “-”', 'GIT_PATH_INVALID');
  }
  if (percorso.startsWith(':')) {
    throw new GitServiceError('A path cannot start with “:”', 'GIT_PATH_INVALID');
  }
  const pezzi = percorso.split(/[\\/]+/u);
  if (pezzi.some((p) => p === '..')) {
    throw new GitServiceError('The path leaves the session folder', 'GIT_PATH_INVALID');
  }
  const pulito = pezzi.filter((p) => p !== '' && p !== '.').join('/');
  if (pulito === '') throw new GitServiceError('Invalid path', 'GIT_PATH_INVALID');
  /* ⛔ Terza serratura: il controllo lessicale di containment che usa già il resto del server (`path-policy.isPathInside`), su percorsi REALI — così un giorno in cui una delle due regole sopra cambiasse, questa continuerebbe a mordere. */
  if (!isPathInside(cartella, resolve(cartella, pulito))) {
    throw new GitServiceError('The path leaves the session folder', 'GIT_PATH_INVALID');
  }
  return pulito;
}

/**
 * Analizza l'uscita di `git status --porcelain=v1 -z`.
 *
 * ⛔ La forma è: `XY<spazio><percorso><NUL>`, e per una rinomina/copia
 * **due** campi — `XY<spazio><DOVE><NUL><DA><NUL>` — con l'ordine INVERTITO
 * rispetto alla forma leggibile (ricerca 2, misurata). Chi legge questa
 * funzione deve sapere che `da` viene DOPO nel flusso ma è il PRIMA nel tempo.
 *
 * @param {string} testo uscita grezza, già decodificata una volta sola
 * @returns {Array<{x:string,y:string,percorsoRepo:string,daRepo:string|null}>}
 */
/**
 * ⭐ G-05 (pannello v2, owner 29/10/2026) — `git diff HEAD --numstat -z` in `percorsoRepo → { aggiunte, rimozioni }`. Forma (git-scm
 * «diff-format», `--numstat -z`, letto il 29/10/2026): «aggiunte TAB rimozioni TAB percorso NUL»; per un rinomino il percorso è vuoto
 * e seguono «vecchio NUL nuovo NUL». Un file binario porta «-» e «-»: niente numeri (null), mai «+0».
 */
export function analizzaNumstat(testo) {
  const conti = new Map();
  const pezzi = String(testo ?? '').split('\0');
  for (let i = 0; i < pezzi.length; i += 1) {
    const m = /^(-|\d+)\t(-|\d+)\t(.*)$/su.exec(pezzi[i].replace(/^\n/u, ''));
    if (!m) continue;
    let percorso = m[3];
    if (percorso === '') { percorso = pezzi[i + 2] ?? ''; i += 2; } // rinomino: vecchio, nuovo
    if (!percorso) continue;
    const num = (x) => (x === '-' ? null : Number(x));
    conti.set(percorso, { aggiunte: num(m[1]), rimozioni: num(m[2]) });
  }
  return conti;
}

export function analizzaStatoPorcelain(testo) {
  if (typeof testo !== 'string') throw new GitServiceError('git output not readable', 'GIT_COMMAND_FAILED');
  const campi = testo.split('\0');
  const voci = [];
  let i = 0;
  while (i < campi.length) {
    const riga = campi[i];
    i += 1;
    if (riga === '') continue; // la coda dopo l'ultimo NUL, e nient'altro
    if (riga.length < 4 || riga[2] !== ' ') {
      throw new GitServiceError('git status line not recognized', 'GIT_COMMAND_FAILED');
    }
    const x = riga[0];
    const y = riga[1];
    const percorsoRepo = riga.slice(3);
    let daRepo = null;
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      /* ⛔ Il campo in più c'è SOLO qui. Consumarlo sempre spezzerebbe l'allineamento di tutte le voci successive. */
      if (i >= campi.length) throw new GitServiceError('Rename without a source path', 'GIT_COMMAND_FAILED');
      daRepo = campi[i];
      i += 1;
    }
    voci.push({ x, y, percorsoRepo, daRepo });
  }
  return voci;
}

/** Dalla coppia XY al vocabolario che la Review mostra. `X` = indice, `Y` = albero di lavoro (git-status(1)). */
function descrivi(x, y) {
  const xy = `${x}${y}`;
  if (CONFLITTO.has(xy)) return { tipo: 'conflitto', staged: false, nonStaged: false, conflitto: true };
  if (x === '?' && y === '?') return { tipo: 'nonTracciato', staged: false, nonStaged: true, conflitto: false };
  if (x === '!' && y === '!') return { tipo: 'ignorato', staged: false, nonStaged: false, conflitto: false };
  const lettera = x !== ' ' && x !== '?' && x !== '!' ? x : y;
  const tipo = { M: 'modificato', A: 'aggiunto', D: 'eliminato', R: 'rinominato', C: 'copiato', T: 'tipoCambiato' }[lettera] ?? 'modificato';
  return {
    tipo,
    staged: x !== ' ' && x !== '?' && x !== '!',
    nonStaged: y !== ' ' && y !== '?' && y !== '!',
    conflitto: false,
  };
}

/**
 * @param {object} deps
 * @param {(sessionId:string)=>string|null} deps.cartellaDiSessione ⛔ L'UNICA
 *   autorità sulla cartella, esattamente come in `terminal-registry.mjs`: il
 *   client NOMINA una sessione, non sceglie mai un percorso di lavoro. Un id
 *   sconosciuto torna `null` e qui non succede niente — nessun ripiego sul
 *   primo progetto configurato (era il difetto di `server.mjs:589`, W1-01).
 * @param {Function} [deps.eseguiGitFn] SOLO per i test: sostituisce l'esecuzione vera.
 */
/** A2 di TALOS Cyber: quanto aspetta il commit la revisione di sicurezza, poi «non fatta» e avanti; e il diff che le si passa. */
export const TEMPO_REVISIONE_MS = 90_000;
/* Giro 3 (verificatore: `.gitattributes -diff`, `info/attributes binary` e `core.attributesFile` nascondevano la chiave come «Binary
   files differ»): il diff lo produce TALOS, non il repository — `--text` legge ogni file come testo, `--binary` porta i byte, e
   `git()` con `revisione: true` aggiunge `-c core.attributesFile= -c diff.external=` e `GIT_ATTR_NOSYSTEM=1`. */
const ARGOMENTI_DIFF_REVISIONE = Object.freeze(['--no-color', '--no-ext-diff', '--no-textconv', '--text', '--binary', '-U3']);
const CHIAVI_DELLA_REVISIONE = Object.freeze(['-c', 'core.attributesFile=', '-c', 'diff.external=', '-c', 'core.quotePath=false']);
const sha256Testo = (t) => createHash('sha256').update(String(t ?? ''), 'utf8').digest('hex');
/* giro 4 di A2: l'albero vuoto di git (base di un primo commit), il tetto dei file letti per intero, il tempo della lettura */
const TETTO_FILE_ALBERO = 2000;
/* A2 giro 5 (S1): quanti commit mai visti (arrivati durante la revisione, non ancora su un remoto) si leggono uno per uno */
const TETTO_COMMIT_MAI_VISTI = 50;
/* A2 giro 12 (I1): i commit che il remoto non ha, letti uno per uno da invia() prima del push; oltre, solo l'albero intero del piu
   vecchio non letto (l'esito lo dice: controlloSegreti.parziale) */
/* A2 giro 13 (H19, H20): niente piu tetto di NUMERO all'invio (era 300 commit e 2000 file, poi «parziale» e ok:true). Si legge
   tutto entro un tetto di TEMPO; se il tempo finisce o un file non si legge, l'invio NON parte (motivo 'controllo-incompleto').
   Misura (repo finti, Windows): vedi tests/cyber-revisione-sicurezza-giro13.test.mjs e il rapporto del giro 13. */
const TEMPO_CONTROLLO_INVIO_MS = 120_000;
/* i motivi di `parziale` che vogliono dire «questo file non e stato letto» (gli altri, sottomodulo, lfs, archivio, grande, sono
   letti per quel che git porta) */
const MOTIVI_NON_LETTO = new Set(['troppi-file', 'non-letto', 'tempo']);
/* A2 giro 13 (H9): l'unica riga d'intestazione di un commit o di un tag che il controllo dei segreti salta */
const RIGA_HASH_INNOCUA = /^(?:tree|parent|object) [0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
/* A2 giro 10 (N8): quanti ref mossi o creati dai ganci si leggono uno per uno; gli altri restano nell'avviso, mai «annullato» */
const TETTO_REF_DEI_GANCI = 50;
/* A2 giro 6 (S1-02): oltre questi commit diversi nella foto dei rami remoti, la riga di comando sarebbe troppo lunga: nessuno si esclude */
const TETTO_REMOTI_ESCLUSI = 400;
const TEMPO_ALBERO_MS = 120_000;
const DURATA_GETTONE_MS = 120_000;
const DURATA_ATTESA_MS = 15 * 60_000;
const ORIGINI_DELLA_PERSONA = new Set(['carta-interfaccia', 'carta-cli']);
/*
 * A2 giro 20: la tabella UNICA delle chiavi di configurazione che nominano un programma o un aiutante durante il push (letta in
 * `git help --config`, git 2.55). Un solo principio: ogni chiave e FISSATA a un valore sicuro sulla riga di comando del push, oppure,
 * se non si puo fissare, e nell'IMPRONTA della carta (la carta la mostra, cambiata dopo la carta ferma l'invio, e il push la rilegge
 * DOPO, in ogni ambito). `re` e il pezzo della regex sulla chiave come la scrive git (sezione e nome minuscoli); `{R}` e il remoto.
 *   modi: 'impronta' (carta e impronta, valore effettivo fissato se si puo), 'fissata' (solo -c o opzione del push), 'rifiuto' (in
 *   impronta, e l'invio non parte se c'e). Le chiavi http.* non nominano programmi (http.proxy e un indirizzo): niente da fissare.
 *   core.pager e pager.push valgono solo con un terminale (il push di TALOS non ne ha); core.alternateRefsCommand gira dal lato del
 *   remoto (per un remoto cartella locale lo dice gia l'avviso del giro 19, D1d).
 */
export const CHIAVI_PROGRAMMA_INVIO = Object.freeze([
  { chiave: 'core.sshCommand', re: 'core\\.sshcommand', modo: 'impronta', fisso: '-c core.sshCommand=<valore effettivo, ssh se nessuno>' },
  { chiave: 'core.gitProxy', re: 'core\\.gitproxy', modo: 'impronta', fisso: 'nessun invio git:// (non si puo fissare: vince il primo)' },
  { chiave: 'core.askPass', re: 'core\\.askpass', modo: 'impronta', fisso: '-c core.askPass=' },
  { chiave: 'gpg.program', re: 'gpg\\.program', modo: 'impronta', fisso: '--no-signed, -c push.gpgSign=false' },
  { chiave: 'gpg.<format>.program', re: 'gpg\\..+\\.program', modo: 'impronta', fisso: '--no-signed, -c push.gpgSign=false' },
  { chiave: 'gpg.ssh.defaultKeyCommand', re: null, modo: 'fissata', fisso: '--no-signed, -c push.gpgSign=false (nessuna firma, il comando non serve)' },
  { chiave: 'hook.*', re: 'hook\\..+', modo: 'impronta', fisso: '-c hook.<n>.enabled=false per ogni nome, riletti dopo il push' },
  { chiave: 'core.hooksPath', re: null, modo: 'fissata', fisso: '-c core.hooksPath=<cartella che non esiste>' },
  { chiave: 'credential.helper', re: 'credential\\.(.+\\.)?helper', modo: 'impronta', fisso: '-c credential.helper= poi i valori effettivi' },
  { chiave: 'credential.<url>.helper', re: null, modo: 'impronta', fisso: 'come credential.helper (stessa regex)' },
  { chiave: 'remote.<name>.receivepack', re: 'remote\\..+\\.receivepack', modo: 'impronta', fisso: '--receive-pack=<valore confermato, git-receive-pack se nessuno>' },
  { chiave: 'remote.<name>.uploadpack', re: 'remote\\..+\\.uploadpack', modo: 'impronta', fisso: 'il push non lancia upload-pack; il controllo ls-remote: --upload-pack=git-upload-pack (giro 21, R1: anche [remote "<indirizzo>"])' },
  { chiave: 'remote.<name>.vcs', re: 'remote\\..+\\.vcs', modo: 'rifiuto', fisso: 'aiutante di trasporto: niente invio (reason push-transport-helper), per il nome e per ogni indirizzo d\'invio' },
  { chiave: 'protocol.allow / protocol.<x>.allow', re: null, modo: 'fissata', fisso: '-c protocol.allow=never, -c protocol.<x>.allow=never per ogni protocollo noto, always solo per quello confermato (giro 21, R4)' },
  /* giro 22 (M2) e giro 23 (M1, M2, B1): le chiavi http.* del deposito (local e worktree, anche http.<url>.*) decidono dove va il token
     https. Nel deposito passano solo postBuffer, lowSpeedLimit, lowSpeedTime e un sslVerify che git legge vero; ogni altra ferma
     l'invio. sslVerify e proxy effettivi sono fissati per indirizzo sulla riga di comando. Quelle globali e di sistema restano dell'owner.
     Giro 24 (M1, B1): anche sslCAInfo, sslCAPath, sslBackend, sslCert, sslKey, sslCertPasswordProtected, cookieFile, extraHeader e curloptResolve sono fissati per
     indirizzo intero ai valori effettivi letti prima del controllo (le liste: prima il vuoto, poi i valori; il vuoto di curloptResolve manca solo dove quella chiave, di
     chiunque sia, ferma git prima della rete: git-sonda-resolve.mjs, 0.2.9); una chiave senza valore non si puo fissare (il vuoto cambierebbe git): la rilettura di ogni
     ambito subito prima e subito dopo il controllo ls-remote, e prima del push, ferma l'invio se e cambiata. Giro 24 (B5): rifiutate APPOSTA anche se oneste, nel
     deposito: http.<url>.extraheader (la scrive actions/checkout, e porta il token), http.version, http.schannelCheckRevoke e http.sslBackend. Ognuna cambia la
     connessione che porta il token (intestazioni, protocollo, controllo dei certificati revocati, libreria TLS) e una riga del deposito la puo scrivere chi non e
     l'owner; la frase dice di spostarla nella configurazione globale, che resta dell'owner. */
  { chiave: 'http.* / http.<url>.*', re: 'http\\..+', modo: 'rifiuto', fisso: 'nel deposito: niente invio salvo postBuffer, lowSpeedLimit, lowSpeedTime e sslVerify vero per git (reason push-http-setting, push-http-proxy, push-http-ssl-off); -c http.<indirizzo>.sslVerify e -c http.<indirizzo>.proxy ai valori effettivi; giro 24: anche sslCAInfo, sslCAPath, sslBackend, sslCert, sslKey, sslCertPasswordProtected, cookieFile, extraHeader e curloptResolve (liste: vuoto poi valori); globali: come sono' },
  { chiave: 'remote.<name>.proxy / proxyAuthMethod', re: 'remote\\..+\\.(proxy|proxyauthmethod)', modo: 'rifiuto', fisso: 'nel deposito, per nome o per indirizzo: niente invio (reason push-http-proxy); -c remote.<nome>.proxy e -c remote.<indirizzo>.proxy al proxy effettivo' },
  { chiave: 'core.fsmonitor', re: null, modo: 'fissata', fisso: '-c core.fsmonitor=false' },
  { chiave: 'push.recurseSubmodules / submodule.recurse', re: null, modo: 'fissata', fisso: '--recurse-submodules=no (niente push nei sottomoduli, con la loro configurazione)' },
  { chiave: 'push.pushOption', re: null, modo: 'fissata', fisso: '-c push.pushOption=' },
].map((v) => Object.freeze(v)));
/** lo schema dell'impronta, dalla tabella: le chiavi in modo 'impronta' o 'rifiuto' che hanno una regex */
const schemaProgrammiDInvio = (nomeRe) => `^(${CHIAVI_PROGRAMMA_INVIO.filter((v) => v.re && v.modo !== 'fissata').map((v) => v.re.replaceAll('{R}', nomeRe)).join('|')})$`;
/* A2 giro 21 (R4): i protocolli che git conosce per nome. Ognuno e fissato a never sulla riga di comando, salvo quello dell'indirizzo
   confermato: un `protocol.<x>.allow=always` del deposito vince su `protocol.allow=never`, non su un `protocol.<x>.allow` della riga. */
const PROTOCOLLI_DI_GIT = Object.freeze(['file', 'git', 'ssh', 'http', 'https', 'ftp', 'ftps', 'ext', 'fd']);
/** il protocollo con cui git parla a un indirizzo d'invio (come in git: `x://`, scp `host:percorso` = ssh, il resto = file); `null`
 *  per un protocollo che TALOS non usa: nessuno viene permesso, e git si ferma (sbagliare qui chiude, non apre) */
export function protocolloDi(indirizzo) {
  const u = String(indirizzo ?? '');
  const schema = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//u.exec(u)?.[1]?.toLowerCase();
  if (schema) return ['ssh', 'git+ssh', 'ssh+git'].includes(schema) ? 'ssh' : ['file', 'http', 'https'].includes(schema) ? schema : null;
  if (/^[A-Za-z]:[\\/]/u.test(u)) return 'file';
  /* giro 23 (B2): `C:percorso` (unita senza barra) e una cartella per git su Windows (has_dos_drive_prefix), non ssh */
  if (process.platform === 'win32' && /^[A-Za-z]:/u.test(u)) return 'file';
  const duePunti = u.indexOf(':');
  const barra = u.search(/[\\/]/u);
  return duePunti > 0 && (barra < 0 || duePunti < barra) ? 'ssh' : 'file';
}
/**
 * A2 giro 22 (A1, B2): git cerca `protocol.<schema>.allow` e l'aiutante `git remote-<schema>` (o `alias.remote-<schema>`) con lo
 * schema COM'E SCRITTO: `SSH://` o `github-https://` aprono un programma del deposito. TALOS parla solo con `ssh://`, `https://`,
 * `http://`, `file://` in minuscolo, con scp `[utente@]host:percorso` e con una cartella. 'ok', 'maiuscolo' (uno dei quattro scritto
 * con maiuscole: git non lo riconosce) o 'ignoto' (ogni altro schema, anche gli aiutanti esterni come codecommit://: chiuso).
 */
export function schemaDiIndirizzo(indirizzo) {
  const schema = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//u.exec(String(indirizzo ?? ''))?.[1];
  if (schema === undefined) return /^[A-Za-z][A-Za-z0-9+.-]*::/u.test(String(indirizzo ?? '')) ? 'ignoto' : 'ok';
  if (['ssh', 'https', 'http', 'file'].includes(schema)) return 'ok';
  return ['ssh', 'https', 'http', 'file'].includes(schema.toLowerCase()) ? 'maiuscolo' : 'ignoto';
}
/** giro 22 (A1): `GIT_ALLOW_PROTOCOL` per il controllo e il push: SOLO i protocolli degli indirizzi confermati. La variabile vince su
 *  ogni `protocol.*.allow` della configurazione e confronta i nomi esatti (un insteadOf verso `SSH://` messo in gara non parte). */
/** giro 24 (M1): le chiavi http a valore unico fissate per indirizzo quando hanno un valore effettivo */
const CHIAVI_HTTP_FISSATE = Object.freeze(['sslCAInfo', 'sslCAPath', 'sslBackend', 'sslCert', 'sslKey', 'cookieFile']);
/** giro 25 (M1): le chiavi http.* di system e global lette dalla carta (`effettive`: ambito, chiave, valore, senza-uguale), nello
 *  stesso ordine, come testo di un file di configurazione. `null` se un valore ha un ritorno a capo nudo (\r) o la sottosezione un a capo. */
export function configHttpDaEffettive(effettive) {
  const righe = [];
  for (const [ambito, k, v, nudo] of effettive ?? []) {
    if (ambito === 'local' || ambito === 'worktree' || ambito === 'command' || !/^http\./u.test(k)) continue;
    const ultimo = k.lastIndexOf('.');
    const sotto = k.slice('http.'.length, ultimo);
    if (/[\r\n\0]/u.test(sotto) || /[\r\0]/u.test(String(v))) return null;
    righe.push(ultimo > 'http'.length ? `[http "${sotto.replace(/[\\"]/gu, '\\$&')}"]` : '[http]');
    righe.push(nudo ? `\t${k.slice(ultimo + 1)}` : `\t${k.slice(ultimo + 1)} = "${String(v).replace(/[\\"]/gu, '\\$&').replace(/\n/gu, '\\n').replace(/\t/gu, '\\t')}"`);
  }
  return `${righe.join('\n')}\n`;
}
/** giro 26 (MEDIO 1): l'indirizzo come lo vede un aiutante delle credenziali con `credential.useHttpPath=true` (git decodifica i %XX
 *  del percorso e toglie la barra iniziale), normalizzato: host in minuscolo, porta predefinita tolta, barra finale e `.git` tolti.
 *  `null` se non e http(s), non si legge, o ha un a capo: quell'indirizzo non avra mai il token (si chiude in modo sicuro). */
export function chiaveCredenziale(u) {
  let x;
  try { x = new URL(u); } catch { return null; }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
  let p;
  try { p = decodeURIComponent(x.pathname.replace(/^\//u, '')); } catch { return null; }
  p = p.replace(/\/$/u, '').replace(/\.git$/u, '').replace(/\/$/u, '');
  const k = `${x.protocol.slice(0, -1)}://${x.hostname.toLowerCase()}${x.port ? `:${x.port}` : ''}/${p}`;
  return /[\r\n\0]/u.test(k) ? null : k;
}
/** giro 26 (MEDIO 1): l'aiutante di TALOS che sta PRIMA di ogni altro (l'elenco e azzerato da `credential.helper=`). Per `get` legge
 *  protocol, host e path (path solo se l'owner ha useHttpPath), li normalizza come chiaveCredenziale e, se non sono IDENTICI a un
 *  indirizzo confermato dalla carta, risponde `quit=1`: git non chiede piu a nessun aiutante e non chiede la password. Se sono
 *  identici tace, e risponde l'aiutante vero. Giro 27: prima di tutto confronta l'impronta della configurazione (ogni ambito tranne
 *  la riga di comando) con quella letta dal servizio: una chiave http/url/credential scritta dopo la carta chiude il token. */
export function aiutanteDiGuardia(attese, impronte = null) {
  const q = (k) => `'${k.replace(/'/gu, "'\\''")}'`;
  const elenco = attese.map(q).join(' ');
  const host = [...new Set(attese.map((k) => k.slice(0, k.indexOf('/', k.indexOf('://') + 3))))].map(q).join(' ');
  /* giro 27 (MEDIO 1): il percorso visto da un aiutante e piu largo di quello di git (decodifica, `.git`, barre, utente): la guardia
     confronta anche l'IMPRONTA della configurazione (ogni ambito tranne la riga di comando) presa da TALOS all'ultimo controllo. Una
     chiave http.<variante>.*, credential.<variante>.*, url.*.insteadOf scritta dopo cambia l'impronta: quit=1. Senza impronta: quit=1. */
  const conf = impronte?.length
    ? `x=$(unset GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT; git config --list --show-scope -z | git hash-object --stdin) || x=; case "$x" in ${impronte.map(q).join('|')}) ;; *) echo quit=1; return 0;; esac; `
    : 'echo quit=1; return 0; ';
  return `!f() { test "$1" = get || return 0; ${conf}p=; h=; a=; while IFS= read -r l; do case "$l" in protocol=*) p="${'$'}{l#protocol=}";; host=*) h="${'$'}{l#host=}";; path=*) a="${'$'}{l#path=}";; '') break;; esac; done; `
    + `h=$(printf '%s' "$h" | tr 'A-Z' 'a-z'); case "$p:$h" in https:*:443) h="${'$'}{h%:443}";; http:*:80) h="${'$'}{h%:80}";; esac; `
    /* giro 27 (MEDIO 2): useHttpPath non si forza piu (rompeva le credenziali salvate per host): col percorso (useHttpPath dell'owner)
       si confronta l'indirizzo, senza si confronta protocollo e host, e il percorso lo tiene l'impronta */
    + `if test -n "$a"; then a="${'$'}{a%/}"; a="${'$'}{a%.git}"; a="${'$'}{a%/}"; k="$p://$h/$a"; for e in ${elenco}; do test "$k" = "$e" && return 0; done; `
    + `else k="$p://$h"; for e in ${host}; do test "$k" = "$e" && return 0; done; fi; echo quit=1; }; f`;
}
/** giro 27 (MEDIO 1): l'impronta della configurazione che la guardia ricalcola (`git config --list --show-scope -z | git hash-object
 *  --stdin`, senza le chiavi della riga di comando): blob sha1 e sha256, perche hash-object segue il formato del deposito. */
export function improntaDiConfig(testo) {
  const parti = String(testo).split('\0');
  let tenuto = '';
  for (let i = 0; i + 1 < parti.length; i += 2) if (parti[i] !== 'command') tenuto += `${parti[i]}\0${parti[i + 1]}\0`;
  const b = Buffer.from(tenuto, 'utf8');
  const testa = Buffer.from(`blob ${b.length}\0`);
  return ['sha1', 'sha256'].map((a) => createHash(a).update(testa).update(b).digest('hex'));
}
export function protocolliConsentiti(indirizzi) {
  return [...new Set((indirizzi ?? []).map(protocolloDi).filter((p) => p && p !== 'git'))].join(':');
}
/**
 * A2 giro 21 (R2, R4, R5): le chiavi fissate di OGNI chiamata che parla col remoto, il controllo `ls-remote` e il push: gli stessi
 * valori, calcolati una volta dai valori EFFETTIVI confermati dalla carta. sshCommand e gli aiutanti delle credenziali sono quelli
 * confermati (non quelli vuoti della cura delle letture: un ssh onesto con il suo sshCommand funziona anche nel controllo); askPass
 * vuoto, niente firma, niente fsmonitor, e solo il protocollo degli indirizzi confermati. `null` se un aiutante non si puo fissare.
 */
export function chiaviDiRete(effettive, indirizzi, http = null, impronte = null, nomi = undefined) {
  /* giro 23 (B1): per ogni indirizzo http(s) sslVerify e proxy EFFETTIVI letti prima (l'indirizzo intero batte ogni http.<url>.* del
     deposito, e a pari merito vince la riga di comando), e lo stesso proxy per remote.<nome> e remote.<indirizzo> (che vincono su http.proxy) */
  const fissiHttp = [];
  if (http?.indirizzi?.length) {
    if (String(http.nome).includes('=')) return null;
    for (const { indirizzo, ssl, proxy, fissi = [] } of http.indirizzi) {
      if (indirizzo.includes('=')) return null;
      fissiHttp.push('-c', `http.${indirizzo}.sslVerify=${ssl}`, '-c', `http.${indirizzo}.proxy=${proxy}`, '-c', `remote.${indirizzo}.proxy=${proxy}`);
      /* giro 24 (M1, B1): le altre chiavi http che spostano il token (CA, certificati, backend, cookie, intestazioni, resolve), per
         indirizzo intero ai valori effettivi letti prima; per extraHeader e curloptResolve prima il vuoto (azzera la lista), poi i valori */
      for (const [k, v] of fissi) fissiHttp.push('-c', `http.${indirizzo}.${k}=${v}`);
    }
    fissiHttp.push('-c', `remote.${http.nome}.proxy=${http.proxyRemoto}`);
  }
  const aiutanti = aiutantiDaFissare((effettive ?? []).filter(([, k]) => /^credential\.(.+\.)?helper$/u.test(k)), indirizzi ?? [], [...(http?.indirizzi ?? []).map((x) => x.proxy), http?.proxyRemoto], nomi); // 0.2.9: mai l'aiutante del deposito accanto a quello, o a una password o un gettone, della persona
  if (aiutanti.some(([, k]) => k.includes('='))) return null;
  /* giro 25 (M3): l'aiutante generico `credential.helper` si fissa PER INDIRIZZO (`credential.<indirizzo>.helper`, provato con git vero
     e un server TLS finto): un indirizzo riscritto (insteadOf messo in gara) non ha nessun aiutante, quindi nessun token. Quelli gia
     per indirizzo restano come l'owner li ha scritti; senza indirizzi http(s) (solo ssh) restano generici: git non li usa. */
  const httpDaAiutare = (indirizzi ?? []).filter((u) => ['http', 'https'].includes(protocolloDi(u)));
  if (httpDaAiutare.some((u) => u.includes('='))) return null;
  /* giro 26 (MEDIO 1): M3 non basta (`credential.<u>.helper` vale anche per `<u>/x`): la guardia, prima di tutti e dopo ogni vuoto (giro 27) */
  const attese = httpDaAiutare.map(chiaveCredenziale).filter(Boolean);
  const guardia = httpDaAiutare.length ? ['-c', `credential.helper=${aiutanteDiGuardia(attese, impronte)}`] : [];
  /* giro 27 (ALTO 1): un valore VUOTO dell'owner (`gh auth setup-git`, `git-credential-manager configure`) azzera l'elenco, guardia
     compresa: dopo ogni azzeramento riemesso la guardia torna subito, cosi nessun vuoto la segue mai */
  const fissaAiutante = ([, k, v]) => [...(k === 'credential.helper' && httpDaAiutare.length
    ? httpDaAiutare.flatMap((u) => ['-c', `credential.${u}.helper=${v}`]) : ['-c', `${k}=${v}`]), ...(v === '' ? guardia : [])];
  const sshCommand = (effettive ?? []).filter(([, k]) => k === 'core.sshcommand').at(-1)?.[2] ?? 'ssh';
  const permessi = new Set((indirizzi ?? []).map(protocolloDi).filter((p) => p && p !== 'git'));
  return [
    '-c', 'push.pushOption=', '-c', `core.sshCommand=${sshCommand}`,
    '-c', 'credential.helper=', ...guardia, ...aiutanti.flatMap(fissaAiutante),
    '-c', 'push.gpgSign=false', '-c', 'core.askPass=', '-c', 'core.fsmonitor=false',
    '-c', 'protocol.allow=never', ...PROTOCOLLI_DI_GIT.flatMap((p) => ['-c', `protocol.${p}.allow=${permessi.has(p) ? 'always' : 'never'}`]),
    ...fissiHttp,
  ];
}

export function creaServizioGit({
  cartellaDiSessione,
  eseguiGitFn = null,
  timeoutLetturaMs = TIMEOUT_LETTURA_MS,
  timeoutScritturaMs = TIMEOUT_SCRITTURA_MS,
  esisteFn = existsSync,
  cartellaUtenteFn = homedir,
  tempoRevisioneMs = TEMPO_REVISIONE_MS,
  tempoControlloInvioMs = TEMPO_CONTROLLO_INVIO_MS,
  /* l orologio del tetto di tempo del controllo prima dell invio (le prove lo fanno scadere a meta di un commit) */
  oraDelControlloFn = Date.now,
} = {}) {
  if (typeof cartellaDiSessione !== 'function') {
    throw new GitServiceError('Authority over the session folder is required', 'GIT_STORE_UNAVAILABLE');
  }

  /*
   * Giro 4 di A2 (N1, N2): la carta «salva comunque» vale solo col GETTONE della persona. Il rifiuto dà un'impronta (repo, base,
   * contenuto) e nessun gettone; il gettone lo rilascia `gettoneDellaPersona` solo per un'impronta fermata in questo processo e
   * solo per un'origine della persona (la carta dell'interfaccia o della CLI). Firmato con una chiave casuale del processo (né il
   * modello né chi chiama l'API lo ricalcola), scade in 2 minuti, si usa una volta sola.
   */
  const CHIAVE_GETTONI = randomBytes(32);
  const inAttesa = new Map();
  const gettoniUsati = new Set();
  /* A2 giro 12 (I1): i segreti approvati con «salva comunque» (file e impronta del valore), per radice del repository: invia() li
     scusa come il controllo del commit; dopo un riavvio non ci sono piu, e il push si ferma (si rifa da terminale, a occhi aperti) */
  const approvatiPerInvio = new Map();
  const firmaGettone = (impronta, nonce, scade) => createHmac('sha256', CHIAVE_GETTONI).update(`${impronta}.${nonce}.${scade}`).digest('hex');
  function gettoneValido(gettone, impronta) {
    if (typeof gettone !== 'string' || gettone.length > 400) return false;
    const [imp, nonce, scade, firma] = gettone.split('.');
    if (imp !== impronta || !/^[0-9a-f]{32}$/u.test(nonce ?? '') || !/^\d{1,16}$/u.test(scade ?? '') || !/^[0-9a-f]{64}$/u.test(firma ?? '')) return false;
    if (!timingSafeEqual(Buffer.from(firmaGettone(imp, nonce, scade), 'hex'), Buffer.from(firma, 'hex'))) return false;
    if (Number(scade) < Date.now() || gettoniUsati.has(nonce)) return false;
    gettoniUsati.add(nonce);
    return true;
  }
  /** Il cancello della persona: un blocco si supera solo con un gettone valido per QUESTA impronta. */
  async function cancelloDellaPersona(cartella, esito, contenuto, salvaComunque, impronte = null) {
    if (esito?.bloccaIlCommit !== true) return { esito, approvati: null };
    const segreti = (esito.scoperteLocali ?? []).filter((x) => x.regola === 'segreto');
    const radice = (await collocazione(cartella)).radiceRepo;
    const impronta = sha256Testo(`${radice}\u0000${contenuto}`);
    if (gettoneValido(salvaComunque, impronta)) {
      inAttesa.delete(impronta);
      const visti = approvatiPerInvio.get(radice) ?? { file: new Set(), impronte: new Set() };
      for (const x of segreti) visti.file.add(x.file ?? '');
      for (const k of impronte ?? []) visti.impronte.add(k);
      if (approvatiPerInvio.size > 200) approvatiPerInvio.clear();
      approvatiPerInvio.set(radice, visti);
      /* A2 giro 5 (H1): il «salva comunque» vale per i SEGRETI visti (file e impronta del valore), non per il file intero */
      return { esito: { ...esito, salvatoComunque: true }, approvati: { file: new Set(segreti.map((x) => x.file ?? '')), impronte: new Set(impronte ?? []) } };
    }
    for (const [k, v] of inAttesa) if (v.scade < Date.now() || inAttesa.size > 100) inAttesa.delete(k);
    inAttesa.set(impronta, { scade: Date.now() + DURATA_ATTESA_MS });
    return { bloccato: { ok: false, bloccato: 'segreto', revisioneSicurezza: esito, impronta, salvaComunque: impronta } };
  }

  /** I byte dei blob, a flusso, con UN `git cat-file --batch` (nessun filtro, nessun gancio): `consumatore(sha, byte)` → { dati, fine }. */
  async function leggiBlob(cartella, shas, consumatore) {
    if (shas.length === 0) return;
    if (eseguiGitFn) {
      for (const sha of shas) {
        const r = await git(cartella, ['cat-file', 'blob', sha]);
        const b = Buffer.from(String(r.stdout ?? ''), 'utf8');
        const c = consumatore(sha, b.length); c.dati(b); c.fine();
      }
      return;
    }
    const policy = createProcessPolicy({ allowedExecutables: ['git'], cwdRoot: cartella, envAllowlist: AMBIENTE_GIT });
    await new Promise((fatto, errore) => {
      const figlio = policy.spawn('git', [...FLAG_SEMPRE, 'cat-file', '--batch'], { cwd: cartella, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      let resto = Buffer.alloc(0);
      let corrente = null;
      let rimasti = 0;
      const tempo = setTimeout(() => { figlio.kill(); errore(new Error('cat-file time limit')); }, TEMPO_ALBERO_MS);
      tempo.unref?.();
      figlio.stdout.on('data', (pezzo) => {
        resto = resto.length > 0 ? Buffer.concat([resto, pezzo]) : pezzo;
        for (;;) {
          if (corrente) {
            if (rimasti > 0) {
              if (resto.length === 0) return;
              const n = Math.min(rimasti, resto.length);
              corrente.dati(resto.subarray(0, n)); resto = resto.subarray(n); rimasti -= n;
              if (rimasti > 0) return;
            }
            if (resto.length === 0) return;
            resto = resto.subarray(1); corrente.fine(); corrente = null;
            continue;
          }
          const a = resto.indexOf(0x0a);
          if (a < 0) return;
          const testa = resto.subarray(0, a).toString('latin1').split(' ');
          resto = resto.subarray(a + 1);
          if (testa.length < 3 || !/^\d+$/u.test(testa[2])) continue;
          rimasti = Number(testa[2]);
          corrente = consumatore(testa[0], rimasti);
        }
      });
      figlio.on('error', (e) => { clearTimeout(tempo); errore(e); });
      figlio.on('close', () => { clearTimeout(tempo); fatto(); });
      figlio.stdin.on('error', () => {});
      figlio.stdin.end(`${shas.join('\n')}\n`);
    });
  }

  /**
   * Giro 4 di A2 (N6, N7, N9, N10, N13, N14, N16, N20-N22): le regole LOCALI dei segreti sull'albero che entra nel commit, contro
   * la base attesa. Ogni blob si legge dai suoi byte (UTF-16, .gz e .zip piccoli, notebook, binari), quelli grandi a pezzi: nessun
   * tetto di dimensione per le regole locali. Sottomoduli, puntatori LFS, archivi grandi: `parziale`, mai «pulita».
   */
  async function controlloDellAlbero(cartella, base, albero, messaggio = null, impronte = null, { tettoFile = TETTO_FILE_ALBERO, scadenza = Infinity } = {}) {
    try {
      const { righeDelBlob, righeAggiunte, letturaAPezzi, vociDelDiffTree, TETTO_BLOB_INTERO } = await import('./controllo-albero.mjs');
      const { controlliLocaliSuiFile } = await import('./kernel/revisione-sicurezza.mjs');
      const uscita = await git(cartella, ['diff-tree', '-r', '-z', '--no-renames', '--full-index', '--raw', base ?? vuotoPer(albero), albero], { revisione: true });
      const parziale = [];
      const daLeggere = [];
      for (const v of vociDelDiffTree(uscita.stdout)) {
        if (v.stato === 'D') continue;
        if (v.nuovoModo === '160000') { parziale.push({ file: v.file, motivo: 'sottomodulo' }); continue; }
        if (daLeggere.length >= tettoFile) { parziale.push({ file: v.file, motivo: 'troppi-file' }); continue; }
        daLeggere.push(v);
      }
      const nulla = (x) => /^0+$/u.test(x ?? '0');
      const fileDi = new Map(daLeggere.map((v) => [v.nuovo, v.file]));
      const shas = new Set();
      for (const v of daLeggere) { shas.add(v.nuovo); if (!nulla(v.vecchio) && v.vecchioModo !== '160000') shas.add(v.vecchio); }
      const piccoli = new Map();
      const grandi = new Map();
      await leggiBlob(cartella, [...shas], (sha, byte) => {
        if (byte <= TETTO_BLOB_INTERO) { const parti = []; return { dati: (b) => parti.push(Buffer.from(b)), fine: () => piccoli.set(sha, Buffer.concat(parti)) }; }
        if (!fileDi.has(sha)) return { dati() {}, fine() {} };
        const p = letturaAPezzi(fileDi.get(sha), impronte);
        return { dati: (b) => p.aggiungi(b), fine: () => grandi.set(sha, p.chiudi()) };
      });
      const locali = [];
      const voci = [];
      for (const v of daLeggere) {
        if (oraDelControlloFn() > scadenza) { parziale.push({ file: v.file, motivo: 'tempo' }); continue; }
        if (grandi.has(v.nuovo)) { parziale.push({ file: v.file, motivo: 'grande' }); for (const x of grandi.get(v.nuovo)) locali.push({ ...x, file: v.file }); continue; }
        const buf = piccoli.get(v.nuovo);
        if (!buf) { parziale.push({ file: v.file, motivo: 'non-letto' }); continue; }
        const nuovo = righeDelBlob(buf, v.file);
        if (nuovo.parziale) parziale.push({ file: v.file, motivo: nuovo.parziale });
        const vb = piccoli.get(v.vecchio);
        voci.push({ file: v.file, righe: righeAggiunte(nuovo.righe, vb ? righeDelBlob(vb, v.file).righe : []) });
      }
      for (const x of controlliLocaliSuiFile(voci, { messaggio, impronte })) if (x.regola === 'segreto') locali.push(x);
      return { letto: true, locali, parziale };
    } catch {
      return { letto: false, locali: [], parziale: [] };
    }
  }
  async function alberoDellIndice(cartella) {
    try { return (await git(cartella, ['write-tree'])).stdout.trim() || null; } catch { return null; }
  }
  /** Ripiego quando l'albero non si legge: le regole locali sul diff dell'indice contro la base; esito sempre «non revisionato». */
  async function ripiegoLocale(cartella, base, messaggio, impronte = null) {
    let l = null;
    try {
      const testo = (await git(cartella, ['diff', '--cached', ...ARGOMENTI_DIFF_REVISIONE, base ?? vuotoPer(null), '--', '.'], { revisione: true })).stdout;
      const { controlliLocali } = await import('./kernel/revisione-sicurezza.mjs');
      const x = controlliLocali(testo, { messaggio, impronte }); l = Array.isArray(x) ? x : null;
    } catch { l = null; }
    const segreti = (l ?? []).filter((x) => x.regola === 'segreto');
    const esito = {
      stato: 'non-revisionata', motivo: 'albero-non-letto', categoria: null, scoperte: null, scartate: 0, carta: false, pulita: false, bloccaIlCommit: false,
      scoperteLocali: l ?? [], controlliLocali: l ? l.length : null, sospetta: Boolean(l?.some((x) => x.regola === 'iniezione')), alberoFinale: { nonVerificabile: true },
      avviso: { chiave: 'server.securityReview.notReviewedChanged', params: { locali: l ? l.length : '?' } },
    };
    return { letto: false, ripiego: true, locali: segreti, parziale: [], esito };
  }
  /* l'albero vuoto di git (base di un primo commit) della stessa lunghezza di hash: SHA-1 o SHA-256 */
  const vuotoPer = (sha) => ALBERO_VUOTO[String(sha ?? '').length] ?? ALBERO_VUOTO[40];
  /** Il ramo dove punta HEAD (`refs/heads/main`), o `null` se HEAD è staccato. */
  async function ramoDi(cartella) {
    try { return (await git(cartella, ['symbolic-ref', '-q', 'HEAD'], { tollera: true })).stdout.trim() || null; } catch { return null; }
  }
  /**
   * A2 giro 8 (R1): `git commit` coi ganci. Un post-commit lento fa scadere git quando il commit è GIÀ fatto: se il ramo si è mosso
   * dalla base, il commit c'è e il chiamante lo passa lo stesso al controllo finale (con l'annullamento); se no, è un timeout vero.
   */
  async function commitConGanci(cartella, argomenti, ramo, base, refsPrima = null) {
    try {
      await git(cartella, argomenti, { timeoutMs: timeoutScritturaMs });
      return { scaduto: false, fallito: null };
    } catch (errore) {
      /* A2 giro 9 (C1, E1, E2): dopo OGNI errore di `git commit` (non solo il timeout) si rilegge: un gancio può aver fatto il suo
         commit (col segreto) e poi essere uscito con 1, o aver cancellato il ramo, o aver mosso un altro ref. Se qualcosa è
         cambiato, il chiamante fa il controllo finale come nel caso normale; l'errore torna fuori solo se quel controllo è pulito. */
      const ora = await revisioneDi(cartella, ramo ?? 'HEAD');
      const mosso = ora !== (base ?? null);
      const refsMossi = refsPrima ? refsCambiati(refsPrima, await fotoDeiRef(cartella)).length > 0 : false;
      if (!mosso && !refsMossi) throw errore;
      const scaduto = errore?.code === 'GIT_TIMEOUT';
      return { scaduto, fallito: scaduto ? null : errore };
    }
  }
  /** A2 giro 9 (B1-B4): tutti i ref (rami, tag, remoti) col loro valore, per vedere cosa hanno mosso i ganci; `null` se non si legge. */
  async function fotoDeiRef(cartella) {
    try {
      const m = new Map();
      for (const r of (await git(cartella, ['for-each-ref', '--format=%(objectname) %(refname)'])).stdout.split('\n')) {
        const i = r.indexOf(' ');
        if (i > 0) m.set(r.slice(i + 1).trim(), r.slice(0, i));
      }
      return m;
    } catch { return null; }
  }
  /** I ref nuovi o spostati (le cancellazioni non portano oggetti). */
  const refsCambiati = (prima, dopo) => (prima && dopo ? [...dopo].filter(([nome, sha]) => prima.get(nome) !== sha).map(([nome, ora]) => ({ nome, ora, prima: prima.get(nome) ?? null })) : []);
  async function revisioneDi(cartella, cosa) {
    try { return (await git(cartella, ['rev-parse', '--verify', '-q', cosa], { tollera: true })).stdout.trim() || null; } catch { return null; }
  }
  /* A2 giro 10 (N6, N7): i ref si rimettono SENZA ganci. `core.hooksPath` verso una cartella che non esiste (nome a caso, ogni
     volta nuovo): un gancio reference-transaction non può rimettere il ramo sul commit col segreto mentre TALOS lo riporta indietro. */
  const senzaGanci = () => ['-c', `core.hooksPath=${join(homedir(), `.talos-nessun-gancio-${randomBytes(8).toString('hex')}`)}`];
  /* A2 giro 10 (N3, N4, N14): il testo di un oggetto commit o tag come lo scrive git: messaggio (trailer compresi), poi autore,
     committer, tagger, mergetag e le altre intestazioni. Resta fuori solo la riga intera «tree|parent|object <hash>» (giro 13). Il messaggio
     sta in testa, così le righe delle impronte approvate non cambiano. `null` se l'oggetto non si legge. */
  async function testoDellOggetto(cartella, tipo, sha) {
    let crudo = null;
    try { crudo = (await git(cartella, ['cat-file', tipo, sha])).stdout; } catch { return null; }
    const fine = crudo.indexOf('\n\n');
    const intestazione = fine >= 0 ? crudo.slice(0, fine) : crudo;
    /* A2 giro 11 (P1, P2, P3): il corpo si legge TUTTO, anche un blocco «-----BEGIN PGP SIGNATURE-----» (un gancio ci può mettere
       il segreto). A2 giro 12 (G1-G4, G6): anche le intestazioni gpgsig e gpgsig-sha256 (e le loro righe di continuazione) si
       leggono: un gancio o un gpg.program finto ci mette il segreto. Una firma vera (armatura PGP, SSHSIG) è base64 e non somiglia
       a nessuna forma di segreto (prova dei falsi positivi nel giro 12). */
    const corpo = fine >= 0 ? crudo.slice(fine + 2) : '';
    /* A2 giro 13 (H9a-f): si salta SOLO cio che e dimostrabilmente innocuo, cioe una riga d'intestazione che e per intero
       «tree|parent|object <hash SHA-1 o SHA-256>». Ogni altra riga (intestazioni note o sconosciute, una «parent <segreto>» messa
       dopo committer, ogni riga di continuazione, anche dopo un parent) si legge. */
    const tieni = [];
    for (const l of intestazione.split('\n')) {
      if (RIGA_HASH_INNOCUA.test(l)) continue;
      tieni.push(l.startsWith(' ') ? l.slice(1) : l);
    }
    return `${corpo}\n${tieni.join('\n')}`;
  }
  async function segretiNelTesto(testo, impronte = null) {
    const { controlliLocaliSuiFile } = await import('./kernel/revisione-sicurezza.mjs');
    return controlliLocaliSuiFile([], { messaggio: testo, impronte }).filter((x) => x.regola === 'segreto');
  }
  /**
   * Dopo `git commit`: l'albero VERO del commit (dopo i ganci, da qualunque worktree) contro la base attesa. Un segreto che la persona
   * non ha approvato ⇒ il ramo torna indietro (`update-ref` con il valore atteso: se intanto è cambiato, non si tocca).
   */
  async function controlloFinale(cartella, { baseAttesa, verso, approvati = null, alberoVisto = null, ramo = null, indicePrima = null, refsPrima = null, scelti = null }) {
    /* A2 giro 8 (R2): si controlla e si annulla il ramo dove è NATO il commit (ricordato per nome prima del commit), non quello dove
       punta HEAD adesso: un post-commit che fa `checkout -b` o `symbolic-ref` non sposta il controllo su un ramo innocuo. */
    const punta = ramo ?? 'HEAD';
    const nomeRamo = (ramo ?? '').replace(/^refs\/heads\//u, '') || 'HEAD';
    const nuovo = await revisioneDi(cartella, punta);
    const scusatoCon = (insieme) => (x) => {
      const f = x.file ?? '';
      if (!approvati || !approvati.file.has(f)) return false;
      const proprie = [...insieme].filter((k) => k.startsWith(`${f}\u0000`));
      return proprie.length > 0 && proprie.every((k) => approvati.impronte.has(k));
    };
    /* A2 giro 9 (B1, B2, B3, T4): i ref che un gancio ha creato o spostato durante il commit (un ramo copia, un remoto finto, un
       tag) si leggono commit per commit dalla base; uno che porta un segreto (o che non si legge) va tolto anche lui. */
    /* A2 giro 10 (N11, limite noto): un gancio che fa un commit col segreto in un ALTRO worktree con HEAD staccato non tocca nessun
       ref (for-each-ref non lo vede): il commit resta raggiungibile solo dall'HEAD di quel worktree, che un push normale non invia
       (`git push` manda rami e tag, mai un HEAD staccato). Non si annulla: resta locale, come il reflog e ORIG_HEAD. */
    const altriRef = async () => {
      const fuori = [];
      let letti = 0;
      /* A2 giro 11 (P9): un commit già letto per un altro ref non si rilegge e non conta: il tetto vale solo per i ref con oggetti
         nuovi da leggere, così 50 rami puliti sul commit fatto non lasciano passare il 51esimo col segreto */
      const giaLetti = new Map();
      for (const f of refsCambiati(refsPrima, refsPrima ? await fotoDeiRef(cartella) : null)) {
        if (f.nome === ramo) continue;
        let contato = false;
        const conta = () => contato || (letti < TETTO_REF_DEI_GANCI && (letti += 1, contato = true));
        /* A2 giro 10 (N8): oltre il tetto i ref non si leggono: non si tolgono a occhi chiusi e non si tacciono, restano nell'avviso */
        let saltato = false;
        const segreti = [];
        /* A2 giro 10 (N3, N4): un tag annotato porta il suo messaggio e il tagger: si leggono lungo la catena (tag di tag), poi si
           scende al commit. Un oggetto che non si legge, o che alla fine non è un commit (albero, blob), è un dubbio. */
        let dubbio = false;
        let punta = f.ora;
        let tipo = null;
        try { tipo = (await git(cartella, ['cat-file', '-t', punta])).stdout.trim(); } catch { tipo = null; }
        if (tipo === 'tag' && !conta()) { fuori.push({ ...f, segreti: [], saltato: true }); continue; }
        for (let i = 0; tipo === 'tag' && i < 10; i += 1) {
          const testo = await testoDellOggetto(cartella, 'tag', punta);
          let dentro = null;
          try { dentro = (await git(cartella, ['cat-file', 'tag', punta])).stdout.match(/^object ([0-9a-f]+)$/mu)?.[1] ?? null; } catch { dentro = null; }
          if (testo === null || !dentro) { tipo = null; break; }
          for (const x of await segretiNelTesto(testo)) segreti.push({ ...x, commit: punta, ref: f.nome });
          punta = dentro;
          try { tipo = (await git(cartella, ['cat-file', '-t', punta])).stdout.trim(); } catch { tipo = null; }
        }
        let righe = null;
        if (tipo === 'commit') {
          try { righe = (await git(cartella, ['rev-list', '--parents', `--max-count=${TETTO_COMMIT_MAI_VISTI + 1}`, punta, ...[baseAttesa, f.prima].filter(Boolean).map((x) => `^${x}`)], { revisione: true })).stdout.split('\n').filter(Boolean); } catch { righe = null; }
        }
        if (righe === null || righe.length > TETTO_COMMIT_MAI_VISTI) dubbio = true;
        for (const r of (righe ?? []).slice(0, TETTO_COMMIT_MAI_VISTI)) {
          const [sha, padre] = r.trim().split(' ');
          if (!giaLetti.has(sha)) {
            if (!conta()) { saltato = true; continue; }
            const m = await testoDellOggetto(cartella, 'commit', sha);
            const sue = new Set();
            const u = await controlloDellAlbero(cartella, padre ?? null, sha, m, sue);
            giaLetti.set(sha, { dubbio: u.letto !== true || (u.parziale ?? []).some((x) => x.motivo === 'troppi-file'), segreti: (u.locali ?? []).filter((x) => !scusatoCon(sue)(x)) });
          }
          const l = giaLetti.get(sha);
          if (l.dubbio) dubbio = true;
          for (const x of l.segreti) segreti.push({ ...x, commit: sha, ref: f.nome });
        }
        /* un ref col segreto si toglie sempre, anche se oltre il tetto non è stato letto tutto */
        if (saltato && segreti.length === 0) fuori.push({ ...f, segreti, saltato: true });
        else if (segreti.length > 0 || dubbio || saltato) fuori.push({ ...f, segreti });
      }
      return fuori;
    };
    /* toglie i ref dei ganci (al valore di prima, o via se nuovi, sempre col valore atteso); ritorna quelli che restano */
    const togliRef = async (fuori, ramoOra) => {
      const rimasti = [];
      for (const f of fuori) {
        if (f.saltato) { rimasti.push(f.nome); continue; }
        try {
          if (f.prima) await git(cartella, [...senzaGanci(), 'update-ref', '-m', 'talos: ref moved by a hook undone by the local secret checks', f.nome, f.prima, f.ora]);
          else await git(cartella, [...senzaGanci(), 'update-ref', '-d', f.nome, f.ora]);
          /* A2 giro 10 (N6): un update-ref riuscito non basta, si rilegge: il ref deve essere davvero al valore di prima (o via) */
          if ((await revisioneDi(cartella, f.nome)) !== (f.prima ?? null)) { rimasti.push(f.nome); continue; }
          /* HEAD puntava al ramo nuovo del gancio, ora tolto: torna sul ramo del commit */
          if (!f.prima && ramoOra === f.nome && ramo && await revisioneDi(cartella, ramo)) await git(cartella, [...senzaGanci(), 'symbolic-ref', 'HEAD', ramo]).catch(() => {});
        } catch { rimasti.push(f.nome); }
      }
      return rimasti;
    };
    const ramoOra = await ramoDi(cartella);
    /* A2 giro 9 (B4): il ramo del commit non c'è più (un gancio l'ha cancellato): niente da annullare, mai «fatto»; l'avviso
       elenca i ref nuovi che portano il segreto (non si toccano: il commit della persona può essere solo lì) */
    if (!nuovo && ramo && baseAttesa) {
      const fuori = await altriRef();
      return { letto: false, locali: fuori.flatMap((f) => f.segreti), parziale: [], bloccato: true, daAnnullare: false, tornato: false, sparito: true, refsRimasti: fuori.map((f) => f.nome), ramo: nomeRamo };
    }
    if (!nuovo) return ripiegoLocale(cartella, baseAttesa, null);
    /* A2 giro 9 (D2): HEAD era staccato e un gancio ha fatto checkout di un ramo: il commit fatto è solo nel reflog, mai «fatto» */
    if (!ramo && ramoOra) {
      const fuori = await altriRef();
      const rimasti = await togliRef(fuori, ramoOra);
      return { letto: false, locali: fuori.flatMap((f) => f.segreti), parziale: [], bloccato: true, daAnnullare: false, tornato: false, staccato: true, refsRimasti: rimasti, ramo: nomeRamo };
    }
    const spostato = ramo ? ramoOra !== ramo : false;
    let messaggioVero = null;
    messaggioVero = await testoDellOggetto(cartella, 'commit', nuovo);
    let finali = new Set();
    let c = await controlloDellAlbero(cartella, baseAttesa, nuovo, messaggioVero, finali);
    /* N9: la lettura dell'albero finale non fallisce in silenzio: regole locali rifatte sul diff, esito «non revisionato» */
    if (c.letto !== true) { finali = new Set(); c = await ripiegoLocale(cartella, baseAttesa, messaggioVero, finali); }
    /* A2 giro 5 (H1): un segreto si scusa solo se il suo file è approvato E ogni segreto di quel file nel commit VERO (dopo i ganci)
       ha un'impronta approvata: un gancio che aggiunge un secondo segreto nello stesso file (o nel messaggio) è un blocco nuovo */
    const scusato = scusatoCon(finali);
    /* A2 giro 6 (H1-05): un gancio post-commit può fare ALTRI commit (aggiunge un segreto e lo toglie): l'albero finale è pulito, la
       storia no. Se HEAD^ non è la base attesa, ogni commit dalla base a HEAD si legge da solo, messaggio compreso (tetto
       TETTO_COMMIT_MAI_VISTI; oltre, o se non si legge, l'esito perde la «pulita»). Le impronte approvate valgono anche qui. */
    const storia = [];
    const visti = new Set([nuovo]);
    /* A2 giro 7 (N14, N6): oltre TETTO_FILE_ALBERO i file non si leggono. Si accetta solo se l'albero finale è quello che la
       persona ha preparato e visto (i commit dei ganci si leggono uno per uno, ciascuno col suo tetto): se un gancio ha cambiato
       l'albero, o un suo commit sfora il tetto, i file non letti possono essere suoi: il commit si annulla, l'avviso dice
       «troppi file». */
    const troppiIn = (p) => (p ?? []).some((x) => x.motivo === 'troppi-file');
    let troppi = false;
    let troppiDeiGanci = false;
    const conGanci = (await revisioneDi(cartella, `${nuovo}^`) ?? null) !== (baseAttesa ?? null);
    if (conGanci) {
      let righe = [];
      try { righe = (await git(cartella, ['rev-list', '--parents', `--max-count=${TETTO_COMMIT_MAI_VISTI + 1}`, nuovo, ...(baseAttesa ? [`^${baseAttesa}`] : [])], { revisione: true })).stdout.split('\n').filter(Boolean); } catch { righe = []; }
      if (righe.length === 0 || righe.length > TETTO_COMMIT_MAI_VISTI) c = { ...c, parziale: [...(c.parziale ?? []), { file: '', motivo: 'commit-dei-ganci' }] };
      for (const r of righe.slice(0, TETTO_COMMIT_MAI_VISTI)) {
        const [sha, padre] = r.trim().split(' ');
        visti.add(sha);
        const m = await testoDellOggetto(cartella, 'commit', sha);
        const sueImpronte = new Set();
        const u = await controlloDellAlbero(cartella, padre ?? null, sha, m, sueImpronte);
        if (u.letto !== true) c = { ...c, parziale: [...(c.parziale ?? []), { file: '', motivo: 'commit-dei-ganci' }] };
        if (troppiIn(u.parziale)) {
          troppi = true;
          /* R5: il commit della persona (genitore = base, albero = quello visto e letto) non è «dei ganci» */
          const suo = alberoVisto && padre === (baseAttesa ?? undefined) && (await revisioneDi(cartella, `${sha}^{tree}`)) === alberoVisto;
          if (!suo) troppiDeiGanci = true;
        }
        for (const x of u.locali ?? []) if (!scusatoCon(sueImpronte)(x)) storia.push({ ...x, commit: sha });
      }
    }
    const nuoviSegreti = [...c.locali.filter((x) => !scusato(x)), ...storia];
    if (troppiIn(c.parziale) && (!alberoVisto || (await revisioneDi(cartella, `${nuovo}^{tree}`)) !== alberoVisto)) {
      troppi = true;
      /* R5: i file non letti sono dei ganci solo se un gancio ha cambiato l'albero che la persona ha visto */
      if (alberoVisto && !conGanci) troppiDeiGanci = true;
      /* A2 giro 9 (P1): commit coi percorsi: la persona ne ha scelti entro il tetto, quindi quelli in più sono dei ganci */
      if (!alberoVisto && scelti !== null && scelti <= TETTO_FILE_ALBERO) troppiDeiGanci = true;
    }
    const fuori = await altriRef();
    if (nuoviSegreti.length === 0 && !troppi && fuori.length === 0) {
      /* R2: HEAD spostato da un gancio: il commit (pulito) resta dov'è, ma l'esito non è «fatto» */
      return spostato ? { ...c, bloccato: true, daAnnullare: false, tornato: false, spostato, ramo: nomeRamo } : c;
    }
    /* con commit dei ganci si torna alla base attesa (HEAD^ sarebbe il commit col segreto) */
    const indietro = verso === undefined ? (storia.length > 0 || conGanci ? baseAttesa : await revisioneDi(cartella, `${nuovo}^`)) : verso;
    const senzaDeref = ramo ? [] : ['--no-deref'];
    let tornato = false;
    try {
      if (indietro) await git(cartella, [...senzaGanci(), 'update-ref', '-m', 'talos: commit undone by the local secret checks', ...senzaDeref, punta, indietro, nuovo]);
      else await git(cartella, [...senzaGanci(), 'update-ref', ...senzaDeref, '-d', punta, nuovo]);
      /* A2 giro 10 (N7, E3): «tornato» solo se rileggendo il ramo è davvero al valore atteso (un processo dei ganci rimasto vivo
         può rimetterlo sul commit col segreto): se no l'avviso dice «NON annullato», mai «il ramo è tornato com'era» */
      tornato = (await revisioneDi(cartella, punta)) === (indietro ?? null);
    } catch { tornato = false; }
    /* R4: anche l'indice torna com'era prima del commit: niente file dei ganci (col segreto) lasciato preparato.
       A2 giro 9 (L1): se non si può (`index.lock`), l'avviso lo dice */
    let indiceRimasto = false;
    if (tornato && indicePrima) { try { await git(cartella, ['read-tree', indicePrima]); } catch { indiceRimasto = true; } }
    /* A2 giro 9 (B1-B3): i ref dei ganci che portano il segreto si tolgono; quelli che restano vanno nell'avviso */
    const refsRimasti = await togliRef(fuori, await ramoDi(cartella));
    const segretiAltrove = fuori.flatMap((f) => f.segreti).filter((x) => !visti.has(x.commit));
    return { ...c, locali: [...nuoviSegreti, ...segretiAltrove], bloccato: true, daAnnullare: true, tornato, troppiFile: troppi, troppiDeiGanci, spostato, ramo: nomeRamo, indiceRimasto, refsRimasti };
  }
  /** A2 giro 8 (R2, R3, R5): l'avviso dice il vero su dove è il commit: annullato, non annullato (`main.lock`), HEAD spostato. */
  const avvisoFinale = (cf, soloTroppi) => {
    const locali = cf.locali ?? [];
    const refs = (cf.refsRimasti ?? []).slice(0, 10).join(', ');
    if (cf.sparito) return refs ? { chiave: 'server.securityReview.blockedBranchGoneRefs', params: { ramo: cf.ramo, refs } } : { chiave: 'server.securityReview.blockedBranchGone', params: { ramo: cf.ramo } };
    if (refs) return { chiave: 'server.securityReview.blockedRefsLeft', params: { ramo: cf.ramo, refs } };
    if (cf.staccato) return { chiave: 'server.securityReview.blockedHeadMovedDetached', params: { ramo: cf.ramo } };
    if (cf.daAnnullare === false) return { chiave: 'server.securityReview.blockedHeadMoved', params: { ramo: cf.ramo } };
    if (cf.tornato !== true) return { chiave: 'server.securityReview.blockedNotUndone', params: { ramo: cf.ramo } };
    if (cf.indiceRimasto) return { chiave: 'server.securityReview.blockedUndoneIndexLeft', params: { ramo: cf.ramo } };
    if (cf.spostato) return { chiave: 'server.securityReview.blockedHeadMovedUndone', params: { ramo: cf.ramo } };
    if (soloTroppi) return { chiave: cf.troppiDeiGanci ? 'server.securityReview.blockedTooManyFiles' : 'server.securityReview.blockedTooManyFilesOwn', params: { tetto: TETTO_FILE_ALBERO } };
    return { chiave: 'server.securityReview.blockedFinalTree', params: { segreti: locali.length, n: locali.length } };
  };
  const bloccoFinale = (cf) => {
    const locali = cf.locali ?? [];
    const soloTroppi = cf.troppiFile === true && locali.length === 0;
    return {
      ok: false, bloccato: cf.daAnnullare === false ? 'ramo-spostato' : 'segreto', commitAnnullato: cf.tornato === true && !(cf.refsRimasti?.length > 0),
      revisioneSicurezza: {
        stato: 'non-revisionata', motivo: cf.daAnnullare === false ? 'ramo-spostato' : soloTroppi ? 'troppi-file' : 'albero-finale', categoria: null, scoperte: null, scartate: 0, carta: false, pulita: false, bloccaIlCommit: true,
        scoperteLocali: locali, controlliLocali: locali.length, sospetta: false, alberoFinale: { parziale: cf.parziale ?? [] },
        avviso: avvisoFinale(cf, soloTroppi),
      },
    };
  };
  /* A2 giro 11 (T5): `git commit` scaduto: un processo del gancio può essere ancora vivo dopo il controllo, l'esito non dice «pulita» */
  const conGancioScaduto = (esito, scaduto) => (scaduto && esito?.avviso?.chiave === 'server.securityReview.cleanByModel'
    ? { ...esito, pulita: false, avviso: { ...esito.avviso, chiave: 'server.securityReview.cleanHookTimedOut' } } : esito);
  /** Le parti non lette dell'albero tolgono la «pulita» e lo dicono (sottomoduli, LFS, archivi, file grandi, troppi file). */
  const conAlbero = (esito, cf) => {
    if (!esito) return esito;
    if (cf?.letto === false) return { ...esito, pulita: false, alberoFinale: { nonVerificabile: true } };
    if (!cf?.parziale?.length) return esito;
    const tieni = esito.bloccaIlCommit === true || esito.sospetta === true;
    return {
      ...esito, pulita: false, alberoFinale: { parziale: cf.parziale.slice(0, 50) },
      avviso: tieni ? esito.avviso : { chiave: 'server.securityReview.finalTreePartial', params: { ...(esito.avviso?.params ?? {}), parti: cf.parziale.length } },
    };
  };
  /** Un esito di blocco per i segreti trovati nell'albero PRIMA del commit (area preparata, amend). */
  const conSegretiDellAlbero = (esito, ap) => {
    if (!ap?.locali?.length) return esito;
    const prima = esito ?? { stato: 'non-fatta', motivo: 'solo-regole-locali', categoria: null, scoperte: null, scartate: 0, sospetta: false, scoperteLocali: [] };
    const tutte = [...(prima.scoperteLocali ?? [])];
    const viste = new Set(tutte.map((x) => `${x.file}\u0000${x.riga}\u0000${x.regola}`));
    for (const x of ap.locali) if (!viste.has(`${x.file}\u0000${x.riga}\u0000${x.regola}`)) tutte.push(x);
    const n = tutte.filter((x) => x.regola === 'segreto').length;
    return { ...prima, scoperteLocali: tutte, controlliLocali: tutte.length, bloccaIlCommit: true, carta: true, pulita: false, avviso: { chiave: 'server.securityReview.blockedSecret', params: { ...(prima.avviso?.params ?? {}), segreti: n, n } } };
  };

  /**
   * ⛔⛔ Perché `policy.execFile` e non `runApprovedProcess`, che è la porta
   * che usano gli altri: `runApprovedProcess` accumula l'uscita decodificando
   * **ogni pezzo separatamente** (`process-policy.mjs`, `appendBounded`:
   * `chunk.toString('utf8')`). Un carattere UTF-8 multibyte che cade a
   * cavallo di due pezzi si spezza, e `àccento.txt` tornerebbe corrotto —
   * cioè esattamente la garanzia che `-z` esiste per dare. Qui l'uscita si
   * prende in **Buffer** e si decodifica UNA volta sola, alla fine.
   * ⛔ Resta tutto dentro `process-policy`: eseguibile in elenco, `shell:false`
   * imposto, ambiente filtrato, e `cwdRoot` = la cartella della sessione,
   * quindi la cartella di lavoro non può nemmeno essere un'altra.
   */
  async function eseguiVero(cartella, argomenti, timeoutMs, { ambiente = null, ambienteLocale = null, segnale = null, ingresso = null } = {}) {
    /* F6-2: un comando di RETE porta le chiavi in più e `GIT_TERMINAL_PROMPT=0`; gli altri restano com'erano. */
    const policy = createProcessPolicy({
      allowedExecutables: ['git'],
      cwdRoot: cartella,
      /* A2 giro 17: gli indirizzi controllati dell'invio arrivano al gancio di TALOS nell'ambiente (`TALOS_INVIO_<i>`), mai in un file */
      envAllowlist: ambiente ? [...AMBIENTE_REMOTO, ...Object.keys(ambiente).filter((k) => /^(TALOS_INVIO_(\d{1,3}|PROVA)|GIT_ALLOW_PROTOCOL|GIT_CEILING_DIRECTORIES|GIT_DIR)$/u.test(k))]
        : [...AMBIENTE_GIT, ...Object.keys(ambienteLocale ?? {}).filter((k) => k === 'GIT_CEILING_DIRECTORIES' || k === 'GIT_DIR')],
    });
    return new Promise((esci) => {
      const figlio = policy.execFile('git', argomenti, {
        cwd: cartella,
        encoding: 'buffer',
        timeout: timeoutMs,
        maxBuffer: TETTO_USCITA_BYTE,
        windowsHide: true,
        ...(ambiente ? { env: ambiente } : ambienteLocale ? { env: ambienteLocale } : {}),
        ...(segnale ? { signal: segnale } : {}),
      }, (errore, stdout, stderr) => {
        const fuori = Buffer.isBuffer(stdout) ? stdout.toString('utf8') : String(stdout ?? '');
        const errori = Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr ?? '');
        if (!errore) { esci({ codice: 0, stdout: fuori, stderr: errori }); return; }
        esci({
          codice: typeof errore.code === 'number' ? errore.code : null,
          stdout: fuori,
          stderr: errori,
          /* fermato da noi (il «Ferma» del recupero) prima che scaduto: la distinzione la fa il segnale, non il messaggio */
          annullato: segnale?.aborted === true,
          scaduto: segnale?.aborted !== true && (errore.killed === true || errore.signal != null),
          troppoGrande: errore.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
          avvioFallito: errore.code === 'ENOENT',
        });
      }); if (ingresso !== null) figlio.stdin?.end(ingresso);
    });
  }

  const eseguiGit = eseguiGitFn ?? eseguiVero;
  /** F6-2 — il recupero in corso per cartella (uno alla volta), con il suo «Ferma». */
  const recuperiInCorso = new Map();

  /** La cura della cartella per questa chiamata del servizio: letta la prima volta, poi la stessa promessa per i comandi che seguono.
      Le chiavi si leggono con lo STESSO esecutore del servizio (politica dei processi, e il finto delle prove). */
  function curaPer(cartella, conSottomoduli) {
    const lette = curaDellaChiamata.getStore();
    const leggiDavvero = async (args, cwd) => { const r = await eseguiGit(cwd, [...FLAG_SEMPRE, ...args], timeoutLetturaMs); return r.codice === 0 || r.codice === 1 ? String(r.stdout ?? '') : null; };
    /* ogni lettura (le chiavi della cartella, l'indice, quelle dei sottomoduli) una volta sola per chiamata: lo «stato» con i sottomoduli
       e le altre letture senza condividono la stessa `git config` della cartella */
    const leggi = lette ? (args, cwd) => {
      const chiave = `${cwd}\0${args.join('\0')}`;
      if (!lette.has(chiave)) lette.set(chiave, leggiDavvero(args, cwd));
      return lette.get(chiave);
    } : leggiDavvero;
    return argomentiGitSicuri(cartella, { conSottomoduli, eseguiGit: leggi });
  }

  /** Lancia con i flag obbligatori davanti, e traduce ogni fallimento in un codice NOMINATO. */
  async function git(cartella, argomenti, { timeoutMs = timeoutLetturaMs, tollera = false, percorsiCostanti = false, rete = false, segnale = null, revisione = false, ambiente = null, ingresso = null } = {}) {
    /* ⛔ `percorsiCostanti` è l'UNICA eccezione a FLAG_SEMPRE, e vale solo per `stash` con il pathspec COSTANTE `.` (nessun percorso
       del client). Misurato il 26/09 su git 2.55: con `--literal-pathspecs`, `git stash -- .` lanciato da una sottocartella mette
       da parte TUTTO il repository, e `-- m` non trova il file — il flag arriva ai figli di stash come `GIT_LITERAL_PATHSPECS=1` e il
       prefisso `:(prefix:N)` che stash aggiunge smette di essere magia (org2AI/ORG2 PR #1737, letto il 26/09/2026). */
    const flag = percorsiCostanti ? FLAG_SEMPRE.filter((f) => f !== '--literal-pathspecs') : FLAG_SEMPRE;
    let sicuri = [];
    const azione = eAzioneDellaPersona(argomenti);
    if (!azione) {
      /* lo stato della scheda Git guarda dentro i sottomoduli come prima: ne spegne le chiavi invece di non guardarli */
      const conSottomoduli = argomenti[0] === 'status';
      sicuri = await curaPer(cartella, conSottomoduli);
      /* Git non sa dire quali comandi porta la cartella (configurazione rotta): la lettura non parte senza cura */
      if (!sicuri) throw new GitServiceError('git could not read this folder configuration', 'GIT_COMMAND_FAILED');
      const { sotto } = sottocomandoDi(argomenti);
      if ((sotto === 'diff' || sotto === 'show' || sotto === 'log') && argomenti[0] === sotto) argomenti = [sotto, ...ARGOMENTI_DIFF_SICURI, ...argomenti.slice(1)];
      if (sotto === 'stash' && argomenti[0] === 'stash' && argomenti[1] === 'show') argomenti = ['stash', 'show', ...ARGOMENTI_DIFF_SICURI, ...argomenti.slice(2)];
    }
    /* F6-2: un comando di rete non chiede MAI nel terminale, ha il suo tempo massimo, e può portare il segnale di «Ferma» */
    const esito = await eseguiGit(cartella, [...flag, ...sicuri, ...(revisione ? CHIAVI_DELLA_REVISIONE : []), ...argomenti], rete && timeoutMs === timeoutLetturaMs ? TIMEOUT_RETE_MS : timeoutMs,
      rete ? { ambiente: { GIT_TERMINAL_PROMPT: '0', ...(ambiente ?? {}) }, segnale } : revisione ? { ambienteLocale: { GIT_ATTR_NOSYSTEM: '1' } } : ambiente ? { ambienteLocale: ambiente, ingresso } : {});
    /* Revisione dei blocchi 10-12, D-1: un'azione può cambiare ciò che si legge (`includeIf "onbranch:"`, i sottomoduli del ramo nuovo):
       ciò che segue nella stessa chiamata rilegge, anche se l'azione è fallita a metà */
    if (azione) curaDellaChiamata.getStore()?.clear();
    if (esito.codice === 0) return esito;
    if (esito.annullato) throw new GitServiceError('Fermato', 'GIT_ABORTED');
    if (tollera) return esito;
    if (esito.troppoGrande) throw new GitServiceError('The git output exceeds the allowed limit', 'GIT_OUTPUT_TOO_LARGE');
    if (esito.scaduto) throw new GitServiceError('git did not respond within the maximum time', 'GIT_TIMEOUT');
    if (esito.avvioFallito) throw new GitServiceError('git is not installed or not reachable', 'GIT_COMMAND_FAILED');
    const detto = String(esito.stderr || '').trim();
    if (/not a git repository/iu.test(detto)) {
      throw new GitServiceError('This folder is not a git repository', 'GIT_NOT_A_REPOSITORY');
    }
    throw new GitServiceError(detto || 'git answered with an error', 'GIT_COMMAND_FAILED');
  }

  /** La cartella della sessione, o un rifiuto. ⛔ Mai un ripiego: un id ignoto non prende NIENTE. */
  function cartellaDi(sessionId) {
    if (typeof sessionId !== 'string' || sessionId === '') {
      throw new GitServiceError('Invalid session', 'QUERY_INVALID');
    }
    const cartella = cartellaDiSessione(sessionId);
    if (typeof cartella !== 'string' || cartella === '') {
      throw new GitServiceError('Session not found', 'NOT_FOUND');
    }
    return resolve(cartella);
  }

  /**
   * Dove comincia il repository, e quanto è profonda la cartella della
   * sessione al suo interno. ⛔ Una sola domanda a git per entrambe le cose:
   * `rev-parse` stampa una riga per ciascun argomento, in ordine. Alla radice
   * `--show-prefix` è la riga VUOTA, e va bene così.
   */
  async function collocazione(cartella) {
    const esito = await git(cartella, ['rev-parse', '--show-toplevel', '--show-prefix']);
    const righe = esito.stdout.split('\n');
    /* N3 del Mobile: solo la fine riga. `.trim()` toglieva dal nome vero anche NBSP e U+3000, e la lettura ripartiva da un'altra cartella */
    const radiceRepo = (righe[0] ?? '').replace(/\r$/u, '');
    if (radiceRepo === '') throw new GitServiceError('This folder is not a git repository', 'GIT_NOT_A_REPOSITORY');
    const prefisso = (righe[1] ?? '').replace(/\r$/u, '');
    return {
      radiceRepo,
      prefisso,
      /* ⛔ Un'informazione onesta, non un giudizio: la sessione è la radice del repo, oppure ci sta dentro. Il pannello lo deve poter dire a chi guarda. */
      cartellaEradiceRepo: prefisso === '',
    };
  }

  /** Dal vocabolario di git (relativo alla RADICE del repo) a quello di questo servizio (relativo alla cartella della sessione). */
  function versoLaSessione(prefisso, percorsoRepo) {
    if (prefisso === '') return percorsoRepo;
    if (!percorsoRepo.startsWith(prefisso)) return null; // fuori dalla cartella della sessione: non esiste, per chi ci parla
    return percorsoRepo.slice(prefisso.length);
  }

  /**
   * ⭐ F6-1 (26/09/2026) — LA BASE SI DICHIARA SEMPRE (ledger F6, scelta 5; Claude Code #65852): la scheda dice rispetto a
   * QUALE commit mostra le modifiche. `null` in un repository senza commit — la verità, non un hash inventato.
   * ⛔ `rev-parse --verify -q HEAD` e non `rev-parse HEAD`: sul ramo appena nato il secondo esce 128 con un errore, il primo
   *   esce 1 in silenzio (git-rev-parse(1), `--verify`/`-q`), e qui «nessun commit» è uno stato, non un guasto.
   */
  async function baseInterna(cartella) {
    const testa = await git(cartella, ['rev-parse', '--verify', '-q', 'HEAD'], { tollera: true });
    const commit = testa.codice === 0 ? testa.stdout.trim() : '';
    if (!commit) return null;
    const log = await git(cartella, ['log', '-1', '--no-color', '--format=%h%x00%s', commit]);
    const [breve, ...resto] = log.stdout.replace(/\n$/u, '').split('\0');
    return { commit, breve, soggetto: resto.join('\0') };
  }

  /*
   * ⭐ F6-2 passo 4 (decisione 24 dell'owner, 27/09) — GLI ESTREMI DI UN CONFRONTO FRA COMMIT, come VS Code
   *   `provideHistoryItemChanges` (`extensions/git/src/historyProvider.ts:339-369`): un commit contro il suo PRIMO genitore, e la
   *   radice contro l'albero VUOTO (`repository.ts:2210-2217`, `hash-object -t tree`); oppure due estremi dati («In arrivo»: base
   *   comune → punta del remoto; «In uscita»: base comune → HEAD).
   * ⛔ Solo HASH INTERI (40 o 64 cifre esadecimali), mai nomi: niente `HEAD~1`, rami o opzioni dalla richiesta. E devono essere
   *   commit che il repository ha davvero (`cat-file -e <hash>^{commit}`).
   * ⭐ L'albero vuoto si prende per costante e non da `hash-object` (l'helper non passa stdin): misurato con git 2.55.0 il 27/09,
   *   `4b825dc6…` in SHA-1 e `6ef19b41…` in SHA-256 — si sceglie dalla lunghezza dell'hash del commit.
   */
  const HASH_INTERO = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
  const ALBERO_VUOTO = Object.freeze({ 40: '4b825dc642cb6eb9a060e54bf8d69288fbee4904', 64: '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321' });
  const TETTO_FILE_CONFRONTO = 500;

  async function estremiDelConfronto(cartella, da, a) {
    const conDa = da !== null && da !== undefined && da !== '';
    if (typeof a !== 'string' || !HASH_INTERO.test(a) || (conDa && (typeof da !== 'string' || !HASH_INTERO.test(da)))) {
      throw new GitServiceError('A commit is given by its full hash', 'GIT_COMMIT_INVALID');
    }
    const esiste = async (h) => (await git(cartella, ['cat-file', '-e', `${h}^{commit}`], { tollera: true })).codice === 0;
    if (!(await esiste(a)) || (conDa && !(await esiste(da)))) throw new GitServiceError('This commit is not in the repository', 'GIT_COMMIT_UNKNOWN');
    if (conDa) return { base: da, punta: a };
    const padre = await git(cartella, ['rev-parse', '--verify', '--quiet', `${a}^1`], { tollera: true });
    const primo = padre.codice === 0 ? padre.stdout.trim() : '';
    return { base: HASH_INTERO.test(primo) ? primo : ALBERO_VUOTO[a.length], punta: a };
  }

  /** `diff --name-status -z`: «X\0percorso\0», e per rinominati e copiati «R<punteggio>\0prima\0dopo\0». */
  function vociNameStatus(testo) {
    const pezzi = String(testo ?? '').split('\0');
    const voci = [];
    for (let i = 0; i < pezzi.length;) {
      const stato = pezzi[i];
      if (!stato) break;
      if (stato.startsWith('R') || stato.startsWith('C')) {
        voci.push({ stato: stato.charAt(0), prima: pezzi[i + 1], percorso: pezzi[i + 2] });
        i += 3;
      } else {
        voci.push({ stato: stato.charAt(0), prima: null, percorso: pezzi[i + 1] });
        i += 2;
      }
    }
    return voci.filter((v) => typeof v.percorso === 'string' && v.percorso !== '');
  }

  /**
   * ⭐ F6-1 — L'AREA PREPARATA DELL'INTERO REPOSITORY, e la sua impronta (ledger F6, scelta 1).
   * ⛔⛔ Il commit di F6-1 prende l'INDICE, come VS Code (`extensions/git/src/git.ts:2071`, `commit` senza percorsi), perché
   *   è l'unico modo di rendere possibile «prepara per pezzo». Ma l'indice è CONDIVISO: con l'owner, con le altre sessioni, e —
   *   quando la sessione è una sottocartella — con file FUORI dalla sessione. Il difetto già pagato una volta («due sessioni,
   *   stessa cartella, intrecciano i commit») torna se il commit fotografa ciò che la persona non ha visto. Due guardie:
   *   · l'impronta (HEAD + `diff --cached --raw -z` di TUTTO il repository) viaggia con lo stato e torna col commit: se nel
   *     frattempo l'area preparata o HEAD sono cambiati, il commit si rifiuta per nome (`GIT_STAGED_CHANGED`);
   *   · un file preparato FUORI dalla cartella della sessione ferma il commit (`GIT_STAGED_OUTSIDE`): la scheda non lo mostra,
   *     quindi non può chiedere di committarlo.
   * ⛔ `--no-renames`: una voce, un percorso — il formato `--raw -z` con le rinomine ha due percorsi e cambia allineamento
   *   (git-diff(1), «--raw»). Per l'impronta e per il «fuori» basta sapere QUALI percorsi, non se sono rinomine.
   * ⛔ Senza pathspec, apposta: da una sottocartella `git diff` guarda tutto il repository (i percorsi sono relativi alla radice).
   */
  async function areaPreparata(cartella, dove, base) {
    const esito = await git(cartella, ['diff', '--cached', '--raw', '-z', '--no-renames', '--no-color', '--no-ext-diff']);
    const campi = esito.stdout.split('\0');
    const percorsiRepo = [];
    for (let i = 0; i + 1 < campi.length; i += 2) {
      if (!campi[i].startsWith(':')) break;
      percorsiRepo.push(campi[i + 1]);
    }
    const fuori = dove.prefisso === '' ? [] : percorsiRepo.filter((p) => !p.startsWith(dove.prefisso));
    const impronta = createHash('sha256').update(`${base?.commit ?? 'nessun-commit'}\n`).update(esito.stdout).digest('hex');
    return { impronta, percorsiRepo, fuori };
  }

  /**
   * A2 di TALOS Cyber (16/12): la revisione di sicurezza del diff che sta per entrare nel commit. Decisione dell'owner (15/12):
   * AVVISA sempre, NON blocca mai — un revisore che si rompe, rifiuta o tace oltre `tempoRevisioneMs` dà «non fatta» e il commit
   * va avanti lo stesso. Il revisore lo passa chi chiama (`kernel/revisione-sicurezza.mjs`, `creaRevisoreAlCommit`): qui nessun modello.
   */
  async function revisioneAlCommit(cartella, argomentiDiff, revisore, messaggio = null) {
    /* Giro 2 (verdetto ROSSO del verificatore): UN solo tetto, che comincia PRIMA di `git diff` (prima il tetto partiva dopo: ~105 s
       nel caso peggiore), e un segnale che ferma davvero la chiamata al modello quando il tetto scade. I controlli locali (segreti,
       testo che istruisce il revisore) girano anche quando il modello non risponde: `revisore.controlliLocali`, se c'è. */
    const controllo = new AbortController();
    const locali = (diff) => {
      if (typeof diff !== 'string' || typeof revisore.controlliLocali !== 'function') return null;
      try { const l = revisore.controlliLocali(diff, { messaggio }); return Array.isArray(l) ? l : null; } catch { return null; }
    };
    const nonFatta = (motivo, diff = null) => {
      const l = locali(diff);
      const sospetta = Boolean(l?.some((x) => x.regola === 'iniezione'));
      const segreto = Boolean(l?.some((x) => x.regola === 'segreto'));
      return {
        stato: 'non-fatta', motivo, categoria: null, scoperte: null, scartate: 0, carta: segreto, bloccaIlCommit: segreto,
        scoperteLocali: l, controlliLocali: l ? l.length : null, sospetta,
        avviso: { chiave: sospetta ? 'server.securityReview.suspicious' : 'server.securityReview.notDoneError', params: { locali: l ? l.length : '?' } },
      };
    };
    const TEMPO = Symbol('tempo');
    let attesa = null;
    const tempo = new Promise((risolvi) => {
      attesa = setTimeout(() => { controllo.abort(new Error('security review time limit')); risolvi(TEMPO); }, tempoRevisioneMs);
      attesa.unref?.();
    });
    let diff = null;
    try {
      const letto = await Promise.race([git(cartella, ['diff', ...argomentiDiff], { timeoutMs: tempoRevisioneMs, revisione: true }), tempo]);
      if (letto === TEMPO) return { esito: nonFatta('tempo'), diff: null };
      diff = letto.stdout;
      const esito = await Promise.race([Promise.resolve().then(() => revisore({ diff, signal: controllo.signal, messaggio })), tempo]);
      if (esito === TEMPO) return { esito: nonFatta('tempo', diff), diff };
      if (!esito || typeof esito !== 'object') return { esito: nonFatta('errore', diff), diff };
      /* giro 3 (owner 15/12: «avvisa, blocca solo i difetti gravi provati»): il blocco lo decide il kernel (un segreto locale) */
      return { esito: { ...esito, bloccaIlCommit: esito.bloccaIlCommit === true }, diff };
    } catch {
      return { esito: nonFatta('errore', diff), diff };
    } finally {
      if (attesa) clearTimeout(attesa);
      if (!controllo.signal.aborted) controllo.abort(new Error('security review finished'));
    }
  }

  /**
   * Giro 2, TOCTOU: fra la revisione e `git commit` un file può cambiare (o entrare nell'area preparata). Dopo il commit si rilegge
   * il diff di ciò che il commit HA DAVVERO preso, con gli stessi argomenti, e si confronta col diff revisionato: se è diverso l'esito
   * diventa «non revisionato: modifiche dopo la revisione», coi controlli locali sul diff vero. Il commit non si blocca mai.
   */
/**
   * Giro 3, TOCTOU PRIMA del commit (owner 15/12): si rilegge il diff con gli stessi argomenti; se è cambiato dopo la revisione le
   * parti nuove passano dalle regole locali. Un segreto delle regole locali BLOCCA il commit, salvo il gesto della persona: la carta
   * «salva comunque» rimanda `salvaComunque` = l'hash del diff che ha visto. Il resto avvisa e basta.
   */
  /**
   * A2 giro 5 (S1): i commit arrivati sul ramo durante la revisione e non ancora su un remoto (quelli che usciranno col prossimo
   * invio) letti UNO PER UNO, messaggio compreso: un segreto aggiunto e poi tolto non si vede nell'albero finale ma esce con la
   * storia. Tetto TETTO_COMMIT_MAI_VISTI: oltre, l'esito resta «non revisionato» (avviso), mai «pulito».
   */
  /**
   * A2 giro 6 (S1-02): la foto dei rami remoti PRIMA della revisione, solo dei remoti configurati. Un ref creato durante la
   * revisione (anche sotto refs/remotes/) non entra nella foto, quindi non nasconde più un commit mai visto. Se la foto non si
   * legge, è vuota: si leggono tutti i commit (più blocchi, mai meno).
   */
  async function fotoDeiRemoti(cartella) {
    try {
      const nomi = (await git(cartella, ['remote'])).stdout.split('\n').map((x) => x.trim()).filter(Boolean);
      const righe = (await git(cartella, ['for-each-ref', '--format=%(objectname) %(refname)', 'refs/remotes/'])).stdout.split('\n').filter(Boolean);
      const shas = new Set();
      for (const r of righe) {
        const [sha, nome] = r.trim().split(' ');
        if (HASH_INTERO.test(sha ?? '') && nomi.some((n) => (nome ?? '').startsWith(`refs/remotes/${n}/`))) shas.add(sha);
      }
      return [...shas];
    } catch { return []; }
  }
  async function segretiNeiCommitMaiVisti(cartella, base, testa, remotiPrima = []) {
    const trovati = [];
    let righe = [];
    const esclusi = Array.isArray(remotiPrima) && remotiPrima.length <= TETTO_REMOTI_ESCLUSI ? remotiPrima.map((x) => `^${x}`) : [];
    try { righe = (await git(cartella, ['rev-list', '--parents', `--max-count=${TETTO_COMMIT_MAI_VISTI}`, testa, `^${base}`, ...esclusi], { revisione: true })).stdout.split('\n').filter(Boolean); } catch { righe = []; }
    for (const r of righe) {
      const [sha, genitore] = r.trim().split(' ');
      const msg = await testoDellOggetto(cartella, 'commit', sha);
      const c = await controlloDellAlbero(cartella, genitore ?? null, sha, msg);
      for (const x of c.locali) trovati.push({ ...x, commit: sha });
    }
    return trovati;
  }
  /**
   * A2 giro 12 (I1): prima del push, i commit che il remoto NON ha (chiesto al remoto stesso con `ls-remote` sugli indirizzi d'invio,
   * non ai ref refs/remotes/ che un gancio puo falsare) letti uno per uno come al commit: albero, messaggio, autore, intestazioni.
   * `null` se tutto e pulito; altrimenti i segreti col loro commit. I segreti approvati con «salva comunque» sono scusati.
   */
  async function segretiPrimaDellInvio(cartella, sha, indirizzi, chiaviDelDeposito, chiaviFuori, ambienteDiRete) {
    const suTutti = [];
    const irraggiungibili = []; const fermi = []; // fermi: git morto da solo prima della rete (git-invio-accesso.mjs), o null
    /* giro 25 (M2, M3): per un indirizzo http(s) `--get-url` e `ls-remote` girano in una cartella NEUTRA appena creata (`fuoriDaOgniDeposito`):
       git legge solo system, global e la riga di comando (le chiavi fissate). Un insteadOf o una chiave http scritti nel deposito durante il controllo non agiscono: il controllo e il push usano lo
       stesso indirizzo, e nessuna chiave a percorso del deposito (sslCAPath, sslCert...) entra nel viaggio di rete del controllo. */
    const neutra = indirizzi.some((u) => ['http', 'https'].includes(protocolloDi(u))) ? (await cartellaScratchAttesa('talos-controllo-')).replace(/\\/gu, '/') : null;
    try {
    for (const u of indirizzi) {
      const fuori = neutra && ['http', 'https'].includes(protocolloDi(u));
      const [dovePer, chiavi] = fuori ? [neutra, chiaviFuori] : [cartella, chiaviDelDeposito]; // 0.2.9: fuori dal deposito, l'impronta di fuori
      const soffitto = fuori ? fuoriDaOgniDeposito(neutra) : null;
      /* A2 giro 13 pezzo 3 (B2): `ls-remote <indirizzo>` riscrive l'indirizzo con url.<base>.insteadOf, `push` no (l'indirizzo d'invio
         e gia quello finale): se la riscrittura porta altrove, quel remoto non si puo interrogare e si fa come se non avesse nulla. */
      const dove = await git(dovePer, [...chiavi, 'ls-remote', '--get-url', '--', u], { tollera: true, ambiente: soffitto });
      if (dove.codice !== 0 || String(dove.stdout ?? '').trim() !== u) { suTutti.push(new Set()); continue; }
      try {
        /* giro 21 (R1, R2): `ls-remote -- <u>` usa anche una sezione [remote "<u>"]: il suo uploadpack non gira (l'opzione vince
           sulla configurazione), e la chiamata porta le chiavi fissate del push, dopo quelle della cura (l'ultimo -c vince) */
        const r = await git(dovePer, [...chiavi, 'ls-remote', '--upload-pack=git-upload-pack', '--', u], { rete: true, ambiente: { ...ambienteDiRete, ...(soffitto ?? {}) } });
        suTutti.push(new Set(r.stdout.split('\n').map((l) => l.split('\t')[0].trim()).filter((x) => HASH_INTERO.test(x))));
      } catch (e) { irraggiungibili.push(u); fermi.push(fuori ? await perche(git, { cartella: neutra, ambiente: { ...ambienteDiRete, ...soffitto }, chiavi }, u, e?.message) : null); }
    }
    } finally { if (neutra) await rm(neutra, { recursive: true, force: true }).catch(() => {}); }
    /* B8b: un indirizzo d'invio che non risponde non dice cosa ha: l'invio non parte, e il motivo e quello, non un segreto vecchio */
    if (irraggiungibili.length > 0) return { segreti: [], letti: 0, totale: 0, parziale: true, incompleto: true, irraggiungibili, fermo: motivoUnico(fermi) };
    /* un commit si scusa solo se TUTTI gli indirizzi d'invio lo hanno gia */
    const comuni = suTutti.length === 0 ? [] : [...suTutti[0]].filter((x) => suTutti.every((s) => s.has(x)));
    const esclusi = comuni.slice(0, TETTO_REMOTI_ESCLUSI).map((x) => `^${x}`);
    const righe = (await git(cartella, ['rev-list', '--ignore-missing', '--parents', sha, ...esclusi], { revisione: true })).stdout.split('\n').filter(Boolean);
    const radice = (await collocazione(cartella)).radiceRepo;
    const approvati = approvatiPerInvio.get(radice) ?? null;
    const segreti = [];
    /* A2 giro 13 (H19, H20): fallire chiuso. Ogni commit che il remoto non ha si legge per intero (nessun tetto di file o di
       commit), entro TEMPO_CONTROLLO_INVIO_MS; un commit non letto, un file non letto o il tempo finito fanno `incompleto` e
       invia() non spinge. Le parti lette per quel che git porta (sottomodulo, lfs, archivio, grande) restano solo in `parziale`. */
    const scadenza = oraDelControlloFn() + Math.max(0, tempoControlloInvioMs);
    let parziale = false;
    let incompleto = false;
    let letti = 0;
    const leggi = async (genitore, commit, msg) => {
      const impronte = new Set();
      const c = await controlloDellAlbero(cartella, genitore, commit, msg, impronte, { tettoFile: Infinity, scadenza });
      if (c.letto !== true) segreti.push({ commit, file: null, regola: 'illeggibile' });
      if ((c.parziale ?? []).length > 0) parziale = true;
      if ((c.parziale ?? []).some((x) => MOTIVI_NON_LETTO.has(x.motivo))) incompleto = true;
      for (const x of c.locali ?? []) {
        const f = x.file ?? '';
        const proprie = [...impronte].filter((k) => k.startsWith(`${f}\u0000`));
        const scusato = Boolean(approvati?.file.has(f)) && proprie.length > 0 && proprie.every((k) => approvati.impronte.has(k));
        if (!scusato) segreti.push({ commit, file: x.file ?? null, regola: x.regola });
      }
    };
    for (const r of righe) {
      if (oraDelControlloFn() >= scadenza) { incompleto = true; break; }
      const [commit, genitore] = r.trim().split(' ');
      const msg = await testoDellOggetto(cartella, 'commit', commit);
      if (msg === null) { segreti.push({ commit, file: null, regola: 'illeggibile' }); continue; }
      await leggi(genitore ?? null, commit, msg);
      if (!incompleto) letti += 1;
    }
    return { segreti, letti, totale: righe.length, parziale: parziale || incompleto, incompleto };
  }
  async function cancelloPrimaDelCommit(cartella, argomentiDiff, revisione, messaggio, { base = null, remotiPrima = [] } = {}) {
    /* giro 4 (N10): se un ALTRO processo ha davvero spostato il ramo durante la revisione (un'altra worktree, un attrezzo), la
       revisione non vale più: niente errore, le regole locali si rifanno sul diff di adesso (contro la testa nuova) e l'esito
       dice «non revisionato»; il controllo dell'albero finale parte dalla testa vista qui. */
    const testaOra = await revisioneDi(cartella, 'HEAD');
    const mosso = Boolean(base && testaOra && testaOra !== base);
    let ora = null;
    try { ora = (await git(cartella, ['diff', ...argomentiDiff], { revisione: true })).stdout; } catch { ora = null; }
    let esito = revisione.esito;
    /* le regole locali del NUCLEO sul diff di ADESSO, non quelle del revisore: il cancello non dipende da chi ha revisionato */
    let l = null;
    const impronte = new Set();
    try { const { controlliLocali } = await import('./kernel/revisione-sicurezza.mjs'); const x = controlliLocali(ora ?? revisione.diff ?? '', { messaggio, impronte }); l = Array.isArray(x) ? x : null; } catch { l = null; }
    /* S1-06 (giro 6): i segreti delle righe della persona, contati PRIMA di aggiungere quelli dei commit arrivati durante la revisione */
    const segretiSuoi = (l ?? []).filter((x) => x.regola === 'segreto').length;
    if (mosso) {
      /* la storia che nessuno ha visto (dalla testa revisionata alla testa di adesso) passa anche lei dalle regole locali */
      const st = await controlloDellAlbero(cartella, base, testaOra, null);
      const extra = st.letto === true ? st.locali : (await ripiegoLocale(cartella, base, null)).locali;
      l = [...(l ?? []), ...extra, ...(await segretiNeiCommitMaiVisti(cartella, base, testaOra, remotiPrima))];
    }
    const segreto = Boolean(l?.some((x) => x.regola === 'segreto'));
    if ((ora === null || ora === revisione.diff) && segreto && esito?.bloccaIlCommit !== true) {
      const n = l.filter((x) => x.regola === 'segreto').length;
      esito = { ...esito, bloccaIlCommit: true, carta: true, pulita: false, avviso: { chiave: 'server.securityReview.blockedSecret', params: { segreti: n, n } } };
    }
    if (mosso || (ora !== null && ora !== revisione.diff)) {
      esito = {
        stato: 'non-revisionata', motivo: mosso ? 'ramo-mosso' : 'cambiato-prima', categoria: null, scoperte: null, scartate: 0, carta: segreto, bloccaIlCommit: segreto, pulita: false,
        scoperteLocali: l, controlliLocali: l ? l.length : null, sospetta: Boolean(l?.some((x) => x.regola === 'iniezione')),
        revisionePrima: { stato: revisione.esito?.stato ?? null, hashDiff: revisione.esito?.hashDiff ?? null }, hashDiff: sha256Testo(ora ?? revisione.diff ?? ''),
        /* S1-06: se i segreti stanno solo nei commit arrivati durante la revisione (un commit, un pull o un merge fatto fuori da
           TALOS), l'avviso lo dice e chiede di controllarli. Il secondo tentativo passa perché il ramo non è più mosso: quei commit
           non si ricontrollano (reviewScope: TALOS controlla solo i suoi commit), e l'avviso lo dice. Il conteggio toglie i doppi
           (lo stesso segreto visto nell'albero e nel commit arrivato). */
        avviso: segreto
          ? { chiave: mosso && segretiSuoi === 0 ? 'server.securityReview.blockedSecretMoved' : 'server.securityReview.blockedSecret', params: ((n) => ({ segreti: n, n }))(new Set(l.filter((x) => x.regola === 'segreto').map((x) => `${x.file}\u0000${x.riga}`)).size) }
          : { chiave: 'server.securityReview.notReviewedChanged', params: { locali: l ? l.length : '?' } },
      };
    }
    return { revisione: { esito, diff: ora ?? revisione.diff }, hashDiff: sha256Testo(ora ?? revisione.diff ?? ''), baseVista: mosso ? testaOra : base, impronte };
  }

  async function controlloDopoIlCommit(cartella, percorsi, revisione, revisore, messaggio) {
    if (!revisione || typeof revisione.diff !== 'string') return revisione?.esito ?? null;
    let preso = null;
    try { preso = (await git(cartella, ['show', '--format=', ...ARGOMENTI_DIFF_REVISIONE, 'HEAD', '--', ...percorsi], { revisione: true })).stdout; } catch { preso = null; }
    /* giro 3: un gancio `commit-msg` può riscrivere il messaggio dopo la revisione: si rilegge quello vero */
    let messaggioVero = null;
    try { messaggioVero = (await git(cartella, ['log', '-1', '--format=%B', 'HEAD'])).stdout; } catch { messaggioVero = null; }
    const stessoMessaggio = messaggioVero === null || typeof messaggio !== 'string' || messaggioVero.trim() === messaggio.trim();
    if (preso === revisione.diff && stessoMessaggio) return revisione.esito;
    if (!stessoMessaggio) messaggio = messaggioVero;
    let l = null;
    if (preso !== null && typeof revisore.controlliLocali === 'function') {
      try { const x = revisore.controlliLocali(preso, { messaggio }); l = Array.isArray(x) ? x : null; } catch { l = null; }
    }
    const { ricevuta = null } = revisione.esito ?? {};
    return {
      stato: 'non-revisionata', motivo: preso === null ? 'non-verificabile' : preso !== revisione.diff ? 'cambiato' : 'messaggio-cambiato', categoria: null, scoperte: null, scartate: 0, carta: false, pulita: false,
      bloccaIlCommit: false, scoperteLocali: l, controlliLocali: l ? l.length : null, sospetta: Boolean(l?.some((x) => x.regola === 'iniezione')),
      revisionePrima: { stato: revisione.esito?.stato ?? null, hashDiff: revisione.esito?.hashDiff ?? null },
      hashDiff: preso === null ? null : createHash('sha256').update(preso, 'utf8').digest('hex'), ricevuta,
      avviso: { chiave: 'server.securityReview.notReviewedChanged', params: { locali: l ? l.length : '?' } },
    };
  }

  async function statoInterno(cartella) {
    const dove = await collocazione(cartella);
    /*
     * ⛔⛔ ONESTÀ SU CHI FA COSA — scoperto SABOTANDO, non ragionando.
     * Tolto `-- .`, i test restavano tutti verdi: la mia prima stesura
     * diceva in un commento che era `-- .` a impedire la fuga di file del
     * repository padre, e NON È VERO. Il containment lo fa il **filtro sul
     * prefisso** in `versoLaSessione()`, che scarta ogni percorso che non
     * comincia per `--show-prefix`. Quello è il lucchetto, ed è provato
     * dal test della sottocartella.
     * ⇒ `-- .` resta, ma per la ragione VERA: MISURATO, senza pathspec da
     * una sottocartella git percorre e riporta l'INTERO repository padre,
     * che poi noi buttiamo. Su un monorepo è lavoro (e pressione sui lock
     * dell'indice condiviso) pagato a ogni aggiornamento della Review per
     * niente, ed è anche il modo più facile di sbattere contro il tetto di
     * uscita. È una cura di COSTO, non di sicurezza, e il test che la pinna
     * guarda gli argomenti passati a git, non l'elenco che ne esce.
     */
    let esito = await git(cartella, ['status', '--porcelain=v1', '-z', '--', '.']);
    let grezze = analizzaStatoPorcelain(esito.stdout);
    /*
     * ⛔⛔⛔ LA CARTELLA COLLASSATA. git riassume una cartella interamente
     * non tracciata con la sola cartella (`?? sessione/`): se quella cartella
     * è proprio la sessione, il percorso coincide con il prefisso e togliendo
     * il prefisso resta la STRINGA VUOTA — una riga senza nome, che non si
     * può né mostrare né mettere in stage. Succede tutte le volte che si apre
     * una sessione su una cartella nuova dentro un repo che esiste già.
     * ⇒ Solo in quel caso si richiede con `-uall`, che apre il riassunto.
     * ⛔ MISURATO: `-uall` NON scavalca il confine di W1-13 — un repository
     * annidato resta una cartella sola anche così, il suo contenuto non esce.
     */
    if (dove.prefisso !== '' && grezze.some((r) => r.percorsoRepo === dove.prefisso)) {
      esito = await git(cartella, ['status', '--porcelain=v1', '-z', '-uall', '--', '.']);
      grezze = analizzaStatoPorcelain(esito.stdout);
    }
    const voci = [];
    for (const riga of grezze) {
      const percorso = versoLaSessione(dove.prefisso, riga.percorsoRepo);
      if (percorso === null) continue;
      const da = riga.daRepo === null ? null : versoLaSessione(dove.prefisso, riga.daRepo);
      const forma = descrivi(riga.x, riga.y);
      const cartellaVoce = percorso.endsWith('/');
      voci.push({
        percorso,
        percorsoRepo: riga.percorsoRepo,
        /* ⛔ Ricerca 2: `da` è il nome VECCHIO, e nel flusso `-z` arriva DOPO quello nuovo. Qui è già nel verso giusto. */
        da,
        x: riga.x,
        y: riga.y,
        ...forma,
        cartella: cartellaVoce,
        /*
         * ⭐ W1-13 — un repository dentro il workspace ha fiducia PROPRIA.
         * git lo mostra come una cartella non tracciata e non ne elenca il
         * contenuto (MISURATO, anche con `-uall`): qui lo si DICE, con lo
         * stesso identico test di `workspace-context.repoAnnidati()`, così la
         * Review non lo presenta come «una cartella di file da aggiungere».
         */
        repoAnnidato: cartellaVoce && forma.tipo === 'nonTracciato'
          ? esisteFn(join(cartella, percorso, '.git'))
          : false,
      });
    }
    const riepilogo = {
      totale: voci.length,
      staged: voci.filter((v) => v.staged).length,
      nonStaged: voci.filter((v) => v.nonStaged && v.tipo !== 'nonTracciato').length,
      nonTracciati: voci.filter((v) => v.tipo === 'nonTracciato').length,
      conflitti: voci.filter((v) => v.conflitto).length,
    };
    const base = await baseInterna(cartella);
    /* ⭐ G-05: i +/− di ogni file tracciato contro HEAD (preparato + non preparato). Un repository senza commit non ha HEAD: niente
       numeri, e una lettura fallita nemmeno — la scheda resta com'è, senza inventare. I nuovi (`??`) restano senza numeri. */
    if (voci.some((v) => v.tipo !== 'nonTracciato')) {
      try {
        const diff = await git(cartella, ['diff', 'HEAD', '--numstat', '-z', '--', '.']);
        const conti = analizzaNumstat(diff.stdout);
        for (const v of voci) {
          const c = conti.get(v.percorsoRepo);
          if (c && v.tipo !== 'nonTracciato') { v.aggiunte = c.aggiunte; v.rimozioni = c.rimozioni; }
        }
      } catch { /* HEAD assente o lettura fallita: nessun numero */ }
    }
    const area = await areaPreparata(cartella, dove, base);
    /* ⭐ F6-1: la base dichiarata, l'impronta da rimandare col commit, e QUANTI file preparati stanno fuori dalla sessione (i nomi
       no: sono fuori dal vocabolario della sessione, e la scheda non li deve mostrare — deve solo sapere che il commit è fermo). */
    return { ...dove, voci, riepilogo, base, impronta: area.impronta, preparatiFuori: area.fuori.length };
  }

  /** `git branch --show-current`, mai `rev-parse --abbrev-ref HEAD` — ricerca 7, due bugie misurate. */
  async function ramoInterno(cartella) {
    const dove = await collocazione(cartella);
    const esito = await git(cartella, ['branch', '--show-current']);
    const ramo = esito.stdout.trim();
    return {
      ...dove,
      ramo: ramo === '' ? null : ramo,
      /* ⛔ `null` + `staccata:true` è la verità; la stringa «HEAD» che dà `rev-parse` sembrerebbe un ramo che si chiama così. */
      staccata: ramo === '',
    };
  }

  /** Ogni percorso passa dalla stessa serratura, e l'elenco non può essere vuoto o furbo. */
  function normalizzaElenco(cartella, percorsi) {
    if (!Array.isArray(percorsi) || percorsi.length === 0) {
      throw new GitServiceError('At least one explicit path is required', 'GIT_PATHS_REQUIRED');
    }
    if (percorsi.length > 1000) {
      throw new GitServiceError('Too many paths in a single request', 'GIT_PATHS_REQUIRED');
    }
    const puliti = percorsi.map((p) => normalizzaPercorso(cartella, p));
    return [...new Set(puliti)];
  }

  /**
   * ⭐ F6-1 — Il diff di UN file, nell'area chiesta: `preparato` (indice contro HEAD) o `lavoro` (albero contro indice). Lo usano
   * la rotta del diff e i pezzi: la scheda vede lo stesso testo su cui poi si prepara un pezzo, e la sua IMPRONTA (sha256 del
   * testo intero, anche oltre il tetto) dice se nel frattempo è cambiato.
   * ⛔ `--no-ext-diff` e `--no-textconv`: un repository può configurare driver di diff e di conversione che ESEGUONO programmi
   *   (gitattributes(5), «textconv»); un pannello che guarda non deve lanciare niente di nessuno.
   * ⛔ Un file nuovo non è nell'indice: il suo diff è contro il vuoto, con `diff --no-index`, che esce 1 quando ci sono
   *   differenze (git-diff(1) 2.55.0: «This form implies --exit-code») — 1 qui è il caso normale, non un errore.
   * ⛔ Un testo oltre il tetto torna TRONCATO e lo dice, invece di diventare un errore misterioso o riempire la memoria.
   */
  async function diffInterno(cartella, percorso, area) {
    if (area !== 'preparato' && area !== 'lavoro') throw new GitServiceError('Invalid diff area', 'GIT_DIFF_AREA_INVALID');
    const p = normalizzaPercorso(cartella, percorso);
    const stato = await statoInterno(cartella);
    const voce = stato.voci.find((v) => v.percorso === p);
    const inArea = voce && (area === 'preparato' ? voce.staged : (voce.nonStaged || voce.conflitto));
    if (!inArea) throw new GitServiceError(`No ${area === 'preparato' ? 'staged' : 'unstaged'} changes for: ${p}`, 'GIT_PATH_UNCHANGED');
    let esito;
    if (area === 'lavoro' && voce.tipo === 'nonTracciato') {
      if (voce.cartella) throw new GitServiceError(`“${p}” is a folder: open the file`, 'GIT_PATH_UNCHANGED');
      esito = await git(cartella, ['diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', '--', '/dev/null', p], { tollera: true });
      if (esito.codice !== 0 && esito.codice !== 1) throw new GitServiceError(String(esito.stderr || '').trim() || 'git diff failed', 'GIT_COMMAND_FAILED');
    } else {
      esito = await git(cartella, ['diff', ...(area === 'preparato' ? ['--cached'] : []), '--no-color', '--no-ext-diff', '--no-textconv', '-U3', '--', p]);
    }
    const troncato = Buffer.byteLength(esito.stdout, 'utf8') > TETTO_DIFF_BYTE;
    const testo = troncato ? Buffer.from(esito.stdout, 'utf8').subarray(0, TETTO_DIFF_BYTE).toString('utf8') : esito.stdout;
    return {
      percorso: p, area, base: stato.base, testo, troncato,
      binario: /^Binary files .* differ$/mu.test(testo),
      impronta: createHash('sha256').update(esito.stdout).digest('hex'),
      voce,
    };
  }

  return conUnaCuraPerChiamata({
    /** Lo stato «Non committato» della Review: una voce per file, nel vocabolario della sessione. */
    async stato({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return await statoInterno(cartella);
      } catch (errore) { return rifiuto(errore); }
    },

    /** Il ramo corrente. `ramo:null` + `staccata:true` quando HEAD è staccata. */
    async ramo({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return await ramoInterno(cartella);
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Mette in stage percorsi ESPLICITI.
     * ⛔ Non esiste una forma «tutto»: niente `-A`, niente `.`, niente
     * `--update`. L'indice è condiviso con l'owner e con le altre sessioni, e
     * una scrittura larga da qui raccoglierebbe lavoro non nostro — è il
     * difetto già pagato una volta («git add -A raccoglie lavoro NON MIO»).
     */
    async stage({ sessionId, percorsi } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const puliti = normalizzaElenco(cartella, percorsi);
        await git(cartella, ['add', '--', ...puliti], { timeoutMs: timeoutScritturaMs });
        return { ok: true, percorsi: puliti, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Toglie dallo stage percorsi ESPLICITI.
     * ⛔ `git reset -- <percorsi>` e non `git restore --staged`: MISURATO, su
     * un repository senza nemmeno un commit `reset` funziona e `restore`
     * fallisce (non c'è un HEAD da cui ripristinare). Il primo `git add` di un
     * progetto nuovo è esattamente il momento in cui uno vuole poter tornare
     * indietro.
     */
    async unstage({ sessionId, percorsi } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const puliti = normalizzaElenco(cartella, percorsi);
        /* ⛔ `-q`: senza, `git reset` scrive su stdout l'elenco delle differenze residue ed esce comunque 0 — rumore, non un esito. */
        await git(cartella, ['reset', '-q', '--', ...puliti], { timeoutMs: timeoutScritturaMs });
        return { ok: true, percorsi: puliti, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Commit di percorsi ESPLICITI, con il messaggio letto da un FILE.
     *
     * ⛔⛔ I percorsi espliciti sono la cura del difetto «due sessioni, stessa
     * cartella, intrecciano i commit»: MISURATO alla ricerca 4, ciò che
     * un'altra sessione ha messo in stage su un ALTRO percorso resta fuori dal
     * commit e resta in stage. Un `git commit` senza percorsi fotograferebbe
     * l'intero indice condiviso — per questo qui non è nemmeno rappresentabile.
     *
     * ⛔⛔ E il prezzo di quella scelta è dichiarato invece che subìto: con i
     * percorsi git prende il contenuto dell'ALBERO DI LAVORO, non quello in
     * stage. Se il file è cambiato dopo lo stage, quello che finisce nel
     * commit **non è quello che la Review ha mostrato** ⇒ si rifiuta per nome
     * (`GIT_WORKTREE_DIFFERS`), dicendo quali file rimettere in stage.
     *
     * ⛔ Il messaggio non passa MAI dalla riga di comando: va su un file
     * temporaneo e si passa `-F`. Motivi misurati, non estetici: su Windows la
     * riga di comando ha un tetto duro, e un messaggio lungo o multilinea è
     * normale. `--cleanup=whitespace` è esplicito perché il default (`default`)
     * cambia comportamento a seconda che git creda di dover aprire un editor —
     * qui non lo apre mai, ma il comportamento non deve dipendere da una
     * deduzione di git (git-commit(1), letto il 05/09/2026).
     */
    async commit({ sessionId, percorsi, messaggio, revisore = null, salvaComunque = null } = {}) {
      let cartellaMessaggio = null;
      try {
        const cartella = cartellaDi(sessionId);
        const puliti = normalizzaElenco(cartella, percorsi);
        if (typeof messaggio !== 'string' || messaggio.trim() === '') {
          throw new GitServiceError('The commit needs a message', 'GIT_MESSAGE_REQUIRED');
        }
        if (Buffer.byteLength(messaggio, 'utf8') > TETTO_MESSAGGIO_BYTE) {
          throw new GitServiceError('Commit message too long', 'GIT_MESSAGE_REQUIRED');
        }

        const prima = await statoInterno(cartella);
        const perPercorso = new Map(prima.voci.map((v) => [v.percorso, v]));
        /* ⛔ Un percorso che git non ha niente da committare: lo diciamo NOI, invece di lasciare a git un «pathspec did not match any file(s)» che nessuno sa leggere. */
        const senzaNiente = puliti.filter((p) => !perPercorso.has(p));
        if (senzaNiente.length > 0) {
          throw new GitServiceError(`Nothing to commit for: ${senzaNiente.join(', ')}`, 'GIT_NOTHING_TO_COMMIT');
        }
        /* ⛔⛔ La guardia della ricerca 4: staged E modificato dopo ⇒ il commit prenderebbe la versione nuova, in silenzio. */
        const divergenti = puliti.filter((p) => {
          const v = perPercorso.get(p);
          return v && v.staged && v.nonStaged;
        });
        if (divergenti.length > 0) {
          throw new GitServiceError(
            `These files changed after being staged, and the commit would take the new version: ${divergenti.join(', ')}. Stage them again and try again.`,
            'GIT_WORKTREE_DIFFERS',
          );
        }
        const conflitti = puliti.filter((p) => perPercorso.get(p)?.conflitto);
        if (conflitti.length > 0) {
          throw new GitServiceError(`Conflicts must be resolved first in: ${conflitti.join(', ')}`, 'GIT_NOTHING_TO_COMMIT');
        }

        /* Corsia SCRATCH, 24/09/2026: il file del messaggio vive sotto la radice dei temporanei di TALOS
           (src/scratch.mjs), mai nella TEMP di sistema; se il processo muore prima del `finally`, la
           pulizia all'avvio lo toglie dopo 24 ore di silenzio. */
        cartellaMessaggio = await cartellaScratchAttesa('talos-git-msg-');
        const fileMessaggio = join(cartellaMessaggio, 'messaggio.txt');
        await writeFile(fileMessaggio, messaggio, 'utf8');
        const argomentiDiff = [...(prima.base ? ['HEAD'] : ['--cached']), ...ARGOMENTI_DIFF_REVISIONE, '--', ...puliti];
        const remotiPrima = typeof revisore === 'function' ? await fotoDeiRemoti(cartella) : [];
        let revisione = typeof revisore === 'function' ? await revisioneAlCommit(cartella, argomentiDiff, revisore, messaggio) : null;
        let approvati = null;
        let baseVista = prima.base?.commit ?? null;
        if (revisione) {
          const c = await cancelloPrimaDelCommit(cartella, argomentiDiff, revisione, messaggio, { base: prima.base?.commit ?? null, remotiPrima });
          const p = await cancelloDellaPersona(cartella, c.revisione.esito, `percorsi\u0000${prima.base?.commit ?? ''}\u0000${c.hashDiff}`, salvaComunque, c.impronte);
          baseVista = c.baseVista;
          if (p.bloccato) return p.bloccato;
          revisione = { ...c.revisione, esito: p.esito };
          approvati = p.approvati;
        }
        const ramo = await ramoDi(cartella);
        const indicePrima = revisione ? await alberoDellIndice(cartella) : null;
        const refsPrima = revisione ? await fotoDeiRef(cartella) : null;
        const { scaduto, fallito } = await commitConGanci(cartella, ['commit', '--cleanup=whitespace', '-F', fileMessaggio, '--', ...puliti], ramo, prima.base?.commit ?? null, refsPrima);
        if (fallito && !revisione) throw fallito;
        let esitoRevisione = revisione ? await controlloDopoIlCommit(cartella, puliti, revisione, revisore, messaggio) : null;
        if (revisione) {
          const cf = await controlloFinale(cartella, { baseAttesa: baseVista, approvati, ramo, indicePrima, refsPrima, scelti: puliti.length });
          if (cf.bloccato) return bloccoFinale(cf);
          if (fallito) throw fallito;
          esitoRevisione = conAlbero(esitoRevisione, cf);
        }
        const dopo = await statoInterno(cartella);
        const testa = await revisioneDi(cartella, ramo ?? 'HEAD');
        return { ok: true, percorsi: puliti, commit: testa, stato: dopo, ...(scaduto ? { gancioScaduto: true } : {}), ...(esitoRevisione ? { revisioneSicurezza: conGancioScaduto(esitoRevisione, scaduto) } : {}) };
      } catch (errore) {
        return rifiuto(errore);
      } finally {
        if (cartellaMessaggio) await rm(cartellaMessaggio, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }).catch(() => {});
      }
    },

    /** ⭐ F6-1 — Il diff di UN file nell'area chiesta, con la sua impronta: le regole stanno in `diffInterno`. */
    async diff({ sessionId, percorso, area } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const { voce, ...visto } = await diffInterno(cartella, percorso, area);
        return visto;
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 ✨ — Il testo da cui il modello scrive il messaggio del commit: il diff PREPARATO della cartella della sessione
     * o, se non c'è niente di preparato, quello dei file tracciati modificati (come Zed, `git_ui/src/git_panel.rs:4062-4068`:
     * HeadToIndex se ci sono preparati, altrimenti HeadToWorktree). Più gli ultimi dieci soggetti del repository, perché il
     * messaggio segua la lingua e lo stile del progetto. La compressione e la richiesta stanno in `messaggio-commit.mjs`.
     * ⛔ Stessi divieti di ogni diff qui: niente textconv né diff esterno del repository.
     */
    async diffPerMessaggio({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const stato = await statoInterno(cartella);
        const preparato = stato.voci.some((v) => v.staged);
        const esito = await git(cartella, ['diff', ...(preparato ? ['--cached'] : []), '--no-color', '--no-ext-diff', '--no-textconv', '-U3', '--', '.']);
        if (esito.stdout.trim() === '') throw new GitServiceError('There are no changes to describe', 'GIT_NOTHING_TO_COMMIT');
        const soggetti = stato.base
          ? (await git(cartella, ['log', '-10', '--no-color', '--format=%s', 'HEAD'])).stdout.split('\n').map((s) => s.trim()).filter(Boolean)
          : [];
        return { testo: esito.stdout, area: preparato ? 'preparato' : 'lavoro', soggetti };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 — Prepara, togli o annulla UN pezzo del diff di un file (decisione dell'owner su F6: «prepara/togli/annulla per
     * file, gruppo e pezzo»; ledger F6, scelta 3). Il pezzo è quello di git, a contesto pieno: la patch è l'intestazione del
     * diff più quel pezzo, e si applica con `git apply` come GitHub Desktop (`app/src/lib/git/apply.ts:53-56`) — `--cached`
     * per preparare, `--cached --reverse` per togliere, `--reverse` sull'albero per annullare.
     * ⛔ Misurato il 26/09 su git 2.55, DALLA SOTTOCARTELLA della sessione: `--cached` funziona coi percorsi del diff (che partono
     *   dalla radice); `--reverse` sull'albero rimette il file byte per byte con LF, con CRLF + `core.autocrlf=true` e con CRLF
     *   senza conversione (un file LF sotto autocrlf=true esce CRLF, come da un checkout); `apply.whitespace=error` FERMA un
     *   pezzo con spazi in coda (uscita 128) — da qui sempre `--whitespace=nowarn`, come GitHub Desktop.
     * ⛔ La scheda rimanda l'impronta del diff che ha visto: se il file è cambiato, il pezzo N è un altro (`GIT_DIFF_CHANGED`).
     *   Prima `--check`, poi l'applicazione: un pezzo che non si applica non lascia niente a metà.
     * ⛔ Solo file tracciati e di testo: un file nuovo o binario si prepara intero (`GIT_HUNK_UNSUPPORTED`).
     */
    async pezzo({ sessionId, percorso, area, indice, impronta, azione } = {}) {
      let cartellaPatch = null;
      try {
        const cartella = cartellaDi(sessionId);
        const verso = { prepara: ['lavoro', ['--cached']], togli: ['preparato', ['--cached', '--reverse']], annulla: ['lavoro', ['--reverse']] }[azione];
        if (!verso || verso[0] !== area) throw new GitServiceError('Invalid hunk action', 'GIT_HUNK_INVALID');
        const d = await diffInterno(cartella, percorso, area);
        if (typeof impronta !== 'string' || impronta !== d.impronta) {
          throw new GitServiceError('The file has changed since the tab showed the differences: look again', 'GIT_DIFF_CHANGED');
        }
        if (d.voce.conflitto) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        if (d.voce.tipo === 'nonTracciato' || d.binario || d.troncato) throw new GitServiceError('This file is staged whole: it has no hunks', 'GIT_HUNK_UNSUPPORTED');
        const righe = d.testo.split('\n');
        const primo = righe.findIndex((r) => r.startsWith('@@ '));
        if (primo < 0) throw new GitServiceError('This file is staged whole: it has no hunks', 'GIT_HUNK_UNSUPPORTED');
        /* L'intestazione tiene solo `diff --git`, `---` e `+++`: un cambio di modo («old mode/new mode») nella patch verrebbe
           applicato insieme al pezzo, e la persona ha scelto le righe, non il modo del file. */
        const intestazione = righe.slice(0, primo).filter((r) => /^(diff --git |--- |\+\+\+ )/u.test(r));
        const pezzi = [];
        for (const r of righe.slice(primo)) {
          if (r.startsWith('@@ ')) pezzi.push([r]);
          else pezzi[pezzi.length - 1].push(r);
        }
        if (!Number.isInteger(indice) || indice < 0 || indice >= pezzi.length) throw new GitServiceError('Invalid hunk', 'GIT_HUNK_INVALID');
        const scelto = pezzi[indice];
        while (scelto.length > 1 && scelto[scelto.length - 1] === '') scelto.pop(); // la riga vuota dopo l'ultimo «\n» del diff
        cartellaPatch = await cartellaScratchAttesa('talos-git-patch-');
        const file = join(cartellaPatch, 'pezzo.patch');
        await writeFile(file, `${[...intestazione, ...scelto].join('\n')}\n`, 'utf8');
        const argomenti = ['apply', ...verso[1], '--whitespace=nowarn'];
        const prova = await git(cartella, [...argomenti, '--check', file], { tollera: true });
        if (prova.codice !== 0) {
          throw new GitServiceError(String(prova.stderr || '').trim() || 'git cannot apply this hunk', 'GIT_HUNK_FAILED');
        }
        await git(cartella, [...argomenti, file], { timeoutMs: timeoutScritturaMs });
        return { ok: true, stato: await statoInterno(cartella) };
      } catch (errore) {
        return rifiuto(errore);
      } finally {
        if (cartellaPatch) await rm(cartellaPatch, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }).catch(() => {});
      }
    },

    /**
     * ⭐ F6-1 — Annulla le modifiche NON preparate di percorsi espliciti (ledger F6, scelta 4). Come VS Code
     * (`extensions/git/src/git.ts:2290-2330`, `clean`/`checkout`): un file tracciato torna com'è nell'INDICE
     * (`checkout -- <percorsi>`: senza albero di riferimento il contenuto viene dall'indice, git-checkout(1) 2.55.0), un file
     * nuovo si elimina (`clean -f -q`). Ciò che è già preparato NON si tocca: quello si toglie prima, con «Togli».
     * ⛔ Irreversibile, e la scheda lo dice coi nomi (VS Code `commands.ts:2277`: «This is IRREVERSIBLE!»): qui torna l'elenco
     *   di ciò che è stato riportato e di ciò che è stato ELIMINATO.
     * ⛔ Un repository annidato non si elimina mai da qui (W1-13), un conflitto nemmeno (git rifiuterebbe comunque).
     * ⛔ `clean -d` solo per una cartella nuova intera: git non entra in un repository annidato senza un secondo `-f`
     *   (git-clean(1)), e noi quel secondo `-f` non lo passiamo mai.
     */
    async annulla({ sessionId, percorsi } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const prima = await statoInterno(cartella);
        /* ⛔ git scrive una cartella nuova CON la barra finale (`cartella-nuova/`), e `normalizzaPercorso` la toglie: il
           confronto si fa senza barra, e si torna al nome di git — che dice anche se è una cartella. */
        const perPercorso = new Map(prima.voci.map((v) => [v.percorso.replace(/\/$/u, ''), v]));
        const puliti = normalizzaElenco(cartella, percorsi).map((p) => perPercorso.get(p)?.percorso ?? p);
        const perNome = new Map(prima.voci.map((v) => [v.percorso, v]));
        const senzaNiente = puliti.filter((p) => {
          const v = perNome.get(p);
          return !v || (!v.nonStaged && !v.conflitto);
        });
        if (senzaNiente.length > 0) throw new GitServiceError(`Nothing to discard for: ${senzaNiente.join(', ')}`, 'GIT_NOTHING_TO_DISCARD');
        const conflitti = puliti.filter((p) => perNome.get(p).conflitto);
        if (conflitti.length > 0) throw new GitServiceError(`Conflicts must be resolved first in: ${conflitti.join(', ')}`, 'GIT_CONFLICTS');
        const annidati = puliti.filter((p) => perNome.get(p).repoAnnidato);
        if (annidati.length > 0) throw new GitServiceError(`It is another repository, it cannot be deleted from here: ${annidati.join(', ')}`, 'GIT_NESTED_REPO');
        const nuovi = puliti.filter((p) => perNome.get(p).tipo === 'nonTracciato');
        const tracciati = puliti.filter((p) => perNome.get(p).tipo !== 'nonTracciato');
        if (tracciati.length > 0) await git(cartella, ['checkout', '-q', '--', ...tracciati], { timeoutMs: timeoutScritturaMs });
        if (nuovi.length > 0) await git(cartella, ['clean', '-f', '-q', ...(nuovi.some((p) => p.endsWith('/')) ? ['-d'] : []), '--', ...nuovi], { timeoutMs: timeoutScritturaMs });
        return { ok: true, riportati: tracciati, eliminati: nuovi, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 — Commit di ciò che è PREPARATO (ledger F6, scelta 1), con l'impronta che la scheda ha visto.
     * ⛔ Le guardie, in quest'ordine, ognuna per nome: l'impronta è cambiata (`GIT_STAGED_CHANGED`), niente di preparato
     *   (`GIT_NOTHING_STAGED`: la scheda chiede se preparare tutto, come VS Code `commands.ts:2419-2445`), file preparati fuori
     *   dalla sessione (`GIT_STAGED_OUTSIDE`), conflitti aperti (`GIT_CONFLICTS`).
     * ⛔ Gli hook del repository girano (niente `--no-verify`): un hook che rifiuta è una risposta del progetto, e torna col
     *   suo testo. Il messaggio passa da un file, come nel commit per percorsi.
     */
    async commitPreparato({ sessionId, messaggio, impronta, revisore = null, salvaComunque = null } = {}) {
      let cartellaMessaggio = null;
      try {
        const cartella = cartellaDi(sessionId);
        if (typeof messaggio !== 'string' || messaggio.trim() === '') throw new GitServiceError('The commit needs a message', 'GIT_MESSAGE_REQUIRED');
        if (Buffer.byteLength(messaggio, 'utf8') > TETTO_MESSAGGIO_BYTE) throw new GitServiceError('Commit message too long', 'GIT_MESSAGE_REQUIRED');
        const prima = await statoInterno(cartella);
        if (typeof impronta !== 'string' || impronta !== prima.impronta) {
          throw new GitServiceError('What is staged has changed since the tab showed it: look again and try again', 'GIT_STAGED_CHANGED');
        }
        const dove = await collocazione(cartella);
        const area = await areaPreparata(cartella, dove, prima.base);
        if (area.percorsiRepo.length === 0) throw new GitServiceError('There is nothing staged to commit', 'GIT_NOTHING_STAGED');
        if (area.fuori.length > 0) {
          throw new GitServiceError(`There are ${area.fuori.length} staged files outside the session folder: the commit would take them without you having seen them`, 'GIT_STAGED_OUTSIDE');
        }
        if (prima.riepilogo.conflitti > 0) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        cartellaMessaggio = await cartellaScratchAttesa('talos-git-msg-');
        const fileMessaggio = join(cartellaMessaggio, 'messaggio.txt');
        await writeFile(fileMessaggio, messaggio, 'utf8');
        const argomentiDiff = ['--cached', ...ARGOMENTI_DIFF_REVISIONE, '--', '.'];
        const remotiPrima = typeof revisore === 'function' ? await fotoDeiRemoti(cartella) : [];
        let revisione = typeof revisore === 'function' ? await revisioneAlCommit(cartella, argomentiDiff, revisore, messaggio) : null;
        let approvati = null;
        let baseVista = prima.base?.commit ?? null;
        let alberoVisto = null;
        if (revisione) {
          /* giro 4: le regole locali anche sull'albero dell'indice (nessun tetto di dimensione, byte decodificati) */
          const albero = await alberoDellIndice(cartella);
          const impronteAlbero = new Set();
          const ap = albero ? await controlloDellAlbero(cartella, prima.base?.commit ?? null, albero, messaggio, impronteAlbero) : null;
          const c = await cancelloPrimaDelCommit(cartella, argomentiDiff, revisione, messaggio, { base: prima.base?.commit ?? null, remotiPrima });
          const esito = conAlbero(conSegretiDellAlbero(c.revisione.esito, ap), ap ?? { letto: false });
          const p = await cancelloDellaPersona(cartella, esito, `preparato\u0000${prima.base?.commit ?? ''}\u0000${c.hashDiff}\u0000${albero ?? ''}`, salvaComunque, [...c.impronte, ...impronteAlbero]);
          if (p.bloccato) return p.bloccato;
          revisione = { ...c.revisione, esito: p.esito };
          approvati = p.approvati;
          baseVista = c.baseVista;
          /* giro 7 (N14): l'albero che la persona ha preparato e che le regole locali hanno letto qui sopra */
          alberoVisto = albero;
        }
        const ramo = await ramoDi(cartella);
        const refsPrima = revisione ? await fotoDeiRef(cartella) : null;
        const { scaduto, fallito } = await commitConGanci(cartella, ['commit', '--cleanup=whitespace', '-F', fileMessaggio], ramo, prima.base?.commit ?? null, refsPrima);
        if (fallito && !revisione) throw fallito;
        let esitoRevisione = revisione ? await controlloDopoIlCommit(cartella, ['.'], revisione, revisore, messaggio) : null;
        if (revisione) {
          const cf = await controlloFinale(cartella, { baseAttesa: baseVista, approvati, alberoVisto, ramo, indicePrima: alberoVisto, refsPrima });
          if (cf.bloccato) return bloccoFinale(cf);
          if (fallito) throw fallito;
          esitoRevisione = conAlbero(esitoRevisione, cf);
        }
        const testa = await revisioneDi(cartella, ramo ?? 'HEAD');
        return { ok: true, commit: testa, stato: await statoInterno(cartella), ...(scaduto ? { gancioScaduto: true } : {}), ...(esitoRevisione ? { revisioneSicurezza: conGancioScaduto(esitoRevisione, scaduto) } : {}) };
      } catch (errore) {
        return rifiuto(errore);
      } finally {
        if (cartellaMessaggio) await rm(cartellaMessaggio, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }).catch(() => {});
      }
    },

    /**
     * ⭐ F6-1 passo 3 — La storia dei commit di HEAD. `inviato` = il commit sta in un ramo remoto che questo repository conosce:
     * da lì non si riscrive (modifica/annulla).
     * ⭐ F6-2 passo 3 (decisione 21 dell'owner, 27/09): il ramo attuale E il suo remoto, per il grafo con «In arrivo» e «In uscita».
     *   Come VS Code: `git log --topo-order` sui due riferimenti (`extensions/git/src/git.ts:1493-1500`) e la base comune
     *   (`historyProvider.ts:458-461`, `getMergeBase`). `--topo-order` garantisce che nessun genitore compaia prima di
     *   tutti i suoi figli: la finestra è chiusa verso l'alto, e la scheda può dire da sola quali commit sono solo del remoto.
     *   La punta del remoto passa per hash, mai per nome, sulla riga di comando. `testa` è HEAD: con il remoto davanti il primo
     *   commit della lista può non essere il nostro.
     */
    /**
     * C-3, cura del 21/10/2026 (revisione del lotto della sera, C3-DATA-01 e C3-SOTTO-03): i commit della CARTELLA della sessione nati da
     *   `dalle` in poi, per il confutatore del /goal.
     * ⛔ La data è quella del COMMITTER (`%cI`, e `--since` di git legge quella), non quella d'autore (`%aI` di `storia`): `commit --date`,
     *   `--amend`, rebase e cherry-pick tengono la data d'autore di prima e il commit di oggi spariva. Resta fuori solo chi imposta di
     *   proposito `GIT_COMMITTER_DATE` (dichiarato: la cura senza date è l'ancora di HEAD all'inizio dell'obiettivo).
     * ⛔ `-- .`: solo i commit che toccano la cartella della sessione (git-log(1), «Paths … commits that modify the given paths»); i
     *   lavori di un'altra cartella dello stesso repository restano fuori. Senza commit nel repository: elenco vuoto, mai un errore.
     * @returns {{ commit: {commit:string, breve:string, data:string, padri:string[], soggetto:string}[], altri: boolean }}
     */
    async commitDellaCartella({ sessionId, dalle, limite = 50 } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const inizio = Date.parse(dalle ?? '');
        if (!Number.isFinite(inizio)) throw new GitServiceError('A start time is required', 'QUERY_INVALID');
        const n = Number.isInteger(limite) && limite > 0 && limite <= 200 ? limite : 50;
        const base = await baseInterna(cartella);
        if (!base) return { commit: [], altri: false };
        const esito = await git(cartella, ['log', `--since=${new Date(inizio).toISOString()}`, `--max-count=${n + 1}`, '--no-color',
          '--format=%H%x1f%h%x1f%cI%x1f%P%x1f%s%x1e', 'HEAD', '--', '.']);
        const record = esito.stdout.split('\x1e').map((r) => r.replace(/^\n/u, '')).filter(Boolean);
        const commit = record.map((r) => {
          const [hash, breve, data, genitori, soggetto] = r.split('\x1f');
          return { commit: hash, breve, data, padri: genitori ? genitori.split(' ') : [], soggetto };
        }).filter((c) => Date.parse(c.data) >= inizio); // `--since` è al secondo: il confine si rilegge qui
        return { commit: commit.slice(0, n), altri: commit.length > n };
      } catch (errore) { return rifiuto(errore); }
    },

    async storia({ sessionId, limite = 50 } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const n = Number.isInteger(limite) && limite > 0 && limite <= 200 ? limite : 50;
        const base = await baseInterna(cartella);
        if (!base) return { commit: [], altri: false };
        const punta = await git(cartella, ['rev-parse', '--verify', '--quiet', '@{u}'], { tollera: true });
        const remoto = punta.codice === 0 && /^[0-9a-f]{40,64}$/u.test(punta.stdout.trim()) ? punta.stdout.trim() : null;
        const nomeRemoto = remoto ? (await git(cartella, ['rev-parse', '--abbrev-ref', '@{u}'], { tollera: true })).stdout.trim() || null : null;
        const comune = remoto ? await git(cartella, ['merge-base', 'HEAD', remoto], { tollera: true }) : null;
        const baseComune = comune?.codice === 0 && /^[0-9a-f]{40,64}$/u.test(comune.stdout.trim()) ? comune.stdout.trim() : null;
        const esito = await git(cartella, ['log', '--topo-order', `--max-count=${n + 1}`, '--no-color', '--format=%H%x1f%h%x1f%an%x1f%aI%x1f%P%x1f%s%x1e', 'HEAD', ...(remoto && remoto !== base.commit ? [remoto] : [])]);
        const record = esito.stdout.split('\x1e').map((r) => r.replace(/^\n/u, '')).filter(Boolean);
        const locali = await nonInviati(cartella, n + 1);
        const commit = record.slice(0, n).map((r) => {
          const [hash, breve, autore, data, genitori, soggetto] = r.split('\x1f');
          const padri = genitori ? genitori.split(' ') : [];
          return { commit: hash, breve, autore, data, genitori: padri.length, padri, soggetto, inviato: !locali.has(hash) };
        });
        // il messaggio INTERO dell'ultimo commit (soggetto e corpo): è quello che la casella rimette quando lo si modifica
        const ultimo = await git(cartella, ['log', '-1', '--no-color', '--format=%B', 'HEAD']);
        return { commit, altri: record.length > n, ultimoMessaggio: ultimo.stdout.replace(/\n+$/u, ''), testa: base.commit, remoto, nomeRemoto, baseComune };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-2 passo 4 (decisione 24) — I FILE CAMBIATI fra due commit: il clic su un commit del grafo (contro il suo primo
     *   genitore) o su «In arrivo»/«In uscita» (dalla base comune alla punta). Come VS Code `diffBetweenWithStats`
     *   (`extensions/git/src/git.ts:1844-1861`: `diff … --diff-filter=ADMR -z`, rinomine riconosciute).
     * ⛔ `--relative`: i percorsi sono quelli della cartella della sessione, come nel resto della scheda (git-diff(1): «exclude
     *   changes outside the directory and show pathnames relative to it»); ciò che cambia FUORI si CONTA (`fuori`), non si tace.
     *   `--no-relative` per il totale, che scavalca anche un `diff.relative` del repository.
     * ⛔ Tetto di 500 file, dichiarato (`altri`).
     */
    async modificheFra({ sessionId, da = null, a } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const { base, punta } = await estremiDelConfronto(cartella, da, a);
        const comune = ['diff', '--no-color', '--no-ext-diff', '-z', '--find-renames', '--diff-filter=ADMR'];
        const dentro = vociNameStatus((await git(cartella, [...comune, '--name-status', '--relative', base, punta])).stdout);
        const tutti = (await git(cartella, [...comune, '--name-only', '--no-relative', base, punta])).stdout.split('\0').filter(Boolean).length;
        return {
          da: base, a: punta, daVuoto: base === ALBERO_VUOTO[punta.length],
          file: dentro.slice(0, TETTO_FILE_CONFRONTO),
          altri: dentro.length > TETTO_FILE_CONFRONTO,
          fuori: Math.max(0, tutti - dentro.length),
        };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⛔ SOLO PER IL CANCELLO DEL PONTE (`remoto/operazioni.mjs`, revisione delle cure 4 del Mobile, D2 e D4): nessuna rotta la espone e non esce mai verso il dispositivo. Dice quali nomi sono
     *   legati da una rinomina, perché un blocco valga per tutti e due. Senza confronto: ciò che è preparato e ciò che è nel lavoro (una voce «da aggiungere» fa vedere una rinomina anche lì, come
     *   `git status`). Con `confronto`: fra i due estremi, gli stessi di `modificheFra`.
     * ⛔ Non è la lettura della scheda, che tiene il suo `-- .`, `--relative` e il tetto di 500: da una sottocartella quelle tolgono proprio il nome che esce dal blocco. Qui niente pathspec,
     *   `--no-relative` (scavalca `diff.relative`) e percorsi della RADICE. Come VS Code (`extensions/git/src/git.ts:1865`, `diff --name-status -z`, con `--find-renames`).
     * ⛔ N1 del Mobile: una rinomina «mezza preparata» (`mv` normale, poi `git add` del solo nome nuovo) non sta né in HEAD↔indice né in indice↔lavoro, ma sta in HEAD↔lavoro: terza lettura, e in un
     *   repository senza commit HEAD non c'è e non è un guasto (`baseInterna`). `riguarda`: chi chiede dice quali radici gli interessano, e per le altre si risparmiano le letture.
     * ⛔ Il riconoscimento si forza: `--find-renames` vince su `status.renames` e `diff.renames` spenti («Turn on rename detection», git-diff(1)), `-l0` su `diff.renameLimit` e
     *   `status.renameLimit` («a value of 0 is treated as unlimited»; letti il 31/10/2026). `status` non ha `-l`: per questo `diff`, che porta anche solo le righe R e tiene lontano il tetto d'uscita.
     */
    async rinomineDelRepository({ sessionId, confronto = null, riguarda = null } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const estremi = confronto ? await estremiDelConfronto(cartella, confronto.da, confronto.a) : null;
        const { radiceRepo } = await collocazione(cartella);
        const comune = ['diff', '--no-color', '--name-status', '-z', '--find-renames', '-l0', '--diff-filter=R', '--no-relative'];
        if (riguarda && !riguarda(radiceRepo)) return { radiceRepo, coppie: [] };
        const conTesta = !estremi && (await git(cartella, ['rev-parse', '--verify', '-q', 'HEAD'], { tollera: true })).codice === 0;
        const letture = await Promise.all((estremi ? [[...comune, estremi.base, estremi.punta]] : [[...comune, '--cached'], comune, ...(conTesta ? [[...comune, 'HEAD']] : [])]).map((argomenti) => git(cartella, argomenti)));
        const uniche = new Map(letture.flatMap((esito) => vociNameStatus(esito.stdout)).map(({ prima, percorso }) => [`${prima}\0${percorso}`, { prima, percorso }]));
        return { radiceRepo, coppie: [...uniche.values()] };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-2 passo 4 — IL DIFF DI UN FILE fra due commit, in sola lettura (niente pezzi da preparare: la storia non si prepara).
     *   Stessi divieti di ogni diff qui (niente textconv né diff esterno) e stesso tetto. Un rinominato porta anche il nome di
     *   PRIMA (`prima`): col solo nome nuovo nel pathspec git lo mostrerebbe come un file aggiunto.
     */
    async diffFra({ sessionId, da = null, a, percorso, prima = null } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const p = normalizzaPercorso(cartella, percorso);
        const vecchio = prima === null || prima === undefined || prima === '' ? null : normalizzaPercorso(cartella, prima);
        const { base, punta } = await estremiDelConfronto(cartella, da, a);
        const esito = await git(cartella, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '-U3', '--find-renames', '--relative', base, punta, '--', ...(vecchio && vecchio !== p ? [vecchio] : []), p]);
        const troncato = Buffer.byteLength(esito.stdout, 'utf8') > TETTO_DIFF_BYTE;
        const testo = troncato ? Buffer.from(esito.stdout, 'utf8').subarray(0, TETTO_DIFF_BYTE).toString('utf8') : esito.stdout;
        return {
          percorso: p, prima: vecchio, da: base, a: punta, daVuoto: base === ALBERO_VUOTO[punta.length], testo, troncato,
          binario: /^Binary files .* differ$/mu.test(testo),
          impronta: createHash('sha256').update(esito.stdout).digest('hex'),
        };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 passo 3 — Modifica l'ultimo commit: il messaggio nuovo, più ciò che è preparato (`commit --amend`).
     * ⛔ Guardie per nome: HEAD non è più quello che la scheda ha visto (`GIT_HEAD_CHANGED`), il commit è già in un ramo remoto
     *   (`GIT_COMMIT_PUSHED`, decisione dell'owner: solo se non ancora inviato), l'area preparata è cambiata o ha file fuori dalla
     *   sessione (le stesse del commit), conflitti aperti.
     * ⛔ D8 (contratto del ponte, revisione 4): senza il campo `messaggio` il commit tiene il suo, com'è (`--no-edit --cleanup=verbatim`). Serve al dispositivo quando il messaggio supera il tetto e
     *   non lo può rimandare. La scheda del PC manda sempre una stringa e mai vuota (`scheda-github.js`, `committa`), quindi niente cambia per lei: una stringa vuota o un altro tipo restano 422.
     */
    async modificaUltimoCommit({ sessionId, messaggio, impronta, commit, salvaComunque = null } = {}) {
      let cartellaMessaggio = null;
      try {
        const cartella = cartellaDi(sessionId);
        const tieneIlSuo = messaggio === undefined;
        if (!tieneIlSuo && (typeof messaggio !== 'string' || messaggio.trim() === '')) throw new GitServiceError('The commit needs a message', 'GIT_MESSAGE_REQUIRED');
        if (!tieneIlSuo && Buffer.byteLength(messaggio, 'utf8') > TETTO_MESSAGGIO_BYTE) throw new GitServiceError('Commit message too long', 'GIT_MESSAGE_REQUIRED');
        const prima = await statoInterno(cartella);
        await ultimoCommitRiscrivibile(cartella, prima.base, commit);
        if (typeof impronta !== 'string' || impronta !== prima.impronta) {
          throw new GitServiceError('What is staged has changed since the tab showed it: look again and try again', 'GIT_STAGED_CHANGED');
        }
        const dove = await collocazione(cartella);
        const area = await areaPreparata(cartella, dove, prima.base);
        if (area.fuori.length > 0) {
          throw new GitServiceError(`There are ${area.fuori.length} staged files outside the session folder: the commit would take them without you having seen them`, 'GIT_STAGED_OUTSIDE');
        }
        if (prima.riepilogo.conflitti > 0) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        /* giro 4 di A2 (N9): anche l'amend passa dalle regole locali, sull'albero che prenderà, contro il genitore del commit */
        const genitore = await revisioneDi(cartella, 'HEAD^');
        const albero = await alberoDellIndice(cartella);
        let impronteAmend = new Set();
        const ap0 = albero ? await controlloDellAlbero(cartella, genitore, albero, tieneIlSuo ? null : messaggio, impronteAmend) : null;
        /* N9: un albero che non si legge non è mai «pulito»: esito non revisionato e regole locali rifatte sul diff dell'indice */
        if (ap0?.letto !== true) impronteAmend = new Set();
        const ap = ap0?.letto === true ? ap0 : await ripiegoLocale(cartella, genitore, tieneIlSuo ? null : messaggio, impronteAmend);
        let esitoAmend = ap.locali.length ? conSegretiDellAlbero(ap.esito ?? null, ap) : ap.esito ?? null;
        let approvati = null;
        if (esitoAmend?.bloccaIlCommit === true) {
          const p = await cancelloDellaPersona(cartella, esitoAmend, `amend\u0000${prima.base?.commit ?? ''}\u0000${albero ?? ''}\u0000${tieneIlSuo ? '' : sha256Testo(messaggio)}`, salvaComunque, impronteAmend);
          if (p.bloccato) return p.bloccato;
          esitoAmend = p.esito;
          approvati = p.approvati;
        }
        const ramo = await ramoDi(cartella);
        const refsPrima = await fotoDeiRef(cartella);
        let fallito = null;
        if (tieneIlSuo) ({ fallito } = await commitConGanci(cartella, ['commit', '--amend', '--no-edit', '--cleanup=verbatim'], ramo, prima.base?.commit ?? null, refsPrima));
        else {
          cartellaMessaggio = await cartellaScratchAttesa('talos-git-msg-');
          const fileMessaggio = join(cartellaMessaggio, 'messaggio.txt');
          await writeFile(fileMessaggio, messaggio, 'utf8');
          ({ fallito } = await commitConGanci(cartella, ['commit', '--amend', '--cleanup=whitespace', '-F', fileMessaggio], ramo, prima.base?.commit ?? null, refsPrima));
        }
        const cf = await controlloFinale(cartella, { baseAttesa: genitore, verso: prima.base?.commit ?? null, approvati, alberoVisto: albero, ramo, indicePrima: albero, refsPrima });
        if (cf?.bloccato) return bloccoFinale(cf);
        if (fallito) throw fallito;
        const testa = await git(cartella, ['rev-parse', 'HEAD']);
        return {
          ok: true, commit: testa.stdout.trim(), stato: await statoInterno(cartella),
          ...(esitoAmend ? { revisioneSicurezza: conAlbero(esitoAmend, cf) } : cf.letto === false && cf.esito ? { revisioneSicurezza: cf.esito } : cf.parziale?.length ? { alberoFinale: { parziale: cf.parziale.slice(0, 50) } } : {}),
        };
      } catch (errore) {
        return rifiuto(errore);
      } finally {
        if (cartellaMessaggio) await rm(cartellaMessaggio, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }).catch(() => {});
      }
    },

    /**
     * Giro 4 di A2: il gettone della persona per «salva comunque». Solo per un commit fermato in questo processo (l'impronta del
     * rifiuto), solo dalla carta dell'interfaccia o della CLI; scade in 2 minuti e vale una volta.
     */
    async gettoneDellaPersona({ sessionId, impronta, origine } = {}) {
      try {
        cartellaDi(sessionId);
        if (!ORIGINI_DELLA_PERSONA.has(origine)) throw new GitServiceError('Only the person can save anyway, from the card', 'GIT_OVERRIDE_REFUSED');
        const voce = typeof impronta === 'string' ? inAttesa.get(impronta) : undefined;
        if (!voce || voce.scade < Date.now()) throw new GitServiceError('Nothing is waiting for this choice: commit again to see the card', 'GIT_OVERRIDE_REFUSED');
        const nonce = randomBytes(16).toString('hex');
        const scade = String(Date.now() + DURATA_GETTONE_MS);
        return { ok: true, gettone: `${impronta}.${nonce}.${scade}.${firmaGettone(impronta, nonce, scade)}` };
      } catch (errore) {
        return rifiuto(errore);
      }
    },

    /**
     * ⭐ F6-1 passo 3 — Annulla l'ultimo commit, come VS Code (`commands.ts:2780-2806`): le sue modifiche tornano PREPARATE
     * (`reset --soft`), e il suo messaggio torna a chi lo chiede per rimetterlo nella casella. Sul primo commit del repository
     * non c'è un genitore: si toglie il riferimento (`update-ref -d HEAD`) e l'indice resta com'è, cioè tutto preparato.
     * ⛔ Un commit di unione non si annulla da qui (`GIT_MERGE_COMMIT`): due genitori, e «tornare indietro» ha due significati.
     */
    async annullaUltimoCommit({ sessionId, commit } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const prima = await statoInterno(cartella);
        if (prima.riepilogo.conflitti > 0) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        const genitori = await ultimoCommitRiscrivibile(cartella, prima.base, commit);
        if (genitori > 1) throw new GitServiceError('The last commit is a merge: it cannot be undone from here', 'GIT_MERGE_COMMIT');
        // ⛔ Da una sottocartella, un commit che tocca file FUORI dalla sessione non si annulla da qui: le sue modifiche
        //   tornerebbero preparate in un posto che la scheda non mostra (è la stessa regola del commit, al contrario).
        const dove = await collocazione(cartella);
        if (dove.prefisso !== '') {
          const nomi = await git(cartella, ['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', '--root', '--no-renames', commit]);
          const fuori = nomi.stdout.split('\0').filter((p) => p && !p.startsWith(dove.prefisso));
          if (fuori.length > 0) throw new GitServiceError(`The last commit touches ${fuori.length} files outside the session folder: it cannot be undone from here`, 'GIT_COMMIT_OUTSIDE');
        }
        const corpo = await git(cartella, ['log', '-1', '--no-color', '--format=%B', commit]);
        if (genitori === 0) await git(cartella, ['update-ref', '-d', 'HEAD', commit], { timeoutMs: timeoutScritturaMs });
        else await git(cartella, ['reset', '-q', '--soft', `${commit}~1`], { timeoutMs: timeoutScritturaMs });
        return { ok: true, messaggio: corpo.stdout.replace(/\n+$/u, ''), stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** ⭐ F6-1 passo 3 — I rami locali, con quello corrente e il suo ramo di riferimento (se c'è). */
    async rami({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return { rami: await ramiConPrincipale(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 passo 3 — Passa a un ramo che esiste. `--no-guess`: un nome che esiste solo su un ramo remoto non crea di nascosto
     * un ramo locale che lo segue (quella è F6-2). Modifiche che il cambio sovrascriverebbe: git rifiuta, e si dice per nome.
     */
    async cambiaRamo({ sessionId, ramo } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const nome = await nomeRamoValido(cartella, ramo);
        const esistenti = await ramiInterni(cartella);
        if (!esistenti.some((r) => r.nome === nome)) throw new GitServiceError(`The branch “${nome}” does not exist`, 'GIT_BRANCH_NOT_FOUND');
        const esito = await git(cartella, ['switch', '--no-guess', nome], { timeoutMs: timeoutScritturaMs, tollera: true });
        if (esito.codice !== 0) throw erroreDelCambio(esito);
        return { ok: true, ramo: nome, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ 28/09/2026 (owner: «un pulsante come fa esattamente VS Code, inizializza repository anche se non hai effettuato
     * accesso a GitHub») — `git init` nella cartella della sessione. Solo locale: nessun remoto, nessuna rete, nessun account.
     * Come VS Code (`extensions/git/src/commands.ts:1113-1188`, commit del clone 23/09): il pulsante della vista vuota
     * inizializza la cartella aperta senza chiedere quale (`skipFolderPrompt`), col ramo `main` (`git.defaultBranchName`,
     * `git.ts:426-434` → `init -b`), e chiede conferma SOLO se la cartella è la home dell'utente o una che la contiene
     * (`commands.ts:1159-1166`).
     * ⛔ Due differenze, dette: il ramo iniziale lo sceglie PRIMA la configurazione di chi usa l'app (`init.defaultBranch`), e
     *   `main` vale solo se non ne ha una — VS Code la scavalca col suo default. E si passa come `-c init.defaultBranch=main`,
     *   non come `-b`: un git più vecchio della 2.28 ignora la chiave e resta su `master` invece di fallire (VS Code lo evita
     *   confrontando la versione).
     * ⛔ Una cartella che è GIÀ in un repository (anche come sottocartella di un altro) si rifiuta: un `git init` lì
     *   creerebbe un repository annidato dentro quello di qualcun altro, che la scheda poi mostrerebbe al posto del vero.
     */
    async inizializza({ sessionId, conferma = false } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        /* `--git-dir` e non `--show-toplevel`: risponde anche dentro un repository bare e dentro `.git`, dove l'altro fallisce.
           ⛔ Si procede SOLO se git dice «not a git repository»: qualunque altro rifiuto (una cartella di un altro utente, «dubious
           ownership») vuol dire che git non ha potuto guardare, e un `init` lì reinizializzerebbe un repository che c'è. */
        const dentro = await git(cartella, ['rev-parse', '--git-dir'], { tollera: true });
        if (dentro.codice === 0 || esisteFn(join(cartella, '.git'))) throw new GitServiceError('This folder is already in a git repository', 'GIT_ALREADY_A_REPOSITORY');
        if (dentro.avvioFallito) throw new GitServiceError('git is not installed or not reachable', 'GIT_COMMAND_FAILED');
        if (dentro.scaduto) throw new GitServiceError('git did not respond within the maximum time', 'GIT_TIMEOUT');
        if (!/not a git repository/iu.test(String(dentro.stderr || ''))) {
          throw new GitServiceError(String(dentro.stderr || '').trim() || 'git could not look at this folder', 'GIT_COMMAND_FAILED');
        }
        const casa = resolve(cartellaUtenteFn());
        const versoCasa = relative(cartella, casa);
        const contieneCasa = versoCasa === '' || (!versoCasa.startsWith('..') && !isAbsolute(versoCasa));
        if (contieneCasa && conferma !== true) {
          throw new GitServiceError(`A git repository would be created in “${cartella}”, which contains your user folder`, 'GIT_INIT_NEEDS_CONFIRM');
        }
        const configurato = await git(cartella, ['config', '--get', 'init.defaultBranch'], { tollera: true });
        const ramoIniziale = configurato.codice === 0 && configurato.stdout.trim() !== '' ? [] : ['-c', 'init.defaultBranch=main'];
        await git(cartella, [...ramoIniziale, 'init', '-q'], { timeoutMs: timeoutScritturaMs });
        const { ramo } = await ramoInterno(cartella);
        return { ok: true, ramo, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** ⭐ F6-1 passo 3 — Crea un ramo da HEAD e ci passa (`switch -c`): le modifiche non committate vengono con lui. */
    async creaRamo({ sessionId, ramo } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const nome = await nomeRamoValido(cartella, ramo);
        const esistenti = await ramiInterni(cartella);
        if (esistenti.some((r) => r.nome === nome)) throw new GitServiceError(`The branch “${nome}” already exists`, 'GIT_BRANCH_EXISTS');
        const esito = await git(cartella, ['switch', '-c', nome], { timeoutMs: timeoutScritturaMs, tollera: true });
        if (esito.codice !== 0) throw erroreDelCambio(esito);
        return { ok: true, ramo: nome, stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** ⭐ F6-1 passo 3 — Rinomina un ramo locale (`branch -m`). */
    async rinominaRamo({ sessionId, da, a } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const vecchio = await nomeRamoValido(cartella, da);
        const nuovo = await nomeRamoValido(cartella, a);
        const esistenti = await ramiInterni(cartella);
        if (!esistenti.some((r) => r.nome === vecchio)) throw new GitServiceError(`The branch “${vecchio}” does not exist`, 'GIT_BRANCH_NOT_FOUND');
        if (esistenti.some((r) => r.nome === nuovo)) throw new GitServiceError(`The branch “${nuovo}” already exists`, 'GIT_BRANCH_EXISTS');
        await git(cartella, ['branch', '-m', vecchio, nuovo], { timeoutMs: timeoutScritturaMs });
        return { ok: true, rami: await ramiConPrincipale(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 passo 3 — Elimina un ramo locale. ⛔ Mai quello corrente; un ramo con commit non uniti si elimina SOLO con `forza`
     * esplicita, dopo che la scheda l'ha chiesto (VS Code `commands.ts:3330-3345`; decisione dell'owner: «mai un non-unito senza
     * avviso»). Senza `forza` si chiede a git se il ramo è unito PRIMA di eliminarlo, con la stessa regola di `git branch -d`
     * («fully merged in its upstream branch, or in HEAD if no upstream was set», git-branch(1)): `merge-base --is-ancestor`.
     * ⛔ Non si legge il messaggio di git: `LANG`/`LC_ALL` passano a git, e con un git in italiano «not fully merged» non c'è —
     *   la scheda smetterebbe di offrire «Elimina lo stesso». Il messaggio inglese resta solo come seconda rete.
     */
    async eliminaRamo({ sessionId, ramo, forza = false } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const nome = await nomeRamoValido(cartella, ramo);
        const esistenti = await ramiInterni(cartella);
        const trovato = esistenti.find((r) => r.nome === nome);
        if (!trovato) throw new GitServiceError(`The branch “${nome}” does not exist`, 'GIT_BRANCH_NOT_FOUND');
        if (trovato.corrente) throw new GitServiceError('The current branch cannot be deleted: switch to another one first', 'GIT_BRANCH_CURRENT');
        if (forza !== true) {
          const monte = await git(cartella, ['rev-parse', '--verify', '-q', `refs/heads/${nome}@{upstream}`], { tollera: true });
          const verso = monte.codice === 0 && monte.stdout.trim() !== '' ? monte.stdout.trim() : 'HEAD';
          const unito = await git(cartella, ['merge-base', '--is-ancestor', `refs/heads/${nome}`, verso], { tollera: true });
          if (unito.codice === 1) throw new GitServiceError(`The branch “${nome}” has commits that are in no other branch`, 'GIT_BRANCH_NOT_MERGED');
          if (unito.codice !== 0) throw new GitServiceError(String(unito.stderr || '').trim() || 'git cannot tell whether the branch is merged', 'GIT_COMMAND_FAILED');
        }
        const esito = await git(cartella, ['branch', forza === true ? '-D' : '-d', nome], { timeoutMs: timeoutScritturaMs, tollera: true });
        if (esito.codice !== 0) {
          if (/not fully merged/iu.test(esito.stderr)) throw new GitServiceError(`The branch “${nome}” has commits that are in no other branch`, 'GIT_BRANCH_NOT_MERGED');
          throw new GitServiceError(String(esito.stderr || '').trim() || 'git did not delete the branch', 'GIT_COMMAND_FAILED');
        }
        return { ok: true, rami: await ramiConPrincipale(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 passo 3 — Mette da parte le modifiche della cartella della sessione (`git stash -m … -- .`).
     * ⛔ Senza la parola del sottocomando: «For quickly making a snapshot, you can omit push… pathspec elements are only allowed
     *   after a double hyphen» (git-stash(1) 2.55.0). `-- .` limita lo stash alla cartella della sessione: da una sottocartella,
     *   senza, finirebbero messe da parte anche le modifiche di chi lavora nel resto del repository.
     */
    async accantona({ sessionId, messaggio = '', conNuovi = false } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const testo = typeof messaggio === 'string' ? messaggio.replace(/\s+/gu, ' ').trim().slice(0, 200) : '';
        const prima = await statoInterno(cartella);
        if (prima.riepilogo.conflitti > 0) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        /* ⛔ «C'è qualcosa da mettere da parte?» si legge dallo STATO della sessione, non dal messaggio di git: senza modifiche
             git esce 0 con «No local changes to save» e, in una cartella senza file tracciati, 1 con «pathspec … did not match»
             (misurato su git 2.55) — ma con un git in italiano quelle frasi non ci sono. E dopo si controlla che in cima alla
             pila ci sia davvero una voce nuova. */
        const daMettere = prima.voci.filter((v) => v.tipo !== 'ignorato' && (v.tipo === 'nonTracciato' ? conNuovi === true : (v.staged || v.nonStaged)));
        if (daMettere.length === 0) throw new GitServiceError('There are no changes to stash', 'GIT_NOTHING_TO_STASH');
        const cima = async () => (await git(cartella, ['rev-parse', '-q', '--verify', 'refs/stash'], { tollera: true })).stdout.trim();
        const cimaPrima = await cima();
        const esito = await git(cartella, ['stash', ...(testo ? ['-m', testo] : []), ...(conNuovi === true ? ['-u'] : []), '--', '.'], { timeoutMs: timeoutScritturaMs, tollera: true, percorsiCostanti: true });
        const nuova = (await cima()) !== cimaPrima;
        if (!nuova && (esito.codice === 0 || /No local changes to save|did not match any file/iu.test(`${esito.stdout}${esito.stderr}`))) {
          throw new GitServiceError('There are no changes to stash', 'GIT_NOTHING_TO_STASH');
        }
        if (esito.codice !== 0 || !nuova) throw new GitServiceError(String(esito.stderr || '').trim() || 'git did not stash the changes', 'GIT_COMMAND_FAILED');
        return { ok: true, accantonati: await accantonatiInterni(cartella), stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** ⭐ F6-1 passo 3 — Ciò che è stato messo da parte in questo repository. */
    async accantonati({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return { accantonati: await accantonatiInterni(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-1 passo 3 — Riprende (applica e toglie) o scarta una voce messa da parte. La scheda manda l'indice E l'hash che ha
     * visto: lo stash è una pila, e un indice da solo cambia significato appena qualcuno ne aggiunge una (`GIT_STASH_CHANGED`).
     * ⛔ Una voce che tocca file fuori dalla cartella della sessione non si riprende da qui (`GIT_STASH_OUTSIDE`).
     */
    async riprendiAccantonato({ sessionId, indice, commit } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const rif = await voceAccantonata(cartella, indice, commit);
        const dove = await collocazione(cartella);
        /* D3 del Mobile: senza `-z` git mette fra virgolette un nome accentato, e da `città` nessun file stava più «dentro» */
        const nomi = await git(cartella, ['stash', 'show', '--name-only', '-z', '--include-untracked', '--no-color', rif]);
        const fuori = dove.prefisso === '' ? [] : nomi.stdout.split('\0').filter((p) => p && !p.startsWith(dove.prefisso));
        if (fuori.length > 0) throw new GitServiceError(`This entry touches ${fuori.length} files outside the session folder`, 'GIT_STASH_OUTSIDE');
        const esito = await git(cartella, ['stash', 'pop', rif], { timeoutMs: timeoutScritturaMs, tollera: true });
        if (esito.codice !== 0) {
          // il conflitto si legge dallo stato (file non uniti), non dal messaggio di git, che può essere in un'altra lingua
          const dopo = await statoInterno(cartella).catch(() => null);
          if ((dopo?.riepilogo?.conflitti ?? 0) > 0 || /CONFLICT/u.test(`${esito.stdout}${esito.stderr}`)) throw new GitServiceError('Restoring created conflicts: the entry stays stashed', 'GIT_STASH_CONFLICT');
          throw new GitServiceError(String(esito.stderr || '').trim() || 'git did not restore the entry', 'GIT_COMMAND_FAILED');
        }
        return { ok: true, accantonati: await accantonatiInterni(cartella), stato: await statoInterno(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    async scartaAccantonato({ sessionId, indice, commit } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const rif = await voceAccantonata(cartella, indice, commit);
        await git(cartella, ['stash', 'drop', '-q', rif], { timeoutMs: timeoutScritturaMs });
        return { ok: true, accantonati: await accantonatiInterni(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /* ═══════════ F6-2 (27/09/2026) — il remoto: le regole stanno in testa al file ═══════════ */

    /** I remoti del repository (nome e indirizzo di recupero), sola lettura. */
    async remoti({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return { remoti: await remotiInterni(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** Lo stato di sincronizzazione del ramo corrente: riferimento, avanti/indietro, ultimo recupero, remoto per l'invio. */
    async sincronizzazione({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        return await sincronizzazioneInterna(cartella);
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Recupera (fetch) dal remoto: quello del riferimento, o quello chiesto, o l'unico; con più remoti e nessun riferimento, tutti.
     * Solo col clic (owner, punto 18); si può fermare con `fermaRecupero` (punto 23); un recupero già in corso sulla stessa
     * cartella non se ne affianca un altro.
     */
    async recupera({ sessionId, remoto = null } = {}) {
      let cartella = null;
      const inizio = Date.now();
      try {
        cartella = cartellaDi(sessionId);
        const sinc = await sincronizzazioneInterna(cartella);
        if (sinc.remoti.length === 0) throw new GitServiceError('This repository has no remote', 'GIT_NO_REMOTE');
        if (recuperiInCorso.has(cartella)) throw new GitServiceError('A fetch is already running', 'GIT_FETCH_RUNNING');
        const nome = remoto == null ? (sinc.riferimento?.remoto ?? sinc.remotoPerInvio ?? null) : remotoConosciuto(remoto, sinc.remoti);
        const controllo = new AbortController();
        recuperiInCorso.set(cartella, controllo);
        try {
          await git(cartella, nome ? ['fetch', '--', nome] : ['fetch', '--all'], { rete: true, segnale: controllo.signal });
        } catch (errore) {
          if (errore?.code === 'GIT_ABORTED' || errore?.code === 'GIT_TIMEOUT') await ripulisciLock(cartella, inizio);
          throw errore;
        } finally {
          recuperiInCorso.delete(cartella);
        }
        return { ok: true, remoto: nome ?? 'tutti', sincronizzazione: await sincronizzazioneInterna(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /** Ferma il recupero in corso di questa sessione, se c'è. `fermato:false` quando non c'era niente da fermare. */
    async fermaRecupero({ sessionId } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const controllo = recuperiInCorso.get(cartella);
        if (!controllo) return { ok: true, fermato: false };
        controllo.abort();
        return { ok: true, fermato: true };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Scarica (pull) dal riferimento del ramo corrente, come GitHub Desktop: `--ff` se `pull.ff` tace; `pull.rebase` vale sempre.
     * ⛔ Prima di lanciarlo si guarda cosa il download SOVRASCRIVEREBBE — i file modificati qui che i commit in arrivo toccano —
     *   e si rifiuta per nome (`GIT_WORKTREE_DIRTY`): niente `--autostash` (punto 20), la scheda offre di metterli da parte.
     * ⛔ `--no-edit`: senza un terminale, l'editor del messaggio di unione resterebbe appeso fino al tempo massimo.
     * I conflitti non sono un errore: sono lo stato che torna (`conflitti > 0`), e la scheda li mostra nel gruppo Conflitti.
     */
    async scarica({ sessionId } = {}) {
      const inizio = Date.now();
      try {
        const cartella = cartellaDi(sessionId);
        const prima = await statoInterno(cartella);
        if (prima.riepilogo.conflitti > 0) throw new GitServiceError('Conflicts must be resolved first', 'GIT_CONFLICTS');
        const sinc = await sincronizzazioneInterna(cartella);
        if (!sinc.ramo) throw new GitServiceError('No branch: HEAD is detached', 'GIT_DETACHED');
        if (!sinc.riferimento) throw new GitServiceError(`The branch “${sinc.ramo}” does not track any remote branch: publish it first`, 'GIT_NO_UPSTREAM');
        if (sinc.riferimentoSparito) throw new GitServiceError(`The remote branch “${sinc.riferimento.corto}” no longer exists`, 'GIT_UPSTREAM_GONE');
        const toccati = await git(cartella, ['diff', '--name-only', '-z', '--no-renames', 'HEAD...@{u}'], { tollera: true });
        const inArrivo = new Set(toccati.codice === 0 ? toccati.stdout.split('\0').filter(Boolean) : []);
        const bloccanti = prima.voci.filter((v) => inArrivo.has(v.percorsoRepo)).map((v) => v.percorso);
        if (bloccanti.length > 0) {
          throw new GitServiceError(`Pulling would overwrite ${bloccanti.length} files with uncommitted changes: ${bloccanti.join(', ')}. Stash or commit them, then try again`, 'GIT_WORKTREE_DIRTY');
        }
        /* GitHub Desktop `getDefaultPullDivergentBranchArguments` (`pull.ts:115-135`): se `pull.ff` tace si passa `--ff` (avanti
           veloce, altrimenti unione); `pull.rebase` del progetto vale sempre, git lo legge da sé. */
        const ff = await configDi(cartella, 'pull.ff');
        const argomenti = ['pull', '--no-edit', ...(ff === null ? ['--ff'] : []), '--', sinc.riferimento.remoto];
        let esito;
        try {
          esito = await git(cartella, argomenti, { rete: true, tollera: true });
        } catch (errore) {
          if (errore?.code === 'GIT_TIMEOUT') await ripulisciLock(cartella, inizio);
          throw errore;
        }
        const dopo = await statoInterno(cartella);
        if (esito.codice !== 0 && dopo.riepilogo.conflitti === 0) {
          throw new GitServiceError(String(esito.stderr || '').trim() || 'git pull failed', 'GIT_PULL_FAILED');
        }
        return {
          ok: esito.codice === 0,
          conflitti: dopo.riepilogo.conflitti,
          commitPrima: prima.base?.commit ?? null,
          commitDopo: dopo.base?.commit ?? null,
          stato: dopo,
          sincronizzazione: await sincronizzazioneInterna(cartella),
        };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * Invia (push) il ramo corrente. Con un riferimento: a quel remoto, `ramo:ramoRemoto`, e MAI se il ramo è indietro (`GIT_BEHIND`:
     * prima si scarica — un push forzato qui non esiste). Senza: si PUBBLICA (`--set-upstream`) sul remoto scelto nella conferma
     * (punto 22), che deve essere uno dei remoti del repository. L'esito lo dicono i flag di `--porcelain`, non l'inglese.
     * ⛔ Il remoto che arriva dalla scheda deve coincidere con quello che si userà: la conferma ha detto un nome, e si va lì.
     */
    async invia({ sessionId, remoto = null, visto = null } = {}) {
      const inizio = Date.now();
      try {
        const cartella = cartellaDi(sessionId);
        const sinc = await sincronizzazioneInterna(cartella);
        if (!sinc.ramo) throw new GitServiceError('No branch: HEAD is detached', 'GIT_DETACHED');
        if (!(await baseInterna(cartella))) throw new GitServiceError('There is no commit yet', 'GIT_NOTHING_TO_COMMIT');
        if (sinc.remoti.length === 0) throw new GitServiceError('This repository has no remote', 'GIT_NO_REMOTE');
        const tracciato = sinc.riferimento && !sinc.riferimentoSparito;
        let nome; let refspec; let pubblica = false;
        if (tracciato) {
          nome = sinc.riferimento.remoto;
          refspec = `${sinc.ramo}:${sinc.riferimento.ramo}`;
          if (remoto != null && remoto !== nome) throw new GitServiceError(`The branch “${sinc.ramo}” tracks “${sinc.riferimento.corto}”: push to “${nome}”`, 'GIT_REMOTE_MISMATCH');
        } else {
          pubblica = true;
          nome = remoto == null ? sinc.remotoPerInvio : remotoConosciuto(remoto, sinc.remoti);
          if (!nome) throw new GitServiceError('Choose the remote to publish the branch to', 'GIT_REMOTE_REQUIRED');
          refspec = sinc.ramo;
        }
        /*
         * Punto 4 del Mobile: la carta del dispositivo ha mostrato ramo, remoto, indirizzo, destinazione e commit. Si confrontano QUI, nell'operazione che invia: letti dal ponte
         *   restava la finestra, e con `remote set-url --push` o un altro tracciamento il commit andava dove nessuno aveva visto. Non è un errore del servizio: il ponte lo dice al dispositivo.
         * ⛔ E parte il commit mostrato, per hash: un commit nato dopo il confronto non parte.
         */
        const destinazione = tracciato ? sinc.riferimento.ramo : sinc.ramo;
        /* A2 giro 13 pezzo 3 (B2): gli indirizzi a cui git invia DAVVERO, chiesti a git; se non li sa dire, l'invio non parte */
        const indirizzi = await indirizziDInvioVeri(cartella, nome);
        /* A2 giro 19 (D2g, D2h): `<nome>::` (ext::, fd::, ogni aiutante di trasporto) lancia un programma: rifiutato qui, sugli
           indirizzi GIA riscritti da insteadOf/pushInsteadOf (`git remote get-url --push`), prima di ogni contatto col remoto */
        if (indirizzi?.some((u) => /^[A-Za-z][A-Za-z0-9+.-]*::/u.test(u))) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'protocollo-comando', reason: 'push-transport-helper', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: the push address of this remote starts a program (a <name>:: transport such as ext::), which TALOS does not push through, so nothing left. Use an ssh or https address, or push from a terminal.',
          };
        }
        if (!indirizzi) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'indirizzo-ignoto', reason: 'push-address-unknown', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: git could not say which address this remote pushes to, so nothing left. Check the remote settings.',
          };
        }
        /* A2 giro 18 (cura 3): gitProxy vale solo per git:// e non si puo fissare (vince il primo valore dei file): niente invio git://.
           Giro 21 (R3): qui, prima del controllo ls-remote, che col gitProxy faceva gia partire il programma. */
        if (indirizzi.some((u) => /^git:\/\//iu.test(u))) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'protocollo-git', reason: 'push-git-protocol', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: TALOS does not push to git:// addresses (no encryption, and their proxy setting cannot be pinned), so nothing left. Use an ssh or https address, or push from a terminal.',
          };
        }
        /* giro 22 (A1, B2): solo ssh://, https://, http://, file:// in minuscolo, scp o cartella, prima di ogni contatto col remoto */
        const schemi = indirizzi.map(schemaDiIndirizzo);
        if (schemi.includes('maiuscolo')) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'schema-maiuscolo', reason: 'push-scheme-uppercase', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: the push address of this remote writes its scheme in capital letters (such as HTTPS:// or SSH://). Git only knows lowercase schemes, so nothing left. Write the scheme in lowercase (https://, ssh://, http:// or file://).',
          };
        }
        if (schemi.includes('ignoto')) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'schema-ignoto', reason: 'push-scheme-unknown', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: TALOS pushes only to ssh://, https://, http://, file://, user@host:path or a local folder. This push address uses another scheme, which makes git start a helper program (such as codecommit://), so nothing left. Use an ssh or https address, or push from a terminal.',
          };
        }
        /* A2 giro 17 (X1): i programmi d'invio del deposito letti adesso, e la frase se non sono quelli confermati */
        const programmi = await programmiDInvioConValori(cartella, nome);
        /* A2 giro 20: `remote.<n>.vcs` (in ogni ambito) fa lanciare a git l'aiutante git-remote-<vcs> anche con un indirizzo
           normale, e non si puo fissare (un valore vuoto romperebbe ogni push): rifiutato qui, prima di ogni contatto col remoto */
        /* giro 21 (R1): anche `remote.<indirizzo d'invio>.vcs`, che il controllo `ls-remote -- <indirizzo>` userebbe */
        if (programmi?.effettive.some(([, k]) => k === `remote.${nome}.vcs` || indirizzi.some((u) => k === `remote.${u}.vcs`))) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'protocollo-comando', reason: 'push-transport-helper', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: this remote names a transport helper program (remote.<name>.vcs), which TALOS does not push through, so nothing left. Remove that setting, or push from a terminal.',
          };
        }
        /* giro 22 (M2) e giro 23 (M1, M2): un proxy, la verifica TLS spenta o un'altra chiave http del deposito portano il token https
           fuori: niente invio. sslVerify lo legge git stesso (--type=bool): 0x0, 00, -0 e ogni valore che git legge falso o non sa leggere. */
        const httpDelDeposito = (programmi?.effettive ?? []).filter(([a]) => a === 'local' || a === 'worktree');
        const mostra = (k) => k.replace(/[^\x20-\x7e]/gu, '?').slice(0, 120);
        const sslSpenta = await sslVerifySpentaNelDeposito(cartella, httpDelDeposito);
        if (sslSpenta) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'http-non-verificato', reason: 'push-http-ssl-off', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: sslSpenta.globale
              ? 'Not sent: git cannot read http.sslVerify in your global (or system) git settings, so TALOS cannot tell whether the TLS check is on. Nothing left. Fix that value in your global settings (for example git config --global http.sslVerify true), or push from a terminal.'
              : `Not sent: this repository turns off the TLS check with http.sslVerify (${mostra(sslSpenta.chiave)} is false, or git cannot read it, in its own settings), so your token could reach someone else. Nothing left. Remove that setting from the repository, or push from a terminal.`,
          };
        }
        const chiaveHttp = httpDelDeposito.map(([, k]) => k).find((k) => /^remote\..+\.(proxy|proxyauthmethod)$/u.test(k)
          || (/^http\./u.test(k) && !/^http\.(.+\.)?(postbuffer|lowspeedlimit|lowspeedtime|sslverify)$/u.test(k)));
        if (chiaveHttp && /\.(proxy|proxyauthmethod)$/u.test(chiaveHttp)) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'http-proxy', reason: 'push-http-proxy', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: `Not sent: this repository sets its own proxy (${mostra(chiaveHttp)}), which would see your token, so nothing left. Remove it from the repository settings (a proxy in your global settings is fine), or push from a terminal.`,
          };
        }
        if (chiaveHttp) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'http-impostazione', reason: 'push-http-setting', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: `Not sent: this repository sets ${mostra(chiaveHttp)} in its own settings. Repository http settings can change where your token goes or who reads it, so TALOS allows only http.postBuffer, http.lowSpeedLimit and http.lowSpeedTime there. Nothing left. Move it to your global settings, or push from a terminal.\nTo keep it: git config --global ${mostra(chiaveHttp)} <value>, then remove it from the repository settings.`,
          };
        }
        const programmaNonConfermato = () => ({
          ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'programma-non-confermato', reason: 'push-program-not-confirmed', remoto: nome, ramo: sinc.ramo,
          erroreAvvio: 'Not sent: this repository sets its own push program (receivepack, sshCommand, gitProxy, a credential helper, a signing program, askPass or a config hook) that the confirmation card did not confirm, or it changed after the card, so nothing left. Open the card again on this computer, or push from a terminal.',
        });
        let daInviare = null;
        if (visto) {
          const adesso = { ramo: sinc.ramo, remoto: nome, urlInvio: indirizziPerIlDispositivo(indirizzi), destinazione, commit: (await baseInterna(cartella))?.commit ?? null };
          if (Object.keys(adesso).some((k) => adesso[k] !== visto[k])) return { ok: false, cambiato: adesso };
          /* A2 giro 17 (X1): il programma d'invio del deposito (chiavi e valori) e quello della carta. Una carta che non lo lega (il
             telefono) passa solo se il deposito non ne ha: altrimenti si ferma, con la frase, perche quel programma non e stato confermato. */
          if (!programmi || programmi.impronta !== (visto.programma ?? null)) {
            if (programmi && visto.programma !== undefined) return { ok: false, cambiato: { ...adesso, programma: programmi.impronta } };
            return programmaNonConfermato();
          }
          daInviare = adesso.commit;
        }
        if (tracciato) {
          if (sinc.indietro > 0) throw new GitServiceError(`The remote branch has ${sinc.indietro} commits that are not here: pull first`, 'GIT_BEHIND');
          if (sinc.avanti === 0) return { ok: true, nienteDaInviare: true, remoto: nome, ramo: sinc.ramo, sincronizzazione: sinc };
        }
        /* A2 giro 12 (I1): si legge lo SHA della punta UNA volta, si leggono i suoi commit che il remoto non ha, e parte QUELLO SHA
           (refspec per hash): un processo che rimette il ramo su un commit col segreto dopo il controllo non cambia cosa parte.
           Niente tag al seguito (`--no-follow-tags`): parte solo il commit letto. */
        daInviare = daInviare ?? (await revisioneDi(cartella, `refs/heads/${sinc.ramo}`));
        if (!daInviare || !HASH_INTERO.test(daInviare)) throw new GitServiceError('There is no commit yet', 'GIT_NOTHING_TO_COMMIT');
        /* A2 giro 14 (C3): senza il `visto` della carta (indirizzo, ramo, destinazione, commit) niente parte: computer e telefono
           lo mandano, e il confronto qui sopra lo lega a cio che git fa adesso. Giro 22 (M1): qui, PRIMA del controllo ls-remote:
           senza carta nessuna chiamata di rete, quindi nessun programma del deposito non confermato. */
        if (!visto) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'non-confermato', reason: 'push-not-confirmed', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: the push did not say what the confirmation card showed (address, branch, commit), so nothing left. Open the card again.',
          };
        }
        /* giro 21 (R2): le chiavi fissate del push, le stesse anche per il controllo ls-remote */
        const http = await httpEffettivo(cartella, indirizzi, nome, programmi?.effettive ?? []);
        if (!http) return programmaNonConfermato();
        /* giro 24 (B2): un = nel nome o in un indirizzo http(s) non si puo mettere in una chiave -c: frase propria */
        if (http.indirizzi.length && (String(nome).includes('=') || http.indirizzi.some((v) => v.indirizzo.includes('=')))) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'remoto-con-uguale', reason: 'push-remote-equals', remoto: nome, ramo: sinc.ramo,
            erroreAvvio: 'Not sent: the remote name or address contains =, so TALOS cannot pin its network settings safely. Nothing left. Rename the remote or use an address without =, or push from a terminal.',
          };
        }
        /* giro 27 (MEDIO 1): l'impronta della configurazione (ogni ambito tranne la riga di comando) che la guardia ricalcola
           dentro il push; riletta subito prima del push: se e cambiata, niente invio. Lettura locale, nessuna rete
           (l'ambiente del push non tocca la configurazione: GIT_ALLOW_PROTOCOL, TALOS_INVIO_*, GIT_TERMINAL_PROMPT). */
        const improntaOra = async () => { const r = await git(cartella, ['config', '--list', '--show-scope', '-z'], { tollera: true }); return r.codice === 0 ? improntaDiConfig(r.stdout ?? '') : null; };
        const letto = await elencoENomi(git, cartella); if (!letto) return programmaNonConfermato(); // `nomi`: gli utenti scritti dal deposito, senza include, sotto la stessa impronta
        const impronte = improntaDiConfig(letto.testo); const { nomi } = letto;
        const chiaviFisse = chiaviDiRete(programmi?.effettive, indirizzi, http, impronte, nomi); if (!chiaviFisse) return programmaNonConfermato();
        /* 0.2.9: il controllo http(s) gira fuori dal deposito, con l'utente e useHttpPath che git usa nel deposito, letti sotto la stessa impronta */
        const accesso = http?.indirizzi?.length ? await accessoEffettivo(git, cartella, indirizzi) : []; if (accesso.length && (await improntaOra())?.[0] !== impronte[0]) return programmaNonConfermato();
        const chiaviFuori = http?.indirizzi?.length ? chiaviDiRete(programmi?.effettive, indirizzi, http, await improntaFuoriDalDeposito(git, improntaDiConfig), nomi)?.reduce((c, x) => [...c, x], accesso) : chiaviFisse; // accesso prima: vince il useHttpPath fissato
        /* giro 20: si rilegge l'impronta della carta E i valori di ogni ambito della tabella (anche globale): un remote.<n>.vcs o un
           programma messo altrove durante il push non torna mai ok. Giro 24 (M1, B1): anche subito PRIMA del controllo (i valori fissati
           sono quelli letti all'inizio) e subito DOPO (una chiave http senza valore non si fissa: se compare, niente invio) */
        const stessoProgramma = async () => { const ora = await programmiDInvioConValori(cartella, nome); return !!ora && ora.impronta === programmi.impronta && ora.tutte === programmi.tutte; };
        if (!(await stessoProgramma())) return programmaNonConfermato();
        const controllo = await segretiPrimaDellInvio(cartella, daInviare, indirizzi, chiaviFisse, chiaviFuori, { GIT_ALLOW_PROTOCOL: protocolliConsentiti(indirizzi), LC_ALL: 'C' }); // LC_ALL: le frasi di git si leggono
        if (!(await stessoProgramma())) return programmaNonConfermato(); if (controllo.fermo) return rifiutoDelControllo(controllo.fermo, nome, sinc.ramo);
        if (controllo.irraggiungibili?.length) {
          const quanti = controllo.irraggiungibili.length;
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'remoto-irraggiungibile', reason: 'remote-unreachable', params: { quanti, totale: indirizzi.length },
            remoto: nome, ramo: sinc.ramo,
            erroreAvvio: `Not sent: TALOS could not reach ${quanti} of the ${indirizzi.length} push addresses of this remote to check what it already has, so nothing left. Check the connection or the remote settings.${indirizzi.some((u) => protocolloDi(u) === 'http') ? ' An http:// address that redirects to https:// is not followed: use the https:// address.' : ''}`,
          };
        }
        if (controllo.segreti.length > 0) {
          const primo = controllo.segreti[0];
          const commit = primo.commit.slice(0, 12);
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'segreto', reason: primo.file ? 'secret' : 'secret-in-commit', params: primo.file ? { commit, file: primo.file } : { commit },
            remoto: nome, ramo: sinc.ramo, segreti: controllo.segreti.slice(0, 50),
            erroreAvvio: `Not sent: a secret${primo.file ? ` (${primo.file})` : ''} is in commit ${commit}, and the remote does not have it yet. Remove it from the history first.`,
          };
        }
        /* A2 giro 13 (H19, H20): il controllo non ha letto tutto (tempo finito, un file non letto): l'invio NON parte. Nessun campo
           per forzarlo: si invia in pezzi piu piccoli, o la persona controlla e invia da sola dal terminale. */
        if (controllo.incompleto) {
          return {
            ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'controllo-incompleto', reason: 'check-incomplete', params: { letti: controllo.letti, totale: controllo.totale },
            remoto: nome, ramo: sinc.ramo, controlloSegreti: { letti: controllo.letti, totale: controllo.totale, parziale: true, incompleto: true },
            erroreAvvio: `Not sent: TALOS could not finish checking the new commits for secrets (checked: ${controllo.letti}, total: ${controllo.totale}), so nothing left. Push smaller pieces, or check the commits and push them yourself from a terminal.`,
          };
        }
        /* A2 giro 14 (C4, e C3 lato server): `git push` rilegge la configurazione, e un indirizzo cambiato DURANTE il controllo
           mandava il segreto dove nessuno aveva guardato. Si rilegge l'indirizzo subito PRIMA (diverso: niente parte) e subito DOPO
           (diverso: errore dichiarato, mai ok:true). Il push per indirizzo esplicito non regge: insteadOf non si spegne con -c (a pari
           lunghezza vince la regola del deposito, letta prima) e il ramo remoto e il tracciamento non si aggiornerebbero. */
        const stessiIndirizzi = (l) => Array.isArray(l) && l.length === indirizzi.length && l.every((u, i) => u === indirizzi[i]);
        /* A2 giro 15: due frasi vere. Prima o dentro il push (fermato da git col gancio di TALOS): niente e andato a un indirizzo non
           controllato. Dopo il push: git ha mandato solo agli indirizzi controllati (il gancio), ma la configurazione e cambiata. */
        const indirizzoCambiato = (dopoLInvio) => ({
          ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'indirizzo-cambiato', reason: dopoLInvio ? 'push-address-changed-after' : 'push-address-changed', dopoLInvio, remoto: nome, ramo: sinc.ramo,
          erroreAvvio: dopoLInvio
            ? 'The push address of this remote changed while sending. Git sent only to the addresses TALOS had checked, but the remote settings are no longer the ones checked. Check the push addresses of this remote.'
            : 'Stopped before sending: the push address of this remote changed after the secret check, so nothing went to an unchecked address. Check the push addresses of this remote and push again.',
        });
        if (!stessiIndirizzi(await indirizziDInvioVeri(cartella, nome))) return indirizzoCambiato(false);
        /* giro 26 (MEDIO 1): una regola url.*.insteadOf / pushInsteadOf che riscrive un indirizzo GIA controllato (il valore e un suo
           prefisso, come confronta git) non si spegne con -c: l'invio non parte. Si guarda qui e di nuovo subito prima del push; nella
           finestra che resta tiene l'aiutante di guardia (token solo per l'indirizzo identico). */
        const riscrittura = async () => {
          const r = await git(cartella, ['config', '-z', '--get-regexp', '^url\\..*\\.(push)?insteadof$'], { tollera: true });
          if (r.codice === 1 && !String(r.stdout ?? '').trim()) return false;
          if (r.codice !== 0) return true;
          const valori = String(r.stdout).split('\0').filter(Boolean).map((e) => e.slice(e.indexOf('\n') + 1));
          return valori.some((v) => v !== '' && indirizzi.some((u) => u.startsWith(v)));
        };
        const riscritto = () => ({
          ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'indirizzo-riscritto', reason: 'push-url-rewrite', remoto: nome, ramo: sinc.ramo,
          erroreAvvio: 'Not sent: a url.*.insteadOf or pushInsteadOf rule in the git settings rewrites the push address TALOS checked, so nothing left. Remove that rule (git config --get-regexp insteadof), or push from a terminal.',
        });
        if (await riscrittura()) return riscritto();
        /* giro 20: rilettura di ogni ambito prima del push (stessoProgramma, sopra) */
        if (!(await stessoProgramma())) return programmaNonConfermato();
        refspec = `${daInviare}:refs/heads/${destinazione}`;
        /* A2 giro 15 (C4 chiuso dentro git) e giro 17 (H3a, H3b, H4): il push gira con SOLO il controllo di TALOS, che git lancia col
           pre-push e a cui passa l'indirizzo VERO che ha gia scelto. Con git 2.54+ il controllo e un gancio da riga di comando
           (`-c hook.<nome>.command`): vive nel processo git, nessun gancio del deposito puo riscriverlo o toglierlo, e ogni gancio da
           configurazione letto qui (`git hook list`) e spento con `-c hook.<n>.enabled=false`; i ganci classici guardano una cartella
           che non esiste. `-c` della riga di comando vince su ogni file e include del deposito (provato su git 2.55); `push.pushOption=`
           vuoto svuota l'elenco della configurazione. Giro 17 (X1b): il receivepack e fissato a quello confermato (`--receive-pack`
           vince sulla configurazione), e cosi sshCommand se il deposito ne ha uno; ogni altro cambio del programma dopo il push non torna ok. */
        const nonce = randomBytes(16).toString('hex');
        const gancio = `talos-invio-${nonce.slice(0, 8)}`;
        const nessunaCartella = join(radiceScratch(), `talos-nessun-gancio-${nonce}`).replace(/\\/gu, '/');
        /* A2 giro 18 (A2): se git ha i ganci da configurazione lo dice la sua VERSIONE, mai il deposito. Con git 2.54+ e la lista dei
           ganci illeggibile (un `hook.<n>.event` senza comando la fa uscire 128) l'invio NON parte: un ripiego sul file lascerebbe girare
           i ganci da configurazione. Il file serve solo a un git che davvero non li conosce. */
        const ganciNonLetti = () => ({
          ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'ganci-non-letti', reason: 'push-hooks-unreadable', remoto: nome, ramo: sinc.ramo,
          erroreAvvio: 'Not sent: git could not list the hooks of this repository (a hook.* setting may be broken), so TALOS could not turn them off and nothing left. Fix the hook settings (git hook list pre-push), or push from a terminal.',
        });
        const ganciDaConfig = await gitConGanciDaConfig(cartella);
        if (ganciDaConfig === null) return ganciNonLetti();
        let altri = [];
        if (ganciDaConfig) {
          const elenco = await git(cartella, ['-c', `core.hooksPath=${nessunaCartella}`, '-c', `hook.${gancio}.event=pre-push`, '-c', `hook.${gancio}.command=:`, 'hook', 'list', '-z', 'pre-push'], { tollera: true });
          const nomiGanci = elenco.codice === 0 ? nomiDeiGanci(elenco.stdout) : [];
          if (!nomiGanci.includes(gancio)) return ganciNonLetti();
          altri = nomiGanci.filter((n) => n !== gancio);
        }
        /* A2 giro 19 (D1a): si spengono i ganci da configurazione di OGNI evento (reference-transaction, post-checkout...), non solo pre-push */
        const nomiConfig = ganciDaConfig ? await nomiGanciDaConfig(cartella) : [];
        if (nomiConfig === null) return ganciNonLetti();
        altri = [...new Set([...altri, ...nomiConfig])].filter((n) => n !== gancio);
        /* un nome con `=` non si spegne con `-c` (la chiave finirebbe al primo `=`): l'invio non parte */
        if (altri.some((n) => n.includes('='))) return programmaNonConfermato();
        /* nel ripiego il nonce sta solo nell'ambiente del processo git, mai nel file */
        const ambiente = { GIT_ALLOW_PROTOCOL: protocolliConsentiti(indirizzi), ...Object.fromEntries(indirizzi.map((u, i) => [`TALOS_INVIO_${i}`, u])), ...(ganciDaConfig ? {} : { TALOS_INVIO_PROVA: nonce }) };
        /* A2 giro 18 (A4, cura 3): i programmi d'invio fissati ai valori EFFETTIVI letti prima della gara (ogni file, anche
           config.worktree): receivepack (vince il primo, come in git), sshCommand (l'ultimo; `ssh` se nessuno, cosi un sshCommand messo
           dopo non conta), e gli aiutanti delle credenziali: `credential.helper=` vuoto azzera l'elenco (anche quelli per indirizzo),
           poi si rimettono quelli visti, nello stesso ordine. */
        const effettive = programmi.effettive;
        const receivepack = effettive.find(([, k]) => k === `remote.${nome}.receivepack`)?.[2] ?? 'git-receive-pack';
        if (await riscrittura()) return riscritto();
        if ((await improntaOra())?.[0] !== impronte[0]) return programmaNonConfermato();
        const ganci = ganciDaConfig ? null : await preparaGanciDInvio(indirizzi.length);
        const chiaviDellInvio = [
          ...(ganciDaConfig
            ? ['-c', `core.hooksPath=${nessunaCartella}`, ...altri.flatMap((n) => ['-c', `hook.${n}.enabled=false`]),
              '-c', `hook.${gancio}.event=pre-push`, '-c', `hook.${gancio}.command=${controlloDInvioSh(indirizzi.length, nonce)}; talos_invio`, '-c', `hook.${gancio}.enabled=true`]
            : ['-c', `core.hooksPath=${ganci.cartella}`]),
          /* A2 giro 19 (D2c, D2d, D2i, askPass), giro 20 (fsmonitor) e giro 21 (R4, protocolli): chiaviDiRete, le stesse del controllo */
          ...chiaviFisse,
        ];
        const invioNonVerificato = () => ({
          ok: false, code: 'GIT_PUSH_REJECTED', motivo: 'invio-non-verificato', reason: 'push-not-verified', dopoLInvio: true, remoto: nome, ramo: sinc.ramo,
          erroreAvvio: 'TALOS could not confirm what git did while sending: its address check did not run, or the push settings of this repository changed. Something may have been sent. Check the push addresses and the push program of this remote, and what reached it.',
        });
        const argomenti = [...chiaviDellInvio,...['push', '--porcelain', '--no-follow-tags', '--no-signed', '--recurse-submodules=no', `--receive-pack=${receivepack}`, ...(pubblica ? ['--set-upstream'] : []), '--', nome, refspec]];
        let esito;
        try {
          esito = await git(cartella, argomenti, { rete: true, tollera: true, ambiente });
        } catch (errore) {
          if (errore?.code === 'GIT_TIMEOUT') await ripulisciLock(cartella, inizio);
          throw errore;
        } finally { await ganci?.via(); }
        /* giro 17 (Z1): contano solo le righe di git e dei ganci locali, mai quelle `remote:` */
        const righeLocali = righeLocaliDi(esito.stderr);
        /* A2 giro 19 (D1b3, D1c): un gancio da configurazione nato tra la lista e il push non era spento e puo essere girato: la gara
           non si impedisce (i ganci del deposito girano prima di quello di TALOS), ma l'invio non torna mai ok:true */
        /* giro 22 (B3): dal giro 20 stessoProgramma() piu sotto rilegge gia ogni hook.* (impronta `tutte`): questa rilettura resta come
           SECONDA difesa, voluta (ridondante: il mutante che la toglie sopravvive, e va bene cosi) */
        const nomiDopo = ganciDaConfig ? await nomiGanciDaConfig(cartella) : [];
        const ganciNuovi = nomiDopo === null || nomiDopo.some((n) => n !== gancio && !altri.includes(n));
        if (ganciNuovi) return invioNonVerificato();
        if (esito.codice !== 0 && righeLocali.includes(SEGNO_INDIRIZZO_FERMATO)) {
          /* giro 19 (D2i): git aveva gia aperto il trasporto verso l'indirizzo nuovo quando il controllo di TALOS l'ha fermato:
             i commit non sono partiti, ma «niente e andato» non e vero. Frase neutra, motivo suo. */
          return {
            ...indirizzoCambiato(false), reason: 'push-address-changed-stopped', fermatoDaGit: true,
            erroreAvvio: 'Stopped: the push address of this remote changed after the secret check. The TALOS check stopped git before it sent the commits, but git had already connected to the new address, and a program set for that address may have run. Check the push addresses of this remote.',
          };
        }
        /* giro 17 (H4, H4b): la prova che il controllo di TALOS e girato per ogni indirizzo (il nonce di questo push). Senza prova, o col
           programma d'invio cambiato, TALOS non sa dove git ha mandato: mai ok, e mai la frase «solo agli indirizzi controllati». */
        const provato = righeLocali.filter((l) => l === `${SEGNO_INDIRIZZO_CONTROLLATO} ${nonce}`).length >= indirizzi.length; const indirizziUguali = stessiIndirizzi(await indirizziDInvioVeri(cartella, nome));
        if (!(await stessoProgramma()) || (!provato && (esito.codice === 0 || !indirizziUguali))) {
          const fermo = provato || !indirizziUguali ? null : await nienteInviato(git, { cartella, ambiente, chiavi: chiaviFisse }, indirizzi, esito, righeLocali, effettive, (await programmiDInvioConValori(cartella, nome))?.effettive);
          return fermo ? rifiutoPerLeImpostazioni(fermo, nome, sinc.ramo) : invioNonVerificato(); }
        if (!indirizziUguali) return indirizzoCambiato(true);
        const righe = righePorcelainPush(esito.stdout);
        const rifiutata = righe.find((r) => r.flag === '!');
        if (esito.codice !== 0 || rifiutata) {
          const perche = rifiutata ? rifiutata.riepilogo : String(esito.stderr || '').trim();
          throw new GitServiceError(perche ? `The remote did not accept the push: ${perche}` : 'git push failed', 'GIT_PUSH_REJECTED');
        }
        /* un hash come sorgente non imposta il tracciamento: lo si imposta qui, come avrebbe fatto `--set-upstream` col nome del ramo */
        if (pubblica) await git(cartella, ['branch', `--set-upstream-to=${nome}/${sinc.ramo}`, sinc.ramo], { tollera: true });
        return { ok: true, remoto: nome, ramo: sinc.ramo, pubblicato: pubblica, commitInviato: daInviare, controlloSegreti: { letti: controllo.letti, totale: controllo.totale, parziale: controllo.parziale, incompleto: controllo.incompleto }, esiti: righe, sincronizzazione: await sincronizzazioneInterna(cartella) };
      } catch (errore) { return rifiuto(errore); }
    },

    /**
     * ⭐ F6-3 (decisione 25 dell'owner, 27/09) — ciò che serve alla BOZZA di una pull request, in sola lettura:
     *   · la base: quella scritta per il ramo (`branch.<ramo>.gh-merge-base`, la stessa che legge `gh pr create`,
     *     `pkg/cmd/pr/create/create.go:855-889`), altrimenti `basePredefinita` (il ramo predefinito del repository, che dice `gh`);
     *   · i rami del remoto, per la scelta della base nel modulo;
     *   · i commit del ramo che la base non ha (`<remoto>/<base>..HEAD`, più recenti prima, al massimo 250), da cui la scheda
     *     compone titolo e testo come `--fill` (`create.go:709-737`).
     * ⛔ Il remoto deve essere uno del repository e la base un nome di ramo valido (`check-ref-format --branch`): niente opzioni,
     *   niente riferimenti arbitrari. Una base che il remoto non ha (o non ancora recuperata) torna `baseTrovata:false`, non un errore.
     */
    async perLaPr({ sessionId, remoto, base = null, basePredefinita = null } = {}) {
      try {
        const cartella = cartellaDi(sessionId);
        const sinc = await sincronizzazioneInterna(cartella);
        if (!sinc.ramo) throw new GitServiceError('No branch: HEAD is detached', 'GIT_DETACHED');
        const nome = remotoConosciuto(remoto, sinc.remoti);
        const baseConfigurata = await configDi(cartella, `branch.${sinc.ramo}.gh-merge-base`);
        const scelta = base ?? baseConfigurata ?? basePredefinita;
        const elenco = await git(cartella, ['for-each-ref', '--format=%(refname)', `refs/remotes/${nome}/`]);
        const prefisso = `refs/remotes/${nome}/`;
        const ramiRemoti = elenco.stdout.split('\n').map((r) => r.trim()).filter((r) => r.startsWith(prefisso))
          .map((r) => r.slice(prefisso.length)).filter((r) => r !== 'HEAD').sort((a, b) => a.localeCompare(b));
        if (scelta == null) return { ramo: sinc.ramo, remoto: nome, base: null, baseConfigurata, ramiRemoti, baseTrovata: false, commit: [], commitOltre: false };
        if (typeof scelta !== 'string' || scelta === '' || scelta.startsWith('-')) throw new GitServiceError('Invalid base branch', 'GIT_BRANCH_INVALID');
        const valido = await git(cartella, ['check-ref-format', '--branch', scelta], { tollera: true });
        if (valido.codice !== 0) throw new GitServiceError('Invalid base branch', 'GIT_BRANCH_INVALID');
        const rif = `${prefisso}${scelta}`;
        const esiste = await git(cartella, ['rev-parse', '--verify', '-q', `${rif}^{commit}`], { tollera: true });
        if (esiste.codice !== 0) return { ramo: sinc.ramo, remoto: nome, base: scelta, baseConfigurata, ramiRemoti, baseTrovata: false, commit: [], commitOltre: false };
        /* uno in più del tetto: così si sa se la lista è tagliata, senza contarli tutti */
        const log = await git(cartella, ['log', '--no-color', `--max-count=${TETTO_COMMIT_PR + 1}`, '--format=%H%x00%s%x00%b%x1e', `${rif}..HEAD`]);
        const tutti = log.stdout.split('\x1e').map((r) => r.replace(/^\n/u, '')).filter(Boolean).map((r) => {
          const [hash, soggetto, ...corpo] = r.split('\0');
          return { hash, soggetto, corpo: corpo.join('\0').trim() };
        });
        return { ramo: sinc.ramo, remoto: nome, base: scelta, baseConfigurata, ramiRemoti, baseTrovata: true, commit: tutti.slice(0, TETTO_COMMIT_PR), commitOltre: tutti.length > TETTO_COMMIT_PR };
      } catch (errore) { return rifiuto(errore); }
    },
  });

  /* ═══════════ F6-2 — gli aiuti del remoto ═══════════ */

  /** Un remoto chiesto dal client deve essere uno di quelli del repository, per nome esatto: mai un'opzione, mai un indirizzo. */
  function remotoConosciuto(nome, remoti) {
    if (typeof nome !== 'string' || nome === '' || nome.startsWith('-') || !remoti.some((r) => r.nome === nome)) {
      throw new GitServiceError('Remoto sconosciuto', 'GIT_REMOTE_UNKNOWN');
    }
    return nome;
  }

  /** `git remote -v`: una riga «nome<TAB>url (fetch|push)»; si tiene l'indirizzo di recupero, e quello d'invio se diverso. */
  async function remotiInterni(cartella) {
    const esito = await git(cartella, ['remote', '-v']);
    const remoti = new Map();
    for (const riga of esito.stdout.split('\n')) {
      const m = /^(\S+)\t(.*?) \((fetch|push)\)$/u.exec(riga.trim());
      if (!m || m[1].startsWith('-')) continue;
      const voce = remoti.get(m[1]) ?? { nome: m[1], url: null, urlInvio: null, urlsInvio: [] };
      if (m[3] === 'fetch') voce.url = m[2]; else { voce.urlInvio = m[2]; voce.urlsInvio.push(m[2]); }
      remoti.set(m[1], voce);
    }
    /* `urlsInvio`: un remoto può avere più indirizzi d'invio e `git push` va a tutti; `urlInvio` ne tiene uno, e il ponte deve confrontarli tutti (misurato il 31/10/2026) */
    /* A2 giro 15: senza utente:parola (la scheda li mostra, il ponte li porta); il confronto fra recupero e invio si fa sui grezzi */
    return [...remoti.values()].map((r) => ({ nome: r.nome, url: senzaCredenziali(r.url ?? r.urlInvio), urlInvio: r.urlInvio && r.urlInvio !== r.url ? senzaCredenziali(r.urlInvio) : null, urlsInvio: r.urlsInvio.map(senzaCredenziali) }));
  }

  /** Una chiave di configurazione, o `null` se non è impostata (uscita 1, che qui non è un errore). */
  async function configDi(cartella, chiave) {
    const esito = await git(cartella, ['config', '--get', chiave], { tollera: true });
    if (esito.codice !== 0) return null;
    const valore = esito.stdout.trim();
    return valore === '' ? null : valore;
  }

  /**
   * Il remoto su cui git manderebbe il ramo, nell'ordine di git-push(1): `branch.<ramo>.pushRemote`, `remote.pushDefault`,
   * `branch.<ramo>.remote`, poi `origin` se esiste, poi l'unico remoto; altrimenti `null` — e la conferma lo chiede (punto 22).
   */
  async function remotoPredefinito(cartella, ramo, remoti) {
    const nomi = new Set(remoti.map((r) => r.nome));
    const candidati = [];
    if (ramo) candidati.push(await configDi(cartella, `branch.${ramo}.pushRemote`));
    candidati.push(await configDi(cartella, 'remote.pushDefault'));
    if (ramo) candidati.push(await configDi(cartella, `branch.${ramo}.remote`));
    candidati.push('origin');
    for (const c of candidati) if (c && nomi.has(c)) return c;
    return remoti.length === 1 ? remoti[0].nome : null;
  }

  /**
   * A2 giro 13 pezzo 3 (B2): gli indirizzi a cui `git push <nome>` invia DAVVERO, chiesti a git stesso (`remote get-url --push --all`,
   * che applica pushurl, pushInsteadOf e insteadOf come il push): mai ricostruiti dalla configurazione. Piu di uno: git invia a tutti.
   * `null` se git non li sa dire (e allora l'invio non parte).
   */
  async function indirizziDInvioVeri(cartella, nome) {
    if (typeof nome !== 'string' || nome === '' || nome.startsWith('-')) return null;
    try {
      const esito = await git(cartella, ['remote', 'get-url', '--push', '--all', nome], { tollera: true });
      if (esito.codice !== 0) return null;
      const lista = [...new Set(String(esito.stdout ?? '').split('\n').map((x) => x.trim()).filter(Boolean))];
      return lista.length ? lista : null;
    } catch { return null; }
  }

  /**
   * A2 giro 13 pezzo 3: le chiavi della configurazione DEL DEPOSITO (non globale) che cambiano il programma che fa l'invio: la carta
   * lo dice («questo deposito usa un programma suo per l'invio»). Le letture le spengono gia (`git-sicuro.mjs`), l'invio no.
   * Se git non sa leggere la configurazione locale, si dice lo stesso (fallire chiuso).
   * A2 giro 17 (X1, X1b): le stesse chiavi CON i valori (`-z`: un valore puo avere a capo) e la loro impronta, che la carta rimanda nel
   * `visto` (`programma`): un receivepack, sshCommand, gitProxy o aiutante delle credenziali cambiato dopo la carta ferma l'invio.
   * `impronta` e `null` se il deposito non ne ha; `null` al posto dell'oggetto se git non sa leggere (fallire chiuso).
   */
  /** giro 23 (M1): la prima chiave http.sslVerify del deposito (local, worktree) che git legge falsa, o non sa leggere; `null` se nessuna */
  async function sslVerifySpentaNelDeposito(cartella, httpDelDeposito) {
    const delDeposito = httpDelDeposito.filter(([, k]) => /^http\.(.+\.)?sslverify$/u.test(k));
    if (delDeposito.length === 0) return null;
    const esito = await git(cartella, ['config', '--show-scope', '--includes', '--type=bool', '-z', '--get-regexp', '^http\\.(.+\\.)?sslverify$'], { tollera: true });
    /* giro 24 (B4): --type=bool legge ogni ambito; se il valore illeggibile e globale o di sistema, la frase dice quello */
    if (esito.codice !== 0) {
      for (const ambito of ['--global', '--system']) {
        const a = await git(cartella, ['config', ambito, '--includes', '--type=bool', '--get-regexp', '^http\\.(.+\\.)?sslverify$'], { tollera: true });
        if (![0, 1].includes(a.codice)) return { chiave: 'http.sslVerify', globale: true };
      }
      return { chiave: delDeposito[0][1], globale: false };
    }
    const parti = String(esito.stdout ?? '').split('\0');
    for (let i = 0; i + 1 < parti.length; i += 2) {
      if (parti[i] !== 'local' && parti[i] !== 'worktree') continue;
      const a = parti[i + 1].indexOf('\n');
      if (a < 0 || parti[i + 1].slice(a + 1) !== 'true') return { chiave: a < 0 ? parti[i + 1] : parti[i + 1].slice(0, a), globale: false };
    }
    return null;
  }
  /** giro 23 (B1): per ogni indirizzo http(s) sslVerify (--type=bool) e proxy effettivi, chiesti a git con --get-urlmatch su ogni
   *  ambito; il proxy di remote.<nome> e quello globale o di sistema (quello del deposito ferma l'invio), altrimenti il proxy degli
   *  indirizzi. `null` se git non li sa dire o se gli indirizzi hanno proxy diversi senza remote.<nome>.proxy (fallire chiuso). */
  async function httpEffettivo(cartella, indirizzi, nome, effettive) {
    const daLeggere = indirizzi.filter((x) => ['http', 'https'].includes(protocolloDi(x)));
    if (daLeggere.length === 0) return { nome, indirizzi: [], proxyRemoto: '' };
    /* giro 25 (M1): i valori da fissare vengono dalla STESSA lettura della carta (`effettive`, letta prima dei rifiuti), mai da una
       lettura del deposito fatta dopo: le sue chiavi http di system e global (gli include gia risolti) vanno, nello stesso ordine, in un
       file nuovo di TALOS, e git le legge con `--file` (solo quel file). Le chiavi del deposito sono gia rifiutate sopra. */
    const testo = configHttpDaEffettive(effettive);
    if (testo === null) return null;
    const cartellaFile = (await cartellaScratchAttesa('talos-carta-http-')).replace(/\\/gu, '/');
    const file = `${cartellaFile}/carta.gitconfig`;
    try {
      await writeFile(file, testo, { encoding: 'utf8', flag: 'wx' });
      return await httpEffettivoDa(cartella, file, daLeggere, nome, effettive);
    } finally { await rm(cartellaFile, { recursive: true, force: true }).catch(() => {}); }
  }
  async function httpEffettivoDa(cartella, file, daLeggere, nome, effettive) {
    const voci = [];
    for (const u of daLeggere) {
      const ssl = await git(cartella, ['config', '--file', file, '--type=bool', '--get-urlmatch', 'http.sslVerify', u], { tollera: true });
      const proxy = await git(cartella, ['config', '--file', file, '--get-urlmatch', 'http.proxy', u], { tollera: true });
      if (![0, 1].includes(ssl.codice) || ![0, 1].includes(proxy.codice)) return null;
      const verifica = ssl.codice === 1 ? 'true' : String(ssl.stdout ?? '').trim();
      if (verifica !== 'true' && verifica !== 'false') return null;
      /* giro 24 (M1, B1): tutte le chiavi http che git userebbe per questo indirizzo, in una lettura (-z: chiave, a capo, valore) */
      const tutte = await git(cartella, ['config', '--file', file, '-z', '--get-urlmatch', 'http', u], { tollera: true });
      if (![0, 1].includes(tutte.codice)) return null;
      const valori = new Map();
      for (const parte of String(tutte.stdout ?? '').split('\0')) {
        if (!parte) continue;
        const a = parte.indexOf('\n');
        valori.set((a < 0 ? parte : parte.slice(0, a)).toLowerCase(), a < 0 ? null : parte.slice(a + 1));
      }
      const fissi = [];
      for (const k of CHIAVI_HTTP_FISSATE) { const v = valori.get(`http.${k.toLowerCase()}`); if (typeof v === 'string') fissi.push([k, v]); }
      /* giro 25 (M2): una chiave a percorso SENZA valore in nessun ambito si fissa al valore che vuol dire «nessuno», provato con git
         2.55 vero e un server TLS finto (openssl e schannel): sslCAPath vuoto (una cartella di CA del deposito non conta piu), cookieFile
         vuoto (nessun file letto), sslKey vuoto se non c'e nessun certificato (un sslCert messo dal deposito non parte: «unable to set
         private key file»). sslCert e sslCAInfo vuoti invece rompono ogni invio (git chiede la parola del certificato; «error adding
         trust anchors»): restano senza valore, ma il controllo gira fuori dal deposito e le riletture prima e dopo fermano l'invio. */
      if (!valori.has('http.sslcapath')) fissi.push(['sslCAPath', '']);
      if (!valori.has('http.cookiefile')) fissi.push(['cookieFile', '']);
      if (!valori.has('http.sslcert') && !valori.has('http.sslkey')) fissi.push(['sslKey', '']);
      const protetto = valori.get('http.sslcertpasswordprotected');
      fissi.push(['sslCertPasswordProtected', protetto === undefined ? 'false' : (protetto ?? 'true')]);
      /* le liste: il vuoto le azzera (provato con git vero), poi il valore effettivo. Con piu righe --get-urlmatch ne dice una sola: non
         si fissa, vale la rilettura. 0.2.9: curloptResolve vuoto non si fissa se ogni curloptResolve ferma git (git-sonda-resolve.mjs) */
      for (const k of ['extraHeader', 'curloptResolve']) {
        if (effettive.filter(([, c]) => c.startsWith('http.') && c.endsWith(`.${k.toLowerCase()}`)).length > 1) continue;
        const v = valori.get(`http.${k.toLowerCase()}`);
        if (k === 'curloptResolve' && v === undefined && await ogniResolveFermaGit(git, dirname(file), u, valori.get('http.sslbackend'))) continue;
        fissi.push([k, ''], ...(typeof v === 'string' && v !== '' ? [[k, v]] : []));
      }
      voci.push({ indirizzo: u, ssl: verifica, proxy: proxy.codice === 1 ? '' : String(proxy.stdout ?? '').replace(/\r?\n$/u, ''), fissi });
    }
    const delRemoto = effettive.filter(([a, k]) => a !== 'local' && a !== 'worktree' && k === `remote.${nome}.proxy`).at(-1)?.[2];
    if (delRemoto === undefined && new Set(voci.map((v) => v.proxy)).size > 1) return null;
    return { nome, indirizzi: voci, proxyRemoto: delRemoto ?? voci[0].proxy };
  }
  async function programmiDInvioConValori(cartella, nome) {
    if (!nome) return { voci: [], impronta: null, effettive: [], tutte: sha256Testo('[]') };
    const nomeRe = nome.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    /* giro 19 (D1, D2c, D2d, askPass): anche i ganci da configurazione, i programmi di firma e askPass entrano nell'impronta */
    /* giro 20: lo schema viene dalla tabella CHIAVI_PROGRAMMA_INVIO (aggiunto remote.<n>.vcs) */
    const schema = schemaProgrammiDInvio(nomeRe);
    try {
      /* A2 giro 18 (A4): TUTTI i file con l'ambito (`--show-scope`): l'impronta della carta guarda quelli del deposito (local e
         worktree, cioe anche `.git/config.worktree`), il fissaggio dell'invio usa i valori effettivi (`effettive`: ambito, chiave, valore) */
      const esito = await git(cartella, ['config', '--show-scope', '--includes', '-z', '--get-regexp', schema], { tollera: true });
      if (esito.codice === 1) return { voci: [], impronta: null, effettive: [], tutte: sha256Testo('[]') };
      if (esito.codice !== 0) return null;
      const parti = String(esito.stdout ?? '').split('\0');
      if (parti.at(-1) === '') parti.pop();
      if (parti.length % 2 !== 0) return null;
      const effettive = [];
      /* l'ambito `command` sono le chiavi `-c` che la cura delle letture (git-sicuro) aggiunge a QUESTA lettura: non sono del deposito */
      for (let i = 0; i < parti.length; i += 2) {
        if (parti[i] === 'command') continue;
        const v = parti[i + 1]; const a = v.indexOf('\n');
        effettive.push(a < 0 ? [parti[i], v, '', true] : [parti[i], v.slice(0, a), v.slice(a + 1)]);
      }
      const voci = effettive.filter(([ambito]) => ambito === 'local' || ambito === 'worktree').map(([, k, v]) => [k, v]);
      /* giro 20: `tutte` firma i valori di OGNI ambito (anche globale e di sistema), per rileggerli prima e dopo il push */
      return { voci, impronta: voci.length ? sha256Testo(JSON.stringify(voci)).slice(0, 32) : null, effettive, tutte: sha256Testo(JSON.stringify(effettive)) };
    } catch { return null; }
  }
  /**
   * A2 giro 19 (D1a, D1b3, D1c): i nomi di TUTTI i ganci da configurazione, per ogni evento e ogni ambito (non solo pre-push):
   * l'invio li spegne tutti, e li rilegge dopo il push. `null` se git non sa leggere (fallire chiuso).
   */
  async function nomiGanciDaConfig(cartella) {
    try {
      const esito = await git(cartella, ['config', '--show-scope', '--includes', '-z', '--get-regexp', '^hook\\..*\\.(event|command)$'], { tollera: true });
      if (esito.codice === 1) return [];
      if (esito.codice !== 0) return null;
      const parti = String(esito.stdout ?? '').split('\0');
      if (parti.at(-1) === '') parti.pop();
      if (parti.length % 2 !== 0) return null;
      const nomi = new Set();
      for (let i = 0; i < parti.length; i += 2) {
        if (parti[i] === 'command') continue;
        const v = parti[i + 1]; const a = v.indexOf('\n'); const k = a < 0 ? v : v.slice(0, a);
        nomi.add(k.slice('hook.'.length, k.lastIndexOf('.')));
      }
      return [...nomi];
    } catch { return null; }
  }
  /** giro 19 (D1d): un indirizzo d'invio che e una cartella di questo computer (git ci lancia i ganci di quel deposito) */
  function indirizzoLocale(u) {
    if (/^file:\/\//iu.test(u)) return true;
    if (/^[A-Za-z][A-Za-z0-9+.-]*:(\/\/|:)/u.test(u)) return false;
    return /^[A-Za-z]:[\\/]/u.test(u) || (process.platform === 'win32' && /^[A-Za-z]:/u.test(u)) || !/^[^/\\]*:/u.test(u);
  }
  /** A2 giro 18 (A2): git conosce i ganci da configurazione (2.54+)? Lo dice `git version`; `null` se non si sa (fallire chiuso). */
  async function gitConGanciDaConfig(cartella) {
    try {
      const esito = await git(cartella, ['version'], { tollera: true });
      const m = /git version (\d+)\.(\d+)/u.exec(String(esito.stdout ?? ''));
      if (esito.codice !== 0 || !m) return null;
      return Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 54);
    } catch { return null; }
  }

  /** Quando è stato l'ultimo recupero: la data di `FETCH_HEAD` (dove git la scrive a ogni fetch/pull), o `null` se mai. */
  async function ultimoRecuperoInterno(cartella) {
    const esito = await git(cartella, ['rev-parse', '--git-path', 'FETCH_HEAD'], { tollera: true });
    if (esito.codice !== 0) return null;
    try { return (await stat(resolve(cartella, esito.stdout.trim()))).mtime.toISOString(); } catch { return null; }
  }

  /** Lo stato di sincronizzazione del ramo corrente. `avanti`/`indietro` sono `null` senza un riferimento. */
  /* FE-046 (31/10/2026): la carta dell'invio è più forte sul ramo principale (t3code `GitConfirmSheet.tsx:160`). Lo dice `refs/remotes/<remoto>/HEAD`, scritto da `clone`;
     se git non lo sa è `null`, e la carta resta quella normale: dal nome non si indovina. */
  async function ramoPrincipaleDi(cartella, remoto) {
    if (!remoto) return null;
    const prefisso = `refs/remotes/${remoto}/`;
    const esito = await git(cartella, ['symbolic-ref', '--quiet', `${prefisso}HEAD`], { tollera: true });
    const riferimento = esito.stdout.trim();
    return esito.codice === 0 && riferimento.startsWith(prefisso) ? riferimento.slice(prefisso.length) : null;
  }

  /* D-31 (revisione del blocco 14; Mobile: il telefono non confronta nomi): il principale di OGNI remoto, solo quelli che git sa. Un ramo può seguire `fork` mentre si elimina il `main` di `origin` */
  async function principaliDi(cartella, remoti) {
    const trovati = await Promise.all(remoti.map(async ({ nome }) => ({ remoto: nome, ramo: await ramoPrincipaleDi(cartella, nome) })));
    return trovati.filter((p) => p.ramo !== null);
  }
  /* il nome locale può essere un altro: `lavoro-mio` che segue `origin/main` è il ramo principale per ciò che si perde */
  function ePrincipale(principali, nome, seguito) {
    return principali.some((p) => p.ramo === nome || seguito === `${p.remoto}/${p.ramo}`);
  }

  async function ramiConPrincipale(cartella) {
    const [rami, remoti] = await Promise.all([ramiInterni(cartella), remotiInterni(cartella)]);
    const principali = await principaliDi(cartella, remoti);
    return rami.map((r) => (ePrincipale(principali, r.nome, r.riferimento) ? { ...r, principale: true } : r));
  }

  async function sincronizzazioneInterna(cartella) {
    const testa = await ramoInterno(cartella);
    const remoti = await remotiInterni(cartella);
    let riferimento = null; let avanti = null; let indietro = null; let riferimentoSparito = false;
    if (testa.ramo) {
      const r = await git(cartella, ['for-each-ref', '--format=%(upstream:short)%1f%(upstream:remotename)%1f%(upstream:remoteref)', `refs/heads/${testa.ramo}`]);
      const [corto, remoto, rifRemoto] = r.stdout.trim().split('\x1f');
      if (corto) {
        riferimento = { corto, remoto, ramo: String(rifRemoto ?? '').replace(/^refs\/heads\//u, '') };
        const conta = await git(cartella, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'], { tollera: true });
        if (conta.codice === 0) {
          const [a, i] = conta.stdout.trim().split(/\s+/u).map(Number);
          avanti = Number.isInteger(a) ? a : null;
          indietro = Number.isInteger(i) ? i : null;
        } else {
          riferimentoSparito = true;
        }
      }
    }
    const remotoPerInvio = await remotoPredefinito(cartella, testa.ramo, remoti);
    const principali = await principaliDi(cartella, remoti);
    const remotoDelRamo = riferimento?.remoto ?? remotoPerInvio;
    /* Dove andrebbe l'invio adesso: le stesse scelte di `invia`. La carta del dispositivo li mostra e li rimanda nel `visto` */
    const tracciato = riferimento && !riferimentoSparito ? riferimento : null;
    const remotoInvio = tracciato?.remoto ?? remotoPerInvio;
    const urlsVeri = remotoInvio ? await indirizziDInvioVeri(cartella, remotoInvio) : null;
    /* A2 giro 14 (C3): cio che la carta del computer mostra e rimanda nel `visto`, come il telefono: per ogni remoto gli indirizzi
       d'invio nella forma del dispositivo (senza utente:parola), e il commit. `invia` li esige e li confronta con quelli di adesso. */
    const indirizziVisti = Object.fromEntries(await Promise.all(remoti.map(async (r) => [r.nome, indirizziPerIlDispositivo(r.nome === remotoInvio ? urlsVeri : await indirizziDInvioVeri(cartella, r.nome))])));
    const commitVisto = testa.ramo ? ((await baseInterna(cartella))?.commit ?? null) : null;
    const programmi = await programmiDInvioConValori(cartella, remotoInvio);
    return {
      ramo: testa.ramo,
      staccata: testa.staccata,
      remoti,
      riferimento,
      avanti,
      indietro,
      riferimentoSparito,
      remotoPerInvio,
      /* A2 giro 13 pezzo 3 (B2): gli indirizzi VERI dell'invio (chiesti a git), l'avviso se non sono quello mostrato per il remoto,
         e i programmi d'invio propri del deposito */
      urlsInvio: (urlsVeri ?? []).map(senzaCredenziali),
      indirizzoIgnoto: Boolean(remotoInvio) && urlsVeri === null,
      invioAltrove: Boolean(urlsVeri) && urlsVeri.some((u) => senzaCredenziali(u) !== (remoti.find((r) => r.nome === remotoInvio)?.url ?? null)),
      programmaDInvio: programmi ? [...new Set(programmi.voci.map(([k]) => k))] : ['?'],
      valoriDelProgramma: valoriPerLaCarta(programmi), // 0.2.9: solo per la carta del PC, dalla STESSA lettura di `programmaVisto`
      /* giro 19 (D1d): verso una cartella di questo computer git lancia i ganci DI QUEL deposito, qui: la carta lo dice */
      ...(urlsVeri?.some(indirizzoLocale) ? { avvisoGanciRemoto: {
        it: 'Il remoto è una cartella di questo computer: i ganci di quel deposito gireranno su questo PC durante l’invio.',
        en: 'The remote is a folder on this computer: the hooks of that repository will run on this PC during the push.',
      } } : {}),
      /* A2 giro 17: l'impronta di quei programmi (chiavi e valori), che la carta rimanda nel `visto` come `programma` */
      programmaVisto: programmi?.impronta ?? null,
      indirizziVisti,
      commitVisto,
      destinazione: testa.ramo ? (tracciato?.ramo ?? testa.ramo) : null,
      ramoPrincipale: principali.find((p) => p.remoto === remotoDelRamo)?.ramo ?? null,
      /* se git non sa nessun principale il campo non c'è, e la carta resta quella normale */
      ...(principali.length ? { suPrincipale: ePrincipale(principali, testa.ramo, riferimento?.corto) } : {}),
      ultimoRecupero: await ultimoRecuperoInterno(cartella),
      recuperoInCorso: recuperiInCorso.has(cartella),
    };
  }

  /**
   * Dopo un comando di rete ucciso da noi (fermato o scaduto): i lock nati DOPO il nostro avvio sono nostri e si tolgono, così il
   * prossimo comando non muore su «Unable to create '.git/…lock': File exists» (Hermes `gitlock.ts:1-20`). Un lock più vecchio
   * del nostro avvio è di qualcun altro e resta.
   */
  async function ripulisciLock(cartella, inizioMs) {
    const tolti = [];
    for (const nome of LOCK_DI_RETE) {
      const dove = await git(cartella, ['rev-parse', '--git-path', nome], { tollera: true });
      if (dove.codice !== 0) continue;
      const percorso = resolve(cartella, dove.stdout.trim());
      try {
        const info = await stat(percorso);
        if (info.mtimeMs >= inizioMs) { await rm(percorso, { force: true }); tolti.push(nome); }
      } catch { /* non c'è: niente da togliere */ }
    }
    return tolti;
  }

  /** `push --porcelain`: «<flag>TAB<da>:<a>TAB<riepilogo> (<motivo>)». Il flag decide; il riepilogo si riporta com'è. */
  function righePorcelainPush(testo) {
    const righe = [];
    for (const riga of String(testo ?? '').split('\n')) {
      if (!riga.includes('\t')) continue;
      const [flag, daA, ...resto] = riga.split('\t');
      const [da, a] = String(daA ?? '').split(':');
      righe.push({ flag: flag === '' ? ' ' : flag.charAt(0), da: da ?? '', a: a ?? '', riepilogo: resto.join('\t').trim() });
    }
    return righe;
  }

  /**
   * F6-1 passo 3 — un nome di ramo arrivato dal client è testo non fidato. Lo decide git (`check-ref-format --branch`, che vieta
   * il trattino iniziale), ma quel comando ESPANDE `@{-1}` nel ramo di prima (git-check-ref-format(1)): un nome che lo contiene
   * si rifiuta, e l'uscita deve essere identica all'ingresso.
   */
  async function nomeRamoValido(cartella, nome) {
    if (typeof nome !== 'string' || nome === '' || nome.length > 250 || nome.startsWith('-') || nome.includes('@{') || /[\0\s]/u.test(nome)) {
      throw new GitServiceError('Invalid branch name', 'GIT_BRANCH_INVALID');
    }
    const esito = await git(cartella, ['check-ref-format', '--branch', nome], { tollera: true });
    if (esito.codice !== 0 || esito.stdout.trim() !== nome) throw new GitServiceError(`“${nome}” is not a valid branch name`, 'GIT_BRANCH_INVALID');
    return nome;
  }

  /** I commit di HEAD che non stanno in nessun ramo remoto conosciuto (`rev-list HEAD --not --remotes`). */
  async function nonInviati(cartella, limite) {
    const esito = await git(cartella, ['rev-list', `--max-count=${limite}`, 'HEAD', '--not', '--remotes'], { tollera: true });
    if (esito.codice !== 0) return new Set();
    return new Set(esito.stdout.split('\n').map((s) => s.trim()).filter(Boolean));
  }

  /** L'ultimo commit si può riscrivere se è quello che la scheda ha visto e se non è in un ramo remoto. Torna i suoi genitori. */
  async function ultimoCommitRiscrivibile(cartella, base, commit) {
    if (!base) throw new GitServiceError('There is no commit yet', 'GIT_NOTHING_TO_COMMIT');
    if (typeof commit !== 'string' || commit !== base.commit) {
      throw new GitServiceError('The last commit has changed since the tab showed it: look again and try again', 'GIT_HEAD_CHANGED');
    }
    const locali = await nonInviati(cartella, 1);
    if (!locali.has(commit)) throw new GitServiceError('The last commit has already been pushed: rewriting it would change other people’s history', 'GIT_COMMIT_PUSHED');
    const genitori = await git(cartella, ['log', '-1', '--no-color', '--format=%P', commit]);
    const elenco = genitori.stdout.trim();
    return elenco === '' ? 0 : elenco.split(/\s+/u).length;
  }

  async function ramiInterni(cartella) {
    const esito = await git(cartella, ['for-each-ref', '--format=%(refname:short)%1f%(objectname:short)%1f%(upstream:short)%1f%(HEAD)', 'refs/heads']);
    return esito.stdout.split('\n').filter(Boolean).map((riga) => {
      const [nome, commit, riferimento, testa] = riga.split('\x1f');
      return { nome, commit, riferimento: riferimento || null, corrente: testa === '*' };
    });
  }

  async function accantonatiInterni(cartella) {
    const esito = await git(cartella, ['stash', 'list', '--no-color', '--format=%gd%x1f%H%x1f%cI%x1f%s']);
    return esito.stdout.split('\n').filter(Boolean).map((riga) => {
      const [rif, commit, data, messaggio] = riga.split('\x1f');
      const indice = Number(/\{(\d+)\}/u.exec(rif)?.[1] ?? NaN);
      return { indice, commit, data, messaggio };
    });
  }

  async function voceAccantonata(cartella, indice, commit) {
    if (!Number.isInteger(indice) || indice < 0 || indice > 10_000) throw new GitServiceError('Invalid stash entry', 'GIT_STASH_CHANGED');
    const elenco = await accantonatiInterni(cartella);
    const voce = elenco.find((v) => v.indice === indice);
    if (!voce || typeof commit !== 'string' || voce.commit !== commit) {
      throw new GitServiceError('What is stashed has changed since the tab showed it: look again', 'GIT_STASH_CHANGED');
    }
    return `stash@{${indice}}`;
  }

  /** Il rifiuto di un cambio di ramo, per nome: modifiche che si perderebbero, o altro. */
  function erroreDelCambio(esito) {
    const detto = `${esito.stdout}${esito.stderr}`;
    if (/would be overwritten|Please commit your changes or stash them/iu.test(detto)) {
      return new GitServiceError('There are changes that switching branch would overwrite: commit or stash them first', 'GIT_SWITCH_BLOCKED');
    }
    return new GitServiceError(String(esito.stderr || '').trim() || 'git did not switch branch', 'GIT_COMMAND_FAILED');
  }
}

/**
 * Ogni porta risponde nella stessa forma del resto del server
 * (`{erroreAvvio, code}`, come `terminal-registry.mjs`), così `http-app.mjs`
 * la traduce senza sapere niente di git.
 * ⛔ Un errore che NON è nostro non diventa un codice inventato: resta
 * `GIT_COMMAND_FAILED`, che http-app mappa a 500 — mai un 200 con un esito
 * finto.
 */
function rifiuto(errore) {
  if (errore instanceof GitServiceError) return { erroreAvvio: errore.message, code: errore.code };
  if (typeof errore?.code === 'string' && errore.code.startsWith('PROCESS_POLICY')) {
    return { erroreAvvio: 'git command refused by the process policy', code: 'GIT_COMMAND_FAILED' };
  }
  if (typeof errore?.code === 'string' && (errore.code === 'CWD_NOT_ALLOWED' || errore.code === 'CWD_REQUIRED' || errore.code === 'CWD_NOT_FOUND' || errore.code === 'EXECUTABLE_NOT_ALLOWED')) {
    return { erroreAvvio: 'Working folder not authorized for git', code: 'GIT_COMMAND_FAILED' };
  }
  return { erroreAvvio: errore?.message || 'git failed', code: 'GIT_COMMAND_FAILED' };
}
