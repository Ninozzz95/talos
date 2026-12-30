/**
 * 0.2.10 (22/12/2026), line 116: the three cards of the grave deletions stay as they are, on both systems.
 * ⛔ Every command here is a STRING that is only judged: nothing is run, no shell is opened, the folders are made up.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancellazioneCritica, dimenticaPercorsiVeri } from '../src/kernel/cancellazioni-critiche.mjs';

const W = { cartella: 'C:\\Users\\nino\\lavoro\\progetto', home: 'C:\\Users\\nino', piattaforma: 'win32', ambiente: {}, realpathFn: (p) => p };
const U = { cartella: '/home/nino/prog', home: '/home/nino', piattaforma: 'linux', ambiente: {}, realpathFn: (p) => p };
const motivo = (comando, contesto) => { dimenticaPercorsiVeri(); return cancellazioneCritica(comando, contesto)?.perche ?? null; };

test('deleting the root of the disk brings its own card', () => {
  assert.equal(motivo('rm -rf C:/', W), 'radice');
  assert.equal(motivo('rm -rf /', U), 'radice');
});

test('a deletion handed to `parallel` or hidden behind an alias brings a card', () => {
  for (const contesto of [W, U]) {
    for (const comando of ['parallel "rm -rf {}" ::: a /', 'alias r=rm; r a /']) assert.notEqual(motivo(comando, contesto), null, `${contesto.piattaforma}: ${comando}`);
  }
});

test('the everyday deletions bring no card', () => {
  for (const contesto of [W, U]) {
    for (const comando of ['rm -rf node_modules dist', 'alias ll="ls -la"; ll', 'parallel echo ::: a b']) assert.equal(motivo(comando, contesto), null, `${contesto.piattaforma}: ${comando}`);
  }
});
