/**
 * Un finto Anthropic Messages su 127.0.0.1, con una cache dei prompt finta (riga 309, preriscaldo, 18/12/2026).
 * Il primo pezzo arriva dopo `senzaCacheMs` se il prefisso (fino al primo `cache_control`) e nuovo, dopo `conCacheMs` se e gia in cache.
 * `max_tokens: 0` risponde come il vero (content vuoto, stop_reason "max_tokens", usage pieno) e scrive il prefisso in cache.
 * Mai rete esterna: ascolta solo sul giro locale.
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

function prefissoDelFinto(corpo) {
  const segno = (p) => Boolean(p && typeof p === 'object' && p.cache_control);
  const testa = [corpo.model, corpo.tools ?? null, corpo.system ?? null];
  if ((corpo.tools ?? []).some(segno) || (Array.isArray(corpo.system) && corpo.system.some(segno))) return JSON.stringify(testa);
  const messaggi = corpo.messages ?? [];
  for (let i = 0; i < messaggi.length; i += 1) {
    const c = messaggi[i]?.content;
    const k = Array.isArray(c) ? c.findIndex(segno) : -1;
    if (k >= 0) return JSON.stringify([...testa, messaggi.slice(0, i), c.slice(0, k + 1)]);
  }
  return null;
}

export async function avviaFintoAnthropic({ senzaCacheMs = 1500, conCacheMs = 500, ttlMs = 300_000, ora = Date.now } = {}) {
  const corpi = [];
  const cache = new Map();
  const server = createServer((req, res) => {
    const pezzi = [];
    req.on('data', (p) => pezzi.push(p));
    req.on('end', () => {
      const grezzo = Buffer.concat(pezzi).toString('utf8');
      let corpo = {};
      try { corpo = JSON.parse(grezzo); } catch { /* resta vuoto */ }
      corpi.push({ grezzo, corpo, intestazioni: req.headers });
      const prefisso = prefissoDelFinto(corpo);
      const chiave = prefisso ? createHash('sha256').update(prefisso).digest('hex') : null;
      const adesso = ora();
      const colpo = chiave !== null && adesso - (cache.get(chiave) ?? -Infinity) < ttlMs;
      const lunghezza = prefisso ? Math.ceil(prefisso.length / 4) : 0;
      if (chiave) cache.set(chiave, adesso);
      const usage = { input_tokens: 7, output_tokens: corpo.max_tokens === 0 ? 0 : 1,
        cache_creation_input_tokens: colpo ? 0 : lunghezza, cache_read_input_tokens: colpo ? lunghezza : 0 };
      if (corpo.max_tokens === 0) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'msg_warm', type: 'message', role: 'assistant', model: corpo.model, content: [], stop_reason: 'max_tokens', usage }));
        return;
      }
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const ev = (tipo, dati) => res.write(`event: ${tipo}\ndata: ${JSON.stringify(dati)}\n\n`);
        ev('message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: corpo.model, content: [], stop_reason: null, usage } });
        ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
        ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'ok' } });
        ev('content_block_stop', { type: 'content_block_stop', index: 0 });
        ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } });
        ev('message_stop', { type: 'message_stop' });
        res.end();
      }, colpo ? conCacheMs : senzaCacheMs);
    });
  });
  await new Promise((fatto) => server.listen(0, '127.0.0.1', fatto));
  const { port } = server.address();
  return { baseURL: `http://127.0.0.1:${port}/v1`, corpi, chiudi: () => new Promise((fatto) => { server.closeAllConnections?.(); server.close(() => fatto()); }) };
}
