import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as runtimeVero from '../runtime.mjs';
import { root } from './support.mjs';
import { chiusura, creaRegistratore, eseguiNelBanco, inerte, opzioniTolleranti, rigaDi } from './banco-dei-lanci.mjs';

/*
 * Cure B of 0.2.6 (judge v3122, 03/12/2026). On a clean Windows without the Visual C++ runtime (the Windows Sandbox run of 03/12),
 * both probes of the packaged engine exit with STATUS_DLL_NOT_FOUND before `main`, and `scegliMotoreLocale` threw: the shell's
 * lifecycle counted it as a failed start five times, then gave up, and TALOS did not open at all — not even for online models.
 * Now the engine is optional: the server starts without it, and the reason goes to the server (Doctor, engine card).
 */
const percorsi = { root: resolve('r'), server: resolve('r/server.mjs'), bootstrap: resolve('r/child-bootstrap.mjs'), localRuntime: { cpu: resolve('cpu/llama-server.exe'), vulkan: resolve('vulkan/llama-server.exe') } };
const base = { execPath: resolve('Electron.exe'), percorsi, port: 49152, token: 'a'.repeat(64), dataDir: resolve('profilo') };
// What Node gives for a child the Windows loader stopped (unsigned), the same code as a signed 32-bit number, a plain failure, a timeout.
const GUASTI = {
  dllNonTrovata: { atteso: { causa: 'runtime-visual-c', codiceUscita: 3221225781 }, esito: { status: 3221225781, stdout: '', stderr: '' }, variabile: 'runtime-visual-c:3221225781' },
  dllNonTrovataConSegno: { atteso: { causa: 'runtime-visual-c', codiceUscita: 3221225781 }, esito: { status: -1073741515, stdout: '', stderr: '' }, variabile: 'runtime-visual-c:3221225781' },
  esceConUno: { atteso: { causa: 'sonda', codiceUscita: 1 }, esito: { status: 1, stdout: '', stderr: 'boom' }, variabile: 'sonda:1' },
  scaduta: { atteso: { causa: 'sonda', codiceUscita: null, errore: 'ETIMEDOUT' }, esito: { status: null, error: Object.assign(new Error('t'), { code: 'ETIMEDOUT' }) }, variabile: 'sonda' },
  lanciaEccezione: { atteso: { causa: 'sonda', codiceUscita: null, errore: 'ENOENT' }, esito: null, variabile: 'sonda' },
};
const sondaDi = esito => () => { if (esito === null) throw Object.assign(new Error('missing'), { code: 'ENOENT' }); return esito; };

for (const [nome, { atteso, esito, variabile }] of Object.entries(GUASTI)) {
  test('AVVIO-SENZA-MOTORE-SONDA — ' + nome + ': a failing engine probe no longer throws, it says why the engine is missing', () => {
    let scelta;
    assert.doesNotThrow(() => { scelta = runtimeVero.scegliMotoreLocale({ percorsi, env: {}, sonda: sondaDi(esito) }); });
    assert.equal(scelta.disponibile, false);
    assert.equal(scelta.percorso, null);
    assert.equal(scelta.variante, 'assente');
    assert.equal(scelta.causa, atteso.causa);
    assert.equal(scelta.codiceUscita, atteso.codiceUscita);
    if (atteso.errore) assert.equal(scelta.errore, atteso.errore);
    assert.match(scelta.motivo, atteso.causa === 'runtime-visual-c' ? /Visual C\+\+/ : /non si avvia/);
    // The child gets no engine path at all, only the reason for THIS start.
    const env = runtimeVero.creaAvvioFiglio({ ...base, env: { TALOS_LLAMA_SERVER_DAL_PACCHETTO: '1' }, motoreLocale: scelta }).options.env;
    assert.equal(env.TALOS_LLAMA_SERVER_PATH, undefined);
    assert.equal(env.TALOS_LLAMA_SERVER_FALLBACK_PATH, undefined);
    assert.equal(env.TALOS_LOCAL_ENGINE_UNAVAILABLE, variabile);
  });
}

test('AVVIO-SENZA-MOTORE-CONTROLLO — a working engine is chosen exactly as before and the child hears of no missing engine', () => {
  // Processor: the GPU probe finds nothing, the CPU probe answers.
  const cpu = runtimeVero.scegliMotoreLocale({ percorsi, env: {}, sonda: (p, args) => (args[0] === '--version' ? { status: 0 } : { status: 0, stdout: 'Available devices:\n  (none)\n' }) });
  assert.deepEqual(Object.keys(cpu).sort(), ['dispositivi', 'motivo', 'percorso', 'variante'], 'a working engine keeps the shape it had');
  assert.equal(cpu.variante, 'cpu');
  // An inherited reason from a past start must never reach a child whose engine works.
  const ereditato = { TALOS_LOCAL_ENGINE_UNAVAILABLE: 'runtime-visual-c:3221225781', talos_local_engine_unavailable: 'sonda' };
  const envCpu = runtimeVero.creaAvvioFiglio({ ...base, env: ereditato, motoreLocale: cpu }).options.env;
  assert.equal(envCpu.TALOS_LLAMA_SERVER_PATH, percorsi.localRuntime.cpu);
  assert.equal(envCpu.TALOS_LLAMA_SERVER_DAL_PACCHETTO, '1');
  assert.equal(Object.keys(envCpu).some(k => /^TALOS_LOCAL_ENGINE_UNAVAILABLE$/i.test(k)), false);
  // Graphics card: as before, with the CPU build as the fallback.
  const vulkan = runtimeVero.scegliMotoreLocale({ percorsi, env: {}, sonda: () => ({ status: 0, stdout: 'Available devices:\n  Vulkan0: Scheda (16304 MiB, 15416 MiB free)\n' }) });
  const envVulkan = runtimeVero.creaAvvioFiglio({ ...base, env: ereditato, motoreLocale: vulkan }).options.env;
  assert.equal(envVulkan.TALOS_LLAMA_SERVER_PATH, percorsi.localRuntime.vulkan);
  assert.equal(envVulkan.TALOS_LLAMA_SERVER_FALLBACK_PATH, percorsi.localRuntime.cpu);
  assert.equal(Object.keys(envVulkan).some(k => /^TALOS_LOCAL_ENGINE_UNAVAILABLE$/i.test(k)), false);
  // From source (no packaged engine) nothing is probed and nothing is said.
  assert.equal(runtimeVero.scegliMotoreLocale({ percorsi: { ...percorsi, localRuntime: undefined }, env: {} }), undefined);
  assert.equal(Object.keys(runtimeVero.creaAvvioFiglio({ ...base, env: ereditato }).options.env).some(k => /^TALOS_LOCAL_ENGINE_UNAVAILABLE$/i.test(k)), false);
});

test('AVVIO-SENZA-MOTORE-MANUALE — a manual choice and an explicit path work as before, even with the probes failing', () => {
  const guasta = sondaDi(GUASTI.dllNonTrovata.esito);
  for (const preferenza of ['cpu', 'vulkan']) {
    const scelta = runtimeVero.scegliMotoreLocale({ percorsi, env: {}, preferenza, sonda: guasta });
    assert.equal(scelta.percorso, percorsi.localRuntime[preferenza]);
    assert.equal(scelta.disponibile, undefined);
    assert.equal(runtimeVero.creaAvvioFiglio({ ...base, env: {}, motoreLocale: scelta }).options.env.TALOS_LOCAL_ENGINE_UNAVAILABLE, undefined);
  }
  const imposto = runtimeVero.scegliMotoreLocale({ percorsi, env: { TALOS_LLAMA_SERVER_PATH: resolve('mio.exe') }, sonda: () => { throw new Error('an explicit path is never probed'); } });
  assert.equal(imposto.variante, 'personalizzato');
});

/** The body of the first `<ancora> {` in the text, as a function body. */
function corpoDi(testo, ancora) {
  const volte = testo.split(ancora).length - 1;
  assert.equal(volte, 1, `main.mjs: «${ancora}» appears ${volte} times, expected exactly once — this test must be updated with the code`);
  const graffa = testo.indexOf('{', testo.indexOf(ancora) + ancora.length - 1);
  return { corpo: testo.slice(graffa + 1, chiusura(testo, graffa) - 1), riga: rigaDi(testo, graffa) };
}

test('AVVIO-SENZA-MOTORE-MAIN — the real child launch of main.mjs, run on the bench, starts the server when both probes fail', async () => {
  const file = join(root, 'main.mjs');
  const { corpo, riga } = corpoDi(readFileSync(file, 'utf8'), 'avviaFiglio: async () => {');
  const lancia = async sonda => {
    const lanci = [];
    const righe = [];
    const processo = inerte('process', { env: {}, execPath: process.execPath, platform: process.platform, resourcesPath: resolve('risorse') });
    const registra = creaRegistratore({ file, processo, lanci });
    const { esito, ferma } = await eseguiNelBanco(corpo, { file, processo, registra, ambito: {
      risolviPercorsi: () => percorsi,
      // The REAL choice, with only the probe replaced: the Sandbox's loader failure, or a working CPU build.
      motoreAllAvvio: async ({ percorsi: p, preferenza }) => ({ motoreLocale: runtimeVero.scegliMotoreLocale({ percorsi: p, preferenza, env: {}, sonda }), riverifica: null }),
      ascoltaPronto: () => ({ porta: null }), dataDir: resolve('dati'),
      creaAvvioFiglio: o => runtimeVero.creaAvvioFiglio({ env: {}, ...opzioniTolleranti(o) }),
      existsSync: () => true, mkdirSync: () => {}, scegliPortaPersistente: async () => 49152,
      consegnaSegreti: runtimeVero.consegnaSegreti, figli: new Set(), staUscendo: false, generazione: 0, token: 'a'.repeat(64),
      // EV-1 lot E: main.mjs makes this with `creaGettoneFinestraPC()` (32 random bytes, 64 hex) outside the launch body; the bench
      // must hand in a token of the same shape, never weaken the check in `creaAvvioFiglio`.
      gettoneFinestraPC: 'b'.repeat(64),
      dataDir: resolve('profilo'), cartellaHandshake: resolve('profilo/handshake'), motoreLocalePreferito: 'auto',
      profile: { scratchDir: resolve('profilo/scratch'), keyringScope: 'desktop' },
      registro: { scrivi: r => righe.push(String(r)), canale: () => ({ scrivi() {}, fine() {} }) },
      app: inerte('app', { isPackaged: true, getVersion: () => '0.2.6', getAppPath: () => root }),
    } });
    ferma();
    return { esito, lanci, righe };
  };
  const guasto = await lancia(sondaDi(GUASTI.dllNonTrovata.esito));
  assert.equal(guasto.esito, 'fine', 'main.mjs:' + riga + ': with the engine probes failing the child launch must still run to its end (' + guasto.esito + ')');
  assert.equal(guasto.lanci.length, 1, 'main.mjs:' + riga + ': the server must be started once');
  assert.equal(guasto.lanci[0].ambiente.TALOS_LLAMA_SERVER_PATH, undefined);
  assert.equal(guasto.lanci[0].ambiente.TALOS_LOCAL_ENGINE_UNAVAILABLE, 'runtime-visual-c:3221225781');
  assert.equal(guasto.lanci[0].ambiente.TALOS_FINESTRA_PC, undefined, 'the PC-window token goes on stdin only, never in the environment');
  assert.ok(guasto.righe.some(r => /Motore locale/.test(r) && /runtime-visual-c/.test(r) && /3221225781/.test(r)), 'the shell writes the missing engine and why in its log: ' + guasto.righe.join(' | '));
  // Control: with a working engine the same launch carries the path, as before.
  const sano = await lancia((p, args) => (args[0] === '--version' ? { status: 0 } : { status: 0, stdout: 'Available devices:\n  (none)\n' }));
  assert.equal(sano.esito, 'fine');
  assert.equal(sano.lanci.length, 1);
  assert.equal(sano.lanci[0].ambiente.TALOS_LLAMA_SERVER_PATH, percorsi.localRuntime.cpu);
  assert.equal(sano.lanci[0].ambiente.TALOS_LOCAL_ENGINE_UNAVAILABLE, undefined);
});
