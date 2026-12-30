/*
 * 20/12/2026, fast startup (lane B, goal T3: the local server answers in under 500 ms). The server listened only once every module was
 * loaded and every store open (~730 ms, ~850 with 200 conversations), and the window waited for it with nothing to load.
 * Here, only under the desktop shell, the socket opens first: it answers the health check and the files of the page, so the window loads
 * while the server finishes. EVERYTHING ELSE WAITS: a request that arrives early is held, untouched, and goes to the real application when
 * it is ready. Never an empty list, never a «not found» that means «not yet».
 *
 * Security: nothing is opened that was closed. The token comes from stdin BEFORE the socket opens; this file only answers what the
 * application would surely answer (a loopback Host, GET, no query, no Origin, no other site; for the health check and the page the right
 * cookie too), with the same functions and the same headers (`documento-sicuro.mjs`). The one address with a query is the entrance of the
 * window, `/?token=`, and only with the right token: same function as the application (`ingresso-gettone.mjs`). The one `Origin` is the
 * page's own (`dallaPagina`), and only for its files that are not documents: the browser puts it on modules and fonts, which waited for
 * the whole server. Health check, entrance, documents and the API with an `Origin` wait as before. Any doubt waits for the
 * application. What waits has a ceiling and a deadline; a terminal upgrade is checked before it may wait (`rifiuto-upgrade.mjs`).
 *
 * «The port is open» is not «the application is ready». The early health check says `starting`, the application says `ok`: the shell shows
 * the page at the first and calls the start good only at the second (`desktop/salute-figlio.mjs`), so a start that dies in between is
 * counted as failed. The report file is written by `server.mjs` alone, when it is ready. And after a start that never finished, the next one
 * is the plain one (the mark in the data folder): the page is not shown and taken away at each attempt, and whatever of this file may have
 * been the cause is out of the way. Once it listens it clears the mark, so a single failure does not slow every later start down.
 */
import { closeSync, existsSync, openSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { API_SCHEMA, creaNonceCsp, iniettaNonceNelDocumento, intestazioniDocumentoConNonce, send } from './documento-sicuro.mjs';
import { cookieValido, leggiCookie, NOME_COOKIE } from './gettone.mjs';
import { etichettaDaHost, hostAmmesso, origineDellaFinestra, rifiutoLetturaDaAltroSito } from './guardia-origine.mjs';
import { applicaTempiDelServer } from './http-lifecycle.mjs';
import { entraColGettone } from './ingresso-gettone.mjs';
import { originiDelTerminale, rifiutaUpgrade } from './rifiuto-upgrade.mjs';
import { leggiSegretiDaStdin } from './segreti-da-stdin.mjs';
import { createStaticHandler } from './static-files.mjs';

export const SEGNO_AVVIO_IN_CORSO = 'avvio-in-corso';
const HOST = '127.0.0.1';
/* The mark goes a little after the hand-over, not with it: `startServer` can still fail in between. */
const ATTESA_SEGNO_MS = 1000;
/* Far above what the page asks while it starts; without the cookie fewer, and counted apart, so that another program cannot fill the queue. */
const LIMITI = Object.freeze({ conCookie: 256, senzaCookie: 32, salite: 16, attesaMs: 30_000 });
const INGRESSO = /^\/\?token=([0-9a-f]{64})$/u;
const CARTELLA_PUBBLICA = fileURLToPath(new URL('../public', import.meta.url));

/** Pure: what the early start needs, or null when this is not a start by the desktop shell (or the last early one never finished). */
export function pianoAnticipato(env, esiste = existsSync) {
  const porta = /^\d{4,5}$/u.test(env.TALOS_HARNESS_UI_PORT ?? '') ? Number(env.TALOS_HARNESS_UI_PORT) : 0;
  const dati = env.TALOS_DESKTOP_DATA_DIR;
  if (env.TALOS_HARNESS_UI_SEGRETI_DA !== 'stdin' || env.TALOS_HARNESS_UI_HOST !== HOST || porta < 1024 || porta > 65535
    || !env.TALOS_HARNESS_UI_REPORT_FILE || env.TALOS_HARNESS_UI_PUBLIC_DIR || typeof dati !== 'string' || !isAbsolute(dati) || !esiste(dati)) return null;
  const segno = join(dati, SEGNO_AVVIO_IN_CORSO);
  return esiste(segno) ? null : { porta, segno };
}

/** GET, a loopback Host, no other site: without these nothing is answered here. */
const lettura = (req) => req.method === 'GET' && hostAmmesso(req.headers.host) && !rifiutoLetturaDaAltroSito(req);
const senzaDubbi = (req) => lettura(req) && !req.headers.origin;
/** The page asking for its own files: `Origin` is exactly this Host, the browser says `same-origin`, and the application would allow it too. */
const dallaPagina = (req) => {
  const { host, origin, 'sec-fetch-site': sito } = req.headers;
  return lettura(req) && sito === 'same-origin' && typeof host === 'string' && origin === `http://${host}` && !etichettaDaHost(host) && origineDellaFinestra(origin, host);
};
const haIlCookie = (req, token) => cookieValido(leggiCookie(req, NOME_COOKIE), token);

/** The answer this file may give by itself, or null: the request waits for the application. */
export async function rispostaAnticipata(req, { token, statico, clock = () => new Date() }) {
  const percorso = req.url ?? '';
  const suo = dallaPagina(req);
  if (!(suo || senzaDubbi(req)) || !percorso.startsWith('/') || /[?#%\\]/u.test(percorso)) return null;
  if (percorso === '/api/v1/health') {
    if (suo || !haIlCookie(req, token)) return null;
    return { tipo: 'application/json; charset=utf-8', corpo: JSON.stringify({ ok: true, data: { status: 'starting' }, meta: { schema: API_SCHEMA, generatedAt: clock().toISOString() } }) };
  }
  if (percorso.startsWith('/api/')) return null;
  const file = await statico(percorso).catch(() => null);
  if (!file || file.statusCode !== 200) return null;
  if (!file.contentType.startsWith('text/html')) return { tipo: file.contentType, corpo: file.body, intestazioni: suo ? { Vary: 'Origin', 'Access-Control-Allow-Origin': req.headers.origin } : undefined };
  if (suo || !haIlCookie(req, token)) return null; // a browser without the credential gets the page that says so, and only the application has it
  const nonce = creaNonceCsp();
  return { tipo: file.contentType, corpo: iniettaNonceNelDocumento(file.body.toString('utf8'), nonce), intestazioni: intestazioniDocumentoConNonce(nonce, req.headers.host) };
}

/** One early start. `consegna` hands the open socket over to the application, or returns null when the normal road must be taken. */
export function creaAscoltoAnticipato({ env = process.env, stdin = process.stdin, piano = pianoAnticipato(env), statico = createStaticHandler(CARTELLA_PUBBLICA), limiti = LIMITI } = {}) {
  if (piano === null) return null;
  const segreti = leggiSegretiDaStdin({ env, stdin });
  let token = null;
  let consegnato = false;
  const richieste = new Set();
  const salite = new Set();
  const server = createServer();
  applicaTempiDelServer(server);
  const troppo = (res) => {
    res.setHeader('Retry-After', '1');
    send(res, 503, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: { code: 'STARTING', message: 'TALOS is still starting. Try again in a moment.' }, meta: { schema: API_SCHEMA, generatedAt: new Date().toISOString() } }), 'GET');
  };
  function aspetta(req, res) {
    const mia = { req, res, conCookie: haIlCookie(req, token) };
    if ([...richieste].filter((r) => r.conCookie === mia.conCookie).length >= (mia.conCookie ? limiti.conCookie : limiti.senzaCookie)) { troppo(res); return; }
    const via = () => { richieste.delete(mia); clearTimeout(scadenza); };
    const scadenza = setTimeout(() => { mia.smetti(); troppo(res); }, limiti.attesaMs);
    mia.smetti = () => { via(); res.removeListener('close', via); };
    res.once('close', via); // who asked has gone
    richieste.add(mia);
  }
  const ricevi = async (req, res) => {
    try { // nobody waits for this promise: whatever throws in here would end the process
      const gettone = INGRESSO.exec(req.url ?? '')?.[1];
      if (gettone && senzaDubbi(req) && entraColGettone(res, gettone, token)) return;
      const risposta = await rispostaAnticipata(req, { token, statico });
      if (risposta) { send(res, 200, risposta.tipo, risposta.corpo, 'GET', risposta.intestazioni); return; }
    } catch { if (res.headersSent) { res.destroy(); return; } } // a doubt like the others: the application answers
    if (consegnato) server.emit('request', req, res);
    else aspetta(req, res);
  };
  const sali = (req, socket, head) => {
    const caduto = () => {}; // a reset while it waits: `close` takes it off the list; with no listener the whole server would fall
    socket.on('error', caduto);
    if (rifiutaUpgrade(req, socket, { originiConsentite: originiDelTerminale(piano.porta), token })) return;
    if (salite.size >= limiti.salite) { socket.destroy(); return; }
    const mia = { socket, argomenti: [req, socket, head], smetti() { salite.delete(mia); clearTimeout(scadenza); socket.removeListener('close', mia.smetti); } };
    const scadenza = setTimeout(() => socket.destroy(), limiti.attesaMs);
    mia.consegna = (ascoltatore) => { if (socket.destroyed) return; mia.smetti(); socket.removeListener('error', caduto); ascoltatore.apply(server, mia.argomenti); };
    socket.once('close', mia.smetti);
    salite.add(mia);
  };
  server.on('request', ricevi);
  server.on('upgrade', sali);
  const togliSegno = () => { try { rmSync(piano.segno, { force: true }); } catch { /* the next start takes the normal road */ } };
  const chiusoPrima = (codice) => { if (codice === 0) togliSegno(); }; // the person closed TALOS while it was starting: not a failed start
  const aperto = segreti.then(async ({ perR4 }) => {
    token = perR4.TALOS_HARNESS_UI_TOKEN;
    closeSync(openSync(piano.segno, 'wx')); // no mark, no early answer
    process.once('exit', chiusoPrima);
    await new Promise((ok, no) => { server.once('error', no); server.listen(piano.porta, HOST, () => { server.removeListener('error', no); ok(); }); });
    return true;
  }).catch(() => false);
  return {
    segreti,
    aperto,
    async consegna(app, { gettone, config }) {
      const buono = await aperto && gettone === token && config.host === HOST && config.port === piano.porta
        && resolve(config.publicDir) === resolve(CARTELLA_PUBBLICA);
      consegnato = true;
      server.removeListener('request', ricevi);
      server.on('request', app);
      if (!buono) {
        for (const { socket } of salite) socket.destroy(); // `closeAllConnections` does not know the upgraded ones, and `close` would wait for them
        if (server.listening) { server.closeAllConnections(); await new Promise((fatto) => server.close(fatto)); }
        process.removeListener('exit', chiusoPrima);
        return null; // `serverDellAvvio` clears the mark when the normal road is open
      }
      /* the terminal attaches its own listener a little later in `startServer`: what waited goes to it, and to nobody else */
      server.on('newListener', function arrivaIlTerminale(evento, ascoltatore) {
        if (evento !== 'upgrade') return;
        server.removeListener('newListener', arrivaIlTerminale);
        server.removeListener('upgrade', sali);
        for (const s of [...salite]) setImmediate(() => s.consegna(ascoltatore));
      });
      setTimeout(() => { process.removeListener('exit', chiusoPrima); togliSegno(); }, ATTESA_SEGNO_MS).unref();
      setImmediate(() => { for (const { req, res, smetti } of [...richieste]) { smetti(); server.emit('request', req, res); } });
      return server;
    },
  };
}

let inCorso = null;
/** Called by the preload (`guardia-portachiavi-prove.avvio.mjs`), before the server's own modules are even read. */
export function avviaAscoltoAnticipato() { inCorso ??= creaAscoltoAnticipato(); return inCorso; }
/** The secrets: stdin can be read only once, so who read it first gives them to the other. */
export function segretiDellAvvio() { return inCorso ? inCorso.segreti : leggiSegretiDaStdin({ env: process.env }); }
/** The HTTP server of the application: the one already open, or a new one that still has to listen. */
export async function serverDellAvvio(app, dati, env = process.env) {
  const aperto = await inCorso?.consegna(app, dati);
  if (aperto) return aperto;
  const server = createServer(app);
  const cartella = env.TALOS_DESKTOP_DATA_DIR;
  if (env.TALOS_HARNESS_UI_SEGRETI_DA === 'stdin' && typeof cartella === 'string' && isAbsolute(cartella)) {
    server.once('listening', () => { try { rmSync(join(cartella, SEGNO_AVVIO_IN_CORSO), { force: true }); } catch { /* the next start takes the normal road */ } });
  }
  return server;
}
