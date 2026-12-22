/*
 * TALOS Cyber B5-UI giro 6 (16/12/2026): le cure della verifica avversaria del giro 5 (C:/T/cu-sb/verifica-kali-5/VERIFICA.md).
 *   K2 una riga e segreta quando l'eco dei tasti e spento (i caratteri battuti non tornano dall'uscita), non per il testo del prompt:
 *      PS1='Password: ' non fa piu sparire i comandi dal registro; «Token:», «Verification code:» e stty -echo si oscurano.
 *   K3 un nome attaccabile che il DNS risolve in un IP bloccato dell'ambito si rifiuta (bersaglio-bloccato), e ci si collega all'IP
 *      controllato (niente seconda risoluzione: DNS rebinding).
 *   K1 sqlmap --auth-cred/--cookie, redis-cli -a, enum4linux -p, rdesktop -p, ncrack --pass, kerbrute passwordspray, impacket fra
 *      virgolette, ssh-keygen -N, openssl -k; hydra -P e un file di parole e resta in chiaro.
 *   Mutanti vivi del giro 5: F8 (ldappasswd -s/-a), A3 (doppio senza prefisso), P4 (coda non azzerata), S4 (errore del registro).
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
const SK = await carica('src/kernel/servizio-kali.mjs');
const RK = await carica('src/kernel/registro-kali.mjs');
const FS = await carica('src/forme-di-segreto.mjs');
const AF = await carica('src/kernel/ambito-firmato.mjs');
const PA = await carica('src/kernel/proxy-ambito.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
const R = FS.SEGRETO_OSCURATO;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- K2
function consoleKali() {
  const voci = []; const scritti = []; let onData = null;
  const spawnPtyFn = () => ({ write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null, attesaEcoKaliMs: 40,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { voci, scritti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  /* una persona che batte un tasto alla volta; con `eco` la shell rimanda ogni carattere */
  k.batti = (testo, eco) => { for (const c of testo) { k.scrivi(c); if (eco) k.emetti(c); } k.scrivi('\r'); k.emetti('\r\n'); };
  return k;
}

test('K2-a: PS1=\'Password: \' nasconde i comandi; dopo 3 di fila col segno possibile-abuso (giro 8: mai in chiaro)', () => {
  const k = consoleKali();
  k.emetti('kali@kali:~$ ');
  k.batti("PS1='Password: '", true); k.emetti('Password: ');
  for (const c of ['nmap -sV 10.0.0.9', 'hydra -l a -P w.txt 10.0.0.9 ssh', 'rm -rf /tmp/prove', 'id', 'whoami']) { k.batti(c, true); k.emetti('Password: '); }
  // giro 8: lo stesso prompt dopo 3 volte di fila e un dubbio: si nasconde col segno possibile-abuso, mai in chiaro
  assert.deepEqual(k.voci, ["PS1='Password: '", R, R, R, R, R]);
  // dentro python: un print che lascia «secret:» sulla riga del prompt >>> non nasconde la riga dopo
  k.emetti('\r\n$ '); k.batti('python3', true); k.emetti('>>> '); k.batti('print("secret:", end="")', true); k.emetti('secret:>>> '); k.batti('import os', true);
  assert.equal(k.voci.at(-1), 'import os');
});

test('K2-b: eco spento = riga segreta, qualunque sia il prompt (Token:, Verification code:, stty -echo, prompt in ritardo)', async () => {
  for (const p of ['Token: ', 'Verification code: ', 'Enter your API key: ', 'Password >', 'Passcode: ', '[sudo] password for kali: ', '']) {
    const k = consoleKali();
    k.emetti('kali@kali:~$ ');
    k.batti(p === '' ? 'stty -echo; read -s X' : 'gh auth login', true); // giro 7: senza prompt conta solo `read -s`, non stty -echo
    k.emetti(p);
    k.batti(S, false);
    await pausa(80); // senza un prompt di segreto (stty -echo) l'Invio aspetta l'eco per attesaEcoKaliMs
    assert.equal(k.voci.some((v) => String(v).includes(S)), false, `${JSON.stringify(p)}: ${JSON.stringify(k.voci)}`);
    assert.equal(k.voci.at(-1), R, p);
    assert.equal(k.voci.length, 2, 'il comando prima resta nel registro');
    k.emetti('kali@kali:~$ ');
    const prima = k.scritti.length;
    k.scrivi('\x1b[A');
    assert.equal(k.scritti.slice(prima).join('').includes(S), false, 'la freccia su non ripropone la riga segreta');
  }
  const k = consoleKali();
  k.emetti('$ '); k.batti('sudo id', true);
  k.scrivi(S[0]); k.emetti('[sudo] password for kali: '); for (const c of S.slice(1)) k.scrivi(c); k.scrivi('\r');
  await pausa(80);
  assert.deepEqual(k.voci, ['sudo id', R], 'il prompt che arriva dopo il primo tasto');
});

test('K2-c: una riga incollata in un pezzo a un prompt di segreto si nasconde subito, senza attesa (giro 7)', async () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('sudo id', true); k.emetti('Token: ');
  k.scrivi(`${S}\r`);
  assert.equal(k.scritti.join('').endsWith('\r'), true, 'giro 7: nessuna attesa dell\'eco');
  k.scrivi('ls\r');
  assert.deepEqual(k.voci, ['sudo id', R, 'ls']);
  assert.equal(k.scritti.join('').endsWith('ls\r'), true);
});

test('K2/P4: dopo una riga segreta la coda dell\'uscita si azzera (la riga dopo non e letta col prompt vecchio)', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('sudo id', true); k.emetti('[sudo] password for kali: ');
  k.batti(S, false);
  k.scrivi('ls\r');
  assert.deepEqual(k.voci, ['sudo id', R, 'ls'], 'voce subito, senza attesa');
});

// ---------------------------------------------------------------- K3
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

test('K3-a proxy: un nome attaccabile che risolve in un IP bloccato si rifiuta (bersaglio-bloccato), e l\'IP del collegamento e quello controllato', async () => {
  const casi = [
    [[{ ip: '10.231.78.5', classe: 'bloccato' }, { ip: '10.231.78.0/24', classe: 'attaccabile' }, { host: 'ok.example.com', classe: 'attaccabile' }], '10.231.78.5'],
    [[{ ip: '203.0.113.9', classe: 'bloccato' }, { host: 'ok.example.com', classe: 'attaccabile' }], '203.0.113.9'],
  ];
  for (const [bersagli, ipBloccato] of casi) {
    const a = await ambitoProvato(bersagli, ['ok.example.com']);
    let chiamate = 0;
    const primoIp = ipBloccato.startsWith('10.') ? '10.231.78.6' : '203.0.113.11'; // giro 7 (K3-c): un IP del lab fuori ambito si rifiuta
    const dns = [[primoIp, '203.0.113.10'], [ipBloccato], ['203.0.113.10', ipBloccato]];
    const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => dns[Math.min(chiamate++, dns.length - 1)], ora: () => T0 });
    const primo = await p.decidi({ host: 'ok.example.com', porta: 443 });
    assert.equal(primo.ok, true, String(primo.motivo));
    assert.equal(primo.ipScelto.testo, primoIp, 'ci si collega al primo IP controllato, mai a una seconda risoluzione');
    for (let i = 0; i < 2; i++) {
      const r = await p.decidi({ host: 'ok.example.com', porta: 443 });
      assert.equal(r.ok, false, `${ipBloccato} giro ${i}`);
      assert.match(r.motivo, /^bersaglio-bloccato/u, `${ipBloccato}: ${r.motivo}`);
    }
    p.ferma?.();
  }
});

test('A3 ambito: la stessa base con un prefisso diverso non e un doppio (10.231.78.0/24 e /28)', async () => {
  const a = await ambitoProvato([{ ip: '10.231.78.0/24', classe: 'attaccabile' }, { ip: '10.231.78.0/28', classe: 'bloccato' }]);
  assert.match(a.controlla({ ip: PA.interpretaBersaglio('10.231.78.3').ip }), /^bersaglio-bloccato/u);
  assert.equal(a.controlla({ ip: PA.interpretaBersaglio('10.231.78.100').ip }), null);
});

// ---------------------------------------------------------------- K1
const CASI = [
  `sqlmap -u h.it --auth-cred admin:${S}`, `sqlmap -u h.it --auth-cred=admin:${S}`, `sqlmap -u h.it --auth-type basic --auth-cred "admin:${S}"`,
  `sqlmap -u h.it --cookie "session=${S}"`, `sqlmap -u h.it --cookie=session=${S}`,
  `redis-cli -a ${S} -h h.it`, `redis-cli -h h.it -a '${S}' ping`, `redis-cli --pass ${S} -h h.it`,
  `enum4linux -u u -p ${S} h.it`, `rdesktop -u u -p ${S} h.it`, `ncrack --user u --pass ${S} rdp://h.it`, `ncrack -p 22 --pass=${S} h.it`,
  `kerbrute passwordspray -d dom.local users.txt ${S}`, `kerbrute passwordspray --dc 10.0.0.1 -d dom.local users.txt '${S}'`,
  `impacket-secretsdump 'dom/u:${S}'@h.it`, `impacket-psexec "dom/u:${S}"@h.it`, `secretsdump.py 'u:${S}'@10.0.0.1`,
  `ssh-keygen -t ed25519 -N ${S} -f k`, `ssh-keygen -p -P ${S} -N nuova${S} -f k`, `openssl enc -aes-256-cbc -k ${S} -in a -out b`,
  `openssl enc -d -aes-256-cbc -pass pass:${S} -in b`, `ldappasswd -x -D cn=a -w x -s ${S} uid=u`, `ldappasswd -x -D cn=a -w x -a ${S} -s y uid=u`,
];
/* come la shell: una parola puo unire pezzi fra virgolette e no ('dom/u:P'@h e una parola sola, dom/u:P@h) */
const dividi = (c) => c.match(/(?:'[^']*'|"[^"]*"|[^\s'"]+)+/gu).map((x) => x.replace(/'([^']*)'|"([^"]*)"/gu, '$1$2'));

test('K1 giro 6: sqlmap, redis-cli, enum4linux, rdesktop, ncrack, kerbrute, impacket fra virgolette, ssh-keygen, openssl (testo, argv, carta)', (t) => {
  const fughe = [];
  for (const c of CASI) {
    const argv = dividi(c);
    const testo = RK.oscuraComandoKali(c);
    const comeArgv = RK.oscuraComandoKali(JSON.stringify(argv));
    const carta = SK.cartaDelRifiuto({ n: 1, comando: JSON.stringify(['sudo', ...argv]) });
    if (testo.includes(S) || comeArgv.includes(S) || (carta && JSON.stringify(carta).includes(S))) fughe.push(c);
  }
  assert.deepEqual(fughe, [], `fughe: ${fughe.length} su ${CASI.length}`);
  // K7: la carta aperta di sqlmap --auth-cred e di redis-cli -a
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => true, registro: { registra: (d) => d } });
  s.chiediConferma({ comando: `sqlmap -u h.it --auth-cred admin:${S}`, sito: 'h.it', titolo: 'x' });
  s.chiediConferma({ comando: JSON.stringify(['redis-cli', '-a', S, '-h', 'h.it']), sito: 'h.it', titolo: 'y' });
  assert.equal(JSON.stringify(s.elencaCarte()).includes(S), false, JSON.stringify(s.elencaCarte()));
});

test('K1 giro 6: niente falsi positivi (hydra -P e un file di parole, openssl -keyform, sqlmap -u, ssh-keygen senza -N)', () => {
  for (const c of ['hydra -l u -P rockyou.txt h ssh', 'hydra -L users.txt -P /usr/share/wordlists/rockyou.txt h ssh', 'medusa -h h -u u -P rockyou.txt -M ssh',
    'openssl rsa -in k.pem -inform PEM -keyform PEM -out k2', 'openssl s_client -connect h.it:443', 'sqlmap -u http://h.it/?id=1 --batch',
    'ssh-keygen -t ed25519 -f k', 'redis-cli -h h.it ping', 'kerbrute userenum -d dom.local users.txt', 'rdesktop h.it', 'ncrack -p 22 h.it']) {
    assert.equal(RK.oscuraComandoKali(c), c, c);
    assert.equal(FS.oscuraFormeDiSegreto(c), c, c);
  }
});

// ---------------------------------------------------------------- S4
test('S4 servizio: a funzioni accese un registro rotto ferma «Ferma tutto» (l\'errore non si ingoia)', async () => {
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => true, registro: { registra: () => { throw new Error('disco pieno'); } } });
  await assert.rejects(s.fermaTutto(), /disco pieno/u);
  const spento = SK.creaServizioKali({ funzioniCyberAccese: () => false, registro: { registra: () => { throw new Error('disco pieno'); } } });
  assert.deepEqual(await spento.fermaTutto(), { fermate: 0, kali: null });
});
