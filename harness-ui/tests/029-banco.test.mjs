import test from 'node:test';
import assert from 'node:assert/strict';
import * as regole from '../scripts/banco-regole.mjs';
import { creaTraduttore, FORMATI } from '../src/attrezzi-emulati.mjs';

const originale = 'export function cartellaScratch() {\n  return "è";\n}\ncartellaScratch();\ncartellaScratchAttesa();';
const giusto = originale.replace(/\bcartellaScratch\b/gu, 'scratchFolder');
const corsa = ricopia => ({ tutteOk: true, ricopia, motoreUsato: 'oggi', avvioS: 1, primoSegnoFreddo: { primoSegnoMs: 100 } });
const veloce = { rinomina: true, genN: 1200 };
const braccio = corse => regole.verdettoBraccio({ braccio: 'm|nuovo', corse, ripetizioni: 3 });

test('029-B1 equal failures, missing proof, cap hits and one bad extra run block promotion', () => {
  const tre = Array(3).fill(corsa(veloce));
  assert.equal(braccio(tre).passa, true);
  assert.equal(regole.regolaNonPeggiore(tre, tre).esito, 'passa');
  for (const male of [{ rinomina: false }, undefined, { ...veloce, genN: 4000 }, { ...veloce, finishReason: 'length' }, { ...veloce, tagliata: true }]) {
    const fallite = Array(3).fill(corsa(male));
    assert.equal(braccio(fallite).riuscite, 0);
    assert.notEqual(regole.regolaNonPeggiore(fallite, fallite).esito, 'passa');
    assert.equal(braccio([...tre, corsa(male)]).passa, false);
    assert.notEqual(regole.regolaNonPeggiore(tre, [...tre, { ...corsa(male), tutteOk: false }]).esito, 'passa');
    assert.equal(braccio([...tre, { ...corsa(male), sottoPressione: true }]).passa, true);
  }
});

test('029-B7 a failed extra run on the baseline alone blocks a clean candidate', () => {
  const good = Array(3).fill(corsa(veloce));
  const failed = { ...corsa({ ...veloce, rinomina: false }), tutteOk: false };
  assert.equal(regole.regolaNonPeggiore([...good, failed], good).esito, 'non passa');
  assert.equal(regole.regolaNonPeggiore([...good, { ...failed, sottoPressione: true }], good).esito, 'passa');
});

test('029-B2 only a complete rename of the given source below the cap earns credit', () => {
  assert.equal(regole.rinominaRiuscita(giusto.replaceAll('\n', '\r\n'), originale), true);
  for (const testo of ['scratchFolder', giusto.slice(0, -4), giusto + 'x', originale, giusto.replace('è', 'e')])
    assert.equal(regole.rinominaRiuscita(testo, originale), false);
  assert.equal(regole.rinominaRiuscita(giusto, originale, { genN: 4000 }), false);
  assert.equal(regole.rinominaRiuscita(giusto, originale, { finishReason: 'length' }), false);
  assert.equal(regole.rinominaRiuscita(giusto, originale, { finishReason: 'max_tokens' }), false);
});

const call = (name, args) => ({ id: 'a', type: 'function', function: { name, arguments: JSON.stringify(args) } });
test('029-B3 validate the actual city, file path, content and cardinality', () => {
  const ok = (name, args, calls = [call(name, args)]) => !!regole.argomentiDelCompito(calls, name, originale);
  assert.ok(ok('get_time', { city: 'Roma' }));
  assert.ok(ok('get_time', { city: 'Rome' }));
  for (const args of [{ city: 'Romeo' }, { city: ['Rome'] }, { city: 'Paris', note: 'Rome' }, {}, null]) assert.ok(!ok('get_time', args));
  assert.ok(!ok('get_time', null, [call('get_time', { city: 'Rome' }), call('read_file', {})]));
  const path = 'src/scratch.mjs';
  assert.ok(ok('read_file', { path }));
  assert.ok(!ok('read_file', { path: 'else' }));
  assert.ok(ok('write_file', { path, content: giusto }));
  assert.ok(!ok('write_file', { path, content: 'scratchFolder' }));
  assert.ok(!ok('write_file', { path: 'else', content: giusto }));
  assert.ok(!ok('write_file', null, [call('read_file', { path, content: giusto })]));
});

test('029-B5 a capped task cannot pass the emulation verdict even with a stale success bit', () => {
  const rows = ['legge', 'chiama', 'non-chiama'].flatMap(compito => Array.from({ length: 3 }, () =>
    ({ caso: 'emulata', compito, riuscito: true, promptDopo: 100, pezzoNuovo: 90 })));
  assert.equal(regole.regolaEmulati(rows).esito, 'passa');
  rows[0].tagliata = true;
  assert.equal(regole.regolaEmulati(rows).esito, 'non passa');
});

test('029-B6 the real emulator sends a name and incremental arguments, followed by terminal usage', async () => {
  const { leggiPassoBanco } = await import('../scripts/banco-chiamate.mjs');
  const t = creaTraduttore({ formato: FORMATI.etichette, modello: 'fixture', nuovoId: () => 'id' });
  const args = { path: 'src/scratch.mjs', content: giusto };
  const text = '<tool_call>' + JSON.stringify({ name: 'write_file', arguments: args }) + '</tool_call>';
  const chunks = [...text].flatMap(ch => t.spingi(ch)).concat(t.fine({ tokens_evaluated: 70, tokens_predicted: 90, stop_type: 'eos' }));
  assert.ok(chunks.filter(c => c.choices[0].delta.tool_calls).length > 2);
  const data = chunks.map(c => 'data: ' + JSON.stringify(c) + '\n\n').join('') + 'data: [DONE]\n\n';
  const result = await leggiPassoBanco(() => new Response(data, { headers: { 'Content-Type': 'text/event-stream' } }));
  assert.deepEqual(regole.argomentiDelCompito([result.chiamata], 'write_file', originale), args);
  assert.equal(result.usage.completion_tokens, 90);
});

test('029-B4 emulation and native benchmark reconstruct UTF-8 fragments and reject partial, extra and capped calls', async () => {
  const { leggiPassoBanco } = await import('../scripts/banco-chiamate.mjs');
  const args = JSON.stringify({ path: 'src/scratch.mjs', content: giusto });
  const pieces = [{ index: 0, id: 'a', type: 'function', function: { name: 'write_', arguments: '' } },
    { index: 0, function: { name: 'file', arguments: args.slice(0, 9) } }, { index: 0, function: { arguments: args.slice(9) } }];
  async function read(parts, finish_reason = 'tool_calls', predicted_n = 80) {
    const packets = parts.map(c => ({ choices: [{ delta: { tool_calls: [c] } }] }));
    packets.push({ choices: [{ delta: {}, finish_reason }], timings: { prompt_n: 25, prompt_ms: 10, predicted_n }, usage: { prompt_tokens: 51, completion_tokens: predicted_n } });
    const data = Buffer.from(packets.map(p => 'data: ' + JSON.stringify(p) + '\n\n').join('') + 'data: [DONE]\n\n');
    const i = data.indexOf('è') + 1;
    return leggiPassoBanco(async () => new Response(new ReadableStream({ start(c) {
      c.enqueue(data.subarray(0, i)); c.enqueue(data.subarray(i)); c.close();
    } }), { headers: { 'Content-Type': 'text/event-stream' } }));
  }
  const esito = await read(pieces);
  assert.deepEqual(esito.chiamata, call('write_file', JSON.parse(args)));
  assert.equal(esito.timings.prompt_n, 25);
  assert.equal(esito.usage.prompt_tokens, 51);
  assert.ok(esito.primoMs >= 0);
  for (const bad of [await read(pieces.slice(0, 2)), await read(pieces, 'length'), await read(pieces, 'tool_calls', 4000),
    await read([...pieces, { index: 0, function: { arguments: false } }]),
    await read([...pieces, { ...call('get_time', { city: 'Roma' }), index: 1 }])]) {
    assert.equal(bad.chiamata, null);
    assert.equal(bad.valido, false);
  }
});
