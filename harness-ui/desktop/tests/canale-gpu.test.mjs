/*
 * Galaxy V2, lotto 8: il guscio dice alla pagina se Chromium compone con la GPU o in software (`app.getGPUFeatureStatus().gpu_compositing`).
 * Solo lettura, solo quel campo, nessuna rete: lo stesso canale degli aggiornamenti (copione fisso con dati JSON, mai testo interpolato).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { EVENTO_GPU, copioneGpu, statoGpuPerLaPagina } from '../canale-gpu.mjs';

test('CANALE-GPU-01: passa solo gpu_compositing, e solo se è una parola di Chromium; il resto dello stato resta nel guscio', () => {
  assert.deepEqual(statoGpuPerLaPagina({ gpu_compositing: 'enabled', webgl: 'enabled', video_decode: 'enabled', '2d_canvas': 'enabled' }), { gpu_compositing: 'enabled' });
  assert.deepEqual(statoGpuPerLaPagina({ gpu_compositing: 'disabled_software' }), { gpu_compositing: 'disabled_software' });
  for (const v of [undefined, null, 7, '', 'Enabled', 'enabled; alert(1)', '</script>', 'a'.repeat(41), { x: 1 }]) assert.deepEqual(statoGpuPerLaPagina({ gpu_compositing: v }), {}, String(v));
  for (const v of [null, undefined, 'enabled', 3]) assert.deepEqual(statoGpuPerLaPagina(v), {}, String(v));
});

test('CANALE-GPU-02: il copione posa lo stato in window.__talosGpu e lancia talos:gpu', () => {
  const eventi = []; const finestra = { dispatchEvent: (e) => eventi.push(e) };
  vm.runInNewContext(copioneGpu(statoGpuPerLaPagina({ gpu_compositing: 'unavailable_software' })), { window: finestra, CustomEvent: class { constructor(tipo, { detail }) { this.type = tipo; this.detail = detail; } } });
  assert.equal(JSON.stringify(finestra.__talosGpu), '{"gpu_compositing":"unavailable_software"}');
  assert.equal(eventi.length, 1); assert.equal(eventi[0].type, EVENTO_GPU); assert.equal(EVENTO_GPU, 'talos:gpu');
});

test('CANALE-GPU-03: il guscio lo manda e il pacchetto lo porta (main.mjs legge lo stato solo dopo gpu-info-update o al caricamento)', async () => {
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  assert.match(main, /from '\.\/canale-gpu\.mjs'/u);
  assert.match(main, /app\.on\('gpu-info-update'/u);
  assert.match(main, /getGPUFeatureStatus/u);
  const pacchetto = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pacchetto.build.files.includes('canale-gpu.mjs'), 'canale-gpu.mjs nel pacchetto');
});
