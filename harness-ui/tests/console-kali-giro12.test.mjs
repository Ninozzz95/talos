/*
 * TALOS Cyber B5-UI giro 12 (16/12/2026): le cure della verifica avversaria del giro 11 (C:/T/cu-sb/verifica-kali-11/VERIFICA.md).
 *   V11-1 il prompt di segreto continuato dall'uscita prima di ogni tasto (nc con eco, `read -p` senza -s, un job che finisce) non
 *         fa piu uscire in chiaro la risposta: l'eco deve stare dopo il prompt di una shell sulla sua riga (ecoInFondo).
 *   Mutanti vivi del giro 11: M5, M6, M11, M12, M17, M19, M22, M23 (una prova ciascuno).
 *   Residui: V10-1 A5 (DCS, APC, SS3 fra il prompt e l'a capo), V9-1 ('re'ad, "re"ad, r'e'ad, `read -s`, bash -c, time -p --).
 * La console finta ha l'ECO come una shell vera. ATT_ROOT: la radice da provare (mutanti su una COPIA o col ripristino).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const RIGA = await carica('src/kernel/riga-kali.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
const J = 'j'.repeat(1100);
function k() {
  const voci = []; let onData;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null, sceltaShellKaliFn: CON.sceltaShellKali,
    registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const e = (d) => onData(d); const s = (d) => reg.scrivi('k', d);
  const battiConEco = (t) => { for (const c of t) { s(c); e(c); } s('\r'); e('\r\n'); };
  const t = { voci, e, s, battiConEco };
  e('$ '); battiConEco('nc -lvnp 4444');
  return t;
}
const nascosto = (t) => assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));

test('V11-1: prompt + testo sulla stessa riga SENZA a capo, poi il segreto con eco sulla stessa riga: nascosto', () => {
  const t = k(); t.e('Password: '); t.e('x'); t.battiConEco(S); nascosto(t);
});
test('M5: il backslash fra doppie virgolette non chiude la stringa (`echo "x\\" #"; read -s X`)', () => {
  assert.equal(RIGA.leggeSegretoSenzaPrompt('echo "x\\" #"; read -s X'), true);
});
test('M6: un # attaccato a una parola non e un commento (`echo a#b; read -s X`)', () => {
  assert.equal(RIGA.leggeSegretoSenzaPrompt('echo a#b; read -s X'), true);
});
test('M11: prompt di sudo + solo LF + 1100 B senza a capo finale nello stesso pezzo, poi il segreto con eco: nascosto', () => {
  const t = k(); t.e('[sudo] password for kali: \n' + J); t.battiConEco(S); nascosto(t);
});
test('M12: "Enter PIN >" + a capo + 1100 B nello stesso pezzo, poi il segreto con eco: nascosto', () => {
  const t = k(); t.e('Enter PIN >\r\n' + J + '\r\n'); t.battiConEco(S); nascosto(t);
});
test('M17: l eco del segreto non e in fondo (una notifica di job arriva prima dell Invio): nascosto', () => {
  const t = k(); t.e('Password: '); t.e('x\r\n'); for (const c of S) { t.s(c); t.e(c); } t.e('\r\n[1]+  Done  sleep 1\r\n'); t.s('\r'); t.e('\r\n');
  nascosto(t);
});
test('M19: spazi dopo il prompt non lo continuano (prompt + spazi + a capo + 1100 B + "\u276f ", poi il segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: '); t.e('   \r\n' + J + '\r\n\u276f '); t.battiConEco(S); nascosto(t);
});
test('M19 (bis): oltre 600 spazi dopo il prompt, in un pezzo a se, non lo continuano (poi 1100 B + PS1 e il segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: '); t.e(' '.repeat(700)); t.e('\r\n' + J + '\r\n\u276f '); t.battiConEco(S); nascosto(t);
});
test('M22: un prompt nuovo azzera la continuazione del prompt di prima (poi 1100 B + "\u276f " e il segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: '); t.e('x\r\n'); t.e('Password: '); t.e('\r\n' + J + '\r\n\u276f '); t.battiConEco(S); nascosto(t);
});
test('M23: un prompt seguito da a capo nello stesso pezzo non e in corso (poi x + 1100 B + "\u276f " e il segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: \r\n'); t.e('x\r\n' + J + '\r\n\u276f '); t.battiConEco(S); nascosto(t);
});

// G7, G10, G11 (giro 11) con l'eco dopo un PS1: le prove copiate battono il segreto in colonna 0, che il giro 12 nasconde comunque.
test('G7 (bis): l eco di un tasto sulla riga del prompt non la continua (Z, job, PS1, Backspace, segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: '); t.s('Z'); t.e('Z'); t.e('\r\n' + J + '\r\n\u276f '); t.s('\x7f'); t.e('\b \b'); t.battiConEco(S); nascosto(t);
});
test('G10 (bis): la coda mostra ancora un prompt senza spazio fra le righe, poi PS1 e segreto con eco: nascosto', () => {
  const t = k(); t.e('Password: '); t.e('x'); t.e('\r\nPassword:\r\nfoo\r\n\u276f '); t.battiConEco(S); nascosto(t);
});
test('G11 (bis): stelline dopo il prompt non lo continuano (poi 1100 B, PS1 e segreto con eco): nascosto', () => {
  const t = k(); t.e('Password: '); t.e('***'); t.e('\r\n' + J + '\r\n\u276f '); t.battiConEco(S); nascosto(t);
});

for (const [n, seq] of [['DCS', '\x1bP1$r0m\x1b\\'], ['APC', '\x1b_tmux\x1b\\'], ['SS3', '\x1bOA']]) {
  test(`V10-1 A5: ${n} fra il prompt di sudo e l a capo, poi 1100 B nello stesso pezzo e il segreto con eco: nascosto`, () => {
    const t = k(); t.e('[sudo] password for kali: ' + seq + '\r\n' + J + '\r\n'); t.battiConEco(S); nascosto(t);
  });
}
test('V9-1: forme di read -s con virgolette parziali, apici inversi, bash -c, time -p --', () => {
  for (const c of ["'re'ad -s X", '"re"ad -s X', "r'e'ad -s X", 'x=`read -s X`', 'nohup bash -c "read -s X"',
    "sudo -u k bash -c 'read -s X'", 'time -p -- read -s X']) assert.equal(RIGA.leggeSegretoSenzaPrompt(c), true, c);
  for (const c of ['echo read -s', 'echo "read -s"', 'time -p ls', "echo 'it''s' fine", 'echo hi # read -s X']) assert.equal(RIGA.leggeSegretoSenzaPrompt(c), false, c);
});
test('controllo V10-2: cat con "password: hunter2" a pezzi da 1 byte e PS1 \u276f, poi ls: in chiaro', () => {
  const t = k(); t.e('\u276f '); t.battiConEco('cat c.yml'); for (const c of '  password: hunter2\r\n') t.e(c); t.e('\u276f '); t.battiConEco('ls');
  assert.deepEqual(t.voci.slice(-2), ['cat c.yml', 'ls']);
});
