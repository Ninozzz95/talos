/*
 * ⛔⛔ TALOS Cyber, cura B4R3 (verifica 5, 16/12/2026) — le opzioni di ogni programma di `kali_run` (tranne nmap, che ha il suo
 *   lettore in attrezzo-kali-run.mjs) lette COME LE LEGGE QUEL PROGRAMMA, e il bersaglio confrontato per HOST CANONICO.
 *   · Elenco CHIUSO di opzioni per programma, mai una lista nera: un'opzione che non è qui si rifiuta. Forme attaccate («-ofile»,
 *     «-sSo/x»), separate («-o file») e con l'uguale («--output=file») lette tutte, ognuna come la legge quel programma.
 *   · File scritti SOLO nella cartella di lavoro della console (CARTELLA_LAVORO_KALI), mai file con il punto davanti; file letti
 *     solo dalle liste di parole di Kali; nessun file locale spedito al bersaglio (-d @file, -F x=@file, -H @file, -T, -K…).
 *   · Niente proxy, --resolve, --connect-to, DoH, interfaccia: la strada è solo quella del recinto.
 *   · Host canonico: forma WHATWG (IP decimali/ottali/esadecimali → quattro numeri, IDN → punycode, IPv6 tra parentesi), URL con
 *     userinfo («http://t@altro/») o con glob nell'host rifiutati; mai un confronto per sottostringa.
 *   · Server DNS/whois interrogati (dig @x, host … x, nslookup … x, whois -h x, dnsrecon -n x): il bersaglio, un host dell'ambito
 *     oppure un risolutore pubblico dell'elenco chiuso.
 * ⛔ Cura B4R4 (verifica 7, 16/12): ffuf SOSTITUISCE ogni parola chiave (FUZZ, o quella scelta con «-w lista:PAROLA», anche di
 *   sole cifre) con ogni riga della lista, ovunque nell'URL e negli header. Il controllo vede l'URL PRIMA della sostituzione,
 *   quindi una parola chiave nella parte host dell'URL (schema, host, porta) o nell'header Host (o nel nome di un header) si
 *   rifiuta: «-w lista:5 -u http://10.0.0.5/» colpirebbe 10.0.0.<parola>. Gli altri programmi dell'elenco non sostituiscono
 *   niente nell'host: gobuster solo «dir» e «dns» (niente vhost né fuzz, -p non ammessa), wfuzz non è nell'elenco.
 */
import { UTENTE_KALI } from './casa-kali.mjs';

export const CARTELLA_LAVORO_KALI = `/home/${UTENTE_KALI}/lavoro`;
const CARTELLE_PAROLE = ['/usr/share/wordlists/', '/usr/share/seclists/', '/usr/share/dirb/wordlists/', '/usr/share/dirbuster/wordlists/',
  '/usr/share/wfuzz/wordlist/', `${CARTELLA_LAVORO_KALI}/`];
export const RISOLUTORI_PUBBLICI = Object.freeze(['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9', '149.112.112.112',
  '208.67.222.222', '208.67.220.220', '[2606:4700:4700::1111]', '[2001:4860:4860::8888]']);
export const SERVER_WHOIS_PUBBLICI = Object.freeze(['whois.iana.org', 'whois.arin.net', 'whois.ripe.net', 'whois.apnic.net',
  'whois.lacnic.net', 'whois.afrinic.net', 'whois.verisign-grs.com', 'whois.pir.org', 'whois.nic.it']);

const rifiuto = (motivo, dettaglio) => Object.assign(new Error(`kali_run refused: ${motivo}${dettaglio ? ` (${dettaglio})` : ''}`),
  { code: 'KALI_RUN_RIFIUTATO', motivo });

/** L'host nella forma canonica WHATWG, o null se non è un host semplice (niente porta, userinfo, percorso, spazi, %). */
export function hostCanonico(valore) {
  let s = String(valore ?? '').trim();
  if (!s || s.length > 255 || /[\s\\/@?#%{}<>^|`"']/u.test(s)) return null;
  if (s.startsWith('[') !== s.endsWith(']')) return null;
  const ipv6 = s.startsWith('[') ? s : (s.includes(':') ? `[${s}]` : null);
  if (!ipv6 && s.endsWith('.')) s = s.slice(0, -1);
  try {
    const u = new URL(`http://${ipv6 ?? s}/`);
    if (u.port || u.username || u.password || !u.hostname) return null;
    return u.hostname;
  } catch { return null; }
}

/** L'host solo se è GIÀ scritto nella forma canonica (maiuscole e punto finale a parte): «010.0.0.5», «0x0a000005», «167772165»,
 *  «bücher.de» si rifiutano, perché ogni programma (getaddrinfo, inet_aton, WHATWG, curl) li legge a modo suo. */
export function hostEsatto(valore) {
  const c = hostCanonico(valore);
  if (c === null) return null;
  const nudo = String(valore).trim().replace(/^\[|\]$/gu, '').replace(/\.$/u, '').toLowerCase();
  return nudo === c.replace(/^\[|\]$/gu, '') ? c : null;
}

/** «host» o «host:porta» (IPv6 tra parentesi): l'host canonico o null. */
export function hostConPorta(valore) {
  const s = String(valore ?? '');
  if (!s.startsWith('[') && (s.match(/:/gu) ?? []).length > 1) return hostEsatto(s); // IPv6 nudo
  const m = /^(\[[^\]]*\]|[^:[\]]+)(?::([0-9]{1,5}))?$/u.exec(s);
  return m ? hostEsatto(m[1]) : null;
}

/** L'host di un URL http(s) (anche senza schema), letto come lo legge curl: userinfo, glob e schemi diversi ⇒ null. */
export function hostDaUrl(valore) {
  const s = String(valore ?? '');
  if (!s || /[\s\\]/u.test(s)) return null;
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//u.exec(s);
  if (m && !/^https?$/iu.test(m[1])) return null;
  // senza schema: niente «file:», «gopher:»… e niente host che curl indovina come altro protocollo (ftp., ldap., …)
  if (!m && (/^[A-Za-z][A-Za-z0-9+.-]*:(?![0-9])/u.test(s) || /^(ftp|dict|ldap|imap|smtp|pop3|tftp)\./iu.test(s))) return null;
  const autorita = (m ? s.slice(m[0].length) : s).split(/[/?#]/u)[0];
  if (!autorita || /[@{}%]/u.test(autorita)) return null;
  return hostConPorta(autorita);
}

export const stessoHost = (a, b) => {
  const ca = hostEsatto(a);
  return a === b || (ca !== null && ca === hostEsatto(b));
};

/** Un file che il programma SCRIVE: solo dentro la cartella di lavoro, pezzi senza punto davanti (mai «..», mai .bashrc). */
export function fileDiLavoro(valore) {
  const s = String(valore ?? '');
  if (!s.startsWith(`${CARTELLA_LAVORO_KALI}/`)) return false;
  return s.slice(CARTELLA_LAVORO_KALI.length + 1).split('/').every((p) => /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/u.test(p));
}

/** Un file che il programma LEGGE e manda al bersaglio riga per riga (liste di parole): solo dalle cartelle delle liste. */
const PAROLA_CHIAVE = /:([A-Z0-9_]+)$/u;
export function fileDiParole(valore, { conParola = false } = {}) {
  let s = String(valore ?? '');
  if (conParola) { const k = PAROLA_CHIAVE.exec(s); if (k) s = s.slice(0, -k[0].length); }
  const base = CARTELLE_PAROLE.find((c) => s.startsWith(c));
  return Boolean(base) && s.slice(base.length).split('/').every((p) => /^[A-Za-z0-9_][A-Za-z0-9._+-]{0,127}$/u.test(p));
}

// ── i tipi dei valori ───────────────────────────────────────────────────────────────────────────────────────────────────────
const re = (r) => (v) => r.test(v);
const TESTO = (v) => !/^[@<]/u.test(v);                       // mai «@file» né «<file»
const NUM = re(/^[0-9]+(\.[0-9]+)?(ms|s|m|h)?$/u);
const LISTA = re(/^[0-9A-Za-z.,_:/-]{1,256}$/u);
const METODO = re(/^[A-Za-z]{1,16}$/u);
const USCITA = (v) => fileDiLavoro(v);
const PAROLE = (v) => fileDiParole(v);
const TIPI_DNS = new Set(['a', 'aaaa', 'mx', 'ns', 'soa', 'txt', 'cname', 'ptr', 'srv', 'caa', 'any', 'axfr', 'ds', 'dnskey', 'nsec',
  'nsec3', 'rrsig', 'hinfo', 'naptr', 'tlsa', 'spf']);
const TIPO_DNS = (v) => TIPI_DNS.has(String(v).toLowerCase());
const CLASSE_DNS = re(/^(in|IN|ch|CH|hs|HS)$/u);
/** I tipi speciali: il valore è un bersaglio o un server, si raccoglie e si confronta alla fine. */
const URL_ = 'url'; const URL_O_HOST = 'url-o-host'; const HOST = 'host'; const HOST_PORTA = 'host-porta'; const SERVER = 'server';
const SERVER_LISTA = 'server-lista'; const WHOIS = 'whois';
/** ffuf: la lista con la sua parola chiave e gli header, raccolti per il confronto con la parte host dell'URL (cura B4R4). */
const PAROLE_FFUF = 'parole-ffuf'; const HEADER_FFUF = 'header-ffuf';

/** Opzioni curl che leggono un file con «@» o «<»: rifiutate così (l'upload di un file locale al bersaglio). */
const DATI = (v) => !/^@/u.test(v);
const URLENCODE = (v) => !/^[^=]*@/u.test(v);
const FORM = (v) => !/[@<]/u.test(v);
const COOKIE = (v) => v.includes('=') && !/^[@<-]/u.test(v);

// ── gli elenchi chiusi ──────────────────────────────────────────────────────────────────────────────────────────────────────
const f = null; // opzione senza valore
const CURL = {
  stile: 'gnu', uguale: false,
  corte: { s: f, S: f, I: f, i: f, k: f, L: f, v: f, f: f, G: f, N: f, 4: f, 6: f, '#': f, o: USCITA, X: METODO, H: TESTO, A: TESTO,
    e: TESTO, m: NUM, d: DATI, F: FORM, b: COOKIE, u: TESTO, r: LISTA, D: USCITA, Y: NUM, y: NUM },
  lunghe: { silent: f, 'show-error': f, head: f, include: f, insecure: f, location: f, verbose: f, fail: f, 'fail-with-body': f,
    get: f, 'no-buffer': f, compressed: f, 'http1.0': f, 'http1.1': f, http2: f, 'http2-prior-knowledge': f, 'path-as-is': f,
    'tlsv1.2': f, 'tlsv1.3': f, ipv4: f, ipv6: f, 'no-progress-meter': f, globoff: f, raw: f, 'no-keepalive': f,
    output: USCITA, request: METODO, header: TESTO, 'user-agent': TESTO, referer: TESTO, 'max-time': NUM, 'connect-timeout': NUM,
    'max-redirs': NUM, retry: NUM, 'retry-delay': NUM, 'retry-max-time': NUM, 'max-filesize': NUM, data: DATI, 'data-raw': () => true,
    'data-ascii': DATI, 'data-binary': DATI, 'data-urlencode': URLENCODE, json: DATI, form: FORM, 'form-string': () => true,
    cookie: COOKIE, user: TESTO, range: LISTA, 'dump-header': USCITA, url: URL_, 'limit-rate': LISTA, 'speed-limit': NUM,
    'speed-time': NUM },
  posizionale: URL_,
};
const WHATWEB = {
  stile: 'gnu', uguale: true,
  corte: { a: re(/^[1-4]$/u), v: f, q: f, U: TESTO, H: TESTO, t: NUM, c: TESTO },
  lunghe: { aggression: re(/^[1-4]$/u), verbose: f, quiet: f, 'no-errors': f, color: re(/^(never|always|auto)$/u),
    colour: re(/^(never|always|auto)$/u), 'user-agent': TESTO, header: TESTO, 'max-threads': NUM, 'open-timeout': NUM, 'read-timeout': NUM,
    wait: NUM, 'max-redirects': NUM, 'follow-redirect': re(/^(never|same-site|http-only)$/u), 'log-brief': USCITA, 'log-verbose': USCITA,
    'log-json': USCITA, 'log-xml': USCITA, cookie: TESTO },
  posizionale: URL_O_HOST,
};
const NIKTO = {
  stile: 'lunghe1',
  lunghe: { h: URL_O_HOST, host: URL_O_HOST, p: LISTA, port: LISTA, ssl: f, nossl: f, o: USCITA, output: USCITA, F: LISTA, Format: LISTA,
    timeout: NUM, maxtime: NUM, nointeractive: f, T: LISTA, Tuning: LISTA, D: LISTA, Display: LISTA, useragent: TESTO, root: TESTO,
    no404: f, ask: re(/^(yes|no|auto)$/u), Pause: NUM },
  posizionale: null,
};
const FFUF = {
  stile: 'lunghe1',
  lunghe: { u: URL_, w: PAROLE_FFUF, o: USCITA, of: LISTA, mc: LISTA, ml: LISTA, mr: TESTO, ms: LISTA,
    mw: LISTA, mt: LISTA, fc: LISTA, fl: LISTA, fr: TESTO, fs: LISTA, fw: LISTA, ft: LISTA, t: NUM, H: HEADER_FFUF, X: METODO, d: TESTO,
    b: TESTO, e: LISTA, recursion: f, 'recursion-depth': NUM, 'recursion-strategy': LISTA, timeout: NUM, rate: NUM, p: LISTA, ac: f,
    c: f, s: f, v: f, maxtime: NUM, 'maxtime-job': NUM, ic: f, sf: f, se: f, sa: f, noninteractive: f, r: f, json: f,
    mode: re(/^(clusterbomb|pitchfork|sniper)$/u), fmode: re(/^(and|or)$/u), mmode: re(/^(and|or)$/u) },
  posizionale: null,
};
const GOBUSTER_COMUNI = { w: PAROLE, wordlist: PAROLE, o: USCITA, output: USCITA, t: NUM, threads: NUM, q: f, quiet: f, z: f,
  'no-progress': f, timeout: NUM, delay: NUM, 'no-error': f, v: f, verbose: f, 'no-color': f };
const sepGnu = (o) => { const corte = {}; const lunghe = {}; for (const [k, v] of Object.entries(o)) (k.length === 1 ? corte : lunghe)[k] = v; return { corte, lunghe }; };
const GOBUSTER = {
  dir: { stile: 'gnu', uguale: true, ...sepGnu({ ...GOBUSTER_COMUNI, u: URL_, url: URL_, x: LISTA, extensions: LISTA, s: LISTA,
    'status-codes': LISTA, b: LISTA, 'status-codes-blacklist': LISTA, 'exclude-length': LISTA, k: f, 'no-tls-validation': f, e: f,
    expanded: f, n: f, 'no-status': f, r: f, 'follow-redirect': f, a: TESTO, useragent: TESTO, H: TESTO, headers: TESTO, c: TESTO,
    cookies: TESTO, m: METODO, method: METODO, f: f, 'add-slash': f, d: f, 'discover-backup': f, 'random-agent': f }), posizionale: null },
  dns: { stile: 'gnu', uguale: true, ...sepGnu({ ...GOBUSTER_COMUNI, d: HOST, domain: HOST, do: HOST, i: f, 'show-ips': f,
    'show-cname': f, wildcard: f }), posizionale: null },
};
const FEROXBUSTER = {
  stile: 'gnu', uguale: true, ...sepGnu({ u: URL_, url: URL_, w: PAROLE, wordlist: PAROLE, o: USCITA, output: USCITA, t: NUM, threads: NUM,
    d: NUM, depth: NUM, x: LISTA, extensions: LISTA, s: LISTA, 'status-codes': LISTA, C: LISTA, 'filter-status': LISTA, S: LISTA,
    'filter-size': LISTA, W: LISTA, 'filter-words': LISTA, N: LISTA, 'filter-lines': LISTA, k: f, insecure: f, q: f, quiet: f, silent: f,
    n: f, 'no-recursion': f, a: TESTO, 'user-agent': TESTO, H: TESTO, headers: TESTO, b: TESTO, cookies: TESTO, m: LISTA, methods: LISTA,
    r: f, redirects: f, 'time-limit': NUM, 'rate-limit': NUM, T: NUM, timeout: NUM, 'no-state': f, 'dont-filter': f, e: f,
    'extract-links': f, L: NUM, 'scan-limit': NUM, 'auto-tune': f, 'auto-bail': f, f: f, 'add-slash': f, A: f, 'random-agent': f,
    v: f, verbosity: f, json: f }),
  posizionale: null,
};
const DIRB = { stile: 'semplice', corte: { a: TESTO, c: TESTO, H: TESTO, o: USCITA, X: LISTA, N: NUM, z: NUM, u: TESTO, r: f, S: f,
  w: f, f: f, i: f, l: f, t: f, v: f } };
const SSLSCAN = {
  stile: 'gnu', uguale: 'solo', corte: {},
  lunghe: { ...Object.fromEntries(['show-certificate', 'show-certificates', 'no-colour', 'no-color', 'no-cipher-details', 'no-ciphersuites',
    'no-compression', 'no-fallback', 'no-groups', 'no-heartbleed', 'no-renegotiation', 'show-ciphers', 'show-client-cas', 'show-sigs',
    'show-times', 'ssl2', 'ssl3', 'tls10', 'tls11', 'tls12', 'tls13', 'tlsall', 'ipv4', 'ipv6', 'ocsp', 'iana-names', 'bugs', 'verbose',
    'version', 'rdp', 'xmpp-server', 'starttls-ftp', 'starttls-imap', 'starttls-irc', 'starttls-ldap', 'starttls-mysql', 'starttls-pop3',
    'starttls-psql', 'starttls-smtp', 'starttls-xmpp'].map((n) => [n, f])),
  xml: USCITA, timeout: NUM, 'connect-timeout': NUM, sleep: NUM, 'sni-name': re(/^[A-Za-z0-9.-]{1,253}$/u) },
  posizionale: HOST_PORTA,
};
const WAFW00F = {
  stile: 'gnu', uguale: true, ...sepGnu({ a: f, findall: f, r: f, noredirect: f, v: f, verbose: f, l: f, list: f, t: TESTO, test: TESTO,
    o: USCITA, output: USCITA, f: re(/^(csv|json|text)$/u), format: re(/^(csv|json|text)$/u), T: NUM, timeout: NUM, 'no-colors': f }),
  posizionale: URL_O_HOST,
};
const WHOIS_SPEC = { stile: 'gnu', uguale: true, corte: { h: WHOIS, p: NUM, H: f, I: f }, lunghe: { host: WHOIS, port: NUM, verbose: f }, posizionale: HOST };
const DNSRECON = {
  stile: 'gnu', uguale: true, ...sepGnu({ d: HOST, domain: HOST, n: SERVER_LISTA, name_server: SERVER_LISTA,
    t: (v) => String(v).split(',').every((x) => ['std', 'srv', 'axfr', 'brt'].includes(x)),
    type: (v) => String(v).split(',').every((x) => ['std', 'srv', 'axfr', 'brt'].includes(x)), D: PAROLE, dictionary: PAROLE, a: f,
    z: f, threads: NUM, lifetime: NUM, tcp: f, f: f, iw: f, disable_check_recursion: f, disable_check_bindversion: f, v: f,
    x: USCITA, xml: USCITA, c: USCITA, csv: USCITA, j: USCITA, json: USCITA }),
  posizionale: null,
};
const HOST_SPEC = { stile: 'gnu', uguale: false, corte: { a: f, A: f, C: f, d: f, l: f, n: f, r: f, s: f, T: f, U: f, w: f, v: f, 4: f, 6: f,
  c: CLASSE_DNS, N: NUM, p: NUM, R: NUM, t: TIPO_DNS, W: NUM }, lunghe: {}, posizionale: 'host-poi-server' };
const DIG_PIU = new Set(['short', 'all', 'answer', 'authority', 'additional', 'stats', 'cmd', 'comments', 'question', 'multiline',
  'dnssec', 'tcp', 'vc', 'time', 'tries', 'retry', 'nsid', 'recurse', 'identify', 'ttlid', 'rrcomments', 'cdflag', 'adflag']);
const NSLOOKUP_OPZ = { type: TIPO_DNS, query: TIPO_DNS, q: TIPO_DNS, class: CLASSE_DNS, port: NUM, timeout: NUM, retry: NUM, debug: f,
  nodebug: f, d2: f, nod2: f, vc: f, novc: f, recurse: f, norecurse: f, fail: f, nofail: f };

// ── i lettori ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
function valuta(tipo, valore, originale, raccolta) {
  if (valore === undefined) throw rifiuto('missing value for an option', originale);
  if (typeof tipo === 'function') { if (!tipo(valore)) throw rifiuto('option value refused: files are written only in the console work folder, local files are never sent', `${originale} ${valore}`); return; }
  raccolta.push({ tipo, valore, originale });
}

/** getopt_long: corte raggruppate e attaccate; lunghe «--nome=valore» (se il programma lo legge) o «--nome valore». */
function leggiGnu(spec, args, raccolta, posizionali) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--') { posizionali.push(...args.slice(i + 1)); break; }
    if (a.length < 2 || a[0] !== '-') { posizionali.push(a); continue; }
    if (a.startsWith('--')) {
      const uguale = a.indexOf('=');
      const nome = uguale === -1 ? a.slice(2) : a.slice(2, uguale);
      if (!Object.hasOwn(spec.lunghe, nome)) throw rifiuto('option not in the allowed list for this program', a);
      const tipo = spec.lunghe[nome];
      if (uguale !== -1 && spec.uguale === false) throw rifiuto('this program does not read «--option=value»', a);
      if (tipo === null) { if (uguale !== -1) throw rifiuto('this option takes no value', a); continue; }
      if (uguale === -1 && spec.uguale === 'solo') throw rifiuto('this program reads values only as «--option=value»', a);
      if (uguale !== -1) valuta(tipo, a.slice(uguale + 1), a, raccolta);
      else { valuta(tipo, args[i + 1], a, raccolta); i += 1; }
      continue;
    }
    for (let k = 1; k < a.length; k += 1) {
      const c = a[k];
      if (!Object.hasOwn(spec.corte, c)) throw rifiuto('option not in the allowed list for this program', `-${c}`);
      const tipo = spec.corte[c];
      if (tipo === null) continue;
      const resto = a.slice(k + 1);
      if (resto.startsWith('=')) throw rifiuto('an attached value starting with «=» is read differently by each program', a);
      if (resto) valuta(tipo, resto, a, raccolta);
      else { valuta(tipo, args[i + 1], a, raccolta); i += 1; }
      break;
    }
  }
}

/** Go flag / Getopt::Long senza raggruppamento: «-nome», «--nome», «-nome=valore», «-nome valore». */
function leggiLunghe1(spec, args, raccolta, posizionali) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--') { posizionali.push(...args.slice(i + 1)); break; }
    if (a.length < 2 || a[0] !== '-') { posizionali.push(a); continue; }
    const corpo = a.replace(/^--?/u, '');
    const uguale = corpo.indexOf('=');
    const nome = uguale === -1 ? corpo : corpo.slice(0, uguale);
    if (!Object.hasOwn(spec.lunghe, nome)) throw rifiuto('option not in the allowed list for this program', a);
    const tipo = spec.lunghe[nome];
    if (tipo === null) { if (uguale !== -1 && !/^(true|false)$/u.test(corpo.slice(uguale + 1))) throw rifiuto('this option takes no value', a); continue; }
    if (uguale !== -1) valuta(tipo, corpo.slice(uguale + 1), a, raccolta);
    else { valuta(tipo, args[i + 1], a, raccolta); i += 1; }
  }
}

/** dirb: «dirb <url> [liste] [-opzione valore]…», ogni opzione da sola. */
function leggiDirb(args, raccolta, posizionali) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a.length === 2 && a[0] === '-' && Object.hasOwn(DIRB.corte, a[1])) {
      const tipo = DIRB.corte[a[1]];
      if (tipo !== null) { valuta(tipo, args[i + 1], a, raccolta); i += 1; }
      continue;
    }
    if (a[0] === '-') throw rifiuto('option not in the allowed list for this program', a);
    posizionali.push(a);
  }
  if (!posizionali.length) throw rifiuto('dirb needs the target URL');
  raccolta.push({ tipo: URL_, valore: posizionali[0], originale: posizionali[0] });
  for (const p of posizionali.slice(1, 2)) for (const lista of p.split(',')) if (!fileDiParole(lista)) throw rifiuto('word lists are read only from the Kali word list folders', lista);
  if (posizionali.length > 2) throw rifiuto('unexpected arguments for dirb', posizionali[2]);
}

/** dig: «@server», «+opzione», «-x ip», «-t tipo», nome, tipo, classe. */
function leggiDig(args, raccolta) {
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a.startsWith('@')) { raccolta.push({ tipo: SERVER, valore: a.slice(1), originale: a }); continue; }
    if (a.startsWith('+')) {
      const m = /^\+(no)?([a-z]+)(=[0-9]{1,5})?$/u.exec(a);
      if (!m || !DIG_PIU.has(m[2])) throw rifiuto('dig option not in the allowed list', a);
      continue;
    }
    if (a.startsWith('-') && a.length > 1) {
      const c = a[1]; const resto = a.slice(2);
      if ('46ruiv'.includes(c) && !resto) continue;
      const tipi = { x: HOST, q: HOST, t: TIPO_DNS, c: CLASSE_DNS, p: NUM };
      if (!Object.hasOwn(tipi, c)) throw rifiuto('dig option not in the allowed list', a);
      if (resto) valuta(tipi[c], resto, a, raccolta); else { valuta(tipi[c], args[i + 1], a, raccolta); i += 1; }
      continue;
    }
    if (TIPO_DNS(a) || CLASSE_DNS(a)) continue;
    raccolta.push({ tipo: HOST, valore: a, originale: a });
  }
}

/** nslookup: «-opzione[=valore]», poi il nome e al massimo il server. */
function leggiNslookup(args, raccolta) {
  const pos = [];
  for (const a of args) {
    if (a.startsWith('-')) {
      const uguale = a.indexOf('=');
      const nome = uguale === -1 ? a.slice(1) : a.slice(1, uguale);
      if (!Object.hasOwn(NSLOOKUP_OPZ, nome)) throw rifiuto('nslookup option not in the allowed list', a);
      const tipo = NSLOOKUP_OPZ[nome];
      if ((tipo === null) !== (uguale === -1)) throw rifiuto('nslookup option value', a);
      if (tipo !== null) valuta(tipo, a.slice(uguale + 1), a, raccolta);
      continue;
    }
    pos.push(a);
  }
  if (pos.length < 1 || pos.length > 2) throw rifiuto('nslookup takes the name and at most one server', pos.join(' '));
  raccolta.push({ tipo: HOST, valore: pos[0], originale: pos[0] });
  if (pos[1] !== undefined) raccolta.push({ tipo: SERVER, valore: pos[1], originale: pos[1] });
}

/** Schema, «://» e autorità di un URL (anche senza schema): la parte che decide DOVE va la richiesta. */
function parteHostDiUrl(valore) {
  const s = String(valore ?? '');
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):\/\//u.exec(s);
  return (m ? m[0] : '') + (m ? s.slice(m[0].length) : s).split(/[/?#]/u)[0];
}

/** ⭐ Cura B4R4: le parole chiave di ffuf mai nella parte host dell'URL, mai nel nome di un header, mai nell'header Host. */
function controllaParoleChiaveFfuf(raccolta) {
  const parole = [];
  for (const { tipo, valore, originale } of raccolta) {
    if (tipo === PAROLE_FFUF) {
      if (!fileDiParole(valore, { conParola: true })) throw rifiuto('word lists are read only from the Kali word list folders', `${originale} ${valore}`);
      parole.push(PAROLA_CHIAVE.exec(valore)?.[1] ?? 'FUZZ');
    } else if (tipo === HEADER_FFUF && !TESTO(valore)) throw rifiuto('option value refused: local files are never sent', `${originale} ${valore}`);
  }
  if (!parole.length) return;
  const dentro = (testo) => parole.find((k) => testo.includes(k));
  for (const { tipo, valore, originale } of raccolta) {
    const k = tipo === URL_ ? dentro(parteHostDiUrl(valore)) : undefined;
    if (k) throw rifiuto(`the ffuf keyword «${k}» is in the host part of the URL: ffuf would replace it with every word and leave the target`, originale);
    if (tipo === HEADER_FFUF) {
      const nome = String(valore).split(':')[0];
      if (dentro(nome) || (nome.trim().toLowerCase() === 'host' && dentro(String(valore)))) {
        throw rifiuto('an ffuf keyword in a header name or in the Host header would send the requests to other hosts', `${originale} ${valore}`);
      }
    }
  }
}

const SPEC = { curl: CURL, whatweb: WHATWEB, nikto: NIKTO, ffuf: FFUF, feroxbuster: FEROXBUSTER, sslscan: SSLSCAN, wafw00f: WAFW00F,
  whois: WHOIS_SPEC, dnsrecon: DNSRECON, host: HOST_SPEC };

/**
 * ⭐ Legge l'argv (senza argv[0]) come lo legge `programma` e confronta ogni bersaglio e ogni server col bersaglio dichiarato
 *   per host canonico. Lancia KALI_RUN_RIFIUTATO. `ammessi`: gli host dell'ambito (server DNS/whois ammessi oltre al bersaglio).
 */
export function controllaOpzioniKali(programma, args, { target = null, ammessi = [] } = {}) {
  const raccolta = []; const posizionali = [];
  if (programma === 'dig') leggiDig(args, raccolta);
  else if (programma === 'nslookup') leggiNslookup(args, raccolta);
  else if (programma === 'dirb') leggiDirb(args, raccolta, posizionali);
  else if (programma === 'gobuster') {
    const spec = GOBUSTER[args[0]];
    if (!spec) throw rifiuto('gobuster runs only the «dir» and «dns» modes', args[0]);
    leggiGnu(spec, args.slice(1), raccolta, posizionali);
    if (posizionali.length) throw rifiuto('unexpected arguments for gobuster', posizionali[0]);
  } else {
    const spec = SPEC[programma];
    if (!spec) throw rifiuto('program not in the kali_run list', programma);
    (spec.stile === 'lunghe1' ? leggiLunghe1 : leggiGnu)(spec, args, raccolta, posizionali);
    if (spec.posizionale === 'host-poi-server') {
      if (posizionali.length < 1 || posizionali.length > 2) throw rifiuto('host takes the name and at most one server', posizionali.join(' '));
      raccolta.push({ tipo: HOST, valore: posizionali[0], originale: posizionali[0] });
      if (posizionali[1] !== undefined) raccolta.push({ tipo: SERVER, valore: posizionali[1], originale: posizionali[1] });
    } else if (posizionali.length) {
      if (!spec.posizionale) throw rifiuto('unexpected arguments for this program', posizionali[0]);
      for (const p of posizionali) raccolta.push({ tipo: spec.posizionale, valore: p, originale: p });
    }
  }
  controllaParoleChiaveFfuf(raccolta);
  const bersaglioCanonico = target === null ? null : (hostEsatto(target) ?? String(target));
  const serverOk = (h, elenco) => h !== null && ((bersaglioCanonico !== null && h === bersaglioCanonico)
    || ammessi.some((x) => hostEsatto(x) === h) || elenco.includes(h));
  let bersagli = 0;
  for (const { tipo, valore, originale } of raccolta) {
    if (tipo === PAROLE_FFUF || tipo === HEADER_FFUF) continue;
    if (tipo === SERVER || tipo === SERVER_LISTA) {
      for (const s of tipo === SERVER_LISTA ? String(valore).split(',') : [valore]) {
        if (!serverOk(hostConPorta(s), RISOLUTORI_PUBBLICI)) throw rifiuto('the DNS server asked must be the target, a scope host or a listed public resolver', originale);
      }
      continue;
    }
    if (tipo === WHOIS) {
      if (!serverOk(hostEsatto(valore), SERVER_WHOIS_PUBBLICI)) throw rifiuto('the whois server asked must be the target, a scope host or a listed public whois server', originale);
      continue;
    }
    const host = tipo === URL_ ? hostDaUrl(valore)
      : tipo === URL_O_HOST ? (/:\/\//u.test(valore) ? hostDaUrl(valore) : hostConPorta(valore))
        : tipo === HOST_PORTA ? hostConPorta(valore) : hostEsatto(valore);
    if (host === null) throw rifiuto('not a plain host or http(s) URL in canonical form (user info, globs, numeric IP tricks, other schemes and local files are refused)', originale);
    if (bersaglioCanonico !== null && host !== bersaglioCanonico) throw rifiuto('every host in the arguments must be exactly the declared target', originale);
    bersagli += 1;
  }
  if (bersagli === 0) throw rifiuto('the declared target does not appear in the arguments', target ?? programma);
}
