/*
 * EV firmatore, cure del giudice sulla verifica avversaria 3 di b3b624e29:
 *  R1 un TPM che nella stessa apertura ha detto «non pronto» (o è scaduto) e poi «assente» non porta al ripiego software;
 *  R2 un registro delle chiavi TPM che esiste ma non si legge (troncato, byte nulli, 0 byte, chiavi come stringa) ⇒ tpm-errore
 *     `registro-tpm-illeggibile`; il BOM si toglie e il registro si legge; scriviAtomico fa fsync del temporaneo prima del rename;
 *  R3 SystemRoot non assoluto ⇒ C:\Windows;
 *  R4 la custodia si controlla anche alla CREAZIONE (Fai del .ps1 con ApriChiave finta, nessun TPM toccato);
 *  R7 niente controllo tautologico del fornitore in ControllaCustodia.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure4-'));
function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
function tpmFinto({ errori = [] } = {}) {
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
  return { esegui, chiamate };
}
const scegli = (dati, finto) => FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const ASSENTE = { ok: false, codice: 'cng', hresult: '0x80090035' };

test('R1: non pronto (o tempo scaduto) e poi assente nella stessa apertura: tpm-errore, mai il software', async () => {
  assert.ok(FIRMATORE.HRESULT_TPM_ASSENTE.includes('0x80090035'));
  const prima = [{ ok: false, codice: 'cng', hresult: '0x80290401' }, { ok: false, codice: 'cng', hresult: '0x80090030' }, { ok: false, codice: 'tempo-scaduto', dettaglio: '30000 ms' }];
  for (const p of prima) {
    for (const seguito of [[ASSENTE], [p, ASSENTE]]) {
      const dati = cartella();
      const finto = tpmFinto({ errori: [p, ...seguito] });
      const s = await scegli(dati, finto);
      assert.equal(s.stato, 'tpm-errore', `${p.hresult ?? p.codice} poi ${seguito.length}`);
      assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_ERRORE);
      assert.equal(finto.chiamate.filter((c) => c === 'crea').length, 1 + seguito.length);
      assert.ok(!finto.chiamate.includes('proteggi'));
      assert.ok(!softwareScritto(dati));
    }
  }
  // controllo: l assenza alla PRIMA chiamata porta ancora al software
  const vuota = cartella();
  assert.equal((await scegli(vuota, tpmFinto({ errori: [ASSENTE] }))).stato, 'firmatore-software');
  assert.ok(softwareScritto(vuota));
});

const registro = (dati, contenuto) => {
  mkdirSync(join(dati, 'evoluzione'), { recursive: true });
  writeFileSync(join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json'), contenuto);
};
test('R2: registro TPM che esiste ma non si legge + TPM assente: tpm-errore registro-tpm-illeggibile, mai il software', async () => {
  const casi = {
    troncato: '{"versione":1,"chiavi":["dispositivo:',
    'byte nulli': Buffer.alloc(120),
    '0 byte': '',
    'chiavi come stringa': '{"versione":1,"chiavi":"dispositivo:abc"}',
    'voce non stringa': '{"versione":1,"chiavi":[42]}',
  };
  for (const [nome, contenuto] of Object.entries(casi)) {
    const dati = cartella();
    registro(dati, contenuto);
    const finto = tpmFinto({ errori: [ASSENTE] });
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', nome);
    assert.equal(s.motivo, 'registro-tpm-illeggibile', nome);
    assert.equal(s.firmatore, null, nome);
    assert.ok(s.avviso && s.avviso.en && s.avviso.it, nome);
    assert.ok(!finto.chiamate.includes('proteggi'), nome);
    assert.ok(!softwareScritto(dati), nome);
  }
  // il BOM si toglie: il registro si legge e la chiave registrata vale
  const conBom = cartella();
  registro(conBom, `\uFEFF${JSON.stringify({ versione: 1, chiavi: ['dispositivo:es256:abc'] })}\n`);
  assert.deepEqual(FIRMATORE.leggiChiaviTpmDiQuestoPC(conBom), ['dispositivo:es256:abc']);
  const s = await scegli(conBom, tpmFinto({ errori: [ASSENTE] }));
  assert.equal(s.motivo, 'chiave-tpm-registrata');
  // controllo: senza il file il ripiego resta giusto
  assert.equal((await scegli(cartella(), tpmFinto({ errori: [ASSENTE] }))).stato, 'firmatore-software');
});

test('R2-b: scriviAtomico fa fsync del temporaneo prima del rename', async () => {
  const eventi = [];
  const { fsyncSync, renameSync } = fs;
  fs.fsyncSync = (fd) => { eventi.push('fsync'); return fsyncSync(fd); };
  fs.renameSync = (a, b) => { eventi.push(`rename:${String(a).endsWith('.tmp')}`); return renameSync(a, b); };
  syncBuiltinESMExports();
  try {
    const dati = cartella();
    assert.equal((await scegli(dati, tpmFinto())).stato, 'tpm');
    assert.equal(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati).length, 1);
  } finally {
    fs.fsyncSync = fsyncSync;
    fs.renameSync = renameSync;
    syncBuiltinESMExports();
  }
  assert.deepEqual(eventi, ['fsync', 'rename:true']);
});

test('R3: SystemRoot non assoluto ⇒ C:\\Windows', () => {
  const serie = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  for (const radice of ['finto', '.\\Windows', '..\\x', 'Windows\\', 'C:Windows']) {
    assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: radice }), serie, radice);
  }
  assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: 'D:\\Win' }), 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(FIRMATORE.percorsoDiPowershell({ SystemRoot: '\\\\server\\win' }), serie, 'giro 5, F2: UNC rifiutato');
});

const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
test('R4: la custodia si controlla anche alla CREAZIONE (Fai vera, ApriChiave finta, nessun TPM)', { skip: process.platform !== 'win32' || !existsSync(PS) }, () => {
  const t = readFileSync(PS1, 'utf8');
  // prima di far girare Fai: senza la cucitura ApriChiave toccherebbe il TPM vero
  assert.ok(/^function ApriChiave\(/mu.test(t), 'il .ps1 apre e crea la chiave solo in ApriChiave');
  assert.doesNotMatch(t.slice(t.indexOf('function Fai')), /\[Security\.Cryptography\.CngKey\]::/u, 'Fai non chiama CNG direttamente');
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
$errori = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${fileURLToPath(PS1)}', [ref]$null, [ref]$errori)
if ($errori.Count) { throw ("il .ps1 non si legge: " + ($errori -join "; ")) }
foreach ($nomeF in @('Hresult', 'ControllaCustodia', 'Fai')) {
  $f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $nomeF }, $true)[0]
  # giro 7: il cancello «CNG vero rimasto» ferma il generatore
  if ($f.Extent.Text -match 'CngKey\]|CngProvider|CngKeyCreationParameters|NCrypt|Add-Type|DllImport|ProviderHandle') { throw "CNG vero rimasto in $($f.Name)" }
  . ([ScriptBlock]::Create($f.Extent.Text))
}
function Finta($politica, $impl) {
  $o = [pscustomobject]@{ ExportPolicy = $politica; Provider = [pscustomobject]@{ Provider = 'Microsoft Platform Crypto Provider' }; Impl = $impl }
  $o | Add-Member -MemberType ScriptMethod -Name GetProperty -Value { param($n, $x) [pscustomobject]@{ V = [BitConverter]::GetBytes([uint32]$this.Impl) } | Add-Member -MemberType ScriptMethod -Name GetValue -Value { $this.V } -PassThru }
  $o | Add-Member -MemberType ScriptMethod -Name Export -Value { param($fmt) [byte[]](1..72) }
  $o | Add-Member -MemberType ScriptMethod -Name Dispose -Value { }
  return $o
}
$script:prossima = $null
function ImplDelFornitore($k) { return $null }
function ApriChiave([string]$nome, [bool]$crea) { return $script:prossima }
$N = [Security.Cryptography.CngExportPolicies]::None
$A = [Security.Cryptography.CngExportPolicies]::AllowExport
$casi = @(
  @{ k = (Finta $A 1); creata = $true }, @{ k = (Finta $N 2); creata = $true }, @{ k = (Finta $N 1); creata = $true },
  @{ k = (Finta $A 1); creata = $false }, @{ k = (Finta $N 1); creata = $false }
)
$r = foreach ($c in $casi) { $script:prossima = $c; $x = Fai 'crea' 'TALOS-Prova' ''; if ($x.ok) { 'ok:' + $x.creata } else { $x.codice } }
[Console]::Out.Write(($r -join ','))
`;
  const file = join(cartella(), 'r4.ps1');
  writeFileSync(file, script);
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60_000, windowsHide: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'chiave-esportabile,chiave-non-nel-tpm,ok:True,chiave-esportabile,ok:False');
});

test('R7 (superata dal giro 5, F1): ControllaCustodia confronta il fornitore; restano ExportPolicy e Impl Type', () => {
  const t = readFileSync(PS1, 'utf8');
  const funzione = t.slice(t.indexOf('function ControllaCustodia'), t.indexOf('function ApriChiave') > 0 ? t.indexOf('function ApriChiave') : t.indexOf('function Fai'));
  assert.match(funzione, /Provider\.Provider/u);
  assert.match(funzione, /ExportPolicy -ne/u);
  assert.match(funzione, /'Impl Type'/u);
});
