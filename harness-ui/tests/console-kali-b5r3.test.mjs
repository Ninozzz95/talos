/*
 * TALOS Cyber B5, giro 3 (16/12/2026): le cure del verificatore (verifica-b5r2, GIALLO).
 *   R3-01 file delle chiavi vuoto o a byte nulli: rifiuto 503 col motivo, MAI una chiave nuova sopra (un azzeramento da crash non deve far
 *         sembrare il registro manomesso).
 *   R3-02 chiavi parziali o non valide: 503 col motivo, non 500, e il file resta com'è.
 *   R3-03 due avvii insieme: la stessa coppia per tutti (file creato in modo esclusivo, poi riletto).
 *   R3-04 permessi: su Windows il file delle chiavi vale solo per l'utente corrente (icacls), anche per il file del lanciatore.
 *   R3-05 (mutante K9) l'interruttore si scrive con temporaneo + rename, mai sopra il file.
 *   R3-06 (mutanti H2, H3) la rotta rifiuta da sola campi in più e `acceso` non booleano: `scrivi` non viene nemmeno chiamata.
 */
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(RADICE, p)).href);
const kds = await carica('src/kali-del-server.mjs');
const hrk = await carica('src/harness-receipt-keypair.mjs');
const { createHttpApp } = await carica('src/http-app.mjs');

async function appDiProva(t, opzioni) {
  const TOKEN = 'g'.repeat(43);
  const app = createHttpApp({ token: TOKEN, staticHandler: async () => null, ...opzioni });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const base = `http://127.0.0.1:${porta}`;
  const chiama = (metodo, via, { headers = {}, corpo = null } = {}) => new Promise((ok, ko) => {
    const r = request({ host: '127.0.0.1', port: porta, method: metodo, path: via, headers }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (x) => { b += x; });
      rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} ok({ status: rs.statusCode, json: j, testo: b }); });
    });
    r.on('error', ko); if (corpo !== null) r.write(typeof corpo === 'string' ? corpo : JSON.stringify(corpo)); r.end();
  });
  const ingresso = await new Promise((ok, ko) => {
    const r = request({ host: '127.0.0.1', port: porta, method: 'GET', path: `/?token=${TOKEN}` }, (rs) => { rs.resume(); rs.on('end', () => ok(rs.headers)); });
    r.on('error', ko); r.end();
  });
  const conCookie = { Cookie: String(ingresso['set-cookie'] ?? '').split(';')[0] };
  const gesto = { ...conCookie, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };
  return { chiama, conCookie, gesto };
}

function datiConChiavi(prefisso, contenuto) {
  const dati = cartellaDiProva(prefisso);
  mkdirSync(join(dati, '.cyber'), { recursive: true });
  const file = join(dati, '.cyber', 'chiavi-ricevute.env');
  writeFileSync(file, contenuto);
  return { dati, file };
}

async function registroDalServer(t, dati) {
  const kaliConfig = kds.kaliConfigDelServer({ cartellaDati: dati });
  const { chiama, conCookie } = await appDiProva(t, { funzioniCyberAccese: () => true, kaliConfig });
  return { registro: await chiama('GET', '/api/v1/cyber/kali/registro', { headers: conCookie }), kaliConfig, chiama, conCookie };
}

test('R3-01 — file delle chiavi vuoto o a byte nulli: 503 «chiavi-vuote», nessuna chiave nuova, il file non cambia', async (t) => {
  for (const [nome, contenuto] of [['vuoto', Buffer.alloc(0)], ['byte nulli', Buffer.alloc(512)], ['spazi', Buffer.from(' \r\n\0\n')]]) {
    const { dati, file } = datiConChiavi('talos-kali-r3-vuote-', contenuto);
    const { registro, kaliConfig, chiama, conCookie } = await registroDalServer(t, dati);
    assert.equal(registro.status, 503, `${nome}: ${registro.testo}`);
    assert.equal(registro.json.error.code, 'KALI_CHIAVI_ROTTE', nome);
    assert.equal(registro.json.error.reason, 'chiavi-vuote', nome);
    assert.equal(kaliConfig.chiavi.keyId, undefined, `${nome}: nessuna chiave in memoria`);
    assert.equal(kaliConfig.chiavi.problema(), 'chiavi-vuote');
    assert.deepEqual(readFileSync(file), contenuto, `${nome}: il file resta com'era, mai sovrascritto`);
    assert.deepEqual(readdirSync(join(dati, '.cyber')).filter((n) => n.includes('.tmp-')), [], `${nome}: nessun temporaneo rimasto`);
    const stato = await chiama('GET', '/api/v1/cyber/kali/stato', { headers: conCookie });
    assert.equal(stato.status, 200, stato.testo);
    assert.equal(stato.json.data.chiavi, 'chiavi-vuote', `${nome}: lo stato dice il perché`);
  }
});

test('R3-02 — chiavi parziali o non valide: 503 col motivo (non 500), file intatto', async (t) => {
  const k = hrk.generateHarnessReceiptKeypair();
  for (const [nome, testo, motivo] of [
    ['solo l\'id', `TALOS_HARNESS_RECEIPT_KEY_ID=${k.keyId}\n`, 'chiavi-parziali'],
    ['senza pubblica', `TALOS_HARNESS_RECEIPT_KEY_ID=${k.keyId}\nTALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64=${k.privateKeyBase64}\n`, 'chiavi-parziali'],
    ['pubblica sbagliata', `TALOS_HARNESS_RECEIPT_KEY_ID=${k.keyId}\nTALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64=${k.privateKeyBase64}\nTALOS_HARNESS_RECEIPT_PUBLIC_KEY_B64=${hrk.generateHarnessReceiptKeypair().publicKeyBase64}\n`, 'chiavi-non-valide'],
    ['altro testo', 'QUALCOSA=1\n', 'chiavi-non-valide'],
  ]) {
    const { dati, file } = datiConChiavi('talos-kali-r3-parz-', testo);
    const { registro } = await registroDalServer(t, dati);
    assert.equal(registro.status, 503, `${nome}: ${registro.testo}`);
    assert.equal(registro.json.error.code, 'KALI_CHIAVI_ROTTE', nome);
    assert.equal(registro.json.error.reason, motivo, nome);
    assert.equal(readFileSync(file, 'utf8'), testo, `${nome}: il file non viene riscritto`);
  }
});

test('R3-03 — due avvii insieme: tutti con la stessa coppia, quella del file', async () => {
  const modulo = pathToFileURL(join(RADICE, 'src/kali-del-server.mjs')).href;
  for (let giro = 0; giro < 3; giro += 1) {
    const dati = cartellaDiProva('talos-kali-r3-corsa-');
    const via = join(dati, 'via');
    const codice = `const k = await import(${JSON.stringify(modulo)}); const fs = await import('node:fs');
      while (!fs.existsSync(${JSON.stringify(via)})) {}
      const c = k.kaliConfigDelServer({ cartellaDati: ${JSON.stringify(dati)} }).chiavi; process.stdout.write(String(c.keyId));`;
    const figli = Array.from({ length: 6 }, () => new Promise((ok) => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', codice], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('close', () => ok({ out, err }));
    }));
    await new Promise((r) => setTimeout(r, 700));
    writeFileSync(via, '1');
    const esiti = await Promise.all(figli);
    const nelFile = /TALOS_HARNESS_RECEIPT_KEY_ID=(\S+)/u.exec(readFileSync(join(dati, '.cyber', 'chiavi-ricevute.env'), 'utf8'))?.[1];
    assert.ok(nelFile, 'il file ha la coppia');
    for (const e of esiti) assert.equal(e.out, nelFile, `giro ${giro}: ogni processo usa la chiave del file (${e.err.slice(0, 200)})`);
    assert.deepEqual(readdirSync(join(dati, '.cyber')).filter((n) => n.includes('.tmp-')), [], 'nessun temporaneo rimasto');
  }
});

test('R3-04 — permessi: l\'ACL si stringe sul temporaneo VUOTO prima della chiave; su Windows solo l\'utente corrente', async () => {
  const visti = [];
  const proteggi = (p) => { visti.push(readFileSync(p, 'utf8')); return true; };
  const dati = cartellaDiProva('talos-kali-r3-acl-');
  const file = join(dati, 'chiavi.env');
  const sync = hrk.chiaviRicevuteDelServerSync(file, { proteggi });
  assert.equal(sync.created, true);
  assert.deepEqual(visti, [''], 'la protezione arriva quando il file è ancora vuoto');
  const file2 = join(dati, 'lanciatore.env');
  const lanc = await hrk.ensureHarnessReceiptKeypairEnvFile(file2, { proteggi });
  assert.equal(lanc.created, true);
  assert.deepEqual(visti, ['', ''], 'anche il file del lanciatore');
  if (process.platform !== 'win32') return;
  const dati2 = cartellaDiProva('talos-kali-r3-acl-vero-');
  const cfg = kds.kaliConfigDelServer({ cartellaDati: dati2 });
  assert.match(cfg.chiavi.keyId, /^talos-harness-receipt-/u);
  const vero = join(dati2, '.cyber', 'chiavi-ricevute.env');
  const reale = await hrk.ensureHarnessReceiptKeypairEnvFile(join(dati2, 'lanciatore.env'));
  assert.equal(reale.created, true);
  for (const f of [vero, join(dati2, 'lanciatore.env')]) {
    /* 22/12/2026: stesso metro di CK-04 (chiave-motore-fuori-dalla-riga). In una cartella che non offre niente da ereditare (la TEMP di un
       amministratore su un runner) il file nasce con le voci del token: SYSTEM e Administrators restano, ESPLICITE; leggono comunque ogni
       file. Qualunque altro nome è una perdita. Si legge la forma SDDL: l'elenco di icacls cambia con la lingua di Windows. */
    const uscita = join(cartellaDiProva('talos-kali-r3-sddl-'), 'acl.txt');
    const sistema = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32'); // per esteso: nel PATH può esserci il whoami di Git
    execFileSync(join(sistema, 'icacls.exe'), [f, '/save', uscita], { windowsHide: true });
    const sddl = readFileSync(uscita).toString('utf16le').replace(/^\uFEFF/u, '').split(/\r?\n/u).filter(Boolean)[1] ?? '';
    const dacl = /^D:([A-Z]*)((?:\([^()]*\))+)$/u.exec(sddl);
    assert.ok(dacl, `una DACL in SDDL: ${sddl}`);
    const voci = [...dacl[2].matchAll(/\(([^()]*)\)/gu)].map((m) => { const [tipo, eredita, diritti, , , chi] = m[1].split(';'); return { tipo, eredita, diritti, chi }; });
    const sid = /"(S-1-5-[\d-]+)"\s*$/u.exec(execFileSync(join(sistema, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }))?.[1];
    assert.ok(sid, 'il SID di questo utente');
    const mio = (s) => s === sid || (/-500$/u.test(sid) && s === 'LA');
    assert.match(dacl[1], /P/u, `eredità tagliata: ${sddl}`);
    assert.equal(voci.some((v) => /ID/u.test(v.eredita)), false, `niente eredità: ${sddl}`);
    assert.ok(voci.some((v) => v.tipo === 'A' && v.eredita === '' && v.diritti === 'FA' && mio(v.chi)), `questo utente, pieno controllo: ${sddl}`);
    const ammessi = new Set(['SY', 'S-1-5-18', 'BA', 'S-1-5-32-544']);
    assert.deepEqual(voci.filter((v) => !mio(v.chi) && !ammessi.has(v.chi)), [], `solo questo utente, SYSTEM e Administrators: ${sddl}`);
  }
});

test('R3-05 — (mutante K9) l\'interruttore si scrive con un temporaneo e un rename: nodo nuovo, nessun avanzo', () => {
  const dati = cartellaDiProva('talos-kali-r3-atom-');
  const file = join(dati, '.cyber-impostazione.json');
  writeFileSync(file, '{"acceso":false}');
  const prima = lstatSync(file, { bigint: true }).ino;
  const imp = kds.impostazioneCyber(file);
  assert.deepEqual(imp.scrivi({ acceso: true }), { acceso: true });
  assert.notEqual(lstatSync(file, { bigint: true }).ino, prima, 'il file è un nodo nuovo (rename), non riscritto sul posto');
  assert.deepEqual(readdirSync(dati).filter((n) => n.includes('.tmp-')), []);
  assert.throws(() => imp.scrivi({ acceso: 'true' }), { code: 'QUERY_INVALID' });
});

test('R3-06 — (mutanti H2, H3) la rotta rifiuta campi in più e acceso non booleano prima di chiamare scrivi', async (t) => {
  const chiamate = [];
  const impostazioneCyber = { leggi: () => ({ acceso: false }), scrivi: (x) => { chiamate.push(x); return { acceso: x.acceso === true }; } };
  const { chiama, gesto } = await appDiProva(t, { funzioniCyberAccese: () => false, impostazioneCyber });
  for (const corpo of [{ acceso: true, altro: 1 }, { acceso: false, __proto__x: 1 }, { acceso: 'true' }, { acceso: 1 }, { acceso: null }, {}]) {
    const r = await chiama('POST', '/api/v1/cyber/settings', { headers: gesto, corpo });
    assert.equal(r.status, 400, `${JSON.stringify(corpo)}: ${r.testo}`);
  }
  assert.deepEqual(chiamate, [], 'scrivi non è mai stata chiamata');
  const buona = await chiama('POST', '/api/v1/cyber/settings', { headers: gesto, corpo: { acceso: true } });
  assert.equal(buona.status, 200, buona.testo);
  assert.deepEqual(chiamate, [{ acceso: true }]);
});
