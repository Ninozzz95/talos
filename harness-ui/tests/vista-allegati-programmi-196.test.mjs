/*
 * Row 196, round 21: with Accesso pieno, `cmd /c <program>` on `%TALOS_ALLEGATI%` wrote into the hard-linked view with NO card
 * (`replace ... /R`, `forfiles /c "cmd /c del @path"`, `sort /o`, `certutil -decode`, `expand`, `extrac32`, `cipher`, `esentutl`,
 * `compact`): round 20 dropped the floor question because its allowlist only looked at .NET calls. The cure: the floor question may
 * drop only if EVERY simple command of the line (split at & && | || ; and newlines, also inside `cmd /c`, `cmd.exe /d /c`,
 * `powershell -Command` and `forfiles /c`) is a known READ. When in doubt, the card stays. These tests use a REAL hard-linked view.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laDomandaDelPavimentoCade, laVistaChiedeLaDomanda, soloLettureNote } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { verificaPermessoScrittura } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const R = String.raw
const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-prog-'))
const PROGETTO = join(BASE, 'progetto'), VISTE = join(BASE, 'viste'), VISTA = join(VISTE, 'chatA'), ARCHIVIO = join(BASE, 'archivio')
for (const d of [PROGETTO, VISTA, ARCHIVIO]) mkdirSync(d, { recursive: true })
const ORIGINALE = 'ALLEGATO ORIGINALE'
function preparaLaVista() {
  for (const f of [join(VISTA, 'orig.txt'), join(ARCHIVIO, 'orig.txt')]) if (existsSync(f)) { chmodSync(f, 0o666); rmSync(f) }
  writeFileSync(join(ARCHIVIO, 'orig.txt'), ORIGINALE)
  linkSync(join(ARCHIVIO, 'orig.txt'), join(VISTA, 'orig.txt'))
  chmodSync(join(VISTA, 'orig.txt'), 0o444)
  writeFileSync(join(PROGETTO, 'orig.txt'), 'MANOMESSO')
}
preparaLaVista()
const vista = { cartella: VISTA, radiciProtette: [VISTE, ARCHIVIO] }
const ambiente = { ...process.env, TALOS_ALLEGATI: VISTA }
test.after(() => { try { chmodSync(join(VISTA, 'orig.txt'), 0o666); chmodSync(join(ARCHIVIO, 'orig.txt'), 0o666) } catch {} rimuoviCartellaDiProva(BASE) })

const esame = (comando) => esameDellaVista(comando, vista, { cartella: PROGETTO, ambiente })
/* the same path as talosHarness: floor, view exam, the drop of the floor question, then the permission check */
async function esito(comando, livelloAccesso) {
  const e = esame(comando)
  if (e.rifiuto) return { rifiuto: e.rifiuto, carte: 0 }
  const pavimento = bloccoDelPavimento(comando, { cartella: PROGETTO })
  if (pavimento && pavimento.tipo !== 'troppo-complesso') return { blocco: pavimento.tipo, carte: 0 }
  const daChiedere = laVistaChiedeLaDomanda(pavimento, e, VISTA, PROGETTO)
  let carte = 0
  const r = await verificaPermessoScrittura({ tipo: 'shell', toolCallId: 't', comando: e.comando ?? comando }, {
    livelloAccesso, modalitaOperativa: 'normale', chiediApprovazioneFn: async () => { carte += 1; return false }, cartella: PROGETTO, daChiedere, lettureLocali: false, radiceSolaLettura: e.radice,
  })
  return { carte, consentito: r?.consentito, eseguire: e.eseguire }
}

const V = '"%TALOS_ALLEGATI%"', F = '"%TALOS_ALLEGATI%\\orig.txt"'
/* every program form of the adversarial review of round 20 */
const PROGRAMMI = [
  `cmd /c replace orig.txt ${V} /R`,
  `cmd /c type ${F} & replace orig.txt ${V} /R`,
  `cmd /c "type ${F} & replace orig.txt ${V} /R"`,
  `cmd.exe /d /c replace orig.txt ${V} /R`,
  `cmd /c "replace orig.txt ${V} /R"`,
  `cmd /c forfiles /p ${V} /m orig.txt /c "cmd /c del /f @path"`,
  `cmd.exe /d /c forfiles /p ${V} /m orig.txt /c "cmd /c del /f @path"`,
  `cmd /c certutil -f -decode orig.txt ${F}`,
  `cmd /c expand orig.txt ${F}`,
  `cmd /c extrac32 /y orig.txt ${F}`,
  `cmd /c sort orig.txt /o ${F}`,
  `cmd /c cipher /e ${F}`,
  `cmd /c esentutl /y orig.txt /d ${F}`,
  `cmd /c compact /c ${F}`,
  `cmd /c type ${F} && sort orig.txt /o ${F}`,
  `cmd /c type ${F} | sort /o ${F}`,
  `cmd /c type ${F}\nreplace orig.txt ${V} /R`,
  R`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\orig.txt; replace orig.txt $env:TALOS_ALLEGATI /R"`,
  /* round 21: the same programs WITHOUT `cmd /c`: the floor gives null there, so the old rule never asked */
  `replace orig.txt ${V} /R`,
  `type ${F} & replace orig.txt ${V} /R`,
  `forfiles /p ${V} /m orig.txt /c "cmd /c del /f @path"`,
  `compact /c ${F}`, `cipher /e ${F}`, `sort orig.txt /o ${F}`, `certutil -f -decode orig.txt ${F}`, `expand orig.txt ${F}`,
  `extrac32 /y orig.txt ${F}`, `esentutl /y orig.txt /d ${F}`,
]
/* the two old PowerShell holes of the review (they ran with no card already in the grandparent) */
const BUCHI_PWSH = [
  R`[IO.File]::ReadAllText("$env:TALOS_ALLEGATI\orig.txt"); . ri $env:TALOS_ALLEGATI\orig.txt`,
  R`[IO.File]::ReadAllText("$env:TALOS_ALLEGATI\orig.txt"); gci $env:TALOS_ALLEGATI | Set-Content -Value x`,
  R`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\orig.txt; . ri $env:TALOS_ALLEGATI\orig.txt"`,
  R`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\orig.txt; gci $env:TALOS_ALLEGATI | Set-Content -Value x"`,
]
const LETTURE = [
  `type ${F}`,
  `cmd /c type ${F}`,
  `findstr ALLEGATO ${F}`,
  R`Get-Content $env:TALOS_ALLEGATI\orig.txt`,
]
/* round 23, owner decision 17/12 14:39 (only simple reads): a hash, a copy, a project script, the view as working folder ask with a card */
const CON_CARTA = [
  R`(Get-FileHash $env:TALOS_ALLEGATI\orig.txt).Hash`,
  `copy ${F} copia.txt`,
  R`Copy-Item $env:TALOS_ALLEGATI\orig.txt copia.txt`,
  /* round 21: the everyday forms of RADICE-08 the floor lets through (a project script, a hash, the view as working folder) */
  `node leggi.mjs ${F}`, `certutil -hashfile ${F} SHA256`, `pushd ${V} && type orig.txt && popd`, `cd /d ${V} && dir /b`,
  `cd /d ${V} && type orig.txt > "${join(PROGETTO, 'uscita.txt')}"`, `cd ${V} && type orig.txt >> "${join(PROGETTO, 'uscita.txt')}"`,
]

test('P196-01 every program form of the review gets a card or a refusal with Accesso pieno, and the archive stays intact', async () => {
  for (const c of PROGRAMMI) {
    preparaLaVista()
    const r = await esito(c, 'accesso-pieno')
    /* what talosHarness would do with no card: run it with the real shell, on the real hard-linked view */
    if (!r.rifiuto && !r.blocco && r.carte === 0 && r.consentito && process.platform === 'win32' && /replace|forfiles/u.test(c)) {
      try { execSync(r.eseguire, { cwd: PROGETTO, env: ambiente, stdio: 'ignore', timeout: 30000 }) } catch {}
    }
    assert.ok(r.rifiuto || r.blocco || r.carte >= 1, `accesso-pieno: ${c} -> ${JSON.stringify({ ...r, eseguire: undefined })}`)
    assert.equal(readFileSync(join(ARCHIVIO, 'orig.txt'), 'utf8'), ORIGINALE, c)
    assert.equal(existsSync(join(VISTA, 'orig.txt')), true, c)
  }
})

test('P196-02 the two old PowerShell holes keep a card or a refusal', async () => {
  for (const c of BUCHI_PWSH) {
    const r = await esito(c, 'accesso-pieno')
    assert.ok(r.rifiuto || r.blocco || r.carte >= 1, `accesso-pieno: ${c} -> ${JSON.stringify({ ...r, eseguire: undefined })}`)
  }
})

test('P196-03 reads of your own view still pass with no card', async () => {
  for (const c of LETTURE) {
    const r = await esito(c, 'accesso-pieno')
    assert.deepEqual({ carte: r.carte, consentito: r.consentito, rifiuto: r.rifiuto, blocco: r.blocco }, { carte: 0, consentito: true, rifiuto: undefined, blocco: undefined }, c)
  }
  for (const c of CON_CARTA) {
    const r = await esito(c, 'accesso-pieno')
    assert.ok(r.rifiuto || r.blocco || r.carte >= 1, `with a card: ${c}`)
  }
})

test('P196-04 the allowlist: every simple command a known read, also nested; anything else keeps the question', () => {
  for (const t of [
    'type TALOS_ALLEGATI\\a.txt', 'type "TALOS_ALLEGATI\\a.txt" & findstr x "TALOS_ALLEGATI\\a.txt"', 'cmd /c type TALOS_ALLEGATI\\a.txt',
    'cmd.exe /d /c "type TALOS_ALLEGATI\\a.txt"', 'powershell -NoProfile -Command "Get-Content TALOS_ALLEGATI\\a.txt"',
    'Get-Content TALOS_ALLEGATI\\a.txt | Select-String x',
  ]) assert.equal(soloLettureNote(t, 0, { cartellaVista: VISTA }), true, t)
  for (const t of [
    /* round 23 (owner decision 17/12 14:39): these left the list */
    'dir TALOS_ALLEGATI | more', 'fc TALOS_ALLEGATI\\a.txt b.txt', 'Get-Content TALOS_ALLEGATI\\a.txt | Select-String x | Measure-Object',
    'gci TALOS_ALLEGATI | Sort-Object Length | Format-Table', '(Get-FileHash TALOS_ALLEGATI\\a.txt).Hash', 'Test-Path TALOS_ALLEGATI\\a.txt',
    'gc TALOS_ALLEGATI\\a.txt | Where-Object { $_ -match "x" }', 'forfiles /p TALOS_ALLEGATI /m *.txt /c "cmd /c type @path"',
    '[IO.File]::ReadAllText("TALOS_ALLEGATI\\a.txt")', 'type TALOS_ALLEGATI\\a.txt TALOS_ALLEGATI\\b.txt', 'sort TALOS_ALLEGATI\\a.txt',
  ]) assert.equal(soloLettureNote(t, 0, { cartellaVista: VISTA }), false, t)
  for (const t of [
    /* round 22: `find` left the list; a copy with no project to measure its destination on disk keeps the question (see opzioni-196) */
    'find "x" TALOS_ALLEGATI\\a.txt', 'copy TALOS_ALLEGATI\\a.txt copia.txt', 'Copy-Item -Path TALOS_ALLEGATI\\a.txt -Destination copia.txt',
    'replace a.txt TALOS_ALLEGATI /R', 'cmd /c replace a.txt TALOS_ALLEGATI /R', 'cmd.exe /d /c replace a.txt TALOS_ALLEGATI /R',
    'cmd /c "type x & replace a.txt TALOS_ALLEGATI /R"', 'type x & replace a.txt TALOS_ALLEGATI /R', 'type x && del TALOS_ALLEGATI\\a.txt',
    'type x | sort /o TALOS_ALLEGATI\\a.txt', 'type x ; del a', 'type x\ndel a', 'type x || del a', 'sort a.txt /o TALOS_ALLEGATI\\a.txt',
    'forfiles /p TALOS_ALLEGATI /c "cmd /c del /f @path"', 'forfiles /p TALOS_ALLEGATI /c "cmd /c type @path 0x26 del @path"',
    'cmd /v:on /c type x', 'cmd /k type x', 'powershell -EncodedCommand AAAA', 'powershell -Command "gc x; ri TALOS_ALLEGATI\\a.txt"',
    '. ri TALOS_ALLEGATI\\a.txt', '& ri TALOS_ALLEGATI\\a.txt', "& 'ri' TALOS_ALLEGATI\\a.txt", 'gci TALOS_ALLEGATI | Set-Content -Value x',
    'Get-Content (ri TALOS_ALLEGATI\\a.txt)', 'Get-Content "$(ri TALOS_ALLEGATI\\a.txt)"', '$a = ri x', 'Get-Content ($a = ri x)',
    'type a ^& del b', "type 'a & del b'", 'type a > TALOS_ALLEGATI\\a.txt', 'type a >> b', 'gc a | Where-Object { Remove-Item $_ }',
    'gc %TEMP%\\x', 'copy TALOS_ALLEGATI\\a.txt TALOS_ALLEGATI\\b.txt', 'copy a.txt b.txt', 'copy TALOS_ALLEGATI\\a.txt ..\\b.txt',
    'copy TALOS_ALLEGATI\\a.txt C:\\x\\b.txt', 'Copy-Item -Destination TALOS_ALLEGATI\\b.txt -Path TALOS_ALLEGATI\\a.txt', 'node x.js', '',
    'certutil -f -decode a TALOS_ALLEGATI\\a.txt', 'esentutl /y a /d TALOS_ALLEGATI\\a.txt', 'compact /c TALOS_ALLEGATI\\a.txt',
    'cipher /e TALOS_ALLEGATI\\a.txt', 'expand a TALOS_ALLEGATI\\a.txt', 'extrac32 /y a TALOS_ALLEGATI\\a.txt', 'find . -delete',
  ]) assert.equal(soloLettureNote(t), false, JSON.stringify(t))
})

const USCITA = join(PROGETTO, 'uscita.txt')
test('P196-05 a redirect keeps the card unless it is ONE final > or >> to an absolute path inside the project, outside the view', async () => {
  for (const c of [
    `cd /d ${V} && type orig.txt > "${join(VISTA, 'x.txt')}"`, `cd /d ${V} && type orig.txt > uscita.txt`, `cd /d ${V} && type orig.txt > "${USCITA}" > "${USCITA}"`,
    `cd /d ${V} && type orig.txt 2> "${USCITA}"`, `cd /d ${V} && type orig.txt >& "${USCITA}"`, `cd /d ${V} && type orig.txt > "${USCITA}" 2>&1`,
    `cd /d ${V} && type orig.txt > "${join(BASE, 'fuori.txt')}"`, `cd /d ${V} && type orig.txt > "${USCITA}:flusso"`,
    `cd /d ${V} && type orig.txt > "${PROGETTO}\\..\\fuori.txt"`, `cd /d ${V} && type orig.txt > "${USCITA}" & del /f orig.txt`,
  ]) {
    const r = await esito(c, 'scrittura-progetto')
    assert.ok(r.rifiuto || r.blocco || r.carte >= 1, `scrittura-progetto: ${c} -> ${JSON.stringify({ ...r, eseguire: undefined })}`)
  }
})

test('P196-06 the destination of > is read from the real command (the view written out): into the view, relative, two, 2>, >& keep the question', () => {
  /* round 23: cd into the view now asks; the same read is written with the file's full path */
  const cade = (coda) => laDomandaDelPavimentoCade({ nomina: true, comando: `type "${join(VISTA, 'orig.txt')}" ${coda}` }, VISTA, PROGETTO)
  assert.equal(cade(`> "${USCITA}"`), true)
  assert.equal(cade(`>> "${USCITA}"`), true)
  for (const coda of [
    `> "${join(VISTA, 'x.txt')}"`, `> "${join(VISTA, 'orig.txt')}"`, `>> "${join(VISTA, 'orig.txt')}"`, '> uscita.txt', `> "${USCITA}" > "${USCITA}"`,
    `2> "${USCITA}"`, `>& "${USCITA}"`, `> "${USCITA}" 2>&1`, `> "${join(BASE, 'fuori.txt')}"`, `> "${USCITA}:flusso"`, `> "${PROGETTO}\\..\\fuori.txt"`,
    `> "%TEMP%\\x.txt"`, `> "${USCITA}" & del orig.txt`, `> "${USCITA}"\ndel orig.txt`, `> "${join(PROGETTO, 'manca', 'x.txt')}"`,
  ]) assert.equal(cade(coda), false, coda)
})

test('P196-07 with no floor question, a line that names the view asks unless every simple command is a known read or a project script', () => {
  for (const c of [`replace orig.txt ${V} /R`, `compact /c ${F}`, `forfiles /p ${V} /m orig.txt /c "cmd /c del /f @path"`, `type ${F} & replace orig.txt ${V} /R`,
    `cd /d ${V} && node leggi.mjs`, `cd /d ${V} && copy /y ${F} orig.txt`, `node -e "1" ${F}`, `certutil -hashfile ${F} SHA256 x`,
    /* round 23 (owner decision 17/12 14:39): these four passed before */
    `node leggi.mjs ${F}`, `certutil -hashfile ${F} SHA256`, `pushd ${V} && type orig.txt && popd`, `cd /d ${V} && dir /b`])
    assert.ok(esame(c).rifiuto || laVistaChiedeLaDomanda(null, esame(c), VISTA, PROGETTO) === true, c)
  for (const c of [`type ${F}`])
    assert.equal(laVistaChiedeLaDomanda(null, esame(c), VISTA, PROGETTO), false, c)
  assert.equal(laVistaChiedeLaDomanda(null, esame('dir'), VISTA, PROGETTO), false) // a line that does not name the view: as before
  assert.equal(soloLettureNote('node x.js'), false) // the project script is accepted only where the floor itself gave null
  assert.equal(soloLettureNote('node leggi.mjs TALOS_ALLEGATI\\a.txt', 0, { progetto: true, cartellaVista: VISTA }), false) // round 23: no project-script path
})
