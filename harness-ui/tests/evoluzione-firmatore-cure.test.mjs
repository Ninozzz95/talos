/*
 * EV firmatore, cure del giudice (16/12 16:12) sulla verifica avversaria di 8cf292651:
 *  C1 chiavi SPKI controllate sui byte PRIMA di createPublicKey (il punto all'infinito faceva cadere node con 134);
 *  C2 la custodia «tpm» vale solo se la chiave sta nel registro locale delle chiavi create nel TPM da questo PC;
 *  C3 un solo PowerShell che resta vivo (righe JSON su stdin/stdout), asincrono, con tempo massimo, riavvio e chiusura;
 *  C4 il ripiego software solo per l'assenza VERA del TPM (per codice d'errore); il resto: 2 nuovi tentativi, poi errore visibile;
 *  C5 S bassa (normalizzata in firma, S alta rifiutata), nome del .ps1 sensibile alle maiuscole e senza a capo, mutanti V1 V2 V6 V15 V16.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as FIRME from '../src/evoluzione/firme.mjs';
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const BYTE = Buffer.from('impronta', 'utf8');
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const FIRME_URL = new URL('../src/evoluzione/firme.mjs', import.meta.url).href;
const AIUTANTE_PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const PREFISSO_P256 = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
const PREFISSO_ED = Buffer.from('302a300506032b6570032100', 'hex');
const dispositivo = (b) => `dispositivo:${Buffer.from(b).toString('base64')}`;
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure-'));

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}

/** Un TPM finto ASINCRONO come l'aiutante vero; `errori` = coda di risposte d'errore da dare prima di rispondere bene. */
function tpmFinto({ errori = [] } = {}) {
  const chiavi = new Map();
  const chiamate = [];
  const coda = [...errori];
  const esegui = async (azione, { nome, ingresso } = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${ingresso}`).toString('base64') };
    if (azione === 'svela') return { ok: true, valore: Buffer.from(ingresso, 'base64').toString().slice(6) };
    if (coda.length) return coda.shift();
    if (azione === 'crea') {
      if (!chiavi.has(nome)) chiavi.set(nome, generateKeyPairSync('ec', { namedCurve: 'P-256' }));
      return { ok: true, creata: true, pubblica: blobDi(chiavi.get(nome).publicKey) };
    }
    if (azione === 'firma') return { ok: true, valore: sign('sha256', Buffer.from(ingresso, 'base64'), { key: chiavi.get(nome).privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') };
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate, chiavi };
}

// ---------------------------------------------------------------- C1
test('C1-a: la chiave col punto all infinito non fa cadere node: il processo esce con 0 e dice «firma-non-valida»', () => {
  const k = 'dispositivo:MBkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDAgAA';
  const codice = `const F=await import(${JSON.stringify(FIRME_URL)});const k=${JSON.stringify(k)};`
    + `process.stdout.write(F.verificaFirmaDiByte(Buffer.from('x'),{alg:'ES256',chiave:k,valore:Buffer.alloc(64,1).toString('base64')},{chiaviConosciute:[k]}));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, `uscita ${r.status}: ${r.stderr}`);
  assert.equal(r.stdout, 'firma-non-valida');
});

test('C1-b: SPKI P-256 ed Ed25519 controllati sui byte: forma, lunghezza, coordinate < p, punto sulla curva, base64 canonico', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  assert.equal(FIRME.algoritmoDiSpki(spki), 'ES256');
  const x = BigInt(`0x${spki.subarray(27, 59).toString('hex')}`);
  const conY = (y) => Buffer.concat([spki.subarray(0, 59), Buffer.from(y.toString(16).padStart(64, '0'), 'hex')]);
  const y = BigInt(`0x${spki.subarray(59).toString('hex')}`);
  const cattive = {
    'coda spazzatura': Buffer.concat([spki, Buffer.from([0])]),
    'punto compresso': Buffer.concat([Buffer.from('3039301306072a8648ce3d020106082a8648ce3d030107032200', 'hex'), Buffer.from([0x02 | Number(y & 1n)]), spki.subarray(27, 59)]),
    'prefisso 0x05': Buffer.concat([PREFISSO_P256, Buffer.from([0x05]), spki.subarray(27)]),
    'fuori curva': conY((y + 1n) % P),
    'y + p (>= p)': y + P < 2n ** 256n ? conY(y + P) : conY(P),
    'x = p': Buffer.concat([PREFISSO_P256, Buffer.from([4]), Buffer.from(P.toString(16), 'hex'), spki.subarray(59)]),
    'infinito': Buffer.from('MBkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDAgAA', 'base64'),
    'ed25519 lungo': Buffer.concat([PREFISSO_ED, Buffer.alloc(33, 1)]),
    'ed25519 prefisso storto': Buffer.concat([Buffer.from('302a300506032b6571032100', 'hex'), Buffer.alloc(32, 1)]),
  };
  assert.ok(x < P);
  for (const [nome, b] of Object.entries(cattive)) assert.equal(FIRME.algoritmoDiSpki(b), null, nome);
  const ed = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' });
  assert.equal(FIRME.algoritmoDiSpki(ed), 'Ed25519');
  // la verifica non accetta un testo non canonico della stessa chiave (R6): `!!` in coda
  const chiave = dispositivo(spki);
  const firma = FIRME.firmaDiByte(BYTE, { chiave, firma: (b) => sign('sha256', b, { key: privateKey, dsaEncoding: 'ieee-p1363' }) });
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui');
  const storta = `${chiave}!!`;
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, { ...firma, chiave: storta }, { chiaviDiQuestoPC: [storta] }), 'firma-non-valida');
});

// ---------------------------------------------------------------- C2
test('C2: «trovata nel TPM di questo PC» solo per una chiave del registro locale; altrimenti «dichiarata»', async () => {
  const dati = cartella();
  const finto = tpmFinto();
  const f = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-c2', esegui: finto.esegui, cartellaDati: dati });
  const registro = FIRMATORE.leggiChiaviTpmDiQuestoPC(dati);
  assert.deepEqual(registro, [f.chiave], 'il firmatore scrive la chiave creata nel TPM');
  const firma = await FIRME.firmaDiByteAsincrona(BYTE, f);
  const esito = FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [f.chiave] });
  // giro 9: «trovata» dalla prova del TPM di questo avvio (il registro su file non basta più)
  const vera = FIRME.descriviCustodia(firma, { esito, chiaviTpmProvate: FIRMATORE.chiaviTpmProvateInQuestoAvvio() });
  assert.equal(vera.livello, 'tpm-trovata');
  assert.match(vera.testo.en, /found in this PC's TPM/u);
  assert.match(vera.testo.it, /trovata nel TPM di questo PC/u);
  // una chiave software che si dichiara «tpm», firmata bene, conosciuta da questo PC: resta «dichiarata»
  const sw = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const bugiarda = { chiave: FIRME.chiaveDelDispositivo(sw.publicKey), custodia: 'tpm', firma: (b) => sign('sha256', b, { key: sw.privateKey, dsaEncoding: 'ieee-p1363' }) };
  const fb = FIRME.firmaDiByte(BYTE, bugiarda);
  const eb = FIRME.verificaFirmaDiByte(BYTE, fb, { chiaviDiQuestoPC: [bugiarda.chiave] });
  assert.equal(eb, 'firmata-qui');
  const d = FIRME.descriviCustodia(fb, { esito: eb, chiaviTpmProvate: FIRMATORE.chiaviTpmProvateInQuestoAvvio() });
  assert.equal(d.livello, 'dichiarata');
  assert.match(d.testo.en, /declared/iu);
  assert.match(d.testo.it, /dichiarata/iu);
  // una «tpm» dichiarata da una chiave sconosciuta: mai verificata
  const ignota = FIRME.verificaFirmaDiByte(BYTE, fb, {});
  assert.equal(FIRME.descriviCustodia(fb, { esito: ignota, chiaviTpmProvate: [] }).livello, 'dichiarata');
  // una firma non valida su una chiave del registro non diventa mai «verificata»
  assert.equal(FIRME.descriviCustodia(firma, { esito: 'firma-non-valida', chiaviTpmProvate: [f.chiave] }).livello, 'dichiarata');
  // il ripiego software NON scrive nel registro delle chiavi TPM
  const dati2 = cartella();
  await FIRMATORE.creaFirmatoreSoftware({ cartellaDati: dati2, esegui: finto.esegui });
  assert.deepEqual(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati2), []);
});

// ---------------------------------------------------------------- C3
const AIUTANTE_FINTO = `
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const riga = buf.slice(0, i); buf = buf.slice(i + 1); rispondi(JSON.parse(riga)); } });
function rispondi(q) {
  if (q.azione === 'dormi') return;
  if (q.azione === 'muori') process.exit(3);
  setTimeout(() => process.stdout.write(JSON.stringify({ id: q.id, ok: true, pid: process.pid, eco: q.ingresso ?? '' }) + '\\n'), 50);
}
`;
function aiutanteFinto(opzioni = {}) {
  const file = join(cartella(), 'aiutante.mjs');
  writeFileSync(file, AIUTANTE_FINTO);
  return FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [file], ...opzioni });
}
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('C3-a: un solo processo vivo per molte chiamate, asincrone: il ciclo degli eventi gira mentre si aspetta', async () => {
  const a = aiutanteFinto();
  try {
    let giri = 0;
    const t = setInterval(() => { giri += 1; }, 5);
    const r1 = await a.esegui('firma', { nome: 'TALOS-x', ingresso: 'AA==' });
    const r2 = await a.esegui('firma', { nome: 'TALOS-x', ingresso: 'AQ==' });
    clearInterval(t);
    assert.equal(r1.ok, true);
    assert.equal(r2.eco, 'AQ==');
    assert.equal(r1.pid, r2.pid, 'lo stesso processo serve la seconda chiamata');
    assert.ok(giri >= 3, `il ciclo degli eventi non è fermo (${giri} giri)`);
  } finally { a.chiudi(); }
  assert.doesNotMatch(readFileSync(new URL('../src/evoluzione/firmatore.mjs', import.meta.url), 'utf8'), /spawnSync|execSync|execFileSync/u);
});

// Giro 8, prova instabile: il tempo massimo conta dall avvio del processo, e sotto carico (18 file di prova insieme) node
// può metterci più di 400 ms solo a partire: la prima «firma» o quella dopo il riavvio scadeva senza pid. Ora il tempo largo
// vale per le chiamate che avviano un processo, i 400 ms solo per «dormi» (processo già caldo), e la morte si aspetta a
// sondaggio invece che con 300 ms fissi.
async function finché(condizione, ms = 10_000) {
  const fine = Date.now() + ms;
  while (!condizione() && Date.now() < fine) await new Promise((r) => setTimeout(r, 20));
  return condizione();
}

test('C3-b: tempo massimo, poi riavvio; un processo morto si riavvia alla chiamata dopo; chiudi lo ferma', async () => {
  const a = aiutanteFinto({ tempoMassimoMs: 20_000 });
  try {
    const primo = (await a.esegui('firma', { ingresso: 'AA==' })).pid;
    const scaduta = await a.esegui('dormi', { tempoMassimoMs: 400 });
    assert.deepEqual([scaduta.ok, scaduta.codice], [false, 'tempo-scaduto']);
    const secondo = (await a.esegui('firma', { ingresso: 'AA==' })).pid;
    assert.notEqual(secondo, primo, 'dopo il tempo scaduto parte un processo nuovo');
    assert.equal(await finché(() => !vivo(primo)), true, 'il processo scaduto è fermato');
    const morta = await a.esegui('muori');
    assert.deepEqual([morta.ok, morta.codice], [false, 'aiutante-morto']);
    const terzo = (await a.esegui('firma', { ingresso: 'AA==' })).pid;
    assert.ok(terzo !== secondo && vivo(terzo));
    a.chiudi();
    assert.equal(await finché(() => !vivo(terzo)), true, 'chiudi ferma il processo');
  } finally { a.chiudi(); }
});

test('C3-c: all uscita di node l aiutante si chiude', () => {
  const file = join(cartella(), 'aiutante.mjs');
  writeFileSync(file, AIUTANTE_FINTO);
  const url = new URL('../src/evoluzione/firmatore.mjs', import.meta.url).href;
  const codice = `const F=await import(${JSON.stringify(url)});const a=F.creaAiutanteWindows({comando:process.execPath,argomenti:[${JSON.stringify(file)}]});`
    + 'const r=await a.esegui("firma",{ingresso:"AA=="});process.stdout.write(String(r.pid));';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  const pid = Number(r.stdout);
  assert.ok(pid > 0);
  const fine = Date.now() + 3000;
  while (vivo(pid) && Date.now() < fine) spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},50)']);
  assert.equal(vivo(pid), false, 'nessun aiutante orfano dopo l uscita');
});

// ---------------------------------------------------------------- C4
test('C4-a: assenza vera (provider o TPM non disponibile, per codice) ⇒ ripiego software con avviso', async () => {
  // giro 9 (B10): 0x80284010 (TBS spento) senza registro chiede il gesto della persona, cure-9 I2
  for (const hresult of ['0x8009001E', '0x8028400F', '0x80090035']) { // 0x80090030 e 0x80290401: «non pronto», cure-3 K1-b
    const finto = tpmFinto({ errori: [{ ok: false, codice: 'cng', hresult, dettaglio: 'finto' }] });
    const s = await FIRMATORE.scegliFirmatore({ cartellaDati: cartella(), esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
    assert.equal(s.stato, 'firmatore-software', hresult);
    assert.equal(s.motivo, 'tpm-assente', hresult);
  }
});

test('C4-b: TPM occupato o altro errore ⇒ 2 nuovi tentativi con attesa, poi errore VISIBILE, mai la chiave software', async () => {
  // occupato due volte, poi risponde: resta il TPM
  const passeggero = tpmFinto({ errori: [{ ok: false, codice: 'cng', hresult: '0x80280800' }, { ok: false, codice: 'cng', hresult: '0x80280922' }] });
  const dati = cartella();
  const s = await FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: passeggero.esegui, piattaforma: 'win32', attesaMs: 1 });
  assert.equal(s.stato, 'tpm');
  assert.deepEqual(passeggero.chiamate, ['crea', 'crea', 'crea']);
  // sempre occupato (o bloccato, o tempo scaduto): errore visibile, nessun file software
  for (const errore of [{ ok: false, codice: 'cng', hresult: '0x80280921' }, { ok: false, codice: 'tempo-scaduto' }, { ok: false, codice: 'cng', hresult: '0x80090010' }]) {
    const sempre = tpmFinto({ errori: [errore, errore, errore, errore] });
    const d = cartella();
    const e = await FIRMATORE.scegliFirmatore({ cartellaDati: d, esegui: sempre.esegui, piattaforma: 'win32', attesaMs: 1 });
    assert.equal(e.stato, 'tpm-errore', JSON.stringify(errore));
    assert.equal(e.firmatore, null);
    assert.ok(e.avviso?.en && e.avviso?.it);
    assert.match(e.avviso.en, /TPM/u);
    assert.equal(sempre.chiamate.filter((c) => c === 'crea').length, 3, 'uno + due nuovi tentativi');
    assert.ok(!sempre.chiamate.includes('proteggi'));
    assert.ok(!existsSync(join(d, 'evoluzione', 'firmatore-software.json')), 'nessuna chiave software permanente');
  }
});

test('C4-c: una firma col TPM occupato riprova, poi lancia un errore col codice: mai una firma muta', async () => {
  const finto = tpmFinto();
  const f = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-c4', esegui: finto.esegui, attesaMs: 1 });
  const occupato = { ok: false, codice: 'cng', hresult: '0x80280800' };
  const giusto = finto.esegui;
  let n = 0;
  const f2 = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-c4', attesaMs: 1, esegui: async (az, o) => (az === 'firma' && n++ < 2 ? occupato : giusto(az, o)) });
  const firma = await FIRME.firmaDiByteAsincrona(BYTE, f2);
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [f.chiave] }), 'firmata-qui');
  const f3 = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-c4', attesaMs: 1, esegui: async (az, o) => (az === 'firma' ? occupato : giusto(az, o)) });
  await assert.rejects(FIRME.firmaDiByteAsincrona(BYTE, f3), (e) => e.codice === 'tpm-errore');
});

// ---------------------------------------------------------------- C5
test('C5-a: S bassa: la firma con S alta si normalizza in firma e si RIFIUTA in verifica', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const chiave = FIRME.chiaveDelDispositivo(publicKey);
  const alta = (b) => {
    const v = sign('sha256', b, { key: privateKey, dsaEncoding: 'ieee-p1363' });
    const s = BigInt(`0x${v.subarray(32).toString('hex')}`);
    const sAlta = s > N / 2n ? s : N - s;
    return Buffer.concat([v.subarray(0, 32), Buffer.from(sAlta.toString(16).padStart(64, '0'), 'hex')]);
  };
  const firma = FIRME.firmaDiByte(BYTE, { chiave, custodia: 'tpm', firma: alta });
  const v = Buffer.from(firma.valore, 'base64');
  assert.ok(BigInt(`0x${v.subarray(32).toString('hex')}`) <= N / 2n, 'firmaDiByte rende S bassa');
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [chiave] }), 'firmata-qui');
  const s = BigInt(`0x${v.subarray(32).toString('hex')}`);
  const malleata = { ...firma, valore: Buffer.concat([v.subarray(0, 32), Buffer.from((N - s).toString(16).padStart(64, '0'), 'hex')]).toString('base64') };
  assert.ok(verify('sha256', FIRME.contenutoFirmato('ES256', 'tpm', BYTE), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(malleata.valore, 'base64')), 'node la accetterebbe');
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, malleata, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
});

test('C5-b: il nome nel .ps1 è controllato con le maiuscole e senza a capo in coda (-cnotmatch, \\z)', () => {
  const ps = readFileSync(AIUTANTE_PS1, 'utf8');
  assert.match(ps, /-cnotmatch '\^TALOS-\[A-Za-z0-9-\]\{1,80\}\\z'/u);
  assert.doesNotMatch(ps, /-notmatch '\^TALOS/u);
});

test('C5-V1: un valore in base64 NON canonico (stessi byte) non è una firma valida', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const chiave = FIRME.chiaveDelDispositivo(publicKey);
  const firma = FIRME.firmaDiByte(BYTE, { chiave, firma: (b) => sign(null, b, privateKey) });
  const c = firma.valore;
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const ultimo = c.length - 3; // 64 byte: 86 caratteri utili, l'ultimo porta 2 bit e 4 zeri
  const storto = c.slice(0, ultimo) + alfabeto[alfabeto.indexOf(c[ultimo]) | 1] + c.slice(ultimo + 1);
  assert.notEqual(storto, c);
  assert.ok(Buffer.from(storto, 'base64').equals(Buffer.from(c, 'base64')), 'stessi byte');
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, { ...firma, valore: storto }, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
});

test('C5-V2: una custodia fuori elenco, firmata davvero, non è valida', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const chiave = FIRME.chiaveDelDispositivo(publicKey);
  const valore = sign('sha256', FIRME.contenutoFirmato('ES256', 'hsm', BYTE), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  const s = BigInt(`0x${valore.subarray(32).toString('hex')}`);
  const basso = s > N / 2n ? Buffer.concat([valore.subarray(0, 32), Buffer.from((N - s).toString(16).padStart(64, '0'), 'hex')]) : valore;
  const firma = { alg: 'ES256', chiave, valore: basso.toString('base64'), custodia: 'hsm' };
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
});

test('C5-V6: l etichetta di dominio è esattamente «TALOS-EV-FIRMA/1»: una firma sui byte senza etichetta non vale', () => {
  assert.ok(FIRME.contenutoFirmato('ES256', 'tpm', Buffer.from('x')).equals(Buffer.from('TALOS-EV-FIRMA/1\nES256\ntpm\nx')));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const chiave = FIRME.chiaveDelDispositivo(publicKey);
  const senza = sign(null, Buffer.from(`\nEd25519\n\n${BYTE}`), privateKey);
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, { alg: 'Ed25519', chiave, valore: senza.toString('base64') }, { chiaviDiQuestoPC: [chiave] }), 'firma-non-valida');
});

test('C5-V15: un file software con una chiave pubblica diversa dalla privata si rifiuta (chiave-software-diversa)', async () => {
  const dati = cartella();
  const finto = tpmFinto();
  await FIRMATORE.creaFirmatoreSoftware({ cartellaDati: dati, esegui: finto.esegui });
  const file = join(dati, 'evoluzione', 'firmatore-software.json');
  const scritto = JSON.parse(readFileSync(file, 'utf8'));
  scritto.chiave = FIRME.chiaveDelDispositivo(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey);
  writeFileSync(file, JSON.stringify(scritto));
  await assert.rejects(FIRMATORE.creaFirmatoreSoftware({ cartellaDati: dati, esegui: finto.esegui }), (e) => e.codice === 'chiave-software-diversa');
});

test('C5-V16: con la lista del PC piena, una chiave estranea non conta come «qui»', () => {
  const mia = FIRME.chiaveDelDispositivo(generateKeyPairSync('ed25519').publicKey);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const estranea = FIRME.chiaveDelDispositivo(publicKey);
  const firma = FIRME.firmaDiByte(BYTE, { chiave: estranea, firma: (b) => sign(null, b, privateKey) });
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [mia] }), 'chiave-sconosciuta');
  assert.equal(FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [mia], chiaviConosciute: [estranea] }), 'firmata-altrove');
});

