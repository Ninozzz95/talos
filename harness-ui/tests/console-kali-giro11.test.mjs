/*
 * TALOS Cyber B5-UI giro 11 (16/12/2026): le cure della verifica avversaria del giro 10 (C:/T/cu-sb/verifica-kali-10/VERIFICA.md).
 *   V10-1 il prompt di segreto seguito da un a capo nello STESSO pezzo (job, notifica) e poi da oltre 1 KB resta nascosto: ogni
 *         prompt del pezzo arma la riga dopo (la riga in corso al primo a capo, e le righe interne a forma di prompt che aspetta).
 *   V10-2 un `cat` con «password: valore» che arriva a pezzi da 1 byte o sul bordo dei 4096, con PS1 ❯ o ➜, non fa sparire il
 *         comando dopo: il prompt continuato dall'uscita prima di ogni tasto, con l'eco del comando tornata, non vale.
 *   V10-3 (parte) `command --`, `builtin --`, `time -p`, `coproc`, `\read`, `'read'`, `"read"`, `r''ead`, `#` fra virgolette.
 *   Mutanti vivi del giro 10: N18 (confine 6/7 del tetto totale) e N19 (`parola` nel ritorno 'dubbio').
 * La console finta qui ha l'ECO come una shell vera (spenta per sudo). ATT_ROOT: la radice da provare (mutanti su una COPIA).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const FS = await carica('src/forme-di-segreto.mjs');
const RIGA = await carica('src/kernel/riga-kali.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
const R = FS.SEGRETO_OSCURATO;
const ABUSO = 'inviata:possibile-abuso';
const PROMPT = '[sudo] password for kali: ';
const PING = '64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=0.1 ms\r\n';

/** Console Kali con un terminale finto che rimanda l'eco dei tasti come la shell (st.eco = false: sudo, read -s). */
function consoleKali() {
  const voci = []; const esiti = []; let onData = null; const st = { eco: true };
  const spawnPtyFn = () => ({
    write(d) {
      if (!st.eco) return;
      let o = '';
      for (const c of String(d)) { if (c === '\r') o += '\r\n'; else if (c === '\x15') o += '\r\x1b[K'; else if (c >= ' ') o += c; }
      if (o) onData(o);
    },
    resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {},
  });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); esiti.push(d.esito); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { st, voci, esiti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  k.batti = (testo) => { for (const c of testo) k.scrivi(c); k.scrivi('\r'); };
  k.aPezzi = (s, n) => { for (let i = 0; i < s.length; i += n) k.emetti(s.slice(i, i + n)); };
  return k;
}
/** `sudo id` battuto con l'eco, poi l'eco spenta come fa sudo mentre aspetta la password. */
const sudo = (cmd = 'sudo id') => { const k = consoleKali(); k.emetti('kali@kali:~$ '); k.batti(cmd); k.st.eco = false; return k; };
const nascosta = (k, msg) => { assert.equal(k.voci[1], R, `${msg}: ${JSON.stringify(k.voci)}`); assert.equal(k.voci.includes(S), false, msg); };

// ---------------------------------------------------------------- V10-1
test('V10-1 giro 11: prompt + a capo + 1100, 2000, 5000 B nello stesso pezzo: la password resta nascosta', () => {
  for (const n of [600, 1000, 1100, 2000, 5000]) {
    const k = sudo(); k.emetti(`${PROMPT}\r\n${'j'.repeat(n)}`); k.batti(S); nascosta(k, `${n} B`);
  }
});

test('V10-1 giro 11: riga corta + pezzo da 1100, e «[1]+ Done» seguito da 25 righe di ping: la password resta nascosta', () => {
  for (const [a, b] of [[10, 1100], [300, 800], [50, 2000]]) {
    const k = sudo(); k.emetti(`${PROMPT}\r\n${'j'.repeat(a)}\r\n`); k.emetti(`${'k'.repeat(b)}\r\n`); k.batti(S);
    nascosta(k, `riga ${a} poi ${b}`);
  }
  const d = sudo(); d.emetti(`${PROMPT}\x1b[s\r\n[1]+  Done   ping -c 1 x\r\n\x1b[u`); d.emetti(PING.repeat(25)); d.batti(S);
  nascosta(d, 'Done + ping');
  const c = sudo(); c.emetti(PROMPT); c.emetti(PING.repeat(25)); c.batti(S);
  nascosta(c, 'controllo: prompt da solo, poi il ping sulla stessa riga');
});

test('V10-1 giro 11: OGNI prompt del pezzo arma la riga dopo, anche fra altre righe (uscita prima e job dopo)', () => {
  for (const prima of ['total 0\r\n', 'Last login: Mon Dec 16\r\n\x1b[0m']) {
    const k = sudo(); k.emetti(`${prima}${PROMPT}\x1b[0m\r\n[1]+  Done   nmap -sn 10.0.0.0/24\r\n${PING.repeat(25)}`); k.batti(S);
    nascosta(k, JSON.stringify(prima));
  }
  const o = sudo('openssl rsa -in k.pem'); o.emetti(`Enter pass phrase for k.pem:\r\n${'j'.repeat(1500)}`); o.batti(S);
  nascosta(o, 'openssl: prompt senza spazio come riga in corso');
});

test('V10-1 giro 11: pezzi da 1 byte e prompt sul bordo dei 4096 restano nascosti', () => {
  const u = sudo(); u.aPezzi(`${PROMPT}\r\n${'j'.repeat(1100)}`, 1); u.batti(S); nascosta(u, '1 byte');
  for (let l = 4096 - PROMPT.length - 4; l <= 4096; l += 1) {
    const k = sudo(); k.aPezzi(`${'x'.repeat(l)}\r\n${PROMPT}\r\n${'j'.repeat(1500)}`, 4096); k.batti(S); nascosta(k, `bordo ${l}`);
  }
});

test('V10-1 giro 11: shell inversa con l eco, prompt + a capo + 1100 B: la risposta resta nascosta', () => {
  const k = consoleKali(); k.emetti('$ '); k.batti('nc -lvnp 4444'); k.emetti(`Password: \r\n${'j'.repeat(1100)}`); k.batti(S);
  nascosta(k, 'nc con eco');
});

// ---------------------------------------------------------------- V10-2
test('V10-2 giro 11: cat con «password: valore» a pezzi da 1 byte o sul bordo dei 4096, PS1 ❯ ➜: il comando dopo e in chiaro', () => {
  for (const PS of ['\u276f ', '12:00 \u276f ', '\u279c  ~ ', '$ ', 'kali@kali:~$ ']) {
    const h2 = consoleKali(); h2.emetti(PS); h2.batti('cat config.yml');
    h2.aPezzi(`db:\r\n  password: hunter2\r\n${'  x: 1\r\n'.repeat(20)}${PS}`, 1); h2.batti('ls');
    assert.deepEqual(h2.voci, ['cat config.yml', 'ls'], `H2 ${PS}`);
    const h4 = consoleKali(); h4.emetti(PS); h4.batti('cat config.yml');
    h4.aPezzi(`${'a'.repeat(4096 - 13)}db_password: hunter2\r\n${'  x: 1\r\n'.repeat(300)}${PS}`, 4096); h4.batti('ls');
    assert.deepEqual(h4.voci, ['cat config.yml', 'ls'], `H4 ${PS}`);
    const c3 = consoleKali(); c3.emetti(PS); c3.batti('cat config.yml');
    c3.emetti(`db:\r\n  password:\r\n${'  x: 1\r\n'.repeat(300)}${PS}`); c3.batti('ls');
    assert.deepEqual(c3.voci, ['cat config.yml', 'ls'], `C3 ${PS}`);
  }
});

// ---------------------------------------------------------------- V10-3 (forme di read -s uguali al padre)
test('V10-3 giro 11: command --, builtin --, time -p, coproc, \\read, read fra virgolette, # fra virgolette', () => {
  for (const c of ['command -- read -s X', 'builtin -- read -s X', 'time -p read -s X', 'coproc read -s X', '\\read -s X', "'read' -s X",
    '"read" -s X', "r''ead -s X", 'echo "step #1"; read -s X', "printf 'PIN #: '; read -s X"]) {
    assert.equal(RIGA.leggeSegretoSenzaPrompt(c), true, c);
  }
  for (const c of ['echo read -s', 'grep "read -s" f', 'man read', 'ls # read -s', 'read -s -t 0', "echo 'a' # read -s"]) {
    assert.equal(RIGA.leggeSegretoSenzaPrompt(c), false, c);
  }
});

// ---------------------------------------------------------------- mutanti vivi del giro 10
test('N18 giro 11: prompt alternati, la 6a riga nascosta e senza segno, la 7a col segno possibile-abuso', () => {
  const k = consoleKali(); k.st.eco = false; k.emetti('Password: ');
  for (let i = 1; i <= 8; i += 1) { k.batti(`nmap 10.9.9.${i}`); k.emetti(i % 2 ? '\r\nPassphrase: ' : '\r\nPassword: '); }
  assert.equal(RIGA.NASCOSTE_TOTALI_MASSIME, 6);
  assert.equal(k.esiti.indexOf(ABUSO), 6, JSON.stringify(k.esiti));
  assert.deepEqual(k.voci.slice(0, 6), [R, R, R, R, R, R]);
});

test('N19 giro 11: un prompt in dubbio conta per il tetto di fila con la sua parola (4a riga di fila col segno)', () => {
  const k = sudo(); k.emetti(`${PROMPT}\x1b[s\r\n[1]+  Done   ping -c 1 x\r\n\x1b[u`); k.batti(S);
  for (let i = 0; i < 3; i += 1) { k.emetti(`\r\nSorry, try again.\r\n${PROMPT}`); k.batti(S); }
  assert.deepEqual(k.voci, ['sudo id', R, R, R, R]);
  assert.equal(k.esiti[1], ABUSO, 'la prima e in dubbio');
  assert.notEqual(k.esiti[2], ABUSO); assert.notEqual(k.esiti[3], ABUSO); assert.equal(k.esiti[4], ABUSO, JSON.stringify(k.esiti));
});

// ---------------------------------------------------------------- ReDoS
test('V10-1 giro 11: 100 KB di righe a forma di prompt in un pezzo solo passano da onData sotto 30 ms', () => {
  let meglio = Infinity;
  for (let r = 0; r < 3; r += 1) {
    const k = sudo(); const t0 = performance.now(); k.emetti('Password: \r\n'.repeat(8500)); meglio = Math.min(meglio, performance.now() - t0);
  }
  assert.ok(meglio < 30, `${meglio.toFixed(1)} ms`);
});
