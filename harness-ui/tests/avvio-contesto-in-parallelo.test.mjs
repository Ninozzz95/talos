/*
 * 0.2.10 (apertura più veloce): l archivio del contesto apre il suo worker sqlite MENTRE il registro ripristina le sessioni, e lo
 * si attende nello stesso punto di prima. Un archivio che non si apre (qui `context/context.sqlite` è una cartella) non deve far
 * nascere un unhandledRejection nell attesa: di serie il server parte col motore spento e lo dice; con TALOS_CONTEXT_TRIAL esce
 * con codice 1, come prima. `--unhandled-rejections=warn` rende visibile sullo stderr una promessa rifiutata senza ascoltatore.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const NON_GESTITA = /UnhandledPromiseRejection|PromiseRejectionHandled|unhandledRejection/u;

async function portaLibera() {
  const s = createServer();
  await new Promise((fatto) => s.listen(0, '127.0.0.1', fatto));
  const { port } = s.address();
  await new Promise((fatto) => s.close(fatto));
  return port;
}

async function avvia(t, prefisso, envInPiu = {}) {
  const radice = cartellaDiProva(prefisso);
  const temp = join(radice, 'temp');
  for (const d of [temp, join(radice, 'workspace'), join(radice, 'sessions', 'context', 'context.sqlite')]) mkdirSync(d, { recursive: true });
  const porta = await portaLibera();
  const env = {
    ...process.env,
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_TOKEN: '',
    TALOS_HARNESS_UI_PROJECT_DIRS: join(radice, 'workspace'), TALOS_HARNESS_UI_SESSIONS_DIR: join(radice, 'sessions'),
    TALOS_DESKTOP_DATA_DIR: join(radice, 'desktop'), TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_HARNESS_UI_KEYRING_SCOPE: '', TALOS_SCRATCH_DIR: join(radice, 'scratch'),
    TEMP: temp, TMP: temp, TMPDIR: temp, ...envInPiu,
  };
  const figlio = spawn(process.execPath, ['--unhandled-rejections=warn', 'server.mjs', '--senza-gettone=prove'], { cwd: RADICE, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  t.after(() => { if (figlio.exitCode === null) figlio.kill(); });
  const uscita = { testo: '' };
  figlio.stderr.on('data', (c) => { uscita.testo += c; });
  figlio.stdout.on('data', (c) => { uscita.testo += c; });
  return { figlio, porta, uscita };
}

test('AVVIO-CONTESTO-01 — di serie, archivio del contesto non apribile: il server ascolta col motore spento, senza promesse non gestite', async (t) => {
  const { figlio, porta, uscita } = await avvia(t, 'talos-avvio-contesto-serie-');
  let risposta = null;
  for (let i = 0; i < 300 && !risposta; i++) {
    if (figlio.exitCode !== null) assert.fail(`il server è uscito con ${figlio.exitCode}: ${uscita.testo.slice(-800)}`);
    try { risposta = await fetch(`http://127.0.0.1:${porta}/`, { signal: AbortSignal.timeout(500) }); } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  assert.ok(risposta, `il server non ha mai ascoltato: ${uscita.testo.slice(-800)}`);
  await new Promise((r) => setTimeout(r, 300));
  assert.match(uscita.testo, /\[context\] engine OFF for this run/u);
  assert.doesNotMatch(uscita.testo, NON_GESTITA);
});

test('AVVIO-CONTESTO-02 — con TALOS_CONTEXT_TRIAL lo stesso archivio ferma l avvio con codice 1, senza promesse non gestite', async (t) => {
  const { figlio, uscita } = await avvia(t, 'talos-avvio-contesto-prova-', {
    TALOS_CONTEXT_TRIAL: JSON.stringify({ sessionIds: ['prova-contesto'], models: [{ provider: 'openrouter', model: 'openai/gpt-4o-mini', windowTokens: 16384, responseReserve: 2048 }] }),
  });
  const codice = await new Promise((fatto) => {
    const tetto = setTimeout(() => fatto('ANCORA VIVO dopo 30 s'), 30_000);
    figlio.on('exit', (c) => { clearTimeout(tetto); fatto(c); });
  });
  assert.equal(codice, 1, `il server deve uscire: ${uscita.testo.slice(-800)}`);
  assert.match(uscita.testo, /Harness UI non avviabile/u);
  assert.doesNotMatch(uscita.testo, NON_GESTITA);
});
