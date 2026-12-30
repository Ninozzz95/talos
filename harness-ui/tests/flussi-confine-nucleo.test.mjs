/*
 * KERNEL-BOUNDARY, 0.2.10 (20/12/2026): the kernel takes the flows' pieces from its host (`flussiFn`), next to `onFlussoFn`.
 * The consent must fail closed: with the object missing, incomplete or answering something odd, the kernel refuses or asks.
 * It never starts a program. The real kernel (`talosLavora`) with a fake network; the host records what it is asked.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { talosLavora } from '../src/kernel/talosHarness.mjs';
import { FLUSSI_PER_IL_NUCLEO } from '../src/workflow/flussi-per-il-nucleo.mjs';

const CON_TEMPO = { timeout: 120_000 };
const PROGRAMMA = "export const meta = { name: 'uno', description: 'una lettura', maxAgents: 1 }\nawait agent('a')";
const CONCLUSO = { role: 'assistant', content: 'fatto', tool_calls: [] };
const PEZZI = ['provaASecco', 'chiaveSempreFlusso', 'sempreCopreFlusso', 'flussoInAccessoPieno', 'cartaAccessoPieno', 'notaAccessoPieno'];
const senza = (pezzo) => Object.fromEntries(Object.entries(FLUSSI_PER_IL_NUCLEO).filter(([k]) => k !== pezzo));

async function lancia(t, { flussiFn, livello = 'accesso-pieno', risposta = false, programma = PROGRAMMA, nome = 'workflow_run' } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-fl-confine-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const corpi = [], carte = [], richieste = [];
  const chiama = { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: nome, arguments: JSON.stringify(nome === 'workflow_run' ? { programma } : {}) } }] };
  await talosLavora({
    cartella, task: { consegna: 'lancia il programma' }, modello: 'm', chiave: 'k', strumentiEstesi: ['workflow_run', 'workflow_guide'],
    livelloAccesso: livello, ...(flussiFn === undefined ? {} : { flussiFn }),
    chiediApprovazioneFn: async (azione) => { carte.push(azione); return risposta; },
    onFlussoFn: async (richiesta) => { richieste.push(richiesta); return richiesta.fase === 'anteprima' ? { ok: true, avvio: true } : { ok: true, runId: 'run-1' }; },
    fetchDiRete: async (_url, opzioni) => {
      corpi.push(JSON.parse(opzioni.body));
      const corpo = { choices: [{ message: corpi.length === 1 ? chiama : CONCLUSO }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
      return { ok: true, status: 200, json: async () => corpo, text: async () => JSON.stringify(corpo) };
    },
  });
  return { carte, anteprime: richieste.filter((r) => r.fase === 'anteprima'), avvii: richieste.filter((r) => r.fase === 'avvio'),
    offerti: (corpi[0].tools ?? []).map((a) => a.function?.name ?? a.name), esito: corpi[1]?.messages.find((m) => m.role === 'tool')?.content ?? '' };
}

test('CONFINE-FLUSSI-01: the object missing or incomplete: nothing is offered and nothing starts, also in Full access', CON_TEMPO, async (t) => {
  const casi = [['absent', undefined], ['null', null], ['empty', {}], ['a function', () => true],
    ...PEZZI.flatMap((p) => [[`without ${p}`, senza(p)], [`${p}: true`, { ...FLUSSI_PER_IL_NUCLEO, [p]: true }], [`${p}: ''`, { ...FLUSSI_PER_IL_NUCLEO, [p]: '' }]])];
  for (const [caso, flussiFn] of casi) {
    const r = await lancia(t, { flussiFn, risposta: true });
    assert.equal(r.avvii.length, 0, `${caso}: a program started`);
    assert.equal(r.anteprime.length, 0, `${caso}: the host was called`);
    assert.equal(r.offerti.some((n) => n.startsWith('workflow_')), false, `${caso}: offered`);
    assert.match(r.esito, /^REFUSED\./u, caso);
  }
  const guida = await lancia(t, { nome: 'workflow_guide' });
  assert.match(guida.esito, /^REFUSED\./u, 'the guide goes with the start');
});

test('CONFINE-FLUSSI-02: an odd answer of a piece is never a yes: one card, and a no starts nothing', CON_TEMPO, async (t) => {
  const strani = [];
  for (const v of ['yes', 1, {}, Promise.resolve(true)]) strani.push({ sempreCopreFlusso: () => v });
  for (const v of [undefined, null, true, 'accesso-pieno', { pieno: 'yes' }, { pieno: 1 }, Promise.resolve({ pieno: true }), { coperto: true }]) strani.push({ flussoInAccessoPieno: () => v });
  for (const [i, strano] of strani.entries()) {
    const r = await lancia(t, { livello: 'su-richiesta', flussiFn: { ...FLUSSI_PER_IL_NUCLEO, ...strano } });
    assert.equal(r.avvii.length, 0, `${i} ${Object.keys(strano)}`);
    assert.equal(r.carte.length, 1, `${i} ${Object.keys(strano)}: the card came`);
  }
  for (const pezzo of PEZZI.slice(0, 4)) { // a piece that throws
    const r = await lancia(t, { livello: 'su-richiesta', risposta: true, flussiFn: { ...FLUSSI_PER_IL_NUCLEO, [pezzo]: () => { throw new Error('broken'); } } });
    assert.equal(r.avvii.length, 0, `${pezzo} throws: a program started`);
  }
});

test('CONFINE-FLUSSI-03: with the whole object the consent is the one of before', CON_TEMPO, async (t) => {
  const flussiFn = FLUSSI_PER_IL_NUCLEO;
  const pieno = await lancia(t, { flussiFn });
  assert.deepEqual([pieno.carte.length, pieno.avvii.length, pieno.avvii[0]?.carta], [0, 1, 'accesso-pieno']);
  assert.ok(pieno.offerti.includes('workflow_run') && pieno.offerti.includes('workflow_guide'));
  const no = await lancia(t, { flussiFn, livello: 'su-richiesta' });
  assert.deepEqual([no.carte.length, no.avvii.length], [1, 0]);
  const si = await lancia(t, { flussiFn, livello: 'su-richiesta', risposta: true });
  assert.deepEqual([si.carte.length, si.avvii.length, si.avvii[0]?.carta], [1, 1, 'persona']);
});

test('CONFINE-FLUSSI-04: the host gives the functions of the flows themselves, frozen, and nothing else', CON_TEMPO, async () => {
  assert.deepEqual(Object.keys(FLUSSI_PER_IL_NUCLEO), PEZZI);
  assert.ok(Object.isFrozen(FLUSSI_PER_IL_NUCLEO));
  const diretti = { ...await import('../src/workflow/flussi-sempre.mjs'), ...await import('../src/workflow/flussi-accesso-pieno.mjs') };
  for (const p of ['chiaveSempreFlusso', 'sempreCopreFlusso', 'flussoInAccessoPieno']) assert.equal(FLUSSI_PER_IL_NUCLEO[p], diretti[p], p);
});
