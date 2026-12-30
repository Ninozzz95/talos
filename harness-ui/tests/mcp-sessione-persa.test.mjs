/**
 * A remote MCP server that forgets its session in the middle of a turn (it restarted, or dropped it): it answers 404 to the calls that name
 * that session. One reconnection for all of them, each call sent again only once, the Stop and the allowlist respected.
 * Real protocol, against a fake server on 127.0.0.1; no waits: every order comes from a gate the test opens.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { preparaToolMcpPerSessione } from '../src/mcp-session.mjs';
import { creaCacheMcp } from '../src/mcp-cache.mjs';

const daPulire = [];
after(async () => { for (const f of daPulire.reverse()) await f(); });

/** A gate: `aperto` resolves when `apri` is called. */
const cancello = () => { let apri; const aperto = new Promise((ok) => { apri = ok; }); return { apri, aperto }; };

/**
 * `stato.vive`: the sessions the server knows. `stato.eseguite`: the calls it really ran. `prima(m, res)`: what happens before the answer
 * (a gate, or `true` when it answered by itself). `conSessione: false`: a server that never gives a session.
 */
async function serverConSessioni({ conSessione = true } = {}) {
  const stato = { vive: new Set(), nate: 0, chiuse: [], eseguite: [], arrivate: [], attrezzi: ['eco', 'altro'], prima: null };
  const server = createServer(async (req, res) => {
    let testo = ''; for await (const p of req) testo += p;
    const m = testo ? JSON.parse(testo) : null; const sua = req.headers['mcp-session-id'];
    if (req.method === 'DELETE') { stato.chiuse.push(sua); stato.vive.delete(sua); res.writeHead(200).end(); return; }
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    if (m.method === 'tools/call') stato.arrivate.push(m.params.arguments?.testo);
    const conosciuta = !conSessione || m.method === 'initialize' || stato.vive.has(sua);
    if (await stato.prima?.(m, res) === true) return;
    if (!conosciuta) { res.writeHead(404).end('no session'); return; }
    if (m.id === undefined) { res.writeHead(202).end(); return; }
    const testa = {}; let result = {};
    if (m.method === 'initialize') {
      stato.nate += 1;
      if (conSessione) { testa['mcp-session-id'] = `S${stato.nate}`; stato.vive.add(`S${stato.nate}`); }
      result = { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } };
    } else if (m.method === 'tools/list') result = { tools: stato.attrezzi.map((name) => ({ name, inputSchema: { type: 'object' } })) };
    else if (m.method === 'tools/call') { stato.eseguite.push([sua, m.params.name, m.params.arguments?.testo]); result = { content: [{ type: 'text', text: `ok:${m.params.arguments?.testo}` }] }; }
    res.writeHead(200, { ...testa, 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  daPulire.push(() => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }));
  return Object.assign(stato, { url: `http://127.0.0.1:${server.address().port}/mcp` });
}

/** A turn with that server; the trust is the caller's affair here (`serverMcpFidatiFn`), the rest is the real code. */
async function turno(s, { cacheMcp = null, segnaleStop = null, allowlist = ['eco'] } = {}) {
  const fidati = [{ id: 'r', url: s.url, trasporto: 'http', allowlist, hash: 'h' }];
  const t = await preparaToolMcpPerSessione({ cartella: 'C', cartellaTrust: 'T', cacheMcp, segnaleStop }, { serverMcpFidatiFn: async () => ({ fidati }) });
  assert.deepEqual(t.falliti, []);
  const nome = (originale) => t.toolMcp.find((x) => x.nomeOriginale === originale)?.name;
  return { ...t, eco: (testo, quale = 'eco') => t.chiamaToolMcpFn(nome(quale), { testo }).then((e) => e.content[0].text) };
}
const rifiutata404 = (e) => { assert.equal(e?.chiave, 'server.mcp.remote.refused', String(e?.stack)); assert.equal(e.params.status, 404); return true; };

for (const conCache of [false, true]) {
  const dove = conCache ? 'with the cache' : 'without the cache';
  const nuovaCache = () => { if (!conCache) return null; const c = creaCacheMcp(); daPulire.push(() => c.chiudiTutti()); return c; };

  test(`SP-01 (${dove}): the server forgot the session, the call succeeds on a new one and runs once`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const cacheMcp = nuovaCache();
    const t = await turno(s, { cacheMcp });
    assert.equal(await t.eco('a'), 'ok:a');
    s.vive.clear();
    assert.equal(await t.eco('b'), 'ok:b');
    assert.equal(await t.eco('c'), 'ok:c');
    assert.equal(s.nate, 2, 'one reconnection');
    assert.deepEqual(s.eseguite, [['S1', 'eco', 'a'], ['S2', 'eco', 'b'], ['S2', 'eco', 'c']]);
    await t.chiudiTutti();
    if (!conCache) { assert.deepEqual([...s.vive], [], 'the new session closes with the turn'); return; }
    const dopo = await turno(s, { cacheMcp });
    assert.equal(await dopo.eco('d'), 'ok:d'); assert.equal(s.nate, 2, 'the next turn uses the new session');
    await dopo.chiudiTutti();
  });

  test(`SP-02 (${dove}): two calls lose the same session together, one reconnection; a call still running on the old one is not cut`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
    const lenta = cancello(); const lentaArrivata = cancello(); const insieme = cancello(); let perse = 0;
    s.prima = async (m) => {
      const testo = m.params?.arguments?.testo;
      if (testo === 'lenta') { lentaArrivata.apri(); await lenta.aperto; }
      if (testo?.startsWith('p') && perse < 2) { perse += 1; if (perse === 2) insieme.apri(); await insieme.aperto; }
    };
    const inCorso = t.eco('lenta'); await lentaArrivata.aperto;
    s.vive.clear();
    assert.deepEqual(await Promise.all([t.eco('p1'), t.eco('p2')]), ['ok:p1', 'ok:p2']);
    assert.equal(s.nate, 2);
    lenta.apri();
    assert.equal(await inCorso, 'ok:lenta');
    assert.deepEqual(s.eseguite.map(([sua, , testo]) => `${sua}:${testo}`).sort(), ['S1:lenta', 'S2:p1', 'S2:p2']);
    await t.chiudiTutti();
  });

  test(`SP-03 (${dove}): a server that always answers 404 gets the call twice, then the error is told`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
    s.prima = (m, res) => { if (m.method !== 'tools/call') return false; res.writeHead(404).end(); return true; };
    await assert.rejects(t.eco('a'), rifiutata404);
    assert.deepEqual([s.arrivate, s.nate], [['a', 'a'], 2]);
    await t.chiudiTutti();
  });

  test(`SP-04 (${dove}): without a session, or when the 404 is written by the tool, nothing is sent again`, { timeout: 20_000 }, async () => {
    const senza = await serverConSessioni({ conSessione: false }); const t = await turno(senza, { cacheMcp: nuovaCache() });
    senza.prima = (m, res) => { if (m.method !== 'tools/call') return false; res.writeHead(404).end(); return true; };
    await assert.rejects(t.eco('a'), rifiutata404);
    assert.deepEqual([senza.arrivate, senza.nate], [['a'], 1]);
    await t.chiudiTutti();
    /* a tool that ran, and says 404 about its own work: sending it again would run it twice */
    const s = await serverConSessioni(); const u = await turno(s, { cacheMcp: nuovaCache() });
    s.prima = (m, res) => {
      if (m.method !== 'tools/call') return false;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'no page', data: { status: 404 } } })); return true;
    };
    await assert.rejects(u.eco('a'), { code: 'MCP_REMOTE', chiave: 'server.mcp.remote.refused' });
    assert.deepEqual([s.arrivate, s.nate], [['a'], 1]);
    await u.chiudiTutti();
  });

  test(`SP-05 (${dove}): the Stop during the reconnection ends the call; a session that opens after the turn is closed`, { timeout: 20_000 }, async () => {
    for (const come of ['stop', 'fine']) {
      const s = await serverConSessioni(); const stop = new AbortController();
      const t = await turno(s, { cacheMcp: nuovaCache(), segnaleStop: stop.signal });
      const riapre = cancello(); const via = cancello();
      s.vive.clear();
      s.prima = async (m) => { if (m.method === 'initialize') { riapre.apri(); await via.aperto; } };
      const chiamata = t.eco('a'); const attesa = assert.rejects(chiamata, come === 'stop' ? (e) => e === stop.signal.reason : rifiutata404);
      await riapre.aperto;
      if (come === 'stop') stop.abort(); else await t.chiudiTutti();
      if (come === 'stop') await attesa;
      via.apri(); await attesa;
      assert.deepEqual(s.arrivate, ['a'], 'nothing sent again');
      if (come === 'stop') await t.chiudiTutti();
      else { for (let i = 0; i < 1000 && !s.chiuse.includes('S2'); i += 1) await new Promise((ok) => { setTimeout(ok, 10); }); assert.ok(s.chiuse.includes('S2'), 'the late session is closed'); }
    }
  });

  test(`SP-06 (${dove}): after the reconnection the allowlist is the same; a tool that is gone says so`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache(), allowlist: ['eco', 'altro'] });
    assert.deepEqual(t.toolMcp.map((x) => x.nomeOriginale), ['eco', 'altro']);
    s.vive.clear(); s.attrezzi = ['eco', 'nuovo'];
    assert.equal(await t.eco('a'), 'ok:a');
    await assert.rejects(t.eco('b', 'altro'), /not among those connected/);
    await assert.rejects(t.chiamaToolMcpFn('mcp__r__nuovo', {}), /not among those connected/);
    assert.deepEqual(s.eseguite, [['S2', 'eco', 'a']]);
    await t.chiudiTutti();
  });

  test(`SP-07 (${dove}): a 404 with a JSON-RPC error for this very request is its answer: it ran once, and the model reads the error`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
    const errore = { code: -32602, message: 'record not found after write' }; let corpo = null;
    s.prima = (m, res) => {
      if (m.method !== 'tools/call' || !corpo) return false;
      const testo = JSON.stringify(corpo(m)); corpo = null;
      res.writeHead(404, { 'content-type': 'application/json' }).end(testo); return true;
    };
    for (const suo of [(m) => ({ jsonrpc: '2.0', id: m.id, error: errore }), (m) => [{ jsonrpc: '2.0', id: m.id, error: errore }]]) {
      s.arrivate.length = 0; corpo = suo;
      await assert.rejects(t.eco('a'), (e) => { assert.match(e.message, /record not found after write/); assert.equal(e.code, -32602); return true; });
      assert.deepEqual([s.arrivate, s.nate], [['a'], 1], 'sent once, no new session');
    }
    assert.equal(await t.eco('b'), 'ok:b'); assert.equal(s.nate, 1, 'the session is still the first one');
    await t.chiudiTutti();
    /* the id of nobody, or of another request: the session is lost, as the reference servers say it (null in TypeScript, "server-error" in Python) */
    const altri = [() => ({ jsonrpc: '2.0', id: null, error: errore }), () => ({ jsonrpc: '2.0', error: errore }), () => ({ jsonrpc: '2.0', id: 'server-error', error: errore }),
      (m) => ({ id: m.id, message: 'not JSON-RPC' }), () => null];
    for (const altro of altri) {
      const n = await serverConSessioni(); const u = await turno(n, { cacheMcp: nuovaCache() });
      let mandato = false;
      n.prima = (m, res) => { if (m.method !== 'tools/call' || mandato) return false; mandato = true; res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify(altro(m))); return true; };
      assert.equal(await u.eco('a'), 'ok:a', String(altro));
      assert.deepEqual([n.arrivate, n.nate], [['a', 'a'], 2], String(altro));
      await u.chiudiTutti();
    }
  });

  test(`SP-08 (${dove}): three new sessions for one server in one turn, then a clear error; the other server and the next turn have their own three`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const altro = await serverConSessioni(); const cacheMcp = nuovaCache();
    const sempre404 = (m, res) => { if (m.method !== 'tools/call') return false; res.writeHead(404).end(); return true; };
    s.prima = sempre404;
    const fidati = [s, altro].map((x, i) => ({ id: `r${i}`, url: x.url, trasporto: 'http', allowlist: ['eco'], hash: `h${i}` }));
    const apri = () => preparaToolMcpPerSessione({ cartella: 'C', cartellaTrust: 'T', cacheMcp }, { serverMcpFidatiFn: async () => ({ fidati }) });
    const t = await apri(); const chiama = (i, testo) => t.chiamaToolMcpFn(t.toolMcp[i].name, { testo });
    for (let i = 0; i < 3; i += 1) await assert.rejects(chiama(0, 'a'), rifiutata404);
    assert.deepEqual([s.nate, s.arrivate.length], [4, 6]);
    const basta = (e) => { assert.equal(e?.chiave, 'server.mcp.remote.sessionLost', String(e?.stack)); assert.match(e.message, /after 3 new ones/); return true; };
    for (let i = 0; i < 4; i += 1) await assert.rejects(chiama(0, 'b'), basta);
    assert.deepEqual([s.nate, s.arrivate.length], [4, 10], 'no more sessions, each call sent once');
    altro.vive.clear();
    assert.equal((await chiama(1, 'c')).content[0].text, 'ok:c'); assert.equal(altro.nate, 2);
    await t.chiudiTutti();
    s.prima = null; s.vive.clear();
    const dopo = await apri();
    assert.equal((await dopo.chiamaToolMcpFn(dopo.toolMcp[0].name, { testo: 'd' })).content[0].text, 'ok:d');
    await dopo.chiudiTutti();
  });

  test(`SP-09 (${dove}): a 404 with the error of this call ends it at once, whatever else the server put beside it`, { timeout: 20_000 }, async () => {
    const error = { code: -32602, message: 'record not found', data: { riga: 7 }, altro: 1 };
    const evento = (m) => `event: message\r\ndata: ${JSON.stringify(m)}\r\n\r\n`;
    for (const corpo of [(id) => ({ jsonrpc: '2.0', id, error, result: null }), (id) => ({ jsonrpc: '2.0', id, error, extra: true }), (id) => ({ jsonrpc: '2.0', id: String(id), error }),
      (id) => evento({ jsonrpc: '2.0', id, error }), (id) => `: hello\n\ndata: {"jsonrpc":"2.0",\ndata: "id":${id},"error":${JSON.stringify(error)}}\n\n`]) {
      const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
      s.prima = (m, res) => { if (m.method !== 'tools/call') return false; const c = corpo(m.id); res.writeHead(404).end(typeof c === 'string' ? c : JSON.stringify(c)); return true; };
      const orologio = new AbortController();
      const appesa = new Promise((_, no) => { const o = setTimeout(() => no(new Error(`still open: ${corpo}`)), 3_000); orologio.signal.addEventListener('abort', () => clearTimeout(o)); });
      await assert.rejects(Promise.race([t.eco('a'), appesa]), (e) => { assert.match(e.message, /record not found/, String(corpo)); assert.deepEqual([e.code, e.data], [-32602, { riga: 7 }]); return true; });
      orologio.abort();
      assert.deepEqual([s.arrivate, s.nate], [['a'], 1], String(corpo));
      await t.chiudiTutti();
    }
  });

  test(`SP-10 (${dove}): a 404 with any other answer to this call is not a lost session: the tool ran, it is not sent again`, { timeout: 20_000 }, async () => {
    const result = { content: [{ type: 'text', text: 'done' }] };
    for (const corpo of [(id) => ({ jsonrpc: '2.0', id, result }), (id) => ({ jsonrpc: '2.0', id: String(id), result }), (id) => ({ jsonrpc: '2.0', id, result: null }), (id) => [{ jsonrpc: '2.0', method: 'x' }, { jsonrpc: '2.0', id, result }],
      (id) => ({ jsonrpc: '2.0', id, error: 'not found' }), (id) => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`]) {
      const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
      s.prima = (m, res) => { if (m.method !== 'tools/call') return false; const c = corpo(m.id); res.writeHead(404).end(typeof c === 'string' ? c : JSON.stringify(c)); return true; };
      await assert.rejects(t.eco('a'), rifiutata404, String(corpo));
      assert.deepEqual([s.arrivate, s.nate], [['a'], 1], String(corpo));
      await t.chiudiTutti();
    }
  });

  test(`SP-11 (${dove}): a session that expires every five calls never stops the work; three in a row without a finished call still do`, { timeout: 20_000 }, async () => {
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
    for (let i = 0; i < 30; i += 1) { if (i && i % 5 === 0) s.vive.clear(); assert.equal(await t.eco(`${i}`), `ok:${i}`); }
    assert.deepEqual([s.nate, s.eseguite.length], [6, 30]);
    s.prima = (m, res) => { if (m.method !== 'tools/call') return false; res.writeHead(404).end(); return true; };
    for (let i = 0; i < 3; i += 1) await assert.rejects(t.eco('a'), rifiutata404);
    for (let i = 0; i < 3; i += 1) await assert.rejects(t.eco('a'), (e) => e.chiave === 'server.mcp.remote.sessionLost');
    assert.equal(s.nate, 9);
    await t.chiudiTutti();
  });

  test(`SP-12 (${dove}): new sessions that do not open: after three in a row a short wait, said as it is, then one try at a time; the server that is back works`, { timeout: 20_000 }, async (prova) => {
    const vera = performance.now.bind(performance); let avanti = 0; prova.mock.method(performance, 'now', () => vera() + avanti);
    const s = await serverConSessioni(); const t = await turno(s, { cacheMcp: nuovaCache() });
    let tentate = 0;
    const giu = (m, res) => { if (m?.method === 'initialize') tentate += 1; res.writeHead(404).end('404 page not found'); return true; };
    const aspetta = (e) => {
      assert.equal(e?.chiave, 'server.mcp.remote.notReopened', String(e?.stack)); assert.equal(e.params.seconds, 5);
      assert.match(e.message, /did not open a new session/); assert.doesNotMatch(e.message, /new ones/); return true;
    };
    assert.equal(await t.eco('a'), 'ok:a');
    s.prima = giu; s.vive.clear();
    for (let i = 0; i < 3; i += 1) await assert.rejects(t.eco('b'), rifiutata404);
    for (let i = 0; i < 3; i += 1) await assert.rejects(t.eco('b'), aspetta);
    assert.equal(tentate, 3, 'no try during the wait');
    avanti += 5_001;
    await assert.rejects(t.eco('b'), rifiutata404); await assert.rejects(t.eco('b'), aspetta);
    assert.equal(tentate, 4, 'one try, then the wait again');
    s.prima = null; avanti += 5_001;
    assert.equal(await t.eco('c'), 'ok:c'); assert.equal(await t.eco('d'), 'ok:d');
    assert.deepEqual([s.nate, s.eseguite.length], [2, 3]);
    /* back to normal: the tries that failed before do not count any more */
    s.prima = giu; s.vive.clear();
    await assert.rejects(t.eco('e'), rifiutata404); await assert.rejects(t.eco('e'), rifiutata404);
    assert.equal(tentate, 6);
    await t.chiudiTutti();
  });
}
