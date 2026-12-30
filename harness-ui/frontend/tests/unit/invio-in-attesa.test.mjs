/* 0.2.10, fast start: no message leaves before the page knows the model and the permission of the reopened conversation. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaInvioInAttesa, unisciBozza } from '../../src/app/invio-in-attesa.js';

const giro = () => new Promise((f) => { setTimeout(f, 0); });
const impegno = () => { let ok; let no; const p = new Promise((a, b) => { ok = a; no = b; }); return { p, ok, no }; };
test('the message waits for the row of its conversation and leaves once, also when the list cannot be read', async () => {
  for (const esito of ['ok', 'no']) {
    const i = creaInvioInAttesa(); const riga = impegno(); const invii = []; const ora = { sessionId: 'a', testo: 'ciao' };
    const manda = () => { if (!i.trattieni(() => ({ ...ora }), manda)) invii.push(ora.testo); };
    manda(); assert.deepEqual(invii, ['ciao'], 'nothing pending: at once'); invii.length = 0;
    i.segna('a', riga.p); manda(); manda(); await giro(); assert.deepEqual(invii, []);
    riga[esito](); await giro(); assert.deepEqual(invii, ['ciao']);
    manda(); assert.deepEqual(invii, ['ciao', 'ciao'], 'from here on at once');
  }
});
test('it does not leave by itself if the words or the conversation have changed; another conversation is not held', async () => {
  for (const cambio of [{ testo: 'ciao e poi' }, { sessionId: 'b' }]) {
    const i = creaInvioInAttesa(); const riga = impegno(); const ora = { sessionId: 'a', testo: 'ciao' }; let invii = 0;
    i.segna('a', riga.p); assert.equal(i.trattieni(() => ({ ...ora }), () => { invii += 1; }), true);
    Object.assign(ora, cambio); riga.ok(); await giro(); assert.equal(invii, 0);
  }
  const i = creaInvioInAttesa(); i.segna('a', new Promise(() => {})); i.segna(null, Promise.resolve());
  assert.equal(i.trattieni(() => ({ sessionId: 'b', testo: 'x' }), () => {}), false);
  assert.equal(i.trattieni(() => ({ sessionId: 'a', testo: 'x' }), () => {}), true);
  const vecchia = impegno(); const nuova = impegno(); let n = 0; const due = creaInvioInAttesa();
  due.segna('a', vecchia.p); due.segna('b', nuova.p); due.trattieni(() => ({ sessionId: 'b', testo: 'x' }), () => { n += 1; });
  vecchia.ok(); await giro(); assert.equal(n, 0, 'the row of the conversation left behind decides nothing');
  nuova.ok(); await giro(); assert.equal(n, 1);
});
test('a kept draft and the words typed during the start both stay', () => {
  assert.equal(unisciBozza('vecchia', ''), 'vecchia'); assert.equal(unisciBozza('vecchia', 'nuova'), 'vecchia\nnuova');
  assert.equal(unisciBozza('vecchia', 'vecchia nuova'), 'vecchia nuova', 'never twice');
});
test('the page uses them: the form asks before sending, the row of the list frees the message and completes the chat also after a new turn', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.match(app, /composerForm\.addEventListener\('submit', \(event\) => \{\n\s*event\.preventDefault\(\); if \(invioInAttesa\.trattieni\(/u);
  assert.match(app, /invioInAttesa\.segna\(identita\.contratto === null \? sessionId : null, completaDallaRiga\(\{ sessionId, arrivo: giroElenco,/u); // what the row may write, and after which turn: `ripiego-apertura.test.mjs`, on the real functions
  assert.match(app, /composerInput\.value = unisciBozza\(bozza\.testo, composerInput\.value\)/u);
});
