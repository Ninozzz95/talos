/*
 * Row 196, round 26 (review of round 25, YELLOW).
 * - MEDIUM: with the ANSI code page 1252, Windows converts by best-fit letters and marks such as U+01C0, U+01C3, U+02BA, U+030E, U+02CB,
 *   U+0300, U+0302, U+0303, U+02CD, U+0331, U+0332 into | ! " ` ^ ~ _. No lookalike list: on the no-card path every character of the raw
 *   command must round-trip through Windows-1252 (the set is built from the 1252 table). Anything else gets the card.
 * - The probes the review could only read: variable spellings, ASCII-only lines, odd names, invisible and fullwidth characters.
 * - Every regex on the path is timed on 100 KB adversarial inputs: one call over 1 s fails.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { esameDellaVista, laVistaChiedeLaDomanda } from '../src/kernel/vista-allegati-shell.mjs'
import { bloccoDelPavimento } from '../src/kernel/pavimento-comandi.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const BASE = mkdtempSync(join(tmpdir(), 'talos-vista-g26-'))
const PROGETTO = join(BASE, 'progetto'), VISTE = join(BASE, 'viste'), VISTA = join(VISTE, 'chatA'), ARCHIVIO = join(BASE, 'archivio')
for (const d of [PROGETTO, VISTA, ARCHIVIO]) mkdirSync(d, { recursive: true })
writeFileSync(join(ARCHIVIO, 'a.txt'), 'ciao\n')
writeFileSync(join(ARCHIVIO, 'città.txt'), 'ciao\n')
linkSync(join(ARCHIVIO, 'a.txt'), join(VISTA, 'a.txt'))
linkSync(join(ARCHIVIO, 'città.txt'), join(VISTA, 'città.txt'))
chmodSync(join(VISTA, 'a.txt'), 0o444)
test.after(() => { try { chmodSync(join(VISTA, 'a.txt'), 0o666) } catch {} rimuoviCartellaDiProva(BASE) })

const vista = { cartella: VISTA, radiciProtette: [VISTE, ARCHIVIO] }
const ambiente = { ...process.env, TALOS_ALLEGATI: VISTA }
function carte(comando, cartella = PROGETTO) {
  const e = esameDellaVista(comando, vista, { cartella, ambiente })
  if (e.rifiuto) return 1
  const pav = bloccoDelPavimento(comando, { cartella })
  if (pav && pav.tipo !== 'troppo-complesso') return 1
  return laVistaChiedeLaDomanda(pav, e, VISTA, cartella) ? 1 : 0
}
const chiede = (lista) => { for (const c of lista) assert.equal(carte(c), 1, JSON.stringify(c)) }

/* the 11 of the review plus the three that become an apostrophe (already lookalikes in round 25) */
const BEST_FIT = ['\u01c0', '\u01c3', '\u02ba', '\u030e', '\u02cb', '\u0300', '\u0302', '\u0303', '\u02cd', '\u0331', '\u0332', '\u02b9', '\u02bc', '\u02c8']

test('round 26: the honest reads still have no card (precomposed letters are in Windows-1252)', () => {
  for (const c of [
    String.raw`type "%TALOS_ALLEGATI%\a.txt"`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt`,
    String.raw`findstr /i ciao "%TALOS_ALLEGATI%\a.txt"`,
    String.raw`gc $env:TALOS_ALLEGATI\città.txt`,
    String.raw`type "%TALOS_ALLEGATI%\città.txt"`,
    'gc $env:TALOS_ALLEGATI\\caf\u00e9.txt',
  ]) assert.equal(carte(c), 0, c)
})

test('round 26 MEDIUM: each of the 14 best-fit characters inside a file name asks (gc, type, findstr)', () => {
  assert.equal(BEST_FIT.length, 14)
  for (const ch of BEST_FIT) {
    chiede([
      `gc $env:TALOS_ALLEGATI\\a${ch}b.txt`,
      `type "%TALOS_ALLEGATI%\\a${ch}b.txt"`,
      `findstr /i ciao "%TALOS_ALLEGATI%\\a${ch}b.txt"`,
      `cmd /c type "%TALOS_ALLEGATI%\\a${ch}b.txt"`,
    ])
  }
  chiede(['gc $env:TALOS_ALLEGATI\\cafe\u0301.txt']) // a combining accent is not in 1252: the card (precomposed café passes)
})

test('round 26 MEDIUM: a real cmd.exe run on code page 1252 turns U+0302 into ^ and U+0332 into _ (echo only)', { skip: process.platform !== 'win32' }, () => {
  const r = spawnSync('cmd.exe', ['/d', '/c', 'chcp 1252>nul & echo a\u0302b\u0332c'], { encoding: 'latin1', timeout: 20000, windowsHide: true })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /a\^b_c/u)
})

test('round 26 probes: variable spellings ask (or are refused)', () => {
  chiede([
    String.raw`type "%TALOS_ALLEGATI:~0%\a.txt"`,
    String.raw`cmd /v:on /c type "!TALOS_ALLEGATI!\a.txt"`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type "%TALOS^_ALLEGATI%\a.txt"`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type %TALOS^_ALLEGATI%\a.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & type "!TALOS_ALLEGATI!\a.txt"`,
    'gc ${env:TALOS_ALLEGATI}\\..\\x\\a.txt',
    'Remove-Item ${env:TALOS_ALLEGATI}\\a.txt',
    'gc $env:TALOS_ALLEGATI\\a.txt; gc ${env:TALOS_ALLEGATI}\\a.txt',
    String.raw`Get-ChildItem env: ; gc $env:TALOS_ALLEGATI\a.txt`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; Get-ChildItem env:`,
    String.raw`set /a x=1 & type "%TALOS_ALLEGATI%\a.txt"`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & set /a x=1`,
  ])
})

/*
 * Written down, not a card: cmd looks up `%TALOS^_ALLEGATI%` with the caret inside the name (no such variable, the text stays) and
 * `!TALOS_ALLEGATI!` without /v:on is plain text, so these read a project folder literally named that: a project read like any other,
 * judged by the floor, not the view. `${env:TALOS_ALLEGATI}` and `$env:talos_allegati` are the view itself (PowerShell ignores case):
 * an honest read of a view file. The parent and write forms of `${env:...}` are refused above.
 */
test('round 26 probes: the spellings that stay simple reads', () => {
  for (const c of [
    String.raw`type "%TALOS^_ALLEGATI%\a.txt"`,
    String.raw`type %TALOS^_ALLEGATI%\a.txt`,
    String.raw`type "!TALOS_ALLEGATI!\a.txt"`,
    'gc ${env:TALOS_ALLEGATI}\\a.txt',
    String.raw`gc $env:talos_allegati\a.txt`,
  ]) assert.equal(carte(c), 0, c)
})

test('round 26 probes: ASCII-only lines with separators, pipes, redirections, sub-expressions, -EncodedCommand ask', () => {
  chiede([
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; Remove-Item x.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" && del x.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" | sort`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" > C:\Windows\Temp\x.txt`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt > ..\x.txt`,
    String.raw`gc $(Join-Path $env:TALOS_ALLEGATI a.txt)`,
    String.raw`gc $env:TALOS_ALLEGATI\a.txt; powershell -EncodedCommand ZQBjAGgAbwAgAHgA`,
    String.raw`powershell -EncodedCommand ZQBjAGgAbwAgAHgA; gc $env:TALOS_ALLEGATI\a.txt`,
    String.raw`type "%TALOS_ALLEGATI%\a.txt" & del x.txt`,
    String.raw`cmd /c type "%TALOS_ALLEGATI%\a.txt" & del x.txt`,
    String.raw`cmd /c "type "%TALOS_ALLEGATI%\a.txt" & del x.txt"`,
  ])
})

test('round 26 probes: cmd /c around one honest read is still the same honest read', () => {
  assert.equal(carte(String.raw`cmd /c type "%TALOS_ALLEGATI%\a.txt"`), 0)
})

test('round 26 probes: odd names ask ([a] is a PowerShell wildcard, () a cmd group, .., devices)', () => {
  chiede([
    String.raw`gc $env:TALOS_ALLEGATI\[a].txt`,
    String.raw`type "%TALOS_ALLEGATI%\[a].txt"`,
    String.raw`type "%TALOS_ALLEGATI%\x(1).ps1"`,
    String.raw`gc $env:TALOS_ALLEGATI\x(1).ps1`,
    String.raw`gc $env:TALOS_ALLEGATI\..`,
    String.raw`type "%TALOS_ALLEGATI%\..\x.txt"`,
    String.raw`type "%TALOS_ALLEGATI%\CON"`,
    String.raw`gc $env:TALOS_ALLEGATI\NUL`,
    String.raw`type "%TALOS_ALLEGATI%\COM1.txt"`,
    String.raw`gc $env:TALOS_ALLEGATI\com1.txt`,
  ])
})

test('round 26 probes: U+2028, U+0085, fullwidth letters and a combining mark after a quote ask', () => {
  chiede([
    'gc $env:TALOS_ALLEGATI\\a.txt\u2028-Wait',
    'gc $env:TALOS_ALLEGATI\\a.txt\u0085-Wait',
    'type "%TALOS_ALLEGATI%\\a.txt"\u2028',
    'gc $env:TALOS_ALLEGATI\\\uff41.txt', // fullwidth a: best-fit turns it into a
    'type "%TALOS_ALLEGATI%\\\uff41\uff42.txt"',
    '\uff47\uff43 $env:TALOS_ALLEGATI\\a.txt', // fullwidth gc
    'type "%TALOS_ALLEGATI%\\a.txt"\u0301',
    'type "\u0301%TALOS_ALLEGATI%\\a.txt"',
    "gc '$env:TALOS_ALLEGATI\\a.txt'\u0300",
  ])
})

test('round 26: every rule on the path is linear on 100 KB adversarial inputs (each call under 1 s)', () => {
  const K = 100 * 1024
  const casi = [
    `gc $env:TALOS_ALLEGATI\\${'a'.repeat(K)}\u01c0`,
    `gc $env:TALOS_ALLEGATI\\${'\u00e9'.repeat(K)}\u0302`,
    `type "%TALOS_ALLEGATI%\\${'a('.repeat(K / 2)}"`,
    `type "%TALOS_ALLEGATI%\\${'a.'.repeat(K / 2)}!`,
    `gc $env:TALOS_ALLEGATI\\a.txt${' '.repeat(K)}\u0085`,
    `gc $env:TALOS_ALLEGATI\\${'a\\'.repeat(K / 2)}x`,
    `findstr /i ${'"a'.repeat(K / 2)} "%TALOS_ALLEGATI%\\a.txt"`,
    `gc $env:TALOS_ALLEGATI\\${'\uff41'.repeat(K)}`,
    `gc $env:TALOS_ALLEGATI\\a.txt;${'%x'.repeat(K / 2)}`,
  ]
  for (const c of casi) {
    const t0 = performance.now()
    const v = carte(c)
    const ms = performance.now() - t0
    assert.ok(ms < 1000, `${ms.toFixed(0)} ms on ${JSON.stringify(c.slice(0, 40))}`)
    assert.equal(v, 1, JSON.stringify(c.slice(0, 40)))
  }
})
