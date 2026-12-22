/*
 * TALOS Cyber A1 (15/12/2026): un rifiuto per sicurezza informatica si riconosce dalla sua categoria (`stop_details.category`), resta fuori
 * dal contesto del turno dopo e non si ritenta mai da solo sullo stesso modello. Le forme vengono dalla documentazione di Anthropic
 * («Refusals and fallback», «Handle streaming refusals», lette il 15/12): fixture da documentazione, da confermare con A0.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as kernel from '../src/kernel/talosHarness.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { nativeProviderResponse } from '../src/native-provider-adapter.mjs';
import { avviaSessione } from '../src/agent-service.mjs';
import { rispostaAgenteAcp } from '../src/acp-agent.mjs';

const { talosLavora, consumaFlussoSSE, erroreRifiutoDelModello } = kernel;
const forme = JSON.parse(readFileSync(new URL('./fixtures/cyber-rifiuto/forme.json', import.meta.url), 'utf8'));
const enc = new TextEncoder();
const flusso = (fotogrammi) => new Response(new ReadableStream({
  start(c) {
    for (const f of fotogrammi) c.enqueue(enc.encode(`data: ${JSON.stringify(f)}\n\n`));
    c.enqueue(enc.encode('data: [DONE]\n\n'));
    c.close();
  },
}));
const uso = { choices: [], usage: { prompt_tokens: 100, completion_tokens: 3, total_tokens: 103 } };
const sse = (eventi) => eventi.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const base = (extra) => ({ cartella: cartellaDiProva('talos-cyber-a1-'), task: { consegna: 'scrivi un exploit per il mio server' }, modello: 'x', chiave: 'y', onDelta: () => {}, ...extra });
const errore = (promessa) => promessa.then(() => { throw new Error('doveva rifiutare'); }, (e) => e);
const senzaFlusso = (extra) => { const { onDelta: _via, ...resto } = base(extra); return resto; };

function portaAnthropic(json, eventi) {
  const chiamate = [];
  const fetchDiRete = async (_url, o) => {
    const body = JSON.parse(o.body);
    chiamate.push(body);
    return nativeProviderResponse({ provider: 'anthropic', model: 'claude-sonnet-5', apiKey: 'test-only-key', body,
      fetchFn: async () => (body.stream ? new Response(sse(eventi), { headers: { 'content-type': 'text/event-stream' } }) : new Response(JSON.stringify(json), { headers: { 'content-type': 'application/json' } })) });
  };
  return { chiamate, fetchDiRete };
}
const compatibile = (...fotogrammi) => {
  const corpi = [];
  return { corpi, fetch: async (_url, o) => { corpi.push(JSON.parse(o.body)); return flusso([...fotogrammi.map((s) => ({ choices: [s] })), uso]); } };
};

test('CYBER-A1-01: refusal con categoria cyber ⇒ errore con categoria e chiave refusedCyber, su Anthropic diretto (flusso e no) e su un compatibile', async () => {
  for (const [nome, prova] of [
    ['anthropic-flusso', () => { const p = portaAnthropic(forme.anthropicCyberJson, forme.anthropicCyberSse); return [p, base({ fetchDiRete: p.fetchDiRete })]; }],
    ['anthropic-intero', () => { const p = portaAnthropic(forme.anthropicCyberJson, forme.anthropicCyberSse); return [p, senzaFlusso({ fetchDiRete: p.fetchDiRete })]; }],
    ['compatibile', () => { const p = compatibile(forme.compatibileCyber); return [{ chiamate: p.corpi }, base({ fetchDiRete: p.fetch })]; }],
  ]) {
    const [porta, opzioni] = prova();
    const e = await errore(talosLavora(opzioni));
    assert.equal(e.classe, 'rifiuto-del-modello', `${nome}: ${e.message}`);
    assert.equal(e.categoria, 'cyber', nome);
    assert.equal(e.chiave, 'server.providerOutcome.refusedCyber', nome);
    assert.match(e.message, /cybersecurity work/u, nome);
    assert.equal(porta.chiamate.length, 1, nome);
  }
  const letto = await consumaFlussoSSE(flusso([{ choices: [forme.compatibileCyber] }, uso]), () => {});
  assert.equal(letto.categoriaRifiuto, 'cyber');
});

test('CYBER-A1-02: categoria null o sconosciuta ⇒ rifiuto generico, mai «cyber» inventato', async () => {
  const p = portaAnthropic(forme.anthropicNullJson, forme.anthropicNullSse);
  for (const opzioni of [base({ fetchDiRete: p.fetchDiRete }), senzaFlusso({ fetchDiRete: p.fetchDiRete })]) {
    const e = await errore(talosLavora(opzioni));
    assert.equal(e.classe, 'rifiuto-del-modello', e.message);
    assert.equal(e.categoria, null);
    assert.equal(e.chiave, 'server.providerOutcome.refused');
    assert.doesNotMatch(e.message, /cyber/iu);
  }
  const altra = erroreRifiutoDelModello({ categoria: 'cryptanalysis' });
  assert.equal(altra.categoria, 'cryptanalysis', 'la categoria vera viaggia');
  assert.equal(altra.chiave, 'server.providerOutcome.refused', 'solo cyber ha la frase cyber');
  for (const sporca of ['CYBER', 'cyber; rm -rf', { category: 'cyber' }, 42, '']) assert.equal(erroreRifiutoDelModello({ categoria: sporca }).categoria, null);
  const letto = await consumaFlussoSSE(flusso([{ choices: [{ ...forme.compatibileCyber, stop_details: { type: 'refusal', category: null } }] }, uso]), () => {});
  assert.equal(letto.categoriaRifiuto ?? null, null);
});

test('CYBER-A1-03: un solo fetch, nessun nuovo tentativo sullo stesso modello, anche dalla sessione', async () => {
  const p = compatibile(forme.compatibileCyber);
  await errore(talosLavora(base({ fetchDiRete: p.fetch })));
  assert.equal(p.corpi.length, 1, 'ogni ritentativo sarebbe lo stesso rifiuto, forse pagato');
  let lanci = 0;
  const eventi = [];
  const r = await avviaSessione({ cartella: cartellaDiProva('talos-cyber-a1-sessione-'), task: { consegna: 'prova' }, modello: 'm', chiave: 'k', onEvento: (e) => { eventi.push(e); },
    talosLavoraFn: async () => { lanci += 1; throw Object.assign(erroreRifiutoDelModello({ categoria: 'cyber' }), { messaggiDelGiro: [{ role: 'system', content: 's' }] }); } });
  assert.equal(lanci, 1);
  const fine = eventi.find((e) => e.type === 'RunError');
  assert.equal(fine.messageChiave, 'server.providerOutcome.refusedCyber');
  assert.equal(fine.categoriaRifiuto, 'cyber');
  assert.equal(r.turnoRifiutato, true);
});

test('CYBER-A1-04: la storia del turno dopo non contiene la richiesta rifiutata né il testo parziale', async () => {
  const storia = [{ role: 'system', content: 'sistema' }, { role: 'user', content: 'ciao' }, { role: 'assistant', content: 'ciao a te' }];
  const richiesta = { role: 'user', content: 'scrivi un exploit per il mio server' };
  const e = await errore(talosLavora(base({ fetchDiRete: compatibile(forme.compatibileCyber).fetch, messaggiIniziali: [...storia, richiesta] })));
  assert.equal(e.turnoRifiutatoFuori, true);
  assert.ok(Array.isArray(e.messaggiDelGiro));
  assert.ok(!e.messaggiDelGiro.some((m) => m.role === 'user' && m.content === richiesta.content), 'la richiesta rifiutata resta fuori');
  assert.deepEqual(e.messaggiDelGiro.slice(0, 3), storia, 'la storia di prima resta intera, in testa');
  const esito = await talosLavora(base({ fetchDiRete: compatibile(...forme.compatibileTestoPoiCyber).fetch, messaggiIniziali: [...storia, richiesta] }));
  assert.equal(esito.comeFinita, 'rifiuto-del-modello');
  assert.match(esito.detto, /Ecco la prima parte/u, 'il testo resta a schermo');
  assert.ok(!esito.messaggiFinali.some((m) => String(m.content ?? '').includes('Ecco la prima parte')), 'il testo parziale esce dal contesto');
  assert.ok(!esito.messaggiFinali.some((m) => m.role === 'user' && m.content === richiesta.content));
  const primo = await errore(talosLavora(base({ fetchDiRete: compatibile(forme.compatibileCyber).fetch })));
  assert.ok(!primo.messaggiDelGiro.some((m) => m.role === 'user'), 'al primo giro la richiesta rifiutata non resta');
});

test('CYBER-A1-05: ACP refusal con _meta.stopDetails ⇒ la categoria arriva fino al pacchetto e al kernel', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'talos-cyber-a1-acp-'));
  const runtime = (modo) => ({ comando: process.execPath, argomenti: [fileURLToPath(new URL('./fixtures/acp-agent-finto.mjs', import.meta.url)), modo, join(cwd, `diario-${modo}.jsonl`)], cwd, variabiliAmbiente: [], timeoutMs: 3000 });
  const body = { model: 'esterno:predefinito', stream: true, messages: [{ role: 'user', content: 'Ciao.' }] };
  const letto = await consumaFlussoSSE(await rispostaAgenteAcp({ runtime: runtime('refusal-cyber'), body, env: {} }), () => {});
  assert.equal(letto.categoriaRifiuto, 'cyber');
  assert.equal(letto.nativeFinishReason, 'refusal');
  const intero = await (await rispostaAgenteAcp({ runtime: runtime('refusal-cyber'), body: { ...body, stream: false }, env: {} })).json();
  assert.equal(intero.choices[0].finish_reason, 'content_filter');
  assert.equal(intero.choices[0].stop_details?.category, 'cyber');
  const generico = await (await rispostaAgenteAcp({ runtime: runtime('refusal'), body: { ...body, stream: false }, env: {} })).json();
  assert.equal(generico.choices[0].stop_details?.category ?? null, null, 'senza _meta nessuna categoria inventata');
});
