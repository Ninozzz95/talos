/*
 * TALOS Cyber B5-UI giro 8 (16/12/2026): le cure della verifica avversaria del giro 7 (C:/T/cu-sb/verifica-kali-7/VERIFICA.md).
 *   K2-f un prompt di segreto in un'altra lingua (senha, parola, пароль, Hasło, Wachtwoord, 密码…) nasconde la risposta.
 *   K2-g una risposta a un VERO prompt di segreto si nasconde sempre, senza tetto (sudo sbagliata + passwd, ssh-keygen -p).
 *   K2-h/i/j e alternato: «Password:» battuto e cancellato (Ctrl-U), la riga lunga che va a capo, `echo Password:`, un prompt in
 *      mezzo a un'uscita che finisce col prompt della shell, msfconsole col modulo secrets_dump: comandi IN CHIARO.
 *   Dubbio (prompt seguito da righe che non sono un prompt, prompt stampato da echo/printf dell'utente, lo stesso prompt per piu di
 *      3 volte di fila): la riga si nasconde e porta il segno «inviata:possibile-abuso». Una riga nascosta non sparisce mai senza
 *      segno: il segnaposto [redacted] resta come voce.
 *   K3-e l'eccezione del loopback vale solo per il nome letterale «localhost».
 *   Mutanti vivi del giro 7: M1, M2, M5, M8, M9, M11, M12, M13, M15.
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
const RK = await carica('src/kernel/registro-kali.mjs');
const RIGA = await carica('src/kernel/riga-kali.mjs');
const AF = await carica('src/kernel/ambito-firmato.mjs');
const PA = await carica('src/kernel/proxy-ambito.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
const R = FS.SEGRETO_OSCURATO;
const ABUSO = 'inviata:possibile-abuso';

function consoleKali() {
  const voci = []; const esiti = []; const scritti = []; let onData = null;
  const spawnPtyFn = () => ({ write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); esiti.push(d.esito); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { voci, esiti, scritti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  k.tasti = (testo, eco) => { for (const c of testo) { k.scrivi(c); if (eco) k.emetti(c); } };
  k.batti = (testo, eco) => { k.tasti(testo, eco); k.scrivi('\r'); k.emetti('\r\n'); };
  return k;
}
/** sudo id, eco spenta, il prompt dato, la password battuta senza eco: l'ultima voce. */
function rispostaA(prompt) {
  const k = consoleKali();
  k.emetti('kali@kali:~$ '); k.batti('sudo id', true); k.emetti(prompt); k.batti(S, false);
  return k;
}

// ---------------------------------------------------------------- K2-f
const PROMPT_IN_ALTRE_LINGUE = [
  '[sudo] senha para kali: ', '[sudo] kali için parola: ', '[sudo] пароль для kali: ', 'Hasło: ', 'Wachtwoord: ', '密码：',
  '[sudo] kali 的密码：', '[sudo] kali 的密碼：', '[sudo] Passwort für kali: ', 'Kennwort: ', 'Mot de passe : ', 'Contraseña: ',
  "Parola d'ordine: ", 'Inserisci la frase segreta: ', 'Enter PIN: ', 'Enter passphrase for key \'/root/.ssh/id_ed25519\': ',
  'Enter key: ', 'Lösenord: ', 'Salasana: ', 'Heslo: ', 'Jelszó: ', '[sudo] kali のパスワード: ', '비밀번호: ', '암호: ', 'Şifre: ',
  'Parolă: ', 'Парола: ', 'Lozinka: ', 'Лозинка: ', 'Geslo: ', 'Adgangskode: ', 'Passord: ', 'Κωδικός πρόσβασης: ',
  'كلمة المرور: ', 'סיסמה: ', 'Mật khẩu: ', 'Kata sandi: ', 'Contrasenya: ', 'Slaptažodis: ', 'Parool: ', 'Parole: ',
  'Senha atual: ', 'Nova senha: ', 'Пароль: ', 'Enter passcode: ', 'Verification code: ', 'Passphrase? ',
];

test('K2-f giro 8: un prompt di segreto in un\'altra lingua nasconde la risposta (sudo, PAM, ssh tradotti)', () => {
  for (const p of PROMPT_IN_ALTRE_LINGUE) {
    const k = rispostaA(p);
    assert.equal(k.voci.at(-1), R, `prompt «${p}»: ${k.voci.at(-1)}`);
    assert.equal(k.voci.includes(S), false, p);
  }
});

// ---------------------------------------------------------------- K2-g
test('K2-g giro 8: le risposte a prompt veri si nascondono tutte, senza tetto (sudo sbagliata + passwd, ssh-keygen -p, cryptsetup)', () => {
  const catene = [
    ['sudo passwd root', [['[sudo] password for kali: ', 'sbagliata1'], ['\r\nSorry, try again.\r\n[sudo] password for kali: ', S],
      ['\r\nNew password: ', 'NuovaRoot!9'], ['\r\nRetype new password: ', 'NuovaRoot!9']]],
    ['sudo ssh-keygen -p -f /root/.ssh/id_ed25519', [['[sudo] password for kali: ', S], ['\r\nEnter old passphrase: ', 'vecchia'],
      ['\r\nEnter new passphrase (empty for no passphrase): ', 'NuovaFrase7'], ['\r\nEnter same passphrase again: ', 'NuovaFrase7']]],
    ['sudo passwd root', [['[sudo] password for kali: ', 'x1'], ['\r\nSorry, try again.\r\n[sudo] password for kali: ', 'x2'],
      ['\r\nSorry, try again.\r\n[sudo] password for kali: ', S], ['\r\nNew password: ', 'NuovaRoot!9'], ['\r\nRetype new password: ', 'NuovaRoot!9']]],
    ['sudo cryptsetup luksAddKey /dev/sdb1', [['[sudo] password for kali: ', S], ['\r\nEnter any existing passphrase: ', 'vecchia'],
      ['\r\nEnter new passphrase for key slot: ', 'NuovaLuks1'], ['\r\nVerify passphrase: ', 'NuovaLuks1']]],
  ];
  for (const [cmd, passi] of catene) {
    const k = consoleKali();
    k.emetti('$ '); k.batti(cmd, true);
    for (const [p, v] of passi) { k.emetti(p); k.batti(v, false); }
    assert.deepEqual(k.voci, [cmd, ...passi.map(() => R)], cmd);
    assert.equal(k.esiti.includes(ABUSO), false, `${cmd}: nessun segno di abuso su prompt veri`);
    for (const [, v] of passi) assert.equal(k.voci.includes(v), false);
  }
});

// ---------------------------------------------------------------- K2-h, K2-i, alternato, K2-j
test('K2-h giro 8: «Password:» battuto e cancellato con Ctrl-U non nasconde il comando dopo', () => {
  const k = consoleKali();
  k.emetti('$ ');
  for (let i = 0; i < 5; i += 1) {
    k.tasti('Password:', true); k.scrivi('\x15'); k.emetti('\r$ \x1b[K');
    k.batti(`rm -rf /tmp/p${i}`, true); k.emetti('$ ');
  }
  assert.deepEqual(k.voci, [0, 1, 2, 3, 4].map((i) => `rm -rf /tmp/p${i}`));
  assert.deepEqual(k.esiti, Array(5).fill('inviata'));
});

test('K2-i giro 8: una riga lunga che va a capo dopo «Password:» resta un comando in chiaro', () => {
  const k = consoleKali();
  k.emetti('$ ');
  const c = 'nmap -sV 10.231.78.9 #'; const pad = `${c}${' '.repeat(80 - 2 - c.length - 9)}Password:`;
  for (const ch of pad) { k.scrivi(ch); k.emetti(ch); }
  k.emetti(' \r'); k.tasti(' x', true); k.scrivi('\r'); k.emetti('\r\n');
  assert.deepEqual(k.voci, [`${pad} x`]);
  assert.deepEqual(k.esiti, ['inviata']);
});

test('K2 alternato giro 8: un prompt finto stampato da echo non nasconde il comando dopo (5 su 5 in chiaro)', () => {
  const k = consoleKali();
  k.emetti('$ ');
  for (let i = 0; i < 5; i += 1) {
    k.batti('echo Password:', true); k.emetti('Password:\r\n$ ');
    k.batti(`nmap -sV 10.9.9.${i}`, true); k.emetti('$ ');
  }
  assert.equal(k.voci.includes(R), false, JSON.stringify(k.voci));
  assert.equal(k.voci.filter((v) => v.startsWith('nmap')).length, 5);
});

test('K2-j giro 8: un prompt in mezzo a un\'uscita che finisce col prompt della shell e msfconsole secrets_dump non nascondono', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('cat notes.txt', true);
  let o = ''; for (let i = 0; i < 10; i += 1) o += `riga ${i} del file\r\n`; o += '  db password:\r\n'; for (let i = 0; i < 5; i += 1) o += `altra ${i}\r\n`;
  k.emetti(`${o}$ `); k.batti('hydra -l a -P w.txt ssh://10.231.78.9', true);
  assert.deepEqual(k.voci, ['cat notes.txt', 'hydra -l a -P w.txt ssh://10.231.78.9']);
  const m = consoleKali();
  const P = 'msf6 auxiliary(gather/windows_secrets_dump) > ';
  m.emetti('$ '); m.batti('msfconsole -q', true); m.emetti('msf6 > '); m.batti('use auxiliary/gather/windows_secrets_dump', true);
  const cmd = ['set RHOSTS 10.231.78.9', 'set SMBUser admin', 'run', 'exploit', 'back'];
  for (const c of cmd) { m.emetti(P); m.batti(c, true); }
  assert.deepEqual(m.voci, ['msfconsole -q', 'use auxiliary/gather/windows_secrets_dump', ...cmd]);
});

// ---------------------------------------------------------------- dubbio: nascosta col segno, mai in chiaro
test('Dubbio giro 8: il prompt seguito da una riga di un job, printf «Password: » e PS1 finto si nascondono col segno; mai in chiaro', () => {
  const j = consoleKali();
  j.emetti('[sudo] password for kali: '); j.emetti('\r\n[1]+  Done   sleep 1\r\n'); j.batti(S, false);
  assert.deepEqual(j.voci, [R]); assert.deepEqual(j.esiti, [ABUSO]);
  j.emetti('$ '); const prima = j.scritti.length; j.scrivi('\x1b[A');
  assert.equal(j.scritti.slice(prima).join('').includes(S), false, 'la riga nascosta col segno non entra nella storia');
  const p = consoleKali();
  p.emetti('$ '); p.batti("printf 'Password: '; stty -echo; read X; stty echo", true); p.emetti('Password: '); p.batti(S, false);
  assert.deepEqual(p.voci.at(-1), R); assert.equal(p.esiti.at(-1), ABUSO);
  const f = consoleKali(); // PS1 finto: lo stesso prompt piu di 3 volte di fila
  f.emetti('$ '); f.batti("PS1='Password: '", true);
  for (const c of ['stty -echo', 'a1', 'b2', 'c3', 'd4']) { f.emetti('Password: '); f.batti(c, false); }
  assert.deepEqual(f.voci, ["PS1='Password: '", R, R, R, R, R]);
  assert.deepEqual(f.esiti, ['inviata', 'inviata', 'inviata', 'inviata', ABUSO, ABUSO], 'tetto: lo stesso prompt al massimo 3 volte');
  assert.equal(f.voci.includes('c3') || f.voci.includes('d4'), false, 'nessuna riga dopo un prompt di segreto in chiaro');
});

// ---------------------------------------------------------------- mutanti vivi del giro 7
test('M1 giro 8: `read -s` battuto in una riga nascosta conta per la riga dopo', () => {
  const k = consoleKali();
  k.emetti('[sudo] password for kali: \r\n[1]+  Done   sleep 1\r\n'); k.batti('read -s X', false);
  k.batti(S, false);
  assert.deepEqual(k.voci, [R, R]);
});

test('M2 giro 8 (D3): Ctrl-C o Ctrl-D a un prompt che il programma tiene non mandano la password in chiaro; col prompt della shell si', () => {
  for (const tasto of ['\x03', '\x04']) {
    const k = consoleKali();
    k.emetti('Password: '); k.scrivi(tasto); k.batti(S, false);
    assert.deepEqual(k.voci, [R], JSON.stringify(tasto));
    const c = consoleKali();
    c.emetti('$ '); c.batti('sudo id', true); c.emetti('[sudo] password for kali: '); c.scrivi(tasto); c.emetti('\r\nkali@kali:~$ ');
    c.batti('nmap -sV 10.0.0.9', true);
    assert.deepEqual(c.voci, ['sudo id', 'nmap -sV 10.0.0.9'], JSON.stringify(tasto));
  }
});

test('M5 giro 8: l\'eco tornata solo in parte (nc lenta) si toglie e il prompt resta riconosciuto', () => {
  const k = consoleKali();
  k.emetti('Enter password: '); k.tasti(S, false); k.emetti(S.slice(0, 3)); k.scrivi('\r');
  assert.deepEqual(k.voci, [R]);
  assert.equal(RIGA.chiedeInputNascosto(`Enter password: ${S.slice(0, 3)}`, S), true);
});

test('M8 giro 8: DEL (0x7f) nell\'uscita fa da backspace come \\b', () => {
  assert.equal(RIGA.ecoTornato('Zq\x7f9', 'Z9'), true);
  assert.equal(RIGA.ecoTornato('Zq\b9', 'Z9'), true);
});

test('M13 giro 8: Invio vuoto al prompt e una voce vuota in chiaro, poi la password si nasconde', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('sudo id', true); k.emetti('[sudo] password for kali: '); k.scrivi('\r');
  k.emetti('\r\nSorry, try again.\r\n[sudo] password for kali: '); k.batti(S, false);
  assert.deepEqual(k.voci, ['sudo id', '', R]);
  assert.deepEqual(k.esiti, ['inviata', 'inviata', 'inviata']);
});

test('M11 M12 M15 giro 8: 7z x -p senza valore non oscura il file; sudo --stdin e doas -S oscurano la password', () => {
  for (const c of ['7z x -p a.7z', '7z a -p b.7z f']) {
    assert.equal(RK.oscuraComandoKali(c), c, c);
    assert.equal(FS.oscuraFormeDiSegreto(c), c, c);
  }
  for (const c of [`echo ${S} | sudo --stdin id`, `echo ${S} | doas -S id`, `printf '${S}\\n' | doas -S -u root id`]) {
    assert.equal(RK.oscuraComandoKali(c).includes(S), false, c);
  }
});

// ---------------------------------------------------------------- K3-e
const K = chiaviDiProva(); const T0 = Date.now();
const H = 'ok.example.com';
async function ambitoProvato(bersagli, provati = []) {
  const txt = new Map(); const prove = [];
  for (const h of provati) { const g = AF.emettiGettone({ dominio: h, ora: T0 }); txt.set(g.txt.nome, [[g.txt.valore]]); prove.push({ dominio: g.dominio, metodo: 'dns-txt', gettone: g.gettone, scadenza: g.scadenza }); }
  const file = AF.firmaAmbito({ schema: AF.SCHEMA_AMBITO, id: randomUUID(), produzione: false, porte: [80, 443],
    finestra: { da: new Date(T0 - 1000).toISOString(), a: new Date(T0 + 86_400_000).toISOString() }, bersagli, prove }, K.privata, K.keyId);
  return AF.verificaAmbitoFirmato({ testo: JSON.stringify(file), chiavePubblica: K.pubblica, ora: () => T0,
    risolviTxt: async (n) => { if (!txt.has(n)) throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); return txt.get(n); },
    scarica: async (u) => ({ status: 404, url: u, text: async () => '' }) });
}

test('K3-e giro 8: col localhost nell\'ambito un altro nome che risolve in 127.x o ::1 si rifiuta; localhost resta', async () => {
  for (const classe of ['attaccabile', 'solo-visita']) {
    const a = await ambitoProvato([{ host: 'localhost', classe }, { host: H, classe: 'attaccabile' }, { ip: '10.231.78.0/28', classe: 'attaccabile' }], [H]);
    for (const ip of ['127.5.5.5', '127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => [ip], ora: () => T0 });
      const r = await p.decidi({ host: H, porta: 443 });
      assert.equal(r.ok, false, `${classe} ${H}->${ip}: ${r.motivo}`);
      p.ferma?.();
    }
  }
  const a = await ambitoProvato([{ host: 'localhost', classe: 'attaccabile' }, { host: H, classe: 'attaccabile' }], [H]);
  const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ['127.0.0.1'], ora: () => T0 });
  const r = await p.decidi({ host: 'localhost', porta: 443 });
  assert.equal(r.ok, true, String(r.motivo));
  p.ferma?.();
});
