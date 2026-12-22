/**
 * pty-terminal.mjs — Terminale REALE, ledger in
 * `.claude/LEDGER-TERMINALE-REALE.md`. Owner, 28/8: *"deve essere un
 * terminale vero e proprio bash [...] che non ha limiti [...] usabile
 * dall'utente con le sue dita umane"* — non il log a righe dei comandi
 * dell'agente (quello resta, invariato, nel tool-call della chat).
 *
 * Ricerca fatta prima di scrivere: su Windows (dove non esiste
 * un primitivo PTY POSIX nativo), lo stato dell'arte monta Git Bash dentro
 * una PTY vera — la stessa strategia adottata da altri strumenti dello
 * stesso tipo.
 * Verificato empiricamente su QUESTA macchina (non presunto): `node-pty`
 * include il prebuild `win32-x64` DENTRO il pacchetto npm (zero
 * compilazione), Git Bash è installato
 * (`C:\Program Files\Git\bin\bash.exe`, lo stesso binario che questa
 * sessione usa per il proprio tool Bash), e una sonda reale
 * (`pty.spawn` + un comando scritto come keystroke) ha prodotto un
 * prompt MINGW64 vero con sequenze ANSI vere.
 *
 * ⛔ Questo modulo NON impone timeout, non tronca l'output, non ha una
 * allowlist di comandi — a differenza di `eseguiComandoSandboxato`
 * (l'attrezzo `shell` dato in mano a un MODELLO): qui la shell è in
 * mano al proprietario della macchina, "non ha limiti" per richiesta
 * esplicita.
 */
import { chiaveDelPrompt, continuaIlPrompt, creaRigaKali, ecoInFondo, ecoTornato, leggeSegretoSenzaPrompt, NASCOSTE_DI_FILA_MASSIME, NASCOSTE_TOTALI_MASSIME, promptDiSegreto, promptNelPezzo, stampaDellUtente, ultimoPromptIn } from './kernel/riga-kali.mjs';
import { SEGRETO_OSCURATO } from './forme-di-segreto.mjs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';

import { ambienteSenzaVariabiliDelServer } from './ambiente-solo-server.mjs';
import { sceltaShellKali } from './kernel/console-kali.mjs';

/** ⛔ Solo win32: `existsFn` iniettabile per i test, mai una vera ricerca su disco lì. */
const PERCORSI_GIT_BASH_WINDOWS = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
];

/**
 * Tetto del backlog **PER SCHEDA** — un replay alla riconnessione, non uno
 * storico infinito.
 *
 * ⛔⛔ W1-01 (05/9): verificato che il tetto è per voce del registro e non
 * globale (`voce.byteBacklog` vive dentro la singola voce), perché con più
 * schede per sessione un tetto globale farebbe sparire il backlog di una
 * scheda quando ne parla un'altra. Il numero è **200.000 byte per scheda**:
 * dichiarato, non infinito. Stessa disciplina di VS Code, che limita lo
 * scrollback ripristinato di una sessione persistente con
 * `terminal.integrated.persistentSessionScrollback` (default **100 righe**,
 * code.visualstudio.com/docs/terminal/advanced, letto il 05/09/2026) invece di
 * rigiocare tutto. ⛔ E il backlog DEVE stare qui: `node-pty` non tiene
 * scrollback proprio — lo scrollback vive in xterm, lato client, e un F5 lo
 * azzera (ricerca 05/09/2026).
 */
export const BACKLOG_MASSIMO_BYTE = 200_000;

/*
 * ⛔ 14/09 (F04 della review, riprodotto): il tetto NON si rispettava con un solo pezzo — il vecchio ciclo si fermava a
 *   `backlog.length > 1`, quindi un `cat` di un file grosso lasciava in memoria un elemento da megabyte PER SCHEDA, e
 *   il numero dichiarato qui sopra («200.000 byte per scheda, dichiarato, non infinito») era falso proprio nel caso che
 *   conta. Adesso l'ultimo pezzo si TAGLIA, e si tiene la CODA: è quella che la scheda deve rivedere al rientro.
 * ⛔ Il taglio è sui byte UTF-8, mai sui caratteri: si entra da destra e si scavalcano i byte di continuazione
 *   (`10xxxxxx`), perché una sequenza multi-byte spezzata arriverebbe a xterm come `�` — cioè il backlog
 *   consegnerebbe caratteri che la shell non ha mai scritto.
 */
function limitaBacklog(voce) {
  while (voce.byteBacklog > BACKLOG_MASSIMO_BYTE && voce.backlog.length > 1) {
    voce.byteBacklog -= Buffer.byteLength(voce.backlog.shift(), 'utf8');
  }
  if (voce.byteBacklog <= BACKLOG_MASSIMO_BYTE || voce.backlog.length === 0) return;
  const ultimo = Buffer.from(voce.backlog[0], 'utf8');
  let taglio = ultimo.length - BACKLOG_MASSIMO_BYTE;
  while (taglio < ultimo.length && (ultimo[taglio] & 0xc0) === 0x80) taglio += 1;
  const coda = ultimo.subarray(taglio).toString('utf8');
  voce.backlog[0] = coda;
  voce.byteBacklog = Buffer.byteLength(coda, 'utf8');
}

/** Una PTY disconnessa da più di così viene chiusa dal reaper — pulizia di schede mai più tornate, non un limite sulla shell viva. */
export const MINUTI_PRIMA_DI_CHIUDERE_PTY_ORFANA = 10;

/*
 * ⛔⛔⛔ CLI-REQ-04 (17/09/2026) — L'AMBIENTE DELLA SHELL DELLA PERSONA.
 *
 * Fino a oggi `apri` passava `env: process.env`, cioè l'ambiente INTERO del server. Dentro ci
 * sono il token di loopback a 64 esadecimali che protegge TUTTA la nostra API locale e la chiave
 * privata che firma le ricevute (`desktop/runtime.mjs:47-60`, `src/config.mjs:601` e `:625-627`).
 * Un `npm install` con i suoi script di installazione, o un attrezzo scaricato, lanciato dalla
 * persona in questa scheda poteva leggerli e usarli.
 *
 * ⛔ Ricerca prima di scrivere, 17/09/2026: la documentazione di `node:child_process`
 * (nodejs.org/api/child_process.html) dichiara `env` con default `process.env`, cioè l'eredità
 * INTERA è il comportamento predefinito e va disfatta a mano; lo stato dell'arte sui segreti in
 * Node (nodejs-security.com/blog/do-not-use-secrets-in-environment-variables-and-here-is-how-to
 * -do-it-better) chiama l'eredità automatica una violazione del minimo privilegio.
 *
 * ⛔ L'elenco e la funzione NON vivono più qui: stanno in `ambiente-solo-server.mjs`, perché dal
 * secondo giro il browser di sistema (`browser-vivo.mjs`) ha lo stesso bisogno e due copie
 * divergerebbero al primo segreto nuovo. Lì stanno anche il perché dell'elenco CHIUSO e la
 * misura che mostra che D-10E NON copre già questi nomi.
 *
 * ⛔ L'ELENCO DEI PUNTI CHE AVVIANO PROCESSI CON L'AMBIENTE INTERO — cioè chi altri ha questo
 * stesso difetto, quanto è coperto e quanto no — sta in
 * `.claude/ELENCO-SPAWN-AMBIENTE-2026-09-17.md`, misurato il 17/09/2026. Chi tocca questa riga
 * lo rilegga: una cura su una sola strada non chiude la classe.
 */
export { VARIABILI_DEL_SERVER_DICHIARATE_INNOCUE, VARIABILI_SOLO_DEL_SERVER } from './ambiente-solo-server.mjs';

/** Il nome con cui questo modulo ha sempre esposto la funzione: una sola implementazione, due nomi. */
export const ambienteDelTerminale = ambienteSenzaVariabiliDelServer;

/**
 * Sceglie la shell reale da lanciare. Su Windows: Git Bash se esiste
 * — altrimenti `cmd.exe`, ma
 * DICHIARATO (`enforcement:'cmd-fallback'`), mai un fallback silenzioso
 * spacciato per bash (stesso principio "onestà sull'enforcement" già
 * in uso per l'attrezzo `shell` dell'agente). Su POSIX: `$SHELL` o
 * `/bin/bash`.
 */
export function sceltaShell(deps = {}) {
  const platform = deps.platform ?? process.platform;
  const existsFn = deps.existsFn ?? existsSync;
  const env = deps.env ?? process.env;
  if (platform === 'win32') {
    const percorsi = deps.percorsiGitBash ?? PERCORSI_GIT_BASH_WINDOWS;
    const gitBash = percorsi.find((percorso) => existsFn(percorso));
    if (gitBash) return { comando: gitBash, argomenti: ['--login', '-i'], enforcement: 'git-bash' };
    return { comando: 'cmd.exe', argomenti: [], enforcement: 'cmd-fallback' };
  }
  return { comando: env.SHELL || '/bin/bash', argomenti: ['-l'], enforcement: 'posix-shell' };
}

/**
 * Codifica/decodifica del framing binario sulla WebSocket — un byte di
 * comando in testa, mai lo stream incapsulato in JSON (corromperebbe le
 * sequenze ANSI/di controllo — guardia raccolta in ricerca:
 * xtermjs.org/docs/guides/flowcontrol). `0` = dati grezzi (tastiera
 * umana → PTY, o PTY → schermo). `1` = controllo JSON (resize, o
 * l'evento di uscita della shell).
 */
export const TIPO_FRAME_DATI = 0;
export const TIPO_FRAME_CONTROLLO = 1;

export function codificaFrame(tipo, payload) {
  const corpo = typeof payload === 'string' ? Buffer.from(payload, 'utf8') : payload;
  return Buffer.concat([Buffer.from([tipo]), corpo]);
}

/** AL CONTRARIO — un frame vuoto o con un tipo ignoto torna `null`, mai un crash. */
export function decodificaFrame(dati) {
  const buf = Buffer.isBuffer(dati) ? dati : Buffer.from(dati);
  if (buf.length === 0) return null;
  const tipo = buf[0];
  if (tipo !== TIPO_FRAME_DATI && tipo !== TIPO_FRAME_CONTROLLO) return null;
  return { tipo, payload: buf.subarray(1) };
}

/**
 * Registro delle PTY vive, per id. Una riconnessione sullo STESSO id
 * riaggancia la PTY viva invece di aprirne una seconda (un F5 non perde la
 * shell) — stesso principio del `Last-Event-ID` già in uso per SSE, qui
 * applicato a una PTY invece che a un run dell'agente.
 *
 * ⛔⛔ W1-01 (05/9) — l'id NON è più il `sessionId`: è il **`terminalId`**, e
 * una sessione può averne più d'uno. Chi decide quali id esistono, a quale
 * sessione appartengono e in quale cartella si aprono è
 * `terminal-registry.mjs`; questo file non autorizza niente, tiene solo in
 * vita le PTY. ⇒ Ogni id ha la sua voce, quindi la sua PTY, il suo backlog e
 * i suoi ascoltatori: due schede della stessa sessione **non condividono
 * I/O**, ed è il criterio della riga (provato in `pty-terminal.test.mjs`).
 */
/*
 * 11/10/2026 notte — `node-pty` SI CARICA SOLO QUANDO SI APRE UN TERMINALE. È un modulo nativo senza build per android-arm64:
 * importato in cima a questo file faceva morire l'intero server all'avvio sul Pad (misura della sessione mobile, server r4 in una
 * cartella di prova). Il Terminale è una funzione; il server è tutto il resto. ⇒ `require` sincrono al primo `apri` (`apri` è
 * sincrona), memorizzato; se il modulo non c'è, il Terminale risponde TERMINAL_UNAVAILABLE e il server vive.
 */
const richiedi = createRequire(import.meta.url);
let nodePty = null;
function spawnPty(comando, argomenti, opzioni) {
  // ⛔ CLI-REQ-04: mai l'ambiente intero del server — chi chiama deve dichiararlo (`apri` passa `ambienteFn()`).
  if (!opzioni?.env) throw Object.assign(new Error('The terminal needs a declared environment.'), { code: 'TERMINAL_UNAVAILABLE' });
  if (!nodePty) {
    try { nodePty = richiedi('node-pty'); }
    catch (causa) { throw Object.assign(new Error('The terminal is not available on this system.', { cause: causa }), { code: 'TERMINAL_UNAVAILABLE' }); }
  }
  return nodePty.spawn(comando, argomenti, { ...opzioni, env: opzioni.env });
}

export function creaRegistroTerminali(deps = {}) {
  const spawnPtyFn = deps.spawnPtyFn ?? spawnPty;
  const sceltaShellFn = deps.sceltaShellFn ?? sceltaShell;
  const ambienteFn = deps.ambienteFn ?? ambienteDelTerminale; // ⛔ CLI-REQ-04: iniettabile per i test.
  const clock = deps.clock ?? (() => Date.now());
  /*
   * ⛔⛔ TALOS Cyber B4 (16/12/2026, PIANO-CYBER-B-KALI.md «B4»): la scelta «kali» apre la Console Kali (kernel/console-kali.mjs) SOLO
   *   con le funzioni cyber accese e con un registro firmato (kernel/registro-kali.mjs): senza registro nessuna riga partirebbe con la
   *   sua voce, quindi la console non si apre. Senza un ambito verificato la console entra nel solo laboratorio.
   */
  const funzioniCyberAcceseFn = deps.funzioniCyberAcceseFn ?? (() => false);
  const ambitoKaliFn = deps.ambitoKaliFn ?? (() => null);
  const sceltaShellKaliFn = deps.sceltaShellKaliFn ?? ((opzioni) => sceltaShellKali(opzioni));
  const registroKali = deps.registroKali ?? null;
  /** @type {Map<string, any>} */
  const terminali = new Map();

  function apri({ id, cartella, cols = 80, rows = 24, tipo = 'shell' }) {
    const esistente = terminali.get(id);
    if (esistente && !esistente.chiusa) {
      esistente.ultimaDisconnessioneMs = null;
      return esistente;
    }
    if (tipo !== 'shell' && tipo !== 'kali') throw Object.assign(new Error('Unknown terminal type.'), { code: 'QUERY_INVALID' });
    if (tipo === 'kali' && funzioniCyberAcceseFn() !== true) {
      throw Object.assign(new Error('The Kali console needs the cyber features turned on.'), { code: 'KALI_CYBER_SPENTA' });
    }
    if (tipo === 'kali' && typeof registroKali?.registra !== 'function') {
      throw Object.assign(new Error('The Kali console needs its signed log.'), { code: 'KALI_REGISTRO_ASSENTE' });
    }
    const scelta = tipo === 'kali' ? sceltaShellKaliFn({ ambito: ambitoKaliFn(), chiamante: 'persona' }) : sceltaShellFn();
    const handle = spawnPtyFn(scelta.comando, scelta.argomenti, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd: cartella,
      env: ambienteFn(), // ⛔ CLI-REQ-04 (17/09/2026): mai `process.env` intero — vedi VARIABILI_SOLO_DEL_SERVER.
    });
    const voce = {
      id,
      handle,
      enforcement: scelta.enforcement,
      comando: scelta.comando, // 06/9 B1: il nome della shell arriva alla scheda
      backlog: [],
      byteBacklog: 0,
      ultimaDisconnessioneMs: null,
      chiusa: false,
      ascoltatori: new Set(),
      tipo,
      destinazione: scelta.destinazione ?? null,
      disciplina: null,
      codaUscita: '',
      promptTagliato: '', // giro 10 (V9-5): l'ultimo prompt di segreto su cui l'uscita si e fermata (in fondo a un pezzo), rimesso davanti alla coda
      promptAlPrimoTasto: null, // giro 9 (R1): il prompt letto al primo tasto della riga, tenuto fino all'Invio
      tasti: '', // giro 8 (K2-h/i): tutto il testo battuto dall'ultimo Invio, anche cancellato (un prompt battuto non e un prompt)
      ultimoComando: '', // giro 7: l'ultima riga (`read -s` chiede la riga dopo senza prompt; echo/printf stampano prompt finti)
      stessoPrompt: '', // giro 8: il testo dell'ultimo prompt vero a cui si e risposto
      nascosteDiFila: 0, // giro 8: risposte di fila allo STESSO prompt; oltre NASCOSTE_DI_FILA_MASSIME col segno possibile-abuso
      rigaUscita: '', // giro 11 (V10-1): la riga d'uscita lasciata aperta dall'ultimo pezzo (grezza, al piu 600 caratteri)
      promptInCorso: false, // giro 11 (V10-2): il prompt armato e la riga in corso (niente a capo dopo)
      promptContinuato: false, // giro 11 (V10-2): l'uscita, prima di ogni tasto, ha aggiunto testo sulla riga del prompt armato
      nascosteTotali: 0, // giro 10 (V9-3): righe nascoste di fila con qualsiasi prompt; oltre NASCOSTE_TOTALI_MASSIME col segno
      uscitaRiga: '', // giro 6 (K2): l'uscita da quando la riga e partita vuota (l'eco dei tasti sta qui: solo per il segno con-eco)
      rigaPrima: '', // la riga com'era prima del pezzo che si sta passando (gia inoltrata: il suo eco si puo vedere)
      hashDaUltimaRiga: tipo === 'kali' ? createHash('sha256') : null,
    };
    /* giro 8 (K2, verifica 7): all'Invio si classifica il prompt di segreto mostrato dopo l'ultimo Invio (riga-kali.mjs,
       promptDiSegreto). Prompt VERO (ultima riga, o `read -s` nel comando prima): la risposta si nasconde sempre, senza tetto
       (sudo sbagliata + passwd, ssh-keygen -p). DUBBIO (righe dopo il prompt che non sono un prompt, prompt stampato da echo/printf
       dell'utente, lo stesso prompt piu di 3 volte di fila come un PS1 finto): si nasconde col segno possibile-abuso, mai in
       chiaro. Niente prompt, prompt battuto dall'utente o seguito da un altro prompt (la shell): comando in chiaro. Ctrl-C non
       chiude il prompt: lo chiude solo il prompt nuovo che il programma o la shell stampano (D3) */
    if (tipo === 'kali') voce.disciplina = creaRigaKali({ nascosta: (comando) => {
      const gia = [...voce.rigaPrima]; voce.rigaPrima = '';
      /* giro 9 (verifica 8, R1): il prompt si legge anche al PRIMO tasto della riga (scrivi, sotto) e vale il piu prudente dei
         due: le stelline di sudo pwfeedback, una riga di job, la risposta lunga che va a capo o che contiene «Password:» non
         cambiano piu un prompt vero in false */
      const pInvio = promptDiSegreto(codaConTaglio(voce), comando, voce.tasti);
      const pTasto = voce.promptAlPrimoTasto ?? { tipo: false };
      const p = PRUDENZA[pTasto.tipo] >= PRUDENZA[pInvio.tipo] ? pTasto : pInvio;
      /* giro 11 (V10-2): il dubbio viene SOLO dal prompt armato che l'uscita ha continuato prima di ogni tasto (`password: valore`
         di un cat a pezzi da 1 byte o sul bordo dei 4096) e l'eco della riga e tornata in fondo: e una shell, non un segreto */
      const soloArmato = p.tipo === 'dubbio' && voce.promptContinuato && ecoInFondo(voce.codaUscita, comando)
        && promptDiSegreto(voce.codaUscita, comando, voce.tasti).tipo === false;
      const prima = voce.ultimoComando;
      voce.codaUscita = ''; voce.promptTagliato = ''; voce.promptAlPrimoTasto = null; voce.tasti = ''; voce.ultimoComando = '';
      voce.promptInCorso = false; voce.promptContinuato = false; voce.rigaUscita = '';
      if (comando === '') return false;
      voce.ultimoComando = comando;
      let tipoP = leggeSegretoSenzaPrompt(prima) ? 'vero' : soloArmato ? false : p.tipo;
      if (!tipoP) { voce.stessoPrompt = ''; voce.nascosteDiFila = 0; voce.nascosteTotali = 0; return false; }
      /* giro 9 (R2): anche le righe nascoste da read -s contano per il tetto, e le cifre del prompt non contano (PS1 con \#) */
      /* giro 10 (V9-3): la chiave e la sola parola di segreto (PS1 con lettere a caso o \w), e c'e un tetto per tutte le chiavi */
      const chiave = leggeSegretoSenzaPrompt(prima) ? '\u0000read -s' : chiaveDelPrompt(p.parola);
      voce.nascosteTotali += 1;
      if (chiave === voce.stessoPrompt) voce.nascosteDiFila += 1; else { voce.stessoPrompt = chiave; voce.nascosteDiFila = 1; }
      if (tipoP === 'vero' && p.tipo === 'vero' && !leggeSegretoSenzaPrompt(prima) && stampaDellUtente(prima)) tipoP = 'dubbio';
      if (voce.nascosteDiFila > NASCOSTE_DI_FILA_MASSIME || voce.nascosteTotali > NASCOSTE_TOTALI_MASSIME) tipoP = 'dubbio';
      if (tipoP === 'dubbio') return 'abuso';
      let n = 0;
      for (const c of comando) { if (c !== gia[n]) break; n += 1; }
      return n > 0 && ecoTornato(voce.uscitaRiga, gia.slice(0, n).join('')) ? 'con-eco' : true;
    } });
    handle.onData((dati) => {
      voce.hashDaUltimaRiga?.update(String(dati), 'utf8');
      if (voce.tipo === 'kali') {
        const testo = String(dati);
        const coda = `${voce.codaUscita}${testo}`;
        /* giro 10 (V9-2, V9-4, V9-5): il prompt si cerca dove il cursore aspetta, in fondo a ogni pezzo (al piu 600 caratteri,
           niente ReDoS); vale fino all'Invio anche quando un job lo spinge fuori dai 1024, a cavallo o a pezzi da 1 byte.
           Giro 11 (V10-1): e in ogni riga chiusa del pezzo (prompt + a capo + job nella stessa lettura, promptNelPezzo) */
        const aCapo = testo.search(/[\r\n]/u);
        if (voce.promptInCorso && voce.tasti === '' && continuaIlPrompt(aCapo < 0 ? testo : testo.slice(0, aCapo))) voce.promptContinuato = true;
        const nelPezzo = aCapo < 0 ? '' : promptNelPezzo(voce.rigaUscita, testo);
        const fine = Math.max(testo.lastIndexOf('\r'), testo.lastIndexOf('\n'));
        voce.rigaUscita = fine < 0 ? `${voce.rigaUscita}${testo}`.slice(-600) : testo.slice(fine + 1).slice(-600);
        if (aCapo >= 0) voce.promptInCorso = false;
        const inFondo = ultimoPromptIn(coda);
        if (nelPezzo || inFondo) { voce.promptTagliato = inFondo || nelPezzo; voce.promptContinuato = false; }
        if (inFondo) voce.promptInCorso = voce.rigaUscita.trim() !== '';
        voce.codaUscita = coda.slice(-1024);
        voce.uscitaRiga = `${voce.uscitaRiga}${String(dati)}`.slice(-8192);
      }
      voce.backlog.push(dati);
      voce.byteBacklog += Buffer.byteLength(dati, 'utf8');
      limitaBacklog(voce);
      for (const ascolta of voce.ascoltatori) ascolta({ tipo: 'dati', dati });
    });
    handle.onExit(({ exitCode, signal }) => {
      voce.chiusa = true;
      if (voce.tipo === 'kali') {
        try { registraRigaKali(voce, '', `uscita:${exitCode ?? signal ?? 'sconosciuta'}`); } catch { /* il registro rotto si vede alla verifica */ }
      }
      for (const ascolta of voce.ascoltatori) ascolta({ tipo: 'uscita', exitCode, signal });
    });
    terminali.set(id, voce);
    return voce;
  }

  /*
   * Una voce per riga: `hashUscita` copre l'uscita mostrata DOPO la riga prima e fino a questa (cioè l'esito della riga prima), e
   *   all'uscita della shell una voce finale copre il resto: ogni byte mostrato sta in una voce sola, e una riga non parte mai prima
   *   della sua voce (se il registro non scrive, la riga non arriva alla shell).
   */
  /** Giro 9: la coda dell'uscita col prompt di segreto rimesso davanti (riga a se; giro 10: l'ultimo su cui l'uscita si e fermata). */
  function codaConTaglio(voce) { return voce.promptTagliato ? `${voce.promptTagliato}\n${voce.codaUscita}` : voce.codaUscita; }
  const PRUDENZA = { vero: 2, dubbio: 1, false: 0 };

  function registraRigaKali(voce, comando, esito) {
    const hashUscita = voce.hashDaUltimaRiga.copy().digest('hex');
    registroKali.registra({ chi: 'persona', via: 'pc', comando, bersaglio: voce.destinazione, esito, hashUscita });
    voce.hashDaUltimaRiga = createHash('sha256'); // solo dopo una voce scritta: l'uscita non registrata resta nella voce dopo
  }

  /*
   * ⛔ Cura B4R2: la console Kali passa dalla disciplina di riga (kernel/riga-kali.mjs): la voce porta il COMANDO che la shell
   *   esegue (dopo frecce, incolla, Backspace), mai i tasti; Ctrl-O e ogni tasto che esegue passano dalla stessa voce; i tasti che
   *   cambierebbero la riga senza che il backend lo sappia (Tab, Ctrl-K, frecce di lato…) non arrivano alla shell. Se il registro
   *   non scrive, da quel punto non parte niente (lancia).
   */
  function scrivi(id, dati) {
    const voce = terminali.get(id);
    if (!voce) return;
    if (voce.tipo !== 'kali') { voce.handle.write(dati); return; }
    /* giro 8: il prompt si legge all'Invio (nascosta, sopra); qui si tengono i tasti battuti e l'uscita della riga per l'eco */
    if (voce.disciplina.riga === '') { voce.uscitaRiga = ''; voce.promptAlPrimoTasto = promptDiSegreto(codaConTaglio(voce), '', voce.tasti); }
    voce.tasti = `${voce.tasti}${String(dati)}`.slice(-8192);
    voce.rigaPrima = voce.disciplina.riga;
    eseguiPassi(id, voce, voce.disciplina.passa(String(dati)));
  }

  function eseguiPassi(id, voce, passi) {
    let campanello = false;
    try {
      for (let i = 0; i < passi.length; i += 1) {
        const [passo, testo, segreta] = passi[i];
        if (passo === 'voce') {
          const nascosta = segreta === true || segreta === 'con-eco' || segreta === 'abuso'; // giro 8: l'abuso si nasconde col segno
          const esito = segreta === 'con-eco' ? 'inviata:segreto-con-eco' : segreta === 'abuso' ? 'inviata:possibile-abuso' : 'inviata';
          try { registraRigaKali(voce, nascosta ? SEGRETO_OSCURATO : testo, esito); voce.codaUscita = ''; voce.promptTagliato = ''; voce.promptInCorso = false; voce.promptContinuato = false; voce.rigaUscita = ''; }
          catch (e) { voce.handle.write('\x15'); throw e; } // lancia ⇒ niente Invio; la riga della shell si cancella (resta uguale alla nostra, vuota)
        }
        else if (passo === 'scrivi') voce.handle.write(testo);
        else campanello = true;
      }
    } finally {
      if (campanello) for (const ascolta of voce.ascoltatori) ascolta({ tipo: 'dati', dati: '\x07' });
    }
  }

  function ridimensiona(id, cols, rows) {
    const voce = terminali.get(id);
    if (voce && !voce.chiusa && cols > 0 && rows > 0) voce.handle.resize(cols, rows);
  }

  /*
   * ⛔ 14/09 (F05 della review, riprodotto): una scheda che si stacca NON rende orfana una PTY che un'ALTRA finestra sta
   *   ancora guardando. Prima il timbro si metteva comunque, e dieci minuti dopo il reaper uccideva un terminale vivo
   *   sotto gli occhi di chi lo stava usando — difetto che il lavoro a due finestre di oggi rende tutt'altro che teorico.
   *   Il timbro lo mette solo l'ULTIMO che se ne va; se resta qualcuno, si azzera.
   */
  function segnaDisconnesso(id) {
    const voce = terminali.get(id);
    if (voce) voce.ultimaDisconnessioneMs = voce.ascoltatori.size === 0 ? clock() : null;
  }

  /** Chiusura esplicita (mai implicita): l'owner chiude la scheda del terminale dalla UI. */
  function chiudiForzato(id) {
    const voce = terminali.get(id);
    if (!voce) return;
    try { voce.handle.kill(); } catch { /* già morta, nulla da fare */ }
    terminali.delete(id);
  }

  /**
   * Chiude solo le PTY orfane da più di `MINUTI_PRIMA_DI_CHIUDERE_PTY_ORFANA`
   * — mai quelle ancora attaccate a un client (`ultimaDisconnessioneMs`
   * nullo finché una WS resta aperta), mai per un tetto di tempo sulla
   * shell VIVA.
   */
  function reap() {
    const ora = clock();
    for (const [id, voce] of terminali) {
      // ⛔ 14/09 (F05): «orfana» vuol dire che NESSUNO la guarda — il timbro da solo non basta, perché un'altra finestra
      //   può essersi riagganciata nel frattempo. Due condizioni, non una.
      const orfanaScaduta = voce.ascoltatori.size === 0
        && voce.ultimaDisconnessioneMs !== null
        && ora - voce.ultimaDisconnessioneMs > MINUTI_PRIMA_DI_CHIUDERE_PTY_ORFANA * 60_000;
      if (voce.chiusa || orfanaScaduta) {
        try { voce.handle.kill(); } catch { /* già morta */ }
        terminali.delete(id);
      }
    }
  }

  /**
   * ⭐ W1-01 (05/9) — lo stato di UNA PTY, senza esporre la voce mutabile del
   * registro fuori da qui (stesso principio di `cartellaDi` in
   * `session-registry.mjs`). Serve all'elenco delle schede per dire «shell
   * viva» / «shell già uscita»: `null` significa «nessuna PTY per questo id»,
   * che è un terzo fatto e non si confonde con `{viva:false}`.
   */
  function stato(id) {
    const voce = terminali.get(id);
    if (!voce) return null;
    return { viva: !voce.chiusa, enforcement: voce.enforcement, byteBacklog: voce.byteBacklog };
  }

  /**
   * ⭐⭐⭐ Come `apri`, ma DICE se ha ripreso una PTY viva o ne ha aperta una
   * nuova.
   *
   * ⛔ Serve perché da fuori le due cose sono indistinguibili: il ponte
   * rigioca il backlog in entrambi i casi, e una PTY appena creata ha backlog
   * vuoto — che è anche l'aspetto di una shell viva che non ha ancora
   * stampato niente. Dedurlo dall'assenza di backlog è un indovinello, non una
   * misura, e l'interfaccia finiva per dire «riconnesso» senza poter sapere se
   * la shell della persona fosse sopravvissuta. Lo stato dell'arte separa
   * l'identità della CONNESSIONE da quella della SESSIONE e fa dichiarare al
   * server se ha davvero ripreso (un pattern noto come "connection state
   * recovery", ricerca del 05/09/2026: websocket.org/guides/reconnection/).
   *
   * ⛔ La risposta viene dallo STESSO controllo che fa `apri` («la voce esiste
   * e non è chiusa»), letto un attimo prima: non è una seconda verità che può
   * divergere dalla prima. Fra la lettura e la chiamata non c'è `await`.
   *
   * @returns {{voce:object, ripresa:boolean}} `ripresa:false` significa shell
   *   NUOVA — la prima volta in assoluto, oppure dopo che il reaper ha chiuso
   *   quella di prima.
   */
  function apriDichiarando({ id, cartella, cols, rows, tipo }) {
    const esistente = terminali.get(id);
    const ripresa = Boolean(esistente && !esistente.chiusa);
    return { voce: apri({ id, cartella, cols, rows, tipo }), ripresa };
  }

  return {
    apri, apriDichiarando, scrivi, ridimensiona, segnaDisconnesso, chiudiForzato, reap, stato,
    /** ⛔ Solo per i test — mai usato dal codice di produzione. */
    _terminali: terminali,
  };
}
