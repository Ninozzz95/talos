/*
 * AVVIO FULMINE (2026-12-20): the window is born before the local server and wears a light shape until the real page is there.
 * The shell tests run the REAL main.mjs under the fake Electron of `fixtures/electron-finto`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { giraMain, portaLibera } from './fixtures/electron-finto/gira-main.mjs';

const qui = dirname(fileURLToPath(import.meta.url));
const desktop = join(qui, '..');
const prove = mkdtempSync(join(tmpdir(), 'talos-avvio-fulmine-'));
test.after(() => { try { rmSync(prove, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a file still open */ } });
const modulo = nome => import(new URL('../' + nome, import.meta.url));

test('AVVIO-FULMINE-01 — the window comes first with the shape, the page follows, and the shape is handed nothing', async () => {
  const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'lento' } });
  assert.equal(rapporto?.fine, 'copione', errori);
  assert.deepEqual(rapporto.ordine.slice(0, 3), ['finestra', 'forma', 'pagina'], 'window, shape, page: ' + rapporto.ordine.join());
  assert.match(rapporto.file[0], /^file:.*\/forma-avvio\.html#(scuro|chiaro)(-talos)?$/u);
  assert.equal(rapporto.copioniAllaForma, 0, 'no script runs in the shape: the update and GPU states carry tokens');
  assert.ok(rapporto.file.every(f => !/token|[0-9a-f]{32}/iu.test(f.split('/').pop())), 'no token in the address of the shape');
  const p = rapporto.preferenze[0];
  assert.equal(p.preload, undefined); assert.equal(p.contextIsolation, true); assert.equal(p.sandbox, true); assert.equal(p.nodeIntegration, false);
});

test('AVVIO-FULMINE-02 — a server that dies at start-up still ends in the error dialog, over a window already there', async () => {
  const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'morto' } });
  assert.equal(rapporto?.fine, 'dialogo', errori);
  assert.equal(rapporto.dialogoAPronta, true, 'a dialog before Electron is ready would throw');
  assert.equal(rapporto.ordine[0], 'finestra'); assert.deepEqual(rapporto.indirizzi, [], 'no page without a healthy server');
});

test('AVVIO-FULMINE-03 — quitting while the server is still starting: the page is never loaded and no dialog appears', async () => {
  const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'lento', PROVA_DURANTE: 'before-quit' } });
  assert.ok(rapporto, errori);
  assert.equal(rapporto.ordine[0], 'finestra'); assert.deepEqual(rapporto.indirizzi, []); assert.deepEqual(rapporto.dialoghi, []); assert.deepEqual(rapporto.errori, []);
});

test('AVVIO-FULMINE-04 — a second instance while the server is starting: one window only, and one page', async () => {
  const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'lento', PROVA_DURANTE: 'second-instance' } });
  assert.ok(rapporto, errori);
  assert.equal(rapporto.paginaPrima, 0, 'the second instance must arrive before the page');
  assert.equal(rapporto.ordine.filter(x => x === 'forma').length, 1);
  assert.equal(rapporto.ordine.filter(x => x === 'pagina').length, 1);
  assert.deepEqual(rapporto.errori, []);
});

test('AVVIO-FULMINE-05 — the shape is inert: strict policy, no script, no address, nothing from the network', () => {
  const testo = readFileSync(join(desktop, 'forma-avvio.html'), 'utf8');
  assert.match(testo, /http-equiv="Content-Security-Policy"[^>]*default-src 'none'/u);
  assert.doesNotMatch(testo, /<script|\son\w+=|https?:\/\/(?!www\.w3\.org)|token/iu);
});

test('AVVIO-FULMINE-06 — the kept colours: only colours come back, and a Windows theme change drops the old side', async () => {
  const { leggiForma, salvaForma, documentoDellApp } = await modulo('forma-avvio.mjs');
  const file = join(prove, 'forma.json');
  assert.deepEqual(leggiForma(file, { sistemaScuro: false }), { fondo: '#f6f4f2', barra: '#f6f4f2', frammento: 'chiaro-talos', stile: '' });
  for (const c of ['#c98b32', '#edf2f7', '#705124', '#111827']) assert.ok(readFileSync(join(desktop, 'forma-avvio.html'), 'utf8').includes(c), `${c}: a first start wears Forge`);
  assert.equal(salvaForma(file, { chiaro: false, fondo: 'rgb(8, 11, 17)', accento: 'rgb(10, 20, 30)', testo: 'rgb(240, 1, 2)', barra: '#080b11' }, true), true);
  assert.deepEqual(leggiForma(file, { sistemaScuro: true }), { fondo: '#080b11', barra: '#080b11', frammento: 'scuro', stile: 'main{--a:#0a141e!important;--t:#f00102!important;--v:12%!important}' });
  assert.equal(salvaForma(file, { chiaro: false, fondo: 'rgb(8, 11, 17)', accento: 'rgb(10, 20, 30)', testo: 'rgb(240, 1, 2)', barra: '#080b11' }, true), false, 'same colours, no write');
  assert.equal(leggiForma(file, { sistemaScuro: false }).frammento, 'chiaro-talos', 'the page followed Windows, and Windows is light now');
  writeFileSync(file, JSON.stringify({ schema: 1, chiaro: false, fondo: 'url(http://x)', sistemaScuro: true }));
  assert.equal(leggiForma(file, { sistemaScuro: true }).fondo, '#080b11', 'a value that is not a colour is refused');
  assert.equal(salvaForma(file, { chiaro: true, fondo: 'color(srgb 0.963333 0.958627 0.948627)', accento: 'color(srgb 0.438824 0.316392 0.143137)', testo: 'rgb(17, 24, 39)' }, true), true);
  assert.deepEqual(leggiForma(file, { sistemaScuro: true }), { fondo: '#f6f4f2', barra: '#f6f4f2', frammento: 'chiaro-talos', stile: 'main{--a:#705124!important;--t:#111827!important;--v:10%!important}' }, 'a mixed colour, as Chromium resolves the default theme on the light side, is kept');
  for (const fondo of ['javascript:1', 'color(srgb 1 1)', 'color(srgb 0 0 0);x:url(y)']) assert.equal(salvaForma(file, { chiaro: false, fondo }, true), false, fondo);
  const a = url => ({ getURL: () => url });
  assert.equal(documentoDellApp(a('http://127.0.0.1:5000/x'), 'http://127.0.0.1:5000'), true);
  for (const url of ['file:///C:/forma-avvio.html', 'http://127.0.0.1:5001/', 'http://127.0.0.1:5000.evil.test/', '']) assert.equal(documentoDellApp(a(url), 'http://127.0.0.1:5000'), false, url);
  assert.equal(documentoDellApp(a('file:///x'), null), false);
});

test('AVVIO-FULMINE-07 — readiness: the message wakes the check, the file is the fallback, neither skips the port check nor the credential', async () => {
  const { ascoltaPronto, attendiServer } = await modulo('salute-figlio.mjs');
  const reportFile = join(prove, 'stretta.json'); const richieste = [];
  const chiedi = async (url, o) => { richieste.push([url, o.headers.cookie]); return { status: 200 }; };
  const giro = (handle, scadenzaMs = 2000) => attendiServer({ handle, token: 'T', fermo: () => false, chiedi, scadenzaMs });
  const proc = new EventEmitter(); const pronto = ascoltaPronto(proc);
  setTimeout(() => proc.emit('message', { tipo: 'pronto', host: '127.0.0.1', port: 5000 }), 40);
  assert.equal(await giro({ pronto, port: 5000, reportFile }), 'http://127.0.0.1:5000');
  assert.deepEqual(richieste, [['http://127.0.0.1:5000/api/v1/health', 'talos_token=T']]);
  for (const dati of [{ host: '127.0.0.1', port: 5001 }, { host: '10.0.0.1', port: 5000 }]) {
    const p = new EventEmitter(); const falso = ascoltaPronto(p); p.emit('message', { tipo: 'pronto', ...dati });
    assert.equal(await giro({ pronto: falso, port: 5000, reportFile }, 120), null, JSON.stringify(dati));
  }
  assert.equal(richieste.length, 1, 'a wrong address is never asked');
  setTimeout(() => writeFileSync(reportFile, JSON.stringify({ host: '127.0.0.1', port: 5000 })), 60);
  assert.equal(await giro({ pronto: ascoltaPronto(new EventEmitter()), port: 5000, reportFile }), 'http://127.0.0.1:5000', 'silent child: the file answers');
  assert.equal(await giro({ pronto: ascoltaPronto(new EventEmitter()), port: 5000, reportFile, terminato: true }), null);
});

test('AVVIO-FULMINE-08 — the kept engine: used only for the same version, files and preference, with the path of this package, and asked again', async () => {
  const { motoreAllAvvio, leggiMotoreSalvato } = await modulo('motore-avvio.mjs');
  const dir = join(prove, 'motore'); mkdirSync(dir); const file = join(dir, 'motore.json');
  const localRuntime = { vulkan: join(dir, 'v.exe'), cpu: join(dir, 'c.exe') }; for (const f of Object.values(localRuntime)) writeFileSync(f, 'x');
  const percorsi = { localRuntime }; let chiamate = 0;
  const vulkan = { percorso: localRuntime.vulkan, variante: 'vulkan', dispositivi: ['Vulkan0: Scheda'], motivo: 'm' };
  let risposta = vulkan; const scegli = async () => { chiamate += 1; return risposta; };
  const avvia = (altro = {}) => motoreAllAvvio({ file, percorsi, preferenza: 'auto', versione: '1', env: {}, scegli, ...altro });
  assert.equal((await avvia()).riverifica, null); assert.equal(chiamate, 1);
  const secondo = await avvia(); assert.equal(chiamate, 1, 'the second start asks nobody'); assert.equal(secondo.motoreLocale.percorso, localRuntime.vulkan);
  assert.equal((await secondo.riverifica()).cambiata, false); assert.equal(chiamate, 2);
  const opzioni = { percorsi, preferenza: 'auto', versione: '1' };
  assert.equal(leggiMotoreSalvato(file, { ...opzioni, versione: '2' }), null); assert.equal(leggiMotoreSalvato(file, { ...opzioni, preferenza: 'vulkan' }), null);
  const salvato = JSON.parse(readFileSync(file, 'utf8')); salvato.scelta.percorso = 'C:\\evil.exe'; writeFileSync(file, JSON.stringify(salvato));
  assert.equal(leggiMotoreSalvato(file, opzioni).percorso, localRuntime.vulkan, 'the file never names the executable');
  risposta = { percorso: null, variante: 'assente', dispositivi: [], motivo: 'guasto' };
  assert.equal((await (await avvia()).riverifica()).cambiata, true);
  assert.equal(leggiMotoreSalvato(file, opzioni), null, 'an engine that is gone is not used at the next start');
  assert.equal((await avvia()).motoreLocale.variante, 'assente'); assert.equal(leggiMotoreSalvato(file, opzioni), null, 'a missing engine is never kept');
  risposta = vulkan; await avvia(); writeFileSync(localRuntime.vulkan, 'another build'); assert.equal(leggiMotoreSalvato(file, opzioni), null, 'another executable');
});

test('AVVIO-FULMINE-09 — the child says it listens, once, for its own port only, and the cache variable does not reach the commands of the server', async () => {
  const bootstrap = join(desktop, 'child-bootstrap.mjs'); const cartella = join(prove, 'codice');
  const servizio = join(prove, 'servizio.mjs');
  writeFileSync(servizio, `import http from 'node:http';
    const apri = (porta, dove) => new Promise(r => { const s = http.createServer(); s.listen(porta, dove, () => r(s)); });
    const altro = await apri(0, '127.0.0.1'); const suo = await apri(Number(process.env.TALOS_HARNESS_UI_PORT), '127.0.0.1');
    altro.close(); suo.close(); await new Promise(r => setTimeout(r, 100));
    process.send({ tipo: 'ambiente', cache: process.env.TALOS_CACHE_CODICE ?? null }, () => process.exit(0));`);
  const porta = await portaLibera();
  const env = { ...process.env, TALOS_HARNESS_UI_PORT: String(porta), TALOS_CACHE_CODICE: cartella };
  const figlio = spawn(process.execPath, ['--import', pathToFileURL(bootstrap).href, servizio], { env, stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true });
  const messaggi = []; figlio.on('message', m => messaggi.push(m)); await once(figlio, 'exit');
  assert.deepEqual(messaggi.filter(m => m.tipo === 'pronto'), [{ tipo: 'pronto', host: '127.0.0.1', port: porta }]);
  assert.deepEqual(messaggi.find(m => m.tipo === 'ambiente'), { tipo: 'ambiente', cache: null });
  assert.ok(existsSync(cartella), 'the compile cache is on');
});

test('AVVIO-FULMINE-10 — asking the engine without stopping the shell gives the same answer as the blocking one', async () => {
  const { scegliMotoreLocale, scegliMotoreLocaleSenzaFermare } = await modulo('runtime.mjs');
  const percorsi = { localRuntime: { vulkan: 'v.exe', cpu: 'c.exe' } };
  const casi = [ // [list-devices, version]: exit code, text, or a probe over its time
    [{ status: 0, stdout: 'Available devices:\n  Vulkan0: Card (8192 MiB)\n' }, { status: 0 }], [{ status: 0, stdout: 'Available devices:\n  (none)\n' }, { status: 0 }],
    [{ status: 1 }, { status: 0 }], [{ status: 3221225781 }, { status: 3221225781 }], [{ status: null, error: { code: 'ETIMEDOUT' } }, { status: 0 }], [{ status: null, error: { code: 'ENOENT' } }, { status: null, error: { code: 'ENOENT' } }],
  ];
  for (const preferenza of ['auto', 'vulkan', 'cpu']) for (const [schede, versione] of casi) {
    const di = args => (args[0] === '--version' ? versione : schede);
    const esegui = (_p, args, opzioni, fine) => { assert.equal(opzioni.timeout, 15000); assert.equal(opzioni.shell, false); const e = di(args);
      setImmediate(() => fine(e.status === 0 ? null : e.error?.code === 'ETIMEDOUT' ? { killed: true, code: null } : { code: e.error?.code ?? e.status }, e.stdout ?? '', '')); };
    assert.deepEqual(await scegliMotoreLocaleSenzaFermare({ percorsi, env: {}, preferenza, esegui }), scegliMotoreLocale({ percorsi, env: {}, preferenza, sonda: (_p, args) => di(args) }), preferenza + JSON.stringify([schede, versione]));
  }
});

test('AVVIO-FULMINE-11 — a launch that fails before Electron is ready waits for it: the dialog still appears', async () => {
  const { rapporto, errori } = await giraMain(prove, { manuale: 'nope', ambiente: { PROVA_READY_MS: '1500' } });
  assert.equal(rapporto?.fine, 'dialogo', errori); assert.equal(rapporto.dialogoAPronta, true); assert.deepEqual(rapporto.indirizzi, []);
});

test('AVVIO-FULMINE-12 — only the compile cache of the running version stays', async () => {
  const { potaCacheCodice } = await modulo('motore-avvio.mjs');
  const cartella = join(prove, 'cache-codice'); for (const v of ['0.2.8', '0.2.9', '0.2.10']) mkdirSync(join(cartella, v, 'x'), { recursive: true });
  await potaCacheCodice(cartella, '0.2.10');
  assert.deepEqual(readdirSync(cartella), ['0.2.10']);
  await potaCacheCodice(join(prove, 'nulla'), '0.2.10');
});

test('AVVIO-FULMINE-13 — the page is loaded once, as soon as the port is open; the shell calls it ready only when the application is', async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'a-tappe', PROVA_TETTO_MS: '8000', PROVA_SENZA_COPIONE: '1' } });
  assert.ok(rapporto, errori);
  assert.equal(rapporto.indirizzi.filter(x => x.includes('?token=')).length, 1, rapporto.ordine.join());
  const pagina = registro.indexOf('Finestra pronta'); const pronto = registro.indexOf('Stato: pronto');
  assert.ok(pagina > 0 && pronto > pagina, registro); assert.deepEqual(rapporto.dialoghi, []); assert.deepEqual(rapporto.errori, []);
});

test('AVVIO-FULMINE-14 — an application that dies after the port is open ends in the error dialog: no endless restart, no mute page', { timeout: 60000 }, async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'muore-dopo', PROVA_TETTO_MS: '34000', PROVA_SENZA_COPIONE: '1' } });
  assert.equal(rapporto?.fine, 'dialogo', errori + registro.slice(-800));
  assert.equal(registro.includes('Stato: pronto'), false, 'it never was ready'); assert.match(registro, /Stato: arreso/u);
});

test('AVVIO-FULMINE-15 — «starting» is an open port, not a ready application: said once, and over the deadline it is a failed start', async () => {
  const { ascoltaPronto, attendiServer } = await modulo('salute-figlio.mjs');
  const giro = async (stati, scadenzaMs) => { let n = 0; const aperte = []; const proc = new EventEmitter(); const pronto = ascoltaPronto(proc); proc.emit('message', { tipo: 'pronto', host: '127.0.0.1', port: 5000 });
    const chiedi = async () => { const status = stati[Math.min(n, stati.length - 1)]; n += 1; return { status: 200, json: async () => ({ ok: true, data: { status } }) }; };
    return [await attendiServer({ handle: { pronto, port: 5000, reportFile: join(prove, 'assente.json') }, token: 'T', fermo: () => false, chiedi, scadenzaMs, portaAperta: a => aperte.push(a) }), aperte]; };
  assert.deepEqual(await giro(['starting', 'starting', 'ok'], 3000), ['http://127.0.0.1:5000', ['http://127.0.0.1:5000']]);
  assert.deepEqual(await giro(['starting'], 400), [null, ['http://127.0.0.1:5000']]);
  assert.deepEqual(await giro(['ok'], 400), ['http://127.0.0.1:5000', []]);
});

test('AVVIO-FULMINE-17 — the application gets ready while the page is still on its way: the page is asked for once', async () => {
  const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'a-tappe', PROVA_PAGINA_MS: '3000' } });
  assert.equal(rapporto?.fine, 'copione', errori);
  assert.equal(rapporto.ordine.filter(x => x === 'pagina').length, 1, rapporto.ordine.join());
  assert.deepEqual(rapporto.errori, []);
});

test('AVVIO-FULMINE-16 the logo is whole from the first frame and is the same drawing in the window and in the page: nothing moves, nothing is drawn', async () => {
  const forma = readFileSync(new URL('../forma-avvio.html', import.meta.url), 'utf8');
  const pagina = readFileSync(new URL('../../frontend/index.template.html', import.meta.url), 'utf8');
  const marchio = (s) => /<svg class="avvio-marchio"[\s\S]*?<\/svg>/u.exec(s)?.[0];
  assert.ok(marchio(forma)); assert.equal(marchio(forma), marchio(pagina));
  assert.equal((marchio(forma).match(/class="node"/gu) ?? []).length, 5); assert.equal((marchio(forma).match(/class="edge"/gu) ?? []).length, 4);
  assert.match(marchio(forma), /class="avvio-parola" d="M/u);
  const posto = (s) => /\.avvio-marchio\{([^}]*)\}/u.exec(s)?.[1];
  assert.equal(posto(forma), posto(pagina));
  const velo = pagina.slice(pagina.indexOf('#talosAvvio{position'), pagina.indexOf('</style>', pagina.indexOf('#talosAvvio{position')));
  for (const s of [forma, velo]) assert.doesNotMatch(s.replace(/\/\*[\s\S]*?\*\//gu, ''), /animation|@keyframes|opacity:0;will/u);
});

/* a clock moved by hand: `avanza(ms)` runs what is due */
function orologio() {
  let ora = 0; const sveglie = new Set();
  return { sveglie, dopo: (fn, ms) => { const s = { fn, a: ora + ms }; sveglie.add(s); return s; }, annulla: s => { sveglie.delete(s); },
    async avanza(ms) { ora += ms; for (const s of [...sveglie]) if (s.a <= ora) { sveglie.delete(s); s.fn(); } await new Promise(fatto => setImmediate(fatto)); } };
}
test('AVVIO-FULMINE-18 — the page waits for the first drawing of the shape, for a short time only: slow, never, already there, failed, closed', async () => {
  const { creaAttesaForma, ATTESA_FORMA_MS } = await modulo('forma-avvio.mjs');
  assert.ok(ATTESA_FORMA_MS > 0 && ATTESA_FORMA_MS <= 300, String(ATTESA_FORMA_MS));
  const giro = async () => { const o = orologio(); const fatti = []; const attesa = creaAttesaForma({ mostra: () => fatti.push('window'), dopo: o.dopo, annulla: o.annulla });
    return { o, fatti, attesa, pagina: async () => { void attesa.attendi().then(() => fatti.push('page')); await o.avanza(0); } }; };
  const lenta = await giro(); await lenta.pagina(); await lenta.o.avanza(ATTESA_FORMA_MS - 1); assert.deepEqual(lenta.fatti, [], 'slow: still waiting');
  lenta.attesa.disegnata(); await lenta.o.avanza(0); assert.deepEqual(lenta.fatti, ['window', 'page']); assert.equal(lenta.o.sveglie.size, 0, 'no timer is left behind');
  const mai = await giro(); await mai.pagina(); await mai.o.avanza(ATTESA_FORMA_MS - 1); assert.deepEqual(mai.fatti, []);
  await mai.o.avanza(1); assert.deepEqual(mai.fatti, ['window', 'page'], 'never: over the limit the window is shown anyway and the page goes');
  mai.attesa.disegnata(); await mai.pagina(); assert.deepEqual(mai.fatti, ['window', 'page', 'page'], 'a late drawing does not bring the window to the front again, and a later page never waits');
  const gia = await giro(); gia.attesa.disegnata(); assert.deepEqual(gia.fatti, ['window'], 'the window does not wait for the server'); await gia.pagina(); assert.deepEqual(gia.fatti, ['window', 'page'], 'already there: zero'); assert.equal(gia.o.sveglie.size, 0);
  const prima = await giro(); prima.attesa.senzaForma(); await prima.pagina(); assert.deepEqual(prima.fatti, ['window', 'page'], 'failed before: zero');
  const durante = await giro(); await durante.pagina(); durante.attesa.senzaForma(); await durante.o.avanza(0); assert.deepEqual(durante.fatti, ['window', 'page'], 'failed or closed while waiting: released at once'); assert.equal(durante.o.sveglie.size, 0);
});

for (const [forma, perche, attese] of [['0', 'ready at once', undefined], ['2500', 'slow', [{ scaduta: true }]], ['mai', 'never ready', [{ scaduta: true }]], ['errore', 'the file does not load', undefined]]) {
  test(`AVVIO-FULMINE-19 — the window is shown once, before the page is asked for (shape: ${perche})`, async () => {
    const { rapporto, errori } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'a-tappe', PROVA_FORMA: forma } });
    assert.equal(rapporto?.fine, 'copione', errori);
    assert.deepEqual(rapporto.attese, attese, 'nothing to wait for, no wait');
    assert.deepEqual(rapporto.mostre, [0], 'shown once, with no page asked for yet'); assert.equal(rapporto.ordine.filter(x => x === 'pagina').length, 1, rapporto.ordine.join()); assert.deepEqual(rapporto.errori, []);
  });
}

test('AVVIO-FULMINE-20 — a window closed while the page waits for the shape: no page for it, no dialog, no error', async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'a-tappe', PROVA_FORMA: 'chiusa', PROVA_TETTO_MS: '6000' } });
  assert.ok(rapporto, errori);
  assert.deepEqual(rapporto.attese[0], { scaduta: false }, 'released at once, not at the limit');
  assert.equal(rapporto.mostre, undefined, 'a closed window is not shown');
  /* the fake does not quit with its last window: the service gets ready and opens a new one, and only that one gets the page */
  assert.equal(rapporto.ordine.slice(0, 5).join(), 'finestra,forma,finestra,forma,pagina', registro);
  assert.doesNotMatch(registro, /Pagina non caricata/u); assert.deepEqual(rapporto.dialoghi, []); assert.deepEqual(rapporto.errori, []);
});

test('AVVIO-FULMINE-21 — a window destroyed before it was ever shown: never shown, never given the page, and the next one gets it', async () => {
  const { rapporto, errori, registro } = await giraMain(prove, { ambiente: { PROVA_SERVIZIO: 'a-tappe', PROVA_FORMA: 'distrutta', PROVA_TETTO_MS: '6000' } });
  assert.ok(rapporto, errori); assert.deepEqual(rapporto.errori, []);
  assert.equal(rapporto.mostre, undefined, 'a destroyed window is not shown');
  assert.equal(rapporto.ordine.slice(0, 5).join(), 'finestra,forma,finestra,forma,pagina', registro);
  assert.doesNotMatch(registro, /Pagina non caricata/u); assert.deepEqual(rapporto.dialoghi, []);
});
