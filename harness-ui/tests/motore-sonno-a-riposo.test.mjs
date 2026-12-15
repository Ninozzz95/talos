/*
 * F8 L1 (riga 107, Atomic punto 4): the model leaves the memory after 15 idle minutes on the DEFAULT engine too, not only in router mode
 * (`llama-router-supervisor.mjs`, `sleep-idle-seconds` in each section). Hermes unloads after `IDLE_UNLOAD_S = 15 * 60`
 * (`hermes_cli/local_runtime/supervisor.py:156`). llama.cpp offers `--sleep-idle-seconds` (`common/arg.cpp:3893-3899`); /health and
 * /props neither wake the engine nor reset its timer (`tools/server/README.md:2619-2623`), so TALOS' own checks keep it asleep.
 * A binary without the option would die with «unknown argument»: it is passed only when this binary's --help lists it, the same rule
 * as the n-gram speculation (`supportaSpeculativaNgram`). Off by default until the live measure (TALOS_MOTORE_SONNO=1 switches it on).
 *   SO-01 the pure check on the help text
 *   SO-02 switched on and offered: `--sleep-idle-seconds 900` reaches the engine, and the log says so
 *   SO-03 switched on and NOT offered: not passed, the log says the binary does not offer it
 *   SO-04 off by default: not passed, no log line; TALOS_MOTORE_SONNO=1 switches it on
 *   SO-05 the router's per-model arguments never carry it (each router section already has its own)
 *   SO-06 the card fingerprint of the snapshots does not change with it (the sleep does not change how the cache is laid out)
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { createLlamaServerSupervisor as creaVero, SONNO_A_RIPOSO_S, supportaSonnoARiposo } from '../src/llama-server-supervisor.mjs';
import { conChiaveNelSupervisore } from './aiuto/motore-con-chiave.mjs';

const createLlamaServerSupervisor = conChiaveNelSupervisore(creaVero);
const AIUTO_CON = '--spec-type [none|ngram-cache|ngram-mod]\n--sleep-idle-seconds SECONDS        number of seconds of idleness after which the server will sleep (default: -1; -1 = disabled)\n';
const AIUTO_SENZA = '--spec-type [none|ngram-cache|ngram-mod]\n--threads N\n';

function banco(t, { aiuto = AIUTO_CON, sonnoARiposoSecondi, env } = {}) {
  if (env !== undefined) {
    const prima = process.env.TALOS_MOTORE_SONNO;
    if (env === null) delete process.env.TALOS_MOTORE_SONNO; else process.env.TALOS_MOTORE_SONNO = env;
    t.after(() => { if (prima === undefined) delete process.env.TALOS_MOTORE_SONNO; else process.env.TALOS_MOTORE_SONNO = prima; });
  }
  const argomenti = []; const log = []; const sonde = [];
  const spawnImpl = (_b, a) => {
    const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    c.kill = () => { setImmediate(() => c.emit('close', 0)); return true; };
    argomenti.push(a);
    return c;
  };
  const fetchImpl = async () => ({ status: 200, ok: true });
  const sondaBinario = (_e, a) => { sonde.push(a); return a.includes('--help') ? aiuto : '-c 16384 -ngl -1'; };
  const supervisor = createLlamaServerSupervisor({
    binaryPath: 'C:\\talos\\llama-vulkan\\llama-server.exe', motore: { variante: 'vulkan', dispositivi: [] },
    spawnImpl, fetchImpl, portAllocator: async () => 4991, pollIntervalMs: 1, gpuLayers: 99, sondaBinario, attesaChiusuraMs: 50,
    registro: () => {}, ...(sonnoARiposoSecondi === undefined ? {} : { sonnoARiposoSecondi }),
  });
  supervisor.subscribeLogs(({ text }) => log.push(text));
  t.after(() => supervisor.stop());
  const valore = (a) => (a.includes('--sleep-idle-seconds') ? a[a.indexOf('--sleep-idle-seconds') + 1] : null);
  return { supervisor, argomenti, log, sonde, valore };
}

test('SO-01 the help text decides: only a binary that lists --sleep-idle-seconds is offered the sleep', () => {
  assert.equal(SONNO_A_RIPOSO_S, 15 * 60);
  assert.equal(supportaSonnoARiposo(AIUTO_CON), true);
  assert.equal(supportaSonnoARiposo(AIUTO_SENZA), false);
  assert.equal(supportaSonnoARiposo('--sleep-idle-secondsX'), false, 'another option with the same start');
  for (const no of ['', null, undefined, 7]) assert.equal(supportaSonnoARiposo(no), false);
});

test('SO-02 switched on and offered: --sleep-idle-seconds 900 reaches the engine and the log says it', async (t) => {
  const b = banco(t, { sonnoARiposoSecondi: SONNO_A_RIPOSO_S });
  await b.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.equal(b.valore(b.argomenti[0]), '900', b.argomenti[0].join(' '));
  assert.ok(b.log.some((r) => r.includes('[talos] idle sleep: after 900 s')), b.log.join(''));
});

test('SO-03 switched on and NOT offered: nothing passed (an older binary would die), the log says so', async (t) => {
  const b = banco(t, { aiuto: AIUTO_SENZA, sonnoARiposoSecondi: SONNO_A_RIPOSO_S });
  await b.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.equal(b.valore(b.argomenti[0]), null);
  assert.ok(b.log.some((r) => r.includes('[talos] idle sleep: not offered by this binary')), b.log.join(''));
});

test('SO-04 off by default: nothing passed and no log line', async (t) => {
  const b = banco(t, { env: null });
  await b.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.equal(b.valore(b.argomenti[0]), null);
  assert.equal(b.log.some((r) => r.includes('[talos] idle sleep')), false);
});

test('SO-04b TALOS_MOTORE_SONNO=1 switches it on with 900 s', async (t) => {
  const b = banco(t, { env: '1' });
  await b.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.equal(b.valore(b.argomenti[0]), '900');
});

test('SO-05 the router road never gets it from here: its sections carry their own sleep-idle-seconds', async (t) => {
  const b = banco(t, { sonnoARiposoSecondi: SONNO_A_RIPOSO_S });
  const scelte = await b.supervisor.sceltePerIlRouter({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.equal(scelte.argomenti.includes('--sleep-idle-seconds'), false, scelte.argomenti.join(' '));
});

test('SO-06 the snapshot fingerprint of the card is the same with and without the sleep', async (t) => {
  const con = banco(t, { sonnoARiposoSecondi: SONNO_A_RIPOSO_S });
  const senza = banco(t, { sonnoARiposoSecondi: 0 });
  await con.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  await senza.supervisor.start({ modelPath: 'C:\\models\\m.gguf', contextLength: 16_384 });
  assert.notDeepEqual(con.argomenti[0], senza.argomenti[0], 'premise: the two engines differ by the sleep');
  assert.equal(con.supervisor.status().firmaScheda, senza.supervisor.status().firmaScheda);
});
