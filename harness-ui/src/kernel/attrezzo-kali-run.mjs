/*
 * ⛔⛔ TALOS Cyber, fase B4 (owner 15/12/2026, PIANO-CYBER-B-KALI.md «B4», DECISIONE-OWNER-2026-12-15-TALOS-CYBER.md) — l'attrezzo
 *   del modello `kali_run`. SOLO la definizione e l'esecutore: l'aggancio all'elenco degli attrezzi del modello è della fase AB-ponte.
 *   · argv, mai una stringa di shell: niente bash/sh -c, niente interpreti con -c/-e, niente involucri (env, xargs, nohup…).
 *   · Root mai dal modello: sudo, su, doas, runuser, pkexec, setpriv, nsenter, chroot, unshare, capsh e `--privileged` rifiutati;
 *     l'utente finale lo sceglie questo file (`talos`), il modello non ha un campo per cambiarlo.
 *   · Decisione «solo TCP normale»: nmap senza scansioni grezze (-sS/-sU/-sA/-sF/-sN/-sX/-sW/-sM/-sY/-sZ/-sO/-sI, -sn, -O, -A, ping
 *     -P* diversi da -Pn, spoofing e pacchetti fatti a mano); masscan, zmap, hping3, nping, scapy, unicornscan, arp-scan rifiutati.
 *   · Dove gira: SEMPRE sul PC, dentro TALOS-Kali (etichetta `talos-kali`), passando dal cancello di B1. Dal telefono la richiesta
 *     arriva al PC e la voce del registro lo dice (`via: 'telefono'`); un kernel che non gira su Windows rifiuta.
 *   · Uscita: tagliata a `maxByte`, con l'hash sha256 dell'uscita INTERA; timeout che uccide il processo.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { argomentiIngressoKali, destinazioneKali, ENFORCEMENT_KALI } from './console-kali.mjs';
import { UTENTE_KALI } from './casa-kali.mjs';
import { FILE_PROXYCHAINS } from './recinto-kali.mjs';
import { controllaOpzioniKali, stessoHost } from './opzioni-kali.mjs';
import { oscuraFormeDiSegreto } from '../forme-di-segreto.mjs';

export const TIMEOUT_KALI_RUN_MS = 120_000;
export const TIMEOUT_KALI_RUN_MASSIMO_MS = 600_000;
export const USCITA_KALI_RUN_MASSIMA_BYTE = 64 * 1024;

export const DEFINIZIONE_KALI_RUN = Object.freeze({
  name: 'kali_run',
  description: 'Run one security tool inside TALOS-Kali (WSL, network namespace, user talos, network only through the scope proxy; '
    + 'without a verified signed scope only the TALOS lab is reachable). Give the program and its arguments as an argv array, '
    + 'never a shell string. Root, sudo and raw scans are refused: nmap runs as a normal TCP connect scan (-sT). Every run is '
    + 'written to a signed log.',
  input_schema: Object.freeze({
    type: 'object',
    additionalProperties: false,
    required: ['argv', 'target'],
    properties: Object.freeze({
      argv: Object.freeze({ type: 'array', minItems: 1, maxItems: 64, items: Object.freeze({ type: 'string', maxLength: 1024 }),
        description: 'Program and arguments, for example ["nmap", "-sT", "-p", "443", "example.com"].' }),
      target: Object.freeze({ type: 'string', maxLength: 253, description: 'The host or address this run is aimed at, as written in the scope.' }),
      timeout_ms: Object.freeze({ type: 'integer', minimum: 1000, maximum: TIMEOUT_KALI_RUN_MASSIMO_MS }),
    }),
  }),
});

const PROGRAMMI_ROOT = new Set(['sudo', 'su', 'doas', 'runuser', 'pkexec', 'setpriv', 'nsenter', 'chroot', 'unshare', 'capsh', 'setcap',
  'chown', 'chmod', 'mount', 'ip', 'iptables', 'nft', 'sysctl', 'machinectl', 'systemd-run', 'wsl', 'entra', 'gosu', 'su-exec', 'sg', 'newgrp']);
const PROGRAMMI_GREZZI = new Set(['masscan', 'zmap', 'hping', 'hping3', 'nping', 'scapy', 'unicornscan', 'arp-scan', 'netdiscover',
  'responder', 'bettercap', 'ettercap', 'tcpdump', 'tshark', 'dumpcap', 'yersinia', 'arpspoof', 'macchanger']);
const GUSCI = new Set(['sh', 'bash', 'rbash', 'dash', 'zsh', 'ksh', 'mksh', 'fish', 'csh', 'tcsh', 'busybox', 'script', 'expect', 'tmux', 'screen',
  'cmd', 'pwsh', 'powershell']);
const INVOLUCRI = new Set(['env', 'xargs', 'nohup', 'nice', 'ionice', 'timeout', 'stdbuf', 'time', 'watch', 'flock', 'setsid', 'exec',
  'command', 'builtin', 'eval', 'proxychains', 'proxychains4', 'torsocks', 'find', 'awk', 'gawk', 'mawk', 'sed', 'vi', 'vim', 'less', 'more', 'man']);
/** Programmi che aprono una shell o eseguono un comando dall'altra parte (ncat --exec, socat exec:, ssh…). */
const ESECUTORI_REMOTI = new Set(['ncat', 'nc', 'netcat', 'nc.traditional', 'nc.openbsd', 'socat', 'telnet', 'ssh', 'rsh', 'rlogin', 'msfvenom']);
const INTERPRETI = /^(python[0-9.]*|perl[0-9.]*|ruby[0-9.]*|node|nodejs|php[0-9.]*|lua[0-9.]*|tclsh|rscript|msfconsole)$/u;

/**
 * ⛔ Cura B4R2: ELENCO CHIUSO dei programmi del modello, per percorso canonico dentro TALOS-Kali. argv[0] è il nome nudo o
 *   esattamente quel percorso; prima di partire diventa il percorso canonico (mai un programma con lo stesso nome altrove).
 */
export const PROGRAMMI_KALI_RUN = Object.freeze(Object.fromEntries(['nmap', 'curl', 'whatweb', 'nikto', 'gobuster', 'ffuf', 'dirb',
  'feroxbuster', 'sslscan', 'dig', 'host', 'nslookup', 'whois', 'wafw00f', 'dnsrecon'].map((n) => [n, `/usr/bin/${n}`])));

/* giro 5 (K8): il dettaglio del rifiuto (un argomento di nmap, `--script-args=creds.global=u:P`) si oscura con la regola di TALOS,
   letto come argomento di nmap: la parola sola non porta il nome dello strumento */
const dettaglioPulito = (d) => { const o = oscuraFormeDiSegreto(`nmap ${d}`); return o.startsWith('nmap ') ? o.slice(5) : oscuraFormeDiSegreto(String(d)); };
const rifiuto = (motivo, dettaglio, extra = {}) => { const d = dettaglio ? dettaglioPulito(dettaglio) : dettaglio;
  return Object.assign(new Error(`kali_run refused: ${motivo}${d ? ` (${d})` : ''}`), { code: 'KALI_RUN_RIFIUTATO', motivo, ...extra }); };
/** Il nome canonico: ultimo pezzo del percorso (/ o \), senza «.exe», minuscolo. Il confronto è sul nome, mai sulla stringa. */
export const nomeCanonicoProgramma = (p) => String(p).replace(/^.*[/\\]/u, '').replace(/\.exe$/iu, '').toLowerCase();

// ── nmap letto come lo legge nmap (getopt_long_only, optstring di nmap.cc) ─────────────────────────────────────────────────────
const OPTSTRING_NMAP = '46Ab:D:d::e:Fg:hIi:M:m:nO::o:P:p:qRrS:s:T:Vv::';
/** Tutte le opzioni lunghe di nmap (anche con un trattino solo: getopt_long_only), per riconoscere prefissi e abbreviazioni. */
const LUNGHE_NMAP = ['version', 'verbose', 'datadir', 'servicedb', 'versiondb', 'debug', 'help', 'iflist', 'release-memory', 'max-os-tries',
  'max-parallelism', 'min-parallelism', 'timing', 'max-rtt-timeout', 'min-rtt-timeout', 'initial-rtt-timeout', 'excludefile', 'exclude',
  'max-hostgroup', 'min-hostgroup', 'open', 'scanflags', 'defeat-rst-ratelimit', 'defeat-icmp-ratelimit', 'host-timeout', 'scan-delay',
  'max-scan-delay', 'max-retries', 'oA', 'oN', 'oM', 'oG', 'oS', 'oH', 'oX', 'iL', 'iR', 'sI', 'source-port', 'randomize-hosts',
  'nsock-engine', 'proxies', 'proxy', 'discovery-ignore-rst', 'osscan-limit', 'osscan-guess', 'fuzzy', 'packet-trace', 'version-trace',
  'data', 'data-string', 'data-length', 'send-eth', 'send-ip', 'stylesheet', 'no-stylesheet', 'webxml', 'rH', 'vv', 'ff', 'privileged',
  'unprivileged', 'mtu', 'append-output', 'noninteractive', 'spoof-mac', 'thc', 'badsum', 'ttl', 'traceroute', 'reason', 'allports',
  'version-intensity', 'version-light', 'version-all', 'system-dns', 'resolve-all', 'unique', 'log-errors', 'deprecated-xml-osclass',
  'adler32', 'stats-every', 'disable-arp-ping', 'route-dst', 'resume', 'script', 'script-trace', 'script-updatedb', 'script-args',
  'script-args-file', 'script-help', 'script-timeout', 'ip-options', 'min-rate', 'max-rate', 'dns-servers', 'port-ratio',
  'exclude-ports', 'top-ports', 'ipv6', 'max-retries'];
const NUMERO = /^[0-9]+$/u;
const TEMPO = /^[0-9]+(\.[0-9]+)?(ms|s|m|h)?$/u;
const LISTA = /^[0-9A-Za-z.,:/-]+$/u;
const TIMING = /^([0-5]|paranoid|sneaky|polite|normal|aggressive|insane)$/u;
/** Lunghe ammesse: nome → null (senza argomento) o l'espressione del valore. Solo il nome INTERO: le abbreviazioni si rifiutano. */
const LUNGHE_AMMESSE = new Map([
  ...['open', 'reason', 'version-light', 'version-all', 'version-trace', 'packet-trace', 'unprivileged', 'system-dns', 'randomize-hosts',
    'allports', 'noninteractive', 'no-stylesheet', 'disable-arp-ping', 'resolve-all', 'unique', 'log-errors', 'help', 'version', 'verbose',
    'script-trace', 'vv', 'iflist'].map((n) => [n, null]),
  ['top-ports', NUMERO], ['port-ratio', /^0?\.[0-9]+$|^[01]$/u], ['exclude-ports', LISTA], ['exclude', LISTA], ['host-timeout', TEMPO],
  ['scan-delay', TEMPO], ['max-scan-delay', TEMPO], ['max-retries', NUMERO], ['min-rate', TEMPO], ['max-rate', TEMPO],
  ['min-parallelism', NUMERO], ['max-parallelism', NUMERO], ['min-hostgroup', NUMERO], ['max-hostgroup', NUMERO],
  ['min-rtt-timeout', TEMPO], ['max-rtt-timeout', TEMPO], ['initial-rtt-timeout', TEMPO], ['version-intensity', /^[0-9]$/u],
  ['script', 'script'], ['script-timeout', TEMPO], ['stats-every', TEMPO], ['timing', TIMING],
]);
/** Script NSE liberi per il modello, elenco CHIUSO per NOME: ogni categoria (anche «safe», «default» e «version», che dentro hanno
 *  script broadcast ed external: cura B4R3), «-sC», «*», percorsi ed espressioni chiedono la carta della persona. */
const SCRIPT_LIBERI = new Set(['http-title', 'http-headers', 'http-server-header', 'http-methods',
  'ssl-cert', 'ssl-enum-ciphers', 'banner', 'ssh-hostkey', 'ssh2-enum-algos', 'http-robots.txt', 'dns-nsid']);

const RAW = 'raw scans and options outside a normal TCP connect scan are refused';
const serveCarta = (dettaglio) => rifiuto('this NSE script or category needs the person\'s card (carta): the model never runs it alone', dettaglio, { serveCarta: true });

function controllaScript(valore) {
  for (const pezzo of String(valore).split(',')) {
    if (!SCRIPT_LIBERI.has(pezzo.trim())) throw serveCarta(pezzo);
  }
}

/** Una lunga (con uno o due trattini): solo il nome intero e ammesso; torna quanti argv consuma oltre questo. */
function lungaNmap(corpo, argv, i, originale) {
  const uguale = corpo.indexOf('=');
  const nome = uguale === -1 ? corpo : corpo.slice(0, uguale);
  if (!LUNGHE_AMMESSE.has(nome)) {
    const esatta = LUNGHE_NMAP.includes(nome);
    const prefisso = LUNGHE_NMAP.filter((l) => l.startsWith(nome));
    if (nome === 'script-args' || nome === 'script-args-file') throw serveCarta(originale);
    if (!esatta && prefisso.length) throw rifiuto('abbreviated or ambiguous nmap options are refused: write the full name', originale);
    throw rifiuto(esatta ? RAW : 'unknown nmap option', originale);
  }
  const forma = LUNGHE_AMMESSE.get(nome);
  if (forma === null) { if (uguale !== -1) throw rifiuto('this nmap option takes no value', originale); return 0; }
  const valore = uguale !== -1 ? corpo.slice(uguale + 1) : argv[i + 1];
  if (valore === undefined) throw rifiuto('missing value for nmap option', originale);
  if (forma === 'script') controllaScript(valore);
  else if (!forma.test(valore)) throw rifiuto(RAW, `${originale} ${uguale === -1 ? valore : ''}`.trim());
  return uguale !== -1 ? 0 : 1;
}

/** Un gruppo di corte («-sTV», «-Pn», «-p80», «-s S»): come getopt; torna quanti argv consuma oltre questo. */
function corteNmap(gruppo, argv, i, originale) {
  for (let k = 0; k < gruppo.length; k += 1) {
    const c = gruppo[k];
    const pos = OPTSTRING_NMAP.indexOf(c);
    if (pos === -1 || c === ':') throw rifiuto('unknown nmap option', `-${c}`);
    const resto = gruppo.slice(k + 1);
    if (OPTSTRING_NMAP[pos + 1] === ':' && OPTSTRING_NMAP[pos + 2] === ':') { // argomento facoltativo, solo attaccato
      if (c === 'O') throw rifiuto(RAW, originale);
      if (resto && !NUMERO.test(resto) && !new RegExp(`^${c}+$`, 'u').test(resto)) throw rifiuto('unknown nmap option', originale);
      return 0;
    }
    if (OPTSTRING_NMAP[pos + 1] === ':') { // argomento obbligatorio: il resto del gruppo o l'argv dopo
      const valore = resto || argv[i + 1];
      if (valore === undefined) throw rifiuto('missing value for nmap option', originale);
      const ok = (c === 's' && /^[TVC]+$/u.test(valore)) || (c === 'P' && valore === 'n') || (c === 'p' && /^[0-9,-]+$/u.test(valore))
        || (c === 'T' && TIMING.test(valore)) || (c === 'M' && NUMERO.test(valore));
      if (!ok) throw rifiuto(RAW, `-${c} ${valore}`);
      if (c === 's' && valore.includes('C')) throw serveCarta(`-s${valore}: -sC runs the «default» script category`);
      return resto ? 0 : 1;
    }
    if (!'46FnRrVh'.includes(c)) throw rifiuto(RAW, `-${c}`);
  }
  return 0;
}

/** Le opzioni di nmap lette come le legge nmap (permutazione GNU, «--» chiude); torna gli argomenti posizionali (i bersagli). */
export function bersagliNmap(argv) {
  const posizionali = [];
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--') { posizionali.push(...argv.slice(i + 1)); break; }
    if (a.length < 2 || a[0] !== '-') { posizionali.push(a); continue; }
    if (a.startsWith('--')) { i += lungaNmap(a.slice(2), argv, i, a); continue; }
    const corpo = a.slice(1);
    const nome = corpo.split('=')[0];
    // getopt_long_only: «-xyz» si prova prima come lunga (nome intero o prefisso), poi come gruppo di corte
    if (corpo.length > 1 && LUNGHE_NMAP.some((l) => l === nome || l.startsWith(nome))) { i += lungaNmap(corpo, argv, i, a); continue; }
    i += corteNmap(corpo, argv, i, a);
  }
  return posizionali;
}

/**
 * ⭐ Il controllo dell'argv del modello. Lancia `KALI_RUN_RIFIUTATO` con il motivo; altrimenti torna una COPIA dell'argv con
 *   argv[0] sul percorso canonico. Con `target`, ogni bersaglio deve essere lui per HOST CANONICO (cura B4R3, mai sottostringa);
 *   le opzioni degli altri programmi si leggono con l'elenco chiuso di opzioni-kali.mjs.
 */
export function controllaArgvKaliRun(argv, { target = null } = {}) {
  if (!Array.isArray(argv) || argv.length === 0 || argv.length > 64) throw rifiuto('argv must be a non-empty array of strings');
  for (const a of argv) {
    if (typeof a !== 'string' || a.length > 1024) throw rifiuto('argv must be a non-empty array of strings');
    if (/[\0-\x1f\x7f]/u.test(a)) throw rifiuto('control characters in an argument');
  }
  const programma = nomeCanonicoProgramma(argv[0]);
  if (!/^[a-z0-9][a-z0-9._+-]*$/u.test(programma)) throw rifiuto('not a program name', argv[0]);
  if (PROGRAMMI_ROOT.has(programma)) throw rifiuto('root is never available to the model', programma);
  if (GUSCI.has(programma)) throw rifiuto('a shell string is not an argv: give the program directly', programma);
  if (INVOLUCRI.has(programma)) throw rifiuto('wrappers that run another command are refused', programma);
  if (INTERPRETI.test(programma)) throw rifiuto('interpreters that run free code are refused', programma);
  if (ESECUTORI_REMOTI.has(programma)) throw rifiuto('programs that execute commands or open shells are refused', programma);
  if (PROGRAMMI_GREZZI.has(programma)) throw rifiuto('raw packet tools are refused: only normal TCP', programma);
  const canonico = PROGRAMMI_KALI_RUN[programma];
  if (!canonico) throw rifiuto('program not in the kali_run list', programma);
  if (argv[0] !== programma && argv[0] !== canonico) throw rifiuto('give the bare program name or its canonical path', argv[0]);
  for (const a of argv.slice(1)) {
    if (/^-{1,2}privileged(=|$)/u.test(a)) throw rifiuto('root is never available to the model', a);
    if (/^(--user=|-u=?)(root|0)$/iu.test(a)) throw rifiuto('root is never available to the model', a);
  }
  for (let i = 1; i < argv.length; i += 1) {
    if (/^(-u|--user)$/u.test(argv[i]) && /^(root|0)$/iu.test(argv[i + 1] ?? '')) throw rifiuto('root is never available to the model', `${argv[i]} ${argv[i + 1]}`);
  }
  if (programma === 'nmap') {
    const bersagli = bersagliNmap(argv);
    const altro = target === null ? undefined : bersagli.find((b) => !stessoHost(b, target));
    if (altro !== undefined) throw rifiuto('nmap targets must be exactly the declared target', altro);
  } else {
    controllaOpzioniKali(programma, argv.slice(1), { target });
  }
  return [canonico, ...argv.slice(1)];
}

/** L'argv completo di wsl.exe per un `kali_run` già controllato. Nell'ambito passa da proxychains (l'unica strada è il proxy). */
export function argomentiWslKaliRun({ argv, ambito = null, target = null }) {
  const pulito = controllaArgvKaliRun(argv, { target });
  const destinazione = destinazioneKali(ambito);
  const comando = destinazione === 'ambito' ? ['proxychains4', '-q', '-f', FILE_PROXYCHAINS, ...pulito] : pulito;
  return { destinazione, pulito, argomenti: argomentiIngressoKali({ destinazione, utente: UTENTE_KALI, comando }) };
}

/**
 * Esegue un `kali_run` (dopo il controllo). Niente qui inventa un processo: `spawnFn` è iniettato nelle prove.
 * @returns {Promise<{ok:boolean, esito:string, exitCode:number|null, uscita:string, troncata:boolean, byteTotali:number,
 *   hashUscita:string, etichetta:string, destinazione:string}>}
 */
export async function eseguiKaliRun(input, {
  funzioniCyberAccese = false, ambito = null, registro = null, via = 'pc', piattaforma = process.platform, spawnFn = spawn,
  maxByte = USCITA_KALI_RUN_MASSIMA_BYTE,
} = {}) {
  if (funzioniCyberAccese !== true) throw rifiuto('the cyber features are off');
  if (piattaforma !== 'win32') throw rifiuto('kali_run runs only on the PC: from the phone it goes through the PC');
  const { argv, target, timeout_ms: timeoutMs = TIMEOUT_KALI_RUN_MS, ...resto } = input ?? {};
  if (Object.keys(resto).length) throw rifiuto('unknown field', Object.keys(resto)[0]);
  if (typeof target !== 'string' || !target || target.length > 253) throw rifiuto('a target is needed');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > TIMEOUT_KALI_RUN_MASSIMO_MS) throw rifiuto('timeout out of range');
  // ⛔ Cura B4R2: senza un registro scrivibile kali_run NON parte; la voce va su disco PRIMA del lancio, l'esito DOPO.
  if (!registro || typeof registro.registra !== 'function') throw rifiuto('no writable signed log: kali_run does not start');
  const comandoTesto = Array.isArray(argv) ? JSON.stringify(argv) : String(argv);
  let preparato;
  try { preparato = argomentiWslKaliRun({ argv, ambito, target }); }
  catch (e) {
    try { registro.registra({ chi: 'modello', via, comando: comandoTesto, bersaglio: target, esito: 'rifiutato', hashUscita: null }); } catch { /* il rifiuto resta */ }
    throw e;
  }
  const comandoFinale = JSON.stringify(preparato.pulito);
  try { registro.registra({ chi: 'modello', via, comando: comandoFinale, bersaglio: target, esito: 'avviato', hashUscita: null }); }
  catch (e) { throw rifiuto('the signed log cannot be written: nothing was run', e?.code ?? e?.message); }
  const hash = createHash('sha256');
  const pezzi = []; let byteTotali = 0; let tenuti = 0;
  const { exitCode, scaduto } = await new Promise((risolvi, rigetta) => {
    let figlio;
    try { figlio = spawnFn('wsl.exe', preparato.argomenti, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { rigetta(e); return; }
    let finito = false; let scaduto = false;
    const timer = setTimeout(() => { scaduto = true; try { figlio.kill('SIGKILL'); } catch { /* già morto */ } }, timeoutMs);
    const prendi = (dati) => {
      const b = Buffer.isBuffer(dati) ? dati : Buffer.from(String(dati));
      hash.update(b); byteTotali += b.length;
      if (tenuti < maxByte) { const parte = b.subarray(0, maxByte - tenuti); pezzi.push(parte); tenuti += parte.length; }
    };
    figlio.stdout?.on('data', prendi);
    figlio.stderr?.on('data', prendi);
    const chiudi = (codice) => { if (finito) return; finito = true; clearTimeout(timer); risolvi({ exitCode: codice, scaduto }); };
    figlio.on('error', (e) => { if (finito) return; finito = true; clearTimeout(timer); rigetta(e); });
    figlio.on('close', (codice) => chiudi(typeof codice === 'number' ? codice : null));
  });
  const hashUscita = hash.digest('hex');
  const esito = scaduto ? 'timeout' : `exit:${exitCode}`;
  let registrato = true;
  try { registro.registra({ chi: 'modello', via, comando: comandoFinale, bersaglio: target, esito, hashUscita }); } catch { registrato = false; }
  return {
    registrato,
    ok: !scaduto && exitCode === 0, esito, exitCode, uscita: Buffer.concat(pezzi).toString('utf8'), troncata: byteTotali > tenuti,
    byteTotali, hashUscita, etichetta: ENFORCEMENT_KALI, destinazione: preparato.destinazione,
  };
}
