/* 0.2.10: the time of a row is written by hand (a date formatter per row cost 30 ms at the start): same characters as the formatter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { oraCompatta } from '../../src/components/session-item.js';

test('every hour and every day of a year read as the formatter wrote them, in both languages', (t) => {
  t.after(() => impostaLingua('it'));
  for (const [lingua, ore, giorno, comeGiorno] of [['it', 'it-IT', 'it-IT', { day: '2-digit', month: '2-digit' }], ['en', 'en-GB', 'en-US', { month: 'short', day: 'numeric' }]]) {
    impostaLingua(lingua);
    const oggi = new Date(2026, 11, 20, 23, 59); let visti = 0;
    for (let m = 0; m < 24 * 60; m += 7) { const d = new Date(2026, 11, 20, 0, m); visti += 1;
      assert.equal(oraCompatta(d.toISOString(), oggi), d.toLocaleTimeString(ore, { hour: '2-digit', minute: '2-digit' })); }
    for (let g = 7; g < 380; g += 1) { const d = new Date(2026, 11, 20 - g, 12); visti += 1;
      assert.equal(oraCompatta(d.toISOString(), oggi), d.toLocaleDateString(giorno, comeGiorno)); }
    assert.equal(visti, 206 + 373);
    assert.equal(oraCompatta('non una data', oggi), '');
  }
});
test('no formatter is built for a row', () => {
  assert.doesNotMatch(oraCompatta.toString(), /toLocale(?:Time|Date)String|DateTimeFormat/u);
});
