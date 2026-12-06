/*
 * Cure B of 0.2.6 (judge v3122, 03/12/2026), the server half. The desktop shell now starts the server even when the packaged
 * local engine cannot start on this PC (`desktop/runtime.mjs`, `scegliMotoreLocale`): no engine path, only
 * `TALOS_LOCAL_ENGINE_UNAVAILABLE=runtime-visual-c:<exit code>` or `sonda[:<exit code>]`. This test starts the REAL `server.mjs` that
 * way and checks, from the outside, that it serves (health), that the engine card's route and the Doctor say why there is no local
 * engine, that the Doctor's engine test sends nothing anywhere, and, as the control, that a server started without the variable
 * says nothing of the kind (a PC whose engine works sees what it saw before).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer as creaServerTcp } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const MOLTIPLICATORE_CI = process.env.CI && process.env.CI !== 'false' ? 4 : 1;

/** A free port in 4740-4799 (never 4174, 4177, 4181, 4391, 4392). */
async function portaLibera() {
  for (let porta = 4740 + Math.floor(Math.random() * 20); porta < 4800; porta += 1) {
    const s = creaServerTcp();
    const libera = await new Promise((fatto) => { s.once('error', () => fatto(false)); s.listen(porta, '127.0.0.1', () => fatto(true)); });
    if (libera) { await new Promise((fatto) => s.close(fatto)); return porta; }
  }
  throw new Error('no free port in 4740-4799');
}

async function avvia(t, ambienteExtra) {
  const radice = cartellaDiProva('talos-avvio-senza-motore-');
  const dati = join(radice, 'desktop');
  const temp = join(radice, 'temp');
  for (const d of [temp, join(radice, 'workspace'), dati]) mkdirSync(d, { recursive: true });
  const porta = await portaLibera();
  const ambiente = { ...process.env };
  for (const k of Object.keys(ambiente)) if (/^(TALOS_LLAMA_SERVER_PATH|TALOS_LLAMA_SERVER_FALLBACK_PATH|TALOS_LLAMA_SERVER_DAL_PACCHETTO|TALOS_LOCAL_ENGINE_UNAVAILABLE)$/i.test(k)) delete ambiente[k];
  const figlio = spawn(process.execPath, ['server.mjs', '--senza-gettone=prove'], {
    cwd: RADICE, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...ambiente,
      TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_TOKEN: '',
      TALOS_HARNESS_UI_PROJECT_DIRS: join(radice, 'workspace'), TALOS_HARNESS_UI_SESSIONS_DIR: join(radice, 'sessions'),
      TALOS_HARNESS_UI_WORKFLOW_DIR: join(radice, 'workflow'),
      TALOS_DESKTOP_DATA_DIR: dati, TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_HARNESS_UI_KEYRING_SCOPE: '', TALOS_SCRATCH_DIR: join(radice, 'scratch'),
      TALOS_CREDENTIAL_STORE: 'memory',
      TEMP: temp, TMP: temp, TMPDIR: temp,
      ...ambienteExtra,
    },
  });
  t.after(() => { figlio.kill(); });
  let errori = '';
  let coda = '';
  figlio.stdout.on('data', (c) => { coda = (coda + c).slice(-3000); });
  figlio.stderr.on('data', (c) => { errori += c; coda = (coda + c).slice(-3000); });
  const base = `http://127.0.0.1:${porta}`;
  let pronto = false;
  for (let i = 0; i < 150 * MOLTIPLICATORE_CI && figlio.exitCode === null; i += 1) {
    try { if ((await fetch(`${base}/api/v1/health`, { signal: AbortSignal.timeout(300) })).ok) { pronto = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(pronto, `the server did not start: ${coda}`);
  const leggi = async (percorso, opzioni) => (await (await fetch(base + percorso, opzioni)).json()).data;
  const provaMotore = () => leggi('/api/v1/doctor/local-engine', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: '{}' });
  return { leggi, provaMotore, errori: () => errori };
}

test('AVVIO-SENZA-MOTORE-SERVER — started without the packaged engine (Visual C++ runtime missing), the real server serves and says why', async (t) => {
  const { leggi, provaMotore, errori } = await avvia(t, { TALOS_LOCAL_ENGINE_UNAVAILABLE: 'runtime-visual-c:3221225781' });
  const runtime = await leggi('/api/v1/runtime');
  assert.equal(runtime.items.some((r) => r.runtimeId === 'llama.cpp'), false, 'no local engine is configured');
  assert.deepEqual(runtime.motoreLocale, { disponibile: false, causa: 'runtime-visual-c', codice: 3221225781 }, 'the engine card route says why, beside the list');
  const doctor = await leggi('/api/v1/doctor');
  assert.equal(doctor.motoreLocale?.disponibile, false);
  assert.equal(doctor.motoreLocale?.causa, 'runtime-visual-c');
  assert.equal(doctor.motoreLocale?.codice, 3221225781);
  assert.equal(doctor.motoreLocale?.dettaglioChiave, 'server.doctor.localEngine.visualC');
  assert.match(doctor.motoreLocale?.dettaglio ?? '', /Visual C\+\+ Redistributable/);
  assert.deepEqual(await provaMotore(), { esito: 'nessunMotore', causa: 'runtime-visual-c', codice: 3221225781 }, 'the Doctor engine test says why and sends nothing');
  assert.match(errori(), /Local engine unavailable on this PC \(runtime-visual-c, exit code 3221225781\)/);
});

test('AVVIO-SENZA-MOTORE-SERVER-SONDA — another probe failure is said as such, never as the Visual C++ runtime', async (t) => {
  const { leggi } = await avvia(t, { TALOS_LOCAL_ENGINE_UNAVAILABLE: 'sonda:1' });
  assert.deepEqual((await leggi('/api/v1/runtime')).motoreLocale, { disponibile: false, causa: 'sonda', codice: 1 });
  assert.equal((await leggi('/api/v1/doctor')).motoreLocale?.dettaglioChiave, 'server.doctor.localEngine.cannotStart');
});

test('AVVIO-SENZA-MOTORE-SERVER-CONTROLLO — without the variable (or with a malformed one) the server says nothing of a missing engine', async (t) => {
  for (const extra of [{}, { TALOS_LOCAL_ENGINE_UNAVAILABLE: 'runtime-visual-c; rm -rf' }]) {
    const { leggi, provaMotore, errori } = await avvia(t, extra);
    assert.equal(Object.hasOwn(await leggi('/api/v1/runtime'), 'motoreLocale'), false);
    assert.equal(Object.hasOwn(await leggi('/api/v1/doctor'), 'motoreLocale'), false);
    assert.equal(Object.hasOwn(await provaMotore(), 'causa'), false);
    assert.doesNotMatch(errori(), /Local engine unavailable/);
  }
});

/*
 * Cure A of 0.2.6, point 3 (judge v3138): the guard «an engine that exists wins» stood in three places with no test, and the cure B
 * review left three mutants alive there (`server.mjs:650`, `http-app.mjs:10175`, `doctor-motore-locale.mjs:70`). In the package the
 * variable is born only without an engine path and an inherited one is removed, so these tests build the case by hand: an engine
 * configured AND the variable. Each place is tested on its own, since the outer guard hides the inner ones from a whole server.
 */
const MOTORE_PRESENTE = Object.freeze({
  detect: async () => ({ state: 'observed', runtimeId: 'llama.cpp', runtimeState: 'unavailable', modelId: null }),
  generateStream: async function* () { throw new Error('nothing may be sent in this test'); },
});
const VC = Object.freeze({ causa: 'runtime-visual-c', codice: 3221225781 });

test('AVVIO-SENZA-MOTORE-MOTORE-PRESENTE-SERVER — an engine path given by hand wins over the variable: the real server says nothing of a missing engine', async (t) => {
  const radice = cartellaDiProva('talos-motore-presente-');
  const { leggi, errori } = await avvia(t, {
    TALOS_LLAMA_SERVER_PATH: join(radice, 'llama-server.exe'), // never started here: only the configuration counts
    TALOS_LOCAL_ENGINE_UNAVAILABLE: 'runtime-visual-c:3221225781',
  });
  const runtime = await leggi('/api/v1/runtime');
  assert.equal(runtime.items.some((r) => r.runtimeId === 'llama.cpp'), true, 'the engine given by hand is listed');
  assert.equal(Object.hasOwn(runtime, 'motoreLocale'), false);
  assert.equal(Object.hasOwn(await leggi('/api/v1/doctor'), 'motoreLocale'), false, 'the Doctor does not say the engine cannot start');
  assert.doesNotMatch(errori(), /Local engine unavailable/);
});

test('AVVIO-SENZA-MOTORE-MOTORE-PRESENTE-ROTTE — the engine route and the Doctor engine test, given the reason AND an engine, follow the engine', async (t) => {
  const { createHttpApp } = await import('../src/http-app.mjs');
  const { createServer } = await import('node:http');
  const banco = async (deps) => {
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, ...deps });
    const server = createServer(app);
    await new Promise((fatto) => server.listen(0, '127.0.0.1', fatto));
    t.after(() => new Promise((fatto) => { server.closeAllConnections(); server.close(fatto); }));
    const base = `http://127.0.0.1:${server.address().port}`;
    return {
      runtime: async () => (await (await fetch(`${base}/api/v1/runtime`)).json()).data,
      prova: async () => (await (await fetch(`${base}/api/v1/doctor/local-engine`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'sec-fetch-site': 'same-origin' }, body: '{}' })).json()).data,
    };
  };
  const conMotore = await banco({ motoreLocaleNonDisponibile: VC, localRuntimes: { 'llama.cpp': MOTORE_PRESENTE }, localModelStore: { list: async () => [] } });
  assert.equal(Object.hasOwn(await conMotore.runtime(), 'motoreLocale'), false, 'an engine in the list: no reason beside it');
  assert.deepEqual(await conMotore.prova(), { esito: 'nessunModello' }, 'the engine test goes on as with any engine');
  // Control: the same route without the engine says why (the bench reaches the branch the guard protects).
  const senza = await banco({ motoreLocaleNonDisponibile: VC, localRuntimes: {}, localModelStore: { list: async () => [] } });
  assert.deepEqual((await senza.runtime()).motoreLocale, { disponibile: false, ...VC });
  assert.deepEqual(await senza.prova(), { esito: 'nessunMotore', ...VC });
});

test('AVVIO-SENZA-MOTORE-MOTORE-PRESENTE-DOCTOR — the Doctor engine test with a reason and an engine able to answer does not say «no engine»', async () => {
  const { provaIlMotoreLocale } = await import('../src/doctor-motore-locale.mjs');
  assert.deepEqual(await provaIlMotoreLocale({ modelli: async () => [], motore: MOTORE_PRESENTE, nonDisponibile: VC }), { esito: 'nessunModello' });
  assert.deepEqual(await provaIlMotoreLocale({ modelli: async () => [], motore: { detect: MOTORE_PRESENTE.detect }, nonDisponibile: VC }), { esito: 'nessunMotore', ...VC },
    'control: an engine object that cannot answer is no engine');
});
