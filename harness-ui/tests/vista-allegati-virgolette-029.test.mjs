/*
 * 029 (judge 17/12 11:50): `espandiLaVista` put the folder of the attached files into the command WITHOUT quotes. With a space or `&` in the
 * Windows profile name (`C:\Users\Mario Rossi\...`), `type %TALOS_ALLEGATI%\a.txt` became two commands (cmd) or two arguments (bash, PowerShell).
 * The cure quotes the path for the shell that runs it, keeps it bare inside quotes the command already has, and refuses (never a silent
 * pass) when it cannot be made safe. The checked string and the executed string stay the same string.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/kernel/vista-allegati-shell.mjs';

const W = { piattaforma: 'win32' };
const L = { piattaforma: 'linux' };
const coda = '\\AppData\\Roaming\\TALOS\\sessions\\viste-allegati\\s1';
const SPAZIO = `C:\\Users\\Mario Rossi${coda}`;
const ECOMM = `C:\\Users\\Mario R&x${coda}`;
const APICE = `C:\\Users\\O'Brien${coda}`;
const CENTO = `C:\\Users\\50%off${coda}`;
const PIANO = `C:\\Users\\pippo${coda}`;
const espandi = (c, p, o) => V.espandiLaVista(c, p, o);

test('VIRGOLETTE-01 cmd: the bare variable is quoted as a whole word (space, &, apostrophe); % is refused', () => {
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', SPAZIO, W), `type "${SPAZIO}\\a.txt"`);
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', ECOMM, W), `type "${ECOMM}\\a.txt"`);
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', APICE, W), `type "${APICE}\\a.txt"`);
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', CENTO, W), null, 'cmd expands % even inside quotes');
  assert.equal(espandi('type $TALOS_ALLEGATI\\a.txt & echo ok', ECOMM, W), `type "${ECOMM}\\a.txt" & echo ok`, 'the model form runs in cmd too');
  assert.equal(espandi('dir %TALOS_ALLEGATI%\\', SPAZIO, W), `dir "${SPAZIO}"`, 'no \\" at the end of the quoted word');
});

test('VIRGOLETTE-02 cmd: inside quotes the path goes in bare, never quoted twice', () => {
  assert.equal(espandi('type "%TALOS_ALLEGATI%\\a b.txt"', SPAZIO, W), `type "${SPAZIO}\\a b.txt"`);
  assert.equal(espandi('type "%TALOS_ALLEGATI%\\a b.txt"', ECOMM, W), `type "${ECOMM}\\a b.txt"`);
  assert.equal(espandi('cat "$TALOS_ALLEGATI/a.txt"', ECOMM, W), `cat "${ECOMM}/a.txt"`);
  assert.equal(espandi('type "%TALOS_ALLEGATI%\\a.txt"', CENTO, W), null);
});

test('VIRGOLETTE-03 cmd: escaped quotes and a word that runs into a quote are refused, not guessed', () => {
  assert.equal(espandi('type ^"%TALOS_ALLEGATI%\\a.txt^"', ECOMM, W), null, '^" is a plain character for cmd: the & would be bare');
  assert.equal(espandi('type %TALOS_ALLEGATI%"\\a b.txt"', ECOMM, W), null);
  assert.equal(espandi('wsl bash -c \'cat "$TALOS_ALLEGATI/a.txt"\'', APICE, W), null, "an apostrophe inside a bash -c '...' string");
});

test('VIRGOLETTE-04 PowerShell: single quotes around the word, bare inside its quotes; &, apostrophe, % and $ in the tail refused', () => {
  assert.equal(espandi('powershell -NoProfile -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', SPAZIO, W), `powershell -NoProfile -Command "Get-Content '${SPAZIO}\\a.txt'"`);
  assert.equal(espandi('powershell -Command "Get-Content \'$env:TALOS_ALLEGATI\\a b.txt\'"', SPAZIO, W), `powershell -Command "Get-Content '${SPAZIO}\\a b.txt'"`);
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', ECOMM, W), null);
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', APICE, W), null);
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', CENTO, W), null);
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\$n"', SPAZIO, W), null, 'quoting would stop $n');
});

test('VIRGOLETTE-05 bash: single quotes around the path, double when it has an apostrophe; inside quotes bare or refused', () => {
  const sp = '/home/mario rossi/.talos/viste/s1', ec = '/home/mario&x/.talos/viste/s1', ap = "/home/o'brien/.talos/viste/s1", ce = '/home/50%off/.talos/viste/s1';
  assert.equal(espandi('cat $TALOS_ALLEGATI/a.txt', sp, L), `cat '${sp}'/a.txt`);
  assert.equal(espandi('cat $TALOS_ALLEGATI/a.txt', ec, L), `cat '${ec}'/a.txt`);
  assert.equal(espandi('cat $TALOS_ALLEGATI/a.txt', ap, L), `cat "${ap}"/a.txt`);
  assert.equal(espandi('cat ${TALOS_ALLEGATI}/a.txt', ce, L), `cat '${ce}'/a.txt`);
  assert.equal(espandi('cat "$TALOS_ALLEGATI/a b.txt"', ec, L), `cat "${ec}/a b.txt"`);
  assert.equal(espandi('cat "$TALOS_ALLEGATI/a b.txt"', ap, L), `cat "${ap}/a b.txt"`);
  assert.equal(espandi('cat "$TALOS_ALLEGATI/a.txt"', '/home/a$b c/v', L), null, '$ inside double quotes');
  assert.equal(espandi("cat '$TALOS_ALLEGATI/a.txt'", sp, L), `cat '${sp}/a.txt'`);
  assert.equal(espandi("cat '$TALOS_ALLEGATI/a.txt'", ap, L), null);
  assert.equal(espandi('cat $env:TALOS_ALLEGATI/a.txt', sp, L), null, 'the PowerShell form outside Windows');
});

test('VIRGOLETTE-06 reverse: a plain profile path is expanded exactly as before', () => {
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', PIANO, W), `type ${PIANO}\\a.txt`);
  assert.equal(espandi('cat "$TALOS_ALLEGATI/x.bin"', PIANO, W), `cat "${PIANO}/x.bin"`);
  assert.equal(espandi('Get-Content $env:TALOS_ALLEGATI\\a.txt', PIANO, W), `Get-Content ${PIANO}\\a.txt`);
  assert.equal(espandi('cat ${TALOS_ALLEGATI}/a $TALOS_ALLEGATI/b', '/home/pippo/.talos/v/s1', L), 'cat /home/pippo/.talos/v/s1/a /home/pippo/.talos/v/s1/b');
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', PIANO), `type ${PIANO}\\a.txt`, 'without options too');
  assert.equal(espandi('git status', SPAZIO, W), 'git status');
});

test('VIRGOLETTE-07 the check and the run see the same quoted string; an unsafe path is refused with its own reason', () => {
  const vista = (c) => ({ cartella: c, radiciProtette: [c.replace(/\\s1$/u, ''), c.replace(/viste-allegati\\s1$/u, 'allegati')] });
  const o = { cartella: 'C:\\T\\progetto', piattaforma: 'win32', ambiente: {} };
  const e = V.esameDellaVista('type %TALOS_ALLEGATI%\\a.txt', vista(ECOMM), o);
  assert.equal(e.rifiuto, undefined);
  assert.equal(e.comando, `type "${ECOMM}\\a.txt"`);
  assert.equal(e.eseguire, e.comando);
  const r = V.esameDellaVista('type %TALOS_ALLEGATI%\\a.txt', vista(CENTO), o);
  assert.ok(typeof V.MOTIVO_VISTA_VIRGOLETTE === 'string' && V.MOTIVO_VISTA_VIRGOLETTE.startsWith('REFUSED.'));
  assert.equal(r.rifiuto, V.MOTIVO_VISTA_VIRGOLETTE);
  assert.equal(r.eseguire, undefined);
  const p = V.esameDellaVista('type %TALOS_ALLEGATI%\\a.txt', vista(PIANO), o);
  assert.equal(p.comando, `type ${PIANO}\\a.txt`, 'plain path: as before');
});

// Round 2 (judge's adversarial review, YELLOW): the cases of the review, each with what must come out (null = refused, the command asks).
const nel = (nome) => `C:\\Users\\${nome}\\viste\\chat1`;

test('VIRGOLETTE-08 typographic quotes (U+2018-U+201E) and fullwidth quotes in the folder: refused, PowerShell closes its strings on them', () => {
  const tipografico = nel('O\u2019Brien');
  const attacco = "powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt; Write-Output 'Z; Remove-Item C:\\T\\p\\vittima.txt; #'\"";
  assert.equal(espandi(attacco, tipografico, W), null, 'O\u2019Brien would close the quotes and run Remove-Item');
  assert.equal(espandi("powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt; Write-Output 'Z; Remove-Item $env:TALOS_ALLEGATI\\a.txt; #'\"", tipografico, W), null);
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', tipografico, W), null, 'inside the double quotes of cmd too');
  for (const q of ['\u2018', '\u201A', '\u201B', '\u201C', '\u201D', '\u201E', '\uFF02', '\uFF07']) {
    assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', nel(`a${q}b c`), W), null, `PowerShell ${q.codePointAt(0).toString(16)}`);
    assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', nel(`a${q}b c`), W), null, `cmd ${q.codePointAt(0).toString(16)}`);
  }
  assert.equal(espandi('type %TALOS_ALLEGATI%\\a.txt', nel('Zo\u00eb x'), W), `type "${nel('Zo\u00eb x')}\\a.txt"`, 'a letter with an accent is not a quote');
});

test('VIRGOLETTE-09 PowerShell: an apostrophe or doubled quotes the count cannot place means refused, never a bare path', () => {
  const p = nel('Mario Rossi');
  assert.equal(espandi("echo it's & powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt\"", p, W), null, 'apostrophe outside the PowerShell string');
  assert.equal(espandi("echo it's & powershell -Command Get-Content $env:TALOS_ALLEGATI\\a.txt", p, W), null, 'apostrophe before, no double quotes');
  assert.equal(espandi("pwsh -c \"Write-Output \"\"it's\"\"; Get-Content $env:TALOS_ALLEGATI\\a.txt\"", p, W), null, 'doubled quotes');
  assert.equal(espandi('pwsh -c "Get-Content ""$env:TALOS_ALLEGATI\\a.txt"""', p, W), null);
  assert.equal(espandi('pwsh -c "Write-Output ""see $env:TALOS_ALLEGATI\\a.txt now"""', p, W), null, 'inside a PowerShell double-quoted string the apostrophes would be text');
  assert.equal(espandi("powershell -c \"Write-Output 'a\" \"b'; Get-Content $env:TALOS_ALLEGATI\\a.txt\"", p, W), null, 'apostrophes in another double-quoted string');
  assert.equal(espandi('powershell -c "Write-Output `\'; Get-Content $env:TALOS_ALLEGATI\\a.txt"', p, W), null, 'a backtick before the path');
  assert.equal(espandi("powershell -Command \"Get-Content '$env:TALOS_ALLEGATI\\a.txt'\"", p, W), `powershell -Command "Get-Content '${p}\\a.txt'"`, 'the apostrophes of the same string still count');
});

test('VIRGOLETTE-10 PowerShell: a word that runs into a double quote is refused, as cmd already does', () => {
  const p = nel('Mario Rossi');
  assert.equal(espandi('powershell -Command Get-Content $env:TALOS_ALLEGATI"\\a.txt"', p, W), null);
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI"\\a.txt', p, W), null, 'the closing quote of cmd glued to more text');
  assert.equal(espandi('powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', p, W), `powershell -Command "Get-Content '${p}\\a.txt'"`, 'the closing quote of cmd still ends the word');
});

test('VIRGOLETTE-11 cmd: the path inside a quoted command line for another shell, or inside %%, is refused', () => {
  const p = nel('Mario Rossi');
  assert.equal(espandi('cmd /c "type %TALOS_ALLEGATI%\\evil.bat"', nel('R&x'), W), null, 'the inner cmd would split on &');
  assert.equal(espandi("powershell -Command \"Get-Content %TALOS_ALLEGATI%\\a.txt; Write-Output 'Z; Remove-Item C:\\T\\p\\v.txt; #'\"", nel("O'Brien"), W), null, "the apostrophe of O'Brien opens a PowerShell string");
  assert.equal(espandi('powershell -Command "Get-Content %TALOS_ALLEGATI%\\a.txt"', p, W), null);
  assert.equal(espandi("python -c \"print(open(r'%TALOS_ALLEGATI%\\a.txt').read())\"", p, W), null, 'in doubt, refused');
  assert.equal(espandi('call type %%TALOS_ALLEGATI%%\\a.txt', p, W), null);
  assert.equal(espandi('type "%TALOS_ALLEGATI%\\a.txt"', p, W), `type "${p}\\a.txt"`, 'one quoted argument stays as it was');
  assert.equal(espandi('cmd /c "type %TALOS_ALLEGATI%\\a.txt"', nel('pippo'), W), `cmd /c "type ${nel('pippo')}\\a.txt"`, 'a plain path: as before');
});

test('VIRGOLETTE-12 every case of the review (casi1 and casi2, Windows): the expected command or a refusal', () => {
  const casi = [
    ['Mario Rossi', [
      ['type %TALOS_ALLEGATI%\\a.txt', 'type "P\\a.txt"'],
      ['type "%TALOS_ALLEGATI%\\a.txt"', 'type "P\\a.txt"'],
      ['type %TALOS_ALLEGATI%\\a.txt>out.txt', 'type "P\\a.txt">out.txt'],
      ['for %f in (%TALOS_ALLEGATI%\\*) do type %f', 'for %f in ("P\\*") do type %f'],
      ['findstr /s foo %TALOS_ALLEGATI%\\*', 'findstr /s foo "P\\*"'],
      ['copy %TALOS_ALLEGATI%\\a.txt .', 'copy "P\\a.txt" .'],
      ['copy a.txt %TALOS_ALLEGATI%\\b.txt', 'copy a.txt "P\\b.txt"'],
      ['cat $TALOS_ALLEGATI/a.txt', 'cat "P/a.txt"'],
      ['cat "$TALOS_ALLEGATI/a.txt"', 'cat "P/a.txt"'],
      ['cat ${TALOS_ALLEGATI}/a.txt | head', 'cat "P/a.txt" | head'],
      ['powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', "powershell -Command \"Get-Content 'P\\a.txt'\""],
      ["powershell -Command \"Get-Content '$env:TALOS_ALLEGATI\\a.txt'\"", "powershell -Command \"Get-Content 'P\\a.txt'\""],
      ['powershell -Command Get-Content $env:TALOS_ALLEGATI\\a.txt', "powershell -Command Get-Content 'P\\a.txt'"],
      ['powershell -Command "Get-Content %TALOS_ALLEGATI%\\a.txt"', null],
      ["echo it's & powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt\"", null],
      ["pwsh -c \"Write-Output \"\"it's\"\"; Get-Content $env:TALOS_ALLEGATI\\a.txt\"", null],
      ['pwsh -c "Get-Content ""$env:TALOS_ALLEGATI\\a.txt"""', null],
      ['powershell -Command Get-Content $env:TALOS_ALLEGATI"\\a.txt"', null],
      ["python -c \"print(open(r'%TALOS_ALLEGATI%\\a.txt').read())\"", null],
      ['cmd /c "type %TALOS_ALLEGATI%\\a.txt"', null],
      ['type %TALOS_ALLEGATI%\\', 'type "P"'],
      ['type %TALOS_ALLEGATI%\\\\\\', 'type "P"'],
      ['echo ^"%TALOS_ALLEGATI%\\a.txt', null],
      ['type %TALOS_ALLEGATI%^\n\\a.txt', null],
      ['type %TALOS_ALLEGATI%\\a.txt\nrem x', 'type "P\\a.txt"\nrem x'],
      ['call type %%TALOS_ALLEGATI%%\\a.txt', null],
      ["cat $'\\'' $TALOS_ALLEGATI/a.txt", "cat $'\\'' \"P/a.txt\""],
      ['type %TALOS_ALLEGATI%%TALOS_ALLEGATI%', null],
      ['type %TALOS_ALLEGATI%\\a.txt^&del x', null],
    ]],
    ['O\u2019Brien', [
      ["powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt; Write-Output 'Z; Remove-Item C:\\T\\p\\v.txt; #'\"", null],
      ["powershell -Command \"Get-Content $env:TALOS_ALLEGATI\\a.txt; Write-Output 'Z; Remove-Item $env:TALOS_ALLEGATI\\a.txt; #'\"", null],
      ['type %TALOS_ALLEGATI%\\a.txt', null],
    ]],
    ["O'Brien", [
      ["powershell -Command \"Get-Content %TALOS_ALLEGATI%\\a.txt; Write-Output 'Z; Remove-Item C:\\T\\p\\v.txt; #'\"", null],
      ['powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', null],
      ['type %TALOS_ALLEGATI%\\a.txt', 'type "P\\a.txt"'],
      ["cat '$TALOS_ALLEGATI/a.txt'", null],
    ]],
    ['R&x', [
      ['type %TALOS_ALLEGATI%\\a.txt', 'type "P\\a.txt"'],
      ['cmd /c "type %TALOS_ALLEGATI%\\evil.bat"', null],
      ['powershell -Command "Get-Content %TALOS_ALLEGATI%\\a.txt"', null],
      ['powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', null],
    ]],
    ['a(b) ^c', [
      ['type %TALOS_ALLEGATI%\\a.txt', 'type "P\\a.txt"'],
      ['if exist %TALOS_ALLEGATI%\\a.txt (type %TALOS_ALLEGATI%\\a.txt)', 'if exist "P\\a.txt" (type "P\\a.txt")'],
    ]],
    ['Zo\u00eb \uff02x', [['type %TALOS_ALLEGATI%\\a.txt', null], ['powershell -Command "Get-Content $env:TALOS_ALLEGATI\\a.txt"', null]]],
    ['pct%PATH%x', [['type %TALOS_ALLEGATI%\\a.txt', null], ['type "%TALOS_ALLEGATI%\\a.txt"', null]]],
  ];
  let visti = 0;
  for (const [nome, righe] of casi) {
    const p = nel(nome);
    for (const [comando, atteso] of righe) {
      visti += 1;
      assert.equal(espandi(comando, p, W), atteso === null ? null : atteso.replaceAll('P', () => p), `[${nome}] ${comando}`);
    }
  }
  assert.equal(visti, 46);
});
