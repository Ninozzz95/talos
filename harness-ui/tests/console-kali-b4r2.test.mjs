/*
 * TALOS Cyber, cura B4R2 (verifica 16/12/2026, VERIFICA-A2R2-A3-B3R2-B4.md): ancora del registro, lucchetto, voce prima del lancio,
 *   nmap letto come nmap, elenco chiuso dei programmi, la console registra il comando e non i tasti, finestra dell'ambito, note B3.
 *   Niente wsl.exe, niente rete: spawn e PTY finti. ATT_ROOT = la cartella harness-ui da provare (mutanti).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync, createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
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
const AF = await carica('src/kernel/ambito-firmato.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const chiavi = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', { privateKeyEncoding: { format: 'pem', type: 'pkcs8' }, publicKeyEncoding: { format: 'pem', type: 'spki' } });
  return { chiavePrivata: privateKey, chiavePubblica: publicKey, keyId: 'talos-harness-receipt-prova' };
};
const cartella = (t) => { const d = mkdtempSync(join(tmpdir(), 'talos-b4r2-')); t.after(() => rimuoviCartellaDiProva(d)); return d; };
const voce = (comando) => ({ chi: 'persona', via: 'pc', comando, bersaglio: 'laboratorio', esito: 'inviata', hashUscita: null });
const nuovo = (t, K = chiavi()) => { const percorso = join(cartella(t), 'kali', 'registro.jsonl'); return { K, percorso, R: RK.creaRegistroKali({ percorso, ...K }) }; };
const apri = (percorso, K) => RK.creaRegistroKali({ percorso, ...K });
const motivoApertura = (percorso, K) => { try { apri(percorso, K); return 'aperto'; } catch (e) { return e.code; } };

function spawnFinto({ uscita = 'ok\n', codice = 0, mai = false, primaDi = null } = {}) {
  const chiamate = [];
  const fn = (comando, argomenti, opzioni) => {
    chiamate.push({ comando, argomenti, opzioni, visto: primaDi?.() });
    const f = new EventEmitter(); f.stdout = new EventEmitter(); f.stderr = new EventEmitter();
    f.kill = () => setImmediate(() => f.emit('close', null));
    if (!mai) setImmediate(() => { f.stdout.emit('data', Buffer.from(uscita)); f.emit('close', codice); });
    return f;
  };
  return { fn, chiamate };
}

function ptyFinta() {
  const scritti = []; let onData = null; let onExit = null;
  const spawnPtyFn = () => ({ write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit: (f) => { onExit = f; } });
  return { spawnPtyFn, scritti, emetti: (d) => onData(d), esci: (c) => onExit({ exitCode: c, signal: null }) };
}
function consoleKali() {
  const voci = []; const P = ptyFinta();
  const reg = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CK.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  return { voci, P, scrivi: (s) => reg.scrivi('k', s), shell: () => P.scritti.join('') };
}

// ---------------------------------------------------------------- 1. registro: ancora esterna firmata, lucchetto

test('R1 ancora: coda tagliata, file svuotato, file cancellato, ancora tolta ⇒ il registro si scopre rotto', (t) => {
  for (const guasto of ['taglia', 'svuota', 'cancella', 'togli-ancora']) {
    const { K, percorso, R } = nuovo(t);
    R.registra(voce('uno')); R.registra(voce('due')); R.registra(voce('tre'));
    assert.equal(R.verifica().ok, true);
    const righe = readFileSync(percorso, 'utf8').split('\n');
    if (guasto === 'taglia') writeFileSync(percorso, `${righe.slice(0, 2).join('\n')}\n`);
    if (guasto === 'svuota') writeFileSync(percorso, '');
    if (guasto === 'cancella') unlinkSync(percorso);
    if (guasto === 'togli-ancora') unlinkSync(RK.percorsoAncoraKali(percorso));
    assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).ok, false, guasto);
    assert.equal(motivoApertura(percorso, K), 'KALI_REGISTRO_ROTTO', guasto);
    assert.throws(() => R.registra(voce('dopo')), { code: 'KALI_REGISTRO_ROTTO' }, guasto);
  }
});

test('R2 ancora firmata: falsificarla o portarla indietro non passa; un arresto a metà scrittura si ripara', (t) => {
  const { K, percorso, R } = nuovo(t);
  R.registra(voce('uno'));
  const ancoraUno = readFileSync(RK.percorsoAncoraKali(percorso), 'utf8');
  R.registra(voce('due'));
  const a = JSON.parse(readFileSync(RK.percorsoAncoraKali(percorso), 'utf8'));
  writeFileSync(RK.percorsoAncoraKali(percorso), JSON.stringify({ ...a, voci: 1 }));
  assert.equal(motivoApertura(percorso, K), 'KALI_REGISTRO_ROTTO');
  // ancora vecchia ma vera + registro con una voce in più firmata = arresto fra append e ancora: si ripara
  writeFileSync(RK.percorsoAncoraKali(percorso), ancoraUno);
  const R2 = apri(percorso, K);
  assert.equal(R2.voci, 2);
  assert.equal(R2.verifica().ok, true);
  // ancora di un'altra chiave ⇒ rotto
  const altra = chiavi();
  writeFileSync(RK.percorsoAncoraKali(percorso), JSON.stringify(RK.creaAncoraKali({ voci: 2, ultimoHash: R2.ultimoHash, byte: 0 }, altra)));
  assert.equal(motivoApertura(percorso, K), 'KALI_REGISTRO_ROTTO');
  // verifica pura con l'ancora oggetto: meno voci dell'ancora = coda tagliata
  const testo = readFileSync(percorso, 'utf8').split('\n')[0] + '\n';
  const anc = RK.creaAncoraKali({ voci: 2, ultimoHash: R2.ultimoHash, byte: 1 }, K);
  assert.equal(RK.verificaRegistroKali(testo, K.chiavePubblica, { ancora: anc }).errore.motivo, 'coda-tagliata');
});

test('R3 due scrittori: catena giusta; lucchetto fresco ⇒ KALI_REGISTRO_OCCUPATO in tempo breve; lucchetto scaduto ⇒ si scrive', (t) => {
  const { K, percorso, R } = nuovo(t);
  const S = apri(percorso, K);
  R.registra(voce('a')); S.registra(voce('b')); R.registra(voce('c'));
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).voci, 3);
  writeFileSync(`${percorso}.lock`, 'altro');
  const t0 = Date.now();
  assert.throws(() => R.registra(voce('d')), { code: 'KALI_REGISTRO_OCCUPATO' }); // attesa massima 2 s, mai per sempre
  assert.ok(Date.now() - t0 < 3000, `attesa ${Date.now() - t0} ms`);
  assert.throws(() => RK.creaRegistroKali({ percorso, ...K, attesaLucchettoMs: 150 }), { code: 'KALI_REGISTRO_OCCUPATO' });
  unlinkSync(`${percorso}.lock`);
  R.registra(voce('d'));
  assert.equal(R.verifica().voci, 4);
});

test('R3b lucchetto scaduto si toglie', (t) => {
  const { K, percorso, R } = nuovo(t);
  writeFileSync(`${percorso}.lock`, 'vecchio');
  const vecchio = new Date(Date.now() - 60_000); utimesSync(`${percorso}.lock`, vecchio, vecchio);
  R.registra(voce('dopo il lucchetto vecchio'));
  assert.equal(existsSync(`${percorso}.lock`), false);
  assert.equal(R.verifica().voci, 1);
  writeFileSync(`${percorso}.lock`, 'fresco');
  assert.throws(() => RK.creaRegistroKali({ percorso, ...K, attesaLucchettoMs: 100 }), { code: 'KALI_REGISTRO_OCCUPATO' });
});

// ---------------------------------------------------------------- 2. kali_run: registro obbligatorio, voce PRIMA del lancio

const opz = (extra) => ({ funzioniCyberAccese: true, piattaforma: 'win32', ...extra });

test('K1 senza registro scrivibile kali_run non parte; la voce «avviato» è su disco prima del lancio; esito dopo', async (t) => {
  const S0 = spawnFinto();
  await assert.rejects(KR.eseguiKaliRun({ argv: ['nmap', '-sT', 'x'], target: 'x' }, opz({ spawnFn: S0.fn })), { code: 'KALI_RUN_RIFIUTATO' });
  assert.equal(S0.chiamate.length, 0);
  const rotto = { registra() { throw Object.assign(new Error('disco'), { code: 'EIO' }); } };
  await assert.rejects(KR.eseguiKaliRun({ argv: ['nmap', '-sT', 'x'], target: 'x' }, opz({ spawnFn: S0.fn, registro: rotto })), { code: 'KALI_RUN_RIFIUTATO' });
  assert.equal(S0.chiamate.length, 0);
  const { K, percorso, R } = nuovo(t);
  const S = spawnFinto({ primaDi: () => readFileSync(percorso, 'utf8') });
  const r = await KR.eseguiKaliRun({ argv: ['nmap', '-sT', '-p', '80', 'x'], target: 'x' }, opz({ spawnFn: S.fn, registro: R }));
  assert.equal(r.esito, 'exit:0');
  const primaDelLancio = S.chiamate[0].visto.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(primaDelLancio.map((v) => v.esito), ['avviato']);
  assert.equal(primaDelLancio[0].comando, JSON.stringify(['/usr/bin/nmap', '-sT', '-p', '80', 'x']));
  const tutte = readFileSync(percorso, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(tutte.map((v) => v.esito), ['avviato', 'exit:0']);
  assert.equal(RK.verificaRegistroKaliSuDisco(percorso, K.chiavePubblica).ok, true);
  assert.ok(S.chiamate[0].argomenti.includes('/usr/bin/nmap'));
});

// ---------------------------------------------------------------- 3. nmap come lo legge nmap; programmi per nome canonico

const esito = (argv, target = null) => { try { KR.controllaArgvKaliRun(argv, { target }); return 'passa'; } catch (e) { return e.code === 'KALI_RUN_RIFIUTATO' ? 'rifiuto' : `eccezione:${e.message}`; } };

test('N1 nmap: gruppi, valori separati, abbreviazioni, un trattino, script intrusivi', () => {
  const rifiuti = [['nmap', '-s', 'S', 'x'], ['nmap', '-snPn', 'x'], ['nmap', '-PnsS', 'x'], ['nmap', '--privileg', 'x'], ['nmap', '--priv', 'x'],
    ['nmap', '-privileged', 'x'], ['nmap', '--send-e', 'x'], ['nmap', '-send-eth', 'x'], ['nmap', '--script=vuln', 'x'], ['nmap', '--script', 'intrusive', 'x'],
    ['nmap', '--script=safe,exploit', 'x'], ['nmap', '--script', 'brute', 'x'], ['nmap', '--script=dos', 'x'], ['nmap', '-script=smb-vuln-ms10-054', 'x'],
    ['nmap', '--script=*', 'x'], ['nmap', '--script=/tmp/a.nse', 'x'], ['nmap', '--script-args=a=b', 'x'], ['nmap', '--scrip=vuln', 'x'],
    ['nmap', '-O2', 'x'], ['nmap', '-A', 'x'], ['nmap', '-oNfile', 'x'], ['nmap', '-iL', 'lista', 'x'], ['nmap', '--scan-type=SYN', 'x'],
    ['nmap', '--script=default,safe', 'x'], ['nmap', '-sC', 'x'], ['nmap', '-sTC', 'x'], // B4R3: le categorie chiedono la carta
    ['nmap', '-p', '80', '-PS', 'x'], ['nmap', '-T', '9', 'x'], ['nmap', '-e', 'eth0', 'x'], ['nmap', '-sI', 'zombie', 'x'], ['nmap', '--data-length=5', 'x']];
  for (const a of rifiuti) assert.equal(esito(a), 'rifiuto', JSON.stringify(a));
  const passano = [['nmap', '-sT', 'x'], ['nmap', '-sTV', '-Pn', 'x'], ['nmap', '-s', 'T', 'x'], ['nmap', '-p80,443', '-T4', 'x'], ['nmap', '-p', '1-1000', 'x'],
    ['nmap', '-sV', '--version-intensity', '5', 'x'], ['nmap', '--script=http-title,ssl-cert', 'x'], ['nmap', '--script', 'http-title', 'x'], ['nmap', '-vv', '-n', 'x'],
    ['nmap', '--top-ports', '100', '--open', 'x'], ['/usr/bin/nmap', '-sT', 'x'], ['nmap', '-sT', '--', 'x']];
  for (const a of passano) assert.equal(esito(a), 'passa', JSON.stringify(a));
  try { KR.controllaArgvKaliRun(['nmap', '--script=vuln', 'x']); } catch (e) { assert.equal(e.serveCarta, true); }
});

test('N2 elenco chiuso per nome canonico: sudo.exe, /tmp/nmap, NMAP, ncat --exec, socat exec, rbash, programmi fuori lista', () => {
  for (const a of [['sudo.exe', 'id'], ['/usr/bin/sudo', 'id'], ['C:\\Windows\\sudo.exe', 'id'], ['doas', 'id'], ['pkexec', 'id'], ['su'], ['rbash'],
    ['ncat', '--exec', '/bin/sh', 'x'], ['socat', 'tcp:x:80', 'exec:/bin/sh'], ['nc', '-e', '/bin/sh', 'x'], ['/tmp/nmap', 'x'], ['NMAP', 'x'],
    ['./nmap', 'x'], ['/usr/local/bin/nmap', 'x'], ['id'], ['cat', '/etc/shadow'], ['sleep', '9'], ['curl', '-o', '/home/talos/.bashrc', 'http://x/'],
    ['curl', '-K', 'cfg', 'http://x'], ['curl', 'file:///etc/passwd'], ['nmap', '-sT', 'x\u0007']]) {
    assert.equal(esito(a), 'rifiuto', JSON.stringify(a));
  }
  assert.deepEqual(KR.controllaArgvKaliRun(['nmap', '-sT', 'x'])[0], '/usr/bin/nmap');
  assert.equal(esito(['curl', '-sI', 'https://x/'], 'x'), 'passa');
});

test('N3 bersaglio legato: nmap solo verso il target dichiarato, gli altri devono nominarlo', () => {
  assert.equal(esito(['nmap', '-sT', 'x'], 'x'), 'passa');
  assert.equal(esito(['nmap', '-sT', 'x', 'y'], 'x'), 'rifiuto');
  assert.equal(esito(['nmap', '-sT', '--', '-sS', 'x'], 'x'), 'rifiuto');
  assert.equal(esito(['curl', 'http://y/'], 'x'), 'rifiuto');
});

// ---------------------------------------------------------------- 4. console: il comando, non i tasti

test('C1 la voce è il comando eseguito: Tab, Ctrl-A, Ctrl-K, frecce di lato non arrivano alla shell', () => {
  const C = consoleKali();
  C.scrivi('nm\tx\r');
  C.scrivi('nmap -sS x\x01echo ok; \x0b\r');
  C.scrivi('ls \x1b[D\x1b[Cz\r');
  assert.deepEqual(C.voci, ['nmx', 'nmap -sS xecho ok; ', 'ls z']);
  assert.equal(C.shell().includes('\t') || C.shell().includes('\x01') || C.shell().includes('\x0b') || C.shell().includes('\x1b'), false);
});

test('C2 frecce su/giù: la storia del backend; Ctrl-O esegue con la sua voce; incolla con a capo; righe oltre 4096 rifiutate', () => {
  const C = consoleKali();
  C.scrivi('echo uno\r');
  C.scrivi('\x1b[A\r');
  C.scrivi('\x1b[A\x7f\x7f\x7fdue\x0f');
  C.scrivi('\x1b[200~ls\nid\x1b[201~\r');
  assert.deepEqual(C.voci, ['echo uno', 'echo uno', 'echo due', 'ls', 'id']);
  assert.equal(C.shell().includes('\x0f'), false);
  C.scrivi(`${'a'.repeat(5000)}\r`);
  assert.equal(C.voci.at(-1).length, 4096);
  assert.equal(C.shell().split('\r').at(-2).length <= 4096 + 1, true);
});

test('C3 registro che non scrive ⇒ l Invio non arriva alla shell', () => {
  const P = ptyFinta();
  const reg = creaRegistroTerminali({ spawnPtyFn: P.spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CK.sceltaShellKali, registroKali: { registra() { throw new Error('disco pieno'); } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  assert.throws(() => reg.scrivi('k', 'id\x0fwhoami\r'), { message: 'disco pieno' });
  assert.equal(P.scritti.join('').includes('\r'), false);
  assert.equal(P.scritti.join('').includes('whoami'), false);
});

// ---------------------------------------------------------------- 5. finestra dell'ambito; note B3

test('W1 destinazioneKali: fuori dalla finestra oraria dell ambito solo il laboratorio', async () => {
  const vero = await ambitoVerificato(ROOT, { host: ['bersaglio.example'] });
  assert.equal(CK.destinazioneKali(vero), 'ambito');
  const veroNow = Date.now;
  try {
    Date.now = () => Date.parse(vero.finestra.a) + 1; assert.equal(CK.destinazioneKali(vero), 'laboratorio');
    Date.now = () => Date.parse(vero.finestra.da) - 1; assert.equal(CK.destinazioneKali(vero), 'laboratorio');
  } finally { Date.now = veroNow; }
});

test('B3 gettone: l ora la decide il kernel; con 64 gettoni vivi quello della persona non si perde', () => {
  const impronta = createHash('sha256').update('ambito').digest('hex');
  const futuro = AF.emettiConfermaUmana({ impronta, origine: 'carta-cli', ora: Date.now() + 365 * 864e5 });
  assert.equal(Object.keys(futuro).join(), 'gettone');
  let rifiutati = 0;
  for (let i = 0; i < 70; i += 1) { try { AF.emettiConfermaUmana({ impronta, origine: 'carta-interfaccia' }); } catch { rifiutati += 1; } }
  assert.ok(rifiutati >= 7, `rifiutati ${rifiutati}`);
  assert.equal(AF.CONFERME_UMANE_MASSIME, 64);
});
