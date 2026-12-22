/*
 * TALOS Cyber B5-UI giro 5 (16/12/2026): le cure della verifica avversaria del giro 4 (C:/T/cu-sb/verifica-kali-4/VERIFICA.md).
 *   K1 le password degli altri attrezzi di Kali si oscurano: sshpass -p e SSHPASS=, xfreerdp /p:, ldapsearch -w, evil-winrm -p, impacket
 *      dom/u:P@h, hydra -C, snmpwalk -c, msfconsole «set PASSWORD», nmap passdb=/passvar=; e niente falsi positivi (ssh -p 2222, grep -w).
 *   K2 una password battuta a un prompt nascosto («password:») non entra nel registro come comando e non torna con la freccia su.
 *   K3 ambito: un IP bloccato vince sulla rete attaccabile che lo contiene, in ogni ordine e anche scritto ::ffff:IPv4; un IP doppio
 *      scritto in un'altra forma si rifiuta come i nomi.
 *   K4 a funzioni cyber spente «Ferma tutto» spegne comunque Kali. K5 l'esito di casa.ferma() arriva a chi preme (mutante N8).
 *   K7 le carte aperte e K8 i rifiuti di nmap non mostrano il segreto. N2: ferma durante l'import toglie la distro (--unregister).
 * ATT_ROOT: la radice da provare (i mutanti girano su una COPIA).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { createHttpApp } = await carica('src/http-app' + '.mjs');
const SK = await carica('src/kernel/servizio-kali.mjs');
const RK = await carica('src/kernel/registro-kali.mjs');
const CK = await carica('src/kernel/casa-kali.mjs');
const FS = await carica('src/forme-di-segreto.mjs');
const AF = await carica('src/kernel/ambito-firmato.mjs');
const PA = await carica('src/kernel/proxy-ambito.mjs');
const KR = await carica('src/kernel/attrezzo-kali-run.mjs');
const CON = await carica('src/kernel/console-kali.mjs');
const { creaRegistroTerminali } = await carica('src/pty-terminal.mjs');

const S = 'Zq9xK7wP';
function cartella(t) { const c = mkdtempSync(join(tmpdir(), 'talos-kali-g5-')); t.after(() => rmSync(c, { recursive: true, force: true })); return c; }
function servizioVero(t, { acceso = true, alFermaTutto = null } = {}) {
  const P = chiaviDiProva(); const K = { chiavePrivata: P.privata, chiavePubblica: P.pubblica, keyId: P.keyId };
  const percorso = join(cartella(t), 'kali', 'registro.jsonl');
  const registro = RK.creaRegistroKali({ percorso, ...K });
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => acceso, chiavi: K, registro, percorsoRegistro: percorso, alFermaTutto,
    risolviTxt: async () => { throw new Error('ENOTFOUND'); }, scarica: async () => { throw new Error('no'); } });
  return { s, registro };
}

// ---------------------------------------------------------------- K1
const CASI = [
  `mysql -p${S} -h db`, `mysql -p ${S} -h db`, `mysql --password=${S} -h db`, `mysql --password ${S}`, `MYSQL -p${S}`, `mysql -u root -p'${S}'`, `mysql -u root "-p${S}"`,
  `hydra -l u -p ${S} ssh://h`, `hydra -L u.txt -p${S} h ssh`, `hydra -C u:${S} h ssh`,
  `smbclient -U 'u%${S}' //h/s`, `smbclient //h/s -U u%${S}`, `smbclient //h/s -Uu%${S}`, `smbclient //h/s --user=u%${S}`, `smbclient //h/s --password=${S}`,
  `crackmapexec smb h -u u -p ${S}`, `netexec smb h -u u -H ${S}aad3b435b51404ee`, `nxc smb h -u u -p '${S}'`, `netexec smb h -u u --password ${S}`,
  `wpscan --url h --api-token=${S}`, `wpscan --url h --api-token ${S}`, `wpscan --url h -U u -P ${S}`,
  `nmap --script-args creds.global=u:${S} h`, `nmap --script-args 'creds.http=u:${S},x=1' h`, `nmap --script-args "creds.global=u:${S}" h`,
  `nmap --script-args userdb=u.txt,passdb=${S}.txt h`, `nmap --script-args http-form-brute.passvar=${S} h`, `nmap --script-args mysql.password=${S} h`,
  `nmap --script-args=creds.global=u:${S} h`,
  `sshpass -p ${S} ssh u@h`, `sshpass -p'${S}' ssh u@h`, `SSHPASS=${S} sshpass -e ssh h`, `sshpass -p${S} scp f u@h:/tmp`,
  `curl -u u:${S} https://h`, `curl --user u:${S} https://h`, `CURL -u u:${S} h`,
  `curl https://u:${S}@h/x`, `whatweb https://u:${S}@h`, `nikto -h http://u:${S}@h`,
  `env PASS=${S} sqlmap -u h`, `PASSWORD=${S} msfconsole`, `DB_PASS=${S} nmap h`, `env MYSQL_PWD=${S} mysql -h h`,
  `medusa -h h -u u -p ${S} -M ssh`, `smbmap -H h -u u -p ${S}`, `rpcclient -U u%${S} h`, `psql postgresql://u:${S}@h/db`,
  `evil-winrm -i h -u u -p ${S}`, `evil-winrm -i h -u u -H ${S}aad3b435b51404ee`, `impacket-psexec dom/u:${S}@h`, `impacket-secretsdump u:${S}@h`,
  `secretsdump.py dom/u:${S}@10.0.0.1`, `xfreerdp /u:u /p:${S} /v:h`, `xfreerdp3 /v:h /u:u /p:'${S}'`, `ldapsearch -x -D cn=a -w ${S} -H ldap://h`,
  `msfconsole -x "set PASSWORD ${S}; run"`, `msfconsole -q -x "use x; set SMBPass ${S}; run"`, `snmpwalk -c ${S} h`, `snmpwalk -v2c -c${S} h`,
  `ftp ftp://u:${S}@h`,
];
const dividi = (c) => c.match(/'[^']*'|"[^"]*"|\S+/gu).map((x) => x.replace(/^['"]|['"]$/gu, ''));

test('K1 forme-di-segreto: ogni variante con la password degli attrezzi di Kali si oscura (testo, argv e carta del rifiuto)', () => {
  const fughe = [];
  for (const c of CASI) {
    const argv = dividi(c);
    const testo = RK.oscuraComandoKali(c);
    const comeArgv = RK.oscuraComandoKali(JSON.stringify(argv));
    const carta = SK.cartaDelRifiuto({ n: 1, comando: JSON.stringify(['sudo', ...argv]) });
    if (testo.includes(S) || comeArgv.includes(S) || (carta && JSON.stringify(carta).includes(S))) fughe.push(c);
  }
  assert.deepEqual(fughe, [], `fughe: ${fughe.length} su ${CASI.length}`);
});

test('K1 forme-di-segreto: niente falsi positivi negli altri comandi (-p porta, -w di grep, /p: senza xfreerdp)', () => {
  for (const c of ['ssh -p 2222 u@h', 'nc -lvnp 8080', 'nc -p 8080 h 80', 'grep -w root /etc/passwd', 'docker run -p 8080:80 img',
    'bash -c "echo ciao"', 'nmap -p 8080 h', 'nmap --script-args userdb=users.txt h', 'git clone git@github.com:o/r.git',
    'scp file u@h:/tmp/x', 'echo dom/u:valore@h', 'robocopy a b /p:3', 'python3 exploit.py u@h', 'msfconsole -x "set RHOSTS 10.0.0.1; run"',
    'ldapsearch -x -H ldap://h -b dc=a', 'snmpwalk -v2c h', 'evil-winrm -i h -u u', 'sshpass -e ssh h', 'mysql -h db shop']) {
    assert.equal(RK.oscuraComandoKali(c), c, c);
    assert.equal(FS.oscuraFormeDiSegreto(c), c, c);
  }
});

// ---------------------------------------------------------------- K2
function consoleKali() {
  const voci = []; const scritti = []; let onData = null;
  const spawnPtyFn = () => ({ write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  return { voci, scritti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
}

test('K2 terminale: la password battuta dopo un prompt «password:» non entra nel registro e la freccia su non la ripropone', () => {
  for (const prompt of ['[sudo] password for kali: ', 'Enter password: ', "u@h's password: ", '\x1b[1mPassword:\x1b[0m ', 'Enter passphrase for key \'/k\': ']) {
    const k = consoleKali();
    k.emetti('kali@kali:~$ ');
    k.scrivi('mysql -u root -p\r');
    k.emetti(`\r\n${prompt}`);
    for (const c of S) k.scrivi(c); // giro 6: battuta a tasti, senza eco (la riga incollata in un pezzo aspetta l'eco: giro6)
    k.scrivi('\r');
    assert.equal(k.voci.some((v) => String(v).includes(S)), false, `${JSON.stringify(prompt)}: ${JSON.stringify(k.voci)}`);
    assert.equal(k.voci.at(-1), FS.SEGRETO_OSCURATO, prompt);
    k.emetti('\r\nkali@kali:~$ ');
    const prima = k.scritti.length;
    k.scrivi('\x1b[A');
    assert.equal(k.scritti.slice(prima).join('').includes(S), false, 'la freccia su non ripropone la password');
    k.scrivi('\x15ls\r');
    assert.equal(k.voci.at(-1), 'ls', 'dopo un prompt normale la riga torna nel registro');
    // un comando che finisce con «password:» (l'eco della shell arriva mentre si batte) resta un comando nel registro
    k.emetti('\r\nkali@kali:~$ ');
    k.scrivi('echo pass'); k.emetti('echo pass'); k.scrivi('word:'); k.emetti('word:'); k.scrivi('\r');
    assert.equal(k.voci.at(-1), 'echo password:');
  }
});

// ---------------------------------------------------------------- K3
const K = chiaviDiProva(); const T0 = Date.now();
function ambito(bersagli) {
  const file = AF.firmaAmbito({ schema: AF.SCHEMA_AMBITO, id: randomUUID(), produzione: false, porte: [80, 443],
    finestra: { da: new Date(T0 - 1000).toISOString(), a: new Date(T0 + 86_400_000).toISOString() }, bersagli, prove: [] }, K.privata, K.keyId);
  return AF.verificaAmbitoFirmato({ testo: JSON.stringify(file), chiavePubblica: K.pubblica, ora: () => T0,
    risolviTxt: async () => { throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); }, scarica: async (u) => ({ status: 404, url: u, text: async () => '' }) });
}
const esito = (a, g) => { const b = PA.interpretaBersaglio(g); return b.errore ? `ERR:${b.errore}` : (a.controlla(b.ip ? { ip: b.ip } : { nome: b.nome }) ?? 'PASSA'); };

test('K3 ambito: un IP bloccato vince sempre sulla rete attaccabile che lo contiene, in ogni ordine e scritto ::ffff:', async () => {
  for (const ordine of [0, 1]) {
    const bs = [{ ip: '10.231.78.0/24', classe: 'attaccabile' }, { ip: '10.231.78.5', classe: 'bloccato' }];
    if (ordine) bs.reverse();
    const a = await ambito(bs);
    for (const g of ['10.231.78.5', '::ffff:10.231.78.5', '[::ffff:ae7:4e05]']) assert.match(esito(a, g), /^bersaglio-bloccato/u, `ordine ${ordine}: ${g}`);
    assert.equal(esito(a, '10.231.78.6'), 'PASSA', `ordine ${ordine}: il resto della rete resta attaccabile`);
  }
});

test('K3 ambito: lo stesso IP scritto in due forme si rifiuta come bersaglio-doppio (come i nomi)', async () => {
  await assert.rejects(ambito([{ ip: '10.231.78.7', classe: 'bloccato' }, { ip: '::ffff:10.231.78.7', classe: 'attaccabile' }]), /bersaglio-doppio/u);
  await assert.rejects(ambito([{ ip: '10.231.78.0/24', classe: 'bloccato' }, { ip: '10.231.78.0/24', classe: 'attaccabile' }]), /bersaglio-doppio/u);
});

// ---------------------------------------------------------------- K4, K5 (N8)
function chiamaPost(porta, via) {
  return new Promise((ok, ko) => {
    const rq = request({ host: '127.0.0.1', port: porta, method: 'POST', path: `/api/v1/cyber/kali/${via}`,
      headers: { origin: `http://127.0.0.1:${porta}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' } }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; }); rs.on('end', () => ok({ status: rs.statusCode, testo: b }));
    });
    rq.on('error', ko); rq.write('{}'); rq.end();
  });
}

test('K4 HTTP: a funzioni cyber spente «Ferma tutto» spegne comunque Kali; le altre rotte restano chiuse', async (t) => {
  let fermata = 0;
  const { s } = servizioVero(t, { acceso: false, alFermaTutto: async () => { fermata += 1; return { spenta: true }; } });
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, funzioniCyberAccese: () => false, servizioKali: s });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const r = await chiamaPost(porta, 'ferma');
  assert.equal(r.status, 200, r.testo);
  assert.equal(fermata, 1);
  const i = await chiamaPost(porta, 'installa');
  assert.notEqual(i.status, 200, i.testo);
  assert.match(i.testo, /KALI_CYBER_SPENTA/u);
});

test('K5/N8 servizio: l\'esito di casa.ferma() arriva a chi preme, anche quando Kali non si spegne', async (t) => {
  const { s } = servizioVero(t, { alFermaTutto: () => new Promise((ok) => setTimeout(() => ok({ spenta: false, motivo: 'wsl-non-risponde' }), 20)) });
  const r = await s.fermaTutto();
  assert.equal(r.fermate, 0);
  assert.deepEqual(r.kali, { spenta: false, motivo: 'wsl-non-risponde' });
  const { s: s2 } = servizioVero(t);
  assert.equal((await s2.fermaTutto()).kali, null, 'senza una casa che sa fermarsi lo dice (null)');
});

// ---------------------------------------------------------------- K7, K8
test('K7 servizio: le carte aperte non mostrano il segreto del comando', (t) => {
  const { s } = servizioVero(t);
  s.chiediConferma({ comando: `curl -u a:${S} https://h.it`, sito: 'h.it', titolo: 'x' });
  s.chiediConferma({ comando: JSON.stringify(['sshpass', '-p', S, 'ssh', 'u@h.it']), sito: 'h.it', titolo: 'y' });
  const carte = s.elencaCarte();
  assert.equal(carte.length, 2);
  assert.equal(JSON.stringify(carte).includes(S), false, JSON.stringify(carte));
});

test('K8 kali_run: il rifiuto di nmap non riporta il segreto delle script-args', () => {
  for (const argv of [['nmap', `--script-args=creds.global=u:${S}`, 'h.it'], ['nmap', `--script-args=mysql.password=${S}`, 'h.it']]) {
    let e = null;
    try { KR.controllaArgvKaliRun(argv, { target: 'h.it' }); } catch (err) { e = err; }
    assert.ok(e, 'rifiutato');
    assert.equal(`${e.message} ${JSON.stringify({ ...e })}`.includes(S), false, e.message);
  }
});

// ---------------------------------------------------------------- N2
class FiglioFinto extends EventEmitter {
  constructor(argomenti, risposte) {
    super(); this.stdout = new EventEmitter(); this.stderr = new EventEmitter(); this.stdin = { end() {}, write() {}, on() {} };
    const [testo, ms] = risposte(argomenti);
    setTimeout(() => { if (testo) this.stdout.emit('data', Buffer.from(testo)); this.emit('close', 0); }, ms);
  }
  kill() {}
}

test('N2 casa: «Ferma tutto» durante l\'import toglie la distro appena importata (wsl --unregister TALOS-Kali)', async (t) => {
  const corpo = 'immagine finta';
  const sha = createHash('sha256').update(corpo).digest('hex');
  const immagine = { ...CK.IMMAGINE_KALI, sha256: sha };
  const chiamate = [];
  let casa = null;
  casa = CK.creaCasaKali({ piattaforma: 'win32', immagine, env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: cartella(t) },
    lstatFn: async () => { throw Object.assign(new Error('no'), { code: 'ENOENT' }); },
    fetchFn: async (url) => new Response(url === immagine.urlSomme ? `${sha}  ${immagine.archivio}\n` : corpo),
    spawnFn: (exe, argomenti) => {
      chiamate.push(argomenti.join(' '));
      if (argomenti[0] === '--import') void casa.ferma();
      return new FiglioFinto(argomenti, (a) => (a[0] === '-l' ? ['  NAME STATE VERSION\n* Ubuntu Running 2\n', 5] : ['', 5]));
    } });
  await assert.rejects(casa.installa({ funzioniCyberAccese: true }), /Stop everything/u);
  assert.ok(chiamate.some((c) => c.startsWith('--import')), JSON.stringify(chiamate));
  assert.ok(chiamate.includes(`--unregister ${CK.NOME_DISTRO_KALI}`), JSON.stringify(chiamate));
  assert.equal(chiamate.some((c) => c.startsWith('-d ')), false, 'niente configurazione dopo il ferma');
});
