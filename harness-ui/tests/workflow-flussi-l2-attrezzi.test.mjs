/*
 * G1 flussi, lotto L2, pezzo (b) — i due attrezzi `workflow_run` e `workflow_guide` nel NUCLEO vero (`talosLavora`), con una rete
 * finta che registra i corpi spediti (stesso schema di `local-page-nucleo.test.mjs`).
 * Contratto (AVVISO L2, riga 35): solo al root e solo con l'ospite (`onFlussoFn`); la guida solo insieme a `workflow_run`; in fondo agli
 * attrezzi estesi, così gli attrezzi che vengono prima non cambiano posto (prefisso della cache stabile); in Piano il lancio si
 * rifiuta con la forma di `rifiutoDellaModalitaPiano`, mentre la guida risponde.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

import { ATTREZZI_ESTESI_OPENAI, ATTREZZI_PIANO_FISSI, rifiutoDellaModalitaPiano, talosLavora } from '../src/kernel/talosHarness.mjs';
import { FLUSSI_PER_IL_NUCLEO } from '../src/workflow/flussi-per-il-nucleo.mjs';

const TASK = { consegna: 'scrivi un programma che lancia tre agenti in parallelo' };
const CONCLUSO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const chiama = (nome, argomenti, id = 'call_1') => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } }] });
const FLUSSI = ['workflow_run', 'workflow_guide'];
const PROGRAMMA = "export const meta = { name: 'tre', description: 'tre letture', maxAgents: 3 }\nawait parallel([() => agent('a'), () => agent('b'), () => agent('c')])";

function cartella(t) {
  const radice = mkdtempSync(join(tmpdir(), 'talos-fl2b-'));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}
function rete(...risposte) {
  const chiamate = [];
  return {
    chiamate,
    fetch: async (_url, opzioni) => {
      const i = chiamate.length;
      chiamate.push({ corpo: JSON.parse(opzioni.body) });
      const corpo = { choices: [{ message: risposte[Math.min(i, risposte.length - 1)] }], usage: { prompt_tokens: 10, completion_tokens: 5 } };
      return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) };
    },
  };
}
const nomiAttrezzi = (corpo) => (corpo.tools ?? []).map((a) => a.function?.name ?? a.name);
const esitoDelTool = (r) => r.chiamate[1].corpo.messages.find((m) => m.role === 'tool')?.content ?? '';
const giro = async (t, opzioni, ...risposte) => {
  const r = rete(...(risposte.length ? risposte : [CONCLUSO]));
  await talosLavora({ cartella: cartella(t), task: TASK, modello: 'm', chiave: 'k', fetchDiRete: r.fetch, ...opzioni });
  return r;
};
const ospite = (visti, risposta) => async (richiesta) => { visti.push(richiesta); return risposta; };

test('FL2-B-01 — al root con l\'ospite i due si offrono in fondo, e gli attrezzi che vengono prima restano dove erano', async (t) => {
  const altri = ['workflow_status', 'workflow_output', 'local_model'];
  const comuni = { onWorkflowFn: async () => 'ok', flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false, messaggio: 'no' }) };
  const senza = nomiAttrezzi((await giro(t, { ...comuni, strumentiEstesi: altri })).chiamate[0].corpo);
  const con = nomiAttrezzi((await giro(t, { ...comuni, strumentiEstesi: [...FLUSSI, ...altri] })).chiamate[0].corpo);
  const i = con.indexOf('workflow_run');
  assert.ok(i > 0, `workflow_run offered: ${con.join(',')}`);
  assert.equal(con[i + 1], 'workflow_guide', 'the guide comes right after workflow_run');
  assert.deepEqual(con.slice(0, i), senza.slice(0, i), 'the tools before the two do not move');
  assert.deepEqual(con.filter((n) => !FLUSSI.includes(n)), senza, 'nothing else changes');
  /* in fondo agli attrezzi estesi: dopo ogni altro esteso offerto */
  const estesi = new Set(ATTREZZI_ESTESI_OPENAI.map((a) => a.function.name));
  assert.ok(con.slice(i + 2).every((n) => !estesi.has(n)), `no built-in extended tool after the two: ${con.slice(i + 2).join(',')}`);
});

test('FL2-B-02 — AL CONTRARIO: alla figlia no, senza ospite no, la guida da sola no', async (t) => {
  const conOspite = { flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false, messaggio: 'no' }) };
  const casi = [
    [{ ...conOspite, strumentiEstesi: FLUSSI, agentRole: 'child' }, 'child'],
    [{ strumentiEstesi: FLUSSI }, 'no host'],
    [{ ...conOspite, strumentiEstesi: ['workflow_guide'] }, 'guide without run'],
  ];
  for (const [opzioni, caso] of casi) {
    const nomi = nomiAttrezzi((await giro(t, opzioni)).chiamate[0].corpo);
    for (const n of FLUSSI) assert.equal(nomi.includes(n), false, `${caso}: ${n}`);
  }
});

test('FL2-B-03 — lo schema d\'ingresso è già quello finale', () => {
  const run = ATTREZZI_ESTESI_OPENAI.find((a) => a.function.name === 'workflow_run')?.function;
  const guida = ATTREZZI_ESTESI_OPENAI.find((a) => a.function.name === 'workflow_guide')?.function;
  assert.ok(run && guida, 'both defined in ATTREZZI_ESTESI_OPENAI');
  assert.deepEqual(Object.keys(run.parameters.properties), ['programma', 'argomenti', 'nome']);
  assert.deepEqual(run.parameters.required, ['programma']);
  assert.equal(run.parameters.additionalProperties, false);
  assert.equal(run.parameters.properties.programma.type, 'string');
  assert.equal(run.parameters.properties.nome.type, 'string');
  assert.deepEqual(guida.parameters.properties.argomento.enum, ['api', 'esempi', 'limiti']);
  assert.equal((guida.parameters.required ?? []).length, 0);
  /* posto fisso: gli ultimi due della lista, il lancio prima della guida */
  assert.deepEqual(ATTREZZI_ESTESI_OPENAI.slice(-2).map((a) => a.function.name), FLUSSI);
  for (const n of FLUSSI) assert.ok(ATTREZZI_PIANO_FISSI.includes(n), `${n} reaches the Plan dispatcher`);
});

test('FL2-B-04 — in Piano il lancio si rifiuta con la forma comune e l\'ospite non è chiamato; la guida risponde', async (t) => {
  const visti = [];
  const r = await giro(t, { modalitaOperativa: 'piano', strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite(visti, { ok: true, testo: 'no' }) },
    chiama('workflow_run', { programma: PROGRAMMA }), CONCLUSO);
  const nomi = nomiAttrezzi(r.chiamate[0].corpo);
  for (const n of FLUSSI) assert.ok(nomi.includes(n), `${n} offered in Plan`);
  const motivo = rifiutoDellaModalitaPiano({ tipo: 'workflow_run' }, 'piano').motivo;
  assert.equal(esitoDelTool(r), `REFUSED. ${motivo} Nothing was started.`);
  assert.equal(visti.length, 0);

  const g = await giro(t, { modalitaOperativa: 'piano', strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false }) },
    chiama('workflow_guide', {}), CONCLUSO);
  const guida = esitoDelTool(g);
  for (const pezzo of ['maxAgents', 'agent(', 'parallel(', 'schema', 'modalita']) assert.ok(guida.includes(pezzo), `guide mentions ${pezzo}`);
});

test('FL2-B-05 — fuori dal Piano il lancio va all\'ospite (anteprima); un suo rifiuto arriva col motivo; una carta per ora si rifiuta', async (t) => {
  const visti = [];
  const r = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite(visti, { ok: false, messaggio: 'maxAgents is missing.' }) },
    chiama('workflow_run', { programma: PROGRAMMA, argomenti: { n: 3 }, nome: 'tre' }), CONCLUSO);
  assert.equal(visti.length, 1);
  assert.deepEqual({ fase: visti[0].fase, programma: visti[0].programma, argomenti: visti[0].argomenti, nome: visti[0].nome },
    { fase: 'anteprima', programma: PROGRAMMA, argomenti: { n: 3 }, nome: 'tre' });
  assert.equal(esitoDelTool(r), 'REFUSED. maxAgents is missing.');

  const c = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: true, carta: { titolo: 'x' }, azione: {} }) },
    chiama('workflow_run', { programma: PROGRAMMA }), CONCLUSO);
  assert.match(esitoDelTool(c), /^REFUSED\. workflow_run is not available yet/u);

  const v = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false }) }, chiama('workflow_run', {}), CONCLUSO);
  assert.match(esitoDelTool(v), /^INVALID\./u, 'a missing program never reaches the host');
});

test('FL2-B-06 — la guida per argomento: «limiti» dice i tetti, senza argomento tutte e tre le parti', async (t) => {
  const g = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false }) }, chiama('workflow_guide', { argomento: 'limiti' }), CONCLUSO);
  const limiti = esitoDelTool(g);
  assert.ok(limiti.includes('200'), 'the maxAgents ceiling');
  assert.ok(!limiti.includes('parallel('), 'only the asked part');
  const tutto = esitoDelTool(await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false }) }, chiama('workflow_guide', {}), CONCLUSO));
  assert.ok(tutto.length > limiti.length && tutto.includes('parallel(') && tutto.includes('200'));
});

test('FL2-B-07 — un hook pre_tool_call che dice no ferma il lancio (mutante) e l\'ospite non è chiamato; la guida (sola lettura) passa', async (t) => {
  const visti = [];
  const eventi = [];
  const hookFn = async (evento) => { eventi.push(evento); return evento.tipo === 'pre_tool_call' ? { consentito: false, motivo: 'blocked by policy.' } : undefined; };
  const r = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite(visti, { ok: false, messaggio: 'host reached' }), hookFn },
    chiama('workflow_run', { programma: PROGRAMMA }), CONCLUSO);
  assert.ok(eventi.some((e) => e.tipo === 'pre_tool_call' && e.azione === 'workflow_run'), 'the hook sees the launch');
  assert.equal(esitoDelTool(r), 'REFUSED. blocked by policy. Nothing was done.');
  assert.equal(visti.length, 0, 'a hook refusal never reaches the host');

  const g = await giro(t, { strumentiEstesi: FLUSSI, flussiFn: FLUSSI_PER_IL_NUCLEO, onFlussoFn: ospite([], { ok: false }), hookFn }, chiama('workflow_guide', {}), CONCLUSO);
  assert.ok(esitoDelTool(g).includes('parallel('), 'the read-only guide is not blocked by the hook');
});
