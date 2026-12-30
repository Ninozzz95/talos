import { createServer } from 'node:net';
import { randomInt, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFile, spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function risolviPercorsi({ appPath, isPackaged = false, resourcesPath, harnessDir } = {}) {
  if (!isAbsolute(appPath ?? '')) throw new Error('Percorso app assoluto richiesto.');
  if (harnessDir && !isAbsolute(harnessDir)) throw new Error('Il percorso dichiarato deve essere assoluto.');
  if (isPackaged && !harnessDir && !isAbsolute(resourcesPath ?? '')) throw new Error('Percorso risorse assente.');
  const root = harnessDir || (isPackaged ? join(resourcesPath, 'harness-ui') : dirname(appPath));
  const localRuntime = isPackaged && !harnessDir ? Object.freeze({
    cpu: join(resourcesPath, 'local-runtime', 'cpu', 'llama-server.exe'),
    vulkan: join(resourcesPath, 'local-runtime', 'vulkan', 'llama-server.exe'),
  }) : undefined;
  /* Fase B «casa di esecuzione» (owner 01/10/2026, «dentro l'installatore»): Node e rg per Linux, come i runtime di llama. */
  const casaLinux = isPackaged && !harnessDir ? join(resourcesPath, 'casa-linux', 'linux-x64') : undefined;
  /* Decisioni dell'owner 248-249 (05/11/2026): l'aiutante del PC per il computer use viaggia nel pacchetto, con la sua impronta. */
  const aiutantePc = isPackaged && !harnessDir ? join(resourcesPath, 'aiutante-pc', 'cua-driver.exe') : undefined;
  return Object.freeze({ root: resolve(root), server: join(root, 'server.mjs'), bootstrap: join(appPath, 'child-bootstrap.mjs'), localRuntime, casaLinux, aiutantePc });
}

export const MOTIVO_NESSUNA_SCHEDA = 'Nessuna scheda grafica enumerata: uso il processore.';
const OPZIONI_SONDA = Object.freeze({ windowsHide: true, shell: false, timeout: 15000, encoding: 'utf8', maxBuffer: 256 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
/* AVVIO FULMINE (20/12/2026): una scelta sola, due modi di sondare. I passi sono un generatore: ogni `yield` chiede una sonda. */
export function scegliMotoreLocale({ sonda = spawnSync, ...opzioni }) {
  const passi = passiDelMotore(opzioni); let giro = passi.next();
  while (!giro.done) {
    let esito; try { esito = sonda(giro.value.eseguibile, giro.value.args, OPZIONI_SONDA); } catch (error) { esito = { error }; }
    giro = passi.next(esito);
  }
  return giro.value;
}
/** La stessa scelta senza fermare il guscio: il processo della sonda gira per conto suo (stessi argomenti, stesso tetto di 15 secondi). */
export async function scegliMotoreLocaleSenzaFermare({ esegui = execFile, ...opzioni }) {
  const passi = passiDelMotore(opzioni); let giro = passi.next();
  while (!giro.done) {
    const { eseguibile, args } = giro.value; const { stdio, ...come } = OPZIONI_SONDA;
    giro = passi.next(await new Promise(fine => {
      /* `execFile` mette in `code` il codice d'uscita (numero) o il motivo per cui non è partito (testo); una sonda scaduta è `killed` */
      try { esegui(eseguibile, args, come, (error, stdout, stderr) => fine(!error ? { status: 0, stdout, stderr }
        : typeof error.code === 'number' ? { status: error.code, stdout, stderr } : { status: null, error: error.killed ? { code: 'ETIMEDOUT' } : error, stdout, stderr })); }
      catch (error) { fine({ error }); }
    }));
  }
  return giro.value;
}
function* passiDelMotore({ percorsi, env = process.env, preferenza = 'auto' }) {
  if (env.TALOS_LLAMA_SERVER_PATH?.trim()) return { percorso: env.TALOS_LLAMA_SERVER_PATH.trim(), variante: 'personalizzato', dispositivi: [], motivo: 'Percorso imposto esplicitamente in ambiente.' };
  if (!percorsi.localRuntime) return undefined;
  // llama.cpp b10517, common/arg.cpp, consultato 13/09/2026:
  // --list-devices esce 0 ANCHE quando stampa (none).
  const prova = (variante, args) => ({ eseguibile: percorsi.localRuntime[variante], args });
  const manuale = ['vulkan', 'cpu'].includes(preferenza);
  const esito = preferenza === 'cpu' ? null : yield prova('vulkan', ['--list-devices']);
  const dispositivi = esito && !esito.error && esito.status === 0
    ? [...`${esito.stdout ?? ''}\n${esito.stderr ?? ''}`.matchAll(/^\s*Vulkan\d+:\s*(.+?)\s*$/gm)].map(m => m[1].replace(/\s+\(\d+ MiB,.*\)$/, '')) : [];
  if (manuale) return { percorso: percorsi.localRuntime[preferenza], variante: preferenza, dispositivi: preferenza === 'vulkan' ? dispositivi : [],
    motivo: `Scelta manuale: ${preferenza === 'cpu' ? 'processore' : 'scheda grafica (Vulkan)'}${preferenza === 'vulkan' && !dispositivi.length ? '; la sonda non ha confermato dispositivi utilizzabili' : ''}.` };
  if (dispositivi.length) return { percorso: percorsi.localRuntime.vulkan, variante: 'vulkan', dispositivi, motivo: 'La scheda grafica è stata enumerata dal motore incluso.' };
  const cpu = yield prova('cpu', ['--version']);
  if (!cpu.error && cpu.status === 0) {
    return { percorso: percorsi.localRuntime.cpu, variante: 'cpu', dispositivi: [], motivo: esito?.error || esito?.status !== 0 ? 'La verifica della scheda grafica è fallita o è scaduta: uso il processore.' : MOTIVO_NESSUNA_SCHEDA };
  }
  /*
   * Cura B della 0.2.6 (giudice v3122, 03/12/2026): qui c'era un `throw`, e il ciclo di vita lo contava come avvio fallito
   * (`lifecycle.mjs:49`): 5 tentativi, poi «arreso», e TALOS non si apriva nemmeno per chi usa solo modelli online. Successo nella
   * Windows Sandbox, un Windows pulito senza il runtime Visual C++ che `llama-server.exe` importa (VCRUNTIME140, MSVCP140): il
   * caricatore di Windows esce con STATUS_DLL_NOT_FOUND prima del `main`. Ora il motore incluso è un pezzo FACOLTATIVO, come fanno
   * Hermes (`hermes-agent-2026-12-02/pm/packages.py:1494-1498`: un binario senza vcruntime140.dll è «assente» col suo motivo) e pi
   * (`pi-mono-2026-12-02/packages/tui/src/native-platform.ts:40-51`: un aiutante nativo che non si carica spegne solo la sua funzione): il server parte
   * senza motore locale, e il motivo gli arriva da `creaAvvioFiglio`, perché lo dica nel Doctor e nella carta del motore.
   */
  const codiceUscita = Number.isInteger(cpu.status) ? cpu.status >>> 0 : null; // Windows dà un codice a 32 bit: si legge senza segno
  const causa = codiceUscita === DLL_NON_TROVATA ? 'runtime-visual-c' : 'sonda';
  return { percorso: null, variante: 'assente', disponibile: false, dispositivi: [], causa, codiceUscita, errore: typeof cpu.error?.code === 'string' ? cpu.error.code : null,
    motivo: causa === 'runtime-visual-c'
      ? 'Il motore locale incluso non si avvia: manca il runtime Visual C++ (STATUS_DLL_NOT_FOUND). TALOS parte senza motore locale.'
      : `Il motore locale incluso non si avvia (${codiceUscita !== null ? 'codice ' + codiceUscita : cpu.error?.code ?? 'nessun codice'}). TALOS parte senza motore locale.` };
}
/** STATUS_DLL_NOT_FOUND (0xC0000135): il caricatore di Windows non trova una libreria; su un PC pulito è il runtime Visual C++. */
export const DLL_NON_TROVATA = 0xC0000135;
/** Il valore di `TALOS_LOCAL_ENGINE_UNAVAILABLE` per il server (`config.mjs`): la causa e, se c'è, il codice d'uscita della sonda. */
export function motivoDelMotoreAssente(motore) {
  return (motore.causa === 'runtime-visual-c' ? 'runtime-visual-c' : 'sonda') + (Number.isInteger(motore.codiceUscita) ? ':' + motore.codiceUscita : '');
}

function portaValida(port) { return Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== 4174; }

/*
 * L3-8 (owner 13/10/2026, D7: «la ignora e lo scrive nel registro»). Chi ha lavorato da sorgente si ritrova
 * TALOS_OWNER_RUNTIME_MODULE nella sessione di Windows; l'app installata la ereditava e caricava QUEL file (di un checkout
 * qualunque, o il kernel di base) al posto dell'adattatore del suo pacchetto, senza dirlo. Su Windows il nome di una variabile non
 * distingue le maiuscole, ma `creaAvvioFiglio` lavora su una copia semplice: si guardano tutte le grafie.
 * Funzione PURA: legge, non scrive. Una frase per ogni valore ignorato che non sia già l'adattatore del pacchetto.
 */
const NOME_VARIABILE_KERNEL = /^TALOS_OWNER_RUNTIME_MODULE$/i;
function avvisiKernelEreditato(env, adattatore) {
  const stesso = (a, b) => (process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));
  return Object.entries(env)
    .filter(([nome, valore]) => NOME_VARIABILE_KERNEL.test(nome) && typeof valore === 'string' && valore.trim() !== '' && !stesso(valore.trim(), adattatore))
    .map(([, valore]) => 'Kernel: ignorata la variabile TALOS_OWNER_RUNTIME_MODULE ereditata dal sistema (' + valore.trim() + '). L’app installata usa il suo adattatore: ' + adattatore + '.');
}

/* EV-1 (revisione della fusione 029, 16/12/2026): lo SPECCHIO nel guscio di `EVOLUZIONE_NEL_CODICE` (`src/evoluzione/interruttore.mjs`),
   che il guscio impacchettato non può importare (`src/` sta nelle risorse, non in app.asar). Spenta: niente gettone della finestra del PC,
   niente ascolto delle intestazioni (`main.mjs`), niente `--import` di Evolution nel figlio. Che i due valori coincidano lo prova EVV-D3. */
export const EVOLUZIONE_NEL_GUSCIO = false;

export function creaAvvioFiglio({ execPath, percorsi, port, token, reportFile, dataDir, scratchDir, motoreLocale, env = process.env, keyringScope = 'desktop', installata = false, versione = null, segnoAcceso = false, segnoFinestre = [], gettoneFinestraPC = null, evoluzione = EVOLUZIONE_NEL_GUSCIO }) {
  if (!isAbsolute(execPath ?? '')) throw new Error('Percorso eseguibile assoluto richiesto.');
  if (!portaValida(port)) throw new Error('La porta del figlio non è consentita.');
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Credenziale locale non valida.');
  /* EV-1, lotto E: il gettone della finestra di questo PC (`finestra-pc.mjs`), solo su stdin; uno ereditato lo toglie il filtro qui sotto */
  /* Revisione fusione 029, punto 2: a Evolution spenta il gettone non esiste (né controllo, né stdin, né filtro): l'avvio è quello della candidata fa2075d79 */
  const gettone = evoluzione === true ? gettoneFinestraPC : null;
  if (gettone !== null && !/^[a-f0-9]{64}$/.test(gettone ?? '')) throw new Error('Gettone della finestra del PC non valido.');
  if (!['desktop', 'desktop-preview'].includes(keyringScope)) throw new Error('Scope del portachiavi Desktop non valido.');
  const ambiente = Object.fromEntries(Object.entries(env).filter(([k, v]) => v !== undefined && !/^(NODE_OPTIONS|NODE_PATH|TALOS_PACKAGED_NODE|ELECTRON_RUN_AS_NODE|ELECTRON_ENABLE_LOGGING|ELECTRON_LOG_FILE|ELECTRON_NO_ASAR|TALOS_HARNESS_UI_TOKEN|TALOS_SEGNO_ACCESO|TALOS_SEGNO_FINESTRE|TALOS_LOCAL_ENGINE_UNAVAILABLE)$/i.test(k) && !(evoluzione === true && k.toUpperCase() === 'TALOS_FINESTRA_PC') && !(installata && NOME_VARIABILE_KERNEL.test(k))));
  /* Cura B della 0.2.6: il motore incluso non parte su questo PC. Nessun percorso al server (resta senza motore locale, come un clone
     senza `.local-runtime/`), solo il motivo, che vale per QUESTO avvio: uno ereditato lo toglie il filtro dei nomi qui sopra. */
  if (motoreLocale?.disponibile === false) ambiente.TALOS_LOCAL_ENGINE_UNAVAILABLE = motivoDelMotoreAssente(motoreLocale);
  else if (motoreLocale) {
    ambiente.TALOS_LLAMA_SERVER_PATH = motoreLocale.percorso;
    delete ambiente.TALOS_LLAMA_SERVER_DAL_PACCHETTO;
    if (motoreLocale.variante !== 'personalizzato') {
      ambiente.TALOS_LLAMA_SERVER_DAL_PACCHETTO = '1'; // the shell chose a packaged engine: the path is set, but nobody set it by hand (`versione-del-motore.mjs`)
      delete ambiente.TALOS_LLAMA_SERVER_FALLBACK_PATH;
      if (motoreLocale.variante === 'vulkan' && percorsi.localRuntime?.cpu) ambiente.TALOS_LLAMA_SERVER_FALLBACK_PATH = percorsi.localRuntime.cpu;
    }
  }
  /*
   * Black-box hotfix 15/09/2026: the desktop selects a thin adapter in front
   * of the benchmarked kernel. An explicitly configured owner runtime still
   * wins; only the desktop default changes. Mobile and TALOS-BANCO do not pass
   * through this launcher.
   */
  const adattatore = join(percorsi.root, 'src', 'kernel', 'talosHarness.desktop-hotfix.mjs');
  /* L3-8 (owner 13/10/2026, D7): the INSTALLED app does not let what it inherits choose the kernel — the variable is left out
     where the child's variables are built (above), and what was ignored is said (the caller writes `avvisi` to the log).
     From source the explicit choice stays. See `avvisiKernelEreditato`. */
  const avvisi = installata ? avvisiKernelEreditato(env, adattatore) : [];
  if (!ambiente.TALOS_OWNER_RUNTIME_MODULE?.trim()) {
    ambiente.TALOS_OWNER_RUNTIME_MODULE = adattatore;
  }
  Object.assign(ambiente, {
    ELECTRON_RUN_AS_NODE: '1', TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(port),
    /* ⛔ «Gettone sempre» (02/11/2026, condizione del Mobile): il gettone esce dall'ambiente e va dallo stdin (`segreti` qui sotto, `consegnaSegreti`). */
    TALOS_HARNESS_UI_SEGRETI_DA: 'stdin', TALOS_HARNESS_UI_REPORT_FILE: reportFile,
    /* «Segnala un problema» (revisione D del 29/10/2026, F4): `TALOS_SEGNALAZIONE_PROBLEMA` è l'interruttore POSITIVO della seconda
       porta — l'attrezzo `report_problem` esiste solo dove chi ospita il server lo accende (`segnalazioneAccesaDallAmbiente`); il Pad e
       «Codice in casa» no. ⛔ Il commento sta SOPRA la riga: un commento fra una virgola e il nome lo nasconde alla guardia CLI-REQ-04. */
    TALOS_DESKTOP_DATA_DIR: dataDir, TALOS_SEGNALAZIONE_PROBLEMA: 'on',
    /* 29/10/2026 (owner): l'app installata parte senza progetto, dalla schermata «Scegli una cartella»; senza questo il server
       prendeva la sua stessa cartella (`resources`) come primo progetto */
    TALOS_HARNESS_UI_DEFAULT_PROJECT: 'none',
    TALOS_HARNESS_UI_SESSIONS_DIR: join(dataDir, 'sessions'),
    /*
     * ⛔ (16/09/2026) — l'app installata ha un namespace SUO nel portachiavi (`<servizio>-desktop`,
     *   nasce vuoto, mai condiviso con il server da sorgente) e ignora i semi di chiavi
     *   dall'ambiente: le chiavi arrivano solo dalla UI. Vedi `src/adattatore-keyring.mjs`.
     */
    TALOS_HARNESS_UI_KEYRING_SCOPE: keyringScope,
  });
  /*
   * Corsia SCRATCH, 24/09/2026: la radice dei temporanei scelta dal guscio (profile.mjs). Senza, il figlio la
   * dedurrebbe da TALOS_DESKTOP_DATA_DIR (che qui c'è sempre) e finirebbe in Roaming anche quando i dati non
   * sono stati spostati. Assegnazione semplice per nome: la forma che la guardia CLI-REQ-04 (a) sa leggere.
   */
  if (scratchDir) ambiente.TALOS_SCRATCH_DIR = scratchDir;
  /* «Segnala un problema» (owner 29/10/2026): la versione dell'app per la diagnostica della segnalazione. Solo un numero di versione:
     un valore con un'altra forma non si passa (il server lo leggerebbe come detto dal guscio). */
  if (typeof versione === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,6}(?:-[0-9A-Za-z.-]{1,32})?$/u.test(versione)) ambiente.TALOS_DESKTOP_VERSION = versione;
  else delete ambiente.TALOS_DESKTOP_VERSION;
  /* Fase B: dove sono i binari per Linux del pacchetto (`cartellaCasaLinux` nel server). Dal sorgente non si passa: il server usa
     `.casa-linux/` preparata con `npm run prepara:casa-linux`, o la variabile già dichiarata dal sistema. */
  if (percorsi.casaLinux) ambiente.TALOS_CASA_LINUX = percorsi.casaLinux;
  /* Computer use (decisioni 248-249): dove sta l'aiutante del pacchetto (`percorsoAiutantePredefinito` nel server). Dal sorgente non si
     passa: il server usa la build di sviluppo di `native/aiutante-nativo/costruisci.mjs potato`. L'impronta resta quella del codice. */
  if (percorsi.aiutantePc) ambiente.TALOS_AIUTANTE_PC = percorsi.aiutantePc;
  /* Giudice v1790 (13/11): il segno di TALOS si vede davvero (`segno-finestra.mjs`, `acceso`) ⇒ l'aiutante spegne il suo cursore (`aiutante-mcp.mjs`,
     `argomentiAiutante`). Solo dal guscio: un valore ereditato dal sistema, in qualunque maiuscola, lo toglie il filtro dei nomi qui sopra. */
  if (segnoAcceso === true) ambiente.TALOS_SEGNO_ACCESO = '1';
  // sopra-talos (giudice v3146 b): le finestre del segno per numero, che lasciano passare i clic (`segno-finestra.mjs`, `finestre`)
  const finestreDelSegno = (Array.isArray(segnoFinestre) ? segnoFinestre : []).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 16);
  if (segnoAcceso === true && finestreDelSegno.length > 0) ambiente.TALOS_SEGNO_FINESTRE = finestreDelSegno.join(',');
  /* P045, cura dell'avvio (owner 11/11/2026 09:04): the keychain guard's ancestry read is PRELOADED like the bootstrap, so it runs
     while the server's module graph loads (~0.9-1.5 s) instead of after it: the first keychain access no longer waits for it.
     Same file the server imports third (`server.mjs:3`): one module, one read. No new trust channel: nothing is passed, only started. */
  const guardiaPortachiavi = pathToFileURL(join(percorsi.root, 'src', 'guardia-portachiavi-prove.avvio.mjs')).href;
  /* EV-1, lotto E (giudice 14/12, EVB-03): il solo punto dove Evolution si registra nella porta del server, nello stesso processo e prima di
     lui; registra solo a Evolution accesa. Solo dal guscio del PC (la CLI e il telefono non lo caricano) e solo se l'albero lo ha. */
  const avvioEvoluzione = join(percorsi.root, 'src', 'evoluzione', 'avvio-desktop.mjs');
  const conEvoluzione = evoluzione === true && existsSync(avvioEvoluzione) ? ['--import', pathToFileURL(avvioEvoluzione).href] : [];
  return { avvisi, segreti: 'TALOS_HARNESS_UI_TOKEN=' + token + '\n' + (gettone === null ? '' : 'TALOS_FINESTRA_PC=' + gettone + '\n'), command: execPath, args: ['--import', pathToFileURL(percorsi.bootstrap).href, '--import', guardiaPortachiavi, ...conEvoluzione, percorsi.server], options: {
    cwd: percorsi.root, env: ambiente, stdio: ['pipe', 'pipe', 'pipe', 'ipc'], windowsHide: true, shell: false,
  } };
}

/** Il gettone al figlio, appena nato: lo stdin si chiude subito (`segreti-da-stdin.mjs`: si legge fino all'EOF). Un figlio morto all'avvio non deve far cadere il guscio. */
export function consegnaSegreti(proc, avvio) {
  proc.stdin.on('error', () => {});
  proc.stdin.end(avvio.segreti);
}

// Il backend rifiuta listen(0). La prenotazione viene rilasciata prima dello spawn.
// Stesso indirizzo IPv4 del figlio. Una connect non rileverebbe le riserve di Windows.
function provaLegame(porta) {
  return new Promise((resolvePort, reject) => {
    const server = createServer(socket => socket.destroy());
    server.once('error', reject);
    server.listen(porta, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(errore => errore ? reject(errore) : resolvePort(port));
    });
  });
}

export async function scegliPortaEffimera() {
  const port = await provaLegame(0);
  if (!portaValida(port)) throw new Error('Il sistema non ha assegnato una porta consentita.');
  return port;
}

// The pre-0.1.19 shell recorded its loopback port, but did not pin the Chromium origin.
// Only the latest startup of this profile can identify the source of preferences.
// `severo` (origine rotta): un registro che non si legge ferma l'avvio, salvo che uno più nuovo dica la porta.
function ultimaPortaDalRegistro(file, severo = false) {
  let ultima = null, guasto = null;
  for (const nome of [file + '.precedente', file]) {
    let contenuto;
    try {
      const stat = lstatSync(nome);
      if (!stat.isFile() || stat.size > 2_100_000) continue;
      contenuto = readFileSync(nome, 'utf8');
    } catch (error) { if (error?.code !== 'ENOENT') guasto = error; continue; }
    for (const riga of contenuto.split('\n')) {
      const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) Servizio locale avviato: pid \d+, porta (\d+), generazione \d+\.$/u.exec(riga.trimEnd());
      if (!match) continue;
      const tempo = Date.parse(match[1]);
      const port = Number(match[2]);
      if (!Number.isFinite(tempo) || !portaValida(port)) continue;
      if (!ultima || tempo >= ultima.tempo) { ultima = { tempo, port }; guasto = null; }
    }
  }
  if (severo && guasto) throw new Error('Registro Desktop non leggibile (' + guasto.code + ').', { cause: guasto });
  return ultima?.port;
}

// Copia di `mettiDaParte` (harness-ui/src/file-rotto.mjs): il guscio sta nell'asar e non vede `src`. Stesso nome, mai sopra un altro.
function mettiDaParte(file) {
  const base = file + '.rotto-' + new Date(Date.now()).toISOString().replace(/[:.]/gu, '-');
  let accanto = base;
  for (let n = 2; lstatSync(accanto, { throwIfNoEntry: false }); n += 1) accanto = base + '-' + n;
  renameSync(file, accanto);
  return accanto;
}

/*
 * Riga 121 (22/12/2026): un'origine rotta (byte nulli dopo un crash, JSON troncato) impediva l'avvio per sempre. Si mette da parte e vale
 * null: chi chiama riprende l'ultima porta del registro. Lo stesso per ciò che TALOS non ha scritto lì (oltre 256 byte, una cartella, un
 * collegamento): il nome è suo, la rinomina sposta la voce senza aprirla né seguirla, e non si perde niente.
 * Un file che non si LEGGE non è rotto: resta dov'è e l'avvio si ferma, perché un'altra porta nasconderebbe le preferenze.
 */
function leggiOrigine(file, registro) {
  let testo = '';
  try {
    const stat = lstatSync(file);
    if (stat.isFile() && stat.size <= 256) testo = readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw new Error('File origine Desktop non leggibile (' + error?.code + ').', { cause: error });
  }
  let record = null;
  try { record = JSON.parse(testo); } catch { /* rotto, qui sotto */ }
  if (record?.version === 1 && portaValida(record.port)) return record.port;
  ultimaPortaDalRegistro(join(dirname(file), 'registro.log'), true); // se si ferma qui, il prossimo avvio trova ancora l'origine rotta
  const accanto = mettiDaParte(file);
  registro?.('file origine Desktop rovinato: conservato come ' + basename(accanto));
  return null;
}

function salvaOrigine(file, port, precedente) {
  // Il guscio ha il lock del profilo. Mai troncare il pin corrente, neppure se il disco è pieno.
  const temporaneo = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporaneo, JSON.stringify({ version: 1, port }), { flag: 'wx', mode: 0o600, flush: true });
    if (leggiOrigine(file) !== precedente) throw new Error('Origine Desktop cambiata durante l’avvio.');
    renameSync(temporaneo, file);
  } catch (errore) {
    if (errore.code !== 'EEXIST') {
      try { unlinkSync(temporaneo); } catch { /* non creato o già rimosso */ }
    }
    throw errore;
  }
}

function esclusioniWindows() {
  const radice = process.env.SystemRoot;
  if (process.platform !== 'win32' || !radice || !isAbsolute(radice)) return '';
  return new Promise(resolve => {
    execFile(join(radice, 'System32', 'netsh.exe'), ['interface', 'ipv4', 'show', 'excludedportrange', 'protocol=tcp'],
      { windowsHide: true, shell: false, timeout: 1500, maxBuffer: 128 * 1024, encoding: 'utf8' },
      (errore, testo) => resolve(errore ? '' : testo));
  });
}

async function porteEscluse(leggi) {
  const escluse = new Uint8Array(65536);
  let testo;
  try { testo = await leggi(); } catch { return escluse; }
  for (const riga of testo.split('\n')) {
    const estremi = /^\s*(\d{1,5})\s+(\d{1,5})\s*\*?\s*$/u.exec(riga);
    if (!estremi) continue;
    const da = Number(estremi[1]), a = Number(estremi[2]);
    if (da > 0 && da <= a && a <= 65535) escluse.fill(1, da, a + 1);
  }
  return escluse;
}

// VS Code ritenta solo questi due errori di listen (src/vs/base/node/ports.ts:177).
const conflitto = errore => errore?.code === 'EADDRINUSE' || errore?.code === 'EACCES';

async function sostituta(vecchia, escluse, tenta, inizio = randomInt(38000, 39000)) {
  // Dopo ogni legame fallito salta un blocco anche quando netsh non è disponibile.
  // Le esclusioni note non consumano tentativi. Nessuna porta nella fascia dinamica 49152–65535.
  const ampiezza = 11000;
  const passo = Math.ceil(ampiezza / 32);
  for (let i = 0; i < ampiezza;) {
    const port = 38000 + (inizio - 38000 + i) % ampiezza;
    if (port === vecchia || escluse[port]) { i++; continue; }
    try { await tenta(port); return port; }
    catch (errore) {
      if (!conflitto(errore)) throw errore;
      i += passo;
    }
  }
  throw new Error('Nessuna porta locale disponibile per TALOS. Controlla le porte occupate o riservate dal sistema.');
}

function erroreManuale(motivo) {
  return Object.assign(new Error(motivo + ' Cambia o rimuovi TALOS_HARNESS_UI_PORT e riapri TALOS.'), { code: 'PORTA_MANUALE' });
}

// https://fetch.spec.whatwg.org/#port-blocking (solo >= 1024). Anche la salute del figlio passa da fetch.
const vietateHTTP = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

/*
 * Porta per profilo (Hermes https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/desktop.md).
 * La scelta esplicita vincola il listener e merita una diagnosi, come in DeepSeek Harness
 * https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/host/webserver/README.md#L70
 * Anche Claude Code (https://code.claude.com/docs/en/mcp#use-a-fixed-callback-port) e Codex
 * (https://github.com/openai/codex/blob/main/codex-rs/core/src/config/mod.rs) distinguono il callback fissato.
 * I callback su loopback, anche di pi (https://github.com/earendil-works/pi/blob/main/packages/ai/README.md#L1720),
 * sono transitori. Qui l'origine custodisce le preferenze e va copiata prima di cambiare il pin.
 */
export async function scegliPortaPersistente(file, {
  portaManuale, tentaLegameFn = provaLegame, leggiEsclusioni = esclusioniWindows, inizio, migra, registro,
} = {}) {
  const manuale = portaManuale !== undefined && portaManuale !== '';
  if (manuale && (!/^\d+$/u.test(portaManuale) || !portaValida(Number(portaManuale)))) {
    throw erroreManuale('Porta Desktop non valida. Sono ammesse le porte da 1024 a 65535, esclusa la 4174.');
  }
  if (manuale && vietateHTTP.has(Number(portaManuale))) throw erroreManuale('Porta ' + Number(portaManuale) + ' bloccata dal browser.');
  const pin = leggiOrigine(file, registro);
  const vecchia = pin ?? ultimaPortaDalRegistro(join(dirname(file), 'registro.log'));
  let port = manuale ? Number(portaManuale) : vecchia;
  let motivo = 'scelta con TALOS_HARNESS_UI_PORT';
  if (port === undefined) port = await scegliPortaEffimera();
  else {
    try { await tentaLegameFn(port); }
    catch (errore) {
      if (!conflitto(errore)) throw errore;
      motivo = errore.code === 'EACCES' ? 'accesso negato, possibile riserva del sistema' : 'già in uso';
      if (manuale) throw erroreManuale('Porta ' + port + ' non disponibile (' + motivo + ').');
      const escluse = await porteEscluse(leggiEsclusioni);
      if (escluse[vecchia]) motivo = 'riservata da Windows';
      port = await sostituta(vecchia, escluse, tentaLegameFn, inizio);
    }
  }
  const cambio = vecchia !== undefined && port !== vecchia;
  if (cambio) {
    if (!migra || !registro) throw new Error('Cambio porta interrotto per conservare le preferenze Desktop.');
    await migra(vecchia, port);
  }
  if (port !== pin) salvaOrigine(file, port, pin);
  if (cambio) registro('porta ' + vecchia + (manuale ? '' : ' non disponibile') + ' (' + motivo + '): uso ' + port);
  return port;
}

export function validaHandshake(dati, port) {
  if (!dati || dati.host !== '127.0.0.1' || !portaValida(dati.port) || dati.port !== port) throw new Error('Risposta di avvio locale non valida.');
  return `http://127.0.0.1:${port}`;
}

/*
 * Revisione R1 (03/11/2026): `/api/v1/browser/proxy` rimanda la CORNICE sull'altro nome di loopback dello stesso server. La finestra resta sulla sua origine; una cornice può
 * andare solo lì. `will-redirect` scatta anche per le cornici (Electron, web-contents `isMainFrame`, letta il 03/11/2026).
 */
export function rimandoConsentito(base, destinazione, finestraPrincipale = true) {
  try {
    const da = new URL(base);
    const a = new URL(destinazione);
    if (a.origin === da.origin) return true;
    return !finestraPrincipale && a.protocol === 'http:' && a.port === da.port && !a.username && !a.password && ['127.0.0.1', 'localhost'].includes(a.hostname);
  } catch { return false; }
}

export function urlIngresso(base, token) {
  const url = new URL(base);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !portaValida(Number(url.port)) || url.username || url.password || !/^[a-f0-9]{64}$/.test(token)) throw new Error('Indirizzo locale non consentito.');
  url.pathname = '/'; url.search = ''; url.hash = ''; url.searchParams.set('token', token);
  return url.href;
}

/*
 * F6-3 (27/09/2026, decisione 28 dell'owner) — «Apri la PR» e il clic su un controllo vanno nel BROWSER DEL SISTEMA, che ha già
 * l'accesso a GitHub. La finestra nuova si nega sempre (`setWindowOpenHandler` → `deny`); solo un indirizzo che passa di qui va
 * a `shell.openExternal` (Electron, security.md §14-15: «Do not use shell.openExternal with untrusted content»; letto il 27/09
 * via Context7 `/electron/electron`). ⇒ `https:` esatto, host `github.com` esatto, nessuna credenziale, nessuna porta.
 * ⛔ 01/10/2026, owner: «la app desktop non apre il browser per accedere a openrouter». L'accesso con OpenRouter (PO-01,
 *   `src/openrouter-oauth.mjs`) apre `https://openrouter.ai/auth?…`, e qui moriva nel `deny`: nel browser (il 4174) la finestra
 *   si apriva, nell'app no. ⇒ Passa anche quella pagina, e SOLO quella: host `openrouter.ai` esatto, percorso `/auth` esatto.
 *   Come Hermes, che nega sempre la finestra e manda fuori solo gli indirizzi di cui si fida
 *   (`apps/desktop/electron/window-open-policy.ts`, `createWindowOpenHandler`). Il rientro arriva al server locale senza cookie,
 *   difeso da uno stato monouso (`http-app.mjs`, `rientroOAuth`). Prova: OPENROUTER-ACCESSO.
 * ⛔⛔ E IL RITORNO DEV'ESSERE IL NOSTRO (review avversaria della stessa cura, 01/10/2026): quella pagina CONCEDE una chiave.
 *   Un link nella chat — un modello manipolato lo può scrivere, e il clic passa da qui come un `window.open` — verso
 *   `openrouter.ai/auth` con un `callback_url` altrui consegnerebbe il codice a un estraneo, che lo scambierebbe per una chiave
 *   a spese della persona. ⇒ Fuori solo SENZA ritorno (codice a schermo: il codice lo vede solo la persona) o con UN ritorno
 *   sul server locale di questa app (`base`, l'origine del figlio) e sulla rotta `/api/v1/auth/openrouter/ritorno[/<stato>]`.
 *   Senza `base` un ritorno non si può verificare: resta chiuso.
 */
const RITORNO_OPENROUTER = /^\/api\/v1\/auth\/openrouter\/ritorno(?:\/[^/]+)?$/u;
const RITORNO_CHATGPT = /^http:\/\/127\.0\.0\.1:(?:[1-9]\d{0,4})\/auth\/callback$/u;
export function apribileNelBrowserDelSistema(indirizzo, { base = null } = {}) {
  let u;
  try { u = new URL(String(indirizzo ?? '')); } catch { return false; }
  /*
   * ⭐ 11/10/2026, decisione owner («Clic + conferma del sito») — I LINK DELLA CHAT ESCONO DI QUI. Fino a oggi passavano solo
   *   GitHub e le pagine d'accesso; ora l'interfaccia rende cliccabili i link delle risposte, mostra il SITO e chiede prima di
   *   aprire (`frontend/src/components/conferma-link.js`). ⇒ Passa ogni indirizzo `https` senza credenziali; `http`, gli schemi non
   *   web e gli indirizzi con `utente:password@` no. Come Hermes (`apps/desktop/electron/external-open.ts`: una porta sola, schemi web).
   * ⛔ Restano STRETTE, qui sotto, le pagine che CONSEGNANO una chiave a chi sta nel parametro di ritorno: lì la conferma col sito
   *   non basta (il sito è quello giusto, è il ritorno a essere di un altro), e la regola resta quella di prima.
   */
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return false;
  /* 11/10/2026 — «Continue with ChatGPT»: la pagina d'accesso. Il ritorno dev'essere quello che il nostro server ascolta:
     `http://127.0.0.1:<porta>/auth/callback`, uno solo (developers.openai.com/siwc/token-sharing-open-source/sign-in: «Don't
     substitute localhost»). Un link scritto da un modello con un altro ritorno resta chiuso: consegnerebbe il codice a chi non è
     TALOS. Di `auth.openai.com` non passa nient'altro. */
  if (u.hostname === 'auth.openai.com') {
    if (u.pathname !== '/api/accounts/authorize') return false;
    const ritorniOpenAi = u.searchParams.getAll('redirect_uri');
    return ritorniOpenAi.length === 1 && RITORNO_CHATGPT.test(ritorniOpenAi[0]);
  }
  /* OpenRouter: le sue pagine normali si aprono; ma un `callback_url` vale SOLO sulla pagina d'accesso vera (`openrouter.ai/auth`) e
     solo se è il nostro. Su un sottodominio o su un altro percorso resta chiuso: un reindirizzamento verso `/auth` si porterebbe
     dietro il ritorno di un estraneo. */
  const diOpenRouter = u.hostname === 'openrouter.ai' || u.hostname.endsWith('.openrouter.ai');
  const ritorni = u.searchParams.getAll('callback_url');
  if (!diOpenRouter || ritorni.length === 0) return true;
  if (u.hostname !== 'openrouter.ai' || u.pathname !== '/auth') return false;
  if (ritorni.length > 1 || typeof base !== 'string' || base === '') return false;
  let r;
  try { r = new URL(ritorni[0]); } catch { return false; }
  return r.origin === base && !r.username && !r.password && RITORNO_OPENROUTER.test(r.pathname);
}

/*
 * F5 File reader (26/09/2026) — una cornice di PAGINA RESA non esce dal suo lasciapassare.
 * La pagina HTML resa nel lettore vive in un iframe a origine nulla su `/api/v1/pagine/<lasciapassare>/…`, senza rete
 * (`connect-src 'none'`); l'unico canale che la CSP non chiude è la navigazione della cornice STESSA verso un altro
 * indirizzo, che porta con sé l'URL (CSP Embedded Enforcement blocca la risposta, non la richiesta). Nel guscio la si
 * ferma qui (`will-frame-navigate`, `event.preventDefault()` provato dalla spec di Electron): da una cornice di pagina
 * resa si va solo dentro lo STESSO lasciapassare. Ogni altra cornice e la finestra principale non si toccano.
 */
/*
 * Giro di sicurezza 5 delle anteprime (11/11/2026, forma `FORMA-ORIGINE-PER-PAGINA-2026-11-11.md`): nel guscio ogni pagina resa ha un'ORIGINE sua,
 * `http://<etichetta>.localhost:<porta del servizio>` (32 cifre esadecimali, data dal servizio e legata al lasciapassare: `src/pagine-lasciapassare.mjs`).
 * Chromium dà un processo a ogni origine col raggruppamento di serie: una pagina che cade non porta via le sorelle. Vero solo per la porta del
 * servizio del momento, in http, senza credenziali nell'indirizzo, un solo livello sotto `localhost`.
 */
const NOME_DI_PAGINA = /^[0-9a-f]{32}\.localhost$/u;
export function origineDiPagina(indirizzo, base) {
  try {
    const url = new URL(String(indirizzo ?? ''));
    const servizio = new URL(String(base ?? ''));
    return url.protocol === 'http:' && !url.username && !url.password && NOME_DI_PAGINA.test(url.hostname) && servizio.port !== '' && url.port === servizio.port;
  } catch { return false; }
}

export function navigazioneCorniceConsentita(base, daUrl, aUrl) {
  let da;
  try { da = new URL(daUrl); } catch { return true; }
  /* giro 5: una cornice sull'origine di una pagina è una pagina resa, qualunque sia il suo percorso; e resta sulla SUA origine */
  if (!origineDiPagina(da.href, base) && (da.origin !== base || !da.pathname.startsWith('/api/v1/pagine/'))) return true;
  const gettone = da.pathname.startsWith('/api/v1/pagine/') ? da.pathname.split('/')[4] : '';
  if (!gettone) return false;
  try {
    const a = new URL(aUrl);
    return a.origin === da.origin && a.pathname.startsWith(`/api/v1/pagine/${gettone}/`);
  } catch { return false; }
}
