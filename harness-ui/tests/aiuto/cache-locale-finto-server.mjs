/*
 * VELOCITA V1, quick win 6 (owner riga 309, 18/12/2026): the local engine reuses the KV cache of the previous turn?
 * A fake llama-server on 127.0.0.1 (no real model, no download, external network refused) records every body the adapter
 * sends. Two turns of session A, two of session B, alternated (A1 B1 A2 B2), plus one turn to Ollama and LM Studio.
 * It counts: (a) `cache_prompt` and `id_slot` in the body; (b) the slot of each session; (c) the bytes of prefix that stay
 * equal between one turn and the next of the same session (the body as sent, and `tools`+`messages` alone).
 * Run: node benchmarks/velocita/cache-locale-finto-server.mjs   (prints one JSON line)
 * 21/12/2026, export 0.2.9: it lives in tests/aiuto because tests/cache-prompt-locale-029.test.mjs imports it and benchmarks/
 * does not go public; benchmarks/velocita/cache-locale-finto-server.mjs re-exports it, so the bench command is unchanged.
 */
import { createServer } from 'node:http';
import { creaFetchMultiProvider } from '../../src/runtime-owner-adapter.mjs';

const richieste = [];
const server = createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    richieste.push({ url: req.url, grezzo: corpo, corpo: JSON.parse(corpo) });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta: { role: 'assistant', content: 'ok' }, finish_reason: null }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const reteChiusa = async (url, opzioni) => {
  if (!String(url).startsWith(base)) throw new Error(`external network refused: ${url}`);
  return fetch(url, opzioni);
};
const dipendenze = {
  leggiChiave: () => null,
  leggiRuntime: (fonte) => ({ endpoint: fonte === 'ollama' || fonte === 'lmstudio' ? `${base}/v1` : null }),
  localePronto: () => true,
  chiamaLocale: async (percorso, opzioni) => fetch(`${base}${percorso}`, opzioni),
  avviaLocale: async () => {},
};
const ATTREZZI = [{ type: 'function', function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } }];
const SISTEMA = { role: 'system', content: 'You are TALOS. Work in the project folder.' };

export async function giro(sessione, model, messages, extra = {}) {
  const trasporto = creaFetchMultiProvider(reteChiusa, { dipendenze, sessioneDelGiro: sessione, chiaveDiSessione: sessione });
  const risposta = await trasporto('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: true, tools: ATTREZZI, messages, ...extra }),
  });
  await risposta.text();
  return richieste.at(-1);
}

export const chiudi = () => server.close();
export const prefissoComune = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };
export const parte = (r) => JSON.stringify({ tools: r.corpo.tools, messages: r.corpo.messages });

export async function misura() {
  const storia = { A: [SISTEMA, { role: 'user', content: 'list the files' }], B: [SISTEMA, { role: 'user', content: 'what time is it' }] };
  const A1 = await giro('sess-A', 'local:LFM2.5-24B', storia.A);
  const B1 = await giro('sess-B', 'local:LFM2.5-24B', storia.B);
  const A2 = await giro('sess-A', 'local:LFM2.5-24B', [...storia.A, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'now read README.md' }]);
  const B2 = await giro('sess-B', 'local:LFM2.5-24B', [...storia.B, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'and the date' }]);
  const O = await giro('sess-A', 'ollama:qwen3', storia.A);
  const L = await giro('sess-A', 'lmstudio:qwen3', storia.A);
  const campo = (r, k) => (Object.hasOwn(r.corpo, k) ? r.corpo[k] : '(absent)');
  return {
    local: { A1: { cache_prompt: campo(A1, 'cache_prompt'), id_slot: campo(A1, 'id_slot') }, B1: { cache_prompt: campo(B1, 'cache_prompt'), id_slot: campo(B1, 'id_slot') },
      A2: { cache_prompt: campo(A2, 'cache_prompt'), id_slot: campo(A2, 'id_slot') }, B2: { cache_prompt: campo(B2, 'cache_prompt'), id_slot: campo(B2, 'id_slot') } },
    ollama: { cache_prompt: campo(O, 'cache_prompt'), id_slot: campo(O, 'id_slot') },
    lmstudio: { cache_prompt: campo(L, 'cache_prompt'), id_slot: campo(L, 'id_slot') },
    prefisso: {
      A: { corpo: `${prefissoComune(A1.grezzo, A2.grezzo)}/${A1.grezzo.length}`, toolsMessages: `${prefissoComune(parte(A1), parte(A2))}/${parte(A1).length}` },
      B: { corpo: `${prefissoComune(B1.grezzo, B2.grezzo)}/${B1.grezzo.length}`, toolsMessages: `${prefissoComune(parte(B1), parte(B2))}/${parte(B1).length}` },
    },
    // the first turn's messages minus the closing `]}`: the whole of it must survive as a prefix of the second turn
    prefissoAtteso: { A: parte(A1).length - 2, B: parte(B1).length - 2 },
    richieste: richieste.map((r) => r.url),
  };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('cache-locale-finto-server.mjs')) {
  try { console.log(JSON.stringify(await misura())); } finally { server.close(); }
}
