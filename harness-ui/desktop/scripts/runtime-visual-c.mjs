/*
 * Cure A of 0.2.6 (judge v3122, 03/12/2026): the Microsoft Visual C++ runtime goes INTO the package, next to every binary that
 * imports it. On a clean Windows (the Sandbox, 03/12) llama-server exits with 0xC0000135 and the keyring and remote control addons
 * do not load: llama.cpp (both variants and their DLLs), iroh and @napi-rs/keyring import vcruntime140.dll, and llama.cpp also
 * vcruntime140_1.dll and msvcp140.dll; TALOS.exe and node.exe import none (cure B, import tables).
 *
 * Where Windows looks (Microsoft, «Dynamic-link library search order», read 03/12/2026): an .exe's imports are searched first in
 * «the folder from which the application loaded»; an addon is loaded by node/Electron with LoadLibraryExW(path, NULL,
 * LOAD_WITH_ALTERED_SEARCH_PATH) (libuv src/win/dl.c:42), and then «the folder specified by lpFileName» takes the place of the
 * application folder. Measured on this PC (C:/T/cura-a-dll-lavoro/prova-ricerca/esito.json): a runtime next to the .node loads
 * with node and with Electron 44.3.0; next to the executable only, or nowhere, ERR_DLOPEN_FAILED. Hence «next to who imports it»,
 * folder by folder, computed from the import tables of the package and not from a written list.
 *
 * Where from (judge: «sha256 fixed in the repo, checked when packaging»): Microsoft's own archive of the retail CRT, the one Visual
 * Studio installs in VC\Redist\MSVC, pinned with its digest and the digest of each file in `native/runtime-visual-c.json` (as
 * Codex does for its voice helper, third_party/voice/windows-crt.json:9 + windows_crt.py:18-28). Not the runner's Visual Studio:
 * windows-latest moves with its image (on 23/11/2026 VS 2026 18.12 with 14.52.37029), and a package must not change because the
 * runner did. A version other than the one fixed STOPS the package: the redistribution terms cover the unmodified files of
 * VC\redist (Visual Studio 2026 «Distributable Code»), and every binary shipped here is pinned the same way (llama, Go, iroh).
 * The runtime must also be at least as new as the newest MSVC toolset that linked one of its importers (Microsoft, «C++ binary
 * compatibility»): ggml-vulkan.dll and iroh are linked by 14.51, so 14.51 is the floor, and a newer importer stops the package too.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export const RUNTIME_VISUAL_C = Object.freeze(JSON.parse(readFileSync(new URL('../../native/runtime-visual-c.json', import.meta.url), 'utf8')));

/** Every DLL name of the Visual C++ 2015-2026 runtime (they all keep «140»): importing one the package does not carry is RED. */
export const DLL_DEL_RUNTIME = /^(vcruntime140(_1|_threads)?|msvcp140(_1|_2|_atomic_wait|_codecvt_ids)?|concrt140|vccorlib140|vcomp140|vcamp140)\.dll$/i;
const BINARI = /\.(exe|dll|node)$/i;
const X64 = 0x8664;

const sha256 = (dati) => createHash('sha256').update(dati).digest('hex');

/**
 * Import table (data directory 1) and delay-load table (13) of a PE file, with machine and linker version.
 * @returns {null | {macchina:number, linker:{maggiore:number, minore:number}, importa:string[]}} null when the file is not a PE at all
 */
export function leggiPe(b) {
  if (b.length < 0x40 || b.readUInt16LE(0) !== 0x5a4d) return null; // not MZ: not something Windows loads (an ELF .node, a text .dll)
  const pe = b.readUInt32LE(0x3c);
  if (pe + 24 > b.length || b.readUInt32LE(pe) !== 0x4550) return null;
  const coff = pe + 4;
  const macchina = b.readUInt16LE(coff);
  const sezioni = b.readUInt16LE(coff + 2);
  const opt = coff + 20;
  const magic = b.readUInt16LE(opt);
  if (magic !== 0x10b && magic !== 0x20b) throw new Error(`optional header 0x${magic.toString(16)}`);
  const linker = { maggiore: b[opt + 2], minore: b[opt + 3] };
  const quante = b.readUInt32LE(opt + (magic === 0x20b ? 108 : 92));
  const cartelle = opt + (magic === 0x20b ? 112 : 96);
  const voce = (i) => (i < quante ? b.readUInt32LE(cartelle + 8 * i) : 0);
  const tabella = [];
  for (let i = 0, s = opt + b.readUInt16LE(coff + 16); i < sezioni; i += 1, s += 40) {
    tabella.push({ va: b.readUInt32LE(s + 12), dim: Math.max(b.readUInt32LE(s + 8), b.readUInt32LE(s + 16)), raw: b.readUInt32LE(s + 20) });
  }
  const posizione = (rva) => {
    const s = tabella.find((x) => rva >= x.va && rva < x.va + x.dim);
    if (!s) throw new Error(`RVA 0x${rva.toString(16)} outside every section`);
    return rva - s.va + s.raw;
  };
  const nome = (rva) => { const o = posizione(rva); const fine = b.indexOf(0, o); return b.toString('latin1', o, fine < 0 ? b.length : fine).toLowerCase(); };
  const importa = new Set();
  if (voce(1)) {
    for (let o = posizione(voce(1)); o + 20 <= b.length; o += 20) {
      if (!b.readUInt32LE(o) && !b.readUInt32LE(o + 12) && !b.readUInt32LE(o + 16)) break; // the all-zero descriptor closes the table
      importa.add(nome(b.readUInt32LE(o + 12)));
    }
  }
  if (voce(13)) {
    for (let o = posizione(voce(13)); o + 32 <= b.length; o += 32) {
      const rva = b.readUInt32LE(o + 4);
      if (!rva) break;
      importa.add(nome(rva));
    }
  }
  return { macchina, linker, importa: [...importa].sort() };
}

async function binari(radice, relativa = '') {
  const trovati = [];
  for (const voce of await readdir(join(radice, relativa), { withFileTypes: true })) {
    const percorso = relativa ? `${relativa}/${voce.name}` : voce.name;
    if (voce.isSymbolicLink()) continue; // never followed (prepara-pacchetto refuses links in the package anyway)
    if (voce.isDirectory()) trovati.push(...await binari(radice, percorso));
    else if (voce.isFile() && BINARI.test(voce.name)) trovati.push(percorso);
  }
  return trovati;
}

/** Who in `radice` imports a Visual C++ runtime DLL, and what each folder already holds. */
export async function chiImportaIlRuntime(radice) {
  const importatori = [];
  const contenuto = new Map(); // folder -> { lowercase name -> sha256 } of the runtime DLLs it holds
  const illeggibili = [];
  for (const file of (await binari(radice)).sort()) {
    const cartella = dirname(file) === '.' ? '' : dirname(file);
    const dati = await readFile(join(radice, file));
    const nomeFile = file.split('/').at(-1).toLowerCase();
    if (DLL_DEL_RUNTIME.test(nomeFile)) {
      if (!contenuto.has(cartella)) contenuto.set(cartella, {});
      contenuto.get(cartella)[nomeFile] = sha256(dati);
    }
    let pe;
    try { pe = leggiPe(dati); } catch (e) { illeggibili.push(`${file}: ${e.message}`); continue; }
    if (!pe) continue;
    const runtime = pe.importa.filter((n) => DLL_DEL_RUNTIME.test(n));
    if (runtime.length) importatori.push({ file, cartella, macchina: pe.macchina, linker: pe.linker, runtime });
  }
  return { importatori, contenuto, illeggibili };
}

/** The gate: RED (throws) when a runtime DLL is missing next to who imports it, or a copy is not the fixed one. */
export async function controllaRuntimeVisualC({ radice, pin = RUNTIME_VISUAL_C }) {
  const { importatori, contenuto, illeggibili } = await chiImportaIlRuntime(radice);
  const problemi = illeggibili.map((r) => `${r} (an executable the gate cannot read)`);
  const [, minorePin] = String(pin.toolset).split('.').map(Number);
  for (const imp of importatori) {
    const qui = contenuto.get(imp.cartella) ?? {};
    if (imp.macchina !== X64) problemi.push(`${imp.file}: machine 0x${imp.macchina.toString(16)}, the fixed runtime is x64`);
    if (imp.linker.maggiore === 14 && imp.linker.minore > minorePin) problemi.push(`${imp.file}: linked by MSVC ${imp.linker.maggiore}.${imp.linker.minore}, newer than the fixed runtime ${pin.versione}`);
    for (const nome of imp.runtime) {
      if (!pin.file[nome]) problemi.push(`${imp.file}: imports ${nome}, which the package does not carry (not in native/runtime-visual-c.json)`);
      else if (!qui[nome]) problemi.push(`${imp.file}: imports ${nome}, missing next to it`);
    }
  }
  for (const [cartella, dll] of contenuto) {
    for (const [nome, impronta] of Object.entries(dll)) {
      if (pin.file[nome]?.sha256 !== impronta) problemi.push(`${cartella ? cartella + '/' : ''}${nome}: sha256 ${impronta} is not the one fixed for ${pin.versione}`);
    }
  }
  if (problemi.length) throw new Error(`Visual C++ runtime in the package: RED.\n - ${problemi.join('\n - ')}`);
  const cartelle = [...new Set(importatori.map((i) => i.cartella))].sort();
  return { versione: pin.versione, importatori: importatori.map((i) => i.file), cartelle };
}

/** The three fixed files out of Microsoft's archive (already checked against its pinned digest), each checked again. */
export async function estraiRuntimeVisualC({ archivio, destinazione, pin = RUNTIME_VISUAL_C, jszip }) {
  const dati = await readFile(archivio);
  if (sha256(dati) !== pin.archivio.sha256) throw new Error(`Visual C++ runtime archive: sha256 is not the one fixed (${archivio}).`);
  const JSZip = jszip ?? createRequire(new URL('../../package.json', import.meta.url))('jszip');
  const zip = await JSZip.loadAsync(dati, { checkCRC32: true });
  await mkdir(destinazione, { recursive: true });
  for (const [nome, atteso] of Object.entries(pin.file)) {
    const voce = zip.file(pin.cartella + nome);
    if (!voce) throw new Error(`Visual C++ runtime archive without ${pin.cartella}${nome}.`);
    const contenuto = await voce.async('nodebuffer');
    if (contenuto.length !== atteso.byte || sha256(contenuto) !== atteso.sha256) throw new Error(`Visual C++ runtime: ${nome} in the archive is not the one fixed for ${pin.versione}.`);
    const temporaneo = join(destinazione, `${nome}.partial`);
    await writeFile(temporaneo, contenuto);
    await rename(temporaneo, join(destinazione, nome));
  }
  return destinazione;
}

/** Copies the fixed files next to every importer (again until nothing is missing: msvcp140 itself imports vcruntime140), then the gate. */
export async function portaRuntimeVisualC({ radice, sorgente, pin = RUNTIME_VISUAL_C }) {
  for (let giro = 0; giro < 4; giro += 1) {
    const { importatori, contenuto } = await chiImportaIlRuntime(radice);
    let copiati = 0;
    for (const imp of importatori) {
      for (const nome of imp.runtime) {
        if (!pin.file[nome] || contenuto.get(imp.cartella)?.[nome]) continue;
        const destinazione = join(radice, imp.cartella, nome);
        await copyFile(join(sorgente, nome), destinazione);
        if (sha256(await readFile(destinazione)) !== pin.file[nome].sha256) throw new Error(`Visual C++ runtime: the copy of ${nome} in ${imp.cartella || '.'} is not the one fixed.`);
        if (!contenuto.has(imp.cartella)) contenuto.set(imp.cartella, {});
        contenuto.get(imp.cartella)[nome] = pin.file[nome].sha256;
        copiati += 1;
      }
    }
    if (!copiati) break;
  }
  return controllaRuntimeVisualC({ radice, pin });
}
