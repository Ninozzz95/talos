/**
 * The real engine as a process of its own, with a fake provider on this machine: `node nucleoVero.mjs <harness-ui>`.
 * Every address the engine asks for goes to the fake provider; it writes `{porta}` when it is ready and one line per request it gets.
 */
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const sorgente = (file) => import(pathToFileURL(path.join(process.argv[2], 'src', file)).href);
const { createHttpApp } = await sorgente('http-app.mjs');
const { createProviderCredentialStore } = await sorgente('provider-credential-store.mjs');
const { creaTurniChat } = await sorgente('turni-chat.mjs');

const dillo = (riga) => process.stdout.write(`${JSON.stringify(riga)}\n`);
const ascolta = (server) => new Promise((fatto) => { server.listen(0, '127.0.0.1', () => fatto(server.address().port)); });
const delta = (value, finish = null) => ({ id: 'x', choices: [{ index: 0, delta: value, finish_reason: finish }] });
const sse = (...pezzi) => pezzi.map((p) => `data: ${typeof p === 'string' ? p : JSON.stringify(p)}\n\n`).join('');

/** Two rounds of tools and the end, as a provider with Anthropic's Messages API streams them: signed thinking, text, one call. */
function comeAnthropic(corpo) {
  const evento = (type, dati) => `event: ${type}\ndata: ${JSON.stringify({ type, ...dati })}\n\n`;
  const giro = corpo.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((b) => b.type === 'tool_result').length;
  const blocchi = [
    [{ type: 'thinking', thinking: '', signature: '' }, { type: 'thinking_delta', thinking: `Penso ${giro}.` }, { type: 'signature_delta', signature: `firma-${giro}` }],
    [{ type: 'text', text: '' }, { type: 'text_delta', text: `Giro ${giro}.` }],
    ...(giro < 2 ? [[{ type: 'tool_use', id: `toolu_${giro}`, name: 'notes_find', input: {} }, { type: 'input_json_delta', partial_json: '{"q":"x"}' }]] : []),
  ];
  return [
    evento('message_start', { message: { id: `msg_${giro}`, type: 'message', role: 'assistant', model: corpo.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 7, output_tokens: 1 } } }),
    ...blocchi.flatMap(([content_block, ...pezzi], index) => [
      evento('content_block_start', { index, content_block }), ...pezzi.map((delta) => evento('content_block_delta', { index, delta })), evento('content_block_stop', { index }),
    ]),
    evento('message_delta', { delta: { stop_reason: giro < 2 ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }),
    evento('message_stop', {}),
  ].join('');
}

const fornitore = createServer((req, res) => {
  let testo = '';
  req.on('data', (pezzo) => { testo += pezzo; });
  req.on('end', () => {
    const corpo = JSON.parse(testo || '{}');
    dillo({ richiesta: { indirizzo: req.url, autorizzazione: req.headers.authorization ?? null, corpo } });
    const ultimo = corpo.messages?.at(-1);
    if (ultimo?.content === 'senza credito') {
      res.writeHead(402, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Insufficient balance' } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (req.url.endsWith('/messages')) { res.end(comeAnthropic(corpo)); return; }
    if (ultimo?.content === 'aspetta') {
      res.write(sse(delta({ role: 'assistant', content: 'inizio' })));
      res.on('close', () => { if (!res.writableFinished) dillo({ chiusa: true }); });
      return;
    }
    if (ultimo?.role === 'tool') {
      res.end(sse(delta({ role: 'assistant', content: `Visto: ${ultimo.content}` }), delta({}, 'stop'), { choices: [], usage: { prompt_tokens: 9, completion_tokens: 4 } }, '[DONE]'));
      return;
    }
    res.end(sse(
      delta({ role: 'assistant', content: 'Guardo.' }),
      delta({ tool_calls: [{ index: 0, id: 'abc123def', type: 'function', function: { name: 'notes_find', arguments: '{"q":' } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: '"x"}' } }] }),
      delta({}, 'tool_calls'), { choices: [], usage: { prompt_tokens: 7, completion_tokens: 5 } }, '[DONE]',
    ));
  });
});
const base = `http://127.0.0.1:${await ascolta(fornitore)}`;

// a keychain in memory: the one of this computer is never touched
const segreti = new Map();
const keyring = {
  get: (servizio, conto) => segreti.get(`${servizio}:${conto}`) ?? null,
  set: (servizio, conto, valore) => { segreti.set(`${servizio}:${conto}`, valore); },
  remove: (servizio, conto) => { segreti.delete(`${servizio}:${conto}`); },
};
const store = createProviderCredentialStore({ env: {}, keyring });
const turniChat = creaTurniChat({
  providerStore: store,
  dipendenze: { leggiChiave: (fonte) => store.getKey(fonte), leggiRuntime: (fonte) => store.getRuntime(fonte) },
  fetchFn: (url, opzioni) => fetch(`${base}${new URL(String(url)).pathname}`, opzioni),
});
const porta = await ascolta(createServer(createHttpApp({ token: process.argv[3], staticHandler: async () => null, providerStore: store, turniChat })));
dillo({ porta });
