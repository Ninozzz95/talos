/**
 * Policy boundary for every host process started by the desktop harness.
 *
 * The adapter deliberately keeps the Node child_process API behind a small,
 * typed surface: callers must name an allowed executable and an explicit
 * working directory; shell execution is never accepted; environment values
 * are allowlisted. The underlying spawn/exec implementation remains
 * injectable so tests never need to start a real process.
 */
import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';

export const DEFAULT_ENV_ALLOWLIST = Object.freeze([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'WINDIR', 'COMSPEC',
  'HOME', 'USERPROFILE', 'TMP', 'TEMP', 'LANG', 'LC_ALL',
]);
const DEFAULT_CAPTURE_LIMIT_BYTES = 64 * 1024;

export class ProcessPolicyError extends Error {
  constructor(message, code = 'PROCESS_POLICY_REJECTED') {
    super(message);
    this.name = 'ProcessPolicyError';
    this.code = code;
  }
}

function isInside(root, candidate) {
  const difference = relative(resolve(root), resolve(candidate));
  return difference === ''
    || (difference !== '..' && !difference.startsWith(`..${sep}`) && !isAbsolute(difference));
}

/*
 * ⛔ EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, riga 52): un processo che NOMINA una cartella «mai scrivibile»
 * (di Evolution: `<dati>/evoluzione`) non parte: `MAI_SCRIVIBILE_DAL_MODELLO`, prima di `spawn`. Si guardano la cartella di
 * lavoro, l'eseguibile e ogni argomento (anche la parte dopo `=`), risolti dalla cartella di lavoro, a nome e a percorso vero
 * (una giunzione non la scavalca), più la radice scritta per intero nel testo. Il confronto è sul percorso assoluto, mai sul nome
 * di un segmento. Spento, cioè di serie, l'elenco è vuoto e la politica resta quella di oggi. Lo stesso codice di
 * `path-policy.mjs` (`MAI_SCRIVIBILE_DAL_MODELLO`); questo modulo resta senza import del nucleo dei percorsi.
 */
export const MAI_SCRIVIBILE_DAL_MODELLO = 'MAI_SCRIVIBILE_DAL_MODELLO';

const piegaDelSistema = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const daRete = (p) => /^[\\/]{2}(?![?.][\\/])/u.test(p);

/** Il percorso vero anche di ciò che non esiste ancora: si risale al primo antenato esistente. Un posto in rete resta com'è scritto. */
function percorsoVeroAncheSeManca(assoluto) {
  if (daRete(assoluto)) return assoluto;
  const resto = [];
  let corrente = assoluto;
  try {
    while (!existsSync(corrente)) {
      const padre = dirname(corrente);
      if (padre === corrente) return assoluto;
      resto.unshift(basename(corrente));
      corrente = padre;
    }
    return resolve(realpathSync.native(corrente), ...resto);
  } catch {
    return assoluto;
  }
}

/** Le grafie in cui Windows apre la stessa cosa: senza `\\?\\` / `\\.\\` e senza punti e spazi in coda a ogni pezzo. */
function grafieDelPercorso(valore) {
  const grafie = new Set([valore]);
  if (process.platform === 'win32') {
    const senzaDispositivo = valore.replace(/^[\\/]{2}[?.][\\/]/u, '');
    grafie.add(senzaDispositivo);
    for (const g of [valore, senzaDispositivo]) grafie.add(g.split(/([\\/])/u).map((pezzo) => (pezzo === '.' || pezzo === '..' ? pezzo : pezzo.replace(/[. ]+$/u, ''))).join(''));
  }
  return [...grafie].filter((g) => g !== '');
}

function radiciMaiScrivibili(maiScrivibili) {
  if (!Array.isArray(maiScrivibili)) throw new ProcessPolicyError('maiScrivibili must be a list of absolute paths', 'POLICY_INVALID');
  const radici = [];
  for (const voce of maiScrivibili) {
    if (typeof voce !== 'string' || voce === '' || voce.includes('\0') || !isAbsolute(voce)) {
      throw new ProcessPolicyError('maiScrivibili must be a list of absolute paths', 'POLICY_INVALID');
    }
    const scritta = resolve(voce);
    for (const forma of [scritta, percorsoVeroAncheSeManca(scritta)]) {
      if (!radici.some((r) => r.forma === forma)) radici.push({ forma, voce });
    }
  }
  return radici;
}

function menzioneDiUnaRadice(testo, radici) {
  const piega = (s) => piegaDelSistema(String(s).replaceAll('\\', '/').replace(/\/{2,}/gu, '/'));
  const t = piega(testo);
  for (const { forma, voce } of radici) {
    const base = piega(forma).replace(/\/+$/u, '');
    if (base === '' || base === '/') continue;
    const disco = /^([a-z]):(\/.*)$/iu.exec(base);
    const grafie = disco ? [base, `/${disco[1].toLowerCase()}${disco[2]}`, `/mnt/${disco[1].toLowerCase()}${disco[2]}`] : [base];
    for (const grafia of grafie) {
      for (let da = t.indexOf(grafia); da !== -1; da = t.indexOf(grafia, da + 1)) {
        const prima = da === 0 ? '' : t[da - 1];
        if (prima !== '' && /[A-Za-z0-9_]/u.test(prima)) continue;
        if (!disco && prima !== '' && /[-./]/u.test(prima)) continue;
        if (/^(?:[A-Za-z0-9_$-]|\.+[A-Za-z0-9_$-])/u.test(t.slice(da + grafia.length))) continue;
        return voce;
      }
    }
  }
  return null;
}

/**
 * La cartella «mai scrivibile» che un processo nomina (`{ codice, radice }`) o `null`. Pura nelle regole, legge il disco solo per i
 * percorsi veri, e solo con un elenco non vuoto.
 */
export function processoNominaUnMaiScrivibile({ command, args = [], cwd, maiScrivibili } = {}) {
  if (!Array.isArray(maiScrivibili) || maiScrivibili.length === 0) return null;
  const radici = radiciMaiScrivibili(maiScrivibili);
  const base = typeof cwd === 'string' && isAbsolute(cwd) ? resolve(cwd) : null;
  const valori = [];
  if (base) valori.push(base);
  for (const v of [command, ...(Array.isArray(args) ? args : [])]) {
    if (typeof v !== 'string' || v === '') continue;
    valori.push(v);
    const uguale = v.indexOf('=');
    if (uguale !== -1 && uguale < v.length - 1) valori.push(v.slice(uguale + 1));
  }
  const dentro = (candidato) => radici.find(({ forma }) => isInside(forma, candidato));
  for (const valore of valori) {
    const scritta = menzioneDiUnaRadice(valore, radici);
    if (scritta) return { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: scritta };
    for (const grafia of grafieDelPercorso(valore)) {
      if (!isAbsolute(grafia) && !base) continue;
      const assoluto = isAbsolute(grafia) ? resolve(grafia) : resolve(base, grafia);
      const trovata = dentro(assoluto) ?? dentro(percorsoVeroAncheSeManca(assoluto));
      if (trovata) return { codice: MAI_SCRIVIBILE_DAL_MODELLO, radice: trovata.voce };
    }
  }
  return null;
}

function executableKey(command) {
  if (typeof command !== 'string' || command.trim().length === 0 || command.includes('\0')) {
    throw new ProcessPolicyError('Invalid executable', 'EXECUTABLE_INVALID');
  }
  return command.trim().toLowerCase();
}

function validateArgs(args) {
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string' || arg.includes('\0'))) {
    throw new ProcessPolicyError('Invalid command arguments', 'ARGS_INVALID');
  }
}

/**
 * Tokenizza una dichiarazione di comando senza passare da una shell. Le
 * virgolette servono solo a conservare un argomento (ad esempio il codice di
 * `node -e`); metacaratteri di shell fuori dalle virgolette sono rifiutati.
 */
export function parseProcessCommand(command) {
  if (typeof command !== 'string' || command.trim() === '' || command.includes('\0')) {
    throw new ProcessPolicyError('Invalid command', 'COMMAND_INVALID');
  }
  const tokens = [];
  let token = '';
  let quoted = false;
  let escaping = false;
  for (const char of command.trim()) {
    if (escaping) { token += char; escaping = false; continue; }
    if (char === '\\' && quoted) { escaping = true; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (!quoted && /[&|;<>()]/u.test(char)) {
      throw new ProcessPolicyError('The command cannot contain shell operators', 'SHELL_SYNTAX_NOT_ALLOWED');
    }
    if (!quoted && /\s/u.test(char)) {
      if (token) { tokens.push(token); token = ''; }
      continue;
    }
    token += char;
  }
  if (escaping) token += '\\';
  if (quoted) throw new ProcessPolicyError('Unbalanced quotes', 'COMMAND_INVALID');
  if (token) tokens.push(token);
  if (tokens.length === 0) throw new ProcessPolicyError('Invalid command', 'COMMAND_INVALID');
  return tokens;
}

function validateTimeout(timeout) {
  if (timeout === undefined) return;
  if (!Number.isInteger(timeout) || timeout <= 0) {
    throw new ProcessPolicyError('Invalid maximum command duration', 'TIMEOUT_INVALID');
  }
}

function buildEnvironment(env, allowlist) {
  if (env !== undefined && (env === null || typeof env !== 'object' || Array.isArray(env))) {
    throw new ProcessPolicyError('Invalid command environment', 'ENV_INVALID');
  }
  const allowed = new Set(allowlist);
  const source = { ...process.env, ...(env ?? {}) };
  return Object.fromEntries(Object.entries(source).filter(([key]) => allowed.has(key)));
}

function validateCwd(cwd, cwdRoot) {
  if (typeof cwd !== 'string' || cwd.length === 0 || cwd.includes('\0') || !isAbsolute(cwd)) {
    throw new ProcessPolicyError('An explicit working folder is required', 'CWD_REQUIRED');
  }
  const resolved = resolve(cwd);
  if (cwdRoot && !isInside(cwdRoot, resolved)) {
    throw new ProcessPolicyError('Working folder outside the authorized area', 'CWD_NOT_ALLOWED');
  }
  return resolved;
}

function validateCaptureLimit(value) {
  if (value === undefined) return DEFAULT_CAPTURE_LIMIT_BYTES;
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ProcessPolicyError('Invalid output limit', 'CAPTURE_LIMIT_INVALID');
  }
  return value;
}

function appendBounded(current, chunk, limit) {
  const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
  const remaining = limit - Buffer.byteLength(current, 'utf8');
  if (remaining <= 0) return { value: current, truncated: true };
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.byteLength <= remaining) return { value: current + text, truncated: false };
  return { value: current + bytes.subarray(0, remaining).toString('utf8'), truncated: true };
}

function terminateChild(child) {
  if (!child || typeof child.kill !== 'function') return;
  try { child.kill('SIGTERM'); } catch { /* il processo può essersi chiuso tra controllo e kill */ }
}

/**
 * Risolve un binario configurato soltanto se è un file assoluto realmente
 * presente. Il digest opzionale rende il pin verificabile senza esporre il
 * contenuto del file al chiamante.
 */
export async function resolveApprovedExecutable({ id, configuredPath, expectedSha256 } = {}, deps = {}) {
  if (typeof id !== 'string' || id.trim() === '' || typeof configuredPath !== 'string'
    || !configuredPath.trim() || !isAbsolute(configuredPath) || configuredPath.includes('\0')) {
    throw new ProcessPolicyError('Invalid executable path', 'EXECUTABLE_PATH_INVALID');
  }
  if (expectedSha256 !== undefined && !/^[a-f0-9]{64}$/iu.test(expectedSha256)) {
    throw new ProcessPolicyError('Invalid executable digest', 'EXECUTABLE_DIGEST_INVALID');
  }
  const statFn = deps.statFn ?? stat;
  const readFileFn = deps.readFileFn ?? readFile;
  const path = resolve(configuredPath);
  let info;
  try { info = await statFn(path); } catch { throw new ProcessPolicyError('Configured executable not found', 'EXECUTABLE_NOT_FOUND'); }
  if (!info?.isFile?.()) throw new ProcessPolicyError('The configured path is not a file', 'EXECUTABLE_NOT_FILE');
  let sha256 = null;
  if (expectedSha256 !== undefined) {
    const contents = await readFileFn(path);
    sha256 = createHash('sha256').update(contents).digest('hex');
    if (sha256.toLowerCase() !== expectedSha256.toLowerCase()) {
      throw new ProcessPolicyError('The executable digest does not match', 'EXECUTABLE_DIGEST_MISMATCH');
    }
  }
  return Object.freeze({ id: id.trim(), path, sha256 });
}

/*
 * 29/10/2026 (L-2 del kit dello stress test, riprodotto 3 su 3 e poi da me): su Windows un processo figlio che non parte — qui git con
 *   la cartella di lavoro oltre i 260 caratteri, che `CreateProcess` rifiuta anche in forma estesa (`toNamespacedPath`, provato) — dà
 *   ENOENT alla sua richiamata E un `read ENOTCONN` sui CANALI stdin/stdout/stderr. Nessuno li ascoltava: l'errore non gestito di uno
 *   stream fa cadere l'INTERO server. Il fallimento resta quello di prima (la richiamata e l'evento `error` del figlio lo dicono);
 *   qui si ascoltano solo i canali, perché un comando che non parte non sia mai la fine del server. (TAKT PR #1611: «spawnSync
 *   fails with ENOENT once the cwd exceeds MAX_PATH»; Hirose, «spawn names the executable in every ENOENT».)
 */
function conCanaliAscoltati(figlio) {
  for (const canale of [figlio?.stdin, figlio?.stdout, figlio?.stderr]) {
    if (canale && typeof canale.on === 'function') canale.on('error', () => {});
  }
  return figlio;
}

/**
 * @param {{allowedExecutables?:string[], cwdRoot?:string|null, capabilities?:Record<string,string>, envAllowlist?:string[], spawnFn?:typeof spawn, execFileFn?:typeof execFile, execFileSyncFn?:typeof execFileSync}} [options]
 */
export function createProcessPolicy({
  allowedExecutables = [],
  cwdRoot = null,
  capabilities = {},
  envAllowlist = DEFAULT_ENV_ALLOWLIST,
  spawnFn = spawn,
  execFileFn = execFile,
  execFileSyncFn = execFileSync,
  /*
   * ⛔ BC-64 (17/09/2026) — `windowsHide: true` NON nasconde solo la console: libuv lo traduce in
   *   STARTF_USESHOWWINDOW + SW_HIDE, e un programma con finestra che onora quell'avvio nasce INVISIBILE.
   *   Misurato su questa macchina nei due versi con `explorer.exe /select,<file>`: con `true` la finestra di
   *   Esplora esiste ma `Visible=False` (l'owner: «non apre nessuna finestra»), con `false` `Visible=True`.
   *   È lo stesso motivo per cui Node ha revocato il default a `true` (nodejs/node PR #24034, letta il 17/09/2026).
   * ⇒ Il default resta `true` — un processo di servizio non deve far lampeggiare una console — e chi lancia
   *   apposta un programma CHE LA PERSONA DEVE VEDERE lo dichiara qui, per nome, alla nascita della politica.
   */
  finestreVisibili = false,
  /* EV-1, lotto D: cartelle assolute che nessun processo può nominare (vedi `processoNominaUnMaiScrivibile`). Di serie vuoto. */
  maiScrivibili = [],
} = {}) {
  if (typeof finestreVisibili !== 'boolean') throw new ProcessPolicyError('finestreVisibili must be a boolean', 'POLICY_INVALID');
  if (!Array.isArray(maiScrivibili) || maiScrivibili.length > 0) radiciMaiScrivibili(maiScrivibili);
  const elencoMaiScrivibili = Object.freeze([...(Array.isArray(maiScrivibili) ? maiScrivibili : [])]);
  const approved = new Set(allowedExecutables.map((value) => executableKey(value)));
  if (cwdRoot !== null && (typeof cwdRoot !== 'string' || !isAbsolute(cwdRoot))) {
    throw new ProcessPolicyError('Invalid working folders root', 'CWD_ROOT_INVALID');
  }
  const environmentKeys = [...new Set(envAllowlist)];
  if (!capabilities || typeof capabilities !== 'object' || Array.isArray(capabilities)) {
    throw new ProcessPolicyError('Invalid process capabilities', 'CAPABILITIES_INVALID');
  }
  const capabilityRoots = new Map(Object.entries(capabilities).map(([name, root]) => {
    if (typeof name !== 'string' || !name || typeof root !== 'string' || !isAbsolute(root)) {
      throw new ProcessPolicyError('Invalid process capability', 'CAPABILITIES_INVALID');
    }
    return [name, resolve(root)];
  }));

  function prepare(command, args, options = {}, effectiveEnvKeys = environmentKeys) {
    const key = executableKey(command);
    if (!approved.has(key)) throw new ProcessPolicyError('Executable not authorized', 'EXECUTABLE_NOT_ALLOWED');
    validateArgs(args);
    if (options.shell === true) throw new ProcessPolicyError('Commands through a shell are not allowed', 'SHELL_NOT_ALLOWED');
    const cwd = validateCwd(options.cwd, cwdRoot);
    validateTimeout(options.timeout);
    if (elencoMaiScrivibili.length > 0) {
      const nominata = processoNominaUnMaiScrivibile({ command, args, cwd, maiScrivibili: elencoMaiScrivibili });
      if (nominata) throw new ProcessPolicyError('The command names a folder the model can never write', MAI_SCRIVIBILE_DAL_MODELLO);
    }
    return {
      command,
      args,
      options: {
        ...options,
        cwd,
        shell: false,
        env: buildEnvironment(options.env, effectiveEnvKeys),
        windowsHide: !finestreVisibili,
      },
    };
  }

  function prepareApprovedProcess({ executable, args = [], cwd, envKeys, timeoutMs, signal, capability, captureLimitBytes, env } = {}) {
    if (typeof capability !== 'string' || capability.trim() === '') {
      throw new ProcessPolicyError('An explicit capability is required', 'CAPABILITY_REQUIRED');
    }
    const capabilityRoot = capabilityRoots.get(capability);
    if (!capabilityRoot) throw new ProcessPolicyError('Capability not authorized', 'CAPABILITY_NOT_ALLOWED');
    const requestedCwd = validateCwd(cwd, capabilityRoot);
    if (!existsSync(requestedCwd)) {
      throw new ProcessPolicyError('Working folder not found', 'CWD_NOT_FOUND');
    }
    const keys = envKeys === undefined ? environmentKeys : envKeys;
    if (!Array.isArray(keys) || keys.some((key) => typeof key !== 'string')) {
      throw new ProcessPolicyError('Invalid environment list', 'ENV_KEYS_INVALID');
    }
    const allowedKeys = keys.filter((key) => environmentKeys.includes(key));
    const options = {
      cwd: requestedCwd,
      env,
      timeout: timeoutMs,
      signal,
      captureLimitBytes: validateCaptureLimit(captureLimitBytes),
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    };
    // Costruire una sola volta: il default generale reintrodurrebbe chiavi
    // del padre che questa richiesta ha escluso (PR23, RIPRESA-SEC23).
    const prepared = prepare(executable, args, options, allowedKeys);
    return { ...prepared, capability };
  }

  async function runApprovedProcess(request = {}) {
    const prepared = prepareApprovedProcess(request);
    const limit = prepared.options.captureLimitBytes;
    let child;
    try {
      child = conCanaliAscoltati(spawnFn(prepared.command, prepared.args, prepared.options));
    } catch (error) {
      throw new ProcessPolicyError(`Cannot start the command: ${error?.message || 'unknown error'}`, 'PROCESS_START_FAILED');
    }
    if (!child || typeof child.once !== 'function') {
      throw new ProcessPolicyError('The process did not return a valid channel', 'PROCESS_START_FAILED');
    }
    return new Promise((resolveResult, rejectResult) => {
      let stdout = '';
      let stderr = '';
      let outputTruncated = false;
      let timedOut = false;
      let aborted = false;
      let settled = false;
      let spawnError = null;
      let timer;
      let onAbort;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        if (prepared.options.signal && onAbort) prepared.options.signal.removeEventListener('abort', onAbort);
        child.stdout?.destroy?.();
        child.stderr?.destroy?.();
      };
      const finish = (code = null, signalValue = null) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolveResult({ code, signal: signalValue, stdout, stderr, outputTruncated, timedOut, aborted });
      };
      const capture = (stream, chunk) => {
        const next = appendBounded(stream === 'stdout' ? stdout : stderr, chunk, limit);
        if (stream === 'stdout') stdout = next.value; else stderr = next.value;
        if (next.truncated) {
          outputTruncated = true;
          terminateChild(child);
        }
      };
      child.stdout?.on('data', (chunk) => capture('stdout', chunk));
      child.stderr?.on('data', (chunk) => capture('stderr', chunk));
      child.once('close', (code, signalValue) => {
        if (spawnError && spawnError.code !== 'ENOENT') {
          if (settled) return;
          settled = true;
          cleanup();
          rejectResult(new ProcessPolicyError(`Process not available: ${spawnError?.message || 'unknown error'}`, 'PROCESS_FAILED'));
          return;
        }
        finish(spawnError?.code === 'ENOENT' ? -1 : code, spawnError?.code === 'ENOENT' ? 'ENOENT' : signalValue);
      });
      child.once('error', (error) => {
        if (settled) return;
        spawnError = error;
        // Su Windows un avvio fallito può lasciare un handle del job anche
        // dopo l'evento error; il processo non deve restare orfano mentre
        // attendiamo il close definitivo.
        child.unref?.();
      });
      if (Number.isInteger(prepared.options.timeout) && prepared.options.timeout > 0) {
        timer = setTimeout(() => { timedOut = true; terminateChild(child); }, prepared.options.timeout);
        timer.unref?.();
      }
      if (prepared.options.signal) {
        onAbort = () => { aborted = true; terminateChild(child); };
        if (prepared.options.signal.aborted) onAbort();
        else prepared.options.signal.addEventListener('abort', onAbort, { once: true });
      }
    });
  }

  return Object.freeze({
    spawn(command, args = [], options = {}) {
      const prepared = prepare(command, args, options);
      return conCanaliAscoltati(spawnFn(prepared.command, prepared.args, prepared.options));
    },
    execFile(command, args = [], options = {}, callback) {
      const prepared = prepare(command, args, options);
      return conCanaliAscoltati(execFileFn(prepared.command, prepared.args, prepared.options, callback));
    },
    execFileSync(command, args = [], options = {}) {
      const prepared = prepare(command, args, options);
      return execFileSyncFn(prepared.command, prepared.args, prepared.options);
    },
    runApprovedProcess,
  });
}

/** Convenience entry point for callers that already own a configured policy. */
export function runApprovedProcess(request, { policy } = {}) {
  if (!policy || typeof policy.runApprovedProcess !== 'function') {
    throw new ProcessPolicyError('A process policy is required', 'POLICY_REQUIRED');
  }
  return policy.runApprovedProcess(request);
}
