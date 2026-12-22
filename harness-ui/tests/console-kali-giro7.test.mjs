/*
 * TALOS Cyber B5-UI giro 7 (16/12/2026): le cure della verifica avversaria del giro 6 (C:/T/cu-sb/verifica-kali-6/VERIFICA.md).
 *   K2 una riga si nasconde SOLO se dopo l'ultimo Invio l'uscita ha mostrato un prompt di segreto (o il comando era `read -s`);
 *      l'eco spento da solo non basta mai; col prompt si nasconde anche con l'eco (nc con l'eco locale); al massimo 3 righe nascoste
 *      di fila, dalla quarta in chiaro col segno «inviata:possibile-abuso». L'eco si confronta come testo contiguo, ultimo carattere
 *      compreso.
 *   K3 un nome che risolve in un IP del laboratorio fuori ambito si rifiuta come lo stesso IP scritto a mano (ip-fuori-ambito).
 *   K1 gpg --passphrase, 7z -p, zip -P, unzip -P, echo P | sudo -S.
 *   Mutanti vivi del giro 6: E7 (uscita vecchia contata come eco), E8 (bloccato con motivo), E9 (eco al primo carattere).
 *   E2, E4, E11 toccavano l'attesa dell'eco, che il giro 7 toglie: al loro posto le prove dell'eco lenta (600 e 1500 ms).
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
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- K2
function consoleKali() {
  const voci = []; const esiti = []; const scritti = []; let onData = null;
  const spawnPtyFn = () => ({ write: (d) => scritti.push(d), resize() {}, kill() {}, onData: (f) => { onData = f; }, onExit() {} });
  const reg = creaRegistroTerminali({ spawnPtyFn, funzioniCyberAcceseFn: () => true, ambitoKaliFn: () => null,
    sceltaShellKaliFn: CON.sceltaShellKali, registroKali: { registra: (d) => { voci.push(d.comando); esiti.push(d.esito); return d; } } });
  reg.apri({ id: 'k', cartella: tmpdir(), tipo: 'kali' });
  const k = { voci, esiti, scritti, emetti: (d) => onData(d), scrivi: (s) => reg.scrivi('k', s) };
  k.batti = (testo, eco) => { for (const c of testo) { k.scrivi(c); if (eco) k.emetti(c); } k.scrivi('\r'); k.emetti('\r\n'); };
  return k;
}

test('K2 giro 7: stty -echo e un programma muto non nascondono niente (senza prompt di segreto i comandi restano in chiaro)', () => {
  const k = consoleKali();
  k.emetti('kali@kali:~$ '); k.batti('stty -echo', true);
  for (const c of ['nmap -sV 10.0.0.9', 'id', 'cat /etc/shadow']) { k.emetti('kali@kali:~$ '); k.batti(c, false); }
  assert.deepEqual(k.voci, ['stty -echo', 'nmap -sV 10.0.0.9', 'id', 'cat /etc/shadow']);
  assert.deepEqual(k.esiti, ['inviata', 'inviata', 'inviata', 'inviata']);
  const m = consoleKali(); // un programma che spegne l'eco senza chiedere niente
  m.emetti('$ '); m.batti('./muto', true);
  for (const c of ['uno', 'due', 'tre', 'quattro']) { m.emetti('> '); m.batti(c, false); }
  assert.deepEqual(m.voci, ['./muto', 'uno', 'due', 'tre', 'quattro']);
});

test('K2 giro 7: PS1 finto + stty -echo: 3 righe nascoste, poi nascoste col segno possibile-abuso (giro 8); un prompt vero azzera', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti("PS1='Password: '", true);
  for (const c of ['stty -echo', 'a1', 'b2', 'c3', 'd4']) { k.emetti('Password: '); k.batti(c, false); }
  assert.deepEqual(k.voci, ["PS1='Password: '", R, R, R, R, R], 'giro 8: dopo il tetto la riga si nasconde col segno, mai in chiaro');
  assert.deepEqual(k.esiti.slice(-2), ['inviata:possibile-abuso', 'inviata:possibile-abuso']);
  k.emetti('$ '); k.batti('id', true);
  assert.equal(k.esiti.at(-1), 'inviata');
  k.emetti('[sudo] password for kali: '); k.batti(S, false);
  assert.equal(k.voci.at(-1), R, 'dopo una riga normale il conto riparte');
  // un incollato di piu righe: il prompt conta per UNA riga sola
  const j = consoleKali();
  j.emetti('Password: '); j.scrivi('p1\rnmap x\rid\r');
  assert.deepEqual(j.voci, [R, 'nmap x', 'id']);
});

test('K2 giro 7: l\'uscita di fondo che imita l\'eco non fa fuggire il segreto (sudo id con S, kali, 1234)', () => {
  for (const segreto of [S, 'kali', '1234']) {
    const k = consoleKali();
    k.emetti('$ '); k.batti('sudo id', true); k.emetti('[sudo] password for kali: ');
    for (const c of segreto) k.scrivi(c);
    k.emetti(`\r\n[job] ${segreto}\r\n`); // un processo di fondo stampa proprio quei caratteri
    k.scrivi('\r');
    assert.deepEqual(k.voci, ['sudo id', R], segreto);
  }
});

test('K2 giro 7: nc -lvnp con «Enter password:» e l\'eco locale si nasconde (segno segreto-con-eco)', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('nc -lvnp 4444', true);
  k.emetti('listening on [any] 4444 ...\r\nconnect to [10.0.0.5] from (UNKNOWN) [10.0.0.9] 51234\r\nEnter password: ');
  k.batti(S, true);
  assert.deepEqual(k.voci, ['nc -lvnp 4444', R]);
  assert.equal(k.esiti.at(-1), 'inviata:segreto-con-eco');
  // anche in italiano e col PIN
  for (const p of ['Inserisci la password: ', 'PIN: ', 'Enter passphrase for key \'/root/.ssh/id_ed25519\': ']) {
    const j = consoleKali(); j.emetti(p); j.batti(S, true); assert.deepEqual(j.voci, [R], p);
  }
});

test('K2 giro 7: l\'eco lenta (600 e 1500 ms) senza prompt di segreto non nasconde niente e non ferma l\'Invio (al posto di E2, E4, E11)', async () => {
  for (const ms of [600, 1500]) {
    const k = consoleKali();
    k.emetti('kali@kali:~$ ');
    for (const c of 'nmap -sV 10.0.0.9') k.scrivi(c);
    k.scrivi('\r');
    assert.equal(k.scritti.join('').endsWith('\r'), true, 'l\'Invio parte subito');
    k.scrivi('id\r');
    await pausa(ms); k.emetti('nmap -sV 10.0.0.9\r\nid\r\n');
    assert.deepEqual(k.voci, ['nmap -sV 10.0.0.9', 'id'], `${ms} ms`);
    assert.deepEqual(k.esiti, ['inviata', 'inviata']);
  }
});

test('K2 giro 7: sudo, ssh e read -s restano nascosti (read -s anche senza prompt)', () => {
  const casi = [['sudo -l', '[sudo] password for kali: '], ['ssh root@10.0.0.9', "root@10.0.0.9's password: "],
    ["read -sp 'Chiave: ' K", 'Chiave: '], ['read -s X', ''], ['IFS= read -rs P', '']];
  for (const [cmd, prompt] of casi) {
    const k = consoleKali();
    k.emetti('$ '); k.batti(cmd, true); if (prompt) k.emetti(prompt);
    k.batti(S, false);
    assert.deepEqual(k.voci, [cmd, R], cmd);
  }
  // read -p senza -s e un prompt qualunque: in chiaro
  const k = consoleKali(); k.emetti('$ '); k.batti("read -p 'Nome: ' N", true); k.emetti('Nome: '); k.batti('kali', true);
  assert.deepEqual(k.voci, ["read -p 'Nome: ' N", 'kali']);
});

test('K2 giro 7 (E9): ecoTornato confronta testo contiguo, ultimo carattere compreso; ANSI e Backspace si applicano', () => {
  assert.equal(RIGA.ecoTornato('abc', 'abc'), true);
  assert.equal(RIGA.ecoTornato('ab', 'abc'), false, 'manca l\'ultimo carattere');
  assert.equal(RIGA.ecoTornato('Zq', S), false, 'il primo carattere non basta');
  assert.equal(RIGA.ecoTornato('a1b2c', 'abc'), false, 'una sottosequenza sparsa non e eco');
  assert.equal(RIGA.ecoTornato('\x1b[1ma\x1b[0mbc', 'abc'), true);
  assert.equal(RIGA.ecoTornato('abx\bc', 'abc'), true);
  assert.equal(RIGA.chiedeInputNascosto('Enter password: '), true);
  assert.equal(RIGA.chiedeInputNascosto('kali@kali:~$ '), false);
  assert.equal(RIGA.chiedeInputNascosto(`Password: ${S}`, S), true, 'l\'eco della riga si toglie dalla fine');
  assert.equal(RIGA.chiedeInputNascosto('$ echo password:', 'echo password:'), false, 'un comando che finisce con password: resta un comando');
  assert.equal(RIGA.leggeSegretoSenzaPrompt('read -s X'), true);
  assert.equal(RIGA.leggeSegretoSenzaPrompt('read -r X'), false);
  assert.equal(RIGA.NASCOSTE_DI_FILA_MASSIME, 3);
});

test('K2 giro 7 (E7): l\'uscita stampata prima del primo tasto non conta come eco', () => {
  const k = consoleKali();
  k.emetti('$ '); k.batti('sudo cat note', true);
  k.emetti(`${S}\r\n[sudo] password for kali: `);
  k.batti(S, false);
  assert.deepEqual(k.voci, ['sudo cat note', R]);
  assert.equal(k.esiti.at(-1), 'inviata', 'nessuna eco: il segno con-eco viene solo da uscita arrivata dopo il primo tasto');
});

test('K2 giro 7: una riga di un job dopo il prompt non cancella il prompt; Ctrl-C lo chiude', () => {
  const k = consoleKali();
  k.emetti('[sudo] password for kali: '); k.emetti('\r\n[1]+  Done   sleep 1\r\n');
  k.batti(S, false);
  assert.deepEqual(k.voci, [R]);
  const c = consoleKali();
  c.emetti('$ '); c.batti('sudo id', true); c.emetti('[sudo] password for kali: ');
  c.scrivi('\x03'); c.emetti('^C\r\nkali@kali:~$ ');
  c.batti('nmap -sV 10.0.0.9', true);
  assert.deepEqual(c.voci, ['sudo id', 'nmap -sV 10.0.0.9']);
  const d = consoleKali(); // Ctrl-C senza «^C» stampato: il prompt vecchio non conta piu
  d.emetti('$ '); d.batti('sudo id', true); d.emetti('[sudo] password for kali: ');
  d.scrivi('\x03'); d.emetti('\r\nkali@kali:~$ ');
  d.batti('nmap -sV 10.0.0.9', true);
  assert.deepEqual(d.voci, ['sudo id', 'nmap -sV 10.0.0.9']);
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
const H = 'ok.example.com';

test('K3-c proxy: un nome che risolve in un IP del laboratorio fuori ambito si rifiuta come l\'IP scritto a mano', async () => {
  const a = await ambitoProvato([{ ip: '10.231.78.0/28', classe: 'attaccabile' }, { host: H, classe: 'attaccabile' }], [H]);
  const mano = await PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => [], ora: () => T0 }).decidi({ host: '10.231.78.200', porta: 443 });
  for (const ris of [['10.231.78.200'], ['::ffff:10.231.78.200'], ['8.8.8.8', '10.231.78.200']]) {
    const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ris, ora: () => T0 });
    const r = await p.decidi({ host: H, porta: 443 });
    assert.equal(r.ok, false, ris.join(','));
    assert.equal(r.motivo, mano.motivo, `${ris}: lo stesso motivo dell'IP scritto a mano`);
    p.ferma?.();
  }
  const dentro = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ['10.231.78.3'], ora: () => T0 });
  const ok = await dentro.decidi({ host: H, porta: 443 });
  assert.equal(ok.ok, true, String(ok.motivo));
});

test('K3 (E8): un nome che risolve in un IP bloccato con un motivo (prova-assente) si rifiuta', async () => {
  const a = await ambitoProvato([{ ip: '203.0.113.50', classe: 'attaccabile' }, { host: H, classe: 'attaccabile' }], [H]);
  const p = PA.creaProxyAmbito({ ambito: a, ipDelPc: [], risolvi: async () => ['203.0.113.50'], ora: () => T0 });
  const r = await p.decidi({ host: H, porta: 443 });
  assert.equal(r.ok, false);
  assert.equal(r.motivo, 'bersaglio-bloccato:prova-assente');
});

// ---------------------------------------------------------------- K1
const CASI = [
  `gpg --batch --passphrase ${S} -d f.gpg`, `gpg --passphrase=${S} -c f`, `gpg2 --passphrase ${S} -d f.gpg`,
  `7z x -p${S} a.7z`, `7z a -p${S} -mhe=on b.7z f`, `zip -P ${S} out.zip f`, `zip --password ${S} out.zip f`, `unzip -P ${S} a.zip`, `unzip -P${S} a.zip`, `zip -P${S} out.zip f`,
  `echo ${S} | sudo -S id`, `echo '${S}' | sudo -S -u root id`, `printf '${S}\\n' | sudo -S id`,
];
const dividi = (c) => c.match(/(?:'[^']*'|"[^"]*"|[^\s'"]+)+/gu).map((x) => x.replace(/'([^']*)'|"([^"]*)"/gu, '$1$2'));

test('K1 giro 7: gpg --passphrase, 7z -p, zip -P, unzip -P, echo P | sudo -S (testo e argv)', () => {
  for (const c of CASI) {
    const t = RK.oscuraComandoKali(c);
    assert.equal(t.includes(S), false, `testo: ${c} -> ${t}`);
    if (!c.includes('|')) {
      const v = RK.oscuraComandoKali(JSON.stringify(dividi(c)));
      assert.equal(v.includes(S), false, `argv: ${c} -> ${v}`);
    }
  }
});

test('K1 giro 7: niente falsi positivi (7z x a.7z, 7z l, zip -r, unzip -l, gpg --passphrase-fd 0, echo hi | sudo tee)', () => {
  for (const c of ['7z x a.7z -oout', '7z l a.7z', 'zip -r out.zip dir', 'unzip -l a.zip', 'gpg --passphrase-fd 0 -d f.gpg',
    'gpg --list-keys', 'echo hi | sudo tee f', 'echo ciao | sudo -u kali cat']) {
    assert.equal(RK.oscuraComandoKali(c), c, c);
    assert.equal(FS.oscuraFormeDiSegreto(c), c, c);
  }
});
