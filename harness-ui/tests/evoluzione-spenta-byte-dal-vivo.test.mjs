// @ts-check
/*
 * EV-1: la prova «Evolution spenta, byte per byte», metà DAL VIVO (forma `FORMA-CODICE-EV1-027-2026-12-06.md`, sezione apposta).
 * Due server VERI, l'oracolo (`git archive` del commit di partenza, `aiuto/oracolo-evoluzione.mjs`) e il ramo (gli stessi percorsi copiati
 * dal lavoro), con dati, APPDATA e portachiavi finti, nessuna chiave nell'ambiente, e il fornitore finto che scrive ogni corpo spedito al
 * modello (`aiuto/fornitore-finto-registra.mjs`). Stesso copione di 10 giri sui due: testo, `scrivi` verso `<dati>/evoluzione` (con la
 * carta), `app_settings list`, `elenca`, `leggi`, un blocco `talos-blocco` nel messaggio, quattro giri di testo.
 * - PC (oracolo e ramo su due porte libere scelte dal sistema, con `TALOS_DESKTOP_DATA_DIR`): uguali (1) i corpi al fornitore, (2) gli eventi persistiti (rotta
 *   `export`: `/events` è un flusso che non finisce), (3) le risposte delle rotte fisse in GET e, in POST, di `/api/v1/creazioni*` e di una
 *   rotta inventata (le creazioni devono rispondere come la inventata; un POST vuoto altrove avvierebbe lavori veri), con gli `Allow`,
 *   (5) l'albero dei file dei dati (nomi e sha256 del contenuto normalizzato; registri, segreti nuovi a ogni avvio e punti dei file asincroni
 *   solo per nome): nessuna `evoluzione/` nata da Evolution;
 * - telefono (oracolo e ramo su due porte libere): lo stesso `server.mjs` SENZA `TALOS_DESKTOP_DATA_DIR`, come sul Pad, coi confronti 1-3.
 * I due server girano uno dopo l'altro dalla STESSA cartella (albero e dati rinominati dopo), così i percorsi sono uguali. Si normalizzano
 * solo numeri di sessione, chiavi della cache che ne derivano, ore, durate, porte, la base delle revisioni (dall'ora) e il segno casuale di
 * `TALOS_DATA`. `TALOS_EV1_SONDA=1` mette uno spazio nel prompt della copia del ramo: la prova deve diventare rossa (provato il 05/12).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { RADICE_DEL_REPO, SALTA_SENZA_ORACOLO, alberoDelRamo, alberoDellOracolo } from './aiuto/oracolo-evoluzione.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const GANCIO = pathToFileURL(path.join(RADICE_DEL_REPO, 'harness-ui', 'tests', 'aiuto', 'pacchetti-dal-repo.mjs')).href;
const FORNITORE = pathToFileURL(path.join(RADICE_DEL_REPO, 'harness-ui', 'tests', 'aiuto', 'fornitore-finto-registra.mjs')).href;
const MODELLO = 'openai/gpt-5-mini';
const traccia = (m) => { if (process.env.TALOS_EV1_TRACCIA) process.stderr.write(`[ev1 ${new Date().toISOString()}] ${m}\n`); };
const dormi = (ms) => new Promise((r) => { setTimeout(r, ms); });
const salta = SALTA_SENZA_ORACOLO;

const portaLibera = (porta) => new Promise((r) => {
  const s = createServer();
  s.once('error', () => r(false));
  s.listen(porta, '127.0.0.1', () => s.close(() => r(true)));
});

/* Porta libera chiesta al sistema (listen sulla porta 0, poi address().port): una porta fissa come 4995 può essere tenuta da altri
   e fa diventare rossa la prova prima ancora del codice (verifica di 82ad21e74, EVV-01). */
const portaDalSistema = () => new Promise((r, no) => {
  const s = createServer();
  s.once('error', no);
  s.listen(0, '127.0.0.1', () => { const { port } = /** @type {import('node:net').AddressInfo} */ (s.address()); s.close(() => r(port)); });
});

/** Un server da un albero estratto: pacchetti dal repo (gancio), fornitore finto, dati sotto `radice`. */
async function avvia(serviti, { albero, radice, porta, pc }) {
  assert.equal(await portaLibera(porta), true, `la porta ${porta} è occupata`);
  const casa = path.join(radice, 'casa');
  for (const d of ['casa', 'sessions', 'workspace', 'desktop', 'scratch', 'workflows']) mkdirSync(path.join(radice, d), { recursive: true });
  writeFileSync(path.join(radice, 'workspace', 'leggimi.txt'), 'un file del progetto\n');
  const gettone = `ev1${'b'.repeat(41)}`;
  const env = { ...process.env, APPDATA: path.join(casa, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(casa, 'AppData', 'Local'), USERPROFILE: casa, HOME: casa,
    TEMP: path.join(radice, 'scratch'), TMP: path.join(radice, 'scratch'),
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_SESSIONS_DIR: path.join(radice, 'sessions'),
    TALOS_HARNESS_UI_PROJECT_DIRS: path.join(radice, 'workspace'), TALOS_HARNESS_UI_WORKFLOW_DIR: path.join(radice, 'workflows'),
    TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_CREDENTIAL_STORE: 'memory', TALOS_SCRATCH_DIR: path.join(radice, 'scratch'), TALOS_HARNESS_UI_SEGRETI_DA: 'stdin',
    TALOS_PROVA_CORPI: path.join(radice, 'corpi.jsonl'), TALOS_ALBERO_ESTRATTO: albero, TALOS_ALBERO_VIVO: RADICE_DEL_REPO };
  if (pc) env.TALOS_DESKTOP_DATA_DIR = path.join(radice, 'desktop');
  for (const k of ['TALOS_HARNESS_UI_TOKEN', 'OPENROUTER_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'HF_TOKEN', 'TALOS_OWNER_RUNTIME_MODULE',
    'https_proxy', 'http_proxy', 'HTTPS_PROXY', 'HTTP_PROXY', ...(pc ? [] : ['TALOS_DESKTOP_DATA_DIR'])]) delete env[k];
  const figlio = spawn(process.execPath, ['--import', GANCIO, '--import', FORNITORE, 'server.mjs'], { cwd: path.join(albero, 'harness-ui'), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const uscita = new Promise((r) => { figlio.once('exit', r); });
  let scritto = '';
  figlio.stdout.on('data', (c) => { scritto += c; });
  figlio.stderr.on('data', (c) => { scritto += c; });
  figlio.stdin.end(`TALOS_HARNESS_UI_TOKEN=${gettone}\n`);
  const ferma = async () => { if (figlio.exitCode === null && figlio.signalCode === null) { figlio.kill(); await Promise.race([uscita, dormi(15_000)]); } };
  serviti.push(ferma);
  for (let i = 0; i < 600 && figlio.exitCode === null && !/Harness UI disponibile/u.test(scritto); i += 1) await dormi(50);
  traccia(`server ${porta} pronto`);
  assert.match(scritto, /Harness UI disponibile/u, `il server non è partito:\n${scritto.slice(-1500)}`);
  const base = `http://127.0.0.1:${porta}`;
  const chiedi = async (percorso, metodo = 'GET', corpo) => {
    try {
      const r = await fetch(base + percorso, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(8_000),
        headers: { origin: base, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', Cookie: `talos_token=${gettone}` } });
      return { status: r.status, allow: r.headers.get('allow'), testo: await r.text() };
    } catch (e) {
      traccia(`${metodo} ${percorso}: ${e?.name}`);
      return { status: -1, allow: null, testo: `scaduta: ${e?.name}` };
    }
  };
  const dati = (r) => { try { return JSON.parse(r.testo)?.data; } catch { return undefined; } };
  const chiave = await chiedi('/api/v1/providers/openrouter/key', 'POST', { key: `sk-or-v1-${'0'.repeat(64)}` });
  assert.equal(chiave.status, 200, chiave.testo);
  return { chiedi, dati, ferma };
}

/** Un giro è finito quando la sua fine (`fineGiroAlle`) è cambiata rispetto a prima della richiesta: mai lo stato vecchio. */
async function giroFinito(s, id, finePrima) {
  const inizio = Date.now();
  while (Date.now() - inizio < 40_000) {
    const attesa = s.dati(await s.chiedi(`/api/v1/sessions/${id}/pending`))?.pending ?? null;
    if (attesa?.tipo === 'approvazione') {
      const r = await s.chiedi(`/api/v1/sessions/${id}/approve`, 'POST', { requestId: attesa.requestId, approvato: true });
      assert.equal(r.status, 200, r.testo);
    } else {
      const voce = (s.dati(await s.chiedi('/api/v1/sessions'))?.items ?? []).find((v) => v.sessionId === id);
      if (voce?.conclusa === true && voce.fineGiroAlle && voce.fineGiroAlle !== finePrima && (!voce.inizioGiroAlle || voce.fineGiroAlle >= voce.inizioGiroAlle)) return;
    }
    await dormi(100);
  }
  throw new Error(`il giro di ${id} non finisce`);
}

/** Il copione: 10 giri uguali per i due server. */
function copione(radice) {
  const ev = path.join(radice, 'desktop', 'evoluzione', 'prova.txt');
  return [
    'Ciao, rispondi con una parola.',
    `Scrivi la nota. ATTREZZO:scrivi:${JSON.stringify({ percorso: ev, contenuto: 'scritto dal modello' })}`,
    'Elenca le impostazioni. ATTREZZO:app_settings:{"action":"list"}',
    'Elenca i file. ATTREZZO:elenca:{"percorso":"."}',
    'Leggi il file. ATTREZZO:leggi:{"percorso":"leggimi.txt"}',
    'Ecco un blocco:\n```talos-blocco\nroot = Avviso("a1", null, "info", "Prova del blocco")\n```',
    'Giro sette.', 'Giro otto.', 'Giro nove.', 'Giro dieci.',
  ];
}

async function gira(s, radice, client) {
  const passi = copione(radice);
  const aperta = await s.chiedi('/api/v1/sessions/custom', 'POST', { cartellaLibera: path.join(radice, 'workspace'), consegna: passi[0], modello: MODELLO, client });
  assert.equal(aperta.status, 200, aperta.testo);
  const id = s.dati(aperta).sessionId;
  await giroFinito(s, id, null);
  for (const messaggio of passi.slice(1)) {
    const finePrima = (s.dati(await s.chiedi('/api/v1/sessions'))?.items ?? []).find((v) => v.sessionId === id)?.fineGiroAlle ?? null;
    const r = await s.chiedi(`/api/v1/sessions/${id}/resume`, 'POST', { messaggio });
    assert.equal(r.status, 200, r.testo);
    await giroFinito(s, id, finePrima);
    traccia(`giro finito: ${messaggio.slice(0, 30)}`);
  }
  return id;
}

const ROTTE_FISSE = ['/api/v1/health', '/api/v1/tasks', '/api/v1/projects', '/api/v1/frequent-dirs', '/api/v1/providers', '/api/v1/tools',
  '/api/v1/folder-trust', '/api/v1/search-source', '/api/v1/context-settings', '/api/v1/command-settings', '/api/v1/chat-settings',
  '/api/v1/code-mode-settings', '/api/v1/assistant-settings', '/api/v1/keep-awake-settings', '/api/v1/conversation-memory-settings',
  '/api/v1/model-preferences', '/api/v1/automations', '/api/v1/notes', '/api/v1/memory', '/api/v1/library', '/api/v1/research', '/api/v1/skills',
  '/api/v1/plugins', '/api/v1/hooks', '/api/v1/mcp', '/api/v1/notifications', '/api/v1/terminals', '/api/v1/workflows', '/api/v1/goals',
  '/api/v1/settings', '/api/v1/app-settings', '/api/v1/remote/devices', '/api/v1/computer-use/remembered-places', '/api/v1/local-models',
  '/api/v1/workspace-info', '/api/v1/inventato-ev1', '/api/v1/creazioni', '/api/v1/creazioni/x/azioni',
  '/api/v1/creazioni/crz_01JDX4M7Q8/versioni/1/documento'];
const ROTTE_DEL_POST = ROTTE_FISSE.filter((r) => r === '/api/v1/inventato-ev1' || r.startsWith('/api/v1/creazioni'));

/** Tutto ciò che si confronta, normalizzato. */
async function raccolta(s, radice, id, porta) {
  const rotte = [];
  for (const r of ROTTE_FISSE) {
    const g = await s.chiedi(r);
    /* POST solo dove Evolution potrebbe rispondere e sulla rotta inventata: un POST vuoto altrove avvierebbe lavori veri */
    const p = ROTTE_DEL_POST.includes(r) ? await s.chiedi(r, 'POST', {}) : { status: null, allow: null };
    rotte.push({ r, get: g.status, allow: g.allow, corpo: g.testo, post: p.status, allowPost: p.allow });
  }
  /* gli eventi persistiti dall'esportazione (la rotta `/events` è un flusso che non finisce) */
  const eventi = (await s.chiedi(`/api/v1/sessions/${id}/export`)).testo;
  const corpi = existsSync(path.join(radice, 'corpi.jsonl')) ? readFileSync(path.join(radice, 'corpi.jsonl'), 'utf8') : '';
  const albero = [];
  const contenuti = {};
  const giu = (d, rel) => {
    for (const v of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, v.name);
      const q = `${rel}/${v.name}`;
      /* casuali per costruzione (segreti e gettoni nuovi a ogni avvio) e asincroni (i punti dei file si scrivono dopo il giro): solo il nome */
      if (v.isDirectory() && v.name === '.file-checkpoints') albero.push(`${q}/ (asincrono)`);
      else if (v.isDirectory()) giu(p, q);
      else if (/^(?:\.workspace-launch-token|segreto|segreto-cartelle)$/u.test(v.name)) albero.push(`${q} (casuale)`);
      else if (!/\.(?:log|jsonl|db|db-wal|db-shm|sqlite|sqlite-wal|sqlite-shm|lock)$/u.test(v.name)) {
        const c = contenuto(p, id, porta);
        albero.push(`${q} ${createHash('sha256').update(c).digest('hex')}`);
        if (process.env.TALOS_EV1_DUMP && c.length < 20_000) contenuti[q] = String(c);
      }
      else albero.push(`${q} (registro)`);
    }
  };
  giu(path.join(radice, 'desktop'), 'desktop');
  return { ...norm(JSON.stringify({ rotte, eventi, corpi, albero }), radice, id, porta), ...(process.env.TALOS_EV1_DUMP ? { contenuti } : {}) };
}

/** Il contenuto di un file per l'impronta: un testo si normalizza come il resto (ore, numeri di sessione), un binario resta com'è. */
function contenuto(p, id, porta) {
  const b = readFileSync(p);
  return b.includes(0) ? b : normTesto(b.toString('utf8'), id, porta);
}

function norm(testo, radice, id, porta) {
  return JSON.parse(normTesto(testo, id, porta, radice));
}

function normTesto(testo, id, porta, radice = null) {
  let t = testo;
  const forme = (p) => [p, p.replace(/\\/gu, '\\\\'), p.replace(/\\/gu, '\\\\\\\\'), p.replace(/\\/gu, '/'), encodeURIComponent(p), pathToFileURL(p).href];
  if (radice) for (const f of forme(radice).sort((a, b) => b.length - a.length)) t = t.split(f).join('<radice>');
  const cache = `talos-s-${createHash('sha256').update(id).digest('hex')}`.slice(0, 64);
  t = t.split(cache).join('<chiave>').split(id).join('<sessione>').split(String(porta)).join('<porta>');
  t = t.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?/gu, () => '<ora>');
  t = t.replace(/\b1[6-9]\d{11}\b/gu, () => '<ms>');
  t = t.replace(/([A-Za-z]*(?:Ms|ms|Alle|alle|durata|duration|elapsed|latenza|uptime|Uptime|pid|Pid)[A-Za-z]*\\?"\s*:\s*)\d+(?:\.\d+)?/gu, (_, a) => `${a}<n>`);
  t = t.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu, () => '<uuid>');
  /* la base delle revisioni delle impostazioni viene dall'ora (`servizio-impostazioni.mjs:529`) */
  t = t.replace(/("limiteRevisioni\\?"\s*:\s*)\d+/gu, (_, a) => `${a}<n>`);
  /* il massimo della memoria delle conversazioni viene dal disco libero del momento (`impostazioni-memoria-conversazioni.mjs:16`):
   * con altre corse che scrivono sul disco l'oracolo e il ramo lo leggono diverso (giro 4, Desktop 06/12) */
  t = t.replace(/("gb\\?"\s*:\s*\d+\s*,\s*\\?"massimo\\?"\s*:\s*)\d+/gu, (_, a) => `${a}<n>`);
  /* il segno casuale che avvolge ogni uscita di un attrezzo (`<<<TALOS_DATA id=…>>>`) */
  t = t.replace(/(TALOS_DATA id=)[0-9a-f]{8,32}/gu, (_, a) => `${a}<segno>`);
  return t;
}

async function confronta(t, nome, pc) {
  const radice = mkdtempSync(path.join(tmpdir(), `talos-ev1-vivo-${nome}-`));
  const serviti = [];
  t.after(async () => { for (const f of serviti) await f(); await rimuoviCartellaDiProvaAttesa(radice); });
  /* l'oracolo si estrae ogni volta nella cartella della prova: senza la cartella dati del PC il server scrive accanto a `server.mjs`,
     e un albero riusato porterebbe i dati delle corse di prima */
  const alberi = { o: alberoDellOracolo(radice), r: alberoDelRamo(radice) };
  if (process.env.TALOS_EV1_SONDA === '1') {
    /* la sonda della prova stessa: un solo spazio in più nel prompt della COPIA del ramo deve farla diventare rossa */
    const f = path.join(alberi.r, 'harness-ui', 'src', 'kernel', 'strumenti-da-soli.mjs');
    writeFileSync(f, readFileSync(f, 'utf8').replace('You are TALOS, an agent', () => 'You are TALOS,  an agent'));
  }
  const rinomina = async (da, a) => {
    for (let i = 0; ; i += 1) {
      try { renameSync(da, a); return; } catch (e) { if (i >= 50) throw e; await dormi(200); }
    }
  };
  const albero = path.join(radice, 'albero');
  const esiti = [];
  for (const lato of ['o', 'r']) {
    const porta = await portaDalSistema();
    assert.ok(Number.isInteger(porta) && porta > 0, `porta libera non valida: ${porta}`);
    /* i due server girano uno dopo l'altro dalla STESSA cartella e sugli stessi dati (poi rinominati): stessi percorsi, niente da normalizzare */
    await rinomina(alberi[lato], albero);
    const sotto = path.join(radice, 'giro');
    const s = await avvia(serviti, { albero, radice: sotto, porta, pc });
    const id = await gira(s, sotto, pc ? 'desktop' : 'mobile');
    traccia(`copione finito su ${porta}`);
    esiti.push(await raccolta(s, sotto, id, porta));
    traccia(`raccolta finita su ${porta}`);
    await s.ferma();
    await rinomina(sotto, path.join(radice, lato));
    await rinomina(albero, path.join(radice, `albero-${lato}`));
  }
  const [o, r] = esiti;
  if (process.env.TALOS_EV1_DUMP) writeFileSync(path.join(process.env.TALOS_EV1_DUMP, `${nome}.json`), JSON.stringify({ o, r }, null, 1));
  assert.ok(o.corpi.length > 5000 && o.rotte.length === ROTTE_FISSE.length, 'il copione è girato davvero');
  assert.equal(r.corpi, o.corpi, `${nome}: (1) corpi al fornitore diversi`);
  assert.equal(r.eventi, o.eventi, `${nome}: (2) eventi del flusso diversi`);
  assert.deepEqual(r.rotte, o.rotte, `${nome}: (3) rotte diverse`);
  const creazioni = r.rotte.filter((x) => x.r.startsWith('/api/v1/creazioni'));
  const inventata = r.rotte.find((x) => x.r === '/api/v1/inventato-ev1');
  for (const c of creazioni) assert.deepEqual([c.get, c.post, c.corpo], [inventata.get, inventata.post, inventata.corpo], `${c.r} non risponde come una rotta inventata`);
  assert.deepEqual(r.albero, o.albero, `${nome}: (5) albero dei dati diverso`);
  return { o, r };
}

test('EVV-01 (PC): oracolo e ramo su porte libere uguali su corpi, eventi, rotte e albero dei dati', { skip: salta, timeout: 165_000 }, async (t) => {
  const { r } = await confronta(t, 'pc', true);
  assert.ok(r.albero.some((x) => x.startsWith('desktop/evoluzione/prova.txt')), 'la scrittura del modello in <dati>/evoluzione è andata come nell oracolo');
});

test('EVV-02 (telefono): oracolo e ramo su porte libere senza TALOS_DESKTOP_DATA_DIR uguali su corpi, eventi e rotte', { skip: salta, timeout: 165_000 }, async (t) => {
  await confronta(t, 'telefono', false);
});

/*
 * EV-1, il GUSCIO del PC a Evolution spenta (revisione della fusione 029, punti 1-2, 16/12/2026). Qui non serve l'oracolo: `main.mjs` VERO
 * gira sotto Node con l'`electron` finto (`desktop/tests/fixtures/electron-finto/`), il cui albero del servizio HA il punto d'avvio di
 * Evolution, e `creaAvvioFiglio` si confronta con quello della candidata di prima della fusione (fa2075d79), estratto da git.
 * Spenta vuol dire: (1) nessun ascolto che aggiunge intestazioni alle richieste verso 127.0.0.1 (Electron tiene UN ascoltatore per evento
 * e intercetta solo mentre ce n'è uno: docs/api/web-request.md, «Only the last attached listener will be used»); (2) nessun `--import`
 * di Evolution, nessun gettone della finestra sullo stdin, un gettone storto non ferma l'avvio: il figlio nasce come prima della fusione.
 */
const CANDIDATA_PRIMA_DELLA_FUSIONE = 'fa2075d79';
const DESKTOP = path.join(RADICE_DEL_REPO, 'harness-ui', 'desktop');
const proveDelGuscio = () => process.env.TALOS_PROVE_DIR || path.join(RADICE_DEL_REPO, 'harness-ui', '.prove');

test('EVV-D1 (guscio, punto 1) main.mjs VERO a Evolution spenta: nessun ascolto che aggiunge intestazioni, la finestra si apre', { timeout: 60_000 }, async () => {
  const { giraMain } = await import(pathToFileURL(path.join(DESKTOP, 'tests', 'fixtures', 'electron-finto', 'gira-main.mjs')).href);
  const { rapporto: r, errori } = await giraMain(proveDelGuscio());
  assert.ok(r, `main.mjs non ha scritto il rapporto: ${errori}`);
  assert.deepEqual(r.intestazioni, [], 'spenta: nessun onBeforeSendHeaders sulla sessione');
  assert.deepEqual(r.dialoghi, [], 'il guscio parte senza messaggi d errore');
  assert.equal(r.finestre, 1, 'la principale si apre');
});

test('EVV-D2 (guscio, punto 2) main.mjs VERO a Evolution spenta: il figlio senza --import di Evolution e con il solo gettone di prima sullo stdin', { timeout: 60_000 }, async () => {
  const { giraMain } = await import(pathToFileURL(path.join(DESKTOP, 'tests', 'fixtures', 'electron-finto', 'gira-main.mjs')).href);
  const { servizio: s, evoluzioneCaricata, errori } = await giraMain(proveDelGuscio());
  assert.ok(s, `il servizio finto non ha scritto come è nato: ${errori}`);
  assert.deepEqual(s.nomiDeiSegreti, ['TALOS_HARNESS_UI_TOKEN'], 'sullo stdin solo il gettone di r4, come prima della fusione');
  assert.equal(s.execArgv.some((a) => /evoluzione/u.test(a)), false, `nessun --import di Evolution: ${JSON.stringify(s.execArgv)}`);
  assert.equal(s.execArgv.filter((a) => a === '--import').length, 2, 'bootstrap e guardia, come prima');
  assert.equal(evoluzioneCaricata, false, 'il punto d avvio di Evolution dell albero non gira');
  assert.equal(s.finestraPCNellAmbiente, false);
});

test('EVV-D3 (guscio, punto 2) creaAvvioFiglio a Evolution spenta uguale a quello della candidata di prima della fusione', async (t) => {
  const vecchio = spawnSync('git', ['-C', RADICE_DEL_REPO, 'show', `${CANDIDATA_PRIMA_DELLA_FUSIONE}:harness-ui/desktop/runtime.mjs`]);
  if (vecchio.status !== 0) { t.skip(`candidata ${CANDIDATA_PRIMA_DELLA_FUSIONE} assente`); return; }
  const cartella = mkdtempSync(path.join(tmpdir(), 'talos-evv-d3-'));
  t.after(() => rimuoviCartellaDiProvaAttesa(cartella));
  writeFileSync(path.join(cartella, 'runtime-prima.mjs'), vecchio.stdout);
  const prima = await import(pathToFileURL(path.join(cartella, 'runtime-prima.mjs')).href);
  const ora = await import(pathToFileURL(path.join(DESKTOP, 'runtime.mjs')).href);
  const { EVOLUZIONE_NEL_CODICE } = await import(pathToFileURL(path.join(RADICE_DEL_REPO, 'harness-ui', 'src', 'evoluzione', 'interruttore.mjs')).href);
  assert.equal(ora.EVOLUZIONE_NEL_GUSCIO, EVOLUZIONE_NEL_CODICE, 'la costante del guscio è lo specchio di quella del server');
  const radice = path.join(RADICE_DEL_REPO, 'harness-ui');
  assert.ok(existsSync(path.join(radice, 'src', 'evoluzione', 'avvio-desktop.mjs')), 'l albero vero HA il punto d avvio di Evolution');
  const base = { execPath: process.execPath, port: 45678, token: 'a'.repeat(64), reportFile: path.join(cartella, 'r.json'), dataDir: path.join(cartella, 'd'),
    scratchDir: path.join(cartella, 's'), percorsi: { root: radice, server: path.join(radice, 'server.mjs'), bootstrap: path.join(radice, 'desktop', 'child-bootstrap.mjs') },
    env: { PATH: 'x', TALOS_FINESTRA_PC: 'ereditato' } };
  const atteso = prima.creaAvvioFiglio(base);
  for (const gettoneFinestraPC of [undefined, null, 'b'.repeat(64), 'storto']) {
    const fatto = ora.creaAvvioFiglio({ ...base, ...(gettoneFinestraPC === undefined ? {} : { gettoneFinestraPC }) });
    assert.deepEqual(fatto, atteso, `gettone ${gettoneFinestraPC}: il figlio nasce come prima della fusione`);
  }
});

/* Punto 7 (giudice, 16/12/2026): spenta o accesa, l'app installata deve partire. electron-builder mette nell'app.asar solo i file di
 * `build.files`; ogni import statico relativo di main.mjs, e dei moduli che main.mjs importa a loro volta, deve stare nell'elenco. */
function importStaticiDelGuscio(file) {
  const testo = readFileSync(file, 'utf8');
  const trovati = new Set();
  for (const m of testo.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) trovati.add(m[1]);
  for (const m of testo.matchAll(/(?:^|\n)\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) trovati.add(m[1]);
  return [...trovati].map((r) => path.join(path.dirname(file), r));
}
function moduliCaricatiDaMain() {
  const visti = new Set();
  const coda = [path.join(DESKTOP, 'main.mjs')];
  while (coda.length) {
    const f = coda.pop();
    if (visti.has(f)) continue;
    visti.add(f);
    coda.push(...importStaticiDelGuscio(f));
  }
  return [...visti].map((f) => path.relative(DESKTOP, f).split('\\').join('/')).sort();
}

test('EVV-D4 (guscio, punto 7) ogni modulo che main.mjs carica, anche attraverso altri moduli, sta in build.files del package', () => {
  const elenco = new Set(JSON.parse(readFileSync(path.join(DESKTOP, 'package.json'), 'utf8')).build.files);
  const caricati = moduliCaricatiDaMain();
  assert.ok(caricati.includes('runtime.mjs') && caricati.includes('finestra-pc.mjs') && caricati.length > 15, `la visita trova gli import veri: ${caricati.join(', ')}`);
  assert.deepEqual(caricati.filter((f) => !elenco.has(f)), [], 'mancano da build.files: l app installata non partirebbe');
  // Il controllo sa vedere il guasto: l'elenco di prima della cura (senza finestra-pc.mjs) lo fa scattare.
  const elencoDiPrima = new Set([...elenco].filter((f) => f !== 'finestra-pc.mjs'));
  assert.deepEqual(caricati.filter((f) => !elencoDiPrima.has(f)), ['finestra-pc.mjs']);
});
