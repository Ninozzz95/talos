/**
 * mcp-trasporto-remoto.mjs — riga 117, lotto L4 (22/12/2026): i connettori MCP raggiunti con un indirizzo, su Streamable HTTP e, se il
 * server è vecchio, su SSE. Senza accesso: l'OAuth è il lotto L5.
 *
 * ⛔ La sicurezza di rete sta QUI, nel trasporto, e non in una carta: con l'accesso completo la persona non riceve domande in più.
 * - L'indirizzo a cui ci si collega si controlla DENTRO la connessione (`lookup`), a ogni connessione: un nome pubblico che porta dentro
 *   la rete si rifiuta anche se cambia risposta fra il controllo e l'uso (DNS rebinding).
 * - Gli indirizzi di questo computer e della rete di casa valgono solo scritti per esteso nella voce che la persona ha reso fidata.
 * - I rimandi si seguono a mano, solo sulla stessa origine (come Codex, `rmcp-client/src/http_client_redirect.rs`).
 * - Ogni risposta ha un tetto di byte e un tempo; lo Stop chiude la connessione.
 *
 * Solo moduli di Node e uno puro del nucleo: il registro legge da qui `validaUrlMcp` e non deve caricare l'SDK, che arriva da `mcp-client.mjs`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { lookup as lookupDiSistema } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, isIPv4, isIPv6 } from 'node:net';
import { setTimeout as attesa } from 'node:timers/promises';
import { decodificaPercentoSenzaLanciare, valoreDaChiave } from './kernel/chiavi-negli-indirizzi.mjs';

const MB = 1024 * 1024;
export const TETTO_RISPOSTA_MCP = 32 * MB;
export const TETTO_EVENTO_MCP = 16 * MB;
/** Appena oltre i 60 s dell'SDK: di regola la scadenza di una chiamata la dice lui, questo ferma ciò che lui non aspetta più. */
export const ATTESA_RISPOSTA_MCP_MS = 65_000;
/** La connessione intera, compresa la prova del vecchio SSE. */
export const ATTESA_CONNESSIONE_MCP_MS = 15_000;
const ATTESA_FINE_SESSIONE_MS = 2_000;
/** How long a server has to end by itself the stream of a request it has already answered. */
const ATTESA_FINE_RISPOSTA_MS = 250;
const RIMANDI_MASSIMI = 5;
/** Our answers to the requests of the server (a ping, or a refusal) that may be open together: each one is a POST, and a hostile server never ends it. */
const RISPOSTE_IN_VOLO_MASSIME = 64;

/* ------------------------------------------------------------------------------------- le frasi */

/** Le stesse del dizionario (`mcp.remote.*`, area `server`), dove hanno l'italiano. Mai la query dell'indirizzo né testo del server. */
const FRASI = Object.freeze({
  notValid: 'The address of this connector is not valid.',
  httpsOnly: 'A remote connector needs an https address. Plain http is only for a server on this computer.',
  noCredentials: 'The address of a connector cannot contain a user name or a password.',
  noHeaders: 'Connectors that need a sign-in are not supported yet: remove the headers, keys and tokens from this connector.',
  writeInFull: 'Write this address in full: {example}',
  blocked: 'TALOS never connects to {host}: this address is reserved.',
  internalName: 'The name {host} leads to an address inside your network, so TALOS did not connect. If the server is yours, write its numeric address in the connector.',
  nameNotFound: 'TALOS cannot find {host}. Check the address and your connection.',
  unreachable: 'TALOS cannot reach {host}. Check that the server is running and that you are online.',
  certificate: 'The security certificate of {host} is not valid, so TALOS did not connect.',
  redirect: 'The connector tried to send TALOS to another address ({host}), so TALOS stopped.',
  tooLarge: 'The connector sent an answer that is too large (over {limit}).',
  timeout: 'The connector did not answer within {seconds} seconds.',
  needsSignIn: 'This connector needs a sign-in, which TALOS does not support yet.',
  refused: 'The connector refused the request (code {status}).',
  unreadable: 'The connector sent an answer that TALOS cannot read.',
  keepsClosing: 'The connector keeps closing the connection, so TALOS stopped reconnecting.',
  tooManyRequests: 'The connector sent too many requests of its own, so TALOS closed the connection (over {limit} without an answer).',
  sessionLost: 'The connector lost its session again after {count} new ones in a row, so TALOS stopped opening more in this turn.',
  notReopened: 'The connector lost its session and did not open a new session ({count} tries in a row). TALOS can try again in {seconds} seconds.',
});

export class ErroreMcpRemoto extends Error {
  constructor(nome, params = {}, causa) {
    const frase = params.seconds === 1 ? FRASI[nome].replace('{seconds} seconds', '{seconds} second') : FRASI[nome];
    super(frase.replace(/\{(\w+)\}/g, (tutto, k) => String(params[k] ?? tutto)), causa ? { cause: causa } : undefined);
    this.name = 'ErroreMcpRemoto';
    this.code = 'MCP_REMOTE';
    this.chiave = `server.mcp.remote.${nome}`;
    this.params = params.seconds === undefined ? params : { ...params, n: params.seconds }; // `n` picks between `…One` and `…Many`
  }
}

const secondi = (ms) => Math.max(1, Math.round(ms / 1000));
export const remotoScaduto = (ms) => new ErroreMcpRemoto('timeout', { seconds: secondi(ms) });
const misura = (byte) => (byte >= MB ? `${Math.round(byte / MB)} MB` : `${Math.max(1, Math.round(byte / 1024))} KB`);

/** Un guasto della rete, con la nostra frase; ciò che è già nostro resta com'è. */
function guastoDiRete(errore, host) {
  if (errore instanceof ErroreMcpRemoto) return errore;
  const codice = String(errore?.code ?? '');
  if (/^(ENOTFOUND|EAI_|ENODATA)/.test(codice)) return new ErroreMcpRemoto('nameNotFound', { host }, errore);
  if (/CERT|SELF_SIGNED|UNABLE_TO_|^ERR_(SSL|TLS)/.test(codice)) return new ErroreMcpRemoto('certificate', { host }, errore);
  return new ErroreMcpRemoto('unreachable', { host }, errore);
}

/* ------------------------------------------------------------------------------------- gli indirizzi */

const numero4 = (ip) => ip.split('.').reduce((n, parte) => n * 256 + Number(parte), 0);
const dentro4 = (n, [base, bit]) => Math.floor(n / 2 ** (32 - bit)) === Math.floor(numero4(base) / 2 ** (32 - bit));

/** «Questa rete», link-local e metadati del cloud (AWS e altri, Alibaba, Azure, Oracle), reti di prova e di documentazione, multicast. */
const VIETATI4 = [['0.0.0.0', 8], ['169.254.0.0', 16], ['100.100.100.200', 32], ['168.63.129.16', 32], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]];
/** Questo computer, le reti private, la rete dell'operatore (anche Tailscale). */
const INTERNI4 = [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10]];

function classe4(n) {
  if (VIETATI4.some((rete) => dentro4(n, rete))) return 'vietato';
  return INTERNI4.some((rete) => dentro4(n, rete)) ? 'interno' : 'pubblico';
}

/** Un IPv6 valido come numero. L'URL lo scrive in forma canonica (anche il pezzo IPv4 in fondo); qui si riempie solo il «::». */
function numero6(ip) {
  const [testa, coda] = new URL(`http://[${ip}]/`).hostname.slice(1, -1).split('::').map((p) => (p ? p.split(':') : []));
  const gruppi = coda ? [...testa, ...Array(8 - testa.length - coda.length).fill('0'), ...coda] : testa;
  return gruppi.reduce((n, g) => (n << 16n) + BigInt(`0x${g}`), 0n);
}
const dentro6 = (n, [base, bit]) => (n >> BigInt(128 - bit)) === (numero6(base) >> BigInt(128 - bit));

/** Le due forme che portano dentro un IPv4 e a cui un sistema si collega davvero: mappati e NAT64. */
const CON_IPV4 = [['::ffff:0:0', 96], ['64:ff9b::', 96]];
/** I metadati del cloud dentro la rete privata IPv6 (AWS, Google), Teredo e i vicini, la documentazione, 6to4. */
const VIETATI6 = [['fd00:ec2::254', 128], ['fd20:ce::254', 128], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]];
const INTERNI6 = [['::1', 128], ['fc00::', 7]];

/**
 * 'pubblico' | 'interno' | 'vietato'. Ciò che non si riconosce è vietato. Un IPv4 interno travestito da IPv6 è vietato, non interno:
 * nessuno scrive così il suo server, e la voce deve dire l'indirizzo com'è.
 */
export function classeIndirizzo(indirizzo) {
  const ip = String(indirizzo ?? '').replace(/%.*$/, '');
  if (isIPv4(ip)) return classe4(numero4(ip));
  if (!isIPv6(ip)) return 'vietato';
  const n = numero6(ip);
  if (CON_IPV4.some((rete) => dentro6(n, rete))) return classe4(Number(n & 0xffffffffn)) === 'pubblico' ? 'pubblico' : 'vietato';
  if (VIETATI6.some((rete) => dentro6(n, rete))) return 'vietato';
  if (INTERNI6.some((rete) => dentro6(n, rete))) return 'interno';
  return dentro6(n, ['2000::', 3]) ? 'pubblico' : 'vietato';
}

const eLoopback = (ip) => (isIPv4(ip) ? dentro4(numero4(ip), ['127.0.0.0', 8]) : isIPv6(ip) && numero6(ip) === 1n);
const senzaParentesi = (host) => host.replace(/^\[|\]$/g, '');

/**
 * L'indirizzo di una voce: https, oppure http solo su questo computer; niente credenziali; un indirizzo interno solo scritto per esteso
 * (`127.1` o `2130706433` sono modi di nasconderlo a chi legge la carta). Torna l'URL, o lancia con la frase.
 */
export function validaUrlMcp(url) {
  if (typeof url !== 'string' || url.length > 2048 || /[\s\\\p{Cc}]/u.test(url)) throw new ErroreMcpRemoto('notValid');
  let letto;
  try { letto = new URL(url); } catch { throw new ErroreMcpRemoto('notValid'); }
  if (letto.protocol !== 'https:' && letto.protocol !== 'http:') throw new ErroreMcpRemoto('httpsOnly');
  const scritto = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1];
  if (!scritto) throw new ErroreMcpRemoto('notValid');
  if (scritto.includes('@')) throw new ErroreMcpRemoto('noCredentials');
  const host = senzaParentesi(letto.hostname);
  if (isIP(host)) {
    const classe = classeIndirizzo(host);
    if (classe === 'vietato') throw new ErroreMcpRemoto('blocked', { host });
    if (classe === 'interno' && scritto.replace(/:\d*$/, '').toLowerCase() !== letto.hostname) throw new ErroreMcpRemoto('writeInFull', { example: host });
  }
  if (letto.protocol === 'http:' && host !== 'localhost' && !eLoopback(host)) throw new ErroreMcpRemoto('httpsOnly');
  return letto;
}

/** A piece that looks like a key, as `***`: from 20 characters its first four stay. A letter outside ASCII counts as a plain one: `caffè` is a word. */
function velato(pezzo) {
  const testo = decodificaPercentoSenzaLanciare(pezzo); const caratteri = testo.match(/%[0-9a-f]{2}|./gisu) ?? []; // a broken `%XX` stays one
  const lettere = pezzo.replace(/(?:%[89a-f][0-9a-f])+/gi, (x) => { const l = decodificaPercentoSenzaLanciare(x); return /^[\p{L}\p{M}]+$/u.test(l) ? l : x; });
  const piano = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/(?!\p{ASCII})\p{L}/gu, 'a');
  if (!valoreDaChiave(piano(lettere)) && !valoreDaChiave(piano(testo))) return pezzo;
  return `${caratteri.length < 20 ? '' : encodeURI(caratteri.slice(0, 4).join('')).replace(/%25/g, '%').replace(/[/?#]/g, encodeURIComponent)}***`;
}

/**
 * The address as it may be shown or written down: the names of the query parameters, never their values (a token often sits there), no
 * credentials and no fragment. A name or a piece of the path that looks like a key (`/s/<key>/mcp`) is veiled too (`velato`), by the rule the
 * kernel already has for the keys in addresses. Always the form the connection uses, never the text of the file: a look-alike name written with letters of
 * another alphabet shows as `xn--`, and capitals or `:443` do not make the same server look like another. The connection and the fingerprint
 * use it whole.
 */
export function indirizzoPerLoSchermo(url) {
  if (typeof url !== 'string' || url.length > 2048 || !URL.canParse(url)) return '';
  const { protocol, origin, pathname, search, hash } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:') return '';
  const parametri = search.slice(1).split('&').filter(Boolean).map((parametro) => {
    /* `?TOKEN` and `?TOKEN==` have no name: that text may be the secret itself */
    const nome = /^([^=]+)=+[^=]/.exec(parametro)?.[1];
    return nome ? `${velato(nome)}=***` : '***';
  });
  const percorso = pathname.split('/').map(velato).join('/');
  return `${origin}${percorso}${parametri.length ? `?${parametri.join('&')}` : ''}${hash ? '#***' : ''}`;
}

/* Riga 117, L4 (22/12/2026): un server remoto porta `url` e `trasporto`. La scheda Estensioni di oggi (e quella del telefono) rifiuta
   l'elenco intero se una voce non ha `comando` e `argomenti`: finché non conosce `url` (L6), l'indirizzo sta anche in `comando`.
   Only the names of the query parameters leave this process, never their values: a token is often written there. */
const remoto = (s) => { const url = indirizzoPerLoSchermo(s.url); return { url, trasporto: s.trasporto ?? null, comando: url, argomenti: [] }; };
/** Where a server is, for the list on the screen: its address, or its command. */
export const doveSta = (s) => (s.url ? remoto(s) : { comando: s.comando, argomenti: s.argomenti });
/** A remote entry that cannot be read: it never starts and cannot be trusted, its row says why. Not `errore`: that hides every row. */
export const rigaNonValida = (s) => ({ id: s.id, ...remoto(s), allowlist: [], fidato: false,
  connessione: { esito: 'non-partito', motivo: s.errore, ...(s.chiave ? { motivoChiave: s.chiave, motivoParams: s.params ?? {} } : {}) } });

/* ------------------------------------------------------------------------------------- la voce del file */

const CAMPI_DELL_ACCESSO = /^(authorization|headers?|intestazioni|token|bearer|auth|oauth|api[-_]?key|password|secret)$/i;

/** I controlli di una voce remota: torna `{ url, trasporto }` o lancia (frase nostra, o `Error` semplice per la forma del file). */
export function leggiVoceRemota(voce) {
  if (voce.comando !== undefined || voce.argomenti !== undefined) throw new Error('has both "url" and "comando" or "argomenti" — a connector is either an address or a program');
  if (voce.trasporto !== undefined && voce.trasporto !== 'http' && voce.trasporto !== 'sse') throw new Error('has an invalid "trasporto" — "http" or "sse" was expected');
  if (Object.keys(voce).some((campo) => CAMPI_DELL_ACCESSO.test(campo))) throw new ErroreMcpRemoto('noHeaders');
  validaUrlMcp(voce.url);
  return { url: voce.url, trasporto: voce.trasporto };
}

/* ------------------------------------------------------------------------------------- il fetch */

/** Il `lookup` della connessione: TUTTI gli indirizzi del nome devono andare bene, altrimenti non ci si collega a nessuno. */
function lookupControllato(risolvi) {
  return (nome, opzioni, fatto) => risolvi(nome, { all: true, verbatim: true }, (errore, indirizzi) => {
    if (errore) { fatto(errore); return; }
    if (!Array.isArray(indirizzi) || indirizzi.length === 0) { fatto(new ErroreMcpRemoto('nameNotFound', { host: nome })); return; }
    const ammesso = nome === 'localhost' ? eLoopback : (ip) => classeIndirizzo(ip) === 'pubblico';
    if (!indirizzi.every(({ address }) => ammesso(address))) { fatto(new ErroreMcpRemoto('internalName', { host: nome })); return; }
    if (opzioni?.all) fatto(null, indirizzi); else fatto(null, indirizzi[0].address, indirizzi[0].family);
  });
}

/** Conta i byte dell'evento SSE in corso; la riga vuota (\n\n, \r\n\r\n, \r\r) lo chiude. Torna `true` se un evento passa il tetto. */
function contaEventi(tetto) {
  let byte = 0; let rigaPiena = false; let dopoCr = false;
  return (pezzo) => {
    for (const b of pezzo) {
      byte += 1;
      const fineRiga = b === 13 || (b === 10 && !dopoCr);
      if (fineRiga) { if (!rigaPiena) byte = 0; rigaPiena = false; } else if (b !== 10) rigaPiena = true;
      dopoCr = b === 13;
      if (byte > tetto) return true;
    }
    return false;
  };
}

/** Calls `trovato` once, at the first `data:` line that opens a JSON-RPC message (an `endpoint` event or an empty one is not a message). */
function cercaMessaggio(trovato) {
  let riga = ''; let cerca = true;
  return (pezzo) => {
    if (!cerca) return;
    for (const b of pezzo) {
      if (b === 10 || b === 13) riga = '';
      else if (riga.length < 7) {
        riga += String.fromCharCode(b);
        if (/^data: ?[[{]/.test(riga)) { cerca = false; trovato(); return; }
      }
    }
  };
}

/* ------------------------------------------------------------------------------------- the brake on reopened streams */

/**
 * The SDK reopens a stream that ended after the `retry` the server asked for, with no minimum: with `retry: 0` it was hundreds of GETs a
 * second. Between two GETs of the same stream there are at least `attesaMs`, doubled at every empty one up to `attesaMassimaMs`. After
 * `tetto` empty streams in a row the connection closes with its sentence. A stream counts as good if meanwhile the server sent a message or
 * an answer, or if it stayed open for `sanoMs`.
 */
export const FRENO_MCP = Object.freeze({ attesaMs: 1_000, attesaMassimaMs: 30_000, sanoMs: 10_000, tetto: 6 });

function creaFreno(tempi, suTetto) {
  const { attesaMs, attesaMassimaMs, sanoMs, tetto } = { ...FRENO_MCP, ...tempi };
  const spento = new AbortController();
  let messaggi = 0;
  return {
    utile: () => { messaggi += 1; },
    /** No GET from here on, not even one that is already waiting. */
    ferma: () => spento.abort(new Error('the connector was closed')),
    /** One line per stream that gets reopened: calls in parallel do not add up their waits. */
    creaLinea() {
      let vuoti = 0; let prossimo = 0; let letti = 0;
      return {
        async attendi(segnali) {
          const tutti = [...segnali, spento.signal];
          const fermato = tutti.find((s) => s.aborted);
          if (fermato) throw fermato.reason;
          if (vuoti >= tetto) { const errore = new ErroreMcpRemoto('keepsClosing'); suTetto(errore); throw errore; }
          const manca = prossimo - performance.now();
          if (manca <= 0) return; // the first GET never waits
          await attesa(manca, undefined, { signal: AbortSignal.any(tutti) }).catch(() => { throw tutti.find((s) => s.aborted).reason; });
        },
        /** A GET starts; the function it returns says that its stream ended. */
        apri() {
          const inizio = performance.now(); let finita = false;
          if (!prossimo) letti = messaggi;
          return () => {
            if (finita) return;
            finita = true;
            const ora = performance.now();
            vuoti = messaggi !== letti || ora - inizio >= sanoMs ? 0 : vuoti + 1;
            letti = messaggi;
            prossimo = ora + Math.min(attesaMs * 2 ** Math.max(0, vuoti - 1), attesaMassimaMs);
          };
        },
      };
    },
  };
}

/** Il corpo come flusso web, con contropressione, tetti e segnale. `fine` porta sia lo Stop sia il tempo scaduto. */
function corpoControllato(res, { fine, tettoByte, tettoEvento, limite, host, finito, guasto, guarda }) {
  let totale = 0; let chiuso = false;
  const superaEvento = tettoEvento ? contaEventi(tettoEvento) : () => false;
  const basta = () => { if (chiuso) return false; chiuso = true; finito(); return true; };
  return new ReadableStream({
    start(flusso) {
      const rompi = (errore) => { if (!basta()) return; flusso.error(errore); res.destroy(); };
      fine.addEventListener('abort', () => rompi(fine.reason), { once: true });
      res.on('data', (pezzo) => {
        if (chiuso) return;
        totale += pezzo.length;
        if (totale > tettoByte || superaEvento(pezzo)) {
          const errore = new ErroreMcpRemoto('tooLarge', { limit: misura(limite) });
          guasto(errore); rompi(errore); return;
        }
        guarda?.(pezzo);
        flusso.enqueue(new Uint8Array(pezzo));
        if (flusso.desiredSize <= 0) res.pause();
      });
      res.on('end', () => { if (basta()) flusso.close(); });
      res.on('error', (errore) => rompi(guastoDiRete(errore, host)));
      res.on('close', () => rompi(guastoDiRete(null, host)));
    },
    pull() { res.resume(); },
    cancel() { basta(); res.destroy(); },
  }, new ByteLengthQueuingStrategy({ highWaterMark: 64 * 1024 }));
}

/**
 * Un `fetch` che parla SOLO con l'origine data, da passare all'SDK. L'agente è suo: quello del processo riuserebbe connessioni che qui
 * nessuno ha controllato. `vita` ferma tutto insieme; `osserva` riceve `stato(metodo, codice)`, `errore(e)` e `guasto(e)` (un corpo che
 * ha passato il tetto). `fetch.chiudi()` chiude le connessioni tenute aperte. `freno` = `{ linea(), utile() }`: the GETs wait their turn on
 * the line of the current request, before their own time limit starts.
 */
export function fetchMcpSicuro({ origine, risolvi = lookupDiSistema, tettoByte = TETTO_RISPOSTA_MCP, tettoEventoByte = Math.min(tettoByte, TETTO_EVENTO_MCP),
  attesaMs = ATTESA_RISPOSTA_MCP_MS, vita = null, osserva = {}, freno = null } = {}) {
  const base = validaUrlMcp(String(origine));
  const modulo = base.protocol === 'https:' ? https : http;
  /* una connessione ferma da 4 s si chiude: molti server la chiudono a 5, e un POST su una connessione appena chiusa fallisce */
  const agent = new modulo.Agent({ keepAlive: true, timeout: 4_000 });
  const lookup = lookupControllato(risolvi);

  const unaRichiesta = (url, { metodo, testate, corpo, fine }) => new Promise((fatto, rotto) => {
    if (fine.aborted) { rotto(fine.reason); return; }
    /* l'indirizzo si passa a pezzi: con l'URL intero Node manderebbe le credenziali scritte in un rimando */
    const richiesta = modulo.request({ agent, lookup, method: metodo, headers: testate, protocol: url.protocol, hostname: senzaParentesi(url.hostname),
      ...(url.port ? { port: url.port } : {}), path: `${url.pathname}${url.search}` });
    const ferma = () => { rotto(fine.reason); richiesta.destroy(); };
    fine.addEventListener('abort', ferma, { once: true });
    richiesta.on('response', (res) => { fine.removeEventListener('abort', ferma); res.on('error', () => {}); fatto(res); });
    richiesta.on('error', (errore) => { fine.removeEventListener('abort', ferma); rotto(guastoDiRete(errore, url.hostname)); });
    richiesta.end(corpo);
  });

  async function prendi(input, init, finita) {
    let url = new URL(String(input?.url ?? input));
    if (url.origin !== base.origin) throw new ErroreMcpRemoto('redirect', { host: url.hostname });
    const metodo = String(init.method ?? 'GET').toUpperCase();
    const corpo = init.body == null ? undefined : Buffer.from(init.body);
    const testate = Object.fromEntries(new Headers(init.headers));
    for (const nome of ['authorization', 'proxy-authorization', 'cookie', 'host', 'connection', 'content-length', 'transfer-encoding']) delete testate[nome];
    testate['accept-encoding'] = 'identity'; // compressa, una risposta piccola diventerebbe enorme dopo il tetto
    testate['user-agent'] ??= 'TALOS';
    if (corpo) testate['content-length'] = String(corpo.length);

    const controllo = new AbortController();
    const fine = controllo.signal;
    const segnali = [init.signal, vita].filter(Boolean);
    const ferme = segnali.map((s) => () => controllo.abort(s.reason));
    segnali.forEach((s, i) => { if (s.aborted) ferme[i](); else s.addEventListener('abort', ferme[i], { once: true }); });
    const orologio = setTimeout(() => controllo.abort(remotoScaduto(attesaMs)), attesaMs);
    const finito = () => { clearTimeout(orologio); segnali.forEach((s, i) => s.removeEventListener('abort', ferme[i])); finita?.(); };

    let res;
    try {
      for (let rimandi = 0; ; rimandi += 1) {
        res = await unaRichiesta(url, { metodo, testate, corpo, fine });
        if (![301, 302, 303, 307, 308].includes(res.statusCode) || !res.headers.location) break;
        const { statusCode, headers: { location } } = res;
        res.destroy();
        /* un 303 chiede di rileggere con GET: per un POST vorrebbe dire perdere la richiesta */
        if (rimandi >= RIMANDI_MASSIMI || (statusCode === 303 && metodo !== 'GET') || !URL.canParse(location, url)) throw new ErroreMcpRemoto('refused', { status: statusCode });
        url = new URL(location, url);
        if (url.origin !== base.origin) throw new ErroreMcpRemoto('redirect', { host: url.hostname || url.protocol });
      }
      const codice = res.statusCode;
      osserva.stato?.(metodo, codice);
      if (codice > 599) throw new ErroreMcpRemoto('refused', { status: codice });
      if (!/^(identity)?$/i.test(res.headers['content-encoding'] ?? '')) throw new ErroreMcpRemoto('unreadable');
      const eventi = /^\s*text\/event-stream/i.test(res.headers['content-type'] ?? '');
      /* il flusso d'ascolto (GET) dura quanto il collegamento: lì vale solo il tetto per evento */
      const totale = eventi && metodo === 'GET' ? Infinity : tettoByte;
      if (Number(res.headers['content-length'] ?? 0) > totale) throw new ErroreMcpRemoto('tooLarge', { limit: misura(tettoByte) });
      const headers = new Headers();
      for (const [nome, valore] of Object.entries(res.headers)) if (nome !== 'set-cookie') headers.set(nome, String(valore));
      if ([204, 205, 304].includes(codice)) { res.resume(); finito(); return new Response(null, { status: codice, headers }); }
      if (eventi) clearTimeout(orologio);
      if (codice >= 300) finita?.(); // the SDK may leave the body of a refusal unread
      else if (!eventi && metodo === 'POST' && codice === 200) freno?.utile();
      return new Response(corpoControllato(res, { fine, tettoByte: totale, tettoEvento: eventi ? tettoEventoByte : 0, limite: totale === Infinity ? tettoEventoByte : tettoByte,
        host: url.hostname, finito, guasto: (errore) => osserva.guasto?.(errore),
        guarda: eventi && freno ? cercaMessaggio(freno.utile) : null }), { status: codice, headers });
    } catch (errore) {
      finito();
      res?.destroy();
      throw errore;
    }
  }

  const fetchSicuro = async (input, init = {}) => {
    let finita;
    try {
      if (freno && String(init?.method ?? 'GET').toUpperCase() === 'GET') {
        const linea = freno.linea();
        await linea.attendi([init?.signal, vita].filter(Boolean));
        finita = linea.apri();
      }
      return await prendi(input, init ?? {}, finita);
    } catch (errore) { finita?.(); osserva.errore?.(errore); throw errore; }
  };
  fetchSicuro.chiudi = () => agent.destroy();
  return fetchSicuro;
}

/* ------------------------------------------------------------------------------------- il collegamento */

const STATI = new WeakMap(); // client -> lo stato del suo collegamento

/**
 * The message being sent, for everything that starts from it: its POST and the GETs that resume its answer. So two requests at the same time
 * keep their own status and their own wait. `{ stato, codice, errore, linea }`, where `stato` says which connection it belongs to.
 */
const RICHIESTA = new AsyncLocalStorage();
/** SDK error -> our error, when the request that failed was seen by our fetch (the old SSE keeps neither the status nor the class). */
const VISTI = new WeakMap();
/**
 * The errors of a POST answered 404 while a session was open: for the specification the server no longer knows it. A 404 with an answer to
 * that very request (`risposteNelCorpo`) is not here: the server read the call, and may have run it.
 */
const PERSE = new WeakSet();
export const sessionePersa = (errore) => PERSE.has(errore);
/** The answers to THIS call in the body of a refused POST: alone, in a list or as SSE events. A lost session has no id, null, or one of the server. */
function risposteNelCorpo(errore, id) {
  const testo = String(errore?.data?.text ?? '').replace(/\r\n?/g, '\n');
  const eventi = testo.split(/\n{2,}/).map((e) => [...e.matchAll(/^data:(.*)$/gm)].map((d) => d[1]).join('\n'));
  return [testo, ...eventi].flatMap((t) => { try { return JSON.parse(t); } catch { return []; } })
    .filter((m) => m?.id != null && String(m.id) === String(id) && ('error' in m || 'result' in m));
}
const rifiutato = (codice, causa) => (codice === 401 || codice === 403 ? new ErroreMcpRemoto('needsSignIn', {}, causa) : new ErroreMcpRemoto('refused', { status: codice }, causa));
/** What the SDK says by itself, without words of the server. */
const DELL_SDK = new Set(['REQUEST_TIMEOUT', 'NOT_CONNECTED', 'NOT_INITIALIZED', 'CONNECTION_CLOSED']);

/**
 * L'errore dell'SDK con una frase nostra: il suo messaggio porta il testo del server. `chiamata`: the error of a tool call stays readable, as
 * for a local connector (the model corrects its arguments from it); while connecting or listing no word of the server gets through.
 */
function conFrase(errore, chiamata = false) {
  for (let e = errore, n = 0; e && n < 5; e = e.cause, n += 1) {
    if (e instanceof ErroreMcpRemoto) return e;
    if (VISTI.has(e)) return VISTI.get(e);
  }
  const nome = errore?.constructor?.name;
  if (nome === 'UnauthorizedError' || nome === 'InsufficientScopeError') return new ErroreMcpRemoto('needsSignIn', {}, errore);
  const codice = [errore?.status, errore?.data?.status, nome === 'SseError' ? errore.code : null].find((n) => Number.isInteger(n) && n >= 300);
  if (codice) return rifiutato(codice, errore);
  if (DELL_SDK.has(errore?.code)) return errore;
  if (chiamata && errore?.code !== 'CLIENT_HTTP_UNEXPECTED_CONTENT' && !['SyntaxError', 'ZodError', 'TypeError'].includes(nome)) return errore;
  return nome === 'ProtocolError' ? new ErroreMcpRemoto('refused', { status: errore.code }, errore) : new ErroreMcpRemoto('unreadable', {}, errore);
}

/** L'errore di una richiesta su un client già collegato. Per un client locale, o per uno Stop, è lo stesso oggetto di prima. */
export function erroreDelRemoto(client, errore, segnale, { chiamata = false } = {}) {
  const stato = STATI.get(client);
  if (!stato || segnale?.aborted) return errore;
  return stato.guasto ?? conFrase(errore, chiamata);
}

/**
 * Wraps `send` so that every message carries its own context, and so that a request that is over (stopped, or out of time) also closes its
 * answer: the SDK only tells the server, and a server that ignores it kept the stream open for the whole session. It also counts our answers
 * to the requests of the server: over the ceiling the connection closes, and the open calls end with that reason.
 */
function seguiLeRichieste(trasporto, { stato, freno, guasto }) {
  const inCorso = new Map(); // id of the request -> what closes its answer
  let risposteInVolo = 0;
  const manda = trasporto.send.bind(trasporto);
  /* set before `connect`: the SDK chains it, after this one. The answer has arrived: a server that leaves its stream open would keep a
     connection busy until the end of the session. The short wait lets a server that ends it by itself keep the connection reusable. */
  trasporto.onmessage = (messaggio) => {
    if (messaggio?.id === undefined || messaggio.method !== undefined) return;
    const controllo = inCorso.get(messaggio.id);
    inCorso.delete(messaggio.id);
    if (controllo) setTimeout(() => controllo.abort(new Error('the request was answered')), ATTESA_FINE_RISPOSTA_MS).unref?.();
  };
  trasporto.send = async (messaggio, opzioni) => {
    if (messaggio?.method === 'notifications/cancelled') {
      const id = messaggio.params?.requestId;
      inCorso.get(id)?.abort(new Error('the request is over'));
      inCorso.delete(id);
    }
    const eRisposta = messaggio?.method === undefined;
    if (eRisposta) {
      if (stato.guasto) throw stato.guasto; // the requests already read are still being answered while the connection closes
      if (risposteInVolo >= RISPOSTE_IN_VOLO_MASSIME) { guasto(new ErroreMcpRemoto('tooManyRequests', { limit: RISPOSTE_IN_VOLO_MASSIME })); throw stato.guasto; }
      risposteInVolo += 1;
    }
    const id = eRisposta ? undefined : messaggio.id;
    const richiesta = { stato, codice: null, errore: null, linea: freno.creaLinea() };
    let suoi = opzioni;
    if (id !== undefined) {
      const controllo = new AbortController();
      inCorso.set(id, controllo);
      suoi = { ...opzioni, requestSignal: opzioni?.requestSignal ? AbortSignal.any([opzioni.requestSignal, controllo.signal]) : controllo.signal };
    }
    try {
      return await RICHIESTA.run(richiesta, () => manda(messaggio, suoi));
    } catch (errore) {
      const risposte = richiesta.codice === 404 && messaggio?.method === 'tools/call' ? risposteNelCorpo(errore, id) : [];
      const { code, message, data } = risposte.find((m) => Number.isInteger(m.error?.code) && typeof m.error.message === 'string')?.error ?? {};
      /* as the SDK does with a 400: the call ends with the server's error. Only the standard fields: with one more the SDK drops it, and the call hangs */
      if (message !== undefined) { trasporto.onmessage({ jsonrpc: '2.0', id, error: { code, message, data } }); return undefined; }
      inCorso.delete(id);
      const nostro = richiesta.errore instanceof ErroreMcpRemoto ? richiesta.errore : richiesta.codice >= 300 ? rifiutato(richiesta.codice, errore) : null;
      if (nostro && errore instanceof Error) VISTI.set(errore, nostro);
      if (nostro && richiesta.codice === 404 && trasporto.sessionId && !risposte.length) PERSE.add(nostro);
      throw errore; // the same object: the SDK reads it to choose the protocol version
    } finally {
      if (eRisposta) risposteInVolo -= 1;
    }
  };
}

const gara = (promessa, segnale) => new Promise((bene, male) => {
  const ferma = () => male(segnale.reason);
  if (segnale.aborted) ferma(); else segnale.addEventListener('abort', ferma, { once: true });
  promessa.then(bene, male).finally(() => segnale.removeEventListener('abort', ferma));
});
const entro = (promessa, ms) => {
  let orologio;
  return Promise.race([promessa, new Promise((ok) => { orologio = setTimeout(ok, ms); })]).catch(() => {}).finally(() => clearTimeout(orologio));
};

/** Un tentativo con UN trasporto. Torna `{ collegato }` oppure `{ errore, primo }` (il codice della prima risposta). Non lancia. */
async function tentativo(Trasporto, { indirizzo, url, creaClient, fine, rete }) {
  const vita = new AbortController();
  const stato = { chiuso: false, guasto: null, primo: null, errore: null };
  const client = creaClient();
  const { freno: tempi, ...reteDelFetch } = rete;
  /* un corpo oltre il tetto: l'SDK lo direbbe solo in `onerror` e la richiesta resterebbe appesa. Chiuso il client, finisce subito. */
  const guasto = (errore) => { stato.guasto = errore; void client.close().catch(() => {}); };
  const freno = creaFreno(tempi, guasto);
  const lineaDelCollegamento = freno.creaLinea(); // the only stream of the old SSE, opened before any message
  const richiesta = () => { const r = RICHIESTA.getStore(); return r?.stato === stato ? r : null; };
  const fetchSuo = fetchMcpSicuro({ ...reteDelFetch, origine: url, vita: vita.signal, freno: { linea: () => richiesta()?.linea ?? lineaDelCollegamento, utile: freno.utile }, osserva: {
    stato: (metodo, codice) => { stato.primo ??= codice; const r = richiesta(); if (r && metodo === 'POST') r.codice = codice; },
    errore: (errore) => { stato.errore = errore; const r = richiesta(); if (r) r.errore = errore; },
    guasto,
  } });
  const trasporto = new Trasporto(indirizzo, { fetch: fetchSuo });
  trasporto.onclose = () => { stato.chiuso = true; };
  seguiLeRichieste(trasporto, { stato, freno, guasto });
  const taglia = async () => {
    freno.ferma();
    vita.abort(new Error('the connector was closed'));
    await Promise.allSettled([client.close(), trasporto.close()]);
    fetchSuo.chiudi();
  };
  try {
    await gara(client.connect(trasporto), fine);
  } catch (errore) {
    await taglia();
    if (fine.aborted) return { errore: fine.reason };
    /* l'SSE dell'SDK perde il nostro errore e ne tiene solo il testo: si riprende da qui */
    return { errore: stato.guasto ?? (stato.errore instanceof ErroreMcpRemoto ? stato.errore : conFrase(errore)), primo: stato.primo };
  }
  STATI.set(client, stato);
  let chiusura = null;
  return { collegato: {
    client,
    /* prima si dice al server che la sessione è finita (con un tetto: può non rispondere), poi si chiude */
    chiudi: () => (chiusura ??= (async () => {
      freno.ferma(); // the server may take up to two seconds to answer the line below
      if (!stato.chiuso && typeof trasporto.terminateSession === 'function') await entro(trasporto.terminateSession(), ATTESA_FINE_SESSIONE_MS);
      await taglia();
    })()),
    termina: async () => { if (stato.chiuso) return false; await taglia(); return true; },
  } };
}

/**
 * Si collega a un server remoto e rende `{ client, chiudi, termina }`, come per un programma locale. Senza `trasporto` si prova Streamable
 * HTTP; se la prima risposta è un 4xx che non parla di accesso, il server è del vecchio tipo e si prova SSE (la regola della spec MCP).
 * `segnale` (lo Stop) vale finché ci si collega: dopo, il client può vivere più turni.
 */
export async function connettiRemoto({ url, trasporto, segnale = null, creaClient, trasporti, rete = {}, attesaConnessioneMs = ATTESA_CONNESSIONE_MCP_MS }) {
  const indirizzo = validaUrlMcp(url);
  const controllo = new AbortController();
  const ferma = () => controllo.abort(segnale.reason);
  if (segnale?.aborted) ferma(); else segnale?.addEventListener('abort', ferma, { once: true });
  const orologio = setTimeout(() => controllo.abort(remotoScaduto(attesaConnessioneMs)), attesaConnessioneMs);
  const prova = (Trasporto) => tentativo(Trasporto, { indirizzo, url, creaClient, fine: controllo.signal, rete });
  try {
    const primo = await prova(trasporto === 'sse' ? trasporti.sse : trasporti.http);
    if (primo.collegato) return primo.collegato;
    const vecchio = !trasporto && primo.primo >= 400 && primo.primo < 500 && primo.primo !== 401 && primo.primo !== 403;
    if (!vecchio) throw primo.errore;
    const secondo = await prova(trasporti.sse);
    if (secondo.collegato) return secondo.collegato;
    if (controllo.signal.aborted || secondo.primo === 401 || secondo.primo === 403) throw secondo.errore;
    throw new ErroreMcpRemoto('refused', { status: primo.primo }, secondo.errore); // il codice della prima risposta è quello che serve
  } finally {
    clearTimeout(orologio);
    segnale?.removeEventListener('abort', ferma);
  }
}
