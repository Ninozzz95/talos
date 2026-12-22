import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaMemoriaScheda } from '../../src/attesa-scheda.mjs';
import { createLlamaServerSupervisor } from '../../src/llama-server-supervisor.mjs';
import { conChiave } from './motore-con-chiave.mjs';
import { rimuoviCartellaDiProva } from './rimuovi-cartella-di-prova.mjs';

export function bancoLocale(t, op = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'astra45-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const binaryPath = join(dir,'llama-server.exe'), modelPath = join(dir,'m.gguf');
  for (const p of [modelPath, binaryPath]) writeFileSync(p,'fixture');
  const fit = [], avvii = [];
  const dati = { libera: 15000, ...op };
  const scheda = creaMemoriaScheda({ leggi: async () => dati.libera, attesa: { attendi: async () => ({liberaMiB:dati.libera}) } });
  let nCtx;
  const sup = createLlamaServerSupervisor({
    binaryPath, cartellaFoto: dir, scheda, gpuLayers: 99, speculativaNgram: op.speculativaNgram, motore: { variante: 'vulkan', dispositivi: ['v0'] },
    fallbackBinaryPath: op.dispositivoPerso ? join(dir, 'cpu.exe') : null,
    portAllocator: async () => 18090, pollIntervalMs: 1, healthTimeoutMs: 300, caricamento: 'none',
    sondaBinario: async (_, a) => {
      if (a.includes('--help')) return dati.help ?? '--spec-type none,ngram-mod\n--spec-ngram-mod-n-match --spec-ngram-mod-n-min --spec-ngram-mod-n-max\n--reasoning-budget N';
      fit.push(a);
      return dati.fit?.(a) ?? (dati.libera >= (a.includes('q8_0') ? 3000 : 5000) ? '-ngl -1' : '-ngl 7');
    },
    fetchImpl: conChiave(async url => Response.json(url.endsWith('/props') ? { default_generation_settings: { n_ctx:nCtx },
      total_slots:1, chat_template:'{{ enable_thinking }}<think></think>', build_info:'b12359',
      chat_template_caps: dati.capacitaTemplate } : {})),
    spawnImpl: (binario, a) => {
      avvii.push(a);
      nCtx = Number(a[a.indexOf('-c')+1]);
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => child.emit('close',0);
      if (dati.dispositivoPerso && binario === binaryPath) queueMicrotask(() => {
        child.stderr.emit('data', 'Vulkan ErrorDeviceLost\n');
        child.emit('close', 1);
      });
      if (dati.oom) queueMicrotask(() => { child.stderr.emit('data','Vulkan ErrorOutOfDeviceMemory\n'); child.emit('close',1); });
      return child;
    },
  });
  async function apri(contextLength = 65536, anticipo) {
    await sup.start({ modelPath, contextLength, anticipo });
    const stato = sup.status();
    await sup.stop();
    return { stato, args: avvii.at(-1) };
  }
  return { apri, sup, dati, fit, binaryPath, modelPath, scheda };
}
