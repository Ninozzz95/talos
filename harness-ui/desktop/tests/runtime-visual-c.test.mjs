/*
 * Cure A of 0.2.6 (judge v3122, 03/12/2026): the Visual C++ runtime next to every binary of the package that imports it, and the
 * gate that stops the package when one is missing or is not the fixed one (`scripts/runtime-visual-c.mjs`). The binaries here are
 * built by hand (a PE32+ with only what the gate reads: machine, linker version, import and delay-load tables), so the test needs
 * no Visual Studio and no download; the last test also takes the real keyring addon and, when the build cache has it, Microsoft's
 * archive.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DLL_DEL_RUNTIME, RUNTIME_VISUAL_C, chiImportaIlRuntime, controllaRuntimeVisualC, estraiRuntimeVisualC, leggiPe, portaRuntimeVisualC } from '../scripts/runtime-visual-c.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');

/** A minimal PE32+: one section at RVA 0x1000 holding the import descriptors, the delay-load descriptors and the names. */
function pe({ importa = [], ritardati = [], macchina = 0x8664, linker = [14, 44], segno = 0 } = {}) {
  const b = Buffer.alloc(0x800);
  b.write('MZ', 0, 'latin1'); b.writeUInt32LE(0x40, 0x3c);
  b.writeUInt32LE(0x4550, 0x40);
  const coff = 0x44; b.writeUInt16LE(macchina, coff); b.writeUInt16LE(1, coff + 2); b.writeUInt16LE(240, coff + 16);
  const opt = coff + 20; b.writeUInt16LE(0x20b, opt); b[opt + 2] = linker[0]; b[opt + 3] = linker[1];
  b.writeUInt32LE(16, opt + 108);
  const sezione = opt + 240; b.write('.idata', sezione, 'latin1');
  b.writeUInt32LE(0x600, sezione + 8); b.writeUInt32LE(0x1000, sezione + 12); b.writeUInt32LE(0x600, sezione + 16); b.writeUInt32LE(0x200, sezione + 20);
  const rva = (o) => 0x1000 + (o - 0x200);
  let nomi = 0x500;
  const scriviNome = (n) => { const o = nomi; b.write(`${n}\0`, o, 'latin1'); nomi += n.length + 1; return rva(o); };
  let o = 0x200;
  if (importa.length) {
    b.writeUInt32LE(rva(o), opt + 112 + 8);
    for (const n of importa) { b.writeUInt32LE(1, o); b.writeUInt32LE(scriviNome(n), o + 12); b.writeUInt32LE(1, o + 16); o += 20; }
    o += 20; // the all-zero descriptor
  }
  if (ritardati.length) {
    b.writeUInt32LE(rva(o), opt + 112 + 13 * 8);
    for (const n of ritardati) { b.writeUInt32LE(1, o); b.writeUInt32LE(scriviNome(n), o + 4); o += 32; }
  }
  b.writeUInt32LE(segno, 0x7fc); // makes two fakes with the same tables differ
  return b;
}

/** The fake runtime: msvcp140 imports vcruntime140, as the real one does; the pin is made from these bytes. */
function runtimeFinto(cartella) {
  mkdirSync(cartella, { recursive: true });
  const file = {
    'vcruntime140.dll': pe({ importa: ['KERNEL32.dll'], segno: 1 }),
    'vcruntime140_1.dll': pe({ importa: ['VCRUNTIME140.dll', 'KERNEL32.dll'], segno: 2 }),
    'msvcp140.dll': pe({ importa: ['VCRUNTIME140.dll', 'api-ms-win-crt-runtime-l1-1-0.dll'], segno: 3 }),
  };
  for (const [n, b] of Object.entries(file)) writeFileSync(join(cartella, n), b);
  return { versione: '14.51.36247.0', toolset: '14.51', file: Object.fromEntries(Object.entries(file).map(([n, b]) => [n, { sha256: sha(b), byte: b.length }])) };
}

function albero() {
  const radice = mkdtempSync(join(tmpdir(), 'talos-rvc-'));
  const scrivi = (rel, b) => { mkdirSync(join(radice, rel, '..'), { recursive: true }); writeFileSync(join(radice, rel), b); };
  scrivi('local-runtime/cpu/llama-server.exe', pe({ importa: ['VCRUNTIME140.dll', 'llama-server-impl.dll', 'KERNEL32.dll'] }));
  scrivi('local-runtime/cpu/llama-server-impl.dll', pe({ importa: ['MSVCP140.dll', 'VCRUNTIME140.dll'], ritardati: ['VCRUNTIME140_1.dll'] }));
  scrivi('harness-ui/native/iroh/iroh.win32-x64-msvc.node', pe({ importa: ['VCRUNTIME140.dll', 'node.exe'], linker: [14, 51] }));
  scrivi('TALOS.exe', pe({ importa: ['KERNEL32.dll', 'USER32.dll'] }));
  scrivi('harness-ui/node_modules/x/linux.node', Buffer.from('\x7fELF not a Windows binary'));
  scrivi('harness-ui/node_modules/x/LEGGIMI.txt', Buffer.from('MZ but not a binary name'));
  return radice;
}

test('RVC-PE — the import and delay-load tables, the machine and the linker are read from the file; a non-PE is not a binary', () => {
  const letto = leggiPe(pe({ importa: ['VCRUNTIME140.dll', 'KERNEL32.dll'], ritardati: ['MSVCP140.dll'], linker: [14, 51] }));
  assert.deepEqual(letto, { macchina: 0x8664, linker: { maggiore: 14, minore: 51 }, importa: ['kernel32.dll', 'msvcp140.dll', 'vcruntime140.dll'] });
  assert.deepEqual(leggiPe(pe()).importa, []);
  assert.equal(leggiPe(Buffer.from('\x7fELF')), null);
  assert.equal(leggiPe(Buffer.alloc(0x100, 0)), null);
  const rotto = pe({ importa: ['VCRUNTIME140.dll'] }); rotto.writeUInt32LE(0x9000, 0x58 + 112 + 8);
  assert.throws(() => leggiPe(rotto), /outside every section/);
  assert.ok(DLL_DEL_RUNTIME.test('vcruntime140.dll') && DLL_DEL_RUNTIME.test('msvcp140_atomic_wait.dll') && DLL_DEL_RUNTIME.test('concrt140.dll'));
  assert.ok(!DLL_DEL_RUNTIME.test('vcruntime140d.dll') && !DLL_DEL_RUNTIME.test('ucrtbase.dll') && !DLL_DEL_RUNTIME.test('msvcr120.dll'));
});

test('RVC-ROSSO-VERDE — red with a DLL missing next to who imports it; placing copies exactly what each folder needs; green after', async (t) => {
  const radice = albero();
  const sorgente = join(radice, '..', `${radice.split(/[\\/]/).at(-1)}-vcrt`);
  t.after(() => { rmSync(radice, { recursive: true, force: true }); rmSync(sorgente, { recursive: true, force: true }); });
  const pin = runtimeFinto(sorgente);
  await assert.rejects(controllaRuntimeVisualC({ radice, pin }), (e) => {
    assert.match(e.message, /^Visual C\+\+ runtime in the package: RED\./);
    assert.match(e.message, /local-runtime\/cpu\/llama-server\.exe: imports vcruntime140\.dll, missing next to it/);
    assert.match(e.message, /llama-server-impl\.dll: imports vcruntime140_1\.dll, missing next to it/, 'a delay-loaded import counts');
    assert.match(e.message, /harness-ui\/native\/iroh\/iroh\.win32-x64-msvc\.node: imports vcruntime140\.dll, missing next to it/);
    assert.doesNotMatch(e.message, /TALOS\.exe|linux\.node|LEGGIMI/);
    return true;
  });
  const esito = await portaRuntimeVisualC({ radice, sorgente, pin });
  assert.deepEqual(esito.cartelle, ['harness-ui/native/iroh', 'local-runtime/cpu']);
  assert.deepEqual(readdirSync(join(radice, 'local-runtime/cpu')).sort(), ['llama-server-impl.dll', 'llama-server.exe', 'msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']);
  assert.deepEqual(readdirSync(join(radice, 'harness-ui/native/iroh')).sort(), ['iroh.win32-x64-msvc.node', 'vcruntime140.dll'], 'only what iroh imports');
  assert.deepEqual(readdirSync(radice).filter((n) => /\.dll$/i.test(n)), [], 'nothing next to TALOS.exe, which imports none');
  for (const [n, p] of Object.entries(pin.file)) assert.equal(sha(readFileSync(join(radice, 'local-runtime/cpu', n))), p.sha256);
  assert.deepEqual(await controllaRuntimeVisualC({ radice, pin }), esito);
});

test('RVC-FIXPOINT — a runtime DLL placed for one importer brings what it imports itself (msvcp140 needs vcruntime140)', async (t) => {
  const radice = mkdtempSync(join(tmpdir(), 'talos-rvc-punto-'));
  const sorgente = `${radice}-vcrt`;
  t.after(() => { rmSync(radice, { recursive: true, force: true }); rmSync(sorgente, { recursive: true, force: true }); });
  const pin = runtimeFinto(sorgente);
  mkdirSync(join(radice, 'solo-msvcp'));
  writeFileSync(join(radice, 'solo-msvcp', 'a.dll'), pe({ importa: ['MSVCP140.dll'] }));
  await portaRuntimeVisualC({ radice, sorgente, pin });
  assert.deepEqual(readdirSync(join(radice, 'solo-msvcp')).sort(), ['a.dll', 'msvcp140.dll', 'vcruntime140.dll']);
});

test('RVC-ROSSI — each way the package can be wrong stops it, with the file named', async (t) => {
  const radice = albero();
  const sorgente = `${radice}-vcrt`;
  t.after(() => { rmSync(radice, { recursive: true, force: true }); rmSync(sorgente, { recursive: true, force: true }); });
  const pin = runtimeFinto(sorgente);
  await portaRuntimeVisualC({ radice, sorgente, pin });
  const rosso = async (motivo) => assert.rejects(controllaRuntimeVisualC({ radice, pin }), motivo);
  // a copy that is not the fixed one (another version, or altered)
  const dll = join(radice, 'harness-ui/native/iroh/vcruntime140.dll');
  const buona = readFileSync(dll);
  writeFileSync(dll, Buffer.concat([buona, Buffer.from([0])]));
  await rosso(/harness-ui\/native\/iroh\/vcruntime140\.dll: sha256 [0-9a-f]{64} is not the one fixed for 14\.51\.36247\.0/);
  writeFileSync(dll, buona);
  // one removed
  rmSync(join(radice, 'local-runtime/cpu/vcruntime140_1.dll'));
  await rosso(/llama-server-impl\.dll: imports vcruntime140_1\.dll, missing next to it/);
  copyFileSync(join(sorgente, 'vcruntime140_1.dll'), join(radice, 'local-runtime/cpu/vcruntime140_1.dll'));
  await controllaRuntimeVisualC({ radice, pin });
  // an import of the runtime the package does not carry
  writeFileSync(join(radice, 'local-runtime/cpu/ggml-nuovo.dll'), pe({ importa: ['CONCRT140.dll'] }));
  await rosso(/ggml-nuovo\.dll: imports concrt140\.dll, which the package does not carry/);
  rmSync(join(radice, 'local-runtime/cpu/ggml-nuovo.dll'));
  // an importer linked by a newer MSVC than the fixed runtime (Microsoft: the runtime must be at least as new as the toolset)
  writeFileSync(join(radice, 'local-runtime/cpu/ggml-domani.dll'), pe({ importa: ['VCRUNTIME140.dll'], linker: [14, 52] }));
  await rosso(/ggml-domani\.dll: linked by MSVC 14\.52, newer than the fixed runtime 14\.51\.36247\.0/);
  writeFileSync(join(radice, 'local-runtime/cpu/ggml-domani.dll'), pe({ importa: ['VCRUNTIME140.dll'], linker: [14, 51] }));
  await controllaRuntimeVisualC({ radice, pin });
  // an x86 importer: the fixed runtime is x64
  writeFileSync(join(radice, 'local-runtime/cpu/vecchio.dll'), pe({ importa: ['VCRUNTIME140.dll'], macchina: 0x14c }));
  await rosso(/vecchio\.dll: machine 0x14c, the fixed runtime is x64/);
  rmSync(join(radice, 'local-runtime/cpu/vecchio.dll'));
  // a binary whose tables cannot be read is not passed over in silence
  const illeggibile = pe({ importa: ['VCRUNTIME140.dll'] }); illeggibile.writeUInt32LE(0x9000, 0x58 + 112 + 8);
  writeFileSync(join(radice, 'local-runtime/cpu/rotto.dll'), illeggibile);
  await rosso(/rotto\.dll: RVA 0x9000 outside every section \(an executable the gate cannot read\)/);
  rmSync(join(radice, 'local-runtime/cpu/rotto.dll'));
  await controllaRuntimeVisualC({ radice, pin });
});

test('RVC-ARCHIVIO — only the fixed archive is opened, and only the three fixed files come out of it, each checked', async (t) => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-rvc-arch-'));
  t.after(() => rmSync(cartella, { recursive: true, force: true }));
  const JSZip = (await import('node:module')).createRequire(new URL('../../package.json', import.meta.url))('jszip');
  const finti = runtimeFinto(join(cartella, 'origine'));
  const fai = async (sostituisci = {}) => {
    const zip = new JSZip();
    for (const n of Object.keys(finti.file)) zip.file(`Contents/VC/Redist/MSVC/1/x64/Microsoft.VC145.CRT/${n}`, sostituisci[n] ?? readFileSync(join(cartella, 'origine', n)));
    zip.file('Contents/VC/Redist/MSVC/1/debug_nonredist/x64/Microsoft.VC145.DebugCRT/vcruntime140d.dll', 'debug');
    const b = await zip.generateAsync({ type: 'nodebuffer' });
    const file = join(cartella, `a-${Object.keys(sostituisci).length}.vsix`);
    writeFileSync(file, b);
    return { file, sha256: sha(b) };
  };
  const buono = await fai();
  const pin = { ...finti, cartella: 'Contents/VC/Redist/MSVC/1/x64/Microsoft.VC145.CRT/', archivio: { sha256: buono.sha256 } };
  const fuori = join(cartella, 'fuori');
  await estraiRuntimeVisualC({ archivio: buono.file, destinazione: fuori, pin, jszip: JSZip });
  assert.deepEqual(readdirSync(fuori).sort(), ['msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll'], 'never the debug files (not redistributable)');
  await assert.rejects(estraiRuntimeVisualC({ archivio: buono.file, destinazione: fuori, pin: { ...pin, archivio: { sha256: '0'.repeat(64) } }, jszip: JSZip }), /archive: sha256 is not the one fixed/);
  const altro = await fai({ 'msvcp140.dll': Buffer.from('MZ another version') });
  await assert.rejects(estraiRuntimeVisualC({ archivio: altro.file, destinazione: join(cartella, 'f2'), pin: { ...pin, archivio: { sha256: altro.sha256 } }, jszip: JSZip }), /msvcp140\.dll in the archive is not the one fixed/);
});

test('RVC-PIN — the fixed runtime: Microsoft archive and three files with their digests, 14.51 (the newest toolset of the importers); the package and the release use it', () => {
  assert.equal(RUNTIME_VISUAL_C.versione, '14.51.36247.0');
  assert.equal(RUNTIME_VISUAL_C.toolset, '14.51');
  assert.deepEqual(Object.keys(RUNTIME_VISUAL_C.file).sort(), ['msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']);
  assert.deepEqual(Object.fromEntries(Object.entries(RUNTIME_VISUAL_C.file).map(([n, f]) => [n, f.sha256])), {
    'vcruntime140.dll': 'd1f4225df2cd877dbf130d5668a021dce3f94118455ff5ec952061c30afc9ce7',
    'vcruntime140_1.dll': 'a7146c08f89fe5b04541ab507cdb59ff7b44534d4ba3c668a426c6450a03434e',
    'msvcp140.dll': '7c26614e1d733892c2deac7e245ce115504b1d80592dd0a01b08e3e5a55f89ca',
  });
  const { archivio } = RUNTIME_VISUAL_C;
  assert.match(archivio.url, /^https:\/\/download\.visualstudio\.microsoft\.com\/download\/pr\//);
  assert.ok(archivio.url.endsWith(`/${archivio.sha256}/${archivio.nome}`), 'the address carries the digest it is checked against');
  assert.match(RUNTIME_VISUAL_C.cartella, /\/x64\/Microsoft\.VC14\d\.CRT\/$/);
  const script = readFileSync(new URL('../scripts/prepara-pacchetto.mjs', import.meta.url), 'utf8');
  const posa = script.indexOf('await portaRuntimeVisualC(');
  assert.ok(posa > script.indexOf('await copiaAiutantePc(') && posa < script.indexOf('await inventario(staging)'), 'after every other copy, before the inventory');
  assert.match(script, /runtimeVisualC: \{ versione: RUNTIME_VISUAL_C\.versione/);
  const yml = readFileSync(new URL('../../../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.ok(yml.includes(`harness-ui/desktop/.cache-r02/${archivio.nome}`), 'release.yml keeps the archive in its cache, like the llama.cpp zips');
});

test('RVC-REALE — the real keyring addon of the server: red alone, green with the fixed runtime from Microsoft\'s archive (when the build cache has it)', async (t) => {
  const addon = new URL('../../node_modules/@napi-rs/keyring-win32-x64-msvc/keyring.win32-x64-msvc.node', import.meta.url);
  if (!existsSync(addon)) { t.skip('keyring addon not installed'); return; }
  const radice = mkdtempSync(join(tmpdir(), 'talos-rvc-reale-'));
  t.after(() => rmSync(radice, { recursive: true, force: true }));
  mkdirSync(join(radice, 'keyring'));
  copyFileSync(addon, join(radice, 'keyring', 'keyring.win32-x64-msvc.node'));
  const { importatori } = await chiImportaIlRuntime(radice);
  assert.deepEqual(importatori.map((i) => i.runtime), [['vcruntime140.dll']]);
  await assert.rejects(controllaRuntimeVisualC({ radice }), /keyring\.win32-x64-msvc\.node: imports vcruntime140\.dll, missing next to it/);
  const archivio = new URL(`../.cache-r02/${RUNTIME_VISUAL_C.archivio.nome}`, import.meta.url);
  if (!existsSync(archivio)) { t.diagnostic('Microsoft archive not in .cache-r02: the green half runs where the package is built'); return; }
  const fuori = mkdtempSync(join(tmpdir(), 'talos-rvc-reale-vcrt-'));
  t.after(() => rmSync(fuori, { recursive: true, force: true }));
  await estraiRuntimeVisualC({ archivio, destinazione: fuori });
  const esito = await portaRuntimeVisualC({ radice, sorgente: fuori });
  assert.deepEqual(esito, { versione: '14.51.36247.0', importatori: ['keyring/keyring.win32-x64-msvc.node'], cartelle: ['keyring'] });
  assert.equal(createHash('sha256').update(readFileSync(join(radice, 'keyring', 'vcruntime140.dll'))).digest('hex'), RUNTIME_VISUAL_C.file['vcruntime140.dll'].sha256);
});
