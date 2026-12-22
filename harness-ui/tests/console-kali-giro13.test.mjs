// Giro 13 (16/12/2026): copiata da C:/T/cu-sb/verifica-kali-12/uccidi12.test.mjs (verifica avversaria del giro 12), import relativo.
// Prove unitarie su ecoInFondo e ultimoPromptIn che uccidono i mutanti vivi V1 V3 V11 V12 V14-V17 V19-V21; piu A8 (sudo e un job sulla stessa riga).
import test from 'node:test'; import assert from 'node:assert/strict'; import { tmpdir } from 'node:os';
import { ecoInFondo, promptNelPezzo, ultimoPromptIn } from '../src/kernel/riga-kali.mjs';
import { creaRegistroTerminali } from '../src/pty-terminal.mjs';
import * as CON from '../src/kernel/console-kali.mjs';
const P = '[sudo] password for kali: ', S = 'Zq9xK7wP';
test('V11: passphrase con percorso lungo + testo, poi il segreto con eco: non e una shell', () => {
  assert.equal(ecoInFondo("Enter passphrase for key '/home/k/.ssh/id_rsa': x" + S, S), false); });
test('V12: prompt "Passphrase> " + testo, poi il segreto con eco: non e una shell', () => {
  assert.equal(ecoInFondo('Passphrase> x' + S, S), false); });
test('V14/V19: prompt + 100 caratteri sulla riga, poi il segreto: non e una shell', () => {
  assert.equal(ecoInFondo(P + 'j'.repeat(100) + S, S), false); assert.equal(ecoInFondo(P + 'j'.repeat(60) + S, S), false); });
test('V15: zsh PROMPT_SP (% e \\r) dopo un cat senza a capo, poi ls: e una shell', () => {
  assert.equal(ecoInFondo('  password: hunter2%' + ' '.repeat(10) + '\r\r\u276f ls', 'ls'), true); });
test('V16: prompt a larghezza piena (NFKC) + testo: non e una shell', () => {
  assert.equal(ecoInFondo('\uff30\uff41\uff53\uff53\uff57\uff4f\uff52\uff44: x' + S, S), false); });
test('V17: solo spazi davanti all eco (rientro dopo un a capo): non e una shell', () => {
  assert.equal(ecoInFondo(P + '\r\n   ' + S, S), false); });
test('V20: backspace nell eco della shell: e una shell', () => {
  assert.equal(ecoInFondo('\u276f lsx\b \b', 'ls'), true); });
test('V21: comando con spazio in fondo: e una shell', () => {
  assert.equal(ecoInFondo('\u276f ls ', 'ls '), true); });
test('V1/V3: PM, SOS e DCS chiuso da BEL fra il prompt e la fine sono tolti', () => {
  for (const s of ['\x1b^x\x1b\\', '\x1bXx\x1b\\', '\x1bP1$r\x07']) assert.notEqual(ultimoPromptIn('[sudo] password for kali:' + s + ' '), '', JSON.stringify(s)); });

// A8 (giro 12, aperto): il prompt di sudo e un job sulla stessa riga, nello stesso pezzo, poi il segreto senza eco.
const PING = '64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=0.1 ms\r\n';
test('A8 unitaria: promptNelPezzo trova sudo con un job sulla stessa riga del pezzo', () => {
  assert.notEqual(promptNelPezzo('', P + PING.repeat(25)), '');
  assert.notEqual(promptNelPezzo('', P + '[1] 1234\r\n' + 'j'.repeat(1100)), '');
  assert.notEqual(promptNelPezzo(P, PING), '');
});
test('A8 controllo: senza [sudo] in testa, o senza spazio dopo i due punti, nessun prompt', () => {
  assert.equal(promptNelPezzo('', 'password: hunter2 x\r\n'), '');
  assert.equal(promptNelPezzo('', '\u276f ls\r\nconfig.yml\r\n'), '');
  assert.equal(promptNelPezzo('', '[sudo] password for kali:x\r\n'), '');
});
function k() { const voci = []; let onData;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null, sceltaShellKaliFn: CON.sceltaShellKali,
    registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const e = (d) => onData(d); const s = (d) => reg.scrivi('k', d);
  return { voci, e, battiConEco: (t) => { for (const c of t) { s(c); e(c); } s('\r'); e('\r\n'); },
    battiSenzaEco: (t) => { for (const c of t) s(c); s('\r'); e('\r\n'); } }; }
for (const [n, pezzi] of [['prompt + ping x25 nello stesso pezzo', [P + PING.repeat(25)]], ['prompt + ping a righe', [P + PING, ...Array(24).fill(PING)]],
  ['prompt + "[1] 1234" + 1100 B nello stesso pezzo', [P + '[1] 1234\r\n' + 'j'.repeat(1100)]]]) {
  test('A8 ' + n + ': il segreto battuto senza eco resta nascosto', () => {
    const t = k(); t.e('$ '); t.battiConEco('sudo id'); for (const p of pezzi) t.e(p); t.battiSenzaEco(S);
    assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
  });
}
// V2 (giro 13): con la cura A8 la prova A5 SS3 passa anche senza togliere SS3; qui un prompt senza [sudo] in testa.
test('V2: SS3 fra un prompt non di sudo e la fine, o l a capo, e tolto', () => {
  assert.notEqual(ultimoPromptIn('Password:\x1bOA '), '');
  assert.notEqual(promptNelPezzo('', "kali@10.0.0.1's password: \x1bOA\r\n" + 'j'.repeat(1100)), '');
});
