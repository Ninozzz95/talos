/*
 * EV firmatore, giro 7 (cure del giudice sulla verifica del giro 6). Nessuna prova tocca il TPM vero: firmatore.mjs solo con
 * `esegui` finto; il .ps1 solo a pezzi estratti con l AST, con NCrypt e la maniglia del fornitore riscritti su finti che contano,
 * e col cancello «CNG vero rimasto» che ferma il generatore.
 *  G1 (ALTA) il segno «TPM visto» e il rifiuto di custodia non chiudono fuori per sempre: avviso con la via d uscita,
 *     `azzeraSegnoTpm` con conferma obbligatoria, ripiego software SOLO scelto dall utente, «riprova».
 *  G2 il guardiano dei server di prova: se il firmatore diventa raggiungibile da server.mjs, ogni prova che avvia server.mjs
 *     passa TALOS_TEST_PROFILE=1 (giudice v3917: un ambiente minimo non è un consenso al CNG vero).
 *  G3 i mutanti vivi del giro 6: N3, N4, N5 (ImplDelFornitore ESEGUITA con un NCrypt finto) e N26 (errore contro registrato).
 *  G4 i bassi: 0x80070005, «cng» senza HRESULT, l eccezione e l HRESULT come numero segnano; profilo di prova detto com è.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as FIRMATORE from '../src/evoluzione/firmatore.mjs';

const PS1 = new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url);
const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const SOLO_WINDOWS = { skip: process.platform !== 'win32' || !existsSync(PS) };
const cartella = () => mkdtempSync(join(tmpdir(), 'ev-cure7-'));
const VARIABILI = ['TALOS_FIRMATORE_CNG', 'TALOS_FIRMATORE_TPM_VERO', 'TALOS_TEST_PROFILE', 'NODE_TEST_CONTEXT'];
const senzaVariabili = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !VARIABILI.includes(k.toUpperCase()))), TALOS_PROVA_ISOLATA: '1' });

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64');
}
/** Un aiutante finto: le risposte in coda per «crea» (una funzione ⇒ lancia), poi OK; DPAPI finto che ricorda. */
function tpmFinto(errori = []) {
  const chiamate = [];
  const coda = [...errori];
  const coppia = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const esegui = async (azione, o = {}) => {
    chiamate.push(azione);
    if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`DPAPI:${o.ingresso}`).toString('base64') };
    if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(6) };
    if (coda.length) { const r = coda.shift(); if (typeof r === 'function') r(); return r; }
    if (azione === 'crea') return { ok: true, creata: true, pubblica: blobDi(coppia.publicKey) };
    return { ok: false, codice: 'errore' };
  };
  return { esegui, chiamate, coppia };
}
const scegli = (dati, finto) => FIRMATORE.scegliFirmatore({ cartellaDati: dati, esegui: finto.esegui, piattaforma: 'win32', attesaMs: 1 });
const registro = (dati) => join(dati, 'evoluzione', 'chiavi-tpm-di-questo-pc.json');
const letto = (dati) => JSON.parse(readFileSync(registro(dati), 'utf8'));
const softwareScritto = (dati) => existsSync(join(dati, 'evoluzione', 'firmatore-software.json'));
const ASSENTE = { ok: false, codice: 'cng', hresult: '0x80090035' };
const RIFIUTI = [{ ok: false, codice: 'chiave-non-nel-tpm' }, { ok: false, codice: 'impl-tipo-muto' }];
const azzera = (dati, scelta) => FIRMATORE.azzeraSegnoTpm({ cartellaDati: dati, scelta, conferma: true });

// ---------------------------------------------------------------- G1
test('G1-a: il rifiuto di custodia dice cosa succede e la via d uscita (inglese prima), mai il ripiego da solo', async () => {
  for (const rifiuto of RIFIUTI) {
    const dati = cartella();
    const finto = tpmFinto([rifiuto]);
    const s = await scegli(dati, finto);
    assert.equal(s.stato, 'tpm-errore', rifiuto.codice);
    assert.equal(s.motivo, 'chiave-tpm-rifiutata');
    assert.equal(s.causa, rifiuto.codice);
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_RIFIUTATO);
    assert.deepEqual(Object.keys(s.avviso), ['en', 'it']);
    assert.match(s.avviso.en, /TPM key refused.*will not switch to a weaker key by itself.*try the TPM again, or use the software signer/su);
    assert.match(s.avviso.it, /Chiave TPM rifiutata.*non passa da solo a una chiave più debole.*riprovare il TPM, oppure usare il firmatore software/su);
    assert.deepEqual(s.scelte, ['riprova', 'software']);
    assert.equal(s.firmatore, null);
    assert.deepEqual(finto.chiamate, ['crea']);
    assert.ok(!softwareScritto(dati));
  }
});

test('G1-b: azzeraSegnoTpm senza conferma (o con una conferma che non è true) rifiuta col suo codice e non scrive niente', async () => {
  const dati = cartella();
  await scegli(dati, tpmFinto([RIFIUTI[0]]));
  const prima = readFileSync(registro(dati), 'utf8');
  for (const conferma of [undefined, false, 'true', 1, 'yes', {}]) {
    assert.throws(() => FIRMATORE.azzeraSegnoTpm({ cartellaDati: dati, scelta: 'software', conferma }),
      (e) => e instanceof FIRMATORE.ErroreDelFirmatore && e.codice === 'conferma-mancante', String(conferma));
  }
  assert.throws(() => FIRMATORE.azzeraSegnoTpm(), (e) => e instanceof FIRMATORE.ErroreDelFirmatore && e.codice === 'conferma-mancante');
  for (const scelta of [undefined, 'Software', 'tpm', '']) {
    assert.throws(() => FIRMATORE.azzeraSegnoTpm({ cartellaDati: dati, scelta, conferma: true }),
      (e) => e instanceof FIRMATORE.ErroreDelFirmatore && e.codice === 'scelta-non-valida', String(scelta));
  }
  assert.throws(() => FIRMATORE.azzeraSegnoTpm({ cartellaDati: '', scelta: 'software', conferma: true }), TypeError);
  assert.equal(readFileSync(registro(dati), 'utf8'), prima);
  const s = await scegli(dati, tpmFinto([RIFIUTI[0]]));
  assert.equal(s.stato, 'tpm-errore');
  assert.ok(!softwareScritto(dati));
});

// giro 8 (V25): la scelta sta in memoria per questo avvio, mai nel registro; il TPM si prova sempre per primo
test('G1-c: con conferma e «software» dopo il rifiuto parte il ripiego scelto, detto ogni volta, e il TPM si prova prima', async () => {
  for (const rifiuto of RIFIUTI) {
    const dati = cartella();
    await scegli(dati, tpmFinto([rifiuto]));
    assert.deepEqual(azzera(dati, 'software'), { scelta: 'software' });
    assert.equal(existsSync(registro(dati)) ? letto(dati).sceltaUtente : undefined, undefined, 'niente scelta nel file');
    assert.deepEqual(existsSync(join(dati, 'evoluzione')) ? readdirSync(join(dati, 'evoluzione')).filter((n) => n.endsWith('.tmp')) : [], [], 'nessuna scrittura');
    assert.equal(FIRMATORE.statoRegistroTpm(dati).scelta, undefined);
    const uno = tpmFinto([rifiuto]);
    const s = await scegli(dati, uno);
    assert.equal(s.stato, 'firmatore-software', rifiuto.codice);
    assert.equal(s.motivo, 'ripiego-scelto');
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_SOFTWARE_SCELTO);
    assert.match(s.avviso.en, /chosen by you/u);
    assert.equal(s.firmatore.custodia, 'software');
    assert.deepEqual(uno.chiamate, ['crea', 'proteggi'], 'prima il TPM, poi il software scelto');
    const due = tpmFinto([rifiuto]);
    const t = await scegli(dati, due);
    assert.equal(t.stato, 'firmatore-software');
    assert.deepEqual(t.avviso, FIRMATORE.AVVISO_SOFTWARE_SCELTO);
    assert.equal(t.firmatore.chiave, s.firmatore.chiave, 'la stessa chiave software');
    assert.deepEqual(due.chiamate, ['crea', 'svela']);
  }
});

test('G1-d: «riprova» riprova il TPM: buono ⇒ TPM e la scelta sparisce; rifiuto o assenza ⇒ mai il software', async () => {
  const buono = cartella();
  await scegli(buono, tpmFinto([RIFIUTI[1]]));
  azzera(buono, 'riprova');
  assert.equal(FIRMATORE.statoRegistroTpm(buono).scelta, undefined, 'giro 8: la scelta non sta nel file');
  const f = tpmFinto();
  const s = await scegli(buono, f);
  assert.equal(s.stato, 'tpm');
  assert.deepEqual(f.chiamate, ['crea']);
  assert.deepEqual(letto(buono).chiavi, [s.firmatore.chiave]);
  assert.equal(letto(buono).sceltaUtente, undefined);

  const ancora = cartella();
  await scegli(ancora, tpmFinto([RIFIUTI[0]]));
  azzera(ancora, 'riprova');
  const r = await scegli(ancora, tpmFinto([RIFIUTI[0]]));
  assert.equal(r.motivo, 'chiave-tpm-rifiutata');
  assert.deepEqual(r.avviso, FIRMATORE.AVVISO_TPM_RIFIUTATO);
  const a = tpmFinto([ASSENTE]);
  const t = await scegli(ancora, a);
  assert.equal(t.stato, 'tpm-errore');
  assert.equal(t.motivo, 'tpm-visto');
  assert.deepEqual(t.scelte, ['riprova', 'software'], 'anche il solo segno ha la via d uscita');
  assert.ok(!softwareScritto(ancora) && !a.chiamate.includes('proteggi'));
});

test('G1-e: col TPM che rifiuta, dieci avvii di fila non passano mai al software senza la scelta dell utente', async () => {
  const segnato = cartella();
  for (let i = 0; i < 10; i += 1) {
    const finto = tpmFinto([i % 2 ? ASSENTE : RIFIUTI[i % 4 === 0 ? 0 : 1]]);
    const s = await scegli(segnato, finto);
    assert.equal(s.stato, 'tpm-errore', `avvio ${i}`);
    assert.ok(!finto.chiamate.includes('proteggi') && !softwareScritto(segnato), `avvio ${i}`);
  }
});

test('G1-f: una scelta storta nel registro non è una scelta (niente ripiego), le chiavi già registrate restano', async () => {
  for (const sceltaUtente of ['Software', true, 'si', ['software'], null]) {
    const dati = cartella();
    mkdirSync(join(dati, 'evoluzione'), { recursive: true });
    writeFileSync(registro(dati), JSON.stringify({ versione: 1, tpmVisto: true, chiavi: [], sceltaUtente }));
    assert.equal(FIRMATORE.statoRegistroTpm(dati).scelta, undefined, String(sceltaUtente));
    const s = await scegli(dati, tpmFinto([ASSENTE]));
    assert.equal(s.stato, 'tpm-errore', String(sceltaUtente));
    assert.ok(!softwareScritto(dati));
  }
  const conChiave = cartella();
  const f = (await scegli(conChiave, tpmFinto())).firmatore;
  azzera(conChiave, 'riprova');
  assert.deepEqual(letto(conChiave).chiavi, [f.chiave]);
  assert.equal(letto(conChiave).tpmVisto, true);
});

// ---------------------------------------------------------------- G3: N26
test('N26: segno «TPM visto» + assente ⇒ AVVISO_TPM_VISTO (giro 8); chiave registrata + assente ⇒ AVVISO_TPM_REGISTRATO', async () => {
  const visto = cartella();
  await scegli(visto, tpmFinto([RIFIUTI[0]]));
  const s = await scegli(visto, tpmFinto([ASSENTE]));
  assert.equal(s.motivo, 'tpm-visto');
  assert.deepEqual(s.avviso, FIRMATORE.AVVISO_TPM_VISTO);
  assert.notDeepEqual(s.avviso, FIRMATORE.AVVISO_TPM_REGISTRATO);
  assert.doesNotMatch(s.avviso.en, /Restart TALOS/u, 'giro 8: riavviare non serve');
  const registrato = cartella();
  await scegli(registrato, tpmFinto());
  const t = await scegli(registrato, tpmFinto([ASSENTE]));
  assert.equal(t.motivo, 'chiave-tpm-registrata');
  assert.deepEqual(t.avviso, FIRMATORE.AVVISO_TPM_REGISTRATO);
  assert.notDeepEqual(t.avviso, FIRMATORE.AVVISO_TPM_ERRORE);
  assert.equal(t.scelte, undefined, 'con una chiave registrata niente scelta: una sola identità per PC');
});

// ---------------------------------------------------------------- G3: N3, N4, N5
const CANCELLO = 'CngKey\\]|CngProvider|CngKeyCreationParameters|NCrypt|Add-Type|DllImport|ProviderHandle';
test('N3-N5: ImplDelFornitore ESEGUITA con un NCrypt finto: risposte corte o lunghe ⇒ la chiave; chiamate = chiusure', SOLO_WINDOWS, () => {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
$errori = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${fileURLToPath(PS1)}', [ref]$null, [ref]$errori)
if ($errori.Count) { throw ("il .ps1 non si legge: " + ($errori -join "; ")) }
class NCFinto {
  static [int] $n = 4
  static [int] $ret = 0
  static [uint32] $val = 1
  static [int] $chiamate = 0
  static [int] Leggi([IntPtr]$h, [string]$p, [byte[]]$o, [int]$c, [ref]$r, [int]$f) {
    [NCFinto]::chiamate++
    [Array]::Copy([BitConverter]::GetBytes([NCFinto]::val), $o, 4)
    $r.Value = [NCFinto]::n
    return [NCFinto]::ret
  }
}
foreach ($nomeF in @('ImplDelFornitore', 'ControllaCustodia')) {
  $f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $nomeF }, $true)[0]
  if ($null -eq $f) { throw "manca $nomeF" }
  $righe = $f.Extent.Text -split "\`n" | ForEach-Object { if ($_ -match 'Add-Type') { "    throw 'TIPO-INTEROP-VIETATO'" } else { $_ } }
  $testo = ($righe -join "\`n").Replace('[TalosNCrypt]::NCryptGetProperty(', '[NCFinto]::Leggi(').Replace('TalosNCrypt', 'NCFinto').Replace('$k.ProviderHandle', '$k.ManigliaFinta')
  if ($testo -match '${CANCELLO}') { throw "CNG vero rimasto in $nomeF" }
  . ([ScriptBlock]::Create($testo))
}
$global:chiusi = 0
function Finta($implChiave) {
  $o = [pscustomobject]@{ ExportPolicy = [Security.Cryptography.CngExportPolicies]::None; Provider = [pscustomobject]@{ Provider = 'Microsoft Platform Crypto Provider' }; Impl = $implChiave }
  $o | Add-Member -MemberType ScriptProperty -Name ManigliaFinta -Value { $m = [pscustomobject]@{}; $m | Add-Member -MemberType ScriptMethod -Name DangerousGetHandle -Value { [IntPtr]::Zero }; $m | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $global:chiusi++ }; $m }
  $o | Add-Member -MemberType ScriptMethod -Name GetProperty -Value { param($n, $x) if ($null -eq $this.Impl) { throw 'non supportata' }; [pscustomobject]@{ V = [BitConverter]::GetBytes([uint32]$this.Impl) } | Add-Member -MemberType ScriptMethod -Name GetValue -Value { $this.V } -PassThru }
  return $o
}
$casi = @(
  @(4, 0, 1, 0), @(2, 0, 1, 0), @(2, 0, 1, 1), @(8, 0, 1, 0), @(8, 0, 1, $null), @(4, -2146893783, 1, 0), @(4, 0, 2, 1)
)
$r = foreach ($c in $casi) {
  [NCFinto]::n = $c[0]; [NCFinto]::ret = $c[1]; [NCFinto]::val = $c[2]
  $x = ControllaCustodia (Finta $c[3]); if ($null -eq $x) { 'ok' } else { $x }
}
[Console]::Out.Write((($r -join ',') + ';' + [NCFinto]::chiamate + ',' + $global:chiusi))
`;
  const file = join(cartella(), 'n3n5.ps1');
  writeFileSync(file, script);
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file],
    { encoding: 'utf8', timeout: 60_000, windowsHide: true, env: { ...senzaVariabili(), TALOS_TEST_PROFILE: '1' } });
  assert.equal(r.status, 0, r.stderr);
  // 4 byte buoni dal fornitore (1) ⇒ ok anche con la chiave a 0; corta o lunga ⇒ si legge la chiave; HRESULT ≠ 0 ⇒ la chiave;
  // il fornitore senza il bit hardware vince sulla chiave
  assert.equal(r.stdout.trim(), 'ok,chiave-non-nel-tpm,ok,chiave-non-nel-tpm,impl-tipo-muto,chiave-non-nel-tpm,chiave-non-nel-tpm;7,7');
});

test('N3-N5, controllo: il cancello vede il CNG vero nel pezzo NON riscritto (non è un cancello vuoto)', () => {
  const t = readFileSync(PS1, 'utf8');
  const impl = t.slice(t.indexOf('function ImplDelFornitore'), t.indexOf('function ControllaCustodia'));
  assert.match(impl, new RegExp(CANCELLO, 'u'));
  const riscritto = impl.split('\n').filter((r) => !/Add-Type/u.test(r)).join('\n')
    .replaceAll('[TalosNCrypt]::NCryptGetProperty(', '[NCFinto]::Leggi(').replaceAll('TalosNCrypt', 'NCFinto').replaceAll('$k.ProviderHandle', '$k.ManigliaFinta');
  assert.doesNotMatch(riscritto, new RegExp(CANCELLO, 'u'));
});

// ---------------------------------------------------------------- G4: i bassi
// giro 8, A12: 0x80070005 NON segna più (lo rende anche un PC senza TPM): prova in evoluzione-firmatore-cure-8
test('G4-a: «cng» senza HRESULT, l eccezione e l HRESULT come numero segnano il TPM: un assente dopo non va al software', async () => {
  const casi = [
    ['cng-senza-hresult', { ok: false, codice: 'cng' }],
    ['eccezione', () => { throw new Error('aiutante rotto'); }],
    ['non-pronto-numero-con-segno', { ok: false, codice: 'cng', hresult: -2146893776 }],
    ['non-pronto-numero-senza-segno', { ok: false, codice: 'cng', hresult: 0x80090030 }],
  ];
  for (const [nome, e] of casi) {
    const dati = cartella();
    const s = await scegli(dati, tpmFinto([e, e, e]));
    assert.equal(s.stato, 'tpm-errore', nome);
    assert.ok(existsSync(registro(dati)), `${nome}: il segno`);
    const due = tpmFinto([ASSENTE]);
    const t = await scegli(dati, due);
    assert.equal(t.motivo, 'tpm-visto', nome);
    assert.ok(!softwareScritto(dati) && !due.chiamate.includes('proteggi'), nome);
  }
});

test('G4-b: un HRESULT d assenza come numero (con o senza segno) è un assenza: ripiego software, detto', async () => {
  for (const hresult of [-2146893771, 0x80090035]) {
    const dati = cartella();
    const s = await scegli(dati, tpmFinto([{ ok: false, codice: 'cng', hresult }]));
    assert.equal(s.stato, 'firmatore-software', String(hresult));
    assert.deepEqual(s.avviso, FIRMATORE.AVVISO_FIRMATORE_SOFTWARE);
  }
  assert.equal(new FIRMATORE.ErroreDelFirmatore('x', '', { hresult: -2146893771 }).hresult, '0x80090035');
  assert.equal(new FIRMATORE.ErroreDelFirmatore('x', '', { hresult: 1.5 }).hresult, null);
  assert.equal(new FIRMATORE.ErroreDelFirmatore('x', '', { hresult: 0x1_0000_0000 }).hresult, null);
});

test('G4-c: sotto il profilo di prova (cng-non-consentito) l avviso dice la causa vera, una chiamata sola, nessun segno', async () => {
  const dati = cartella();
  const finto = tpmFinto([{ ok: false, codice: 'cng-non-consentito', dettaglio: 'profilo di prova' }]);
  const s = await scegli(dati, finto);
  assert.equal(s.stato, 'tpm-errore');
  assert.deepEqual(s.avviso, FIRMATORE.AVVISO_PROFILO_DI_PROVA);
  assert.match(s.avviso.en, /^Test mode/u);
  assert.deepEqual(finto.chiamate, ['crea']);
  assert.ok(!existsSync(registro(dati)));
});

// ---------------------------------------------------------------- G2: il guardiano dei server di prova
const RADICE = fileURLToPath(new URL('..', import.meta.url));
/** I file .mjs/.js raggiungibili da `inizio` per import relativi (statici, `export … from`, `import()` con stringa). */
function raggiungibili(inizio) {
  const visti = new Set();
  const coda = [resolve(inizio)];
  while (coda.length) {
    const f = coda.pop();
    if (visti.has(f) || !existsSync(f)) continue;
    visti.add(f);
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/gu)) {
      const dest = resolve(dirname(f), m[1]);
      if (/\.(?:mjs|js)$/u.test(dest)) coda.push(dest);
    }
  }
  return visti;
}
/** Avvia server.mjs e non mette TALOS_TEST_PROFILE a '1'. */
const avviaServerSenzaProfilo = (t) => /server\.mjs/u.test(t) && /\b(?:spawn|spawnSync|fork|execFile|execFileSync)\s*\(/u.test(t)
  && !/TALOS_TEST_PROFILE\s*[:=]\s*['"]1['"]/u.test(t);

test('G2: se il firmatore è raggiungibile da server.mjs, ogni prova che avvia server.mjs passa TALOS_TEST_PROFILE=1', () => {
  const visti = raggiungibili(join(RADICE, 'server.mjs'));
  assert.ok(visti.size > 50, `il cammino degli import non è vuoto (${visti.size})`);
  const firmatore = resolve(RADICE, 'src', 'evoluzione', 'firmatore.mjs');
  const dir = join(RADICE, 'tests');
  const colpevoli = readdirSync(dir).filter((f) => /\.(?:mjs|js)$/u.test(f)).filter((f) => avviaServerSenzaProfilo(readFileSync(join(dir, f), 'utf8')));
  if (visti.has(firmatore)) assert.deepEqual(colpevoli, [], 'il firmatore è nel server: queste prove avviano server.mjs senza TALOS_TEST_PROFILE=1');
});

test('G2, controllo: il cammino trova il firmatore per un import dinamico, e il rivelatore distingue', () => {
  const r = cartella();
  mkdirSync(join(r, 'src', 'evoluzione'), { recursive: true });
  writeFileSync(join(r, 'server.mjs'), "import { a } from './src/a.mjs';\n");
  writeFileSync(join(r, 'src', 'a.mjs'), "export const a = () => import('./b.mjs');\n");
  writeFileSync(join(r, 'src', 'b.mjs'), "export * from './evoluzione/firmatore.mjs';\n");
  writeFileSync(join(r, 'src', 'evoluzione', 'firmatore.mjs'), 'export {};\n');
  assert.ok(raggiungibili(join(r, 'server.mjs')).has(resolve(r, 'src', 'evoluzione', 'firmatore.mjs')));
  writeFileSync(join(r, 'src', 'b.mjs'), 'export {};\n');
  assert.ok(!raggiungibili(join(r, 'server.mjs')).has(resolve(r, 'src', 'evoluzione', 'firmatore.mjs')));
  // The name is joined here: these are samples, no server starts, and the guards that read this file as text must not count it as one that does.
  const SERVER = ['server', 'mjs'].join('.');
  assert.equal(avviaServerSenzaProfilo(`spawn(process.execPath, ['${SERVER}'], { env: { PORT: '0' } })`), true);
  assert.equal(avviaServerSenzaProfilo(`spawn(process.execPath, ['${SERVER}'], { env: { ...process.env } })`), true);
  assert.equal(avviaServerSenzaProfilo(`spawn(process.execPath, ['${SERVER}'], { env: { TALOS_TEST_PROFILE: '1' } })`), false);
  assert.equal(avviaServerSenzaProfilo("readFileSync('server.mjs')"), false);
});
