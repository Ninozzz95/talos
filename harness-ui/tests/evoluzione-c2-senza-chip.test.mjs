/* 0.2.10, point 3, judge 22/12: «check the key» looks and nothing else; the key in the chip and the software signature are born only
 * from their own choice. Everything goes through the real createHttpApp. The chip is ALWAYS a fake here: no real key, no Windows helper. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import * as FIRMATORE from '../src/evoluzione/firmatore.mjs'
import { _porteConLaCostante } from '../src/evoluzione/interruttore.mjs'
import { createHttpApp } from '../src/http-app.mjs'
import { ORIGINE_REMOTA } from '../src/origine-remota.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const GETTONE = 'a'.repeat(64)
const ROTTA = '/api/v1/creazioni/gestione/firmatore'
const IMPOSTAZIONI = '/api/v1/creazioni/gestione/impostazioni'
const SOFTWARE = 'firmatore-software.json', REGISTRO = 'chiavi-tpm-di-questo-pc.json'
const manca = hresult => ({ ok: false, codice: 'cng', hresult })
const SENZA_CHIP = manca('0x8028400F')
const OCCUPATO = manca('0x80090030')

function blobDi(publicKey) {
  const jwk = publicKey.export({ format: 'jwk' })
  return Buffer.concat([Buffer.from([0x45, 0x43, 0x53, 0x31, 32, 0, 0, 0]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64')
}
/** A fake chip: `guasto` answers every key request; `dentro` is the key it holds, or null. Only «crea» ever makes one. */
function chipFinto({ guasto = null, conChiave = false } = {}) {
  const nuova = () => generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const chip = { chiamate: [], guasto, dentro: conChiave ? nuova() : null, create: 0,
    async esegui(azione, o = {}) {
      chip.chiamate.push(azione)
      if (azione === 'proteggi') return { ok: true, valore: Buffer.from(`P:${o.ingresso}`).toString('base64') }
      if (azione === 'svela') return { ok: true, valore: Buffer.from(o.ingresso, 'base64').toString().slice(2) }
      if (chip.guasto) return typeof chip.guasto === 'function' ? chip.guasto(azione) : chip.guasto
      if (azione === 'firma') return { ok: true, valore: sign('sha256', Buffer.from(o.ingresso, 'base64'), { key: chip.dentro.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') }
      if (azione === 'crea' && !chip.dentro) { chip.dentro = nuova(); chip.create += 1 }
      if (azione !== 'crea' && azione !== 'apri') return { ok: false, codice: 'azione-sconosciuta' }
      return chip.dentro ? { ok: true, creata: false, pubblica: blobDi(chip.dentro.publicKey) } : { ok: false, codice: 'chiave-assente' }
    } }
  return chip
}

/** One lit start of TALOS with the fake chip. `nuovo` is a fresh copy of the signer module: the memory of a new start. */
async function avvio(t, chip, { cartella = mkdtempSync(join(tmpdir(), 'talos-ev-c2s-')), nuovo } = {}) {
  t.after(() => rimuoviCartellaDiProva(cartella))
  const { creaPortaDelFirmatore } = nuovo ? await import(`../src/evoluzione/firmatore.mjs?avvio=${nuovo}`) : FIRMATORE
  const porte = await _porteConLaCostante(true, { acceso: () => true, env: { TALOS_DESKTOP_DATA_DIR: cartella },
    creaFirmatore: o => creaPortaDelFirmatore({ ...o, esegui: chip.esegui, piattaforma: 'win32', attesaMs: 1 }) })
  t.after(() => porte.ferma?.())
  const handler = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry: {}, ...porte.perHttp, gettoneFinestraPC: GETTONE })
  const chiedi = (url, corpo, { finestra = GETTONE, remoto } = {}) => {
    const req = Object.assign(Readable.from(corpo === undefined ? [] : [Buffer.from(JSON.stringify(corpo))]), { method: corpo === undefined ? 'GET' : 'POST', url,
      headers: { host: '127.0.0.1:5182', origin: 'http://127.0.0.1:5182', 'sec-fetch-site': 'same-origin', ...(finestra && { 'x-talos-finestra-pc': finestra }),
        ...(corpo !== undefined && { 'content-type': 'application/json' }) }, socket: { localPort: 5182, remoteAddress: '127.0.0.1' } })
    if (remoto) req[ORIGINE_REMOTA] = { dispositivoId: remoto }
    return new Promise((resolve, reject) => {
      let stato, testo = ''
      const res = { headersSent: false, writeHead(s) { stato = s; this.headersSent = true; return this }, setHeader() {}, getHeader() {}, removeHeader() {},
        on() { return this }, once() { return this }, emit() {}, write(c) { testo += c; return true },
        end(c) { if (c) testo += c; const j = testo ? JSON.parse(testo) : null; resolve({ stato, dati: j?.data, codice: j?.error?.code }) } }
      Promise.resolve(handler(req, res)).catch(reject)
    })
  }
  const file = nome => join(cartella, 'evoluzione', nome)
  const fai = async scelta => chiedi(ROTTA, { scelta, conferma: true })
  const riga = async () => {
    const { revisione, proposte } = (await chiedi(IMPOSTAZIONI)).dati
    assert.equal((await chiedi(IMPOSTAZIONI, { revisione, modifiche: { proposte: !proposte } })).stato, 200)
    return JSON.parse(readFileSync(file('registro.jsonl'), 'utf8').trim().split('\n').at(-1))
  }
  return { cartella, chiedi, fai, riga, file, guarda: async () => (await chiedi(ROTTA)).dati }
}
function scriviRegistro(cartella, contenuto) {
  mkdirSync(join(cartella, 'evoluzione'), { recursive: true })
  writeFileSync(join(cartella, 'evoluzione', REGISTRO), contenuto)
}
const breve = d => [d.stato, d.motivo, d.scelte, d.custodia]

for (const hresult of FIRMATORE.HRESULT_TPM_ASSENTE) {
  const spento = hresult === FIRMATORE.HRESULT_SERVIZIO_TPM_SPENTO // says nothing about the chip: only «try again» (judge, 22/12)
  const motivo = spento ? 'tpm-servizio-spento' : 'tpm-assente', scelte = spento ? ['riprova'] : ['riprova', 'software']
  test(`EVC2S-1 ${hresult}: no chip, neither the check nor the creation ever makes a software signature`, async t => {
    for (const gesto of ['controlla', 'crea']) {
      const chip = chipFinto({ guasto: manca(hresult) })
      const { fai, riga, file, guarda } = await avvio(t, chip)
      const r = await fai(gesto)
      assert.equal(r.stato, 200)
      assert.deepEqual(breve(r.dati), ['tpm-errore', motivo, scelte, null], gesto)
      assert.deepEqual(chip.chiamate, [gesto === 'crea' ? 'crea' : 'apri'])
      if (gesto === 'crea') assert.deepEqual(breve((await fai('riprova')).dati), ['tpm-errore', motivo, scelte, null])
      assert.equal((await riga()).firma, null)
      assert.equal(existsSync(file(SOFTWARE)), false)
      assert.equal(existsSync(file(REGISTRO)), false)
      assert.deepEqual(chip.chiamate.filter(a => a === 'proteggi' || a === 'svela'), [])
      assert.equal((await guarda()).chiaveRegistrata, false)
    }
  })
  if (spento) test(`EVC2S-1 ${hresult}: the software gesture is refused, in this start and in the next one`, async t => {
    const chip = chipFinto({ guasto: manca(hresult) })
    const uno = await avvio(t, chip), due = await avvio(t, chip, { cartella: uno.cartella, nuovo: `dopo${hresult}` })
    for (const { fai, riga, file } of [uno, due]) {
      assert.deepEqual(breve((await fai('controlla')).dati), ['tpm-errore', motivo, scelte, null])
      const r = await fai('software')
      assert.deepEqual([r.stato, r.codice], [409, 'NESSUN_RIFIUTO'])
      assert.equal((await riga()).firma, null)
      assert.equal(existsSync(file(SOFTWARE)), false)
    }
  })
  else test(`EVC2S-1 ${hresult}: the software signature is born from its own choice, signs, and lasts for this start only`, async t => {
    const chip = chipFinto({ guasto: manca(hresult) })
    const { cartella, fai, riga, file } = await avvio(t, chip)
    await fai('controlla')
    const r = await fai('software')
    assert.deepEqual(breve(r.dati), ['firmatore-software', 'ripiego-scelto', [], 'software'])
    assert.equal((await riga()).firma.custodia, 'software')
    const scritto = readFileSync(file(SOFTWARE), 'utf8')
    chip.chiamate.length = 0
    const dopo = await avvio(t, chip, { cartella, nuovo: `dopo${hresult}` })
    assert.equal((await dopo.guarda()).stato, 'non-scelto')
    assert.deepEqual(breve((await dopo.fai('controlla')).dati), ['tpm-errore', motivo, ['riprova', 'software'], null])
    assert.equal((await dopo.riga()).firma, null)
    assert.deepEqual(chip.chiamate, ['apri'], 'the file left by the last start is not even opened')
    assert.equal(readFileSync(file(SOFTWARE), 'utf8'), scritto)
    assert.equal((await dopo.fai('software')).dati.custodia, 'software')
    assert.equal(readFileSync(file(SOFTWARE), 'utf8'), scritto, 'the same key, neither rewritten nor replaced')
  })
}

test('EVC2S-2 no chip: the notice says so in both languages and never that TALOS already signs with software', async t => {
  const { fai } = await avvio(t, chipFinto({ guasto: SENZA_CHIP }))
  const { avviso } = (await fai('controlla')).dati
  assert.match(avviso.en, /no usable TPM.*not signing.*you can choose/isu)
  assert.match(avviso.it, /non ha un TPM utilizzabile.*non firma.*puoi scegliere/isu)
})

test('EVC2S-3 the check on a healthy chip without a key creates nothing, registers nothing, signs nothing', async t => {
  const chip = chipFinto()
  const { fai, riga, file, guarda } = await avvio(t, chip)
  assert.equal((await guarda()).chiaveRegistrata, false)
  const r = await fai('controlla')
  assert.deepEqual(breve(r.dati), ['chiave-assente', 'chiave-assente', [], null])
  assert.deepEqual([chip.chiamate, chip.create], [['apri'], 0])
  assert.equal(existsSync(file(REGISTRO)), false)
  assert.equal((await riga()).firma, null)
  const s = await fai('software')
  assert.deepEqual([s.stato, s.codice], [409, 'NESSUN_RIFIUTO'], 'the chip works: no software signature')
})

test('EVC2S-3 «not found» as a code of Windows is «no key»; any other code is a chip in error, never «no key»', async t => {
  const assente = chipFinto({ guasto: manca('0x80090016') })
  assert.equal((await (await avvio(t, assente)).fai('controlla')).dati.stato, 'chiave-assente')
  assert.deepEqual(assente.chiamate, ['apri'])
  for (const guasto of [OCCUPATO, manca('0x80090011'), manca('0x80070005'), { ok: false, codice: 'tempo-scaduto' }]) {
    const chip = chipFinto({ guasto })
    const { fai, file } = await avvio(t, chip)
    const r = await fai('controlla')
    assert.equal(r.dati.stato, 'tpm-errore', JSON.stringify(guasto))
    assert.equal(r.dati.motivo, 'tpm-errore')
    assert.deepEqual(new Set(chip.chiamate), new Set(['apri']))
    assert.equal(existsSync(file(SOFTWARE)), false)
  }
  const chip = chipFinto({ guasto: manca('0x80090016') })
  assert.equal((await (await avvio(t, chip)).fai('crea')).dati.stato, 'tpm-errore', 'only the check reads that code as «no key»')
})

test('EVC2S-4 the creation makes one key; the next check uses it to sign without making another', async t => {
  const chip = chipFinto()
  const { cartella, fai, riga, guarda } = await avvio(t, chip)
  await fai('controlla')
  assert.deepEqual(breve((await fai('crea')).dati), ['tpm', null, [], 'tpm'])
  assert.equal((await riga()).firma.custodia, 'tpm')
  assert.equal((await guarda()).chiaveRegistrata, true)
  assert.equal((await fai('crea')).dati.stato, 'tpm')
  assert.equal(chip.create, 1)
  chip.chiamate.length = 0
  const dopo = await avvio(t, chip, { cartella, nuovo: 'chiave' })
  const visto = await dopo.guarda()
  assert.deepEqual([visto.stato, visto.chiaveRegistrata], ['non-scelto', true])
  assert.doesNotMatch(JSON.stringify(visto), /dispositivo:/u, 'a yes or a no, never the key')
  assert.deepEqual(chip.chiamate, [])
  assert.equal((await dopo.fai('controlla')).dati.stato, 'tpm')
  assert.equal((await dopo.riga()).firma.custodia, 'tpm')
  assert.deepEqual([chip.chiamate, chip.create], [['apri', 'firma'], 1])
})

test('EVC2S-5 the list of keys is lost but the key is still in the chip: the check finds it and creates no other', async t => {
  const chip = chipFinto({ conChiave: true })
  const { fai, file, guarda } = await avvio(t, chip)
  assert.equal((await guarda()).chiaveRegistrata, false)
  assert.equal((await fai('controlla')).dati.stato, 'tpm')
  assert.deepEqual([chip.chiamate, chip.create], [['apri'], 0])
  assert.equal(JSON.parse(readFileSync(file(REGISTRO), 'utf8')).chiavi.length, 1)
  assert.equal((await guarda()).chiaveRegistrata, true)
})

test('EVC2S-6 a key listed on this PC and no chip: only «try again», and never the software signature', async t => {
  for (const [contenuto, nome] of [[JSON.stringify({ versione: 1, tpmVisto: true, chiavi: ['dispositivo:x'] }), 'key'], ['{"chi', 'unreadable']]) for (const gesto of ['controlla', 'crea']) {
    const chip = chipFinto({ guasto: SENZA_CHIP })
    const { cartella, fai, file, guarda } = await avvio(t, chip)
    scriviRegistro(cartella, contenuto)
    assert.equal((await guarda()).chiaveRegistrata, true, nome)
    const r = await fai(gesto)
    assert.deepEqual([r.dati.stato, r.dati.scelte, r.dati.chiaveRegistrata], ['tpm-errore', ['riprova'], true], nome)
    assert.equal((await fai('riprova')).stato, 200)
    assert.equal((await fai('software')).stato, 409)
    assert.equal(existsSync(file(SOFTWARE)), false)
    assert.equal(readFileSync(file(REGISTRO), 'utf8'), contenuto)
  }
})

test('EVC2S-6 the listed key is gone from the chip: the state offers a new one, and a new start asks the check again', async t => {
  const chip = chipFinto()
  const { cartella, fai, guarda } = await avvio(t, chip)
  scriviRegistro(cartella, JSON.stringify({ versione: 1, tpmVisto: true, chiavi: ['dispositivo:x'] }))
  const r = await fai('controlla')
  assert.deepEqual([r.dati.stato, r.dati.chiaveRegistrata], ['chiave-assente', false])
  assert.equal((await guarda()).chiaveRegistrata, false)
  assert.equal(chip.create, 0)
})

test('EVC2S-7 a retry repeats what the person had chosen: after a check it creates nothing, after a creation it creates', async t => {
  for (const [gesto, stato, create] of [['controlla', 'chiave-assente', 0], ['crea', 'tpm', 1]]) {
    const chip = chipFinto({ guasto: SENZA_CHIP })
    const { fai } = await avvio(t, chip)
    const prima = await fai('riprova')
    assert.deepEqual([prima.stato, prima.codice], [409, 'NESSUN_RIFIUTO'], 'nothing to repeat yet')
    assert.deepEqual(chip.chiamate, [])
    await fai(gesto)
    chip.guasto = null
    assert.equal((await fai('riprova')).dati.stato, stato)
    assert.equal(chip.create, create)
  }
})

test('EVC2S-7 the chip comes back between the check and the software choice: no software signature and no key', async t => {
  const chip = chipFinto({ guasto: SENZA_CHIP })
  const { fai, file } = await avvio(t, chip)
  await fai('controlla')
  chip.guasto = null
  assert.equal((await fai('software')).dati.stato, 'chiave-assente')
  assert.deepEqual([chip.create, existsSync(file(SOFTWARE))], [0, false])
  chip.guasto = SENZA_CHIP
  assert.equal((await fai('controlla')).dati.stato, 'tpm-errore', 'the choice made before does not come back by itself')
  assert.equal(existsSync(file(SOFTWARE)), false)
})

test('EVC2S-11 the chip answers again, without a key: the old refusal is over, so no retry and no software signature', async t => {
  const chip = chipFinto({ guasto: SENZA_CHIP })
  const { fai, file } = await avvio(t, chip)
  await fai('controlla')
  chip.guasto = null
  assert.equal((await fai('controlla')).dati.stato, 'chiave-assente')
  chip.chiamate.length = 0
  for (const scelta of ['riprova', 'software']) {
    const r = await fai(scelta)
    assert.deepEqual([r.stato, r.codice], [409, 'NESSUN_RIFIUTO'], scelta)
  }
  assert.deepEqual(chip.chiamate, [])
  assert.equal(existsSync(file(SOFTWARE)), false)
})

test('EVC2S-7 a check or a creation while software signs drops the software choice and never renews it', async t => {
  for (const gesto of ['controlla', 'crea']) {
    const { fai, riga } = await avvio(t, chipFinto({ guasto: SENZA_CHIP }))
    await fai('controlla')
    assert.equal((await fai('software')).dati.custodia, 'software')
    assert.deepEqual(breve((await fai(gesto)).dati), ['tpm-errore', 'tpm-assente', ['riprova', 'software'], null])
    assert.equal((await riga()).firma, null)
  }
})

test('EVC2S-8 two creations and two software choices at once leave one key each', async t => {
  const chip = chipFinto()
  const uno = await avvio(t, chip)
  assert.deepEqual((await Promise.all([uno.fai('crea'), uno.fai('crea')])).map(r => r.dati.stato), ['tpm', 'tpm'])
  assert.equal(chip.create, 1)
  const muto = chipFinto({ guasto: SENZA_CHIP })
  const due = await avvio(t, muto)
  await Promise.all([due.fai('controlla'), due.fai('controlla')])
  assert.equal(existsSync(due.file(SOFTWARE)), false)
  assert.deepEqual((await Promise.all([due.fai('software'), due.fai('software')])).map(r => r.dati.custodia), ['software', 'software'])
  assert.equal(muto.chiamate.filter(a => a === 'proteggi').length, 1)
})

test('EVC2S-9 without the confirmation, from the phone, or with creations off: no gesture reaches the chip', async t => {
  const chip = chipFinto({ guasto: SENZA_CHIP })
  const { chiedi, file } = await avvio(t, chip)
  for (const scelta of ['controlla', 'crea', 'riprova', 'software']) {
    for (const conferma of [undefined, false, 'true', 1]) {
      const r = await chiedi(ROTTA, { scelta, conferma })
      assert.deepEqual([r.stato, r.codice], [400, 'SCELTA_NON_VALIDA'], `${scelta} ${conferma}`)
    }
    for (const chi of [{ finestra: null, remoto: 'telefono-1' }, { remoto: 'telefono-1' }, { finestra: null }]) {
      const r = await chiedi(ROTTA, { scelta, conferma: true }, chi)
      assert.deepEqual([r.stato, r.codice], [403, 'SOLO_SU_QUESTO_PC'], `${scelta} ${JSON.stringify(chi)}`)
    }
  }
  const { revisione } = (await chiedi(IMPOSTAZIONI)).dati
  assert.equal((await chiedi(IMPOSTAZIONI, { revisione, modifiche: { accesa: false } })).stato, 200)
  for (const scelta of ['controlla', 'crea', 'riprova', 'software']) {
    const r = await chiedi(ROTTA, { scelta, conferma: true })
    assert.deepEqual([r.stato, r.codice], [403, 'POLITICA_CREAZIONI'], scelta)
  }
  assert.deepEqual(chip.chiamate, [])
  assert.equal(existsSync(file(SOFTWARE)), false)
})

// ── The Windows helper: only its «Fai» function runs, with a fake key in place of the chip (same way as evoluzione-firmatore-cure-5).
const PS1 = fileURLToPath(new URL('../src/evoluzione/firmatore-windows.ps1', import.meta.url))
const PS = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
test('EVC2S-10 the helper: «apri» never asks to create, and answers the public key or «no key»', { skip: process.platform !== 'win32' || !existsSync(PS) }, t => {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-ev-c2s-ps-'))
  t.after(() => rimuoviCartellaDiProva(cartella))
  const file = join(cartella, 'apri.ps1')
  writeFileSync(file, `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
$ast = [System.Management.Automation.Language.Parser]::ParseFile('${PS1}', [ref]$null, [ref]$null)
foreach ($nomeF in @('Hresult', 'Fai')) {
  $f = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $nomeF }, $true)[0]
  if ($f.Extent.Text -match 'CngKey\\]|CngProvider\\(|Add-Type') { throw 'real CNG left' }
  . ([ScriptBlock]::Create($f.Extent.Text))
}
$k = [pscustomobject]@{ ExportPolicy = 'None'; Provider = [pscustomobject]@{ Provider = 'finto' } }
$k | Add-Member -MemberType ScriptMethod -Name Export -Value { param($fmt) [byte[]](1..72) }
$k | Add-Member -MemberType ScriptMethod -Name Dispose -Value { $script:chiuse = $script:chiuse + 1 }
$script:chiuse = 0
$script:rifiuto = $null
$script:prossima = $null
function ControllaCustodia($k) { return $script:rifiuto }
function ApriChiave([string]$nome, [bool]$crea) { $script:chiesta = $crea; if ($script:prossima -is [string]) { throw $script:prossima }; return $script:prossima }
$r = @()
$x = Fai 'apri' 'TALOS-Prova' ''; $r += '{0}:{1}:{2}' -f $x.ok, $x.codice, $script:chiesta
$script:prossima = @{ k = $k; creata = $false }
$x = Fai 'apri' 'TALOS-Prova' ''; $r += '{0}:{1}:{2}:{3}' -f $x.ok, $x.creata, $script:chiesta, [Convert]::FromBase64String($x.pubblica).Length
$script:rifiuto = 'chiave-esportabile'
$x = Fai 'apri' 'TALOS-Prova' ''; $r += '{0}:{1}:{2}' -f $x.ok, $x.codice, $script:chiesta
$script:prossima = 'guasto'
$x = Fai 'apri' 'TALOS-Prova' ''; $r += '{0}:{1}:{2}' -f $x.ok, $x.codice, $script:chiesta
$x = Fai 'Apri' 'TALOS-Prova' ''; $r += '{0}:{1}' -f $x.ok, $x.codice
$r += $script:chiuse
$script:rifiuto = $null
$script:prossima = @{ k = $k; creata = $true }
$x = Fai 'crea' 'TALOS-Prova' ''; $r += '{0}:{1}:{2}' -f $x.ok, $x.creata, $script:chiesta
[Console]::Out.Write(($r -join ','))`)
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60_000, windowsHide: true })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), 'False:chiave-assente:False,True:False:False:72,False:chiave-esportabile:False,False:cng:False,False:azione-sconosciuta,2,True:True:True')
})
