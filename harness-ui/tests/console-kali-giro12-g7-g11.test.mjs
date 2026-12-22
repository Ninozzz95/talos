// Giro 12 (16/12/2026): copiata da C:/T/cu-sb/verifica-kali-11/uccidi-g7-g11.test.mjs (verifica avversaria del giro 11). ATT_ROOT: la radice da provare.
// Prove che uccidono i mutanti vivi G7-G11 del giro 11 (pty finto con eco manuale, mai la WSL).
import test from 'node:test'; import assert from 'node:assert/strict'; import { tmpdir } from 'node:os';
import { join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const S = 'Zq9xK7wP';
function k() { const voci = []; let onData;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null, sceltaShellKaliFn: CON.sceltaShellKali,
    registroKali: { registra: (d) => { voci.push(d.comando + (d.esito && d.esito !== 'inviata' ? ' <' + d.esito.replace('inviata:', '') + '>' : '')); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const e = (d) => onData(d); const s = (d) => reg.scrivi('k', d);
  const battiConEco = (t) => { for (const c of t) { s(c); e(c); } s('\r'); e('\r\n'); };
  return { voci, e, s, battiConEco }; }
const J = 'j'.repeat(1100);
test('G7: l eco di un tasto sulla riga del prompt non conta come continuazione (Backspace, job lungo, poi segreto con eco)', () => {
  const t = k(); t.e('$ '); t.battiConEco('nc -lvnp 4444'); t.e('Password: ');
  t.s('Z'); t.e('Z'); t.e('\r\n' + J + '\r\n'); t.s('\x7f'); t.e('\b \b');
  t.battiConEco(S);
  assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
});
test('G8: se il registro lancia all Invio, la riga d uscita e gia azzerata (il "password:" di un cat non arma la riga dopo)', () => {
  let rompi = false; const voci = []; let onData;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null, sceltaShellKaliFn: CON.sceltaShellKali,
    registroKali: { registra: (d) => { if (rompi) { rompi = false; throw new Error('disco pieno'); } voci.push(d.comando + (d.esito && d.esito !== 'inviata' ? ' <' + d.esito.replace('inviata:', '') + '>' : '')); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const e = (d) => onData(d); const s = (d) => reg.scrivi('k', d);
  const batti = (t) => { for (const c of t) { s(c); e(c); } s('\r'); e('\r\n'); };
  e('\u276f '); batti('cat c.yml'); e('  password: ');
  rompi = true; assert.throws(() => { s('x'); s('\r'); }, /disco pieno/);
  e('\r\nmore\r\n' + J + '\r\n\u276f '); batti('ls');
  assert.deepEqual(voci, ['cat c.yml', 'ls']);
});
test('G9: una riga d uscita dopo un a capo non continua il prompt (secondo pezzo del job, poi segreto con eco)', () => {
  const t = k(); t.e('$ '); t.battiConEco('nc -lvnp 4444'); t.e('[sudo] password for kali: ');
  t.e('\r\n' + J + '\r\n'); t.e('more output\r\n');
  t.battiConEco(S);
  assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
});
test('G10: se la coda mostra ancora un prompt (senza spazio, fra le righe) la riga resta nascosta anche col prompt continuato', () => {
  const t = k(); t.e('$ '); t.battiConEco('nc -lvnp 4444'); t.e('Password: ');
  t.e('x'); t.e('\r\nPassword:\r\nfoo\r\n');
  t.battiConEco(S);
  assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
});
test('G11: stelline prima di ogni tasto non continuano il prompt (poi job lungo e segreto con eco)', () => {
  const t = k(); t.e('$ '); t.battiConEco('nc -lvnp 4444'); t.e('Password: ');
  t.e('***'); t.e('\r\n' + J + '\r\n');
  t.battiConEco(S);
  assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
});
