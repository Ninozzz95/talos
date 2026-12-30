// @ts-check
/**
 * EV-1, lotto E, cablaggio di `server.mjs` (decisione del giudice del 14/12 su EVB-03: inversione della dipendenza).
 * - la porta del nucleo (`src/porta-evoluzione.mjs`): vuota di serie, si registra una volta sola e solo con porte accese;
 * - il punto di registrazione (`src/evoluzione/avvio-desktop.mjs`): registra solo a Evolution accesa, un errore non registra;
 * - il guscio (`desktop/runtime.mjs`, `creaAvvioFiglio`): il figlio lo carica con `--import`, prima del server, solo se il file c'è;
 * - il server vero: registrato, `/api/v1/creazioni` risponde; senza registrazione è il 404 di una rotta inventata, come prima.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { registraSeAccesa } from '../src/evoluzione/avvio-desktop.mjs';
import { creaAvvioFiglio } from '../desktop/runtime.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const RADICE = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORTA_URL = pathToFileURL(path.join(RADICE, 'src', 'porta-evoluzione.mjs')).href;
const INTERRUTTORE_URL = pathToFileURL(path.join(RADICE, 'src', 'evoluzione', 'interruttore.mjs')).href;
const AVVIO_URL = pathToFileURL(path.join(RADICE, 'src', 'evoluzione', 'avvio-desktop.mjs')).href;
let caso = 0;
/** Una porta nuova per ogni prova: lo stesso file con una domanda diversa è un modulo diverso. */
const portaNuova = () => import(`${PORTA_URL}?caso=${++caso}`);
const accese = () => ({ acceso: true, perHttp: { creazioni: { prefisso: '/x', rispondi: () => null } }, perNucleo: { riduciCartaFn: () => null }, perRemoto: {} });
const dormi = (ms) => new Promise((r) => { setTimeout(r, ms); });

test('EV1E-CB-01 la porta: vuota di serie, una sola registrazione, solo porte accese', async () => {
  const p = await portaNuova();
  assert.deepEqual(p.porteEvoluzione(), { acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} });
  assert.throws(() => p.registraPorteEvoluzione({ acceso: false, perHttp: { creazioni: {} } }), TypeError);
  assert.throws(() => p.registraPorteEvoluzione(null), TypeError);
  assert.throws(() => p.registraPorteEvoluzione({ acceso: 'true' }), TypeError);
  assert.equal(p.porteEvoluzione().acceso, false, 'un rifiuto non registra niente');
  const a = accese();
  p.registraPorteEvoluzione(a);
  const letto = p.porteEvoluzione();
  assert.equal(letto.acceso, true);
  assert.equal(letto.perHttp.creazioni, a.perHttp.creazioni);
  assert.equal(letto.perNucleo.riduciCartaFn, a.perNucleo.riduciCartaFn);
  assert.deepEqual(letto.perRemoto, {});
  assert.throws(() => p.registraPorteEvoluzione(accese()), /già registrate/u, 'una volta sola');
  assert.equal(p.porteEvoluzione().perHttp.creazioni, a.perHttp.creazioni, 'la seconda non sostituisce la prima');
  const q = await portaNuova();
  q.registraPorteEvoluzione({ acceso: true, perHttp: [1], perNucleo: null });
  assert.deepEqual(q.porteEvoluzione(), { acceso: true, perHttp: {}, perNucleo: {}, perRemoto: {} }, 'forme strane diventano oggetti vuoti');
});

test('EV1E-CB-02 il punto di registrazione: registra solo a Evolution accesa', async () => {
  const fatte = [];
  const registra = (x) => fatte.push(x);
  const a = accese();
  let chiesto;
  assert.equal(await registraSeAccesa({ porte: async (o) => { chiesto = o; return a; }, registra, env: { TALOS_DESKTOP_DATA_DIR: 'C:/T/finta' } }), true);
  assert.deepEqual(fatte, [a]);
  assert.equal(chiesto.acceso(), false, 'la scelta della persona, finché non c è lo schermo, è spenta');
  assert.deepEqual(chiesto.env, { TALOS_DESKTOP_DATA_DIR: 'C:/T/finta' });
  fatte.length = 0;
  assert.equal(await registraSeAccesa({ porte: async () => ({ acceso: false, perHttp: {}, perNucleo: {}, perRemoto: {} }), registra }), false);
  assert.equal(await registraSeAccesa({ porte: async () => { throw new Error('rotto'); }, registra }), false, 'un errore spegne');
  assert.equal(await registraSeAccesa({ porte: async () => undefined, registra }), false);
  assert.deepEqual(fatte, [], 'spenta: nessuna registrazione');
  /* di serie: la costante del codice è spenta, anche con la cartella del PC */
  assert.equal(await registraSeAccesa({ registra, env: { TALOS_DESKTOP_DATA_DIR: 'C:/T/finta' } }), false);
  assert.deepEqual(fatte, []);
});

test('EV1E-CB-03 il guscio carica il punto di registrazione con --import, prima del server, solo se il file c è', () => {
  const base = { execPath: process.execPath, port: 45678, token: 'a'.repeat(64), reportFile: path.join(tmpdir(), 'r.json'), dataDir: path.join(tmpdir(), 'd'), env: {}, evoluzione: true }; // revisione fusione 029, punto 2: solo a Evolution accesa (spenta: EVV-D3)
  const vero = creaAvvioFiglio({ ...base, percorsi: { root: RADICE, server: path.join(RADICE, 'server.mjs'), bootstrap: path.join(RADICE, 'desktop', 'child-bootstrap.mjs') } });
  const i = vero.args.indexOf(AVVIO_URL);
  assert.ok(i > 0, JSON.stringify(vero.args));
  assert.equal(vero.args[i - 1], '--import');
  assert.equal(vero.args.at(-1), path.join(RADICE, 'server.mjs'), 'il server resta l ultimo');
  assert.ok(vero.args.indexOf(pathToFileURL(path.join(RADICE, 'desktop', 'child-bootstrap.mjs')).href) < i, 'dopo il bootstrap');
  const finta = mkdtempSync(path.join(tmpdir(), 'talos-ev1e-cb-'));
  const senza = creaAvvioFiglio({ ...base, percorsi: { root: finta, server: path.join(finta, 'server.mjs'), bootstrap: path.join(finta, 'child-bootstrap.mjs') } });
  assert.equal(senza.args.filter((x) => x === '--import').length, 2, 'un albero senza Evolution: solo bootstrap e guardia, come prima');
  assert.ok(!senza.args.some((x) => /evoluzione/u.test(x)));
});

const portaLibera = () => new Promise((r, e) => {
  const s = createServer();
  s.once('error', e);
  s.listen(0, '127.0.0.1', () => { const { port } = /** @type {any} */ (s.address()); s.close(() => r(port)); });
});

/** Il server vero del ramo, con o senza un preload di prova che registra porte ACCESE (la costante passata come nelle prove dell'interruttore). */
async function avvia(t, { registrata }) {
  const radice = mkdtempSync(path.join(tmpdir(), 'talos-ev1e-srv-'));
  for (const d of ['casa', 'sessions', 'workspace', 'desktop', 'scratch', 'workflows']) mkdirSync(path.join(radice, d), { recursive: true });
  const casa = path.join(radice, 'casa');
  const porta = await portaLibera();
  const gettone = `ev1${'c'.repeat(41)}`;
  const env = { ...process.env, APPDATA: path.join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(casa, 'AppData', 'Local'), USERPROFILE: casa, HOME: casa,
    TEMP: path.join(radice, 'scratch'), TMP: path.join(radice, 'scratch'),
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SESSIONS_DIR: path.join(radice, 'sessions'),
    TALOS_HARNESS_UI_PROJECT_DIRS: path.join(radice, 'workspace'), TALOS_HARNESS_UI_WORKFLOW_DIR: path.join(radice, 'workflows'),
    TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: path.join(radice, 'scratch'), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_DESKTOP_DATA_DIR: path.join(radice, 'desktop') };
  for (const k of ['TALOS_HARNESS_UI_TOKEN', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_OWNER_RUNTIME_MODULE',
    'https_proxy', 'http_proxy', 'HTTPS_PROXY', 'HTTP_PROXY', 'NODE_OPTIONS']) delete env[k];
  const args = [];
  if (registrata) {
    const preload = path.join(radice, 'registra-prova.mjs');
    writeFileSync(preload, [
      `import { registraPorteEvoluzione } from ${JSON.stringify(PORTA_URL)};`,
      `import { _porteConLaCostante } from ${JSON.stringify(INTERRUTTORE_URL)};`,
      'registraPorteEvoluzione(await _porteConLaCostante(true, { acceso: () => true, env: process.env }));',
      '',
    ].join('\n'));
    args.push('--import', pathToFileURL(preload).href);
  }
  const figlio = spawn(process.execPath, ['--max-old-space-size=8192', ...args, 'server.mjs'], { cwd: RADICE, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const uscita = new Promise((r) => { figlio.once('exit', r); });
  let scritto = '';
  figlio.stdout.on('data', (c) => { scritto += c; });
  figlio.stderr.on('data', (c) => { scritto += c; });
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${gettone}\n`);
  t.after(async () => {
    if (figlio.exitCode === null && figlio.signalCode === null) { figlio.kill(); await Promise.race([uscita, dormi(15_000)]); }
    await rimuoviCartellaDiProvaAttesa(radice);
  });
  for (let i = 0; i < 1200 && figlio.exitCode === null && !/Harness UI disponibile/u.test(scritto); i += 1) await dormi(50);
  assert.match(scritto, /Harness UI disponibile/u, `il server non è partito:\n${scritto.slice(-1500)}`);
  const base = `http://127.0.0.1:${porta}`;
  return async (percorso, method = 'GET') => {
    const r = await fetch(base + percorso, { method, signal: AbortSignal.timeout(8_000), headers: { origin: base, 'sec-fetch-site': 'same-origin', Cookie: `talos_token=${gettone}` } });
    const testo = await r.text();
    let corpo; try { corpo = JSON.parse(testo); } catch { corpo = testo; }
    return { stato: r.status, allow: r.headers.get('allow'), corpo };
  };
}

/** Il corpo senza l'ora: due 404 si confrontano a parte il momento. */
const senzaOra = (c) => JSON.parse(JSON.stringify(c, (k, v) => (/^(?:timestamp|ts|at|time|ora|generatedAt)$/iu.test(k) ? '<ora>' : v)));

test('EV1E-CB-04 server vero, porte accese e registrate: le rotte delle creazioni rispondono', { timeout: 90_000 }, async (t) => {
  const chiedi = await avvia(t, { registrata: true });
  const elenco = await chiedi('/api/v1/creazioni');
  assert.equal(elenco.stato, 200, JSON.stringify(elenco.corpo));
  assert.deepEqual(elenco.corpo?.data?.creazioni, []);
  const metodo = await chiedi('/api/v1/creazioni', 'DELETE');
  assert.deepEqual([metodo.stato, metodo.corpo?.error?.code], [405, 'METHOD_NOT_ALLOWED'], 'risponde la rotta delle creazioni, non quella inventata');
  assert.ok(metodo.allow, 'con i metodi ammessi');
  assert.equal((await chiedi('/api/v1/inventato-ev1', 'DELETE')).stato, 404);
});

test('EV1E-CB-05 server vero senza registrazione: nessuna rotta delle creazioni, come una rotta inventata', { timeout: 90_000 }, async (t) => {
  const chiedi = await avvia(t, { registrata: false });
  const inventata = await chiedi('/api/v1/inventato-ev1');
  assert.equal(inventata.stato, 404);
  for (const r of ['/api/v1/creazioni', '/api/v1/creazioni/crz_nessuna01']) {
    const c = await chiedi(r);
    assert.equal(c.stato, 404, r);
    assert.deepEqual(senzaOra(c.corpo), senzaOra(inventata.corpo), `${r} risponde come una rotta inventata`);
  }
  const [d, di] = [await chiedi('/api/v1/creazioni', 'DELETE'), await chiedi('/api/v1/inventato-ev1', 'DELETE')];
  assert.deepEqual([d.stato, d.allow, senzaOra(d.corpo)], [di.stato, di.allow, senzaOra(di.corpo)], 'nessun 405 delle creazioni');
});
