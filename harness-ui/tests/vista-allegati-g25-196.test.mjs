/*
 * Row 196, round 25 (review of round 24, YELLOW). The two rules of the no-card path become structural, not lists:
 * - MEDIUM 1: cmd and PowerShell drop quoting inside a word, so `TALOS_"ALLEGATI"`, `TALOS_""ALLEGATI`, `"TALOS_"ALLEGATI`,
 *   `TALOS"_ALLEGATI\x"`, `TALOS^_ALLEGATI` and PowerShell `TALOS_'ALLEGATI'` all name the project folder TALOS_ALLEGATI (a junction
 *   there leads outside). The hand-written name is now checked with every kind of quoting removed, case-insensitively.
 * - MEDIUM 2: PowerShell splits words on U+0085 (NEL), which JavaScript `\s` does not know. The no-card path now takes only printable
 *   ASCII (no tab) in the whole line; the only exception is a view file name made of letters, marks, digits and `. _ - ( ) [ ] space`.
 *   Control, format and non-ASCII space characters, and quote and dash lookalikes, close the path even inside a name.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laVistaChiedeLaDomanda } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-g25-'))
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
  String.raw`type "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`gc $env:TALOS_ALLEGATI\a.txt`,
  String.raw`findstr /i ciao "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`gc $env:TALOS_ALLEGATI\città.txt`,
  String.raw`type "%TALOS_ALLEGATI%\città.txt"`,
  // round 26: a combining mark (cafe + U+0301) is not in Windows-1252, so it now gets the card (vista-allegati-g26-196)
]
test('round 25: the honest simple reads still have no card', () => {
  for (const c of ONESTE) assert.equal(carte(c), 0, c)
})

test('round 25 MEDIUM 1: TALOS_ALLEGATI split by quoting (cmd, cmd /c, PowerShell) asks', () => {
  for (const c of [
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type TALOS_"ALLEGATI"\segreto.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type TALOS_""ALLEGATI\segreto.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type "TALOS_"ALLEGATI\segreto.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & findstr /i e TALOS"_ALLEGATI\segreto.txt"`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type TALOS^_ALLEGATI\segreto.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type talos_"Allegati"\segreto.txt`,
    String.raw`cmd /c type "%TALOS_ALLEGATI%\a.txt" & type TALOS_"ALLEGATI"\segreto.txt`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; gc TALOS_'ALLEGATI'\segreto.txt`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; gc TALOS_“ALLEGATI”\segreto.txt`,
  ]) assert.equal(carte(c), 1, c)
})

const NEL = [
  `findstr /i e $env:TALOS_ALLEGATI\\a.txt\u0085${ESTERNO.slice(2)}\\segreto.txt`,
  'gc $env:TALOS_ALLEGATI\\a.txt\u0085-Wait',
  'gc $env:TALOS_ALLEGATI\\a.txt\u0085-Streamx',
  `findstr /i e "%TALOS_ALLEGATI%\\a.txt"\u0085${ESTERNO.slice(2)}\\segreto.txt`,
  'gc $env:TALOS_ALLEGATI\\a.txt\u2028-Wait', // line separator (Zl)
  'gc $env:TALOS_ALLEGATI\\a.txt\u200b-Wait', // zero width space (Cf)
  'gc $env:TALOS_ALLEGATI\\a\u02bc.txt', // a modifier-letter apostrophe: a letter that looks like a quote
  'gc $env:TALOS_ALLEGATI\\a\u2010Path.txt', // a dash lookalike inside the name
  'gc $env:TALOS_ALLEGATI\\a!b.txt', // outside the name alphabet
  'gc\t$env:TALOS_ALLEGATI\\a.txt', // a tab closes the path
  'findstr /i ciao\t"%TALOS_ALLEGATI%\\a.txt"',
  'gc $env:TALOS_ALLEGATI\\a.txt;\u00a0', // `trim` would drop these: the whole-line rule sees them
  '\u3000gc $env:TALOS_ALLEGATI\\a.txt',
  '\ufeffgc $env:TALOS_ALLEGATI\\a.txt',
  'gc $env:TALOS_ALLEGATI\\a.txt\n', // a line break closes it too
]
for (const exe of ['powershell.exe', 'pwsh.exe']) {
  test(`round 25 MEDIUM 2: U+0085 and other non-printable characters ask, ComSpec=${exe}`, () => {
    conComSpec(exe, () => { for (const c of NEL) assert.equal(carte(c), 1, JSON.stringify(c)) })
  })
}
