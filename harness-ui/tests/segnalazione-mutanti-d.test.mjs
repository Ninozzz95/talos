/*
 * Riga 86, cura 2, pezzo D: le prove che uccidono i mutanti rimasti vivi nella verifica 2 (M2, M3, M4, M6, M9, M10) e quelli nuovi
 *   sui pezzi A, B e C che le prove di prima non vedevano. Ogni valore qui è finto e costruito a pezzi.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparaSegnalazione, reteDiSicurezza } from '../src/segnalazione-comune.mjs';
import { preparaPerLaFinestra } from '../src/segnalazione-prepara.mjs';

const BASE = { prodotto: 'desktop', tipo: 'bug', titolo: 'x', adesso: new Date(0) };

test('SEGN-D-01 (M2) la rete vede un pezzo di 32 a due classi con entropia 4.31: la soglia resta 4.3', () => {
  const pezzo = 'qwrtzpsdghjklxcvbnm' + '23' + 'qwrtzpsdghj';
  assert.equal(pezzo.length, 32);
  assert.equal(reteDiSicurezza(`see ${pezzo} now`), 4);
});

test('SEGN-D-02 (M4) la rete vede un nome con una parte «lettere cifre lettere» di 16: numerosa vale solo fino a 10', () => {
  const pezzo = 'release-' + 'Xyzwvu' + '12345678qr';
  assert.equal(reteDiSicurezza(`see ${pezzo} now`), 4);
});

test('SEGN-D-03 (M3) un valore noto di 5 caratteri blocca (cura 3: blocco duro, niente oscuramento)', () => {
  const noto = 'zq7' + 'xk';
  const r = preparaSegnalazione({ ...BASE, descrizione: `the value ${noto} leaked`, segretiNoti: [noto] });
  assert.equal(r.stato, 'bloccata');
  assert.ok(!JSON.stringify(r).includes(noto), 'il valore noto corto non esce');
});

test('SEGN-D-05 (M10) un valore noto codificato come in un indirizzo blocca la risposta della rotta', () => {
  const noto = 'k9:z' + '/q#w';
  const corpo = { tipo: 'bug', titolo: 'x', descrizione: `see ${encodeURIComponent(noto)} here` };
  assert.equal(preparaPerLaFinestra(corpo, { segretiNoti: [noto] }).stato, 'bloccata');
});

test('SEGN-D-06 cura 3: la sessione non si legge mai, nemmeno con estratto: true da un client vecchio', () => {
  let letture = 0;
  const leggiSessione = () => { letture += 1; return { eventi: [] }; };
  for (const estratto of [false, true]) {
    const r = preparaPerLaFinestra({ tipo: 'bug', titolo: 'x', descrizione: 'ok', estratto, sessionId: 'S' }, { leggiSessione });
    assert.equal(r.stato, 'pronta');
    assert.equal('estrattoMessaggi' in r, false);
  }
  assert.equal(letture, 0);
});

test('SEGN-D-07 il titolo della issue passa da titoloInnocuo: una riga, riferimenti e menzioni tra apici, tetto', () => {
  const r = preparaSegnalazione({ ...BASE, titolo: 'Fixes #3 by @octo\nnext', descrizione: 'ok' });
  assert.equal(r.anteprima.split('\n')[0], '# [Bug] Fixes `#3` by `@octo` next');
  const lungo = preparaSegnalazione({ ...BASE, titolo: 'word '.repeat(80), descrizione: 'ok' });
  const prima = lungo.anteprima.split('\n')[0];
  assert.ok(prima.length <= '# [Bug] '.length + 123, `titolo lungo ${prima.length}`);
  assert.ok(prima.endsWith('...'));
});

test('SEGN-D-08 (N4) cura 3: un gettone spezzato da un a capo blocca l invio, nessun pezzo esce', () => {
  const gettone = 'gh' + 'p_' + 'AbCdEfGhIjKlMnOpQr' + '\n' + 'StUvWxYz0123456789ab';
  const r = preparaSegnalazione({ ...BASE, descrizione: `token\n${gettone}\nend` });
  assert.equal(r.stato, 'bloccata');
  assert.ok(!JSON.stringify(r).includes('StUvWxYz'));
});

test('SEGN-C029-03 un gettone spezzato da UNO spazio o da UN tab blocca come quello spezzato da un a capo', () => {
  for (const sep of [' ', '\t']) {
    const gettone = 'gh' + 'p_' + 'AbCdEfGhIjKlMnOpQr' + sep + 'StUvWxYz0123456789ab';
    const r = preparaSegnalazione({ ...BASE, descrizione: `token ${gettone} end` });
    assert.equal(r.stato, 'bloccata', JSON.stringify(sep));
    assert.ok(!JSON.stringify(r).includes('StUvWxYz'));
  }
  assert.notEqual(preparaSegnalazione({ ...BASE, descrizione: 'la chat si blocca quando apro il file e premo invio' }).stato, 'bloccata', 'la prosa normale passa');
});
