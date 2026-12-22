// K kelvin (U+212A), Å angstrom (U+212B), Ω ohm (U+2126): JavaScript's toLowerCase and path.win32.relative fold them into
// k, å, ω, but NTFS does not: «wsK» (kelvin) is a sister folder of «wsk», not the same one. A read or a write there is OUTSIDE.
// The PC folds ASCII A-Z only, like Codex eq_ignore_ascii_case (codex-rs/core-plugins/src/marketplace_policy.rs:581).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPathInside, isPathInsidePerNegare, letturaFuoriDalWorkspace, ePercorsoDiControllo, eGancioOConfigurazioneDiGit, comandoToccaIGanciDiGit } from '../src/path-policy.mjs';

const suWindows = process.platform === 'win32';
const radice = 'C:\\kl\\wsk';
// [name, project root, the sister file]: same letters once JavaScript folds them, two different folders on NTFS.
const SORELLE = [
  ['K kelvin', 'C:\\kl\\wsk', 'C:\\kl\\ws\u212A\\x.txt'],
  ['Å angstrom', 'C:\\kl\\ws\u00e5', 'C:\\kl\\ws\u212B\\x.txt'],
  ['Ω ohm', 'C:\\kl\\ws\u03c9', 'C:\\kl\\ws\u2126\\x.txt'],
];

test('KELVIN-01: a sister folder spelled with a non-ASCII capital is outside the project (write side, isPathInside)', { skip: !suWindows }, () => {
  for (const [nome, r, assoluto] of SORELLE) assert.equal(isPathInside(r, assoluto), false, `${nome}: ${assoluto} is not inside ${r}`);
});

test('KELVIN-02: reading ..\\wsK\\x.txt from wsk asks (read side, letturaFuoriDalWorkspace)', { skip: !suWindows }, () => {
  const casa = 'C:\\casa-finta';
  assert.equal(letturaFuoriDalWorkspace('..\\ws\u212A\\x.txt', { cartella: radice, home: casa })?.classe, 'fuori-workspace');
  assert.equal(letturaFuoriDalWorkspace('..\\ws\u212B\\x.txt', { cartella: 'C:\\kl\\ws\u00e5', home: casa })?.classe, 'fuori-workspace');
  assert.equal(letturaFuoriDalWorkspace('..\\ws\u2126\\x.txt', { cartella: 'C:\\kl\\ws\u03c9', home: casa })?.classe, 'fuori-workspace');
});

test('KELVIN-03: ASCII case still folds on Windows: WSK\\x.txt is inside wsk, the same as before', { skip: !suWindows }, () => {
  assert.equal(isPathInside(radice, 'C:\\KL\\WSK\\x.txt'), true);
  assert.equal(isPathInside(radice, 'c:\\kl\\wsk'), true);
  assert.equal(isPathInside(radice, 'C:\\kl\\wskx\\x.txt'), false);
  assert.equal(isPathInside(radice, 'C:\\kl\\x.txt'), false);
  assert.equal(letturaFuoriDalWorkspace('..\\WSK\\x.txt', { cartella: radice, home: 'C:\\casa-finta' }), null);
});

test('KELVIN-04: control files still match in any ASCII case on Windows', () => {
  const realpathFn = (p) => { const e = new Error('ENOENT'); e.code = 'ENOENT'; throw e; };
  assert.equal(ePercorsoDiControllo('C:\\kl\\wsk', 'CLAUDE.MD', { realpathFn, piattaforma: 'win32' }), true);
  assert.equal(ePercorsoDiControllo('C:\\kl\\wsk', 'CLAUDE.md', { realpathFn, piattaforma: 'win32' }), true);
});

// Judge's condition (17/12): where the check DENIES, the wider fold wins. NTFS folds É/é too, so a blocked «Segreti-É» is not
// dodged with «segreti-é»; the boundary that ALLOWS still says «outside» for the Kelvin sister.
test('KELVIN-05: the deny-side check folds É/é like NTFS (blocked folder, move into itself)', { skip: !suWindows }, () => {
  assert.equal(isPathInsidePerNegare('C:\\kl\\Segreti-\u00c9', 'C:\\kl\\segreti-\u00e9\\x.txt'), true);
  assert.equal(isPathInsidePerNegare('C:\\kl\\Segreti-\u00c9', 'C:\\KL\\SEGRETI-\u00c9'), true);
  assert.equal(isPathInsidePerNegare('C:\\kl\\Segreti-\u00c9', 'C:\\kl\\segreti-\u00e9x\\x.txt'), false);
  assert.equal(isPathInsidePerNegare('C:\\kl\\Segreti-\u00c9', 'C:\\kl\\altro\\x.txt'), false);
});

test('KELVIN-06: the allow-side boundary keeps the Kelvin sister outside, the deny side counts it in', { skip: !suWindows }, () => {
  assert.equal(isPathInside(radice, 'C:\\kl\\ws\u212A\\x.txt'), false);
  assert.equal(isPathInsidePerNegare(radice, 'C:\\kl\\ws\u212A\\x.txt'), true);
  assert.equal(isPathInsidePerNegare(radice, 'C:\\KL\\WSK\\x.txt'), true);
});

test('KELVIN-07: control files and git hooks DENY with the wide fold: «hoo\u212As» (Kelvin) still asks', () => {
  const realpathFn = (p) => p; // the path resolves: the fold decides, not the fail-closed branch
  assert.equal(eGancioOConfigurazioneDiGit('C:\\kl\\wsk', '.git\\hoo\u212As\\pre-commit', { realpathFn, piattaforma: 'win32' }), true);
});

// Judge 17/12 10:26 (the CLI's PROTECTED_PROJECT_ROOTS twin): Win32 drops the trailing dot of a folder and the trailing dots and
// spaces of the last name, so from cmd «echo x> .git.\hooks\pre-commit» lands in .git\hooks (measured 17/12 on this PC) and
// «CLAUDE.md.» is CLAUDE.md. The deny side strips them before comparing. Node's own writes do not (\\?\ paths), so it only adds cards.
const finto = { realpathFn: (p) => p, piattaforma: 'win32' };
const GANCI_CON_PUNTO = ['.git./hooks/pre-commit', '.GIT./hooks/pre-commit', '.git /hooks/pre-commit', '.git.../hooks/pre-commit', '.git. /hooks/pre-commit', '.git./config', '.GIT/CONFIG.', '.git/hooks/pre-commit '];

test('PUNTO-01: from the shell, git hooks and config with a trailing dot or space still ask (cmd drops them)', { skip: !suWindows }, () => {
  for (const p of GANCI_CON_PUNTO) {
    assert.equal(comandoToccaIGanciDiGit(radice, `echo x > "${p}"`, finto), true, `shell: ${p}`);
    assert.equal(eGancioOConfigurazioneDiGit(radice, p, { ...finto, grafiaDellaShell: true }), true, p);
  }
  assert.equal(comandoToccaIGanciDiGit(radice, 'cmd /c "echo x> .git.\\hooks\\pre-commit"', finto), true);
  assert.equal(comandoToccaIGanciDiGit(radice, 'echo x > .git::$INDEX_ALLOCATION/hooks/pre-commit', finto), true);
  const chiuso = { realpathFn: () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }); }, piattaforma: 'win32' };
  assert.equal(eGancioOConfigurazioneDiGit(radice, '.git./hooks/pre-commit', chiuso), true, 'unresolvable path naming .git. fails closed');
});

test('PUNTO-02: file tools write with Node, which keeps the dot and the space: another file, no card (N17 N18, decision 375)', { skip: !suWindows }, () => {
  for (const p of ['.git./hooks/pre-commit', '.git /config', '.git/config.']) assert.equal(eGancioOConfigurazioneDiGit(radice, p, finto), false, p);
  for (const p of ['CLAUDE.md.', 'claude.MD ', '.claude./settings.json', '.talos./x']) assert.equal(ePercorsoDiControllo(radice, p, finto), false, p);
  for (const p of ['.GIT/hooks/pre-commit', '.Git/CONFIG']) assert.equal(eGancioOConfigurazioneDiGit(radice, p, finto), true, p);
  for (const p of ['CLAUDE.MD', '.CLAUDE/settings.json']) assert.equal(ePercorsoDiControllo(radice, p, finto), true, p);
});

test('PUNTO-03: the strip is only for trailing dots and spaces on Windows: other names stay free', { skip: !suWindows }, () => {
  for (const p of ['.gitx/hooks/pre-commit', '.git.x/hooks/pre-commit', 'x.git./hooks/pre-commit']) {
    assert.equal(eGancioOConfigurazioneDiGit(radice, p, finto), false, p);
    assert.equal(comandoToccaIGanciDiGit(radice, `echo x > "${p}"`, finto), false, `shell: ${p}`);
  }
  for (const p of ['CLAUDE.mdx', 'notes.txt.', '.claudex/settings.json']) assert.equal(ePercorsoDiControllo(radice, p, finto), false, p);
  assert.equal(eGancioOConfigurazioneDiGit(radice, '.git./hooks/pre-commit', { ...finto, piattaforma: 'linux' }), false, 'on Linux .git. is another folder');
});
