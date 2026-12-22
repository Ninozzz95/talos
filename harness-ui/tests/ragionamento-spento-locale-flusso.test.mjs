/*
 * Lista 0.2.9, «ragionamento spento» (18/12/2026): sui motori locali compatibili OpenAI, col ragionamento chiesto SPENTO, il
 * ragionamento finiva DENTRO la risposta visibile (`<think>…</think>` in `delta.content`, anche spezzato fra due pezzi).
 * Un finto server compatibile OpenAI su 127.0.0.1 (rete esterna bloccata: ogni altro indirizzo è un errore) prova tre casi:
 *   (a) `<think>…</think>` dentro content; (b) `reasoning_content` separato; (c) `<think>` aperto in un pezzo e chiuso in un altro.
 * Con il ragionamento ACCESO il flusso resta byte per byte quello del server.
 * Fonti: llama.cpp `tools/server/README.md` (POST /v1/chat/completions: `chat_template_kwargs {"enable_thinking": false}`,
 * `reasoning_effort: "none"`); Ollama `docs/api/openai-compatibility.mdx` (`reasoning_effort: "none"` ⇒ think false).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { creaFetchMultiProvider } from '../src/runtime-owner-adapter.mjs';

const pezzo = (delta, finish_reason = null) => ({ id: 'c1', object: 'chat.completion.chunk', model: 'm', choices: [{ index: 0, delta, finish_reason }] });
const CASI = {
  a: [pezzo({ role: 'assistant', content: '<think>Devo contare le mele.</think>' }), pezzo({ content: 'Le mele sono 3.' }), pezzo({}, 'stop')],
  b: [pezzo({ role: 'assistant', reasoning_content: 'Devo contare le mele.' }), pezzo({ content: 'Le mele sono 3.' }), pezzo({}, 'stop')],
  c: [pezzo({ role: 'assistant', content: '<thi' }), pezzo({ content: 'nk>Devo contare ' }), pezzo({ content: 'le mele.</th' }), pezzo({ content: 'ink>\n\nLe mele ' }), pezzo({ content: 'sono 3.' }), pezzo({}, 'stop')],
};

const richieste = [];
let casoInCorso = 'a';
const server = createServer((req, res) => {
  let corpo = '';
  req.on('data', (d) => { corpo += d; });
  req.on('end', () => {
    richieste.push({ url: req.url, corpo: JSON.parse(corpo) });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const p of CASI[casoInCorso]) res.write(`data: ${JSON.stringify(p)}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

const reteChiusa = async (url, opzioni) => {
  if (!String(url).startsWith(base)) throw new Error(`rete esterna bloccata: ${url}`);
  return fetch(url, opzioni);
};

const trasporto = creaFetchMultiProvider(reteChiusa, {
  dipendenze: {
    leggiChiave: () => null,
    leggiRuntime: (fonte) => ({ endpoint: fonte === 'ollama' || fonte === 'lmstudio' ? `${base}/v1` : null }),
    localePronto: () => true,
    chiamaLocale: async (percorso, opzioni) => fetch(`${base}${percorso}`, opzioni),
    avviaLocale: async () => {},
  },
});

async function chiedi(caso, model, ragionamento) {
  casoInCorso = caso;
  const risposta = await trasporto('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: true, messages: [{ role: 'user', content: 'quante mele?' }], ...ragionamento }),
  });
  assert.equal(risposta.status, 200);
  const grezzo = await risposta.text();
  let testo = '';
  let pensiero = '';
  for (const riga of grezzo.split('\n')) {
    if (!riga.startsWith('data: ') || riga === 'data: [DONE]') continue;
    const delta = JSON.parse(riga.slice(6)).choices?.[0]?.delta ?? {};
    testo += delta.content ?? '';
    pensiero += delta.reasoning_content ?? delta.reasoning ?? '';
  }
  return { testo, pensiero, grezzo, richiesta: richieste.at(-1).corpo };
}

const SPENTO = { reasoning: { effort: 'none' } };

for (const model of ['local:LFM2.5-24B', 'ollama:qwen3', 'lmstudio:qwen3']) {
  test(`RS-01 ${model}, ragionamento spento: (a) <think> in content non arriva nella risposta visibile`, async () => {
    const { testo, pensiero } = await chiedi('a', model, SPENTO);
    assert.equal(testo.includes('think'), false, testo);
    assert.equal(testo.includes('Devo contare'), false, testo);
    assert.equal(testo, 'Le mele sono 3.');
    assert.equal(pensiero, 'Devo contare le mele.', 'il ragionamento va al canale del pensiero');
  });

  test(`RS-02 ${model}, ragionamento spento: (b) reasoning_content separato resta fuori dal testo`, async () => {
    const { testo } = await chiedi('b', model, SPENTO);
    assert.equal(testo, 'Le mele sono 3.');
  });

  test(`RS-03 ${model}, ragionamento spento: (c) <think> aperto in un pezzo e chiuso in un altro`, async () => {
    const { testo, pensiero } = await chiedi('c', model, SPENTO);
    assert.equal(testo.includes('<'), false, testo);
    assert.equal(testo.includes('Devo contare'), false, testo);
    assert.equal(testo.trim(), 'Le mele sono 3.');
    assert.equal(pensiero, 'Devo contare le mele.');
  });

  test(`RS-04 ${model}, ragionamento ACCESO: il flusso resta quello del server, <think> compreso`, async () => {
    const { testo } = await chiedi('a', model, { reasoning: { effort: 'high' } });
    assert.equal(testo, '<think>Devo contare le mele.</think>Le mele sono 3.');
  });
}

test('RS-05 la richiesta di «niente ragionamento» coi campi documentati, solo dove sono supportati', async () => {
  const locale = (await chiedi('b', 'local:LFM2.5-24B', SPENTO)).richiesta;
  assert.equal(locale.thinking_budget_tokens, 0);
  assert.deepEqual(locale.chat_template_kwargs, { enable_thinking: false }, 'llama.cpp README: chat_template_kwargs');
  assert.equal(locale.reasoning_effort, 'none', 'llama.cpp README: reasoning_effort none');
  const ollama = (await chiedi('b', 'ollama:qwen3', SPENTO)).richiesta;
  assert.equal(ollama.reasoning_effort ?? ollama.reasoning?.effort, 'none', 'Ollama: reasoning_effort none ⇒ think false');
  assert.equal(Object.hasOwn(ollama, 'thinking_budget_tokens'), false);
  assert.equal(Object.hasOwn(ollama, 'chat_template_kwargs'), false);
  const acceso = (await chiedi('b', 'local:LFM2.5-24B', { reasoning: { effort: 'high' } })).richiesta;
  assert.equal(Object.hasOwn(acceso, 'chat_template_kwargs'), false);
  assert.equal(Object.hasOwn(acceso, 'thinking_budget_tokens'), false);
});

test('RS-07 sul motore `local`, un budget 0 senza «none» è ragionamento spento: (c) fuori dal testo; un budget positivo lascia il flusso com\'è', async () => {
  const spento = await chiedi('c', 'local:LFM2.5-24B', { thinking_budget_tokens: 0 });
  assert.equal(spento.testo.trim(), 'Le mele sono 3.');
  const limitato = await chiedi('a', 'local:LFM2.5-24B', { thinking_budget_tokens: 256 });
  assert.equal(limitato.testo, '<think>Devo contare le mele.</think>Le mele sono 3.');
});

test('RS-06 un chat_template_kwargs già scelto dal chiamante resta, e il suo enable_thinking non si sovrascrive', async () => {
  const r = (await chiedi('b', 'local:x', { ...SPENTO, chat_template_kwargs: { enable_thinking: true, altro: 1 } })).richiesta;
  assert.deepEqual(r.chat_template_kwargs, { enable_thinking: true, altro: 1 });
});
