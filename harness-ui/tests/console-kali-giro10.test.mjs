/*
 * TALOS Cyber B5-UI giro 10 (16/12/2026): le cure della verifica avversaria del giro 9 (C:/T/cu-sb/verifica-kali-9/VERIFICA.md).
 *   V9-1 `read -s` dopo builtin, command, elif, `)` di case, `IFS=" "`, `{ }`, `( )`, `!` nasconde la riga dopo come prima.
 *   V9-2 un'uscita ostile (OSC non chiusa, stelline a valanga) non blocca il processo: il prompt si cerca solo in fondo.
 *   V9-3 il tetto delle righe nascoste di fila non dipende dal testo del prompt: PS1 con lettere o \w, prompt alternati, read -s
 *        alternato a un prompt -> al piu NASCOSTE_TOTALI_MASSIME righe, poi il segno possibile-abuso.
 *   V9-4 un `cat` lungo con una riga `password:` e PS1 ❯ non da un falso possibile-abuso.
 *   V9-5 il prompt a cavallo dei 1024 byte o arrivato a pezzi da 1-7 byte resta nascosto.
 *   Mutanti vivi del giro 9: M2, M3, M4, M5, M6, M18.
 * ATT_ROOT: la radice da provare (i mutanti girano su una COPIA).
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

function consoleKali() {
  const voci = []; const esiti = []; let onData = null;
  const spawnPtyFn = () => ({ write() {}, resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); esiti.push(d.esito); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { voci, esiti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  k.batti = (testo) => { for (const c of testo) k.scrivi(c); k.scrivi('\r'); k.emetti('\r\n'); };
  k.aPezzi = (s, n) => { for (let i = 0; i < s.length; i += n) k.emetti(s.slice(i, i + n)); };
  return k;
}
const sudo = (cmd = 'sudo id') => { const k = consoleKali(); k.emetti('kali@kali:~$ '); k.batti(cmd); return k; };
const nessunaInChiaro = (k, ...segreti) => { for (const s of segreti) assert.equal(k.voci.includes(s), false, `${s} in chiaro: ${JSON.stringify(k.voci)}`); };
const lettere = (i) => 'qwertyuiopasdfghjklzxcvbnm'.slice(i % 20, (i % 20) + 5);
/** Il tempo migliore di 3 corse (la prima scalda il JIT): `prepara` fuori dal tempo. */
function tempo(prepara, fai) { let meglio = Infinity; for (let r = 0; r < 3; r += 1) { const x = prepara(); const t0 = performance.now(); fai(x); meglio = Math.min(meglio, performance.now() - t0); } return meglio; }

// ---------------------------------------------------------------- V9-1
test('V9-1 giro 10: read -s dopo builtin, command, elif, case ), IFS=" ", { }, ( ), ! nasconde la riga dopo', () => {
  for (const cmd of ['builtin read -s X', 'command read -s X', 'command -p read -s X', 'case a in *) read -s X;; esac',
    'if false; then :; elif read -s X; then :; fi', 'if read -s X; then :; fi', 'while read -s X; do break; done', 'IFS=" " read -s X',
    "IFS='' read -s X", "IFS=$'\\n' read -s X", 'VAR=x read -s X', '{ read -s X; }', '(read -s X)', '! read -s X', 'read -rs X',
    'read -sp "Pass: " X', 'read -s -p "Pass: " X', 'true && builtin read -s X']) {
    const k = consoleKali(); k.emetti('$ '); k.batti(cmd); k.batti(S);
    assert.deepEqual(k.voci, [cmd, R], cmd);
  }
  for (const cmd of ['echo read -s', 'ls # read -s', 'help read', 'read -s -t 0', 'man builtin']) {
    assert.equal(RIGA.leggeSegretoSenzaPrompt(cmd), false, cmd);
  }
});

test('V9-1 giro 10: READ_COMANDO resta lineare su una riga ostile da 4096 caratteri (il massimo della riga)', () => {
  const n = RIGA.RIGA_KALI_MASSIMA;
  for (const ost of [';a='.repeat(n / 3), 'a=b '.repeat(n / 4), ';a=b'.repeat(n / 4), 'command '.repeat(n / 8), '; command -p'.repeat(n / 12),
    'a="'.repeat(n / 3), "IFS='x".repeat(n / 6), 'if a=b=c'.repeat(n / 8), ') '.repeat(n / 2), 'elif '.repeat(n / 5)]) {
    const t = tempo(() => `${ost}x`, (c) => RIGA.leggeSegretoSenzaPrompt(c));
    assert.ok(t < 20, `${JSON.stringify(ost.slice(0, 12))}: ${t.toFixed(1)} ms`);
  }
});

// ---------------------------------------------------------------- V9-2
test('V9-2 giro 10: OSC non chiusa da 16, 64 e 100 KB passa da onData, primo tasto e Invio sotto 5 ms', () => {
  for (const kb of [16, 64, 100]) {
    for (const [nome, ost] of [['\\x1b] ripetuto', '\x1b]'.repeat(kb * 512)], ['\\x1b] e una sola coda', `\x1b]${'a'.repeat(kb * 1024)}`],
      ['stelline', `${'*'.repeat(kb * 1024)}x`]]) {
      const t = tempo(() => { const k = sudo(); k.emetti('[sudo] password for kali: '); return k; },
        (k) => { k.emetti(ost); k.scrivi('Z'); k.scrivi(`${S.slice(1)}\r`); });
      assert.ok(t < 5, `${nome} ${kb} KB: ${t.toFixed(1)} ms`);
    }
  }
});

test('V9-2 giro 10: promptDiSegreto, ecoTornato e ultimoPromptIn su 100 KB ostili restano lineari', () => {
  const N = 100 * 1024;
  for (const [nome, ost] of [['osc', '\x1b]'.repeat(N / 2)], ['osc lunga', `\x1b]${'a'.repeat(N)}`], ['stelle', `${'*'.repeat(N)}x`],
    ['pallini', `${'\u2022'.repeat(N)}x`], ['csi', '\x1b['.repeat(N / 2)]]) {
    for (const [f, fai] of [['promptDiSegreto', (s) => RIGA.promptDiSegreto(s, 'ab')], ['ecoTornato', (s) => RIGA.ecoTornato(s, 'zz')],
      ['ultimoPromptIn', (s) => RIGA.ultimoPromptIn(s)]]) {
      const t = tempo(() => ost, fai);
      assert.ok(t < 60, `${f} ${nome}: ${t.toFixed(1)} ms`);
    }
  }
});

// ---------------------------------------------------------------- V9-3
const tetto = (k, n) => {
  nessunaInChiaro(k, ...Array.from({ length: n }, (_, i) => `nmap 10.9.9.${i}`), S);
  assert.ok(k.voci.slice(-n).every((v) => v === R), JSON.stringify(k.voci));
  const primo = k.esiti.indexOf(ABUSO);
  const prima = k.esiti.length - n;
  assert.ok(primo >= prima && primo - prima <= RIGA.NASCOSTE_TOTALI_MASSIME, `al piu ${RIGA.NASCOSTE_TOTALI_MASSIME} nascoste senza segno: ${JSON.stringify(k.esiti)}`);
  assert.ok(k.esiti.slice(primo).every((e) => e === ABUSO), JSON.stringify(k.esiti));
};
test('V9-3 giro 10: PS1 con lettere a caso o con \\w davanti a «Password:»: al piu N righe nascoste, poi possibile-abuso', () => {
  const a = consoleKali(); a.emetti(`${lettere(0)} Password: `);
  for (let i = 1; i <= 8; i += 1) { a.scrivi(`nmap 10.9.9.${i}\r`); a.emetti(`\r\n${lettere(i)} Password: `); }
  tetto(a, 8);
  assert.ok(a.esiti.indexOf(ABUSO) <= RIGA.NASCOSTE_DI_FILA_MASSIME, 'la sola parola del prompt fa la chiave: dal 4° col segno');
  const b = consoleKali(); b.emetti('kali ~/a Password: ');
  for (let i = 1; i <= 8; i += 1) { b.scrivi(`cd ${lettere(i)}; nmap 10.9.9.${i}\r`); b.emetti(`\r\nkali ~/${lettere(i)} Password: `); }
  tetto(b, 8);
});

test('V9-3 giro 10: due prompt alternati e read -s alternato a un prompt: al piu N righe nascoste, poi possibile-abuso', () => {
  const a = consoleKali(); a.emetti('Password: ');
  for (let i = 1; i <= 8; i += 1) { a.scrivi(`nmap 10.9.9.${i}\r`); a.emetti(i % 2 ? '\r\nPassphrase: ' : '\r\nPassword: '); }
  tetto(a, 8);
  const b = consoleKali(); b.emetti('$ '); b.batti('read -s');
  for (let i = 0; i < 9; i += 1) { b.scrivi(`nmap 10.9.9.${i}${i % 2 ? '; read -s' : '; cat p.txt'}\r`); b.emetti(i % 2 ? '\r\n' : '\r\nPassword: '); }
  assert.equal(b.voci[0], 'read -s');
  tetto(b, 9);
});

test('V9-3 giro 10: sudo passwd con due tentativi sbagliati (5 prompt di fila) resta tutto nascosto senza segno', () => {
  const k = sudo('sudo passwd');
  for (const p of ['[sudo] password for kali: ', 'Sorry, try again.\r\n[sudo] password for kali: ', 'Sorry, try again.\r\n[sudo] password for kali: ',
    'New password: ', 'Retype new password: ']) { k.emetti(p); k.batti(S); }
  assert.deepEqual(k.voci, ['sudo passwd', R, R, R, R, R]);
  assert.equal(k.esiti.includes(ABUSO), false, JSON.stringify(k.esiti));
});

// ---------------------------------------------------------------- V9-4
test('V9-4 giro 10: cat di un file lungo con una riga «password:» e PS1 ❯ lascia il comando dopo in chiaro, senza segno', () => {
  for (const PS of ['\u276f ', '$ ']) {
    for (const pezzo of [0, 512, 4096]) {
      const k = consoleKali(); k.emetti(PS); k.batti('cat config.yml');
      const uscita = `db:\r\n  password:\r\n${'  x: 1\r\n'.repeat(300)}${PS}`;
      if (pezzo) k.aPezzi(uscita, pezzo); else k.emetti(uscita);
      k.batti('ls');
      assert.deepEqual(k.voci, ['cat config.yml', 'ls'], `${PS} ${pezzo}`);
      assert.equal(k.esiti.includes(ABUSO), false, `${PS} ${pezzo}`);
    }
  }
});

// ---------------------------------------------------------------- V9-5
test('V9-5 giro 10: prompt a cavallo dei 1024 byte (job da 1012 a 1024 byte prima del tasto) resta nascosto', () => {
  for (let n = 1010; n <= 1026; n += 1) {
    const k = sudo(); k.emetti('[sudo] password for kali: '); k.emetti(`\r\n${'j'.repeat(n - 2)}`); k.batti(S);
    assert.equal(k.voci[1], R, `${n}: ${JSON.stringify(k.voci)}`);
  }
});

test('V9-5 M5 giro 10: prompt e uscita a pezzi da 1, 3, 7, 50 e 100 byte restano nascosti anche dopo 3000 byte', () => {
  for (const n of [1, 3, 7, 50, 100]) {
    const k = sudo(); k.aPezzi('[sudo] password for kali: ', n); k.aPezzi(`\r\n${'j'.repeat(3000)}`, n); k.batti(S);
    assert.equal(k.voci[1], R, `${n}: ${JSON.stringify(k.voci)}`);
    /* A11c della verifica 9: il prompt arriva insieme all'a capo del job, poi il job a pezzi */
    const c = sudo(); c.emetti('[sudo] password for kali: \r\n'); c.aPezzi('j'.repeat(1500), n); c.batti(S);
    assert.equal(c.voci[1], R, `a capo nello stesso pezzo, ${n}: ${JSON.stringify(c.voci)}`);
  }
});

// ---------------------------------------------------------------- mutanti vivi del giro 9
test('M2 giro 10: a pari prudenza vale il prompt visto al primo tasto (la chiave del tetto non salta fra due prompt)', () => {
  const k = sudo('sudo ./setup.sh');
  for (let i = 0; i < 4; i += 1) {
    k.emetti('[sudo] password for kali: '); k.scrivi('Z'); k.emetti(i % 2 ? '\r\nPassphrase: ' : '\r\nEnter PIN: ');
    k.scrivi(`${S.slice(1)}\r`); k.emetti('\r\n');
  }
  assert.deepEqual(k.voci.slice(1), [R, R, R, R]);
  assert.equal(k.esiti[4], ABUSO, JSON.stringify(k.esiti));
});

test('M3 giro 10: prompt uscito dai 1024 prima del primo tasto e poi una riga di job col %: la password resta nascosta', () => {
  const k = sudo(); k.emetti('[sudo] password for kali: '); k.emetti(`\r\n${'x'.repeat(1500)}`);
  k.scrivi('Z'); k.emetti('\r\n[####......] 100%'); k.scrivi(`${S.slice(1)}\r`); k.emetti('\r\n');
  assert.deepEqual(k.voci, ['sudo id', R]);
});

test('M4 giro 10: tasto battuto prima del prompt, poi prompt uscito dai 1024: all Invio la password resta nascosta', () => {
  const k = sudo(); k.scrivi('Z'); k.emetti('[sudo] password for kali: '); k.emetti(`\r\n${'x'.repeat(1500)}`);
  k.scrivi(`${S.slice(1)}\r`); k.emetti('\r\n');
  assert.deepEqual(k.voci, ['sudo id', R]);
});

test('M6 M18 giro 10: i pallini si tolgono come le stelline; dopo l eco tornata le stelline sono uscita vera', () => {
  for (const p of ['\u2022', '\u25cf', '*']) {
    assert.equal(RIGA.promptDiSegreto(`[sudo] password for kali: ${p.repeat(8)}`, S).tipo, 'vero', p);
  }
  assert.equal(RIGA.promptDiSegreto('Password:*ab', 'ab').tipo, false, 'eco tornata: la stellina resta, non e un prompt');
  assert.equal(RIGA.promptDiSegreto('Password:**', 'ab').tipo, 'vero', 'eco a stelline: si tolgono');
});

// ---------------------------------------------------------------- mutanti del giro 10
test('N2 giro 10: il tetto totale riparte da zero dopo un comando in chiaro (otto sudo di fila senza segno)', () => {
  const k = consoleKali();
  for (let i = 0; i < 8; i += 1) { k.emetti('kali@kali:~$ '); k.batti(`sudo id -${i}`); k.emetti('[sudo] password for kali: '); k.batti(S); }
  assert.equal(k.voci.filter((v) => v === R).length, 8, JSON.stringify(k.voci));
  assert.equal(k.esiti.includes(ABUSO), false, JSON.stringify(k.esiti));
});
test('N4 giro 10: «Password:» e «PASSWORD:» alternati sono lo stesso prompt per il tetto di fila', () => {
  const k = sudo('su');
  for (let i = 0; i < 6; i += 1) { k.emetti(i % 2 ? 'PASSWORD: ' : 'Password: '); k.batti(S); }
  const primo = k.esiti.indexOf(ABUSO);
  assert.ok(primo > 0 && primo - 1 <= RIGA.NASCOSTE_DI_FILA_MASSIME, JSON.stringify(k.esiti));
});
test('N11 giro 10: ultimoPromptIn guarda solo la coda (4 MB di uscita sotto 10 ms)', () => {
  const grande = `${'x\b'.repeat(1 << 20)}${'y'.repeat(2 << 20)}\r\n[sudo] password for kali: `;
  assert.ok(RIGA.ultimoPromptIn(grande).includes('password'));
  const ms = tempo(() => grande, (g) => RIGA.ultimoPromptIn(g));
  assert.ok(ms < 10, `${ms.toFixed(1)} ms`);
});
