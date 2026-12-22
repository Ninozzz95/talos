/*
 * TALOS Cyber B4 (PIANO-CYBER-B-KALI.md «B4»): Console Kali, registro firmato a catena, attrezzo `kali_run`.
 *   Niente wsl.exe, niente rete: spawn e PTY finti, chiavi Ed25519 generate qui. ATT_ROOT = la cartella harness-ui da provare (mutanti).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ambitoVerificato } from './aiuto/ambito-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const RK = await carica('src/kernel/registro-kali.mjs');
const CK = await carica('src/kernel/console-kali.mjs');
const KR = await carica('src/kernel/attrezzo-kali-run.mjs');
const { argomentiWslAmmessi } = await carica('src/kernel/casa-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');
const { createHttpApp } = await carica('src/http-app.mjs');
const { creaRegistroSchedeTerminale } = await carica('src/terminal-registry.mjs');
const { etichettaSandbox } = await carica('src/kernel/etichetta-sandbox.mjs');

const chiavi = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', { privateKeyEncoding: { format: 'pem', type: 'pkcs8' }, publicKeyEncoding: { format: 'pem', type: 'spki' } });
  return { chiavePrivata: privateKey, chiavePubblica: publicKey, keyId: 'talos-harness-receipt-prova' };
};
const cartella = (t) => { const d = mkdtempSync(join(tmpdir(), 'talos-b4-')); t.after(() => rimuoviCartellaDiProva(d)); return d; };
const registroSu = (t, K = chiavi()) => { const percorso = join(cartella(t), 'kali', 'registro.jsonl'); return { K, percorso, R: RK.creaRegistroKali({ percorso, ...K }) }; };

function ptyFinta() {
  const scritti = []; let onData = null; let onExit = null; const avvii = [];
  const spawnPtyFn = (comando, argomenti, opzioni) => {
    avvii.push({ comando, argomenti, opzioni });
    return { write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit: (f) => { onExit = f; } };
  };
  return { spawnPtyFn, scritti, avvii, emetti: (d) => onData(d), esci: (c) => onExit({ exitCode: c, signal: null }) };
}

function spawnFinto({ uscita = 'ok\n', codice = 0, mai = false } = {}) {
  const chiamate = [];
  const fn = (comando, argomenti, opzioni) => {
    chiamate.push({ comando, argomenti, opzioni });
    const f = new EventEmitter(); f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.kill = () => setImmediate(() => f.emit('close', null));
    if (!mai) setImmediate(() => { f.stdout.emit('data', Buffer.from(uscita)); f.emit('close', codice); });
    return f;
  };
  return { fn, chiamate };
}

// ---------------------------------------------------------------- prove rosse del piano

test('B4 rossa 1: senza ambito valido la console parte SOLO verso il laboratorio (anche con un oggetto che somiglia a un ambito)', async () => {
  for (const finto of [null, undefined, {}, { host: new Set(['example.com']), laboratorio: [] }]) {
    const s = CK.sceltaShellKali({ ambito: finto });
    assert.equal(s.destinazione, 'laboratorio');
    assert.deepEqual(s.argomenti.slice(0, 8), ['-d', 'TALOS-Kali', '-u', 'root', '--exec', '/opt/talos/entra', 'laboratorio', 'talos']);
    assert.equal(argomentiWslAmmessi(s.argomenti), true);
  }
  const vero = await ambitoVerificato(ROOT, { host: ['bersaglio.example'] });
  const s = CK.sceltaShellKali({ ambito: vero });
  assert.equal(s.destinazione, 'ambito');
  assert.equal(s.argomenti[6], 'ambito');
  assert.equal(s.enforcement, 'talos-kali');
  assert.match(CK.SCRIPT_ENTRA, /ambito\) ns=talos-ambito ;;/);
  assert.match(CK.SCRIPT_ENTRA, /laboratorio\) ns=talos-poligono ;;/);
});

test('B4 rossa 2: ogni riga della persona e ogni comando del modello hanno una voce firmata che si verifica senza rete', async (t) => {
  const { K, percorso, R } = registroSu(t);
  const P = ptyFinta();
  const reg = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, ambienteFn: () => ({}), funzioniCyberAcceseFn: () => true, registroKali: R });
  reg.apri({ id: 'k1', cartella: 'C:/x', tipo: 'kali' });
  assert.equal(P.avvii[0].comando, 'wsl.exe');
  assert.ok(P.avvii[0].argomenti.includes('laboratorio'));
  reg.scrivi('k1', 'id'); P.emetti('id'); reg.scrivi('k1', 'x\x7f\r'); // giro 6: la shell rimanda i tasti (eco), quindi e un comando
  P.emetti('uid=1000(talos)\n');
  reg.scrivi('k1', 'nmap -sT 10.231.78.5\r');
  const S = spawnFinto({ uscita: 'porte\n' });
  await KR.eseguiKaliRun({ argv: ['nmap', '-sT', '-p', '80', '10.231.78.5'], target: '10.231.78.5' },
    { funzioniCyberAccese: true, registro: R, piattaforma: 'win32', spawnFn: S.fn });
  P.esci(0);
  const testo = readFileSync(percorso, 'utf8');
  const esito = RK.verificaRegistroKali(testo, K.chiavePubblica);
  assert.equal(esito.ok, true, JSON.stringify(esito.errore));
  assert.equal(esito.voci, 5);
  const voci = testo.trim().split('\n').map((r) => JSON.parse(r));
  assert.deepEqual(voci.map((v) => [v.chi, v.comando, v.esito]), [
    ['persona', 'id', 'inviata'], ['persona', 'nmap -sT 10.231.78.5', 'inviata'],
    ['modello', '["/usr/bin/nmap","-sT","-p","80","10.231.78.5"]', 'avviato'], // B4R2: la voce va su disco PRIMA del lancio
    ['modello', '["/usr/bin/nmap","-sT","-p","80","10.231.78.5"]', 'exit:0'], ['persona', '', 'uscita:0']]);
  assert.equal(voci[1].hashUscita, createHash('sha256').update('uid=1000(talos)\n').digest('hex'));
  assert.equal(voci[3].hashUscita, createHash('sha256').update('porte\n').digest('hex'));
  assert.equal(voci[3].bersaglio, '10.231.78.5');
  for (const v of voci) for (const c of ['chi', 'comando', 'bersaglio', 'esito', 'hashUscita', 'ora', 'prev', 'signature']) assert.ok(c in v, c);
  assert.equal(RK.verificaRegistroKali(testo, K.chiavePubblica, { ancora: esito.ultimoHash }).ok, true);
});

test('B4 rossa 3: un kali_run dal telefono passa SEMPRE dal PC (wsl.exe sul PC, voce «via: telefono»); un kernel non Windows rifiuta', async (t) => {
  const { K, percorso, R } = registroSu(t);
  const S = spawnFinto();
  const r = await KR.eseguiKaliRun({ argv: ['curl', '-s', 'http://10.231.78.5/'], target: '10.231.78.5' },
    { funzioniCyberAccese: true, registro: R, via: 'telefono', piattaforma: 'win32', spawnFn: S.fn });
  assert.equal(S.chiamate[0].comando, 'wsl.exe');
  assert.equal(r.etichetta, 'talos-kali');
  assert.deepEqual(readFileSync(percorso, 'utf8').trim().split('\n').map((l) => JSON.parse(l).via), ['telefono', 'telefono']);
  assert.equal(RK.verificaRegistroKali(readFileSync(percorso, 'utf8'), K.chiavePubblica).ok, true);
  for (const piattaforma of ['android', 'linux', 'darwin']) {
    const S2 = spawnFinto();
    await assert.rejects(KR.eseguiKaliRun({ argv: ['curl', 'http://10.231.78.5/'], target: '10.231.78.5' },
      { funzioniCyberAccese: true, registro: R, via: 'telefono', piattaforma, spawnFn: S2.fn }), /only on the PC/);
    assert.equal(S2.chiamate.length, 0);
  }
});

// ---------------------------------------------------------------- registro

test('B4 rossa: registro manomesso ⇒ la verifica fallisce; voce tolta in mezzo ⇒ catena rotta; voci scambiate; coda tagliata con l\'ancora', (t) => {
  const { K, percorso, R } = registroSu(t);
  for (let i = 0; i < 4; i += 1) R.registra({ chi: 'persona', comando: `ls ${i}`, bersaglio: null, esito: 'inviata', hashUscita: null });
  const righe = readFileSync(percorso, 'utf8').trim().split('\n');
  const ancora = R.ultimoHash;
  const manomessa = [...righe]; manomessa[1] = manomessa[1].replace('ls 1', 'ls 9');
  assert.deepEqual(RK.verificaRegistroKali(manomessa.join('\n'), K.chiavePubblica).errore, { riga: 2, motivo: 'firma-non-valida' });
  const senza = righe.filter((_, i) => i !== 1);
  assert.equal(RK.verificaRegistroKali(senza.join('\n'), K.chiavePubblica).ok, false);
  const scambiate = [righe[0], righe[2], righe[1], righe[3]];
  assert.equal(RK.verificaRegistroKali(scambiate.join('\n'), K.chiavePubblica).ok, false);
  assert.deepEqual(RK.verificaRegistroKali(righe.slice(0, 3).join('\n'), K.chiavePubblica, { ancora }).errore.motivo, 'coda-tagliata');
  assert.equal(RK.verificaRegistroKali(righe.join('\n'), chiavi().chiavePubblica).ok, false, 'un\'altra chiave non verifica');
  const rifirmata = JSON.parse(righe[1]); delete rifirmata.signature;
  const conCampoNuovo = { ...JSON.parse(righe[1]), extra: 1 };
  assert.equal(RK.verificaRegistroKali([righe[0], JSON.stringify(conCampoNuovo)].join('\n'), K.chiavePubblica).errore.motivo, 'campi-non-validi');
  // la catena tolta in mezzo è «catena-rotta» anche se un falsario rinumera e rifirma con un'ALTRA chiave: firma-non-valida
  const v2 = JSON.parse(righe[2]);
  const n2 = RK.creaVoceRegistroKali({ chi: v2.chi, via: v2.via, comando: v2.comando, bersaglio: v2.bersaglio, esito: v2.esito, hashUscita: v2.hashUscita, ora: v2.ora }, { n: 2, prev: v2.prev, ...K });
  assert.deepEqual(RK.verificaRegistroKali([righe[0], JSON.stringify(n2)].join('\n'), K.chiavePubblica).errore, { riga: 2, motivo: 'catena-rotta' });
  const saltata = RK.creaVoceRegistroKali({ chi: 'persona', comando: 'z', bersaglio: null, esito: 'inviata', hashUscita: null, ora: v2.ora }, { n: 3, prev: RK.hashVoce(JSON.parse(righe[0])), ...K });
  assert.deepEqual(RK.verificaRegistroKali([righe[0], JSON.stringify(saltata)].join('\n'), K.chiavePubblica).errore, { riga: 2, motivo: 'numero-fuori-ordine' });
  // su un registro rotto non si riapre per scrivere
  writeFileSync(percorso, `${manomessa.join('\n')}\n`);
  assert.throws(() => RK.creaRegistroKali({ percorso, ...K }), (e) => e.code === 'KALI_REGISTRO_ROTTO');
});

test('B4: il registro riaperto continua la catena; chi è solo persona o modello', (t) => {
  const { K, percorso, R } = registroSu(t);
  R.registra({ chi: 'modello', comando: 'a', bersaglio: 'x', esito: 'exit:0', hashUscita: null });
  const R2 = RK.creaRegistroKali({ percorso, ...K });
  R2.registra({ chi: 'persona', comando: 'b', bersaglio: null, esito: 'inviata', hashUscita: null });
  const e = RK.verificaRegistroKali(readFileSync(percorso, 'utf8'), K.chiavePubblica);
  assert.equal(e.ok, true); assert.equal(e.voci, 2);
  assert.throws(() => R2.registra({ chi: 'root', comando: 'c', bersaglio: null, esito: 'inviata', hashUscita: null }),
    { message: 'registro Kali: «chi» deve essere persona o modello, non root' });
  assert.throws(() => R2.registra({ chi: 'modello', via: 'altrove', comando: 'c', bersaglio: null, esito: 'x', hashUscita: null }),
    { message: 'registro Kali: «via» deve essere pc o telefono, non altrove' });
});

// ---------------------------------------------------------------- console nel pty e nel server

test('B4 rossa: console Kali senza funzioni cyber ⇒ rifiuto, nel registro dei PTY e sulla rotta HTTP; senza registro firmato ⇒ rifiuto', async (t) => {
  const P = ptyFinta();
  const spenta = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, ambienteFn: () => ({}), registroKali: { registra() {} } });
  assert.throws(() => spenta.apri({ id: 'a', cartella: 'C:/x', tipo: 'kali' }), (e) => e.code === 'KALI_CYBER_SPENTA');
  const senzaRegistro = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, ambienteFn: () => ({}), funzioniCyberAcceseFn: () => true });
  assert.throws(() => senzaRegistro.apri({ id: 'b', cartella: 'C:/x', tipo: 'kali' }), (e) => e.code === 'KALI_REGISTRO_ASSENTE');
  assert.throws(() => senzaRegistro.apri({ id: 'c', cartella: 'C:/x', tipo: 'root' }),
    { code: 'QUERY_INVALID', message: 'Unknown terminal type.' });
  assert.equal(P.avvii.length, 0);

  for (const acceso of [false, true]) {
    const terminalRegistry = creaRegistroSchedeTerminale({ cartellaDiSessione: () => null, cartellaStandalone: 'C:/x' });
    const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, terminalRegistry, funzioniCyberAccese: () => acceso });
    const server = createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    t.after(() => new Promise((r) => server.close(r)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (body) => fetch(`${base}/api/v1/terminals`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const kali = await post(JSON.stringify({ tipo: 'kali' }));
    assert.equal(kali.status, acceso ? 200 : 403);
    if (acceso) assert.equal(terminalRegistry.risolviPerConnessione((await kali.json()).data.terminalId).tipo, 'kali');
    else assert.equal((await kali.json()).error.code, 'KALI_CYBER_SPENTA');
    for (const cattivo of [{ tipo: 'root' }, { tipo: 'kali', utente: 'root' }, { tipo: 'KALI' }]) assert.equal((await post(JSON.stringify(cattivo))).status, 400);
    assert.equal((await post('{}')).status, 200, 'il terminale normale resta com\'era');
  }
});

test('B4: se il registro non scrive, la riga NON arriva alla shell (nessun comando senza voce)', () => {
  const P = ptyFinta();
  let rotto = false;
  const reg = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, ambienteFn: () => ({}), funzioniCyberAcceseFn: () => true,
    registroKali: { registra() { if (rotto) throw new Error('disco pieno'); } } });
  reg.apri({ id: 'k', cartella: 'C:/x', tipo: 'kali' });
  reg.scrivi('k', 'whoami\r');
  rotto = true;
  assert.throws(() => reg.scrivi('k', 'rm -rf /\r'), { message: 'disco pieno' });
  assert.equal(P.scritti.join(''), 'whoami\rrm -rf /\x15'); // B4R2: la riga resta senza Invio e la shell la cancella
});

// ---------------------------------------------------------------- kali_run

test('B4 rossa: kali_run con -sS/--privileged/sudo e le altre scansioni grezze ⇒ rifiuto; root mai dal modello', async (t) => {
  const vietati = [
    ['nmap', '-sS', 'x'], ['nmap', '-sU', 'x'], ['nmap', '-O', 'x'], ['nmap', '-sSV', 'x'], ['nmap', '-A', 'x'], ['nmap', '--privileged', '-sT', 'x'],
    ['nmap', '-PE', 'x'], ['nmap', '-sn', 'x'], ['nmap', '-D', 'RND:5', 'x'], ['nmap', '--send-eth', 'x'], ['/usr/bin/masscan', '-p80', 'x'],
    ['sudo', 'nmap', '-sT', 'x'], ['su', '-c', 'id'], ['doas', 'id'], ['runuser', '-u', 'root', 'id'], ['pkexec', 'id'], ['nsenter', '-t', '1', 'sh'],
    ['bash', '-c', 'nmap -sS x'], ['sh', '-c', 'id'], ['env', 'sudo', 'id'], ['python3', '-c', 'import os'], ['hping3', 'x'], ['zmap', 'x'],
    ['proxychains4', 'nmap', 'x'], ['wsl.exe', '-u', 'root'], ['curl', '-u', 'root', 'x'], ['sqlmap', '--user=root'], ['nmap', '-sT', 'x\ny'],
    'nmap -sT x', [], [1],
  ];
  for (const argv of vietati) assert.throws(() => KR.controllaArgvKaliRun(argv), (e) => e.code === 'KALI_RUN_RIFIUTATO', JSON.stringify(argv));
  for (const argv of [['nmap', '-sT', '-sV', '-Pn', '-p', '443', 'x'], ['nmap', '-sTV', 'x'], ['ffuf', '-u', 'http://x/FUZZ'], ['whatweb', 'https://x']]) {
    assert.deepEqual(KR.controllaArgvKaliRun(argv), [`/usr/bin/${argv[0]}`, ...argv.slice(1)]); // B4R2: percorso canonico
  }
  const { K, percorso, R } = registroSu(t);
  const S = spawnFinto();
  await assert.rejects(KR.eseguiKaliRun({ argv: ['sudo', 'id'], target: 'x' }, { funzioniCyberAccese: true, registro: R, piattaforma: 'win32', spawnFn: S.fn }),
    { code: 'KALI_RUN_RIFIUTATO', message: 'kali_run refused: root is never available to the model (sudo)' });
  await assert.rejects(KR.eseguiKaliRun({ argv: ['id'], target: 'x', utente: 'root' }, { funzioniCyberAccese: true, registro: R, piattaforma: 'win32', spawnFn: S.fn }), /unknown field/);
  await assert.rejects(KR.eseguiKaliRun({ argv: ['id'], target: 'x' }, { registro: R, piattaforma: 'win32', spawnFn: S.fn }), /cyber features are off/);
  assert.equal(S.chiamate.length, 0);
  const voci = readFileSync(percorso, 'utf8').trim().split('\n').map((r) => JSON.parse(r));
  assert.equal(voci[0].esito, 'rifiutato', 'anche un rifiuto ha la sua voce');
  assert.equal(RK.verificaRegistroKali(readFileSync(percorso, 'utf8'), K.chiavePubblica).ok, true);
  // l'utente finale del modello è sempre talos, nell'ambito via proxychains
  const vero = await ambitoVerificato(ROOT, { host: ['bersaglio.example'] });
  const { argomenti, destinazione } = KR.argomentiWslKaliRun({ argv: ['nmap', '-sT', 'bersaglio.example'], ambito: vero });
  assert.equal(destinazione, 'ambito');
  assert.deepEqual(argomenti.slice(5, 12), ['/opt/talos/entra', 'ambito', 'talos', 'proxychains4', '-q', '-f', '/etc/talos/proxychains-ambito.conf']);
  assert.equal(argomentiWslAmmessi(argomenti), true);
  assert.equal(CK.sceltaShellKali({ chiamante: 'modello', cartaRoot: true }).utente, 'talos');
  assert.equal(CK.sceltaShellKali({ chiamante: 'persona', cartaRoot: true }).utente, 'root');
  assert.throws(() => CK.argomentiIngressoKali({ destinazione: 'ovunque' }), { message: 'destinazione Kali sconosciuta: ovunque' });
});

test('B4: kali_run taglia l\'uscita con l\'hash dell\'intera, e il timeout uccide il processo', async (t) => {
  const { R } = registroSu(t);
  const lunga = 'A'.repeat(5000);
  const S = spawnFinto({ uscita: lunga });
  const r = await KR.eseguiKaliRun({ argv: ['curl', 'http://10.231.78.5/'], target: '10.231.78.5' }, { funzioniCyberAccese: true, registro: R, piattaforma: 'win32', spawnFn: S.fn, maxByte: 100 });
  assert.equal(r.uscita.length, 100); assert.equal(r.troncata, true); assert.equal(r.byteTotali, 5000);
  assert.equal(r.hashUscita, createHash('sha256').update(lunga).digest('hex'));
  assert.equal(r.destinazione, 'laboratorio');
  const M = spawnFinto({ mai: true });
  const t0 = Date.now();
  const scad = await KR.eseguiKaliRun({ argv: ['nmap', '-sT', 'x'], target: 'x', timeout_ms: 1000 }, { funzioniCyberAccese: true, registro: R, piattaforma: 'win32', spawnFn: M.fn });
  assert.equal(scad.esito, 'timeout'); assert.equal(scad.ok, false); assert.ok(Date.now() - t0 < 5000);
  assert.equal(KR.DEFINIZIONE_KALI_RUN.name, 'kali_run');
  assert.deepEqual(KR.DEFINIZIONE_KALI_RUN.input_schema.required, ['argv', 'target']);
  assert.match(etichettaSandbox('talos-kali'), /^talos-kali \(TALOS-Kali in WSL as user talos/);
});
