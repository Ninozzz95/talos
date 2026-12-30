/*
 * EV firmatore, cure del giudice sulla verifica avversaria 4 di 3eb036cf8:
 *  D0 nessuna prova arriva al Platform Crypto Provider vero: ApriChiave del .ps1 apre CNG solo con TALOS_FIRMATORE_CNG=consentito
 *     e, sotto TALOS_TEST_PROFILE=1, solo con l esplicito TALOS_FIRMATORE_TPM_VERO=1 (anche se la variabile arriva da fuori);
 *     firmatore.mjs la mette solo fuori dal profilo di prova (o con TALOS_FIRMATORE_TPM_VERO=1) e toglie quella ereditata;
 *  F1 ControllaCustodia rifiuta un fornitore diverso dal Platform Crypto Provider e un «Impl Type» che non risponde;
 *  F2 SystemRoot solo locale, con lettera di unità, assoluto, senza `..`, senza UNC né `\\?\`;
 *  F3 un TPM che ha risposto (anche «non pronto») lascia il segno nel registro: dopo, «assente» è tpm-errore;
 *  F4 un registro vuoto `{"chiavi":[]}` vale «TPM visto»; un .tmp orfano del registro senza registro è tpm-errore;
 *  M19 Fai rende `chiave-assente` per firma ed esporta quando ApriChiave non trova la chiave.
 * Il TPM vero non si tocca MAI: il .ps1 gira solo a pezzi (AST) con CNG sostituito da un finto che conta le chiamate.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const SOLO_WINDOWS = { skip: process.platform !== 'win32' || !existsSync(PS) };
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure5-'));
// giro 6, C2: anche NODE_TEST_CONTEXT, che ora vale come profilo di prova
const VARIABILI_D0 = ['TALOS_FIRMATORE_CNG', 'TALOS_FIRMATORE_TPM_VERO', 'TALOS_TEST_PROFILE', 'NODE_TEST_CONTEXT'];
/** L ambiente del powershell di prova: senza le tre variabili di D0 (le mette lo script, caso per caso). */
const ambientePulito = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !VARIABILI_D0.includes(k.toUpperCase()))), TALOS_PROVA_ISOLATA: '1' });

/** Le funzioni del .ps1 estratte con l AST; CNG riscritto sul finto [Finto] che conta. Si ferma se resta un CNG vero. */
function pezziDelPs1(nomi) {
  const t = readFileSync(PS1, 'utf8');
  const pezzi = nomi.map((n) => {
    const i = t.indexOf(`function ${n}(`) >= 0 ? t.indexOf(`function ${n}(`) : t.indexOf(`function ${n} {`);
    assert.ok(i >= 0, `${n} nel .ps1`);
    return i;
  });
  void pezzi;
  return `
$errori = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${fileURLToPath(PS1)}', [ref]$null, [ref]$errori)
if ($errori.Count) { throw ("il .ps1 non si legge: " + ($errori -join "; ")) }
foreach ($nomeF in @(${nomi.map((n) => `'${n}'`).join(', ')})) {
  $f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $nomeF }, $true)[0]
  if ($null -eq $f) { throw "manca $nomeF" }
  $testo = $f.Extent.Text.Replace('New-Object Security.Cryptography.CngProvider(', '[Finto]::Prov(').Replace('[Security.Cryptography.CngKey]::', '[Finto]::').Replace('New-Object Security.Cryptography.CngKeyCreationParameters', '[Finto]::Parametri()')
  if ($testo -match 'CngKey\\]|CngProvider|CngKeyCreationParameters|NCrypt|Add-Type') { throw "CNG vero rimasto in $nomeF" }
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
  static [object] Create([object]$a, [string]$b, [object]$c) { [Finto]::n = [Finto]::n + 1; return [pscustomobject]@{ ExportPolicy = 'AllowExport' } }
  static [object] Parametri() { [Finto]::n = [Finto]::n + 1; return [pscustomobject]@{ Provider = $null; ExportPolicy = $null; KeyUsage = $null } }
}
`;
function eseguiPs(nome, corpo) {
  const file = join(cartella(), `${nome}.ps1`);
  writeFileSync(file, `$ErrorActionPreference = 'Stop'\nAdd-Type -AssemblyName System.Core\n${corpo}`);
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60_000, windowsHide: true, env: ambientePulito() });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

// ---------------------------------------------------------------- D0
test('D0-a: ApriChiave e Fai del .ps1 senza il consenso falliscono PRIMA di CNG (finto che conta, mai il vero)', SOLO_WINDOWS, () => {
  const t = readFileSync(PS1, 'utf8');
  const apri = t.slice(t.indexOf('function ApriChiave('), t.indexOf('function Fai('));
  assert.match(apri, /TALOS_FIRMATORE_CNG|CngConsentito/u, 'ApriChiave controlla il consenso');
  const nomi = ['Hresult', 'ControllaCustodia', 'ApriChiave', 'Fai'];
  if (/^function CngConsentito/mu.test(t)) nomi.unshift('CngConsentito');
  const casi = [
    // [TALOS_FIRMATORE_CNG, TALOS_TEST_PROFILE, TALOS_FIRMATORE_TPM_VERO, azione]
    ['', '', '', 'crea'], ['', '', '', 'firma'], ['', '', '', 'esporta'], ['', '', '', 'cancella'],
    ['Consentito', '', '', 'crea'], ['si', '', '', 'crea'],
    ['consentito', '1', '', 'crea'], ['consentito', '1', '', 'firma'], ['consentito', '1', '0', 'crea'],
    ['consentito', '1', '1', 'crea'], ['consentito', '', '', 'crea'], ['consentito', '0', '', 'firma'],
  ];
  const righe = casi.map(([c, p, v, a]) => `
$env:TALOS_FIRMATORE_CNG = '${c}'; $env:TALOS_TEST_PROFILE = '${p}'; $env:TALOS_FIRMATORE_TPM_VERO = '${v}'
[Finto]::n = 0; $x = Fai '${a}' 'TALOS-Prova' 'AA=='; $out += ('{0}:{1}' -f $x.codice, [Finto]::n)`).join('');
  const diretta = `
$env:TALOS_FIRMATORE_CNG = ''; $env:TALOS_TEST_PROFILE = ''; [Finto]::n = 0
try { $null = ApriChiave 'TALOS-Prova' $true; $out += 'diretta-aperta' } catch { $out += ('diretta:{0}:{1}' -f ($_.Exception.Message -clike 'cng-non-consentito*'), [Finto]::n) }`;
  const uscita = eseguiPs('d0a', `${FINTO_CNG}${pezziDelPs1(nomi)}$out = @()${righe}${diretta}\n[Console]::Out.Write(($out -join ','))`).split(',');
  const rifiuti = uscita.slice(0, 9);
  for (const [i, r] of rifiuti.entries()) assert.equal(r, 'cng-non-consentito:0', `caso ${i} ${casi[i].join('|')}`);
  // il contrario: col consenso (e fuori dal profilo di prova, o con TPM_VERO=1) si arriva al finto, mai oltre
  for (const [i, r] of uscita.slice(9, 12).entries()) assert.ok(Number(r.split(':')[1]) > 0, `caso ${9 + i}: ${r}`);
  assert.equal(uscita[12], 'diretta:True:0');
});

test('D0-b: firmatore.mjs dà il consenso all aiutante solo fuori dal profilo di prova o con TALOS_FIRMATORE_TPM_VERO=1', () => {
  const amb = FIRMATORE.ambienteDellAiutante;
  assert.equal(typeof amb, 'function');
  const v = (e) => Object.entries(amb(e)).filter(([k]) => k.toUpperCase() === 'TALOS_FIRMATORE_CNG').map(([, x]) => x);
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '1' }), []);
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '1', TALOS_FIRMATORE_CNG: 'consentito' }), [], 'ereditata: si toglie');
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '1', talos_firmatore_cng: 'consentito' }), [], 'ereditata in minuscolo: si toglie');
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '1', TALOS_FIRMATORE_TPM_VERO: '0' }), []);
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '1', TALOS_FIRMATORE_TPM_VERO: '1' }), ['consentito']);
  assert.deepEqual(v({}), ['consentito']);
  assert.deepEqual(v({ TALOS_TEST_PROFILE: '0', TALOS_FIRMATORE_CNG: 'no' }), ['consentito']);
  assert.equal(amb({ PATH: 'x', TALOS_TEST_PROFILE: '1' }).PATH, 'x', 'il resto dell ambiente resta');
});

test('D0-c: l aiutante avviato sotto il profilo di prova non riceve il consenso, nemmeno se è nell ambiente del padre', async () => {
  const dir = cartella();
  const finto = join(dir, 'aiutante.mjs');
  writeFileSync(finto, `import readline from 'node:readline';
readline.createInterface({ input: process.stdin }).on('line', (l) => { const q = JSON.parse(l);
  process.stdout.write(JSON.stringify({ id: q.id, ok: true, valore: process.env.TALOS_FIRMATORE_CNG ?? 'assente' }) + '\\n'); });\n`);
  const salvate = Object.fromEntries(VARIABILI_D0.map((k) => [k, process.env[k]]));
  const prova = async (p, v) => {
    process.env.TALOS_FIRMATORE_CNG = 'consentito';
    process.env.TALOS_TEST_PROFILE = p;
    process.env.TALOS_FIRMATORE_TPM_VERO = v;
    delete process.env.NODE_TEST_CONTEXT;
    const a = FIRMATORE.creaAiutanteWindows({ comando: process.execPath, argomenti: [finto] });
    try { return (await a.esegui('firma', { nome: 'TALOS-Prova', ingresso: 'AA==' })).valore; } finally { a.chiudi(); }
  };
  try {
    assert.equal(await prova('1', ''), 'assente');
    assert.equal(await prova('1', '1'), 'consentito');
    assert.equal(await prova('', ''), 'consentito');
  } finally {
    for (const [k, x] of Object.entries(salvate)) { if (x === undefined) delete process.env[k]; else process.env[k] = x; }
  }
});

/**
 * Giro 7: chiama l aiutante VERO chi usa eseguiAiutanteWindows, o chi chiama creaAiutanteWindows senza un `comando:` suo
 * (anche con altre opzioni, es. `creaAiutanteWindows({ tempoMassimoMs: 10_000 })`: il comando di serie è powershell.exe).
 */
function chiamaLAiutanteVero(testo) {
  if (/eseguiAiutanteWindows/u.test(testo)) return true;
  for (const m of testo.matchAll(/creaAiutanteWindows\s*\(/gu)) {
    let livello = 1;
    let i = m.index + m[0].length;
    for (; i < testo.length && livello > 0; i += 1) livello += testo[i] === '(' ? 1 : testo[i] === ')' ? -1 : 0;
    // giro 8: solo `comando: process.execPath` (node) conta come finto; `comando: undefined`, `comando: null`,
    // `comando: powershell` o la forma corta `{ comando }` lasciano il powershell.exe di serie o non si vedono.
    if (!/\bcomando\s*:\s*process\.execPath\b/u.test(testo.slice(m.index + m[0].length, i))) return true;
  }
  return false;
}

test('D0-d-mutante: la guardia vede creaAiutanteWindows con opzioni ma senza comando (la vecchia regola no)', () => {
  const vecchia = (s) => /eseguiAiutanteWindows|creaAiutanteWindows\(\s*\)/u.test(s);
  const sfuggita = 'const a = FIRMATORE.creaAiutanteWindows({ tempoMassimoMs: 10_000 });';
  assert.equal(vecchia(sfuggita), false, 'la regola del giro 6 la lasciava passare');
  assert.equal(chiamaLAiutanteVero(sfuggita), true);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows()'), true);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows({ argomenti: f(x), tempoMassimoMs: g(1) })'), true);
  assert.equal(chiamaLAiutanteVero('await eseguiAiutanteWindows(\'crea\')'), true);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows({ comando: process.execPath, argomenti: [f(1)], tempoMassimoMs: 10 })'), false);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows({ argomenti: [x], comando: process.execPath })'), false);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows({ comando: process.execPath }); creaAiutanteWindows({ tempoMassimoMs: 1 })'), true);
  // giro 8: la guardia non si fa ingannare da un comando che non è node
  for (const s of ['creaAiutanteWindows({ comando: undefined })', 'creaAiutanteWindows({ comando: null, argomenti: [] })',
    'creaAiutanteWindows({ comando })', "creaAiutanteWindows({ comando: 'powershell.exe' })", 'creaAiutanteWindows({ comando: process.execPathVero })',
    'creaAiutanteWindows({ comando : undefined, tempoMassimoMs: 1 })']) assert.equal(chiamaLAiutanteVero(s), true, s);
  assert.equal(chiamaLAiutanteVero('creaAiutanteWindows({ comando:process.execPath })'), false);
});

test('D0-d: nessuna prova chiama l aiutante vero, tranne EVT-LIVE dietro TALOS_FIRMATORE_TPM_VERO=1', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const chi = readdirSync(dir).filter((f) => f.endsWith('.mjs') && f !== 'evoluzione-firmatore-cure-5.test.mjs')
    .filter((f) => chiamaLAiutanteVero(readFileSync(join(dir, f), 'utf8')));
  assert.deepEqual(chi, ['evoluzione-firmatore.test.mjs']);
  assert.match(readFileSync(join(dir, chi[0]), 'utf8'), /skip: process\.env\.TALOS_FIRMATORE_TPM_VERO === '1' \? false/u);
});

// ---------------------------------------------------------------- F1
const FINTA_CHIAVE = `
function Finta($politica, $fornitore, $impl) {
  $o = [pscustomobject]@{ ExportPolicy = $politica; Fornitore = $fornitore; Impl = $impl }
  $o | Add-Member -MemberType ScriptProperty -Name Provider -Value { if ($this.Fornitore -eq 'LANCIA') { throw 'fornitore' }; [pscustomobject]@{ Provider = $this.Fornitore } }
  $o | Add-Member -MemberType ScriptMethod -Name GetProperty -Value { param($n, $x) if ($null -eq $this.Impl) { throw 'non supportata' }; [pscustomobject]@{ V = [BitConverter]::GetBytes([uint32]$this.Impl) } | Add-Member -MemberType ScriptMethod -Name GetValue -Value { $this.V } -PassThru }
  $o | Add-Member -MemberType ScriptMethod -Name Export -Value { param($fmt) [byte[]](1..72) }
  $o | Add-Member -MemberType ScriptMethod -Name Dispose -Value { }
  return $o
}
$N = [Security.Cryptography.CngExportPolicies]::None
$PCP = 'Microsoft Platform Crypto Provider'
$SW = 'Microsoft Software Key Storage Provider'
$script:prossima = $null
function ApriChiave([string]$nome, [bool]$crea) { $script:chiesta = $crea; return $script:prossima }
`;
test('F1: fornitore diverso dal Platform Crypto Provider o «Impl Type» muto = rifiuto, alla creazione e alla riapertura', SOLO_WINDOWS, () => {
  const t = readFileSync(PS1, 'utf8');
  assert.doesNotMatch(t.slice(t.indexOf('function Fai(')), /\[Security\.Cryptography\.CngKey\]::|CngProvider\(/u, 'Fai non chiama CNG direttamente');
  const uscita = eseguiPs('f1', `${pezziDelPs1(['Hresult', 'ControllaCustodia', 'Fai'])}${FINTA_CHIAVE}
$casi = @((Finta $N $PCP 1), (Finta $N $SW 1), (Finta $N $PCP $null), (Finta $N 'LANCIA' 1), (Finta $N '' 1), (Finta $N 'microsoft platform crypto provider' 1))
$r = foreach ($creata in @($true, $false)) { foreach ($c in $casi) { $script:prossima = @{ k = $c; creata = $creata }; $x = Fai 'crea' 'TALOS-Prova' ''; if ($x.ok) { 'ok' } else { $x.codice } } }
[Console]::Out.Write(($r -join ','))`);
  const attesa = 'ok,chiave-non-nel-tpm,impl-tipo-muto,chiave-non-nel-tpm,chiave-non-nel-tpm,chiave-non-nel-tpm'; // giro 6, C1
  assert.equal(uscita, `${attesa},${attesa}`);
});

// ---------------------------------------------------------------- M19
test('M19: firma ed esporta senza la chiave rendono chiave-assente (ApriChiave chiesta senza creare)', SOLO_WINDOWS, () => {
  const uscita = eseguiPs('m19', `${pezziDelPs1(['Hresult', 'ControllaCustodia', 'Fai'])}${FINTA_CHIAVE}
$r = foreach ($a in @('firma', 'esporta', 'cancella')) { $script:prossima = $null; $script:chiesta = $null; $x = Fai $a 'TALOS-Prova' 'AA=='; '{0}:{1}:{2}' -f $x.ok, $x.codice, $script:chiesta }
[Console]::Out.Write(($r -join ','))`);
  assert.equal(uscita, 'False:chiave-assente:False,False:chiave-assente:False,False:chiave-assente:False');
});

// ---------------------------------------------------------------- F2
test('F2: SystemRoot solo locale, con lettera, assoluto, senza `..`, senza UNC', () => {
  const serie = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const p = (SystemRoot) => FIRMATORE.percorsoDiPowershell({ SystemRoot });
  for (const brutto of ['\\\\server\\win', '\\\\?\\C:\\Windows', '\\\\.\\C:\\Windows', 'C:\\Windows\\..\\Temp', 'C:\\..', 'C:/Windows/../Temp', '\\Windows', '/Windows', 'C:Windows', '1:\\Windows', 'C:\\Windows\\...x']) {
    assert.equal(p(brutto), serie, brutto);
  }
  // accettati: un unità diversa da C: (Windows può stare su D:), e la barra normale
  assert.equal(p('D:\\Win'), 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(p('C:\\WINDOWS'), 'C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
});

// ---------------------------------------------------------------- F3, F4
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
  return { esegui, chiamate };
}
const scegli = (dati, finto) => FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const ASSENTE = { ok: false, codice: 'cng', hresult: '0x80090035' };
const NON_PRONTO = { ok: false, codice: 'cng', hresult: '0x80290401' };
const REGISTRO = 'chiavi-tpm-di-questo-pc.json';

test('F3: «non pronto» in un apertura, poi «assente» in un altra: tpm-errore, nessuna seconda identità', async () => {
  for (const prima of [[NON_PRONTO, NON_PRONTO, NON_PRONTO], [{ ok: false, codice: 'cng', hresult: '0x80090030' }, { ok: false, codice: 'tempo-scaduto' }, { ok: false, codice: 'tempo-scaduto' }], [{ ok: false, codice: 'chiave-esportabile' }]]) {
    const dati = cartella();
    const uno = await scegli(dati, tpmFinto(prima));
    assert.equal(uno.stato, 'tpm-errore');
    assert.ok(existsSync(join(dati, 'evoluzione', REGISTRO)), 'il segno «TPM visto» è scritto');
    const due = tpmFinto([ASSENTE]);
    const s = await scegli(dati, due);
    assert.equal(s.stato, 'tpm-errore', prima[0].hresult ?? prima[0].codice);
    assert.equal(s.motivo, 'tpm-visto');
    assert.ok(!due.chiamate.includes('proteggi'));
    assert.ok(!softwareScritto(dati));
    // al ritorno del TPM: una sola identità, quella TPM
    const tre = await scegli(dati, tpmFinto());
    assert.equal(tre.stato, 'tpm');
    assert.deepEqual(FIRMATORE.leggiChiaviTpmDiQuestoPC(dati), [tre.firmatore.chiave]);
  }
  // controllo: un PC che il TPM non l ha mai visto ripiega ancora; tempo scaduto da solo non è un segno
  const mai = cartella();
  assert.equal((await scegli(mai, tpmFinto([ASSENTE]))).stato, 'firmatore-software');
  const scaduto = cartella();
  await scegli(scaduto, tpmFinto([{ ok: false, codice: 'tempo-scaduto' }, { ok: false, codice: 'tempo-scaduto' }, { ok: false, codice: 'tempo-scaduto' }]));
  assert.ok(!existsSync(join(scaduto, 'evoluzione', REGISTRO)));
});

test('F4: registro vuoto ma presente = TPM visto; .tmp orfano senza registro = tpm-errore', async () => {
  for (const testo of ['{"chiavi":[]}', '{"versione":1,"tpmVisto":true,"chiavi":[]}\n']) {
    const dati = cartella();
    mkdirSync(join(dati, 'evoluzione'), { recursive: true });
    writeFileSync(join(dati, 'evoluzione', REGISTRO), testo);
    const finto = tpmFinto([ASSENTE]);
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', testo);
    assert.equal(s.motivo, 'tpm-visto');
    assert.ok(!softwareScritto(dati) && !finto.chiamate.includes('proteggi'));
  }
  for (const tmp of ['{"versione":1,"chiavi":["dispositivo:x"]}', '\0\0\0', '']) {
    const dati = cartella();
    mkdirSync(join(dati, 'evoluzione'), { recursive: true });
    writeFileSync(join(dati, 'evoluzione', `${REGISTRO}.4242.tmp`), tmp);
    const finto = tpmFinto([ASSENTE]);
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', JSON.stringify(tmp));
    assert.equal(s.motivo, 'registro-tpm-interrotto');
    assert.ok(!softwareScritto(dati) && !finto.chiamate.includes('proteggi'));
  }
  // controllo: un .tmp di un ALTRO file (il software) non conta
  const altro = cartella();
  mkdirSync(join(altro, 'evoluzione'), { recursive: true });
  writeFileSync(join(altro, 'evoluzione', 'firmatore-software.json.4242.tmp'), '');
  assert.equal((await scegli(altro, tpmFinto([ASSENTE]))).stato, 'firmatore-software');
});
