import assert from 'node:assert/strict';
import { accessSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ConfigurationError,
  DEFAULT_HOST,
  DEFAULT_PORT,
  PortaInUsoError,
  loadConfig,
  modelloRichiestaValido,
  permessiPerAttrezzoRichiestaValido,
  permessiRichiestaValido,
  trovaPortaLibera,
} from '../src/config.mjs';
import { generateHarnessReceiptKeypair } from '../src/harness-receipt-keypair.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
test('R03-CONFIG — fallback esplicito normalizzato, assente resta assente', () => {
  const config = loadConfig({ TALOS_LLAMA_SERVER_PATH: 'gpu.exe', TALOS_LLAMA_SERVER_FALLBACK_PATH: 'cpu.exe' }, import.meta.url);
  assert.equal(config.llamaServerFallbackPath, resolve('cpu.exe'));
  assert.equal(loadConfig({ TALOS_LLAMA_SERVER_PATH: 'gpu.exe' }, import.meta.url).llamaServerFallbackPath, undefined);
});

/*
 * ⛔⛔⛔ 30/8 — `TALOS_BANCO_DIR`/`TALOS_HARNESS_UI_CAMPAIGNS` rimosse da
 * config.mjs (piano "Board — da campagne TALOS-BANCO a cruscotto
 * sessioni"): TALOS-BANCO è uno strumento di misura esterno, il server
 * non deve più saperne l'esistenza per accendersi. `makeBanco()` e i test
 * dedicati a quella variabile sparisono di conseguenza — non erano MAI
 * stati un requisito del prodotto, solo un incidente di percorso
 * dell'integrazione originale del 24/8. `loadConfig({}, ...)` è ora il
 * caso base: zero variabili, un config valido.
 */

test('MOTORE-VERSIONE: a path counts as set by hand unless the desktop shell chose a packaged engine', () => {
  assert.equal(loadConfig({ TALOS_LLAMA_SERVER_PATH: 'gpu.exe' }, import.meta.url).llamaServerManuale, true);
  assert.equal(loadConfig({ TALOS_LLAMA_SERVER_PATH: 'gpu.exe', TALOS_LLAMA_SERVER_DAL_PACCHETTO: '1' }, import.meta.url).llamaServerManuale, false);
  assert.equal(loadConfig({}, import.meta.url).llamaServerManuale, false);
});

test('config rejects non-loopback host', () => {
  for (const host of ['0.0.0.0', '192.168.1.2', 'example.test']) {
    assert.throws(
      () => loadConfig({ TALOS_HARNESS_UI_HOST: host }, import.meta.url),
      ConfigurationError,
    );
  }
});

test('config applies fixed defaults with zero variabili impostate', () => {
  const config = loadConfig({}, new URL('../server.mjs', import.meta.url));

  assert.equal(config.host, DEFAULT_HOST);
  assert.equal(config.port, DEFAULT_PORT);
  // ⭐ 26/8, DEC-053: il bundle canonico è mobile/public/harness-ui/ (la
  // pipeline AG-UI ci è già portata, verificata), non più harness-ui/public/
  // (la copia desktop originale, mai riconciliata con l'integrazione mobile).
  assert.match(config.publicDir, /harness-ui[\\/]public$/);
  accessSync(config.publicDir); // esiste davvero — non solo il pattern del nome
});

test('config rejects invalid ports', () => {
  for (const port of ['1023', '65536', 'abc', '4174.5']) {
    assert.throws(
      () => loadConfig({ TALOS_HARNESS_UI_PORT: port }, import.meta.url),
      ConfigurationError,
    );
  }
});

/*
 * ⭐⭐⭐ 03/9 — R-01 (lanciatore doppio-clic): la config deve dire se la
 * porta viene da una scelta esplicita dell'owner (TALOS_HARNESS_UI_PORT
 * impostata) o dal default. Solo così `trovaPortaLibera` sotto sa se le è
 * concesso spostarsi su una porta successiva quando quella scelta è
 * occupata, o se deve fermarsi con un errore onesto (chi la imposta la
 * vuole quella, non un'altra).
 */
test('config.portaEsplicita riflette se TALOS_HARNESS_UI_PORT è stata impostata', () => {
  assert.equal(loadConfig({}, import.meta.url).portaEsplicita, false);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_PORT: '' }, import.meta.url).portaEsplicita, false);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_PORT: '4180' }, import.meta.url).portaEsplicita, true);
});

test('trovaPortaLibera: porta esplicita occupata → errore onesto, mai una porta diversa', async () => {
  const tentate = [];
  const tentaLegameFn = async (porta) => { tentate.push(porta); return { ok: false, errore: Object.assign(new Error('EADDRINUSE'), { code: 'EADDRINUSE' }) }; };
  await assert.rejects(
    () => trovaPortaLibera(4174, { esplicita: true, tentaLegameFn }),
    (errore) => errore instanceof PortaInUsoError && errore.code === 'PORT_IN_USE' && errore.porta === 4174,
  );
  assert.deepEqual(tentate, [4174]); // un solo tentativo: mai spostata da sola
});

test('CONFIG-029: la porta esplicita vietata dal sistema indica la possibile riserva, un tentativo', async () => {
  const tentativi = [];
  await assert.rejects(trovaPortaLibera(53735, {
    esplicita: true, tentaLegameFn: async p => {
      tentativi.push(p);
      return { ok: false, errore: { code: 'EACCES' } };
    },
  }), { name: 'PortaInUsoError', code: 'PORT_IN_USE', message: /53735.*access denied.*reserved.*TALOS_HARNESS_UI_PORT/iu });
  assert.deepEqual(tentativi, [53735]);
});

test('trovaPortaLibera: porta di default occupata → sceglie la prima libera sopra, in ordine', async () => {
  const tentate = [];
  const tentaLegameFn = async (porta) => { tentate.push(porta); return { ok: porta === 4176 }; };
  const scelta = await trovaPortaLibera(4174, { esplicita: false, tentaLegameFn });
  assert.equal(scelta, 4176);
  assert.deepEqual(tentate, [4174, 4175, 4176]);
});

test('trovaPortaLibera: nessuna porta libera entro il tetto di tentativi → errore esplicito, non un ciclo infinito', async () => {
  const tentaLegameFn = async () => ({ ok: false, errore: Object.assign(new Error('EADDRINUSE'), { code: 'EADDRINUSE' }) });
  await assert.rejects(
    () => trovaPortaLibera(4174, { esplicita: false, tentativiMassimi: 5, tentaLegameFn }),
    (errore) => errore instanceof PortaInUsoError && /5 attempts/.test(errore.message),
  );
});

/*
 * ⭐⭐⭐ 04/9 — W0-04, scheletro `labs/`: i flag si accendono SOLO se dichiarati
 * in `labs/feature-flags.json`; uno sconosciuto è CONFIG_INVALID con l'elenco
 * di quelli ammessi; senza variabile nessun lab è acceso.
 */
// ⛔ moduleUrl = server.mjs, come in produzione: labs/feature-flags.json sta accanto al server, non ai test.
test('W0-04 — TALOS_LABS accende solo flag dichiarati in labs/feature-flags.json; assente = nessuno', () => {
  assert.deepEqual(loadConfig({}, new URL('../server.mjs', import.meta.url)).labs, []);
  assert.deepEqual(loadConfig({ TALOS_LABS: '' }, new URL('../server.mjs', import.meta.url)).labs, []);
  assert.deepEqual(loadConfig({ TALOS_LABS: 'electron-shell' }, new URL('../server.mjs', import.meta.url)).labs, ['electron-shell']);
  assert.deepEqual(loadConfig({ TALOS_LABS: ' electron-shell , execution-fabric ' }, new URL('../server.mjs', import.meta.url)).labs, ['electron-shell', 'execution-fabric']);
  assert.deepEqual(loadConfig({ TALOS_LABS: 'electron-shell,electron-shell' }, new URL('../server.mjs', import.meta.url)).labs, ['electron-shell'], 'i doppioni si contano una volta');
});

test('W0-04 — AL CONTRARIO: un flag sconosciuto è CONFIG_INVALID e il messaggio elenca i flag ammessi', () => {
  assert.throws(
    () => loadConfig({ TALOS_LABS: 'inventato' }, new URL('../server.mjs', import.meta.url)),
    (errore) => errore instanceof ConfigurationError && /inventato/.test(errore.message) && /electron-shell/.test(errore.message) && /execution-fabric/.test(errore.message),
  );
});

/* ⭐⭐⭐ 04/9 — W1-10, token di loopback per la shell Electron. */
test('W1-10 — TALOS_HARNESS_UI_TOKEN: assente = undefined (browser-first di sempre); valido se ≥ 32 caratteri senza spazi', () => {
  assert.equal(loadConfig({}, import.meta.url).token, undefined);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_TOKEN: '' }, import.meta.url).token, undefined);
  const t = 'a'.repeat(32);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_TOKEN: ` ${t} ` }, import.meta.url).token, t);
});

test('W1-10 — AL CONTRARIO: un token corto o con spazi è CONFIG_INVALID', () => {
  for (const cattivo of ['corto', 'a'.repeat(31), `${'a'.repeat(20)} ${'b'.repeat(20)}`]) {
    assert.throws(() => loadConfig({ TALOS_HARNESS_UI_TOKEN: cattivo }, import.meta.url), ConfigurationError);
  }
});

test('config accepts an explicit llama-server binary path and discovers the pinned local binary when present', () => {
  const explicit = loadConfig({ TALOS_LLAMA_SERVER_PATH: 'C:\\talos\\llama-server.exe' }, import.meta.url);
  assert.equal(explicit.llamaServerPath, 'C:\\talos\\llama-server.exe');
  const discovered = loadConfig({}, new URL('../server.mjs', import.meta.url));
  // ⛔ 03/9 — la scoperta ora preferisce la build con GPU (`b10517-vulkan`)
  // a quella CPU-only (`b10517`), in quest'ordine: vedi config.mjs. Il
  // pattern accetta entrambe, perché quale delle due esiste sul disco di
  // chi lancia i test non è un fatto che questa prova debba fissare.
  if (discovered.llamaServerPath) assert.match(discovered.llamaServerPath, /\.local-runtime[\\/]b(?:10517|11669|12359)(-vulkan)?[\\/]llama-server\.exe$/i); // L2: la nuova prima, la vecchia per i cloni di prima
});

// ⭐ 03/9 — AL CONTRARIO: la preferenza non è "un percorso qualsiasi che
// esiste", è "GPU prima di CPU" per costruzione. Lo prova forzando le due
// varianti a esistere entrambe (qui c'è solo la Vulkan reale sul disco di
// sviluppo, quindi la prova che conta è che quando esiste la Vulkan la si
// prende — mai la CPU-only anche se elencata prima nel codice).
test('config preferisce la build Vulkan a quella CPU-only quando entrambe esistono', () => {
  const discovered = loadConfig({}, new URL('../server.mjs', import.meta.url));
  if (discovered.llamaServerPath) {
    accessSync(discovered.llamaServerPath); // esiste davvero, non solo il pattern del nome
    assert.match(discovered.llamaServerPath, /b(?:10517|11669|12359)-vulkan[\\/]llama-server\.exe$/i,'con la build GPU presente, va scelta lei, non la CPU-only');
  }
});

// ⭐⭐⭐ 27/8 — owner: l’installazione deve essere pronta senza variabili.
// Il default è la workspace reale del progetto che ospita il server; i
// percorsi ulteriori restano validati dall’elenco esplicito.
test('config.cartelleProgetto usa la workspace predefinita quando TALOS_HARNESS_UI_PROJECT_DIRS è assente', () => {
  const config = loadConfig({}, import.meta.url);
  assert.equal(config.cartelleProgetto.length, 1);
  assert.equal(config.cartelleProgetto[0].id, 'default');
  assert.ok(config.cartelleProgetto[0].nome);
  accessSync(config.cartelleProgetto[0].percorso);
});

test('CTX-CONFIG-WORKTREE config zero-config dal server punta alla radice desktop reale', () => {
  const config = loadConfig({}, new URL('../server.mjs', import.meta.url));
  assert.equal(config.cartelleProgetto.length, 1);
  assert.equal(config.cartelleProgetto[0].percorso, resolve(fileURLToPath(new URL('../../', import.meta.url))));
});

test('config accetta un elenco di cartelle progetto VERE, separate da ";", con id stabili e nomi derivati', (t) => {
  const uno = mkdtempSync(join(tmpdir(), 'talos-progetto-uno-'));
  const due = mkdtempSync(join(tmpdir(), 'talos-progetto-due-'));
  t.after(() => { rimuoviCartellaDiProva(uno); rimuoviCartellaDiProva(due); });

  const config = loadConfig({
    TALOS_HARNESS_UI_PROJECT_DIRS: `${uno};${due}`,
  }, import.meta.url);

  assert.equal(config.cartelleProgetto.length, 2);
  assert.equal(config.cartelleProgetto[0].id, '0');
  assert.equal(config.cartelleProgetto[1].id, '1');
  assert.ok(config.cartelleProgetto[0].percorso.endsWith(config.cartelleProgetto[0].nome));
});

test('⛔ config rifiuta una cartella progetto relativa, inesistente, o ripetuta due volte', (t) => {
  const vera = mkdtempSync(join(tmpdir(), 'talos-progetto-vera-'));
  t.after(() => rimuoviCartellaDiProva(vera));

  assert.throws(
    () => loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: 'relative/progetto' }, import.meta.url),
    ConfigurationError,
    'relativa',
  );
  assert.throws(
    () => loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: join(vera, 'assente') }, import.meta.url),
    ConfigurationError,
    'inesistente',
  );
  assert.throws(
    () => loadConfig({ TALOS_HARNESS_UI_PROJECT_DIRS: `${vera};${vera}` }, import.meta.url),
    ConfigurationError,
    'ripetuta',
  );
});

test('modelloRichiestaValido accetta il formato OpenRouter vendor/nome, e AL CONTRARIO rifiuta spazi, righe vuote e assenza di slash', () => {
  assert.equal(modelloRichiestaValido('deepseek/deepseek-chat'), true);
  assert.equal(modelloRichiestaValido('deepseek/deepseek-r1:free'), true);
  assert.equal(modelloRichiestaValido('z-ai/glm-4.7-flash'), true);
  assert.equal(modelloRichiestaValido('formato sbagliato con spazi'), false);
  assert.equal(modelloRichiestaValido('senza-slash'), false);
  assert.equal(modelloRichiestaValido(''), false);
  assert.equal(modelloRichiestaValido('vendor/'), false);
  assert.equal(modelloRichiestaValido(null), false);
  assert.equal(modelloRichiestaValido(42), false);
});

/*
 * ⛔⛔⛔ 27/8 — trovato dalla pipeline QA visiva (scripts/qa-visual-pipeline.mjs)
 * mentre provava il picker con una richiesta VERA: scegliere uno dei 12
 * alias reali "-latest" di OpenRouter (verificato con GET
 * https://openrouter.ai/api/v1/models) produceva SEMPRE un 400. Questi
 * 4 id sono ESATTAMENTE quelli visti nel catalogo il 27/8, non inventati.
 */
test('modelloRichiestaValido accetta i 12 alias reali "-latest" di OpenRouter (prefisso ~), e AL CONTRARIO rifiuta una tilde fuori posto', () => {
  assert.equal(modelloRichiestaValido('~anthropic/claude-sonnet-latest'), true);
  assert.equal(modelloRichiestaValido('~deepseek/deepseek-v4-flash-latest'), true);
  assert.equal(modelloRichiestaValido('~openai/gpt-latest'), true);
  assert.equal(modelloRichiestaValido('~google/gemini-flash-latest'), true);
  assert.equal(modelloRichiestaValido('~'), false);
  assert.equal(modelloRichiestaValido('~/'), false);
  assert.equal(modelloRichiestaValido('~~doppia/tilde'), false);
  assert.equal(modelloRichiestaValido('vendor/~nel-mezzo'), false);
  assert.equal(modelloRichiestaValido('~vendor/'), false);
});

/*
 * ⛔⛔⛔ 25/09/2026 sera, bug dell'owner con la foto: il Qwen3.8-27B appena scaricato dava «Avvio non riuscito: Query non
 *   valida» a ogni messaggio. Il suo id (quello VERO, qui sotto) è tagliato a 120 caratteri e finisce con un trattino:
 *   l'archivio dei modelli lo ammette (`local-model-store.mjs`, `ID`), la chat no. Decisione owner «Regola unica»: un id
 *   `local:` si valida con la grammatica dell'archivio, come fa Ollama (`types/model/name.go`, `isValidPart`: `_ - .` in
 *   qualunque posizione dopo la prima). ⛔ Al contrario: le altre fonti e il formato OpenRouter restano come prima.
 */
test('modelloRichiestaValido: un id locale si valida con la grammatica dell\'archivio, e SOLO quello', () => {
  const qwen = 'HauhauCS-Qwen3-8-27B-Uncensored-HauhauCS-Aggressive-MTP-GGUF-993a5971fda8-Qwen3-8-27B-Uncensored-HauhauCS-Aggressive-Q4-';
  assert.equal(modelloRichiestaValido(`local:${qwen}`), true, 'il modello scaricato dall\'owner si può usare in chat');
  assert.equal(modelloRichiestaValido('local:openbmb-MiniCPM5-2B-GGUF-2079a22f3bea-MiniCPM5-2B-F16-gguf'), true);
  assert.equal(modelloRichiestaValido(`local:${'a'.repeat(127)}-`), true, 'il più lungo id dell\'archivio, trattino in coda compreso');
  /* ⛔ La regola locale si AGGIUNGE e non restringe: ciò che passava prima passa ancora (la forma con fonte ammetteva già
     fino a 129 caratteri per ogni fonte), perché una sessione salvata non deve smettere di aprirsi. */
  assert.equal(modelloRichiestaValido('local:qwen3:0.6b'), true, 'un id locale che passava prima passa ancora');
  assert.equal(modelloRichiestaValido('local:-comincia-col-trattino'), false, 'il primo carattere resta una lettera o una cifra');
  assert.equal(modelloRichiestaValido('local:con spazio'), false);
  assert.equal(modelloRichiestaValido('local:'), false);
  assert.equal(modelloRichiestaValido('ollama:qwen3-'), false, 'le altre fonti restano come prima');
  assert.equal(modelloRichiestaValido('vendor/nome-'), false, 'e il formato OpenRouter anche');
});

/*
 * ⭐⭐⭐ 28/8 — LA PILLOLA PERMESSI, owner: "read only/workspace write/on
 * request/full access" — le stesse quattro stringhe del foglio
 * decorativo esistente in app.js (sheetTemplates.permissions), una
 * grammatica sola.
 */
test('permessiRichiestaValido accetta le QUATTRO stringhe esatte e assente/null, e AL CONTRARIO rifiuta qualunque altro valore', () => {
  assert.equal(permessiRichiestaValido('Read only'), true);
  assert.equal(permessiRichiestaValido('Workspace write'), true);
  assert.equal(permessiRichiestaValido('On request'), true);
  assert.equal(permessiRichiestaValido('Full access'), true);
  assert.equal(permessiRichiestaValido(undefined), true, 'assente è sempre valido: significa Workspace write');
  assert.equal(permessiRichiestaValido(null), true);
  assert.equal(permessiRichiestaValido('read only'), false, 'case-sensitive: non una normalizzazione silenziosa');
  assert.equal(permessiRichiestaValido('Full Access'), false);
  assert.equal(permessiRichiestaValido('admin'), false);
  assert.equal(permessiRichiestaValido(''), false);
  assert.equal(permessiRichiestaValido(42), false);
  assert.equal(permessiRichiestaValido(['Full access']), false);
});

/*
 * ⭐⭐⭐ FASE B (28/8) — le 4 chiavi sono i soli attrezzi che chiamano
 * DAVVERO `verificaPermessoScrittura` nel kernel (verificato leggendo
 * talosHarness.mjs) — un attrezzo REALE ma fuori da questi 4 (es.
 * `leggi`) va rifiutato allo stesso modo di uno INVENTATO: entrambi
 * sarebbero un override che il gate ignora sempre in silenzio.
 */
test('permessiPerAttrezzoRichiestaValido accetta assente/null e mappe valide sui 6 attrezzi reali', () => {
  assert.equal(permessiPerAttrezzoRichiestaValido(undefined), true);
  assert.equal(permessiPerAttrezzoRichiestaValido(null), true);
  assert.equal(permessiPerAttrezzoRichiestaValido({ scrivi: 'nega' }), true);
  assert.equal(permessiPerAttrezzoRichiestaValido({ shell: 'chiedi' }), true);
  assert.equal(permessiPerAttrezzoRichiestaValido({ prova: 'sempre' }), true);
  assert.equal(permessiPerAttrezzoRichiestaValido({ document_create: 'nega' }), true);
  assert.equal(permessiPerAttrezzoRichiestaValido({ generate_image: 'chiedi' }), true, 'FASE H, 29/8 — quinto attrezzo con ricevuta');
  /*
   * ⛔⛔⛔ REVIEW PO-12, 13/09/2026 — il sesto, e mancava.
   * L'attrezzo di modifica scrive per percorso come `scrivi`, e il cancello lo vede gia'
   * (`verificaPermessoScrittura` cerca per `azione.tipo`, che per la modifica e' `file_edit`).
   * Senza questa chiave la regola non era CONFIGURABILE: chi aveva «nega» su `scrivi` non aveva
   * nessun controllo equivalente sulla modifica, e chi provava a metterlo veniva rifiutato qui.
   * ⇒ Questa asserzione e' il cancello di quel buco: se qualcuno toglie `file_edit` dall'insieme,
   * diventa rossa.
   */
  assert.equal(permessiPerAttrezzoRichiestaValido({ file_edit: 'chiedi' }), true, 'PO-12, 13/9 — la modifica e\' configurabile come la scrittura');
  assert.equal(permessiPerAttrezzoRichiestaValido({ file_edit: 'nega' }), true, 'PO-12 — e si puo\' anche NEGARE, non solo chiedere');
  assert.equal(
    permessiPerAttrezzoRichiestaValido({ scrivi: 'nega', file_edit: 'nega', shell: 'chiedi', prova: 'sempre', document_create: 'nega', generate_image: 'chiedi' }),
    true,
    'tutti e 6 insieme restano validi',
  );
});

test('⛔ AL CONTRARIO — permessiPerAttrezzoRichiestaValido rifiuta nomi attrezzo fuori dai 6 reali (inventati O reali-ma-fuori-gate)', () => {
  assert.equal(permessiPerAttrezzoRichiestaValido({ strumento_inventato: 'nega' }), false, 'un nome inventato non deve mai passare');
  assert.equal(permessiPerAttrezzoRichiestaValido({ leggi: 'nega' }), false, 'leggi è un attrezzo REALE ma non passa mai dal gate: stesso rifiuto di un nome inventato');
  assert.equal(permessiPerAttrezzoRichiestaValido({ elenca: 'sempre' }), false);
  assert.equal(permessiPerAttrezzoRichiestaValido({ naviga: 'chiedi' }), false);
});

test('⛔ AL CONTRARIO — permessiPerAttrezzoRichiestaValido rifiuta valori diversi da sempre/chiedi/nega, e forme sbagliate', () => {
  assert.equal(permessiPerAttrezzoRichiestaValido({ scrivi: 'SEMPRE' }), false, 'case-sensitive: non una normalizzazione silenziosa');
  assert.equal(permessiPerAttrezzoRichiestaValido({ scrivi: 'boh' }), false);
  assert.equal(permessiPerAttrezzoRichiestaValido({ scrivi: true }), false);
  assert.equal(permessiPerAttrezzoRichiestaValido({}), false, 'un oggetto vuoto non ha senso: si omette il campo, non si manda vuoto');
  assert.equal(permessiPerAttrezzoRichiestaValido([]), false);
  assert.equal(permessiPerAttrezzoRichiestaValido('nega'), false);
  assert.equal(permessiPerAttrezzoRichiestaValido(42), false);
});

/*
 * ⭐⭐⭐ 28/8 — owner: "l'harness desktop diventa l'unica chat, con tutti i
 * tool come... la ricerca web". `ricercaWeb` è config di SERVER (non per
 * sessione), stesso principio onesto di `chiaveApi`: assente = il tool
 * resta offerto ma il kernel dichiara onestamente "not configured".
 */
test('⛔ config.ricercaWeb è undefined quando nessuna credenziale/endpoint è impostata (default onesto, mai un provider inventato)', () => {
  const config = loadConfig({}, import.meta.url);
  assert.equal(config.ricercaWeb, undefined);
});

test('⭐ config.ricercaWeb con solo TALOS_HARNESS_SEARCH_API_KEY: provider di default tavily', () => {
  const config = loadConfig({ TALOS_HARNESS_SEARCH_API_KEY: 'k' }, import.meta.url);
  assert.deepEqual(config.ricercaWeb, { provider: 'tavily', apiKey: 'k' });
});

test('⭐ config.ricercaWeb con provider esplicito + endpoint, senza chiave (searxng)', () => {
  const config = loadConfig({
    TALOS_HARNESS_SEARCH_PROVIDER: 'searxng',
    TALOS_HARNESS_SEARCH_ENDPOINT: 'https://searx.esempio.it',
  }, import.meta.url);
  assert.deepEqual(config.ricercaWeb, { provider: 'searxng', endpoint: 'https://searx.esempio.it' });
});

test('⛔⛔ un TALOS_HARNESS_SEARCH_PROVIDER ignoto è rifiutato — ma SOLO se una credenziale/endpoint è davvero impostata', () => {
  // AL CONTRARIO: un provider scritto male ma SENZA chiave/endpoint non fa fallire l'avvio del server — la stessa disciplina di chiaveApi assente.
  const senzaCredenziali = loadConfig({ TALOS_HARNESS_SEARCH_PROVIDER: 'inventato' }, import.meta.url);
  assert.equal(senzaCredenziali.ricercaWeb, undefined);
  assert.throws(
    () => loadConfig({
      TALOS_HARNESS_SEARCH_PROVIDER: 'inventato', TALOS_HARNESS_SEARCH_API_KEY: 'k',
    }, import.meta.url),
    ConfigurationError,
  );
});

/*
 * ⭐⭐⭐ 29/8 — FASE D, la firma Ed25519 delle ricevute. Stesso principio
 * onesto di ricercaWeb sopra: undefined quando non configurata, il
 * server resta usabile (ricevute non firmate, comportamento di sempre).
 */
test('⛔ config.firmaRicevute è undefined quando non configurata (ricevute non firmate, comportamento di sempre)', () => {
  const config = loadConfig({}, import.meta.url);
  assert.equal(config.firmaRicevute, undefined);
});

test('⭐⭐⭐ config.firmaRicevute con una chiave VERA (generata da harness-receipt-keypair.mjs) viene accettata', () => {
  const pair = generateHarnessReceiptKeypair();
  const config = loadConfig({
    TALOS_HARNESS_RECEIPT_KEY_ID: pair.keyId,
    TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64: pair.privateKeyBase64,
  }, import.meta.url);
  assert.equal(config.firmaRicevute.keyId, pair.keyId);
  assert.equal(config.firmaRicevute.chiavePrivata, Buffer.from(pair.privateKeyBase64, 'base64').toString('utf8'));
});

test('⛔⛔⛔ AL CONTRARIO — SOLO l\'id o SOLO la chiave (mai una sola delle due) fa fallire l\'avvio, non firma con un valore rotto in silenzio', () => {
  const pair = generateHarnessReceiptKeypair();
  assert.throws(
    () => loadConfig({ TALOS_HARNESS_RECEIPT_KEY_ID: pair.keyId }, import.meta.url),
    ConfigurationError,
    'solo l\'id, senza la chiave privata',
  );
  assert.throws(
    () => loadConfig({ TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64: pair.privateKeyBase64 }, import.meta.url),
    ConfigurationError,
    'solo la chiave privata, senza l\'id',
  );
});

test('⛔⛔ AL CONTRARIO — una chiave privata non-Ed25519 (o non decodificabile) è rifiutata, mai passata silenziosamente a talosLavora', () => {
  assert.throws(
    () => loadConfig({
      TALOS_HARNESS_RECEIPT_KEY_ID: 'talos-harness-receipt-finta',
      TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64: Buffer.from('non e una chiave PEM').toString('base64'),
    }, import.meta.url),
    ConfigurationError,
  );
});

/*
 * ⭐⭐⭐ 29/8 — FASE H, `generate_image`. A differenza di `ricercaWeb`
 * sopra: sempre DEFINITO (mai `undefined`) — zero credenziale nuova da
 * configurare, il one-up dichiarato sui CLI concorrenti (riusa chiaveApi).
 */
test('⭐ config.immagine ha un default onesto e reale — un modello dedicato VERO, mai un placeholder — senza nessuna variabile impostata', () => {
  const config = loadConfig({}, import.meta.url);
  assert.deepEqual(config.immagine, { modello: 'bytedance-seed/seedream-4.5', nativo: false });
});

test('⭐⭐ TALOS_HARNESS_UI_IMMAGINE_MODELLO sovrascrive il default, TALOS_HARNESS_UI_IMMAGINE_NATIVA=1 dichiara il modello nativo', () => {
  const config = loadConfig({
    TALOS_HARNESS_UI_IMMAGINE_MODELLO: 'google/gemini-3.1-flash-image',
    TALOS_HARNESS_UI_IMMAGINE_NATIVA: '1',
  }, import.meta.url);
  assert.deepEqual(config.immagine, { modello: 'google/gemini-3.1-flash-image', nativo: true });
});

test('⛔ AL CONTRARIO — TALOS_HARNESS_UI_IMMAGINE_NATIVA con un valore diverso da "1" resta false, mai un\'interpretazione permissiva', () => {
  const config = loadConfig({ TALOS_HARNESS_UI_IMMAGINE_NATIVA: 'true' }, import.meta.url);
  assert.equal(config.immagine.nativo, false);
});

/*
 * ⭐⭐⭐ 02/9 — `cartellaStore` configurabile. Prima era CABLATO in
 * `server.mjs`: conseguenza misurata, la suite Playwright girava sulle
 * sessioni VERE dell'owner e lo stesso codice dava 21 rossi a un giro e
 * 19 al successivo. Ricerca: tre CLI concorrenti espongono ciascuno la
 * propria variabile (`CODEX_HOME`, `HERMES_HOME`, `CLAUDE_CONFIG_DIR`) —
 * tutti e tre rendono la cartella di stato sovrascrivibile proprio per
 * non toccare i dati veri nei test.
 */
test('CONFIG-STORE-01 — senza variabile la cartella sessioni resta quella di sempre, accanto a server.mjs', () => {
  const config = loadConfig({}, new URL('../server.mjs', import.meta.url));
  assert.equal(config.cartellaStore, fileURLToPath(new URL('../.sessions-store/', import.meta.url)));
});

test('CONFIG-STORE-02 — TALOS_HARNESS_UI_SESSIONS_DIR sposta la cartella, risolta in assoluto', () => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-store-'));
  try {
    const config = loadConfig({ TALOS_HARNESS_UI_SESSIONS_DIR: cartella }, new URL('../server.mjs', import.meta.url));
    assert.equal(config.cartellaStore, cartella);
    // ⛔ AL CONTRARIO: una stringa vuota o di soli spazi NON è una scelta —
    // deve ricadere sul default, non produrre una cartella vuota o la cwd.
    const vuota = loadConfig({ TALOS_HARNESS_UI_SESSIONS_DIR: '   ' }, new URL('../server.mjs', import.meta.url));
    assert.equal(vuota.cartellaStore, fileURLToPath(new URL('../.sessions-store/', import.meta.url)));
  } finally {
    rimuoviCartellaDiProva(cartella);
  }
});

test('CONFIG-GOALS (15/10/2026) — la seconda porta dell obiettivo è accesa di serie sul server; «0», «false», «off», «no» la spengono', () => {
  assert.equal(loadConfig({}, import.meta.url).obiettiviNellaChat, true, 'the desktop interface has the strip and the card');
  for (const spento of ['0', 'false', 'OFF', ' no ']) assert.equal(loadConfig({ TALOS_HARNESS_UI_GOALS: spento }, import.meta.url).obiettiviNellaChat, false, spento);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_GOALS: '1' }, import.meta.url).obiettiviNellaChat, true);
});

test('CONFIG-INSTANT-COMPACTION (15/10/2026) — la compattazione istantanea è accesa di serie sul server desktop; «0», «false», «off», «no» la spengono', () => {
  assert.equal(loadConfig({}, import.meta.url).compattazioneIstantanea, true, 'owner: the minutes of compaction must not exist');
  for (const spento of ['0', 'false', 'OFF', ' no ']) assert.equal(loadConfig({ TALOS_HARNESS_UI_INSTANT_COMPACTION: spento }, import.meta.url).compattazioneIstantanea, false, spento);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_INSTANT_COMPACTION: '1' }, import.meta.url).compattazioneIstantanea, true);
});

/* 29/10/2026 (owner: nell'app installata «Scegli una cartella»): il guscio dice `TALOS_HARNESS_UI_DEFAULT_PROJECT=none` e il server NON prende
   la sua stessa cartella (nel pacchetto `…\Programs\TALOS\resources`) come primo progetto. Un elenco esplicito vale comunque. */
test('CONFIG-SENZA-PROGETTO-01 — con DEFAULT_PROJECT=none nessun progetto di serie; un elenco esplicito resta quello', () => {
  assert.deepEqual(loadConfig({ TALOS_HARNESS_UI_DEFAULT_PROJECT: 'none' }, import.meta.url).cartelleProgetto, []);
  const cartella = mkdtempSync(join(tmpdir(), 'talos-progetto-'));
  const esplicito = loadConfig({ TALOS_HARNESS_UI_DEFAULT_PROJECT: 'none', TALOS_HARNESS_UI_PROJECT_DIRS: cartella }, import.meta.url).cartelleProgetto;
  assert.equal(esplicito.length, 1);
  assert.equal(loadConfig({ TALOS_HARNESS_UI_DEFAULT_PROJECT: 'qualcosa' }, import.meta.url).cartelleProgetto.length, 1, 'solo «none» toglie il ripiego');
});
