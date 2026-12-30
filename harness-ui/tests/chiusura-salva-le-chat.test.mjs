/*
 * 22/12/2026 (0.2.11): closing TALOS on the PC saves the chats before the process exits. The REAL server runs as the shell starts it
 * (child-bootstrap.mjs, private channel) on a temporary store, with slow fake ports (fixtures/chiusura-lenta.mjs), and the test plays
 * the shell: it asks to close and kills at the shell's own limit. No window, no network, no real data.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import * as cicloDiVita from '../desktop/lifecycle.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { nomiInCoda } from './aiuto/server-come-il-guscio.mjs';

const radice = resolve(fileURLToPath(new URL('../', import.meta.url)));
const daFile = (...pezzi) => pathToFileURL(join(radice, ...pezzi)).href;
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));
const TETTO_DEL_GUSCIO = cicloDiVita.TETTO_CHIUSURA_MS ?? 5_000;
const SALVATE = '[session-store] spegnimento:';
const SCADUTO = 'flush scaduto';

async function avvia(t, lentezza) {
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
      TALOS_RESUME_DIAGNOSTICS_DIR: join(cartella, 'diagnostica'), TALOS_DESKTOP_DATA_DIR: join(cartella, 'desktop'), TALOS_PROVA_CHIUSURA: JSON.stringify(lentezza),
    } });
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${token}\n`);
  let log = ''; let inizio = null; let salvateDopo = null; let uscito = false;
  const senti = (d) => { log += d; if (inizio !== null && salvateDopo === null && log.includes(SALVATE)) salvateDopo = Math.round(performance.now() - inizio); };
  figlio.stdout.on('data', senti); figlio.stderr.on('data', senti);
  const uscita = new Promise((ok) => figlio.once('close', (codice, segnale) => { uscito = true; ok({ codice, segnale }); }));
  t.after(async () => { if (!uscito) figlio.kill(); await uscita; await rimuoviCartellaDiProvaAttesa(cartella); });
  const base = `http://127.0.0.1:${porta}`;
  const headers = { Cookie: `talos_token=${token}`, Origin: base, 'Content-Type': 'application/json' };
  let pronto = false;
  for (let i = 0; i < 400 && !pronto && !uscito; i += 1) {
    try { pronto = (await (await fetch(`${base}/api/v1/health`, { headers, signal: AbortSignal.timeout(500) })).json()).data?.status === 'ok'; } catch { /* not yet */ }
    if (!pronto) await attendi(100);
  }
  assert.ok(pronto, `the server never became ready:\n${log.slice(-2000)}`);
  const stato = [];
  const s = {
    log: () => log, stato,
    /** One line for the chat journal, through the real route. The answer is not awaited: it comes when the disk has the line. */
    scrivi: (nome) => { void fetch(`${base}/api/v1/sessions/sessione-prova/rename`, { method: 'POST', headers, body: JSON.stringify({ nome }) }).then((r) => stato.push(r.status), () => stato.push('caduta')); },
    righe: () => readFileSync(diario, 'utf8').trim().split('\n').map((r) => JSON.parse(r)).filter((r) => r.tipo === 'nome-sessione').map((r) => r.nome),
    /** The resume diagnostics say on disk that they were flushed. */
    diagnosticaSalvata: () => readdirSync(join(cartella, 'diagnostica')).filter((giro) => giro.startsWith('run-')).some((giro) => readFileSync(join(cartella, 'diagnostica', giro, 'events.jsonl'), 'utf8').includes('"recorder-flush"')),
    /** Every journal line that carries one of the new names: the name itself and its event. */
    nuove: () => readFileSync(diario, 'utf8').split('\n').filter((r) => /"riga \d"/u.test(r)).length,
    chiudi: async () => {
      inizio = performance.now();
      figlio.send({ tipo: 'chiudi' });
      const forza = setTimeout(() => figlio.kill(), TETTO_DEL_GUSCIO);
      const { codice, segnale } = await uscita; clearTimeout(forza);
      const esito = { uscitaMs: Math.round(performance.now() - inizio), salvateDopo, codice, segnale };
      console.log('MISURA', JSON.stringify({ lentezza, ...esito, risposte: stato, righe: s.righe().length, nuove: s.nuove(), avviso: log.includes(SCADUTO) }));
      return esito;
    },
  };
  return s;
}

test('CLOSE-NORMAL: with nothing slow the chats are saved and the process exits by itself, well under the limit', { timeout: 90_000 }, async (t) => {
  const s = await avvia(t, {});
  const e = await s.chiudi();
  assert.notEqual(e.salvateDopo, null, s.log().slice(-1500));
  assert.ok(e.uscitaMs < 4_000, `closing took ${e.uscitaMs} ms`); // 54 ms here; the defect waits for the 4.5 s of the slow resources or for the child's own timer (9.5 s)
  assert.equal(e.codice, 0);
});

test('CLOSE-SLOW-RESOURCE: a model that takes 6 s to unload does not hold back the saving, nor a line written meanwhile', { timeout: 90_000 }, async (t) => {
  const s = await avvia(t, { risorsaMs: 6_000, discoMs: 700 }); // the line written at 4 s is on disk at 4.7 s, after the slow ones have had their time
  s.scrivi('prima');
  await nomiInCoda(s.log, 1);
  const chiusa = s.chiudi();
  await attendi(4_000);
  s.scrivi('durante');
  const e = await chiusa;
  // Saved before the line of the fourth second: 1.3 s here, nearly all of it the slow disk of the scene. The defect waits for the resource, 4.5 s or more.
  assert.ok(e.salvateDopo !== null && e.salvateDopo < 4_000, `saved after ${e.salvateDopo} ms`);
  assert.deepEqual(s.righe(), ['prima', 'durante']);
  assert.equal(e.segnale, null, 'the shell did not have to kill it');
});

test('CLOSE-REMOTE-HANGS: a remote that never stops does not hold back the saving, and the process still exits by itself', { timeout: 90_000 }, async (t) => {
  const s = await avvia(t, { remotoMai: true });
  const e = await s.chiudi();
  // 7 ms and 4.5 s here (the time the remote is given); the defect saves only after those 4.5 s, or leaves at the child's own timer (9.5 s).
  assert.ok(e.salvateDopo !== null && e.salvateDopo < 4_000, `saved after ${e.salvateDopo} ms`);
  assert.ok(e.uscitaMs < 9_000, `closing took ${e.uscitaMs} ms`);
  assert.equal(e.segnale, null);
});

/* These scenes take 7 to 9 s of the 10 s the shell gives. A shared runner that stalls for a moment eats the rest (GitHub, 30/12: 16 lines
   of 20, exit at 10,046 ms): the scene is played again, up to three times. A closing that really fails, fails every time. */
async function finoATre(t, lentezza, nomi, riuscita) {
  let s; let e;
  for (let volta = 1; volta <= 3; volta += 1) {
    s = await avvia(t, lentezza);
    for (const nome of nomi) s.scrivi(nome);
    await nomiInCoda(s.log, nomi.length);
    e = await s.chiudi();
    let bene = false;
    try { bene = riuscita(s); } catch { /* a file the killed process never wrote */ }
    if (bene && e.segnale === null && e.uscitaMs < TETTO_DEL_GUSCIO) break;
    console.log('MISURA ripetuta', JSON.stringify({ volta, uscitaMs: e.uscitaMs, segnale: e.segnale, nuove: s.nuove() }));
  }
  return { s, e };
}

test('CLOSE-SLOW-DISK: ten renames in the queue (two journal lines each) and a disk that takes 350 ms a line: all twenty are on disk', { timeout: 180_000 }, async (t) => {
  const nomi = Array.from({ length: 10 }, (_, i) => `riga ${i}`);
  const { s, e } = await finoATre(t, { discoMs: 350 }, nomi, (scena) => scena.nuove() === 20 && !scena.log().includes(SCADUTO));
  assert.equal(s.nuove(), 20, `${s.nuove()} of 20 on disk, exit after ${e.uscitaMs} ms`);
  assert.deepEqual(s.righe().sort(), nomi);
  assert.equal(s.log().includes(SCADUTO), false);
});

test('CLOSE-DISK-STUCK: when the time really ends, the log says so before the process exits by itself', { timeout: 180_000 }, async (t) => {
  const { s, e } = await finoATre(t, { discoMai: true }, ['mai'], (scena) => scena.log().includes(SCADUTO));
  assert.ok(s.log().includes(SCADUTO), `no warning in the log, exit after ${e.uscitaMs} ms`);
  assert.equal(e.segnale, null, 'the process leaves before the shell kills it');
  assert.ok(e.uscitaMs < TETTO_DEL_GUSCIO);
});

for (const [nome, lentezza] of [['CLOSE-DEAF-MCP: a deaf MCP server', { mcpSordo: true, discoMs: 700, diagnosticaMs: 200 }], ['CLOSE-SLOW-MODEL-DIAG: a model that takes 6 s to unload', { risorsaMs: 6_000, discoMs: 700 }]]) {
  test(`${nome} does not cost the resume diagnostics, and the chats are saved first`, { timeout: 180_000 }, async (t) => {
    const { s, e } = await finoATre(t, lentezza, ['prima'], (scena) => scena.righe().length === 1 && scena.diagnosticaSalvata() && !scena.log().includes(SCADUTO));
    assert.deepEqual(s.righe(), ['prima'], `exit after ${e.uscitaMs} ms`);
    assert.equal(s.log().includes(SCADUTO), false);
    assert.equal(s.diagnosticaSalvata(), true, `the diagnostics are not flushed, exit after ${e.uscitaMs} ms`);
    assert.equal(e.segnale, null, 'the process leaves before the shell kills it');
    assert.ok(e.uscitaMs < TETTO_DEL_GUSCIO);
  });
}

test('CLOSE-ONE-LIMIT: the shell, the child and the server take their time from the same value', () => {
  assert.match(readFileSync(join(radice, 'desktop', 'main.mjs'), 'utf8'), /handle\.proc\.kill\(\); \} catch \{[^}]*\} \}, TETTO_CHIUSURA_MS\)/u);
  const avvio = readFileSync(join(radice, 'desktop', 'child-bootstrap.mjs'), 'utf8');
  assert.match(avvio, /const entroMs = chiesto > 0 && chiesto < USCITA_FIGLIO_MS \? chiesto : USCITA_FIGLIO_MS;/u); // shorter only at the end of the Windows session
  assert.match(avvio, /setTimeout\(\(\) => process\.exit\(0\), entroMs\)/u);
  assert.match(avvio, /process\.emit\('SIGTERM', \{ entroMs \}\)/u);
});

test('CLOSE-ORDER: the automation and workflow schedulers are stopped before the registry closes (F3-41b)', () => {
  const server = readFileSync(join(radice, 'server.mjs'), 'utf8');
  const registro = server.indexOf('sessionRegistry.chiudi({');
  for (const fermo of ['automationScheduler.ferma()', 'workflowRuntime.scheduler.ferma()']) {
    const dove = server.lastIndexOf(fermo);
    assert.ok(dove > server.indexOf('const shutdown = async') && dove < registro, fermo);
  }
});
