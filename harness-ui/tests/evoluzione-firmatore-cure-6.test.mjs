/*
 * EV firmatore, giro 6 (cure del giudice sulla verifica del giro 5). Nessuna prova tocca il TPM vero: il .ps1 gira solo a pezzi
 * estratti con l AST, con CNG riscritto sul finto che conta; firmatore.mjs solo con `esegui` finto.
 *  C1 «Impl Type» si legge dal FORNITORE (handle del provider, NCRYPT_IMPL_HARDWARE_FLAG), con la chiave come riserva; muto da
 *     tutti e due ⇒ `impl-tipo-muto`, rifiutato ma SENZA il segno «TPM visto» (un TPM vero muto non blocca l utente per sempre).
 *  C2 NODE_TEST_CONTEXT vale come profilo di prova (come `isTestProfile` della CLI), nell mjs e nel .ps1 (D0-d).
 *  C3 i mutanti vivi del giro 5: M14 (fornitore che lancia) e M21 (il segno sovrascrive il registro).
 *  C4 i bassi: lockout, spento e TBS fermo segnano il TPM; readdirSync non lancia; il segno non scritto non diventa un eccezione
 *     ritentata; SystemRoot con un solo componente plausibile.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const SOLO_WINDOWS = { skip: process.platform !== 'win32' || !existsSync(PS) };
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure6-'));
const VARIABILI = ['TALOS_FIRMATORE_CNG', 'TALOS_FIRMATORE_TPM_VERO', 'TALOS_TEST_PROFILE', 'NODE_TEST_CONTEXT'];
const senzaVariabili = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !VARIABILI.includes(k.toUpperCase()))), TALOS_PROVA_ISOLATA: '1' });
/** L ambiente predefinito di `node --test`: NODE_TEST_CONTEXT c è, TALOS_TEST_PROFILE no. */
const CONTESTO = process.env.NODE_TEST_CONTEXT || 'child-v8';

/** Le funzioni del .ps1 estratte con l AST; CNG riscritto sul finto [Finto] che conta. Si ferma se resta un CNG vero. */
function pezziDelPs1(nomi) {
  return `
$errori = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${fileURLToPath(PS1)}', [ref]$null, [ref]$errori)
if ($errori.Count) { throw ("il .ps1 non si legge: " + ($errori -join "; ")) }
foreach ($nomeF in @(${nomi.map((n) => `'${n}'`).join(', ')})) {
  $f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $nomeF }, $true)[0]
  if ($null -eq $f) { throw "manca $nomeF" }
  $testo = $f.Extent.Text.Replace('New-Object Security.Cryptography.CngProvider(', '[Finto]::Prov(').Replace('[Security.Cryptography.CngKey]::', '[Finto]::').Replace('New-Object Security.Cryptography.CngKeyCreationParameters', '[Finto]::Parametri()')
  if ($testo -match 'CngKey\\]|CngProvider|CngKeyCreationParameters|NCrypt|Add-Type|ProviderHandle') { throw "CNG vero rimasto in $nomeF" }
  . ([ScriptBlock]::Create($testo))
}
`;
}
const FINTO_CNG = `
class Finto {
  static [int]$n = 0
  static [object] Prov([string]$x) { [Finto]::n = [Finto]::n + 1; return $x }
  static [bool] Exists([string]$a, [object]$b) { [Finto]::n = [Finto]::n + 1; return $false }
  static [object] Open([string]$a, [object]$b) { [Finto]::n = [Finto]::n + 1; return $null }
  static [object] Create([object]$a, [string]$b, [object]$c) { [Finto]::n = [Finto]::n + 1; return $null }
  static [object] Parametri() { [Finto]::n = [Finto]::n + 1; return [pscustomobject]@{ Provider = $null; ExportPolicy = $null; KeyUsage = $null } }
}
`;
function eseguiPs(nome, corpo, env = senzaVariabili()) {
  const file = join(cartella(), `${nome}.ps1`);
  writeFileSync(file, `$ErrorActionPreference = 'Stop'\nAdd-Type -AssemblyName System.Core\n${corpo}`);
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60_000, windowsHide: true, env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

// Chiavi finte: $impl = «Impl Type» della chiave, $fornitoreImpl = quello del fornitore (ImplDelFornitore finta); $null = muto.
const FINTA_CHIAVE = `
Add-Type -TypeDefinition 'public class NomeCheLancia { public override string ToString() { throw new System.InvalidOperationException("nome"); } }'
function Finta($fornitore, $impl, $fornitoreImpl) {
  $o = [pscustomobject]@{ ExportPolicy = [Security.Cryptography.CngExportPolicies]::None; Provider = [pscustomobject]@{ Provider = $fornitore }; Impl = $impl; ImplF = $fornitoreImpl }
  $o | Add-Member -MemberType ScriptMethod -Name GetProperty -Value { param($n, $x) if ($null -eq $this.Impl) { throw 'non supportata' }; [pscustomobject]@{ V = [BitConverter]::GetBytes([uint32]$this.Impl) } | Add-Member -MemberType ScriptMethod -Name GetValue -Value { $this.V } -PassThru }
  $o | Add-Member -MemberType ScriptMethod -Name Export -Value { param($fmt) [byte[]](1..72) }
  $o | Add-Member -MemberType ScriptMethod -Name Dispose -Value { }
  return $o
}
function ImplDelFornitore($k) { if ($null -eq $k.ImplF) { throw 'fornitore muto' }; return [uint32]$k.ImplF }
$PCP = 'Microsoft Platform Crypto Provider'
$SW = 'Microsoft Software Key Storage Provider'
$script:prossima = $null
function ApriChiave([string]$nome, [bool]$crea) { return $script:prossima }
`;

// ---------------------------------------------------------------- C1
test('C1-a: «Impl Type» dal fornitore (chiave come riserva); software e altri fornitori sempre rifiutati', SOLO_WINDOWS, () => {
  const t = readFileSync(PS1, 'utf8');
  const impl = t.slice(t.indexOf('function ImplDelFornitore'), t.indexOf('function ControllaCustodia'));
  assert.match(impl, /ProviderHandle/u, 'il fornitore si legge dal suo handle');
  assert.match(impl, /NCryptGetProperty/u);
  assert.match(impl, /'Impl Type'/u);
  assert.match(t.slice(t.indexOf('function ControllaCustodia'), t.indexOf('function CngConsentito')), /ImplDelFornitore \$k/u);
  const uscita = eseguiPs('c1a', `${pezziDelPs1(['Hresult', 'ControllaCustodia', 'Fai'])}${FINTA_CHIAVE}
$casi = @(
  (Finta $PCP $null 1), (Finta $PCP $null 3), (Finta $PCP 1 $null), (Finta $PCP $null $null),
  (Finta $PCP 1 2), (Finta $PCP 1 0), (Finta $SW 2 2), (Finta $SW 1 1), (Finta $SW $null $null)
)
$r = foreach ($creata in @($true, $false)) { foreach ($c in $casi) { $script:prossima = @{ k = $c; creata = $creata }; $x = Fai 'crea' 'TALOS-Prova' ''; if ($x.ok) { 'ok' } else { $x.codice } } }
[Console]::Out.Write(($r -join ','))`);
  const attesa = 'ok,ok,ok,impl-tipo-muto,chiave-non-nel-tpm,chiave-non-nel-tpm,chiave-non-nel-tpm,chiave-non-nel-tpm,chiave-non-nel-tpm';
  assert.equal(uscita, `${attesa},${attesa}`);
});

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
function tpmFinto(errori = []) {
  const chiamate = [];
  const coda = [...errori];
  const coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${o.ingresso}`).toString('base64') };
    if (coda.length) return coda.shift();
    if (azione === 'crea') return { ok: true, creata: true, pubblica: blobDi(coppia.publicKey) };
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate, coppia };
}
const scegli = (dati, finto) => FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const REGISTRO = 'chiavi-tpm-di-questo-pc.json';
const registro = (dati) => join(dati, 'evoluzione', REGISTRO);
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const ASSENTE = { ok: false, codice: 'cng', hresult: '0x80090035' };

test('C1-b: «Impl Type» muto è un rifiuto senza ritentare, ma NON scrive il segno «TPM visto»', async () => {
  const dati = cartella();
  const finto = tpmFinto([{ ok: false, codice: 'impl-tipo-muto' }]);
  const s = await scegli(dati, finto);
  assert.equal(s.stato, 'tpm-errore');
  assert.equal(s.motivo, 'chiave-tpm-rifiutata');
  assert.deepEqual(finto.chiamate, ['crea'], 'non si ritenta');
  assert.ok(!existsSync(registro(dati)), 'nessun segno');
  // controllo: un rifiuto vero di custodia il segno lo scrive ancora
  const altro = cartella();
  await scegli(altro, tpmFinto([{ ok: false, codice: 'chiave-non-nel-tpm' }]));
  assert.ok(existsSync(registro(altro)));
});

// ---------------------------------------------------------------- C2
test('D0-d: con l ambiente predefinito di node --test (NODE_TEST_CONTEXT, senza TALOS_TEST_PROFILE) ApriChiave non arriva al CNG', SOLO_WINDOWS, () => {
  const casi = [['crea', ''], ['firma', ''], ['crea', '1']];
  const righe = casi.map(([a, v]) => `
$env:TALOS_FIRMATORE_TPM_VERO = '${v}'; [Finto]::n = 0; $x = Fai '${a}' 'TALOS-Prova' 'AA=='; $out += ('{0}:{1}' -f $x.codice, [Finto]::n)`).join('');
  const env = { ...senzaVariabili(), NODE_TEST_CONTEXT: CONTESTO, TALOS_FIRMATORE_CNG: 'consentito' };
  const uscita = eseguiPs('d0d', `${FINTO_CNG}${pezziDelPs1(['CngConsentito', 'Hresult', 'ControllaCustodia', 'ApriChiave', 'Fai'])}$out = @()${righe}
[Console]::Out.Write(($out -join ','))`, env).split(',');
  assert.equal(uscita[0], 'cng-non-consentito:0');
  assert.equal(uscita[1], 'cng-non-consentito:0');
  assert.ok(Number(uscita[2].split(':')[1]) > 0, `con TALOS_FIRMATORE_TPM_VERO=1 si arriva al finto: ${uscita[2]}`);
  // l mjs: niente consenso sotto NODE_TEST_CONTEXT, salvo TPM_VERO=1; fuori dal runner il consenso resta
  const cng = (e) => FIRMATORE.ambienteDellAiutante(e).TALOS_FIRMATORE_CNG;
  assert.equal(cng({ NODE_TEST_CONTEXT: CONTESTO }), undefined);
  assert.equal(cng({ NODE_TEST_CONTEXT: CONTESTO, TALOS_FIRMATORE_CNG: 'consentito' }), undefined);
  assert.equal(cng({ NODE_TEST_CONTEXT: CONTESTO, TALOS_FIRMATORE_TPM_VERO: '1' }), 'consentito');
  assert.equal(cng({ NODE_TEST_CONTEXT: '' }), 'consentito');
  assert.equal(cng({}), 'consentito');
});

test('D0-d bis: NODE_TEST_CONTEXT arriva all aiutante (il .ps1 lo vede), e il consenso no', async () => {
  const dir = cartella();
  const finto = join(dir, 'aiutante.mjs');
  writeFileSync(finto, `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => { const q = JSON.parse(l);
  process.stdout.write(JSON.stringify({ id: q.id, ok: true, valore: (process.env.NODE_TEST_CONTEXT ?? '-') + '|' + (process.env.TALOS_FIRMATORE_CNG ?? '-') }) + '\\n'); });\n`);
  const salvate = Object.fromEntries(VARIABILI.map((k) => [k, process.env[k]]));
  try {
    for (const k of VARIABILI) delete process.env[k];
    process.env.NODE_TEST_CONTEXT = CONTESTO;
    process.env.TALOS_FIRMATORE_CNG = 'consentito';
    const a = FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [finto] });
    try { assert.equal((await a.esegui('firma', { nome: 'TALOS-Prova', ingresso: 'AA==' })).valore, `${CONTESTO}|-`); } finally { a.chiudi(); }
  } finally {
    for (const [k, x] of Object.entries(salvate)) { if (x === undefined) delete process.env[k]; else process.env[k] = x; }
  }
});

// ---------------------------------------------------------------- C3
test('M14: un nome del fornitore che lancia è un rifiuto, mai il Platform Crypto Provider', SOLO_WINDOWS, () => {
  const uscita = eseguiPs('m14', `${pezziDelPs1(['Hresult', 'ControllaCustodia', 'Fai'])}${FINTA_CHIAVE}
$script:prossima = @{ k = (Finta ([NomeCheLancia]::new()) 1 1); creata = $true }; $x = Fai 'crea' 'TALOS-Prova' ''
$script:prossima = @{ k = (Finta $PCP 1 1); creata = $true }; $y = Fai 'crea' 'TALOS-Prova' ''
[Console]::Out.Write(('{0},{1}' -f $x.codice, $y.ok))`);
  assert.equal(uscita, 'chiave-non-nel-tpm,True');
});

test('M21: il segno «TPM visto» non sovrascrive un registro con una chiave', async () => {
  const dati = cartella();
  const primo = tpmFinto();
  const uno = await scegli(dati, primo);
  assert.equal(uno.stato, 'tpm');
  const NP = { ok: false, codice: 'cng', hresult: '0x80290401' };
  const s = await scegli(dati, tpmFinto([NP, NP, NP]));
  assert.equal(s.stato, 'tpm-errore');
  assert.deepEqual(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati), [uno.firmatore.chiave], 'la chiave resta nel registro');
});

// ---------------------------------------------------------------- C4
test('C4-a: lockout, TPM spento e TBS fermo segnano il TPM: un «assente» dopo non porta al software', async () => {
  for (const h of ['0x80280921', '0x80280006', '0x80280007', '0x80284008']) {
    const dati = cartella();
    const e = { ok: false, codice: 'cng', hresult: h };
    assert.equal((await scegli(dati, tpmFinto([e, e, e]))).stato, 'tpm-errore', h);
    const due = tpmFinto([ASSENTE]);
    const s = await scegli(dati, due);
    assert.equal(s.stato, 'tpm-errore', h);
    assert.equal(s.motivo, 'tpm-visto', h);
    assert.ok(!softwareScritto(dati) && !due.chiamate.includes('proteggi'), h);
  }
  // controllo: un aiutante che non parte o non risponde non è un segno (il TPM non ha risposto); giro 7: «cng» senza HRESULT
  // invece SÌ (è CNG che ha risposto con un errore), vedi cure-7
  for (const codice of ['aiutante-muto', 'tempo-scaduto', 'aiutante-morto']) {
    const dati = cartella();
    const e = { ok: false, codice };
    await scegli(dati, tpmFinto([e, e, e]));
    assert.ok(!existsSync(registro(dati)), codice);
  }
});

test('C4-b: una cartella evoluzione illeggibile (un file al suo posto) dà uno stato, mai un eccezione', async () => {
  const dati = cartella();
  writeFileSync(join(dati, 'evoluzione'), 'non una cartella');
  assert.deepEqual(FIRMATORE.statoRegistroTpm(dati), { chiavi: [], illeggibile: true, motivo: 'registro-tpm-illeggibile' });
  const s = await scegli(dati, tpmFinto([ASSENTE]));
  assert.equal(s.stato, 'tpm-errore');
  assert.equal(s.motivo, 'registro-tpm-illeggibile');
});

test('C4-c: un segno che non si scrive non diventa un eccezione ritentata', async () => {
  const dati = cartella();
  // il temporaneo del segno è una cartella: la scrittura fallisce
  mkdirSync(join(dati, 'evoluzione', `${REGISTRO}.${process.pid}.tmp`), { recursive: true });
  const finto = tpmFinto([{ ok: false, codice: 'chiave-esportabile' }]);
  const s = await scegli(dati, finto);
  assert.equal(s.stato, 'tpm-errore');
  assert.equal(s.motivo, 'chiave-tpm-rifiutata');
  assert.deepEqual(finto.chiamate, ['crea']);
});

test('C4-d: SystemRoot vuole un unità e UNA cartella plausibile, niente cartelle dell utente', () => {
  const serie = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const p = (SystemRoot) => FIRMATORE.percorsoDiPowershell({ SystemRoot });
  for (const brutto of ['C:\\Users\\Public', 'C:\\Users\\Public\\x', 'Z:\\', 'C:\\', 'C:\\Windows ', 'C:\\Windows.', 'C:\\Windows\\.. ', 'C:\\Windows\\...x', 'C:\\..']) {
    assert.equal(p(brutto), serie, brutto);
  }
  assert.equal(p('D:\\Windows'), 'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(p('c:\\windows'), 'c:\\windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(p('D:\\Win'), 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
});

