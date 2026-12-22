/*
 * TALOS Cyber B5-UI giro 9 (16/12/2026): le cure della verifica avversaria del giro 8 (C:/T/cu-sb/verifica-kali-8/VERIFICA.md).
 *   R1 il prompt di segreto si legge anche al PRIMO tasto della riga e vale fino all'Invio: eco a stelline (sudo pwfeedback,
 *      sudo-rs), riga di un job fra prompt e risposta, risposta lunga che va a capo, password che contiene «Password:», prompt
 *      tagliato via dai 1024 caratteri: la password non va mai in chiaro.
 *   R2 `read -s` conta solo come comando (non in un commento, non come argomento, non con -t 0); le righe nascoste da read -s e
 *      dal PS1 col contatore (`\# Password: `) contano per il tetto: dal 4° col segno possibile-abuso.
 *   R3/R4 lingue nuove, NFD e larghezza piena; ESC ( B e ESC 7 / ESC 8 tolte.
 *   Mutanti vivi del giro 8: V1, V2, V3, V6, V10, V11.
 * ATT_ROOT: la radice da provare (i mutanti girano su una COPIA).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const FS = await carica('src/forme-di-segreto.mjs');
const RIGA = await carica('src/kernel/riga-kali.mjs');
const AF = await carica('src/kernel/ambito-firmato.mjs');
const PA = await carica('src/kernel/proxy-ambito.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
const R = FS.SEGRETO_OSCURATO;
const ABUSO = 'inviata:possibile-abuso';

function consoleKali() {
  const voci = []; const esiti = []; let onData = null;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); esiti.push(d.esito); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { voci, esiti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  /** eco: true = i caratteri tornano, '*' = tornano stelline, false = niente eco */
  k.tasti = (testo, eco) => { for (const c of testo) { k.scrivi(c); if (eco) k.emetti(eco === true ? c : eco); } };
  k.batti = (testo, eco) => { k.tasti(testo, eco); k.scrivi('\r'); k.emetti('\r\n'); };
  return k;
}
const sudo = () => { const k = consoleKali(); k.emetti('kali@kali:~$ '); k.batti('sudo id', true); return k; };
const nessunaInChiaro = (k, ...segreti) => { for (const s of segreti) assert.equal(k.voci.includes(s), false, `${s} in chiaro: ${JSON.stringify(k.voci)}`); };

// ---------------------------------------------------------------- R1
test('R1 giro 9: eco a stelline (sudo pwfeedback, sudo-rs, pallini) nasconde la password, battuta o incollata', () => {
  for (const eco of ['*', '\u2022', '\u25cf']) {
    const k = sudo(); k.emetti('[sudo] password for kali: '); k.batti(S, eco);
    assert.deepEqual(k.voci, ['sudo id', R], eco);
  }
  const k = sudo(); k.emetti('[sudo] password for kali: '); k.scrivi(`${S}\r`); k.emetti('*'.repeat(S.length)); k.emetti('\r\n');
  assert.deepEqual(k.voci, ['sudo id', R]);
  assert.equal(RIGA.promptDiSegreto(`[sudo] password for kali: ${'*'.repeat(8)}`, S).tipo, 'vero', 'stelline tolte all Invio');
  assert.equal(RIGA.promptDiSegreto('Password: ********', 'ab').tipo, false, 'si tolgono solo tante stelline quanti i caratteri battuti');
});

test('R1 giro 9: una riga di job fra prompt e risposta, anche finita da % o >, non manda la password in chiaro', () => {
  for (const job of ['\r\n[####......] 45%', '\r\nresult: <a href>', '\r\n[1]+  Done   sleep 3']) {
    const k = sudo(); k.emetti('[sudo] password for kali: '); k.tasti('Zq9', false); k.emetti(job); k.batti('xK7wP', false);
    assert.deepEqual(k.voci, ['sudo id', R], job);
  }
});

test('R1 giro 9: la risposta lunga con eco che va a capo (nc) e la password che contiene «Password:» restano nascoste', () => {
  const L = `${'Ab1'.repeat(30)}#`;
  const k = consoleKali(); k.emetti('$ '); k.batti('nc -lvnp 4444', true); k.emetti('Enter password: ');
  let col = 16; for (const c of L) { k.scrivi(c); k.emetti(c); col += 1; if (col === 80) { k.emetti(' \r'); col = 0; } }
  k.scrivi('\r'); k.emetti('\r\n');
  assert.deepEqual(k.voci, ['nc -lvnp 4444', R]);
  for (const [p, pw] of [['Password: ', 'MyPassword:2024'], ['Enter PIN: ', 'PIN:4321'], ['[sudo] password for kali: ', 'password for kali:x']]) {
    const s = sudo(); s.emetti(p); s.batti(pw, false);
    assert.deepEqual(s.voci, ['sudo id', R], pw);
  }
});

test('R1 giro 9: un prompt tagliato via dai 1024 caratteri di coda resta: nel dubbio si nasconde, col prompt della shell no', () => {
  const k = sudo(); k.emetti('[sudo] password for kali: '); k.emetti(`\r\n${'x'.repeat(1500)}`); k.batti(S, false);
  assert.deepEqual(k.voci, ['sudo id', R]); assert.equal(k.esiti.at(-1), ABUSO);
  const c = consoleKali(); c.emetti('$ '); c.batti('cat big.txt', true);
  c.emetti(`  db password:\r\n${'riga del file\r\n'.repeat(120)}$ `); c.batti('nmap -sV 10.0.0.9', true);
  assert.deepEqual(c.voci, ['cat big.txt', 'nmap -sV 10.0.0.9']);
  const j = sudo(); j.emetti('Enter password: '); j.emetti(`\r\n${'y'.repeat(80)} working`); j.batti(S, false); // V6: coda corta
  assert.deepEqual(j.voci, ['sudo id', R]); assert.equal(j.esiti.at(-1), ABUSO);
});

// ---------------------------------------------------------------- R2
test('R2 giro 9: `read -s` in un commento, come argomento o con -t 0 non nasconde la riga dopo; come comando si', () => {
  for (const c of ['ls # read -s', 'ls # x; read -s', 'echo read -s', ': read -s', 'read -s -t 0', 'read -rst 0 X', 'readlink -s x']) {
    const k = consoleKali(); k.emetti('$ '); k.batti(c, true); k.emetti('$ '); k.batti('nmap -sV 10.9.9.1', true);
    assert.deepEqual(k.voci, [c, 'nmap -sV 10.9.9.1'], c);
  }
  for (const c of ['read -s X', 'read -rs X', 'IFS= read -rs X', 'if read -s X; then echo ok; fi', 'stty sane; read -s -p "x" X', 'while read -s -t 5 X; do :; done']) {
    const k = consoleKali(); k.emetti('$ '); k.batti(c, true); k.batti(S, false);
    assert.deepEqual(k.voci, [c, R], c);
  }
});

test('R2 giro 9: una catena di read -s conta per il tetto: dalla 4a riga nascosta di fila il segno possibile-abuso', () => {
  const k = consoleKali(); k.emetti('$ ');
  for (let i = 0; i < 6; i += 1) { k.scrivi(`nmap 10.9.9.${i}; read -s X\r`); k.emetti('\r\n$ '); }
  assert.deepEqual(k.voci, ['nmap 10.9.9.0; read -s X', R, R, R, R, R]);
  assert.deepEqual(k.esiti, ['inviata', 'inviata', 'inviata', 'inviata', ABUSO, ABUSO]);
});

test('R2 giro 9: PS1 col contatore (\\# Password:, orario) conta come lo stesso prompt: dal 4° col segno', () => {
  for (const ps of [(i) => `${i} Password: `, (i) => `12:0${i}:5${i} Password: `]) {
    const k = consoleKali(); k.emetti(ps(1));
    for (let i = 2; i < 9; i += 1) { k.scrivi(`nmap -sV 10.9.9.${i}\r`); k.emetti(`\r\n${ps(i)}`); }
    assert.deepEqual(k.voci, Array(7).fill(R));
    assert.deepEqual(k.esiti, ['inviata', 'inviata', 'inviata', ABUSO, ABUSO, ABUSO, ABUSO]);
  }
});

// ---------------------------------------------------------------- R3 R4
test('R3 R4 giro 9: lingue nuove, NFD, larghezza piena; tput sgr0 e ESC 7/8 dopo il prompt', () => {
  for (const p of ['[sudo] pasvorto por kali: ', '\u015eifr\u0259: ', 'Cyfrinair: ', 'Nenosiri: ', 'M\u1eadt kh\u1ea9u: '.normalize('NFD'),
    '\uff30\uff41\uff53\uff53\uff57\uff4f\uff52\uff44\uff1a', 'PW: ', '\x1b[1mPassword: \x1b(B\x1b[m', 'Password: \x1b7\x1b8']) {
    const k = sudo(); k.emetti(p); k.batti(S, false);
    assert.deepEqual(k.voci, ['sudo id', R], JSON.stringify(p));
  }
});

// ---------------------------------------------------------------- mutanti vivi del giro 8
test('V1 giro 9: dopo un prompt in un uscita, il prompt della shell che finisce con % o > lascia il comando in chiaro', () => {
  for (const ps of ['kali% ', 'PS /root> ']) {
    const k = consoleKali(); k.emetti('$ '); k.batti('cat f', true); k.emetti(`db password:\r\n${ps}`); k.batti('nmap x', true);
    assert.deepEqual(k.voci, ['cat f', 'nmap x'], ps);
    assert.deepEqual(k.esiti, ['inviata', 'inviata'], ps);
  }
});

test('V2 V3 giro 9: un \\r dopo il prompt spezza la riga; l eco tornata di un solo carattere si toglie', () => {
  const k = sudo(); k.emetti('[sudo] password for kali: '); k.emetti('\rspinner |'); k.batti(S, false);
  assert.deepEqual(k.voci, ['sudo id', R]);
  assert.equal(RIGA.promptDiSegreto('Enter password: Z', S).tipo, 'vero');
});

test('V11 giro 9: PIN e OTP solo come parola; Spin: e Laptop otp-free non sono prompt di segreto', () => {
  assert.equal(RIGA.chiedeInputNascosto('Enter PIN: '), true);
  assert.equal(RIGA.chiedeInputNascosto('Spin: '), false);
  assert.equal(RIGA.chiedeInputNascosto('Shotp: '), false);
});

const K = chiaviDiProva(); const T0 = Date.now();
async function ambitoProvato(bersagli, provati = []) {
  const txt = new Map(); const prove = [];
  for (const h of provati) { const g = AF.emettiGettone({ dominio: h, ora: T0 }); txt.set(g.txt.nome, [[g.txt.valore]]); prove.push({ dominio: g.dominio, metodo: 'dns-txt', gettone: g.gettone, scadenza: g.scadenza }); }
  const file = AF.firmaAmbito({ schema: AF.SCHEMA_AMBITO, id: randomUUID(), produzione: false, porte: [80, 443],
    finestra: { da: new Date(T0 - 1000).toISOString(), a: new Date(T0 + 86_400_000).toISOString() }, bersagli, prove }, K.privata, K.keyId);
  return AF.verificaAmbitoFirmato({ testo: JSON.stringify(file), chiavePubblica: K.pubblica, ora: () => T0,
    risolviTxt: async (n) => { if (!txt.has(n)) throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); return txt.get(n); },
    scarica: async (u) => ({ status: 404, url: u, text: async () => '' }) });
}

test('V10 giro 9: l eccezione del loopback vale per localhost e localhost. esatti, non per localhost.esempio o localhost2', async () => {
  for (const h of ['localhost.example.com', 'localhost2.example.com']) {
    const a = await ambitoProvato([{ host: 'localhost', classe: 'attaccabile' }, { host: h, classe: 'attaccabile' }], [h]);
    const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ['127.0.0.1'], ora: () => T0 });
    const r = await p.decidi({ host: h, porta: 443 });
    assert.equal(r.ok, false, `${h}: ${r.motivo}`);
    p.ferma?.();
  }
  const a = await ambitoProvato([{ host: 'localhost', classe: 'attaccabile' }], []);
  for (const h of ['localhost', 'localhost.', 'LOCALHOST']) {
    const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ['127.0.0.1'], ora: () => T0 });
    const r = await p.decidi({ host: h, porta: 443 });
    assert.equal(r.ok, true, `${h}: ${r.motivo}`);
    p.ferma?.();
  }
});
