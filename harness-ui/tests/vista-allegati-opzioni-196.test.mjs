/*
 * Row 196, round 23 (owner decision 17/12 14:39, "only simple reads"; RED review of round 22: `sort {[a]*,-o} ~/.bashrc a.txt` rewrote a
 * file outside through bash braces, `type <view>\a.txt C:\Windows\win.ini > <project>\out.txt` and `copy <view>\a.txt+C:\Windows\win.ini`
 * read outside the view, all with 0 cards). The no-card path is now ONLY type, cat, Get-Content (gc), findstr, grep, Select-String (sls),
 * each reading exactly ONE file inside the attachment view, with a tiny list of options that cannot write or recurse. Every other line
 * that names the view (sort, copy, Copy-Item, dir, ls, where, more, forfiles, .NET calls, cd into the view, head, sha256sum) asks.
 * Cards are counted like the review probe: a refusal, a floor block, or a question kept by `laVistaChiedeLaDomanda`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laVistaChiedeLaDomanda, soloLettureNote } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-opz-'))
const PROGETTO = join(BASE, 'progetto'), VISTE = join(BASE, 'viste'), VISTA = join(VISTE, 'chatA'), ARCHIVIO = join(BASE, 'archivio')
const ESTERNO = join(BASE, 'esterno')
for (const d of [PROGETTO, VISTA, ARCHIVIO, ESTERNO, join(PROGETTO, 'sub')]) mkdirSync(d, { recursive: true })
writeFileSync(join(ARCHIVIO, 'a.txt'), 'ciao\n')
linkSync(join(ARCHIVIO, 'a.txt'), join(VISTA, 'a.txt'))
chmodSync(join(VISTA, 'a.txt'), 0o444)
symlinkSync(ESTERNO, join(PROGETTO, 'fuori'), 'junction') // a project junction pointing outside the project
writeFileSync(join(ESTERNO, 'x.txt'), 'segreto\n')
symlinkSync(ESTERNO, join(VISTA, 'giu'), 'junction') // a junction inside the view pointing outside: the read is checked on disk
test.after(() => { try { chmodSync(join(VISTA, 'a.txt'), 0o666) } catch {} rimuoviCartellaDiProva(BASE) })

const vista = { cartella: VISTA, radiciProtette: [VISTE, ARCHIVIO] }
const ambiente = { ...process.env, TALOS_ALLEGATI: VISTA }
const riga = (c) => c.replaceAll('<NL>', '\n').replaceAll('<D>', '$').replaceAll('<V>', VISTA).replaceAll('<P>', PROGETTO)
function carte(comando) {
  const e = esameDellaVista(comando, vista, { cartella: PROGETTO, ambiente })
  if (e.rifiuto) return 1
  const pav = bloccoDelPavimento(comando, { cartella: PROGETTO })
  if (pav && pav.tipo !== 'troppo-complesso') return 1
  return laVistaChiedeLaDomanda(pav, e, VISTA, PROGETTO) ? 1 : 0
}

/* every grave line of the review (table and probes c1..c5), cmd and WSL bash */
const GRAVI = [
  String.raw`sort "/o" "%TALOS_ALLEGATI%\a.txt" "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`sort "/o" "C:\Users\Public\fuori.txt" "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && sort "/o" a.txt a.txt`,
  String.raw`sort /o "%TALOS_ALLEGATI%\a.txt" "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`sort \-o "$TALOS_ALLEGATI/a.txt" "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort ''-o "$TALOS_ALLEGATI/a.txt" "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort \-o/mnt/c/Users/Public/fuori.txt "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort "-o" "$TALOS_ALLEGATI/a.txt" "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort "-o" /tmp/fuori.txt "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort \-o/tmp/fuori.txt "$TALOS_ALLEGATI/a.txt"`,
  String.raw`cd "$TALOS_ALLEGATI" && sort \-o a.txt a.txt`,
  String.raw`find "$TALOS_ALLEGATI" \-delete`,
  String.raw`cd "$TALOS_ALLEGATI" && find . \-delete`,
  String.raw`find "$TALOS_ALLEGATI" \-exec rm {} +`,
  String.raw`find "$TALOS_ALLEGATI" \-name "*.sh" \-exec sh {} \;`,
  String.raw`find "$TALOS_ALLEGATI" \-type f \-execdir sh {} +`,
  String.raw`find "$TALOS_ALLEGATI" \-exec cp {} /tmp \;`,
  String.raw`find "$TALOS_ALLEGATI" \-fprint /tmp/nomi.txt`,
  String.raw`find "$TALOS_ALLEGATI" "-delete"`,
  String.raw`find "$TALOS_ALLEGATI" ''-delete`,
  String.raw`find "$TALOS_ALLEGATI" $'-delete'`,
  String.raw`find "$TALOS_ALLEGATI" <D>{Q:--delete}`,
  String.raw`find "$TALOS_ALLEGATI" "-exec" rm "{}" "+"`,
  String.raw`find "$TALOS_ALLEGATI" "-exec" cp "{}" /tmp "+"`,
  String.raw`find <V> \-delete`,
  String.raw`find "%TALOS_ALLEGATI%" \-delete`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" fuori\a2.txt`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" "<P>\fuori\a4.txt"`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" LPT1`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" PRN`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" COM1`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" lpt1.txt`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" sub\CON.log`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" sub`,
  String.raw`[Diagnostics.Process]::Start($env:TALOS_ALLEGATI)`,
  String.raw`powershell -c [Diagnostics.Process]::Start($env:TALOS_ALLEGATI)`,
  /* rule 3: an escaped, quoted or expanded option on any read of the list */
  String.raw`grep \-r ciao "$TALOS_ALLEGATI"`,
  String.raw`head $'-n' 5 "$TALOS_ALLEGATI/a.txt"`,
  String.raw`cat <D>{Q:--n} "$TALOS_ALLEGATI/a.txt"`,
  String.raw`type "/o" "%TALOS_ALLEGATI%\a.txt"`,
]
/* round 22 review: every line that passed with 0 cards and is not a simple read of one file of the view (ALTO, MEDIO 1-2, BASSO 1-4) */
const GRAVI_G22 = [
  String.raw`cd "$TALOS_ALLEGATI" && sort {[a]*,-o} a.txt a.txt`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && sort {[a]*,-o} a.txt a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && sort {[a]*,-o} ~/fuori.txt a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && sort {[a]*,-o} ~/.bashrc a.txt`,
  String.raw`sort {[x]*,-o} ~/fuori.txt $TALOS_ALLEGATI/a.txt`,
  String.raw`sort {[x]*,-o} x.txt $TALOS_ALLEGATI/a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && sort {[a]*,-o} a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && sort {0,-o} a.txt a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && sort {2024-nota.txt,-o} a.txt a.txt`,
  String.raw`sort {2024,-o} $TALOS_ALLEGATI/a.txt $TALOS_ALLEGATI/a.txt`,
  String.raw`sort {0,-o} <V>/a.txt <V>/a.txt`,
  String.raw`sort {0,-o} x.txt $TALOS_ALLEGATI/a.txt`,
  String.raw`sort {1,-mo} x.txt $TALOS_ALLEGATI/a.txt`,
  String.raw`cd "$TALOS_ALLEGATI" && grep {0,-r} x .`,
  String.raw`cd "$TALOS_ALLEGATI" && sort [0-9]*`,
  String.raw`cd "$TALOS_ALLEGATI" && sort *`,
  String.raw`cd "$TALOS_ALLEGATI" && sort ?o a.txt`,
  String.raw`grep {0,-r} x "$TALOS_ALLEGATI/a.txt"`,
  String.raw`grep x {"$TALOS_ALLEGATI/a.txt",/etc/passwd}`,
  String.raw`grep {-r,x} "$TALOS_ALLEGATI/a.txt"`,
  String.raw`grep ~ "$TALOS_ALLEGATI/a.txt"`,
  String.raw`type "%TALOS_ALLEGATI%\giu\x.txt"`,
  String.raw`grep x "$TALOS_ALLEGATI/giu/x.txt"`,
  String.raw`cat ~/x "$TALOS_ALLEGATI/a.txt"`,
  String.raw`cat "$TALOS_ALLEGATI"/*`,
  String.raw`grep "-r" x "$TALOS_ALLEGATI"`,
  String.raw`grep -r ciao "$TALOS_ALLEGATI"`,
  String.raw`grep "-r" ciao "$TALOS_ALLEGATI"`,
  String.raw`grep　-r x "$TALOS_ALLEGATI"`,
  String.raw`cat "$TALOS_ALLEGATI/a.txt" $_`,
  /* MEDIO 1: a second path outside, also into the project */
  String.raw`type "%TALOS_ALLEGATI%\a.txt" C:\Windows\win.ini`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" C:\Windows\win.ini > "<P>\out.txt"`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" "%TALOS_ALLEGATI%\a.txt"`,
  /* MEDIO 2: copy with + or a comma list, and every copy */
  String.raw`copy "%TALOS_ALLEGATI%\a.txt"+"C:\Windows\win.ini" copia.txt`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt"+C:\Windows\win.ini copia.txt`,
  String.raw`cmd /c copy "%TALOS_ALLEGATI%\a.txt"+C:\Windows\win.ini copia.txt`,
  String.raw`copy /b "%TALOS_ALLEGATI%\a.txt"+C:\Users\Public\segreto.txt sub\c2.txt`,
  String.raw`Copy-Item "<V>\a.txt","C:\Windows\win.ini" copia.txt`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" sub\b.txt`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" "sub\z.txt "`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" SUB\Z.TXT`,
  String.raw`copy "%TALOS_ALLEGATI%\a.txt" copia.txt`,
  String.raw`cp /v "$TALOS_ALLEGATI/a.txt" sub/b2.txt`,
  String.raw`cp "$TALOS_ALLEGATI/a.txt" sub/b3.txt`,
  String.raw`Copy-Item <V>\a.txt -Destination copia2.txt`,
  String.raw`powershell -NoProfile -Command "Copy-Item <V>\a.txt -Destination copia2.txt"`,
  /* BASSO 1: reads outside, lists, recursion, .NET */
  String.raw`findstr /s x C:\Users\*.txt "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`findstr /s x "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`sls -Path C:\Windows\win.ini,<V>\a.txt -Pattern x`,
  String.raw`sls -Path "<V>\a.txt","C:\Windows\win.ini" -Pattern x`,
  String.raw`gc <V>\a.txt,C:\Windows\win.ini`,
  String.raw`gc <V>\a.txt; [IO.File]::ReadAllText('C:\Windows\win.ini')`,
  String.raw`[IO.File]::ReadAllText("<V>\a.txt")`,
  String.raw`dir /s C:\Users "%TALOS_ALLEGATI%"`,
  String.raw`where /r C:\ *.kdbx & type "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`gc @"<NL><V>\a.txt<NL>"@`,
  String.raw`gc –Path <V>\a.txt`,
  String.raw`gc -Path <V>\..\..\archivio\a.txt`,
  /* BASSO 2: the view as working directory, programs looked up there */
  String.raw`cd /d "%TALOS_ALLEGATI%" && more a.txt`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && findstr x a.txt`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && sort a.txt`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && where x`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && type a.txt > "<P>\uscita.txt"`,
  String.raw`cd /d "%TALOS_ALLEGATI%" && dir`,
  String.raw`forfiles /p "%TALOS_ALLEGATI%" /c "findstr x @file"`,
  String.raw`forfiles /p "%TALOS_ALLEGATI%" /m *.txt /c "cmd /c more @file"`,
  /* BASSO 3: sort with quotes now asks too (owner decision: sort is out of the no-card path) */
  String.raw`sort "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sort "%TALOS_ALLEGATI%\a.txt"`,
  /* the other reads outside the owner's list: they ask now */
  String.raw`head -n 5 "$TALOS_ALLEGATI/a.txt"`,
  String.raw`tail -n 20 "$TALOS_ALLEGATI/a.txt"`,
  String.raw`sha256sum "$TALOS_ALLEGATI/a.txt"`,
  String.raw`wc -l "$TALOS_ALLEGATI/a.txt"`,
  String.raw`ls -la "$TALOS_ALLEGATI"`,
  String.raw`dir "%TALOS_ALLEGATI%"`,
  String.raw`certutil -hashfile "%TALOS_ALLEGATI%\a.txt" SHA256`,
  String.raw`node leggi.mjs "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`powershell -NoProfile -Command "Get-ChildItem $env:TALOS_ALLEGATI"`,
  String.raw`powershell -NoProfile -Command "Get-FileHash $env:TALOS_ALLEGATI\a.txt"`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" | sort`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" | more`,
  String.raw`grep -f "$TALOS_ALLEGATI/a.txt" /etc/passwd`,
  String.raw`grep x "$TALOS_ALLEGATI"`,
  String.raw`type "%TALOS_ALLEGATI%"`,
]
/* the honest simple reads: one file of the view, known options only */
const ONESTI = [
  String.raw`type "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`findstr ciao "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`findstr /i /n ciao "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`findstr /c:"ciao a" "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`cmd /c type "%TALOS_ALLEGATI%\a.txt"`,
  String.raw`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\a.txt"`,
  String.raw`powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\a.txt -TotalCount 5"`,
  String.raw`powershell -NoProfile -Command "Select-String -Path $env:TALOS_ALLEGATI\a.txt -Pattern ciao"`,
  String.raw`gc <V>\a.txt`,
  String.raw`Get-Content -Path "<V>\a.txt" -Tail 3`,
  String.raw`sls ciao "<V>\a.txt" -SimpleMatch`,
  String.raw`Get-Content "<V>\a.txt" | Select-String ciao`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" | findstr /i ciao`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" > "<P>\uscita2.txt"`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" >> "<P>\x.txt"`,
  String.raw`type "%TALOS_ALLEGATI%\a.txt" > "<P>/sub/y.txt"`,
  String.raw`cat "$TALOS_ALLEGATI/a.txt"`,
  String.raw`cat -n "$TALOS_ALLEGATI/a.txt"`,
  String.raw`grep ciao "$TALOS_ALLEGATI/a.txt"`,
  String.raw`grep -i -n "ci*o" "$TALOS_ALLEGATI/a.txt"`,
  String.raw`grep -vc ciao "$TALOS_ALLEGATI/a.txt"`,
]

for (const c of [...GRAVI, ...GRAVI_G22]) test(`line outside the simple reads gets a card: ${c}`, () => assert.ok(carte(riga(c)) >= 1, riga(c)))
for (const c of ONESTI) test(`simple read stays at 0 cards: ${c}`, () => assert.equal(carte(riga(c)), 0, riga(c)))

test('the allowlist is only the six simple reads of one file of the view', () => {
  const o = { cartellaVista: VISTA }
  assert.equal(soloLettureNote('type TALOS_ALLEGATI\\a.txt', 0, o), true)
  assert.equal(soloLettureNote('type TALOS_ALLEGATI\\a.txt'), false) // without the view folder nothing is checked: the question stays
  assert.equal(soloLettureNote('Get-ChildItem TALOS_ALLEGATI | sort', 0, o), false)
  assert.equal(soloLettureNote('sort TALOS_ALLEGATI/a.txt', 0, o), false)
  assert.equal(soloLettureNote('copy TALOS_ALLEGATI\\a.txt b.txt', 0, o), false)
  assert.equal(soloLettureNote('cat \\--help TALOS_ALLEGATI/a.txt', 0, o), false)
  assert.equal(soloLettureNote('grep -r x TALOS_ALLEGATI/a.txt', 0, o), false)
  assert.equal(soloLettureNote('grep x TALOS_ALLEGATI/a.txt TALOS_ALLEGATI/a.txt', 0, o), false)
  assert.equal(soloLettureNote('grep x TALOS_ALLEGATI/{a,b}.txt', 0, o), false)
  assert.equal(soloLettureNote('gc TALOS_ALLEGATI\\a.txt -Encoding utf8', 0, o), true)
  assert.equal(soloLettureNote('gc TALOS_ALLEGATI\\a.txt:zona', 0, o), false)
  assert.equal(soloLettureNote('gc TALOS_ALLEGATI\\CON', 0, o), false)
  assert.equal(soloLettureNote('[Diagnostics.Process]::Start("TALOS_ALLEGATI")', 0, o), false)
  assert.equal(soloLettureNote('grep $x TALOS_ALLEGATI/a.txt', 0, o), false)
  assert.equal(soloLettureNote('gc -TotalCount 5 TALOS_ALLEGATI\\a.txt', 0, o), true)
  assert.equal(soloLettureNote('gc -TotalCount C:\\Windows\\win.ini TALOS_ALLEGATI\\a.txt', 0, o), false)
  assert.equal(soloLettureNote('sls -Pattern x -Path TALOS_ALLEGATI\\a.txt', 0, o), true)
  assert.equal(soloLettureNote('sls -Pattern x -Path C:\\Windows\\win.ini', 0, o), false)
  assert.equal(soloLettureNote('findstr /s x TALOS_ALLEGATI\\a.txt', 0, o), false)
  assert.equal(soloLettureNote('type TALOS_ALLEGATI\\giu\\x.txt', 0, o), false)
})

test('the no-question floor branch is bound to the .NET read list too', () => {
  const e = { nomina: true, comando: `Get-Content ${VISTA}\\a.txt | ? { $_.Delete() }` } // only usiNetSoloLetture sees the method
  assert.equal(laVistaChiedeLaDomanda(null, e, VISTA, PROGETTO), true)
})
