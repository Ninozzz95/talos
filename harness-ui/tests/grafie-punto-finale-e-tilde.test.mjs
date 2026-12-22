// Two old holes the 8.3 review found (16/12/2026), both outside the short-name cure but on the same doors:
//  - a junction written with a trailing dot or space («giunz.\x», «giunz \x»): Node does not strip it (ENOENT, measured), so the
//    file tools saw a missing folder INSIDE the project, while cmd and PowerShell strip it (Win32 rules) and wrote into the junction
//    target outside the project (measured: `echo x> progetto\giunz.\a.txt` landed in `fuori`);
//  - `~\…` and `~/…`: Node does not expand them, the shells do; a blocked `~\Downloads` was free when written with the tilde.
// Every spelling is checked, and the path counts as inside / free only if ALL of them are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bloccataDa, comandoNominaUnaBloccata, grafieDelPercorso } from '../src/path-policy.mjs';
import { posizioneNelProgetto } from '../src/kernel/talosHarness.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const suWindows = process.platform === 'win32';

function conCasaFinta(fn) {
  const prima = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME };
  const base = mkdtempSync(join(tmpdir(), 'tilde-'));
  const casa = join(base, 'casa');
  const progetto = join(base, 'progetto');
  mkdirSync(join(casa, 'Downloads'), { recursive: true });
  mkdirSync(progetto, { recursive: true });
  process.env.USERPROFILE = casa;
  process.env.HOME = casa;
  const fine = () => {
    for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    rimuoviCartellaDiProva(base);
  };
  let r;
  try { r = fn({ casa, progetto }); } catch (e) { fine(); throw e; }
  return Promise.resolve(r).finally(fine);
}

test('TILDE-01: a blocked folder of the home is blocked also when written with ~\\ or ~/ (files and commands)', async () => {
  await conCasaFinta(async ({ casa, progetto }) => {
    const bloccati = [join(casa, 'Downloads')];
    for (const p of ['~\\Downloads\\x.txt', '~/Downloads/x.txt', '~\\Downloads', ' ~/Downloads/x.txt']) {
      assert.ok(bloccataDa(p, { cartella: progetto, bloccati }), `bloccataDa(${JSON.stringify(p)})`);
    }
    for (const c of ['type ~\\Downloads\\x.txt', 'cat ~/Downloads/x.txt', 'Get-Content ~\\Downloads\\x.txt']) {
      assert.ok(comandoNominaUnaBloccata(c, { cartella: progetto, bloccati }), c);
    }
    // controls: what is not the home stays free
    assert.equal(bloccataDa('a~\\Downloads\\x.txt', { cartella: progetto, bloccati }), null);
    assert.equal(bloccataDa('Downloads\\x.txt', { cartella: progetto, bloccati }), null);
    assert.equal(comandoNominaUnaBloccata('type ~utente\\x.txt', { cartella: progetto, bloccati }), null);
  });
});

test('TILDE-02: a write to ~\\… is not «inside the project» (the shells expand it to the home)', async () => {
  await conCasaFinta(async ({ casa, progetto }) => {
    for (const p of ['~\\Downloads\\x.txt', '~/Downloads/x.txt', '~']) {
      assert.equal((await posizioneNelProgetto(progetto, p)).dentro, false, p);
    }
    // the home that IS the project: every spelling is inside
    assert.equal((await posizioneNelProgetto(casa, '~\\Downloads\\x.txt')).dentro, true);
    assert.equal((await posizioneNelProgetto(progetto, 'cartella\\x.txt')).dentro, true, 'control: a normal path');
  });
});

test('TILDE-03: grafieDelPercorso lists the spellings, literal first, and never expands ~user or a ~ in the middle', () => {
  const casa = suWindows ? 'C:\\Users\\finto' : '/home/finto';
  const forme = grafieDelPercorso('~\\Downloads\\x', { casa });
  assert.equal(forme[0], '~\\Downloads\\x');
  assert.ok(forme.includes(`${casa}\\Downloads\\x`), JSON.stringify(forme));
  assert.deepEqual(grafieDelPercorso('~utente\\x', { casa }).filter((f) => f.startsWith(casa)), []);
  assert.deepEqual(grafieDelPercorso('a\\~\\x', { casa }).filter((f) => f.startsWith(casa)), []);
  assert.deepEqual(grafieDelPercorso('~\\x', { casa: '' }), ['~\\x'], 'no home known: nothing expanded');
  if (suWindows) assert.ok(grafieDelPercorso('giunz. \\x.txt ', { casa }).includes('giunz\\x.txt'));
});

test('PUNTO-01: a junction written with a trailing dot or space is NOT inside the project (Windows strips it)', { skip: !suWindows && 'Windows only' }, async () => {
  const base = mkdtempSync(join(tmpdir(), 'punto-'));
  const progetto = join(base, 'progetto');
  const fuori = join(base, 'fuori');
  const giunzione = join(progetto, 'giunz-corta');
  mkdirSync(progetto, { recursive: true });
  mkdirSync(fuori, { recursive: true });
  writeFileSync(join(progetto, 'a.txt'), 'x');
  symlinkSync(fuori, giunzione, 'junction');
  try {
    for (const p of ['giunz-corta.\\x.txt', 'giunz-corta \\x.txt', 'giunz-corta. .\\x.txt', 'giunz-corta.', join(progetto, 'giunz-corta.', 'x.txt')]) {
      assert.equal((await posizioneNelProgetto(progetto, p)).dentro, false, p);
    }
    // controls: the same spellings on a normal folder stay inside (no extra card), and the junction itself stays outside
    mkdirSync(join(progetto, 'normale'));
    for (const p of ['normale.\\x.txt', 'normale \\x.txt', 'a.txt.', 'a.txt', 'nuova.\\y.txt']) {
      assert.equal((await posizioneNelProgetto(progetto, p)).dentro, true, p);
    }
    assert.equal((await posizioneNelProgetto(progetto, 'giunz-corta\\x.txt')).dentro, false);
  } finally {
    unlinkSync(giunzione);
    rimuoviCartellaDiProva(base);
  }
});
