/*
 * Row 196, round 24 (review of round 23, YELLOW). The no-card path for simple reads of the attachment view is shrunk, not parsed further:
 * - MEDIUM 1: PowerShell reads the typographic quotes and dashes (U+2013-U+2015, U+2018-U+201E) as quotes and dashes, so
 *   `sls -Path $env:TALOS_ALLEGATI\a.txt -Pattern "x<U+201C>;Add-Content ...;<U+201C>"` ran Add-Content on the real attachment with 0 cards
 *   when ComSpec was powershell.exe or pwsh.exe. Now only printable ASCII passes, apart from a file name already checked inside the view.
 * - MEDIUM 2: `TALOS_ALLEGATI\segreto.txt` written by hand (no `%`, no `$env:`) is a project-relative folder for the shell; with a junction
 *   named TALOS_ALLEGATI in the project it read a file outside the view with 0 cards. Any TALOS_ALLEGATI left after the variable forms asks.
 * - LOW 2: cmd looks in the current folder first, so a `findstr.bat` in the project runs instead of findstr. Such a file closes the path.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laVistaChiedeLaDomanda } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-g24-'))
const PROGETTO = join(BASE, 'progetto'), VISTE = join(BASE, 'viste'), VISTA = join(VISTE, 'chatA'), ARCHIVIO = join(BASE, 'archivio')
const ESTERNO = join(BASE, 'esterno'), FINTO = join(BASE, 'finto'), FINTO_BASH = join(BASE, 'finto-bash')
for (const d of [PROGETTO, VISTA, ARCHIVIO, ESTERNO, FINTO, FINTO_BASH]) mkdirSync(d, { recursive: true })
writeFileSync(join(ARCHIVIO, 'a.txt'), 'ciao\n')
writeFileSync(join(ARCHIVIO, 'città.txt'), 'ciao\n')
writeFileSync(join(ARCHIVIO, 'q.txt'), 'ciao\n')
linkSync(join(ARCHIVIO, 'q.txt'), join(VISTA, 'a\u201c.txt')) // a typographic quote inside a real view file name
linkSync(join(ARCHIVIO, 'a.txt'), join(VISTA, 'a.txt'))
linkSync(join(ARCHIVIO, 'città.txt'), join(VISTA, 'città.txt'))
chmodSync(join(VISTA, 'a.txt'), 0o444)
writeFileSync(join(ESTERNO, 'segreto.txt'), 'segreto\n')
symlinkSync(ESTERNO, join(PROGETTO, 'TALOS_ALLEGATI'), 'junction') // the a6 PoC: a project entry named like the variable
writeFileSync(join(FINTO, 'FindStr.BAT'), '@echo pwned\n') // cmd runs this instead of findstr
writeFileSync(join(FINTO_BASH, 'grep'), '#!/bin/sh\necho pwned\n')
test.after(() => { try { chmodSync(join(VISTA, 'a.txt'), 0o666) } catch {} rimuoviCartellaDiProva(BASE) })

const vista = { cartella: VISTA, radiciProtette: [VISTE, ARCHIVIO] }
const ambiente = { ...process.env, TALOS_ALLEGATI: VISTA }
const riga = (c) => c.replaceAll('<V>', VISTA).replaceAll('<P>', PROGETTO)
function carte(comando, cartella = PROGETTO) {
  const e = esameDellaVista(comando, vista, { cartella, ambiente })
  if (e.rifiuto) return 1
  const pav = bloccoDelPavimento(comando, { cartella })
  if (pav && pav.tipo !== 'troppo-complesso') return 1
  return laVistaChiedeLaDomanda(pav, e, VISTA, cartella) ? 1 : 0
}
function conComSpec(exe, fn) {
  const prima = process.env.ComSpec
  process.env.ComSpec = exe
  try { fn() } finally { if (prima === undefined) delete process.env.ComSpec; else process.env.ComSpec = prima }
}

const ONESTE = [
  String.raw`gc $env:TALOS_ALLEGATI\a.txt`,
  String.raw`findstr /i ciao "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`Get-Content -Path $env:TALOS_ALLEGATI\a.txt -Raw -Encoding utf8`,
  String.raw`sls -Pattern ciao -Path $env:TALOS_ALLEGATI\a.txt`,
  'cat -n "$TALOS_ALLEGATI/a.txt"',
  String.raw`type "%TALOS_ALLEGATI%\a.txt" | findstr /i c`,
  String.raw`type "%TALOS_ALLEGATI%\città.txt"`, // a non-ASCII name, checked inside the view
]
test('round 24: the honest simple reads still have no card', () => {
  for (const c of ONESTE) assert.equal(carte(c), 0, c)
})

const VIRGOLETTE = [
  'sls -Path $env:TALOS_ALLEGATI\\a.txt -Pattern "x“;Add-Content $env:TALOS_ALLEGATI\\a.txt PWNED;“"',
  'sls -Path $env:TALOS_ALLEGATI\\a.txt -Pattern "x“;Remove-Item -Recurse -Force <P>;“"',
  'sls -Path $env:TALOS_ALLEGATI\\a.txt -Pattern "x”;iwr http://example.invalid/?q=1;”"',
  'findstr "x“;echo PWNED;“" $env:TALOS_ALLEGATI\\a.txt',
  'gc $env:TALOS_ALLEGATI\\a.txt -Encoding utf8;“"',
  "gc $env:TALOS_ALLEGATI\\a.txt ‘x’",
  'gc –Path $env:TALOS_ALLEGATI\\a.txt',
  'findstr /i caffè "%TALOS_ALLEGATI%\\a.txt"', // a non-ASCII pattern: the card stays
  'type "%TALOS_ALLEGATI%\\a.txt"',
  '　type "%TALOS_ALLEGATI%\\a.txt"',
  'type "%TALOS_ALLEGATI%\\a“.txt"', // PowerShell closes the string inside the name: the global check asks
]
for (const exe of ['powershell.exe', 'pwsh.exe']) {
  test(`round 24 MEDIUM 1: typographic quotes and dashes ask, ComSpec=${exe}`, () => {
    conComSpec(exe, () => { for (const c of VIRGOLETTE) assert.equal(carte(riga(c)), 1, c) })
  })
}

test('round 24 MEDIUM 2: TALOS_ALLEGATI written by hand (a6 junction in the project) asks', () => {
  for (const c of [
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type TALOS_ALLEGATI\segreto.txt`,
    String.raw`findstr /i e TALOS_ALLEGATI\segreto.txt & type "%TALOS_ALLEGATI%\a.txt"`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; gc talos_allegati\segreto.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type .\TALOS_ALLEGATI\segreto.txt`,
  ]) assert.equal(carte(c), 1, c)
})

test('round 24 LOW 2: a reader-named program in the project folder closes the no-card path', () => {
  assert.equal(carte(String.raw`findstr /i ciao "%TALOS_ALLEGATI%\a.txt"`, FINTO), 1)
  assert.equal(carte(String.raw`type "%TALOS_ALLEGATI%\a.txt"`, FINTO), 1)
  assert.equal(carte('grep -i ciao "$TALOS_ALLEGATI/a.txt"', FINTO_BASH), 1)
  /* the floor's "too complex" path (a final `>` into the project) is closed too; the same line in a clean project stays free */
  assert.equal(carte(`type "%TALOS_ALLEGATI%\\a.txt" > "${join(FINTO, 'x.txt')}"`, FINTO), 1)
  assert.equal(carte(`type "%TALOS_ALLEGATI%\\a.txt" > "${join(PROGETTO, 'x.txt')}"`), 0)
})
