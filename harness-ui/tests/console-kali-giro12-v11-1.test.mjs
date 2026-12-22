// Giro 12 (16/12/2026): copiata da C:/T/cu-sb/verifica-kali-11/v11-1-rossa.test.mjs (verifica avversaria del giro 11). ATT_ROOT: la radice da provare.
// V11-1 (regressione del giro 11): prompt vero + uscita sulla stessa riga prima di ogni tasto + segreto con eco -> in chiaro (il padre lo nascondeva).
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
    registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const e = (d) => onData(d); const s = (d) => reg.scrivi('k', d);
  return { voci, e, battiConEco: (t) => { for (const c of t) { s(c); e(c); } s('\r'); e('\r\n'); } }; }
for (const [n, prompt, dopo] of [['nc, x', '[sudo] password for kali: ', 'x\r\n'], ['nc, job 100 B', '[sudo] password for kali: ', 'done\r\n' + 'j'.repeat(100) + '\r\n'],
  ['read -p, Done', 'Password: ', '[1]+  Done  sleep 1\r\n'], ['ssh, warning', "kali@10.0.0.1's password: ", 'Warning: x\r\n']]) {
  test('V11-1 ' + n + ': il segreto battuto con eco resta nascosto', () => {
    const t = k(); t.e('$ '); t.battiConEco('cmd'); t.e(prompt); t.e(dopo); t.battiConEco(S);
    assert.ok(!t.voci.includes(S), JSON.stringify(t.voci));
  });
}
// controllo: il falso del giro 10 (cat a pezzi, PS1 ❯) deve restare in chiaro anche dopo la cura
test('V11-1 controllo: cat "password: hunter2" a pezzi da 1 byte, PS1 ❯, ls in chiaro', () => {
  const t = k(); t.e('\u276f '); t.battiConEco('cat c.yml'); for (const c of '  password: hunter2\r\n') t.e(c); t.e('\u276f '); t.battiConEco('ls');
  assert.deepEqual(t.voci, ['cat c.yml', 'ls']);
});
