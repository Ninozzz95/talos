/*
 * Row 58 (judgement of 11/12/2026, point 5): when the COMPUTER has no memory left for the model (Windows commit limit, a CPU buffer the
 * engine could not allocate), the card says so. Before, «failed to load model» fell into «the engine did not start in time, try again»:
 * the wrong remedy, trying again with the same memory fails the same way.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { impostaLingua } from '../../src/components/lingua.js';
import { spiegaErrore } from '../../src/components/errori.js';
import { TESTI } from '../../src/i18n/testi/index.js';

const SEGNI = [
  'llama-server exited after 4 s: llama_model_load: error loading model: MapViewOfFile failed: The paging file is too small for this operation to complete. | llama_load_model_from_file: failed to load model',
  'llama-server si è chiuso dopo 4 s: MapViewOfFile failed: Il file di paging è troppo piccolo per completare l\'operazione. | failed to load model',
  'llama-server exited after 9 s: ggml_backend_cpu_buffer_type_alloc_buffer: failed to allocate buffer of size 17179869184 | llama_init_from_model: failed to load model',
  'llama-server exited after 2 s: llama_model_load: error loading model: unable to allocate CPU buffer | failed to load model',
  'llama-server exited after 2 s: terminate called after throwing an instance of \'std::bad_alloc\'',
];

test('R58-5 the computer memory full has its own card, not «not ready, try again», in both languages', () => {
  for (const lingua of ['it', 'en']) {
    impostaLingua(lingua);
    for (const testo of SEGNI) {
      const carta = spiegaErrore(testo, 'RUNTIME_PROCESS_FAILED');
      assert.equal(carta.id, 'memoria-computer-piena', `${lingua}: ${testo}`);
      assert.equal(carta.cosa, TESTI[lingua]['errori.turno.memoriaComputerPiena.cosa']);
      assert.ok(!carta.rimedi.includes(TESTI[lingua]['errori.turno.runtimeNonPronto.rimedio1']), 'no «try again» as the first remedy');
      assert.doesNotMatch(carta.cosa, /scheda grafica|graphics card/u, 'it is not the graphics card');
    }
  }
  impostaLingua('it');
  assert.equal(spiegaErrore('llama-server did not become ready within 36 s (12.0 GB model)').id, 'runtime-non-pronto', 'a slow start stays a slow start');
  assert.notEqual(spiegaErrore('llama-server: failed to load model', 'RUNTIME_PROCESS_FAILED').id, 'memoria-computer-piena', 'a model that does not load for another reason is not «memory full»');
  assert.equal(spiegaErrore('The model (16.7 GB) does not fit in the graphics card memory.', 'RUNTIME_OUT_OF_MEMORY').id, 'modello-non-entra', 'the graphics card keeps its card');
});
