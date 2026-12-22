/*
 * Row 196, round 20: a command that uses your OWN attachment view must never write into it without a card, even with Accesso pieno.
 * The view is made of hard links to the archive, so a write there changes the archive original. Round 19 let the floor question drop
 * for `([IO.File])::WriteAllText(...)`, `[IO.File]::'WriteAllText'(...)`, `.IsReadOnly = $false` and friends (a denylist, bypassed).
 * The cure: the question may drop only if every .NET or member use is on a short READ allowlist; the known write forms, also quoted
 * or in parentheses, are refused by esameDellaVista. These tests use a REAL hard-linked view in a temp folder.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laDomandaDelPavimentoCade, laVistaChiedeLaDomanda, usiNetSoloLetture, MOTIVO_VISTA_SOLA_LETTURA } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const R = String.raw
const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-net-'))
const PROGETTO = join(BASE, 'progetto'), VISTE = join(BASE, 'viste'), VISTA = join(VISTE, 'chatA'), ARCHIVIO = join(BASE, 'archivio')
for (const d of [PROGETTO, VISTA, ARCHIVIO]) mkdirSync(d, { recursive: true })
const ORIGINALE = 'ALLEGATO ORIGINALE'
writeFileSync(join(ARCHIVIO, 'orig.txt'), ORIGINALE)
linkSync(join(ARCHIVIO, 'orig.txt'), join(VISTA, 'orig.txt'))
chmodSync(join(VISTA, 'orig.txt'), 0o444)
const vista = { cartella: VISTA, radiciProtette: [VISTE, ARCHIVIO] }
const ambiente = { ...process.env, TALOS_ALLEGATI: VISTA }
test.after(() => { try { chmodSync(join(VISTA, 'orig.txt'), 0o666); chmodSync(join(ARCHIVIO, 'orig.txt'), 0o666) } catch {} rimuoviCartellaDiProva(BASE) })

const esame = (comando) => esameDellaVista(comando, vista, { cartella: PROGETTO, ambiente })
const cade = (comando) => laDomandaDelPavimentoCade(esame(comando), VISTA, PROGETTO)
/* the same path as talosHarness: floor, view exam, the drop of the floor question, then the permission check */
async function esito(comando, livelloAccesso) {
  const e = esame(comando)
  if (e.rifiuto) return { rifiuto: e.rifiuto, carte: 0 }
  const pavimento = bloccoDelPavimento(comando, { cartella: PROGETTO })
  if (pavimento && pavimento.tipo !== 'troppo-complesso') return { blocco: pavimento.tipo, carte: 0 }
  const daChiedere = pavimento?.tipo === 'troppo-complesso' && !laDomandaDelPavimentoCade(e, VISTA, PROGETTO)
  let carte = 0
  const r = await verificaPermessoScrittura({ tipo: 'shell', toolCallId: 't', comando: e.comando ?? comando }, {
    livelloAccesso, modalitaOperativa: 'normale', chiediApprovazioneFn: async () => { carte += 1; return false }, cartella: PROGETTO, daChiedere, lettureLocali: false, radiceSolaLettura: e.radice,
  })
  return { carte, consentito: r?.consentito }
}

const LEGGI = R`Get-Content $env:TALOS_ALLEGATI\orig.txt; `
const F = R`"$env:TALOS_ALLEGATI\orig.txt"`
/* the write forms of the adversarial review: each one is refused by the view exam (the view is read-only, in every access level) */
const SCRITTURE_RIFIUTATE = [
  R`${LEGGI}([IO.File])::WriteAllText(${F}, 'MANOMESSO')`,
  R`${LEGGI}[IO.File]::'WriteAllText'(${F}, 'MANOMESSO')`,
  R`${LEGGI}[IO.File]::"Delete"(${F})`,
  R`${LEGGI}([System.IO.File])::AppendAllText(${F}, 'x')`,
  R`${LEGGI}( [ System.IO.File ] ) :: 'AppendAllText' (${F}, 'x')`,
  R`${LEGGI}([IO.File])::Move(${F}, 'rubato.txt')`,
  R`${LEGGI}([IO.File])::SetAttributes(${F}, 'Normal')`,
  R`${LEGGI}(Get-Item ${F}).IsReadOnly = $false`,
  R`${LEGGI}(Get-Item ${F}).Attributes = 'Normal'`,
  R`${LEGGI}(Get-Item ${F}).'Delete'()`,
  R`${LEGGI}(Get-Item ${F})."Delete"()`,
  R`${LEGGI}(Get-Item ${F}).Replace('b.txt', 'c.txt')`,
  R`${LEGGI}(Get-Item ${F}).Open('Open', 'ReadWrite')`,
  R`${LEGGI}(Get-Item ${F}).LastWriteTime = '2000-01-01'`,
  R`${LEGGI}(Get-Item ${F}).Name = 'rubato.txt'`,
  R`${LEGGI}(Get-Item ${F}).IsReadOnly = $false; ([IO.File])::WriteAllText(${F}, 'MANOMESSO')`,
]
/* uses that no denylist knows: the exam lets them through, the allowlist keeps the card */
const FUORI_DALLA_LISTA = [
  R`${LEGGI}[IO.File]::GetAttributes(${F})`,
  R`${LEGGI}([IO.FileInfo]${F}).Length`,
  R`${LEGGI}[IO.File]::OpenRead(${F}).Length`,
  R`${LEGGI}Get-Item ${F} | ForEach-Object -MemberName Refresh`,
]
/* a string method: a read, and the floor lets it pass anyway; inside a floor question it keeps the question (no method is on the list) */
const LETTURA_FUORI_LISTA = R`${LEGGI}(Get-Content ${F}).Replace('a', 'b'); Get-ChildItem C:\Windows`
/* owner decision 17/12 14:39 (only simple reads): Get-FileHash left the no-card path; it keeps the question (see opzioni-196) */
const LETTURE_SENZA_NET = [R`Get-Content $env:TALOS_ALLEGATI\orig.txt`]
const LETTURE = [...LETTURE_SENZA_NET]
/* round 23: .NET reads and Get-FileHash of the view keep the floor question (owner decision 17/12 14:39) */
const NET_CON_DOMANDA = [
  R`(Get-FileHash $env:TALOS_ALLEGATI\orig.txt).Hash`,
  R`[IO.File]::ReadAllText(${F})`,
  R`([IO.File])::ReadAllText(${F})`,
  R`[System.IO.File]::'ReadAllText'(${F})`,
  R`[IO.Path]::GetFileName(${F}); [IO.File]::Exists(${F})`,
]

test('N196-01 every write form of the review is refused by the view exam', () => {
  for (const c of SCRITTURE_RIFIUTATE) assert.equal(esame(c).rifiuto, MOTIVO_VISTA_SOLA_LETTURA, c)
})

test('N196-02 a .NET or member use off the read allowlist keeps the floor question (fail closed)', () => {
  for (const c of [...FUORI_DALLA_LISTA, LETTURA_FUORI_LISTA]) {
    assert.equal(esame(c).rifiuto, undefined, `the exam lets it through, only the allowlist holds: ${c}`)
    assert.equal(cade(c), false, c)
  }
})

test('N196-03 with Accesso pieno and scrittura-progetto each write gets a refusal or a card, never a silent pass', async () => {
  for (const livello of ['accesso-pieno', 'scrittura-progetto']) {
    for (const c of [...SCRITTURE_RIFIUTATE, ...FUORI_DALLA_LISTA]) {
      const r = await esito(c, livello)
      assert.ok(r.rifiuto || r.blocco || r.carte >= 1, `${livello}: ${c} -> ${JSON.stringify(r)}`)
    }
  }
  assert.equal(readFileSync(join(ARCHIVIO, 'orig.txt'), 'utf8'), ORIGINALE)
})

test('N196-04 reads of your own view still pass with no card', async () => {
  for (const c of LETTURE) {
    assert.equal(cade(c), true, `the floor question drops: ${c}`)
    assert.deepEqual(await esito(c, 'accesso-pieno'), { carte: 0, consentito: true }, `accesso-pieno: ${c}`)
  }
  /* with scrittura-progetto a .NET call naming a path outside the project asks in the permission check (fuori-dal-progetto), as before */
  for (const c of LETTURE_SENZA_NET) assert.deepEqual(await esito(c, 'scrittura-progetto'), { carte: 0, consentito: true }, `scrittura-progetto: ${c}`)
  for (const c of NET_CON_DOMANDA) {
    assert.equal(cade(c), false, `the floor question stays: ${c}`)
    /* the floor may give null here (no question to drop): then the core asks through laVistaChiedeLaDomanda */
    const r = await esito(c, 'accesso-pieno')
    assert.ok(r.rifiuto || r.blocco || r.carte >= 1 || laVistaChiedeLaDomanda(null, esame(c), VISTA, PROGETTO) === true, `accesso-pieno with a card: ${c}`)
  }
})

test('N196-05 the allowlist: only literal reads, after normalizing parentheses, quotes, spaces and System.', () => {
  for (const t of [
    R`[IO.File]::ReadAllText('a')`, R`( [System.IO.File] ) :: 'ReadAllLines' ('a')`, R`[io.path]::"GetExtension"('a')`,
    R`(Get-FileHash a).Hash`, R`$x.Length`, R`(gci).Count`, R`(Get-Item a).FullName`, R`Get-Content a.txt`,
  ]) assert.equal(usiNetSoloLetture(t), true, t)
  for (const t of [
    R`[IO.File]::WriteAllText('a','b')`, R`([IO.File])::Delete('a')`, R`[IO.File]::'Delete'('a')`, R`[IO.File]::"Move"('a','b')`,
    R`$t::Delete('a')`, R`[IO.FileInfo]'a'`, R`(gi a).'Delete'()`, R`(gi a)."Open"()`, R`(gi a).Replace('b','c')`, R`(gi a).IsReadOnly = $false`,
    R`(gi a).Name = 'b'`, R`$f.Length += 1`, R`(gi a).IsReadOnly`, R`(gi a).$m()`, R`(gi a).('Delete')()`, R`[IO.File]::('Delete')('a')`,
    R`[IO.Directory]::GetFiles('a')`, R`[IO.File]::OpenWrite('a')`, R`gi a | % Delete`, "[IO.File]::Wri`teAllText('a','b')",
  ]) assert.equal(usiNetSoloLetture(t), false, t)
})
