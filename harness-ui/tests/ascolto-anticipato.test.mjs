/*
 * 20/12/2026, fast startup of the server (lane B). What must stay true while the socket answers before the application is ready:
 * a request that comes early WAITS and gets the real answer; who is refused by the application is refused in the same way; a start
 * that fails is not mistaken for a good one. The last tests start the real `server.mjs` the way the desktop shell does.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { connect, createServer as presa } from 'node:net';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { consegnaSegreti, creaAvvioFiglio, scegliPortaEffimera } from '../desktop/runtime.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const GETTONE = randomBytes(32).toString('hex');
const anticipato = () => import('../src/ascolto-anticipato.mjs');
const pezzi = () => import('../src/carica-a-pezzi.mjs');

function chiedi(porta, percorso, { headers = {}, metodo = 'GET', gettone = GETTONE } = {}) {
  return new Promise((ok, no) => {
    const r = http.request({ host: '127.0.0.1', port: porta, path: percorso, method: metodo, agent: false, headers: { ...(gettone ? { cookie: `talos_token=${gettone}` } : {}), ...headers } }, (res) => {
      let corpo = ''; res.setEncoding('utf8'); res.on('data', (d) => { corpo += d; }); res.on('end', () => ok({ stato: res.statusCode, corpo, headers: res.headers, quando: performance.now() }));
    });
    r.on('error', no); r.end();
  });
}
const ambiente = (radice, porta) => ({
  TALOS_HARNESS_UI_SEGRETI_DA: 'stdin', TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta),
  TALOS_HARNESS_UI_REPORT_FILE: join(radice, 'rapporto.json'), TALOS_DESKTOP_DATA_DIR: radice,
});
const PUBBLICA = join(RADICE, 'public');

const prese = new Set();
async function aperto(t, opzioni = {}) {
  const { creaAscoltoAnticipato, SEGNO_AVVIO_IN_CORSO } = await anticipato();
  const radice = cartellaDiProva('talos-ascolto-');
  const porta = await scegliPortaEffimera();
  const env = ambiente(radice, porta);
  const a = creaAscoltoAnticipato({ env, stdin: Readable.from([Buffer.from(`TALOS_HARNESS_UI_TOKEN=${GETTONE}\n`)]), ...opzioni });
  assert.equal(await a.aperto, true);
  const config = { host: '127.0.0.1', port: porta, publicDir: PUBBLICA };
  let server = null;
  t.after(async () => {
    for (const socket of prese) socket.destroy(); // an upgraded socket is not closed by closeAllConnections: a red test would keep the run open
    prese.clear();
    if (!server) { await a.consegna((_q, r) => r.end(), { gettone: '', config }); return; } // a test that failed early must not leave the socket open
    server.closeAllConnections(); await new Promise((f) => { server.close(f); });
  });
  return { a, env, porta, segno: join(radice, SEGNO_AVVIO_IN_CORSO), consegna: async (app, gettone = GETTONE) => { server = await a.consegna(app, { gettone, config }); return server; } };
}
const fermo = async (promessa, ms = 150) => (await Promise.race([promessa.then(() => 'answered'), new Promise((f) => { setTimeout(f, ms, 'waiting'); })]));

test('health and the page answer before the application, with its security headers', async (t) => {
  const { porta, consegna } = await aperto(t);
  const salute = await chiedi(porta, '/api/v1/health');
  assert.equal(salute.stato, 200); assert.equal(JSON.parse(salute.corpo).data.status, 'starting', 'the port is open, the application is not ready: the shell must be able to tell');
  const pagina = await chiedi(porta, '/');
  assert.equal(pagina.stato, 200); assert.match(pagina.corpo, /<html/u);
  const nonce = /'nonce-([^']+)'/u.exec(pagina.headers['content-security-policy'])?.[1];
  assert.ok(nonce && pagina.corpo.includes(`nonce="${nonce}"`));
  assert.equal(pagina.headers['x-content-type-options'], 'nosniff');
  await consegna((_q, r) => r.end());
});

test('everything else waits, whole, and is answered by the application', async (t) => {
  const { porta, consegna } = await aperto(t);
  const attese = [
    chiedi(porta, '/api/v1/sessions'), chiedi(porta, '/api/v1/sessions', { metodo: 'POST' }), chiedi(porta, '/does-not-exist.js'), chiedi(porta, '/?x=1'),
    chiedi(porta, '/api/v1/health', { gettone: null }), chiedi(porta, '/api/v1/health', { gettone: 'f'.repeat(64) }),
    chiedi(porta, '/api/v1/health', { headers: { host: 'evil.example' } }), chiedi(porta, '/', { headers: { host: 'evil.example' } }),
    chiedi(porta, '/', { metodo: 'POST' }), chiedi(porta, '/api/v1/health', { metodo: 'DELETE' }),
    chiedi(porta, '/', { gettone: null }), chiedi(porta, '/', { gettone: 'f'.repeat(64) }), // the application shows the page «open TALOS from its window»
    chiedi(porta, '/', { headers: { origin: 'https://evil.example' } }), chiedi(porta, '/', { headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors' } }),
  ];
  for (const [i, p] of attese.entries()) assert.equal(await fermo(p, i ? 5 : 200), 'waiting', `request ${i} must not be answered early`);
  await consegna((req, res) => { res.statusCode = 418; res.end(`${req.method} ${req.url}`); });
  const tutte = await Promise.all(attese);
  assert.ok(tutte.every((r) => r.stato === 418));
  assert.equal(tutte[1].corpo, 'POST /api/v1/sessions');
});

test('a file the static handler does not give as good is left to the application', async () => {
  const { rispostaAnticipata } = await anticipato();
  const req = { method: 'GET', url: '/app.js', headers: { host: '127.0.0.1:45678' } };
  const con = (statusCode) => rispostaAnticipata(req, { token: GETTONE, statico: async () => ({ statusCode, contentType: 'text/javascript', body: Buffer.from('x') }) });
  assert.ok(await con(200)); assert.equal(await con(404), null);
});

/** A raw upgrade: what comes back as text, and when the socket is closed. */
const TERMINALE = '/api/v1/terminal/ws?id=x';
function sali(porta, { percorso = TERMINALE, host = `127.0.0.1:${porta}`, gettone = GETTONE, origin = null } = {}) {
  const socket = connect(porta, '127.0.0.1'); prese.add(socket); let testo = '';
  socket.on('data', (d) => { testo += d; }); socket.on('error', () => {});
  socket.write(`GET ${percorso} HTTP/1.1\r\nHost: ${host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n${gettone ? `Cookie: talos_token=${gettone}\r\n` : ''}${origin ? `Origin: ${origin}\r\n` : ''}\r\n`);
  return { socket, chiuso: new Promise((f) => { socket.on('close', () => f(testo)); }) };
}
const poco = (ms) => new Promise((f) => { setTimeout(f, ms); });

test('an early upgrade waits for the terminal and reaches it once', async (t) => {
  const { porta, consegna } = await aperto(t);
  const s = sali(porta); assert.equal(await fermo(s.chiuso), 'waiting');
  const server = await consegna((_q, r) => r.end());
  let volte = 0;
  server.on('upgrade', (req, socket) => { volte += 1; assert.equal(req.url, TERMINALE); assert.equal(socket.listenerCount('error'), 0, 'the listener of the wait is gone'); socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'); });
  assert.match(await s.chiuso, /^HTTP\/1\.1 101 /u); assert.equal(volte, 1);
});

test('an early upgrade cut by a reset does not bring the server down, and is not handed over', async (t) => {
  const { porta, consegna } = await aperto(t);
  const tolto = sali(porta); await poco(80); tolto.socket.resetAndDestroy(); await poco(80);
  assert.equal((await chiedi(porta, '/api/v1/health')).stato, 200, 'still alive');
  const server = await consegna((_q, r) => r.end());
  let volte = 0; server.on('upgrade', (_q, socket) => { volte += 1; socket.destroy(); });
  await poco(50); assert.equal(volte, 0);
});

test('an upgrade the terminal would refuse is refused at once, with the same answer, early and later', { timeout: 10_000 }, async (t) => {
  const { creaGestoreTerminaleWs } = await import('../src/terminal-ws.mjs');
  const { porta, consegna } = await aperto(t);
  const casi = [[{ host: 'evil.example' }, 'HTTP/1.1 400 Bad Request\r\n\r\n'], [{ origin: 'https://evil.example' }, 'HTTP/1.1 403 Forbidden\r\n\r\n'],
    [{ gettone: null }, 'HTTP/1.1 401 Unauthorized\r\n\r\n'], [{ gettone: 'f'.repeat(64) }, 'HTTP/1.1 401 Unauthorized\r\n\r\n'], [{ percorso: '/api/v1/terminal' }, '']];
  const giro = async (quando) => { for (const [come, atteso] of casi) { const s = sali(porta, come); assert.equal(await Promise.race([s.chiuso, poco(1500).then(() => 'still waiting')]), atteso, `${quando} ${JSON.stringify(come)}`); } };
  await giro('early');
  const { originiDelTerminale } = await import('../src/rifiuto-upgrade.mjs');
  const server = await consegna((_q, r) => r.end());
  server.on('upgrade', creaGestoreTerminaleWs({ registro: {}, originiConsentite: originiDelTerminale(porta), risolviScheda: () => null, token: GETTONE }).gestisciUpgrade);
  await giro('later');
});

test('a hand-over that does not happen ends even with an upgrade waiting', { timeout: 10_000 }, async (t) => {
  const { porta, consegna } = await aperto(t);
  const s = sali(porta); await poco(80);
  assert.equal(await fermo(consegna((_q, r) => r.end(), 'a'.repeat(64)), 2000), 'answered');
  assert.equal(await s.chiuso, '');
});

test('the wait has a ceiling and a deadline: over them, 503 and a closed socket; who holds the credential is not pushed out by who does not', async (t) => {
  const { porta, consegna } = await aperto(t, { limiti: { conCookie: 2, senzaCookie: 2, salite: 1, attesaMs: 400 } });
  const estranei = Array.from({ length: 3 }, () => chiedi(porta, '/api/v1/sessions', { gettone: null })); await poco(60);
  const miei = Array.from({ length: 3 }, () => chiedi(porta, '/api/v1/sessions')); const prima = sali(porta); await poco(30); const seconda = sali(porta);
  assert.equal(await seconda.chiuso, '');
  assert.equal((await estranei[2]).stato, 503); const tolta = await miei[2];
  assert.equal(tolta.stato, 503); assert.equal(JSON.parse(tolta.corpo).ok, false); assert.equal(tolta.headers['retry-after'], '1');
  assert.equal(await fermo(miei[0], 20), 'waiting');
  assert.deepEqual((await Promise.all([...estranei, ...miei])).map((r) => r.stato), Array(6).fill(503)); assert.equal(await prima.chiuso, '');
  const ancora = chiedi(porta, '/api/v1/sessions'); await poco(50); // the places are free again
  await consegna((_q, r) => { r.statusCode = 418; r.end(); }); assert.equal((await ancora).stato, 418);
});

test('the entrance with the right token is answered early; wrong, empty, twice or with anything more waits', async (t) => {
  const { porta, consegna } = await aperto(t);
  const entra = await chiedi(porta, `/?token=${GETTONE}`, { gettone: null });
  assert.equal(entra.stato, 302); assert.equal(entra.headers.location, '/'); assert.equal(entra.headers['cache-control'], 'no-store');
  assert.deepEqual(entra.headers['set-cookie'], [`talos_token=${GETTONE}; HttpOnly; SameSite=Strict; Path=/`]);
  const dubbi = [`/?token=${'f'.repeat(64)}`, '/?token=', `/?token=${GETTONE}&token=${GETTONE}`, `/?token=${GETTONE}&x=1`, `/?x=1&token=${GETTONE}`, `/x?token=${GETTONE}`, '/?biglietto=1.a.b'].map((p) => chiedi(porta, p, { gettone: null }));
  dubbi.push(chiedi(porta, `/?token=${GETTONE}`, { headers: { host: 'evil.example' } }), chiedi(porta, `/?token=${GETTONE}`, { headers: { origin: 'https://evil.example' } }), chiedi(porta, `/?token=${GETTONE}`, { metodo: 'POST' }));
  for (const [i, p] of dubbi.entries()) assert.equal(await fermo(p, i ? 5 : 150), 'waiting', `case ${i}`);
  await consegna((_q, r) => { r.statusCode = 418; r.end(); });
  assert.ok((await Promise.all(dubbi)).every((r) => r.stato === 418));
});

test('another token than the one of the application closes the early socket', async (t) => {
  const { porta, consegna } = await aperto(t);
  assert.equal(await consegna((_q, r) => r.end(), 'a'.repeat(64)), null);
  await assert.rejects(chiedi(porta, '/api/v1/health'), /ECONNREFUSED/u);
});

test('the mark of an unfinished start: there until the application is ready, and it forbids the next early answer', async (t) => {
  const { pianoAnticipato } = await anticipato();
  const { segno, env, consegna } = await aperto(t);
  assert.equal(existsSync(segno), true);
  assert.equal(pianoAnticipato(env), null);
  await consegna((_q, r) => r.end());
  await new Promise((f) => { setTimeout(f, 200); });
  assert.equal(existsSync(segno), true, 'startServer can still fail: not yet');
  await new Promise((f) => { setTimeout(f, 1100); });
  assert.equal(existsSync(segno), false);
  assert.ok(pianoAnticipato(env));
});

test('only a start by the shell is early', async () => {
  const { pianoAnticipato } = await anticipato();
  const buono = ambiente(cartellaDiProva('talos-piano-'), 45_678);
  assert.ok(pianoAnticipato(buono));
  for (const diverso of [{ TALOS_HARNESS_UI_SEGRETI_DA: '' }, { TALOS_HARNESS_UI_HOST: '0.0.0.0' }, { TALOS_HARNESS_UI_PORT: '80' }, { TALOS_HARNESS_UI_PORT: '' },
    { TALOS_HARNESS_UI_REPORT_FILE: '' }, { TALOS_HARNESS_UI_PUBLIC_DIR: 'C:/x' }, { TALOS_DESKTOP_DATA_DIR: 'data' }, { TALOS_DESKTOP_DATA_DIR: undefined }]) {
    assert.equal(pianoAnticipato({ ...buono, ...diverso }), null, JSON.stringify(diverso));
  }
});

/* ---- the page's own Origin: modules and fonts are CORS requests, and the browser puts it on them too ---- */
const CASA = '127.0.0.1:45678';
const dellaPagina = { host: CASA, origin: `http://${CASA}`, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
const statica = async (percorso) => ({ statusCode: 200, contentType: percorso === '/' || percorso.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8', body: Buffer.from('<html></html>') });
const presto = async (headers, { url = '/app.js', method = 'GET' } = {}) => (await anticipato()).rispostaAnticipata({ method, url, headers: { cookie: `talos_token=${GETTONE}`, ...headers } }, { token: GETTONE, statico: statica });

test('a file asked by the page itself is answered early, with the headers of its origin', async () => {
  for (const host of [CASA, 'localhost:45678', '[::1]:45678']) {
    const r = await presto({ ...dellaPagina, host, origin: `http://${host}` });
    assert.ok(r, host); assert.deepEqual(r.intestazioni, { Vary: 'Origin', 'Access-Control-Allow-Origin': `http://${host}` });
  }
  assert.equal((await presto({ host: CASA })).intestazioni, undefined, 'without an Origin nothing changes');
});

const senza = (chiave) => { const h = { ...dellaPagina }; delete h[chiave]; return h; };
const PAGINA = `${'a'.repeat(32)}.localhost:45678`;
for (const [nome, headers, richiesta] of [
  ['another port', { ...dellaPagina, origin: 'http://127.0.0.1:5173' }],
  ['no port in the origin', { ...dellaPagina, origin: 'http://127.0.0.1' }],
  ['the opaque origin', { ...dellaPagina, origin: 'null' }],
  ['localhost against 127.0.0.1', { ...dellaPagina, origin: 'http://localhost:45678' }],
  ['127.0.0.1 against localhost', { ...dellaPagina, host: 'localhost:45678' }],
  ['https', { ...dellaPagina, origin: `https://${CASA}` }],
  ['the WebView without a port', { ...dellaPagina, origin: 'https://localhost' }],
  ['the WebView, host without a port too', { ...dellaPagina, host: 'localhost', origin: 'https://localhost' }],
  ['another site', { ...dellaPagina, origin: 'https://evil.example' }],
  ['a rebound name', { ...dellaPagina, host: 'evil.example:45678', origin: 'http://evil.example:45678' }],
  ['the name of a page', { ...dellaPagina, host: PAGINA, origin: `http://${PAGINA}` }],
  ['two origins on one line', { ...dellaPagina, origin: `http://${CASA}, http://${CASA}` }],
  ['an origin that is not a string', { ...dellaPagina, origin: [`http://${CASA}`] }],
  ['a path after the origin', { ...dellaPagina, origin: `http://${CASA}/` }],
  ['capital letters, which the application does not allow', { ...dellaPagina, host: 'LOCALHOST:45678', origin: 'http://LOCALHOST:45678' }],
  ['no Host', senza('host')],
  ['no Sec-Fetch-Site', senza('sec-fetch-site')],
  ['Sec-Fetch-Site same-site', { ...dellaPagina, 'sec-fetch-site': 'same-site' }],
  ['Sec-Fetch-Site cross-site', { ...dellaPagina, 'sec-fetch-site': 'cross-site' }],
  ['Sec-Fetch-Site none', { ...dellaPagina, 'sec-fetch-site': 'none' }],
  ['HEAD', dellaPagina, { method: 'HEAD' }],
  ['POST', dellaPagina, { method: 'POST' }],
  ['the health check', dellaPagina, { url: '/api/v1/health' }],
  ['the rest of the API', dellaPagina, { url: '/api/v1/sessions' }],
  ['the page', dellaPagina, { url: '/' }],
  ['another document', dellaPagina, { url: '/other.html' }],
  ['a file with a query', dellaPagina, { url: '/app.js?x=1' }],
]) test(`with an Origin it still waits: ${nome}`, async () => { assert.equal(await presto(headers, richiesta), null); });

test('on the wire: the own Origin gets the file early; a second Origin, the entrance and a missing file wait', async (t) => {
  const { porta, consegna } = await aperto(t);
  const mia = { origin: `http://127.0.0.1:${porta}`, 'sec-fetch-site': 'same-origin' };
  const file = chiedi(porta, '/app.js', { headers: mia });
  const attese = [chiedi(porta, '/app.js', { headers: { ...mia, origin: [mia.origin, 'https://evil.example'] } }), chiedi(porta, `/?token=${GETTONE}`, { gettone: null, headers: mia }), chiedi(porta, '/does-not-exist.js', { headers: mia })];
  const primo = await fermo(file, 1000); const dopo = await Promise.all(attese.map((p) => fermo(p, 150)));
  await consegna((_q, r) => { r.statusCode = 418; r.end(); });
  assert.equal(primo, 'answered'); assert.equal((await file).stato, 200);
  assert.deepEqual(dopo, ['waiting', 'waiting', 'waiting']); assert.ok((await Promise.all(attese)).every((r) => r.stato === 418));
});

/* ---- the pieces ---- */
const leggi = (url) => readFileSync(new URL(url), 'utf8');
test('the pieces: no relative import is missed, and the order is the one of the source', async () => {
  const { APERTI, importRelativi } = await pezzi();
  const urlServer = new URL('../server.mjs', import.meta.url).href;
  for (const url of [urlServer, ...APERTI.map((n) => new URL(n, urlServer).href)]) {
    const testo = leggi(url);
    /* found another way, from the end of the statement: two on the same line included */
    const attesi = [...testo.matchAll(/(?:\bfrom|^import) '(\.\.?\/[^']+)';/gmu)].map((m) => m[1]);
    assert.ok(attesi.length > 0); assert.deepEqual(importRelativi(testo), attesi, url);
  }
});

test('the pieces: a module opened one import at a time is never in an import cycle', async () => {
  const { APERTI, importRelativi } = await pezzi();
  for (const nome of APERTI) {
    const partenza = new URL(`.${nome}`, import.meta.url).href;
    const visti = new Set(); const coda = [partenza];
    while (coda.length) {
      const da = coda.pop();
      for (const n of importRelativi(leggi(da))) {
        const url = new URL(n, da).href;
        assert.notEqual(url, partenza, `${nome} imports itself through a cycle (last step ${da})`);
        if (!visti.has(url)) { visti.add(url); coda.push(url); }
      }
    }
    assert.ok(visti.size > 3);
  }
});

test('the pieces: the waiting module is skipped, every piece lets the socket breathe, a broken one is left to the server', async () => {
  const { caricaAPezzi } = await pezzi();
  const fatti = [];
  const sorgenti = { 'file:///p/server.mjs': "import './src/guardia.mjs';\nimport { a } from './src/a.mjs';\nimport { b } from './src/b.mjs';\n", 'file:///p/src/a.mjs': "import { c } from './c.mjs';\n" };
  const opzioni = { salta: 'file:///p/src/guardia.mjs', aperti: ['./src/a.mjs'], leggi: (u) => sorgenti[u], importa: async (u) => { fatti.push(u.slice(14)); }, respiro: async () => { fatti.push('-'); } };
  await caricaAPezzi('file:///p/server.mjs', opzioni);
  assert.deepEqual(fatti, ['c.mjs', '-', 'a.mjs', '-', 'b.mjs', '-']);
  await caricaAPezzi('file:///p/server.mjs', { ...opzioni, importa: async () => { throw new Error('broken'); } });
});

test('only the server imports the preload that waits for the server modules (anybody else would wait for itself)', () => {
  const chi = [];
  for (const base of ['src', 'desktop']) for (const f of readdirSync(join(RADICE, base), { recursive: true })) {
    if (!/\.m?js$/u.test(f) || f.includes('node_modules') || /^tests/u.test(f) || (base === 'desktop' && /^\.prove[\\/]/u.test(f))) continue; // `desktop/.prove`: copies left by other tests, ignored by git
    if (/^import[^\n]*guardia-portachiavi-prove\.avvio\.mjs/mu.test(readFileSync(join(RADICE, base, f), 'utf8'))) chi.push(f);
  }
  assert.deepEqual(chi, []);
  assert.match(leggi(new URL('../server.mjs', import.meta.url).href), /^import '\.\/src\/guardia-portachiavi-prove\.avvio\.mjs'/mu);
});

/* ---- the real server ---- */
async function avviaVero(t, { porta, conversazioni = 0, segno = false } = {}) {
  const radice = cartellaDiProva('talos-avvio-vero-');
  const casa = join(radice, 'casa'); const dataDir = join(radice, 'dati'); const scratchDir = join(radice, 'scratch');
  for (const d of [join(casa, 'AppData', 'Roaming'), join(casa, 'AppData', 'Local'), join(dataDir, 'sessions'), scratchDir]) mkdirSync(d, { recursive: true });
  for (let i = 1; i <= conversazioni; i += 1) {
    const sessionId = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    writeFileSync(join(dataDir, 'sessions', `${sessionId}.jsonl`), `${JSON.stringify({ tipo: 'intestazione', schema: 2, sessionId, taskId: 'libero', cartella: casa, task: `Fake ${i}`, comandoProva: null, forkDa: null, avviataAlle: '2026-11-01T00:00:00.000Z', modello: 'finto/modello', reasoning: null, mobile: false, permessi: 'chiedi', modalitaOperativa: 'agente' })}\n`);
  }
  if (segno) writeFileSync(join(dataDir, 'avvio-in-corso'), '');
  porta ??= await scegliPortaEffimera();
  const reportFile = join(radice, 'handshake.json');
  const env = { ...process.env, TALOS_HARNESS_UI_KEYRING: 'memoria', USERPROFILE: casa, HOME: casa, APPDATA: join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: join(casa, 'AppData', 'Local') };
  const percorsi = { root: RADICE, server: join(RADICE, 'server.mjs'), bootstrap: join(RADICE, 'desktop', 'child-bootstrap.mjs'), localRuntime: null, casaLinux: null, aiutantePc: null };
  const avvio = creaAvvioFiglio({ execPath: process.execPath, percorsi, port: porta, token: GETTONE, reportFile, dataDir, scratchDir, motoreLocale: { disponibile: false, causa: 'sonda' }, env });
  const figlio = spawn(avvio.command, avvio.args, avvio.options);
  let uscite = ''; let pronto = null; let porte = 0;
  figlio.on('message', (m) => { if (m?.tipo === 'pronto') porte += 1; }); // the bootstrap: the port is open
  const segui = (d) => { uscite += d; if (pronto === null && /Harness UI/u.test(uscite)) pronto = performance.now(); };
  figlio.stdout.on('data', segui); figlio.stderr.on('data', segui);
  const uscito = new Promise((f) => figlio.once('exit', f));
  t.after(async () => { if (figlio.connected) figlio.send({ tipo: 'chiudi' }, () => {}); const forza = setTimeout(() => figlio.kill(), 8000); await uscito; clearTimeout(forza); });
  consegnaSegreti(figlio, avvio);
  return { porta, dataDir, reportFile, uscito, uscite: () => uscite, pronto: () => pronto, aperta: () => porte, segno: join(dataDir, 'avvio-in-corso') };
}
async function finche(cosa, dice = () => '') { const fine = Date.now() + 40_000; while (!cosa()) { if (Date.now() > fine) assert.fail(`never happened: ${dice()}`); await new Promise((f) => { setTimeout(f, 5); }); } }

test('REAL SERVER: the first request for the conversations, sent as soon as the socket is open, gets them all', { timeout: 60_000 }, async (t) => {
  const s = await avviaVero(t, { conversazioni: 12 });
  await finche(() => s.aperta(), s.uscite);
  assert.equal(existsSync(s.reportFile), false, 'the handshake file says «ready», and it is not');
  const aperta = performance.now();
  const elenco = chiedi(s.porta, '/api/v1/sessions');
  const senzaGettone = chiedi(s.porta, '/api/v1/health', { gettone: null });
  const salute = await chiedi(s.porta, '/api/v1/health');
  assert.equal(salute.stato, 200); assert.equal(JSON.parse(salute.corpo).data.status, 'starting');
  const e = await elenco;
  assert.equal(e.stato, 200);
  assert.equal(new Set(e.corpo.match(/00000000-0000-4000-8000-\d{12}/gu)).size, 12, 'never a shorter list');
  assert.ok(salute.quando < e.quando, `health ${salute.quando - aperta} ms must come before the list ${e.quando - aperta} ms`);
  assert.ok([401, 403].includes((await senzaGettone).stato));
  /* the same page, early and later: same headers but for the nonce, the date and the length («starting» is longer than «ok») */
  const pulisci = (h) => { const c = { ...h }; delete c.date; delete c['content-length']; return JSON.parse(JSON.stringify(c).replaceAll(/nonce-[^']+/gu, 'nonce')); };
  assert.match((await chiedi(s.porta, '/')).headers['content-security-policy'], /nonce-/u);
  assert.ok(pulisci(salute.headers)['cache-control'] !== undefined);
  assert.deepEqual(pulisci((await chiedi(s.porta, '/api/v1/health')).headers), pulisci(salute.headers));
  await finche(() => !existsSync(s.segno), s.uscite);
  assert.equal(JSON.parse((await chiedi(s.porta, '/api/v1/health')).corpo).data.status, 'ok');
  assert.ok(existsSync(s.reportFile)); assert.equal(s.aperta(), 1, 'one announcement');
  assert.equal(existsSync(join(s.dataDir, 'cache-compilata')), false, 'one compiled cache only, the one the shell chooses');
});

test('REAL SERVER: after a start that never finished it answers only when ready, and clears the mark', { timeout: 60_000 }, async (t) => {
  const s = await avviaVero(t, { segno: true });
  await finche(() => existsSync(s.reportFile), s.uscite);
  assert.equal((await chiedi(s.porta, '/api/v1/sessions')).stato, 200);
  await finche(() => !existsSync(s.segno), s.uscite);
});

test('REAL SERVER: port already taken, honest reason and exit 1, no handshake', { timeout: 60_000 }, async (t) => {
  const occupante = presa((x) => x.destroy());
  await new Promise((f) => { occupante.listen(0, '127.0.0.1', f); });
  t.after(() => new Promise((f) => { occupante.close(f); }));
  const s = await avviaVero(t, { porta: occupante.address().port });
  assert.equal(await s.uscito, 1, s.uscite().slice(-600));
  assert.match(s.uscite(), /is already in use/u);
  assert.equal(existsSync(s.reportFile), false);
});

test('REAL SERVER: the entrance, right, wrong, empty, twice and from another host: same answers early and later', { timeout: 60_000 }, async (t) => {
  const s = await avviaVero(t);
  await finche(() => s.aperta(), s.uscite);
  const casi = [[`/?token=${GETTONE}`, {}], [`/?token=${'f'.repeat(64)}`, {}], ['/?token=', {}], [`/?token=${GETTONE}&token=${GETTONE}`, {}], [`/?token=${GETTONE}`, { host: 'evil.example' }], ['/', { accept: 'text/html' }], ['/', {}]];
  const pulisci = (r) => JSON.parse(JSON.stringify({ stato: r.stato, corpo: r.corpo, headers: { ...r.headers, date: '' } }).replaceAll(/nonce-[^'"\\]+/gu, 'nonce').replaceAll(/nonce=\\"[^"\\]+/gu, 'nonce=').replaceAll(/var n=\\"[^"\\]+/gu, 'var n=').replaceAll(/generatedAt\\":\\"[^"\\]+/gu, 'generatedAt'));
  const giro = () => Promise.all(casi.map(([p, headers]) => chiedi(s.porta, p, { gettone: null, headers })));
  const entrata = giro(); const salute = await chiedi(s.porta, '/api/v1/health'); assert.equal(JSON.parse(salute.corpo).data.status, 'starting', 'it must really be early');
  const presto = (await entrata).map(pulisci); await finche(() => existsSync(s.reportFile), s.uscite);
  assert.deepEqual(presto, (await giro()).map(pulisci));
  assert.deepEqual(presto.slice(0, 3).map((r) => r.stato), [302, 401, 401]); assert.equal(presto[3].stato, 302); assert.ok(presto[4].stato >= 400);
});

test('REAL SERVER: a conversation deleted before this start is neither listed nor opened again', { timeout: 60_000 }, async (t) => {
  const s = await avviaVero(t, { conversazioni: 2 }); await finche(() => existsSync(s.reportFile), s.uscite);
  const via = '00000000-0000-4000-8000-000000000009';
  assert.equal((await chiedi(s.porta, `/api/v1/sessions/${via}/children`)).stato, 404);
  assert.equal((await chiedi(s.porta, '/api/v1/sessions')).corpo.includes(via), false);
});

test('REAL SERVER: the modules and the fonts the page asks for with its own Origin: early, and the same answer as later', { timeout: 60_000 }, async (t) => {
  const s = await avviaVero(t); await finche(() => s.aperta(), s.uscite);
  const headers = { origin: `http://127.0.0.1:${s.porta}`, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' };
  const font = readdirSync(join(PUBBLICA, 'fonts')).find((n) => n.endsWith('.woff2'));
  const giro = async () => (await Promise.all(['/app.js', '/lingua-it.js', '/desktop-scenes.js', `/fonts/${font}`].map((p) => chiedi(s.porta, p, { headers })))).map((r) => ({ stato: r.stato, corpo: r.corpo, headers: { ...r.headers, date: '' } }));
  const entrata = await giro();
  assert.equal(JSON.parse((await chiedi(s.porta, '/api/v1/health')).corpo).data.status, 'starting', 'they must really be early');
  await finche(() => existsSync(s.reportFile), s.uscite);
  assert.ok(entrata.every((r) => r.stato === 200 && r.headers.vary === 'Origin' && r.headers['access-control-allow-origin'] === headers.origin));
  const dopo = await giro();
  assert.deepEqual(entrata.map((r) => r.headers), dopo.map((r) => r.headers));
  assert.ok(entrata.every((r, i) => r.corpo === dopo[i].corpo));
});

/* ---- an unreadable Origin, or anything else that throws, must never take the process down: it was a plain GET that did it (port 99999) ---- */
test('a static handler that throws, at once or later: the request waits for the application', async (t) => {
  for (const statico of [() => { throw new Error('at once'); }, async () => { throw new Error('later'); }, async () => ({ statusCode: 200, contentType: null, body: null }), async () => ({ statusCode: 200, contentType: 'text/css', body: 7n })]) {
    const s = await aperto(t, { statico });
    const r = chiedi(s.porta, '/styles.css');
    assert.equal(await fermo(r), 'waiting');
    await s.consegna((_q, res) => { res.statusCode = 207; res.end('the application'); });
    assert.deepEqual([(await r).stato, (await r).corpo], [207, 'the application']);
  }
  const s = await aperto(t, { statico: async (p) => (p === '/app.js' ? { statusCode: 200, contentType: 'text/css', body: Object.create(Buffer.prototype, { length: { value: 3 } }) } : null) });
  await assert.rejects(chiedi(s.porta, '/app.js'), { code: 'ECONNRESET' }); // half an answer cannot be taken back: the connection is cut
  assert.equal((await chiedi(s.porta, '/api/v1/health')).stato, 200, 'and the server is still there');
});

test('REAL SERVER: an Origin that cannot be read does not end the start, and is refused early as later', { timeout: 60_000 }, async (t) => {
  // many conversations to read make the start long enough for the requests below to be really early, on a loaded computer too
  const s = await avviaVero(t, { conversazioni: 300 }); await finche(() => s.aperta(), s.uscite);
  const casa = `127.0.0.1:${s.porta}`;
  const strani = [['127.0.0.1:99999', 'http://127.0.0.1:99999', 'same-origin'], [casa, 'http://localhost:99999', 'cross-site'], [casa, 'http://127.0.0.1:65536', 'same-site'], ['127.0.0.1:99999', 'http://127.0.0.1:99999', 'cross-site'], [casa, 'http://[::1]:99999', 'same-origin']];
  const casi = strani.flatMap(([host, origin, sito]) => ['/app.js', '/api/v1/health', `/?token=${GETTONE}`].map((p) => [p, { headers: { host, origin, 'sec-fetch-site': sito } }]));
  const giro = () => Promise.all(casi.map(([p, o]) => chiedi(s.porta, p, o).then((r) => [p, o.headers, r.stato, r.headers['access-control-allow-origin'] ?? null], (e) => [p, e.code])));
  const prima = giro();
  for (const [host, origin] of strani) sali(s.porta, { host, origin });
  for (const percorso of ['//[', '/api/v1/terminal/ws?%', 'http://[']) sali(s.porta, { percorso, origin: 'http://127.0.0.1:99999' });
  assert.equal(JSON.parse((await chiedi(s.porta, '/api/v1/health')).corpo).data.status, 'starting', 'it must really be early');
  const presto = await prima; await finche(() => existsSync(s.reportFile), s.uscite);
  assert.ok(presto.every((r) => r.length === 4 && r[2] < 500 && r[3] === null), JSON.stringify(presto));
  assert.ok(presto.filter((r) => r[0].startsWith('/api/') && r[1]['sec-fetch-site'] !== 'same-origin').every((r) => r[2] === 403));
  assert.deepEqual(presto, await giro());
  await finche(() => !existsSync(s.segno), s.uscite); // the next start is an early one again
});
