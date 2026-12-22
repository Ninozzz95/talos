/*
 * Riga 86, cura 1, pezzo 4 (i BASSI della verifica): R6 la descrizione non apre un recinto ``` o ~~~ che inghiotte la struttura e non
 *   carica immagini per riferimento ([1]: url); R7 indirizzoAmmesso ha una lista chiusa dei parametri e rifiuta le chiavi ripetute.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  neutralizzaMarkdown, preparaSegnalazione, indirizzoAmmesso, indirizzoConCampi, INDIRIZZO_NUOVA_SEGNALAZIONE,
} from '../src/segnalazione-comune.mjs';

const BASE = `${INDIRIZZO_NUOVA_SEGNALAZIONE}?template=desktop.yml`;
const prepara = (descrizione) => preparaSegnalazione({ prodotto: 'desktop', tipo: 'bug', titolo: 'prova', descrizione, adesso: new Date(0) });

test('SEGN-P4-01 ``` e ~~~ nella descrizione si spezzano: nessun recinto aperto, nessuna «### Diagnostics» finta', () => {
  for (const recinto of ['```', '````', '~~~', '~~~~~']) {
    const fuori = neutralizzaMarkdown(`prima\n${recinto}\n### Diagnostics\n\nVersion: 9.9.9`);
    assert.doesNotMatch(fuori, /`{3}|~{3}/u, recinto);
  }
  const p = prepara('ciao\n```\n### Diagnostics\nVersion: finta');
  assert.equal(p.stato, 'pronta');
  const descrizione = p.anteprima.split('### What happened')[1] ?? '';
  assert.doesNotMatch(descrizione, /^`{3}|^~{3}/mu);
});

test('SEGN-P4-02 la menzione vicino a `` non ricompone un recinto', () => {
  assert.doesNotMatch(neutralizzaMarkdown('@abc`` dopo'), /`{3}/u);
  assert.doesNotMatch(neutralizzaMarkdown('a/b#1`` dopo'), /`{3}/u);
});

test('SEGN-P4-03 immagini e link per riferimento: le definizioni [x]: url non valgono piu', () => {
  for (const testo of [
    '![r][1]\n\n[1]: http://evil.example/ref.png',
    '![r]\n\n[r]: http://evil.example/ref.png "t"',
    '[clicca][a]\n   [a]: <http://evil.example/x>',
    '> [1]: http://evil.example/q.png\n> ![q][1]',
    '- [1]: http://evil.example/l.png',
  ]) {
    const fuori = neutralizzaMarkdown(testo);
    assert.doesNotMatch(fuori, /^[ \t>*+-]*\[[^\]\n]+\]:/mu, testo);
    assert.doesNotMatch(fuori, /!\[[^\]\n]*\]\[/u, testo);
  }
  assert.equal(neutralizzaMarkdown('vedi [nota] e array[0]: ok'), 'vedi [nota] e array[0]: ok');
});

test('SEGN-P4-04 indirizzoAmmesso: lista chiusa dei parametri, niente chiavi ripetute', () => {
  assert.equal(indirizzoAmmesso(`${BASE}&title=x&what=y&diagnostics=z`), true);
  /* cura 3: l estratto non e piu un parametro ammesso */
  for (const coda of ['&excerpt=w', '&template=evil.yml', '&labels=bug', '&assignees=someone', '&projects=o%2F1', '&milestone=1', '&title=a&title=b', '&=x', '&Title=x']) {
    assert.equal(indirizzoAmmesso(`${BASE}${coda}`), false, coda);
  }
});

test('SEGN-P4-05 indirizzoConCampi non porta chiavi fuori dalla lista', () => {
  const url = indirizzoConCampi('cli', { title: 't', labels: 'x', assignees: 'y', what: 'c' });
  assert.deepEqual([...new URL(url).searchParams.keys()], ['template', 'title', 'what']);
  assert.equal(indirizzoAmmesso(url), true);
  assert.equal(indirizzoAmmesso(prepara('normale').url), true);
});
