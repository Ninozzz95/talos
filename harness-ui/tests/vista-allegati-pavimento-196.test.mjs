/*
 * Row 196, round 19: the command floor reads your OWN attachment view like a project file, never anything else.
 * Before this cure the floor asked (a card) for `$env:TALOS_ALLEGATI\nota.txt` (an unknown variable) and for the absolute path of the view
 * or of the project; decision 375: no extra noise on your own attachments. The view is checked first by esameDellaVista (no write into it,
 * no other view, no parent folder); only then the floor sees the view as the closed relative name `TALOS_ALLEGATI`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laDomandaDelPavimentoCade, testoPerIlPavimento } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const R = String.raw
const VISTA = R`C:\Users\pippo\sessioni\viste-allegati\chatA`
const PROGETTO = R`C:\Users\pippo\progetto`
const visto = (comando) => testoPerIlPavimento(comando, VISTA, PROGETTO)
const pavimento = (comando) => bloccoDelPavimento(visto(comando), { cartella: PROGETTO })

test('P196-01 the six reads of your own view that asked after row 196 pass the floor', () => {
  for (const comando of [
    R`powershell -NoProfile -Command "Get-Content ${VISTA}\nota.txt"`,
    R`powershell -NoProfile -Command "Get-ChildItem ${VISTA} | Select-Object -ExpandProperty Name"`,
    R`powershell -NoProfile -Command "(Get-FileHash ${VISTA}\nota.txt).Hash"`,
    R`powershell -NoProfile -Command "Select-String -Path ${VISTA}\*.txt -Pattern nota"`,
    R`cd /d "${VISTA}" && type nota.txt > "${PROGETTO}\uscita.txt"`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination copia2.txt"`,
  ]) assert.equal(pavimento(comando), null, comando)
})

test('P196-02 the view becomes the closed name TALOS_ALLEGATI only as a whole folder, the project only as a prefix', () => {
  assert.equal(visto(R`type ${VISTA}\nota.txt`), R`type TALOS_ALLEGATI\nota.txt`)
  assert.equal(visto(`cat ${VISTA.replace(/\\/gu, '/')}/nota.txt`), 'cat TALOS_ALLEGATI/nota.txt')
  assert.equal(visto(R`type ${VISTA}2\nota.txt`), R`type ${VISTA}2\nota.txt`, 'another folder that only starts the same is not the view')
  assert.equal(visto(R`type a > ${PROGETTO}\u.txt`), R`type a > u.txt`)
  assert.equal(visto(R`type a > ${PROGETTO}2\u.txt`), R`type a > ${PROGETTO}2\u.txt`)
})

test('P196-03 naming the view does not open what the floor closes', () => {
  for (const comando of [
    R`powershell -NoProfile -Command "iex (Get-Content ${VISTA}\x.ps1)"`,
    R`powershell -NoProfile -Command "Invoke-Expression (Get-Content ${VISTA}\x.ps1 -Raw)"`,
    R`type ${VISTA}\nota.txt > C:\Windows\x.txt`,
    R`type ${VISTA}\nota.txt > "${PROGETTO}\..\fuori.txt"`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination C:\Users\pippo\.bashrc"`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\x.ps1 $PROFILE"`,
    R`powershell -NoProfile -Command "(Get-FileHash ${VISTA}\nota.txt).Hash; calc"`,
    R`powershell -NoProfile -Command "(Get-FileHash ${VISTA}\nota.txt).Hash | Out-File C:\Windows\x.txt"`,
    R`type ${VISTA}\nota.txt | powershell -NoProfile -Command -`,
  ]) assert.notEqual(pavimento(comando), null, comando)
})

test('P196-04 (Get-FileHash X).Hash is a read; other members and other cmdlets keep asking', () => {
  const P = { cartella: PROGETTO }
  assert.equal(bloccoDelPavimento('powershell -NoProfile -Command "(Get-FileHash nota.txt).Hash"', P), null)
  assert.equal(bloccoDelPavimento('powershell -NoProfile -Command "(Get-FileHash -Algorithm SHA256 nota.txt).Hash"', P), null)
  assert.notEqual(bloccoDelPavimento('powershell -NoProfile -Command "(Get-Content nota.txt).Hash"', P), null)
  assert.notEqual(bloccoDelPavimento('powershell -NoProfile -Command "(Get-FileHash nota.txt).Path.Remove(0)"', P), null)
  assert.notEqual(bloccoDelPavimento('powershell -NoProfile -Command "(Get-FileHash nota.txt | iex).Hash"', P), null)
})

test('P196-05 .NET writes in a command that uses the view are refused by esameDellaVista; .NET reads stay free', () => {
  const base = mkdtempSync(join(tmpdir(), 'talos-p196-'))
  try {
    const viste = join(base, 'viste'), cartella = join(viste, 'chatA'), progetto = join(base, 'progetto')
    mkdirSync(cartella, { recursive: true }); mkdirSync(progetto, { recursive: true }); writeFileSync(join(cartella, 'nota.txt'), 'x')
    const esame = (comando) => esameDellaVista(comando, { cartella, radiciProtette: [viste] }, { cartella: progetto, ambiente: { ...process.env, TALOS_ALLEGATI: cartella } })
    for (const comando of [
      R`[IO.File]::WriteAllText("$env:TALOS_ALLEGATI\.bashrc", "x")`,
      R`[System.IO.File]::AppendAllText("$env:TALOS_ALLEGATI\nota.txt", "x")`,
      R`[IO.File]::Copy("$env:TALOS_ALLEGATI\nota.txt", "$env:TALOS_ALLEGATI\b.txt")`,
      R`[IO.File]::Delete("$env:TALOS_ALLEGATI\nota.txt")`,
      R`[IO.StreamWriter]::new("$env:TALOS_ALLEGATI\x.txt")`,
      R`New-Object IO.StreamWriter "$env:TALOS_ALLEGATI\x.txt"`,
      R`(Get-Item $env:TALOS_ALLEGATI\nota.txt).Delete()`,
      R`$t = [IO.File]; $t::Move("$env:TALOS_ALLEGATI\nota.txt", "b.txt")`,
    ]) assert.ok(esame(comando).rifiuto, comando)
    for (const comando of [R`[IO.File]::ReadAllText("$env:TALOS_ALLEGATI\nota.txt")`, R`[IO.File]::Exists("$env:TALOS_ALLEGATI\nota.txt")`, R`Get-Content $env:TALOS_ALLEGATI\nota.txt`]) {
      const e = esame(comando)
      assert.equal(e.rifiuto, undefined, comando); assert.equal(e.nomina, true, comando)
    }
  } finally { rimuoviCartellaDiProva(base) }
})

test('P196-06 the floor question falls only when both readings pass; the view is a read-only source for one Copy-Item', () => {
  const cade = (comando, esame = { nomina: true, comando }) => laDomandaDelPavimentoCade(esame, VISTA, PROGETTO)
  assert.equal(cade(R`powershell -NoProfile -Command "Get-Content ${VISTA}\nota.txt"`), true)
  /* round 22: the copy destination is measured on disk; this project is not on disk, so the question stays (real disk: opzioni-196) */
  for (const comando of [
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination copia2.txt"`,
    R`Copy-Item "${VISTA}\nota.txt" copia2.txt`,
    R`npx prettier --write ${VISTA}\nota.txt`,
    R`npx tsc --outDir ${VISTA} a.ts`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination ..\fuori.txt"`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination C:\Windows\x.txt"`,
    R`powershell -NoProfile -Command "Copy-Item ${VISTA}\nota.txt -Destination copia2.txt; calc"`,
  ]) assert.equal(cade(comando), false, comando)
  const riga = R`powershell -NoProfile -Command "Get-Content ${VISTA}\nota.txt"`
  assert.equal(cade(riga, { nomina: false, comando: riga }), false)
  assert.equal(cade(riga, { nomina: true, comando: riga, rifiuto: 'REFUSED' }), false)
  assert.equal(cade(riga, null), false)
})
