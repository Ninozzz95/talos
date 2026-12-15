import os from 'node:os';
import { statfs } from 'node:fs/promises';
import { execFile } from 'node:child_process';

export const MACHINE_CAPACITY_SCHEMA = 'talos.model-lab.capacity/1';
export const MODEL_RESERVE_BYTES = 1024 * 1024 * 1024;

export class MachineCapacityError extends Error {
  constructor(message, code = 'MACHINE_CAPACITY_UNAVAILABLE') {
    super(message);
    this.name = 'MachineCapacityError';
    this.code = code;
  }
}

function numero(value) {
  return typeof value === 'bigint' ? Number(value) : value;
}

function interoPositivo(value) {
  const result = numero(value);
  return Number.isFinite(result) && result >= 0 ? Math.floor(result) : null;
}

/*
 * Row 58, 12/12/2026: on Windows a model that fits the free RAM can still not be loaded when the commit limit (RAM plus paging file) is
 * almost reached: llama.cpp then dies with «paging file is too small». Ollama reads the same number (AvailPageFile, discover/cpu_windows.go:33)
 * and its scheduler checks it before loading (server/sched.go:655). Here PowerShell is asked for FreeVirtualMemory (kilobytes) in the
 * background, at most once every `ogniMs`, one reading at a time: the measure never waits for it and gets null until the first answer.
 * Linux and macOS overcommit by default, so there is no number to read there (null).
 */
export function creaLettoreImpegnoWindows({ execFileFn = execFile, adessoMs = Date.now, ogniMs = 60_000 } = {}) {
  let valore = null; let letto = -Infinity; let inCorso = false;
  return function leggiImpegno() {
    if (!inCorso && adessoMs() - letto >= ogniMs) {
      inCorso = true;
      try {
        const figlio = execFileFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_OperatingSystem -Property FreeVirtualMemory).FreeVirtualMemory'], { timeout: 10_000, windowsHide: true }, (errore, stdout) => {
          const kb = Number(String(stdout ?? '').trim());
          valore = !errore && String(stdout ?? '').trim() !== '' && Number.isSafeInteger(kb) && kb >= 0 ? kb * 1024 : null;
          letto = adessoMs(); inCorso = false;
        });
        figlio?.unref?.(); figlio?.stdout?.unref?.(); figlio?.stderr?.unref?.();
      } catch { valore = null; letto = adessoMs(); inCorso = false; }
    }
    return valore;
  };
}
const lettoreDiSistema = creaLettoreImpegnoWindows();

/**
 * Measures only the host resources that are safe to expose to the desktop UI.
 * No process, GPU probe, path listing or model execution is performed.
 */
export async function misuraCapacitaMacchina({
  totalmemFn = os.totalmem,
  freememFn = os.freemem,
  statfsFn = statfs,
  platformFn = os.platform,
  archFn = os.arch,
  storagePath = process.cwd(),
  reserveBytes = MODEL_RESERVE_BYTES,
  commitFn = () => (platformFn() === 'win32' ? lettoreDiSistema() : null),
} = {}) {
  let totalMemoryBytes;
  let freeMemoryBytes;
  let filesystem;
  try {
    totalMemoryBytes = interoPositivo(totalmemFn());
    freeMemoryBytes = interoPositivo(freememFn());
    filesystem = await statfsFn(storagePath, { bigint: true });
  } catch (error) {
    throw new MachineCapacityError(`Machine capacity measurement not available: ${error?.message || 'unknown error'}`);
  }
  let commitAvailableBytes = null;
  try { commitAvailableBytes = interoPositivo(await commitFn()); } catch { commitAvailableBytes = null; }
  const blockSize = interoPositivo(filesystem?.bsize);
  const availableBlocks = interoPositivo(filesystem?.bavail);
  const totalBlocks = interoPositivo(filesystem?.blocks);
  const availableStorageBytes = blockSize !== null && availableBlocks !== null ? blockSize * availableBlocks : null;
  const totalStorageBytes = blockSize !== null && totalBlocks !== null ? blockSize * totalBlocks : null;
  const reserve = interoPositivo(reserveBytes) ?? MODEL_RESERVE_BYTES;
  const allocatableStorageBytes = availableStorageBytes === null ? null : Math.max(0, availableStorageBytes - reserve);
  if (totalMemoryBytes === null || freeMemoryBytes === null || availableStorageBytes === null || totalStorageBytes === null) {
    throw new MachineCapacityError('The system returned an incomplete measurement', 'MACHINE_CAPACITY_INVALID');
  }
  return {
    schema: MACHINE_CAPACITY_SCHEMA,
    platform: String(platformFn()),
    arch: String(archFn()),
    measuredAt: new Date().toISOString(),
    memory: { totalBytes: totalMemoryBytes, freeBytes: freeMemoryBytes, commitAvailableBytes },
    storage: { totalBytes: totalStorageBytes, availableBytes: availableStorageBytes, reserveBytes: reserve, allocatableBytes: allocatableStorageBytes },
    runtime: { status: 'unconfigured', reason: 'Local desktop runtime not chosen' },
  };
}
