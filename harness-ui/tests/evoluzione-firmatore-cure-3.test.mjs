/*
 * EV firmatore, cure del giudice sulla verifica avversaria 2 (GIALLO) di 227921bf9:
 *  K1 con una chiave TPM già nel registro di questo PC mai il ripiego software (errore visibile col suo codice, en+it);
 *     0x80090030 e 0x80290401 sono «non pronto»: si ritentano (3 chiamate) e non portano al ripiego;
 *  K2 alla riapertura il .ps1 controlla ExportPolicy, provider e «Impl Type»: se la chiave non è nel TPM rifiuta con un codice;
 *  K3 testo: «trovata nel TPM di questo PC», mai «verificata»/«verified»;
 *  K4 powershell.exe col percorso assoluto da %SystemRoot% (ripiego C:\Windows);
 *  N7 kill all'uscita di node anche per un aiutante che ignora la fine di stdin; N9 una risposta con un id diverso si scarta;
 *  B1 Ed25519 di ordine piccolo o non canonica rifiutata; B2 s=0 o s>=n rifiutata; B4 firma con tempo massimo corto e senza
 *  nuovi tentativi dopo un tempo scaduto; B5 TPM spento nel BIOS o servizio TBS fermo: avviso che lo dice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as FIRME from '../src/evoluzione/firme.mjs';
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const BYTE = Buffer.from('impronta', 'utf8');
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const FIRMATORE_URL = new URL('../src/evoluzione/firmatore.mjs', import.meta.url);
const PREFISSO_ED = Buffer.from('302a300506032b6570032100', 'hex');
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure3-'));
const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
/** TPM finto asincrono; `errori` = risposte d'errore date prima di rispondere bene; `opzioni` registra le opzioni ricevute. */
function tpmFinto({ errori = [] } = {}) {
  const chiavi = new Map();
  const chiamate = [];
  const opzioni = [];
  const coda = [...errori];
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione);
    opzioni.push(o);
    const { nome, ingresso } = o;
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
  return { esegui, chiamate, opzioni };
}
const scegli = (dati, finto) => FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));

// ---------------------------------------------------------------- K1
test('K1-a: con una chiave TPM già registrata su questo PC, l assenza del TPM NON porta al software: errore visibile col codice', async () => {
  const dati = cartella();
  const primo = await scegli(dati, tpmFinto());
  assert.equal(primo.stato, 'tpm');
  assert.equal(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati).length, 1);
  for (const hresult of ['0x8028400F', '0x80090035', '0x8009001E', '0x80284010']) {
    const finto = tpmFinto({ errori: [{ ok: false, codice: 'cng', hresult }] });
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', hresult);
    assert.equal(s.motivo, 'chiave-tpm-registrata', hresult);
    assert.equal(s.firmatore, null);
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_REGISTRATO);
    assert.match(s.avviso.en, /TPM key/u);
    assert.match(s.avviso.it, /chiave nel TPM/u);
    assert.ok(!finto.chiamate.includes('proteggi'), 'nessuna chiave software');
    assert.ok(!softwareScritto(dati), hresult);
  }
  // controllo: senza registro l assenza vera porta ancora al software
  const vuota = cartella();
  const s = await scegli(vuota, tpmFinto({ errori: [{ ok: false, codice: 'cng', hresult: '0x8028400F' }] }));
  assert.equal(s.stato, 'firmatore-software');
  assert.ok(softwareScritto(vuota));
});

test('K1-b: 0x80090030 e 0x80290401 sono «non pronto»: 3 chiamate, poi tpm-errore, mai il ripiego', async () => {
  for (const h of ['0x80090030', '0x80290401', '0x80290401'.toLowerCase()]) {
    assert.ok(!FIRMATORE.HRESULT_TPM_ASSENTE.includes(h.toUpperCase().replace('0X', '0x')), h);
    const errore = { ok: false, codice: 'cng', hresult: h };
    const finto = tpmFinto({ errori: [errore, errore, errore, errore] });
    const dati = cartella();
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', h);
    assert.equal(finto.chiamate.filter((c) => c === 'crea').length, 3, h);
    assert.ok(!softwareScritto(dati), h);
  }
  const passeggero = tpmFinto({ errori: [{ ok: false, codice: 'cng', hresult: '0x80090030' }, { ok: false, codice: 'cng', hresult: '0x80290401' }] });
  assert.equal((await scegli(cartella(), passeggero)).stato, 'tpm');
});

// ---------------------------------------------------------------- K2
test('K2-a: il .ps1 rifiuta la chiave fuori dal TPM: il server non la registra, non ritenta, niente ripiego', async () => {
  for (const codice of ['chiave-esportabile', 'chiave-non-nel-tpm']) {
    const finto = tpmFinto({ errori: [{ ok: false, codice, dettaglio: 'finto' }] });
    const dati = cartella();
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', codice);
    assert.equal(s.motivo, 'chiave-tpm-rifiutata', codice);
    assert.match(s.dettaglio, new RegExp(codice, 'u'));
    assert.deepEqual(finto.chiamate, ['crea'], 'un rifiuto di custodia non si ritenta');
    assert.deepEqual(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati), []);
    assert.ok(!softwareScritto(dati));
  }
});

const testoPs1 = () => readFileSync(PS1, 'utf8');
test('K2-b: controllo statico del .ps1: la riapertura passa da ControllaCustodia prima di rendere la pubblica', () => {
  const t = testoPs1();
  const funzione = t.slice(t.indexOf('function ControllaCustodia'), t.indexOf('function Fai'));
  assert.match(funzione, /\$k\.ExportPolicy -ne \[Security\.Cryptography\.CngExportPolicies\]::None/u);
  assert.match(funzione, /'chiave-esportabile'/u);
  assert.match(funzione, /\$fornitore -cne 'Microsoft Platform Crypto Provider'/u, 'giro 5, F1: il fornitore si controlla di nuovo');
  assert.match(funzione, /'Impl Type'/u);
  assert.match(funzione, /'chiave-non-nel-tpm'/u);
  const crea = t.slice(t.indexOf("if ($azione -eq 'crea')"), t.indexOf('EccPublicBlob'));
  assert.match(crea, /ControllaCustodia \$k/u, 'il controllo sta prima dell export della pubblica');
});

const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
test('K2-c: ControllaCustodia estratta dal .ps1 e provata con chiavi finte (nessun TPM toccato)', { skip: process.platform !== 'win32' || !existsSync(PS) }, () => {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
$errori = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${fileURLToPath(PS1)}', [ref]$null, [ref]$errori)
if ($errori.Count) { throw ("il .ps1 non si legge: " + ($errori -join "; ")) }
$f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'ControllaCustodia' }, $true)[0]
# giro 7: il cancello «CNG vero rimasto» ferma il generatore prima di eseguire un pezzo che toccherebbe CNG o NCrypt veri
if ($f.Extent.Text -match 'CngKey\]|CngProvider|CngKeyCreationParameters|NCrypt|Add-Type|DllImport|ProviderHandle') { throw "CNG vero rimasto in $($f.Name)" }
function ImplDelFornitore($k) { return $null }
. ([ScriptBlock]::Create($f.Extent.Text))
function Finta($politica, $fornitore, $impl) {
  $o = [pscustomobject]@{ ExportPolicy = $politica; Provider = [pscustomobject]@{ Provider = $fornitore }; Impl = $impl }
  $o | Add-Member -MemberType ScriptMethod -Name GetProperty -Value { param($n, $x) if ($null -eq $this.Impl) { throw 'non supportata' }; [pscustomobject]@{ V = [BitConverter]::GetBytes([uint32]$this.Impl) } | Add-Member -MemberType ScriptMethod -Name GetValue -Value { $this.V } -PassThru }
  return $o
}
$N = [Security.Cryptography.CngExportPolicies]::None
$A = [Security.Cryptography.CngExportPolicies]::AllowExport
$P = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
$PCP = 'Microsoft Platform Crypto Provider'
$casi = @(
  (Finta $N $PCP 1), (Finta $N $PCP $null), (Finta $A $PCP 1), (Finta $P $PCP 1),
  (Finta $N 'Microsoft Software Key Storage Provider' 2), (Finta $N $PCP 2)
)
$r = foreach ($c in $casi) { $x = ControllaCustodia $c; if ($null -eq $x) { 'ok' } else { $x } }
[Console]::Out.Write(($r -join ','))
`;
  const file = join(cartella(), 'k2c.ps1');
  writeFileSync(file, script);
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'ok,impl-tipo-muto,chiave-esportabile,chiave-esportabile,chiave-non-nel-tpm,chiave-non-nel-tpm'); // giro 6, C1
});

// ---------------------------------------------------------------- K3
test('K3: il testo dice «trovata nel TPM di questo PC», mai «verificata» o «verified»', async () => {
  const dati = cartella();
  const finto = tpmFinto();
  const f = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-k3', esegui: finto.esegui, cartellaDati: dati });
  const firma = await FIRME.firmaDiByteAsincrona(BYTE, f);
  const esito = FIRME.verificaFirmaDiByte(BYTE, firma, { chiaviDiQuestoPC: [f.chiave] });
  const d = FIRMATORE.descriviCustodiaDiQuestoPC(firma, { esito }); // giro 9: dalla prova del TPM di questo avvio
  assert.equal(d.livello, 'tpm-trovata');
  assert.match(d.testo.en, /found in this PC's TPM/u);
  assert.match(d.testo.it, /trovata nel TPM di questo PC/u);
  for (const testo of Object.values(FIRME.TESTI_CUSTODIA)) {
    assert.doesNotMatch(`${testo.en} ${testo.it}`, /verif|attest/iu);
  }
  for (const file of ['firme.mjs', 'firmatore.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(`../src/evoluzione/${file}`, import.meta.url), 'utf8'), /verificata su questo PC|verified on this PC|tpm-verificata/u, file);
  }
});

// ---------------------------------------------------------------- K4
test('K4-a: percorso assoluto di powershell.exe da SystemRoot, ripiego C:\\Windows', () => {
  assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: 'D:\\Win' }), 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(FIRMATORE.percorsoDiPowershell({}), 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: '' }), 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
});

test('K4-b: l aiutante lancia il comando che riceve (qui un finto in node); di serie il powershell.exe del percorso assoluto', async () => {
  // giro 7: mai l aiutante di serie in una prova; il comando è finto, il percorso assoluto si prova su percorsoDiPowershell
  const eco = join(cartella(), 'eco.mjs');
  writeFileSync(eco, "let b='';process.stdin.setEncoding('utf8');process.stdin.on('data',(d)=>{b+=d;let i;while((i=b.indexOf('\\n'))>=0){const q=JSON.parse(b.slice(0,i));b=b.slice(i+1);process.stdout.write(JSON.stringify({id:q.id,ok:true,eco:q.ingresso})+'\\n');}});");
  const a = FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [eco], tempoMassimoMs: 10_000 });
  const r = await a.esegui('nessuna', { ingresso: 'K4b' });
  a.chiudi();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.eco, 'K4b');
  const t = readFileSync(new URL('../src/evoluzione/firmatore.mjs', import.meta.url), 'utf8');
  assert.match(t, /comando = percorsoDiPowershell\(\),/u, 'di serie il comando è il percorso assoluto');
  assert.match(t, /spawn\(comando, argomenti, \{ stdio: \['pipe', 'pipe', 'pipe'\], windowsHide: true, env: ambienteDellAiutante\(\) \}\)/u, 'spawn senza shell');
  const lettera = 'QRSTUVWXYZ'.split('').find((l) => !existsSync(`${l}:\\`)) ?? 'Q';
  for (const SystemRoot of [`${lettera}:\\NonEsiste`, 'D:\\Win', '', 'Windows', '.\\x', '\\\\server\\share', undefined]) {
    const p = FIRMATORE.percorsoDiPowershell(SystemRoot === undefined ? {} : { SystemRoot });
    assert.ok(win32.isAbsolute(p) && /^[A-Za-z]:\\/u.test(p), `${SystemRoot} -> ${p}`);
    assert.ok(p.endsWith('\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), p);
  }
  assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: `${lettera}:\\NonEsiste` }), `${lettera}:\\NonEsiste\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`);
});

// ---------------------------------------------------------------- N7, N9
const TESTARDO = `
setInterval(() => {}, 1000);
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('end', () => {});
process.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\\n')) >= 0) { const q = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
  process.stdout.write(JSON.stringify({ id: q.id + 1000, ok: true, pid: process.pid, eco: 'SBAGLIATA' }) + '\\n');
  setTimeout(() => process.stdout.write(JSON.stringify({ id: q.id, ok: true, pid: process.pid, eco: q.ingresso }) + '\\n'), 50); } });
`;
function fileTestardo() {
  const file = join(cartella(), 'testardo.mjs');
  writeFileSync(file, TESTARDO);
  return file;
}

test('N9: una risposta con un id diverso da quello in corso si scarta', async () => {
  const a = FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [fileTestardo()], tempoMassimoMs: 5000 });
  try {
    const r = await a.esegui('firma', { nome: 'TALOS-x', ingresso: 'Qg==' });
    assert.equal(r.eco, 'Qg==');
  } finally { a.chiudi(); }
});

test('N7: all uscita di node si chiude anche un aiutante che ignora la fine di stdin', () => {
  const codice = `const F=await import(${JSON.stringify(FIRMATORE_URL.href)});const a=F.creaAiutanteWindows({comando:process.execPath,argomenti:[${JSON.stringify(fileTestardo())}]});`
    + 'const r=await a.esegui("firma",{ingresso:"AA=="});process.stdout.write(String(r.pid));';
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { encoding: 'utf8', timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr);
  const pid = Number(r.stdout);
  assert.ok(pid > 0);
  const fine = Date.now() + 3000;
  while (vivo(pid) && Date.now() < fine) spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},50)']);
  const orfano = vivo(pid);
  if (orfano) process.kill(pid);
  assert.equal(orfano, false, 'nessun aiutante orfano');
});

// ---------------------------------------------------------------- B1, B2
test('B1: Ed25519 di ordine piccolo o non canonica rifiutata; una chiave vera passa', () => {
  const piccole = ['01', '00', 'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
    '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05', 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a'];
  const tutte = [];
  for (const h of piccole) {
    const b = Buffer.alloc(32);
    Buffer.from(h, 'hex').copy(b);
    tutte.push(b, Buffer.from(b.map((x, i) => (i === 31 ? x | 0x80 : x))));
  }
  tutte.push(Buffer.from('edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', 'hex'), Buffer.from('eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f', 'hex'));
  for (const b of tutte) assert.equal(FIRME.algoritmoDiSpki(Buffer.concat([PREFISSO_ED, b])), null, b.toString('hex'));
  const vera = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' });
  assert.equal(FIRME.algoritmoDiSpki(vera), 'Ed25519');
  // l attacco della verifica: chiave identità, R = identità, S = 0, per qualunque messaggio
  const chiave = `dispositivo:${Buffer.concat([PREFISSO_ED, Buffer.from('01'.padEnd(64, '0'), 'hex')]).toString('base64')}`;
  const valore = Buffer.concat([Buffer.from('01'.padEnd(64, '0'), 'hex'), Buffer.alloc(32)]).toString('base64');
  assert.notEqual(FIRME.verificaFirmaDiByte(BYTE, { alg: 'Ed25519', chiave, valore }, { chiaviConosciute: [chiave] }), 'firmata-altrove');
});

test('B2: un firmatore ES256 rotto con s=0, s=n o s>n: la firma si rifiuta in chiudiFirma', () => {
  const sw = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const r = Buffer.alloc(32, 7);
  for (const s of [0n, N, N + 1n, 2n ** 256n - 1n]) {
    const f = { chiave: FIRME.chiaveDelDispositivo(sw.publicKey), custodia: 'software', firma: () => Buffer.concat([r, Buffer.from(s.toString(16).padStart(64, '0'), 'hex')]) };
    assert.throws(() => FIRME.firmaDiByte(BYTE, f), TypeError, String(s));
  }
});

// ---------------------------------------------------------------- B4, B5
test('B4: la firma ha un tempo massimo ≤ 10 s e dopo un tempo scaduto non ritenta dentro il lock', async () => {
  const finto = tpmFinto();
  const f = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-b4', esegui: finto.esegui, attesaMs: 1 });
  await FIRME.firmaDiByteAsincrona(BYTE, f);
  const o = finto.opzioni[finto.chiamate.indexOf('firma')];
  assert.ok(o.tempoMassimoMs > 0 && o.tempoMassimoMs <= 10_000, JSON.stringify(o));
  let n = 0;
  const g = await FIRMATORE.creaFirmatoreTpm({ nome: 'TALOS-PROVA-EV-b4', attesaMs: 1,
    esegui: async (az, op) => (az === 'firma' ? (n += 1, { ok: false, codice: 'tempo-scaduto' }) : finto.esegui(az, op)) });
  await assert.rejects(FIRME.firmaDiByteAsincrona(BYTE, g), (e) => e.codice === 'tpm-errore');
  assert.equal(n, 1, 'nessun nuovo tentativo dopo il tempo scaduto');
});

test('B4-b: l aiutante rispetta il tempo massimo della singola chiamata', async () => {
  const file = join(cartella(), 'muto.mjs');
  writeFileSync(file, 'process.stdin.on("data",()=>{});');
  const a = FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [file], tempoMassimoMs: 60_000 });
  try {
    const t0 = Date.now();
    const r = await a.esegui('firma', { ingresso: 'AA==', tempoMassimoMs: 300 });
    assert.equal(r.codice, 'tempo-scaduto');
    assert.ok(Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
  } finally { a.chiudi(); }
});

test('B5: TPM spento nel BIOS o servizio TBS fermo: l avviso lo dice; gli altri errori no', async () => {
  for (const hresult of ['0x80280006', '0x80280007', '0x80284008']) {
    const e = { ok: false, codice: 'cng', hresult };
    const s = await scegli(cartella(), tpmFinto({ errori: [e, e, e] }));
    assert.equal(s.stato, 'tpm-errore', hresult);
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_SPENTO, hresult);
    assert.match(s.avviso.en, /BIOS/u);
    assert.match(s.avviso.it, /BIOS/u);
  }
  const e = { ok: false, codice: 'cng', hresult: '0x80280921' };
  assert.deepEqual((await scegli(cartella(), tpmFinto({ errori: [e, e, e] }))).avviso, FIRMATORE.AVVISO_TPM_ERRORE);
});
