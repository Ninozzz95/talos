// Judge v3324 (08/12, night): the M4 bench reads the memory of ITS OWN process tree only. Never the whole process list
// (`Get-CimInstance Win32_Process` without a filter also read Orca, emulators and other people's java), never anyone else's PID.
// Run: node --test confronto-motori-albero.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as calcoli from './confronto-motori-calcoli.mjs';

const sorgente = readFileSync(fileURLToPath(new URL('./confronto-motori.mjs', import.meta.url)), 'utf8');

test('ALBERO-01 the filter names only the given PIDs and their direct children', () => {
  assert.equal(typeof calcoli.filtroAlbero, 'function', 'filtroAlbero exists');
  assert.equal(calcoli.filtroAlbero([123, 45]), 'ProcessId=123 OR ParentProcessId=123 OR ProcessId=45 OR ParentProcessId=45');
  assert.equal(calcoli.filtroAlbero([7, 7]), 'ProcessId=7 OR ParentProcessId=7', 'a PID twice is asked once');
});

test('ALBERO-02 no PID, or nothing that is a PID, gives no filter at all (never an empty filter that would read every process)', () => {
  assert.equal(calcoli.filtroAlbero([]), null);
  assert.equal(calcoli.filtroAlbero(null), null);
  assert.equal(calcoli.filtroAlbero(['1 OR 1=1', -1, 0, 1.5, Number.NaN]), null);
  assert.equal(calcoli.filtroAlbero(['12', 12]), 'ProcessId=12 OR ParentProcessId=12', 'a string is never taken as a PID');
});

test('ALBERO-03 the bench never reads the whole process list: every Win32_Process read carries a filter', () => {
  const letture = sorgente.match(/Win32_Process\b[^'`\n]*/gu) ?? [];
  assert.ok(letture.length >= 1, 'the bench still reads its own tree');
  for (const l of letture) assert.match(l, /^Win32_Process -Filter /u, `unfiltered read: «${l}»`);
  assert.doesNotMatch(sorgente, /Get-Process\b|wmic\b|tasklist\b/u, 'no other whole-list reader');
});
