/*
 * Riga 289 (giudice v3082, v3084, 02/12/2026): la pagina ufficiale delle deprecazioni di OpenAI
 *   (developers.openai.com/api/docs/deprecations, «Upcoming deprecations», avviso del Jun 11, 2026, riletta il 02/12/2026) dice:
 *   «Dec 11, 2026 | gpt-5, gpt-5-2025-08-07 | Deprecated | gpt-6.2-sol»,
 *   «Dec 11, 2026 | gpt-5-pro, gpt-5-pro-2025-10-06 | Deprecated | gpt-6.2-sol (reasoning.mode: pro) in the Responses API»,
 *   «Dec 11, 2026 | o3, o3-2025-04-16 | Deprecated | gpt-6.2-sol»,
 *   «Dec 11, 2026 | o3-pro, o3-pro-2025-06-10 | Deprecated | gpt-6.2-sol (reasoning.mode: pro) in the Responses API»,
 *   e «Fine-tuned versions of the models listed above follow the same shutdown schedule as their underlying base models».
 *   Un `ft:<base>:<org>:<suffisso>:<id>` segue la sua base, come Hermes legge il contratto di un fine-tune dalla base
 *   (`agent/model_metadata.py:391-393`). Nessuna chiave, nessuna rete.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { modelloSulFilo, sostituisciRitirato } from '../src/modelli-ritirati.mjs';
import { separaFonteModello, risolviDestinazioneModello } from '../src/model-destination.mjs';

const PRO = { modoRagionamento: 'pro' };

test('R289-01 o3 e la sua data fissa vanno a gpt-6.2-sol, senza modo pro', () => {
  assert.deepEqual(separaFonteModello('openai:o3'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai:o3-2025-04-16'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai/o3'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' });
});

test('R289-02 o3-pro e la sua data fissa vanno a gpt-6.2-sol in modo pro (OpenRouter senza modo)', () => {
  assert.deepEqual(separaFonteModello('openai:o3-pro'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO });
  assert.deepEqual(separaFonteModello('openai:o3-pro-2025-06-10'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO });
  assert.deepEqual(separaFonteModello('openrouter:openai/o3-pro'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' });
});

test('R289-03 gpt-5 e la sua data fissa vanno a gpt-6.2-sol (non più gpt-6.1-sol)', () => {
  assert.deepEqual(separaFonteModello('openai:gpt-5'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai:gpt-5-2025-08-07'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai/gpt-5'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' });
});

test('R289-04 gpt-5-pro e la sua data fissa vanno a gpt-6.2-sol in modo pro', () => {
  assert.deepEqual(separaFonteModello('openai:gpt-5-pro'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO });
  assert.deepEqual(separaFonteModello('openai:gpt-5-pro-2025-10-06'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO });
  assert.deepEqual(separaFonteModello('openai/gpt-5-pro'), { fonte: 'openrouter', modelloRemoto: 'openai/gpt-6.2-sol' });
});

test('R289-05 un fine-tune segue la sua base: ft di o3 a gpt-6.2-sol, ft di o3-pro in modo pro, ft di gpt-5-mini a terra', () => {
  assert.deepEqual(separaFonteModello('openai:ft:o3-2025-04-16:acme::abc123'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai:ft:o3:acme:sales:abc123'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol' });
  assert.deepEqual(separaFonteModello('openai:ft:o3-pro:acme::abc123'), { fonte: 'openai', modelloRemoto: 'gpt-6.2-sol', ...PRO });
  assert.deepEqual(separaFonteModello('openai:ft:gpt-5-mini-2025-08-07:acme::abc123'), { fonte: 'openai', modelloRemoto: 'gpt-6.1-terra' });
  assert.deepEqual(separaFonteModello('openai:ft:gpt-5-nano:acme::abc123'), { fonte: 'openai', modelloRemoto: 'gpt-6-luna' });
});

test('R289-06 al contrario: base viva, maiuscole, forma storta e altri fornitori restano come sono', () => {
  for (const id of ['ft:gpt-4o-mini:acme::abc1', 'ft:gpt-6.1-terra:acme::abc1', 'FT:o3:acme::abc1', 'ft:O3:acme::abc1', 'ft:o3', 'ft::o3:acme',
    'ft:o3-mini:acme::abc1', 'xft:o3:acme::abc1', 'O3', 'o3-mini', 'o4-mini']) {
    assert.deepEqual(sostituisciRitirato('openai', id), { fonte: 'openai', modelloRemoto: id }, id);
  }
  for (const id of ['o3', 'ft:o3:acme::abc1', 'ft:openai/o3:acme::abc1', 'gpt-5']) assert.deepEqual(sostituisciRitirato('openrouter', id), { fonte: 'openrouter', modelloRemoto: id }, id);
  assert.deepEqual(sostituisciRitirato('deepseek', 'ft:o3:acme::abc1'), { fonte: 'deepseek', modelloRemoto: 'ft:o3:acme::abc1' });
  assert.deepEqual(sostituisciRitirato('openai', 'gpt-5-mini'), { fonte: 'openai', modelloRemoto: 'gpt-6.1-terra' }, 'riga già giusta');
  assert.deepEqual(sostituisciRitirato('openai', 'gpt-5-nano'), { fonte: 'openai', modelloRemoto: 'gpt-6-luna' }, 'riga già giusta');
});

test('R289-07 l etichetta e la strada vera dicono lo stesso modello del filo', () => {
  assert.equal(modelloSulFilo('openai:o3'), 'openai:gpt-6.2-sol');
  assert.equal(modelloSulFilo('openai:ft:o3:acme::abc123'), 'openai:gpt-6.2-sol');
  assert.equal(modelloSulFilo('openai/o3-pro'), 'openai/gpt-6.2-sol');
  for (const id of ['openai:o3', 'openai:o3-pro', 'openai:ft:o3-pro:acme::x', 'openai/o3', 'openai:gpt-5-pro']) {
    assert.deepEqual(separaFonteModello(modelloSulFilo(id)).modelloRemoto, separaFonteModello(id).modelloRemoto, id);
  }
  const dipendenze = { leggiChiave: () => 'test-only-key', leggiRuntime: () => ({ endpoint: 'http://127.0.0.1:9/v1' }) };
  const pro = risolviDestinazioneModello('openai:ft:o3-pro:acme::abc123', dipendenze);
  assert.deepEqual([pro.modelloRemoto, pro.native, pro.modoRagionamento], ['gpt-6.2-sol', true, 'pro']);
  const o3 = risolviDestinazioneModello('openai:o3', dipendenze);
  assert.deepEqual([o3.modelloRemoto, Object.hasOwn(o3, 'modoRagionamento')], ['gpt-6.2-sol', false]);
});
