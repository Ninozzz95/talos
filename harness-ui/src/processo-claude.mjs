// CLI 2.1.345, protocollo dell'SDK Python v0.2.192 (types.py:_configure_can_use_tool,
// _internal/query.py:initialize e _handle_control_request). Nessun SDK o server MCP da installare.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { accessSync, closeSync, constants, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { percorsoTaskkill, radiceDiSistema } from './taskkill-di-sistema.mjs';
import { risolviProgrammaSenzaCartella, VARIABILE_DIFESA_RICERCA } from './difesa-ricerca-programmi.mjs';

const windows = process.platform === 'win32';
const massimo = 1_048_576;
const oggetto = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const valido = x => typeof x === 'string' && x.length > 0 && x.length <= 256;
const errore = codice => Object.assign(new Error(codice), { codice });

// Cura 2 riga 308, R1: LISTA CHIUSA in positivo (rovescia la decisione B-1 «credenziali della persona»). A claude, che entra con
// l'abbonamento, arrivano solo le variabili di sistema che servono a un processo su Windows, i proxy e le poche proprie di claude.
// Ogni altra (chiavi di altri fornitori, ANTHROPIC_* compresa la base URL, *_TOKEN, NODE_OPTIONS, ELECTRON_*, npm_*, TALOS_*) resta
// fuori: un comando di shell approvato non può più mandarle al modello. Nomi confrontati senza maiuscole SOLO in ASCII, così una
// lettera non ASCII che diventa ASCII in maiuscolo (es. U+017F) non entra. Unico *_TOKEN ammesso: CLAUDE_CODE_OAUTH_TOKEN, la
// credenziale dell'abbonamento di claude stesso (decisione del giudice); ANTHROPIC_API_KEY, _BASE_URL e _AUTH_TOKEN restano fuori.
const AMMESSE = new Set(['SystemRoot', 'windir', 'SystemDrive', 'ComSpec', 'PATHEXT', 'PATH', 'TEMP', 'TMP', 'USERPROFILE',
  'HOMEDRIVE', 'HOMEPATH', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData',
  'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'USERNAME', 'USERDOMAIN', 'COMPUTERNAME',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'LANG', 'LC_ALL', 'TZ', 'TERM', 'NO_COLOR', 'FORCE_COLOR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS',
  // Proprie di claude: la cartella e il gettone dell'abbonamento, la Git Bash che cerca su Windows, e le due che il codice qui sotto imposta di suo.
  'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_GIT_BASH_PATH', 'DISABLE_TELEMETRY', 'DISABLE_ERROR_REPORTING'].map(k => maiuscoleAscii(k)));
function maiuscoleAscii(k) { return k.replace(/[a-z]/g, c => String.fromCharCode(c.charCodeAt(0) - 32)); }

// Prima del portachiavi trasferire nel solo blocco di spawn le proprietà dati originarie.
// Non invocare accessori né tenere riferimenti all'ambiente modificabile del server.
export function ambienteFiglio(env, nomiUtente = Object.getOwnPropertyNames(env)) {
  const figlio = Object.create(null);
  for (const k of nomiUtente) {
    if (typeof k !== 'string' || !AMMESSE.has(maiuscoleAscii(k))) continue;
    const voce = Object.getOwnPropertyDescriptor(env, k);
    if (voce && Object.hasOwn(voce, 'value')) Object.defineProperty(figlio, k, voce);
  }
  figlio[VARIABILE_DIFESA_RICERCA] = '1';
  // Cura 029 privacy (c): niente dati d'uso né segnalazioni d'errore verso Anthropic, salvo una scelta della persona
  // (un suo valore vince sempre, anche «0» o vuoto). Su Windows il nome non distingue maiuscole e minuscole.
  const nomi = Object.keys(figlio).map(k => windows ? k.toUpperCase() : k);
  for (const nome of ['DISABLE_TELEMETRY', 'DISABLE_ERROR_REPORTING']) if (!nomi.includes(nome)) figlio[nome] = '1';
  return Object.freeze(figlio);
}

const binNpm = ['node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'];

// pnpm globale v11. Dal .cmd ricavare solo l'identificatore, mai un comando o un percorso libero.
function pacchettoPnpm(shim) {
  const dati = Buffer.alloc(16 * 1024 + 1);
  const fd = openSync(shim, 'r');
  try {
    const n = readSync(fd, dati);
    if (n === dati.length) return null;
    const righe = dati.toString('utf8', 0, n).split(/\r?\n/).filter(r => r.startsWith('@"'));
    if (righe.length !== 1) return null;
    return /^@"%~dp0\\\.\.\\global\\v11\\([a-z0-9_-]+)\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude\.exe"[ \t]+%\*[ \t]*$/i.exec(righe[0])?.[1];
  } finally { closeSync(fd); }
}

export function trovaClaude(env, progetto = null) {
  try {
    const radice = progetto && realpathSync.native(progetto);
    function nelProgetto(p) {
      const percorso = relative(radice, p);
      return !isAbsolute(percorso) && percorso !== '..' && !percorso.startsWith('..' + sep);
    }
    function fuoriProgetto(p) {
      if (!isAbsolute(p) || !statSync(p, { throwIfNoEntry: false })?.isFile()) return null;
      const reale = realpathSync.native(p);
      if (radice && (nelProgetto(p) || nelProgetto(reale))) return null;
      return reale;
    }
    function daLanciatore(p, reale) {
      if (basename(reale).toLowerCase() !== 'claude.cmd') return null;
      const dir = dirname(p);
      const npm = fuoriProgetto(join(dir, ...binNpm));
      if (npm) return npm;
      const nome = basename(dir).toLowerCase();
      if (nome === 'links') {
        return fuoriProgetto(join(dir, '..', 'Packages', 'Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe', 'claude.exe'));
      }
      if (nome !== 'bin') return null;
      const id = pacchettoPnpm(reale);
      return id && fuoriProgetto(join(dir, '..', 'global', 'v11', id, ...binNpm));
    }
    // L'oggetto fotografato, a differenza di process.env su Windows, distingue le maiuscole.
    const nomePath = windows ? Object.keys(env).find(k => k.toUpperCase() === 'PATH') : 'PATH';
    let programma;
    risolviProgrammaSenzaCartella('claude', {
      env: { PATH: nomePath ? env[nomePath] : '', PATHEXT: '.exe;.cmd' },
      eFile(p) {
        try {
          let reale = fuoriProgetto(p);
          if (!reale) return false;
          // Verificare separatamente il lanciatore e il binario, anche oltre le giunzioni.
          if (windows && p.endsWith('.cmd')) reale = daLanciatore(p, reale);
          if (!reale || (windows && !/\.exe$/iu.test(reale))) return false;
          accessSync(reale, constants.X_OK);
          programma = reale;
          return true;
        } catch { return false; }
      },
    });
    return programma;
  } catch { return null; }
}

// Stop anche con una carta in sospeso. Si attende 'close', non il semplice invio del segnale.
function termina(figlio) {
  if (!figlio.pid || figlio.exitCode !== null || figlio.signalCode) return;
  if (windows) {
    const killer = spawn(percorsoTaskkill(), ['/pid', String(figlio.pid), '/T', '/F'],
      { shell: false, windowsHide: true, stdio: 'ignore', timeout: 1500, env: { SystemRoot: radiceDiSistema() } });
    killer.once('error', () => figlio.kill('SIGKILL'));
    killer.once('exit', code => { if (code !== 0) figlio.kill('SIGKILL'); });
    return;
  }
  try { process.kill(-figlio.pid, 'SIGKILL'); return; } catch { /* gruppo non più disponibile */ }
  figlio.kill('SIGKILL');
}

export async function eseguiClaude({ comando, env, nomiUtente, ambiente = ambienteFiglio(env, nomiUtente), cwd, id, ripresa, testo, solaLettura, signal,
  ricevi, permesso, spawnFn = spawn, timeoutMs = 1_800_000 }) {
  if (signal?.aborted) throw errore('fermato');
  const args = ['-p', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool', 'stdio',
    '--setting-sources', 'user', '--strict-mcp-config',
    ...(solaLettura ? ['--tools', 'Read,Glob,Grep'] : []), ripresa ? '--resume' : '--session-id', id];
  const figlio = spawnFn(comando, args, { cwd, env: ambiente, stdio: ['pipe', 'pipe', 'pipe'],
    shell: false, windowsHide: true, detached: !windows });
  const init = randomUUID();
  let erroreFinale, terminato = false, pronto = false, concluso = false, residuo = '', byte = 0;
  let coda = Promise.resolve();
  const pendenti = new Set();
  const richieste = new Set();
  let timer;
  function fallisci(codice) {
    if (erroreFinale || terminato) return;
    erroreFinale = errore(codice);
    clearTimeout(timer);
    try { termina(figlio); } catch { figlio.kill('SIGKILL'); }
  }
  const stop = () => fallisci('fermato');
  const scadenza = ms => {
    clearTimeout(timer);
    timer = setTimeout(() => fallisci('ESTERNO_TIMEOUT'), ms);
  };
  function scrivi(m) {
    if (erroreFinale || terminato) return;
    // Come json.dumps dell'SDK, una sola riga ASCII anche per U+2028/2029 e coppie surrogate.
    const linea = JSON.stringify(m).replace(/[^\x00-\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    figlio.stdin.write(linea + '\n');
  }
  function richiesta(m) {
    const r = m.request;
    if (!valido(m.request_id) || richieste.has(m.request_id) || !oggetto(r) || richieste.size >= 1024) return fallisci('ESTERNO_PROTOCOLLO');
    richieste.add(m.request_id);
    if (r.subtype !== 'can_use_tool') {
      scrivi({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: 'Unsupported request' } });
      return;
    }
    if (!valido(r.tool_name) || !valido(r.tool_use_id) || !oggetto(r.input)) return fallisci('ESTERNO_PROTOCOLLO');
    // Il registro possiede una sola carta alla volta. Non bloccare la lettura di EOF/Stop mentre aspetta.
    pendenti.add(m.request_id);
    clearTimeout(timer);
    coda = coda.then(async () => {
      if (erroreFinale || terminato) return;
      let si = false, motivo = 'Permission denied';
      try {
        const esito = await permesso(r);
        si = esito === true;
        // D1: un rifiuto d'ufficio porta il suo perché al modello, una stringa breve scritta dal ponte.
        if (typeof esito?.rifiuto === 'string' && esito.rifiuto.length <= 512) motivo = esito.rifiuto;
      } catch { /* nessuna risposta valida */ }
      if (erroreFinale || terminato) return;
      const response = si ? { behavior: 'allow', updatedInput: r.input } : { behavior: 'deny', message: motivo };
      pendenti.delete(m.request_id);
      scrivi({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      if (!pendenti.size) scadenza(timeoutMs);
    }).catch(() => fallisci('ESTERNO_PROTOCOLLO'));
  }
  function riga(m) {
    if (!oggetto(m) || !valido(m.type) || (m.session_id && m.session_id !== id)) return fallisci('ESTERNO_PROTOCOLLO');
    // Solo un messaggio del protocollo rinnova l'attesa, mai durante una carta o dopo il risultato.
    if (!concluso && !pendenti.size) timer.refresh();
    if (m.type === 'control_response') {
      if (pronto || m.response?.request_id !== init || m.response.subtype !== 'success') return fallisci('ESTERNO_PROTOCOLLO');
      pronto = true;
      scrivi({ type: 'user', session_id: id, message: { role: 'user', content: testo }, parent_tool_use_id: null });
    } else if (m.type === 'control_request') {
      if (!pronto || concluso) return fallisci('ESTERNO_PROTOCOLLO');
      richiesta(m);
    } else if (m.type === 'control_cancel_request') {
      if (pendenti.has(m.request_id)) fallisci('ESTERNO_ANNULLATO');
    } else {
      if (concluso || (m.type === 'result' && pendenti.size)) return fallisci('ESTERNO_PROTOCOLLO');
      const codice = ricevi(m);
      if (codice) return fallisci(codice);
      if (m.type === 'result') {
        if (!pronto) return fallisci('ESTERNO_PROTOCOLLO');
        concluso = true;
        figlio.stdin.end();
        scadenza(5000);
      }
    }
  }
  await new Promise(resolve => {
    figlio.once('close', code => {
      terminato = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      if (!erroreFinale && residuo.trim()) erroreFinale = errore('ESTERNO_PROTOCOLLO');
      if (!erroreFinale && (!concluso || code !== 0)) erroreFinale = errore('ESTERNO_USCITO');
      resolve();
    });
    figlio.on('error', () => fallisci('ESTERNO_AVVIO'));
    for (const pipe of [figlio.stdin, figlio.stdout, figlio.stderr]) pipe.on('error', () => fallisci('ESTERNO_USCITO'));
    figlio.stderr.resume();
    figlio.stdout.setEncoding('utf8');
    figlio.stdout.on('data', chunk => {
      if (erroreFinale) return;
      byte += Buffer.byteLength(chunk);
      if (byte > 32 * massimo) return fallisci('ESTERNO_PROTOCOLLO');
      const righe = (residuo + chunk).split('\n');
      residuo = righe.pop();
      if (residuo.length > massimo) return fallisci('ESTERNO_PROTOCOLLO');
      try {
        for (const linea of righe) {
          if (erroreFinale) return;
          if (linea.length > massimo) return fallisci('ESTERNO_PROTOCOLLO');
          if (linea.trim()) riga(JSON.parse(linea));
        }
      } catch { fallisci('ESTERNO_PROTOCOLLO'); }
    });
    signal?.addEventListener('abort', stop, { once: true });
    scadenza(timeoutMs);
    if (signal?.aborted) stop();
    else scrivi({ type: 'control_request', request_id: init, request: { subtype: 'initialize', hooks: {} } });
  });
  if (erroreFinale) throw erroreFinale;
}
