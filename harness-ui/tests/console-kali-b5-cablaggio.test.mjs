/*
 * TALOS Cyber B5, cablaggio (16/12/2026): la Console Kali collegata al server VERO.
 * Prima di questo giro `createHttpApp` sapeva creare il servizio Kali (`kaliConfig`), ma `server.mjs` non gli passava niente:
 * nel prodotto le rotte `/api/v1/cyber/kali/*` non avevano servizio né interruttore.
 * ⇒ La prova avvia il `server.mjs` VERO con una cartella dati di prova (mai %APPDATA%\TALOS) e controlla:
 *   - interruttore spento (nessun file): lo stato dice «spenta»;
 *   - interruttore acceso ma senza chiavi delle ricevute: lo stato dice CHE COSA manca, con 200, senza errore e senza toccare WSL;
 *   - interruttore acceso e chiavi delle ricevute: il registro firmato nasce nella cartella dati, con il keyId delle ricevute.
 * ⛔ Mai la rotta `stato` con le chiavi sul server vero: chiederebbe a wsl.exe. Quella si prova qui sotto, in processo, con un wsl.exe finto.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createServer as creaServerTcp } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(RADICE, p)).href);
const { generateHarnessReceiptKeypair } = await carica('src/harness-receipt-keypair.mjs');
const MOLTIPLICATORE_CI = process.env.CI && process.env.CI !== 'false' ? 4 : 1;
const FILE_INTERRUTTORE = '.cyber-impostazione.json';

async function portaLibera() {
  const s = creaServerTcp();
  await new Promise((fatto) => s.listen(0, '127.0.0.1', fatto));
  const { port } = s.address();
  await new Promise((fatto) => s.close(fatto));
  return port;
}

/** Il server vero, con una cartella dati tutta sua. `chiavi`: la coppia delle ricevute, passata come la passa il guscio (ambiente). */
async function avviaServerVero(t, { chiavi = null } = {}) {
  const radice = cartellaDiProva('talos-kali-cablaggio-');
  const dati = join(radice, 'desktop');
  const temp = join(radice, 'temp');
  for (const d of [temp, join(radice, 'workspace'), dati, join(radice, 'locale')]) mkdirSync(d, { recursive: true });
  const porta = await portaLibera();
  const env = {
    ...process.env,
    TALOS_HARNESS_UI_HOST: '127.0.0.1', TALOS_HARNESS_UI_PORT: String(porta), TALOS_HARNESS_UI_TOKEN: '',
    TALOS_HARNESS_UI_PROJECT_DIRS: join(radice, 'workspace'), TALOS_HARNESS_UI_SESSIONS_DIR: join(radice, 'sessions'),
    TALOS_HARNESS_UI_WORKFLOW_DIR: join(radice, 'workflow'),
    TALOS_DESKTOP_DATA_DIR: dati, TALOS_HARNESS_UI_KEYRING: 'memoria', TALOS_HARNESS_UI_KEYRING_SCOPE: '', TALOS_SCRATCH_DIR: join(radice, 'scratch'),
    LOCALAPPDATA: join(radice, 'locale'),
    TEMP: temp, TMP: temp, TMPDIR: temp,
  };
  delete env.TALOS_HARNESS_RECEIPT_KEY_ID;
  delete env.TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64;
  if (chiavi) { env.TALOS_HARNESS_RECEIPT_KEY_ID = chiavi.keyId; env.TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64 = chiavi.privateKeyBase64; }
  const figlio = spawn(process.execPath, ['server.mjs', '--senza-gettone=prove'], { cwd: RADICE, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
  t.after(() => { figlio.kill(); });
  let coda = '';
  for (const flusso of [figlio.stdout, figlio.stderr]) flusso.on('data', (c) => { coda = (coda + c).slice(-3000); });
  const base = `http://127.0.0.1:${porta}`;
  let pronto = false;
  for (let i = 0; i < 150 * MOLTIPLICATORE_CI && figlio.exitCode === null; i += 1) {
    try { if ((await fetch(`${base}/api/v1/health`, { signal: AbortSignal.timeout(300) })).ok) { pronto = true; break; } } catch {}
    await delay(100);
  }
  assert.ok(pronto, `il server non è partito: ${coda}`);
  const accendi = (acceso) => {
    const f = join(dati, FILE_INTERRUTTORE);
    if (acceso === null) rmSync(f, { force: true }); else writeFileSync(f, JSON.stringify({ acceso }), 'utf8');
  };
  const gesto = { Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };
  const chiama = async (metodo, via, corpo) => {
    const r = await fetch(`${base}/api/v1/cyber/kali/${via}`, { method: metodo, headers: metodo === 'POST' ? gesto : {}, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
    const testo = await r.text();
    let json = null; try { json = JSON.parse(testo); } catch { /* vuoto */ }
    return { status: r.status, json, testo };
  };
  return { dati, chiama, accendi, coda: () => coda };
}

test('CABLAGGIO-01 — server vero, senza la coppia nell\'ambiente: spento non nasce niente; acceso le chiavi nascono da sole nella cartella dati', async (t) => {
  /* Giro 2 (16/12/2026): prima diceva «mancano le chiavi» per sempre, perché nessun lanciatore imposta la coppia delle ricevute.
     ⛔ Niente `stato` da acceso qui: con le chiavi pronte chiederebbe a wsl.exe (vedi CABLAGGIO-03, con un wsl.exe finto). */
  const { chiama, accendi, dati, coda } = await avviaServerVero(t);
  const spenta = await chiama('GET', 'stato');
  assert.equal(spenta.status, 200);
  assert.deepEqual(spenta.json.data, { acceso: false }, 'senza il file dell\'interruttore le funzioni cyber sono spente');
  assert.equal((await chiama('GET', 'registro')).json.error.code, 'KALI_CYBER_SPENTA');
  assert.equal(existsSync(join(dati, '.cyber')), false, 'da spente non nasce niente su disco');
  accendi(true);
  const carte = await chiama('GET', 'carte');
  assert.equal(carte.status, 200, carte.testo);
  const registro = await chiama('GET', 'registro');
  assert.equal(registro.status, 200, `il registro nasce con le chiavi della cartella dati: ${registro.testo}`);
  const file = join(dati, '.cyber', 'chiavi-ricevute.env');
  assert.ok(existsSync(file), 'la coppia sta in <dati>/.cyber/chiavi-ricevute.env');
  const testo = readFileSync(file, 'utf8');
  const keyId = /^TALOS_HARNESS_RECEIPT_KEY_ID=(.+)$/mu.exec(testo)?.[1]?.trim();
  const privata = /^TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64=(.+)$/mu.exec(testo)?.[1]?.trim();
  assert.equal(registro.json.data.keyId, keyId, 'il registro usa la coppia del file');
  assert.equal(registro.json.data.integra, true);
  const pem = Buffer.from(privata, 'base64').toString('utf8').split('\n')[1];
  for (const [nome, v] of [['risposte', carte.testo + registro.testo], ['log', coda()]]) {
    assert.equal(v.includes(privata) || v.includes(pem), false, `la privata non esce nelle ${nome}`);
  }
  accendi({ acceso: 'sì' }.acceso); // un valore che non è true resta spento
  assert.deepEqual((await chiama('GET', 'stato')).json.data, { acceso: false });
});

test('CABLAGGIO-02 — server vero, acceso e con la coppia delle ricevute: il registro firmato nasce nella cartella dati', async (t) => {
  const chiavi = generateHarnessReceiptKeypair();
  const { chiama, accendi, dati, coda } = await avviaServerVero(t, { chiavi });
  accendi(true);
  const carte = await chiama('GET', 'carte');
  assert.equal(carte.status, 200, `oggi il servizio manca: ${carte.testo} ${coda().slice(-400)}`);
  assert.deepEqual(carte.json.data, []);
  const registro = await chiama('GET', 'registro');
  assert.equal(registro.status, 200, registro.testo);
  assert.equal(registro.json.data.keyId, chiavi.keyId, 'il registro usa la coppia delle ricevute, non una chiave nuova');
  assert.equal(registro.json.data.integra, true);
  const prova = await chiama('POST', 'ambito/prova', { dominio: 'esempio.it' });
  assert.equal(prova.status, 200, prova.testo);
  assert.equal(prova.json.data.dominio, 'esempio.it');
  const ferma = await chiama('POST', 'carte/AAAAAAAAAAAAAAAAAAAAAA/rifiuta', {});
  assert.equal(ferma.json?.error?.code, 'KALI_CARTA_NON_TROVATA', 'le rotte POST arrivano al servizio');
  accendi(null);
  assert.deepEqual((await chiama('GET', 'stato')).json.data, { acceso: false }, 'tolto il file, si spegne subito');
  assert.ok(!existsSync(join(RADICE, '.cyber')), 'nella cartella del codice non arriva niente');
});

/** Un wsl.exe finto (nessun WSL vero): risponde a `-l -v` con TALOS-Kali installata, in UTF-16LE come quello vero. */
function wslFinto() {
  const chiamate = [];
  const spawnFn = (programma, argomenti) => {
    chiamate.push({ programma, argomenti: [...argomenti] });
    const figlio = new EventEmitter();
    figlio.stdout = new EventEmitter();
    figlio.stderr = new EventEmitter();
    process.nextTick(() => {
      if (argomenti[0] === '-l') figlio.stdout.emit('data', Buffer.from('\uFEFF  NAME STATE VERSION\r\n* Ubuntu Running 2\r\n  TALOS-Kali Stopped 2\r\n', 'utf16le'));
      figlio.emit('close', 0);
    });
    return figlio;
  };
  return { spawnFn, chiamate };
}

test('CABLAGGIO-03 — la stessa configurazione del server, in processo, con un wsl.exe finto: lo stato dice installata e il registro scrive', async (t) => {
  const { kaliConfigDelServer, interruttoreCyber } = await carica('src/kali-del-server.mjs');
  const { createHttpApp } = await carica('src/http-app.mjs');
  const { creaCasaKali } = await carica('src/kernel/casa-kali.mjs');
  const radice = cartellaDiProva('talos-kali-cablaggio-ip-');
  const chiavi = generateHarnessReceiptKeypair();
  const firmaRicevute = { keyId: chiavi.keyId, chiavePrivata: Buffer.from(chiavi.privateKeyBase64, 'base64').toString('utf8') };
  const wsl = wslFinto();
  const casa = creaCasaKali({ spawnFn: wsl.spawnFn, piattaforma: 'win32', env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: join(radice, 'locale') } });
  const kaliConfig = kaliConfigDelServer({ cartellaDati: radice, firmaRicevute, casa });
  assert.equal(kaliConfig.chiavi.chiavePubblica.trim(), Buffer.from(chiavi.publicKeyBase64, 'base64').toString('utf8').trim(), 'la pubblica è quella della coppia');
  writeFileSync(join(radice, FILE_INTERRUTTORE), JSON.stringify({ acceso: true }), 'utf8');
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, funzioniCyberAccese: interruttoreCyber(join(radice, FILE_INTERRUTTORE)), kaliConfig });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const get = (via) => new Promise((ok, ko) => {
    request({ host: '127.0.0.1', port: porta, method: 'GET', path: `/api/v1/cyber/kali/${via}` }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; }); rs.on('end', () => ok({ status: rs.statusCode, json: JSON.parse(b) }));
    }).on('error', ko).end();
  });
  const stato = await get('stato');
  assert.equal(stato.status, 200);
  assert.equal(stato.json.data.installata, true);
  assert.equal(stato.json.data.disponibile, true);
  assert.deepEqual(stato.json.data.mancano, []);
  assert.deepEqual(wsl.chiamate.map((c) => c.argomenti), [['-l', '-v']], 'solo la domanda dell\'elenco, al wsl.exe finto');
  // una carta del kernel scrive la sua voce nel registro firmato: il file nasce sotto la cartella dati
  app.servizioKali.chiediConferma({ comando: 'nmap -sV esempio.it', sito: 'esempio.it', titolo: 'Prova', chi: 'modello' });
  const registro = await get('registro');
  assert.equal(registro.json.data.integra, true);
  assert.equal(registro.json.data.keyId, chiavi.keyId);
  assert.equal(registro.json.data.totale, 1);
  const percorso = join(radice, '.cyber', 'kali', 'registro.jsonl');
  assert.ok(existsSync(percorso), 'il registro sta in <cartella dati>/.cyber/kali');
  assert.match(readFileSync(percorso, 'utf8'), /nmap -sV esempio\.it/u);
});
