/*
 * The REAL server started as the desktop shell starts it (child-bootstrap.mjs, private channel) on a temporary store with one fake chat and
 * the slow fake ports of fixtures/chiusura-lenta.mjs. For the tests of the closing: no window, no network, no real data.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { rimuoviCartellaDiProvaAttesa } from './rimuovi-cartella-di-prova.mjs';

export const radice = resolve(fileURLToPath(new URL('../../', import.meta.url)));
export const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
const daFile = (...pezzi) => pathToFileURL(join(radice, ...pezzi)).href;

/** Waits until `quante` names are in the write queue of the server (the signal of fixtures/chiusura-lenta.mjs), not a fixed time. */
export async function nomiInCoda(log, quante) {
  const arrivati = () => log().split('[scene] name in the queue').length - 1;
  for (const fine = Date.now() + 30_000; Date.now() < fine && arrivati() < quante;) await attendi(10);
  assert.equal(arrivati(), quante, `names in the queue:\n${log().slice(-1500)}`);
}

export async function avviaServerComeIlGuscio(t, lentezza) {
  const cartella = await mkdtemp(join(tmpdir(), 'tchs-'));
  const casa = join(cartella, 'casa');
  await mkdir(join(casa, 'workspace'), { recursive: true });
  const sonda = createServer(); await new Promise((ok) => sonda.listen(0, '127.0.0.1', ok));
  const porta = sonda.address().port; await new Promise((ok) => sonda.close(ok));
  const token = randomBytes(24).toString('hex');
  const diario = join(cartella, 'sessione-prova.jsonl');
  await writeFile(diario, [
    { tipo: 'intestazione', sessionId: 'sessione-prova', taskId: 'fixture', cartella: join(casa, 'workspace'), task: { consegna: 'ciao' }, modello: 'fixture/no-inference', avviataAlle: '2026-12-22T09:00:00.000Z' },
    { type: 'RunStarted', _sequenza: 1 },
    { tipo: 'messaggi-finali', versioneGiro: 1, messaggiFinali: [{ role: 'user', content: 'ciao' }, { role: 'assistant', content: 'ciao a te' }] },
    { type: 'RunFinished', _sequenza: 2 },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  const figlio = spawn(process.execPath, ['--import', daFile('desktop', 'child-bootstrap.mjs'), '--import', daFile('tests', 'fixtures', 'chiusura-lenta.mjs'), 'server.mjs'], {
    cwd: radice, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe', 'ipc'], env: {
      ...process.env, HOME: casa, USERPROFILE: casa, APPDATA: join(casa, 'appdata'), LOCALAPPDATA: join(casa, 'locale'), GIT_CONFIG_GLOBAL: join(casa, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
      TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin', TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_SCRATCH_DIR: join(cartella, 'scratch'),
      TALOS_HARNESS_UI_SESSIONS_DIR: cartella, TALOS_HARNESS_UI_PROJECT_DIRS: join(casa, 'workspace'), TALOS_HARNESS_UI_WORKFLOW_DIR: join(cartella, 'workflows'),
      TALOS_DESKTOP_DATA_DIR: join(cartella, 'desktop'), TALOS_PROVA_CHIUSURA: JSON.stringify(lentezza),
    } });
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${token}\n`);
  let log = ''; let uscito = false;
  const senti = (d) => { log += d; };
  figlio.stdout.on('data', senti); figlio.stderr.on('data', senti);
  const uscita = new Promise((ok) => figlio.once('close', (codice, segnale) => { uscito = true; ok({ codice, segnale }); }));
  t.after(async () => { if (!uscito) figlio.kill(); await uscita; await rimuoviCartellaDiProvaAttesa(cartella); });
  const base = `http://127.0.0.1:${porta}`;
  const headers = { Cookie: `talos_token=${token}`, Origin: base, 'Content-Type': 'application/json' };
  const sano = async () => { try { return (await (await fetch(`${base}/api/v1/health`, { headers, signal: AbortSignal.timeout(500) })).json()).data?.status === 'ok'; } catch { return false; } };
  let pronto = false;
  for (let i = 0; i < 400 && !pronto && !uscito; i += 1) {
    pronto = await sano();
    if (!pronto) await attendi(100);
  }
  assert.ok(pronto, `the server never became ready:\n${log.slice(-2000)}`);
  const stato = [];
  return {
    figlio, uscita, cartella, sano, stato, log: () => log,
    /** One line for the chat journal, through the real route. The answer comes when the disk has the line: the caller may not wait for it. */
    scrivi: (nome) => fetch(`${base}/api/v1/sessions/sessione-prova/rename`, { method: 'POST', headers, body: JSON.stringify({ nome }) }).then((r) => stato.push(r.status), () => stato.push('caduta')),
    righe: () => readFileSync(diario, 'utf8').trim().split('\n').map((r) => JSON.parse(r)).filter((r) => r.tipo === 'nome-sessione').map((r) => r.nome),
    /** Every journal line that carries one of the new names: the name itself and its event. */
    nuove: () => readFileSync(diario, 'utf8').split('\n').filter((r) => /"riga \d"/u.test(r)).length,
  };
}
