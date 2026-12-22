/*
 * Galaxy V2, la minimappa automatica solo dove c'è posto (prova dal vivo 18/12, difetto 4): a 900x600, col pannello o la coda aperti, la
 * minimappa che si accende da sola mentre la camera si muove andava a sinistra del pannello, al centro della poca area libera, e copriva il sole
 * scelto. Contratto: l'accensione automatica (Cielo8 `mossa`) chiede prima se nell'area libera (`area()`) c'è un angolo per lei senza coprire
 * il centro: larga almeno 1,8 volte e alta almeno 2,2 volte la minimappa (a 1024x640 col pannello sì: la prova del browser GALAXY-VISTA-03). Quella fissata con M (o dal foglio delle 8) resta della persona e non cambia.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { miniHaPosto } from '../../src/features/galaxy/cielo8.ts';

test('GALAXY-MINI-01 a 900x600 col pannello l\'area è stretta: niente minimappa automatica; a 1280 e 1920 sì', () => {
  assert.equal(miniHaPosto({ x0: 8, y0: 219, x1: 283, y1: 444 }), false, '900x600, pannello aperto (misure della prova dal vivo)');
  assert.equal(miniHaPosto({ x0: 8, y0: 140, x1: 610, y1: 420 }), false, 'larga ma bassa: la minimappa coprirebbe metà dell\'altezza');
  assert.equal(miniHaPosto({ x0: 8, y0: 101, x1: 406, y1: 572 }), true, '1024x640 col pannello (GALAXY-VISTA-03 la vuole accesa)');
  assert.equal(miniHaPosto({ x0: 8, y0: 95, x1: 662, y1: 652 }), true, '1280x720 con la coda');
  assert.equal(miniHaPosto({ x0: 8, y0: 95, x1: 1302, y1: 1012 }), true, '1920x1080 con la coda');
});

test('GALAXY-MINI-02 l\'accensione automatica chiede il posto; la minimappa fissata con M non passa di lì', () => {
  const otto = readFileSync(new URL('../../src/features/galaxy/cielo8.ts', import.meta.url), 'utf8');
  const mossa = otto.split('\n').find((l) => l.trimStart().startsWith('mossa(): void')) ?? '';
  assert.match(mossa, /!miniHaPosto\(this\.v\.area\(\)\)/, 'mossa() chiede il posto prima di accendere');
  const fissa = otto.split('\n').find((l) => l.trimStart().startsWith('fissaMini(')) ?? '';
  assert.doesNotMatch(fissa, /miniHaPosto/, 'M resta della persona');
});
